/**
 * @fileoverview Deterministic Wikipedia + Wikidata Book Enrichment Provider.
 * Fetches structured bibliographic metadata from Wikidata (`series P179` + ordinal `P1545`,
 * `genres P136`, `main subjects P921`, reading age cues, sitelinks) and concise encyclopedia
 * extracts from Wikipedia REST summary APIs, plus archives untouched raw JSON payloads for
 * offline re-tagging in IndexedDB `book_payloads`.
 */

import {
  getBookTagSlugs,
  humanizeTagSlug,
  mergeStructuredBookTags,
  normalizeBookSeries,
  normalizeBookSubjectList,
  normalizeWikidataQid,
  syncTargetAgeRange,
} from '../../../types/models.js';
import {
  evaluateLocalRules,
  inferAgeAndStageFromSignals,
  stripDiacritics,
} from '../../tagging/rule-tagger.js';
import { cleanBookDescription, cleanProviderCategories } from '../normalizer.js';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';

/**
 * Maps internal language strings to ISO-639-1 Wikipedia subdomain codes.
 * @param {string | undefined} rawLang
 * @returns {string}
 */
function resolveWikiLangCode(rawLang) {
  const lower = String(rawLang || '').trim().toLowerCase();
  if (lower.startsWith('spanish') || lower === 'es' || lower === 'spa') return 'es';
  if (lower.startsWith('italian') || lower === 'it' || lower === 'ita') return 'it';
  if (lower.startsWith('french') || lower === 'fr' || lower === 'fre') return 'fr';
  if (lower.startsWith('german') || lower === 'de' || lower === 'ger') return 'de';
  if (lower.startsWith('portuguese') || lower === 'pt' || lower === 'por') return 'pt';
  return 'en';
}

/**
 * Formats hyphenated ISBN-13 / ISBN-10 candidates for Wikidata `haswbstatement` lookup.
 * @param {string | undefined} isbn13
 * @param {string | undefined} isbn10
 * @returns {string[]}
 */
function buildIsbnHyphenCandidates(isbn13, isbn10) {
  const out = [];
  if (isbn13 && /^\d{13}$/.test(isbn13)) {
    out.push(isbn13);
    out.push(`${isbn13.slice(0, 3)}-${isbn13.slice(3)}`);
  }
  if (isbn10 && /^[0-9X]{10}$/i.test(isbn10)) {
    out.push(isbn10.toUpperCase());
  }
  return Array.from(new Set(out));
}

/**
 * Extracts integer or string claim values from a Wikidata entity object.
 * @param {Record<string, any> | undefined} entity
 * @param {string} propId
 * @returns {Array<Record<string, any>>}
 */
function getClaims(entity, propId) {
  const list = entity?.claims?.[propId];
  return Array.isArray(list) ? list : [];
}

/**
 * Parses a numeric/text ordinal from Wikidata `P1545` qualifier or statement text.
 * @param {unknown} rawVal
 * @returns {number | string | undefined}
 */
function parseSeriesOrdinal(rawVal) {
  if (rawVal === undefined || rawVal === null) return undefined;
  const trimmed = String(rawVal).trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed.slice(0, 16);
}

/**
 * Pure deterministic extractor converting stored Wikidata entity + label map into
 * normalized series, subjects, targetAgeRange, and provenance-attributed `BookTag[]`.
 * Safe to run completely offline from archived `book_payloads.wikidata`.
 *
 * @param {Record<string, any> | null | undefined} wikidataArchive
 * @param {string} [langCode='en']
 * @returns {{
 *   wikidataQid?: string,
 *   series?: import('../../../types/models.js').BookSeries,
 *   subjects: string[],
 *   tags: import('../../../types/models.js').BookTag[],
 *   targetAgeRange?: import('../../../types/models.js').TargetAgeRange,
 *   wikipediaTitle?: string,
 *   wikipediaLang?: string
 * }}
 */
