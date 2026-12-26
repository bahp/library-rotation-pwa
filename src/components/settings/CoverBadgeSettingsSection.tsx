import React, { useState } from 'react';
import { Icon } from '../common/Icon.js';
import { CoverBadgeChip } from '../common/CoverBadgeChip.js';
import {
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
  type CoverBadgeFlushShape,
  type CoverBadgeItemConfig,
  type CoverBadgeKey,
  type CoverBadgePlacement,
  type CoverBadgePosition,
  type CoverBadgeStyle,
  type CoverBadgeTopScrim,
} from '../../context/CoverBadgeContext.js';

interface CoverBadgeSettingsSectionProps {
  onChangeStyle: (style: CoverBadgeStyle) => void | Promise<void>;
  onChangeTopScrim: (scrim: CoverBadgeTopScrim) => void | Promise<void>;
  onChangePlacement: (placement: CoverBadgePlacement) => void | Promise<void>;
  onChangeFlushShape: (shape: CoverBadgeFlushShape) => void | Promise<void>;
  onChangeShowPill: (show: boolean) => void | Promise<void>;
  onChangeShowBorder: (show: boolean) => void | Promise<void>;
  onChangeKeepIconColor: (keep: boolean) => void | Promise<void>;
  onChangeShowOwners: (show: boolean) => void | Promise<void>;
  onChangeConfig: (nextConfig: Record<CoverBadgeKey, CoverBadgeItemConfig>) => void | Promise<void>;
}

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

interface CompactSwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel: string;
  dataAttr?: string;
  onToggle: () => void;
}

