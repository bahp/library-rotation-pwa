/**
 * @fileoverview Rotation History / "Cooldown" Log, Stale Book Spotlight detection & UI banner,
 * and structured per-book usage digests for parents and optional AI enrichment tools.
 *
 * Pure, deterministic helpers with zero DOM or network side effects.
 */

import { isBookLovedForProfile, isBookRotatable } from '../../types/models.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Clamps the Stale Book Spotlight threshold into a sensible parent-configurable window (`3..60` days).
 * @param {unknown} raw
 * @param {number} [fallback]
 * @returns {number}
 */
export function normalizeStaleBookDays(raw, fallback = 10) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(3, Math.min(60, Math.trunc(num)));
}

/**
 * Safely parses a date/timestamp input into epoch milliseconds, or `null` if invalid.
 * @param {Date | string | number | null | undefined} value
 * @returns {number | null}
 */
function toEpochMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Formats an ISO timestamp into a short, readable calendar date (`Oct 30` or `Oct 30, 2025` if another year).
 * @param {string | undefined} iso
 * @param {Date | string | number} [referenceDate]
 * @returns {string}
 */
export function formatShortShelfDate(iso, referenceDate = new Date()) {
  const ms = toEpochMs(iso);
  if (ms === null) return '';
  const target = new Date(ms);
  const refMs = toEpochMs(referenceDate) ?? Date.now();
  const ref = new Date(refMs);
  const sameYear = target.getUTCFullYear() === ref.getUTCFullYear();
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthLabel = months[target.getUTCMonth()] || 'Jan';
  const day = target.getUTCDate();
  return sameYear ? `${monthLabel} ${day}` : `${monthLabel} ${day}, ${target.getUTCFullYear()}`;
}

/**
 * Formats a book's `lastReadAt` timestamp into a clear, human-readable label for the
 * floating Home preview bar:
 * - Same day -> "Last read today"
 * - 1..13 days ago -> "Last read 3d ago"
 * - 14+ days ago -> "Last read 13 May 2025"
 *
 * @param {string | undefined} iso
 * @param {Date | string | number} [referenceDate]
 * @returns {string}
 */
export function formatLastReadPillLabel(iso, referenceDate = new Date()) {
  if (!iso || typeof iso !== 'string') return 'Last read';
  const trimmed = iso.trim();
  if (!trimmed) return 'Last read';

  let target;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    target = new Date(y, m - 1, d);
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return 'Last read';
    target = parsed;
  }

  const refRaw = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const ref = Number.isNaN(refRaw.getTime()) ? new Date() : refRaw;

  const startOfToday = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / DAY_MS);

  if (diffDays <= 0) return 'Last read today';
  if (diffDays < 14) return `Last read ${diffDays}d ago`;

  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const day = target.getDate();
  const monthShort = months[target.getMonth()] || 'Jan';
  const year = target.getFullYear();
  return `Last read ${day} ${monthShort} ${year}`;
}

/**
 * Records a lightweight Rotation History / Cooldown log entry on every book placed onto a shelf.
 * Preserves any legacy `lastRotatedAt` timestamp as the prior entry so existing books retain history,
 * increments `rotationCount`, and bounds `rotationHistory` to `maxEntries` (newest first).
 *
 * @param {import('../../types/models.js').Book[]} books
 * @param {string[]} rotatedBookIds
 * @param {{
 *   rotatedAt: string,
 *   rotationId?: string,
 *   profileId?: string,
 *   maxEntries?: number
 * }} context
 * @returns {import('../../types/models.js').Book[]}
 */
export function recordBooksRotated(books, rotatedBookIds, context) {
  const idSet = new Set((rotatedBookIds || []).filter(Boolean));
  if (idSet.size === 0) return books;

  const { rotatedAt, rotationId, profileId, maxEntries = 12 } = context;

  return books.map((book) => {
    if (!idSet.has(book.id)) return book;

    const existingLog = Array.isArray(book.rotationHistory)
      ? book.rotationHistory.filter((entry) => entry && typeof entry.rotatedAt === 'string')
      : [];

    // Seed baseline entry if book previously had `lastRotatedAt` before structured history existed
    const seededLog =
      existingLog.length === 0 && book.lastRotatedAt
        ? [{ rotatedAt: book.lastRotatedAt }]
        : existingLog;

    const head = seededLog[0];
    const isDuplicateStamp =
      head &&
      head.rotatedAt === rotatedAt &&
      (head.rotationId || '') === (rotationId || '');

    const nextEntry = {
      rotatedAt,
      ...(rotationId ? { rotationId } : {}),
      ...(profileId ? { profileId } : {}),
    };

    const nextHistory = isDuplicateStamp
      ? seededLog.slice(0, maxEntries)
      : [nextEntry, ...seededLog].slice(0, maxEntries);

    const priorCount =
      typeof book.rotationCount === 'number' && book.rotationCount >= 0
        ? book.rotationCount
        : seededLog.length;

    return {
      ...book,
      lastRotatedAt: rotatedAt,
      rotationCount: isDuplicateStamp ? Math.max(1, priorCount) : priorCount + 1,
      rotationHistory: nextHistory,
    };
  });
}

