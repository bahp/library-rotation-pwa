/**
 * @fileoverview Centralized default application settings and numeric configuration bounds.
 *
 * Edit this file to adjust default shelf sizes, swap/cooldown intervals, notification windows,
 * stale-book thresholds, or starter preferences across the entire app.
 */

import { COVER_BADGE_PALETTE_VERSION, createDefaultCoverBadgeConfig } from './colors-and-badges.js';

/**
 * Numeric bounds and fallback defaults shared by Store, Rotation Engine, Presets, Play, and UI forms.
 * Note: `rotationBooksMax` is intentionally `null` (unlimited) so families and classrooms can create
 * shelves of any size (>= 1 book).
 */
export const NUMERIC_BOUNDS = Object.freeze({
  rotationBooksMin: 1,
  /** @type {number | null} */
  rotationBooksMax: null,
  profileDefaultRotationSize: 5,
  rotationGeneratorDefaultCount: 4,
  presetDefaultCount: 5,
  defaultSwapDays: 14,
  swapDaysMin: 1,
  swapDaysMax: 90,
  defaultCooldownDays: 14,
  cooldownDaysMin: 0,
  cooldownDaysMax: 180,
  presetAlertDaysBeforeDefault: 2,
  presetAlertDaysBeforeMin: 0,
  presetAlertDaysBeforeMax: 30,
  presetAlertDaysAfterDefault: 5,
  presetAlertDaysAfterMin: 0,
  presetAlertDaysAfterMax: 30,
  staleBookDaysDefault: 10,
  staleBookDaysMin: 3,
  staleBookDaysMax: 60,
  storytimeCountDefault: 3,
  storytimeCountMin: 1,
  storytimeCountMax: 50,
  aiTimeoutDefaultMs: 6000,
  aiTimeoutMinMs: 1500,
  aiTimeoutMaxMs: 20000,
  bookCardCustomWidthDefault: 136,
  bookCardCustomWidthMin: 88,
  bookCardCustomWidthMax: 260,
  discoveryPoolSizeDefault: 60,
  discoveryPoolSizeMin: 20,
  discoveryPoolSizeMax: 150,
});

/**
 * Normalizes a requested books-per-rotation count to any positive integer (`>= 1`) with no upper cap.
 *
 * @param {unknown} rawCount
 * @param {number} [fallback]
 * @returns {number}
 */
export function normalizePositiveBookCount(
  rawCount,
  fallback = NUMERIC_BOUNDS.rotationGeneratorDefaultCount
) {
  const safeFallback = Math.max(NUMERIC_BOUNDS.rotationBooksMin, Math.trunc(Number(fallback) || 4));
  const parsed = Number(rawCount);
  if (!Number.isFinite(parsed) || parsed < NUMERIC_BOUNDS.rotationBooksMin) {
    return safeFallback;
  }
  return Math.max(NUMERIC_BOUNDS.rotationBooksMin, Math.trunc(parsed));
}

/**
 * Default onboarding progress state helper.
 * @param {Partial<import('../types/models.js').OnboardingProgressState>} [overrides]
 * @returns {import('../types/models.js').OnboardingProgressState}
 */
export function createDefaultOnboardingState(overrides = {}) {
  return {
    status: overrides.status || 'completed',
    currentStep: typeof overrides.currentStep === 'number' ? overrides.currentStep : 6,
    completedSteps: Array.isArray(overrides.completedSteps) ? [...overrides.completedSteps] : [],
    skippedSteps: Array.isArray(overrides.skippedSteps) ? [...overrides.skippedSteps] : [],
    ...(overrides.previewMode ? { previewMode: true } : {}),
    ...(overrides.startedAt ? { startedAt: overrides.startedAt } : {}),
    ...(overrides.completedAt ? { completedAt: overrides.completedAt } : {}),
  };
}

export const DEFAULT_PRESET_ILLUSTRATION_PROMPT =
  'Subtle editorial storybook watercolor spot illustration in the top-right corner on a clean solid #FAF6EE warm cream background for "{title}" ({description}). Delicate hand-painted matte botanical and literary charm, generous empty margin across bottom-left for seamless blending, zero text, zero borders.';

export const DEFAULT_LLM_PROMPTS = Object.freeze({
  bookEnrichment:
    'Analyze this book in a SINGLE JSON response. Classify interactiveFormats, developmentalThemes, concepts, and freeform storyline tags, estimate readingStage & read-aloud pacing (readingLevelHint), synthesize 2-3 concise editorial takeaways (descriptionHighlights, <= 12 words each) ONLY for long descriptions WITHOUT copying sentences from the description (return [] if short or unhelpful), and identify seriesName if part of a book series.',
  discoveryExpansion:
    'Act as an expert children librarian & book curator. Given the target reader profile, seed book/series/author, or mood, generate 3-4 targeted search queries (preserving language and modern publication recency), subject keywords, terms to exclude, and a 1-sentence rationale.',
  rotationCuration:
    'Select the best books strictly from the numbered catalog that honor age, reading stage, cooldown days since last rotation, unread bonus, variety across authors/formats, and the parent objective.',
  libraryRecommendations:
    'Compare the household library against reader ages, stages, loved favorites, and reading topics to recommend 5-8 specific books the family does not own yet, explaining the gap or similarity each fills.',
  librarianChat:
    'Act as Bunko, a warm, minimalist, deeply knowledgeable personal family librarian. Ground every claim about owned books in the provided anonymized collection summary, offer thoughtful literary reasoning ("why"), suggest unexpected pairings or reading paths when helpful, and never include personal reader PII.',
  presetIllustration: DEFAULT_PRESET_ILLUSTRATION_PROMPT,
});

