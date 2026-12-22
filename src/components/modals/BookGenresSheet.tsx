import React, { useEffect, useMemo, useState } from 'react';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import {
  getBookSubjects,
  getBookTagSlugs,
  humanizeTagSlug,
  resolveBookTagSource,
  type Book,
  type BookTag,
  type BookTagSource,
} from '../../types/models.js';

const TAG_SOURCE_META: Record<
  BookTagSource,
  { icon: string; label: string; badgeTitle: string; badgeClass: string }
> = {
  rule: {
    icon: 'compass',
    label: 'Rule',
    badgeTitle: 'Deterministic local rule-based tagger',
    badgeClass: 'bg-surface border-edge text-ink-secondary',
  },
  openlibrary: {
    icon: 'book',
    label: 'Open Library',
    badgeTitle: 'Structured subjects or series from Open Library',
    badgeClass: 'bg-primary/10 border-primary/25 text-primary',
  },
  wikipedia: {
    icon: 'globe',
    label: 'Wikipedia',
    badgeTitle: 'Categories or extract from Wikipedia',
    badgeClass: 'bg-primary/10 border-primary/25 text-primary',
  },
  wikidata: {
    icon: 'globe',
    label: 'Wikidata',
    badgeTitle: 'Structured claims (P136/P921/P179) from Wikidata',
    badgeClass: 'bg-accent/15 border-accent/30 text-accent',
  },
  gemini: {
    icon: 'sparkles',
    label: 'Gemini',
    badgeTitle: 'On-demand Gemini AI enrichment (cached)',
    badgeClass: 'bg-accent/15 border-accent/30 text-accent',
  },
  curated: {
    icon: 'bookmark',
    label: 'Curated',
    badgeTitle: 'Curated catalog tag',
    badgeClass: 'bg-primary/12 border-primary/35 text-primary',
  },
  manual: {
    icon: 'edit',
    label: 'Manual',
    badgeTitle: 'Added manually by you',
    badgeClass: 'bg-secondary/15 border-secondary/35 text-ink',
  },
};

const SOURCE_LEGEND_ORDER: BookTagSource[] = [
  'rule',
  'openlibrary',
  'wikipedia',
  'wikidata',
  'gemini',
  'curated',
  'manual',
];

const BROWSE_GENRE_OPTIONS = [
  'Fiction',
  'Bedtime',
  'Animals',
  'Nature',
  'Adventure',
  'Fairy Tales',
  'STEM',
  'Space',
  'Dinosaurs',
  'Vehicles',
  'Seasons',
  'Friendship',
  'Feelings',
  'Art & Music',
  'Humor',
  'Mystery & Thriller',
  'Romance',
  'Historical Fiction',
  'Biography & Memoir',
  'History',
  'Poetry',
  'Science',
];

function normalizeTagSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-');
}

interface BookGenresSheetProps {
  isOpen: boolean;
  book: Book;
  quickRulesFeedback?: string;
  onClose: () => void;
  onAddTag: (tag: string) => Promise<void>;
  onRemoveTag: (tag: string) => Promise<void>;
  onOpenAiAssistant: () => void;
  onRunQuickRules: () => Promise<void>;
}

