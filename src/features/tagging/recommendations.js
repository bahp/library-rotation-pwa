/**
 * @fileoverview Profile-aware Recommendations & Collection Topic Coverage Insights.
 * Surfaces personalized next-read candidates from the family library with transparent
 * match explanations, plus topic gap hints for future library visits.
 */

import {
  getBookSeriesName,
  getBookSynopsis,
  getBookTagSlugs,
  getBookUserRating,
  isBookLovedForProfile,
  isBookRotatable,
  normalizeBookLanguageList,
  normalizeCollectionStatus,
} from '../../types/models.js';
import {
  findMatchingNewBooksForRotation,
  isBookInCooldown,
} from '../rotations/rotation-engine.js';
import { countRotationsSinceLastSeen } from '../rotations/usage-insights.js';
import { normalizeMatchingWeights } from '../../config/defaults.js';
import { isBookDiscardedForProfile } from './discovery-engine.js';
import { extractSeriesNameFromTitle } from '../catalog/normalizer.js';
import { catalogBookRecordToBook } from '../catalog/catalog-loader.js';

/**
 * @typedef {Object} ScoreFactorBreakdown
 * @property {string} label
 * @property {number} points
 */

/**
 * @typedef {Object} RecommendedBookItem
 * @property {import('../../types/models.js').Book} book
 * @property {number} score
 * @property {string[]} matchedTopics
 * @property {string[]} matchReasons
 * @property {boolean} isUnread
 * @property {boolean} inCooldown
 * @property {ScoreFactorBreakdown[]} [scoreBreakdown]
 */

const GENERIC_SIMILARITY_TAGS = new Set([
  'picture-book',
  'picture book',
  'board-book',
  'board book',
  'early-reader',
  'early reader',
  'chapter-book',
  'chapter book',
  'story',
  'stories',
  'children',
  'kids',
  'classic',
  'read-aloud',
  'read aloud',
]);

/**
 * Strictly true only for household-owned books eligible for rotations/suggestions
 * (excludes wishlist, borrowed public library loans, broken/retired, and manually excluded titles).
 *
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @returns {boolean}
 */
export function isBookOwnedAndRotatable(book) {
  if (!book) return false;
  return normalizeCollectionStatus(book.collectionStatus) === 'owned' && isBookRotatable(book);
}

/**
 * Collects all book IDs currently placed on any active rotation for the profile.
 *
 * @param {import('../../types/models.js').ChildProfile} profile
 * @param {import('../../types/models.js').RotationList[]} rotations
 * @returns {Set<string>}
 */
function getActiveProfileBookSet(profile, rotations) {
  const activeBookSet = new Set();
  for (const rot of rotations || []) {
    if (rot.profileId === profile.id && rot.status === 'active') {
      for (const id of rot.bookIds || []) {
        activeBookSet.add(id);
      }
    }
  }
  return activeBookSet;
}

/**
 * Formats a tag/topic slug into clean title case (e.g. "winnie-the-pooh" -> "Winnie the Pooh").
 *
 * @param {string} rawTopic
 * @returns {string}
 */
