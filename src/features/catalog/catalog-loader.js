/**
 * @fileoverview Canonical Catalog loader (`public/data/catalog.json`), `bunko-metadata` v2
 * field mapper, local `catalog_books` cache manager, read-time override merger, and
 * search/candidate conversion utilities with optional similarity neighbor support.
 */

import {
  deriveSummaryPitch,
  humanizeTagSlug,
  normalizeBookLanguage,
  normalizeBookSubjectList,
  normalizeBookTags,
  normalizeIsbn,
  normalizeTagSlugValue,
  syncTargetAgeRange,
} from '../../types/models.js';
import {
  mergeCatalogWithOverrides,
  normalizeCatalogBookRecord,
  normalizeSimilarNeighbors,
  serializeBookDimensions,
} from '../../core/db/schema.js';
import { cleanBookDescription, sanitizeCoverUrl } from './normalizer.js';
import { inferLocalTopicTags } from '../tagging/rule-tagger.js';

const SPINE_COLORS = ['teal', 'indigo', 'amber', 'rose', 'emerald'];

/** Bump whenever catalog-loader mapping adds new fields so stale IndexedDB caches refresh cleanly. */
export const CATALOG_MAPPING_VERSION = 3;

/**
 * Filters upstream placeholder tokens such as literal `'string'`.
 * @param {unknown} value
 * @returns {boolean}
 */
function isJunkPlaceholder(value) {
  const cleaned = String(value || '').trim().toLowerCase();
  return !cleaned || cleaned === 'string';
}

/**
 * Resolves the hosted `data/catalog.json` path respecting Vite `BASE_URL`
 * (e.g. `/repo/data/catalog.json` on GitHub Pages vs `./data/catalog.json` locally).
 * @returns {string}
 */
export function getDefaultCatalogJsonPath() {
  try {
    const envBase =
      typeof import.meta !== 'undefined' &&
      /** @type {any} */ (import.meta).env &&
      typeof (/** @type {any} */ (import.meta).env.BASE_URL) === 'string'
        ? String(/** @type {any} */ (import.meta).env.BASE_URL)
        : './';
    if (!envBase || envBase === './') return './data/catalog.json';
    const cleanBase = envBase.endsWith('/') ? envBase : `${envBase}/`;
    return `${cleanBase}data/catalog.json`;
  } catch (_) {
    return './data/catalog.json';
  }
}

/**
 * Maps explicit upstream publication format labels (e.g. `"Board book"`, `"Hardback"`, `"Paperback"`)
 * into the app's canonical `BookFormat`. Returns `undefined` if format is absent/unrecognized.
 * @param {unknown} rawFormat
 * @returns {import('../../types/models.js').BookFormat | undefined}
 */
function mapCatalogFormat(rawFormat) {
  const lower = String(rawFormat || '').trim().toLowerCase();
  if (!lower || lower === 'string') return undefined;
  if (
    lower.includes('board') ||
    lower.includes('rag book') ||
    lower.includes('bath book') ||
    lower.includes('cartonato') ||
    lower.includes('todo carton') ||
    lower.includes('libro de carton')
  ) {
    return 'board-book';
  }
  if (
    lower.includes('hardback') ||
    lower.includes('hardcover') ||
    lower.includes('tapa dura') ||
    lower.includes('copertina rigida') ||
    lower.includes('rilegato') ||
    lower.includes('cartone')
  ) {
    return 'hardcover';
  }
  if (
    lower.includes('paperback') ||
    lower.includes('softcover') ||
    lower.includes('tapa blanda') ||
    lower.includes('brossura') ||
    lower.includes('rustica') ||
    lower.includes('bolsillo')
  ) {
    return 'paperback';
  }
  return undefined;
}

/**
 * Extracts a 4-digit publication year from numeric years or date strings (`"10/09/2026"`, `"2007-01-01"`).
 * @param {unknown} rawYear
 * @param {unknown} rawDate
 * @returns {number | undefined}
 */
function parsePublishedYear(rawYear, rawDate) {
  if (typeof rawYear === 'number' && Number.isFinite(rawYear)) {
    const yr = Math.trunc(rawYear);
    if (yr >= 1450 && yr <= 2100) return yr;
  }
  const str = String(rawDate || '').trim();
  const match = /\b(1[4-9]\d{2}|20\d{2}|2100)\b/.exec(str);
  if (match) {
    return Number(match[1]);
  }
  return undefined;
}

/**
 * Cleans Thema / library classification prefixes (`"YNN: Animals & Nature"` -> `"Animals & Nature"`).
 * @param {string} raw
 * @returns {string}
 */
