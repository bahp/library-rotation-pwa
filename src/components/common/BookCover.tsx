import React, { memo, useEffect, useMemo, useState } from 'react';
import { BOOK_SPINE_PALETTES_BY_KEY, AVATAR_TONES } from '../../config/index.js';
import { CoverBadgeChip, CoverTopScrim, getCornerPositionClass } from './CoverBadgeChip.js';
import { Icon } from './Icon.js';
import {
  useCoverBadgeSettings,
  type CoverBadgeKey,
  type CoverBadgePosition,
} from '../../context/CoverBadgeContext.js';
import type { Book, ChildProfile, CoverAspectRatio, CoverCornerStyle } from '../../types/models.js';

const EMPTY_PROFILES: ChildProfile[] = [];

export type BookCoverData = Pick<Book, 'title'> &
  Partial<
    Pick<
      Book,
      'id' | 'authors' | 'coverUrl' | 'spineColor' | 'collectionStatus' | 'condition' | 'loved' | 'owners' | 'rotationCount'
    >
  >;

interface BookCoverProps {
  book: BookCoverData;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'grid' | 'fill';
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  showBadges?: boolean;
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

  // Configurable cover badges grouped by corner position (hidden on small covers)
  const activeBadges: Array<{ key: CoverBadgeKey; suffix?: string }> = [];
  if (showBadges && !isSmallCover) {
    if (book.collectionStatus === 'wishlist') {
      activeBadges.push({ key: 'wishlist' });
    } else if (book.collectionStatus === 'library') {
      activeBadges.push({ key: 'loan' });
    } else if (book.condition === 'torn') {
      activeBadges.push({ key: 'torn' });
    } else if (book.condition === 'broken') {
      activeBadges.push({ key: 'broken' });
    } else if (!hideOwnedBadge && (!book.collectionStatus || book.collectionStatus === 'owned')) {
      activeBadges.push({ key: 'owned' });
    }

    if (book.loved) {
      activeBadges.push({ key: 'loved' });
    }

    if (!hideRotationAdorno && (!book.collectionStatus || book.collectionStatus === 'owned')) {
      if (isReadOnActiveShelf) {
        activeBadges.push({ key: 'read' });
      } else if (isPickedInRotation) {
        activeBadges.push({ key: 'picked' });
      } else if (isStaleUnread) {
        activeBadges.push({
          key: 'stale-unread',
          suffix: staleShelfDays > 0 ? `${staleShelfDays}d` : undefined,
        });
      } else if (isOnActiveShelf) {
        activeBadges.push({ key: 'on-shelf' });
      } else if (cooldownDaysRemaining > 0) {
        activeBadges.push({ key: 'cooldown', suffix: `${cooldownDaysRemaining}d` });
      } else if (
        book.id &&
        activeProfile &&
        Array.isArray(activeProfile.readHistoryBookIds) &&
        activeProfile.readHistoryBookIds.includes(book.id)
      ) {
        activeBadges.push({ key: 'read' });
      } else if (!book.rotationCount || book.rotationCount === 0) {
        activeBadges.push({ key: 'never-rotated' });
      }
    }
  }

  const badgesByCorner: Record<CoverBadgePosition, Array<{ key: CoverBadgeKey; suffix?: string }>> = {
    'top-left': [],
    'top-right': [],
    'bottom-left': [],
    'bottom-right': [],
  };
  for (const item of activeBadges) {
    const cfg = badgeConfig[item.key];
    if (!cfg || !cfg.enabled) continue;
    badgesByCorner[cfg.position].push(item);
  }

  // Non-shared child owners (opt-in via Settings → Appearance → Book Cards; hidden on small covers)
  const nonSharedOwners =
    showBadges && !isSmallCover && showOwners && Array.isArray(book.owners)
      ? book.owners.filter((o) => o !== 'shared')
      : [];

  const profileById = useMemo(() => {
    if (nonSharedOwners.length === 0 || profiles.length === 0) return null;
    const map = new Map<string, ChildProfile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [nonSharedOwners.length, profiles]);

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

      {/* Optional dark gradient scrim behind top-corner badges */}
      <CoverTopScrim
        mode={topScrim}
        hasTopLeft={badgesByCorner['top-left'].length > 0}
        hasTopRight={badgesByCorner['top-right'].length > 0}
      />

      {/* Corner-grouped configurable cover badges */}
      {(['top-left', 'top-right', 'bottom-left'] as const).map((corner) =>
        badgesByCorner[corner].length > 0 ? (
          <div key={corner} className={`${getCornerPositionClass(corner, badgePlacement)} flex-wrap`}>
            {badgesByCorner[corner].map((item) => (
              <CoverBadgeChip key={item.key} badgeKey={item.key} corner={corner} suffix={item.suffix} />
            ))}
          </div>
        ) : null
      )}

      {/* Bottom-Right: any badge assigned here + child owner monograms */}
      {(badgesByCorner['bottom-right'].length > 0 || nonSharedOwners.length > 0) && (
        <div className={`${getCornerPositionClass('bottom-right', badgePlacement)} justify-end`}>
          {badgesByCorner['bottom-right'].map((item) => (
            <CoverBadgeChip key={item.key} badgeKey={item.key} corner="bottom-right" suffix={item.suffix} />
          ))}
          {nonSharedOwners.length > 0 && (
            <div className={`flex -space-x-1 shrink-0 ${badgePlacement === 'flush' ? 'm-1' : ''}`}>
              {nonSharedOwners.slice(0, 2).map((ownerId) => {
                const profile = profileById?.get(ownerId);
                const initial = profile?.name ? profile.name.charAt(0).toUpperCase() : ownerId.charAt(0).toUpperCase();
                const toneClass = AVATAR_TONES[profile?.avatarTone || 'teal'] || AVATAR_TONES.teal;
                return (
                  <span
                    key={ownerId}
                    title={profile?.name || ownerId}
                    className={`w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center shadow-xs border border-surface ${toneClass}`}
                  >
                    {initial}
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

export const BookCover = memo(BookCoverBase);

