import React from 'react';
import { useApp } from '../../context/AppContext.js';
import { Icon } from '../common/Icon.js';
import { AVATAR_TONES } from '../../config/index.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import {
  BOOK_HIGHLIGHT_OPTIONS,
  DESCRIPTION_FILTER_OPTIONS,
  INTERACTIVE_BOOK_CATEGORIES,
  MEDIA_MEMORY_OPTIONS,
  MIN_STAR_OPTIONS,
  RATING_SOURCE_OPTIONS,
} from '../../features/catalog/library-filters.js';
import type { HomeEntityHubKind } from '../../types/models.js';

export type DescriptionFilterMode = 'all' | 'has-description' | 'missing-description';
export type RatingSourceFilterMode = 'any' | 'yours' | 'google-books' | 'open-library';

export interface LibraryFilterControlsProps {
  catalogFilter: string;
  setCatalogFilter: (filter: string) => void;
  selectedFormats: string[];
  setSelectedFormats: React.Dispatch<React.SetStateAction<string[]>>;
  selectedInteractive: string[];
  setSelectedInteractive: React.Dispatch<React.SetStateAction<string[]>>;
  selectedMediaFilters: string[];
  setSelectedMediaFilters: React.Dispatch<React.SetStateAction<string[]>>;
  descriptionFilter: DescriptionFilterMode;
  setDescriptionFilter: (mode: DescriptionFilterMode) => void;
  minStars: number;
  setMinStars: (stars: number) => void;
  ratingSource: RatingSourceFilterMode;
  setRatingSource: (src: RatingSourceFilterMode) => void;
  selectedStages: string[];
  setSelectedStages: React.Dispatch<React.SetStateAction<string[]>>;
  selectedLanguages: string[];
  setSelectedLanguages: React.Dispatch<React.SetStateAction<string[]>>;
  selectedHighlights: string[];
  setSelectedHighlights: React.Dispatch<React.SetStateAction<string[]>>;
  selectedThemes: string[];
  setSelectedThemes: React.Dispatch<React.SetStateAction<string[]>>;
  ownerFilter: string;
  setOwnerFilter: (filter: string) => void;
  selectedOwners: string[];
  setSelectedOwners: React.Dispatch<React.SetStateAction<string[]>>;
  conditionFilter: string;
  setConditionFilter: (filter: string) => void;
  freshnessFilter: string;
  setFreshnessFilter: (filter: string) => void;
  sortBy: string;
  setSortBy: (sort: string) => void;
  availableThemes: Array<{ tag: string; count: number }>;
  availableLanguages: Array<{ code: string; label: string; count: number }>;
  ownerChoices: Array<{ key: string; label: string; initial: string; tone: string }>;
  effectiveOwners: string[];
  activeHubSummary?: { kind: HomeEntityHubKind; name: string } | null;
  hubKindCounts?: Record<HomeEntityHubKind, number>;
  onOpenEntityDirectory?: (kind: HomeEntityHubKind) => void;
}

interface FilterSectionHeaderProps {
  id: string;
  title: string;
  activeCount?: number;
  onClear?: () => void;
  multiSelect?: boolean;
  rightSlot?: React.ReactNode;
}

const FilterSectionHeader: React.FC<FilterSectionHeaderProps> = ({
  id,
  title,
  activeCount = 0,
  onClear,
  multiSelect = false,
  rightSlot,
}) => (
  <div className="flex items-center justify-between gap-2 min-w-0">
    <h3
      id={id}
      className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted whitespace-nowrap truncate min-w-0"
    >
      {title}
    </h3>
    {rightSlot ? (
      <div className="shrink-0 whitespace-nowrap">{rightSlot}</div>
    ) : activeCount > 0 && onClear ? (
      <button
        type="button"
        onClick={onClear}
        className="text-[11px] font-semibold text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
      >
        Clear ({activeCount})
      </button>
    ) : multiSelect ? (
      <span className="text-[10px] font-medium text-ink-muted/80 whitespace-nowrap shrink-0">
        Multi
      </span>
    ) : null}
  </div>
);

