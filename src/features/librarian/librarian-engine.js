/**
 * @fileoverview Grounded Personal Librarian ("Bunko") Reasoning & Companion Engine.
 *
 * Principles:
 * 1. Library-first grounding: counts, unread status, forgotten shelf, composition,
 *    and rotation proposals strictly use the household's real `state.books` and `state.rotations`.
 * 2. Safe non-destructive proposals: rotation plans and wishlist additions are returned as
 *    explicit preview payloads—never mutated without user confirmation.
 * 3. Privacy & PII redaction: `buildSanitizedLibrarianContext` strips child names, `birthDate`,
 *    personal `bookNotes`, voice `recordings`, and `householdName` before any external LLM call.
 * 4. Offline & no-key graceful degradation: deterministic local tag/vector/usage analytics
 *    always produce thoughtful results even completely offline.
 */

import {
  createId,
  formatBookAgeLabel,
  formatBookBinding,
  formatReadingStage,
  getBookSeriesName,
  getBookSummaryPitch,
  getBookSynopsis,
  getBookTagSlugs,
  getBookUserRating,
  getEffectiveProfileAge,
  isBookLovedForProfile,
  isBookRotatable,
  normalizeCollectionStatus,
} from '../../types/models.js';
import { computeBookUsageSummary } from '../rotations/usage-insights.js';
import { generateRotationSelection } from '../rotations/rotation-engine.js';
import {
  buildBookEmbeddingText,
  cosineSimilarity,
  embedTextsLocal,
} from '../tagging/vector-store.js';
import { extractSeriesNameFromTitle } from '../catalog/normalizer.js';
import {
  catalogBookRecordToCandidate,
  searchCatalogRecords,
} from '../catalog/catalog-loader.js';
import { queryLibrarianCompanionWithLlm } from '../llm/llm-client.js';

const STAGE_ORDER = [
  'board-toddler',
  'picture-book',
  'early-reader',
  'chapter-book',
  'middle-grade',
  'teen-ya',
  'adult',
];

const MOOD_KEYWORDS = {
  cozy: ['bedtime', 'calm', 'gentle', 'sleep', 'night', 'moon', 'cozy', 'comfort', 'warm', 'family', 'quiet'],
  adventurous: ['adventure', 'quest', 'journey', 'explore', 'space', 'ocean', 'forest', 'dinosaur', 'mystery', 'brave'],
  curious: ['science', 'stem', 'nature', 'animals', 'space', 'counting', 'alphabet', 'shapes', 'discovery', 'how', 'why'],
  funny: ['funny', 'silly', 'humor', 'laugh', 'trick', 'monster', 'mischief', 'playful'],
  calm: ['mindfulness', 'calm', 'quiet', 'zen', 'gentle', 'seasons', 'nature', 'kindness', 'empathy'],
  sensory: ['lift-the-flap', 'touch-and-feel', 'slide-and-see', 'sound-music-book', 'pop-up', 'search-and-find', 'board-book'],
};

/**
 * @param {string} profileId
 * @returns {import('../../types/models.js').LibrarianProfileMemory}
 */
export function createEmptyLibrarianMemory(profileId) {
  return {
    profileId: profileId || 'default',
    memoryEnabled: true,
    likedBookIds: [],
    dislikedBookIds: [],
    acceptedBookIds: [],
    rejectedBookIds: [],
    exploredTopics: [],
    preferredAuthors: [],
    preferredGenres: [],
    preferredTones: [],
    avoidedTopics: [],
    resonatingSuggestionStyles: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Deterministic hash helper for daily/weekly Bunko seeding.
 * @param {string} str
 * @returns {number}
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Formats a clean tag label (`'lift-the-flap'` -> `'Lift the flap'`).
 * @param {string} tag
 * @returns {string}
 */
function humanizeTag(tag) {
  const clean = String(tag || '').trim().replace(/[-_]+/g, ' ');
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Formats an explicit human-readable resting duration label for Forgotten Shelf picks.
 * @param {ReturnType<typeof computeBookUsageSummary> | null | undefined} usage
 * @returns {string}
 */
export function formatRestingDurationLabel(usage) {
  if (!usage || usage.neverRotated) {
    return 'Never rotated';
  }
  const days = usage.daysSinceLastRotated;
  if (typeof days !== 'number' || !Number.isFinite(days)) {
    return 'Never rotated';
  }
  if (days <= 0) return 'Rotated today';
  if (days === 1) return 'Resting 1d';
  if (days < 45) return `Resting ${days}d`;
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30));
    return `Resting ${months}mo (${days}d)`;
  }
  const years = Math.max(1, Math.round(days / 365));
  return `Resting ${years}y (${days}d)`;
}

/**
 * Converts a local Book record into a `LibrarianBookPick` card.
 * @param {import('../../types/models.js').Book} book
 * @param {string} whyText
 * @param {import('../../types/models.js').LibrarianProfileMemory | null} [memory]
 * @param {{ restingLabel?: string }} [extra]
 * @returns {import('../../types/models.js').LibrarianBookPick}
 */
export function bookToLibrarianPick(book, whyText, memory = null, extra = {}) {
  const status = normalizeCollectionStatus(book.collectionStatus);
  const matchSource =
    status === 'wishlist'
      ? 'wishlist'
      : status === 'interested'
        ? 'interested'
        : status === 'library'
          ? 'library'
          : 'owned';

  const feedback = memory?.likedBookIds?.includes(book.id)
    ? 'liked'
    : memory?.dislikedBookIds?.includes(book.id)
      ? 'disliked'
      : null;

  const seriesLabel = getBookSeriesName(book);
  return {
    key: `book:${book.id}`,
    bookId: book.id,
    title: book.title,
    authors: Array.isArray(book.authors) && book.authors.length > 0 ? book.authors : ['Unknown Author'],
    ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
    ...(book.spineColor ? { spineColor: book.spineColor } : {}),
    format: book.format,
    readingStage: book.readingStage,
    ...(typeof book.ageMin === 'number' ? { ageMin: book.ageMin } : {}),
    ...(typeof book.ageMax === 'number' ? { ageMax: book.ageMax } : {}),
    ...(typeof book.pageCount === 'number' ? { pageCount: book.pageCount } : {}),
    ...(typeof book.publishedYear === 'number' ? { publishedYear: book.publishedYear } : {}),
    tags: getBookTagSlugs(book).slice(0, 6),
    ...(seriesLabel ? { seriesName: seriesLabel } : {}),
    ...(extra?.restingLabel ? { restingLabel: extra.restingLabel } : {}),
    matchSource,
    whyText: whyText || 'Matched from your home collection.',
    ...(feedback ? { feedback } : {}),
  };
}

/**
 * Converts an external catalog candidate into a `LibrarianBookPick` card.
 * @param {Record<string, any>} candidate
 * @param {string} whyText
 * @param {string} [idxKey]
 * @returns {import('../../types/models.js').LibrarianBookPick}
 */
export function candidateToLibrarianPick(candidate, whyText, idxKey = '') {
  return {
    key: `ext:${candidate.candidateKey || candidate.isbn13 || candidate.title || idxKey}`,
    title: String(candidate.title || 'Untitled').trim(),
    authors:
      Array.isArray(candidate.authors) && candidate.authors.length > 0
        ? candidate.authors
        : ['Unknown Author'],
    ...(candidate.coverUrl ? { coverUrl: candidate.coverUrl } : {}),
    ...(candidate.spineColor ? { spineColor: candidate.spineColor } : {}),
    format: candidate.format || 'hardcover',
    readingStage: candidate.readingStage || 'picture-book',
    ...(typeof candidate.ageMin === 'number' ? { ageMin: candidate.ageMin } : {}),
    ...(typeof candidate.ageMax === 'number' ? { ageMax: candidate.ageMax } : {}),
    ...(typeof candidate.pageCount === 'number' ? { pageCount: candidate.pageCount } : {}),
    ...(typeof candidate.publishedYear === 'number' ? { publishedYear: candidate.publishedYear } : {}),
    tags: getBookTagSlugs(candidate).slice(0, 6),
    ...(getBookSeriesName(candidate) ? { seriesName: getBookSeriesName(candidate) } : {}),
    matchSource: 'external',
    whyText: whyText || 'Recommended beyond your current shelves.',
    candidate,
  };
}

/**
 * Builds a strictly PII-free summary context for optional external LLM calls.
 * Never includes child `name`, `birthDate`, personal `bookNotes`, voice `recordings`, or `householdName`.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profile: import('../../types/models.js').ChildProfile | null,
 *   memory: import('../../types/models.js').LibrarianProfileMemory | null
 * }} params
 */
export function buildSanitizedLibrarianContext({ books = [], rotations = [], profile, memory }) {
  const effectiveAge = profile ? getEffectiveProfileAge(profile) : 4;
  const activeRot = profile
    ? rotations.find((r) => r.profileId === profile.id && r.status === 'active') || null
    : null;

  const ownedOrLoanBooks = books.filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st === 'owned' || st === 'library';
  });

  const wishlistBooks = books.filter(
    (b) => normalizeCollectionStatus(b.collectionStatus) === 'wishlist'
  );

  const libraryDigest = ownedOrLoanBooks.slice(0, 45).map((b) => ({
    id: b.id,
    title: b.title,
    authors: (b.authors || []).slice(0, 2),
    format: b.format,
    readingStage: b.readingStage,
    tags: getBookTagSlugs(b).slice(0, 5),
    loved: isBookLovedForProfile(b, profile?.id),
    seriesName: getBookSeriesName(b) || extractSeriesNameFromTitle(b.title) || undefined,
    onActiveShelf: Boolean(activeRot && activeRot.bookIds.includes(b.id)),
  }));

  const wishlistDigest = wishlistBooks.slice(0, 12).map((b) => ({
    title: b.title,
    authors: (b.authors || []).slice(0, 2),
    tags: getBookTagSlugs(b).slice(0, 4),
  }));

  return {
    reader: {
      ageYears: effectiveAge,
      readingStage: profile?.readingStage || 'picture-book',
      favoriteTopics: (profile?.favoriteTopics || []).slice(0, 8),
      defaultRotationSize: profile?.defaultRotationSize || 5,
    },
    learnedMemory: memory && memory.memoryEnabled !== false
      ? {
          preferredAuthors: (memory.preferredAuthors || []).slice(0, 8),
          preferredGenres: (memory.preferredGenres || []).slice(0, 10),
          preferredTones: (memory.preferredTones || []).slice(0, 6),
          avoidedTopics: (memory.avoidedTopics || []).slice(0, 8),
          resonatingSuggestionStyles: (memory.resonatingSuggestionStyles || []).slice(0, 5),
          likedCount: (memory.likedBookIds || []).length,
          dislikedCount: (memory.dislikedBookIds || []).length,
        }
      : { memoryEnabled: false, avoidedTopics: [] },
    summaryStats: {
      totalOwned: ownedOrLoanBooks.length,
      wishlistCount: wishlistBooks.length,
      readCount: profile?.readHistoryBookIds?.length || 0,
    },
    libraryDigest,
    wishlistDigest,
  };
}

/**
 * Grounds all library composition, unread, forgotten, pattern, gap, and series stats
 * strictly in `state.books` and `state.rotations`.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profile: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   staleBookDays?: number,
 *   referenceDate?: Date | string | number
 * }} params
 */
export function analyzeLibraryForProfile({
  books = [],
  rotations = [],
  profile,
  memory = null,
  staleBookDays = 10,
  referenceDate = new Date(),
}) {
  const activeRotation = profile
    ? rotations.find((r) => r.profileId === profile.id && r.status === 'active') || null
    : null;

  const ownedBooks = books.filter((b) => {
    const status = normalizeCollectionStatus(b.collectionStatus);
    return status === 'owned' || status === 'library';
  });
  const wishlistBooks = books.filter(
    (b) => normalizeCollectionStatus(b.collectionStatus) === 'wishlist'
  );
  const discoveryBooks = books.filter(
    (b) => normalizeCollectionStatus(b.collectionStatus) === 'interested'
  );

  const usageByBookId = new Map();
  for (const book of ownedBooks) {
    usageByBookId.set(
      book.id,
      computeBookUsageSummary(book, {
        profiles: profile ? [profile] : [],
        rotations,
        activeProfile: profile,
        activeRotation,
        staleBookDays,
        referenceDate,
      })
    );
  }

  const unreadBooks = ownedBooks.filter((b) => !usageByBookId.get(b.id)?.isReadByActiveProfile);

  // Forgotten shelf: owned rotatable books NOT on active shelf, ordered by longest resting time / never rotated
  const forgottenEntries = ownedBooks
    .filter((b) => {
      if (!isBookRotatable(b)) return false;
      const u = usageByBookId.get(b.id);
      if (!u || u.isCurrentlyOnActiveShelf) return false;
      return u.neverRotated || u.isLongUnseen || (u.daysSinceLastRotated !== null && u.daysSinceLastRotated >= 14);
    })
    .map((b) => ({ book: b, usage: usageByBookId.get(b.id) }))
    .sort((a, b) => {
      const aDays = a.usage.daysSinceLastRotated ?? 9999;
      const bDays = b.usage.daysSinceLastRotated ?? 9999;
      if (a.usage.neverRotated !== b.usage.neverRotated) {
        return a.usage.neverRotated ? -1 : 1;
      }
      return bDays - aDays;
    });

  // Fallback forgotten list if library is small/young: off-shelf rotatable books not on active shelf
  const forgottenBooks =
    forgottenEntries.length > 0
      ? forgottenEntries.map((e) => e.book)
      : ownedBooks.filter((b) => isBookRotatable(b) && !usageByBookId.get(b.id)?.isCurrentlyOnActiveShelf);

  // Composition counts
  /** @type {Record<string, number>} */
  const formatCounts = {};
  /** @type {Record<string, number>} */
  const stageCounts = {};
  /** @type {Record<string, number>} */
  const languageCounts = {};
  /** @type {Map<string, number>} */
  const themeCounts = new Map();
  /** @type {Map<string, number>} */
  const authorCounts = new Map();
  /** @type {Map<string, { seriesName: string, ownedTitles: string[], books: import('../../types/models.js').Book[] }>} */
  const seriesMap = new Map();

  for (const book of ownedBooks) {
    const fmtLabel = formatBookBinding(book.format);
    if (fmtLabel) {
      formatCounts[fmtLabel] = (formatCounts[fmtLabel] || 0) + 1;
    }

    const stLabel = formatReadingStage(book.readingStage);
    if (stLabel) {
      stageCounts[stLabel] = (stageCounts[stLabel] || 0) + 1;
    }

    const lang = (book.language || '').trim();
    if (lang) {
      for (const l of lang.split(',').map((s) => s.trim()).filter(Boolean)) {
        const displayLang = l.charAt(0).toUpperCase() + l.slice(1);
        languageCounts[displayLang] = (languageCounts[displayLang] || 0) + 1;
      }
    }

    for (const tag of getBookTagSlugs(book)) {
      themeCounts.set(tag, (themeCounts.get(tag) || 0) + 1);
    }

    for (const author of book.authors || []) {
      const clean = String(author || '').trim();
      if (clean && clean.toLowerCase() !== 'unknown author') {
        authorCounts.set(clean, (authorCounts.get(clean) || 0) + 1);
      }
    }

    const sName = String(getBookSeriesName(book) || extractSeriesNameFromTitle(book.title) || '').trim();
    if (sName) {
      const key = sName.toLowerCase();
      const existing = seriesMap.get(key) || { seriesName: sName, ownedTitles: [], books: [] };
      existing.ownedTitles.push(book.title);
      existing.books.push(book);
      seriesMap.set(key, existing);
    }
  }

  const topThemes = Array.from(themeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }));

  const topAuthors = Array.from(authorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([author, count]) => ({ author, count }));

  const formatBreakdown = Object.entries(formatCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([label, count]) => ({ label, count }));

  const stageBreakdown = Object.entries(stageCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([label, count]) => ({ label, count }));

  // Patterns in favorite/high-rated books
  const favoriteBooks = ownedBooks.filter((b) => {
    const rating = profile ? getBookUserRating(b, profile.id) : 0;
    return isBookLovedForProfile(b, profile?.id) || rating >= 4 || memory?.likedBookIds?.includes(b.id);
  });

  /** @type {Map<string, number>} */
  const favThemeCounts = new Map();
  /** @type {Map<string, number>} */
  const favAuthorCounts = new Map();
  for (const fb of favoriteBooks) {
    for (const t of getBookTagSlugs(fb)) {
      favThemeCounts.set(t, (favThemeCounts.get(t) || 0) + 1);
    }
    for (const a of fb.authors || []) {
      if (a && a !== 'Unknown Author') {
        favAuthorCounts.set(a, (favAuthorCounts.get(a) || 0) + 1);
      }
    }
  }

  /** @type {string[]} */
  const patterns = [];
  if (topThemes.length > 0) {
    const leadThemes = topThemes.slice(0, 3).map((t) => humanizeTag(t.tag)).join(', ');
    patterns.push(`Your shelves lean warmly toward ${leadThemes}.`);
  }
  if (favoriteBooks.length > 0) {
    const topFavThemes = Array.from(favThemeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([t]) => humanizeTag(t));
    if (topFavThemes.length > 0) {
      patterns.push(`Loved & 4–5★ favorites cluster around ${topFavThemes.join(' & ')}.`);
    }
    const topFavAuthor = Array.from(favAuthorCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topFavAuthor && topFavAuthor[1] >= 1) {
      patterns.push(`${topFavAuthor[0]} is a recurring favorite voice on your shelf.`);
    }
  }
  if (unreadBooks.length > 0 && ownedBooks.length > 0) {
    const pctUnread = Math.round((unreadBooks.length / ownedBooks.length) * 100);
    patterns.push(`${unreadBooks.length} of ${ownedBooks.length} owned books (${pctUnread}%) are still waiting for a first read.`);
  }

  // Gaps analysis
  /** @type {string[]} */
  const gaps = [];
  const allOwnedTags = new Set(themeCounts.keys());
  const interactiveTags = ['lift-the-flap', 'touch-and-feel', 'slide-and-see', 'sound-music-book', 'pop-up', 'search-and-find'];
  const presentInteractive = interactiveTags.filter((t) => allOwnedTags.has(t));
  if (ownedBooks.length > 0 && presentInteractive.length === 0) {
    gaps.push('No tactile or interactive formats yet (e.g. lift-the-flap, touch & feel, or search & find).');
  }
  const desiredFoundationalThemes = [
    { key: 'feelings-emotions', label: 'Feelings & emotional literacy (SEL)' },
    { key: 'science-stem', label: 'Everyday STEM & curiosity' },
    { key: 'bedtime', label: 'Calm bedtime wind-down stories' },
    { key: 'nature', label: 'Nature & seasonal awareness' },
    { key: 'kindness', label: 'Kindness & empathy' },
  ];
  for (const theme of desiredFoundationalThemes) {
    if (!allOwnedTags.has(theme.key) && gaps.length < 4) {
      gaps.push(`Light on ${theme.label.toLowerCase()}.`);
    }
  }
  if (profile) {
    const idx = STAGE_ORDER.indexOf(profile.readingStage);
    const nextStage = idx >= 0 && idx + 1 < STAGE_ORDER.length ? STAGE_ORDER[idx + 1] : null;
    if (nextStage) {
      const nextCount = ownedBooks.filter((b) => b.readingStage === nextStage).length;
      if (nextCount === 0 && ownedBooks.length >= 3) {
        gaps.push(`No "${formatReadingStage(/** @type {any} */ (nextStage))}" bridge books yet for the next stage.`);
      }
    }
  }

  return {
    ownedBooks,
    unreadBooks,
    forgottenBooks,
    forgottenEntries,
    wishlistBooks,
    discoveryBooks,
    usageByBookId,
    formatBreakdown,
    stageBreakdown,
    languageCounts,
    topThemes,
    topAuthors,
    favoriteBooks,
    patterns,
    gaps,
    seriesList: Array.from(seriesMap.values()).sort((a, b) => b.books.length - a.books.length),
  };
}

