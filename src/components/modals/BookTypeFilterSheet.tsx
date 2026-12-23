import React from 'react';
import { Icon } from '../common/Icon.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
import { useSheetExit } from '../../hooks/useSheetExit.js';
import { INTERACTIVE_BOOK_CATEGORIES } from '../../features/catalog/library-filters.js';

interface BookTypeFilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFormats: string[];
  onToggleFormat: (fmt: string) => void;
  selectedInteractive: string[];
  onToggleInteractive: (featureId: string) => void;
  onSelectAll: () => void;
  filteredCount: number;
}

const BINDING_OPTIONS = [
  { id: 'board-book', label: 'Board Book', desc: 'Sturdy toddler pages', icon: 'layers' },
  { id: 'paperback', label: 'Paperback', desc: 'Softcover editions', icon: 'bookOpen' },
  { id: 'hardcover', label: 'Hardcover', desc: 'Casebound picture & storybooks', icon: 'book' },
];

const INTERACTIVE_ICONS: Record<string, string> = {
  'any-interactive': 'sparkles',
  'sound-music-book': 'volume2',
  'lift-the-flap': 'flip',
  'slide-and-see': 'sliders',
  'touch-and-feel': 'hand',
  'search-and-find': 'eye',
  'pop-up': 'wand',
  'puppet-tabbed': 'smile',
};

export const BookTypeFilterSheet: React.FC<BookTypeFilterSheetProps> = ({
  isOpen,
  onClose,
  selectedFormats,
  onToggleFormat,
  selectedInteractive,
  onToggleInteractive,
  onSelectAll,
  filteredCount,
}) => {
  useBodyScrollLock(isOpen);
  const { shouldRender, isClosing, backdropRef } = useSheetExit(isOpen);

  if (!shouldRender) return null;

  const isAllSelected = selectedFormats.length === 0 && selectedInteractive.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-type-filter-sheet-title"
      data-book-type-filter-sheet="true"
      ref={backdropRef}
      className={`sheet-backdrop fixed inset-0 z-50 bg-scrim sm:backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden${
        isClosing ? ' is-closing' : ''
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md max-h-[88dvh] bg-surface rounded-t-3xl sm:rounded-2xl border border-edge shadow-2xl flex flex-col overflow-hidden pb-safe sm:pb-0"
      >
        <div
          className="w-10 h-1.5 bg-edge rounded-full mx-auto mt-3 shrink-0 sm:hidden"
          aria-hidden="true"
        />

        {/* Pinned Header */}
        <div className="px-5 pt-3.5 pb-3 border-b border-edge-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center shrink-0">
              <Icon name="bookOpen" className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="book-type-filter-sheet-title"
                className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight truncate"
              >
                Book Type &amp; Interactive
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 truncate">
                Multi-select bindings &amp; hands-on features
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close book type filter"
            className="w-11 h-11 rounded-full bg-surface-subtle border border-edge shadow-xs text-ink-secondary hover:text-ink hover:bg-surface-elevated flex items-center justify-center shrink-0 lr-top-circle-btn cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-5 py-4 space-y-5">
          <button
            type="button"
            data-action="select-all-book-types"
            aria-pressed={isAllSelected ? 'true' : 'false'}
            onClick={onSelectAll}
            className={`min-h-[52px] w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
              isAllSelected
                ? 'bg-primary/[0.08] hover:bg-primary/[0.12]'
                : 'hover:bg-surface-subtle'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icon
                name="library"
                className={`w-4 h-4 shrink-0 transition-colors ${
                  isAllSelected ? 'text-primary' : 'text-ink-secondary'
                }`}
              />
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-ink">All Book Types</span>
                <span className="block text-[11px] text-ink-muted">
                  Include every binding and format
                </span>
              </div>
            </div>
            {isAllSelected && (
              <Icon name="check" className="w-4 h-4 text-primary shrink-0" />
            )}
          </button>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted px-3.5 pb-1.5">
              Binding
            </p>
            <div className="space-y-1">
              {BINDING_OPTIONS.map((opt) => {
                const active = selectedFormats.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-action="toggle-book-type-sheet-format"
                    data-format={opt.id}
                    aria-pressed={active ? 'true' : 'false'}
                    onClick={() => onToggleFormat(opt.id)}
                    className={`min-h-[48px] w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary/[0.08] hover:bg-primary/[0.12]'
                        : 'hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        name={opt.icon}
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          active ? 'text-primary' : 'text-ink-secondary'
                        }`}
                      />
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                        <span className="block text-[11px] text-ink-muted">{opt.desc}</span>
                      </div>
                    </div>
                    {active && (
                      <Icon name="check" className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted px-3.5 pb-1.5">
              Interactive &amp; Sensory
            </p>
            <div className="space-y-1">
              {INTERACTIVE_BOOK_CATEGORIES.map((feat) => {
                const active = selectedInteractive.includes(feat.id);
                const iconName = INTERACTIVE_ICONS[feat.id] || 'sparkles';
                return (
                  <button
                    key={feat.id}
                    type="button"
                    data-action="toggle-book-type-sheet-interactive"
                    data-interactive={feat.id}
                    aria-pressed={active ? 'true' : 'false'}
                    onClick={() => onToggleInteractive(feat.id)}
                    className={`min-h-[44px] w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary/[0.08] hover:bg-primary/[0.12]'
                        : 'hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        name={iconName}
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          active ? 'text-primary' : 'text-ink-secondary'
                        }`}
                      />
                      <span
                        className={`text-sm truncate ${
                          active ? 'font-semibold text-ink' : 'font-medium text-ink'
                        }`}
                      >
                        {feat.label}
                      </span>
                    </div>
                    {active && (
                      <Icon name="check" className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Pinned Footer Actions */}
        <div className="px-5 pt-3 pb-4 border-t border-edge-subtle bg-surface shrink-0 flex items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={isAllSelected}
            onClick={onSelectAll}
            className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-elevated disabled:opacity-45 border border-edge text-xs font-semibold text-ink transition-all active:scale-[0.98] cursor-pointer"
          >
            All
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-fg text-xs sm:text-sm font-semibold shadow-xs transition-all active:scale-[0.98] cursor-pointer"
          >
            Show <span className="font-mono-tabular">{filteredCount}</span>{' '}
            {filteredCount === 1 ? 'Book' : 'Books'}
          </button>
        </div>
      </div>
    </div>
  );
};
