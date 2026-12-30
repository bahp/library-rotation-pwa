import React, { useMemo, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import {
  BookAgePill,
  BookListItem,
  BookListSignalIcons,
  ListSelectionTick,
  type BookListItemMetaPart,
} from '../common/BookListItem.js';
import { extractBookPublicationYear } from '../common/BookCoverCard.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  getBookTagSlugs,
  humanizeTagSlug,
} from '../../types/models.js';
import type { Book } from '../../types/models.js';

export interface RotationMatchRow {
  book: Book;
  matchLabel?: string;
  inCooldown?: boolean;
}

interface RotationMatchReviewPanelProps {
  title: string;
  ruleSummary: string;
  hasExplicitCriteria: boolean;
  targetCount: number | null;
  matchedRows: RotationMatchRow[];
  otherBooks: Book[];
  selectedIds: Set<string>;
  activeProfileId?: string;
  defaultShowOther?: boolean;
  extraNote?: string;
  onToggleBook: (bookId: string) => void;
  onSelectAllMatches: () => void;
  onClearSelection: () => void;
}

function formatBookTopics(book: Book): string {
  if (!Array.isArray(book.tags)) return '';
  return book.tags
    .map((t) =>
      typeof t === 'string'
        ? humanizeTagSlug(t)
        : t?.label || humanizeTagSlug(t?.slug || '')
    )
    .filter(Boolean)
    .slice(0, 3)
    .join(' · ');
}

function matchesSearch(book: Book, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const tagLabels = Array.isArray(book.tags)
    ? book.tags
        .map((t) => (typeof t === 'string' ? t : `${t?.label || ''} ${t?.slug || ''}`))
        .join(' ')
    : '';
  const hay = `${book.title} ${book.subtitle || ''} ${book.authors.join(' ')} ${getBookTagSlugs(book).join(' ')} ${tagLabels}`.toLowerCase();
  return hay.includes(q);
}

/**
 * Flat, hairline-divided match review & easy library add-more panel used inside the
 * Create Rotation Wizard (Preset, Custom Rule, and AI Assistant flows).
 * Avoids nested bordered cards inside the slide-up sheet.
 */
