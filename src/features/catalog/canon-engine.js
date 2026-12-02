/**
 * @fileoverview Curated Discovery Canon engine:
 * - Privacy-safe conversion between Household Books and shareable `CanonBookEntry` records
 * - Strict GitHub/HTTPS raw URL normalization & schema validation for remote JSON sharing
 * - Offline-first ranking for Home Discovery & Bunko Personal Librarian recommendations
 */

import { DEFAULT_CURATED_CANON_ENTRIES, DEFAULT_CURATED_CANON_META } from '../../data/curated-canon.js';
import {
  deriveSummaryPitch,
  getBookSeriesName,
  getBookSynopsis,
  getBookTagSlugs,
  getEffectiveProfileAge,
  humanizeTagSlug,
  normalizeBookLanguage,
  normalizeBookLanguageList,
  normalizeBookTags,
  normalizeCollectionStatus,
  normalizeIsbn,
  normalizeTagSlugValue,
  syncTargetAgeRange,
} from '../../types/models.js';

const MAX_CANON_JSON_BYTES = 2_000_000;
const MAX_CANON_ENTRIES = 500;
const VALID_FORMATS = new Set(['board-book', 'hardcover', 'paperback']);
const VALID_STAGES = new Set([
  'board-toddler',
  'picture-book',
  'early-reader',
  'chapter-book',
  'middle-grade',
  'teen-ya',
  'adult',
]);

/**
 * Checks whether a hostname points to loopback or private/local network ranges.
 * @param {string} hostname
 * @returns {boolean}
 */
function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const match172 = /^172\.(\d{1,3})\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (/^(fc|fd|fe80):/i.test(host)) {
    return true;
  }
  return false;
}

/**
 * Normalizes a user-pasted GitHub URL (repo blob/raw URL, raw.githubusercontent.com URL,
 * or same-origin `/curated-canon.json`) into a safe fetchable HTTPS/relative URL.
 * Blocks insecure schemes (`http:`, `javascript:`, `file:`, `data:`), embedded credentials, and private IPs.
 *
 * @param {string | undefined | null} rawInput
 * @returns {{ ok: boolean, normalizedUrl: string, displayLabel: string, error?: string }}
 */
export function normalizeGitHubCanonUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error: 'Enter a GitHub JSON URL or raw HTTPS link.',
    };
  }

  // Allow safe same-origin static canon paths directly (root or GitHub Pages subpath like `/repo/curated-canon.json`)
  const isCleanSameOriginCanonPath =
    trimmed === './curated-canon.json' ||
    trimmed === '/curated-canon.json' ||
    (!trimmed.includes('..') &&
      !trimmed.includes('//') &&
      !trimmed.includes('?') &&
      !trimmed.includes('#') &&
      /^\/[a-zA-Z0-9._~/-]+\/curated-canon\.json$/.test(trimmed));
  if (isCleanSameOriginCanonPath) {
    return {
      ok: true,
      normalizedUrl: trimmed,
      displayLabel: 'App Bundled Canon',
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_) {
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error: 'Enter a valid https:// URL.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error: 'Only HTTPS URLs (such as github.com or raw.githubusercontent.com) are allowed.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error: 'URLs cannot contain embedded credentials.',
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error: 'Private or loopback network hosts are not allowed.',
    };
  }

  const hostLower = parsed.hostname.toLowerCase();
  const pathParts = parsed.pathname.split('/').filter(Boolean);

  // Convert github.com/<owner>/<repo>/blob/<branch>/<path...> or /raw/... to raw.githubusercontent.com
  if (hostLower === 'github.com' || hostLower === 'www.github.com') {
    if (pathParts.length >= 5 && (pathParts[2] === 'blob' || pathParts[2] === 'raw')) {
      const owner = pathParts[0];
      const repo = pathParts[1];
      const branch = pathParts[3];
      const filePath = pathParts.slice(4).join('/');
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
      return {
        ok: true,
        normalizedUrl: rawUrl,
        displayLabel: `GitHub · ${owner}/${repo} (${branch})`,
      };
    }
    return {
      ok: false,
      normalizedUrl: '',
      displayLabel: '',
      error:
        'Paste a link to the JSON file itself (e.g. https://github.com/user/repo/blob/main/public/curated-canon.json).',
    };
  }

  if (hostLower === 'raw.githubusercontent.com') {
    if (pathParts.length >= 4) {
      const [owner, repo, branch] = pathParts;
      return {
        ok: true,
        normalizedUrl: parsed.toString(),
        displayLabel: `GitHub · ${owner}/${repo} (${branch})`,
      };
    }
  }

  if (hostLower === 'gist.github.com' && pathParts.length >= 2 && !parsed.pathname.endsWith('/raw')) {
    const cleanGistRaw = `https://gist.githubusercontent.com/${pathParts[0]}/${pathParts[1]}/raw`;
    return {
      ok: true,
      normalizedUrl: cleanGistRaw,
      displayLabel: `GitHub Gist · ${pathParts[0]}`,
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    displayLabel: `${hostLower}`,
  };
}