export function formatRecommendationTopicLabel(rawTopic) {
  const cleaned = String(rawTopic || '')
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const minorWords = new Set(['and', 'or', 'the', 'of', 'in', 'for', 'to', 'a', 'an']);
  return cleaned
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && minorWords.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Computes ranked next-read book recommendations for a specific child profile,
 * strictly from household-owned rotatable books not currently on any active shelf.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   nowIso?: string,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function getProfileRecommendations(input) {
  const { books, profile, rotations } = input;
  const nowIso = input.nowIso || new Date().toISOString();
  const limit = Math.max(1, input.limit || 3);
  const w = normalizeMatchingWeights(input.weights).profile;

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);
  const favoriteSet = new Set((profile.favoriteTopics || []).map((t) => t.toLowerCase().trim()));

  /** @type {RecommendedBookItem[]} */
  const candidates = [];

  for (const book of books) {
    if (
      activeBookSet.has(book.id) ||
      !isBookOwnedAndRotatable(book) ||
      isBookDiscardedForProfile(book, profile?.id)
    ) {
      continue;
    }

    const inCooldown = isBookInCooldown(book, profile.cooldownDays, nowIso);
    const isUnread = !readSet.has(book.id);
    const matchedTopics = getBookTagSlugs(book).filter((t) => favoriteSet.has(t));

    let score = 0;
    /** @type {string[]} */
    const reasons = [];
    /** @type {ScoreFactorBreakdown[]} */
    const breakdown = [];

    // 1. Age alignment (neutral when book age range is unset)
    if (typeof book.ageMin === 'number' && typeof book.ageMax === 'number') {
      if (profile.age >= book.ageMin && profile.age <= book.ageMax) {
        score += w.exactAge;
        reasons.push(`Fits age ${profile.age}`);
        breakdown.push({ label: `Exact age (${profile.age})`, points: w.exactAge });
      } else if (Math.min(Math.abs(profile.age - book.ageMin), Math.abs(profile.age - book.ageMax)) <= 1) {
        score += w.nearAge;
        reasons.push(`Near age ${profile.age}`);
        breakdown.push({ label: 'Near age (+/-1y)', points: w.nearAge });
      } else {
        score += w.outOfAge;
        if (w.outOfAge !== 0) breakdown.push({ label: 'Outside age range', points: w.outOfAge });
      }
    }

    // 2. Reading stage fit
    if (book.readingStage === profile.readingStage) {
      score += w.readingStage;
      breakdown.push({ label: 'Reading stage match', points: w.readingStage });
    }

    // 3. Favorite topic matches
    if (matchedTopics.length > 0) {
      const topicPts = Math.min(w.favoriteTopicMax, matchedTopics.length * w.favoriteTopicPerMatch);
      score += topicPts;
      reasons.unshift(`Matches ${matchedTopics.slice(0, 2).join(', ')}`);
      breakdown.push({
        label: `Topics (${matchedTopics.slice(0, 2).join(', ')})`,
        points: topicPts,
      });
    }

    // 4. Unread discovery bonus
    if (isUnread) {
      score += w.unreadBonus;
      reasons.push('Unread together');
      breakdown.push({ label: 'Unread discovery', points: w.unreadBonus });
    }

    // 5. Cooldown freshness & multi-rotation box diversity
    if (!inCooldown) {
      score += w.offCooldownBonus;
      breakdown.push({ label: 'Off cooldown', points: w.offCooldownBonus });
      if (!book.lastRotatedAt) {
        score += w.neverRotatedBonus;
        reasons.push('Never on shelf yet');
        breakdown.push({ label: 'Never rotated', points: w.neverRotatedBonus });
      } else {
        const rotationsSince = countRotationsSinceLastSeen(book, rotations, profile.id);
        const lastMs = Date.parse(book.lastRotatedAt);
        const nowMs = Date.parse(nowIso);
        const elapsedDays =
          !Number.isNaN(lastMs) && !Number.isNaN(nowMs)
            ? Math.max(0, Math.floor((nowMs - lastMs) / (24 * 60 * 60 * 1000)))
            : 0;
        if (rotationsSince !== null && rotationsSince >= 2) {
          const unseenPts = Math.min(14, rotationsSince * 4);
          score += unseenPts;
          reasons.push(`Unseen for ${rotationsSince} rotations`);
          breakdown.push({ label: `Unseen ${rotationsSince} rotations`, points: unseenPts });
        } else if (elapsedDays >= 28) {
          const restPts = Math.min(10, Math.floor(elapsedDays / 14) * 3);
          score += restPts;
          reasons.push(`Off shelf ${elapsedDays}d`);
          breakdown.push({ label: `Off shelf ${elapsedDays}d`, points: restPts });
        }
      }
    } else {
      score += w.cooldownPenalty;
      reasons.push('Recently rotated');
      breakdown.push({ label: 'Cooldown penalty', points: w.cooldownPenalty });
    }

    if (isBookLovedForProfile(book, profile?.id)) {
      score += w.lovedBonus;
      reasons.push('Loved favorite');
      breakdown.push({ label: 'Loved favorite', points: w.lovedBonus });
    }

    if (book.readingLevelHint) {
      const shortHint = book.readingLevelHint.split('·')[0].trim();
      if (shortHint) reasons.push(shortHint);
    }

    candidates.push({
      book,
      score,
      matchedTopics,
      matchReasons: reasons.slice(0, 4),
      isUnread,
      inCooldown,
      scoreBreakdown: breakdown,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });

  return candidates.slice(0, limit);
}

/**
 * Finds owned off-shelf books from the household library that match a given rotation's
 * rules (tags, binding format, objective, age), prioritizing newly acquired matching titles.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotation: import('../../types/models.js').RotationList | null | undefined,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   nowIso?: string,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function getRotationLibrarySuggestions(input) {
  const { books, profile, rotation, rotations = [] } = input;
  if (!rotation || !profile) return [];

  const nowIso = input.nowIso || new Date().toISOString();
  const limit = Math.max(1, input.limit || 8);
  const ownedBooks = books.filter((b) => isBookOwnedAndRotatable(b));
  if (ownedBooks.length === 0) return [];

  const readSet = new Set(profile.readHistoryBookIds || []);
  const ruleTagSet = new Set(
    (rotation.rules?.preferredTags || []).map((t) => String(t || '').toLowerCase().trim()).filter(Boolean)
  );

  const { matchingBooks, allEligibleBooks, hasExplicitRuleFilters } =
    findMatchingNewBooksForRotation({
      books: ownedBooks,
      profile,
      rotation,
      rotations,
      weights: input.weights,
      nowIso,
    });

  const pool =
    matchingBooks.length > 0
      ? matchingBooks
      : !hasExplicitRuleFilters
        ? allEligibleBooks
        : [];

  return pool.slice(0, limit).map((entry) => {
    const matchedTopics = getBookTagSlugs(entry.book).filter((t) => ruleTagSet.has(t));
    return {
      book: entry.book,
      score: entry.baseScore,
      matchedTopics,
      matchReasons:
        entry.matchedReasons.length > 0 ? entry.matchedReasons.slice(0, 3) : ['Fits this shelf'],
      isUnread: !readSet.has(entry.book.id),
      inCooldown: entry.inCooldown,
    };
  });
}

/**
 * Scores candidate books by similarity to a specific anchor book using custom similarity weights
 * plus optional precomputed catalog `neighbors` when available (gracefully falling back to
 * tag/author/series/stage/age similarity for cold-start or unlinked books).
 *
 * @param {{
 *   anchorBook: import('../../types/models.js').Book,
 *   candidatePool: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   usedRecommendedIds?: Set<string>,
 *   catalogNeighborsByKey?: Map<string, import('../../types/models.js').SimilarBookNeighbor[]>,
 *   nowIso?: string
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function scoreSimilarBooksForAnchor(input) {
  const { anchorBook, candidatePool, profile, usedRecommendedIds, catalogNeighborsByKey } = input;
  const nowIso = input.nowIso || new Date().toISOString();
  const w = normalizeMatchingWeights(input.weights).similarity;
  const readSet = new Set(profile?.readHistoryBookIds || []);

  const anchorSeriesName = getBookSeriesName(anchorBook) || extractSeriesNameFromTitle(anchorBook.title) || '';
  const anchorSeriesLower = anchorSeriesName.toLowerCase().trim();
  const anchorWorkKey = anchorBook.openLibraryWorkKey || '';
  const anchorAuthors = new Set(
    (anchorBook.authors || []).map((a) => a.toLowerCase().trim()).filter(Boolean)
  );
  const anchorSpecificTags = new Set(
    getBookTagSlugs(anchorBook).filter((t) => t && !GENERIC_SIMILARITY_TAGS.has(t))
  );

  // Optional precomputed neighbors (from anchorBook.neighbors or lookup map)
  const rawNeighbors = [
    ...(Array.isArray(anchorBook.neighbors) ? anchorBook.neighbors : []),
    ...((anchorBook.book_key && catalogNeighborsByKey?.get(anchorBook.book_key)) || []),
    ...((anchorBook.isbn13 && catalogNeighborsByKey?.get(anchorBook.isbn13)) || []),
  ];
  /** @type {Map<string, import('../../types/models.js').SimilarBookNeighbor>} */
  const neighborByKey = new Map();
  for (const nb of rawNeighbors) {
    if (!nb || typeof nb !== 'object') continue;
    if (nb.book_key) neighborByKey.set(nb.book_key, nb);
    if (nb.id) neighborByKey.set(nb.id, nb);
  }

  if (
    anchorSpecificTags.size === 0 &&
    anchorAuthors.size === 0 &&
    !anchorSeriesLower &&
    !anchorWorkKey &&
    neighborByKey.size === 0
  ) {
    return [];
  }

  /** @type {RecommendedBookItem[]} */
  const scoredMatches = [];

  for (const candidate of candidatePool) {
    if (candidate.id === anchorBook.id) continue;

    const candSeriesName = getBookSeriesName(candidate) || extractSeriesNameFromTitle(candidate.title) || '';
    const sameSeries = Boolean(
      anchorSeriesLower && candSeriesName && candSeriesName.toLowerCase().trim() === anchorSeriesLower
    );
    const sameWork = Boolean(
      anchorWorkKey && candidate.openLibraryWorkKey && candidate.openLibraryWorkKey === anchorWorkKey
    );
    const sharedAuthors = (candidate.authors || []).filter((a) =>
      anchorAuthors.has(a.toLowerCase().trim())
    );
    const sharedTags = getBookTagSlugs(candidate).filter((t) =>
      anchorSpecificTags.has(t)
    );
    const precomputedNeighbor =
      (candidate.book_key ? neighborByKey.get(candidate.book_key) : undefined) ||
      (candidate.isbn13 ? neighborByKey.get(candidate.isbn13) : undefined) ||
      neighborByKey.get(candidate.id);

    // Require a real series, precomputed neighbor, thematic, or author connection
    if (
      !precomputedNeighbor &&
      !sameSeries &&
      !sameWork &&
      sharedAuthors.length === 0 &&
      sharedTags.length === 0
    ) {
      continue;
    }

    let score = 0;
    /** @type {string[]} */
    const reasons = [];
    /** @type {ScoreFactorBreakdown[]} */
    const breakdown = [];

    if (precomputedNeighbor) {
      const nbWeight =
        typeof precomputedNeighbor.score === 'number' && Number.isFinite(precomputedNeighbor.score)
          ? Math.max(8, Math.round(precomputedNeighbor.score * 40))
          : 28;
      score += nbWeight;
      reasons.push(precomputedNeighbor.reason || 'Catalog similarity match');
      breakdown.push({ label: 'Catalog neighbor similarity', points: nbWeight });
    }

    if (sameSeries) {
      const seriesPts = Math.max(24, w.sharedAuthor * 1.4);
      score += seriesPts;
      reasons.push(`In ${anchorSeriesName} series`);
      breakdown.push({ label: `Same series (${anchorSeriesName})`, points: seriesPts });
    }
    if (sameWork) {
      score += 18;
      reasons.push('Same catalog work');
      breakdown.push({ label: 'Same Open Library work', points: 18 });
    }
    if (sharedAuthors.length > 0) {
      const pts = w.sharedAuthor * sharedAuthors.length;
      score += pts;
      reasons.push(`By ${sharedAuthors[0]}`);
      breakdown.push({ label: `Shared author (${sharedAuthors[0]})`, points: pts });
    }
    if (sharedTags.length > 0) {
      const cappedCount = Math.min(w.sharedTagMaxCount, sharedTags.length);
      const pts = w.sharedTag * cappedCount;
      score += pts;
      reasons.push(`Shares ${formatRecommendationTopicLabel(sharedTags[0])}`);
      breakdown.push({
        label: `Shared tags (${sharedTags.slice(0, cappedCount).join(', ')})`,
        points: pts,
      });
    }
    if (candidate.readingStage === anchorBook.readingStage) {
      score += w.sameStage;
      breakdown.push({ label: 'Same reading stage', points: w.sameStage });
    }
    if (
      typeof candidate.ageMin === 'number' &&
      typeof candidate.ageMax === 'number' &&
      typeof anchorBook.ageMin === 'number' &&
      typeof anchorBook.ageMax === 'number' &&
      candidate.ageMin <= anchorBook.ageMax &&
      candidate.ageMax >= anchorBook.ageMin
    ) {
      score += w.ageOverlap;
      breakdown.push({ label: 'Age range overlap', points: w.ageOverlap });
    }

    const isUnread = !readSet.has(candidate.id);
    if (isUnread) {
      score += w.unreadBonus;
      breakdown.push({ label: 'Unread', points: w.unreadBonus });
    }

    const inCooldown = isBookInCooldown(candidate, profile?.cooldownDays ?? 14, nowIso);
    if (!inCooldown) {
      score += w.offCooldownBonus;
      breakdown.push({ label: 'Off cooldown', points: w.offCooldownBonus });
    } else {
      score += w.cooldownPenalty;
      breakdown.push({ label: 'Cooldown penalty', points: w.cooldownPenalty });
    }

    if (usedRecommendedIds?.has(candidate.id)) {
      score += w.diversityPenalty;
      breakdown.push({ label: 'Cross-row diversity', points: w.diversityPenalty });
    }

    scoredMatches.push({
      book: candidate,
      score,
      matchedTopics: sharedTags,
      matchReasons: reasons.slice(0, 3),
      isUnread,
      inCooldown,
      scoreBreakdown: breakdown,
    });
  }

  scoredMatches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
    return a.book.title.localeCompare(b.book.title);
  });

  return scoredMatches;
}

