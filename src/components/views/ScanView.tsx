import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { ProviderAttribution } from '../common/ProviderAttribution.js';
import { BookCover } from '../common/BookCover.js';
import { FoundBookSheet } from '../modals/FoundBookSheet.js';
import { NativeBarcodeScannerModal } from '../scan/NativeBarcodeScannerModal.js';
import { SearchResultsSkeleton } from '../common/SkeletonLoaders.js';
import { triggerScanSuccessFeedback } from '../../utils/scannerFeedback.js';
import {
  parseUnifiedCatalogQuery,
  resolveScanEntryState,
} from '../../features/catalog/query-parser.js';
import { isPersonalLibraryBook } from '../../features/catalog/library-match.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';
import type {
  Book,
  BookCondition,
  BookFormat,
  ReadingStage,
  ScanMode,
} from '../../types/models.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  formatBookLanguage,
  formatCollectionStatus,
  normalizeBookLanguage,
  normalizeBookLanguageList,
  normalizeIsbn,
} from '../../types/models.js';
import { LANGUAGE_SUGGESTIONS } from '../modals/EditorialFieldSheet.js';
import { acquireCameraStream } from '../../features/scan/camera-access.js';

const SCAN_MODES: Record<
  ScanMode,
  { label: string; caption: string; frameClass: string; hint: string; tip: string }
> = {
  barcode: {
    label: 'Barcode / QR',
    caption: 'EAN-13 / ISBN & Book QR',
    frameClass: 'w-60 sm:w-80 h-24 sm:h-28 rounded-lg',
    hint: 'Center a back-cover ISBN barcode or library/bookstore QR code inside the guide.',
    tip: 'Hold 15–20 cm away in even light. Use Upload Photo on iOS/desktop if camera focus struggles.',
  },
  'isbn-ocr': {
    label: 'ISBN Text',
    caption: 'Printed ISBN-13 / ISBN-10 OCR',
    frameClass: 'w-60 sm:w-80 h-12 sm:h-14 rounded-md',
    hint: 'Align the printed "ISBN 978-..." digits inside the narrow strip.',
    tip: 'Great when a barcode sticker is torn or missing—keep only the digits inside the strip.',
  },
  cover: {
    label: 'Cover',
    caption: '3:4 jacket · OCR title/ISBN handoff',
    frameClass: 'w-36 sm:w-44 h-48 sm:h-56 rounded-xl',
    hint: 'Frame the book cover and tap Capture Cover to extract title or ISBN.',
    tip: 'Works best when front-cover title lettering is sharp and well lit, then opens Search with the extracted text.',
  },
};