export const LLM_PROMPT_CATALOG = Object.freeze([
  {
    id: 'bookEnrichment',
    title: 'Unified Book Tagging, Takeaways & Series Detection',
    purpose:
      'Runs tags (4 categories), reading stage/pacing, short key takeaways for "About This Book", and series detection in a single combined request.',
    whenItRuns: 'When tapping "AI Tag Assistant" inside Book Details or Library.',
  },
  {
    id: 'discoveryExpansion',
    title: 'Home Discovery Query Strategist',
    purpose:
      'Expands a reader profile, loved book, author, or series into focused Google Books / Open Library search queries for candidate generation.',
    whenItRuns: 'When a Home discovery shelf refreshes automatically or when clicking "Query more books".',
  },
  {
    id: 'rotationCuration',
    title: 'Smart Shelf Rotation Curator',
    purpose:
      'Curates balanced shelf lineups from your owned books using read history, cooldown windows, variety, and parenting goals.',
    whenItRuns: 'When clicking "AI Curate Shelf" in the Rotations view.',
  },
  {
    id: 'libraryRecommendations',
    title: 'Library Gap & Next-Read Advisor',
    purpose:
      'Identifies missing themes, series completions, or next-stage titles based on reader ratings and library composition.',
    whenItRuns: 'When requesting "AI Picks" from Home or the AI Recommendations modal.',
  },
  {
    id: 'librarianChat',
    title: 'Bunko Personal Librarian Companion',
    purpose:
      'Crafts warm, library-grounded conversational advice, reading paths, comparisons, and curated discoveries without exposing private profile PII.',
    whenItRuns: 'When chatting with Bunko in the Librarian view for nuanced or open-ended questions.',
  },
  {
    id: 'presetIllustration',
    title: 'Collection Preset Spot Watercolor Art',
    purpose:
      'Directs image generation to create cohesive matte cream-corner botanical/literary illustrations for rotation presets.',
    whenItRuns: 'When clicking "Generate Art" while creating or editing a Rotation Preset.',
  },
]);

/**
 * Returns a fresh copy of default configurable LLM prompts.
 * @returns {Record<string, string>}
 */
export function createDefaultLlmPrompts() {
  return { ...DEFAULT_LLM_PROMPTS };
}

/**
 * Normalizes editable LLM prompt templates while guaranteeing safe defaults.
 * @param {unknown} raw
 * @returns {Record<string, string>}
 */
export function normalizeLlmPrompts(raw) {
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
  const defaults = createDefaultLlmPrompts();
  /** @type {Record<string, string>} */
  const normalized = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const val = typeof src[key] === 'string' && src[key].trim() ? src[key].trim().slice(0, 1200) : '';
    normalized[key] = val || fallback;
  }
  return normalized;
}

/** @type {readonly import('../types/models.js').BookCardMetaField[]} */
export const DEFAULT_BOOK_CARD_FIELDS = Object.freeze([
  'title',
  'author',
  'age',
  'format',
  'usage',
]);

/** @type {readonly import('../types/models.js').BookCardMetaField[]} */
export const ALL_BOOK_CARD_FIELDS = Object.freeze([
  'title',
  'author',
  'year',
  'pages',
  'age',
  'format',
  'usage',
]);

/** @type {readonly import('../types/models.js').BookCardSectionKey[]} */
export const VALID_BOOK_CARD_SECTIONS = Object.freeze([
  'library',
  'homeShelf',
  'homeSuggested',
  'rotations',
]);

const VALID_BOOK_CARD_SIZES = new Set(['compact', 'regular', 'large', 'custom']);
const VALID_BOOK_CARD_PLACEMENTS = new Set(['below', 'overlay', 'cover-only']);
const VALID_BOOK_CARD_FRAMES = new Set(['framed', 'full-bleed', 'borderless']);
const VALID_COVER_ASPECT_RATIOS = new Set(['square', 'portrait']);
const VALID_COVER_CORNERS = new Set(['sharp', 'rounded']);
const VALID_BOOK_CARD_AGE_FORMATS = new Set(['full', 'short', 'pill']);
const VALID_BOOK_CARD_TEXT_ALIGNS = new Set(['left', 'center']);
const VALID_BOOK_CARD_SUGGESTION_HINT_FIELDS = new Set(['ownership', 'reason']);
const VALID_BOOK_CARD_SUGGESTION_LEGACY = new Set(['off', 'ownership', 'reason', 'both']);
/** @type {Set<string>} */
const VALID_BOOK_CARD_FIELDS_SET = new Set(ALL_BOOK_CARD_FIELDS);
/** @type {Set<string>} */
const VALID_BOOK_CARD_SECTIONS_SET = new Set(VALID_BOOK_CARD_SECTIONS);

/**
 * @param {unknown} rawSize
 * @returns {import('../types/models.js').BookCardSize}
 */
export function normalizeBookCardSize(rawSize) {
  const val = String(rawSize || '').trim().toLowerCase();
  if (VALID_BOOK_CARD_SIZES.has(val)) {
    return /** @type {import('../types/models.js').BookCardSize} */ (val);
  }
  return 'compact';
}

/**
 * @param {unknown} rawWidth
 * @returns {number}
 */
export function normalizeBookCardCustomWidth(rawWidth) {
  const num = Number(rawWidth);
  if (!Number.isFinite(num)) {
    return NUMERIC_BOUNDS.bookCardCustomWidthDefault;
  }
  return Math.max(
    NUMERIC_BOUNDS.bookCardCustomWidthMin,
    Math.min(NUMERIC_BOUNDS.bookCardCustomWidthMax, Math.round(num))
  );
}

/**
 * @param {unknown} rawPlacement
 * @returns {import('../types/models.js').BookCardInfoPlacement}
 */
export function normalizeBookCardInfoPlacement(rawPlacement) {
  const val = String(rawPlacement || '').trim().toLowerCase();
  if (VALID_BOOK_CARD_PLACEMENTS.has(val)) {
    return /** @type {import('../types/models.js').BookCardInfoPlacement} */ (val);
  }
  return 'below';
}

/**
 * @param {unknown} rawFrame
 * @returns {import('../types/models.js').BookCardFrame}
 */
