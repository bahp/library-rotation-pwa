/**
 * @fileoverview Versioned IndexedDB schema (`DB_VERSION = 5`),
 * catalog normalization helpers, and read-time field override overlay utilities.
 */

import {
  createId,
  normalizeIsbn,
  normalizeBookLanguage,
  normalizeBookSubjectList,
  normalizeOwnersList,
} from '../../types/models.js';

export const DB_NAME = 'library_rotation_db';
export const DB_VERSION = 5;

export const DB_STORES = Object.freeze({
  APP_STATE: 'app_state',
  BOOKS: 'books',
  CATALOG_BOOKS: 'catalog_books',
  STAGED_BOOKS: 'staged_books',
  OVERRIDES: 'overrides',
  EVENTS: 'events',
  SYNC_QUEUE: 'sync_queue',
  SYNC_META: 'sync_meta',
  BOOK_PAYLOADS: 'book_payloads',
  AUDIO_BLOBS: 'audio_blobs',
});

export const APP_STATE_RECORD_KEY = 'primary_v1';
export const SYNC_META_RECORD_KEY = 'primary';

/**
 * Ensures an object store exists with the specified key options and indexes.
 * @param {IDBDatabase} db
 * @param {IDBTransaction | null} tx
 * @param {string} name
 * @param {IDBObjectStoreParameters | undefined} storeOpts
 * @param {Array<{ name: string, keyPath: string | string[], unique?: boolean, multiEntry?: boolean }>} indexes
 */
function ensureObjectStore(db, tx, name, storeOpts, indexes = []) {
  const store = db.objectStoreNames.contains(name)
    ? tx?.objectStore(name) || null
    : db.createObjectStore(name, storeOpts);

  if (!store) return;

  for (const idx of indexes) {
    if (!store.indexNames.contains(idx.name)) {
      store.createIndex(idx.name, idx.keyPath, {
        unique: Boolean(idx.unique),
        multiEntry: Boolean(idx.multiEntry),
      });
    }
  }
}

/**
 * Runs deterministic IndexedDB schema creation inside `onupgradeneeded`.
 * @param {IDBDatabase} db
 * @param {IDBTransaction | null} tx
 */
export function applyDatabaseSchemaUpgrade(db, tx) {

  ensureObjectStore(db, tx, DB_STORES.APP_STATE, undefined);

  ensureObjectStore(db, tx, DB_STORES.BOOKS, { keyPath: 'id' }, [
    { name: 'by_isbn13', keyPath: 'isbn13' },
    { name: 'by_isbn10', keyPath: 'isbn10' },
    { name: 'by_openLibraryWorkKey', keyPath: 'openLibraryWorkKey' },
    { name: 'by_wikidataQid', keyPath: 'wikidataQid' },
    { name: 'by_seriesName', keyPath: 'series.name' },
    { name: 'by_collectionStatus', keyPath: 'collectionStatus' },
    { name: 'by_subjects', keyPath: 'subjects', multiEntry: true },
    { name: 'by_tagSlugs', keyPath: 'tagSlugs', multiEntry: true },
  ]);

  ensureObjectStore(db, tx, DB_STORES.CATALOG_BOOKS, { keyPath: 'book_key' }, [
    { name: 'by_id', keyPath: 'id' },
    { name: 'by_isbn13', keyPath: 'isbn_13' },
    { name: 'by_source', keyPath: 'source' },
    { name: 'by_title', keyPath: 'title' },
    { name: 'by_tags', keyPath: 'tags', multiEntry: true },
  ]);

  ensureObjectStore(db, tx, DB_STORES.STAGED_BOOKS, { keyPath: 'book_key' }, [
    { name: 'by_id', keyPath: 'id' },
    { name: 'by_isbn13', keyPath: 'isbn_13' },
    { name: 'by_source', keyPath: 'source' },
    { name: 'by_title', keyPath: 'title' },
    { name: 'by_tags', keyPath: 'tags', multiEntry: true },
  ]);

  ensureObjectStore(db, tx, DB_STORES.OVERRIDES, { keyPath: 'id' }, [
    { name: 'by_bookId', keyPath: 'book_id' },
    { name: 'by_bookKey', keyPath: 'book_key' },
    { name: 'by_fieldName', keyPath: 'field_name' },
    { name: 'by_status', keyPath: 'status' },
    { name: 'by_updatedAt', keyPath: 'updated_at' },
  ]);

  ensureObjectStore(db, tx, DB_STORES.EVENTS, { keyPath: 'id' }, [
    { name: 'by_eventType', keyPath: 'event_type' },
    { name: 'by_signalKind', keyPath: 'signal_kind' },
    { name: 'by_bookId', keyPath: 'book_id' },
    { name: 'by_bookKey', keyPath: 'book_key' },
    { name: 'by_profileId', keyPath: 'profile_id' },
    { name: 'by_createdAt', keyPath: 'created_at' },
  ]);

  ensureObjectStore(db, tx, DB_STORES.SYNC_QUEUE, { keyPath: 'id' }, [
    { name: 'by_entityType', keyPath: 'entity_type' },
    { name: 'by_entityId', keyPath: 'entity_id' },
    { name: 'by_status', keyPath: 'status' },
    { name: 'by_createdAt', keyPath: 'created_at' },
    { name: 'by_nextRetryAt', keyPath: 'next_retry_at' },
  ]);

  ensureObjectStore(db, tx, DB_STORES.SYNC_META, { keyPath: 'id' });

  ensureObjectStore(db, tx, DB_STORES.BOOK_PAYLOADS, { keyPath: 'bookId' }, [
    { name: 'by_updatedAt', keyPath: 'updatedAt' },
  ]);

  ensureObjectStore(db, tx, DB_STORES.AUDIO_BLOBS, undefined);
}

