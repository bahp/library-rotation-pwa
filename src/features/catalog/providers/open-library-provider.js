/**
 * @fileoverview Open Library API adapter implementing the MetadataProvider interface.
 * Combines `api/books?jscmd=data` + `/works/{key}.json` + `search.json?isbn=...` fallback
 * to extract structured `openLibraryWorkKey`, `series`, `subjects`, `synopsis`, ratings, and
 * full untouched JSON payloads for offline archival in IndexedDB `book_payloads`.
 */

import { computeIsbn10FromIsbn13, normalizeOpenLibraryWorkKey } from '../../../types/models.js';
import { toOpenLibraryLanguageCode } from '../../../config/i18n.js';
import {
  extractMetadataFromOpenLibraryPayload,
  mergeBookCandidates,
  normalizeOpenLibraryDataRecord,
  normalizeOpenLibrarySearchDoc,
} from '../normalizer.js';

const OPEN_LIBRARY_BOOKS_ENDPOINT = 'https://openlibrary.org/api/books';
const OPEN_LIBRARY_SEARCH_ENDPOINT = 'https://openlibrary.org/search.json';
const SEARCH_FIELDS =
  'key,title,subtitle,author_name,first_publish_year,first_sentence,isbn,number_of_pages_median,subject,series,cover_i,format,language,edition_count,ratings_average,ratings_count';

/**
 * Creates an Open Library metadata provider adapter.
 * @param {ReturnType<typeof import('./http-client.js').createHttpClient>} httpClient
 */