/**
 * Sanitizes cover URLs so untrusted remote canon files can never smuggle `javascript:` or unsafe schemes.
 * @param {unknown} rawUrl
 * @returns {string | undefined}
 */
export function sanitizeCanonCoverUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim().slice(0, 600);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
    if (parsed.protocol === 'http:' && parsed.hostname === 'books.google.com') {
      parsed.protocol = 'https:';
      return parsed.toString();
    }
  } catch (_) {
    return undefined;
  }
  return undefined;
}

/**
 * Resolves a verified HTTPS cover URL for a canon entry, falling back to an Open Library
 * ISBN cover URL when an ISBN is present so canon picks and Discovery seeds include art.
 * @param {unknown} rawUrl
 * @param {string} [isbn13]
 * @param {string} [isbn10]
 * @returns {string | undefined}
 */
export function resolveCanonCoverUrl(rawUrl, isbn13, isbn10) {
  const sanitized = sanitizeCanonCoverUrl(rawUrl);
  if (sanitized) return sanitized;
  const cleanIsbn = normalizeIsbn(isbn13 || isbn10 || '');
  const code = cleanIsbn.isbn13 || cleanIsbn.isbn10;
  if (code) {
    return `https://covers.openlibrary.org/b/isbn/${code}-L.jpg?default=false`;
  }
  return undefined;
}

/**
 * Generates a deterministic safe canon slug ID from ISBN or title + primary author.
 * @param {{ isbn13?: string, title?: string, authors?: string[] }} input
 * @param {number} [fallbackIdx=0]
 * @returns {string}
 */
