/**
 * @fileoverview Space-efficient Book Rotations View & Toggleable Shelf Editor:
 * - Default view shows all rotations for the active reader as clean, flat editorial sections
 *   with brief metadata (`Active · X/Y read`) and book covers ONLY (zero card-within-card nesting)
 * - Clicking `Edit` on a rotation expands icon-only per-book controls (`check`, `shuffle`, `replace`, `close`)
 *   plus shelf addition & deletion controls
 * - Compact `+` button (`open-generate-rotation-sheet`) opens the Rotation Engine form as a slide-up bottom sheet
 */

import { normalizeLanguage, t } from '../../config/index.js';
import {
  escapeHtml,
  formatBookBinding,
  formatProfileAgeLabel,
  formatReadingStage,
  getBookTagSlugs,
  isBookRotatable,
} from '../../types/models.js';
import { renderBookCover } from '../../ui/components/book-cover.js';
import { renderBookInspectorModal } from '../../ui/components/book-inspector-modal.js';
import { renderInputClearButton } from '../../ui/components/clearable-input.js';
import {
  renderFieldInfoButton,
  renderFieldInfoPanel,
} from '../../ui/components/field-help.js';
import { renderOwnerBadgesStrip } from '../../ui/components/profile-sheets.js';
import { renderIcon } from '../../ui/icons.js';
import { scoreEligibleBooks } from './rotation-engine.js';
import {
  getAllRotationPresets,
  renderPresetStartDateAlertBanner,
} from './rotation-presets.js';
import {
  computeRotationSchedule,
  renderSwapDayAlertBanner,
} from './rotation-schedule.js';
import {
  computeBookUsageSummary,
  renderStaleBooksSpotlightBanner,
} from './usage-insights.js';

/**
 * @typedef {Object} RotationEditorUiState
 * @property {'replace' | 'add' | null} modalMode
 * @property {string | null} rotationId
 * @property {string | null} targetBookId - Populated when modalMode === 'replace'
 * @property {string} searchQuery
 * @property {string[]} selectedAddBookIds - Multi-select IDs when modalMode === 'add'
 * @property {number} randomAddCount - Count for random batch add inside modal
 * @property {'all' | 'unseen'} [freshnessFilter] - Quick filter inside Replace/Add modal
 * @property {boolean} [isGeneratorOpen] - Whether the Generate Shelf bottom sheet is open
 * @property {string | null} [editingRotationId] - Rotation ID currently in unified Edit mode
 */

/**
 * Computes initial `<textarea rows>` large enough to display the entire rotation description
 * without clipping or inner scrolling while staying compact (`1` row) for short notes.
 *
 * @param {string | undefined | null} rawText
 * @returns {number}
 */
export function computeDescriptionRows(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return 1;
  const paragraphs = text.split(/\r?\n/);
  let totalLines = 0;
  for (const line of paragraphs) {
    totalLines += Math.max(1, Math.ceil(line.length / 54));
  }
  return Math.max(1, Math.min(14, totalLines));
}

/**
 * Renders the slide-up Generate Shelf bottom sheet (`max-h-[85vh]`) when `+` is clicked.
 * @param {{
 *   activeProfile: import('../../types/models.js').ChildProfile,
 *   isOpen: boolean,
 *   lang?: string
 * }} params
 * @returns {string}
 */
