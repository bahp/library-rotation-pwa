import React, { useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';
import { CoverBadgeChip, CoverTopScrim, getCornerPositionClass } from '../common/CoverBadgeChip.js';
import {
  AVATAR_TONES,
  COVER_BADGE_COLOR_SWATCHES,
  COVER_BADGE_DISPLAY_MODES,
  COVER_BADGE_ICON_OPTIONS,
  COVER_BADGE_KEYS,
  COVER_BADGE_POSITIONS,
  DEFAULT_COVER_BADGE_CONFIG,
  createDefaultCoverBadgeConfig,
} from '../../config/index.js';
import {
  useCoverBadgeSettings,
  type CoverBadgeDisplayMode,
  type CoverBadgeItemConfig,
  type CoverBadgeKey,
  type CoverBadgePlacement,
  type CoverBadgePosition,
  type CoverBadgeStyle,
  type CoverBadgeTopScrim,
} from '../../context/CoverBadgeContext.js';
import type { Book, ChildProfile, CoverAspectRatio, CoverCornerStyle } from '../../types/models.js';

interface CoverBadgeSettingsSectionProps {
  sampleBook?: Book | null;
  profiles?: ChildProfile[];
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  onChangeStyle: (style: CoverBadgeStyle) => void | Promise<void>;
  onChangeTopScrim: (scrim: CoverBadgeTopScrim) => void | Promise<void>;
  onChangePlacement: (placement: CoverBadgePlacement) => void | Promise<void>;
  onChangeShowPill: (show: boolean) => void | Promise<void>;
  onChangeShowBorder: (show: boolean) => void | Promise<void>;
  onChangeKeepIconColor: (keep: boolean) => void | Promise<void>;
  onChangeShowOwners: (show: boolean) => void | Promise<void>;
  onChangeConfig: (nextConfig: Record<CoverBadgeKey, CoverBadgeItemConfig>) => void | Promise<void>;
}

type SectionId = 'style' | 'backdrop' | 'placement' | 'badges';

const POSITION_LABELS: Record<CoverBadgePosition, string> = {
  'top-left': 'Top-left',
  'top-right': 'Top-right',
  'bottom-left': 'Bottom-left',
  'bottom-right': 'Bottom-right',
};

const DISPLAY_LABELS: Record<CoverBadgeDisplayMode, string> = {
  both: 'Icon & text',
  icon: 'Icon only',
  text: 'Text only',
};

const STYLE_LABELS: Record<CoverBadgeStyle, string> = {
  white: 'White',
  tinted: 'Tinted',
  solid: 'Solid',
  overlay: 'Overlay glass',
};

const SCRIM_LABELS: Record<CoverBadgeTopScrim, string> = {
  none: 'None',
  corners: 'Corners only',
  top: 'Full top edge',
};

interface SettingSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel: string;
  dataAttr?: string;
  onToggle: () => void;
}

const SettingSwitchRow: React.FC<SettingSwitchRowProps> = ({
  title,
  description,
  checked,
  disabled = false,
  ariaLabel,
  dataAttr,
  onToggle,
}) => (
  <div
    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-opacity ${
      disabled ? 'opacity-50' : ''
    }`}
  >
    <div className="min-w-0">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <p className="text-[11px] text-ink-secondary leading-snug mt-0.5">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      {...(dataAttr ? { [dataAttr]: 'true' } : {})}
      disabled={disabled}
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      } ${checked && !disabled ? 'bg-primary' : 'bg-edge'}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

interface CollapsibleGroupProps {
  id: SectionId;
  title: string;
  summary: string;
  icon: string;
  isOpen: boolean;
  onToggle: (id: SectionId) => void;
  children: React.ReactNode;
}

const CollapsibleGroup: React.FC<CollapsibleGroupProps> = ({
  id,
  title,
  summary,
  icon,
  isOpen,
  onToggle,
  children,
}) => (
  <div
    data-cover-settings-group={id}
    className="rounded-xl border border-edge bg-surface overflow-hidden"
  >
    <button
      type="button"
      onClick={() => onToggle(id)}
      aria-expanded={isOpen}
      className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-surface-subtle/70 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-surface-subtle border border-edge-subtle flex items-center justify-center shrink-0 text-ink-secondary">
          <Icon name={icon} className="w-3.5 h-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink truncate">{title}</p>
          <p className="text-[11px] text-ink-muted truncate">{summary}</p>
        </div>
      </div>
      <Icon
        name="chevronDown"
        className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-150 ${
          isOpen ? 'rotate-180' : ''
        }`}
      />
    </button>
    {isOpen && (
      <div className="border-t border-edge-subtle p-3.5 space-y-3 bg-surface-subtle/35">
        {children}
      </div>
    )}
  </div>
);

