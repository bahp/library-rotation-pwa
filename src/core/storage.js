/**
 * @fileoverview Resilient client-side storage engine using IndexedDB as primary store
 * with automatic localStorage and in-memory fallbacks for restricted browser contexts.
 */

import {
  CURRENT_SCHEMA_VERSION,
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  getEffectiveProfileAge,
  normalizeBirthDate,
  normalizeBookLanguage,
  normalizeBookSeries,
  normalizeBookSubjectList,
  normalizeBookTags,
  normalizeBookTagSource,
  normalizeOpenLibraryWorkKey,
  normalizeWikidataQid,
  syncTargetAgeRange,
} from '../types/models.js';
import { normalizeRotationPresetInput } from '../features/rotations/rotation-presets.js';
import {
  COVER_BADGE_PALETTE_VERSION,
  DEFAULT_DARK_THEME_PRESET,
  DEFAULT_LIGHT_THEME_PRESET,
  DEFAULT_LLM_PROMPTS,
  DEFAULT_PRESET_ILLUSTRATION_PROMPT,
  NUMERIC_BOUNDS,
  detectDeviceLanguage,
  normalizeBookCardCustomWidth,
  normalizeBookCardFields,
  normalizeBookCardAgeFormat,
  normalizeBookCardTextAlign,
  normalizeBookCardSuggestionHint,
  normalizeBookCardFrame,
  normalizeCoverCorners,
  normalizeCoverBadgeConfig,
  normalizeCoverBadgePlacement,
  normalizeCoverBadgeFlushShape,
  normalizeCoverBadgeStyle,
  normalizeCoverBadgeTopScrim,
  normalizeBookCardInfoPlacement,
  normalizeBookCardSectionOverrides,
  normalizeBookCardShadow,
  normalizeBookCardSize,
  normalizeBottomNavStyle,
  normalizeDiscoverySettings,
  normalizeHomeActiveRotationStyle,
  normalizeHomeActiveRotationProgressStyle,
  getDefaultBookSearchLanguages,
  normalizeBookSearchLanguages,
  normalizeLanguage,
  normalizeLlmPrompts,
  normalizeMatchingWeights,
  normalizeSidebarDividerStyle,
  normalizeTaggingRulesConfig,
  normalizeThemePresetId,
  normalizeTopNavStyle,
} from '../config/index.js';
import { getVectorCacheStorageStats } from '../features/tagging/vector-store.js';
import {
  APP_STATE_RECORD_KEY,
  DB_NAME,
  DB_STORES,
  DB_VERSION,
  resetDatabaseCache,
  withDatabase,
} from './db/schema.js';
import { createDatabaseRepositories } from './db/repositories.js';

const STORE_NAME = DB_STORES.APP_STATE;
const BOOKS_STORE_NAME = DB_STORES.BOOKS;
const BOOK_PAYLOADS_STORE_NAME = DB_STORES.BOOK_PAYLOADS;
const AUDIO_STORE_NAME = DB_STORES.AUDIO_BLOBS;
const RECORD_KEY = APP_STATE_RECORD_KEY;
const LOCAL_STORAGE_KEY = 'library_rotation_state_v1';
const LOCAL_STORAGE_PAYLOADS_KEY = 'library_rotation_payloads_v1';
export const QA_SNAPSHOT_STORAGE_KEY = 'lr_qa_existing_user_snapshot_v1';

export { DB_NAME, DB_VERSION, DB_STORES };

/** @type {ReturnType<typeof createDatabaseRepositories> | null} */
let sharedRepositoriesInstance = null;

/**
 * Returns the shared singleton v5 structured database repositories (`catalogBooks`, `overrides`, `events`, `syncQueue`, `syncMeta`).
 */
export function getSharedRepositories() {
  if (!sharedRepositoriesInstance) {
    sharedRepositoriesInstance = createDatabaseRepositories();
  }
  return sharedRepositoriesInstance;
}

/** @type {Map<string, any>} */
const memoryAudioBlobs = new Map();
/** @type {Map<string, import('../types/models.js').BookPayloadArchive>} */
const memoryBookPayloads = new Map();

const AUXILIARY_STORAGE_KEYS = [
  'lr_theme_pref',
  'lr_theme_preset',
  'lr_card_shadow',
  'lr_sidebar_collapsed',
  'lr_dismissed_swap_reminders_v1',
  'lr_dismissed_preset_alerts_v1',
  'lr_dismissed_stale_spotlights_v1',
  'lr_device_books_proxy_v1',
  'lr_device_google_books_api_key_v1',
  'lr_welcome_books_modal_dismissed_v1',
];

/** @type {string | null} */
let memoryQaSnapshotJson = null;

/**
 * Validates whether an arbitrary parsed object satisfies the structural AppState contract.
 * Zero-profile states are accepted only when onboarding is explicitly pending, in progress, or skipped.
 * @param {unknown} candidate
 * @returns {candidate is import('../types/models.js').AppState}
 */
export function isValidAppState(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = /** @type {Record<string, unknown>} */ (candidate);
  const settingsObj =
    obj.settings && typeof obj.settings === 'object'
      ? /** @type {Record<string, unknown>} */ (obj.settings)
      : null;
  const onboardingObj =
    settingsObj?.onboarding && typeof settingsObj.onboarding === 'object'
      ? /** @type {Record<string, unknown>} */ (settingsObj.onboarding)
      : null;
  const onboardingStatus = onboardingObj?.status;
  const allowZeroProfiles =
    onboardingStatus === 'pending' ||
    onboardingStatus === 'in_progress' ||
    onboardingStatus === 'skipped';

  return (
    typeof obj.schemaVersion === 'number' &&
    typeof obj.activeProfileId === 'string' &&
    Array.isArray(obj.profiles) &&
    (obj.profiles.length > 0 || allowZeroProfiles) &&
    Array.isArray(obj.books) &&
    Array.isArray(obj.rotations) &&
    Boolean(settingsObj)
  );
}

export const DEFAULT_METADATA_PROVIDERS = ['google-books', 'open-library'];

/**
 * Normalizes onboarding progress metadata cleanly, defaulting missing/invalid states to `'pending'`.
 * @param {unknown} rawOnboarding
 * @returns {import('../types/models.js').OnboardingProgressState}
 */
export function normalizeOnboardingState(rawOnboarding) {
  const validStatuses = new Set(['pending', 'in_progress', 'completed', 'skipped']);
  if (!rawOnboarding || typeof rawOnboarding !== 'object') {
    return {
      status: 'pending',
      currentStep: 0,
      completedSteps: [],
      skippedSteps: [],
    };
  }

  const raw = /** @type {Record<string, unknown>} */ (rawOnboarding);
  const status = validStatuses.has(String(raw.status))
    ? /** @type {import('../types/models.js').OnboardingStatus} */ (String(raw.status))
    : 'pending';

  const parsedStep = Number(raw.currentStep);
  const currentStep = Number.isFinite(parsedStep)
    ? Math.max(0, Math.min(7, Math.trunc(parsedStep)))
    : status === 'completed'
      ? 7
      : 0;

  const sanitizeStepList = (/** @type {unknown} */ input) =>
    Array.isArray(input)
      ? Array.from(
          new Set(
            input
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && n >= 0 && n <= 7)
          )
        )
      : [];

  return {
    status,
    currentStep,
    completedSteps: sanitizeStepList(raw.completedSteps),
    skippedSteps: sanitizeStepList(raw.skippedSteps),
    ...(raw.previewMode ? { previewMode: true } : {}),
    ...(typeof raw.startedAt === 'string' && raw.startedAt ? { startedAt: raw.startedAt } : {}),
    ...(typeof raw.completedAt === 'string' && raw.completedAt
      ? { completedAt: raw.completedAt }
      : {}),
  };
}

/**
 * Formats a byte count into a concise human-readable memory string (`840 B`, `42.6 KB`, `1.4 MB`).
 * @param {number} bytes
 * @returns {string}
 */
export function formatStorageBytes(bytes) {
  const safe = Math.max(0, Math.trunc(Number(bytes) || 0));
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) {
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Deterministically computes the UTF-8 memory/storage footprint of the current app state
 * (including inline `data:image/` cover & note photos and device preference keys).
 * @param {import('../types/models.js').AppState} state
 * @returns {{
 *   stateBytes: number,
 *   auxBytes: number,
 *   totalBytes: number,
 *   coverDataUrlBytes: number,
 *   notePhotoDataUrlBytes: number,
 *   formatted: string
 * }}
 */
export function estimateAppStorageUsage(state) {
  let stateBytes = 0;
  try {
    const serialized = JSON.stringify(state || {});
    stateBytes =
      typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(serialized).length
        : serialized.length;
  } catch (_) {
    stateBytes = 0;
  }

  let coverDataUrlBytes = 0;
  let notePhotoDataUrlBytes = 0;
  if (state && Array.isArray(state.books)) {
    for (const book of state.books) {
      if (typeof book.coverUrl === 'string' && book.coverUrl.startsWith('data:image/')) {
        coverDataUrlBytes += book.coverUrl.length;
      }
      if (Array.isArray(book.bookNotes)) {
        for (const note of book.bookNotes) {
          if (typeof note?.imageDataUrl === 'string' && note.imageDataUrl.startsWith('data:image/')) {
            notePhotoDataUrlBytes += note.imageDataUrl.length;
          }
        }
      }
    }
  }

  let auxBytes = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of AUXILIARY_STORAGE_KEYS) {
        const val = localStorage.getItem(key);
        if (typeof val === 'string') {
          auxBytes += key.length + val.length;
        }
      }
    }
  } catch (_) {
    auxBytes = 0;
  }

  const totalBytes = stateBytes + auxBytes;
  return {
    stateBytes,
    auxBytes,
    totalBytes,
    coverDataUrlBytes,
    notePhotoDataUrlBytes,
    formatted: formatStorageBytes(totalBytes),
  };
}

/**
 * Inspects IndexedDB audio blobs, inline cover & note photos, semantic embeddings,
 * catalog metadata, local preferences, and browser cache storage to produce a detailed
 * category breakdown. Safe in non-browser/Node test environments.
 * @param {import('../types/models.js').AppState} state
 * @returns {Promise<{
 *   coverPhotoBytes: number,
 *   coverPhotoCount: number,
 *   notePhotoBytes: number,
 *   notePhotoCount: number,
 *   photoBytes: number,
 *   photoCount: number,
 *   audioBytes: number,
 *   audioClipCount: number,
 *   audioSizesById: Record<string, number>,
 *   embeddingBytes: number,
 *   embeddingCount: number,
 *   embeddingByEngine: Array<{ engine: string, count: number, dimensions: number, bytes: number }>,
 *   customPresetArtBytes: number,
 *   catalogMetadataBytes: number,
 *   bookPayloadsBytes: number,
 *   bookPayloadsCount: number,
 *   catalogBooksCount: number,
 *   catalogBooksBytes: number,
 *   stagedBooksCount: number,
 *   stagedBooksBytes: number,
 *   overridesCount: number,
 *   eventsCount: number,
 *   syncQueueCount: number,
 *   auxLocalStorageBytes: number,
 *   totalAppBytes: number,
 *   cacheNames: string[],
 *   browserUsageBytes: number | null,
 *   browserQuotaBytes: number | null
 * }>}
 */
