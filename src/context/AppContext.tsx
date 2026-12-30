import React, { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { createAppStore } from '../core/store.js';
import { createStorageAdapter, hasQaUserSnapshot } from '../core/storage.js';
import { createRouter } from '../core/router.js';
import { createPwaManager } from '../features/pwa/pwa-manager.js';
import { createCatalogService } from '../features/catalog/catalog-service.js';
import { createScannerController } from '../features/scan/scanner-controller.js';
import { CoverBadgeSettingsProvider } from './CoverBadgeContext.js';
import { findMatchingLibraryBook } from '../features/catalog/library-match.js';
import { t } from '../config/i18n.js';
import type { BookCandidate } from '../features/catalog/normalizer.js';
import { isBookLovedForProfile } from '../types/models.js';
import type {
  AppState,
  Book,
  BookCondition,
  CatalogBookRecord,
  ChildProfile,
  ClientConfig,
  DynamicCoverTintMode,
  RotationShelf,
  RouteId,
} from '../types/models.js';

export interface OpenBookCandidateOptions {
  condition?: BookCondition;
  owners?: string[];
  loved?: boolean;
  dominantColor?: string;
  dominantColorSwatches?: string[];
  dominantColorMode?: DynamicCoverTintMode;
  onBeforeOpen?: () => void;
}

/**
 * Returns true when two book arrays differ only in `lastReadAt` timestamps
 * (i.e. a read/unread toggle that does not affect catalog identity, ownership,
 * tags, ratings, loved status, or wishlist status).
 */
export function didOnlyReadMetadataChange(prev: Book[], next: Book[]): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  let sawDiff = false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (a === b) continue;
    sawDiff = true;
    if (a.id !== b.id) return false;
    const keysA = Object.keys(a) as Array<keyof Book>;
    const keysB = Object.keys(b) as Array<keyof Book>;
    if (Math.abs(keysA.length - keysB.length) > 1) return false;
    for (const k of keysA) {
      if (k === 'lastReadAt') continue;
      if (a[k] !== b[k]) return false;
    }
    for (const k of keysB) {
      if (k === 'lastReadAt') continue;
      if (a[k] !== b[k]) return false;
    }
  }
  return true;
}

/**
 * Returns true when two rotation arrays differ only in per-rotation reading
 * progress arrays (`completedBookIds`, `pickedBookIds`, `pickedAutoReadBookIds`,
 * `pickedCycleOnlyReadBookIds`, `updatedAt`).
 */
export function didOnlyRotationReadStateChange(
  prev: RotationShelf[],
  next: RotationShelf[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  const ignoredKeys = new Set([
    'completedBookIds',
    'pickedBookIds',
    'pickedAutoReadBookIds',
    'pickedCycleOnlyReadBookIds',
    'updatedAt',
  ]);
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (a === b) continue;
    if (a.id !== b.id) return false;
    const recordA = a as unknown as Record<string, unknown>;
    const recordB = b as unknown as Record<string, unknown>;
    const keysA = Object.keys(recordA);
    const keysB = Object.keys(recordB);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (ignoredKeys.has(k)) continue;
      if (recordA[k] !== recordB[k]) return false;
    }
  }
  return true;
}

/**
 * Returns true when two profile objects differ only in reading history lists
 * (`readHistoryBookIds`, `currentlyReadingBookIds`).
 */
export function didOnlyProfileReadListsChange(
  prev: ChildProfile | null,
  next: ChildProfile | null
): boolean {
  if (prev === next) return true;
  if (!prev || !next || prev.id !== next.id) return false;
  const recordA = prev as unknown as Record<string, unknown>;
  const recordB = next as unknown as Record<string, unknown>;
  const keysA = Object.keys(recordA);
  const keysB = Object.keys(recordB);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (k === 'readHistoryBookIds' || k === 'currentlyReadingBookIds') continue;
    if (recordA[k] !== recordB[k]) return false;
  }
  return true;
}

export interface ManualAddPrefill {
  title?: string;
  authors?: string;
  isbn?: string;
}

// Singleton instances — browser boots into clean onboarding on brand-new visits
export const storageAdapter = createStorageAdapter();
export const store = createAppStore(storageAdapter);
export const router = createRouter();
export const pwaManager = createPwaManager();
export const catalogService = createCatalogService();

export interface NavigationReturnTarget {
  route: RouteId;
  query?: Record<string, string>;
  reopenSearch?: boolean;
  reopenDesktopDropdown?: boolean;
  label?: string;
}

