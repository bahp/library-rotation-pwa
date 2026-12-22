import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../common/Icon.js';
import { BunkoIllustration } from './BunkoIllustration.js';
import type { ChildProfile, LibrarianConversation } from '../../types/models.js';

type SidebarFilter = 'all' | 'picks' | 'rotations';

interface LibrarianMobileSidebarProps {
  isOpen: boolean;
  profile: ChildProfile | null;
  conversations: LibrarianConversation[];
  activeConversationId: string | null;
  onOpenMemory: () => void;
  onSelectConversation: (conv: LibrarianConversation) => void;
  onDeleteConversation: (conversationId: string) => void;
  onNewChat: () => void;
  onExitToHome: () => void;
  onClose: () => void;
}

function conversationHasPicks(conv: LibrarianConversation): boolean {
  return conv.messages.some(
    (m) =>
      (Array.isArray(m.bookCards) && m.bookCards.length > 0) ||
      Boolean(m.wishlistProposal && m.wishlistProposal.books.length > 0)
  );
}

function conversationHasRotation(conv: LibrarianConversation): boolean {
  return conv.messages.some((m) => Boolean(m.rotationProposal));
}

/**
 * Full-screen mobile sidebar for Bunko Librarian (shown on < lg only).
 * Slides in from the left in sync with the chat pane pushing right.
 * Uses compact rows with filters for generated chat items (book picks & rotations)
 * instead of duplicating the main chat landing prompts.
 */
