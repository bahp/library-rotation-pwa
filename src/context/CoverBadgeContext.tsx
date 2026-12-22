import React, { createContext, useContext, useMemo } from 'react';
import {
  DEFAULT_COVER_BADGE_CONFIG,
  normalizeCoverBadgeConfig,
  normalizeCoverBadgePlacement,
  normalizeCoverBadgeStyle,
} from '../config/index.js';

export type CoverBadgeStyle = 'white' | 'tinted' | 'solid';
export type CoverBadgePlacement = 'inset' | 'flush';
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
  badgePlacement: CoverBadgePlacement;
  showBorder: boolean;
  showOwners: boolean;
  badgeConfig: CoverBadgeConfigMap;
}

const DEFAULT_VALUE: CoverBadgeSettingsValue = {
  badgeStyle: 'white',
  badgePlacement: 'inset',
  showBorder: true,
  showOwners: false,
  badgeConfig: DEFAULT_COVER_BADGE_CONFIG as unknown as CoverBadgeConfigMap,
};

const CoverBadgeSettingsContext = createContext<CoverBadgeSettingsValue>(DEFAULT_VALUE);

interface CoverBadgeSettingsProviderProps {
  badgeStyle?: unknown;
  badgePlacement?: unknown;
  showBorder?: boolean;
  showOwners?: boolean;
  badgeConfig?: unknown;
  children: React.ReactNode;
}

export const CoverBadgeSettingsProvider: React.FC<CoverBadgeSettingsProviderProps> = ({
  badgeStyle,
  badgePlacement,
  showBorder = true,
  showOwners = false,
  badgeConfig,
  children,
}) => {
  const value = useMemo<CoverBadgeSettingsValue>(
    () => ({
      badgeStyle: normalizeCoverBadgeStyle(badgeStyle) as CoverBadgeStyle,
      badgePlacement: normalizeCoverBadgePlacement(badgePlacement) as CoverBadgePlacement,
      showBorder: showBorder !== false,
      showOwners: Boolean(showOwners),
      badgeConfig: normalizeCoverBadgeConfig(badgeConfig) as CoverBadgeConfigMap,
    }),
    [badgeStyle, badgePlacement, showBorder, showOwners, badgeConfig]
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