export interface LibraryDataContextType {
  state: AppState;
  store: ReturnType<typeof createAppStore>;
  pwaStatus: ReturnType<typeof pwaManager.getStatus>;
  scanner: ReturnType<typeof createScannerController>;
  catalogService: ReturnType<typeof createCatalogService>;
  activeProfile: ChildProfile | null;
  activeRotation: RotationShelf | null;
  needsOnboarding: boolean;
  isOnboardingPreview: boolean;
  hasQaSnapshot: boolean;
  unreadNotificationCount: number;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export interface CatalogContextType {
  catalogBooks: CatalogBookRecord[];
  clientConfig: ClientConfig;
}

export interface NavigationContextType {
  currentRoute: RouteId;
  routeParams: URLSearchParams;
  routeNavigationType: 'forward' | 'replace' | 'pop';
  navigate: (
    route: RouteId,
    query?: Record<string, string>,
    options?: { replace?: boolean; preserveScroll?: boolean }
  ) => void;
  navigateWithReturn: (
    route: RouteId,
    query?: Record<string, string>,
    options?: { reopenSearch?: boolean; reopenDesktopDropdown?: boolean; label?: string }
  ) => void;
  returnToCallerOrNavigate: (fallbackRoute?: RouteId, fallbackQuery?: Record<string, string>) => void;
  activeReturnTarget: NavigationReturnTarget | null;
  desktopSearchRestoreNonce: number;
  goBackOrNavigate: (fallbackRoute?: RouteId, fallbackQuery?: Record<string, string>) => void;
  getSavedRouteScroll: (route: RouteId) => number;
  homeVisibleShelfCountRef: React.MutableRefObject<number>;
  homeCarouselScrollRef: React.MutableRefObject<Record<string, number>>;
  homeScrollAnchorRef: React.MutableRefObject<{ shelfKey: string; offsetTop: number } | null>;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSidebarCollapsed: () => void;
}

export interface UIActionsContextType {
  setInspectedBookId: (id: string | null) => void;
  openBookCandidate: (
    candidate: BookCandidate,
    options?: OpenBookCandidateOptions
  ) => Promise<void>;
  replaceInspectedBookId: (id: string) => void;
  popInspectedBook: () => void;
  popInspectedBookTo: (targetIndex: number) => void;
  closeInspectedBook: () => void;
  setIsProfileSwitcherOpen: (open: boolean) => void;
  setIsProfileFormOpen: (open: boolean) => void;
  setEditingProfileId: (id: string | null) => void;
  setIsWelcomeModalOpen: (open: boolean) => void;
  setIsFilterDrawerOpen: (open: boolean) => void;
  setIsNotificationCenterOpen: (open: boolean) => void;
  setIsSearchOpen: (open: boolean) => void;
  openManualAddModal: (prefill?: ManualAddPrefill) => void;
  closeManualAddModal: () => void;
  setIsTasteCalibrationOpen: (open: boolean) => void;
  openTasteCalibration: (profileId?: string | null) => void;
  setAiTagModal: React.Dispatch<React.SetStateAction<{ isOpen: boolean; bookId: string | null }>>;
  setAiCuratorModal: React.Dispatch<React.SetStateAction<{ isOpen: boolean }>>;
  setAiRecsModal: React.Dispatch<React.SetStateAction<{ isOpen: boolean }>>;
  setRotationEditor: React.Dispatch<
    React.SetStateAction<{
      modalMode: 'replace' | 'add' | null;
      rotationId: string | null;
      targetBookId: string | null;
    }>
  >;
}

export interface UIModalsContextType {
  inspectedBookStack: string[];
  inspectedBookId: string | null;
  previousInspectedBookId: string | null;
  isProfileSwitcherOpen: boolean;
  isProfileFormOpen: boolean;
  editingProfileId: string | null;
  isWelcomeModalOpen: boolean;
  isFilterDrawerOpen: boolean;
  isNotificationCenterOpen: boolean;
  isSearchOpen: boolean;
  manualAddModal: { isOpen: boolean; prefill?: ManualAddPrefill };
  isTasteCalibrationOpen: boolean;
  tasteCalibrationProfileId: string | null;
  aiTagModal: { isOpen: boolean; bookId: string | null };
  aiCuratorModal: { isOpen: boolean };
  aiRecsModal: { isOpen: boolean };
  rotationEditor: {
    modalMode: 'replace' | 'add' | null;
    rotationId: string | null;
    targetBookId: string | null;
  };
}

export type AppContextType = LibraryDataContextType &
  CatalogContextType &
  NavigationContextType &
  UIActionsContextType &
  UIModalsContextType;

export interface GlobalSearchContextType {
  globalSearchQuery: string;
  setGlobalSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  submitGlobalSearch: (query: string) => void;
}

const SearchQueryContext = createContext<GlobalSearchContextType | null>(null);

const SearchQueryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [globalSearchQuery, setGlobalSearchQuery] = useState(() => {
    return router.getCurrent().params.get('q') || '';
  });

