/**
 * @fileoverview Generic Catalog & Library Entity Index Engine.
 *
 * Unifies user Library + canonical Catalog (`public/data/catalog.json`) with editorial
 * configuration (`public/data/client_config.json`) to:
 * 1. Build reusable entity matchers for Characters, Authors, Illustrators, and Series.
 * 2. Discover & aggregate ALL matching entities across both owned books and catalog books,
 *    merging curated metadata (images, aliases, notes, tags) and enforcing `> 1` book rules.
 * 3. Filter entity hubs and books accurately by active reader target age when enabled.
 * 4. Evaluate declarative shelves from `client_config.json` (`filter`, `curated`, `creator_spotlight`,
 *    `character_spotlight`, `series`) with time-of-day scheduling and pin/hide overrides.
 */

import {
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  normalizeCollectionStatus,
} from '../../types/models.js';
import { resolveCanonicalBookKey } from '../../core/db/schema.js';
import { catalogBookRecordToBook } from './catalog-loader.js';
import { extractSeriesNameFromTitle } from './normalizer.js';

/**
 * Strips diacritics and normalizes text for clean, deterministic entity comparisons.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeEntityText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]s\b/g, ' ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Converts a display name into a deterministic URL/config slug (e.g. `"Axel Scheffler"` -> `"axel-scheffler"`).
 * @param {unknown} raw
 * @returns {string}
 */
export function slugifyEntityName(raw) {
  return normalizeEntityText(raw).replace(/\s+/g, '-');
}

/**
 * Escapes special RegExp characters cleanly.
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a deterministic title/author dedup key.
 * @param {string} title
 * @param {string[]} authors
 * @returns {string}
 */
function buildTitleAuthorKey(title, authors) {
  const t = normalizeEntityText(title);
  const a = normalizeEntityText(authors?.[0] || '');
  return t ? `${t}::${a}` : '';
}

/**
 * Checks if a book has been discarded for a specific child profile or globally.
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @param {string | null | undefined} profileId
 * @returns {boolean}
 */
function isBookDiscarded(book, profileId) {
  if (!book) return false;
  if (Array.isArray(book.discardedByProfileIds) && profileId) {
    if (book.discardedByProfileIds.includes(profileId)) return true;
  }
  return Boolean(book.discardedAt);
}

/**
 * @typedef {Object} UnifiedPoolEntry
 * @property {import('../../types/models.js').Book} book
 * @property {import('../../types/models.js').CatalogBookRecord | null} catalogRecord
 * @property {boolean} isOwned
 * @property {boolean} isWishlist
 * @property {boolean} isDiscovery
 * @property {ReturnType<typeof extractBookCorpus>} [_corpus]
 */

/**
 * WeakMap cache holding pre-converted virtual Book + pre-extracted corpus + lookup keys
 * per `CatalogBookRecord[]` array reference so repeated Home renders/toggles stay ~10x faster.
 * @type {WeakMap<import('../../types/models.js').CatalogBookRecord[], Array<{
 *   record: import('../../types/models.js').CatalogBookRecord,
 *   book: import('../../types/models.js').Book,
 *   corpus: ReturnType<typeof extractBookCorpus>,
 *   keys: string[]
 * }>>}
 */
const catalogPrecomputedWeakCache = new WeakMap();

/**
 * Returns cached virtual `Book` + precomputed corpus entries for a `catalogBooks` array.
 * @param {import('../../types/models.js').CatalogBookRecord[]} catalogBooks
 */
function getCachedCatalogPrecomputed(catalogBooks) {
  if (!Array.isArray(catalogBooks) || catalogBooks.length === 0) return [];
  const cached = catalogPrecomputedWeakCache.get(catalogBooks);
  if (cached) return cached;

  const prepared = [];
  for (const rec of catalogBooks) {
    if (!rec) continue;
    const keys = [];
    const ck = resolveCanonicalBookKey(rec);
    if (ck) keys.push(ck);
    if (rec.book_key) keys.push(String(rec.book_key).trim());
    if (rec.isbn_13) keys.push(String(rec.isbn_13).trim());
    if (rec.isbn_10) keys.push(String(rec.isbn_10).trim());
    const ta = buildTitleAuthorKey(rec.title, rec.authors);
    if (ta) keys.push(ta);

    const book = catalogBookRecordToBook(rec);
    prepared.push({
      record: rec,
      book,
      corpus: extractBookCorpus(book),
      keys,
    });
  }
  catalogPrecomputedWeakCache.set(catalogBooks, prepared);
  return prepared;
}

/**
 * Merges household `userBooks` (`state.books`) with unowned canonical `catalogBooks`,
 * deduplicating by canonical key, ISBN-13/10, and normalized `title::author` while excluding
 * discarded books for the active reader.
 *
 * @param {import('../../types/models.js').Book[]} userBooks
 * @param {import('../../types/models.js').CatalogBookRecord[]} catalogBooks
 * @param {string | null | undefined} [activeProfileId]
 * @returns {UnifiedPoolEntry[]}
 */