export async function getDetailedStorageBreakdown(state) {
  const base = estimateAppStorageUsage(state);

  let coverPhotoCount = 0;
  let notePhotoCount = 0;
  if (state && Array.isArray(state.books)) {
    for (const book of state.books) {
      if (typeof book.coverUrl === 'string' && book.coverUrl.startsWith('data:image/')) {
        coverPhotoCount += 1;
      }
      if (Array.isArray(book.bookNotes)) {
        for (const note of book.bookNotes) {
          if (typeof note?.imageDataUrl === 'string' && note.imageDataUrl.startsWith('data:image/')) {
            notePhotoCount += 1;
          }
        }
      }
    }
  }

  let customPresetArtBytes = 0;
  if (state && Array.isArray(state.customPresets)) {
    for (const p of state.customPresets) {
      if (typeof p?.illustrationUrl === 'string' && p.illustrationUrl.startsWith('data:image/')) {
        customPresetArtBytes += p.illustrationUrl.length;
      }
    }
  }
  if (state && state.presetOverrides && typeof state.presetOverrides === 'object') {
    for (const p of Object.values(state.presetOverrides)) {
      if (typeof p?.illustrationUrl === 'string' && p.illustrationUrl.startsWith('data:image/')) {
        customPresetArtBytes += p.illustrationUrl.length;
      }
    }
  }

  let audioBytes = 0;
  let audioClipCount = 0;
  /** @type {Record<string, number>} */
  const audioSizesById = {};
  let bookPayloadsBytes = 0;
  let bookPayloadsCount = 0;
  try {
    const { idbStats, payloadStats } = await withDatabase(async (db) => {
      const aStats = await new Promise((resolve) => {
        try {
          const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
          const audioStore = tx.objectStore(AUDIO_STORE_NAME);
          const audioReq = audioStore.openCursor();
          let bytes = 0;
          let count = 0;
          /** @type {Record<string, number>} */
          const sizes = {};
          audioReq.onsuccess = () => {
            const cursor = audioReq.result;
            if (cursor) {
              count += 1;
              const val = cursor.value;
              const sz = val && typeof val.size === 'number' ? val.size : 0;
              bytes += sz;
              if (typeof cursor.primaryKey === 'string') {
                sizes[cursor.primaryKey] = sz;
              }
              cursor.continue();
            } else {
              resolve({ bytes, count, sizes });
            }
          };
          audioReq.onerror = () => resolve({ bytes: 0, count: 0, sizes: {} });
        } catch (_) {
          resolve({ bytes: 0, count: 0, sizes: {} });
        }
      });
      const pStats = await new Promise((resolve) => {
        try {
          const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readonly');
          const store = tx.objectStore(BOOK_PAYLOADS_STORE_NAME);
          const req = store.openCursor();
          let pBytes = 0;
          let pCount = 0;
          req.onsuccess = () => {
            const cursor = req.result;
            if (cursor) {
              pCount += 1;
              const json = JSON.stringify(cursor.value || {});
              pBytes +=
                typeof TextEncoder !== 'undefined'
                  ? new TextEncoder().encode(json).length
                  : json.length;
              cursor.continue();
            } else {
              resolve({ pBytes, pCount });
            }
          };
          req.onerror = () => resolve({ pBytes: 0, pCount: 0 });
        } catch (_) {
          resolve({ pBytes: 0, pCount: 0 });
        }
      });
      return { idbStats: aStats, payloadStats: pStats };
    });
    audioBytes = idbStats.bytes;
    audioClipCount = idbStats.count;
    Object.assign(audioSizesById, idbStats.sizes);
    bookPayloadsBytes = payloadStats.pBytes;
    bookPayloadsCount = payloadStats.pCount;
  } catch (_) {
    // Fallback to memoryAudioBlobs
    for (const [recId, blob] of memoryAudioBlobs.entries()) {
      audioClipCount += 1;
      const sz = blob && typeof blob.size === 'number' ? blob.size : 0;
      audioBytes += sz;
      audioSizesById[recId] = sz;
    }
  }

  if (bookPayloadsCount === 0 && memoryBookPayloads.size > 0) {
    for (const entry of memoryBookPayloads.values()) {
      bookPayloadsCount += 1;
      const json = JSON.stringify(entry || {});
      bookPayloadsBytes +=
        typeof TextEncoder !== 'undefined'
          ? new TextEncoder().encode(json).length
          : json.length;
    }
  }

  if (audioClipCount === 0 && memoryAudioBlobs.size > 0) {
    for (const [recId, blob] of memoryAudioBlobs.entries()) {
      audioClipCount += 1;
      const sz = blob && typeof blob.size === 'number' ? blob.size : 0;
      audioBytes += sz;
      audioSizesById[recId] = sz;
    }
  }

  let embeddingBytes = 0;
  let embeddingCount = 0;
  /** @type {Array<{ engine: string, count: number, dimensions: number, bytes: number }>} */
  let embeddingByEngine = [];
  try {
    const vecStats = await getVectorCacheStorageStats();
    embeddingBytes = vecStats.vectorBytes;
    embeddingCount = vecStats.vectorCount;
    embeddingByEngine = vecStats.byEngine;
  } catch (_) {}

  let repoStats = {
    catalogBooksCount: 0,
    catalogBooksBytes: 0,
    stagedBooksCount: 0,
    stagedBooksBytes: 0,
    overridesCount: 0,
    eventsCount: 0,
    syncQueueCount: 0,
  };
  try {
    repoStats = await getSharedRepositories().getStats();
  } catch (_) {}

  const coverPhotoBytes = base.coverDataUrlBytes;
  const notePhotoBytes = base.notePhotoDataUrlBytes;
  const photoBytes = coverPhotoBytes + notePhotoBytes;
  const photoCount = coverPhotoCount + notePhotoCount;

  const catalogMetadataBytes = Math.max(
    0,
    base.stateBytes - coverPhotoBytes - notePhotoBytes - customPresetArtBytes
  );
  const totalAppBytes =
    base.totalBytes +
    audioBytes +
    embeddingBytes +
    bookPayloadsBytes +
    repoStats.catalogBooksBytes +
    repoStats.stagedBooksBytes;

  /** @type {string[]} */
  let cacheNames = [];
  try {
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      cacheNames = await caches.keys();
    }
  } catch (_) {}

  let browserUsageBytes = null;
  let browserQuotaBytes = null;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') browserUsageBytes = est.usage;
      if (typeof est.quota === 'number') browserQuotaBytes = est.quota;
    }
  } catch (_) {}

  return {
    coverPhotoBytes,
    coverPhotoCount,
    notePhotoBytes,
    notePhotoCount,
    photoBytes,
    photoCount,
    audioBytes,
    audioClipCount,
    audioSizesById,
    embeddingBytes,
    embeddingCount,
    embeddingByEngine,
    customPresetArtBytes,
    catalogMetadataBytes,
    bookPayloadsBytes,
    bookPayloadsCount,
    catalogBooksCount: repoStats.catalogBooksCount,
    catalogBooksBytes: repoStats.catalogBooksBytes,
    stagedBooksCount: repoStats.stagedBooksCount,
    stagedBooksBytes: repoStats.stagedBooksBytes,
    overridesCount: repoStats.overridesCount,
    eventsCount: repoStats.eventsCount,
    syncQueueCount: repoStats.syncQueueCount,
    auxLocalStorageBytes: base.auxBytes,
    totalAppBytes,
    cacheNames,
    browserUsageBytes,
    browserQuotaBytes,
  };
}

/**
 * Creates a fresh copy of safe privacy-first provider & appearance settings.
 * @param {Partial<import('../types/models.js').AppSettings>} [overrides]
 * @returns {import('../types/models.js').AppSettings}
 */
