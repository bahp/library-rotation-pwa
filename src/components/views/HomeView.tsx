import React, { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FloatingActionPortal } from '../navigation/AppShell.js';
import {
  didOnlyProfileReadListsChange,
  didOnlyReadMetadataChange,
  didOnlyRotationReadStateChange,
  useCatalogData,
  useLibraryData,
  useNavigation,
  useUIActions,
  useUIModals,
} from '../../context/AppContext.js';
import { useCoverBadgeSettings } from '../../context/CoverBadgeContext.js';
import { BookCover } from '../common/BookCover.js';
import {
  BookCoverCard,
  BookCoverGrid,
  BookCoverSlide,
  getBookCardWidthTokens,
} from '../common/BookCoverCard.js';
import { CoverBadgeChip } from '../common/CoverBadgeChip.js';
import { BotanicalIllustration } from '../common/BotanicalIllustration.js';
import { Icon } from '../common/Icon.js';
import { RotationShelfCard } from '../cards/RotationShelfCard.js';
import { RotationEditorModal } from '../modals/RotationEditorModal.js';
import {
  getBedtimeWindDownShelf,
  getDustyGemsShelf,
  getFavoriteGenreRecommendationShelf,
  getLanguageShelf,
  getLovedBookSimilarityShelves,
  getMoreByAuthorShelf,
  getProfileRecommendations,
  getReadyForRereadShelf,
  getRotationLibrarySuggestions,
  getSeasonalPresetShelf,
  getWishlistSpotlightShelf,
  planHomeDiscoveryShelves,
} from '../../features/tagging/recommendations.js';
import {
  isBookDiscardedForProfile,
  matchCandidateInLibrary,
  rankCatalogRecordsForShelf,
  rankStoredSuggestionsForShelf,
} from '../../features/tagging/discovery-engine.js';
import {
  getAllRotationPresets
} from '../../features/rotations/rotation-presets.js';
import { computeRotationSchedule } from '../../features/rotations/rotation-schedule.js';
import { formatLastReadPillLabel } from '../../features/rotations/usage-insights.js';
import { resolveBookCardDisplayConfig } from '../../config/index.js';
import {
  buildCatalogEntityHubs,
  evaluateClientConfigShelves,
} from '../../features/catalog/book-entity-index.js';
import {
  EntityHubCarousel,
  EntityHubDirectoryModal,
} from '../home/EntityHubCarousel.js';
import {
  formatCollectionStatus,
  getBookSeriesName,
  getBookTagSlugs,
  isBookLovedForProfile,
  normalizeCollectionStatus,
} from '../../types/models.js';
import type {
  Book,
  BookCardSize,
  HomeEntityHubItem,
  HomeEntityHubKind,
  RotationShelf,
} from '../../types/models.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';
import { ModalShell } from '../common/ModalShell';
import { ModalCloseButton } from '../common/ModalCloseButton';

interface ShelfBookCardItemProps {
  book: Book;
  rotationId: string;
  activeProfile: ReturnType<typeof useLibraryData>['activeProfile'];
  profiles: ReturnType<typeof useLibraryData>['state']['profiles'];
  isCarouselItem: boolean;
  cardConfig: ReturnType<typeof resolveBookCardDisplayConfig>;
  isRead: boolean;
  isPicked: boolean;
  isReadPreviously: boolean;
  badgePlacement: string;
  flushShape: string;
  showPill: boolean;
  showBorder: boolean;
  badgeStyle: string;
  onTogglePicked: (rotationId: string, bookId: string, e: React.MouseEvent) => void;
  onInspect: (book: Book) => void;
  priority: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

const ShelfBookCardItem = React.memo<ShelfBookCardItemProps>(({
  book,
  rotationId,
  activeProfile,
  profiles,
  isCarouselItem,
  cardConfig,
  isRead,
  isPicked,
  isReadPreviously,
  badgePlacement,
  flushShape,
  showPill,
  showBorder,
  badgeStyle,
  onTogglePicked,
  onInspect,
  priority,
  fetchPriority,
}) => {
  const isOverlay = cardConfig.infoPlacement === 'overlay';
  const handleToggle = useCallback(
    (e: React.MouseEvent) => {
      onTogglePicked(rotationId, book.id, e);
    },
    [rotationId, book.id, onTogglePicked]
  );

  const pickedButton = useMemo(() => {
    const badgeAriaLabel = isPicked
      ? `Unmark ${book.title} as picked in this rotation`
      : isReadPreviously
        ? `Read previously · Mark ${book.title} as picked in this rotation`
        : `Mark ${book.title} as picked and read`;
    const isFlushBadge = badgePlacement === 'flush';
    const isFlushTabBadge = isFlushBadge && flushShape === 'tab';
    const buttonCorner = isOverlay ? 'top-left' : 'bottom-left';
    const unreadShapeClass = isFlushTabBadge
      ? isOverlay
        ? 'rounded-none rounded-br-lg'
        : 'rounded-none rounded-tr-lg'
      : 'rounded-full';
    const unreadBorderClass =
      showPill && showBorder
        ? isFlushTabBadge
          ? isOverlay
            ? 'border border-t-0 border-l-0 border-edge'
            : 'border border-b-0 border-l-0 border-edge'
          : 'border border-edge'
        : 'border-0';
    const unreadSurfaceClass = !showPill
      ? badgeStyle === 'overlay'
        ? 'bg-transparent drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.82)] drop-shadow-[0_2px_5px_rgba(0,0,0,0.52)] hover:brightness-110'
        : 'bg-transparent text-ink-muted hover:text-ink drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.82)] drop-shadow-[0_2px_5px_rgba(0,0,0,0.52)]'
      : badgeStyle === 'white'
        ? 'bg-white text-slate-600 hover:text-slate-900'
        : badgeStyle === 'overlay'
          ? 'hover:brightness-110'
          : 'bg-surface/95 text-ink-muted hover:text-ink';
    const unreadSurfaceStyle: React.CSSProperties | undefined =
      badgeStyle === 'overlay'
        ? showPill
          ? {
              backgroundColor: 'color-mix(in srgb, rgba(255, 252, 246, 0.20) 28%, rgba(16, 14, 12, 0.56))',
              borderColor: 'color-mix(in srgb, var(--cover-overlay-fg) 38%, transparent)',
              color: 'var(--cover-overlay-fg)',
            }
          : { color: 'var(--cover-overlay-fg)' }
        : undefined;

    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={isPicked}
        aria-label={badgeAriaLabel}
        title={isReadPreviously && !isRead && !isPicked ? 'Read previously (not picked in this rotation)' : badgeAriaLabel}
        className={
          isOverlay
            ? isFlushBadge
              ? 'absolute top-0 left-0 z-20 min-h-[44px] min-w-[44px] flex items-start justify-start p-0 cursor-pointer'
              : 'absolute top-0 left-0 z-20 min-h-[44px] min-w-[44px] flex items-start justify-start p-1 cursor-pointer'
            : isFlushBadge
              ? 'absolute bottom-0 left-0 z-20 min-h-[44px] min-w-[44px] flex items-end justify-start p-0 cursor-pointer'
              : 'absolute bottom-0 left-0 z-20 min-h-[44px] min-w-[44px] flex items-end justify-start p-1 cursor-pointer'
        }
      >
        {isRead ? (
          <CoverBadgeChip badgeKey="read" corner={buttonCorner} size="sm" />
        ) : isPicked ? (
          <CoverBadgeChip badgeKey="picked" corner={buttonCorner} size="sm" />
        ) : isReadPreviously ? (
          <CoverBadgeChip badgeKey="read" corner={buttonCorner} size="sm" className="opacity-80" />
        ) : (
          <span
            style={unreadSurfaceStyle}
            className={`w-5 h-5 ${unreadShapeClass} ${unreadBorderClass} ${unreadSurfaceClass} flex items-center justify-center ${
              showPill ? 'shadow-xs' : 'shadow-none'
            } transition-colors`}
          >
            <Icon name="check" className="w-3 h-3" strokeWidth={2.25} />
          </span>
        )}
      </button>
    );
  }, [isRead, isPicked, isReadPreviously, book.title, badgePlacement, flushShape, isOverlay, showPill, showBorder, badgeStyle, handleToggle]);

  return (
    <BookCoverCard
      book={book}
      activeProfile={activeProfile}
      profiles={profiles}
      layout={isCarouselItem ? 'carousel' : 'grid'}
      size={cardConfig.size}
      customWidth={cardConfig.customWidth}
      aspectRatio={cardConfig.aspectRatio}
      cornerStyle={cardConfig.coverCorners}
      infoPlacement={cardConfig.infoPlacement}
      cardFrame={cardConfig.cardFrame}
      showCoverOverlays={cardConfig.showCoverOverlays}
      showUsageAdorno={false}
      hideOwnedBadge={true}
      fields={cardConfig.fields}
      ageFormat={cardConfig.ageFormat}
      textAlign={cardConfig.textAlign}
      isRead={isRead}
      isPicked={isPicked}
      highlightState={isRead ? 'read' : isPicked ? 'picked' : 'none'}
      onInspect={onInspect}
      topLeftCoverAction={isOverlay ? pickedButton : undefined}
      bottomLeftCoverAction={!isOverlay ? pickedButton : undefined}
      priority={priority}
      fetchPriority={fetchPriority}
    />
  );
});

