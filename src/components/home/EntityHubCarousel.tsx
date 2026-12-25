import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { ClearableInput } from '../common/ClearableInput.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import { resolvePublicAssetUrl } from '../../ui/preset-artwork.js';
import type {
  HomeEntityHubItem,
  HomeEntityHubKind,
  HomeHubImageAspect,
} from '../../types/models.js';

const INITIAL_ACCENT_STYLES: ReadonlyArray<string> = [
  'bg-primary/12 text-primary border-primary/20',
  'bg-accent/14 text-accent border-accent/25',
  'bg-success/12 text-success border-success/25',
  'bg-secondary/14 text-ink border-secondary/30',
];

function computeEntityInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function resolveToneIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % INITIAL_ACCENT_STYLES.length;
}

function formatHubKindSingular(kind: HomeEntityHubKind): string {
  switch (kind) {
    case 'character':
      return 'Character';
    case 'author':
      return 'Author';
    case 'illustrator':
      return 'Illustrator';
    case 'series':
      return 'Series';
    default:
      return 'Topic';
  }
}

function getDefaultHubAspect(kind: HomeEntityHubKind): HomeHubImageAspect {
  if (kind === 'author' || kind === 'illustrator') return '4:3';
  return 'circle';
}

function getHubImageFolder(kind: HomeEntityHubKind): string {
  switch (kind) {
    case 'author':
      return 'assets/images/authors';
    case 'illustrator':
      return 'assets/images/illustrators';
    case 'series':
      return 'assets/images/series';
    case 'character':
      return 'assets/images/characters';
    default:
      return 'assets/images/characters';
  }
}

/**
 * Normalizes an entity name into a lowercase, punctuation-free, hyphen-separated filename slug.
 */
function slugifyEntityImageName(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘"`.,!?:;()[\]{}]+/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface HubVisualClasses {
  shape: string;
  carouselItem: string;
  carouselAvatar: string;
  gridAvatar: string;
  gridCols: string;
  arrowTop: string;
  dotOffset: string;
  useContainFallback: boolean;
}

function getHubVisualClasses(aspect: HomeHubImageAspect): HubVisualClasses {
  switch (aspect) {
    case '2:3':
      return {
        shape: 'rounded-2xl',
        carouselItem: 'w-[86px] sm:w-[122px] shrink-0',
        carouselAvatar: 'w-[78px] aspect-[2/3] sm:w-[114px]',
        gridAvatar: 'w-full aspect-[2/3]',
        gridCols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4',
        arrowTop: 'top-[84px]',
        dotOffset: 'bottom-1.5 right-1.5',
        useContainFallback: false,
      };
    case '3:4':
      return {
        shape: 'rounded-2xl',
        carouselItem: 'w-[92px] sm:w-[126px] shrink-0',
        carouselAvatar: 'w-[84px] aspect-[3/4] sm:w-[118px]',
        gridAvatar: 'w-full aspect-[3/4]',
        gridCols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4',
        arrowTop: 'top-[78px]',
        dotOffset: 'bottom-1.5 right-1.5',
        useContainFallback: false,
      };
    case '4:3':
      return {
        shape: 'rounded-2xl',
        carouselItem: 'w-[120px] sm:w-[160px] shrink-0',
        carouselAvatar: 'w-[112px] aspect-[4/3] sm:w-[152px]',
        gridAvatar: 'w-full aspect-[4/3]',
        gridCols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4',
        arrowTop: 'top-[62px]',
        dotOffset: 'bottom-1.5 right-1.5',
        useContainFallback: true,
      };
    case 'square':
      return {
        shape: 'rounded-2xl',
        carouselItem: 'w-[92px] sm:w-[124px] shrink-0',
        carouselAvatar: 'w-[84px] aspect-square sm:w-[116px]',
        gridAvatar: 'w-full aspect-square',
        gridCols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4',
        arrowTop: 'top-[62px]',
        dotOffset: 'bottom-1.5 right-1.5',
        useContainFallback: false,
      };
    case 'circle':
    default:
      return {
        shape: 'rounded-full',
        carouselItem: 'min-w-[96px] max-w-[104px] sm:min-w-[112px] sm:max-w-[120px] shrink-0',
        carouselAvatar: 'w-20 h-20 sm:w-24 sm:h-24',
        gridAvatar: 'w-20 h-20 sm:w-24 sm:h-24',
        gridCols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4',
        arrowTop: 'top-[52px]',
        dotOffset: 'bottom-1 right-1',
        useContainFallback: false,
      };
  }
}