export function buildUnifiedCatalogBookPool(userBooks = [], catalogBooks = [], activeProfileId = null) {
  const seenKeys = new Set();
  /** @type {UnifiedPoolEntry[]} */
  const entries = [];

  const registerKeys = (/** @type {any} */ item) => {
    const ck = resolveCanonicalBookKey(item);
    if (ck) seenKeys.add(ck);
    if (item.book_key) seenKeys.add(String(item.book_key).trim());
    if (item.isbn13) seenKeys.add(String(item.isbn13).trim());
    if (item.isbn_13) seenKeys.add(String(item.isbn_13).trim());
    if (item.isbn10) seenKeys.add(String(item.isbn10).trim());
    if (item.isbn_10) seenKeys.add(String(item.isbn_10).trim());
    const ta = buildTitleAuthorKey(item.title || '', item.authors || []);
    if (ta) seenKeys.add(ta);
  };

  for (const book of userBooks || []) {
    if (!book) continue;
    registerKeys(book);
    if (isBookDiscarded(book, activeProfileId)) continue;
    const status = normalizeCollectionStatus(book.collectionStatus);
    entries.push({
      book,
      catalogRecord: null,
      isOwned: status === 'owned' || status === 'library',
      isWishlist: status === 'wishlist',
      isDiscovery: status === 'interested',
    });
  }

  const preparedCatalog = getCachedCatalogPrecomputed(catalogBooks);
  for (const prep of preparedCatalog) {
    let duplicate = false;
    for (const k of prep.keys) {
      if (seenKeys.has(k)) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) continue;
    for (const k of prep.keys) seenKeys.add(k);
    entries.push({
      book: prep.book,
      catalogRecord: prep.record,
      isOwned: false,
      isWishlist: false,
      isDiscovery: true,
      _corpus: prep.corpus,
    });
  }

  return entries;
}

/**
 * Resolves explicit numeric min/max age years from a Book without estimating or guessing.
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @returns {{ min?: number, max?: number }}
 */
export function getExplicitBookAgeBounds(book) {
  if (!book) return {};
  const min =
    typeof book.ageMin === 'number' && Number.isFinite(book.ageMin)
      ? Math.max(0, book.ageMin)
      : typeof book.targetAgeRange?.min === 'number' && Number.isFinite(book.targetAgeRange.min)
        ? Math.max(0, book.targetAgeRange.min)
        : undefined;
  const max =
    typeof book.ageMax === 'number' && Number.isFinite(book.ageMax)
      ? Math.max(0, book.ageMax)
      : typeof book.targetAgeRange?.max === 'number' && Number.isFinite(book.targetAgeRange.max)
        ? Math.max(0, book.targetAgeRange.max)
        : undefined;
  return { min, max };
}

/**
 * Checks whether a book falls within an active child profile's target age range.
 * Only inspects explicit age metadata (`ageMin`, `ageMax`, `targetAgeRange`); books without
 * explicit age bounds return `false` when age filtering is active.
 *
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @param {import('../../types/models.js').ChildProfile | null | undefined} profile
 * @returns {boolean}
 */
export function doesBookMatchProfileAge(book, profile) {
  if (!profile || typeof profile.age !== 'number' || !Number.isFinite(profile.age)) {
    return true;
  }
  const { min, max } = getExplicitBookAgeBounds(book);
  if (min === undefined && max === undefined) {
    return false;
  }
  const effMin = min ?? 0;
  const effMax = max !== undefined ? max : effMin + 4;
  return profile.age >= effMin && profile.age <= effMax;
}

/**
 * Precompiles whole-word matchers for a set of terms/aliases to avoid substring false positives
 * (e.g. `"Spot"` matching `"spotlight"` or `"Max"` matching `"maximum"`).
 *
 * @param {string[]} terms
 * @returns {{ shortMatchers: RegExp[], longMatchers: RegExp[] }}
 */
function compileTermMatchers(terms) {
  /** @type {string[]} */
  const shortPatterns = [];
  /** @type {string[]} */
  const longPatterns = [];
  const seen = new Set();

  for (const raw of terms) {
    const norm = normalizeEntityText(raw);
    if (!norm || norm.length < 2 || seen.has(norm)) continue;
    seen.add(norm);
    const pattern = escapeRegex(norm).replace(/\s+/g, '\\s+');
    const wordCount = norm.split(' ').length;
    if (wordCount >= 2 || norm.length >= 8) {
      longPatterns.push(pattern);
    } else {
      shortPatterns.push(pattern);
    }
  }
  shortPatterns.sort((a, b) => b.length - a.length);
  longPatterns.sort((a, b) => b.length - a.length);

  return {
    shortMatchers:
      shortPatterns.length > 0 ? [new RegExp(`\\b(?:${shortPatterns.join('|')})\\b`, 'i')] : [],
    longMatchers:
      longPatterns.length > 0 ? [new RegExp(`\\b(?:${longPatterns.join('|')})\\b`, 'i')] : [],
  };
}

/**
 * Extracts normalized search haystacks from a Book once for fast repeated matching.
 * @param {import('../../types/models.js').Book} book
 */
function extractBookCorpus(book) {
  const seriesName = getBookSeriesName(book) || extractSeriesNameFromTitle(book.title) || '';
  const cleanedSubjects = getBookSubjects(book).map((s) =>
    s.replace(/\(fictitious character\)/gi, ' ').trim()
  );
  const cleanedTags = getBookTagSlugs(book).map((slug) =>
    slug.replace(/^(theme|tone|narrative|experience|age|category):/i, '').replace(/[-_]+/g, ' ')
  );
  const primaryCorpus = normalizeEntityText(
    [book.title, book.subtitle || '', seriesName, ...cleanedSubjects, ...cleanedTags].join(' ')
  );
  const descriptionCorpus = normalizeEntityText(getBookSynopsis(book));
  return {
    primaryCorpus,
    fullCorpus: descriptionCorpus ? `${primaryCorpus} ${descriptionCorpus}` : primaryCorpus,
    seriesNorm: normalizeEntityText(seriesName),
  };
}

