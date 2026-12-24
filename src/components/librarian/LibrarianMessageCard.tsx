import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import {
  formatBookBinding,
  normalizeBookTags,
} from '../../types/models.js';
import type {
  Book,
  ChildProfile,
  CoverAspectRatio,
  LibrarianBookPick,
  LibrarianMessage,
  LibrarianProgressStep,
} from '../../types/models.js';

const formatStepLabel = (label: string) => label.replace(/(?:\.\.\.|…)+$/, '').trim();

export interface LibrarianStepsAccordionProps {
  steps: ReadonlyArray<Pick<LibrarianProgressStep, 'phase' | 'label' | 'detail'>>;
  isLoading?: boolean;
  upcomingSteps?: ReadonlyArray<{ phase: string; label: string; detail?: string }>;
}

/**
 * Unified collapsible steps row used for both live thinking progress and completed replies.
 * Shows the active spinning step in the header while running, then flips to a tick and
 * "Completed N steps" once finished. Expanding reveals completed, active, and upcoming steps.
 */
export const LibrarianStepsAccordion: React.FC<LibrarianStepsAccordionProps> = ({
  steps,
  isLoading = false,
  upcomingSteps = [],
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!isLoading && steps.length === 0) return null;

  const currentStep = isLoading ? steps[steps.length - 1] : null;
  const completedSteps = isLoading ? steps.slice(0, Math.max(0, steps.length - 1)) : steps;
  const visibleUpcoming = isLoading
    ? upcomingSteps.filter((u) => !steps.some((s) => s.phase === u.phase))
    : [];

  const headerLabel = isLoading
    ? currentStep?.label || 'Thinking…'
    : `Completed ${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`;

  return (
    <div className="rounded-xl bg-surface/80 border border-edge-subtle overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="w-full min-h-[36px] px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-surface-subtle/70 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          {isLoading ? (
            <span
              aria-hidden="true"
              className="w-4 h-4 rounded-full border-2 border-primary/25 border-t-primary animate-spin shrink-0"
            />
          ) : (
            <span className="w-4 h-4 rounded-full bg-success/12 text-success flex items-center justify-center shrink-0">
              <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.6} />
            </span>
          )}
          <span
            className={`text-xs truncate ${
              isLoading ? 'font-medium text-ink' : 'font-medium text-ink-secondary'
            }`}
          >
            {headerLabel}
          </span>
        </span>
        <span className="flex items-center gap-1 text-[11px] font-medium text-ink-muted shrink-0">
          <span>{isExpanded ? 'Hide' : 'Steps'}</span>
          <Icon
            name="chevronDown"
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {isExpanded && (
        <ul className="px-3 pb-2.5 pt-2 border-t border-edge-subtle/80 space-y-1.5 bg-surface/50">
          {completedSteps.map((step, idx) => (
            <li
              key={`done-${step.phase}-${idx}`}
              className="flex items-start gap-2 text-xs leading-snug"
            >
              <span className="w-4 h-4 mt-0.5 rounded-full bg-success/12 text-success flex items-center justify-center shrink-0">
                <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.6} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ink-secondary">{formatStepLabel(step.label)}</p>
                {step.detail && <p className="text-[11px] text-ink-muted">{step.detail}</p>}
              </div>
            </li>
          ))}

          {currentStep && (
            <li className="flex items-start gap-2 text-xs leading-snug">
              <span
                aria-hidden="true"
                className="w-4 h-4 mt-0.5 rounded-full border-2 border-primary/25 border-t-primary animate-spin shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{currentStep.label}</p>
                {currentStep.detail && (
                  <p className="text-[11px] text-ink-muted">{currentStep.detail}</p>
                )}
              </div>
            </li>
          )}

          {visibleUpcoming.map((step, idx) => (
            <li
              key={`next-${step.phase}-${idx}`}
              className="flex items-start gap-2 text-xs leading-snug"
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 mt-0.5 rounded-full border border-edge bg-surface-subtle shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-ink-muted">{step.label}</p>
                {step.detail && <p className="text-[11px] text-ink-muted/80">{step.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

interface LibrarianBookCarouselProps {
  itemCount: number;
  ariaLabel: string;
  bleedMode?: 'page' | 'card' | 'card-sm';
  children: React.ReactNode;
}

const LibrarianBookCarousel: React.FC<LibrarianBookCarouselProps> = ({
  itemCount,
  ariaLabel,
  bleedMode = 'page',
  children,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const [pagination, setPagination] = useState({ dotCount: 1, activeDot: 0 });
  const { dotCount, activeDot } = pagination;

  const recalc = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const hasOverflow = maxScroll > 12 && itemCount > 1;
    let nextDotCount = 1;
    let nextActiveDot = 0;
    if (hasOverflow) {
      nextDotCount = Math.min(
        7,
        Math.max(2, Math.round(el.scrollWidth / Math.max(1, el.clientWidth * 0.78)))
      );
      const ratio = Math.min(1, Math.max(0, el.scrollLeft / maxScroll));
      nextActiveDot = Math.min(nextDotCount - 1, Math.round(ratio * (nextDotCount - 1)));
    }
    setPagination((prev) =>
      prev.dotCount === nextDotCount && prev.activeDot === nextActiveDot
        ? prev
        : { dotCount: nextDotCount, activeDot: nextActiveDot }
    );
  }, [itemCount]);

  const scheduleRecalc = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      recalc();
    });
  }, [recalc]);

  useEffect(() => {
    recalc();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => scheduleRecalc());
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [recalc, scheduleRecalc]);

  const handleDotClick = (index: number) => {
    const el = scrollerRef.current;
    if (!el || dotCount <= 1) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const targetLeft = (index / (dotCount - 1)) * maxScroll;
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  const bleedWrapperClass =
    bleedMode === 'page'
      ? '-mx-4 sm:mx-0'
      : bleedMode === 'card'
        ? '-mx-4 sm:-mx-5'
        : '-mx-4';

  const bleedScrollerClass =
    bleedMode === 'page'
      ? 'px-4 sm:px-0 scroll-px-4 sm:scroll-px-0'
      : bleedMode === 'card'
        ? 'px-4 sm:px-5 scroll-px-4 sm:scroll-px-5'
        : 'px-4 scroll-px-4';

  return (
    <div className={`min-w-0 space-y-1 ${bleedWrapperClass}`}>
      <div
        ref={scrollerRef}
        role="region"
        aria-label={ariaLabel}
        onScroll={scheduleRecalc}
        className={`flex gap-2 sm:gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory scroll-smooth no-scrollbar ${bleedScrollerClass}`}
      >
        {children}
      </div>

      {dotCount > 1 && (
        <div
          aria-label={`${ariaLabel} pages`}
          className="flex items-center justify-center gap-1.5 pt-1"
        >
          {Array.from({ length: dotCount }).map((_, idx) => {
            const isActive = idx === activeDot;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleDotClick(idx)}
                aria-label={`Scroll to page ${idx + 1} of ${dotCount}`}
                aria-current={isActive ? 'true' : undefined}
                className="min-h-[20px] px-0.5 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block w-1.5 h-1.5 rounded-full transition-colors duration-200 ${
                    isActive
                      ? 'bg-primary dark:bg-accent'
                      : 'bg-edge hover:bg-ink-muted'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface LibrarianMessageCardProps {
  message: LibrarianMessage;
  booksById: Map<string, Book>;
  activeProfile: ChildProfile | null;
  coverAspectRatio: CoverAspectRatio;
  onInspectBook: (bookId: string) => void;
  onInspectCandidate: (pick: LibrarianBookPick) => void;
  onAddExternalToWishlist: (pick: LibrarianBookPick) => void;
  onFeedback: (pick: LibrarianBookPick, vote: 'like' | 'dislike', messageId: string) => void;
  onApplyRotationProposal: (
    messageId: string,
    proposal: NonNullable<LibrarianMessage['rotationProposal']>,
    activateNow: boolean
  ) => void;
  onNavigateRoute: (route: 'rotations' | 'library' | 'scan') => void;
  onSelectDisambiguationOption: (option: {
    id: string;
    label: string;
    bookId?: string;
    kind: 'book' | 'author' | 'genre';
    targetAction: string;
  }) => void;
  onSendFollowUp: (prompt: string, intentOverride?: string) => void;
  onChatAboutBook?: (pick: LibrarianBookPick) => void;
  isTypingNew?: boolean;
  onTypingComplete?: (messageId: string) => void;
}

function toPseudoBook(pick: LibrarianBookPick, existing?: Book): Book {
  if (existing) return existing;
  return {
    id: pick.bookId || pick.key,
    isbn13: '',
    title: pick.title,
    authors: pick.authors || ['Unknown Author'],
    coverUrl: pick.coverUrl,
    spineColor: pick.spineColor || 'teal',
    format: (pick.format as Book['format']) || 'hardcover',
    ageMin: pick.ageMin,
    ageMax: pick.ageMax,
    readingStage: (pick.readingStage as Book['readingStage']) || 'picture-book',
    tags: normalizeBookTags(pick.tags || []),
    subjects: [],
    collectionStatus: pick.matchSource === 'wishlist' ? 'wishlist' : 'owned',
    condition: 'good',
    loved: false,
    owners: ['shared'],
    addedAt: '',
    sources: [],
  };
}

const ABBREV_END_RE = /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof|vs|etc|e\.g|i\.e|p|pp|No)\.$/i;

function splitLongParagraph(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length < 340) return [trimmed];
  const rawParts = trimmed.split(/(?<=[.!?])\s+(?=[A-Z“"'])/);
  if (rawParts.length < 4) return [trimmed];

  const sentences: string[] = [];
  for (const part of rawParts) {
    const clean = part.trim();
    if (!clean) continue;
    const prev = sentences[sentences.length - 1];
    if (prev && (ABBREV_END_RE.test(prev) || /\b[A-Z]\.$/.test(prev))) {
      sentences[sentences.length - 1] = `${prev} ${clean}`;
    } else {
      sentences.push(clean);
    }
  }
  if (sentences.length < 4) return [trimmed];

  const chunks: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) {
    chunks.push(sentences.slice(i, i + 2).join(' ').trim());
  }
  return chunks.filter(Boolean);
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /\*\*([^*]+?)\*\*|\*([^*\n]+?)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${idx++}`}>
          {text.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }
    if (match[1] !== undefined) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-ink">
          {match[1]}
        </strong>
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {match[2]}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-t-${idx++}`}>{text.slice(lastIndex)}</React.Fragment>
    );
  }
  return nodes;
}

type ReplyBlock =
  | { type: 'heading'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'p'; text: string };

function normalizeReplyLineBreaks(rawText: string): string {
  let text = rawText.replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
  // Put inline bold headings (e.g. "...sentence. **Why it fits Leonardo:**") onto a new line
  text = text.replace(/([.!?:"”])\s+(\*\*[^*\n]{2,64}\*\*\s*:?)/g, (match, punct, heading, offset, full) => {
    // Only promote to a new block if it is standalone/followed by a colon, newline, end-of-string, or bullet
    const after = full.slice(offset + match.length);
    if (/:\s*\*?\*?$|^$/.test(heading.trim()) || /^\s*(?:$|\n|[-*•]\s|\d+\.\s)/.test(after)) {
      return `${punct}\n\n${heading}`;
    }
    return match;
  });
  // Put inline bullets onto separate lines when a model omits newlines inside JSON
  text = text.replace(/([.!?:”"])\s+([-*•])\s+(?=\*\*|[A-Z])/g, '$1\n$2 ');
  text = text.replace(/([.!?:”"])\s+•\s+/g, '$1\n• ');
  text = text.replace(/(\*\*[^*\n]{2,64}\*\*\s*:?)\s+([-*•])\s+/g, '$1\n$2 ');
  text = text.replace(/\s+(#{1,4}\s+[^\n]+)/g, '\n\n$1');
  return text;
}

function parseReplyBlocks(rawText: string, stripTrailingMarkers: boolean): ReplyBlock[] {
  const normalized = normalizeReplyLineBreaks(rawText);
  const cleaned = stripTrailingMarkers
    ? normalized.replace(/\*\*([^*\n]*)$/, '$1').replace(/\*([^*\n]*)$/, '$1')
    : normalized;
  const lines = cleaned.split('\n');
  const blocks: ReplyBlock[] = [];
  let paragraphLines: string[] = [];
  let ulItems: string[] = [];
  let olItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join(' ').trim();
    paragraphLines = [];
    if (!joined) return;
    for (const chunk of splitLongParagraph(joined)) {
      blocks.push({ type: 'p', text: chunk });
    }
  };

  const flushLists = () => {
    if (ulItems.length > 0) {
      blocks.push({ type: 'ul', items: ulItems });
      ulItems = [];
    }
    if (olItems.length > 0) {
      blocks.push({ type: 'ol', items: olItems });
      olItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushLists();
      continue;
    }

    const mdHeadingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (mdHeadingMatch) {
      flushParagraph();
      flushLists();
      blocks.push({ type: 'heading', text: mdHeadingMatch[1].replace(/\*\*/g, '').replace(/:$/, '').trim() });
      continue;
    }

    const standaloneBoldMatch = line.match(/^\*\*([^*]+)\*\*\s*:?$/);
    if (standaloneBoldMatch && standaloneBoldMatch[1].trim().length <= 64) {
      flushParagraph();
      flushLists();
      blocks.push({ type: 'heading', text: standaloneBoldMatch[1].replace(/:$/, '').trim() });
      continue;
    }

    const ulMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (olItems.length > 0) {
        blocks.push({ type: 'ol', items: olItems });
        olItems = [];
      }
      ulItems.push(ulMatch[1].trim());
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (ulItems.length > 0) {
        blocks.push({ type: 'ul', items: ulItems });
        ulItems = [];
      }
      olItems.push(olMatch[1].trim());
      continue;
    }

    // If a continuation line belongs inside a bullet item right above? Keep simple: start paragraph.
    flushLists();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushLists();
  return blocks;
}

function renderFormattedReply(text: string, isActivelyTyping: boolean): React.ReactNode {
  const blocks = parseReplyBlocks(text, isActivelyTyping);
  if (blocks.length === 0) return null;

  const caret = isActivelyTyping ? (
    <span
      aria-hidden="true"
      className="inline-block w-[2px] h-[1em] ml-0.5 -mb-0.5 bg-primary/80 animate-pulse align-baseline"
    />
  ) : null;

  return (
    <div className="text-[15px] sm:text-sm text-ink leading-relaxed">
      {blocks.map((block, bIdx) => {
        const isLastBlock = bIdx === blocks.length - 1;
        const prevType = bIdx > 0 ? blocks[bIdx - 1].type : null;
        const spacingClass =
          bIdx === 0
            ? ''
            : block.type === 'heading'
              ? 'mt-3.5'
              : prevType === 'heading'
                ? 'mt-1.5'
                : 'mt-2.5';

        if (block.type === 'heading') {
          return (
            <h4
              key={`blk-${bIdx}`}
              className={`text-[13px] font-semibold text-ink tracking-tight ${spacingClass}`}
            >
              {block.text}
              {isLastBlock && caret}
            </h4>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={`blk-${bIdx}`} className={`space-y-1.5 pl-0.5 ${spacingClass}`}>
              {block.items.map((item, iIdx) => {
                const isLastItem = isLastBlock && iIdx === block.items.length - 1;
                return (
                  <li key={`ul-${bIdx}-${iIdx}`} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-primary/65 shrink-0 mt-[0.58em]"
                    />
                    <span className="min-w-0 flex-1">
                      {renderInlineMarkdown(item, `ul-${bIdx}-${iIdx}`)}
                      {isLastItem && caret}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={`blk-${bIdx}`} className={`space-y-1.5 pl-0.5 ${spacingClass}`}>
              {block.items.map((item, iIdx) => {
                const isLastItem = isLastBlock && iIdx === block.items.length - 1;
                return (
                  <li key={`ol-${bIdx}-${iIdx}`} className="flex items-start gap-2">
                    <span className="text-xs font-mono-tabular font-semibold text-primary shrink-0 mt-[0.18em] min-w-[1.1rem]">
                      {iIdx + 1}.
                    </span>
                    <span className="min-w-0 flex-1">
                      {renderInlineMarkdown(item, `ol-${bIdx}-${iIdx}`)}
                      {isLastItem && caret}
                    </span>
                  </li>
                );
              })}
            </ol>
          );
        }
        return (
          <p key={`blk-${bIdx}`} className={spacingClass}>
            {renderInlineMarkdown(block.text, `p-${bIdx}`)}
            {isLastBlock && caret}
          </p>
        );
      })}
    </div>
  );
}

export const LibrarianMessageCard: React.FC<LibrarianMessageCardProps> = ({
  message,
  booksById,
  activeProfile,
  coverAspectRatio,
  isTypingNew = false,
  onTypingComplete,
  onInspectBook,
  onInspectCandidate,
  onAddExternalToWishlist,
  onFeedback,
  onApplyRotationProposal,
  onNavigateRoute,
  onSelectDisambiguationOption,
  onSendFollowUp,
  onChatAboutBook,
}) => {
  const fullText = message.text || '';
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const shouldAnimateTyping =
    message.role === 'bunko' && isTypingNew && !prefersReducedMotion && fullText.length > 0;
  const [visibleChars, setVisibleChars] = useState<number>(() =>
    shouldAnimateTyping ? 0 : fullText.length
  );
  const onTypingCompleteRef = useRef(onTypingComplete);
  onTypingCompleteRef.current = onTypingComplete;

  const hasAnimatedRef = useRef(false);
  if (shouldAnimateTyping) {
    hasAnimatedRef.current = true;
  }

  useEffect(() => {
    if (!shouldAnimateTyping) {
      setVisibleChars(fullText.length);
      return;
    }
    setVisibleChars(0);
    // Keep typing crisp and brief (~0.2s - 0.36s total) regardless of reply length
    const stepSize = Math.max(6, Math.ceil(fullText.length / 18));
    const intervalId = window.setInterval(() => {
      setVisibleChars((prev) => {
        const next = Math.min(fullText.length, prev + stepSize);
        if (next >= fullText.length) {
          window.clearInterval(intervalId);
        }
        return next;
      });
    }, 18);
    return () => window.clearInterval(intervalId);
  }, [shouldAnimateTyping, fullText, message.id]);

  const isActivelyTyping = shouldAnimateTyping && visibleChars < fullText.length;

  useEffect(() => {
    if (shouldAnimateTyping && visibleChars >= fullText.length) {
      onTypingCompleteRef.current?.(message.id);
    }
  }, [shouldAnimateTyping, visibleChars, fullText.length, message.id]);

  const displayedText = isActivelyTyping ? fullText.slice(0, visibleChars) : fullText;
  const [expandedWhyKeys, setExpandedWhyKeys] = useState<Record<string, boolean>>({});
  const [addedWishlistKeys, setAddedWishlistKeys] = useState<Record<string, boolean>>({});
  const [expandedCards, setExpandedCards] = useState(false);

  const toggleWhy = (key: string) => {
    setExpandedWhyKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (message.role === 'user') {
    const initial = activeProfile?.name ? activeProfile.name.charAt(0).toUpperCase() : 'Y';
    return (
      <div className="flex items-end justify-end gap-2.5 pl-6 sm:pl-10">
        <div className="max-w-[88%] sm:max-w-[75%] rounded-2xl rounded-br-sm bg-primary/12 border border-primary/25 px-4 py-2.5 text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
          {message.text}
        </div>
        <div
          aria-hidden="true"
          className="hidden sm:flex w-7 h-7 rounded-full bg-surface-elevated border border-edge text-ink-secondary text-[11px] font-semibold items-center justify-center shrink-0"
        >
          {initial}
        </div>
      </div>
    );
  }

  const renderPickCard = (pick: LibrarianBookPick, compact = false) => {
    const existingBook = pick.bookId ? booksById.get(pick.bookId) : undefined;
    const pseudo = toPseudoBook(pick, existingBook);
    const isWhyOpen = Boolean(expandedWhyKeys[pick.key]);
    const isExternal = pick.matchSource === 'external';
    const isWishlistSaved = Boolean(addedWishlistKeys[pick.key]);

    const statusLabel =
      pick.matchSource === 'wishlist'
        ? 'Wishlist'
        : pick.matchSource === 'library'
          ? 'Loan'
          : pick.matchSource === 'interested'
            ? 'Discovery'
            : pick.matchSource === 'external'
              ? 'Catalog Idea'
              : 'In Library';

    const handleOpen = () => {
      if (existingBook) {
        onInspectBook(existingBook.id);
      } else {
        onInspectCandidate(pick);
      }
    };

    return (
      <article
        key={pick.key}
        className={`${
          compact ? 'w-[112px] sm:w-[126px]' : 'w-[122px] sm:w-[138px]'
        } shrink-0 snap-start rounded-xl bg-surface border border-edge hover:border-primary/35 overflow-hidden flex flex-col justify-between shadow-2xs transition-colors`}
      >
        <div className="flex flex-col flex-1">
          <button
            type="button"
            onClick={handleOpen}
            aria-label={`Open details for ${pick.title}`}
            className="w-full text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
          >
            <div className="w-full overflow-hidden border-b border-edge-subtle bg-surface-subtle">
              <BookCover
                book={pseudo}
                size="grid"
                flush
                aspectRatio={coverAspectRatio}
                className="transition-transform duration-200 group-hover:scale-[1.02]"
              />
            </div>
            <div className="px-2 pt-1.5 space-y-0.5">
              <h4 className="font-display text-[12px] font-semibold text-ink leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                {pick.title}
              </h4>
              <p className="text-[10px] text-ink-secondary truncate">
                {pick.authors.join(', ')}
              </p>
              {(isExternal || pick.matchSource === 'wishlist' || pick.matchSource === 'library') && (
                <p className="text-[10px] text-ink-muted truncate">
                  {[statusLabel, formatBookBinding(pseudo.format)].filter(Boolean).join(' · ')}
                </p>
              )}
              {pick.restingLabel && (
                <p className="text-[10px] font-medium text-primary/90 truncate">
                  {pick.restingLabel}
                </p>
              )}
            </div>
          </button>

          {/* Ask Bunko Why */}
          <div className="px-2 pt-1 pb-1.5 space-y-1 mt-auto">
            <button
              type="button"
              onClick={() => toggleWhy(pick.key)}
              aria-expanded={isWhyOpen}
              className="text-[10px] font-medium text-primary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <Icon name="info" className="w-2.5 h-2.5 shrink-0" />
              <span>{isWhyOpen ? 'Hide why' : 'Why?'}</span>
            </button>
            {isWhyOpen && (
              <p className="text-[10px] text-ink-secondary leading-snug rounded-md bg-surface-subtle/80 border border-edge-subtle px-1.5 py-1">
                {pick.whyText}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Card Actions */}
        <div
          className={`px-1 py-1 border-t border-edge-subtle flex items-center gap-0.5 ${
            isExternal ? 'justify-between' : 'justify-around'
          }`}
        >
          {isExternal && (
            <button
              type="button"
              disabled={isWishlistSaved}
              onClick={() => {
                setAddedWishlistKeys((prev) => ({ ...prev, [pick.key]: true }));
                onAddExternalToWishlist(pick);
              }}
              aria-label={isWishlistSaved ? 'Added to wishlist' : `Add ${pick.title} to wishlist`}
              className={`min-h-[28px] px-1.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-0.5 transition-colors cursor-pointer ${
                isWishlistSaved
                  ? 'bg-success/12 text-success border border-success/25'
                  : 'bg-primary/10 hover:bg-primary/18 text-primary border border-primary/25'
              }`}
            >
              <Icon name={isWishlistSaved ? 'check' : 'plus'} className="w-2.5 h-2.5" />
              <span>{isWishlistSaved ? 'Saved' : 'Save'}</span>
            </button>
          )}

          {onChatAboutBook && (
            <button
              type="button"
              title="Chat about this book"
              aria-label={`Chat about ${pick.title}`}
              onClick={() => onChatAboutBook(pick)}
              className={`${
                isExternal ? 'min-w-[26px]' : 'flex-1'
              } min-h-[28px] rounded-md flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer`}
            >
              <Icon name="messageCircle" className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            title={`Like ${pick.title}`}
            aria-label={`Like ${pick.title}`}
            aria-pressed={pick.feedback === 'liked'}
            onClick={() => onFeedback(pick, 'like', message.id)}
            className={`${
              isExternal ? 'min-w-[26px]' : 'flex-1'
            } min-h-[28px] rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              pick.feedback === 'liked'
                ? 'bg-primary/15 text-primary'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <Icon name="thumbsUp" className="w-3 h-3" />
          </button>
          <button
            type="button"
            title={`Skip ${pick.title}`}
            aria-label={`Skip ${pick.title}`}
            aria-pressed={pick.feedback === 'disliked'}
            onClick={() => onFeedback(pick, 'dislike', message.id)}
            className={`${
              isExternal ? 'min-w-[26px]' : 'flex-1'
            } min-h-[28px] rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              pick.feedback === 'disliked'
                ? 'bg-danger/15 text-danger'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <Icon name="thumbsDown" className="w-3 h-3" />
          </button>
        </div>
      </article>
    );
  };

  const progressSteps = Array.isArray(message.progressTrace) ? message.progressTrace : [];

  return (
    <div className="flex items-start gap-2.5 sm:gap-3">
      <div className="hidden sm:block shrink-0 mt-0.5">
        <BunkoIllustration variant="avatar" className="w-8 h-8 sm:w-9 sm:h-9" />
      </div>

      <div className="flex-1 min-w-0 space-y-2.5">
        {/* Completed Steps Trace (same component as live thinking state; click to expand) */}
        {progressSteps.length > 0 && <LibrarianStepsAccordion steps={progressSteps} />}

        {/* Main Spoken Reply (clean unboxed AI Overview style formatting) */}
        <div className="px-0.5 py-0.5 space-y-2.5">
          {renderFormattedReply(displayedText, isActivelyTyping)}

          {!isActivelyTyping && message.offlineNotice && (
            <p className="text-xs text-ink-secondary rounded-lg bg-surface-subtle border border-edge-subtle px-3 py-2 flex items-start gap-2">
              <Icon name="info" className="w-3.5 h-3.5 shrink-0 text-accent mt-0.5" />
              <span>{message.offlineNotice}</span>
            </p>
          )}
        </div>

        {/* Structured cards, carousels, and pills appear strictly after typing finishes */}
        {!isActivelyTyping && (
          <div className={`space-y-2.5 ${hasAnimatedRef.current ? 'animate-page-fade' : ''}`}>
        {/* Rotation Confirmation Card ("A new rotation for you") */}
        {message.rotationProposal && (
          <section
            aria-label="Proposed book rotation"
            className="rounded-2xl bg-surface border border-edge p-4 sm:p-5 shadow-xs space-y-4 overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">
                  A new rotation for you
                </p>
                <h3 className="font-display text-xl font-semibold text-ink leading-snug">
                  {message.rotationProposal.title}
                </h3>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {message.rotationProposal.description}
                </p>
              </div>
              <BunkoIllustration
                variant="vase-branches"
                className="w-24 sm:w-28 h-auto shrink-0 -mt-1 -mr-1"
              />
            </div>

            {message.bookCards && message.bookCards.length > 0 && (
              <LibrarianBookCarousel
                itemCount={message.bookCards.length}
                ariaLabel={message.rotationProposal.title}
                bleedMode="card"
              >
                {message.bookCards.map((pick) => renderPickCard(pick, true))}
              </LibrarianBookCarousel>
            )}

            {message.rotationProposal.appliedRotationId ? (
              <div className="rounded-xl bg-success/10 border border-success/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-success">
                  <Icon name="checkCircle" className="w-4 h-4 shrink-0" />
                  <span>Added to your rotations</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateRoute('rotations')}
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Rotations</span>
                  <Icon name="chevronRight" className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onApplyRotationProposal(message.id, message.rotationProposal!, false)
                  }
                  className="flex-1 min-w-[150px] min-h-[44px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Icon name="check" className="w-4 h-4 shrink-0" />
                  <span>Add this rotation</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyRotationProposal(message.id, message.rotationProposal!, true)
                  }
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs sm:text-sm font-semibold text-ink inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Icon name="play" className="w-4 h-4 shrink-0 text-primary" />
                  <span>Activate now</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Standard Book Carousel (when not already embedded in rotationProposal) */}
        {!message.rotationProposal && message.bookCards && message.bookCards.length > 0 && (() => {
          const totalCards = message.bookCards.length;
          const initialLimit =
            typeof message.initialVisibleCount === 'number' && message.initialVisibleCount > 0
              ? message.initialVisibleCount
              : totalCards;
          const hasMoreCards = totalCards > initialLimit;
          const visibleCards =
            expandedCards || !hasMoreCards
              ? message.bookCards
              : message.bookCards.slice(0, initialLimit);
          const remainingCount = totalCards - visibleCards.length;
          const displayTotal =
            typeof message.totalMatchingCount === 'number' && message.totalMatchingCount >= totalCards
              ? message.totalMatchingCount
              : totalCards;

          return (
            <div className="space-y-1.5">
              {(hasMoreCards || displayTotal > totalCards) && (
                <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-ink-secondary">
                  <span className="font-mono-tabular">
                    Showing {visibleCards.length} of {displayTotal}
                    {displayTotal > totalCards ? ` (${totalCards} loaded)` : ''}
                  </span>
                  {hasMoreCards && (
                    <button
                      type="button"
                      onClick={() => setExpandedCards((prev) => !prev)}
                      className="font-semibold text-primary hover:underline cursor-pointer"
                    >
                      {expandedCards ? 'Show fewer' : `See +${remainingCount} more`}
                    </button>
                  )}
                </div>
              )}

              <LibrarianBookCarousel
                itemCount={visibleCards.length + (hasMoreCards && !expandedCards ? 1 : 0)}
                ariaLabel="Recommended books"
              >
                {visibleCards.map((pick) => renderPickCard(pick))}

                {hasMoreCards && !expandedCards && (
                  <button
                    type="button"
                    data-action="expand-librarian-picks"
                    onClick={() => setExpandedCards(true)}
                    className="w-[112px] sm:w-[126px] shrink-0 snap-start rounded-xl bg-surface-subtle/75 hover:bg-surface-elevated border border-dashed border-edge hover:border-primary/45 p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer group"
                  >
                    <span className="w-8 h-8 rounded-full bg-surface border border-edge group-hover:border-primary/40 text-primary flex items-center justify-center shadow-2xs">
                      <Icon name="plus" className="w-3.5 h-3.5" />
                    </span>
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold text-ink group-hover:text-primary">
                        +{remainingCount} more
                      </p>
                      <p className="text-[10px] text-ink-muted leading-tight">
                        of {displayTotal}
                      </p>
                    </div>
                  </button>
                )}
              </LibrarianBookCarousel>
            </div>
          );
        })()}

        {/* Wishlist Proposal Carousel */}
        {message.wishlistProposal && message.wishlistProposal.books.length > 0 && (
          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              {message.wishlistProposal.title}
            </p>
            <LibrarianBookCarousel
              itemCount={message.wishlistProposal.books.length}
              ariaLabel={message.wishlistProposal.title}
            >
              {message.wishlistProposal.books.map((pick) => renderPickCard(pick, true))}
            </LibrarianBookCarousel>
          </section>
        )}

        {/* Unexpected Pairing Card */}
        {message.unexpectedPairing && (
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs overflow-hidden">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">
                {message.unexpectedPairing.sharedThread}
              </p>
              <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                {message.unexpectedPairing.explanation}
              </p>
            </div>
            <LibrarianBookCarousel
              itemCount={message.unexpectedPairing.books.length}
              ariaLabel={message.unexpectedPairing.sharedThread}
              bleedMode="card-sm"
            >
              {message.unexpectedPairing.books.map((pick) => renderPickCard(pick, true))}
            </LibrarianBookCarousel>
          </section>
        )}

        {/* Reading Path Ordered Sequence */}
        {message.readingPath && (
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-ink">
                {message.readingPath.title}
              </h3>
              <span className="text-[11px] font-mono-tabular text-ink-muted">
                {message.readingPath.steps.length} steps
              </span>
            </div>
            <div className="divide-y divide-edge-subtle">
              {message.readingPath.steps.map((step) => {
                const existing = step.book.bookId ? booksById.get(step.book.bookId) : undefined;
                const pseudo = toPseudoBook(step.book, existing);
                return (
                  <div
                    key={step.stepNumber}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-2 hover:bg-surface-subtle/40 rounded-lg px-1 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        existing ? onInspectBook(existing.id) : onInspectCandidate(step.book)
                      }
                      className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                    >
                      <span className="text-xs font-mono-tabular font-semibold text-primary w-6 shrink-0">
                        0{step.stepNumber}
                      </span>
                      <BookCover
                        book={pseudo}
                        size="xs"
                        aspectRatio={coverAspectRatio}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                          {step.label}
                        </p>
                        <p className="font-display text-sm font-semibold text-ink truncate">
                          {step.book.title}
                        </p>
                        <p className="text-xs text-ink-secondary line-clamp-1">{step.why}</p>
                      </div>
                    </button>
                    {onChatAboutBook && (
                      <button
                        type="button"
                        title="Chat about this book"
                        aria-label={`Chat about ${step.book.title}`}
                        onClick={() => onChatAboutBook(step.book)}
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
                      >
                        <Icon name="messageCircle" className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Open details for ${step.book.title}`}
                      onClick={() =>
                        existing ? onInspectBook(existing.id) : onInspectCandidate(step.book)
                      }
                      className="min-h-[34px] min-w-[28px] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
                    >
                      <Icon name="chevronRight" className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Compare Two Books Table */}
        {message.comparison && (
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="grid grid-cols-2 gap-3 pb-2 border-b border-edge-subtle">
              {[message.comparison.bookA, message.comparison.bookB].map((pick) => {
                const existing = pick.bookId ? booksById.get(pick.bookId) : undefined;
                const pseudo = toPseudoBook(pick, existing);
                return (
                  <div key={pick.key} className="flex items-start justify-between gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        existing ? onInspectBook(existing.id) : onInspectCandidate(pick)
                      }
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
                    >
                      <BookCover book={pseudo} size="xs" aspectRatio={coverAspectRatio} />
                      <div className="min-w-0">
                        <p className="font-display text-xs font-semibold text-ink line-clamp-2 group-hover:text-primary">
                          {pick.title}
                        </p>
                        <p className="text-[10px] text-ink-secondary truncate">
                          {pick.authors[0]}
                        </p>
                      </div>
                    </button>
                    {onChatAboutBook && (
                      <button
                        type="button"
                        title="Chat about this book"
                        aria-label={`Chat about ${pick.title}`}
                        onClick={() => onChatAboutBook(pick)}
                        className="min-h-[28px] min-w-[28px] rounded-lg flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
                      >
                        <Icon name="messageCircle" className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="divide-y divide-edge-subtle text-xs">
              {message.comparison.dimensions.map((row) => (
                <div key={row.label} className="py-2 grid grid-cols-3 gap-2 items-center">
                  <span className="text-ink-muted font-medium">{row.label}</span>
                  <span className="text-ink truncate">{row.valueA}</span>
                  <span className="text-ink truncate">{row.valueB}</span>
                </div>
              ))}
            </div>

            <p className="text-xs text-ink-secondary leading-relaxed pt-1 border-t border-edge-subtle">
              {message.comparison.verdict}
            </p>
          </section>
        )}

        {/* Collection Composition, Patterns & Gaps */}
        {message.libraryStats && (
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-4 shadow-2xs">
            {/* Unboxed tabular figures */}
            <div className="grid grid-cols-4 gap-2 text-center border-b border-edge-subtle pb-3">
              <div>
                <p className="text-lg font-semibold font-mono-tabular text-ink">
                  {message.libraryStats.totalOwned}
                </p>
                <p className="text-[11px] text-ink-secondary">Owned</p>
              </div>
              <div>
                <p className="text-lg font-semibold font-mono-tabular text-ink">
                  {message.libraryStats.unreadCount}
                </p>
                <p className="text-[11px] text-ink-secondary">Unread</p>
              </div>
              <div>
                <p className="text-lg font-semibold font-mono-tabular text-ink">
                  {message.libraryStats.forgottenCount}
                </p>
                <p className="text-[11px] text-ink-secondary">Resting</p>
              </div>
              <div>
                <p className="text-lg font-semibold font-mono-tabular text-ink">
                  {message.libraryStats.wishlistCount}
                </p>
                <p className="text-[11px] text-ink-secondary">Wishlist</p>
              </div>
            </div>

            {message.libraryStats.formatBreakdown.length > 0 && (
              <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-ink">Formats:</span>
                {message.libraryStats.formatBreakdown.map((f) => (
                  <span key={f.label} className="font-mono-tabular">
                    {f.label} ({f.count})
                  </span>
                ))}
              </div>
            )}

            {message.libraryStats.patterns.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                  Patterns noticed
                </p>
                <ul className="space-y-1 text-xs text-ink-secondary">
                  {message.libraryStats.patterns.map((p, idx) => (
                    <li key={idx}>· {p}</li>
                  ))}
                </ul>
              </div>
            )}

            {message.libraryStats.gaps.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                  Room to grow
                </p>
                <ul className="space-y-1 text-xs text-ink-secondary">
                  {message.libraryStats.gaps.map((g, idx) => (
                    <li key={idx}>· {g}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() =>
                    onSendFollowUp(
                      'Suggest books to complement my collection gaps',
                      'wishlist-complement'
                    )
                  }
                  className="mt-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/18 text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon name="sparkles" className="w-3.5 h-3.5" />
                  <span>Suggest books to fill gaps</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Disambiguation Picker (Compact single-line scrollable pills for authors/moods/topics, list for books) */}
        {message.disambiguation && (
          message.disambiguation.options.every((opt) => opt.kind !== 'book') ? (
            <div className="space-y-1.5 min-w-0">
              <p className="text-[11px] font-medium text-ink-muted px-0.5">
                {message.disambiguation.prompt}
              </p>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1">
                {message.disambiguation.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSelectDisambiguationOption({
                        ...opt,
                        targetAction: message.disambiguation!.targetAction,
                      })
                    }
                    title={opt.sublabel || opt.label}
                    className="group min-h-[34px] px-3 py-1 rounded-full bg-surface hover:bg-primary/10 border border-edge hover:border-primary/40 text-xs font-medium text-ink hover:text-primary inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    {opt.sublabel && /^\d+/.test(opt.sublabel.trim()) && (
                      <span className="text-[11px] text-ink-muted group-hover:text-primary/80 font-mono-tabular leading-none">
                        {opt.sublabel.trim().match(/^\d+/)?.[0]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <section className="rounded-2xl bg-surface border border-edge p-3.5 space-y-2.5 shadow-2xs">
              <p className="text-xs font-semibold text-ink-secondary">
                {message.disambiguation.prompt}
              </p>
              <div className="divide-y divide-edge-subtle rounded-xl border border-edge-subtle overflow-hidden">
                {message.disambiguation.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSelectDisambiguationOption({
                        ...opt,
                        targetAction: message.disambiguation!.targetAction,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 bg-surface hover:bg-surface-elevated flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{opt.label}</p>
                      {opt.sublabel && (
                        <p className="text-[11px] text-ink-secondary truncate">{opt.sublabel}</p>
                      )}
                    </div>
                    <Icon name="chevronRight" className="w-4 h-4 text-ink-muted shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )
        )}

        {/* Empty Library / Zero Match Helpful Action Bar */}
        {(message.isEmptyLibraryState || message.isZeroMatchState) && (
          <div className="flex flex-wrap items-center gap-2">
            {message.isEmptyLibraryState && (
              <button
                type="button"
                onClick={() => onNavigateRoute('scan')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Icon name="plus" className="w-3.5 h-3.5" />
                <span>Add or scan a book</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSendFollowUp('Find wishlist ideas', 'wishlist-ideas')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-surface border border-edge hover:bg-surface-elevated text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="wishlist" className="w-3.5 h-3.5 text-primary" />
              <span>Find wishlist ideas</span>
            </button>
          </div>
        )}
          </div>
        )}
        {/* Empty Library / Zero Match Helpful Action Bar end */}
      </div>
    </div>
  );
};
