import React, { useState } from 'react';
import { Icon } from '../common/Icon.js';
import { CoverBadgeChip, getCornerPositionClass } from '../common/CoverBadgeChip.js';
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
  type CoverBadgeItemConfig,
  type CoverBadgeKey,
  type CoverBadgePlacement,
  type CoverBadgePosition,
  type CoverBadgeStyle,
} from '../../context/CoverBadgeContext.js';

interface CoverBadgeSettingsSectionProps {
  onChangeStyle: (style: CoverBadgeStyle) => void | Promise<void>;
  onChangePlacement: (placement: CoverBadgePlacement) => void | Promise<void>;
  onChangeShowBorder: (show: boolean) => void | Promise<void>;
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

export const CoverBadgeSettingsSection: React.FC<CoverBadgeSettingsSectionProps> = ({
  onChangeStyle,
  onChangePlacement,
  onChangeShowBorder,
  onChangeShowOwners,
  onChangeConfig,
}) => {
  const { badgeStyle, badgePlacement, showBorder, showOwners, badgeConfig } = useCoverBadgeSettings();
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
    void onChangePlacement('inset');
    void onChangeShowBorder(true);
    void onChangeShowOwners(false);
    void onChangeConfig(createDefaultCoverBadgeConfig() as Record<CoverBadgeKey, CoverBadgeItemConfig>);
  };

  return (
    <div
      data-cover-badge-settings="true"
      className="pt-4 border-t border-edge-subtle space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">Cover Badge Icons &amp; Style</p>
          <p className="text-xs text-ink-secondary mt-0.5">
            Choose white or soft icon-tinted backgrounds and customize each badge’s icon, color, text, corner, and visibility.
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

      {/* Global Badge Background Style Picker */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {(
          [
            {
              id: 'white' as const,
              title: 'White background',
              desc: 'Crisp white backing with colored icon.',
            },
            {
              id: 'tinted' as const,
              title: 'Lighter icon background',
              desc: 'Soft tint matched to each icon color.',
            },
            {
              id: 'solid' as const,
              title: 'Solid color (inverted)',
              desc: 'Filled color pill with crisp white icon.',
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
              onClick={() => void onChangeStyle(opt.id)}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer space-y-2.5 ${
                active
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                  : 'border-edge bg-surface-subtle hover:bg-surface-elevated'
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
              <p className="text-[11px] text-ink-secondary leading-snug">{opt.desc}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 rounded-lg bg-slate-800/85 dark:bg-black/45 px-2.5 py-2">
                <CoverBadgeChip badgeKey="loved" styleOverride={opt.id} size="sm" />
                <CoverBadgeChip badgeKey="wishlist" styleOverride={opt.id} size="sm" />
                <CoverBadgeChip badgeKey="picked" styleOverride={opt.id} size="sm" />
                <CoverBadgeChip badgeKey="cooldown" suffix="7d" styleOverride={opt.id} size="sm" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Edge Spacing Picker: Floating vs Flush to Border */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-ink">Edge spacing</p>
          <p className="text-[11px] text-ink-secondary">
            Float badges with a small margin or snap them flush against the cover border.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(
            [
              {
                id: 'inset' as const,
                title: 'Floating (with margin)',
                desc: 'Rounded pills inset slightly from the cover edges.',
              },
              {
                id: 'flush' as const,
                title: 'Flush to border (no margin)',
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
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer space-y-2.5 ${
                  active
                    ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                    : 'border-edge bg-surface-subtle hover:bg-surface-elevated'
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
                <p className="text-[11px] text-ink-secondary leading-snug">{opt.desc}</p>
                <div className="relative h-12 rounded-md bg-slate-800/85 dark:bg-black/45 overflow-hidden border border-white/10">
                  <div className={getCornerPositionClass('top-left', opt.id)}>
                    <CoverBadgeChip
                      badgeKey="owned"
                      placementOverride={opt.id}
                      corner="top-left"
                      size="sm"
                    />
                  </div>
                  <div className={getCornerPositionClass('top-right', opt.id)}>
                    <CoverBadgeChip
                      badgeKey="loved"
                      placementOverride={opt.id}
                      corner="top-right"
                      size="sm"
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Badge Border Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-surface px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink">Badge border</p>
          <p className="text-[11px] text-ink-secondary mt-0.5">
            Show a subtle hairline outline around pills and corner tabs to help on bright covers.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          data-cover-show-border-toggle="true"
          aria-checked={showBorder}
          aria-label="Show hairline border around cover badges"
          onClick={() => void onChangeShowBorder(!showBorder)}
          className={`relative w-10 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
            showBorder ? 'bg-primary' : 'bg-edge'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
              showBorder ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Owner Initials Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-surface px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink">Owner initials (bottom-right)</p>
          <p className="text-[11px] text-ink-secondary mt-0.5">
            Show reader avatar initials in the bottom-right corner of non-shared books.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          data-cover-show-owners-toggle="true"
          aria-checked={showOwners}
          aria-label="Show owner initials on book covers"
          onClick={() => void onChangeShowOwners(!showOwners)}
          className={`relative w-10 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
            showOwners ? 'bg-primary' : 'bg-edge'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
              showOwners ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Collapsible Per-Badge Customizer */}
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
                    <CoverBadgeChip
                      badgeKey={key}
                      suffix={suffix}
                      size="preview"
                      className={!cfg.enabled ? 'opacity-40' : ''}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-ink truncate">
                      {cfg.label}
                    </p>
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
                  {/* Text + Display Mode */}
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
                        {(COVER_BADGE_DISPLAY_MODES as readonly { id: CoverBadgeDisplayMode; label: string }[]).map((mode) => {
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

                  {/* Corner Location */}
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-ink-secondary">Location on cover</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-0.5 rounded-lg bg-surface border border-edge">
                      {(COVER_BADGE_POSITIONS as readonly { id: CoverBadgePosition; label: string }[]).map((pos) => {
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

                  {/* Color Swatches + Custom Color Picker */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-ink-secondary">Icon &amp; tint color</p>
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
                              <Icon name="check" className="w-3 h-3 text-white drop-shadow-xs" strokeWidth={3} />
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

                  {/* Icon Picker Grid */}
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
    </div>
  );
};