function cleanThemaLabel(raw) {
  return String(raw || '')
    .replace(/^[A-Z0-9]{2,6}:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Infers min/max age years from `bunko-metadata` `audience` block (`age_min_months`, `age_max_months`, `interest_age_raw`).
 * @param {Record<string, any>} item
 * @returns {{ ageMin?: number, ageMax?: number }}
 */
function parseCatalogAudienceAges(item) {
  const aud = item.audience && typeof item.audience === 'object' ? item.audience : {};
  let ageMin =
    typeof item.age_min === 'number' && Number.isFinite(item.age_min)
      ? Math.max(0, Math.round(item.age_min))
      : undefined;
  let ageMax =
    typeof item.age_max === 'number' && Number.isFinite(item.age_max)
      ? Math.max(0, Math.round(item.age_max))
      : undefined;

  if (ageMin === undefined && typeof aud.age_min_months === 'number' && Number.isFinite(aud.age_min_months)) {
    ageMin = Math.max(0, Math.round(aud.age_min_months / 12));
  }
  if (ageMax === undefined && typeof aud.age_max_months === 'number' && Number.isFinite(aud.age_max_months)) {
    ageMax = Math.max(ageMin ?? 0, Math.round(aud.age_max_months / 12));
  }

  if ((ageMin === undefined || ageMax === undefined) && typeof aud.interest_age_raw === 'string') {
    const raw = aud.interest_age_raw.trim();
    const rangeMatch = /(\d{1,2})\s*[-–to]+\s*(\d{1,2})/.exec(raw);
    if (rangeMatch) {
      if (ageMin === undefined) ageMin = Number(rangeMatch[1]);
      if (ageMax === undefined) ageMax = Number(rangeMatch[2]);
    } else {
      const plusMatch = /(\d{1,2})\s*\+/.exec(raw);
      if (plusMatch && ageMin === undefined) {
        ageMin = Number(plusMatch[1]);
      }
    }
  }

  if (ageMin !== undefined && ageMax !== undefined && ageMax < ageMin) {
    ageMax = ageMin;
  }

  return { ageMin, ageMax };
}

/**
 * Maps a single `bunko-metadata` v2 catalog item (or normalized catalog record) into a lean
 * `CatalogBookRecord` without storing heavy provenance internals (`commerce`, `ratings`, `extensions`).
 *
 * @param {Record<string, any>} rawItem
 * @returns {import('../../types/models.js').CatalogBookRecord | null}
 */
export function mapBunkoMetadataItemToCatalogRecord(rawItem) {
  if (!rawItem || typeof rawItem !== 'object') return null;

  // Already normalized CatalogBookRecord shape passthrough
  if (rawItem.source === 'canonical_catalog' && rawItem.book_key && !rawItem.identifiers && !rawItem.publication) {
    return normalizeCatalogBookRecord(rawItem);
  }

  const identifiers = rawItem.identifiers && typeof rawItem.identifiers === 'object' ? rawItem.identifiers : {};
  const pub = rawItem.publication && typeof rawItem.publication === 'object' ? rawItem.publication : {};
  const tax = rawItem.taxonomy && typeof rawItem.taxonomy === 'object' ? rawItem.taxonomy : {};
  const media = rawItem.media && typeof rawItem.media === 'object' ? rawItem.media : {};
  const curation = rawItem.curation && typeof rawItem.curation === 'object' ? rawItem.curation : {};
  const overrideBlock =
    curation.has_override && curation.override && typeof curation.override === 'object'
      ? curation.override
      : null;
  const overrideFields =
    overrideBlock?.fields && typeof overrideBlock.fields === 'object' ? overrideBlock.fields : {};

  const isbnCheck = normalizeIsbn(
    identifiers.isbn13 || rawItem.isbn_13 || rawItem.isbn13 || rawItem.book_key || ''
  );
  const isbn13 =
    isbnCheck.isbn13 ||
    (typeof identifiers.isbn13 === 'string' && identifiers.isbn13.trim()) ||
    (typeof rawItem.isbn_13 === 'string' && rawItem.isbn_13.trim()) ||
    undefined;
  const isbn10 =
    (typeof identifiers.isbn10 === 'string' && identifiers.isbn10.trim()) ||
    isbnCheck.isbn10 ||
    undefined;

  const bookKey = String(rawItem.book_key || isbn13 || rawItem.canonical_id || rawItem.id || '').trim();
  if (!bookKey) return null;

  const contributors = Array.isArray(rawItem.contributors)
    ? rawItem.contributors
        .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          name: String(c.name).trim(),
          ...(typeof c.role === 'string' && c.role.trim() ? { role: String(c.role).trim() } : {}),
        }))
    : [];

  const primaryAuthors = contributors
    .filter((c) => !c.role || c.role.toLowerCase() === 'author')
    .map((c) => c.name);
  const fallbackAuthors = contributors.map((c) => c.name);
  const rawAuthors = Array.isArray(rawItem.authors)
    ? rawItem.authors.map((a) => String(a || '').trim()).filter(Boolean)
    : [];
  const authors =
    rawAuthors.length > 0
      ? rawAuthors
      : primaryAuthors.length > 0
        ? primaryAuthors
        : fallbackAuthors.length > 0
          ? fallbackAuthors
          : ['Unknown Author'];

  const rawTitle = overrideFields.title ?? rawItem.title;
  const title = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : '';
  if (!title) return null;

  const rawSubtitle = overrideFields.subtitle ?? rawItem.subtitle;
  const subtitle =
    typeof rawSubtitle === 'string' && rawSubtitle.trim() ? rawSubtitle.trim() : undefined;

  const rawDescription = overrideFields.description ?? rawItem.description;
  const description =
    typeof rawDescription === 'string' && rawDescription.trim()
      ? cleanBookDescription(rawDescription).slice(0, 2000)
      : undefined;

  const publishedYear = parsePublishedYear(
    overrideFields.published_year ?? rawItem.published_year,
    pub.publish_date
  );
  const language = normalizeBookLanguage(overrideFields.language ?? pub.language ?? rawItem.language) || undefined;
  const pageCountRaw = Number(overrideFields.page_count ?? pub.page_count ?? rawItem.page_count);
  const pageCount =
    Number.isFinite(pageCountRaw) && pageCountRaw > 0 ? Math.trunc(pageCountRaw) : undefined;
  const format = mapCatalogFormat(overrideFields.format ?? pub.format ?? rawItem.format);

  const { ageMin, ageMax } = parseCatalogAudienceAges(rawItem);
  const effectiveAgeMin =
    typeof overrideFields.age_min === 'number' ? overrideFields.age_min : ageMin;
  const effectiveAgeMax =
    typeof overrideFields.age_max === 'number' ? overrideFields.age_max : ageMax;

  const rawStage = String(overrideFields.reading_stage ?? rawItem.reading_stage ?? '').trim().toLowerCase();
  /** @type {import('../../types/models.js').ReadingStage | undefined} */
  const readingStage =
    rawStage === 'board-toddler' ||
    rawStage === 'picture-book' ||
    rawStage === 'early-reader' ||
    rawStage === 'chapter-book' ||
    rawStage === 'middle-grade' ||
    rawStage === 'teen-ya' ||
    rawStage === 'adult'
      ? rawStage
      : undefined;

  const rawCategories = Array.isArray(tax.categories)
    ? tax.categories
        .filter((/** @type {any} */ c) => !isJunkPlaceholder(c))
        .map(cleanThemaLabel)
        .filter((/** @type {any} */ c) => !isJunkPlaceholder(c))
    : [];
  const rawSubjects = Array.isArray(tax.tags)
    ? tax.tags.filter((/** @type {any} */ t) => !isJunkPlaceholder(t))
    : [];
  const subjects = normalizeBookSubjectList([...rawCategories, ...rawSubjects], 16);

  const removedTagSet = new Set(
    Array.isArray(overrideBlock?.remove_tags)
      ? overrideBlock.remove_tags
          .filter((/** @type {any} */ t) => !isJunkPlaceholder(t))
          .map((/** @type {any} */ t) => normalizeTagSlugValue(t))
          .filter(Boolean)
      : []
  );

  const modelTagTokens = [];
  if (tax.model_tags && typeof tax.model_tags === 'object') {
    for (const val of Object.values(tax.model_tags)) {
      if (Array.isArray(val)) {
        modelTagTokens.push(...val);
      } else if (typeof val === 'string') {
        modelTagTokens.push(val);
      }
    }
  }

  const rawConsensus = Array.isArray(tax.consensus_tags)
    ? tax.consensus_tags.filter((/** @type {any} */ t) => !isJunkPlaceholder(t))
    : [];
  const rawAddedTags = Array.isArray(overrideBlock?.add_tags)
    ? overrideBlock.add_tags.filter((/** @type {any} */ t) => !isJunkPlaceholder(t))
    : [];
  const ruleInferred = inferLocalTopicTags({
    title,
    subjects,
    synopsis: description,
  });

  const normalizedTagSlugs = Array.from(
    new Set(
      [...rawConsensus, ...modelTagTokens, ...rawAddedTags, ...ruleInferred]
        .filter((t) => !isJunkPlaceholder(t))
        .map((t) => normalizeTagSlugValue(String(t || '')))
        .filter((slug) => slug && slug.length >= 2 && slug !== 'string' && !removedTagSet.has(slug))
    )
  ).slice(0, 24);

  const rawCover = overrideFields.cover_url ?? media.cover_url ?? rawItem.cover_url;
  const coverUrl =
    sanitizeCoverUrl(rawCover) ||
    (isbn13 ? `https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg?default=false` : undefined);

  const rawDimensions =
    overrideFields.dimensions ?? pub.dimensions_text ?? pub.dimensions ?? rawItem.dimensions_text ?? rawItem.dimensions;
  const dimensions = serializeBookDimensions(rawDimensions);
  const rawPublisher = overrideFields.publisher ?? pub.publisher ?? rawItem.publisher;
  const publisher =
    typeof rawPublisher === 'string' && !isJunkPlaceholder(rawPublisher)
      ? rawPublisher.trim().slice(0, 120)
      : undefined;
  const rawEdition = overrideFields.edition ?? pub.edition ?? rawItem.edition;
  const edition =
    typeof rawEdition === 'string' && !isJunkPlaceholder(rawEdition)
      ? rawEdition.trim().slice(0, 120)
      : undefined;

  const weightRaw = Number(overrideFields.weight_grams ?? pub.weight_grams ?? rawItem.weight_grams);
  const weightGrams =
    Number.isFinite(weightRaw) && weightRaw > 0 ? Math.round(weightRaw) : undefined;

  const primaryRating =
    rawItem.ratings && typeof rawItem.ratings === 'object' && rawItem.ratings.primary && typeof rawItem.ratings.primary === 'object'
      ? rawItem.ratings.primary
      : null;
  const avgRatingRaw = Number(primaryRating?.average);
  const averageRating =
    Number.isFinite(avgRatingRaw) && avgRatingRaw > 0
      ? Math.round(avgRatingRaw * 100) / 100
      : undefined;
  const ratingsCountRaw = Number(primaryRating?.count);
  const ratingsCount =
    Number.isFinite(ratingsCountRaw) && ratingsCountRaw >= 0
      ? Math.trunc(ratingsCountRaw)
      : undefined;
  const ratingSource =
    typeof primaryRating?.source === 'string' && !isJunkPlaceholder(primaryRating.source)
      ? primaryRating.source.trim().slice(0, 60)
      : undefined;

  const neighbors = normalizeSimilarNeighbors(rawItem.neighbors || rawItem.similar_books);

  return normalizeCatalogBookRecord({
    book_key: bookKey,
    id: String(rawItem.canonical_id || rawItem.id || `cat_${bookKey}`),
    ...(typeof rawItem.canonical_id === 'string' && rawItem.canonical_id.trim()
      ? { canonical_id: rawItem.canonical_id.trim() }
      : {}),
    ...(isbn13 ? { isbn_13: isbn13 } : {}),
    ...(isbn10 ? { isbn_10: isbn10 } : {}),
    title,
    ...(subtitle ? { subtitle } : {}),
    authors,
    ...(contributors.length > 0 ? { contributors } : {}),
    ...(publishedYear ? { published_year: publishedYear } : {}),
    ...(publisher ? { publisher } : {}),
    ...(language ? { language } : {}),
    ...(pageCount ? { page_count: pageCount } : {}),
    ...(format ? { format } : {}),
    ...(edition ? { edition } : {}),
    ...(dimensions ? { dimensions } : {}),
    ...(weightGrams ? { weight_grams: weightGrams } : {}),
    ...(averageRating !== undefined ? { average_rating: averageRating } : {}),
    ...(ratingsCount !== undefined ? { ratings_count: ratingsCount } : {}),
    ...(ratingSource ? { rating_source: ratingSource } : {}),
    ...(description ? { description } : {}),
    subjects,
    tags: normalizedTagSlugs,
    ...(typeof rawItem.series_name === 'string' && rawItem.series_name.trim()
      ? { series_name: rawItem.series_name.trim() }
      : {}),
    ...(rawItem.series_number !== undefined ? { series_number: rawItem.series_number } : {}),
    ...(effectiveAgeMin !== undefined ? { age_min: effectiveAgeMin } : {}),
    ...(effectiveAgeMax !== undefined ? { age_max: effectiveAgeMax } : {}),
    ...(readingStage ? { reading_stage: readingStage } : {}),
    ...(coverUrl ? { cover_url: coverUrl } : {}),
    ...(typeof media.source_url === 'string' && media.source_url.trim()
      ? { source_url: media.source_url.trim() }
      : {}),
    ...(neighbors ? { neighbors } : {}),
    ...(overrideBlock ? { curation_override: overrideBlock } : {}),
    source: 'canonical_catalog',
    ...(typeof rawItem.schema_version === 'number' ? { schema_version: rawItem.schema_version } : {}),
    updated_at:
      (typeof overrideBlock?.updated_at === 'string' && overrideBlock.updated_at) ||
      new Date().toISOString(),
  });
}

