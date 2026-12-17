import React, { useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BookCover } from '../common/BookCover.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import {
  formatBookBinding,
  formatReadingStage,
  normalizeBookTags,
} from '../../types/models.js';
import type {
  Book,
  ChildProfile,
  CoverAspectRatio,
  LibrarianBookPick,
  LibrarianMessage,
} from '../../types/models.js';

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

export const LibrarianMessageCard: React.FC<LibrarianMessageCardProps> = ({
  message,
  booksById,
  activeProfile,
  coverAspectRatio,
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
  const [expandedWhyKeys, setExpandedWhyKeys] = useState<Record<string, boolean>>({});
  const [addedWishlistKeys, setAddedWishlistKeys] = useState<Record<string, boolean>>({});
  const [expandedCards, setExpandedCards] = useState(false);
  const [isStepsExpanded, setIsStepsExpanded] = useState(false);

  const toggleWhy = (key: string) => {
    setExpandedWhyKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (message.role === 'user') {
    const initial = activeProfile?.name ? activeProfile.name.charAt(0).toUpperCase() : 'Y';
    return (
      <div className="flex items-end justify-end gap-2.5 pl-10">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-sm bg-primary/12 border border-primary/25 px-4 py-2.5 text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
          {message.text}
        </div>
        <div
          aria-hidden="true"
          className="w-7 h-7 rounded-full bg-surface-elevated border border-edge text-ink-secondary text-[11px] font-semibold flex items-center justify-center shrink-0"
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
          compact ? 'w-[148px] sm:w-[162px]' : 'w-[164px] sm:w-[178px]'
        } shrink-0 snap-start rounded-2xl bg-surface border border-edge hover:border-primary/35 overflow-hidden flex flex-col justify-between shadow-2xs transition-colors`}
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
            <div className="px-2.5 sm:px-3 pt-2.5 space-y-0.5">
              <h4 className="font-display text-[13px] font-semibold text-ink leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                {pick.title}
              </h4>
              <p className="text-[11px] text-ink-secondary truncate">
                {pick.authors.join(', ')}
              </p>
              <p className="text-[10px] text-ink-muted truncate">
                {[statusLabel, formatBookBinding(pseudo.format)].filter(Boolean).join(' · ')}
              </p>
              {pick.restingLabel && (
                <p className="text-[10px] font-medium text-primary/90 truncate pt-0.5">
                  {pick.restingLabel}
                </p>
              )}
            </div>
          </button>

          {/* Ask Bunko Why */}
          <div className="px-2.5 sm:px-3 pt-1.5 pb-2 space-y-1.5 mt-auto">
            <button
              type="button"
              onClick={() => toggleWhy(pick.key)}
              aria-expanded={isWhyOpen}
              className="text-[11px] font-medium text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name="info" className="w-3 h-3 shrink-0" />
              <span>{isWhyOpen ? 'Hide why' : 'Ask Bunko why'}</span>
            </button>
            {isWhyOpen && (
              <p className="text-[11px] text-ink-secondary leading-snug rounded-lg bg-surface-subtle/80 border border-edge-subtle px-2 py-1.5">
                {pick.whyText}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Card Actions */}
        <div
          className={`px-2 py-1.5 border-t border-edge-subtle flex items-center gap-1 ${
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
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isWishlistSaved
                  ? 'bg-success/12 text-success border border-success/25'
                  : 'bg-primary/10 hover:bg-primary/18 text-primary border border-primary/25'
              }`}
            >
              <Icon name={isWishlistSaved ? 'check' : 'plus'} className="w-3 h-3" />
              <span>{isWishlistSaved ? 'Wishlisted' : 'Wishlist'}</span>
            </button>
          )}

          {onChatAboutBook && (
            <button
              type="button"
              title="Chat about this book"
              aria-label={`Chat about ${pick.title}`}
              onClick={() => onChatAboutBook(pick)}
              className={`${
                isExternal ? 'min-w-[34px]' : 'flex-1'
              } min-h-[34px] rounded-lg flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer`}
            >
              <Icon name="messageCircle" className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            title={`Like ${pick.title}`}
            aria-label={`Like ${pick.title}`}
            aria-pressed={pick.feedback === 'liked'}
            onClick={() => onFeedback(pick, 'like', message.id)}
            className={`${
              isExternal ? 'min-w-[34px]' : 'flex-1'
            } min-h-[34px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              pick.feedback === 'liked'
                ? 'bg-primary/15 text-primary'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <Icon name="thumbsUp" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={`Skip ${pick.title}`}
            aria-label={`Skip ${pick.title}`}
            aria-pressed={pick.feedback === 'disliked'}
            onClick={() => onFeedback(pick, 'dislike', message.id)}
            className={`${
              isExternal ? 'min-w-[34px]' : 'flex-1'
            } min-h-[34px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              pick.feedback === 'disliked'
                ? 'bg-danger/15 text-danger'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <Icon name="thumbsDown" className="w-3.5 h-3.5" />
          </button>
        </div>
      </article>
    );
  };

  const progressSteps = Array.isArray(message.progressTrace) ? message.progressTrace : [];
  const formatStepLabel = (label: string) => label.replace(/(?:\.\.\.|…)+$/, '').trim();

  return (
    <div className="flex items-start gap-2.5 sm:gap-3">
      <div className="shrink-0 mt-0.5">
        <BunkoIllustration variant="avatar" className="w-8 h-8 sm:w-9 sm:h-9" />
      </div>

      <div className="flex-1 min-w-0 space-y-3">
        {/* Completed Steps Trace (Minimized by default once result arrives; click to expand) */}
        {progressSteps.length > 0 && (
          <div className="rounded-xl bg-surface/80 border border-edge-subtle overflow-hidden">
            <button
              type="button"
              onClick={() => setIsStepsExpanded((prev) => !prev)}
              aria-expanded={isStepsExpanded}
              className="w-full min-h-[36px] px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-surface-subtle/70 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-4 h-4 rounded-full bg-success/12 text-success flex items-center justify-center shrink-0">
                  <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.6} />
                </span>
                <span className="text-xs font-medium text-ink-secondary truncate">
                  {progressSteps.length === 1
                    ? formatStepLabel(progressSteps[0].label)
                    : `Completed ${progressSteps.length} steps`}
                </span>
              </span>
              <span className="flex items-center gap-1 text-[11px] font-medium text-ink-muted shrink-0">
                <span>{isStepsExpanded ? 'Hide' : 'Steps'}</span>
                <Icon
                  name="chevronDown"
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    isStepsExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {isStepsExpanded && (
              <ul className="px-3 pb-2.5 pt-2 border-t border-edge-subtle/80 space-y-1.5 bg-surface/50">
                {progressSteps.map((step, idx) => (
                  <li
                    key={`${step.phase}-${idx}`}
                    className="flex items-start gap-2 text-xs leading-snug"
                  >
                    <span className="w-4 h-4 mt-0.5 rounded-full bg-success/12 text-success flex items-center justify-center shrink-0">
                      <Icon name="check" className="w-2.5 h-2.5" strokeWidth={2.6} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink-secondary">{formatStepLabel(step.label)}</p>
                      {step.detail && (
                        <p className="text-[11px] text-ink-muted">{step.detail}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Main Spoken Reply */}
        <div className="rounded-2xl rounded-tl-sm bg-surface border border-edge px-4 py-3 shadow-2xs space-y-2">
          {message.responseSource && (
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  message.responseSource === 'gemini' || message.responseSource === 'hybrid'
                    ? 'bg-primary/10 text-primary border-primary/25'
                    : message.responseSource === 'catalog'
                      ? 'bg-accent/12 text-accent border-accent/25'
                      : 'bg-surface-subtle text-ink-secondary border-edge-subtle'
                }`}
              >
                <Icon
                  name={
                    message.responseSource === 'gemini' || message.responseSource === 'hybrid'
                      ? 'sparkles'
                      : message.responseSource === 'catalog'
                        ? 'globe'
                        : 'book'
                  }
                  className="w-2.5 h-2.5 shrink-0"
                />
                <span>
                  {message.responseSource === 'hybrid'
                    ? 'Shelves + Gemini Agent'
                    : message.responseSource === 'gemini'
                      ? 'Gemini Agent'
                      : message.responseSource === 'catalog'
                        ? 'Catalog + Shelves'
                        : 'Local Shelves'}
                </span>
              </span>
              {message.agentModelUsed && (
                <span className="text-[10px] font-mono-tabular text-ink-muted">
                  {message.agentModelUsed}
                </span>
              )}
            </div>
          )}

          <p className="text-sm text-ink leading-relaxed">{message.text}</p>

          {message.offlineNotice && (
            <p className="text-xs text-ink-secondary rounded-lg bg-surface-subtle border border-edge-subtle px-3 py-2 flex items-start gap-2">
              <Icon name="info" className="w-3.5 h-3.5 shrink-0 text-accent mt-0.5" />
              <span>{message.offlineNotice}</span>
            </p>
          )}
        </div>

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
              <div className="flex gap-3 overflow-x-auto pb-1.5 snap-x">
                {message.bookCards.map((pick) => renderPickCard(pick, true))}
              </div>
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

              <div className="flex gap-3 overflow-x-auto pb-1.5 snap-x">
                {visibleCards.map((pick) => renderPickCard(pick))}

                {hasMoreCards && !expandedCards && (
                  <button
                    type="button"
                    data-action="expand-librarian-picks"
                    onClick={() => setExpandedCards(true)}
                    className="w-[146px] sm:w-[158px] shrink-0 snap-start rounded-2xl bg-surface-subtle/75 hover:bg-surface-elevated border border-dashed border-edge hover:border-primary/45 p-4 flex flex-col items-center justify-center gap-2.5 text-center transition-colors cursor-pointer group"
                  >
                    <span className="w-10 h-10 rounded-full bg-surface border border-edge group-hover:border-primary/40 text-primary flex items-center justify-center shadow-2xs">
                      <Icon name="plus" className="w-4 h-4" />
                    </span>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-ink group-hover:text-primary">
                        See +{remainingCount} more
                      </p>
                      <p className="text-[10px] text-ink-muted leading-snug">
                        Load remaining picks from {displayTotal} matches
                      </p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Wishlist Proposal Carousel */}
        {message.wishlistProposal && message.wishlistProposal.books.length > 0 && (
          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              {message.wishlistProposal.title}
            </p>
            <div className="flex gap-3 overflow-x-auto pb-1.5 snap-x">
              {message.wishlistProposal.books.map((pick) => renderPickCard(pick))}
            </div>
          </section>
        )}

        {/* Unexpected Pairing Card */}
        {message.unexpectedPairing && (
          <section className="rounded-2xl bg-surface border border-edge p-4 space-y-3 shadow-2xs">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">
                {message.unexpectedPairing.sharedThread}
              </p>
              <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                {message.unexpectedPairing.explanation}
              </p>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
              {message.unexpectedPairing.books.map((pick) => renderPickCard(pick, true))}
            </div>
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

        {/* Disambiguation Picker (Pills for authors/moods/topics, List for books) */}
        {message.disambiguation && (
          <section className="rounded-2xl bg-surface border border-edge p-3.5 space-y-2.5 shadow-2xs">
            <p className="text-xs font-semibold text-ink-secondary">
              {message.disambiguation.prompt}
            </p>
            {message.disambiguation.options.every((opt) => opt.kind !== 'book') ? (
              <div className="flex flex-wrap gap-1.5">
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
                    className="min-h-[34px] px-3 py-1.5 rounded-full bg-surface-subtle hover:bg-primary/10 border border-edge hover:border-primary/40 text-xs font-medium text-ink hover:text-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    {opt.sublabel && /^\d+/.test(opt.sublabel.trim()) && (
                      <span className="text-[10px] text-ink-muted font-mono-tabular">
                        {opt.sublabel.trim().match(/^\d+/)?.[0]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : (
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
            )}
          </section>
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
    </div>
  );
};