export function normalizeBookCardFrame(rawFrame) {
  const val = String(rawFrame || '').trim().toLowerCase();
  if (VALID_BOOK_CARD_FRAMES.has(val)) {
    return /** @type {import('../types/models.js').BookCardFrame} */ (val);
  }
  return 'borderless';
}

/**
 * @param {unknown} rawCorners
 * @returns {import('../types/models.js').CoverCornerStyle}
 */
export function normalizeCoverCorners(rawCorners) {
  const val = String(rawCorners || '').trim().toLowerCase();
  if (VALID_COVER_CORNERS.has(val)) {
    return /** @type {import('../types/models.js').CoverCornerStyle} */ (val);
  }
  return 'sharp';
}

/**
 * @param {unknown} rawAgeFormat
 * @returns {import('../types/models.js').BookCardAgeFormat}
 */
export function normalizeBookCardAgeFormat(rawAgeFormat) {
  const val = String(rawAgeFormat || '').trim().toLowerCase();
  if (VALID_BOOK_CARD_AGE_FORMATS.has(val)) {
    return /** @type {import('../types/models.js').BookCardAgeFormat} */ (val);
  }
  return 'full';
}

/**
 * @param {unknown} rawTextAlign
 * @returns {import('../types/models.js').BookCardTextAlign}
 */
export function normalizeBookCardTextAlign(rawTextAlign) {
  const val = String(rawTextAlign || '').trim().toLowerCase();
  if (VALID_BOOK_CARD_TEXT_ALIGNS.has(val)) {
    return /** @type {import('../types/models.js').BookCardTextAlign} */ (val);
  }
  return 'left';
}

/**
 * Normalizes suggestion hint selection to a deduped array of fields.
 * Migrates legacy string modes ('off' | 'ownership' | 'reason' | 'both').
 * @param {unknown} rawHint
 * @returns {import('../types/models.js').BookCardSuggestionHintMode}
 */
export function normalizeBookCardSuggestionHint(rawHint) {
  if (Array.isArray(rawHint)) {
    const seen = new Set();
    /** @type {import('../types/models.js').BookCardSuggestionHintField[]} */
    const out = [];
    for (const item of rawHint) {
      const val = String(item || '').trim().toLowerCase();
      if (VALID_BOOK_CARD_SUGGESTION_HINT_FIELDS.has(val) && !seen.has(val)) {
        seen.add(val);
        out.push(/** @type {import('../types/models.js').BookCardSuggestionHintField} */ (val));
      }
    }
    /** @type {import('../types/models.js').BookCardSuggestionHintField[]} */
    const ordered = ['ownership', 'reason'];
    return ordered.filter((f) => out.includes(f));
  }
  const val = String(rawHint || '').trim().toLowerCase();
  if (val === 'ownership') return ['ownership'];
  if (val === 'reason') return ['reason'];
  if (val === 'both') return ['ownership', 'reason'];
  return [];
}

/**
 * @param {unknown} rawFields
 * @param {readonly import('../types/models.js').BookCardMetaField[]} [fallback]
 * @returns {import('../types/models.js').BookCardMetaField[]}
 */
export function normalizeBookCardFields(rawFields, fallback = DEFAULT_BOOK_CARD_FIELDS) {
  if (!Array.isArray(rawFields)) {
    return [...fallback];
  }
  const seen = new Set();
  /** @type {import('../types/models.js').BookCardMetaField[]} */
  const clean = [];
  const pushField = (/** @type {import('../types/models.js').BookCardMetaField} */ field) => {
    if (!seen.has(field)) {
      seen.add(field);
      clean.push(field);
    }
  };
  for (const item of rawFields) {
    const val = String(item || '').trim();
    if (VALID_BOOK_CARD_FIELDS_SET.has(val)) {
      pushField(/** @type {import('../types/models.js').BookCardMetaField} */ (val));
    }
  }
  return clean;
}

/**
 * @param {unknown} rawOverrides
 * @returns {Partial<Record<import('../types/models.js').BookCardSectionKey, import('../types/models.js').BookCardDisplayConfig>>}
 */
export function normalizeBookCardSectionOverrides(rawOverrides) {
  if (!rawOverrides || typeof rawOverrides !== 'object') return {};
  /** @type {Partial<Record<import('../types/models.js').BookCardSectionKey, import('../types/models.js').BookCardDisplayConfig>>} */
  const result = {};
  for (const [sectionKey, rawCfg] of Object.entries(rawOverrides)) {
    if (!VALID_BOOK_CARD_SECTIONS_SET.has(sectionKey) || !rawCfg || typeof rawCfg !== 'object') {
      continue;
    }
    const cfg = /** @type {Record<string, unknown>} */ (rawCfg);
    /** @type {import('../types/models.js').BookCardDisplayConfig} */
    const nextCfg = {};
    if (typeof cfg.size === 'string' && VALID_BOOK_CARD_SIZES.has(cfg.size)) {
      nextCfg.size = /** @type {import('../types/models.js').BookCardSize} */ (cfg.size);
    }
    if (cfg.customWidth !== undefined && cfg.customWidth !== null && Number.isFinite(Number(cfg.customWidth))) {
      nextCfg.customWidth = normalizeBookCardCustomWidth(cfg.customWidth);
    }
    if (typeof cfg.aspectRatio === 'string' && VALID_COVER_ASPECT_RATIOS.has(cfg.aspectRatio)) {
      nextCfg.aspectRatio = /** @type {import('../types/models.js').CoverAspectRatio} */ (
        cfg.aspectRatio
      );
    }
    if (typeof cfg.coverCorners === 'string' && VALID_COVER_CORNERS.has(cfg.coverCorners)) {
      nextCfg.coverCorners = /** @type {import('../types/models.js').CoverCornerStyle} */ (
        cfg.coverCorners
      );
    }
    if (typeof cfg.infoPlacement === 'string' && VALID_BOOK_CARD_PLACEMENTS.has(cfg.infoPlacement)) {
      nextCfg.infoPlacement = /** @type {import('../types/models.js').BookCardInfoPlacement} */ (
        cfg.infoPlacement
      );
    }
    if (typeof cfg.cardFrame === 'string' && VALID_BOOK_CARD_FRAMES.has(cfg.cardFrame)) {
      nextCfg.cardFrame = /** @type {import('../types/models.js').BookCardFrame} */ (
        cfg.cardFrame
      );
    }
    if (typeof cfg.showCoverOverlays === 'boolean') {
      nextCfg.showCoverOverlays = cfg.showCoverOverlays;
    }
    if (Array.isArray(cfg.fields)) {
      nextCfg.fields = normalizeBookCardFields(cfg.fields);
    }
    if (typeof cfg.ageFormat === 'string' && VALID_BOOK_CARD_AGE_FORMATS.has(cfg.ageFormat)) {
      nextCfg.ageFormat = /** @type {import('../types/models.js').BookCardAgeFormat} */ (
        cfg.ageFormat
      );
    }
    if (typeof cfg.textAlign === 'string' && VALID_BOOK_CARD_TEXT_ALIGNS.has(cfg.textAlign)) {
      nextCfg.textAlign = /** @type {import('../types/models.js').BookCardTextAlign} */ (
        cfg.textAlign
      );
    }
    if (
      Array.isArray(cfg.suggestionHint) ||
      (typeof cfg.suggestionHint === 'string' &&
        VALID_BOOK_CARD_SUGGESTION_LEGACY.has(cfg.suggestionHint.trim().toLowerCase()))
    ) {
      nextCfg.suggestionHint = normalizeBookCardSuggestionHint(cfg.suggestionHint);
    }
    if (Object.keys(nextCfg).length > 0) {
      result[/** @type {import('../types/models.js').BookCardSectionKey} */ (sectionKey)] = nextCfg;
    }
  }
  return result;
}

