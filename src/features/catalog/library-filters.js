/**
 * @fileoverview Pure Library filter constants and predicate helpers covering:
 * - Interactive & sensory book features (sound, lift-the-flap, slider, touch & feel, peek-through, pop-up, puppet/tabbed)
 * - Family memories & media (comments/notes, voice recordings, attached note photos)
 * - Catalog completeness (has/needs description, has/missing cover art)
 * - Star ratings across family ratings and external sources (Google Books / Open Library)
 * - Reading stage, series membership, and language filtering
 */

import { getBookUserRating } from '../../types/models.js';
import { extractSeriesNameFromTitle } from './normalizer.js';
import { stripDiacritics } from '../tagging/rule-tagger.js';

/**
 * Interactive & sensory book formats selectable in Library filters & Book Type sheet.
 * @type {ReadonlyArray<{ id: string, label: string, shortLabel: string }>}
 */
export const INTERACTIVE_BOOK_CATEGORIES = Object.freeze([
  { id: 'any-interactive', label: 'Any Interactive', shortLabel: 'Interactive' },
  { id: 'sound-music-book', label: 'Sound & Musical', shortLabel: 'Sound' },
  { id: 'lift-the-flap', label: 'Lift-the-Flap', shortLabel: 'Flap' },
  { id: 'slide-and-see', label: 'Slide-and-See / Sliders', shortLabel: 'Slider' },
  { id: 'touch-and-feel', label: 'Sensory / Touch & Feel', shortLabel: 'Sensory' },
  { id: 'search-and-find', label: 'Peek-Through & I-Spy', shortLabel: 'Peek-Through' },
  { id: 'pop-up', label: 'Pop-Up', shortLabel: 'Pop-Up' },
  { id: 'puppet-tabbed', label: 'Puppet, Bath & Tabbed', shortLabel: 'Puppet/Tabbed' },
]);

/**
 * Family media/memories filter pills.
 * @type {ReadonlyArray<{ id: 'comments' | 'voice' | 'images', label: string }>}
 */
export const MEDIA_MEMORY_OPTIONS = Object.freeze([
  { id: 'comments', label: 'Comments / Notes' },
  { id: 'voice', label: 'Voice Notes' },
  { id: 'images', label: 'Note Photos' },
]);

/**
 * Description completeness filter options.
 * @type {ReadonlyArray<{ id: 'all' | 'has-description' | 'missing-description', label: string }>}
 */
export const DESCRIPTION_FILTER_OPTIONS = Object.freeze([
  { id: 'all', label: 'Any Description' },
  { id: 'has-description', label: 'Has Description' },
  { id: 'missing-description', label: 'Needs Description' },
]);

/**
 * Star rating source selector options.
 * @type {ReadonlyArray<{ id: 'any' | 'yours' | 'google-books' | 'open-library', label: string }>}
 */
export const RATING_SOURCE_OPTIONS = Object.freeze([
  { id: 'any', label: 'Yours or Community' },
  { id: 'yours', label: 'Your Family Stars' },
  { id: 'google-books', label: 'Google Books' },
  { id: 'open-library', label: 'Open Library' },
]);

/**
 * Minimum star threshold options.
 * @type {ReadonlyArray<{ value: number, label: string }>}
 */
export const MIN_STAR_OPTIONS = Object.freeze([
  { value: 0, label: 'Any' },
  { value: 3, label: '3+ ★' },
  { value: 4, label: '4+ ★' },
  { value: 4.5, label: '4.5+ ★' },
]);

/**
 * Useful family curation / completeness highlight toggles.
 * @type {ReadonlyArray<{ id: 'in-series' | 'has-cover' | 'missing-cover' | 'unrated-by-us' | 'family-memories', label: string }>}
 */
