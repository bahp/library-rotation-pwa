import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useCatalogData,
  useLibraryData,
  useNavigation,
  useUIActions,
  useUIModals,
} from '../../context/AppContext.js';
import { BookCover } from '../common/BookCover.js';
import { StarRating } from '../common/StarRating.js';
import { Icon } from '../common/Icon.js';
import { ToggleSwitch } from '../common/ToggleSwitch.js';
import { SlidingSegmented } from '../common/SlidingSegmented.js';
import { ProviderAttribution } from '../common/ProviderAttribution.js';
import {
  EditorialFieldSheet,
  formatBookDimensionsLabel,
  type EditorialFieldKey,
  type PublisherOption,
} from './EditorialFieldSheet.js';
import { BookQuotesSheet } from './BookQuotesSheet.js';
import {
  BookVoiceNoteSheet,
  BookVoiceRecordingEditSheet,
  VoiceWaveformPlayer,
} from './BookVoiceNoteSheet.js';
import { BookOwnersSheet } from './BookOwnersSheet.js';
import { BookCoverStudioSheet } from './BookCoverStudioSheet.js';
import { BookGiftSheet, type GiftStoreOption } from './BookGiftSheet.js';
import { BookGenresSheet } from './BookGenresSheet.js';
import { BookRotationsSheet } from './BookRotationsSheet.js';
import { getBookAudioBlob } from '../../core/storage.js';
import {
  extractAllCoverPalettesFromUrl,
  extractCoverPaletteFromUrl,
  normalizeHexColor,
  resolveAccessibleAccentTokens,
  resolveBookCardTintHex,
} from '../../features/catalog/cover-color-extractor.js';
import {
  extractLocalDescriptionHighlights,
  extractSeriesNameFromTitle,
  filterNonRedundantHighlights,
  splitDescriptionParagraphs,
} from '../../features/catalog/normalizer.js';
import {
  catalogBookRecordToBook,
  catalogBookRecordToCandidate,
} from '../../features/catalog/catalog-loader.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import {
  computeBookUsageSummary,
  formatShortShelfDate,
} from '../../features/rotations/usage-insights.js';
import { isBookDiscardedForProfile } from '../../features/tagging/discovery-engine.js';
import { getSeriesAndSimilarBooksForBook } from '../../features/tagging/recommendations.js';
import {
  computeOwnerInitials,
  formatBookAgeLabel,
  formatBookBinding,
  formatBookCondition,
  formatBookLanguage,
  formatBookSeriesLabel,
  formatCollectionStatus,
  formatReadingStage,
  getBookSeriesName,
  getBookSubjects,
  getBookSummaryPitch,
  getBookSynopsis,
  getBookTagSlugs,
  getBookUserRating,
  humanizeTagSlug,
  isBookLovedForProfile,
  isBookRotatable,
  normalizeBookCondition,
  normalizeCollectionStatus,
  normalizeOwnersList,
  normalizeTagSlugValue,
  resolveBookTagSource,
} from '../../types/models.js';
import { DARK_THEME_PRESET_IDS } from '../../config/index.js';
import { OwnerAvatar } from '../common/OwnerAvatar.js';
import { resolveCanonicalBookKey } from '../../core/db/schema.js';
import type {
  Book,
  BookAudioRecording,
  BookCondition,
  BookNote,
  BookOverrideRecord,
  BookPayloadArchive,
  BookReadingStatus,
  BookTag,
  BookTagSource,
  CollectionStatus,
} from '../../types/models.js';
import { ModalShell } from '../common/ModalShell';
import { ModalCloseButton } from '../common/ModalCloseButton';

const TAG_SOURCE_META: Record<
  BookTagSource,
  { icon: string; label: string; badgeTitle: string; badgeClass: string }
> = {
  rule: {
    icon: 'compass',
    label: 'Rule',
    badgeTitle: 'Deterministic local rule-based tagger',
    badgeClass: 'text-ink-muted border-edge-subtle bg-surface-subtle/60',
  },
  openlibrary: {
    icon: 'book',
    label: 'OL',
    badgeTitle: 'Structured subjects or series from Open Library',
    badgeClass: 'text-primary border-primary/25 bg-primary/10',
  },
  wikipedia: {
    icon: 'globe',
    label: 'Wiki',
    badgeTitle: 'Categories or extract from Wikipedia',
    badgeClass: 'text-primary border-primary/25 bg-primary/10',
  },
  wikidata: {
    icon: 'globe',
    label: 'Wikidata',
    badgeTitle: 'Structured Wikidata statements',
    badgeClass: 'text-accent border-accent/30 bg-accent/15',
  },
  gemini: {
    icon: 'sparkles',
    label: 'Gemini',
    badgeTitle: 'On-demand Gemini enrichment (cached)',
    badgeClass: 'text-accent border-accent/30 bg-accent/15',
  },
  manual: {
    icon: 'edit',
    label: 'Manual',
    badgeTitle: 'Added manually',
    badgeClass: 'text-ink-secondary border-edge bg-surface-elevated',
  },
  curated: {
    icon: 'bookmark',
    label: 'Curated',
    badgeTitle: 'Curated catalog tag',
    badgeClass: 'text-primary border-primary/35 bg-primary/10',
  },
};

interface RelatedShelfItem {
  key: string;
  book: Book;
  titleText: string;
  subtitleText: string;
  isNotInterested?: boolean;
}

interface RelatedBooksShelfProps {
  items: RelatedShelfItem[];
  bleedClass: string;
  useCards: boolean;
  aspectRatio: 'portrait' | 'square';
  onSelectBook: (bookId: string) => void;
}

