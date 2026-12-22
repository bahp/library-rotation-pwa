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
import type { Book } from '../../types/models.js';

interface TasteCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetProfileId?: string | null;
}

const SWIPE_THRESHOLD_PX = 84;
const EXIT_DURATION_MS = 210;

type SwipeExitDir = 'left' | 'right' | 'up';

const renderBookCardContent = (book: Book) => {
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

  const [currentIndex, setCurrentIndex] = useState(0);
  const [votes, setVotes] = useState<Array<{ book: Book; vote: 'like' | 'dislike' }>>([]);
  const [batchExcludedIds, setBatchExcludedIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Interactive swipe gesture state
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<SwipeExitDir | null>(null);

  const dragStartRef = useRef<{ x: number; y: number; pointerId: number; locked: boolean } | null>(
    null
  );
  const exitTimerRef = useRef<number | null>(null);
  const isExitingRef = useRef(false);

  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen && Boolean(activeProfile));

  const starterSeedBooks = useMemo(
    () => catalogBooks.map((r) => catalogBookRecordToBook(r)) as Book[],
    [catalogBooks]
  );

  // Generate a cluster-diverse slate of books tailored for this reader
  const candidateBooks = useMemo(() => {
    if (!isOpen || !activeProfile) return [];

    // Exclude books already rated, loved, wishlisted, discarded, or shown in earlier batches
    const excludedIds = new Set<string>(batchExcludedIds);
    for (const b of state.books) {
      if (b.userRatings?.[activeProfile.id] !== undefined) excludedIds.add(b.id);
      if (b.discardedByProfileIds?.includes(activeProfile.id)) excludedIds.add(b.id);
      if (b.loved && (b.owners || []).includes(activeProfile.id)) excludedIds.add(b.id);
      if (
        normalizeCollectionStatus(b.collectionStatus) === 'wishlist' &&
        ((b.owners || []).includes(activeProfile.id) || (b.owners || []).includes('shared'))
      ) {
        excludedIds.add(b.id);
      }
    }

    // Combine current catalog + starter seed pool to guarantee diverse cluster coverage
    const poolMap = new Map<string, Book>();
    for (const b of state.books) {
      if (!excludedIds.has(b.id)) poolMap.set(b.id, b);
    }
    for (const starter of starterSeedBooks) {
      const dupKey = starter.isbn13
        ? Array.from(poolMap.values()).some((x) => x.isbn13 && x.isbn13 === starter.isbn13)
        : false;
      if (!poolMap.has(starter.id) && !excludedIds.has(starter.id) && !dupKey) {
        poolMap.set(starter.id, starter);
      }
    }

    const pool = Array.from(poolMap.values());
    return selectClusterDiverseStarterBooks(pool, {
      count: 8,
      age: activeProfile.age,
      readingStage: activeProfile.readingStage,
    });
  }, [
    isOpen,
    activeProfile?.id,
    activeProfile?.age,
    activeProfile?.readingStage,
    state.books,
    starterSeedBooks,
    batchExcludedIds,
  ]);

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      clearExitTimer();
      isExitingRef.current = false;
      dragStartRef.current = null;
      setDragOffset({ x: 0, y: 0 });
      setIsDragging(false);
      setExitDir(null);
      setCurrentIndex(0);
      setVotes([]);
      setBatchExcludedIds([]);
      setIsSubmitting(false);
    } else {
      clearExitTimer();
    }
    return clearExitTimer;
  }, [isOpen, effectiveProfileId, clearExitTimer]);

  const currentBook = candidateBooks[currentIndex];
  const nextBook = candidateBooks[currentIndex + 1];
  const isFinished = candidateBooks.length === 0 || currentIndex >= candidateBooks.length;
  const likeCount = votes.filter((v) => v.vote === 'like').length;
  const dislikeCount = votes.filter((v) => v.vote === 'dislike').length;

  const advanceDeck = useCallback(
    (action: 'like' | 'dislike' | 'skip') => {
      if (!currentBook || isSubmitting || isExitingRef.current) return;
      const dir: SwipeExitDir =
        action === 'like' ? 'right' : action === 'dislike' ? 'left' : 'up';

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const commit = () => {
        if (action === 'like' || action === 'dislike') {
          setVotes((prev) => [...prev, { book: currentBook, vote: action }]);
        }
        setCurrentIndex((prev) => (prev + 1 < candidateBooks.length ? prev + 1 : candidateBooks.length));
        setDragOffset({ x: 0, y: 0 });
        setIsDragging(false);
        setExitDir(null);
        isExitingRef.current = false;
        dragStartRef.current = null;
      };

      if (prefersReducedMotion) {
        commit();
        return;
      }

      isExitingRef.current = true;
      setIsDragging(false);
      setExitDir(dir);
      clearExitTimer();
      exitTimerRef.current = window.setTimeout(commit, EXIT_DURATION_MS);
    },
    [currentBook, isSubmitting, candidateBooks.length, clearExitTimer]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!isFinished && currentBook && !isSubmitting) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          advanceDeck('dislike');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          advanceDeck('like');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, isFinished, currentBook, isSubmitting, advanceDeck]);

  if (!shouldRender || !activeProfile) return null;

  const progressPct = isFinished
    ? 100
    : candidateBooks.length > 0
      ? Math.round(((currentIndex + 1) / candidateBooks.length) * 100)
      : 0;

  const handleFinish = async (finalVotes = votes) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (finalVotes.length > 0) {
        await store.applyTasteCalibrationVotes(activeProfile.id, finalVotes);
      }
      const notifs = state.notifications || [];
      const calibNotif = notifs.find(
        (n) => n.alertKey === `taste-calibration::${activeProfile.id}` && !n.dismissed
      );
      if (calibNotif) {
        await store.dismissNotificationAlert(calibNotif.id);
      }
      onClose();
    } catch (_) {
      setIsSubmitting(false);
    }
  };

  const handleLoadNextBatch = () => {
    const shownIds = candidateBooks.map((b) => b.id);
    setBatchExcludedIds((prev) => Array.from(new Set([...prev, ...shownIds])));
    setCurrentIndex(0);
    setDragOffset({ x: 0, y: 0 });
    setExitDir(null);
    isExitingRef.current = false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isExitingRef.current || isSubmitting || isFinished) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      locked: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId || isExitingRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        // Vertical gesture — release so normal scroll works without interference
        dragStartRef.current = null;
        return;
      }
      start.locked = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture failures on synthetic events
      }
      setIsDragging(true);
    }

    setDragOffset({ x: dx, y: dy * 0.18 });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const wasLocked = start.locked;
    dragStartRef.current = null;

    if (!wasLocked) return;

    if (dx >= SWIPE_THRESHOLD_PX) {
      advanceDeck('like');
    } else if (dx <= -SWIPE_THRESHOLD_PX) {
      advanceDeck('dislike');
    } else {
      setIsDragging(false);
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const activeTransform = exitDir
    ? exitDir === 'right'
      ? 'translate3d(118%, -18px, 0) rotate(14deg)'
      : exitDir === 'left'
        ? 'translate3d(-118%, -18px, 0) rotate(-14deg)'
        : 'translate3d(0, -34px, 0) scale(0.95)'
    : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.045}deg)`;

  const activeOpacity = exitDir === 'up' ? 0 : exitDir ? 0.25 : 1;
  const dragProgress = Math.min(1, Math.abs(dragOffset.x) / SWIPE_THRESHOLD_PX);
  const likeStampOpacity =
    exitDir === 'right' ? 1 : dragOffset.x > 16 ? Math.min(1, (dragOffset.x - 16) / 62) : 0;
  const passStampOpacity =
    exitDir === 'left' ? 1 : dragOffset.x < -16 ? Math.min(1, (-dragOffset.x - 16) / 62) : 0;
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
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle space-y-2.5 shrink-0">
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
              <p className="text-xs text-ink-secondary mt-0.5 font-mono-tabular">
                {!isFinished && candidateBooks.length > 0
                  ? `${currentIndex + 1} of ${candidateBooks.length}${
                      votes.length > 0 ? ` · ${likeCount} liked` : ''
                    }`
                  : `${votes.length} voted · ${likeCount} liked`}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Taste Arena"
              className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
            >
              <Icon name="close" className="w-5 h-5" />
            </button>
          </div>

          {/* Thin Progress Line */}
          <div className="h-[3px] w-full rounded-full bg-edge-subtle/80 overflow-hidden">
            <div
              className="h-full rounded-full lr-progress-fill transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Arena Body */}
        <div className="flex-1 min-h-0 px-5 py-4 flex flex-col justify-center overflow-hidden">
          {!isFinished && currentBook ? (
            <div className="relative w-full flex-1 min-h-0 flex items-center justify-center">
              {/* Next Card Peek */}
              {nextBook && (
                <div
                  key={`peek-${nextBook.id}`}
                  aria-hidden="true"
                  style={{
                    transform: `translate3d(0, ${nextCardY}px, 0) scale(${nextCardScale})`,
                    opacity: nextCardOpacity,
                    transition: isDragging
                      ? 'none'
                      : 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms ease-out',
                  }}
                  className="pointer-events-none absolute inset-x-0 mx-auto w-full max-h-full rounded-2xl bg-surface-subtle border border-edge/70 p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 overflow-hidden"
                >
                  {renderBookCardContent(nextBook)}
                </div>
              )}

              {/* Active Draggable Card */}
              <div
                key={currentBook.id}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                style={{
                  transform: activeTransform,
                  opacity: activeOpacity,
                  touchAction: 'pan-y',
                  transition: isDragging
                    ? 'none'
                    : `transform ${EXIT_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${EXIT_DURATION_MS}ms ease-out`,
                }}
                className={`relative z-10 w-full max-h-full rounded-2xl bg-surface-subtle border border-edge shadow-sm p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 select-none overflow-hidden ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                {/* Live swipe direction stamps */}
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
                  className="pointer-events-none absolute top-4 right-4 z-20 px-2.5 py-1 rounded-lg border-2 border-danger bg-surface/92 text-danger font-display text-xs font-bold tracking-wider uppercase rotate-12 shadow-xs"
                >
                  Pass
                </span>

                {renderBookCardContent(currentBook)}
              </div>
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <span className="w-12 h-12 rounded-full bg-primary/12 text-primary inline-flex items-center justify-center mx-auto">
                <Icon name="check" className="w-6 h-6" />
              </span>
              <h3 className="font-display text-lg font-semibold text-ink">
                {votes.length > 0 ? 'Batch Complete' : 'All Available Books Reviewed'}
              </h3>
              <p className="text-xs text-ink-secondary max-w-xs mx-auto leading-relaxed">
                {votes.length > 0
                  ? `Recorded ${likeCount} liked and ${dislikeCount} passed books for ${activeProfile.name}. Save to update recommendations or continue with another batch.`
                  : `You've voted through the current diverse book pool for ${activeProfile.name}.`}
              </p>
              {candidateBooks.length > 0 || votes.length > 0 ? (
                <button
                  type="button"
                  onClick={handleLoadNextBatch}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-surface-subtle hover:bg-surface-elevated active:scale-[0.96] border border-edge text-xs font-semibold text-ink transition-[transform,background-color] cursor-pointer"
                >
                  <Icon name="refresh" className="w-3.5 h-3.5" />
                  <span>Vote on another batch</span>
                </button>
              ) : null}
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
                    disabled={isSubmitting}
                    aria-label="Pass"
                    className="w-14 h-14 rounded-full bg-surface border border-edge shadow-xs text-danger/85 hover:text-danger hover:border-danger/45 hover:bg-danger/8 active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,border-color,color,box-shadow] duration-150 disabled:opacity-50 cursor-pointer"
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
                    disabled={isSubmitting}
                    aria-label="Skip"
                    className="w-12 h-12 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,border-color,color,box-shadow] duration-150 disabled:opacity-50 cursor-pointer"
                  >
                    <Icon name="arrowRight" className="w-5 h-5" strokeWidth={2} />
                  </button>
                  <span className="text-[11px] font-medium text-ink-muted">Skip</span>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    data-action="taste-like"
                    onClick={() => advanceDeck('like')}
                    disabled={isSubmitting}
                    aria-label="Like"
                    className="w-14 h-14 rounded-full bg-primary hover:bg-primary-hover text-primary-fg shadow-sm active:scale-[0.9] flex items-center justify-center transition-[transform,background-color,box-shadow] duration-150 disabled:opacity-50 cursor-pointer"
                  >
                    <Icon name="heartFilled" className="w-6 h-6" />
                  </button>
                  <span className="text-[11px] font-medium text-ink-muted">Like</span>
                </div>
              </div>

              {votes.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleFinish()}
                  disabled={isSubmitting}
                  className="min-h-[32px] px-3 rounded-full text-[11px] font-semibold text-primary hover:bg-primary/8 active:scale-[0.97] transition-[transform,background-color] cursor-pointer"
                >
                  Save progress ({likeCount} liked · {dislikeCount} passed)
                </button>
              ) : (
                <p className="text-[11px] text-ink-muted">
                  Swipe left to pass, right to like
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-action="taste-finish"
              onClick={() => void handleFinish()}
              disabled={isSubmitting}
              className="w-full min-h-[46px] px-4 py-2 rounded-full bg-primary hover:bg-primary-hover active:scale-[0.98] text-primary-fg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-[transform,background-color] shadow-xs cursor-pointer"
            >
              <Icon name="check" className="w-4 h-4" />
              <span>{votes.length > 0 ? 'Save & Apply' : 'Done'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