export function createSafeDefaultSettings(overrides = {}) {
  const rawProviders = Array.isArray(overrides.enabledMetadataProviders)
    ? overrides.enabledMetadataProviders.filter((id) => typeof id === 'string' && id.trim().length > 0)
    : DEFAULT_METADATA_PROVIDERS;

  const rawTimeout = Number(overrides.aiTimeoutMs);
  const clampedTimeout =
    Number.isFinite(rawTimeout) && rawTimeout >= 1500 && rawTimeout <= 20000
      ? Math.trunc(rawTimeout)
      : 6000;

  const rawBefore =
    overrides.presetAlertDaysBefore !== undefined && overrides.presetAlertDaysBefore !== null
      ? Number(overrides.presetAlertDaysBefore)
      : 2;
  const clampedBefore = Number.isFinite(rawBefore)
    ? Math.max(0, Math.min(30, Math.trunc(rawBefore)))
    : 2;

  const rawAfter =
    overrides.presetAlertDaysAfter !== undefined && overrides.presetAlertDaysAfter !== null
      ? Number(overrides.presetAlertDaysAfter)
      : 5;
  const clampedAfter = Number.isFinite(rawAfter)
    ? Math.max(0, Math.min(30, Math.trunc(rawAfter)))
    : 5;

    const rawStaleDays =
      overrides.staleBookDays !== undefined && overrides.staleBookDays !== null
        ? Number(overrides.staleBookDays)
        : NUMERIC_BOUNDS.staleBookDaysDefault;
    const clampedStaleDays = Number.isFinite(rawStaleDays)
      ? Math.max(
          NUMERIC_BOUNDS.staleBookDaysMin,
          Math.min(NUMERIC_BOUNDS.staleBookDaysMax, Math.trunc(rawStaleDays))
        )
      : NUMERIC_BOUNDS.staleBookDaysDefault;

    const cleanHouseholdName =
      typeof overrides.householdName === 'string'
        ? overrides.householdName.trim().slice(0, 80)
        : '';

    const cleanPromptTemplate =
      typeof overrides.presetIllustrationPromptTemplate === 'string' &&
      overrides.presetIllustrationPromptTemplate.trim()
        ? overrides.presetIllustrationPromptTemplate.trim().slice(0, 600)
        : DEFAULT_PRESET_ILLUSTRATION_PROMPT;

    return {
      language: normalizeLanguage(overrides.language),
      searchLanguages: normalizeBookSearchLanguages(overrides.searchLanguages),
      tasteCalibrationDefaultKeys: Array.isArray(overrides.tasteCalibrationDefaultKeys)
        ? Array.from(
            new Set(
              overrides.tasteCalibrationDefaultKeys
                .map((v) => String(v || '').trim())
                .filter(Boolean)
            )
          ).slice(0, 24)
        : [],
      householdName: cleanHouseholdName,
      preferredBookTypes: Array.isArray(overrides.preferredBookTypes)
        ? Array.from(new Set(overrides.preferredBookTypes.map((v) => String(v).trim()).filter(Boolean)))
        : [],
      ...(overrides.onboarding
        ? {
            onboarding: normalizeOnboardingState(overrides.onboarding),
          }
        : {}),
      devModeUnlocked: Boolean(overrides.devModeUnlocked),
      showMiniWizards: overrides.showMiniWizards !== false,
      theme: overrides.theme || 'light',
      themePreset:
        normalizeThemePresetId(overrides.themePreset) ||
        (overrides.theme === 'dark' ? DEFAULT_DARK_THEME_PRESET : DEFAULT_LIGHT_THEME_PRESET),
      bookDetailStyle: overrides.bookDetailStyle === 'compact' ? 'compact' : 'editorial',
      bookDetailCoverMode: overrides.bookDetailCoverMode === 'standard' ? 'standard' : 'large',
      bookDetailSectionStyle: overrides.bookDetailSectionStyle === 'cards' ? 'cards' : 'flat',
      showBookDescription: overrides.showBookDescription !== false,
      bookViewMode: overrides.bookViewMode === 'list' ? 'list' : 'grid',
      bookCardSize: normalizeBookCardSize(overrides.bookCardSize),
      bookCardCustomWidth: normalizeBookCardCustomWidth(overrides.bookCardCustomWidth),
      bookCardInfoPlacement: normalizeBookCardInfoPlacement(overrides.bookCardInfoPlacement),
      bookCardFrame: normalizeBookCardFrame(overrides.bookCardFrame),
      showBookCoverOverlays: overrides.showBookCoverOverlays !== false,
      bookCardFields: normalizeBookCardFields(overrides.bookCardFields),
      bookCardAgeFormat: normalizeBookCardAgeFormat(overrides.bookCardAgeFormat),
      bookCardTextAlign: normalizeBookCardTextAlign(overrides.bookCardTextAlign),
      bookCardSuggestionHint: normalizeBookCardSuggestionHint(overrides.bookCardSuggestionHint),
      bookCardSectionOverrides: normalizeBookCardSectionOverrides(
        overrides.bookCardSectionOverrides
      ),
      sidebarArtworkMode:
        overrides.sidebarArtworkMode === 'engraving' ||
        overrides.sidebarArtworkMode === 'illustration' ||
        overrides.sidebarArtworkMode === 'none'
          ? overrides.sidebarArtworkMode
          : 'theme',
      sidebarArtworkId:
        typeof overrides.sidebarArtworkId === 'string' && overrides.sidebarArtworkId.trim()
          ? overrides.sidebarArtworkId.trim().toLowerCase()
          : 'books-reading-lamp',
      sidebarArtworkStyle:
        overrides.sidebarArtworkStyle === 'natural' || overrides.sidebarArtworkStyle === 'muted'
          ? overrides.sidebarArtworkStyle
          : 'integrated',
      sidebarDividerStyle: normalizeSidebarDividerStyle(overrides.sidebarDividerStyle),
      onboardingLandingMode: overrides.onboardingLandingMode === 'slideshow' ? 'slideshow' : 'compact',
      nativeAppStyle: overrides.nativeAppStyle !== false,
      translucentTopBar:
        typeof overrides.translucentTopBar === 'boolean'
          ? overrides.translucentTopBar
          : overrides.nativeAppStyle !== false,
      topNavStyle: normalizeTopNavStyle(overrides.topNavStyle),
      translucentBottomBar:
        typeof overrides.translucentBottomBar === 'boolean'
          ? overrides.translucentBottomBar
          : overrides.nativeAppStyle !== false,
      bottomNavStyle: normalizeBottomNavStyle(overrides.bottomNavStyle),
      bookCardShadow: normalizeBookCardShadow(overrides.bookCardShadow),
      notificationsEnabled: Boolean(overrides.notificationsEnabled),
      coverAspectRatio: overrides.coverAspectRatio === 'square' ? 'square' : 'portrait',
      coverCorners: normalizeCoverCorners(overrides.coverCorners),
      coverBadgeStyle: normalizeCoverBadgeStyle(overrides.coverBadgeStyle),
      coverBadgeTopScrim: normalizeCoverBadgeTopScrim(overrides.coverBadgeTopScrim),
      coverBadgePlacement: normalizeCoverBadgePlacement(overrides.coverBadgePlacement),
      coverBadgeFlushShape: normalizeCoverBadgeFlushShape(overrides.coverBadgeFlushShape),
      showCoverBadgePill: overrides.showCoverBadgePill !== false,
      showCoverBadgeBorder: overrides.showCoverBadgeBorder !== false,
      coverBadgeKeepColor: overrides.coverBadgeKeepColor !== false,
      showCoverOwners: Boolean(overrides.showCoverOwners),
      coverBadgeConfig: normalizeCoverBadgeConfig(
        overrides.coverBadgeConfig,
        typeof overrides.coverBadgePaletteVersion === 'number'
          ? overrides.coverBadgePaletteVersion
          : 0
      ),
      coverBadgePaletteVersion: COVER_BADGE_PALETTE_VERSION,
      dynamicCoverTint: overrides.dynamicCoverTint !== false,
      dynamicCoverTintAccent: Boolean(overrides.dynamicCoverTintAccent),
      dynamicCoverTintStyle: overrides.dynamicCoverTintStyle === 'linear' ? 'linear' : 'circular',
      dynamicCoverTintBehavior:
        overrides.dynamicCoverTintBehavior === 'fixed' ||
        overrides.dynamicCoverTintBehavior === 'scroll'
          ? overrides.dynamicCoverTintBehavior
          : 'header',
      dynamicCoverTintMode:
        overrides.dynamicCoverTintMode === 'dominant' || overrides.dynamicCoverTintMode === 'soft'
          ? overrides.dynamicCoverTintMode
          : 'prominent',
      dynamicCoverTintCircularFade: (() => {
        const raw = Number(overrides.dynamicCoverTintCircularFade);
        return Number.isFinite(raw) ? Math.max(180, Math.min(520, Math.round(raw))) : 310;
      })(),
      dynamicCoverTintLinearFade: (() => {
        const raw = Number(overrides.dynamicCoverTintLinearFade);
        return Number.isFinite(raw) ? Math.max(35, Math.min(100, Math.round(raw))) : 92;
      })(),
      retainRawProviderPayloads: overrides.retainRawProviderPayloads !== false,
      searchWhileTyping: Boolean(overrides.searchWhileTyping),
      enabledMetadataProviders:
        rawProviders.length > 0 ? Array.from(new Set(rawProviders)) : [...DEFAULT_METADATA_PROVIDERS],
      autoLocalTagging: overrides.autoLocalTagging !== false,
      autoInferAgeRange: Boolean(overrides.autoInferAgeRange),
      aiEnrichmentOptIn: Boolean(overrides.aiEnrichmentOptIn),
      aiAdapterId:
        typeof overrides.aiAdapterId === 'string' && overrides.aiAdapterId.trim()
          ? overrides.aiAdapterId.trim()
          : 'browser-prompt-api',
      aiEndpointUrl:
        typeof overrides.aiEndpointUrl === 'string' ? overrides.aiEndpointUrl.trim() : '',
      aiTimeoutMs: clampedTimeout,
      preferredScanMode: overrides.preferredScanMode || 'barcode',
      presetAlertDaysBefore: clampedBefore,
      presetAlertDaysAfter: clampedAfter,
      showPresetDecorations: overrides.showPresetDecorations !== false,
      presetCornerArtSize:
        overrides.presetCornerArtSize === 'md' || overrides.presetCornerArtSize === 'lg'
          ? overrides.presetCornerArtSize
          : 'sm',
      presetIllustrationPromptTemplate: cleanPromptTemplate,
      enableRotationHistoryInsights: overrides.enableRotationHistoryInsights !== false,
      showCoverUsageAdornos: overrides.showCoverUsageAdornos !== false,
      enableStaleBookSpotlight: overrides.enableStaleBookSpotlight !== false,
      staleBookDays: clampedStaleDays,
      llmProvider:
        overrides.llmProvider === 'cloudflare-worker' ||
        overrides.llmProvider === 'byok-gemini' ||
        overrides.llmProvider === 'byok-openai'
          ? overrides.llmProvider
          : 'server-gemini',
      llmModel:
        typeof overrides.llmModel === 'string' && overrides.llmModel.trim()
          ? overrides.llmModel.trim()
          : 'gemini-4-hydrogen',
      llmCloudflareUrl:
        typeof overrides.llmCloudflareUrl === 'string' ? overrides.llmCloudflareUrl.trim() : '',
      llmBaseUrl: typeof overrides.llmBaseUrl === 'string' ? overrides.llmBaseUrl.trim() : '',
      llmApiKey: typeof overrides.llmApiKey === 'string' ? overrides.llmApiKey.trim() : '',
      llmCustomPromptHint:
        typeof overrides.llmCustomPromptHint === 'string' ? overrides.llmCustomPromptHint.trim() : '',
      llmPrompts: normalizeLlmPrompts(overrides.llmPrompts),
      enabledGiftStores: Array.isArray(overrides.enabledGiftStores)
        ? Array.from(
            new Set(
              overrides.enabledGiftStores.filter((id) => id === 'bookshop' || id === 'amazon')
            )
          )
        : ['bookshop', 'amazon'],
      amazonDomain:
        typeof overrides.amazonDomain === 'string' &&
        [
          'amazon.com',
          'amazon.co.uk',
          'amazon.es',
          'amazon.it',
          'amazon.de',
          'amazon.fr',
          'amazon.ca',
        ].includes(overrides.amazonDomain.trim().toLowerCase())
          ? overrides.amazonDomain.trim().toLowerCase()
          : 'amazon.com',
      customGiftStoreName:
        typeof overrides.customGiftStoreName === 'string'
          ? overrides.customGiftStoreName.trim().slice(0, 60)
          : '',
      customGiftStoreUrl:
        typeof overrides.customGiftStoreUrl === 'string'
          ? overrides.customGiftStoreUrl.trim().slice(0, 300)
          : '',
      homeActiveRotationStyle: normalizeHomeActiveRotationStyle(overrides.homeActiveRotationStyle),
      homeActiveRotationProgressStyle: normalizeHomeActiveRotationProgressStyle(
        overrides.homeActiveRotationProgressStyle
      ),
      matchingWeights: normalizeMatchingWeights(overrides.matchingWeights),
      taggingRules: normalizeTaggingRulesConfig(overrides.taggingRules),
      discoverySettings: normalizeDiscoverySettings(overrides.discoverySettings),
      syncEndpointUrl:
        typeof overrides.syncEndpointUrl === 'string'
          ? overrides.syncEndpointUrl.trim().slice(0, 500)
          : '',
      syncAutoPush: overrides.syncAutoPush !== false,
      sync24hCatchUp: overrides.sync24hCatchUp !== false,
    };
  }

