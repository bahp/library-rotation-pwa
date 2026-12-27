import React, { memo, useCallback } from 'react';
import { BookListItem, type BookListItemMetaPart } from '../common/BookListItem.js';
import { Icon } from '../common/Icon.js';
import { ProviderAttribution } from '../common/ProviderAttribution.js';
import { SearchResultsSkeleton } from '../common/SkeletonLoaders.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  formatBookLanguage,
  formatCollectionStatus,
} from '../../types/models.js';
import type { Book, CoverAspectRatio } from '../../types/models.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';

export interface SearchMatchEntry {
  candidate: BookCandidate;
  matchedBook: Book | null;
  matchedStatus: string | null;
  isInPersonalLibrary: boolean;
}

export interface SearchResultsListProps {
  variant: 'dropdown' | 'modal';
  query: string;
  keyPrefix: string;
  coverAspectRatio?: CoverAspectRatio;
  libraryMatches: Book[];
  catalogMatchEntries: SearchMatchEntry[];
  onlineCandidates: BookCandidate[];
  onlineMatchEntries: SearchMatchEntry[];
  visibleOnlineEntries: SearchMatchEntry[];
  hideOwnedOnline: boolean;
  hiddenOwnedCount: number;
  isOffline: boolean;
  isSearchingOnline: boolean;
  hasSearchedOnline: boolean;
  onlineError: string | null;
  isGoogleBooksEnabled: boolean;
  isOpenLibraryEnabled: boolean;
  googleBooksConfigStatus: 'configured' | 'unconfigured' | 'checking' | string;
  lastOnlineProviderIds: string[];
  onFilterInLibrary: () => void;
  onInspectLibraryBook: (bookId: string) => void;
  onSelectCandidateEntry: (entry: SearchMatchEntry) => void;
  onToggleHideOwnedOnline: () => void;
  onShowAllOnline: () => void;
  onConfigureGoogleBooks: () => void;
  onTriggerOnlineSearch: () => void;
  onManualEntry: () => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (scrollTop: number) => void;
  containerClassName?: string;
}

const MODAL_GLASS_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--search-glass-card-strong)',
  borderColor: 'var(--search-glass-border)',
};

export function buildCandidateMetaParts(cand: BookCandidate): BookListItemMetaPart[] {
  const parts: BookListItemMetaPart[] = [];
  const age = formatBookAgeLabel(cand.ageMin, cand.ageMax);
  if (age) parts.push({ text: age });
  const binding = formatBookBinding(cand.format);
  if (binding) parts.push({ text: binding });
  if (cand.publishedYear) {
    parts.push({ text: String(cand.publishedYear), className: 'font-mono-tabular' });
  }
  const lang = formatBookLanguage(cand.language);
  if (lang) parts.push({ text: lang, className: 'font-medium text-ink-secondary' });
  return parts;
}

interface LibraryRowProps {
  book: Book;
  coverAspectRatio: CoverAspectRatio;
  variant: 'dropdown' | 'modal';
  onInspect: (bookId: string) => void;
}

const LibrarySearchRow = memo<LibraryRowProps>(({
  book,
  coverAspectRatio,
  variant,
  onInspect,
}) => {
  const handleClick = useCallback(() => {
    onInspect(book.id);
  }, [book.id, onInspect]);

  const lang = formatBookLanguage(book.language);
  const metaParts: BookListItemMetaPart[] = [
    { text: formatCollectionStatus(book.collectionStatus) },
    ...(book.publishedYear ? [{ text: String(book.publishedYear) }] : []),
    ...(lang ? [{ text: lang, className: 'font-medium text-ink-secondary' }] : []),
  ];

  return (
    <BookListItem
      book={book}
      coverSize="xs"
      aspectRatio={coverAspectRatio}
      metaParts={metaParts}
      showChevron
      onClick={handleClick}
      className={
        variant === 'modal'
          ? 'p-3 hover:bg-surface/65 active:scale-[0.995] transition-all'
          : 'p-2.5 hover:bg-surface-elevated transition-colors'
      }
    />
  );
});

interface CatalogRowProps {
  entry: SearchMatchEntry;
  pseudoId: string;
  coverAspectRatio: CoverAspectRatio;
  variant: 'dropdown' | 'modal';
  showAttribution?: boolean;
  onSelect: (entry: SearchMatchEntry) => void;
}

