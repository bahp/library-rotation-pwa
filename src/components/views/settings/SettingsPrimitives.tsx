import React from 'react';
import { Icon } from '../../common/Icon.js';

export type SettingsSectionId =
  | 'profiles'
  | 'appearance'
  | 'language'
  | 'shelf-rules'
  | 'matching-rules'
  | 'catalog'
  | 'ai'
  | 'query-usage'
  | 'offline-storage'
  | 'backup'
  | 'dev-tools'
  | 'whats-new'
  | 'guides'
  | 'icon-legend'
  | 'privacy'
  | 'terms'
  | 'impressum'
  | 'rate'
  | 'feedback'
  | 'donate';

export type CatalogSubPageId =
  | 'search-data'
  | 'library-sync'
  | 'providers'
  | 'google-api'
  | 'bookstores';

export type AiSubPageId =
  | 'local-tagging'
  | 'discovery'
  | 'vectors'
  | 'provider'
  | 'enrichment'
  | 'prompts';

interface SettingsScopeLabelProps {
  scope: 'local' | 'external' | 'hybrid';
  note?: string;
}

const SCOPE_META: Record<
  SettingsScopeLabelProps['scope'],
  { icon: string; label: string; toneClass: string }
> = {
  local: {
    icon: 'smartphone',
    label: 'On this device · Works offline',
    toneClass: 'text-primary',
  },
  external: {
    icon: 'globe',
    label: 'Online service · Requires internet',
    toneClass: 'text-info',
  },
  hybrid: {
    icon: 'rotations',
    label: 'Hybrid · Online with offline fallback',
    toneClass: 'text-ink-secondary',
  },
};

export const SettingsScopeLabel: React.FC<SettingsScopeLabelProps> = ({ scope, note }) => {
  const meta = SCOPE_META[scope];
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
      <span className={`inline-flex items-center gap-1.5 font-medium ${meta.toneClass}`}>
        <Icon name={meta.icon} className="w-3.5 h-3.5 shrink-0" />
        <span>{meta.label}</span>
      </span>
      {note && (
        <>
          <span aria-hidden="true" className="text-ink-muted">·</span>
          <span>{note}</span>
        </>
      )}
    </div>
  );
};

interface SettingsGroupProps {
  title: string;
  id?: string;
  children: React.ReactNode;
}

export const SettingsGroup: React.FC<SettingsGroupProps> = ({ title, id, children }) => {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2
        id={id}
        className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
      >
        {title}
      </h2>
      <div className="rounded-xl bg-surface border border-edge divide-y divide-edge-subtle overflow-hidden shadow-xs">
        {children}
      </div>
    </section>
  );
};

interface SettingsMenuRowProps {
  icon: string;
  iconTone?: 'teal' | 'amber' | 'indigo' | 'rose' | 'slate';
  title: string;
  subtitle?: string;
  value?: string;
  onClick: () => void;
  testId?: string;
}

const ICON_TONE_CLASSES: Record<NonNullable<SettingsMenuRowProps['iconTone']>, string> = {
  teal: 'text-primary',
  amber: 'text-warning',
  indigo: 'text-info',
  rose: 'text-danger',
  slate: 'text-ink-secondary',
};

export const SettingsMenuRow: React.FC<SettingsMenuRowProps> = ({
  icon,
  iconTone = 'teal',
  title,
  subtitle,
  value,
  onClick,
  testId,
}) => {
  return (
    <button
      type="button"
      data-settings-row={testId}
      onClick={onClick}
      className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-subtle active:bg-surface-elevated transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary cursor-pointer"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <span
          aria-hidden="true"
          className={`w-6 h-6 flex items-center justify-center shrink-0 ${ICON_TONE_CLASSES[iconTone]}`}
        >
          <Icon name={icon} className="w-[19px] h-[19px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink truncate">
            {title}
          </p>
          {subtitle && (
            <p className="text-xs text-ink-secondary truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {value && (
          <span className="text-xs font-medium text-ink-secondary max-w-[130px] sm:max-w-[180px] truncate">
            {value}
          </span>
        )}
        <Icon name="chevronRight" className="w-4 h-4 text-ink-muted" />
      </div>
    </button>
  );
};

interface SettingsSubViewHeaderProps {
  title: string;
  subtitle?: string;
  backLabel: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
  desktopOnlyRightSlot?: boolean;
}

export const SettingsSubViewHeader: React.FC<SettingsSubViewHeaderProps> = ({
  title,
  subtitle,
  backLabel,
  onBack,
  rightSlot,
  desktopOnlyRightSlot = false,
}) => {
  const showMobileRightSlot = Boolean(rightSlot && !desktopOnlyRightSlot);
  const showOnMobile = Boolean(subtitle || showMobileRightSlot);

  return (
    <div className={showOnMobile ? 'space-y-2 pb-1' : 'hidden lg:block space-y-2 pb-1'}>
      <div className={showMobileRightSlot ? 'flex items-center justify-end lg:justify-between gap-3' : 'hidden lg:flex items-center justify-between gap-3'}>
        <button
          type="button"
          onClick={onBack}
          data-settings-back="true"
          className="hidden lg:inline-flex min-h-[44px] -ml-2 pl-1.5 pr-3.5 py-1.5 rounded-lg items-center gap-1 text-sm font-semibold text-primary hover:bg-surface-subtle active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
        >
          <Icon name="chevronLeft" className="w-5 h-5 shrink-0" />
          <span>{backLabel}</span>
        </button>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>

      <div>
        <h1 className="hidden lg:block font-display text-2xl sm:text-3xl font-semibold text-ink leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-ink-secondary lg:mt-1 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
