import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp, useGlobalSearch } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { BookCover } from '../common/BookCover.js';
import { ProviderAttribution } from '../common/ProviderAttribution.js';
import { SearchResultsSkeleton } from '../common/SkeletonLoaders.js';
import { FoundBookSheet } from './FoundBookSheet.js';
import type { FoundBookIntakeOptions } from './FoundBookSheet.js';
import { NativeBarcodeScannerModal } from '../scan/NativeBarcodeScannerModal.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useGoogleBooksConfigStatus } from '../../hooks/useGoogleBooksConfigStatus.js';
import { parseUnifiedCatalogQuery } from '../../features/catalog/query-parser.js';
import {
  createCatalogMatcher,
  filterPersonalLibraryMatches,
  isPersonalLibraryBook,
  matchOnlineCatalogEntry,
} from '../../features/catalog/library-match.js';
import { acquireCameraStream } from '../../features/scan/camera-access.js';
import { createBarcodeDecoder } from '../../features/scan/barcode-decoder.js';
import {
  computeModeCropBox,
  loadUploadedImage,
  renderCroppedCanvas,
} from '../../features/scan/frame-processor.js';
import { createOcrEngine } from '../../features/scan/ocr-engine.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  formatBookLanguage,
  formatCollectionStatus,
  getBookSubjects,
  getBookTagSlugs,
  normalizeIsbn,
} from '../../types/models.js';
import { resolveCanonicalBookKey } from '../../core/db/schema.js';
import {
  catalogBookRecordToCandidate,
  searchCatalogRecords,
} from '../../features/catalog/catalog-loader.js';
import { consumeSearchIconOrigin, peekSearchIconOrigin } from '../navigation/searchLaunchOrigin.js';
import { resolveEffectiveBookSearchLanguages } from '../../config/index.js';
import type { Book, ScanMode } from '../../types/models.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';

const RECENT_SEARCHES_KEY = 'bunko_recent_searches_v1';
const MAX_RECENT_SEARCHES = 6;

const POPULAR_CATEGORIES = [
  { id: 'bedtime', label: 'Bedtime', query: 'bedtime', icon: 'moon' },
  { id: 'animals', label: 'Animals', query: 'animals', icon: 'paw' },
  { id: 'space-dinos', label: 'Space & Dinosaurs', query: 'dinosaurs', icon: 'rocket' },
  { id: 'vehicles', label: 'Vehicles', query: 'trucks', icon: 'truck' },
  { id: 'nature', label: 'Nature & Seasons', query: 'nature', icon: 'leaf' },
  { id: 'picture-books', label: 'Picture Books', query: 'picture book', icon: 'bookOpen' },
  { id: 'humor', label: 'Humor & Silly', query: 'funny', icon: 'smile' },
  { id: 'board-books', label: 'Board Books', query: 'board book', icon: 'layers' },
] as const;