/**
 * Checks whether a book matches a character definition (`matchTerms`, `aliases`, `name`).
 * Short single-word terms match title/subtitle/series/subjects/tags only; multi-word/long phrases
 * also match descriptions cleanly.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{ name: string, aliases?: string[], matchTerms?: string[], match_terms?: string[] }} characterDef
 * @param {ReturnType<typeof extractBookCorpus>} [precomputedCorpus]
 * @param {ReturnType<typeof compileTermMatchers>} [precompiledMatchers]
 * @returns {boolean}
 */
export function bookMatchesCharacter(book, characterDef, precomputedCorpus, precompiledMatchers) {
  if (!book || !characterDef) return false;
  const terms = [
    ...(characterDef.matchTerms || characterDef.match_terms || []),
    ...(characterDef.aliases || []),
    characterDef.name || '',
  ];
  const matchers = precompiledMatchers || compileTermMatchers(terms);
  const corpus = precomputedCorpus || extractBookCorpus(book);

  for (const re of matchers.shortMatchers) {
    if (re.test(corpus.primaryCorpus)) return true;
  }
  for (const re of matchers.longMatchers) {
    if (re.test(corpus.fullCorpus)) return true;
  }
  return false;
}

/**
 * Checks whether a book matches a creator (Author and/or Illustrator) via `contributors` and `authors`.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{ name: string, aliases?: string[] }} creatorDef
 * @param {'author' | 'illustrator' | 'any'} [roleFilter='any']
 * @returns {boolean}
 */
export function bookMatchesCreator(book, creatorDef, roleFilter = 'any') {
  if (!book || !creatorDef) return false;
  const nameSet = new Set(
    [creatorDef.name, ...(creatorDef.aliases || [])]
      .map((n) => normalizeEntityText(n))
      .filter(Boolean)
  );
  if (nameSet.size === 0) return false;

  if (Array.isArray(book.contributors) && book.contributors.length > 0) {
    for (const c of book.contributors) {
      if (!c || !c.name) continue;
      const cName = normalizeEntityText(c.name);
      if (!nameSet.has(cName)) continue;
      const cRole = String(c.role || 'author').trim().toLowerCase();
      if (roleFilter === 'illustrator') {
        if (cRole.includes('illustrator')) return true;
      } else if (roleFilter === 'author') {
        if (!cRole || cRole === 'author' || cRole.includes('author')) return true;
      } else {
        return true;
      }
    }
  }

  if (roleFilter !== 'illustrator' && Array.isArray(book.authors)) {
    for (const a of book.authors) {
      if (nameSet.has(normalizeEntityText(a))) return true;
    }
  }

  return false;
}

/**
 * Checks whether a book belongs to a series definition (`bookKeys`, `series.name`, `matchTerms`, `aliases`).
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{ id?: string, name: string, aliases?: string[], matchTerms?: string[], match_terms?: string[], bookKeys?: string[], book_keys?: string[] }} seriesDef
 * @param {ReturnType<typeof extractBookCorpus>} [precomputedCorpus]
 * @param {ReturnType<typeof compileTermMatchers>} [precompiledMatchers]
 * @returns {boolean}
 */
export function bookMatchesSeries(book, seriesDef, precomputedCorpus, precompiledMatchers) {
  if (!book || !seriesDef) return false;

  const bookKeys = seriesDef.bookKeys || seriesDef.book_keys || [];
  if (bookKeys.length > 0) {
    const keySet = new Set(bookKeys.map((k) => String(k || '').trim()));
    if (
      (book.book_key && keySet.has(book.book_key)) ||
      (book.isbn13 && keySet.has(book.isbn13)) ||
      (book.isbn10 && keySet.has(book.isbn10))
    ) {
      return true;
    }
  }

  const corpus = precomputedCorpus || extractBookCorpus(book);
  const candidateNames = new Set(
    [seriesDef.name, ...(seriesDef.aliases || []), ...(seriesDef.matchTerms || seriesDef.match_terms || [])]
      .map((n) => normalizeEntityText(n))
      .filter(Boolean)
  );
  if (corpus.seriesNorm && candidateNames.has(corpus.seriesNorm)) {
    return true;
  }

  const matchers =
    precompiledMatchers ||
    compileTermMatchers([
      ...(seriesDef.matchTerms || seriesDef.match_terms || []),
      ...(seriesDef.aliases || []),
      seriesDef.name || '',
    ]);

  for (const re of matchers.shortMatchers) {
    if (re.test(corpus.primaryCorpus)) return true;
  }
  for (const re of matchers.longMatchers) {
    if (re.test(corpus.primaryCorpus)) return true;
  }
  return false;
}

/**
 * Generic predicate: checks whether a Book matches any `HomeEntityHubItem` filter descriptor.
 * Reused across Home hubs, Spotlight shelves, and LibraryView filtering.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{
 *   kind: import('../../types/models.js').HomeEntityHubKind,
 *   id?: string,
 *   name: string,
 *   aliases?: string[],
 *   matchTerms?: string[],
 *   bookKeys?: string[]
 * }} hubFilter
 * @returns {boolean}
 */
export function bookMatchesEntityHub(book, hubFilter) {
  if (!book || !hubFilter || !hubFilter.name) return false;
  switch (hubFilter.kind) {
    case 'character':
      return bookMatchesCharacter(book, hubFilter);
    case 'author':
      return bookMatchesCreator(book, hubFilter, 'author');
    case 'illustrator':
      return bookMatchesCreator(book, hubFilter, 'illustrator');
    case 'series':
      return bookMatchesSeries(book, hubFilter);
    default:
      return false;
  }
}

