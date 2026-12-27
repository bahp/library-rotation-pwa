/**
 * @fileoverview Centralized color palettes and 4-corner book cover overlay badge taxonomy.
 * Restrained Dark Academia & Antique Paper palettes aligned across both Light & Dark themes.
 */

/**
 * Profile and owner avatar solid badge classes.
 * @type {Record<string, string>}
 */
export const AVATAR_TONES = Object.freeze({
  teal: 'bg-reader-teal text-reader-teal-fg',
  amber: 'bg-reader-amber text-reader-amber-fg',
  indigo: 'bg-reader-indigo text-reader-indigo-fg',
  rose: 'bg-reader-rose text-reader-rose-fg',
  emerald: 'bg-reader-emerald text-reader-emerald-fg',
});

/**
 * Selected topic/chip pill classes keyed by reader avatar tone so per-reader tags reflect their profile color.
 * @type {Record<string, string>}
 */
export const AVATAR_TONE_PILL_STYLES = Object.freeze({
  teal: 'lr-reader-pill-teal shadow-2xs',
  amber: 'lr-reader-pill-amber shadow-2xs',
  indigo: 'lr-reader-pill-indigo shadow-2xs',
  rose: 'lr-reader-pill-rose shadow-2xs',
  emerald: 'lr-reader-pill-emerald shadow-2xs',
});

/**
 * Border-only reader selector pill classes keyed by avatar tone (neutral paper interior + profile-colored border).
 * @type {Record<string, string>}
 */
export const AVATAR_TONE_BORDER_STYLES = Object.freeze({
  teal: 'bg-surface text-ink border-2 border-reader-teal shadow-2xs',
  amber: 'bg-surface text-ink border-2 border-reader-amber shadow-2xs',
  indigo: 'bg-surface text-ink border-2 border-reader-indigo shadow-2xs',
  rose: 'bg-surface text-ink border-2 border-reader-rose shadow-2xs',
  emerald: 'bg-surface text-ink border-2 border-reader-emerald shadow-2xs',
});

/**
 * Soft reader-tinted pill classes keyed by avatar tone (soft tinted background + matching border).
 * @type {Record<string, string>}
 */
export const AVATAR_TONE_SOFT_STYLES = Object.freeze({
  teal: 'lr-reader-soft-teal border-2 shadow-2xs',
  amber: 'lr-reader-soft-amber border-2 shadow-2xs',
  indigo: 'lr-reader-soft-indigo border-2 shadow-2xs',
  rose: 'lr-reader-soft-rose border-2 shadow-2xs',
  emerald: 'lr-reader-soft-emerald border-2 shadow-2xs',
});

/**
 * Icon/check text color classes keyed by reader avatar tone to pair with `AVATAR_TONE_BORDER_STYLES`.
 * @type {Record<string, string>}
 */
export const AVATAR_TONE_TEXT_STYLES = Object.freeze({
  teal: 'text-reader-teal',
  amber: 'text-reader-amber',
  indigo: 'text-reader-indigo',
  rose: 'text-reader-rose',
  emerald: 'text-reader-emerald',
});

/**
 * Profile and owner avatar adaptive light/dark classes.
 * @type {Record<string, string>}
 */
export const AVATAR_TONE_CLASSES = AVATAR_TONES;

/**
 * Selectable profile avatar tone swatches for Add/Edit Reader Profile forms.
 */
export const PROFILE_AVATAR_TONE_OPTIONS = Object.freeze([
  { id: 'teal', label: 'Forest Leaf', swatch: 'bg-reader-teal' },
  { id: 'amber', label: 'Antique Brass', swatch: 'bg-reader-amber' },
  { id: 'indigo', label: 'Slate Ink', swatch: 'bg-reader-indigo' },
  { id: 'rose', label: 'Pressed Rose', swatch: 'bg-reader-rose' },
  { id: 'emerald', label: 'Dried Sage', swatch: 'bg-reader-emerald' },
]);