/**
 * Creates a clean-slate initial AppState ready for the guided first-time onboarding wizard.
 * @param {Partial<import('../types/models.js').AppSettings>} [settingsOverrides]
 * @returns {import('../types/models.js').AppState}
 */
export function createEmptyOnboardingState(settingsOverrides = {}) {
  const now = new Date().toISOString();
  const initialLanguage =
    settingsOverrides.language !== undefined
      ? normalizeLanguage(settingsOverrides.language)
      : detectDeviceLanguage();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeProfileId: '',
    profiles: [],
    books: [],
    rotations: [],
    customPresets: [],
    presetOverrides: {},
    notifications: [],
    settings: createSafeDefaultSettings({
      ...settingsOverrides,
      language: initialLanguage,
      searchLanguages:
        Array.isArray(settingsOverrides.searchLanguages) &&
        settingsOverrides.searchLanguages.length > 0
          ? settingsOverrides.searchLanguages
          : getDefaultBookSearchLanguages(initialLanguage),
      onboarding: {
        status: 'pending',
        currentStep: 0,
        completedSteps: [],
        skippedSteps: [],
        startedAt: now,
        ...(settingsOverrides.onboarding || {}),
      },
    }),
    updatedAt: now,
  };
}

/**
 * Builds a canonical semantic deduplication key for an AppNotification.
 * @param {Partial<import('../types/models.js').AppNotification>} item
 * @returns {string}
 */
export function resolveNotificationDedupeKey(item) {
  if (!item || typeof item !== 'object') return '';
  const alertKey = typeof item.alertKey === 'string' ? item.alertKey.trim() : '';
  if (item.kind === 'preset-upcoming' && item.presetId) {
    const yearMatch = /(?:^|::)(\d{4})[-/]/.exec(alertKey) || /^(\d{4})-/.exec(String(item.createdAt || ''));
    const year = yearMatch ? yearMatch[1] : 'current';
    return `preset::${item.presetId}::${item.profileId || ''}::${year}`;
  }
  if (item.kind === 'swap-due' && item.rotationId) {
    return alertKey || `swap::${item.rotationId}::${item.profileId || ''}`;
  }
  if (item.kind === 'taste-calibration') {
    return alertKey || `taste-calibration::${item.profileId || ''}`;
  }
  return alertKey || String(item.id || '');
}

/**
 * Migrates older or partial state snapshots forward to CURRENT_SCHEMA_VERSION,
 * automatically refreshing each profile's `age` from `birthDate` when present
 * and enforcing single-active-rotation + clean read-history invariants.
 * @param {import('../types/models.js').AppState} state
 * @param {string | Date} [referenceDate]
 * @returns {import('../types/models.js').AppState}
 */