/**
 * Filters a list of books by an active entity hub descriptor and optional reader target age.
 *
 * @param {import('../../types/models.js').Book[]} books
 * @param {{
 *   kind: import('../../types/models.js').HomeEntityHubKind,
 *   id?: string,
 *   name: string,
 *   aliases?: string[],
 *   matchTerms?: string[],
 *   bookKeys?: string[]
 * } | null | undefined} hubFilter
 * @param {{
 *   ageOnly?: boolean,
 *   profile?: import('../../types/models.js').ChildProfile | null
 * }} [options]
 * @returns {import('../../types/models.js').Book[]}
 */
export function filterBooksByEntityHub(books, hubFilter, options = {}) {
  if (!Array.isArray(books)) return [];
  if (!hubFilter) return books;
  return books.filter((book) => {
    if (!bookMatchesEntityHub(book, hubFilter)) return false;
    if (options.ageOnly && options.profile) {
      return doesBookMatchProfileAge(book, options.profile);
    }
    return true;
  });
}

/**
 * Registers a cover URL candidate into an accumulator's fallback cover array cleanly.
 * @param {string[]} list
 * @param {string | undefined | null} coverUrl
 * @param {boolean} prioritizeFront
 */
function pushFallbackCover(list, coverUrl, prioritizeFront) {
  const clean = typeof coverUrl === 'string' ? coverUrl.trim() : '';
  if (!clean || list.includes(clean)) return;
  if (prioritizeFront) {
    list.unshift(clean);
    if (list.length > 4) list.length = 4;
  } else if (list.length < 4) {
    list.push(clean);
  }
}

/**
 * Checks whether a creator display name is a valid real creator token (ignores blank / "Unknown Author").
 * @param {unknown} rawName
 * @returns {string}
 */
function cleanCreatorDisplayName(rawName) {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'unknown author' || lower === 'unknown' || lower === 'various' || lower === 'anonymous') {
    return '';
  }
  return trimmed;
}

/**
 * Builds filtered, deduplicated, count-verified entity hub lists (`characters`, `authors`, `illustrators`, `series`)
 * by evaluating BOTH `client_config.json` and ALL real entities discovered in `userBooks` + `catalogBooks`.
 *
 * Strictly enforces `minBooks` (default `2`, i.e., `> 1` book) against the active count metric
 * (`ageMatchedCount` when `filterByAge` is `true` and `profile` exists, otherwise `totalCount`).
 *
 * @param {{
 *   userBooks?: import('../../types/models.js').Book[],
 *   catalogBooks?: import('../../types/models.js').CatalogBookRecord[],
 *   clientConfig?: Partial<import('../../types/models.js').ClientConfig> | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   filterByAge?: boolean,
 *   minBooks?: number
 * }} input
 * @returns {{
 *   poolEntries: UnifiedPoolEntry[],
 *   hubs: {
 *     characters: import('../../types/models.js').HomeEntityHubItem[],
 *     authors: import('../../types/models.js').HomeEntityHubItem[],
 *     illustrators: import('../../types/models.js').HomeEntityHubItem[],
 *     series: import('../../types/models.js').HomeEntityHubItem[]
 *   },
 *   characters: import('../../types/models.js').HomeEntityHubItem[],
 *   authors: import('../../types/models.js').HomeEntityHubItem[],
 *   illustrators: import('../../types/models.js').HomeEntityHubItem[],
 *   series: import('../../types/models.js').HomeEntityHubItem[]
 * }}
 */