export function extractMetadataFromWikidataPayload(wikidataArchive, langCode = 'en') {
  if (!wikidataArchive || typeof wikidataArchive !== 'object') {
    return { subjects: [], tags: [] };
  }

  const entity = wikidataArchive.entity || wikidataArchive;
  const qid = normalizeWikidataQid(wikidataArchive.qid || entity?.id);
  if (!entity || typeof entity !== 'object') {
    return { ...(qid ? { wikidataQid: qid } : {}), subjects: [], tags: [] };
  }

  /** @type {Record<string, string>} */
  const resolvedLabels =
    wikidataArchive.resolvedLabels && typeof wikidataArchive.resolvedLabels === 'object'
      ? wikidataArchive.resolvedLabels
      : {};

  // Extract Series (P179 + optional qualifier P1545 ordinal)
  /** @type {import('../../../types/models.js').BookSeries | undefined} */
  let series;
  for (const claim of getClaims(entity, 'P179')) {
    const targetQid = claim?.mainsnak?.datavalue?.value?.id;
    const label = targetQid ? resolvedLabels[targetQid] : undefined;
    const ordinalRaw =
      claim?.qualifiers?.P1545?.[0]?.datavalue?.value ??
      entity?.claims?.P1545?.[0]?.mainsnak?.datavalue?.value;
    const number = parseSeriesOrdinal(ordinalRaw);
    if (label) {
      series = normalizeBookSeries({ name: label, number, source: 'wikidata' }, 'wikidata');
      break;
    }
  }

  // Extract Genres (P136) and Main Subjects (P921)
  /** @type {Array<{ label: string, prop: 'P136' | 'P921' }>} */
  const rawSubjects = [];
  for (const prop of /** @type {const} */ (['P136', 'P921'])) {
    for (const claim of getClaims(entity, prop)) {
      const targetQid = claim?.mainsnak?.datavalue?.value?.id;
      const label = targetQid ? resolvedLabels[targetQid] : undefined;
      if (label) rawSubjects.push({ label, prop });
    }
  }

  const cleanedSubjectStrings = cleanProviderCategories(rawSubjects.map((s) => s.label));
  const subjects = normalizeBookSubjectList(cleanedSubjectStrings, 14);

  /** @type {import('../../../types/models.js').BookTag[]} */
  let tags = [];
  for (const { label, prop } of rawSubjects) {
    const evalRes = evaluateLocalRules({
      subjects: [label],
      maxTags: 4,
      separateCategories: false,
    });
    for (const hitTag of evalRes.tags) {
      tags = mergeStructuredBookTags(
        tags,
        [
          {
            slug: hitTag.slug,
            label: hitTag.label,
            source: 'wikidata',
            detail: `wikidata:${prop} ("${label}")`,
            confidence: 'high',
          },
        ],
        { maxTags: 12 }
      );
    }
  }

  // Extract Description & Reading Age hints if present in entity descriptions/claims
  const descObj = entity.descriptions || {};
  const entityDesc = String(
    descObj[langCode]?.value || descObj.en?.value || Object.values(descObj)[0]?.value || ''
  ).trim();
  const targetMinClaim = getClaims(entity, 'P2899')?.[0]?.mainsnak?.datavalue?.value?.amount;
  const parsedMin = targetMinClaim !== undefined ? Math.max(0, Math.round(Number(targetMinClaim))) : undefined;
  const ageProbe = inferAgeAndStageFromSignals({
    hints: [entityDesc, ...subjects],
    autoInferAgeRange: false,
  });
  const syncedAge = syncTargetAgeRange(
    undefined,
    parsedMin ?? ageProbe.ageMin,
    ageProbe.ageMax,
    parsedMin !== undefined || ageProbe.ageMin !== undefined ? 'wikidata' : undefined
  );

  // Resolve Wikipedia sitelink (`enwiki` or `${langCode}wiki`)
  const sitelinks = entity.sitelinks || {};
  const preferredWikiKey = `${langCode}wiki`;
  const wikiLink = sitelinks[preferredWikiKey] || sitelinks.enwiki || null;
  const wikipediaTitle = typeof wikiLink?.title === 'string' ? wikiLink.title : undefined;
  const wikipediaLang = wikiLink === sitelinks[preferredWikiKey] ? langCode : wikiLink ? 'en' : undefined;

  return {
    ...(qid ? { wikidataQid: qid } : {}),
    ...(series ? { series } : {}),
    subjects,
    tags,
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(wikipediaTitle ? { wikipediaTitle, wikipediaLang } : {}),
  };
}

/**
 * Pure deterministic extractor converting stored Wikipedia summary/extract JSON into
 * synopsis, series/age cues, subjects, and provenance-attributed `BookTag[]`.
 * Safe to run completely offline from archived `book_payloads.wikipedia`.
 *
 * @param {Record<string, any> | null | undefined} wikipediaArchive
 * @returns {{
 *   wikidataQid?: string,
 *   synopsis?: string,
 *   series?: import('../../../types/models.js').BookSeries,
 *   targetAgeRange?: import('../../../types/models.js').TargetAgeRange,
 *   tags: import('../../../types/models.js').BookTag[]
 * }}
 */