/**
 * Computes Bunko's daily/weekly seeded top picks from the household library.
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profile: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   referenceDate?: Date | string | number,
 *   limit?: number
 * }} params
 * @returns {import('../../types/models.js').LibrarianBookPick[]}
 */
/**
 * Computes Bunko's daily seeded top picks from the household library, rotating candidates
 * meaningfully across calendar days (and optional refresh `salt`) so daily picks stay fresh.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profile: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   referenceDate?: Date | string | number,
 *   salt?: string | number,
 *   limit?: number
 * }} params
 * @returns {import('../../types/models.js').LibrarianBookPick[]}
 */
export function computeBunkoDiscoveries({
  books = [],
  rotations = [],
  profile = null,
  memory = null,
  referenceDate = new Date(),
  salt = '',
  limit = 4,
}) {
  const analysis = analyzeLibraryForProfile({ books, rotations, profile, memory, referenceDate });
  if (analysis.ownedBooks.length === 0) return [];

  const dateObj = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const toLocalDayKey = (/** @type {Date} */ d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayKey = toLocalDayKey(dateObj);
  const prevDateObj = new Date(dateObj.getTime() - 24 * 60 * 60 * 1000);
  const prevDayKey = toLocalDayKey(prevDateObj);

  const dislikedSet = new Set([...(memory?.dislikedBookIds || []), ...(memory?.rejectedBookIds || [])]);
  const likedSet = new Set(memory?.likedBookIds || []);
  const prefAuthors = new Set((memory?.preferredAuthors || []).map((a) => a.toLowerCase()));
  const prefGenres = new Set((memory?.preferredGenres || []).map((g) => g.toLowerCase()));
  const avoided = new Set((memory?.avoidedTopics || []).map((t) => t.toLowerCase()));
  const favTopics = new Set((profile?.favoriteTopics || []).map((t) => t.toLowerCase()));
  const readerAge = profile ? getEffectiveProfileAge(profile) : 4;
  const saltStr = String(salt || '').trim();

  const scoreBookForDay = (/** @type {import('../../types/models.js').Book} */ book, /** @type {string} */ targetDayKey, /** @type {string} */ targetSalt) => {
    const usage = analysis.usageByBookId.get(book.id);
    let fitScore = 0;
    const reasons = [];

    if (profile && book.readingStage === profile.readingStage) {
      fitScore += 10;
      reasons.push(`fits ${formatReadingStage(book.readingStage)}`);
    }
    if (typeof book.ageMin === 'number' && typeof book.ageMax === 'number') {
      if (readerAge >= book.ageMin && readerAge <= book.ageMax) {
        fitScore += 7;
      }
    }
    if (usage && !usage.isReadByActiveProfile) {
      fitScore += 8;
      reasons.push('still unread together');
    }
    if (usage && (usage.neverRotated || usage.isLongUnseen)) {
      fitScore += 7;
      reasons.push(
        usage.neverRotated
          ? 'never placed on a shelf yet'
          : `resting off-shelf ${usage.daysSinceLastRotated}d`
      );
    }
    const bookTags = getBookTagSlugs(book);
    const matchedTopics = bookTags.filter(
      (t) => favTopics.has(t) || prefGenres.has(t)
    );
    if (matchedTopics.length > 0) {
      fitScore += Math.min(12, matchedTopics.length * 5);
      reasons.push(`connects to ${humanizeTag(matchedTopics[0])}`);
    }
    if ((book.authors || []).some((a) => prefAuthors.has(a.toLowerCase()))) {
      fitScore += 6;
      reasons.push(`by ${book.authors[0]}`);
    }
    if (isBookLovedForProfile(book, profile?.id) || likedSet.has(book.id)) {
      fitScore += 4;
      reasons.push('already a warm favorite');
    }
    if (bookTags.some((t) => avoided.has(t))) {
      fitScore -= 30;
    }

    // Substantial daily rotation weight (0..26) so picks meaningfully change across days
    const dailyJitter =
      (hashString(`${targetDayKey}:${targetSalt}:${profile?.id || 'all'}:${book.id}`) % 1000) / 1000 * 26;
    const why =
      reasons.length > 0
        ? `Chosen because it ${reasons.slice(0, 2).join(' and ')}.`
        : 'A quiet gem ready for today’s reading corner.';

    return { book, fitScore, total: fitScore + dailyJitter, why };
  };

  const eligiblePool = analysis.ownedBooks.filter((b) => !dislikedSet.has(b.id));
  const activePool = eligiblePool.length >= limit ? eligiblePool : analysis.ownedBooks;

  // Identify yesterday's top picks so today rotates away when enough candidates exist
  const yesterdayPickIds = new Set();
  if (!saltStr && activePool.length > limit + 1) {
    const yesterdayTop = activePool
      .map((b) => scoreBookForDay(b, prevDayKey, ''))
      .sort((a, b) => b.total - a.total)
      .slice(0, limit);
    for (const item of yesterdayTop) {
      yesterdayPickIds.add(item.book.id);
    }
  }

  const scored = activePool
    .map((b) => {
      const res = scoreBookForDay(b, dayKey, saltStr);
      const antiRepeatPenalty = yesterdayPickIds.has(b.id) ? 18 : 0;
      return { ...res, finalScore: res.total - antiRepeatPenalty };
    })
    .sort((a, b) => b.finalScore - a.finalScore);

  // Pick with author diversity where possible
  const picked = [];
  const usedAuthors = new Set();
  for (const item of scored) {
    if (picked.length >= limit) break;
    const auth = (item.book.authors?.[0] || '').toLowerCase();
    if (auth && usedAuthors.has(auth) && scored.length > limit + 2) continue;
    picked.push(item);
    if (auth) usedAuthors.add(auth);
  }
  for (const item of scored) {
    if (picked.length >= limit) break;
    if (!picked.some((p) => p.book.id === item.book.id)) {
      picked.push(item);
    }
  }

  return picked.map(({ book, why }) => bookToLibrarianPick(book, why, memory));
}

/**
 * Returns a canonical sorted pair key for deduplicating Unexpected Pairings across turns.
 * @param {string} idA
 * @param {string} idB
 */
function getCanonicalPairKey(idA, idB) {
  return [String(idA || ''), String(idB || '')].sort().join('::');
}

/**
 * Builds an "Unexpected Pairing" — 2 contrasting owned books joined by a thoughtful shared thread.
 * Supports `excludePairKeys` and `turnSeed` so consecutive pairings never get stuck on one pair.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   excludePairKeys?: string[],
 *   turnSeed?: string
 * }} params
 */
export function buildUnexpectedPairing({
  books = [],
  profile = null,
  memory = null,
  excludePairKeys = [],
  turnSeed = '',
}) {
  const owned = books.filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st === 'owned' || st === 'library';
  });
  if (owned.length < 2) return null;

  const dislikedSet = new Set([...(memory?.dislikedBookIds || []), ...(memory?.rejectedBookIds || [])]);
  const pool = owned.filter((b) => !dislikedSet.has(b.id));
  const candidates = pool.length >= 2 ? pool : owned;
  const vectors = embedTextsLocal(candidates.map((b) => buildBookEmbeddingText(b)));
  const excludedSet = new Set(Array.isArray(excludePairKeys) ? excludePairKeys : []);
  const seedStr = String(turnSeed || excludedSet.size || '');

  /** @type {Array<{ a: import('../../types/models.js').Book, b: import('../../types/models.js').Book, sharedTags: string[], pairKey: string, bridgeScore: number }>} */
  const allPairs = [];

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      const sameAuthor =
        a.authors?.[0] &&
        b.authors?.[0] &&
        a.authors[0].toLowerCase() === b.authors[0].toLowerCase();
      if (sameAuthor && candidates.length > 3) continue;

      const slugsA = getBookTagSlugs(a);
      const slugsB = getBookTagSlugs(b);
      const tagsA = new Set(slugsA);
      const tagsB = new Set(slugsB);
      const sharedTags = [...tagsA].filter((t) => tagsB.has(t));
      const diffFormat = a.format !== b.format ? 1 : 0;
      const diffStage = a.readingStage !== b.readingStage ? 1 : 0;
      const diffPrimaryTag = (slugsA[0] || '') !== (slugsB[0] || '') ? 1 : 0;

      const sim = cosineSimilarity(vectors[i], vectors[j]);
      const pairKey = getCanonicalPairKey(a.id, b.id);
      const turnJitter = seedStr ? ((hashString(`${seedStr}:${pairKey}`) % 100) / 100) * 1.4 : 0;
      // Sweet spot: contrasting packaging/genres yet meaningful semantic/thematic bridge
      const bridgeScore =
        diffFormat * 3 +
        diffStage * 2 +
        diffPrimaryTag * 2.5 +
        (sharedTags.length === 1 ? 4 : sharedTags.length > 1 ? 2 : 0) +
        (sim > 0.12 && sim < 0.72 ? sim * 6 : 0) +
        turnJitter;

      allPairs.push({ a, b, sharedTags, pairKey, bridgeScore });
    }
  }

  allPairs.sort((x, y) => y.bridgeScore - x.bridgeScore);
  const unseenPairs = allPairs.filter((p) => !excludedSet.has(p.pairKey));
  const shortlist = unseenPairs.length > 0 ? unseenPairs.slice(0, Math.min(4, unseenPairs.length)) : allPairs.slice(0, 4);
  const chosenIdx = seedStr && shortlist.length > 1 ? hashString(seedStr) % shortlist.length : 0;
  const bestPair = shortlist[chosenIdx] || {
    a: candidates[0],
    b: candidates[1],
    sharedTags: [],
    pairKey: getCanonicalPairKey(candidates[0].id, candidates[1].id),
    bridgeScore: 0,
  };

  const { a, b, sharedTags, pairKey } = bestPair;
  const bindingA = formatBookBinding(a.format);
  const bindingB = formatBookBinding(b.format);
  const sharedThread =
    sharedTags.length > 0
      ? `Shared thread: ${humanizeTag(sharedTags[0])}`
      : bindingA && bindingB
        ? `Contrasting ${bindingA} + ${bindingB} pairing`
        : 'Unexpected two-book pairing';

  const labelA = bindingA ? `"${a.title}" (${bindingA})` : `"${a.title}"`;
  const labelB = bindingB ? `"${b.title}" (${bindingB})` : `"${b.title}"`;
  const explanation =
    sharedTags.length > 0
      ? `Even though ${labelA} and ${labelB} feel very different on the cover, both gently explore ${humanizeTag(sharedTags[0]).toLowerCase()} from fresh angles.`
      : `Pair "${a.title}" and "${b.title}" side by side tonight—one brings ${humanizeTag(getBookTagSlugs(a)[0] || a.readingStage || 'curious')} energy while the other balances it with ${humanizeTag(getBookTagSlugs(b)[0] || b.readingStage || 'reflective')}.`;

  return {
    title: 'Unexpected Pairing',
    sharedThread,
    explanation,
    pairKey,
    books: [
      bookToLibrarianPick(a, bindingA ? `Half 1 · ${bindingA} perspective` : 'Half 1 · Fresh perspective', memory),
      bookToLibrarianPick(b, bindingB ? `Half 2 · ${bindingB} contrast` : 'Half 2 · Fresh contrast', memory),
    ],
  };
}

/**
 * Builds "The Forgotten Shelf" — owned rotatable books resting longest off-shelf or never rotated.
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   staleBookDays?: number,
 *   limit?: number
 * }} params
 */
