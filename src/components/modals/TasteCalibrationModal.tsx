import React, { useState, useMemo, useEffect } from 'react';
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

  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen && Boolean(activeProfile));

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const starterSeedBooks = useMemo(
    () => catalogBooks.map((r) => catalogBookRecordToBook(r)) as Book[],
    [catalogBooks]
  );

  // Generate a cluster-diverse slate of books tailored for this reader
  const candidateBooks = useMemo(() => {
    if (!isOpen || !activeProfile) return [];

    // Exclude books already rated, loved, wishlisted, discarded, or voted in earlier batches
    const excludedIds = new Set<string>(batchExcludedIds);
    for (const v of votes) {
      excludedIds.add(v.book.id);
    }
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
    votes,
  ]);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
      setVotes([]);
      setBatchExcludedIds([]);
      setIsSubmitting(false);
    }
  }, [isOpen, effectiveProfileId]);

  if (!shouldRender || !activeProfile) return null;

  const currentBook = candidateBooks[currentIndex];
  const isFinished = candidateBooks.length === 0 || currentIndex >= candidateBooks.length;
  const likeCount = votes.filter((v) => v.vote === 'like').length;
  const dislikeCount = votes.filter((v) => v.vote === 'dislike').length;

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

  const handleVote = (vote: 'like' | 'dislike') => {
    if (!currentBook) return;
    const nextVotes = [...votes, { book: currentBook, vote }];
    setVotes(nextVotes);
    if (currentIndex + 1 < candidateBooks.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setCurrentIndex(candidateBooks.length);
    }
  };

  const handleSkip = () => {
    if (currentIndex + 1 < candidateBooks.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setCurrentIndex(candidateBooks.length);
    }
  };

  const handleLoadNextBatch = () => {
    const shownIds = candidateBooks.map((b) => b.id);
    setBatchExcludedIds((prev) => Array.from(new Set([...prev, ...shownIds])));
    setCurrentIndex(0);
  };

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="taste-arena-title"
      onClick={onClose}
      className={`sheet-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim backdrop-blur-xs${
        isClosing ? ' is-closing' : ''
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md rounded-2xl bg-surface border border-edge shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-edge-subtle flex items-center justify-between gap-3 bg-surface-subtle/50">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Icon name="sparkles" className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="taste-arena-title" className="text-sm font-bold text-ink leading-tight truncate">
                Taste Calibration Arena
              </h2>
              <p className="text-[11px] text-ink-secondary leading-tight mt-0.5 truncate">
                Tuning recommendations for <strong className="text-ink">{activeProfile.name}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Taste Arena"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors shrink-0 cursor-pointer"
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>

        {/* Arena Body */}
        <div className="p-5 flex-1 overflow-y-auto">
          {!isFinished && currentBook ? (
            <div className="space-y-4">
              {/* Progress counter */}
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-ink-muted">
                <span>
                  Book {currentIndex + 1} of {candidateBooks.length}
                </span>
                <span>
                  {votes.length} voted · {likeCount} liked
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 rounded-full"
                  style={{ width: `${((currentIndex + 1) / candidateBooks.length) * 100}%` }}
                />
              </div>

              {/* Book Card */}
              <div className="rounded-2xl bg-surface-subtle/80 border border-edge/80 p-4 flex flex-col items-center text-center space-y-3">
                <div className="w-36 sm:w-44 aspect-[3/4] shadow-cover rounded-xl overflow-hidden shrink-0 bg-surface">
                  <BookCover
                    book={currentBook}
                    size="grid"
                    aspectRatio="portrait"
                    noShadow
                    className="w-full h-full"
                  />
                </div>

                <div className="space-y-1 w-full max-w-xs">
                  <h3 className="text-sm sm:text-base font-bold text-ink leading-snug line-clamp-2">
                    {currentBook.title}
                  </h3>
                  <p className="text-xs text-ink-secondary truncate">
                    {Array.isArray(currentBook.authors)
                      ? currentBook.authors.join(', ')
                      : 'Unknown Author'}
                  </p>

                  <div className="pt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                    {currentBook.readingStage && (
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-semibold">
                        {currentBook.readingStage}
                      </span>
                    )}
                    {typeof currentBook.ageMin === 'number' && (
                      <span className="px-2 py-0.5 rounded-full bg-surface border border-edge text-[10px] font-medium text-ink-muted">
                        Ages {currentBook.ageMin}
                        {currentBook.ageMax ? `–${currentBook.ageMax}` : '+'}
                      </span>
                    )}
                    {(formatBookSeriesLabel(currentBook.series) || getBookSeriesName(currentBook)) && (
                      <span className="px-2 py-0.5 rounded-full bg-accent/15 text-accent text-[10px] font-medium truncate max-w-[150px]">
                        {formatBookSeriesLabel(currentBook.series) || getBookSeriesName(currentBook)}
                      </span>
                    )}
                  </div>

                  {Array.isArray(currentBook.tags) && currentBook.tags.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center justify-center gap-1">
                      {currentBook.tags.slice(0, 3).map((tag) => (
                        <span key={tag.slug} className="text-[10px] text-ink-muted">
                          #{tag.slug}
                        </span>
                      ))}
                    </div>
                  )}

                  {(getBookSummaryPitch(currentBook) || getBookSynopsis(currentBook)) && (
                    <p className="pt-1.5 text-[11px] text-ink-secondary leading-relaxed line-clamp-3">
                      {getBookSummaryPitch(currentBook) || getBookSynopsis(currentBook)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <span className="w-12 h-12 rounded-full bg-primary/15 text-primary inline-flex items-center justify-center mx-auto">
                <Icon name="check" className="w-6 h-6" />
              </span>
              <h3 className="text-base font-bold text-ink">
                {votes.length > 0 ? 'Batch Complete!' : 'All Available Books Reviewed'}
              </h3>
              <p className="text-xs text-ink-secondary max-w-xs mx-auto leading-relaxed">
                {votes.length > 0
                  ? `Recorded ${likeCount} liked and ${dislikeCount} skipped books for ${activeProfile.name}. Save these votes to update recommendations immediately or vote on another diverse batch.`
                  : `You've voted through the current diverse book pool for ${activeProfile.name}.`}
              </p>
              {candidateBooks.length > 0 || votes.length > 0 ? (
                <button
                  type="button"
                  onClick={handleLoadNextBatch}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                >
                  <Icon name="refresh" className="w-3.5 h-3.5" />
                  <span>Vote on another batch</span>
                </button>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-edge-subtle bg-surface-subtle/50 flex flex-col gap-2">
          {!isFinished ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-action="taste-dislike"
                onClick={() => handleVote('dislike')}
                disabled={isSubmitting}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-surface border border-edge hover:bg-surface-elevated text-ink-secondary hover:text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>✕</span>
                <span>Not for them</span>
              </button>

              <button
                type="button"
                data-action="taste-skip"
                onClick={handleSkip}
                disabled={isSubmitting}
                className="min-h-[44px] px-3 py-2 rounded-xl text-ink-muted hover:text-ink text-xs font-medium transition-colors cursor-pointer"
              >
                Skip
              </button>

              <button
                type="button"
                data-action="taste-like"
                onClick={() => handleVote('like')}
                disabled={isSubmitting}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              >
                <Icon name="heart" className="w-3.5 h-3.5" />
                <span>Love / Like</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-action="taste-finish"
              onClick={() => void handleFinish()}
              disabled={isSubmitting}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Icon name="check" className="w-4 h-4" />
              <span>{votes.length > 0 ? 'Save & Apply Taste Profile' : 'Done'}</span>
            </button>
          )}

          {!isFinished && votes.length > 0 && (
            <button
              type="button"
              onClick={() => void handleFinish()}
              disabled={isSubmitting}
              className="text-[11px] font-semibold text-primary hover:underline text-center cursor-pointer mt-1"
            >
              Save progress now ({likeCount} liked · {dislikeCount} skipped)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