const RelatedBooksShelf: React.FC<RelatedBooksShelfProps> = ({
  items,
  bleedClass,
  useCards,
  aspectRatio,
  onSelectBook,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dotCount, setDotCount] = useState(0);
  const [activeDot, setActiveDot] = useState(0);

  const recomputeProgress = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 8) {
      setDotCount(0);
      setActiveDot(0);
      return;
    }
    const pages = Math.max(2, Math.min(6, Math.round(el.scrollWidth / Math.max(el.clientWidth * 0.8, 1))));
    const ratio = Math.min(1, Math.max(0, el.scrollLeft / maxScroll));
    setDotCount(pages);
    setActiveDot(Math.min(pages - 1, Math.round(ratio * (pages - 1))));
  }, []);

  useEffect(() => {
    recomputeProgress();
    const rafId = window.requestAnimationFrame(recomputeProgress);
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId);
    }
    const ro = new ResizeObserver(recomputeProgress);
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [items.length, recomputeProgress]);

  return (
    <div>
      <div
        ref={trackRef}
        onScroll={recomputeProgress}
        className={`${
          useCards ? '' : bleedClass
        } flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 lg:mx-0 lg:px-0 lg:scroll-pl-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:gap-4 lg:overflow-visible`}
      >
        {items.map((entry) => {
          const dimmed = Boolean(entry.isNotInterested);
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => onSelectBook(entry.book.id)}
              className="group w-[112px] sm:w-[120px] lg:w-full shrink-0 snap-start flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-lg"
            >
              <div
                className={`relative w-full rounded-lg shadow-cover ring-1 ring-hairline overflow-hidden transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-[0.98] ${
                  dimmed ? 'grayscale opacity-65' : ''
                }`}
              >
                <BookCover
                  book={entry.book}
                  size="grid"
                  aspectRatio={aspectRatio}
                  noShadow
                />
                {dimmed && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-surface/40 flex items-end justify-center p-1.5"
                  >
                    <span className="px-1.5 py-0.5 rounded bg-surface/90 border border-edge text-[9.5px] font-semibold tracking-tight text-ink-secondary leading-none">
                      Not interested
                    </span>
                  </div>
                )}
              </div>
              <p
                className={`mt-2 text-xs font-semibold leading-snug line-clamp-2 ${
                  dimmed ? 'text-ink-muted' : 'text-ink'
                }`}
              >
                {entry.titleText}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted truncate">
                {entry.subtitleText}
              </p>
            </button>
          );
        })}
      </div>

      {dotCount > 1 && (
        <div
          aria-hidden="true"
          data-carousel-dots="true"
          className="mt-2.5 flex items-center justify-center gap-1.5 lg:hidden"
        >
          {Array.from({ length: dotCount }).map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx <= activeDot
                  ? 'w-1.5 bg-primary'
                  : 'w-1.5 bg-edge/85'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface BookInspectorModalProps {
  bookId: string | null;
  onClose: () => void;
  onBack?: () => void;
}

export const BookInspectorModal: React.FC<BookInspectorModalProps> = ({
  bookId,
  onClose,
  onBack,
}) => {
  const { state, store, catalogService, activeProfile } = useLibraryData();
  const { catalogBooks } = useCatalogData();
  const { navigate } = useNavigation();
  const { inspectedBookStack, previousInspectedBookId } = useUIModals();
  const {
    setAiTagModal,
    setInspectedBookId,
    replaceInspectedBookId,
    popInspectedBook,
    popInspectedBookTo,
    setIsSearchOpen,
  } = useUIActions();

  const isNestedBook = inspectedBookStack.length > 1;
  const prevBookNavRef = useRef<{ id: string | null; stackLen: number }>({
    id: bookId ?? null,
    stackLen: inspectedBookStack.length,
  });
  const navDirectionRef = useRef<'none' | 'forward' | 'backward'>('none');
  if (prevBookNavRef.current.id !== (bookId ?? null)) {
    const prevId = prevBookNavRef.current.id;
    const prevLen = prevBookNavRef.current.stackLen;
    const currLen = inspectedBookStack.length;
    if (prevId && bookId && currLen > prevLen) {
      navDirectionRef.current = 'forward';
    } else if (prevId && bookId && currLen < prevLen) {
      navDirectionRef.current = 'backward';
    } else {
      navDirectionRef.current = 'none';
    }
    prevBookNavRef.current = { id: bookId ?? null, stackLen: currLen };
  }
  const bookNavAnimClass =
    navDirectionRef.current === 'backward'
      ? 'animate-book-nav-backward'
      : navDirectionRef.current === 'forward'
        ? 'animate-book-nav-forward'
        : '';
  const resolveBookSummaryById = useCallback(
    (id: string | null) => {
      if (!id) return { title: '', coverUrl: '' };
      const libMatch = state.books.find((b) => b.id === id);
      if (libMatch) return { title: libMatch.title || '', coverUrl: libMatch.coverUrl || '' };
      const cleanKey = id.replace(/^cat_/, '');
      const catMatch = catalogBooks.find(
        (r) =>
          r.id === id ||
          r.book_key === id ||
          r.book_key === cleanKey ||
          r.canonical_id === id ||
          r.canonical_id === cleanKey
      );
      return { title: catMatch?.title || '', coverUrl: catMatch?.cover_url || '' };
    },
    [state.books, catalogBooks]
  );

  const previousBookInfo = useMemo(
    () => resolveBookSummaryById(previousInspectedBookId),
    [previousInspectedBookId, resolveBookSummaryById]
  );

  const previousBooksInfo = useMemo(() => {
    if (inspectedBookStack.length <= 1) return [];
    return inspectedBookStack.slice(0, -1).map((id, index) => ({
      id,
      index,
      ...resolveBookSummaryById(id),
    }));
  }, [inspectedBookStack, resolveBookSummaryById]);

  const handleStepBackOneBook = () => {
    if (onBack) {
      onBack();
    } else if (inspectedBookStack.length > 0) {
      popInspectedBook();
    } else {
      onClose();
    }
  };

  const renderBookTrace = (variant: 'editorial' | 'compact') => {
    if (!isNestedBook || previousBooksInfo.length === 0) return null;
    const DESKTOP_MAX = 5;
    const desktopHiddenCount = Math.max(0, previousBooksInfo.length - DESKTOP_MAX);
    const desktopVisible = previousBooksInfo.slice(-DESKTOP_MAX);
    const desktopHiddenTitles =
      desktopHiddenCount > 0
        ? previousBooksInfo
            .slice(0, desktopHiddenCount)
            .map((b) => b.title || 'Book')
            .join(' → ')
        : '';
    const lastBook = previousBooksInfo[previousBooksInfo.length - 1];
    const compactHiddenCount = previousBooksInfo.length - 1;

    const isEditorial = variant === 'editorial';
    const shellClass = isEditorial
      ? 'pointer-events-auto h-11 pl-1.5 pr-1.5 rounded-full bg-surface-subtle/95 border border-edge shadow-float text-ink flex items-center gap-0.5 shrink-0'
      : 'min-h-[38px] pl-1 pr-1 py-0.5 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink font-semibold inline-flex items-center gap-0.5 shrink-0';
    const iconSizeClass = isEditorial ? 'w-8 h-8' : 'w-6 h-6';
    const badgeClass = isEditorial
      ? 'h-8 min-w-[32px] px-1.5 rounded-full bg-surface hover:bg-surface-elevated border border-edge/80 text-[11px] font-semibold text-ink-secondary hover:text-ink flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer font-mono-tabular'
      : 'h-6 min-w-[24px] px-1.5 rounded-full bg-surface hover:bg-surface-elevated border border-edge-subtle text-[10px] font-semibold text-ink-secondary hover:text-ink flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer font-mono-tabular';

    const renderThumb = (entry: { id: string; index: number; title: string; coverUrl: string }) => (
      <button
        key={`${entry.id}-${entry.index}`}
        type="button"
        data-book-trace-index={entry.index}
        onClick={() => popInspectedBookTo(entry.index)}
        aria-label={entry.title ? `Back to ${entry.title}` : 'Back to previous book'}
        title={entry.title || 'Previous book'}
        className={`${iconSizeClass} rounded-full overflow-hidden shrink-0 ring-1 ring-hairline hover:ring-2 hover:ring-primary bg-surface flex items-center justify-center transition-transform duration-150 active:scale-110 cursor-pointer`}
      >
        <BookCover
          book={{ title: entry.title || 'Previous book', coverUrl: entry.coverUrl }}
          alt=""
          size="fill"
          flush
          noShadow
          hideFallbackText
          fallbackIcon="bookOpen"
          fallbackIconClassName="w-3.5 h-3.5 text-ink-muted"
        />
      </button>
    );

    return (
      <div
        className={shellClass}
        data-book-trace="true"
        role="navigation"
        aria-label="Recently viewed books"
      >
        <button
          type="button"
          data-action={isEditorial ? 'close-inspect-book' : 'step-back-inspect-book'}
          onClick={handleStepBackOneBook}
          aria-label={
            previousBookInfo.title
              ? `Back to ${previousBookInfo.title}`
              : 'Back to previous book'
          }
          title={
            previousBookInfo.title
              ? `Back to ${previousBookInfo.title}`
              : 'Back to previous book'
          }
          className={`${isEditorial ? 'w-8 h-8' : 'w-6 h-6'} rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer`}
        >
          <Icon name="arrowLeft" className={isEditorial ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
        </button>

        {/* Tight/mobile screens: optional +N badge + last clicked book */}
        <div className="flex lg:hidden items-center gap-0.5 shrink-0">
          {compactHiddenCount > 0 && (
            <button
              type="button"
              data-book-trace-overflow="compact"
              onClick={() => popInspectedBookTo(previousBooksInfo.length - 2)}
              aria-label={`${compactHiddenCount} earlier ${compactHiddenCount === 1 ? 'book' : 'books'}`}
              title={`${compactHiddenCount} earlier ${compactHiddenCount === 1 ? 'book' : 'books'}`}
              className={badgeClass}
            >
              +{compactHiddenCount}
            </button>
          )}
          {renderThumb(lastBook)}
        </div>

        {/* Desktop screens: optional +N overflow + up to 5 previous book icons */}
        <div className="hidden lg:flex items-center gap-1 shrink-0">
          {desktopHiddenCount > 0 && (
            <button
              type="button"
              data-book-trace-overflow="desktop"
              onClick={() => popInspectedBookTo(desktopHiddenCount - 1)}
              aria-label={`${desktopHiddenCount} earlier ${desktopHiddenCount === 1 ? 'book' : 'books'}`}
              title={desktopHiddenTitles ? `Earlier: ${desktopHiddenTitles}` : `${desktopHiddenCount} earlier`}
              className={badgeClass}
            >
              +{desktopHiddenCount}
            </button>
          )}
          {desktopVisible.map((entry, idx) => (
            <React.Fragment key={`${entry.id}-${entry.index}`}>
              {idx > 0 && (
                <Icon
                  name="chevronRight"
                  className="w-3 h-3 text-ink-muted/60 shrink-0 -mx-0.5"
                />
              )}
              {renderThumb(entry)}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  };

  const libraryBook = useMemo(
    () => (bookId ? state.books.find((b) => b.id === bookId) : undefined),
    [state.books, bookId]
  );
  const matchedCatalogRecord = useMemo(() => {
    if (libraryBook || !bookId) return null;
    const cleanKey = bookId.replace(/^cat_/, '');
    return (
      catalogBooks.find(
        (r) =>
          r.id === bookId ||
          r.book_key === bookId ||
          r.book_key === cleanKey ||
          r.canonical_id === bookId ||
          r.canonical_id === cleanKey
      ) || null
    );
  }, [libraryBook, bookId, catalogBooks]);
  const isCatalogPreview = Boolean(!libraryBook && matchedCatalogRecord);
  const isNonLibraryInspection = isCatalogPreview;
  const book = useMemo(() => {
    if (libraryBook) return libraryBook;
    if (matchedCatalogRecord) {
      return catalogBookRecordToBook(matchedCatalogRecord);
    }
    return undefined;
  }, [libraryBook, matchedCatalogRecord]);

  const detailStyle = state.settings?.bookDetailStyle || 'editorial';
  const useLargeDetailCover = (state.settings?.bookDetailCoverMode || 'large') === 'large';
  const useSectionCards = state.settings?.bookDetailSectionStyle === 'cards';

  const editorialScrollRef = useRef<HTMLDivElement | null>(null);
  const compactScrollRef = useRef<HTMLDivElement | null>(null);
  const editorialContentRef = useRef<HTMLDivElement | null>(null);
  const editorialMetaStripRef = useRef<HTMLDivElement | null>(null);
  const compactContentRef = useRef<HTMLDivElement | null>(null);
  const compactMetaStripRef = useRef<HTMLDivElement | null>(null);
  const editorialScrollRafRef = useRef<number | null>(null);
  const [showStickyTitle, setShowStickyTitle] = useState(false);

  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [quickRulesFeedback, setQuickRulesFeedback] = useState('');
  const [inspectedTagSlug, setInspectedTagSlug] = useState<string | null>(null);
  const [payloadArchive, setPayloadArchive] = useState<BookPayloadArchive | null>(null);
  const [isRecomputingRules, setIsRecomputingRules] = useState(false);
  const [isEnrichingWikimedia, setIsEnrichingWikimedia] = useState(false);

  // Editorial layout interactive states
  const [editorialEditionExpanded, setEditorialEditionExpanded] = useState(true);
  const [activeEditorialField, setActiveEditorialField] = useState<EditorialFieldKey | null>(null);
  const [authorsExpanded, setAuthorsExpanded] = useState(false);
  const [expandedCreditRoles, setExpandedCreditRoles] = useState<Record<string, boolean>>({});

  // Quotes & Notes slide-up sheet state
  const [quoteSheetState, setQuoteSheetState] = useState<{
    isOpen: boolean;
    note: BookNote | null;
  }>({ isOpen: false, note: null });

  // Voice Note, Owners, Gift, and Genres slide-up sheet states
  const [isVoiceNoteSheetOpen, setIsVoiceNoteSheetOpen] = useState(false);
  const [editingRecording, setEditingRecording] = useState<BookAudioRecording | null>(null);
  const [isOwnersSheetOpen, setIsOwnersSheetOpen] = useState(false);
  const [isGiftSheetOpen, setIsGiftSheetOpen] = useState(false);
  const [isGenresSheetOpen, setIsGenresSheetOpen] = useState(false);
  const [isRotationsSheetOpen, setIsRotationsSheetOpen] = useState(false);
  const [audioObjectUrls, setAudioObjectUrls] = useState<Record<string, string>>({});
  const audioUrlsRef = useRef<Record<string, string>>({});
  const [coverPalette, setCoverPalette] = useState<{ primary: string | null; swatches: string[] }>({
    primary: null,
    swatches: [],
  });
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const [optimisticReadingStatus, setOptimisticReadingStatus] =
    useState<BookReadingStatus | null>(null);
  const [optimisticLoved, setOptimisticLoved] = useState<{
    bookId: string;
    profileId: string;
    value: boolean;
  } | null>(null);
  const statusDispatchTimerRef = useRef<number | null>(null);
  const pendingStatusRef = useRef<{
    readerId: string | undefined;
    bookId: string;
    status: BookReadingStatus;
  } | null>(null);
  const lovedDispatchTimerRef = useRef<number | null>(null);
  const pendingLovedRef = useRef<{
    bookId: string;
    profileId: string;
    value: boolean;
  } | null>(null);

  const flushPendingReadingStatus = useCallback(() => {
    if (statusDispatchTimerRef.current !== null) {
      window.clearTimeout(statusDispatchTimerRef.current);
      statusDispatchTimerRef.current = null;
    }
    const pending = pendingStatusRef.current;
    if (!pending) return;
    pendingStatusRef.current = null;
    void store.setProfileBookReadingStatus(pending.readerId, pending.bookId, pending.status);
  }, [store]);

  const flushPendingLoved = useCallback(() => {
    if (lovedDispatchTimerRef.current !== null) {
      window.clearTimeout(lovedDispatchTimerRef.current);
      lovedDispatchTimerRef.current = null;
    }
    const pending = pendingLovedRef.current;
    if (!pending) return;
    pendingLovedRef.current = null;
    void store.toggleBookLoved(pending.bookId, pending.value, pending.profileId || undefined);
  }, [store]);

  const requestClose = useCallback(() => {
    flushPendingReadingStatus();
    flushPendingLoved();
    if (closeTimerRef.current !== null) return;
    // Skip waiting if swipe-to-dismiss already animated the sheet & backdrop off-screen
    if (backdropRef.current && backdropRef.current.style.opacity === '0') {
      onClose();
      return;
    }
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      onClose();
    }, 240);
  }, [onClose, flushPendingReadingStatus, flushPendingLoved]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      flushPendingReadingStatus();
      flushPendingLoved();
    };
  }, [flushPendingReadingStatus, flushPendingLoved]);

  const existingPublishers = useMemo<PublisherOption[]>(() => {
    if (activeEditorialField !== 'publisher') return [];
    const counts = new Map<string, { name: string; count: number }>();
    for (const item of state.books) {
      const raw = String(item.publisher || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { name: raw, count: 1 });
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );
  }, [activeEditorialField, state.books]);

  // Reset transient modal state whenever inspected book changes
  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsClosing(false);
    setOptimisticReadingStatus(null);
    setIsCoverPickerOpen(false);
    setConfirmDelete(false);
    setQuickRulesFeedback('');
    setInspectedTagSlug(null);
    setEditorialEditionExpanded(true);
    setActiveEditorialField(null);
    setAuthorsExpanded(false);
    setExpandedCreditRoles({});
    setQuoteSheetState({ isOpen: false, note: null });
    setIsVoiceNoteSheetOpen(false);
    setEditingRecording(null);
    setIsOwnersSheetOpen(false);
    setIsGiftSheetOpen(false);
    setIsGenresSheetOpen(false);
    setIsRotationsSheetOpen(false);
    setShowStickyTitle(false);
    if (editorialScrollRef.current) {
      editorialScrollRef.current.scrollTop = 0;
      editorialScrollRef.current.style.setProperty('--hero-cover-scroll', '0');
    }
    if (compactScrollRef.current) {
      compactScrollRef.current.scrollTop = 0;
    }
  }, [bookId]);

  const hasOpenSubSheet =
    isCoverPickerOpen ||
    Boolean(activeEditorialField) ||
    quoteSheetState.isOpen ||
    isVoiceNoteSheetOpen ||
    Boolean(editingRecording) ||
    isOwnersSheetOpen ||
    isGiftSheetOpen ||
    isGenresSheetOpen ||
    isRotationsSheetOpen;

  useEffect(() => {
    if (!bookId || hasOpenSubSheet) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bookId, hasOpenSubSheet, requestClose]);

  useEffect(() => {
    if (!useLargeDetailCover && editorialScrollRef.current) {
      editorialScrollRef.current.style.setProperty('--hero-cover-scroll', '0');
    }
  }, [useLargeDetailCover]);

  useEffect(() => {
    return () => {
      if (editorialScrollRafRef.current !== null) {
        window.cancelAnimationFrame(editorialScrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!bookId) return;
    const rawBehavior = state.settings?.dynamicCoverTintBehavior;
    if (rawBehavior === 'fixed' || rawBehavior === 'scroll') return;

    const updateHeaderTintHeight = () => {
      const contentEl =
        detailStyle === 'editorial' ? editorialContentRef.current : compactContentRef.current;
      const stripEl =
        detailStyle === 'editorial' ? editorialMetaStripRef.current : compactMetaStripRef.current;
      if (!contentEl || !stripEl) return;
      const contentRect = contentEl.getBoundingClientRect();
      const stripRect = stripEl.getBoundingClientRect();
      if (contentRect.width === 0 || stripRect.height === 0) return;
      const heightPx = Math.max(200, Math.round(stripRect.top - contentRect.top));
      contentEl.style.setProperty('--lr-tint-header-h', `${heightPx}px`);
    };

    const rafId = window.requestAnimationFrame(updateHeaderTintHeight);
    window.addEventListener('resize', updateHeaderTintHeight);

    const contentEl =
      detailStyle === 'editorial' ? editorialContentRef.current : compactContentRef.current;
    const stripEl =
      detailStyle === 'editorial' ? editorialMetaStripRef.current : compactMetaStripRef.current;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && (contentEl || stripEl)) {
      observer = new ResizeObserver(updateHeaderTintHeight);
      if (contentEl) observer.observe(contentEl);
      if (stripEl) observer.observe(stripEl);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateHeaderTintHeight);
      if (observer) observer.disconnect();
    };
  }, [
    bookId,
    detailStyle,
    useLargeDetailCover,
    useSectionCards,
    state.settings?.dynamicCoverTintBehavior,
    state.settings?.dynamicCoverTint,
  ]);

  const handleEditorialScroll = () => {
    const el = editorialScrollRef.current;
    if (!el || editorialScrollRafRef.current !== null) return;
    editorialScrollRafRef.current = window.requestAnimationFrame(() => {
      editorialScrollRafRef.current = null;
      const target = editorialScrollRef.current;
      if (!target) return;
      const shouldShowTitle = target.scrollTop > 220;
      setShowStickyTitle((prev) => (prev === shouldShowTitle ? prev : shouldShowTitle));
      if (useLargeDetailCover) {
        const raw = Math.min(1, Math.max(0, target.scrollTop / 200));
        const eased = 1 - Math.pow(1 - raw, 1.4);
        target.style.setProperty('--hero-cover-scroll', eased.toFixed(4));
      }
    });
  };

  const hasLibraryBook = Boolean(libraryBook);
  // Load raw archived payloads from `book_payloads` store on open / updates
  useEffect(() => {
    let cancelled = false;
    if (!bookId || !hasLibraryBook) {
      setPayloadArchive(null);
      return;
    }
    store
      .getBookPayloadArchive(bookId)
      .then((archive) => {
        if (!cancelled) setPayloadArchive(archive || null);
      })
      .catch(() => {
        if (!cancelled) setPayloadArchive(null);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, hasLibraryBook, book?.sources?.length, book?.tags?.length, book?.wikidataQid, store]);

  const overrideTargetKey = useMemo(
    () => (book ? resolveCanonicalBookKey(book) || book.id : ''),
    [book?.id, book?.isbn13, book?.isbn10, book?.openLibraryWorkKey, book?.wikidataQid]
  );
  const [pendingOverrides, setPendingOverrides] = useState<BookOverrideRecord[]>([]);
  useEffect(() => {
    let cancelled = false;
    const repos = store.getRepositories?.();
    const syncSvc = store.getSyncService?.();
    if (!bookId || !repos?.overrides) {
      setPendingOverrides([]);
      return;
    }
    const targetKey = overrideTargetKey || bookId;
    const refreshOverrides = () => {
      Promise.all([
        repos.overrides.listForBook(targetKey),
        bookId !== targetKey ? repos.overrides.listForBook(bookId) : Promise.resolve([]),
      ])
        .then(([byKey, byId]) => {
          if (cancelled) return;
          const unique = Array.from(
            new Map([...byKey, ...byId].map((o) => [o.id, o])).values()
          ).filter((o) => o.status === 'pending');
          setPendingOverrides(unique);
        })
        .catch(() => {
          if (!cancelled) setPendingOverrides([]);
        });
    };
    refreshOverrides();
    const unsubSync = syncSvc?.subscribe ? syncSvc.subscribe(refreshOverrides) : undefined;
    return () => {
      cancelled = true;
      unsubSync?.();
    };
  }, [bookId, overrideTargetKey, store]);

  const recordingsKey = (book?.recordings || []).map((r) => r.id).join('|');
  // Lazy-load IndexedDB audio blobs for playback & revoke stale object URLs
  useEffect(() => {
    let cancelled = false;
    const recs = book?.recordings || [];
    const activeIds = new Set(recs.map((r) => r.id));

    // Revoke any URLs whose recordings were deleted or belong to another book
    setAudioObjectUrls((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [id, url] of Object.entries(prev)) {
        if (activeIds.has(id)) {
          next[id] = url;
        } else {
          URL.revokeObjectURL(url);
          changed = true;
        }
      }
      if (changed) audioUrlsRef.current = next;
      return changed ? next : prev;
    });

    (async () => {
      for (const rec of recs) {
        if (audioUrlsRef.current[rec.id]) continue;
        try {
          const blob = await getBookAudioBlob(rec.id);
          if (!blob || cancelled) continue;
          const url = URL.createObjectURL(blob);
          if (cancelled) {
            URL.revokeObjectURL(url);
            continue;
          }
          setAudioObjectUrls((prev) => {
            const updated = { ...prev, [rec.id]: url };
            audioUrlsRef.current = updated;
            return updated;
          });
        } catch {
          // ignore blob read errors for missing local clips
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bookId, recordingsKey]);

  // Revoke audio blob object URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of Object.values(audioUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      audioUrlsRef.current = {};
    };
  }, []);

  const showBookDescriptionSetting = state.settings?.showBookDescription !== false;
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionHidden, setDescriptionHidden] = useState(!showBookDescriptionSetting);

  const dynamicCoverTint = state.settings?.dynamicCoverTint !== false;
  const dynamicCoverTintMode =
    state.settings?.dynamicCoverTintMode === 'dominant' ||
    state.settings?.dynamicCoverTintMode === 'soft'
      ? state.settings.dynamicCoverTintMode
      : 'prominent';

  useEffect(() => {
    setDescriptionExpanded(false);
    setDescriptionHidden(!showBookDescriptionSetting);
  }, [bookId, showBookDescriptionSetting]);

  const swatchesKey = Array.isArray(book?.dominantColorSwatches)
    ? book.dominantColorSwatches.join(',')
    : '';
  // Hydrate immediately from persisted tint/swatches on the Book record; extract only if missing or tint mode changed
  useEffect(() => {
    let cancelled = false;
    const url = book?.coverUrl?.trim();
    if (!book || !url || !dynamicCoverTint) {
      setCoverPalette({ primary: null, swatches: [] });
      return;
    }

    const modeCachedHex = normalizeHexColor(
      book.dominantColorByMode?.[dynamicCoverTintMode]
    );
    const storedPrimary = normalizeHexColor(book.dominantColor) || null;
    const storedSwatches = Array.isArray(book.dominantColorSwatches)
      ? book.dominantColorSwatches.filter(Boolean)
      : [];
    const hasMatchingMode = book.dominantColorMode === dynamicCoverTintMode;
    const isManual = book.dominantColorSource === 'manual';

    if (isManual && storedPrimary) {
      setCoverPalette({
        primary: storedPrimary,
        swatches: storedSwatches.length > 0 ? storedSwatches : [storedPrimary],
      });
      return;
    }

    if (modeCachedHex && hasMatchingMode && storedSwatches.length > 0) {
      setCoverPalette({
        primary: modeCachedHex,
        swatches: storedSwatches,
      });
      return;
    }

    if (storedPrimary && hasMatchingMode) {
      setCoverPalette({
        primary: storedPrimary,
        swatches: storedSwatches.length > 0 ? storedSwatches : [storedPrimary],
      });
      if (storedSwatches.length === 0) {
        extractCoverPaletteFromUrl(url, { mode: dynamicCoverTintMode })
          .then((palette) => {
            if (cancelled || !palette?.swatches?.length) return;
            setCoverPalette({
              primary: storedPrimary,
              swatches: palette.swatches,
            });
            store
              .setBookDominantColor(book.id, storedPrimary, {
                manual: false,
                swatches: palette.swatches,
                mode: dynamicCoverTintMode,
              })
              .catch(() => {});
          })
          .catch(() => {});
      }
      return;
    }

    if (modeCachedHex || storedPrimary) {
      const immediate = modeCachedHex || storedPrimary;
      setCoverPalette({
        primary: immediate,
        swatches: storedSwatches.length > 0 ? storedSwatches : immediate ? [immediate] : [],
      });
    }

    extractAllCoverPalettesFromUrl(url)
      .then((all) => {
        if (cancelled) return;
        const palette = all[dynamicCoverTintMode];
        const resolvedSwatches =
          palette.swatches.length > 0 ? palette.swatches : storedSwatches;
        const byMode = {
          ...(all.prominent?.primary ? { prominent: all.prominent.primary } : {}),
          ...(all.dominant?.primary ? { dominant: all.dominant.primary } : {}),
          ...(all.soft?.primary ? { soft: all.soft.primary } : {}),
        };
        setCoverPalette({
          primary: palette.primary || storedPrimary,
          swatches: resolvedSwatches,
        });

        const shouldPersistAutoTint =
          Boolean(palette.primary) &&
          !isManual &&
          (normalizeHexColor(book.dominantColor) !== palette.primary ||
            book.dominantColorMode !== dynamicCoverTintMode ||
            (resolvedSwatches.length > 0 && storedSwatches.length === 0) ||
            JSON.stringify(book.dominantColorByMode || {}) !== JSON.stringify(byMode));

        if (shouldPersistAutoTint && palette.primary && !isNonLibraryInspection) {
          store
            .setBookDominantColor(book.id, palette.primary, {
              manual: false,
              swatches: resolvedSwatches,
              mode: dynamicCoverTintMode,
              byMode,
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled && !storedPrimary) {
          setCoverPalette({ primary: null, swatches: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    book?.id,
    book?.coverUrl,
    book?.dominantColor,
    book?.dominantColorSource,
    book?.dominantColorMode,
    swatchesKey,
    dynamicCoverTint,
    dynamicCoverTintMode,
    store,
  ]);

  const activeRot = useMemo(
    () =>
      state.rotations.find(
        (r) => r.profileId === activeProfile?.id && r.status === 'active'
      ) || null,
    [state.rotations, activeProfile?.id]
  );

  const effectiveReader = useMemo(
    () =>
      activeProfile ||
      (activeRot
        ? state.profiles.find((p) => p.id === activeRot.profileId) || state.profiles[0] || null
        : state.profiles[0] || null),
    [activeProfile, activeRot, state.profiles]
  );

  // Keep similarity scoring stable across edits that don't alter identity, tags, subjects, authors, series, or age
  const latestBooksRef = useRef(state.books);
  latestBooksRef.current = state.books;
  const latestCatalogBooksRef = useRef(catalogBooks);
  latestCatalogBooksRef.current = catalogBooks;
  const bookSimilarityKey = book
    ? `${book.id}|${book.title}|${(book.authors || []).join(',')}|${(book.series && (typeof book.series === 'string' ? book.series : book.series.name)) || ''}|${(book.tags || []).map((t) => (typeof t === 'string' ? t : t.slug)).join(',')}|${(book.subjects || []).join(',')}|${book.ageMin ?? ''}|${book.ageMax ?? ''}`
    : '';
  const booksCount = state.books.length;
  const catalogCount = catalogBooks.length;

  const relatedLookupPool = useMemo(() => {
    if (!bookSimilarityKey) return [];
    const books = latestBooksRef.current;
    const catBooks = latestCatalogBooksRef.current;
    if (!isCatalogPreview && catalogCount === 0) return books;
    const seenKeys = new Set<string>();
    const pool = [...books];
    for (const b of books) {
      const k = resolveCanonicalBookKey(b);
      if (k) seenKeys.add(k);
      if (b.isbn13) seenKeys.add(b.isbn13);
      if (b.isbn10) seenKeys.add(b.isbn10);
    }
    for (const rec of catBooks) {
      const k = resolveCanonicalBookKey(rec);
      if (
        (k && seenKeys.has(k)) ||
        (rec.isbn_13 && seenKeys.has(rec.isbn_13)) ||
        (rec.isbn_10 && seenKeys.has(rec.isbn_10))
      ) {
        continue;
      }
      pool.push(catalogBookRecordToBook(rec));
    }
    return pool;
  }, [bookSimilarityKey, booksCount, catalogCount, isCatalogPreview]);

  const seriesAndSimilar = useMemo(() => {
    if (!book || !bookSimilarityKey) {
      return { seriesName: '', seriesBooks: [], similarBooks: [] };
    }
    return getSeriesAndSimilarBooksForBook(book, relatedLookupPool, effectiveReader, 8);
  }, [bookSimilarityKey, relatedLookupPool, effectiveReader?.id]);

  const activeThemePreset =
    state.settings?.themePreset || (state.settings?.theme === 'dark' ? 'forest-brass' : 'bunko');
  const isDarkTheme =
    state.settings?.theme === 'dark' || DARK_THEME_PRESET_IDS.includes(activeThemePreset);
  const activeTintSourceHex =
    book && dynamicCoverTint
      ? book.dominantColorSource === 'manual'
        ? resolveBookCardTintHex(book)
        : coverPalette.primary ||
          normalizeHexColor(book.dominantColor) ||
          resolveBookCardTintHex(book) ||
          null
      : null;
  const coverAccentTokens = useMemo(
    () =>
      dynamicCoverTint && state.settings?.dynamicCoverTintAccent && activeTintSourceHex
        ? resolveAccessibleAccentTokens(activeTintSourceHex, isDarkTheme)
        : null,
    [dynamicCoverTint, state.settings?.dynamicCoverTintAccent, activeTintSourceHex, isDarkTheme]
  );

  const usageSummary = useMemo(
    () =>
      book
        ? computeBookUsageSummary(book, {
            profiles: state.profiles,
            rotations: state.rotations,
            activeProfile: effectiveReader,
            activeRotation: activeRot || null,
            staleBookDays: state.settings?.staleBookDays ?? 10,
          })
        : null,
    [
      book,
      state.profiles,
      state.rotations,
      effectiveReader,
      activeRot,
      state.settings?.staleBookDays,
    ]
  );

  const cleanDesc = book ? getBookSynopsis(book).trim() : '';
  const descriptionHighlightsKey =
    book && Array.isArray(book.descriptionHighlights) ? book.descriptionHighlights.join('|') : '';
  const { descriptionParagraphs, descriptionTakeaways, isLongDesc } = useMemo(() => {
    if (!book) {
      return { descriptionParagraphs: [] as string[], descriptionTakeaways: [] as string[], isLongDesc: false };
    }
    const paragraphs = splitDescriptionParagraphs(cleanDesc);
    const rawTakeaways =
      Array.isArray(book.descriptionHighlights) && book.descriptionHighlights.length > 0
        ? book.descriptionHighlights
        : cleanDesc
          ? extractLocalDescriptionHighlights(cleanDesc, book)
          : [];
    const takeaways = filterNonRedundantHighlights(rawTakeaways, cleanDesc);
    return {
      descriptionParagraphs: paragraphs,
      descriptionTakeaways: takeaways,
      isLongDesc: cleanDesc.length > 280 || paragraphs.length > 2,
    };
  }, [cleanDesc, descriptionHighlightsKey, book?.id, book?.title]);

  const computedReadingStatus: BookReadingStatus = useMemo(() => {
    if (!book || !usageSummary) return 'to-read';
    const isReadInActiveNow = Boolean(activeRot && activeRot.completedBookIds?.includes(book.id));
    const isReadByReaderNow = isReadInActiveNow || usageSummary.isReadByActiveProfile;
    const isCurrentlyReadingNow = Boolean(
      effectiveReader &&
        Array.isArray(effectiveReader.currentlyReadingBookIds) &&
        effectiveReader.currentlyReadingBookIds.includes(book.id)
    );
    return isReadByReaderNow ? 'read' : isCurrentlyReadingNow ? 'reading' : 'to-read';
  }, [book, usageSummary, activeRot, effectiveReader]);

  useEffect(() => {
    const pending = pendingStatusRef.current;
    if (pending && (pending.bookId !== book?.id || pending.readerId !== effectiveReader?.id)) {
      flushPendingReadingStatus();
      setOptimisticReadingStatus(null);
      return;
    }
    if (!pending) {
      setOptimisticReadingStatus(null);
    }
  }, [computedReadingStatus, book?.id, effectiveReader?.id, flushPendingReadingStatus]);

  const activeLoveProfileId = effectiveReader?.id || activeProfile?.id || '';
  const isLovedInStore = book ? isBookLovedForProfile(book, activeLoveProfileId) : false;

  useEffect(() => {
    const pending = pendingLovedRef.current;
    if (
      pending &&
      (!book || pending.bookId !== book.id || pending.profileId !== activeLoveProfileId)
    ) {
      flushPendingLoved();
      setOptimisticLoved(null);
      return;
    }
    if (!pending) {
      setOptimisticLoved((prev) => {
        if (!prev) return null;
        if (!book || prev.bookId !== book.id || prev.profileId !== activeLoveProfileId) {
          return null;
        }
        if (isLovedInStore === prev.value) return null;
        return prev;
      });
    }
  }, [book?.id, isLovedInStore, activeLoveProfileId, flushPendingLoved]);

  useBodyScrollLock(Boolean(book));

  if (!book || !usageSummary) return null;

  const isLovedDisplay =
    optimisticLoved &&
    optimisticLoved.bookId === book.id &&
    optimisticLoved.profileId === activeLoveProfileId
      ? optimisticLoved.value
      : isLovedInStore;

  const handleRatingChange = async (rating: number, targetProfileId?: string) => {
    await store.setUserRating(book.id, rating, targetProfileId || effectiveReader?.id);
  };

  const handleToggleLoved = async () => {
    const nextLoved = !isLovedDisplay;
    const targetLoveProfileId = activeLoveProfileId;
    setOptimisticLoved({ bookId: book.id, profileId: targetLoveProfileId, value: nextLoved });
    if (isCatalogPreview && matchedCatalogRecord) {
      try {
        const candidate = catalogBookRecordToCandidate(matchedCatalogRecord);
        const added = await store.addBookFromCandidate(candidate, {
          collectionStatus: 'interested',
          loved: true,
          owners: activeProfile ? [activeProfile.id, 'shared'] : ['shared'],
        });
        if (added?.id) {
          replaceInspectedBookId(added.id);
        }
      } catch (err) {
        setOptimisticLoved(null);
        store.notify(err instanceof Error ? err.message : String(err), 'error');
      }
      return;
    }
    pendingLovedRef.current = {
      bookId: book.id,
      profileId: targetLoveProfileId,
      value: nextLoved,
    };
    if (lovedDispatchTimerRef.current !== null) {
      window.clearTimeout(lovedDispatchTimerRef.current);
    }
    lovedDispatchTimerRef.current = window.setTimeout(() => {
      lovedDispatchTimerRef.current = null;
      const pending = pendingLovedRef.current;
      if (!pending) return;
      pendingLovedRef.current = null;
      void store
        .toggleBookLoved(pending.bookId, pending.value, pending.profileId || undefined)
        .catch((err) => {
          setOptimisticLoved(null);
          store.notify(err instanceof Error ? err.message : String(err), 'error');
        });
    }, 180);
  };

  const handleToggleEligibility = async () => {
    await store.toggleBookRotationEligibility(book.id);
  };

  const handleAddTagValue = async (tagValue: string) => {
    const trimmed = tagValue.trim();
    if (!trimmed) return;
    try {
      if (isCatalogPreview && matchedCatalogRecord) {
        const slug = normalizeTagSlugValue(trimmed);
        if (!slug) return;
        const nextTags = Array.from(new Set([...(matchedCatalogRecord.tags || []), slug]));
        await store.recordCatalogOverride(matchedCatalogRecord, { tags: nextTags });
        return;
      }
      await store.addBookTag(book.id, trimmed);
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleRemoveTag = async (tag: string) => {
    if (isCatalogPreview && matchedCatalogRecord) {
      const targetSlug = normalizeTagSlugValue(tag);
      const nextTags = (matchedCatalogRecord.tags || []).filter(
        (t) => normalizeTagSlugValue(t) !== targetSlug
      );
      await store.recordCatalogOverride(matchedCatalogRecord, { tags: nextTags });
      return;
    }
    await store.removeBookTag(book.id, tag);
  };

  const handleEnrichRules = async () => {
    if (isNonLibraryInspection) return;
    try {
      const prevTagsCount = book.tags.length;
      const updated = await store.enrichSingleBook(book.id);
      const nextCount = updated?.tags?.length ?? prevTagsCount;
      const added = Math.max(0, nextCount - prevTagsCount);
      setQuickRulesFeedback(
        added > 0
          ? `Added ${added} rule-based ${added === 1 ? 'tag' : 'tags'} & updated reading hints.`
          : 'Reading hints & taxonomy checked — tags are up to date.'
      );
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleRecomputeRulesOffline = async () => {
    if (isRecomputingRules) return;
    setIsRecomputingRules(true);
    try {
      const res = await store.recomputeBookRulesFromPayload(book.id);
      setQuickRulesFeedback(
        `Offline recompute: +${res.addedCount} / -${res.removedRuleCount} rule tags (Manual & Gemini kept).`
      );
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setIsRecomputingRules(false);
    }
  };

  const handleEnrichWikimedia = async () => {
    if (isEnrichingWikimedia) return;
    setIsEnrichingWikimedia(true);
    try {
      await store.enrichBookFromWikimedia(book.id, catalogService);
      const refreshedArchive = await store.getBookPayloadArchive(book.id);
      setPayloadArchive(refreshedArchive || null);
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setIsEnrichingWikimedia(false);
    }
  };

  const handleStatusChange = async (status: CollectionStatus) => {
    await store.updateBook(book.id, { collectionStatus: status });
  };

  const handleConditionChange = async (condition: BookCondition) => {
    await store.updateBook(book.id, { condition });
  };

  const handleToggleOwner = async (ownerId: string) => {
    const raw = normalizeOwnersList(book.owners);
    const lower = ownerId.toLowerCase();
    const exists = raw.some((o) => o.toLowerCase() === lower);
    const nextOwners = exists
      ? raw.filter((o) => o.toLowerCase() !== lower)
      : [...raw, ownerId];
    await store.updateBook(book.id, {
      owners: nextOwners.length > 0 ? nextOwners : ['shared'],
    });
  };

  const handleAddCustomOwnerByName = async (customName: string) => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const raw = normalizeOwnersList(book.owners);
    if (!raw.some((o) => o.toLowerCase() === trimmed.toLowerCase())) {
      await store.updateBook(book.id, {
        owners: [...raw, trimmed],
      });
    }
  };

  const handleSelectCover = async (coverUrl: string) => {
    if (isCatalogPreview && matchedCatalogRecord) {
      await store.recordCatalogOverride(matchedCatalogRecord, { coverUrl });
      setIsCoverPickerOpen(false);
      return;
    }
    let extractedPrimary: string | null = null;
    let extractedSwatches: string[] = [];
    try {
      const palette = await extractCoverPaletteFromUrl(coverUrl, {
        mode: dynamicCoverTintMode,
      });
      extractedPrimary = palette.primary;
      extractedSwatches = palette.swatches;
    } catch {
      // Non-fatal; store will also fall back gracefully
    }
    await store.updateBook(book.id, {
      coverUrl,
      ...(extractedPrimary
        ? {
            dominantColor: extractedPrimary,
            dominantColorSource: 'auto',
            dominantColorSwatches: extractedSwatches,
            dominantColorMode: dynamicCoverTintMode,
          }
        : {}),
    });
    setIsCoverPickerOpen(false);
  };

  const handleClearCover = async () => {
    if (isCatalogPreview && matchedCatalogRecord) {
      await store.recordCatalogOverride(matchedCatalogRecord, { coverUrl: '' });
      setIsCoverPickerOpen(false);
      return;
    }
    await store.updateBook(book.id, {
      coverUrl: '',
      dominantColor: null,
      dominantColorSwatches: null,
      dominantColorMode: null,
    });
    setIsCoverPickerOpen(false);
  };

  const handleSaveQuoteSheet = async (payload: {
    text: string;
    imageDataUrl?: string;
    authorProfileId?: string;
    forProfileId?: string;
  }) => {
    const editing = quoteSheetState.note;
    if (!editing) {
      await store.addBookNote(book.id, {
        text: payload.text,
        imageDataUrl: payload.imageDataUrl,
        authorProfileId: payload.authorProfileId || effectiveReader?.id || undefined,
        forProfileId: payload.forProfileId || undefined,
      });
    } else {
      await store.updateBookNote(book.id, editing.id, {
        text: payload.text,
        imageDataUrl: payload.imageDataUrl ?? '',
        authorProfileId: payload.authorProfileId ?? '',
        forProfileId: payload.forProfileId ?? '',
      });
    }
  };

  const handleDeleteNoteItem = async (noteId: string) => {
    await store.deleteBookNote(book.id, noteId);
  };

  const handleSaveVoiceNote = async (payload: {
    title?: string;
    durationSec: number;
    mimeType: string;
    blob: Blob;
    authorProfileId?: string;
    forProfileId?: string;
  }) => {
    await store.addBookRecording(book.id, {
      title: payload.title,
      durationSec: payload.durationSec,
      mimeType: payload.mimeType,
      blob: payload.blob,
      authorProfileId: payload.authorProfileId || effectiveReader?.id || undefined,
      forProfileId: payload.forProfileId || undefined,
    });
  };

  const handleVerifyScanMatch = async () => {
    await store.updateBook(book.id, {
      needsScanReview: false,
      verifiedAt: new Date().toISOString(),
    });
    store.notify('Book match confirmed.', 'success');
  };

  const handleConfirmDelete = async () => {
    await store.deleteBook(book.id);
    onClose();
  };

  const currentStatus = normalizeCollectionStatus(book.collectionStatus);
  const isDiscoveryOrCatalog = isCatalogPreview || currentStatus === 'interested';
  const currentCondition = normalizeBookCondition(book.condition);
  const isExcluded = Boolean(book.excludeFromRotations);
  const rotatable = isBookRotatable(book);
  const discardProfileId = activeProfile?.id;
  const isDiscardedForProfile = isBookDiscardedForProfile(book, discardProfileId);

  const handleAddCatalogBook = async (status: 'owned' | 'wishlist') => {
    if (!matchedCatalogRecord) return;
    try {
      const candidate = catalogBookRecordToCandidate(matchedCatalogRecord);
      const added = await store.addBookFromCandidate(candidate, {
        collectionStatus: status,
        owners: activeProfile ? [activeProfile.id, 'shared'] : ['shared'],
      });
      if (added?.id) {
        replaceInspectedBookId(added.id);
      }
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleAddToLibrary = () =>
    isCatalogPreview ? void handleAddCatalogBook('owned') : void handleStatusChange('owned');

  const handleAddToWishlist = () =>
    isCatalogPreview ? void handleAddCatalogBook('wishlist') : void handleStatusChange('wishlist');

  const handleDiscardBook = () => {
    if (isCatalogPreview && matchedCatalogRecord) {
      const candidate = catalogBookRecordToCandidate(matchedCatalogRecord);
      requestClose();
      window.setTimeout(() => {
        void store.discardSuggestedBook(candidate, discardProfileId);
      }, 240);
      return;
    }
    const targetBook = book;
    requestClose();
    window.setTimeout(() => {
      void store.discardSuggestedBook(targetBook, discardProfileId);
    }, 240);
  };

  const handleRestoreDiscardedBook = async () => {
    await store.restoreDiscardedBook(book.id, discardProfileId);
  };

  const handleAskLibrarian = () => {
    navigate('librarian', { bookId: book.id });
  };

  const rawOwners = normalizeOwnersList(book.owners);
  const currentOwners = rawOwners.length > 0 ? rawOwners : ['shared'];
  const profileIdsLower = new Set(state.profiles.map((p) => p.id.toLowerCase()));
  const customAssignedOwners = currentOwners.filter(
    (o) => o.toLowerCase() !== 'shared' && !profileIdsLower.has(o.toLowerCase())
  );

  const ownerToggleChips = [
    { key: 'shared', label: 'Shared', initial: 'S', tone: 'emerald' },
    ...state.profiles.map((p) => ({
      key: p.id,
      label: p.name,
      initial: computeOwnerInitials(p.name),
      tone: p.avatarTone || 'teal',
    })),
    ...customAssignedOwners.map((custom) => ({
      key: custom,
      label: custom,
      initial: computeOwnerInitials(custom),
      tone: 'indigo',
    })),
  ];

  const assignedOwnerChips = ownerToggleChips.filter((chip) =>
    currentOwners.some((o) => o.toLowerCase() === chip.key.toLowerCase())
  );
  const displayedOwnerChips =
    assignedOwnerChips.length > 0 ? assignedOwnerChips : [ownerToggleChips[0]];

  const dynamicCoverTintStyle =
    state.settings?.dynamicCoverTintStyle === 'linear' ? 'linear' : 'circular';
  const dynamicCoverTintBehavior =
    state.settings?.dynamicCoverTintBehavior === 'fixed' ||
    state.settings?.dynamicCoverTintBehavior === 'scroll'
      ? state.settings.dynamicCoverTintBehavior
      : 'header';
  const circularFadePx = Math.max(
    180,
    Math.min(520, Number(state.settings?.dynamicCoverTintCircularFade) || 310)
  );
  const linearFadePct = Math.max(
    35,
    Math.min(100, Number(state.settings?.dynamicCoverTintLinearFade) || 92)
  );
  const tintLayerClass =
    dynamicCoverTintStyle === 'linear' ? 'lr-tint-layer-linear' : 'lr-tint-layer-circular';
  const tintHex =
    book.dominantColorSource === 'manual'
      ? resolveBookCardTintHex(book)
      : normalizeHexColor(coverPalette.primary) || resolveBookCardTintHex(book);

  const dialogTintStyle =
    dynamicCoverTint || coverAccentTokens
      ? ({
          ...(dynamicCoverTint
            ? {
                '--lr-cover-tint': tintHex,
                '--lr-tint-circular-fade': `${circularFadePx}px`,
                '--lr-tint-linear-fade': `${linearFadePct}%`,
              }
            : {}),
          ...(coverAccentTokens
            ? {
                '--lr-book-accent': coverAccentTokens.accent,
                '--lr-book-accent-hover': coverAccentTokens.accentHover,
                '--lr-book-accent-fg': coverAccentTokens.accentFg,
                '--lr-book-accent-ink': coverAccentTokens.accentInk,
              }
            : {}),
        } as React.CSSProperties)
      : undefined;

  const assignedRotations = state.rotations.filter((r) => r.bookIds.includes(book.id));
  const bookAgesEditorialLabel = formatBookAgeLabel(book.ageMin, book.ageMax, {
    withPrefix: false,
    withYrs: true,
    emptyLabel: 'Set ages',
  });
  const bookAgesCompactLabel = formatBookAgeLabel(book.ageMin, book.ageMax, {
    withPrefix: false,
    withYrs: true,
    emptyLabel: 'Set',
  });

  const inActiveShelf = Boolean(activeRot && activeRot.bookIds.includes(book.id));
  const isReadInActive = Boolean(activeRot && activeRot.completedBookIds?.includes(book.id));
  const isPickedInActive = Boolean(activeRot && activeRot.pickedBookIds?.includes(book.id));

  const usageSegments: string[] = [];
  if (usageSummary.isCurrentlyOnActiveShelf) {
    usageSegments.push(
      usageSummary.daysOnActiveShelf && usageSummary.daysOnActiveShelf > 0
        ? `On active shelf ${usageSummary.daysOnActiveShelf}d`
        : 'On active shelf today'
    );
    if (usageSummary.isPickedInActiveShelf && usageSummary.isReadInActiveShelf) {
      usageSegments.push('Picked & read this cycle');
    } else if (usageSummary.isPickedInActiveShelf) {
      usageSegments.push('Picked this cycle');
    } else if (usageSummary.isStaleUnreadOnShelf) {
      usageSegments.push('Unread this cycle');
    } else if (usageSummary.isReadInActiveShelf) {
      usageSegments.push('Read this cycle');
    }
  } else if (usageSummary.neverRotated) {
    usageSegments.push('Never rotated yet');
  } else if (usageSummary.lastRotatedAt) {
    const shortDate = formatShortShelfDate(usageSummary.lastRotatedAt);
    const agoPart =
      usageSummary.daysSinceLastRotated === 0 ? 'today' : `${usageSummary.daysSinceLastRotated}d ago`;
    usageSegments.push(`Last on shelf ${shortDate} (${agoPart})`);
    if (usageSummary.inCooldown) {
      usageSegments.push(`Cooldown: ${usageSummary.cooldownDaysRemaining}d left`);
    } else if (
      usageSummary.rotationsSinceLastOut !== null &&
      usageSummary.rotationsSinceLastOut >= 2
    ) {
      usageSegments.push(`Unseen ${usageSummary.rotationsSinceLastOut} rotations`);
    }
  }
  if (usageSummary.rotationCount > 0) {
    usageSegments.push(`Rotated ${usageSummary.rotationCount}×`);
  }
  if (usageSummary.readByProfileNames.length > 0) {
    const readDateSuffix = usageSummary.lastReadAt
      ? ` (${formatShortShelfDate(usageSummary.lastReadAt)})`
      : '';
    const readPrefix =
      usageSummary.isCurrentlyOnActiveShelf &&
      !usageSummary.isReadInActiveShelf &&
      !usageSummary.isPickedInActiveShelf
        ? 'Read earlier with'
        : 'Read with';
    usageSegments.push(`${readPrefix} ${usageSummary.readByProfileNames.join(', ')}${readDateSuffix}`);
  } else {
    usageSegments.push('Unread together');
  }

  const showRotationHistory = state.settings?.enableRotationHistoryInsights !== false;

  const hintParts = book.readingLevelHint
    ? String(book.readingLevelHint)
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const isbnVal = book.isbn13 || book.isbn10;
  const hasRawPayloads = Boolean(
    payloadArchive &&
      (payloadArchive.googleBooks ||
        payloadArchive.openLibrary ||
        payloadArchive.wikipedia ||
        payloadArchive.wikidata ||
        payloadArchive.gemini)
  );
  const aiSources = (book.sources || []).filter((s) =>
    String(s?.provider || '').toLowerCase().startsWith('ai:')
  );
  const formattedBookLanguage = formatBookLanguage(book.language);
  const editionSpecs = [
    book.pageCount ? `${book.pageCount} pp` : '',
    book.publishedYear ? String(book.publishedYear) : '',
    formattedBookLanguage,
    book.publisher || '',
  ].filter(Boolean);
  const readerRating = getBookUserRating(book, effectiveReader?.id);
  const formattedAddedDate = (() => {
    try {
      const d = new Date(book.addedAt);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  })();

  const dimensionsLabel = formatBookDimensionsLabel(book.dimensions);
  const splitCreditNames = (raw: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of raw) {
      for (const part of String(entry || '').split(',')) {
        const name = part.trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(name);
      }
    }
    return out;
  };

  const authorNames = splitCreditNames(Array.isArray(book.authors) ? book.authors : []);

  const nonAuthorCreditGroups = (() => {
    if (!Array.isArray(book.contributors) || book.contributors.length === 0) return [];
    const authorSet = new Set(authorNames.map((a) => a.toLowerCase()));
    const extras = book.contributors.filter((c) => {
      const nameLower = String(c.name || '').trim().toLowerCase();
      const roleLower = String(c.role || '').trim().toLowerCase();
      if (!nameLower) return false;
      if (authorSet.has(nameLower) && (!roleLower || roleLower === 'author')) return false;
      return true;
    });
    if (extras.length === 0) return [];
    const byRole = new Map<string, string[]>();
    for (const c of extras) {
      const rawRole = String(c.role || 'Contributor').trim().toLowerCase();
      const label =
        rawRole === 'illustrator'
          ? 'Illustrated by'
          : rawRole === 'translator'
            ? 'Translated by'
            : rawRole === 'editor'
              ? 'Edited by'
              : `${rawRole.charAt(0).toUpperCase() + rawRole.slice(1)}:`;
      const list = byRole.get(label) || [];
      list.push(c.name);
      byRole.set(label, list);
    }
    return Array.from(byRole.entries())
      .map(([label, rawNames]) => ({ label, names: splitCreditNames(rawNames) }))
      .filter((group) => group.names.length > 0);
  })();

  const renderAuthorsLine = (variant: 'editorial' | 'compact-mobile' | 'compact-desktop') => {
    const hasOverflow = authorNames.length > 3;
    const visibleNames = hasOverflow && !authorsExpanded ? authorNames.slice(0, 2) : authorNames;
    const hiddenCount = authorNames.length - 2;
    const prefix = variant === 'editorial' ? 'by ' : '';
    const wrapperClass =
      variant === 'editorial'
        ? 'mt-0.5 flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5'
        : 'mt-0.5 flex flex-wrap items-center justify-start gap-x-1 gap-y-0.5';
    const buttonClass =
      variant === 'editorial'
        ? 'inline-flex items-center justify-center rounded-md px-1.5 py-0.5 font-serif-italic italic text-[15px] text-ink-secondary hover:text-ink hover:bg-surface-subtle/60 transition-colors cursor-pointer text-center'
        : variant === 'compact-mobile'
          ? 'text-left text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer'
          : 'text-left text-sm font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer';
    const toggleClass =
      'inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold not-italic text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap';

    return (
      <div className={wrapperClass}>
        <button
          type="button"
          data-editorial-field="authors"
          onClick={() => setActiveEditorialField('authors')}
          title="Tap to edit authors"
          className={buttonClass}
        >
          <span>
            {prefix}
            {visibleNames.join(', ')}
          </span>
        </button>
        {hasOverflow && (
          <button
            type="button"
            data-action="toggle-authors-expand"
            aria-expanded={authorsExpanded}
            onClick={(e) => {
              e.stopPropagation();
              setAuthorsExpanded((prev) => !prev);
            }}
            className={toggleClass}
          >
            {authorsExpanded ? 'Show less' : `+${hiddenCount}`}
          </button>
        )}
      </div>
    );
  };

  const renderNonAuthorCreditsLine = (
    variant: 'editorial' | 'compact-mobile' | 'compact-desktop'
  ) => {
    if (nonAuthorCreditGroups.length === 0) return null;
    const textClass =
      variant === 'editorial'
        ? 'mt-0.5 text-xs text-ink-muted italic flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5'
        : variant === 'compact-mobile'
          ? 'mt-0.5 text-[11px] text-ink-muted italic flex flex-wrap items-center gap-x-1.5 gap-y-0.5'
          : 'mt-0.5 text-xs text-ink-muted italic flex flex-wrap items-center gap-x-1.5 gap-y-0.5';
    const toggleClass =
      'inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold not-italic text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap';

    return (
      <div className={textClass}>
        {nonAuthorCreditGroups.map((group, idx) => {
          const isExpanded = Boolean(expandedCreditRoles[group.label]);
          const hasOverflow = group.names.length > 3;
          const visible = hasOverflow && !isExpanded ? group.names.slice(0, 2) : group.names;
          const hiddenCount = group.names.length - 2;
          return (
            <span key={group.label} className="inline-flex flex-wrap items-center gap-x-1">
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span>
                {group.label} {visible.join(', ')}
              </span>
              {hasOverflow && (
                <button
                  type="button"
                  data-action="toggle-credits-expand"
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedCreditRoles((prev) => ({
                      ...prev,
                      [group.label]: !prev[group.label],
                    }));
                  }}
                  className={toggleClass}
                >
                  {isExpanded ? 'Show less' : `+${hiddenCount}`}
                </button>
              )}
            </span>
          );
        })}
      </div>
    );
  };
  const displayedNotes: BookNote[] = Array.isArray(book.bookNotes) ? book.bookNotes : [];
  const recordingsList = Array.isArray(book.recordings) ? book.recordings : [];

  const titleAuthorQuery = `${book.title} ${book.authors[0] || ''}`.trim();
  const encodedQuery = encodeURIComponent(isbnVal || titleAuthorQuery);
  const olSource = (book.sources || []).find((s) => s.provider === 'open-library');
  const gbSource = (book.sources || []).find((s) => s.provider === 'google-books');
  const googleBooksUrl =
    book.previewLink && /^https?:\/\//i.test(book.previewLink)
      ? book.previewLink
      : gbSource?.externalId
        ? `https://books.google.com/books?id=${encodeURIComponent(gbSource.externalId)}`
        : isbnVal
          ? `https://books.google.com/books?vid=ISBN${encodeURIComponent(isbnVal)}`
          : `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(titleAuthorQuery)}`;
  const olWorkIdFromSource =
    book.openLibraryWorkKey ||
    olSource?.workKey ||
    (typeof (olSource as { workId?: string } | undefined)?.workId === 'string'
      ? (olSource as { workId?: string }).workId
      : payloadArchive?.openLibrary?.workKey || '');
  const olId = olSource?.externalId?.trim() || '';
  const openLibraryReviewsUrl = olWorkIdFromSource
    ? olWorkIdFromSource.startsWith('/')
      ? `https://openlibrary.org${olWorkIdFromSource}`
      : `https://openlibrary.org/works/${encodeURIComponent(olWorkIdFromSource)}`
    : olId
      ? olId.startsWith('/')
        ? `https://openlibrary.org${olId}`
        : /^OL\d+W$/i.test(olId)
          ? `https://openlibrary.org/works/${encodeURIComponent(olId)}`
          : `https://openlibrary.org/books/${encodeURIComponent(olId)}`
      : isbnVal
        ? `https://openlibrary.org/isbn/${encodeURIComponent(isbnVal)}`
        : `https://openlibrary.org/search?q=${encodeURIComponent(titleAuthorQuery)}`;
  const googleBooksReviewsUrl = gbSource?.externalId
    ? `https://books.google.com/books?id=${encodeURIComponent(gbSource.externalId)}&sitesec=reviews`
    : googleBooksUrl;
  const ratingProvider =
    book.averageRatingProvider ||
    (gbSource && !olSource
      ? 'google-books'
      : olSource && !gbSource
        ? 'open-library'
        : gbSource
          ? 'google-books'
          : 'open-library');
  const displaySeriesName =
    formatBookSeriesLabel(book.series) ||
    getBookSeriesName(book) ||
    extractSeriesNameFromTitle(book.title) ||
    '';

  const catalogLinks = [
    {
      id: 'google-books',
      label: 'Google Books',
      url:
        ratingProvider === 'google-books' && book.averageRating
          ? googleBooksReviewsUrl
          : googleBooksUrl,
      desc: 'Catalog details & preview',
    },
    {
      id: 'open-library',
      label: 'Open Library',
      url: openLibraryReviewsUrl,
      desc: 'Editions & open catalog',
    },
    {
      id: 'goodreads',
      label: 'Goodreads',
      url: `https://www.goodreads.com/search?q=${encodedQuery}`,
      desc: 'Reader reviews & lists',
    },
  ];

  const enabledGiftStores = Array.isArray(state.settings?.enabledGiftStores)
    ? state.settings.enabledGiftStores
    : ['bookshop', 'amazon'];
  const amazonDomain = state.settings?.amazonDomain || 'amazon.com';
  const amazonRegionSuffix =
    amazonDomain !== 'amazon.com' ? ` (${amazonDomain.replace(/^amazon\./, '')})` : '';
  const customGiftStoreName =
    String(state.settings?.customGiftStoreName || '').trim() || 'Local Bookstore';
  const rawCustomGiftStoreUrl = String(state.settings?.customGiftStoreUrl || '').trim();
  const resolvedCustomGiftStoreUrl = /^https?:\/\//i.test(rawCustomGiftStoreUrl)
    ? rawCustomGiftStoreUrl.includes('{query}')
      ? rawCustomGiftStoreUrl.replace(/\{query\}/g, encodedQuery)
      : rawCustomGiftStoreUrl.endsWith('=')
        ? `${rawCustomGiftStoreUrl}${encodedQuery}`
        : `${rawCustomGiftStoreUrl}${rawCustomGiftStoreUrl.includes('?') ? '&' : '?'}q=${encodedQuery}`
    : '';

  const giftStoreOptions: GiftStoreOption[] = [];
  if (enabledGiftStores.includes('bookshop')) {
    giftStoreOptions.push({
      id: 'bookshop',
      label: 'Bookshop.org',
      desc: 'Supports independent local bookshops',
      url: `https://bookshop.org/beta-search?keywords=${encodedQuery}`,
      icon: 'bookOpen',
    });
  }
  if (enabledGiftStores.includes('amazon')) {
    giftStoreOptions.push({
      id: 'amazon',
      label: `Amazon${amazonRegionSuffix}`,
      desc: `Search ${amazonDomain} by ISBN or title`,
      url: `https://www.${amazonDomain}/s?k=${encodedQuery}`,
      icon: 'globe',
    });
  }
  if (resolvedCustomGiftStoreUrl) {
    giftStoreOptions.push({
      id: 'custom',
      label: customGiftStoreName,
      desc: 'Your configured bookstore link',
      url: resolvedCustomGiftStoreUrl,
      icon: 'building',
    });
  }

  const totalNotesAndVoiceCount = displayedNotes.length + recordingsList.length;

  const renderCatalogBrandLogo = (id: string) => {
    if (id === 'google-books') {
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          className="w-5 h-5 shrink-0"
          aria-hidden="true"
        >
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09a6.97 6.97 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
          />
        </svg>
      );
    }
    if (id === 'open-library') {
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-5 h-5 shrink-0 text-accent"
          aria-hidden="true"
        >
          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22.5v-17Z" />
          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5a2.5 2.5 0 0 1 2.5 2.5v-17Z" />
        </svg>
      );
    }
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        className="w-5 h-5 shrink-0 text-goodreads"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="5"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1.2"
        />
        <text
          x="12"
          y="16.2"
          textAnchor="middle"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontWeight="600"
          fontSize="14.5"
          fill="currentColor"
        >
          g
        </text>
      </svg>
    );
  };

  // Reusable Community Rating & External Catalog Links section
  const catalogLinksSection = (
    <section
      aria-label="Community rating and external catalog links"
      className={
        useSectionCards
          ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 overflow-hidden text-xs'
          : 'pt-5 border-t border-edge-subtle space-y-2 text-xs'
      }
    >
      <div
        className={
          useSectionCards
            ? 'px-4 pt-3 pb-1 flex items-center justify-between gap-2'
            : 'flex items-center justify-between gap-2'
        }
      >
        <span className="inline-flex items-center gap-2.5 shrink-0">
          <Icon name="globe" className="w-4 h-4 text-ink-secondary" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
            Community Reviews &amp; Catalog
          </span>
        </span>
      </div>

      <div
        className={
          useSectionCards
            ? 'grid grid-cols-3 gap-1 px-1.5 pb-1.5'
            : 'grid grid-cols-3 gap-1'
        }
      >
        {catalogLinks.map((ext) => {
          const hasProviderRating = ext.id === ratingProvider && Boolean(book.averageRating);
          return (
            <a
              key={ext.id}
              href={ext.url}
              target="_blank"
              rel="noopener noreferrer"
              title={
                hasProviderRating
                  ? `View ${book.averageRating}★ community reviews on ${ext.label}`
                  : `${ext.label} — ${ext.desc}`
              }
              className={`group min-h-[72px] px-2 py-2.5 rounded-xl flex flex-col items-center justify-end gap-1 hover:bg-surface-elevated/60 transition-colors text-center relative ${
                hasProviderRating ? 'bg-primary/5' : ''
              }`}
            >
              {hasProviderRating && (
                <span
                  data-provider-stars={ext.id}
                  className="inline-flex items-center gap-1 text-accent font-semibold text-[11px] font-mono-tabular leading-none"
                  title={`${book.averageRating} stars from ${ext.label}`}
                >
                  <span>★</span>
                  <span>{book.averageRating}</span>
                  {book.ratingsCount ? (
                    <span className="text-ink-muted font-normal text-[10px]">
                      ({book.ratingsCount})
                    </span>
                  ) : null}
                </span>
              )}
              {renderCatalogBrandLogo(ext.id)}
              <span className="text-[11px] font-medium text-ink-secondary group-hover:text-ink leading-tight truncate max-w-full">
                {ext.label}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );

  const summaryPitchText = String(book.summaryPitch || '').trim() || getBookSummaryPitch(book);

  // Book Description / Synopsis section (+ 1-Sentence Pitch for all books)
  const descriptionSection = (
    <section
      aria-label="Book description"
      className={
        useSectionCards
          ? 'space-y-4 text-xs'
          : 'pt-5 border-t border-edge-subtle space-y-5 text-xs'
      }
    >
      {/* 1-Sentence Pitch — whole area clickable to edit, matching Edition header */}
      <button
        type="button"
        data-editorial-field="summaryPitch"
        onClick={() => setActiveEditorialField('summaryPitch')}
        aria-label={summaryPitchText ? 'Edit 1-sentence pitch' : 'Add 1-sentence pitch'}
        className={
          useSectionCards
            ? 'lr-card block w-full rounded-2xl bg-surface-subtle/90 hover:bg-surface-elevated/45 border border-edge/90 px-4 py-3 space-y-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
            : 'block w-[calc(100%+1rem)] -mx-2 px-2 py-1.5 rounded-xl hover:bg-surface-subtle/60 space-y-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
        }
      >
        <span className="inline-flex items-center gap-2.5 shrink-0">
          <Icon name="bookmark" className="w-4 h-4 text-ink-secondary" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
            1-Sentence Pitch
          </span>
        </span>
        {summaryPitchText ? (
          <p className="text-[13px] sm:text-sm font-medium text-ink leading-relaxed">
            {summaryPitchText}
          </p>
        ) : (
          <p className="text-xs italic text-ink-muted leading-relaxed">
            Add a 1-sentence pitch shown on discovery cards…
          </p>
        )}
      </button>

      {/* Collapsible About This Book — dropdown chevron like Edition, click text area to edit */}
      <div
        className={
          useSectionCards
            ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 overflow-hidden'
            : 'space-y-1'
        }
      >
        <button
          type="button"
          data-action="toggle-description-visibility"
          onClick={() => setDescriptionHidden((prev) => !prev)}
          aria-expanded={!descriptionHidden}
          aria-label={descriptionHidden ? 'Expand About This Book' : 'Collapse About This Book'}
          className={
            useSectionCards
              ? 'w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-surface-elevated/40 transition-colors'
              : 'w-full py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80 transition-opacity'
          }
        >
          <span className="inline-flex items-center gap-2.5 shrink-0">
            <Icon name="bookOpen" className="w-4 h-4 text-ink-secondary" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
              About This Book
            </span>
          </span>
          <Icon
            name="chevronDown"
            className={`w-4 h-4 text-ink-secondary shrink-0 transition-transform ${
              !descriptionHidden ? 'rotate-180' : ''
            }`}
          />
        </button>

        {!descriptionHidden && (
          <div className={useSectionCards ? 'px-4 pb-3.5 space-y-2.5' : 'pt-1 space-y-2.5'}>
            {cleanDesc ? (
              <>
                <button
                  type="button"
                  data-editorial-field="description"
                  onClick={() => setActiveEditorialField('description')}
                  aria-label="Edit book description"
                  className={
                    useSectionCards
                      ? 'block w-[calc(100%+0.75rem)] -mx-1.5 px-1.5 py-1 rounded-xl text-left space-y-3 hover:bg-surface-elevated/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
                      : 'block w-[calc(100%+1rem)] -mx-2 px-2 py-1 rounded-xl text-left space-y-3 hover:bg-surface-subtle/60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer'
                  }
                >
                  {isLongDesc && descriptionTakeaways.length > 0 && (
                    <div
                      data-description-highlights="true"
                      className="rounded-xl bg-surface-subtle/70 px-3.5 py-2.5 space-y-1.5"
                    >
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
                        <Icon name="sparkles" className="w-3 h-3" />
                        <span>Key Highlights</span>
                      </span>
                      <ul className="space-y-1 text-xs text-ink-secondary leading-snug">
                        {descriptionTakeaways.map((point, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span aria-hidden="true" className="text-primary font-bold mt-0.5">
                              •
                            </span>
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div
                    className={`space-y-2.5 ${
                      !descriptionExpanded && isLongDesc ? 'line-clamp-5' : ''
                    }`}
                  >
                    {descriptionParagraphs.map((para, idx) => (
                      <p
                        key={idx}
                        className="text-[13px] sm:text-sm text-ink-secondary leading-relaxed hyphens-auto"
                      >
                        {para}
                      </p>
                    ))}
                  </div>
                </button>

                {isLongDesc && (
                  <button
                    type="button"
                    onClick={() => setDescriptionExpanded((prev) => !prev)}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {descriptionExpanded ? 'Show less' : 'Read more'}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                data-editorial-field="description"
                onClick={() => setActiveEditorialField('description')}
                className="w-full rounded-xl bg-surface-subtle/50 hover:bg-surface-subtle border border-dashed border-edge px-3.5 py-2.5 text-left text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                Add a short story blurb or description…
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );

  // Unified Quotes, Notes & Voice Notes section
  const quotesAndNotesSection = (
    <section
      aria-label="Quotes, notes, and voice recordings"
      className={
        useSectionCards
          ? 'flex flex-col text-xs'
          : 'pt-5 border-t border-edge-subtle space-y-2.5 text-xs'
      }
    >
      <div
        className={
          useSectionCards
            ? totalNotesAndVoiceCount > 0
              ? 'lr-card relative z-0 rounded-t-2xl rounded-b-none bg-surface-subtle/90 border border-edge/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2'
              : 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 px-4 py-3 space-y-2'
            : 'flex flex-wrap items-center justify-between gap-2'
        }
      >
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2.5 shrink-0">
            <Icon name="quote" className="w-4 h-4 text-ink-secondary" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
              Quotes &amp; Notes
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface-elevated border border-edge-subtle text-[10px] font-semibold font-mono-tabular text-ink-secondary leading-none">
              {totalNotesAndVoiceCount}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-action="open-add-quote-note"
              onClick={() => setQuoteSheetState({ isOpen: true, note: null })}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-primary inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name="stickyNote" className="w-3.5 h-3.5" />
              <span>Note</span>
            </button>
            <button
              type="button"
              data-action="open-voice-note-sheet"
              onClick={() => setIsVoiceNoteSheetOpen(true)}
              aria-label="Record voice note"
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name="mic" className="w-3.5 h-3.5" />
              <span>Voice</span>
            </button>
          </div>
        </div>

        {useSectionCards && totalNotesAndVoiceCount === 0 && (
          <button
            type="button"
            onClick={() => setQuoteSheetState({ isOpen: true, note: null })}
            className="w-full text-left py-0.5 font-serif-italic italic text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer truncate"
          >
            Save a quote, photo, or voice note…
          </button>
        )}
      </div>

      {/* Written Quotes & Notes */}
      {displayedNotes.length > 0 && (
        <div
          className={
            useSectionCards
              ? '-mt-px -space-y-px'
              : 'divide-y divide-edge-subtle'
          }
        >
          {displayedNotes.map((entry, idx) => {
            const authorProf = state.profiles.find((p) => p.id === entry.authorProfileId);
            const forProf = state.profiles.find((p) => p.id === entry.forProfileId);
            const authorName = authorProf?.name || 'Household';
            const formattedDate = entry.createdAt ? formatShortShelfDate(entry.createdAt) : '';
            const isLastEntry =
              recordingsList.length === 0 && idx === displayedNotes.length - 1;

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setQuoteSheetState({ isOpen: true, note: entry })}
                aria-label={`Edit note by ${authorName}`}
                className={
                  useSectionCards
                    ? `lr-card relative z-0 hover:z-10 w-full ${
                        isLastEntry ? 'rounded-t-none rounded-b-2xl' : 'rounded-none'
                      } bg-surface-subtle/90 hover:bg-surface-elevated/60 border border-edge/90 px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer`
                    : 'w-full -mx-2 px-2 py-3 rounded-lg flex items-center gap-3 text-left hover:bg-surface-subtle/60 transition-colors cursor-pointer'
                }
              >
                <OwnerAvatar
                  profile={authorProf}
                  label={authorName}
                  initial={authorProf ? undefined : 'H'}
                  neutral={!authorProf}
                  size="xl"
                  className="text-[11px]"
                />
                <span className="flex-1 min-w-0">
                  <span className="block font-serif-italic italic text-sm text-ink leading-snug break-words">
                    {entry.text ? `“${entry.text}”` : 'Photo memory'}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted truncate">
                    By {authorName}
                    {forProf ? ` · For ${forProf.name}` : ''}
                    {formattedDate ? ` · ${formattedDate}` : ''}
                  </span>
                </span>
                {entry.imageDataUrl && (
                  <img
                    src={entry.imageDataUrl}
                    alt=""
                    className="w-11 h-11 rounded-lg object-cover border border-edge shrink-0"
                  />
                )}
                <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
              </button>
            );
          })}
        </div>
      )}

      {/* Voice Notes & Read-Alouds directly below in the same flush stack */}
      {recordingsList.length > 0 && (
        <div className={useSectionCards ? '-mt-px -space-y-px' : 'space-y-2'}>
          {recordingsList.map((rec, idx) => {
            const recAuthor = state.profiles.find((p) => p.id === rec.authorProfileId) || null;
            const recFor = state.profiles.find((p) => p.id === rec.forProfileId) || null;
            const isLastEntry = idx === recordingsList.length - 1;
            return (
              <VoiceWaveformPlayer
                key={rec.id}
                recording={rec}
                srcUrl={audioObjectUrls[rec.id]}
                authorProfile={recAuthor}
                forProfile={recFor}
                onSelect={() => setEditingRecording(rec)}
                cardClassName={
                  useSectionCards
                    ? `lr-card relative z-0 hover:z-10 ${
                        isLastEntry ? 'rounded-t-none rounded-b-2xl' : 'rounded-none'
                      } bg-surface-subtle/90 border border-edge/90`
                    : undefined
                }
              />
            );
          })}
        </div>
      )}

      {!useSectionCards && totalNotesAndVoiceCount === 0 && (
        <button
          type="button"
          onClick={() => setQuoteSheetState({ isOpen: true, note: null })}
          className="w-full text-left py-1 font-serif-italic italic text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer truncate"
        >
          Save a quote, photo, or voice note…
        </button>
      )}
    </section>
  );

  // Structured Genres & Topics Card + Provenance Badges + Rule Debugger + Subjects + Enrichment Controls
  const structuredTags: BookTag[] = Array.isArray(book.tags) ? book.tags : [];
  const catalogSubjects = getBookSubjects(book);
  const inspectedTag = inspectedTagSlug
    ? structuredTags.find((t) => t.slug === inspectedTagSlug) || null
    : null;

  const genresAndTopicsSection = (
    <section
      aria-label="Genres, topics, and catalog subjects"
      className={
        useSectionCards
          ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 p-4 space-y-3 text-xs text-ink-secondary'
          : 'pt-5 border-t border-edge-subtle space-y-3 text-xs text-ink-secondary'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2.5 shrink-0">
          <Icon name="tag" className="w-4 h-4 text-ink-secondary" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
            Genres &amp; Topics
          </span>
          <span className="px-2 py-0.5 rounded-full bg-surface-elevated border border-edge-subtle text-[10px] font-semibold font-mono-tabular text-ink-secondary leading-none">
            {structuredTags.length}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {!isNonLibraryInspection && (
            <>
              <button
                type="button"
                data-action="recompute-book-rules-offline"
                disabled={isRecomputingRules}
                onClick={() => void handleRecomputeRulesOffline()}
                title="Recompute deterministic & rule tags offline from archived payloads without calling external APIs"
                className="min-h-[30px] px-2 py-1 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
              >
                <Icon name="refresh" className={`w-3 h-3 ${isRecomputingRules ? 'animate-spin' : ''}`} />
                <span>{isRecomputingRules ? 'Recomputing…' : 'Recompute Rules'}</span>
              </button>
              <button
                type="button"
                data-action="enrich-wikimedia"
                disabled={isEnrichingWikimedia}
                onClick={() => void handleEnrichWikimedia()}
                title="Fetch structured series, genres, QID, and extract from Wikidata & Wikipedia"
                className="min-h-[30px] px-2 py-1 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-55"
              >
                <Icon name="globe" className="w-3 h-3" />
                <span>{isEnrichingWikimedia ? 'Fetching…' : 'Wikimedia'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            data-action="open-genres-sheet"
            onClick={() => setIsGenresSheetOpen(true)}
            aria-label="Manage genres, AI tag assistant, and quick rules"
            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-primary inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Icon name="sliders" className="w-3.5 h-3.5" />
            <span>Manage</span>
          </button>
        </div>
      </div>

      {structuredTags.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {structuredTags.map((tag) => {
              const source = resolveBookTagSource(book, tag.slug);
              const meta = TAG_SOURCE_META[source] || TAG_SOURCE_META.rule;
              const label = tag.label || humanizeTagSlug(tag.slug);
              const selected = inspectedTagSlug === tag.slug;
              return (
                <button
                  key={tag.slug}
                  type="button"
                  data-tag-source={source}
                  data-tag-slug={tag.slug}
                  aria-pressed={selected}
                  onClick={() =>
                    setInspectedTagSlug((prev) => (prev === tag.slug ? null : tag.slug))
                  }
                  title={tag.detail ? `${meta.badgeTitle}: ${tag.detail}` : meta.badgeTitle}
                  className={`min-h-[28px] px-2.5 py-0.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    selected
                      ? 'bg-primary/12 border-primary text-ink'
                      : 'bg-surface border-edge text-ink hover:border-primary/45'
                  }`}
                >
                  <Icon name={meta.icon} className="w-3 h-3 opacity-65 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {inspectedTag && (
            <div
              data-inspector-tag-debug="true"
              className="rounded-xl bg-surface border border-primary/30 px-3 py-2 text-[11px] space-y-0.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">
                  #{inspectedTag.slug} ({inspectedTag.source}
                  {inspectedTag.confidence ? ` · ${inspectedTag.confidence}` : ''})
                </span>
                <button
                  type="button"
                  onClick={() => setIsGenresSheetOpen(true)}
                  className="text-primary font-semibold hover:underline cursor-pointer"
                >
                  Edit tags
                </button>
              </div>
              <p className="font-mono text-ink-secondary break-words">
                {inspectedTag.detail || 'No extra match detail recorded.'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsGenresSheetOpen(true)}
          className="w-full text-left text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          No genres or topics yet. Tap Manage to add tags, browse genres, or run AI / Quick Rules.
        </button>
      )}

      {catalogSubjects.length > 0 && (
        <div
          data-catalog-subjects="true"
          className="pt-2.5 border-t border-edge-subtle space-y-1.5"
        >
          <span className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            <span>Catalog Subjects</span>
            <span className="px-1.5 py-0.5 rounded-full bg-surface-elevated border border-edge-subtle text-[10px] font-semibold font-mono-tabular text-ink-muted leading-none">
              {catalogSubjects.length}
            </span>
          </span>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {catalogSubjects.join(' · ')}
          </p>
        </div>
      )}

      {(book.openLibraryWorkKey || book.wikidataQid) && (
        <div className="pt-2 border-t border-edge-subtle flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-ink-muted">
          {book.openLibraryWorkKey && <span>OL Work: {book.openLibraryWorkKey}</span>}
          {book.wikidataQid && <span>Wikidata: {book.wikidataQid}</span>}
        </div>
      )}
    </section>
  );

  // In the Same Series & Similar Books (Aligned carousel + progress dots on mobile, full-width grid on large screens)
  const renderRelatedBooksSection = (bleedClass: string) =>
    seriesAndSimilar.seriesBooks.length > 0 || seriesAndSimilar.similarBooks.length > 0 ? (
      <section
        aria-label="In the same series and similar books"
        data-related-books="true"
        className={
          useSectionCards
            ? 'pt-1 space-y-5 text-xs'
            : 'pt-5 border-t border-edge-subtle space-y-6 text-xs'
        }
      >
        {seriesAndSimilar.seriesBooks.length > 0 && (
          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-2.5 min-w-0 max-w-full">
              <Icon name="layers" className="w-4 h-4 text-ink-secondary shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary truncate">
                In the Same Series · {seriesAndSimilar.seriesName}
              </span>
            </span>
            <RelatedBooksShelf
              items={seriesAndSimilar.seriesBooks.slice(0, 12).map((sibling) => ({
                key: sibling.id,
                book: sibling,
                titleText: `${sibling.series?.number != null ? `#${sibling.series.number} · ` : ''}${sibling.title}`,
                subtitleText: sibling.authors.join(', '),
                isNotInterested: isBookDiscardedForProfile(sibling, discardProfileId),
              }))}
              bleedClass={bleedClass}
              useCards={false}
              aspectRatio={state.settings?.coverAspectRatio || 'portrait'}
              onSelectBook={setInspectedBookId}
            />
          </div>
        )}

        {seriesAndSimilar.similarBooks.length > 0 && (
          <div
            className={`space-y-2.5 ${
              seriesAndSimilar.seriesBooks.length > 0
                ? useSectionCards
                  ? 'pt-1'
                  : 'pt-5 border-t border-edge-subtle'
                : ''
            }`}
          >
            <span className="inline-flex items-center gap-2.5 shrink-0">
              <Icon name="sparkles" className="w-4 h-4 text-ink-secondary shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                Similar Books
              </span>
            </span>
            <RelatedBooksShelf
              items={seriesAndSimilar.similarBooks.slice(0, 8).map((item) => ({
                key: item.book.id,
                book: item.book,
                titleText: item.book.title,
                subtitleText: item.matchReasons[0] || item.book.authors[0] || 'Related book',
                isNotInterested: isBookDiscardedForProfile(item.book, discardProfileId),
              }))}
              bleedClass={bleedClass}
              useCards={false}
              aspectRatio={state.settings?.coverAspectRatio || 'portrait'}
              onSelectBook={setInspectedBookId}
            />
          </div>
        )}
      </section>
    ) : null;

  // Archived Raw Payloads Inspector (loaded from IndexedDB `book_payloads` store)
  const archivedPayloadSummaryParts: string[] = [];
  if (payloadArchive?.googleBooks) archivedPayloadSummaryParts.push('Google Books');
  if (payloadArchive?.openLibrary) archivedPayloadSummaryParts.push('Open Library');
  if (payloadArchive?.wikipedia) archivedPayloadSummaryParts.push('Wikipedia');
  if (payloadArchive?.wikidata) archivedPayloadSummaryParts.push('Wikidata');
  if (payloadArchive?.gemini?.latestPromptVersion) {
    archivedPayloadSummaryParts.push(`Gemini (${payloadArchive.gemini.latestPromptVersion})`);
  }

  const rawPayloadsSection = hasRawPayloads ? (
    <details data-payload-archive="true" className="pt-0.5">
      <summary className="cursor-pointer font-semibold text-primary dark:text-accent">
        View Archived Payloads ({archivedPayloadSummaryParts.join(' · ')})
      </summary>
      <pre className="mt-2 p-3 rounded-lg bg-code text-code-ink border border-code-edge font-mono-tabular text-[11px] overflow-x-auto max-h-60">
        {JSON.stringify(payloadArchive, null, 2)}
      </pre>
    </details>
  ) : null;

  const cardTintSwatchesBar = (
    <div
      data-cover-tint-swatches="true"
      className="flex flex-wrap items-center justify-between gap-2.5 pt-2 text-[11px]"
    >
      {!isNonLibraryInspection && dynamicCoverTint ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-ink-muted font-medium">
            <span
              className="w-2.5 h-2.5 rounded-full border border-edge/80 shrink-0"
              style={{ backgroundColor: tintHex }}
              aria-hidden="true"
            />
            <span>
              Tint ({book.dominantColorSource === 'manual' ? 'Custom' : dynamicCoverTintMode})
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(coverPalette.swatches.length > 0 ? coverPalette.swatches : [tintHex]).map((hex) => {
              const active = tintHex.toUpperCase() === hex.toUpperCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    store.setBookDominantColor(book.id, hex, {
                      manual: true,
                      swatches: coverPalette.swatches,
                      mode: dynamicCoverTintMode,
                    })
                  }
                  aria-label={`Use cover tint ${hex}`}
                  aria-pressed={active}
                  title={`Use cover tint ${hex}`}
                  style={{ backgroundColor: hex }}
                  className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                    active
                      ? 'ring-2 ring-offset-2 ring-primary ring-offset-[var(--surface)] scale-110'
                      : 'ring-1 ring-hairline hover:scale-110'
                  }`}
                />
              );
            })}
            <label
              title="Pick a custom tint color"
              aria-label="Pick a custom tint color"
              className="relative w-5 h-5 rounded-full ring-1 ring-hairline hover:scale-110 transition-transform cursor-pointer flex items-center justify-center overflow-hidden bg-[conic-gradient(from_0deg,#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#8b5cf6,#ec4899,#ef4444)]"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-surface ring-1 ring-hairline pointer-events-none" />
              <input
                type="color"
                data-action="pick-custom-cover-tint"
                value={tintHex}
                onChange={(e) => {
                  const chosen = normalizeHexColor(e.target.value);
                  if (!chosen) return;
                  store.setBookDominantColor(book.id, chosen, {
                    manual: true,
                    swatches: coverPalette.swatches,
                    mode: dynamicCoverTintMode,
                  });
                }}
                aria-label="Custom tint color picker"
                className="sr-only"
              />
            </label>
            {book.dominantColorSource === 'manual' && (coverPalette.primary || book.coverUrl) && (
              <button
                type="button"
                onClick={() => {
                  const nextAuto = coverPalette.primary || '';
                  store.setBookDominantColor(book.id, nextAuto || null, {
                    manual: false,
                    swatches: coverPalette.swatches,
                    mode: dynamicCoverTintMode,
                  });
                }}
                className="ml-0.5 px-2 py-0.5 rounded-md bg-surface-subtle hover:bg-surface-elevated border border-edge text-[10px] font-semibold text-ink-secondary hover:text-ink cursor-pointer"
              >
                Auto
              </button>
            )}
          </div>
        </div>
      ) : (
        <span />
      )}

      {detailStyle === 'editorial' && (
        <div
          role="group"
          aria-label="Section layout style"
          className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-edge-subtle shrink-0"
        >
          {(['flat', 'cards'] as const).map((mode) => {
            const active = (useSectionCards ? 'cards' : 'flat') === mode;
            return (
              <button
                key={mode}
                type="button"
                data-action={`set-detail-sections-${mode}`}
                aria-pressed={active}
                onClick={() => store.updateSettings({ bookDetailSectionStyle: mode })}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {mode === 'flat' ? 'Flat' : 'Cards'}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // Shared slide-up editor overlays mounted across both Editorial & Compact modes
  const sharedOverlaySheets = (
    <>
      <EditorialFieldSheet
        field={activeEditorialField}
        book={book}
        existingPublishers={existingPublishers}
        onClose={() => setActiveEditorialField(null)}
        onPatchBook={async (patch) => {
          if (isCatalogPreview && matchedCatalogRecord) {
            if (patch.collectionStatus === 'owned' || patch.collectionStatus === 'wishlist') {
              await handleAddCatalogBook(patch.collectionStatus);
              return;
            }
            await store.recordCatalogOverride(matchedCatalogRecord, patch);
            return;
          }
          await store.updateBook(book.id, patch);
        }}
        onAddTag={async (tag) => {
          await handleAddTagValue(tag);
        }}
        onRemoveTag={async (tag) => {
          await handleRemoveTag(tag);
        }}
      />

      <BookGenresSheet
        isOpen={isGenresSheetOpen}
        book={book}
        quickRulesFeedback={quickRulesFeedback}
        onClose={() => setIsGenresSheetOpen(false)}
        onAddTag={handleAddTagValue}
        onRemoveTag={handleRemoveTag}
        onOpenAiAssistant={() => setAiTagModal({ isOpen: true, bookId: book.id })}
        onRunQuickRules={handleEnrichRules}
      />

      <BookGiftSheet
        isOpen={isGiftSheetOpen}
        bookTitle={book.title}
        authorsText={book.authors.join(', ')}
        isbn={isbnVal || undefined}
        stores={giftStoreOptions}
        onClose={() => setIsGiftSheetOpen(false)}
        onConfigureStores={() => {
          navigate('settings', { section: 'catalog' });
        }}
        onNotify={(msg, tone) => store.notify(msg, tone)}
      />

      <BookQuotesSheet
        isOpen={quoteSheetState.isOpen}
        editingNote={quoteSheetState.note}
        profiles={state.profiles}
        defaultAuthorId={effectiveReader?.id || state.profiles[0]?.id || ''}
        onClose={() => setQuoteSheetState({ isOpen: false, note: null })}
        onSave={handleSaveQuoteSheet}
        onDelete={handleDeleteNoteItem}
      />

      <BookVoiceNoteSheet
        isOpen={isVoiceNoteSheetOpen}
        profiles={state.profiles}
        defaultAuthorId={effectiveReader?.id || state.profiles[0]?.id || ''}
        onClose={() => setIsVoiceNoteSheetOpen(false)}
        onSaveRecording={handleSaveVoiceNote}
      />

      <BookVoiceRecordingEditSheet
        recording={editingRecording}
        srcUrl={editingRecording ? audioObjectUrls[editingRecording.id] : undefined}
        profiles={state.profiles}
        onClose={() => setEditingRecording(null)}
        onSave={async (recId, patch) => {
          await store.updateBookRecording(book.id, recId, patch);
        }}
        onDelete={async (recId) => {
          await store.deleteBookRecording(book.id, recId);
        }}
      />

      <BookOwnersSheet
        isOpen={isOwnersSheetOpen}
        bookTitle={book.title}
        options={ownerToggleChips}
        selectedOwners={currentOwners}
        onToggleOwner={handleToggleOwner}
        onAddCustomOwner={handleAddCustomOwnerByName}
        onClose={() => setIsOwnersSheetOpen(false)}
      />

      <BookCoverStudioSheet
        isOpen={isCoverPickerOpen}
        book={book}
        coverAspectRatio={state.settings?.coverAspectRatio || 'square'}
        enabledMetadataProviders={state.settings?.enabledMetadataProviders}
        catalogService={catalogService}
        onSelectCover={handleSelectCover}
        onClearCover={handleClearCover}
        onClose={() => setIsCoverPickerOpen(false)}
        onNotify={(msg, tone) => store.notify(msg, tone)}
      />

      <BookRotationsSheet
        isOpen={isRotationsSheetOpen}
        book={book}
        rotations={state.rotations}
        profiles={state.profiles}
        onToggleRotation={async (rotationId) => {
          await store.toggleBookInRotation(rotationId, book.id);
        }}
        onClose={() => setIsRotationsSheetOpen(false)}
      />
    </>
  );

  // =========================================================================
  // EDITORIAL BOOK DETAIL VIEW (Option B — Matching Midnight Library Reference)
  // =========================================================================
  if (detailStyle === 'editorial') {
    const isReadByReader = isReadInActive || usageSummary.isReadByActiveProfile;
    const isCurrentlyReading = Boolean(
      effectiveReader &&
        Array.isArray(effectiveReader.currentlyReadingBookIds) &&
        effectiveReader.currentlyReadingBookIds.includes(book.id)
    );
    const readingStatus: BookReadingStatus = optimisticReadingStatus ?? computedReadingStatus;

    return (
      <ModalShell
        layer="nested"
        scrim="dense"
        align="sheet-fullscreen"
        isClosing={isClosing}
        ref={backdropRef}
        data-backdrop-action="close-inspect-book"
        onClick={requestClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-book-title"
          data-book-detail-style="editorial"
          data-book-sections={useSectionCards ? 'cards' : 'flat'}
          data-hero-cover-mode={useLargeDetailCover ? 'large' : 'standard'}
          style={dialogTintStyle}
          data-cover-tint={dynamicCoverTint ? tintHex : undefined}
          data-cover-tint-style={dynamicCoverTint ? dynamicCoverTintStyle : undefined}
          data-cover-tint-behavior={dynamicCoverTint ? dynamicCoverTintBehavior : undefined}
          data-book-accent={coverAccentTokens ? 'cover' : undefined}
          onClick={(e) => e.stopPropagation()}
          className={`lr-book-accent-scope relative animate-sheet-up w-full max-w-lg sm:max-w-xl lg:max-w-4xl xl:max-w-5xl h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[90vh] lg:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl ${
            dynamicCoverTint && dynamicCoverTintBehavior !== 'header' ? 'lr-tinted-card ' : ''
          }bg-surface border-0 sm:border border-edge shadow-2xl overflow-hidden`}
        >
          {dynamicCoverTint && dynamicCoverTintBehavior === 'fixed' && (
            <div
              aria-hidden="true"
              data-cover-tint-layer="fixed"
              className={`pointer-events-none absolute inset-0 lg:right-auto lg:w-[350px] xl:w-[385px] z-0 ${tintLayerClass}`}
            />
          )}

          {/* Always-Pinned Floating Pills (anchored to dialog frame so they never scroll away) */}
          <div className="absolute top-0 inset-x-0 z-30 px-4 sm:px-5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] sm:pt-3.5 pb-1 flex flex-col gap-1 pointer-events-none">
            <div
              className="pointer-events-auto w-10 h-1 rounded-full bg-ink/25 mx-auto sm:hidden shrink-0"
              aria-hidden="true"
            />
            {(() => {
              const hasTraceOverflow = previousBooksInfo.length > 1;
              const leftSlotClass =
                !isNestedBook
                  ? 'w-11 shrink-0 flex items-center justify-start lg:w-auto'
                  : 'shrink-0 flex items-center justify-start';
              const rightSlotClass =
                isNestedBook && !hasTraceOverflow
                  ? 'w-[80px] shrink-0 flex items-center justify-end lg:w-auto'
                  : 'w-11 shrink-0 flex items-center justify-end lg:w-auto';
              return (
                <div className="flex items-center justify-between gap-2">
                  <div className={leftSlotClass}>
                    {renderBookTrace('editorial')}
                  </div>

                  {/* Matching floating Cover + Title pill revealed on scroll (mobile/tablet) */}
                  <div className="flex-1 min-w-0 flex items-center justify-center lg:hidden">
                    <button
                      type="button"
                      data-sticky-book-pill="true"
                      aria-hidden={!showStickyTitle}
                      tabIndex={showStickyTitle ? 0 : -1}
                      onClick={() => editorialScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                      aria-label={`Scroll back to top of ${book.title}`}
                      className={`h-11 min-w-0 max-w-[min(230px,100%)] pl-1.5 pr-3.5 rounded-full bg-surface-subtle/95 hover:bg-surface-elevated backdrop-blur-sm border border-edge shadow-float flex items-center gap-2 transition-all duration-200 active:scale-[1.06] cursor-pointer lg:hidden ${
                        showStickyTitle
                          ? 'pointer-events-auto opacity-100 translate-y-0 scale-100'
                          : 'pointer-events-none opacity-0 -translate-y-1 scale-95'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-full overflow-hidden shrink-0 ring-1 ring-hairline bg-surface-subtle">
                        <BookCover
                          book={book}
                          alt=""
                          size="fill"
                          flush
                          noShadow
                          hideFallbackText
                          fallbackIcon="bookOpen"
                          fallbackIconClassName="w-3.5 h-3.5 text-ink-muted"
                        />
                      </span>
                      <span className="font-display text-xs font-semibold text-ink truncate">
                        {book.title}
                      </span>
                    </button>
                  </div>

                  <div className={rightSlotClass}>
                    <ModalCloseButton
                      variant="floating"
                      data-action="close-all-inspect-book"
                      onClick={requestClose}
                      aria-label="Close book details"
                      title="Close book details (Esc)"
                    />
                  </div>
                </div>
              );
            })()}
          </div>

          <div
            ref={editorialScrollRef}
            onScroll={handleEditorialScroll}
            className="relative z-10 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden no-scrollbar flex flex-col"
          >
            <div
              key={book.id}
              ref={editorialContentRef}
              className={`relative min-h-full lg:h-full lg:flex-1 lg:min-h-0 flex flex-col ${bookNavAnimClass}`}
            >
              {dynamicCoverTint && dynamicCoverTintBehavior === 'scroll' && (
                <div
                  aria-hidden="true"
                  data-cover-tint-layer="scroll"
                  className={`pointer-events-none absolute top-0 inset-x-0 lg:right-auto lg:w-[350px] xl:w-[385px] h-[640px] z-0 [mask-image:linear-gradient(180deg,#000_62%,transparent_100%)] ${tintLayerClass}`}
                />
              )}
              {dynamicCoverTint && dynamicCoverTintBehavior === 'header' && (
                <div
                  aria-hidden="true"
                  data-cover-tint-layer="header"
                  className={`pointer-events-none absolute top-0 inset-x-0 lg:right-auto lg:w-[350px] xl:w-[385px] z-0 lr-tint-layer-header ${tintLayerClass}`}
                />
              )}

              {/* Responsive Shell: Single-Column Scroll on Mobile/Tablet -> Two-Column Split Studio on Desktop (lg+) */}
              <div className="relative z-10 lg:flex-1 lg:min-h-0 lg:grid lg:grid-cols-[350px_minmax(0,1fr)] xl:grid-cols-[385px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
                {/* Left Column (Desktop: Pinned/Scrollable Identity & Primary Actions; Mobile: Flush Hero Top) */}
                <div className="relative z-10 px-4 sm:px-5 pt-[calc(60px+env(safe-area-inset-top,0px))] sm:pt-[60px] pb-4 lg:pt-14 lg:px-7 lg:pb-7 lg:overflow-y-auto no-scrollbar lg:border-r lg:border-edge-subtle/75">
              {/* Centered Tracked Uppercase Collection Status Divider */}
              <div className="mt-1 flex flex-col items-center">
                {isCatalogPreview ? (
                  <span className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
                    <span className="w-4 h-px bg-primary/50" aria-hidden="true" />
                    <span>Bunko Catalog</span>
                    <span className="w-4 h-px bg-primary/50" aria-hidden="true" />
                  </span>
                ) : (
                  <button
                    type="button"
                    data-editorial-field="collectionStatus"
                    onClick={() => setActiveEditorialField('collectionStatus')}
                    aria-label={`Collection status: ${formatCollectionStatus(currentStatus)}. Tap to change`}
                    className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.2em] text-primary hover:bg-surface-subtle/60 transition-colors cursor-pointer"
                  >
                    <span className="w-4 h-px bg-primary/50" aria-hidden="true" />
                    <span>{formatCollectionStatus(currentStatus)}</span>
                    <Icon name="chevronDown" className="w-3 h-3" />
                    <span className="w-4 h-px bg-primary/50" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Centered Floating Cover with Subtle Physical Depth, Pencil Cue & Scroll-Shrink */}
              <div className="mt-2.5 flex justify-center">
                <button
                  type="button"
                  data-action="toggle-cover-picker"
                  aria-expanded={isCoverPickerOpen}
                  aria-label={`Change cover for ${book.title}`}
                  onClick={() => setIsCoverPickerOpen(true)}
                  className={`group relative rounded-xl shadow-cover-hero ring-1 ring-hairline transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer ${
                    useLargeDetailCover ? 'lr-hero-cover-motion' : ''
                  }`}
                >
                  <BookCover
                    book={book}
                    size={useLargeDetailCover ? 'xl' : 'lg'}
                    aspectRatio={state.settings?.coverAspectRatio || 'square'}
                    priority
                  />
                  <span
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-canvas/95 border border-edge/70 text-ink flex items-center justify-center shadow-sm opacity-90 group-hover:opacity-100 transition-opacity"
                    aria-hidden="true"
                  >
                    <Icon name="edit" className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>

              {/* Centered Individually Editable Title + Author + Contributors + Tightly Grouped Active Reader Rating */}
              <div className="mt-3.5 text-center px-2 flex flex-col items-center">
                <button
                  type="button"
                  data-editorial-field="title"
                  onClick={() => setActiveEditorialField('title')}
                  title="Tap to edit title"
                  className="group inline-flex items-baseline justify-center gap-1.5 rounded-lg px-2 py-0.5 hover:bg-surface-subtle/60 transition-colors cursor-pointer max-w-full"
                >
                  <h2
                    id="inspect-book-title"
                    className="font-display text-2xl sm:text-[26px] font-bold text-ink leading-tight text-balance"
                  >
                    {book.title}
                  </h2>
                </button>
                {renderAuthorsLine('editorial')}
                {renderNonAuthorCreditsLine('editorial')}
                {!isNonLibraryInspection && (
                  <div
                    data-editorial-active-rating="true"
                    className="mt-2 inline-flex items-center justify-center gap-2"
                  >
                    {effectiveReader && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                        <OwnerAvatar profile={effectiveReader} size="xs" />
                        <span>{effectiveReader.name}</span>
                      </span>
                    )}
                    <StarRating
                      rating={readerRating}
                      onChange={(r) => handleRatingChange(r, effectiveReader?.id)}
                      size="sm"
                      compact
                      dataInspectorCoverStars
                    />
                  </div>
                )}
              </div>

              {/* Clean Actions Control (Catalog Preview vs Household) */}
              <div className="mt-2.5 flex flex-col items-center gap-2">
                {isDiscoveryOrCatalog ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      data-action="add-catalog-to-owned"
                      onClick={handleAddToLibrary}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <Icon name="plus" className="w-3.5 h-3.5" />
                      <span>Add to Library</span>
                    </button>
                    <button
                      type="button"
                      data-action="add-catalog-to-wishlist"
                      onClick={handleAddToWishlist}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon name="wishlist" className="w-3.5 h-3.5 text-accent" />
                      <span>Wishlist</span>
                    </button>
                    <button
                      type="button"
                      data-action="open-gift-sheet"
                      onClick={() => setIsGiftSheetOpen(true)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon name="gift" className="w-3.5 h-3.5 text-primary" />
                      <span>Gift / Buy</span>
                    </button>
                    <button
                      type="button"
                      data-action="ask-librarian-book"
                      onClick={handleAskLibrarian}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon name="sparkles" className="w-3.5 h-3.5 text-primary" />
                      <span>Ask Librarian</span>
                    </button>
                    <button
                      type="button"
                      data-action="discard-suggested-book"
                      onClick={handleDiscardBook}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-danger/10 border border-edge text-xs font-semibold text-ink-secondary hover:text-danger inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon name="eyeOff" className="w-3.5 h-3.5" />
                      <span>Not interested</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <SlidingSegmented
                      activeKey={readingStatus}
                      thumbRadiusClass="rounded-full"
                      thumbClassName="bg-primary shadow-xs"
                      role="group"
                      aria-label="Reading status"
                      className="inline-flex items-center p-1 rounded-full bg-surface-subtle/90 border border-edge/85 shadow-2xs"
                    >
                      {(
                        [
                          { id: 'to-read', label: 'To Read', icon: 'bookmark' },
                          { id: 'reading', label: 'Reading', icon: 'bookOpen' },
                          { id: 'read', label: 'Read', icon: 'check' },
                        ] as Array<{ id: BookReadingStatus; label: string; icon: string }>
                      ).map((opt) => {
                        const active = readingStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            data-reading-status-option={opt.id}
                            onClick={() => {
                              setOptimisticReadingStatus(opt.id);
                              pendingStatusRef.current = {
                                readerId: effectiveReader?.id,
                                bookId: book.id,
                                status: opt.id,
                              };
                              if (statusDispatchTimerRef.current !== null) {
                                window.clearTimeout(statusDispatchTimerRef.current);
                              }
                              statusDispatchTimerRef.current = window.setTimeout(() => {
                                statusDispatchTimerRef.current = null;
                                const pending = pendingStatusRef.current;
                                if (!pending) return;
                                pendingStatusRef.current = null;
                                void store.setProfileBookReadingStatus(
                                  pending.readerId,
                                  pending.bookId,
                                  pending.status
                                );
                              }, 260);
                            }}
                            className={`relative z-10 min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              active
                                ? 'text-primary-fg transition-none'
                                : 'text-ink-secondary hover:text-ink transition-colors duration-100'
                            }`}
                          >
                            <Icon name={opt.icon} className="w-3.5 h-3.5 shrink-0" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </SlidingSegmented>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        data-action="toggle-book-loved"
                        onClick={handleToggleLoved}
                        aria-pressed={isLovedDisplay ? 'true' : 'false'}
                        aria-label={isLovedDisplay ? 'Remove Loved mark' : 'Mark as Loved'}
                        className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-colors active:scale-95 cursor-pointer ${
                          isLovedDisplay
                            ? 'bg-loved border-loved text-loved-fg'
                            : 'bg-surface-subtle/90 hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                        }`}
                      >
                        <Icon name={isLovedDisplay ? 'heartFilled' : 'heart'} className="w-3.5 h-3.5" />
                        <span>{isLovedDisplay ? 'Loved' : 'Love'}</span>
                      </button>

                      {activeRot && (inActiveShelf || rotatable) && (
                        inActiveShelf ? (
                          <>
                            <span className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle/80 border border-edge/80 text-[11px] font-medium text-ink-secondary inline-flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
                              <span>On Active Shelf</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => store.toggleRotationBookPicked(activeRot.id, book.id)}
                              className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isPickedInActive
                                  ? 'bg-primary/15 border border-primary/50 text-primary'
                                  : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink'
                              }`}
                            >
                              <Icon name={isPickedInActive ? 'bookmarkFilled' : 'bookmark'} className="w-3 h-3" />
                              <span>{isPickedInActive ? 'Picked' : 'Mark Picked'}</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await store.addBooksToRotationManual(activeRot.id, [book.id]);
                              store.notify(`Added "${book.title}" to active shelf!`, 'success');
                            }}
                            className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-primary inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Icon name="plus" className="w-3 h-3" />
                            <span>Add to Active Shelf</span>
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        data-action="open-gift-sheet"
                        onClick={() => setIsGiftSheetOpen(true)}
                        className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle/90 hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Icon name="gift" className="w-3.5 h-3.5 text-primary" />
                        <span>Gift / Buy</span>
                      </button>

                      <button
                        type="button"
                        data-action="ask-librarian-book"
                        onClick={handleAskLibrarian}
                        className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle/90 hover:bg-surface-elevated border border-edge text-[11px] font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Icon name="sparkles" className="w-3.5 h-3.5 text-primary" />
                        <span>Ask Librarian</span>
                      </button>

                      {isDiscardedForProfile ? (
                        <button
                          type="button"
                          data-action="restore-discarded-book"
                          onClick={handleRestoreDiscardedBook}
                          className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle/90 hover:bg-surface-elevated border border-primary/40 text-[11px] font-semibold text-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Icon name="check" className="w-3.5 h-3.5" />
                          <span>Restore to Discovery</span>
                        </button>
                      ) : (
                        currentStatus === 'wishlist' && (
                          <button
                            type="button"
                            data-action="discard-suggested-book"
                            onClick={handleDiscardBook}
                            className="min-h-[32px] px-3 py-1 rounded-full bg-surface-subtle/90 hover:bg-danger/10 border border-edge text-[11px] font-semibold text-ink-secondary hover:text-danger inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Icon name="eyeOff" className="w-3.5 h-3.5" />
                            <span>Not interested</span>
                          </button>
                        )
                      )}
                    </div>
                  </>
                )}

                {(hintParts.length > 0 || displaySeriesName || pendingOverrides.length > 0) && (
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-ink-muted font-medium">
                    {displaySeriesName && (
                      <button
                        type="button"
                        data-editorial-field="series"
                        onClick={() => setActiveEditorialField('series')}
                        className="px-2.5 py-0.5 rounded-full bg-surface-subtle/90 hover:bg-surface-elevated border border-edge text-ink-secondary cursor-pointer"
                      >
                        Series: <strong className="text-ink">{displaySeriesName}</strong>
                      </button>
                    )}
                    {pendingOverrides.length > 0 && (
                      <span
                        data-pending-overrides-badge="true"
                        title={`Local metadata edits queued for review: ${pendingOverrides.map((o) => o.field_name).join(', ')}`}
                        className="px-2.5 py-0.5 rounded-full bg-accent/15 border border-accent/35 text-accent font-semibold inline-flex items-center gap-1"
                      >
                        <Icon name="edit" className="w-3 h-3" />
                        <span>
                          {pendingOverrides.length} local {pendingOverrides.length === 1 ? 'edit' : 'edits'} queued
                        </span>
                      </span>
                    )}
                    {hintParts.length > 0 && <span>{hintParts.join(' · ')}</span>}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column (Desktop: Independently Scrolling Metadata, Notes & Discovery; Mobile: Continues Flow) */}
            <div
              className={`relative z-10 lg:bg-surface px-4 sm:px-5 lg:px-7 lg:pt-14 pb-[max(1.75rem,calc(env(safe-area-inset-bottom,0px)+1rem))] lg:overflow-y-auto no-scrollbar ${
                useSectionCards ? 'space-y-4' : 'space-y-5'
              }`}
            >
              {/* Contextual Scan Verification Card ("Is this the right book?") */}
              {book.needsScanReview && (
                <section
                  aria-label="Verify scanned book"
                  className="rounded-2xl bg-surface-subtle border border-edge p-4 sm:p-5 space-y-3.5"
                >
                  <div>
                    <h3 className="font-display text-xl font-semibold text-ink">
                      Is this the right book?
                    </h3>
                    <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                      We matched this title to the catalog details below. Check that the cover and edition look right, or correct them anytime.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleVerifyScanMatch}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Icon name="check" className="w-4 h-4" />
                    <span>Yes, this is correct</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveEditorialField('title')}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="edit" className="w-3.5 h-3.5" />
                      <span>Edit title</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setIsSearchOpen(true);
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="qrcode" className="w-3.5 h-3.5" />
                      <span>Scan ISBN</span>
                    </button>
                  </div>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs font-medium text-ink-secondary hover:text-danger transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </section>
              )}

              {/* Metadata Strip (Flat Hairline vs Cards) */}
              <div
                ref={editorialMetaStripRef}
                className={
                  useSectionCards
                    ? 'grid grid-cols-3 gap-2'
                    : 'grid grid-cols-3 divide-x divide-edge-subtle border-y border-edge-subtle py-2.5'
                }
              >
                <button
                  type="button"
                  data-editorial-field="format"
                  onClick={() => setActiveEditorialField('format')}
                  className={
                    useSectionCards
                      ? 'lr-card rounded-xl bg-surface-subtle/90 hover:bg-surface-elevated border border-edge/85 px-3 py-2.5 text-center transition-all active:scale-[0.98] cursor-pointer min-w-0'
                      : 'px-2.5 sm:px-3.5 py-0.5 text-center hover:opacity-70 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer min-w-0'
                  }
                >
                  <span className="block text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    Format
                  </span>
                  <span
                    className={`mt-0.5 block font-display text-xs sm:text-sm font-semibold truncate ${
                      formatBookBinding(book.format) ? 'text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {formatBookBinding(book.format) || 'Set'}
                  </span>
                </button>

                <button
                  type="button"
                  data-editorial-field="ages"
                  onClick={() => setActiveEditorialField('ages')}
                  className={
                    useSectionCards
                      ? 'lr-card rounded-xl bg-surface-subtle/90 hover:bg-surface-elevated border border-edge/85 px-3 py-2.5 text-center transition-all active:scale-[0.98] cursor-pointer min-w-0'
                      : 'px-2.5 sm:px-3.5 py-0.5 text-center hover:opacity-70 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer min-w-0'
                  }
                >
                  <span className="block text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    Ages
                  </span>
                  <span
                    className={`mt-0.5 block font-display text-xs sm:text-sm font-semibold truncate ${
                      typeof book.ageMin === 'number'
                        ? 'text-ink font-mono-tabular'
                        : 'italic text-ink-muted'
                    }`}
                  >
                    {bookAgesEditorialLabel}
                  </span>
                </button>

                <button
                  type="button"
                  data-editorial-field="pageCount"
                  onClick={() => setActiveEditorialField('pageCount')}
                  className={
                    useSectionCards
                      ? 'lr-card rounded-xl bg-surface-subtle/90 hover:bg-surface-elevated border border-edge/85 px-3 py-2.5 text-center transition-all active:scale-[0.98] cursor-pointer min-w-0'
                      : 'px-2.5 sm:px-3.5 py-0.5 text-center hover:opacity-70 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer min-w-0'
                  }
                >
                  <span className="block text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    Pages
                  </span>
                  <span
                    className={`mt-0.5 block font-display text-xs sm:text-sm font-semibold truncate ${
                      book.pageCount
                        ? 'text-ink font-mono-tabular'
                        : 'italic text-ink-muted'
                    }`}
                  >
                    {book.pageCount ? `${book.pageCount} pp` : 'Set'}
                  </span>
                </button>
              </div>

              {/* Collapsible EDITION Section */}
              <section
                className={
                  useSectionCards
                    ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 overflow-hidden'
                    : 'space-y-1'
                }
              >
                {editorialEditionExpanded ? (
                  <button
                    type="button"
                    onClick={() => setEditorialEditionExpanded(false)}
                    aria-expanded="true"
                    className={
                      useSectionCards
                        ? 'w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-surface-elevated/40 transition-colors'
                        : 'w-full py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80 transition-opacity'
                    }
                  >
                    <span className="inline-flex items-center gap-2.5 shrink-0">
                      <Icon name="fileText" className="w-4 h-4 text-ink-secondary" />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                        Edition
                      </span>
                    </span>

                    <Icon
                      name="chevronDown"
                      className="w-4 h-4 text-ink-secondary shrink-0 transition-transform rotate-180"
                    />
                  </button>
                ) : (() => {
                  const stageLabel = formatReadingStage(book.readingStage);
                  const primaryText =
                    book.publisher ||
                    book.edition ||
                    (book.publishedYear ? String(book.publishedYear) : '') ||
                    (isbnVal ? `ISBN ${isbnVal}` : '') ||
                    stageLabel ||
                    '';
                  const secondaryParts = [
                    book.publishedYear && primaryText !== String(book.publishedYear)
                      ? String(book.publishedYear)
                      : '',
                    isbnVal && primaryText !== `ISBN ${isbnVal}` ? `ISBN ${isbnVal}` : '',
                    book.edition && primaryText !== book.edition ? book.edition : '',
                    stageLabel && primaryText !== stageLabel ? stageLabel : '',
                  ].filter(Boolean);

                  return (
                    <button
                      type="button"
                      onClick={() => setEditorialEditionExpanded(true)}
                      aria-expanded="false"
                      aria-label="Expand edition details"
                      className={
                        useSectionCards
                          ? 'w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-surface-elevated/40 transition-colors'
                          : 'w-full py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80 transition-opacity'
                      }
                    >
                      <span className="flex items-center gap-3 min-w-0 flex-1">
                        <Icon name="fileText" className="w-4 h-4 text-ink-secondary shrink-0" />
                        <span className="flex flex-col gap-1 min-w-0 flex-1">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary leading-tight">
                            Edition
                          </span>
                          {primaryText ? (
                            <>
                              <span className="font-display text-[15px] sm:text-base font-semibold text-ink leading-tight truncate">
                                {primaryText}
                              </span>
                              {secondaryParts.length > 0 && (
                                <span className="text-xs text-ink-muted font-mono-tabular leading-tight truncate">
                                  {secondaryParts.join(' · ')}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs italic text-ink-muted leading-tight">
                              Add publisher, year, ISBN, or reading stage
                            </span>
                          )}
                        </span>
                      </span>

                      <Icon
                        name="chevronDown"
                        className="w-4 h-4 text-ink-secondary shrink-0 transition-transform"
                      />
                    </button>
                  );
                })()}

                {editorialEditionExpanded && (
                  <div
                    className={
                      useSectionCards
                        ? 'px-4 pb-3.5 divide-y divide-edge-subtle lg:divide-y-0 lg:grid lg:grid-cols-2 lg:gap-x-6 text-xs'
                        : 'pb-1 divide-y divide-edge-subtle lg:divide-y-0 lg:grid lg:grid-cols-2 lg:gap-x-6 text-xs'
                    }
                  >
                    <button
                      type="button"
                      data-editorial-field="isbn"
                      onClick={() => setActiveEditorialField('isbn')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="qrcode" className="w-4 h-4" />
                        <span>ISBN</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span className={isbnVal ? 'font-mono-tabular text-ink' : 'italic text-ink-muted'}>
                          {isbnVal || 'Add ISBN'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="publisher"
                      onClick={() => setActiveEditorialField('publisher')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="building" className="w-4 h-4" />
                        <span>Publisher</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span className={book.publisher ? 'text-ink' : 'italic text-ink-muted'}>
                          {book.publisher || 'Add publisher'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="publishedYear"
                      onClick={() => setActiveEditorialField('publishedYear')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="calendar" className="w-4 h-4" />
                        <span>Pub. Year</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span className={book.publishedYear ? 'font-mono-tabular text-ink' : 'italic text-ink-muted'}>
                          {book.publishedYear || 'Set year'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="edition"
                      onClick={() => setActiveEditorialField('edition')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="bookmark" className="w-4 h-4" />
                        <span>Edition</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span className={book.edition ? 'text-ink' : 'italic text-ink-muted'}>
                          {book.edition || 'Add edition'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="language"
                      onClick={() => setActiveEditorialField('language')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="globe" className="w-4 h-4" />
                        <span>Language</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className={formattedBookLanguage ? 'text-ink' : 'italic text-ink-muted'}>
                          {formattedBookLanguage || 'Add language'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="readingStage"
                      onClick={() => setActiveEditorialField('readingStage')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="bookOpen" className="w-4 h-4" />
                        <span>Reading Stage</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span
                          className={
                            formatReadingStage(book.readingStage)
                              ? 'text-ink'
                              : 'italic text-ink-muted'
                          }
                        >
                          {formatReadingStage(book.readingStage) || 'Set stage'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="estimatedValue"
                      onClick={() => setActiveEditorialField('estimatedValue')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="award" className="w-4 h-4" />
                        <span>Est. Value</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span
                          className={
                            book.estimatedValue !== undefined || book.listPriceAmount !== undefined
                              ? 'font-mono-tabular text-ink'
                              : 'italic text-ink-muted'
                          }
                        >
                          {book.estimatedValue !== undefined
                            ? `${book.estimatedCurrency || 'USD'} ${Number(book.estimatedValue).toFixed(2)}`
                            : book.listPriceAmount !== undefined
                              ? `${book.listPriceCurrency || 'USD'} ${Number(book.listPriceAmount).toFixed(2)}`
                              : 'Set value'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="condition"
                      onClick={() => setActiveEditorialField('condition')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="compass" className="w-4 h-4" />
                        <span>Condition</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                        <span>{formatBookCondition(currentCondition)}</span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>

                    <button
                      type="button"
                      data-editorial-field="dimensions"
                      onClick={() => setActiveEditorialField('dimensions')}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:text-ink lg:border-b lg:border-edge-subtle lg:last:border-b-0"
                    >
                      <span className="inline-flex items-center gap-2.5 text-ink-secondary">
                        <Icon name="ruler" className="w-4 h-4" />
                        <span>Dimensions</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <span className={dimensionsLabel ? 'font-mono-tabular text-ink' : 'italic text-ink-muted'}>
                          {dimensionsLabel || 'Add dimensions'}
                        </span>
                        <Icon name="chevronRight" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                    </button>
                  </div>
                )}
              </section>

              {/* Assigned Rotations + Rotation Eligibility */}
              {!isNonLibraryInspection && (
                <section
                  aria-label="Shelf rotations"
                  className={
                    useSectionCards
                      ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 overflow-hidden'
                      : 'pt-5 border-t border-edge-subtle space-y-1.5'
                  }
                >
                  <div
                    className={
                      useSectionCards
                        ? 'px-4 pt-3 pb-1 flex items-center justify-between gap-2'
                        : 'flex items-center justify-between gap-2'
                    }
                  >
                    <span className="inline-flex items-center gap-2.5 shrink-0">
                      <Icon name="rotations" className="w-4 h-4 text-ink-secondary" />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                        Rotations
                      </span>
                    </span>
                  </div>

                  <div className={useSectionCards ? 'divide-y divide-edge-subtle' : 'divide-y divide-edge-subtle/70'}>
                    <button
                      type="button"
                      data-action="open-book-rotations-sheet"
                      onClick={() => setIsRotationsSheetOpen(true)}
                      className={
                        useSectionCards
                          ? 'w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-elevated/45 transition-colors cursor-pointer'
                          : 'w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer'
                      }
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink leading-snug">
                          Assigned Rotations
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5 leading-snug truncate">
                          {assignedRotations.length > 0
                            ? assignedRotations
                                .map((r) => `${r.title}${r.status === 'active' ? ' (Active)' : ''}`)
                                .join(' · ')
                            : 'Not placed on any rotation yet'}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
                        <span>{assignedRotations.length > 0 ? 'Manage' : 'Assign'}</span>
                        <Icon name="chevronRight" className="w-4 h-4 text-ink-muted" />
                      </span>
                    </button>

                    <div className={useSectionCards ? 'px-4 py-3 flex items-center justify-between gap-4' : 'py-2.5 flex items-center justify-between gap-4'}>
                      <div className="min-w-0">
                        <p id="editorial-rotation-label" className="text-sm font-semibold text-ink leading-snug">
                          Eligible for shelf rotations
                        </p>
                        <p className="text-xs text-ink-secondary mt-0.5 leading-snug">
                          {isExcluded
                            ? 'Kept in catalog only · skipped in rotations'
                            : rotatable && showRotationHistory && usageSegments.length > 0
                              ? usageSegments.slice(0, 2).join(' · ')
                              : 'Included in automatic family shelf rotations'}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={!isExcluded}
                        onChange={handleToggleEligibility}
                        ariaLabelledBy="editorial-rotation-label"
                        onLabel="Included"
                        offLabel="Excluded"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* Community Rating & External Catalog Links */}
              {catalogLinksSection}

              {/* Aligned Other Readers' Ratings + Owners Row */}
              {!isNonLibraryInspection && (() => {
                const otherProfiles = effectiveReader
                  ? state.profiles.filter((p) => p.id !== effectiveReader.id)
                  : state.profiles;
                return (
                  <section
                    className={
                      useSectionCards
                        ? 'lr-card rounded-2xl bg-surface-subtle/90 border border-edge/90 p-4 space-y-3 text-xs'
                        : 'pt-5 border-t border-edge-subtle space-y-3 text-xs'
                    }
                  >
                    {otherProfiles.length > 0 && (
                      <div className="space-y-2">
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                          Other Readers
                        </span>
                        <div className="divide-y divide-edge-subtle/70">
                          {otherProfiles.map((prof) => {
                            const profRating = getBookUserRating(book, prof.id);
                            return (
                              <div
                                key={prof.id}
                                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                              >
                                <span className="inline-flex items-center gap-2.5 min-w-0">
                                  <OwnerAvatar profile={prof} size="md" />
                                  <span className="font-medium text-ink truncate text-xs sm:text-[13px]">
                                    {prof.name}
                                  </span>
                                </span>
                                <div className="shrink-0">
                                  <StarRating
                                    rating={profRating}
                                    onChange={(r) => handleRatingChange(r, prof.id)}
                                    size="sm"
                                    compact
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      data-action="open-owners-sheet"
                      onClick={() => setIsOwnersSheetOpen(true)}
                      aria-label="Edit book owners"
                      className={`${
                        otherProfiles.length > 0 ? 'pt-3 border-t border-edge-subtle ' : ''
                      }w-full flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer`}
                    >
                      <span className="inline-flex items-center gap-2.5 shrink-0">
                        <Icon name="profiles" className="w-4 h-4 text-ink-secondary" />
                        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-secondary">
                          Owners
                        </span>
                      </span>
                      <span className="inline-flex items-center justify-end gap-2 min-w-0">
                        <span className="inline-flex flex-wrap items-center justify-end gap-1.5 text-xs font-semibold text-ink">
                          {displayedOwnerChips.map((chip) => (
                            <span
                              key={chip.key}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-edge/80"
                            >
                              <OwnerAvatar
                                label={chip.label}
                                initial={chip.initial}
                                tone={chip.tone}
                                size="xs"
                              />
                              <span>{chip.label}</span>
                            </span>
                          ))}
                        </span>
                        <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                      </span>
                    </button>
                  </section>
                );
              })()}

              {descriptionSection}

              {!isNonLibraryInspection && quotesAndNotesSection}

              {genresAndTopicsSection}

              {renderRelatedBooksSection('-mx-4 sm:-mx-5 px-4 sm:px-5 scroll-pl-4 sm:scroll-pl-5')}

              {cardTintSwatchesBar}

              {/* Source Provenance, External IDs & Date Added */}
              <div className="pt-2 space-y-2 text-xs">
                <div className="flex flex-col items-start gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <ProviderAttribution
                      sources={book.sources}
                      prefix="Sources:"
                      includeExternalIds
                    />

                    {aiSources.length > 0 && (
                      <span
                        className="text-[11px] text-ink-muted whitespace-nowrap cursor-help"
                        title={`AI enrichment via ${aiSources
                          .map((s) => String(s.provider || '').replace(/^ai:/i, ''))
                          .join(', ')}`}
                      >
                        · AI-assisted
                      </span>
                    )}
                  </div>
                </div>

                {formattedAddedDate && !isCatalogPreview && (
                  <p className="text-[11px] text-ink-muted text-center w-full mt-2">
                    Added {formattedAddedDate}
                  </p>
                )}

                {!isNonLibraryInspection && rawPayloadsSection}
              </div>

              {/* Bottom Remove Hairline Footer */}
              <div className="pt-3 border-t border-edge-subtle flex flex-wrap items-center justify-center gap-2">
                {isDiscardedForProfile ? (
                  <button
                    type="button"
                    data-action="restore-discarded-book"
                    onClick={handleRestoreDiscardedBook}
                    className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Icon name="check" className="w-3.5 h-3.5" />
                    <span>Restore to Discovery</span>
                  </button>
                ) : (
                  currentStatus === 'wishlist' && (
                    <button
                      type="button"
                      data-action="discard-suggested-book"
                      onClick={handleDiscardBook}
                      className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold text-ink-secondary hover:text-danger hover:bg-danger/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Icon name="eyeOff" className="w-3.5 h-3.5" />
                      <span>Not interested</span>
                    </button>
                  )
                )}
                {!isCatalogPreview && (!confirmDelete ? (
                  <button
                    type="button"
                    data-action="delete-book"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold text-danger hover:bg-danger/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" />
                    <span>Remove book</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-danger/10 border border-danger/35 px-3 py-2.5 text-xs">
                    <span className="font-semibold text-danger">Remove from library?</span>
                    <button
                      type="button"
                      data-action="confirm-delete-book"
                      onClick={handleConfirmDelete}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg font-semibold cursor-pointer"
                    >
                      Yes, Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-surface border border-edge text-ink font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
              </div>
            </div>
          </div>
        </div>

        <div
          className="contents lr-book-accent-scope"
          data-book-accent={coverAccentTokens ? 'cover' : undefined}
          style={dialogTintStyle}
        >
          {sharedOverlaySheets}
        </div>
      </ModalShell>
    );
  }

  // =========================================================================
  // COMPACT BOOK DETAIL VIEW (Option A — Preserved Information-Dense View)
  // =========================================================================
  return (
    <ModalShell
      layer="nested"
      align="sheet-fullscreen"
      isClosing={isClosing}
      ref={backdropRef}
      data-backdrop-action="close-inspect-book"
      onClick={requestClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspect-book-title"
        data-book-detail-style="compact"
        style={dialogTintStyle}
        data-cover-tint={dynamicCoverTint ? tintHex : undefined}
        data-cover-tint-style={dynamicCoverTint ? dynamicCoverTintStyle : undefined}
        data-cover-tint-behavior={dynamicCoverTint ? dynamicCoverTintBehavior : undefined}
        data-book-accent={coverAccentTokens ? 'cover' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={`lr-book-accent-scope relative animate-sheet-up w-full max-w-lg sm:max-w-2xl md:max-w-3xl lg:max-w-4xl h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl ${
          dynamicCoverTint && dynamicCoverTintBehavior !== 'header' ? 'lr-tinted-card ' : ''
        }bg-surface border-0 sm:border border-edge shadow-2xl overflow-hidden`}
      >
        {dynamicCoverTint && dynamicCoverTintBehavior === 'fixed' && (
          <div
            aria-hidden="true"
            data-cover-tint-layer="fixed"
            className={`pointer-events-none absolute inset-0 z-0 ${tintLayerClass}`}
          />
        )}

        <div
          ref={compactScrollRef}
          className="relative z-10 flex-1 min-h-0 flex flex-col overflow-y-auto no-scrollbar"
        >
          <div
            key={book.id}
            ref={compactContentRef}
            className={`relative flex-1 flex flex-col ${bookNavAnimClass}`}
          >
            {dynamicCoverTint && dynamicCoverTintBehavior === 'scroll' && (
              <div
                aria-hidden="true"
                data-cover-tint-layer="scroll"
                className={`pointer-events-none absolute top-0 inset-x-0 h-[620px] z-0 [mask-image:linear-gradient(180deg,#000_62%,transparent_100%)] ${tintLayerClass}`}
              />
            )}
            {dynamicCoverTint && dynamicCoverTintBehavior === 'header' && (
              <div
                aria-hidden="true"
                data-cover-tint-layer="header"
                className={`pointer-events-none absolute top-0 inset-x-0 z-0 lr-tint-layer-header ${tintLayerClass}`}
              />
            )}

            {/* Mobile Handle Pill */}
            <div className="relative z-10 w-10 h-1 bg-edge rounded-full mx-auto mt-[max(0.75rem,env(safe-area-inset-top,0px))] sm:hidden shrink-0" aria-hidden="true" />

            {/* Top Utility Header: Optional Step-Back + Status Context (left) + Love / Close (right) */}
            <div className="relative z-10 px-5 pt-3 pb-2.5 border-b border-edge-subtle flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 truncate flex items-center gap-1.5 text-xs text-ink-secondary">
            {isNestedBook && (
              <>
                {renderBookTrace('compact')}
                <span aria-hidden="true" className="opacity-40 shrink-0">|</span>
              </>
            )}
            {isCatalogPreview ? (
              <span className="font-semibold text-primary">Bunko Catalog</span>
            ) : (
              <button
                type="button"
                data-editorial-field="collectionStatus"
                onClick={() => setActiveEditorialField('collectionStatus')}
                className="font-semibold text-ink hover:text-primary inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{formatCollectionStatus(currentStatus)}</span>
                <Icon name="chevronDown" className="w-3 h-3 text-ink-muted" />
              </button>
            )}
            {formatBookBinding(book.format) && (
              <>
                <span aria-hidden="true" className="opacity-50">·</span>
                <span className="truncate">{formatBookBinding(book.format)}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-action="toggle-book-loved"
              onClick={handleToggleLoved}
              aria-pressed={isLovedDisplay ? 'true' : 'false'}
              aria-label={isLovedDisplay ? 'Remove Loved mark' : 'Mark as Loved'}
              className={`h-11 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                isLovedDisplay
                  ? 'bg-loved text-loved-fg shadow-xs transition-transform duration-150 active:scale-105'
                  : 'bg-surface-subtle hover:bg-surface-elevated border border-edge shadow-xs text-ink-secondary hover:text-ink lr-top-circle-btn'
              }`}
            >
              <Icon name={isLovedDisplay ? 'heartFilled' : 'heart'} className="w-3.5 h-3.5" />
              <span>{isLovedDisplay ? 'Loved' : 'Love'}</span>
            </button>

            <ModalCloseButton
              data-action="close-inspect-book"
              onClick={requestClose}
              aria-label="Close book details"
            />
          </div>
        </div>

        {/* Scrollable Card Body */}
        <div
          className={`relative z-10 p-4 sm:p-6 pb-[max(1.75rem,calc(env(safe-area-inset-bottom,0px)+1rem))] md:grid ${
            useLargeDetailCover
              ? 'md:grid-cols-[216px_minmax(0,1fr)]'
              : 'md:grid-cols-[200px_minmax(0,1fr)]'
          } md:gap-6 md:items-start space-y-4 md:space-y-0`}
        >
          {/* Column 1: Cover + Stars + Mobile-Inline Title Block */}
          <div className="flex items-start gap-3.5 sm:gap-4 md:flex-col md:items-center md:sticky md:top-0 min-w-0">
            <div className="flex flex-col items-center shrink-0">
              <button
                type="button"
                data-action="toggle-cover-picker"
                aria-expanded={isCoverPickerOpen}
                aria-label={`Change cover for ${book.title}`}
                title="Tap to change book cover"
                onClick={() => setIsCoverPickerOpen(true)}
                className="group relative rounded-xl shadow-cover ring-1 ring-hairline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-transform active:scale-95 cursor-pointer"
              >
                <span className={useLargeDetailCover ? 'md:hidden' : undefined}>
                  <BookCover
                    book={book}
                    size="md"
                    aspectRatio={state.settings?.coverAspectRatio || 'square'}
                    priority
                  />
                </span>
                {useLargeDetailCover && (
                  <span className="hidden md:block">
                    <BookCover
                      book={book}
                      size="lg"
                      aspectRatio={state.settings?.coverAspectRatio || 'square'}
                      priority
                    />
                  </span>
                )}
                <span
                  data-cover-badge="centered"
                  className="pointer-events-none absolute inset-x-1.5 bottom-1.5 z-20 flex justify-center"
                >
                  <span className="px-2 py-0.5 rounded-md bg-scanner/90 backdrop-blur-xs text-scanner-ink text-[10px] font-semibold inline-flex items-center justify-center gap-1 shadow-xs whitespace-nowrap">
                    <Icon name="camera" className="w-3 h-3" />
                    <span>Cover</span>
                  </span>
                </span>
              </button>

              {/* Per-Reader 5 Stars Underneath the Cover Image */}
              {!isNonLibraryInspection && (
                <div className="mt-2 flex flex-col items-center justify-center" data-inspector-cover-stars="true">
                  <StarRating
                    rating={readerRating}
                    onChange={handleRatingChange}
                    size="sm"
                    compact
                    dataInspectorCoverStars
                  />
                  {effectiveReader && (
                    <span className="mt-0.5 text-[10px] text-ink-muted leading-tight">
                      {effectiveReader.name}’s rating
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Mobile/Compact Title & Meta beside Cover */}
            <div className="min-w-0 flex-1 md:hidden">
              <button
                type="button"
                data-editorial-field="title"
                onClick={() => setActiveEditorialField('title')}
                className="text-left hover:opacity-80 transition-opacity cursor-pointer"
              >
                <h2
                  id="inspect-book-title"
                  className="font-display text-lg sm:text-xl font-semibold text-ink leading-snug text-balance"
                >
                  {book.title}
                </h2>
              </button>
              {renderAuthorsLine('compact-mobile')}
              {renderNonAuthorCreditsLine('compact-mobile')}

              {/* Slightly Separated 2x2 Metadata Cards */}
              <div ref={compactMetaStripRef} className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-editorial-field="format"
                  onClick={() => setActiveEditorialField('format')}
                  className="rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge px-2.5 py-1.5 text-center cursor-pointer"
                >
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                    Format
                  </span>
                  <span
                    className={`block text-[11px] font-semibold truncate ${
                      formatBookBinding(book.format) ? 'text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {formatBookBinding(book.format) || 'Set'}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="readingStage"
                  onClick={() => setActiveEditorialField('readingStage')}
                  className="rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge px-2.5 py-1.5 text-center cursor-pointer"
                >
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                    Stage
                  </span>
                  <span
                    className={`block text-[11px] font-semibold truncate ${
                      formatReadingStage(book.readingStage) ? 'text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {formatReadingStage(book.readingStage) || 'Set'}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="ages"
                  onClick={() => setActiveEditorialField('ages')}
                  className="rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge px-2.5 py-1.5 text-center cursor-pointer"
                >
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                    Ages
                  </span>
                  <span
                    className={`block text-[11px] font-semibold truncate ${
                      typeof book.ageMin === 'number'
                        ? 'text-ink font-mono-tabular'
                        : 'italic text-ink-muted'
                    }`}
                  >
                    {bookAgesCompactLabel}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="pageCount"
                  onClick={() => setActiveEditorialField('pageCount')}
                  className="rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge px-2.5 py-1.5 text-center cursor-pointer"
                >
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                    Pages
                  </span>
                  <span className="block text-[11px] font-semibold text-ink font-mono-tabular truncate">
                    {book.pageCount ? `${book.pageCount} pp` : 'Set'}
                  </span>
                </button>
              </div>

              <div className="mt-2 space-y-1">
                {editionSpecs.length > 0 && (
                  <p className="text-[11px] text-ink-secondary leading-snug">
                    {editionSpecs.join(' · ')}
                  </p>
                )}

                {hintParts.length > 0 && (
                  <p
                    className="text-[11px] text-primary dark:text-accent font-medium leading-snug"
                    title="Read-aloud pacing & duration"
                  >
                    {hintParts.join(' · ')}
                  </p>
                )}

                {isbnVal && (
                  <p className="text-[11px] font-mono-tabular text-ink-muted select-all">
                    ISBN {isbnVal}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Column 2: Desktop Title Block + Actions, Customize, Tags, Footer */}
          <div className="min-w-0 space-y-4">
            <div className="hidden md:block">
              <button
                type="button"
                data-editorial-field="title"
                onClick={() => setActiveEditorialField('title')}
                className="text-left hover:opacity-80 transition-opacity cursor-pointer"
              >
                <h2 className="font-display text-2xl font-semibold tracking-tight text-ink leading-snug text-balance">
                  {book.title}
                </h2>
              </button>
              {renderAuthorsLine('compact-desktop')}
              {renderNonAuthorCreditsLine('compact-desktop')}

              {/* Desktop Slightly Separated Metadata Cards */}
              <div className="mt-3 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  data-editorial-field="format"
                  onClick={() => setActiveEditorialField('format')}
                  className="rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge px-3 py-2 text-center transition-colors cursor-pointer"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Format
                  </span>
                  <span
                    className={`mt-0.5 block text-xs font-semibold truncate ${
                      formatBookBinding(book.format) ? 'text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {formatBookBinding(book.format) || 'Set'}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="readingStage"
                  onClick={() => setActiveEditorialField('readingStage')}
                  className="rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge px-3 py-2 text-center transition-colors cursor-pointer"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Stage
                  </span>
                  <span
                    className={`mt-0.5 block text-xs font-semibold truncate ${
                      formatReadingStage(book.readingStage) ? 'text-ink' : 'italic text-ink-muted'
                    }`}
                  >
                    {formatReadingStage(book.readingStage) || 'Set'}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="ages"
                  onClick={() => setActiveEditorialField('ages')}
                  className="rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge px-3 py-2 text-center transition-colors cursor-pointer"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Ages
                  </span>
                  <span
                    className={`mt-0.5 block text-xs font-semibold truncate ${
                      typeof book.ageMin === 'number'
                        ? 'text-ink font-mono-tabular'
                        : 'italic text-ink-muted'
                    }`}
                  >
                    {bookAgesEditorialLabel}
                  </span>
                </button>
                <button
                  type="button"
                  data-editorial-field="pageCount"
                  onClick={() => setActiveEditorialField('pageCount')}
                  className="rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge px-3 py-2 text-center transition-colors cursor-pointer"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Pages
                  </span>
                  <span className="mt-0.5 block text-xs font-semibold text-ink font-mono-tabular truncate">
                    {book.pageCount ? `${book.pageCount} pp` : 'Set pages'}
                  </span>
                </button>
              </div>

              {(editionSpecs.length > 0 || dimensionsLabel || hintParts.length > 0 || isbnVal || pendingOverrides.length > 0) && (
                <div className="mt-2.5 space-y-1">
                  {(book.publisher || formattedBookLanguage || dimensionsLabel) && (
                    <p className="text-xs text-ink-secondary">
                      {[book.publisher, formattedBookLanguage, dimensionsLabel]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}

                  {hintParts.length > 0 && (
                    <p
                      className="text-xs text-primary dark:text-accent font-medium leading-snug"
                      title="Read-aloud pacing & duration"
                    >
                      {hintParts.join(' · ')}
                    </p>
                  )}

                  {isbnVal && (
                    <p className="text-[11px] font-mono-tabular text-ink-muted select-all">
                      ISBN {isbnVal}
                    </p>
                  )}

                  {pendingOverrides.length > 0 && (
                    <span
                      data-pending-overrides-badge="true"
                      className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent/15 border border-accent/35 text-accent text-[11px] font-semibold"
                    >
                      <Icon name="edit" className="w-3 h-3" />
                      <span>
                        {pendingOverrides.length} local {pendingOverrides.length === 1 ? 'edit' : 'edits'} queued
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>

          {isDiscoveryOrCatalog ? (
            <div className="lr-card rounded-xl bg-surface-subtle border border-edge px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-secondary">
                {isCatalogPreview
                  ? 'Canonical Bunko catalog book (outside your library)'
                  : 'Discovery book (outside your library)'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-action="add-catalog-to-owned"
                  onClick={handleAddToLibrary}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Icon name="plus" className="w-3.5 h-3.5" />
                  <span>Add to Library</span>
                </button>
                <button
                  type="button"
                  data-action="add-catalog-to-wishlist"
                  onClick={handleAddToWishlist}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Icon name="wishlist" className="w-3.5 h-3.5 text-accent" />
                  <span>Wishlist</span>
                </button>
                <button
                  type="button"
                  data-action="open-gift-sheet"
                  onClick={() => setIsGiftSheetOpen(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Icon name="gift" className="w-3.5 h-3.5 text-primary" />
                  <span>Gift / Buy</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Quick Shelf & Read Bar */}
              <div className="lr-card rounded-xl bg-surface-subtle border border-edge px-4 py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">
                    {inActiveShelf
                      ? 'On current rotation shelf'
                      : rotatable
                        ? activeRot
                          ? 'Available for active shelf'
                          : 'Ready in family library'
                        : isExcluded
                          ? 'Excluded from auto-rotations'
                          : `${formatCollectionStatus(currentStatus)} (${formatBookCondition(
                              currentCondition
                            )}) — off auto-rotations`}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {inActiveShelf && activeRot ? (
                      <>
                        <button
                          type="button"
                          onClick={() => store.toggleRotationBookPicked(activeRot.id, book.id)}
                          aria-pressed={isPickedInActive}
                          title={
                            isPickedInActive
                              ? 'Picked during this rotation (tap to unmark picked)'
                              : 'Mark picked during this rotation (automatically marks read)'
                          }
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                            isPickedInActive
                              ? 'bg-primary text-primary-fg'
                              : 'bg-surface hover:bg-surface-elevated text-ink border border-edge'
                          }`}
                        >
                          <Icon
                            name={isPickedInActive ? 'bookmarkFilled' : 'bookmark'}
                            className="w-3.5 h-3.5"
                          />
                          <span>{isPickedInActive ? 'Picked' : 'Mark Picked'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => store.toggleRotationBookRead(activeRot.id, book.id)}
                          aria-pressed={isReadInActive}
                          className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                            isReadInActive
                              ? 'bg-primary text-primary-fg'
                              : 'bg-surface hover:bg-surface-elevated text-ink border border-edge'
                          }`}
                        >
                          <Icon name="check" className="w-3.5 h-3.5" />
                          <span>{isReadInActive ? 'Read · Undo' : 'Mark Read'}</span>
                        </button>

                        {!isReadInActive && usageSummary.isReadByActiveProfile && effectiveReader && (
                          <button
                            type="button"
                            onClick={() => store.toggleProfileBookRead(effectiveReader.id, book.id)}
                            title="Clear previous Read status for this reader"
                            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-surface hover:bg-danger/10 border border-edge text-xs font-semibold text-ink-secondary hover:text-danger transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Icon name="close" className="w-3.5 h-3.5" />
                            <span>Clear Read</span>
                          </button>
                        )}
                      </>
                    ) : (
                      rotatable && (
                        <>
                          {effectiveReader && (
                            <button
                              type="button"
                              onClick={() => store.toggleProfileBookRead(effectiveReader.id, book.id)}
                              aria-pressed={usageSummary.isReadByActiveProfile}
                              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                                usageSummary.isReadByActiveProfile
                                  ? 'bg-primary text-primary-fg'
                                  : 'bg-surface hover:bg-surface-elevated text-ink border border-edge'
                              }`}
                            >
                              <Icon name="check" className="w-3.5 h-3.5" />
                              <span>
                                {usageSummary.isReadByActiveProfile ? 'Read · Undo' : 'Mark Read'}
                              </span>
                            </button>
                          )}
                          {activeRot && (
                            <button
                              type="button"
                              onClick={async () => {
                                await store.addBooksToRotationManual(activeRot.id, [book.id]);
                                store.notify(`Added "${book.title}" to active shelf!`, 'success');
                              }}
                              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Icon name="plus" className="w-3.5 h-3.5" />
                              <span>Add to Active Shelf</span>
                            </button>
                          )}
                        </>
                      )
                    )}

                    <button
                      type="button"
                      data-action="open-gift-sheet"
                      onClick={() => setIsGiftSheetOpen(true)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Icon name="gift" className="w-3.5 h-3.5 text-primary" />
                      <span>Gift / Buy</span>
                    </button>
                  </div>
                </div>

                {showRotationHistory && rotatable && (
                  <p
                    data-book-usage-summary="true"
                    className={`text-[11px] font-mono-tabular ${
                      usageSummary.isStaleUnreadOnShelf
                        ? 'font-semibold text-accent'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {usageSegments.join(' · ')}
                  </p>
                )}
              </div>

              {/* Unified Customize Table: Reader, Shelf, Condition, Rotations */}
              <section
                aria-label="Customize reader, shelf status, and condition"
                className="lr-card rounded-xl bg-surface-subtle border border-edge px-4 py-3 text-xs"
              >
                <div className="divide-y divide-edge-subtle">
                  {/* Row 1: Assigned Owners */}
                  <button
                    type="button"
                    data-customize-row="owner"
                    data-action="open-owners-sheet"
                    onClick={() => setIsOwnersSheetOpen(true)}
                    aria-label="Edit book owners"
                    className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-ink-secondary shrink-0">
                      Owners
                    </span>
                    <span className="inline-flex items-center justify-end gap-1.5 min-w-0">
                      <span className="inline-flex flex-wrap items-center justify-end gap-1.5 text-xs font-semibold text-ink">
                        {displayedOwnerChips.map((chip) => (
                          <span
                            key={chip.key}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-edge/80"
                          >
                            <OwnerAvatar
                              label={chip.label}
                              initial={chip.initial}
                              tone={chip.tone}
                              size="xs"
                            />
                            <span>{chip.label}</span>
                          </span>
                        ))}
                      </span>
                      <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                    </span>
                  </button>

                  {/* Row 2: Shelf Status (Owned vs Wishlist vs Suggestions) */}
                  <div
                    data-customize-row="status"
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs font-semibold text-ink-secondary shrink-0">
                      Shelf
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {(['owned', 'wishlist', 'interested'] as CollectionStatus[]).map((st) => {
                        const active = currentStatus === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleStatusChange(st)}
                            aria-pressed={active}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-primary text-primary-fg'
                                : 'bg-surface border border-edge text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {formatCollectionStatus(st)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 3: Physical Condition */}
                  <div
                    data-customize-row="condition"
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs font-semibold text-ink-secondary shrink-0">
                      Condition
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {(['good', 'torn', 'broken', 'retired'] as BookCondition[]).map((cond) => {
                        const active = currentCondition === cond;
                        const activeClass =
                          cond === 'broken' || cond === 'retired'
                            ? 'bg-danger-solid text-danger-solid-fg'
                            : cond === 'torn'
                              ? 'bg-accent text-accent-fg'
                              : 'bg-primary text-primary-fg';
                        return (
                          <button
                            key={cond}
                            type="button"
                            onClick={() => handleConditionChange(cond)}
                            aria-pressed={active}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? activeClass
                                : 'bg-surface border border-edge text-ink-secondary hover:text-ink'
                            }`}
                          >
                            {formatBookCondition(cond)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 4: Assigned Shelf Rotations */}
                  <button
                    type="button"
                    data-customize-row="assigned-rotations"
                    data-action="open-book-rotations-sheet"
                    onClick={() => setIsRotationsSheetOpen(true)}
                    className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-ink-secondary shrink-0">
                      Assigned
                    </span>
                    <span className="inline-flex items-center justify-end gap-1.5 min-w-0">
                      <span className="text-xs font-medium text-ink truncate">
                        {assignedRotations.length > 0
                          ? assignedRotations.map((r) => r.title).join(', ')
                          : 'Not assigned'}
                      </span>
                      <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                    </span>
                  </button>

                  {/* Row 5: Rotations Eligibility */}
                  <div
                    data-customize-row="rotations"
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-xs font-semibold text-ink-secondary block">
                        Rotations
                      </span>
                      <p className="text-[11px] text-ink-muted">
                        {isExcluded ? 'Excluded from shelf rotations' : 'Eligible for shelf rotations'}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={!isExcluded}
                      onChange={handleToggleEligibility}
                      ariaLabel="Eligible for shelf rotations"
                      onLabel="Included"
                      offLabel="Excluded"
                    />
                  </div>
                </div>
              </section>
            </>
          )}

          {descriptionSection}

          {!isNonLibraryInspection && quotesAndNotesSection}

          {genresAndTopicsSection}

          {renderRelatedBooksSection('-mx-4 sm:-mx-6 px-4 sm:px-6 scroll-pl-4 sm:scroll-pl-6 md:mx-0 md:px-0 md:scroll-pl-0')}

          {cardTintSwatchesBar}

          {/* External Catalog & Review Links in Mobile */}
          {catalogLinksSection}

          {/* Quiet Footer: Source Attribution + External IDs + Raw Payloads + Remove Book */}
          <div className="pt-3 border-t border-edge-subtle space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                <ProviderAttribution
                  sources={book.sources}
                  prefix="Sources:"
                  includeExternalIds
                />

                {aiSources.length > 0 && (
                  <span
                    className="text-[11px] text-ink-muted whitespace-nowrap cursor-help"
                    title={`AI enrichment via ${aiSources
                      .map((s) => String(s.provider || '').replace(/^ai:/i, ''))
                      .join(', ')}`}
                  >
                    · AI-assisted
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isDiscardedForProfile ? (
                  <button
                    type="button"
                    data-action="restore-discarded-book"
                    onClick={handleRestoreDiscardedBook}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Icon name="check" className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>
                ) : (
                  (currentStatus === 'interested' || currentStatus === 'wishlist') && (
                    <button
                      type="button"
                      data-action="discard-suggested-book"
                      onClick={handleDiscardBook}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-secondary hover:text-danger hover:bg-danger/10 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Icon name="eyeOff" className="w-3.5 h-3.5" />
                      <span>Not interested</span>
                    </button>
                  )
                )}

                {!isCatalogPreview && (!confirmDelete ? (
                  <button
                    type="button"
                    data-action="delete-book"
                    onClick={() => setConfirmDelete(true)}
                    aria-label={`Remove ${book.title} from catalog`}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-danger hover:bg-danger/10 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" />
                    <span>Remove Book</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-danger/10 border border-danger/35 px-3 py-2">
                    <span className="text-xs font-semibold text-danger">Remove from library?</span>
                    <button
                      type="button"
                      data-action="confirm-delete-book"
                      onClick={handleConfirmDelete}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-danger-solid hover:bg-danger-solid-hover text-danger-solid-fg text-xs font-semibold transition-colors"
                    >
                      Yes, Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-surface border border-edge text-xs font-semibold text-ink hover:bg-surface-elevated"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {formattedAddedDate && !isCatalogPreview && (
              <p className="text-[11px] text-ink-muted text-center w-full mt-2">
                Added {formattedAddedDate}
              </p>
            )}

            {!isNonLibraryInspection && rawPayloadsSection}
          </div>
          </div>
          </div>
          </div>
        </div>
      </div>

      <div
        className="contents lr-book-accent-scope"
        data-book-accent={coverAccentTokens ? 'cover' : undefined}
        style={dialogTintStyle}
      >
        {sharedOverlaySheets}
      </div>
    </ModalShell>
  );
};