/**
 * Keyed cloth-bound spine palettes used by `renderBookCover` when a book has no external cover image.
 * @type {Record<string, { bg: string, spine: string, text: string }>}
 */
export const BOOK_SPINE_PALETTES_BY_KEY = Object.freeze({
  teal: {
    bg: 'bg-spine-teal',
    spine: 'bg-spine-teal-edge/65',
    text: 'text-spine-teal-fg',
  },
  indigo: {
    bg: 'bg-spine-indigo',
    spine: 'bg-spine-indigo-edge/65',
    text: 'text-spine-indigo-fg',
  },
  amber: {
    bg: 'bg-spine-amber',
    spine: 'bg-spine-amber-edge/60',
    text: 'text-spine-amber-fg',
  },
  rose: {
    bg: 'bg-spine-rose',
    spine: 'bg-spine-rose-edge/60',
    text: 'text-spine-rose-fg',
  },
  emerald: {
    bg: 'bg-spine-emerald',
    spine: 'bg-spine-emerald-edge/60',
    text: 'text-spine-emerald-fg',
  },
});

export const BOOK_SPINE_PALETTES = Object.freeze(Object.values(BOOK_SPINE_PALETTES_BY_KEY));

/**
 * Canonical 4-slot cover overlay layout definition.
 */
export const COVER_BADGE_SLOTS = Object.freeze({
  catalogState: {
    slot: 'catalog-state',
    corner: 'top-left',
    exclusive: true,
    positionClass: 'pointer-events-none absolute top-1.5 left-1.5 z-20',
  },
  affection: {
    slot: 'affection',
    corner: 'top-right',
    exclusive: false,
    positionClass: 'pointer-events-none absolute top-1.5 right-1.5 z-20',
  },
  rotationState: {
    slot: 'rotation-state',
    corner: 'bottom-left',
    exclusive: true,
    positionClass: 'pointer-events-none absolute bottom-1.5 left-1.5 z-20',
  },
  owners: {
    slot: 'owners',
    corner: 'bottom-right',
    exclusive: false,
    positionClass: 'pointer-events-none absolute bottom-1.5 right-1.5 z-20',
  },
});

/**
 * Visual styling map for top-left catalog/condition exception badges.
 */
export const COVER_CATALOG_BADGE_STYLES = Object.freeze({
  wishlist:
    'bg-surface-elevated/95 text-ink border border-accent/60',
  libraryLoan:
    'bg-surface/95 text-ink border border-edge',
  saved:
    'bg-surface-subtle/95 text-ink border border-secondary/60',
  torn: 'bg-accent/95 text-accent-fg border border-accent',
  damaged: 'bg-danger-solid/95 text-danger-solid-fg border border-danger-solid',
});

/**
 * Visual styling map for mutually-exclusive bottom-left rotation status adornos (`data-cover-adorno`).
 */
export const COVER_ROTATION_ADORNO_STYLES = Object.freeze({
  'shelf-read': {
    icon: 'check',
    pillClass:
      'bg-primary/95 text-primary-fg border-edge/60',
  },
  'stale-unread': {
    icon: 'clock',
    pillClass:
      'bg-accent/95 text-accent-fg border-edge/50',
  },
  'on-shelf': {
    icon: 'library',
    pillClass:
      'bg-surface/95 text-ink border-edge',
  },
  cooldown: {
    icon: 'clock',
    pillClass:
      'bg-surface-elevated/95 text-accent border-accent/45',
  },
  'never-rotated': {
    icon: 'sparkles',
    pillClass:
      'bg-surface/95 text-primary border-primary/40',
  },
  'read-history': {
    icon: 'check',
    pillClass:
      'bg-surface/95 text-ink-secondary border-edge',
  },
});

/**
 * Ordered list of all configurable cover status badge keys matching the status legend.
 */
export const COVER_BADGE_KEYS = Object.freeze([
  'wishlist',
  'loan',
  'owned',
  'torn',
  'broken',
  'loved',
  'picked',
  'on-shelf',
  'read',
  'stale-unread',
  'cooldown',
  'never-rotated',
]);

