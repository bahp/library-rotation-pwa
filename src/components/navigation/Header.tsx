import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  useCatalogData,
  useGlobalSearch,
  useLibraryData,
  useNavigation,
  useUIActions,
  useUIModals,
} from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { BrandEmblem, resolveBrandWordmark } from '../common/BrandEmblem.js';
import { OwnerAvatar } from '../common/OwnerAvatar.js';
import { captureSearchIconOrigin } from './searchLaunchOrigin.js';
import { SearchResultsList } from '../search/SearchResultsList.js';
import { FoundBookSheet } from '../modals/FoundBookSheet.js';
import type { FoundBookIntakeOptions } from '../modals/FoundBookSheet.js';
import { NativeBarcodeScannerModal } from '../scan/NativeBarcodeScannerModal.js';
import { parseUnifiedCatalogQuery } from '../../features/catalog/query-parser.js';
import {
  createCatalogMatcher,
  filterPersonalLibraryMatches,
  matchOnlineCatalogEntry,
} from '../../features/catalog/library-match.js';
import { acquireCameraStream } from '../../features/scan/camera-access.js';
import { useGoogleBooksConfigStatus } from '../../hooks/useGoogleBooksConfigStatus.js';
import {
  resolveEffectiveBookSearchLanguages,
  resolveEffectiveThemeConfig,
} from '../../config/index.js';
import {
  formatProfileAgeLabel,
  normalizeIsbn,
} from '../../types/models.js';
import { resolveCanonicalBookKey } from '../../core/db/schema.js';
import {
  catalogBookRecordToCandidate,
  searchCatalogRecords,
} from '../../features/catalog/catalog-loader.js';
import type { Book, ThemeMode } from '../../types/models.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';

function bookToCandidatePreview(book: Book): BookCandidate {
  const { id: _id, addedAt: _addedAt, ...rest } = book;
  return {
    ...rest,
    candidateKey: `local:${book.id}`,
    tags: book.tags || [],
    sources: book.sources || [],
  };
}

