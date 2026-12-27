import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  BOOK_SPINE_PALETTES_BY_KEY,
  COVER_BADGE_SLOTS,
} from '../../config/index.js';
import { CoverBadgeChip, CoverTopScrim, getCornerPositionClass } from './CoverBadgeChip.js';
import { Icon } from './Icon.js';
import { OwnerAvatarStack } from './OwnerAvatar.js';
import {
  useCoverBadgeSettings,
  type CoverBadgeConfigMap,
  type CoverBadgeKey,
  type CoverBadgePlacement,
  type CoverBadgePosition,
  type CoverBadgeTopScrim,
} from '../../context/CoverBadgeContext.js';
import {
  isBookLovedForProfile,
  isBookRotatable,
  normalizeBookCondition,
  normalizeCollectionStatus,
} from '../../types/models.js';
import type { Book, ChildProfile, CoverAspectRatio, CoverCornerStyle } from '../../types/models.js';

const EMPTY_PROFILES: ChildProfile[] = [];

export type BookCoverData = Pick<Book, 'title'> &
  Partial<
    Pick<
      Book,
      | 'id'
      | 'authors'
      | 'coverUrl'
      | 'spineColor'
      | 'collectionStatus'
      | 'condition'
      | 'excludeFromRotations'
      | 'loved'
      | 'lovedByProfileIds'
      | 'owners'
      | 'rotationCount'
    >
  >;

export interface ResolvedCoverBadge {
  key: CoverBadgeKey;
  suffix?: string;
  textOverride?: string;
}

export type CoverBadgesByCorner = Record<CoverBadgePosition, ResolvedCoverBadge[]>;

export interface ResolveCoverBadgesInput {
  book: BookCoverData;
  badgeConfig: CoverBadgeConfigMap;
  activeProfile?: ChildProfile | null;
  showUsageAdorno?: boolean;
  hideOwnedBadge?: boolean;
  showOwners?: boolean;
  isReadOnActiveShelf?: boolean;
  isPickedInRotation?: boolean;
  isOnActiveShelf?: boolean;
  cooldownDaysRemaining?: number;
  isStaleUnread?: boolean;
  staleShelfDays?: number;
  usageRecencyLabel?: string;
  usageInCooldown?: boolean;
  usageIsOnShelf?: boolean;
  suppressTopLeftBadges?: boolean;
  suppressBottomBadges?: boolean;
}

export interface ResolvedCoverOverlays {
  badgesByCorner: CoverBadgesByCorner;
  nonSharedOwners: string[];
}

/**
 * Single source of truth for resolving corner cover badges and owner monograms.
 * Used by BookCover (and therefore BookCoverCard, previews, and standalone covers).
 */
export function resolveCoverBadges({
  book,
  badgeConfig,
  activeProfile = null,
  showUsageAdorno = true,
  hideOwnedBadge = false,
  showOwners = false,
  isReadOnActiveShelf = false,
  isPickedInRotation = false,
  isOnActiveShelf = false,
  cooldownDaysRemaining = 0,
  isStaleUnread = false,
  staleShelfDays = 0,
  usageRecencyLabel,
  usageInCooldown = false,
  usageIsOnShelf = false,
  suppressTopLeftBadges = false,
  suppressBottomBadges = false,
}: ResolveCoverBadgesInput): ResolvedCoverOverlays {
  const status = normalizeCollectionStatus(book.collectionStatus);
  const condition = normalizeBookCondition(book.condition);

  const badgesByCorner: CoverBadgesByCorner = {
    'top-left': [],
    'top-right': [],
    'bottom-left': [],
    'bottom-right': [],
  };

  const pushBadge = (
    key: CoverBadgeKey,
    extra?: { suffix?: string; textOverride?: string }
  ) => {
    const cfg = badgeConfig[key];
    if (!cfg || !cfg.enabled) return;
    if (suppressTopLeftBadges && cfg.position === 'top-left') return;
    if (
      suppressBottomBadges &&
      (cfg.position === 'bottom-left' || cfg.position === 'bottom-right')
    ) {
      return;
    }
    badgesByCorner[cfg.position].push({ key, ...extra });
  };

  // Primary catalog/condition badge
  if (status === 'wishlist') {
    pushBadge('wishlist');
  } else if (status === 'library') {
    pushBadge('loan');
  } else if (status === 'interested') {
    // interested books intentionally omit the top-left catalog badge
  } else if (condition === 'torn') {
    pushBadge('torn');
  } else if (condition === 'broken') {
    pushBadge('broken');
  } else if (!hideOwnedBadge && status === 'owned') {
    pushBadge('owned');
  }

  // Favorite heart (per active reader profile)
  if (isBookLovedForProfile(book, activeProfile?.id)) {
    pushBadge('loved');
  }

  // Rotation / reading usage badge
  if (showUsageAdorno && isBookRotatable(book)) {
    if (isReadOnActiveShelf) {
      pushBadge('read');
    } else if (isPickedInRotation) {
      pushBadge('picked');
    } else if (isStaleUnread) {
      pushBadge('stale-unread', {
        suffix: staleShelfDays > 0 ? `${staleShelfDays}d` : undefined,
      });
    } else if (usageInCooldown) {
      pushBadge('cooldown', { textOverride: usageRecencyLabel });
    } else if (isOnActiveShelf || usageIsOnShelf) {
      pushBadge('on-shelf');
    } else if (cooldownDaysRemaining > 0) {
      pushBadge('cooldown', { suffix: `${cooldownDaysRemaining}d` });
    } else if (
      book.id &&
      activeProfile &&
      Array.isArray(activeProfile.readHistoryBookIds) &&
      activeProfile.readHistoryBookIds.includes(book.id)
    ) {
      pushBadge('read');
    } else if (!book.rotationCount || book.rotationCount === 0) {
      pushBadge('never-rotated');
    } else if (usageRecencyLabel) {
      pushBadge('read', { textOverride: usageRecencyLabel });
    }
  }

  const nonSharedOwners =
    showOwners && !suppressBottomBadges && Array.isArray(book.owners)
      ? book.owners.filter((o) => Boolean(o) && o !== 'shared')
      : [];

  return { badgesByCorner, nonSharedOwners };
}