export function createOpenLibraryProvider(httpClient) {
  /**
   * Fetches full parent Work JSON (`/works/{id}.json`). Non-fatal on error.
   * @param {string | undefined} workKey
   * @param {AbortSignal} [signal]
   * @returns {Promise<Record<string, any> | null>}
   */
  async function fetchWorkPayload(workKey, signal) {
    const normalizedKey = normalizeOpenLibraryWorkKey(workKey);
    if (!normalizedKey) return null;
    try {
      const workPayload = await httpClient.getJson(`https://openlibrary.org${normalizedKey}.json`, {
        signal,
      });
      return workPayload && typeof workPayload === 'object' ? workPayload : null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Fetches community star ratings and ratings count for an Open Library parent Work.
   * @param {string | undefined} workKey
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ averageRating: number, ratingsCount?: number, averageRatingProvider: 'open-library', rawRatings?: Record<string, any> } | null>}
   */
  async function fetchWorkRatings(workKey, signal) {
    const normalizedKey = normalizeOpenLibraryWorkKey(workKey);
    if (!normalizedKey) return null;
    try {
      const res = await httpClient.getJson(`https://openlibrary.org${normalizedKey}/ratings.json`, {
        signal,
      });
      const avg = res?.summary?.average;
      const count = res?.summary?.count;
      if (typeof avg === 'number' && avg > 0) {
        return {
          averageRating: Math.round(avg * 10) / 10,
          ratingsCount: typeof count === 'number' && count > 0 ? Math.trunc(count) : undefined,
          averageRatingProvider: 'open-library',
          rawRatings: res,
        };
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Attaches parent Work metadata + raw JSON onto an Open Library candidate cleanly.
   * @param {import('../normalizer.js').BookCandidate} candidate
   * @param {string | undefined} workKey
   * @param {AbortSignal} [signal]
   * @returns {Promise<import('../normalizer.js').BookCandidate>}
   */
  async function hydrateCandidateFromWork(candidate, workKey, signal) {
    const normalizedKey = normalizeOpenLibraryWorkKey(workKey || candidate.openLibraryWorkKey);
    if (!normalizedKey) return candidate;

    const existingArchive = candidate.rawPayloads?.openLibrary;
    const needsWorkFetch = !existingArchive?.work;
    const needsRatingsFetch = candidate.averageRating === undefined && !existingArchive?.ratings;

    const [workPayload, workRatings] = await Promise.all([
      needsWorkFetch ? fetchWorkPayload(normalizedKey, signal) : Promise.resolve(existingArchive?.work || null),
      needsRatingsFetch ? fetchWorkRatings(normalizedKey, signal) : Promise.resolve(null),
    ]);

    const nextArchive = {
      fetchedAt: existingArchive?.fetchedAt || new Date().toISOString(),
      ...(existingArchive?.editionKey ? { editionKey: existingArchive.editionKey } : {}),
      workKey: normalizedKey,
      ...(existingArchive?.edition ? { edition: existingArchive.edition } : {}),
      ...(workPayload ? { work: workPayload } : {}),
      ...(existingArchive?.searchDoc ? { searchDoc: existingArchive.searchDoc } : {}),
      ...(workRatings?.rawRatings
        ? { ratings: workRatings.rawRatings }
        : existingArchive?.ratings
          ? { ratings: existingArchive.ratings }
          : {}),
    };

    const extracted = extractMetadataFromOpenLibraryPayload(nextArchive);
    const mergedCandidate = {
      ...candidate,
      openLibraryWorkKey: normalizedKey,
      ...(extracted.series && !candidate.series ? { series: extracted.series } : {}),
      ...(extracted.synopsis && !candidate.synopsis ? { synopsis: extracted.synopsis } : {}),
      subjects:
        extracted.subjects.length > (candidate.subjects?.length || 0)
          ? extracted.subjects
          : candidate.subjects || extracted.subjects,
      tags: extracted.tags.length >= (candidate.tags?.length || 0) ? extracted.tags : candidate.tags,
      ...(workRatings
        ? {
            averageRating: workRatings.averageRating,
            averageRatingProvider: /** @type {const} */ ('open-library'),
            ...(workRatings.ratingsCount ? { ratingsCount: workRatings.ratingsCount } : {}),
          }
        : {}),
      sources: (candidate.sources || []).map((s) =>
        s.provider === 'open-library' && !s.workKey ? { ...s, workKey: normalizedKey } : s
      ),
      rawPayloads: {
        ...(candidate.rawPayloads || {}),
        openLibrary: nextArchive,
      },
    };

    return mergedCandidate;
  }

  /**
   * Looks up a single book by normalized ISBN-13 using Open Library Books API (`jscmd=data`),
   * Work JSON (`/works/{id}.json`), and `search.json?isbn=...` fallback.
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
        dataWorkKey = normalizeOpenLibraryWorkKey(record?.works?.[0]?.key);
        dataCandidate = normalizeOpenLibraryDataRecord(record, {
          retainRaw: options.retainRaw,
          queriedIsbn: isbn13,
        });
      }
    }

    if (dataCandidate && dataWorkKey) {
      dataCandidate = await hydrateCandidateFromWork(dataCandidate, dataWorkKey, options.signal);
    }

    if (
      dataCandidate &&
      dataCandidate.coverUrl &&
      dataCandidate.synopsis &&
      dataCandidate.averageRating !== undefined
    ) {
      return dataCandidate;
    }

    // Secondary Solr lookup: rescues Spanish/Italian editions missing from `api/books`
    // and attaches parent Work `cover_i` covers + series/subjects when edition lacks them.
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
        let resolved = dataCandidate
          ? {
              ...mergeBookCandidates(dataCandidate, searchCandidate),
              sources: [mergeBookCandidates(dataCandidate, searchCandidate).sources[0]],
            }
          : searchCandidate;
        const fallbackWorkKey =
          dataWorkKey || normalizeOpenLibraryWorkKey(doc?.key);
        if (fallbackWorkKey) {
          resolved = await hydrateCandidateFromWork(resolved, fallbackWorkKey, options.signal);
        }
        return resolved;
      }
    } catch (_) {
      // Non-fatal: return whatever `api/books` produced if Solr search fallback is unreachable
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
        const olLang = toOpenLibraryLanguageCode(options.language);
        if (olLang) {
          params.set('language', olLang);
        }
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