const INTERACTIVE_UI_META: Record<string, { shortLabel: string; icon: string }> = {
  'any-interactive': { shortLabel: 'All Interactive', icon: 'sparkles' },
  'sound-music-book': { shortLabel: 'Sound', icon: 'volume2' },
  'lift-the-flap': { shortLabel: 'Lift-the-Flap', icon: 'flip' },
  'slide-and-see': { shortLabel: 'Sliders', icon: 'sliders' },
  'touch-and-feel': { shortLabel: 'Touch & Feel', icon: 'hand' },
  'search-and-find': { shortLabel: 'Peek-Through', icon: 'eye' },
  'pop-up': { shortLabel: 'Pop-Up', icon: 'wand' },
  'puppet-tabbed': { shortLabel: 'Puppet & Bath', icon: 'smile' },
};

const MEDIA_UI_META: Record<string, { shortLabel: string; icon: string; idleIconClass: string }> = {
  comments: { shortLabel: 'Notes', icon: 'messageCircle', idleIconClass: 'text-info' },
  voice: { shortLabel: 'Voice', icon: 'mic', idleIconClass: 'text-accent' },
  images: { shortLabel: 'Photos', icon: 'photo', idleIconClass: 'text-success' },
};

const HIGHLIGHT_UI_META: Record<string, { shortLabel: string; icon: string }> = {
  'in-series': { shortLabel: 'In Series', icon: 'layers' },
  'family-memories': { shortLabel: 'Has Memories', icon: 'heart' },
  'has-cover': { shortLabel: 'Has Cover', icon: 'photo' },
  'missing-cover': { shortLabel: 'No Cover', icon: 'eyeOff' },
  'unrated-by-us': { shortLabel: 'Unrated', icon: 'star' },
};

const RATING_SOURCE_UI_META: Record<string, { shortLabel: string; icon: string }> = {
  any: { shortLabel: 'Any Source', icon: 'star' },
  yours: { shortLabel: 'Family Stars', icon: 'profiles' },
  'google-books': { shortLabel: 'Google Books', icon: 'globe' },
  'open-library': { shortLabel: 'Open Library', icon: 'bookOpen' },
};

const DESCRIPTION_UI_META: Record<string, { shortLabel: string; icon?: string }> = {
  all: { shortLabel: 'Any' },
  'has-description': { shortLabel: 'Has Info', icon: 'fileText' },
  'missing-description': { shortLabel: 'Missing', icon: 'info' },
};

const STAGE_SHORT_LABELS: Record<string, string> = {
  'board-toddler': 'Board (0–3)',
  'picture-book': 'Picture (3–6)',
  'early-reader': 'Early (5–8)',
  'chapter-book': 'Chapter (7–12)',
  'middle-grade': 'Middle Grade',
  'teen-ya': 'Teen / YA',
  adult: 'Adult',
};

const FRESHNESS_SHORT_LABELS: Record<string, { shortLabel: string; icon?: string }> = {
  all: { shortLabel: 'Any History' },
  'long-unseen': { shortLabel: 'Long Unseen', icon: 'clock' },
  'never-rotated': { shortLabel: 'Never Rotated', icon: 'sparkles' },
  ready: { shortLabel: 'Ready Now', icon: 'checkCircle' },
  'in-cooldown': { shortLabel: 'In Cooldown', icon: 'pause' },
  unread: { shortLabel: 'Unread', icon: 'book' },
};

const SORT_SHORT_LABELS: Record<string, string> = {
  default: 'Default',
  'highest-rated': 'Highest Rated',
  'recently-added': 'Recently Added',
  'longest-off-shelf': 'Longest Unseen',
  'recently-rotated': 'Recently Rotated',
  title: 'Title (A–Z)',
};

