/**
 * @fileoverview Client editorial configuration loader & normalizer (`public/data/client_config.json`).
 * Loads featured characters, creators, series, shelf definitions, and hidden tags safely with
 * offline localStorage caching and resilient image URL sanitization.
 */

const CLIENT_CONFIG_STORAGE_KEY = 'lr_client_config_cache_v1';

/**
 * Resolves the hosted `data/client_config.json` path respecting Vite `BASE_URL`.
 * @returns {string}
 */
export function getDefaultClientConfigJsonPath() {
  try {
    const envBase =
      typeof import.meta !== 'undefined' &&
      /** @type {any} */ (import.meta).env &&
      typeof (/** @type {any} */ (import.meta).env.BASE_URL) === 'string'
        ? String(/** @type {any} */ (import.meta).env.BASE_URL)
        : './';
    if (!envBase || envBase === './') return './data/client_config.json';
    const cleanBase = envBase.endsWith('/') ? envBase : `${envBase}/`;
    return `${cleanBase}data/client_config.json`;
  } catch (_) {
    return './data/client_config.json';
  }
}

/**
 * Returns a clean empty `ClientConfig` structure.
 * @returns {import('../../types/models.js').ClientConfig}
 */
export function createEmptyClientConfig() {
  return {
    schema_version: 1,
    featured_characters: [],
    featured_creators: [],
    series: [],
    shelves: [],
    hidden_tags: [],
    similarity_presets: [],
  };
}

/**
 * Sanitizes an editorial image URL for characters/creators/series.
 * Filters out non-image Wiki HTML pages (e.g. `commons.wikimedia.org/wiki/File:...`)
 * and normalizes relative `images/...` paths safely.
 *
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function sanitizeClientConfigImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;

  // Reject HTML wiki wrapper pages that are not direct image binaries
  if (
    /^https?:\/\/[^/]*wik(imedia|ipedia)\.org\/wiki\/File:/i.test(trimmed)
  ) {
    return null;
  }

  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  // Relative asset path inside public/data/ or public/
  let cleanBase = './';
  try {
    const envBase =
      typeof import.meta !== 'undefined' &&
      /** @type {any} */ (import.meta).env &&
      typeof (/** @type {any} */ (import.meta).env.BASE_URL) === 'string'
        ? String(/** @type {any} */ (import.meta).env.BASE_URL)
        : './';
    cleanBase = envBase.endsWith('/') ? envBase : `${envBase}/`;
  } catch (_) {
    cleanBase = './';
  }
  return `${cleanBase}${trimmed.replace(/^\.\//, '')}`;
}

/**
 * Normalizes a string array cleanly without empties or duplicates.
 * @param {unknown} raw
 * @returns {string[]}
 */