/**
 * Ranks external/canonical `CatalogBookRecord[]` items similar to `anchorBook` (owned, wishlist, or
 * cold-start external book), using optional `neighbors` when available and seamlessly falling back
 * to tag/author/series/stage similarity when absent.
 *
 * @param {{
 *   anchorBook: import('../../types/models.js').Book,
 *   catalogRecords: import('../../types/models.js').CatalogBookRecord[],
 *   existingBooks?: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function rankCatalogSimilarCandidates({
  anchorBook,
  catalogRecords,
  existingBooks = [],
  profile = null,
  limit = 10,
}) {
  if (!anchorBook || !Array.isArray(catalogRecords) || catalogRecords.length === 0) return [];

  const ownedIsbns = new Set(
    existingBooks
      .flatMap((b) => [b.isbn13, b.isbn10, b.book_key])
      .filter((v) => typeof v === 'string' && v.trim().length > 0)
  );
  const ownedTitles = new Set(
    existingBooks.map((b) => String(b.title || '').trim().toLowerCase()).filter(Boolean)
  );

  /** @type {Map<string, import('../../types/models.js').SimilarBookNeighbor[]>} */
  const catalogNeighborsByKey = new Map();
  const convertedPool = [];

  for (const rec of catalogRecords) {
    if (!rec) continue;
    if (Array.isArray(rec.neighbors) && rec.neighbors.length > 0) {
      catalogNeighborsByKey.set(rec.book_key, rec.neighbors);
      if (rec.isbn_13) catalogNeighborsByKey.set(rec.isbn_13, rec.neighbors);
    }
    const isSameAsAnchor =
      (anchorBook.isbn13 && rec.isbn_13 === anchorBook.isbn13) ||
      (anchorBook.book_key && rec.book_key === anchorBook.book_key) ||
      rec.title.trim().toLowerCase() === String(anchorBook.title || '').trim().toLowerCase();
    if (isSameAsAnchor) continue;

    const alreadyInLibrary =
      (rec.isbn_13 && ownedIsbns.has(rec.isbn_13)) ||
      (rec.book_key && ownedIsbns.has(rec.book_key)) ||
      ownedTitles.has(rec.title.trim().toLowerCase());
    if (alreadyInLibrary) continue;

    convertedPool.push(catalogBookRecordToBook(rec));
  }

  const syntheticProfile = profile || /** @type {import('../../types/models.js').ChildProfile} */ ({
    id: 'catalog_default',
    name: 'Reader',
    age: 5,
    readingStage: anchorBook.readingStage || 'picture-book',
    favoriteTopics: [],
    defaultRotationSize: 5,
    cooldownDays: 14,
    avatarTone: 'teal',
    readHistoryBookIds: [],
    createdAt: new Date().toISOString(),
  });

  return scoreSimilarBooksForAnchor({
    anchorBook,
    candidatePool: convertedPool,
    profile: syntheticProfile,
    catalogNeighborsByKey,
  }).slice(0, Math.max(1, limit));
}

/**
 * Finds sibling books in the same series plus related books across the household catalog
 * for the Book Inspector's "In the Same Series / Similar Books" panel.
 *
 * @param {import('../../types/models.js').Book} anchorBook
 * @param {import('../../types/models.js').Book[]} books
 * @param {import('../../types/models.js').ChildProfile | null | undefined} profile
 * @param {number} [limit=8]
 * @returns {{ seriesName: string, seriesBooks: import('../../types/models.js').Book[], similarBooks: RecommendedBookItem[] }}
 */
export function getSeriesAndSimilarBooksForBook(anchorBook, books, profile, limit = 8) {
  const safeBooks = Array.isArray(books) ? books : [];
  const seriesName =
    getBookSeriesName(anchorBook) || extractSeriesNameFromTitle(anchorBook?.title) || '';
  const seriesLower = seriesName.toLowerCase().trim();

  const seriesBooks = seriesLower
    ? safeBooks
        .filter((b) => {
          if (!b || b.id === anchorBook.id) return false;
          const s = (getBookSeriesName(b) || extractSeriesNameFromTitle(b.title) || '')
            .toLowerCase()
            .trim();
          return s === seriesLower;
        })
        .sort((a, b) => {
          const numA = typeof a.series?.number === 'number' ? a.series.number : Number(a.series?.number || 9999);
          const numB = typeof b.series?.number === 'number' ? b.series.number : Number(b.series?.number || 9999);
          if (numA !== numB) return numA - numB;
          return a.title.localeCompare(b.title);
        })
    : [];

  const isCatalogEntry = (/** @type {import('../../types/models.js').Book} */ b) =>
    String(b?.id || '').startsWith('cat_') ||
    Boolean(b?.sources?.some((s) => s?.provider === 'canonical-catalog'));

  const seriesIds = new Set(seriesBooks.map((b) => b.id));
  const candidatePool = safeBooks.filter(
    (b) =>
      b.id !== anchorBook.id &&
      !seriesIds.has(b.id) &&
      (normalizeCollectionStatus(b.collectionStatus) !== 'interested' || isCatalogEntry(b))
  );

  /** @type {Map<string, import('../../types/models.js').SimilarBookNeighbor[]>} */
  const catalogNeighborsByKey = new Map();
  for (const b of safeBooks) {
    if (!Array.isArray(b.neighbors) || b.neighbors.length === 0) continue;
    if (b.book_key) catalogNeighborsByKey.set(b.book_key, b.neighbors);
    if (b.isbn13) catalogNeighborsByKey.set(b.isbn13, b.neighbors);
  }

  const syntheticProfile = profile || /** @type {import('../../types/models.js').ChildProfile} */ ({
    id: 'default',
    name: 'Reader',
    age: 5,
    readingStage: anchorBook.readingStage || 'picture-book',
    favoriteTopics: [],
    defaultRotationSize: 5,
    cooldownDays: 14,
    avatarTone: 'teal',
    readHistoryBookIds: [],
    createdAt: new Date().toISOString(),
  });

  const similarBooks = scoreSimilarBooksForAnchor({
    anchorBook,
    candidatePool,
    profile: syntheticProfile,
    catalogNeighborsByKey,
  }).slice(0, limit);

  return {
    seriesName,
    seriesBooks,
    similarBooks,
  };
}

/**
 * Builds up to `maxAnchors` owned-library similarity shelves anchored by distinct Loved books
 * ("Suggested because you loved XX"). Only returns shelves with genuine tag or author overlap.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   maxAnchors?: number,
 *   itemsPerAnchor?: number,
 *   minItems?: number,
 *   nowIso?: string
 * }} input
 * @returns {Array<{ anchorBook: import('../../types/models.js').Book, items: RecommendedBookItem[] }>}
 */
export function getLovedBookSimilarityShelves(input) {
  const { books, profile, rotations, weights } = input;
  if (!profile) return [];

  const maxAnchors = Math.max(1, input.maxAnchors || 2);
  const itemsPerAnchor = Math.max(1, input.itemsPerAnchor || 8);
  const minItems = Math.max(1, input.minItems || 1);
  const nowIso = input.nowIso || new Date().toISOString();

  const activeBookSet = getActiveProfileBookSet(profile, rotations);

  // Loved anchors can be currently on or off shelf, as long as household-owned
  const lovedAnchors = books
    .filter((b) => isBookLovedForProfile(b, profile?.id) && normalizeCollectionStatus(b.collectionStatus) === 'owned')
    .slice()
    .sort((a, b) => {
      const aRating = getBookUserRating(a, profile.id) ?? 0;
      const bRating = getBookUserRating(b, profile.id) ?? 0;
      if (bRating !== aRating) return bRating - aRating;
      const aTime = Date.parse(a.lastReadAt || a.addedAt || '') || 0;
      const bTime = Date.parse(b.lastReadAt || b.addedAt || '') || 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.title.localeCompare(b.title);
    });

  if (lovedAnchors.length === 0) return [];

  const candidatePool = books.filter(
    (b) =>
      !activeBookSet.has(b.id) &&
      isBookOwnedAndRotatable(b) &&
      !isBookDiscardedForProfile(b, profile?.id)
  );
  if (candidatePool.length === 0) return [];

  /** @type {Array<{ anchorBook: import('../../types/models.js').Book, items: RecommendedBookItem[] }>} */
  const shelves = [];
  const usedRecommendedIds = new Set();

  for (const anchor of lovedAnchors) {
    if (shelves.length >= maxAnchors) break;

    const scoredMatches = scoreSimilarBooksForAnchor({
      anchorBook: anchor,
      candidatePool,
      profile,
      weights,
      usedRecommendedIds,
      nowIso,
    });

    const selected = scoredMatches.slice(0, itemsPerAnchor);
    if (selected.length < minItems) continue;

    // Avoid adding a redundant second shelf if it brings almost no distinct books
    if (shelves.length > 0) {
      const freshCount = selected.filter((item) => !usedRecommendedIds.has(item.book.id)).length;
      if (freshCount === 0) continue;
    }

    for (const item of selected) {
      usedRecommendedIds.add(item.book.id);
    }

    shelves.push({
      anchorBook: anchor,
      items: selected,
    });
  }

  return shelves;
}