export function buildForgottenShelf({
  books = [],
  rotations = [],
  profile = null,
  memory = null,
  staleBookDays = 10,
  limit = 6,
}) {
  const analysis = analyzeLibraryForProfile({ books, rotations, profile, memory, staleBookDays });
  return analysis.forgottenBooks.slice(0, limit).map((book) => {
    const usage = analysis.usageByBookId.get(book.id);
    const restingLabel = formatRestingDurationLabel(usage);
    let why = 'Waiting quietly in your home collection.';
    if (usage?.neverRotated) {
      why = 'Never rotated onto an active shelf yet.';
    } else if (typeof usage?.daysSinceLastRotated === 'number') {
      why = `Last rotated ${usage.daysSinceLastRotated} ${usage.daysSinceLastRotated === 1 ? 'day' : 'days'} ago — resting off-shelf.`;
    } else if (!usage?.isReadByActiveProfile) {
      why = 'Owned and still unread together.';
    }
    return bookToLibrarianPick(book, why, memory, { restingLabel });
  });
}

/**
 * Builds a 3–4 step Reading Path around a topic, mood, or developmental journey.
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   topicOrGoal?: string,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null
 * }} params
 */
export function buildReadingPath({ books = [], profile = null, topicOrGoal = '', memory = null }) {
  const owned = books.filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st === 'owned' || st === 'library';
  });
  if (owned.length === 0) return null;

  const queryLower = String(topicOrGoal || '').trim().toLowerCase();
  const queryVec = queryLower ? embedTextsLocal([queryLower])[0] : null;
  const bookVecs = queryVec ? embedTextsLocal(owned.map((b) => buildBookEmbeddingText(b))) : [];

  const ranked = owned
    .map((book, idx) => {
      let score = 0;
      const haystack = `${book.title} ${getBookTagSlugs(book).join(' ')} ${getBookSynopsis(book)} ${book.authors.join(' ')}`.toLowerCase();
      if (queryLower && haystack.includes(queryLower)) score += 16;
      if (queryVec) score += cosineSimilarity(queryVec, bookVecs[idx]) * 18;
      if (profile && book.readingStage === profile.readingStage) score += 6;
      if (isBookLovedForProfile(book, profile?.id)) score += 4;
      const stageIdx = book.readingStage ? STAGE_ORDER.indexOf(book.readingStage) : -1;
      return { book, score, stageIdx: stageIdx >= 0 ? stageIdx : 1 };
    })
    .sort((a, b) => b.score - a.score);

  const picked = [];
  const usedAuthors = new Set();
  for (const entry of ranked) {
    if (picked.length >= 4) break;
    const auth = (entry.book.authors?.[0] || '').toLowerCase();
    if (picked.length < 3 && auth && usedAuthors.has(auth) && ranked.length > 4) continue;
    picked.push(entry);
    if (auth) usedAuthors.add(auth);
  }

  // Order gently from shorter/simpler stage to deeper/longer read
  picked.sort((a, b) => {
    if (a.stageIdx !== b.stageIdx) return a.stageIdx - b.stageIdx;
    return (a.book.pageCount || 32) - (b.book.pageCount || 32);
  });

  const stepLabels = ['Warm Opener', 'Deepen the Thread', 'Curious Stretch', 'Quiet Closer'];
  const steps = picked.map((entry, idx) => {
    const label = stepLabels[idx] || `Step ${idx + 1}`;
    const fmtLower = formatBookBinding(entry.book.format).toLowerCase();
    const why =
      idx === 0
        ? fmtLower
          ? `Accessible ${fmtLower} entry point into this theme.`
          : 'Accessible entry point into this theme.'
        : idx === picked.length - 1
          ? `A richer closing read to linger on together.`
          : `Expands the conversation with ${humanizeTag(getBookTagSlugs(entry.book)[0] || entry.book.readingStage || 'curiosity').toLowerCase()}.`;
    return {
      stepNumber: idx + 1,
      label,
      book: bookToLibrarianPick(entry.book, why, memory),
      why,
    };
  });

  const cleanTopic = topicOrGoal.trim();
  return {
    title: cleanTopic ? `Reading Path: ${humanizeTag(cleanTopic)}` : 'Gentle Reading Path',
    summary: cleanTopic
      ? `A ${steps.length}-book progression through "${cleanTopic}", paced from warm invitation to deeper curiosity.`
      : `A ${steps.length}-step arc moving smoothly across formats and reading depth.`,
    steps,
  };
}

/**
 * Compares two books side-by-side for a given reader profile.
 * @param {{
 *   bookA: import('../../types/models.js').Book,
 *   bookB: import('../../types/models.js').Book,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null
 * }} params
 */
export function compareTwoBooks({ bookA, bookB, profile = null, memory = null }) {
  const readSet = new Set(profile?.readHistoryBookIds || []);
  const ageA = formatBookAgeLabel(bookA.ageMin, bookA.ageMax, { emptyLabel: 'Flexible' });
  const ageB = formatBookAgeLabel(bookB.ageMin, bookB.ageMax, { emptyLabel: 'Flexible' });

  const dimensions = [
    { label: 'Age Range', valueA: ageA, valueB: ageB },
    {
      label: 'Reading Stage',
      valueA: formatReadingStage(bookA.readingStage) || 'Not listed',
      valueB: formatReadingStage(bookB.readingStage) || 'Not listed',
    },
    {
      label: 'Format',
      valueA: formatBookBinding(bookA.format) || 'Not listed',
      valueB: formatBookBinding(bookB.format) || 'Not listed',
    },
    {
      label: 'Length',
      valueA: bookA.pageCount ? `${bookA.pageCount} pages` : 'Not listed',
      valueB: bookB.pageCount ? `${bookB.pageCount} pages` : 'Not listed',
    },
    {
      label: 'Key Themes',
      valueA: getBookTagSlugs(bookA).slice(0, 3).map(humanizeTag).join(', ') || 'General',
      valueB: getBookTagSlugs(bookB).slice(0, 3).map(humanizeTag).join(', ') || 'General',
    },
    {
      label: 'Read Status',
      valueA: readSet.has(bookA.id) ? 'Read' : 'Unread',
      valueB: readSet.has(bookB.id) ? 'Read' : 'Unread',
    },
  ];

  let verdict = `Both bring distinct strengths to your shelf.`;
  if (profile) {
    const aStageMatch = bookA.readingStage === profile.readingStage;
    const bStageMatch = bookB.readingStage === profile.readingStage;
    if (aStageMatch && !bStageMatch) {
      verdict = `"${bookA.title}" aligns most directly with your current ${formatReadingStage(profile.readingStage)} stage, while "${bookB.title}" makes a great stretch or wind-down companion.`;
    } else if (!aStageMatch && bStageMatch) {
      verdict = `"${bookB.title}" aligns most directly with your current ${formatReadingStage(profile.readingStage)} stage, while "${bookA.title}" offers a contrasting change of pace.`;
    } else if (!readSet.has(bookA.id) && readSet.has(bookB.id)) {
      verdict = `Pick "${bookA.title}" for something fresh and unread tonight, or revisit "${bookB.title}" as a comforting familiar read.`;
    } else if (readSet.has(bookA.id) && !readSet.has(bookB.id)) {
      verdict = `Pick "${bookB.title}" for something fresh and unread tonight, or revisit "${bookA.title}" as a comforting familiar read.`;
    }
  }

  return {
    bookA: bookToLibrarianPick(bookA, 'First book in comparison', memory),
    bookB: bookToLibrarianPick(bookB, 'Second book in comparison', memory),
    dimensions,
    verdict,
  };
}

/**
 * Matches local books against a free-text query or mood using keyword + semantic TF-IDF similarity.
 * @param {string} query
 * @param {import('../../types/models.js').Book[]} books
 * @param {import('../../types/models.js').ChildProfile | null} profile
 * @param {import('../../types/models.js').LibrarianProfileMemory | null} memory
 * @param {{ statusFilter?: 'all' | 'owned' | 'unread', limit?: number }} [opts]
 */
