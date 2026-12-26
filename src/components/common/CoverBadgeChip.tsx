import React from 'react';
import { Icon } from './Icon.js';
import {
  useCoverBadgeSettings,
  type CoverBadgeFlushShape,
  type CoverBadgeItemConfig,
  type CoverBadgeKey,
  type CoverBadgePlacement,
  type CoverBadgePosition,
  type CoverBadgeStyle,
  type CoverBadgeTopScrim,
} from '../../context/CoverBadgeContext.js';

interface CoverBadgeChipProps {
  badgeKey: CoverBadgeKey;
  /** Optional dynamic label suffix (e.g. "7d" for Cooldown or "21d" for Stale Shelf). */
  suffix?: string;
  /** Optional explicit text override (e.g. compact recency label). */
  textOverride?: string;
  /** Optional override for live previews inside Settings. */
  styleOverride?: CoverBadgeStyle;
  /** Optional placement override ('inset' | 'flush') for live previews inside Settings. */
  placementOverride?: CoverBadgePlacement;
  /** Optional flush-to-edge shape override ('tab' | 'round') for live previews inside Settings. */
  flushShapeOverride?: CoverBadgeFlushShape;
  /** Optional pill background override for live previews inside Settings. */
  showPillOverride?: boolean;
  /** Optional border override for live previews inside Settings. */
  showBorderOverride?: boolean;
  /** Optional icon color override for overlay live previews inside Settings. */
  keepIconColorOverride?: boolean;
  /** Corner where the chip sits (used to round only the inner corner when flush). */
  corner?: CoverBadgePosition;
  /** Optional single-item config override for live previews inside Settings. */
  configOverride?: Partial<CoverBadgeItemConfig>;
  /** Compact size for cover corners (default) or slightly roomier preview inside Legend/Settings. */
  size?: 'cover' | 'preview' | 'sm';
  className?: string;
}

const FLUSH_CORNER_RADIUS: Record<CoverBadgePosition, string> = {
  'top-left': 'rounded-none rounded-br-lg',
  'top-right': 'rounded-none rounded-bl-lg',
  'bottom-left': 'rounded-none rounded-tr-lg',
  'bottom-right': 'rounded-none rounded-tl-lg',
};

const FLUSH_CORNER_BORDER: Record<CoverBadgePosition, string> = {
  'top-left': 'border border-t-0 border-l-0',
  'top-right': 'border border-t-0 border-r-0',
  'bottom-left': 'border border-b-0 border-l-0',
  'bottom-right': 'border border-b-0 border-r-0',
};

/**
 * Shared zero-blur pill/circle cover badge used across BookCover, BookCoverCard,
 * Icon Legend, and the Appearance customizer so every surface matches 1:1 at 60fps.
 */