interface RecBookCardItemProps {
  book: Book;
  dataBookCard: string;
  activeProfile: ReturnType<typeof useLibraryData>['activeProfile'];
  profiles: ReturnType<typeof useLibraryData>['state']['profiles'];
  cardSize: BookCardSize;
  cardConfig: ReturnType<typeof resolveBookCardDisplayConfig>;
  targetRotation: RotationShelf | null;
  showQuickAdd: boolean;
  rankNumber?: number;
  customMetaLine: string | null;
  onInspect: (book: Book) => void;
  onQuickAdd: (rotation: RotationShelf, book: Book, e: React.MouseEvent) => void;
  priority: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

const RecBookCardItem = React.memo<RecBookCardItemProps>(({
  book,
  dataBookCard,
  activeProfile,
  profiles,
  cardSize,
  cardConfig,
  targetRotation,
  showQuickAdd,
  rankNumber,
  customMetaLine,
  onInspect,
  onQuickAdd,
  priority,
  fetchPriority,
}) => {
  const isOverlay = cardConfig.infoPlacement === 'overlay';
  const handleAdd = useCallback(
    (e: React.MouseEvent) => {
      if (targetRotation) onQuickAdd(targetRotation, book, e);
    },
    [targetRotation, book, onQuickAdd]
  );

  const addAction = useMemo(() => {
    if (!showQuickAdd || !targetRotation) return undefined;
    return (
      <button
        type="button"
        onClick={handleAdd}
        aria-label={`Add ${book.title} to ${targetRotation.title}`}
        title={`Add to ${targetRotation.title}`}
        className={
          isOverlay
            ? 'min-h-[36px] min-w-[36px] flex items-end justify-end cursor-pointer'
            : 'absolute -bottom-1 -right-1 z-20 min-h-[40px] min-w-[40px] flex items-end justify-end p-2 cursor-pointer'
        }
      >
        <span className="w-7 h-7 rounded-full bg-surface/95 hover:bg-primary hover:text-primary-fg border border-edge text-ink shadow-xs flex items-center justify-center transition-colors">
          <Icon name="plus" className="w-3.5 h-3.5" />
        </span>
      </button>
    );
  }, [showQuickAdd, targetRotation, isOverlay, book.title, handleAdd]);

  return (
    <BookCoverCard
      dataBookCard={dataBookCard}
      book={book}
      activeProfile={activeProfile}
      profiles={profiles}
      layout="carousel"
      size={cardSize}
      aspectRatio={cardConfig.aspectRatio}
      cornerStyle={cardConfig.coverCorners}
      infoPlacement={cardConfig.infoPlacement}
      cardFrame={cardConfig.cardFrame}
      showCoverOverlays={cardConfig.showCoverOverlays}
      showUsageAdorno={false}
      fields={cardConfig.fields}
      ageFormat={cardConfig.ageFormat}
      textAlign={cardConfig.textAlign}
      rankNumber={rankNumber}
      customMetaLine={customMetaLine}
      onInspect={onInspect}
      bottomRightCoverAction={addAction}
      priority={priority}
      fetchPriority={fetchPriority}
    />
  );
});

interface ExternalDiscoveryCardItemProps {
  candidate: BookCandidate;
  savedBook: Book | null;
  matchedStatus: string | null;
  keyPrefix: string;
  activeProfile: ReturnType<typeof useLibraryData>['activeProfile'];
  profiles: ReturnType<typeof useLibraryData>['state']['profiles'];
  cardSize: BookCardSize;
  cardConfig: ReturnType<typeof resolveBookCardDisplayConfig>;
  rankNumber?: number;
  customMetaLine: string | null;
  onInspectSavedBook: (bookId: string) => void;
  onSelectCandidate: (candidate: BookCandidate) => void;
  priority: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

const ExternalDiscoveryCardItem = React.memo<ExternalDiscoveryCardItemProps>(({
  candidate,
  savedBook,
  matchedStatus,
  keyPrefix,
  activeProfile,
  profiles,
  cardSize,
  cardConfig,
  rankNumber,
  customMetaLine,
  onInspectSavedBook,
  onSelectCandidate,
  priority,
  fetchPriority,
}) => {
  const previewBook: Book = useMemo(
    () =>
      savedBook || {
        ...candidate,
        id: `${keyPrefix}-${candidate.candidateKey}`,
        addedAt: '',
        collectionStatus: 'interested',
        condition: 'good',
        loved: false,
        owners: ['shared'],
        sources: candidate.sources || [],
        tags: candidate.tags || [],
      },
    [savedBook, candidate, keyPrefix]
  );

  const handleInspect = useCallback(() => {
    if (savedBook) {
      onInspectSavedBook(savedBook.id);
    } else {
      onSelectCandidate(candidate);
    }
  }, [savedBook, candidate, onInspectSavedBook, onSelectCandidate]);

  return (
    <BookCoverCard
      dataBookCard={`${keyPrefix}-${candidate.candidateKey}`}
      book={previewBook}
      activeProfile={activeProfile}
      profiles={profiles}
      layout="carousel"
      size={cardSize}
      aspectRatio={cardConfig.aspectRatio}
      cornerStyle={cardConfig.coverCorners}
      infoPlacement={cardConfig.infoPlacement}
      cardFrame={cardConfig.cardFrame}
      showCoverOverlays={Boolean(savedBook && matchedStatus !== 'interested')}
      showUsageAdorno={false}
      fields={cardConfig.fields}
      ageFormat={cardConfig.ageFormat}
      textAlign={cardConfig.textAlign}
      rankNumber={rankNumber}
      customMetaLine={customMetaLine}
      priority={priority}
      fetchPriority={fetchPriority}
      onInspect={handleInspect}
    />
  );
});

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

type ExternalDiscoveryItem = {
  candidate: BookCandidate;
  score: number;
  semanticScore: number;
  matchReasons: string[];
  savedBook?: Book | null;
};

type ExternalFeedState = {
  loading: boolean;
  loadingMore: boolean;
  loaded: boolean;
  page: number;
  hasMore: boolean;
  usedFlash?: boolean;
  engineUsed?: string;
  items: ExternalDiscoveryItem[];
};

type DiscoveryShelfDescriptor =
  | {
      key: string;
      kind: 'owned-rec';
      title: string;
      subtitle?: string;
      size: BookCardSize;
      items: Array<{ book: Book; matchReasons: string[] }>;
      targetRotation?: RotationShelf | null;
      anchorBook?: Book;
      actionType?: 'manage-rotation' | 'ai-picks';
      showQuickAdd?: boolean;
      badgeText?: string;
      ranked?: boolean;
      contextReason?: string;
    }
  | {
      key: string;
      kind: 'external-discovery';
      title: string;
      subtitle?: string;
      badgeText?: string;
      intent: string;
      topic?: string;
      anchorBookId?: string;
      language?: string;
      seriesName?: string;
      author?: string;
      size: BookCardSize;
      contextReason?: string;
      isPinned?: boolean;
    }
  | {
      key: string;
      kind: 'entity-hub';
      hubKind: HomeEntityHubKind;
      title: string;
      subtitle?: string;
      items: HomeEntityHubItem[];
      isPinned?: boolean;
    }
    | {
      key: string;
      kind: 'config-shelf';
      title: string;
      subtitle?: string;
      badgeText?: string;
      size: BookCardSize;
      hubLink?: HomeEntityHubItem;
      hasMoreItems?: boolean;
      items: Array<{ book: Book; matchReasons: string[] }>;
      targetRotation?: RotationShelf | null;
      anchorBook?: Book;
      actionType?: 'manage-rotation' | 'ai-picks';
      showQuickAdd?: boolean;
      ranked?: boolean;
      contextReason?: string;
    };

interface HomeViewProps {
  isActive?: boolean;
}

export const HomeView: React.FC<HomeViewProps> = ({ isActive = true }) => {
  const { state, store, catalogService, activeProfile, activeRotation, t } = useLibraryData();
  const { catalogBooks, clientConfig } = useCatalogData();
  const {
    navigate,
    getSavedRouteScroll,
    homeVisibleShelfCountRef,
    homeCarouselScrollRef,
    homeScrollAnchorRef,
  } = useNavigation();
  const {
    setRotationEditor,
    setInspectedBookId,
    openBookCandidate,
    setAiRecsModal,
    setIsSearchOpen,
    openTasteCalibration,
  } = useUIActions();
  const { rotationEditor, inspectedBookId } = useUIModals();

  // Keep expensive Home discovery shelves frozen while BookInspectorModal covers Home or
  // while Home is kept mounted offscreen during navigation to another route.
  const isCoveredByInspector = Boolean(inspectedBookId);
  const isFrozen = isCoveredByInspector || !isActive;
  const stableHomeBooksRef = useRef(state.books);
  const stableHomeRotationsRef = useRef(state.rotations);
  const stableHomeProfileRef = useRef(activeProfile);
  if (!isFrozen) {
    stableHomeBooksRef.current = state.books;
    stableHomeRotationsRef.current = state.rotations;
    stableHomeProfileRef.current = activeProfile;
  }
  const homeBooks = stableHomeBooksRef.current;
  const homeRotations = stableHomeRotationsRef.current;
  const homeActiveProfile = stableHomeProfileRef.current;
  const { badgePlacement, flushShape, badgeStyle, showPill, showBorder } = useCoverBadgeSettings();

  // Keep read-independent references (entity hubs, wishlist, taste count, external
  // discovery dedupe) completely unchanged when only `lastReadAt` / read lists flip.
  const structuralBooksRef = useRef<Book[]>(homeBooks);
  if (!didOnlyReadMetadataChange(structuralBooksRef.current, homeBooks)) {
    structuralBooksRef.current = homeBooks;
  }
  const structuralHomeBooks = structuralBooksRef.current;

  const structuralProfileRef = useRef(homeActiveProfile);
  if (!didOnlyProfileReadListsChange(structuralProfileRef.current, homeActiveProfile)) {
    structuralProfileRef.current = homeActiveProfile;
  }
  const structuralHomeProfile = structuralProfileRef.current;

  const structuralProfilesRef = useRef(state.profiles);
  if (
    structuralProfilesRef.current !== state.profiles &&
    (structuralProfilesRef.current.length !== state.profiles.length ||
      structuralProfilesRef.current.some(
        (prevProf, idx) => !didOnlyProfileReadListsChange(prevProf, state.profiles[idx])
      ))
  ) {
    structuralProfilesRef.current = state.profiles;
  }
  const structuralProfiles = structuralProfilesRef.current;

  // Debounce recommendation-engine updates (450ms + startTransition) when only
  // read/picked state changed so rapid Read clicks on the active rotation paint
  // instantaneously without fighting the 11+ recommendation engines.
  // Any structural change (add/delete/edit/love/rate/profile switch) syncs immediately.
  const [recSnapshot, setRecSnapshot] = useState<{
    books: Book[];
    rotations: RotationShelf[];
    profile: typeof homeActiveProfile;
  }>(() => ({
    books: homeBooks,
    rotations: homeRotations,
    profile: homeActiveProfile,
  }));
  const recTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const isSame =
      recSnapshot.books === homeBooks &&
      recSnapshot.rotations === homeRotations &&
      recSnapshot.profile === homeActiveProfile;
    if (isSame) return;

    const readOnlyBooks = didOnlyReadMetadataChange(recSnapshot.books, homeBooks);
    const readOnlyRotations = didOnlyRotationReadStateChange(
      recSnapshot.rotations,
      homeRotations
    );
    const readOnlyProfile = didOnlyProfileReadListsChange(
      recSnapshot.profile,
      homeActiveProfile
    );

    if (recTimerRef.current !== null) {
      window.clearTimeout(recTimerRef.current);
      recTimerRef.current = null;
    }

    if (readOnlyBooks && readOnlyRotations && readOnlyProfile) {
      recTimerRef.current = window.setTimeout(() => {
        recTimerRef.current = null;
        startTransition(() => {
          setRecSnapshot({
            books: homeBooks,
            rotations: homeRotations,
            profile: homeActiveProfile,
          });
        });
      }, 450);
      return;
    }

    startTransition(() => {
      setRecSnapshot({
        books: homeBooks,
        rotations: homeRotations,
        profile: homeActiveProfile,
      });
    });
  }, [homeBooks, homeRotations, homeActiveProfile, recSnapshot]);

  useEffect(() => {
    return () => {
      if (recTimerRef.current !== null) {
        window.clearTimeout(recTimerRef.current);
        recTimerRef.current = null;
      }
    };
  }, []);

  const deferredHomeBooks = recSnapshot.books;
  const deferredHomeRotations = recSnapshot.rotations;
  const deferredHomeActiveProfile = recSnapshot.profile;

  const isDesktop = useIsDesktop();
  const [sheetRotationId, setSheetRotationId] = useState<string | null>(null);
  const [editingShelfId, setEditingShelfId] = useState<string | null>(null);
  const [visibleShelfCount, setVisibleShelfCount] = useState(() =>
    Math.max(5, homeVisibleShelfCountRef.current || 5)
  );
  const [externalFeeds, setExternalFeeds] = useState<Record<string, ExternalFeedState>>({});
  const [directoryModal, setDirectoryModal] = useState<{
    isOpen: boolean;
    hubKind: HomeEntityHubKind | null;
    title: string;
    items: HomeEntityHubItem[];
  }>({ isOpen: false, hubKind: null, title: '', items: [] });
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const wasActiveRef = useRef(false);
  const sessionRefreshDecisionRef = useRef<{
    key: string;
    withinCooldown: boolean;
    markedQueried: boolean;
  } | null>(null);

  const [isReadingBarCollapsed, setIsReadingBarCollapsed] = useState(() => {
    if (isDesktop || typeof window === 'undefined') return false;
    return (window.scrollY || 0) > 110;
  });

  useEffect(() => {
    homeVisibleShelfCountRef.current = Math.max(5, visibleShelfCount);
  }, [visibleShelfCount, homeVisibleShelfCountRef]);

  useEffect(() => {
    if (!isActive) {
      setSheetRotationId(null);
      setEditingShelfId(null);
      setDirectoryModal({ isOpen: false, hubKind: null, title: '', items: [] });
    }
  }, [isActive]);