function searchBooksLocally(query, books, profile, memory, opts = {}) {
  const { statusFilter = 'all', limit = 6 } = opts;
  const cleanQ = String(query || '').trim().toLowerCase();
  const readSet = new Set(profile?.readHistoryBookIds || []);
  const avoided = new Set((memory?.avoidedTopics || []).map((t) => t.toLowerCase()));
  const dislikedIds = new Set([...(memory?.dislikedBookIds || []), ...(memory?.rejectedBookIds || [])]);

  const pool = books.filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    if (statusFilter === 'owned' && st !== 'owned' && st !== 'library') return false;
    if (statusFilter === 'unread' && ((st !== 'owned' && st !== 'library') || readSet.has(b.id))) return false;
    return true;
  });

  if (pool.length === 0) return [];

  const tokens = cleanQ
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['book', 'books', 'about', 'with', 'find', 'show', 'like', 'some', 'read', 'something'].includes(t));

  // Expand mood aliases if query matches mood words
  const expandedTerms = new Set(tokens);
  for (const [mood, kws] of Object.entries(MOOD_KEYWORDS)) {
    if (cleanQ.includes(mood)) {
      kws.forEach((k) => expandedTerms.add(k));
    }
  }

  const queryVec = cleanQ ? embedTextsLocal([cleanQ])[0] : null;
  const bookVecs = queryVec ? embedTextsLocal(pool.map((b) => buildBookEmbeddingText(b))) : [];

  const scored = pool
    .map((book, idx) => {
      let score = 0;
      const reasons = [];
      const titleLower = (book.title || '').toLowerCase();
      const authorLower = (book.authors || []).join(' ').toLowerCase();
      const tagsLower = getBookTagSlugs(book);
      const descLower = getBookSynopsis(book).toLowerCase();
      const seriesLabel = getBookSeriesName(book);
      const seriesLower = seriesLabel.toLowerCase();

      if (cleanQ && titleLower.includes(cleanQ)) {
        score += 36;
        reasons.push('title match');
      }
      if (cleanQ && authorLower.includes(cleanQ)) {
        score += 32;
        reasons.push(`by ${book.authors[0]}`);
      }
      if (cleanQ && seriesLower && seriesLower.includes(cleanQ)) {
        score += 24;
        reasons.push(`in the ${seriesLabel} series`);
      }

      let tokenHits = 0;
      for (const tok of expandedTerms) {
        if (titleLower.includes(tok)) {
          score += 12;
          tokenHits += 1;
        } else if (authorLower.includes(tok)) {
          score += 12;
          tokenHits += 1;
        } else if (tagsLower.some((t) => t.includes(tok))) {
          score += 10;
          tokenHits += 1;
        } else if (descLower.includes(tok)) {
          score += 6;
          tokenHits += 1;
        }
      }

      const sim = queryVec ? cosineSimilarity(queryVec, bookVecs[idx]) : 0;
      if (sim > 0.08) {
        score += sim * 22;
      }

      if (score > 0) {
        if (isBookLovedForProfile(book, profile?.id)) score += 3;
        if (dislikedIds.has(book.id)) score -= 18;
        if (tagsLower.some((t) => avoided.has(t))) score -= 14;
      }

      const why =
        reasons.length > 0
          ? `Found via ${reasons.join(' & ')}.`
          : tokenHits > 0
            ? `Matches your search across themes and synopsis.`
            : sim > 0.14
              ? `Semantically close to what you described.`
              : '';

      return { book, score, tokenHits, sim, why };
    })
    .filter((entry) => entry.score >= 5.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

/**
 * Classifies natural-language user queries into structured Bunko capabilities.
 * @param {string} query
 */
export function classifyLibrarianIntent(query) {
  const q = String(query || '').trim().toLowerCase();

  if (/\bcompare\b|\bversus\b|\bvs\.?\b/.test(q)) return { intent: 'compare-books', category: 'Wishlist & Collection' };
  if (/\bunexpected pairing\b|\bpair two\b|\bsurprising pair\b|\banother surprise pairing\b/.test(q)) return { intent: 'unexpected-pairing', category: 'Discover & Recommend' };
  if (/\breading path\b|\breading journey\b|\bsequence\b/.test(q)) return { intent: 'reading-path', category: 'Discover & Recommend' };
  if (/\bforgotten\b|\bneglected\b|\blong unseen\b|\bdust\b/.test(q)) return { intent: 'explore-forgotten', category: 'Explore My Library' };
  if (/\bunread\b|\bhaven'?t read\b|\bnot read\b/.test(q)) return { intent: 'explore-unread', category: 'Explore My Library' };
  if (/\bgaps?\b|\bmissing\b.*\bcollection\b|\bcomposition\b|\bbreakdown\b|\boverview\b|\bstats\b|\bpatterns?\b/.test(q)) {
    if (/\bseries\b|\bsequel\b|\binstallment\b/.test(q)) return { intent: 'wishlist-series-missing', category: 'Wishlist & Collection' };
    return { intent: 'explore-composition', category: 'Explore My Library' };
  }
  if (/\bmissing\b.*\bseries\b|\bcomplete\b.*\bseries\b|\bnext in series\b/.test(q)) return { intent: 'wishlist-series-missing', category: 'Wishlist & Collection' };
  if (/\brotation\b|\bshelf\b.*\b(plan|create|make|suggest|refresh|seasonal|monthly|balance)\b|\bcreate\b.*\brotation\b|\bbring back\b/.test(q)) {
    if (/\brefresh\b|\bupdate\b/.test(q)) return { intent: 'rotation-refresh', category: 'Rotations & Curation' };
    if (/\bseasonal\b|\bmonthly\b|\bautumn\b|\bfall\b|\bwinter\b|\bspring\b|\bsummer\b|\bchristmas\b|\bholiday\b/.test(q)) {
      return { intent: 'rotation-seasonal', category: 'Rotations & Curation' };
    }
    if (/\bbring back\b|\breturn\b|\bcomeback\b/.test(q)) return { intent: 'rotation-comeback', category: 'Rotations & Curation' };
    if (/\bbalance\b/.test(q)) return { intent: 'rotation-balance', category: 'Rotations & Curation' };
    return { intent: 'rotation-create', category: 'Rotations & Curation' };
  }
  if (/\bwishlist\b|\bbuy next\b|\bcomplement\b|\badd to my collection\b/.test(q)) {
    if (/\bfrom wishlist\b|\bexisting wishlist\b|\bbased on wishlist\b/.test(q)) {
      return { intent: 'wishlist-from-wishlist', category: 'Wishlist & Collection' };
    }
    if (/\bcomplement\b/.test(q)) return { intent: 'wishlist-complement', category: 'Wishlist & Collection' };
    return { intent: 'wishlist-ideas', category: 'Wishlist & Collection' };
  }
  if (/\btaste\b|\bpreferences?\b|\bcomfort zone\b|\bwhat do (i|we) like\b|\banaly(s|z)e\b/.test(q)) {
    if (/\bcomfort zone\b|\bsomething different\b|\bstretch\b/.test(q)) return { intent: 'discover-different', category: 'Reading Taste' };
    return { intent: 'taste-analyze', category: 'Reading Taste' };
  }
  if (/\bsimilar to\b|\blike\s+["'“]?.+["'”]?|\bsame vibe\b/.test(q)) return { intent: 'discover-similar', category: 'Discover & Recommend' };
  if (/\bhidden gems?\b|\btreasures?\b|\boverlooked\b|\bsitting quietly\b/.test(q)) return { intent: 'discover-hidden-gems', category: 'Discover & Recommend' };
  if (/\bsurprise me\b|\bpick something\b|\bbunko'?s discoveries\b/.test(q)) return { intent: 'discover-surprise', category: 'Discover & Recommend' };
  if (/\boutside\b|\bcomfort zone\b|\bsomething different\b/.test(q)) return { intent: 'discover-different', category: 'Discover & Recommend' };
  if (/\bnew authors?\b|\bnew genres?\b/.test(q)) return { intent: 'discover-new-authors', category: 'Discover & Recommend' };
  if (/\bother books by\b|\bmore by\b|\bauthor\b/.test(q)) return { intent: 'find-author', category: 'Find Books' };
  if (
    /\b(what\s+(should|can|could|to)\s+(we|i)\s+read|read\s+tonight|tonight'?s?\s+(read|book|story)|bedtime\s+tonight|read\s+right\s+now|pick\s+a\s+book\s+to\s+read|at\s+home\s+tonight)\b/.test(
      q
    )
  ) {
    return { intent: 'read-tonight', category: 'At Home Tonight' };
  }
  if (/\bmood\b|\batmosphere\b|\bcozy\b|\bbedtime\b|\badventure\b|\bfunny\b|\bquiet\b|\bcalm\b/.test(q)) {
    return { intent: 'discover-mood', category: 'Discover & Recommend' };
  }
  if (/\bexplore\b|\bbrowse\b/.test(q)) return { intent: 'explore-browse', category: 'Explore My Library' };
  if (/\bfind\b|\bsearch\b|\bwhere is\b|\babout\b/.test(q)) return { intent: 'find-search', category: 'Find Books' };

  return { intent: 'open-question', category: 'Librarian Chat' };
}

/**
 * Checks whether an LLM provider appears reachable/configured without making assumptions.
 * @param {import('../../types/models.js').AppSettings | undefined} settings
 * @param {boolean} isOnline
 * @param {{ connected?: boolean, providerLabel?: string } | null | undefined} [llmAgentStatus]
 */
function canAttemptExternalLlm(settings, isOnline, llmAgentStatus) {
  if (!isOnline) return { canCall: false, reason: 'offline' };
  if (llmAgentStatus && llmAgentStatus.connected === false) {
    return { canCall: false, reason: 'no-agent' };
  }
  if (!settings) {
    return { canCall: llmAgentStatus ? Boolean(llmAgentStatus.connected) : true, reason: llmAgentStatus?.connected === false ? 'no-agent' : 'ready' };
  }
  const provider = settings.llmProvider || 'server-gemini';
  if (provider === 'byok-gemini' || provider === 'byok-openai') {
    const ok = Boolean(settings.llmApiKey && settings.llmApiKey.trim());
    return { canCall: ok, reason: ok ? 'ready' : 'no-agent' };
  }
  if (provider === 'cloudflare-worker') {
    const ok = Boolean(settings.llmCloudflareUrl && settings.llmCloudflareUrl.trim());
    return { canCall: ok, reason: ok ? 'ready' : 'no-agent' };
  }
  return { canCall: true, reason: 'ready' }; // 'server-gemini'
}

/**
 * Generates an honest notice explaining when replies come from local shelves alone.
 * @param {{ isOnline: boolean, reason: string }} params
 * @returns {string}
 */
function buildHonestAgentNotice({ isOnline, reason }) {
  if (!isOnline) {
    return 'You are offline right now, so Bunko is answering from your local household library and saved Bunko catalog.';
  }
  if (reason === 'no-agent') {
    return 'No external AI agent is connected yet, so Bunko is using local shelf analysis rather than live Gemini reasoning. Connect Gemini in Settings > AI Companion for open-ended conversation.';
  }
  return '';
}

/**
 * Resolves external candidate picks via Curated Discovery Canon, AI agent, or catalogService safely.
 * @param {{
 *   searchQuery: string,
 *   llmPrompt: string,
 *   promptMode: 'chat' | 'discover' | 'taste' | 'wishlist' | 'series',
 *   anonymizedContext: any,
 *   settings?: import('../../types/models.js').AppSettings,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   topic?: string,
 *   seriesName?: string,
 *   author?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   catalogService?: any,
 *   catalogBooks?: import('../../types/models.js').CatalogBookRecord[],
 *   isOnline: boolean,
 *   llmAgentStatus?: { connected?: boolean, providerLabel?: string } | null,
 *   conversationHistory?: Array<{ role: string, text: string }>,
 *   homeOnlyRule?: boolean,
 *   allowCatalogFallback?: boolean,
 *   onStep?: (step: { phase: string, label: string, sourceKind: 'local' | 'gemini' | 'catalog', detail?: string }) => void,
 *   existingBooks: import('../../types/models.js').Book[],
 *   limit?: number
 * }} params
 */
async function fetchExternalSuggestions({
  searchQuery,
  llmPrompt,
  promptMode,
  anonymizedContext,
  settings,
  profile = null,
  topic = '',
  seriesName = '',
  author = '',
  seedBook = null,
  catalogService,
  catalogBooks = [],
  isOnline,
  llmAgentStatus = null,
  conversationHistory = [],
  homeOnlyRule = false,
  allowCatalogFallback = true,
  onStep,
  existingBooks,
  limit = 4,
}) {
  let llmRes = null;
  let offlineNotice = '';
  const agentCheck = canAttemptExternalLlm(settings, isOnline, llmAgentStatus);

  /** @type {import('../../types/models.js').LibrarianBookPick[]} */
  const externalPicks = [];
  const ownedTitleSet = new Set(existingBooks.map((b) => b.title.trim().toLowerCase()));

  if (agentCheck.canCall) {
    const agentLabel = llmAgentStatus?.providerLabel || 'Gemini Agent';
    onStep?.({
      phase: 'agent',
      label: `Consulting ${agentLabel}…`,
      sourceKind: 'gemini',
      detail: homeOnlyRule ? 'Checking home shelves only' : 'Analyzing reading taste',
    });
    try {
      llmRes = await queryLibrarianCompanionWithLlm({
        userPrompt: llmPrompt,
        anonymizedContext,
        promptMode,
        conversationHistory,
        homeOnlyRule,
        settings,
      });
    } catch (_) {
      offlineNotice =
        'Bunko could not reach the AI assistant right now—showing grounded suggestions from your catalog.';
    }
  } else {
    offlineNotice = buildHonestAgentNotice({ isOnline, reason: agentCheck.reason });
  }

  if (!homeOnlyRule && llmRes?.recommendedExternalTitles?.length) {
    for (let i = 0; i < llmRes.recommendedExternalTitles.length; i++) {
      const rec = llmRes.recommendedExternalTitles[i];
      if (ownedTitleSet.has(rec.title.toLowerCase())) continue;
      if (externalPicks.some((p) => p.title.toLowerCase() === rec.title.toLowerCase())) continue;
      externalPicks.push(
        candidateToLibrarianPick(
          {
            title: rec.title,
            authors: [rec.author || 'Unknown Author'],
            readingStage: rec.readingStage || 'picture-book',
            format: rec.readingStage === 'board-toddler' ? 'board-book' : 'hardcover',
            tags: rec.category ? [rec.category.toLowerCase().replace(/\s+/g, '-')] : [],
            sources: [{ provider: 'ai:bunko', fetchedAt: new Date().toISOString() }],
          },
          rec.reason,
          `llm_${i}`
        )
      );
    }
  }

  if (!homeOnlyRule && allowCatalogFallback && externalPicks.length < limit && isOnline && catalogService && searchQuery) {
    onStep?.({
      phase: 'catalog',
      label: 'Checking Google Books & Open Library…',
      sourceKind: 'catalog',
      detail: searchQuery,
    });
    try {
      const res = await catalogService.searchBooks(
        { query: searchQuery },
        { limit: limit + 4, enabledProviderIds: settings?.enabledMetadataProviders }
      );
      for (let i = 0; i < (res?.candidates || []).length; i++) {
        const cand = res.candidates[i];
        if (!cand?.title || ownedTitleSet.has(cand.title.toLowerCase())) continue;
        if (externalPicks.some((p) => p.title.toLowerCase() === cand.title.toLowerCase())) continue;
        externalPicks.push(
          candidateToLibrarianPick(
            cand,
            `Found in online catalog matching "${searchQuery}".`,
            `cat_${i}`
          )
        );
        if (externalPicks.length >= limit) break;
      }
    } catch (_) {
      if (!offlineNotice) {
        offlineNotice = 'Online catalog lookup was unavailable—showing local library insights.';
      }
    }
  }

  if (
    !homeOnlyRule &&
    allowCatalogFallback &&
    externalPicks.length < limit &&
    !isOnline &&
    Array.isArray(catalogBooks) &&
    catalogBooks.length > 0
  ) {
    const ownedIsbnSet = new Set(
      existingBooks.flatMap((b) => [b.isbn13, b.isbn10]).filter(Boolean)
    );
    const queryCandidates = [seriesName, author, topic, searchQuery]
      .map((q) => String(q || '').trim())
      .filter(Boolean);
    const stopWords = new Set([
      'book',
      'books',
      'children',
      'child',
      'kids',
      'kid',
      'picture',
      'story',
      'stories',
      'series',
      'award',
      'winning',
      'illustrated',
      'diverse',
      'perspective',
    ]);
    /** @type {import('../../types/models.js').CatalogBookRecord[]} */
    const matchedRecords = [];
    const seenKeys = new Set();

    const addRecords = (/** @type {import('../../types/models.js').CatalogBookRecord[]} */ recs) => {
      for (const rec of recs) {
        if (!rec?.title || seenKeys.has(rec.book_key)) continue;
        if (ownedTitleSet.has(rec.title.trim().toLowerCase())) continue;
        if (rec.isbn_13 && ownedIsbnSet.has(rec.isbn_13)) continue;
        if (externalPicks.some((p) => p.title.toLowerCase() === rec.title.trim().toLowerCase())) continue;
        seenKeys.add(rec.book_key);
        matchedRecords.push(rec);
        if (matchedRecords.length >= limit) break;
      }
    };

    for (const q of queryCandidates) {
      if (matchedRecords.length >= limit) break;
      addRecords(searchCatalogRecords(catalogBooks, q, { limit: limit + 6 }));
    }

    if (matchedRecords.length < limit && searchQuery) {
      const meaningfulTokens = String(searchQuery)
        .toLowerCase()
        .split(/\s+/)
        .map((tok) => tok.replace(/[^a-z0-9-]/g, ''))
        .filter((tok) => tok.length >= 3 && !stopWords.has(tok));
      for (const tok of meaningfulTokens) {
        if (matchedRecords.length >= limit) break;
        addRecords(searchCatalogRecords(catalogBooks, tok, { limit: limit + 4 }));
      }
    }

    if (matchedRecords.length < limit && (promptMode === 'wishlist' || promptMode === 'taste')) {
      const targetStage = profile?.readingStage || seedBook?.readingStage || '';
      const stagePool = targetStage
        ? catalogBooks.filter((r) => r.reading_stage === targetStage)
        : catalogBooks;
      addRecords((stagePool.length > 0 ? stagePool : catalogBooks).slice(0, limit + 8));
    }

    if (matchedRecords.length > 0) {
      onStep?.({
        phase: 'catalog',
        label: 'Searching offline Bunko catalog…',
        sourceKind: 'catalog',
        detail: queryCandidates[0] || `${matchedRecords.length} catalog matches`,
      });
      for (let i = 0; i < matchedRecords.length; i++) {
        const cand = catalogBookRecordToCandidate(matchedRecords[i]);
        externalPicks.push(
          candidateToLibrarianPick(
            cand,
            'From your saved offline Bunko catalog.',
            `cat_offline_${i}`
          )
        );
        if (externalPicks.length >= limit) break;
      }
    }
  }

  return {
    llmRes,
    externalPicks: externalPicks.slice(0, limit),
    offlineNotice,
    agentConnected: agentCheck.canCall,
  };
}

/**
 * Executes a single conversational turn for Bunko across all 6 capability categories,
 * guided progressive-disclosure actions, and Bunko personality specials.
 *
 * @param {{
 *   query?: string,
 *   intentOverride?: string,
 *   categoryHint?: string,
 *   seedBookId?: string,
 *   focusedBook?: import('../../types/models.js').LibrarianFocusedBook | null,
 *   compareBookIds?: [string, string],
 *   topicHint?: string,
 *   books: import('../../types/models.js').Book[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   profiles: import('../../types/models.js').ChildProfile[],
 *   activeProfileId?: string,
 *   memory?: import('../../types/models.js').LibrarianProfileMemory | null,
 *   settings?: import('../../types/models.js').AppSettings,
 *   catalogService?: any,
 *   catalogBooks?: import('../../types/models.js').CatalogBookRecord[],
 *   isOnline?: boolean,
 *   llmAgentStatus?: { connected?: boolean, providerLabel?: string } | null,
 *   discoveriesSalt?: string | number,
 *   onProgress?: (step: { phase: string, label: string, sourceKind: 'local' | 'gemini' | 'catalog', detail?: string }) => void,
 *   conversationMessages?: import('../../types/models.js').LibrarianMessage[]
 * }} params
 * @returns {Promise<import('../../types/models.js').LibrarianMessage>}
 */
export async function runLibrarianTurn({
  query = '',
  intentOverride = '',
  categoryHint = '',
  seedBookId = '',
  focusedBook = null,
  compareBookIds,
  topicHint = '',
  books = [],
  rotations = [],
  profiles = [],
  activeProfileId,
  memory = null,
  settings,
  catalogService = null,
  catalogBooks = [],
  isOnline = true,
  llmAgentStatus = null,
  discoveriesSalt = '',
  onProgress,
  conversationMessages = [],
}) {
  const nowIso = new Date().toISOString();
  const profile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
  const cleanQuery = String(query || '').trim();
  const initialClassified = intentOverride
    ? { intent: intentOverride, category: categoryHint || 'Librarian' }
    : classifyLibrarianIntent(cleanQuery);

  const lastBunkoMsg = [...(conversationMessages || [])]
    .reverse()
    .find((m) => m.role === 'bunko');
  const pendingClarifyAction =
    lastBunkoMsg?.disambiguation?.targetAction &&
    (lastBunkoMsg.styleTag === 'clarify-author' ||
      lastBunkoMsg.styleTag === 'clarify-mood' ||
      lastBunkoMsg.styleTag === 'clarify-search')
      ? lastBunkoMsg.disambiguation.targetAction
      : null;

  const classified =
    !intentOverride &&
    initialClassified.intent === 'open-question' &&
    pendingClarifyAction &&
    cleanQuery
      ? { intent: pendingClarifyAction, category: 'Find Books' }
      : initialClassified;

  const intent = classified.intent;
  /** @type {Array<{ phase: string, label: string, sourceKind: 'local' | 'gemini' | 'catalog', detail?: string }>} */
  const progressTrace = [];
  const emitStep = (/** @type {{ phase: string, label: string, sourceKind: 'local' | 'gemini' | 'catalog', detail?: string }} */ step) => {
    progressTrace.push(step);
    onProgress?.(step);
  };

  emitStep({
    phase: 'shelf',
    label: 'Scanning household shelves…',
    sourceKind: 'local',
    detail: `${books.length} catalog records`,
  });

  const analysis = analyzeLibraryForProfile({
    books,
    rotations,
    profile,
    memory,
    staleBookDays: settings?.staleBookDays ?? 10,
  });

  // Track recently shown books & pairings in the current thread to avoid repetitive results
  const recentlyShownBookIds = new Set();
  const excludePairKeys = [];
  for (const msg of conversationMessages || []) {
    if (msg.role === 'bunko' && Array.isArray(msg.bookCards)) {
      const visibleLimit = msg.initialVisibleCount || 6;
      for (const card of msg.bookCards.slice(0, visibleLimit)) {
        if (card.bookId) recentlyShownBookIds.add(card.bookId);
      }
    }
    if (msg.role === 'bunko' && msg.unexpectedPairing?.books?.length === 2) {
      const [pa, pb] = msg.unexpectedPairing.books;
      if (pa?.bookId && pb?.bookId) {
        excludePairKeys.push(getCanonicalPairKey(pa.bookId, pb.bookId));
      } else if (msg.unexpectedPairing.pairKey) {
        excludePairKeys.push(msg.unexpectedPairing.pairKey);
      }
    }
  }

  const conversationHistory = (conversationMessages || [])
    .slice(-5)
    .map((m) => ({ role: m.role, text: m.text }));

  const effectiveAgentCheck = canAttemptExternalLlm(settings, isOnline, llmAgentStatus);

  const makeReply = (/** @type {Partial<import('../../types/models.js').LibrarianMessage>} */ fields) => ({
    id: createId('lmsg'),
    role: /** @type {'bunko'} */ ('bunko'),
    createdAt: nowIso,
    intent,
    category: classified.category,
    responseSource: /** @type {'local' | 'gemini' | 'catalog' | 'hybrid'} */ ('local'),
    agentConnected: effectiveAgentCheck.canCall,
    progressTrace,
    text: '',
    ...fields,
  });

  // 0. Focused Book Q&A ("Chat about this book")
  const globalShelfIntentSet = new Set([
    'explore-unread',
    'explore-forgotten',
    'explore-composition',
    'compare-books',
    'rotation-create',
    'rotation-seasonal',
    'rotation-comeback',
    'rotation-refresh',
    'unexpected-pairing',
  ]);
  const wantsSimilarToFocused =
    Boolean(focusedBook) &&
    (intentOverride === 'discover-similar' ||
      /\bsimilar\b|\blike this\b|\brecommend books like\b/i.test(cleanQuery));

  if (focusedBook && focusedBook.title && !globalShelfIntentSet.has(intentOverride) && !wantsSimilarToFocused) {
    const localBook = focusedBook.bookId
      ? books.find((b) => b.id === focusedBook.bookId) || null
      : null;

    const mergedAuthors =
      localBook?.authors?.length
        ? localBook.authors
        : Array.isArray(focusedBook.authors) && focusedBook.authors.length > 0
          ? focusedBook.authors
          : ['Unknown Author'];
    const mergedTags = localBook ? getBookTagSlugs(localBook) : focusedBook.tags || [];
    const mergedStage = /** @type {import('../../types/models.js').ReadingStage} */ (
      localBook?.readingStage || focusedBook.readingStage || 'picture-book'
    );
    const mergedFormat = /** @type {import('../../types/models.js').BookFormat} */ (
      localBook?.format || focusedBook.format || 'hardcover'
    );
    const mergedAgeMin = typeof localBook?.ageMin === 'number' ? localBook.ageMin : focusedBook.ageMin;
    const mergedAgeMax = typeof localBook?.ageMax === 'number' ? localBook.ageMax : focusedBook.ageMax;
    const mergedYear =
      typeof localBook?.publishedYear === 'number' ? localBook.publishedYear : focusedBook.publishedYear;
    const mergedPages =
      typeof localBook?.pageCount === 'number' ? localBook.pageCount : focusedBook.pageCount;
    const mergedPitch =
      (localBook ? getBookSummaryPitch(localBook) : '') ||
      focusedBook.summaryPitch ||
      '';
    const mergedSynopsis =
      (localBook ? getBookSynopsis(localBook) : '') ||
      focusedBook.synopsis ||
      '';
    const mergedRating =
      typeof localBook?.averageRating === 'number'
        ? localBook.averageRating
        : focusedBook.averageRating;
    const mergedRatingsCount =
      typeof localBook?.ratingsCount === 'number'
        ? localBook.ratingsCount
        : focusedBook.ratingsCount;
    const mergedSeries =
      (localBook ? getBookSeriesName(localBook) : '') || focusedBook.seriesName || '';

    const focusedPayload = {
      title: focusedBook.title,
      authors: mergedAuthors,
      ...(localBook?.isbn13 || focusedBook.isbn13 ? { isbn13: localBook?.isbn13 || focusedBook.isbn13 } : {}),
      readingStage: mergedStage,
      format: mergedFormat,
      ...(typeof mergedAgeMin === 'number' ? { ageMin: mergedAgeMin } : {}),
      ...(typeof mergedAgeMax === 'number' ? { ageMax: mergedAgeMax } : {}),
      ...(typeof mergedYear === 'number' ? { publishedYear: mergedYear } : {}),
      ...(typeof mergedPages === 'number' ? { pageCount: mergedPages } : {}),
      tags: mergedTags,
      ...(mergedSeries ? { seriesName: mergedSeries } : {}),
      ...(mergedPitch ? { summaryPitch: mergedPitch } : {}),
      ...(mergedSynopsis ? { synopsis: mergedSynopsis } : {}),
      ...(typeof mergedRating === 'number' ? { averageRating: mergedRating } : {}),
      ...(typeof mergedRatingsCount === 'number' ? { ratingsCount: mergedRatingsCount } : {}),
      matchSource: focusedBook.matchSource || (localBook ? normalizeCollectionStatus(localBook.collectionStatus) : 'external'),
    };

    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    let llmRes = null;
    let offlineNotice = '';

    if (effectiveAgentCheck.canCall) {
      const agentLabel = llmAgentStatus?.providerLabel || 'Gemini Agent';
      emitStep({
        phase: 'agent',
        label: `Asking ${agentLabel} about "${focusedBook.title}"…`,
        sourceKind: 'gemini',
        detail: mergedAuthors.join(', '),
      });
      try {
        llmRes = await queryLibrarianCompanionWithLlm({
          userPrompt: cleanQuery || `Tell me about "${focusedBook.title}" and who it fits best.`,
          anonymizedContext: sanitized,
          promptMode: 'book-qa',
          focusedBook: focusedPayload,
          conversationHistory,
          homeOnlyRule: false,
          settings,
        });
      } catch (_) {
        offlineNotice =
          'Bunko could not reach the AI assistant right now—sharing what is saved on this book card instead.';
      }
    } else {
      offlineNotice = !isOnline
        ? 'You are offline right now—Bunko is answering from the metadata saved on this book card (full book contents are never accessed).'
        : 'No external AI agent is connected yet, so open questions and community reviews come from saved metadata only. Connect Gemini in Settings > AI Companion for richer book Q&A.';
    }

    const qLower = cleanQuery.toLowerCase();
    const ageLabel =
      typeof mergedAgeMin === 'number' || typeof mergedAgeMax === 'number'
        ? formatBookAgeLabel(mergedAgeMin, mergedAgeMax)
        : '';
    const readerAge = profile ? getEffectiveProfileAge(profile) : null;
    const stageLabel = formatReadingStage(mergedStage);
    const bindingLabel = formatBookBinding(mergedFormat);
    const readerAgeCheck =
      readerAge !== null && typeof mergedAgeMin === 'number' && typeof mergedAgeMax === 'number'
        ? readerAge >= mergedAgeMin && readerAge <= mergedAgeMax
          ? `right inside the recommended ${ageLabel} range for ${profile?.name || 'your reader'}`
          : readerAge < mergedAgeMin
            ? `typically pitched a little older (${ageLabel}), so it works best as a cozy parent read-aloud with picture-pointing`
            : `geared slightly younger (${ageLabel}), making it an easy confidence-building or breezy read`
        : ageLabel
          ? stageLabel
            ? `marked for ${ageLabel} (${stageLabel})`
            : `marked for ${ageLabel}`
          : stageLabel
            ? `classified as ${stageLabel}`
            : 'in your library';

    let localSummaryParts = [];
    if (/\breview|rating|reception|parent|think|worth\b/.test(qLower)) {
      if (typeof mergedRating === 'number') {
        localSummaryParts.push(
          `"${focusedBook.title}" carries a saved rating of ${mergedRating.toFixed(1)}/5${mergedRatingsCount ? ` across ${mergedRatingsCount.toLocaleString()} reader ratings` : ''}.`
        );
      } else {
        localSummaryParts.push(
          `I don't have saved parent reviews for "${focusedBook.title}" locally (and I don't read inside full copyrighted book text)—connect Gemini in Settings to ask about broader reader reception.`
        );
      }
      if (mergedPitch) {
        localSummaryParts.push(`Saved highlight: ${mergedPitch}`);
      }
    } else if (/\bage|year|old|toddler|fit|ready|like it\b/.test(qLower)) {
      const specs = [bindingLabel, mergedPages ? `~${mergedPages} pages` : ''].filter(Boolean).join(', ');
      localSummaryParts.push(
        `"${focusedBook.title}" by ${mergedAuthors.join(', ')} is ${readerAgeCheck}${specs ? ` (${specs})` : ''}.`
      );
      if (mergedTags.length > 0) {
        localSummaryParts.push(
          `Its key themes—${mergedTags.slice(0, 4).map(humanizeTag).join(', ')}—${mergedPitch ? `shape the read: ${mergedPitch}` : 'give you a good sense of its tone.'}`
        );
      } else if (mergedPitch) {
        localSummaryParts.push(mergedPitch);
      }
    } else {
      const blurb = mergedSynopsis || mergedPitch;
      const descriptor = [stageLabel, bindingLabel].filter(Boolean).join(' ') || 'book';
      localSummaryParts.push(
        blurb
          ? `"${focusedBook.title}" (${mergedAuthors.join(', ')}): ${blurb}`
          : `"${focusedBook.title}" by ${mergedAuthors.join(', ')} is cataloged as a ${descriptor}${mergedTags.length > 0 ? ` featuring ${mergedTags.slice(0, 4).map(humanizeTag).join(', ')}` : ''}.`
      );
      localSummaryParts.push(`Suggested fit: ${readerAgeCheck}.`);
    }

    const ageChipLabel = profile ? `Will ${profile.name} like it?` : 'Good for 2–4 years?';
    return makeReply({
      styleTag: 'book-qa',
      category: 'Book Q&A',
      intent: 'book-qa',
      responseSource: llmRes?.replyText ? 'gemini' : 'local',
      ...(llmRes?.modelUsed ? { agentModelUsed: llmRes.modelUsed } : {}),
      text: llmRes?.replyText || localSummaryParts.join(' '),
      offlineNotice: offlineNotice || undefined,
      followUpSuggestions:
        llmRes?.followUpSuggestions?.length
          ? llmRes.followUpSuggestions
          : ['What is it about?', 'Provide me some reviews?', ageChipLabel, 'Find books like this'],
    });
  }

  // Handle "Find books like this" while a focused book card is open
  if (wantsSimilarToFocused && focusedBook) {
    const resolvedSeed =
      (focusedBook.bookId ? books.find((b) => b.id === focusedBook.bookId) : null) ||
      /** @type {import('../../types/models.js').Book} */ ({
        id: focusedBook.bookId || focusedBook.key,
        isbn13: focusedBook.isbn13 || '',
        title: focusedBook.title,
        authors: focusedBook.authors || ['Unknown Author'],
        readingStage: /** @type {import('../../types/models.js').ReadingStage} */ (
          focusedBook.readingStage || 'picture-book'
        ),
        format: /** @type {import('../../types/models.js').BookFormat} */ (
          focusedBook.format || 'hardcover'
        ),
        ageMin: focusedBook.ageMin,
        ageMax: focusedBook.ageMax,
        tags: (focusedBook.tags || []).map((slug) => ({
          slug,
          label: humanizeTag(slug),
          source: 'curated',
        })),
        subjects: [],
        collectionStatus: 'interested',
        addedAt: nowIso,
        spineColor: 'teal',
        sources: [],
      });

    const others = books.filter((b) => b.id !== resolvedSeed.id);
    const seedVec = embedTextsLocal([buildBookEmbeddingText(resolvedSeed)])[0];
    const otherVecs = embedTextsLocal(others.map((b) => buildBookEmbeddingText(b)));
    const seedTagSet = new Set(getBookTagSlugs(resolvedSeed));
    const localSimilar = others
      .map((b, idx) => {
        const sim = cosineSimilarity(seedVec, otherVecs[idx]);
        const overlap = getBookTagSlugs(b).filter((t) => seedTagSet.has(t));
        const sameAuthor =
          resolvedSeed.authors?.[0] &&
          b.authors?.[0]?.toLowerCase() === resolvedSeed.authors[0].toLowerCase();
        const score = sim * 20 + overlap.length * 6 + (sameAuthor ? 8 : 0);
        const why =
          overlap.length > 0
            ? `Shares ${humanizeTag(overlap[0]).toLowerCase()} appeal with "${resolvedSeed.title}".`
            : sameAuthor
              ? `Same author (${b.authors[0]}) as "${resolvedSeed.title}".`
              : `Carries a kindred narrative tone to "${resolvedSeed.title}".`;
        return { book: b, score, why };
      })
      .filter((entry) => entry.score >= 2.5)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: `${(focusedBook.tags || [])[0] || focusedBook.title} children book`,
      llmPrompt: `Suggest 4 real published children's books similar in tone, themes, or appeal to "${focusedBook.title}" by ${(focusedBook.authors || []).join(', ')}.`,
      promptMode: 'discover',
      anonymizedContext: sanitized,
      settings,
      profile,
      seedBook: resolvedSeed,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 4,
    });
    const combinedCards = [
      ...localSimilar.map((s) => bookToLibrarianPick(s.book, s.why, memory)),
      ...ext.externalPicks,
    ].slice(0, 5);
    return makeReply({
      styleTag: 'similar-books',
      responseSource: ext.llmRes ? 'hybrid' : ext.externalPicks.length > 0 ? 'catalog' : 'local',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text:
        ext.llmRes?.replyText ||
        `Inspired by "${focusedBook.title}", here are stories with a kindred rhythm and appeal:`,
      bookCards: combinedCards.length > 0 ? combinedCards : undefined,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['What is it about?', 'Find wishlist ideas'],
    });
  }

  // 1. Empty Library Guard
  if (books.length === 0 && !intent.startsWith('wishlist-')) {
    return makeReply({
      text: `Your shelves are still an open page! Add or scan a few books first, and I'll happily help you search, curate balanced rotations, spot forgotten gems, and map out reading paths.`,
      isEmptyLibraryState: true,
      followUpSuggestions: ['Find wishlist ideas', 'Scan or add my first book'],
    });
  }

  // 2. Compare Two Books (F / Special)
  if (intent === 'compare-books') {
    let bookA = compareBookIds?.[0] ? books.find((b) => b.id === compareBookIds[0]) : null;
    let bookB = compareBookIds?.[1] ? books.find((b) => b.id === compareBookIds[1]) : null;

    if ((!bookA || !bookB) && cleanQuery) {
      const matches = searchBooksLocally(cleanQuery, books, profile, memory, { limit: 4 });
      if (matches.length >= 2) {
        bookA = bookA || matches[0].book;
        bookB = bookB || matches[1].book;
      }
    }

    if (!bookA || !bookB) {
      if (analysis.ownedBooks.length >= 2) {
        return makeReply({
          text: `Which two books would you like me to place side by side? Pick one below or type both titles.`,
          disambiguation: {
            prompt: 'Choose a first book to compare:',
            query: cleanQuery,
            targetAction: 'compare-books',
            options: analysis.ownedBooks.slice(0, 6).map((b) => ({
              id: b.id,
              label: b.title,
              sublabel: b.authors.join(', '),
              bookId: b.id,
              kind: 'book',
            })),
          },
        });
      }
      return makeReply({
        text: `I need at least two books in your library to compare them side by side.`,
        isZeroMatchState: true,
      });
    }

    const comparison = compareTwoBooks({ bookA, bookB, profile, memory });
    return makeReply({
      styleTag: 'compare-books',
      text: `Here is how "${bookA.title}" and "${bookB.title}" sit alongside each other for ${profile ? `${profile.name}'s shelf` : 'your reader'}.`,
      comparison,
      followUpSuggestions: ['Build a reading path', 'Create a rotation'],
    });
  }

  // 3. Unexpected Pairing (Bunko Special)
  if (intent === 'unexpected-pairing') {
    const pairing = buildUnexpectedPairing({
      books,
      profile,
      memory,
      excludePairKeys,
      turnSeed: `pair-${excludePairKeys.length}-${Date.now()}`,
    });
    if (!pairing) {
      return makeReply({
        text: `Add at least two owned books so I can find a surprising thread between them.`,
        isZeroMatchState: true,
      });
    }
    return makeReply({
      styleTag: 'unexpected-pairing',
      text: `Here is an unexpected pairing from your shelves—two different books that quietly speak to one another.`,
      unexpectedPairing: pairing,
      followUpSuggestions: ['Another surprise pairing', 'Show my forgotten shelf'],
    });
  }

  // 4. Reading Path (Bunko Special)
  if (intent === 'reading-path') {
    const goal = topicHint || cleanQuery.replace(/^(build|create|make|suggest)\s+(a\s+)?reading path(\s+(for|about|on))?\s*/i, '').trim();
    const readingPath = buildReadingPath({ books, profile, topicOrGoal: goal, memory });
    if (!readingPath) {
      return makeReply({
        text: `Once you have a few owned books, I can sequence them into a gentle reading path.`,
        isEmptyLibraryState: true,
      });
    }
    return makeReply({
      styleTag: 'reading-path',
      text: readingPath.summary,
      readingPath,
      followUpSuggestions: ['Create a rotation from these', 'Surprise me'],
    });
  }

  // 5. Explore: Unread books (C)
  if (intent === 'explore-unread') {
    const readerAge = profile ? getEffectiveProfileAge(profile) : 4;
    const rankedUnread = [...analysis.unreadBooks].sort((a, b) => {
      const aStage = profile && a.readingStage === profile.readingStage ? 8 : 0;
      const bStage = profile && b.readingStage === profile.readingStage ? 8 : 0;
      const aAge =
        typeof a.ageMin === 'number' && typeof a.ageMax === 'number' && readerAge >= a.ageMin && readerAge <= a.ageMax ? 5 : 0;
      const bAge =
        typeof b.ageMin === 'number' && typeof b.ageMax === 'number' && readerAge >= b.ageMin && readerAge <= b.ageMax ? 5 : 0;
      const aNever = analysis.usageByBookId.get(a.id)?.neverRotated ? 3 : 0;
      const bNever = analysis.usageByBookId.get(b.id)?.neverRotated ? 3 : 0;
      return (bStage + bAge + bNever) - (aStage + aAge + aNever);
    });

    const picks = rankedUnread.slice(0, 30).map((b) => {
      const stLabel = formatReadingStage(b.readingStage);
      return bookToLibrarianPick(
        b,
        [ `Still unread for ${profile?.name || 'this reader'}`, stLabel ].filter(Boolean).join(' · ') + '.',
        memory
      );
    });
    if (picks.length === 0) {
      return makeReply({
        text: `Every single owned book (${analysis.ownedBooks.length}) has already been marked read for ${profile?.name || 'this reader'}! Would you like to revisit a forgotten gem or explore wishlist ideas?`,
        followUpSuggestions: ['Show my forgotten shelf', 'Find wishlist ideas'],
      });
    }
    const initialCount = Math.min(6, picks.length);
    return makeReply({
      styleTag: 'unread-shelf',
      text:
        picks.length > initialCount
          ? `You have ${analysis.unreadBooks.length} unread ${analysis.unreadBooks.length === 1 ? 'book' : 'books'} out of ${analysis.ownedBooks.length} owned titles. Showing the top ${initialCount} strongest stage & age matches below—tap "See more" on the row to browse the rest:`
          : `You have ${analysis.unreadBooks.length} unread ${analysis.unreadBooks.length === 1 ? 'book' : 'books'} out of ${analysis.ownedBooks.length} owned titles:`,
      bookCards: picks,
      initialVisibleCount: initialCount,
      totalMatchingCount: analysis.unreadBooks.length,
      followUpSuggestions: ['Show hidden gems', 'Create a rotation with unread'],
    });
  }

  // 6. Explore: Forgotten / neglected books (C + Bunko Special)
  if (intent === 'explore-forgotten' || intent === 'forgotten-shelf') {
    const totalForgotten = analysis.forgottenBooks.length;
    const picks = buildForgottenShelf({
      books,
      rotations,
      profile,
      memory,
      staleBookDays: settings?.staleBookDays ?? 10,
      limit: Math.max(6, Math.min(30, totalForgotten || 6)),
    });
    if (picks.length === 0) {
      return makeReply({
        text: `Every rotatable book has visited your shelves fairly recently! Ask me to refresh your current rotation whenever you are ready.`,
        followUpSuggestions: ['Refresh my rotation', 'Surprise me'],
      });
    }
    const initialCount = Math.min(6, picks.length);
    return makeReply({
      styleTag: 'forgotten-shelf',
      text:
        totalForgotten > initialCount
          ? `I peeked at the back corners of your shelves and found ${totalForgotten} books ready for a comeback. Showing the ${initialCount} resting longest first—tap "See +${picks.length - initialCount} more" to view the rest:`
          : `I peeked at the back corners of your shelves and found ${totalForgotten} ${totalForgotten === 1 ? 'book' : 'books'} ready for a comeback:`,
      bookCards: picks,
      initialVisibleCount: initialCount,
      totalMatchingCount: totalForgotten,
      followUpSuggestions: ['Bring these back into a rotation', 'Unexpected pairing'],
    });
  }

  // 7. Explore: Composition, Patterns & Gaps (C & E)
  if (intent === 'explore-composition' || intent === 'taste-analyze' || intent === 'taste-patterns') {
    const topThemeText =
      analysis.topThemes.length > 0
        ? analysis.topThemes.slice(0, 3).map((t) => humanizeTag(t.tag)).join(', ')
        : 'diverse everyday topics';

    const replyParts = [
      `Your home library holds ${analysis.ownedBooks.length} owned ${analysis.ownedBooks.length === 1 ? 'book' : 'books'} (${analysis.unreadBooks.length} unread, ${analysis.forgottenBooks.length} resting off-shelf) and ${analysis.wishlistBooks.length} on your wishlist.`,
    ];
    if (intent === 'taste-analyze' || intent === 'taste-patterns') {
      if (analysis.patterns.length > 0) {
        replyParts.push(analysis.patterns[0]);
      } else {
        replyParts.push(`Themes lean toward ${topThemeText}.`);
      }
    } else if (analysis.gaps.length > 0) {
      replyParts.push(`Top theme is ${topThemeText}. One gentle gap I noticed: ${analysis.gaps[0]}`);
    }

    const featured = computeBunkoDiscoveries({ books, rotations, profile, memory, limit: 4 });

    return makeReply({
      styleTag: 'collection-insights',
      text: replyParts.join(' '),
      libraryStats: {
        totalOwned: analysis.ownedBooks.length,
        unreadCount: analysis.unreadBooks.length,
        forgottenCount: analysis.forgottenBooks.length,
        wishlistCount: analysis.wishlistBooks.length,
        topThemes: analysis.topThemes.slice(0, 6),
        formatBreakdown: analysis.formatBreakdown,
        gaps: analysis.gaps,
        patterns: analysis.patterns,
        seriesGaps: analysis.seriesList.slice(0, 4).map((s) => ({
          seriesName: s.seriesName,
          ownedTitles: s.ownedTitles,
        })),
      },
      bookCards: featured.length > 0 ? featured : undefined,
      followUpSuggestions: ['Fill a collection gap', 'Recommend outside my comfort zone', 'Create a balanced rotation'],
    });
  }

  // 8. Rotations & Curation (D) — Always emits confirmation preview card, NEVER mutates state
  if (intent.startsWith('rotation-')) {
    const rotatable = analysis.ownedBooks.filter((b) => isBookRotatable(b));
    if (rotatable.length === 0) {
      return makeReply({
        text: `There are no rotatable books available at home right now (wishlist, discovery, and retired titles stay off active shelves).`,
        isZeroMatchState: true,
      });
    }

    const activeRot = profile
      ? rotations.find((r) => r.profileId === profile.id && r.status === 'active') || null
      : null;

    const count = Math.min(rotatable.length, Math.max(3, profile?.defaultRotationSize || 5));
    let objective = topicHint || cleanQuery || 'Balanced read-aloud rotation with variety';
    let title = 'A gentle shelf for you';
    let description = 'Balanced across reading rhythms and fresh off-shelf picks.';
    /** @type {string[]} */
    let preferredTags = [];

    if (intent === 'rotation-seasonal') {
      const month = new Date().getMonth();
      const season =
        month >= 2 && month <= 4
          ? 'Spring Blossom'
          : month >= 5 && month <= 7
            ? 'Sunlit Summer'
            : month >= 8 && month <= 10
              ? 'Autumn Leaves'
              : 'Winter Cozy';
      title = `${season} Shelf`;
      objective = `${season.toLowerCase()} nature cozy seasonal stories`;
      description = `A seasonal curation tuned for ${season.toLowerCase()} evenings.`;
      preferredTags = ['nature', 'seasons', 'cozy', 'bedtime'];
    } else if (intent === 'rotation-comeback') {
      title = 'Forgotten Gems Comeback';
      objective = 'long unseen forgotten books fresh off cooldown';
      description = 'Brings back books resting longest in the box.';
    } else if (intent === 'rotation-refresh') {
      title = activeRot ? `Fresh Take on "${activeRot.title}"` : 'Refreshed Reading Shelf';
      objective = 'fresh unread variety off active shelf';
      description = 'Rotates in unread and rested books not on your current shelf.';
    } else if (intent === 'rotation-balance') {
      title = 'Balanced Discovery Shelf';
      objective = 'varied formats animals feelings stem bedtime';
      description = 'Balances formats, authors, and quiet + curious themes.';
      preferredTags = ['animals', 'feelings-emotions', 'science-stem', 'bedtime'];
    } else if (topicHint || cleanQuery) {
      const cleanedTopic = (topicHint || cleanQuery)
        .replace(/^(create|make|build|suggest)\s+(a\s+)?(new\s+)?(book\s+)?rotation(\s+(for|about|with))?\s*/i, '')
        .trim();
      if (cleanedTopic && cleanedTopic.length >= 3) {
        title = `${humanizeTag(cleanedTopic).slice(0, 28)} Shelf`;
        objective = cleanedTopic;
        description = `Curated around "${cleanedTopic}" with variety across authors.`;
        preferredTags = cleanedTopic.toLowerCase().split(/\s+/).filter((w) => w.length >= 3).slice(0, 4);
      }
    }

    const excludeIds =
      intent === 'rotation-refresh' && activeRot && rotatable.length - activeRot.bookIds.length >= count
        ? activeRot.bookIds
        : [];

    const syntheticProfile = profile || {
      id: 'default',
      name: 'Reader',
      age: 4,
      readingStage: 'picture-book',
      favoriteTopics: [],
      defaultRotationSize: count,
      cooldownDays: 14,
      readHistoryBookIds: [],
      avatarTone: 'teal',
      createdAt: nowIso,
    };

    const selection = generateRotationSelection({
      books,
      profile: syntheticProfile,
      rotations,
      excludeBookIds: excludeIds,
      rules: {
        count,
        objective,
        preferredTags: [...(memory?.preferredGenres || []).slice(0, 2), ...preferredTags],
        cooldownDays: intent === 'rotation-comeback' ? 0 : syntheticProfile.cooldownDays || 14,
        varietyMix: true,
        seed: `bunko-${intent}-${Date.now()}`,
      },
    });

    /** @type {Record<string, string>} */
    const reasonsByBookId = {};
    const bookCards = selection.selectedBooks.map((b) => {
      const usage = analysis.usageByBookId.get(b.id);
      const reason = usage?.neverRotated
        ? 'Never rotated onto an active shelf yet.'
        : !usage?.isReadByActiveProfile
          ? 'Unread pick that brings fresh variety.'
          : `Balances ${humanizeTag(getBookTagSlugs(b)[0] || formatBookBinding(b.format) || 'variety').toLowerCase()} on this shelf.`;
      reasonsByBookId[b.id] = reason;
      return bookToLibrarianPick(b, reason, memory);
    });

    return makeReply({
      styleTag: 'rotation-proposal',
      text: `I gathered ${bookCards.length} books from your collection for a calm, balanced shelf. Review them below and tap "Add this rotation" when you'd like me to save it.`,
      bookCards,
      rotationProposal: {
        title,
        description,
        objective,
        bookIds: selection.selectedBookIds,
        preferredTags,
        swapDays: 14,
        cooldownDays: syntheticProfile.cooldownDays || 14,
        reasonsByBookId,
      },
      followUpSuggestions: ['Refresh with different picks', 'Show my forgotten shelf'],
    });
  }

  // 9. Discover Similar to a Favorite (B) — supports seedBookId or disambiguation
  if (intent === 'discover-similar') {
    let seedBook = seedBookId ? books.find((b) => b.id === seedBookId) || null : null;

    if (!seedBook && cleanQuery) {
      const extracted = cleanQuery
        .replace(/.*?\bsimilar to\b\s*/i, '')
        .replace(/.*?\blike\b\s*/i, '')
        .replace(/["'“”]/g, '')
        .trim();
      if (extracted) {
        const matches = searchBooksLocally(extracted, books, profile, memory, { limit: 4 });
        if (matches.length === 1) {
          seedBook = matches[0].book;
        } else if (matches.length > 1 && matches[0].score - matches[1].score < 12) {
          return makeReply({
            text: `I found a few books in your library matching "${extracted}". Which one should I match?`,
            disambiguation: {
              prompt: 'Pick the book to find similar reads for:',
              query: extracted,
              targetAction: 'discover-similar',
              options: matches.map((m) => ({
                id: m.book.id,
                label: m.book.title,
                sublabel: m.book.authors.join(', '),
                bookId: m.book.id,
                kind: 'book',
              })),
            },
          });
        } else if (matches.length > 0) {
          seedBook = matches[0].book;
        }
      }
    }

    if (!seedBook) {
      const favorites = analysis.favoriteBooks.length > 0 ? analysis.favoriteBooks : analysis.ownedBooks;
      if (favorites.length === 0) {
        return makeReply({
          text: `Add or heart a favorite book first so I can find reads with the same charm.`,
          isZeroMatchState: true,
        });
      }
      if (favorites.length > 1 && !seedBookId) {
        return makeReply({
          text: `Which favorite would you like me to match? Pick one below:`,
          disambiguation: {
            prompt: 'Choose a favorite book:',
            query: cleanQuery,
            targetAction: 'discover-similar',
            options: favorites.slice(0, 6).map((b) => ({
              id: b.id,
              label: b.title,
              sublabel: b.authors.join(', '),
              bookId: b.id,
              kind: 'book',
            })),
          },
        });
      }
      seedBook = favorites[0];
    }

    const others = books.filter((b) => b.id !== seedBook.id);
    const seedVec = embedTextsLocal([buildBookEmbeddingText(seedBook)])[0];
    const otherVecs = embedTextsLocal(others.map((b) => buildBookEmbeddingText(b)));
    const seedTags = new Set(getBookTagSlugs(seedBook));

    const localSimilar = others
      .map((b, idx) => {
        const sim = cosineSimilarity(seedVec, otherVecs[idx]);
        const overlap = getBookTagSlugs(b).filter((t) => seedTags.has(t));
        const sameAuthor =
          seedBook.authors?.[0] &&
          b.authors?.[0]?.toLowerCase() === seedBook.authors[0].toLowerCase();
        const score = sim * 20 + overlap.length * 6 + (sameAuthor ? 8 : 0);
        const why =
          overlap.length > 0
            ? `Shares ${humanizeTag(overlap[0]).toLowerCase()} appeal with "${seedBook.title}".`
            : sameAuthor
              ? `Same author (${b.authors[0]}) as "${seedBook.title}".`
              : `Carries a kindred narrative tone to "${seedBook.title}".`;
        return { book: b, score, why };
      })
      .filter((entry) => entry.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((entry) => bookToLibrarianPick(entry.book, entry.why, memory));

    // Optionally augment with external ideas
    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: `${getBookTagSlugs(seedBook)[0] || seedBook.title} children book`,
      llmPrompt: `Suggest 3 real published books similar in tone, charm, and reading level to "${seedBook.title}" by ${seedBook.authors?.[0] || 'Unknown'}.`,
      promptMode: 'discover',
      anonymizedContext: sanitized,
      settings,
      profile,
      topic: getBookTagSlugs(seedBook)[0] || '',
      seedBook,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 3,
    });

    const combined = [...localSimilar, ...ext.externalPicks].slice(0, 6);
    if (combined.length === 0) {
      return makeReply({
        text: `I couldn't find close companions for "${seedBook.title}" right now.`,
        offlineNotice: ext.offlineNotice || undefined,
        isZeroMatchState: true,
      });
    }

    return makeReply({
      styleTag: 'similar-picks',
      text: ext.llmRes?.replyText || `Because "${seedBook.title}" resonates on your shelf, here are kindred stories with a similar feel:`,
      bookCards: combined,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Something completely different', 'Compare two books'],
    });
  }

  // 10. Discover: Surprise Me / Bunko's Discoveries (B)
  if (intent === 'discover-surprise' || intent === 'bunko-discoveries') {
    const discoveries = computeBunkoDiscoveries({
      books,
      rotations,
      profile,
      memory,
      salt: discoveriesSalt || `turn-${conversationMessages.length}`,
      limit: 4,
    });
    const pairing = buildUnexpectedPairing({
      books,
      profile,
      memory,
      excludePairKeys,
      turnSeed: `surprise-${excludePairKeys.length}-${Date.now()}`,
    });
    return makeReply({
      styleTag: 'bunko-discoveries',
      text: `I picked a few quiet surprises from your shelves for ${profile ? profile.name : 'tonight'}—blending unread charm with themes you enjoy.`,
      bookCards: discoveries,
      ...(pairing ? { unexpectedPairing: pairing } : {}),
      followUpSuggestions: ['Recommend something different', 'Turn these into a rotation'],
    });
  }

  // 11. Discover: Hidden Gems in Collection (B) — differentiated & explains why
  if (intent === 'discover-hidden-gems') {
    const gemCandidates = analysis.ownedBooks
      .filter((b) => {
        const u = analysis.usageByBookId.get(b.id);
        return !isBookLovedForProfile(b, profile?.id) && !u?.isCurrentlyOnActiveShelf && (!u?.isReadByActiveProfile || u?.neverRotated || u?.isLongUnseen);
      })
      .map((book) => {
        const u = analysis.usageByBookId.get(book.id);
        const tags = getBookTagSlugs(book);
        let score = 0;
        /** @type {string[]} */
        const gemTraits = [];
        if (typeof u?.daysSinceLastRotated === 'number' && u.daysSinceLastRotated >= 14) {
          score += 14 + Math.min(10, Math.round(u.daysSinceLastRotated / 7));
          gemTraits.push(`resting ${u.daysSinceLastRotated}d off-shelf`);
        } else if (u?.neverRotated) {
          score += 9;
          gemTraits.push('never placed on an active rotation');
        }
        if (tags.length >= 2) {
          score += 6;
          gemTraits.push(`richly tagged (${tags.slice(0, 2).map(humanizeTag).join(' & ')})`);
        }
        if (!u?.isReadByActiveProfile) {
          score += 4;
          gemTraits.push('unread treasure waiting at home');
        }
        if (profile && book.readingStage === profile.readingStage) {
          score += 5;
        }
        // Strongly prefer titles NOT just shown in the prior message (e.g. after Unread)
        if (recentlyShownBookIds.has(book.id)) {
          score -= 30;
        }
        const restingLabel = formatRestingDurationLabel(u);
        const why =
          gemTraits.length > 0
            ? `Hidden gem: ${gemTraits.slice(0, 2).join(', ')}.`
            : 'Hidden gem sitting quietly off your active shelf.';
        return { book, score, why, restingLabel, wasAlreadyShown: recentlyShownBookIds.has(book.id) };
      })
      .sort((a, b) => b.score - a.score);

    const freshGemsCount = gemCandidates.filter((g) => !g.wasAlreadyShown).length;
    const gems = gemCandidates.slice(0, 15).map((g) =>
      bookToLibrarianPick(g.book, g.why, memory, { restingLabel: g.restingLabel })
    );

    if (gems.length === 0) {
      return makeReply({
        text: `Your shelves are remarkably well-explored! Let me surface an unexpected pairing or outside-comfort-zone pick instead.`,
        followUpSuggestions: ['Unexpected pairing', 'Something different'],
      });
    }

    const initialCount = Math.min(5, gems.length);
    const freshnessNote =
      recentlyShownBookIds.size > 0 && freshGemsCount > 0
        ? `I set aside the ${Math.min(recentlyShownBookIds.size, 6)} books I just showed you and surfaced ${freshGemsCount} different overlooked titles`
        : `I found ${gemCandidates.length} overlooked treasures sitting quietly off your active shelf`;

    return makeReply({
      styleTag: 'hidden-gems',
      text: `${freshnessNote} (showing the top ${initialCount} below—tap "See more" if you want the rest). Why hidden gems? Each is unloved/under-spotted so far, waiting off-rotation, and rich in themes suited to ${profile?.name || 'your reader'}.`,
      bookCards: gems,
      initialVisibleCount: initialCount,
      totalMatchingCount: gemCandidates.length,
      followUpSuggestions: ['Create a rotation with these', 'Unexpected pairing'],
    });
  }

  // 12. Discover: Something Different / Outside Comfort Zone (B & E)
  if (intent === 'discover-different' || intent === 'taste-stretch') {
    const topTagSet = new Set(analysis.topThemes.slice(0, 3).map((t) => t.tag));
    const stretchOwned = analysis.ownedBooks
      .filter((b) => getBookTagSlugs(b).every((t) => !topTagSet.has(t)))
      .slice(0, 3)
      .map((b) =>
        bookToLibrarianPick(
          b,
          `A refreshing step away from your usual ${analysis.topThemes[0] ? humanizeTag(analysis.topThemes[0].tag).toLowerCase() : 'favorites'}.`,
          memory
        )
      );

    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: 'award winning children picture book diverse perspective',
      llmPrompt: `Recommend 3 real published books outside the reader's usual genres/topics (${analysis.topThemes.slice(0, 4).map((t) => t.tag).join(', ')}), offering a gentle creative stretch.`,
      promptMode: 'taste',
      anonymizedContext: sanitized,
      settings,
      profile,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 3,
    });

    const cards = [...stretchOwned, ...ext.externalPicks].slice(0, 6);
    return makeReply({
      styleTag: 'outside-comfort-zone',
      responseSource: ext.llmRes ? 'hybrid' : ext.externalPicks.length > 0 ? 'catalog' : 'local',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text: ext.llmRes?.replyText || `To stretch beyond your usual favorites, here are stories with a fresh voice, format, or theme:`,
      bookCards: cards.length > 0 ? cards : undefined,
      isZeroMatchState: cards.length === 0,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Analyze my reading taste', 'Back to favorites'],
    });
  }

  // 12.5 Tonight / Read Right Now — Strictly HOME-AVAILABLE books only (`owned` & `library`, NEVER Discovery/Wishlist)
  if (intent === 'read-tonight') {
    if (analysis.ownedBooks.length === 0) {
      return makeReply({
        text: `I checked your home shelves, and there aren't any owned or borrowed books ready on-hand yet—only saved wishlist or discovery ideas. Add a book you own at home to pick tonight's read!`,
        isEmptyLibraryState: true,
        followUpSuggestions: ['Find wishlist ideas', 'Scan or add a book'],
      });
    }

    const moodMatchedOwned = cleanQuery
      ? searchBooksLocally(cleanQuery, books, profile, memory, { statusFilter: 'owned', limit: 6 })
      : [];

    const readerAge = profile ? getEffectiveProfileAge(profile) : 4;
    const homeRanked = [...analysis.ownedBooks]
      .filter((b) => !(memory?.dislikedBookIds || []).includes(b.id))
      .map((book) => {
        const usage = analysis.usageByBookId.get(book.id);
        let score = 0;
        const reasons = [];
        const moodEntry = moodMatchedOwned.find((m) => m.book.id === book.id);
        if (moodEntry) {
          score += moodEntry.score;
        }
        if (usage?.isCurrentlyOnActiveShelf) {
          score += 12;
          reasons.push('already out on your active shelf tonight');
        }
        if (usage && !usage.isReadByActiveProfile) {
          score += 10;
          reasons.push('still unread together');
        }
        if (profile && book.readingStage && book.readingStage === profile.readingStage) {
          score += 8;
          const stLabel = formatReadingStage(book.readingStage);
          if (stLabel) reasons.push(`great fit for ${stLabel}`);
        }
        if (typeof book.ageMin === 'number' && typeof book.ageMax === 'number' && readerAge >= book.ageMin && readerAge <= book.ageMax) {
          score += 5;
        }
        if (isBookLovedForProfile(book, profile?.id)) {
          score += 4;
          reasons.push('a trusted favorite');
        }
        if (getBookTagSlugs(book).some((t) => t === 'bedtime' || t === 'calm' || t === 'sleep')) {
          score += 5;
          reasons.push('soothing evening tone');
        }
        const why =
          reasons.length > 0
            ? `At home now — ${reasons.slice(0, 2).join(' and ')}.`
            : 'In your home library and ready for tonight.';
        return { book, score, why };
      })
      .sort((a, b) => b.score - a.score);

    const tonightPool = (homeRanked.length > 0 ? homeRanked : analysis.ownedBooks.map((book) => ({
      book,
      score: 1,
      why: 'In your home library and ready for tonight.',
    }))).slice(0, 6);

    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: '',
      llmPrompt: cleanQuery || 'Suggest which of our owned books at home we should read tonight.',
      promptMode: 'discover',
      anonymizedContext: sanitized,
      settings,
      catalogService,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      homeOnlyRule: true,
      allowCatalogFallback: false,
      onStep: emitStep,
      existingBooks: books,
      limit: 4,
    });

    const tonightCards = tonightPool.map((entry) =>
      bookToLibrarianPick(entry.book, entry.why, memory)
    );
    const activeOnShelfCount = tonightPool.filter((e) => analysis.usageByBookId.get(e.book.id)?.isCurrentlyOnActiveShelf).length;
    const defaultText =
      activeOnShelfCount > 0
        ? `From the books you have at home right now (excluding wishlist & discovery lists), here are ${tonightCards.length} great picks for tonight—leading with titles already waiting on your active shelf:`
        : `Looking only at books physically in your home collection (excluding wishlist & discovery lists), here are ${tonightCards.length} inviting reads for tonight:`;

    return makeReply({
      styleTag: 'read-tonight',
      responseSource: ext.llmRes ? 'hybrid' : 'local',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text: ext.llmRes?.replyText || defaultText,
      bookCards: tonightCards,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Show unread books', 'Unexpected pairing', 'Create a rotation'],
    });
  }

  // 13. Discover: Mood / Atmosphere (A & B) — checks OWNED / HOME shelves first!
  if (intent === 'discover-mood' || intent === 'find-mood') {
    const isGenericMoodPrompt =
      !topicHint &&
      (!cleanQuery ||
        /^(?:search|find|browse|discover|explore|show)(?:\s+books?)?\s+(?:by\s+)?(?:mood|atmosphere|setting|vibe|feeling)(?:\s+or\s+setting)?\s*\??$/i.test(
          cleanQuery
        ) ||
        /^(?:what|pick|choose)\s+(?:a\s+)?mood(?:\s+or\s+setting)?\s*\??$/i.test(cleanQuery));

    if (isGenericMoodPrompt) {
      return makeReply({
        styleTag: 'clarify-mood',
        text: `What kind of mood or setting are you in the mood for? Tell me how you want the story to feel, or tap one of these:`,
        disambiguation: {
          prompt: 'Pick a mood or setting:',
          query: '',
          targetAction: 'find-mood',
          options: [
            {
              id: 'mood:cozy calm bedtime',
              label: 'Cozy & Bedtime',
              sublabel: 'Warm wind-down stories',
              kind: 'genre',
            },
            {
              id: 'mood:funny silly humor',
              label: 'Silly & Funny',
              sublabel: 'Giggles & playful twists',
              kind: 'genre',
            },
            {
              id: 'mood:nature forest gentle calm',
              label: 'Calm Nature',
              sublabel: 'Woods, animals & seasons',
              kind: 'genre',
            },
            {
              id: 'mood:adventure brave journey',
              label: 'Brave Adventure',
              sublabel: 'Quests & discoveries',
              kind: 'genre',
            },
            {
              id: 'mood:curious science space stem',
              label: 'Curious & Wonder',
              sublabel: 'Space, STEM & big questions',
              kind: 'genre',
            },
            {
              id: 'mood:feelings kindness empathy',
              label: 'Feelings & Kindness',
              sublabel: 'Gentle emotions & friendship',
              kind: 'genre',
            },
          ],
        },
        followUpSuggestions: ['Cozy bedtime reads', 'Silly & funny', 'Brave adventure'],
      });
    }

    const moodQuery = topicHint || cleanQuery || 'cozy calm bedtime';
    const matches = searchBooksLocally(moodQuery, books, profile, memory, {
      statusFilter: 'owned',
      limit: 6,
    });
    if (matches.length > 0) {
      return makeReply({
        styleTag: 'mood-picks',
        text: `Here are books in your home library that fit a "${moodQuery}" mood:`,
        bookCards: matches.map((m) =>
          bookToLibrarianPick(m.book, `At home · matches a ${moodQuery.toLowerCase()} reading atmosphere.`, memory)
        ),
        followUpSuggestions: ['Build a reading path', 'Create a rotation like this'],
      });
    }
    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: `${moodQuery} children book`,
      llmPrompt: `Recommend 4 real published books with a "${moodQuery}" mood/atmosphere suited to this reader.`,
      promptMode: 'discover',
      anonymizedContext: sanitized,
      settings,
      profile,
      topic: moodQuery,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 4,
    });
    return makeReply({
      styleTag: 'mood-picks',
      responseSource: ext.llmRes ? 'gemini' : ext.externalPicks.length > 0 ? 'catalog' : 'local',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text: ext.externalPicks.length > 0
        ? `Nothing on your current home shelf matched "${moodQuery}" directly, so I found these external ideas to wishlist or explore:`
        : `I couldn't find owned books matching "${moodQuery}" in your home collection yet. Try another mood like cozy, adventure, curious, or funny.`,
      bookCards: ext.externalPicks.length > 0 ? ext.externalPicks : undefined,
      isZeroMatchState: ext.externalPicks.length === 0,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Try a cozy mood', 'Try an adventure mood'],
    });
  }

  // 14. Discover New Authors / Wishlist / Collection Building (B & F)
  if (
    intent === 'discover-new-authors' ||
    intent === 'taste-authors' ||
    intent === 'wishlist-ideas' ||
    intent === 'wishlist-from-wishlist' ||
    intent === 'wishlist-complement' ||
    intent === 'wishlist-series-missing'
  ) {
    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    let searchQuery = 'award winning children book';
    let llmPrompt = 'Recommend 4 real published books to add to this reader’s wishlist.';
    let introText = 'Here are thoughtful additions for your wishlist:';

    if (intent === 'wishlist-series-missing') {
      if (analysis.seriesList.length === 0) {
        return makeReply({
          text: `I don't see any numbered or named book series tagged in your owned library yet. Add a series name in a book's details and I can look for missing volumes!`,
          followUpSuggestions: ['Find wishlist ideas', 'Explore collection gaps'],
        });
      }
      const targetSeries = analysis.seriesList[0];
      searchQuery = `${targetSeries.seriesName} book series`;
      llmPrompt = `The household owns these titles in the "${targetSeries.seriesName}" series: ${targetSeries.ownedTitles.join(', ')}. Recommend up to 4 OTHER real published books in "${targetSeries.seriesName}" they do not own yet.`;
      introText = `Checking your "${targetSeries.seriesName}" shelf (currently ${targetSeries.ownedTitles.length} owned): here are other installments to look out for:`;
    } else if (intent === 'wishlist-from-wishlist') {
      if (analysis.wishlistBooks.length === 0) {
        searchQuery = `${analysis.topThemes[0]?.tag || 'picture book'} children`;
        llmPrompt = 'Your wishlist is currently empty—suggest 4 thoughtful books matching your library taste.';
        introText = 'Your wishlist is empty right now, so here are fresh ideas tuned to what you already love:';
      } else {
        const wlTitles = analysis.wishlistBooks.slice(0, 4).map((b) => `"${b.title}"`).join(', ');
        searchQuery = `${getBookTagSlugs(analysis.wishlistBooks[0])[0] || analysis.wishlistBooks[0].title}`;
        llmPrompt = `Based on existing wishlist entries (${wlTitles}), suggest 4 real books with similar appeal.`;
        introText = `Inspired by the books already on your wishlist (${wlTitles}):`;
      }
    } else if (intent === 'wishlist-complement') {
      const gapNote = analysis.gaps[0] || 'interactive and emotional literacy stories';
      searchQuery = analysis.gaps[0]?.includes('STEM') ? 'science picture book kids' : 'children picture book';
      llmPrompt = `Suggest 4 real books that complement this library and address: ${gapNote}.`;
      introText = `To complement your current shelves (${gapNote.toLowerCase()}):`;
    } else if (intent === 'discover-new-authors' || intent === 'taste-authors') {
      const ownedAuthors = analysis.topAuthors.map((a) => a.author).slice(0, 6).join(', ');
      searchQuery = `${analysis.topThemes[0]?.tag || 'children'} illustrated book`;
      llmPrompt = `Suggest 4 acclaimed authors and real titles NOT already represented among [${ownedAuthors}] that fit this reader's taste.`;
      introText = `Here are fresh authors and voices not yet on your shelves:`;
    }

    const seriesTarget =
      intent === 'wishlist-series-missing' && analysis.seriesList.length > 0
        ? analysis.seriesList[0].seriesName
        : '';

    const ext = await fetchExternalSuggestions({
      searchQuery,
      llmPrompt,
      promptMode: intent === 'wishlist-series-missing' ? 'series' : 'wishlist',
      anonymizedContext: sanitized,
      settings,
      profile,
      topic: topicHint || analysis.topThemes[0]?.tag || '',
      seriesName: seriesTarget,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 4,
    });

    if (ext.externalPicks.length === 0) {
      const localDiscovery = analysis.discoveryBooks.slice(0, 4).map((b) =>
        bookToLibrarianPick(b, 'From your Discovery shelf—ready to promote to Wishlist.', memory)
      );
      return makeReply({
        styleTag: 'wishlist-proposal',
        text:
          localDiscovery.length > 0
            ? `I'm working from your local shelves right now, so here are saved Discovery books you can promote straight to your Wishlist:`
            : `I need an internet connection or AI assistant to search new titles outside your library right now.`,
        bookCards: localDiscovery.length > 0 ? localDiscovery : undefined,
        isZeroMatchState: localDiscovery.length === 0,
        offlineNotice: ext.offlineNotice || undefined,
      });
    }

    return makeReply({
      styleTag: 'wishlist-proposal',
      responseSource: ext.llmRes ? 'hybrid' : 'catalog',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text: ext.llmRes?.replyText || introText,
      wishlistProposal: {
        title: intent === 'wishlist-series-missing' ? 'Missing Series Volumes' : 'Wishlist Suggestions',
        books: ext.externalPicks,
      },
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Analyze my collection gaps', 'Surprise me'],
    });
  }

  // 15. Find Books by Author (A)
  if (intent === 'find-author') {
    const isGenericAuthorPrompt =
      !topicHint &&
      (/^(?:find\s+|show\s+|explore\s+|search\s+)?(?:other\s+|more\s+)?books\s+by\s+(?:an?\s+)?author(?:\s+in\s+(?:my|the)\s+library)?\s*\??$/i.test(
        cleanQuery
      ) ||
        /^(?:which|pick|choose|other|find|explore)\s+(?:an?\s+)?author(?:\s+in\s+(?:my|the)\s+library)?\s*\??$/i.test(
          cleanQuery
        ));

    const extractedAuthor = topicHint
      ? String(topicHint).trim()
      : isGenericAuthorPrompt
        ? ''
        : cleanQuery
            .replace(/^(?:find|show|explore|search|look\s+for)\s+/i, '')
            .replace(/^(?:other|more)\s+books\s+/i, '')
            .replace(/^(?:written\s+)?by\s+/i, '')
            .replace(/^(?:author|writer)\s*:?\s*/i, '')
            .replace(/\s+in\s+(?:my|the)\s+library$/i, '')
            .trim();

    const authorName = /^(?:an?\s+)?author$/i.test(extractedAuthor) ? '' : extractedAuthor;

    if (!authorName) {
      const topAuth = analysis.topAuthors.slice(0, 8);
      if (topAuth.length === 0) {
        return makeReply({
          styleTag: 'clarify-author',
          text: `Which author would you like to explore? Type any author's name below, or try one of these favourites:`,
          disambiguation: {
            prompt: 'Popular authors to explore:',
            query: '',
            targetAction: 'find-author',
            options: ['Julia Donaldson', 'Oliver Jeffers', 'Eric Carle', 'Jon Klassen'].map(
              (name) => ({
                id: `auth:${name}`,
                label: name,
                kind: 'author',
              })
            ),
          },
          followUpSuggestions: ['Books by Julia Donaldson', 'Books by Oliver Jeffers'],
        });
      }
      return makeReply({
        styleTag: 'clarify-author',
        text: `Which author would you like to explore? Type any author's name below, or tap one already on your shelves:`,
        disambiguation: {
          prompt: 'Authors in your library:',
          query: '',
          targetAction: 'find-author',
          options: topAuth.map((a) => ({
            id: `auth:${a.author}`,
            label: a.author,
            sublabel: `${a.count} ${a.count === 1 ? 'book' : 'books'} in library`,
            kind: 'author',
          })),
        },
        followUpSuggestions: topAuth.slice(0, 3).map((a) => `Books by ${a.author}`),
      });
    }

    const ownedByAuthor = books
      .filter((b) => (b.authors || []).some((a) => a.toLowerCase().includes(authorName.toLowerCase())))
      .map((b) => bookToLibrarianPick(b, `Already on your shelf by ${b.authors.join(', ')}.`, memory));

    const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
    const ext = await fetchExternalSuggestions({
      searchQuery: authorName,
      llmPrompt: `List up to 3 other notable real books written by "${authorName}" not already owned.`,
      promptMode: 'discover',
      anonymizedContext: sanitized,
      settings,
      profile,
      author: authorName,
      catalogService,
      catalogBooks,
      isOnline,
      llmAgentStatus,
      conversationHistory,
      onStep: emitStep,
      existingBooks: books,
      limit: 3,
    });

    const cards = [...ownedByAuthor, ...ext.externalPicks].slice(0, 6);
    if (cards.length === 0) {
      return makeReply({
        text: `I couldn't find any books by "${authorName}" in your library${isOnline ? ' or online catalog' : ' while offline'}.`,
        isZeroMatchState: true,
        offlineNotice: ext.offlineNotice || undefined,
      });
    }

    return makeReply({
      styleTag: 'author-search',
      responseSource: ext.llmRes ? 'hybrid' : ext.externalPicks.length > 0 ? 'catalog' : 'local',
      ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
      text: `Here is what I found by ${authorName} (${ownedByAuthor.length} in your library${ext.externalPicks.length > 0 ? `, ${ext.externalPicks.length} additional` : ''}):`,
      bookCards: cards,
      offlineNotice: ext.offlineNotice || undefined,
      followUpSuggestions: ['Find something similar', 'Explore my library'],
    });
  }

  // 16. Browse Library by Theme / Genre (C)
  if (intent === 'explore-browse') {
    const themeFilter = topicHint || cleanQuery.replace(/^(explore|browse)\s+(my\s+library\s+)?(by\s+)?/i, '').trim();
    if (!themeFilter && analysis.topThemes.length > 0) {
      return makeReply({
        text: `Here are the richest themes in your collection—tap one to browse those books, or ask me about any topic:`,
        disambiguation: {
          prompt: 'Pick a theme in your library:',
          query: '',
          targetAction: 'find-search',
          options: analysis.topThemes.slice(0, 6).map((t) => ({
            id: `theme:${t.tag}`,
            label: humanizeTag(t.tag),
            sublabel: `${t.count} ${t.count === 1 ? 'book' : 'books'}`,
            kind: 'genre',
          })),
        },
      });
    }
  }

  // 17. Default Find Search & Open-Ended Companion Question (A + Hybrid LLM)
  const strippedSearchTerm = topicHint
    ? String(topicHint).trim()
    : cleanQuery
        .replace(/^(?:search|find|look\s+for|browse)\s+/i, '')
        .replace(/^(?:books?\s+)?(?:in\s+(?:my|the)\s+library|on\s+(?:my|the)\s+shelves?)\s*/i, '')
        .replace(/^(?:by\s+)?title,?\s*author\s*(?:or|and)\s*subject\s*\??$/i, '')
        .replace(/^(?:a\s+)?books?\s*$/i, '')
        .trim();

  const isGenericSearchPrompt =
    intent === 'find-search' &&
    !topicHint &&
    (!strippedSearchTerm ||
      /^(?:by\s+)?title,?\s*author(?:\s*(?:or|and)\s*subject)?$/i.test(strippedSearchTerm) ||
      /^(?:my|the)\s+(?:library|books|collection|shelves)$/i.test(strippedSearchTerm) ||
      /^books?\s+in\s+(?:my|the)\s+library$/i.test(strippedSearchTerm));

  if (isGenericSearchPrompt) {
    const themeOptions = analysis.topThemes.slice(0, 5).map((t) => ({
      id: `theme:${t.tag}`,
      label: humanizeTag(t.tag),
      sublabel: `${t.count} ${t.count === 1 ? 'book' : 'books'}`,
      kind: /** @type {'genre'} */ ('genre'),
    }));
    const authorOptions = analysis.topAuthors.slice(0, 2).map((a) => ({
      id: `auth:${a.author}`,
      label: a.author,
      sublabel: `${a.count} ${a.count === 1 ? 'book' : 'books'}`,
      kind: /** @type {'author'} */ ('author'),
    }));
    const starterTopics =
      themeOptions.length > 0
        ? [...themeOptions, ...authorOptions].slice(0, 6)
        : ['Animals', 'Bedtime', 'Nature', 'Vehicles', 'Space', 'Feelings'].map((topic) => ({
            id: `topic:${topic.toLowerCase()}`,
            label: topic,
            kind: /** @type {'genre'} */ ('genre'),
          }));

    return makeReply({
      styleTag: 'clarify-search',
      text: `What title, author, or subject would you like to search for? Type anything below, or pick a topic to start:`,
      disambiguation: {
        prompt: themeOptions.length > 0 ? 'Quick topics & authors on your shelves:' : 'Try searching a topic:',
        query: '',
        targetAction: 'find-search',
        options: starterTopics,
      },
      followUpSuggestions: starterTopics.slice(0, 3).map((o) => o.label),
    });
  }

  const searchLookupText = topicHint || strippedSearchTerm || cleanQuery;
  const ownedMatches = searchLookupText
    ? searchBooksLocally(searchLookupText, books, profile, memory, { statusFilter: 'owned', limit: 6 })
    : [];
  const allMatches =
    ownedMatches.length > 0 || !searchLookupText
      ? ownedMatches
      : searchBooksLocally(searchLookupText, books, profile, memory, { statusFilter: 'all', limit: 6 });

  if (intent === 'find-search') {
    if (allMatches.length > 0) {
      return makeReply({
        styleTag: 'catalog-search',
        text: `I found ${allMatches.length} matching ${allMatches.length === 1 ? 'book' : 'books'} in your collection for "${searchLookupText}":`,
        bookCards: allMatches.map((m) => bookToLibrarianPick(m.book, m.why, memory)),
        followUpSuggestions: ['Find similar reads', 'Create a rotation from these'],
      });
    }
    if (searchLookupText && Array.isArray(catalogBooks) && catalogBooks.length > 0) {
      emitStep({
        phase: 'catalog',
        label: 'Searching offline Bunko catalog…',
        sourceKind: 'catalog',
        detail: searchLookupText,
      });
      const catRecords = searchCatalogRecords(catalogBooks, searchLookupText, { limit: 6 });
      if (catRecords.length > 0) {
        const catPicks = catRecords.map((rec, i) =>
          candidateToLibrarianPick(
            catalogBookRecordToCandidate(rec),
            'From your saved offline Bunko catalog.',
            `find_cat_${i}`
          )
        );
        return makeReply({
          styleTag: 'catalog-search',
          responseSource: 'catalog',
          text: `Nothing matched "${searchLookupText}" on your personal shelves yet, so I pulled ${catPicks.length} matching ${catPicks.length === 1 ? 'title' : 'titles'} from your saved Bunko catalog:`,
          bookCards: catPicks,
          offlineNotice: !isOnline ? buildHonestAgentNotice({ isOnline, reason: 'offline' }) : undefined,
          followUpSuggestions: ['Find wishlist ideas', 'Show unread books'],
        });
      }
    }
    return makeReply({
      text: `I searched your ${books.length} saved books for "${searchLookupText}" and didn't find a direct match. Try another keyword, mood, or ask me to search new titles for your wishlist.`,
      isZeroMatchState: true,
      offlineNotice: !isOnline ? buildHonestAgentNotice({ isOnline, reason: 'offline' }) : undefined,
      followUpSuggestions: ['Find wishlist ideas', 'Show unread books', 'Surprise me'],
    });
  }

  // Open-ended question: combine grounded owned-first matches with optional LLM synthesis
  const sanitized = buildSanitizedLibrarianContext({ books, rotations, profile, memory });
  const ext = await fetchExternalSuggestions({
    searchQuery: cleanQuery,
    llmPrompt: cleanQuery || 'Suggest something wonderful to read tonight.',
    promptMode: 'chat',
    anonymizedContext: sanitized,
    settings,
    profile,
    catalogService,
    catalogBooks,
    isOnline,
    llmAgentStatus,
    conversationHistory,
    onStep: emitStep,
    existingBooks: books,
    limit: 3,
  });

  const localPicks = allMatches.slice(0, 4).map((m) => bookToLibrarianPick(m.book, m.why, memory));
  const fallbackPicks =
    localPicks.length > 0
      ? localPicks
      : ext.externalPicks.length > 0
        ? []
        : computeBunkoDiscoveries({
            books,
            rotations,
            profile,
            memory,
            salt: `open-${conversationMessages.length}`,
            limit: 3,
          });

  const combinedCards = [...localPicks, ...ext.externalPicks, ...fallbackPicks].slice(0, 6);
  const topThemeSample = analysis.topThemes.slice(0, 2).map((t) => humanizeTag(t.tag).toLowerCase()).join(' and ');
  const replyText =
    ext.llmRes?.replyText ||
    (localPicks.length > 0
      ? `Looking across your ${analysis.ownedBooks.length} owned titles, I matched ${localPicks.length} ${localPicks.length === 1 ? 'book' : 'books'} around "${cleanQuery}"${topThemeSample ? ` alongside your shelf strengths in ${topThemeSample}` : ''}:`
      : combinedCards.length > 0
        ? `Nothing matched "${cleanQuery}" word-for-word on your shelves, so I pulled ${combinedCards.length} stage-matched picks${analysis.unreadBooks.length > 0 ? ` (${analysis.unreadBooks.length} unread waiting in your library)` : ''}:`
        : `I couldn't find a match for "${cleanQuery}" just yet—try asking about a mood, author, or unread shelf.`);

  return makeReply({
    styleTag: 'open-chat',
    responseSource: ext.llmRes ? (localPicks.length > 0 ? 'hybrid' : 'gemini') : ext.externalPicks.length > 0 ? 'catalog' : 'local',
    ...(ext.llmRes?.modelUsed ? { agentModelUsed: ext.llmRes.modelUsed } : {}),
    text: replyText,
    bookCards: combinedCards.length > 0 ? combinedCards : undefined,
    isZeroMatchState: combinedCards.length === 0,
    offlineNotice: ext.offlineNotice || undefined,
    followUpSuggestions:
      ext.llmRes?.followUpSuggestions?.length
        ? ext.llmRes.followUpSuggestions
        : ['What should we read tonight?', 'Show unread books', 'Create a rotation'],
  });
}