/**
 * Parses a raw `catalog.json` string or JSON envelope (`{ schema_version, exported_at, total, items }`)
 * into normalized `CatalogBookRecord[]`.
 * @param {string | Record<string, any> | Array<Record<string, any>>} rawPayload
 * @returns {{
 *   schemaVersion: number,
 *   exportedAt: string,
 *   total: number,
 *   records: import('../../types/models.js').CatalogBookRecord[]
 * }}
 */
export function parseCatalogJsonPayload(rawPayload) {
  const parsed =
    typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Catalog JSON payload must be a valid object or array.');
  }

  const envelope = Array.isArray(parsed)
    ? { schema_version: 2, exported_at: '', total: parsed.length, items: parsed }
    : /** @type {Record<string, any>} */ (parsed);

  const rawItems = Array.isArray(envelope.items)
    ? envelope.items
    : Array.isArray(envelope.books)
      ? envelope.books
      : [];

  /** @type {import('../../types/models.js').CatalogBookRecord[]} */
  const records = [];
  const seenKeys = new Set();

  for (const item of rawItems) {
    const mapped = mapBunkoMetadataItemToCatalogRecord(item);
    if (!mapped || seenKeys.has(mapped.book_key)) continue;
    seenKeys.add(mapped.book_key);
    records.push(mapped);
  }

  return {
    schemaVersion: Number(envelope.schema_version) || 2,
    exportedAt: typeof envelope.exported_at === 'string' ? envelope.exported_at : '',
    total: Number(envelope.total) || records.length,
    records,
  };
}