/**
 * Resolves effective BookCoverCard display settings for a given section (or global defaults).
 *
 * @param {Partial<import('../types/models.js').AppSettings> | null | undefined} settings
 * @param {import('../types/models.js').BookCardSectionKey} [section]
 * @returns {{
 *   size: import('../types/models.js').BookCardSize,
 *   customWidth: number,
 *   infoPlacement: import('../types/models.js').BookCardInfoPlacement,
 *   cardFrame: import('../types/models.js').BookCardFrame,
 *   showCoverOverlays: boolean,
 *   fields: import('../types/models.js').BookCardMetaField[],
 *   ageFormat: import('../types/models.js').BookCardAgeFormat,
 *   textAlign: import('../types/models.js').BookCardTextAlign,
 *   suggestionHint: import('../types/models.js').BookCardSuggestionHintMode,
 *   aspectRatio: import('../types/models.js').CoverAspectRatio,
 *   coverCorners: import('../types/models.js').CoverCornerStyle,
 *   hasCustomOverride: boolean,
 * }}
 */
export function resolveBookCardDisplayConfig(settings, section) {
  const globalSize = normalizeBookCardSize(settings?.bookCardSize);
  const globalCustomWidth = normalizeBookCardCustomWidth(settings?.bookCardCustomWidth);
  const globalPlacement = normalizeBookCardInfoPlacement(settings?.bookCardInfoPlacement);
  const globalFrame = normalizeBookCardFrame(settings?.bookCardFrame);
  const globalOverlays = settings?.showBookCoverOverlays !== false;
  const globalFields = Array.isArray(settings?.bookCardFields)
    ? normalizeBookCardFields(settings.bookCardFields)
    : [...DEFAULT_BOOK_CARD_FIELDS];
  const globalAgeFormat = normalizeBookCardAgeFormat(settings?.bookCardAgeFormat);
  const globalTextAlign = normalizeBookCardTextAlign(settings?.bookCardTextAlign);
  const globalSuggestionHint = normalizeBookCardSuggestionHint(settings?.bookCardSuggestionHint);
  const globalAspectRatio = settings?.coverAspectRatio === 'square' ? 'square' : 'portrait';
  const globalCoverCorners = normalizeCoverCorners(settings?.coverCorners);

  const sectionOverride =
    section && settings?.bookCardSectionOverrides?.[section]
      ? settings.bookCardSectionOverrides[section]
      : undefined;

  return {
    size: sectionOverride?.size || globalSize,
    customWidth:
      sectionOverride?.customWidth !== undefined
        ? normalizeBookCardCustomWidth(sectionOverride.customWidth)
        : globalCustomWidth,
    infoPlacement: sectionOverride?.infoPlacement || globalPlacement,
    cardFrame: sectionOverride?.cardFrame || globalFrame,
    showCoverOverlays:
      typeof sectionOverride?.showCoverOverlays === 'boolean'
        ? sectionOverride.showCoverOverlays
        : globalOverlays,
    fields: Array.isArray(sectionOverride?.fields)
      ? normalizeBookCardFields(sectionOverride.fields)
      : globalFields,
    ageFormat: sectionOverride?.ageFormat
      ? normalizeBookCardAgeFormat(sectionOverride.ageFormat)
      : globalAgeFormat,
    textAlign: sectionOverride?.textAlign
      ? normalizeBookCardTextAlign(sectionOverride.textAlign)
      : globalTextAlign,
    suggestionHint:
      sectionOverride?.suggestionHint !== undefined
        ? normalizeBookCardSuggestionHint(sectionOverride.suggestionHint)
        : globalSuggestionHint,
    aspectRatio: sectionOverride?.aspectRatio || globalAspectRatio,
    coverCorners: sectionOverride?.coverCorners
      ? normalizeCoverCorners(sectionOverride.coverCorners)
      : globalCoverCorners,
    hasCustomOverride: Boolean(sectionOverride && Object.keys(sectionOverride).length > 0),
  };
}

/**
 * Default safe settings object used for new installations and settings migrations.
 * @returns {import('../types/models.js').AppSettings}
 */
