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
  const { state, catalogBooks, store, catalogService, pwaStatus, activeProfile, setInspectedBookId } =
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

  // Starter collection & Added-to-Shelf quick-mark state
  const [importingSample, setImportingSample] = useState(false);
  const [starterImported, setStarterImported] = useState(false);
  const [showAllAddedBooks, setShowAllAddedBooks] = useState(false);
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
    if (starterImported) return 'Added to shelf';
    if (readerAges.length === 0) return 'Curated classics';
    const minAge = Math.min(...readerAges);
    const maxAge = Math.max(...readerAges);
    if (maxAge <= 3) return 'Board & toddler picks';
    if (minAge >= 13) return 'Teen & adult picks';
    if (minAge >= 9) return 'Chapter & middle grade';
    return minAge === maxAge
      ? `Tailored for age ${minAge}`
      : `Tailored for ages ${minAge}–${maxAge}`;
  }, [readerAges, starterImported]);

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
    setManualError('');
    if (!manualTitle.trim()) {
      setManualError('Book title is required.');
      return;
    }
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
      store.notify('Book added to your shelf!', 'success');
    } catch (err) {
      setManualError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportStarterCollection = async () => {
    if (importingSample) return;
    setImportingSample(true);
    try {
      const targetProfileId = primaryProfileId || activeProfile?.id || '';
      const records =
        catalogBooks.length > 0 ? catalogBooks : await store.getCanonicalCatalogBooks();

      if (records.length === 0) {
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
      let addedCount = 0;

      for (const rec of picks) {
        const candidate = catalogBookRecordToCandidate(rec);
        await store.addBookFromCandidate(candidate, {
          collectionStatus: 'owned',
          condition: 'good',
          owners: targetProfileId ? [targetProfileId, 'shared'] : ['shared'],
        });
        addedCount += 1;
      }

      setStarterImported(true);
      store.notify(
        addedCount > 0
          ? `Added ${addedCount} catalog starter books to your shelf.`
          : 'Starter catalog books are already on your shelf.',
        addedCount > 0 ? 'success' : 'info'
      );
    } finally {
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
    await store.addBookFromCandidate(candidate, {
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
    setFoundCandidate(null);
    setActiveSheet('none');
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
              <Icon name={starterImported ? 'check' : 'sparkles'} className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight">
              {importingSample ? 'Adding…' : 'Starter Collection'}
            </p>
            <p className="text-[11px] text-ink-secondary mt-0.5 leading-tight line-clamp-1">
              {starterSublabel}
            </p>
          </div>
        </button>
      </div>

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

      {/* Live Added-Books Counter & Quick-Mark Read/Favorite Tray */}
      {(() => {
        const targetReader =
          state.profiles.find((p) => p.id === markingProfileId) ||
          activeProfile ||
          state.profiles[0] ||
          null;
        const readSet = new Set(targetReader?.readHistoryBookIds || []);
        const readCount = state.books.filter((b) => readSet.has(b.id)).length;
        const lovedCount = state.books.filter((b) => b.loved).length;
        const visibleBooks = showAllAddedBooks ? state.books : state.books.slice(0, 12);

        return (
          <div className="rounded-xl bg-surface border border-edge p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Added to Shelf
                </span>
                {state.books.length > 0 && (
                  <p className="text-[11px] text-ink-muted">
                    Tap Check (already read) or Heart (favorite) so Bunko starts calibrated
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {state.books.length > 0 && (
                  <span className="text-[11px] font-mono-tabular text-ink-secondary">
                    {readCount} read · {lovedCount} fav
                  </span>
                )}
                <span className="text-xs font-mono-tabular font-semibold text-primary">
                  {state.books.length} {state.books.length === 1 ? 'book' : 'books'}
                </span>
              </div>
            </div>

            {state.books.length > 0 && state.profiles.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-ink-secondary">Marking read for:</span>
                {state.profiles.map((p) => {
                  const selected = (targetReader?.id || '') === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setMarkingProfileId(p.id)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-primary text-primary-fg'
                          : 'bg-surface-subtle hover:bg-surface-elevated border border-edge text-ink-secondary'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            )}

            {state.books.length === 0 ? (
              <div className="py-3 text-center">
                <p className="text-xs text-ink-secondary">
                  No books added yet · Scan a barcode or tap Starter Collection above.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  className={
                    showAllAddedBooks
                      ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5'
                      : 'flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1'
                  }
                >
                  {visibleBooks.map((b) => {
                    const isRead = readSet.has(b.id);
                    const isLoved = Boolean(b.loved);
                    return (
                      <div
                        key={b.id}
                        className={`${
                          showAllAddedBooks ? 'w-full' : 'shrink-0 w-[86px]'
                        } rounded-xl bg-surface-subtle/60 border border-edge-subtle p-1.5 flex flex-col justify-between gap-1.5`}
                      >
                        <button
                          type="button"
                          onClick={() => setInspectedBookId(b.id)}
                          title={`Inspect ${b.title}`}
                          className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-primary rounded-lg space-y-1"
                        >
                          <div className="flex justify-center">
                            <BookCover
                              book={b}
                              size="sm"
                              aspectRatio="portrait"
                              showBadges={false}
                              hideRotationAdorno={true}
                            />
                          </div>
                          <p className="text-[10px] font-medium text-ink truncate">
                            {b.title}
                          </p>
                        </button>

                        {/* 1-Tap Read & Favorite toggles */}
                        <div className="grid grid-cols-2 gap-1">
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
                            title={isRead ? 'Already read' : 'Mark as already read'}
                            onClick={() =>
                              void store.setProfileBookReadingStatus(
                                targetReader?.id,
                                b.id,
                                isRead ? 'to-read' : 'read'
                              )
                            }
                            className={`min-h-[28px] rounded-md flex items-center justify-center border text-[10px] font-semibold transition-colors cursor-pointer ${
                              isRead
                                ? 'bg-success/15 border-success/35 text-success'
                                : 'bg-surface hover:bg-surface-elevated border-edge text-ink-muted hover:text-ink'
                            }`}
                          >
                            <Icon name={isRead ? 'checkCircle' : 'check'} className="w-3.5 h-3.5" />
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
                            title={isLoved ? 'Favorite' : 'Mark as favorite'}
                            onClick={() => void store.toggleBookLoved(b.id)}
                            className={`min-h-[28px] rounded-md flex items-center justify-center border text-[10px] font-semibold transition-colors cursor-pointer ${
                              isLoved
                                ? 'bg-loved border-loved text-loved-fg shadow-2xs'
                                : 'bg-surface hover:bg-surface-elevated border-edge text-ink-muted hover:text-loved'
                            }`}
                          >
                            <Icon name={isLoved ? 'heartFilled' : 'heart'} className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {state.books.length > 6 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowAllAddedBooks((prev) => !prev)}
                      className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {showAllAddedBooks
                        ? 'Collapse shelf row'
                        : `Show all ${state.books.length} books to mark Read / Favorite`}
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
            className="animate-sheet-up w-full max-w-lg h-[82dvh] sm:h-auto sm:max-h-[82vh] flex flex-col rounded-t-2xl sm:rounded-xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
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
                          onClick={() => setFoundCandidate(cand)}
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover active:scale-95 text-primary-fg text-xs font-semibold shrink-0 cursor-pointer transition-all"
                        >
                          Add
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
            className="animate-sheet-up w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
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
                  className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-primary hover:bg-primary-hover active:scale-[0.98] text-primary-fg font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Icon name="plus" className="w-4 h-4" />
                  <span>Add Book to Shelf</span>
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
