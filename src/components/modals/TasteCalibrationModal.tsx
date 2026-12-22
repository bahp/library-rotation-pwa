import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../../context/AppContext.js';
import { BookCover } from '../common/BookCover.js';
import { Icon } from '../common/Icon.js';
import { selectClusterDiverseStarterBooks } from '../../features/tagging/vector-store.js';
import { catalogBookRecordToBook } from '../../features/catalog/catalog-loader.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import {
  formatBookSeriesLabel,
  getBookSeriesName,
  getBookSummaryPitch,
  getBookSynopsis,
  normalizeCollectionStatus,
} from '../../types/models.js';
import type { Book, CatalogBookRecord, ChildProfile } from '../../types/models.js';

interface TasteCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetProfileId?: string | null;
}

const SWIPE_THRESHOLD_X = 76;
const SWIPE_THRESHOLD_Y = 70;
const VELOCITY_THRESHOLD = 0.42;
const EXIT_CLEANUP_MS = 340;
const FLUSH_DEBOUNCE_MS = 180;
const BATCH_SIZE = 12;
const APPEND_LOOKAHEAD = 4;
const SAMPLE_POOL_LIMIT = 120;

type SwipeExitDir = 'left' | 'right' | 'up';
type DragLockAxis = 'none' | 'horizontal' | 'vertical-up';

type PendingVoteItem = {
  voteId: number;
  profileId: string;
  book: Book;
  vote: 'like' | 'dislike';
  resolveUndo: (val: unknown) => void;
};

type SwipeHistoryEntry = {
  index: number;
  bookId: string;
  action: 'like' | 'dislike' | 'skip';
  pendingVoteId?: number;
  undoPromise?: Promise<unknown>;
};

type ExitingCard = {
  book: Book;
  dir: SwipeExitDir;
  fromX: number;
  fromY: number;
  fromRot: number;
  seq: number;
};

type EnteringState = {
  bookId: string;
  dir: SwipeExitDir;
  seq: number;
};

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Picks up to `BATCH_SIZE` diverse unseen books in ~2–4ms by using O(1) Set dedup
 * and capping the embedding pool to `SAMPLE_POOL_LIMIT` sampled candidates instead of
 * embedding thousands of catalog records on the main thread.
 */
function pickNextArenaBatch(params: {
  libraryBooks: Book[];
  catalogRecords: CatalogBookRecord[];
  profile: ChildProfile;
  excludedIds: Set<string>;
  excludedIsbns: Set<string>;
}): Book[] {
  const { libraryBooks, catalogRecords, profile, excludedIds, excludedIsbns } = params;

  const isExcluded = (id: string, isbn13?: string | null) => {
    if (excludedIds.has(id)) return true;
    if (isbn13 && excludedIsbns.has(isbn13)) return true;
    return false;
  };

  const libCandidates: Book[] = [];
  for (let i = 0; i < libraryBooks.length; i++) {
    const b = libraryBooks[i];
    if (!b || !b.title) continue;
    if (isExcluded(b.id, b.isbn13)) continue;
    libCandidates.push(b);
  }
  shuffleInPlace(libCandidates);

  const libCap = Math.min(libCandidates.length, 48);
  const workingPool: Book[] = [];
  const localIds = new Set<string>();
  const localIsbns = new Set<string>();

  for (let i = 0; i < libCap; i++) {
    const b = libCandidates[i];
    workingPool.push(b);
    localIds.add(b.id);
    if (b.isbn13) localIsbns.add(b.isbn13);
  }

  const catTarget = SAMPLE_POOL_LIMIT - workingPool.length;
  if (catTarget > 0 && catalogRecords.length > 0) {
    const total = catalogRecords.length;
    const startOffset = Math.floor(Math.random() * total);
    const step = 37;
    const pickedWithCover: Book[] = [];
    const pickedNoCover: Book[] = [];
    const maxScan = total <= 400 ? total : Math.min(total, 600);
    const visited = new Set<number>();

    const considerRecord = (rec: CatalogBookRecord) => {
      const recId = rec.id || `cat_${rec.book_key || ''}`;
      const recIsbn = rec.isbn_13 || null;
      if (isExcluded(recId, recIsbn) || localIds.has(recId) || (recIsbn && localIsbns.has(recIsbn))) {
        return;
      }
      const hasCover = Boolean(rec.cover_url);
      if (!hasCover && pickedNoCover.length >= Math.max(12, Math.floor(catTarget / 3))) {
        return;
      }
      const book = catalogBookRecordToBook(rec) as Book;
      if (!book || !book.title) return;
      localIds.add(book.id);
      if (book.isbn13) localIsbns.add(book.isbn13);
      if (hasCover) pickedWithCover.push(book);
      else pickedNoCover.push(book);
    };

    for (let i = 0; i < maxScan && pickedWithCover.length < catTarget; i++) {
      const idx = (startOffset + i * step) % total;
      if (visited.has(idx)) continue;
      visited.add(idx);
      considerRecord(catalogRecords[idx]);
    }

    if (pickedWithCover.length + pickedNoCover.length < BATCH_SIZE && visited.size < total) {
      for (let i = 0; i < total && pickedWithCover.length + pickedNoCover.length < catTarget; i++) {
        if (visited.has(i)) continue;
        considerRecord(catalogRecords[i]);
      }
    }

    for (const b of pickedWithCover) {
      if (workingPool.length >= SAMPLE_POOL_LIMIT) break;
      workingPool.push(b);
    }
    for (const b of pickedNoCover) {
      if (workingPool.length >= SAMPLE_POOL_LIMIT) break;
      workingPool.push(b);
    }
  }

  if (workingPool.length < BATCH_SIZE && libCandidates.length > libCap) {
    for (let i = libCap; i < libCandidates.length && workingPool.length < SAMPLE_POOL_LIMIT; i++) {
      workingPool.push(libCandidates[i]);
    }
  }

  if (workingPool.length === 0) return [];
  if (workingPool.length <= BATCH_SIZE) return workingPool;

  return selectClusterDiverseStarterBooks(workingPool, {
    count: BATCH_SIZE,
    age: profile.age,
    readingStage: profile.readingStage,
  });
}