/**
 * Fast deterministic 64-bit dual FNV-1a + length fingerprint for `catalog.json` text payloads.
 * Runs synchronously in ~2 ms on 2 MB strings without needing WebCrypto async overhead.
 * @param {string} text
 * @returns {string}
 */
export function computeCatalogPayloadHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const len = text.length;
  for (let i = 0; i < len; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv2-${len}-${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}

/**
 * Loads `public/data/catalog.json` (or cached `catalog_books` table), caches canonical items
 * in IndexedDB/localStorage/memory via `repositories`, and optionally applies local read-time overrides.
 *
 * Checks HTTP 304 / ETag / Last-Modified and fast payload content hash before running the heavy
 * 1,790-item catalog normalization so unchanged startups skip both parsing and DB rewrites.
 *
 * @param {{
 *   repositories: ReturnType<typeof import('../../core/db/repositories.js').createDatabaseRepositories>,
 *   url?: string,
 *   forceRefresh?: boolean,
 *   includeLocalOverrides?: boolean,
 *   fetcher?: typeof fetch,
 *   catalogData?: string | Record<string, any>,
 *   existingRawRecords?: import('../../types/models.js').CatalogBookRecord[]
 * }} params
 * @returns {Promise<{
 *   records: import('../../types/models.js').CatalogBookRecord[],
 *   rawRecords?: import('../../types/models.js').CatalogBookRecord[],
 *   source: 'cache' | 'fetched' | 'offline-cache' | 'empty',
 *   unchanged?: boolean,
 *   exportedAt: string,
 *   count: number
 * }>}
 */
export async function loadCanonicalCatalog({
  repositories,
  url,
  forceRefresh = false,
  includeLocalOverrides = true,
  fetcher,
  catalogData,
  existingRawRecords,
}) {
  const meta = await repositories.syncMeta.get();
  const cachedCount =
    Array.isArray(existingRawRecords) && existingRawRecords.length > 0
      ? existingRawRecords.length
      : await repositories.catalogBooks.count();

  /**
   * @param {import('../../types/models.js').CatalogBookRecord[]} list
   */
  const maybeMergeOverrides = async (list) => {
    if (!includeLocalOverrides || list.length === 0) return list;
    const allOverrides = await repositories.overrides.list();
    return mergeCatalogWithOverrides(list, allOverrides);
  };

  /**
   * @returns {Promise<import('../../types/models.js').CatalogBookRecord[]>}
   */
  const loadCachedRawRecords = async () => {
    if (Array.isArray(existingRawRecords) && existingRawRecords.length === cachedCount && cachedCount > 0) {
      return existingRawRecords;
    }
    return repositories.catalogBooks.getAll();
  };

  if (catalogData !== undefined) {
    const rawText = typeof catalogData === 'string' ? catalogData : '';
    const catalogHash = rawText ? computeCatalogPayloadHash(rawText) : undefined;
    const parsed = parseCatalogJsonPayload(catalogData);
    await repositories.catalogBooks.clear();
    await repositories.catalogBooks.bulkUpsert(parsed.records);
    await repositories.syncMeta.update({
      catalogVersion: parsed.exportedAt || `v${parsed.schemaVersion}`,
      ...(catalogHash ? { catalogHash } : {}),
      catalogLoadedAt: new Date().toISOString(),
      catalogCount: parsed.records.length,
      catalogMappingVersion: CATALOG_MAPPING_VERSION,
    });
    return {
      records: await maybeMergeOverrides(parsed.records),
      rawRecords: parsed.records,
      source: 'fetched',
      exportedAt: parsed.exportedAt,
      count: parsed.records.length,
    };
  }

  const fetchImpl = fetcher || (typeof fetch === 'function' ? fetch : null);
  const targetUrl = url || getDefaultCatalogJsonPath();

  const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const canUseCacheFastPath =
    !forceRefresh &&
    cachedCount > 0 &&
    Boolean(meta.catalogLoadedAt) &&
    meta.catalogMappingVersion === CATALOG_MAPPING_VERSION;

  if (canUseCacheFastPath && (!fetchImpl || isBrowserOffline)) {
    const cached = await loadCachedRawRecords();
    if (cached.length > 0) {
      return {
        records: await maybeMergeOverrides(cached),
        rawRecords: cached,
        source: 'cache',
        unchanged: true,
        exportedAt: meta.catalogVersion || '',
        count: cached.length,
      };
    }
  }

  if (fetchImpl) {
    try {
      /** @type {Record<string, string>} */
      const reqHeaders = { Accept: 'application/json' };
      if (canUseCacheFastPath) {
        if (meta.catalogEtag) reqHeaders['If-None-Match'] = meta.catalogEtag;
        if (meta.catalogLastModified) reqHeaders['If-Modified-Since'] = meta.catalogLastModified;
      }

      const response = await fetchImpl(targetUrl, {
        headers: reqHeaders,
      });

      if (response.status === 304 && canUseCacheFastPath) {
        const cached = await loadCachedRawRecords();
        if (cached.length > 0) {
          return {
            records: await maybeMergeOverrides(cached),
            rawRecords: cached,
            source: 'cache',
            unchanged: true,
            exportedAt: meta.catalogVersion || '',
            count: cached.length,
          };
        }
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} loading canonical catalog`);
      }

      const responseEtag = response.headers?.get?.('etag') || '';
      const responseLastMod = response.headers?.get?.('last-modified') || '';

      if (
        canUseCacheFastPath &&
        ((responseEtag && meta.catalogEtag && responseEtag === meta.catalogEtag) ||
          (responseLastMod && meta.catalogLastModified && responseLastMod === meta.catalogLastModified))
      ) {
        try {
          await response.body?.cancel?.();
        } catch (_) {}
        const cached = await loadCachedRawRecords();
        if (cached.length > 0) {
          return {
            records: await maybeMergeOverrides(cached),
            rawRecords: cached,
            source: 'cache',
            unchanged: true,
            exportedAt: meta.catalogVersion || '',
            count: cached.length,
          };
        }
      }

      /** @type {any} */
      let payload;
      /** @type {string | undefined} */
      let payloadHash;

      if (typeof response.text === 'function') {
        const rawText = await response.text();
        payloadHash = computeCatalogPayloadHash(rawText);
        if (canUseCacheFastPath && meta.catalogHash && meta.catalogHash === payloadHash) {
          if (
            (responseEtag && responseEtag !== meta.catalogEtag) ||
            (responseLastMod && responseLastMod !== meta.catalogLastModified)
          ) {
            await repositories.syncMeta.update({
              ...(responseEtag ? { catalogEtag: responseEtag } : {}),
              ...(responseLastMod ? { catalogLastModified: responseLastMod } : {}),
            });
          }
          const cached = await loadCachedRawRecords();
          if (cached.length > 0) {
            return {
              records: await maybeMergeOverrides(cached),
              rawRecords: cached,
              source: 'cache',
              unchanged: true,
              exportedAt: meta.catalogVersion || '',
              count: cached.length,
            };
          }
        }
        payload = JSON.parse(rawText);
      } else {
        payload = await response.json();
      }

      // Check envelope exported_at + item count BEFORE mapping all 1,790 records
      if (canUseCacheFastPath && payload && typeof payload === 'object') {
        const rawItems = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload.books)
              ? payload.books
              : [];
        const envExportedAt =
          !Array.isArray(payload) && typeof payload.exported_at === 'string'
            ? payload.exported_at
            : '';
        if (
          rawItems.length > 0 &&
          rawItems.length === cachedCount &&
          envExportedAt &&
          meta.catalogVersion === envExportedAt
        ) {
          await repositories.syncMeta.update({
            ...(payloadHash ? { catalogHash: payloadHash } : {}),
            ...(responseEtag ? { catalogEtag: responseEtag } : {}),
            ...(responseLastMod ? { catalogLastModified: responseLastMod } : {}),
          });
          const cached = await loadCachedRawRecords();
          if (cached.length > 0) {
            return {
              records: await maybeMergeOverrides(cached),
              rawRecords: cached,
              source: 'cache',
              unchanged: true,
              exportedAt: envExportedAt,
              count: cached.length,
            };
          }
        }
      }

      const parsed = parseCatalogJsonPayload(payload);

      if (parsed.records.length > 0) {
        const alreadySameVersion =
          canUseCacheFastPath &&
          cachedCount === parsed.records.length &&
          Boolean(parsed.exportedAt && meta.catalogVersion === parsed.exportedAt);

        if (!alreadySameVersion) {
          await repositories.catalogBooks.clear();
          await repositories.catalogBooks.bulkUpsert(parsed.records);
          await repositories.syncMeta.update({
            catalogVersion: parsed.exportedAt || `v${parsed.schemaVersion}`,
            ...(payloadHash ? { catalogHash: payloadHash } : {}),
            ...(responseEtag ? { catalogEtag: responseEtag } : {}),
            ...(responseLastMod ? { catalogLastModified: responseLastMod } : {}),
            catalogLoadedAt: new Date().toISOString(),
            catalogCount: parsed.records.length,
            catalogMappingVersion: CATALOG_MAPPING_VERSION,
          });
        } else if (payloadHash || responseEtag || responseLastMod) {
          await repositories.syncMeta.update({
            ...(payloadHash ? { catalogHash: payloadHash } : {}),
            ...(responseEtag ? { catalogEtag: responseEtag } : {}),
            ...(responseLastMod ? { catalogLastModified: responseLastMod } : {}),
          });
        }
      }

      return {
        records: await maybeMergeOverrides(parsed.records),
        rawRecords: parsed.records,
        source: 'fetched',
        exportedAt: parsed.exportedAt,
        count: parsed.records.length,
      };
    } catch (_) {
      // Fall back gracefully to local cache when offline
    }
  }

  const offlineCached = await loadCachedRawRecords();
  if (offlineCached.length > 0) {
    return {
      records: await maybeMergeOverrides(offlineCached),
      rawRecords: offlineCached,
      source: 'offline-cache',
      unchanged: true,
      exportedAt: meta.catalogVersion || '',
      count: offlineCached.length,
    };
  }

  return {
    records: [],
    rawRecords: [],
    source: 'empty',
    exportedAt: '',
    count: 0,
  };
}

/**
 * Deterministic archival cloth spine color from book key / title.
 * @param {string} key
 * @returns {string}
 */
function pickSpineColor(key) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return SPINE_COLORS[hash % SPINE_COLORS.length];
}

/**
 * WeakMap caches keyed by `CatalogBookRecord` object reference so repeated conversions across
 * Home, Library, Search, and BookInspectorModal are O(1) without recomputing tags or age ranges.
 * @type {WeakMap<import('../../types/models.js').CatalogBookRecord, import('./normalizer.js').BookCandidate>}
 */
const catalogCandidateWeakCache = new WeakMap();

/** @type {WeakMap<import('../../types/models.js').CatalogBookRecord, import('../../types/models.js').Book>} */
const catalogBookWeakCache = new WeakMap();

/**
 * Converts a `CatalogBookRecord` (optionally already merged with overrides) into a `BookCandidate`.
 * @param {import('../../types/models.js').CatalogBookRecord} record
 * @returns {import('./normalizer.js').BookCandidate}
 */
export function catalogBookRecordToCandidate(record) {
  if (record && typeof record === 'object') {
    const cached = catalogCandidateWeakCache.get(record);
    if (cached) return cached;
  }

  const ageSynced = syncTargetAgeRange(
    undefined,
    record.age_min,
    record.age_max,
    'curated'
  );
  const structuredTags = normalizeBookTags(
    (record.tags || []).map((slug) => ({
      slug,
      label: humanizeTagSlug(slug),
      source: 'curated',
    })),
    { defaultSource: 'curated', maxTags: 24 }
  );

  const rawRatingSource = String(record.rating_source || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
  /** @type {'google-books' | 'open-library' | undefined} */
  const mappedRatingProvider =
    rawRatingSource === 'google-books'
      ? 'google-books'
      : rawRatingSource === 'open-library'
        ? 'open-library'
        : undefined;

  /** @type {import('./normalizer.js').BookCandidate} */
  const candidate = {
    candidateKey: `catalog:${record.book_key}`,
    book_key: record.book_key,
    isbn13: record.isbn_13 || '',
    ...(record.isbn_10 ? { isbn10: record.isbn_10 } : {}),
    title: record.title,
    ...(record.subtitle ? { subtitle: record.subtitle } : {}),
    authors: record.authors.length > 0 ? [...record.authors] : ['Unknown Author'],
    ...(Array.isArray(record.contributors) && record.contributors.length > 0
      ? { contributors: record.contributors }
      : {}),
    ...(record.published_year ? { publishedYear: record.published_year } : {}),
    ...(record.publisher ? { publisher: record.publisher } : {}),
    ...(record.edition ? { edition: record.edition } : {}),
    ...(record.page_count ? { pageCount: record.page_count } : {}),
    ...(record.format ? { format: record.format } : {}),
    ...(record.dimensions ? { dimensions: record.dimensions } : {}),
    ...(typeof ageSynced.ageMin === 'number' ? { ageMin: ageSynced.ageMin } : {}),
    ...(typeof ageSynced.ageMax === 'number' ? { ageMax: ageSynced.ageMax } : {}),
    ...(ageSynced.targetAgeRange ? { targetAgeRange: ageSynced.targetAgeRange } : {}),
    ...(record.reading_stage ? { readingStage: record.reading_stage } : {}),
    subjects: [...(record.subjects || [])],
    tags: structuredTags,
    ...(record.series_name
      ? {
          series: {
            name: record.series_name,
            ...(record.series_number !== undefined ? { number: record.series_number } : {}),
            source: 'curated',
          },
        }
      : {}),
    ...(record.cover_url ? { coverUrl: record.cover_url } : {}),
    ...(record.description ? { synopsis: record.description } : {}),
    ...(record.description ? { summaryPitch: deriveSummaryPitch(record.description) } : {}),
    ...(record.language ? { language: record.language } : {}),
    ...(typeof record.average_rating === 'number' ? { averageRating: record.average_rating } : {}),
    ...(typeof record.ratings_count === 'number' ? { ratingsCount: record.ratings_count } : {}),
    ...(mappedRatingProvider ? { averageRatingProvider: mappedRatingProvider } : {}),
    ...(record.source_url ? { previewLink: record.source_url } : {}),
    ...(record.neighbors ? { neighbors: record.neighbors } : {}),
    spineColor: pickSpineColor(record.book_key || record.title),
    sources: [
      {
        provider: 'canonical-catalog',
        externalId: record.book_key,
        fetchedAt: record.updated_at || new Date().toISOString(),
      },
    ],
  };

  if (record && typeof record === 'object') {
    catalogCandidateWeakCache.set(record, candidate);
  }
  return candidate;
}

/**
 * Converts a `CatalogBookRecord` into a read-only `Book` representation for similarity
 * ranking or preview rendering.
 * @param {import('../../types/models.js').CatalogBookRecord} record
 * @returns {import('../../types/models.js').Book}
 */
export function catalogBookRecordToBook(record) {
  if (record && typeof record === 'object') {
    const cached = catalogBookWeakCache.get(record);
    if (cached) return cached;
  }
  const candidate = catalogBookRecordToCandidate(record);
  /** @type {import('../../types/models.js').Book} */
  const book = {
    ...candidate,
    id: record.id || `cat_${record.book_key}`,
    collectionStatus: 'interested',
    addedAt: record.updated_at || candidate.sources?.[0]?.fetchedAt || new Date().toISOString(),
  };
  if (record && typeof record === 'object') {
    catalogBookWeakCache.set(record, book);
  }
  return book;
}

/**
 * Searches locally cached `CatalogBookRecord[]` by ISBN-13/10, book_key, title, author, or tag slugs.
 * Useful for instant local matches before querying remote Google Books / Open Library APIs.
 *
 * @param {import('../../types/models.js').CatalogBookRecord[]} records
 * @param {string} rawQuery
 * @param {{ limit?: number, language?: string }} [opts]
 * @returns {import('../../types/models.js').CatalogBookRecord[]}
 */
export function searchCatalogRecords(records, rawQuery, opts = {}) {
  const query = String(rawQuery || '').trim();
  const limit = Math.max(1, opts.limit || 20);
  if (!query || !Array.isArray(records) || records.length === 0) return [];

  const isbnCheck = normalizeIsbn(query);
  if (isbnCheck.valid && isbnCheck.isbn13) {
    const exact = records.filter(
      (r) =>
        r.book_key === isbnCheck.isbn13 ||
        r.isbn_13 === isbnCheck.isbn13 ||
        (isbnCheck.isbn10 && r.isbn_10 === isbnCheck.isbn10)
    );
    if (exact.length > 0) return exact.slice(0, limit);
  }

  const lower = query.toLowerCase();
  const tokens = lower.split(/\s+/).filter((t) => t.length >= 2);
  const targetLang = opts.language ? normalizeBookLanguage(opts.language) : '';

  /** @type {Array<{ record: import('../../types/models.js').CatalogBookRecord, score: number }>} */
  const scored = [];

  for (const record of records) {
    if (targetLang && record.language && record.language !== targetLang) continue;
    const titleLower = record.title.toLowerCase();
    const authorLower = record.authors.join(' ').toLowerCase();
    const tagsLower = (record.tags || []).join(' ');

    let score = 0;
    if (titleLower === lower) score += 120;
    else if (titleLower.startsWith(lower)) score += 80;
    else if (titleLower.includes(lower)) score += 50;

    if (authorLower.includes(lower)) score += 45;
    if (tagsLower.includes(lower)) score += 20;

    if (score === 0 && tokens.length > 0) {
      const hay = `${titleLower} ${authorLower} ${tagsLower} ${(record.subjects || []).join(' ').toLowerCase()}`;
      const hits = tokens.filter((tok) => hay.includes(tok)).length;
      if (hits === tokens.length) score += 28;
      else if (hits > 0 && tokens.length >= 2 && hits >= Math.ceil(tokens.length * 0.6)) {
        score += hits * 8;
      }
    }

    if (score > 0) {
      scored.push({ record, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.record.title.localeCompare(b.record.title);
  });

  return scored.slice(0, limit).map((s) => s.record);
}