  useEffect(() => {
    return router.subscribe((current) => {
      const qParam = current.params.get('q');
      if (qParam !== null) {
        setGlobalSearchQuery(qParam);
      }
    });
  }, []);

  const submitGlobalSearch = useCallback((rawQuery: string) => {
    const trimmed = rawQuery.trim();
    setGlobalSearchQuery(rawQuery);
    if (trimmed) {
      router.navigate('library', { q: trimmed });
    } else {
      router.navigate('library');
    }
  }, []);

  const value = useMemo<GlobalSearchContextType>(
    () => ({
      globalSearchQuery,
      setGlobalSearchQuery,
      submitGlobalSearch,
    }),
    [globalSearchQuery, submitGlobalSearch]
  );

  return <SearchQueryContext.Provider value={value}>{children}</SearchQueryContext.Provider>;
};

export const useGlobalSearch = (): GlobalSearchContextType => {
  const context = useContext(SearchQueryContext);
  if (!context) {
    throw new Error('useGlobalSearch must be used within an AppProvider');
  }
  return context;
};

const LibraryDataContext = createContext<LibraryDataContextType | null>(null);
const CatalogContext = createContext<CatalogContextType | null>(null);
const NavigationContext = createContext<NavigationContextType | null>(null);
const UIActionsContext = createContext<UIActionsContextType | null>(null);
const UIModalsContext = createContext<UIModalsContextType | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [appState, setAppState] = useState<AppState>(() => store.getState());
  const [catalogBooks, setCatalogBooks] = useState<CatalogBookRecord[]>(() =>
    store.getCanonicalCatalogCache()
  );
  const catalogBooksRef = useRef<CatalogBookRecord[]>(catalogBooks);
  catalogBooksRef.current = catalogBooks;
  const [clientConfig, setClientConfig] = useState<ClientConfig>(() => store.getClientConfig());
  const [isReady, setIsReady] = useState(false);
  const [routeInfo, setRouteInfo] = useState<{
    route: RouteId;
    params: URLSearchParams;
    navigationType: 'forward' | 'replace' | 'pop';
  }>(() => ({ ...router.getCurrent(), navigationType: 'pop' }));
  const [pwaStatus, setPwaStatus] = useState(() => pwaManager.getStatus());
  const homeVisibleShelfCountRef = useRef<number>(5);
  const homeCarouselScrollRef = useRef<Record<string, number>>({});
  const homeScrollAnchorRef = useRef<{ shelfKey: string; offsetTop: number } | null>(null);

  // Book inspection stack + browser history sync
  const [inspectedBookStack, setInspectedBookStack] = useState<string[]>([]);
  const inspectedBookStackRef = useRef<string[]>([]);
  const pushedBookHistoryCountRef = useRef<number>(0);
  const suppressPopCountRef = useRef<number>(0);
  const inspectedBookId =
    inspectedBookStack.length > 0 ? inspectedBookStack[inspectedBookStack.length - 1] : null;
  const previousInspectedBookId =
    inspectedBookStack.length > 1 ? inspectedBookStack[inspectedBookStack.length - 2] : null;
  const [isProfileSwitcherOpen, setIsProfileSwitcherOpen] = useState(false);
  const [isProfileFormOpen, setIsProfileFormOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeReturnTarget, setActiveReturnTarget] = useState<NavigationReturnTarget | null>(null);
  const [desktopSearchRestoreNonce, setDesktopSearchRestoreNonce] = useState(0);
  const returnTargetRef = useRef<NavigationReturnTarget | null>(null);
  const returnTargetDestinationRouteRef = useRef<RouteId | null>(null);
  const suppressSearchCloseOnNextRouteRef = useRef(false);
  const [manualAddModal, setManualAddModal] = useState<{
    isOpen: boolean;
    prefill?: ManualAddPrefill;
  }>({ isOpen: false });
  const openManualAddModal = useCallback((prefill?: ManualAddPrefill) => {
    setManualAddModal({ isOpen: true, prefill });
  }, []);
  const closeManualAddModal = useCallback(() => {
    setManualAddModal({ isOpen: false });
  }, []);
  const [isTasteCalibrationOpen, setIsTasteCalibrationOpen] = useState(false);
  const [tasteCalibrationProfileId, setTasteCalibrationProfileId] = useState<string | null>(null);
  const openTasteCalibration = useCallback((profileId?: string | null) => {
    setTasteCalibrationProfileId(profileId || null);
    setIsTasteCalibrationOpen(true);
  }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('lr_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('lr_sidebar_collapsed', next ? '1' : '0');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // AI modals
  const [aiTagModal, setAiTagModal] = useState<{ isOpen: boolean; bookId: string | null }>({
    isOpen: false,
    bookId: null,
  });
  const [aiCuratorModal, setAiCuratorModal] = useState<{ isOpen: boolean }>({ isOpen: false });
  const [aiRecsModal, setAiRecsModal] = useState<{ isOpen: boolean }>({ isOpen: false });

  // Rotation editor modal
  const [rotationEditor, setRotationEditor] = useState<{
    modalMode: 'replace' | 'add' | null;
    rotationId: string | null;
    targetBookId: string | null;
  }>({
    modalMode: null,
    rotationId: null,
    targetBookId: null,
  });

  // Scanner instance
  const scanner = useMemo(() => {
    return createScannerController({
      onStateChange: () => {},
      onLock: async (lock) => {
        if (lock.kind === 'isbn' && lock.isbn13) {
          // Handled inside ScanView or Onboarding Step 3
        }
      },
    });
  }, []);

  useEffect(() => {
    let unmounted = false;

    async function bootstrap() {
      await store.init();
      if (!unmounted) {
        setAppState(store.getState());
        setCatalogBooks(store.getCanonicalCatalogCache());
        setIsReady(true);
      }
    }

    bootstrap();
    router.start();

    const unsubStore = store.subscribe(() => {
      setAppState(store.getState());
    });

    const unsubCatalog = store.subscribeCatalog(() => {
      setCatalogBooks(store.getCanonicalCatalogCache());
    });

    const unsubClientConfig = store.subscribeClientConfig(() => {
      setClientConfig(store.getClientConfig());
    });

    const unsubRouter = router.subscribe((current) => {
      setRouteInfo(current);
      // Close transient sheets & book stack cleanly when route changes
      inspectedBookStackRef.current = [];
      pushedBookHistoryCountRef.current = 0;
      setInspectedBookStack([]);
      setIsFilterDrawerOpen(false);
      setIsProfileSwitcherOpen(false);
      if (suppressSearchCloseOnNextRouteRef.current) {
        suppressSearchCloseOnNextRouteRef.current = false;
        setIsSearchOpen(true);
      } else {
        setIsSearchOpen(false);
      }
      if (
        returnTargetDestinationRouteRef.current &&
        current.route !== returnTargetDestinationRouteRef.current
      ) {
        returnTargetDestinationRouteRef.current = null;
        returnTargetRef.current = null;
        setActiveReturnTarget(null);
      }
      setManualAddModal({ isOpen: false });
    });

    const handlePopState = (event: PopStateEvent) => {
      if (suppressPopCountRef.current > 0) {
        suppressPopCountRef.current -= 1;
        return;
      }
      const nextStateStack = event.state?.__bunkoBookStack;
      if (Array.isArray(nextStateStack) && nextStateStack.length > 0) {
        const clean = nextStateStack.map((id) => String(id));
        inspectedBookStackRef.current = clean;
        pushedBookHistoryCountRef.current = Math.max(0, pushedBookHistoryCountRef.current - 1);
        setInspectedBookStack(clean);
      } else if (inspectedBookStackRef.current.length > 0) {
        inspectedBookStackRef.current = [];
        pushedBookHistoryCountRef.current = 0;
        setInspectedBookStack([]);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', handlePopState);
    }

    const handlePwaUpdate = () => {
      setPwaStatus(pwaManager.getStatus());
    };
    const unsubPwa = pwaManager.subscribe(handlePwaUpdate);
    pwaManager.init();
    handlePwaUpdate();

    return () => {
      unmounted = true;
      unsubStore();
      unsubCatalog();
      unsubClientConfig();
      unsubRouter();
      unsubPwa();
      if (typeof window !== 'undefined') {
        window.removeEventListener('popstate', handlePopState);
      }
    };
  }, []);

  const tasteBooksRef = useRef<Book[]>(appState.books);
  if (!didOnlyReadMetadataChange(tasteBooksRef.current, appState.books)) {
    tasteBooksRef.current = appState.books;
  }
  const structuralBooks = tasteBooksRef.current;

  const activeProfileTasteCount = useMemo(() => {
    const pid = appState.activeProfileId;
    if (!pid) return 0;
    return structuralBooks.filter((b) => {
      const isOwnerOrShared =
        !Array.isArray(b.owners) ||
        b.owners.length === 0 ||
        b.owners.includes(pid) ||
        b.owners.includes('shared');
      return (
        (b.userRatings && typeof b.userRatings[pid] === 'number') ||
        isBookLovedForProfile(b, pid) ||
        (b.collectionStatus === 'wishlist' && isOwnerOrShared) ||
        (Array.isArray(b.discardedByProfileIds) && b.discardedByProfileIds.includes(pid))
      );
    }).length;
  }, [structuralBooks, appState.activeProfileId]);

  useEffect(() => {
    if (!isReady) return;
    void store.syncNotifications();
  }, [
    isReady,
    appState.activeProfileId,
    appState.rotations.length,
    appState.customPresets?.length,
    appState.presetOverrides?.length,
    appState.settings?.presetAlertDaysBefore,
    appState.settings?.presetAlertDaysAfter,
    appState.settings?.onboarding?.status,
    activeProfileTasteCount,
  ]);

  // Warm canonical catalog (public/data/catalog.json) & client_config.json on startup
  useEffect(() => {
    if (!isReady) return;
    void store.warmCanonicalCatalog();
    void store.warmClientConfig();
  }, [isReady]);

  // Run 24h catch-up sync check only when online
  useEffect(() => {
    if (!isReady || !pwaStatus.isOnline) return;
    void store.getSyncService().runStartupCheck();
  }, [isReady, pwaStatus.isOnline]);

  useEffect(() => {
    if (!isReady || typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void store.getSyncService().runStartupCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isReady]);

  useEffect(() => {
    if (!isReady || !inspectedBookId) return;
    void store.recordBookOpen(inspectedBookId);
  }, [isReady, inspectedBookId]);

  const closeInspectedBook = useCallback(() => {
    const pushedCount = pushedBookHistoryCountRef.current;
    inspectedBookStackRef.current = [];
    pushedBookHistoryCountRef.current = 0;
    setInspectedBookStack([]);
    if (pushedCount > 0 && typeof window !== 'undefined' && window.history?.go) {
      suppressPopCountRef.current += 1;
      window.history.go(-pushedCount);
    }
  }, []);

  const setInspectedBookId = useCallback(
    (id: string | null) => {
      if (!id) {
        closeInspectedBook();
        return;
      }
      const prev = inspectedBookStackRef.current;
      if (prev[prev.length - 1] === id) return;
      const next = [...prev, id];
      inspectedBookStackRef.current = next;
      setInspectedBookStack(next);
      if (typeof window !== 'undefined' && window.history?.pushState) {
        pushedBookHistoryCountRef.current += 1;
        window.history.pushState(
          { ...(window.history.state || {}), __bunkoBookStack: next },
          '',
          window.location.href
        );
      }
    },
    [closeInspectedBook]
  );

  const openBookCandidate = useCallback(
    async (candidate: BookCandidate, options?: OpenBookCandidateOptions) => {
      const currentState = store.getState();
      const existingBook = findMatchingLibraryBook(candidate, currentState.books);
      if (existingBook) {
        options?.onBeforeOpen?.();
        setInspectedBookId(existingBook.id);
        return;
      }

      const catalogSource = candidate.sources?.find(
        (s) => s?.provider === 'canonical-catalog'
      );
      const rawKey = catalogSource?.externalId || candidate.book_key;
      if (rawKey) {
        const cleanKey = String(rawKey).replace(/^cat_/, '');
        const matchedCatalog = catalogBooksRef.current.find(
          (r) =>
            r.id === rawKey ||
            r.id === cleanKey ||
            r.book_key === rawKey ||
            r.book_key === cleanKey ||
            r.canonical_id === rawKey ||
            r.canonical_id === cleanKey
        );
        if (matchedCatalog) {
          options?.onBeforeOpen?.();
          setInspectedBookId(
            matchedCatalog.id.startsWith('cat_') ? matchedCatalog.id : `cat_${matchedCatalog.id}`
          );
          return;
        }
      }

      const profileId = currentState.activeProfileId;
      const saved = await store.addBookFromCandidate(candidate, {
        collectionStatus: 'interested',
        condition: options?.condition || 'good',
        owners: options?.owners || (profileId ? [profileId, 'shared'] : ['shared']),
        loved: options?.loved || false,
        dominantColor: options?.dominantColor,
        dominantColorSwatches: options?.dominantColorSwatches,
        dominantColorMode: options?.dominantColorMode,
      });
      options?.onBeforeOpen?.();
      if (saved?.id) {
        setInspectedBookId(saved.id);
      }
    },
    [setInspectedBookId]
  );

  const replaceInspectedBookId = useCallback((id: string) => {
    if (!id) return;
    const prev = inspectedBookStackRef.current;
    const next = prev.length > 0 ? [...prev.slice(0, -1), id] : [id];
    inspectedBookStackRef.current = next;
    setInspectedBookStack(next);
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(
        { ...(window.history.state || {}), __bunkoBookStack: next },
        '',
        window.location.href
      );
    }
  }, []);

  const popInspectedBook = useCallback(() => {
    const prev = inspectedBookStackRef.current;
    if (prev.length === 0) return;
    if (pushedBookHistoryCountRef.current > 0 && typeof window !== 'undefined' && window.history?.back) {
      window.history.back();
      return;
    }
    const next = prev.slice(0, -1);
    inspectedBookStackRef.current = next;
    setInspectedBookStack(next);
  }, []);

  const popInspectedBookTo = useCallback((targetIndex: number) => {
    const prev = inspectedBookStackRef.current;
    if (prev.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(prev.length - 1, targetIndex));
    const steps = prev.length - 1 - clampedIdx;
    if (steps <= 0) return;
    if (
      pushedBookHistoryCountRef.current >= steps &&
      typeof window !== 'undefined' &&
      window.history?.go
    ) {
      window.history.go(-steps);
      return;
    }
    const next = prev.slice(0, clampedIdx + 1);
    inspectedBookStackRef.current = next;
    setInspectedBookStack(next);
  }, []);

  const navigate = useCallback(
    (
      route: RouteId,
      query?: Record<string, string>,
      options?: { replace?: boolean; preserveScroll?: boolean }
    ) => {
      if (inspectedBookStackRef.current.length > 0) {
        inspectedBookStackRef.current = [];
        pushedBookHistoryCountRef.current = 0;
        setInspectedBookStack([]);
        if (
          typeof window !== 'undefined' &&
          window.history?.replaceState &&
          window.history.state?.__bunkoBookStack
        ) {
          const nextState = { ...window.history.state };
          delete nextState.__bunkoBookStack;
          window.history.replaceState(nextState, '', window.location.href);
        }
      }
      router.navigate(route, query, options);
    },
    []
  );

  const goBackOrNavigate = useCallback(
    (fallbackRoute: RouteId = 'home', fallbackQuery?: Record<string, string>) => {
      router.goBackOrNavigate(fallbackRoute, fallbackQuery);
    },
    []
  );

  const navigateWithReturn = useCallback(
    (
      route: RouteId,
      query?: Record<string, string>,
      options?: { reopenSearch?: boolean; reopenDesktopDropdown?: boolean; label?: string }
    ) => {
      const current = router.getCurrent();
      const currentQuery: Record<string, string> = {};
      current.params.forEach((value, key) => {
        currentQuery[key] = value;
      });
      const target: NavigationReturnTarget = {
        route: current.route,
        query: Object.keys(currentQuery).length > 0 ? currentQuery : undefined,
        reopenSearch: Boolean(options?.reopenSearch),
        reopenDesktopDropdown: Boolean(options?.reopenDesktopDropdown),
        label: options?.label,
      };
      returnTargetRef.current = target;
      returnTargetDestinationRouteRef.current = route;
      setActiveReturnTarget(target);
      router.navigate(route, query, { replace: false });
    },
    []
  );

  const returnToCallerOrNavigate = useCallback(
    (fallbackRoute: RouteId = 'home', fallbackQuery?: Record<string, string>) => {
      const target = returnTargetRef.current;
      if (!target) {
        router.goBackOrNavigate(fallbackRoute, fallbackQuery);
        return;
      }
      returnTargetRef.current = null;
      returnTargetDestinationRouteRef.current = null;
      setActiveReturnTarget(null);
      if (target.reopenSearch) {
        suppressSearchCloseOnNextRouteRef.current = true;
      }
      router.navigate(target.route, target.query, { preserveScroll: true });
      if (target.reopenDesktopDropdown) {
        setDesktopSearchRestoreNonce((prev) => prev + 1);
      }
    },
    []
  );

  const getSavedRouteScroll = useCallback((route: RouteId) => {
    return router.getSavedScroll(route);
  }, []);

  const activeProfile = useMemo(() => {
    return (
      appState.profiles.find((p) => p.id === appState.activeProfileId) ||
      appState.profiles[0] ||
      null
    );
  }, [appState.profiles, appState.activeProfileId]);

  const activeRotation = useMemo(() => {
    if (!activeProfile) return null;
    const activeList = appState.rotations.filter(
      (r) => r.profileId === activeProfile.id && r.status === 'active'
    );
    if (activeList.length <= 1) return activeList[0] || null;
    return (
      activeList
        .slice()
        .sort((a, b) => {
          const aTime = new Date(a.activatedAt || a.updatedAt || a.createdAt || 0).getTime();
          const bTime = new Date(b.activatedAt || b.updatedAt || b.createdAt || 0).getTime();
          return bTime - aTime;
        })[0] || null
    );
  }, [appState.rotations, activeProfile]);

  const onboardingState = appState.settings?.onboarding;
  const isOnboardingPreview = Boolean(onboardingState?.previewMode);
  const needsOnboarding = Boolean(
    isOnboardingPreview ||
      onboardingState?.status === 'pending' ||
      onboardingState?.status === 'in_progress'
  );
  const hasQaSnapshot = useMemo(() => {
    void appState.updatedAt;
    return hasQaUserSnapshot();
  }, [appState.updatedAt]);

  const translate = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      return t(appState.settings.language || 'en', key, vars);
    },
    [appState.settings.language]
  );

  const unreadNotificationCount = useMemo(() => {
    const list = Array.isArray(appState.notifications) ? appState.notifications : [];
    return list.filter((n) => !n.readAt && !n.dismissed).length;
  }, [appState.notifications]);

  const libraryDataValue: LibraryDataContextType = useMemo(
    () => ({
      state: appState,
      store,
      pwaStatus,
      scanner,
      catalogService,
      activeProfile,
      activeRotation,
      needsOnboarding,
      isOnboardingPreview,
      hasQaSnapshot,
      unreadNotificationCount,
      t: translate,
    }),
    [
      appState,
      pwaStatus,
      scanner,
      activeProfile,
      activeRotation,
      needsOnboarding,
      isOnboardingPreview,
      hasQaSnapshot,
      unreadNotificationCount,
      translate,
    ]
  );

  const catalogValue: CatalogContextType = useMemo(
    () => ({
      catalogBooks,
      clientConfig,
    }),
    [catalogBooks, clientConfig]
  );

  const navigationValue: NavigationContextType = useMemo(
    () => ({
      currentRoute: routeInfo.route,
      routeParams: routeInfo.params,
      routeNavigationType: routeInfo.navigationType,
      navigate,
      navigateWithReturn,
      returnToCallerOrNavigate,
      activeReturnTarget,
      desktopSearchRestoreNonce,
      goBackOrNavigate,
      getSavedRouteScroll,
      homeVisibleShelfCountRef,
      homeCarouselScrollRef,
      homeScrollAnchorRef,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
    }),
    [
      routeInfo.route,
      routeInfo.params,
      routeInfo.navigationType,
      navigate,
      navigateWithReturn,
      returnToCallerOrNavigate,
      activeReturnTarget,
      desktopSearchRestoreNonce,
      goBackOrNavigate,
      getSavedRouteScroll,
      sidebarCollapsed,
      toggleSidebarCollapsed,
    ]
  );

  // Every field here is referentially stable for the lifetime of AppProvider
  const uiActionsValue: UIActionsContextType = useMemo(
    () => ({
      setInspectedBookId,
      openBookCandidate,
      replaceInspectedBookId,
      popInspectedBook,
      popInspectedBookTo,
      closeInspectedBook,
      setIsProfileSwitcherOpen,
      setIsProfileFormOpen,
      setEditingProfileId,
      setIsWelcomeModalOpen,
      setIsFilterDrawerOpen,
      setIsNotificationCenterOpen,
      setIsSearchOpen,
      openManualAddModal,
      closeManualAddModal,
      setIsTasteCalibrationOpen,
      openTasteCalibration,
      setAiTagModal,
      setAiCuratorModal,
      setAiRecsModal,
      setRotationEditor,
    }),
    [
      setInspectedBookId,
      openBookCandidate,
      replaceInspectedBookId,
      popInspectedBook,
      popInspectedBookTo,
      closeInspectedBook,
      openManualAddModal,
      closeManualAddModal,
      openTasteCalibration,
    ]
  );

  const uiModalsValue: UIModalsContextType = useMemo(
    () => ({
      inspectedBookStack,
      inspectedBookId,
      previousInspectedBookId,
      isProfileSwitcherOpen,
      isProfileFormOpen,
      editingProfileId,
      isWelcomeModalOpen,
      isFilterDrawerOpen,
      isNotificationCenterOpen,
      isSearchOpen,
      manualAddModal,
      isTasteCalibrationOpen,
      tasteCalibrationProfileId,
      aiTagModal,
      aiCuratorModal,
      aiRecsModal,
      rotationEditor,
    }),
    [
      inspectedBookStack,
      inspectedBookId,
      previousInspectedBookId,
      isProfileSwitcherOpen,
      isProfileFormOpen,
      editingProfileId,
      isWelcomeModalOpen,
      isFilterDrawerOpen,
      isNotificationCenterOpen,
      isSearchOpen,
      manualAddModal,
      isTasteCalibrationOpen,
      tasteCalibrationProfileId,
      aiTagModal,
      aiCuratorModal,
      aiRecsModal,
      rotationEditor,
    ]
  );

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas p-6">
        <p className="text-sm font-medium text-ink-secondary">Loading family library…</p>
      </div>
    );
  }

  return (
    <LibraryDataContext.Provider value={libraryDataValue}>
      <CatalogContext.Provider value={catalogValue}>
        <NavigationContext.Provider value={navigationValue}>
          <UIActionsContext.Provider value={uiActionsValue}>
            <UIModalsContext.Provider value={uiModalsValue}>
              <CoverBadgeSettingsProvider
                badgeStyle={appState.settings?.coverBadgeStyle}
                topScrim={appState.settings?.coverBadgeTopScrim}
                badgePlacement={appState.settings?.coverBadgePlacement}
                flushShape={appState.settings?.coverBadgeFlushShape}
                showPill={appState.settings?.showCoverBadgePill !== false}
                showBorder={appState.settings?.showCoverBadgeBorder !== false}
                keepIconColor={appState.settings?.coverBadgeKeepColor !== false}
                showOwners={Boolean(appState.settings?.showCoverOwners)}
                badgeConfig={appState.settings?.coverBadgeConfig}
              >
                <SearchQueryProvider>{children}</SearchQueryProvider>
              </CoverBadgeSettingsProvider>
            </UIModalsContext.Provider>
          </UIActionsContext.Provider>
        </NavigationContext.Provider>
      </CatalogContext.Provider>
    </LibraryDataContext.Provider>
  );
};

