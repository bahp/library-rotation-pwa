import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { Icon } from '../common/Icon.js';
import { BotanicalIllustration } from '../common/BotanicalIllustration.js';
import { FilterDrawer, LibraryFilterControls } from '../modals/FilterDrawer.js';
import type { DescriptionFilterMode, RatingSourceFilterMode } from '../modals/FilterDrawer.js';
import { ReaderFilterSheet } from '../modals/ReaderFilterSheet.js';
import { BookTypeFilterSheet } from '../modals/BookTypeFilterSheet.js';
import { AiCollectionSearchSheet } from '../modals/AiCollectionSearchSheet.js';
import { FoundBookSheet } from '../modals/FoundBookSheet.js';
import { NativeBarcodeScannerModal } from '../scan/NativeBarcodeScannerModal.js';
import {
  BookCoverCard,
  BookCoverGrid,
  BookCoverList,
} from '../common/BookCoverCard.js';
import { acquireCameraStream } from '../../features/scan/camera-access.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';
import type {
  Book,
  BookCondition,
  CatalogBookRecord,
  HomeEntityHubItem,
  HomeEntityHubKind,
} from '../../types/models.js';
import {
  catalogBookRecordToBook,
  catalogBookRecordToCandidate,
} from '../../features/catalog/catalog-loader.js';
import {
  bookMatchesEntityHub,
  buildCatalogEntityHubs,
  doesBookMatchProfileAge,
  slugifyEntityName,
} from '../../features/catalog/book-entity-index.js';
import {
  EntityHubCircleAvatar,
  EntityHubDirectoryModal,
} from '../home/EntityHubCarousel.js';
import { resolveCanonicalBookKey } from '../../core/db/schema.js';
import {
  computeOwnerInitials,
  formatBookBinding,
  formatBookCondition,
  formatBookLanguage,
  formatCollectionStatus,
  formatReadingStage,
  getBookSeriesName,
  getBookSubjects,
  getBookTagSlugs,
  getBookUserRating,
  isBookRotatable,
  normalizeBookCondition,
  normalizeBookLanguageList,
  normalizeCollectionStatus,
  normalizeOwnersList,
} from '../../types/models.js';
import {
  AVATAR_TONES,
  resolveBookCardDisplayConfig,
} from '../../config/index.js';
import { computeBookUsageSummary } from '../../features/rotations/usage-insights.js';
import { isBookDiscardedForProfile } from '../../features/tagging/discovery-engine.js';
import {
  BOOK_HIGHLIGHT_OPTIONS,
  DESCRIPTION_FILTER_OPTIONS,
  INTERACTIVE_BOOK_CATEGORIES,
  MEDIA_MEMORY_OPTIONS,
  RATING_SOURCE_OPTIONS,
  bookHasAttachedImages,
  bookHasComments,
  bookHasDescription,
  bookHasVoiceNotes,
  bookIsInSeries,
  matchesInteractiveFeature,
  matchesStarRatingFilter,
  resolveSortableBookRating,
} from '../../features/catalog/library-filters.js';