/**
 * Picks a top favorite genre/topic based on the child's favoriteTopics + loved/read books
 * and returns matching owned off-shelf books ("Suggested because you like XX").
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   limit?: number,
 *   minItems?: number,
 *   nowIso?: string
 * }} input
 * @returns {{ topic: string, label: string, items: RecommendedBookItem[] } | null}
 */
export function getFavoriteGenreRecommendationShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return null;

  const limit = Math.max(1, input.limit || 8);
  const minItems = Math.max(1, input.minItems || 2);
  const nowIso = input.nowIso || new Date().toISOString();

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);
  const offShelfOwned = books.filter(
    (b) =>
      !activeBookSet.has(b.id) &&
      isBookOwnedAndRotatable(b) &&
      !isBookDiscardedForProfile(b, profile?.id)
  );
  if (offShelfOwned.length < minItems) return null;

  /** @type {Map<string, number>} */
  const topicWeights = new Map();
  /**
   * @param {string} rawTag
   * @param {number} weight
   */
  const addWeight = (rawTag, weight) => {
    const key = String(rawTag || '').toLowerCase().trim();
    if (!key || GENERIC_SIMILARITY_TAGS.has(key)) return;
    topicWeights.set(key, (topicWeights.get(key) || 0) + weight);
  };

  // 1. Reader's explicit favorite topics
  (profile.favoriteTopics || []).forEach((topic, idx) => {
    addWeight(topic, Math.max(18, 34 - idx * 3));
  });

  // 2. Signals from loved books and reading history
  for (const book of books) {
    if (normalizeCollectionStatus(book.collectionStatus) !== 'owned') continue;
    const isLoved = isBookLovedForProfile(book, profile?.id);
    const isRead = readSet.has(book.id);
    if (!isLoved && !isRead) continue;
    for (const tag of getBookTagSlugs(book)) {
      addWeight(tag, (isLoved ? 18 : 0) + (isRead ? 8 : 0));
    }
  }

  // 3. Fallback frequency from owned catalog tags
  for (const book of offShelfOwned) {
    for (const tag of getBookTagSlugs(book)) {
      addWeight(tag, 3);
    }
  }

  const rankedTopics = [...topicWeights.entries()]
    .map(([topic, weight]) => {
      const matching = offShelfOwned.filter((b) =>
        getBookTagSlugs(b).includes(topic)
      );
      return { topic, weight, matching };
    })
    .filter((entry) => entry.matching.length >= minItems)
    .sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      if (b.matching.length !== a.matching.length) return b.matching.length - a.matching.length;
      return a.topic.localeCompare(b.topic);
    });

  if (rankedTopics.length === 0) return null;

  const chosen = rankedTopics[0];
  const label = formatRecommendationTopicLabel(chosen.topic);

  /** @type {RecommendedBookItem[]} */
  const items = chosen.matching
    .map((book) => {
      let score = 20;
      const inCooldown = isBookInCooldown(book, profile.cooldownDays, nowIso);
      const isUnread = !readSet.has(book.id);

      if (typeof book.ageMin === 'number' && typeof book.ageMax === 'number') {
        if (profile.age >= book.ageMin && profile.age <= book.ageMax) score += 20;
        else if (Math.min(Math.abs(profile.age - book.ageMin), Math.abs(profile.age - book.ageMax)) <= 1) score += 10;
      }

      if (book.readingStage === profile.readingStage) score += 12;
      if (isUnread) score += 10;
      if (!inCooldown) score += 12;
      else score -= 18;
      if (isBookLovedForProfile(book, profile?.id)) score += 6;

      return {
        book,
        score,
        matchedTopics: [chosen.topic],
        matchReasons: [label],
        isUnread,
        inCooldown,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.book.title.localeCompare(b.book.title);
    })
    .slice(0, limit);

  return {
    topic: chosen.topic,
    label,
    items,
  };
}

/**
 * Evaluates how well the family catalog covers each of the child's favorite topics.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile
 * }} input
 * @returns {{
 *   topicCounts: Array<{ topic: string, count: number }>,
 *   lowCoverageTopics: string[]
 * }}
 */
export function getTopicCoverageInsights({ books, profile }) {
  const topics = (profile.favoriteTopics || [])
    .map((t) => t.toLowerCase().trim())
    .filter(Boolean);

  const topicCounts = topics.map((topic) => {
    const count = books.filter((b) => getBookTagSlugs(b).includes(topic)).length;
    return { topic, count };
  });

  const lowCoverageTopics = topicCounts
    .filter((item) => item.count <= 1)
    .map((item) => item.topic);

  return {
    topicCounts,
    lowCoverageTopics,
  };
}

const BEDTIME_TAG_HINTS = new Set([
  'bedtime',
  'sleep',
  'calm',
  'lullaby',
  'gentle',
  'night',
  'goodnight',
  'moon',
  'stars',
  'cozy',
]);

const BEDTIME_TEXT_RE =
  /\b(bedtime|sleepy|goodnight|lullaby|tuck|dream|moonlight|starry|slumber|gentle|soothing|quiet|calm|yawn|pajama|nap)\b/i;

/**
 * Returns true from 6:30 PM (`18:30`) onwards through late evening/night (`05:00`),
 * so wind-down & bedtime stories naturally float higher up before sleep.
 *
 * @param {Date} [nowDate]
 * @returns {boolean}
 */
export function isWindDownEveningWindow(nowDate = new Date()) {
  const d = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
  const minutes = d.getHours() * 60 + d.getMinutes();
  return minutes >= 18 * 60 + 30 || minutes < 5 * 60;
}

/**
 * Builds calm, soothing bedtime / wind-down owned book picks using tags, titles, and saved descriptions.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   nowIso?: string,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function getBedtimeWindDownShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return [];
  const limit = Math.max(1, input.limit || 8);
  const nowIso = input.nowIso || new Date().toISOString();
  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);

  /** @type {RecommendedBookItem[]} */
  const scored = [];
  for (const book of books) {
    if (!isBookOwnedAndRotatable(book) || isBookDiscardedForProfile(book, profile?.id)) continue;

    const matchedTags = getBookTagSlugs(book).filter((t) => BEDTIME_TAG_HINTS.has(t));
    const descMatch = BEDTIME_TEXT_RE.test(getBookSynopsis(book));
    const titleMatch = BEDTIME_TEXT_RE.test(book.title || '');
    if (matchedTags.length === 0 && !descMatch && !titleMatch) continue;

    let score = matchedTags.length * 16 + (titleMatch ? 18 : 0) + (descMatch ? 12 : 0);
    if (
      typeof book.ageMin === 'number' &&
      typeof book.ageMax === 'number' &&
      profile.age >= book.ageMin &&
      profile.age <= book.ageMax
    ) {
      score += 14;
    }
    if (!activeBookSet.has(book.id)) score += 6;
    const bookLoved = isBookLovedForProfile(book, profile?.id);
    if (bookLoved) score += 8;

    const inCooldown = isBookInCooldown(book, profile.cooldownDays, nowIso);
    const reasons = [];
    if (matchedTags.length > 0) reasons.push(formatRecommendationTopicLabel(matchedTags[0]));
    else if (titleMatch || descMatch) reasons.push('Calm bedtime read');
    if (bookLoved) reasons.push('Loved favorite');

    scored.push({
      book,
      score,
      matchedTopics: matchedTags,
      matchReasons: reasons,
      isUnread: !readSet.has(book.id),
      inCooldown,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });

  return scored.slice(0, limit);
}

