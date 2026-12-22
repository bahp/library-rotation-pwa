/**
 * @fileoverview Matches online catalog BookCandidates against books already in the family library
 * by ISBN-13, ISBN-10, or normalized title + primary author stem.
 */

import { stripDiacritics } from '../tagging/rule-tagger.js';
import {
  getBookTagSlugs,
  normalizeBookLanguageList,
  normalizeCollectionStatus,
} from '../../types/models.js';
import { isBookDiscardedForProfile } from '../tagging/discovery-engine.js';

/**
 * Returns true only when both records declare at least one language and share none.
 * Missing language on either side does NOT block deduplication.
 * @param {unknown} rawA
 * @param {unknown} rawB
 * @returns {boolean}
 */
export function hasConflictingLanguages(rawA, rawB) {
  const langsA = normalizeBookLanguageList(rawA);
  const langsB = normalizeBookLanguageList(rawB);
  if (langsA.length === 0 || langsB.length === 0) return false;
  const setA = new Set(langsA);
  return !langsB.some((lang) => setA.has(lang));
}

/**
 * Normalizes an ISBN string to bare uppercase alphanumeric digits.
 * @param {unknown} raw
 * @returns {string}
 */
function normalizeBareIsbn(raw) {
  return String(raw || '')
    .replace(/[^0-9Xx]/g, '')
    .toUpperCase();
}

/**
 * Normalizes a book title stem for loose deduplication against online catalog candidates.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeTitleStem(raw) {
  return stripDiacritics(String(raw || ''))
    .toLowerCase()
    .split(':')[0]
    .split('(')[0]
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Extracts a normalized primary author last name (excluding 'Unknown Author').
 * @param {string[] | undefined} authors
 * @returns {string}
 */
function extractAuthorLastName(authors) {
  if (!Array.isArray(authors) || authors.length === 0) return '';
  const first = stripDiacritics(String(authors[0] || ''))
    .toLowerCase()
    .trim();
  if (!first || first === 'unknown author' || first === 'unknown') return '';
  const parts = first.replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/);
  return parts[parts.length - 1] || '';
}

/**
 * Checks whether a saved book belongs to the user's personal library
 * (Owned, Loan, or Wishlist) rather than auto-saved Discovery ('interested') suggestions
 * or discarded items.
 *
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @param {string | null | undefined} [activeProfileId]
 * @returns {boolean}
 */
export function isPersonalLibraryBook(book, activeProfileId) {
  if (!book) return false;
  const status = normalizeCollectionStatus(book.collectionStatus);
  if (status === 'interested') return false;
  if (isBookDiscardedForProfile(book, activeProfileId)) return false;
  return true;
}

/**
 * Finds the matching saved Book in the user's catalog for an online BookCandidate, if any.
 * Checks ISBN-13, ISBN-10, and finally normalized title + author surname.
 *
 * @param {import('./normalizer.js').BookCandidate | null | undefined} candidate
 * @param {import('../../types/models.js').Book[] | null | undefined} books
 * @returns {import('../../types/models.js').Book | null}
 */
export function findMatchingLibraryBook(candidate, books) {
  if (!candidate || !Array.isArray(books) || books.length === 0) return null;

  const cand13 = String(candidate.isbn13 || '').replace(/[^0-9]/g, '');
  const cand10 = String(candidate.isbn10 || '')
    .replace(/[^0-9Xx]/g, '')
    .toUpperCase();

  if (cand13 || cand10) {
    for (const book of books) {
      const b13 = String(book.isbn13 || '').replace(/[^0-9]/g, '');
      const b10 = String(book.isbn10 || '')
        .replace(/[^0-9Xx]/g, '')
        .toUpperCase();
      if (cand13 && b13 && cand13 === b13) return book;
      if (cand10 && b10 && cand10 === b10) return book;
    }
  }

  const candTitle = normalizeTitleStem(candidate.title);
  if (!candTitle || candTitle.length < 3) return null;
  const candAuthorLast = extractAuthorLastName(candidate.authors);

  for (const book of books) {
    const bookTitle = normalizeTitleStem(book.title);
    if (!bookTitle || bookTitle !== candTitle) continue;
    if (hasConflictingLanguages(candidate.language, book.language)) continue;

    const bookAuthorLast = extractAuthorLastName(book.authors);
    // Require matching author surname when both records have an author
    if (candAuthorLast && bookAuthorLast) {
      if (candAuthorLast === bookAuthorLast) return book;
      continue;
    }
    // If author metadata is absent on one side, allow exact multi-word title match
    if (candTitle.includes(' ') || candTitle.length >= 10) {
      return book;
    }
  }

  return null;
}

/**
 * Builds an O(1) lookup matcher over canonical Bunko Catalog records (`catalog_books`)
 * so search views and Discovery auto-save can deduplicate external API results without
 * hiding different-language editions of the same work.
 *
 * @param {Array<Record<string, any>> | null | undefined} catalogRecords
 */
