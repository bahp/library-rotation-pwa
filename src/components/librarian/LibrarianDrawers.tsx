import React, { useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import type {
  ChildProfile,
  LibrarianConversation,
  LibrarianProfileMemory,
} from '../../types/models.js';

interface HistoryDrawerProps {
  isOpen: boolean;
  conversations: LibrarianConversation[];
  activeConversationId: string | null;
  profile: ChildProfile | null;
  onSelectConversation: (conv: LibrarianConversation) => void;
  onDeleteConversation: (conversationId: string) => void;
  onClearAll: () => void;
  onNewChat: () => void;
  onClose: () => void;
}

export const LibrarianHistoryDrawer: React.FC<HistoryDrawerProps> = ({
  isOpen,
  conversations,
  activeConversationId,
  profile,
  onSelectConversation,
  onDeleteConversation,
  onClearAll,
  onNewChat,
  onClose,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  if (!shouldRender) return null;

  return (
    <div
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4${
        isClosing ? ' is-closing' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Bunko conversation history"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-sheet="true"
        className="animate-sheet-up w-full sm:max-w-md max-h-[82vh] bg-surface border border-edge rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-edge-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-ink">
              Conversation History
            </h2>
            <p className="text-xs text-ink-secondary truncate">
              {profile ? `Saved threads for ${profile.name}` : 'Saved family threads'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span>Start a new conversation</span>
          </button>

          {conversations.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <BunkoIllustration variant="resting" className="w-32 h-auto mx-auto" />
              <p className="text-sm font-medium text-ink">No saved conversations yet</p>
              <p className="text-xs text-ink-secondary max-w-xs mx-auto">
                Ask Bunko anything or tap one of the discovery prompts and your threads will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-edge-subtle rounded-xl border border-edge bg-surface-subtle/60 overflow-hidden">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const dateLabel = new Date(conv.updatedAt || conv.createdAt).toLocaleDateString(
                  undefined,
                  { month: 'short', day: 'numeric' }
                );
                return (
                  <div
                    key={conv.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                      isActive ? 'bg-primary/8' : 'hover:bg-surface-elevated'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left py-1 cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-ink truncate">{conv.title}</p>
                      <p className="text-[11px] text-ink-secondary font-mono-tabular mt-0.5">
                        {conv.messages.length} {conv.messages.length === 1 ? 'message' : 'messages'} · {dateLabel}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`Delete conversation "${conv.title}"`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-ink-muted hover:text-danger hover:bg-surface flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {conversations.length > 0 && (
          <div className="px-5 py-3 border-t border-edge-subtle flex items-center justify-between gap-3 bg-surface-subtle/40">
            {confirmClear ? (
              <>
                <span className="text-xs text-ink-secondary">Clear all saved threads?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[36px] px-3 rounded-lg border border-edge bg-surface text-xs font-semibold text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-danger-solid text-danger-fg text-xs font-semibold cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs font-semibold text-danger hover:underline cursor-pointer"
              >
                Clear conversation history
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface MemorySheetProps {
  isOpen: boolean;
  memory: LibrarianProfileMemory;
  profile: ChildProfile | null;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onRemoveTrait: (patch: {
    removeAuthor?: string;
    removeGenre?: string;
    removeTopic?: string;
    removeAvoided?: string;
    removeStyle?: string;
  }) => void;
  onResetMemory: () => void;
  onOpenAppSettings: () => void;
  onClose: () => void;
}

export const LibrarianMemorySheet: React.FC<MemorySheetProps> = ({
  isOpen,
  memory,
  profile,
  onToggleMemoryEnabled,
  onRemoveTrait,
  onResetMemory,
  onOpenAppSettings,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  if (!shouldRender) return null;

  const isEnabled = memory.memoryEnabled !== false;

  return (
    <div
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4${
        isClosing ? ' is-closing' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Bunko memory and preferences"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-sheet="true"
        className="animate-sheet-up w-full sm:max-w-lg max-h-[85vh] bg-surface border border-edge rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-edge-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BunkoIllustration variant="avatar" className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-ink">Bunko Remembers</h2>
              <p className="text-xs text-ink-secondary truncate">
                {profile ? `Reading taste memory for ${profile.name}` : 'Reader taste memory'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close memory preferences"
            className="min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Enable/Pause Learning Toggle */}
          <div className="rounded-xl border border-edge bg-surface-subtle/60 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Learn from reading feedback</p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Remember thumbs up/down, accepted books, and favorite topics locally on this device.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              onClick={() => onToggleMemoryEnabled(!isEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                isEnabled
                  ? 'bg-primary border-primary'
                  : 'bg-surface border-edge'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-surface shadow-xs transition-transform ${
                  isEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Unboxed Tabular Feedback Summary */}
          <div className="grid grid-cols-3 gap-3 border-y border-edge-subtle py-3 text-center">
            <div>
              <p className="text-lg font-semibold font-mono-tabular text-ink">
                {memory.likedBookIds.length}
              </p>
              <p className="text-[11px] text-ink-secondary">Liked picks</p>
            </div>
            <div>
              <p className="text-lg font-semibold font-mono-tabular text-ink">
                {memory.acceptedBookIds.length}
              </p>
              <p className="text-[11px] text-ink-secondary">Saved / Added</p>
            </div>
            <div>
              <p className="text-lg font-semibold font-mono-tabular text-ink">
                {memory.dislikedBookIds.length + memory.rejectedBookIds.length}
              </p>
              <p className="text-[11px] text-ink-secondary">Skipped</p>
            </div>
          </div>

          {/* Learned Authors */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              Preferred Authors
            </h3>
            {memory.preferredAuthors.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {memory.preferredAuthors.map((author) => (
                  <button
                    key={author}
                    type="button"
                    onClick={() => onRemoveTrait({ removeAuthor: author })}
                    title="Tap to forget this author"
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{author}</span>
                    <Icon name="close" className="w-3 h-3 text-ink-muted" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                No favorite authors learned yet. Like a book pick in chat to reinforce its author.
              </p>
            )}
          </section>

          {/* Learned Genres / Themes */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
              Themes &amp; Genres That Resonate
            </h3>
            {memory.preferredGenres.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {memory.preferredGenres.map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => onRemoveTrait({ removeGenre: genre })}
                    title="Tap to forget this theme"
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/15 border border-primary/25 text-xs text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{genre}</span>
                    <Icon name="close" className="w-3 h-3 text-ink-muted" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Bunko hasn’t recorded preferred themes yet.
              </p>
            )}
          </section>

          {/* Avoided Topics */}
          {memory.avoidedTopics.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-secondary">
                Quietly Avoided Topics
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {memory.avoidedTopics.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onRemoveTrait({ removeAvoided: topic })}
                    title="Tap to stop avoiding this topic"
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-surface-subtle border border-edge text-xs text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{topic}</span>
                    <Icon name="close" className="w-3 h-3 text-ink-muted" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Reset & Settings Links */}
          <div className="pt-3 border-t border-edge-subtle flex flex-wrap items-center justify-between gap-3">
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-secondary">Reset memory for {profile?.name || 'this reader'}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetMemory();
                    setConfirmReset(false);
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-danger-solid text-danger-fg text-xs font-semibold cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-edge text-xs text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[38px] text-xs font-semibold text-danger hover:underline cursor-pointer"
              >
                Reset Bunko’s memory
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAppSettings();
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-elevated border border-edge text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="settings" className="w-3.5 h-3.5" />
              <span>AI Assistant Settings</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MeetBunkoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MeetBunkoModal: React.FC<MeetBunkoModalProps> = ({ isOpen, onClose }) => {
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);
  if (!shouldRender) return null;

  return (
    <div
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-center justify-center p-4${
        isClosing ? ' is-closing' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Meet Bunko"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-sheet="true"
        className="animate-sheet-up w-full max-w-md bg-surface border border-edge rounded-3xl shadow-2xl overflow-hidden text-center p-6 sm:p-8 space-y-5"
      >
        <div className="flex justify-end -mt-2 -mr-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-full text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <BunkoIllustration variant="curious-butterfly" className="w-48 h-auto mx-auto -mt-4" />

        <div className="space-y-2">
          <h2 className="font-display text-3xl font-semibold text-ink tracking-tight">
            This is Bunko
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed max-w-xs mx-auto">
            Your curious and kind library guide. Always here to help you find your next favourite book.
          </p>
        </div>

        <div className="rounded-xl border border-edge bg-surface-subtle/70 p-3.5 text-left space-y-1.5 text-xs text-ink-secondary">
          <p className="font-semibold text-ink">Quiet &amp; private by design</p>
          <p>
            Bunko grounds answers in your real family catalog, works offline for library browsing &amp; rotations, and never shares reader names, birth dates, or personal notes with external AI providers.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-sm font-semibold transition-colors cursor-pointer"
        >
          Back to library desk
        </button>
      </div>
    </div>
  );
};