/**
 * Finds "Dusty Gems on Your Shelf": owned rotatable books off the active shelf
 * that haven't been rotated in 3+ months (`minDaysUntouched`, default 90 days)
 * or have never been rotated and were added at least 21 days ago.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   minDaysUntouched?: number,
 *   nowIso?: string,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function getDustyGemsShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return [];
  const limit = Math.max(1, input.limit || 8);
  const minDaysUntouched = Math.max(30, input.minDaysUntouched || 90);
  const nowIso = input.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);

  /** @type {RecommendedBookItem[]} */
  const gems = [];
  for (const book of books) {
    if (
      activeBookSet.has(book.id) ||
      !isBookOwnedAndRotatable(book) ||
      isBookDiscardedForProfile(book, profile.id)
    ) continue;

    const lastRotatedMs = book.lastRotatedAt ? Date.parse(book.lastRotatedAt) : NaN;
    const addedMs = book.addedAt ? Date.parse(book.addedAt) : NaN;

    let idleDays = 0;
    let reason = '';
    if (Number.isFinite(lastRotatedMs)) {
      idleDays = Math.floor((nowMs - lastRotatedMs) / dayMs);
      if (idleDays < minDaysUntouched) continue;
      const months = Math.max(3, Math.round(idleDays / 30));
      reason = `Unrotated ${months}mo`;
    } else if (!book.rotationCount || book.rotationCount === 0) {
      idleDays = Number.isFinite(addedMs) ? Math.floor((nowMs - addedMs) / dayMs) : 60;
      if (idleDays < 21) continue;
      reason = 'Hidden gem · Never rotated';
    } else {
      continue;
    }

    let score = Math.min(80, Math.round(idleDays / 3));
    if (
      typeof book.ageMin === 'number' &&
      typeof book.ageMax === 'number' &&
      profile.age >= book.ageMin &&
      profile.age <= book.ageMax
    ) {
      score += 20;
    }
    if (!readSet.has(book.id)) score += 12;

    gems.push({
      book,
      score,
      matchedTopics: [],
      matchReasons: [reason],
      isUnread: !readSet.has(book.id),
      inCooldown: false,
    });
  }

  gems.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });

  return gems.slice(0, limit);
}

/**
 * Surfaces loved / high-rated owned books ready for a cozy re-read (not read in 30+ days
 * and not currently on an active shelf).
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   minDaysSinceRead?: number,
 *   nowIso?: string,
 *   limit?: number
 * }} input
 * @returns {RecommendedBookItem[]}
 */
export function getReadyForRereadShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return [];
  const limit = Math.max(1, input.limit || 8);
  const minDaysSinceRead = Math.max(14, input.minDaysSinceRead || 30);
  const nowIso = input.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);

  /** @type {RecommendedBookItem[]} */
  const picks = [];
  for (const book of books) {
    if (
      activeBookSet.has(book.id) ||
      !isBookOwnedAndRotatable(book) ||
      isBookDiscardedForProfile(book, profile.id)
    ) continue;
    const rating = getBookUserRating(book, profile.id) ?? 0;
    const isLoved = isBookLovedForProfile(book, profile.id);
    const isFavorite = isLoved || rating >= 4;
    if (!isFavorite) continue;

    const lastReadMs = book.lastReadAt ? Date.parse(book.lastReadAt) : NaN;
    const lastRotatedMs = book.lastRotatedAt ? Date.parse(book.lastRotatedAt) : NaN;
    const refMs = Number.isFinite(lastReadMs)
      ? lastReadMs
      : readSet.has(book.id) && Number.isFinite(lastRotatedMs)
        ? lastRotatedMs
        : NaN;

    if (!Number.isFinite(refMs)) {
      if (!readSet.has(book.id)) continue;
    }

    const daysSince = Number.isFinite(refMs) ? Math.floor((nowMs - refMs) / dayMs) : minDaysSinceRead + 15;
    if (daysSince < minDaysSinceRead) continue;

    let score = Math.min(60, daysSince) + (isLoved ? 20 : 0) + rating * 6;
    const reason = Number.isFinite(refMs) ? `Re-read · ${daysSince}d ago` : 'Loved classic to revisit';

    picks.push({
      book,
      score,
      matchedTopics: [],
      matchReasons: [reason],
      isUnread: false,
      inCooldown: isBookInCooldown(book, profile.cooldownDays, nowIso),
    });
  }

  picks.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.title.localeCompare(b.book.title);
  });

  return picks.slice(0, limit);
}

/**
 * Picks a favorite author (based on loved / read books) with additional off-shelf owned books.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   nowIso?: string,
 *   minItems?: number,
 *   limit?: number
 * }} input
 * @returns {{ author: string, items: RecommendedBookItem[] } | null}
 */
export function getMoreByAuthorShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return null;
  const limit = Math.max(1, input.limit || 8);
  const minItems = Math.max(1, input.minItems || 2);
  const nowIso = input.nowIso || new Date().toISOString();

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);

  /** @type {Map<string, { displayName: string, affinity: number }>} */
  const authorWeights = new Map();
  for (const book of books) {
    if (normalizeCollectionStatus(book.collectionStatus) !== 'owned') continue;
    const isLoved = isBookLovedForProfile(book, profile.id);
    const isRead = readSet.has(book.id);
    for (const rawAuthor of book.authors || []) {
      const display = String(rawAuthor || '').trim();
      const key = display.toLowerCase();
      if (!key || key === 'unknown author' || key === 'unknown') continue;
      const prev = authorWeights.get(key) || { displayName: display, affinity: 0 };
      prev.affinity += 4 + (isLoved ? 24 : 0) + (isRead ? 10 : 0);
      authorWeights.set(key, prev);
    }
  }

  const offShelfOwned = books.filter(
    (b) =>
      !activeBookSet.has(b.id) &&
      isBookOwnedAndRotatable(b) &&
      !isBookDiscardedForProfile(b, profile.id)
  );

  const rankedAuthors = [...authorWeights.entries()]
    .map(([key, meta]) => {
      const matching = offShelfOwned.filter((b) =>
        (b.authors || []).some((a) => String(a || '').trim().toLowerCase() === key)
      );
      return { key, displayName: meta.displayName, affinity: meta.affinity, matching };
    })
    .filter((entry) => entry.matching.length >= minItems)
    .sort((a, b) => {
      if (b.affinity !== a.affinity) return b.affinity - a.affinity;
      return b.matching.length - a.matching.length;
    });

  if (rankedAuthors.length === 0) return null;
  const chosen = rankedAuthors[0];

  const items = chosen.matching
    .map((book) => {
      const isUnread = !readSet.has(book.id);
      const inCooldown = isBookInCooldown(book, profile.cooldownDays, nowIso);
      let score = (isUnread ? 16 : 4) + (isBookLovedForProfile(book, profile.id) ? 10 : 0) + (!inCooldown ? 10 : -15);
      return {
        book,
        score,
        matchedTopics: [],
        matchReasons: [`By ${chosen.displayName}`],
        isUnread,
        inCooldown,
      };
    })
    .sort((a, b) => b.score - a.score || a.book.title.localeCompare(b.book.title))
    .slice(0, limit);

  return {
    author: chosen.displayName,
    items,
  };
}

/**
 * Extracts top loved/wishlisted/high-rated series and authors from a reader's library
 * so Home external discovery shelves can hunt for missing series installments and author works.
 *
 * @param {import('../../types/models.js').Book[]} books
 * @param {import('../../types/models.js').ChildProfile | null | undefined} profile
 * @returns {{
 *   topSeries: { seriesName: string, anchorBook: import('../../types/models.js').Book, score: number } | null,
 *   topAuthor: { author: string, anchorBook: import('../../types/models.js').Book, score: number } | null
 * }}
 */
