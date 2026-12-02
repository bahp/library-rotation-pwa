import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext.js';
import { Icon } from '../../common/Icon.js';
import { BookCover } from '../../common/BookCover.js';
import {
  BookCoverCard,
  BookCoverGrid,
  BookCoverList,
  BookCoverSlide,
} from '../../common/BookCoverCard.js';
import {
  BookSectionViewToggle,
  type SectionBookLayout,
} from '../../common/BookSectionViewToggle.js';
import { DEFAULT_CURATED_CANON_ENTRIES } from '../../../data/curated-canon.js';
import {
  canonEntryToBook,
  getEffectiveCanonEntries,
  normalizeGitHubCanonUrl,
  serializeCanonJson,
} from '../../../features/catalog/canon-engine.js';
import {
  formatReadingStage,
  normalizeCollectionStatus,
} from '../../../types/models.js';
import {
  createDefaultDiscoverySettings,
  resolveBookCardDisplayConfig,
} from '../../../config/index.js';
import type { Book, CanonBookEntry } from '../../../types/models.js';

interface CanonPublisherStatus {
  configured: boolean;
  owner: string | null;
  repo: string | null;
  branch: string;
  path: string;
}

export const DiscoveryCanonStudio: React.FC = () => {
  const {
    state,
    store,
    activeProfile,
    setInspectedCanonId,
    setIsSearchOpen,
  } = useApp();
  const ds = state.settings?.discoverySettings;
  const useCuratedCanon = ds?.useCuratedCanon !== false;
  const cardConfig = resolveBookCardDisplayConfig(state.settings, 'library');

  const activeEntries = useMemo(
    () => getEffectiveCanonEntries(state.settings),
    [state.settings]
  );

  const visibleCount = useMemo(
    () => activeEntries.filter((e) => !e.hidden).length,
    [activeEntries]
  );
  const hiddenCount = activeEntries.length - visibleCount;
  const isCustomDraft = Array.isArray(ds?.canonEntries);

  const [githubUrlInput, setGithubUrlInput] = useState(ds?.discoveryCanonUrl || '');
  const [syncingUrl, setSyncingUrl] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [mergeOnSync, setMergeOnSync] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publisherStatus, setPublisherStatus] = useState<CanonPublisherStatus | null>(null);

  const [visibilityFilter, setVisibilityFilter] = useState<'visible' | 'hidden' | 'all'>('visible');
  const [canonSearch, setCanonSearch] = useState('');
  const [canonLayout, setCanonLayout] = useState<SectionBookLayout>('grid');

  // Batch import from user's household books
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerFilter, setPickerFilter] = useState<'all' | 'wishlist' | 'loved' | 'owned'>('wishlist');
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/canon/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.configured === 'boolean') {
          setPublisherStatus(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const canonKeys = useMemo(() => {
    const isbns = new Set<string>();
    const titles = new Set<string>();
    for (const e of activeEntries) {
      if (e.isbn13) isbns.add(e.isbn13);
      titles.add(e.title.trim().toLowerCase());
    }
    return { isbns, titles };
  }, [activeEntries]);

  const pickerBooks = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return state.books.filter((b: Book) => {
      const st = normalizeCollectionStatus(b.collectionStatus);
      if (pickerFilter === 'wishlist' && st !== 'wishlist') return false;
      if (pickerFilter === 'owned' && st !== 'owned' && st !== 'library') return false;
      if (pickerFilter === 'loved' && !b.loved) return false;
      if (q) {
        const hay = `${b.title} ${(b.authors || []).join(' ')} ${b.isbn13 || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.books, pickerFilter, pickerSearch]);

  const filteredEntries = useMemo(() => {
    const q = canonSearch.trim().toLowerCase();
    return activeEntries.filter((e) => {
      if (visibilityFilter === 'visible' && e.hidden) return false;
      if (visibilityFilter === 'hidden' && !e.hidden) return false;
      if (!q) return true;
      const hay = `${e.title} ${(e.authors || []).join(' ')} ${e.isbn13 || ''} ${e.seriesName || ''} ${e.tags.join(' ')} ${e.whyRecommended || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeEntries, visibilityFilter, canonSearch]);

  const entryModels = useMemo(
    () =>
      filteredEntries.map((entry) => ({
        entry,
        book: canonEntryToBook(entry, {
          collectionStatus: 'interested',
          includeCuratedTag: false,
        }),
      })),
    [filteredEntries]
  );

  const urlPreview = useMemo(() => {
    if (!githubUrlInput.trim()) return null;
    return normalizeGitHubCanonUrl(githubUrlInput);
  }, [githubUrlInput]);

  const handleToggleUseCanon = async () => {
    await store.updateSettings({
      discoverySettings: {
        ...createDefaultDiscoverySettings(),
        ...(ds || {}),
        useCuratedCanon: !useCuratedCanon,
      },
    });
  };

  const handleSyncGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError('');
    const check = normalizeGitHubCanonUrl(githubUrlInput);
    if (!check.ok) {
      setUrlError(check.error || 'Enter a valid GitHub or HTTPS JSON URL.');
      return;
    }
    setSyncingUrl(true);
    try {
      const res = await store.syncDiscoveryCanonFromUrl(githubUrlInput, { merge: mergeOnSync });
      setGithubUrlInput(res.normalizedUrl);
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Unable to fetch remote canon JSON.');
    } finally {
      setSyncingUrl(false);
    }
  };

  const handlePublishToGitHub = async () => {
    if (publishing) return;
    setPublishing(true);
    try {
      await store.publishDiscoveryCanonToGitHub();
    } finally {
      setPublishing(false);
    }
  };

  const handleAddSelectedBooks = async () => {
    if (selectedBookIds.length === 0) return;
    await store.addBooksToDiscoveryCanon(selectedBookIds);
    setSelectedBookIds([]);
    setPickerOpen(false);
  };

  const handleExportJson = () => {
    const json = serializeCanonJson(activeEntries);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curated-canon.json';
    a.click();
    URL.revokeObjectURL(url);
    store.notify(`Exported curated-canon.json (${activeEntries.length} books).`, 'success');
  };

  const handleCopyJson = async () => {
    const json = serializeCanonJson(activeEntries);
    try {
      await navigator.clipboard.writeText(json);
      store.notify('Copied curated-canon.json to clipboard.', 'success');
    } catch (_) {
      store.notify('Clipboard permission unavailable—use Export JSON instead.', 'error');
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await store.importDiscoveryCanonJson(text, { merge: false, sourceLabel: file.name });
    } catch (err) {
      store.notify(err instanceof Error ? err.message : 'Could not import canon JSON.', 'error');
    }
  };

  const sourceSummary = ds?.canonSourceLabel
    ? ds.canonSourceLabel
    : isCustomDraft
      ? 'Local Studio Draft'
      : 'Built-in Starter Canon';

  const syncedSummary = ds?.canonLastSyncedAt
    ? new Date(ds.canonLastSyncedAt).toLocaleDateString()
    : null;

  const renderEntryCard = (entry: CanonBookEntry, book: Book, layout: 'grid' | 'list') => {
    const hideActionBtn = (
      <button
        type="button"
        data-action="canon-toggle-hidden"
        aria-pressed={Boolean(entry.hidden)}
        aria-label={entry.hidden ? `Show ${entry.title} in Discovery` : `Hide ${entry.title} from Discovery`}
        title={entry.hidden ? 'Show in Discovery' : 'Hide from Discovery'}
        onClick={(e) => {
          e.stopPropagation();
          void store.toggleDiscoveryCanonEntryHidden(entry.id);
        }}
        className={
          layout === 'list'
            ? `min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                entry.hidden
                  ? 'bg-accent/15 border-accent/40 text-accent'
                  : 'bg-surface-subtle hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
              }`
            : 'absolute top-1 right-1 z-30 min-h-[30px] min-w-[30px] flex items-center justify-center cursor-pointer'
        }
      >
        {layout === 'list' ? (
          <>
            <Icon name={entry.hidden ? 'eye' : 'eyeOff'} className="w-3.5 h-3.5" />
            <span>{entry.hidden ? 'Show' : 'Hide'}</span>
          </>
        ) : (
          <span
            className={`w-7 h-7 rounded-full border shadow-xs flex items-center justify-center transition-colors ${
              entry.hidden
                ? 'bg-accent text-accent-fg border-accent'
                : 'bg-surface/95 hover:bg-surface-elevated border-edge text-ink-secondary hover:text-ink'
            }`}
          >
            <Icon name={entry.hidden ? 'eye' : 'eyeOff'} className="w-3.5 h-3.5" />
          </span>
        )}
      </button>
    );

    const listActions = (
      <div className="flex items-center gap-1.5 shrink-0">
        {hideActionBtn}
        <button
          type="button"
          data-action="canon-remove-entry"
          aria-label={`Remove ${entry.title} from canon`}
          title="Remove from Canon"
          onClick={(e) => {
            e.stopPropagation();
            void store.removeDiscoveryCanonEntry(entry.id);
          }}
          className="min-h-[34px] min-w-[34px] rounded-lg border border-edge bg-surface-subtle hover:bg-danger/10 hover:border-danger/40 text-ink-muted hover:text-danger flex items-center justify-center transition-colors cursor-pointer"
        >
          <Icon name="trash" className="w-3.5 h-3.5" />
        </button>
      </div>
    );

    const bottomRightRemove =
      layout === 'grid' ? (
        <button
          type="button"
          data-action="canon-remove-entry"
          aria-label={`Remove ${entry.title} from canon`}
          title="Remove from Canon"
          onClick={(e) => {
            e.stopPropagation();
            void store.removeDiscoveryCanonEntry(entry.id);
          }}
          className="absolute bottom-1 right-1 z-30 min-h-[30px] min-w-[30px] flex items-center justify-center cursor-pointer"
        >
          <span className="w-7 h-7 rounded-full bg-surface/95 hover:bg-danger-solid hover:text-danger-solid-fg border border-edge text-ink-muted shadow-xs flex items-center justify-center transition-colors">
            <Icon name="trash" className="w-3 h-3" />
          </span>
        </button>
      ) : undefined;

    return (
      <div key={entry.id} className={entry.hidden ? 'opacity-65' : ''}>
        <BookCoverCard
          book={book}
          activeProfile={activeProfile}
          profiles={state.profiles}
          layout={layout}
          size={cardConfig.size}
          customWidth={cardConfig.customWidth}
          aspectRatio={cardConfig.aspectRatio}
          infoPlacement={cardConfig.infoPlacement}
          cardFrame={cardConfig.cardFrame}
          showCoverOverlays={false}
          showUsageAdorno={false}
          fields={['author', 'ageFormat']}
          hideBookCoverInternalBadges
          onInspect={() => setInspectedCanonId(entry.id)}
          topRightCoverAction={layout === 'grid' ? hideActionBtn : undefined}
          bottomRightCoverAction={bottomRightRemove}
          listTrailingAction={layout === 'list' ? listActions : undefined}
        />
      </div>
    );
  };

  return (
    <section
      aria-label="Curated Discovery Canon Studio"
      className="rounded-xl bg-surface border border-edge p-4 sm:p-5 space-y-4"
    >
      {/* Header & Enable Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold text-ink">
            Curated Discovery Canon
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
            Maintain a ground-truth starting catalog (<code className="font-mono text-[11px]">public/curated-canon.json</code>) that auto-downloads on startup and seeds Discovery with curated tags &amp; covers.
          </p>
          <p className="text-[11px] text-ink-muted mt-1.5 font-mono-tabular">
            {visibleCount} visible{hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ''} · {sourceSummary}
            {syncedSummary ? ` · Synced ${syncedSummary}` : ''}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={useCuratedCanon}
          onClick={handleToggleUseCanon}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
            useCuratedCanon
              ? 'bg-primary text-primary-fg border-primary'
              : 'bg-surface-subtle text-ink-secondary border-edge hover:text-ink'
          }`}
        >
          {useCuratedCanon ? 'Canon Enabled' : 'Canon Off'}
        </button>
      </div>

      {/* Maintainer Publish & GitHub Sync Panel */}
      <div className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-ink">
              Publish Canon File ({activeEntries.length} entries)
            </p>
            <p className="text-[11px] text-ink-secondary leading-snug mt-0.5">
              {publisherStatus?.configured
                ? `GitHub sync configured (${publisherStatus.owner}/${publisherStatus.repo} @ ${publisherStatus.branch}:${publisherStatus.path}). Updates both local repo files and GitHub so other users receive changes on next open.`
                : 'Writes public/curated-canon.json & bundled starter seed locally. Add GITHUB_CANON_TOKEN + repo env vars on the server to push straight to GitHub.'}
            </p>
          </div>

          <button
            type="button"
            data-action="canon-publish-github"
            disabled={publishing || activeEntries.length === 0}
            onClick={() => void handlePublishToGitHub()}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Icon name="upload" className={`w-3.5 h-3.5 ${publishing ? 'animate-pulse' : ''}`} />
            <span>
              {publishing
                ? 'Syncing…'
                : publisherStatus?.configured
                  ? 'Sync with GitHub'
                  : 'Save Canon Files'}
            </span>
          </button>
        </div>

        {/* Remote / Startup Pull URL */}
        <form onSubmit={handleSyncGitHub} className="pt-2.5 border-t border-edge-subtle space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="canon-github-url" className="text-[11px] font-semibold text-ink-secondary">
              Download / Pull URL (auto-checked on app open)
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  const res = await store.seedDiscoveryFromCanon(activeEntries, {
                    refreshCuratedSeeds: true,
                  });
                  store.notify(
                    res.seededCount > 0 || res.updatedCount > 0
                      ? `Discovery synced (${res.seededCount} added, ${res.updatedCount} refreshed).`
                      : 'All visible canon titles are already synced in Discovery or your library.',
                    'success'
                  );
                }}
                className="text-[11px] font-semibold text-ink-secondary hover:text-primary cursor-pointer"
              >
                Seed Discovery Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setGithubUrlInput('./curated-canon.json');
                  setUrlError('');
                }}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Use App File
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="canon-github-url"
              type="text"
              value={githubUrlInput}
              onChange={(e) => {
                setGithubUrlInput(e.target.value);
                if (urlError) setUrlError('');
              }}
              placeholder="https://github.com/owner/repo/blob/main/public/curated-canon.json"
              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-surface border border-edge text-xs text-ink font-mono placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
            />
            <button
              type="submit"
              disabled={syncingUrl || !githubUrlInput.trim()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface hover:bg-surface-elevated border border-edge disabled:opacity-50 text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Icon name="refresh" className={`w-3.5 h-3.5 ${syncingUrl ? 'animate-spin' : ''}`} />
              <span>{syncingUrl ? 'Pulling…' : 'Pull from URL'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mergeOnSync}
                onChange={(e) => setMergeOnSync(e.target.checked)}
                className="rounded border-edge"
              />
              <span>Merge with current draft instead of replacing</span>
            </label>

            {urlPreview?.ok && urlPreview.normalizedUrl !== githubUrlInput.trim() && (
              <span className="font-mono text-ink-muted truncate max-w-full">
                Raw: {urlPreview.displayLabel}
              </span>
            )}
          </div>

          {urlError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {urlError}
            </p>
          )}
        </form>
      </div>

      {/* Studio Add / Import / Export Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-action="canon-open-book-picker"
          onClick={() => setPickerOpen((prev) => !prev)}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="plus" className="w-3.5 h-3.5" />
          <span>{pickerOpen ? 'Close Library Picker' : 'Add from My Books'}</span>
        </button>

        <button
          type="button"
          data-action="canon-search-online"
          onClick={() => setIsSearchOpen(true)}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="search" className="w-3.5 h-3.5 text-primary" />
          <span>Find &amp; Add Book</span>
        </button>

        <button
          type="button"
          data-action="canon-export-json"
          onClick={handleExportJson}
          disabled={activeEntries.length === 0}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-45 text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="download" className="w-3.5 h-3.5" />
          <span>Export JSON</span>
        </button>

        <button
          type="button"
          data-action="canon-copy-json"
          onClick={handleCopyJson}
          disabled={activeEntries.length === 0}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-45 text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="fileText" className="w-3.5 h-3.5" />
          <span>Copy JSON</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="upload" className="w-3.5 h-3.5" />
          <span>Import JSON</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportJsonFile}
          className="hidden"
        />

        {(isCustomDraft || ds?.discoveryCanonUrl) && (
          <button
            type="button"
            data-action="canon-reset-default"
            onClick={() => store.resetDiscoveryCanonToDefault()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-edge hover:bg-surface-subtle text-xs font-semibold text-ink-secondary hover:text-ink whitespace-nowrap cursor-pointer"
          >
            Reset Bundled ({DEFAULT_CURATED_CANON_ENTRIES.length})
          </button>
        )}
      </div>

      {/* Batch-Import Household Picker with Book Covers */}
      {pickerOpen && (
        <div className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">
              Seed from Household Catalog (private notes &amp; reader history stripped automatically)
            </p>
            <button
              type="button"
              onClick={handleAddSelectedBooks}
              disabled={selectedBookIds.length === 0}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-45 text-primary-fg text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Add Selected ({selectedBookIds.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['wishlist', 'loved', 'owned', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPickerFilter(tab)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  pickerFilter === tab
                    ? 'bg-primary text-primary-fg border-primary'
                    : 'bg-surface border-edge text-ink-secondary hover:text-ink'
                }`}
              >
                {tab === 'wishlist'
                  ? 'Wishlist'
                  : tab === 'loved'
                    ? 'Favorites'
                    : tab === 'owned'
                      ? 'Owned'
                      : 'All'}
              </button>
            ))}

            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Filter library titles…"
              className="flex-1 min-w-[160px] min-h-[32px] px-2.5 py-1 rounded-lg bg-surface border border-edge text-xs text-ink"
            />
          </div>

          {pickerBooks.length === 0 ? (
            <p className="text-xs text-ink-secondary py-3 text-center">
              No household books match this filter yet.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-edge-subtle rounded-lg border border-edge bg-surface">
              {pickerBooks.map((book: Book) => {
                const alreadyInCanon =
                  (book.isbn13 && canonKeys.isbns.has(book.isbn13)) ||
                  canonKeys.titles.has(book.title.trim().toLowerCase());
                const checked = selectedBookIds.includes(book.id);
                return (
                  <label
                    key={book.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-surface-subtle cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={alreadyInCanon}
                        onChange={() => {
                          setSelectedBookIds((prev) =>
                            prev.includes(book.id)
                              ? prev.filter((id) => id !== book.id)
                              : [...prev, book.id]
                          );
                        }}
                        className="rounded border-edge shrink-0"
                      />
                      <BookCover book={book} size="xs" aspectRatio={cardConfig.aspectRatio} showBadges={false} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{book.title}</p>
                        <p className="truncate text-[11px] text-ink-secondary">
                          {(book.authors || []).join(', ')}
                        </p>
                      </div>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-ink-muted shrink-0">
                      {alreadyInCanon
                        ? 'In canon'
                        : book.isbn13 || formatReadingStage(book.readingStage)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filter Bar + View Switcher + Reusable Book Cards */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'visible', label: `Visible (${visibleCount})` },
              { id: 'hidden', label: `Hidden (${hiddenCount})` },
              { id: 'all', label: `All (${activeEntries.length})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-action="canon-visibility-filter"
                data-filter={tab.id}
                onClick={() => setVisibilityFilter(tab.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  visibilityFilter === tab.id
                    ? 'bg-primary text-primary-fg border-primary'
                    : 'bg-surface-subtle border-edge text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <BookSectionViewToggle
            value={canonLayout}
            onChange={setCanonLayout}
            ariaLabel="Canon display layout"
          />
        </div>

        <input
          type="text"
          value={canonSearch}
          onChange={(e) => setCanonSearch(e.target.value)}
          placeholder="Filter canon by title, author, series, ISBN, pitch, or tag…"
          className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle border border-edge text-xs text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
        />

        <p className="text-[11px] text-ink-muted">
          Tap any book cover to inspect and edit its pitch, synopsis, curated tags, cover image, or visibility inside the standard book inspector.
        </p>

        {entryModels.length === 0 ? (
          <div className="rounded-lg border border-edge bg-surface-subtle p-6 text-center space-y-2.5">
            <p className="text-xs font-medium text-ink-secondary">
              {activeEntries.length === 0
                ? 'Your Discovery Canon draft is empty.'
                : visibilityFilter === 'hidden' && hiddenCount === 0
                  ? 'No hidden canon entries yet.'
                  : 'No canon entries match your current filter.'}
            </p>
            {activeEntries.length === 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-primary text-primary-fg text-xs font-semibold cursor-pointer"
                >
                  Add Books from Library
                </button>
                <button
                  type="button"
                  onClick={() => store.resetDiscoveryCanonToDefault()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-edge text-xs font-semibold text-ink cursor-pointer"
                >
                  Restore Bundled Canon
                </button>
              </div>
            )}
          </div>
        ) : canonLayout === 'list' ? (
          <BookCoverList>
            {entryModels.map(({ entry, book }) => renderEntryCard(entry, book, 'list'))}
          </BookCoverList>
        ) : canonLayout === 'scroll' ? (
          <BookCoverSlide itemCount={entryModels.length} ariaLabel="Curated Discovery Canon books">
            {entryModels.map(({ entry, book }) => renderEntryCard(entry, book, 'grid'))}
          </BookCoverSlide>
        ) : (
          <BookCoverGrid
            size={cardConfig.size}
            customWidth={cardConfig.customWidth}
            infoPlacement={cardConfig.infoPlacement}
          >
            {entryModels.map(({ entry, book }) => renderEntryCard(entry, book, 'grid'))}
          </BookCoverGrid>
        )}
      </div>
    </section>
  );
};