const ArenaCardContent = React.memo<{
  book: Book;
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}>(({ book, priority = false, fetchPriority }) => {
  const seriesLabel = formatBookSeriesLabel(book.series) || getBookSeriesName(book);
  const ageLabel =
    typeof book.ageMin === 'number'
      ? `Ages ${book.ageMin}${book.ageMax ? `–${book.ageMax}` : '+'}`
      : null;
  const metaItems = [book.readingStage, ageLabel, seriesLabel].filter(Boolean) as string[];
  const pitch = getBookSummaryPitch(book) || getBookSynopsis(book);

  return (
    <>
      <div className="w-[152px] sm:w-[172px] max-h-[31dvh] aspect-[3/4] shadow-cover rounded-xl overflow-hidden shrink-0 bg-surface">
        <BookCover
          book={book}
          size="grid"
          aspectRatio="portrait"
          noShadow
          priority={priority}
          fetchPriority={fetchPriority}
          className="w-full h-full"
        />
      </div>

      <div className="w-full max-w-xs space-y-1 min-w-0">
        <h3 className="font-display text-base sm:text-lg font-semibold text-ink leading-snug line-clamp-2">
          {book.title}
        </h3>
        <p className="text-xs text-ink-secondary truncate">
          {Array.isArray(book.authors) && book.authors.length > 0
            ? book.authors.join(', ')
            : 'Unknown Author'}
        </p>

        {metaItems.length > 0 && (
          <p className="pt-1 text-[11px] font-medium text-ink-muted truncate">
            {metaItems.join(' · ')}
          </p>
        )}

        {Array.isArray(book.tags) && book.tags.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
            {book.tags.slice(0, 3).map((tag) => (
              <span key={tag.slug} className="text-[10px] text-ink-muted/90">
                #{tag.slug}
              </span>
            ))}
          </div>
        )}

        {pitch && (
          <p className="pt-1.5 text-[11.5px] text-ink-secondary leading-relaxed line-clamp-2 sm:line-clamp-3">
            {pitch}
          </p>
        )}
      </div>
    </>
  );
});
ArenaCardContent.displayName = 'ArenaCardContent';