export function getSeriesAndAuthorTargets(books, profile) {
  /** @type {Map<string, { seriesName: string, anchorBook: import('../../types/models.js').Book, score: number }>} */
  const seriesMap = new Map();
  /** @type {Map<string, { author: string, anchorBook: import('../../types/models.js').Book, score: number }>} */
  const authorMap = new Map();

  for (const book of books || []) {
    if (isBookDiscardedForProfile(book, profile?.id)) continue;
    const status = normalizeCollectionStatus(book.collectionStatus);
    if (status === 'interested') continue;

    const rating = profile ? (getBookUserRating(book, profile.id) ?? 0) : 0;
    if (rating > 0 && rating <= 2) continue; // Exclude explicitly low-rated books

    const isLoved = isBookLovedForProfile(book, profile?.id);
    const isWishlist = status === 'wishlist';
    const isOwned = status === 'owned';

    // Base weight for having an owned or wishlisted book in a series or by an author
    let weight = isOwned ? 12 : 8;
    if (isLoved) weight += 28;
    if (rating >= 4) weight += rating * 5;
    else if (rating === 3) weight += 6;
    if (isWishlist) weight += 18;

    const rawSeries = String(
      getBookSeriesName(book) || extractSeriesNameFromTitle(book.title) || ''
    ).trim();
    if (rawSeries && rawSeries.length >= 3) {
      const sKey = rawSeries.toLowerCase();
      const prev = seriesMap.get(sKey);
      if (!prev || prev.score < weight) {
        seriesMap.set(sKey, {
          seriesName: rawSeries,
          anchorBook: book,
          score: (prev?.score || 0) + weight,
        });
      } else {
        prev.score += weight;
      }
    }

    for (const rawAuthor of book.authors || []) {
      const cleanAuthor = String(rawAuthor || '').trim();
      const aKey = cleanAuthor.toLowerCase();
      if (!aKey || aKey === 'unknown author' || aKey === 'unknown') continue;
      const prev = authorMap.get(aKey);
      if (!prev) {
        authorMap.set(aKey, {
          author: cleanAuthor,
          anchorBook: book,
          score: weight,
        });
      } else {
        prev.score += weight;
        if (weight > 28) prev.anchorBook = book;
      }
    }
  }

  const topSeries =
    [...seriesMap.values()].sort((a, b) => b.score - a.score)[0] || null;
  const topAuthor =
    [...authorMap.values()].sort((a, b) => b.score - a.score)[0] || null;

  return { topSeries, topAuthor };
}

/**
 * Surfaces owned books in a specific non-English language present in the household catalog
 * (e.g. "In Spanish Today", "In Italian Today"), rotating daily if multiple languages exist.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   nowDate?: Date,
 *   nowIso?: string,
 *   minItems?: number,
 *   limit?: number
 * }} input
 * @returns {{ language: string, label: string, items: RecommendedBookItem[] } | null}
 */
export function getLanguageShelf(input) {
  const { books, profile, rotations } = input;
  if (!profile) return null;
  const limit = Math.max(1, input.limit || 8);
  const minItems = Math.max(1, input.minItems || 2);
  const nowDate = input.nowDate || new Date();
  const nowIso = input.nowIso || nowDate.toISOString();
  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);

  /** @type {Map<string, import('../../types/models.js').Book[]>} */
  const byLanguage = new Map();
  for (const book of books) {
    if (!isBookOwnedAndRotatable(book) || isBookDiscardedForProfile(book, profile.id)) continue;
    const langs = normalizeBookLanguageList(book.language);
    for (const rawLang of langs) {
      if (!rawLang || rawLang === 'english') continue;
      const bucket = byLanguage.get(rawLang) || [];
      bucket.push(book);
      byLanguage.set(rawLang, bucket);
    }
  }

  const eligibleLangs = [...byLanguage.entries()]
    .filter(([, list]) => list.length >= minItems)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

  if (eligibleLangs.length === 0) return null;

  const dayOfYear = Math.floor(nowDate.getTime() / (24 * 60 * 60 * 1000));
  const [langKey, langBooks] = eligibleLangs[dayOfYear % eligibleLangs.length];
  const label = formatRecommendationTopicLabel(langKey);

  const items = langBooks
    .slice()
    .sort((a, b) => {
      const aOff = activeBookSet.has(a.id) ? 0 : 1;
      const bOff = activeBookSet.has(b.id) ? 0 : 1;
      if (bOff !== aOff) return bOff - aOff;
      return (isBookLovedForProfile(b, profile.id) ? 1 : 0) - (isBookLovedForProfile(a, profile.id) ? 1 : 0) || a.title.localeCompare(b.title);
    })
    .slice(0, limit)
    .map((book) => ({
      book,
      score: 20,
      matchedTopics: [langKey],
      matchReasons: [label],
      isUnread: !readSet.has(book.id),
      inCooldown: isBookInCooldown(book, profile.cooldownDays, nowIso),
    }));

  return {
    language: langKey,
    label,
    items,
  };
}

/**
 * Matches an active seasonal/holiday preset near the current calendar date against owned books.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotations: import('../../types/models.js').RotationList[],
 *   presets: import('../../types/models.js').RotationPreset[],
 *   nowDate?: Date,
 *   minItems?: number,
 *   limit?: number
 * }} input
 * @returns {{ preset: import('../../types/models.js').RotationPreset, items: RecommendedBookItem[] } | null}
 */
export function getSeasonalPresetShelf(input) {
  const { books, profile, rotations, presets } = input;
  if (!profile || !Array.isArray(presets) || presets.length === 0) return null;
  const limit = Math.max(1, input.limit || 8);
  const minItems = Math.max(1, input.minItems || 2);
  const nowDate = input.nowDate || new Date();
  const nowIso = nowDate.toISOString();
  const year = nowDate.getFullYear();

  const activeBookSet = getActiveProfileBookSet(profile, rotations);
  const readSet = new Set(profile.readHistoryBookIds || []);
  const owned = books.filter(
    (b) => isBookOwnedAndRotatable(b) && !isBookDiscardedForProfile(b, profile.id)
  );

  const datedPresets = presets
    .filter((p) => typeof p.suggestedStartMonthDay === 'string' && /^\d{2}-\d{2}$/.test(p.suggestedStartMonthDay))
    .map((p) => {
      const [mm, dd] = String(p.suggestedStartMonthDay).split('-').map(Number);
      let candidateMs = new Date(year, mm - 1, dd).getTime();
      let deltaDays = Math.round((nowDate.getTime() - candidateMs) / (24 * 60 * 60 * 1000));
      if (deltaDays > 180) {
        candidateMs = new Date(year + 1, mm - 1, dd).getTime();
        deltaDays = Math.round((nowDate.getTime() - candidateMs) / (24 * 60 * 60 * 1000));
      } else if (deltaDays < -180) {
        candidateMs = new Date(year - 1, mm - 1, dd).getTime();
        deltaDays = Math.round((nowDate.getTime() - candidateMs) / (24 * 60 * 60 * 1000));
      }
      return { preset: p, absDelta: Math.abs(deltaDays) };
    })
    .filter((entry) => entry.absDelta <= 45)
    .sort((a, b) => a.absDelta - b.absDelta);

  for (const { preset } of datedPresets) {
    const tagSet = new Set((preset.preferredTags || []).map((t) => t.toLowerCase().trim()));
    if (tagSet.size === 0) continue;

    const matching = owned
      .map((book) => {
        const shared = getBookTagSlugs(book).filter((t) => tagSet.has(t));
        if (shared.length === 0) return null;
        return {
          book,
          score: shared.length * 16 + (!activeBookSet.has(book.id) ? 8 : 0),
          matchedTopics: shared,
          matchReasons: [formatRecommendationTopicLabel(shared[0])],
          isUnread: !readSet.has(book.id),
          inCooldown: isBookInCooldown(book, profile.cooldownDays, nowIso),
        };
      })
      .filter((x) => Boolean(x));

    if (matching.length >= minItems) {
      matching.sort((a, b) => (b?.score || 0) - (a?.score || 0));
      return {
        preset,
        items: /** @type {RecommendedBookItem[]} */ (matching.slice(0, limit)),
      };
    }
  }

  return null;
}

/**
 * Returns books saved on the family's wishlist sorted by most recently added / loved.
 *
 * @param {{ books: import('../../types/models.js').Book[], limit?: number, profileId?: string }} input
 * @returns {import('../../types/models.js').Book[]}
 */
export function getWishlistSpotlightShelf({ books, limit = 10, profileId }) {
  return (books || [])
    .filter(
      (b) =>
        normalizeCollectionStatus(b.collectionStatus) === 'wishlist' &&
        !isBookDiscardedForProfile(b, profileId)
    )
    .slice()
    .sort((a, b) => {
      const bLoved = isBookLovedForProfile(b, profileId);
      const aLoved = isBookLovedForProfile(a, profileId);
      if (bLoved !== aLoved) return bLoved ? 1 : -1;
      const aTime = Date.parse(a.addedAt || '') || 0;
      const bTime = Date.parse(b.addedAt || '') || 0;
      return bTime - aTime;
    })
    .slice(0, limit);
}