export const RotationMatchReviewPanel: React.FC<RotationMatchReviewPanelProps> = ({
  title,
  ruleSummary,
  hasExplicitCriteria,
  targetCount,
  matchedRows,
  otherBooks,
  selectedIds,
  activeProfileId,
  defaultShowOther = false,
  extraNote,
  onToggleBook,
  onSelectAllMatches,
  onClearSelection,
}) => {
  const [showOther, setShowOther] = useState(
    () => defaultShowOther || matchedRows.length === 0 || (targetCount !== null && matchedRows.length < targetCount)
  );
  const [otherSearch, setOtherSearch] = useState('');

  const filteredOtherBooks = useMemo(
    () => otherBooks.filter((book) => matchesSearch(book, otherSearch)),
    [otherBooks, otherSearch]
  );

  const selectedExtraCount = useMemo(
    () => otherBooks.filter((b) => selectedIds.has(b.id)).length,
    [otherBooks, selectedIds]
  );

  const isShortOfTarget =
    hasExplicitCriteria && targetCount !== null && matchedRows.length < targetCount;

  const renderBookRow = (
    book: Book,
    options: { subtitleLine?: string; accentLine?: string; isCooldown?: boolean }
  ) => {
    const checked = selectedIds.has(book.id);
    const ageText = formatBookAgeLabel(book.ageMin, book.ageMax, { withPrefix: false });
    const yearText = extractBookPublicationYear(book);
    const formatText = formatBookBinding(book.format);
    const metaParts: BookListItemMetaPart[] = [
      ...(yearText ? [{ text: yearText, className: 'font-mono-tabular' }] : []),
      ...(formatText ? [{ text: formatText }] : []),
    ];
    const topics = formatBookTopics(book);

    return (
      <BookListItem
        key={book.id}
        book={book}
        as="button"
        ariaPressed={checked}
        coverSize="sm"
        aspectRatio="portrait"
        titleBadge={
          <BookListSignalIcons
            book={book}
            activeProfileId={activeProfileId}
            showOwnership={false}
          />
        }
        metaLeading={ageText ? <BookAgePill label={ageText} /> : undefined}
        metaParts={metaParts}
        onClick={() => onToggleBook(book.id)}
        trailing={<ListSelectionTick selected={checked} />}
        className={`group min-h-[60px] px-4 sm:px-5 py-2.5 ${
          checked
            ? 'bg-primary/8 hover:bg-primary/10'
            : 'hover:bg-surface-subtle/60'
        }`}
      >
        {(options.accentLine || options.isCooldown) && (
          <p className="text-[11px] text-primary font-medium truncate mt-0.5 leading-tight">
            {options.accentLine}
            {options.accentLine && options.isCooldown ? ' · ' : ''}
            {options.isCooldown ? 'Recently rotated' : ''}
          </p>
        )}
        {!options.accentLine && topics && (
          <p className="text-[11px] text-ink-muted truncate mt-0.5 leading-tight">
            {topics}
          </p>
        )}
        {options.subtitleLine && (
          <p className="text-[11px] text-ink-secondary line-clamp-1 mt-0.5 leading-tight">
            {options.subtitleLine}
          </p>
        )}
      </BookListItem>
    );
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Unboxed Summary Strip */}
      <div className="space-y-1">
        <p className="font-display text-base font-semibold text-ink leading-snug">
          {title}
        </p>
        {ruleSummary && (
          <p className="text-xs text-ink-secondary leading-relaxed">{ruleSummary}</p>
        )}
        {extraNote && (
          <p className="text-xs text-ink-secondary leading-relaxed pt-1 border-l-0 italic">
            {extraNote}
          </p>
        )}
      </div>

      {/* Honest Match Status Notice */}
      {hasExplicitCriteria && (
        <div
          data-match-summary="true"
          className="py-2.5 border-y border-edge-subtle flex items-start gap-2.5"
        >
          <Icon
            name={matchedRows.length === 0 ? 'info' : 'check'}
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              matchedRows.length === 0 ? 'text-accent' : 'text-primary'
            }`}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            {matchedRows.length === 0 ? (
              <>
                <p className="font-semibold text-ink">
                  No books in your library matched this rule
                </p>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  {otherBooks.length > 0
                    ? 'No unrelated books were added automatically. Pick any books from your library below to start this shelf.'
                    : 'No unrelated books were added automatically. Add owned books to your library first to start this shelf.'}
                </p>
              </>
            ) : isShortOfTarget ? (
              <>
                <p className="font-semibold text-ink">
                  {matchedRows.length} {matchedRows.length === 1 ? 'book' : 'books'} matched out of {targetCount} requested
                </p>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  Only relevant matches are pre-selected. Add more from your library below if you want a fuller shelf.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-ink">
                  {matchedRows.length} matching {matchedRows.length === 1 ? 'book' : 'books'} found
                </p>
                <p className="text-[11px] text-ink-secondary leading-relaxed">
                  Tap any book to adjust what goes on this shelf{otherBooks.length > 0 ? ', or add more below.' : '.'}
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Matched Books Section */}
      {matchedRows.length > 0 && (
        <section className="space-y-1.5" aria-label="Matching books">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              {hasExplicitCriteria ? 'Matches' : 'Suggested books'} ({matchedRows.length})
            </h3>
            <div className="flex items-center gap-3 text-[11px]">
              <button
                type="button"
                onClick={onSelectAllMatches}
                className="font-semibold text-primary hover:underline cursor-pointer"
              >
                Select all
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-edge-subtle -mx-4 sm:-mx-5 border-t border-edge-subtle">
            {matchedRows.map((row) =>
              renderBookRow(row.book, {
                accentLine: row.matchLabel,
                isCooldown: row.inCooldown,
              })
            )}
          </div>
        </section>
      )}

      {/* Easy Add-More Section for Other Library Books */}
      {otherBooks.length > 0 && (
        <section
          className="pt-2 border-t border-edge-subtle space-y-2.5"
          aria-label="Add more books from library"
        >
          <button
            type="button"
            data-action="toggle-add-more-books"
            aria-expanded={showOther}
            onClick={() => setShowOther((prev) => !prev)}
            className="w-full min-h-[40px] flex items-center justify-between gap-2 text-left cursor-pointer group"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-primary group-hover:underline">
                {showOther ? 'Hide other library books' : 'Add more books from your library'}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {otherBooks.length} other {otherBooks.length === 1 ? 'book' : 'books'} available
                {selectedExtraCount > 0 ? ` · ${selectedExtraCount} added` : ''}
              </p>
            </div>
            <Icon
              name="chevronDown"
              className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
                showOther ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showOther && (
            <div className="space-y-2.5">
              <ClearableInput
                id="wizard-add-more-search"
                value={otherSearch}
                onValueChange={setOtherSearch}
                leadingIcon={<Icon name="search" className="w-4 h-4" />}
                placeholder="Search other library books..."
                className="h-10 rounded-xl bg-surface-subtle text-base sm:text-sm text-ink placeholder:text-ink-muted"
              />

              {filteredOtherBooks.length > 0 ? (
                <div className="divide-y divide-edge-subtle -mx-4 sm:-mx-5 border-t border-edge-subtle">
                  {filteredOtherBooks.map((book) =>
                    renderBookRow(book, {})
                  )}
                </div>
              ) : (
                <p className="text-xs text-ink-secondary text-center py-4">
                  No other books match “{otherSearch}”.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
