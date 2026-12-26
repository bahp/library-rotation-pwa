import React, { memo, useMemo } from 'react';
import { BookCover } from './BookCover.js';
import { CoverBadgeChip, CoverTopScrim, getCornerPositionClass } from './CoverBadgeChip.js';
import { HorizontalBookCarousel } from './HorizontalBookCarousel.js';
import { Icon } from './Icon.js';
import {
  useCoverBadgeSettings,
  type CoverBadgeKey,
  type CoverBadgePosition,
} from '../../context/CoverBadgeContext.js';
import {
  formatBookAgeLabel,
  formatBookBinding,
  isBookRotatable,
  normalizeBookCondition,
  normalizeCollectionStatus,
} from '../../types/models.js';
import {
  AVATAR_TONES,
  COVER_BADGE_SLOTS,
  normalizeBookCardCustomWidth,
} from '../../config/index.js';
import type {
  Book,
  BookCardAgeFormat,
  BookCardFrame,
  BookCardInfoPlacement,
  BookCardMetaField,
  BookCardSize,
  BookCardTextAlign,
  ChildProfile,
  CoverAspectRatio,
  CoverCornerStyle,
} from '../../types/models.js';

export interface BookCardUsageMeta {
  compactRecencyLabel?: string;
  shortRecencyLabel?: string;
  inCooldown?: boolean;
  isCurrentlyOnActiveShelf?: boolean;
}

export function extractBookPublicationYear(book: Book): string | null {
  if (typeof book.publishedYear === 'number' && Number.isFinite(book.publishedYear) && book.publishedYear > 0) {
    return String(Math.trunc(book.publishedYear));
  }
  const raw = String(book.publishedYear || '').trim();
  if (!raw) return null;
  const match = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(raw);
  return match ? match[1] : null;
}

export function getBookCardWidthTokens(
  size: BookCardSize = 'compact',
  customWidth?: number,
  infoPlacement: BookCardInfoPlacement = 'below',
  density: 'standard' | 'dense' = 'standard'
) {
  const isCoverOnly = infoPlacement === 'cover-only';
  const isDense = density === 'dense';

  if (size === 'custom') {
    const px = normalizeBookCardCustomWidth(customWidth);
    const mobilePx = Math.min(px, 152);
    const tightGap = isDense || isCoverOnly || px <= 120;
    return {
      sm: mobilePx,
      lg: px,
      gapSm: tightGap ? '0.5rem' : '0.625rem',
      gapLg: tightGap ? '0.625rem' : '0.875rem',
      effectiveTier: (px < 130 ? 'compact' : px >= 200 ? 'large' : 'regular') as 'compact' | 'regular' | 'large',
    };
  }

  if (size === 'large') {
    return {
      sm: 146,
      lg: 222,
      gapSm: isDense ? '0.5rem' : '0.625rem',
      gapLg: isDense ? '1rem' : '1.25rem',
      effectiveTier: 'large' as const,
    };
  }

  if (size === 'regular') {
    return {
      sm: 122,
      lg: 168,
      gapSm: isDense || isCoverOnly ? '0.5rem' : '0.625rem',
      gapLg: isDense || isCoverOnly ? '0.75rem' : '1rem',
      effectiveTier: 'regular' as const,
    };
  }

  return {
    sm: 104,
    lg: 126,
    gapSm: isDense || isCoverOnly ? '0.5rem' : '0.625rem',
    gapLg: isDense || isCoverOnly ? '0.625rem' : '0.75rem',
    effectiveTier: 'compact' as const,
  };
}

export interface BookCoverGridProps {
  size?: BookCardSize;
  customWidth?: number;
  density?: 'standard' | 'dense';
  infoPlacement?: BookCardInfoPlacement;
  className?: string;
  children: React.ReactNode;
}

export const BookCoverGrid: React.FC<BookCoverGridProps> = ({
  size = 'compact',
  customWidth,
  density = 'standard',
  infoPlacement = 'below',
  className = '',
  children,
}) => {
  const tokens = getBookCardWidthTokens(size, customWidth, infoPlacement, density);

  return (
    <div
      data-book-grid-size={size}
      style={
        {
          '--lr-card-min-sm': `${tokens.sm}px`,
          '--lr-card-min-lg': `${tokens.lg}px`,
          '--lr-grid-gap': tokens.gapSm,
          '--lr-grid-gap-lg': tokens.gapLg,
        } as React.CSSProperties
      }
      className={`lr-book-grid ${className}`}
    >
      {children}
    </div>
  );
};

export interface BookCoverListProps {
  className?: string;
  children: React.ReactNode;
}

export const BookCoverList: React.FC<BookCoverListProps> = ({
  className = '',
  children,
}) => {
  return <div className={`space-y-2 ${className}`}>{children}</div>;
};