export const BOOK_HIGHLIGHT_OPTIONS = Object.freeze([
  { id: 'in-series', label: 'Part of a Series' },
  { id: 'family-memories', label: 'Any Note, Voice or Photo' },
  { id: 'has-cover', label: 'Has Cover Image' },
  { id: 'missing-cover', label: 'Missing Cover Image' },
  { id: 'unrated-by-us', label: 'Unrated by Us' },
]);

/**
 * Interactive tag/keyword matching map per category.
 * @type {Record<string, { tags: string[], pattern: RegExp }>}
 */
const INTERACTIVE_MATCHERS = {
  'sound-music-book': {
    tags: ['sound-music-book', 'sound-book'],
    pattern:
      /\b(sound book|noisy|noises|musical book|press and listen|push the button|audio button|libro sonoro|sonoro|suoni|musica|sonidos)\b/i,
  },
  'lift-the-flap': {
    tags: ['lift-the-flap'],
    pattern: /\b(lift-the-flap|lift the flap|flaps?|peek-a-boo flap|solapas?|alette|finestrelle)\b/i,
  },
  'slide-and-see': {
    tags: ['slide-and-see'],
    pattern:
      /\b(slide-and-see|slide and see|sliders?|push and pull|push-pull|sliding|deslizante|scorrevoli)\b/i,
  },
  'touch-and-feel': {
    tags: ['touch-and-feel', 'sensory'],
    pattern:
      /\b(touch-and-feel|touch and feel|sensory|textures?|textured|feely|fuzzy|tactile|tattile|sensorial|texturas?)\b/i,
  },
  'search-and-find': {
    tags: ['search-and-find', 'peek-through'],
    pattern:
      /\b(peek-through|peek through|peek-a-boo|search-and-find|search and find|i-spy|i spy|look and find|die-cut|cut-out|troquel|buchi|cerca e trova|busca y encuentra)\b/i,
  },
  'pop-up': {
    tags: ['pop-up'],
    pattern: /\b(pop-up|pop up|desplegable|tridimensionale)\b/i,
  },
  'puppet-tabbed': {
    tags: ['puppet-book', 'bath-book', 'tabbed-book'],
    pattern:
      /\b(finger puppet|hand puppet|puppet book|bath book|waterproof book|tabbed|shaped pages|marioneta|bagnetto)\b/i,
  },
};

/**
 * Checks whether a book has family comments/quotes/reading notes.
 * @param {import('../../types/models.js').Book} book
 * @returns {boolean}
 */
export function bookHasComments(book) {
  if (typeof book?.notes === 'string' && book.notes.trim().length > 0) return true;
  if (Array.isArray(book?.bookNotes)) {
    return book.bookNotes.some((n) => typeof n?.text === 'string' && n.text.trim().length > 0);
  }
  return false;
}

/**
 * Checks whether a book has one or more voice/audio recordings.
 * @param {import('../../types/models.js').Book} book
 * @returns {boolean}
 */
export function bookHasVoiceNotes(book) {
  return Array.isArray(book?.recordings) && book.recordings.length > 0;
}

/**
 * Checks whether a book has attached photo memories on its notes.
 * @param {import('../../types/models.js').Book} book
 * @returns {boolean}
 */
export function bookHasAttachedImages(book) {
  if (!Array.isArray(book?.bookNotes)) return false;
  return book.bookNotes.some(
    (n) => typeof n?.imageDataUrl === 'string' && n.imageDataUrl.trim().length > 0
  );
}

/**
 * Checks whether a book has a non-empty catalog or custom description.
 * @param {import('../../types/models.js').Book} book
 * @returns {boolean}
 */
export function bookHasDescription(book) {
  return typeof book?.description === 'string' && book.description.trim().length > 0;
}

/**
 * Checks whether a book belongs to a series/collection.
 * @param {import('../../types/models.js').Book} book
 * @returns {boolean}
 */
export function bookIsInSeries(book) {
  if (typeof book?.seriesName === 'string' && book.seriesName.trim().length > 0) return true;
  return Boolean(extractSeriesNameFromTitle(book?.title));
}