const CatalogSearchRow = memo<CatalogRowProps>(({
  entry,
  pseudoId,
  coverAspectRatio,
  variant,
  showAttribution = false,
  onSelect,
}) => {
  const { candidate: cand, matchedBook, matchedStatus, isInPersonalLibrary } = entry;
  const handleClick = useCallback(() => {
    onSelect(entry);
  }, [entry, onSelect]);

  const matchedBadgeLabel =
    matchedStatus === 'wishlist'
      ? 'Wishlist'
      : matchedStatus === 'library'
        ? 'Loan'
        : 'In Library';

  const statusBadge =
    isInPersonalLibrary && matchedBook ? (
      <span
        data-online-match-status={matchedStatus || 'owned'}
        className={`shrink-0 ${variant === 'modal' ? 'mt-0.5 ' : ''}inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
          matchedStatus === 'wishlist'
            ? 'bg-accent/12 text-accent border-accent/35'
            : 'bg-primary/12 text-primary border-primary/30'
        }`}
      >
        <Icon
          name={matchedStatus === 'wishlist' ? 'wishlist' : 'check'}
          className="w-2.5 h-2.5"
        />
        <span>{matchedBadgeLabel}</span>
      </span>
    ) : undefined;

  const trailing = (
    <span
      aria-hidden="true"
      className={`shrink-0 inline-flex items-center gap-0.5 text-xs whitespace-nowrap transition-transform group-hover:translate-x-0.5 ${
        isInPersonalLibrary
          ? 'font-medium text-ink-secondary group-hover:text-ink'
          : 'font-semibold text-primary'
      }`}
    >
      <span>{isInPersonalLibrary ? 'Open' : 'Add'}</span>
      <Icon
        name="chevronRight"
        className={`w-4 h-4 ${isInPersonalLibrary ? 'text-ink-muted' : ''}`}
      />
    </span>
  );

  return (
    <article>
      <BookListItem
        book={{
          id: pseudoId,
          title: cand.title,
          authors: cand.authors,
          coverUrl: cand.coverUrl,
        }}
        coverSize={variant === 'modal' ? 'sm' : 'xs'}
        aspectRatio={coverAspectRatio}
        titleClamp={variant === 'modal' ? 2 : 1}
        alignTop
        titleBadge={statusBadge}
        metaParts={buildCandidateMetaParts(cand)}
        trailing={trailing}
        onClick={handleClick}
        className={variant === 'modal' ? 'group py-3' : 'group py-2.5'}
      >
        {showAttribution && cand.sources && cand.sources.length > 0 && (
          <div className="mt-1">
            <ProviderAttribution sources={cand.sources} />
          </div>
        )}
      </BookListItem>
    </article>
  );
});