export interface BookCoverSlideProps {
  itemCount: number;
  ariaLabel?: string;
  showPagination?: boolean;
  fullBleed?: boolean | 'page' | 'card';
  children: React.ReactNode;
}

export const BookCoverSlide: React.FC<BookCoverSlideProps> = ({
  itemCount,
  ariaLabel,
  showPagination = true,
  fullBleed = false,
  children,
}) => {
  return (
    <HorizontalBookCarousel
      itemCount={itemCount}
      ariaLabel={ariaLabel}
      showPagination={showPagination}
      fullBleed={fullBleed}
    >
      {children}
    </HorizontalBookCarousel>
  );
};

export interface BookCoverCardProps {
  book: Book;
  activeProfile?: ChildProfile | null;
  profiles?: ChildProfile[];
  layout?: 'grid' | 'carousel' | 'list';
  size?: BookCardSize;
  customWidth?: number;
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  infoPlacement?: BookCardInfoPlacement;
  cardFrame?: BookCardFrame;
  showCoverOverlays?: boolean;
  showUsageAdorno?: boolean;
  hideOwnedBadge?: boolean;
  showRotationHistory?: boolean;
  fields?: readonly BookCardMetaField[];
  ageFormat?: BookCardAgeFormat;
  textAlign?: BookCardTextAlign;
  usage?: BookCardUsageMeta | null;
  customMetaLine?: string | null;
  customStatusText?: string | null;
  isOnShelf?: boolean;
  isRead?: boolean;
  isPicked?: boolean;
  highlightState?: 'none' | 'picked' | 'read' | 'selected';
  hideBookCoverInternalBadges?: boolean;
  rankNumber?: number;
  dataBookCard?: string;
  onInspect: (book: Book) => void;
  topLeftCoverAction?: React.ReactNode;
  topRightCoverAction?: React.ReactNode;
  bottomLeftCoverAction?: React.ReactNode;
  bottomRightCoverAction?: React.ReactNode;
  listTrailingAction?: React.ReactNode;
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
}

const EMPTY_PROFILES: ChildProfile[] = [];
const DEFAULT_BOOK_CARD_FIELDS: readonly BookCardMetaField[] = [
  'title',
  'author',
  'age',
  'format',
  'usage',
];

