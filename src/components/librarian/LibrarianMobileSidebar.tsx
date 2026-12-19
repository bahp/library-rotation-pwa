import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import type { ChildProfile, LibrarianConversation } from '../../types/models.js';

export interface LibrarianQuickShortcut<T extends string = string> {
  section: T;
  title: string;
  icon: string;
}

interface LibrarianMobileSidebarProps<T extends string = string> {
  isOpen: boolean;
  profile: ChildProfile | null;
  shortcuts: ReadonlyArray<LibrarianQuickShortcut<T>>;
  conversations: LibrarianConversation[];
  activeConversationId: string | null;
  onSelectShortcut: (section: T) => void;
  onOpenMemory: () => void;
  onSelectConversation: (conv: LibrarianConversation) => void;
  onDeleteConversation: (conversationId: string) => void;
  onNewChat: () => void;
  onExitToHome: () => void;
  onClose: () => void;
}

/**
 * Full-screen mobile sidebar for Bunko Librarian (shown on < lg only).
 * Slides in from the left in sync with the chat pane pushing right.
 * Features a top-right pill with Search + Close, predefined shortcuts,
 * scrollable conversations, and a subtle bottom bar with Home + colored New chat CTA.
 */
export function LibrarianMobileSidebar<T extends string = string>({
  isOpen,
  profile,
  shortcuts,
  conversations,
  activeConversationId,
  onSelectShortcut,
  onOpenMemory,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
  onExitToHome,
  onClose,
}: LibrarianMobileSidebarProps<T>): React.ReactElement {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsSearchOpen(false);
      setSearchQuery('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSearchOpen) {
          setIsSearchOpen(false);
          setSearchQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSearchOpen, onClose]);

  useEffect(() => {
    if (isSearchOpen) {
      const id = window.requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [isSearchOpen]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (conv) =>
        conv.title.toLowerCase().includes(q) ||
        conv.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [conversations, searchQuery]);

  return (
    <aside
      aria-label="Librarian menu and conversations"
      aria-hidden={!isOpen}
      data-librarian-mobile-sidebar={isOpen ? 'open' : 'closed'}
      className={`lg:hidden fixed inset-0 z-40 bg-canvas flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
        isOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
      }`}
    >
      {/* Top Bar */}
      <div className="shrink-0 pt-safe px-4 pb-2 bg-canvas">
        <div className="h-14 flex items-center justify-between gap-2">
          {isSearchOpen ? (
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <div className="flex-1 min-w-0 h-11 rounded-full bg-surface border border-edge shadow-xs px-3.5 flex items-center gap-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                <Icon name="search" className="w-4 h-4 text-ink-muted shrink-0" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search conversations…"
                  aria-label="Search conversations"
                  className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="w-7 h-7 rounded-full text-ink-muted hover:text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Icon name="close" className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchQuery('');
                }}
                aria-label="Close search"
                className="w-11 h-11 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
              >
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <BunkoIllustration variant="avatar" className="w-8 h-8 shrink-0" />
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold text-ink leading-none truncate">
                    Bunko
                  </p>
                  {profile && (
                    <p className="text-[11px] text-ink-secondary truncate mt-0.5">
                      For {profile.name}
                    </p>
                  )}
                </div>
              </div>

              {/* Top-Right Pill with Search & Close */}
              <div className="inline-flex items-center rounded-full bg-surface border border-edge shadow-xs p-0.5 shrink-0">
                <button
                  type="button"
                  data-librarian-sidebar-search="true"
                  onClick={() => setIsSearchOpen(true)}
                  aria-label="Search conversations"
                  className="w-10 h-10 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                >
                  <Icon name="search" className="w-[18px] h-[18px]" />
                </button>
                <span aria-hidden="true" className="w-px h-5 bg-edge-subtle" />
                <button
                  type="button"
                  data-librarian-sidebar-close="true"
                  onClick={onClose}
                  aria-label="Close menu"
                  className="w-10 h-10 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                >
                  <Icon name="close" className="w-[18px] h-[18px]" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Body: Shortcuts + Conversations */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 pb-4 space-y-5">
        {!searchQuery.trim() && (
          <section aria-label="Quick options" className="space-y-1">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Explore
            </p>
            {shortcuts.map((item) => (
              <button
                key={item.section}
                type="button"
                onClick={() => {
                  onSelectShortcut(item.section);
                  onClose();
                }}
                className="w-full min-h-[46px] px-3 py-2 rounded-xl text-left text-sm font-medium text-ink hover:bg-surface active:bg-surface-elevated flex items-center gap-3 transition-colors cursor-pointer"
              >
                <Icon name={item.icon} className="w-[18px] h-[18px] text-primary shrink-0" />
                <span className="truncate">{item.title}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMemory();
              }}
              className="w-full min-h-[46px] px-3 py-2 rounded-xl text-left text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface active:bg-surface-elevated flex items-center gap-3 transition-colors cursor-pointer"
            >
              <Icon name="settings" className="w-[18px] h-[18px] text-ink-muted shrink-0" />
              <span className="truncate">Bunko memory &amp; preferences</span>
            </button>
          </section>
        )}

        <section aria-label="Conversations" className="space-y-1">
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
            {searchQuery.trim() ? 'Matching chats' : 'Conversations'}
          </p>

          {filteredConversations.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-1.5 rounded-2xl bg-surface/60 border border-edge-subtle">
              <p className="text-sm font-medium text-ink">
                {searchQuery.trim() ? 'No matching conversations' : 'No saved conversations yet'}
              </p>
              <p className="text-xs text-ink-secondary">
                {searchQuery.trim()
                  ? 'Try a different word or clear your search.'
                  : 'Start a chat with Bunko and your threads will show up here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const dateLabel = new Date(conv.updatedAt || conv.createdAt).toLocaleDateString(
                  undefined,
                  { month: 'short', day: 'numeric' }
                );
                return (
                  <div
                    key={conv.id}
                    className={`flex items-center gap-1 rounded-xl px-1 transition-colors ${
                      isActive ? 'bg-surface border border-edge shadow-2xs' : 'hover:bg-surface/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv);
                        onClose();
                      }}
                      className="flex-1 min-w-0 min-h-[48px] px-2 py-2 text-left cursor-pointer"
                    >
                      <p
                        className={`text-sm truncate ${
                          isActive ? 'font-semibold text-ink' : 'font-medium text-ink'
                        }`}
                      >
                        {conv.title}
                      </p>
                      <p className="text-[11px] text-ink-muted font-mono-tabular mt-0.5">
                        {dateLabel} · {conv.messages.length}{' '}
                        {conv.messages.length === 1 ? 'msg' : 'msgs'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`Delete conversation "${conv.title}"`}
                      className="w-10 h-10 rounded-full text-ink-muted hover:text-danger hover:bg-surface-subtle flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Subtle Bottom Bar with Exit Home (left) + Distinct Colored New Chat CTA (right) */}
      <div className="shrink-0 border-t border-edge-subtle bg-canvas px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-3">
        <button
          type="button"
          data-librarian-sidebar-home="true"
          onClick={() => {
            onClose();
            onExitToHome();
          }}
          className="min-h-[44px] px-3.5 rounded-full text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface active:scale-95 inline-flex items-center gap-2 transition-all cursor-pointer"
        >
          <Icon name="home" className="w-[18px] h-[18px]" />
          <span>Home</span>
        </button>

        <button
          type="button"
          data-librarian-sidebar-new-chat="true"
          onClick={() => {
            onNewChat();
            onClose();
          }}
          className="min-h-[44px] px-5 rounded-full bg-primary hover:bg-primary-hover text-primary-fg text-sm font-semibold shadow-xs active:scale-95 inline-flex items-center gap-2 transition-all cursor-pointer"
        >
          <Icon name="edit" className="w-4 h-4" />
          <span>New chat</span>
        </button>
      </div>
    </aside>
  );
}