  useEffect(() => {
    if (!isActive || isDesktop || typeof window === 'undefined') {
      if (isDesktop) setIsReadingBarCollapsed(false);
      return;
    }
    let rafId: number | null = null;
    const sync = () => {
      rafId = null;
      const y = window.scrollY || 0;
      setIsReadingBarCollapsed((prev) => {
        if (!prev && y > 110) return true;
        if (prev && y < 48) return false;
        return prev;
      });
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isActive, isDesktop]);

  useLayoutEffect(() => {
    if (!isActive) {
      wasActiveRef.current = false;
      return;
    }
    if (wasActiveRef.current) return;
    wasActiveRef.current = true;

    const savedY = getSavedRouteScroll('home');
    const anchor = homeScrollAnchorRef.current;

    if (typeof window === 'undefined') {
      homeScrollAnchorRef.current = null;
      return;
    }

    let targetY = savedY > 0 ? savedY : 0;

    const scrollToTarget = () => {
      if (anchor?.shelfKey) {
        const shelfEl = document.querySelector(
          `[data-discovery-shelf="${anchor.shelfKey}"]`
        ) as HTMLElement | null;
        if (shelfEl) {
          const computedTop = Math.max(
            0,
            shelfEl.getBoundingClientRect().top + window.scrollY - anchor.offsetTop
          );
          targetY = computedTop;
          window.scrollTo({ top: computedTop, behavior: 'auto' });
          return true;
        }
      }
      if (savedY > 0) {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      }
      return false;
    };

    const usedAnchor = scrollToTarget();
    if (!isDesktop) {
      const effectiveY = savedY > 0 ? targetY : window.scrollY || 0;
      setIsReadingBarCollapsed(effectiveY > 110);
    }
    if (usedAnchor) {
      window.requestAnimationFrame(() => {
        scrollToTarget();
        homeScrollAnchorRef.current = null;
      });
    } else {
      homeScrollAnchorRef.current = null;
    }
  }, [isActive, isDesktop, getSavedRouteScroll, homeScrollAnchorRef]);

  const bookMap = useMemo(() => {
    return new Map(homeBooks.map((b: Book) => [b.id, b]));
  }, [homeBooks]);

  const activeRotations = useMemo(() => {
    if (!homeActiveProfile) return [];
    const list = homeRotations
      .filter((r) => r.profileId === homeActiveProfile.id && r.status === 'active')
      .slice()
      .sort((a, b) => {
        const aTime = new Date(a.activatedAt || a.updatedAt || a.createdAt || 0).getTime();
        const bTime = new Date(b.activatedAt || b.updatedAt || b.createdAt || 0).getTime();
        return bTime - aTime;
      });
    if (list.length === 0 && activeRotation) return [activeRotation];
    return list;
  }, [homeRotations, homeActiveProfile, activeRotation]);

  const primaryActiveRotation: RotationShelf | null = activeRotations[0] || null;

  const sheetRotation: RotationShelf | null = useMemo(() => {
    if (!sheetRotationId) return null;
    return homeRotations.find((r) => r.id === sheetRotationId) || null;
  }, [homeRotations, sheetRotationId]);

  useEffect(() => {
    if (sheetRotationId && !sheetRotation) {
      setSheetRotationId(null);
      setEditingShelfId(null);
    }
  }, [sheetRotationId, sheetRotation]);

  useEffect(() => {
    if (!sheetRotationId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingShelfId && !rotationEditor.modalMode) {
        setSheetRotationId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheetRotationId, editingShelfId, rotationEditor.modalMode]);

  const deferredBookMap = useMemo(() => {
    if (deferredHomeBooks === homeBooks) return bookMap;
    return new Map(deferredHomeBooks.map((b: Book) => [b.id, b]));
  }, [deferredHomeBooks, homeBooks, bookMap]);

  const deferredPrimaryActiveRotation: RotationShelf | null = useMemo(() => {
    if (
      deferredHomeRotations === homeRotations &&
      deferredHomeActiveProfile === homeActiveProfile
    ) {
      return primaryActiveRotation;
    }
    if (!deferredHomeActiveProfile) return null;
    const list = deferredHomeRotations
      .filter((r) => r.profileId === deferredHomeActiveProfile.id && r.status === 'active')
      .slice()
      .sort((a, b) => {
        const aTime = new Date(a.activatedAt || a.updatedAt || a.createdAt || 0).getTime();
        const bTime = new Date(b.activatedAt || b.updatedAt || b.createdAt || 0).getTime();
        return bTime - aTime;
      });
    return list[0] || null;
  }, [
    deferredHomeRotations,
    deferredHomeActiveProfile,
    homeRotations,
    homeActiveProfile,
    primaryActiveRotation,
  ]);

  // 1. Add to active rotation
  const rotationSuggestions = useMemo(() => {
    if (!deferredHomeActiveProfile || !deferredPrimaryActiveRotation) return [];
    return getRotationLibrarySuggestions({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotation: deferredPrimaryActiveRotation,
      rotations: deferredHomeRotations,
      weights: state.settings?.matchingWeights,
      limit: 12,
    });
  }, [
    deferredHomeBooks,
    deferredHomeActiveProfile,
    deferredPrimaryActiveRotation,
    deferredHomeRotations,
    state.settings?.matchingWeights,
  ]);

  // 2. Overall Suggested for [Profile]
  const recommendations = useMemo(() => {
    if (!deferredHomeActiveProfile) return [];
    return getProfileRecommendations({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      weights: state.settings?.matchingWeights,
      limit: 20,
    });
  }, [
    deferredHomeBooks,
    deferredHomeActiveProfile,
    deferredHomeRotations,
    state.settings?.matchingWeights,
  ]);

  // 3. Wind-down & Bedtime mood shelf (boosted up after 18:30)
  const bedtimeShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return [];
    return getBedtimeWindDownShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  // 4. Ready for a re-read (loved / high-rated not read in 30+ days)
  const rereadShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return [];
    return getReadyForRereadShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  // 5. Because you loved [Book]
  const lovedShelves = useMemo(() => {
    if (!deferredHomeActiveProfile) return [];
    return getLovedBookSimilarityShelves({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      weights: state.settings?.matchingWeights,
      maxAnchors: 2,
      itemsPerAnchor: 16,
      minItems: 1,
    });
  }, [
    deferredHomeBooks,
    deferredHomeActiveProfile,
    deferredHomeRotations,
    state.settings?.matchingWeights,
  ]);

  // 6. Because you like [Genre/Topic]
  const genreShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return null;
    return getFavoriteGenreRecommendationShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
      minItems: 2,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  const allPresets = useMemo(
    () => getAllRotationPresets(state),
    [state.customPresets, state.presetOverrides]
  );

  // 7. Seasonal / Holiday Preset Picks
  const seasonalShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return null;
    return getSeasonalPresetShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      presets: allPresets,
      limit: 18,
      minItems: 2,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations, allPresets]);

  // 8. Dusty Gems on Your Shelf (unrotated 3+ months)
  const dustyGemsShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return [];
    return getDustyGemsShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  // 9. More by [Author]
  const authorShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return null;
    return getMoreByAuthorShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
      minItems: 2,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  // 10. Multilingual shelf ("In [Language] Today")
  const languageShelf = useMemo(() => {
    if (!deferredHomeActiveProfile) return null;
    return getLanguageShelf({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      limit: 18,
      minItems: 2,
    });
  }, [deferredHomeBooks, deferredHomeActiveProfile, deferredHomeRotations]);

  // 11. From Your Wishlist (independent of read/lastReadAt toggles)
  const wishlistSpotlight = useMemo(() => {
    return getWishlistSpotlightShelf({
      books: structuralHomeBooks,
      profileId: structuralHomeProfile?.id,
      limit: 14,
    });
  }, [structuralHomeBooks, structuralHomeProfile?.id]);

  const discoverySettingsKey = JSON.stringify({
    profileId: structuralHomeProfile?.id || '',
    hasCatalog: catalogBooks.length > 0,
    pool: state.settings?.discoverySettings?.candidatePoolSize ?? 60,
    engine: state.settings?.discoverySettings?.embeddingEngine || 'gemini-with-fallback',
    flash: state.settings?.discoverySettings?.useFlashQueryExpansion !== false,
    recency: state.settings?.discoverySettings?.recencyPreference || 'modern',
    refreshHours: state.settings?.discoverySettings?.refreshIntervalHours ?? 24,
  });

  useEffect(() => {
    setExternalFeeds({});
    sessionRefreshDecisionRef.current = null;
  }, [discoverySettingsKey]);

  const filterHomeHubsByAge = Boolean(state.settings?.discoverySettings?.filterHomeHubsByAge);
  const homeHubClickScope = state.settings?.discoverySettings?.homeHubClickScope || 'all-books';
  const homeHubImageAspect = state.settings?.discoverySettings?.homeHubImageAspect;

  const { poolEntries, hubs } = useMemo(() => {
    return buildCatalogEntityHubs({
      userBooks: structuralHomeBooks,
      catalogBooks,
      clientConfig,
      profile: structuralHomeProfile,
      filterByAge: filterHomeHubsByAge,
      minBooks: 2,
    });
  }, [structuralHomeBooks, catalogBooks, clientConfig, structuralHomeProfile, filterHomeHubsByAge]);

  const configShelves = useMemo(() => {
    return evaluateClientConfigShelves({
      poolEntries,
      hubs,
      clientConfig,
      profile: structuralHomeProfile,
      discoverySettings: state.settings?.discoverySettings,
    });
  }, [poolEntries, hubs, clientConfig, structuralHomeProfile, state.settings?.discoverySettings]);

  const handleSelectEntityHub = (item: HomeEntityHubItem, shelfKey?: string) => {
    homeVisibleShelfCountRef.current = Math.max(5, visibleShelfCount);
    if (shelfKey && typeof document !== 'undefined') {
      const shelfEl = document.querySelector(`[data-discovery-shelf="${shelfKey}"]`);
      if (shelfEl) {
        const rect = shelfEl.getBoundingClientRect();
        homeScrollAnchorRef.current = {
          shelfKey,
          offsetTop: Math.max(16, Math.min(240, rect.top)),
        };
      } else {
        homeScrollAnchorRef.current = null;
      }
    } else {
      homeScrollAnchorRef.current = null;
    }
    const query: Record<string, string> = {
      hubKind: item.kind,
      hubId: item.id,
      hubName: item.name,
    };
    if (homeHubClickScope === 'target-age-only' && activeProfile) {
      query.hubAgeOnly = '1';
    }
    navigate('library', query);
  };

  const handleInspectBook = useCallback(
    (book: Book) => {
      setInspectedBookId(book.id);
    },
    [setInspectedBookId]
  );

  const discoveryShelves = useMemo<DiscoveryShelfDescriptor[]>(() => {
    return planHomeDiscoveryShelves({
      books: deferredHomeBooks,
      profile: deferredHomeActiveProfile,
      rotations: deferredHomeRotations,
      presets: allPresets,
      primaryActiveRotation: deferredPrimaryActiveRotation,
      rotationSuggestions,
      recommendations,
      lovedShelves,
      genreShelf,
      bedtimeShelf,
      dustyGemsShelf,
      rereadShelf,
      authorShelf,
      languageShelf,
      seasonalShelf,
      wishlistSpotlight,
      hubs,
      configShelves,
      discoverySettings: state.settings?.discoverySettings,
    }) as DiscoveryShelfDescriptor[];
  }, [
    deferredHomeBooks,
    deferredHomeRotations,
    allPresets,
    state.settings?.discoverySettings,
    deferredHomeActiveProfile,
    deferredPrimaryActiveRotation,
    rotationSuggestions,
    recommendations,
    lovedShelves,
    genreShelf,
    bedtimeShelf,
    dustyGemsShelf,
    rereadShelf,
    authorShelf,
    languageShelf,
    seasonalShelf,
    wishlistSpotlight,
    hubs,
    configShelves,
  ]);