export function migrateState(state, referenceDate = new Date()) {
  const normalizedProfiles = state.profiles.map((profile) => {
    const dobCheck = normalizeBirthDate(profile.birthDate, referenceDate);
    const cleanDob = dobCheck.valid && dobCheck.birthDate ? dobCheck.birthDate : undefined;
    const effectiveAge = getEffectiveProfileAge(
      { age: profile.age, birthDate: cleanDob },
      referenceDate
    );
    const cleanReadHistory = Array.isArray(profile.readHistoryBookIds)
      ? Array.from(
          new Set(profile.readHistoryBookIds.filter((id) => typeof id === 'string' && id))
        )
      : [];
    const readHistorySet = new Set(cleanReadHistory);
    const cleanCurrentlyReading = Array.isArray(profile.currentlyReadingBookIds)
      ? Array.from(
          new Set(
            profile.currentlyReadingBookIds.filter(
              (id) => typeof id === 'string' && id && !readHistorySet.has(id)
            )
          )
        )
      : [];
    return {
      ...profile,
      ...(cleanDob ? { birthDate: cleanDob } : {}),
      age: effectiveAge,
      readHistoryBookIds: cleanReadHistory,
      currentlyReadingBookIds: cleanCurrentlyReading,
    };
  });

  /** @type {Set<string>} */
  const seenActiveProfileIds = new Set();
  const normalizedRotations = Array.isArray(state.rotations)
    ? state.rotations.map((rot) => {
        const cleanBookIds = Array.isArray(rot.bookIds)
          ? Array.from(new Set(rot.bookIds.filter((id) => typeof id === 'string' && id)))
          : [];
        const validSet = new Set(cleanBookIds);
        const cleanCompletedIds = Array.isArray(rot.completedBookIds)
          ? Array.from(
              new Set(
                rot.completedBookIds.filter((id) => typeof id === 'string' && validSet.has(id))
              )
            )
          : [];
        const cleanPickedIds = Array.isArray(rot.pickedBookIds)
          ? Array.from(
              new Set(
                rot.pickedBookIds.filter((id) => typeof id === 'string' && validSet.has(id))
              )
            )
          : [];
        const pickedSet = new Set(cleanPickedIds);
        const cleanPickedAutoReadIds = Array.isArray(rot.pickedAutoReadBookIds)
          ? Array.from(
              new Set(
                rot.pickedAutoReadBookIds.filter(
                  (id) => typeof id === 'string' && validSet.has(id) && pickedSet.has(id)
                )
              )
            )
          : [];
        const cleanPickedCycleOnlyReadIds = Array.isArray(rot.pickedCycleOnlyReadBookIds)
          ? Array.from(
              new Set(
                rot.pickedCycleOnlyReadBookIds.filter(
                  (id) => typeof id === 'string' && validSet.has(id) && pickedSet.has(id)
                )
              )
            )
          : [];
        const cleanPlacedIds = Array.isArray(rot.placedBookIds)
          ? Array.from(
              new Set(
                rot.placedBookIds.filter((id) => typeof id === 'string' && validSet.has(id))
              )
            )
          : [];
        let cleanStatus = rot.status;
        if (cleanStatus === 'active') {
          if (seenActiveProfileIds.has(rot.profileId)) {
            cleanStatus = 'saved';
          } else {
            seenActiveProfileIds.add(rot.profileId);
          }
        }
        return {
          ...rot,
          bookIds: cleanBookIds,
          completedBookIds: cleanCompletedIds,
          pickedBookIds: cleanPickedIds,
          pickedAutoReadBookIds: cleanPickedAutoReadIds,
          pickedCycleOnlyReadBookIds: cleanPickedCycleOnlyReadIds,
          placedBookIds: cleanPlacedIds,
          status: cleanStatus,
        };
      })
    : [];

  /** @type {import('../types/models.js').RotationPreset[]} */
  const normalizedCustomPresets = [];
  if (Array.isArray(state.customPresets)) {
    for (const rawPreset of state.customPresets) {
      try {
        normalizedCustomPresets.push(normalizeRotationPresetInput(rawPreset));
      } catch (_) {
        // Skip malformed custom preset entries without breaking state load
      }
    }
  }

  /** @type {Record<string, import('../types/models.js').RotationPreset>} */
  const normalizedPresetOverrides = {};
  if (state.presetOverrides && typeof state.presetOverrides === 'object') {
    for (const [presetId, rawOverride] of Object.entries(state.presetOverrides)) {
      if (!presetId || !rawOverride || typeof rawOverride !== 'object') continue;
      try {
        normalizedPresetOverrides[presetId] = normalizeRotationPresetInput(
          { ...rawOverride, id: presetId },
          { isCustom: false, isBuiltInOverride: true }
        );
      } catch (_) {
        // Ignore malformed built-in override entry cleanly
      }
    }
  }

  const normalizedBooks = Array.isArray(state.books)
    ? state.books.map((book) => normalizeBookRecord(book))
    : [];

  const activeExists = normalizedProfiles.some((p) => p.id === state.activeProfileId);
  const safeSettings = createSafeDefaultSettings(state.settings || {});
  safeSettings.onboarding = normalizeOnboardingState(state.settings?.onboarding);

  const validNotifKinds = new Set(['preset-upcoming', 'swap-due', 'taste-calibration', 'system']);
  /** @type {import('../types/models.js').AppNotification[]} */
  const normalizedNotifications = [];
  if (Array.isArray(state.notifications)) {
    const seenIds = new Set();
    /** @type {Map<string, number>} */
    const indexByDedupeKey = new Map();
    for (const item of state.notifications) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const title = String(item.title || '').trim();
      const message = String(item.message || '').trim();
      if (!id || !title || seenIds.has(id)) continue;
      seenIds.add(id);

      /** @type {import('../types/models.js').AppNotification} */
      const entry = {
        id,
        kind: validNotifKinds.has(item.kind) ? item.kind : 'system',
        title,
        message,
        ...(typeof item.alertKey === 'string' && item.alertKey ? { alertKey: item.alertKey } : {}),
        ...(typeof item.presetId === 'string' && item.presetId ? { presetId: item.presetId } : {}),
        ...(typeof item.rotationId === 'string' && item.rotationId
          ? { rotationId: item.rotationId }
          : {}),
        ...(typeof item.profileId === 'string' && item.profileId
          ? { profileId: item.profileId }
          : {}),
        ...(typeof item.daysRemaining === 'number' && Number.isFinite(item.daysRemaining)
          ? { daysRemaining: item.daysRemaining }
          : {}),
        createdAt:
          typeof item.createdAt === 'string' && item.createdAt
            ? item.createdAt
            : new Date().toISOString(),
        ...(typeof item.readAt === 'string' && item.readAt ? { readAt: item.readAt } : {}),
        ...(item.dismissed ? { dismissed: true } : {}),
      };

      const dedupeKey = resolveNotificationDedupeKey(entry);
      if (dedupeKey && indexByDedupeKey.has(dedupeKey)) {
        const existingIdx = indexByDedupeKey.get(dedupeKey);
        if (existingIdx !== undefined) {
          const prev = normalizedNotifications[existingIdx];
          normalizedNotifications[existingIdx] = {
            ...prev,
            ...(prev.dismissed || entry.dismissed ? { dismissed: true } : {}),
            ...((prev.readAt || entry.readAt) ? { readAt: prev.readAt || entry.readAt } : {}),
          };
        }
        continue;
      }

      if (dedupeKey) {
        indexByDedupeKey.set(dedupeKey, normalizedNotifications.length);
      }
      normalizedNotifications.push(entry);
      if (normalizedNotifications.length >= 80) break;
    }
  }

  /** @type {Record<string, { lastAutoQueryAt?: string }>} */
  const normalizedQueryState = {};
  const rawQueryStateSource =
    state.discoveryQueryStateByProfile && typeof state.discoveryQueryStateByProfile === 'object'
      ? state.discoveryQueryStateByProfile
      : null;
  if (rawQueryStateSource) {
    for (const [pid, rawEntry] of Object.entries(rawQueryStateSource)) {
      if (!pid || !rawEntry || typeof rawEntry !== 'object') continue;
      const cleanPid = String(pid).trim();
      const lastAutoQueryAt =
        typeof rawEntry.lastAutoQueryAt === 'string' && rawEntry.lastAutoQueryAt.trim()
          ? rawEntry.lastAutoQueryAt.trim()
          : undefined;
      if (cleanPid && lastAutoQueryAt) {
        normalizedQueryState[cleanPid] = { lastAutoQueryAt };
      }
    }
  }

  /** @type {Record<string, import('../types/models.js').LibrarianProfileMemory>} */
  const normalizedLibrarianMemory = {};
  if (state.librarianMemoryByProfile && typeof state.librarianMemoryByProfile === 'object') {
    const cleanStrArr = (/** @type {unknown} */ rawArr, maxLen = 80) =>
      Array.isArray(rawArr)
        ? Array.from(
            new Set(
              rawArr
                .map((item) => String(item || '').trim().slice(0, 80))
                .filter(Boolean)
            )
          ).slice(0, maxLen)
        : [];
    for (const [pid, rawMem] of Object.entries(state.librarianMemoryByProfile)) {
      if (!pid || !rawMem || typeof rawMem !== 'object') continue;
      const cleanPid = String(pid).trim();
      if (!cleanPid) continue;
      normalizedLibrarianMemory[cleanPid] = {
        profileId: cleanPid,
        memoryEnabled: rawMem.memoryEnabled !== false,
        likedBookIds: cleanStrArr(rawMem.likedBookIds, 120),
        dislikedBookIds: cleanStrArr(rawMem.dislikedBookIds, 120),
        acceptedBookIds: cleanStrArr(rawMem.acceptedBookIds, 120),
        rejectedBookIds: cleanStrArr(rawMem.rejectedBookIds, 120),
        exploredTopics: cleanStrArr(rawMem.exploredTopics, 60),
        preferredAuthors: cleanStrArr(rawMem.preferredAuthors, 40),
        preferredGenres: cleanStrArr(rawMem.preferredGenres, 40),
        preferredTones: cleanStrArr(rawMem.preferredTones, 30),
        avoidedTopics: cleanStrArr(rawMem.avoidedTopics, 40),
        resonatingSuggestionStyles: cleanStrArr(rawMem.resonatingSuggestionStyles, 20),
        updatedAt:
          typeof rawMem.updatedAt === 'string' && rawMem.updatedAt
            ? rawMem.updatedAt
            : new Date().toISOString(),
      };
    }
  }

  /** @type {Record<string, import('../types/models.js').LibrarianConversation[]>} */
  const normalizedLibrarianConvos = {};
  if (
    state.librarianConversationsByProfile &&
    typeof state.librarianConversationsByProfile === 'object'
  ) {
    for (const [pid, rawList] of Object.entries(state.librarianConversationsByProfile)) {
      if (!pid || !Array.isArray(rawList)) continue;
      const cleanPid = String(pid).trim();
      if (!cleanPid) continue;
      const cleanList = rawList
        .filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && Array.isArray(c.messages))
        .slice(0, 25)
        .map((c) => {
          const fb =
            c.focusedBook &&
            typeof c.focusedBook === 'object' &&
            typeof c.focusedBook.title === 'string' &&
            c.focusedBook.title.trim()
              ? {
                  key: String(c.focusedBook.key || c.focusedBook.bookId || c.focusedBook.title).trim(),
                  ...(typeof c.focusedBook.bookId === 'string' && c.focusedBook.bookId.trim()
                    ? { bookId: c.focusedBook.bookId.trim() }
                    : {}),
                  title: c.focusedBook.title.trim(),
                  authors: Array.isArray(c.focusedBook.authors)
                    ? c.focusedBook.authors.map((a) => String(a).trim()).filter(Boolean)
                    : [],
                  ...(typeof c.focusedBook.coverUrl === 'string' && c.focusedBook.coverUrl
                    ? { coverUrl: c.focusedBook.coverUrl }
                    : {}),
                  ...(typeof c.focusedBook.isbn13 === 'string' && c.focusedBook.isbn13
                    ? { isbn13: c.focusedBook.isbn13 }
                    : {}),
                  ...(typeof c.focusedBook.ageMin === 'number'
                    ? { ageMin: c.focusedBook.ageMin }
                    : {}),
                  ...(typeof c.focusedBook.ageMax === 'number'
                    ? { ageMax: c.focusedBook.ageMax }
                    : {}),
                  ...(typeof c.focusedBook.readingStage === 'string' && c.focusedBook.readingStage
                    ? { readingStage: c.focusedBook.readingStage }
                    : {}),
                  ...(typeof c.focusedBook.format === 'string' && c.focusedBook.format
                    ? { format: c.focusedBook.format }
                    : {}),
                  ...(Array.isArray(c.focusedBook.tags)
                    ? { tags: c.focusedBook.tags.map((t) => String(t)).filter(Boolean) }
                    : {}),
                  ...(typeof c.focusedBook.seriesName === 'string' && c.focusedBook.seriesName
                    ? { seriesName: c.focusedBook.seriesName }
                    : {}),
                  ...(typeof c.focusedBook.summaryPitch === 'string' && c.focusedBook.summaryPitch
                    ? { summaryPitch: c.focusedBook.summaryPitch }
                    : {}),
                  ...(typeof c.focusedBook.synopsis === 'string' && c.focusedBook.synopsis
                    ? { synopsis: c.focusedBook.synopsis }
                    : {}),
                  ...(typeof c.focusedBook.publishedYear === 'number'
                    ? { publishedYear: c.focusedBook.publishedYear }
                    : {}),
                  ...(typeof c.focusedBook.pageCount === 'number'
                    ? { pageCount: c.focusedBook.pageCount }
                    : {}),
                  ...(typeof c.focusedBook.averageRating === 'number'
                    ? { averageRating: c.focusedBook.averageRating }
                    : {}),
                  ...(typeof c.focusedBook.ratingsCount === 'number'
                    ? { ratingsCount: c.focusedBook.ratingsCount }
                    : {}),
                  ...(typeof c.focusedBook.matchSource === 'string' && c.focusedBook.matchSource
                    ? { matchSource: c.focusedBook.matchSource }
                    : {}),
                }
              : null;
          return {
            id: String(c.id).trim(),
            profileId: cleanPid,
            title: String(c.title || 'Conversation with Bunko').trim().slice(0, 100),
            ...(typeof c.category === 'string' && c.category ? { category: c.category } : {}),
            ...(fb ? { focusedBook: fb } : {}),
            messages: c.messages
              .filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.text === 'string')
              .slice(-60),
            createdAt:
              typeof c.createdAt === 'string' && c.createdAt
                ? c.createdAt
                : new Date().toISOString(),
            updatedAt:
              typeof c.updatedAt === 'string' && c.updatedAt
                ? c.updatedAt
                : new Date().toISOString(),
          };
        });
      if (cleanList.length > 0) {
        normalizedLibrarianConvos[cleanPid] = cleanList;
      }
    }
  }

  return {
    ...state,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeProfileId: activeExists ? state.activeProfileId : normalizedProfiles[0]?.id || '',
    profiles: normalizedProfiles,
    books: normalizedBooks,
    rotations: normalizedRotations,
    customPresets: normalizedCustomPresets,
    presetOverrides: normalizedPresetOverrides,
    notifications: normalizedNotifications,
    discoveryQueryStateByProfile: normalizedQueryState,
    librarianMemoryByProfile: normalizedLibrarianMemory,
    librarianConversationsByProfile: normalizedLibrarianConvos,
    settings: safeSettings,
  };
}

/**
 * Runs a callback with the shared cached IndexedDB handle (`DB_VERSION = 5`).
 * @template R
 * @param {(db: IDBDatabase) => Promise<R>} fn
 * @returns {Promise<R>}
 */
function withSharedDb(fn) {
  return withDatabase(fn);
}

/**
 * Normalizes a book record into the lean canonical `Book` schema (`tags: BookTag[]`, `subjects: string[]`,
 * `series`, `synopsis`, `targetAgeRange`).
 * @param {any} rawBook
 * @returns {import('../types/models.js').Book}
 */
