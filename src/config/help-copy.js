/**
 * @fileoverview Centralized plain-language field help definitions and first-run Google Books welcome modal state helpers.
 */

export const WELCOME_BOOKS_MODAL_DISMISSED_KEY = 'lr_welcome_books_setup_dismissed_v1';

export const GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL =
  'https://console.cloud.google.com/apis/credentials';

/**
 * Plain-language field definitions written for parents curating family book shelves.
 * @type {Record<string, { title: string, body: string }>}
 */
export const FIELD_HELP_COPY = {
  swapDays: {
    title: 'Swap Cycle',
    body: 'How many days this shelf stays out before Swap Day reminds you to refresh the books. Most families rotate every 7 to 14 days.',
  },
  cooldownDays: {
    title: 'Cooldown',
    body: 'How many days a book rests in the storage box after being on a shelf before it is auto-picked again. Tip: set Cooldown longer than Swap Cycle (for example, 14d swap and 28d cooldown) so consecutive shelves feel genuinely fresh.',
  },
  seed: {
    title: 'Deterministic Seed',
    body: 'Optional repeatable shuffle word (such as "winter-2026"). Using the same seed with the same books always produces the exact same shelf; leave blank or change it for a fresh mix.',
  },
  objective: {
    title: 'Shelf Theme / Objective',
    body: 'Optional plain-English note describing what this shelf is for (such as "Hardcover + cozy winter" or "Bedtime calm"). Keywords here also guide book matching.',
  },
  bookCount: {
    title: 'Books on Shelf',
    body: 'Target number of books placed face-out on this shelf at once. Keeping 4 to 8 books out makes covers inviting without overwhelming young readers.',
  },
  varietyMix: {
    title: 'Enforce Variety',
    body: 'Spreads shelf picks across different authors, formats, and topics instead of grouping several books by the same author together.',
  },
  suggestedStart: {
    title: 'Suggested Start Date',
    body: 'Optional annual month and day when this seasonal or cultural collection begins. Leave as Evergreen if the collection can be used any time of year.',
  },
  defaultRotationSize: {
    title: 'Books per Rotation',
    body: 'Default number of books placed on each new shelf generated for this reader profile.',
  },
  presetDaysBefore: {
    title: 'Show Reminder in Advance',
    body: 'How many days before a preset’s annual start date its gentle reminder appears on Home and Rotations so you have time to set up the shelf.',
  },
  presetDaysAfter: {
    title: 'Keep Unactioned Reminder',
    body: 'How many days after the start date an unactioned preset reminder remains visible (shown as "Suggested Xd ago") until you apply or dismiss it.',
  },
  staleBookDays: {
    title: 'Stale Book Spotlight Days',
    body: 'Highlights books sitting on the active shelf for at least this many days without being marked as read, nudging you to read them together or swap in something fresh from the box.',
  },
  coverUsageAdornos: {
    title: 'Cover Status Adornos',
    body: 'Places compact frosted icon badges on the bottom-left of Library book covers for active shelf books, read status, cooldown days remaining, or unrotated titles so status stays clear on small phone screens without relying on long text.',
  },
};

/**
 * Resolves browser localStorage safely when available.
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} [customStorage]
 * @returns {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null}
 */
function resolveStorage(customStorage) {
  if (customStorage !== undefined) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch (_) {}
  return null;
}

/**
 * Returns true if the user has already dismissed the startup Google Books setup welcome dialog.
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} [customStorage]
 * @returns {boolean}
 */
export function isWelcomeBooksModalDismissed(customStorage) {
  const store = resolveStorage(customStorage);
  if (!store) return false;
  try {
    return store.getItem(WELCOME_BOOKS_MODAL_DISMISSED_KEY) === '1';
  } catch (_) {
    return false;
  }
}

/**
 * Persists or clears the startup Google Books welcome modal dismissal flag.
 * @param {boolean} dismissed
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null} [customStorage]
 */
export function setWelcomeBooksModalDismissed(dismissed, customStorage) {
  const store = resolveStorage(customStorage);
  if (!store) return;
  try {
    if (dismissed) {
      store.setItem(WELCOME_BOOKS_MODAL_DISMISSED_KEY, '1');
    } else {
      store.removeItem(WELCOME_BOOKS_MODAL_DISMISSED_KEY);
    }
  } catch (_) {}
}

/**
 * Determines whether the app should automatically pop up the Google Books setup welcome modal on startup.
 *
 * @param {{
 *   googleBooksKeyStatus: 'unknown' | 'configured' | 'shared-quota' | 'static-host',
 *   deviceBooksProxyUrl?: string,
 *   googleBooksEnabled?: boolean,
 *   storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
 * }} params
 * @returns {boolean}
 */
export function shouldAutoShowWelcomeBooksModal({
  googleBooksKeyStatus,
  deviceBooksProxyUrl = '',
  googleBooksEnabled = true,
  storage,
}) {
  if (!googleBooksEnabled) return false;
  if (String(deviceBooksProxyUrl || '').trim() !== '') return false;
  if (googleBooksKeyStatus !== 'shared-quota' && googleBooksKeyStatus !== 'static-host') {
    return false;
  }
  return !isWelcomeBooksModalDismissed(storage);
}