export const TasteCalibrationModal: React.FC<TasteCalibrationModalProps> = ({
  isOpen,
  onClose,
  targetProfileId,
}) => {
  const { state, catalogBooks, store } = useApp();
  const effectiveProfileId = targetProfileId || state.activeProfileId;
  const activeProfile =
    state.profiles.find((p) => p.id === effectiveProfileId) || state.profiles[0];

  const [deck, setDeck] = useState<Book[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [likedCount, setLikedCount] = useState(0);
  const [passedCount, setPassedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [isPoolExhausted, setIsPoolExhausted] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  // Active card drag state & non-blocking flying/entering layers
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitingCards, setExitingCards] = useState<ExitingCard[]>([]);
  const [enteringState, setEnteringState] = useState<EnteringState | null>(null);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerId: number;
    axis: DragLockAxis;
  } | null>(null);
  const seqRef = useRef(0);
  const voteIdRef = useRef(0);
  const exitTimersRef = useRef<Map<number, number>>(new Map());
  const appendTimerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const pendingVotesRef = useRef<PendingVoteItem[]>([]);
  const isAppendingRef = useRef(false);
  const isExhaustedRef = useRef(false);
  const excludedIdsRef = useRef<Set<string>>(new Set());
  const excludedIsbnsRef = useRef<Set<string>>(new Set());
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const historyRef = useRef<SwipeHistoryEntry[]>([]);
  const dismissedNotifRef = useRef(false);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());

  // Latest state refs for deferred append & background persistence callbacks
  const latestBooksRef = useRef(state.books);
  const latestCatalogRef = useRef(catalogBooks);
  const latestProfileRef = useRef(activeProfile);
  const latestNotifsRef = useRef(state.notifications || []);
  latestBooksRef.current = state.books;
  latestCatalogRef.current = catalogBooks;
  latestProfileRef.current = activeProfile;
  latestNotifsRef.current = state.notifications || [];

  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen && Boolean(activeProfile));

  const flushPendingVotes = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const batch = pendingVotesRef.current;
    if (batch.length === 0) return;
    pendingVotesRef.current = [];

    // Clear pendingVoteId markers on history entries so Undo knows these are committed/in-flight
    const batchIds = new Set(batch.map((item) => item.voteId));
    for (const entry of historyRef.current) {
      if (entry.pendingVoteId !== undefined && batchIds.has(entry.pendingVoteId)) {
        entry.pendingVoteId = undefined;
      }
    }

    const profileId = batch[0].profileId;
    saveQueueRef.current = saveQueueRef.current
      .then(async () => {
        const result = await store.applyTasteCalibrationVotes(
          profileId,
          batch.map((item) => ({ book: item.book, vote: item.vote }))
        );
        const undoBooks = result?.undoBooks || [];
        for (let i = 0; i < batch.length; i++) {
          const single = undoBooks[i];
          batch[i].resolveUndo(
            single
              ? {
                  profileId,
                  undoBooks: [single],
                  previousFavoriteTopics: result?.previousFavoriteTopics,
                }
              : null
          );
        }
        if (!dismissedNotifRef.current) {
          dismissedNotifRef.current = true;
          const calibNotif = latestNotifsRef.current.find(
            (n) => n.alertKey === `taste-calibration::${profileId}` && !n.dismissed
          );
          if (calibNotif) {
            await store.dismissNotificationAlert(calibNotif.id);
          }
        }
      })
      .catch(() => {
        for (const item of batch) {
          item.resolveUndo(null);
        }
      });
  }, [store]);

  const scheduleFlush = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      flushPendingVotes();
    }, FLUSH_DEBOUNCE_MS);
  }, [flushPendingVotes]);

  const clearTimers = useCallback(() => {
    for (const timer of exitTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    exitTimersRef.current.clear();
    if (appendTimerRef.current !== null) {
      window.clearTimeout(appendTimerRef.current);
      appendTimerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    flushPendingVotes();
    onClose();
  }, [flushPendingVotes, onClose]);

  // Flush any pending votes if user leaves or hides the tab/page
  useEffect(() => {
    if (!isOpen) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingVotes();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushPendingVotes();
    };
  }, [isOpen, flushPendingVotes]);

  // Build fresh initial batch ONLY when opening (or switching target profile)
  useEffect(() => {
    if (!isOpen) {
      clearTimers();
      return;
    }

    const profile = latestProfileRef.current;
    if (!profile) return;

    clearTimers();
    isAppendingRef.current = false;
    isExhaustedRef.current = false;
    dismissedNotifRef.current = false;
    dragStartRef.current = null;
    historyRef.current = [];
    pendingVotesRef.current = [];

    const excludedIds = new Set<string>();
    const excludedIsbns = new Set<string>();

    for (const b of latestBooksRef.current) {
      const alreadyRated = b.userRatings?.[profile.id] !== undefined;
      const alreadyDiscarded = b.discardedByProfileIds?.includes(profile.id);
      const alreadyLoved = Boolean(b.loved && (b.owners || []).includes(profile.id));
      const alreadyWishlisted =
        normalizeCollectionStatus(b.collectionStatus) === 'wishlist' &&
        ((b.owners || []).includes(profile.id) || (b.owners || []).includes('shared'));
      if (alreadyRated || alreadyDiscarded || alreadyLoved || alreadyWishlisted) {
        excludedIds.add(b.id);
        if (b.isbn13) excludedIsbns.add(b.isbn13);
      }
    }

    const initialBatch = pickNextArenaBatch({
      libraryBooks: latestBooksRef.current,
      catalogRecords: latestCatalogRef.current,
      profile,
      excludedIds,
      excludedIsbns,
    });

    for (const b of initialBatch) {
      excludedIds.add(b.id);
      if (b.isbn13) excludedIsbns.add(b.isbn13);
    }

    excludedIdsRef.current = excludedIds;
    excludedIsbnsRef.current = excludedIsbns;
    isExhaustedRef.current = initialBatch.length < BATCH_SIZE;

    setDeck(initialBatch);
    setCurrentIndex(0);
    setLikedCount(0);
    setPassedCount(0);
    setSkippedCount(0);
    setCanUndo(false);
    setIsPoolExhausted(initialBatch.length < BATCH_SIZE);
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setExitingCards([]);
    setEnteringState(null);

    return clearTimers;
  }, [isOpen, effectiveProfileId, clearTimers]);

  // Seamlessly auto-append the next diverse batch when nearing the end of the loaded deck
  useEffect(() => {
    if (!isOpen || isExhaustedRef.current || isAppendingRef.current) return;
    if (deck.length === 0) return;
    if (deck.length - currentIndex > APPEND_LOOKAHEAD) return;

    const profile = latestProfileRef.current;
    if (!profile) return;

    isAppendingRef.current = true;
    appendTimerRef.current = window.setTimeout(() => {
      appendTimerRef.current = null;
      const nextBatch = pickNextArenaBatch({
        libraryBooks: latestBooksRef.current,
        catalogRecords: latestCatalogRef.current,
        profile,
        excludedIds: excludedIdsRef.current,
        excludedIsbns: excludedIsbnsRef.current,
      });

      if (nextBatch.length === 0) {
        isExhaustedRef.current = true;
        setIsPoolExhausted(true);
      } else {
        for (const b of nextBatch) {
          excludedIdsRef.current.add(b.id);
          if (b.isbn13) excludedIsbnsRef.current.add(b.isbn13);
        }
        if (nextBatch.length < BATCH_SIZE) {
          isExhaustedRef.current = true;
          setIsPoolExhausted(true);
        }
        setDeck((prev) => [...prev, ...nextBatch]);
      }
      isAppendingRef.current = false;
    }, 0);
  }, [isOpen, deck.length, currentIndex]);

  const currentBook = deck[currentIndex];
  const peekBook = deck[currentIndex + 1];
  const isFinished =
    !currentBook && (deck.length === 0 || isPoolExhausted || currentIndex >= deck.length);
  const votedCount = likedCount + passedCount;

  // Preload upcoming cover images ahead of the visible peek card so swipes never flash fallbacks
  useEffect(() => {
    if (!isOpen || deck.length === 0) return;
    const upcoming = deck.slice(currentIndex, currentIndex + 6);
    for (const b of upcoming) {
      const url = b?.coverUrl;
      if (!url || preloadedUrlsRef.current.has(url)) continue;
      preloadedUrlsRef.current.add(url);
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = url;
    }
  }, [isOpen, deck, currentIndex]);

  const removeExitingCard = useCallback((seq: number) => {
    const timer = exitTimersRef.current.get(seq);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      exitTimersRef.current.delete(seq);
    }
    setExitingCards((prev) => (prev.some((c) => c.seq === seq) ? prev.filter((c) => c.seq !== seq) : prev));
  }, []);

  const advanceDeck = useCallback(
    (action: 'like' | 'dislike' | 'skip', fromOffset?: { x: number; y: number }) => {
      if (!currentBook || !activeProfile) return;

      const targetIndex = currentIndex;
      const dir: SwipeExitDir =
        action === 'like' ? 'right' : action === 'dislike' ? 'left' : 'up';
      const fromX = fromOffset ? fromOffset.x : 0;
      const fromY = fromOffset ? fromOffset.y : 0;
      const fromRot = fromX * 0.045;
      const seq = ++seqRef.current;

      // Immediately launch exiting card on its own GPU keyframe layer — zero lockout, zero skipped transitions
      setExitingCards((prev) => [
        ...prev.filter((c) => c.book.id !== currentBook.id),
        { book: currentBook, dir, fromX, fromY, fromRot, seq },
      ]);
      const cleanupTimer = window.setTimeout(() => removeExitingCard(seq), EXIT_CLEANUP_MS);
      exitTimersRef.current.set(seq, cleanupTimer);

      // Promote next card & update counters instantaneously on frame 0
      setEnteringState(null);
      setIsDragging(false);
      setDragOffset({ x: 0, y: 0 });
      dragStartRef.current = null;
      setCurrentIndex((prev) => prev + 1);

      if (action === 'like' || action === 'dislike') {
        if (action === 'like') setLikedCount((c) => c + 1);
        else setPassedCount((c) => c + 1);

        const voteId = ++voteIdRef.current;
        let resolveUndo: (val: unknown) => void = () => {};
        const undoPromise = new Promise<unknown>((resolve) => {
          resolveUndo = resolve;
        });

        pendingVotesRef.current.push({
          voteId,
          profileId: activeProfile.id,
          book: currentBook,
          vote: action,
          resolveUndo,
        });
        historyRef.current.push({
          index: targetIndex,
          bookId: currentBook.id,
          action,
          pendingVoteId: voteId,
          undoPromise,
        });
        scheduleFlush();
      } else {
        setSkippedCount((c) => c + 1);
        historyRef.current.push({
          index: targetIndex,
          bookId: currentBook.id,
          action,
        });
      }
      setCanUndo(true);
    },
    [currentBook, currentIndex, activeProfile, removeExitingCard, scheduleFlush]
  );

  const handleUndo = useCallback(() => {
    if (historyRef.current.length === 0) return;
    const entry = historyRef.current.pop()!;
    setCanUndo(historyRef.current.length > 0);

    // Clear any in-flight exit copy of this same book so it glides smoothly back without doubling
    setExitingCards((prev) => {
      const next = prev.filter((c) => {
        if (c.book.id === entry.bookId) {
          const timer = exitTimersRef.current.get(c.seq);
          if (timer !== undefined) {
            window.clearTimeout(timer);
            exitTimersRef.current.delete(c.seq);
          }
          return false;
        }
        return true;
      });
      return next.length === prev.length ? prev : next;
    });

    if (entry.action === 'like') {
      setLikedCount((c) => Math.max(0, c - 1));
    } else if (entry.action === 'dislike') {
      setPassedCount((c) => Math.max(0, c - 1));
    } else {
      setSkippedCount((c) => Math.max(0, c - 1));
    }

    const fromDir: SwipeExitDir =
      entry.action === 'like' ? 'right' : entry.action === 'dislike' ? 'left' : 'up';

    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
    setEnteringState({ bookId: entry.bookId, dir: fromDir, seq: ++seqRef.current });
    setCurrentIndex(entry.index);

    // Fast path: if vote hasn't flushed to store yet, cancel it in-memory with zero app re-render!
    if (entry.pendingVoteId !== undefined) {
      const pendingIdx = pendingVotesRef.current.findIndex((p) => p.voteId === entry.pendingVoteId);
      if (pendingIdx >= 0) {
        const [cancelled] = pendingVotesRef.current.splice(pendingIdx, 1);
        cancelled.resolveUndo(null);
        return;
      }
    }

    // Committed path: revert asynchronously on the serialized queue without blocking frame 0
    if (entry.undoPromise) {
      const undoPromise = entry.undoPromise;
      window.setTimeout(() => {
        saveQueueRef.current = saveQueueRef.current
          .then(async () => {
            const record = await undoPromise;
            if (record) {
              await store.undoTasteCalibrationVote(record as any);
            }
          })
          .catch(() => {
            // Keep UI smooth on background undo error
          });
      }, 0);
    }
  }, [store]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (canUndo) {
          e.preventDefault();
          handleUndo();
        }
      } else if (!isFinished && currentBook) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          advanceDeck('dislike');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          advanceDeck('like');
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          advanceDeck('skip');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose, isFinished, currentBook, advanceDeck, canUndo, handleUndo]);

  if (!shouldRender || !activeProfile) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFinished) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerId: e.pointerId,
      axis: 'none',
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.axis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy < 0 && Math.abs(dy) > Math.abs(dx)) {
        start.axis = 'vertical-up';
      } else if (Math.abs(dx) >= Math.abs(dy)) {
        start.axis = 'horizontal';
      } else {
        dragStartRef.current = null;
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture failures on synthetic events
      }
      setEnteringState(null);
      setIsDragging(true);
    }

    if (start.axis === 'vertical-up') {
      setDragOffset({ x: dx * 0.22, y: Math.min(0, dy) });
    } else {
      setDragOffset({ x: dx, y: dy * 0.16 });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(16, performance.now() - start.time);
    const vx = dx / dt;
    const vy = dy / dt;
    const axis = start.axis;
    dragStartRef.current = null;

    if (axis === 'none') return;

    const releaseOffset =
      axis === 'vertical-up'
        ? { x: dx * 0.22, y: Math.min(0, dy) }
        : { x: dx, y: dy * 0.16 };

    const isSkipSwipe =
      axis === 'vertical-up' && (dy <= -SWIPE_THRESHOLD_Y || (dy <= -32 && vy <= -VELOCITY_THRESHOLD));
    const isLikeSwipe =
      axis === 'horizontal' && (dx >= SWIPE_THRESHOLD_X || (dx >= 34 && vx >= VELOCITY_THRESHOLD));
    const isPassSwipe =
      axis === 'horizontal' && (dx <= -SWIPE_THRESHOLD_X || (dx <= -34 && vx <= -VELOCITY_THRESHOLD));

    if (isSkipSwipe) {
      advanceDeck('skip', releaseOffset);
    } else if (isLikeSwipe) {
      advanceDeck('like', releaseOffset);
    } else if (isPassSwipe) {
      advanceDeck('dislike', releaseOffset);
    } else {
      setIsDragging(false);
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const dragProgressX = Math.abs(dragOffset.x) / SWIPE_THRESHOLD_X;
  const dragProgressY = dragOffset.y < 0 ? Math.abs(dragOffset.y) / SWIPE_THRESHOLD_Y : 0;
  const dragProgress = Math.min(1, Math.max(dragProgressX, dragProgressY));

  const likeStampOpacity = dragOffset.x > 16 ? Math.min(1, (dragOffset.x - 16) / 52) : 0;
  const passStampOpacity = dragOffset.x < -16 ? Math.min(1, (-dragOffset.x - 16) / 52) : 0;
  const skipStampOpacity = dragOffset.y < -16 ? Math.min(1, (-dragOffset.y - 16) / 48) : 0;

  const peekScale = 0.95 + dragProgress * 0.05;
  const peekY = 10 - dragProgress * 10;
  const peekOpacity = 0.72 + dragProgress * 0.28;

  // Render cards in stable order keyed strictly by book.id so peek -> active -> exit NEVER remounts <img>
  const stackItems: Array<{
    book: Book;
    role: 'peek' | 'active' | 'exit';
    exiting?: ExitingCard;
  }> = [];
  if (peekBook) stackItems.push({ book: peekBook, role: 'peek' });
  if (currentBook) stackItems.push({ book: currentBook, role: 'active' });
  for (const ex of exitingCards) {
    if (ex.book.id !== currentBook?.id && ex.book.id !== peekBook?.id) {
      stackItems.push({ book: ex.book, role: 'exit', exiting: ex });
    }
  }

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="taste-arena-title"
      onClick={handleClose}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden${
        isClosing ? ' is-closing' : ''
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md h-[92dvh] sm:h-[85dvh] sm:max-h-[760px] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                Taste Arena
              </p>
              <h2
                id="taste-arena-title"
                className="font-display text-lg font-semibold text-ink leading-tight truncate mt-0.5"
              >
                {activeProfile.name}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 font-mono-tabular flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                {votedCount === 0 && skippedCount === 0 ? (
                  <span>Swipe to tune recommendations</span>
                ) : votedCount === 0 ? (
                  <span>{skippedCount} skipped</span>
                ) : (
                  <>
                    <span className="text-primary font-semibold">{likedCount} liked</span>
                    <span aria-hidden="true" className="text-ink-muted">·</span>
                    <span className="text-info font-semibold">{passedCount} passed</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canUndo && (
                <button
                  type="button"
                  data-action="taste-undo"
                  onClick={handleUndo}
                  aria-label="Undo last swipe"
                  title="Undo last swipe"
                  className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
                >
                  <Icon name="undo" className="w-[18px] h-[18px]" strokeWidth={2.1} />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close Taste Arena"
                className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
              >
                <Icon name="close" className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Arena Body */}
        <div className="flex-1 min-h-0 px-5 py-4 flex flex-col justify-center overflow-hidden">
          {!isFinished || exitingCards.length > 0 ? (
            <div className="relative w-full flex-1 min-h-0 flex items-center justify-center">
              {stackItems.map(({ book, role, exiting }) => {
                if (role === 'exit' && exiting) {
                  const exitClass =
                    exiting.dir === 'right'
                      ? 'lr-swipe-exit-right'
                      : exiting.dir === 'left'
                        ? 'lr-swipe-exit-left'
                        : 'lr-swipe-exit-up';
                  return (
                    <div
                      key={book.id}
                      aria-hidden="true"
                      onAnimationEnd={() => removeExitingCard(exiting.seq)}
                      style={
                        {
                          '--lr-from-x': `${exiting.fromX}px`,
                          '--lr-from-y': `${exiting.fromY}px`,
                          '--lr-from-rot': `${exiting.fromRot}deg`,
                          willChange: 'transform',
                        } as React.CSSProperties
                      }
                      className={`pointer-events-none absolute inset-x-0 mx-auto w-full max-h-full rounded-2xl bg-surface-subtle border border-edge shadow-md p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 select-none overflow-hidden z-30 ${exitClass}`}
                    >
                      {exiting.dir === 'right' && (
                        <span className="pointer-events-none absolute top-4 left-4 z-20 px-2.5 py-1 rounded-lg border-2 border-primary bg-surface/92 text-primary font-display text-xs font-bold tracking-wider uppercase -rotate-12 shadow-xs">
                          Like
                        </span>
                      )}
                      {exiting.dir === 'left' && (
                        <span className="pointer-events-none absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg border-2 border-info bg-surface/92 text-info font-display text-xs font-bold tracking-wider uppercase rotate-12 shadow-xs">
                          Pass
                        </span>
                      )}
                      {exiting.dir === 'up' && (
                        <span className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-lg border-2 border-edge bg-surface/95 text-ink-secondary font-display text-xs font-bold tracking-wider uppercase shadow-xs">
                          Skip
                        </span>
                      )}
                      <ArenaCardContent book={book} priority fetchPriority="high" />
                    </div>
                  );
                }

                if (role === 'peek') {
                  return (
                    <div
                      key={book.id}
                      aria-hidden="true"
                      style={{
                        transform: `translate3d(0, ${peekY}px, 0) scale(${peekScale})`,
                        opacity: peekOpacity,
                        willChange: 'transform, opacity',
                        transition: isDragging
                          ? 'none'
                          : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
                      }}
                      className="pointer-events-none absolute inset-x-0 mx-auto w-full max-h-full rounded-2xl bg-surface-subtle border border-edge/70 p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 select-none overflow-hidden z-10"
                    >
                      <ArenaCardContent book={book} priority fetchPriority="auto" />
                    </div>
                  );
                }

                const isUndoEntering = enteringState?.bookId === book.id;
                const enterVars = isUndoEntering
                  ? ({
                      '--lr-from-x':
                        enteringState.dir === 'right'
                          ? '115%'
                          : enteringState.dir === 'left'
                            ? '-115%'
                            : '0px',
                      '--lr-from-y': enteringState.dir === 'up' ? '-115%' : '-18px',
                      '--lr-from-rot':
                        enteringState.dir === 'right'
                          ? '14deg'
                          : enteringState.dir === 'left'
                            ? '-14deg'
                            : '0deg',
                      touchAction: 'none',
                      willChange: 'transform',
                    } as React.CSSProperties)
                  : ({
                      transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.045}deg)`,
                      touchAction: 'none',
                      willChange: 'transform',
                      transition: isDragging
                        ? 'none'
                        : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    } as React.CSSProperties);

                return (
                  <div
                    key={book.id}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    onAnimationEnd={isUndoEntering ? () => setEnteringState(null) : undefined}
                    style={enterVars}
                    className={`absolute inset-x-0 mx-auto w-full max-h-full rounded-2xl bg-surface-subtle border border-edge shadow-sm p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 select-none overflow-hidden z-20 ${
                      isDragging ? 'cursor-grabbing' : 'cursor-grab'
                    } ${isUndoEntering ? 'lr-swipe-enter-from' : ''}`}
                  >
                    {/* Live 3-way swipe direction stamps */}
                    <span
                      aria-hidden="true"
                      style={{ opacity: likeStampOpacity }}
                      className="pointer-events-none absolute top-4 left-4 z-20 px-2.5 py-1 rounded-lg border-2 border-primary bg-surface/92 text-primary font-display text-xs font-bold tracking-wider uppercase -rotate-12 shadow-xs"
                    >
                      Like
                    </span>
                    <span
                      aria-hidden="true"
                      style={{ opacity: passStampOpacity }}
                      className="pointer-events-none absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg border-2 border-info bg-surface/92 text-info font-display text-xs font-bold tracking-wider uppercase rotate-12 shadow-xs"
                    >
                      Pass
                    </span>
                    <span
                      aria-hidden="true"
                      style={{ opacity: skipStampOpacity }}
                      className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-lg border-2 border-edge bg-surface/95 text-ink-secondary font-display text-xs font-bold tracking-wider uppercase shadow-xs"
                    >
                      Skip
                    </span>

                    <ArenaCardContent book={book} priority fetchPriority="high" />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <span className="w-12 h-12 rounded-full bg-primary/12 text-primary inline-flex items-center justify-center mx-auto">
                <Icon name="check" className="w-6 h-6" />
              </span>
              <h3 className="font-display text-lg font-semibold text-ink">
                All Books Reviewed
              </h3>
              <p className="text-xs text-ink-secondary max-w-xs mx-auto leading-relaxed">
                {votedCount > 0 ? (
                  <>
                    Saved <span className="text-primary font-semibold">{likedCount} liked</span> and{' '}
                    <span className="text-info font-semibold">{passedCount} passed</span> books for{' '}
                    {activeProfile.name}.
                  </>
                ) : (
                  `You've gone through every available book for ${activeProfile.name}.`
                )}
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 pt-3.5 pb-4 border-t border-edge-subtle bg-surface shrink-0">
          {!isFinished ? (
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex items-center justify-center gap-8 sm:gap-10">
                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    data-action="taste-dislike"
                    onClick={() => advanceDeck('dislike')}
                    aria-label="Pass"
                    className="w-14 h-14 rounded-full bg-surface border border-edge shadow-xs text-info/90 hover:text-info hover:border-info/50 hover:bg-info/10 active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,border-color,color,box-shadow] duration-150 cursor-pointer"
                  >
                    <Icon name="close" className="w-6 h-6" strokeWidth={2.2} />
                  </button>
                  <span className="text-[11px] font-medium text-ink-muted">Pass</span>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    data-action="taste-skip"
                    onClick={() => advanceDeck('skip')}
                    aria-label="Skip"
                    className="w-12 h-12 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,border-color,color,box-shadow] duration-150 cursor-pointer"
                  >
                    <Icon name="arrowUp" className="w-5 h-5" strokeWidth={2} />
                  </button>
                  <span className="text-[11px] font-medium text-ink-muted">Skip</span>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    data-action="taste-like"
                    onClick={() => advanceDeck('like')}
                    aria-label="Like"
                    className="w-14 h-14 rounded-full bg-primary hover:bg-primary-hover text-primary-fg shadow-sm active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,box-shadow] duration-150 cursor-pointer"
                  >
                    <Icon name="heartFilled" className="w-6 h-6" />
                  </button>
                  <span className="text-[11px] font-medium text-ink-muted">Like</span>
                </div>
              </div>

              {votedCount === 0 && skippedCount === 0 && (
                <p className="text-[11px] text-ink-muted">
                  Swipe left to pass · up to skip · right to like
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-action="taste-finish"
              onClick={handleClose}
              className="w-full min-h-[46px] px-4 py-2 rounded-full bg-primary hover:bg-primary-hover active:scale-[0.98] text-primary-fg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-[transform,background-color] shadow-xs cursor-pointer"
            >
              <Icon name="check" className="w-4 h-4" />
              <span>Done</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