/**
 * Checks whether a book matches a specific interactive/sensory category (or any interactive feature).
 * Evaluates both canonical tags and normalized title/description/category text.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {string} featureId
 * @returns {boolean}
 */
export function matchesInteractiveFeature(book, featureId) {
  if (!book || !featureId) return false;
  const tagsLower = new Set((book.tags || []).map((t) => String(t).trim().toLowerCase()));
  const textCorpus = stripDiacritics(
    [
      book.title || '',
      book.description || '',
      book.readingLevelHint || '',
      ...(book.categories || []),
    ].join(' ')
  ).toLowerCase();

  if (featureId === 'any-interactive') {
    if (tagsLower.has('interactive')) return true;
    return Object.keys(INTERACTIVE_MATCHERS).some((key) => matchesInteractiveFeature(book, key));
  }

  const matcher = INTERACTIVE_MATCHERS[/** @type {keyof typeof INTERACTIVE_MATCHERS} */ (featureId)];
  if (!matcher) return false;
  if (matcher.tags.some((slug) => tagsLower.has(slug))) return true;
  return matcher.pattern.test(textCorpus);
}

/**
 * Resolves the effective rating provider ('google-books' | 'open-library' | null) for community stars.
 * @param {import('../../types/models.js').Book} book
 * @returns {'google-books' | 'open-library' | null}
 */
export function resolveBookCommunityRatingProvider(book) {
  if (typeof book?.averageRating !== 'number' || book.averageRating <= 0) return null;
  if (book.averageRatingProvider === 'google-books' || book.averageRatingProvider === 'open-library') {
    return book.averageRatingProvider;
  }
  const hasGb = (book.sources || []).some((s) => s?.provider === 'google-books');
  const hasOl = (book.sources || []).some((s) => s?.provider === 'open-library');
  if (hasGb && !hasOl) return 'google-books';
  if (hasOl && !hasGb) return 'open-library';
  if (hasGb) return 'google-books';
  if (hasOl) return 'open-library';
  return null;
}

/**
 * Checks whether a book passes the user's star-rating and rating-source filter.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{
 *   minStars: number,
 *   ratingSource: 'any' | 'yours' | 'google-books' | 'open-library',
 *   profileId?: string | null
 * }} options
 * @returns {boolean}
 */
export function matchesStarRatingFilter(book, { minStars, ratingSource, profileId }) {
  const threshold = Number(minStars) || 0;
  if (threshold <= 0 && ratingSource === 'any') return true;

  const userRating = getBookUserRating(book, profileId);
  const communityRating =
    typeof book?.averageRating === 'number' && book.averageRating > 0 ? book.averageRating : 0;
  const communityProvider = resolveBookCommunityRatingProvider(book);

  if (ratingSource === 'yours') {
    if (userRating <= 0) return false;
    return threshold <= 0 ? true : userRating >= threshold;
  }

  if (ratingSource === 'google-books') {
    if (communityRating <= 0 || communityProvider !== 'google-books') return false;
    return threshold <= 0 ? true : communityRating >= threshold;
  }

  if (ratingSource === 'open-library') {
    if (communityRating <= 0 || communityProvider !== 'open-library') return false;
    return threshold <= 0 ? true : communityRating >= threshold;
  }

  // 'any' source: prefer explicit family rating when present, otherwise use community rating
  const effectiveRating = userRating > 0 ? userRating : communityRating;
  return effectiveRating >= threshold;
}

/**
 * Computes a single numeric rating score used for sorting by Highest Rated.
 * @param {import('../../types/models.js').Book} book
 * @param {string | null | undefined} profileId
 * @returns {number}
 */
export function resolveSortableBookRating(book, profileId) {
  const userRating = getBookUserRating(book, profileId);
  if (userRating > 0) return userRating;
  return typeof book?.averageRating === 'number' && book.averageRating > 0
    ? book.averageRating
    : 0;
}