export function createCanonEntryId(input, fallbackIdx = 0) {
  const isbn = normalizeIsbn(input?.isbn13 || '').isbn13;
  if (isbn) return `canon_${isbn}`;
  const slugBase = String(input?.title || `entry_${fallbackIdx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const authorSlug = String(input?.authors?.[0] || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return `canon_${slugBase || 'book'}${authorSlug ? `_${authorSlug}` : ''}`;
}

/**
 * Strictly normalizes and allow-lists a raw CanonBookEntry object (safe against untrusted JSON payloads).
 * @param {unknown} raw
 * @param {number} [fallbackIdx=0]
 * @returns {import('../../types/models.js').CanonBookEntry | null}
 */
export function normalizeCanonEntry(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const obj = /** @type {Record<string, any>} */ (raw);
  const title = typeof obj.title === 'string' ? obj.title.replace(/\s+/g, ' ').trim().slice(0, 180) : '';
  if (!title) return null;

  const authors = Array.isArray(obj.authors)
    ? Array.from(
        new Set(
          obj.authors
            .map((a) => String(a || '').replace(/\s+/g, ' ').trim().slice(0, 80))
            .filter(Boolean)
        )
      ).slice(0, 8)
    : typeof obj.author === 'string' && obj.author.trim()
      ? [obj.author.trim().slice(0, 80)]
      : ['Unknown Author'];

  const isbnCheck13 = normalizeIsbn(obj.isbn13 || obj.isbn || '');
  const isbn13 = isbnCheck13.isbn13 || undefined;
  const isbn10 =
    typeof obj.isbn10 === 'string' && obj.isbn10.trim()
      ? normalizeIsbn(obj.isbn10).isbn10 || undefined
      : isbnCheck13.isbn10 || undefined;

  const parsedYear = Number(obj.publishedYear);
  const publishedYear =
    Number.isFinite(parsedYear) && parsedYear >= 1450 && parsedYear <= 2100
      ? Math.trunc(parsedYear)
      : undefined;

  const formatRaw = String(obj.format || '').trim().toLowerCase();
  const format = VALID_FORMATS.has(formatRaw)
    ? /** @type {import('../../types/models.js').BookFormat} */ (formatRaw)
    : undefined;

  const stageRaw = String(obj.readingStage || '').trim().toLowerCase();
  const readingStage = VALID_STAGES.has(stageRaw)
    ? /** @type {import('../../types/models.js').ReadingStage} */ (stageRaw)
    : undefined;

  const ageMinRaw = obj.ageMin !== undefined && obj.ageMin !== null && obj.ageMin !== '' ? Number(obj.ageMin) : undefined;
  const ageMaxRaw = obj.ageMax !== undefined && obj.ageMax !== null && obj.ageMax !== '' ? Number(obj.ageMax) : undefined;
  const ageMin =
    ageMinRaw !== undefined && Number.isFinite(ageMinRaw)
      ? Math.max(0, Math.min(99, Math.trunc(ageMinRaw)))
      : undefined;
  const ageMax =
    ageMaxRaw !== undefined && Number.isFinite(ageMaxRaw)
      ? Math.max(ageMin ?? 0, Math.min(99, Math.trunc(ageMaxRaw)))
      : undefined;

  const language = obj.language ? normalizeBookLanguage(obj.language) : 'english';
  const seriesName =
    typeof obj.seriesName === 'string' && obj.seriesName.trim()
      ? obj.seriesName.trim().slice(0, 100)
      : undefined;

  const rawTags = Array.isArray(obj.tags)
    ? obj.tags
    : typeof obj.tags === 'string'
      ? obj.tags.split(',')
      : [];
  const tags = Array.from(
    new Set(
      rawTags
        .map((t) => normalizeTagSlugValue(typeof t === 'string' ? t : t?.slug || t?.label || ''))
        .filter((slug) => slug && slug.length >= 2)
    )
  ).slice(0, 14);

  const coverUrl = resolveCanonCoverUrl(obj.coverUrl, isbn13, isbn10);
  const whyRecommended =
    typeof obj.whyRecommended === 'string' && obj.whyRecommended.trim()
      ? obj.whyRecommended.replace(/\s+/g, ' ').trim().slice(0, 320)
      : undefined;
  const synopsis =
    typeof obj.synopsis === 'string' && obj.synopsis.trim()
      ? obj.synopsis.replace(/\s+/g, ' ').trim().slice(0, 700)
      : undefined;
  const hidden = obj.hidden === true;
  const addedAt = typeof obj.addedAt === 'string' && obj.addedAt ? obj.addedAt.slice(0, 40) : undefined;

  const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) : '';
  const id = rawId || createCanonEntryId({ isbn13, title, authors }, fallbackIdx);

  return {
    id,
    title,
    authors: authors.length > 0 ? authors : ['Unknown Author'],
    ...(isbn13 ? { isbn13 } : {}),
    ...(isbn10 ? { isbn10 } : {}),
    ...(publishedYear ? { publishedYear } : {}),
    ...(format ? { format } : {}),
    ...(readingStage ? { readingStage } : {}),
    ...(ageMin !== undefined ? { ageMin } : {}),
    ...(ageMax !== undefined ? { ageMax } : {}),
    ...(language ? { language } : {}),
    ...(seriesName ? { seriesName } : {}),
    tags,
    ...(coverUrl ? { coverUrl } : {}),
    ...(whyRecommended ? { whyRecommended } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(hidden ? { hidden: true } : {}),
    ...(addedAt ? { addedAt } : {}),
  };
}

/**
 * Deduplicates and normalizes an array of `CanonBookEntry` records safely (bounded to MAX_CANON_ENTRIES).
 * @param {unknown} rawEntries
 * @returns {import('../../types/models.js').CanonBookEntry[]}
 */
export function normalizeCanonEntryList(rawEntries) {
  if (!Array.isArray(rawEntries)) return [];
  /** @type {import('../../types/models.js').CanonBookEntry[]} */
  const out = [];
  const seenKeys = new Set();

  for (let i = 0; i < rawEntries.length; i++) {
    const clean = normalizeCanonEntry(rawEntries[i], i);
    if (!clean) continue;
    const dedupeKey = clean.isbn13
      ? `isbn:${clean.isbn13}`
      : `ta:${clean.title.toLowerCase()}::${(clean.authors[0] || '').toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    out.push(clean);
    if (out.length >= MAX_CANON_ENTRIES) break;
  }

  return out;
}

/**
 * Converts a household `Book` or external `BookCandidate` into a privacy-safe `CanonBookEntry`.
 * Strips ALL private household fields (notes, recordings, owners, rotation history, ratings, discard state).
 *
 * @param {import('../../types/models.js').Book | import('./normalizer.js').BookCandidate | Record<string, any>} book
 * @param {Partial<import('../../types/models.js').CanonBookEntry>} [overrides]
 * @returns {import('../../types/models.js').CanonBookEntry | null}
 */
export function bookToCanonEntry(book, overrides = {}) {
  if (!book || typeof book !== 'object') return null;
  const anyBook = /** @type {Record<string, any>} */ (book);
  const seriesName = overrides.seriesName ?? (getBookSeriesName(anyBook) || undefined);
  const synopsis = overrides.synopsis ?? (getBookSynopsis(anyBook) || undefined);
  const tags = (overrides.tags ?? getBookTagSlugs(anyBook)).filter((t) => t !== 'curated');
  const isbn13 = overrides.isbn13 ?? anyBook.isbn13;
  const isbn10 = overrides.isbn10 ?? anyBook.isbn10;
  const coverUrl = resolveCanonCoverUrl(overrides.coverUrl ?? anyBook.coverUrl, isbn13, isbn10);
  const rawPitch =
    overrides.whyRecommended ??
    (typeof anyBook.whyRecommended === 'string' && anyBook.whyRecommended.trim()
      ? anyBook.whyRecommended.trim()
      : undefined) ??
    (typeof anyBook.summaryPitch === 'string' && anyBook.summaryPitch.trim()
      ? anyBook.summaryPitch.trim()
      : undefined) ??
    (synopsis ? deriveSummaryPitch(synopsis) : undefined);

  return normalizeCanonEntry({
    id: overrides.id || createCanonEntryId({
      isbn13,
      title: overrides.title ?? anyBook.title,
      authors: overrides.authors ?? anyBook.authors,
    }),
    title: overrides.title ?? anyBook.title,
    authors: overrides.authors ?? anyBook.authors,
    isbn13,
    isbn10,
    publishedYear: overrides.publishedYear ?? anyBook.publishedYear,
    format: overrides.format ?? anyBook.format,
    readingStage: overrides.readingStage ?? anyBook.readingStage,
    ageMin: overrides.ageMin ?? anyBook.ageMin,
    ageMax: overrides.ageMax ?? anyBook.ageMax,
    language: overrides.language ?? anyBook.language,
    seriesName,
    tags,
    coverUrl,
    whyRecommended: rawPitch,
    synopsis,
    hidden: overrides.hidden ?? Boolean(anyBook.hidden),
    addedAt: overrides.addedAt || new Date().toISOString(),
  });
}

const SPINE_COLORS = ['teal', 'amber', 'indigo', 'rose', 'sage', 'plum'];

/**
 * Deterministic archival spine fallback color for a canon book title.
 * @param {string} title
 * @returns {string}
 */
function pickCanonSpineColor(title) {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return SPINE_COLORS[Math.abs(hash) % SPINE_COLORS.length];
}

/**
 * Converts a `CanonBookEntry` into a normalized `BookCandidate` ready for Discovery carousels,
 * Bunko pick cards, and FoundBookSheet inspection/addition.
 *
 * @param {import('../../types/models.js').CanonBookEntry} entry
 * @param {{ includeCuratedTag?: boolean }} [options]
 * @returns {import('./normalizer.js').BookCandidate}
 */
export function canonEntryToCandidate(entry, options = {}) {
  const nowIso = new Date().toISOString();
  const ageInfo = syncTargetAgeRange(undefined, entry.ageMin, entry.ageMax, 'curated');
  const tagSlugs = Array.from(
    new Set([
      ...(entry.tags || []),
      ...(options.includeCuratedTag ? ['curated'] : []),
    ])
  );
  const structuredTags = normalizeBookTags(
    tagSlugs.map((slug) => ({
      slug,
      label: humanizeTagSlug(slug),
      source: 'curated',
      detail: 'curated-canon',
      confidence: 'high',
    })),
    { defaultSource: 'curated', maxTags: 16 }
  );
  const coverUrl = resolveCanonCoverUrl(entry.coverUrl, entry.isbn13, entry.isbn10);
  const summaryPitch = entry.whyRecommended || deriveSummaryPitch(entry.synopsis) || undefined;
  const synopsis = entry.synopsis || entry.whyRecommended || '';

  return {
    candidateKey: entry.isbn13 ? `canon:${entry.isbn13}` : `canon:${entry.id}`,
    isbn13: entry.isbn13 || '',
    ...(entry.isbn10 ? { isbn10: entry.isbn10 } : {}),
    title: entry.title,
    authors: entry.authors && entry.authors.length > 0 ? entry.authors : ['Unknown Author'],
    ...(entry.publishedYear ? { publishedYear: entry.publishedYear } : {}),
    format: entry.format || 'hardcover',
    ...ageInfo,
    readingStage: entry.readingStage || 'picture-book',
    ...(entry.seriesName ? { series: { name: entry.seriesName, source: 'curated' } } : {}),
    subjects: tagSlugs.map((slug) => humanizeTagSlug(slug)),
    tags: structuredTags,
    collectionStatus: 'interested',
    condition: 'good',
    loved: false,
    owners: ['shared'],
    ...(coverUrl ? { coverUrl } : {}),
    ...(summaryPitch ? { summaryPitch } : {}),
    ...(synopsis ? { synopsis } : {}),
    language: entry.language || 'english',
    spineColor: pickCanonSpineColor(entry.title),
    sources: [
      {
        provider: 'curated-canon',
        externalId: entry.id,
        fetchedAt: entry.addedAt || nowIso,
      },
    ],
  };
}

/**
 * Builds a complete `Book` view-model for a `CanonBookEntry` so shared components
 * (`BookCoverGrid`, `BookCoverList`, `BookInspectorModal`, Discovery seeding) work uniformly.
 *
 * @param {import('../../types/models.js').CanonBookEntry} entry
 * @param {{
 *   collectionStatus?: import('../../types/models.js').CollectionStatus,
 *   includeCuratedTag?: boolean,
 *   discoveredAt?: string,
 *   discoveryShelfKey?: string
 * }} [options]
 * @returns {import('../../types/models.js').Book}
 */
export function canonEntryToBook(entry, options = {}) {
  const cand = canonEntryToCandidate(entry, {
    includeCuratedTag: options.includeCuratedTag !== false,
  });
  return {
    id: entry.id,
    isbn13: cand.isbn13,
    ...(cand.isbn10 ? { isbn10: cand.isbn10 } : {}),
    title: cand.title,
    authors: cand.authors,
    ...(cand.publishedYear ? { publishedYear: cand.publishedYear } : {}),
    format: cand.format,
    ...(cand.ageMin !== undefined ? { ageMin: cand.ageMin } : {}),
    ...(cand.ageMax !== undefined ? { ageMax: cand.ageMax } : {}),
    ...(cand.targetAgeRange ? { targetAgeRange: cand.targetAgeRange } : {}),
    readingStage: cand.readingStage,
    subjects: cand.subjects,
    tags: cand.tags,
    collectionStatus: options.collectionStatus || 'interested',
    condition: 'good',
    loved: false,
    owners: ['shared'],
    ...(cand.coverUrl ? { coverUrl: cand.coverUrl } : {}),
    ...(cand.summaryPitch ? { summaryPitch: cand.summaryPitch } : {}),
    ...(cand.synopsis ? { synopsis: cand.synopsis } : {}),
    ...(cand.series ? { series: cand.series } : {}),
    ...(cand.language ? { language: cand.language } : {}),
    ...(options.discoveredAt ? { discoveredAt: options.discoveredAt } : {}),
    ...(options.discoveryShelfKey ? { discoveryShelfKey: options.discoveryShelfKey } : {}),
    spineColor: cand.spineColor,
    addedAt: entry.addedAt || new Date().toISOString(),
    sources: cand.sources,
  };
}

/**
 * Serializes canon entries into the clean JSON envelope matching `/public/curated-canon.json`
 * for instant GitHub commit / raw hosting.
 *
 * @param {import('../../types/models.js').CanonBookEntry[]} entries
 * @param {{ name?: string, description?: string }} [meta]
 * @returns {string}
 */
export function serializeCanonJson(entries, meta = {}) {
  const normalized = normalizeCanonEntryList(entries);
  const payload = {
    version: 1,
    name: String(meta.name || DEFAULT_CURATED_CANON_META.name).trim(),
    description: String(meta.description || DEFAULT_CURATED_CANON_META.description).trim(),
    updatedAt: new Date().toISOString(),
    entries: normalized,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates an untrusted JSON string or parsed JSON payload from GitHub or file import.
 *
 * @param {string | Record<string, any> | Array<any>} rawInput
 * @returns {{
 *   entries: import('../../types/models.js').CanonBookEntry[],
 *   name: string,
 *   description: string,
 *   updatedAt?: string
 * }}
 */
export function parseCanonJsonPayload(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    if (rawInput.length > MAX_CANON_JSON_BYTES) {
      throw new Error('Canon JSON file exceeds the 2 MB safety limit.');
    }
    try {
      parsed = JSON.parse(rawInput);
    } catch (_) {
      throw new Error('Selected canon resource is not valid JSON.');
    }
  }

  let rawList;
  let name = String(DEFAULT_CURATED_CANON_META.name);
  let description = String(DEFAULT_CURATED_CANON_META.description);
  /** @type {string | undefined} */
  let updatedAt;

  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = /** @type {Record<string, any>} */ (parsed);
    if (Array.isArray(obj.entries)) {
      rawList = obj.entries;
    } else if (Array.isArray(obj.books)) {
      rawList = obj.books;
    } else {
      throw new Error('Canon JSON must contain an "entries" array.');
    }
    if (typeof obj.name === 'string' && obj.name.trim()) {
      name = obj.name.trim().slice(0, 120);
    }
    if (typeof obj.description === 'string' && obj.description.trim()) {
      description = obj.description.trim().slice(0, 320);
    }
    if (typeof obj.updatedAt === 'string' && obj.updatedAt.trim()) {
      updatedAt = obj.updatedAt.trim().slice(0, 40);
    }
  } else {
    throw new Error('Canon JSON must be a JSON object or array.');
  }

  const entries = normalizeCanonEntryList(rawList);
  if (entries.length === 0) {
    throw new Error('Canon JSON did not contain any valid book entries with a title.');
  }

  return {
    entries,
    name,
    description,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/**
 * Fetches and validates a curated canon JSON file from GitHub Raw or HTTPS URL.
 *
 * @param {string} rawUrl
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, signal?: AbortSignal }} [options]
 */
export async function fetchRemoteCanon(rawUrl, options = {}) {
  const urlCheck = normalizeGitHubCanonUrl(rawUrl);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error || 'Invalid canon URL.');
  }

  const fetchFn = options.fetchImpl || globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new Error('Network fetch is unavailable in this environment.');
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = Math.max(2000, Math.min(20000, options.timeoutMs || 8000));
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  if (options.signal && controller) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const res = await fetchFn(urlCheck.normalizedUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
      signal: controller ? controller.signal : options.signal,
    });
    if (!res.ok) {
      throw new Error(`Canon fetch returned HTTP ${res.status}.`);
    }
    const text = await res.text();
    const parsed = parseCanonJsonPayload(text);
    return {
      ...parsed,
      normalizedUrl: urlCheck.normalizedUrl,
      displayLabel: urlCheck.displayLabel || parsed.name,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Returns the active curated canon entries for the household (custom/synced entries when set,
 * otherwise the bundled starter canon; returns empty array if canon discovery is disabled).
 *
 * @param {import('../../types/models.js').AppSettings | null | undefined} settings
 * @returns {import('../../types/models.js').CanonBookEntry[]}
 */
export function getEffectiveCanonEntries(settings) {
  const ds = settings?.discoverySettings;
  if (ds?.useCuratedCanon === false) return [];
  if (Array.isArray(ds?.canonEntries)) {
    return ds.canonEntries;
  }
  return [...DEFAULT_CURATED_CANON_ENTRIES];
}

/**
 * Returns non-hidden curated canon entries eligible for Discovery seeding and recommendations.
 *
 * @param {import('../../types/models.js').AppSettings | null | undefined} settings
 * @returns {import('../../types/models.js').CanonBookEntry[]}
 */
export function getVisibleCanonEntries(settings) {
  return getEffectiveCanonEntries(settings).filter((entry) => !entry.hidden);
}

/**
 * Checks if a canon entry matches a book already owned, wishlisted, on loan, or discarded by the reader.
 * @param {import('../../types/models.js').CanonBookEntry} entry
 * @param {import('../../types/models.js').Book[]} existingBooks
 * @param {string} [profileId]
 * @returns {boolean}
 */
export function isCanonEntryInHousehold(entry, existingBooks = [], profileId = '') {
  const entryIsbn = normalizeIsbn(entry.isbn13 || '').isbn13;
  const entryTitle = String(entry.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const entryAuthor = String(entry.authors?.[0] || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  return (existingBooks || []).some((b) => {
    const status = normalizeCollectionStatus(b.collectionStatus);
    const isDiscarded =
      Boolean(b.discardedAt) ||
      (profileId && Array.isArray(b.discardedByProfileIds) && b.discardedByProfileIds.includes(profileId));

    // Only keep it out if owned/wishlist/library or explicitly discarded by the reader
    if (status === 'interested' && !isDiscarded) return false;

    const bookIsbn = normalizeIsbn(b.isbn13 || '').isbn13;
    if (entryIsbn && bookIsbn && entryIsbn === bookIsbn) return true;

    const bookTitle = String(b.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (!entryTitle || !bookTitle) return false;
    if (bookTitle === entryTitle) {
      const bookAuthor = String(b.authors?.[0] || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      if (!entryAuthor || !bookAuthor || bookAuthor.includes(entryAuthor) || entryAuthor.includes(bookAuthor)) {
        return true;
      }
    }
    return false;
  });
}

const STAGE_SEQUENCE = [
  'board-toddler',
  'picture-book',
  'early-reader',
  'chapter-book',
  'middle-grade',
  'teen-ya',
  'adult',
];

/**
 * Ranks curated canon entries for a reader profile, topic, language, author, series, or seed book.
 * Returns normalized `BookCandidate` records paired with score and match reasons.
 *
 * @param {{
 *   canonEntries: ReadonlyArray<import('../../types/models.js').CanonBookEntry>,
 *   books?: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   intent?: string,
 *   topic?: string,
 *   language?: string,
 *   seriesName?: string,
 *   author?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   limit?: number
 * }} params
 * @returns {Array<{
 *   entry: import('../../types/models.js').CanonBookEntry,
 *   candidate: import('./normalizer.js').BookCandidate,
 *   score: number,
 *   semanticScore: number,
 *   matchReasons: string[]
 * }>}
 */
export function rankCanonCandidatesForProfile({
  canonEntries = [],
  books = [],
  profile = null,
  intent = 'profile',
  topic = '',
  language = '',
  seriesName = '',
  author = '',
  seedBook = null,
  limit = 8,
}) {
  if (!Array.isArray(canonEntries) || canonEntries.length === 0) return [];

  const profileAge = profile ? getEffectiveProfileAge(profile) : null;
  const targetStage = seedBook?.readingStage || profile?.readingStage || 'picture-book';
  const targetStageIdx = STAGE_SEQUENCE.indexOf(targetStage);
  const favTopics = new Set((profile?.favoriteTopics || []).map((t) => normalizeTagSlugValue(t)).filter(Boolean));
  const cleanTopic = normalizeTagSlugValue(topic);
  const cleanTopicWords = String(topic || '').toLowerCase().trim().split(/\s+/).filter((w) => w.length >= 3);
  const targetLang = String(language || '').trim().toLowerCase();
  const targetSeries = String(seriesName || getBookSeriesName(seedBook) || '').trim().toLowerCase();
  const targetAuthor = String(author || '').trim().toLowerCase();
  const seedTags = new Set(getBookTagSlugs(seedBook));

  /** @type {Array<{ entry: import('../../types/models.js').CanonBookEntry, candidate: import('./normalizer.js').BookCandidate, score: number, semanticScore: number, matchReasons: string[] }>} */
  const scored = [];

  for (const entry of canonEntries) {
    if (entry.hidden) continue;
    if (isCanonEntryInHousehold(entry, books, profile?.id)) continue;

    let score = 20; // Trusted curated canon baseline boost
    const reasons = [];

    // Language filter/boost
    const entryLangs = normalizeBookLanguageList(entry.language || 'english');
    if (targetLang) {
      if (!entryLangs.includes(targetLang)) continue;
      score += 24;
      reasons.push(`${targetLang.charAt(0).toUpperCase()}${targetLang.slice(1)} edition`);
    } else if (entryLangs.length > 0 && !entryLangs.includes('english')) {
      // Gently downrank non-English on un-filtered English shelves unless household has non-English books
      const householdHasLang = (books || []).some((b) =>
        normalizeBookLanguageList(b.language).some((l) => entryLangs.includes(l))
      );
      if (!householdHasLang) score -= 14;
    }

    // Series / Author targeting
    const entrySeriesLower = String(entry.seriesName || '').trim().toLowerCase();
    const entryAuthorsLower = (entry.authors || []).map((/** @type {string} */ a) => String(a).toLowerCase());
    if (targetSeries) {
      if (entrySeriesLower === targetSeries || entry.title.toLowerCase().includes(targetSeries)) {
        score += 36;
        reasons.push(`${entry.seriesName || seriesName} series`);
      } else {
        score -= 10;
      }
    }
    if (targetAuthor) {
      if (entryAuthorsLower.some((/** @type {string} */ a) => a.includes(targetAuthor))) {
        score += 36;
        reasons.push(`By ${entry.authors[0]}`);
      } else {
        score -= 12;
      }
    }

    // Age alignment
    if (profileAge !== null && typeof entry.ageMin === 'number') {
      const maxAge = typeof entry.ageMax === 'number' ? entry.ageMax : entry.ageMin + 3;
      if (profileAge >= entry.ageMin && profileAge <= maxAge) {
        score += 22;
        reasons.push(`Ages ${entry.ageMin}–${maxAge}`);
      } else {
        const dist = Math.min(Math.abs(profileAge - entry.ageMin), Math.abs(profileAge - maxAge));
        if (dist <= 1) {
          score += 10;
        } else if (dist >= 4) {
          score -= 22;
        } else {
          score -= 8;
        }
      }
    }

    // Reading stage alignment
    const entryStageIdx = STAGE_SEQUENCE.indexOf(entry.readingStage || 'picture-book');
    if (entry.readingStage === targetStage) {
      score += 16;
    } else if (targetStageIdx >= 0 && entryStageIdx >= 0 && Math.abs(entryStageIdx - targetStageIdx) === 1) {
      score += 5;
    } else if (targetStageIdx >= 0 && entryStageIdx >= 0 && Math.abs(entryStageIdx - targetStageIdx) >= 2) {
      score -= 12;
    }

    // Topic, bedtime, seasonal, or seed-book overlap
    const entryTags = new Set(
      (entry.tags || []).map((/** @type {string} */ t) => normalizeTagSlugValue(t)).filter(Boolean)
    );
    const haystack = `${entry.title} ${entry.tags.join(' ')} ${entry.whyRecommended || ''} ${entry.synopsis || ''}`.toLowerCase();

    if (intent === 'bedtime') {
      if (entryTags.has('bedtime') || entryTags.has('feelings') || entryTags.has('family') || haystack.includes('bedtime')) {
        score += 24;
        reasons.push('Calm bedtime pick');
      } else {
        score -= 8;
      }
    }

    if (cleanTopic && (entryTags.has(cleanTopic) || cleanTopicWords.some((w) => haystack.includes(w)))) {
      score += 22;
      reasons.push(humanizeTagSlug(cleanTopic));
    }

    let favHits = 0;
    for (const tag of entryTags) {
      if (favTopics.has(tag)) favHits += 1;
      if (seedTags.has(tag)) favHits += 1;
    }
    if (favHits > 0) {
      score += Math.min(24, favHits * 10);
      const matched = [...entryTags].find((t) => favTopics.has(t) || seedTags.has(t));
      if (matched) reasons.push(humanizeTagSlug(matched));
    }

    if (entry.whyRecommended) score += 5;

    if (reasons.length === 0) {
      reasons.push('Curated Canon');
    }

    const candidate = canonEntryToCandidate(entry);
    scored.push({
      entry,
      candidate,
      score: Math.round(score * 10) / 10,
      semanticScore: Math.round((score - 20) * 10) / 10,
      matchReasons: Array.from(new Set(reasons)).slice(0, 2),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return scored.slice(0, Math.max(1, limit));
}