export const CoverBadgeChip: React.FC<CoverBadgeChipProps> = ({
  badgeKey,
  suffix,
  textOverride,
  styleOverride,
  placementOverride,
  flushShapeOverride,
  showPillOverride,
  showBorderOverride,
  keepIconColorOverride,
  corner,
  configOverride,
  size = 'cover',
  className = '',
}) => {
  const { badgeStyle, badgePlacement, flushShape, showPill, showBorder, keepIconColor, badgeConfig } =
    useCoverBadgeSettings();
  const baseCfg = badgeConfig[badgeKey];
  const cfg: CoverBadgeItemConfig = configOverride ? { ...baseCfg, ...configOverride } : baseCfg;
  const effectiveStyle = styleOverride ?? badgeStyle;
  const effectivePlacement = placementOverride ?? badgePlacement;
  const effectiveFlushShape = flushShapeOverride ?? flushShape;
  const effectiveShowPill = showPillOverride ?? showPill;
  const effectiveShowBorder = showBorderOverride ?? showBorder;
  const effectiveKeepIconColor = keepIconColorOverride ?? keepIconColor;
  const effectiveCorner = corner ?? cfg.position;
  const isFlush = size !== 'preview' && effectivePlacement === 'flush' && effectiveShowPill;
  const isFlushTab = isFlush && effectiveFlushShape === 'tab';

  if (!cfg.enabled && size === 'cover') return null;

  const isIconOnly = cfg.display === 'icon';
  const isTextOnly = cfg.display === 'text';
  const baseLabel = textOverride ?? cfg.label;
  const fullLabel = suffix ? `${baseLabel} ${suffix}` : baseLabel;

  // Lightweight CSS color-mix styles — zero backdrop-filter blur per card for crisp 60fps scrolling.
  const isWhite = effectiveStyle === 'white';
  const isSolid = effectiveStyle === 'solid';
  const isOverlay = effectiveStyle === 'overlay';
  const luminousOverlayColor = `color-mix(in srgb, ${cfg.color} 68%, #FFFCF6)`;
  const visualStyle: React.CSSProperties = !effectiveShowPill
    ? {
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        color: isOverlay ? 'var(--cover-overlay-fg)' : cfg.color,
      }
    : isSolid
      ? {
          backgroundColor: cfg.color,
          borderColor: 'rgba(255, 255, 255, 0.28)',
          color: '#ffffff',
        }
      : isOverlay
        ? effectiveKeepIconColor
          ? {
              backgroundColor: `color-mix(in srgb, ${cfg.color} 22%, rgba(16, 14, 12, 0.62))`,
              borderColor: `color-mix(in srgb, ${cfg.color} 38%, rgba(255, 252, 246, 0.34))`,
              color: 'var(--cover-overlay-fg)',
            }
          : {
              backgroundColor: 'color-mix(in srgb, rgba(255, 252, 246, 0.20) 28%, rgba(16, 14, 12, 0.56))',
              borderColor: 'color-mix(in srgb, var(--cover-overlay-fg) 38%, transparent)',
              color: 'var(--cover-overlay-fg)',
            }
        : isWhite
          ? {
              backgroundColor: '#ffffff',
              borderColor: `color-mix(in srgb, ${cfg.color} 26%, rgba(15, 23, 42, 0.14))`,
              color: '#1e293b',
            }
          : {
              backgroundColor: `color-mix(in srgb, ${cfg.color} 18%, var(--surface))`,
              borderColor: `color-mix(in srgb, ${cfg.color} 42%, transparent)`,
              color: `color-mix(in srgb, ${cfg.color} 78%, var(--text-primary))`,
            };

  const iconColorStyle: React.CSSProperties = {
    color: !effectiveShowPill
      ? isOverlay
        ? effectiveKeepIconColor
          ? luminousOverlayColor
          : 'var(--cover-overlay-fg)'
        : cfg.color
      : isSolid
        ? '#ffffff'
        : isOverlay
          ? effectiveKeepIconColor
            ? luminousOverlayColor
            : 'var(--cover-overlay-fg)'
          : cfg.color,
    filter: isOverlay && effectiveKeepIconColor ? 'saturate(1.24)' : undefined,
  };

  const shapeClass = isFlushTab ? FLUSH_CORNER_RADIUS[effectiveCorner] : 'rounded-full';
  const borderClass =
    effectiveShowPill && effectiveShowBorder
      ? isFlushTab
        ? FLUSH_CORNER_BORDER[effectiveCorner]
        : 'border'
      : 'border-0';
  const backingShadowClass = effectiveShowPill
    ? 'shadow-xs'
    : 'shadow-none drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.82)] drop-shadow-[0_2px_5px_rgba(0,0,0,0.52)]';

  if (isIconOnly) {
    const dimClass =
      size === 'preview'
        ? 'w-7 h-7'
        : size === 'sm'
          ? 'w-5 h-5'
          : 'w-[22px] h-[22px]';
    const iconSize = size === 'preview' ? 'w-4 h-4' : 'w-3 h-3';

    return (
      <span
        data-cover-badge={badgeKey}
        data-cover-badge-style={effectiveStyle}
        data-cover-badge-placement={effectivePlacement}
        data-cover-badge-pill={effectiveShowPill ? 'true' : 'false'}
        title={fullLabel}
        aria-label={fullLabel}
        style={visualStyle}
        className={`inline-flex items-center justify-center ${shapeClass} ${borderClass} ${backingShadowClass} shrink-0 select-none ${dimClass} ${className}`}
      >
        <span style={iconColorStyle} className="inline-flex items-center justify-center">
          <Icon name={cfg.icon} className={iconSize} strokeWidth={2.25} />
        </span>
      </span>
    );
  }

  const pillSizeClass =
    size === 'preview'
      ? 'text-[11px] px-2.5 py-1 gap-1.5'
      : size === 'sm'
        ? isFlush
          ? 'text-[9px] px-2 py-1 gap-1'
          : 'text-[9px] px-1.5 py-0.5 gap-1'
        : isFlush
          ? 'text-[10px] px-2 py-1 gap-1'
          : 'text-[10px] px-1.5 py-0.5 gap-1';
  const iconSizeClass = size === 'preview' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5';

  return (
    <span
      data-cover-badge={badgeKey}
      data-cover-badge-style={effectiveStyle}
      data-cover-badge-placement={effectivePlacement}
      data-cover-badge-pill={effectiveShowPill ? 'true' : 'false'}
      title={fullLabel}
      style={visualStyle}
      className={`inline-flex items-center ${shapeClass} ${borderClass} font-semibold leading-none tracking-tight ${backingShadowClass} whitespace-nowrap shrink-0 select-none ${pillSizeClass} ${className}`}
    >
      {!isTextOnly && (
        <span style={iconColorStyle} className="inline-flex items-center justify-center shrink-0">
          <Icon name={cfg.icon} className={iconSizeClass} strokeWidth={2.25} />
        </span>
      )}
      <span>{fullLabel}</span>
    </span>
  );
};