/**
 * Selectable badge corners on a book cover.
 */
export const COVER_BADGE_POSITIONS = Object.freeze([
  { id: 'top-left', label: 'Top-left' },
  { id: 'top-right', label: 'Top-right' },
  { id: 'bottom-left', label: 'Bottom-left' },
  { id: 'bottom-right', label: 'Bottom-right' },
]);

/**
 * Selectable badge display modes.
 */
export const COVER_BADGE_DISPLAY_MODES = Object.freeze([
  { id: 'both', label: 'Icon & text' },
  { id: 'icon', label: 'Icon only' },
  { id: 'text', label: 'Text only' },
]);

/**
 * Curated icons offered inside the cover badge icon picker.
 */
export const COVER_BADGE_ICON_OPTIONS = Object.freeze([
  'bookmarkFilled',
  'bookmark',
  'bookmarkStar',
  'wishlist',
  'arrowLeftRight',
  'homeFilled',
  'home',
  'alertTriangle',
  'heartBroken',
  'heartFilled',
  'hand',
  'library',
  'bookOpen',
  'checkCircle',
  'check',
  'archive',
  'timer',
  'clock',
  'sparkles',
  'starFilled',
  'tag',
  'award',
]);

/**
 * Quick color swatches for cover badges (warm Bunko editorial palette anchored to #B63D2B).
 */
export const COVER_BADGE_COLOR_SWATCHES = Object.freeze([
  { id: 'vermilion', label: 'Bunko Vermilion', hex: '#B63D2B' },
  { id: 'cinnabar', label: 'Deep Cinnabar', hex: '#9E2F23' },
  { id: 'sienna', label: 'Burnt Sienna', hex: '#C46A34' },
  { id: 'ochre', label: 'Ochre Brass', hex: '#C78932' },
  { id: 'plum', label: 'Warm Plum', hex: '#7D4E57' },
  { id: 'wisteria', label: 'Dusk Wisteria', hex: '#665B7A' },
  { id: 'indigo', label: 'Indigo Ink', hex: '#43566B' },
  { id: 'slate', label: 'Slate Ink', hex: '#3D5B6E' },
  { id: 'verdigris', label: 'Deep Verdigris', hex: '#2E6B6B' },
  { id: 'sage', label: 'Pine Sage', hex: '#3E6E58' },
  { id: 'pine', label: 'Bunko Pine', hex: '#25423A' },
  { id: 'sepia', label: 'Warm Sepia', hex: '#7D6E60' },
]);

/**
 * Default visual configuration for all 12 cover status badges.
 * Anchored to the currently-reading heart vermilion (#B63D2B) and Bunko editorial inks.
 */