export function createDefaultAppSettings() {
  return {
    language: 'en',
    searchLanguages: [],
    tasteCalibrationDefaultKeys: [],
    householdName: '',
    preferredBookTypes: [],
    onboarding: createDefaultOnboardingState({ status: 'completed', currentStep: 6 }),
    devModeUnlocked: false,
    showMiniWizards: true,
    theme: 'light',
    themePreset: 'bunko',
    bookDetailStyle: 'editorial',
    bookDetailCoverMode: 'large',
    bookDetailSectionStyle: 'flat',
    showBookDescription: true,
    bookViewMode: 'grid',
    bookCardSize: 'compact',
    bookCardCustomWidth: NUMERIC_BOUNDS.bookCardCustomWidthDefault,
    bookCardInfoPlacement: 'below',
    bookCardFrame: 'borderless',
    showBookCoverOverlays: true,
    coverBadgeStyle: 'white',
    coverBadgeTopScrim: 'none',
    coverBadgePlacement: 'inset',
    coverBadgeFlushShape: 'tab',
    showCoverBadgePill: true,
    showCoverBadgeBorder: true,
    coverBadgeKeepColor: true,
    showCoverOwners: false,
    coverBadgeConfig: createDefaultCoverBadgeConfig(),
    coverBadgePaletteVersion: COVER_BADGE_PALETTE_VERSION,
    bookCardFields: [...DEFAULT_BOOK_CARD_FIELDS],
    bookCardAgeFormat: 'full',
    bookCardTextAlign: 'left',
    bookCardSuggestionHint: [],
    bookCardSectionOverrides: {},
    sidebarArtworkMode: 'theme',
    sidebarArtworkId: 'books-reading-lamp',
    sidebarArtworkStyle: 'integrated',
    sidebarDividerStyle: 'laurel',
    onboardingLandingMode: 'compact',
    nativeAppStyle: true,
    translucentTopBar: true,
    topNavStyle: 'minimal',
    translucentBottomBar: true,
    bottomNavStyle: 'floating',
    bookCardShadow: 'subtle',
    notificationsEnabled: false,
    coverAspectRatio: 'portrait',
    coverCorners: 'sharp',
    dynamicCoverTint: true,
    dynamicCoverTintAccent: false,
    dynamicCoverTintStyle: 'circular',
    dynamicCoverTintBehavior: 'header',
    dynamicCoverTintMode: 'prominent',
    dynamicCoverTintCircularFade: 310,
    dynamicCoverTintLinearFade: 92,
    autoInferAgeRange: false,
    showPresetDecorations: true,
    presetCornerArtSize: 'sm',
    presetIllustrationPromptTemplate: DEFAULT_PRESET_ILLUSTRATION_PROMPT,
    presetAlertDaysBefore: NUMERIC_BOUNDS.presetAlertDaysBeforeDefault,
    presetAlertDaysAfter: NUMERIC_BOUNDS.presetAlertDaysAfterDefault,
    enableRotationHistoryInsights: true,
    showCoverUsageAdornos: true,
    enableStaleBookSpotlight: true,
    staleBookDays: NUMERIC_BOUNDS.staleBookDaysDefault,
    preferredScanMode: 'barcode',
    enabledMetadataProviders: ['google-books', 'open-library'],
    retainRawProviderPayloads: true,
    searchWhileTyping: false,
    autoLocalTagging: true,
    aiEnrichmentOptIn: false,
    aiAdapterId: 'local-rules',
    aiEndpointUrl: '',
    aiTimeoutMs: NUMERIC_BOUNDS.aiTimeoutDefaultMs,
    llmProvider: 'server-gemini',
    llmModel: 'gemini-4-hydrogen',
    llmCloudflareUrl: '',
    llmBaseUrl: '',
    llmApiKey: '',
    llmCustomPromptHint: '',
    llmPrompts: createDefaultLlmPrompts(),
    enabledGiftStores: ['bookshop', 'amazon'],
    amazonDomain: 'amazon.com',
    customGiftStoreName: '',
    customGiftStoreUrl: '',
    homeActiveRotationStyle: 'card',
    homeActiveRotationProgressStyle: 'line',
    matchingWeights: createDefaultMatchingWeights(),
    taggingRules: createDefaultTaggingRulesConfig(),
    discoverySettings: createDefaultDiscoverySettings(),
    syncEndpointUrl: '',
    syncAutoPush: true,
    sync24hCatchUp: true,
  };
}

const VALID_SIDEBAR_DIVIDER_STYLES = new Set([
  'line',
  'laurel',
  'folio',
  'japanese',
  'minimal',
  'random',
]);

/**
 * Normalizes persisted or user-selected sidebar divider styles.
 * @param {unknown} raw
 * @returns {import('../types/models.js').SidebarDividerStyle}
 */
export function normalizeSidebarDividerStyle(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (VALID_SIDEBAR_DIVIDER_STYLES.has(val)) {
    return /** @type {import('../types/models.js').SidebarDividerStyle} */ (val);
  }
  return 'laurel';
}

/**
 * Normalizes mobile top navigation bar style ('minimal' | 'classic').
 * @param {unknown} raw
 * @returns {import('../types/models.js').TopNavStyle}
 */
export function normalizeTopNavStyle(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'classic') return 'classic';
  return 'minimal';
}

/**
 * Normalizes mobile bottom navigation geometry ('floating' | 'full').
 * @param {unknown} raw
 * @returns {import('../types/models.js').BottomNavStyle}
 */
export function normalizeBottomNavStyle(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'full') return 'full';
  return 'floating';
}

/**
 * Normalizes book card shadow elevation preset ('none' | 'subtle' | 'elevated').
 * @param {unknown} raw
 * @returns {import('../types/models.js').BookCardShadowMode}
 */
export function normalizeBookCardShadow(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'none' || val === 'elevated' || val === 'subtle') {
    return /** @type {import('../types/models.js').BookCardShadowMode} */ (val);
  }
  return 'subtle';
}