export function normalizeBookRecord(rawBook) {
  if (!rawBook || typeof rawBook !== 'object') return rawBook;
  const book = { ...rawBook };
  const sourceFallbackOrigin = (() => {
    const srcs = Array.isArray(rawBook.sources) ? rawBook.sources : [];
    const providers = new Set(
      srcs
        .map((/** @type {any} */ s) => String(s?.provider || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (providers.has('open-library')) return 'openlibrary';
    if (providers.has('wikidata')) return 'wikidata';
    if (providers.has('wikipedia')) return 'wikipedia';
    if (Array.from(providers).some((p) => p === 'gemini' || p.startsWith('ai:'))) return 'gemini';
    if (providers.has('manual')) return 'manual';
    return 'rule';
  })();

  /** @type {Array<import('../types/models.js').BookTag | string>} */
  const rawTagInputs = Array.isArray(rawBook.tags) ? rawBook.tags : [];
  const normalizedTags = normalizeBookTags(
    rawTagInputs.map((item) =>
      typeof item === 'string'
        ? { slug: item, source: normalizeBookTagSource(sourceFallbackOrigin) }
        : item
    ),
    { defaultSource: sourceFallbackOrigin, maxTags: 24 }
  );

  const normalizedSubjects = normalizeBookSubjectList(getBookSubjects(rawBook), 16);
  const synopsis = getBookSynopsis(rawBook);
  const series = normalizeBookSeries(rawBook.series);
  const ageSynced = syncTargetAgeRange(
    rawBook.targetAgeRange,
    rawBook.ageMin,
    rawBook.ageMax,
    rawBook.targetAgeRange?.source
  );

  const cleanSources = Array.isArray(rawBook.sources) ? rawBook.sources : [];

  const olWorkKeyFromSource = cleanSources
    .map((/** @type {any} */ s) => normalizeOpenLibraryWorkKey(s?.workKey || s?.externalId))
    .find(Boolean);
  const openLibraryWorkKey =
    normalizeOpenLibraryWorkKey(rawBook.openLibraryWorkKey) || olWorkKeyFromSource;
  const qidFromSource = cleanSources
    .map((/** @type {any} */ s) =>
      normalizeWikidataQid(s?.qid || (s?.provider === 'wikidata' ? s?.externalId : ''))
    )
    .find(Boolean);
  const wikidataQid = normalizeWikidataQid(rawBook.wikidataQid) || qidFromSource;

  /** @type {Record<string, any>} */
  const nextBook = {
    ...book,
    subjects: normalizedSubjects,
    tags: normalizedTags,
    sources: cleanSources,
  };

  delete nextBook.tagSlugs;

  if (typeof rawBook.subtitle === 'string' && rawBook.subtitle.trim()) {
    nextBook.subtitle = rawBook.subtitle.trim().slice(0, 160);
  } else {
    delete nextBook.subtitle;
  }

  if (synopsis) {
    nextBook.synopsis = synopsis;
  } else {
    delete nextBook.synopsis;
  }

  if (series) {
    nextBook.series = series;
  } else {
    delete nextBook.series;
  }

  if (openLibraryWorkKey) {
    nextBook.openLibraryWorkKey = openLibraryWorkKey;
  } else {
    delete nextBook.openLibraryWorkKey;
  }

  if (wikidataQid) {
    nextBook.wikidataQid = wikidataQid;
  } else {
    delete nextBook.wikidataQid;
  }

  if (ageSynced.targetAgeRange) {
    nextBook.targetAgeRange = ageSynced.targetAgeRange;
  } else {
    delete nextBook.targetAgeRange;
  }
  if (typeof ageSynced.ageMin === 'number') {
    nextBook.ageMin = ageSynced.ageMin;
  } else {
    delete nextBook.ageMin;
  }
  if (typeof ageSynced.ageMax === 'number') {
    nextBook.ageMax = ageSynced.ageMax;
  } else {
    delete nextBook.ageMax;
  }

  if (rawBook.language !== undefined) {
    const normalizedLang = normalizeBookLanguage(rawBook.language);
    if (normalizedLang) {
      nextBook.language = normalizedLang;
    } else {
      delete nextBook.language;
    }
  }

  if (rawBook.userRatings && typeof rawBook.userRatings === 'object') {
    /** @type {Record<string, number>} */
    const cleanRatings = {};
    for (const [pid, rawVal] of Object.entries(rawBook.userRatings)) {
      if (!pid) continue;
      const num = Math.trunc(Number(rawVal));
      if (num >= 1 && num <= 5) {
        cleanRatings[pid] = num;
      }
    }
    nextBook.userRatings = cleanRatings;
  }

  if (Array.isArray(rawBook.bookNotes)) {
    const cleanNotes = rawBook.bookNotes
      .filter(
        (/** @type {any} */ n) =>
          n &&
          typeof n === 'object' &&
          ((typeof n.text === 'string' && n.text.trim().length > 0) ||
            (typeof n.imageDataUrl === 'string' && n.imageDataUrl.startsWith('data:image/')))
      )
      .map((/** @type {any} */ n) => ({
        id: String(n.id || `note_${rawBook.id}`),
        text: typeof n.text === 'string' ? n.text.trim().slice(0, 1500) : '',
        ...(typeof n.imageDataUrl === 'string' && n.imageDataUrl.startsWith('data:image/')
          ? { imageDataUrl: n.imageDataUrl }
          : {}),
        ...(typeof n.authorProfileId === 'string' && n.authorProfileId
          ? { authorProfileId: n.authorProfileId }
          : {}),
        ...(typeof n.forProfileId === 'string' && n.forProfileId
          ? { forProfileId: n.forProfileId }
          : {}),
        createdAt:
          typeof n.createdAt === 'string' && n.createdAt
            ? n.createdAt
            : rawBook.addedAt || new Date().toISOString(),
        ...(typeof n.updatedAt === 'string' && n.updatedAt ? { updatedAt: n.updatedAt } : {}),
      }));
    if (cleanNotes.length > 0) {
      nextBook.bookNotes = cleanNotes;
    } else {
      delete nextBook.bookNotes;
    }
  }

  if (Array.isArray(rawBook.recordings)) {
    const cleanRecs = rawBook.recordings
      .filter((/** @type {any} */ r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id)
      .map((/** @type {any} */ r) => ({
        id: String(r.id),
        ...(typeof r.title === 'string' && r.title.trim()
          ? { title: r.title.trim().slice(0, 80) }
          : {}),
        durationSec: Math.max(0, Number(r.durationSec) || 0),
        mimeType: typeof r.mimeType === 'string' && r.mimeType ? r.mimeType : 'audio/webm',
        ...(typeof r.authorProfileId === 'string' && r.authorProfileId
          ? { authorProfileId: r.authorProfileId }
          : {}),
        ...(typeof r.forProfileId === 'string' && r.forProfileId
          ? { forProfileId: r.forProfileId }
          : {}),
        createdAt:
          typeof r.createdAt === 'string' && r.createdAt
            ? r.createdAt
            : new Date().toISOString(),
      }));
    if (cleanRecs.length > 0) {
      nextBook.recordings = cleanRecs;
    } else {
      delete nextBook.recordings;
    }
  }

  if (
    typeof rawBook.editionCount === 'number' &&
    Number.isFinite(rawBook.editionCount) &&
    rawBook.editionCount > 0
  ) {
    nextBook.editionCount = Math.trunc(rawBook.editionCount);
  } else {
    delete nextBook.editionCount;
  }

  if (typeof rawBook.discardedAt === 'string' && rawBook.discardedAt.trim()) {
    nextBook.discardedAt = rawBook.discardedAt.trim();
  } else {
    delete nextBook.discardedAt;
  }

  if (Array.isArray(rawBook.discardedByProfileIds)) {
    const cleanDiscardedIds = Array.from(
      new Set(
        rawBook.discardedByProfileIds
          .map((/** @type {any} */ pid) => String(pid || '').trim())
          .filter(Boolean)
      )
    );
    if (cleanDiscardedIds.length > 0) {
      nextBook.discardedByProfileIds = cleanDiscardedIds;
    } else {
      delete nextBook.discardedByProfileIds;
    }
  }

  if (Array.isArray(rawBook.lovedByProfileIds)) {
    const cleanLovedIds = Array.from(
      new Set(
        rawBook.lovedByProfileIds
          .map((/** @type {any} */ pid) => String(pid || '').trim())
          .filter(Boolean)
      )
    );
    if (cleanLovedIds.length > 0) {
      nextBook.lovedByProfileIds = cleanLovedIds;
    } else {
      delete nextBook.lovedByProfileIds;
    }
  }

  return /** @type {import('../types/models.js').Book} */ (nextBook);
}

/**
 * Converts a normalized `Book` to its IndexedDB record (adding derived `tagSlugs` for `by_tagSlugs` index).
 * @param {import('../types/models.js').Book} book
 */
function toIndexedDbBookRecord(book) {
  const clean = normalizeBookRecord(book);
  return {
    ...clean,
    tagSlugs: getBookTagSlugs(clean),
  };
}

/**
 * Merges a partial raw provider/Gemini payload patch onto an existing `BookPayloadArchive`.
 * @param {string} bookId
 * @param {import('../types/models.js').BookPayloadArchive | null | undefined} existing
 * @param {Partial<Omit<import('../types/models.js').BookPayloadArchive, 'bookId'>>} patch
 * @returns {import('../types/models.js').BookPayloadArchive}
 */
export function mergeBookPayloadArchive(bookId, existing, patch) {
  const now = new Date().toISOString();
  const base =
    existing && typeof existing === 'object'
      ? { ...existing }
      : { bookId, updatedAt: now };

  /** @type {import('../types/models.js').BookPayloadArchive} */
  const next = {
    ...base,
    bookId,
    updatedAt: now,
  };

  if (patch.googleBooks) {
    next.googleBooks = {
      ...(base.googleBooks || {}),
      ...patch.googleBooks,
      fetchedAt: patch.googleBooks.fetchedAt || base.googleBooks?.fetchedAt || now,
    };
  }
  if (patch.openLibrary) {
    next.openLibrary = {
      ...(base.openLibrary || {}),
      ...patch.openLibrary,
      fetchedAt: patch.openLibrary.fetchedAt || base.openLibrary?.fetchedAt || now,
    };
  }
  if (patch.wikipedia) {
    next.wikipedia = {
      ...(base.wikipedia || {}),
      ...patch.wikipedia,
      fetchedAt: patch.wikipedia.fetchedAt || base.wikipedia?.fetchedAt || now,
    };
  }
  if (patch.wikidata) {
    next.wikidata = {
      ...(base.wikidata || {}),
      ...patch.wikidata,
      fetchedAt: patch.wikidata.fetchedAt || base.wikidata?.fetchedAt || now,
    };
  }
  if (patch.gemini) {
    const prevByVersion = base.gemini?.byPromptVersion || {};
    const patchByVersion = patch.gemini.byPromptVersion || {};
    next.gemini = {
      byPromptVersion: {
        ...prevByVersion,
        ...patchByVersion,
      },
      latestPromptVersion:
        patch.gemini.latestPromptVersion ||
        Object.keys(patchByVersion)[0] ||
        base.gemini?.latestPromptVersion,
    };
  }

  return next;
}

/**
 * Persists raw provider/Gemini JSON payloads into the `book_payloads` store (with memory/localStorage fallback).
 * @param {string} bookId
 * @param {Partial<Omit<import('../types/models.js').BookPayloadArchive, 'bookId'>>} patch
 * @param {{ targetMap?: Map<string, import('../types/models.js').BookPayloadArchive>, forceMemory?: boolean }} [opts]
 * @returns {Promise<import('../types/models.js').BookPayloadArchive | null>}
 */
export async function saveBookPayload(bookId, patch, opts = {}) {
  if (!bookId || !patch || typeof patch !== 'object') return null;
  const map = opts.targetMap || memoryBookPayloads;
  const existingMem = map.get(bookId) || null;

  if (!opts.forceMemory) {
    try {
      const merged = await withSharedDb(async (db) => {
        const existingRow = await new Promise((resolve, reject) => {
          const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readonly');
          const req = tx.objectStore(BOOK_PAYLOADS_STORE_NAME).get(bookId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
        const nextMerged = mergeBookPayloadArchive(bookId, existingRow || existingMem, patch);
        map.set(bookId, nextMerged);
        await new Promise((resolve, reject) => {
          const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readwrite');
          tx.objectStore(BOOK_PAYLOADS_STORE_NAME).put(nextMerged);
          tx.oncomplete = () => resolve(undefined);
          tx.onerror = () => reject(tx.error);
        });
        return nextMerged;
      });
      return merged;
    } catch (_) {
      // Fallback cleanly to localStorage / memory
    }
  }

  const merged = mergeBookPayloadArchive(bookId, existingMem, patch);
  map.set(bookId, merged);

  if (!opts.forceMemory) {
    try {
      if (typeof localStorage !== 'undefined') {
        const serialized = JSON.stringify(Object.fromEntries(map.entries()));
        localStorage.setItem(LOCAL_STORAGE_PAYLOADS_KEY, serialized);
      }
    } catch (_) {}
  }

  return merged;
}

/**
 * Retrieves raw archived payloads for a single book from `book_payloads`.
 * @param {string} bookId
 * @param {{ targetMap?: Map<string, import('../types/models.js').BookPayloadArchive>, forceMemory?: boolean }} [opts]
 * @returns {Promise<import('../types/models.js').BookPayloadArchive | null>}
 */
export async function getBookPayload(bookId, opts = {}) {
  if (!bookId) return null;
  const map = opts.targetMap || memoryBookPayloads;

  if (!opts.forceMemory) {
    try {
      const record = await withSharedDb(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readonly');
            const req = tx.objectStore(BOOK_PAYLOADS_STORE_NAME).get(bookId);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
          })
      );
      if (record) {
        map.set(bookId, record);
        return record;
      }
    } catch (_) {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(LOCAL_STORAGE_PAYLOADS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed[bookId]) {
              map.set(bookId, parsed[bookId]);
            }
          }
        }
      } catch (_) {}
    }
  }

  return map.get(bookId) || null;
}

/**
 * Retrieves all stored `book_payloads` records.
 * @param {{ targetMap?: Map<string, import('../types/models.js').BookPayloadArchive>, forceMemory?: boolean }} [opts]
 * @returns {Promise<import('../types/models.js').BookPayloadArchive[]>}
 */
export async function getAllBookPayloads(opts = {}) {
  const map = opts.targetMap || memoryBookPayloads;
  if (!opts.forceMemory) {
    try {
      const items = await withSharedDb(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readonly');
            const req = tx.objectStore(BOOK_PAYLOADS_STORE_NAME).getAll();
            req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
            req.onerror = () => reject(req.error);
          })
      );
      for (const item of items) {
        if (item?.bookId) map.set(item.bookId, item);
      }
      return items;
    } catch (_) {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(LOCAL_STORAGE_PAYLOADS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              for (const [k, v] of Object.entries(parsed)) {
                if (v && typeof v === 'object') map.set(k, /** @type {any} */ (v));
              }
            }
          }
        }
      } catch (_) {}
    }
  }
  return Array.from(map.values());
}