export function createCatalogMatcher(catalogRecords) {
  /** @type {Set<string>} */
  const isbnSet = new Set();
  /** @type {Set<string>} */
  const bookKeySet = new Set();
  /** @type {Set<string>} */
  const sourceIdSet = new Set();
  /** @type {Map<string, Array<{ authorLast: string, language: string }>>} */
  const byTitle = new Map();

  if (Array.isArray(catalogRecords)) {
    for (const rec of catalogRecords) {
      if (!rec) continue;
      const isbn13 = normalizeBareIsbn(rec.isbn_13 || rec.isbn13);
      const isbn10 = normalizeBareIsbn(rec.isbn_10 || rec.isbn10);
      if (isbn13) isbnSet.add(isbn13);
      if (isbn10) isbnSet.add(isbn10);

      const bookKey = String(rec.book_key || '').trim();
      if (bookKey) bookKeySet.add(bookKey);

      if (rec.source && rec.id) {
        sourceIdSet.add(`${rec.source}:${rec.id}`);
      }
      if (Array.isArray(rec.sources)) {
        for (const s of rec.sources) {
          if (s?.provider && s?.externalId) {
            sourceIdSet.add(`${s.provider}:${s.externalId}`);
          }
        }
      }

      const stem = normalizeTitleStem(rec.title);
      if (stem && stem.length >= 3) {
        const entry = {
          authorLast: extractAuthorLastName(rec.authors),
          language: String(rec.language || ''),
        };
        const list = byTitle.get(stem);
        if (list) {
          list.push(entry);
        } else {
          byTitle.set(stem, [entry]);
        }
      }
    }
  }

  return {
    /**
     * Returns true if the given BookCandidate / Book already matches an entry
     * in the indexed Bunko Catalog (respecting language differences on title matches).
     * @param {Record<string, any> | null | undefined} candidate
     * @returns {boolean}
     */
    hasMatch(candidate) {
      if (!candidate) return false;
      const isbn13 = normalizeBareIsbn(candidate.isbn13 || candidate.isbn_13);
      const isbn10 = normalizeBareIsbn(candidate.isbn10 || candidate.isbn_10);
      if (isbn13 && isbnSet.has(isbn13)) return true;
      if (isbn10 && isbnSet.has(isbn10)) return true;

      const bookKey = String(candidate.book_key || '').trim();
      if (bookKey && bookKeySet.has(bookKey)) return true;

      if (Array.isArray(candidate.sources)) {
        for (const s of candidate.sources) {
          if (s?.provider && s?.externalId && sourceIdSet.has(`${s.provider}:${s.externalId}`)) {
            return true;
          }
        }
      }

      const stem = normalizeTitleStem(candidate.title);
      if (!stem || stem.length < 3) return false;
      const entries = byTitle.get(stem);
      if (!entries || entries.length === 0) return false;

      const candAuthorLast = extractAuthorLastName(candidate.authors);
      for (const entry of entries) {
        if (hasConflictingLanguages(candidate.language, entry.language)) continue;
        if (candAuthorLast && entry.authorLast) {
          if (candAuthorLast === entry.authorLast) return true;
          continue;
        }
        if (stem.includes(' ') || stem.length >= 10) {
          return true;
        }
      }
      return false;
    },
  };
}

/**
 * Searches saved books that actually belong to the user's personal library
 * (Owned, Loan, Wishlist), excluding Discovery ('interested') suggestions
 * so queried external results never duplicate into "In Your Library".
 *
 * @param {import('../../types/models.js').Book[] | null | undefined} books
 * @param {string} rawQuery
 * @param {{ activeProfileId?: string | null, limit?: number }} [options]
 * @returns {import('../../types/models.js').Book[]}
 */
export function filterPersonalLibraryMatches(books, rawQuery, options = {}) {
  const trimmed = String(rawQuery || '').trim().toLowerCase();
  if (!trimmed || !Array.isArray(books) || books.length === 0) return [];
  const limit = Number.isFinite(options.limit) ? Number(options.limit) : 6;
  const digitsOnly = trimmed.replace(/[^0-9x]/g, '');

  return books
    .filter((book) => {
      if (!isPersonalLibraryBook(book, options.activeProfileId)) return false;
      if (book.title && book.title.toLowerCase().includes(trimmed)) return true;
      if (Array.isArray(book.authors) && book.authors.some((a) => a.toLowerCase().includes(trimmed))) {
        return true;
      }
      if (getBookTagSlugs(book).some((slug) => slug.includes(trimmed))) {
        return true;
      }
      if (book.publisher && book.publisher.toLowerCase().includes(trimmed)) return true;
      if (digitsOnly.length >= 4) {
        if (book.isbn13 && book.isbn13.toLowerCase().includes(digitsOnly)) return true;
        if (book.isbn10 && book.isbn10.toLowerCase().includes(digitsOnly)) return true;
      }
      return false;
    })
    .slice(0, limit);
}

/**
 * Classifies an online catalog candidate against the user's catalog.
 * Prioritizes personal library books (Owned/Loan/Wishlist) over Discovery ('interested')
 * entries, and treats Discovery-only matches as not yet owned (`isInPersonalLibrary: false`)
 * while retaining `matchedStatus: 'interested'` so the Discovery badge still shows.
 *
 * @param {import('./normalizer.js').BookCandidate} candidate
 * @param {import('../../types/models.js').Book[] | null | undefined} books
 * @param {string | null | undefined} [activeProfileId]
 */
export function matchOnlineCatalogEntry(candidate, books, activeProfileId) {
  if (!candidate || !Array.isArray(books) || books.length === 0) {
    return {
      candidate,
      matchedBook: null,
      matchedStatus: /** @type {import('../../types/models.js').CollectionStatus | null} */ (null),
      isInPersonalLibrary: false,
    };
  }

  const personalBooks = books.filter((b) => isPersonalLibraryBook(b, activeProfileId));
  const personalMatch = findMatchingLibraryBook(candidate, personalBooks);
  if (personalMatch) {
    return {
      candidate,
      matchedBook: personalMatch,
      matchedStatus: normalizeCollectionStatus(personalMatch.collectionStatus),
      isInPersonalLibrary: true,
    };
  }

  const discoveryMatch = findMatchingLibraryBook(candidate, books);
  const discoveryStatus = discoveryMatch
    ? normalizeCollectionStatus(discoveryMatch.collectionStatus)
    : null;

  return {
    candidate,
    matchedBook: discoveryMatch,
    matchedStatus: discoveryStatus,
    isInPersonalLibrary: false,
  };
}