/**
 * Normalizes Home active rotation card vs seamless presentation ('card' | 'seamless').
 * @param {unknown} raw
 * @returns {import('../types/models.js').HomeActiveRotationStyle}
 */
export function normalizeHomeActiveRotationStyle(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'seamless') return 'seamless';
  return 'card';
}

/**
 * Normalizes Home active rotation progress bar style ('line' | 'corner').
 * @param {unknown} raw
 * @returns {import('../types/models.js').HomeActiveRotationProgressStyle}
 */
export function normalizeHomeActiveRotationProgressStyle(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'corner') return 'corner';
  return 'line';
}

/** @type {import('../types/models.js').MatchingWeightsConfig} */
export const DEFAULT_MATCHING_WEIGHTS = Object.freeze({
  profile: Object.freeze({
    exactAge: 36,
    nearAge: 20,
    outOfAge: 4,
    readingStage: 18,
    favoriteTopicPerMatch: 14,
    favoriteTopicMax: 36,
    unreadBonus: 16,
    offCooldownBonus: 22,
    neverRotatedBonus: 12,
    cooldownPenalty: -25,
    lovedBonus: 8,
  }),
  similarity: Object.freeze({
    sharedAuthor: 26,
    sharedTag: 22,
    sharedTagMaxCount: 3,
    sameStage: 10,
    ageOverlap: 6,
    unreadBonus: 8,
    offCooldownBonus: 6,
    cooldownPenalty: -14,
    diversityPenalty: -8,
  }),
  rotation: Object.freeze({
    base: 20,
    exactAge: 32,
    nearAge: 16,
    outOfAgePenalty: -18,
    readingStage: 16,
    preferredTagPerMatch: 12,
    preferredTagMax: 30,
    objectiveFormatMatch: 26,
    objectiveFormatMismatch: -10,
    objectiveStageMatch: 14,
    objectiveKeywordPerHit: 16,
    objectiveKeywordMax: 36,
    offCooldownBonus: 14,
    neverRotatedBonus: 10,
    cooldownPenalty: -45,
    unreadBonus: 6,
    lovedBonus: 10,
    repeatedAuthorPenalty: -22,
    repeatedTagPenalty: -10,
  }),
});

/**
 * Returns a fresh deep copy of default matching weights.
 * @returns {import('../types/models.js').MatchingWeightsConfig}
 */
export function createDefaultMatchingWeights() {
  return {
    profile: { ...DEFAULT_MATCHING_WEIGHTS.profile },
    similarity: { ...DEFAULT_MATCHING_WEIGHTS.similarity },
    rotation: { ...DEFAULT_MATCHING_WEIGHTS.rotation },
  };
}

/**
 * @param {unknown} rawVal
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clampWeightNumber(rawVal, fallback, min, max) {
  if (rawVal === undefined || rawVal === null || rawVal === '') return fallback;
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Normalizes and bounds custom matching/similarity/rotation scoring weights.
 * @param {unknown} raw
 * @returns {import('../types/models.js').MatchingWeightsConfig}
 */
export function normalizeMatchingWeights(raw) {
  const defaults = DEFAULT_MATCHING_WEIGHTS;
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
  const p = src.profile && typeof src.profile === 'object' ? src.profile : {};
  const s = src.similarity && typeof src.similarity === 'object' ? src.similarity : {};
  const r = src.rotation && typeof src.rotation === 'object' ? src.rotation : {};

  return {
    profile: {
      exactAge: clampWeightNumber(p.exactAge, defaults.profile.exactAge, 0, 100),
      nearAge: clampWeightNumber(p.nearAge, defaults.profile.nearAge, 0, 100),
      outOfAge: clampWeightNumber(p.outOfAge, defaults.profile.outOfAge, -50, 50),
      readingStage: clampWeightNumber(p.readingStage, defaults.profile.readingStage, 0, 100),
      favoriteTopicPerMatch: clampWeightNumber(p.favoriteTopicPerMatch, defaults.profile.favoriteTopicPerMatch, 0, 50),
      favoriteTopicMax: clampWeightNumber(p.favoriteTopicMax, defaults.profile.favoriteTopicMax, 0, 150),
      unreadBonus: clampWeightNumber(p.unreadBonus, defaults.profile.unreadBonus, 0, 60),
      offCooldownBonus: clampWeightNumber(p.offCooldownBonus, defaults.profile.offCooldownBonus, 0, 60),
      neverRotatedBonus: clampWeightNumber(p.neverRotatedBonus, defaults.profile.neverRotatedBonus, 0, 60),
      cooldownPenalty: clampWeightNumber(p.cooldownPenalty, defaults.profile.cooldownPenalty, -120, 0),
      lovedBonus: clampWeightNumber(p.lovedBonus, defaults.profile.lovedBonus, 0, 60),
    },
    similarity: {
      sharedAuthor: clampWeightNumber(s.sharedAuthor, defaults.similarity.sharedAuthor, 0, 100),
      sharedTag: clampWeightNumber(s.sharedTag, defaults.similarity.sharedTag, 0, 100),
      sharedTagMaxCount: clampWeightNumber(s.sharedTagMaxCount, defaults.similarity.sharedTagMaxCount, 1, 8),
      sameStage: clampWeightNumber(s.sameStage, defaults.similarity.sameStage, 0, 60),
      ageOverlap: clampWeightNumber(s.ageOverlap, defaults.similarity.ageOverlap, 0, 60),
      unreadBonus: clampWeightNumber(s.unreadBonus, defaults.similarity.unreadBonus, 0, 60),
      offCooldownBonus: clampWeightNumber(s.offCooldownBonus, defaults.similarity.offCooldownBonus, 0, 60),
      cooldownPenalty: clampWeightNumber(s.cooldownPenalty, defaults.similarity.cooldownPenalty, -120, 0),
      diversityPenalty: clampWeightNumber(s.diversityPenalty, defaults.similarity.diversityPenalty, -60, 0),
    },
    rotation: {
      base: clampWeightNumber(r.base, defaults.rotation.base, 0, 100),
      exactAge: clampWeightNumber(r.exactAge, defaults.rotation.exactAge, 0, 100),
      nearAge: clampWeightNumber(r.nearAge, defaults.rotation.nearAge, 0, 100),
      outOfAgePenalty: clampWeightNumber(r.outOfAgePenalty, defaults.rotation.outOfAgePenalty, -100, 0),
      readingStage: clampWeightNumber(r.readingStage, defaults.rotation.readingStage, 0, 100),
      preferredTagPerMatch: clampWeightNumber(r.preferredTagPerMatch, defaults.rotation.preferredTagPerMatch, 0, 50),
      preferredTagMax: clampWeightNumber(r.preferredTagMax, defaults.rotation.preferredTagMax, 0, 150),
      objectiveFormatMatch: clampWeightNumber(r.objectiveFormatMatch, defaults.rotation.objectiveFormatMatch, 0, 100),
      objectiveFormatMismatch: clampWeightNumber(r.objectiveFormatMismatch, defaults.rotation.objectiveFormatMismatch, -100, 0),
      objectiveStageMatch: clampWeightNumber(r.objectiveStageMatch, defaults.rotation.objectiveStageMatch, 0, 60),
      objectiveKeywordPerHit: clampWeightNumber(r.objectiveKeywordPerHit, defaults.rotation.objectiveKeywordPerHit, 0, 50),
      objectiveKeywordMax: clampWeightNumber(r.objectiveKeywordMax, defaults.rotation.objectiveKeywordMax, 0, 150),
      offCooldownBonus: clampWeightNumber(r.offCooldownBonus, defaults.rotation.offCooldownBonus, 0, 60),
      neverRotatedBonus: clampWeightNumber(r.neverRotatedBonus, defaults.rotation.neverRotatedBonus, 0, 60),
      cooldownPenalty: clampWeightNumber(r.cooldownPenalty, defaults.rotation.cooldownPenalty, -150, 0),
      unreadBonus: clampWeightNumber(r.unreadBonus, defaults.rotation.unreadBonus, 0, 60),
      lovedBonus: clampWeightNumber(r.lovedBonus, defaults.rotation.lovedBonus, 0, 60),
      repeatedAuthorPenalty: clampWeightNumber(r.repeatedAuthorPenalty, defaults.rotation.repeatedAuthorPenalty, -100, 0),
      repeatedTagPenalty: clampWeightNumber(r.repeatedTagPenalty, defaults.rotation.repeatedTagPenalty, -80, 0),
    },
  };
}