/**
 * Opens a fresh versioned IndexedDB database connection (`library_rotation_db` v5).
 * Prefer `getDatabase()` / `withDatabase()` to share a single cached connection across modules.
 * @returns {Promise<IDBDatabase>}
 */
export function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      applyDatabaseSchemaUpgrade(db, request.transaction);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

/** @type {Promise<IDBDatabase> | null} */
let sharedDbPromise = null;

/**
 * Clears the cached IndexedDB connection reference so the next call opens a fresh handle.
 */
export function resetDatabaseCache() {
  sharedDbPromise = null;
}

/**
 * Returns a single shared cached IndexedDB connection across repositories and storage helpers.
 * Automatically resets the cache on `versionchange`, `close`, or open error.
 * @returns {Promise<IDBDatabase>}
 */
export function getDatabase() {
  if (!sharedDbPromise) {
    sharedDbPromise = openDatabase()
      .then((db) => {
        if (db) {
          db.onversionchange = () => {
            try {
              db.close();
            } catch (_) {}
            sharedDbPromise = null;
          };
          db.onclose = () => {
            sharedDbPromise = null;
          };
        }
        return db;
      })
      .catch((err) => {
        sharedDbPromise = null;
        throw err;
      });
  }
  return sharedDbPromise;
}

/**
 * Runs a callback with the shared cached IndexedDB handle, retrying once if invalidated.
 * @template R
 * @param {(db: IDBDatabase) => Promise<R>} fn
 * @returns {Promise<R>}
 */
export async function withDatabase(fn) {
  let db = await getDatabase();
  try {
    return await fn(db);
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    if (
      name === 'InvalidStateError' ||
      name === 'UnknownError' ||
      name === 'TransactionInactiveError'
    ) {
      sharedDbPromise = null;
      try {
        db.close();
      } catch (_) {}
      db = await getDatabase();
      return await fn(db);
    }
    throw err;
  }
}

/**
 * Resolves a canonical `book_key` for a Book, CatalogBookRecord, or candidate object.
 * Prefers ISBN-13, then explicit `book_key` / `canonical_id`, then ISBN-10, then local `id`.
 * @param {Record<string, any> | null | undefined} book
 * @returns {string}
 */
export function resolveCanonicalBookKey(book) {
  if (!book || typeof book !== 'object') return '';
  const explicitKey = typeof book.book_key === 'string' ? book.book_key.trim() : '';
  if (explicitKey) return explicitKey;

  const rawIsbn13 = book.isbn_13 || book.isbn13 || book.identifiers?.isbn13 || '';
  if (rawIsbn13) {
    const check = normalizeIsbn(String(rawIsbn13));
    if (check.valid && check.isbn13) return check.isbn13;
    const cleanDigits = String(rawIsbn13).replace(/[^0-9Xx]/g, '').toUpperCase();
    if (cleanDigits.length >= 10) return cleanDigits;
  }

  const rawIsbn10 = book.isbn_10 || book.isbn10 || book.identifiers?.isbn10 || '';
  if (rawIsbn10) {
    const check = normalizeIsbn(String(rawIsbn10));
    if (check.valid && check.isbn13) return check.isbn13;
  }

  if (typeof book.canonical_id === 'string' && book.canonical_id.trim()) {
    return book.canonical_id.trim();
  }
  if (typeof book.id === 'string' && book.id.trim()) {
    return book.id.trim();
  }
  return '';
}