export function buildCatalogEntityHubs(input) {
  const {
    userBooks = [],
    catalogBooks = [],
    clientConfig = null,
    profile = null,
    filterByAge = false,
    minBooks = 2,
  } = input || {};

  const poolEntries = buildUnifiedCatalogBookPool(userBooks, catalogBooks, profile?.id);
  const useAgeGate = Boolean(filterByAge && profile && typeof profile.age === 'number');

  // Reuse precomputed corpus for catalog entries; only extract fresh corpus for user books
  const precomputed = poolEntries.map((entry) => {
    const corpus = /** @type {any} */ (entry)._corpus || extractBookCorpus(entry.book);
    if (!/** @type {any} */ (entry)._corpus) {
      /** @type {any} */ (entry)._corpus = corpus;
    }
    return {
      ...entry,
      corpus,
      matchesAge: useAgeGate ? doesBookMatchProfileAge(entry.book, profile) : true,
    };
  });

  // Index curated creators from client_config by normalized name + aliases
  /** @type {Map<string, import('../../types/models.js').ClientConfigCreator>} */
  const configCreatorByNormName = new Map();
  for (const creator of clientConfig?.featured_creators || []) {
    for (const candidateName of [creator.name, ...(creator.aliases || [])]) {
      const norm = normalizeEntityText(candidateName);
      if (norm && !configCreatorByNormName.has(norm)) {
        configCreatorByNormName.set(norm, creator);
      }
    }
  }

  /**
   * Accumulator helper for creators & series discovered across catalog + config.
   * @param {import('../../types/models.js').HomeEntityHubKind} kind
   */
  const createAccumulatorMap = (kind) => {
    /** @type {Map<string, import('../../types/models.js').HomeEntityHubItem & { _seenBookKeys: Set<string> }>} */
    const map = new Map();
    return {
      map,
      recordMatch(
        /** @type {string} */ rawKey,
        /** @type {string} */ displayName,
        /** @type {(typeof precomputed)[number]} */ item,
        /** @type {Partial<import('../../types/models.js').HomeEntityHubItem>} */ meta = {}
      ) {
        if (!rawKey) return;
        let bucket = map.get(rawKey);
        if (!bucket) {
          bucket = {
            id: meta.id || slugifyEntityName(displayName) || rawKey,
            kind,
            name: displayName,
            aliases: meta.aliases || [],
            matchTerms: meta.matchTerms || [displayName],
            roles: meta.roles || (kind === 'illustrator' ? ['illustrator'] : kind === 'author' ? ['author'] : []),
            imageUrl: meta.imageUrl || null,
            fallbackCoverUrls: [],
            note: meta.note || null,
            tags: meta.tags || [],
            creatorIds: meta.creatorIds || [],
            bookKeys: meta.bookKeys || [],
            totalCount: 0,
            ageMatchedCount: 0,
            ownedCount: 0,
            discoveryCount: 0,
            isCurated: Boolean(meta.isCurated),
            _seenBookKeys: new Set(),
          };
          map.set(rawKey, bucket);
        }

        const dedupBookId = item.book.id || item.book.book_key || item.book.isbn13 || item.book.title;
        if (bucket._seenBookKeys.has(dedupBookId)) return;
        bucket._seenBookKeys.add(dedupBookId);

        bucket.totalCount += 1;
        if (item.matchesAge) {
          bucket.ageMatchedCount += 1;
        }
        if (item.isOwned) {
          bucket.ownedCount += 1;
        } else if (item.isDiscovery) {
          bucket.discoveryCount += 1;
        }
        if (!useAgeGate || item.matchesAge) {
          pushFallbackCover(bucket.fallbackCoverUrls, item.book.coverUrl, item.isOwned);
        }
      },
    };
  };

  // 1. Authors & Illustrators (merged from ALL books + enriched by client_config.json)
  const authorAcc = createAccumulatorMap('author');
  const illustratorAcc = createAccumulatorMap('illustrator');

  for (const item of precomputed) {
    const book = item.book;
    /** @type {Set<string>} */
    const seenAuthorKeysForBook = new Set();
    /** @type {Set<string>} */
    const seenIllustratorKeysForBook = new Set();

    const registerCreatorForBook = (/** @type {string} */ rawName, /** @type {'author' | 'illustrator'} */ role) => {
      const cleanName = cleanCreatorDisplayName(rawName);
      if (!cleanName) return;
      const normName = normalizeEntityText(cleanName);
      if (!normName) return;
      const curated = configCreatorByNormName.get(normName);
      const canonicalNorm = curated ? normalizeEntityText(curated.name) : normName;
      const canonicalDisplay = curated ? curated.name : cleanName;

      const targetSet = role === 'illustrator' ? seenIllustratorKeysForBook : seenAuthorKeysForBook;
      if (targetSet.has(canonicalNorm)) return;
      targetSet.add(canonicalNorm);

      const acc = role === 'illustrator' ? illustratorAcc : authorAcc;
      acc.recordMatch(canonicalNorm, canonicalDisplay, item, {
        id: curated?.id || slugifyEntityName(canonicalDisplay),
        aliases: curated?.aliases || [],
        matchTerms: [canonicalDisplay, ...(curated?.aliases || [])],
        roles: curated?.roles?.length ? curated.roles : [role],
        imageUrl: curated?.image_url || null,
        note: curated?.note || null,
        tags: curated?.tags || [],
        isCurated: Boolean(curated),
      });
    };

    if (Array.isArray(book.contributors) && book.contributors.length > 0) {
      for (const c of book.contributors) {
        if (!c || !c.name) continue;
        const rLower = String(c.role || 'author').trim().toLowerCase();
        if (rLower.includes('illustrator')) {
          registerCreatorForBook(c.name, 'illustrator');
        }
        if (!rLower || rLower === 'author' || rLower.includes('author')) {
          registerCreatorForBook(c.name, 'author');
        }
      }
    }
    for (const a of book.authors || []) {
      registerCreatorForBook(a, 'author');
    }
  }

  // 2. Characters (from client_config.featured_characters evaluated cleanly against pool)
  /** @type {import('../../types/models.js').HomeEntityHubItem[]} */
  const characters = [];
  for (const ch of clientConfig?.featured_characters || []) {
    const matchTerms = [...(ch.match_terms || []), ...(ch.aliases || []), ch.name].filter(Boolean);
    const compiled = compileTermMatchers(matchTerms);
    let totalCount = 0;
    let ageMatchedCount = 0;
    let ownedCount = 0;
    let discoveryCount = 0;
    /** @type {string[]} */
    const fallbackCoverUrls = [];

    for (const item of precomputed) {
      if (!bookMatchesCharacter(item.book, ch, item.corpus, compiled)) continue;
      totalCount += 1;
      if (item.matchesAge) ageMatchedCount += 1;
      if (item.isOwned) ownedCount += 1;
      else if (item.isDiscovery) discoveryCount += 1;
      if (!useAgeGate || item.matchesAge) {
        pushFallbackCover(fallbackCoverUrls, item.book.coverUrl, item.isOwned);
      }
    }

    const activeCount = useAgeGate ? ageMatchedCount : totalCount;
    if (activeCount < minBooks) continue;

    characters.push({
      id: ch.id,
      kind: 'character',
      name: ch.name,
      aliases: ch.aliases || [],
      matchTerms,
      roles: [],
      imageUrl: ch.image_url || null,
      fallbackCoverUrls,
      note: ch.note || null,
      tags: ch.tags || [],
      creatorIds: ch.creator_ids || [],
      bookKeys: [],
      totalCount,
      ageMatchedCount,
      ownedCount,
      discoveryCount,
      isCurated: true,
    });
  }

  // 3. Series (from client_config.series + any book.series.name discovered in catalog/library)
  const seriesAcc = createAccumulatorMap('series');
  const curatedSeriesDefs = (clientConfig?.series || []).map((s) => ({
    def: s,
    normKey: normalizeEntityText(s.name),
    matchTerms: [...(s.match_terms || []), ...(s.aliases || []), s.name].filter(Boolean),
    compiled: compileTermMatchers([...(s.match_terms || []), ...(s.aliases || []), s.name]),
  }));

  for (const item of precomputed) {
    /** @type {Set<string>} */
    const matchedNormSeriesForBook = new Set();

    for (const cs of curatedSeriesDefs) {
      if (!bookMatchesSeries(item.book, cs.def, item.corpus, cs.compiled)) continue;
      if (matchedNormSeriesForBook.has(cs.normKey)) continue;
      matchedNormSeriesForBook.add(cs.normKey);
      seriesAcc.recordMatch(cs.normKey, cs.def.name, item, {
        id: cs.def.id,
        aliases: cs.def.aliases || [],
        matchTerms: cs.matchTerms,
        bookKeys: cs.def.book_keys || [],
        imageUrl: cs.def.image_url || null,
        note: cs.def.note || null,
        isCurated: true,
      });
    }

    const explicitSeries = getBookSeriesName(item.book);
    if (explicitSeries) {
      const norm = normalizeEntityText(explicitSeries);
      if (norm && !matchedNormSeriesForBook.has(norm)) {
        matchedNormSeriesForBook.add(norm);
        seriesAcc.recordMatch(norm, explicitSeries, item, {
          id: slugifyEntityName(explicitSeries),
          matchTerms: [explicitSeries],
          isCurated: false,
        });
      }
    }
  }

  /**
   * Finalizes, filters by `> 1` book (`minBooks`), and sorts hubs cleanly.
   * @param {import('../../types/models.js').HomeEntityHubItem[]} rawList
   */
  const finalizeList = (rawList) =>
    rawList
      .map((item) => {
        const { _seenBookKeys, ...clean } = /** @type {any} */ (item);
        return /** @type {import('../../types/models.js').HomeEntityHubItem} */ (clean);
      })
      .filter((item) => {
        const count = useAgeGate ? item.ageMatchedCount : item.totalCount;
        return count >= minBooks;
      })
      .sort((a, b) => {
        // Owned entities first when family has copies, then curated priority, then count descending
        const aHasOwned = a.ownedCount > 0 ? 1 : 0;
        const bHasOwned = b.ownedCount > 0 ? 1 : 0;
        if (bHasOwned !== aHasOwned) return bHasOwned - aHasOwned;

        if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;

        const aCount = useAgeGate ? a.ageMatchedCount : a.totalCount;
        const bCount = useAgeGate ? b.ageMatchedCount : b.totalCount;
        if (bCount !== aCount) return bCount - aCount;

        if (b.isCurated !== a.isCurated) return b.isCurated ? 1 : -1;
        return a.name.localeCompare(b.name);
      });

  const finalCharacters = finalizeList(characters);
  const finalAuthors = finalizeList(Array.from(authorAcc.map.values()));
  const finalIllustrators = finalizeList(Array.from(illustratorAcc.map.values()));
  const finalSeries = finalizeList(Array.from(seriesAcc.map.values()));

  return {
    poolEntries,
    hubs: {
      characters: finalCharacters,
      authors: finalAuthors,
      illustrators: finalIllustrators,
      series: finalSeries,
    },
    characters: finalCharacters,
    authors: finalAuthors,
    illustrators: finalIllustrators,
    series: finalSeries,
  };
}