/**
 * Deletes archived provider payloads for a deleted book.
 * @param {string} bookId
 * @param {{ targetMap?: Map<string, import('../types/models.js').BookPayloadArchive>, forceMemory?: boolean }} [opts]
 * @returns {Promise<void>}
 */
export async function deleteBookPayload(bookId, opts = {}) {
  if (!bookId) return;
  const map = opts.targetMap || memoryBookPayloads;
  map.delete(bookId);
  if (!opts.forceMemory) {
    try {
      await withSharedDb(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readwrite');
            tx.objectStore(BOOK_PAYLOADS_STORE_NAME).delete(bookId);
            tx.oncomplete = () => resolve(undefined);
            tx.onerror = () => reject(tx.error);
          })
      );
    } catch (_) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(
            LOCAL_STORAGE_PAYLOADS_KEY,
            JSON.stringify(Object.fromEntries(map.entries()))
          );
        }
      } catch (_) {}
    }
  }
}

/**
 * Clears all stored `book_payloads` records (useful in reset/test isolation).
 * @param {{ targetMap?: Map<string, import('../types/models.js').BookPayloadArchive>, forceMemory?: boolean }} [opts]
 * @returns {Promise<void>}
 */
export async function clearAllBookPayloads(opts = {}) {
  const map = opts.targetMap || memoryBookPayloads;
  map.clear();
  if (!opts.forceMemory) {
    try {
      await withSharedDb(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(BOOK_PAYLOADS_STORE_NAME, 'readwrite');
            tx.objectStore(BOOK_PAYLOADS_STORE_NAME).clear();
            tx.oncomplete = () => resolve(undefined);
            tx.onerror = () => reject(tx.error);
          })
      );
    } catch (_) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(LOCAL_STORAGE_PAYLOADS_KEY);
        }
      } catch (_) {}
    }
  }
}

/**
 * Queries the IndexedDB `books` store by index name (`by_seriesName`, `by_tagSlugs`, `by_isbn13`, `by_openLibraryWorkKey`, `by_wikidataQid`, etc.),
 * falling back cleanly to filtering an optional fallback book list when IndexedDB is unavailable.
 * @param {'by_isbn13' | 'by_isbn10' | 'by_openLibraryWorkKey' | 'by_wikidataQid' | 'by_seriesName' | 'by_collectionStatus' | 'by_subjects' | 'by_tagSlugs'} indexName
 * @param {string} key
 * @param {import('../types/models.js').Book[]} [fallbackBooks]
 * @param {{ forceMemory?: boolean }} [options]
 * @returns {Promise<import('../types/models.js').Book[]>}
 */
export async function queryBooksStoreByIndex(indexName, key, fallbackBooks = [], options = {}) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return [];
  if (!options.forceMemory) {
    try {
      const rows = await withSharedDb(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(BOOKS_STORE_NAME, 'readonly');
            const index = tx.objectStore(BOOKS_STORE_NAME).index(indexName);
            const req = index.getAll(cleanKey);
            req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
            req.onerror = () => reject(req.error);
          })
      );
      return rows.map((/** @type {any} */ r) => normalizeBookRecord(r));
    } catch (_) {
      // fall through to in-memory filter
    }
  }
  const lower = cleanKey.toLowerCase();
  return (fallbackBooks || []).filter((book) => {
    switch (indexName) {
      case 'by_isbn13':
        return book.isbn13 === cleanKey;
      case 'by_isbn10':
        return book.isbn10 === cleanKey;
      case 'by_openLibraryWorkKey':
        return book.openLibraryWorkKey === cleanKey;
      case 'by_wikidataQid':
        return book.wikidataQid === cleanKey;
      case 'by_seriesName':
        return getBookSeriesName(book).toLowerCase() === lower;
      case 'by_collectionStatus':
        return (book.collectionStatus || 'owned') === cleanKey;
      case 'by_subjects':
        return (book.subjects || []).some((s) => s.toLowerCase() === lower);
      case 'by_tagSlugs':
        return getBookTagSlugs(book).includes(lower);
      default:
        return false;
    }
  });
}

/**
 * Persists an audio recording Blob into IndexedDB `audio_blobs` (with memory fallback).
 * @param {string} recordingId
 * @param {any} blob
 * @returns {Promise<void>}
 */
export async function saveBookAudioBlob(recordingId, blob) {
  if (!recordingId || !blob) return;
  memoryAudioBlobs.set(recordingId, blob);
  try {
    await withSharedDb(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
          tx.objectStore(AUDIO_STORE_NAME).put(blob, recordingId);
          tx.oncomplete = () => resolve(undefined);
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch (_) {
    // Keep memory fallback seamlessly
  }
}

/**
 * Retrieves an audio recording Blob from IndexedDB `audio_blobs` (or memory fallback).
 * @param {string} recordingId
 * @returns {Promise<Blob | null>}
 */
export async function getBookAudioBlob(recordingId) {
  if (!recordingId) return null;
  try {
    const res = await withSharedDb(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
          const req = tx.objectStore(AUDIO_STORE_NAME).get(recordingId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        })
    );
    if (res) return res;
  } catch (_) {
    // Fallback below
  }
  return memoryAudioBlobs.get(recordingId) || null;
}

/**
 * Deletes an audio recording Blob from IndexedDB `audio_blobs` and memory fallback.
 * @param {string} recordingId
 * @returns {Promise<void>}
 */
export async function deleteBookAudioBlob(recordingId) {
  if (!recordingId) return;
  memoryAudioBlobs.delete(recordingId);
  try {
    await withSharedDb(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
          tx.objectStore(AUDIO_STORE_NAME).delete(recordingId);
          tx.oncomplete = () => resolve(undefined);
          tx.onerror = () => reject(tx.error);
        })
    );
  } catch (_) {
    // Best-effort cleanup
  }
}

/**
 * Persists an isolated snapshot of the current library state for QA Dev Tools switching.
 * @param {import('../types/models.js').AppState} state
 */
export function saveQaUserSnapshot(state) {
  const sanitized =
    state && typeof state === 'object' && state.settings
      ? {
          ...state,
          settings: {
            ...state.settings,
            llmApiKey: '',
            ...(typeof state.settings.syncAuthToken === 'string' ? { syncAuthToken: '' } : {}),
          },
        }
      : state;
  const serialized = JSON.stringify(sanitized);
  memoryQaSnapshotJson = serialized;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QA_SNAPSHOT_STORAGE_KEY, serialized);
    }
  } catch (_) {}
}

/**
 * Reads the saved QA Existing User snapshot if present and structurally valid.
 * @returns {import('../types/models.js').AppState | null}
 */
export function loadQaUserSnapshot() {
  let raw = memoryQaSnapshotJson;
  try {
    if (typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(QA_SNAPSHOT_STORAGE_KEY) || memoryQaSnapshotJson;
    }
  } catch (_) {}
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isValidAppState(parsed) ? migrateState(parsed) : null;
  } catch (_) {
    return null;
  }
}

/**
 * Returns true if an Existing User QA snapshot is stored.
 * @returns {boolean}
 */
export function hasQaUserSnapshot() {
  return Boolean(loadQaUserSnapshot());
}

/**
 * Deletes the stored QA snapshot.
 */
export function clearQaUserSnapshot() {
  memoryQaSnapshotJson = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(QA_SNAPSHOT_STORAGE_KEY);
    }
  } catch (_) {}
}

/**
 * Removes dismissed banner / device cache flags cleanly without touching QA snapshot.
 */