export const DEFAULT_COVER_BADGE_CONFIG = Object.freeze({
  wishlist: Object.freeze({
    enabled: true,
    icon: 'bookmarkFilled',
    color: '#7D4E57',
    label: 'Wishlist',
    position: 'top-left',
    display: 'both',
    description: 'A book you want to find or buy.',
  }),
  loan: Object.freeze({
    enabled: false,
    icon: 'arrowLeftRight',
    color: '#3D5B6E',
    label: 'Loan',
    position: 'top-left',
    display: 'both',
    description: 'Borrowed from a library or lent out.',
  }),
  owned: Object.freeze({
    enabled: true,
    icon: 'homeFilled',
    color: '#C78932',
    label: 'Owned',
    position: 'top-left',
    display: 'icon',
    description: 'In your household collection at home.',
  }),
  torn: Object.freeze({
    enabled: false,
    icon: 'alertTriangle',
    color: '#C46A34',
    label: 'Torn',
    position: 'top-left',
    display: 'both',
    description: 'Damaged or torn pages needing care.',
  }),
  broken: Object.freeze({
    enabled: false,
    icon: 'heartBroken',
    color: '#9E2F23',
    label: 'Broken',
    position: 'top-left',
    display: 'both',
    description: 'More serious cover or spine damage.',
  }),
  loved: Object.freeze({
    enabled: true,
    icon: 'heartFilled',
    color: '#B63D2B',
    label: 'Loved',
    position: 'top-right',
    display: 'icon',
    description: 'A cherished favorite with gentle rotation boost.',
  }),
  picked: Object.freeze({
    enabled: false,
    icon: 'hand',
    color: '#3E6E58',
    label: 'Picked',
    position: 'bottom-left',
    display: 'both',
    description: 'Currently picked from the shelf to read.',
  }),
  'on-shelf': Object.freeze({
    enabled: false,
    icon: 'library',
    color: '#43566B',
    label: 'On Shelf',
    position: 'bottom-left',
    display: 'both',
    description: 'Featured in the current active rotation.',
  }),
  read: Object.freeze({
    enabled: false,
    icon: 'checkCircle',
    color: '#25423A',
    label: 'Read',
    position: 'bottom-left',
    display: 'both',
    description: 'Completed this cycle or in reader history.',
  }),
  'stale-unread': Object.freeze({
    enabled: false,
    icon: 'archive',
    color: '#7D6E60',
    label: 'Stale Shelf',
    position: 'bottom-left',
    display: 'both',
    description: 'Sitting unread on an active shelf for a while.',
  }),
  cooldown: Object.freeze({
    enabled: false,
    icon: 'timer',
    color: '#665B7A',
    label: 'Cooldown',
    position: 'bottom-left',
    display: 'both',
    description: 'Temporarily resting between rotations.',
  }),
  'never-rotated': Object.freeze({
    enabled: false,
    icon: 'sparkles',
    color: '#2E6B6B',
    label: 'New',
    position: 'bottom-left',
    display: 'both',
    description: 'Recently added or never rotated yet.',
  }),
});

/**
 * Helper to clone default cover badge configuration safely.
 * @returns {Record<string, { enabled: boolean, icon: string, color: string, label: string, position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', display: 'icon' | 'text' | 'both' }>}
 */
export function createDefaultCoverBadgeConfig() {
  /** @type {Record<string, any>} */
  const defaultsMap = DEFAULT_COVER_BADGE_CONFIG;
  /** @type {Record<string, { enabled: boolean, icon: string, color: string, label: string, position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', display: 'icon' | 'text' | 'both' }>} */
  const out = {};
  for (const key of COVER_BADGE_KEYS) {
    const def = defaultsMap[key];
    out[key] = {
      enabled: def.enabled,
      icon: def.icon,
      color: def.color,
      label: def.label,
      position: def.position,
      display: def.display,
    };
  }
  return out;
}

/**
 * Normalizes global cover badge surface style ('white' | 'tinted' | 'solid' | 'overlay').
 * @param {unknown} raw
 * @returns {'white' | 'tinted' | 'solid' | 'overlay'}
 */
export function normalizeCoverBadgeStyle(raw) {
  if (raw === 'tinted') return 'tinted';
  if (raw === 'solid') return 'solid';
  if (raw === 'overlay') return 'overlay';
  return 'white';
}

/**
 * Normalizes optional dark gradient scrim behind top cover badges ('none' | 'corners' | 'top').
 * @param {unknown} raw
 * @returns {'none' | 'corners' | 'top'}
 */
export function normalizeCoverBadgeTopScrim(raw) {
  if (raw === 'corners') return 'corners';
  if (raw === 'top') return 'top';
  return 'none';
}

/**
 * Normalizes global cover badge placement ('inset' | 'flush').
 * @param {unknown} raw
 * @returns {'inset' | 'flush'}
 */
export function normalizeCoverBadgePlacement(raw) {
  return raw === 'flush' ? 'flush' : 'inset';
}

/**
 * Normalizes flush-to-edge cover badge shape ('tab' | 'round').
 * @param {unknown} raw
 * @returns {'tab' | 'round'}
 */
export function normalizeCoverBadgeFlushShape(raw) {
  return raw === 'round' ? 'round' : 'tab';
}