/**
 * Builds or updates the `slotAddedAt` timestamp map for books currently on a rotation shelf.
 * Preserves existing slot timestamps for books that remained on the shelf while assigning `nowIso`
 * to newly added/replaced books.
 *
 * @param {Record<string, string> | undefined} previousSlotAddedAt
 * @param {string[]} nextBookIds
 * @param {string} nowIso
 * @param {{ resetAll?: boolean, fallbackStartIso?: string }} [options]
 * @returns {Record<string, string>}
 */
export function syncRotationSlotAddedAt(
  previousSlotAddedAt,
  nextBookIds,
  nowIso,
  options = {}
) {
  const prev = previousSlotAddedAt && typeof previousSlotAddedAt === 'object' ? previousSlotAddedAt : {};
  /** @type {Record<string, string>} */
  const next = {};
  for (const id of nextBookIds) {
    if (!id) continue;
    if (options.resetAll) {
      next[id] = nowIso;
    } else if (typeof prev[id] === 'string' && prev[id]) {
      next[id] = prev[id];
    } else {
      next[id] = options.fallbackStartIso || nowIso;
    }
  }
  return next;
}

/**
 * Counts how many rotations for a given profile were created/activated AFTER this book was last
 * placed on a shelf for that profile (or across all shelves).
 * Used to boost books that haven't been out for the last 2–3+ rotations.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {import('../../types/models.js').RotationList[]} rotations
 * @param {string | undefined} profileId
 * @returns {number | null} `null` if never rotated on any shelf; `0` if on the latest rotation; `1+` otherwise
 */
export function countRotationsSinceLastSeen(book, rotations = [], profileId) {
  const relevantRotations = (rotations || [])
    .filter((r) => !profileId || r.profileId === profileId)
    .slice()
    .sort((a, b) => {
      const aMs = toEpochMs(a.activatedAt || a.createdAt) ?? 0;
      const bMs = toEpochMs(b.activatedAt || b.createdAt) ?? 0;
      return bMs - aMs;
    });

  if (relevantRotations.length === 0) {
    return book.lastRotatedAt ? 0 : null;
  }

  const indexInProfileRotations = relevantRotations.findIndex((r) =>
    Array.isArray(r.bookIds) && r.bookIds.includes(book.id)
  );
  if (indexInProfileRotations !== -1) {
    return indexInProfileRotations;
  }

  // Fallback to `lastRotatedAt` vs rotation start dates when older rotations were deleted
  const lastRotMs = toEpochMs(book.lastRotatedAt);
  if (lastRotMs === null) {
    return null;
  }

  let newerCount = 0;
  for (const rot of relevantRotations) {
    const rotMs = toEpochMs(rot.activatedAt || rot.createdAt);
    if (rotMs !== null && rotMs > lastRotMs + 1000) {
      newerCount += 1;
    }
  }
  return newerCount;
}

/**
 * Computes a complete, parent-readable and machine-structured usage summary for a single book.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{
 *   profiles?: import('../../types/models.js').ChildProfile[],
 *   rotations?: import('../../types/models.js').RotationList[],
 *   activeProfile?: import('../../types/models.js').ChildProfile | null,
 *   activeRotation?: import('../../types/models.js').RotationList | null,
 *   cooldownDays?: number,
 *   staleBookDays?: number,
 *   referenceDate?: Date | string | number
 * }} [context]
 */