/**
 * Normalizes optional precomputed similarity neighbor entries on a catalog record.
 * @param {unknown} rawNeighbors
 * @returns {import('../../types/models.js').SimilarBookNeighbor[] | undefined}
 */
export function normalizeSimilarNeighbors(rawNeighbors) {
  if (!Array.isArray(rawNeighbors) || rawNeighbors.length === 0) return undefined;
  /** @type {import('../../types/models.js').SimilarBookNeighbor[]} */
  const out = [];
  const seen = new Set();
  for (const item of rawNeighbors) {
    if (!item || typeof item !== 'object') continue;
    const obj = /** @type {Record<string, any>} */ (item);
    const bookKey =
      typeof obj.book_key === 'string' && obj.book_key.trim()
        ? obj.book_key.trim()
        : typeof obj.isbn_13 === 'string' && obj.isbn_13.trim()
          ? obj.isbn_13.trim()
          : undefined;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined;
    const dedupe = bookKey || id;
    if (!dedupe || seen.has(dedupe)) continue;
    seen.add(dedupe);
    const rawScore = Number(obj.score);
    out.push({
      ...(bookKey ? { book_key: bookKey } : {}),
      ...(id ? { id } : {}),
      ...(Number.isFinite(rawScore) ? { score: Number(rawScore.toFixed(4)) } : {}),
      ...(typeof obj.reason === 'string' && obj.reason.trim()
        ? { reason: obj.reason.trim().slice(0, 140) }
        : {}),
    });
    if (out.length >= 40) break;
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Serializes freeform string or structured object dimensions (`{ height, width, thickness }`)
 * into a clean concise string.
 * @param {unknown} rawDimensions
 * @returns {string | undefined}
 */
export function serializeBookDimensions(rawDimensions) {
  if (!rawDimensions) return undefined;
  if (typeof rawDimensions === 'string') {
    const clean = rawDimensions.trim();
    if (!clean || clean.toLowerCase() === 'string') return undefined;
    return clean.slice(0, 120);
  }
  if (typeof rawDimensions === 'object') {
    const obj = /** @type {Record<string, unknown>} */ (rawDimensions);
    if (typeof obj.text === 'string' && obj.text.trim()) {
      return obj.text.trim().slice(0, 120);
    }
    const parts = [obj.height, obj.width, obj.thickness]
      .filter((p) => p !== undefined && p !== null && String(p).trim() !== '')
      .map((p) => String(p).trim());
    if (parts.length > 0) {
      return parts.join(' × ').slice(0, 120);
    }
  }
  return undefined;
}

/**
 * Normalizes a `CatalogBookRecord` before saving in `catalog_books` or `staged_books`.
 * Ensures lean storage without bulky ingestion provenance blobs.
 * @param {Record<string, any>} raw
 * @returns {import('../../types/models.js').CatalogBookRecord}
 */
export function normalizeCatalogBookRecord(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const bookKey = resolveCanonicalBookKey(src) || createId('cat');
  const id =
    typeof src.id === 'string' && src.id.trim()
      ? src.id.trim()
      : typeof src.canonical_id === 'string' && src.canonical_id.trim()
        ? src.canonical_id.trim()
        : `cat_${bookKey}`;

  const authors = Array.isArray(src.authors)
    ? src.authors.map((a) => String(a || '').trim()).filter(Boolean)
    : Array.isArray(src.contributors)
      ? src.contributors
          .map((c) => (c && typeof c === 'object' ? String(c.name || '').trim() : ''))
          .filter(Boolean)
      : [];

  const contributors = Array.isArray(src.contributors)
    ? src.contributors
        .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
        .map((c) => ({
          name: String(c.name).trim(),
          ...(typeof c.role === 'string' && c.role.trim() ? { role: String(c.role).trim() } : {}),
        }))
    : undefined;

  const tags = Array.isArray(src.tags)
    ? Array.from(
        new Set(
          src.tags
            .map((t) =>
              typeof t === 'string'
                ? t.trim().toLowerCase()
                : t && typeof t === 'object' && typeof t.slug === 'string'
                  ? t.slug.trim().toLowerCase()
                  : ''
            )
            .filter((slug) => Boolean(slug) && slug !== 'string')
        )
      ).slice(0, 32)
    : [];

  const subjects = normalizeBookSubjectList(
    (Array.isArray(src.subjects) ? src.subjects : []).filter(
      (s) => String(s || '').trim().toLowerCase() !== 'string'
    ),
    16
  );
  const neighbors = normalizeSimilarNeighbors(src.neighbors || src.similar_books);
  const validSource =
    src.source === 'staged' || src.source === 'external' ? src.source : 'canonical_catalog';

  const isbn13 =
    typeof src.isbn_13 === 'string' && src.isbn_13.trim()
      ? src.isbn_13.trim()
      : typeof src.isbn13 === 'string' && src.isbn13.trim()
        ? src.isbn13.trim()
        : undefined;
  const isbn10 =
    typeof src.isbn_10 === 'string' && src.isbn_10.trim()
      ? src.isbn_10.trim()
      : typeof src.isbn10 === 'string' && src.isbn10.trim()
        ? src.isbn10.trim()
        : undefined;

  const lang = normalizeBookLanguage(src.language);

  const rawFormat = typeof src.format === 'string' ? src.format.trim().toLowerCase() : '';
  /** @type {import('../../types/models.js').BookFormat | undefined} */
  const format =
    rawFormat === 'board-book' || rawFormat === 'board'
      ? 'board-book'
      : rawFormat === 'hardcover'
        ? 'hardcover'
        : rawFormat === 'paperback'
          ? 'paperback'
          : undefined;

  const rawStage = typeof src.reading_stage === 'string' ? src.reading_stage.trim().toLowerCase() : '';
  /** @type {import('../../types/models.js').ReadingStage | undefined} */
  const readingStage =
    rawStage === 'board-toddler' ||
    rawStage === 'picture-book' ||
    rawStage === 'early-reader' ||
    rawStage === 'chapter-book' ||
    rawStage === 'middle-grade' ||
    rawStage === 'teen-ya' ||
    rawStage === 'adult'
      ? rawStage
      : undefined;

  const normalizedDimensions = serializeBookDimensions(src.dimensions);

  return {
    book_key: bookKey,
    id,
    ...(typeof src.canonical_id === 'string' && src.canonical_id.trim()
      ? { canonical_id: src.canonical_id.trim() }
      : {}),
    ...(isbn13 ? { isbn_13: isbn13 } : {}),
    ...(isbn10 ? { isbn_10: isbn10 } : {}),
    title: String(src.title || 'Untitled').trim() || 'Untitled',
    ...(typeof src.subtitle === 'string' && src.subtitle.trim()
      ? { subtitle: src.subtitle.trim().slice(0, 180) }
      : {}),
    authors,
    ...(contributors && contributors.length > 0 ? { contributors } : {}),
    ...(typeof src.published_year === 'number' && Number.isFinite(src.published_year)
      ? { published_year: Math.trunc(src.published_year) }
      : {}),
    ...(typeof src.publisher === 'string' && src.publisher.trim()
      ? { publisher: src.publisher.trim().slice(0, 120) }
      : {}),
    ...(lang ? { language: lang } : {}),
    ...(typeof src.page_count === 'number' && Number.isFinite(src.page_count) && src.page_count > 0
      ? { page_count: Math.trunc(src.page_count) }
      : {}),
    ...(format ? { format } : {}),
    ...(typeof src.edition === 'string' && src.edition.trim()
      ? { edition: src.edition.trim().slice(0, 120) }
      : {}),
    ...(normalizedDimensions ? { dimensions: normalizedDimensions } : {}),
    ...(typeof src.weight_grams === 'number' &&
    Number.isFinite(src.weight_grams) &&
    src.weight_grams > 0
      ? { weight_grams: Math.round(src.weight_grams) }
      : {}),
    ...(typeof src.average_rating === 'number' &&
    Number.isFinite(src.average_rating) &&
    src.average_rating > 0
      ? { average_rating: Math.round(src.average_rating * 100) / 100 }
      : {}),
    ...(typeof src.ratings_count === 'number' &&
    Number.isFinite(src.ratings_count) &&
    src.ratings_count >= 0
      ? { ratings_count: Math.trunc(src.ratings_count) }
      : {}),
    ...(typeof src.rating_source === 'string' && src.rating_source.trim()
      ? { rating_source: src.rating_source.trim().slice(0, 60) }
      : {}),
    ...(typeof src.description === 'string' && src.description.trim()
      ? { description: src.description.trim().slice(0, 2000) }
      : {}),
    subjects,
    tags,
    ...(typeof src.series_name === 'string' && src.series_name.trim()
      ? { series_name: src.series_name.trim().slice(0, 100) }
      : {}),
    ...(src.series_number !== undefined && src.series_number !== null && src.series_number !== ''
      ? { series_number: src.series_number }
      : {}),
    ...(typeof src.age_min === 'number' && Number.isFinite(src.age_min)
      ? { age_min: src.age_min }
      : {}),
    ...(typeof src.age_max === 'number' && Number.isFinite(src.age_max)
      ? { age_max: src.age_max }
      : {}),
    ...(readingStage ? { reading_stage: readingStage } : {}),
    ...(typeof src.cover_url === 'string' && src.cover_url.trim()
      ? { cover_url: src.cover_url.trim() }
      : {}),
    ...(typeof src.source_url === 'string' && src.source_url.trim()
      ? { source_url: src.source_url.trim() }
      : {}),
    ...(neighbors ? { neighbors } : {}),
    ...(src.curation_override && typeof src.curation_override === 'object'
      ? { curation_override: src.curation_override }
      : {}),
    source: validSource,
    ...(typeof src.schema_version === 'number' ? { schema_version: src.schema_version } : {}),
    updated_at:
      typeof src.updated_at === 'string' && src.updated_at.trim()
        ? src.updated_at.trim()
        : new Date().toISOString(),
  };
}

/**
 * Normalizes a field-level `BookOverrideRecord`.
 * @param {Partial<import('../../types/models.js').BookOverrideRecord>} raw
 * @returns {import('../../types/models.js').BookOverrideRecord}
 */
export function normalizeOverrideRecord(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validStatuses = new Set(['pending', 'synced', 'approved', 'rejected']);
  const status = validStatuses.has(String(src.status))
    ? /** @type {import('../../types/models.js').OverrideStatus} */ (String(src.status))
    : 'pending';
  return {
    id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : createId('ovr'),
    book_id: String(src.book_id || '').trim(),
    book_key: String(src.book_key || src.book_id || '').trim(),
    field_name: String(src.field_name || '').trim(),
    old_value: src.old_value ?? null,
    new_value: src.new_value ?? null,
    status,
    ...(typeof src.profile_id === 'string' && src.profile_id.trim()
      ? { profile_id: src.profile_id.trim() }
      : {}),
    ...(typeof src.device_id === 'string' && src.device_id.trim()
      ? { device_id: src.device_id.trim() }
      : {}),
    updated_at:
      typeof src.updated_at === 'string' && src.updated_at.trim()
        ? src.updated_at.trim()
        : new Date().toISOString(),
  };
}

/**
 * Read-time overlay: clones `book` and applies active (`status !== 'rejected'`) field overrides
 * chronologically without mutating the canonical input record.
 * @template {Record<string, any>} T
 * @param {T} book
 * @param {import('../../types/models.js').BookOverrideRecord[]} overrides
 * @returns {T}
 */
export function applyBookOverrides(book, overrides) {
  if (!book || typeof book !== 'object' || !Array.isArray(overrides) || overrides.length === 0) {
    return book;
  }

  const targetId = typeof book.id === 'string' ? book.id : '';
  const targetKey = resolveCanonicalBookKey(book);
  const matching = overrides
    .filter((ovr) => {
      if (!ovr || ovr.status === 'rejected' || !ovr.field_name) return false;
      return (
        (targetKey && ovr.book_key === targetKey) ||
        (targetId && (ovr.book_id === targetId || ovr.book_key === targetId))
      );
    })
    .sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')));

  if (matching.length === 0) return book;

  /** @type {Record<string, any>} */
  const cloned = { ...book };
  for (const ovr of matching) {
    cloned[ovr.field_name] = ovr.new_value;
  }
  return /** @type {T} */ (cloned);
}

/**
 * Merges a collection of catalog books with field overrides at read-time without mutating inputs.
 * @template {Record<string, any>} T
 * @param {T[]} catalogBooks
 * @param {import('../../types/models.js').BookOverrideRecord[]} overrides
 * @returns {T[]}
 */
export function mergeCatalogWithOverrides(catalogBooks, overrides) {
  if (!Array.isArray(catalogBooks) || catalogBooks.length === 0) return [];
  if (!Array.isArray(overrides) || overrides.length === 0) return catalogBooks;

  /** @type {Map<string, import('../../types/models.js').BookOverrideRecord[]>} */
  const byKey = new Map();
  for (const ovr of overrides) {
    if (!ovr || ovr.status === 'rejected') continue;
    const keys = [ovr.book_key, ovr.book_id].filter(Boolean);
    for (const k of keys) {
      const list = byKey.get(k);
      if (list) list.push(ovr);
      else byKey.set(k, [ovr]);
    }
  }

  return catalogBooks.map((book) => {
    const k1 = resolveCanonicalBookKey(book);
    const k2 = typeof book.id === 'string' ? book.id : '';
    const candidateOverrides = [
      ...(k1 ? byKey.get(k1) || [] : []),
      ...(k2 && k2 !== k1 ? byKey.get(k2) || [] : []),
    ];
    if (candidateOverrides.length === 0) return book;
    const uniqueOverrides = Array.from(
      new Map(candidateOverrides.map((o) => [o.id, o])).values()
    );
    return applyBookOverrides(book, uniqueOverrides);
  });
}

export const TRACKED_OVERRIDE_FIELDS = Object.freeze([
  'title',
  'subtitle',
  'authors',
  'contributors',
  'publishedYear',
  'pageCount',
  'format',
  'edition',
  'dimensions',
  'language',
  'synopsis',
  'summaryPitch',
  'publisher',
  'ageMin',
  'ageMax',
  'readingStage',
  'series',
  'tags',
  'subjects',
  'coverUrl',
  'isbn13',
  'isbn10',
]);

/**
 * Produces a stable canonical JSON representation for override equality checks.
 * @param {unknown} value
 * @returns {string}
 */
function stableSerializeValue(value) {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableSerializeValue(v)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(/** @type {Record<string, unknown>} */ (value)).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableSerializeValue(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Computes field-level `BookOverrideRecord[]` differences between `prevBook` and `nextBook`.
 * Intended for capturing user edits cleanly for immediate UI read-time updates & server reconciliation.
 * @param {Record<string, any>} prevBook
 * @param {Record<string, any>} nextBook
 * @param {{ profileId?: string, deviceId?: string, updatedAt?: string, fields?: readonly string[] }} [opts]
 * @returns {import('../../types/models.js').BookOverrideRecord[]}
 */
export function diffBookFieldOverrides(prevBook, nextBook, opts = {}) {
  if (!prevBook || !nextBook) return [];
  const fields = opts.fields || TRACKED_OVERRIDE_FIELDS;
  const bookId = String(nextBook.id || prevBook.id || '').trim();
  const bookKey = resolveCanonicalBookKey(nextBook) || resolveCanonicalBookKey(prevBook) || bookId;
  const updatedAt = opts.updatedAt || new Date().toISOString();

  /** @type {import('../../types/models.js').BookOverrideRecord[]} */
  const diffs = [];

  for (const field of fields) {
    const oldVal = prevBook[field];
    const newVal = nextBook[field];
    if (stableSerializeValue(oldVal) === stableSerializeValue(newVal)) {
      continue;
    }
    if (field === 'owners') {
      const a = normalizeOwnersList(oldVal);
      const b = normalizeOwnersList(newVal);
      if (stableSerializeValue(a) === stableSerializeValue(b)) continue;
    }
    diffs.push(
      normalizeOverrideRecord({
        book_id: bookId,
        book_key: bookKey,
        field_name: field,
        old_value: oldVal === undefined ? null : oldVal,
        new_value: newVal === undefined ? null : newVal,
        status: 'pending',
        profile_id: opts.profileId,
        device_id: opts.deviceId,
        updated_at: updatedAt,
      })
    );
  }

  return diffs;
}