export const Header: React.FC = () => {
  const { state, store, catalogService, pwaStatus, activeProfile, unreadNotificationCount, t } =
    useLibraryData();
  const { catalogBooks } = useCatalogData();
  const {
    currentRoute,
    navigate,
    navigateWithReturn,
    desktopSearchRestoreNonce,
    getSavedRouteScroll,
    sidebarCollapsed,
  } = useNavigation();
  const {
    setIsProfileSwitcherOpen,
    setIsProfileFormOpen,
    setEditingProfileId,
    setIsNotificationCenterOpen,
    setIsSearchOpen,
    setInspectedBookId,
    openManualAddModal,
  } = useUIActions();
  const { inspectedBookId } = useUIModals();
  const {
    globalSearchQuery,
    setGlobalSearchQuery,
    submitGlobalSearch,
  } = useGlobalSearch();

  const isOffline = !pwaStatus.isOnline;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchIconRef = useRef<HTMLSpanElement>(null);
  const desktopSearchWrapperRef = useRef<HTMLDivElement>(null);
  const desktopDropdownScrollRef = useRef<HTMLDivElement>(null);
  const savedDesktopDropdownScrollRef = useRef(0);
  const lastDesktopAutoSearchKeyRef = useRef('');
  const searchNonceRef = useRef(0);

  // Desktop live search & scanner states
  const [isDesktopDropdownOpen, setIsDesktopDropdownOpen] = useState(false);
  const [isMobileHeaderScrolled, setIsMobileHeaderScrolled] = useState(false);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [onlineCandidates, setOnlineCandidates] = useState<BookCandidate[]>([]);
  const [hasSearchedOnline, setHasSearchedOnline] = useState(false);
  const [lastOnlineProviderIds, setLastOnlineProviderIds] = useState<string[]>([]);
  const [hideOwnedOnline, setHideOwnedOnline] = useState(false);

  const [desktopScannerOpen, setDesktopScannerOpen] = useState(false);
  const [desktopPrewarmedStream, setDesktopPrewarmedStream] =
    useState<Promise<MediaStream> | null>(null);
  const [desktopFoundCandidate, setDesktopFoundCandidate] = useState<BookCandidate | null>(null);

  // Track window scroll for calm borderless minimal mobile header
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const effectiveY =
      currentRoute === 'home'
        ? Math.max(window.scrollY || 0, getSavedRouteScroll('home') || 0)
        : 0;
    setIsMobileHeaderScrolled(effectiveY > 8);
  }, [currentRoute, getSavedRouteScroll]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (
        target === document ||
        target === window ||
        target === document.documentElement ||
        target === document.body
      ) {
        setIsMobileHeaderScrolled(window.scrollY > 8);
      } else if (
        target instanceof HTMLElement &&
        target.hasAttribute('data-shell-scroll')
      ) {
        setIsMobileHeaderScrolled(target.scrollTop > 8);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  // Keyboard "/" shortcut focuses global search on desktop when not typing in another field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (searchInputRef.current && window.innerWidth >= 1024) {
        e.preventDefault();
        searchInputRef.current.focus();
        setIsDesktopDropdownOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close desktop search dropdown on outside click or Escape (unless a book/scanner overlay is open above it)
  useEffect(() => {
    if (!isDesktopDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (desktopScannerOpen || desktopFoundCandidate || inspectedBookId) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (desktopSearchWrapperRef.current?.contains(target)) return;
      setIsDesktopDropdownOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !desktopScannerOpen &&
        !desktopFoundCandidate &&
        !inspectedBookId
      ) {
        setIsDesktopDropdownOpen(false);
        searchInputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDesktopDropdownOpen, desktopScannerOpen, desktopFoundCandidate, inspectedBookId]);

  // Restore desktop search dropdown when returning from a quick link (e.g. Configure Google Books)
  const latestDesktopQueryRef = useRef(globalSearchQuery);
  latestDesktopQueryRef.current = globalSearchQuery;
  useEffect(() => {
    if (desktopSearchRestoreNonce === 0) return;
    if (!latestDesktopQueryRef.current.trim()) return;
    setIsDesktopDropdownOpen(true);
    const raf = window.requestAnimationFrame(() => {
      if (desktopDropdownScrollRef.current && savedDesktopDropdownScrollRef.current > 0) {
        desktopDropdownScrollRef.current.scrollTop = savedDesktopDropdownScrollRef.current;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [desktopSearchRestoreNonce]);

  const configuredProviders = useMemo(() => {
    const raw = state.settings?.enabledMetadataProviders;
    return Array.isArray(raw) && raw.length > 0 ? raw : ['google-books', 'open-library'];
  }, [state.settings?.enabledMetadataProviders]);

  const isOpenLibraryEnabled = configuredProviders.includes('open-library');
  const isGoogleBooksEnabled = configuredProviders.includes('google-books');
  const googleBooksConfigStatus = useGoogleBooksConfigStatus(isGoogleBooksEnabled && !isOffline);

  const findLocalBookByIsbn = useCallback(
    (rawIsbn: string): Book | null => {
      const parsed = normalizeIsbn(rawIsbn);
      const cleanRaw = String(rawIsbn || '')
        .replace(/[^0-9Xx]/g, '')
        .toUpperCase();
      const target13 = parsed.valid ? parsed.isbn13 : '';
      const target10 = parsed.valid ? parsed.isbn10 : '';

      for (const b of state.books) {
        const b13 = b.isbn13 ? String(b.isbn13).replace(/[^0-9]/g, '') : '';
        const b10 = b.isbn10 ? String(b.isbn10).replace(/[^0-9Xx]/g, '').toUpperCase() : '';
        if (target13 && b13 && b13 === target13) return b;
        if (target10 && b10 && b10 === target10) return b;
        if (cleanRaw && (b13 === cleanRaw || b10 === cleanRaw)) return b;
      }
      return null;
    },
    [state.books]
  );

  const runOnlineSearch = useCallback(
    async (
      rawQuery: string,
      options?: { openFirstIsbnMatch?: boolean; providerIds?: string[] }
    ) => {
      const parsed = parseUnifiedCatalogQuery(rawQuery, '');
      const nonce = ++searchNonceRef.current;

      if (parsed.mode === 'empty') {
        setOnlineCandidates([]);
        setOnlineError('');
        setHasSearchedOnline(false);
        setIsSearchingOnline(false);
        setLastOnlineProviderIds([]);
        return;
      }

      if (parsed.mode === 'invalid-isbn') {
        setOnlineCandidates([]);
        setHasSearchedOnline(true);
        setOnlineError(parsed.error);
        setIsSearchingOnline(false);
        setLastOnlineProviderIds([]);
        return;
      }

      const targetProviderIds =
        Array.isArray(options?.providerIds) && options.providerIds.length > 0
          ? options.providerIds
          : configuredProviders;

      setIsSearchingOnline(true);
      setOnlineError('');
      setHasSearchedOnline(true);
      setLastOnlineProviderIds(targetProviderIds);

      try {
        if (parsed.mode === 'isbn') {
          const localMatch = findLocalBookByIsbn(parsed.isbn13);
          const catalogHits = await store.lookupCanonicalCatalog(parsed.isbn13, { limit: 1 });
          if (searchNonceRef.current !== nonce) return;

          if (catalogHits.length > 0) {
            const catCand = catalogHits[0];
            if (options?.openFirstIsbnMatch) {
              setDesktopFoundCandidate(catCand);
            } else {
              setOnlineCandidates([catCand]);
            }
            return;
          }

          if (isOffline) {
            if (localMatch && options?.openFirstIsbnMatch) {
              setDesktopFoundCandidate(bookToCandidatePreview(localMatch));
            } else {
              setOnlineCandidates([]);
              setLastOnlineProviderIds([]);
              setOnlineError(
                'No internet connection — external providers (Google Books & Open Library) are unavailable.'
              );
            }
            return;
          }

          const res = await catalogService.lookupByIsbn(parsed.isbn13, {
            retainRaw: state.settings?.retainRawProviderPayloads,
            enabledProviderIds: targetProviderIds,
          });
          if (searchNonceRef.current !== nonce) return;

          if (res.candidate) {
            void store.saveQueriedBookSuggestions([res.candidate], {
              query: parsed.isbn13,
              shelfKey: 'header-isbn',
            });
            if (options?.openFirstIsbnMatch) {
              setDesktopFoundCandidate(res.candidate);
            } else {
              setOnlineCandidates([res.candidate]);
            }
          } else if (localMatch && options?.openFirstIsbnMatch) {
            setDesktopFoundCandidate(bookToCandidatePreview(localMatch));
          } else {
            setOnlineCandidates([]);
            setOnlineError(`No online catalog edition found for ISBN ${parsed.isbn13}.`);
          }
          return;
        }

        if (isOffline) {
          setOnlineCandidates([]);
          setLastOnlineProviderIds([]);
          setOnlineError(
            'No internet connection — external providers (Google Books & Open Library) are unavailable.'
          );
          return;
        }

        const res = await catalogService.searchBooks(
          { query: parsed.query },
          {
            retainRaw: state.settings?.retainRawProviderPayloads,
            enabledProviderIds: targetProviderIds,
            preferredLanguages: resolveEffectiveBookSearchLanguages(
              state.settings?.searchLanguages,
              state.settings?.language
            ),
            limit: 12,
          }
        );
        if (searchNonceRef.current !== nonce) return;

        setOnlineCandidates(res.candidates);
        if (res.candidates.length > 0) {
          void store.saveQueriedBookSuggestions(res.candidates, {
            query: parsed.query,
            shelfKey: 'header-search',
          });
        } else {
          setOnlineError('No matching books found online.');
        }
      } catch (err) {
        if (searchNonceRef.current !== nonce) return;
        setOnlineCandidates([]);
        setOnlineError(err instanceof Error ? err.message : String(err));
      } finally {
        if (searchNonceRef.current === nonce) {
          setIsSearchingOnline(false);
        }
      }
    },
    [
      catalogService,
      configuredProviders,
      findLocalBookByIsbn,
      isOffline,
      state.settings?.retainRawProviderPayloads,
      store,
    ]
  );

  // Debounced live online search while typing on desktop:
  // Text queries (>= 3 chars) query ONLY Open Library automatically to save Google Books quota.
  useEffect(() => {
    if (!isDesktopDropdownOpen) return;
    const trimmed = globalSearchQuery.trim();
    if (!trimmed || isOffline) {
      searchNonceRef.current += 1;
      lastDesktopAutoSearchKeyRef.current = '';
      if (!trimmed) savedDesktopDropdownScrollRef.current = 0;
      setOnlineCandidates([]);
      setOnlineError('');
      setHasSearchedOnline(false);
      setIsSearchingOnline(false);
      setLastOnlineProviderIds([]);
      return;
    }

    const parsed = parseUnifiedCatalogQuery(trimmed, '');
    if (parsed.mode === 'search' && (trimmed.length < 3 || !isOpenLibraryEnabled)) {
      lastDesktopAutoSearchKeyRef.current = '';
      setHasSearchedOnline(false);
      setOnlineCandidates([]);
      setOnlineError('');
      setLastOnlineProviderIds([]);
      return;
    }

    const liveProviderIds =
      parsed.mode === 'isbn' ? configuredProviders : ['open-library'];
    const searchKey = `${trimmed}|${liveProviderIds.join(',')}`;
    if (
      lastDesktopAutoSearchKeyRef.current === searchKey &&
      (hasSearchedOnline || onlineCandidates.length > 0 || Boolean(onlineError))
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastDesktopAutoSearchKeyRef.current = searchKey;
      void runOnlineSearch(trimmed, { providerIds: liveProviderIds });
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    globalSearchQuery,
    isDesktopDropdownOpen,
    isOffline,
    isOpenLibraryEnabled,
    configuredProviders,
    hasSearchedOnline,
    onlineCandidates.length,
    onlineError,
    runOnlineSearch,
  ]);

  const deferredGlobalSearchQuery = useDeferredValue(globalSearchQuery);

  // Live matches inside the user's personal library (excluding Discovery suggestions)
  const libraryMatches = useMemo(() => {
    return filterPersonalLibraryMatches(state.books, deferredGlobalSearchQuery, {
      activeProfileId: activeProfile?.id,
      limit: 5,
    });
  }, [deferredGlobalSearchQuery, state.books, activeProfile?.id]);

  // Instant matches inside the bundled Bunko Catalog (`public/data/catalog.json`)
  const catalogMatchEntries = useMemo(() => {
    const trimmed = deferredGlobalSearchQuery.trim();
    if (!trimmed || catalogBooks.length === 0) return [];
    const libKeys = new Set(
      libraryMatches
        .flatMap((b) => [b.isbn13, b.isbn10, resolveCanonicalBookKey(b)])
        .filter((v): v is string => Boolean(v))
    );
    const libTitles = new Set(
      libraryMatches
        .map((b) => String(b.title || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter(Boolean)
    );
    return searchCatalogRecords(catalogBooks, trimmed, { limit: 6 })
      .filter((rec) => {
        const key = resolveCanonicalBookKey(rec);
        const normT = rec.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (
          (key && libKeys.has(key)) ||
          (rec.isbn_13 && libKeys.has(rec.isbn_13)) ||
          (rec.isbn_10 && libKeys.has(rec.isbn_10)) ||
          (normT && libTitles.has(normT))
        ) {
          return false;
        }
        return true;
      })
      .map((rec) =>
        matchOnlineCatalogEntry(catalogBookRecordToCandidate(rec), state.books, activeProfile?.id)
      )
      .filter((entry) => !hideOwnedOnline || !entry.isInPersonalLibrary);
  }, [catalogBooks, deferredGlobalSearchQuery, libraryMatches, state.books, activeProfile?.id, hideOwnedOnline]);

  const catalogMatcher = useMemo(() => createCatalogMatcher(catalogBooks), [catalogBooks]);

  const onlineMatchEntries = useMemo(() => {
    return onlineCandidates
      .filter((cand) => !catalogMatcher.hasMatch(cand))
      .map((candidate) => matchOnlineCatalogEntry(candidate, state.books, activeProfile?.id));
  }, [onlineCandidates, catalogMatcher, state.books, activeProfile?.id]);

  const visibleOnlineEntries = useMemo(() => {
    if (!hideOwnedOnline) return onlineMatchEntries;
    return onlineMatchEntries.filter((entry) => !entry.isInPersonalLibrary);
  }, [onlineMatchEntries, hideOwnedOnline]);

  const hiddenOwnedCount = onlineMatchEntries.length - visibleOnlineEntries.length;

  const handleOpenDesktopScanner = () => {
    setIsDesktopDropdownOpen(false);
    setDesktopPrewarmedStream(acquireCameraStream('environment'));
    setDesktopScannerOpen(true);
  };

  const handleDesktopIsbnDetected = async (isbn13: string) => {
    setDesktopScannerOpen(false);
    setDesktopPrewarmedStream(null);
    setGlobalSearchQuery(isbn13);
    setIsDesktopDropdownOpen(true);

    const localMatch = findLocalBookByIsbn(isbn13);
    try {
      setIsSearchingOnline(true);
      const catalogHits = await store.lookupCanonicalCatalog(isbn13, { limit: 1 });
      if (catalogHits.length > 0) {
        const catCand = catalogHits[0];
        setDesktopFoundCandidate(catCand);
        setOnlineCandidates([catCand]);
        setHasSearchedOnline(true);
        return;
      }
      if (isOffline) {
        if (localMatch) {
          setDesktopFoundCandidate(bookToCandidatePreview(localMatch));
          return;
        }
        setOnlineError(
          `No internet connection — ISBN ${isbn13} was not found in your offline catalog and external providers are unavailable.`
        );
        setHasSearchedOnline(true);
        return;
      }
      const res = await catalogService.lookupByIsbn(isbn13, {
        retainRaw: state.settings?.retainRawProviderPayloads,
        enabledProviderIds: configuredProviders,
      });
      if (res.candidate) {
        void store.saveQueriedBookSuggestions([res.candidate], {
          query: isbn13,
          shelfKey: 'header-scan-isbn',
        });
        setDesktopFoundCandidate(res.candidate);
        setOnlineCandidates([res.candidate]);
        setHasSearchedOnline(true);
        return;
      }
      if (localMatch) {
        setDesktopFoundCandidate(bookToCandidatePreview(localMatch));
        return;
      }
      setOnlineError(`No online catalog edition found for ISBN ${isbn13}.`);
      setHasSearchedOnline(true);
    } catch (err) {
      if (localMatch) {
        setDesktopFoundCandidate(bookToCandidatePreview(localMatch));
      } else {
        setOnlineError(err instanceof Error ? err.message : String(err));
        setHasSearchedOnline(true);
      }
    } finally {
      setIsSearchingOnline(false);
    }
  };

  const handleDesktopTitleDetected = (titleQuery: string) => {
    setDesktopScannerOpen(false);
    setDesktopPrewarmedStream(null);
    setGlobalSearchQuery(titleQuery);
    setIsDesktopDropdownOpen(true);
    void runOnlineSearch(titleQuery, { providerIds: configuredProviders });
  };

  const handleDesktopAddCandidate = async (
    candidate: BookCandidate,
    status: 'owned' | 'wishlist' | 'interested',
    opts?: FoundBookIntakeOptions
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
      setDesktopFoundCandidate(null);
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

  const ageLabel = activeProfile ? formatProfileAgeLabel(activeProfile) : '';

  const navItems = [
    { id: 'home', label: t('nav.shelf') },
    { id: 'library', label: t('nav.library') },
    { id: 'librarian', label: t('nav.librarian') },
    { id: 'rotations', label: t('nav.rotations') },
    { id: 'play', label: t('nav.play') },
  ];

  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveTheme = resolveEffectiveThemeConfig(
    state.settings?.theme,
    state.settings?.themePreset,
    prefersDark
  );
  const isCurrentlyDark = effectiveTheme.mode === 'dark';
  const nextTheme: ThemeMode = isCurrentlyDark ? 'light' : 'dark';

  const handleToggleTheme = async () => {
    await store.updateSettings({ theme: nextTheme });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = globalSearchQuery.trim();
    if (!trimmed) {
      if (currentRoute === 'library') {
        submitGlobalSearch('');
      }
      return;
    }
    setIsDesktopDropdownOpen(true);
    void runOnlineSearch(trimmed, { providerIds: configuredProviders });
  };

  const handleSearchChange = (val: string) => {
    setGlobalSearchQuery(val);
    if (val.trim()) {
      setIsDesktopDropdownOpen(true);
    }
  };

  const translucentTopBar =
    state.settings?.translucentTopBar ?? (state.settings?.nativeAppStyle !== false);
  const topNavStyle = state.settings?.topNavStyle === 'classic' ? 'classic' : 'minimal';
  const isMinimalTopBar = topNavStyle === 'minimal';
  const wordmark = resolveBrandWordmark(effectiveTheme.id);
  const subtitle = state.settings?.householdName?.trim() || 'READ · EXPLORE · GROW';
  const trimmedDesktopQuery = globalSearchQuery.trim();
  const showDesktopPopover = isDesktopDropdownOpen && trimmedDesktopQuery.length > 0;

  const isHomeRoute = currentRoute === 'home';
  const isLibraryRoute = currentRoute === 'library';
  const useTranslucentHere = translucentTopBar && !isLibraryRoute;
  const minimalPageTitle = (() => {
    switch (currentRoute) {
      case 'library':
        return t('nav.library');
      case 'rotations':
        return t('nav.rotations');
      case 'presets':
        return t('nav.presets');
      case 'play':
        return t('nav.play');
      case 'profiles':
        return t('profiles.heading');
      case 'scan':
        return t('nav.addBookDesktop');
      case 'librarian':
        return t('nav.librarian');
      case 'settings':
        return t('settings.heading');
      default:
        return '';
    }
  })();

  const handleClearSearch = (focusRef?: React.RefObject<HTMLInputElement | null>) => {
    setGlobalSearchQuery('');
    setOnlineCandidates([]);
    setOnlineError('');
    setHasSearchedOnline(false);
    if (currentRoute === 'library') {
      navigate('library');
    }
    focusRef?.current?.focus();
  };

  const headerSurfaceClasses = isMinimalTopBar
    ? `${
        useTranslucentHere
          ? isMobileHeaderScrolled
            ? 'lr-top-bar-glass-mobile border-b border-transparent'
            : 'bg-transparent border-b border-transparent'
          : isLibraryRoute
            ? 'bg-canvas border-b border-transparent'
            : isMobileHeaderScrolled
              ? 'bg-canvas border-b border-transparent'
              : 'bg-transparent border-b border-transparent'
      } ${
        useTranslucentHere
          ? 'lr-top-bar-translucent-desktop lg:border-b lg:border-edge/70 lg:shadow-2xs'
          : 'lg:bg-surface lg:border-b lg:border-edge-subtle lg:shadow-2xs'
      }`
    : useTranslucentHere
      ? 'lr-top-bar-translucent border-b border-edge/70 shadow-2xs'
      : 'bg-surface border-b border-edge-subtle';

  const renderSearchResultsContent = (
    keyPrefix: string,
    closeDropdown: () => void
  ) => (
    <SearchResultsList
      variant="dropdown"
      query={trimmedDesktopQuery}
      keyPrefix={keyPrefix}
      coverAspectRatio={state.settings?.coverAspectRatio || 'portrait'}
      libraryMatches={libraryMatches}
      catalogMatchEntries={catalogMatchEntries}
      onlineCandidates={onlineCandidates}
      onlineMatchEntries={onlineMatchEntries}
      visibleOnlineEntries={visibleOnlineEntries}
      hideOwnedOnline={hideOwnedOnline}
      hiddenOwnedCount={hiddenOwnedCount}
      isOffline={isOffline}
      isSearchingOnline={isSearchingOnline}
      hasSearchedOnline={hasSearchedOnline}
      onlineError={onlineError}
      isGoogleBooksEnabled={isGoogleBooksEnabled}
      isOpenLibraryEnabled={isOpenLibraryEnabled}
      googleBooksConfigStatus={googleBooksConfigStatus}
      lastOnlineProviderIds={lastOnlineProviderIds}
      scrollContainerRef={desktopDropdownScrollRef}
      onScroll={(scrollTop) => {
        savedDesktopDropdownScrollRef.current = scrollTop;
      }}
      containerClassName="overflow-y-auto overscroll-contain p-4 space-y-5 text-left"
      onFilterInLibrary={() => {
        closeDropdown();
        submitGlobalSearch(trimmedDesktopQuery);
      }}
      onInspectLibraryBook={(bookId) => {
        setInspectedBookId(bookId);
      }}
      onSelectCandidateEntry={(entry) => {
        if (entry.isInPersonalLibrary && entry.matchedBook) {
          setInspectedBookId(entry.matchedBook.id);
        } else {
          setDesktopFoundCandidate(entry.candidate);
        }
      }}
      onToggleHideOwnedOnline={() => setHideOwnedOnline((v) => !v)}
      onShowAllOnline={() => setHideOwnedOnline(false)}
      onConfigureGoogleBooks={() => {
        savedDesktopDropdownScrollRef.current =
          desktopDropdownScrollRef.current?.scrollTop || 0;
        closeDropdown();
        navigateWithReturn('settings', { section: 'catalog' }, {
          reopenDesktopDropdown: true,
          label: 'Search',
        });
      }}
      onTriggerOnlineSearch={() => {
        void runOnlineSearch(trimmedDesktopQuery, {
          providerIds: configuredProviders,
        });
      }}
      onManualEntry={() => {
        closeDropdown();
        openManualAddModal({ title: trimmedDesktopQuery });
      }}
    />
  );

  return (
    <>
      <header
        data-top-header="true"
        data-top-nav-style={topNavStyle}
        data-translucent-top={useTranslucentHere ? 'true' : 'false'}
        className={`${
          currentRoute === 'librarian' || currentRoute === 'settings' ? 'hidden lg:block ' : ''
        }fixed top-0 left-0 right-0 isolate ${
          sidebarCollapsed ? 'lg:left-[76px]' : 'lg:left-64'
        } z-30 ${headerSurfaceClasses} pt-safe transition-[left,background-color,border-color,box-shadow] duration-200 ease-out`}
      >
        <div className="relative z-10 px-safe">
          <div
            className={`w-full px-4 sm:px-6 lg:px-8 ${
              isMinimalTopBar ? 'h-14 lg:h-16' : 'h-14 sm:h-16'
            } flex items-center justify-between gap-2.5 sm:gap-4`}
          >
          {/* Zone 1 (Mobile/Tablet): Minimal (emblem + page title, branding on Home) or Classic */}
          <a
            href="#/home"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              if (isHomeRoute) {
                if (typeof window !== 'undefined') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
                return;
              }
              navigate('home', undefined, { preserveScroll: true });
            }}
            className={`flex lg:hidden items-center ${
              isMinimalTopBar ? 'gap-2' : 'gap-2.5'
            } text-ink focus-visible:outline-2 focus-visible:outline-primary rounded-xl whitespace-nowrap shrink-0 min-w-0`}
          >
            {isMinimalTopBar ? (
              <>
                <BrandEmblem
                  presetId={effectiveTheme.id}
                  size="sm"
                  className="!w-7 !h-7 !rounded-lg shadow-none"
                />
                {isHomeRoute ? (
                  <span className="flex flex-col min-w-0">
                    <span
                      style={{
                        textTransform: 'var(--brand-wordmark-transform)' as React.CSSProperties['textTransform'],
                        letterSpacing: 'var(--brand-wordmark-tracking)',
                        color: 'var(--brand-wordmark-color)',
                        fontWeight: 'var(--brand-wordmark-weight)',
                      }}
                      className="font-display text-[20px] leading-none whitespace-nowrap"
                    >
                      {wordmark}
                    </span>
                    <span className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-ink-secondary/85 leading-tight truncate max-w-[160px] mt-0.5">
                      {subtitle}
                    </span>
                  </span>
                ) : (
                  <span className="font-sans text-[15px] font-semibold text-ink tracking-tight truncate max-w-[180px]">
                    {minimalPageTitle}
                  </span>
                )}
              </>
            ) : (
              <>
                <BrandEmblem presetId={effectiveTheme.id} size="md" />
                <span className="flex flex-col min-w-0">
                  <span
                    style={{
                      textTransform: 'var(--brand-wordmark-transform)' as React.CSSProperties['textTransform'],
                      letterSpacing: 'var(--brand-wordmark-tracking)',
                      color: 'var(--brand-wordmark-color)',
                      fontWeight: 'var(--brand-wordmark-weight)',
                    }}
                    className="font-display text-[22px] sm:text-[24px] leading-none whitespace-nowrap"
                  >
                    {wordmark}
                  </span>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-secondary leading-tight truncate max-w-[170px] mt-0.5">
                    {subtitle}
                  </span>
                </span>
              </>
            )}
          </a>

          {/* Zone 1 (Desktop lg+): Global Live Search Bar + QR Scanner + Manual Add */}
          <div
            ref={desktopSearchWrapperRef}
            className="hidden lg:flex items-center gap-1.5 flex-1 max-w-xl xl:max-w-2xl relative"
          >
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              aria-label="Global library and catalog search"
              className="flex items-center flex-1 relative"
            >
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-muted">
                <Icon name="search" className="w-4 h-4" />
              </span>
              <input
                ref={searchInputRef}
                type="search"
                value={globalSearchQuery}
                onFocus={() => setIsDesktopDropdownOpen(true)}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search library or Open Library by title, author, ISBN…"
                aria-label="Search library or Open Library by title, author, or ISBN"
                className="w-full h-10 pl-10 pr-10 rounded-lg bg-surface-subtle border border-edge text-[13px] text-ink placeholder:text-ink-muted focus:bg-surface focus:outline-none focus:border-primary transition-all"
              />
              {globalSearchQuery ? (
                <button
                  type="button"
                  onClick={() => handleClearSearch(searchInputRef)}
                  aria-label="Clear search"
                  className="absolute right-2.5 p-1 rounded text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Icon name="close" className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd
                  aria-hidden="true"
                  className="hidden xl:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono font-medium text-ink-muted bg-surface border border-edge rounded absolute right-2.5"
                >
                  /
                </kbd>
              )}
            </form>

            {/* Scan Barcode / QR Code Icon Button */}
            <button
              type="button"
              data-action="desktop-scan-qrcode"
              onClick={handleOpenDesktopScanner}
              aria-label="Scan barcode or QR code"
              title="Scan barcode or QR code"
              className="h-10 w-10 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary hover:text-primary flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Icon name="qrcode" className="w-4 h-4" />
            </button>

            {/* Manual Book Entry (Pencil) Icon Button */}
            <button
              type="button"
              data-action="desktop-manual-add-book"
              onClick={() => {
                setIsDesktopDropdownOpen(false);
                openManualAddModal(trimmedDesktopQuery ? { title: trimmedDesktopQuery } : undefined);
              }}
              aria-label="Add book details manually"
              title="Add book details manually"
              className="h-10 w-10 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary hover:text-primary flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Icon name="edit" className="w-4 h-4" />
            </button>

            {/* Live Desktop Dropdown (Library + Open Library) */}
            {showDesktopPopover && (
              <div
                data-desktop-search-dropdown="true"
                className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 rounded-2xl bg-surface/95 backdrop-blur-xl border border-edge shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
              >
                {renderSearchResultsContent('desktop', () => setIsDesktopDropdownOpen(false))}
              </div>
            )}
          </div>

          {/* Zone 2 (Tablet md only): Compact Primary Nav Links */}
          <nav
            aria-label="Tablet primary"
            className="hidden md:flex lg:hidden items-center gap-4"
          >
            {navItems.map((item) => {
              const isActive =
                item.id === currentRoute ||
                (item.id === 'rotations' && currentRoute === 'presets');

              return (
                <a
                  key={item.id}
                  href={`#/${item.id}`}
                  className={`py-1.5 text-sm transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-primary font-semibold underline underline-offset-8 decoration-2 decoration-primary'
                      : 'font-medium text-ink-secondary hover:text-ink'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Mobile (Search, Notifications, Avatar) & Desktop Utilities */}
          <div className={`flex items-center ${isMinimalTopBar ? 'gap-1.5' : 'gap-0.5 sm:gap-1.5'} shrink-0`}>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={`Theme: ${effectiveTheme.label}. Switch to ${nextTheme} mode`}
              title={`Switch to ${nextTheme} mode (currently ${effectiveTheme.label})`}
              className="hidden lg:flex min-h-[38px] min-w-[38px] rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-ink-secondary hover:text-ink items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Icon name={isCurrentlyDark ? 'moon' : 'sun'} className="w-4 h-4" />
            </button>

            {/* Mobile & Tablet Search Trigger -> Opens SearchModal (slides down with flying magnifying glass in Minimal mode) */}
            <button
              type="button"
              data-action="open-search-window"
              onClick={() => {
                if (isMinimalTopBar) {
                  captureSearchIconOrigin(mobileSearchIconRef.current, true);
                }
                setIsSearchOpen(true);
              }}
              aria-label="Search and add books"
              title="Search and add books"
              className={
                isMinimalTopBar
                  ? 'lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0'
                  : 'lg:hidden min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated active:scale-95 flex items-center justify-center transition-all cursor-pointer shrink-0'
              }
            >
              <span
                ref={mobileSearchIconRef}
                className={`inline-flex items-center justify-center ${
                  isMinimalTopBar ? 'w-[18px] h-[18px]' : 'w-5 h-5'
                }`}
              >
                <Icon
                  name="search"
                  className={isMinimalTopBar ? 'w-[18px] h-[18px]' : 'w-5 h-5'}
                  strokeWidth={1.9}
                />
              </span>
            </button>

            {/* Mobile & Tablet Notifications Trigger */}
            <button
              type="button"
              data-action="open-notifications"
              onClick={() => setIsNotificationCenterOpen(true)}
              aria-label={
                unreadNotificationCount > 0
                  ? `Notifications (${unreadNotificationCount} unread)`
                  : 'Notifications'
              }
              className={
                isMinimalTopBar
                  ? 'lg:hidden relative w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0'
                  : 'lg:hidden relative min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated active:scale-95 flex items-center justify-center transition-all cursor-pointer shrink-0'
              }
            >
              <Icon
                name="bell"
                className={isMinimalTopBar ? 'w-[18px] h-[18px]' : 'w-5 h-5'}
                strokeWidth={1.9}
              />
              {unreadNotificationCount > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute ${
                    isMinimalTopBar ? 'top-1 right-1' : 'top-2 right-2'
                  } min-w-[16px] h-4 px-1 rounded-full bg-accent text-accent-fg text-[9px] font-bold font-mono-tabular flex items-center justify-center ring-2 ring-surface`}
                >
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>

            {/* Mobile & Tablet User Avatar */}
            {activeProfile ? (
              <button
                type="button"
                data-action="open-profile-switcher"
                onClick={() => setIsProfileSwitcherOpen(true)}
                aria-label={`Reader profile and settings, current reader is ${activeProfile.name}`}
                className={
                  isMinimalTopBar
                    ? 'lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0'
                    : 'lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full active:scale-95 transition-transform cursor-pointer shrink-0'
                }
              >
                <OwnerAvatar
                  profile={activeProfile}
                  fallbackInitial="R"
                  size={isMinimalTopBar ? 'lg' : 'md'}
                  singleInitial
                  className={`${
                    isMinimalTopBar ? '' : 'w-[26px] h-[26px]'
                  } text-[11px] font-semibold ring-1 ring-inset ring-ink/10`}
                />
              </button>
            ) : (
              <button
                type="button"
                data-action="open-profile-switcher"
                onClick={() => setIsProfileSwitcherOpen(true)}
                aria-label="Reader profiles and settings"
                className={
                  isMinimalTopBar
                    ? 'lg:hidden w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0'
                    : 'lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full active:scale-95 transition-transform cursor-pointer shrink-0'
                }
              >
                <span className="w-7 h-7 rounded-full bg-surface-elevated text-ink-secondary ring-1 ring-inset ring-ink/10 flex items-center justify-center">
                  <Icon name="profiles" className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {/* Desktop Profile Switcher */}
            {activeProfile ? (
              <button
                type="button"
                onClick={() => setIsProfileSwitcherOpen(true)}
                aria-label={`Switch reader profile, current reader is ${activeProfile.name}`}
                className="hidden lg:flex min-h-[38px] max-w-[230px] items-center gap-2 pl-1.5 pr-2.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated active:scale-[0.98] border border-edge transition-all cursor-pointer shrink-0 overflow-hidden"
              >
                <OwnerAvatar
                  profile={activeProfile}
                  fallbackInitial="R"
                  size="md"
                  singleInitial
                  className="text-xs"
                />
                <span className="flex items-baseline gap-1 min-w-0 text-left">
                  <span className="text-xs font-semibold text-ink leading-tight truncate max-w-[100px]">
                    {activeProfile.name}
                  </span>
                  {ageLabel && (
                    <span className="hidden xl:inline text-[10px] font-medium text-ink-muted leading-tight shrink-0 whitespace-nowrap">
                      {ageLabel}
                    </span>
                  )}
                </span>
                <Icon name="chevronDown" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingProfileId(null);
                  setIsProfileFormOpen(true);
                }}
                className="hidden lg:flex min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated active:scale-[0.98] border border-edge text-xs font-semibold text-ink items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Icon name="plus" className="w-3.5 h-3.5" />
                <span>{t('profiles.newReader')}</span>
              </button>
            )}
          </div>
        </div>
        </div>
      </header>

      {/* Desktop Barcode / QR Scanner launched from Header QR icon */}
      <NativeBarcodeScannerModal
        isOpen={desktopScannerOpen}
        initialMode="barcode"
        prewarmedStreamPromise={desktopPrewarmedStream}
        onDetectedIsbn={(isbn13) => {
          void handleDesktopIsbnDetected(isbn13);
        }}
        onDetectedTitle={handleDesktopTitleDetected}
        onClose={() => {
          setDesktopScannerOpen(false);
          setDesktopPrewarmedStream(null);
        }}
      />

      {/* Found Book Sheet for Desktop Live Search & Barcode Scanner */}
      <FoundBookSheet
        candidate={desktopFoundCandidate}
        isOpen={Boolean(desktopFoundCandidate)}
        onAddOwned={(cand, opts) => handleDesktopAddCandidate(cand, 'owned', opts)}
        onAddWishlist={(cand, opts) => handleDesktopAddCandidate(cand, 'wishlist', opts)}
        onAddInterested={(cand, opts) => handleDesktopAddCandidate(cand, 'interested', opts)}
        onRescan={() => {
          setDesktopFoundCandidate(null);
          handleOpenDesktopScanner();
        }}
        onEditManual={(cand) => {
          setDesktopFoundCandidate(null);
          openManualAddModal({
            title: cand.title,
            authors: cand.authors.join(', '),
            isbn: cand.isbn13 || cand.isbn10 || '',
          });
        }}
        onClose={() => setDesktopFoundCandidate(null)}
      />
    </>
  );
};
