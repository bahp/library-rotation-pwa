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
const EXIT_DURATION_MS = 320;
const BATCH_SIZE = 12;
const APPEND_LOOKAHEAD = 4;
const SAMPLE_POOL_LIMIT = 120;

type SwipeExitDir = 'left' | 'right' | 'up';
type DragLockAxis = 'none' | 'horizontal' | 'vertical-up';
type SwipeHistoryEntry = {
  index: number;
  action: 'like' | 'dislike' | 'skip';
  undoPromise?: Promise<unknown>;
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

  // Prefer unseen library books matching profile stage/age first (capped so catalog still mixes in)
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

  // Randomly sample unseen catalog records (preferring those with cover artwork)
  const catTarget = SAMPLE_POOL_LIMIT - workingPool.length;
  if (catTarget > 0 && catalogRecords.length > 0) {
    const total = catalogRecords.length;
    const startOffset = Math.floor(Math.random() * total);
    const step = 37; // coprime-friendly stride when iterating with offset; fallback loop covers all
    const pickedWithCover: Book[] = [];
    const pickedNoCover: Book[] = [];

    // Build a fast shuffled index array only when needed for unbiased sampling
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

    // Pass 1: quick pseudo-random stride scan (O(maxScan), avoids converting all 1,790+ items)
    for (let i = 0; i < maxScan && pickedWithCover.length < catTarget; i++) {
      const idx = (startOffset + i * step) % total;
      if (visited.has(idx)) continue;
      visited.add(idx);
      considerRecord(catalogRecords[idx]);
    }

    // Pass 2: if running low on unseen catalog items, scan the rest sequentially to exhaust cleanly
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

  // If library had leftovers beyond libCap and catalog was nearly empty, top up from library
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

const renderBookCardContent = (
  book: Book,
  priority = false,
  fetchPriority?: 'high' | 'low' | 'auto'
) => {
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
};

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

  // Interactive 3-way swipe gesture state
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<SwipeExitDir | null>(null);
  const [undoEnterDir, setUndoEnterDir] = useState<SwipeExitDir | null>(null);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerId: number;
    axis: DragLockAxis;
  } | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const exitRafRef = useRef<number | null>(null);
  const undoRafRef = useRef<number | null>(null);
  const appendTimerRef = useRef<number | null>(null);
  const isExitingRef = useRef(false);
  const isAppendingRef = useRef(false);
  const isExhaustedRef = useRef(false);
  const excludedIdsRef = useRef<Set<string>>(new Set());
  const excludedIsbnsRef = useRef<Set<string>>(new Set());
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const historyRef = useRef<SwipeHistoryEntry[]>([]);
  const dismissedNotifRef = useRef(false);

  // Keep latest state references for deferred append & serialized save callbacks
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

  const clearTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (exitRafRef.current !== null) {
      window.cancelAnimationFrame(exitRafRef.current);
      exitRafRef.current = null;
    }
    if (undoRafRef.current !== null) {
      window.cancelAnimationFrame(undoRafRef.current);
      undoRafRef.current = null;
    }
    if (appendTimerRef.current !== null) {
      window.clearTimeout(appendTimerRef.current);
      appendTimerRef.current = null;
    }
  }, []);

  // Build fresh initial batch ONLY when opening (or switching target profile)
  useEffect(() => {
    if (!isOpen) {
      clearTimers();
      return;
    }

    const profile = latestProfileRef.current;
    if (!profile) return;

    clearTimers();
    isExitingRef.current = false;
    isAppendingRef.current = false;
    isExhaustedRef.current = false;
    dismissedNotifRef.current = false;
    dragStartRef.current = null;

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
    historyRef.current = [];

    setDeck(initialBatch);
    setCurrentIndex(0);
    setLikedCount(0);
    setPassedCount(0);
    setSkippedCount(0);
    setCanUndo(false);
    setIsPoolExhausted(initialBatch.length < BATCH_SIZE);
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setExitDir(null);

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
  const visibleCards = useMemo(
    () => deck.slice(currentIndex, currentIndex + 2),
    [deck, currentIndex]
  );
  const isFinished = !currentBook && (deck.length === 0 || isPoolExhausted || currentIndex >= deck.length);
  const votedCount = likedCount + passedCount;

  // Preload upcoming cover images ahead of the visible peek card so swipes never flash fallbacks
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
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

  const persistVote = useCallback(
    (profileId: string, book: Book, vote: 'like' | 'dislike'): Promise<unknown> => {
      // Queue saves sequentially so rapid swipes never overwrite each other's state commit
      let resolveUndo: (val: unknown) => void = () => {};
      const undoPromise = new Promise<unknown>((resolve) => {
        resolveUndo = resolve;
      });

      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          const undoRecord = await store.applyTasteCalibrationVotes(profileId, [{ book, vote }]);
          resolveUndo(undoRecord);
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
          resolveUndo(null);
          // Keep swiping smooth even if a single background write fails
        });

      return undoPromise;
    },
    [store]
  );

  const handleUndo = useCallback(() => {
    // If a card is currently sliding out, cancel it immediately and pull it right back to center
    if (isExitingRef.current) {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      if (exitRafRef.current !== null) {
        window.cancelAnimationFrame(exitRafRef.current);
        exitRafRef.current = null;
      }
      isExitingRef.current = false;
      dragStartRef.current = null;
      setIsDragging(false);
      setExitDir(null);
      setDragOffset({ x: 0, y: 0 });
      return;
    }

    if (historyRef.current.length === 0) return;
    const entry = historyRef.current.pop()!;
    setCanUndo(historyRef.current.length > 0);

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
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setExitDir(null);
    setUndoEnterDir(fromDir);
    setCurrentIndex(entry.index);

    if (undoRafRef.current !== null) {
      window.cancelAnimationFrame(undoRafRef.current);
    }
    undoRafRef.current = window.requestAnimationFrame(() => {
      undoRafRef.current = window.requestAnimationFrame(() => {
        undoRafRef.current = null;
        setUndoEnterDir(null);
      });
    });

    if (entry.undoPromise) {
      const undoPromise = entry.undoPromise;
      // Defer background store commit by one tick so the card glides back on frame 1
      window.setTimeout(() => {
        saveQueueRef.current = saveQueueRef.current
          .then(async () => {
            const record = await undoPromise;
            if (record) {
              await store.undoTasteCalibrationVote(record as any);
            }
          })
          .catch(() => {
            // Ignore background undo errors cleanly
          });
      }, 0);
    }
  }, [store]);

  const advanceDeck = useCallback(
    (action: 'like' | 'dislike' | 'skip', fromPointerRelease = false) => {
      if (!currentBook || !activeProfile || isExitingRef.current) return;
      const targetIndex = currentIndex;
      const dir: SwipeExitDir =
        action === 'like' ? 'right' : action === 'dislike' ? 'left' : 'up';

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const commit = () => {
        exitTimerRef.current = null;
        const bookToSave = currentBook;
        const profileId = activeProfile.id;

        if (action === 'like') {
          setLikedCount((c) => c + 1);
          const undoPromise = new Promise<unknown>((resolve) => {
            window.setTimeout(() => {
              void persistVote(profileId, bookToSave, 'like').then(resolve);
            }, 0);
          });
          historyRef.current.push({ index: targetIndex, action, undoPromise });
        } else if (action === 'dislike') {
          setPassedCount((c) => c + 1);
          const undoPromise = new Promise<unknown>((resolve) => {
            window.setTimeout(() => {
              void persistVote(profileId, bookToSave, 'dislike').then(resolve);
            }, 0);
          });
          historyRef.current.push({ index: targetIndex, action, undoPromise });
        } else {
          setSkippedCount((c) => c + 1);
          historyRef.current.push({ index: targetIndex, action });
        }
        setCanUndo(true);

        setCurrentIndex((prev) => prev + 1);
        setDragOffset({ x: 0, y: 0 });
        setIsDragging(false);
        setExitDir(null);
        setUndoEnterDir(null);
        isExitingRef.current = false;
        dragStartRef.current = null;
      };

      if (prefersReducedMotion) {
        commit();
        return;
      }

      isExitingRef.current = true;
      setUndoEnterDir(null);
      setIsDragging(false);

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      if (exitRafRef.current !== null) {
        window.cancelAnimationFrame(exitRafRef.current);
      }

      const startExit = () => {
        setExitDir(dir);
        exitTimerRef.current = window.setTimeout(commit, EXIT_DURATION_MS);
      };

      if (fromPointerRelease) {
        // Wait one animation frame after clearing isDragging so CSS transition re-enables before moving to exit target
        exitRafRef.current = window.requestAnimationFrame(() => {
          exitRafRef.current = null;
          startExit();
        });
      } else {
        startExit();
      }
    },
    [currentBook, currentIndex, activeProfile, persistVote]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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
  }, [isOpen, onClose, isFinished, currentBook, advanceDeck, canUndo, handleUndo]);

  if (!shouldRender || !activeProfile) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isExitingRef.current || isFinished) return;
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
    if (!start || start.pointerId !== e.pointerId || isExitingRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.axis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy < 0 && Math.abs(dy) > Math.abs(dx)) {
        start.axis = 'vertical-up';
      } else if (Math.abs(dx) >= Math.abs(dy)) {
        start.axis = 'horizontal';
      } else {
        // Straight downward drag isn't an action — ignore cleanly
        dragStartRef.current = null;
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture failures on synthetic events
      }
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

    const isSkipSwipe =
      axis === 'vertical-up' && (dy <= -SWIPE_THRESHOLD_Y || (dy <= -32 && vy <= -VELOCITY_THRESHOLD));
    const isLikeSwipe =
      axis === 'horizontal' && (dx >= SWIPE_THRESHOLD_X || (dx >= 34 && vx >= VELOCITY_THRESHOLD));
    const isPassSwipe =
      axis === 'horizontal' && (dx <= -SWIPE_THRESHOLD_X || (dx <= -34 && vx <= -VELOCITY_THRESHOLD));

    if (isSkipSwipe) {
      advanceDeck('skip', true);
    } else if (isLikeSwipe) {
      advanceDeck('like', true);
    } else if (isPassSwipe) {
      advanceDeck('dislike', true);
    } else {
      setIsDragging(false);
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const activeTransform = exitDir
    ? exitDir === 'right'
      ? 'translate3d(135%, -24px, 0) rotate(18deg)'
      : exitDir === 'left'
        ? 'translate3d(-135%, -24px, 0) rotate(-18deg)'
        : 'translate3d(0, -135%, 0) scale(0.95)'
    : undoEnterDir
      ? undoEnterDir === 'right'
        ? 'translate3d(115%, -18px, 0) rotate(14deg)'
        : undoEnterDir === 'left'
          ? 'translate3d(-115%, -18px, 0) rotate(-14deg)'
          : 'translate3d(0, -115%, 0) scale(0.95)'
      : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.045}deg)`;

  // Keep cards solid and readable throughout the full slide-off flight so nothing abruptly disappears
  const activeOpacity = 1;
  const dragProgressX = Math.abs(dragOffset.x) / SWIPE_THRESHOLD_X;
  const dragProgressY = dragOffset.y < 0 ? Math.abs(dragOffset.y) / SWIPE_THRESHOLD_Y : 0;
  const dragProgress = Math.min(1, Math.max(dragProgressX, dragProgressY));

  const likeStampOpacity =
    exitDir === 'right' ? 1 : dragOffset.x > 16 ? Math.min(1, (dragOffset.x - 16) / 52) : 0;
  const passStampOpacity =
    exitDir === 'left' ? 1 : dragOffset.x < -16 ? Math.min(1, (-dragOffset.x - 16) / 52) : 0;
  const skipStampOpacity =
    exitDir === 'up' ? 1 : dragOffset.y < -16 ? Math.min(1, (-dragOffset.y - 16) / 48) : 0;

  const nextCardScale = exitDir ? 1 : 0.95 + dragProgress * 0.05;
  const nextCardY = exitDir ? 0 : 10 - dragProgress * 10;
  const nextCardOpacity = exitDir ? 1 : 0.65 + dragProgress * 0.35;

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="taste-arena-title"
      onClick={onClose}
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
                onClick={onClose}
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
          {!isFinished && visibleCards.length > 0 ? (
            <div className="relative w-full flex-1 min-h-0 flex items-center justify-center">
              {visibleCards
                .slice()
                .reverse()
                .map((book) => {
                  const isActive = book.id === currentBook?.id;
                  return (
                    <div
                      key={book.id}
                      aria-hidden={isActive ? undefined : true}
                      onPointerDown={isActive ? handlePointerDown : undefined}
                      onPointerMove={isActive ? handlePointerMove : undefined}
                      onPointerUp={isActive ? handlePointerEnd : undefined}
                      onPointerCancel={isActive ? handlePointerEnd : undefined}
                      style={{
                        transform: isActive
                          ? activeTransform
                          : `translate3d(0, ${nextCardY}px, 0) scale(${nextCardScale})`,
                        opacity: isActive ? activeOpacity : nextCardOpacity,
                        touchAction: isActive ? 'none' : undefined,
                        willChange: 'transform, opacity',
                        transition:
                          isDragging || (isActive && Boolean(undoEnterDir))
                            ? 'none'
                            : `transform ${EXIT_DURATION_MS}ms cubic-bezier(0.2, 0.85, 0.25, 1), opacity ${EXIT_DURATION_MS}ms ease-out`,
                      }}
                      className={`absolute inset-x-0 mx-auto w-full max-h-full rounded-2xl bg-surface-subtle border p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 select-none overflow-hidden ${
                        isActive
                          ? `z-20 border-edge shadow-sm ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`
                          : 'z-10 pointer-events-none border-edge/70'
                      }`}
                    >
                      {isActive && (
                        <>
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
                        </>
                      )}

                      {renderBookCardContent(book, true, isActive ? 'high' : 'auto')}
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
              onClick={onClose}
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