function renderGenerateRotationSheet({ activeProfile, isOpen, lang = 'en' }) {
  if (!isOpen) return '';
  const ageLabel = formatProfileAgeLabel(activeProfile);

  return `
    <div
      data-backdrop-action="close-generate-rotation-sheet"
      class="sheet-backdrop fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-rotation-sheet-title"
    >
      <div class="animate-sheet-up w-full max-w-lg max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 shadow-2xl overflow-hidden">
        <div class="w-10 h-1.5 bg-linen-200 dark:bg-night-700 rounded-full mx-auto mt-3 sm:hidden" aria-hidden="true"></div>

        <div class="px-5 pt-3 pb-3.5 border-b border-linen-200 dark:border-night-700 flex items-start justify-between gap-3">
          <div>
            <h2 id="generate-rotation-sheet-title" class="font-display text-lg font-bold text-forest-900 dark:text-white">
              Generate Shelf for ${escapeHtml(activeProfile.name)}
            </h2>
            <p class="text-xs text-stone-ink dark:text-slate-400 mt-0.5">
              ${escapeHtml(ageLabel)} · ${escapeHtml(
                formatReadingStage(activeProfile.readingStage)
              )} · Balances age fit, topics, and cooldown.
            </p>
          </div>
          <button
            type="button"
            data-action="close-generate-rotation-sheet"
            aria-label="Close generate shelf form"
            class="min-h-[44px] min-w-[44px] rounded-xl text-stone-ink hover:bg-linen-100 dark:text-slate-300 dark:hover:bg-night-800 flex items-center justify-center shrink-0"
          >
            ${renderIcon('close', 'w-4 h-4')}
          </button>
        </div>

        <form id="generate-rotation-form" class="flex-1 overflow-y-auto p-5 space-y-3.5">
          <div
            data-preset-sheet-callout="true"
            class="rounded-xl bg-linen-100/80 dark:bg-night-800/70 border border-linen-200 dark:border-night-700 px-3.5 py-2.5 flex flex-col gap-1 text-xs"
          >
            <p class="w-full text-stone-ink dark:text-slate-300 leading-snug">
              ${escapeHtml(t(lang, 'rotations.presetPromptQuestion'))}
            </p>
            <div class="flex justify-end">
              <a
                href="#/presets"
                data-action="browse-presets-from-sheet"
                class="inline-flex items-center gap-1 font-semibold text-forest-700 dark:text-[#5ED3DA] hover:underline whitespace-nowrap"
              >
                <span>${escapeHtml(t(lang, 'rotations.browsePresetsCta'))} →</span>
              </a>
            </div>
          </div>

          <div>
            <label for="rot-title" class="block text-xs font-semibold text-forest-900 dark:text-slate-200 mb-1">
              Shelf Title
            </label>
            <div class="relative min-w-0">
              <input
                id="rot-title"
                name="title"
                type="text"
                placeholder="${escapeHtml(activeProfile.name)}’s Winter Reads"
                class="w-full h-12 pl-3.5 pr-9 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
              />
              ${renderInputClearButton({
                targetId: 'rot-title',
                value: '',
                label: 'Clear shelf title',
                lang,
              })}
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between gap-1.5 mb-1">
              <label for="rot-objective" class="text-xs font-semibold text-forest-900 dark:text-slate-200">
                Rotation Objective / Description
              </label>
              ${renderFieldInfoButton({ helpKey: 'objective', scope: 'gen-rot' })}
            </div>
            <div class="relative min-w-0">
              <input
                id="rot-objective"
                name="objective"
                type="text"
                placeholder="e.g., hardcover + winter & nature themes"
                class="w-full h-12 pl-3.5 pr-9 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
              />
              ${renderInputClearButton({
                targetId: 'rot-objective',
                value: '',
                label: 'Clear rotation objective',
                lang,
              })}
            </div>
            ${renderFieldInfoPanel({ helpKey: 'objective', scope: 'gen-rot' })}
          </div>

          <div>
            <label for="rot-tags" class="block text-xs font-semibold text-forest-900 dark:text-slate-200 mb-1">
              Topic Preferences (comma-separated)
            </label>
            <div class="relative min-w-0">
              <input
                id="rot-tags"
                name="preferredTags"
                type="text"
                value="${escapeHtml(activeProfile.favoriteTopics.join(', '))}"
                placeholder="animals, nature, bedtime"
                class="w-full h-12 pl-3.5 pr-9 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
              />
              ${renderInputClearButton({
                targetId: 'rot-tags',
                value: activeProfile.favoriteTopics.join(', '),
                label: 'Clear topic preferences',
                lang,
              })}
            </div>
          </div>

          <div class="space-y-1">
            <div class="grid grid-cols-3 gap-2.5">
              <div>
                <div class="flex items-center justify-between gap-1 mb-1">
                  <label for="rot-count" class="text-xs font-semibold text-forest-900 dark:text-slate-200">
                    Book Count
                  </label>
                  ${renderFieldInfoButton({ helpKey: 'bookCount', scope: 'gen-rot' })}
                </div>
                <input
                  id="rot-count"
                  name="count"
                  type="number"
                  min="1"
                  step="1"
                  value="${activeProfile.defaultRotationSize}"
                  class="w-full h-12 px-3 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm font-mono-tabular text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
                />
              </div>

              <div>
                <div class="flex items-center justify-between gap-1 mb-1">
                  <label for="rot-swap-days" class="text-xs font-semibold text-forest-900 dark:text-slate-200">
                    Swap Cycle (d)
                  </label>
                  ${renderFieldInfoButton({ helpKey: 'swapDays', scope: 'gen-rot' })}
                </div>
                <input
                  id="rot-swap-days"
                  name="swapDays"
                  type="number"
                  min="1"
                  max="90"
                  value="${activeProfile.cooldownDays || 14}"
                  class="w-full h-12 px-3 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm font-mono-tabular text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
                />
              </div>

              <div>
                <div class="flex items-center justify-between gap-1 mb-1">
                  <label for="rot-cooldown" class="text-xs font-semibold text-forest-900 dark:text-slate-200">
                    Cooldown (d)
                  </label>
                  ${renderFieldInfoButton({ helpKey: 'cooldownDays', scope: 'gen-rot' })}
                </div>
                <input
                  id="rot-cooldown"
                  name="cooldownDays"
                  type="number"
                  min="0"
                  max="90"
                  value="${activeProfile.cooldownDays}"
                  class="w-full h-12 px-3 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm font-mono-tabular text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
                />
              </div>
            </div>
            ${renderFieldInfoPanel({ helpKey: 'bookCount', scope: 'gen-rot' })}
            ${renderFieldInfoPanel({ helpKey: 'swapDays', scope: 'gen-rot' })}
            ${renderFieldInfoPanel({ helpKey: 'cooldownDays', scope: 'gen-rot' })}
          </div>

          <div class="space-y-1">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="rot-format" class="block text-xs font-semibold text-forest-900 dark:text-slate-200 mb-1">
                  Binding Filter
                </label>
                <select
                  id="rot-format"
                  name="requiredFormat"
                  class="w-full h-12 px-3.5 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
                >
                  <option value="any" selected>Any Binding</option>
                  <option value="hardcover">Hardcover Preferred</option>
                  <option value="board-book">Board Book Preferred</option>
                  <option value="paperback">Paperback Preferred</option>
                </select>
              </div>

              <div>
                <div class="flex items-center justify-between gap-1.5 mb-1">
                  <label for="rot-seed" class="text-xs font-semibold text-forest-900 dark:text-slate-200">
                    Deterministic Seed (optional)
                  </label>
                  ${renderFieldInfoButton({ helpKey: 'seed', scope: 'gen-rot' })}
                </div>
                <div class="relative min-w-0">
                  <input
                    id="rot-seed"
                    name="seed"
                    type="text"
                    placeholder="e.g., dec-holiday-01"
                    class="w-full h-12 pl-3.5 pr-9 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-xs font-mono-tabular text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
                  />
                  ${renderInputClearButton({
                    targetId: 'rot-seed',
                    value: '',
                    label: 'Clear seed',
                    lang,
                  })}
                </div>
              </div>
            </div>
            ${renderFieldInfoPanel({ helpKey: 'seed', scope: 'gen-rot' })}
          </div>

          <div>
            <div class="flex items-start justify-between gap-2 pt-1">
              <label class="flex items-start gap-2.5 text-xs text-forest-900 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  name="varietyMix"
                  checked
                  class="mt-0.5 h-4 w-4 rounded accent-[#1F6E75]"
                />
                <span>
                  <strong class="font-semibold">Enforce author &amp; topic variety</strong>
                  <span class="block text-stone-ink dark:text-slate-400">Prevents multiple books by the same author crowding one shelf.</span>
                </span>
              </label>
              ${renderFieldInfoButton({ helpKey: 'varietyMix', scope: 'gen-rot' })}
            </div>
            ${renderFieldInfoPanel({ helpKey: 'varietyMix', scope: 'gen-rot' })}
          </div>

          <div class="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              data-action="open-ai-rotation-curator"
              class="min-h-[42px] px-3.5 py-2 rounded-xl bg-forest-50 hover:bg-forest-100 text-forest-800 dark:bg-forest-950/60 dark:hover:bg-forest-900/60 dark:text-[#5ED3DA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              ${renderIcon('sparkles', 'w-3.5 h-3.5')}
              <span>Curate with AI instead</span>
            </button>
            <div class="flex items-center justify-end gap-2.5">
              <button
                type="button"
                data-action="close-generate-rotation-sheet"
                class="min-h-[46px] px-4 py-2 rounded-xl bg-linen-100 hover:bg-linen-200 dark:bg-night-800 dark:hover:bg-night-700 text-xs sm:text-sm font-semibold text-forest-900 dark:text-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="flex-1 sm:flex-initial min-h-[46px] px-5 py-2.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Generate Rotation List
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * Renders the searchable bottom-sheet dialog for Manual Book Replacement or Multi-Book Addition.
 * @param {{
 *   state: import('../../types/models.js').AppState,
 *   editorState: RotationEditorUiState,
 *   referenceDate?: Date | string | number
 * }} params
 * @returns {string}
 */
function renderRotationPickerModal({ state, editorState, referenceDate = new Date() }) {
  if (!editorState.modalMode || !editorState.rotationId) return '';

  const rotation = state.rotations.find((r) => r.id === editorState.rotationId);
  if (!rotation) return '';

  const profile =
    state.profiles.find((p) => p.id === rotation.profileId) || state.profiles[0];
  const bookMap = new Map(state.books.map((b) => [b.id, b]));
  const targetBook = editorState.targetBookId
    ? bookMap.get(editorState.targetBookId)
    : undefined;

  const isReplace = editorState.modalMode === 'replace';
  const showRotationHistory = state.settings.enableRotationHistoryInsights !== false;
  const pickerFreshnessFilter = editorState.freshnessFilter === 'unseen' ? 'unseen' : 'all';
  const nowIso =
    referenceDate instanceof Date
      ? referenceDate.toISOString()
      : typeof referenceDate === 'string'
        ? referenceDate
        : new Date(referenceDate).toISOString();

  const rankedCandidates = scoreEligibleBooks({
    books: state.books,
    profile,
    rules: { ...rotation.rules, requiredFormat: 'any' },
    excludeBookIds: rotation.bookIds,
    rotations: state.rotations,
    weights: state.settings?.matchingWeights,
    nowIso,
  }).sort((a, b) => b.baseScore - a.baseScore);

  const usageById = new Map();
  let unseenCount = 0;
  for (const { book } of rankedCandidates) {
    const usage = computeBookUsageSummary(book, {
      profiles: state.profiles,
      rotations: state.rotations,
      activeProfile: profile,
      activeRotation: rotation.status === 'active' ? rotation : null,
      cooldownDays: rotation.rules.cooldownDays ?? profile.cooldownDays,
      staleBookDays: state.settings.staleBookDays ?? 10,
      referenceDate,
    });
    usageById.set(book.id, usage);
    if (usage.neverRotated || usage.isLongUnseen) {
      unseenCount += 1;
    }
  }

  const q = editorState.searchQuery.trim().toLowerCase();
  const filteredCandidates = rankedCandidates.filter(({ book }) => {
    if (pickerFreshnessFilter === 'unseen') {
      const usage = usageById.get(book.id);
      if (!usage || (!usage.neverRotated && !usage.isLongUnseen)) {
        return false;
      }
    }
    if (!q) return true;
    const hay = `${book.title} ${book.authors.join(' ')} ${getBookTagSlugs(book).join(' ')} ${book.isbn13}`.toLowerCase();
    return hay.includes(q);
  });

  const selectedSet = new Set(editorState.selectedAddBookIds);

  const candidateRowsHtml =
    filteredCandidates.length > 0
      ? `
        <div class="divide-y divide-linen-200/80 dark:divide-night-800">
          ${filteredCandidates
            .map(({ book, inCooldown }) => {
              const checked = selectedSet.has(book.id);
              const usage = usageById.get(book.id);
              const recencySegment =
                showRotationHistory && usage
                  ? `${escapeHtml(usage.shortRecencyLabel)}${
                      usage.rotationCount > 0 ? ` · Rotated ${usage.rotationCount}×` : ''
                    } · ${usage.isReadByActiveProfile ? 'Read' : 'Unread'}${
                      usage.loved ? ' · Loved' : ''
                    }`
                  : inCooldown
                    ? 'Recent'
                    : 'Fresh';

              return `
                <div class="py-2.5 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2.5 min-w-0">
                    ${renderBookCover(book, 'xs', state.settings.coverAspectRatio)}
                    <div class="min-w-0">
                      <h4 class="font-display text-sm font-semibold text-forest-900 dark:text-white truncate">
                        ${escapeHtml(book.title)}
                      </h4>
                      <p class="text-xs text-stone-ink dark:text-slate-400 truncate">
                        ${escapeHtml(book.authors.join(', '))}
                      </p>
                      <p class="text-[11px] text-stone-ink dark:text-slate-400">
                        ${typeof book.ageMin === 'number' ? `${typeof book.ageMax !== 'number' || book.ageMax >= 99 ? `Ages ${book.ageMin}+` : `Ages ${book.ageMin}–${book.ageMax}`} · ` : ''}${escapeHtml(formatBookBinding(book.format))}
                      </p>
                      <p data-picker-usage-line="true" class="text-[11px] truncate ${
                        inCooldown
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-forest-700 dark:text-[#5ED3DA]'
                      }">
                        ${recencySegment}
                      </p>
                    </div>
                  </div>

                  ${
                    isReplace
                      ? `
                        <button
                          type="button"
                          data-action="confirm-manual-replace"
                          data-book-id="${escapeHtml(book.id)}"
                          class="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                        >
                          Select
                        </button>
                      `
                      : `
                        <button
                          type="button"
                          data-action="toggle-add-book-selection"
                          data-book-id="${escapeHtml(book.id)}"
                          aria-pressed="${checked ? 'true' : 'false'}"
                          class="min-h-[42px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                            checked
                              ? 'bg-forest-700 text-white'
                              : 'bg-linen-100 hover:bg-linen-200 dark:bg-night-800 dark:hover:bg-night-700 text-forest-900 dark:text-slate-200'
                          }"
                        >
                          ${checked ? `${renderIcon('check', 'w-3.5 h-3.5')} Selected` : 'Select'}
                        </button>
                      `
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : `
        <div class="py-8 text-center">
          <p class="text-sm font-medium text-forest-900 dark:text-slate-300">
            ${
              rankedCandidates.length === 0
                ? 'Every book in your family catalog is already on this rotation shelf.'
                : pickerFreshnessFilter === 'unseen' && !q
                  ? 'All off-shelf books were rotated recently — switch to All Off-Shelf to view them.'
                  : 'No off-shelf books match that search query.'
            }
          </p>
        </div>
      `;

  return `
    <div
      data-backdrop-action="close-rotation-modal"
      class="sheet-backdrop fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotation-picker-modal-title"
    >
      <div class="animate-sheet-up w-full max-w-xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 shadow-2xl overflow-hidden">
        <div class="w-10 h-1.5 bg-linen-200 dark:bg-night-700 rounded-full mx-auto mt-3 sm:hidden" aria-hidden="true"></div>

        <div class="px-5 pt-3 pb-3 border-b border-linen-200 dark:border-night-700 flex items-start justify-between gap-4">
          <div class="min-w-0">
            <h3 id="rotation-picker-modal-title" class="font-display text-lg font-bold text-forest-900 dark:text-white">
              ${
                isReplace
                  ? `Replace "${escapeHtml(targetBook?.title || 'Book')}"`
                  : `Add Books to "${escapeHtml(rotation.title)}"`
              }
            </h3>
            <p class="text-xs text-stone-ink dark:text-slate-400 mt-0.5">
              ${
                isReplace
                  ? `Ranked by fit & shelf freshness for ${escapeHtml(profile.name)} (${escapeHtml(
                      formatProfileAgeLabel(profile)
                    )}).`
                  : `Select catalog books below, or add random eligible picks.`
              }
            </p>
          </div>
          <button
            type="button"
            data-action="close-rotation-modal"
            class="min-h-[44px] min-w-[44px] rounded-xl text-stone-ink hover:bg-linen-100 dark:text-slate-300 dark:hover:bg-night-800 flex items-center justify-center shrink-0"
            aria-label="Close modal"
          >
            ${renderIcon('close', 'w-4 h-4')}
          </button>
        </div>

        <div class="px-5 pt-3 pb-3 border-b border-linen-200 dark:border-night-700 space-y-2.5">
          <div class="relative min-w-0">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-ink dark:text-slate-400 pointer-events-none">
              ${renderIcon('search', 'w-4 h-4')}
            </span>
            <input
              id="rotation-modal-search-input"
              type="search"
              aria-label="Filter available off-shelf books"
              value="${escapeHtml(editorState.searchQuery)}"
              placeholder="Filter available books by title, author, or topic…"
              class="w-full h-12 pl-10 pr-9 rounded-xl bg-linen-50 dark:bg-night-950 border border-linen-200 dark:border-night-700 text-base sm:text-sm text-forest-900 dark:text-white focus:outline-2 focus:outline-forest-700"
            />
            ${renderInputClearButton({
              targetId: 'rotation-modal-search-input',
              value: editorState.searchQuery,
              label: 'Clear book filter',
            })}
          </div>

          ${
            showRotationHistory && rankedCandidates.length > 0
              ? `
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div role="group" aria-label="Filter off-shelf candidates by freshness" class="inline-flex items-center p-0.5 rounded-xl bg-linen-100 dark:bg-night-950 border border-linen-200 dark:border-night-700">
                    <button
                      type="button"
                      data-action="set-picker-freshness-filter"
                      data-freshness-filter="all"
                      aria-pressed="${pickerFreshnessFilter === 'all' ? 'true' : 'false'}"
                      class="h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        pickerFreshnessFilter === 'all'
                          ? 'bg-ivory dark:bg-night-800 text-forest-900 dark:text-white shadow-2xs'
                          : 'text-stone-ink dark:text-slate-400 hover:text-forest-900 dark:hover:text-white'
                      }"
                    >
                      All Off-Shelf (${rankedCandidates.length})
                    </button>
                    <button
                      type="button"
                      data-action="set-picker-freshness-filter"
                      data-freshness-filter="unseen"
                      aria-pressed="${pickerFreshnessFilter === 'unseen' ? 'true' : 'false'}"
                      class="h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        pickerFreshnessFilter === 'unseen'
                          ? 'bg-ivory dark:bg-night-800 text-forest-900 dark:text-white shadow-2xs'
                          : 'text-stone-ink dark:text-slate-400 hover:text-forest-900 dark:hover:text-white'
                      }"
                    >
                      Long Unseen (${unseenCount})
                    </button>
                  </div>
                </div>
              `
              : ''
          }

          ${
            !isReplace && rankedCandidates.length > 0
              ? `
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs text-stone-ink dark:text-slate-400">
                    Quick random (${rankedCandidates.length} available):
                  </span>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      data-action="add-random-books"
                      data-rotation-id="${escapeHtml(rotation.id)}"
                      data-count="1"
                      class="min-h-[38px] px-3 py-1 rounded-xl bg-linen-100 hover:bg-linen-200 dark:bg-night-800 dark:hover:bg-night-700 text-xs font-semibold text-forest-900 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      ${renderIcon('shuffle', 'w-3.5 h-3.5')}
                      +1 Random
                    </button>
                    ${
                      rankedCandidates.length >= 2
                        ? `
                          <button
                            type="button"
                            data-action="add-random-books"
                            data-rotation-id="${escapeHtml(rotation.id)}"
                            data-count="2"
                            class="min-h-[38px] px-3 py-1 rounded-xl bg-linen-100 hover:bg-linen-200 dark:bg-night-800 dark:hover:bg-night-700 text-xs font-semibold text-forest-900 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            ${renderIcon('shuffle', 'w-3.5 h-3.5')}
                            +2 Random
                          </button>
                        `
                        : ''
                    }
                  </div>
                </div>
              `
              : ''
          }
        </div>

        <div class="px-5 py-2 overflow-y-auto flex-1">
          ${candidateRowsHtml}
        </div>

        ${
          !isReplace
            ? `
              <div class="p-4 border-t border-linen-200 dark:border-night-700 bg-linen-50/80 dark:bg-night-950/60 flex items-center justify-between gap-3">
                <span class="text-xs font-medium text-stone-ink dark:text-slate-300 font-mono-tabular">
                  ${selectedSet.size} selected
                </span>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    data-action="close-rotation-modal"
                    class="min-h-[42px] px-4 py-2 rounded-xl bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs font-semibold text-forest-900 dark:text-slate-300 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-action="confirm-manual-add-books"
                    ${selectedSet.size === 0 ? 'disabled' : ''}
                    class="min-h-[42px] px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Add Selected (${selectedSet.size})
                  </button>
                </div>
              </div>
            `
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * Renders a single rotation section:
 * - Default mode (`!isEditing`): Brief summary + clean book covers ONLY (zero nested boxes)
 * - Edit mode (`isEditing`): 1-per-row on mobile (`grid-cols-1`) and multi-column on wider screens
 *   (`md:grid-cols-2 xl:grid-cols-3`) with rich book metadata (cover, title, author, age range,
 *   binding format, reading stage, and topic tags) alongside the 4 icon-only controls (`check`, `shuffle`, `replace`, `close`)
 * @param {{
 *   rot: import('../../types/models.js').RotationList,
 *   bookMap: Map<string, import('../../types/models.js').Book>,
 *   profiles: import('../../types/models.js').ChildProfile[],
 *   allRotations: import('../../types/models.js').RotationList[],
 *   totalCatalogCount: number,
 *   isEditing: boolean,
 *   coverAspectRatio: import('../../types/models.js').CoverAspectRatio,
 *   activeProfile: import('../../types/models.js').ChildProfile,
 *   showRotationHistory: boolean,
 *   showStaleSpotlight: boolean,
 *   staleBookDays: number,
 *   referenceDate: Date | string | number
 * }} params
 * @returns {string}
 */
function renderRotationSection({
  rot,
  bookMap,
  profiles,
  allRotations,
  totalCatalogCount,
  isEditing,
  coverAspectRatio,
  activeProfile,
  showRotationHistory,
  showStaleSpotlight,
  staleBookDays,
  referenceDate,
}) {
  const books = rot.bookIds
    .map((id) => bookMap.get(id))
    .filter(/** @returns {b is import('../../types/models.js').Book} */ (b) => Boolean(b));
  const completedSet = new Set(rot.completedBookIds);
  const isActive = rot.status === 'active';
  const hasOffShelfBooks = totalCatalogCount > books.length;
  const schedule = computeRotationSchedule(rot, activeProfile, referenceDate);
  const descRows = computeDescriptionRows(rot.rules.objective);
  const currentSwapDays =
    rot.rules.swapDays ?? rot.rules.cooldownDays ?? activeProfile.cooldownDays ?? 14;
  const currentCooldownDays = rot.rules.cooldownDays ?? activeProfile.cooldownDays ?? 14;
  const currentTargetCount = rot.rules.count ?? Math.max(1, books.length);
  const currentFormat = rot.rules.requiredFormat || 'any';
  const currentTags = Array.isArray(rot.rules.preferredTags)
    ? rot.rules.preferredTags.join(', ')
    : '';
  const currentSeed = rot.rules.seed || '';
  const currentVarietyMix = rot.rules.varietyMix !== false;
  const editHelpScope = `edit-${rot.id}`;

  const coversAreaHtml = isEditing
    ? `
      <!-- Rich 1-Row-Per-Book Mobile / Multi-Column Tablet & Desktop Edit Cards -->
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
        ${books
          .map((book) => {
            const isRead = completedSet.has(book.id);
            const canRemove = books.length > 1;
            const bookSlugs = getBookTagSlugs(book);
            const topicsLabel =
              bookSlugs.length > 0 ? bookSlugs.slice(0, 4).join(' · ') : 'general';
            const ownerBadgesHtml = renderOwnerBadgesStrip(book, profiles);
            const usage = computeBookUsageSummary(book, {
              profiles,
              rotations: allRotations,
              activeProfile,
              activeRotation: isActive ? rot : null,
              cooldownDays: currentCooldownDays,
              staleBookDays,
              referenceDate,
            });
            const slotUsageHtml =
              isActive && usage.isStaleUnreadOnShelf && showStaleSpotlight
                ? `<p data-rotation-slot-usage="true" class="text-[11px] font-medium text-amber-800 dark:text-amber-300 truncate mt-0.5">Sitting unread ${usage.daysOnActiveShelf}d on shelf · Ready to read or swap</p>`
                : showRotationHistory
                  ? `<p data-rotation-slot-usage="true" class="text-[11px] text-stone-ink dark:text-slate-400 truncate mt-0.5">${escapeHtml(
                      usage.shortRecencyLabel
                    )}${usage.rotationCount > 0 ? ` · Rotated ${usage.rotationCount}×` : ''}</p>`
                  : '';

            return `
              <article data-book-card="${escapeHtml(rot.id)}-${escapeHtml(book.id)}" class="rounded-2xl bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-800 p-3 flex flex-col justify-between gap-2.5 min-w-0">
                <div class="flex items-start gap-3 min-w-0">
                  <div class="relative shrink-0">
                    <button
                      type="button"
                      data-action="inspect-book"
                      data-rotation-id="${escapeHtml(rot.id)}"
                      data-book-id="${escapeHtml(book.id)}"
                      aria-label="Inspect ${escapeHtml(book.title)}"
                      class="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700 transition-transform active:scale-95"
                    >
                      ${renderBookCover(book, 'sm', coverAspectRatio)}
                    </button>
                    ${
                      ownerBadgesHtml
                        ? `<div class="pointer-events-none absolute -bottom-1 -right-1 z-20">${ownerBadgesHtml}</div>`
                        : ''
                    }
                  </div>

                  <div class="min-w-0 flex-1">
                    <button
                      type="button"
                      data-action="inspect-book"
                      data-rotation-id="${escapeHtml(rot.id)}"
                      data-book-id="${escapeHtml(book.id)}"
                      class="text-left block w-full focus-visible:outline-2 focus-visible:outline-forest-700 rounded"
                    >
                      <h3 class="font-display text-sm font-bold text-forest-900 dark:text-white leading-snug line-clamp-2 ${
                        isRead ? 'line-through opacity-70' : ''
                      }">
                        ${escapeHtml(book.title)}
                      </h3>
                      <p class="text-xs text-stone-ink dark:text-slate-300 truncate mt-0.5">
                        ${escapeHtml(book.authors.join(', '))}
                      </p>
                    </button>

                    <p class="text-[11px] text-stone-ink dark:text-slate-400 mt-1">
                      ${typeof book.ageMin === 'number' ? `${typeof book.ageMax !== 'number' || book.ageMax >= 99 ? `Ages ${book.ageMin}+` : `Ages ${book.ageMin}–${book.ageMax}`} · ` : ''}${escapeHtml(
                        formatBookBinding(book.format)
                      )} · ${escapeHtml(formatReadingStage(book.readingStage))}${
                        book.pageCount ? ` · ${book.pageCount} pp` : ''
                      }
                    </p>
                    <p class="text-[11px] text-forest-700 dark:text-[#5ED3DA] truncate mt-0.5">
                      Topics: ${escapeHtml(topicsLabel)}
                    </p>
                    ${slotUsageHtml}
                  </div>
                </div>

                <!-- 4-Icon Slot Control Strip: Read, Random Swap, Manual Replace, Remove (x) -->
                <div class="grid grid-cols-4 gap-1.5 pt-2 border-t border-linen-200/70 dark:border-night-800">
                  <button
                    type="button"
                    data-action="toggle-rotation-read"
                    data-rotation-id="${escapeHtml(rot.id)}"
                    data-book-id="${escapeHtml(book.id)}"
                    aria-pressed="${isRead ? 'true' : 'false'}"
                    aria-label="${isRead ? `Mark ${escapeHtml(book.title)} unread` : `Mark ${escapeHtml(book.title)} read`}"
                    title="${isRead ? 'Read' : 'Mark Read'}"
                    class="min-h-[42px] rounded-xl transition-colors flex items-center justify-center ${
                      isRead
                        ? 'bg-forest-700 text-white dark:bg-[#5ED3DA] dark:text-night-950'
                        : 'bg-linen-50 hover:bg-linen-100 text-stone-ink dark:bg-night-950 dark:hover:bg-night-800 dark:text-slate-300 border border-linen-200 dark:border-night-700'
                    }"
                  >
                    ${renderIcon('check', 'w-4 h-4')}
                  </button>

                  <button
                    type="button"
                    data-action="replace-book-random"
                    data-rotation-id="${escapeHtml(rot.id)}"
                    data-book-id="${escapeHtml(book.id)}"
                    ${!hasOffShelfBooks ? 'disabled title="No off-shelf books available"' : 'title="Swap with random eligible book"'}
                    aria-label="Swap ${escapeHtml(book.title)} randomly"
                    class="min-h-[42px] rounded-xl bg-linen-50 hover:bg-linen-100 disabled:opacity-40 dark:bg-night-950 dark:hover:bg-night-800 border border-linen-200 dark:border-night-700 text-forest-900 dark:text-slate-200 transition-colors flex items-center justify-center"
                  >
                    ${renderIcon('shuffle', 'w-4 h-4')}
                  </button>

                  <button
                    type="button"
                    data-action="open-manual-replace-modal"
                    data-rotation-id="${escapeHtml(rot.id)}"
                    data-book-id="${escapeHtml(book.id)}"
                    ${!hasOffShelfBooks ? 'disabled title="No off-shelf books available"' : 'title="Replace manually from catalog"'}
                    aria-label="Replace ${escapeHtml(book.title)} manually"
                    class="min-h-[42px] rounded-xl bg-linen-50 hover:bg-linen-100 disabled:opacity-40 dark:bg-night-950 dark:hover:bg-night-800 border border-linen-200 dark:border-night-700 text-forest-900 dark:text-slate-200 transition-colors flex items-center justify-center"
                  >
                    ${renderIcon('replace', 'w-4 h-4')}
                  </button>

                  <button
                    type="button"
                    data-action="remove-rotation-book"
                    data-rotation-id="${escapeHtml(rot.id)}"
                    data-book-id="${escapeHtml(book.id)}"
                    ${!canRemove ? 'disabled title="At least one book required"' : `title="Remove from shelf"`}
                    aria-label="Remove ${escapeHtml(book.title)} from shelf"
                    class="min-h-[42px] rounded-xl bg-linen-50 hover:bg-rose-50 disabled:opacity-35 dark:bg-night-950 dark:hover:bg-rose-950/40 border border-linen-200 dark:border-night-700 text-stone-ink hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-300 transition-colors flex items-center justify-center"
                  >
                    ${renderIcon('close', 'w-4 h-4')}
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>

      <!-- Unboxed Edit Toolbar: Add Books + Delete Shelf -->
      <div class="pt-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-action="add-random-books"
            data-rotation-id="${escapeHtml(rot.id)}"
            data-count="1"
            ${!hasOffShelfBooks ? 'disabled' : ''}
            class="min-h-[40px] px-3 py-1.5 rounded-xl bg-linen-100 hover:bg-linen-200 disabled:opacity-45 dark:bg-night-800 dark:hover:bg-night-700 text-xs font-semibold text-forest-900 dark:text-slate-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            ${renderIcon('shuffle', 'w-3.5 h-3.5')}
            +1 Random
          </button>
          <button
            type="button"
            data-action="open-add-books-modal"
            data-rotation-id="${escapeHtml(rot.id)}"
            ${!hasOffShelfBooks ? 'disabled' : ''}
            class="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-45 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            ${renderIcon('plus', 'w-3.5 h-3.5')}
            Add Books
          </button>
        </div>

        <button
          type="button"
          data-action="delete-rotation"
          data-rotation-id="${escapeHtml(rot.id)}"
          aria-label="Delete rotation ${escapeHtml(rot.title)}"
          class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          ${renderIcon('trash', 'w-3.5 h-3.5')}
          Delete Shelf
        </button>
      </div>
    `
    : `
      <!-- Compact Cover-Only Strip -->
      <div class="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2.5 sm:gap-3 pt-0.5">
        ${books
          .map((book) => {
            const isRead = completedSet.has(book.id);
            return `
              <div data-book-card="${escapeHtml(rot.id)}-${escapeHtml(book.id)}" class="relative min-w-0">
                <button
                  type="button"
                  data-action="inspect-book"
                  data-rotation-id="${escapeHtml(rot.id)}"
                  data-book-id="${escapeHtml(book.id)}"
                  aria-label="Inspect ${escapeHtml(book.title)}"
                  class="block w-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700 transition-transform active:scale-[0.98]"
                >
                  ${renderBookCover(book, 'grid', coverAspectRatio)}
                </button>
                ${
                  isRead
                    ? `
                      <span
                        data-cover-slot="rotation-state"
                        class="pointer-events-none absolute bottom-1.5 left-1.5 z-20 w-5 h-5 rounded-full bg-forest-900 border border-ivory text-white dark:bg-[#5ED3DA] dark:border-night-950 dark:text-night-950 flex items-center justify-center shadow-xs"
                        aria-hidden="true"
                      >
                        ${renderIcon('check', 'w-3 h-3')}
                      </span>
                    `
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;

  const scheduleLineHtml = `
    <p
      data-rotation-schedule="${isActive ? 'active' : 'saved'}"
      class="text-[11px] font-mono-tabular mt-0.5 truncate ${
        isActive && schedule.isDue
          ? 'font-semibold text-amber-800 dark:text-amber-300'
          : isActive && schedule.isDueSoon
            ? 'font-medium text-espresso-800 dark:text-[#5ED3DA]'
            : 'text-stone-ink dark:text-slate-400'
      }"
    >${escapeHtml(isActive ? schedule.activeScheduleLine : schedule.savedScheduleLine)}</p>
  `;

  return `
    <section class="py-4 first:pt-1 border-b border-linen-200/90 dark:border-night-800 last:border-b-0 space-y-3">
      <div class="space-y-1.5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-ink dark:text-slate-400">
              <span class="${
                isActive
                  ? 'font-bold text-espresso-800 dark:text-[#5ED3DA]'
                  : 'font-medium'
              }">${isActive ? 'Active' : 'Saved'}</span>
              <span aria-hidden="true">·</span>
              <span class="font-mono-tabular">${completedSet.size}/${books.length} read</span>
              <span aria-hidden="true">·</span>
              <span class="font-mono-tabular">${books.length} ${books.length === 1 ? 'book' : 'books'}</span>
            </div>

            ${
              !isEditing
                ? `
                  <h2 class="font-display text-lg font-bold text-forest-900 dark:text-white leading-snug truncate mt-0.5">
                    ${escapeHtml(rot.title)}
                  </h2>
                  ${scheduleLineHtml}
                  ${
                    rot.rules.objective
                      ? `<p
                          data-rotation-description="${escapeHtml(rot.id)}"
                          class="text-xs text-stone-ink dark:text-slate-400 truncate mt-0.5"
                        >${escapeHtml(rot.rules.objective)}</p>`
                      : ''
                  }
                `
                : `${scheduleLineHtml}`
            }
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            ${
              !isActive
                ? `
                  <button
                    type="button"
                    data-action="activate-rotation"
                    data-rotation-id="${escapeHtml(rot.id)}"
                    class="min-h-[44px] px-3 py-1.5 rounded-xl bg-linen-100 hover:bg-linen-200 dark:bg-night-800 dark:hover:bg-night-700 text-xs font-semibold text-forest-900 dark:text-white transition-colors whitespace-nowrap"
                  >
                    Activate
                  </button>
                `
                : ''
            }
            <button
              type="button"
              data-action="toggle-edit-rotation"
              data-rotation-id="${escapeHtml(rot.id)}"
              aria-pressed="${isEditing ? 'true' : 'false'}"
              aria-label="${isEditing ? `Finish editing ${escapeHtml(rot.title)}` : `Edit ${escapeHtml(rot.title)}`}"
              class="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isEditing
                  ? 'bg-forest-700 text-white dark:bg-[#5ED3DA] dark:text-night-950'
                  : 'bg-ivory hover:bg-linen-100 dark:bg-night-900 dark:hover:bg-night-800 border border-linen-200 dark:border-night-700 text-forest-900 dark:text-slate-200'
              }"
            >
              ${renderIcon(isEditing ? 'check' : 'edit', 'w-3.5 h-3.5')}
              <span>${isEditing ? 'Done' : 'Edit'}</span>
            </button>
          </div>
        </div>

        ${
          isEditing
            ? `
              <form
                data-form="edit-rotation-details"
                data-rotation-id="${escapeHtml(rot.id)}"
                data-compact-edit="true"
                class="space-y-2 w-full pt-1"
              >
                <div class="relative min-w-0">
                  <input
                    id="edit-rot-title-${escapeHtml(rot.id)}"
                    name="title"
                    type="text"
                    required
                    aria-label="Rotation name"
                    value="${escapeHtml(rot.title)}"
                    placeholder="Rotation name"
                    class="w-full h-9 pl-2.5 pr-8 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 font-display text-lg font-bold text-forest-900 dark:text-white leading-snug focus:outline-2 focus:outline-forest-700"
                  />
                  ${renderInputClearButton({
                    targetId: `edit-rot-title-${rot.id}`,
                    value: rot.title,
                    label: 'Clear rotation name',
                    compact: true,
                  })}
                </div>

                <textarea
                  id="edit-rot-desc-${escapeHtml(rot.id)}"
                  name="description"
                  rows="${descRows}"
                  data-auto-resize="true"
                  aria-label="Rotation description"
                  placeholder="Description or theme note (optional)…"
                  class="w-full px-2.5 py-1.5 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 font-sans text-xs leading-relaxed text-stone-ink dark:text-slate-300 resize-y focus:outline-2 focus:outline-forest-700"
                >${escapeHtml(rot.rules.objective || '')}</textarea>

                <div class="space-y-1 pt-0.5">
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <div class="flex items-center justify-between gap-1 mb-0.5">
                        <label for="edit-rot-swap-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Swap cycle (d)
                        </label>
                        ${renderFieldInfoButton({ helpKey: 'swapDays', scope: editHelpScope })}
                      </div>
                      <input
                        id="edit-rot-swap-${escapeHtml(rot.id)}"
                        name="swapDays"
                        type="number"
                        min="1"
                        max="90"
                        value="${escapeHtml(currentSwapDays)}"
                        class="w-full h-8 px-2.5 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs font-mono-tabular text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                      />
                    </div>

                    <div>
                      <div class="flex items-center justify-between gap-1 mb-0.5">
                        <label for="edit-rot-cooldown-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Cooldown (d)
                        </label>
                        ${renderFieldInfoButton({ helpKey: 'cooldownDays', scope: editHelpScope })}
                      </div>
                      <input
                        id="edit-rot-cooldown-${escapeHtml(rot.id)}"
                        name="cooldownDays"
                        type="number"
                        min="0"
                        max="90"
                        value="${escapeHtml(currentCooldownDays)}"
                        class="w-full h-8 px-2.5 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs font-mono-tabular text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                      />
                    </div>

                    <div>
                      <div class="flex items-center justify-between gap-1 mb-0.5">
                        <label for="edit-rot-count-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Target books
                        </label>
                        ${renderFieldInfoButton({ helpKey: 'bookCount', scope: editHelpScope })}
                      </div>
                      <input
                        id="edit-rot-count-${escapeHtml(rot.id)}"
                        name="count"
                        type="number"
                        min="1"
                        step="1"
                        value="${escapeHtml(currentTargetCount)}"
                        class="w-full h-8 px-2.5 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs font-mono-tabular text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                      />
                    </div>

                    <div>
                      <div class="flex items-center h-5 mb-0.5">
                        <label for="edit-rot-format-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Binding
                        </label>
                      </div>
                      <select
                        id="edit-rot-format-${escapeHtml(rot.id)}"
                        name="requiredFormat"
                        class="w-full h-8 pl-2.5 pr-7 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                      >
                        <option value="any" ${currentFormat === 'any' ? 'selected' : ''}>Any binding</option>
                        <option value="hardcover" ${currentFormat === 'hardcover' ? 'selected' : ''}>Hardcover</option>
                        <option value="board-book" ${currentFormat === 'board-book' ? 'selected' : ''}>Board book</option>
                        <option value="paperback" ${currentFormat === 'paperback' ? 'selected' : ''}>Paperback</option>
                      </select>
                    </div>
                  </div>
                  ${renderFieldInfoPanel({ helpKey: 'swapDays', scope: editHelpScope })}
                  ${renderFieldInfoPanel({ helpKey: 'cooldownDays', scope: editHelpScope })}
                  ${renderFieldInfoPanel({ helpKey: 'bookCount', scope: editHelpScope })}
                </div>

                <div class="space-y-1">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <div class="flex items-center h-5 mb-0.5">
                        <label for="edit-rot-tags-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Topics (comma-separated)
                        </label>
                      </div>
                      <div class="relative min-w-0">
                        <input
                          id="edit-rot-tags-${escapeHtml(rot.id)}"
                          name="preferredTags"
                          type="text"
                          value="${escapeHtml(currentTags)}"
                          placeholder="bedtime, animals, winter"
                          class="w-full h-8 pl-2.5 pr-8 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                        />
                        ${renderInputClearButton({
                          targetId: `edit-rot-tags-${rot.id}`,
                          value: currentTags,
                          label: 'Clear topics',
                          compact: true,
                        })}
                      </div>
                    </div>

                    <div>
                      <div class="flex items-center justify-between gap-1 mb-0.5">
                        <label for="edit-rot-seed-${escapeHtml(rot.id)}" class="text-[11px] font-medium text-stone-ink dark:text-slate-400">
                          Seed (optional)
                        </label>
                        ${renderFieldInfoButton({ helpKey: 'seed', scope: editHelpScope })}
                      </div>
                      <div class="relative min-w-0">
                        <input
                          id="edit-rot-seed-${escapeHtml(rot.id)}"
                          name="seed"
                          type="text"
                          value="${escapeHtml(currentSeed)}"
                          placeholder="Auto"
                          class="w-full h-8 pl-2.5 pr-8 rounded-lg bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-700 text-xs font-mono-tabular text-forest-900 dark:text-slate-200 focus:outline-2 focus:outline-forest-700"
                        />
                        ${renderInputClearButton({
                          targetId: `edit-rot-seed-${rot.id}`,
                          value: currentSeed,
                          label: 'Clear seed',
                          compact: true,
                        })}
                      </div>
                    </div>
                  </div>
                  ${renderFieldInfoPanel({ helpKey: 'seed', scope: editHelpScope })}
                </div>

                <div>
                  <div class="inline-flex items-center gap-1.5 pt-0.5">
                    <label class="inline-flex items-center gap-2 text-xs text-stone-ink dark:text-slate-300 cursor-pointer select-none">
                      <input
                        id="edit-rot-variety-${escapeHtml(rot.id)}"
                        type="checkbox"
                        name="varietyMix"
                        ${currentVarietyMix ? 'checked' : ''}
                        class="h-3.5 w-3.5 rounded accent-[#1F6E75]"
                      />
                      <span>Balance author &amp; topic variety</span>
                    </label>
                    ${renderFieldInfoButton({ helpKey: 'varietyMix', scope: editHelpScope })}
                  </div>
                  ${renderFieldInfoPanel({ helpKey: 'varietyMix', scope: editHelpScope })}
                </div>
              </form>
            `
            : ''
        }
      </div>

      ${coversAreaHtml}
    </section>
  `;
}

/**
 * Renders the Book Rotations view with compact cover-only rows, per-rotation Edit toggle,
 * and `+` generator bottom sheet trigger.
 * @param {{
 *   state: import('../../types/models.js').AppState,
 *   editorState: RotationEditorUiState,
 *   inspectedBookId?: string | null,
 *   inspectedRotationId?: string | null,
 *   inspectorUiState?: import('../../ui/components/book-inspector-modal.js').BookInspectorUiState,
 *   dismissedSwapReminderKeys?: string[],
 *   dismissedPresetAlertKeys?: string[],
 *   dismissedStaleSpotlightKeys?: string[],
 *   referenceDate?: Date | string | number
 * }} params
 * @returns {string}
 */
export function renderRotationsView({
  state,
  editorState,
  inspectedBookId = null,
  inspectedRotationId = null,
  inspectorUiState,
  dismissedSwapReminderKeys = [],
  dismissedPresetAlertKeys = [],
  dismissedStaleSpotlightKeys = [],
  referenceDate = new Date(),
}) {
  const activeProfile =
    state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0];

  const profileRotations = state.rotations.filter((r) => r.profileId === activeProfile.id);
  const activeRotation = profileRotations.find((r) => r.status === 'active') || null;
  const activeSchedule = activeRotation
    ? computeRotationSchedule(activeRotation, activeProfile, referenceDate)
    : null;
  const swapDayAlertHtml = renderSwapDayAlertBanner({
    rotation: activeRotation,
    profile: activeProfile,
    schedule: activeSchedule,
    dismissedReminderKeys: dismissedSwapReminderKeys,
  });
  const presetStartAlertHtml = renderPresetStartDateAlertBanner({
    presets: getAllRotationPresets(state),
    activeProfile,
    activeRotation,
    profileRotations,
    dismissedAlertKeys: dismissedPresetAlertKeys,
    daysBefore: state.settings.presetAlertDaysBefore ?? 2,
    daysAfter: state.settings.presetAlertDaysAfter ?? 5,
    referenceDate,
    showBrowseLink: true,
  });
  const staleSpotlightAlertHtml = renderStaleBooksSpotlightBanner({
    rotation: activeRotation,
    profile: activeProfile,
    books: state.books,
    staleBookDays: state.settings.staleBookDays ?? 10,
    enabled: state.settings.enableStaleBookSpotlight !== false,
    dismissedStaleKeys: dismissedStaleSpotlightKeys,
    referenceDate,
  });

  const bookMap = new Map(state.books.map((b) => [b.id, b]));
  const ageLabel = formatProfileAgeLabel(activeProfile);
  const coverAspectRatio = state.settings.coverAspectRatio;
  const dynamicTint = state.settings.dynamicCoverTint !== false;
  const showRotationHistory = state.settings.enableRotationHistoryInsights !== false;
  const showStaleSpotlight = state.settings.enableStaleBookSpotlight !== false;
  const staleBookDays = state.settings.staleBookDays ?? 10;
  const rotatableCatalogCount = state.books.filter((b) => isBookRotatable(b)).length;

  const rotationsListHtml =
    profileRotations.length > 0
      ? `
        <div>
          ${profileRotations
            .map((rot) =>
              renderRotationSection({
                rot,
                bookMap,
                profiles: state.profiles,
                allRotations: state.rotations,
                totalCatalogCount: rotatableCatalogCount,
                isEditing: editorState.editingRotationId === rot.id,
                coverAspectRatio,
                activeProfile,
                showRotationHistory,
                showStaleSpotlight,
                staleBookDays,
                referenceDate,
              })
            )
            .join('')}
        </div>
      `
      : `
        <div class="rounded-2xl bg-ivory dark:bg-night-900 border border-linen-200 dark:border-night-800 p-6 text-center">
          <p class="text-sm font-semibold text-forest-900 dark:text-white">
            No rotations saved for ${escapeHtml(activeProfile.name)} yet
          </p>
          <p class="text-xs text-stone-ink dark:text-slate-400 mt-1">
            Tap the + button to generate ${escapeHtml(activeProfile.name)}’s first curated book shelf.
          </p>
          <div class="mt-4 flex justify-center">
            <button
              type="button"
              data-action="open-generate-rotation-sheet"
              class="min-h-[44px] px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              ${renderIcon('plus', 'w-4 h-4')}
              New Rotation Shelf
            </button>
          </div>
        </div>
      `;

  const inspectedBook = inspectedBookId ? bookMap.get(inspectedBookId) : null;
  const inspectedRotation = inspectedRotationId
    ? profileRotations.find((r) => r.id === inspectedRotationId) || null
    : null;
  const swapTargetRot = inspectedRotation || activeRotation;
  const canSwapInActiveRotation = swapTargetRot
    ? rotatableCatalogCount > swapTargetRot.bookIds.length
    : false;

  const lang = normalizeLanguage(state.settings?.language);
  return `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-3 pb-2 border-b border-linen-200/90 dark:border-night-800">
        <div>
          <p class="text-[11px] font-semibold text-espresso-800 dark:text-[#5ED3DA]">
            ${escapeHtml(activeProfile.name)} · ${escapeHtml(ageLabel)}
          </p>
          <h1 class="font-display text-xl sm:text-2xl font-bold text-forest-900 dark:text-white leading-tight">
            ${escapeHtml(lang === 'en' ? 'Book Rotations' : t(lang, 'nav.rotations'))}
          </h1>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-action="open-ai-rotation-curator"
            title="Ask AI to curate a rotation shelf from your library"
            class="min-h-[44px] px-3 py-2 rounded-2xl bg-forest-50 hover:bg-forest-100 text-forest-900 border border-forest-700/30 dark:bg-forest-950/60 dark:hover:bg-forest-900/60 dark:text-[#5ED3DA] dark:border-[#5ED3DA]/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            ${renderIcon('sparkles', 'w-4 h-4 text-forest-700 dark:text-[#5ED3DA]')}
            <span>AI Curator</span>
          </button>

          <a
            href="#/presets"
            data-presets-link="true"
            class="min-h-[44px] px-3 py-2 rounded-2xl bg-ivory hover:bg-linen-100 dark:bg-night-900 dark:hover:bg-night-800 border border-linen-200 dark:border-night-700 text-forest-900 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>${escapeHtml(t(lang, 'nav.presets'))}</span>
          </a>

          <button
            type="button"
            data-action="open-generate-rotation-sheet"
            aria-label="Generate new rotation shelf"
            title="Generate new rotation shelf"
            class="min-h-[44px] min-w-[44px] px-3 rounded-2xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors shrink-0"
          >
            ${renderIcon('plus', 'w-5 h-5')}
            <span class="hidden sm:inline">${escapeHtml(t(lang, 'rotations.newShelf'))}</span>
          </button>
        </div>
      </div>

      ${presetStartAlertHtml}
      ${swapDayAlertHtml}
      ${staleSpotlightAlertHtml}
      ${rotationsListHtml}

      ${renderGenerateRotationSheet({
        activeProfile,
        isOpen: Boolean(editorState.isGeneratorOpen),
        lang,
      })}
      ${renderRotationPickerModal({ state, editorState, referenceDate })}
      ${renderBookInspectorModal({
        book: inspectedBook,
        profiles: state.profiles,
        rotations: state.rotations,
        activeProfile,
        activeRotation,
        inspectedRotation,
        canSwapInActiveRotation,
        coverAspectRatio,
        dynamicCoverTint: dynamicTint,
        showRotationHistory,
        staleBookDays,
        referenceDate,
        inspectorUiState,
      })}
    </div>
  `;
}