/**
 * Contextual Home Shelf Orchestrator:
 * Decides which owned AND external two-stage discovery shelves to surface on Home,
 * dynamically scoring and ordering them by time of day, reader profile signals,
 * seasonal proximity, catalog gaps, pin/hide preferences, and cross-row deduplication.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile | null,
 *   rotations: import('../../types/models.js').RotationList[],
 *   presets: import('../../types/models.js').RotationPreset[],
 *   primaryActiveRotation?: import('../../types/models.js').RotationList | null,
 *   rotationSuggestions?: RecommendedBookItem[],
 *   recommendations?: RecommendedBookItem[],
 *   lovedShelves?: Array<{ anchorBook: import('../../types/models.js').Book, items: RecommendedBookItem[] }>,
 *   genreShelf?: { topic: string, label: string, items: RecommendedBookItem[] } | null,
 *   bedtimeShelf?: RecommendedBookItem[],
 *   dustyGemsShelf?: RecommendedBookItem[],
 *   rereadShelf?: RecommendedBookItem[],
 *   authorShelf?: { author: string, items: RecommendedBookItem[] } | null,
 *   languageShelf?: { language: string, label: string, items: RecommendedBookItem[] } | null,
 *   seasonalShelf?: { preset: import('../../types/models.js').RotationPreset, items: RecommendedBookItem[] } | null,
 *   wishlistSpotlight?: import('../../types/models.js').Book[],
 *   hubs?: {
 *     characters?: import('../../types/models.js').HomeEntityHubItem[],
 *     authors?: import('../../types/models.js').HomeEntityHubItem[],
 *     illustrators?: import('../../types/models.js').HomeEntityHubItem[],
 *     series?: import('../../types/models.js').HomeEntityHubItem[],
 *   } | null,
 *   configShelves?: Array<Record<string, any>>,
 *   discoverySettings?: Partial<import('../../types/models.js').DiscoverySettings> | null,
 *   nowDate?: Date
 * }} input
 */