/**
 * Parses `"HH:MM"` into minutes past midnight.
 * @param {string} raw
 * @returns {number | null}
 */
function parseClockMinutes(raw) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Checks whether a `nowDate` falls inside a schedule window (supports overnight windows like `18:30` -> `07:00`).
 * @param {import('../../types/models.js').ClientConfigShelfSchedule | null | undefined} schedule
 * @param {Date} nowDate
 * @returns {boolean}
 */
export function isWithinShelfScheduleWindow(schedule, nowDate) {
  if (!schedule || !schedule.active_window) return false;
  const start = parseClockMinutes(schedule.active_window.start);
  const end = parseClockMinutes(schedule.active_window.end);
  if (start === null || end === null) return false;
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (start <= end) {
    return nowMin >= start && nowMin < end;
  }
  return nowMin >= start || nowMin < end;
}

/**
 * Deterministic weekly index helper for `rotate_weekly` spotlight shelves.
 * @param {number} poolSize
 * @param {Date} nowDate
 * @param {number} [offset=0]
 * @returns {number}
 */
function pickWeeklyIndex(poolSize, nowDate, offset = 0) {
  if (poolSize <= 0) return 0;
  const weekNumber = Math.floor(nowDate.getTime() / (7 * 24 * 60 * 60 * 1000));
  return Math.abs(weekNumber + offset) % poolSize;
}

/**
 * Evaluates editorial `shelves` from `client_config.json` (curated ISBN picks, scheduled filter rows,
 * and character / author / illustrator / series spotlight rows) into standardized Home shelf descriptors.
 *
 * @param {{
 *   poolEntries: UnifiedPoolEntry[],
 *   hubs: {
 *     characters: import('../../types/models.js').HomeEntityHubItem[],
 *     authors: import('../../types/models.js').HomeEntityHubItem[],
 *     illustrators: import('../../types/models.js').HomeEntityHubItem[],
 *     series: import('../../types/models.js').HomeEntityHubItem[]
 *   },
 *   clientConfig?: Partial<import('../../types/models.js').ClientConfig> | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   discoverySettings?: Partial<import('../../types/models.js').DiscoverySettings> | null,
 *   nowDate?: Date,
 *   excludeBookIds?: Set<string>
 * }} input
 * @returns {Array<Record<string, any>>}
 */