export function extractMetadataFromWikipediaPayload(wikipediaArchive) {
  if (!wikipediaArchive || typeof wikipediaArchive !== 'object') {
    return { tags: [] };
  }
  const summary = wikipediaArchive.summary || wikipediaArchive;
  if (!summary || typeof summary !== 'object') {
    return { tags: [] };
  }

  const qid = normalizeWikidataQid(summary.wikibase_item);
  const rawExtract = cleanBookDescription(summary.extract || summary.description || '', 1600);
  const synopsis = rawExtract || undefined;
  const title = String(summary.title || wikipediaArchive.pageTitle || '').trim();

  // Detect optional series phrasing like "first book in the Magic Tree House series"
  /** @type {import('../../../types/models.js').BookSeries | undefined} */
  let series;
  if (rawExtract) {
    const seriesMatch = rawExtract.match(
      /\b(?:in|of)\s+the\s+([A-Z][A-Za-z0-9'&\-\s]{2,48}?)\s+(?:book\s+)?series\b/
    );
    if (seriesMatch && seriesMatch[1]) {
      series = normalizeBookSeries({ name: seriesMatch[1].trim(), source: 'wikipedia' }, 'wikipedia');
    }
  }

  const ageProbe = inferAgeAndStageFromSignals({
    hints: [title, String(summary.description || ''), rawExtract],
    autoInferAgeRange: false,
  });
  const syncedAge = syncTargetAgeRange(
    undefined,
    ageProbe.ageMin,
    ageProbe.ageMax,
    ageProbe.ageMin !== undefined ? 'wikipedia' : undefined
  );

  // Run hardened local taxonomy matcher strictly with Wikipedia source provenance
  const evalRes = evaluateLocalRules({
    title,
    subjects: summary.description ? [String(summary.description)] : [],
    synopsis: rawExtract,
    maxTags: 6,
    separateCategories: true,
  });

  const tags = evalRes.tags.map((t) => ({
    slug: t.slug,
    label: humanizeTagSlug(t.slug),
    source: /** @type {const} */ ('wikipedia'),
    detail: t.detail
      ? `wikipedia:${t.detail.replace(/^rule:/, '')}`
      : 'wikipedia:extract',
    confidence: t.confidence || 'medium',
  }));

  return {
    ...(qid ? { wikidataQid: qid } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(series ? { series } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    tags,
  };
}

/**
 * Verifies a Wikipedia summary candidate matches the queried book (avoiding disambiguation pages
 * or unrelated bands/movies with identical titles).
 * @param {Record<string, any> | null | undefined} summary
 * @param {string} title
 * @param {string[]} authors
 * @returns {boolean}
 */
function isRelevantBookWikipediaSummary(summary, title, authors) {
  if (!summary || typeof summary !== 'object') return false;
  if (summary.type === 'disambiguation') return false;
  const corpus = stripDiacritics(
    `${summary.title || ''} ${summary.description || ''} ${summary.extract || ''}`
  ).toLowerCase();
  const isLiterary =
    /\b(book|novel|picture book|children's|story|stories|tale|poem|novella|libro|novela|cuento|romanzo|albo|fiction|author|illustrated|illustrator|published)\b/.test(
      corpus
    );
  if (!isLiterary) return false;

  const cleanAuthor = stripDiacritics(String(authors?.[0] || '')).toLowerCase().trim();
  const lastWord = cleanAuthor.split(/\s+/).pop() || '';
  if (lastWord.length >= 3 && corpus.includes(lastWord)) {
    return true;
  }
  const titleStem = stripDiacritics(title).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const wikiTitleStem = stripDiacritics(String(summary.title || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return Boolean(titleStem && wikiTitleStem && (wikiTitleStem.includes(titleStem) || titleStem.includes(wikiTitleStem)));
}

/**
 * Creates a Wikimedia (Wikidata + Wikipedia) enrichment client.
 * Uses CORS-friendly GET queries (`origin=*`) and accepts custom `getJson` / `fetchImpl`
 * for zero-network deterministic unit tests.
 *
 * @param {{
 *   httpClient?: { getJson: (url: string, opts?: { signal?: AbortSignal }) => Promise<any> },
 *   fetchImpl?: typeof fetch
 * }} [config]
 */
export function createWikimediaEnrichmentProvider(config = {}) {
  const fetchFn =
    config.fetchImpl ||
    (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);

  /**
   * @param {string} url
   * @param {AbortSignal} [signal]
   * @returns {Promise<any>}
   */
  async function fetchJson(url, signal) {
    if (config.httpClient && typeof config.httpClient.getJson === 'function') {
      return config.httpClient.getJson(url, { signal });
    }
    if (!fetchFn) {
      throw new Error('Fetch API unavailable for Wikimedia lookup.');
    }
    const res = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return res.json();
  }

  /**
   * Resolves human-readable entity labels from Wikidata `wbgetentities`.
   * @param {string[]} qids
   * @param {string} langCode
   * @param {AbortSignal} [signal]
   * @returns {Promise<Record<string, string>>}
   */
  async function fetchWikidataLabels(qids, langCode, signal) {
    const cleanQids = Array.from(new Set(qids.filter((q) => /^Q\d+$/i.test(q)))).slice(0, 40);
    if (cleanQids.length === 0) return {};
    const params = new URLSearchParams({
      action: 'wbgetentities',
      ids: cleanQids.join('|'),
      props: 'labels',
      languages: `${langCode}|en`,
      format: 'json',
      origin: '*',
    });
    try {
      const payload = await fetchJson(`${WIKIDATA_API}?${params.toString()}`, signal);
      /** @type {Record<string, string>} */
      const map = {};
      for (const [id, ent] of Object.entries(payload?.entities || {})) {
        const labels = /** @type {any} */ (ent)?.labels || {};
        const val = labels[langCode]?.value || labels.en?.value;
        if (typeof val === 'string' && val.trim()) {
          map[id] = val.trim();
        }
      }
      return map;
    } catch (_) {
      return {};
    }
  }

  /**
   * Finds a Wikidata QID using `P648` (Open Library ID), `P212`/`P957` (ISBN), or `wbsearchentities`.
   * @param {{
   *   title: string,
   *   authors?: string[],
   *   isbn13?: string,
   *   isbn10?: string,
   *   openLibraryWorkKey?: string,
   *   wikidataQid?: string,
   *   langCode: string,
   *   signal?: AbortSignal
   * }} input
   * @returns {Promise<{ qid?: string, searchPayload?: Record<string, any> }>}
   */
  async function resolveWikidataQid(input) {
    const explicit = normalizeWikidataQid(input.wikidataQid);
    if (explicit) return { qid: explicit };

    // 1. Exact Open Library Work ID match via wbsearch `haswbstatement:P648=...`
    const olIdMatch = /\/works\/(OL\d+W)/i.exec(String(input.openLibraryWorkKey || ''));
    if (olIdMatch && olIdMatch[1]) {
      try {
        const params = new URLSearchParams({
          action: 'query',
          list: 'search',
          srsearch: `haswbstatement:P648=${olIdMatch[1].toUpperCase()}`,
          srlimit: '3',
          format: 'json',
          origin: '*',
        });
        const res = await fetchJson(`${WIKIDATA_API}?${params.toString()}`, input.signal);
        const first = res?.query?.search?.[0];
        const qid = normalizeWikidataQid(first?.title);
        if (qid) return { qid, searchPayload: res };
      } catch (_) {}
    }

    // 2. Exact ISBN-13 / ISBN-10 statement match (`P212` / `P957`)
    for (const candidate of buildIsbnHyphenCandidates(input.isbn13, input.isbn10)) {
      const prop = candidate.length >= 13 ? 'P212' : 'P957';
      try {
        const params = new URLSearchParams({
          action: 'query',
          list: 'search',
          srsearch: `haswbstatement:${prop}="${candidate}"`,
          srlimit: '3',
          format: 'json',
          origin: '*',
        });
        const res = await fetchJson(`${WIKIDATA_API}?${params.toString()}`, input.signal);
        const first = res?.query?.search?.[0];
        const qid = normalizeWikidataQid(first?.title);
        if (qid) return { qid, searchPayload: res };
      } catch (_) {}
    }

    // 3. Fallback title search on Wikidata (`wbsearchentities`) filtered for book/literary descriptions
    const baseTitle = String(input.title || '').split(':')[0].trim();
    if (!baseTitle) return {};
    try {
      const params = new URLSearchParams({
        action: 'wbsearchentities',
        search: baseTitle,
        language: input.langCode,
        limit: '6',
        format: 'json',
        origin: '*',
      });
      const res = await fetchJson(`${WIKIDATA_API}?${params.toString()}`, input.signal);
      const candidates = Array.isArray(res?.search) ? res.search : [];
      const titleNorm = stripDiacritics(baseTitle).toLowerCase().replace(/[^a-z0-9]+/g, '');
      const authorLast = stripDiacritics(String(input.authors?.[0] || '')).toLowerCase().split(/\s+/).pop() || '';

      for (const cand of candidates) {
        const candLabelNorm = stripDiacritics(String(cand?.label || '')).toLowerCase().replace(/[^a-z0-9]+/g, '');
        const descLower = stripDiacritics(String(cand?.description || '')).toLowerCase();
        const looksLikeBook = /\b(book|novel|children|picture book|poem|story|fairy tale|roman|libro|romanzo)\b/.test(
          descLower
        );
        if (!looksLikeBook) continue;
        if (authorLast.length >= 3 && descLower.includes(authorLast)) {
          return { qid: normalizeWikidataQid(cand.id), searchPayload: res };
        }
        if (titleNorm && candLabelNorm === titleNorm) {
          return { qid: normalizeWikidataQid(cand.id), searchPayload: res };
        }
      }
    } catch (_) {}

    return {};
  }

  /**
   * Enriches a book using Wikidata + Wikipedia while preserving full untouched payloads.
   *
   * @param {{
   *   title: string,
   *   authors?: string[],
   *   isbn13?: string,
   *   isbn10?: string,
   *   openLibraryWorkKey?: string,
   *   wikidataQid?: string,
   *   language?: string,
   *   signal?: AbortSignal
   * }} input
   * @returns {Promise<{
   *   wikidataQid?: string,
   *   series?: import('../../../types/models.js').BookSeries,
   *   synopsis?: string,
   *   subjects: string[],
   *   targetAgeRange?: import('../../../types/models.js').TargetAgeRange,
   *   tags: import('../../../types/models.js').BookTag[],
   *   rawPayloads: {
   *     wikidata?: NonNullable<import('../../../types/models.js').BookPayloadArchive['wikidata']>,
   *     wikipedia?: NonNullable<import('../../../types/models.js').BookPayloadArchive['wikipedia']>
   *   }
   * }>}
   */
  async function enrichBook(input) {
    const langCode = resolveWikiLangCode(input.language);
    const fetchedAt = new Date().toISOString();
    /** @type {{ wikidata?: any, wikipedia?: any }} */
    const rawPayloads = {};

    /** @type {{ subjects: string[], tags: import('../../../types/models.js').BookTag[], series?: import('../../../types/models.js').BookSeries, targetAgeRange?: import('../../../types/models.js').TargetAgeRange }} */
    let wikidataResult = {
      subjects: [],
      tags: [],
    };
    let resolvedQid = normalizeWikidataQid(input.wikidataQid);
    let wikiTitleCandidate = '';
    let wikiLangCandidate = langCode;

    // Step 1: Wikidata lookup + claim label resolution
    const qidResolution = await resolveWikidataQid({ ...input, langCode });
    if (qidResolution.qid) {
      resolvedQid = qidResolution.qid;
      try {
        const entityParams = new URLSearchParams({
          action: 'wbgetentities',
          ids: resolvedQid,
          props: 'claims|descriptions|labels|sitelinks',
          languages: `${langCode}|en`,
          format: 'json',
          origin: '*',
        });
        const entityPayload = await fetchJson(
          `${WIKIDATA_API}?${entityParams.toString()}`,
          input.signal
        );
        const entity = entityPayload?.entities?.[resolvedQid];
        if (entity) {
          // Collect referenced QIDs for series (P179), genre (P136), subject (P921)
          const refQids = [];
          for (const prop of ['P179', 'P136', 'P921']) {
            for (const c of getClaims(entity, prop)) {
              const id = c?.mainsnak?.datavalue?.value?.id;
              if (id) refQids.push(id);
            }
          }
          const resolvedLabels = await fetchWikidataLabels(refQids, langCode, input.signal);
          const wikidataArchive = {
            fetchedAt,
            qid: resolvedQid,
            entity,
            resolvedLabels,
            ...(qidResolution.searchPayload ? { search: qidResolution.searchPayload } : {}),
          };
          rawPayloads.wikidata = wikidataArchive;
          const extracted = extractMetadataFromWikidataPayload(wikidataArchive, langCode);
          wikidataResult = {
            subjects: extracted.subjects,
            tags: extracted.tags,
            ...(extracted.series ? { series: extracted.series } : {}),
            ...(extracted.targetAgeRange ? { targetAgeRange: extracted.targetAgeRange } : {}),
          };
          if (extracted.wikipediaTitle) {
            wikiTitleCandidate = extracted.wikipediaTitle;
            wikiLangCandidate = extracted.wikipediaLang || langCode;
          }
        }
      } catch (_) {
        // Non-fatal: continue to Wikipedia fallback
      }
    }

    // Step 2: Wikipedia REST summary lookup (direct sitelink title or open search)
    /** @type {Record<string, any> | null} */
    let wikipediaSummary = null;
    if (wikiTitleCandidate) {
      try {
        const encoded = encodeURIComponent(wikiTitleCandidate.replace(/\s+/g, '_'));
        const summary = await fetchJson(
          `https://${wikiLangCandidate}.wikipedia.org/api/rest_v1/page/summary/${encoded}`,
          input.signal
        );
        if (summary && summary.extract && summary.type !== 'disambiguation') {
          wikipediaSummary = summary;
        }
      } catch (_) {}
    }

    if (!wikipediaSummary && input.title) {
      const searchQueries = [
        `${String(input.title).split(':')[0].trim()} ${input.authors?.[0] || ''}`.trim(),
        `${String(input.title).split(':')[0].trim()} book`.trim(),
      ];
      for (const query of searchQueries) {
        if (!query) continue;
        try {
          const searchParams = new URLSearchParams({
            action: 'query',
            list: 'search',
            srsearch: query,
            srlimit: '3',
            format: 'json',
            origin: '*',
          });
          const searchRes = await fetchJson(
            `https://${langCode}.wikipedia.org/w/api.php?${searchParams.toString()}`,
            input.signal
          );
          const firstHitTitle = searchRes?.query?.search?.[0]?.title;
          if (!firstHitTitle) continue;
          const summary = await fetchJson(
            `https://${langCode}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(firstHitTitle.replace(/\s+/g, '_'))}`,
            input.signal
          );
          if (isRelevantBookWikipediaSummary(summary, input.title, input.authors || [])) {
            wikipediaSummary = summary;
            wikiTitleCandidate = String(summary.title || firstHitTitle);
            wikiLangCandidate = langCode;
            break;
          }
        } catch (_) {}
      }
    }

    /** @type {{ series?: import('../../../types/models.js').BookSeries, synopsis?: string, targetAgeRange?: import('../../../types/models.js').TargetAgeRange, tags: import('../../../types/models.js').BookTag[] }} */
    let wikipediaResult = {
      tags: [],
    };
    if (wikipediaSummary) {
      const wikidataQidFromWiki = normalizeWikidataQid(wikipediaSummary.wikibase_item);
      if (!resolvedQid && wikidataQidFromWiki) {
        resolvedQid = wikidataQidFromWiki;
      }
      const wikiArchive = {
        fetchedAt,
        pageTitle: String(wikipediaSummary.title || wikiTitleCandidate),
        lang: wikiLangCandidate,
        url: wikipediaSummary?.content_urls?.desktop?.page,
        summary: wikipediaSummary,
      };
      rawPayloads.wikipedia = wikiArchive;
      wikipediaResult = extractMetadataFromWikipediaPayload(wikiArchive);
    }

    const mergedTags = mergeStructuredBookTags(
      wikidataResult.tags,
      wikipediaResult.tags,
      { maxTags: 12 }
    );

    const resolvedSeries = wikidataResult.series || wikipediaResult.series;
    const resolvedAge = wikidataResult.targetAgeRange || wikipediaResult.targetAgeRange;
    const resolvedSynopsis = wikipediaResult.synopsis;

    return {
      ...(resolvedQid ? { wikidataQid: resolvedQid } : {}),
      ...(resolvedSeries ? { series: resolvedSeries } : {}),
      ...(resolvedSynopsis ? { synopsis: resolvedSynopsis } : {}),
      subjects: wikidataResult.subjects,
      ...(resolvedAge ? { targetAgeRange: resolvedAge } : {}),
      tags: mergedTags,
      rawPayloads,
    };
  }

  return {
    id: 'wikimedia',
    label: 'Wikipedia & Wikidata',
    enrichBook,
  };
}