export interface EntityHubCircleAvatarProps {
  item: Pick<HomeEntityHubItem, 'name' | 'kind' | 'imageUrl' | 'fallbackCoverUrls'>;
  aspectRatio?: HomeHubImageAspect;
  sizeClass?: string;
  className?: string;
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

/**
 * Reusable avatar/card for Characters, Authors, Illustrators, and Series.
 * Gracefully cascades:
 *   1. Explicit `imageUrl` (if passed)
 *   2. Kind-specific local asset `public/assets/images/{authors|illustrators|series|characters}/{slug}.{webp|jpeg}`
 *   3. Matching catalog book cover URLs (`fallbackCoverUrls`)
 *   4. Styled monogram initials
 */
export const EntityHubCircleAvatar: React.FC<EntityHubCircleAvatarProps> = ({
  item,
  aspectRatio,
  sizeClass,
  className = '',
  priority = false,
  fetchPriority,
}) => {
  const effectiveAspect = aspectRatio || getDefaultHubAspect(item.kind);
  const visual = getHubVisualClasses(effectiveAspect);
  const resolvedSizeClass = sizeClass || visual.carouselAvatar;

  const { candidateUrls, primaryUrls } = useMemo(() => {
    const slug = slugifyEntityImageName(item.name);
    const folder = getHubImageFolder(item.kind);
    const localKindCandidates = slug
      ? [
          resolvePublicAssetUrl(`${folder}/${slug}.webp`),
          resolvePublicAssetUrl(`${folder}/${slug}.jpeg`),
        ]
      : [];

    const explicitAndLocal = [item.imageUrl, ...localKindCandidates];
    const fallbacks = item.fallbackCoverUrls || [];

    const seen = new Set<string>();
    const valid: string[] = [];
    const primary = new Set<string>();

    for (const url of explicitAndLocal) {
      const clean = typeof url === 'string' ? url.trim() : '';
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      valid.push(clean);
      primary.add(clean);
    }

    for (const url of fallbacks) {
      const clean = typeof url === 'string' ? url.trim() : '';
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      valid.push(clean);
    }

    return { candidateUrls: valid, primaryUrls: primary };
  }, [item.imageUrl, item.name, item.kind, item.fallbackCoverUrls]);

  const candidateKey = candidateUrls.join('|');
  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [candidateKey]);

