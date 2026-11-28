import React from 'react';
import { Icon } from '../common/Icon.js';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock.js';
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
  { id: 'board-book', label: 'Board Book', desc: 'Sturdy toddler pages' },
  { id: 'paperback', label: 'Paperback', desc: 'Softcover editions' },
  { id: 'hardcover', label: 'Hardcover', desc: 'Casebound picture & storybooks' },
];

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

  if (!isOpen) return null;

  const isAllSelected = selectedFormats.length === 0 && selectedInteractive.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-type-filter-sheet-title"
      data-book-type-filter-sheet="true"
      className="sheet-backdrop fixed inset-0 z-50 bg-scrim backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md bg-surface rounded-t-2xl sm:rounded-xl border border-edge shadow-2xl px-5 pt-3 pb-5 sm:p-6 pb-safe sm:pb-6 flex flex-col max-h-[85vh]"
      >
        <div className="w-10 h-1 bg-edge rounded-full mx-auto mb-3 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between pb-3 border-b border-edge-subtle shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-surface-elevated border border-edge text-primary flex items-center justify-center">
              <Icon name="bookOpen" className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="book-type-filter-sheet-title"
                className="font-display text-lg font-semibold text-ink leading-tight"
              >
                Book Type &amp; Interactive
              </h2>
              <p className="text-[11px] text-ink-muted">
                Multi-select bindings &amp; hands-on features
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close book type filter"
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-all active:scale-95 flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 space-y-4">
          <button
            type="button"
            data-action="select-all-book-types"
            aria-pressed={isAllSelected ? 'true' : 'false'}
            onClick={onSelectAll}
            className={`min-h-[48px] w-full px-3.5 py-2 rounded-xl border flex items-center justify-between text-left transition-all active:scale-[0.99] cursor-pointer ${
              isAllSelected
                ? 'border-primary bg-surface-elevated ring-1 ring-primary/30'
                : 'border-edge bg-surface-subtle hover:bg-surface-elevated'
            }`}
          >
            <div>
              <span className="block text-sm font-semibold text-ink">All Book Types</span>
              <span className="block text-[11px] text-ink-muted">
                Include every binding and format
              </span>
            </div>
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors ${
                isAllSelected
                  ? 'bg-primary border-primary text-primary-fg'
                  : 'border-edge bg-surface'
              }`}
            >
              {isAllSelected && <Icon name="check" className="w-3.5 h-3.5" />}
            </span>
          </button>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted px-0.5">
              Binding
            </p>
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
                  className={`min-h-[48px] w-full px-3.5 py-2 rounded-xl border flex items-center justify-between text-left transition-all active:scale-[0.99] cursor-pointer ${
                    active
                      ? 'border-primary bg-surface-elevated ring-1 ring-primary/30'
                      : 'border-edge bg-surface-subtle hover:bg-surface-elevated'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{opt.label}</span>
                    <span className="block text-[11px] text-ink-muted">{opt.desc}</span>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors shrink-0 ${
                      active
                        ? 'bg-primary border-primary text-primary-fg'
                        : 'border-edge bg-surface'
                    }`}
                  >
                    {active && <Icon name="check" className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted px-0.5">
              Interactive &amp; Sensory
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {INTERACTIVE_BOOK_CATEGORIES.map((feat) => {
                const active = selectedInteractive.includes(feat.id);
                return (
                  <button
                    key={feat.id}
                    type="button"
                    data-action="toggle-book-type-sheet-interactive"
                    data-interactive={feat.id}
                    aria-pressed={active ? 'true' : 'false'}
                    onClick={() => onToggleInteractive(feat.id)}
                    className={`min-h-[46px] w-full px-3.5 py-2 rounded-xl border flex items-center justify-between text-left transition-all active:scale-[0.99] cursor-pointer ${
                      active
                        ? 'border-primary bg-surface-elevated ring-1 ring-primary/30'
                        : 'border-edge bg-surface-subtle hover:bg-surface-elevated'
                    }`}
                  >
                    <span className="text-sm font-semibold text-ink truncate">{feat.label}</span>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors shrink-0 ${
                        active
                          ? 'bg-primary border-primary text-primary-fg'
                          : 'border-edge bg-surface'
                      }`}
                    >
                      {active && <Icon name="check" className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-edge-subtle flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isAllSelected}
            onClick={onSelectAll}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-surface-subtle hover:bg-surface-elevated disabled:opacity-45 border border-edge text-xs font-semibold text-ink transition-all cursor-pointer"
          >
            All
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-fg text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer"
          >
            Show <span className="font-mono-tabular">{filteredCount}</span>{' '}
            {filteredCount === 1 ? 'Book' : 'Books'}
          </button>
        </div>
      </div>
    </div>
  );
};