export const CoverBadgeSettingsSection: React.FC<CoverBadgeSettingsSectionProps> = ({
  sampleBook = null,
  profiles = [],
  aspectRatio = 'portrait',
  cornerStyle = 'rounded',
  onChangeStyle,
  onChangeTopScrim,
  onChangePlacement,
  onChangeShowPill,
  onChangeShowBorder,
  onChangeKeepIconColor,
  onChangeShowOwners,
  onChangeConfig,
}) => {
  const {
    badgeStyle,
    topScrim,
    badgePlacement,
    showPill,
    showBorder,
    keepIconColor,
    showOwners,
    badgeConfig,
  } = useCoverBadgeSettings();
  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>({
    style: true,
    backdrop: false,
    placement: false,
    badges: false,
  });
  const [expandedKey, setExpandedKey] = useState<CoverBadgeKey | null>(null);
  const [previewSurface, setPreviewSurface] = useState<'book' | 'bright'>(
    sampleBook ? 'book' : 'bright'
  );

  const toggleSection = (id: SectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateBadge = (key: CoverBadgeKey, patch: Partial<CoverBadgeItemConfig>) => {
    const next = {
      ...badgeConfig,
      [key]: {
        ...badgeConfig[key],
        ...patch,
      },
    };
    void onChangeConfig(next);
  };

  const resetBadge = (key: CoverBadgeKey) => {
    const def = DEFAULT_COVER_BADGE_CONFIG[key];
    updateBadge(key, {
      enabled: def.enabled,
      icon: def.icon,
      color: def.color,
      label: def.label,
      position: def.position,
      display: def.display,
    });
  };

  const resetAll = () => {
    void onChangeStyle('white');
    void onChangeTopScrim('none');
    void onChangePlacement('inset');
    void onChangeShowPill(true);
    void onChangeShowBorder(true);
    void onChangeKeepIconColor(true);
    void onChangeShowOwners(false);
    void onChangeConfig(
      createDefaultCoverBadgeConfig() as Record<CoverBadgeKey, CoverBadgeItemConfig>
    );
  };

  const enabledCount = (COVER_BADGE_KEYS as readonly CoverBadgeKey[]).filter(
    (k) => badgeConfig[k]?.enabled
  ).length;
  const styleSummary = [
    STYLE_LABELS[badgeStyle],
    showPill ? (showBorder ? 'Pill + border' : 'Pill') : 'No pill',
    badgeStyle === 'overlay' ? (keepIconColor ? 'Colored' : 'White') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const placementSummary = `${badgePlacement === 'flush' ? 'Flush' : 'Floating'} · ${
    showOwners ? 'Owners shown' : 'No initials'
  }`;

  const isRounded = cornerStyle === 'rounded';
  const radiusClass = isRounded ? 'rounded-lg' : 'rounded-none';
  const roundedTopClass = isRounded ? 'rounded-t-lg' : 'rounded-t-none';
  const roundedTopLeftClass = isRounded ? 'rounded-tl-lg' : 'rounded-tl-none';
  const roundedTopRightClass = isRounded ? 'rounded-tr-lg' : 'rounded-tr-none';
  const roundedBottomClass = isRounded ? 'rounded-b-lg' : 'rounded-b-none';

  const demoOwnerProfiles =
    profiles.length > 0
      ? profiles.slice(0, 2)
      : [
          { id: 'demo-a', name: 'Leo', avatarTone: 'teal' } as ChildProfile,
          { id: 'demo-b', name: 'Maya', avatarTone: 'amber' } as ChildProfile,
        ];

  const previewTopLeftKey: CoverBadgeKey = badgeConfig.wishlist.enabled ? 'wishlist' : 'owned';
  const previewTitle = sampleBook?.title || 'The Midnight Orchard';
  const previewYear = sampleBook?.publishedYear || 2021;
  const previewAge =
    typeof sampleBook?.ageMin === 'number' && typeof sampleBook?.ageMax === 'number'
      ? `${sampleBook.ageMin}–${sampleBook.ageMax}`
      : '3–7';

  const renderLiveSampleCover = (compact: boolean) => {
    const showRealBook = previewSurface === 'book' && Boolean(sampleBook);
    return (
      <div
        className={`relative overflow-hidden border border-edge lr-cover-shadow shrink-0 ${radiusClass} ${
          compact
            ? aspectRatio === 'square'
              ? 'w-16 h-16'
              : 'w-14 h-[74px]'
            : aspectRatio === 'square'
              ? 'w-full aspect-square'
              : 'w-full aspect-[3/4]'
        } ${showRealBook ? 'bg-surface-subtle' : 'bg-gradient-to-br from-amber-50 via-stone-100 to-amber-100'}`}
      >
        {showRealBook && sampleBook ? (
          <BookCover
            book={sampleBook}
            size="grid"
            aspectRatio={aspectRatio}
            cornerStyle={cornerStyle}
            showBadges={false}
            noShadow
          />
        ) : (
          <div className="absolute inset-0 flex flex-col justify-center items-center px-3 text-center">
            <span className="font-display text-[11px] font-semibold text-stone-700 leading-tight line-clamp-2">
              {previewTitle}
            </span>
          </div>
        )}

        <CoverTopScrim
          mode={topScrim}
          hasTopLeft
          hasTopRight
          roundedTopClass={roundedTopClass}
          roundedTopLeftClass={roundedTopLeftClass}
          roundedTopRightClass={roundedTopRightClass}
        />

        <div className={getCornerPositionClass('top-left', badgePlacement)}>
          <CoverBadgeChip
            badgeKey={previewTopLeftKey}
            corner="top-left"
            size="sm"
            configOverride={{ enabled: true }}
          />
        </div>

        <div className={getCornerPositionClass('top-right', badgePlacement)}>
          <CoverBadgeChip
            badgeKey="loved"
            corner="top-right"
            size="sm"
            configOverride={{ enabled: true }}
          />
        </div>

        {!compact && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-7 pb-2 px-2 lr-cover-overlay-scrim flex items-end justify-between gap-1.5 ${roundedBottomClass}`}
          >
            <div className="min-w-0 flex-1 text-left">
              <p className="text-[11px] font-semibold leading-tight line-clamp-1 drop-shadow-xs">
                {previewTitle}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[9px] font-semibold leading-tight font-mono-tabular border lr-cover-overlay-pill shrink-0">
                  {previewAge}
                </span>
                <span className="text-[9.5px] lr-cover-overlay-muted leading-tight font-mono-tabular">
                  {previewYear}
                </span>
              </div>
            </div>

            {showOwners && (
              <div className="flex -space-x-1 shrink-0 pb-0.5">
                {demoOwnerProfiles.map((prof) => {
                  const tone = AVATAR_TONES[prof.avatarTone || 'teal'] || AVATAR_TONES.teal;
                  return (
                    <span
                      key={prof.id}
                      className={`w-4 h-4 rounded-full text-[8.5px] font-bold inline-flex items-center justify-center ring-1 ring-surface shadow-2xs ${tone}`}
                    >
                      {(prof.name || '?').charAt(0).toUpperCase()}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div data-cover-badge-settings="true" className="pt-4 border-t border-edge-subtle space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">Cover Badge Icons &amp; Style</p>
          <p className="text-xs text-ink-secondary mt-0.5">
            Preview changes live on a sample cover and expand only the sections you want to tweak.
          </p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="min-h-[34px] px-3 py-1 rounded-lg border border-edge bg-surface-subtle hover:bg-surface-elevated text-[11px] font-semibold text-ink-secondary hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
        >
          Reset all
        </button>
      </div>

      {/* Mobile sticky live preview strip */}
      <div className="lg:hidden sticky top-2 z-20 flex items-center gap-3 rounded-xl border border-edge bg-surface/95 backdrop-blur-sm p-2.5 shadow-sm">
        {renderLiveSampleCover(true)}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] font-semibold text-ink truncate">Live preview</p>
          <p className="text-[10.5px] text-ink-muted leading-tight line-clamp-2">
            {styleSummary} · Backdrop: {SCRIM_LABELS[topScrim]}
          </p>
          {sampleBook && (
            <div className="inline-flex rounded-md border border-edge bg-surface-subtle p-0.5 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setPreviewSurface('book')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  previewSurface === 'book'
                    ? 'bg-primary text-primary-fg'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Your book
              </button>
              <button
                type="button"
                onClick={() => setPreviewSurface('bright')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  previewSurface === 'bright'
                    ? 'bg-primary text-primary-fg'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Bright cover
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-start gap-4">
        {/* Desktop sticky live sample cover rail */}
        <div className="hidden lg:flex lg:flex-col lg:sticky lg:top-6 lg:self-start w-[196px] shrink-0 rounded-xl border border-edge bg-surface p-3 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-ink">Live preview</span>
            <span className="text-[10px] text-ink-muted truncate">{STYLE_LABELS[badgeStyle]}</span>
          </div>

          {renderLiveSampleCover(false)}

          {sampleBook && (
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-edge bg-surface-subtle p-0.5 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setPreviewSurface('book')}
                className={`py-1 rounded-md cursor-pointer transition-colors ${
                  previewSurface === 'book'
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Your book
              </button>
              <button
                type="button"
                onClick={() => setPreviewSurface('bright')}
                className={`py-1 rounded-md cursor-pointer transition-colors ${
                  previewSurface === 'bright'
                    ? 'bg-primary text-primary-fg shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Bright test
              </button>
            </div>
          )}

          <p className="text-[10px] text-ink-muted leading-snug">
            Compares your top icons directly against the bottom overlay age pill.
          </p>
        </div>

        {/* Collapsible configuration groups */}
        <div className="flex-1 min-w-0 space-y-2.5">
          {/* 1. Style & Color */}
          <CollapsibleGroup
            id="style"
            title="Style & color"
            summary={styleSummary}
            icon="palette"
            isOpen={openSections.style}
            onToggle={toggleSection}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'white' as const,
                    title: 'White',
                    desc: 'Crisp white pill with colored icon.',
                  },
                  {
                    id: 'tinted' as const,
                    title: 'Tinted',
                    desc: 'Soft paper tint matching each icon.',
                  },
                  {
                    id: 'solid' as const,
                    title: 'Solid',
                    desc: 'Filled color pill with white icon.',
                  },
                  {
                    id: 'overlay' as const,
                    title: 'Overlay glass',
                    desc: 'Translucent glass matching the age pill.',
                  },
                ] as const
              ).map((opt) => {
                const active = badgeStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-cover-badge-style-option={opt.id}
                    aria-pressed={active}
                    onClick={() => {
                      void onChangeStyle(opt.id);
                      if (opt.id === 'overlay' && topScrim === 'none') {
                        void onChangeTopScrim('corners');
                      }
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer space-y-2 ${
                      active
                        ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                        : 'border-edge bg-surface hover:bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{opt.title}</span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-primary text-primary-fg flex items-center justify-center shrink-0">
                          <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.8} />
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-ink-secondary leading-snug">{opt.desc}</p>
                    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-800/85 dark:bg-black/45 px-2 py-1.5">
                      <CoverBadgeChip
                        badgeKey="loved"
                        styleOverride={opt.id}
                        showPillOverride={true}
                        keepIconColorOverride={keepIconColor}
                        size="sm"
                      />
                      <CoverBadgeChip
                        badgeKey="wishlist"
                        styleOverride={opt.id}
                        showPillOverride={true}
                        keepIconColorOverride={keepIconColor}
                        size="sm"
                      />
                      <CoverBadgeChip
                        badgeKey="picked"
                        styleOverride={opt.id}
                        showPillOverride={true}
                        keepIconColorOverride={keepIconColor}
                        size="sm"
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-edge bg-surface divide-y divide-edge-subtle overflow-hidden">
              <SettingSwitchRow
                title="Pill background"
                description="Show a pill backing behind badges, or turn off for bare floating icons."
                checked={showPill}
                ariaLabel="Show pill background behind cover badges"
                dataAttr="data-cover-show-pill-toggle"
                onToggle={() => void onChangeShowPill(!showPill)}
              />
              {badgeStyle === 'overlay' && (
                <SettingSwitchRow
                  title="Keep icon colors"
                  description="Tints the glass pill and icon with each badge’s color, or turn off for monochrome white like the age pill."
                  checked={keepIconColor}
                  ariaLabel="Keep badge icon colors in overlay style"
                  dataAttr="data-cover-keep-color-toggle"
                  onToggle={() => void onChangeKeepIconColor(!keepIconColor)}
                />
              )}
              <SettingSwitchRow
                title="Badge border"
                description="Subtle hairline outline around pills and tabs for bright covers."
                checked={showBorder}
                disabled={!showPill}
                ariaLabel="Show hairline border around cover badges"
                dataAttr="data-cover-show-border-toggle"
                onToggle={() => void onChangeShowBorder(!showBorder)}
              />
            </div>
          </CollapsibleGroup>

          {/* 2. Top Backdrop */}
          <CollapsibleGroup
            id="backdrop"
            title="Top icon backdrop"
            summary={SCRIM_LABELS[topScrim]}
            icon="sun"
            isOpen={openSections.backdrop}
            onToggle={toggleSection}
          >
            <p className="text-[11px] text-ink-secondary leading-snug">
              Adds a soft dark gradient behind top-left and top-right icons so translucent pills and bare icons stay crisp on bright covers.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'none' as const, title: 'None', desc: 'No top gradient.' },
                  {
                    id: 'corners' as const,
                    title: 'Corners only',
                    desc: 'Fade behind each occupied corner.',
                  },
                  {
                    id: 'top' as const,
                    title: 'Full top edge',
                    desc: 'Gradient across the whole top.',
                  },
                ] as const
              ).map((opt) => {
                const active = topScrim === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-cover-badge-top-scrim-option={opt.id}
                    aria-pressed={active}
                    onClick={() => void onChangeTopScrim(opt.id)}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer space-y-2 ${
                      active
                        ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                        : 'border-edge bg-surface hover:bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{opt.title}</span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-primary text-primary-fg flex items-center justify-center shrink-0">
                          <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.8} />
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-ink-secondary leading-snug">{opt.desc}</p>
                    <div className="relative h-14 rounded-md bg-amber-50 dark:bg-stone-200 overflow-hidden border border-edge">
                      <CoverTopScrim mode={opt.id} hasTopLeft hasTopRight />
                      <div className={getCornerPositionClass('top-left', badgePlacement)}>
                        <CoverBadgeChip
                          badgeKey="owned"
                          styleOverride={badgeStyle}
                          placementOverride={badgePlacement}
                          corner="top-left"
                          size="sm"
                        />
                      </div>
                      <div className={getCornerPositionClass('top-right', badgePlacement)}>
                        <CoverBadgeChip
                          badgeKey="loved"
                          styleOverride={badgeStyle}
                          placementOverride={badgePlacement}
                          corner="top-right"
                          size="sm"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CollapsibleGroup>

          {/* 3. Placement & Owners */}
          <CollapsibleGroup
            id="placement"
            title="Placement & owners"
            summary={placementSummary}
            icon="grid"
            isOpen={openSections.placement}
            onToggle={toggleSection}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'inset' as const,
                    title: 'Floating (with margin)',
                    desc: 'Rounded pills inset slightly from the cover edge.',
                  },
                  {
                    id: 'flush' as const,
                    title: 'Flush to border',
                    desc: 'Corner tabs tucked tight against the cover edges.',
                  },
                ] as const
              ).map((opt) => {
                const active = badgePlacement === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-cover-badge-placement-option={opt.id}
                    aria-pressed={active}
                    onClick={() => void onChangePlacement(opt.id)}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer space-y-2 ${
                      active
                        ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                        : 'border-edge bg-surface hover:bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{opt.title}</span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-primary text-primary-fg flex items-center justify-center shrink-0">
                          <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.8} />
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-ink-secondary leading-snug">{opt.desc}</p>
                    <div className="relative h-12 rounded-md bg-slate-800/85 dark:bg-black/45 overflow-hidden border border-white/10">
                      <CoverTopScrim mode={topScrim} hasTopLeft hasTopRight />
                      <div className={getCornerPositionClass('top-left', opt.id)}>
                        <CoverBadgeChip
                          badgeKey="owned"
                          placementOverride={opt.id}
                          showPillOverride={true}
                          corner="top-left"
                          size="sm"
                        />
                      </div>
                      <div className={getCornerPositionClass('top-right', opt.id)}>
                        <CoverBadgeChip
                          badgeKey="loved"
                          placementOverride={opt.id}
                          showPillOverride={true}
                          corner="top-right"
                          size="sm"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-edge bg-surface overflow-hidden">
              <SettingSwitchRow
                title="Owner initials (bottom-right)"
                description="Show reader avatar initials in the bottom-right corner of non-shared books."
                checked={showOwners}
                ariaLabel="Show owner initials on book covers"
                dataAttr="data-cover-show-owners-toggle"
                onToggle={() => void onChangeShowOwners(!showOwners)}
              />
            </div>
          </CollapsibleGroup>

          {/* 4. Individual Badges */}
          <CollapsibleGroup
            id="badges"
            title="Individual badges"
            summary={`${enabledCount} of ${COVER_BADGE_KEYS.length} shown`}
            icon="tag"
            isOpen={openSections.badges}
            onToggle={toggleSection}
          >
            <div className="rounded-xl border border-edge bg-surface divide-y divide-edge-subtle overflow-hidden">
              {(COVER_BADGE_KEYS as readonly CoverBadgeKey[]).map((key) => {
                const cfg = badgeConfig[key];
                const def = DEFAULT_COVER_BADGE_CONFIG[key];
                const isOpen = expandedKey === key;
                const suffix =
                  key === 'stale-unread' ? '21d' : key === 'cooldown' ? '7d' : undefined;

                return (
                  <div key={key} data-badge-editor-row={key}>
                    <div className="flex items-center gap-2.5 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isOpen ? null : key)}
                        aria-expanded={isOpen}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="w-[92px] shrink-0 flex items-center justify-start">
                          {badgeStyle === 'overlay' ? (
                            <span className="inline-flex items-center rounded-lg bg-slate-800/85 dark:bg-black/45 px-1.5 py-1">
                              <CoverBadgeChip
                                badgeKey={key}
                                suffix={suffix}
                                size="preview"
                                className={!cfg.enabled ? 'opacity-40' : ''}
                              />
                            </span>
                          ) : (
                            <CoverBadgeChip
                              badgeKey={key}
                              suffix={suffix}
                              size="preview"
                              className={!cfg.enabled ? 'opacity-40' : ''}
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-ink truncate">{cfg.label}</p>
                          <p className="text-[11px] text-ink-muted truncate">
                            {POSITION_LABELS[cfg.position]} · {DISPLAY_LABELS[cfg.display]}
                            {!cfg.enabled ? ' · Hidden' : ''}
                          </p>
                        </div>
                        <Icon
                          name="chevronDown"
                          className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfg.enabled}
                        aria-label={`Show ${cfg.label} badge on covers`}
                        onClick={() => updateBadge(key, { enabled: !cfg.enabled })}
                        className={`relative w-10 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                          cfg.enabled ? 'bg-primary' : 'bg-edge'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                            cfg.enabled ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {isOpen && (
                      <div className="px-3.5 pb-3.5 pt-2 bg-surface-subtle/60 border-t border-edge-subtle space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label
                              htmlFor={`badge-label-${key}`}
                              className="block text-[11px] font-semibold text-ink-secondary"
                            >
                              Label text
                            </label>
                            <input
                              id={`badge-label-${key}`}
                              type="text"
                              maxLength={24}
                              value={cfg.label}
                              placeholder={def.label}
                              onChange={(e) => updateBadge(key, { label: e.target.value })}
                              className="w-full h-9 px-2.5 rounded-lg bg-surface border border-edge text-xs font-medium text-ink focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>

                          <div className="space-y-1">
                            <p className="text-[11px] font-semibold text-ink-secondary">Display</p>
                            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-surface border border-edge">
                              {(
                                COVER_BADGE_DISPLAY_MODES as readonly {
                                  id: CoverBadgeDisplayMode;
                                  label: string;
                                }[]
                              ).map((mode) => {
                                const selected = cfg.display === mode.id;
                                return (
                                  <button
                                    key={mode.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => updateBadge(key, { display: mode.id })}
                                    className={`h-8 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                      selected
                                        ? 'bg-primary text-primary-fg shadow-2xs'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {mode.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <p className="text-[11px] font-semibold text-ink-secondary">
                            Location on cover
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-0.5 rounded-lg bg-surface border border-edge">
                            {(
                              COVER_BADGE_POSITIONS as readonly {
                                id: CoverBadgePosition;
                                label: string;
                              }[]
                            ).map((pos) => {
                              const selected = cfg.position === pos.id;
                              return (
                                <button
                                  key={pos.id}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => updateBadge(key, { position: pos.id })}
                                  className={`h-8 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                    selected
                                      ? 'bg-primary text-primary-fg shadow-2xs'
                                      : 'text-ink-secondary hover:text-ink'
                                  }`}
                                >
                                  {pos.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold text-ink-secondary">
                            Icon &amp; tint color
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {COVER_BADGE_COLOR_SWATCHES.map((swatch) => {
                              const selected = cfg.color.toLowerCase() === swatch.hex.toLowerCase();
                              return (
                                <button
                                  key={swatch.id}
                                  type="button"
                                  title={swatch.label}
                                  aria-label={`Set color to ${swatch.label}`}
                                  aria-pressed={selected}
                                  onClick={() => updateBadge(key, { color: swatch.hex })}
                                  style={{ backgroundColor: swatch.hex }}
                                  className={`w-6 h-6 rounded-full border transition-transform cursor-pointer flex items-center justify-center ${
                                    selected
                                      ? 'border-white ring-2 ring-primary scale-110'
                                      : 'border-black/15 hover:scale-105'
                                  }`}
                                >
                                  {selected && (
                                    <Icon
                                      name="check"
                                      className="w-3 h-3 text-white drop-shadow-xs"
                                      strokeWidth={3}
                                    />
                                  )}
                                </button>
                              );
                            })}
                            <label
                              title="Custom color"
                              className="w-6 h-6 rounded-full border border-edge bg-surface flex items-center justify-center cursor-pointer overflow-hidden hover:border-primary"
                            >
                              <input
                                type="color"
                                aria-label="Pick custom badge color"
                                value={cfg.color}
                                onChange={(e) => updateBadge(key, { color: e.target.value })}
                                className="w-8 h-8 cursor-pointer opacity-0 absolute"
                              />
                              <Icon name="palette" className="w-3.5 h-3.5 text-ink-secondary" />
                            </label>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-ink-secondary">Icon</p>
                            <button
                              type="button"
                              onClick={() => resetBadge(key)}
                              className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                            >
                              Reset {def.label}
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {COVER_BADGE_ICON_OPTIONS.map((iconName) => {
                              const selected = cfg.icon === iconName;
                              return (
                                <button
                                  key={iconName}
                                  type="button"
                                  aria-label={`Use ${iconName} icon`}
                                  aria-pressed={selected}
                                  onClick={() => updateBadge(key, { icon: iconName })}
                                  className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                    selected
                                      ? 'bg-primary text-primary-fg border-primary shadow-2xs'
                                      : 'bg-surface border-edge text-ink-secondary hover:text-ink hover:bg-surface-elevated'
                                  }`}
                                >
                                  <Icon name={iconName} className="w-4 h-4" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CollapsibleGroup>
        </div>
      </div>
    </div>
  );
};
