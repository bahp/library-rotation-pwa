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
  aspectRatio?: CoverAspectRatio;
  cornerStyle?: CoverCornerStyle;
  priority?: boolean;
  titleClassName?: string;
  titleClamp?: 1 | 2;
  strikeThrough?: boolean;
  titleBadge?: React.ReactNode;
  alignTop?: boolean;
  subtitle?: string | null;
  hideSubtitle?: boolean;
  authorFallback?: string;
  metaParts?: readonly BookListItemMetaPart[];
  metaLine?: string | null;
  metaLineClassName?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  as?: 'button' | 'div';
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
  aspectRatio = 'portrait',
  cornerStyle,
  priority = false,
  titleClassName = 'font-display text-sm font-semibold text-ink leading-snug',
  titleClamp = 1,
  strikeThrough = false,
  titleBadge,
  alignTop = false,
  subtitle,
  hideSubtitle = false,
  authorFallback = 'Unknown Author',
  metaParts,
  metaLine,
  metaLineClassName = 'text-[11px] text-ink-muted truncate mt-0.5',
  leading,
  trailing,
  showChevron = false,
  as,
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

  const clampClass = titleClamp === 2 ? 'line-clamp-2' : 'truncate';
  const filteredMetaParts = metaParts?.filter((p) => Boolean(p.text)) || [];

  const innerContent = (
    <>
      {leading}
      <div className={`flex ${alignTop ? 'items-start' : 'items-center'} gap-3 min-w-0 flex-1`}>
        {renderedCover}
        <div className="min-w-0 flex-1">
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

          {filteredMetaParts.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted mt-0.5">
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
        aria-pressed={ariaPressed}
        aria-label={ariaLabel}
        className={`${baseClass} cursor-pointer`}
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