export function computeBookUsageSummary(book, context = {}) {
  const profiles = context.profiles || [];
  const rotations = context.rotations || [];
  const activeProfile = context.activeProfile || profiles[0] || null;
  const activeRotation =
    context.activeRotation !== undefined
      ? context.activeRotation
      : activeProfile
        ? rotations.find((r) => r.profileId === activeProfile.id && r.status === 'active') || null
        : null;

  const nowMs = toEpochMs(context.referenceDate ?? new Date()) ?? Date.now();
  const effectiveCooldownDays = Math.max(
    0,
    context.cooldownDays ??
      activeRotation?.rules?.cooldownDays ??
      activeProfile?.cooldownDays ??
      14
  );
  const effectiveStaleDays = normalizeStaleBookDays(context.staleBookDays, 10);

  const isCurrentlyOnActiveShelf = Boolean(
    activeRotation && activeRotation.bookIds.includes(book.id)
  );
  const isReadInActiveShelf = Boolean(
    isCurrentlyOnActiveShelf &&
      activeRotation &&
      activeRotation.completedBookIds.includes(book.id)
  );
  const isPickedInActiveShelf = Boolean(
    isCurrentlyOnActiveShelf &&
      activeRotation &&
      Array.isArray(activeRotation.pickedBookIds) &&
      activeRotation.pickedBookIds.includes(book.id)
  );

  let daysOnActiveShelf = null;
  if (isCurrentlyOnActiveShelf && activeRotation) {
    const slotStartIso =
      activeRotation.slotAddedAt?.[book.id] ||
      activeRotation.activatedAt ||
      activeRotation.createdAt;
    const slotStartMs = toEpochMs(slotStartIso);
    daysOnActiveShelf =
      slotStartMs !== null ? Math.max(0, Math.floor((nowMs - slotStartMs) / DAY_MS)) : 0;
  }

  const isStaleUnreadOnShelf = Boolean(
    isCurrentlyOnActiveShelf &&
      !isReadInActiveShelf &&
      daysOnActiveShelf !== null &&
      daysOnActiveShelf >= effectiveStaleDays &&
      isBookRotatable(book)
  );

  const rotatable = isBookRotatable(book);
  const lastRotMs = toEpochMs(book.lastRotatedAt);
  const neverRotated = rotatable && lastRotMs === null && !isCurrentlyOnActiveShelf;
  const daysSinceLastRotated =
    lastRotMs !== null ? Math.max(0, Math.floor((nowMs - lastRotMs) / DAY_MS)) : null;

  const inCooldown = Boolean(
    !isCurrentlyOnActiveShelf &&
      effectiveCooldownDays > 0 &&
      daysSinceLastRotated !== null &&
      nowMs - (lastRotMs ?? 0) < effectiveCooldownDays * DAY_MS
  );
  const cooldownDaysRemaining =
    inCooldown && lastRotMs !== null
      ? Math.max(1, Math.ceil((effectiveCooldownDays * DAY_MS - (nowMs - lastRotMs)) / DAY_MS))
      : 0;

  const rotationsSinceLastOut = countRotationsSinceLastSeen(
    book,
    rotations,
    activeProfile?.id
  );

  const historyEntries = Array.isArray(book.rotationHistory) ? book.rotationHistory : [];
  const rotationCount =
    typeof book.rotationCount === 'number' && book.rotationCount > 0
      ? book.rotationCount
      : historyEntries.length > 0
        ? historyEntries.length
        : book.lastRotatedAt || isCurrentlyOnActiveShelf
          ? 1
          : 0;

  const readByProfiles = profiles.filter(
    (p) => Array.isArray(p.readHistoryBookIds) && p.readHistoryBookIds.includes(book.id)
  );
  const readByProfileIds = readByProfiles.map((p) => p.id);
  const readByProfileNames = readByProfiles.map((p) => p.name);
  const isReadByActiveProfile = Boolean(
    activeProfile && readByProfileIds.includes(activeProfile.id)
  );

  const isLongUnseen = Boolean(
    rotatable &&
      !isCurrentlyOnActiveShelf &&
      !inCooldown &&
      (neverRotated ||
        (daysSinceLastRotated !== null && daysSinceLastRotated >= Math.max(21, effectiveCooldownDays * 2)) ||
        (rotationsSinceLastOut !== null && rotationsSinceLastOut >= 2))
  );

  /** @type {'on-shelf' | 'never-rotated' | 'long-unseen' | 'fresh' | 'in-cooldown'} */
  let freshnessTier = 'fresh';
  if (isCurrentlyOnActiveShelf) {
    freshnessTier = 'on-shelf';
  } else if (neverRotated) {
    freshnessTier = 'never-rotated';
  } else if (inCooldown) {
    freshnessTier = 'in-cooldown';
  } else if (isLongUnseen) {
    freshnessTier = 'long-unseen';
  }

  let shortRecencyLabel = rotatable ? 'Ready from box' : '';
  let compactRecencyLabel = rotatable ? 'Ready from box' : '';
  if (isCurrentlyOnActiveShelf) {
    if (isPickedInActiveShelf && isReadInActiveShelf) {
      shortRecencyLabel =
        daysOnActiveShelf && daysOnActiveShelf > 0
          ? `On shelf ${daysOnActiveShelf}d · Picked & Read`
          : 'On shelf · Picked & Read';
      compactRecencyLabel =
        daysOnActiveShelf && daysOnActiveShelf > 0
          ? `On shelf ${daysOnActiveShelf}d · Read`
          : 'On shelf · Read';
    } else if (isPickedInActiveShelf) {
      shortRecencyLabel =
        daysOnActiveShelf && daysOnActiveShelf > 0
          ? `On shelf ${daysOnActiveShelf}d · Picked`
          : 'On shelf · Picked';
      compactRecencyLabel = shortRecencyLabel;
    } else if (isReadInActiveShelf) {
      shortRecencyLabel =
        daysOnActiveShelf && daysOnActiveShelf > 0
          ? `On shelf ${daysOnActiveShelf}d · Read`
          : 'On shelf · Read';
      compactRecencyLabel = shortRecencyLabel;
    } else if (isStaleUnreadOnShelf) {
      shortRecencyLabel = `On shelf ${daysOnActiveShelf}d · Unread`;
      compactRecencyLabel = `Shelf ${daysOnActiveShelf}d · Unread`;
    } else {
      shortRecencyLabel =
        daysOnActiveShelf && daysOnActiveShelf > 0
          ? `On shelf ${daysOnActiveShelf}d`
          : 'On shelf today';
      compactRecencyLabel = shortRecencyLabel;
    }
  } else if (neverRotated) {
    shortRecencyLabel = 'Never rotated';
    compactRecencyLabel = 'Never rotated';
  } else if (inCooldown) {
    shortRecencyLabel =
      daysSinceLastRotated === 0
        ? `Cooldown · ${cooldownDaysRemaining}d left`
        : `Last out ${daysSinceLastRotated}d ago · ${cooldownDaysRemaining}d cooldown`;
    compactRecencyLabel = `Cooldown · ${cooldownDaysRemaining}d left`;
  } else if (daysSinceLastRotated !== null) {
    const shortDate = formatShortShelfDate(book.lastRotatedAt, nowMs);
    shortRecencyLabel =
      daysSinceLastRotated === 0
        ? 'Rotated today'
        : daysSinceLastRotated >= 30 && shortDate
          ? `Last out ${shortDate} (${daysSinceLastRotated}d ago)`
          : `Last out ${daysSinceLastRotated}d ago`;
    compactRecencyLabel =
      daysSinceLastRotated === 0 ? 'Rotated today' : `Off shelf ${daysSinceLastRotated}d`;
  }

  return {
    lastRotatedAt: book.lastRotatedAt || null,
    daysSinceLastRotated,
    neverRotated,
    rotationCount,
    rotationsSinceLastOut,
    inCooldown,
    cooldownDaysRemaining,
    isCurrentlyOnActiveShelf,
    daysOnActiveShelf,
    isReadInActiveShelf,
    isPickedInActiveShelf,
    isStaleUnreadOnShelf,
    isLongUnseen,
    freshnessTier,
    shortRecencyLabel,
    compactRecencyLabel,
    loved: isBookLovedForProfile(book, activeProfile?.id),
    isReadByActiveProfile,
    readByProfileIds,
    readByProfileNames,
    lastReadAt: book.lastReadAt || null,
  };
}

