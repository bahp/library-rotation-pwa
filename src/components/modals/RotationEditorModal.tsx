import React, { useState, useMemo, useRef } from 'react';
import { useLibraryData } from '../../context/AppContext.js';
import { BookAgePill, BookListItem, BookListSignalIcons, ListSelectionTick, type BookListItemMetaPart } from '../common/BookListItem.js';
import { extractBookPublicationYear } from '../common/BookCoverCard.js';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  getBookTagSlugs,
  humanizeTagSlug,
} from '../../types/models.js';
import type { Book } from '../../types/models.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import { ModalShell } from '../common/ModalShell';
import { ModalCloseButton } from '../common/ModalCloseButton';

interface RotationEditorModalProps {
  modalMode: 'replace' | 'add' | null;
  rotationId: string | null;
  targetBookId: string | null;
  onClose: () => void;
}

export const RotationEditorModal: React.FC<RotationEditorModalProps> = ({
  modalMode,
  rotationId,
  targetBookId,
  onClose,
}) => {
  const { state, store, activeProfile } = useLibraryData();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAddIds, setSelectedAddIds] = useState<string[]>([]);

  const rotation = state.rotations.find((r) => r.id === rotationId);
  const targetBook = state.books.find((b) => b.id === targetBookId);

  // Eligible off-shelf books (owned, good condition, not currently in rotation, not excluded)
  const offShelfBooks = useMemo(() => {
    if (!rotation) return [];
    const currentShelfIds = new Set(rotation.bookIds);

    return state.books.filter((b) => {
      if (b.collectionStatus && b.collectionStatus !== 'owned') return false;
      if (b.excludeFromRotations) return false;
      if (currentShelfIds.has(b.id)) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const tagLabels = Array.isArray(b.tags)
        ? b.tags
            .map((t) => (typeof t === 'string' ? t : `${t?.label || ''} ${t?.slug || ''}`))
            .join(' ')
        : '';
      const haystack = `${b.title} ${b.authors.join(' ')} ${getBookTagSlugs(b).join(' ')} ${tagLabels}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [state.books, rotation, searchQuery]);

  const lastRotationRef = useRef(rotation);
  if (rotation) lastRotationRef.current = rotation;
  const activeRotation = rotation ?? lastRotationRef.current;

  useBodyScrollLock(Boolean(modalMode && rotation));
  const { shouldRender, isClosing, backdropRef } = useSheetExit(Boolean(modalMode && rotation));

  if (!shouldRender || !activeRotation) return null;

  const isReplace = modalMode === 'replace';

  const handleSelectReplaceCandidate = async (candidateBook: Book) => {
    if (!targetBookId || !rotationId) return;
    await store.replaceRotationBookManual(rotationId, targetBookId, candidateBook.id);
    onClose();
  };

  const handleToggleAddCandidate = (bookId: string) => {
    setSelectedAddIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const handleConfirmAddManual = async () => {
    if (!rotationId || selectedAddIds.length === 0) return;
    await store.addBooksToRotationManual(rotationId, selectedAddIds);
    onClose();
  };

  return (
    <ModalShell
      layer="top"
      scroll="hidden"
      isClosing={isClosing}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotation-picker-modal-title"
      data-backdrop-action="close-rotation-modal"
      ref={backdropRef}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-xl bg-surface rounded-t-3xl sm:rounded-xl border border-edge shadow-2xl px-5 pt-3 pb-5 sm:p-6 max-h-[92dvh] sm:max-h-[85dvh] flex flex-col pb-safe sm:pb-6"
      >
        <div className="w-10 h-1.5 bg-edge rounded-full mx-auto mb-3 shrink-0 sm:hidden" aria-hidden="true" />
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-edge-subtle">
          <div className="min-w-0">
            <h2
              id="rotation-picker-modal-title"
              className="font-display text-lg font-semibold text-ink truncate"
            >
              {isReplace ? 'Replace Book on Shelf' : 'Add Books to Rotation Shelf'}
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5 truncate">
              {isReplace && targetBook
                ? `Replacing "${targetBook.title}" · Tap a book to replace it`
                : `Adding to "${activeRotation.title}" · Tap books to select`}
            </p>
          </div>

          <ModalCloseButton
            onClick={onClose}
            aria-label="Close modal"
          />
        </div>

        {/* Search Input */}
        <div className="py-3">
          <ClearableInput
            id="rotation-modal-search-input"
            value={searchQuery}
            onValueChange={setSearchQuery}
            placeholder="Search off-shelf books by title, author, or topic…"
            className="px-3.5 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Off-shelf Books List */}
        <div className="overflow-y-auto flex-1 divide-y divide-edge-subtle -mx-5 px-0 sm:-mx-6">
          {offShelfBooks.length === 0 ? (
            <div className="py-8 text-center px-5">
              <p className="text-sm font-medium text-ink-secondary">
                No eligible off-shelf books found.
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Add more books to your catalog or clear the search query.
              </p>
            </div>
          ) : (
            offShelfBooks.map((book) => {
              const isSelected = selectedAddIds.includes(book.id);
              const ageText = formatBookAgeLabel(book.ageMin, book.ageMax, { withPrefix: false });
              const yearText = extractBookPublicationYear(book);
              const formatText = formatBookBinding(book.format);
              const metaParts: BookListItemMetaPart[] = [
                ...(yearText ? [{ text: yearText, className: 'font-mono-tabular' }] : []),
                ...(formatText ? [{ text: formatText }] : []),
              ];
              const topicLabels = Array.isArray(book.tags)
                ? book.tags
                    .map((t) =>
                      typeof t === 'string'
                        ? humanizeTagSlug(t)
                        : t?.label || humanizeTagSlug(t?.slug || '')
                    )
                    .filter(Boolean)
                    .slice(0, 3)
                : [];

              return (
                <BookListItem
                  key={book.id}
                  book={book}
                  as="button"
                  ariaPressed={isReplace ? undefined : isSelected}
                  coverSize="sm"
                  aspectRatio="portrait"
                  titleBadge={
                    <BookListSignalIcons
                      book={book}
                      activeProfileId={activeProfile?.id}
                      showOwnership={false}
                    />
                  }
                  metaLeading={ageText ? <BookAgePill label={ageText} /> : undefined}
                  metaParts={metaParts}
                  onClick={() => {
                    if (isReplace) {
                      handleSelectReplaceCandidate(book);
                    } else {
                      handleToggleAddCandidate(book.id);
                    }
                  }}
                  trailing={
                    isReplace ? (
                      <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-semibold text-primary bg-primary/8 group-hover:bg-primary/14 transition-colors shrink-0">
                        <span>Select</span>
                        <Icon name="chevronRight" className="w-3 h-3" />
                      </span>
                    ) : (
                      <ListSelectionTick selected={isSelected} />
                    )
                  }
                  className={`group min-h-[60px] px-5 sm:px-6 py-2.5 ${
                    isSelected
                      ? 'bg-primary/8 hover:bg-primary/10'
                      : 'hover:bg-surface-subtle/60'
                  }`}
                >
                  {topicLabels.length > 0 && (
                    <p className="text-[11px] text-ink-muted truncate mt-0.5 leading-tight">
                      {topicLabels.join(' · ')}
                    </p>
                  )}
                </BookListItem>
              );
            })
          )}
        </div>

        {/* Footer for Add Mode */}
        {!isReplace && (
          <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-2">
            <span className="text-xs text-ink-secondary font-medium font-mono-tabular">
              {selectedAddIds.length} book{selectedAddIds.length === 1 ? '' : 's'} selected
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] sm:min-h-[36px] px-4 py-1.5 text-xs font-semibold rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-elevated active:scale-[0.98] transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedAddIds.length === 0}
                onClick={handleConfirmAddManual}
                className="min-h-[48px] sm:min-h-[36px] px-4 py-1.5 text-xs font-semibold rounded-lg bg-primary hover:bg-primary-hover text-primary-fg disabled:opacity-40 active:scale-[0.98] transition-all"
              >
                Add to Shelf
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