function normalizeStringArray(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const item of raw) {
    const val = typeof item === 'string' ? item.trim() : '';
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

/**
 * Parses and normalizes a raw `client_config.json` payload (string or parsed object).
 * @param {unknown} rawPayload
 * @returns {import('../../types/models.js').ClientConfig}
 */
export function parseClientConfigPayload(rawPayload) {
  const empty = createEmptyClientConfig();
  if (!rawPayload) return empty;
  const parsed =
    typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
  if (!parsed || typeof parsed !== 'object') {
    return empty;
  }
  const src = /** @type {Record<string, any>} */ (parsed);

  const featured_characters = Array.isArray(src.featured_characters)
    ? src.featured_characters
        .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          id: String(c.id || c.name).trim(),
          name: String(c.name).trim(),
          aliases: normalizeStringArray(c.aliases),
          match_terms: normalizeStringArray(c.match_terms),
          creator_ids: normalizeStringArray(c.creator_ids),
          tags: normalizeStringArray(c.tags),
          image_url: sanitizeClientConfigImageUrl(c.image_url),
          note: typeof c.note === 'string' && c.note.trim() ? c.note.trim() : null,
        }))
    : [];

  const featured_creators = Array.isArray(src.featured_creators)
    ? src.featured_creators
        .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          id: String(c.id || c.name).trim(),
          name: String(c.name).trim(),
          aliases: normalizeStringArray(c.aliases),
          roles: normalizeStringArray(c.roles).map((r) => r.toLowerCase()),
          tags: normalizeStringArray(c.tags),
          image_url: sanitizeClientConfigImageUrl(c.image_url),
          note: typeof c.note === 'string' && c.note.trim() ? c.note.trim() : null,
        }))
    : [];

  const series = Array.isArray(src.series)
    ? src.series
        .filter((s) => s && typeof s === 'object' && typeof s.name === 'string' && s.name.trim())
        .map((s) => ({
          id: String(s.id || s.name).trim(),
          name: String(s.name).trim(),
          aliases: normalizeStringArray(s.aliases),
          match_terms: normalizeStringArray(s.match_terms),
          book_keys: normalizeStringArray(s.book_keys),
          image_url: sanitizeClientConfigImageUrl(s.image_url),
          note: typeof s.note === 'string' && s.note.trim() ? s.note.trim() : null,
        }))
    : [];

  const shelves = Array.isArray(src.shelves)
    ? src.shelves
        .filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && s.id.trim())
        .map((s) => /** @type {import('../../types/models.js').ClientConfigShelfRule} */ ({
          ...s,
          id: String(s.id).trim(),
          kind: String(s.kind || 'filter').trim(),
          title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : String(s.id).trim(),
          subtitle: typeof s.subtitle === 'string' && s.subtitle.trim() ? s.subtitle.trim() : null,
          title_template:
            typeof s.title_template === 'string' && s.title_template.trim()
              ? s.title_template.trim()
              : null,
          badge: typeof s.badge === 'string' && s.badge.trim() ? s.badge.trim() : null,
          ownership: s.ownership || 'any',
          max_items:
            typeof s.max_items === 'number' && Number.isFinite(s.max_items) && s.max_items > 0
              ? Math.trunc(s.max_items)
              : 12,
          default_priority:
            typeof s.default_priority === 'number' && Number.isFinite(s.default_priority)
              ? s.default_priority
              : 50,
          default_pinned: Boolean(s.default_pinned),
          default_hidden: Boolean(s.default_hidden),
          include_tags_any: normalizeStringArray(s.include_tags_any),
          include_tags_all: normalizeStringArray(s.include_tags_all),
          exclude_tags: normalizeStringArray(s.exclude_tags),
          categories_any: normalizeStringArray(s.categories_any),
          languages: normalizeStringArray(s.languages),
          book_keys: normalizeStringArray(s.book_keys),
          fallback_seed_book_keys: normalizeStringArray(s.fallback_seed_book_keys),
        }))
    : [];

  const hidden_tags = normalizeStringArray(src.hidden_tags).map((t) => t.toLowerCase());
  const similarity_presets = Array.isArray(src.similarity_presets)
    ? src.similarity_presets
        .filter((p) => p && typeof p === 'object' && typeof p.id === 'string')
        .map((p) => ({
          id: String(p.id).trim(),
          label: String(p.label || p.id).trim(),
          description: String(p.description || '').trim(),
        }))
    : [];

  return {
    schema_version: Number(src.schema_version) || 1,
    featured_characters,
    featured_creators,
    series,
    shelves,
    hidden_tags,
    similarity_presets,
  };
}

/**
 * Reads cached `ClientConfig` synchronously from localStorage when available.
 * @returns {import('../../types/models.js').ClientConfig | null}
 */
export function readCachedClientConfig() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLIENT_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    return parseClientConfigPayload(raw);
  } catch (_) {
    return null;
  }
}

/**
 * Loads `public/data/client_config.json` (or injected `configData`) with safe offline caching.
 *
 * @param {{
 *   url?: string,
 *   forceRefresh?: boolean,
 *   fetcher?: typeof fetch,
 *   configData?: unknown
 * }} [options]
 * @returns {Promise<{ config: import('../../types/models.js').ClientConfig, source: 'fetched' | 'cache' | 'empty' }>}
 */
export async function loadClientConfig(options = {}) {
  if (options.configData !== undefined) {
    const config = parseClientConfigPayload(options.configData);
    return { config, source: 'fetched' };
  }

  const cached = !options.forceRefresh ? readCachedClientConfig() : null;
  const fetchImpl = options.fetcher || (typeof fetch === 'function' ? fetch : null);
  const targetUrl = options.url || getDefaultClientConfigJsonPath();

  if (fetchImpl && targetUrl) {
    try {
      const response = await fetchImpl(targetUrl, {
        cache: options.forceRefresh ? 'reload' : 'no-cache',
      });
      if (response.ok) {
        const text = await response.text();
        const config = parseClientConfigPayload(text);
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(CLIENT_CONFIG_STORAGE_KEY, JSON.stringify(config));
          }
        } catch (_) {
          // ignore quota errors for client config cache
        }
        return { config, source: 'fetched' };
      }
    } catch (_) {
      // fall back to cached config offline
    }
  }

  if (cached) {
    return { config: cached, source: 'cache' };
  }
  return { config: createEmptyClientConfig(), source: 'empty' };
}