/**
 * Finds books on an active shelf that have been sitting out for at least `staleBookDays`
 * without being marked as read during the current shelf cycle.
 *
 * @param {{
 *   rotation: import('../../types/models.js').RotationList | null | undefined,
 *   books: import('../../types/models.js').Book[],
 *   staleBookDays?: number,
 *   referenceDate?: Date | string | number
 * }} params
 * @returns {{
 *   staleItems: Array<{ book: import('../../types/models.js').Book, daysOnShelf: number, slotStartedAt: string }>,
 *   dismissKey: string
 * }}
 */
export function findStaleShelfBooks({
  rotation,
  books,
  staleBookDays = 10,
  referenceDate = new Date(),
}) {
  if (!rotation || rotation.status !== 'active' || !Array.isArray(rotation.bookIds)) {
    return { staleItems: [], dismissKey: '' };
  }

  const thresholdDays = normalizeStaleBookDays(staleBookDays, 10);
  const nowMs = toEpochMs(referenceDate) ?? Date.now();
  const bookMap = new Map((books || []).map((b) => [b.id, b]));
  const completedSet = new Set(rotation.completedBookIds || []);
  const fallbackStart = rotation.activatedAt || rotation.createdAt || '';

  /** @type {Array<{ book: import('../../types/models.js').Book, daysOnShelf: number, slotStartedAt: string }>} */
  const staleItems = [];

  for (const bookId of rotation.bookIds) {
    if (completedSet.has(bookId)) continue;
    const book = bookMap.get(bookId);
    if (!book || !isBookRotatable(book)) continue;

    const slotStartedAt = rotation.slotAddedAt?.[bookId] || fallbackStart;
    const startMs = toEpochMs(slotStartedAt);
    if (startMs === null) continue;

    const daysOnShelf = Math.floor((nowMs - startMs) / DAY_MS);
    if (daysOnShelf >= thresholdDays) {
      staleItems.push({ book, daysOnShelf, slotStartedAt });
    }
  }

  staleItems.sort((a, b) => {
    if (b.daysOnShelf !== a.daysOnShelf) return b.daysOnShelf - a.daysOnShelf;
    return a.book.id.localeCompare(b.book.id);
  });

  const cycleAnchor = rotation.activatedAt || rotation.createdAt || 'cycle';
  const idsSignature = staleItems.map((item) => item.book.id).join(',');
  const dismissKey =
    staleItems.length > 0 ? `stale::${rotation.id}::${cycleAnchor}::${idsSignature}` : '';

  return { staleItems, dismissKey };
}