export const LibrarianMobileSidebar: React.FC<LibrarianMobileSidebarProps> = ({
  isOpen,
  profile,
  conversations,
  activeConversationId,
  onOpenMemory,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
  onExitToHome,
  onClose,
}) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<SidebarFilter>('all');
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

  const counts = useMemo(() => {
    let picks = 0;
    let rotations = 0;
    for (const conv of conversations) {
      if (conversationHasPicks(conv)) picks += 1;
      if (conversationHasRotation(conv)) rotations += 1;
    }
    return { all: conversations.length, picks, rotations };
  }, [conversations]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (activeFilter === 'picks' && !conversationHasPicks(conv)) return false;
      if (activeFilter === 'rotations' && !conversationHasRotation(conv)) return false;
      if (!q) return true;
      return (
        conv.title.toLowerCase().includes(q) ||
        conv.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [conversations, searchQuery, activeFilter]);

  const filterItems: Array<{
    id: SidebarFilter;
    label: string;
    icon: string;
    count: number;
  }> = [
    { id: 'all', label: 'All chats', icon: 'messageCircle', count: counts.all },
    { id: 'picks', label: 'Book picks', icon: 'book', count: counts.picks },
    { id: 'rotations', label: 'Rotations', icon: 'rotations', count: counts.rotations },
  ];

  const listHeading = searchQuery.trim()
    ? 'Matching chats'
    : activeFilter === 'picks'
      ? 'Chats with book picks'
      : activeFilter === 'rotations'
        ? 'Chats with rotations'
        : 'Conversations';

  return (
    <aside
      aria-label="Librarian menu and conversations"
      aria-hidden={!isOpen}
      data-librarian-mobile-sidebar={isOpen ? 'open' : 'closed'}
      className={`lg:hidden fixed inset-0 z-40 lr-canvas-atmosphere flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
        isOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
      }`}
    >
      {/* Top Bar */}
      <div className="shrink-0 pt-safe px-3.5 pb-1 bg-transparent">
        <div className="h-13 flex items-center justify-between gap-2">
          {isSearchOpen ? (
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <div className="flex-1 min-w-0 h-10 rounded-full bg-surface border border-edge shadow-xs px-3 flex items-center gap-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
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
                    className="w-6 h-6 rounded-full text-ink-muted hover:text-ink hover:bg-surface-subtle flex items-center justify-center shrink-0 cursor-pointer"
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
                className="w-10 h-10 rounded-full bg-surface border border-edge shadow-xs text-ink-secondary hover:text-ink flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
              >
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <BunkoIllustration variant="avatar" className="w-7 h-7 shrink-0" />
                <div className="min-w-0 flex items-baseline gap-1.5">
                  <p className="font-display text-base font-semibold text-ink leading-none truncate">
                    Bunko
                  </p>
                  {profile && (
                    <p className="text-[11px] text-ink-muted truncate">
                      {profile.name}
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
                  className="w-9 h-9 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                >
                  <Icon name="search" className="w-[17px] h-[17px]" />
                </button>
                <span aria-hidden="true" className="w-px h-4 bg-edge-subtle" />
                <button
                  type="button"
                  data-librarian-sidebar-close="true"
                  onClick={onClose}
                  aria-label="Close menu"
                  className="w-9 h-9 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                >
                  <Icon name="close" className="w-[17px] h-[17px]" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Body: Compact Filters + Conversations */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 pb-3 space-y-3">
        {!searchQuery.trim() && (
          <section aria-label="Filter saved chats" className="space-y-0.5 pt-1">
            {filterItems.map((item) => {
              const selected = activeFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(item.id)}
                  className={`w-full min-h-[38px] px-2.5 py-1 rounded-lg text-left text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-surface font-semibold text-ink border border-edge/80 shadow-2xs'
                      : 'text-ink-secondary hover:text-ink hover:bg-surface/70 font-medium border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      name={item.icon}
                      className={`w-4 h-4 shrink-0 ${selected ? 'text-primary' : 'text-ink-muted'}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count > 0 && (
                    <span className="text-[11px] font-mono-tabular text-ink-muted shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMemory();
              }}
              className="w-full min-h-[38px] px-2.5 py-1 rounded-lg text-left text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-surface/70 flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <Icon name="settings" className="w-4 h-4 text-ink-muted shrink-0" />
              <span className="truncate">Memory &amp; preferences</span>
            </button>
          </section>
        )}

        <section aria-label="Conversations" className="space-y-0.5 border-t border-edge-subtle/70 pt-2.5">
          <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
            {listHeading}
          </p>

          {filteredConversations.length === 0 ? (
            <div className="px-3 py-5 text-center space-y-1 rounded-xl bg-surface/60 border border-edge-subtle">
              <p className="text-xs font-medium text-ink">
                {searchQuery.trim()
                  ? 'No matching conversations'
                  : activeFilter === 'picks'
                    ? 'No chats with book picks yet'
                    : activeFilter === 'rotations'
                      ? 'No chats with rotations yet'
                      : 'No saved conversations yet'}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {searchQuery.trim()
                  ? 'Try a different word or clear your search.'
                  : activeFilter !== 'all'
                    ? 'Ask Bunko in chat and matching threads will appear here.'
                    : 'Your conversations with Bunko will appear here.'}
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
                    className={`flex items-center gap-1 rounded-lg px-1 transition-colors ${
                      isActive ? 'bg-surface border border-edge shadow-2xs' : 'hover:bg-surface/75'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv);
                        onClose();
                      }}
                      className="flex-1 min-w-0 min-h-[38px] px-1.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span
                        className={`text-[13px] truncate ${
                          isActive ? 'font-semibold text-ink' : 'font-medium text-ink'
                        }`}
                      >
                        {conv.title}
                      </span>
                      <span className="text-[10px] text-ink-muted font-mono-tabular shrink-0">
                        {dateLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`Delete conversation "${conv.title}"`}
                      className="w-8 h-8 rounded-full text-ink-muted hover:text-danger hover:bg-surface-subtle flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Subtle Bottom Bar with Exit Home (left) + Distinct Colored New Chat CTA (right) */}
      <div className="shrink-0 border-t border-edge-subtle bg-transparent px-3.5 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-3">
        <button
          type="button"
          data-librarian-sidebar-home="true"
          onClick={() => {
            onClose();
            onExitToHome();
          }}
          className="min-h-[42px] px-4 rounded-full bg-surface border border-edge shadow-xs text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle active:scale-95 inline-flex items-center gap-2 transition-[transform,background-color,color] cursor-pointer"
        >
          <Icon name="home" className="w-4 h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          data-librarian-sidebar-new-chat="true"
          onClick={() => {
            onNewChat();
            onClose();
          }}
          className="min-h-[42px] px-4.5 rounded-full bg-primary hover:bg-primary-hover text-primary-fg text-[13px] font-semibold shadow-xs active:scale-95 inline-flex items-center gap-2 transition-all cursor-pointer"
        >
          <Icon name="edit" className="w-4 h-4" />
          <span>New chat</span>
        </button>
      </div>
    </aside>
  );
};