  // Progressive scroll-based shelf reveal via IntersectionObserver
  useEffect(() => {
    if (!isActive || visibleShelfCount >= discoveryShelves.length) return;
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleShelfCount((prev) => Math.min(discoveryShelves.length, prev + 3));
        }
      },
      { rootMargin: '800px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isActive, visibleShelfCount, discoveryShelves.length]);

  const visibleShelves = useMemo(
    () => discoveryShelves.slice(0, visibleShelfCount),
    [discoveryShelves, visibleShelfCount]
  );

  // Lazy-load Two-Stage External Discovery shelves: prefer stored unreviewed Suggestions and honor per-profile cooldown
  useEffect(() => {
    if (isCoveredByInspector || !isActive) return;
    const refreshHours = state.settings?.discoverySettings?.refreshIntervalHours ?? 24;
    if (
      !sessionRefreshDecisionRef.current ||
      sessionRefreshDecisionRef.current.key !== discoverySettingsKey
    ) {
      const lastAutoQueryAt = homeActiveProfile?.id
        ? state.discoveryQueryStateByProfile?.[homeActiveProfile.id]?.lastAutoQueryAt
        : undefined;
      const parsedLast = lastAutoQueryAt ? Date.parse(lastAutoQueryAt) : NaN;
      const msSinceLast = Number.isFinite(parsedLast) ? Date.now() - parsedLast : Infinity;
      const withinCooldown =
        refreshHours < 0 || (refreshHours > 0 && msSinceLast < refreshHours * 3600 * 1000);
      sessionRefreshDecisionRef.current = {
        key: discoverySettingsKey,
        withinCooldown,
        markedQueried: false,
      };
    }

    const sessionDecision = sessionRefreshDecisionRef.current;
    const windowSlice = discoveryShelves.slice(
      0,
      Math.min(discoveryShelves.length, visibleShelfCount + 1)
    );

    const batchUpdates: Record<string, ExternalFeedState> = {};

    for (const shelf of windowSlice) {
      if (shelf.kind !== 'external-discovery') continue;
      const current = externalFeeds[shelf.key];
      if (current?.loading || current?.loaded) continue;

      const storedRanked = rankStoredSuggestionsForShelf({
        books: state.books,
        profile: activeProfile,
        shelfKey: shelf.key,
        intent: shelf.intent,
        topic: shelf.topic || '',
        seedBook: shelf.anchorBookId ? bookMap.get(shelf.anchorBookId) || null : null,
        seriesName: shelf.seriesName || '',
        author: shelf.author || '',
        language: shelf.language || '',
        recencyPreference: state.settings?.discoverySettings?.recencyPreference || 'modern',
        limit: 12,
      });

      if (sessionDecision.withinCooldown || storedRanked.totalAvailable >= 6) {
        const seedBookObj = shelf.anchorBookId ? bookMap.get(shelf.anchorBookId) || null : null;
        const catalogFallback =
          catalogBooks.length > 0 && storedRanked.items.length < 10
            ? rankCatalogRecordsForShelf({
                catalogRecords: catalogBooks,
                books: state.books,
                profile: activeProfile,
                intent: shelf.intent,
                topic: shelf.topic || '',
                seedBook: seedBookObj,
                seriesName: shelf.seriesName || '',
                author: shelf.author || '',
                language: shelf.language || '',
                recencyPreference: state.settings?.discoverySettings?.recencyPreference || 'modern',
                limit: 10,
              })
            : [];
        const seenLocalKeys = new Set<string>();
        const mergedLocalItems: ExternalDiscoveryItem[] = [];
        for (const it of [...storedRanked.items, ...catalogFallback]) {
          const k1 = it.candidate.isbn13 ? `isbn:${it.candidate.isbn13}` : '';
          const k2 = `ta:${it.candidate.title.toLowerCase()}`;
          if ((k1 && seenLocalKeys.has(k1)) || seenLocalKeys.has(k2)) continue;
          if (k1) seenLocalKeys.add(k1);
          seenLocalKeys.add(k2);
          mergedLocalItems.push(it);
          if (mergedLocalItems.length >= 12) break;
        }

        batchUpdates[shelf.key] = {
          loading: false,
          loadingMore: false,
          loaded: true,
          page: 0,
          hasMore: true,
          engineUsed: catalogFallback.length > 0 ? 'canonical-catalog' : 'local-stored',
          items: mergedLocalItems,
        };
        continue;
      }

      if (!sessionDecision.markedQueried && activeProfile?.id) {
        sessionDecision.markedQueried = true;
        void store.markProfileDiscoveryQueried(activeProfile.id);
      }

      batchUpdates[shelf.key] = {
        loading: true,
        loadingMore: false,
        loaded: false,
        page: 1,
        hasMore: true,
        items: current?.items || [],
      };

      void store
        .runHomeDiscoveryShelfQuery({
          catalogService,
          shelfKey: shelf.key,
          title: shelf.title,
          intent: shelf.intent,
          topic: shelf.topic || '',
          anchorBookId: shelf.anchorBookId || '',
          language: shelf.language || '',
          seriesName: shelf.seriesName || '',
          author: shelf.author || '',
          page: 1,
          limit: 12,
        })
        .then((res) => {
          setExternalFeeds((prev) => ({
            ...prev,
            [shelf.key]: {
              loading: false,
              loadingMore: false,
              loaded: true,
              page: 1,
              hasMore: res.hasMore,
              usedFlash: res.usedFlash,
              engineUsed: res.engineUsed,
              items: res.items,
            },
          }));
        })
        .catch(() => {
          const fallbackCatalog =
            catalogBooks.length > 0
              ? rankCatalogRecordsForShelf({
                  catalogRecords: catalogBooks,
                  books: state.books,
                  profile: activeProfile,
                  intent: shelf.intent,
                  topic: shelf.topic || '',
                  seedBook: shelf.anchorBookId ? bookMap.get(shelf.anchorBookId) || null : null,
                  seriesName: shelf.seriesName || '',
                  author: shelf.author || '',
                  language: shelf.language || '',
                  limit: 10,
                })
              : [];
          setExternalFeeds((prev) => ({
            ...prev,
            [shelf.key]: {
              loading: false,
              loadingMore: false,
              loaded: true,
              page: 1,
              hasMore: false,
              items:
                storedRanked.items.length > 0
                  ? storedRanked.items
                  : fallbackCatalog.length > 0
                    ? fallbackCatalog
                    : prev[shelf.key]?.items || [],
            },
          }));
        });
    }

    const batchKeys = Object.keys(batchUpdates);
    if (batchKeys.length > 0) {
      setExternalFeeds((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const k of batchKeys) {
          if (prev[k]?.loading || prev[k]?.loaded) continue;
          next[k] = batchUpdates[k];
          changed = true;
        }
        return changed ? next : prev;
      });
    }
  }, [
    isActive,
    isCoveredByInspector,
    discoveryShelves,
    visibleShelfCount,
    catalogService,
    store,
    externalFeeds,
    discoverySettingsKey,
    deferredHomeActiveProfile,
    deferredBookMap,
    deferredHomeBooks,
    catalogBooks,
    state.settings?.discoverySettings?.recencyPreference,
    state.settings?.discoverySettings?.refreshIntervalHours,
    state.discoveryQueryStateByProfile,
  ]);

  const handleQueryMoreForShelf = async (shelf: DiscoveryShelfDescriptor) => {
    if (shelf.kind === 'entity-hub' || shelf.kind === 'config-shelf') return;
    const current = externalFeeds[shelf.key];
    if (current?.loading || current?.loadingMore) return;
    const nextPage = current?.loaded ? current.page + 1 : 1;

    setExternalFeeds((prev) => ({
      ...prev,
      [shelf.key]: {
        loading: !prev[shelf.key]?.loaded,
        loadingMore: Boolean(prev[shelf.key]?.loaded),
        loaded: Boolean(prev[shelf.key]?.loaded),
        page: prev[shelf.key]?.page || 1,
        hasMore: prev[shelf.key]?.hasMore ?? true,
        items: prev[shelf.key]?.items || [],
      },
    }));

    const querySpec =
      shelf.kind === 'external-discovery'
        ? {
            intent: shelf.intent,
            topic: shelf.topic || '',
            anchorBookId: shelf.anchorBookId || '',
            language: shelf.language || '',
            seriesName: shelf.seriesName || '',
            author: shelf.author || '',
          }
        : shelf.anchorBook
          ? {
              intent: 'similar',
              topic: getBookTagSlugs(shelf.anchorBook)[0] || '',
              anchorBookId: shelf.anchorBook.id,
              language: '',
              seriesName: getBookSeriesName(shelf.anchorBook) || '',
              author: shelf.anchorBook.authors?.[0] || '',
            }
          : shelf.key === 'mood-bedtime'
            ? { intent: 'bedtime', topic: 'bedtime', anchorBookId: '', language: '', seriesName: '', author: '' }
            : {
                intent: 'profile',
                topic:
                  getBookTagSlugs(shelf.items[0]?.book)[0] ||
                  activeProfile?.favoriteTopics?.[0] ||
                  '',
                anchorBookId: '',
                language: '',
                seriesName: '',
                author: '',
              };

    try {
      const res = await store.runHomeDiscoveryShelfQuery({
        catalogService,
        shelfKey: shelf.key,
        title: shelf.title,
        ...querySpec,
        page: nextPage,
        limit: 10,
      });

      let addedCount = 0;
      setExternalFeeds((prev) => {
        const existingItems = prev[shelf.key]?.items || [];
        const seenKeys = new Set(
          existingItems.flatMap((it) =>
            [it.candidate.candidateKey, it.candidate.isbn13 ? `isbn:${it.candidate.isbn13}` : ''].filter(
              Boolean
            )
          )
        );
        const fresh = res.items.filter((it) => {
          const k1 = it.candidate.candidateKey;
          const k2 = it.candidate.isbn13 ? `isbn:${it.candidate.isbn13}` : '';
          if (seenKeys.has(k1) || (k2 && seenKeys.has(k2))) return false;
          seenKeys.add(k1);
          if (k2) seenKeys.add(k2);
          return true;
        });
        addedCount = fresh.length;
        return {
          ...prev,
          [shelf.key]: {
            loading: false,
            loadingMore: false,
            loaded: true,
            page: nextPage,
            hasMore: res.hasMore && fresh.length > 0,
            usedFlash: res.usedFlash,
            engineUsed: res.engineUsed,
            items: [...existingItems, ...fresh],
          },
        };
      });

      if (res.allFetchedCount > 0) {
        store.notify(
          addedCount > 0
            ? `Found ${addedCount} more ${addedCount === 1 ? 'book' : 'books'} (queried ${res.allFetchedCount} candidates).`
            : `All ${res.allFetchedCount} candidates saved to Discovery.`,
          'info'
        );
      } else {
        store.notify('No additional matching books found for this shelf.', 'info');
      }
    } catch (err) {
      setExternalFeeds((prev) => ({
        ...prev,
        [shelf.key]: {
          ...(prev[shelf.key] || { items: [], page: 1 }),
          loading: false,
          loadingMore: false,
          loaded: true,
          hasMore: false,
        },
      }));
      store.notify(err instanceof Error ? err.message : 'Unable to query more books right now.', 'error');
    }
  };

  // Deduplicate external discovery rows across shelves & filter out discarded/owned books live
  const dedupedExternalDiscoveryItems = useMemo(() => {
    const result: Record<string, ExternalDiscoveryItem[]> = {};
    const seenKeys = new Set<string>();
    const normalizeTA = (title: string, author?: string) => {
      const tNorm = String(title || '')
        .toLowerCase()
        .split(/[:—–(]/)[0]
        .replace(/[^a-z0-9]+/g, '');
      const aNorm = String(author || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      return tNorm ? `${tNorm}|${aNorm}` : '';
    };

    for (const shelf of discoveryShelves) {
      const items = externalFeeds[shelf.key]?.items || [];
      if (items.length === 0) {
        result[shelf.key] = [];
        continue;
      }
      const unique: ExternalDiscoveryItem[] = [];
      for (const entry of items) {
        const cand = entry.candidate;
        const matchInfo = matchCandidateInLibrary(
          cand,
          structuralHomeBooks,
          structuralHomeProfile?.id
        );
        if (matchInfo.isDiscarded || matchInfo.alreadyInLibrary) continue;
        if (isBookDiscardedForProfile(matchInfo.matchedBook, structuralHomeProfile?.id)) continue;

        const taKey = normalizeTA(cand.title, cand.authors?.[0]);
        const keys = [
          cand.candidateKey,
          cand.isbn13 ? `isbn:${cand.isbn13}` : '',
          taKey ? `ta:${taKey}` : '',
        ].filter(Boolean);
        if (keys.some((k) => seenKeys.has(k))) continue;
        keys.forEach((k) => seenKeys.add(k));
        unique.push({
          ...entry,
          savedBook: matchInfo.matchedBook || entry.savedBook || null,
        });
      }
      result[shelf.key] = unique;
    }
    return result;
  }, [discoveryShelves, externalFeeds, structuralHomeBooks, structuralHomeProfile?.id]);

  const wishlistCount = useMemo(() => {
    return structuralHomeBooks.filter(
      (b) =>
        normalizeCollectionStatus(b.collectionStatus) === 'wishlist' &&
        !isBookDiscardedForProfile(b, structuralHomeProfile?.id)
    ).length;
  }, [structuralHomeBooks, structuralHomeProfile?.id]);

  const tasteCount = useMemo(() => {
    if (!structuralHomeProfile || structuralHomeBooks.length === 0) return 0;
    const pid = structuralHomeProfile.id;
    return structuralHomeBooks.filter((b) => {
      const isOwnerOrShared =
        !Array.isArray(b.owners) ||
        b.owners.length === 0 ||
        b.owners.includes(pid) ||
        b.owners.includes('shared');
      const hasRating = Boolean(b.userRatings && typeof b.userRatings[pid] === 'number');
      const isLoved = isBookLovedForProfile(b, pid);
      const isWishlist =
        normalizeCollectionStatus(b.collectionStatus) === 'wishlist' && isOwnerOrShared;
      const isDisliked =
        Array.isArray(b.discardedByProfileIds) && b.discardedByProfileIds.includes(pid);
      return hasRating || isLoved || isWishlist || isDisliked;
    }).length;
  }, [structuralHomeBooks, structuralHomeProfile]);

  const currentReadingBook: Book | null = useMemo(() => {
    const readingIds = homeActiveProfile?.currentlyReadingBookIds;
    if (!Array.isArray(readingIds) || readingIds.length === 0) return null;
    for (let i = readingIds.length - 1; i >= 0; i -= 1) {
      const candidate = bookMap.get(readingIds[i]);
      if (candidate) return candidate;
    }
    return null;
  }, [homeActiveProfile?.currentlyReadingBookIds, bookMap]);

  const lastReadBook: Book | null = useMemo(() => {
    if (currentReadingBook) return null;
    const historyIds = homeActiveProfile?.readHistoryBookIds;
    if (!Array.isArray(historyIds) || historyIds.length === 0) return null;
    let bestBook: Book | null = null;
    let bestTime = -1;
    for (let i = historyIds.length - 1; i >= 0; i -= 1) {
      const candidate = bookMap.get(historyIds[i]);
      if (!candidate) continue;
      const ms = candidate.lastReadAt ? Date.parse(candidate.lastReadAt) : NaN;
      const validMs = Number.isFinite(ms) ? ms : 0;
      if (!bestBook || validMs > bestTime) {
        bestBook = candidate;
        bestTime = validMs;
      }
    }
    return bestBook;
  }, [currentReadingBook, homeActiveProfile?.readHistoryBookIds, bookMap]);

  const bottomBarBook = currentReadingBook || lastReadBook;
  const isBottomBarFinished = !currentReadingBook && Boolean(lastReadBook);

  const handleTogglePicked = useCallback(
    async (rotationId: string, bookId: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      await store.toggleRotationBookPicked(rotationId, bookId);
    },
    [store]
  );

  const handleQuickAddToRotation = useCallback(
    async (targetRotation: RotationShelf, book: Book, e: React.MouseEvent) => {
      e.stopPropagation();
      await store.addBooksToRotationManual(targetRotation.id, [book.id]);
      store.notify(`Added "${book.title}" to "${targetRotation.title}"!`, 'success');
    },
    [store]
  );

  const handleToggleBottomBarRead = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!bottomBarBook) return;
    if (isBottomBarFinished) {
      await store.setProfileBookReadingStatus(activeProfile?.id, bottomBarBook.id, 'reading');
      store.notify(`Marked "${bottomBarBook.title}" as currently reading`, 'info');
    } else {
      await store.setProfileBookReadingStatus(activeProfile?.id, bottomBarBook.id, 'read');
      store.notify(`Marked "${bottomBarBook.title}" as read!`, 'success');
    }
  };

