/**
 * @fileoverview Client-safe catalog search & intake route query parser.
 */

import { normalizeIsbn } from '../../types/models.js';

/**
 * @typedef {'scanner' | 'search' | 'isbn' | 'manual'} IntakeTab
 */

/**
 * Classifies a unified Search/ISBN query into either a verified ISBN lookup, an invalid-checksum ISBN attempt,
 * or a general title/author/keyword catalog search.
 *
 * @param {string} rawQuery
 * @param {string} [rawAuthor]
 * @returns {
 *   | { mode: 'empty' }
 *   | { mode: 'isbn', isbn13: string, rawIsbn: string }
 *   | { mode: 'invalid-isbn', rawIsbn: string, error: string }
 *   | { mode: 'search', query: string, author: string }
 * }
 */
export function parseUnifiedCatalogQuery(rawQuery, rawAuthor = '') {
  const trimmedQuery = String(rawQuery || '').trim();
  const trimmedAuthor = String(rawAuthor || '').trim();

  if (!trimmedQuery && !trimmedAuthor) {
    return { mode: 'empty' };
  }

  // Only treat as direct ISBN lookup when author filter is blank and input looks like ISBN digits/hyphens/prefix
  if (!trimmedAuthor) {
    const withoutPrefix = trimmedQuery.replace(/^isbn(?:-1[03])?\s*:?\s*/i, '').trim();
    const compact = withoutPrefix.replace(/[-\s]/g, '');
    if (/^\d{9}[\dXx]$/.test(compact) || /^\d{13}$/.test(compact)) {
      const checked = normalizeIsbn(withoutPrefix);
      if (checked.valid) {
        return {
          mode: 'isbn',
          isbn13: checked.isbn13,
          rawIsbn: withoutPrefix,
        };
      }
      return {
        mode: 'invalid-isbn',
        rawIsbn: withoutPrefix,
        error: checked.error || 'Invalid ISBN check digit — verify the 10 or 13 printed digits.',
      };
    }
  }

  return {
    mode: 'search',
    query: trimmedQuery,
    author: trimmedAuthor,
  };
}

/**
 * Resolves the target intake tab and camera scan mode when navigating to `#/scan`.
 *
 * @param {URLSearchParams | null | undefined} [params]
 * @returns {{ intakeTab: IntakeTab, scanMode: import('../../types/models.js').ScanMode }}
 */
export function resolveScanEntryState(params) {
  const modeParam = params ? params.get('mode') : null;
  const tabParam = params ? params.get('tab') : null;

  /** @type {import('../../types/models.js').ScanMode} */
  const scanMode =
    modeParam === 'barcode' || modeParam === 'isbn-ocr' || modeParam === 'cover'
      ? modeParam
      : 'barcode';

  /** @type {IntakeTab} */
  const intakeTab =
    tabParam === 'search' ||
    tabParam === 'isbn' ||
    tabParam === 'manual' ||
    tabParam === 'scanner'
      ? tabParam
      : 'scanner';

  return { intakeTab, scanMode };
}