export const useLibraryData = (): LibraryDataContextType => {
  const context = useContext(LibraryDataContext);
  if (!context) {
    throw new Error('useLibraryData must be used within an AppProvider');
  }
  return context;
};

export const useCatalogData = (): CatalogContextType => {
  const context = useContext(CatalogContext);
  if (!context) {
    throw new Error('useCatalogData must be used within an AppProvider');
  }
  return context;
};

export const useNavigation = (): NavigationContextType => {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation must be used within an AppProvider');
  }
  return context;
};

export const useUIActions = (): UIActionsContextType => {
  const context = useContext(UIActionsContext);
  if (!context) {
    throw new Error('useUIActions must be used within an AppProvider');
  }
  return context;
};

export const useUIModals = (): UIModalsContextType => {
  const context = useContext(UIModalsContext);
  if (!context) {
    throw new Error('useUIModals must be used within an AppProvider');
  }
  return context;
};

export const useApp = (): AppContextType => {
  const libraryData = useLibraryData();
  const catalogData = useCatalogData();
  const navigation = useNavigation();
  const uiActions = useUIActions();
  const uiModals = useUIModals();
  return useMemo(
    () => ({
      ...libraryData,
      ...catalogData,
      ...navigation,
      ...uiActions,
      ...uiModals,
    }),
    [libraryData, catalogData, navigation, uiActions, uiModals]
  );
};