export const BookGenresSheet: React.FC<BookGenresSheetProps> = ({
  isOpen,
  book,
  quickRulesFeedback,
  onClose,
  onAddTag,
  onRemoveTag,
  onOpenAiAssistant,
  onRunQuickRules,
}) => {
  const [newTagInput, setNewTagInput] = useState('');
  const [browseSearch, setBrowseSearch] = useState('');
  const [runningRules, setRunningRules] = useState(false);
  const [inspectedTagSlug, setInspectedTagSlug] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNewTagInput('');
    setBrowseSearch('');
    setInspectedTagSlug(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const tagSlugs = useMemo(() => getBookTagSlugs(book), [book]);
  const subjects = useMemo(() => getBookSubjects(book), [book]);
  const structuredTags: BookTag[] = useMemo(
    () => (Array.isArray(book.tags) ? book.tags : []),
    [book.tags]
  );
  const inspectedTag = useMemo(
    () =>
      inspectedTagSlug
        ? structuredTags.find((t) => t.slug === inspectedTagSlug) || null
        : null,
    [structuredTags, inspectedTagSlug]
  );

  const filteredGenres = useMemo(() => {
    const q = browseSearch.trim().toLowerCase();
    const combined = Array.from(
      new Set([
        ...BROWSE_GENRE_OPTIONS,
        ...structuredTags.map((tag) => tag.label || humanizeTagSlug(tag.slug)),
      ])
    );
    if (!q) return combined;
    return combined.filter((g) => g.toLowerCase().includes(q));
  }, [browseSearch, structuredTags]);

  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);
  if (!shouldRender) return null;

  const handleAddManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTagInput.trim();
    if (!trimmed) return;
    await onAddTag(trimmed);
    setNewTagInput('');
  };

  const toggleBrowseGenre = async (label: string) => {
    const slug = normalizeTagSlug(label);
    if (!slug) return;
    if (tagSlugs.includes(slug)) {
      await onRemoveTag(slug);
    } else {
      await onAddTag(slug);
    }
  };

  const handleQuickRulesClick = async () => {
    if (runningRules) return;
    setRunningRules(true);
    try {
      await onRunQuickRules();
    } finally {
      setRunningRules(false);
    }
  };

  return (
    <div
      data-backdrop-action="close-genres-sheet"
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-[75] bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 text-left${
        isClosing ? ' is-closing' : ''
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage genres and topics"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Sheet Header */}
        <div className="px-5 pt-4 pb-3 border-b border-edge-subtle flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted inline-flex items-center gap-1.5">
              <Icon name="tag" className="w-3.5 h-3.5 text-primary" />
              <span>Genres &amp; Topics</span>
            </p>
            <h3 className="font-display text-xl font-semibold text-ink mt-1 leading-tight truncate">
              Tag “{book.title}”
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close genres editor"
            className="min-h-[40px] min-w-[40px] rounded-full text-ink-muted hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Smart Tagging Tools */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Tagging Assistants
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-action="open-ai-tag-modal"
                onClick={() => {
                  onClose();
                  onOpenAiAssistant();
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              >
                <Icon name="sparkles" className="w-3.5 h-3.5 shrink-0" />
                <span>AI Tag Assistant</span>
              </button>

              <button
                type="button"
                data-action="enrich-book-tags"
                disabled={runningRules}
                onClick={handleQuickRulesClick}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-55"
              >
                <Icon name="compass" className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{runningRules ? 'Running…' : 'Quick Rules'}</span>
              </button>
            </div>

            {quickRulesFeedback && (
              <p className="text-[11px] font-medium text-primary bg-surface-subtle border border-primary/30 rounded-lg px-3 py-1.5">
                {quickRulesFeedback}
              </p>
            )}
          </div>

          {/* Manual Tag Input */}
          <form onSubmit={handleAddManualSubmit} className="space-y-1.5">
            <label
              htmlFor="genres-sheet-new-tag"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
            >
              Add custom topic or genre
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <ClearableInput
                  id="genres-sheet-new-tag"
                  value={newTagInput}
                  onValueChange={setNewTagInput}
                  placeholder="e.g. dinosaurs, bilingual, bedtime"
                  className="w-full h-11 pl-3.5 pr-8 rounded-xl bg-surface-subtle border border-edge text-base sm:text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-4 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add Tag
              </button>
            </div>
          </form>

          {/* Provider Catalog Subjects (read-only metadata separate from curated tags) */}
          {subjects.length > 0 && (
            <div className="space-y-2 pb-2 border-b border-edge-subtle">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Catalog Subjects ({subjects.length})
                </p>
                <span className="text-[10px] text-ink-muted">From providers · Tap + to add as tag</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {subjects.map((subject) => {
                  const slug = normalizeTagSlug(subject);
                  const alreadyTagged = slug ? tagSlugs.includes(slug) : false;
                  return alreadyTagged ? (
                    <span
                      key={subject}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg bg-surface-subtle/60 border border-edge-subtle text-xs text-ink-secondary inline-flex items-center gap-1.5"
                    >
                      <Icon name="check" className="w-3 h-3 text-primary shrink-0" />
                      <span>{subject}</span>
                    </span>
                  ) : (
                    <button
                      key={subject}
                      type="button"
                      onClick={() => void onAddTag(subject)}
                      title={`Add "${subject}" as a topic tag`}
                      className="min-h-[30px] px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>{subject}</span>
                      <Icon name="plus" className="w-3 h-3 text-primary shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Current Applied Tags + Provenance Badges & Detail Inspector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Current Tags ({structuredTags.length})
              </p>
              {structuredTags.length > 0 && (
                <span className="text-[10px] text-ink-muted">
                  Tap a tag to inspect rule/source
                </span>
              )}
            </div>
            {structuredTags.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  {structuredTags.map((tag) => {
                    const source = resolveBookTagSource(book, tag.slug);
                    const meta = TAG_SOURCE_META[source] || TAG_SOURCE_META.rule;
                    const displayLabel = tag.label || humanizeTagSlug(tag.slug);
                    const isInspected = inspectedTagSlug === tag.slug;
                    return (
                      <div
                        key={tag.slug}
                        data-tag-source={source}
                        data-tag-slug={tag.slug}
                        className={`min-h-[34px] pl-2.5 pr-1 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isInspected
                            ? 'bg-primary/12 border-primary text-ink ring-1 ring-primary/30'
                            : 'bg-surface-subtle border-edge text-ink'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setInspectedTagSlug((prev) =>
                              prev === tag.slug ? null : tag.slug
                            )
                          }
                          title={
                            tag.detail
                              ? `${meta.badgeTitle}: ${tag.detail}`
                              : meta.badgeTitle
                          }
                          className="inline-flex items-center gap-1.5 text-left cursor-pointer"
                        >
                          <Icon name={meta.icon} className="w-3 h-3 opacity-70 shrink-0" />
                          <span>{displayLabel}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRemoveTag(tag.slug)}
                          aria-label={`Remove topic ${displayLabel} (${meta.label})`}
                          title={`Remove "${displayLabel}"`}
                          className="w-6 h-6 rounded-md text-ink-muted hover:text-danger hover:bg-danger/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <span aria-hidden="true">×</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {inspectedTag && (
                  <div
                    data-tag-provenance-inspector="true"
                    className="rounded-xl bg-surface-subtle/90 border border-primary/35 p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        #{inspectedTag.slug} · {inspectedTag.label || humanizeTagSlug(inspectedTag.slug)}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                        Source: {TAG_SOURCE_META[inspectedTag.source]?.label || inspectedTag.source}
                        {inspectedTag.confidence ? ` · ${inspectedTag.confidence} confidence` : ''}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-ink-secondary break-words">
                      {inspectedTag.detail
                        ? `Match reason: ${inspectedTag.detail}`
                        : `Applied from ${TAG_SOURCE_META[inspectedTag.source]?.label || inspectedTag.source}.`}
                    </p>
                  </div>
                )}

                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-muted pt-0.5"
                  aria-label="Topic source legend"
                >
                  {SOURCE_LEGEND_ORDER.map((sourceKey) => {
                    const meta = TAG_SOURCE_META[sourceKey];
                    return (
                      <span
                        key={sourceKey}
                        className="inline-flex items-center gap-1 whitespace-nowrap"
                        title={meta.badgeTitle}
                      >
                        <Icon name={meta.icon} className="w-2.5 h-2.5 opacity-75" />
                        <span>{meta.label}</span>
                      </span>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-xs text-ink-muted italic">
                No tags yet. Use AI Tag Assistant, Quick Rules, or pick from the catalog below.
              </p>
            )}
          </div>

          {/* Browse Popular & All Genres */}
          <div className="space-y-2.5 pt-2 border-t border-edge-subtle">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Browse Genres &amp; Themes
            </p>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-muted">
                <Icon name="search" className="w-4 h-4" />
              </span>
              <ClearableInput
                id="genres-sheet-browse-search"
                value={browseSearch}
                onValueChange={setBrowseSearch}
                placeholder="Filter genres…"
                className="w-full h-10 pl-10 pr-8 rounded-xl bg-surface-subtle border border-edge text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filteredGenres.map((label) => {
                const active = tagSlugs.includes(normalizeTagSlug(label));
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => toggleBrowseGenre(label)}
                    aria-pressed={active}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary/10 border-primary text-primary'
                        : 'bg-surface-subtle/75 border-edge text-ink hover:border-primary/40'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    {active && <Icon name="check" className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-edge-subtle bg-surface flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[110px] px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