const BookCoverCardBase: React.FC<BookCoverCardProps> = ({
  book,
  activeProfile = null,
  profiles = EMPTY_PROFILES,
  layout = 'grid',
  size = 'compact',
  customWidth,
  aspectRatio = 'portrait',
  cornerStyle = 'sharp',
  infoPlacement = 'below',
  cardFrame = 'borderless',
  showCoverOverlays = true,
  showUsageAdorno = true,
  hideOwnedBadge = false,
  showRotationHistory = true,
  fields = DEFAULT_BOOK_CARD_FIELDS,
  ageFormat = 'full',
  textAlign = 'left',
  usage = null,
  customMetaLine = null,
  customStatusText = null,
  isOnShelf = false,
  isRead = false,
  isPicked = false,
  highlightState = 'none',
  hideBookCoverInternalBadges = false,
  rankNumber,
  dataBookCard,
  onInspect,
  topLeftCoverAction,
  topRightCoverAction,
  bottomLeftCoverAction,
  bottomRightCoverAction,
  listTrailingAction,
  priority = false,
  fetchPriority,
  className = '',
}) => {
  const { badgeConfig, badgePlacement, topScrim, showOwners } = useCoverBadgeSettings();
  const isRoundedCorners = cornerStyle === 'rounded';
  const coverCornerClass = isRoundedCorners ? 'rounded-lg' : 'rounded-none';
  const fullBleedCardCornerClass = isRoundedCorners ? 'rounded-[var(--radius-card)]' : 'rounded-none';
  const overlayScrimCornerClass = isRoundedCorners ? 'rounded-b-lg' : 'rounded-b-none';

  const widthTokens = getBookCardWidthTokens(size, customWidth, infoPlacement);
  const sizeTier = widthTokens.effectiveTier;
  const primaryAuthor = (book.authors && book.authors[0]) || 'Unknown Author';
  const fieldSet = useMemo(() => new Set<BookCardMetaField>(fields), [fields]);
  const yearLabel = extractBookPublicationYear(book);
  const pagesLabel =
    typeof book.pageCount === 'number' && book.pageCount > 0 ? `${book.pageCount}p` : null;

  const status = normalizeCollectionStatus(book.collectionStatus);
  const condition = normalizeBookCondition(book.condition);

  const isAgePill = ageFormat === 'pill';
  const isCentered = textAlign === 'center';
  const resolvedAgeMin =
    typeof book.ageMin === 'number' && Number.isFinite(book.ageMin)
      ? book.ageMin
      : book.targetAgeRange?.min;
  const resolvedAgeMax =
    typeof book.ageMax === 'number' && Number.isFinite(book.ageMax)
      ? book.ageMax
      : book.targetAgeRange?.max;
  const ageLabel = formatBookAgeLabel(resolvedAgeMin, resolvedAgeMax, {
    withPrefix: ageFormat === 'full',
  });
  const showAgeField = fieldSet.has('age');
  const agePillLabel = showAgeField && isAgePill && ageLabel ? ageLabel : null;
  const showFormatField = fieldSet.has('format');
  const inlineSpecs: string[] = [];
  if (fieldSet.has('year') && yearLabel) inlineSpecs.push(yearLabel);
  if (fieldSet.has('pages') && pagesLabel) inlineSpecs.push(pagesLabel);
  if (showAgeField && ageLabel && !isAgePill) inlineSpecs.push(ageLabel);
  const bindingLabel = formatBookBinding(book.format);
  if (showFormatField && bindingLabel) inlineSpecs.push(bindingLabel);

  const resolvedUsageText =
    customStatusText ||
    (fieldSet.has('usage') && showRotationHistory && isBookRotatable(book) && usage?.compactRecencyLabel
      ? usage.compactRecencyLabel
      : null);

  const nonSharedOwners = useMemo(
    () => (showOwners ? (book.owners || []).filter((o) => o && o !== 'shared') : []),
    [showOwners, book.owners]
  );

  const profileById = useMemo(() => {
    if (nonSharedOwners.length === 0 || profiles.length === 0) return null;
    const map = new Map<string, ChildProfile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [nonSharedOwners.length, profiles]);

  // ---------------------------------------------------------------------------
  // LIST ROW MODE
  // ---------------------------------------------------------------------------
  if (layout === 'list') {
    const listTitleVisible = infoPlacement !== 'cover-only' || fieldSet.has('title');
    const isListBorderless = cardFrame === 'borderless';
    const isListFullBleed = cardFrame === 'full-bleed';

    const listStatusIcons: Array<{
      key: CoverBadgeKey;
      icon: string;
      color: string;
      label: string;
    }> = [];
    if (status === 'wishlist') {
      const cfg = badgeConfig.wishlist;
      listStatusIcons.push({ key: 'wishlist', icon: cfg.icon, color: cfg.color, label: cfg.label });
    } else if (status === 'library') {
      const cfg = badgeConfig.loan;
      listStatusIcons.push({ key: 'loan', icon: cfg.icon, color: cfg.color, label: cfg.label });
    } else if (status !== 'interested' && condition !== 'good') {
      const condKey: CoverBadgeKey = condition === 'torn' ? 'torn' : 'broken';
      const cfg = badgeConfig[condKey];
      listStatusIcons.push({ key: condKey, icon: cfg.icon, color: cfg.color, label: cfg.label });
    } else if (
      showCoverOverlays &&
      !hideOwnedBadge &&
      status === 'owned' &&
      badgeConfig.owned?.enabled
    ) {
      const cfg = badgeConfig.owned;
      listStatusIcons.push({
        key: 'owned',
        icon: cfg.icon,
        color: cfg.color,
        label: 'Owned · At home',
      });
    }
    if (showCoverOverlays && book.loved && badgeConfig.loved?.enabled !== false) {
      const cfg = badgeConfig.loved;
      listStatusIcons.push({
        key: 'loved',
        icon: cfg.icon,
        color: cfg.color,
        label: 'Loved favorite',
      });
    }

    return (
      <article
        data-book-card={dataBookCard ?? book.id}
        data-card-frame={cardFrame}
        className={
          isListBorderless
            ? `group isolate min-w-0 rounded-none bg-transparent border-0 border-b ${
                highlightState === 'read' || highlightState === 'picked'
                  ? 'border-primary/45'
                  : 'border-edge-subtle hover:border-primary/45'
              } px-0.5 py-2 flex items-center justify-between gap-2.5 transition-colors ${className}`
            : isListFullBleed
              ? `group isolate min-w-0 ${fullBleedCardCornerClass} overflow-hidden bg-surface border ${
                  highlightState === 'read' || highlightState === 'picked'
                    ? 'border-primary/45'
                    : 'border-edge hover:border-primary/45'
                } p-0 pr-2 sm:pr-2.5 lr-card flex items-center justify-between gap-2.5 transition-[border-color,box-shadow] ${className}`
              : `group isolate min-w-0 rounded-[var(--radius-card)] bg-surface border ${
                  highlightState === 'read' || highlightState === 'picked'
                    ? 'border-primary/45'
                    : 'border-edge hover:border-primary/45'
                } p-2 sm:p-2.5 lr-card flex items-center justify-between gap-2.5 transition-[border-color,box-shadow] ${className}`
        }
      >
        <button
          type="button"
          data-action="inspect-book"
          data-book-id={book.id}
          onClick={() => onInspect(book)}
          aria-label={`Inspect ${book.title} by ${primaryAuthor}`}
          className={`flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer ${
            isListFullBleed ? 'rounded-none' : 'rounded-lg'
          } focus-visible:outline-2 focus-visible:outline-primary`}
        >
          <div
            className={`shrink-0 ${
              isListFullBleed ? 'rounded-none' : coverCornerClass
            } overflow-hidden bg-surface-subtle ${isListBorderless ? 'lr-cover-shadow' : ''}`}
          >
            <BookCover
              book={book}
              size={sizeTier === 'large' ? 'md' : sizeTier === 'regular' ? 'sm' : 'xs'}
              aspectRatio={aspectRatio}
              cornerStyle={cornerStyle}
              showBadges={false}
              hideRotationAdorno
              hideOwnedBadge={hideOwnedBadge}
              activeProfile={activeProfile}
              profiles={profiles}
              isOnActiveShelf={isOnShelf}
              isReadOnActiveShelf={isRead}
              isPickedInRotation={isPicked}
              noShadow={isListBorderless || isListFullBleed}
              flush={isListFullBleed}
              priority={priority}
              fetchPriority={fetchPriority}
            />
          </div>

          <div className="flex-1 min-w-0">
            {listTitleVisible && (
              <div className="flex items-center gap-1.5 min-w-0">
                <h2
                  className={`font-sans text-sm sm:text-[15px] font-semibold text-ink leading-tight truncate group-hover:text-primary transition-colors ${
                    isRead ? 'opacity-80' : ''
                  }`}
                >
                  {book.title}
                </h2>
                {listStatusIcons.length > 0 && (
                  <span className="shrink-0 inline-flex items-center gap-1">
                    {listStatusIcons.map((item) => (
                      <span
                        key={item.key}
                        title={item.label}
                        aria-label={item.label}
                        style={{ color: item.color }}
                        className="shrink-0 inline-flex items-center justify-center"
                      >
                        <Icon name={item.icon} className="w-3.5 h-3.5" strokeWidth={2.2} />
                      </span>
                    ))}
                  </span>
                )}
              </div>
            )}

            {fieldSet.has('author') && (
              <p className="text-xs text-ink-secondary truncate leading-tight mt-0.5">
                {primaryAuthor}
              </p>
            )}

            {(agePillLabel || inlineSpecs.length > 0 || resolvedUsageText || customMetaLine) && (
              <div className="space-y-0.5 text-[11px] text-ink-muted leading-tight mt-0.5 font-mono-tabular min-w-0">
                {(agePillLabel || inlineSpecs.length > 0 || resolvedUsageText) && (
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                    {agePillLabel && (
                      <span className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[9.5px] font-semibold leading-tight bg-surface-subtle text-ink-secondary border border-edge-subtle shrink-0">
                        {agePillLabel}
                      </span>
                    )}
                    {(inlineSpecs.length > 0 || resolvedUsageText) && (
                      <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
                        {inlineSpecs.map((spec, idx) => (
                          <React.Fragment key={`${spec}-${idx}`}>
                            {idx > 0 && (
                              <span aria-hidden="true" className="opacity-60">
                                ·
                              </span>
                            )}
                            <span className="font-sans whitespace-nowrap">{spec}</span>
                          </React.Fragment>
                        ))}
                        {resolvedUsageText && (
                          <>
                            {inlineSpecs.length > 0 && (
                              <span aria-hidden="true" className="opacity-60">
                                ·
                              </span>
                            )}
                            <span
                              data-library-usage-line="true"
                              className={`font-sans whitespace-nowrap ${
                                usage?.inCooldown
                                  ? 'text-accent font-medium'
                                  : usage?.isCurrentlyOnActiveShelf || isRead || isPicked
                                    ? 'text-primary font-semibold'
                                    : ''
                              }`}
                            >
                              {resolvedUsageText}
                            </span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                )}
                {customMetaLine && (
                  <p className="font-sans text-[10.5px] text-primary font-semibold truncate">
                    {customMetaLine}
                  </p>
                )}
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {showCoverOverlays && nonSharedOwners.length > 0 && (
            <div className="hidden sm:flex -space-x-1">
              {nonSharedOwners.slice(0, 2).map((ownerId) => {
                const prof = profileById?.get(ownerId);
                const tone = AVATAR_TONES[prof?.avatarTone || 'teal'] || AVATAR_TONES.teal;
                return (
                  <span
                    key={ownerId}
                    title={prof?.name || ownerId}
                    className={`w-5 h-5 rounded-full text-[10px] font-bold inline-flex items-center justify-center ring-1 ring-surface ${tone}`}
                  >
                    {(prof?.name || ownerId).charAt(0).toUpperCase()}
                  </span>
                );
              })}
            </div>
          )}
          {listTrailingAction || (
            <button
              type="button"
              onClick={() => onInspect(book)}
              aria-label={`Inspect ${book.title}`}
              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-ink-muted group-hover:text-ink cursor-pointer"
            >
              <Icon name="chevronRight" className="w-4 h-4" />
            </button>
          )}
        </div>
      </article>
    );
  }

  // ---------------------------------------------------------------------------
  // GRID & CAROUSEL CARD MODES
  // ---------------------------------------------------------------------------
  const isCarousel = layout === 'carousel';
  const isCoverOnly = infoPlacement === 'cover-only';
  const isOverlay = infoPlacement === 'overlay';
  const isBorderless = cardFrame === 'borderless' || isCoverOnly;
  const isFullBleed = !isCoverOnly && !isOverlay && cardFrame === 'full-bleed';

  const carouselWidthClass = isCarousel ? 'lr-book-slide-card' : '';

  const outerCardClass = isCoverOnly
    ? `group isolate relative min-w-0 transition-transform ${carouselWidthClass}`
    : isOverlay
      ? isBorderless
        ? `group isolate relative flex flex-col min-w-0 ${coverCornerClass} overflow-hidden lr-cover-shadow transition-shadow ${
            highlightState === 'picked'
              ? 'ring-2 ring-primary ring-offset-2 ring-offset-canvas'
              : highlightState === 'read' || highlightState === 'selected'
                ? 'ring-[1.5px] ring-primary/70 ring-offset-2 ring-offset-canvas'
                : ''
          } ${carouselWidthClass}`
        : `group isolate relative flex flex-col min-w-0 ${coverCornerClass} overflow-hidden bg-surface-subtle border ${
            highlightState === 'picked' || highlightState === 'read' || highlightState === 'selected'
              ? 'border-primary/60 ring-2 ring-primary/25'
              : 'border-edge hover:border-secondary'
          } lr-card transition-[border-color,box-shadow] ${carouselWidthClass}`
      : isBorderless
        ? `group isolate flex flex-col justify-between min-w-0 transition-transform ${carouselWidthClass}`
        : isFullBleed
          ? `group isolate flex flex-col justify-between min-w-0 ${fullBleedCardCornerClass} overflow-hidden bg-surface border ${
              highlightState === 'picked' || highlightState === 'read' || highlightState === 'selected'
                ? 'border-primary/50'
                : 'border-edge hover:border-secondary'
            } p-0 lr-card transition-[border-color,box-shadow] ${carouselWidthClass}`
          : `group isolate flex flex-col justify-between min-w-0 rounded-[var(--radius-card)] bg-surface border ${
              highlightState === 'picked' || highlightState === 'read' || highlightState === 'selected'
                ? 'border-primary/50'
                : 'border-edge hover:border-secondary'
            } ${
              sizeTier === 'compact'
                ? 'p-1.5 sm:p-2'
                : sizeTier === 'large'
                  ? 'p-3 sm:p-3.5'
                  : 'p-2 sm:p-2.5'
            } lr-card transition-[border-color,box-shadow] ${carouselWidthClass}`;

  const coverHighlightRing =
    isBorderless &&
    !isOverlay &&
    (highlightState === 'picked'
      ? 'ring-2 ring-primary ring-offset-2 ring-offset-canvas'
      : highlightState === 'read' || highlightState === 'selected'
        ? 'ring-[1.5px] ring-primary/70 ring-offset-2 ring-offset-canvas'
        : '');

  const externalBadgesByCorner: Record<
    CoverBadgePosition,
    Array<{ key: CoverBadgeKey; textOverride?: string }>
  > = {
    'top-left': [],
    'top-right': [],
    'bottom-left': [],
    'bottom-right': [],
  };
  const hasRankCorner = typeof rankNumber === 'number' && rankNumber > 0;
  if (showCoverOverlays && hideBookCoverInternalBadges) {
    const pushBadge = (key: CoverBadgeKey, textOverride?: string) => {
      const cfg = badgeConfig[key];
      if (!cfg || !cfg.enabled) return;
      if (hasRankCorner && cfg.position === 'top-left') return;
      externalBadgesByCorner[cfg.position].push({ key, textOverride });
    };

    if (status === 'wishlist') pushBadge('wishlist');
    else if (status === 'library') pushBadge('loan');
    else if (status === 'interested') {
      // interested books intentionally omit top-left catalog badge
    } else if (condition !== 'good') {
      pushBadge(condition === 'torn' ? 'torn' : 'broken');
    } else if (!hideOwnedBadge && status === 'owned') {
      pushBadge('owned');
    }

    if (book.loved) pushBadge('loved');

    if (showUsageAdorno && isBookRotatable(book)) {
      if (isRead) pushBadge('read');
      else if (isPicked) pushBadge('picked');
      else if (usage?.inCooldown) pushBadge('cooldown', usage.compactRecencyLabel);
      else if (usage?.isCurrentlyOnActiveShelf) pushBadge('on-shelf');
      else if (!book.rotationCount || book.rotationCount === 0) pushBadge('never-rotated');
      else if (usage?.compactRecencyLabel) pushBadge('read', usage.compactRecencyLabel);
    }
  }

  const hasOverlayText =
    isOverlay &&
    (fieldSet.has('title') ||
      fieldSet.has('author') ||
      Boolean(agePillLabel) ||
      inlineSpecs.length > 0 ||
      Boolean(resolvedUsageText) ||
      Boolean(customMetaLine));

  const titleSizeClass =
    sizeTier === 'compact'
      ? 'text-xs sm:text-[13px]'
      : sizeTier === 'large'
        ? 'text-sm sm:text-base'
        : 'text-[13px] sm:text-sm';

  return (
    <article
      data-book-card={dataBookCard ?? book.id}
      data-card-frame={isBorderless ? 'borderless' : isFullBleed ? 'full-bleed' : 'framed'}
      style={
        isCarousel
          ? ({
              '--lr-card-min-sm': `${widthTokens.sm}px`,
              '--lr-card-min-lg': `${widthTokens.lg}px`,
            } as React.CSSProperties)
          : undefined
      }
      className={`${outerCardClass} ${className}`}
    >
      <div className="relative">
        <button
          type="button"
          data-action="inspect-book"
          data-book-id={book.id}
          onClick={() => onInspect(book)}
          aria-label={`Inspect ${book.title} by ${primaryAuthor}`}
          className={`relative block w-full ${
            isFullBleed ? 'rounded-none' : coverCornerClass
          } overflow-hidden bg-surface-subtle transition-transform active:scale-[0.98] cursor-pointer ${
            isBorderless && !isOverlay ? 'lr-cover-shadow' : ''
          } ${coverHighlightRing}`}
        >
          <BookCover
            book={book}
            size="grid"
            aspectRatio={aspectRatio}
            cornerStyle={cornerStyle}
            showBadges={showCoverOverlays && !hideBookCoverInternalBadges}
            hideRotationAdorno={!showCoverOverlays || !showUsageAdorno || isOverlay}
            hideOwnedBadge={hideOwnedBadge}
            activeProfile={activeProfile}
            profiles={profiles}
            isOnActiveShelf={isOnShelf}
            isReadOnActiveShelf={isRead}
            isPickedInRotation={isPicked}
            noShadow={isBorderless || isFullBleed}
            flush={isFullBleed}
            priority={priority}
            fetchPriority={fetchPriority}
          />

          {/* Editorial Full-Corner Top Rank Triangle clipped cleanly inside cover corners */}
          {typeof rankNumber === 'number' && rankNumber > 0 && (
            <div
              data-cover-rank={rankNumber}
              aria-label={`Rank #${rankNumber}`}
              className="pointer-events-none absolute top-0 left-0 z-30 w-11 h-11 drop-shadow-xs select-none"
            >
              <svg
                viewBox="0 0 44 44"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full block"
              >
                <polygon points="0,0 44,0 0,44" fill="var(--text-primary)" />
                <line
                  x1="44"
                  y1="0"
                  x2="0"
                  y2="44"
                  stroke="var(--background)"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
              </svg>
              <span
                className={`absolute font-display font-semibold font-mono-tabular leading-none text-canvas ${
                  rankNumber >= 10
                    ? 'top-[4px] left-[4px] text-[11px] tracking-tight'
                    : 'top-[4px] left-[6.5px] text-[14px]'
                }`}
              >
                {rankNumber}
              </span>
            </div>
          )}
        </button>

        {/* Optional dark gradient scrim behind external top-corner badges or interactive actions */}
        <CoverTopScrim
          mode={topScrim}
          hasTopLeft={
            (showCoverOverlays &&
              hideBookCoverInternalBadges &&
              externalBadgesByCorner['top-left'].length > 0) ||
            Boolean(topLeftCoverAction)
          }
          hasTopRight={
            (showCoverOverlays &&
              hideBookCoverInternalBadges &&
              externalBadgesByCorner['top-right'].length > 0) ||
            Boolean(topRightCoverAction)
          }
          roundedTopClass={isFullBleed || !isRoundedCorners ? 'rounded-t-none' : 'rounded-t-lg'}
          roundedTopLeftClass={isFullBleed || !isRoundedCorners ? 'rounded-tl-none' : 'rounded-tl-lg'}
          roundedTopRightClass={isFullBleed || !isRoundedCorners ? 'rounded-tr-none' : 'rounded-tr-lg'}
        />

        {/* Custom corner overlays when caller disables internal BookCover badges (Library style) */}
        {showCoverOverlays &&
          hideBookCoverInternalBadges &&
          (['top-left', 'top-right'] as const).map((corner) =>
            externalBadgesByCorner[corner].length > 0 ? (
              <div
                key={corner}
                className={`${getCornerPositionClass(corner, badgePlacement)} flex-wrap`}
              >
                {externalBadgesByCorner[corner].map((item) => (
                  <CoverBadgeChip
                    key={item.key}
                    badgeKey={item.key}
                    corner={corner}
                    textOverride={item.textOverride}
                    size="sm"
                  />
                ))}
              </div>
            ) : null
          )}

        {showCoverOverlays &&
          hideBookCoverInternalBadges &&
          !isOverlay &&
          externalBadgesByCorner['bottom-left'].length > 0 && (
            <div className={`${getCornerPositionClass('bottom-left', badgePlacement)} flex-wrap`}>
              {externalBadgesByCorner['bottom-left'].map((item) => (
                <CoverBadgeChip
                  key={item.key}
                  badgeKey={item.key}
                  corner="bottom-left"
                  textOverride={item.textOverride}
                  size="sm"
                />
              ))}
            </div>
          )}

        {showCoverOverlays &&
          hideBookCoverInternalBadges &&
          !isOverlay &&
          (externalBadgesByCorner['bottom-right'].length > 0 || nonSharedOwners.length > 0) && (
            <div
              data-cover-slot={COVER_BADGE_SLOTS.owners.slot}
              className={`${getCornerPositionClass('bottom-right', badgePlacement)} justify-end`}
            >
              {externalBadgesByCorner['bottom-right'].map((item) => (
                <CoverBadgeChip
                  key={item.key}
                  badgeKey={item.key}
                  corner="bottom-right"
                  textOverride={item.textOverride}
                  size="sm"
                />
              ))}
              {nonSharedOwners.length > 0 && (
                <div className={`flex -space-x-1 shrink-0 ${badgePlacement === 'flush' ? 'm-1' : ''}`}>
                  {nonSharedOwners.slice(0, 2).map((ownerId) => {
                    const prof = profileById?.get(ownerId);
                    const tone = AVATAR_TONES[prof?.avatarTone || 'teal'] || AVATAR_TONES.teal;
                    return (
                      <span
                        key={ownerId}
                        title={prof?.name || ownerId}
                        className={`w-4 h-4 rounded-full text-[9px] font-bold inline-flex items-center justify-center ring-1 ring-surface shadow-2xs ${tone}`}
                      >
                        {(prof?.name || ownerId).charAt(0).toUpperCase()}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        {/* Bottom Overlay Scrim Info Mode */}
        {isOverlay && (hasOverlayText || bottomLeftCoverAction || bottomRightCoverAction) && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-5 pb-1.5 px-2 lr-cover-overlay-scrim flex items-end gap-1.5 ${
              isCentered ? 'justify-center' : 'justify-between'
            } ${overlayScrimCornerClass}`}
          >
            {bottomLeftCoverAction && (
              <div
                className={
                  isCentered
                    ? 'pointer-events-auto absolute bottom-2 left-2 z-10'
                    : 'pointer-events-auto shrink-0 relative z-10'
                }
              >
                {bottomLeftCoverAction}
              </div>
            )}

            {hasOverlayText && (
              <button
                type="button"
                onClick={() => onInspect(book)}
                className={`pointer-events-auto flex-1 min-w-0 cursor-pointer flex flex-col ${
                  isCentered ? 'text-center items-center' : 'text-left items-start'
                }`}
              >
                {fieldSet.has('title') && (
                  <h2
                    className={`font-sans w-full ${
                      sizeTier === 'large' ? 'text-[13px] sm:text-sm' : 'text-[11px] sm:text-xs'
                    } font-semibold leading-tight line-clamp-2 drop-shadow-xs`}
                  >
                    {book.title}
                  </h2>
                )}
                {fieldSet.has('author') && (
                  <p className="w-full text-[10px] lr-cover-overlay-muted truncate leading-tight mt-0.5">
                    {primaryAuthor}
                  </p>
                )}
                {(agePillLabel || inlineSpecs.length > 0 || resolvedUsageText) && (
                  <div
                    className={`w-full flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 min-w-0 ${
                      isCentered ? 'justify-center' : 'justify-start'
                    }`}
                  >
                    {agePillLabel && (
                      <span className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[9px] font-semibold leading-tight font-mono-tabular border lr-cover-overlay-pill shrink-0">
                        {agePillLabel}
                      </span>
                    )}
                    {(inlineSpecs.length > 0 || resolvedUsageText) && (
                      <p
                        className={`text-[9.5px] lr-cover-overlay-muted leading-tight font-mono-tabular min-w-0 max-w-full flex flex-wrap items-center gap-x-1 gap-y-0.5 ${
                          isCentered ? 'justify-center' : 'justify-start'
                        }`}
                      >
                        {[...inlineSpecs, resolvedUsageText]
                          .filter(Boolean)
                          .map((item, idx) => (
                            <React.Fragment key={`${item}-${idx}`}>
                              {idx > 0 && (
                                <span aria-hidden="true" className="opacity-65">
                                  ·
                                </span>
                              )}
                              <span className="whitespace-nowrap">{item}</span>
                            </React.Fragment>
                          ))}
                      </p>
                    )}
                  </div>
                )}
                {customMetaLine && (
                  <p
                    className={`w-full text-[9.5px] font-semibold lr-cover-overlay-muted truncate leading-tight mt-0.5 ${
                      isCentered ? 'text-center' : 'text-left'
                    }`}
                  >
                    {customMetaLine}
                  </p>
                )}
              </button>
            )}

            {bottomRightCoverAction && (
              <div
                className={
                  isCentered
                    ? 'pointer-events-auto absolute bottom-2 right-2 z-10'
                    : 'pointer-events-auto shrink-0 relative z-10'
                }
              >
                {bottomRightCoverAction}
              </div>
            )}
          </div>
        )}

        {/* Corner interactive slots for Below / Cover-Only modes */}
        {topLeftCoverAction}
        {topRightCoverAction}
        {!isOverlay && bottomLeftCoverAction}
        {!isOverlay && bottomRightCoverAction}
      </div>

      {/* Below-Cover Metadata Block */}
      {infoPlacement === 'below' &&
        (fieldSet.has('title') ||
          fieldSet.has('author') ||
          Boolean(agePillLabel) ||
          inlineSpecs.length > 0 ||
          resolvedUsageText ||
          customMetaLine) && (
          <button
            type="button"
            data-action="inspect-book"
            data-book-id={book.id}
            onClick={() => onInspect(book)}
            className={`${
              isFullBleed
                ? `border-t border-edge-subtle/60 ${
                    sizeTier === 'compact'
                      ? 'px-2 pt-1.5 pb-2'
                      : sizeTier === 'large'
                        ? 'px-3 pt-2.5 pb-3'
                        : 'px-2.5 pt-2 pb-2.5'
                  }`
                : `mt-1.5 ${isBorderless ? 'px-0 pb-0' : 'px-0.5 pb-0.5'}`
            } ${
              isCentered ? 'text-center items-center' : 'text-left'
            } min-w-0 flex-1 flex flex-col justify-between ${
              isFullBleed ? 'rounded-none' : 'rounded'
            } cursor-pointer`}
          >
            <div className="min-w-0 w-full">
              {fieldSet.has('title') && (
                <h2
                  className={`font-sans ${titleSizeClass} font-semibold text-ink leading-tight line-clamp-2 group-hover:text-primary transition-colors ${
                    isRead ? 'opacity-75' : ''
                  }`}
                >
                  {book.title}
                </h2>
              )}
              {fieldSet.has('author') && (
                <p className="text-[11px] text-ink-secondary truncate leading-tight mt-0.5">
                  {primaryAuthor}
                </p>
              )}
            </div>

            {(agePillLabel || inlineSpecs.length > 0 || resolvedUsageText || customMetaLine) && (
              <div
                className={`mt-1 pt-1 border-t ${
                  isBorderless ? 'border-edge-subtle/60' : 'border-edge-subtle'
                } space-y-0.5 w-full min-w-0`}
              >
                {(agePillLabel || inlineSpecs.length > 0) && (
                  <div
                    className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 ${
                      isCentered ? 'justify-center' : 'justify-start'
                    }`}
                  >
                    {agePillLabel && (
                      <span className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[9.5px] font-semibold font-mono-tabular leading-tight bg-surface-subtle text-ink-secondary border border-edge-subtle shrink-0">
                        {agePillLabel}
                      </span>
                    )}
                    {inlineSpecs.length > 0 && (
                      <p
                        className={`text-[10px] text-ink-secondary leading-tight font-mono-tabular max-w-full flex flex-wrap items-center gap-x-1 gap-y-0.5 ${
                          isCentered ? 'justify-center' : 'justify-start'
                        }`}
                      >
                        {inlineSpecs.map((spec, idx) => (
                          <React.Fragment key={`${spec}-${idx}`}>
                            {idx > 0 && (
                              <span aria-hidden="true" className="opacity-60">
                                ·
                              </span>
                            )}
                            <span className="font-sans whitespace-nowrap">{spec}</span>
                          </React.Fragment>
                        ))}
                      </p>
                    )}
                  </div>
                )}
                {customMetaLine && (
                  <p className="text-[10px] font-semibold text-primary truncate leading-tight">
                    {customMetaLine}
                  </p>
                )}
                {!customMetaLine && resolvedUsageText && (
                  <p
                    data-library-usage-line="true"
                    title={usage?.shortRecencyLabel}
                    className={`text-[10px] truncate leading-tight ${
                      usage?.inCooldown
                        ? 'text-accent font-medium'
                        : usage?.isCurrentlyOnActiveShelf
                          ? 'text-primary font-semibold'
                          : 'text-ink-muted'
                    }`}
                  >
                    {resolvedUsageText}
                  </p>
                )}
              </div>
            )}
          </button>
        )}
    </article>
  );
};

export const BookCoverCard = memo(BookCoverCardBase);

