import React, { createContext, useContext, useMemo } from 'react';
import {
  DEFAULT_COVER_BADGE_CONFIG,
  normalizeCoverBadgeConfig,
  normalizeCoverBadgeFlushShape,
  normalizeCoverBadgePlacement,
  normalizeCoverBadgeStyle,
  normalizeCoverBadgeTopScrim,
} from '../config/index.js';

export type CoverBadgeStyle = 'white' | 'tinted' | 'solid' | 'overlay';
export type CoverBadgeTopScrim = 'none' | 'corners' | 'top';
export type CoverBadgePlacement = 'inset' | 'flush';
export type CoverBadgeFlushShape = 'tab' | 'round';
export type CoverBadgePosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type CoverBadgeDisplayMode = 'icon' | 'text' | 'both';
export type CoverBadgeKey =
  | 'wishlist'
  | 'loan'
  | 'owned'
  | 'torn'
  | 'broken'
  | 'loved'
  | 'picked'
  | 'on-shelf'
  | 'read'
  | 'stale-unread'
  | 'cooldown'
  | 'never-rotated';

export interface CoverBadgeItemConfig {
  enabled: boolean;
  icon: string;
  color: string;
  label: string;
  position: CoverBadgePosition;
  display: CoverBadgeDisplayMode;
}

export type CoverBadgeConfigMap = Record<CoverBadgeKey, CoverBadgeItemConfig>;

export interface CoverBadgeSettingsValue {
  badgeStyle: CoverBadgeStyle;
  topScrim: CoverBadgeTopScrim;
  badgePlacement: CoverBadgePlacement;
  flushShape: CoverBadgeFlushShape;
  showPill: boolean;
  showBorder: boolean;
  keepIconColor: boolean;
  showOwners: boolean;
  badgeConfig: CoverBadgeConfigMap;
}

const DEFAULT_VALUE: CoverBadgeSettingsValue = {
  badgeStyle: 'white',
  topScrim: 'none',
  badgePlacement: 'inset',
  flushShape: 'tab',
  showPill: true,
  showBorder: true,
  keepIconColor: true,
  showOwners: false,
  badgeConfig: DEFAULT_COVER_BADGE_CONFIG as unknown as CoverBadgeConfigMap,
};

const CoverBadgeSettingsContext = createContext<CoverBadgeSettingsValue>(DEFAULT_VALUE);

interface CoverBadgeSettingsProviderProps {
  badgeStyle?: unknown;
  topScrim?: unknown;
  badgePlacement?: unknown;
  flushShape?: unknown;
  showPill?: boolean;
  showBorder?: boolean;
  keepIconColor?: boolean;
  showOwners?: boolean;
  badgeConfig?: unknown;
  children: React.ReactNode;
}

export const CoverBadgeSettingsProvider: React.FC<CoverBadgeSettingsProviderProps> = ({
  badgeStyle,
  topScrim,
  badgePlacement,
  flushShape,
  showPill = true,
  showBorder = true,
  keepIconColor = true,
  showOwners = false,
  badgeConfig,
  children,
}) => {
  const value = useMemo<CoverBadgeSettingsValue>(
    () => ({
      badgeStyle: normalizeCoverBadgeStyle(badgeStyle) as CoverBadgeStyle,
      topScrim: normalizeCoverBadgeTopScrim(topScrim) as CoverBadgeTopScrim,
      badgePlacement: normalizeCoverBadgePlacement(badgePlacement) as CoverBadgePlacement,
      flushShape: normalizeCoverBadgeFlushShape(flushShape) as CoverBadgeFlushShape,
      showPill: showPill !== false,
      showBorder: showBorder !== false,
      keepIconColor: keepIconColor !== false,
      showOwners: Boolean(showOwners),
      badgeConfig: normalizeCoverBadgeConfig(badgeConfig) as CoverBadgeConfigMap,
    }),
    [badgeStyle, topScrim, badgePlacement, flushShape, showPill, showBorder, keepIconColor, showOwners, badgeConfig]
  );

  return (
    <CoverBadgeSettingsContext.Provider value={value}>
      {children}
    </CoverBadgeSettingsContext.Provider>
  );
};

export function useCoverBadgeSettings(): CoverBadgeSettingsValue {
  return useContext(CoverBadgeSettingsContext);
}