/** @type {import('../types/models.js').TaggingRulesConfig} */
export const DEFAULT_TAGGING_RULES_CONFIG = Object.freeze({
  disabledBuiltInTags: /** @type {string[]} */ ([]),
  extraKeywordsByTag: /** @type {Record<string, string[]>} */ ({}),
  customRules: /** @type {import('../types/models.js').CustomTagRule[]} */ ([]),
  extraNoiseWords: /** @type {string[]} */ ([]),
});

/**
 * Returns a fresh copy of default tagging rules customization config.
 * @returns {import('../types/models.js').TaggingRulesConfig}
 */
export function createDefaultTaggingRulesConfig() {
  return {
    disabledBuiltInTags: [],
    extraKeywordsByTag: {},
    customRules: [],
    extraNoiseWords: [],
  };
}

/**
 * Sanitizes a list of tag rule keywords cleanly.
 * @param {unknown} rawList
 * @returns {string[]}
 */
function sanitizeKeywordList(rawList) {
  const arr = Array.isArray(rawList)
    ? rawList
    : typeof rawList === 'string'
      ? rawList.split(/[,\n]/)
      : [];
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const item of arr) {
    const clean = String(item || '').trim().toLowerCase().slice(0, 48);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 60) break;
  }
  return out;
}

/**
 * Normalizes a tag slug for custom/override rule keys (`a-z0-9-`, 2..24 chars).
 * @param {unknown} rawTag
 * @returns {string}
 */
function normalizeRuleTagSlug(rawTag) {
  return String(rawTag || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

/**
 * Normalizes user-customized local tagging rules config.
 * @param {unknown} raw
 * @returns {import('../types/models.js').TaggingRulesConfig}
 */
export function normalizeTaggingRulesConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultTaggingRulesConfig();
  }
  const src = /** @type {Record<string, any>} */ (raw);

  const disabledBuiltInTags = Array.isArray(src.disabledBuiltInTags)
    ? Array.from(
        new Set(
          src.disabledBuiltInTags
            .map((t) => normalizeRuleTagSlug(t))
            .filter(Boolean)
        )
      )
    : [];

  /** @type {Record<string, string[]>} */
  const extraKeywordsByTag = {};
  if (src.extraKeywordsByTag && typeof src.extraKeywordsByTag === 'object') {
    for (const [rawTag, rawKeywords] of Object.entries(src.extraKeywordsByTag)) {
      const slug = normalizeRuleTagSlug(rawTag);
      if (!slug) continue;
      const keywords = sanitizeKeywordList(rawKeywords);
      if (keywords.length > 0) {
        extraKeywordsByTag[slug] = keywords;
      }
    }
  }

  /** @type {import('../types/models.js').CustomTagRule[]} */
  const customRules = [];
  const seenCustom = new Set();
  if (Array.isArray(src.customRules)) {
    for (const item of src.customRules) {
      if (!item || typeof item !== 'object') continue;
      const slug = normalizeRuleTagSlug(item.tag);
      const keywords = sanitizeKeywordList(item.keywords);
      if (!slug || slug.length < 2 || keywords.length === 0 || seenCustom.has(slug)) continue;
      seenCustom.add(slug);
      customRules.push({ tag: slug, keywords });
      if (customRules.length >= 40) break;
    }
  }

  const extraNoiseWords = sanitizeKeywordList(src.extraNoiseWords);

  return {
    disabledBuiltInTags,
    extraKeywordsByTag,
    customRules,
    extraNoiseWords,
  };
}