export function clearAuxiliaryLocalStorageKeys() {
  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of AUXILIARY_STORAGE_KEYS) {
        localStorage.removeItem(key);
      }
    }
  } catch (_) {}
}

/**
 * Creates a two-tier storage adapter (`books` + `book_payloads` + `app_state`) with
 * IndexedDB -> localStorage -> Memory automatic fallback.
 * @param {{ forceMemory?: boolean }} [options]
 */
export function createStorageAdapter(options = {}) {
  /** @type {import('../types/models.js').AppState | null} */
  let memorySnapshot = null;
  /** @type {Map<string, import('../types/models.js').BookPayloadArchive>} */
  const adapterPayloads = options.forceMemory ? new Map() : memoryBookPayloads;
  /** @type {'indexeddb' | 'localstorage' | 'memory'} */
  let activeBackend = 'memory';
  /** @type {Map<string, string>} */
  const persistedBookJsonById = new Map();
  /** @type {Map<string, any>} */
  const persistedBookRefById = new Map();
  let hasHydratedPersistedBooksMap = false;

  const createInitialState = () => migrateState(createEmptyOnboardingState());

  /**
   * Loads persisted state (`app_state` + `books` IndexedDB stores) or initializes on first launch.
   * @returns {Promise<import('../types/models.js').AppState>}
   */
  async function load() {
    if (!options.forceMemory) {
      // 1. Attempt IndexedDB two-tier stores (`app_state` + `books`)
      try {
        const { storedState, idbBooks } = await withSharedDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction([STORE_NAME, BOOKS_STORE_NAME], 'readonly');
              const stateReq = tx.objectStore(STORE_NAME).get(RECORD_KEY);
              const booksReq = tx.objectStore(BOOKS_STORE_NAME).getAll();
              /** @type {any} */
              let sRes;
              /** @type {any[]} */
              let bRes = [];
              stateReq.onsuccess = () => {
                sRes = stateReq.result;
              };
              booksReq.onsuccess = () => {
                bRes = Array.isArray(booksReq.result) ? booksReq.result : [];
              };
              tx.oncomplete = () => resolve({ storedState: sRes, idbBooks: bRes });
              tx.onerror = () => reject(tx.error);
            })
        );
        activeBackend = 'indexeddb';
        if (storedState && typeof storedState === 'object') {
          const order = Array.isArray(storedState.bookOrderIds) ? storedState.bookOrderIds : null;
          let hydratedBooks = Array.isArray(idbBooks) && idbBooks.length > 0 ? idbBooks : storedState.books || [];
          if (order && order.length > 0 && hydratedBooks.length > 0) {
            const byId = new Map(hydratedBooks.map((/** @type {any} */ b) => [b.id, b]));
            const ordered = [];
            for (const bid of order) {
              const found = byId.get(bid);
              if (found) {
                ordered.push(found);
                byId.delete(bid);
              }
            }
            hydratedBooks = [...ordered, ...byId.values()];
          }
          const combined = {
            ...storedState,
            books: hydratedBooks,
          };
          delete combined.bookOrderIds;
          if (isValidAppState(combined)) {
            const migrated = migrateState(combined);
            const hasDedicatedIdbBooks =
              Array.isArray(idbBooks) &&
              (idbBooks.length > 0 ||
                !Array.isArray(storedState.books) ||
                storedState.books.length === 0);
            if (hasDedicatedIdbBooks) {
              persistedBookJsonById.clear();
              persistedBookRefById.clear();
              for (const rec of idbBooks) {
                if (rec && rec.id) {
                  persistedBookJsonById.set(String(rec.id), JSON.stringify(rec));
                }
              }
              hasHydratedPersistedBooksMap = true;
            } else {
              persistedBookJsonById.clear();
              persistedBookRefById.clear();
              hasHydratedPersistedBooksMap = false;
            }
            return migrated;
          }
        }
        const initial = createInitialState();
        await save(initial);
        return initial;
      } catch (_) {
        persistedBookJsonById.clear();
        persistedBookRefById.clear();
        hasHydratedPersistedBooksMap = false;
        // Fall through to localStorage
      }

      // 2. Attempt localStorage fallback (Safari Private Mode / restricted webviews)
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
          activeBackend = 'localstorage';
          if (raw) {
            const parsed = JSON.parse(raw);
            if (isValidAppState(parsed)) {
              return migrateState(parsed);
            }
          }
          const initial = createInitialState();
          await save(initial);
          return initial;
        }
      } catch (_) {
        // Fall through to memory
      }
    }

    // 3. In-memory fallback (Node test runner or storage-blocked sandbox)
    activeBackend = 'memory';
    if (memorySnapshot && isValidAppState(memorySnapshot)) {
      return migrateState(memorySnapshot);
    }
    memorySnapshot = createInitialState();
    return memorySnapshot;
  }

  /**
   * Persists the complete application state atomically across `app_state` and the indexed `books` store.
   * @param {import('../types/models.js').AppState} nextState
   * @param {{ skipMigrate?: boolean }} [saveOptions]
   * @returns {Promise<void>}
   */
  async function save(nextState, saveOptions) {
    const normalized = saveOptions?.skipMigrate ? nextState : migrateState(nextState);
    const stamped = {
      ...normalized,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };
    memorySnapshot = stamped;

    if (options.forceMemory) {
      activeBackend = 'memory';
      return;
    }

    // Keep theme preference accessible synchronously to index.html zero-FOUC script
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('lr_theme_pref', stamped.settings.theme);
        if (stamped.settings.themePreset) {
          localStorage.setItem('lr_theme_preset', stamped.settings.themePreset);
        }
      }
    } catch (_) {}

    try {
      const books = Array.isArray(stamped.books) ? stamped.books : [];
      /** @type {Array<{ id: string, bookRef: any, record: any, json: string }>} */
      const changedEntries = [];
      /** @type {Set<string>} */
      const nextBookIds = new Set();
      const canDiffByRef = hasHydratedPersistedBooksMap;

      for (const book of books) {
        if (!book || typeof book !== 'object') continue;
        const id = String(book.id);
        nextBookIds.add(id);
        if (canDiffByRef && persistedBookRefById.get(id) === book) {
          continue;
        }
        const record = toIndexedDbBookRecord(book);
        const json = JSON.stringify(record);
        if (!canDiffByRef || persistedBookJsonById.get(id) !== json) {
          changedEntries.push({ id, bookRef: book, record, json });
        } else {
          persistedBookRefById.set(id, book);
        }
      }

      /** @type {string[]} */
      const deletedIds = [];
      if (canDiffByRef) {
        for (const prevId of persistedBookJsonById.keys()) {
          if (!nextBookIds.has(prevId)) {
            deletedIds.push(prevId);
          }
        }
      }

      const runSaveTx = async (/** @type {IDBDatabase} */ db) => {
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_NAME, BOOKS_STORE_NAME], 'readwrite');
          const stateStore = tx.objectStore(STORE_NAME);
          const booksStore = tx.objectStore(BOOKS_STORE_NAME);

          // Store non-book metadata in `app_state` + preserve exact book order via `bookOrderIds`
          const compactAppState = {
            ...stamped,
            books: [],
            bookOrderIds: books.map((b) => b.id),
          };
          stateStore.put(compactAppState, RECORD_KEY);

          if (canDiffByRef) {
            for (const prevId of deletedIds) {
              booksStore.delete(prevId);
            }
            for (const entry of changedEntries) {
              booksStore.put(entry.record);
            }
          } else {
            const keysReq = booksStore.getAllKeys();
            keysReq.onsuccess = () => {
              const existingKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
              for (const key of existingKeys) {
                if (!nextBookIds.has(String(key))) {
                  booksStore.delete(key);
                }
              }
              for (const entry of changedEntries) {
                booksStore.put(entry.record);
              }
            };
          }

          tx.oncomplete = () => resolve(undefined);
          tx.onerror = () => reject(tx.error);
        });
      };

      await withSharedDb((db) => runSaveTx(db));

      if (!canDiffByRef) {
        persistedBookJsonById.clear();
        persistedBookRefById.clear();
      } else {
        for (const prevId of deletedIds) {
          persistedBookJsonById.delete(prevId);
          persistedBookRefById.delete(prevId);
        }
      }
      for (const entry of changedEntries) {
        persistedBookJsonById.set(entry.id, entry.json);
        persistedBookRefById.set(entry.id, entry.bookRef);
      }
      hasHydratedPersistedBooksMap = true;
      activeBackend = 'indexeddb';
      return;
    } catch (_) {
      resetDatabaseCache();
      persistedBookJsonById.clear();
      persistedBookRefById.clear();
      hasHydratedPersistedBooksMap = false;
      // Fallback to localStorage
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stamped));
        activeBackend = 'localstorage';
        return;
      }
    } catch (_) {}

    activeBackend = 'memory';
  }

  function getBackendName() {
    return activeBackend;
  }

  /** @type {ReturnType<typeof createDatabaseRepositories>} */
  const repositories = options.forceMemory
    ? createDatabaseRepositories({ forceMemory: true })
    : getSharedRepositories();

  return {
    load,
    save,
    getBackendName,
    repositories,
    saveBookPayload: (
      /** @type {string} */ bookId,
      /** @type {Partial<Omit<import('../types/models.js').BookPayloadArchive, 'bookId'>>} */ patch
    ) =>
      saveBookPayload(bookId, patch, {
        targetMap: adapterPayloads,
        forceMemory: Boolean(options.forceMemory),
      }),
    getBookPayload: (/** @type {string} */ bookId) =>
      getBookPayload(bookId, {
        targetMap: adapterPayloads,
        forceMemory: Boolean(options.forceMemory),
      }),
    getAllBookPayloads: () =>
      getAllBookPayloads({
        targetMap: adapterPayloads,
        forceMemory: Boolean(options.forceMemory),
      }),
    deleteBookPayload: (/** @type {string} */ bookId) =>
      deleteBookPayload(bookId, {
        targetMap: adapterPayloads,
        forceMemory: Boolean(options.forceMemory),
      }),
    clearBookPayloads: () =>
      clearAllBookPayloads({
        targetMap: adapterPayloads,
        forceMemory: Boolean(options.forceMemory),
      }),
    queryBooksByIndex: (
      /** @type {'by_isbn13' | 'by_isbn10' | 'by_openLibraryWorkKey' | 'by_wikidataQid' | 'by_seriesName' | 'by_collectionStatus' | 'by_subjects' | 'by_tagSlugs'} */ indexName,
      /** @type {string} */ key
    ) =>
      queryBooksStoreByIndex(indexName, key, memorySnapshot?.books || [], {
        forceMemory: Boolean(options.forceMemory),
      }),
  };
}