const SearchResultsListBase: React.FC<SearchResultsListProps> = ({
  variant,
  query,
  keyPrefix,
  coverAspectRatio = 'portrait',
  libraryMatches,
  catalogMatchEntries,
  onlineCandidates,
  onlineMatchEntries,
  visibleOnlineEntries,
  hideOwnedOnline,
  hiddenOwnedCount,
  isOffline,
  isSearchingOnline,
  hasSearchedOnline,
  onlineError,
  isGoogleBooksEnabled,
  isOpenLibraryEnabled,
  googleBooksConfigStatus,
  lastOnlineProviderIds,
  onFilterInLibrary,
  onInspectLibraryBook,
  onSelectCandidateEntry,
  onToggleHideOwnedOnline,
  onShowAllOnline,
  onConfigureGoogleBooks,
  onTriggerOnlineSearch,
  onManualEntry,
  scrollContainerRef,
  onScroll,
  containerClassName,
}) => {
  const isModal = variant === 'modal';
  const cardSurfaceStyle = isModal ? MODAL_GLASS_STYLE : undefined;
  const libraryListClass = isModal
    ? 'rounded-2xl border divide-y divide-edge-subtle/70 overflow-hidden shadow-xs'
    : 'rounded-xl border border-edge bg-surface-subtle/60 divide-y divide-edge-subtle overflow-hidden';
  const candidateListClass = isModal
    ? 'rounded-2xl border divide-y divide-edge-subtle/70 px-3.5 shadow-xs'
    : 'rounded-xl border border-edge bg-surface-subtle/60 divide-y divide-edge-subtle px-3';
  const stateCardClass = isModal
    ? 'rounded-2xl border p-4'
    : 'rounded-xl border border-edge bg-surface-subtle/50 p-3';

  return (
    <div
      ref={scrollContainerRef}
      onScroll={onScroll ? (e) => onScroll(e.currentTarget.scrollTop) : undefined}
      className={containerClassName}
    >
      {/* Matches in Saved Library */}
      <section aria-label="Matches in your library" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
            In Your Library ({libraryMatches.length})
          </h2>
          <button
            type="button"
            onClick={onFilterInLibrary}
            className="text-xs font-semibold text-primary hover:underline whitespace-nowrap cursor-pointer"
          >
            Filter in Library
          </button>
        </div>

        {libraryMatches.length > 0 ? (
          <div style={cardSurfaceStyle} className={libraryListClass}>
            {libraryMatches.map((book) => (
              <LibrarySearchRow
                key={book.id}
                book={book}
                coverAspectRatio={coverAspectRatio}
                variant={variant}
                onInspect={onInspectLibraryBook}
              />
            ))}
          </div>
        ) : (
          <p className="text-xs text-ink-secondary px-1">
            No books matching “{query}” in your saved library.
          </p>
        )}
      </section>

      {/* Instant Bunko Catalog Matches */}
      {catalogMatchEntries.length > 0 && (
        <section
          aria-label={isModal ? 'Bunko catalog matches' : 'Bunko catalog results'}
          className={isModal ? 'space-y-2' : 'space-y-2 pt-2'}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              Bunko Catalog ({catalogMatchEntries.length})
            </h2>
            <span className="text-[10px] font-medium text-ink-muted">
              Instant offline catalog
            </span>
          </div>
          <div style={cardSurfaceStyle} className={candidateListClass}>
            {catalogMatchEntries.map((entry, idx) => (
              <CatalogSearchRow
                key={`${keyPrefix}-cat-${(entry.candidate as BookCandidate & { book_key?: string }).book_key || entry.candidate.isbn13 || idx}`}
                entry={entry}
                pseudoId={`${keyPrefix}_cat_${(entry.candidate as BookCandidate & { book_key?: string }).book_key || idx}`}
                coverAspectRatio={coverAspectRatio}
                variant={variant}
                onSelect={onSelectCandidateEntry}
              />
            ))}
          </div>
        </section>
      )}

      {/* Live Online Catalog Results */}
      <section
        aria-label={isModal ? 'Online book catalog results' : 'Online catalog results'}
        className={isModal ? 'space-y-2.5' : 'space-y-2.5 pt-2'}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              Online Catalog
            </h2>
            {isOffline ? (
              <span className="text-[10px] font-medium text-accent truncate">
                · Offline
              </span>
            ) : (
              hasSearchedOnline &&
              !isSearchingOnline &&
              isGoogleBooksEnabled &&
              googleBooksConfigStatus === 'configured' &&
              !lastOnlineProviderIds.includes('google-books') && (
                <span className="text-[10px] font-medium text-ink-muted truncate">
                  · Open Library live
                </span>
              )
            )}
            {hiddenOwnedCount > 0 && (
              <span className="text-[10px] font-medium text-ink-muted truncate">
                · {hiddenOwnedCount} in library hidden
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onlineMatchEntries.some((e) => e.isInPersonalLibrary) && (
              <button
                type="button"
                onClick={onToggleHideOwnedOnline}
                aria-pressed={hideOwnedOnline}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
                  hideOwnedOnline
                    ? 'bg-primary/12 text-primary border-primary/40'
                    : isModal
                      ? 'bg-surface/60 text-ink-secondary border-edge hover:text-ink'
                      : 'bg-surface text-ink-secondary border-edge hover:text-ink'
                }`}
              >
                {hideOwnedOnline ? 'Showing new only' : 'Hide in library'}
              </button>
            )}

            {!isOffline &&
              isGoogleBooksEnabled &&
              googleBooksConfigStatus === 'unconfigured' && (
                <button
                  type="button"
                  data-action="search-configure-google-books"
                  onClick={onConfigureGoogleBooks}
                  className="inline-flex items-center gap-1 text-xs font-medium text-warning hover:underline whitespace-nowrap cursor-pointer"
                >
                  <Icon name="alertTriangle" className="w-3.5 h-3.5 shrink-0" />
                  <span>Configure Google Books</span>
                </button>
              )}

            {!isOffline &&
              ((isGoogleBooksEnabled && googleBooksConfigStatus === 'configured') ||
                (!isGoogleBooksEnabled && !isOpenLibraryEnabled)) && (
                <button
                  type="button"
                  onClick={onTriggerOnlineSearch}
                  disabled={isSearchingOnline}
                  className="text-xs font-semibold text-primary hover:underline disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {isSearchingOnline
                    ? 'Searching…'
                    : isGoogleBooksEnabled &&
                        hasSearchedOnline &&
                        !lastOnlineProviderIds.includes('google-books')
                      ? 'Include Google Books'
                      : 'Search online'}
                </button>
              )}
          </div>
        </div>

        {isSearchingOnline ? (
          <div
            style={cardSurfaceStyle}
            className={
              isModal
                ? 'rounded-2xl border p-4'
                : 'rounded-xl border border-edge bg-surface-subtle/40 p-3'
            }
          >
            <SearchResultsSkeleton rows={3} />
          </div>
        ) : isOffline && visibleOnlineEntries.length === 0 ? (
          <div
            data-offline-provider-notice="true"
            style={cardSurfaceStyle}
            className={`${stateCardClass} space-y-2.5`}
          >
            <div className="flex items-start gap-2.5">
              <Icon name="info" className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-ink">
                  No internet connection — external providers unavailable
                </p>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Google Books and Open Library cannot be reached offline. Matches above come from your saved library and offline Bunko catalog.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onManualEntry}
              className={`${
                isModal ? 'min-h-[40px] px-3.5 py-2' : 'min-h-[36px] px-3 py-1.5'
              } rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Icon name="edit" className="w-3.5 h-3.5" />
              <span>Type details manually</span>
            </button>
          </div>
        ) : visibleOnlineEntries.length > 0 ? (
          <div style={cardSurfaceStyle} className={candidateListClass}>
            {visibleOnlineEntries.map((entry, idx) => (
              <CatalogSearchRow
                key={`${keyPrefix}-${entry.candidate.isbn13 || entry.candidate.title}-${idx}`}
                entry={entry}
                pseudoId={`${keyPrefix}_search_cand_${idx}`}
                coverAspectRatio={coverAspectRatio}
                variant={variant}
                showAttribution
                onSelect={onSelectCandidateEntry}
              />
            ))}
          </div>
        ) : onlineMatchEntries.length > 0 && hideOwnedOnline ? (
          <div style={cardSurfaceStyle} className={`${stateCardClass} flex items-center justify-between gap-3`}>
            <p className="text-xs text-ink-secondary">
              {isModal
                ? `All ${onlineMatchEntries.length} online matches are already saved in your library.`
                : `All ${onlineMatchEntries.length} online matches are already in your library.`}
            </p>
            <button
              type="button"
              onClick={onShowAllOnline}
              className="text-xs font-semibold text-primary hover:underline shrink-0 cursor-pointer"
            >
              Show all
            </button>
          </div>
        ) : onlineCandidates.length > 0 && onlineMatchEntries.length === 0 ? (
          <div style={cardSurfaceStyle} className={stateCardClass}>
            <p className="text-xs text-ink-secondary">
              All online matches are already in your library or the Bunko Catalog above.
            </p>
          </div>
        ) : hasSearchedOnline && onlineError ? (
          <div style={cardSurfaceStyle} className={`${stateCardClass} space-y-2.5`}>
            <p className="text-xs text-ink-secondary">{onlineError}</p>
            <button
              type="button"
              onClick={onManualEntry}
              className={`${
                isModal ? 'min-h-[40px] px-3.5 py-2' : 'min-h-[36px] px-3 py-1.5'
              } rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Icon name="edit" className="w-3.5 h-3.5" />
              <span>Type details manually</span>
            </button>
          </div>
        ) : (
          <div
            style={cardSurfaceStyle}
            className={`${
              isModal
                ? 'rounded-2xl border p-4'
                : 'rounded-xl border border-edge bg-surface-subtle/40 p-3'
            } flex items-center justify-between gap-3`}
          >
            <p className="text-xs text-ink-secondary">
              {isOpenLibraryEnabled &&
              isGoogleBooksEnabled &&
              googleBooksConfigStatus === 'configured'
                ? isModal
                  ? 'Live typing queries Open Library to save Google Books quota. Press Search for both.'
                  : 'Live typing queries Open Library to save Google Books quota. Press Enter for both.'
                : isOpenLibraryEnabled
                  ? 'Keep typing to search Open Library automatically.'
                  : isModal
                    ? 'Press Search to query your enabled online book providers.'
                    : 'Press Enter to search your enabled online book providers.'}
            </p>
            <button
              type="button"
              onClick={onTriggerOnlineSearch}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-primary text-primary-fg text-xs font-semibold shrink-0 cursor-pointer whitespace-nowrap"
            >
              Search
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

export const SearchResultsList = memo(SearchResultsListBase);