export function evaluateClientConfigShelves(input) {
  const {
    poolEntries = [],
    hubs,
    clientConfig = null,
    profile = null,
    discoverySettings = null,
    nowDate = new Date(),
    excludeBookIds = new Set(),
  } = input || {};

  const shelfDefs = clientConfig?.shelves || [];
  if (shelfDefs.length === 0 || poolEntries.length === 0) return [];

  const pinnedSet = new Set(discoverySettings?.pinnedShelfKeys || []);
  const disabledSet = new Set(discoverySettings?.disabledShelfKeys || []);
  const filterByAge = Boolean(discoverySettings?.filterHomeHubsByAge && profile);
  /** @type {Array<Record<string, any>>} */
  const results = [];

  const matchesOwnership = (/** @type {UnifiedPoolEntry} */ entry, /** @type {string} */ ownership) => {
    switch (ownership) {
      case 'owned':
        return entry.isOwned;
      case 'wishlist':
        return entry.isWishlist;
      case 'unowned':
        return !entry.isOwned;
      case 'any':
      default:
        return true;
    }
  };

  for (let i = 0; i < shelfDefs.length; i++) {
    const def = shelfDefs[i];
    if (!def || !def.id) continue;

    // Respect user pin/hide overrides over config defaults
    if (disabledSet.has(def.id)) continue;
    if (def.default_hidden && !pinnedSet.has(def.id)) continue;

    const isPinned = pinnedSet.has(def.id) || (def.default_pinned && !disabledSet.has(def.id));
    const inWindow = isWithinShelfScheduleWindow(def.schedule, nowDate);
    if (def.schedule?.hide_outside_window && !inWindow && !isPinned) {
      continue;
    }

    const basePriority =
      (def.default_priority ?? 50) + (inWindow ? def.schedule?.priority_boost ?? 0 : 0);
    const maxItems = Math.max(1, def.max_items || 12);
    const ownership = def.ownership || 'any';

    if (def.kind === 'curated') {
      const keyList = def.book_keys || [];
      if (keyList.length === 0) continue;
      const keySet = new Set(keyList.map((k) => String(k).trim()));
      const matched = poolEntries
        .filter(
          (e) =>
            matchesOwnership(e, ownership) &&
            !excludeBookIds.has(e.book.id) &&
            ((e.book.book_key && keySet.has(e.book.book_key)) ||
              (e.book.isbn13 && keySet.has(e.book.isbn13)) ||
              (e.book.isbn10 && keySet.has(e.book.isbn10)))
        )
        .slice(0, maxItems);

      if (matched.length < 2) continue;
      results.push({
        key: def.id,
        kind: 'config-shelf',
        title: def.title,
        subtitle: def.subtitle || undefined,
        badgeText: def.badge || undefined,
        size: 'regular',
        items: matched.map((e) => ({
          book: e.book,
          matchReasons: [def.subtitle || def.title],
        })),
        targetRotation: null,
        isPinned,
        priorityScore: (isPinned ? 1000 : 0) + basePriority,
      });
      continue;
    }

    if (def.kind === 'filter') {
      const anyTags = (def.include_tags_any || []).map((t) => normalizeEntityText(t));
      const allTags = (def.include_tags_all || []).map((t) => normalizeEntityText(t));
      const exclTags = new Set((def.exclude_tags || []).map((t) => normalizeEntityText(t)));
      const langSet = new Set((def.languages || []).map((l) => String(l).trim().toLowerCase()));

      const matched = poolEntries.filter((e) => {
        if (!matchesOwnership(e, ownership) || excludeBookIds.has(e.book.id)) return false;
        if (filterByAge && !doesBookMatchProfileAge(e.book, profile)) return false;

        if (langSet.size > 0) {
          const bLang = String(e.book.language || '').trim().toLowerCase();
          if (!bLang || !langSet.has(bLang)) return false;
        }

        const slugTokens = new Set(
          getBookTagSlugs(e.book).flatMap((slug) => {
            const stripped = slug.replace(/^(theme|tone|narrative|experience|age|category):/i, '');
            return [normalizeEntityText(slug), normalizeEntityText(stripped)];
          })
        );

        for (const bad of exclTags) {
          if (slugTokens.has(bad)) return false;
        }
        if (allTags.length > 0 && !allTags.every((t) => slugTokens.has(t))) return false;
        if (anyTags.length > 0 && !anyTags.some((t) => slugTokens.has(t))) return false;
        return true;
      });

      if (matched.length < 2) continue;
      results.push({
        key: def.id,
        kind: 'config-shelf',
        title: def.title,
        subtitle: def.subtitle || undefined,
        badgeText: def.badge || (inWindow ? 'Tonight' : undefined),
        size: inWindow ? 'large' : 'regular',
        items: matched.slice(0, maxItems).map((e) => ({
          book: e.book,
          matchReasons: [def.subtitle || def.title],
        })),
        targetRotation: null,
        isPinned,
        priorityScore: (isPinned ? 1000 : 0) + basePriority,
      });
      continue;
    }

    if (
      def.kind === 'creator_spotlight' ||
      def.kind === 'character_spotlight' ||
      def.kind === 'series'
    ) {
      const targetList =
        def.kind === 'character_spotlight'
          ? hubs?.characters || []
          : def.kind === 'series'
            ? hubs?.series || []
            : def.role === 'illustrator'
              ? hubs?.illustrators || []
              : hubs?.authors || [];

      if (!targetList || targetList.length === 0) continue;

      const pinnedId =
        def.pinned_character_id || def.pinned_creator_id || def.pinned_series_id || null;
      let chosen = pinnedId ? targetList.find((h) => h.id === pinnedId) : null;
      if (!chosen) {
        const topPool = targetList.slice(0, Math.min(12, targetList.length));
        chosen = topPool[pickWeeklyIndex(topPool.length, nowDate, i)];
      }
      if (!chosen) continue;

      const precompiledSpotlight =
        chosen.kind === 'character' || chosen.kind === 'series'
          ? compileTermMatchers([...(chosen.matchTerms || []), ...(chosen.aliases || []), chosen.name])
          : null;

      /** @type {typeof poolEntries} */
      const matched = [];
      for (const e of poolEntries) {
        if (!matchesOwnership(e, ownership) || excludeBookIds.has(e.book.id)) continue;
        if (filterByAge && !doesBookMatchProfileAge(e.book, profile)) continue;
        const entryCorpus = /** @type {any} */ (e)._corpus || extractBookCorpus(e.book);
        const ok =
          chosen.kind === 'character'
            ? bookMatchesCharacter(e.book, chosen, entryCorpus, precompiledSpotlight || undefined)
            : chosen.kind === 'series'
              ? bookMatchesSeries(e.book, chosen, entryCorpus, precompiledSpotlight || undefined)
              : bookMatchesEntityHub(e.book, chosen);
        if (ok) {
          matched.push(e);
          if (matched.length >= maxItems) break;
        }
      }

      if (matched.length < 2) continue;

      let resolvedTitle = def.title;
      if (def.title_template) {
        resolvedTitle = def.title_template
          .replace('{creator_name}', chosen.name)
          .replace('{character_name}', chosen.name)
          .replace('{series_name}', chosen.name);
      }

      results.push({
        key: def.id,
        kind: 'config-shelf',
        title: resolvedTitle,
        subtitle: def.subtitle || chosen.note || `${matched.length} matching titles`,
        badgeText: def.badge || undefined,
        size: 'regular',
        hubLink: chosen,
        items: matched.map((e) => ({
          book: e.book,
          matchReasons: [resolvedTitle],
        })),
        targetRotation: null,
        isPinned,
        priorityScore: (isPinned ? 1000 : 0) + basePriority,
      });
    }
  }

  return results;
}

