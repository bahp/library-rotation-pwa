import React, { memo } from 'react';
import { BookCover, type BookCoverData } from './BookCover.js';
import { Icon } from './Icon.js';
import type { CoverAspectRatio, CoverCornerStyle } from '../../types/models.js';

export interface BookListItemMetaPart {
  text: string;
  className?: string;
}

export interface BookListItemProps {
  book: BookCoverData;
  onClick?: () => void;
  onCoverClick?: () => void;
  coverAriaLabel?: string;
  coverSize?: 'xs' | 'sm' | 'md' | 'grid';
  coverWrapperClassName?: string;
  coverFlush?: boolean;
  coverNoShadow?: boolean;
  coverOverlay?: React.ReactNode;
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  priority?: boolean;
  eyebrow?: string | null;
  eyebrowClassName?: string;
  titleClassName?: string;
  titleClamp?: 1 | 2;
  strikeThrough?: boolean;
  titleBadge?: React.ReactNode;
  alignTop?: boolean;
  subtitle?: string | null;
  hideSubtitle?: boolean;
  authorFallback?: string;
  metaLeading?: React.ReactNode;
  metaParts?: readonly BookListItemMetaPart[];
  metaLine?: string | null;
  metaLineClassName?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  as?: 'button' | 'div';
  disabled?: boolean;
  ariaPressed?: boolean;
  ariaLabel?: string;
  dataAttrs?: Record<string, string | undefined>;
  className?: string;
  children?: React.ReactNode;
}

const BookListItemBase: React.FC<BookListItemProps> = ({
  book,
  onClick,
  onCoverClick,
  coverAriaLabel,
  coverSize = 'xs',
  coverWrapperClassName,
  coverFlush = false,
  coverNoShadow = false,
  coverOverlay,
  aspectRatio = 'portrait',
  cornerStyle,
  priority = false,
  eyebrow,
  eyebrowClassName = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-primary mb-0.5',
  titleClassName = 'font-display text-sm font-semibold text-ink leading-snug',
  titleClamp = 1,
  strikeThrough = false,
  titleBadge,
  alignTop = false,
  subtitle,
  hideSubtitle = false,
  authorFallback = 'Unknown Author',
  metaLeading,
  metaParts,
  metaLine,
  metaLineClassName = 'text-[11px] text-ink-muted truncate mt-0.5',
  leading,
  trailing,
  showChevron = false,
  as,
  disabled = false,
  ariaPressed,
  ariaLabel,
  dataAttrs,
  className = '',
  children,
}) => {
  const effectiveAs: 'button' | 'div' = as ?? (onClick && !onCoverClick ? 'button' : 'div');
  const resolvedSubtitle =
    subtitle !== undefined
      ? subtitle
      : Array.isArray(book.authors) && book.authors.length > 0
        ? book.authors.join(', ')
        : authorFallback;

  const coverNode = (
    <BookCover
      book={book}
      size={coverSize}
      aspectRatio={aspectRatio}
      cornerStyle={cornerStyle}
      flush={coverFlush}
      noShadow={coverNoShadow}
      priority={priority}
    />
  );

  const wrappedCover = coverWrapperClassName ? (
    <div className={`shrink-0 overflow-hidden bg-surface-subtle ${coverWrapperClassName}`}>
      {coverNode}
    </div>
  ) : (
    coverNode
  );

  const renderedCover = onCoverClick ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onCoverClick();
      }}
      aria-label={coverAriaLabel || `Inspect ${book.title}`}
      className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
    >
      {wrappedCover}
    </button>
  ) : (
    wrappedCover
  );

  const coverWithOverlay = coverOverlay ? (
    <div className="relative shrink-0">
      {renderedCover}
      {coverOverlay}
    </div>
  ) : (
    renderedCover
  );

  const clampClass = titleClamp === 2 ? 'line-clamp-2' : 'truncate';
  const filteredMetaParts = metaParts?.filter((p) => Boolean(p.text)) || [];

  const innerContent = (
    <>
      {leading}
      <div className={`flex ${alignTop ? 'items-start' : 'items-center'} gap-3 min-w-0 flex-1`}>
        {coverWithOverlay}
        <div className="min-w-0 flex-1">
          {eyebrow && <p className={eyebrowClassName}>{eyebrow}</p>}
          <div className={`flex ${alignTop ? 'items-start' : 'items-center'} gap-1.5 min-w-0`}>
            <h3
              className={`${titleClassName} ${clampClass} min-w-0 ${
                strikeThrough ? 'line-through opacity-60' : ''
              }`}
            >
              {book.title}
            </h3>
            {titleBadge}
          </div>

          {!hideSubtitle && resolvedSubtitle && (
            <p className="text-xs text-ink-secondary truncate mt-0.5">{resolvedSubtitle}</p>
          )}

          {(metaLeading || filteredMetaParts.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mt-0.5">
              {metaLeading}
              {filteredMetaParts.map((part, idx) => (
                <React.Fragment key={`${part.text}-${idx}`}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span className={part.className}>{part.text}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          {metaLine && <p className={metaLineClassName}>{metaLine}</p>}

          {children}
        </div>
      </div>

      {trailing !== undefined ? (
        trailing
      ) : showChevron ? (
        <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
      ) : null}
    </>
  );

  const baseClass = `w-full flex items-center justify-between gap-3 text-left transition-colors ${className}`;

  if (effectiveAs === 'button') {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={ariaPressed}
        aria-label={ariaLabel}
        className={`${baseClass} cursor-pointer disabled:opacity-70`}
        {...dataAttrs}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <div
      onClick={onClick}
      aria-label={ariaLabel}
      className={`${baseClass} ${onClick ? 'cursor-pointer' : ''}`}
      {...dataAttrs}
    >
      {innerContent}
    </div>
  );
};

export const BookListItem = memo(BookListItemBase);

export interface ListSelectionTickProps {
  selected: boolean;
  className?: string;
}

/**
 * Clean right-side selection indicator for integrated lists:
 * calm hollow circle when unselected (avoids looking disabled),
 * soft tinted circle with a crisp tick when selected.
 */
export const ListSelectionTick: React.FC<ListSelectionTickProps> = ({
  selected,
  className = '',
}) => (
  <span
    aria-hidden="true"
    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-all duration-150 ${
      selected
        ? 'bg-primary/14 border-primary/35 text-primary scale-100'
        : 'bg-transparent border-edge group-hover:border-primary/50 text-transparent scale-95'
    } ${className}`}
  >
    <Icon
      name="check"
      className={`w-3.5 h-3.5 transition-opacity duration-150 ${
        selected ? 'opacity-100' : 'opacity-0'
      }`}
      strokeWidth={2.5}
    />
  </span>
);

export interface BookAgePillProps {
  label: string;
  className?: string;
}

/**
 * Compact numeric age-range pill shared across book lists (e.g. `3–6`).
 */
export const BookAgePill: React.FC<BookAgePillProps> = ({ label, className = '' }) => (
  <span
    className={`inline-flex items-center px-1.5 py-[1px] rounded-full text-[9.5px] font-semibold leading-tight font-mono-tabular bg-surface-subtle text-ink-secondary border border-edge-subtle shrink-0 ${className}`}
  >
    {label}
  </span>
);

