/**
 * @fileoverview Observable application state store with domain actions, Phase 4 Rotation Engine,
 * Phase 5 Tagging & Optional AI Enrichment integration, and theme synchronization.
 */

import {
  computeAgeFromBirthDate,
  createId,
  formatCollectionStatus,
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  humanizeTagSlug,
  inferReadingStageFromAge,
  isBookLovedForProfile,
  isBookRotatable,
  mergeStructuredBookTags,
  normalizeBirthDate,
  normalizeBookCondition,
  normalizeBookLanguage,
  normalizeBookSeries,
  normalizeBookSubjectList,
  normalizeBookTag,
  normalizeBookTags,
  normalizeCollectionStatus,
  normalizeIsbn,
  normalizeLovedByProfileIds,
  normalizeOpenLibraryWorkKey,
  normalizeOwnersList,
  normalizeTagSlugValue,
  normalizeWikidataQid,
  syncTargetAgeRange,
} from '../types/models.js';
import {
  clearAuxiliaryLocalStorageKeys,
  clearQaUserSnapshot,
  createEmptyOnboardingState,
  createSafeDefaultSettings,
  deleteBookAudioBlob,
  isValidAppState,
  loadQaUserSnapshot,
  migrateState,
  resolveNotificationDedupeKey,
  saveBookAudioBlob,
  saveQaUserSnapshot,
} from './storage.js';
import {
  candidateToBook,
  cleanBookDescription,
  cleanProviderExternalId,
  extractSeriesNameFromTitle,
  sanitizeCoverUrl,
} from '../features/catalog/normalizer.js';
import {
  extractAllCoverPalettesFromUrl,
  extractCoverPaletteFromUrl,
  normalizeHexColor,
} from '../features/catalog/cover-color-extractor.js';
import {
  createCatalogMatcher,
  hasConflictingLanguages,
} from '../features/catalog/library-match.js';
import {
  applyBookAdditions,
  applyBookReplacement,
  computeRedrawnRotationBooks,
  findMatchingNewBooksForRotation,
  generateRotationSelection,
  pickRandomEligibleBooks,
} from '../features/rotations/rotation-engine.js';
import {
  buildAiLibraryUsageContext,
  computeBookUsageSummary,
  recordBooksRotated,
  syncRotationSlotAddedAt,
} from '../features/rotations/usage-insights.js';
import { DEFAULT_ROTATION_PRESETS } from '../data/rotation-presets-config.js';
import {
  findMatchingStartDatePresets,
  getAllRotationPresets,
  normalizeRotationPresetInput,
} from '../features/rotations/rotation-presets.js';
import { createEmptyLibrarianMemory } from '../features/librarian/librarian-engine.js';
import { computeRotationSchedule } from '../features/rotations/rotation-schedule.js';
import {
  inferReadingLevelHint,
  sanitizeTag,
  sanitizeTagList,
  stripDiacritics,
} from '../features/tagging/rule-tagger.js';
import { createTaggingService } from '../features/tagging/tagging-service.js';
import { recomputeBookFromPayloads } from '../features/tagging/payload-retagger.js';
import {
  createDefaultDiscoverySettings,
  detectDeviceLanguage,
  getDefaultBookSearchLanguages,
  normalizeBookCardShadow,
  normalizeCoverCorners,
  normalizeLanguage,
  normalizePositiveBookCount,
  resolveEffectiveThemeConfig,
} from '../config/index.js';
import {
  GEMINI_ENRICHMENT_PROMPT_VERSION,
  queryBookCategorizedTags,
  querySmartRotationPlan,
  queryLibraryRecommendations,
} from '../features/llm/llm-client.js';
import { ensureBookVectors } from '../features/tagging/vector-store.js';
import {
  isBookDiscardedForProfile,
  matchCandidateInLibrary,
  runTwoStageDiscoveryPipeline,
} from '../features/tagging/discovery-engine.js';
import {
  catalogBookRecordToBook,
  catalogBookRecordToCandidate,
  loadCanonicalCatalog,
  searchCatalogRecords,
} from '../features/catalog/catalog-loader.js';
import {
  createEmptyClientConfig,
  loadClientConfig,
} from '../features/catalog/client-config-loader.js';
import {
  applyBookOverrides,
  diffBookFieldOverrides,
  mergeCatalogWithOverrides,
  resolveCanonicalBookKey,
} from './db/schema.js';
import { createSyncService } from './sync-service.js';

const SPINE_COLORS = ['teal', 'indigo', 'amber', 'rose', 'emerald'];

/**
 * Applies light/dark class, `data-theme`, `data-card-shadow`, `<meta name="theme-color">`, and `<html lang>`
 * on document.documentElement according to user preference, active theme preset, and card shadow setting.
 * @param {import('../types/models.js').ThemeMode} theme
 * @param {string} [language]
 * @param {string} [themePreset]
 * @param {import('../types/models.js').BookCardShadowMode} [bookCardShadow]
 * @param {import('../types/models.js').CoverCornerStyle} [coverCorners]
 */
export function applyThemeToDom(
  theme,
  language = 'en',
  themePreset,
  bookCardShadow = 'subtle',
  coverCorners = 'sharp'
) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveConfig = resolveEffectiveThemeConfig(theme, themePreset, prefersDark);
  const isDark = effectiveConfig.mode === 'dark';
  const effectiveShadow = normalizeBookCardShadow(bookCardShadow);
  const effectiveCorners = normalizeCoverCorners(coverCorners);

  try {
    if (typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem('lr_theme_pref', theme);
      if (themePreset || effectiveConfig.id) {
        window.localStorage.setItem('lr_theme_preset', String(themePreset || effectiveConfig.id));
      }
      window.localStorage.setItem('lr_card_shadow', effectiveShadow);
      window.localStorage.setItem('lr_cover_corners', effectiveCorners);
    }
  } catch (_) {}

  document.documentElement.classList.toggle('dark', isDark);
  if (document.documentElement.dataset) {
    document.documentElement.dataset.theme = effectiveConfig.id;
    document.documentElement.dataset.cardShadow = effectiveShadow;
    document.documentElement.dataset.coverCorners = effectiveCorners;
  } else if (typeof document.documentElement.setAttribute === 'function') {
    document.documentElement.setAttribute('data-theme', effectiveConfig.id);
    document.documentElement.setAttribute('data-card-shadow', effectiveShadow);
    document.documentElement.setAttribute('data-cover-corners', effectiveCorners);
  }
  if (typeof document.documentElement.setAttribute === 'function') {
    document.documentElement.setAttribute('lang', normalizeLanguage(language));
  }
  const themeMeta =
    document.getElementById('lr-theme-color') ||
    document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', effectiveConfig.themeColorHex);
  }
}

/**
 * Builds the optional per-book usage context passed to opted-in AI enrichment adapters.
 * @param {import('../types/models.js').Book} book
 * @param {import('../types/models.js').AppState} currentState
 */
function buildBookUsagePayload(book, currentState) {
  const activeProfile =
    currentState.profiles.find((p) => p.id === currentState.activeProfileId) ||
    currentState.profiles[0] ||
    null;
  const usage = computeBookUsageSummary(book, {
    profiles: currentState.profiles,
    rotations: currentState.rotations,
    activeProfile,
    staleBookDays: currentState.settings?.staleBookDays ?? 10,
  });
  return {
    loved: usage.loved,
    collectionStatus: book.collectionStatus || 'owned',
    freshnessTier: usage.freshnessTier,
    rotationCount: usage.rotationCount,
    lastRotatedAt: usage.lastRotatedAt,
    daysSinceLastRotated: usage.daysSinceLastRotated,
    rotationsSinceLastOut: usage.rotationsSinceLastOut,
    inCooldown: usage.inCooldown,
    isCurrentlyOnActiveShelf: usage.isCurrentlyOnActiveShelf,
    daysOnActiveShelf: usage.daysOnActiveShelf,
    isStaleUnreadOnShelf: usage.isStaleUnreadOnShelf,
    isReadByActiveProfile: usage.isReadByActiveProfile,
    lastReadAt: usage.lastReadAt,
  };
}

/**
 * Normalizes a cover tint mode string to one of the valid modes.
 * @param {unknown} rawMode
 * @returns {import('../types/models.js').DynamicCoverTintMode}
 */
function normalizeTintMode(rawMode) {
  return rawMode === 'dominant' || rawMode === 'soft' ? rawMode : 'prominent';
}

/**
 * Normalizes an optional array of `#RRGGBB` palette swatches.
 * @param {unknown} rawSwatches
 * @returns {string[] | undefined}
 */