  const [optimisticBottomBarLoved, setOptimisticBottomBarLoved] = useState<{
    bookId: string;
    profileId: string;
    value: boolean;
  } | null>(null);
  const bottomBarLovedTimerRef = useRef<number | null>(null);
  const pendingBottomBarLovedRef = useRef<{
    bookId: string;
    profileId: string;
    value: boolean;
  } | null>(null);
  const activeProfileIdForLove = activeProfile?.id || '';
  const isBottomBarLovedActual = isBookLovedForProfile(bottomBarBook, activeProfileIdForLove);
  const isBottomBarLovedDisplay =
    bottomBarBook &&
    optimisticBottomBarLoved &&
    optimisticBottomBarLoved.bookId === bottomBarBook.id &&
    optimisticBottomBarLoved.profileId === activeProfileIdForLove
      ? optimisticBottomBarLoved.value
      : isBottomBarLovedActual;

  useEffect(() => {
    const pending = pendingBottomBarLovedRef.current;
    if (
      pending &&
      (!bottomBarBook ||
        pending.bookId !== bottomBarBook.id ||
        pending.profileId !== activeProfileIdForLove)
    ) {
      if (bottomBarLovedTimerRef.current !== null) {
        window.clearTimeout(bottomBarLovedTimerRef.current);
        bottomBarLovedTimerRef.current = null;
      }
      pendingBottomBarLovedRef.current = null;
      void store.toggleBookLoved(pending.bookId, pending.value, pending.profileId || undefined);
      setOptimisticBottomBarLoved(null);
      return;
    }
    if (!pending) {
      setOptimisticBottomBarLoved((prev) =>
        prev &&
        (!bottomBarBook ||
          prev.bookId !== bottomBarBook.id ||
          prev.profileId !== activeProfileIdForLove ||
          prev.value === isBottomBarLovedActual)
          ? null
          : prev
      );
    }
  }, [bottomBarBook?.id, isBottomBarLovedActual, activeProfileIdForLove, store]);

  useEffect(() => {
    return () => {
      if (bottomBarLovedTimerRef.current !== null) {
        window.clearTimeout(bottomBarLovedTimerRef.current);
        bottomBarLovedTimerRef.current = null;
      }
      const pending = pendingBottomBarLovedRef.current;
      if (pending) {
        pendingBottomBarLovedRef.current = null;
        void store.toggleBookLoved(pending.bookId, pending.value, pending.profileId || undefined);
      }
    };
  }, [store]);