export function planHomeDiscoveryShelves(input) {
  const {
    books = [],
    profile,
    primaryActiveRotation = null,
    rotationSuggestions = [],
    recommendations = [],
    lovedShelves = [],
    genreShelf = null,
    bedtimeShelf = [],
    dustyGemsShelf = [],
    rereadShelf = [],
    authorShelf = null,
    languageShelf = null,
    seasonalShelf = null,
    wishlistSpotlight = [],
    hubs = null,
    configShelves = [],
    discoverySettings = null,
  } = input;

  const nowDate = input.nowDate || new Date();
  const isEvening = isWindDownEveningWindow(nowDate);
  const pinnedSet = new Set(discoverySettings?.pinnedShelfKeys || []);
  const disabledSet = new Set(discoverySettings?.disabledShelfKeys || []);

  /** @type {Array<Record<string, any>>} */
  const candidates = [];
  const seenOwnedIds = new Set();

  const registerOwnedCandidate = (
    /** @type {Record<string, any>} */ descriptor,
    /** @type {number} */ basePriority,
    minItems = 1
  ) => {
    if (!descriptor || disabledSet.has(descriptor.key)) return;
    const rawItems = Array.isArray(descriptor.items) ? descriptor.items : [];
    const freshItems = rawItems.filter(
      (item) =>
        item?.book?.id &&
        !seenOwnedIds.has(item.book.id) &&
        !isBookDiscardedForProfile(item.book, profile?.id)
    );
    if (freshItems.length < minItems) return;
    const sliced = freshItems.slice(0, 10);
    for (const item of sliced) {
      seenOwnedIds.add(item.book.id);
    }
    const isPinned = pinnedSet.has(descriptor.key);
    candidates.push({
      ...descriptor,
      kind: 'owned-rec',
      items: sliced,
      isPinned,
      priorityScore: (isPinned ? 1000 : 0) + basePriority,
    });
  };

  // 1. Owned Contextual Shelves
  if (primaryActiveRotation && rotationSuggestions.length > 0) {
    registerOwnedCandidate(
      {
        key: `rot-add-${primaryActiveRotation.id}`,
        title: `Add to ${primaryActiveRotation.title}`,
        size: 'regular',
        items: rotationSuggestions,
        targetRotation: primaryActiveRotation,
        actionType: 'manage-rotation',
        showQuickAdd: true,
        contextReason: 'Fits active rotation rules',
      },
      92
    );
  }

  if (bedtimeShelf.length > 0) {
    registerOwnedCandidate(
      {
        key: 'mood-bedtime',
        title: 'Wind-Down & Bedtime',
        subtitle: isEvening ? 'Evening cozy stories' : 'Calm, gentle read-alouds',
        badgeText: isEvening ? 'Tonight' : undefined,
        size: isEvening ? 'large' : 'regular',
        items: bedtimeShelf,
        targetRotation: null,
        contextReason: isEvening ? 'Prioritized for evening wind-down' : 'Calm read-alouds',
      },
      isEvening ? 96 : 64
    );
  }

  if (recommendations.length > 0) {
    registerOwnedCandidate(
      {
        key: `suggested-${profile?.id || 'reader'}`,
        title: `Suggested for ${profile?.name || 'Reader'}`,
        size: 'regular',
        items: recommendations,
        targetRotation: null,
        actionType: 'ai-picks',
        contextReason: `Matched to ${profile?.name || 'reader'}`,
      },
      88
    );
  }

  if (seasonalShelf && seasonalShelf.items.length > 0) {
    registerOwnedCandidate(
      {
        key: `seasonal-${seasonalShelf.preset.id}`,
        title: `Seasonal Picks: ${seasonalShelf.preset.title}`,
        badgeText: 'In Season',
        size: 'regular',
        items: seasonalShelf.items,
        targetRotation: null,
        contextReason: 'Matches upcoming seasonal window',
      },
      84,
      2
    );
  }

  lovedShelves.forEach(({ anchorBook, items }, idx) => {
    registerOwnedCandidate(
      {
        key: `loved-${anchorBook.id}`,
        title: `Because you loved ${anchorBook.title}`,
        size: idx === 0 ? 'large' : 'compact',
        items,
        anchorBook,
        targetRotation: null,
        contextReason: `Similar to ${anchorBook.title}`,
      },
      idx === 0 ? 78 : 60
    );
  });

  if (rereadShelf.length > 0) {
    registerOwnedCandidate(
      {
        key: 'reread-favorites',
        title: 'Ready for a Re-Read',
        subtitle: 'Favorites not read in 30+ days',
        size: 'regular',
        items: rereadShelf,
        targetRotation: null,
        contextReason: 'Rested family favorites',
      },
      72
    );
  }

  if (genreShelf && genreShelf.items.length > 0) {
    registerOwnedCandidate(
      {
        key: `genre-${genreShelf.topic}`,
        title: `Because you like ${genreShelf.label}`,
        size: 'compact',
        items: genreShelf.items,
        targetRotation: null,
        contextReason: `Topic match: ${genreShelf.label}`,
      },
      68,
      2
    );
  }

  if (dustyGemsShelf.length > 0) {
    registerOwnedCandidate(
      {
        key: 'dusty-gems',
        title: 'Dusty Gems on Your Shelf',
        subtitle: 'Owned stories waiting for a turn',
        size: 'compact',
        items: dustyGemsShelf,
        targetRotation: null,
        contextReason: 'Unrotated library gems',
      },
      58
    );
  }

  if (authorShelf && authorShelf.items.length > 0) {
    registerOwnedCandidate(
      {
        key: `author-${authorShelf.author}`,
        title: `More by ${authorShelf.author}`,
        size: 'compact',
        items: authorShelf.items,
        targetRotation: null,
        contextReason: `More from ${authorShelf.author}`,
      },
      54,
      2
    );
  }

  if (languageShelf && languageShelf.items.length > 0) {
    registerOwnedCandidate(
      {
        key: `lang-${languageShelf.language}`,
        title: `In ${languageShelf.label} Today`,
        size: 'compact',
        items: languageShelf.items,
        targetRotation: null,
        contextReason: 'Household language shelf',
      },
      56,
      2
    );
  }

  if (wishlistSpotlight.length > 0) {
    registerOwnedCandidate(
      {
        key: 'wishlist-spotlight',
        title: 'From Your Wishlist',
        subtitle: 'Books saved to borrow or find next',
        size: 'compact',
        items: wishlistSpotlight.map((book) => ({
          book,
          matchReasons: [isBookLovedForProfile(book, profile?.id) ? 'Loved wishlist pick' : 'On wishlist'],
        })),
        targetRotation: null,
        contextReason: 'Saved to borrow or buy',
      },
      50
    );
  }

  // 2. Dynamic Two-Stage External Discovery Shelves (saved to Suggestions + semantically reranked)
  const registerExternalCandidate = (
    /** @type {Record<string, any>} */ descriptor,
    /** @type {number} */ basePriority
  ) => {
    if (!descriptor || disabledSet.has(descriptor.key)) return;
    const isPinned = pinnedSet.has(descriptor.key);
    candidates.push({
      ...descriptor,
      kind: 'external-discovery',
      isPinned,
      priorityScore: (isPinned ? 1000 : 0) + basePriority,
    });
  };

  const primaryTopic =
    (profile?.favoriteTopics || []).find((t) => Boolean(t && t.trim())) || 'nature';
  const primaryTopicLabel = formatRecommendationTopicLabel(primaryTopic);
  const topLovedBook =
    lovedShelves[0]?.anchorBook ||
    (books || []).find(
      (b) =>
        isBookLovedForProfile(b, profile?.id) &&
        !isBookDiscardedForProfile(b, profile?.id) &&
        normalizeCollectionStatus(b.collectionStatus) === 'owned'
    ) ||
    null;

  // Evening bedtime external discovery row prioritized at night
  if (isEvening || pinnedSet.has('ext-discover-bedtime')) {
    registerExternalCandidate(
      {
        key: 'ext-discover-bedtime',
        title: 'Discover Calm Bedtime Books',
        subtitle: 'Gentle new read-alouds ranked for tonight',
        badgeText: isEvening ? 'Tonight' : 'Discover',
        intent: 'bedtime',
        topic: 'bedtime',
        size: isEvening ? 'large' : 'regular',
        contextReason: isEvening ? 'Evening bedtime discovery' : 'Bedtime discovery',
      },
      isEvening ? 90 : 32
    );
  }

  // Personalized reader profile external discovery shelf
  registerExternalCandidate(
    {
      key: `ext-discover-profile-${profile?.id || 'default'}`,
      title: `New Books for ${profile?.name || 'Your Reader'}`,
      subtitle: `Tailored for ages ${Math.max(0, (profile?.age ?? 4) - 1)}–${(profile?.age ?? 4) + 2}`,
      badgeText: 'For You',
      intent: 'profile',
      topic: primaryTopic,
      size: 'large',
      contextReason: 'Two-stage semantic match',
    },
    76
  );

  // Missing books from a loved / wishlisted series & more books by favorite author
  const { topSeries, topAuthor } = getSeriesAndAuthorTargets(books, profile);

  if (topSeries) {
    registerExternalCandidate(
      {
        key: `ext-discover-series-${topSeries.seriesName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title: `More from the ${topSeries.seriesName} Series`,
        subtitle: 'Missing installments & companion stories',
        badgeText: 'Series',
        intent: 'series',
        seriesName: topSeries.seriesName,
        anchorBookId: topSeries.anchorBook.id,
        topic: topSeries.seriesName,
        size: 'regular',
        contextReason: `From your ${topSeries.seriesName} interest`,
      },
      84
    );
  }

  if (topAuthor) {
    registerExternalCandidate(
      {
        key: `ext-discover-author-${topAuthor.author.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title: `Discover More by ${topAuthor.author}`,
        subtitle: 'Books outside your shelf by a favorite author',
        badgeText: 'Author',
        intent: 'author',
        author: topAuthor.author,
        anchorBookId: topAuthor.anchorBook.id,
        topic: topAuthor.author,
        size: 'regular',
        contextReason: `Loved author: ${topAuthor.author}`,
      },
      69
    );
  }

  // External anchor similarity shelf ("Discover Books Like ...")
  if (topLovedBook) {
    registerExternalCandidate(
      {
        key: `ext-discover-like-${topLovedBook.id}`,
        title: `Discover Books Like ${topLovedBook.title}`,
        subtitle: 'Matched by tone, themes & reading stage',
        intent: 'similar',
        anchorBookId: topLovedBook.id,
        topic: getBookTagSlugs(topLovedBook)[0] || primaryTopic,
        size: 'regular',
        contextReason: `Matched to ${topLovedBook.title}`,
      },
      70
    );
  }

  // Reader favorite topic external exploration
  if (primaryTopic) {
    registerExternalCandidate(
      {
        key: `ext-discover-topic-${primaryTopic.toLowerCase()}`,
        title: `Explore New ${primaryTopicLabel} Stories`,
        subtitle: 'Modern illustrated picks filtered from catalog',
        intent: 'topic',
        topic: primaryTopic,
        size: 'compact',
        contextReason: `Topic interest: ${primaryTopicLabel}`,
      },
      62
    );
  }

  // Seasonal external discovery when a seasonal shelf is active
  if (seasonalShelf) {
    registerExternalCandidate(
      {
        key: `ext-discover-seasonal-${seasonalShelf.preset.id}`,
        title: `New ${seasonalShelf.preset.title} Finds`,
        subtitle: 'Fresh seasonal books outside your library',
        badgeText: 'In Season',
        intent: 'seasonal',
        topic: seasonalShelf.preset.preferredTags?.[0] || seasonalShelf.preset.title,
        size: 'compact',
        contextReason: 'Seasonal discovery',
      },
      66
    );
  }

  // Non-English external discovery when household owns bilingual/non-English titles
  if (languageShelf && languageShelf.language) {
    registerExternalCandidate(
      {
        key: `ext-discover-lang-${languageShelf.language}`,
        title: `Discover ${languageShelf.label} Children's Books`,
        subtitle: `In ${languageShelf.label} · Tuned to ${profile?.name || 'reader'}`,
        intent: 'language',
        language: languageShelf.language,
        topic: primaryTopic,
        size: 'compact',
        contextReason: `${languageShelf.label} reading discovery`,
      },
      52
    );
  }

  // Modern picture book / acclaimed award-winners (filtered to avoid 19th-century catalogs)
  registerExternalCandidate(
    {
      key: 'ext-discover-award-modern',
      title: 'Acclaimed Modern Storybooks',
      subtitle: 'Award winners & recent favorites matched to your taste',
      intent: 'award-modern',
      topic: 'picture books',
      size: 'regular',
      contextReason: 'Modern acclaimed children literature',
    },
    46
  );

  // 3. Circular Discovery Hubs (Characters, Authors, Illustrators, Series)
  const registerEntityHubCandidate = (
    /** @type {string} */ key,
    /** @type {import('../../types/models.js').HomeEntityHubKind} */ hubKind,
    /** @type {string} */ title,
    /** @type {string} */ subtitle,
    /** @type {import('../../types/models.js').HomeEntityHubItem[] | undefined} */ items,
    /** @type {number} */ basePriority
  ) => {
    if (!Array.isArray(items) || items.length === 0 || disabledSet.has(key)) return;
    const isPinned = pinnedSet.has(key);
    candidates.push({
      key,
      kind: 'entity-hub',
      hubKind,
      title,
      subtitle,
      items,
      isPinned,
      priorityScore: (isPinned ? 1000 : 0) + basePriority,
    });
  };

  if (hubs) {
    const ageFilterSuffix =
      discoverySettings?.filterHomeHubsByAge && profile
        ? ` · Ages fit for ${profile.name} (${profile.age}y)`
        : '';
    registerEntityHubCandidate(
      'hub-characters',
      'character',
      'Favourite Characters',
      `Iconic story friends with 2+ books${ageFilterSuffix}`,
      hubs.characters,
      86
    );
    registerEntityHubCandidate(
      'hub-authors',
      'author',
      'Explore by Author',
      `Authors with 2+ books in catalog & library${ageFilterSuffix}`,
      hubs.authors,
      74
    );
    registerEntityHubCandidate(
      'hub-illustrators',
      'illustrator',
      'Explore by Illustrator',
      `Illustrators with 2+ illustrated titles${ageFilterSuffix}`,
      hubs.illustrators,
      71
    );
    registerEntityHubCandidate(
      'hub-series',
      'series',
      'Book Series',
      `Connected stories & beloved series${ageFilterSuffix}`,
      hubs.series,
      67
    );
  }

  // 4. Declarative shelves from client_config.json (skipping built-in dynamic equivalents)
  const OVERLAPPING_BUILT_IN_SHELF_IDS = new Set([
    'wind-down-bedtime-owned',
    'discover-calm-bedtime',
    'ready-for-reread',
    'dusty-gems-owned',
    'from-your-wishlist',
  ]);
  for (const cfgShelf of configShelves || []) {
    if (!cfgShelf?.key || disabledSet.has(cfgShelf.key)) continue;
    if (OVERLAPPING_BUILT_IN_SHELF_IDS.has(cfgShelf.key)) continue;
    // Skip acclaimed-modern-storybooks if dynamic ext-discover-award-modern is already active
    if (
      cfgShelf.key === 'acclaimed-modern-storybooks' &&
      candidates.some((c) => c.key === 'ext-discover-award-modern')
    ) {
      continue;
    }
    candidates.push(cfgShelf);
  }

  // Deterministic priority sort (pinned shelves always float first, preserving tie order)
  candidates.sort((a, b) => b.priorityScore - a.priorityScore);
  return candidates;
}