export interface CoverOverlaysProps {
  badgesByCorner: CoverBadgesByCorner;
  nonSharedOwners: string[];
  profiles: ChildProfile[];
  badgePlacement: CoverBadgePlacement;
  topScrim: CoverBadgeTopScrim;
  badgeSize?: 'cover' | 'sm';
  hasTopLeftAction?: boolean;
  hasTopRightAction?: boolean;
  roundedTopClass?: string;
  roundedTopLeftClass?: string;
  roundedTopRightClass?: string;
}

/**
 * Shared cover overlay layer rendering the top contrast scrim, corner badges,
 * and non-shared child owner monograms.
 */
export const CoverOverlays: React.FC<CoverOverlaysProps> = ({
  badgesByCorner,
  nonSharedOwners,
  profiles,
  badgePlacement,
  topScrim,
  badgeSize = 'cover',
  hasTopLeftAction = false,
  hasTopRightAction = false,
  roundedTopClass = '',
  roundedTopLeftClass = '',
  roundedTopRightClass = '',
}) => {
  return (
    <>
      {/* Optional dark gradient scrim behind top-corner badges or interactive actions */}
      <CoverTopScrim
        mode={topScrim}
        hasTopLeft={badgesByCorner['top-left'].length > 0 || hasTopLeftAction}
        hasTopRight={badgesByCorner['top-right'].length > 0 || hasTopRightAction}
        roundedTopClass={roundedTopClass}
        roundedTopLeftClass={roundedTopLeftClass}
        roundedTopRightClass={roundedTopRightClass}
      />

      {/* Corner-grouped configurable cover badges */}
      {(['top-left', 'top-right', 'bottom-left'] as const).map((corner) =>
        badgesByCorner[corner].length > 0 ? (
          <div key={corner} className={`${getCornerPositionClass(corner, badgePlacement)} flex-wrap`}>
            {badgesByCorner[corner].map((item) => (
              <CoverBadgeChip
                key={item.key}
                badgeKey={item.key}
                corner={corner}
                suffix={item.suffix}
                textOverride={item.textOverride}
                size={badgeSize}
              />
            ))}
          </div>
        ) : null
      )}

      {/* Bottom-Right: any badge assigned here + child owner monograms */}
      {(badgesByCorner['bottom-right'].length > 0 || nonSharedOwners.length > 0) && (
        <div
          data-cover-slot={COVER_BADGE_SLOTS.owners.slot}
          className={`${getCornerPositionClass('bottom-right', badgePlacement)} justify-end`}
        >
          {badgesByCorner['bottom-right'].map((item) => (
            <CoverBadgeChip
              key={item.key}
              badgeKey={item.key}
              corner="bottom-right"
              suffix={item.suffix}
              textOverride={item.textOverride}
              size={badgeSize}
            />
          ))}
          {nonSharedOwners.length > 0 && (
            <OwnerAvatarStack
              owners={nonSharedOwners}
              profiles={profiles}
              size="xs"
              className={badgePlacement === 'flush' ? 'm-1' : ''}
            />
          )}
        </div>
      )}
    </>
  );
};