/**
 * Schema version for built-in cover badge default colors.
 * Bump only when updating built-in defaults so older persisted states migrate once
 * without overriding intentional custom color choices afterwards.
 */
export const COVER_BADGE_PALETTE_VERSION = 4;

const LEGACY_BADGE_DEFAULT_COLORS = new Set([
  // v1 bright/neon defaults & swatches (including Tailwind rose-600 #e11d48 = rgb(225, 29, 72))
  '#e11d48', '#f43f5e', '#be123c', '#ec4899', '#db2777',
  '#7c3aed', '#8b5cf6', '#9333ea', '#a855f7',
  '#0284c7', '#0ea5e9', '#2563eb', '#3b82f6', '#0891b2', '#06b6d4',
  '#16a34a', '#22c55e', '#15803d', '#10b981', '#059669',
  '#d97706', '#f59e0b', '#ea580c', '#f97316', '#dc2626', '#ef4444',
  '#64748b', '#475569', '#6b7280', '#94a3b8',
  // v2 muted/wine defaults & swatches
  '#856594', '#7d6e9b', '#5a829c', '#5a7499', '#528a8d',
  '#5b8a6b', '#4b7a63', '#b88b4a', '#c27652', '#7a3d3f',
  '#663338', '#7a7d82', '#8c4a4f', '#a35254', '#9e5a63',
  '#b85c67', '#c05660', '#d16b74', '#9b4a52', '#6b4c57',
]);

/** @type {Record<string, string>} */
const LEGACY_BADGE_DEFAULT_ICONS = {
  wishlist: 'bookmarkStar',
  owned: 'home',
};

const VALID_BADGE_POSITIONS = new Set(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
const VALID_BADGE_DISPLAY = new Set(['icon', 'text', 'both']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Normalizes partial persisted cover badge overrides onto the full default config map.
 * When `paletteVersion < COVER_BADGE_PALETTE_VERSION`, older built-in default hex colors
 * and icons are migrated once while keeping any custom user-picked values.
 * @param {unknown} raw
 * @param {number} [paletteVersion]
 * @returns {Record<string, { enabled: boolean, icon: string, color: string, label: string, position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', display: 'icon' | 'text' | 'both' }>}
 */
export function normalizeCoverBadgeConfig(raw, paletteVersion = COVER_BADGE_PALETTE_VERSION) {
  const defaults = createDefaultCoverBadgeConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const shouldMigratePalette =
    !Number.isFinite(Number(paletteVersion)) || Number(paletteVersion) < COVER_BADGE_PALETTE_VERSION;
  const rawRecord = /** @type {Record<string, any>} */ (raw);
  for (const key of COVER_BADGE_KEYS) {
    const entry = rawRecord[key];
    if (!entry || typeof entry !== 'object') continue;
    const def = defaults[key];
    const normalizedHex =
      typeof entry.color === 'string' && HEX_COLOR_RE.test(entry.color.trim())
        ? entry.color.trim().toLowerCase()
        : null;
    const resolvedColor =
      !normalizedHex || (shouldMigratePalette && LEGACY_BADGE_DEFAULT_COLORS.has(normalizedHex))
        ? def.color
        : normalizedHex;
    const rawIcon = typeof entry.icon === 'string' && entry.icon.trim() ? entry.icon.trim() : null;
    const resolvedIcon =
      !rawIcon || (shouldMigratePalette && LEGACY_BADGE_DEFAULT_ICONS[key] === rawIcon)
        ? def.icon
        : rawIcon;
    defaults[key] = {
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : def.enabled,
      icon: resolvedIcon,
      color: resolvedColor,
      label:
        typeof entry.label === 'string' && entry.label.trim()
          ? entry.label.trim().slice(0, 24)
          : def.label,
      position: VALID_BADGE_POSITIONS.has(entry.position) ? entry.position : def.position,
      display: VALID_BADGE_DISPLAY.has(entry.display) ? entry.display : def.display,
    };
  }
  return defaults;
}