function normalizeSwatchList(rawSwatches) {
  if (!Array.isArray(rawSwatches)) return undefined;
  const cleaned = [];
  const seen = new Set();
  for (const item of rawSwatches) {
    const hex = normalizeHexColor(typeof item === 'string' ? item : '');
    if (hex && !seen.has(hex)) {
      seen.add(hex);
      cleaned.push(hex);
      if (cleaned.length >= 6) break;
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Creates the central Library Rotation store.
 * @param {ReturnType<typeof import('./storage.js').createStorageAdapter>} storage
 * @param {{
 *   taggingService?: ReturnType<typeof createTaggingService>,
 *   fetcher?: typeof fetch,
 *   syncDebounceMs?: number,
 * }} [deps]
 */
export function createAppStore(storage, deps = {}) {
  const tagging = deps.taggingService || createTaggingService();
  /** @type {import('../types/models.js').AppState} */
  let state = createEmptyOnboardingState();
  /** @type {{ id: string, message: string, tone: 'success' | 'error' | 'info', actionLabel?: string, onAction?: () => void } | null} */
  let toast = null;

  const syncService = createSyncService({
    repositories: storage.repositories,
    getSettings: () => state.settings,
    fetcher: deps.fetcher,
    debounceMs: deps.syncDebounceMs,
  });

  /**
   * Triggers lightweight background vector indexing for newly saved or updated books in browser contexts.
   * @param {import('../types/models.js').Book[]} booksToIndex
   */
  function scheduleVectorIndexing(booksToIndex) {
    if (
      typeof window === 'undefined' ||
      !Array.isArray(booksToIndex) ||
      booksToIndex.length === 0
    ) {
      return;
    }
    const engine = state.settings?.discoverySettings?.embeddingEngine || 'gemini-with-fallback';
    if (typeof setTimeout === 'function') {
      const timer = setTimeout(() => {
        ensureBookVectors({
          books: booksToIndex.slice(0, 60),
          engine,
          settings: state.settings,
        }).catch(() => {});
      }, 180);
      /** @type {any} */ (timer)?.unref?.();
    } else {
      Promise.resolve()
        .then(() =>
          ensureBookVectors({
            books: booksToIndex.slice(0, 60),
            engine,
            settings: state.settings,
          })
        )
        .catch(() => {});
    }
  }

  /**
   * Silently extracts & saves cover tint palette onto a newly added or updated book in browser environments.
   * @param {string} bookId
   * @param {string} coverUrl
   * @param {{ mode?: import('../types/models.js').DynamicCoverTintMode }} [options]
   */
  function resolveAndPersistBookCoverTint(bookId, coverUrl, options = {}) {
    if (
      !bookId ||
      !coverUrl ||
      typeof document === 'undefined' ||
      typeof Image === 'undefined'
    ) {
      return;
    }
    const mode = normalizeTintMode(options.mode || state.settings?.dynamicCoverTintMode);
    extractAllCoverPalettesFromUrl(coverUrl)
      .then((all) => {
        const palette = all?.[mode];
        if (!palette || !palette.primary) return;
        const latest = state.books.find((b) => b.id === bookId);
        if (!latest || latest.coverUrl !== coverUrl) return;
        if (latest.dominantColorSource === 'manual') return;
        const swatches = normalizeSwatchList(palette.swatches);
        const byMode = {
          ...(latest.dominantColorByMode || {}),
          ...(all.prominent?.primary ? { prominent: all.prominent.primary } : {}),
          ...(all.dominant?.primary ? { dominant: all.dominant.primary } : {}),
          ...(all.soft?.primary ? { soft: all.soft.primary } : {}),
        };
        const alreadySame =
          normalizeHexColor(latest.dominantColor) === palette.primary &&
          latest.dominantColorMode === mode &&
          JSON.stringify(latest.dominantColorSwatches || []) === JSON.stringify(swatches || []) &&
          JSON.stringify(latest.dominantColorByMode || {}) === JSON.stringify(byMode);
        if (alreadySame) return;
        return commit({
          ...state,
          books: state.books.map((b) =>
            b.id === bookId
              ? {
                  ...b,
                  dominantColor: palette.primary || undefined,
                  dominantColorSource: 'auto',
                  dominantColorMode: mode,
                  dominantColorByMode: byMode,
                  ...(swatches ? { dominantColorSwatches: swatches } : {}),
                }
              : b
          ),
        });
      })
      .catch(() => {});
  }

  /**
   * Forces re-extraction of cover colors across all non-manual books with covers,
   * storing all three modes (`prominent`, `dominant`, `soft`) in one pass per cover.
   *
   * @param {{
   *   mode?: import('../types/models.js').DynamicCoverTintMode,
   *   onProgress?: (info: { done: number, total: number, updated: number, failed: number }) => void
   * }} [options]
   * @returns {Promise<{ total: number, updated: number, failed: number }>}
   */
  async function reextractAllCoverTints(options = {}) {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      return { total: 0, updated: 0, failed: 0 };
    }
    const mode = normalizeTintMode(options.mode || state.settings?.dynamicCoverTintMode);
    const targets = state.books.filter(
      (b) => Boolean(b.coverUrl && b.coverUrl.trim()) && b.dominantColorSource !== 'manual'
    );
    const total = targets.length;
    if (total === 0) return { total: 0, updated: 0, failed: 0 };

    /** @type {Map<string, { primary: string, swatches?: string[], byMode: { prominent?: string, dominant?: string, soft?: string } }>} */
    const patchById = new Map();
    let done = 0;
    let updated = 0;
    let failed = 0;

    // Small concurrency keeps downloads quick without overwhelming the proxy
    const concurrency = 4;
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const idx = cursor;
        cursor += 1;
        const target = targets[idx];
        try {
          const all = await extractAllCoverPalettesFromUrl(target.coverUrl, { force: true });
          const active = all?.[mode];
          if (active?.primary) {
            const byMode = {
              ...(all.prominent?.primary ? { prominent: all.prominent.primary } : {}),
              ...(all.dominant?.primary ? { dominant: all.dominant.primary } : {}),
              ...(all.soft?.primary ? { soft: all.soft.primary } : {}),
            };
            const swatches = normalizeSwatchList(active.swatches);
            patchById.set(target.id, {
              primary: active.primary,
              ...(swatches ? { swatches } : {}),
              byMode,
            });
            updated += 1;
          } else {
            failed += 1;
          }
        } catch {
          failed += 1;
        }
        done += 1;
        if (options.onProgress) {
          options.onProgress({ done, total, updated, failed });
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
    );

    if (patchById.size > 0) {
      await commit({
        ...state,
        books: state.books.map((b) => {
          const p = patchById.get(b.id);
          if (!p || b.dominantColorSource === 'manual') return b;
          return {
            ...b,
            dominantColor: p.primary,
            dominantColorSource: 'auto',
            dominantColorMode: mode,
            dominantColorByMode: p.byMode,
            ...(p.swatches ? { dominantColorSwatches: p.swatches } : {}),
          };
        }),
      });
    }

    return { total, updated, failed };
  }
  let initialized = false;

  /** @type {Set<() => void>} */
  const listeners = new Set();

  function emit() {
    for (const listener of listeners) {
      listener();
    }
  }

  /** @type {import('../types/models.js').CatalogBookRecord[]} */
  let catalogRawRecords = [];
  /** @type {import('../types/models.js').CatalogBookRecord[]} */
  let catalogCacheRecords = [];
  /** @type {Set<() => void>} */
  const catalogListeners = new Set();

  function emitCatalog() {
    for (const listener of catalogListeners) {
      listener();
    }
  }

  /** @type {import('../types/models.js').ClientConfig} */
  let clientConfigCache = createEmptyClientConfig();
  /** @type {Set<() => void>} */
  const clientConfigListeners = new Set();

  function emitClientConfig() {
    for (const listener of clientConfigListeners) {
      listener();
    }
  }

  /**
   * Refreshes the in-memory reactive `catalogCacheRecords` slice from `catalog_books` + `overrides`.
   * @returns {Promise<import('../types/models.js').CatalogBookRecord[]>}
   */
  async function refreshCatalogCache() {
    const [records, allOverrides] = await Promise.all([
      storage.repositories.catalogBooks.getAll(),
      storage.repositories.overrides.list(),
    ]);
    catalogRawRecords = records;
    catalogCacheRecords = mergeCatalogWithOverrides(records, allOverrides);
    emitCatalog();
    return catalogCacheRecords;
  }

  /**
   * Patches matching record(s) inside `catalogCacheRecords` in memory without re-reading IndexedDB.
   * Only emits if at least one cached catalog record actually changed.
   * @param {import('../types/models.js').BookOverrideRecord[]} overrides
   * @returns {boolean}
   */
  function applyOverridesToCatalogCacheInPlace(overrides) {
    if (!Array.isArray(overrides) || overrides.length === 0 || catalogCacheRecords.length === 0) {
      return false;
    }
    /** @type {Set<string>} */
    const keySet = new Set();
    for (const ovr of overrides) {
      if (!ovr) continue;
      if (ovr.book_key) keySet.add(ovr.book_key);
      if (ovr.book_id) keySet.add(ovr.book_id);
    }
    if (keySet.size === 0) return false;
    let changed = false;
    const next = catalogCacheRecords.map((rec) => {
      const k1 = resolveCanonicalBookKey(rec);
      const k2 = typeof rec.id === 'string' ? rec.id : '';
      if ((!k1 || !keySet.has(k1)) && (!k2 || !keySet.has(k2))) return rec;
      const updated = applyBookOverrides(rec, overrides);
      if (updated !== rec) changed = true;
      return updated;
    });
    if (changed) {
      catalogCacheRecords = next;
      emitCatalog();
    }
    return changed;
  }

  /** @type {string | null} */
  let lastAppliedDomThemeKey = null;
  /** @type {Promise<void> | null} */
  let pendingPersistPromise = null;
  /** @type {import('../types/models.js').AppState | null} */
  let pendingPersistState = null;

  /**
   * Commits a state update and persists asynchronously after the current frame paints.
   * @param {import('../types/models.js').AppState} next
   * @param {{ skipMigrate?: boolean, awaitPersist?: boolean }} [options]
   */
  async function commit(next, options) {
    state = options?.skipMigrate ? next : migrateState(next);
    const domThemeKey = `${state.settings.theme}|${state.settings.language}|${state.settings.themePreset || ''}|${state.settings.bookCardShadow || ''}|${state.settings.coverCorners || ''}`;
    if (domThemeKey !== lastAppliedDomThemeKey) {
      lastAppliedDomThemeKey = domThemeKey;
      applyThemeToDom(
        state.settings.theme,
        state.settings.language,
        state.settings.themePreset,
        state.settings.bookCardShadow,
        state.settings.coverCorners
      );
    }
    emit();
    pendingPersistState = state;
    if (!pendingPersistPromise) {
      pendingPersistPromise = (async () => {
        // Yield once so React paints button toggles before IndexedDB serialization runs
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          await new Promise((resolve) => {
            window.requestAnimationFrame(() => setTimeout(resolve, 0));
          });
        }
        while (pendingPersistState) {
          const snapshot = pendingPersistState;
          pendingPersistState = null;
          await storage.save(snapshot, { skipMigrate: true });
        }
      })().finally(() => {
        pendingPersistPromise = null;
      });
    }
    if (options?.awaitPersist !== false) {
      await pendingPersistPromise;
    }
  }

  /**
   * Fast structural-sharing commit for hot single-item mutations where the caller
   * already updated only the affected slice(s) from the already-migrated `state`.
   * @param {import('../types/models.js').AppState} next
   * @param {{ awaitPersist?: boolean }} [options]
   */
  async function commitFast(next, options) {
    await commit(next, { skipMigrate: true, awaitPersist: options?.awaitPersist });
  }

  let backfillInFlight = false;

  /**
   * Pre-computes and persists cover color tints & swatches in background batches for books that
   * have a coverUrl but lack cached palette swatches or matching extraction mode, preventing flash on open.
   */
  async function backfillMissingCoverTints() {
    if (
      backfillInFlight ||
      typeof document === 'undefined' ||
      typeof Image === 'undefined' ||
      state.settings?.dynamicCoverTint === false
    ) {
      return 0;
    }
    const mode = normalizeTintMode(state.settings?.dynamicCoverTintMode);
    const targets = state.books.filter((b) => {
      if (!b.coverUrl) return false;
      const hasPrimary = Boolean(normalizeHexColor(b.dominantColor));
      const hasSwatches = Array.isArray(b.dominantColorSwatches) && b.dominantColorSwatches.length > 0;
      const isManual = b.dominantColorSource === 'manual';
      const matchesMode = b.dominantColorMode === mode;
      return !hasPrimary || !hasSwatches || (!isManual && !matchesMode);
    });
    if (targets.length === 0) return 0;

    backfillInFlight = true;
    let updatedCount = 0;
    try {
      /** @type {Map<string, { primary?: string, swatches?: string[], mode: import('../types/models.js').DynamicCoverTintMode }>} */
      const patchById = new Map();
      for (const targetBook of targets.slice(0, 12)) {
        try {
          const palette = await extractCoverPaletteFromUrl(targetBook.coverUrl, { mode });
          if (!palette || (!palette.primary && (!palette.swatches || palette.swatches.length === 0))) {
            continue;
          }
          const swatches = normalizeSwatchList(palette.swatches);
          const isManual = targetBook.dominantColorSource === 'manual';
          const primary = isManual
            ? normalizeHexColor(targetBook.dominantColor) || palette.primary
            : palette.primary || normalizeHexColor(targetBook.dominantColor);
          if (!primary && !swatches) continue;
          patchById.set(targetBook.id, {
            ...(primary ? { primary } : {}),
            ...(swatches ? { swatches } : {}),
            mode,
          });
        } catch (_) {
          // Skip transient CORS/image load errors cleanly
        }
        if (typeof setTimeout !== 'undefined') {
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
      }

      if (patchById.size > 0) {
        updatedCount = patchById.size;
        await commit({
          ...state,
          books: state.books.map((b) => {
            const p = patchById.get(b.id);
            if (!p) return b;
            const isManual = b.dominantColorSource === 'manual';
            return {
              ...b,
              ...(p.primary ? { dominantColor: p.primary } : {}),
              dominantColorSource: isManual ? 'manual' : 'auto',
              dominantColorMode: p.mode,
              ...(p.swatches ? { dominantColorSwatches: p.swatches } : {}),
            };
          }),
        });
      }
    } finally {
      backfillInFlight = false;
    }
    return updatedCount;
  }

  /**
   * Initializes store from browser storage and binds OS color-scheme listener.
   */
  async function init() {
    state = await storage.load();
    initialized = true;
    applyThemeToDom(
      state.settings.theme,
      state.settings.language,
      state.settings.themePreset,
      state.settings.bookCardShadow,
      state.settings.coverCorners
    );
    await refreshCatalogCache().catch(() => {});

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      media.addEventListener('change', () => {
        if (state.settings.theme === 'system') {
          applyThemeToDom(
            'system',
            state.settings.language,
            state.settings.themePreset,
            state.settings.bookCardShadow,
            state.settings.coverCorners
          );
        }
      });
    }
    emit();

    if (typeof setTimeout !== 'undefined' && typeof document !== 'undefined') {
      const runIdleBackfill = () => {
        if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(
            () => {
              void backfillMissingCoverTints();
            },
            { timeout: 4000 }
          );
        } else {
          void backfillMissingCoverTints();
        }
      };
      const timer = setTimeout(runIdleBackfill, 3500);
      /** @type {any} */ (timer)?.unref?.();
    }
  }

  /**
   * Shows a transient status banner/toast, optionally with an interactive action button (e.g. Undo).
   * @param {string} message
   * @param {'success' | 'error' | 'info'} [tone]
   * @param {{ actionLabel?: string, onAction?: () => void, durationMs?: number }} [options]
   */
  function notify(message, tone = 'success', options = {}) {
    const id = createId('toast');
    toast = {
      id,
      message,
      tone,
      ...(options.actionLabel ? { actionLabel: options.actionLabel } : {}),
      ...(typeof options.onAction === 'function' ? { onAction: options.onAction } : {}),
    };
    emit();
    const durationMs =
      typeof options.durationMs === 'number' && options.durationMs > 0
        ? options.durationMs
        : options.actionLabel
          ? 5500
          : 3600;
    if (typeof setTimeout !== 'undefined') {
      const timer = setTimeout(() => {
        if (toast && toast.id === id) {
          toast = null;
          emit();
        }
      }, durationMs);
      /** @type {any} */ (timer)?.unref?.();
    }
  }

  function dismissToast() {
    toast = null;
    emit();
  }

  /**
   * Switches the active child profile.
   * @param {string} profileId
   */
  async function setActiveProfile(profileId) {
    if (state.activeProfileId === profileId) return;
    if (!state.profiles.some((p) => p.id === profileId)) return;
    await commitFast({ ...state, activeProfileId: profileId });
  }

  /**
   * Creates a new child profile (computing age automatically from `birthDate` when provided) and makes it active.
   * @param {{
   *   name: string,
   *   birthDate?: string,
   *   age?: number,
   *   readingStage?: import('../types/models.js').ReadingStage,
   *   favoriteTopics: string[],
   *   defaultRotationSize: number,
   *   cooldownDays: number,
   *   avatarTone: string
   * }} input
   */
  async function addProfile(input) {
    const name = input.name.trim();
    if (!name) throw new Error('Child name is required.');

    const dobCheck = normalizeBirthDate(input.birthDate);
    if (!dobCheck.valid) {
      throw new Error(dobCheck.error || 'Invalid birth date.');
    }

    const computedAge = dobCheck.birthDate
      ? computeAgeFromBirthDate(dobCheck.birthDate)
      : null;
    const effectiveAge =
      computedAge !== null
        ? computedAge
        : Math.max(0, Math.min(120, Number.isFinite(Number(input.age)) ? Number(input.age) : 4));

    /** @type {import('../types/models.js').ChildProfile} */
    const profile = {
      id: createId('profile'),
      name,
      ...(dobCheck.birthDate ? { birthDate: dobCheck.birthDate } : {}),
      age: effectiveAge,
      readingStage: input.readingStage || inferReadingStageFromAge(effectiveAge),
      favoriteTopics: (input.favoriteTopics || []).filter(Boolean),
      defaultRotationSize: normalizePositiveBookCount(input.defaultRotationSize, 5),
      cooldownDays: Math.max(0, Math.min(90, Number(input.cooldownDays) || 14)),
      avatarTone: input.avatarTone || 'teal',
      readHistoryBookIds: [],
      createdAt: new Date().toISOString(),
    };
    await commit({
      ...state,
      activeProfileId: profile.id,
      profiles: [...state.profiles, profile],
    });
    notify(`Created reader profile for ${profile.name}.`, 'success');
    return profile;
  }

  /**
   * Updates an existing child profile (automatically recomputing `age` when `birthDate` is provided).
   * @param {string} profileId
   * @param {{
   *   name?: string,
   *   birthDate?: string,
   *   age?: number,
   *   readingStage?: import('../types/models.js').ReadingStage,
   *   favoriteTopics?: string[],
   *   defaultRotationSize?: number,
   *   cooldownDays?: number,
   *   avatarTone?: string
   * }} patch
   */
  async function updateProfile(profileId, patch) {
    const existing = state.profiles.find((p) => p.id === profileId);
    if (!existing) throw new Error('Reader profile not found.');

    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!nextName) throw new Error('Child name is required.');

    let nextBirthDate = existing.birthDate;
    if (patch.birthDate !== undefined) {
      const dobCheck = normalizeBirthDate(patch.birthDate);
      if (!dobCheck.valid) {
        throw new Error(dobCheck.error || 'Invalid birth date.');
      }
      nextBirthDate = dobCheck.birthDate || undefined;
    }

    const computedAge = nextBirthDate ? computeAgeFromBirthDate(nextBirthDate) : null;
    const nextAge =
      computedAge !== null
        ? computedAge
        : patch.age !== undefined
          ? Math.max(0, Math.min(120, Number(patch.age) || 0))
          : existing.age;

    /** @type {import('../types/models.js').ChildProfile} */
    const updated = {
      ...existing,
      name: nextName,
      age: nextAge,
      readingStage: patch.readingStage || existing.readingStage,
      favoriteTopics:
        patch.favoriteTopics !== undefined
          ? patch.favoriteTopics.filter(Boolean)
          : existing.favoriteTopics,
      defaultRotationSize:
        patch.defaultRotationSize !== undefined
          ? normalizePositiveBookCount(patch.defaultRotationSize, 5)
          : existing.defaultRotationSize,
      cooldownDays:
        patch.cooldownDays !== undefined
          ? Math.max(0, Math.min(90, Number(patch.cooldownDays) || 14))
          : existing.cooldownDays,
      avatarTone: patch.avatarTone || existing.avatarTone,
    };

    if (nextBirthDate) {
      updated.birthDate = nextBirthDate;
    } else {
      delete updated.birthDate;
    }

    await commit({
      ...state,
      profiles: state.profiles.map((p) => (p.id === profileId ? updated : p)),
    });
    notify(`Updated ${updated.name}’s profile.`, 'success');
    return updated;
  }

  /**
   * Deletes a child profile (preventing deletion of the last remaining profile).
   * @param {string} profileId
   */
  async function deleteProfile(profileId) {
    const onboardingStatus = state.settings.onboarding?.status;
    const isOnboardingActive = onboardingStatus === 'pending' || onboardingStatus === 'in_progress';
    if (state.profiles.length <= 1 && !isOnboardingActive) {
      notify('At least one reader profile is required.', 'error');
      return false;
    }
    const remaining = state.profiles.filter((p) => p.id !== profileId);
    const nextActive =
      state.activeProfileId === profileId ? (remaining[0]?.id || '') : state.activeProfileId;
    const remainingRotations = state.rotations.filter((r) => r.profileId !== profileId);
    await commit({
      ...state,
      activeProfileId: nextActive,
      profiles: remaining,
      rotations: remainingRotations,
    });
    notify('Removed reader profile.', 'info');
    return true;
  }

  /**
   * Adds a validated manual or pre-filled book to the family catalog.
   * @param {{
   *   title: string,
   *   subtitle?: string,
   *   authors: string[],
   *   isbn?: string,
   *   openLibraryWorkKey?: string,
   *   wikidataQid?: string,
   *   publishedYear?: number,
   *   pageCount?: number,
   *   coverUrl?: string,
   *   format: import('../types/models.js').BookFormat,
   *   ageMin?: number | null,
   *   ageMax?: number | null,
   *   targetAgeRange?: import('../types/models.js').TargetAgeRange,
   *   readingStage: import('../types/models.js').ReadingStage,
   *   subjects?: string[],
   *   categories?: string[],
   *   tags: Array<import('../types/models.js').BookTag | string>,
   *   collectionStatus?: import('../types/models.js').CollectionStatus,
   *   condition?: import('../types/models.js').BookCondition,
   *   loved?: boolean,
   *   lovedByProfileIds?: string[],
   *   owners?: string[],
   *   dominantColor?: string,
   *   dominantColorSwatches?: string[],
   *   dominantColorMode?: import('../types/models.js').DynamicCoverTintMode,
   *   synopsis?: string,
   *   description?: string,
   *   descriptionHighlights?: string[],
   *   series?: import('../types/models.js').BookSeries | string,
   *   seriesName?: string,
   *   language?: string,
   *   notes?: string,
   *   needsScanReview?: boolean,
   *   book_key?: string,
   *   contributors?: Array<{ name: string, role?: string }>,
   *   neighbors?: import('../types/models.js').SimilarBookNeighbor[],
   *   sources?: import('../types/models.js').ProviderSource[],
   *   rawPayloads?: Partial<Omit<import('../types/models.js').BookPayloadArchive, 'bookId' | 'updatedAt'>>
   * }} input
   */
  async function addManualBook(input) {
    const title = input.title.trim();
    if (!title) {
      throw new Error('Book title is required.');
    }
    const isbnCheck = normalizeIsbn(input.isbn || '');
    if (!isbnCheck.valid) {
      throw new Error(isbnCheck.error || 'Invalid ISBN.');
    }
    const existingByIsbn = isbnCheck.isbn13
      ? state.books.find((b) => b.isbn13 === isbnCheck.isbn13)
      : undefined;
    if (
      existingByIsbn &&
      normalizeCollectionStatus(existingByIsbn.collectionStatus) !== 'interested'
    ) {
      throw new Error(`ISBN ${isbnCheck.isbn13} is already in your family library.`);
    }

    const now = new Date().toISOString();
    const colorIndex = (title.length + state.books.length) % SPINE_COLORS.length;
    const cleanCover = sanitizeCoverUrl(input.coverUrl);
    const subtitle = typeof input.subtitle === 'string' && input.subtitle.trim() ? input.subtitle.trim().slice(0, 140) : undefined;
    const pubYear =
      input.publishedYear && input.publishedYear >= 1800 && input.publishedYear <= 2100
        ? Math.trunc(input.publishedYear)
        : undefined;
    const pages =
      input.pageCount && input.pageCount > 0 ? Math.trunc(input.pageCount) : undefined;

    const incomingSources =
      Array.isArray(input.sources) && input.sources.length > 0
        ? input.sources
        : [{ provider: 'manual', fetchedAt: now }];
    const archivePatch = input.rawPayloads || null;

    const cleanSynopsis = cleanBookDescription(input.synopsis ?? input.description ?? '');
    const rawAgeMin = input.targetAgeRange?.min ?? input.ageMin;
    const rawAgeMax = input.targetAgeRange?.max ?? input.ageMax;
    const hasExplicitAges =
      typeof rawAgeMin === 'number' &&
      Number.isFinite(rawAgeMin) &&
      typeof rawAgeMax === 'number' &&
      Number.isFinite(rawAgeMax);
    const explicitAgeMin =
      typeof rawAgeMin === 'number' && Number.isFinite(rawAgeMin)
        ? Math.max(0, Math.round(rawAgeMin))
        : undefined;
    const explicitAgeMax =
      explicitAgeMin !== undefined && typeof rawAgeMax === 'number' && Number.isFinite(rawAgeMax)
        ? Math.max(explicitAgeMin, Math.round(rawAgeMax))
        : undefined;
    const explicitStage = input.readingStage;
    const baseTags = (input.tags || [])
      .map((t) =>
        typeof t === 'string'
          ? normalizeBookTag(t, { defaultSource: 'manual', detail: 'user:added', confidence: 'high' })
          : normalizeBookTag(t, { defaultSource: 'manual' })
      )
      .filter((/** @type {import('../types/models.js').BookTag | null} */ t) => Boolean(t));
    const subjects = normalizeBookSubjectList(input.subjects ?? input.categories ?? [], 16);
    const resolvedSeries =
      normalizeBookSeries(input.series || input.seriesName, 'manual') ||
      normalizeBookSeries(extractSeriesNameFromTitle(title), 'rule');
    const openLibraryWorkKey = normalizeOpenLibraryWorkKey(input.openLibraryWorkKey);
    const wikidataQid = normalizeWikidataQid(input.wikidataQid);

    const enriched = await tagging.enrichBook(
      {
        title,
        ...(subtitle ? { subtitle } : {}),
        authors: input.authors.length ? input.authors : ['Unknown Author'],
        isbn13: isbnCheck.isbn13,
        ...(input.format ? { format: input.format } : {}),
        pageCount: pages,
        publishedYear: pubYear,
        ...(explicitAgeMin !== undefined ? { ageMin: explicitAgeMin } : {}),
        ...(explicitAgeMax !== undefined ? { ageMax: explicitAgeMax } : {}),
        ...(explicitStage ? { readingStage: explicitStage } : {}),
        tags: /** @type {import('../types/models.js').BookTag[]} */ (baseTags),
        ...(cleanSynopsis ? { synopsis: cleanSynopsis, summary: cleanSynopsis } : {}),
        ...(subjects.length > 0 ? { subjects } : {}),
        ...(resolvedSeries ? { series: resolvedSeries } : {}),
      },
      state.settings,
      { preserveExplicitAgeAndStage: Boolean(hasExplicitAges || explicitStage) }
    );

    const finalSources = enriched.aiProvenance
      ? [...incomingSources, enriched.aiProvenance]
      : incomingSources;

    const collectionStatus = normalizeCollectionStatus(input.collectionStatus);
    const condition = normalizeBookCondition(input.condition);
    const loved = Boolean(input.loved);
    const activeLoveProfileId =
      String(state.activeProfileId || state.profiles[0]?.id || '').trim();
    const lovedByProfileIds = normalizeLovedByProfileIds(
      Array.isArray(input.lovedByProfileIds)
        ? input.lovedByProfileIds
        : loved && activeLoveProfileId
          ? [activeLoveProfileId]
          : []
    );
    const parsedOwners = normalizeOwnersList(input.owners);
    const owners = parsedOwners.length > 0 ? parsedOwners : ['shared'];
    const dominantColor = normalizeHexColor(input.dominantColor);
    const dominantColorSwatches = normalizeSwatchList(input.dominantColorSwatches);
    const dominantColorMode =
      dominantColor || dominantColorSwatches
        ? normalizeTintMode(input.dominantColorMode || state.settings?.dynamicCoverTintMode)
        : undefined;
    const cleanNotes =
      typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim().slice(0, 1000) : '';
    const initialBookNotes = cleanNotes
      ? [
          {
            id: createId('note'),
            text: cleanNotes,
            ...(state.activeProfileId ? { authorProfileId: state.activeProfileId } : {}),
            createdAt: now,
          },
        ]
      : undefined;

    const normalizedLanguage = normalizeBookLanguage(input.language);
    const publisher =
      typeof /** @type {any} */ (input).publisher === 'string' &&
      /** @type {any} */ (input).publisher.trim()
        ? String(/** @type {any} */ (input).publisher).trim().slice(0, 120)
        : undefined;
    const edition =
      typeof /** @type {any} */ (input).edition === 'string' &&
      /** @type {any} */ (input).edition.trim()
        ? String(/** @type {any} */ (input).edition).trim().slice(0, 120)
        : undefined;
    const rawDimensions = /** @type {any} */ (input).dimensions;
    const dimensions =
      typeof rawDimensions === 'string'
        ? rawDimensions.trim().slice(0, 120) || undefined
        : rawDimensions && typeof rawDimensions === 'object'
          ? rawDimensions
          : undefined;
    const syncedAge = syncTargetAgeRange(
      input.targetAgeRange,
      enriched.ageMin,
      enriched.ageMax,
      input.targetAgeRange?.source || (hasExplicitAges ? 'manual' : undefined)
    );

    const cleanContributors = Array.isArray(input.contributors)
      ? input.contributors
          .filter(
            (/** @type {any} */ c) =>
              c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim()
          )
          .map((/** @type {any} */ c) => ({
            name: String(c.name).trim(),
            ...(typeof c.role === 'string' && c.role.trim() ? { role: String(c.role).trim() } : {}),
          }))
      : undefined;

    /** @type {import('../types/models.js').Book} */
    const book = {
      id: createId('book'),
      ...(typeof input.book_key === 'string' && input.book_key.trim()
        ? { book_key: input.book_key.trim() }
        : {}),
      isbn13: isbnCheck.isbn13,
      ...(isbnCheck.isbn10 ? { isbn10: isbnCheck.isbn10 } : {}),
      ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
      ...(wikidataQid ? { wikidataQid } : {}),
      title,
      ...(subtitle ? { subtitle } : {}),
      authors: input.authors.length ? input.authors : ['Unknown Author'],
      ...(cleanContributors && cleanContributors.length > 0 ? { contributors: cleanContributors } : {}),
      ...(pubYear ? { publishedYear: pubYear } : {}),
      ...(pages ? { pageCount: pages } : {}),
      ...(publisher ? { publisher } : {}),
      ...(edition ? { edition } : {}),
      ...(dimensions ? { dimensions } : {}),
      ...(cleanCover ? { coverUrl: cleanCover } : {}),
      ...(Array.isArray(input.neighbors) && input.neighbors.length > 0
        ? { neighbors: input.neighbors }
        : {}),
      ...(cleanSynopsis ? { synopsis: cleanSynopsis } : {}),
      ...(Array.isArray(input.descriptionHighlights) && input.descriptionHighlights.length > 0
        ? {
            descriptionHighlights: input.descriptionHighlights
              .map((h) => String(h || '').trim())
              .filter(Boolean)
              .slice(0, 5),
          }
        : {}),
      ...(resolvedSeries ? { series: resolvedSeries } : {}),
      ...(normalizedLanguage ? { language: normalizedLanguage } : {}),
      ...(input.format ? { format: input.format } : {}),
      ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
      ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
      ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
      ...(enriched.readingStage ? { readingStage: enriched.readingStage } : {}),
      ...(enriched.readingLevelHint ? { readingLevelHint: enriched.readingLevelHint } : {}),
      subjects,
      tags: enriched.tags,
      collectionStatus,
      condition,
      ...(lovedByProfileIds.length > 0 ? { lovedByProfileIds } : {}),
      owners,
      ...(dominantColor ? { dominantColor: dominantColor, dominantColorSource: 'auto' } : {}),
      ...(dominantColorSwatches ? { dominantColorSwatches } : {}),
      ...(dominantColorMode ? { dominantColorMode } : {}),
      ...(initialBookNotes ? { bookNotes: initialBookNotes } : {}),
      ...(input.needsScanReview ? { needsScanReview: true } : {}),
      spineColor: SPINE_COLORS[colorIndex],
      addedAt: now,
      sources: finalSources,
    };

    const savedManualBook = existingByIsbn
      ? {
          ...existingByIsbn,
          ...book,
          id: existingByIsbn.id,
          discardedAt: undefined,
          discardedByProfileIds: undefined,
        }
      : book;

    await commit({
      ...state,
      books: existingByIsbn
        ? state.books.map((b) => (b.id === existingByIsbn.id ? savedManualBook : b))
        : [savedManualBook, ...state.books],
    });
    if (archivePatch && state.settings.retainRawProviderPayloads !== false) {
      await storage.saveBookPayload(savedManualBook.id, archivePatch);
    }
    if (savedManualBook.coverUrl && !savedManualBook.dominantColor) {
      resolveAndPersistBookCoverTint(savedManualBook.id, savedManualBook.coverUrl);
    }
    scheduleVectorIndexing([savedManualBook]);
    if (collectionStatus !== 'interested') {
      void syncService.enqueueBookAdded(savedManualBook, {
        profileId: state.activeProfileId,
        collectionStatus,
        source: 'staged',
      });
    }
    const destLabel =
      collectionStatus === 'owned' ? 'your library' : formatCollectionStatus(collectionStatus);
    notify(`Added "${savedManualBook.title}" to ${destLabel}.`, 'success');
    return savedManualBook;
  }

  /**
   * Saves a normalized provider BookCandidate directly to the catalog in one tap,
   * applying local rule tagging + optional user-opt-in AI enrichment, archiving untouched raw payloads
   * into `book_payloads`, and applying intake overrides.
   * @param {import('../features/catalog/normalizer.js').BookCandidate} candidate
   * @param {{
   *   collectionStatus?: import('../types/models.js').CollectionStatus,
   *   condition?: import('../types/models.js').BookCondition,
   *   loved?: boolean,
   *   lovedByProfileIds?: string[],
   *   owners?: string[],
   *   dominantColor?: string,
   *   dominantColorSwatches?: string[],
   *   dominantColorMode?: import('../types/models.js').DynamicCoverTintMode,
   *   needsScanReview?: boolean,
   *   alreadyRead?: boolean,
   *   readByProfileId?: string
   * }} [intakeOptions]
   */
  async function addBookFromCandidate(candidate, intakeOptions = {}) {
    const existingByIsbn = candidate.isbn13
      ? state.books.find((b) => b.isbn13 === candidate.isbn13)
      : undefined;
    if (
      existingByIsbn &&
      normalizeCollectionStatus(existingByIsbn.collectionStatus) !== 'interested'
    ) {
      throw new Error(`"${candidate.title}" (ISBN ${candidate.isbn13}) is already in your library.`);
    }
    const existingMatched =
      existingByIsbn ||
      matchCandidateInLibrary(candidate, state.books, state.activeProfileId)?.matchedBook;
    const existingInterested =
      existingMatched &&
      normalizeCollectionStatus(existingMatched.collectionStatus) === 'interested'
        ? existingMatched
        : undefined;
    const baseBook = candidateToBook(candidate, {
      retainRaw: state.settings.retainRawProviderPayloads,
    });

    const enriched = await tagging.enrichBook(
      {
        title: baseBook.title,
        ...(baseBook.subtitle ? { subtitle: baseBook.subtitle } : {}),
        authors: baseBook.authors,
        isbn13: baseBook.isbn13,
        ...(baseBook.format ? { format: baseBook.format } : {}),
        pageCount: baseBook.pageCount,
        publishedYear: baseBook.publishedYear,
        ageMin: baseBook.ageMin,
        ageMax: baseBook.ageMax,
        ...(baseBook.readingStage ? { readingStage: baseBook.readingStage } : {}),
        tags: baseBook.tags,
        synopsis: getBookSynopsis(candidate) || baseBook.synopsis,
        summary: getBookSynopsis(candidate) || baseBook.synopsis,
        subjects: baseBook.subjects,
        ...(baseBook.series ? { series: baseBook.series } : {}),
      },
      state.settings,
      {
        preserveExplicitAgeAndStage: Boolean(
          typeof baseBook.ageMin === 'number' &&
            typeof baseBook.ageMax === 'number' &&
            baseBook.readingStage
        ),
      }
    );

    const sources =
      enriched.aiProvenance &&
      !baseBook.sources.some((s) => s.provider === enriched.aiProvenance?.provider)
        ? [...baseBook.sources, enriched.aiProvenance]
        : baseBook.sources;

    const collectionStatus = normalizeCollectionStatus(intakeOptions.collectionStatus);
    const condition = normalizeBookCondition(intakeOptions.condition);
    const loved = Boolean(intakeOptions.loved);
    const activeLoveProfileId =
      String(state.activeProfileId || state.profiles[0]?.id || '').trim();
    const lovedByProfileIds = normalizeLovedByProfileIds(
      Array.isArray(intakeOptions.lovedByProfileIds)
        ? intakeOptions.lovedByProfileIds
        : loved && activeLoveProfileId
          ? [activeLoveProfileId]
          : []
    );
    const parsedOwners = normalizeOwnersList(intakeOptions.owners);
    const owners = parsedOwners.length > 0 ? parsedOwners : ['shared'];
    const dominantColor = normalizeHexColor(intakeOptions.dominantColor);
    const dominantColorSwatches = normalizeSwatchList(intakeOptions.dominantColorSwatches);
    const dominantColorMode =
      dominantColor || dominantColorSwatches
        ? normalizeTintMode(intakeOptions.dominantColorMode || state.settings?.dynamicCoverTintMode)
        : undefined;

    const syncedAge = syncTargetAgeRange(
      baseBook.targetAgeRange,
      enriched.ageMin,
      enriched.ageMax
    );

    /** @type {import('../types/models.js').Book} */
    const book = {
      ...baseBook,
      ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
      ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
      ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
      ...(enriched.readingStage ? { readingStage: enriched.readingStage } : {}),
      ...(enriched.readingLevelHint
        ? { readingLevelHint: enriched.readingLevelHint }
        : {}),
      subjects: baseBook.subjects,
      tags: enriched.tags,
      collectionStatus,
      condition,
      ...(lovedByProfileIds.length > 0 ? { lovedByProfileIds } : {}),
      owners,
      ...(dominantColor ? { dominantColor, dominantColorSource: 'auto' } : {}),
      ...(dominantColorSwatches ? { dominantColorSwatches } : {}),
      ...(dominantColorMode ? { dominantColorMode } : {}),
      ...(intakeOptions.needsScanReview ? { needsScanReview: true } : {}),
      sources,
    };
    if (typeof syncedAge.ageMin !== 'number') {
      delete book.ageMin;
      delete book.ageMax;
      delete book.targetAgeRange;
    }

    const savedCandidateBook = existingInterested
      ? {
          ...existingInterested,
          ...book,
          id: existingInterested.id,
          discardedAt: undefined,
          discardedByProfileIds: undefined,
        }
      : book;

    const markAlreadyRead = Boolean(intakeOptions.alreadyRead);
    const readTimestamp = new Date().toISOString();
    const targetReadProfileId =
      String(intakeOptions.readByProfileId || state.activeProfileId || state.profiles[0]?.id || '').trim();
    const bookWithReadAt = markAlreadyRead
      ? { ...savedCandidateBook, lastReadAt: savedCandidateBook.lastReadAt || readTimestamp }
      : savedCandidateBook;
    const nextProfilesForIntake =
      markAlreadyRead && targetReadProfileId
        ? state.profiles.map((p) => {
            if (p.id !== targetReadProfileId) return p;
            const historySet = new Set(p.readHistoryBookIds || []);
            historySet.add(bookWithReadAt.id);
            return { ...p, readHistoryBookIds: Array.from(historySet) };
          })
        : state.profiles;

    await commit({
      ...state,
      profiles: nextProfilesForIntake,
      books: existingInterested
        ? state.books.map((b) => (b.id === existingInterested.id ? bookWithReadAt : b))
        : [bookWithReadAt, ...state.books],
    });
    if (candidate.rawPayloads && state.settings.retainRawProviderPayloads !== false) {
      await storage.saveBookPayload(bookWithReadAt.id, candidate.rawPayloads);
    }
    if (bookWithReadAt.coverUrl && !bookWithReadAt.dominantColor) {
      resolveAndPersistBookCoverTint(bookWithReadAt.id, bookWithReadAt.coverUrl);
    }
    scheduleVectorIndexing([bookWithReadAt]);
    if (collectionStatus !== 'interested') {
      void syncService.enqueueBookAdded(bookWithReadAt, {
        profileId: state.activeProfileId,
        collectionStatus,
        source: 'external',
      });
    }
    const destLabel =
      collectionStatus === 'owned' ? 'your library' : formatCollectionStatus(collectionStatus);
    notify(`Added "${bookWithReadAt.title}" to ${destLabel}.`, 'success');
    return bookWithReadAt;
  }

  /**
   * Updates an existing catalog book's metadata and/or cover image (`https://` or `data:image/`).
   * @param {string} bookId
   * @param {{
   *   title?: string,
   *   subtitle?: string | null,
   *   authors?: string[],
   *   contributors?: Array<{ name: string, role?: string }>,
   *   isbn?: string,
   *   openLibraryWorkKey?: string | null,
   *   wikidataQid?: string | null,
   *   publishedYear?: number | null,
   *   pageCount?: number | null,
   *   coverUrl?: string | null,
   *   synopsis?: string | null,
   *   description?: string | null,
   *   format?: import('../types/models.js').BookFormat,
   *   ageMin?: number | null,
   *   ageMax?: number | null,
   *   targetAgeRange?: import('../types/models.js').TargetAgeRange | null,
   *   readingStage?: import('../types/models.js').ReadingStage,
   *   subjects?: string[],
   *   categories?: string[],
   *   tags?: Array<import('../types/models.js').BookTag | string>,
   *   collectionStatus?: import('../types/models.js').CollectionStatus,
   *   condition?: import('../types/models.js').BookCondition,
   *   loved?: boolean,
   *   lovedByProfileIds?: string[],
   *   owners?: string[],
   *   dominantColor?: string | null,
   *   dominantColorSource?: 'auto' | 'manual',
   *   dominantColorSwatches?: string[] | null,
   *   dominantColorMode?: import('../types/models.js').DynamicCoverTintMode | null,
   *   excludeFromRotations?: boolean,
   *   needsScanReview?: boolean,
   *   verifiedAt?: string | null,
   *   language?: string | null,
   *   publisher?: string | null,
   *   edition?: string | null,
   *   estimatedValue?: number | null,
   *   estimatedCurrency?: string | null,
   *   listPriceAmount?: number | null,
   *   listPriceCurrency?: string | null,
   *   dimensions?: string | Record<string, unknown> | null,
   *   descriptionHighlights?: string[],
   *   series?: import('../types/models.js').BookSeries | string | null,
   *   summaryPitch?: string | null,
   *   averageRatingProvider?: 'google-books' | 'open-library' | null
   * }} patch
   */
  async function updateBook(bookId, patch) {
    const existing = state.books.find((b) => b.id === bookId);
    if (!existing) throw new Error('Book not found.');

    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error('Book title is required.');
    }

    const nextSubtitle =
      patch.subtitle !== undefined
        ? String(patch.subtitle || '').trim().slice(0, 140) || undefined
        : existing.subtitle;

    let nextIsbn13 = existing.isbn13;
    let nextIsbn10 = existing.isbn10;
    if (patch.isbn !== undefined) {
      const isbnCheck = normalizeIsbn(patch.isbn);
      if (!isbnCheck.valid) {
        throw new Error(isbnCheck.error || 'Invalid ISBN.');
      }
      if (
        isbnCheck.isbn13 &&
        state.books.some((b) => b.id !== bookId && b.isbn13 === isbnCheck.isbn13)
      ) {
        throw new Error(`ISBN ${isbnCheck.isbn13} is already assigned to another book in your library.`);
      }
      nextIsbn13 = isbnCheck.isbn13;
      nextIsbn10 = isbnCheck.isbn10;
    }

    const nextWorkKey =
      patch.openLibraryWorkKey !== undefined
        ? normalizeOpenLibraryWorkKey(patch.openLibraryWorkKey)
        : existing.openLibraryWorkKey;
    const nextWikidataQid =
      patch.wikidataQid !== undefined
        ? normalizeWikidataQid(patch.wikidataQid)
        : existing.wikidataQid;

    const cleanedAuthors =
      patch.authors !== undefined
        ? patch.authors.map((a) => String(a || '').trim()).filter(Boolean)
        : existing.authors;
    const nextAuthors = cleanedAuthors.length > 0 ? cleanedAuthors : ['Unknown Author'];

    let nextCoverUrl = existing.coverUrl;
    if (patch.coverUrl !== undefined) {
      const rawCover = String(patch.coverUrl || '').trim();
      if (!rawCover) {
        nextCoverUrl = undefined;
      } else {
        const sanitized = sanitizeCoverUrl(rawCover);
        if (!sanitized) {
          throw new Error('Enter a valid HTTPS image URL or choose a photo.');
        }
        nextCoverUrl = sanitized;
      }
    }

    let nextPubYear = existing.publishedYear;
    if (patch.publishedYear !== undefined) {
      if (patch.publishedYear === null || patch.publishedYear === 0) {
        nextPubYear = undefined;
      } else if (patch.publishedYear >= 1800 && patch.publishedYear <= 2100) {
        nextPubYear = Math.trunc(patch.publishedYear);
      } else {
        nextPubYear = undefined;
      }
    }

    let nextPages = existing.pageCount;
    if (patch.pageCount !== undefined) {
      nextPages =
        patch.pageCount && patch.pageCount > 0 ? Math.trunc(patch.pageCount) : undefined;
    }

    const nextFormat =
      patch.format === null ? undefined : patch.format !== undefined ? patch.format || undefined : existing.format;
    const nextStage =
      patch.readingStage === null
        ? undefined
        : patch.readingStage !== undefined
          ? patch.readingStage || undefined
          : existing.readingStage;
    let nextAgeMin = existing.ageMin;
    let nextAgeMax = existing.ageMax;
    let nextTargetAgeRange = existing.targetAgeRange;
    if (patch.targetAgeRange === null || patch.ageMin === null || patch.ageMax === null) {
      nextAgeMin = undefined;
      nextAgeMax = undefined;
      nextTargetAgeRange = undefined;
    } else if (
      patch.targetAgeRange !== undefined ||
      patch.ageMin !== undefined ||
      patch.ageMax !== undefined
    ) {
      const resolvedMin =
        patch.targetAgeRange?.min !== undefined
          ? Math.max(0, Math.min(120, Math.trunc(Number(patch.targetAgeRange.min) || 0)))
          : patch.ageMin !== undefined
            ? Math.max(0, Math.min(120, Math.trunc(Number(patch.ageMin) || 0)))
            : existing.ageMin ?? 0;
      const resolvedMax =
        patch.targetAgeRange?.max !== undefined
          ? Math.max(resolvedMin, Math.min(120, Math.trunc(Number(patch.targetAgeRange.max) || resolvedMin)))
          : patch.ageMax !== undefined
            ? Math.max(resolvedMin, Math.min(120, Math.trunc(Number(patch.ageMax) || resolvedMin)))
            : Math.max(resolvedMin, existing.ageMax ?? resolvedMin);
      const synced = syncTargetAgeRange(
        patch.targetAgeRange,
        resolvedMin,
        resolvedMax,
        patch.targetAgeRange?.source ||
          (patch.ageMin !== undefined || patch.ageMax !== undefined
            ? 'manual'
            : existing.targetAgeRange?.source || 'manual')
      );
      nextAgeMin = synced.ageMin;
      nextAgeMax = synced.ageMax;
      nextTargetAgeRange = synced.targetAgeRange;
    }

    const rawSubjectsPatch = patch.subjects !== undefined ? patch.subjects : patch.categories;
    const nextSubjects =
      rawSubjectsPatch !== undefined
        ? normalizeBookSubjectList(rawSubjectsPatch, 16)
        : normalizeBookSubjectList(existing.subjects, 16);

    const existingTagMap = new Map(
      normalizeBookTags(existing.tags, { defaultSource: 'manual', maxTags: 30 }).map((t) => [
        t.slug,
        t,
      ])
    );
    const nextTags =
      patch.tags !== undefined
        ? normalizeBookTags(
            patch.tags.map((item) => {
              if (typeof item === 'string') {
                const slug = normalizeTagSlugValue(item);
                const existingStructured = existingTagMap.get(slug);
                if (existingStructured) return existingStructured;
                return normalizeBookTag(item, {
                  defaultSource: 'manual',
                  detail: 'user:edited',
                  confidence: 'high',
                });
              }
              return normalizeBookTag(item, { defaultSource: 'manual' });
            }),
            { defaultSource: 'manual', maxTags: 16 }
          )
        : normalizeBookTags(existing.tags, { defaultSource: 'rule', maxTags: 16 });

    const nextSummaryPitch =
      patch.summaryPitch !== undefined
        ? String(patch.summaryPitch || '').replace(/\s+/g, ' ').trim().slice(0, 240) || undefined
        : existing.summaryPitch;

    const nextSynopsis =
      patch.synopsis !== undefined
        ? cleanBookDescription(patch.synopsis || '') || undefined
        : patch.description !== undefined
          ? cleanBookDescription(patch.description || '') || undefined
          : existing.synopsis;

    const nextSeries =
      patch.series !== undefined ? normalizeBookSeries(patch.series, 'manual') : existing.series;

    const nextReadingLevelHint = nextStage
      ? inferReadingLevelHint({
          readingStage: nextStage,
          format: nextFormat,
          pageCount: nextPages,
          tags: getBookTagSlugs({ tags: nextTags }),
          textCorpus: [nextTitle, nextSynopsis, getBookSeriesName({ series: nextSeries })]
            .filter(Boolean)
            .join(' '),
        })
      : undefined;

    const nextCollectionStatus =
      patch.collectionStatus !== undefined
        ? normalizeCollectionStatus(patch.collectionStatus)
        : existing.collectionStatus;
    const nextCondition =
      patch.condition !== undefined
        ? normalizeBookCondition(patch.condition)
        : existing.condition;
    const nextLovedByProfileIds =
      patch.lovedByProfileIds !== undefined
        ? normalizeLovedByProfileIds(patch.lovedByProfileIds)
        : normalizeLovedByProfileIds(existing.lovedByProfileIds);
    const nextOwners =
      patch.owners !== undefined ? normalizeOwnersList(patch.owners) : existing.owners;

    const coverChanged = patch.coverUrl !== undefined && nextCoverUrl !== existing.coverUrl;
    const coverCleared = patch.coverUrl !== undefined && !nextCoverUrl;
    let nextDominantColor = existing.dominantColor;
    let nextDominantColorSource = existing.dominantColorSource;
    let nextDominantColorSwatches = existing.dominantColorSwatches;
    let nextDominantColorMode = existing.dominantColorMode;

    if (patch.dominantColor !== undefined) {
      nextDominantColor = patch.dominantColor ? normalizeHexColor(patch.dominantColor) : undefined;
      nextDominantColorSource = nextDominantColor
        ? patch.dominantColorSource === 'manual'
          ? 'manual'
          : 'auto'
        : undefined;
      if (!nextDominantColor) {
        nextDominantColorSwatches = undefined;
        nextDominantColorMode = undefined;
      }
    } else if (coverChanged || coverCleared) {
      // Clear cached tint & swatches when cover art changes or is cleared so precomputation refreshes cleanly
      nextDominantColor = undefined;
      nextDominantColorSource = undefined;
      nextDominantColorSwatches = undefined;
      nextDominantColorMode = undefined;
    }

    if (patch.dominantColorSwatches !== undefined) {
      nextDominantColorSwatches =
        patch.dominantColorSwatches === null
          ? undefined
          : normalizeSwatchList(patch.dominantColorSwatches);
    }
    if (patch.dominantColorMode !== undefined) {
      nextDominantColorMode =
        patch.dominantColorMode === null ? undefined : normalizeTintMode(patch.dominantColorMode);
    } else if (patch.dominantColor !== undefined && nextDominantColor && !nextDominantColorMode) {
      nextDominantColorMode = normalizeTintMode(state.settings?.dynamicCoverTintMode);
    }

    const nextDescriptionHighlights =
      patch.descriptionHighlights !== undefined
        ? Array.isArray(patch.descriptionHighlights) && patch.descriptionHighlights.length > 0
          ? patch.descriptionHighlights.map((/** @type {unknown} */ h) => String(h || '').trim()).filter(Boolean).slice(0, 5)
          : undefined
        : existing.descriptionHighlights;
    const nextAverageRatingProvider =
      patch.averageRatingProvider !== undefined
        ? patch.averageRatingProvider || undefined
        : existing.averageRatingProvider;

    const nextExcludeFromRotations =
      patch.excludeFromRotations !== undefined
        ? Boolean(patch.excludeFromRotations)
        : existing.excludeFromRotations;
    const nextNeedsScanReview =
      patch.needsScanReview !== undefined
        ? Boolean(patch.needsScanReview)
        : existing.needsScanReview;
    const nextVerifiedAt =
      patch.verifiedAt !== undefined
        ? patch.verifiedAt || undefined
        : existing.verifiedAt;
    const nextLanguage =
      patch.language !== undefined
        ? normalizeBookLanguage(patch.language) || undefined
        : normalizeBookLanguage(existing.language) || undefined;
    const nextPublisher =
      patch.publisher !== undefined
        ? String(patch.publisher || '').trim() || undefined
        : existing.publisher;
    const nextEdition =
      patch.edition !== undefined
        ? String(patch.edition || '').trim().slice(0, 120) || undefined
        : existing.edition;

    let nextEstimatedValue = existing.estimatedValue;
    if (patch.estimatedValue !== undefined) {
      if (patch.estimatedValue === null || Number.isNaN(Number(patch.estimatedValue))) {
        nextEstimatedValue = undefined;
      } else {
        const val = Number(patch.estimatedValue);
        nextEstimatedValue = val >= 0 ? Math.round(val * 100) / 100 : undefined;
      }
    }
    const nextEstimatedCurrency =
      patch.estimatedCurrency !== undefined
        ? String(patch.estimatedCurrency || '').trim().toUpperCase().slice(0, 6) || undefined
        : existing.estimatedCurrency;

    let nextListPriceAmount = existing.listPriceAmount;
    if (patch.listPriceAmount !== undefined) {
      const val = Number(patch.listPriceAmount);
      nextListPriceAmount =
        patch.listPriceAmount !== null && Number.isFinite(val) && val >= 0
          ? Math.round(val * 100) / 100
          : undefined;
    }
    const nextListPriceCurrency =
      patch.listPriceCurrency !== undefined
        ? String(patch.listPriceCurrency || '').trim().toUpperCase().slice(0, 6) || undefined
        : existing.listPriceCurrency;

    let nextDimensions = existing.dimensions;
    if (patch.dimensions !== undefined) {
      if (patch.dimensions === null) {
        nextDimensions = undefined;
      } else if (typeof patch.dimensions === 'string') {
        nextDimensions = patch.dimensions.trim().slice(0, 80) || undefined;
      } else if (typeof patch.dimensions === 'object') {
        nextDimensions = patch.dimensions;
      }
    }

    const nextContributors =
      patch.contributors !== undefined
        ? patch.contributors
            .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
            .map((c) => ({
              name: String(c.name).trim(),
              ...(typeof c.role === 'string' && c.role.trim() ? { role: String(c.role).trim() } : {}),
            }))
        : existing.contributors;

    /** @type {import('../types/models.js').Book} */
    const updatedBook = {
      id: existing.id,
      ...(existing.book_key ? { book_key: existing.book_key } : {}),
      isbn13: nextIsbn13,
      ...(nextIsbn10 ? { isbn10: nextIsbn10 } : {}),
      ...(nextWorkKey ? { openLibraryWorkKey: nextWorkKey } : {}),
      ...(nextWikidataQid ? { wikidataQid: nextWikidataQid } : {}),
      title: nextTitle,
      ...(nextSubtitle ? { subtitle: nextSubtitle } : {}),
      authors: nextAuthors,
      ...(Array.isArray(nextContributors) && nextContributors.length > 0
        ? { contributors: nextContributors }
        : {}),
      ...(nextPubYear ? { publishedYear: nextPubYear } : {}),
      ...(nextPages ? { pageCount: nextPages } : {}),
      ...(nextFormat ? { format: nextFormat } : {}),
      ...(nextTargetAgeRange ? { targetAgeRange: nextTargetAgeRange } : {}),
      ...(typeof nextAgeMin === 'number' ? { ageMin: nextAgeMin } : {}),
      ...(typeof nextAgeMax === 'number' ? { ageMax: nextAgeMax } : {}),
      ...(nextStage ? { readingStage: nextStage } : {}),
      ...(nextReadingLevelHint ? { readingLevelHint: nextReadingLevelHint } : {}),
      subjects: nextSubjects,
      tags: nextTags,
      ...(nextCollectionStatus ? { collectionStatus: nextCollectionStatus } : {}),
      ...(nextCondition ? { condition: nextCondition } : {}),
      ...(nextLovedByProfileIds.length > 0 ? { lovedByProfileIds: nextLovedByProfileIds } : {}),
      ...(nextOwners && nextOwners.length > 0 ? { owners: nextOwners } : {}),
      ...(nextCoverUrl ? { coverUrl: nextCoverUrl } : {}),
      ...(nextSummaryPitch ? { summaryPitch: nextSummaryPitch } : {}),
      ...(nextSynopsis ? { synopsis: nextSynopsis } : {}),
      ...(nextDescriptionHighlights && nextDescriptionHighlights.length > 0
        ? { descriptionHighlights: nextDescriptionHighlights }
        : {}),
      ...(nextSeries ? { series: nextSeries } : {}),
      ...(nextDominantColor ? { dominantColor: nextDominantColor } : {}),
      ...(nextDominantColor && nextDominantColorSource
        ? { dominantColorSource: nextDominantColorSource }
        : {}),
      ...(nextDominantColorSwatches ? { dominantColorSwatches: nextDominantColorSwatches } : {}),
      ...(nextDominantColorMode ? { dominantColorMode: nextDominantColorMode } : {}),
      ...(nextExcludeFromRotations ? { excludeFromRotations: true } : {}),
      ...(Array.isArray(existing.bookNotes) && existing.bookNotes.length > 0
        ? { bookNotes: existing.bookNotes }
        : {}),
      ...(Array.isArray(existing.recordings) && existing.recordings.length > 0
        ? { recordings: existing.recordings }
        : {}),
      ...(nextNeedsScanReview !== undefined ? { needsScanReview: nextNeedsScanReview } : {}),
      ...(nextVerifiedAt ? { verifiedAt: nextVerifiedAt } : {}),
      ...(existing.userRatings && typeof existing.userRatings === 'object'
        ? { userRatings: { ...existing.userRatings } }
        : {}),
      ...(typeof existing.averageRating === 'number' ? { averageRating: existing.averageRating } : {}),
      ...(typeof existing.ratingsCount === 'number' ? { ratingsCount: existing.ratingsCount } : {}),
      ...(nextAverageRatingProvider ? { averageRatingProvider: nextAverageRatingProvider } : {}),
      ...(nextPublisher ? { publisher: nextPublisher } : {}),
      ...(nextEdition ? { edition: nextEdition } : {}),
      ...(nextEstimatedValue !== undefined ? { estimatedValue: nextEstimatedValue } : {}),
      ...(nextEstimatedCurrency ? { estimatedCurrency: nextEstimatedCurrency } : {}),
      ...(nextListPriceAmount !== undefined ? { listPriceAmount: nextListPriceAmount } : {}),
      ...(nextListPriceCurrency ? { listPriceCurrency: nextListPriceCurrency } : {}),
      ...(existing.previewLink ? { previewLink: existing.previewLink } : {}),
      ...(nextLanguage ? { language: nextLanguage } : {}),
      ...(nextDimensions ? { dimensions: nextDimensions } : {}),
      ...(Array.isArray(existing.neighbors) && existing.neighbors.length > 0
        ? { neighbors: existing.neighbors }
        : {}),
      spineColor: existing.spineColor,
      addedAt: existing.addedAt,
      ...(existing.lastRotatedAt ? { lastRotatedAt: existing.lastRotatedAt } : {}),
      ...(typeof existing.rotationCount === 'number'
        ? { rotationCount: existing.rotationCount }
        : {}),
      ...(Array.isArray(existing.rotationHistory) && existing.rotationHistory.length > 0
        ? { rotationHistory: existing.rotationHistory }
        : {}),
      ...(existing.lastReadAt ? { lastReadAt: existing.lastReadAt } : {}),
      ...(typeof existing.editionCount === 'number' ? { editionCount: existing.editionCount } : {}),
      ...(existing.discoveredAt ? { discoveredAt: existing.discoveredAt } : {}),
      ...(existing.discoveryQuery ? { discoveryQuery: existing.discoveryQuery } : {}),
      ...(existing.discoveryShelfKey ? { discoveryShelfKey: existing.discoveryShelfKey } : {}),
      ...(nextLovedByProfileIds.length > 0 ? { lovedByProfileIds: nextLovedByProfileIds } : {}),
      ...(existing.discardedAt ? { discardedAt: existing.discardedAt } : {}),
      ...(Array.isArray(existing.discardedByProfileIds) && existing.discardedByProfileIds.length > 0
        ? { discardedByProfileIds: existing.discardedByProfileIds }
        : {}),
      sources: existing.sources,
    };

    await commitFast(
      {
        ...state,
        books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
      },
      { awaitPersist: false }
    );
    const fieldDiffs = diffBookFieldOverrides(existing, updatedBook, {
      profileId: state.activeProfileId,
    });
    if (fieldDiffs.length > 0) {
      applyOverridesToCatalogCacheInPlace(fieldDiffs);
      void syncService.enqueueBookOverrides(fieldDiffs).catch((err) => {
        console.warn('Failed to enqueue book overrides:', err);
      });
    }
    if (
      normalizeCollectionStatus(existing.collectionStatus) !== 'wishlist' &&
      normalizeCollectionStatus(updatedBook.collectionStatus) === 'wishlist'
    ) {
      void syncService.recordInteractionEvent({
        event_type: 'wishlist',
        signal_kind: 'explicit',
        book: updatedBook,
        profileId: state.activeProfileId,
        payload: { title: updatedBook.title },
      });
    }
    if (coverChanged && nextCoverUrl && !nextDominantColor) {
      resolveAndPersistBookCoverTint(updatedBook.id, nextCoverUrl);
    }
    notify(`Updated "${updatedBook.title}".`, 'success');
    return updatedBook;
  }

  /**
   * Toggles a book's Loved favorite flag for the active (or given) reader profile.
   * @param {string} bookId
   * @param {boolean} [nextValueOverride]
   * @param {string} [profileId]
   */
  async function toggleBookLoved(bookId, nextValueOverride, profileId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return null;
    const effectiveProfileId =
      String(profileId || state.activeProfileId || state.profiles[0]?.id || 'shared').trim() ||
      'shared';
    const currentList = normalizeLovedByProfileIds(target.lovedByProfileIds);
    const currentlyLoved = currentList.includes(effectiveProfileId);
    const nextLoved =
      typeof nextValueOverride === 'boolean' ? nextValueOverride : !currentlyLoved;
    if (currentlyLoved === nextLoved) return target;
    const nextList = nextLoved
      ? normalizeLovedByProfileIds([...currentList, effectiveProfileId])
      : currentList.filter((pid) => pid !== effectiveProfileId);
    /** @type {import('../types/models.js').Book} */
    const updatedBook = { ...target };
    if (nextList.length > 0) {
      updatedBook.lovedByProfileIds = nextList;
    } else {
      delete updatedBook.lovedByProfileIds;
    }
    delete updatedBook.loved;
    await commitFast(
      {
        ...state,
        books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
      },
      { awaitPersist: false }
    );
    void syncService.recordInteractionEvent({
      event_type: 'heart',
      signal_kind: 'explicit',
      book: updatedBook,
      profileId: effectiveProfileId,
      payload: { loved: nextLoved },
    });
    notify(
      nextLoved
        ? `Marked "${target.title}" as Loved.`
        : `Removed Loved mark from "${target.title}".`,
      'info'
    );
    return updatedBook;
  }

  /**
   * Sets or updates a book's user rating (1 to 5 stars) scoped to the active or given reader profile.
   * @param {string} bookId
   * @param {number} rating
   * @param {string} [profileId]
   */
  async function setUserRating(bookId, rating, profileId) {
    const cleanRating = Math.max(0, Math.min(5, Math.trunc(Number(rating) || 0)));
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return null;

    const effectiveProfileId =
      String(profileId || state.activeProfileId || state.profiles[0]?.id || 'shared').trim() ||
      'shared';
    const readerProfile = state.profiles.find((p) => p.id === effectiveProfileId);

    const nextRatings =
      target.userRatings && typeof target.userRatings === 'object'
        ? { ...target.userRatings }
        : {};
    if (cleanRating > 0) {
      nextRatings[effectiveProfileId] = cleanRating;
    } else {
      delete nextRatings[effectiveProfileId];
    }

    /** @type {import('../types/models.js').Book} */
    const updatedBook = { ...target, userRatings: nextRatings };

    await commitFast({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    void syncService.recordInteractionEvent({
      event_type: 'rating',
      signal_kind: 'explicit',
      book: updatedBook,
      profileId: effectiveProfileId,
      payload: { rating: cleanRating },
    });

    const readerPrefix = readerProfile?.name ? `${readerProfile.name} rated` : 'Rated';
    notify(
      cleanRating > 0
        ? `${readerPrefix} "${target.title}" ${cleanRating} star${cleanRating === 1 ? '' : 's'}.`
        : `Removed${readerProfile?.name ? ` ${readerProfile.name}’s` : ''} rating from "${target.title}".`,
      'info'
    );
    return updatedBook;
  }

  /**
   * Appends a quote or reading note with reader attribution and optional photo onto a catalog book.
   * @param {string} bookId
   * @param {{ text?: string, imageDataUrl?: string, authorProfileId?: string, forProfileId?: string }} input
   */
  async function addBookNote(bookId, input) {
    const cleanText = String(input?.text || '').trim().slice(0, 1500);
    const cleanImage =
      typeof input?.imageDataUrl === 'string' && input.imageDataUrl.startsWith('data:image/')
        ? input.imageDataUrl
        : '';
    if (!cleanText && !cleanImage) {
      throw new Error('Enter a quote, note, or photo before saving.');
    }
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');

    const existingList = Array.isArray(target.bookNotes) ? [...target.bookNotes] : [];

    /** @type {import('../types/models.js').BookNote} */
    const newNote = {
      id: createId('note'),
      text: cleanText,
      ...(cleanImage ? { imageDataUrl: cleanImage } : {}),
      ...(input.authorProfileId ? { authorProfileId: String(input.authorProfileId) } : {}),
      ...(input.forProfileId ? { forProfileId: String(input.forProfileId) } : {}),
      createdAt: new Date().toISOString(),
    };

    const nextList = [newNote, ...existingList];
    const updatedBook = {
      ...target,
      bookNotes: nextList,
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    void syncService.recordInteractionEvent({
      event_type: 'note_added',
      signal_kind: 'explicit',
      book: updatedBook,
      profileId: input.authorProfileId || state.activeProfileId,
      payload: { hasImage: Boolean(cleanImage), textLength: cleanText.length },
    });
    notify(`Saved note for "${target.title}".`, 'success');
    return newNote;
  }

  /**
   * Updates an existing attributed quote or note on a catalog book.
   * @param {string} bookId
   * @param {string} noteId
   * @param {{ text?: string, imageDataUrl?: string, authorProfileId?: string, forProfileId?: string }} patch
   */
  async function updateBookNote(bookId, noteId, patch) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    const existingList = Array.isArray(target.bookNotes) ? [...target.bookNotes] : [];
    const noteIndex = existingList.findIndex((n) => n.id === noteId);
    if (noteIndex === -1) throw new Error('Note not found.');

    const current = existingList[noteIndex];
    const nextText =
      patch.text !== undefined ? String(patch.text || '').trim().slice(0, 1500) : current.text || '';
    const nextImage =
      patch.imageDataUrl !== undefined
        ? typeof patch.imageDataUrl === 'string' && patch.imageDataUrl.startsWith('data:image/')
          ? patch.imageDataUrl
          : ''
        : current.imageDataUrl || '';
    if (!nextText && !nextImage) throw new Error('Note text or photo cannot be empty.');

    /** @type {import('../types/models.js').BookNote} */
    const nextNote = {
      ...current,
      text: nextText,
      ...(nextImage ? { imageDataUrl: nextImage } : {}),
      ...(patch.authorProfileId !== undefined
        ? patch.authorProfileId
          ? { authorProfileId: String(patch.authorProfileId) }
          : {}
        : current.authorProfileId
          ? { authorProfileId: current.authorProfileId }
          : {}),
      ...(patch.forProfileId !== undefined
        ? patch.forProfileId
          ? { forProfileId: String(patch.forProfileId) }
          : {}
        : current.forProfileId
          ? { forProfileId: current.forProfileId }
          : {}),
      updatedAt: new Date().toISOString(),
    };
    if (!nextImage) delete nextNote.imageDataUrl;
    if (patch.authorProfileId === '') delete nextNote.authorProfileId;
    if (patch.forProfileId === '') delete nextNote.forProfileId;

    const nextList = existingList.map((n, idx) => (idx === noteIndex ? nextNote : n));
    const updatedBook = {
      ...target,
      bookNotes: nextList,
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify('Updated quote & note.', 'success');
    return nextNote;
  }

  /**
   * Deletes an attributed quote or note from a catalog book.
   * @param {string} bookId
   * @param {string} noteId
   */
  async function deleteBookNote(bookId, noteId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return false;
    const existingList = Array.isArray(target.bookNotes) ? [...target.bookNotes] : [];
    const nextList = existingList.filter((n) => n.id !== noteId);
    if (nextList.length === existingList.length) return false;

    const updatedBook = { ...target };
    if (nextList.length > 0) {
      updatedBook.bookNotes = nextList;
    } else {
      delete updatedBook.bookNotes;
    }
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify('Removed note.', 'info');
    return true;
  }

  /**
   * Saves a voice/reading audio clip in IndexedDB and attaches its metadata to the book.
   * @param {string} bookId
   * @param {{
   *   blob: any,
   *   durationSec: number,
   *   mimeType?: string,
   *   title?: string,
   *   authorProfileId?: string,
   *   forProfileId?: string
   * }} input
   */
  async function addBookRecording(bookId, input) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    if (!input || !input.blob) throw new Error('Missing audio recording data.');

    const recId = createId('rec');
    await saveBookAudioBlob(recId, input.blob);

    /** @type {import('../types/models.js').BookAudioRecording} */
    const recording = {
      id: recId,
      ...(input.title && String(input.title).trim()
        ? { title: String(input.title).trim().slice(0, 80) }
        : {}),
      durationSec: Math.max(0, Math.round((Number(input.durationSec) || 0) * 10) / 10),
      mimeType: String(input.mimeType || input.blob.type || 'audio/webm'),
      ...(input.authorProfileId ? { authorProfileId: String(input.authorProfileId) } : {}),
      ...(input.forProfileId ? { forProfileId: String(input.forProfileId) } : {}),
      createdAt: new Date().toISOString(),
    };

    const existingRecs = Array.isArray(target.recordings) ? target.recordings : [];
    const updatedBook = {
      ...target,
      recordings: [recording, ...existingRecs],
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    void syncService.recordInteractionEvent({
      event_type: 'audio_save',
      signal_kind: 'explicit',
      book: updatedBook,
      profileId: input.authorProfileId || state.activeProfileId,
      payload: { recordingId: recording.id, durationSec: recording.durationSec },
    });
    notify(`Saved audio recording for "${target.title}".`, 'success');
    return recording;
  }

  /**
   * Updates metadata (title, recorder attribution, target reader) on an existing audio clip.
   * @param {string} bookId
   * @param {string} recordingId
   * @param {{ title?: string, authorProfileId?: string, forProfileId?: string }} patch
   */
  async function updateBookRecording(bookId, recordingId, patch) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    const existingRecs = Array.isArray(target.recordings) ? target.recordings : [];
    const recIdx = existingRecs.findIndex((r) => r.id === recordingId);
    if (recIdx === -1) throw new Error('Recording not found.');

    const current = existingRecs[recIdx];
    /** @type {import('../types/models.js').BookAudioRecording} */
    const nextRec = { ...current };
    if (patch.title !== undefined) {
      const cleanTitle = String(patch.title || '').trim().slice(0, 80);
      if (cleanTitle) {
        nextRec.title = cleanTitle;
      } else {
        delete nextRec.title;
      }
    }
    if (patch.authorProfileId !== undefined) {
      if (patch.authorProfileId) {
        nextRec.authorProfileId = String(patch.authorProfileId);
      } else {
        delete nextRec.authorProfileId;
      }
    }
    if (patch.forProfileId !== undefined) {
      if (patch.forProfileId) {
        nextRec.forProfileId = String(patch.forProfileId);
      } else {
        delete nextRec.forProfileId;
      }
    }

    const nextRecs = existingRecs.map((r, idx) => (idx === recIdx ? nextRec : r));
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? { ...target, recordings: nextRecs } : b)),
    });
    notify('Updated audio recording.', 'success');
    return nextRec;
  }

  /**
   * Removes an audio recording metadata entry and deletes its binary blob from IndexedDB.
   * @param {string} bookId
   * @param {string} recordingId
   */
  async function deleteBookRecording(bookId, recordingId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return false;
    const existingRecs = Array.isArray(target.recordings) ? target.recordings : [];
    const nextRecs = existingRecs.filter((r) => r.id !== recordingId);
    if (nextRecs.length === existingRecs.length) return false;

    await deleteBookAudioBlob(recordingId);
    const updatedBook = { ...target };
    if (nextRecs.length > 0) {
      updatedBook.recordings = nextRecs;
    } else {
      delete updatedBook.recordings;
    }
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify('Deleted audio recording.', 'info');
    return true;
  }

  /**
   * Toggles whether a book is eligible for automated shelf rotations.
   * @param {string} bookId
   */
  async function toggleBookRotationEligibility(bookId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return null;
    const nextExcluded = !target.excludeFromRotations;
    const updatedBook = { ...target };
    if (nextExcluded) {
      updatedBook.excludeFromRotations = true;
    } else {
      delete updatedBook.excludeFromRotations;
    }
    await commitFast({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify(
      nextExcluded
        ? `Excluded "${target.title}" from shelf rotations.`
        : `Included "${target.title}" in shelf rotations.`,
      'info'
    );
    return updatedBook;
  }

  /**
   * Silently caches a sampled dominant cover hex color + palette swatches onto a book record without triggering a toast,
   * or stores/clears a manual swatch override when requested.
   * @param {string} bookId
   * @param {string | null | undefined} rawHex
   * @param {{
   *   manual?: boolean,
   *   swatches?: string[],
   *   mode?: import('../types/models.js').DynamicCoverTintMode,
   *   byMode?: { prominent?: string, dominant?: string, soft?: string }
   * }} [options]
   * @returns {Promise<import('../types/models.js').Book | null>}
   */
  async function setBookDominantColor(bookId, rawHex, options = {}) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return null;
    if (!rawHex) {
      if (
        !target.dominantColor &&
        !target.dominantColorSource &&
        !target.dominantColorSwatches &&
        !target.dominantColorMode &&
        !target.dominantColorByMode
      ) {
        return target;
      }
      const {
        dominantColor: _removedColor,
        dominantColorSource: _removedSrc,
        dominantColorSwatches: _removedSwatches,
        dominantColorMode: _removedMode,
        dominantColorByMode: _removedByMode,
        ...restRaw
      } = target;
      const rest = /** @type {import('../types/models.js').Book} */ (restRaw);
      await commit({
        ...state,
        books: state.books.map((b) => (b.id === bookId ? rest : b)),
      });
      return rest;
    }
    const cleanHex = normalizeHexColor(rawHex);
    if (!cleanHex) return null;
    /** @type {'manual' | 'auto'} */
    const nextSource = options.manual ? 'manual' : 'auto';
    const nextSwatches = normalizeSwatchList(options.swatches) || target.dominantColorSwatches;
    const nextMode =
      options.mode !== undefined
        ? normalizeTintMode(options.mode)
        : target.dominantColorMode || normalizeTintMode(state.settings?.dynamicCoverTintMode);
    const nextByMode = options.byMode
      ? { ...(target.dominantColorByMode || {}), ...options.byMode }
      : target.dominantColorByMode;
    if (
      target.dominantColor === cleanHex &&
      target.dominantColorSource === nextSource &&
      target.dominantColorMode === nextMode &&
      JSON.stringify(target.dominantColorSwatches || []) === JSON.stringify(nextSwatches || []) &&
      JSON.stringify(target.dominantColorByMode || {}) === JSON.stringify(nextByMode || {})
    ) {
      return target;
    }
    /** @type {import('../types/models.js').Book} */
    const updatedBook = {
      ...target,
      dominantColor: cleanHex,
      dominantColorSource: nextSource,
      dominantColorMode: nextMode,
      ...(nextByMode ? { dominantColorByMode: nextByMode } : {}),
      ...(nextSwatches ? { dominantColorSwatches: nextSwatches } : {}),
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    return updatedBook;
  }

  /**
   * Appends a single sanitized tag to an existing catalog book with manual provenance.
   * @param {string} bookId
   * @param {string} rawTag
   */
  async function addBookTag(bookId, rawTag) {
    const clean = sanitizeTag(rawTag);
    if (!clean) {
      throw new Error('Enter a valid topic tag (2–22 letters, numbers, or hyphens).');
    }
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    const existingSlugs = getBookTagSlugs(target);
    if (existingSlugs.includes(clean)) {
      notify(`Tag "${clean}" is already on "${target.title}".`, 'info');
      return target;
    }

    /** @type {import('../types/models.js').BookTag} */
    const newTag = {
      slug: clean,
      label: humanizeTagSlug(clean),
      source: 'manual',
      detail: 'user:added',
      confidence: 'high',
    };
    const updatedTags = mergeStructuredBookTags([newTag], target.tags, { maxTags: 16 });
    const updatedBook = {
      ...target,
      tags: updatedTags,
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify(`Added topic "${clean}" to "${target.title}".`, 'success');
    return updatedBook;
  }

  /**
   * Removes a tag from an existing catalog book by slug.
   * @param {string} bookId
   * @param {string} tagToRemove
   */
  async function removeBookTag(bookId, tagToRemove) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return;
    const cleanRemove = normalizeTagSlugValue(tagToRemove);
    const nextTags = normalizeBookTags(target.tags, { defaultSource: 'rule', maxTags: 20 }).filter(
      (t) => t.slug !== cleanRemove
    );
    const updatedBook = { ...target, tags: nextTags };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
  }

  /**
   * Runs Local Rule-Based Tagging + optional opted-in AI enrichment on a single catalog book.
   * @param {string} bookId
   */
  async function enrichSingleBook(bookId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');

    const res = await tagging.enrichBook(
      {
        title: target.title,
        ...(target.subtitle ? { subtitle: target.subtitle } : {}),
        authors: target.authors,
        isbn13: target.isbn13,
        format: target.format,
        pageCount: target.pageCount,
        publishedYear: target.publishedYear,
        ageMin: target.ageMin,
        ageMax: target.ageMax,
        readingStage: target.readingStage,
        language: target.language,
        edition: target.edition,
        bookNotes: target.bookNotes,
        synopsis: getBookSynopsis(target),
        summary: getBookSynopsis(target),
        subjects: getBookSubjects(target),
        ...(target.series ? { series: target.series } : {}),
        tags: target.tags,
        usageContext: buildBookUsagePayload(target, state),
      },
      state.settings,
      { forceLocalRules: true, preserveExplicitAgeAndStage: true }
    );

    const nextSources =
      res.aiProvenance && !target.sources.some((s) => s.provider === res.aiProvenance?.provider)
        ? [...target.sources, res.aiProvenance]
        : target.sources;

    const updatedBook = {
      ...target,
      tags: res.tags,
      ...(res.readingLevelHint ? { readingLevelHint: res.readingLevelHint } : {}),
      sources: nextSources,
    };

    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });

    const sourceLabel = res.usedAi ? `Local Rules + ${res.adapterId}` : 'Local Rules';
    const addedLabels = res.addedTags.map((t) => t.slug).join(', ');
    notify(
      res.addedTags.length > 0
        ? `Added ${res.addedTags.length} tag(s) (${addedLabels}) via ${sourceLabel}.`
        : `Verified tags & reading hint for "${target.title}" (${sourceLabel}).`,
      'success'
    );
    return res;
  }

  /**
   * Re-enriches all books in the family catalog using Local Rules + optional opted-in AI adapter.
   */
  async function enrichAllCatalogBooks() {
    if (state.books.length === 0) {
      notify('Add books to your catalog first.', 'info');
      return { updatedBooksCount: 0, newTagsCount: 0, usedAiCount: 0 };
    }

    let updatedBooksCount = 0;
    let newTagsCount = 0;
    let usedAiCount = 0;

    /** @type {import('../types/models.js').Book[]} */
    const nextBooks = [];

    for (const book of state.books) {
      const res = await tagging.enrichBook(
        {
          title: book.title,
          ...(book.subtitle ? { subtitle: book.subtitle } : {}),
          authors: book.authors,
          isbn13: book.isbn13,
          format: book.format,
          pageCount: book.pageCount,
          publishedYear: book.publishedYear,
          ageMin: book.ageMin,
          ageMax: book.ageMax,
          readingStage: book.readingStage,
          language: book.language,
          edition: book.edition,
          bookNotes: book.bookNotes,
          synopsis: getBookSynopsis(book),
          summary: getBookSynopsis(book),
          subjects: getBookSubjects(book),
          ...(book.series ? { series: book.series } : {}),
          tags: book.tags,
          usageContext: buildBookUsagePayload(book, state),
        },
        state.settings,
        { forceLocalRules: true, preserveExplicitAgeAndStage: true }
      );

      if (res.usedAi) usedAiCount += 1;
      newTagsCount += res.addedTags.length;

      const changed =
        res.addedTags.length > 0 ||
        (res.readingLevelHint && res.readingLevelHint !== book.readingLevelHint);

      if (changed) updatedBooksCount += 1;

      const nextSources =
        res.aiProvenance && !book.sources.some((s) => s.provider === res.aiProvenance?.provider)
          ? [...book.sources, res.aiProvenance]
          : book.sources;

      nextBooks.push({
        ...book,
        tags: res.tags,
        ...(res.readingLevelHint ? { readingLevelHint: res.readingLevelHint } : {}),
        sources: nextSources,
      });
    }

    await commit({
      ...state,
      books: nextBooks,
    });

    notify(
      `Catalog enrichment complete: ${updatedBooksCount} of ${state.books.length} books updated (${newTagsCount} new tags).`,
      'success'
    );
    return { updatedBooksCount, newTagsCount, usedAiCount };
  }

  /**
   * Returns the archived raw provider & Gemini payloads from `book_payloads` for a book.
   * @param {string} bookId
   */
  async function getBookPayloadArchive(bookId) {
    return storage.getBookPayload(bookId);
  }

  /**
   * Offline recomputation of deterministic provider & rule tags from archived `book_payloads`
   * for a single book without any external API requests, preserving `manual` and `gemini` tags.
   * @param {string} bookId
   */
  async function recomputeBookRulesFromPayload(bookId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    const archive = await storage.getBookPayload(bookId);
    const res = recomputeBookFromPayloads(target, archive, state.settings?.taggingRules, {
      autoInferAgeRange: state.settings?.autoInferAgeRange === true,
    });
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? res.updatedBook : b)),
    });
    notify(
      `Offline re-tag complete for "${target.title}" (+${res.addedCount} / -${res.removedRuleCount} rule tags).`,
      'success'
    );
    return res;
  }

  /**
   * Utility action: recomputes rule-based & deterministic provider tags across the entire
   * library strictly offline from archived `book_payloads` while preserving `manual` and `gemini` tags.
   */
  async function recomputeLibraryRulesFromPayloads() {
    if (state.books.length === 0) {
      notify('Add books to your catalog first.', 'info');
      return { updatedBooksCount: 0, addedRuleTagsCount: 0, removedRuleTagsCount: 0 };
    }
    const allPayloads = await storage.getAllBookPayloads();
    const byBookId = new Map(allPayloads.map((p) => [p.bookId, p]));

    let updatedBooksCount = 0;
    let addedRuleTagsCount = 0;
    let removedRuleTagsCount = 0;

    /** @type {import('../types/models.js').Book[]} */
    const nextBooks = [];

    for (const book of state.books) {
      const archive = byBookId.get(book.id) || null;
      const res = recomputeBookFromPayloads(book, archive, state.settings?.taggingRules, {
        autoInferAgeRange: state.settings?.autoInferAgeRange === true,
      });
      addedRuleTagsCount += res.addedCount;
      removedRuleTagsCount += res.removedRuleCount;
      if (JSON.stringify(res.updatedBook) !== JSON.stringify(book)) {
        updatedBooksCount += 1;
      }
      nextBooks.push(res.updatedBook);
    }

    await commit({
      ...state,
      books: nextBooks,
    });

    notify(
      `Offline library re-tag complete: ${updatedBooksCount} books updated (+${addedRuleTagsCount} / -${removedRuleTagsCount} rule tags, manual & Gemini preserved).`,
      'success'
    );
    return { updatedBooksCount, addedRuleTagsCount, removedRuleTagsCount };
  }

  /**
   * Fetches structured Wikidata (`series P179`, `genres P136`, `subjects P921`, `wikidataQid`)
   * and Wikipedia REST summary extract + archives untouched JSON payloads in `book_payloads`.
   * @param {string} bookId
   * @param {{ enrichBookWithWikimedia: (bookInput: any) => Promise<any> }} catalogService
   */
  async function enrichBookFromWikimedia(bookId, catalogService) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    if (!catalogService || typeof catalogService.enrichBookWithWikimedia !== 'function') {
      throw new Error('Wikimedia catalog service is unavailable.');
    }

    const wikiRes = await catalogService.enrichBookWithWikimedia({
      title: target.title,
      authors: target.authors,
      isbn13: target.isbn13,
      openLibraryWorkKey: target.openLibraryWorkKey,
      wikidataQid: target.wikidataQid,
    });

    const nextQid = normalizeWikidataQid(wikiRes.wikidataQid || target.wikidataQid);
    const nextSeries =
      wikiRes.series && (!target.series || (wikiRes.series.number !== undefined && target.series.number === undefined))
        ? normalizeBookSeries(wikiRes.series)
        : target.series;
    const nextSubjects = normalizeBookSubjectList(
      [...getBookSubjects(target), ...(wikiRes.subjects || [])],
      16
    );
    const nextSynopsis =
      wikiRes.synopsis && (!target.synopsis || target.synopsis.length < 140)
        ? cleanBookDescription(wikiRes.synopsis) || target.synopsis
        : target.synopsis;
    const mergedTags = mergeStructuredBookTags(target.tags, wikiRes.tags || [], { maxTags: 16 });
    const syncedAge = syncTargetAgeRange(
      target.targetAgeRange || wikiRes.targetAgeRange,
      target.ageMin ?? wikiRes.targetAgeRange?.min,
      target.ageMax ?? wikiRes.targetAgeRange?.max
    );

    const nextSources = [...target.sources];
    for (const incomingSrc of wikiRes.sources || []) {
      const idx = nextSources.findIndex(
        (s) => String(s?.provider || '').toLowerCase() === String(incomingSrc?.provider || '').toLowerCase()
      );
      if (idx >= 0) {
        nextSources[idx] = { ...nextSources[idx], ...incomingSrc };
      } else {
        nextSources.push(incomingSrc);
      }
    }

    /** @type {import('../types/models.js').Book} */
    const updatedBook = {
      ...target,
      ...(nextQid ? { wikidataQid: nextQid } : {}),
      ...(nextSeries ? { series: nextSeries } : {}),
      ...(nextSynopsis ? { synopsis: nextSynopsis } : {}),
      subjects: nextSubjects,
      tags: mergedTags,
      ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
      ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
      ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
      sources: nextSources,
    };

    if (wikiRes.rawPayloads && state.settings.retainRawProviderPayloads !== false) {
      await storage.saveBookPayload(bookId, wikiRes.rawPayloads);
    }

    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });

    notify(
      wikiRes.wikidataQid || wikiRes.wikipediaUrl || (wikiRes.tags && wikiRes.tags.length > 0)
        ? `Enriched "${target.title}" from Wikipedia / Wikidata.`
        : `No matching Wikipedia / Wikidata entry found for "${target.title}".`,
      wikiRes.wikidataQid || wikiRes.wikipediaUrl ? 'success' : 'info'
    );
    return { book: updatedBook, wikiRes };
  }

  /**
   * Queries IndexedDB `books` store via its indexed fields.
   * @param {'by_isbn13' | 'by_isbn10' | 'by_openLibraryWorkKey' | 'by_wikidataQid' | 'by_seriesName' | 'by_collectionStatus' | 'by_subjects' | 'by_tagSlugs'} indexName
   * @param {string} key
   */
  async function queryBooksByIndex(indexName, key) {
    return storage.queryBooksByIndex(indexName, key);
  }

  /**
   * Action 1: Queries LLM for categorized tags + optional synopsis/series/age guidance,
   * strictly on demand and cached in `book_payloads` keyed by `GEMINI_ENRICHMENT_PROMPT_VERSION`.
   * @param {string} bookId
   * @param {{ forceRefresh?: boolean }} [options]
   */
  async function queryCategorizedTagsForBook(bookId, options = {}) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');

    if (!options.forceRefresh) {
      const archive = await storage.getBookPayload(bookId);
      const cached = archive?.gemini?.byPromptVersion?.[GEMINI_ENRICHMENT_PROMPT_VERSION];
      if (cached && cached.payload) {
        const p = cached.payload;
        return {
          interactiveFormats: sanitizeTagList(Array.isArray(p.interactiveFormats) ? p.interactiveFormats : [], 6),
          developmentalThemes: sanitizeTagList(Array.isArray(p.developmentalThemes) ? p.developmentalThemes : [], 6),
          concepts: sanitizeTagList(Array.isArray(p.concepts) ? p.concepts : [], 6),
          freeform: sanitizeTagList(Array.isArray(p.freeform) ? p.freeform : [], 6),
          allTags: sanitizeTagList(Array.isArray(p.tags) ? p.tags : [], 12),
          readingStage: typeof p.readingStage === 'string' ? p.readingStage : target.readingStage,
          readingLevelHint: typeof p.readingLevelHint === 'string' ? p.readingLevelHint : '',
          descriptionHighlights: Array.isArray(p.descriptionHighlights) ? p.descriptionHighlights : [],
          seriesName: typeof p.seriesName === 'string' ? p.seriesName : '',
          ...(p.seriesName
            ? {
                series: normalizeBookSeries(
                  { name: p.seriesName, ...(p.seriesNumber != null ? { number: p.seriesNumber } : {}), source: 'gemini' },
                  'gemini'
                ),
              }
            : {}),
          ...(typeof p.synopsis === 'string' && p.synopsis.trim() ? { synopsis: p.synopsis.trim() } : {}),
          promptVersion: cached.promptVersion,
          modelUsed: cached.model,
          rawPayload: p,
          fromCache: true,
          cachedAt: cached.fetchedAt,
        };
      }
    }

    const res = await queryBookCategorizedTags(target, state.settings);
    if (state.settings.retainRawProviderPayloads !== false) {
      await storage.saveBookPayload(bookId, {
        gemini: {
          latestPromptVersion: GEMINI_ENRICHMENT_PROMPT_VERSION,
          byPromptVersion: {
            [GEMINI_ENRICHMENT_PROMPT_VERSION]: {
              fetchedAt: new Date().toISOString(),
              promptVersion: GEMINI_ENRICHMENT_PROMPT_VERSION,
              model: res.modelUsed || state.settings.llmModel || 'gemini',
              payload: {
                ...(res.rawPayload || {}),
                tags: res.allTags,
              },
            },
          },
        },
      });
    }
    return {
      ...res,
      fromCache: false,
    };
  }

  /**
   * Applies user-approved or LLM tags & metadata to a catalog book with `'gemini'` provenance.
   * Preserves all non-Gemini tags cleanly.
   * @param {string} bookId
   * @param {{
   *   tags?: Array<import('../types/models.js').BookTag | string>,
   *   readingStage?: import('../types/models.js').ReadingStage,
   *   readingLevelHint?: string,
   *   descriptionHighlights?: string[],
   *   series?: import('../types/models.js').BookSeries | string,
   *   seriesName?: string,
   *   targetAgeRange?: import('../types/models.js').TargetAgeRange,
   *   synopsis?: string
   * }} patch
   */
  async function applyLlmTagsToBook(bookId, patch = {}) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) throw new Error('Book not found.');
    const existingTags = normalizeBookTags(target.tags, { defaultSource: 'rule', maxTags: 24 });
    const preservedNonAiTags = existingTags.filter((tag) => tag.source !== 'gemini');
    const incomingGeminiTags = (patch.tags || existingTags)
      .map((item) =>
        typeof item === 'string'
          ? normalizeBookTag(item, {
              defaultSource: 'gemini',
              detail: `gemini:${GEMINI_ENRICHMENT_PROMPT_VERSION}`,
              confidence: 'high',
            })
          : normalizeBookTag(item, { defaultSource: 'gemini' })
      )
      .filter((/** @type {import('../types/models.js').BookTag | null} */ t) => Boolean(t));

    const mergedTags = mergeStructuredBookTags(
      preservedNonAiTags,
      /** @type {import('../types/models.js').BookTag[]} */ (incomingGeminiTags),
      { maxTags: 16, preferIncomingSameSource: true }
    );
    const aiProviderKey = `ai:${state.settings.llmProvider || 'gemini'}`;
    const hasAiProvider = target.sources.some(
      (s) => String(s?.provider || '').toLowerCase() === aiProviderKey.toLowerCase()
    );
    const nextHighlights = Array.isArray(patch.descriptionHighlights)
      ? patch.descriptionHighlights.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 5)
      : target.descriptionHighlights;
    const nextSeries =
      normalizeBookSeries(patch.series || patch.seriesName, 'gemini') || target.series;
    const nextSynopsis =
      typeof patch.synopsis === 'string' && patch.synopsis.trim() && (!target.synopsis || target.synopsis.length < 60)
        ? cleanBookDescription(patch.synopsis)
        : target.synopsis;
    const syncedAge = syncTargetAgeRange(
      patch.targetAgeRange || target.targetAgeRange,
      patch.targetAgeRange?.min ?? target.ageMin,
      patch.targetAgeRange?.max ?? target.ageMax
    );

    const updatedBook = {
      ...target,
      tags: mergedTags,
      ...(patch.readingStage ? { readingStage: patch.readingStage } : {}),
      ...(patch.readingLevelHint ? { readingLevelHint: patch.readingLevelHint } : {}),
      ...(nextHighlights && nextHighlights.length > 0 ? { descriptionHighlights: nextHighlights } : {}),
      ...(nextSeries ? { series: nextSeries } : {}),
      ...(nextSynopsis ? { synopsis: nextSynopsis } : {}),
      ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
      ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
      ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
      sources: hasAiProvider
        ? target.sources
        : [
            ...target.sources,
            {
              provider: aiProviderKey,
              fetchedAt: new Date().toISOString(),
            },
          ],
    };
    await commit({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? updatedBook : b)),
    });
    notify(`Saved ${mergedTags.length} tags for "${target.title}".`, 'success');
    return updatedBook;
  }

  /**
   * Action 2: Smart Library Rotation Assistant
   * Asks the LLM to curate the best rotation from the user's library matching criteria.
   * @param {{ profileId?: string, objective?: string, count?: number, requiredFormat?: string }} options
   */
  async function curateRotationWithLlm(options = {}) {
    const profile =
      state.profiles.find((p) => p.id === (options.profileId || state.activeProfileId)) ||
      state.profiles[0];
    if (!profile) throw new Error('No active reader profile found.');

    const plan = await querySmartRotationPlan({
      libraryBooks: state.books,
      profile,
      rules: {
        count: options.count || profile.defaultRotationSize || 5,
        objective: options.objective || 'Balanced storytime rotation',
        requiredFormat: options.requiredFormat || 'any',
      },
      rotations: state.rotations,
      settings: state.settings,
    });
    return plan;
  }

  /**
   * Saves or activates a curated rotation plan.
   * @param {{ title?: string, objective?: string, bookIds: string[], profileId?: string, setActive?: boolean, keepOtherActive?: boolean, swapDays?: number, cooldownDays?: number, preferredTags?: string[], varietyMix?: boolean, requiredFormat?: import('../types/models.js').BookFormat | 'any' }} params
   */
  async function saveCuratedRotation(params) {
    const profileId = params.profileId || state.activeProfileId;
    const bookIds = Array.isArray(params.bookIds) ? params.bookIds : [];
    if (bookIds.length === 0) throw new Error('Select at least one book for rotation.');

    const newRotationId = createId('rot');
    const nowIso = new Date().toISOString();
    const shouldActivate = Boolean(params.setActive);
    const swapDays =
      params.swapDays !== undefined && Number(params.swapDays) >= 1
        ? Math.max(1, Math.min(90, Math.trunc(Number(params.swapDays))))
        : 14;
    const cooldownDays =
      params.cooldownDays !== undefined && !Number.isNaN(Number(params.cooldownDays))
        ? Math.max(0, Math.min(90, Math.trunc(Number(params.cooldownDays))))
        : 14;
    const preferredTags = Array.isArray(params.preferredTags)
      ? params.preferredTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : [];
    const requiredFormat =
      params.requiredFormat === 'hardcover' ||
      params.requiredFormat === 'board-book' ||
      params.requiredFormat === 'paperback'
        ? params.requiredFormat
        : /** @type {const} */ ('any');

    const newRotation = {
      id: newRotationId,
      profileId,
      title: params.title || 'Curated Rotation',
      rules: {
        count: bookIds.length,
        objective: params.objective || 'AI Curated Shelf',
        preferredTags,
        cooldownDays,
        swapDays,
        varietyMix: params.varietyMix !== false,
        requiredFormat,
        seed: createId('seed'),
      },
      bookIds,
      completedBookIds: [],
      pickedBookIds: [],
      placedBookIds: [],
      status: /** @type {'active' | 'saved'} */ (shouldActivate ? 'active' : 'saved'),
      createdAt: nowIso,
      updatedAt: nowIso,
      ...(shouldActivate ? { activatedAt: nowIso, lastActiveAt: nowIso } : {}),
      slotAddedAt: syncRotationSlotAddedAt(undefined, bookIds, nowIso, {
        resetAll: true,
      }),
    };

    let nextRotations = state.rotations;
    if (shouldActivate && !params.keepOtherActive) {
      nextRotations = nextRotations.map((r) =>
        r.profileId === profileId && r.status === 'active'
          ? {
              ...r,
              status: /** @type {const} */ ('saved'),
              lastActiveAt: nowIso,
              updatedAt: nowIso,
            }
          : r
      );
    }
    nextRotations = [newRotation, ...nextRotations];

    const updatedBooks = shouldActivate
      ? recordBooksRotated(state.books, bookIds, {
          rotatedAt: nowIso,
          rotationId: newRotationId,
          profileId,
        })
      : state.books;

    await commit({
      ...state,
      books: updatedBooks,
      rotations: nextRotations,
    });

    notify(
      shouldActivate
        ? `Activated rotation "${newRotation.title}" with ${bookIds.length} books!`
        : `Saved rotation "${newRotation.title}" (${bookIds.length} books).`,
      'success'
    );
    return newRotation;
  }

  /**
   * Action 3: Smart Library Recommendations
   * Queries LLM to suggest books filling gaps, matching favorites, or preparing for next stage.
   * @param {{ profileId?: string, goal?: 'gaps' | 'similar-favorites' | 'next-stage' | 'custom', customPrompt?: string, count?: number }} options
   */
  async function generateLibraryRecommendationsWithLlm(options = {}) {
    const profile =
      state.profiles.find((p) => p.id === (options.profileId || state.activeProfileId)) ||
      state.profiles[0];
    if (!profile) throw new Error('No active reader profile found.');

    const res = await queryLibraryRecommendations({
      libraryBooks: state.books,
      profile,
      goal: options.goal || 'gaps',
      customPrompt: options.customPrompt || '',
      count: options.count || 4,
      settings: state.settings,
    });

    const nowIso = new Date().toISOString();
    await commit({
      ...state,
      aiRecommendations: res.recommendations || [],
      aiRecommendationsGoal: options.goal || 'gaps',
      aiRecommendationsPrompt: options.customPrompt || '',
      aiRecommendationsGeneratedAt: nowIso,
    });

    notify(`Generated ${res.recommendations.length} recommendations for ${profile.name}!`, 'success');
    return res;
  }

  /**
   * Atomically persists queried external candidates into the personal database under
   * `collectionStatus: 'interested'` (Suggestions), deduplicating against all existing
   * catalog entries (ISBN-13/10, provider:externalId, normalized title+author) and never
   * downgrading Owned, Wishlist, or Library books or resurrecting already-discarded picks.
   *
   * @param {import('../features/catalog/normalizer.js').BookCandidate[]} candidates
   * @param {{ query?: string, shelfKey?: string, force?: boolean, maxBatch?: number }} [meta]
   */
  async function saveQueriedBookSuggestions(candidates, meta = {}) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return { savedCount: 0, savedBooks: [], totalInputCount: 0 };
    }
    if (!meta.force && state.settings?.discoverySettings?.autoSaveQueriedAsSuggestions === false) {
      return { savedCount: 0, savedBooks: [], totalInputCount: candidates.length };
    }

    const cap = Math.max(1, Math.min(200, Number(meta.maxBatch) || 150));
    const slice = candidates.slice(0, cap);
    const nowIso = new Date().toISOString();

    const normalizeKeyTitle = (/** @type {string} */ t) =>
      String(t || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const normalizeKeyAuthor = (/** @type {string[]} */ authors) =>
      String(authors?.[0] || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    /** @type {Set<string>} */
    const knownIsbns = new Set();
    /** @type {Set<string>} */
    const knownSourceIds = new Set();
    /** @type {Map<string, Array<{ language: string }>>} */
    const knownTitleAuthors = new Map();

    const addKnownTitleAuthor = (
      /** @type {string} */ key,
      /** @type {string} */ language
    ) => {
      const list = knownTitleAuthors.get(key);
      if (list) {
        list.push({ language });
      } else {
        knownTitleAuthors.set(key, [{ language }]);
      }
    };

    const hasKnownTitleAuthor = (
      /** @type {string} */ key,
      /** @type {string} */ language
    ) => {
      const list = knownTitleAuthors.get(key);
      if (!list || list.length === 0) return false;
      return list.some((entry) => !hasConflictingLanguages(language, entry.language));
    };

    const effectiveCatalogRecords =
      catalogCacheRecords.length > 0
        ? catalogCacheRecords
        : (await storage.repositories?.catalogBooks?.getAll?.().catch(() => [])) || [];
    const catalogMatcher = createCatalogMatcher(effectiveCatalogRecords);

    for (const book of state.books) {
      if (book.isbn13) knownIsbns.add(book.isbn13);
      if (book.isbn10) knownIsbns.add(book.isbn10);
      for (const src of book.sources || []) {
        if (src?.provider && src?.externalId) {
          knownSourceIds.add(`${src.provider}:${src.externalId}`);
        }
      }
      const tk = normalizeKeyTitle(book.title);
      const ak = normalizeKeyAuthor(book.authors);
      const lang = String(book.language || '');
      if (tk) addKnownTitleAuthor(`${tk}|${ak}`, lang);
      if (tk) addKnownTitleAuthor(`${tk}|`, lang);
    }

    /** @type {import('../types/models.js').Book[]} */
    const createdBooks = [];
    /** @type {Array<{ bookId: string, rawPayloads: Partial<Omit<import('../types/models.js').BookPayloadArchive, 'bookId' | 'updatedAt'>> }>} */
    const createdPayloads = [];
    const ruleOnlySettings = { ...state.settings, aiEnrichmentOptIn: false };

    for (const candidate of slice) {
      if (!candidate || !candidate.title) continue;
      if (catalogMatcher.hasMatch(candidate)) continue;
      if (candidate.isbn13 && knownIsbns.has(candidate.isbn13)) continue;
      if (candidate.isbn10 && knownIsbns.has(candidate.isbn10)) continue;

      const hasKnownSource = (candidate.sources || []).some(
        (s) => s?.provider && s?.externalId && knownSourceIds.has(`${s.provider}:${s.externalId}`)
      );
      if (hasKnownSource) continue;

      const candTk = normalizeKeyTitle(candidate.title);
      const candAk = normalizeKeyAuthor(candidate.authors);
      const candLang = String(candidate.language || '');
      if (
        candTk &&
        (hasKnownTitleAuthor(`${candTk}|${candAk}`, candLang) ||
          (candAk === 'unknownauthor' && hasKnownTitleAuthor(`${candTk}|`, candLang)))
      ) {
        continue;
      }

      const baseBook = candidateToBook(candidate, {
        retainRaw: state.settings.retainRawProviderPayloads,
        collectionStatus: 'interested',
        discoveredAt: nowIso,
        discoveryQuery: meta.query || candidate.discoveryQuery,
        discoveryShelfKey: meta.shelfKey || candidate.discoveryShelfKey,
      });

      const enriched = await tagging.enrichBook(
        {
          title: baseBook.title,
          ...(baseBook.subtitle ? { subtitle: baseBook.subtitle } : {}),
          authors: baseBook.authors,
          isbn13: baseBook.isbn13,
          format: baseBook.format,
          pageCount: baseBook.pageCount,
          publishedYear: baseBook.publishedYear,
          ageMin: baseBook.ageMin,
          ageMax: baseBook.ageMax,
          readingStage: baseBook.readingStage,
          tags: baseBook.tags,
          synopsis: getBookSynopsis(candidate) || baseBook.synopsis,
          summary: getBookSynopsis(candidate) || baseBook.synopsis,
          subjects: baseBook.subjects,
          ...(baseBook.series ? { series: baseBook.series } : {}),
        },
        ruleOnlySettings
      );

      const syncedAge = syncTargetAgeRange(
        baseBook.targetAgeRange,
        enriched.ageMin,
        enriched.ageMax
      );

      /** @type {import('../types/models.js').Book} */
      const savedBook = {
        ...baseBook,
        ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
        ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
        ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
        readingStage: enriched.readingStage,
        ...(enriched.readingLevelHint ? { readingLevelHint: enriched.readingLevelHint } : {}),
        tags: enriched.tags,
        collectionStatus: 'interested',
        discoveredAt: nowIso,
        ...(meta.query || candidate.discoveryQuery
          ? { discoveryQuery: meta.query || candidate.discoveryQuery }
          : {}),
        ...(meta.shelfKey || candidate.discoveryShelfKey
          ? { discoveryShelfKey: meta.shelfKey || candidate.discoveryShelfKey }
          : {}),
      };

      createdBooks.push(savedBook);
      if (candidate.rawPayloads && state.settings.retainRawProviderPayloads !== false) {
        createdPayloads.push({ bookId: savedBook.id, rawPayloads: candidate.rawPayloads });
      }
      if (savedBook.isbn13) knownIsbns.add(savedBook.isbn13);
      if (savedBook.isbn10) knownIsbns.add(savedBook.isbn10);
      for (const s of savedBook.sources || []) {
        if (s?.provider && s?.externalId) knownSourceIds.add(`${s.provider}:${s.externalId}`);
      }
      if (candTk) addKnownTitleAuthor(`${candTk}|${candAk}`, candLang);
    }

    if (createdBooks.length > 0) {
      await commit({
        ...state,
        books: [...state.books, ...createdBooks],
      });
      for (const entry of createdPayloads) {
        await storage.saveBookPayload(entry.bookId, entry.rawPayloads);
      }
      scheduleVectorIndexing(createdBooks.slice(0, 25));
    }

    return {
      savedCount: createdBooks.length,
      savedBooks: createdBooks,
      totalInputCount: candidates.length,
    };
  }

  /**
   * Marks a saved book or external candidate as discarded ("Not interested"), excluding it from
   * Home recommendation/discovery shelves and feeding Stage 2 negative taste contrast.
   * Offers an instant Undo action in the toast.
   *
   * @param {import('../types/models.js').Book | import('../features/catalog/normalizer.js').BookCandidate} bookOrCandidate
   * @param {string} [profileId]
   */
  async function discardSuggestedBook(bookOrCandidate, profileId) {
    if (!bookOrCandidate) return null;
    const effectiveProfileId =
      profileId !== undefined ? profileId : state.activeProfileId || undefined;
    const nowIso = new Date().toISOString();

    const maybeId = 'id' in bookOrCandidate ? bookOrCandidate.id : undefined;
    const existing =
      (maybeId ? state.books.find((b) => b.id === maybeId) : undefined) ||
      matchCandidateInLibrary(
        /** @type {import('../features/catalog/normalizer.js').BookCandidate} */ (bookOrCandidate),
        state.books,
        effectiveProfileId
      )?.matchedBook;

    if (existing) {
      const prevDiscardedAt = existing.discardedAt;
      const prevProfiles = Array.isArray(existing.discardedByProfileIds)
        ? [...existing.discardedByProfileIds]
        : [];
      const nextProfiles = effectiveProfileId
        ? Array.from(new Set([...prevProfiles, effectiveProfileId]))
        : prevProfiles;

      const updatedBook = {
        ...existing,
        discardedAt: nowIso,
        ...(nextProfiles.length > 0 ? { discardedByProfileIds: nextProfiles } : {}),
      };

      await commitFast({
        ...state,
        books: state.books.map((b) => (b.id === existing.id ? updatedBook : b)),
      });
      scheduleVectorIndexing([updatedBook]);
      void syncService.recordInteractionEvent({
        event_type: 'discard',
        signal_kind: 'explicit',
        book: updatedBook,
        profileId: effectiveProfileId,
        payload: { title: updatedBook.title },
      });
      notify(`Hid "${updatedBook.title}" from Discovery.`, 'info', {
        actionLabel: 'Undo',
        onAction: () => {
          void restoreDiscardedBook(updatedBook.id, effectiveProfileId, {
            prevDiscardedAt,
            prevProfiles,
          });
        },
      });
      return updatedBook;
    }

    const baseBook = candidateToBook(
      /** @type {import('../features/catalog/normalizer.js').BookCandidate} */ (bookOrCandidate),
      {
        retainRaw: state.settings.retainRawProviderPayloads,
        collectionStatus: 'interested',
        discoveredAt: nowIso,
      }
    );
    const createdDiscarded = {
      ...baseBook,
      collectionStatus: /** @type {const} */ ('interested'),
      discardedAt: nowIso,
      ...(effectiveProfileId ? { discardedByProfileIds: [effectiveProfileId] } : {}),
    };

    await commitFast({
      ...state,
      books: [...state.books, createdDiscarded],
    });
    if (
      'rawPayloads' in bookOrCandidate &&
      bookOrCandidate.rawPayloads &&
      state.settings.retainRawProviderPayloads !== false
    ) {
      await storage.saveBookPayload(createdDiscarded.id, bookOrCandidate.rawPayloads);
    }
    scheduleVectorIndexing([createdDiscarded]);
    void syncService.recordInteractionEvent({
      event_type: 'discard',
      signal_kind: 'explicit',
      book: createdDiscarded,
      profileId: effectiveProfileId,
      payload: { title: createdDiscarded.title },
    });
    notify(`Hid "${createdDiscarded.title}" from Discovery.`, 'info', {
      actionLabel: 'Undo',
      onAction: () => {
        void restoreDiscardedBook(createdDiscarded.id, effectiveProfileId);
      },
    });
    return createdDiscarded;
  }

  /**
   * Restores a previously discarded book so it returns to Discovery and recommendation eligibility.
   * @param {string} bookId
   * @param {string} [profileId]
   * @param {{ prevDiscardedAt?: string, prevProfiles?: string[] }} [restoreSnapshot]
   */
  async function restoreDiscardedBook(bookId, profileId, restoreSnapshot) {
    const existing = state.books.find((b) => b.id === bookId);
    if (!existing) return null;

    const effectiveProfileId =
      profileId !== undefined ? profileId : state.activeProfileId || undefined;
    const prevProfiles = Array.isArray(existing.discardedByProfileIds)
      ? existing.discardedByProfileIds
      : [];
    const remainingProfiles =
      restoreSnapshot && Array.isArray(restoreSnapshot.prevProfiles)
        ? restoreSnapshot.prevProfiles
        : effectiveProfileId
          ? prevProfiles.filter((pid) => pid !== effectiveProfileId)
          : [];

    const restoredBook = { ...existing };
    if (remainingProfiles.length > 0) {
      restoredBook.discardedByProfileIds = remainingProfiles;
      if (restoreSnapshot?.prevDiscardedAt) {
        restoredBook.discardedAt = restoreSnapshot.prevDiscardedAt;
      }
    } else {
      delete restoredBook.discardedByProfileIds;
      delete restoredBook.discardedAt;
    }

    await commitFast({
      ...state,
      books: state.books.map((b) => (b.id === bookId ? restoredBook : b)),
    });
    void syncService.recordInteractionEvent({
      event_type: 'restore',
      signal_kind: 'explicit',
      book: restoredBook,
      profileId: effectiveProfileId,
      payload: { title: restoredBook.title },
    });
    notify(`Restored "${restoredBook.title}" to Discovery.`, 'success');
    return restoredBook;
  }

  /**
   * Executes the Two-Stage Discovery Pipeline for a Home recommendation/discovery shelf,
   * persists all retrieved candidates under `collectionStatus: 'interested'` (Suggestions),
   * and returns the top semantically reranked picks linked with saved book records.
   *
   * @param {{
   *   catalogService: any,
   *   shelfKey: string,
   *   title?: string,
   *   intent?: string,
   *   topic?: string,
   *   anchorBookId?: string,
   *   language?: string,
   *   seriesName?: string,
   *   author?: string,
   *   page?: number,
   *   candidatePoolSize?: number,
   *   limit?: number,
   *   signal?: AbortSignal
   * }} params
   */
  async function runHomeDiscoveryShelfQuery({
    catalogService,
    shelfKey,
    title = '',
    intent = 'profile',
    topic = '',
    anchorBookId = '',
    language = '',
    seriesName = '',
    author = '',
    page = 1,
    candidatePoolSize,
    limit = 12,
    signal,
  }) {
    const profile =
      state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0] || null;
    const seedBook = anchorBookId
      ? state.books.find((b) => b.id === anchorBookId) || null
      : null;

    const pipelineRes = await runTwoStageDiscoveryPipeline({
      intent,
      topic,
      seedBook,
      profile,
      existingBooks: state.books,
      catalogRecords: catalogCacheRecords,
      catalogService,
      settings: state.settings,
      candidatePoolSize,
      page,
      language,
      seriesName,
      author,
      limit,
      signal,
    });

    if (
      state.settings?.discoverySettings?.autoSaveQueriedAsSuggestions !== false &&
      pipelineRes.allFetchedCandidates.length > 0
    ) {
      await saveQueriedBookSuggestions(pipelineRes.allFetchedCandidates, {
        query: pipelineRes.queriesUsed?.[0] || topic || title,
        shelfKey,
      });
    }

    const enrichedItems = pipelineRes.items
      .map((entry) => {
        const libMatch = matchCandidateInLibrary(entry.candidate, state.books, profile?.id);
        return {
          ...entry,
          savedBook: libMatch.matchedBook || null,
          isDiscarded: libMatch.isDiscarded,
        };
      })
      .filter((entry) => !entry.isDiscarded && !isBookDiscardedForProfile(entry.savedBook, profile?.id));

    const effectivePoolSize =
      candidatePoolSize || state.settings?.discoverySettings?.candidatePoolSize || 60;

    return {
      shelfKey,
      page,
      items: enrichedItems,
      allFetchedCount: pipelineRes.allFetchedCandidates.length,
      rawFetchedCount: pipelineRes.rawFetchedCount,
      queriesUsed: pipelineRes.queriesUsed,
      rationale: pipelineRes.rationale,
      usedFlash: pipelineRes.usedFlash,
      engineUsed: pipelineRes.engineUsed,
      providerErrors: pipelineRes.providerErrors,
      hasMore: pipelineRes.rawFetchedCount >= Math.min(8, Math.round(effectivePoolSize * 0.2)),
    };
  }

  /**
   * Records the timestamp of the last live auto-discovery query run for a reader profile
   * so Home honors per-reader refresh cooldown intervals.
   * @param {string} profileId
   */
  async function markProfileDiscoveryQueried(profileId) {
    if (!profileId) return;
    const nowIso = new Date().toISOString();
    const prevMap = state.discoveryQueryStateByProfile || {};
    await commit({
      ...state,
      discoveryQueryStateByProfile: {
        ...prevMap,
        [profileId]: {
          ...(prevMap[profileId] || {}),
          lastAutoQueryAt: nowIso,
        },
      },
    });
  }

  /**
   * Persists cluster-diverse starter book votes ("Love" / "Not interested") during onboarding
   * or profile creation so recommendations learn a reader's tastes immediately.
   * @param {string} profileId
   * @param {Array<{ book: import('../types/models.js').Book, vote: 'like' | 'dislike' }>} votes
   */
  async function applyTasteCalibrationVotes(profileId, votes = []) {
    if (!profileId || !Array.isArray(votes) || votes.length === 0) return;
    const targetProfile = state.profiles.find((p) => p.id === profileId);
    if (!targetProfile) return;

    const nowIso = new Date().toISOString();
    let nextBooks = [...state.books];
    /** @type {import('../types/models.js').Book[]} */
    const touchedBooks = [];
    /** @type {Array<{ bookId: string, created: boolean, previousBook: import('../types/models.js').Book | null }>} */
    const undoBooks = [];
    const previousFavoriteTopics = Array.isArray(targetProfile.favoriteTopics)
      ? [...targetProfile.favoriteTopics]
      : [];
    /** @type {Map<string, number>} */
    const likedTagCounts = new Map();

    const normTitleAuthor = (/** @type {import('../types/models.js').Book} */ b) =>
      `${String(b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${String(b.authors?.[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;

    /** @type {Map<string, number>} */
    const indexById = new Map();
    /** @type {Map<string, number>} */
    const indexByIsbn13 = new Map();
    /** @type {Map<string, number>} */
    const indexByTitleAuthor = new Map();
    const indexBookAt = (/** @type {import('../types/models.js').Book} */ b, /** @type {number} */ idx) => {
      if (b.id) indexById.set(b.id, idx);
      if (b.isbn13) indexByIsbn13.set(b.isbn13, idx);
      const taKey = normTitleAuthor(b);
      if (taKey && taKey !== '|') indexByTitleAuthor.set(taKey, idx);
    };
    for (let i = 0; i < nextBooks.length; i += 1) {
      indexBookAt(nextBooks[i], i);
    }

    /** @type {Array<{ book: import('../types/models.js').Book, vote: 'like' | 'dislike' }>} */
    const eventsToLog = [];

    for (const entry of votes) {
      const sample = entry?.book;
      const vote = entry?.vote;
      if (!sample || !sample.title || (vote !== 'like' && vote !== 'dislike')) continue;

      const sampleKey = normTitleAuthor(sample);
      const existingIdx =
        (sample.id && indexById.has(sample.id) ? indexById.get(sample.id) : undefined) ??
        (sample.isbn13 && indexByIsbn13.has(sample.isbn13)
          ? indexByIsbn13.get(sample.isbn13)
          : undefined) ??
        (sampleKey && sampleKey !== '|' && indexByTitleAuthor.has(sampleKey)
          ? indexByTitleAuthor.get(sampleKey)
          : undefined) ??
        -1;

      if (vote === 'like') {
        for (const t of getBookTagSlugs(sample)) {
          if (t && !['picture-book', 'board-book', 'early-reader', 'chapter-book'].includes(t)) {
            likedTagCounts.set(t, (likedTagCounts.get(t) || 0) + 1);
          }
        }
      }

      if (existingIdx >= 0) {
        const existing = nextBooks[existingIdx];
        undoBooks.push({ bookId: existing.id, created: false, previousBook: existing });
        if (vote === 'like') {
          const nextRatings = { ...(existing.userRatings || {}), [profileId]: 5 };
          const nextDiscardedIds = Array.isArray(existing.discardedByProfileIds)
            ? existing.discardedByProfileIds.filter((pid) => pid !== profileId)
            : [];
          const updated = {
            ...existing,
            userRatings: nextRatings,
            ...(nextDiscardedIds.length > 0 ? { discardedByProfileIds: nextDiscardedIds } : {}),
          };
          if (nextDiscardedIds.length === 0) {
            delete updated.discardedByProfileIds;
            delete updated.discardedAt;
          }
          nextBooks[existingIdx] = updated;
          touchedBooks.push(updated);
          eventsToLog.push({ book: updated, vote: 'like' });
        } else {
          // Keep ownership, wishlist status, and loved marks untouched when hiding from Discovery
          const nextDiscardedIds = Array.from(
            new Set([...(existing.discardedByProfileIds || []), profileId])
          );
          const updated = {
            ...existing,
            discardedAt: existing.discardedAt || nowIso,
            discardedByProfileIds: nextDiscardedIds,
          };
          nextBooks[existingIdx] = updated;
          touchedBooks.push(updated);
          eventsToLog.push({ book: updated, vote: 'dislike' });
        }
      } else {
        /** @type {import('../types/models.js').Book} */
        const created = {
          ...sample,
          id: createId('book'),
          collectionStatus: 'interested',
          discoveredAt: nowIso,
          discoveryQuery: 'taste-calibration',
          owners: ['shared'],
          addedAt: nowIso,
          ...(vote === 'like'
            ? { userRatings: { [profileId]: 5 } }
            : { discardedAt: nowIso, discardedByProfileIds: [profileId] }),
        };
        delete created.loved;
        indexBookAt(created, nextBooks.length);
        nextBooks.push(created);
        touchedBooks.push(created);
        undoBooks.push({ bookId: created.id, created: true, previousBook: null });
        eventsToLog.push({ book: created, vote });
      }
    }

    // Merge top inferred tags from liked books into reader's favoriteTopics
    const sortedLikedTags = [...likedTagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag)
      .slice(0, 3);
    const mergedTopics = Array.from(
      new Set([...(targetProfile.favoriteTopics || []), ...sortedLikedTags])
    ).slice(0, 10);

    const nextProfiles = state.profiles.map((p) =>
      p.id === profileId ? { ...p, favoriteTopics: mergedTopics } : p
    );

    await commitFast({
      ...state,
      books: nextBooks,
      profiles: nextProfiles,
    });
    for (const logged of eventsToLog) {
      void syncService.recordInteractionEvent({
        event_type: logged.vote === 'like' ? 'rating' : 'book_open',
        signal_kind: 'explicit',
        book: logged.book,
        profileId,
        payload:
          logged.vote === 'like'
            ? { rating: 5, source: 'taste-calibration' }
            : { discarded: true, source: 'taste-calibration' },
      });
    }
    if (touchedBooks.length > 0) {
      scheduleVectorIndexing(touchedBooks);
    }

    return { profileId, undoBooks, previousFavoriteTopics };
  }

  /**
   * Reverts a previous `applyTasteCalibrationVotes` call using its returned undo snapshot.
   * @param {{ profileId: string, undoBooks: Array<{ bookId: string, created: boolean, previousBook: import('../types/models.js').Book | null }>, previousFavoriteTopics?: string[] } | null | undefined} undoRecord
   */
  async function undoTasteCalibrationVote(undoRecord) {
    if (!undoRecord || !undoRecord.profileId || !Array.isArray(undoRecord.undoBooks)) return;
    let nextBooks = [...state.books];
    /** @type {import('../types/models.js').Book[]} */
    const reindexBooks = [];

    for (const entry of undoRecord.undoBooks) {
      if (!entry?.bookId) continue;
      if (entry.created) {
        nextBooks = nextBooks.filter((b) => b.id !== entry.bookId);
      } else if (entry.previousBook) {
        const idx = nextBooks.findIndex((b) => b.id === entry.bookId);
        if (idx >= 0) {
          nextBooks[idx] = entry.previousBook;
          reindexBooks.push(entry.previousBook);
        }
      }
    }

    const prevTopics = Array.isArray(undoRecord.previousFavoriteTopics)
      ? undoRecord.previousFavoriteTopics
      : null;
    const nextProfiles = prevTopics
      ? state.profiles.map((p) =>
          p.id === undoRecord.profileId ? { ...p, favoriteTopics: prevTopics } : p
        )
      : state.profiles;

    await commitFast({
      ...state,
      books: nextBooks,
      profiles: nextProfiles,
    });
    if (reindexBooks.length > 0) {
      scheduleVectorIndexing(reindexBooks);
    }
  }

  /**
   * 1-tap converts an AI recommendation into a saved 'wishlist' book in the user's library.
   * @param {{ title: string, author?: string, ageRange?: string, readingStage?: string, category?: string, reason?: string, gapFilled?: string }} rec
   * @param {string} [profileId]
   */
  async function addRecommendedBookToWishlist(rec, profileId) {
    if (!rec || !rec.title) throw new Error('Invalid recommendation.');
    const effectiveProfileId = profileId || state.activeProfileId || 'shared';
    const cleanTitle = String(rec.title).trim();
    const cleanAuthor = String(rec.author || 'Unknown Author').trim();

    // Check if already in catalog
    const existing = state.books.find(
      (b) =>
        b.title.toLowerCase() === cleanTitle.toLowerCase() &&
        b.authors.some((a) => a.toLowerCase() === cleanAuthor.toLowerCase())
    );
    if (existing) {
      notify(
        `"${cleanTitle}" is already in your library (${formatCollectionStatus(existing.collectionStatus)}).`,
        'info'
      );
      return existing;
    }

    /** @type {import('../types/models.js').ReadingStage} */
    const stage =
      rec.readingStage &&
      ['board-toddler', 'picture-book', 'early-reader', 'chapter-book', 'middle-grade', 'teen-ya', 'adult'].includes(rec.readingStage)
        ? /** @type {import('../types/models.js').ReadingStage} */ (rec.readingStage)
        : 'picture-book';

    const slugList = sanitizeTagList(
      [
        ...(rec.category ? [rec.category] : []),
        ...(rec.gapFilled ? [rec.gapFilled] : []),
        'wishlist',
        'ai-recommended',
      ],
      6
    );

    const tags = normalizeBookTags(
      slugList.map((slug) => ({
        slug,
        label: humanizeTagSlug(slug),
        source: /** @type {const} */ ('gemini'),
        detail: 'ai:recommendation',
        confidence: /** @type {const} */ ('high'),
      })),
      { defaultSource: 'gemini', maxTags: 6 }
    );

    const ageMin = stage === 'board-toddler' ? 1 : stage === 'early-reader' ? 5 : 3;
    const ageMax = stage === 'board-toddler' ? 3 : stage === 'early-reader' ? 8 : 7;
    const syncedAge = syncTargetAgeRange(undefined, ageMin, ageMax, 'gemini');

    const nowIso = new Date().toISOString();
    /** @type {import('../types/models.js').Book} */
    const newBook = {
      id: createId('book'),
      isbn13: '',
      title: cleanTitle,
      authors: [cleanAuthor],
      format: stage === 'board-toddler' ? 'board-book' : 'hardcover',
      ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
      ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
      ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
      readingStage: stage,
      readingLevelHint: rec.reason ? rec.reason.slice(0, 80) : '',
      subjects: rec.category ? normalizeBookSubjectList([rec.category], 8) : [],
      tags,
      collectionStatus: 'wishlist',
      condition: 'good',
      loved: false,
      owners: [effectiveProfileId],
      spineColor: SPINE_COLORS[Math.floor(Math.random() * SPINE_COLORS.length)],
      addedAt: nowIso,
      sources: [
        {
          provider: 'ai:recommendation',
          fetchedAt: nowIso,
        },
      ],
    };

    await commit({
      ...state,
      books: [newBook, ...state.books],
    });
    void syncService.enqueueBookAdded(newBook, {
      profileId: effectiveProfileId,
      collectionStatus: 'wishlist',
      source: 'staged',
    });

    notify(`Added "${cleanTitle}" to your Wishlist!`, 'success');
    return newBook;
  }

  /**
   * Re-queries saved catalog books against currently enabled metadata providers (e.g. after a user
   * configures Google Books or a personal phone proxy) and safely merges missing covers, page counts,
   * publication years, topic tags, and provider provenance (`Google Books + Open Library`) without
   * overwriting user-curated personalizations (`loved`, `collectionStatus`, `condition`, `owners`,
   * custom `data:image/` cover photos, or existing tags).
   *
   * @param {{
   *   lookupByIsbn: (rawIsbn: string, opts?: any) => Promise<{ candidate: import('../features/catalog/normalizer.js').BookCandidate | null }>,
   *   searchBooks: (input: { query: string, author?: string }, opts?: any) => Promise<{ candidates: import('../features/catalog/normalizer.js').BookCandidate[] }>
   * }} catalogService
   * @param {{
   *   forceAll?: boolean,
   *   onProgress?: (progress: { current: number, total: number, title: string }) => void
   * }} [options]
   */
  async function syncExistingCatalogMetadata(catalogService, options = {}) {
    if (state.books.length === 0) {
      notify('Add books to your catalog first.', 'info');
      return {
        checkedCount: 0,
        updatedCount: 0,
        addedCoversCount: 0,
        addedDescriptionsCount: 0,
        addedGoogleSourceCount: 0,
        skippedCount: 0,
        errorsCount: 0,
      };
    }

    /**
     * @param {string} rawTitle
     */
    const toTitleStem = (rawTitle) =>
      stripDiacritics(String(rawTitle || '').split(/[:—–(]/)[0])
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');

    /**
     * @param {import('../types/models.js').Book} b
     */
    const needsCatalogSync = (b) => {
      if (options.forceAll) return true;
      const hasGoogle = b.sources.some(
        (s) => String(s?.provider || '').toLowerCase() === 'google-books'
      );
      return !hasGoogle || !b.coverUrl || !b.pageCount || !b.publishedYear || !b.synopsis;
    };

    const candidatesToSync = state.books.filter(needsCatalogSync);
    const totalToCheck = candidatesToSync.length;

    let checkedCount = 0;
    let updatedCount = 0;
    let addedCoversCount = 0;
    let addedDescriptionsCount = 0;
    let addedGoogleSourceCount = 0;
    let skippedCount = 0;
    let errorsCount = 0;

    /** @type {import('../types/models.js').Book[]} */
    const nextBooks = [];

    for (const book of state.books) {
      const cleanedExistingSources = book.sources.map((src) => {
        const cleanExt = cleanProviderExternalId(src.externalId);
        const { externalId: _oldExt, ...restSrc } = src;
        return cleanExt ? { ...restSrc, externalId: cleanExt } : restSrc;
      });
      const sourceIdCleanedOnly =
        JSON.stringify(cleanedExistingSources) !== JSON.stringify(book.sources);

      if (!needsCatalogSync(book)) {
        skippedCount += 1;
        if (sourceIdCleanedOnly) updatedCount += 1;
        nextBooks.push(
          sourceIdCleanedOnly ? { ...book, sources: cleanedExistingSources } : book
        );
        continue;
      }

      checkedCount += 1;
      if (typeof options.onProgress === 'function') {
        options.onProgress({
          current: checkedCount,
          total: totalToCheck,
          title: book.title,
        });
      }

      /** @type {import('../features/catalog/normalizer.js').BookCandidate | null} */
      let matchedCandidate = null;
      try {
        const lookupIsbn = book.isbn13 || book.isbn10 || '';
        if (lookupIsbn) {
          const res = await catalogService.lookupByIsbn(lookupIsbn, {
            enabledProviderIds: state.settings.enabledMetadataProviders,
            retainRaw: state.settings.retainRawProviderPayloads,
          });
          matchedCandidate = res.candidate || null;
        } else {
          const primaryAuthor =
            book.authors[0] && book.authors[0] !== 'Unknown Author'
              ? book.authors[0]
              : undefined;
          const searchRes = await catalogService.searchBooks(
            { query: book.title, author: primaryAuthor },
            {
              limit: 4,
              enabledProviderIds: state.settings.enabledMetadataProviders,
              retainRaw: state.settings.retainRawProviderPayloads,
            }
          );
          const targetStem = toTitleStem(book.title);
          matchedCandidate =
            searchRes.candidates.find((c) => {
              const candStem = toTitleStem(c.title);
              return (
                targetStem &&
                candStem &&
                (targetStem === candStem ||
                  (targetStem.length >= 5 &&
                    candStem.length >= 5 &&
                    (targetStem.startsWith(candStem) || candStem.startsWith(targetStem))))
              );
            }) || null;
        }
      } catch (_) {
        errorsCount += 1;
        nextBooks.push(
          sourceIdCleanedOnly ? { ...book, sources: cleanedExistingSources } : book
        );
        continue;
      }

      if (!matchedCandidate) {
        nextBooks.push(
          sourceIdCleanedOnly ? { ...book, sources: cleanedExistingSources } : book
        );
        if (sourceIdCleanedOnly) updatedCount += 1;
        continue;
      }

      const hadGoogleBefore = cleanedExistingSources.some(
        (s) => String(s?.provider || '').toLowerCase() === 'google-books'
      );

      // Avoid assigning a newly discovered ISBN-13 if another library book already owns it
      const canAdoptCandidateIsbn =
        !book.isbn13 &&
        matchedCandidate.isbn13 &&
        !state.books.some((other) => other.id !== book.id && other.isbn13 === matchedCandidate.isbn13);
      const nextIsbn13 = book.isbn13 || (canAdoptCandidateIsbn ? matchedCandidate.isbn13 : '');
      const nextIsbn10 =
        book.isbn10 ||
        (book.isbn13 || canAdoptCandidateIsbn ? matchedCandidate.isbn10 : undefined);

      const mergedAuthorsList =
        book.authors[0] === 'Unknown Author' && matchedCandidate.authors[0] !== 'Unknown Author'
          ? matchedCandidate.authors
          : Array.from(new Set([...book.authors, ...matchedCandidate.authors])).filter(
              (a) => a && a !== 'Unknown Author'
            );
      const nextAuthors = mergedAuthorsList.length > 0 ? mergedAuthorsList : book.authors;

      const nextPublishedYear = book.publishedYear || matchedCandidate.publishedYear;
      const nextPageCount = book.pageCount || matchedCandidate.pageCount;

      const nextCoverUrl = book.coverUrl || sanitizeCoverUrl(matchedCandidate.coverUrl);
      const coverWasAdded = !book.coverUrl && Boolean(nextCoverUrl);
      if (coverWasAdded) {
        addedCoversCount += 1;
      }

      const candidateSynopsis = cleanBookDescription(getBookSynopsis(matchedCandidate));
      const nextSynopsis = book.synopsis || candidateSynopsis || undefined;
      if (!book.synopsis && nextSynopsis) {
        addedDescriptionsCount += 1;
      }

      const nextLanguage =
        normalizeBookLanguage(book.language) || normalizeBookLanguage(matchedCandidate.language);
      const nextPublisher = book.publisher || matchedCandidate.publisher;
      const nextWorkKey = normalizeOpenLibraryWorkKey(
        book.openLibraryWorkKey || matchedCandidate.openLibraryWorkKey
      );
      const nextWikidataQid = normalizeWikidataQid(
        book.wikidataQid || matchedCandidate.wikidataQid
      );
      const nextSubtitle = book.subtitle || matchedCandidate.subtitle;
      const nextSeries =
        book.series && book.series.number !== undefined
          ? book.series
          : normalizeBookSeries(
              matchedCandidate.series ||
                book.series ||
                extractSeriesNameFromTitle(book.title),
              matchedCandidate.series?.source || 'rule'
            ) || book.series;
      const nextDimensions = book.dimensions || matchedCandidate.dimensions;
      const nextAverageRating = book.averageRating ?? matchedCandidate.averageRating;
      const nextRatingsCount = book.ratingsCount ?? matchedCandidate.ratingsCount;
      const nextAverageRatingProvider =
        book.averageRatingProvider || matchedCandidate.averageRatingProvider;
      const nextDescriptionHighlights =
        book.descriptionHighlights || matchedCandidate.descriptionHighlights;
      const nextPreviewLink = book.previewLink || matchedCandidate.previewLink;
      const nextListPriceAmount = book.listPriceAmount ?? matchedCandidate.listPriceAmount;
      const nextListPriceCurrency = book.listPriceCurrency || matchedCandidate.listPriceCurrency;

      const mergedSubjects = normalizeBookSubjectList(
        [...getBookSubjects(book), ...getBookSubjects(matchedCandidate)],
        16
      );
      const combinedSeedTags = mergeStructuredBookTags(book.tags, matchedCandidate.tags, {
        maxTags: 16,
      });
      const enriched = await tagging.enrichBook(
        {
          title: book.title,
          ...(nextSubtitle ? { subtitle: nextSubtitle } : {}),
          authors: nextAuthors,
          isbn13: nextIsbn13,
          format: book.format,
          pageCount: nextPageCount,
          publishedYear: nextPublishedYear,
          ageMin: book.ageMin,
          ageMax: book.ageMax,
          readingStage: book.readingStage,
          tags: combinedSeedTags,
          synopsis: candidateSynopsis || nextSynopsis,
          summary: candidateSynopsis || nextSynopsis,
          subjects: mergedSubjects,
          ...(nextSeries ? { series: nextSeries } : {}),
        },
        state.settings,
        { preserveExplicitAgeAndStage: true }
      );
      const nextTags = mergeStructuredBookTags(combinedSeedTags, enriched.tags, { maxTags: 16 });
      const nextReadingLevelHint =
        book.readingLevelHint ||
        enriched.readingLevelHint ||
        matchedCandidate.readingLevelHint;
      const syncedAge = syncTargetAgeRange(
        book.targetAgeRange || matchedCandidate.targetAgeRange,
        book.ageMin ?? matchedCandidate.ageMin,
        book.ageMax ?? matchedCandidate.ageMax
      );

      // Merge & deduplicate provider sources cleanly (without retaining inline rawPayload)
      /** @type {Map<string, import('../types/models.js').ProviderSource>} */
      const sourceMap = new Map();
      /** @type {import('../types/models.js').ProviderSource[]} */
      const rawCombinedSources = [
        ...matchedCandidate.sources.map((src) => {
          const { rawPayload: _omitted, ...cleanSrc } = src;
          return cleanSrc;
        }),
        ...cleanedExistingSources,
        ...(enriched.aiProvenance ? [enriched.aiProvenance] : []),
      ];

      for (const src of rawCombinedSources) {
        const key = String(src?.provider || '').trim().toLowerCase();
        if (!key) continue;
        const cleanExt = cleanProviderExternalId(src.externalId);
        const { externalId: _prevExt, ...restSrc } = src;
        /** @type {import('../types/models.js').ProviderSource} */
        const normalizedSrc = {
          ...restSrc,
          provider: key,
          ...(cleanExt ? { externalId: cleanExt } : {}),
        };
        const prev = sourceMap.get(key);
        if (!prev) {
          sourceMap.set(key, normalizedSrc);
        } else if (!prev.externalId && normalizedSrc.externalId) {
          sourceMap.set(key, { ...prev, externalId: normalizedSrc.externalId });
        }
      }

      if (sourceMap.has('google-books') || sourceMap.has('open-library')) {
        sourceMap.delete('seed');
      }

      const nextSources = Array.from(sourceMap.values());
      const hasGoogleAfter = sourceMap.has('google-books');
      if (!hadGoogleBefore && hasGoogleAfter) {
        addedGoogleSourceCount += 1;
      }

      /** @type {import('../types/models.js').Book} */
      const updatedBook = {
        ...book,
        isbn13: nextIsbn13,
        ...(nextIsbn10 ? { isbn10: nextIsbn10 } : {}),
        ...(nextWorkKey ? { openLibraryWorkKey: nextWorkKey } : {}),
        ...(nextWikidataQid ? { wikidataQid: nextWikidataQid } : {}),
        ...(nextSubtitle ? { subtitle: nextSubtitle } : {}),
        authors: nextAuthors,
        ...(nextPublishedYear ? { publishedYear: nextPublishedYear } : {}),
        ...(nextPageCount ? { pageCount: nextPageCount } : {}),
        ...(nextCoverUrl ? { coverUrl: nextCoverUrl } : {}),
        ...(nextSynopsis ? { synopsis: nextSynopsis } : {}),
        ...(nextDescriptionHighlights && nextDescriptionHighlights.length > 0
          ? { descriptionHighlights: nextDescriptionHighlights }
          : {}),
        ...(nextSeries ? { series: nextSeries } : {}),
        ...(nextLanguage ? { language: nextLanguage } : {}),
        ...(nextPublisher ? { publisher: nextPublisher } : {}),
        ...(nextDimensions ? { dimensions: nextDimensions } : {}),
        ...(nextAverageRating !== undefined ? { averageRating: nextAverageRating } : {}),
        ...(nextRatingsCount !== undefined ? { ratingsCount: nextRatingsCount } : {}),
        ...(nextAverageRatingProvider ? { averageRatingProvider: nextAverageRatingProvider } : {}),
        ...(nextPreviewLink ? { previewLink: nextPreviewLink } : {}),
        ...(nextListPriceAmount !== undefined ? { listPriceAmount: nextListPriceAmount } : {}),
        ...(nextListPriceCurrency ? { listPriceCurrency: nextListPriceCurrency } : {}),
        ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
        ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
        ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
        ...(coverWasAdded ? {} : book.dominantColor ? { dominantColor: book.dominantColor } : {}),
        ...(nextReadingLevelHint ? { readingLevelHint: nextReadingLevelHint } : {}),
        subjects: mergedSubjects,
        tags: nextTags,
        sources: nextSources,
      };
      if (coverWasAdded) {
        delete updatedBook.dominantColor;
        delete updatedBook.dominantColorSwatches;
        delete updatedBook.dominantColorMode;
      }

      if (matchedCandidate.rawPayloads && state.settings.retainRawProviderPayloads !== false) {
        await storage.saveBookPayload(book.id, matchedCandidate.rawPayloads);
      }

      const didChange = JSON.stringify(updatedBook) !== JSON.stringify(book);
      if (didChange) {
        updatedCount += 1;
      }
      nextBooks.push(didChange ? updatedBook : book);
    }

    if (updatedCount > 0) {
      await commit({
        ...state,
        books: nextBooks,
      });
      if (typeof setTimeout !== 'undefined' && typeof document !== 'undefined') {
        const timer = setTimeout(() => {
          void backfillMissingCoverTints();
        }, 100);
        /** @type {any} */ (timer)?.unref?.();
      }
    }

    const details = [
      addedGoogleSourceCount > 0 ? `${addedGoogleSourceCount} linked to Google Books` : '',
      addedCoversCount > 0 ? `${addedCoversCount} new cover(s)` : '',
      addedDescriptionsCount > 0 ? `${addedDescriptionsCount} new synopsis(es)` : '',
    ]
      .filter(Boolean)
      .join(', ');

    notify(
      updatedCount > 0
        ? `Updated ${updatedCount} library ${updatedCount === 1 ? 'book' : 'books'}${
            details ? ` (${details})` : ''
          }.`
        : checkedCount > 0
          ? `Checked ${checkedCount} ${checkedCount === 1 ? 'book' : 'books'} — library metadata is already up to date.`
          : 'All library books already include Google Books metadata, covers, and synopses.',
      updatedCount > 0 ? 'success' : 'info'
    );

    return {
      checkedCount,
      updatedCount,
      addedCoversCount,
      addedDescriptionsCount,
      addedGoogleSourceCount,
      skippedCount,
      errorsCount,
    };
  }

  /**
   * Removes a book from catalog, its archived raw payloads, and cleans references in rotations.
   * @param {string} bookId
   */
  async function deleteBook(bookId) {
    const target = state.books.find((b) => b.id === bookId);
    if (!target) return;
    if (Array.isArray(target.recordings)) {
      for (const rec of target.recordings) {
        if (rec?.id) {
          await deleteBookAudioBlob(rec.id);
        }
      }
    }
    await storage.deleteBookPayload(bookId);
    await commit({
      ...state,
      books: state.books.filter((b) => b.id !== bookId),
      rotations: state.rotations.map((rot) => ({
        ...rot,
        bookIds: rot.bookIds.filter((id) => id !== bookId),
        completedBookIds: rot.completedBookIds.filter((id) => id !== bookId),
        pickedBookIds: Array.isArray(rot.pickedBookIds)
          ? rot.pickedBookIds.filter((id) => id !== bookId)
          : [],
        pickedAutoReadBookIds: Array.isArray(rot.pickedAutoReadBookIds)
          ? rot.pickedAutoReadBookIds.filter((id) => id !== bookId)
          : [],
        pickedCycleOnlyReadBookIds: Array.isArray(rot.pickedCycleOnlyReadBookIds)
          ? rot.pickedCycleOnlyReadBookIds.filter((id) => id !== bookId)
          : [],
        placedBookIds: Array.isArray(rot.placedBookIds)
          ? rot.placedBookIds.filter((id) => id !== bookId)
          : [],
      })),
    });
    notify(`Removed "${target.title}" from library.`, 'info');
  }

  /**
   * Explicitly updates per-rotation `picked` and/or `read` state for a book inside a rotation.
   * When `picked` is marked `true` and `read` is not explicitly provided (`undefined`), `read`
   * automatically defaults to `true` (and keeps profile `readHistoryBookIds` + `lastReadAt` synced).
   *
   * @param {string} rotationId
   * @param {string} bookId
   * @param {{
   *   picked?: boolean,
   *   read?: boolean,
   *   _pickOrigin?: 'auto-from-pick' | 'prior-read' | 'already-in-cycle',
   *   _preservePriorRead?: boolean
   * }} statusPatch
   */
  async function setRotationBookStatus(rotationId, bookId, statusPatch = {}) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation || !rotation.bookIds.includes(bookId)) return;

    const wasRead = rotation.completedBookIds.includes(bookId);
    const currentPicked = Array.isArray(rotation.pickedBookIds) ? rotation.pickedBookIds : [];
    const currentPickedAutoRead = Array.isArray(rotation.pickedAutoReadBookIds)
      ? rotation.pickedAutoReadBookIds
      : [];
    const currentPickedCycleOnlyRead = Array.isArray(rotation.pickedCycleOnlyReadBookIds)
      ? rotation.pickedCycleOnlyReadBookIds
      : [];
    const wasPicked = currentPicked.includes(bookId);

    const nextPickedBool =
      statusPatch.picked !== undefined ? Boolean(statusPatch.picked) : wasPicked;
    // Picking a book automatically marks it as read unless `read: false` is explicitly supplied
    const nextReadBool =
      statusPatch.read !== undefined
        ? Boolean(statusPatch.read)
        : statusPatch.picked === true
          ? true
          : wasRead;

    let nextPickedAutoRead = currentPickedAutoRead;
    let nextPickedCycleOnlyRead = currentPickedCycleOnlyRead;

    if (statusPatch._pickOrigin === 'auto-from-pick' && nextPickedBool && nextReadBool) {
      nextPickedAutoRead = Array.from(new Set([...currentPickedAutoRead, bookId]));
      nextPickedCycleOnlyRead = currentPickedCycleOnlyRead.filter((id) => id !== bookId);
    } else if (statusPatch._pickOrigin === 'prior-read' && nextPickedBool && nextReadBool) {
      nextPickedAutoRead = currentPickedAutoRead.filter((id) => id !== bookId);
      nextPickedCycleOnlyRead = Array.from(new Set([...currentPickedCycleOnlyRead, bookId]));
    } else if (
      statusPatch._pickOrigin === 'already-in-cycle' ||
      statusPatch.read !== undefined ||
      statusPatch.picked === false
    ) {
      nextPickedAutoRead = currentPickedAutoRead.filter((id) => id !== bookId);
      nextPickedCycleOnlyRead = currentPickedCycleOnlyRead.filter((id) => id !== bookId);
    }

    const originChanged =
      nextPickedAutoRead.length !== currentPickedAutoRead.length ||
      nextPickedCycleOnlyRead.length !== currentPickedCycleOnlyRead.length;

    if (nextPickedBool === wasPicked && nextReadBool === wasRead && !originChanged) {
      return;
    }

    const nextCompleted = nextReadBool
      ? wasRead
        ? rotation.completedBookIds
        : [...rotation.completedBookIds, bookId]
      : rotation.completedBookIds.filter((id) => id !== bookId);

    const nextPicked = nextPickedBool
      ? wasPicked
        ? currentPicked
        : [...currentPicked, bookId]
      : currentPicked.filter((id) => id !== bookId);

    const now = new Date().toISOString();
    const readChanged = nextReadBool !== wasRead;
    const preservePriorRead = Boolean(statusPatch._preservePriorRead);

    const nextRotations = state.rotations.map((r) => {
      if (r.id === rotationId) {
        return {
          ...r,
          completedBookIds: nextCompleted,
          pickedBookIds: nextPicked,
          pickedAutoReadBookIds: nextPickedAutoRead,
          pickedCycleOnlyReadBookIds: nextPickedCycleOnlyRead,
          updatedAt: now,
        };
      }
      // If unmarking read on the profile's active shelf (and not merely reverting a pick on a previously read book),
      // keep active shelves for the same child consistent.
      if (
        readChanged &&
        !nextReadBool &&
        !preservePriorRead &&
        r.profileId === rotation.profileId &&
        r.status === 'active' &&
        r.completedBookIds.includes(bookId)
      ) {
        return {
          ...r,
          completedBookIds: r.completedBookIds.filter((id) => id !== bookId),
          updatedAt: now,
        };
      }
      return r;
    });

    if (!readChanged || (!nextReadBool && preservePriorRead)) {
      await commitFast({
        ...state,
        rotations: nextRotations,
      });
      return;
    }

    const stillReadOnProfileShelf = nextRotations.some(
      (r) =>
        r.profileId === rotation.profileId &&
        r.status === 'active' &&
        r.completedBookIds.includes(bookId)
    );

    const nextProfiles = state.profiles.map((p) => {
      if (p.id !== rotation.profileId) return p;
      const historySet = new Set(p.readHistoryBookIds);
      const readingSet = new Set(Array.isArray(p.currentlyReadingBookIds) ? p.currentlyReadingBookIds : []);
      if (nextReadBool) {
        historySet.add(bookId);
        readingSet.delete(bookId);
      } else if (!stillReadOnProfileShelf) {
        historySet.delete(bookId);
      }
      return {
        ...p,
        readHistoryBookIds: Array.from(historySet),
        currentlyReadingBookIds: Array.from(readingSet),
      };
    });

    const anyProfileStillRead = nextProfiles.some(
      (p) => Array.isArray(p.readHistoryBookIds) && p.readHistoryBookIds.includes(bookId)
    );

    const nextBooks = state.books.map((b) => {
      if (b.id !== bookId) return b;
      if (nextReadBool) {
        return { ...b, lastReadAt: now };
      }
      if (!anyProfileStillRead) {
        const { lastReadAt: _cleared, ...rest } = b;
        return rest;
      }
      return b;
    });

    await commitFast({
      ...state,
      books: nextBooks,
      profiles: nextProfiles,
      rotations: nextRotations,
    });
  }

  /**
   * Toggles whether a book was picked during a specific rotation.
   * Picking a book automatically marks it as read in that rotation and updates reading history.
   * Unpicking a book that was already read in a prior rotation (or read manually before picking)
   * removes only the picked marker for this rotation while preserving its pre-existing Read status.
   *
   * @param {string} rotationId
   * @param {string} bookId
   */
  async function toggleRotationBookPicked(rotationId, bookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) return;
    const isPicked = Array.isArray(rotation.pickedBookIds) && rotation.pickedBookIds.includes(bookId);
    if (!isPicked) {
      const profile = state.profiles.find((p) => p.id === rotation.profileId);
      const wasInCycleCompleted = rotation.completedBookIds.includes(bookId);
      const wasInPriorHistory =
        Boolean(profile && Array.isArray(profile.readHistoryBookIds) && profile.readHistoryBookIds.includes(bookId)) ||
        state.rotations.some(
          (r) =>
            r.id !== rotationId &&
            r.profileId === rotation.profileId &&
            Array.isArray(r.completedBookIds) &&
            r.completedBookIds.includes(bookId)
        );
      const _pickOrigin = wasInCycleCompleted
        ? 'already-in-cycle'
        : wasInPriorHistory
          ? 'prior-read'
          : 'auto-from-pick';
      await setRotationBookStatus(rotationId, bookId, {
        picked: true,
        read: true,
        _pickOrigin,
      });
      return;
    }

    const isAutoFromPick =
      Array.isArray(rotation.pickedAutoReadBookIds) &&
      rotation.pickedAutoReadBookIds.includes(bookId);
    const isCycleOnlyFromPriorRead =
      Array.isArray(rotation.pickedCycleOnlyReadBookIds) &&
      rotation.pickedCycleOnlyReadBookIds.includes(bookId);

    if (isAutoFromPick) {
      const hasOtherRotationRead = state.rotations.some(
        (r) =>
          r.id !== rotationId &&
          r.profileId === rotation.profileId &&
          Array.isArray(r.completedBookIds) &&
          r.completedBookIds.includes(bookId)
      );
      await setRotationBookStatus(rotationId, bookId, {
        picked: false,
        read: false,
        _preservePriorRead: hasOtherRotationRead,
      });
    } else if (isCycleOnlyFromPriorRead) {
      await setRotationBookStatus(rotationId, bookId, {
        picked: false,
        read: false,
        _preservePriorRead: true,
      });
    } else {
      await setRotationBookStatus(rotationId, bookId, { picked: false });
    }
  }

  /**
   * Toggles read/completed state for a book inside a rotation and keeps profile `readHistoryBookIds`
   * and book `lastReadAt` cleanly synchronized in both directions (marking AND unmarking).
   * @param {string} rotationId
   * @param {string} bookId
   */
  async function toggleRotationBookRead(rotationId, bookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) return;
    const isDone = rotation.completedBookIds.includes(bookId);
    await setRotationBookStatus(rotationId, bookId, { read: !isDone });
  }

  /**
   * Toggles physical shelf placement check-off for a book inside a rotation (for stocking/cleanup).
   * @param {string} rotationId
   * @param {string} bookId
   */
  async function toggleRotationBookPlaced(rotationId, bookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation || !rotation.bookIds.includes(bookId)) return;
    const currentPlaced = Array.isArray(rotation.placedBookIds) ? rotation.placedBookIds : [];
    const isPlaced = currentPlaced.includes(bookId);
    const nextPlaced = isPlaced
      ? currentPlaced.filter((id) => id !== bookId)
      : [...currentPlaced, bookId];

    const now = new Date().toISOString();
    await commit({
      ...state,
      rotations: state.rotations.map((r) =>
        r.id === rotationId ? { ...r, placedBookIds: nextPlaced, updatedAt: now } : r
      ),
    });
  }

  /**
   * Batch sets physical shelf placement check-offs for a rotation (e.g. Check All, Check Completed, or Clear).
   * @param {string} rotationId
   * @param {string[]} bookIds
   */
  async function setRotationBooksPlaced(rotationId, bookIds) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) return;
    const validSet = new Set(rotation.bookIds);
    const nextPlaced = Array.from(
      new Set((bookIds || []).filter((id) => typeof id === 'string' && validSet.has(id)))
    );
    const now = new Date().toISOString();
    await commit({
      ...state,
      rotations: state.rotations.map((r) =>
        r.id === rotationId ? { ...r, placedBookIds: nextPlaced, updatedAt: now } : r
      ),
    });
  }

  /**
   * Toggles read status for any catalog book (including off-shelf books in the storage box)
   * for a specific child profile, keeping any active rotation shelf in sync.
   * @param {string | undefined} profileId
   * @param {string} bookId
   */
  async function toggleProfileBookRead(profileId, bookId) {
    const profile =
      state.profiles.find((p) => p.id === (profileId || state.activeProfileId)) ||
      state.profiles[0];
    if (!profile) return;
    const bookExists = state.books.some((b) => b.id === bookId);
    if (!bookExists) return;

    const activeRot = state.rotations.find(
      (r) => r.profileId === profile.id && r.status === 'active'
    );
    const isCurrentlyRead =
      profile.readHistoryBookIds.includes(bookId) ||
      Boolean(activeRot && activeRot.completedBookIds.includes(bookId));

    const now = new Date().toISOString();
    const nextProfiles = state.profiles.map((p) => {
      if (p.id !== profile.id) return p;
      const historySet = new Set(p.readHistoryBookIds);
      const readingSet = new Set(Array.isArray(p.currentlyReadingBookIds) ? p.currentlyReadingBookIds : []);
      if (isCurrentlyRead) {
        historySet.delete(bookId);
      } else {
        historySet.add(bookId);
        readingSet.delete(bookId);
      }
      return {
        ...p,
        readHistoryBookIds: Array.from(historySet),
        currentlyReadingBookIds: Array.from(readingSet),
      };
    });

    const nextRotations = state.rotations.map((r) => {
      if (r.profileId !== profile.id) return r;
      if (isCurrentlyRead && r.completedBookIds.includes(bookId)) {
        return {
          ...r,
          completedBookIds: r.completedBookIds.filter((id) => id !== bookId),
          updatedAt: now,
        };
      }
      if (
        !isCurrentlyRead &&
        r.status === 'active' &&
        r.bookIds.includes(bookId) &&
        !r.completedBookIds.includes(bookId)
      ) {
        return {
          ...r,
          completedBookIds: [...r.completedBookIds, bookId],
          updatedAt: now,
        };
      }
      return r;
    });

    const anyProfileStillRead = nextProfiles.some(
      (p) => Array.isArray(p.readHistoryBookIds) && p.readHistoryBookIds.includes(bookId)
    );

    const nextBooks = state.books.map((b) => {
      if (b.id !== bookId) return b;
      if (!isCurrentlyRead) {
        return { ...b, lastReadAt: now };
      }
      if (!anyProfileStillRead) {
        const { lastReadAt: _cleared, ...rest } = b;
        return rest;
      }
      return b;
    });

    await commit({
      ...state,
      books: nextBooks,
      profiles: nextProfiles,
      rotations: nextRotations,
    });
  }

  /**
   * Explicitly sets a reader's reading progress state for any book (`to-read` | `reading` | `read`),
   * keeping `currentlyReadingBookIds`, `readHistoryBookIds`, active rotation `completedBookIds`,
   * and `book.lastReadAt` cleanly synchronized.
   *
   * @param {string | undefined} profileId
   * @param {string} bookId
   * @param {import('../types/models.js').BookReadingStatus} status
   */
  async function setProfileBookReadingStatus(profileId, bookId, status) {
    const profile =
      state.profiles.find((p) => p.id === (profileId || state.activeProfileId)) ||
      state.profiles[0];
    if (!profile) return;
    const bookExists = state.books.some((b) => b.id === bookId);
    if (!bookExists) return;

    const cleanStatus = status === 'read' || status === 'reading' ? status : 'to-read';
    const now = new Date().toISOString();

    const nextProfiles = state.profiles.map((p) => {
      if (p.id !== profile.id) return p;
      const historySet = new Set(p.readHistoryBookIds);
      const readingSet = new Set(Array.isArray(p.currentlyReadingBookIds) ? p.currentlyReadingBookIds : []);
      if (cleanStatus === 'read') {
        historySet.add(bookId);
        readingSet.delete(bookId);
      } else if (cleanStatus === 'reading') {
        readingSet.delete(bookId);
        readingSet.add(bookId);
        historySet.delete(bookId);
      } else {
        readingSet.delete(bookId);
        historySet.delete(bookId);
      }
      return {
        ...p,
        readHistoryBookIds: Array.from(historySet),
        currentlyReadingBookIds: Array.from(readingSet),
      };
    });

    let rotationsChanged = false;
    const nextRotations = state.rotations.map((r) => {
      if (r.profileId !== profile.id) return r;
      if (cleanStatus === 'read') {
        if (
          r.status === 'active' &&
          r.bookIds.includes(bookId) &&
          !r.completedBookIds.includes(bookId)
        ) {
          rotationsChanged = true;
          return {
            ...r,
            completedBookIds: [...r.completedBookIds, bookId],
            updatedAt: now,
          };
        }
        return r;
      }
      if (r.completedBookIds.includes(bookId)) {
        rotationsChanged = true;
        return {
          ...r,
          completedBookIds: r.completedBookIds.filter((id) => id !== bookId),
          updatedAt: now,
        };
      }
      return r;
    });

    const anyProfileStillRead = nextProfiles.some(
      (p) => Array.isArray(p.readHistoryBookIds) && p.readHistoryBookIds.includes(bookId)
    );

    let booksChanged = false;
    const nextBooks = state.books.map((b) => {
      if (b.id !== bookId) return b;
      if (cleanStatus === 'read') {
        booksChanged = true;
        return { ...b, lastReadAt: now };
      }
      if (!anyProfileStillRead && b.lastReadAt) {
        booksChanged = true;
        const { lastReadAt: _cleared, ...rest } = b;
        return rest;
      }
      return b;
    });

    await commitFast({
      ...state,
      books: booksChanged ? nextBooks : state.books,
      profiles: nextProfiles,
      rotations: rotationsChanged ? nextRotations : state.rotations,
    });
    const targetBook = nextBooks.find((b) => b.id === bookId);
    if (targetBook) {
      void syncService.recordInteractionEvent({
        event_type: 'reading_status',
        signal_kind: 'explicit',
        book: targetBook,
        profileId: profile.id,
        payload: { status: cleanStatus },
      });
    }
  }

  /**
   * Generates a full Phase 4 rotation shelf using the Rotation Engine (age fit, topic tags,
   * free-text objective, recency cooldown, variety constraints, and optional deterministic seed).
   *
   * @param {{
   *   title?: string,
   *   objective?: string,
   *   status?: 'active' | 'saved',
   *   count?: number,
   *   preferredTags?: string[],
   *   cooldownDays?: number,
   *   swapDays?: number,
   *   varietyMix?: boolean,
   *   requiredFormat?: import('../types/models.js').BookFormat | 'any',
   *   seed?: string,
   *   profileId?: string,
   *   keepOtherActive?: boolean,
   *   onlyMatches?: boolean
   * }} input
   */
  async function generateRotation(input) {
    const profile =
      state.profiles.find((p) => p.id === (input.profileId || state.activeProfileId)) ||
      state.profiles[0];

    if (!profile) {
      throw new Error('Create a reader profile before generating a rotation.');
    }

    if (state.books.length === 0) {
      throw new Error('Add at least one book to your catalog before generating a rotation.');
    }

    const desiredCount = normalizePositiveBookCount(
      input.count,
      profile.defaultRotationSize || 4
    );
    const cooldownDays =
      input.cooldownDays !== undefined && !Number.isNaN(Number(input.cooldownDays))
        ? Math.max(0, Math.min(90, Number(input.cooldownDays)))
        : profile.cooldownDays;
    const swapDays =
      input.swapDays !== undefined &&
      input.swapDays !== null &&
      !Number.isNaN(Number(input.swapDays)) &&
      Number(input.swapDays) >= 1
        ? Math.max(1, Math.min(90, Math.trunc(Number(input.swapDays))))
        : cooldownDays >= 1
          ? cooldownDays
          : profile.cooldownDays || 14;

    const cleanTags = Array.isArray(input.preferredTags)
      ? input.preferredTags.map((t) => t.toLowerCase().trim()).filter(Boolean)
      : [...profile.favoriteTopics];

    const cleanSeed = String(input.seed || '').trim();
    const objective =
      String(input.objective || '').trim() ||
      `Matched to ${profile.name} (Age ${profile.age})`;

    /** @type {import('../types/models.js').RotationRuleConfig} */
    const rules = {
      count: desiredCount,
      objective,
      preferredTags: cleanTags,
      cooldownDays,
      swapDays,
      varietyMix: input.varietyMix !== false,
      ...(input.requiredFormat && input.requiredFormat !== 'any'
        ? { requiredFormat: input.requiredFormat }
        : {}),
      ...(cleanSeed ? { seed: cleanSeed } : {}),
    };

    const now = new Date().toISOString();
    const engineOut = generateRotationSelection({
      books: state.books,
      profile,
      rules,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      onlyMatches: Boolean(input.onlyMatches),
      nowIso: now,
    });

    if (engineOut.selectedBookIds.length === 0) {
      throw new Error('No eligible books matched those rotation rules.');
    }

    const targetStatus = input.status === 'saved' ? 'saved' : 'active';
    const newRotId = createId('rot');
    /** @type {import('../types/models.js').RotationList} */
    const newRotation = {
      id: newRotId,
      profileId: profile.id,
      title: String(input.title || '').trim() || `${profile.name}'s Curated Shelf`,
      rules,
      bookIds: engineOut.selectedBookIds,
      completedBookIds: [],
      pickedBookIds: [],
      placedBookIds: [],
      status: targetStatus,
      createdAt: now,
      updatedAt: now,
      ...(targetStatus === 'active' ? { activatedAt: now, lastActiveAt: now } : {}),
      slotAddedAt: syncRotationSlotAddedAt(undefined, engineOut.selectedBookIds, now, {
        resetAll: true,
      }),
    };

    const updatedExisting =
      targetStatus === 'active' && !input.keepOtherActive
        ? state.rotations.map((r) =>
            r.profileId === profile.id && r.status === 'active'
              ? {
                  ...r,
                  status: /** @type {const} */ ('saved'),
                  lastActiveAt: now,
                  updatedAt: now,
                }
              : r
          )
        : state.rotations;

    const updatedBooks =
      targetStatus === 'active'
        ? recordBooksRotated(state.books, engineOut.selectedBookIds, {
            rotatedAt: now,
            rotationId: newRotId,
            profileId: profile.id,
          })
        : state.books;

    await commit({
      ...state,
      books: updatedBooks,
      rotations: [newRotation, ...updatedExisting],
    });

    const cooldownNote =
      engineOut.relaxedCooldownCount > 0
        ? ` (${engineOut.relaxedCooldownCount} included from cooldown due to small catalog)`
        : '';
    const savedHint = targetStatus === 'saved' ? ' as Saved shelf' : '';
    notify(`Generated "${newRotation.title}"${savedHint} for ${profile.name}${cooldownNote}.`, 'success');
    return newRotation;
  }

  /**
   * Backward-compatible alias used by quick starter calls.
   * @param {{ title: string, objective: string, count: number }} input
   */
  async function createStarterRotation(input) {
    return generateRotation(input);
  }

  /**
   * Post-generation Edit Operation 1:
   * Replaces a selected book inside `rotationId` with a random eligible book from the catalog.
   *
   * @param {string} rotationId
   * @param {string} targetBookId
   * @param {{ seedOverride?: string }} [opts]
   */
  async function replaceRotationBookRandom(rotationId, targetBookId, opts = {}) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) throw new Error('Rotation shelf not found.');
    const profile =
      state.profiles.find((p) => p.id === rotation.profileId) || state.profiles[0];

    const now = new Date().toISOString();
    const candidates = pickRandomEligibleBooks({
      books: state.books,
      profile,
      rotation,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      count: 1,
      seedOverride: opts.seedOverride,
      nowIso: now,
    });

    if (candidates.length === 0) {
      throw new Error(
        'All books in your family library are already on this shelf — add more books first.'
      );
    }

    const replacement = candidates[0];
    const updatedRotation = applyBookReplacement(rotation, targetBookId, replacement.id, now);
    const updatedBooks = recordBooksRotated(state.books, [replacement.id], {
      rotatedAt: now,
      rotationId: rotation.id,
      profileId: rotation.profileId,
    });

    await commit({
      ...state,
      books: updatedBooks,
      rotations: state.rotations.map((r) => (r.id === rotationId ? updatedRotation : r)),
    });

    notify(`Swapped in "${replacement.title}".`, 'success');
    return replacement;
  }

  /**
   * Post-generation Edit Operation 2:
   * Replaces a selected book inside `rotationId` with an explicit user-chosen `replacementBookId`.
   *
   * @param {string} rotationId
   * @param {string} targetBookId
   * @param {string} replacementBookId
   */
  async function replaceRotationBookManual(rotationId, targetBookId, replacementBookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) throw new Error('Rotation shelf not found.');
    const replacement = state.books.find((b) => b.id === replacementBookId);
    if (!replacement) throw new Error('Replacement book not found in catalog.');

    const now = new Date().toISOString();
    const updatedRotation = applyBookReplacement(rotation, targetBookId, replacement.id, now);
    const updatedBooks = recordBooksRotated(state.books, [replacement.id], {
      rotatedAt: now,
      rotationId: rotation.id,
      profileId: rotation.profileId,
    });

    await commit({
      ...state,
      books: updatedBooks,
      rotations: state.rotations.map((r) => (r.id === rotationId ? updatedRotation : r)),
    });

    notify(`Replaced slot with "${replacement.title}".`, 'success');
    return updatedRotation;
  }

  /**
   * Post-generation Edit Operation 3a:
   * Appends one or multiple manually selected books to `rotationId`.
   *
   * @param {string} rotationId
   * @param {string[]} bookIdsToAdd
   */
  async function addBooksToRotationManual(rotationId, bookIdsToAdd) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) throw new Error('Rotation shelf not found.');

    const validIds = bookIdsToAdd.filter((id) => state.books.some((b) => b.id === id));
    const now = new Date().toISOString();
    const { rotation: updatedRotation, addedIds } = applyBookAdditions(rotation, validIds, now);

    if (addedIds.length === 0) {
      throw new Error('Select at least one book that is not already on this shelf.');
    }

    const updatedBooks = recordBooksRotated(state.books, addedIds, {
      rotatedAt: now,
      rotationId: rotation.id,
      profileId: rotation.profileId,
    });
    await commit({
      ...state,
      books: updatedBooks,
      rotations: state.rotations.map((r) => (r.id === rotationId ? updatedRotation : r)),
    });

    notify(
      `Added ${addedIds.length} ${addedIds.length === 1 ? 'book' : 'books'} to "${rotation.title}".`,
      'success'
    );
    return addedIds;
  }

  /**
   * Post-generation Edit Operation 3b:
   * Appends `count` random eligible books to `rotationId`.
   *
   * @param {string} rotationId
   * @param {number} [count]
   * @param {{ seedOverride?: string }} [opts]
   */
  async function addBooksToRotationRandom(rotationId, count = 1, opts = {}) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) throw new Error('Rotation shelf not found.');
    const profile =
      state.profiles.find((p) => p.id === rotation.profileId) || state.profiles[0];

    const safeCount = normalizePositiveBookCount(count, 1);
    const now = new Date().toISOString();
    const picked = pickRandomEligibleBooks({
      books: state.books,
      profile,
      rotation,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      count: safeCount,
      seedOverride: opts.seedOverride,
      nowIso: now,
    });

    if (picked.length === 0) {
      throw new Error('No additional catalog books are available outside this shelf.');
    }

    const { rotation: updatedRotation, addedIds } = applyBookAdditions(
      rotation,
      picked.map((b) => b.id),
      now
    );
    const updatedBooks = recordBooksRotated(state.books, addedIds, {
      rotatedAt: now,
      rotationId: rotation.id,
      profileId: rotation.profileId,
    });

    await commit({
      ...state,
      books: updatedBooks,
      rotations: state.rotations.map((r) => (r.id === rotationId ? updatedRotation : r)),
    });

    notify(
      `Added ${addedIds.length} random eligible ${addedIds.length === 1 ? 'book' : 'books'} to "${rotation.title}".`,
      'success'
    );
    return picked;
  }

  /**
   * Refreshes an existing rotation shelf from its rules against the current family library
   * (e.g. after buying new books that match its tags, binding, or objective).
   *
   * - `'add-matches'`: Appends newly matching off-shelf library books (preserving all existing shelf books & progress).
   * - `'redraw-unread'`: Keeps read and picked books on the shelf and re-draws the remaining slots up to `rules.count`.
   *
   * @param {string} rotationId
   * @param {{
   *   mode?: 'add-matches' | 'redraw-unread',
   *   bookIds?: string[],
   *   limit?: number,
   *   rulesPatch?: Partial<import('../types/models.js').RotationRuleConfig>
   * }} [options]
   */
  async function refreshRotationFromRules(rotationId, options = {}) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) throw new Error('Rotation shelf not found.');
    const profile =
      state.profiles.find((p) => p.id === rotation.profileId) || state.profiles[0];

    const now = new Date().toISOString();
    const mode = options.mode === 'redraw-unread' ? 'redraw-unread' : 'add-matches';
    const nextRules = options.rulesPatch
      ? {
          ...rotation.rules,
          ...options.rulesPatch,
        }
      : rotation.rules;
    const workingRotation = options.rulesPatch
      ? { ...rotation, rules: nextRules }
      : rotation;

    if (mode === 'add-matches') {
      let idsToAdd = Array.isArray(options.bookIds)
        ? options.bookIds.filter((id) => !rotation.bookIds.includes(id))
        : [];

      if (idsToAdd.length === 0) {
        const { matchingBooks } = findMatchingNewBooksForRotation({
          books: state.books,
          profile,
          rotation: workingRotation,
          rotations: state.rotations,
          weights: state.settings?.matchingWeights,
          nowIso: now,
        });
        const maxToAdd =
          typeof options.limit === 'number' && options.limit > 0
            ? Math.trunc(options.limit)
            : Math.max(1, Number(nextRules.count) || 5);
        idsToAdd = matchingBooks.slice(0, maxToAdd).map((entry) => entry.book.id);
      }

      if (idsToAdd.length === 0) {
        throw new Error('No new off-shelf library books match these rotation rules yet.');
      }

      const { rotation: appendedRotation, addedIds } = applyBookAdditions(
        workingRotation,
        idsToAdd,
        now
      );
      if (addedIds.length === 0) {
        throw new Error('Matching books are already on this rotation shelf.');
      }

      const updatedBooks =
        rotation.status === 'active'
          ? recordBooksRotated(state.books, addedIds, {
              rotatedAt: now,
              rotationId: rotation.id,
              profileId: rotation.profileId,
            })
          : state.books;

      await commit({
        ...state,
        books: updatedBooks,
        rotations: state.rotations.map((r) => (r.id === rotationId ? appendedRotation : r)),
      });

      notify(
        `Added ${addedIds.length} new matching ${addedIds.length === 1 ? 'book' : 'books'} to "${rotation.title}".`,
        'success'
      );
      return { rotation: appendedRotation, addedIds, removedIds: [] };
    }

    const redrawn = computeRedrawnRotationBooks({
      books: state.books,
      profile,
      rotation: workingRotation,
      rotations: state.rotations,
      weights: state.settings?.matchingWeights,
      nowIso: now,
    });

    if (redrawn.nextBookIds.length === 0) {
      throw new Error('No eligible library books matched those rotation rules.');
    }

    const nextSet = new Set(redrawn.nextBookIds);
    const baseSlots = syncRotationSlotAddedAt(
      rotation.slotAddedAt,
      redrawn.nextBookIds,
      now,
      { fallbackStartIso: rotation.activatedAt || rotation.createdAt || now }
    );
    for (const addedId of redrawn.addedBookIds) {
      baseSlots[addedId] = now;
    }

    /** @type {import('../types/models.js').RotationList} */
    const updatedRotation = {
      ...workingRotation,
      bookIds: redrawn.nextBookIds,
      completedBookIds: (rotation.completedBookIds || []).filter((id) => nextSet.has(id)),
      pickedBookIds: (rotation.pickedBookIds || []).filter((id) => nextSet.has(id)),
      pickedAutoReadBookIds: (rotation.pickedAutoReadBookIds || []).filter((id) =>
        nextSet.has(id)
      ),
      pickedCycleOnlyReadBookIds: (rotation.pickedCycleOnlyReadBookIds || []).filter((id) =>
        nextSet.has(id)
      ),
      placedBookIds: (rotation.placedBookIds || []).filter((id) => nextSet.has(id)),
      slotAddedAt: baseSlots,
      updatedAt: now,
    };

    const updatedBooks =
      rotation.status === 'active' && redrawn.addedBookIds.length > 0
        ? recordBooksRotated(state.books, redrawn.addedBookIds, {
            rotatedAt: now,
            rotationId: rotation.id,
            profileId: rotation.profileId,
          })
        : state.books;

    await commit({
      ...state,
      books: updatedBooks,
      rotations: state.rotations.map((r) => (r.id === rotationId ? updatedRotation : r)),
    });

    notify(
      redrawn.addedBookIds.length > 0
        ? `Updated "${rotation.title}" with ${redrawn.addedBookIds.length} fresh ${redrawn.addedBookIds.length === 1 ? 'book' : 'books'}.`
        : `"${rotation.title}" is already up to date with your library.`,
      'success'
    );
    return {
      rotation: updatedRotation,
      addedIds: redrawn.addedBookIds,
      removedIds: redrawn.removedBookIds,
    };
  }

  /**
   * Removes a single book slot from a rotation shelf (while keeping the book in the family library).
   * @param {string} rotationId
   * @param {string} bookId
   */
  async function removeBookFromRotation(rotationId, bookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) return;
    if (rotation.bookIds.length <= 1) {
      notify('A rotation shelf needs at least one book. Use Replace instead.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const nextRotations = state.rotations.map((r) => {
      if (r.id !== rotationId) return r;
      const nextBookIds = r.bookIds.filter((id) => id !== bookId);
      return {
        ...r,
        bookIds: nextBookIds,
        completedBookIds: r.completedBookIds.filter((id) => id !== bookId),
        pickedBookIds: Array.isArray(r.pickedBookIds)
          ? r.pickedBookIds.filter((id) => id !== bookId)
          : [],
        pickedAutoReadBookIds: Array.isArray(r.pickedAutoReadBookIds)
          ? r.pickedAutoReadBookIds.filter((id) => id !== bookId)
          : [],
        pickedCycleOnlyReadBookIds: Array.isArray(r.pickedCycleOnlyReadBookIds)
          ? r.pickedCycleOnlyReadBookIds.filter((id) => id !== bookId)
          : [],
        placedBookIds: Array.isArray(r.placedBookIds)
          ? r.placedBookIds.filter((id) => id !== bookId)
          : [],
        slotAddedAt: syncRotationSlotAddedAt(r.slotAddedAt, nextBookIds, now, {
          fallbackStartIso: r.activatedAt || r.createdAt || now,
        }),
        updatedAt: now,
      };
    });
    await commit({ ...state, rotations: nextRotations });
    notify('Removed book from rotation shelf.', 'info');
  }

  /**
   * Toggles a book's membership inside any rotation shelf (active or saved).
   * @param {string} rotationId
   * @param {string} bookId
   * @returns {Promise<'added' | 'removed' | 'blocked'>}
   */
  async function toggleBookInRotation(rotationId, bookId) {
    const rotation = state.rotations.find((r) => r.id === rotationId);
    if (!rotation) return 'blocked';
    const isMember = rotation.bookIds.includes(bookId);
    if (isMember) {
      if (rotation.bookIds.length <= 1) {
        notify('A rotation shelf needs at least one book.', 'error');
        return 'blocked';
      }
      await removeBookFromRotation(rotationId, bookId);
      return 'removed';
    }
    await addBooksToRotationManual(rotationId, [bookId]);
    return 'added';
  }

  /**
   * Deletes an entire saved or active rotation shelf while:
   * - Keeping all catalog books (`state.books`) and child reading accomplishments (`profile.readHistoryBookIds`
   *   and `book.lastReadAt`) completely intact.
   * - Rolling back any cooldown/rotation-history entries created specifically by `rotationId` so deleting
   *   an accidental or test rotation never leaves its books stuck in a phantom cooldown.
   * - Automatically promoting the profile's next saved rotation to `'active'` if the deleted shelf was active.
   *
   * @param {string} rotationId
   */
  async function deleteRotation(rotationId) {
    const target = state.rotations.find((r) => r.id === rotationId);
    if (!target) return;
    const remaining = state.rotations.filter((r) => r.id !== rotationId);

    // If we deleted the active shelf for this profile, promote their next most recent shelf if one exists
    if (target.status === 'active') {
      const candidateIndex = remaining.findIndex((r) => r.profileId === target.profileId);
      if (candidateIndex !== -1) {
        const promotedNow = new Date().toISOString();
        const candidate = remaining[candidateIndex];
        remaining[candidateIndex] = {
          ...candidate,
          status: 'active',
          activatedAt: promotedNow,
          lastActiveAt: promotedNow,
          slotAddedAt: syncRotationSlotAddedAt(
            candidate.slotAddedAt,
            candidate.bookIds,
            promotedNow,
            {
              fallbackStartIso: candidate.activatedAt || candidate.createdAt || promotedNow,
            }
          ),
          updatedAt: promotedNow,
        };
      }
    }

    const reconciledBooks = state.books.map((book) => {
      const prevHistory = Array.isArray(book.rotationHistory) ? book.rotationHistory : [];
      const filteredHistory = prevHistory.filter((entry) => entry?.rotationId !== rotationId);
      const removedHistoryCount = prevHistory.length - filteredHistory.length;

      if (removedHistoryCount === 0) {
        return book;
      }

      // Determine latest remaining rotation timestamp for this book across surviving history or surviving shelves
      let latestRemainingIso =
        filteredHistory.length > 0
          ? filteredHistory[filteredHistory.length - 1].rotatedAt
          : undefined;
      if (!latestRemainingIso) {
        for (const survivingRot of remaining) {
          if (survivingRot.bookIds.includes(book.id)) {
            const rotStamp = survivingRot.activatedAt || survivingRot.createdAt;
            if (rotStamp && (!latestRemainingIso || rotStamp > latestRemainingIso)) {
              latestRemainingIso = rotStamp;
            }
          }
        }
      }

      const prevCount =
        typeof book.rotationCount === 'number'
          ? book.rotationCount
          : Math.max(prevHistory.length, book.lastRotatedAt ? 1 : 0);
      const decrementedCount = Math.max(
        filteredHistory.length,
        latestRemainingIso ? 1 : 0,
        prevCount - Math.max(1, removedHistoryCount)
      );

      const nextBook = { ...book };
      if (filteredHistory.length > 0) {
        nextBook.rotationHistory = filteredHistory;
      } else {
        delete nextBook.rotationHistory;
      }
      if (latestRemainingIso) {
        nextBook.lastRotatedAt = latestRemainingIso;
      } else {
        delete nextBook.lastRotatedAt;
      }
      if (decrementedCount > 0) {
        nextBook.rotationCount = decrementedCount;
      } else {
        delete nextBook.rotationCount;
      }
      return nextBook;
    });

    await commit({ ...state, books: reconciledBooks, rotations: remaining });
    notify(`Deleted rotation "${target.title}".`, 'info');
  }

  /**
   * Makes an existing saved rotation the active shelf for its profile.
   * @param {string} rotationId
   */
  async function setActiveRotation(rotationId) {
    const target = state.rotations.find((r) => r.id === rotationId);
    if (!target) return;
    const now = new Date().toISOString();
    const nextRotations = state.rotations.map((r) => {
      if (r.profileId !== target.profileId) return r;
      if (r.id === rotationId) {
        return {
          ...r,
          status: /** @type {const} */ ('active'),
          activatedAt: now,
          lastActiveAt: now,
          slotAddedAt: syncRotationSlotAddedAt(r.slotAddedAt, r.bookIds, now, {
            resetAll: true,
          }),
          updatedAt: now,
        };
      }
      if (r.status === 'active') {
        return {
          ...r,
          status: /** @type {const} */ ('saved'),
          lastActiveAt: now,
          updatedAt: now,
        };
      }
      return r;
    });
    const updatedBooks = recordBooksRotated(state.books, target.bookIds, {
      rotatedAt: now,
      rotationId: target.id,
      profileId: target.profileId,
    });
    await commit({ ...state, books: updatedBooks, rotations: nextRotations });
    notify(`Switched active shelf to "${target.title}".`, 'success');
  }

  /**
   * Toggles a rotation between `'active'` and `'saved'` without displacing other active shelves,
   * allowing multiple simultaneous active shelves (e.g., Home and Grandma's House).
   * @param {string} rotationId
   */
  async function toggleRotationActive(rotationId) {
    const target = state.rotations.find((r) => r.id === rotationId);
    if (!target) return;
    const now = new Date().toISOString();
    const activating = target.status !== 'active';
    const nextStatus = activating ? /** @type {const} */ ('active') : /** @type {const} */ ('saved');

    const nextRotations = state.rotations.map((r) => {
      if (r.id !== rotationId) return r;
      return {
        ...r,
        status: nextStatus,
        ...(activating
          ? {
              activatedAt: now,
              lastActiveAt: now,
              slotAddedAt: syncRotationSlotAddedAt(r.slotAddedAt, r.bookIds, now, {
                resetAll: true,
              }),
            }
          : target.status === 'active'
            ? { lastActiveAt: now }
            : {}),
        updatedAt: now,
      };
    });

    const updatedBooks = activating
      ? recordBooksRotated(state.books, target.bookIds, {
          rotatedAt: now,
          rotationId: target.id,
          profileId: target.profileId,
        })
      : state.books;

    await commit({ ...state, books: updatedBooks, rotations: nextRotations });
    notify(
      activating
        ? `"${target.title}" is now an active rotation.`
        : `Moved "${target.title}" to saved shelves.`,
      activating ? 'success' : 'info'
    );
  }

  /**
   * Updates an existing rotation shelf's name (`title`), description (`rules.objective`),
   * and any rotation rule parameters (`count`, `swapDays`, `cooldownDays`, `preferredTags`,
   * `requiredFormat`, `varietyMix`, `seed`) while preserving books, read completion status,
   * and schedule creation/activation timestamps.
   *
   * @param {string} rotationId
   * @param {{
   *   title?: string,
   *   description?: string,
   *   objective?: string,
   *   status?: 'active' | 'saved',
   *   count?: number,
   *   swapDays?: number,
   *   cooldownDays?: number,
   *   preferredTags?: string[] | string,
   *   requiredFormat?: import('../types/models.js').BookFormat | 'any' | '',
   *   varietyMix?: boolean,
   *   seed?: string
   * }} patch
   * @param {{ silent?: boolean, skipIfUnchanged?: boolean, keepOtherActive?: boolean }} [options]
   */
  async function updateRotationDetails(rotationId, patch, options = {}) {
    const existing = state.rotations.find((r) => r.id === rotationId);
    if (!existing) {
      throw new Error('Rotation shelf not found.');
    }

    const nextTitle =
      patch.title !== undefined ? String(patch.title).trim() : existing.title;
    if (!nextTitle) {
      throw new Error('Rotation name is required.');
    }

    const rawDesc =
      patch.description !== undefined
        ? patch.description
        : patch.objective !== undefined
          ? patch.objective
          : existing.rules.objective;
    const nextObjective = String(rawDesc ?? '').trim();

    const nextCount =
      patch.count !== undefined && !Number.isNaN(Number(patch.count))
        ? normalizePositiveBookCount(patch.count, 1)
        : existing.rules.count;

    const nextCooldownDays =
      patch.cooldownDays !== undefined && !Number.isNaN(Number(patch.cooldownDays))
        ? Math.max(0, Math.min(90, Math.trunc(Number(patch.cooldownDays))))
        : existing.rules.cooldownDays;

    const nextSwapDays =
      patch.swapDays !== undefined && !Number.isNaN(Number(patch.swapDays))
        ? Math.max(1, Math.min(90, Math.trunc(Number(patch.swapDays) || 1)))
        : existing.rules.swapDays;

    let nextPreferredTags = existing.rules.preferredTags || [];
    if (patch.preferredTags !== undefined) {
      const rawList = Array.isArray(patch.preferredTags)
        ? patch.preferredTags
        : String(patch.preferredTags || '').split(',');
      nextPreferredTags = Array.from(
        new Set(rawList.map((t) => String(t || '').toLowerCase().trim()).filter(Boolean))
      );
    }

    const nextVarietyMix =
      patch.varietyMix !== undefined
        ? Boolean(patch.varietyMix)
        : existing.rules.varietyMix !== false;

    const rawFormat =
      patch.requiredFormat !== undefined
        ? patch.requiredFormat
        : existing.rules.requiredFormat || 'any';
    const nextRequiredFormat =
      rawFormat === 'hardcover' || rawFormat === 'board-book' || rawFormat === 'paperback'
        ? rawFormat
        : undefined;

    const rawSeed =
      patch.seed !== undefined ? String(patch.seed || '').trim() : existing.rules.seed || '';
    const nextSeed = rawSeed || undefined;

    const nextStatus =
      patch.status === 'active' || patch.status === 'saved' ? patch.status : existing.status;

    /** @type {import('../types/models.js').RotationRuleConfig} */
    const nextRules = {
      count: nextCount,
      objective: nextObjective,
      preferredTags: nextPreferredTags,
      cooldownDays: nextCooldownDays,
      ...(nextSwapDays !== undefined ? { swapDays: nextSwapDays } : {}),
      varietyMix: nextVarietyMix,
      ...(nextRequiredFormat ? { requiredFormat: nextRequiredFormat } : {}),
      ...(nextSeed ? { seed: nextSeed } : {}),
    };

    const rulesUnchanged =
      existing.title === nextTitle &&
      existing.status === nextStatus &&
      existing.rules.count === nextRules.count &&
      (existing.rules.objective || '') === nextRules.objective &&
      JSON.stringify(existing.rules.preferredTags || []) ===
        JSON.stringify(nextRules.preferredTags) &&
      existing.rules.cooldownDays === nextRules.cooldownDays &&
      existing.rules.swapDays === nextRules.swapDays &&
      (existing.rules.varietyMix !== false) === Boolean(nextRules.varietyMix) &&
      (existing.rules.requiredFormat || undefined) === nextRules.requiredFormat &&
      (existing.rules.seed || undefined) === nextRules.seed;

    if (rulesUnchanged && options.skipIfUnchanged) {
      return existing;
    }

    const now = new Date().toISOString();
    const activatingNow = nextStatus === 'active' && existing.status !== 'active';
    const deactivatingNow = nextStatus === 'saved' && existing.status === 'active';

    /** @type {import('../types/models.js').RotationList} */
    const updatedRotation = {
      ...existing,
      title: nextTitle,
      status: nextStatus,
      rules: nextRules,
      updatedAt: now,
      ...(activatingNow
        ? { activatedAt: now, lastActiveAt: now }
        : deactivatingNow
          ? { lastActiveAt: now }
          : {}),
    };

    const nextRotations = state.rotations.map((r) => {
      if (r.id === rotationId) return updatedRotation;
      if (!options.keepOtherActive && activatingNow && r.profileId === existing.profileId && r.status === 'active') {
        return {
          ...r,
          status: /** @type {const} */ ('saved'),
          lastActiveAt: now,
          updatedAt: now,
        };
      }
      return r;
    });

    const nextBooks = activatingNow
      ? recordBooksRotated(state.books, existing.bookIds, {
          rotatedAt: now,
          rotationId: existing.id,
          profileId: existing.profileId,
        })
      : state.books;

    await commit({
      ...state,
      books: nextBooks,
      rotations: nextRotations,
    });
    if (!options.silent) {
      notify(`Updated "${updatedRotation.title}".`, 'success');
    }
    return updatedRotation;
  }

  /**
   * Adds a new user-defined `RotationPreset` configuration to `state.customPresets`.
   * @param {Parameters<typeof normalizeRotationPresetInput>[0]} input
   */
  async function addRotationPreset(input) {
    const preset = normalizeRotationPresetInput({
      ...input,
      id: undefined,
    });
    const currentCustom = Array.isArray(state.customPresets) ? state.customPresets : [];
    await commit({
      ...state,
      customPresets: [preset, ...currentCustom],
    });
    notify(`Saved collection preset "${preset.title}".`, 'success');
    return preset;
  }

  /**
   * Updates either an existing user-defined custom `RotationPreset` OR saves an in-place
   * override for a built-in default preset in `state.presetOverrides`.
   * @param {string} presetId
   * @param {Parameters<typeof normalizeRotationPresetInput>[0]} patch
   */
  async function updateRotationPreset(presetId, patch) {
    const currentCustom = Array.isArray(state.customPresets) ? state.customPresets : [];
    const existingCustom = currentCustom.find((p) => p.id === presetId);
    if (existingCustom) {
      const updated = normalizeRotationPresetInput(
        {
          ...existingCustom,
          ...patch,
          id: existingCustom.id,
          createdAt: existingCustom.createdAt,
        },
        { isCustom: true }
      );

      await commit({
        ...state,
        customPresets: currentCustom.map((p) => (p.id === presetId ? updated : p)),
      });
      notify(`Updated collection preset "${updated.title}".`, 'success');
      return updated;
    }

    const builtInBase = DEFAULT_ROTATION_PRESETS.find((p) => p.id === presetId);
    if (builtInBase) {
      const currentOverrides =
        state.presetOverrides && typeof state.presetOverrides === 'object'
          ? state.presetOverrides
          : {};
      const existingEffective = currentOverrides[presetId]
        ? { ...builtInBase, ...currentOverrides[presetId] }
        : builtInBase;

      const updatedBuiltIn = normalizeRotationPresetInput(
        {
          ...existingEffective,
          ...patch,
          id: builtInBase.id,
        },
        { isCustom: false, isBuiltInOverride: true }
      );

      await commit({
        ...state,
        presetOverrides: {
          ...currentOverrides,
          [presetId]: updatedBuiltIn,
        },
      });
      notify(`Updated preset "${updatedBuiltIn.title}".`, 'success');
      return updatedBuiltIn;
    }

    throw new Error('Collection preset not found.');
  }

  /**
   * Restores an edited built-in `RotationPreset` back to its factory configuration.
   * @param {string} presetId
   */
  async function resetBuiltInPreset(presetId) {
    const builtInBase = DEFAULT_ROTATION_PRESETS.find((p) => p.id === presetId);
    const currentOverrides =
      state.presetOverrides && typeof state.presetOverrides === 'object'
        ? state.presetOverrides
        : {};
    if (!builtInBase || !currentOverrides[presetId]) return false;

    const nextOverrides = { ...currentOverrides };
    delete nextOverrides[presetId];

    await commit({
      ...state,
      presetOverrides: nextOverrides,
    });
    notify(`Restored "${builtInBase.title}" to default settings.`, 'info');
    return true;
  }

  /**
   * Deletes a user-defined custom `RotationPreset`.
   * @param {string} presetId
   */
  async function deleteRotationPreset(presetId) {
    const currentCustom = Array.isArray(state.customPresets) ? state.customPresets : [];
    const target = currentCustom.find((p) => p.id === presetId);
    if (!target) return false;

    await commit({
      ...state,
      customPresets: currentCustom.filter((p) => p.id !== presetId),
    });
    notify(`Removed preset "${target.title}".`, 'info');
    return true;
  }

  /**
   * Toggles whether a preset is Active (participates in notifications) or Paused.
   * @param {string} presetId
   */
  async function togglePresetActive(presetId) {
    const all = getAllRotationPresets(state);
    const target = all.find((p) => p.id === presetId);
    if (!target) {
      throw new Error('Collection preset not found.');
    }
    const nextIsActive = target.isActive === false;
    return updateRotationPreset(presetId, { isActive: nextIsActive });
  }

  /**
   * Generates a curated rotation shelf from any built-in or custom `RotationPreset` using the
   * user's library books and the preset's title, description, topic preferences, book count,
   * swap cycle, cooldown, binding preference, and deterministic seed.
   *
   * @param {string} presetId
   * @param {{ profileId?: string, status?: 'active' | 'saved', keepOtherActive?: boolean, title?: string, count?: number, swapDays?: number, onlyMatches?: boolean }} [options]
   */
  async function generateRotationFromPreset(presetId, options = {}) {
    const allPresets = getAllRotationPresets(state);
    const preset = allPresets.find((p) => p.id === presetId);
    if (!preset) {
      throw new Error('Collection preset not found.');
    }

    return generateRotation({
      title: options.title?.trim() || preset.title,
      objective: preset.description,
      status: options.status,
      count: options.count ?? preset.count,
      preferredTags: preset.preferredTags,
      cooldownDays: preset.cooldownDays,
      swapDays: options.swapDays ?? preset.swapDays,
      varietyMix: preset.varietyMix,
      requiredFormat: preset.requiredFormat,
      seed: preset.seed,
      profileId: options.profileId,
      keepOtherActive: options.keepOtherActive,
      onlyMatches: options.onlyMatches,
    });
  }

  /** @type {Promise<any>} */
  let syncNotificationsQueue = Promise.resolve();

  /**
   * Scans active presets within `presetAlertDaysBefore` / `presetAlertDaysAfter` and active shelf Swap Day
   * reminders, appending persistent unread `AppNotification` records without duplicating existing `alertKey`s
   * or semantic cycle alerts. Serialized via a promise queue so concurrent calls cannot create duplicates.
   *
   * @param {Date | string | number} [referenceDate]
   */
  function syncNotifications(referenceDate = new Date()) {
    const run = async () => {
      const activeProfile =
        state.profiles.find((p) => p.id === state.activeProfileId) || state.profiles[0] || null;
      if (!activeProfile) return state.notifications || [];

      const activeRotation =
        state.rotations.find((r) => r.profileId === activeProfile.id && r.status === 'active') || null;
      const profileRotations = state.rotations.filter((r) => r.profileId === activeProfile.id);

      const rawExistingList = Array.isArray(state.notifications) ? state.notifications : [];
      /** @type {import('../types/models.js').AppNotification[]} */
      const existingList = [];
      /** @type {Map<string, number>} */
      const dedupeIndexMap = new Map();
      let dedupedExistingChanged = false;

      for (const item of rawExistingList) {
        const dKey = resolveNotificationDedupeKey(item);
        if (dKey && dedupeIndexMap.has(dKey)) {
          const prevIdx = dedupeIndexMap.get(dKey);
          if (prevIdx !== undefined) {
            const prev = existingList[prevIdx];
            existingList[prevIdx] = {
              ...prev,
              ...(prev.dismissed || item.dismissed ? { dismissed: true } : {}),
              ...(prev.readAt || item.readAt ? { readAt: prev.readAt || item.readAt } : {}),
            };
          }
          dedupedExistingChanged = true;
          continue;
        }
        if (dKey) dedupeIndexMap.set(dKey, existingList.length);
        existingList.push(item);
      }

      const byAlertKey = new Map();
      const byDedupeKey = new Map();
      for (const n of existingList) {
        if (n.alertKey) byAlertKey.set(n.alertKey, n);
        const dk = resolveNotificationDedupeKey(n);
        if (dk && !byDedupeKey.has(dk)) byDedupeKey.set(dk, n);
      }

      const nowIso = new Date().toISOString();
      let changed = dedupedExistingChanged;
      /** @type {import('../types/models.js').AppNotification[]} */
      const added = [];
      /** @type {Set<string>} */
      const queuedKeys = new Set();
      /** @type {Map<string, Partial<import('../types/models.js').AppNotification>>} */
      const patchById = new Map();

      // 1. Seasonal / Tradition Preset Reminders (skipping paused presets via findMatchingStartDatePresets)
      const allPresets = getAllRotationPresets(state);
      const presetMatches = findMatchingStartDatePresets(allPresets, referenceDate, {
        activeRotation,
        profileRotations,
        daysBefore: state.settings.presetAlertDaysBefore ?? 2,
        daysAfter: state.settings.presetAlertDaysAfter ?? 5,
      });

      for (const { preset, schedule } of presetMatches) {
        if (!schedule.alertKey) continue;
        const scopedAlertKey = `${schedule.alertKey}::${activeProfile.id}`;
        const signed = schedule.signedDaysFromStart || 0;
        const daysRemaining = signed < 0 ? Math.abs(signed) : 0;
        const timingHeadline =
          signed < 0
            ? `Available in ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} (${schedule.formattedDateLabel})`
            : signed === 0
              ? `Suggested today (${schedule.formattedDateLabel})`
              : `Suggested ${signed} ${signed === 1 ? 'day' : 'days'} ago (${schedule.formattedDateLabel})`;

        const title = `${preset.title} · ${timingHeadline}`;
        const message = `${preset.description} (${preset.count} books · ${preset.swapDays}d cycle for ${activeProfile.name})`;

        const candidateNotif = {
          id: '',
          kind: /** @type {const} */ ('preset-upcoming'),
          title,
          message,
          alertKey: scopedAlertKey,
          presetId: preset.id,
          profileId: activeProfile.id,
          daysRemaining,
          createdAt: nowIso,
        };
        const semanticKey = resolveNotificationDedupeKey(candidateNotif);
        if (queuedKeys.has(scopedAlertKey) || (semanticKey && queuedKeys.has(semanticKey))) {
          continue;
        }
        queuedKeys.add(scopedAlertKey);
        if (semanticKey) queuedKeys.add(semanticKey);

        const existing =
          byAlertKey.get(scopedAlertKey) ||
          (semanticKey ? byDedupeKey.get(semanticKey) : undefined);
        if (!existing) {
          added.push({
            ...candidateNotif,
            id: createId('notif'),
          });
          changed = true;
        } else if (
          !existing.dismissed &&
          (existing.title !== title || existing.daysRemaining !== daysRemaining)
        ) {
          patchById.set(existing.id, { title, message, daysRemaining });
          changed = true;
        }
      }

      // 2. Active Shelf Swap Day Reminder
      if (activeRotation) {
        const swapSched = computeRotationSchedule(activeRotation, activeProfile, referenceDate);
        if (swapSched.isDue) {
          const swapKey = `swap::${swapSched.reminderKey}`;
          const timing =
            swapSched.daysOverdue > 0
              ? `${swapSched.daysOverdue}d overdue (${swapSched.dueDateLabel})`
              : `due today (${swapSched.dueDateLabel})`;
          const title = `Swap Day ${timing}: ${activeRotation.title}`;
          const message = `${activeProfile.name}’s ${swapSched.cycleDays}-day shelf cycle is ready for a fresh rotation.`;

          const candidateSwap = {
            id: '',
            kind: /** @type {const} */ ('swap-due'),
            title,
            message,
            alertKey: swapKey,
            rotationId: activeRotation.id,
            profileId: activeProfile.id,
            daysRemaining: 0,
            createdAt: nowIso,
          };
          const semanticSwapKey = resolveNotificationDedupeKey(candidateSwap);
          if (!queuedKeys.has(swapKey) && (!semanticSwapKey || !queuedKeys.has(semanticSwapKey))) {
            queuedKeys.add(swapKey);
            if (semanticSwapKey) queuedKeys.add(semanticSwapKey);

            const existing =
              byAlertKey.get(swapKey) ||
              (semanticSwapKey ? byDedupeKey.get(semanticSwapKey) : undefined);
            if (!existing) {
              added.push({
                ...candidateSwap,
                id: createId('notif'),
              });
              changed = true;
            } else if (!existing.dismissed && existing.title !== title) {
              patchById.set(existing.id, { title, message });
              changed = true;
            }
          }
        }
      }

      // 3. Reader Taste Calibration Reminder (when active reader has < 3 taste signals: ratings, loved, wishlist, or not-interested)
      const calibOnboardingStatus = state.settings?.onboarding?.status;
      const isOnboardingInProgress =
        calibOnboardingStatus === 'pending' || calibOnboardingStatus === 'in_progress';
      if (activeProfile && state.books.length > 0 && !isOnboardingInProgress) {
        const tasteSignalCount = state.books.filter((b) => {
          const isOwnerOrShared =
            !Array.isArray(b.owners) ||
            b.owners.length === 0 ||
            b.owners.includes(activeProfile.id) ||
            b.owners.includes('shared');
          const hasRating =
            Boolean(b.userRatings && typeof b.userRatings[activeProfile.id] === 'number');
          const isLoved = isBookLovedForProfile(b, activeProfile.id);
          const isWishlist =
            normalizeCollectionStatus(b.collectionStatus) === 'wishlist' && isOwnerOrShared;
          const isDisliked =
            Array.isArray(b.discardedByProfileIds) &&
            b.discardedByProfileIds.includes(activeProfile.id);
          return hasRating || isLoved || isWishlist || isDisliked;
        }).length;

        const calibKey = `taste-calibration::${activeProfile.id}`;
        const existingCalib =
          byAlertKey.get(calibKey) ||
          byDedupeKey.get(`taste-calibration::${activeProfile.id}`);

        if (tasteSignalCount < 3) {
          const title = `Calibrate ${activeProfile.name}’s Reading Taste`;
          const message = `Vote on a few diverse books in the Taste Arena to instantly tune recommendations for ${activeProfile.name}.`;

          const candidateCalib = {
            id: '',
            kind: /** @type {const} */ ('taste-calibration'),
            title,
            message,
            alertKey: calibKey,
            profileId: activeProfile.id,
            daysRemaining: 0,
            createdAt: nowIso,
          };
          const semanticCalibKey = resolveNotificationDedupeKey(candidateCalib);
          if (!queuedKeys.has(calibKey) && (!semanticCalibKey || !queuedKeys.has(semanticCalibKey))) {
            queuedKeys.add(calibKey);
            if (semanticCalibKey) queuedKeys.add(semanticCalibKey);

            if (!existingCalib) {
              added.push({
                ...candidateCalib,
                id: createId('notif'),
              });
              changed = true;
            } else if (!existingCalib.dismissed && existingCalib.title !== title) {
              patchById.set(existingCalib.id, { title, message });
              changed = true;
            }
          }
        } else if (existingCalib && !existingCalib.dismissed) {
          patchById.set(existingCalib.id, {
            dismissed: true,
            readAt: existingCalib.readAt || nowIso,
          });
          changed = true;
        }
      }

      if (!changed) return existingList;

      const updatedExisting = existingList.map((n) =>
        patchById.has(n.id) ? { ...n, ...patchById.get(n.id) } : n
      );
      const nextList = [...added, ...updatedExisting].slice(0, 80);
      await commitFast({
        ...state,
        notifications: nextList,
      });
      return nextList;
    };

    const nextTask = syncNotificationsQueue.then(run, run);
    syncNotificationsQueue = nextTask.catch(() => {});
    return nextTask;
  }

  /**
   * Marks a single notification as read in persistent history.
   * @param {string} notificationId
   */
  async function markNotificationRead(notificationId) {
    const existingList = Array.isArray(state.notifications) ? state.notifications : [];
    const target = existingList.find((n) => n.id === notificationId);
    if (!target || target.readAt) return;
    const nowIso = new Date().toISOString();
    await commit({
      ...state,
      notifications: existingList.map((n) =>
        n.id === notificationId ? { ...n, readAt: nowIso } : n
      ),
    });
  }

  /**
   * Marks all notifications in history as read.
   */
  async function markAllNotificationsRead() {
    const existingList = Array.isArray(state.notifications) ? state.notifications : [];
    if (!existingList.some((n) => !n.readAt)) return;
    const nowIso = new Date().toISOString();
    await commit({
      ...state,
      notifications: existingList.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
    });
  }

  /**
   * Dismisses an active notification alert (marking it read & dismissed while keeping it in history).
   * @param {string} notificationId
   */
  async function dismissNotificationAlert(notificationId) {
    const existingList = Array.isArray(state.notifications) ? state.notifications : [];
    const target = existingList.find((n) => n.id === notificationId);
    if (!target || target.dismissed) return;
    const nowIso = new Date().toISOString();
    await commit({
      ...state,
      notifications: existingList.map((n) =>
        n.id === notificationId ? { ...n, dismissed: true, readAt: n.readAt || nowIso } : n
      ),
    });
  }

  /**
   * Clears all notification history entries.
   */
  async function clearNotificationHistory() {
    const existingList = Array.isArray(state.notifications) ? state.notifications : [];
    if (existingList.length === 0) return;
    await commit({
      ...state,
      notifications: [],
    });
    notify('Cleared notification history.', 'info');
  }

  /**
   * Updates user settings (theme, provider configuration, AI opt-in, scan mode).
   * @param {Partial<import('../types/models.js').AppSettings>} patch
   */
  async function updateSettings(patch) {
    const prevTintMode = normalizeTintMode(state.settings?.dynamicCoverTintMode);
    const nextSettings = createSafeDefaultSettings({
      ...state.settings,
      ...patch,
    });
    const nextTintMode = normalizeTintMode(nextSettings.dynamicCoverTintMode);

    // Swap cached mode colors immediately so switching between Prominent/Dominant/Soft is instant
    let nextBooks = state.books;
    /** @type {Array<{ id: string, coverUrl: string }>} */
    const missingForMode = [];
    if (nextTintMode !== prevTintMode) {
      let anySwapped = false;
      nextBooks = state.books.map((b) => {
        if (b.dominantColorSource === 'manual') return b;
        const cachedHex = normalizeHexColor(b.dominantColorByMode?.[nextTintMode]);
        if (cachedHex) {
          anySwapped = true;
          return {
            ...b,
            dominantColor: cachedHex,
            dominantColorMode: nextTintMode,
          };
        }
        if (b.coverUrl) {
          missingForMode.push({ id: b.id, coverUrl: b.coverUrl });
        }
        return b;
      });
      if (!anySwapped) nextBooks = state.books;
    }

    await commitFast({
      ...state,
      settings: nextSettings,
      books: nextBooks,
    });

    if (missingForMode.length > 0 && typeof document !== 'undefined') {
      setTimeout(() => {
        for (const item of missingForMode) {
          resolveAndPersistBookCoverTint(item.id, item.coverUrl, { mode: nextTintMode });
        }
      }, 150);
    }
  }

  /**
   * Toggles an external book metadata provider (`google-books` or `open-library`),
   * keeping at least one provider enabled so lookups remain functional.
   * @param {string} providerId
   */
  async function toggleMetadataProvider(providerId) {
    const current = new Set(state.settings.enabledMetadataProviders);
    if (current.has(providerId)) {
      if (current.size <= 1) {
        notify('Keep at least one catalog metadata provider enabled.', 'error');
        return false;
      }
      current.delete(providerId);
    } else {
      current.add(providerId);
    }
    await updateSettings({ enabledMetadataProviders: Array.from(current) });
    return true;
  }

  /**
   * Restores all metadata & AI enrichment settings to safe, privacy-first defaults
   * while preserving household identity, onboarding state, theme, and camera preferences.
   */
  async function resetProviderSettingsToSafeDefaults() {
    const safeDefaults = createSafeDefaultSettings({
      language: state.settings.language,
      householdName: state.settings.householdName,
      onboarding: state.settings.onboarding,
      devModeUnlocked: state.settings.devModeUnlocked,
      showMiniWizards: state.settings.showMiniWizards,
      theme: state.settings.theme,
      themePreset: state.settings.themePreset,
      bookDetailStyle: state.settings.bookDetailStyle,
      bookDetailCoverMode: state.settings.bookDetailCoverMode,
      bookDetailSectionStyle: state.settings.bookDetailSectionStyle,
      bookViewMode: state.settings.bookViewMode,
      bookCardSize: state.settings.bookCardSize,
      bookCardCustomWidth: state.settings.bookCardCustomWidth,
      bookCardInfoPlacement: state.settings.bookCardInfoPlacement,
      bookCardFrame: state.settings.bookCardFrame,
      showBookCoverOverlays: state.settings.showBookCoverOverlays,
      bookCardFields: state.settings.bookCardFields,
      bookCardAgeFormat: state.settings.bookCardAgeFormat,
      bookCardTextAlign: state.settings.bookCardTextAlign,
      bookCardSuggestionHint: state.settings.bookCardSuggestionHint,
      bookCardSectionOverrides: state.settings.bookCardSectionOverrides,
      sidebarArtworkMode: state.settings.sidebarArtworkMode,
      sidebarArtworkId: state.settings.sidebarArtworkId,
      sidebarArtworkStyle: state.settings.sidebarArtworkStyle,
      sidebarDividerStyle: state.settings.sidebarDividerStyle,
      onboardingLandingMode: state.settings.onboardingLandingMode,
      nativeAppStyle: state.settings.nativeAppStyle,
      translucentTopBar: state.settings.translucentTopBar,
      topNavStyle: state.settings.topNavStyle,
      translucentBottomBar: state.settings.translucentBottomBar,
      bottomNavStyle: state.settings.bottomNavStyle,
      bookCardShadow: state.settings.bookCardShadow,
      notificationsEnabled: state.settings.notificationsEnabled,
      coverAspectRatio: state.settings.coverAspectRatio,
      coverCorners: state.settings.coverCorners,
      dynamicCoverTint: state.settings.dynamicCoverTint,
      dynamicCoverTintAccent: state.settings.dynamicCoverTintAccent,
      dynamicCoverTintStyle: state.settings.dynamicCoverTintStyle,
      dynamicCoverTintBehavior: state.settings.dynamicCoverTintBehavior,
      dynamicCoverTintMode: state.settings.dynamicCoverTintMode,
      dynamicCoverTintCircularFade: state.settings.dynamicCoverTintCircularFade,
      dynamicCoverTintLinearFade: state.settings.dynamicCoverTintLinearFade,
      showPresetDecorations: state.settings.showPresetDecorations,
      presetCornerArtSize: state.settings.presetCornerArtSize,
      preferredScanMode: state.settings.preferredScanMode,
      homeActiveRotationStyle: state.settings.homeActiveRotationStyle,
      homeActiveRotationProgressStyle: state.settings.homeActiveRotationProgressStyle,
      matchingWeights: state.settings.matchingWeights,
      taggingRules: state.settings.taggingRules,
    });
    await commit({
      ...state,
      settings: safeDefaults,
    });
    notify('Restored safe privacy-first provider & AI defaults.', 'info');
  }

  /**
   * Updates the optional parent or household display name inside `settings.householdName`.
   * @param {string} rawName
   * @param {{ silent?: boolean }} [options]
   */
  async function setHouseholdName(rawName, options = {}) {
    const cleanName = String(rawName || '').trim().slice(0, 80);
    await commit({
      ...state,
      settings: createSafeDefaultSettings({
        ...state.settings,
        householdName: cleanName,
      }),
    });
    if (!options.silent) {
      notify(
        cleanName
          ? `Saved household name "${cleanName}".`
          : 'Cleared household display name.',
        'success'
      );
    }
  }

  /**
   * Updates guided onboarding wizard progress cleanly without disturbing catalog or profiles.
   * @param {Partial<import('../types/models.js').OnboardingProgressState>} patch
   */
  async function updateOnboarding(patch = {}) {
    const prev = state.settings.onboarding || {
      status: 'pending',
      currentStep: 0,
      completedSteps: [],
      skippedSteps: [],
    };
    const nextOnboarding = {
      ...prev,
      ...patch,
      completedSteps: Array.isArray(patch.completedSteps)
        ? patch.completedSteps
        : prev.completedSteps || [],
      skippedSteps: Array.isArray(patch.skippedSteps)
        ? patch.skippedSteps
        : prev.skippedSteps || [],
    };
    await commit({
      ...state,
      settings: {
        ...state.settings,
        onboarding: nextOnboarding,
      },
    });
  }

  /**
   * Marks onboarding completed or skipped (or exits QA preview cleanly without losing real data).
   * @param {{ skipped?: boolean }} [options]
   */
  async function completeOnboarding(options = {}) {
    const prev = state.settings.onboarding;
    if (prev?.previewMode) {
      return exitPreviewOnboarding();
    }
    const now = new Date().toISOString();
    const skipped = Boolean(options.skipped);
    await commit({
      ...state,
      settings: {
        ...state.settings,
        onboarding: {
          status: skipped ? 'skipped' : 'completed',
          currentStep: 6,
          completedSteps: Array.isArray(prev?.completedSteps) ? prev.completedSteps : [],
          skippedSteps: Array.isArray(prev?.skippedSteps) ? prev.skippedSteps : [],
          ...(prev?.startedAt ? { startedAt: prev.startedAt } : {}),
          completedAt: now,
        },
      },
    });
  }

  /**
   * Enters an ephemeral QA Preview of the first-time onboarding flow after backing up
   * the user's current library state into the isolated QA snapshot key.
   */
  async function previewOnboarding() {
    if (!state.settings.onboarding?.previewMode) {
      saveQaUserSnapshot(state);
    }
    const now = new Date().toISOString();
    const deviceLang = detectDeviceLanguage();
    await commit({
      ...state,
      settings: {
        ...state.settings,
        language: deviceLang,
        searchLanguages: getDefaultBookSearchLanguages(deviceLang),
        onboarding: {
          status: 'in_progress',
          currentStep: 0,
          completedSteps: [],
          skippedSteps: [],
          previewMode: true,
          startedAt: now,
        },
      },
    });
  }

  /**
   * Exits Onboarding Preview Mode and restores the backed-up library snapshot safely.
   */
  async function exitPreviewOnboarding() {
    const snapshot = loadQaUserSnapshot();
    const now = new Date().toISOString();
    if (snapshot) {
      await commit({
        ...snapshot,
        settings: {
          ...snapshot.settings,
          devModeUnlocked: state.settings.devModeUnlocked || snapshot.settings.devModeUnlocked,
          onboarding: {
            status: 'completed',
            currentStep: 6,
            completedSteps: snapshot.settings.onboarding?.completedSteps || [],
            skippedSteps: snapshot.settings.onboarding?.skippedSteps || [],
            completedAt: snapshot.settings.onboarding?.completedAt || now,
          },
        },
      });
      notify('Exited onboarding preview and restored your library.', 'info');
      return true;
    }

    await commit({
      ...state,
      settings: {
        ...state.settings,
        onboarding: {
          status: 'completed',
          currentStep: 6,
          completedSteps: [],
          skippedSteps: [],
          completedAt: now,
        },
      },
    });
    notify('Exited onboarding preview.', 'info');
    return true;
  }

  /**
   * Restarts the onboarding wizard at Step 0 while keeping existing profiles and books intact.
   */
  async function restartOnboarding() {
    const now = new Date().toISOString();
    await commit({
      ...state,
      settings: {
        ...state.settings,
        onboarding: {
          status: 'in_progress',
          currentStep: 0,
          completedSteps: [],
          skippedSteps: [],
          startedAt: now,
        },
      },
    });
  }

  /**
   * Resets only the onboarding completion flag back to `'pending'` while preserving all user data.
   */
  async function resetOnboardingCompletionFlag() {
    const now = new Date().toISOString();
    await commit({
      ...state,
      settings: {
        ...state.settings,
        onboarding: {
          status: 'pending',
          currentStep: 0,
          completedSteps: [],
          skippedSteps: [],
          startedAt: now,
        },
      },
    });
    notify('Onboarding flag reset to pending (data preserved).', 'info');
  }

  /**
   * Archives the active user's library into the QA snapshot key (when non-empty) and switches
   * into a fresh zero-profile clean-slate New User onboarding state.
   */
  async function switchToNewUserCleanSlate() {
    const hasData =
      state.profiles.length > 0 ||
      state.books.length > 0 ||
      state.rotations.length > 0 ||
      Boolean(state.settings.householdName);
    if (hasData && !state.settings.onboarding?.previewMode) {
      saveQaUserSnapshot(state);
    }
    clearAuxiliaryLocalStorageKeys();
    const clean = createEmptyOnboardingState({
      theme: state.settings.theme,
      themePreset: state.settings.themePreset,
      devModeUnlocked: state.settings.devModeUnlocked,
      showMiniWizards: state.settings.showMiniWizards,
    });
    await commit(clean);
    notify('Switched to a clean-slate New User onboarding state.', 'info');
  }

  /**
   * Restores the previously archived Existing User QA snapshot from storage.
   */
  async function restoreExistingUserSnapshot() {
    const snapshot = loadQaUserSnapshot();
    if (!snapshot) {
      throw new Error('No saved Existing User snapshot found.');
    }
    const now = new Date().toISOString();
    await commit({
      ...snapshot,
      settings: {
        ...snapshot.settings,
        devModeUnlocked: state.settings.devModeUnlocked || snapshot.settings.devModeUnlocked,
        onboarding: {
          status: 'completed',
          currentStep: 6,
          completedSteps: snapshot.settings.onboarding?.completedSteps || [],
          skippedSteps: snapshot.settings.onboarding?.skippedSteps || [],
          completedAt: snapshot.settings.onboarding?.completedAt || now,
        },
      },
    });
    notify('Restored Existing User library snapshot.', 'success');
    return snapshot;
  }

  /**
   * Wipes all local catalog, profile, rotation, payload archive, and QA snapshot data back to a clean slate.
   */
  async function clearAllTestData() {
    syncService.cancelScheduledPush();
    clearQaUserSnapshot();
    clearAuxiliaryLocalStorageKeys();
    await storage.clearBookPayloads();
    await storage.repositories.clearAll();
    catalogRawRecords = [];
    catalogCacheRecords = [];
    emitCatalog();
    const clean = createEmptyOnboardingState({
      theme: state.settings.theme,
      themePreset: state.settings.themePreset,
      devModeUnlocked: state.settings.devModeUnlocked,
      showMiniWizards: state.settings.showMiniWizards,
    });
    await commit(clean);
    notify('Cleared all local test data and reset to fresh onboarding.', 'info');
  }

  /**
   * Imports a validated JSON backup snapshot.
   * @param {string} rawJson
   */
  async function importBackupJson(rawJson) {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (_) {
      throw new Error('Selected file is not valid JSON.');
    }
    if (!isValidAppState(parsed)) {
      throw new Error(
        'Backup file is missing required Library Rotation fields (profiles, books, rotations).'
      );
    }
    await commit(migrateState(parsed));
    notify(
      `Restored ${parsed.books.length} books and ${parsed.profiles.length} profiles.`,
      'success'
    );
  }

  /**
   * Returns an initialized LibrarianProfileMemory record for a reader profile.
   * @param {string} [profileId]
   * @returns {import('../types/models.js').LibrarianProfileMemory}
   */
  function getOrCreateLibrarianMemory(profileId) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const existing = state.librarianMemoryByProfile?.[pid];
    if (existing && typeof existing === 'object') {
      return {
        ...createEmptyLibrarianMemory(pid),
        ...existing,
        profileId: pid,
      };
    }
    return createEmptyLibrarianMemory(pid);
  }

  /**
   * Creates or updates a Bunko conversation thread for a specific reader profile (bounded to 25 threads).
   * @param {string | undefined} profileId
   * @param {import('../types/models.js').LibrarianConversation} conversation
   */
  async function saveLibrarianConversation(profileId, conversation) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    if (!conversation || !conversation.id) return;
    const prevMap = state.librarianConversationsByProfile || {};
    const existingList = Array.isArray(prevMap[pid]) ? prevMap[pid] : [];
    const normalized = {
      ...conversation,
      profileId: pid,
      messages: Array.isArray(conversation.messages) ? conversation.messages.slice(-60) : [],
      updatedAt: conversation.updatedAt || new Date().toISOString(),
    };
    const nextList = [normalized, ...existingList.filter((c) => c.id !== normalized.id)].slice(0, 25);
    await commit({
      ...state,
      librarianConversationsByProfile: {
        ...prevMap,
        [pid]: nextList,
      },
    });
  }

  /**
   * Deletes a single saved Bunko conversation thread for a reader profile.
   * @param {string | undefined} profileId
   * @param {string} conversationId
   */
  async function deleteLibrarianConversation(profileId, conversationId) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const prevMap = state.librarianConversationsByProfile || {};
    const existingList = Array.isArray(prevMap[pid]) ? prevMap[pid] : [];
    const nextList = existingList.filter((c) => c.id !== conversationId);
    if (nextList.length === existingList.length) return;
    await commit({
      ...state,
      librarianConversationsByProfile: {
        ...prevMap,
        [pid]: nextList,
      },
    });
  }

  /**
   * Clears all saved Bunko conversation threads for a reader profile.
   * @param {string | undefined} profileId
   */
  async function clearLibrarianConversations(profileId) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const prevMap = state.librarianConversationsByProfile || {};
    await commit({
      ...state,
      librarianConversationsByProfile: {
        ...prevMap,
        [pid]: [],
      },
    });
    notify('Cleared Bunko conversation history for this reader.', 'info');
  }

  /**
   * Records explicit or implicit feedback ("like", "dislike", "accept", "reject") from Bunko
   * interactions into per-profile persistent memory and optionally marks the pick inside a conversation.
   *
   * @param {string | undefined} profileId
   * @param {{
   *   bookId?: string,
   *   vote: 'like' | 'dislike' | 'accept' | 'reject',
   *   author?: string,
   *   authors?: string[],
   *   tags?: string[],
   *   topic?: string,
   *   tone?: string,
   *   styleTag?: string,
   *   conversationId?: string,
   *   messageId?: string,
   *   pickKey?: string
   * }} payload
   */
  async function recordLibrarianFeedback(profileId, payload) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const {
      bookId,
      vote,
      author,
      authors,
      tags = [],
      topic,
      tone,
      styleTag,
      conversationId,
      messageId,
      pickKey,
    } = payload || {};

    const currentMem = getOrCreateLibrarianMemory(pid);
    const shouldLearn = currentMem.memoryEnabled !== false;
    const nowIso = new Date().toISOString();

    const addUnique = (/** @type {string[]} */ arr, /** @type {string[]} */ items, max = 50) => {
      const next = [...arr];
      for (const raw of items) {
        const clean = String(raw || '').trim();
        if (!clean) continue;
        if (!next.some((x) => x.toLowerCase() === clean.toLowerCase())) {
          next.unshift(clean);
        }
      }
      return next.slice(0, max);
    };
    const removeItems = (/** @type {string[]} */ arr, /** @type {string[]} */ items) => {
      const rem = new Set(items.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
      return arr.filter((x) => !rem.has(String(x).toLowerCase()));
    };

    let nextMem = currentMem;
    if (shouldLearn) {
      const targetBook = bookId ? state.books.find((b) => b.id === bookId) : null;
      const resolvedAuthors = [
        ...(author ? [author] : []),
        ...(Array.isArray(authors) ? authors : []),
        ...(targetBook?.authors || []),
      ].filter((a) => a && a.toLowerCase() !== 'unknown author');
      const resolvedTags = [
        ...tags,
        ...getBookTagSlugs(targetBook),
      ].filter(Boolean);

      let likedBookIds = [...currentMem.likedBookIds];
      let dislikedBookIds = [...currentMem.dislikedBookIds];
      let acceptedBookIds = [...currentMem.acceptedBookIds];
      let rejectedBookIds = [...currentMem.rejectedBookIds];
      let preferredAuthors = [...currentMem.preferredAuthors];
      let preferredGenres = [...currentMem.preferredGenres];
      let preferredTones = [...currentMem.preferredTones];
      let avoidedTopics = [...currentMem.avoidedTopics];
      let exploredTopics = [...currentMem.exploredTopics];
      let resonatingSuggestionStyles = [...currentMem.resonatingSuggestionStyles];

      if (topic) exploredTopics = addUnique(exploredTopics, [topic], 30);

      if (vote === 'like' || vote === 'accept') {
        if (bookId) {
          likedBookIds = addUnique(likedBookIds, [bookId], 120);
          dislikedBookIds = removeItems(dislikedBookIds, [bookId]);
          rejectedBookIds = removeItems(rejectedBookIds, [bookId]);
          if (vote === 'accept') {
            acceptedBookIds = addUnique(acceptedBookIds, [bookId], 120);
          }
        }
        preferredAuthors = addUnique(preferredAuthors, resolvedAuthors, 24);
        preferredGenres = addUnique(preferredGenres, resolvedTags, 30);
        avoidedTopics = removeItems(avoidedTopics, resolvedTags);
        if (tone) preferredTones = addUnique(preferredTones, [tone], 16);
        if (styleTag) resonatingSuggestionStyles = addUnique(resonatingSuggestionStyles, [styleTag], 12);
      } else if (vote === 'dislike' || vote === 'reject') {
        if (bookId) {
          if (vote === 'dislike') {
            dislikedBookIds = addUnique(dislikedBookIds, [bookId], 120);
          } else {
            rejectedBookIds = addUnique(rejectedBookIds, [bookId], 120);
          }
          likedBookIds = removeItems(likedBookIds, [bookId]);
        }
        // Only mark topic as avoided if it isn't already a preferred genre
        const prefLower = new Set(preferredGenres.map((g) => g.toLowerCase()));
        const candidateAvoid = resolvedTags.filter((t) => !prefLower.has(t.toLowerCase()));
        avoidedTopics = addUnique(avoidedTopics, candidateAvoid.slice(0, 2), 24);
      }

      nextMem = {
        ...currentMem,
        likedBookIds,
        dislikedBookIds,
        acceptedBookIds,
        rejectedBookIds,
        exploredTopics,
        preferredAuthors,
        preferredGenres,
        preferredTones,
        avoidedTopics,
        resonatingSuggestionStyles,
        updatedAt: nowIso,
      };
    }

    let nextConversationsMap = state.librarianConversationsByProfile || {};
    if (conversationId && messageId) {
      const list = Array.isArray(nextConversationsMap[pid]) ? nextConversationsMap[pid] : [];
      /** @type {'liked' | 'disliked'} */
      const feedbackVal = vote === 'like' || vote === 'accept' ? 'liked' : 'disliked';
      const updatedList = list.map((conv) => {
        if (conv.id !== conversationId) return conv;
        return {
          ...conv,
          updatedAt: nowIso,
          messages: conv.messages.map((msg) => {
            if (msg.id !== messageId) return msg;
            if (!pickKey) {
              return { ...msg, messageFeedback: feedbackVal };
            }
            const updatePickList = (/** @type {import('../types/models.js').LibrarianBookPick[] | undefined} */ arr) =>
              Array.isArray(arr)
                ? arr.map((p) => (p.key === pickKey ? { ...p, feedback: feedbackVal } : p))
                : arr;
            return {
              ...msg,
              bookCards: updatePickList(msg.bookCards),
              unexpectedPairing: msg.unexpectedPairing
                ? { ...msg.unexpectedPairing, books: updatePickList(msg.unexpectedPairing.books) || [] }
                : undefined,
              wishlistProposal: msg.wishlistProposal
                ? { ...msg.wishlistProposal, books: updatePickList(msg.wishlistProposal.books) || [] }
                : undefined,
            };
          }),
        };
      });
      nextConversationsMap = {
        ...nextConversationsMap,
        [pid]: updatedList,
      };
    }

    await commit({
      ...state,
      ...(shouldLearn
        ? {
            librarianMemoryByProfile: {
              ...(state.librarianMemoryByProfile || {}),
              [pid]: nextMem,
            },
          }
        : {}),
      librarianConversationsByProfile: nextConversationsMap,
    });
  }

  /**
   * Updates memory preferences or removes a specific learned trait for a reader profile.
   * @param {string | undefined} profileId
   * @param {{
   *   memoryEnabled?: boolean,
   *   removeAuthor?: string,
   *   removeGenre?: string,
   *   removeTopic?: string,
   *   removeTone?: string,
   *   removeAvoided?: string,
   *   removeStyle?: string
   * }} patch
   */
  async function updateLibrarianMemorySettings(profileId, patch = {}) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const current = getOrCreateLibrarianMemory(pid);
    const filterOut = (/** @type {string[]} */ arr, /** @type {string | undefined} */ target) =>
      target ? arr.filter((x) => x.toLowerCase() !== target.toLowerCase()) : arr;

    const next = {
      ...current,
      ...(patch.memoryEnabled !== undefined ? { memoryEnabled: Boolean(patch.memoryEnabled) } : {}),
      preferredAuthors: filterOut(current.preferredAuthors, patch.removeAuthor),
      preferredGenres: filterOut(current.preferredGenres, patch.removeGenre),
      exploredTopics: filterOut(current.exploredTopics, patch.removeTopic),
      preferredTones: filterOut(current.preferredTones, patch.removeTone),
      avoidedTopics: filterOut(current.avoidedTopics, patch.removeAvoided),
      resonatingSuggestionStyles: filterOut(current.resonatingSuggestionStyles, patch.removeStyle),
      updatedAt: new Date().toISOString(),
    };

    await commit({
      ...state,
      librarianMemoryByProfile: {
        ...(state.librarianMemoryByProfile || {}),
        [pid]: next,
      },
    });
  }

  /**
   * Resets Bunko's learned memory for a specific reader profile.
   * @param {string | undefined} profileId
   */
  async function resetLibrarianMemory(profileId) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    await commit({
      ...state,
      librarianMemoryByProfile: {
        ...(state.librarianMemoryByProfile || {}),
        [pid]: createEmptyLibrarianMemory(pid),
      },
    });
    notify('Reset Bunko’s learned reading memory for this reader.', 'info');
  }

  /**
   * Marks a rotation proposal card inside a conversation as applied so the UI persists its saved state.
   * @param {string | undefined} profileId
   * @param {string} conversationId
   * @param {string} messageId
   * @param {string} appliedRotationId
   */
  async function markLibrarianProposalApplied(profileId, conversationId, messageId, appliedRotationId) {
    const pid = profileId || state.activeProfileId || state.profiles[0]?.id || 'default';
    const prevMap = state.librarianConversationsByProfile || {};
    const list = Array.isArray(prevMap[pid]) ? prevMap[pid] : [];
    const nextList = list.map((conv) => {
      if (conv.id !== conversationId) return conv;
      return {
        ...conv,
        messages: conv.messages.map((msg) => {
          if (msg.id !== messageId || !msg.rotationProposal) return msg;
          return {
            ...msg,
            rotationProposal: {
              ...msg.rotationProposal,
              appliedRotationId,
            },
          };
        }),
      };
    });
    await commit({
      ...state,
      librarianConversationsByProfile: {
        ...prevMap,
        [pid]: nextList,
      },
    });
  }

  let isPruningCatalogDuplicates = false;

  /**
   * Removes untouched auto-saved Discovery (`interested`) rows and read-only catalog preview
   * rows from `state.books` when they duplicate an entry already in `catalog_books`,
   * preserving any book with user interactions (favorites, ratings, notes, audio,
   * discards, reading history, or rotation references).
   */
  async function pruneCatalogDuplicateSuggestions() {
    if (isPruningCatalogDuplicates) return 0;
    if (!Array.isArray(catalogCacheRecords) || catalogCacheRecords.length === 0) return 0;
    if (!Array.isArray(state.books) || state.books.length === 0) return 0;

    isPruningCatalogDuplicates = true;
    try {
      const catalogMatcher = createCatalogMatcher(catalogCacheRecords);

      /** @type {Set<string>} */
      const referencedIds = new Set();
      for (const p of state.profiles || []) {
        for (const id of p?.readHistoryBookIds || []) {
          if (id) referencedIds.add(id);
        }
      }
      for (const rot of state.rotations || []) {
        for (const id of rot?.bookIds || []) if (id) referencedIds.add(id);
        for (const id of rot?.completedBookIds || []) if (id) referencedIds.add(id);
        for (const id of rot?.pickedBookIds || []) if (id) referencedIds.add(id);
        for (const id of rot?.placedBookIds || []) if (id) referencedIds.add(id);
      }

      /** @type {string[]} */
      const removedIds = [];
      const keptBooks = state.books.filter((b) => {
        if (!b || normalizeCollectionStatus(b.collectionStatus) !== 'interested') return true;
        if (!catalogMatcher.hasMatch(b)) return true;

        const isAutoOrCatalogDup = Boolean(
          b.discoveredAt ||
            b.discoveryQuery ||
            b.discoveryShelfKey ||
            (Array.isArray(b.sources) && b.sources.some((s) => s?.provider === 'canonical-catalog'))
        );
        if (!isAutoOrCatalogDup) return true;

        const hasUserState = Boolean(
          (Array.isArray(b.lovedByProfileIds) && b.lovedByProfileIds.length > 0) ||
            (b.userRatings && Object.keys(b.userRatings).length > 0) ||
            (Array.isArray(b.bookNotes) && b.bookNotes.length > 0) ||
            (Array.isArray(b.recordings) && b.recordings.length > 0) ||
            b.excludeFromRotations ||
            b.discardedAt ||
            (Array.isArray(b.discardedByProfileIds) && b.discardedByProfileIds.length > 0) ||
            referencedIds.has(b.id)
        );
        if (hasUserState) return true;

        removedIds.push(b.id);
        return false;
      });

      if (removedIds.length === 0) return 0;

      for (const id of removedIds) {
        await storage.deleteBookPayload?.(id).catch(() => {});
      }
      await commit({
        ...state,
        books: keptBooks,
      });
      return removedIds.length;
    } finally {
      isPruningCatalogDuplicates = false;
    }
  }

  /**
   * Loads and caches the primary canonical catalog (`public/data/catalog.json`) into the
   * structured `catalog_books` table with read-time local override merging.
   *
   * @param {{ forceRefresh?: boolean, fetcher?: typeof fetch, url?: string, catalogData?: string | Record<string, any> }} [options]
   */
  async function warmCanonicalCatalog(options = {}) {
    const res = await loadCanonicalCatalog({
      repositories: storage.repositories,
      forceRefresh: Boolean(options.forceRefresh),
      fetcher: options.fetcher,
      url: options.url,
      catalogData: options.catalogData,
      includeLocalOverrides: true,
      existingRawRecords: options.forceRefresh ? undefined : catalogRawRecords,
    });
    if (
      res.unchanged &&
      catalogCacheRecords.length > 0 &&
      catalogCacheRecords.length === res.records.length
    ) {
      void pruneCatalogDuplicateSuggestions();
      return res;
    }
    catalogRawRecords =
      Array.isArray(res.rawRecords) && res.rawRecords.length > 0
        ? res.rawRecords
        : await storage.repositories.catalogBooks.getAll();
    catalogCacheRecords = res.records;
    emitCatalog();
    void pruneCatalogDuplicateSuggestions();
    return res;
  }

  /**
   * Loads and caches editorial configuration (`public/data/client_config.json`) in memory
   * (backed by the Service Worker runtime cache for offline access).
   *
   * @param {{ forceRefresh?: boolean, fetcher?: typeof fetch, url?: string, configData?: unknown }} [options]
   */
  async function warmClientConfig(options = {}) {
    const res = await loadClientConfig({
      forceRefresh: Boolean(options.forceRefresh),
      fetcher: options.fetcher ?? deps.fetcher,
      url: options.url,
      configData: options.configData,
    });
    clientConfigCache = res.config;
    emitClientConfig();
    return res;
  }

  /**
   * Returns locally cached canonical catalog records with active field overrides merged at read-time.
   */
  async function getCanonicalCatalogBooks() {
    if (catalogRawRecords.length > 0) {
      const allOverrides = await storage.repositories.overrides.list();
      return mergeCatalogWithOverrides(catalogRawRecords, allOverrides);
    }
    return refreshCatalogCache();
  }

  /**
   * Queries the locally cached canonical catalog by ISBN-13/10, title, author, or tag.
   * Returns matching `BookCandidate[]` ready for Scan, Search, or Discovery without hitting external APIs.
   *
   * @param {string} query
   * @param {{ limit?: number, language?: string }} [opts]
   */
  async function lookupCanonicalCatalog(query, opts = {}) {
    const records = await getCanonicalCatalogBooks();
    const matched = searchCatalogRecords(records, query, opts);
    return matched.map((r) => catalogBookRecordToCandidate(r));
  }

  const CATALOG_OVERRIDE_FIELDS = [
    'title',
    'subtitle',
    'authors',
    'contributors',
    'published_year',
    'page_count',
    'format',
    'edition',
    'dimensions',
    'language',
    'description',
    'publisher',
    'age_min',
    'age_max',
    'reading_stage',
    'series_name',
    'series_number',
    'tags',
    'subjects',
    'cover_url',
    'isbn_13',
    'isbn_10',
  ];

  /**
   * Records field-level user edits directly against an unowned canonical catalog record
   * (`catalog_books`), persists them to `overrides` + `sync_queue`, and refreshes `catalogCacheRecords`
   * immediately without forcing the book into the user's personal library.
   *
   * @param {string | import('../types/models.js').CatalogBookRecord | import('../types/models.js').Book} catalogTarget
   * @param {Record<string, any>} patch
   */
  async function recordCatalogOverride(catalogTarget, patch) {
    if (!patch || typeof patch !== 'object') return null;
    const allRecords =
      catalogCacheRecords.length > 0
        ? catalogCacheRecords
        : await storage.repositories.catalogBooks.getAll();

    const targetId =
      typeof catalogTarget === 'string'
        ? catalogTarget
        : String(catalogTarget?.id || catalogTarget?.book_key || '').trim();
    const targetKey =
      typeof catalogTarget === 'string'
        ? targetId.replace(/^cat_/, '')
        : resolveCanonicalBookKey(catalogTarget) || targetId.replace(/^cat_/, '');

    let baseRecord =
      allRecords.find(
        (r) =>
          r.id === targetId ||
          (targetKey && (r.book_key === targetKey || r.canonical_id === targetKey))
      ) || null;

    if (!baseRecord && catalogTarget && typeof catalogTarget === 'object' && 'book_key' in catalogTarget) {
      baseRecord = /** @type {import('../types/models.js').CatalogBookRecord} */ ({ ...catalogTarget });
    }
    if (!baseRecord) {
      throw new Error('Canonical catalog book not found.');
    }

    /** @type {Record<string, any>} */
    const nextRecord = { ...baseRecord };

    if (patch.title !== undefined) {
      const nextTitle = String(patch.title || '').trim();
      if (!nextTitle) throw new Error('Book title is required.');
      nextRecord.title = nextTitle;
    }
    if (patch.subtitle !== undefined) {
      nextRecord.subtitle = String(patch.subtitle || '').trim().slice(0, 180) || undefined;
    }
    if (patch.authors !== undefined) {
      const nextAuthors = Array.isArray(patch.authors)
        ? patch.authors.map((a) => String(a || '').trim()).filter(Boolean)
        : [];
      nextRecord.authors = nextAuthors.length > 0 ? nextAuthors : ['Unknown Author'];
    }
    if (patch.contributors !== undefined) {
      nextRecord.contributors = Array.isArray(patch.contributors)
        ? patch.contributors
            .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
            .map((c) => ({
              name: String(c.name).trim(),
              ...(typeof c.role === 'string' && c.role.trim() ? { role: String(c.role).trim() } : {}),
            }))
        : undefined;
    }
    if (patch.isbn !== undefined) {
      const isbnCheck = normalizeIsbn(String(patch.isbn || ''));
      if (!isbnCheck.valid) {
        throw new Error(isbnCheck.error || 'Invalid ISBN.');
      }
      nextRecord.isbn_13 = isbnCheck.isbn13 || undefined;
      nextRecord.isbn_10 = isbnCheck.isbn10 || undefined;
    }
    if (patch.publishedYear !== undefined || patch.published_year !== undefined) {
      const rawYear = patch.publishedYear !== undefined ? patch.publishedYear : patch.published_year;
      nextRecord.published_year =
        rawYear && Number(rawYear) >= 1800 && Number(rawYear) <= 2100
          ? Math.trunc(Number(rawYear))
          : undefined;
    }
    if (patch.pageCount !== undefined || patch.page_count !== undefined) {
      const rawPages = patch.pageCount !== undefined ? patch.pageCount : patch.page_count;
      nextRecord.page_count =
        rawPages && Number(rawPages) > 0 ? Math.trunc(Number(rawPages)) : undefined;
    }
    if (patch.format !== undefined) {
      nextRecord.format = patch.format || undefined;
    }
    if (patch.edition !== undefined) {
      nextRecord.edition = String(patch.edition || '').trim().slice(0, 120) || undefined;
    }
    if (patch.dimensions !== undefined) {
      if (patch.dimensions === null) {
        nextRecord.dimensions = undefined;
      } else if (typeof patch.dimensions === 'string') {
        nextRecord.dimensions = patch.dimensions.trim().slice(0, 120) || undefined;
      } else if (typeof patch.dimensions === 'object') {
        const dimObj = /** @type {Record<string, unknown>} */ (patch.dimensions);
        if (typeof dimObj.text === 'string' && dimObj.text.trim()) {
          nextRecord.dimensions = dimObj.text.trim().slice(0, 120);
        } else {
          const parts = [dimObj.height, dimObj.width, dimObj.thickness]
            .filter((p) => p !== undefined && p !== null && String(p).trim() !== '')
            .map((p) => String(p).trim());
          nextRecord.dimensions = parts.length > 0 ? parts.join(' × ').slice(0, 120) : undefined;
        }
      }
    }
    if (patch.language !== undefined) {
      nextRecord.language = normalizeBookLanguage(patch.language) || undefined;
    }
    if (patch.publisher !== undefined) {
      nextRecord.publisher = String(patch.publisher || '').trim().slice(0, 120) || undefined;
    }
    if (patch.synopsis !== undefined || patch.description !== undefined) {
      const rawDesc = patch.synopsis !== undefined ? patch.synopsis : patch.description;
      nextRecord.description = cleanBookDescription(rawDesc || '') || undefined;
    }
    if (patch.coverUrl !== undefined || patch.cover_url !== undefined) {
      const rawCover = String(
        patch.coverUrl !== undefined ? patch.coverUrl || '' : patch.cover_url || ''
      ).trim();
      if (!rawCover) {
        nextRecord.cover_url = undefined;
      } else {
        const sanitized = sanitizeCoverUrl(rawCover);
        if (!sanitized) {
          throw new Error('Enter a valid HTTPS image URL or choose a photo.');
        }
        nextRecord.cover_url = sanitized;
      }
    }
    if (patch.readingStage !== undefined || patch.reading_stage !== undefined) {
      nextRecord.reading_stage =
        patch.readingStage !== undefined ? patch.readingStage : patch.reading_stage;
    }
    if (
      patch.targetAgeRange === null ||
      patch.ageMin === null ||
      patch.ageMax === null ||
      patch.age_min === null ||
      patch.age_max === null
    ) {
      nextRecord.age_min = undefined;
      nextRecord.age_max = undefined;
    } else if (
      patch.targetAgeRange !== undefined ||
      patch.ageMin !== undefined ||
      patch.ageMax !== undefined ||
      patch.age_min !== undefined ||
      patch.age_max !== undefined
    ) {
      const minVal =
        patch.targetAgeRange?.min ?? patch.ageMin ?? patch.age_min ?? baseRecord.age_min;
      const maxVal =
        patch.targetAgeRange?.max ?? patch.ageMax ?? patch.age_max ?? baseRecord.age_max;
      nextRecord.age_min =
        typeof minVal === 'number' && Number.isFinite(minVal)
          ? Math.max(0, Math.min(120, Math.trunc(minVal)))
          : undefined;
      nextRecord.age_max =
        typeof maxVal === 'number' && Number.isFinite(maxVal)
          ? Math.max(nextRecord.age_min ?? 0, Math.min(120, Math.trunc(maxVal)))
          : undefined;
    }
    if (patch.series !== undefined || patch.seriesName !== undefined || patch.series_name !== undefined) {
      const rawSeries =
        patch.series !== undefined
          ? patch.series
          : patch.seriesName !== undefined
            ? patch.seriesName
            : patch.series_name;
      const normalizedSeries = normalizeBookSeries(rawSeries, 'manual');
      nextRecord.series_name = normalizedSeries?.name || undefined;
      nextRecord.series_number = normalizedSeries?.number;
    }
    if (patch.subjects !== undefined || patch.categories !== undefined) {
      const rawSubs = patch.subjects !== undefined ? patch.subjects : patch.categories;
      nextRecord.subjects = normalizeBookSubjectList(rawSubs, 16);
    }
    if (patch.tags !== undefined && Array.isArray(patch.tags)) {
      nextRecord.tags = Array.from(
        new Set(
          patch.tags
            .map((t) =>
              typeof t === 'string'
                ? normalizeTagSlugValue(t)
                : t && typeof t === 'object' && typeof t.slug === 'string'
                  ? normalizeTagSlugValue(t.slug)
                  : ''
            )
            .filter(Boolean)
        )
      ).slice(0, 24);
    }

    const diffs = diffBookFieldOverrides(baseRecord, nextRecord, {
      profileId: state.activeProfileId,
      fields: CATALOG_OVERRIDE_FIELDS,
    });
    if (diffs.length > 0) {
      const prevCache = catalogCacheRecords;
      if (!applyOverridesToCatalogCacheInPlace(diffs)) {
        const targetKeyNorm = resolveCanonicalBookKey(baseRecord);
        const targetIdNorm = typeof baseRecord.id === 'string' ? baseRecord.id : '';
        const nextList = catalogCacheRecords.map((rec) => {
          const k1 = resolveCanonicalBookKey(rec);
          const k2 = typeof rec.id === 'string' ? rec.id : '';
          if ((targetKeyNorm && k1 === targetKeyNorm) || (targetIdNorm && k2 === targetIdNorm)) {
            return /** @type {import('../types/models.js').CatalogBookRecord} */ (nextRecord);
          }
          return rec;
        });
        catalogCacheRecords = nextList;
        emitCatalog();
      }
      try {
        await syncService.enqueueBookOverrides(diffs);
      } catch (err) {
        console.warn('Failed to persist catalog override:', err);
        catalogCacheRecords = prevCache;
        emitCatalog();
        notify('Could not save catalog edit. Changes were reverted.', 'error');
        return /** @type {import('../types/models.js').CatalogBookRecord} */ (baseRecord);
      }
      notify(`Saved catalog edit for "${nextRecord.title}".`, 'success');
    }
    return /** @type {import('../types/models.js').CatalogBookRecord} */ (nextRecord);
  }

  /**
   * Records an implicit `book_open` interaction event when inspecting a catalog or library book.
   * Batched passively without triggering immediate push requests.
   *
   * @param {string} bookId
   * @param {string} [profileId]
   */
  async function recordBookOpen(bookId, profileId) {
    let book = state.books.find((b) => b.id === bookId);
    if (!book && bookId) {
      const catRec = catalogCacheRecords.find(
        (r) => r.id === bookId || r.book_key === bookId || `cat_${r.book_key}` === bookId
      );
      if (catRec) {
        book = catalogBookRecordToBook(catRec);
      }
    }
    if (!book) return null;
    return syncService.recordInteractionEvent({
      event_type: 'book_open',
      signal_kind: 'implicit',
      book,
      profileId: profileId || state.activeProfileId,
      triggerAutoPush: false,
    });
  }

  return {
    init,
    getState: () => state,
    isInitialized: () => initialized,
    getToast: () => toast,
    getStorageBackend: () => storage.getBackendName(),
    getRepositories: () => storage.repositories,
    getSyncService: () => syncService,
    flushSyncQueue: (/** @type {{ force?: boolean, nowMs?: number }} [opts] */ opts) =>
      syncService.flushQueue(opts),
    recordBookOpen,
    getTaggingService: () => tagging,
    getLibraryUsageContext: (/** @type {Date | string | number | undefined} */ refDate) =>
      buildAiLibraryUsageContext({
        books: state.books,
        profiles: state.profiles,
        rotations: state.rotations,
        activeProfileId: state.activeProfileId,
        staleBookDays: state.settings.staleBookDays ?? 10,
        referenceDate: refDate,
      }),
    subscribe: (/** @type {() => void} */ cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    subscribeCatalog: (/** @type {() => void} */ cb) => {
      catalogListeners.add(cb);
      return () => catalogListeners.delete(cb);
    },
    getCanonicalCatalogCache: () => catalogCacheRecords,
    subscribeClientConfig: (/** @type {() => void} */ cb) => {
      clientConfigListeners.add(cb);
      return () => clientConfigListeners.delete(cb);
    },
    getClientConfig: () => clientConfigCache,
    notify,
    dismissToast,
    setActiveProfile,
    addProfile,
    updateProfile,
    deleteProfile,
    addManualBook,
    addBookFromCandidate,
    updateBook,
    toggleBookLoved,
    setBookDominantColor,
    reextractAllCoverTints,
    setUserRating,
    addBookNote,
    updateBookNote,
    deleteBookNote,
    addBookRecording,
    updateBookRecording,
    deleteBookRecording,
    toggleBookRotationEligibility,
    addBookTag,
    removeBookTag,
    enrichSingleBook,
    enrichAllCatalogBooks,
    getBookPayloadArchive,
    recomputeBookRulesFromPayload,
    recomputeLibraryRulesFromPayloads,
    enrichBookFromWikimedia,
    queryBooksByIndex,
    syncExistingCatalogMetadata,
    deleteBook,
    setRotationBookStatus,
    toggleRotationBookPicked,
    toggleRotationBookRead,
    toggleRotationBookPlaced,
    setRotationBooksPlaced,
    toggleProfileBookRead,
    setProfileBookReadingStatus,
    generateRotation,
    createStarterRotation,
    replaceRotationBookRandom,
    replaceRotationBookManual,
    addBooksToRotationManual,
    addBooksToRotationRandom,
    refreshRotationFromRules,
    removeBookFromRotation,
    toggleBookInRotation,
    backfillMissingCoverTints,
    deleteRotation,
    setActiveRotation,
    toggleRotationActive,
    updateRotationDetails,
    addRotationPreset,
    updateRotationPreset,
    togglePresetActive,
    resetBuiltInPreset,
    deleteRotationPreset,
    generateRotationFromPreset,
    syncNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotificationAlert,
    clearNotificationHistory,
    updateSettings,
    setHouseholdName,
    updateOnboarding,
    completeOnboarding,
    previewOnboarding,
    exitPreviewOnboarding,
    restartOnboarding,
    resetOnboardingCompletionFlag,
    switchToNewUserCleanSlate,
    restoreExistingUserSnapshot,
    clearAllTestData,
    toggleMetadataProvider,
    resetProviderSettingsToSafeDefaults,
    queryCategorizedTagsForBook,
    applyLlmTagsToBook,
    curateRotationWithLlm,
    saveCuratedRotation,
    generateLibraryRecommendationsWithLlm,
    addRecommendedBookToWishlist,
    saveQueriedBookSuggestions,
    discardSuggestedBook,
    restoreDiscardedBook,
    runHomeDiscoveryShelfQuery,
    markProfileDiscoveryQueried,
    applyTasteCalibrationVotes,
    undoTasteCalibrationVote,
    getOrCreateLibrarianMemory,
    saveLibrarianConversation,
    deleteLibrarianConversation,
    clearLibrarianConversations,
    recordLibrarianFeedback,
    updateLibrarianMemorySettings,
    resetLibrarianMemory,
    markLibrarianProposalApplied,
    warmCanonicalCatalog,
    warmClientConfig,
    getCanonicalCatalogBooks,
    lookupCanonicalCatalog,
    recordCatalogOverride,
    importBackupJson,
  };
}