export const LibraryView: React.FC = () => {
  const {
    state,
    catalogBooks,
    clientConfig,
    store,
    catalogService,
    pwaStatus,
    activeProfile,
    routeParams,
    globalSearchQuery,
    setGlobalSearchQuery,
    setInspectedBookId,
    setIsSearchOpen,
    openManualAddModal,
    navigate,
    goBackOrNavigate,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState(
    () => globalSearchQuery || routeParams.get('q') || ''
  );
  const [catalogFilter, setCatalogFilter] = useState('all');
  const [selectedFormats, setSelectedFormats] = useState<string[]>([]);
  const [selectedInteractive, setSelectedInteractive] = useState<string[]>([]);
  const [selectedMediaFilters, setSelectedMediaFilters] = useState<string[]>([]);
  const [descriptionFilter, setDescriptionFilter] = useState<DescriptionFilterMode>('all');
  const [minStars, setMinStars] = useState<number>(0);
  const [ratingSource, setRatingSource] = useState<RatingSourceFilterMode>('any');
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [selectedHighlights, setSelectedHighlights] = useState<string[]>([]);
  const [selectedThemes, setSelectedThemes] = useState<string[]>([]);
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [selectedOwners, setSelectedOwners] = useState<string[]>([]);
  const [conditionFilter, setConditionFilter] = useState('all');
  const [freshnessFilter, setFreshnessFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isReaderSheetOpen, setIsReaderSheetOpen] = useState(false);
  const [isBookTypeSheetOpen, setIsBookTypeSheetOpen] = useState(false);
  const [isAiSearchOpen, setIsAiSearchOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isQuickScannerOpen, setIsQuickScannerOpen] = useState(false);
  const [prewarmedStreamPromise, setPrewarmedStreamPromise] =
    useState<Promise<MediaStream> | null>(null);
  const [foundCandidate, setFoundCandidate] = useState<BookCandidate | null>(null);
  const [showDiscardedSuggestions, setShowDiscardedSuggestions] = useState(false);
  const [isQuickMarkMode, setIsQuickMarkMode] = useState(false);
  const [visibleBookLimit, setVisibleBookLimit] = useState(72);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const libraryScrollRef = useRef<HTMLDivElement | null>(null);

  const routeHubKind = routeParams.get('hubKind') as HomeEntityHubKind | null;
  const routeHubId = routeParams.get('hubId') || '';
  const routeHubName = routeParams.get('hubName') || '';
  const routeHubAgeOnly = routeParams.get('hubAgeOnly') === '1';

  const [hubScope, setHubScope] = useState<'all' | 'library' | 'discovery'>('all');
  const [hubAgeOnly, setHubAgeOnly] = useState<boolean>(routeHubAgeOnly);
  const [entityDirectoryKind, setEntityDirectoryKind] = useState<HomeEntityHubKind | null>(null);

  React.useEffect(() => {
    setHubScope('all');
    setCatalogFilter('all');
    setHubAgeOnly(routeHubAgeOnly);
  }, [routeHubKind, routeHubId, routeHubName, routeHubAgeOnly]);

  React.useEffect(() => {
    setSearchQuery(globalSearchQuery);
  }, [globalSearchQuery]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const handleSearchChange = (next: string) => {
    setSearchQuery(next);
    setGlobalSearchQuery(next);
  };

  const handleInspectBook = useCallback(
    (book: Book) => {
      setInspectedBookId(book.id);
    },
    [setInspectedBookId]
  );

  const libraryCardConfig = resolveBookCardDisplayConfig(state.settings, 'library');
  const viewMode = state.settings?.bookViewMode || 'grid';
  const showRotationHistory = state.settings?.enableRotationHistoryInsights !== false;
  const showCoverUsageAdornos = state.settings?.showCoverUsageAdornos !== false;
  const staleBookDays = state.settings?.staleBookDays ?? 10;
  const referenceDate = useMemo(() => new Date(), []);

  const activeRotation = useMemo(() => {
    if (!activeProfile) return null;
    return (
      state.rotations.find(
        (r) => r.profileId === activeProfile.id && r.status === 'active'
      ) || null
    );
  }, [state.rotations, activeProfile]);

  const usageByBookId = useMemo(() => {
    const map = new Map();
    for (const book of state.books) {
      map.set(
        book.id,
        computeBookUsageSummary(book, {
          profiles: state.profiles,
          rotations: state.rotations,
          activeProfile,
          activeRotation,
          staleBookDays,
          referenceDate,
        })
      );
    }
    return map;
  }, [
    state.books,
    state.profiles,
    state.rotations,
    activeProfile,
    activeRotation,
    staleBookDays,
    referenceDate,
  ]);

  // Discovery merges saved unowned suggestions (`interested`) with unowned canonical `catalogBooks`,
  // deduplicating against all books in `state.books` (owned, library, wishlist, interested, discarded).
  const { discoveryPoolBooks, catalogRecordByVirtualId } = useMemo(() => {
    const existingKeys = new Set<string>();
    const normalizeTitleAuthorKey = (title: string, authors: string[]) => {
      const t = String(title || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ');
      const a = String(authors?.[0] || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ');
      return t ? `${t}::${a}` : '';
    };

    const registerKeys = (b: {
      book_key?: string;
      isbn13?: string;
      isbn10?: string;
      title: string;
      authors: string[];
    }) => {
      const k = resolveCanonicalBookKey(b);
      if (k) existingKeys.add(k);
      if (b.isbn13) existingKeys.add(b.isbn13);
      if (b.isbn10) existingKeys.add(b.isbn10);
      const ta = normalizeTitleAuthorKey(b.title, b.authors);
      if (ta) existingKeys.add(ta);
    };

    const savedSuggestions: Book[] = [];
    for (const b of state.books) {
      registerKeys(b);
      if (normalizeCollectionStatus(b.collectionStatus) === 'interested') {
        savedSuggestions.push(b);
      }
    }

    const recordMap = new Map<string, CatalogBookRecord>();
    const virtualCatalogBooks: Book[] = [];

    for (const rec of catalogBooks) {
      const k = resolveCanonicalBookKey(rec);
      const ta = normalizeTitleAuthorKey(rec.title, rec.authors);
      if (
        (k && existingKeys.has(k)) ||
        (rec.isbn_13 && existingKeys.has(rec.isbn_13)) ||
        (rec.isbn_10 && existingKeys.has(rec.isbn_10)) ||
        (ta && existingKeys.has(ta))
      ) {
        continue;
      }
      const mapped = catalogBookRecordToBook(rec);
      recordMap.set(mapped.id, rec);
      virtualCatalogBooks.push(mapped);
    }

    return {
      discoveryPoolBooks: [...savedSuggestions, ...virtualCatalogBooks],
      catalogRecordByVirtualId: recordMap,
    };
  }, [state.books, catalogBooks]);

  // Unified deduplicated catalog + household pool used when viewing a Character/Author/Illustrator/Series hub
  const unifiedHubPool = useMemo(() => {
    const ownedAndWishlist = state.books.filter(
      (b) => normalizeCollectionStatus(b.collectionStatus) !== 'interested'
    );
    return [...ownedAndWishlist, ...discoveryPoolBooks];
  }, [state.books, discoveryPoolBooks]);

  const activeHubFilter = useMemo(() => {
    if (
      !routeHubKind ||
      (routeHubKind !== 'character' &&
        routeHubKind !== 'author' &&
        routeHubKind !== 'illustrator' &&
        routeHubKind !== 'series')
    ) {
      return null;
    }
    const cleanName = routeHubName.trim();
    const cleanId = routeHubId.trim();
    if (!cleanName && !cleanId) return null;

    let curatedMeta: {
      id?: string;
      name?: string;
      aliases?: string[];
      matchTerms?: string[];
      bookKeys?: string[];
      imageUrl?: string | null;
      note?: string | null;
    } | null = null;

    if (routeHubKind === 'character') {
      const found = clientConfig.featured_characters.find(
        (c) =>
          c.id === cleanId ||
          slugifyEntityName(c.name) === slugifyEntityName(cleanName)
      );
      if (found) {
        curatedMeta = {
          id: found.id,
          name: found.name,
          aliases: found.aliases,
          matchTerms: found.match_terms,
          imageUrl: found.image_url,
          note: found.note,
        };
      }
    } else if (routeHubKind === 'author' || routeHubKind === 'illustrator') {
      const found = clientConfig.featured_creators.find(
        (c) =>
          c.id === cleanId ||
          slugifyEntityName(c.name) === slugifyEntityName(cleanName)
      );
      if (found) {
        curatedMeta = {
          id: found.id,
          name: found.name,
          aliases: found.aliases,
          imageUrl: found.image_url,
          note: found.note,
        };
      }
    } else if (routeHubKind === 'series') {
      const found = clientConfig.series.find(
        (s) =>
          s.id === cleanId ||
          slugifyEntityName(s.name) === slugifyEntityName(cleanName)
      );
      if (found) {
        curatedMeta = {
          id: found.id,
          name: found.name,
          aliases: found.aliases,
          matchTerms: found.match_terms,
          bookKeys: found.book_keys,
          imageUrl: found.image_url,
          note: found.note,
        };
      }
    }

    const displayName = curatedMeta?.name || cleanName || cleanId;
    return {
      kind: routeHubKind,
      id: curatedMeta?.id || cleanId || slugifyEntityName(displayName),
      name: displayName,
      aliases: curatedMeta?.aliases || [],
      matchTerms: curatedMeta?.matchTerms || [displayName],
      bookKeys: curatedMeta?.bookKeys || [],
      imageUrl: curatedMeta?.imageUrl || null,
      note: curatedMeta?.note || null,
    };
  }, [routeHubKind, routeHubId, routeHubName, clientConfig]);

  const hubStats = useMemo(() => {
    if (!activeHubFilter) return null;
    const allMatches = unifiedHubPool.filter((b) => {
      if (isBookDiscardedForProfile(b, activeProfile?.id)) return false;
      return bookMatchesEntityHub(b, activeHubFilter);
    });
    let libraryCount = 0;
    let discoveryCount = 0;
    let ageMatchCount = 0;
    const fallbackCoverUrls: string[] = [];

    for (const b of allMatches) {
      const st = normalizeCollectionStatus(b.collectionStatus);
      if (st === 'interested') discoveryCount += 1;
      else libraryCount += 1;
      if (activeProfile && doesBookMatchProfileAge(b, activeProfile)) {
        ageMatchCount += 1;
      }
      if (b.coverUrl && fallbackCoverUrls.length < 4 && !fallbackCoverUrls.includes(b.coverUrl)) {
        fallbackCoverUrls.push(b.coverUrl);
      }
    }

    return {
      totalCount: allMatches.length,
      libraryCount,
      discoveryCount,
      ageMatchCount,
      fallbackCoverUrls,
    };
  }, [activeHubFilter, unifiedHubPool, activeProfile]);

  const builtEntityHubs = useMemo(() => {
    return buildCatalogEntityHubs({
      userBooks: state.books,
      catalogBooks,
      clientConfig,
      profile: activeProfile,
      filterByAge: Boolean(state.settings?.discoverySettings?.filterHomeHubsByAge),
      minBooks: 2,
    }).hubs;
  }, [
    state.books,
    catalogBooks,
    clientConfig,
    activeProfile,
    state.settings?.discoverySettings?.filterHomeHubsByAge,
  ]);

  const hubKindCounts = useMemo<Record<HomeEntityHubKind, number>>(
    () => ({
      character: builtEntityHubs.characters.length,
      author: builtEntityHubs.authors.length,
      illustrator: builtEntityHubs.illustrators.length,
      series: builtEntityHubs.series.length,
    }),
    [builtEntityHubs]
  );

  const siblingHubs = useMemo<HomeEntityHubItem[]>(() => {
    if (!activeHubFilter) return [];
    const list: HomeEntityHubItem[] =
      activeHubFilter.kind === 'character'
        ? builtEntityHubs.characters
        : activeHubFilter.kind === 'author'
          ? builtEntityHubs.authors
          : activeHubFilter.kind === 'illustrator'
            ? builtEntityHubs.illustrators
            : builtEntityHubs.series;
    const activeSlug = slugifyEntityName(activeHubFilter.name);
    const hasActive = list.some(
      (item) =>
        item.id === activeHubFilter.id || slugifyEntityName(item.name) === activeSlug
    );
    if (hasActive || !hubStats) return list;
    const fallbackItem: HomeEntityHubItem = {
      kind: activeHubFilter.kind,
      id: activeHubFilter.id,
      name: activeHubFilter.name,
      aliases: activeHubFilter.aliases,
      matchTerms: activeHubFilter.matchTerms,
      roles: [],
      tags: [],
      creatorIds: [],
      bookKeys: activeHubFilter.bookKeys,
      imageUrl: activeHubFilter.imageUrl,
      note: activeHubFilter.note,
      totalCount: hubStats.totalCount,
      ownedCount: hubStats.libraryCount,
      discoveryCount: hubStats.discoveryCount,
      ageMatchedCount: hubStats.ageMatchCount,
      fallbackCoverUrls: hubStats.fallbackCoverUrls,
      isCurated: true,
    };
    return [fallbackItem, ...list];
  }, [activeHubFilter, hubStats, builtEntityHubs]);

  const ownedLibraryCount = useMemo(
    () =>
      state.books.filter((b) => {
        const status = normalizeCollectionStatus(b.collectionStatus);
        return (
          (status === 'owned' || status === 'library') &&
          !isBookDiscardedForProfile(b, activeProfile?.id)
        );
      }).length,
    [state.books, activeProfile?.id]
  );

  const wishlistCount = useMemo(
    () =>
      state.books.filter(
        (b) => normalizeCollectionStatus(b.collectionStatus) === 'wishlist'
      ).length,
    [state.books]
  );

  const suggestionsCount = useMemo(
    () =>
      discoveryPoolBooks.filter(
        (b) => !isBookDiscardedForProfile(b, activeProfile?.id)
      ).length,
    [discoveryPoolBooks, activeProfile?.id]
  );

  const discardedSuggestionsCount = useMemo(
    () =>
      state.books.filter(
        (b) =>
          normalizeCollectionStatus(b.collectionStatus) === 'interested' &&
          isBookDiscardedForProfile(b, activeProfile?.id)
      ).length,
    [state.books, activeProfile?.id]
  );

  const lovedCount = useMemo(
    () => state.books.filter((b) => Boolean(b.loved)).length,
    [state.books]
  );

  // Effective unified owners list
  const effectiveOwners = useMemo(() => {
    if (selectedOwners.length > 0) {
      return normalizeOwnersList(selectedOwners);
    }
    if (ownerFilter === 'active-reader' && activeProfile) {
      return normalizeOwnersList([activeProfile.id, 'shared']);
    }
    if (ownerFilter && ownerFilter !== 'all' && ownerFilter !== 'custom') {
      return normalizeOwnersList([ownerFilter]);
    }
    return [];
  }, [selectedOwners, ownerFilter, activeProfile]);

  // Available themes, languages & custom owners (includes Discovery catalog when browsing Discovery)
  const { availableThemes, availableLanguages, ownerChoices } = useMemo(() => {
    const themeCounts = new Map<string, number>();
    const languageCounts = new Map<string, number>();
    const customOwnerMap = new Map<string, string>();
    const profileIdsLower = new Set(state.profiles.map((p) => p.id.toLowerCase()));
    const facetSourceBooks = catalogFilter === 'interested' ? discoveryPoolBooks : state.books;

    for (const book of facetSourceBooks) {
      const langs = normalizeBookLanguageList(book.language);
      const effectiveLangs = langs.length > 0 ? langs : ['english'];
      for (const langCode of effectiveLangs) {
        languageCounts.set(langCode, (languageCounts.get(langCode) || 0) + 1);
      }

      for (const rawOwner of normalizeOwnersList(book.owners)) {
        const lower = rawOwner.toLowerCase();
        if (lower !== 'shared' && !profileIdsLower.has(lower) && !customOwnerMap.has(lower)) {
          customOwnerMap.set(lower, rawOwner);
        }
      }
      for (const tag of getBookTagSlugs(book)) {
        if (!tag) continue;
        themeCounts.set(tag, (themeCounts.get(tag) || 0) + 1);
      }
    }

    const themes = Array.from(themeCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 18)
      .map(([tag, count]) => ({ tag, count }));

    const languages = Array.from(languageCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([code, count]) => ({
        code,
        label: formatBookLanguage(code) || code.charAt(0).toUpperCase() + code.slice(1),
        count,
      }));

    const owners = [
      ...state.profiles.map((p) => ({
        key: p.id,
        label: p.name,
        initial: computeOwnerInitials(p.name),
        tone: p.avatarTone || 'teal',
      })),
      { key: 'shared', label: 'Shared', initial: 'S', tone: 'emerald' },
      ...Array.from(customOwnerMap.values()).map((customLabel) => ({
        key: customLabel,
        label: customLabel,
        initial: computeOwnerInitials(customLabel),
        tone: 'indigo',
      })),
    ];

    return { availableThemes: themes, availableLanguages: languages, ownerChoices: owners };
  }, [state.books, discoveryPoolBooks, catalogFilter, state.profiles]);

  // Filter books
  const filteredBooks = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const effectiveOwnersLower = new Set(effectiveOwners.map((o) => o.toLowerCase()));
    const selectedThemesLower = new Set(selectedThemes.map((t) => t.toLowerCase()));
    const candidatePool = activeHubFilter
      ? unifiedHubPool
      : catalogFilter === 'interested'
        ? discoveryPoolBooks
        : state.books;

    const result = candidatePool.filter((book) => {
      const status = normalizeCollectionStatus(book.collectionStatus);
      const condition = normalizeBookCondition(book.condition);

      const isDiscarded = isBookDiscardedForProfile(book, activeProfile?.id);

      if (activeHubFilter) {
        if (!bookMatchesEntityHub(book, activeHubFilter)) return false;
        if (catalogFilter === 'owned') {
          if (status !== 'owned' || isDiscarded) return false;
        } else if (catalogFilter === 'wishlist') {
          if (status !== 'wishlist' || isDiscarded) return false;
        } else if (catalogFilter === 'interested') {
          if (status !== 'interested') return false;
          if (!showDiscardedSuggestions && isDiscarded) return false;
        } else if (catalogFilter === 'loved') {
          if (!book.loved || isDiscarded) return false;
        } else {
          if (hubScope === 'library' && status === 'interested') return false;
          if (hubScope === 'discovery' && status !== 'interested') return false;
          if (isDiscarded && !(hubScope === 'discovery' && showDiscardedSuggestions)) return false;
        }
        if (hubAgeOnly && activeProfile && !doesBookMatchProfileAge(book, activeProfile)) {
          return false;
        }
      } else {
        switch (catalogFilter) {
          case 'owned':
            if (status !== 'owned' || isDiscarded) return false;
            break;
          case 'wishlist':
            if (status !== 'wishlist' || isDiscarded) return false;
            break;
          case 'interested':
            if (status !== 'interested') return false;
            if (!showDiscardedSuggestions && isDiscarded) return false;
            break;
          case 'loved':
            if (!book.loved || isDiscarded) return false;
            break;
          case 'hardcover':
          case 'board-book':
          case 'paperback':
            if (book.format !== catalogFilter || status === 'interested' || isDiscarded) return false;
            break;
          case 'needs-care':
            if (condition === 'good' || status === 'interested' || isDiscarded) return false;
            break;
          case 'all':
          default:
            if ((status !== 'owned' && status !== 'library') || isDiscarded) return false;
            break;
        }
      }

      if (selectedFormats.length > 0 && (!book.format || !selectedFormats.includes(book.format))) {
        return false;
      }

      if (
        selectedInteractive.length > 0 &&
        !selectedInteractive.some((feat) => matchesInteractiveFeature(book, feat))
      ) {
        return false;
      }

      if (selectedMediaFilters.length > 0) {
        const matchesMedia = selectedMediaFilters.some(
          (m) =>
            (m === 'comments' && bookHasComments(book)) ||
            (m === 'voice' && bookHasVoiceNotes(book)) ||
            (m === 'images' && bookHasAttachedImages(book))
        );
        if (!matchesMedia) return false;
      }

      if (descriptionFilter === 'has-description' && !bookHasDescription(book)) {
        return false;
      }
      if (descriptionFilter === 'missing-description' && bookHasDescription(book)) {
        return false;
      }

      if (minStars > 0 || ratingSource !== 'any') {
        if (
          !matchesStarRatingFilter(book, {
            minStars,
            ratingSource,
            profileId: activeProfile?.id,
          })
        ) {
          return false;
        }
      }

      if (selectedStages.length > 0 && (!book.readingStage || !selectedStages.includes(book.readingStage))) {
        return false;
      }

      if (selectedLanguages.length > 0) {
        const langs = normalizeBookLanguageList(book.language);
        const bookLangs = langs.length > 0 ? langs : ['english'];
        if (!selectedLanguages.some((l) => bookLangs.includes(l))) return false;
      }

      if (selectedHighlights.length > 0) {
        const matchesAllHighlights = selectedHighlights.every((hl) => {
          switch (hl) {
            case 'in-series':
              return bookIsInSeries(book);
            case 'family-memories':
              return (
                bookHasComments(book) ||
                bookHasVoiceNotes(book) ||
                bookHasAttachedImages(book)
              );
            case 'has-cover':
              return Boolean(book.coverUrl && book.coverUrl.trim());
            case 'missing-cover':
              return !book.coverUrl || !book.coverUrl.trim();
            case 'unrated-by-us':
              return getBookUserRating(book, activeProfile?.id) <= 0;
            default:
              return true;
          }
        });
        if (!matchesAllHighlights) return false;
      }

      if (conditionFilter === 'good' && condition !== 'good') {
        return false;
      }
      if (conditionFilter === 'needs-care' && condition === 'good') {
        return false;
      }

      if (selectedThemesLower.size > 0) {
        const bookTagsLower = getBookTagSlugs(book);
        const matchesAnyTheme = bookTagsLower.some((t) => selectedThemesLower.has(t));
        if (!matchesAnyTheme) return false;
      }

      if (effectiveOwnersLower.size > 0) {
        const rawBookOwners = Array.isArray(book.owners) ? book.owners.filter(Boolean) : [];
        const bookOwnersLower =
          rawBookOwners.length > 0
            ? rawBookOwners.map((o) => String(o).trim().toLowerCase())
            : ['shared'];
        const matchesSelectedOwner = bookOwnersLower.some((o) => effectiveOwnersLower.has(o));
        if (!matchesSelectedOwner) {
          return false;
        }
      }

      if (freshnessFilter !== 'all') {
        const usage = usageByBookId.get(book.id);
        const rotatable = isBookRotatable(book);
        switch (freshnessFilter) {
          case 'never-rotated':
            if (!rotatable || !usage || !usage.neverRotated) return false;
            break;
          case 'long-unseen':
            if (!rotatable || !usage || (!usage.neverRotated && !usage.isLongUnseen)) return false;
            break;
          case 'ready':
            if (!rotatable || !usage || usage.isCurrentlyOnActiveShelf || usage.inCooldown) {
              return false;
            }
            break;
          case 'in-cooldown':
            if (!usage || !usage.inCooldown) return false;
            break;
          case 'unread':
            if (!rotatable || !usage || usage.isReadByActiveProfile) return false;
            break;
          default:
            break;
        }
      }

      if (!q) return true;
      const noteTexts = (book.bookNotes || []).map((n) => n.text || '').join(' ');
      const contributorNames = (book.contributors || []).map((c) => c.name || '').join(' ');
      const haystack = [
        book.title,
        book.authors.join(' '),
        contributorNames,
        book.isbn13 || '',
        getBookSeriesName(book) || '',
        getBookTagSlugs(book).join(' '),
        getBookSubjects(book).join(' '),
        book.readingLevelHint || '',
        noteTexts,
        formatCollectionStatus(status),
        formatBookCondition(condition),
        ...(book.owners || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    if (sortBy === 'highest-rated') {
      result.sort((a, b) => {
        const ra = resolveSortableBookRating(a, activeProfile?.id);
        const rb = resolveSortableBookRating(b, activeProfile?.id);
        if (rb !== ra) return rb - ra;
        const ca = a.ratingsCount || 0;
        const cb = b.ratingsCount || 0;
        if (cb !== ca) return cb - ca;
        return a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'recently-added') {
      result.sort((a, b) => {
        const aMs = a.addedAt ? Date.parse(a.addedAt) || 0 : 0;
        const bMs = b.addedAt ? Date.parse(b.addedAt) || 0 : 0;
        if (bMs !== aMs) return bMs - aMs;
        return a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'longest-off-shelf') {
      result.sort((a, b) => {
        const ua = usageByBookId.get(a.id);
        const ub = usageByBookId.get(b.id);
        const aRank = !isBookRotatable(a) ? 3 : ua?.isCurrentlyOnActiveShelf ? 2 : ua?.neverRotated ? 0 : 1;
        const bRank = !isBookRotatable(b) ? 3 : ub?.isCurrentlyOnActiveShelf ? 2 : ub?.neverRotated ? 0 : 1;
        if (aRank !== bRank) return aRank - bRank;
        const aDays = ua?.daysSinceLastRotated ?? -1;
        const bDays = ub?.daysSinceLastRotated ?? -1;
        if (bDays !== aDays) return bDays - aDays;
        const aCycles = ua?.rotationsSinceLastOut ?? 0;
        const bCycles = ub?.rotationsSinceLastOut ?? 0;
        if (bCycles !== aCycles) return bCycles - aCycles;
        return a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'recently-rotated') {
      result.sort((a, b) => {
        const aMs = a.lastRotatedAt ? Date.parse(a.lastRotatedAt) || 0 : 0;
        const bMs = b.lastRotatedAt ? Date.parse(b.lastRotatedAt) || 0 : 0;
        if (bMs !== aMs) return bMs - aMs;
        return a.title.localeCompare(b.title);
      });
    } else if (sortBy === 'title') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    }

    return result;
  }, [
    state.books,
    discoveryPoolBooks,
    deferredSearchQuery,
    catalogFilter,
    showDiscardedSuggestions,
    activeProfile?.id,
    selectedFormats,
    selectedInteractive,
    selectedMediaFilters,
    descriptionFilter,
    minStars,
    ratingSource,
    selectedStages,
    selectedLanguages,
    selectedHighlights,
    selectedThemes,
    conditionFilter,
    effectiveOwners,
    freshnessFilter,
    sortBy,
    usageByBookId,
    activeHubFilter,
    unifiedHubPool,
    hubScope,
    hubAgeOnly,
    activeProfile,
  ]);

  useEffect(() => {
    setVisibleBookLimit(72);
  }, [
    catalogFilter,
    deferredSearchQuery,
    showDiscardedSuggestions,
    selectedFormats,
    selectedInteractive,
    selectedMediaFilters,
    descriptionFilter,
    minStars,
    ratingSource,
    selectedStages,
    selectedLanguages,
    selectedHighlights,
    selectedThemes,
    conditionFilter,
    ownerFilter,
    selectedOwners,
    freshnessFilter,
    sortBy,
    activeHubFilter,
    hubScope,
    hubAgeOnly,
  ]);

  const displayedBooks = useMemo(
    () => filteredBooks.slice(0, visibleBookLimit),
    [filteredBooks, visibleBookLimit]
  );

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || filteredBooks.length <= visibleBookLimit) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleBookLimit((prev) => Math.min(filteredBooks.length, prev + 72));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredBooks.length, visibleBookLimit]);

  const isForActiveReader =
    ownerFilter === 'active-reader' && selectedOwners.length === 0;
  const isAllBooksScope = effectiveOwners.length === 0;
  const isCustomOwnerScope = !isForActiveReader && !isAllBooksScope;
  const activeToneClass = activeProfile
    ? AVATAR_TONES[activeProfile.avatarTone || 'teal'] || AVATAR_TONES.teal
    : AVATAR_TONES.teal;

  const activeFilterCount =
    (activeHubFilter ? 1 : 0) +
    (selectedFormats.length > 0 ? 1 : 0) +
    (selectedInteractive.length > 0 ? 1 : 0) +
    (selectedMediaFilters.length > 0 ? 1 : 0) +
    (descriptionFilter !== 'all' ? 1 : 0) +
    (minStars > 0 || ratingSource !== 'any' ? 1 : 0) +
    (selectedStages.length > 0 ? 1 : 0) +
    (selectedLanguages.length > 0 ? 1 : 0) +
    (selectedHighlights.length > 0 ? 1 : 0) +
    (selectedThemes.length > 0 ? 1 : 0) +
    (conditionFilter !== 'all' ? 1 : 0) +
    (freshnessFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'default' ? 1 : 0) +
    (isCustomOwnerScope ? 1 : 0) +
    (catalogFilter !== 'all' && catalogFilter !== 'wishlist' && catalogFilter !== 'loved' ? 1 : 0);

  const clearHubFilter = () => {
    setHubScope('all');
    setHubAgeOnly(false);
    navigate('library', undefined, { replace: true });
  };

  const handleSelectSiblingHub = (item: {
    kind: HomeEntityHubKind;
    id: string;
    name: string;
  }) => {
    navigate(
      'library',
      {
        hubKind: item.kind,
        hubId: item.id,
        hubName: item.name,
        ...(hubAgeOnly ? { hubAgeOnly: '1' } : {}),
      },
      { replace: Boolean(activeHubFilter) }
    );
    if (libraryScrollRef.current) {
      libraryScrollRef.current.scrollTop = 0;
    }
  };

  const openEntityDirectoryFromLibrary = (kind: HomeEntityHubKind) => {
    setIsFilterDrawerOpen(false);
    setEntityDirectoryKind(kind);
  };

  const resetAllFilters = () => {
    setCatalogFilter('all');
    setSelectedFormats([]);
    setSelectedInteractive([]);
    setSelectedMediaFilters([]);
    setDescriptionFilter('all');
    setMinStars(0);
    setRatingSource('any');
    setSelectedStages([]);
    setSelectedLanguages([]);
    setSelectedHighlights([]);
    setSelectedThemes([]);
    setOwnerFilter('all');
    setSelectedOwners([]);
    setConditionFilter('all');
    setFreshnessFilter('all');
    setSortBy('default');
    setSearchQuery('');
    setGlobalSearchQuery('');
    if (activeHubFilter) {
      clearHubFilter();
    }
  };

  const profileNameMap = useMemo(
    () => new Map(state.profiles.map((p) => [p.id.toLowerCase(), p.name])),
    [state.profiles]
  );

  const toggleOwnerFilter = (ownerKey: string) => {
    const target = ownerKey.trim();
    if (!target) return;

    const baseList =
      ownerFilter === 'custom' && selectedOwners.length > 0
        ? [...selectedOwners]
        : ownerFilter === 'active-reader' && activeProfile
          ? [activeProfile.id, 'shared']
          : ownerFilter !== 'all' && ownerFilter !== 'custom'
            ? [ownerFilter]
            : [];

    const targetLower = target.toLowerCase();
    const exists = baseList.some((o) => o.toLowerCase() === targetLower);
    const nextList = exists
      ? baseList.filter((o) => o.toLowerCase() !== targetLower)
      : [...baseList, target];

    if (nextList.length === 0) {
      setOwnerFilter('all');
      setSelectedOwners([]);
      return;
    }

    if (
      activeProfile &&
      nextList.length === 2 &&
      nextList.some((o) => o.toLowerCase() === activeProfile.id.toLowerCase()) &&
      nextList.some((o) => o.toLowerCase() === 'shared')
    ) {
      setOwnerFilter('active-reader');
      setSelectedOwners([]);
      return;
    }

    setOwnerFilter('custom');
    setSelectedOwners(nextList);
  };

  const selectAllReaders = () => {
    setOwnerFilter('all');
    setSelectedOwners([]);
  };

  const readersPillLabel = useMemo(() => {
    if (effectiveOwners.length === 0) return 'All Readers';
    const firstKey = effectiveOwners[0].toLowerCase();
    const firstLabel = firstKey === 'shared' ? 'Shared' : profileNameMap.get(firstKey) || effectiveOwners[0];
    if (effectiveOwners.length === 1) return firstLabel;
    return `${firstLabel} +${effectiveOwners.length - 1}`;
  }, [effectiveOwners, profileNameMap]);

  const bookTypePillLabel = useMemo(() => {
    const labels = [
      ...selectedFormats.map((fmt) => formatBookBinding(fmt as any) || fmt),
      ...selectedInteractive.map(
        (id) => INTERACTIVE_BOOK_CATEGORIES.find((c) => c.id === id)?.shortLabel || id
      ),
    ];
    if (labels.length === 0) return 'Book Type';
    if (labels.length === 1) return labels[0];
    return `${labels[0]} +${labels.length - 1}`;
  }, [selectedFormats, selectedInteractive]);

  const toggleBookTypeFormat = (fmt: string) => {
    setSelectedFormats((prev) =>
      prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]
    );
  };

  const toggleBookTypeInteractive = (feat: string) => {
    setSelectedInteractive((prev) =>
      prev.includes(feat) ? prev.filter((f) => f !== feat) : [...prev, feat]
    );
  };

  const handleOpenQuickScanner = () => {
    setPrewarmedStreamPromise(acquireCameraStream('environment'));
    setIsQuickScannerOpen(true);
  };

  const handleQuickIsbnDetected = async (isbn13: string) => {
    setIsQuickScannerOpen(false);
    setPrewarmedStreamPromise(null);

    const localMatch = state.books.find(
      (b) => b.isbn13 === isbn13 || b.isbn10 === isbn13
    );

    try {
      const catalogMatches = await store.lookupCanonicalCatalog(isbn13, { limit: 1 });
      if (catalogMatches[0]) {
        setFoundCandidate(catalogMatches[0]);
        return;
      }

      if (!pwaStatus.isOnline) {
        if (localMatch) {
          setInspectedBookId(localMatch.id);
          return;
        }
        store.notify(
          `Offline — ISBN ${isbn13} was not found in your offline catalog; add manually.`,
          'info'
        );
        openManualAddModal({ isbn: isbn13 });
        return;
      }

      const res = await catalogService.lookupByIsbn(isbn13, {
        retainRaw: state.settings?.retainRawProviderPayloads,
        enabledProviderIds: state.settings?.enabledMetadataProviders,
      });
      if (res.candidate) {
        setFoundCandidate(res.candidate);
        return;
      }
      if (localMatch) {
        setInspectedBookId(localMatch.id);
        return;
      }
      store.notify(`ISBN ${isbn13} not found in catalog — add manually.`, 'info');
      openManualAddModal({ isbn: isbn13 });
    } catch (err) {
      if (localMatch) {
        setInspectedBookId(localMatch.id);
      } else {
        store.notify(err instanceof Error ? err.message : String(err), 'error');
      }
    }
  };

  const handleQuickTitleDetected = async (titleQuery: string) => {
    setIsQuickScannerOpen(false);
    setPrewarmedStreamPromise(null);
    try {
      const catalogMatches = await store.lookupCanonicalCatalog(titleQuery, { limit: 5 });
      if (catalogMatches[0]) {
        setFoundCandidate(catalogMatches[0]);
        return;
      }

      if (!pwaStatus.isOnline) {
        store.notify(
          `Offline — no offline catalog match for "${titleQuery}"; add manually.`,
          'info'
        );
        openManualAddModal({ title: titleQuery });
        return;
      }

      const res = await catalogService.searchBooks(
        { query: titleQuery },
        {
          retainRaw: state.settings?.retainRawProviderPayloads,
          enabledProviderIds: state.settings?.enabledMetadataProviders,
          limit: 5,
        }
      );
      if (res.candidates.length > 0) {
        void store.saveQueriedBookSuggestions(res.candidates, {
          query: titleQuery,
          shelfKey: 'quick-scan-search',
        });
      }
      if (res.candidates[0]) {
        setFoundCandidate(res.candidates[0]);
      } else {
        store.notify(`No catalog match for "${titleQuery}".`, 'info');
      }
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleAddQuickCandidate = async (
    candidate: BookCandidate,
    status: 'owned' | 'wishlist' | 'interested',
    opts?: {
      condition?: BookCondition;
      owners?: string[];
      loved?: boolean;
      alreadyRead?: boolean;
      dominantColor?: string;
      dominantColorSwatches?: string[];
      dominantColorMode?: 'prominent' | 'dominant' | 'soft';
    }
  ) => {
    try {
      await store.addBookFromCandidate(candidate, {
        collectionStatus: status,
        condition: opts?.condition || 'good',
        owners: opts?.owners || (activeProfile ? [activeProfile.id, 'shared'] : ['shared']),
        loved: opts?.loved || false,
        alreadyRead: status === 'owned' ? Boolean(opts?.alreadyRead) : false,
        readByProfileId: activeProfile?.id,
        dominantColor: opts?.dominantColor,
        dominantColorSwatches: opts?.dominantColorSwatches,
        dominantColorMode: opts?.dominantColorMode,
      });
      setFoundCandidate(null);
      store.notify(
        `Added "${candidate.title}" to ${
          status === 'owned'
            ? 'Library'
            : status === 'wishlist'
              ? 'Wishlist'
              : 'Discovery'
        }`,
        'success'
      );
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const sharedFilterProps = {
    catalogFilter,
    setCatalogFilter,
    selectedFormats,
    setSelectedFormats,
    selectedInteractive,
    setSelectedInteractive,
    selectedMediaFilters,
    setSelectedMediaFilters,
    descriptionFilter,
    setDescriptionFilter,
    minStars,
    setMinStars,
    ratingSource,
    setRatingSource,
    selectedStages,
    setSelectedStages,
    selectedLanguages,
    setSelectedLanguages,
    selectedHighlights,
    setSelectedHighlights,
    selectedThemes,
    setSelectedThemes,
    ownerFilter,
    setOwnerFilter,
    selectedOwners,
    setSelectedOwners,
    conditionFilter,
    setConditionFilter,
    freshnessFilter,
    setFreshnessFilter,
    sortBy,
    setSortBy,
    availableThemes,
    availableLanguages,
    ownerChoices,
    effectiveOwners,
    activeHubSummary: activeHubFilter
      ? { kind: activeHubFilter.kind, name: activeHubFilter.name }
      : null,
    hubKindCounts,
    onOpenEntityDirectory: openEntityDirectoryFromLibrary,
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col text-left min-w-0">
      {/* Desktop 2-Column Layout: Persistent Collapsible Filter Sidebar + Fixed Search & Scrollable Books */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:gap-6 min-w-0">
        {isDesktopSidebarOpen && (
          <aside
            aria-label="Library filters sidebar"
            className="hidden lg:flex lg:flex-col lg:w-72 shrink-0 rounded-[var(--radius-card)] bg-surface border border-edge lr-card p-4 lg:mt-4 lg:mb-6 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-edge-subtle shrink-0">
              <div className="flex items-center gap-2">
                <Icon name="filter" className="w-4 h-4 text-primary" />
                <h2 className="font-display text-lg font-semibold text-ink">
                  Filters
                </h2>
              </div>
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Reset ({activeFilterCount})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsDesktopSidebarOpen(false)}
                  aria-label="Hide filters sidebar"
                  className="text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Hide
                </button>
              )}
            </div>

            <div className="overflow-y-auto overscroll-y-contain pr-1 flex-1 min-h-0">
              <LibraryFilterControls {...sharedFilterProps} />
            </div>
          </aside>
        )}

        {/* Right Main Catalog Workspace */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Fixed Search + Pills + Active Tags Bar */}
          <div
            data-library-floating-controls="true"
            style={{ backgroundColor: 'var(--background)' }}
            className="shrink-0 z-20 -mx-4 sm:-mx-6 lg:mx-0 px-4 sm:px-6 lg:px-0 pt-3 sm:pt-3.5 lg:pt-4 pb-2.5 bg-canvas border-b border-edge-subtle space-y-2.5"
          >
            <ClearableInput
              id="catalog-search-input"
              value={searchQuery}
              onValueChange={handleSearchChange}
              leadingIcon={<Icon name="search" className="w-4 h-4" />}
              placeholder="Search your collection"
              aria-label="Search your collection"
              trailingWidth="double"
              className="h-11 rounded-xl bg-surface border border-edge text-base sm:text-sm text-ink placeholder:text-ink-muted shadow-2xs transition-[border-color,box-shadow] focus:outline-none focus-visible:outline-none focus:border-primary focus:ring-2 focus:ring-primary/25 dark:focus:border-[var(--highlight)] dark:focus:ring-[var(--highlight)]/25"
              trailingElement={
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    data-action="open-ai-collection-search"
                    aria-label="AI book search"
                    title="AI book search"
                    onClick={() => setIsAiSearchOpen(true)}
                    className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-accent hover:bg-surface-elevated transition-colors cursor-pointer"
                  >
                    <Icon name="sparkles" className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-action="open-library-filters"
                    aria-label={
                      activeFilterCount > 0
                        ? `Open filters sidebar (${activeFilterCount} active)`
                        : 'Open filters sidebar'
                    }
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        setIsFilterDrawerOpen(true);
                      } else {
                        setIsDesktopSidebarOpen((prev) => !prev);
                      }
                    }}
                    className={`relative min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      activeFilterCount > 0
                        ? 'text-primary bg-primary/10 hover:bg-primary/15'
                        : 'text-ink-secondary hover:text-ink hover:bg-surface-elevated'
                    }`}
                  >
                    <Icon name="sliders" className="w-4 h-4" />
                    {activeFilterCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary"
                      />
                    )}
                  </button>
                </div>
              }
            />

            {/* Thin Horizontal Scrolling Pills Row */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* Multi-Select Readers Dropdown Pill */}
              <button
                type="button"
                data-action="open-reader-filter-sheet"
                aria-expanded={isReaderSheetOpen ? 'true' : 'false'}
                onClick={() => setIsReaderSheetOpen(true)}
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveOwners.length > 0
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-ink border border-edge hover:bg-surface-elevated'
                }`}
              >
                {effectiveOwners.length === 1 && effectiveOwners[0].toLowerCase() !== 'shared' && (() => {
                  const matchedChoice = ownerChoices.find(
                    (c) => c.key.toLowerCase() === effectiveOwners[0].toLowerCase()
                  );
                  const pillTone =
                    AVATAR_TONES[matchedChoice?.tone || 'teal'] || AVATAR_TONES.teal;
                  return (
                    <span
                      className={`w-4 h-4 rounded-full text-[9px] font-bold inline-flex items-center justify-center shrink-0 ${pillTone}`}
                    >
                      {readersPillLabel.charAt(0).toUpperCase()}
                    </span>
                  );
                })()}
                <span>{readersPillLabel}</span>
                <Icon name="chevronDown" className="w-3.5 h-3.5 opacity-80" />
              </button>

              <button
                type="button"
                data-action="set-catalog-filter"
                data-filter="all"
                aria-pressed={catalogFilter === 'all' ? 'true' : 'false'}
                aria-label={`Library, ${ownedLibraryCount} ${ownedLibraryCount === 1 ? 'book' : 'books'}`}
                onClick={() => setCatalogFilter('all')}
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  catalogFilter === 'all'
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-ink-secondary border border-edge hover:text-ink hover:bg-surface-elevated'
                }`}
              >
                <span>All</span>
                <span className="font-mono-tabular text-[11px] opacity-85">{ownedLibraryCount}</span>
              </button>

              <button
                type="button"
                data-action="set-catalog-filter"
                data-filter="wishlist"
                aria-pressed={catalogFilter === 'wishlist' ? 'true' : 'false'}
                aria-label={`Wishlist, ${wishlistCount} ${wishlistCount === 1 ? 'book' : 'books'}`}
                onClick={() =>
                  setCatalogFilter((prev) => (prev === 'wishlist' ? 'all' : 'wishlist'))
                }
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  catalogFilter === 'wishlist'
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-accent border border-edge hover:bg-surface-elevated'
                }`}
              >
                <Icon name="wishlist" className="w-3.5 h-3.5" />
                <span>Wishlist</span>
                <span className="font-mono-tabular text-[11px] opacity-85">{wishlistCount}</span>
              </button>

              <button
                type="button"
                data-action="set-catalog-filter"
                data-filter="interested"
                aria-pressed={catalogFilter === 'interested' ? 'true' : 'false'}
                aria-label={`Discovery, ${suggestionsCount} ${suggestionsCount === 1 ? 'book' : 'books'}`}
                onClick={() =>
                  setCatalogFilter((prev) => (prev === 'interested' ? 'all' : 'interested'))
                }
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  catalogFilter === 'interested'
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-ink-secondary border border-edge hover:text-ink hover:bg-surface-elevated'
                }`}
              >
                <Icon name="bookmark" className="w-3.5 h-3.5" />
                <span>Discovery</span>
                <span className="font-mono-tabular text-[11px] opacity-85">{suggestionsCount}</span>
              </button>

              <button
                type="button"
                data-action="set-catalog-filter"
                data-filter="loved"
                aria-pressed={catalogFilter === 'loved' ? 'true' : 'false'}
                aria-label={`Loved, ${lovedCount} ${lovedCount === 1 ? 'book' : 'books'}`}
                onClick={() =>
                  setCatalogFilter((prev) => (prev === 'loved' ? 'all' : 'loved'))
                }
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  catalogFilter === 'loved'
                    ? 'bg-loved text-loved-fg shadow-2xs'
                    : 'bg-surface text-danger border border-edge hover:bg-surface-elevated'
                }`}
              >
                <Icon
                  name={catalogFilter === 'loved' ? 'heartFilled' : 'heart'}
                  className="w-3.5 h-3.5"
                />
                <span>Loved</span>
                <span className="font-mono-tabular text-[11px] opacity-85">{lovedCount}</span>
              </button>

              <button
                type="button"
                data-action="toggle-quick-mark-mode"
                aria-pressed={isQuickMarkMode ? 'true' : 'false'}
                onClick={() => setIsQuickMarkMode((prev) => !prev)}
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isQuickMarkMode
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-ink-secondary border border-edge hover:text-ink hover:bg-surface-elevated'
                }`}
              >
                <Icon name="checklist" className="w-3.5 h-3.5" />
                <span>Quick Mark</span>
              </button>

              {/* Unified Multi-Select Book Type & Interactive Slide-Up Trigger Pill */}
              <button
                type="button"
                data-action="open-format-filter-sheet"
                aria-expanded={isBookTypeSheetOpen ? 'true' : 'false'}
                onClick={() => setIsBookTypeSheetOpen(true)}
                className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedFormats.length > 0 || selectedInteractive.length > 0
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'bg-surface text-ink-secondary border border-edge hover:text-ink hover:bg-surface-elevated'
                }`}
              >
                <span>{bookTypePillLabel}</span>
                <Icon name="chevronDown" className="w-3.5 h-3.5 opacity-80" />
              </button>

              {(
                [
                  { kind: 'character' as const, label: 'Characters', activePrefix: 'Character' },
                  { kind: 'author' as const, label: 'Authors', activePrefix: 'Author' },
                  { kind: 'illustrator' as const, label: 'Illustrators', activePrefix: 'Illustrator' },
                  { kind: 'series' as const, label: 'Series', activePrefix: 'Series' },
                ]
              ).map((hubOption) => {
                if (hubKindCounts[hubOption.kind] === 0) return null;
                const isActive = activeHubFilter?.kind === hubOption.kind;
                return (
                  <button
                    key={hubOption.kind}
                    type="button"
                    data-action="open-library-entity-pill"
                    data-hub-kind={hubOption.kind}
                    aria-pressed={isActive ? 'true' : 'false'}
                    onClick={() => openEntityDirectoryFromLibrary(hubOption.kind)}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-primary text-primary-fg shadow-2xs'
                        : 'bg-surface text-ink-secondary border border-edge hover:text-ink hover:bg-surface-elevated'
                    }`}
                  >
                    <span className="truncate max-w-[140px]">
                      {isActive && activeHubFilter
                        ? `${hubOption.activePrefix}: ${activeHubFilter.name}`
                        : hubOption.label}
                    </span>
                    <Icon name="chevronDown" className="w-3.5 h-3.5 opacity-80 shrink-0" />
                  </button>
                );
              })}

              <div
                role="group"
                aria-label="Catalog layout"
                className="inline-flex items-center p-0.5 rounded-full bg-surface-subtle border border-edge shrink-0 ml-auto"
              >
                <button
                  type="button"
                  data-action="set-book-view-mode"
                  data-view-mode="grid"
                  aria-pressed={viewMode === 'grid'}
                  aria-label="Grid view"
                  title="Grid view"
                  onClick={() => store.updateSettings({ bookViewMode: 'grid' })}
                  className={`min-h-[30px] min-w-[30px] px-2 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Icon name="grid" className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-action="set-book-view-mode"
                  data-view-mode="list"
                  aria-pressed={viewMode === 'list'}
                  aria-label="List view"
                  title="List view"
                  onClick={() => store.updateSettings({ bookViewMode: 'list' })}
                  className={`min-h-[30px] min-w-[30px] px-2 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Icon name="list" className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Active Removable Filter Controls */}
            {(selectedFormats.length > 0 ||
              selectedInteractive.length > 0 ||
              selectedMediaFilters.length > 0 ||
              descriptionFilter !== 'all' ||
              minStars > 0 ||
              ratingSource !== 'any' ||
              selectedStages.length > 0 ||
              selectedLanguages.length > 0 ||
              selectedHighlights.length > 0 ||
              selectedThemes.length > 0 ||
              isCustomOwnerScope ||
              conditionFilter !== 'all' ||
              freshnessFilter !== 'all' ||
              sortBy !== 'default') && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {selectedFormats.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    data-action="toggle-library-format"
                    data-format={fmt}
                    onClick={() => setSelectedFormats((prev) => prev.filter((f) => f !== fmt))}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>{formatBookBinding(fmt as any) || fmt}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}

                {selectedInteractive.map((featId) => {
                  const label =
                    INTERACTIVE_BOOK_CATEGORIES.find((c) => c.id === featId)?.label || featId;
                  return (
                    <button
                      key={featId}
                      type="button"
                      data-action="toggle-library-interactive"
                      data-interactive={featId}
                      onClick={() =>
                        setSelectedInteractive((prev) => prev.filter((f) => f !== featId))
                      }
                      className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <span>{label}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  );
                })}

                {selectedMediaFilters.map((mediaId) => {
                  const label =
                    MEDIA_MEMORY_OPTIONS.find((m) => m.id === mediaId)?.label || mediaId;
                  return (
                    <button
                      key={mediaId}
                      type="button"
                      data-action="toggle-library-media"
                      data-media={mediaId}
                      onClick={() =>
                        setSelectedMediaFilters((prev) => prev.filter((m) => m !== mediaId))
                      }
                      className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <span>{label}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  );
                })}

                {descriptionFilter !== 'all' && (
                  <button
                    type="button"
                    data-action="set-library-description-filter"
                    data-description-filter="all"
                    onClick={() => setDescriptionFilter('all')}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>
                      {DESCRIPTION_FILTER_OPTIONS.find((o) => o.id === descriptionFilter)?.label ||
                        descriptionFilter}
                    </span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}

                {(minStars > 0 || ratingSource !== 'any') && (
                  <button
                    type="button"
                    data-action="reset-library-stars"
                    onClick={() => {
                      setMinStars(0);
                      setRatingSource('any');
                    }}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>
                      {minStars > 0 ? `${minStars}+ ★` : 'Rated'}
                      {ratingSource !== 'any'
                        ? ` · ${
                            RATING_SOURCE_OPTIONS.find((s) => s.id === ratingSource)?.label ||
                            ratingSource
                          }`
                        : ''}
                    </span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}

                {selectedStages.map((stageId) => (
                  <button
                    key={stageId}
                    type="button"
                    data-action="toggle-library-stage"
                    data-stage={stageId}
                    onClick={() =>
                      setSelectedStages((prev) => prev.filter((s) => s !== stageId))
                    }
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>{formatReadingStage(stageId as any) || stageId}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}

                {selectedLanguages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    data-action="toggle-library-language"
                    data-language={lang}
                    onClick={() =>
                      setSelectedLanguages((prev) => prev.filter((l) => l !== lang))
                    }
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>{lang.charAt(0).toUpperCase() + lang.slice(1)}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}

                {selectedHighlights.map((hlId) => {
                  const label =
                    BOOK_HIGHLIGHT_OPTIONS.find((h) => h.id === hlId)?.label || hlId;
                  return (
                    <button
                      key={hlId}
                      type="button"
                      data-action="toggle-library-highlight"
                      data-highlight={hlId}
                      onClick={() =>
                        setSelectedHighlights((prev) => prev.filter((h) => h !== hlId))
                      }
                      className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <span>{label}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  );
                })}

                {selectedThemes.map((th) => (
                  <button
                    key={th}
                    type="button"
                    data-action="toggle-library-theme"
                    data-theme-tag={th}
                    onClick={() =>
                      setSelectedThemes((prev) =>
                        prev.filter((t) => t.toLowerCase() !== th.toLowerCase())
                      )
                    }
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>#{th}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}

                {isCustomOwnerScope &&
                  effectiveOwners.map((own) => {
                    const lower = own.toLowerCase();
                    const label = lower === 'shared' ? 'Shared' : profileNameMap.get(lower) || own;
                    return (
                      <button
                        key={own}
                        type="button"
                        data-action="toggle-library-owner"
                        data-owner={own}
                        onClick={() =>
                          setSelectedOwners((prev) =>
                            prev.filter((o) => o.toLowerCase() !== own.toLowerCase())
                          )
                        }
                        className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                      >
                        <span>{label}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    );
                  })}

                {conditionFilter !== 'all' && (
                  <button
                    type="button"
                    data-action="set-library-condition"
                    data-condition-filter="all"
                    onClick={() => setConditionFilter('all')}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>{conditionFilter === 'good' ? 'Good Condition' : 'Needs Care'}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}

                {freshnessFilter !== 'all' && (
                  <button
                    type="button"
                    data-action="set-library-freshness"
                    data-freshness="all"
                    onClick={() => setFreshnessFilter('all')}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>{freshnessFilter}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}

                {sortBy !== 'default' && (
                  <button
                    type="button"
                    data-action="set-library-sort"
                    data-sort="default"
                    onClick={() => setSortBy('default')}
                    className="min-h-[28px] px-2.5 py-0.5 rounded-md bg-surface-elevated border border-primary/35 text-primary text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <span>Sort: {sortBy}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}

                <button
                  type="button"
                  data-action="reset-library-filters"
                  onClick={resetAllFilters}
                  className="text-[11px] font-semibold text-ink-secondary hover:text-ink px-1.5 py-0.5 cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {/* Independent Scrollable Books Section (overscroll/bounce stays inside here only) */}
          <div
            ref={libraryScrollRef}
            data-library-books-scroll="true"
            className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain -mx-4 sm:-mx-6 lg:-mx-3 px-4 sm:px-6 lg:px-3 pt-3.5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-8"
          >
            {activeHubFilter && hubStats && (
              <div
                data-active-hub-banner="true"
                className="mb-3 rounded-2xl bg-surface border border-edge p-3 sm:p-3.5 lr-card space-y-2"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <EntityHubCircleAvatar
                      item={{
                        name: activeHubFilter.name,
                        kind: activeHubFilter.kind,
                        imageUrl: activeHubFilter.imageUrl,
                        fallbackCoverUrls: hubStats.fallbackCoverUrls,
                      }}
                      sizeClass="w-11 h-11 sm:w-12 sm:h-12 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted leading-none">
                        {activeHubFilter.kind === 'character'
                          ? 'Character'
                          : activeHubFilter.kind === 'author'
                            ? 'Author'
                            : activeHubFilter.kind === 'illustrator'
                              ? 'Illustrator'
                              : 'Series'}
                      </p>
                      <h2 className="font-display text-base sm:text-lg font-semibold text-ink leading-tight truncate mt-0.5">
                        {activeHubFilter.name}
                      </h2>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-action="back-to-home-from-hub"
                      onClick={() => goBackOrNavigate('home')}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-xs font-semibold text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Icon name="arrowLeft" className="w-3.5 h-3.5" />
                      <span>Home</span>
                    </button>
                    <button
                      type="button"
                      data-action="clear-active-hub"
                      onClick={clearHubFilter}
                      aria-label="Clear filter and show all Library books"
                      title="Remove filter and stay in Library"
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-ink-secondary hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Icon name="close" className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {activeHubFilter.note && (
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    {activeHubFilter.note}
                  </p>
                )}

                {siblingHubs.length > 1 && (
                  <div
                    data-hub-sibling-switcher="true"
                    aria-label={`Switch ${activeHubFilter.kind}`}
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-edge-subtle pb-0.5"
                  >
                    {siblingHubs.slice(0, 24).map((sibling) => {
                      const isCurrent =
                        sibling.id === activeHubFilter.id ||
                        slugifyEntityName(sibling.name) ===
                          slugifyEntityName(activeHubFilter.name);
                      const siblingCount = hubAgeOnly
                        ? sibling.ageMatchedCount
                        : sibling.totalCount;
                      return (
                        <button
                          key={`${sibling.kind}_${sibling.id}`}
                          type="button"
                          data-hub-sibling-id={sibling.id}
                          aria-current={isCurrent ? 'true' : undefined}
                          onClick={() => {
                            if (!isCurrent) handleSelectSiblingHub(sibling);
                          }}
                          className={`h-8 pl-1.5 pr-2 rounded-lg border inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-primary text-primary-fg border-primary shadow-xs'
                              : 'bg-surface-subtle hover:bg-surface-elevated text-ink-secondary hover:text-ink border-edge'
                          }`}
                        >
                          <EntityHubCircleAvatar
                            item={sibling}
                            sizeClass="w-5 h-5 shrink-0"
                          />
                          <span className="whitespace-nowrap">{sibling.name}</span>
                          <span
                            className={`text-[10px] font-mono-tabular ${
                              isCurrent ? 'opacity-90' : 'text-ink-muted'
                            }`}
                          >
                            {siblingCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-edge-subtle">
                  <div
                    role="group"
                    aria-label="Hub scope"
                    className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-edge-subtle"
                  >
                    {(
                      [
                        { id: 'all' as const, label: 'All', count: hubStats.totalCount },
                        { id: 'library' as const, label: 'Library', count: hubStats.libraryCount },
                        { id: 'discovery' as const, label: 'Discovery', count: hubStats.discoveryCount },
                      ]
                    ).map((opt) => {
                      const isScopeSelected =
                        catalogFilter === 'interested'
                          ? opt.id === 'discovery'
                          : catalogFilter === 'all' && hubScope === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-hub-scope={opt.id}
                          aria-pressed={isScopeSelected}
                          onClick={() => {
                            setHubScope(opt.id);
                            if (
                              catalogFilter === 'owned' ||
                              catalogFilter === 'wishlist' ||
                              catalogFilter === 'interested' ||
                              catalogFilter === 'loved'
                            ) {
                              setCatalogFilter('all');
                            }
                          }}
                          className={`h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                            isScopeSelected
                              ? 'bg-primary text-primary-fg shadow-2xs'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span className="font-mono-tabular opacity-80">{opt.count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeProfile && (
                    <button
                      type="button"
                      data-action="toggle-hub-age-only"
                      aria-pressed={hubAgeOnly}
                      onClick={() => setHubAgeOnly((prev) => !prev)}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                        hubAgeOnly
                          ? 'bg-accent text-accent-fg border-accent'
                          : 'bg-surface-subtle text-ink-secondary border-edge hover:text-ink'
                      }`}
                    >
                      <span>Age {activeProfile.age}y</span>
                      <span className="font-mono-tabular opacity-80">{hubStats.ageMatchCount}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {isQuickMarkMode && (
              <div
                data-quick-mark-banner="true"
                className="mb-3 rounded-xl bg-primary/8 border border-primary/25 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-ink">
                  <strong>Quick Mark active</strong> — tap Check to toggle Read
                  {activeProfile ? ` for ${activeProfile.name}` : ''} or Heart for Favorites.
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickMarkMode(false)}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}

            {catalogFilter === 'interested' && (
              <div className="mb-3 rounded-xl bg-surface-subtle border border-edge px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-secondary">
                  Bunko catalog ({catalogBooks.length.toLocaleString()} curated titles) &amp; Home discovery suggestions outside your personal library.
                </span>
                {discardedSuggestionsCount > 0 && (
                  <button
                    type="button"
                    data-action="toggle-show-discarded-suggestions"
                    aria-pressed={showDiscardedSuggestions}
                    onClick={() => setShowDiscardedSuggestions((prev) => !prev)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      showDiscardedSuggestions
                        ? 'bg-primary text-primary-fg border-primary'
                        : 'bg-surface hover:bg-surface-elevated border-edge text-ink'
                    }`}
                  >
                    {showDiscardedSuggestions
                      ? `Hide discarded (${discardedSuggestionsCount})`
                      : `Show discarded (${discardedSuggestionsCount})`}
                  </button>
                )}
              </div>
            )}

            {filteredBooks.length > 0 ? (
              <>
              {viewMode === 'list' ? (
                <BookCoverList className="relative z-0">
                  {displayedBooks.map((book) => {
                    const catalogRec = catalogRecordByVirtualId.get(book.id);
                    const isSuggestion =
                      normalizeCollectionStatus(book.collectionStatus) === 'interested';
                    const isDiscarded = isBookDiscardedForProfile(book, activeProfile?.id);
                    const bookUsage = usageByBookId.get(book.id);
                    const isReadByActive = Boolean(bookUsage?.isReadByActiveProfile);
                    return (
                      <BookCoverCard
                        key={book.id}
                        book={book}
                        activeProfile={activeProfile}
                        profiles={state.profiles}
                        layout="list"
                        size={libraryCardConfig.size}
                        customWidth={libraryCardConfig.customWidth}
                        aspectRatio={libraryCardConfig.aspectRatio}
                        infoPlacement={libraryCardConfig.infoPlacement}
                        cardFrame={libraryCardConfig.cardFrame}
                        showCoverOverlays={libraryCardConfig.showCoverOverlays}
                        showUsageAdorno={showCoverUsageAdornos}
                        showRotationHistory={showRotationHistory}
                        fields={libraryCardConfig.fields}
                        usage={bookUsage}
                        hideBookCoverInternalBadges
                        onInspect={handleInspectBook}
                        listTrailingAction={
                          isDiscarded ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void store.restoreDiscardedBook(book.id, activeProfile?.id);
                              }}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-primary hover:text-primary-fg border border-edge text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Restore
                            </button>
                          ) : isSuggestion ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (catalogRec) {
                                    void store.addBookFromCandidate(
                                      catalogBookRecordToCandidate(catalogRec),
                                      {
                                        collectionStatus: 'owned',
                                        owners: activeProfile ? [activeProfile.id, 'shared'] : ['shared'],
                                      }
                                    );
                                  } else {
                                    void store.updateBook(book.id, { collectionStatus: 'owned' });
                                  }
                                }}
                                aria-label={`Move ${book.title} to Library`}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-primary text-primary-fg text-xs font-semibold cursor-pointer"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void store.discardSuggestedBook(
                                    catalogRec ? catalogBookRecordToCandidate(catalogRec) : book,
                                    activeProfile?.id
                                  );
                                }}
                                aria-label={`Hide ${book.title}`}
                                className="min-h-[36px] min-w-[36px] rounded-lg bg-surface-subtle hover:bg-danger-solid hover:text-danger-solid-fg border border-edge text-ink-secondary flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="eyeOff" className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : isQuickMarkMode ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                data-action="quick-mark-read"
                                aria-pressed={isReadByActive ? 'true' : 'false'}
                                aria-label={
                                  isReadByActive
                                    ? `Unmark ${book.title} as read`
                                    : `Mark ${book.title} as read`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void store.setProfileBookReadingStatus(
                                    activeProfile?.id,
                                    book.id,
                                    isReadByActive ? 'to-read' : 'read'
                                  );
                                }}
                                className={`min-h-[36px] min-w-[36px] px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                                  isReadByActive
                                    ? 'bg-success/15 border-success/35 text-success'
                                    : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary'
                                }`}
                              >
                                <Icon
                                  name={isReadByActive ? 'checkCircle' : 'check'}
                                  className="w-3.5 h-3.5"
                                />
                              </button>
                              <button
                                type="button"
                                data-action="quick-mark-loved"
                                aria-pressed={book.loved ? 'true' : 'false'}
                                aria-label={
                                  book.loved
                                    ? `Remove ${book.title} from favorites`
                                    : `Mark ${book.title} as favorite`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void store.toggleBookLoved(book.id);
                                }}
                                className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                  book.loved
                                    ? 'bg-loved border-loved text-loved-fg shadow-2xs'
                                    : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary hover:text-loved'
                                }`}
                              >
                                <Icon
                                  name={book.loved ? 'heartFilled' : 'heart'}
                                  className="w-3.5 h-3.5"
                                />
                              </button>
                            </div>
                          ) : undefined
                        }
                      />
                    );
                  })}
                </BookCoverList>
              ) : (
                <BookCoverGrid
                  size={libraryCardConfig.size}
                  customWidth={libraryCardConfig.customWidth}
                  infoPlacement={libraryCardConfig.infoPlacement}
                  className="relative z-0"
                >
                  {displayedBooks.map((book) => {
                    const catalogRec = catalogRecordByVirtualId.get(book.id);
                    const isSuggestion =
                      normalizeCollectionStatus(book.collectionStatus) === 'interested';
                    const isDiscarded = isBookDiscardedForProfile(book, activeProfile?.id);
                    const bookUsage = usageByBookId.get(book.id);
                    const isReadByActive = Boolean(bookUsage?.isReadByActiveProfile);

                    const topRightAction = isDiscarded ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void store.restoreDiscardedBook(book.id, activeProfile?.id);
                        }}
                        aria-label={`Restore ${book.title} to Discovery`}
                        title="Restore to Discovery"
                        className="absolute top-1.5 right-1.5 z-30 min-h-[28px] px-2 py-0.5 rounded-md bg-surface/95 hover:bg-primary hover:text-primary-fg border border-edge text-[10px] font-semibold text-ink shadow-xs transition-colors cursor-pointer"
                      >
                        Restore
                      </button>
                    ) : isSuggestion ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void store.discardSuggestedBook(
                            catalogRec ? catalogBookRecordToCandidate(catalogRec) : book,
                            activeProfile?.id
                          );
                        }}
                        aria-label={`Hide ${book.title} from Discovery`}
                        title="Not interested"
                        className="absolute top-0.5 right-0.5 z-30 min-h-[36px] min-w-[36px] flex items-start justify-end p-1.5 cursor-pointer"
                      >
                        <span className="w-7 h-7 rounded-full bg-surface/90 hover:bg-danger-solid hover:text-danger-solid-fg border border-edge text-ink-secondary shadow-xs flex items-center justify-center transition-colors">
                          <Icon name="eyeOff" className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    ) : isQuickMarkMode ? (
                      <button
                        type="button"
                        data-action="quick-mark-loved"
                        aria-pressed={book.loved ? 'true' : 'false'}
                        aria-label={
                          book.loved
                            ? `Remove ${book.title} from favorites`
                            : `Mark ${book.title} as favorite`
                        }
                        title={book.loved ? 'Favorite' : 'Mark as favorite'}
                        onClick={(e) => {
                          e.stopPropagation();
                          void store.toggleBookLoved(book.id);
                        }}
                        className="absolute top-0.5 right-0.5 z-30 min-h-[38px] min-w-[38px] flex items-start justify-end p-1.5 cursor-pointer"
                      >
                        <span
                          className={`w-7 h-7 rounded-full border shadow-xs flex items-center justify-center transition-colors ${
                            book.loved
                              ? 'bg-loved border-loved text-loved-fg'
                              : 'bg-surface/95 hover:bg-surface-elevated border-edge text-ink-secondary hover:text-loved'
                          }`}
                        >
                          <Icon
                            name={book.loved ? 'heartFilled' : 'heart'}
                            className="w-3.5 h-3.5"
                          />
                        </span>
                      </button>
                    ) : undefined;
                    const bottomRightAction = isSuggestion && !isDiscarded ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (catalogRec) {
                              void store.addBookFromCandidate(
                                catalogBookRecordToCandidate(catalogRec),
                                {
                                  collectionStatus: 'owned',
                                  owners: activeProfile ? [activeProfile.id, 'shared'] : ['shared'],
                                }
                              );
                            } else {
                              void store.updateBook(book.id, { collectionStatus: 'owned' });
                            }
                          }}
                          aria-label={`Add ${book.title} to Library`}
                          title="Add to Library"
                          className="absolute -bottom-1 -right-1 z-20 min-h-[40px] min-w-[40px] flex items-end justify-end p-2 cursor-pointer"
                        >
                          <span className="w-7 h-7 rounded-full bg-surface/95 hover:bg-primary hover:text-primary-fg border border-edge text-ink shadow-xs flex items-center justify-center transition-colors">
                            <Icon name="plus" className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      ) : isQuickMarkMode && !isDiscarded ? (
                        <button
                          type="button"
                          data-action="quick-mark-read"
                          aria-pressed={isReadByActive ? 'true' : 'false'}
                          aria-label={
                            isReadByActive
                              ? `Unmark ${book.title} as read`
                              : `Mark ${book.title} as read`
                          }
                          title={isReadByActive ? 'Already Read' : 'Mark as Read'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void store.setProfileBookReadingStatus(
                              activeProfile?.id,
                              book.id,
                              isReadByActive ? 'to-read' : 'read'
                            );
                          }}
                          className="absolute -bottom-1 -right-1 z-30 min-h-[40px] min-w-[40px] flex items-end justify-end p-2 cursor-pointer"
                        >
                          <span
                            className={`w-7 h-7 rounded-full border shadow-xs flex items-center justify-center transition-colors ${
                              isReadByActive
                                ? 'bg-success text-primary-fg border-success'
                                : 'bg-surface/95 hover:bg-primary hover:text-primary-fg border-edge text-ink-secondary'
                            }`}
                          >
                            <Icon
                              name={isReadByActive ? 'checkCircle' : 'check'}
                              className="w-3.5 h-3.5"
                            />
                          </span>
                        </button>
                      ) : undefined;
                    return (
                      <BookCoverCard
                        key={book.id}
                        book={book}
                        activeProfile={activeProfile}
                        profiles={state.profiles}
                        layout="grid"
                        size={libraryCardConfig.size}
                        customWidth={libraryCardConfig.customWidth}
                        aspectRatio={libraryCardConfig.aspectRatio}
                        infoPlacement={libraryCardConfig.infoPlacement}
                        cardFrame={libraryCardConfig.cardFrame}
                        showCoverOverlays={libraryCardConfig.showCoverOverlays}
                        showUsageAdorno={showCoverUsageAdornos}
                        showRotationHistory={showRotationHistory}
                        fields={libraryCardConfig.fields}
                        usage={bookUsage}
                        hideBookCoverInternalBadges
                        onInspect={handleInspectBook}
                        topRightCoverAction={topRightAction}
                        bottomRightCoverAction={bottomRightAction}
                      />
                    );
                  })}
                </BookCoverGrid>
              )}
              {filteredBooks.length > displayedBooks.length && (
                <div
                  ref={loadMoreRef}
                  className="pt-5 pb-2 flex flex-col items-center justify-center gap-2 text-center"
                >
                  <p className="text-[11px] font-mono-tabular text-ink-muted">
                    Showing {displayedBooks.length.toLocaleString()} of{' '}
                    {filteredBooks.length.toLocaleString()} books
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleBookLimit((prev) => Math.min(filteredBooks.length, prev + 72))
                    }
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                  >
                    Show More
                  </button>
                </div>
              )}
              </>
            ) : (
              <div className="rounded-xl bg-surface border border-edge p-8 text-center space-y-3 lr-card">
                <BotanicalIllustration variant="empty-library" className="w-40 h-auto mx-auto" />
                <h2 className="font-display text-xl font-semibold text-ink">
                  {state.books.length === 0 ? 'Your household library is ready for its first books' : 'No books match these filters'}
                </h2>
                <p className="text-xs text-ink-secondary max-w-sm mx-auto">
                  {state.books.length === 0
                    ? 'Scan a barcode, search online catalogs, or add your first favorites manually.'
                    : !isAllBooksScope || activeFilterCount > 0
                      ? 'Reset filters or switch to All Books to include titles across all readers.'
                      : 'Clear your search or add a book to your catalog or wishlist.'}
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  {state.books.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setIsSearchOpen(true)}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Add or Scan Books
                    </button>
                  ) : (
                    (!isAllBooksScope || activeFilterCount > 0) && (
                      <button
                        type="button"
                        data-action="reset-library-filters"
                        onClick={resetAllFilters}
                        className="min-h-[40px] px-4 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
                      >
                        Show All Books
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Floating Bottom-Right + Scan Button */}
      <button
        type="button"
        data-action="library-floating-scan"
        onClick={handleOpenQuickScanner}
        aria-label="Scan barcode to add book"
        title="Scan book"
        className="md:hidden fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-4 z-30 w-13 h-13 rounded-full bg-primary hover:bg-primary-hover text-primary-fg shadow-xl active:scale-95 flex items-center justify-center border border-primary-fg/20 transition-transform cursor-pointer"
      >
        <Icon name="plus" className="w-6 h-6" strokeWidth={2.2} />
      </button>

      {/* AI Collection Search Slide-Up Sheet */}
      <AiCollectionSearchSheet
        isOpen={isAiSearchOpen}
        onClose={() => setIsAiSearchOpen(false)}
        householdName={state.settings?.householdName}
      />

      {/* Multi-Select Readers Slide-Up Sheet */}
      <ReaderFilterSheet
        isOpen={isReaderSheetOpen}
        onClose={() => setIsReaderSheetOpen(false)}
        ownerChoices={ownerChoices}
        effectiveOwners={effectiveOwners}
        onToggleOwner={toggleOwnerFilter}
        onSelectAll={selectAllReaders}
        filteredCount={filteredBooks.length}
      />

      {/* Multi-Select Book Type & Interactive Slide-Up Sheet */}
      <BookTypeFilterSheet
        isOpen={isBookTypeSheetOpen}
        onClose={() => setIsBookTypeSheetOpen(false)}
        selectedFormats={selectedFormats}
        onToggleFormat={toggleBookTypeFormat}
        selectedInteractive={selectedInteractive}
        onToggleInteractive={toggleBookTypeInteractive}
        onSelectAll={() => {
          setSelectedFormats([]);
          setSelectedInteractive([]);
        }}
        filteredCount={filteredBooks.length}
      />

      {/* Mobile Filter Drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        {...sharedFilterProps}
        filteredCount={filteredBooks.length}
        activeFilterCount={activeFilterCount}
        onResetAll={resetAllFilters}
      />

      {/* Direct Barcode Scanner launched from Library Floating + */}
      <NativeBarcodeScannerModal
        isOpen={isQuickScannerOpen}
        initialMode="barcode"
        prewarmedStreamPromise={prewarmedStreamPromise}
        onDetectedIsbn={(isbn13) => {
          void handleQuickIsbnDetected(isbn13);
        }}
        onDetectedTitle={(titleQuery) => {
          void handleQuickTitleDetected(titleQuery);
        }}
        onClose={() => {
          setIsQuickScannerOpen(false);
          setPrewarmedStreamPromise(null);
        }}
      />

      {/* Found Book Sheet for saving scanned books directly from Library */}
      <FoundBookSheet
        candidate={foundCandidate}
        isOpen={Boolean(foundCandidate)}
        onAddOwned={(cand, opts) => handleAddQuickCandidate(cand, 'owned', opts)}
        onAddWishlist={(cand, opts) => handleAddQuickCandidate(cand, 'wishlist', opts)}
        onAddInterested={(cand, opts) => handleAddQuickCandidate(cand, 'interested', opts)}
        onRescan={() => {
          setFoundCandidate(null);
          handleOpenQuickScanner();
        }}
        onEditManual={(cand) => {
          setFoundCandidate(null);
          openManualAddModal({
            title: cand.title,
            authors: cand.authors.join(', '),
            isbn: cand.isbn13 || cand.isbn10 || '',
          });
        }}
        onClose={() => setFoundCandidate(null)}
      />

      {/* Searchable Characters / Authors / Illustrators / Series Directory Modal */}
      <EntityHubDirectoryModal
        isOpen={Boolean(entityDirectoryKind)}
        hubKind={entityDirectoryKind}
        title={
          entityDirectoryKind === 'character'
            ? 'Featured Characters'
            : entityDirectoryKind === 'author'
              ? 'Authors'
              : entityDirectoryKind === 'illustrator'
                ? 'Illustrators'
                : 'Series'
        }
        items={
          entityDirectoryKind === 'character'
            ? builtEntityHubs.characters
            : entityDirectoryKind === 'author'
              ? builtEntityHubs.authors
              : entityDirectoryKind === 'illustrator'
                ? builtEntityHubs.illustrators
                : entityDirectoryKind === 'series'
                  ? builtEntityHubs.series
                  : []
        }
        filterByAge={Boolean(state.settings?.discoverySettings?.filterHomeHubsByAge && activeProfile)}
        onSelectEntity={(selected) => {
          setEntityDirectoryKind(null);
          handleSelectSiblingHub(selected);
        }}
        onClose={() => setEntityDirectoryKind(null)}
      />
    </div>
  );
};