export function getCornerPositionClass(
  corner: CoverBadgePosition,
  placement: CoverBadgePlacement = 'inset'
): string {
  const isFlush = placement === 'flush';
  const gap = isFlush ? 'gap-0.5' : 'gap-1';
  const maxW = isFlush ? 'max-w-full' : 'max-w-[calc(100%-0.5rem)]';
  switch (corner) {
    case 'top-left':
      return `pointer-events-none absolute ${isFlush ? 'top-0 left-0' : 'top-1 left-1'} z-20 flex items-center ${gap} ${maxW}`;
    case 'top-right':
      return `pointer-events-none absolute ${isFlush ? 'top-0 right-0' : 'top-1 right-1'} z-20 flex items-center ${gap} ${maxW}`;
    case 'bottom-left':
      return `pointer-events-none absolute ${isFlush ? 'bottom-0 left-0' : 'bottom-1 left-1'} z-20 flex items-center ${gap} ${maxW}`;
    case 'bottom-right':
      return `pointer-events-none absolute ${isFlush ? 'bottom-0 right-0' : 'bottom-1 right-1'} z-20 flex items-center ${gap} ${maxW}`;
  }
}

export const CORNER_POSITION_CLASSES: Record<CoverBadgePosition, string> = {
  'top-left': getCornerPositionClass('top-left', 'inset'),
  'top-right': getCornerPositionClass('top-right', 'inset'),
  'bottom-left': getCornerPositionClass('bottom-left', 'inset'),
  'bottom-right': getCornerPositionClass('bottom-right', 'inset'),
};

interface CoverTopScrimProps {
  mode: CoverBadgeTopScrim;
  hasTopLeft: boolean;
  hasTopRight: boolean;
  roundedTopClass?: string;
  roundedTopLeftClass?: string;
  roundedTopRightClass?: string;
}

/**
 * Lightweight zero-blur dark gradient backing for top-corner cover badges so
 * translucent overlay pills stay legible over bright covers.
 */
export const CoverTopScrim: React.FC<CoverTopScrimProps> = ({
  mode,
  hasTopLeft,
  hasTopRight,
  roundedTopClass = '',
  roundedTopLeftClass = '',
  roundedTopRightClass = '',
}) => {
  if (mode === 'none' || (!hasTopLeft && !hasTopRight)) return null;

  if (mode === 'top') {
    return (
      <div
        aria-hidden="true"
        data-cover-top-scrim="top"
        className={`pointer-events-none absolute inset-x-0 top-0 h-11 z-[15] lr-cover-top-scrim-full ${roundedTopClass}`}
      />
    );
  }

  return (
    <>
      {hasTopLeft && (
        <div
          aria-hidden="true"
          data-cover-top-scrim="corner-left"
          className={`pointer-events-none absolute top-0 left-0 w-[50%] max-w-[100px] h-12 z-[15] lr-cover-top-scrim-corner-left ${roundedTopLeftClass}`}
        />
      )}
      {hasTopRight && (
        <div
          aria-hidden="true"
          data-cover-top-scrim="corner-right"
          className={`pointer-events-none absolute top-0 right-0 w-[50%] max-w-[100px] h-12 z-[15] lr-cover-top-scrim-corner-right ${roundedTopRightClass}`}
        />
      )}
    </>
  );
};
