import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import type { Book, CoverAspectRatio } from '../../types/models.js';

const INITIAL_LIMIT = 12;
const PAGE_STEP = 20;

interface LibrarianBookPickerSheetProps {
  isOpen: boolean;
  books: Book[];
  coverAspectRatio: CoverAspectRatio;
  onSelectBook: (book: Book) => void;
  onClose: () => void;
}

export const LibrarianBookPickerSheet: React.FC<LibrarianBookPickerSheetProps> = ({
  isOpen,
  books,
  coverAspectRatio,
  onSelectBook,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_LIMIT);
  const deferredQuery = useDeferredValue(query);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setVisibleLimit(INITIAL_LIMIT);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 180);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setVisibleLimit(INITIAL_LIMIT);
  }, [deferredQuery]);

  const matchingBooks = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter((b) => {
      const title = (b.title || '').toLowerCase();
      const authors = Array.isArray(b.authors) ? b.authors.join(' ').toLowerCase() : '';
      const series = (b.series?.name || '').toLowerCase();
      const isbn = (b.isbn13 || '').toLowerCase();
      return (
        title.includes(q) ||
        authors.includes(q) ||
        series.includes(q) ||
        isbn.includes(q)
      );
    });
  }, [books, deferredQuery]);

  const visibleBooks = useMemo(
    () => matchingBooks.slice(0, visibleLimit),
    [matchingBooks, visibleLimit]
  );

  const remainingCount = Math.max(0, matchingBooks.length - visibleBooks.length);
  const hasQuery = deferredQuery.trim().length > 0;

  if (!isOpen) return null;

  return (
    <div
      data-backdrop-action="close-librarian-book-picker"
      onClick={onClose}
      className="sheet-backdrop fixed inset-0 z-[70] bg-scrim-dense flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="librarian-book-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-lg h-[78dvh] sm:h-[600px] sm:max-h-[78vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border-0 sm:border border-edge shadow-2xl overflow-hidden"
      >
        <div className="pt-2.5 sm:pt-0 shrink-0">
          <div
            className="w-10 h-1 rounded-full bg-ink/20 mx-auto sm:hidden mb-2"
            aria-hidden="true"
          />
          <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 border-b border-edge-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              <BunkoIllustration variant="avatar" className="w-8 h-8 shrink-0" />
              <div className="min-w-0">
                <h2
                  id="librarian-book-picker-title"
                  className="font-display text-base font-semibold text-ink leading-tight truncate"
                >
                  Ask Bunko about a book
                </h2>
                <p className="text-[11px] text-ink-muted leading-tight">
                  Search {books.length.toLocaleString()} {books.length === 1 ? 'book' : 'books'} in your library
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close book picker"
              className="w-9 h-9 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary hover:text-ink flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>

          <div className="px-4 sm:px-5 py-3 border-b border-edge-subtle">
            <div className="relative flex items-center">
              <Icon
                name="search"
                className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, author, series, or ISBN…"
                aria-label="Search books to ask Bunko about"
                className="w-full min-h-[42px] pl-9 pr-9 rounded-xl bg-surface-subtle border border-edge text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary/70 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-full text-ink-muted hover:text-ink hover:bg-surface-elevated flex items-center justify-center absolute right-2 cursor-pointer"
                >
                  <Icon name="close" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 py-2 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
          {visibleBooks.length > 0 ? (
            <>
              <div className="px-2 pt-1 pb-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span>
                  {hasQuery
                    ? `${matchingBooks.length} ${matchingBooks.length === 1 ? 'match' : 'matches'}`
                    : `Showing ${visibleBooks.length} of ${books.length}`}
                </span>
                {!hasQuery && remainingCount > 0 && (
                  <span>Type above to filter instantly</span>
                )}
              </div>

              <div className="divide-y divide-edge-subtle/70">
                {visibleBooks.map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => onSelectBook(book)}
                    className="w-full min-h-[62px] px-2 py-2.5 flex items-center gap-3 text-left rounded-xl hover:bg-surface-subtle/70 transition-colors cursor-pointer"
                  >
                    <div className="w-10 shrink-0 rounded-md overflow-hidden ring-1 ring-hairline bg-surface-subtle">
                      <BookCover
                        book={book}
                        size="grid"
                        flush
                        aspectRatio={coverAspectRatio}
                        noShadow
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-display text-sm font-semibold text-ink truncate">
                        {book.title}
                      </p>
                      <p className="text-xs text-ink-secondary truncate">
                        {Array.isArray(book.authors) && book.authors.length > 0
                          ? book.authors.join(', ')
                          : 'Unknown Author'}
                        {book.series?.name ? ` · ${book.series.name}` : ''}
                      </p>
                    </div>
                    <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                  </button>
                ))}
              </div>

              {remainingCount > 0 && (
                <div className="pt-2.5 pb-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
                  >
                    Show {Math.min(PAGE_STEP, remainingCount)} more ({remainingCount} left)
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="py-10 px-4 text-center space-y-1.5">
              <p className="text-sm font-medium text-ink">No matching books</p>
              <p className="text-xs text-ink-muted">
                Try searching by a different title, author, or series name.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