export const LibraryFilterControls: React.FC<LibraryFilterControlsProps> = ({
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
  activeHubSummary,
  hubKindCounts,
  onOpenEntityDirectory,
}) => {
  const { state, activeProfile } = useApp();

  const showRotationHistory = state.settings?.enableRotationHistoryInsights !== false;

  const shelfOptions = [
    {
      id: 'all',
      label: 'Owned',
      title: 'Books in your household library (excludes Wishlist & Discovery)',
      icon: 'home',
      activeIcon: 'homeFilled',
      spanFull: false,
    },
    {
      id: 'loved',
      label: 'Loved',
      title: 'Loved favorites',
      icon: 'heart',
      activeIcon: 'heartFilled',
      spanFull: false,
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      title: 'Books on your wishlist',
      icon: 'bookmark',
      activeIcon: 'bookmarkFilled',
      spanFull: false,
    },
    {
      id: 'interested',
      label: 'Discovery',
      title: 'Discovery Catalog',
      icon: 'compass',
      activeIcon: 'compass',
      spanFull: false,
    },
  ];

  const formatOptions = [
    { id: 'board-book', label: 'Board Book', icon: 'layers' },
    { id: 'paperback', label: 'Paperback', icon: 'bookOpen' },
    { id: 'hardcover', label: 'Hardcover', icon: 'book' },
  ];

  const stageOptions = [
    { id: 'board-toddler', label: 'Board (0–3)' },
    { id: 'picture-book', label: 'Picture (3–6)' },
    { id: 'early-reader', label: 'Early Reader (5–8)' },
    { id: 'chapter-book', label: 'Chapter (7–12)' },
    { id: 'middle-grade', label: 'Middle Grade' },
    { id: 'teen-ya', label: 'Teen / YA' },
    { id: 'adult', label: 'Adult' },
  ];

  const freshnessOptions = [
    { id: 'all', label: 'Any Shelf History' },
    { id: 'long-unseen', label: 'Long Unseen (2+ cycles / Never)' },
    { id: 'never-rotated', label: 'Never Rotated' },
    { id: 'ready', label: 'Ready (Out of Cooldown)' },
    { id: 'in-cooldown', label: 'In Cooldown' },
    { id: 'unread', label: 'Unread' },
  ];

  const sortOptions = [
    { id: 'default', label: 'Library Default' },
    { id: 'highest-rated', label: 'Highest Rated' },
    { id: 'recently-added', label: 'Recently Added' },
    ...(showRotationHistory
      ? [
          { id: 'longest-off-shelf', label: 'Longest Off-Shelf First' },
          { id: 'recently-rotated', label: 'Recently Rotated First' },
        ]
      : []),
    { id: 'title', label: 'Title (A–Z)' },
  ];

  const conditionOptions = [
    { id: 'all', label: 'Any Condition', shortLabel: 'Any', icon: '' },
    { id: 'good', label: 'Good Only', shortLabel: 'Good', icon: 'checkCircle' },
    {
      id: 'needs-care',
      label: 'Needs Care (Torn / Broken / Retired)',
      shortLabel: 'Needs Care',
      icon: 'shield',
    },
  ];

  const toggleItem = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    val: string,
    caseInsensitive = false
  ) => {
    setter((prev) => {
      if (caseInsensitive) {
        const lower = val.toLowerCase();
        return prev.some((x) => x.toLowerCase() === lower)
          ? prev.filter((x) => x.toLowerCase() !== lower)
          : [...prev, val];
      }
      return prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val];
    });
  };

  const toggleOwner = (ownerKey: string) => {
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

  const getShelfButtonClass = (id: string, active: boolean) => {
    if (id === 'wishlist') {
      return active
        ? 'bg-accent text-accent-fg border border-accent shadow-2xs'
        : 'bg-surface border border-edge text-accent hover:bg-surface-subtle';
    }
    if (id === 'loved') {
      return active
        ? 'bg-loved text-loved-fg border border-loved shadow-2xs'
        : 'bg-surface border border-edge text-danger hover:bg-surface-subtle';
    }
    if (id === 'interested') {
      return active
        ? 'bg-ink-secondary text-surface border border-ink-secondary shadow-2xs'
        : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle';
    }
    return active
      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
      : 'bg-surface border border-edge text-ink hover:bg-surface-subtle';
  };

  return (
    <div className="space-y-4 text-left">
      {/* Group 1: Shelf */}
      <section aria-labelledby="filter-group-shelf" className="space-y-2">
        <FilterSectionHeader
          id="filter-group-shelf"
          title="Shelf"
          rightSlot={
            catalogFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setCatalogFilter('all')}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        />
        <div className="grid grid-cols-2 gap-1.5">
          {shelfOptions.map((opt) => {
            const active = catalogFilter === opt.id;
            const iconName = active && opt.activeIcon ? opt.activeIcon : opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                data-action="set-catalog-filter"
                data-filter={opt.id}
                aria-pressed={active ? 'true' : 'false'}
                title={opt.title}
                onClick={() => setCatalogFilter(opt.id)}
                className={`min-h-[38px] lg:min-h-[35px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  opt.spanFull ? 'col-span-2' : ''
                } ${getShelfButtonClass(opt.id, active)}`}
              >
                <Icon
                  name={iconName}
                  className={`w-3.5 h-3.5 shrink-0 ${
                    !active && opt.id === 'owned' ? 'text-success' : ''
                  }`}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 1b: Characters, Authors, Illustrators & Series */}
      {onOpenEntityDirectory && (
        <section
          aria-labelledby="filter-group-entities"
          className="pt-3.5 border-t border-edge-subtle space-y-2"
        >
          <FilterSectionHeader
            id="filter-group-entities"
            title="Characters & Creators"
            rightSlot={
              activeHubSummary ? (
                <span className="text-[11px] font-semibold text-primary truncate max-w-[130px] inline-block align-bottom">
                  {activeHubSummary.name}
                </span>
              ) : undefined
            }
          />
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { kind: 'character' as const, label: 'Characters', icon: 'profiles' },
                { kind: 'author' as const, label: 'Authors', icon: 'feather' },
                { kind: 'illustrator' as const, label: 'Illustrators', icon: 'palette' },
                { kind: 'series' as const, label: 'Series', icon: 'layers' },
              ]
            ).map((entry) => {
              const count = hubKindCounts?.[entry.kind] ?? 0;
              const isActive = activeHubSummary?.kind === entry.kind;
              return (
                <button
                  key={entry.kind}
                  type="button"
                  data-action="open-library-entity-directory"
                  data-hub-kind={entry.kind}
                  disabled={count === 0}
                  onClick={() => onOpenEntityDirectory(entry.kind)}
                  className={`min-h-[38px] lg:min-h-[35px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isActive
                      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                      : 'bg-surface border border-edge text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Icon
                      name={entry.icon}
                      className={`w-3.5 h-3.5 shrink-0 ${isActive ? '' : 'text-ink-muted'}`}
                    />
                    <span>{entry.label}</span>
                  </span>
                  {count > 0 && (
                    <span className="font-mono-tabular text-[10px] opacity-80 shrink-0">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Group 2: Format / Binding (Multi-select) */}
      <section
        aria-labelledby="filter-group-format"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-format"
          title="Book Type"
          multiSelect
          activeCount={selectedFormats.length}
          onClear={() => setSelectedFormats([])}
        />
        <div className="flex flex-wrap gap-1.5">
          {formatOptions.map((fmt) => {
            const active = selectedFormats.includes(fmt.id);
            return (
              <button
                key={fmt.id}
                type="button"
                data-action="toggle-library-format"
                data-format={fmt.id}
                aria-pressed={active ? 'true' : 'false'}
                onClick={() => toggleItem(setSelectedFormats, fmt.id)}
                className={`flex-1 min-w-[104px] min-h-[38px] lg:min-h-[35px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon
                  name={fmt.icon}
                  className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                />
                <span>{fmt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 3: Interactive & Sensory Features */}
      <section
        aria-labelledby="filter-group-interactive"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-interactive"
          title="Interactive & Sensory"
          multiSelect
          activeCount={selectedInteractive.length}
          onClear={() => setSelectedInteractive([])}
        />
        <div className="grid grid-cols-2 gap-1.5">
          {INTERACTIVE_BOOK_CATEGORIES.map((feat) => {
            const active = selectedInteractive.includes(feat.id);
            const uiMeta = INTERACTIVE_UI_META[feat.id] || {
              shortLabel: feat.shortLabel || feat.label,
              icon: 'sparkles',
            };
            return (
              <button
                key={feat.id}
                type="button"
                data-action="toggle-library-interactive"
                data-interactive={feat.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={feat.label}
                title={feat.label}
                onClick={() => toggleItem(setSelectedInteractive, feat.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon
                  name={uiMeta.icon}
                  className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-primary/80'}`}
                />
                <span>{uiMeta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 4: Family Memories & Media */}
      <section
        aria-labelledby="filter-group-media"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-media"
          title="Memories & Media"
          multiSelect
          activeCount={selectedMediaFilters.length}
          onClear={() => setSelectedMediaFilters([])}
        />
        <div className="grid grid-cols-3 gap-1.5">
          {MEDIA_MEMORY_OPTIONS.map((opt) => {
            const active = selectedMediaFilters.includes(opt.id);
            const uiMeta = MEDIA_UI_META[opt.id] || {
              shortLabel: opt.label,
              icon: 'stickyNote',
              idleIconClass: 'text-ink-muted',
            };
            return (
              <button
                key={opt.id}
                type="button"
                data-action="toggle-library-media"
                data-media={opt.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => toggleItem(setSelectedMediaFilters, opt.id)}
                className={`min-h-[38px] lg:min-h-[35px] px-2 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon
                  name={uiMeta.icon}
                  className={`w-3.5 h-3.5 shrink-0 ${active ? '' : uiMeta.idleIconClass}`}
                />
                <span>{uiMeta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 5: Star Ratings (Family vs Google Books / Open Library) */}
      <section
        aria-labelledby="filter-group-stars"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-stars"
          title="Stars & Ratings"
          rightSlot={
            minStars > 0 || ratingSource !== 'any' ? (
              <button
                type="button"
                onClick={() => {
                  setMinStars(0);
                  setRatingSource('any');
                }}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        />
        <div className="grid grid-cols-4 gap-1.5">
          {MIN_STAR_OPTIONS.map((opt) => {
            const active = minStars === opt.value;
            const thresholdText = opt.value > 0 ? `${opt.value}+` : 'Any';
            return (
              <button
                key={opt.value}
                type="button"
                data-action="set-library-min-stars"
                data-stars={opt.value}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={opt.label}
                onClick={() => setMinStars(opt.value)}
                className={`min-h-[36px] lg:min-h-[34px] px-1.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                {opt.value > 0 && (
                  <Icon
                    name="starFilled"
                    className={`w-3 h-3 shrink-0 ${active ? 'text-primary-fg' : 'text-accent'}`}
                  />
                )}
                <span className="font-mono-tabular">{thresholdText}</span>
              </button>
            );
          })}
        </div>
        <div className="space-y-1.5 pt-0.5">
          <p className="text-[10px] font-medium text-ink-muted">Rating Source</p>
          <div className="grid grid-cols-2 gap-1.5">
            {RATING_SOURCE_OPTIONS.map((src) => {
              const active = ratingSource === src.id;
              const uiMeta = RATING_SOURCE_UI_META[src.id] || {
                shortLabel: src.label,
                icon: 'star',
              };
              return (
                <button
                  key={src.id}
                  type="button"
                  data-action="set-library-rating-source"
                  data-rating-source={src.id}
                  aria-pressed={active ? 'true' : 'false'}
                  aria-label={src.label}
                  title={src.label}
                  onClick={() => setRatingSource(src.id)}
                  className={`min-h-[34px] lg:min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                      : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <Icon
                    name={uiMeta.icon}
                    className={`w-3 h-3 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                  />
                  <span>{uiMeta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Group 6: Description & Catalog Details */}
      <section
        aria-labelledby="filter-group-description"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-description"
          title="Description"
          rightSlot={
            descriptionFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setDescriptionFilter('all')}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        />
        <div className="grid grid-cols-3 gap-1.5">
          {DESCRIPTION_FILTER_OPTIONS.map((opt) => {
            const active = descriptionFilter === opt.id;
            const uiMeta = DESCRIPTION_UI_META[opt.id] || { shortLabel: opt.label };
            return (
              <button
                key={opt.id}
                type="button"
                data-action="set-library-description-filter"
                data-description-filter={opt.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => setDescriptionFilter(opt.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-2 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                {uiMeta.icon && (
                  <Icon
                    name={uiMeta.icon}
                    className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                  />
                )}
                <span>{uiMeta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 7: Owner / Reader */}
      <section
        aria-labelledby="filter-group-owner"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-owner"
          title="Owner / Reader"
          rightSlot={
            effectiveOwners.length > 0 ? (
              <button
                type="button"
                data-action="set-owner-filter"
                data-owner="all"
                onClick={() => {
                  setOwnerFilter('all');
                  setSelectedOwners([]);
                }}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Include All
              </button>
            ) : (
              <span className="text-[10px] font-medium text-ink-muted/80">All included</span>
            )
          }
        />
        <div className="flex flex-wrap gap-1.5">
          {ownerChoices.map((chip) => {
            const active = effectiveOwners.some(
              (o) => o.toLowerCase() === chip.key.toLowerCase()
            );
            return (
              <button
                key={chip.key}
                type="button"
                data-action="toggle-library-owner"
                data-owner={chip.key}
                aria-pressed={active ? 'true' : 'false'}
                onClick={() => toggleOwner(chip.key)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink hover:bg-surface-subtle'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[9px] font-bold inline-flex items-center justify-center shrink-0 ${
                    AVATAR_TONES[chip.tone] || AVATAR_TONES.teal
                  }`}
                >
                  {chip.initial}
                </span>
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 8: Reading Stage */}
      <section
        aria-labelledby="filter-group-stage"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-stage"
          title="Reading Stage"
          multiSelect
          activeCount={selectedStages.length}
          onClear={() => setSelectedStages([])}
        />
        <div className="grid grid-cols-2 gap-1.5">
          {stageOptions.map((st) => {
            const active = selectedStages.includes(st.id);
            return (
              <button
                key={st.id}
                type="button"
                data-action="toggle-library-stage"
                data-stage={st.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={st.label}
                title={st.label}
                onClick={() => toggleItem(setSelectedStages, st.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer ${
                  st.id === 'adult' ? 'col-span-2' : ''
                } ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <span>{STAGE_SHORT_LABELS[st.id] || st.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 9: Language (when multiple languages exist) */}
      {availableLanguages.length > 1 && (
        <section
          aria-labelledby="filter-group-language"
          className="pt-3.5 border-t border-edge-subtle space-y-2"
        >
          <FilterSectionHeader
            id="filter-group-language"
            title="Language"
            multiSelect
            activeCount={selectedLanguages.length}
            onClear={() => setSelectedLanguages([])}
          />
          <div className="flex flex-wrap gap-1.5">
            {availableLanguages.map((lang) => {
              const active = selectedLanguages.includes(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  data-action="toggle-library-language"
                  data-language={lang.code}
                  aria-pressed={active ? 'true' : 'false'}
                  onClick={() => toggleItem(setSelectedLanguages, lang.code)}
                  className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                      : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <Icon
                    name="globe"
                    className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                  />
                  <span>{lang.label}</span>
                  <span className="text-[10px] font-mono-tabular opacity-75">{lang.count}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Group 10: Quick Library Highlights */}
      <section
        aria-labelledby="filter-group-highlights"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-highlights"
          title="Quick Highlights"
          multiSelect
          activeCount={selectedHighlights.length}
          onClear={() => setSelectedHighlights([])}
        />
        <div className="grid grid-cols-2 gap-1.5">
          {BOOK_HIGHLIGHT_OPTIONS.map((hl, idx) => {
            const active = selectedHighlights.includes(hl.id);
            const uiMeta = HIGHLIGHT_UI_META[hl.id] || {
              shortLabel: hl.label,
              icon: 'sparkles',
            };
            const isLastOdd =
              BOOK_HIGHLIGHT_OPTIONS.length % 2 === 1 && idx === BOOK_HIGHLIGHT_OPTIONS.length - 1;
            return (
              <button
                key={hl.id}
                type="button"
                data-action="toggle-library-highlight"
                data-highlight={hl.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={hl.label}
                title={hl.label}
                onClick={() => toggleItem(setSelectedHighlights, hl.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isLastOdd ? 'col-span-2 justify-center' : ''
                } ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon
                  name={uiMeta.icon}
                  className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                />
                <span>{uiMeta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 11: Themes & Topics */}
      {availableThemes.length > 0 && (
        <section
          aria-labelledby="filter-group-themes"
          className="pt-3.5 border-t border-edge-subtle space-y-2"
        >
          <FilterSectionHeader
            id="filter-group-themes"
            title="Themes & Topics"
            multiSelect
            activeCount={selectedThemes.length}
            onClear={() => setSelectedThemes([])}
          />
          <div className="flex flex-wrap gap-1.5">
            {availableThemes.map((item) => {
              const active = selectedThemes.some(
                (t) => t.toLowerCase() === item.tag.toLowerCase()
              );
              return (
                <button
                  key={item.tag}
                  type="button"
                  data-action="toggle-library-theme"
                  data-theme-tag={item.tag}
                  aria-pressed={active ? 'true' : 'false'}
                  onClick={() => toggleItem(setSelectedThemes, item.tag, true)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                      : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span>{item.tag}</span>
                  <span className="text-[10px] font-mono-tabular opacity-75">{item.count}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Group 12: Freshness (when Rotation History enabled) */}
      {showRotationHistory && (
        <section
          aria-labelledby="filter-group-freshness"
          className="pt-3.5 border-t border-edge-subtle space-y-2"
        >
          <FilterSectionHeader
            id="filter-group-freshness"
            title="Shelf Freshness"
            rightSlot={
              freshnessFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setFreshnessFilter('all')}
                  className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  Reset
                </button>
              ) : undefined
            }
          />
          <div className="grid grid-cols-2 gap-1.5">
            {freshnessOptions.map((opt) => {
              const active = freshnessFilter === opt.id;
              const uiMeta = FRESHNESS_SHORT_LABELS[opt.id] || { shortLabel: opt.label };
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-action="set-library-freshness"
                  data-freshness={opt.id}
                  aria-pressed={active ? 'true' : 'false'}
                  aria-label={opt.label}
                  title={opt.label}
                  onClick={() => setFreshnessFilter(opt.id)}
                  className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                      : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  {uiMeta.icon && (
                    <Icon
                      name={uiMeta.icon}
                      className={`w-3.5 h-3.5 shrink-0 ${active ? '' : 'text-ink-muted'}`}
                    />
                  )}
                  <span>{uiMeta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Group 13: Sort Order */}
      <section
        aria-labelledby="filter-group-sort"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-sort"
          title="Sort Order"
          rightSlot={
            sortBy !== 'default' ? (
              <button
                type="button"
                onClick={() => setSortBy('default')}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        />
        <div className="grid grid-cols-2 gap-1.5">
          {sortOptions.map((opt) => {
            const active = sortBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-action="set-library-sort"
                data-sort={opt.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => setSortBy(opt.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-between gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <span>{SORT_SHORT_LABELS[opt.id] || opt.label}</span>
                {active && <Icon name="check" className="w-3 h-3 shrink-0 opacity-90" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Group 14: Book Care / Condition */}
      <section
        aria-labelledby="filter-group-condition"
        className="pt-3.5 border-t border-edge-subtle space-y-2"
      >
        <FilterSectionHeader
          id="filter-group-condition"
          title="Book Care"
          rightSlot={
            conditionFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setConditionFilter('all')}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        />
        <div className="flex items-center gap-1.5">
          {conditionOptions.map((cond) => {
            const active = conditionFilter === cond.id;
            return (
              <button
                key={cond.id}
                type="button"
                data-action="set-library-condition"
                data-condition-filter={cond.id}
                aria-pressed={active ? 'true' : 'false'}
                aria-label={cond.label}
                title={cond.label}
                onClick={() => setConditionFilter(cond.id)}
                className={`min-h-[36px] lg:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  cond.id === 'needs-care' ? 'flex-1' : 'shrink-0'
                } ${
                  active
                    ? cond.id === 'needs-care'
                      ? 'bg-warning text-warning-fg border border-warning shadow-2xs'
                      : 'bg-primary text-primary-fg border border-primary shadow-2xs'
                    : cond.id === 'needs-care'
                      ? 'bg-surface border border-edge text-warning hover:bg-surface-subtle'
                      : 'bg-surface border border-edge text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                {cond.icon && (
                  <Icon
                    name={cond.icon}
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active
                        ? ''
                        : cond.id === 'good'
                          ? 'text-success'
                          : ''
                    }`}
                  />
                )}
                <span>{cond.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

interface FilterDrawerProps extends LibraryFilterControlsProps {
  isOpen: boolean;
  onClose: () => void;
  filteredCount: number;
  activeFilterCount: number;
  onResetAll: () => void;
}

export const FilterDrawer: React.FC<FilterDrawerProps> = ({
  isOpen,
  onClose,
  filteredCount,
  activeFilterCount,
  onResetAll,
  ...controlProps
}) => {
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  if (!shouldRender) return null;

  return (
    <div
      ref={backdropRef}
      data-library-filter-drawer="true"
      data-backdrop-action="close-library-filters"
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim sm:backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden lg:hidden${
        isClosing ? ' is-closing' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-filter-drawer-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-lg sm:max-w-xl h-[92dvh] sm:h-auto sm:max-h-[88dvh] bg-surface rounded-t-3xl sm:rounded-2xl border border-edge shadow-2xl flex flex-col overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Pinned Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center shrink-0">
              <Icon name="filter" className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="library-filter-drawer-title"
                className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight truncate"
              >
                Filter Library
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 truncate">
                {activeFilterCount > 0
                  ? `${activeFilterCount} active filter${activeFilterCount === 1 ? '' : 's'} · ${filteredCount.toLocaleString()} ${filteredCount === 1 ? 'book' : 'books'}`
                  : 'Refine by shelf, type, reader & more'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-action="close-library-filters"
            onClick={onClose}
            aria-label="Close filters sheet"
            className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Filter Controls */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-5 py-4">
          <LibraryFilterControls {...controlProps} />
        </div>

        {/* Pinned Footer Actions */}
        <div className="px-5 pt-3 pb-4 border-t border-edge-subtle bg-surface shrink-0 flex items-center justify-between gap-2.5">
          <button
            type="button"
            data-action="reset-library-filters"
            disabled={activeFilterCount === 0}
            onClick={onResetAll}
            className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-elevated disabled:opacity-45 border border-edge text-xs font-semibold text-ink transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          >
            Reset
          </button>

          <button
            type="button"
            data-action="close-library-filters"
            onClick={onClose}
            className="flex-1 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold shadow-xs transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          >
            Show <span className="font-mono-tabular">{filteredCount}</span>{' '}
            {filteredCount === 1 ? 'Book' : 'Books'}
          </button>
        </div>
      </div>
    </div>
  );
};
