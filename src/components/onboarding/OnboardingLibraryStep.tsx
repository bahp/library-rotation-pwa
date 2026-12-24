import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { ProviderAttribution } from '../common/ProviderAttribution.js';
import { BookCover } from '../common/BookCover.js';
import { FoundBookSheet } from '../modals/FoundBookSheet.js';
import { NativeBarcodeScannerModal } from '../scan/NativeBarcodeScannerModal.js';
import { SearchResultsSkeleton } from '../common/SkeletonLoaders.js';
import { parseUnifiedCatalogQuery } from '../../features/catalog/query-parser.js';
import { catalogBookRecordToCandidate } from '../../features/catalog/catalog-loader.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { resolveEffectiveBookSearchLanguages } from '../../config/index.js';
import type { BookCandidate } from '../../features/catalog/normalizer.js';
import type {
  BookCondition,
  BookFormat,
  ReadingStage,
} from '../../types/models.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  formatBookLanguage,
  getEffectiveProfileAge,
} from '../../types/models.js';
import { acquireCameraStream } from '../../features/scan/camera-access.js';

type ActiveSheet = 'none' | 'search' | 'manual';

interface OnboardingLibraryStepProps {
  primaryProfileId?: string;
}

export const OnboardingLibraryStep: React.FC<OnboardingLibraryStepProps> = ({
  primaryProfileId,
}) => {
  const { state, catalogBooks, store, catalogService, pwaStatus, activeProfile, setInspectedBookId, t } =
    useApp();

  const isOffline = !pwaStatus.isOnline;

  const [activeSheet, setActiveSheet] = useState<ActiveSheet>('none');
  const [isNativeScannerOpen, setIsNativeScannerOpen] = useState(false);
  const [prewarmedStreamPromise, setPrewarmedStreamPromise] =
    useState<Promise<MediaStream> | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchAuthor, setSearchAuthor] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [pendingIsbn, setPendingIsbn] = useState('');
  const [notFoundIsbn, setNotFoundIsbn] = useState('');
  const [searchCandidates, setSearchCandidates] = useState<BookCandidate[]>([]);
  const [searchError, setSearchError] = useState('');
  const [openingCandidateKey, setOpeningCandidateKey] = useState('');

  // Manual book state
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualIsbn, setManualIsbn] = useState('');
  const [manualFormat, setManualFormat] = useState<BookFormat>('hardcover');
  const [manualCategory, setManualCategory] = useState('picture-book');
  const [manualStage, setManualStage] = useState<ReadingStage>(
    activeProfile?.readingStage || 'picture-book'
  );
  const [manualLoved, setManualLoved] = useState(false);
  const [manualAlreadyRead, setManualAlreadyRead] = useState(false);
  const [manualError, setManualError] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Starter collection & Owned Books tray state
  const [importingSample, setImportingSample] = useState(false);
  const [starterProgress, setStarterProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [starterImported, setStarterImported] = useState(false);
  const [starterBanner, setStarterBanner] = useState('');
  const [showAllAddedBooks, setShowAllAddedBooks] = useState(false);
  const [ownedViewMode, setOwnedViewMode] = useState<'grid' | 'list'>('grid');
  const [newlyAddedIds, setNewlyAddedIds] = useState<string[]>([]);
  const [markingProfileId, setMarkingProfileId] = useState<string>(
    primaryProfileId || activeProfile?.id || ''
  );

  // Found book sheet
  const [foundCandidate, setFoundCandidate] = useState<BookCandidate | null>(null);
  const [lastScanViaModal, setLastScanViaModal] = useState(false);

  useEffect(() => {
    const fallbackId = primaryProfileId || activeProfile?.id || state.profiles[0]?.id || '';
    if (!markingProfileId && fallbackId) {
      setMarkingProfileId(fallbackId);
    }
  }, [primaryProfileId, activeProfile?.id, state.profiles, markingProfileId]);

  useBodyScrollLock(activeSheet !== 'none');

  const readerAges = useMemo(
    () => state.profiles.map((p) => getEffectiveProfileAge(p)),
    [state.profiles]
  );

  const starterSublabel = useMemo(() => {
    if (importingSample && starterProgress) {
      return t('onboarding.starterAddingProgress', {
        current: starterProgress.current,
        total: starterProgress.total,
      });
    }
    if (starterImported) return 'Added to library';
    if (readerAges.length === 0) return 'Curated classics';
    const minAge = Math.min(...readerAges);
    const maxAge = Math.max(...readerAges);
    if (maxAge <= 3) return 'Board & toddler picks';
    if (minAge >= 13) return 'Teen & adult picks';
    if (minAge >= 9) return 'Chapter & middle grade';
    return minAge === maxAge
      ? `Tailored for age ${minAge}`
      : `Tailored for ages ${minAge}–${maxAge}`;
  }, [readerAges, starterImported, importingSample, starterProgress, t]);

  const ownedBooks = useMemo(
    () =>
      state.books.filter(
        (b) => !b.collectionStatus || b.collectionStatus === 'owned'
      ),
    [state.books]
  );

  const newlyAddedSet = useMemo(() => new Set(newlyAddedIds), [newlyAddedIds]);

  useEffect(() => {
    if (activeSheet === 'search') {
      const timer = window.setTimeout(() => {
        document.getElementById('onboarding-sheet-search-query')?.focus();
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [activeSheet]);

  useEffect(() => {
    if (activeSheet === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !foundCandidate) {
        setActiveSheet('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, foundCandidate]);

  const executeIsbnLookup = async (isbn: string) => {
    setIsSearching(true);
    setPendingIsbn(isbn);
    setNotFoundIsbn('');
    setSearchError('');

    try {
      const catalogHits = await store.lookupCanonicalCatalog(isbn, { limit: 1 });
      if (catalogHits.length > 0) {
        setFoundCandidate(catalogHits[0]);
        return;
      }

      if (isOffline) {
        setNotFoundIsbn(isbn);
        setSearchError(
          `No internet connection — ISBN ${isbn} was not found in your offline catalog and external providers are unavailable. You can add it manually.`
        );
        return;
      }

      const res = await catalogService.lookupByIsbn(isbn, {
        retainRaw: state.settings?.retainRawProviderPayloads,
        enabledProviderIds: state.settings?.enabledMetadataProviders,
      });

      if (res.candidate) {
        setFoundCandidate(res.candidate);
      } else {
        setNotFoundIsbn(isbn);
        setSearchError(`No catalog match found for ISBN ${isbn}. You can add it manually.`);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSearching(false);
      setPendingIsbn('');
    }
  };

  const executeUnifiedSearch = async (rawQuery: string, rawAuthor: string) => {
    const parsed = parseUnifiedCatalogQuery(rawQuery, rawAuthor);
    if (parsed.mode === 'empty') {
      setSearchError('Enter a book title, author, or ISBN to search.');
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
    setSearchError('');
    setNotFoundIsbn('');

    const localQuery = [parsed.query, parsed.author].filter(Boolean).join(' ').trim();
    const localCatalogHits = await store.lookupCanonicalCatalog(localQuery, { limit: 8 });
    setSearchCandidates(localCatalogHits);

    if (isOffline) {
      setIsSearching(false);
      if (localCatalogHits.length === 0) {
        setSearchError(
          'No internet connection — no matches in your offline Bunko catalog, and external providers are unavailable.'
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
          preferredLanguages: resolveEffectiveBookSearchLanguages(
            state.settings?.searchLanguages,
            state.settings?.language
          ),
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
      if (combined.length === 0) {
        setSearchError('No matching titles found. Try fewer words or add manually.');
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
    if (savingManual) return;
    setManualError('');
    if (!manualTitle.trim()) {
      setManualError('Book title is required.');
      return;
    }
    setSavingManual(true);
    try {
      const targetOwner = primaryProfileId || activeProfile?.id || '';
      const baseAge = activeProfile?.age ?? 4;
      const stageAgeMap: Record<ReadingStage, [number, number]> = {
        'board-toddler': [0, 3],
        'picture-book': [2, 6],
        'early-reader': [5, 8],
        'chapter-book': [7, 11],
        'middle-grade': [9, 13],
        'teen-ya': [13, 18],
        adult: [18, 99],
      };
      const [ageMin, ageMax] = stageAgeMap[manualStage] || [Math.max(1, baseAge - 1), baseAge + 2];

      const addedBook = await store.addManualBook({
        title: manualTitle.trim(),
        authors: manualAuthors
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        isbn: manualIsbn.trim() || undefined,
        format: manualFormat,
        readingStage: manualStage,
        ageMin,
        ageMax,
        loved: manualLoved,
        tags: manualCategory ? [manualCategory] : [],
        owners: targetOwner ? [targetOwner, 'shared'] : ['shared'],
      });
      if (addedBook?.id) {
        setNewlyAddedIds((prev) => [addedBook.id, ...prev]);
      }
      if (manualAlreadyRead && addedBook?.id) {
        await store.setProfileBookReadingStatus(
          markingProfileId || targetOwner || activeProfile?.id,
          addedBook.id,
          'read'
        );
      }
      setManualTitle('');
      setManualAuthors('');
      setManualIsbn('');
      setManualLoved(false);
      setManualAlreadyRead(false);
      setActiveSheet('none');
      setStarterBanner(`Added “${manualTitle.trim()}” to your library.`);
      store.notify('Book added to your library!', 'success');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingManual(false);
    }
  };

  const handleImportStarterCollection = async () => {
    if (importingSample) return;
    setImportingSample(true);
    setStarterBanner('');
    setStarterProgress({ current: 0, total: 6, title: '' });
    try {
      const targetProfileId = primaryProfileId || activeProfile?.id || '';
      const records =
        catalogBooks.length > 0 ? catalogBooks : await store.getCanonicalCatalogBooks();

      if (records.length === 0) {
        setStarterProgress(null);
        store.notify(
          'No catalog titles available offline right now—scan a barcode or search to add books.',
          'info'
        );
        return;
      }

      const existingIsbns = new Set(
        state.books
          .map((b) => b.isbn13)
          .filter((isbn): isbn is string => typeof isbn === 'string' && isbn.length > 0)
      );
      const existingTitles = new Set(state.books.map((b) => b.title.trim().toLowerCase()));

      let matched = records;
      if (readerAges.length > 0) {
        const minReaderAge = Math.min(...readerAges);
        const maxReaderAge = Math.max(...readerAges);
        const ageFiltered = records.filter((rec) => {
          const recMin = typeof rec.age_min === 'number' ? rec.age_min : null;
          const recMax = typeof rec.age_max === 'number' ? rec.age_max : null;
          if (recMin === null && recMax === null) return true;
          if (recMin !== null && recMin > maxReaderAge + 2) return false;
          if (recMax !== null && recMax < minReaderAge - 1) return false;
          return true;
        });
        if (ageFiltered.length > 0) matched = ageFiltered;
      }

      const available = matched.filter(
        (rec) =>
          (!rec.isbn_13 || !existingIsbns.has(rec.isbn_13)) &&
          !existingTitles.has(rec.title.trim().toLowerCase())
      );
      const picks = available.slice(0, 6);
      const addedIds: string[] = [];

      for (let i = 0; i < picks.length; i++) {
        const rec = picks[i];
        setStarterProgress({ current: i + 1, total: picks.length, title: rec.title });
        // Yield a tick so the progress bar paints immediately between writes
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        const candidate = catalogBookRecordToCandidate(rec);
        const saved = await store.addBookFromCandidate(candidate, {
          collectionStatus: 'owned',
          condition: 'good',
          owners: targetProfileId ? [targetProfileId, 'shared'] : ['shared'],
        });
        if (saved?.id) addedIds.push(saved.id);
      }

      if (addedIds.length > 0) {
        setNewlyAddedIds((prev) => [...addedIds, ...prev]);
      }
      setStarterImported(true);
      if (picks.length > 0) {
        const msg = t('onboarding.starterDoneBanner', { count: addedIds.length });
        setStarterBanner(msg);
        store.notify(msg, 'success');
      } else {
        setStarterBanner('Starter catalog books are already in your library.');
        store.notify('Starter catalog books are already in your library.', 'info');
      }
    } finally {
      setStarterProgress(null);
      setImportingSample(false);
    }
  };

  const handleAddCandidate = async (
    candidate: BookCandidate,
    status: 'owned' | 'wishlist',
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
    const defaultOwners =
      primaryProfileId || activeProfile?.id
        ? [primaryProfileId || activeProfile!.id, 'shared']
        : ['shared'];
    const targetReaderId = markingProfileId || primaryProfileId || activeProfile?.id;
    const saved = await store.addBookFromCandidate(candidate, {
      collectionStatus: status,
      condition: opts?.condition || 'good',
      owners: opts?.owners || defaultOwners,
      loved: opts?.loved || false,
      alreadyRead: status === 'owned' ? Boolean(opts?.alreadyRead) : false,
      readByProfileId: targetReaderId,
      dominantColor: opts?.dominantColor,
      dominantColorSwatches: opts?.dominantColorSwatches,
      dominantColorMode: opts?.dominantColorMode,
    });
    if (saved?.id && status === 'owned') {
      setNewlyAddedIds((prev) => [saved.id, ...prev]);
    }
    setOpeningCandidateKey('');
    setFoundCandidate(null);
    setActiveSheet('none');
    setStarterBanner(`Added “${candidate.title}” to ${status === 'owned' ? 'your library' : 'Wishlist'}.`);
    store.notify(
      `Added "${candidate.title}" to ${status === 'owned' ? 'Library' : 'Wishlist'}`,
      'success'
    );
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* 4-Option Equal-Weight Action Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* 1. Scan Barcode (Primary Highlight) */}
        <button
          type="button"
          data-action="onboarding-open-scanner"
          onClick={() => {
            setNotFoundIsbn('');
            setSearchError('');
            setLastScanViaModal(true);
            setPrewarmedStreamPromise(acquireCameraStream('environment'));
            setIsNativeScannerOpen(true);
          }}
          className="min-h-[88px] sm:min-h-[104px] p-3.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-primary-fg text-left flex flex-col justify-between gap-2 shadow-sm transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-8 h-8 rounded-lg bg-overlay-tint flex items-center justify-center">
              <Icon name="scan" className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
              Fastest
            </span>
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight">Scan Barcode</p>
            <p className="text-[11px] opacity-80 mt-0.5 leading-tight">Camera ISBN scan</p>
          </div>
        </button>

        {/* 2. Search Title */}
        <button
          type="button"
          data-action="onboarding-open-search"
          onClick={() => {
            setLastScanViaModal(false);
            setSearchError('');
            setActiveSheet('search');
          }}
          className="min-h-[88px] sm:min-h-[104px] p-3.5 rounded-xl bg-surface hover:bg-surface-elevated active:scale-[0.98] border border-edge text-ink text-left flex flex-col justify-between gap-2 shadow-2xs transition-all cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-surface-subtle border border-edge text-primary flex items-center justify-center">
            <Icon name="search" className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold leading-tight">Search Title</p>
            <p className="text-[11px] text-ink-secondary mt-0.5 leading-tight">
              Title or author
            </p>
          </div>
        </button>

        {/* 3. Add Manually */}
        <button
          type="button"
          data-action="onboarding-open-manual"
          onClick={() => {
            setManualError('');
            setActiveSheet('manual');
          }}
          className="min-h-[88px] sm:min-h-[104px] p-3.5 rounded-xl bg-surface hover:bg-surface-elevated active:scale-[0.98] border border-edge text-ink text-left flex flex-col justify-between gap-2 shadow-2xs transition-all cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-surface-subtle border border-edge text-primary flex items-center justify-center">
            <Icon name="edit" className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold leading-tight">Add Manually</p>
            <p className="text-[11px] text-ink-secondary mt-0.5 leading-tight">
              Title &amp; category
            </p>
          </div>
        </button>

        {/* 4. Starter Collection */}
        <button
          type="button"
          data-action="onboarding-starter-collection"
          disabled={importingSample}
          onClick={handleImportStarterCollection}
          className={`min-h-[88px] sm:min-h-[104px] p-3.5 rounded-xl border text-left flex flex-col justify-between gap-2 shadow-2xs transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60 ${
            starterImported
              ? 'bg-surface-elevated border-secondary text-ink'
              : 'bg-surface hover:bg-surface-elevated border-edge text-ink'
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-8 h-8 rounded-lg bg-surface-subtle border border-edge text-accent flex items-center justify-center">
              <Icon
                name={importingSample ? 'refresh' : starterImported ? 'check' : 'sparkles'}
                className={`w-4 h-4 ${importingSample ? 'animate-spin' : ''}`}
              />
            </span>
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight">
              {importingSample ? 'Adding books…' : 'Starter Collection'}
            </p>
            <p className="text-[11px] text-ink-secondary mt-0.5 leading-tight line-clamp-1">
              {starterSublabel}
            </p>
          </div>
        </button>
      </div>

      {/* Starter Collection Live Progress Bar */}
      {importingSample && starterProgress && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl bg-surface border border-primary/40 p-3.5 space-y-2 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink inline-flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
              <span className="truncate">
                {starterProgress.title
                  ? t('onboarding.starterAddingBook', { title: starterProgress.title })
                  : t('onboarding.starterAddingProgress', {
                      current: starterProgress.current,
                      total: starterProgress.total,
                    })}
              </span>
            </span>
            <span className="font-mono-tabular text-[11px] font-semibold text-primary shrink-0">
              {starterProgress.current}/{starterProgress.total}
            </span>
          </div>
          <div className="h-2 rounded-full lr-progress-track overflow-hidden">
            <div
              className="h-full rounded-full lr-progress-fill transition-all duration-200"
              style={{
                width: `${
                  starterProgress.total > 0
                    ? Math.min(100, Math.round((starterProgress.current / starterProgress.total) * 100))
                    : 15
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Confirmation Banner after adding book(s) */}
      {!importingSample && starterBanner && (
        <div
          role="status"
          className="rounded-xl bg-surface-elevated border border-primary/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-ink"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Icon name="checkCircle" className="w-4 h-4 text-primary shrink-0" />
            <span className="truncate">{starterBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setStarterBanner('')}
            aria-label="Dismiss message"
            className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live ISBN Lookup Status / Not Found Recovery */}
      {isSearching && pendingIsbn && (
        <div className="rounded-xl bg-surface border border-edge px-4 py-3 flex items-center gap-3 text-xs font-medium text-ink">
          <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
          <span>Looking up ISBN {pendingIsbn}…</span>
        </div>
      )}

      {notFoundIsbn && !isSearching && (
        <div className="rounded-xl bg-surface-elevated border border-accent/45 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-ink truncate">
            ISBN {notFoundIsbn} not found in online catalog.
          </span>
          <button
            type="button"
            onClick={() => {
              setManualIsbn(notFoundIsbn);
              setNotFoundIsbn('');
              setActiveSheet('manual');
            }}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add Manually
          </button>
        </div>
      )}

      {/* Owned Books in Your Library — Spacious Grid/List with Quick Read & Love Controls */}
      {(() => {
        const targetReader =
          state.profiles.find((p) => p.id === markingProfileId) ||
          activeProfile ||
          state.profiles[0] ||
          null;
        const readSet = new Set(targetReader?.readHistoryBookIds || []);
        const readCount = ownedBooks.filter((b) => readSet.has(b.id)).length;
        const lovedCount = ownedBooks.filter((b) => b.loved).length;
        const hasExistingBeforeSession =
          ownedBooks.length > 0 && ownedBooks.some((b) => !newlyAddedSet.has(b.id));
        const visibleBooks = showAllAddedBooks ? ownedBooks : ownedBooks.slice(0, 8);

        return (
          <div className="rounded-xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-ink">
                    {t('onboarding.libraryOwnedHeading')}
                  </h2>
                  <span className="text-xs font-mono-tabular font-semibold text-primary">
                    {ownedBooks.length} {ownedBooks.length === 1 ? 'book' : 'books'}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {t('onboarding.libraryOwnedSubtitle')}
                  {ownedBooks.length > 0 && ` · ${readCount} read · ${lovedCount} loved`}
                </p>
              </div>

              {ownedBooks.length > 0 && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-edge shrink-0">
                  <button
                    type="button"
                    aria-pressed={ownedViewMode === 'grid'}
                    onClick={() => setOwnedViewMode('grid')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      ownedViewMode === 'grid'
                        ? 'bg-primary text-primary-fg shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Icon name="grid" className="w-3.5 h-3.5" />
                    <span>{t('onboarding.starterGridLabel')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={ownedViewMode === 'list'}
                    onClick={() => setOwnedViewMode('list')}
                    className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      ownedViewMode === 'list'
                        ? 'bg-primary text-primary-fg shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Icon name="list" className="w-3.5 h-3.5" />
                    <span>{t('onboarding.starterListLabel')}</span>
                  </button>
                </div>
              )}
            </div>

            {ownedBooks.length > 0 && state.profiles.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-secondary">Marking read for:</span>
                {state.profiles.map((p) => {
                  const selected = (targetReader?.id || '') === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setMarkingProfileId(p.id)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                        selected
                          ? 'bg-primary text-primary-fg shadow-2xs'
                          : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            )}

            {ownedBooks.length === 0 ? (
              <div className="py-5 text-center rounded-xl bg-surface-subtle/50 border border-dashed border-edge px-3">
                <p className="text-xs sm:text-sm text-ink-secondary">
                  No books in your library yet. Scan a barcode, search titles, or tap Starter Collection above.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className={
                    ownedViewMode === 'grid'
                      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3'
                      : 'space-y-2'
                  }
                >
                  {visibleBooks.map((b) => {
                    const isRead = readSet.has(b.id);
                    const isLoved = Boolean(b.loved);
                    const isNew = newlyAddedSet.has(b.id);

                    if (ownedViewMode === 'list') {
                      return (
                        <div
                          key={b.id}
                          className="rounded-xl bg-surface-subtle/60 border border-edge-subtle p-2.5 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => setInspectedBookId(b.id)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="w-11 aspect-[3/4] rounded-md overflow-hidden shrink-0 border border-edge-subtle bg-surface">
                              <BookCover
                                book={b}
                                size="sm"
                                aspectRatio="portrait"
                                showBadges={false}
                                hideRotationAdorno={true}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">{b.title}</p>
                              <p className="text-xs text-ink-secondary truncate">
                                {b.authors?.[0] || 'Unknown author'}
                              </p>
                              {hasExistingBeforeSession && (
                                <span className="inline-block mt-0.5 text-[10px] font-medium text-ink-muted">
                                  {isNew
                                    ? t('onboarding.libraryAddedNowBadge')
                                    : t('onboarding.libraryExistingBadge')}
                                </span>
                              )}
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              data-action="onboarding-toggle-read"
                              data-book-id={b.id}
                              aria-pressed={isRead}
                              onClick={() =>
                                void store.setProfileBookReadingStatus(
                                  targetReader?.id,
                                  b.id,
                                  isRead ? 'to-read' : 'read'
                                )
                              }
                              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                                isRead
                                  ? 'bg-success/15 border-success/40 text-success'
                                  : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                              }`}
                            >
                              <Icon name={isRead ? 'checkCircle' : 'check'} className="w-3.5 h-3.5" />
                              <span>{t('onboarding.starterReadLabel')}</span>
                            </button>
                            <button
                              type="button"
                              data-action="onboarding-toggle-loved"
                              data-book-id={b.id}
                              aria-pressed={isLoved}
                              onClick={() => void store.toggleBookLoved(b.id)}
                              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                                isLoved
                                  ? 'bg-loved border-loved text-loved-fg shadow-2xs'
                                  : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-loved'
                              }`}
                            >
                              <Icon name={isLoved ? 'heartFilled' : 'heart'} className="w-3.5 h-3.5" />
                              <span>{isLoved ? t('onboarding.starterLovedLabel') : t('onboarding.starterLoveLabel')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={b.id}
                        className="rounded-xl bg-surface-subtle/60 border border-edge-subtle p-2.5 flex flex-col justify-between gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => setInspectedBookId(b.id)}
                          title={`Inspect ${b.title}`}
                          className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-primary rounded-lg space-y-2"
                        >
                          <div className="w-full aspect-[3/4] max-h-[156px] mx-auto rounded-lg overflow-hidden border border-edge-subtle bg-surface flex items-center justify-center">
                            <BookCover
                              book={b}
                              size="grid"
                              aspectRatio="portrait"
                              showBadges={false}
                              hideRotationAdorno={true}
                              noShadow
                              className="w-full h-full"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink leading-snug line-clamp-2">
                              {b.title}
                            </p>
                            {hasExistingBeforeSession && (
                              <p className="text-[10px] text-ink-muted mt-0.5 truncate">
                                {isNew
                                  ? t('onboarding.libraryAddedNowBadge')
                                  : t('onboarding.libraryExistingBadge')}
                              </p>
                            )}
                          </div>
                        </button>

                        {/* Bigger 1-Tap Read & Love toggles */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-action="onboarding-toggle-read"
                            data-book-id={b.id}
                            aria-pressed={isRead ? 'true' : 'false'}
                            aria-label={
                              isRead
                                ? `Unmark ${b.title} as already read`
                                : `Mark ${b.title} as already read`
                            }
                            onClick={() =>
                              void store.setProfileBookReadingStatus(
                                targetReader?.id,
                                b.id,
                                isRead ? 'to-read' : 'read'
                              )
                            }
                            className={`min-h-[38px] px-1.5 rounded-lg flex items-center justify-center gap-1 border text-[11px] font-semibold transition-all active:scale-95 cursor-pointer ${
                              isRead
                                ? 'bg-success/15 border-success/40 text-success'
                                : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
                            }`}
                          >
                            <Icon name={isRead ? 'checkCircle' : 'check'} className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('onboarding.starterReadLabel')}</span>
                          </button>

                          <button
                            type="button"
                            data-action="onboarding-toggle-loved"
                            data-book-id={b.id}
                            aria-pressed={isLoved ? 'true' : 'false'}
                            aria-label={
                              isLoved
                                ? `Remove ${b.title} from favorites`
                                : `Mark ${b.title} as favorite`
                            }
                            onClick={() => void store.toggleBookLoved(b.id)}
                            className={`min-h-[38px] px-1.5 rounded-lg flex items-center justify-center gap-1 border text-[11px] font-semibold transition-all active:scale-95 cursor-pointer ${
                              isLoved
                                ? 'bg-loved border-loved text-loved-fg shadow-2xs'
                                : 'bg-surface hover:bg-surface-elevated border-edge text-ink-secondary hover:text-loved'
                            }`}
                          >
                            <Icon name={isLoved ? 'heartFilled' : 'heart'} className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('onboarding.starterLoveLabel')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {ownedBooks.length > 8 && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllAddedBooks((prev) => !prev)}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-primary cursor-pointer transition-colors"
                    >
                      {showAllAddedBooks
                        ? 'Show fewer'
                        : `Show all ${ownedBooks.length} books`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Modal Sheet: Search Title / Author (Google Books + Open Library) */}
      {activeSheet === 'search' && (
        <div
          className="sheet-backdrop fixed inset-0 z-40 bg-scrim backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 text-left"
          role="dialog"
          aria-modal="true"
          aria-label="Search book title or author"
          onClick={() => setActiveSheet('none')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-lg h-[86dvh] sm:h-auto sm:max-h-[84vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
          >
            <div className="w-10 h-1 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden" />

            <div className="px-5 py-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
              <h2 className="font-display text-lg font-semibold text-ink">
                Search Books
              </h2>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close search"
                className="min-h-[44px] min-w-[44px] rounded-lg text-ink-secondary hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
              >
                <Icon name="close" className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  executeUnifiedSearch(searchQuery, searchAuthor);
                }}
                className="space-y-2.5"
              >
                <div>
                  <label
                    htmlFor="onboarding-sheet-search-query"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    Title or ISBN
                  </label>
                  <ClearableInput
                    id="onboarding-sheet-search-query"
                    autoFocus
                    value={searchQuery}
                    onValueChange={setSearchQuery}
                    placeholder="e.g. Where the Wild Things Are"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm text-ink focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label
                      htmlFor="onboarding-sheet-search-author"
                      className="block text-xs font-semibold text-ink mb-1"
                    >
                      Author (optional)
                    </label>
                    <ClearableInput
                      id="onboarding-sheet-search-author"
                      value={searchAuthor}
                      onValueChange={setSearchAuthor}
                      placeholder="e.g. Maurice Sendak"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-surface-subtle border border-edge text-sm text-ink focus:border-primary focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSearching}
                    className="min-h-[44px] px-5 py-2 rounded-lg bg-primary hover:bg-primary-hover active:scale-95 disabled:opacity-60 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all"
                  >
                    <Icon name="search" className="w-4 h-4" />
                    <span>{isSearching ? 'Searching…' : 'Find'}</span>
                  </button>
                </div>
              </form>

              {isOffline && (
                <div className="rounded-xl border border-edge bg-surface-subtle p-3 flex items-start gap-2.5 text-xs text-ink-secondary">
                  <Icon name="info" className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <span>
                    Offline mode — searching your saved Bunko catalog. External providers (Google Books &amp; Open Library) require an internet connection.
                  </span>
                </div>
              )}

              {searchError && (
                <p className="text-xs font-medium text-danger">{searchError}</p>
              )}

              {isSearching && <SearchResultsSkeleton rows={3} />}

              {!isSearching && searchCandidates.length > 0 && (
                <div className="divide-y divide-edge-subtle">
                  {searchCandidates.map((cand, idx) => {
                    const pseudo = { ...cand, id: `onb_cand_${idx}`, addedAt: '' };
                    return (
                      <div
                        key={`${cand.isbn13 || cand.title}-${idx}`}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <BookCover
                            book={pseudo as any}
                            size="sm"
                            aspectRatio="portrait"
                            showBadges={false}
                          />
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-base text-ink line-clamp-1">
                              {cand.title}
                            </p>
                            <p className="text-xs text-ink-secondary truncate">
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
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mt-0.5">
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
                        <button
                          type="button"
                          disabled={openingCandidateKey === cand.candidateKey}
                          onClick={() => {
                            setOpeningCandidateKey(cand.candidateKey);
                            setFoundCandidate(cand);
                            window.setTimeout(() => setOpeningCandidateKey(''), 180);
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover active:scale-95 disabled:opacity-70 text-primary-fg text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          {openingCandidateKey === cand.candidateKey && (
                            <Icon name="refresh" className="w-3.5 h-3.5 animate-spin" />
                          )}
                          <span>{openingCandidateKey === cand.candidateKey ? 'Opening…' : 'Add'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Sheet: Manual Book Entry */}
      {activeSheet === 'manual' && (
        <div
          className="sheet-backdrop fixed inset-0 z-40 bg-scrim backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 text-left"
          role="dialog"
          aria-modal="true"
          aria-label="Add book manually"
          onClick={() => setActiveSheet('none')}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
          >
            <div className="w-10 h-1 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden" />

            <div className="px-5 py-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
              <h2 className="font-display text-lg font-semibold text-ink">
                Add Book Manually
              </h2>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close manual entry"
                className="min-h-[44px] min-w-[44px] rounded-lg text-ink-secondary hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
              >
                <Icon name="close" className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
              {manualError && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {manualError}
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g. Goodnight Moon"
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                  Author
                </label>
                <input
                  type="text"
                  value={manualAuthors}
                  onChange={(e) => setManualAuthors(e.target.value)}
                  placeholder="e.g. Margaret Wise Brown"
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                    Category
                  </label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm font-medium text-ink"
                  >
                    <option value="animals">Animals</option>
                    <option value="bedtime">Bedtime</option>
                    <option value="nature">Nature</option>
                    <option value="space">Space</option>
                    <option value="science">Science</option>
                    <option value="fairy-tales">Fairy Tales</option>
                    <option value="history">History</option>
                    <option value="humor">Humor</option>
                    <option value="adventure">Adventure</option>
                    <option value="art">Art</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                    Format
                  </label>
                  <select
                    value={manualFormat}
                    onChange={(e) => setManualFormat(e.target.value as BookFormat)}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm font-medium text-ink"
                  >
                    <option value="hardcover">Hardcover</option>
                    <option value="board-book">Board Book</option>
                    <option value="paperback">Paperback</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                    Reading Stage
                  </label>
                  <select
                    value={manualStage}
                    onChange={(e) => setManualStage(e.target.value as ReadingStage)}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm font-medium text-ink"
                  >
                    <option value="board-toddler">Board Books (0–3)</option>
                    <option value="picture-book">Picture Books (3–6)</option>
                    <option value="early-reader">Early Reader (5–8)</option>
                    <option value="chapter-book">Chapter Books (7–10)</option>
                    <option value="middle-grade">Middle Grade (9–12)</option>
                    <option value="teen-ya">Teen / YA (13–17)</option>
                    <option value="adult">Adult Reader (18+)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-ink-secondary mb-1">
                    ISBN (optional)
                  </label>
                  <input
                    type="text"
                    value={manualIsbn}
                    onChange={(e) => setManualIsbn(e.target.value)}
                    placeholder="978..."
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-surface-subtle border border-edge text-sm text-ink focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  aria-pressed={manualAlreadyRead ? 'true' : 'false'}
                  onClick={() => setManualAlreadyRead((prev) => !prev)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    manualAlreadyRead
                      ? 'bg-success/14 border-success/35 text-success'
                      : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary'
                  }`}
                >
                  <Icon name={manualAlreadyRead ? 'checkCircle' : 'check'} className="w-4 h-4" />
                  <span>{manualAlreadyRead ? 'Already Read' : 'Mark Already Read'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={manualLoved ? 'true' : 'false'}
                  onClick={() => setManualLoved((prev) => !prev)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    manualLoved
                      ? 'bg-loved border-loved text-loved-fg shadow-2xs'
                      : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary'
                  }`}
                >
                  <Icon name={manualLoved ? 'heartFilled' : 'heart'} className="w-4 h-4" />
                  <span>{manualLoved ? 'Favorite' : 'Mark Favorite'}</span>
                </button>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingManual}
                  className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-primary hover:bg-primary-hover active:scale-[0.98] disabled:opacity-65 text-primary-fg font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Icon
                    name={savingManual ? 'refresh' : 'plus'}
                    className={`w-4 h-4 ${savingManual ? 'animate-spin' : ''}`}
                  />
                  <span>{savingManual ? 'Saving…' : 'Add Book to Library'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full-Screen Camera ISBN / Barcode Scanner Overlay */}
      <NativeBarcodeScannerModal
        isOpen={isNativeScannerOpen}
        initialMode="barcode"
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
          setActiveSheet('search');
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
        onRescan={() => {
          setFoundCandidate(null);
          if (lastScanViaModal) {
            setPrewarmedStreamPromise(acquireCameraStream('environment'));
            setIsNativeScannerOpen(true);
          }
        }}
        onEditManual={(cand) => {
          setManualTitle(cand.title);
          setManualAuthors(cand.authors.join(', '));
          setManualIsbn(cand.isbn13 || cand.isbn10 || '');
          setManualFormat(cand.format || 'hardcover');
          setManualStage(cand.readingStage || 'picture-book');
          setFoundCandidate(null);
          setActiveSheet('manual');
        }}
        onClose={() => setFoundCandidate(null)}
      />
    </div>
  );
};