const CompactSwitchRow: React.FC<CompactSwitchRowProps> = ({
  label,
  hint,
  checked,
  disabled = false,
  ariaLabel,
  dataAttr,
  onToggle,
}) => (
  <div
    className={`flex items-center justify-between gap-3 py-2.5 transition-opacity ${
      disabled ? 'opacity-45' : ''
    }`}
  >
    <div className="min-w-0">
      <p className="text-xs font-semibold text-ink">{label}</p>
      {hint && <p className="text-[11px] text-ink-muted leading-snug mt-0.5">{hint}</p>}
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

export const CoverBadgeSettingsSection: React.FC<CoverBadgeSettingsSectionProps> = ({
  onChangeStyle,
  onChangeTopScrim,
  onChangePlacement,
  onChangeFlushShape,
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
    flushShape,
    showPill,
    showBorder,
    keepIconColor,
    showOwners,
    badgeConfig,
  } = useCoverBadgeSettings();
  const [badgesExpanded, setBadgesExpanded] = useState(false);
  const [expandedKey, setExpandedKey] = useState<CoverBadgeKey | null>(null);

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
    void onChangeFlushShape('tab');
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
  const iconColorApplies = badgeStyle === 'overlay';
  const showBackdropTip =
    topScrim === 'none' && (badgeStyle === 'overlay' || !showPill);

  return (
    <div data-cover-badge-settings="true" className="divide-y divide-edge-subtle">
      {/* Row 1: Backing & Style */}
      <div className="pb-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Backing</p>
            <span className="text-[11px] text-ink-muted whitespace-nowrap">
              {showPill ? 'Pill on' : 'Bare icons'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
            {(
              [
                { value: true, label: 'Pill' },
                { value: false, label: 'No pill' },
              ] as const
            ).map((opt) => {
              const active = showPill === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  data-cover-show-pill-toggle={String(opt.value)}
                  aria-pressed={active}
                  onClick={() => void onChangeShowPill(opt.value)}
                  className={`h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {showPill
              ? 'Places a rounded pill behind corner icons for quick contrast on busy covers.'
              : 'Removes the pill so icons float directly on the cover with a soft drop shadow.'}
          </p>
        </div>

        <div className={`space-y-1.5 min-w-0 transition-opacity ${showPill ? '' : 'opacity-55'}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Style</p>
            {!showPill && (
              <span className="text-[11px] text-ink-muted whitespace-nowrap">Glass toggles color</span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
            {(
              [
                { id: 'white' as const, label: 'White' },
                { id: 'tinted' as const, label: 'Tinted' },
                { id: 'solid' as const, label: 'Solid' },
                { id: 'overlay' as const, label: 'Glass' },
              ] as const
            ).map((opt) => {
              const active = badgeStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-cover-badge-style-option={opt.id}
                  aria-pressed={active}
                  onClick={() => void onChangeStyle(opt.id)}
                  className={`h-8 px-1.5 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {!showPill
              ? 'Backing is off, so surface styles wait until Pill is on. Glass still unlocks the Icon color toggle.'
              : badgeStyle === 'overlay'
                ? 'Translucent tinted glass matching the age pill on overlay cards.'
                : badgeStyle === 'solid'
                  ? 'Full badge color fill with crisp white icons and labels.'
                  : badgeStyle === 'tinted'
                    ? 'Light color-washed surface with matching icon ink.'
                    : 'Clean paper-white pill with colored icon and label ink.'}
          </p>
        </div>
      </div>

      {/* Row 2: Icon Color & Top Backdrop */}
      <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
        <div
          className={`space-y-1.5 min-w-0 transition-opacity ${
            iconColorApplies ? '' : 'opacity-45'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Icon color</p>
            <span className="text-[11px] text-ink-muted whitespace-nowrap">
              {iconColorApplies ? 'Glass style' : 'Glass only'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
            {(
              [
                { value: true, label: 'Colored' },
                { value: false, label: 'White' },
              ] as const
            ).map((opt) => {
              const active = keepIconColor === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  disabled={!iconColorApplies}
                  data-cover-keep-color-toggle={String(opt.value)}
                  aria-pressed={active}
                  onClick={() => void onChangeKeepIconColor(opt.value)}
                  className={`h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap ${
                    iconColorApplies ? 'cursor-pointer' : 'cursor-not-allowed'
                  } ${
                    active
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {iconColorApplies
              ? keepIconColor
                ? 'Keeps each badge icon brightly tinted in its signature color.'
                : 'Matches the crisp monochrome white look of the overlay age pill.'
              : 'Only applies when Style is set to Glass.'}
          </p>
        </div>

        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Top backdrop</p>
            <span className="text-[11px] text-ink-muted whitespace-nowrap">Soft fade</span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
            {(
              [
                { id: 'none' as const, label: 'None' },
                { id: 'corners' as const, label: 'Corners' },
                { id: 'top' as const, label: 'Full top' },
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
                  className={`h-8 px-2 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-fg shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {topScrim === 'none'
              ? showBackdropTip
                ? 'No shade behind top icons. Try Corners or Full top on bright covers for stronger contrast.'
                : 'Leaves the top of the cover art completely untouched.'
              : topScrim === 'corners'
                ? 'Adds a gentle feathered shade only behind corners that contain an icon.'
                : 'Adds a smooth edge-to-edge top fade across the upper edge of the cover.'}
          </p>
        </div>
      </div>

      {/* Row 3: Corner Spacing & Simple Switches */}
      <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 items-start">
        <div className="space-y-4 min-w-0">
          <div className={`space-y-1.5 min-w-0 transition-opacity ${showPill ? '' : 'opacity-45'}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">Corner spacing</p>
              <span className="text-[11px] text-ink-muted whitespace-nowrap">
                {showPill ? 'Edge margin' : 'Pill only'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
              {(
                [
                  { id: 'inset' as const, label: 'Floating' },
                  { id: 'flush' as const, label: 'Flush to edge' },
                ] as const
              ).map((opt) => {
                const active = badgePlacement === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!showPill}
                    data-cover-badge-placement-option={opt.id}
                    aria-pressed={active}
                    onClick={() => void onChangePlacement(opt.id)}
                    className={`h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap ${
                      showPill ? 'cursor-pointer' : 'cursor-not-allowed'
                    } ${
                      active
                        ? 'bg-primary text-primary-fg shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {showPill
                ? badgePlacement === 'inset'
                  ? 'Sits neatly near the corner with a slim 4px margin.'
                  : 'Anchors pills snugly against the outer edges of the cover.'
                : 'Only applies when Pill backing is turned on.'}
            </p>
          </div>

          <div
            className={`space-y-1.5 min-w-0 transition-opacity ${
              showPill && badgePlacement === 'flush' ? '' : 'opacity-45'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">Flush shape</p>
              <span className="text-[11px] text-ink-muted whitespace-nowrap">
                {showPill && badgePlacement === 'flush' ? 'Edge style' : 'Flush only'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-subtle border border-edge max-w-sm">
              {(
                [
                  { id: 'tab' as const, label: 'Corner tab' },
                  { id: 'round' as const, label: 'Round' },
                ] as const
              ).map((opt) => {
                const active = flushShape === opt.id;
                const enabled = showPill && badgePlacement === 'flush';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!enabled}
                    data-cover-badge-flush-shape-option={opt.id}
                    aria-pressed={active}
                    onClick={() => void onChangeFlushShape(opt.id)}
                    className={`h-8 px-3 rounded-[6px] text-xs font-semibold transition-colors whitespace-nowrap ${
                      enabled ? 'cursor-pointer' : 'cursor-not-allowed'
                    } ${
                      active
                        ? 'bg-primary text-primary-fg shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {showPill && badgePlacement === 'flush'
                ? flushShape === 'round'
                  ? 'Keeps a rounded pill border right along the cover edge.'
                  : 'Squares off the outer edges to form a crisp corner tab.'
                : 'Available when Pill is on and Corner spacing is Flush to edge.'}
            </p>
          </div>
        </div>

        <div className="divide-y divide-edge-subtle -my-2">
          <CompactSwitchRow
            label="Pill border"
            hint={showPill ? 'Adds a subtle hairline outline around pills.' : 'Only applies when Pill is on.'}
            checked={showBorder}
            disabled={!showPill}
            ariaLabel="Show hairline border around cover badges"
            dataAttr="data-cover-show-border-toggle"
            onToggle={() => void onChangeShowBorder(!showBorder)}
          />
          <CompactSwitchRow
            label="Owner initials"
            hint="Shows reader monograms in the bottom-right corner on non-shared books."
            checked={showOwners}
            ariaLabel="Show owner initials on book covers"
            dataAttr="data-cover-show-owners-toggle"
            onToggle={() => void onChangeShowOwners(!showOwners)}
          />
        </div>
      </div>

      {/* 7. Collapsible Individual Badges (Flat list, zero double borders) */}
      <div className="pt-4">
        <button
          type="button"
          onClick={() => setBadgesExpanded((prev) => !prev)}
          aria-expanded={badgesExpanded}
          className="w-full flex items-center justify-between gap-2 py-1.5 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink">Individual badges</p>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {enabledCount} of {COVER_BADGE_KEYS.length} shown · customize each icon, color, corner, or label
            </p>
          </div>
          <Icon
            name="chevronDown"
            className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-150 ${
              badgesExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {badgesExpanded && (
          <div className="mt-2 divide-y divide-edge-subtle">
            {(COVER_BADGE_KEYS as readonly CoverBadgeKey[]).map((key) => {
              const cfg = badgeConfig[key];
              const def = DEFAULT_COVER_BADGE_CONFIG[key];
              const isOpen = expandedKey === key;
              const suffix =
                key === 'stale-unread' ? '21d' : key === 'cooldown' ? '7d' : undefined;
              const needsSoftDarkSwatch = badgeStyle === 'overlay' || !showPill;

              return (
                <div key={key} data-badge-editor-row={key}>
                  <div className="flex items-center gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : key)}
                      aria-expanded={isOpen}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <div className="w-[84px] shrink-0 flex items-center justify-start">
                        {needsSoftDarkSwatch ? (
                          <span className="inline-flex items-center rounded-md bg-stone-500/70 dark:bg-stone-700/80 px-1.5 py-0.5">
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
                        className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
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
                    <div className="pb-4 pt-2 space-y-3.5 pl-1">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
                        <div className="space-y-1 max-w-sm">
                          <label
                            htmlFor={`badge-label-${key}`}
                            className="block text-[11px] font-semibold text-ink-secondary"
                          >
                            Label
                          </label>
                          <input
                            id={`badge-label-${key}`}
                            type="text"
                            maxLength={24}
                            value={cfg.label}
                            placeholder={def.label}
                            onChange={(e) => updateBadge(key, { label: e.target.value })}
                            className="w-full h-8 px-2.5 rounded-lg bg-surface-subtle border border-edge text-xs font-medium text-ink focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1 max-w-sm">
                          <p className="text-[11px] font-semibold text-ink-secondary">Display</p>
                          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-surface-subtle border border-edge">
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
                                  className={`h-7 rounded-[6px] text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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

                      <div className="space-y-1 max-w-md">
                        <p className="text-[11px] font-semibold text-ink-secondary">Corner</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-surface-subtle border border-edge">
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
                                className={`h-7 rounded-[6px] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                        <p className="text-[11px] font-semibold text-ink-secondary">Color</p>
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
                            className="w-6 h-6 rounded-full border border-edge bg-surface-subtle flex items-center justify-center cursor-pointer overflow-hidden hover:border-primary"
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
                                    : 'bg-surface-subtle border-edge text-ink-secondary hover:text-ink hover:bg-surface-elevated'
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
        )}
      </div>

      {/* Footer reset link */}
      <div className="pt-2.5 flex justify-end">
        <button
          type="button"
          onClick={resetAll}
          className="text-[11px] font-semibold text-ink-secondary hover:text-ink hover:underline cursor-pointer"
        >
          Reset badge defaults
        </button>
      </div>
    </div>
  );
};
