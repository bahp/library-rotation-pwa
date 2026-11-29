/**
 * @fileoverview Open Library API adapter implementing the MetadataProvider interface.
 * Combines `api/books?jscmd=data` with a `search.json?isbn=...` fallback so Spanish, Italian,
 * and translated editions indexed in Open Library's Solr search index (or inheriting a parent
 * Work's `cover_i` jacket image) are found reliably.
 */

import { computeIsbn10FromIsbn13 } from '../../../types/models.js';
import {
  cleanBookDescription,
  mergeBookCandidates,
  normalizeOpenLibraryDataRecord,
  normalizeOpenLibrarySearchDoc,
} from '../normalizer.js';

const OPEN_LIBRARY_BOOKS_ENDPOINT = 'https://openlibrary.org/api/books';
const OPEN_LIBRARY_SEARCH_ENDPOINT = 'https://openlibrary.org/search.json';
const SEARCH_FIELDS =
  'key,title,author_name,first_publish_year,first_sentence,isbn,number_of_pages_median,subject,cover_i,format,language,edition_count,ratings_average,ratings_count';

/**
 * Creates an Open Library metadata provider adapter.
 * @param {ReturnType<typeof import('./http-client.js').createHttpClient>} httpClient
 */
export function createOpenLibraryProvider(httpClient) {
  /**
   * Fetches parent Work description when the edition record lacks one. Non-fatal on error.
   * @param {string | undefined} workKey
   * @param {AbortSignal} [signal]
   * @returns {Promise<string>}
   */
  async function fetchWorkDescription(workKey, signal) {
    if (!workKey || typeof workKey !== 'string' || !workKey.startsWith('/works/')) return '';
    try {
      const workPayload = await httpClient.getJson(`https://openlibrary.org${workKey}.json`, {
        signal,
      });
      return cleanBookDescription(workPayload?.description || workPayload?.first_sentence);
    } catch (_) {
      return '';
    }
  }

  /**
   * Fetches community star ratings and ratings count for an Open Library parent Work.
   * @param {string | undefined} workKey
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ averageRating: number, ratingsCount?: number, averageRatingProvider: 'open-library' } | null>}
   */
  async function fetchWorkRatings(workKey, signal) {
    if (!workKey || typeof workKey !== 'string' || !workKey.startsWith('/works/')) return null;
    try {
      const res = await httpClient.getJson(`https://openlibrary.org${workKey}/ratings.json`, {
        signal,
      });
      const avg = res?.summary?.average;
      const count = res?.summary?.count;
      if (typeof avg === 'number' && avg > 0) {
        return {
          averageRating: Math.round(avg * 10) / 10,
          ratingsCount: typeof count === 'number' && count > 0 ? Math.trunc(count) : undefined,
          averageRatingProvider: 'open-library',
        };
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Looks up a single book by normalized ISBN-13 using Open Library Books API (`jscmd=data`),
   * and falls back to `search.json?isbn=...` when the edition is missing from `api/books` or
   * lacks an edition-specific cover (inheriting the parent Work's `cover_i` when available).
   * @param {string} isbn13
   * @param {{ retainRaw?: boolean, signal?: AbortSignal }} [options]
   * @returns {Promise<import('../normalizer.js').BookCandidate | null>}
   */
  async function lookupByIsbn(isbn13, options = {}) {
    const isbn10 = computeIsbn10FromIsbn13(isbn13);
    const bibkey13 = `ISBN:${isbn13}`;
    const bibkey10 = isbn10 ? `ISBN:${isbn10}` : '';
    const bibkeys = bibkey10 ? `${bibkey13},${bibkey10}` : bibkey13;

    const params = new URLSearchParams({
      bibkeys,
      format: 'json',
      jscmd: 'data',
    });

    const payload = await httpClient.getJson(
      `${OPEN_LIBRARY_BOOKS_ENDPOINT}?${params.toString()}`,
      { signal: options.signal }
    );

    /** @type {import('../normalizer.js').BookCandidate | null} */
    let dataCandidate = null;
    /** @type {string | undefined} */
    let dataWorkKey;
    if (payload && typeof payload === 'object') {
      const record =
        payload[bibkey13] ||
        (bibkey10 ? payload[bibkey10] : undefined) ||
        Object.values(payload)[0];
      if (record) {
        dataWorkKey = typeof record?.works?.[0]?.key === 'string' ? record.works[0].key : undefined;
        dataCandidate = normalizeOpenLibraryDataRecord(record, {
          retainRaw: options.retainRaw,
          queriedIsbn: isbn13,
        });
      }
    }

    if (dataCandidate && dataWorkKey) {
      const needsDesc = !dataCandidate.summary;
      const needsRatings = dataCandidate.averageRating === undefined;
      if (needsDesc || needsRatings) {
        const [workDesc, workRatings] = await Promise.all([
          needsDesc ? fetchWorkDescription(dataWorkKey, options.signal) : Promise.resolve(''),
          needsRatings ? fetchWorkRatings(dataWorkKey, options.signal) : Promise.resolve(null),
        ]);
        if (workDesc) {
          dataCandidate.summary = workDesc;
        }
        if (workRatings) {
          dataCandidate.averageRating = workRatings.averageRating;
          dataCandidate.averageRatingProvider = 'open-library';
          if (workRatings.ratingsCount) dataCandidate.ratingsCount = workRatings.ratingsCount;
        }
      }
    }

    if (dataCandidate && dataCandidate.coverUrl && dataCandidate.summary && dataCandidate.averageRating !== undefined) {
      return dataCandidate;
    }

    // Secondary Solr lookup: rescues Spanish/Italian editions missing from `api/books`
    // and attaches parent Work `cover_i` covers when edition-specific covers weren't uploaded.
    try {
      const searchParams = new URLSearchParams({
        isbn: isbn13,
        limit: '3',
        fields: SEARCH_FIELDS,
      });
      const searchPayload = await httpClient.getJson(
        `${OPEN_LIBRARY_SEARCH_ENDPOINT}?${searchParams.toString()}`,
        { signal: options.signal }
      );
      const docs = Array.isArray(searchPayload?.docs) ? searchPayload.docs : [];
      for (const doc of docs) {
        const searchCandidate = normalizeOpenLibrarySearchDoc(doc, {
          retainRaw: options.retainRaw,
          queriedIsbn: isbn13,
        });
        if (!searchCandidate) continue;
        const resolved = dataCandidate
          ? {
              ...mergeBookCandidates(dataCandidate, searchCandidate),
              sources: [mergeBookCandidates(dataCandidate, searchCandidate).sources[0]],
            }
          : searchCandidate;
        const fallbackWorkKey =
          dataWorkKey || (typeof doc?.key === 'string' && doc.key.startsWith('/works/') ? doc.key : undefined);
        if (fallbackWorkKey) {
          resolved.sources = (resolved.sources || []).map((s) =>
            s.provider === 'open-library' && !/** @type {{ workId?: string }} */ (s).workId
              ? { ...s, workId: fallbackWorkKey.replace(/^\/works\//i, '') }
              : s
          );
          const needsDesc = !resolved.summary;
          const needsRatings = resolved.averageRating === undefined;
          if (needsDesc || needsRatings) {
            const [desc, workRatings] = await Promise.all([
              needsDesc ? fetchWorkDescription(fallbackWorkKey, options.signal) : Promise.resolve(''),
              needsRatings ? fetchWorkRatings(fallbackWorkKey, options.signal) : Promise.resolve(null),
            ]);
            if (desc) resolved.summary = desc;
            if (workRatings) {
              resolved.averageRating = workRatings.averageRating;
              resolved.averageRatingProvider = 'open-library';
              if (workRatings.ratingsCount) resolved.ratingsCount = workRatings.ratingsCount;
            }
          }
        }
        return resolved;
      }
    } catch (_) {
      // Non-fatal: return whatever `api/books` produced if Solr search fallback is unreachable
    }

    if (dataCandidate && !dataCandidate.summary && dataWorkKey) {
      const desc = await fetchWorkDescription(dataWorkKey, options.signal);
      if (desc) return { ...dataCandidate, summary: desc };
    }

    return dataCandidate;
  }

  /**
   * Searches candidate books by title/keywords and optional author filter.
   * Supports up to 100 results per page and pagination when `limit > 100`.
   * @param {{ query: string, author?: string }} searchInput
   * @param {{
   *   retainRaw?: boolean,
   *   signal?: AbortSignal,
   *   limit?: number,
   *   page?: number,
   *   sort?: string,
   *   language?: string
   * }} [options]
   * @returns {Promise<import('../normalizer.js').BookCandidate[]>}
   */
  async function searchBooks(searchInput, options = {}) {
    const q = searchInput.query.trim();
    const author = (searchInput.author || '').trim();
    if (!q && !author) return [];

    const targetLimit = Math.min(150, Math.max(1, options.limit || 8));
    let currentPage =
      typeof options.page === 'number' && Number.isFinite(options.page) && options.page >= 1
        ? Math.trunc(options.page)
        : 1;
    /** @type {import('../normalizer.js').BookCandidate[]} */
    const results = [];

    while (results.length < targetLimit) {
      const remaining = targetLimit - results.length;
      const pageLimit = Math.min(100, remaining);
      const params = new URLSearchParams({
        limit: String(pageLimit),
        fields: SEARCH_FIELDS,
      });
      if (q && author) {
        params.set('title', q);
        params.set('author', author);
      } else if (author) {
        params.set('author', author);
      } else {
        params.set('q', q);
      }
      if (currentPage > 1 || typeof options.page === 'number') {
        params.set('page', String(currentPage));
      }
      if (typeof options.sort === 'string' && options.sort.trim()) {
        params.set('sort', options.sort.trim());
      }
      if (typeof options.language === 'string' && options.language.trim()) {
        params.set('language', options.language.trim().toLowerCase());
      }

      const payload = await httpClient.getJson(
        `${OPEN_LIBRARY_SEARCH_ENDPOINT}?${params.toString()}`,
        { signal: options.signal }
      );
      const docs = Array.isArray(payload?.docs) ? payload.docs : [];
      for (const doc of docs) {
        const candidate = normalizeOpenLibrarySearchDoc(doc, { retainRaw: options.retainRaw });
        if (candidate) results.push(candidate);
      }

      if (docs.length < pageLimit || targetLimit <= 100) {
        break;
      }
      currentPage += 1;
    }

    return results.slice(0, targetLimit);
  }

  return {
    id: 'open-library',
    label: 'Open Library',
    lookupByIsbn,
    searchBooks,
  };
}