/**
 * Builds a structured, privacy-safe usage context digest of the family library so AI enrichment
 * adapters, custom proxy webhooks, or future recommendation assistants know which books are
 * loved favorites, read/unread, currently on a shelf, in cooldown, or long unseen in the box.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profiles: import('../../types/models.js').ChildProfile[],
 *   rotations: import('../../types/models.js').RotationList[],
 *   activeProfileId?: string,
 *   staleBookDays?: number,
 *   referenceDate?: Date | string | number
 * }} params
 */
export function buildAiLibraryUsageContext({
  books = [],
  profiles = [],
  rotations = [],
  activeProfileId,
  staleBookDays = 10,
  referenceDate = new Date(),
}) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
  const activeRotation = activeProfile
    ? rotations.find((r) => r.profileId === activeProfile.id && r.status === 'active') || null
    : null;

  const items = books.map((book) => {
    const usage = computeBookUsageSummary(book, {
      profiles,
      rotations,
      activeProfile,
      activeRotation,
      staleBookDays,
      referenceDate,
    });
    return {
      bookId: book.id,
      title: book.title,
      collectionStatus: book.collectionStatus || 'owned',
      loved: usage.loved,
      tags: book.tags || [],
      freshnessTier: usage.freshnessTier,
      rotationCount: usage.rotationCount,
      lastRotatedAt: usage.lastRotatedAt,
      daysSinceLastRotated: usage.daysSinceLastRotated,
      rotationsSinceLastOut: usage.rotationsSinceLastOut,
      inCooldown: usage.inCooldown,
      isCurrentlyOnActiveShelf: usage.isCurrentlyOnActiveShelf,
      daysOnActiveShelf: usage.daysOnActiveShelf,
      isStaleUnreadOnShelf: usage.isStaleUnreadOnShelf,
      isReadByActiveProfile: usage.isReadByActiveProfile,
      lastReadAt: usage.lastReadAt,
    };
  });

  return {
    generatedAt:
      referenceDate instanceof Date
        ? referenceDate.toISOString()
        : typeof referenceDate === 'string'
          ? referenceDate
          : new Date(referenceDate).toISOString(),
    activeReaderStage: activeProfile?.readingStage || null,
    favoriteTopics: activeProfile?.favoriteTopics || [],
    summaryCounts: {
      totalBooks: items.length,
      lovedCount: items.filter((i) => i.loved).length,
      neverRotatedCount: items.filter((i) => i.freshnessTier === 'never-rotated').length,
      longUnseenCount: items.filter((i) => i.freshnessTier === 'long-unseen').length,
      inCooldownCount: items.filter((i) => i.inCooldown).length,
      staleOnShelfCount: items.filter((i) => i.isStaleUnreadOnShelf).length,
      unreadByActiveReaderCount: items.filter((i) => !i.isReadByActiveProfile).length,
    },
    books: items,
  };
}