  const handleToggleCurrentBookLoved = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!bottomBarBook) return;
    const nextLoved = !isBottomBarLovedDisplay;
    setOptimisticBottomBarLoved({
      bookId: bottomBarBook.id,
      profileId: activeProfileIdForLove,
      value: nextLoved,
    });
    pendingBottomBarLovedRef.current = {
      bookId: bottomBarBook.id,
      profileId: activeProfileIdForLove,
      value: nextLoved,
    };
    if (bottomBarLovedTimerRef.current !== null) {
      window.clearTimeout(bottomBarLovedTimerRef.current);
    }
    bottomBarLovedTimerRef.current = window.setTimeout(() => {
      bottomBarLovedTimerRef.current = null;
      const pending = pendingBottomBarLovedRef.current;
      if (!pending) return;
      pendingBottomBarLovedRef.current = null;
      void store
        .toggleBookLoved(pending.bookId, pending.value, pending.profileId || undefined)
        .catch((err) => {
          setOptimisticBottomBarLoved(null);
          store.notify(err instanceof Error ? err.message : String(err), 'error');
        });
    }, 180);
  };

  const handleOpenExternalCandidate = useCallback(
    (candidate: BookCandidate) => {
      void openBookCandidate(candidate).catch((err) => {
        store.notify(err instanceof Error ? err.message : String(err), 'error');
      });
    },
    [openBookCandidate, store]
  );

  const bottomNavStyle = state.settings?.bottomNavStyle === 'full' ? 'full' : 'floating';
  const useRotationCard = (state.settings?.homeActiveRotationStyle || 'card') === 'card';
  const useRotationProgressLine =
    (state.settings?.homeActiveRotationProgressStyle || 'line') === 'line';
  const shelfCardConfig = useMemo(
    () => resolveBookCardDisplayConfig(state.settings, 'homeShelf'),
    [state.settings]
  );
  const suggestedCardConfig = useMemo(
    () => resolveBookCardDisplayConfig(state.settings, 'homeSuggested'),
    [state.settings]
  );
  const coverAspectRatio = shelfCardConfig.aspectRatio;

  const renderShelfBookCard = (
    book: Book,
    rotation: RotationShelf,
    isCarouselItem: boolean,
    priority = true,
    fetchPriority?: 'high' | 'low' | 'auto'
  ) => (
    <ShelfBookCardItem
      key={`${rotation.id}-${book.id}`}
      book={book}
      rotationId={rotation.id}
      activeProfile={activeProfile}
      profiles={state.profiles}
      isCarouselItem={isCarouselItem}
      cardConfig={shelfCardConfig}
      isRead={(rotation.completedBookIds || []).includes(book.id)}
      isPicked={(rotation.pickedBookIds || []).includes(book.id)}
      isReadPreviously={Boolean(activeProfile?.readHistoryBookIds?.includes(book.id))}
      badgePlacement={badgePlacement}
      flushShape={flushShape}
      showPill={showPill}
      showBorder={showBorder}
      badgeStyle={badgeStyle}
      onTogglePicked={handleTogglePicked}
      onInspect={handleInspectBook}
      priority={priority}
      fetchPriority={fetchPriority}
    />
  );

  const buildSuggestionMetaLine = (
    ownershipLabel: string | null,
    rawReason: string,
    shelfTitle?: string,
    shelfSubtitle?: string
  ): string | null => {
    const hints = Array.isArray(suggestedCardConfig.suggestionHint)
      ? suggestedCardConfig.suggestionHint
      : [];
    const showOwnership = hints.includes('ownership');
    const showReason = hints.includes('reason');
    if (!showOwnership && !showReason) return null;
    if (showOwnership && !showReason) return ownershipLabel || null;

    const cleanReason = String(rawReason || '').trim();
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const rNorm = norm(cleanReason);
    const tNorm = norm(shelfTitle || '');
    const sNorm = norm(shelfSubtitle || '');
    const isRedundant =
      !rNorm ||
      rNorm === 'bunko catalog' ||
      rNorm === 'in catalog' ||
      rNorm === 'new pick' ||
      (tNorm && (rNorm === tNorm || tNorm.includes(rNorm) || rNorm.includes(tNorm))) ||
      (sNorm && (rNorm === sNorm || sNorm.includes(rNorm) || rNorm.includes(sNorm)));
    const meaningfulReason = isRedundant ? '' : cleanReason;

    if (!showOwnership) {
      return meaningfulReason || null;
    }
    if (ownershipLabel && meaningfulReason) {
      return meaningfulReason.toLowerCase().includes(ownershipLabel.toLowerCase())
        ? meaningfulReason
        : `${ownershipLabel} · ${meaningfulReason}`;
    }
    return meaningfulReason || ownershipLabel || null;
  };

  const renderRecCoverCard = (
    book: Book,
    matchReasons: string[],
    keyPrefix: string,
    cardSize: BookCardSize,
    targetRotation: RotationShelf | null = null,
    rankNumber?: number,
    showQuickAdd = false,
    priority = false,
    fetchPriority?: 'high' | 'low' | 'auto',
    shelfTitle?: string,
    shelfSubtitle?: string
  ) => {
    const colStatus = normalizeCollectionStatus(book.collectionStatus);
    const ownershipLabel =
      colStatus === 'wishlist'
        ? 'On Wishlist'
        : colStatus === 'library'
          ? 'On Loan'
          : colStatus === 'interested'
            ? null
            : 'Owned';
    const recMetaLine = buildSuggestionMetaLine(
      ownershipLabel,
      matchReasons[0] || '',
      shelfTitle,
      shelfSubtitle
    );

    return (
      <RecBookCardItem
        key={`${keyPrefix}-${book.id}`}
        dataBookCard={`${keyPrefix}-${book.id}`}
        book={book}
        activeProfile={structuralHomeProfile}
        profiles={structuralProfiles}
        cardSize={cardSize}
        cardConfig={suggestedCardConfig}
        targetRotation={targetRotation}
        showQuickAdd={showQuickAdd}
        rankNumber={rankNumber}
        customMetaLine={recMetaLine}
        onInspect={handleInspectBook}
        onQuickAdd={handleQuickAddToRotation}
        priority={priority}
        fetchPriority={fetchPriority}
      />
    );
  };

  const renderExternalDiscoveryCard = (
    entry: ExternalDiscoveryItem,
    keyPrefix: string,
    cardSize: BookCardSize,
    rankNumber?: number,
    priority = false,
    fetchPriority?: 'high' | 'low' | 'auto',
    shelfTitle?: string,
    shelfSubtitle?: string
  ) => {
    const { candidate, matchReasons, savedBook } = entry;
    const matchedBook = savedBook || null;
    const matchedStatus = matchedBook
      ? normalizeCollectionStatus(matchedBook.collectionStatus)
      : null;

    const ownershipLabel =
      matchedBook && matchedStatus && matchedStatus !== 'interested'
        ? matchedStatus === 'wishlist'
          ? 'On Wishlist'
          : matchedStatus === 'library'
            ? 'On Loan'
            : `${formatCollectionStatus(matchedBook.collectionStatus)}`
        : null;
    const metaHint = buildSuggestionMetaLine(
      ownershipLabel,
      matchReasons?.[0] || '',
      shelfTitle,
      shelfSubtitle
    );

    return (
      <ExternalDiscoveryCardItem
        key={`${keyPrefix}-${candidate.candidateKey}`}
        candidate={candidate}
        savedBook={matchedBook}
        matchedStatus={matchedStatus}
        keyPrefix={keyPrefix}
        activeProfile={structuralHomeProfile}
        profiles={structuralProfiles}
        cardSize={cardSize}
        cardConfig={suggestedCardConfig}
        rankNumber={rankNumber}
        customMetaLine={metaHint}
        onInspectSavedBook={setInspectedBookId}
        onSelectCandidate={handleOpenExternalCandidate}
        priority={priority}
        fetchPriority={fetchPriority}
      />
    );
  };

  const renderQueryMoreBooksTile = (
    shelf: Extract<DiscoveryShelfDescriptor, { kind: 'owned-rec' | 'external-discovery' }>,
    isLoadingMore: boolean,
    hasLoadedBefore: boolean
  ) => {
    const widthTokens = getBookCardWidthTokens(
      shelf.size,
      suggestedCardConfig.customWidth,
      suggestedCardConfig.infoPlacement
    );
    const sizeTier = widthTokens.effectiveTier;
    const isCoverOnly = suggestedCardConfig.infoPlacement === 'cover-only';
    const isOverlay = suggestedCardConfig.infoPlacement === 'overlay';
    const isBorderless = suggestedCardConfig.cardFrame === 'borderless' || isCoverOnly;
    const isFullBleed = !isCoverOnly && !isOverlay && suggestedCardConfig.cardFrame === 'full-bleed';
    const coverAspectClass =
      suggestedCardConfig.aspectRatio === 'portrait' ? 'aspect-[3/4]' : 'aspect-square';
    const cardPaddingClass =
      !isBorderless && !isOverlay && !isFullBleed
        ? sizeTier === 'compact'
          ? 'p-1.5 sm:p-2'
          : sizeTier === 'large'
            ? 'p-3 sm:p-3.5'
            : 'p-2 sm:p-2.5'
        : '';
    const outerTileClass = isCoverOnly
      ? 'group isolate relative min-w-0 transition-transform lr-book-slide-card'
      : isOverlay
        ? isBorderless
          ? 'group isolate relative flex flex-col min-w-0 rounded-[var(--radius-cover)] overflow-hidden lr-cover-shadow transition-shadow lr-book-slide-card'
          : 'group isolate relative flex flex-col min-w-0 rounded-[var(--radius-cover)] overflow-hidden bg-surface-subtle border border-edge hover:border-secondary lr-card transition-[border-color,box-shadow] lr-book-slide-card'
        : isBorderless
          ? 'group isolate flex flex-col justify-between min-w-0 transition-transform lr-book-slide-card'
          : isFullBleed
            ? 'group isolate flex flex-col justify-between min-w-0 rounded-[var(--radius-card)] overflow-hidden bg-surface border border-edge hover:border-secondary p-0 lr-card transition-[border-color,box-shadow] lr-book-slide-card'
            : `group isolate flex flex-col justify-between min-w-0 rounded-[var(--radius-card)] bg-surface border border-edge hover:border-secondary ${cardPaddingClass} lr-card transition-[border-color,box-shadow] lr-book-slide-card`;
    const ctaTitle = isLoadingMore
      ? 'Querying...'
      : hasLoadedBefore || shelf.kind === 'external-discovery'
        ? 'Query more books'
        : 'Discover more online';

    return (
      <article
        key={`${shelf.key}-query-more`}
        data-book-card={`${shelf.key}-query-more`}
        data-card-frame={isBorderless ? 'borderless' : isFullBleed ? 'full-bleed' : 'framed'}
        style={
          {
            '--lr-card-min-sm': `${widthTokens.sm}px`,
            '--lr-card-min-lg': `${widthTokens.lg}px`,
          } as React.CSSProperties
        }
        className={outerTileClass}
      >
        <button
          type="button"
          data-action="query-more-books"
          data-shelf-key={shelf.key}
          disabled={isLoadingMore}
          onClick={() => void handleQueryMoreForShelf(shelf)}
          aria-label={`Query more books for ${shelf.title}`}
          className={`relative block w-full ${coverAspectClass} ${
            isFullBleed
              ? 'rounded-none border-0 border-b border-dashed border-edge'
              : 'rounded-[var(--radius-cover)] border border-dashed border-edge'
          } hover:border-primary/65 bg-surface-subtle/75 hover:bg-surface-elevated p-2.5 flex flex-col items-center justify-center text-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer`}
        >
          <span className="w-9 h-9 rounded-full bg-surface border border-edge text-primary flex items-center justify-center shadow-2xs">
            <Icon
              name={isLoadingMore ? 'refresh' : 'sparkles'}
              className={`w-4 h-4 ${isLoadingMore ? 'animate-spin' : ''}`}
            />
          </span>
          {(isCoverOnly || isOverlay) && (
            <>
              <span className="text-xs font-semibold text-ink leading-tight">{ctaTitle}</span>
              <span className="text-[10px] text-ink-muted leading-tight line-clamp-2">
                {isLoadingMore ? 'Ranking fresh matches' : 'Save & rank new picks'}
              </span>
            </>
          )}
        </button>

        {suggestedCardConfig.infoPlacement === 'below' && (
          <button
            type="button"
            disabled={isLoadingMore}
            onClick={() => void handleQueryMoreForShelf(shelf)}
            className={`${
              isFullBleed
                ? sizeTier === 'compact'
                  ? 'px-2 pt-1.5 pb-2'
                  : sizeTier === 'large'
                    ? 'px-3 pt-2.5 pb-3'
                    : 'px-2.5 pt-2 pb-2.5'
                : `mt-1.5 ${isBorderless ? 'px-0 pb-0' : 'px-0.5 pb-0.5'}`
            } text-left min-w-0 flex-1 flex flex-col justify-between ${
              isFullBleed ? 'rounded-none' : 'rounded'
            } cursor-pointer disabled:opacity-60`}
          >
            <div className="min-w-0 w-full">
              <p className="font-sans text-[11px] sm:text-xs font-semibold text-ink leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                {ctaTitle}
              </p>
              <p className="text-[11px] text-ink-secondary truncate leading-tight mt-0.5">
                {isLoadingMore ? 'Ranking matches…' : 'Open Library & Google'}
              </p>
            </div>
            <div
              className={`mt-1 pt-1 border-t ${
                isBorderless ? 'border-edge-subtle/60' : 'border-edge-subtle'
              } w-full min-w-0`}
            >
              <p className="text-[10px] font-semibold text-primary truncate leading-tight">
                {isLoadingMore ? 'Fetching books' : 'Saves to Discovery'}
              </p>
            </div>
          </button>
        )}
      </article>
    );
  };

  return (
    <div className={`space-y-4 sm:space-y-6 text-left ${bottomBarBook ? 'pb-28' : 'pb-6'}`}>
      {/* Section 0: Active Rotations (Distinct card container or seamless inline; click card/header -> Rotations view) */}
      {activeRotations.length > 0 ? (
        <section aria-labelledby="active-rotations-section-heading" className="space-y-4 sm:space-y-5">
          {activeRotations.length > 1 && (
            <div className="flex items-center justify-between gap-2">
              <span
                id="active-rotations-section-heading"
                className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted"
              >
                Active Rotations ({activeRotations.length})
              </span>
              <button
                type="button"
                onClick={() => navigate('rotations')}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>{t('home.allShelves')}</span>
                <Icon name="chevronRight" className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-4 sm:space-y-6">
            {activeRotations.map((rot, idx) => {
              const rotBooks = rot.bookIds
                .map((id: string) => bookMap.get(id))
                .filter((b): b is Book => Boolean(b));
              const completedCount = rot.completedBookIds.filter((id) =>
                rot.bookIds.includes(id)
              ).length;
              const progressPct =
                rotBooks.length > 0 ? Math.round((completedCount / rotBooks.length) * 100) : 0;
              const sched = activeProfile ? computeRotationSchedule(rot, activeProfile) : null;
              const isOverdue = Boolean(sched?.isDue && sched.daysOverdue > 0);
              const isDueToday = Boolean(sched?.isDue && sched.daysOverdue === 0);
              const isDueSoon = Boolean(!sched?.isDue && sched?.isDueSoon);
              const isWarning = isDueToday || isDueSoon;
              const dueTagLabel = isOverdue
                ? `${sched!.daysOverdue}d overdue`
                : isDueToday
                  ? 'Swap today'
                  : isDueSoon
                    ? `Due ${sched!.countdownLabel}`
                    : null;
              const dotClass = isOverdue
                ? 'bg-danger ring-4 ring-danger/20'
                : isWarning
                  ? 'bg-warning ring-4 ring-warning/20'
                  : 'bg-success ring-4 ring-success/15';
              const dueTagClass = isOverdue
                ? 'bg-danger/12 text-danger border border-danger/30'
                : 'bg-warning/15 text-warning border border-warning/35';
              const scheduleDateRange = sched
                ? `Set ${sched.startedDateLabel} · Swap ${sched.dueDateLabel}`
                : '';

              const handleCardBackgroundClick = (e: React.MouseEvent<HTMLDivElement>) => {
                if (!useRotationCard) return;
                const target = e.target as HTMLElement | null;
                if (target?.closest('button, a, input, select, textarea, [data-no-card-nav="true"]')) {
                  return;
                }
                setSheetRotationId(rot.id);
              };

              return (
                <div
                  key={rot.id}
                  data-home-active-rotation={rot.id}
                  data-home-rotation-style={useRotationCard ? 'card' : 'seamless'}
                  onClick={handleCardBackgroundClick}
                  className={
                    useRotationCard
                      ? 'rounded-2xl bg-surface border border-edge lr-card p-3.5 sm:p-5 space-y-3 sm:space-y-4 transition-colors hover:border-primary/45 cursor-pointer'
                      : 'space-y-2.5 sm:space-y-3'
                  }
                >
                  <button
                    type="button"
                    data-action="open-home-rotation-sheet"
                    data-home-progress-style={useRotationProgressLine ? 'line' : 'corner'}
                    onClick={() => setSheetRotationId(rot.id)}
                    aria-label={`Open ${rot.title} details (${completedCount} of ${rotBooks.length} read, ${progressPct}%${dueTagLabel ? `, ${dueTagLabel}` : ''})`}
                    className={
                      useRotationCard
                        ? `group w-full text-left ${
                            useRotationProgressLine
                              ? 'relative flex flex-col gap-1.5 pb-2.5 sm:pb-3'
                              : 'flex items-center justify-between gap-3 pb-2.5 sm:pb-3 border-b border-edge-subtle'
                          } cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-primary transition-colors`
                        : `group w-full text-left ${
                            useRotationProgressLine
                              ? 'relative flex flex-col gap-1.5 pb-2.5 sm:pb-3'
                              : 'flex items-center justify-between gap-3 pb-2 sm:pb-3 sm:border-b sm:border-edge-subtle'
                          } cursor-pointer rounded-xl px-2 -mx-2 py-1.5 hover:bg-surface-subtle/60 transition-colors`
                    }
                  >
                    <div className="flex items-center justify-between gap-3 w-full min-w-0">
                      <div className="min-w-0 flex-1 space-y-1">
                        {useRotationCard ? (
                          <>
                            <div className="flex items-center flex-wrap gap-2">
                              <span
                                aria-hidden="true"
                                title={dueTagLabel || 'Active shelf'}
                                className={`w-2 h-2 rounded-full lr-active-dot-pulse shrink-0 ${dotClass}`}
                              />
                              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                                Active Rotation
                              </span>
                              {dueTagLabel && (
                                <span
                                  data-rotation-due-tag={
                                    isOverdue ? 'overdue' : isDueToday ? 'due-today' : 'due-soon'
                                  }
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-badge)] text-[10px] font-semibold leading-none whitespace-nowrap shrink-0 font-mono-tabular ${dueTagClass}`}
                                >
                                  {dueTagLabel}
                                </span>
                              )}
                            </div>
                            {idx === 0 && activeRotations.length === 1 ? (
                              <h1
                                id="active-rotations-section-heading"
                                className="font-display text-xl sm:text-2xl font-semibold text-ink leading-[1.15] tracking-tight min-w-0 group-hover:text-primary transition-colors"
                              >
                                {rot.title}
                              </h1>
                            ) : (
                              <h2 className="font-display text-lg sm:text-xl font-semibold text-ink leading-[1.18] tracking-tight min-w-0 group-hover:text-primary transition-colors">
                                {rot.title}
                              </h2>
                            )}
                          </>
                        ) : (
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              aria-hidden="true"
                              title={dueTagLabel || 'Active shelf'}
                              className={`w-2.5 h-2.5 rounded-full lr-active-dot-pulse shrink-0 mt-1.5 sm:mt-2 ${dotClass}`}
                            />
                            {idx === 0 && activeRotations.length === 1 ? (
                              <h1
                                id="active-rotations-section-heading"
                                className="font-display text-xl sm:text-2xl font-semibold text-ink leading-[1.15] tracking-tight min-w-0 group-hover:text-primary transition-colors"
                              >
                                {rot.title}
                              </h1>
                            ) : (
                              <h2 className="font-display text-lg sm:text-xl font-semibold text-ink leading-[1.18] tracking-tight min-w-0 group-hover:text-primary transition-colors">
                                {rot.title}
                              </h2>
                            )}
                          </div>
                        )}

                        {!useRotationProgressLine && sched && (
                          <div
                            data-rotation-schedule="active"
                            className={`${useRotationCard ? '' : 'pl-5 '}flex items-center gap-1.5 text-xs leading-tight min-w-0 ${
                              isOverdue
                                ? 'font-semibold text-danger'
                                : isWarning
                                  ? 'font-semibold text-warning'
                                  : 'text-ink-secondary font-medium'
                            }`}
                          >
                            {!useRotationCard && dueTagLabel && (
                              <span
                                data-rotation-due-tag={
                                  isOverdue ? 'overdue' : isDueToday ? 'due-today' : 'due-soon'
                                }
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-badge)] text-[10px] font-semibold leading-none whitespace-nowrap shrink-0 font-mono-tabular ${dueTagClass}`}
                              >
                                {dueTagLabel}
                              </span>
                            )}
                            <Icon name="calendar" className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            <span className="truncate">
                              {dueTagLabel ? scheduleDateRange : sched.activeScheduleLine}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Top-Right Progress Readout + Integrated Chevron */}
                      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                        {useRotationProgressLine ? (
                          <div
                            data-home-progress-readout="true"
                            className="text-right"
                            title={`Reading progress: ${completedCount} of ${rotBooks.length} ${rotBooks.length === 1 ? 'book' : 'books'} (${progressPct}%)`}
                          >
                            <p className="font-display text-xl sm:text-2xl font-bold text-ink leading-none font-mono-tabular">
                              {progressPct}%
                            </p>
                            <p className="text-[11px] font-medium text-ink-muted leading-tight mt-0.5 whitespace-nowrap font-mono-tabular">
                              {completedCount}/{rotBooks.length} read
                            </p>
                          </div>
                        ) : (
                          <div
                            data-home-progress-readout="true"
                            className="text-right space-y-1 min-w-[74px]"
                            title={`Reading progress: ${completedCount} of ${rotBooks.length} ${rotBooks.length === 1 ? 'book' : 'books'} (${progressPct}%)`}
                          >
                            <p className="font-display text-xl sm:text-2xl font-bold text-ink leading-none font-mono-tabular">
                              {progressPct}%
                            </p>
                            <p className="font-serif-italic italic text-[11px] sm:text-xs text-ink-secondary leading-none whitespace-nowrap">
                              {completedCount} of {rotBooks.length} read
                            </p>
                            <div className="h-[3px] w-full rounded-full lr-progress-track overflow-hidden">
                              <div
                                className="h-full rounded-full lr-progress-fill transition-all duration-300"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <Icon
                          name="chevronRight"
                          className="w-5 h-5 text-ink-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0"
                        />
                      </div>
                    </div>

                    {useRotationProgressLine && sched && (
                      <div
                        data-rotation-schedule="active"
                        className={`${useRotationCard ? '' : 'pl-5 '}w-full flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug ${
                          isOverdue
                            ? 'font-semibold text-danger'
                            : isWarning
                              ? 'font-semibold text-warning'
                              : 'text-ink-secondary font-medium'
                        }`}
                      >
                        {!useRotationCard && dueTagLabel && (
                          <span
                            data-rotation-due-tag={
                              isOverdue ? 'overdue' : isDueToday ? 'due-today' : 'due-soon'
                            }
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-badge)] text-[10px] font-semibold leading-none whitespace-nowrap shrink-0 font-mono-tabular ${dueTagClass}`}
                          >
                            {dueTagLabel}
                          </span>
                        )}
                        <Icon name="calendar" className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span>
                          {dueTagLabel ? scheduleDateRange : sched.activeScheduleLine}
                        </span>
                      </div>
                    )}

                    {useRotationProgressLine && (
                      <div
                        aria-hidden="true"
                        data-home-progress-line="true"
                        className={`pointer-events-none absolute bottom-0 h-[2.5px] rounded-full bg-edge-subtle/75 overflow-hidden ${
                          useRotationCard ? 'inset-x-0' : 'inset-x-2'
                        }`}
                      >
                        <div
                          className="h-full rounded-full lr-progress-fill transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    )}
                  </button>

                  {rotBooks.length > 0 ? (
                    isDesktop ? (
                      <BookCoverGrid
                        size={shelfCardConfig.size}
                        customWidth={shelfCardConfig.customWidth}
                        infoPlacement={shelfCardConfig.infoPlacement}
                      >
                        {rotBooks.map((book) =>
                          renderShelfBookCard(book, rot, false, true, idx === 0 ? 'high' : 'auto')
                        )}
                      </BookCoverGrid>
                    ) : (
                      <BookCoverSlide
                        itemCount={rotBooks.length}
                        ariaLabel={`${rot.title} books`}
                        fullBleed={useRotationCard ? 'card' : true}
                      >
                        {rotBooks.map((book) =>
                          renderShelfBookCard(book, rot, true, true, idx === 0 ? 'high' : 'auto')
                        )}
                      </BookCoverSlide>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSheetRotationId(rot.id)}
                      className="w-full rounded-xl bg-surface-subtle/70 hover:bg-surface-subtle border border-dashed border-edge p-4 text-center text-xs text-ink-secondary transition-colors cursor-pointer"
                    >
                      No books placed on “{rot.title}” yet · Tap to add books
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="rounded-xl bg-surface border border-edge p-6 sm:p-10 text-center space-y-3 lr-card">
          <BotanicalIllustration variant="empty-shelf" className="w-44 h-auto mx-auto" />
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink">
            No active shelf rotation for {activeProfile?.name || 'Reader'}
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary max-w-md mx-auto leading-relaxed">
            Curate a calm, intentional face-out shelf from your home library so favorite stories stay fresh without clutter.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            {state.books.length === 0 && (
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className="inline-flex items-center gap-1.5 justify-center min-h-[44px] px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Icon name="search" className="w-4 h-4" />
                <span>Add Books First</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('rotations')}
              className="inline-flex items-center gap-1.5 justify-center min-h-[44px] px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Icon name="plus" className="w-4 h-4" />
              <span>{t('home.createShelf')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('presets')}
              className="inline-flex items-center gap-1.5 justify-center min-h-[44px] px-5 py-2.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Icon name="sparkles" className="w-4 h-4 text-primary" />
              <span>{t('nav.presets')}</span>
            </button>
          </div>
        </section>
      )}

      {/* Taste Calibration Booster Card (when reader has < 3 taste ratings/votes) */}
      {structuralHomeProfile && structuralHomeBooks.length > 0 && tasteCount < 3 && (
        <div
          data-taste-calibration-banner="true"
          className="rounded-2xl bg-gradient-to-r from-primary/10 via-surface-elevated to-accent/10 border border-primary/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
              <Icon name="sparkles" className="w-5 h-5" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-sm font-bold text-ink">
                Calibrate {structuralHomeProfile.name}’s Reading Taste
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Vote on a few book styles in the Taste Arena so Discovery shelves instantly match what {structuralHomeProfile.name} loves.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-action="launch-taste-arena"
            onClick={() => openTasteCalibration(structuralHomeProfile.id)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 shadow-xs cursor-pointer"
          >
            <Icon name="heart" className="w-3.5 h-3.5" />
            <span>Open Taste Arena</span>
          </button>
        </div>
      )}

      {/* Discovery & Contextual Recommendation Rows */}
      {useMemo(
        () =>
          visibleShelves.map((shelf, shelfIdx) => {
        const shouldEagerLoad = true;
        const shelfFetchPriority: 'high' | 'auto' = shelfIdx < 2 ? 'high' : 'auto';
        if (shelf.kind === 'entity-hub') {
          return (
            <EntityHubCarousel
              key={shelf.key}
              shelfKey={shelf.key}
              hubKind={shelf.hubKind}
              title={shelf.title}
              subtitle={shelf.subtitle}
              items={shelf.items}
              aspectRatio={homeHubImageAspect?.[shelf.hubKind]}
              filterByAge={filterHomeHubsByAge && Boolean(structuralHomeProfile)}
              initialScrollLeft={homeCarouselScrollRef.current[shelf.key] || 0}
              onScrollPositionChange={(left) => {
                homeCarouselScrollRef.current[shelf.key] = left;
              }}
              onSelectEntity={(item) => handleSelectEntityHub(item, shelf.key)}
              onOpenDirectory={(hubKind, title, items) =>
                setDirectoryModal({ isOpen: true, hubKind, title, items })
              }
              priority={shouldEagerLoad}
              fetchPriority={shelfFetchPriority}
            />
          );
        }

        if (shelf.kind === 'external-discovery') {
          const feedState = externalFeeds[shelf.key];
          const isLoading = !feedState || (feedState.loading && !feedState.loaded);
          const items = dedupedExternalDiscoveryItems[shelf.key] || [];

          if (
            feedState?.loaded &&
            items.length === 0 &&
            !(
              feedState.engineUsed === 'local-stored' &&
              (shelf.intent === 'series' || shelf.intent === 'author')
            )
          ) {
            return null;
          }

          return (
            <section
              key={shelf.key}
              data-discovery-shelf={shelf.key}
              aria-labelledby={`shelf-heading-${shelf.key}`}
              className="pt-1.5 sm:pt-4 sm:border-t sm:border-edge-subtle/60 space-y-2"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2
                      id={`shelf-heading-${shelf.key}`}
                      className="font-display text-base sm:text-lg font-semibold text-ink leading-tight truncate"
                    >
                      {shelf.title}
                    </h2>
                    {shelf.badgeText && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-badge)] bg-primary/12 text-primary text-[10px] font-semibold shrink-0">
                        <Icon name="sparkles" className="w-2.5 h-2.5" />
                        <span>{shelf.badgeText}</span>
                      </span>
                    )}
                  </div>
                  {shelf.subtitle && (
                    <p className="text-[11px] text-ink-muted truncate mt-0.5">{shelf.subtitle}</p>
                  )}
                </div>
              </div>

              {isLoading ? (
                <div
                  className="-mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 flex gap-3 overflow-hidden py-1"
                  aria-busy="true"
                >
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="w-[104px] sm:w-[136px] aspect-[3/4] rounded-[var(--radius-cover)] bg-surface-subtle animate-pulse shrink-0 border border-edge-subtle"
                    />
                  ))}
                </div>
              ) : (
                <BookCoverSlide
                  itemCount={items.length + 1}
                  ariaLabel={shelf.title}
                  showPagination={false}
                  fullBleed
                >
                  {items.map((entry, idx) =>
                    renderExternalDiscoveryCard(
                      entry,
                      shelf.key,
                      shelf.size,
                      idx + 1,
                      shouldEagerLoad,
                      shelfFetchPriority,
                      shelf.title,
                      shelf.subtitle
                    )
                  )}
                  {renderQueryMoreBooksTile(shelf, Boolean(feedState?.loadingMore), Boolean(feedState?.loaded))}
                </BookCoverSlide>
              )}
            </section>
          );
        }

        const extraDiscoveryItems = dedupedExternalDiscoveryItems[shelf.key] || [];
        const ownedFeedState = externalFeeds[shelf.key];

        return (
          <section
            key={shelf.key}
            data-discovery-shelf={shelf.key}
            aria-labelledby={`shelf-heading-${shelf.key}`}
            className="pt-1.5 sm:pt-4 sm:border-t sm:border-edge-subtle/60 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2.5">
                {shelf.anchorBook ? (
                  <button
                    type="button"
                    onClick={() => setInspectedBookId(shelf.anchorBook!.id)}
                    className="group flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded overflow-hidden bg-surface-subtle border border-edge-subtle shrink-0">
                      <BookCover
                        book={shelf.anchorBook}
                        size="xs"
                        aspectRatio="square"
                        priority={shouldEagerLoad}
                        fetchPriority={shelfFetchPriority}
                      />
                    </div>
                    <h2
                      id={`shelf-heading-${shelf.key}`}
                      className="font-display text-base sm:text-lg font-semibold text-ink leading-tight truncate group-hover:text-primary transition-colors"
                    >
                      {shelf.title}
                    </h2>
                  </button>
                ) : (
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2
                        id={`shelf-heading-${shelf.key}`}
                        className="font-display text-base sm:text-lg font-semibold text-ink leading-tight truncate"
                      >
                        {shelf.title}
                      </h2>
                      {shelf.badgeText && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-badge)] bg-primary/12 text-primary text-[10px] font-semibold shrink-0">
                          <Icon name="moon" className="w-2.5 h-2.5" />
                          <span>{shelf.badgeText}</span>
                        </span>
                      )}
                    </div>
                    {shelf.subtitle && (
                      <p className="text-[11px] text-ink-muted truncate mt-0.5">{shelf.subtitle}</p>
                    )}
                  </div>
                )}
              </div>

              {shelf.actionType === 'manage-rotation' && deferredPrimaryActiveRotation && (
                <button
                  type="button"
                  onClick={() => setSheetRotationId(deferredPrimaryActiveRotation.id)}
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                >
                  <span>Manage</span>
                  <Icon name="chevronRight" className="w-3.5 h-3.5" />
                </button>
              )}

              {shelf.actionType === 'ai-picks' && (
                <button
                  type="button"
                  data-action="open-ai-recommendations"
                  onClick={() => setAiRecsModal({ isOpen: true })}
                  aria-label="See AI recommendations"
                  className="min-h-[30px] text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Icon name="sparkles" className="w-3.5 h-3.5 shrink-0" />
                  <span>AI Picks</span>
                </button>
              )}

              {shelf.kind === 'config-shelf' &&
                shelf.hubLink &&
                (shelf.hasMoreItems ||
                  (homeHubClickScope === 'target-age-only' && structuralHomeProfile
                    ? shelf.hubLink.ageMatchedCount
                    : shelf.hubLink.totalCount) > shelf.items.length) && (
                <button
                  type="button"
                  onClick={() => handleSelectEntityHub(shelf.hubLink!)}
                  className="min-h-[36px] pl-2 text-xs font-semibold text-primary hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Explore all</span>
                  <Icon name="chevronRight" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <BookCoverSlide
              itemCount={
                shelf.items.length +
                extraDiscoveryItems.length +
                (shelf.kind === 'config-shelf' ? 0 : 1)
              }
              ariaLabel={shelf.title}
              showPagination={false}
              fullBleed
            >
              {shelf.items.map(({ book, matchReasons }, idx) =>
                renderRecCoverCard(
                  book,
                  matchReasons,
                  shelf.key,
                  shelf.size,
                  shelf.targetRotation === undefined
                    ? deferredPrimaryActiveRotation
                    : shelf.targetRotation,
                  shelf.ranked ? idx + 1 : undefined,
                  Boolean(shelf.showQuickAdd),
                  shouldEagerLoad,
                  shelfFetchPriority,
                  shelf.title,
                  shelf.subtitle
                )
              )}
              {extraDiscoveryItems.map((entry) =>
                renderExternalDiscoveryCard(
                  entry,
                  `${shelf.key}-ext`,
                  shelf.size,
                  undefined,
                  shouldEagerLoad,
                  shelfFetchPriority,
                  shelf.title,
                  shelf.subtitle
                )
              )}
              {shelf.kind !== 'config-shelf' &&
                renderQueryMoreBooksTile(
                  shelf,
                  Boolean(ownedFeedState?.loading || ownedFeedState?.loadingMore),
                  Boolean(ownedFeedState?.loaded)
                )}
            </BookCoverSlide>
          </section>
        );
      }),
        [
          visibleShelves,
          externalFeeds,
          dedupedExternalDiscoveryItems,
          suggestedCardConfig,
          filterHomeHubsByAge,
          homeHubClickScope,
          structuralHomeProfile,
          structuralProfiles,
          deferredPrimaryActiveRotation,
          handleInspectBook,
          handleQuickAddToRotation,
          setInspectedBookId,
          handleOpenExternalCandidate,
          setAiRecsModal,
          setSheetRotationId,
        ]
      )}

      {/* Scroll Sentinel & Fallback Trigger for Progressive Loading */}
      {visibleShelfCount < discoveryShelves.length && (
        <div
          ref={loadMoreSentinelRef}
          className="pt-2 flex items-center justify-center"
        >
          <button
            type="button"
            onClick={() =>
              setVisibleShelfCount((prev) => Math.min(discoveryShelves.length, prev + 3))
            }
            className="text-xs font-semibold text-ink-secondary hover:text-primary px-3 py-1.5 rounded-full border border-edge bg-surface-subtle hover:bg-surface-elevated transition-colors cursor-pointer"
          >
            Load more shelves ({discoveryShelves.length - visibleShelfCount} more)
          </button>
        </div>
      )}

      {/* Lower Summary: Quiet Inline Household Collection Summary */}
      <section
        aria-label="Active collection summary"
        className="pt-2 sm:pt-4 sm:border-t sm:border-edge-subtle/70 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold text-ink font-mono-tabular">
            {state.books.length} {state.books.length === 1 ? 'Book' : 'Books'} Cataloged
            <span className="text-ink-muted font-normal">
              {' · '}
              {activeProfile?.readHistoryBookIds?.length || 0} Read with{' '}
              {activeProfile?.name || 'Reader'}
              {wishlistCount > 0 ? ` · ${wishlistCount} Wishlisted` : ''}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate('rotations')}
            className="min-h-[38px] text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
          >
            {t('home.allShelves')}
          </button>
          <button
            type="button"
            onClick={() => navigate('library')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>{t('nav.library')}</span>
            <Icon name="chevronRight" className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Floating Bottom "Current Read / Last Read" Preview Bar (portaled inside AppShell so it stays under modals and ignores route transforms) */}
      {isActive && bottomBarBook && (
        <FloatingActionPortal>
        <div
          role="region"
          aria-label={isBottomBarFinished ? 'Last read preview' : 'Currently reading preview'}
          data-current-read-bar="true"
          data-collapsed={!isDesktop && isReadingBarCollapsed ? 'true' : 'false'}
          style={{ backgroundColor: 'color-mix(in srgb, var(--surface) 94%, transparent)' }}
          className={`fixed ${
            bottomNavStyle === 'floating'
              ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
              : 'bottom-[calc(4.65rem+env(safe-area-inset-bottom,0px))]'
          } ${
            !isDesktop && isReadingBarCollapsed
              ? 'left-3 w-auto p-1 rounded-xl'
              : 'inset-x-3 sm:inset-x-6 px-3 py-2 rounded-2xl'
          } md:bottom-6 md:right-6 md:left-auto md:w-[390px] md:px-3 md:py-2 md:rounded-2xl z-30 backdrop-blur-md border border-edge shadow-xl flex items-center justify-between gap-2.5 transition-[padding,border-radius,transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)]`}
        >
          <button
            type="button"
            onClick={() => setInspectedBookId(bottomBarBook.id)}
            aria-label={`Open ${isBottomBarFinished ? 'last read' : 'currently reading'} book ${bottomBarBook.title}`}
            title={`${bottomBarBook.title} · ${
              isBottomBarFinished ? formatLastReadPillLabel(bottomBarBook.lastReadAt) : 'Reading'
            }`}
            className={`relative flex items-center min-w-0 text-left cursor-pointer ${
              !isDesktop && isReadingBarCollapsed ? 'gap-0' : 'gap-2.5 flex-1'
            }`}
          >
            <div className="relative shrink-0 rounded-lg overflow-hidden bg-surface-subtle shadow-2xs">
              <BookCover
                book={bottomBarBook}
                size="xs"
                aspectRatio={coverAspectRatio}
              />
              {!isDesktop && isReadingBarCollapsed && (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${
                    isBottomBarFinished ? 'bg-success' : 'bg-primary dark:bg-accent'
                  }`}
                />
              )}
            </div>

            {(!isReadingBarCollapsed || isDesktop) && (
              <div className="min-w-0 flex-1 space-y-1">
                <div className="min-w-0">
                  <p className="font-sans text-[13px] font-semibold text-ink leading-tight truncate">
                    {bottomBarBook.title}
                  </p>
                  <p className="text-[11px] text-ink-secondary leading-tight truncate">
                    by {bottomBarBook.authors[0] || 'Unknown Author'}
                  </p>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-1 flex-1 max-w-[68px] sm:max-w-[88px] rounded-full bg-surface-elevated overflow-hidden shrink">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isBottomBarFinished
                          ? 'w-full bg-success'
                          : 'w-1/2 bg-primary dark:bg-accent'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] font-medium text-ink-muted whitespace-nowrap shrink-0">
                    {isBottomBarFinished
                      ? formatLastReadPillLabel(bottomBarBook.lastReadAt)
                      : 'Reading'}
                  </span>
                </div>
              </div>
            )}
          </button>

          {(!isReadingBarCollapsed || isDesktop) && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleBottomBarRead}
                aria-pressed={isBottomBarFinished}
                aria-label={
                  isBottomBarFinished
                    ? `${bottomBarBook.title} finished. Tap to mark as reading again`
                    : `Mark ${bottomBarBook.title} as read`
                }
                title={
                  isBottomBarFinished
                    ? 'Finished · Tap to mark as reading'
                    : 'Mark as read'
                }
                className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  isBottomBarFinished
                    ? 'text-success bg-success/12 hover:bg-success/20'
                    : 'text-ink-secondary hover:text-primary hover:bg-surface-elevated'
                }`}
              >
                <Icon name="check" className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleCurrentBookLoved}
                aria-pressed={isBottomBarLovedDisplay}
                aria-label={isBottomBarLovedDisplay ? 'Remove Loved mark' : 'Mark as Loved'}
                title={isBottomBarLovedDisplay ? 'Loved' : 'Mark as Loved'}
                className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  isBottomBarLovedDisplay
                    ? 'text-loved hover:bg-surface-elevated'
                    : 'text-ink-secondary hover:text-loved hover:bg-surface-elevated'
                }`}
              >
                <Icon
                  name={isBottomBarLovedDisplay ? 'heartFilled' : 'heart'}
                  className="w-4 h-4"
                />
              </button>
            </div>
          )}
        </div>
        </FloatingActionPortal>
      )}

      {/* Slide-Up Detail Sheet for Clicking Any Active Rotation */}
      {sheetRotation && (() => {
        const isSheetActive = sheetRotation.status === 'active';
        const validIds = new Set(state.books.map((b) => b.id));
        const totalCount = sheetRotation.bookIds.filter((id) => validIds.has(id)).length;
        const readCount = sheetRotation.bookIds.filter(
          (id) => validIds.has(id) && sheetRotation.completedBookIds?.includes(id)
        ).length;
        const sheetProgressPct =
          totalCount > 0 ? Math.round((readCount / totalCount) * 100) : 0;
        const sheetSchedule = computeRotationSchedule(
          sheetRotation,
          activeProfile || state.profiles[0]
        );
        const isSheetOverdue = isSheetActive && sheetSchedule.isDue && sheetSchedule.daysOverdue > 0;
        const isSheetDueToday = isSheetActive && sheetSchedule.isDue && sheetSchedule.daysOverdue === 0;
        const isSheetDueSoon = isSheetActive && !sheetSchedule.isDue && sheetSchedule.isDueSoon;
        const isSheetWarning = isSheetDueToday || isSheetDueSoon;
        const sheetDueTagLabel = isSheetOverdue
          ? `${sheetSchedule.daysOverdue}d overdue`
          : isSheetDueToday
            ? 'Swap today'
            : isSheetDueSoon
              ? `Due ${sheetSchedule.countdownLabel}`
              : null;
        const sheetDotClass = isSheetOverdue
          ? 'bg-danger ring-[3px] ring-danger/20'
          : isSheetWarning
            ? 'bg-warning ring-[3px] ring-warning/20'
            : 'bg-success ring-[3px] ring-success/20';

        return (
          <ModalShell
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-rotation-sheet-title"
            data-rotation-sheet="true"
            onClick={() => setSheetRotationId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-sheet-up w-full sm:max-w-2xl max-h-[90dvh] sm:max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
            >
              <div
                className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0"
                aria-hidden="true"
              />

              <div className="px-4 sm:px-5 pt-2.5 pb-3 border-b border-edge-subtle flex items-center justify-between gap-2.5 shrink-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {isSheetActive && (
                      <span
                        aria-hidden="true"
                        title={sheetDueTagLabel || 'Active shelf'}
                        className={`w-2 h-2 rounded-full lr-active-dot-pulse shrink-0 ${sheetDotClass}`}
                      />
                    )}
                    <h2
                      id="home-rotation-sheet-title"
                      className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight truncate"
                    >
                      {sheetRotation.title}
                    </h2>
                    {sheetDueTagLabel && (
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-badge)] text-[10px] font-semibold leading-none whitespace-nowrap shrink-0 font-mono-tabular ${
                          isSheetOverdue
                            ? 'bg-danger/12 text-danger border border-danger/30'
                            : 'bg-warning/15 text-warning border border-warning/35'
                        }`}
                      >
                        {sheetDueTagLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono-tabular text-ink-secondary mt-0.5 truncate">
                    {isSheetActive
                      ? 'Active Shelf'
                      : sheetSchedule.lastActiveDateLabel
                        ? `Saved · Last active ${sheetSchedule.lastActiveDateLabel}`
                        : 'Saved Shelf'}{' '}
                    · {readCount}/{totalCount} read ({sheetProgressPct}%)
                  </p>
                </div>

                <ModalCloseButton
                  onClick={() => setSheetRotationId(null)}
                  aria-label="Close rotation details"
                />
              </div>

              <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 sm:py-4">
                <RotationShelfCard
                  rotation={sheetRotation}
                  books={state.books}
                  isActive={isSheetActive}
                  variant="sheet"
                  hideHeaderTitle
                  isEditorOpen={editingShelfId === sheetRotation.id}
                  onOpenEditor={() => setEditingShelfId(sheetRotation.id)}
                  onCloseEditor={() => setEditingShelfId(null)}
                  onActivate={() => store.toggleRotationActive(sheetRotation.id)}
                  onDelete={async () => {
                    setSheetRotationId(null);
                    await store.deleteRotation(sheetRotation.id);
                  }}
                  onSwapBook={(bookId) =>
                    store.replaceRotationBookRandom(sheetRotation.id, bookId)
                  }
                  onReplaceBook={(bookId) =>
                    setRotationEditor({
                      modalMode: 'replace',
                      rotationId: sheetRotation.id,
                      targetBookId: bookId,
                    })
                  }
                  onAddRandom={(count) =>
                    store.addBooksToRotationRandom(sheetRotation.id, count)
                  }
                  onOpenAddModal={() =>
                    setRotationEditor({
                      modalMode: 'add',
                      rotationId: sheetRotation.id,
                      targetBookId: null,
                    })
                  }
                  onToggleRead={(bookId) =>
                    store.toggleRotationBookRead(sheetRotation.id, bookId)
                  }
                />
              </div>
            </div>
          </ModalShell>
        );
      })()}

      {/* Searchable Full Directory Modal for Characters / Authors / Illustrators / Series */}
      <EntityHubDirectoryModal
        isOpen={directoryModal.isOpen}
        hubKind={directoryModal.hubKind}
        aspectRatio={directoryModal.hubKind ? homeHubImageAspect?.[directoryModal.hubKind] : undefined}
        title={directoryModal.title}
        items={directoryModal.items}
        filterByAge={filterHomeHubsByAge && Boolean(activeProfile)}
        onSelectEntity={(selected) => {
          const derivedShelfKey = directoryModal.hubKind
            ? directoryModal.hubKind === 'series'
              ? 'hub-series'
              : `hub-${directoryModal.hubKind}s`
            : undefined;
          handleSelectEntityHub(selected, derivedShelfKey);
        }}
        onClose={() =>
          setDirectoryModal({ isOpen: false, hubKind: null, title: '', items: [] })
        }
      />

      {/* Manual Replace / Add Picker Modal for Home Rotation Slide-Up Sheet */}
      <RotationEditorModal
        modalMode={rotationEditor.modalMode}
        rotationId={rotationEditor.rotationId}
        targetBookId={rotationEditor.targetBookId}
        onClose={() =>
          setRotationEditor({ modalMode: null, rotationId: null, targetBookId: null })
        }
      />
    </div>
  );
};