/**
 * Returns the unified, deduplicated list of configurable Home shelves (both dynamic core shelves,
 * circular entity hubs, and `client_config.json` shelves) for Settings → Home Recommendation Shelves.
 *
 * @param {Partial<import('../../types/models.js').ClientConfig> | null | undefined} clientConfig
 * @returns {Array<{ key: string, label: string, note: string }>}
 */
export function getConfigurableHomeShelves(clientConfig) {
  /** @type {Array<{ key: string, label: string, note: string }>} */
  const base = [
    {
      key: 'hub-characters',
      label: 'Favourite Characters (Circles)',
      note: 'Tap a character circle to browse matching books in Library',
    },
    {
      key: 'hub-authors',
      label: 'Authors (Circles)',
      note: 'All authors with 2+ matching books across catalog & library',
    },
    {
      key: 'hub-illustrators',
      label: 'Illustrators (Circles)',
      note: 'All illustrators with 2+ matching books across catalog & library',
    },
    {
      key: 'hub-series',
      label: 'Book Series (Circles)',
      note: 'Series hubs with 2+ books to explore in order',
    },
    {
      key: 'mood-bedtime',
      label: 'Wind-Down & Bedtime (Owned)',
      note: 'Automatically rises in priority after 6:30 PM',
    },
    {
      key: 'ext-discover-bedtime',
      label: 'Discover Calm Bedtime Books',
      note: 'External bedtime picks shown at night or when pinned',
    },
    {
      key: 'ext-discover-award-modern',
      label: 'Acclaimed Modern Storybooks',
      note: 'Award winners & recent illustrated standouts',
    },
    {
      key: 'reread-favorites',
      label: 'Ready for a Re-Read',
      note: 'Loved favorites rested for 30+ days',
    },
    {
      key: 'dusty-gems',
      label: 'Dusty Gems on Your Shelf',
      note: 'Owned books waiting for a rotation turn',
    },
    {
      key: 'wishlist-spotlight',
      label: 'From Your Wishlist',
      note: 'Books saved to borrow or buy next',
    },
  ];

  const seen = new Set(base.map((b) => b.key));
  for (const shelf of clientConfig?.shelves || []) {
    if (!shelf?.id || seen.has(shelf.id)) continue;
    // Avoid duplicating built-in wind-down/reread/dusty/wishlist equivalents under different keys
    if (
      shelf.id === 'wind-down-bedtime-owned' ||
      shelf.id === 'ready-for-reread' ||
      shelf.id === 'dusty-gems-owned' ||
      shelf.id === 'from-your-wishlist' ||
      shelf.id === 'discover-calm-bedtime'
    ) {
      continue;
    }
    seen.add(shelf.id);
    base.push({
      key: shelf.id,
      label: shelf.title || shelf.id,
      note: shelf.subtitle || `Configured shelf (${shelf.kind})`,
    });
  }

  return base;
}