interface BookCoverProps {
  book: BookCoverData;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'grid' | 'fill';
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  showBadges?: boolean;
  badgeSize?: 'cover' | 'sm';
  activeProfile?: ChildProfile | null;
  profiles?: ChildProfile[];
  isReadOnActiveShelf?: boolean;
  isPickedInRotation?: boolean;
  isOnActiveShelf?: boolean;
  hideRotationAdorno?: boolean;
  hideOwnedBadge?: boolean;
  hideFallbackText?: boolean;
  fallbackIcon?: string;
  fallbackIconClassName?: string;
  alt?: string;
  cooldownDaysRemaining?: number;
  isStaleUnread?: boolean;
  staleShelfDays?: number;
  usageRecencyLabel?: string;
  usageInCooldown?: boolean;
  usageIsOnShelf?: boolean;
  suppressTopLeftBadges?: boolean;
  suppressBottomBadges?: boolean;
  hasTopLeftAction?: boolean;
  hasTopRightAction?: boolean;
  noShadow?: boolean;
  flush?: boolean;
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
  onClick?: () => void;
}

const BookCoverBase: React.FC<BookCoverProps> = ({
  book,
  size = 'md',
  aspectRatio = 'portrait',
  cornerStyle,
  showBadges = false,
  badgeSize = 'cover',
  activeProfile = null,
  profiles = EMPTY_PROFILES,
  isReadOnActiveShelf = false,
  isPickedInRotation = false,
  isOnActiveShelf = false,
  hideRotationAdorno = false,
  hideOwnedBadge = false,
  hideFallbackText = false,
  fallbackIcon,
  fallbackIconClassName = 'w-3.5 h-3.5 text-ink-muted',
  alt,
  cooldownDaysRemaining = 0,
  isStaleUnread = false,
  staleShelfDays = 0,
  usageRecencyLabel,
  usageInCooldown = false,
  usageIsOnShelf = false,
  suppressTopLeftBadges = false,
  suppressBottomBadges = false,
  hasTopLeftAction = false,
  hasTopRightAction = false,
  noShadow = false,
  flush = false,
  priority = false,
  fetchPriority,
  className = '',
  onClick,
}) => {
  const { badgeConfig, badgePlacement, topScrim, showOwners } = useCoverBadgeSettings();
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [book.coverUrl]);

  const spineKey = book.spineColor || 'teal';
  const palette =
    BOOK_SPINE_PALETTES_BY_KEY[spineKey] || BOOK_SPINE_PALETTES_BY_KEY.teal;

  const isFill = size === 'fill';
  const isGrid = size === 'grid';
  const isSquare = aspectRatio !== 'portrait';
  const gridShadow = noShadow || flush ? '' : ' shadow-xs';
  const isRoundedCorners = !flush && cornerStyle === 'rounded';
  const radiusClass = flush
    ? 'rounded-none'
    : cornerStyle === 'sharp'
      ? 'rounded-none'
      : cornerStyle === 'rounded'
        ? size === 'lg' || size === 'xl'
          ? 'rounded-xl'
          : isGrid || size === 'md'
            ? 'rounded-lg'
            : 'rounded-md'
        : 'rounded-[var(--radius-cover)]';

  const dims = isFill
    ? `w-full h-full ${radiusClass}${gridShadow}`
    : isSquare
    ? isGrid
      ? `w-full aspect-square ${radiusClass}${gridShadow}`
      : size === 'xs'
        ? `w-11 h-11 aspect-square ${radiusClass}`
        : size === 'sm'
          ? `w-14 h-14 aspect-square ${radiusClass}`
          : size === 'lg'
            ? `w-32 h-32 aspect-square ${radiusClass}`
            : size === 'xl'
              ? `w-40 h-40 sm:w-44 sm:h-44 aspect-square ${radiusClass}`
              : `w-20 h-20 aspect-square ${radiusClass}`
    : isGrid
      ? `w-full aspect-[3/4] ${radiusClass}${gridShadow}`
      : size === 'xs'
        ? `w-11 h-[58px] ${radiusClass}`
        : size === 'sm'
          ? `w-14 h-[74px] ${radiusClass}`
          : size === 'lg'
            ? `w-32 h-[170px] ${radiusClass}`
            : size === 'xl'
              ? `w-40 h-[213px] sm:w-44 sm:h-[234px] ${radiusClass}`
              : `w-20 h-[106px] ${radiusClass}`;
  const titleSnippet =
    book.title.length > 34 ? `${book.title.slice(0, 32).trim()}…` : book.title;
  const authorLast = (book.authors?.[0] || '').split(' ').pop() || '';

  const isSmallCover = size === 'xs' || size === 'sm' || isFill;
  const shouldRenderOverlays = showBadges && !isSmallCover;
  const shouldRenderScrimOnly = !shouldRenderOverlays && (hasTopLeftAction || hasTopRightAction) && !isSmallCover;

  const { badgesByCorner, nonSharedOwners } = useMemo(
    () =>
      shouldRenderOverlays
        ? resolveCoverBadges({
            book,
            badgeConfig,
            activeProfile,
            showUsageAdorno: !hideRotationAdorno,
            hideOwnedBadge,
            showOwners,
            isReadOnActiveShelf,
            isPickedInRotation,
            isOnActiveShelf,
            cooldownDaysRemaining,
            isStaleUnread,
            staleShelfDays,
            usageRecencyLabel,
            usageInCooldown,
            usageIsOnShelf,
            suppressTopLeftBadges,
            suppressBottomBadges,
          })
        : {
            badgesByCorner: {
              'top-left': [],
              'top-right': [],
              'bottom-left': [],
              'bottom-right': [],
            } as CoverBadgesByCorner,
            nonSharedOwners: [],
          },
    [
      shouldRenderOverlays,
      book,
      badgeConfig,
      activeProfile,
      hideRotationAdorno,
      hideOwnedBadge,
      showOwners,
      isReadOnActiveShelf,
      isPickedInRotation,
      isOnActiveShelf,
      cooldownDaysRemaining,
      isStaleUnread,
      staleShelfDays,
      usageRecencyLabel,
      usageInCooldown,
      usageIsOnShelf,
      suppressTopLeftBadges,
      suppressBottomBadges,
    ]
  );

  const roundedTopClass = isRoundedCorners ? 'rounded-t-lg' : 'rounded-t-none';
  const roundedTopLeftClass = isRoundedCorners ? 'rounded-tl-lg' : 'rounded-tl-none';
  const roundedTopRightClass = isRoundedCorners ? 'rounded-tr-lg' : 'rounded-tr-none';

  return (
    <div
      onClick={onClick}
      className={`relative ${isGrid || isFill ? '' : 'shrink-0'} ${dims} overflow-hidden bg-surface-subtle select-none ${className}`}
    >
      {/* Cloth-bound Fallback always underneath */}
      {hideFallbackText ? (
        <div
          className={`lr-cover-fallback absolute inset-0 flex items-center justify-center overflow-hidden ${radiusClass} ${
            fallbackIcon ? 'bg-surface-subtle text-ink-muted' : `${palette.bg} ${palette.text} border border-hairline`
          }`}
        >
          {fallbackIcon && <Icon name={fallbackIcon} className={fallbackIconClassName} />}
        </div>
      ) : (
        <div
          className={`lr-cover-fallback absolute inset-0 flex overflow-hidden ${radiusClass} ${palette.bg} ${palette.text} border border-hairline`}
        >
          <div className={`${isGrid || size === 'xl' ? 'w-3' : 'w-2'} h-full shrink-0 ${palette.spine}`} />
          <div className={`flex-1 ${isGrid || size === 'xl' ? 'p-2.5 sm:p-3' : 'p-2'} flex flex-col justify-between min-w-0 text-left`}>
            <span
              className={`font-display ${
                isGrid || size === 'xl' ? 'text-[13px] sm:text-sm' : 'text-[11px]'
              } leading-snug font-semibold line-clamp-3 break-words`}
            >
              {titleSnippet}
            </span>
            <span className={`${isGrid || size === 'xl' ? 'text-[10px]' : 'text-[9px]'} opacity-85 truncate`}>
              {authorLast}
            </span>
          </div>
        </div>
      )}

      {/* Real Cover Image */}
      {book.coverUrl && !imageError && (
        <img
          src={book.coverUrl}
          alt={alt ?? `Cover of ${book.title}`}
          width={180}
          height={isSquare ? 180 : 240}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={fetchPriority}
          decoding={priority ? 'sync' : 'async'}
          className="relative z-10 w-full h-full object-cover"
          onError={() => setImageError(true)}
        />
      )}

      {(shouldRenderOverlays || shouldRenderScrimOnly) && (
        <CoverOverlays
          badgesByCorner={badgesByCorner}
          nonSharedOwners={nonSharedOwners}
          profiles={profiles}
          badgePlacement={badgePlacement}
          topScrim={topScrim}
          badgeSize={badgeSize}
          hasTopLeftAction={hasTopLeftAction}
          hasTopRightAction={hasTopRightAction}
          roundedTopClass={roundedTopClass}
          roundedTopLeftClass={roundedTopLeftClass}
          roundedTopRightClass={roundedTopRightClass}
        />
      )}
    </div>
  );
};

export const BookCover = memo(BookCoverBase);
