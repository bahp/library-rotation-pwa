import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext.js';
import { Icon } from '../../common/Icon.js';
import { DEFAULT_CURATED_CANON_ENTRIES } from '../../../data/curated-canon.js';
import {
  getEffectiveCanonEntries,
  normalizeGitHubCanonUrl,
  serializeCanonJson,
} from '../../../features/catalog/canon-engine.js';
import {
  formatBookAgeLabel,
  formatReadingStage,
  normalizeBookLanguage,
  normalizeCollectionStatus,
} from '../../../types/models.js';
import { createDefaultDiscoverySettings } from '../../../config/index.js';
import type { Book, BookFormat, CanonBookEntry, ReadingStage } from '../../../types/models.js';

const READING_STAGES: ReadingStage[] = [
  'board-toddler',
  'picture-book',
  'early-reader',
  'chapter-book',
  'middle-grade',
  'teen-ya',
];

const BOOK_FORMATS: BookFormat[] = ['board-book', 'hardcover', 'paperback'];

export const DiscoveryCanonStudio: React.FC = () => {
  const { state, store } = useApp();
  const ds = state.settings?.discoverySettings;
  const useCuratedCanon = ds?.useCuratedCanon !== false;

  const activeEntries = useMemo(
    () => getEffectiveCanonEntries(state.settings),
    [state.settings]
  );

  const isCustomDraft = Array.isArray(ds?.canonEntries);

  const [githubUrlInput, setGithubUrlInput] = useState(ds?.discoveryCanonUrl || '');
  const [syncingUrl, setSyncingUrl] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [mergeOnSync, setMergeOnSync] = useState(false);

  const [canonSearch, setCanonSearch] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  // Batch import from user's household books
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerFilter, setPickerFilter] = useState<'all' | 'wishlist' | 'loved' | 'owned'>('wishlist');
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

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
    if (!q) return activeEntries;
    return activeEntries.filter((e) => {
      const hay = `${e.title} ${(e.authors || []).join(' ')} ${e.isbn13 || ''} ${e.seriesName || ''} ${e.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeEntries, canonSearch]);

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
            Build, edit, and share a privacy-safe book canon (<code className="font-mono text-[11px]">public/curated-canon.json</code>) over GitHub so any user starts with thoughtful picks even offline.
          </p>
          <p className="text-[11px] text-ink-muted mt-1.5 font-mono-tabular">
            {activeEntries.length} {activeEntries.length === 1 ? 'entry' : 'entries'} · {sourceSummary}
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

      {/* GitHub / Remote JSON Sync */}
      <form
        onSubmit={handleSyncGitHub}
        className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="canon-github-url" className="text-xs font-semibold text-ink">
            GitHub Raw or Repo File URL
          </label>
          <button
            type="button"
            onClick={() => {
              setGithubUrlInput('./curated-canon.json');
              setUrlError('');
            }}
            className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
          >
            Use App Static File
          </button>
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
            className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-surface border border-edge text-xs text-ink font-mono placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
          />
          <button
            type="submit"
            disabled={syncingUrl || !githubUrlInput.trim()}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Icon name="refresh" className={`w-3.5 h-3.5 ${syncingUrl ? 'animate-spin' : ''}`} />
            <span>{syncingUrl ? 'Syncing…' : 'Sync from GitHub'}</span>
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
              Resolves to raw GitHub: {urlPreview.displayLabel}
            </span>
          )}
        </div>

        {urlError && (
          <p role="alert" className="text-xs font-medium text-danger">
            {urlError}
          </p>
        )}
      </form>

      {/* Studio Toolbar Actions */}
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
          data-action="canon-export-json"
          onClick={handleExportJson}
          disabled={activeEntries.length === 0}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge disabled:opacity-45 text-xs font-semibold text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Icon name="download" className="w-3.5 h-3.5" />
          <span>Export curated-canon.json</span>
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
            Reset to Bundled ({DEFAULT_CURATED_CANON_ENTRIES.length})
          </button>
        )}
      </div>

      {/* Batch-Import Household Picker */}
      {pickerOpen && (
        <div className="rounded-lg bg-surface-subtle border border-edge p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-ink">
                Seed from Household Catalog (private notes &amp; reader history stripped automatically)
              </p>
            </div>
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
            <div className="max-h-64 overflow-y-auto divide-y divide-edge-subtle rounded-lg border border-edge bg-surface">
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
                      <span className="truncate font-semibold text-ink">{book.title}</span>
                      <span className="truncate text-ink-secondary">
                        {(book.authors || []).join(', ')}
                      </span>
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

      {/* Search & Editable Entries List */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between gap-2">
          <input
            type="text"
            value={canonSearch}
            onChange={(e) => setCanonSearch(e.target.value)}
            placeholder="Filter canon by title, author, series, ISBN, or tag…"
            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle border border-edge text-xs text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-primary"
          />
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-lg border border-edge bg-surface-subtle p-6 text-center space-y-2.5">
            <p className="text-xs font-medium text-ink-secondary">
              {activeEntries.length === 0
                ? 'Your Discovery Canon draft is empty.'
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
        ) : (
          <div className="rounded-lg border border-edge divide-y divide-edge-subtle overflow-hidden">
            {filteredEntries.map((entry: CanonBookEntry) => {
              const isEditing = editingEntryId === entry.id;
              const missingNotes: string[] = [];
              if (!entry.isbn13) missingNotes.push('Needs ISBN');
              if (!entry.whyRecommended) missingNotes.push('Needs pitch');
              const ageLabel = formatBookAgeLabel(entry.ageMin, entry.ageMax, {
                emptyLabel: 'All ages',
              });

              return (
                <div key={entry.id} className="bg-surface px-3.5 py-2.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingEntryId(isEditing ? null : entry.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="text-xs sm:text-sm font-semibold text-ink truncate">
                        {entry.title}{' '}
                        <span className="font-normal text-ink-secondary">
                          · {entry.authors.join(', ')}
                        </span>
                      </p>
                      <p className="text-[11px] text-ink-muted font-mono-tabular truncate mt-0.5">
                        {formatReadingStage(entry.readingStage || 'picture-book')} · {ageLabel}
                        {entry.language && entry.language !== 'english'
                          ? ` · ${entry.language}`
                          : ''}
                        {entry.seriesName ? ` · ${entry.seriesName}` : ''}
                        {entry.isbn13 ? ` · ${entry.isbn13}` : ''}
                        {missingNotes.length > 0 ? ` · ${missingNotes.join(' · ')}` : ''}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingEntryId(isEditing ? null : entry.id)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-edge hover:bg-surface-subtle text-[11px] font-semibold text-ink cursor-pointer"
                      >
                        {isEditing ? 'Done' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${entry.title} from canon`}
                        onClick={() => store.removeDiscoveryCanonEntry(entry.id)}
                        className="min-h-[32px] px-2 py-1 rounded-lg border border-edge hover:border-danger/40 hover:text-danger text-[11px] font-semibold text-ink-muted cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {!isEditing && entry.whyRecommended && (
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {entry.whyRecommended}
                    </p>
                  )}

                  {isEditing && (
                    <div className="pt-2 border-t border-edge-subtle grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">Title</span>
                        <input
                          type="text"
                          value={entry.title}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, { title: e.target.value })
                          }
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">
                          Authors (comma-separated)
                        </span>
                        <input
                          type="text"
                          value={entry.authors.join(', ')}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, {
                              authors: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">ISBN-13</span>
                        <input
                          type="text"
                          value={entry.isbn13 || ''}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, { isbn13: e.target.value })
                          }
                          placeholder="978..."
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs font-mono text-ink"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-secondary">Age Min</span>
                          <input
                            type="number"
                            min={0}
                            max={18}
                            value={entry.ageMin ?? ''}
                            onChange={(e) =>
                              store.updateDiscoveryCanonEntry(entry.id, {
                                ageMin: e.target.value === '' ? undefined : Number(e.target.value),
                              })
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs font-mono-tabular text-ink"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-secondary">Age Max</span>
                          <input
                            type="number"
                            min={0}
                            max={18}
                            value={entry.ageMax ?? ''}
                            onChange={(e) =>
                              store.updateDiscoveryCanonEntry(entry.id, {
                                ageMax: e.target.value === '' ? undefined : Number(e.target.value),
                              })
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs font-mono-tabular text-ink"
                          />
                        </label>
                      </div>

                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">
                          Reading Stage
                        </span>
                        <select
                          value={entry.readingStage || 'picture-book'}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, {
                              readingStage: e.target.value as ReadingStage,
                            })
                          }
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        >
                          {READING_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {formatReadingStage(st)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-secondary">Format</span>
                          <select
                            value={entry.format || 'hardcover'}
                            onChange={(e) =>
                              store.updateDiscoveryCanonEntry(entry.id, {
                                format: e.target.value as BookFormat,
                              })
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                          >
                            {BOOK_FORMATS.map((fmt) => (
                              <option key={fmt} value={fmt}>
                                {fmt}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-secondary">
                            Language
                          </span>
                          <input
                            type="text"
                            value={entry.language || 'english'}
                            onChange={(e) =>
                              store.updateDiscoveryCanonEntry(entry.id, {
                                language: normalizeBookLanguage(e.target.value),
                              })
                            }
                            className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                          />
                        </label>
                      </div>

                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">Series</span>
                        <input
                          type="text"
                          value={entry.seriesName || ''}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, {
                              seriesName: e.target.value,
                            })
                          }
                          placeholder="Optional series name"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-secondary">
                          Tags (comma-separated)
                        </span>
                        <input
                          type="text"
                          value={entry.tags.join(', ')}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, {
                              tags: e.target.value
                                .split(',')
                                .map((t) => t.trim().toLowerCase())
                                .filter(Boolean),
                            })
                          }
                          placeholder="animals, bedtime, stem"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        />
                      </label>

                      <label className="space-y-1 sm:col-span-2">
                        <span className="text-[11px] font-semibold text-ink-secondary">
                          Why recommend this book? (1-sentence pitch shown to readers)
                        </span>
                        <textarea
                          rows={2}
                          value={entry.whyRecommended || ''}
                          onChange={(e) =>
                            store.updateDiscoveryCanonEntry(entry.id, {
                              whyRecommended: e.target.value,
                            })
                          }
                          placeholder="What makes this book special for families or a child at this stage?"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-edge text-xs text-ink"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