/** @type {Readonly<import('../types/models.js').HomeHubImageAspectMap>} */
export const DEFAULT_HOME_HUB_IMAGE_ASPECT = Object.freeze({
  author: '4:3',
  illustrator: '4:3',
  character: 'circle',
  series: 'circle',
});

/** @type {import('../types/models.js').DiscoverySettings} */
export const DEFAULT_DISCOVERY_SETTINGS = Object.freeze({
  candidatePoolSize: NUMERIC_BOUNDS.discoveryPoolSizeDefault,
  embeddingEngine: 'gemini-with-fallback',
  useFlashQueryExpansion: true,
  autoSaveQueriedAsSuggestions: true,
  recencyPreference: 'modern',
  refreshIntervalHours: 24,
  filterHomeHubsByAge: false,
  homeHubClickScope: 'all-books',
  homeHubImageAspect: DEFAULT_HOME_HUB_IMAGE_ASPECT,
  pinnedShelfKeys: /** @type {string[]} */ ([]),
  disabledShelfKeys: /** @type {string[]} */ ([]),
});

/**
 * Returns a fresh copy of default discovery settings.
 * @returns {import('../types/models.js').DiscoverySettings}
 */
export function createDefaultDiscoverySettings() {
  return {
    ...DEFAULT_DISCOVERY_SETTINGS,
    homeHubImageAspect: { ...DEFAULT_HOME_HUB_IMAGE_ASPECT },
    pinnedShelfKeys: [],
    disabledShelfKeys: [],
  };
}

const VALID_EMBEDDING_ENGINES = new Set([
  'gemini-with-fallback',
  'local-tfidf',
  'transformers-browser',
]);

const VALID_RECENCY_PREFERENCES = new Set([
  'modern',
  'balanced',
  'include-classics',
]);

/**
 * Normalizes discovery pool size, embedding engine, recency preference, cadence, and shelf pin/hide rules.
 * @param {unknown} raw
 * @returns {import('../types/models.js').DiscoverySettings}
 */
export function normalizeDiscoverySettings(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultDiscoverySettings();
  }
  const src = /** @type {Record<string, any>} */ (raw);
  const parsedPool = Number(src.candidatePoolSize);
  const candidatePoolSize = Number.isFinite(parsedPool)
    ? Math.max(
        NUMERIC_BOUNDS.discoveryPoolSizeMin,
        Math.min(NUMERIC_BOUNDS.discoveryPoolSizeMax, Math.round(parsedPool))
      )
    : DEFAULT_DISCOVERY_SETTINGS.candidatePoolSize;

  const rawEngine = String(src.embeddingEngine || '').trim().toLowerCase();
  const embeddingEngine = VALID_EMBEDDING_ENGINES.has(rawEngine)
    ? /** @type {import('../types/models.js').DiscoveryEmbeddingEngine} */ (rawEngine)
    : DEFAULT_DISCOVERY_SETTINGS.embeddingEngine;

  const rawRecency = String(src.recencyPreference || '').trim().toLowerCase();
  const recencyPreference = VALID_RECENCY_PREFERENCES.has(rawRecency)
    ? /** @type {import('../types/models.js').DiscoveryRecencyPreference} */ (rawRecency)
    : DEFAULT_DISCOVERY_SETTINGS.recencyPreference;

  const parsedInterval = Number(src.refreshIntervalHours);
  const refreshIntervalHours = Number.isFinite(parsedInterval)
    ? parsedInterval < 0
      ? -1
      : Math.max(0, Math.min(168, Math.round(parsedInterval)))
    : DEFAULT_DISCOVERY_SETTINGS.refreshIntervalHours;

  const rawHubClickScope = String(src.homeHubClickScope || '').trim().toLowerCase();
  /** @type {import('../types/models.js').HomeHubClickScope} */
  const homeHubClickScope =
    rawHubClickScope === 'target-age-only' ? 'target-age-only' : 'all-books';

  const sanitizeShelfKeys = (/** @type {unknown} */ val) =>
    Array.isArray(val)
      ? Array.from(
          new Set(
            val
              .map((k) => String(k || '').trim().slice(0, 80))
              .filter(Boolean)
          )
        ).slice(0, 50)
      : [];

  const validAspects = new Set(['circle', 'square', '4:3', '3:4', '2:3']);
  const rawAspect =
    src.homeHubImageAspect && typeof src.homeHubImageAspect === 'object'
      ? /** @type {Record<string, unknown>} */ (src.homeHubImageAspect)
      : {};
  const pickAspect = (
    /** @type {keyof import('../types/models.js').HomeHubImageAspectMap} */ key
  ) => {
    const val = String(rawAspect[key] || '').trim().toLowerCase();
    return /** @type {import('../types/models.js').HomeHubImageAspect} */ (
      validAspects.has(val) ? val : DEFAULT_HOME_HUB_IMAGE_ASPECT[key]
    );
  };
  /** @type {import('../types/models.js').HomeHubImageAspectMap} */
  const homeHubImageAspect = {
    author: pickAspect('author'),
    illustrator: pickAspect('illustrator'),
    character: pickAspect('character'),
    series: pickAspect('series'),
  };

  return {
    candidatePoolSize,
    embeddingEngine,
    useFlashQueryExpansion: src.useFlashQueryExpansion !== false,
    autoSaveQueriedAsSuggestions: src.autoSaveQueriedAsSuggestions !== false,
    recencyPreference,
    refreshIntervalHours,
    filterHomeHubsByAge:
      typeof src.filterHomeHubsByAge === 'boolean'
        ? src.filterHomeHubsByAge
        : DEFAULT_DISCOVERY_SETTINGS.filterHomeHubsByAge,
    homeHubClickScope,
    homeHubImageAspect,
    pinnedShelfKeys: sanitizeShelfKeys(src.pinnedShelfKeys),
    disabledShelfKeys: sanitizeShelfKeys(src.disabledShelfKeys),
  };
}