export const ScanView: React.FC = () => {
  const {
    state,
    store,
    catalogService,
    pwaStatus,
    scanner,
    activeProfile,
    routeParams,
    setInspectedBookId,
  } = useApp();

  const isOffline = !pwaStatus.isOnline;

  const initialEntry = resolveScanEntryState(routeParams);
  const [activeTab, setActiveTab] = useState<'scanner' | 'search' | 'manual'>(
    initialEntry.intakeTab === 'isbn' ? 'search' : (initialEntry.intakeTab as any)
  );
  const [scanMode, setScanMode] = useState<ScanMode>(initialEntry.scanMode);
  const [scannerState, setScannerState] = useState(() => ({ ...scanner.getState() }));

  // Unified Search & ISBN state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAuthor, setSearchAuthor] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [pendingIsbn, setPendingIsbn] = useState('');
  const [notFoundIsbn, setNotFoundIsbn] = useState('');
  const [localExistingBook, setLocalExistingBook] = useState<Book | null>(null);
  const [searchCandidates, setSearchCandidates] = useState<BookCandidate[]>([]);
  const [searchError, setSearchError] = useState('');

  // Manual entry draft
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualIsbn, setManualIsbn] = useState('');
  const [manualYear, setManualYear] = useState('');
  const [manualPages, setManualPages] = useState('');
  const [manualFormat, setManualFormat] = useState<BookFormat>('hardcover');
  const [manualStage, setManualStage] = useState<ReadingStage>(
    activeProfile?.readingStage || 'picture-book'
  );
  const [manualAgeMin, setManualAgeMin] = useState(
    String(Math.max(1, (activeProfile?.age || 4) - 1))
  );
  const [manualAgeMax, setManualAgeMax] = useState(String((activeProfile?.age || 4) + 2));
  const [manualLanguage, setManualLanguage] = useState('');
  const [manualTags, setManualTags] = useState('');
  const [manualError, setManualError] = useState('');

  // Found book bottom sheet
  const [foundCandidate, setFoundCandidate] = useState<BookCandidate | null>(null);
  const [isNativeScannerOpen, setIsNativeScannerOpen] = useState(false);
  const [prewarmedStreamPromise, setPrewarmedStreamPromise] =
    useState<Promise<MediaStream> | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastHandledLockRef = useRef<string>('');
  const booksRef = useRef<Book[]>(state.books);
  booksRef.current = state.books;

  useEffect(() => {
    const resolved = resolveScanEntryState(routeParams);
    const nextTab = resolved.intakeTab === 'isbn' ? 'search' : (resolved.intakeTab as 'scanner' | 'search' | 'manual');
    if (routeParams.get('tab')) {
      if (nextTab !== 'scanner') {
        scanner.stopCamera();
      }
      setActiveTab(nextTab);
    }
    if (routeParams.get('mode')) {
      setScanMode(resolved.scanMode);
      scanner.setMode(resolved.scanMode);
    }
    const prefillTitle = routeParams.get('title');
    const prefillAuthors = routeParams.get('authors');
    const prefillIsbn = routeParams.get('isbn');
    if (prefillTitle !== null) setManualTitle(prefillTitle);
    if (prefillAuthors !== null) setManualAuthors(prefillAuthors);
    if (prefillIsbn !== null) setManualIsbn(prefillIsbn);
  }, [routeParams, scanner]);

  useEffect(() => {
    scanner.initSupport().catch(() => {});
  }, [scanner]);

  useEffect(() => {
    const unsub = scanner.subscribe(() => {
      const cur = scanner.getState();
      setScannerState({ ...cur });

      if (cur.phase === 'locked' && cur.lock) {
        const lockKey = `${cur.lock.lockedAt}:${cur.lock.kind}:${cur.lock.isbn13 || cur.lock.titleQuery || ''}`;
        if (lastHandledLockRef.current !== lockKey) {
          lastHandledLockRef.current = lockKey;
          triggerScanSuccessFeedback();
          if (cur.lock.kind === 'isbn' && cur.lock.isbn13) {
            executeIsbnLookup(cur.lock.isbn13);
          } else if (cur.lock.kind === 'cover-title' && cur.lock.titleQuery) {
            setSearchQuery(cur.lock.titleQuery);
            setActiveTab('search');
            executeUnifiedSearch(cur.lock.titleQuery, '');
          }
        }
      }
    });

    return () => {
      scanner.stopCamera();
      unsub();
    };
  }, [scanner]);

  useEffect(() => {
    if (
      activeTab === 'scanner' &&
      (scannerState.phase === 'starting-camera' || scannerState.phase === 'streaming') &&
      videoRef.current
    ) {
      scanner.attachVideoElement(videoRef.current);
    }
  }, [activeTab, scannerState.phase, scanner]);

  // Honor optional searchWhileTyping setting (non-ISBN text queries >= 3 chars)
  useEffect(() => {
    if (!state.settings?.searchWhileTyping || activeTab !== 'search') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) return;
    const parsed = parseUnifiedCatalogQuery(trimmed, searchAuthor);
    if (parsed.mode !== 'text') return;

    const timer = window.setTimeout(() => {
      executeUnifiedSearch(trimmed, searchAuthor);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [searchQuery, searchAuthor, state.settings?.searchWhileTyping, activeTab]);

  const handleSelectTab = (tabId: 'scanner' | 'search' | 'manual') => {
    if (tabId !== 'scanner') {
      scanner.stopCamera();
    }
    setActiveTab(tabId);
  };

  const handleSwitchGuide = (mode: ScanMode) => {
    setScanMode(mode);
    setNotFoundIsbn('');
    setLocalExistingBook(null);
    setSearchError('');
    scanner.setMode(mode);
  };

  const handleStartCamera = () => {
    setNotFoundIsbn('');
    setLocalExistingBook(null);
    setSearchError('');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      scanner.stopCamera();
      setPrewarmedStreamPromise(acquireCameraStream('environment'));
      setIsNativeScannerOpen(true);
      return;
    }
    scanner.startCamera().catch(() => {});
  };

  const handleToggleTorch = async () => {
    try {
      const res = await scanner.toggleTorch();
      if (!res.ok && res.message) {
        store.notify(res.message, 'info');
      }
    } catch {
      // Ignored if hardware does not support torch
    }
  };

  const handleResetScanner = () => {
    setNotFoundIsbn('');
    setLocalExistingBook(null);
    setPendingIsbn('');
    setSearchError('');
    lastHandledLockRef.current = '';
    scanner.resetLock();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotFoundIsbn('');
    setLocalExistingBook(null);
    setSearchError('');
    try {
      await scanner.scanUploadedFile(file);
    } catch (err) {
      store.notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const findBookByIsbnInLibrary = (rawIsbn: string): Book | null => {
    const parsed = normalizeIsbn(rawIsbn);
    const cleanRaw = String(rawIsbn || '')
      .replace(/[^0-9Xx]/g, '')
      .toUpperCase();
    const target13 = parsed.valid ? parsed.isbn13 : '';
    const target10 = parsed.valid ? parsed.isbn10 : '';

    for (const candidate of booksRef.current) {
      if (!isPersonalLibraryBook(candidate, activeProfile?.id)) continue;
      const b13 = candidate.isbn13 ? String(candidate.isbn13).replace(/[^0-9]/g, '') : '';
      const b10 = candidate.isbn10 ? String(candidate.isbn10).replace(/[^0-9Xx]/g, '').toUpperCase() : '';
      if (target13 && b13 && b13 === target13) return candidate;
      if (target10 && b10 && b10 === target10) return candidate;
      if (cleanRaw && (b13 === cleanRaw || b10 === cleanRaw)) return candidate;
    }
    return null;
  };

  const executeIsbnLookup = async (isbn: string, opts?: { skipLocalCheck?: boolean }) => {
    setPendingIsbn(isbn);
    setNotFoundIsbn('');
    setLocalExistingBook(null);
    setSearchError('');

    if (!opts?.skipLocalCheck) {
      const localMatch = findBookByIsbnInLibrary(isbn);
      if (localMatch) {
        setIsSearching(false);
        setLocalExistingBook(localMatch);
        return;
      }

      const catalogHits = await store.lookupCanonicalCatalog(isbn, { limit: 1 });
      if (catalogHits.length > 0) {
        setIsSearching(false);
        setFoundCandidate(catalogHits[0]);
        return;
      }
    }

    if (isOffline) {
      setIsSearching(false);
      setNotFoundIsbn(isbn);
      setSearchError(
        'No internet connection — external providers (Google Books & Open Library) are unavailable.'
      );
      return;
    }

    setIsSearching(true);
    try {
      const res = await catalogService.lookupByIsbn(isbn, {
        retainRaw: state.settings?.retainRawProviderPayloads,
        enabledProviderIds: state.settings?.enabledMetadataProviders,
      });

      if (res.candidate) {
        void store.saveQueriedBookSuggestions([res.candidate], {
          query: isbn,
          shelfKey: 'scan-isbn',
        });
        setFoundCandidate(res.candidate);
      } else {
        setNotFoundIsbn(isbn);
        setSearchError(`No metadata found for ISBN ${isbn}.`);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSearching(false);
    }
  };

  const executeUnifiedSearch = async (rawQuery: string, rawAuthor: string) => {
    const parsed = parseUnifiedCatalogQuery(rawQuery, rawAuthor);
    if (parsed.mode === 'empty') {
      setSearchError('Please enter a book title, author, or ISBN.');
      return;
    }

    if (parsed.mode === 'invalid-isbn') {
      setSearchError(parsed.error);
      return;
    }

    if (parsed.mode === 'isbn') {
      await executeIsbnLookup(parsed.isbn13);
      return;
    }

    setIsSearching(true);
    setLocalExistingBook(null);
    setSearchError('');
    setNotFoundIsbn('');

    const localQuery = [parsed.query, parsed.author].filter(Boolean).join(' ').trim();
    const localCatalogHits = await store.lookupCanonicalCatalog(localQuery, { limit: 8 });
    setSearchCandidates(localCatalogHits);

    if (isOffline) {
      setIsSearching(false);
      if (localCatalogHits.length === 0) {
        setSearchError(
          'No internet connection — no matches found in your offline Bunko catalog, and external providers are unavailable.'
        );
      }
      return;
    }

    try {
      const res = await catalogService.searchBooks(
        { query: parsed.query, author: parsed.author || undefined },
        {
          retainRaw: state.settings?.retainRawProviderPayloads,
          enabledProviderIds: state.settings?.enabledMetadataProviders,
          limit: 8,
        }
      );

      const seenIsbns = new Set(
        localCatalogHits.flatMap((c) => [c.isbn13, c.isbn10]).filter((v): v is string => Boolean(v))
      );
      const seenTitles = new Set(
        localCatalogHits
          .map((c) => String(c.title || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
          .filter(Boolean)
      );
      const extraOnline = res.candidates.filter((cand: BookCandidate) => {
        if ((cand.isbn13 && seenIsbns.has(cand.isbn13)) || (cand.isbn10 && seenIsbns.has(cand.isbn10))) {
          return false;
        }
        const normT = String(cand.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return !normT || !seenTitles.has(normT);
      });
      const combined = [...localCatalogHits, ...extraOnline];
      setSearchCandidates(combined);
      if (extraOnline.length > 0) {
        void store.saveQueriedBookSuggestions(extraOnline, {
          query: parsed.query,
          shelfKey: 'scan-search',
        });
      }
      if (combined.length === 0) {
        setSearchError('No matching books found. Try shorter keywords or use camera scan.');
      }
    } catch (err) {
      if (localCatalogHits.length === 0) {
        setSearchError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');

    if (!manualTitle.trim()) {
      setManualError('Book title is required.');
      return;
    }

    try {
      const authors = manualAuthors
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

      const tags = manualTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await store.addManualBook({
        title: manualTitle.trim(),
        authors: authors.length > 0 ? authors : ['Unknown Author'],
        isbn: manualIsbn.trim() || undefined,
        publishedYear: manualYear ? Number(manualYear) : undefined,
        pageCount: manualPages ? Number(manualPages) : undefined,
        format: manualFormat,
        readingStage: manualStage,
        language: normalizeBookLanguage(manualLanguage) || undefined,
        ageMin: Number(manualAgeMin),
        ageMax: Number(manualAgeMax),
        tags,
      });

      setManualTitle('');
      setManualAuthors('');
      setManualIsbn('');
      setManualYear('');
      setManualPages('');
      setManualLanguage('');
      setManualTags('');
      store.notify('Book saved to your library!', 'success');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddCandidate = async (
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

  const activeMode = SCAN_MODES[scanMode] || SCAN_MODES.barcode;
  const isLocked = scannerState.phase === 'locked' && Boolean(scannerState.lock);
  const isStreaming = scannerState.phase === 'streaming';
  const isStarting = scannerState.phase === 'starting-camera';
  const isAnalyzingUpload = scannerState.phase === 'analyzing-upload';
  const isActiveSweep = isStreaming || isAnalyzingUpload;
  const canTapViewportToStart = !isStreaming && !isStarting && !isAnalyzingUpload;
  const isTorchOn = Boolean(scannerState.torchOn);

  const frameBorderClasses = isLocked
    ? 'border-2 lr-scanner-locked-ring'
    : isActiveSweep
      ? 'border-2 border-scanner-accent bg-transparent'
      : 'border-2 border-scanner-ink/60 group-hover:border-scanner-accent bg-scanner/35';

  const cornerAccentColor = isLocked ? 'border-scanner-locked' : 'border-scanner-accent';

  const sweepLineClasses = isLocked
    ? 'lr-scanner-locked-dot top-1/2 -translate-y-1/2 h-0.5'
    : isActiveSweep
      ? 'lr-scanner-accent-dot top-0 h-0.5 animate-scan-sweep'
      : 'bg-scanner-ink/30 top-1/2 -translate-y-1/2 h-px';

  let lockReadoutText = canTapViewportToStart
    ? `Tap Frame to Start · ${activeMode.label}`
    : activeMode.label;
  if (isSearching && pendingIsbn) {
    lockReadoutText = `Looking up ISBN ${pendingIsbn}…`;
  } else if (isLocked && scannerState.lock) {
    lockReadoutText =
      scannerState.lock.kind === 'isbn'
        ? `Locked · ISBN ${scannerState.lock.isbn13}`
        : `Locked · "${scannerState.lock.titleQuery}"`;
  } else if (isAnalyzingUpload) {
    lockReadoutText = 'Scanning photo…';
  } else if (isStarting) {
    lockReadoutText = 'Starting camera…';
  }

  const showCenterBadge = !isStreaming || isLocked || (isSearching && Boolean(pendingIsbn));

  const viewportInner = (
    <>
      {(isStreaming || isStarting) && (
        <video
          id="scanner-live-video"
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="block absolute inset-0 z-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      {scannerState.uploadedPreviewUrl && (
        <img
          src={scannerState.uploadedPreviewUrl}
          alt="Uploaded book scan preview"
          className="absolute inset-0 z-0 w-full h-full object-contain bg-scanner"
        />
      )}

      <div
        data-scan-guide={scanMode}
        data-scan-locked={isLocked ? 'true' : 'false'}
        className={`relative z-10 flex items-center justify-center ${frameBorderClasses} ${activeMode.frameClass} transition-all duration-150`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1.5 left-1.5 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl-xs ${cornerAccentColor}`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1.5 right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr-xs ${cornerAccentColor}`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-1.5 left-1.5 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl-xs ${cornerAccentColor}`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-1.5 right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br-xs ${cornerAccentColor}`}
        />

        <div className={`pointer-events-none absolute inset-x-2 ${sweepLineClasses}`} />

        {showCenterBadge && (
          <span
            className={`px-3 py-1 rounded-md bg-scanner/90 border border-scanner-ink/20 text-[11px] font-mono-tabular tracking-wide inline-flex items-center gap-1.5 text-center ${
              isLocked ? 'text-scanner-locked font-semibold' : 'text-scanner-ink'
            }`}
          >
            {canTapViewportToStart && !isLocked && !(isSearching && pendingIsbn) && (
              <Icon name="camera" className="w-3.5 h-3.5 text-scanner-accent" />
            )}
            <span>{lockReadoutText}</span>
          </span>
        )}
      </div>

      <span className="relative z-10 mt-3 px-3 py-1 rounded-md bg-scanner/80 text-[11px] text-scanner-ink/90 text-center max-w-sm">
        {activeMode.hint}
      </span>
    </>
  );

  return (
    <div className="space-y-6 text-left w-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="hidden sm:inline-flex w-11 h-11 rounded-xl bg-surface-elevated border border-edge items-center justify-center text-primary shrink-0 mt-0.5">
            <Icon name="scan" className="w-5 h-5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
              Catalog Intake Workbench
            </p>
            <h1 className="font-display text-3xl sm:text-[34px] font-semibold tracking-tight text-ink leading-tight mt-0.5">
              Scan &amp; Add Books
            </h1>
            <p className="text-xs sm:text-sm text-ink-secondary mt-1">
              Scan a barcode or cover, query online metadata catalogs, or log offline editions manually.
            </p>
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-subtle border border-edge text-xs font-semibold w-full md:w-auto">
          {[
            { id: 'scanner', label: 'Camera', icon: 'camera' },
            { id: 'search', label: 'Search & ISBN', icon: 'search' },
            { id: 'manual', label: 'Manual', icon: 'edit' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-action="select-intake-tab"
                aria-pressed={isActive}
                onClick={() => handleSelectTab(tab.id as any)}
                className={`flex-1 md:flex-initial min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-primary text-primary-fg shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon name={tab.icon} className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop 2-Column Workbench / Mobile Single Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Primary Column */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          {/* Tab 1: Live Optical Scanner & Photo Upload */}
          {activeTab === 'scanner' && (
            <section
              aria-label="Camera and photo scanner"
              className="rounded-xl bg-surface border border-edge shadow-2xs p-4 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-1 items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-md">
                  {(['barcode', 'isbn-ocr', 'cover'] as ScanMode[]).map((modeKey) => {
                    const selected = scanMode === modeKey;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        data-action="select-scan-mode"
                        data-scan-mode={modeKey}
                        aria-pressed={selected}
                        onClick={() => handleSwitchGuide(modeKey)}
                        className={`flex-1 min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-surface text-ink shadow-2xs border border-edge'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {SCAN_MODES[modeKey].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {canTapViewportToStart ? (
                <button
                  type="button"
                  data-action="start-camera-scan"
                  aria-label={`Start camera in ${activeMode.label} mode`}
                  onClick={handleStartCamera}
                  className="group w-full relative h-64 sm:h-80 rounded-xl bg-scanner flex flex-col items-center justify-center overflow-hidden p-4 select-none border border-scanner-edge shadow-inner cursor-pointer transition-transform active:scale-[0.996]"
                >
                  {viewportInner}
                </button>
              ) : (
                <div className="w-full relative h-64 sm:h-80 rounded-xl bg-scanner flex flex-col items-center justify-center overflow-hidden p-4 select-none border border-scanner-edge shadow-inner">
                  {viewportInner}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
                <div className="min-w-0">
                  {((isSearching && Boolean(pendingIsbn)) ||
                    (scannerState.phase !== 'idle' && Boolean(scannerState.statusMessage))) && (
                    <p
                      role="status"
                      aria-live="polite"
                      className={`text-xs font-medium truncate ${
                        isLocked ? 'text-primary' : 'text-ink-secondary'
                      }`}
                    >
                      {isSearching && pendingIsbn
                        ? `Looking up ISBN ${pendingIsbn}…`
                        : scannerState.statusMessage}
                    </p>
                  )}
                  {scannerState.ignoredHint && (
                    <p className="text-[11px] text-accent mt-0.5">
                      {scannerState.ignoredHint}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isStreaming ? (
                    <>
                      <button
                        type="button"
                        data-action="stop-camera-scan"
                        onClick={() => scanner.stopCamera()}
                        className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg bg-danger-solid hover:bg-danger-solid-hover active:scale-[0.98] text-danger-solid-fg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Icon name="close" className="w-4 h-4" />
                        <span>Stop</span>
                      </button>

                      {scanMode === 'cover' && (
                        <button
                          type="button"
                          data-action="capture-live-frame"
                          onClick={() => scanner.captureCurrentFrame()}
                          className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover active:scale-[0.98] text-primary-fg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Icon name="camera" className="w-4 h-4" />
                          <span>Capture Cover</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-action="toggle-camera-torch"
                        onClick={handleToggleTorch}
                        aria-pressed={isTorchOn}
                        aria-label={isTorchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                        title="Toggle rear camera flashlight"
                        className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-all active:scale-[0.98] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          isTorchOn
                            ? 'bg-accent text-accent-fg shadow-xs'
                            : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink'
                        }`}
                      >
                        <Icon
                          name={isTorchOn ? 'flashlightFilled' : 'flashlight'}
                          className="w-4 h-4"
                        />
                        <span>{isTorchOn ? 'Light On' : 'Flashlight'}</span>
                      </button>

                      <button
                        type="button"
                        data-action="flip-camera"
                        onClick={() => scanner.flipCamera()}
                        className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge active:scale-[0.98] text-xs font-semibold text-ink transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Icon name="flip" className="w-4 h-4" />
                        <span>Flip</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-action="start-camera-scan"
                        disabled={isStarting || isAnalyzingUpload}
                        onClick={handleStartCamera}
                        className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60 text-primary-fg text-xs font-semibold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Icon name="camera" className="w-4 h-4" />
                        <span>{isStarting ? 'Starting…' : 'Start Camera'}</span>
                      </button>

                      <button
                        type="button"
                        data-action="open-fullscreen-scanner"
                        onClick={() => {
                          scanner.stopCamera();
                          setPrewarmedStreamPromise(acquireCameraStream('environment'));
                          setIsNativeScannerOpen(true);
                        }}
                        className="hidden lg:inline-flex min-h-[40px] px-3.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Icon name="scan" className="w-4 h-4" />
                        <span>Full-Screen View</span>
                      </button>

                      <label
                        htmlFor="scan-photo-upload-input"
                        className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge active:scale-[0.98] text-xs font-semibold text-ink transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Icon name="photo" className="w-4 h-4" />
                        <span>Upload Photo</span>
                        <input
                          id="scan-photo-upload-input"
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleFileUpload}
                          className="sr-only"
                        />
                      </label>
                    </>
                  )}

                  {(isLocked || scannerState.uploadedPreviewUrl) && (
                    <button
                      type="button"
                      data-action="reset-scanner"
                      onClick={handleResetScanner}
                      className="min-h-[44px] sm:min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold text-ink-secondary hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {!isSearching && localExistingBook && (
                <div
                  data-local-isbn-match={localExistingBook.id}
                  className="rounded-xl bg-surface-subtle border border-primary/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <BookCover
                      book={localExistingBook}
                      size="sm"
                      aspectRatio={state.settings?.coverAspectRatio || 'square'}
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
                        Already in your library · {formatCollectionStatus(localExistingBook.collectionStatus)}
                      </p>
                      <h3 className="font-display text-base font-semibold text-ink leading-snug mt-0.5 truncate">
                        {localExistingBook.title}
                      </h3>
                      <p className="text-xs text-ink-secondary truncate">
                        {localExistingBook.authors.join(', ')}
                      </p>
                      {pendingIsbn && (
                        <p className="text-[11px] text-ink-muted font-mono-tabular mt-0.5">
                          Matched ISBN {pendingIsbn} directly from local catalog
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-action="open-existing-library-book"
                      onClick={() => setInspectedBookId(localExistingBook.id)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Open in Library
                    </button>
                    <button
                      type="button"
                      data-action="search-online-anyway"
                      onClick={() =>
                        executeIsbnLookup(
                          pendingIsbn || localExistingBook.isbn13 || localExistingBook.isbn10 || '',
                          { skipLocalCheck: true }
                        )
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink whitespace-nowrap cursor-pointer"
                    >
                      Query Online Anyway
                    </button>
                  </div>
                </div>
              )}

              {!isSearching && notFoundIsbn && (
                <div className="rounded-xl bg-surface-subtle border border-edge p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Scanned ISBN <span className="font-mono-tabular">{notFoundIsbn}</span>{' '}
                      {isOffline ? 'wasn’t in your offline catalog' : 'wasn’t in online catalogs'}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {isOffline
                        ? 'No internet connection — external providers (Google Books & Open Library) are unavailable. Finish adding manually or tap Re-scan.'
                        : 'Finish adding it manually with the ISBN pre-filled, or tap Re-scan.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetScanner}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink whitespace-nowrap cursor-pointer"
                    >
                      Re-scan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setManualIsbn(notFoundIsbn);
                        setNotFoundIsbn('');
                        setActiveTab('manual');
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Complete Manually
                    </button>
                  </div>
                </div>
              )}

              {(scannerState.errorMessage || (searchError && !notFoundIsbn)) && (
                <div
                  role="alert"
                  className="rounded-xl bg-danger/10 border border-danger/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <p className="text-xs font-medium text-danger">
                    {scannerState.errorMessage || searchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('search')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface border border-edge text-xs font-semibold text-ink whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Search or Type ISBN
                  </button>
                </div>
              )}

              {/* Mobile-only collapsible engine details (shown openly on desktop right rail) */}
              {scannerState.support && (
                <details className="lg:hidden text-xs text-ink-secondary pt-0.5">
                  <summary className="cursor-pointer font-medium hover:text-ink select-none">
                    Scanner engine · {scannerState.support.barcodeEngineLabel}
                  </summary>
                  <div className="mt-2 space-y-1 text-[11px] leading-relaxed">
                    <p>
                      Camera API:{' '}
                      <strong className="text-ink">
                        {scannerState.support.cameraApi ? 'Available' : 'Fallback to Upload'}
                      </strong>{' '}
                      · Barcode:{' '}
                      <strong className="text-ink">
                        {scannerState.support.barcodeEngineLabel}
                      </strong>{' '}
                      · OCR:{' '}
                      <strong className="text-ink">
                        {scannerState.support.webAssembly ? 'Tesseract WASM Ready' : 'Unavailable'}
                      </strong>
                    </p>
                  </div>
                </details>
              )}
            </section>
          )}

          {/* Tab 2: Unified Search & ISBN */}
          {activeTab === 'search' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  executeUnifiedSearch(searchQuery, searchAuthor);
                }}
                className="space-y-3 bg-surface p-4 sm:p-5 rounded-xl border border-edge shadow-2xs"
              >
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary mb-1">
                    Book Title or ISBN
                  </label>
                  <ClearableInput
                    id="provider-title-input"
                    value={searchQuery}
                    onValueChange={setSearchQuery}
                    placeholder="e.g. Goodnight Moon, 9780064431781, or Oliver Jeffers"
                    className="w-full h-11 px-3.5 rounded-lg bg-surface-subtle border border-edge text-base sm:text-sm text-ink placeholder:text-ink-muted focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary mb-1">
                    Author (Optional)
                  </label>
                  <ClearableInput
                    id="provider-author-input"
                    value={searchAuthor}
                    onValueChange={setSearchAuthor}
                    placeholder="e.g. Maurice Sendak, Dr. Seuss"
                    className="w-full h-11 px-3.5 rounded-lg bg-surface-subtle border border-edge text-base sm:text-sm text-ink placeholder:text-ink-muted focus:border-primary"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSearching}
                  className="w-full min-h-[44px] py-2.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Icon name="search" className="w-4 h-4" />
                  <span>
                    {isSearching
                      ? 'Searching…'
                      : isOffline
                        ? 'Search Offline Catalog'
                        : 'Find Book Online'}
                  </span>
                </button>

                {isOffline && (
                  <div className="rounded-lg border border-edge bg-surface-subtle p-2.5 flex items-start gap-2 text-xs text-ink-secondary">
                    <Icon name="info" className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                    <span>
                      Offline mode — searching your saved Bunko catalog. External providers (Google Books &amp; Open Library) require an internet connection.
                    </span>
                  </div>
                )}
              </form>

              {!isSearching && localExistingBook && (
                <div
                  data-local-isbn-match={localExistingBook.id}
                  className="rounded-xl bg-surface border border-primary/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-2xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <BookCover
                      book={localExistingBook}
                      size="sm"
                      aspectRatio={state.settings?.coverAspectRatio || 'square'}
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
                        Already in your library · {formatCollectionStatus(localExistingBook.collectionStatus)}
                      </p>
                      <h3 className="font-display text-base font-semibold text-ink leading-snug mt-0.5 truncate">
                        {localExistingBook.title}
                      </h3>
                      <p className="text-xs text-ink-secondary truncate">
                        {localExistingBook.authors.join(', ')}
                      </p>
                      {pendingIsbn && (
                        <p className="text-[11px] text-ink-muted font-mono-tabular mt-0.5">
                          Matched ISBN {pendingIsbn} directly from local catalog
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-action="open-existing-library-book"
                      onClick={() => setInspectedBookId(localExistingBook.id)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Open in Library
                    </button>
                    <button
                      type="button"
                      data-action="search-online-anyway"
                      onClick={() =>
                        executeIsbnLookup(
                          pendingIsbn || localExistingBook.isbn13 || localExistingBook.isbn10 || '',
                          { skipLocalCheck: true }
                        )
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink whitespace-nowrap cursor-pointer"
                    >
                      Query Online Anyway
                    </button>
                  </div>
                </div>
              )}

              {searchError && (
                <p role="alert" className="text-xs text-danger font-medium">
                  {searchError}
                </p>
              )}
            </div>
          )}

          {/* Tab 3: Offline Manual Entry */}
          {activeTab === 'manual' && (
            <form
              onSubmit={handleManualSubmit}
              className="space-y-3.5 bg-surface p-4 sm:p-5 rounded-xl border border-edge shadow-2xs text-xs"
            >
              {manualError && (
                <p role="alert" className="text-xs text-danger font-medium">
                  {manualError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Book Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Title"
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Authors (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={manualAuthors}
                    onChange={(e) => setManualAuthors(e.target.value)}
                    placeholder="Author name"
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    ISBN (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualIsbn}
                    onChange={(e) => setManualIsbn(e.target.value)}
                    placeholder="978…"
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge font-mono text-base sm:text-xs text-ink placeholder:text-ink-muted"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Format
                  </label>
                  <select
                    value={manualFormat}
                    onChange={(e) => setManualFormat(e.target.value as BookFormat)}
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge font-semibold text-base sm:text-xs text-ink"
                  >
                    <option value="hardcover">Hardcover</option>
                    <option value="board-book">Board Book</option>
                    <option value="paperback">Paperback</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Reading Stage
                  </label>
                  <select
                    value={manualStage}
                    onChange={(e) => setManualStage(e.target.value as ReadingStage)}
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge font-semibold text-base sm:text-xs text-ink"
                  >
                    <option value="board-toddler">Board Book (0–3)</option>
                    <option value="picture-book">Picture Book (3–6)</option>
                    <option value="early-reader">Early Reader (5–8)</option>
                    <option value="chapter-book">Chapter Book (7–12)</option>
                    <option value="middle-grade">Middle Grade (9–12)</option>
                    <option value="teen-ya">Teen / YA (13–17)</option>
                    <option value="adult">Adult Reader (18+)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-ink-secondary mb-1">
                      Min Age
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={manualAgeMin}
                      onChange={(e) => setManualAgeMin(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs font-mono-tabular text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-ink-secondary mb-1">
                      Max Age
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={manualAgeMax}
                      onChange={(e) => setManualAgeMax(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs font-mono-tabular text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Published Year
                  </label>
                  <input
                    type="number"
                    value={manualYear}
                    onChange={(e) => setManualYear(e.target.value)}
                    placeholder="e.g. 2021"
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs font-mono-tabular text-ink placeholder:text-ink-muted"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Page Count
                  </label>
                  <input
                    type="number"
                    value={manualPages}
                    onChange={(e) => setManualPages(e.target.value)}
                    placeholder="e.g. 32"
                    className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs font-mono-tabular text-ink placeholder:text-ink-muted"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1">
                  Language (Optional, multi-select supported)
                </label>
                <input
                  type="text"
                  value={manualLanguage}
                  onChange={(e) => setManualLanguage(e.target.value)}
                  placeholder="e.g. English, Spanish"
                  className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {LANGUAGE_SUGGESTIONS.map((lang) => {
                    const selected = normalizeBookLanguageList(manualLanguage);
                    const langNorm = normalizeBookLanguage(lang);
                    const active = selected.includes(langNorm);
                    return (
                      <button
                        key={lang}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const next = active
                            ? selected.filter((item) => item !== langNorm)
                            : [...selected, langNorm];
                          setManualLanguage(formatBookLanguage(next.join(', ')));
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-fg'
                            : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary'
                        }`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={manualTags}
                  onChange={(e) => setManualTags(e.target.value)}
                  placeholder="e.g. bedtime, animals, rhyming"
                  className="w-full h-11 px-3 rounded-lg bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Icon name="plus" className="w-4 h-4" />
                <span>Save Book to Library</span>
              </button>
            </form>
          )}
        </div>

        {/* Right Contextual Workbench Column */}
        <aside className="lg:col-span-5 space-y-4 min-w-0">
          {activeTab === 'scanner' && (
            <div className="space-y-4">
              {/* Editorial Quick Alternative Card */}
              <div className="rounded-xl bg-surface-elevated border border-edge p-5 space-y-3 shadow-2xs">
                <div className="flex items-center gap-2 text-ink">
                  <span className="w-7 h-7 rounded-lg bg-surface border border-edge flex items-center justify-center text-primary">
                    <Icon name="search" className="w-4 h-4" />
                  </span>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Prefer Typing or Pasting?
                  </h2>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  You can also look up any edition by title, author, or printed ISBN across online metadata providers.
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectTab('search')}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-surface hover:bg-surface-subtle border border-edge text-xs font-semibold text-ink inline-flex items-center gap-2 transition-colors shadow-2xs cursor-pointer"
                >
                  <span>Search &amp; ISBN</span>
                  <Icon name="arrowRight" className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="rounded-xl bg-surface border border-edge shadow-2xs p-5 space-y-3">
                <h2 className="font-display text-lg font-semibold text-ink">
                  Optical Scan Guide
                </h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {activeMode.tip}
                </p>
                <div className="divide-y divide-edge-subtle text-xs">
                  {(['barcode', 'isbn-ocr', 'cover'] as ScanMode[]).map((modeKey) => (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => handleSwitchGuide(modeKey)}
                      className={`w-full py-2.5 first:pt-1 last:pb-0 text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                        scanMode === modeKey
                          ? 'text-primary font-semibold'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <span>{SCAN_MODES[modeKey].label}</span>
                      <span className="text-[11px] opacity-80 text-right">
                        {SCAN_MODES[modeKey].caption}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {scannerState.support && (
                <div className="hidden lg:block rounded-xl bg-surface border border-edge shadow-2xs p-5 space-y-2 text-xs text-ink-secondary">
                  <p className="font-semibold text-ink">
                    Scanner Engine Diagnostics
                  </p>
                  <p>
                    Camera API:{' '}
                    <strong className="text-ink">
                      {scannerState.support.cameraApi ? 'Available' : 'Fallback to Upload'}
                    </strong>{' '}
                    · Barcode:{' '}
                    <strong className="text-ink">
                      {scannerState.support.barcodeEngineLabel}
                    </strong>{' '}
                    · OCR:{' '}
                    <strong className="text-ink">
                      {scannerState.support.webAssembly ? 'Tesseract WASM Ready' : 'Unavailable'}
                    </strong>
                  </p>
                  <p className="text-[11px] leading-relaxed text-ink-muted">
                    Chrome/Android use hardware <code>BarcodeDetector</code>; iOS Safari, Firefox,
                    and desktop browsers fall back to pure-JS ZXing + Tesseract WebAssembly OCR.
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-3">
              {isSearching ? (
                <div className="rounded-xl bg-surface border border-edge shadow-2xs p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-5 w-40 rounded-md animate-pulse bg-surface-elevated" />
                    <div className="h-4 w-24 rounded-md animate-pulse bg-surface-elevated" />
                  </div>
                  <SearchResultsSkeleton rows={4} />
                </div>
              ) : searchCandidates.length > 0 ? (
                <div className="rounded-xl bg-surface border border-edge shadow-2xs p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-lg text-ink">
                      Matching Books ({searchCandidates.length})
                    </h2>
                    <span className="text-[11px] text-ink-secondary">
                      {isOffline ? 'Offline Bunko catalog · Tap Add Book' : 'Tap Add Book to customize'}
                    </span>
                  </div>

                  {isOffline && (
                    <div className="rounded-lg border border-edge bg-surface-subtle p-2.5 flex items-start gap-2 text-xs text-ink-secondary">
                      <Icon name="info" className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                      <span>
                        Showing results from your saved Bunko catalog while offline. External providers are unavailable.
                      </span>
                    </div>
                  )}

                  <div className="divide-y divide-edge-subtle max-h-[60vh] overflow-y-auto pr-1">
                    {searchCandidates.map((cand, i) => {
                      const pseudoBook = {
                        ...cand,
                        id: `cand_${i}`,
                        addedAt: '',
                      };
                      return (
                        <article
                          key={`${cand.isbn13 || cand.title}-${i}`}
                          className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <BookCover
                              book={pseudoBook as any}
                              size="sm"
                              aspectRatio={state.settings?.coverAspectRatio || 'square'}
                            />
                            <div className="min-w-0">
                              <h3 className="font-display font-semibold text-base text-ink leading-snug">
                                {cand.title}
                              </h3>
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
                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-secondary mt-1">
                                    {metaParts.map((part, idx) => (
                                      <React.Fragment key={`${part.kind}-${part.text}-${idx}`}>
                                        {idx > 0 && <span aria-hidden="true">·</span>}
                                        <span
                                          className={
                                            part.kind === 'year'
                                              ? 'font-mono-tabular'
                                              : part.kind === 'lang'
                                                ? 'font-medium text-ink'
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

                          <button
                            type="button"
                            onClick={() => setFoundCandidate(cand)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg font-semibold text-xs shrink-0 transition-colors cursor-pointer"
                          >
                            Add Book
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-surface border border-edge p-4 space-y-2.5">
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Catalog Lookup Tips
                  </h2>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Type an exact 10- or 13-digit ISBN to pull the specific edition directly, or search by title and author across Google Books &amp; Open Library.
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Active providers:{' '}
                    <span className="font-semibold text-ink-secondary">
                      {(state.settings?.enabledMetadataProviders || ['google-books', 'open-library']).join(' · ')}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'manual' && (
            <div className="rounded-xl bg-surface border border-edge p-4 space-y-3">
              <h2 className="font-display text-lg font-semibold text-ink">
                Offline Entry Notes
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Great for handmade books, vintage titles, or offline logging. Age range and reading stage automatically default to{' '}
                <strong className="text-ink">
                  {activeProfile?.name || 'your active reader'}
                </strong>
                .
              </p>
              <button
                type="button"
                onClick={() => handleSelectTab('search')}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink transition-colors cursor-pointer"
              >
                Try Online Search Instead
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Full-Screen Native Camera Barcode Scanner Overlay */}
      <NativeBarcodeScannerModal
        isOpen={isNativeScannerOpen}
        initialMode={scanMode}
        prewarmedStreamPromise={prewarmedStreamPromise}
        onDetectedIsbn={(isbn13) => {
          setIsNativeScannerOpen(false);
          setPrewarmedStreamPromise(null);
          executeIsbnLookup(isbn13);
        }}
        onDetectedTitle={(titleQuery) => {
          setIsNativeScannerOpen(false);
          setPrewarmedStreamPromise(null);
          setSearchQuery(titleQuery);
          setActiveTab('search');
          executeUnifiedSearch(titleQuery, '');
        }}
        onClose={() => {
          setIsNativeScannerOpen(false);
          setPrewarmedStreamPromise(null);
        }}
      />

      {/* Found Book Bottom Sheet */}
      <FoundBookSheet
        candidate={foundCandidate}
        isOpen={Boolean(foundCandidate)}
        onAddOwned={(cand, opts) => handleAddCandidate(cand, 'owned', opts)}
        onAddWishlist={(cand, opts) => handleAddCandidate(cand, 'wishlist', opts)}
        onAddInterested={(cand, opts) => handleAddCandidate(cand, 'interested', opts)}
        onRescan={() => {
          setFoundCandidate(null);
          handleResetScanner();
          setActiveTab('scanner');
        }}
        onEditManual={(cand) => {
          setManualTitle(cand.title);
          setManualAuthors(cand.authors.join(', '));
          setManualIsbn(cand.isbn13 || cand.isbn10 || '');
          setManualYear(cand.publishedYear ? String(cand.publishedYear) : '');
          setManualPages(cand.pageCount ? String(cand.pageCount) : '');
          setManualFormat(cand.format || 'hardcover');
          setManualLanguage(formatBookLanguage(cand.language));
          setManualAgeMin(String(cand.ageMin || 2));
          setManualAgeMax(String(cand.ageMax || 6));
          setFoundCandidate(null);
          setActiveTab('manual');
        }}
        onClose={() => setFoundCandidate(null)}
      />
    </div>
  );
};