function loadRecentSearches(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearches(items: string[]) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        RECENT_SEARCHES_KEY,
        JSON.stringify(items.slice(0, MAX_RECENT_SEARCHES))
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

function bookToCandidatePreview(book: Book): BookCandidate {
  const { id: _id, addedAt: _addedAt, ...rest } = book;
  return {
    ...rest,
    candidateKey: `local:${book.id}`,
    tags: book.tags || [],
    sources: book.sources || [],
  };
}

export const SearchModal: React.FC = () => {
  const {
    state,
    store,
    catalogBooks,
    catalogService,
    pwaStatus,
    activeProfile,
    isSearchOpen,
    setIsSearchOpen,
    inspectedBookId,
    setInspectedBookId,
    openManualAddModal,
    navigate,
    navigateWithReturn,
  } = useApp();
  const { submitGlobalSearch } = useGlobalSearch();

  const isOffline = !pwaStatus.isOnline;

  useBodyScrollLock(isSearchOpen);

  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [onlineCandidates, setOnlineCandidates] = useState<BookCandidate[]>([]);
  const [hasSearchedOnline, setHasSearchedOnline] = useState(false);
  const [lastOnlineProviderIds, setLastOnlineProviderIds] = useState<string[]>([]);
  const [hideOwnedOnline, setHideOwnedOnline] = useState(false);

  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [photoStatusText, setPhotoStatusText] = useState('');
  const [photoError, setPhotoError] = useState('');

  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [scannerInitialMode, setScannerInitialMode] = useState<ScanMode>('barcode');
  const [prewarmedStreamPromise, setPrewarmedStreamPromise] =
    useState<Promise<MediaStream> | null>(null);
  const [foundCandidate, setFoundCandidate] = useState<BookCandidate | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsScrollRef = useRef<HTMLDivElement>(null);
  const savedResultsScrollTopRef = useRef(0);
  const lastAutoSearchKeyRef = useRef('');
  const leadingIconRef = useRef<HTMLSpanElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const decoderRef = useRef<ReturnType<typeof createBarcodeDecoder> | null>(null);
  const ocrRef = useRef<ReturnType<typeof createOcrEngine> | null>(null);
  const searchNonceRef = useRef(0);
  const lastFlipDeltaRef = useRef<{ dx: number; dy: number; scale: number } | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [launchAnimated, setLaunchAnimated] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const getDecoder = () => {
    if (!decoderRef.current) decoderRef.current = createBarcodeDecoder();
    return decoderRef.current;
  };

  const getOcr = () => {
    if (!ocrRef.current) ocrRef.current = createOcrEngine();
    return ocrRef.current;
  };

  const closeSearch = useCallback(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setIsSearchOpen(false);
      return;
    }
    if (closeTimerRef.current !== null) return;

    setIsClosing(true);

    // Reverse the flying magnifying glass back to the top bar button if it opened from one
    const el = leadingIconRef.current;
    const flip = lastFlipDeltaRef.current;
    if (el && flip && launchAnimated) {
      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = 'translate3d(0, 0, 0) scale(1)';
      // Force layout before reversing
      void el.offsetWidth;
      el.style.transition = 'transform 220ms cubic-bezier(0.3, 0, 0.8, 0.15)';
      el.style.transform = `translate3d(${flip.dx}px, ${flip.dy}px, 0) scale(${flip.scale})`;
    }

    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      setLaunchAnimated(false);
      lastFlipDeltaRef.current = null;
      setIsSearchOpen(false);
    }, 220);
  }, [setIsSearchOpen, launchAnimated]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  // Focus input only when opening fresh with an empty query & restore scroll when returning to results
  const wasSearchOpenRef = useRef(false);
  const latestQueryRef = useRef(query);
  latestQueryRef.current = query;
  useEffect(() => {
    const justOpened = isSearchOpen && !wasSearchOpenRef.current;
    wasSearchOpenRef.current = isSearchOpen;

    if (isSearchOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setPhotoError('');
      setPhotoStatusText('');
      const hasSavedScroll = savedResultsScrollTopRef.current > 0;
      const restoreRaf = justOpened
        ? window.requestAnimationFrame(() => {
            if (resultsScrollRef.current && savedResultsScrollTopRef.current > 0) {
              resultsScrollRef.current.scrollTop = savedResultsScrollTopRef.current;
            }
          })
        : 0;
      const timer =
        justOpened && !hasSavedScroll && !latestQueryRef.current.trim()
          ? window.setTimeout(() => {
              inputRef.current?.focus();
            }, 60)
          : null;
      return () => {
        if (restoreRaf) window.cancelAnimationFrame(restoreRaf);
        if (timer !== null) window.clearTimeout(timer);
      };
    } else {
      setIsClosing(false);
      setLaunchAnimated(false);
      lastFlipDeltaRef.current = null;
      setScannerModalOpen(false);
      setPrewarmedStreamPromise(null);
    }
  }, [isSearchOpen]);

  // Choreographed magnifying glass FLIP transition from the minimal top bar into the input pill
  useLayoutEffect(() => {
    if (!isSearchOpen) return;
    const origin = consumeSearchIconOrigin();
    const el = leadingIconRef.current;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!origin || !origin.animated || !el || prefersReduced) {
      setLaunchAnimated(false);
      return;
    }

    const destTarget = el.querySelector('svg') || el;
    const destRect = destTarget.getBoundingClientRect();
    if (destRect.width === 0 && destRect.height === 0) {
      setLaunchAnimated(false);
      return;
    }

    const destCenterX = destRect.left + destRect.width / 2;
    const destCenterY = destRect.top + destRect.height / 2;
    const dx = origin.centerX - destCenterX;
    const dy = origin.centerY - destCenterY;
    const scale = Math.max(0.85, Math.min(1.4, origin.size / destRect.width));

    lastFlipDeltaRef.current = { dx, dy, scale };
    setLaunchAnimated(true);
    el.style.transition = 'none';
    el.style.willChange = 'transform';
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;

    let innerRaf = 0;
    const outerRaf = window.requestAnimationFrame(() => {
      innerRaf = window.requestAnimationFrame(() => {
        el.style.transition = 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0) scale(1)';
      });
    });

    const cleanupTimer = window.setTimeout(() => {
      el.style.transition = '';
      el.style.willChange = '';
      el.style.transform = '';
    }, 430);

    return () => {
      window.cancelAnimationFrame(outerRaf);
      if (innerRaf) window.cancelAnimationFrame(innerRaf);
      window.clearTimeout(cleanupTimer);
    };
  }, [isSearchOpen]);

  // Escape key closes modal (unless sub-modals or book inspector are open)
  useEffect(() => {
    if (!isSearchOpen || scannerModalOpen || Boolean(foundCandidate) || Boolean(inspectedBookId)) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSearchOpen, scannerModalOpen, foundCandidate, inspectedBookId, closeSearch]);

  const recordRecentSearch = useCallback((term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setRecentSearches((prev) => {
      const next = [
        cleaned,
        ...prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
      saveRecentSearches(next);
      return next;
    });
  }, []);

  const removeRecentSearch = (term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== term);
      saveRecentSearches(next);
      return next;
    });
  };

  const clearAllRecentSearches = () => {
    setRecentSearches([]);
    saveRecentSearches([]);
  };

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

  const configuredProviders = useMemo(() => {
    const raw = state.settings?.enabledMetadataProviders;
    return Array.isArray(raw) && raw.length > 0 ? raw : ['google-books', 'open-library'];
  }, [state.settings?.enabledMetadataProviders]);

  const isOpenLibraryEnabled = configuredProviders.includes('open-library');
  const isGoogleBooksEnabled = configuredProviders.includes('google-books');
  const googleBooksConfigStatus = useGoogleBooksConfigStatus(isGoogleBooksEnabled && !isOffline);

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
              setFoundCandidate(catCand);
            } else {
              setOnlineCandidates([catCand]);
            }
            return;
          }

          if (isOffline) {
            if (localMatch && options?.openFirstIsbnMatch) {
              setFoundCandidate(bookToCandidatePreview(localMatch));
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
              shelfKey: 'search-isbn',
            });
            if (options?.openFirstIsbnMatch) {
              setFoundCandidate(res.candidate);
            } else {
              setOnlineCandidates([res.candidate]);
            }
          } else if (localMatch && options?.openFirstIsbnMatch) {
            setFoundCandidate(bookToCandidatePreview(localMatch));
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
            shelfKey: 'search-modal',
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

  // Debounced live online search while typing:
  // Text queries (>= 3 chars) query ONLY Open Library automatically so Google Books quota is never burned on partial keystrokes.
  // Exact ISBNs or explicit Enter/Search submissions query all configured providers.
  useEffect(() => {
    if (!isSearchOpen) return;
    const trimmed = query.trim();
    if (!trimmed || isOffline) {
      searchNonceRef.current += 1;
      lastAutoSearchKeyRef.current = '';
      if (!trimmed) savedResultsScrollTopRef.current = 0;
      setOnlineCandidates([]);
      setOnlineError('');
      setHasSearchedOnline(false);
      setIsSearchingOnline(false);
      setLastOnlineProviderIds([]);
      return;
    }

    const parsed = parseUnifiedCatalogQuery(trimmed, '');
    if (parsed.mode === 'search' && (trimmed.length < 3 || !isOpenLibraryEnabled)) {
      lastAutoSearchKeyRef.current = '';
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
      lastAutoSearchKeyRef.current === searchKey &&
      (hasSearchedOnline || onlineCandidates.length > 0 || Boolean(onlineError))
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastAutoSearchKeyRef.current = searchKey;
      void runOnlineSearch(trimmed, { providerIds: liveProviderIds });
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    query,
    isSearchOpen,
    isOffline,
    isOpenLibraryEnabled,
    configuredProviders,
    hasSearchedOnline,
    onlineCandidates.length,
    onlineError,
    runOnlineSearch,
  ]);

  const deferredQuery = useDeferredValue(query);

  // Live filter matching books in the user's personal library (excluding Discovery suggestions)
  const libraryMatches = useMemo(() => {
    return filterPersonalLibraryMatches(state.books, deferredQuery, {
      activeProfileId: activeProfile?.id,
      limit: 6,
    });
  }, [deferredQuery, state.books, activeProfile?.id]);

  // Instant local matches from the bundled Bunko Catalog (`public/data/catalog.json`)
  const catalogMatchEntries = useMemo(() => {
    const trimmed = deferredQuery.trim();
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
    return searchCatalogRecords(catalogBooks, trimmed, { limit: 8 })
      .filter((rec) => {
        const key = resolveCanonicalBookKey(rec);
        const normTitle = rec.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (
          (key && libKeys.has(key)) ||
          (rec.isbn_13 && libKeys.has(rec.isbn_13)) ||
          (rec.isbn_10 && libKeys.has(rec.isbn_10)) ||
          (normTitle && libTitles.has(normTitle))
        ) {
          return false;
        }
        return true;
      })
      .map((rec) =>
        matchOnlineCatalogEntry(catalogBookRecordToCandidate(rec), state.books, activeProfile?.id)
      )
      .filter((entry) => !hideOwnedOnline || !entry.isInPersonalLibrary);
  }, [catalogBooks, deferredQuery, libraryMatches, state.books, activeProfile?.id, hideOwnedOnline]);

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

  // Count personal library books per popular category for helpful subtle context
  const categoryMatchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const personalBooks = state.books.filter((b) =>
      isPersonalLibraryBook(b, activeProfile?.id)
    );
    for (const cat of POPULAR_CATEGORIES) {
      const q = cat.query.toLowerCase();
      counts[cat.id] = personalBooks.filter((book) => {
        if (book.title.toLowerCase().includes(q)) return true;
        if (getBookTagSlugs(book).some((slug) => slug.includes(q))) return true;
        if (getBookSubjects(book).some((s) => s.toLowerCase().includes(q))) return true;
        if (cat.id === 'board-books' && book.format === 'board-book') return true;
        if (cat.id === 'picture-books' && book.readingStage === 'picture-book') return true;
        return false;
      }).length;
    }
    return counts;
  }, [state.books, activeProfile?.id]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    recordRecentSearch(trimmed);
    void runOnlineSearch(trimmed);
  };

  const handleSelectQuickQuery = (term: string) => {
    setQuery(term);
    recordRecentSearch(term);
    void runOnlineSearch(term);
  };

  const handleOpenScanner = (mode: ScanMode) => {
    setPhotoError('');
    setScannerInitialMode(mode);
    setPrewarmedStreamPromise(acquireCameraStream('environment'));
    setScannerModalOpen(true);
  };

  const handleIsbnDetected = async (isbn13: string) => {
    setScannerModalOpen(false);
    setPrewarmedStreamPromise(null);
    setQuery(isbn13);
    recordRecentSearch(isbn13);

    const localMatch = findLocalBookByIsbn(isbn13);
    try {
      setIsSearchingOnline(true);
      const catalogHits = await store.lookupCanonicalCatalog(isbn13, { limit: 1 });
      if (catalogHits.length > 0) {
        const catCand = catalogHits[0];
        setFoundCandidate(catCand);
        setOnlineCandidates([catCand]);
        setHasSearchedOnline(true);
        return;
      }
      if (isOffline) {
        if (localMatch) {
          setFoundCandidate(bookToCandidatePreview(localMatch));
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
        enabledProviderIds: state.settings?.enabledMetadataProviders,
      });
      if (res.candidate) {
        void store.saveQueriedBookSuggestions([res.candidate], {
          query: isbn13,
          shelfKey: 'search-scan-isbn',
        });
        setFoundCandidate(res.candidate);
        setOnlineCandidates([res.candidate]);
        setHasSearchedOnline(true);
        return;
      }
      if (localMatch) {
        setFoundCandidate(bookToCandidatePreview(localMatch));
        return;
      }
      setOnlineError(`No online catalog edition found for ISBN ${isbn13}.`);
      setHasSearchedOnline(true);
    } catch (err) {
      if (localMatch) {
        setFoundCandidate(bookToCandidatePreview(localMatch));
      } else {
        setOnlineError(err instanceof Error ? err.message : String(err));
        setHasSearchedOnline(true);
      }
    } finally {
      setIsSearchingOnline(false);
    }
  };

  const handleTitleDetected = (titleQuery: string) => {
    setScannerModalOpen(false);
    setPrewarmedStreamPromise(null);
    setQuery(titleQuery);
    recordRecentSearch(titleQuery);
    void runOnlineSearch(titleQuery);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsAnalyzingPhoto(true);
    setPhotoError('');
    setPhotoStatusText('Reading barcode or cover text from photo…');

    try {
      const loaded = await loadUploadedImage(file);
      try {
        const fullCrop = computeModeCropBox({
          sourceWidth: loaded.width,
          sourceHeight: loaded.height,
          mode: 'barcode',
          fullImage: true,
        });
        const frame = renderCroppedCanvas({
          source: loaded.image,
          crop: fullCrop,
          enhanceOcr: false,
        });
        const decoded = await getDecoder().decodeFrame(frame);
        if (decoded.matched) {
          await handleIsbnDetected(decoded.isbn13);
          return;
        }

        const ocrFrame = renderCroppedCanvas({
          source: loaded.image,
          crop: fullCrop,
          enhanceOcr: true,
        });
        const isbnOcr = await getOcr().recognizeFrame(ocrFrame.canvas, { mode: 'isbn-ocr' });
        if (isbnOcr.matchedIsbn) {
          await handleIsbnDetected(isbnOcr.isbn13);
          return;
        }

        const coverOcr = await getOcr().recognizeFrame(ocrFrame.canvas, { mode: 'cover' });
        if (coverOcr.matchedIsbn) {
          await handleIsbnDetected(coverOcr.isbn13);
          return;
        }
        if (coverOcr.suggestedTitleQuery) {
          handleTitleDetected(coverOcr.suggestedTitleQuery);
          return;
        }

        setPhotoError(
          'Could not detect a barcode, ISBN, or cover title in that photo. Try searching by title or scanning with the camera.'
        );
      } finally {
        try {
          URL.revokeObjectURL(loaded.objectUrl);
        } catch {
          // Ignore URL revocation errors
        }
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to read selected photo.');
    } finally {
      setIsAnalyzingPhoto(false);
      setPhotoStatusText('');
    }
  };

  const handleAddCandidate = async (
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

  const handleGoToManualEntry = (prefill?: BookCandidate) => {
    setFoundCandidate(null);
    closeSearch();
    if (prefill) {
      openManualAddModal({
        title: prefill.title,
        authors: prefill.authors.join(', '),
        isbn: prefill.isbn13 || prefill.isbn10 || '',
      });
    } else {
      const cleaned = query.trim();
      openManualAddModal(cleaned ? { title: cleaned } : undefined);
    }
  };

  if (!isSearchOpen) return null;

  const trimmedQuery = query.trim();
  const showResults = trimmedQuery.length > 0;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasOriginLaunch =
    launchAnimated ||
    Boolean(!prefersReducedMotion && peekSearchIconOrigin()?.animated);

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and add books"
        data-search-window="true"
        style={{ backgroundColor: 'var(--search-overlay-bg)' }}
        className={`fixed inset-0 z-50 backdrop-blur-md sm:backdrop-blur-lg sm:flex sm:items-start sm:justify-center sm:pt-12 sm:p-4 ${
          isClosing ? 'animate-scrim-out' : hasOriginLaunch ? 'animate-scrim-in' : ''
        }`}
        onClick={closeSearch}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            borderColor: 'var(--search-glass-border)',
          }}
          className={`${
            isClosing
              ? hasOriginLaunch
                ? ''
                : 'animate-search-sheet-up-out '
              : hasOriginLaunch
                ? ''
                : 'animate-search-sheet-down '
          }w-full h-full sm:h-auto sm:max-h-[85vh] sm:max-w-xl bg-transparent sm:bg-surface/92 sm:rounded-3xl sm:border sm:shadow-2xl flex flex-col overflow-hidden pt-safe pb-safe sm:pt-0 sm:pb-0`}
        >
          {/* Sticky Top Bar (Settings-consistent circular close X, no profile icon) + Full-Width Search Input */}
          <form
            onSubmit={handleSubmit}
            className="shrink-0 px-4 sm:px-5 pt-2 sm:pt-3 pb-3 flex flex-col gap-2"
          >
            <div
              className={`grid grid-cols-[44px_1fr_44px] items-center h-14 gap-2 ${
                isClosing
                  ? 'animate-search-reveal-up-out'
                  : hasOriginLaunch
                    ? 'animate-search-reveal-top'
                    : ''
              }`}
            >
              <div aria-hidden="true" />

              <h1 className="font-sans text-[15px] font-semibold text-ink text-center truncate px-1">
                Search
              </h1>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  data-search-close="true"
                  onClick={closeSearch}
                  aria-label="Close search"
                  className="w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0"
                >
                  <Icon name="close" className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="relative w-full">
              <span
                ref={leadingIconRef}
                data-search-flying-icon="true"
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 my-auto left-3.5 z-20 w-4 h-4 flex items-center justify-center text-ink-secondary"
              >
                <Icon name="search" className="w-4 h-4" strokeWidth={2} />
              </span>

              <div
                className={
                  isClosing
                    ? 'animate-search-input-fade-out'
                    : hasOriginLaunch
                      ? 'animate-search-input-fade'
                      : ''
                }
              >
                <ClearableInput
                  ref={inputRef}
                  id="search-window-input"
                  value={query}
                  onValueChange={setQuery}
                  leadingIcon={<span className="w-4 h-4 block" aria-hidden="true" />}
                  placeholder="Search books, authors, genres…"
                  aria-label="Search books, authors, genres, or ISBN"
                  enterKeyHint="search"
                  containerClassName="w-full"
                  style={{
                    backgroundColor: 'var(--search-glass-input)',
                    borderColor: 'var(--search-glass-border)',
                  }}
                  className="h-11 rounded-full border text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary shadow-xs transition-colors"
                />
              </div>
            </div>
          </form>

          {/* Scrollable Frosted Body */}
          <div
            ref={resultsScrollRef}
            onScroll={(e) => {
              savedResultsScrollTopRef.current = e.currentTarget.scrollTop;
            }}
            className={`flex-1 overflow-y-auto px-4 sm:px-5 pt-1 pb-6 space-y-6 text-left ${
              isClosing
                ? 'animate-search-reveal-up-out'
                : hasOriginLaunch
                  ? 'animate-search-reveal-body'
                  : ''
            }`}
          >
            {!showResults ? (
              <div className="space-y-6 pb-2">
                {/* Frosted Glass Scan & Entry Cards */}
                <section aria-label="Scan and add book options" className="space-y-2.5">
                  {/* Featured Primary Frosted Card: Scan Barcode or QR Code */}
                  <button
                    type="button"
                    data-action="search-scan-barcode"
                    onClick={() => handleOpenScanner('barcode')}
                    style={{
                      backgroundColor: 'var(--search-glass-card-strong)',
                      borderColor: 'var(--search-glass-border)',
                    }}
                    className="w-full min-h-[58px] px-4 py-3.5 rounded-2xl border hover:border-primary/45 active:scale-[0.99] text-ink flex items-center justify-between gap-3 shadow-sm transition-all cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                        <Icon name="scan" className="w-5 h-5" />
                      </span>
                      <span className="text-[15px] font-semibold leading-tight text-left truncate">
                        Scan Barcode or QR Code
                      </span>
                    </span>
                    <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                  </button>

                  {/* Secondary Frosted Glass Action Rows */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-action="search-scan-isbn-text"
                      onClick={() => handleOpenScanner('isbn-ocr')}
                      style={{
                        backgroundColor: 'var(--search-glass-card)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border hover:border-primary/40 active:scale-[0.99] flex items-center gap-2.5 text-left shadow-2xs transition-all cursor-pointer"
                    >
                      <Icon name="hash" className="w-4 h-4 text-ink-secondary shrink-0" />
                      <span className="text-[13px] font-medium text-ink leading-tight truncate">
                        Scan ISBN Text
                      </span>
                    </button>

                    <button
                      type="button"
                      data-action="search-scan-cover"
                      onClick={() => handleOpenScanner('cover')}
                      style={{
                        backgroundColor: 'var(--search-glass-card)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border hover:border-primary/40 active:scale-[0.99] flex items-center gap-2.5 text-left shadow-2xs transition-all cursor-pointer"
                    >
                      <Icon name="bookOpen" className="w-4 h-4 text-ink-secondary shrink-0" />
                      <span className="text-[13px] font-medium text-ink leading-tight truncate">
                        Scan Cover
                      </span>
                    </button>

                    <button
                      type="button"
                      data-action="search-type-manual"
                      onClick={() => handleGoToManualEntry()}
                      style={{
                        backgroundColor: 'var(--search-glass-card)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border hover:border-primary/40 active:scale-[0.99] flex items-center gap-2.5 text-left shadow-2xs transition-all cursor-pointer"
                    >
                      <Icon name="edit" className="w-4 h-4 text-ink-secondary shrink-0" />
                      <span className="text-[13px] font-medium text-ink leading-tight truncate">
                        Type details
                      </span>
                    </button>

                    <button
                      type="button"
                      data-action="search-upload-photo"
                      disabled={isAnalyzingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        backgroundColor: 'var(--search-glass-card)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="min-h-[48px] px-3.5 py-2.5 rounded-2xl border hover:border-primary/40 active:scale-[0.99] disabled:opacity-60 flex items-center gap-2.5 text-left shadow-2xs transition-all cursor-pointer"
                    >
                      <Icon name="photo" className="w-4 h-4 text-ink-secondary shrink-0" />
                      <span className="text-[13px] font-medium text-ink leading-tight truncate">
                        {isAnalyzingPhoto ? 'Reading photo…' : 'Upload photo'}
                      </span>
                    </button>
                  </div>

                  {photoStatusText && (
                    <p
                      role="status"
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-xl border px-3.5 py-2.5 text-xs font-medium text-ink-secondary"
                    >
                      {photoStatusText}
                    </p>
                  )}

                  {photoError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-danger/15 border border-danger/35 px-3.5 py-2.5 text-xs font-medium text-danger"
                    >
                      {photoError}
                    </p>
                  )}
                </section>

                {/* Popular Search Categories — Frosted Topic Pills */}
                <section aria-label="Popular search categories" className="space-y-2.5">
                  <h2 className="text-xs font-semibold text-ink">
                    Popular Search Categories
                  </h2>

                  <div className="flex flex-wrap gap-2">
                    {POPULAR_CATEGORIES.map((category) => {
                      const matchCount = categoryMatchCounts[category.id] || 0;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => handleSelectQuickQuery(category.query)}
                          style={{
                            backgroundColor: 'var(--search-glass-card)',
                            borderColor: 'var(--search-glass-border)',
                          }}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-full border hover:border-primary/45 active:scale-95 inline-flex items-center gap-1.5 text-xs font-medium text-ink shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                        >
                          <span>{category.label}</span>
                          {matchCount > 0 && (
                            <span className="text-[11px] font-mono-tabular text-ink-muted">
                              {matchCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Recent Searches — Clean Low-Emphasis List */}
                {recentSearches.length > 0 && (
                  <section
                    aria-label="Recent searches"
                    className="pt-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold text-ink">
                        Recent Searches
                      </h2>
                      <button
                        type="button"
                        onClick={clearAllRecentSearches}
                        className="text-xs font-semibold text-secondary hover:text-ink py-1 px-1.5 rounded transition-colors cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>

                    <div className="space-y-0.5">
                      {recentSearches.map((item) => (
                        <div
                          key={item}
                          className="flex items-center justify-between min-h-[40px] rounded-xl hover:bg-surface/45 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectQuickQuery(item)}
                            className="flex-1 min-w-0 min-h-[40px] px-1.5 flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            <Icon name="clock" className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                            <span className="text-[13px] font-medium text-ink truncate">{item}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRecentSearch(item)}
                            aria-label={`Remove recent search ${item}`}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-ink-muted hover:text-ink rounded-xl cursor-pointer shrink-0"
                          >
                            <Icon name="x" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              /* Active Search Results View */
              <div className="space-y-5 pb-4">
                {/* In Your Library Matches */}
                <section aria-label="Matches in your library" className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                      In Your Library ({libraryMatches.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        recordRecentSearch(trimmedQuery);
                        closeSearch();
                        submitGlobalSearch(trimmedQuery);
                      }}
                      className="text-xs font-semibold text-primary hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Filter in Library
                    </button>
                  </div>

                  {libraryMatches.length > 0 ? (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border divide-y divide-edge-subtle/70 overflow-hidden shadow-xs"
                    >
                      {libraryMatches.map((book) => (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => {
                            recordRecentSearch(trimmedQuery);
                            setInspectedBookId(book.id);
                          }}
                          className="w-full p-3 hover:bg-surface/65 active:scale-[0.995] flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <BookCover
                              book={book}
                              size="xs"
                              aspectRatio={state.settings?.coverAspectRatio || 'square'}
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-sm font-semibold text-ink truncate">
                                {book.title}
                              </h3>
                              <p className="text-xs text-ink-secondary truncate mt-0.5">
                                {book.authors.join(', ')}
                              </p>
                              <p className="text-[11px] text-ink-muted mt-0.5">
                                {formatCollectionStatus(book.collectionStatus)}
                                {book.publishedYear ? ` · ${book.publishedYear}` : ''}
                                {formatBookLanguage(book.language) ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-medium text-ink-secondary">
                                      {formatBookLanguage(book.language)}
                                    </span>
                                  </>
                                ) : null}
                              </p>
                            </div>
                          </div>
                          <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-secondary px-1">
                      No books matching “{trimmedQuery}” in your saved library.
                    </p>
                  )}
                </section>

                {/* Instant Bunko Catalog Matches (Offline & Local-First) */}
                {catalogMatchEntries.length > 0 && (
                  <section aria-label="Bunko catalog matches" className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                        Bunko Catalog ({catalogMatchEntries.length})
                      </h2>
                      <span className="text-[10px] font-medium text-ink-muted">
                        Instant offline catalog
                      </span>
                    </div>
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border divide-y divide-edge-subtle/70 px-3.5 shadow-xs"
                    >
                      {catalogMatchEntries.map(
                        ({ candidate: cand, matchedBook, matchedStatus, isInPersonalLibrary }, idx) => {
                          const pseudoBook = {
                            ...cand,
                            id: `cat_${cand.book_key || idx}`,
                            addedAt: '',
                          };
                          const matchedBadgeLabel =
                            matchedStatus === 'wishlist'
                              ? 'Wishlist'
                              : matchedStatus === 'library'
                                ? 'Loan'
                                : 'In Library';
                          const openEntry = () => {
                            recordRecentSearch(trimmedQuery);
                            if (isInPersonalLibrary && matchedBook) {
                              setInspectedBookId(matchedBook.id);
                            } else {
                              setFoundCandidate(cand);
                            }
                          };

                          return (
                            <article key={`cat-${cand.book_key || cand.isbn13 || idx}`}>
                              <button
                                type="button"
                                onClick={openEntry}
                                className="group w-full py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <BookCover
                                    book={pseudoBook as any}
                                    size="sm"
                                    aspectRatio={state.settings?.coverAspectRatio || 'square'}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start gap-1.5 min-w-0">
                                      <h3 className="font-display font-semibold text-sm text-ink leading-snug line-clamp-2 min-w-0">
                                        {cand.title}
                                      </h3>
                                      {isInPersonalLibrary && matchedBook && (
                                        <span
                                          data-online-match-status={matchedStatus || 'owned'}
                                          className={`shrink-0 mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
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
                                      )}
                                    </div>
                                    <p className="text-xs text-ink-secondary truncate mt-0.5">
                                      {cand.authors.join(', ')}
                                    </p>
                                    {(() => {
                                      const languageLabel = formatBookLanguage(cand.language);
                                      const metaParts = [
                                        { text: formatBookAgeLabel(cand.ageMin, cand.ageMax), kind: 'plain' },
                                        { text: formatBookBinding(cand.format), kind: 'plain' },
                                        { text: cand.publishedYear ? String(cand.publishedYear) : '', kind: 'year' },
                                        { text: languageLabel, kind: 'lang' },
                                      ].filter((item) => Boolean(item.text));
                                      if (metaParts.length === 0) return null;
                                      return (
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mt-1">
                                          {metaParts.map((part, pIdx) => (
                                            <React.Fragment key={`${part.kind}-${part.text}-${pIdx}`}>
                                              {pIdx > 0 && <span aria-hidden="true">·</span>}
                                              <span
                                                className={
                                                  part.kind === 'year'
                                                    ? 'font-mono-tabular'
                                                    : part.kind === 'lang'
                                                      ? 'font-medium text-ink-secondary'
                                                      : undefined
                                                }
                                              >
                                                {part.text}
                                              </span>
                                            </React.Fragment>
                                          ))}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                </div>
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
                              </button>
                            </article>
                          );
                        }
                      )}
                    </div>
                  </section>
                )}

                {/* Online Catalog Results */}
                <section aria-label="Online book catalog results" className="space-y-2.5">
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
                          onClick={() => setHideOwnedOnline((v) => !v)}
                          aria-pressed={hideOwnedOnline}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
                            hideOwnedOnline
                              ? 'bg-primary/12 text-primary border-primary/40'
                              : 'bg-surface/60 text-ink-secondary border-edge hover:text-ink'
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
                            onClick={() => {
                              savedResultsScrollTopRef.current =
                                resultsScrollRef.current?.scrollTop || 0;
                              navigateWithReturn('settings', { section: 'catalog' }, {
                                reopenSearch: true,
                                label: 'Search',
                              });
                            }}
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
                            onClick={() => {
                              recordRecentSearch(trimmedQuery);
                              void runOnlineSearch(trimmedQuery, { providerIds: configuredProviders });
                            }}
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
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4"
                    >
                      <SearchResultsSkeleton rows={3} />
                    </div>
                  ) : isOffline && visibleOnlineEntries.length === 0 ? (
                    <div
                      data-offline-provider-notice="true"
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4 space-y-2.5"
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
                        onClick={() => handleGoToManualEntry()}
                        className="min-h-[40px] px-3.5 py-2 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="edit" className="w-3.5 h-3.5" />
                        <span>Type details manually</span>
                      </button>
                    </div>
                  ) : visibleOnlineEntries.length > 0 ? (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border divide-y divide-edge-subtle/70 px-3.5 shadow-xs"
                    >
                      {visibleOnlineEntries.map(
                        ({ candidate: cand, matchedBook, matchedStatus, isInPersonalLibrary }, idx) => {
                          const pseudoBook = {
                            ...cand,
                            id: `search_cand_${idx}`,
                            addedAt: '',
                          };
                          const matchedBadgeLabel =
                            matchedStatus === 'wishlist'
                              ? 'Wishlist'
                              : matchedStatus === 'library'
                                ? 'Loan'
                                : 'In Library';
                          const openEntry = () => {
                            recordRecentSearch(trimmedQuery);
                            if (isInPersonalLibrary && matchedBook) {
                              setInspectedBookId(matchedBook.id);
                            } else {
                              setFoundCandidate(cand);
                            }
                          };

                        return (
                          <article key={`${cand.isbn13 || cand.title}-${idx}`}>
                            <button
                              type="button"
                              onClick={openEntry}
                              className="group w-full py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <BookCover
                                  book={pseudoBook as any}
                                  size="sm"
                                  aspectRatio={state.settings?.coverAspectRatio || 'square'}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <h3 className="font-display font-semibold text-sm text-ink leading-snug line-clamp-2 min-w-0">
                                      {cand.title}
                                    </h3>
                                    {isInPersonalLibrary && matchedBook && (
                                      <span
                                        data-online-match-status={matchedStatus || 'owned'}
                                        className={`shrink-0 mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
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
                                    )}
                                  </div>
                                  <p className="text-xs text-ink-secondary truncate mt-0.5">
                                    {cand.authors.join(', ')}
                                  </p>
                                  {(() => {
                                    const languageLabel = formatBookLanguage(cand.language);
                                    const metaParts = [
                                      { text: formatBookAgeLabel(cand.ageMin, cand.ageMax), kind: 'plain' },
                                      { text: formatBookBinding(cand.format), kind: 'plain' },
                                      { text: cand.publishedYear ? String(cand.publishedYear) : '', kind: 'year' },
                                      { text: languageLabel, kind: 'lang' },
                                    ].filter((item) => Boolean(item.text));
                                    if (metaParts.length === 0) return null;
                                    return (
                                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mt-1">
                                        {metaParts.map((part, pIdx) => (
                                          <React.Fragment key={`${part.kind}-${part.text}-${pIdx}`}>
                                            {pIdx > 0 && <span aria-hidden="true">·</span>}
                                            <span
                                              className={
                                                part.kind === 'year'
                                                  ? 'font-mono-tabular'
                                                  : part.kind === 'lang'
                                                    ? 'font-medium text-ink-secondary'
                                                    : undefined
                                              }
                                            >
                                              {part.text}
                                            </span>
                                          </React.Fragment>
                                        ))}
                                      </div>
                                    );
                                  })()}
                                  {cand.sources && cand.sources.length > 0 && (
                                    <div className="mt-1">
                                      <ProviderAttribution sources={cand.sources} />
                                    </div>
                                  )}
                                </div>
                              </div>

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
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  ) : onlineMatchEntries.length > 0 && hideOwnedOnline ? (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4 flex items-center justify-between gap-3"
                    >
                      <p className="text-xs text-ink-secondary">
                        All {onlineMatchEntries.length} online matches are already saved in your library.
                      </p>
                      <button
                        type="button"
                        onClick={() => setHideOwnedOnline(false)}
                        className="text-xs font-semibold text-primary hover:underline shrink-0 cursor-pointer"
                      >
                        Show all
                      </button>
                    </div>
                  ) : onlineCandidates.length > 0 && onlineMatchEntries.length === 0 ? (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4"
                    >
                      <p className="text-xs text-ink-secondary">
                        All online matches are already in your library or the Bunko Catalog above.
                      </p>
                    </div>
                  ) : hasSearchedOnline && onlineError ? (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4 space-y-2.5"
                    >
                      <p className="text-xs text-ink-secondary">{onlineError}</p>
                      <button
                        type="button"
                        onClick={() => handleGoToManualEntry()}
                        className="min-h-[40px] px-3.5 py-2 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="edit" className="w-3.5 h-3.5" />
                        <span>Type details manually</span>
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        backgroundColor: 'var(--search-glass-card-strong)',
                        borderColor: 'var(--search-glass-border)',
                      }}
                      className="rounded-2xl border p-4 flex items-center justify-between gap-3"
                    >
                      <p className="text-xs text-ink-secondary">
                        {isOpenLibraryEnabled &&
                        isGoogleBooksEnabled &&
                        googleBooksConfigStatus === 'configured'
                          ? 'Live typing queries Open Library to save Google Books quota. Press Search for both.'
                          : isOpenLibraryEnabled
                            ? 'Keep typing to search Open Library automatically.'
                            : 'Press Search to query your enabled online book providers.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          recordRecentSearch(trimmedQuery);
                          void runOnlineSearch(trimmedQuery, { providerIds: configuredProviders });
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-primary text-primary-fg text-xs font-semibold shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        Search
                      </button>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="sr-only"
          />
        </div>
      </div>

      {/* Live Camera Scanner launched directly from Search Window */}
      <NativeBarcodeScannerModal
        isOpen={scannerModalOpen}
        initialMode={scannerInitialMode}
        prewarmedStreamPromise={prewarmedStreamPromise}
        onDetectedIsbn={(isbn13) => {
          void handleIsbnDetected(isbn13);
        }}
        onDetectedTitle={handleTitleDetected}
        onClose={() => {
          setScannerModalOpen(false);
          setPrewarmedStreamPromise(null);
        }}
      />

      {/* Found Book Sheet for adding scanned/found books */}
      <FoundBookSheet
        candidate={foundCandidate}
        isOpen={Boolean(foundCandidate)}
        onAddOwned={(cand, opts) => handleAddCandidate(cand, 'owned', opts)}
        onAddWishlist={(cand, opts) => handleAddCandidate(cand, 'wishlist', opts)}
        onAddInterested={(cand, opts) => handleAddCandidate(cand, 'interested', opts)}
        onRescan={() => {
          setFoundCandidate(null);
          handleOpenScanner(scannerInitialMode);
        }}
        onEditManual={handleGoToManualEntry}
        onClose={() => setFoundCandidate(null)}
      />
    </>
  );
};