  const activeUrl = attemptIdx < candidateUrls.length ? candidateUrls[attemptIdx] : null;
  const isFallbackCoverInCard =
    visual.useContainFallback && Boolean(activeUrl) && !primaryUrls.has(activeUrl!);
  const isIllustratorArtwork = item.kind === 'illustrator' && !isFallbackCoverInCard;
  const toneClass = INITIAL_ACCENT_STYLES[resolveToneIndex(item.name)];
  const initials = computeEntityInitials(item.name);

  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 border border-edge bg-surface-subtle ${visual.shape} ${resolvedSizeClass} ${className}`}
    >
      {activeUrl ? (
        <img
          src={activeUrl}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={fetchPriority}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setAttemptIdx((prev) => prev + 1)}
          className={
            isFallbackCoverInCard
              ? 'w-full h-full object-contain object-center p-1.5 drop-shadow-xs'
              : `w-full h-full object-cover object-center${isIllustratorArtwork ? ' scale-[1.04]' : ''}`
          }
        />
      ) : (
        <span
          aria-hidden="true"
          className={`w-full h-full flex items-center justify-center font-display text-lg sm:text-xl font-semibold tracking-tight ${toneClass}`}
        >
          {initials}
        </span>
      )}
    </span>
  );
};

interface EntityHubItemCardProps {
  item: HomeEntityHubItem;
  aspectRatio?: HomeHubImageAspect;
  filterByAge: boolean;
  onSelect: (item: HomeEntityHubItem) => void;
  variant?: 'carousel' | 'grid';
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

const EntityHubCircleButton: React.FC<EntityHubItemCardProps> = ({
  item,
  aspectRatio,
  filterByAge,
  onSelect,
  variant = 'carousel',
  priority = false,
  fetchPriority,
}) => {
  const effectiveAspect = aspectRatio || getDefaultHubAspect(item.kind);
  const visual = getHubVisualClasses(effectiveAspect);
  const activeCount = filterByAge ? item.ageMatchedCount : item.totalCount;
  const countLabel =
    item.ownedCount > 0 && item.ownedCount < activeCount
      ? `${item.ownedCount} owned · ${activeCount}`
      : `${activeCount} ${activeCount === 1 ? 'book' : 'books'}`;

  return (
    <button
      type="button"
      data-entity-hub-item={`${item.kind}:${item.id}`}
      onClick={() => onSelect(item)}
      aria-label={`${item.name} (${formatHubKindSingular(item.kind)}, ${countLabel})`}
      className={`group min-h-[44px] flex flex-col items-center text-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary rounded-2xl p-1 transition-colors hover:bg-surface-subtle/60 ${
        variant === 'carousel' ? visual.carouselItem : 'w-full'
      }`}
    >
      <div className={variant === 'grid' && effectiveAspect !== 'circle' ? 'relative w-full' : 'relative'}>
        <EntityHubCircleAvatar
          item={item}
          aspectRatio={effectiveAspect}
          sizeClass={variant === 'grid' ? visual.gridAvatar : visual.carouselAvatar}
          className="shadow-xs group-hover:border-primary group-hover:scale-[1.03] transition-all"
          priority={priority}
          fetchPriority={fetchPriority}
        />
        {item.ownedCount > 0 && (
          <span
            aria-hidden="true"
            title={`${item.ownedCount} in your library`}
            className={`absolute w-3.5 h-3.5 rounded-full bg-primary ring-2 ring-surface ${visual.dotOffset}`}
          />
        )}
      </div>
      <span className="text-[11px] sm:text-xs font-semibold text-ink leading-tight line-clamp-2 group-hover:text-primary transition-colors w-full">
        {item.name}
      </span>
      <span className="text-[10px] sm:text-[11px] text-ink-muted font-mono-tabular leading-tight truncate w-full">
        {countLabel}
      </span>
    </button>
  );
};

export interface EntityHubCarouselProps {
  shelfKey: string;
  hubKind: HomeEntityHubKind;
  title: string;
  subtitle?: string;
  items: HomeEntityHubItem[];
  aspectRatio?: HomeHubImageAspect;
  filterByAge: boolean;
  maxInline?: number;
  initialScrollLeft?: number;
  onScrollPositionChange?: (scrollLeft: number) => void;
  onSelectEntity: (item: HomeEntityHubItem) => void;
  onOpenDirectory: (hubKind: HomeEntityHubKind, title: string, items: HomeEntityHubItem[]) => void;
  priority?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
}

/**
 * Horizontal discovery carousel for Characters, Authors, Illustrators, and Series.
 */
export const EntityHubCarousel: React.FC<EntityHubCarouselProps> = ({
  shelfKey,
  hubKind,
  title,
  subtitle,
  items,
  aspectRatio,
  filterByAge,
  maxInline = 12,
  initialScrollLeft = 0,
  onScrollPositionChange,
  onSelectEntity,
  onOpenDirectory,
  priority = false,
  fetchPriority,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const [scrollBounds, setScrollBounds] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });
  const { canScrollLeft, canScrollRight } = scrollBounds;

  const effectiveAspect = aspectRatio || getDefaultHubAspect(hubKind);
  const visual = getHubVisualClasses(effectiveAspect);
  const inlineItems = items.slice(0, maxInline);
  const hasMore = items.length > maxInline;

  const recalcScrollBounds = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const hasOverflow = maxScroll > 12 && (inlineItems.length > 1 || hasMore);
    const nextLeft = hasOverflow && el.scrollLeft > 8;
    const nextRight = hasOverflow && el.scrollLeft < maxScroll - 8;
    setScrollBounds((prev) =>
      prev.canScrollLeft === nextLeft && prev.canScrollRight === nextRight
        ? prev
        : { canScrollLeft: nextLeft, canScrollRight: nextRight }
    );
  }, [inlineItems.length, hasMore]);

  const handleScroll = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      recalcScrollBounds();
      if (scrollerRef.current) {
        onScrollPositionChange?.(scrollerRef.current.scrollLeft);
      }
    });
  }, [recalcScrollBounds, onScrollPositionChange]);

  useLayoutEffect(() => {
    if (restoredScrollRef.current) return;
    restoredScrollRef.current = true;
    if (initialScrollLeft > 0 && scrollerRef.current) {
      scrollerRef.current.scrollLeft = initialScrollLeft;
      window.requestAnimationFrame(() => {
        if (scrollerRef.current && Math.abs(scrollerRef.current.scrollLeft - initialScrollLeft) > 4) {
          scrollerRef.current.scrollLeft = initialScrollLeft;
        }
        recalcScrollBounds();
      });
    }
  }, [initialScrollLeft, recalcScrollBounds]);

  useEffect(() => {
    recalcScrollBounds();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => recalcScrollBounds());
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [recalcScrollBounds]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  if (!items || items.length === 0) return null;

  return (
    <section
      data-discovery-shelf={shelfKey}
      data-entity-hub-kind={hubKind}
      aria-labelledby={`shelf-heading-${shelfKey}`}
      className="pt-1.5 sm:pt-4 sm:border-t sm:border-edge-subtle/60 space-y-2"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h2
            id={`shelf-heading-${shelfKey}`}
            className="font-display text-base sm:text-lg font-semibold text-ink leading-tight truncate"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-ink-muted truncate mt-0.5">{subtitle}</p>
          )}
        </div>

        {hasMore && (
          <button
            type="button"
            data-action="open-entity-directory"
            data-hub-kind={hubKind}
            onClick={() => onOpenDirectory(hubKind, title, items)}
            className="min-h-[36px] pl-2 text-xs font-semibold text-primary hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Explore all</span>
            <Icon name="chevronRight" className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="min-w-0 relative group/carousel -mx-4 sm:-mx-6 lg:-mx-8">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByStep(-1)}
            aria-label={`Scroll ${title} left`}
            className={`hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-surface/92 hover:bg-surface border border-edge text-ink shadow-lg backdrop-blur-md absolute left-3 ${visual.arrowTop} -translate-y-1/2 z-20 opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer`}
          >
            <Icon name="chevronLeft" className="w-4 h-4" />
          </button>
        )}

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByStep(1)}
            aria-label={`Scroll ${title} right`}
            className={`hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-surface/92 hover:bg-surface border border-edge text-ink shadow-lg backdrop-blur-md absolute right-3 ${visual.arrowTop} -translate-y-1/2 z-20 opacity-0 group-hover/carousel:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer`}
          >
            <Icon name="chevronRight" className="w-4 h-4" />
          </button>
        )}

        <div
          ref={scrollerRef}
          role="region"
          aria-label={title}
          onScroll={handleScroll}
          className="px-4 sm:px-6 lg:px-8 flex items-start gap-2.5 sm:gap-3.5 overflow-x-auto scroll-smooth pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {inlineItems.map((item) => (
            <EntityHubCircleButton
              key={`${item.kind}-${item.id}`}
              item={item}
              aspectRatio={effectiveAspect}
              filterByAge={filterByAge}
              onSelect={onSelectEntity}
              variant="carousel"
              priority={priority}
              fetchPriority={fetchPriority}
            />
          ))}

          {hasMore && (
            <button
              type="button"
              data-action="open-entity-directory-tile"
              data-hub-kind={hubKind}
              onClick={() => onOpenDirectory(hubKind, title, items)}
              aria-label={`Explore all in ${title}`}
              className={`group min-h-[44px] flex flex-col items-center text-center gap-1.5 p-1 rounded-2xl hover:bg-surface-subtle/60 cursor-pointer ${visual.carouselItem}`}
            >
              <span
                className={`${visual.carouselAvatar} ${visual.shape} border border-dashed border-edge group-hover:border-primary bg-surface-subtle/80 group-hover:bg-surface-elevated flex flex-col items-center justify-center text-primary transition-colors`}
              >
                <Icon name="chevronRight" className="w-6 h-6" />
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-ink leading-tight group-hover:text-primary transition-colors">
                Explore all
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export interface EntityHubDirectoryModalProps {
  isOpen: boolean;
  hubKind: HomeEntityHubKind | null;
  aspectRatio?: HomeHubImageAspect;
  title: string;
  items: HomeEntityHubItem[];
  filterByAge: boolean;
  onSelectEntity: (item: HomeEntityHubItem) => void;
  onClose: () => void;
}

/**
 * Full searchable directory modal/bottom-sheet allowing browsing ALL matching Characters,
 * Authors, Illustrators, or Series without crowding the Home feed.
 */
export const EntityHubDirectoryModal: React.FC<EntityHubDirectoryModalProps> = ({
  isOpen,
  hubKind,
  aspectRatio,
  title,
  items,
  filterByAge,
  onSelectEntity,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [ownedOnly, setOwnedOnly] = useState(false);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setOwnedOnly(false);
  }, [isOpen, hubKind]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const hasAnyOwned = useMemo(() => items.some((i) => i.ownedCount > 0), [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (ownedOnly && item.ownedCount === 0) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.aliases || []).some((a) => a.toLowerCase().includes(q)) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });
  }, [items, ownedOnly, query]);

  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);
  if (!shouldRender) return null;

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="entity-directory-title"
      data-entity-directory-modal="true"
      onClick={onClose}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4${
        isClosing ? ' is-closing' : ''
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full sm:max-w-3xl h-[90dvh] sm:h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-edge shadow-2xl overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        <div className="px-4 sm:px-5 pt-3 pb-2 flex items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h2
              id="entity-directory-title"
              className="font-display text-lg sm:text-xl font-semibold text-ink truncate"
            >
              {title}
            </h2>
            <p className="text-xs text-ink-secondary font-mono-tabular mt-0.5">
              {filtered.length} of {items.length} matching with 2+ books
              {filterByAge ? ' in target age' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close directory"
            className="w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center lr-top-circle-btn cursor-pointer shrink-0"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pt-1 pb-3 flex flex-nowrap items-center gap-2 shrink-0">
          <ClearableInput
            id="entity-directory-search"
            value={query}
            onValueChange={setQuery}
            leadingIcon={<Icon name="search" className="w-4 h-4" />}
            placeholder={`Search ${hubKind ? `${formatHubKindSingular(hubKind).toLowerCase()}s` : 'all'}…`}
            containerClassName="flex-1 min-w-0"
            className="h-10 rounded-xl bg-surface border border-edge text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />

          {hasAnyOwned && (
            <button
              type="button"
              onClick={() => setOwnedOnly((prev) => !prev)}
              aria-pressed={ownedOnly}
              aria-label="Filter to books in my library"
              title="In my library"
              className={`h-10 w-10 rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 ${
                ownedOnly
                  ? 'bg-primary text-primary-fg border-primary shadow-xs'
                  : 'bg-surface hover:bg-surface-elevated text-ink-secondary hover:text-ink border-edge'
              }`}
            >
              <Icon name={ownedOnly ? 'homeFilled' : 'home'} className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-5 pt-2 pb-4 sm:pb-5">
          {filtered.length > 0 ? (() => {
            const modalAspect = aspectRatio || (hubKind ? getDefaultHubAspect(hubKind) : 'circle');
            const modalVisual = getHubVisualClasses(modalAspect);
            return (
              <div className={`grid ${modalVisual.gridCols}`}>
                {filtered.map((item) => (
                  <EntityHubCircleButton
                    key={`${item.kind}-${item.id}`}
                    item={item}
                    aspectRatio={modalAspect}
                    filterByAge={filterByAge}
                    onSelect={(selected) => {
                      onClose();
                      onSelectEntity(selected);
                    }}
                    variant="grid"
                  />
                ))}
              </div>
            );
          })() : (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-ink">No matching entries</p>
              <p className="text-xs text-ink-secondary">
                {ownedOnly
                  ? 'Try clearing your search or turning off the home library filter.'
                  : 'Try clearing your search.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
