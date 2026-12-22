import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.js';
import { BookCover } from '../common/BookCover.js';
import { Icon } from '../common/Icon.js';
import { formatBookBinding } from '../../types/models.js';
import type { Book, RotationShelf } from '../../types/models.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';

interface ShelfPlacementModalProps {
  rotation: RotationShelf | null;
  isOpen: boolean;
  onClose: () => void;
}

type PlacementFilter = 'all' | 'remaining' | 'placed';

export const ShelfPlacementModal: React.FC<ShelfPlacementModalProps> = ({
  rotation,
  isOpen,
  onClose,
}) => {
  const { state, store } = useApp();
  const [filter, setFilter] = useState<PlacementFilter>('all');

  const coverAspect = state.settings?.coverAspectRatio || 'square';

  const shelfBooks = useMemo(() => {
    if (!rotation) return [];
    const bookMap = new Map(state.books.map((b: Book) => [b.id, b]));
    return rotation.bookIds
      .map((id: string) => bookMap.get(id))
      .filter((b): b is Book => Boolean(b));
  }, [rotation, state.books]);

  const lastRotationRef = useRef(rotation);
  if (rotation) lastRotationRef.current = rotation;
  const activeRotation = rotation ?? lastRotationRef.current;

  useBodyScrollLock(isOpen && Boolean(rotation));
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen && Boolean(rotation));

  if (!shouldRender || !activeRotation) return null;
  rotation = activeRotation;

  const placedSet = new Set(rotation.placedBookIds || []);
  const readSet = new Set(rotation.completedBookIds || []);
  const pickedSet = new Set(rotation.pickedBookIds || []);

  const validBookIds = shelfBooks.map((b) => b.id);
  const placedCount = validBookIds.filter((id) => placedSet.has(id)).length;
  const completedIds = validBookIds.filter((id) => readSet.has(id) || pickedSet.has(id));
  const unplacedCompletedIds = completedIds.filter((id) => !placedSet.has(id));
  const remainingCount = validBookIds.filter((id) => !placedSet.has(id)).length;
  const progressPct =
    validBookIds.length > 0 ? Math.round((placedCount / validBookIds.length) * 100) : 0;

  const filteredBooks = shelfBooks.filter((book) => {
    if (filter === 'remaining') return !placedSet.has(book.id);
    if (filter === 'placed') return placedSet.has(book.id);
    return true;
  });

  const handleTogglePlaced = async (bookId: string) => {
    await store.toggleRotationBookPlaced(rotation.id, bookId);
  };

  const handleCheckCompleted = async () => {
    const next = Array.from(new Set([...(rotation.placedBookIds || []), ...completedIds]));
    await store.setRotationBooksPlaced(rotation.id, next);
  };

  const handleCheckAll = async () => {
    await store.setRotationBooksPlaced(rotation.id, validBookIds);
  };

  const handleClearAll = async () => {
    await store.setRotationBooksPlaced(rotation.id, []);
  };

  const allPlaced = shelfBooks.length > 0 && placedCount === shelfBooks.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shelf-placement-title"
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden text-left${
        isClosing ? ' is-closing' : ''
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-lg h-[92dvh] sm:h-[85dvh] sm:max-h-[760px] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="px-5 pt-3.5 border-b border-edge-subtle space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                Shelf Placement Helper
              </p>
              <h2
                id="shelf-placement-title"
                className="font-display text-lg font-semibold text-ink leading-tight truncate mt-0.5"
              >
                {rotation.title}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 font-mono-tabular">
                {placedCount} of {shelfBooks.length} placed
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close shelf placement checklist"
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

          {/* Underline Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter shelf checklist"
            className="grid grid-cols-3 -mb-px"
          >
            {(
              [
                { id: 'all', label: 'All', count: shelfBooks.length },
                { id: 'remaining', label: 'To place', count: remainingCount },
                { id: 'placed', label: 'Placed', count: placedCount },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`relative pb-2.5 pt-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer border-b-2 ${
                    active
                      ? 'border-primary text-ink'
                      : 'border-transparent text-ink-secondary hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full text-[10px] font-semibold font-mono-tabular leading-none transition-colors ${
                      active
                        ? 'bg-primary/10 text-primary'
                        : 'bg-surface-elevated/80 text-ink-muted'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fast Single-Tap Checklist */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-2">
          {filteredBooks.length > 0 ? (
            filteredBooks.map((book) => {
              const isPlaced = placedSet.has(book.id);
              const isRead = readSet.has(book.id);
              const isPicked = pickedSet.has(book.id);
              const primaryAuthor = book.authors[0] || 'Unknown Author';

              const statusTag =
                isPicked && isRead
                  ? 'Picked & Read'
                  : isPicked
                    ? 'Picked'
                    : isRead
                      ? 'Read'
                      : null;

              return (
                <button
                  key={book.id}
                  type="button"
                  data-placement-book-id={book.id}
                  aria-pressed={isPlaced}
                  onClick={() => handleTogglePlaced(book.id)}
                  className={`w-full min-h-[58px] px-3 py-2 rounded-xl border flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isPlaced
                      ? 'bg-surface-subtle border-edge-subtle'
                      : 'bg-surface hover:bg-surface-subtle border-edge'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isPlaced
                        ? 'bg-primary text-primary-fg'
                        : 'border-2 border-edge bg-canvas'
                    }`}
                    aria-hidden="true"
                  >
                    {isPlaced && <Icon name="check" className="w-3.5 h-3.5" />}
                  </span>

                  <BookCover book={book} size="xs" aspectRatio={coverAspect} />

                  <div className="min-w-0 flex-1">
                    <p
                      className={`font-sans text-xs sm:text-sm font-semibold text-ink leading-snug truncate ${
                        isPlaced ? 'line-through opacity-60' : ''
                      }`}
                    >
                      {book.title}
                    </p>
                    <p className="text-[11px] text-ink-secondary truncate mt-0.5">
                      {[primaryAuthor, formatBookBinding(book.format)].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  {statusTag && (
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${
                        isPlaced
                          ? 'bg-surface-elevated text-ink-muted border-edge-subtle'
                          : 'bg-primary/10 text-primary border-primary/30'
                      }`}
                    >
                      {statusTag}
                    </span>
                  )}
                </button>
              );
            })
          ) : (
            <div className="h-full flex items-center justify-center px-6 text-center text-xs text-ink-secondary">
              {filter === 'remaining'
                ? 'All books on this shelf are placed!'
                : 'No books checked off yet.'}
            </div>
          )}
        </div>

        {/* Simplified Single-Row Footer */}
        <div className="px-4 py-3 border-t border-edge-subtle bg-surface-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {allPlaced ? (
              <button
                type="button"
                onClick={handleClearAll}
                className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-secondary hover:text-danger hover:bg-surface transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
              >
                Clear all
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCheckAll}
                  disabled={shelfBooks.length === 0}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated disabled:opacity-45 border border-edge text-xs font-semibold text-ink transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
                >
                  Check all
                </button>
                {placedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold text-ink-secondary hover:text-danger transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </>
            )}
          </div>

          {unplacedCompletedIds.length > 0 && (
            <button
              type="button"
              onClick={handleCheckCompleted}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer shrink-0"
            >
              Check read ({unplacedCompletedIds.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
