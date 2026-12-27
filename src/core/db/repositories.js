/**
 * @fileoverview Structured local database repositories (`catalog_books`, `overrides`, `events`,
 * `sync_queue`, `sync_meta`) with IndexedDB -> localStorage -> Memory automatic fallback.
 */

import { createId } from '../../types/models.js';
import {
  DB_STORES,
  SYNC_META_RECORD_KEY,
  normalizeCatalogBookRecord,
  normalizeOverrideRecord,
  withDatabase,
} from './schema.js';

const LS_PREFIX = 'bunko_db_v4_';

/** @type {Map<string, Map<string, any>>} */
const sharedMemoryStores = new Map();

/**
 * Runs a callback with the shared cached DB handle from schema.js.
 * @template R
 * @param {(db: IDBDatabase) => Promise<R>} fn
 * @returns {Promise<R>}
 */
function withRepositoryDb(fn) {
  return withDatabase(fn);
}

/**
 * Returns or creates a shared in-memory Map for a given store name.
 * @param {string} storeName
 * @returns {Map<string, any>}
 */
function getSharedMemoryMap(storeName) {
  let map = sharedMemoryStores.get(storeName);
  if (!map) {
    map = new Map();
    sharedMemoryStores.set(storeName, map);
  }
  return map;
}

/**
 * Computes approximate UTF-8 byte length for a serializable object/array.
 * @param {unknown} value
 * @returns {number}
 */
function estimateUtf8Bytes(value) {
  try {
    const json = JSON.stringify(value ?? null);
    return typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(json).length
      : json.length;
  } catch (_) {
    return 0;
  }
}

/**
 * Normalizes a `UserEventRecord`.
 * @param {Partial<import('../../types/models.js').UserEventRecord>} raw
 * @returns {import('../../types/models.js').UserEventRecord}
 */
export function normalizeUserEventRecord(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const signalKind = src.signal_kind === 'implicit' ? 'implicit' : 'explicit';
  return {
    id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : createId('evt'),
    event_type: /** @type {import('../../types/models.js').UserEventType} */ (
      String(src.event_type || 'book_open').trim()
    ),
    signal_kind: signalKind,
    ...(typeof src.book_id === 'string' && src.book_id.trim()
      ? { book_id: src.book_id.trim() }
      : {}),
    ...(typeof src.book_key === 'string' && src.book_key.trim()
      ? { book_key: src.book_key.trim() }
      : {}),
    ...(typeof src.profile_id === 'string' && src.profile_id.trim()
      ? { profile_id: src.profile_id.trim() }
      : {}),
    ...(typeof src.device_id === 'string' && src.device_id.trim()
      ? { device_id: src.device_id.trim() }
      : {}),
    ...(src.payload && typeof src.payload === 'object' ? { payload: src.payload } : {}),
    created_at:
      typeof src.created_at === 'string' && src.created_at.trim()
        ? src.created_at.trim()
        : new Date().toISOString(),
  };
}

/**
 * Normalizes a `SyncQueueItem`.
 * @param {Partial<import('../../types/models.js').SyncQueueItem>} raw
 * @returns {import('../../types/models.js').SyncQueueItem}
 */
export function normalizeSyncQueueItem(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validStatuses = new Set(['pending', 'failed']);
  const status = validStatuses.has(String(src.status))
    ? /** @type {import('../../types/models.js').SyncQueueStatus} */ (String(src.status))
    : 'pending';
  return {
    id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : createId('sync'),
    entity_type: /** @type {import('../../types/models.js').SyncEntityType} */ (
      src.entity_type === 'book' || src.entity_type === 'override' ? src.entity_type : 'event'
    ),
    entity_id: String(src.entity_id || '').trim(),
    action: /** @type {import('../../types/models.js').SyncActionType} */ (
      src.action === 'create' ||
      src.action === 'update' ||
      src.action === 'upsert' ||
      src.action === 'append'
        ? src.action
        : 'upsert'
    ),
    payload: src.payload && typeof src.payload === 'object' ? src.payload : {},
    status,
    attempts:
      typeof src.attempts === 'number' && Number.isFinite(src.attempts) && src.attempts >= 0
        ? Math.trunc(src.attempts)
        : 0,
    ...(typeof src.last_error === 'string' && src.last_error.trim()
      ? { last_error: src.last_error.trim().slice(0, 300) }
      : {}),
    created_at:
      typeof src.created_at === 'string' && src.created_at.trim()
        ? src.created_at.trim()
        : new Date().toISOString(),
    ...(typeof src.next_retry_at === 'string' && src.next_retry_at.trim()
      ? { next_retry_at: src.next_retry_at.trim() }
      : {}),
  };
}

/**
 * Creates a unified key-value object-store driver with IndexedDB -> localStorage -> Memory fallback.
 * @template {Record<string, any>} T
 * @param {{
 *   storeName: string,
 *   keyField: string,
 *   forceMemory?: boolean,
 *   memoryMap?: Map<string, T>
 * }} opts
 */
function createStoreDriver(opts) {
  const { storeName, keyField, forceMemory = false } = opts;
  /** @type {Map<string, T>} */
  const memMap = opts.memoryMap || getSharedMemoryMap(storeName);
  const lsKey = `${LS_PREFIX}${storeName}`;

  function hydrateFromLocalStorage() {
    if (forceMemory || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(lsKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && item[keyField]) {
            memMap.set(String(item[keyField]), item);
          }
        }
      }
    } catch (_) {}
  }

  function flushToLocalStorage() {
    if (forceMemory || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(lsKey, JSON.stringify(Array.from(memMap.values())));
    } catch (_) {}
  }

  /**
   * @param {string} key
   * @returns {Promise<T | null>}
   */
  async function get(key) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return null;

    if (!forceMemory) {
      try {
        const result = await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readonly');
              const req = tx.objectStore(storeName).get(cleanKey);
              req.onsuccess = () => resolve(req.result || null);
              req.onerror = () => reject(req.error);
            })
        );
        if (result) {
          memMap.set(cleanKey, result);
          return result;
        }
        return null;
      } catch (_) {
        hydrateFromLocalStorage();
      }
    }

    return memMap.get(cleanKey) || null;
  }

  /**
   * @returns {Promise<T[]>}
   */
  async function getAll() {
    if (!forceMemory) {
      try {
        const rows = await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readonly');
              const req = tx.objectStore(storeName).getAll();
              req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
              req.onerror = () => reject(req.error);
            })
        );
        memMap.clear();
        for (const row of rows) {
          if (row && typeof row === 'object' && row[keyField]) {
            memMap.set(String(row[keyField]), row);
          }
        }
        return rows;
      } catch (_) {
        hydrateFromLocalStorage();
      }
    }

    return Array.from(memMap.values());
  }

  /**
   * @param {T} record
   * @returns {Promise<T>}
   */
  async function put(record) {
    const key = String(record?.[keyField] || '').trim();
    if (!key) throw new Error(`Missing key field "${keyField}" for store "${storeName}"`);
    memMap.set(key, record);

    if (!forceMemory) {
      try {
        await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              tx.objectStore(storeName).put(record);
              tx.oncomplete = () => resolve(undefined);
              tx.onerror = () => reject(tx.error);
            })
        );
        return record;
      } catch (_) {
        flushToLocalStorage();
      }
    }

    return record;
  }

  /**
   * @param {T[]} records
   * @returns {Promise<number>}
   */
  async function putMany(records) {
    if (!Array.isArray(records) || records.length === 0) return 0;
    for (const record of records) {
      const key = String(record?.[keyField] || '').trim();
      if (key) memMap.set(key, record);
    }

    if (!forceMemory) {
      try {
        await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              const store = tx.objectStore(storeName);
              for (const record of records) {
                if (record?.[keyField]) store.put(record);
              }
              tx.oncomplete = () => resolve(undefined);
              tx.onerror = () => reject(tx.error);
            })
        );
        return records.length;
      } catch (_) {
        flushToLocalStorage();
      }
    }

    return records.length;
  }

  /**
   * @param {string} key
   * @returns {Promise<void>}
   */
  async function remove(key) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return;
    memMap.delete(cleanKey);

    if (!forceMemory) {
      try {
        await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              tx.objectStore(storeName).delete(cleanKey);
              tx.oncomplete = () => resolve(undefined);
              tx.onerror = () => reject(tx.error);
            })
        );
        return;
      } catch (_) {
        flushToLocalStorage();
      }
    }
  }

  /**
   * @returns {Promise<void>}
   */
  async function clear() {
    memMap.clear();
    if (!forceMemory) {
      try {
        await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              tx.objectStore(storeName).clear();
              tx.oncomplete = () => resolve(undefined);
              tx.onerror = () => reject(tx.error);
            })
        );
        return;
      } catch (_) {
        try {
          if (typeof localStorage !== 'undefined') localStorage.removeItem(lsKey);
        } catch (_) {}
      }
    }
  }

  /**
   * @returns {Promise<number>}
   */
  async function count() {
    if (!forceMemory) {
      try {
        const total = await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readonly');
              const req = tx.objectStore(storeName).count();
              req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : 0);
              req.onerror = () => reject(req.error);
            })
        );
        return total;
      } catch (_) {
        hydrateFromLocalStorage();
      }
    }
    return memMap.size;
  }

  /**
   * Returns up to `limit` records via cursor without loading the entire store into memory.
   * @param {number} [limit]
   * @returns {Promise<T[]>}
   */
  async function sample(limit = 50) {
    const cap = Math.max(0, Math.trunc(limit));
    if (cap === 0) return [];
    if (!forceMemory) {
      try {
        return await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              /** @type {T[]} */
              const rows = [];
              const tx = db.transaction(storeName, 'readonly');
              const req = tx.objectStore(storeName).openCursor();
              req.onsuccess = () => {
                const cursor = req.result;
                if (!cursor || rows.length >= cap) {
                  resolve(rows);
                  return;
                }
                rows.push(cursor.value);
                cursor.continue();
              };
              req.onerror = () => reject(req.error);
            })
        );
      } catch (_) {
        hydrateFromLocalStorage();
      }
    }
    /** @type {T[]} */
    const out = [];
    for (const value of memMap.values()) {
      out.push(value);
      if (out.length >= cap) break;
    }
    return out;
  }

  return {
    get,
    getAll,
    put,
    putMany,
    remove,
    clear,
    count,
    sample,
  };
}

/**
 * Instantiates isolated or shared repositories for the v5 structured database tables.
 * @param {{ forceMemory?: boolean }} [options]
 */
export function createDatabaseRepositories(options = {}) {
  const forceMemory = Boolean(options.forceMemory);
  const driverOpts = (/** @type {string} */ storeName, /** @type {string} */ keyField) => ({
    storeName,
    keyField,
    forceMemory,
    ...(forceMemory ? { memoryMap: new Map() } : {}),
  });

  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').CatalogBookRecord>>} */
  const catalogDriver = createStoreDriver(driverOpts(DB_STORES.CATALOG_BOOKS, 'book_key'));
  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').CatalogBookRecord>>} */
  const stagedBooksDriver = createStoreDriver(driverOpts(DB_STORES.STAGED_BOOKS, 'book_key'));
  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').BookOverrideRecord>>} */
  const overridesDriver = createStoreDriver(driverOpts(DB_STORES.OVERRIDES, 'id'));
  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').UserEventRecord>>} */
  const eventsDriver = createStoreDriver(driverOpts(DB_STORES.EVENTS, 'id'));
  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').SyncQueueItem>>} */
  const syncQueueDriver = createStoreDriver(driverOpts(DB_STORES.SYNC_QUEUE, 'id'));
  /** @type {ReturnType<typeof createStoreDriver<import('../../types/models.js').SyncMetaState>>} */
  const syncMetaDriver = createStoreDriver(driverOpts(DB_STORES.SYNC_META, 'id'));

  /**
   * Builds a normalized book-table repository (`catalog_books` or `staged_books`).
   * @param {ReturnType<typeof createStoreDriver<import('../../types/models.js').CatalogBookRecord>>} driver
   * @param {'canonical_catalog' | 'staged'} defaultSource
   */
  const createBookCatalogRepository = (driver, defaultSource) => ({
    /**
     * @param {Record<string, any>} rawRecord
     */
    async upsert(rawRecord) {
      const normalized = normalizeCatalogBookRecord({
        source: defaultSource,
        ...rawRecord,
      });
      return driver.put(normalized);
    },
    /**
     * @param {Array<Record<string, any>>} rawRecords
     */
    async bulkUpsert(rawRecords) {
      const normalized = (rawRecords || [])
        .filter((r) => r && typeof r === 'object')
        .map((r) => normalizeCatalogBookRecord({ source: defaultSource, ...r }));
      return driver.putMany(normalized);
    },
    /**
     * @param {string} bookKey
     */
    async get(bookKey) {
      return driver.get(bookKey);
    },
    /**
     * @param {string} id
     */
    async getById(id) {
      const target = String(id || '').trim();
      if (!target) return null;
      if (!forceMemory) {
        try {
          const hit = await withRepositoryDb(
            (db) =>
              new Promise((resolve, reject) => {
                const tx = db.transaction(defaultSource === 'canonical_catalog' ? DB_STORES.CATALOG_BOOKS : DB_STORES.STAGED_BOOKS, 'readonly');
                const store = tx.objectStore(defaultSource === 'canonical_catalog' ? DB_STORES.CATALOG_BOOKS : DB_STORES.STAGED_BOOKS);
                const req = store.index('by_id').get(target);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => reject(req.error);
              })
          );
          if (hit) return hit;
        } catch (_) {
          // Fall back to full scan below
        }
      }
      const all = await driver.getAll();
      return all.find((item) => item.id === target || item.canonical_id === target) || null;
    },
    /**
     * @param {string} isbn13
     */
    async getByIsbn13(isbn13) {
      const clean = String(isbn13 || '').replace(/[-\s]/g, '').trim();
      if (!clean) return null;
      const direct = await driver.get(clean);
      if (direct) return direct;
      if (!forceMemory) {
        try {
          const hit = await withRepositoryDb(
            (db) =>
              new Promise((resolve, reject) => {
                const targetStore = defaultSource === 'canonical_catalog' ? DB_STORES.CATALOG_BOOKS : DB_STORES.STAGED_BOOKS;
                const tx = db.transaction(targetStore, 'readonly');
                const req = tx.objectStore(targetStore).index('by_isbn13').get(clean);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => reject(req.error);
              })
          );
          if (hit) return hit;
          return null;
        } catch (_) {
          // Fall back to full scan below
        }
      }
      const all = await driver.getAll();
      return all.find((item) => item.isbn_13 === clean) || null;
    },
    getAll: () => driver.getAll(),
    count: () => driver.count(),
    clear: () => driver.clear(),
  });

  const catalogBooks = createBookCatalogRepository(catalogDriver, 'canonical_catalog');
  const stagedBooks = createBookCatalogRepository(stagedBooksDriver, 'staged');

  const overrides = {
    /**
     * @param {Partial<import('../../types/models.js').BookOverrideRecord>} rawOverride
     */
    async put(rawOverride) {
      const normalized = normalizeOverrideRecord(rawOverride);
      return overridesDriver.put(normalized);
    },
    /**
     * @param {Array<Partial<import('../../types/models.js').BookOverrideRecord>>} rawOverrides
     */
    async putMany(rawOverrides) {
      const normalized = (rawOverrides || []).map((o) => normalizeOverrideRecord(o));
      return overridesDriver.putMany(normalized);
    },
    /**
     * @param {{ bookId?: string, bookKey?: string, status?: import('../../types/models.js').OverrideStatus }} [filter]
     */
    async list(filter = {}) {
      const all = await overridesDriver.getAll();
      const filtered = all.filter((item) => {
        if (filter.status && item.status !== filter.status) return false;
        if (filter.bookKey && item.book_key !== filter.bookKey) return false;
        if (filter.bookId && item.book_id !== filter.bookId) return false;
        return true;
      });
      return filtered.sort((a, b) =>
        String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
      );
    },
    /**
     * @param {string} bookIdOrKey
     */
    async listForBook(bookIdOrKey) {
      const target = String(bookIdOrKey || '').trim();
      if (!target) return [];
      const all = await overridesDriver.getAll();
      return all
        .filter((item) => item.book_id === target || item.book_key === target)
        .sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')));
    },
    /**
     * Marks matching override IDs as synced after remote webhook acceptance.
     * @param {string[]} ids
     */
    async markSynced(ids) {
      if (!Array.isArray(ids) || ids.length === 0) return;
      const idSet = new Set(ids);
      const all = await overridesDriver.getAll();
      const updated = all
        .filter((item) => idSet.has(item.id) && item.status === 'pending')
        .map((item) => ({ ...item, status: /** @type {const} */ ('synced') }));
      if (updated.length > 0) {
        await overridesDriver.putMany(updated);
      }
    },
    delete: (/** @type {string} */ id) => overridesDriver.remove(id),
    count: () => overridesDriver.count(),
    clear: () => overridesDriver.clear(),
  };

  const MAX_EVENTS_ROWS = 5000;
  const EVENT_PRUNE_INTERVAL = 50;
  let appendsSincePruneCheck = 0;

  async function pruneEventsIfNeeded() {
    const total = await eventsDriver.count();
    if (total <= MAX_EVENTS_ROWS) return;
    const all = await eventsDriver.getAll();
    if (all.length <= MAX_EVENTS_ROWS) return;
    all.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    const excessIds = all.slice(0, all.length - MAX_EVENTS_ROWS).map((e) => e.id).filter(Boolean);
    if (excessIds.length === 0) return;
    const memMap = getSharedMemoryMap(DB_STORES.EVENTS);
    for (const id of excessIds) {
      memMap.delete(String(id));
    }
    if (!forceMemory) {
      try {
        await withRepositoryDb(
          (db) =>
            new Promise((resolve, reject) => {
              const tx = db.transaction(DB_STORES.EVENTS, 'readwrite');
              const store = tx.objectStore(DB_STORES.EVENTS);
              for (const id of excessIds) {
                store.delete(id);
              }
              tx.oncomplete = () => resolve(undefined);
              tx.onerror = () => reject(tx.error);
            })
        );
      } catch (_) {
        // Fallback already updated memory map
      }
    }
  }

  const events = {
    /**
     * Appends an immutable event to the `events` log (auto-prunes oldest beyond 5,000 rows to bound client storage).
     * @param {Partial<import('../../types/models.js').UserEventRecord>} rawEvent
     */
    async append(rawEvent) {
      const record = normalizeUserEventRecord(rawEvent);
      await eventsDriver.put(record);
      appendsSincePruneCheck += 1;
      if (appendsSincePruneCheck >= EVENT_PRUNE_INTERVAL) {
        appendsSincePruneCheck = 0;
        void pruneEventsIfNeeded();
      }
      return record;
    },
    /**
     * @param {{
     *   limit?: number,
     *   eventType?: import('../../types/models.js').UserEventType,
     *   signalKind?: import('../../types/models.js').UserEventSignalKind,
     *   bookId?: string,
     *   bookKey?: string,
     *   profileId?: string,
     * }} [filter]
     */
    async list(filter = {}) {
      const all = await eventsDriver.getAll();
      const filtered = all.filter((item) => {
        if (filter.eventType && item.event_type !== filter.eventType) return false;
        if (filter.signalKind && item.signal_kind !== filter.signalKind) return false;
        if (filter.bookId && item.book_id !== filter.bookId) return false;
        if (filter.bookKey && item.book_key !== filter.bookKey) return false;
        if (filter.profileId && item.profile_id !== filter.profileId) return false;
        return true;
      });
      filtered.sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || ''))
      );
      if (typeof filter.limit === 'number' && filter.limit > 0) {
        return filtered.slice(0, filter.limit);
      }
      return filtered;
    },
    count: () => eventsDriver.count(),
    clear: () => eventsDriver.clear(),
  };

  const syncQueue = {
    /**
     * @param {Partial<import('../../types/models.js').SyncQueueItem>} rawItem
     */
    async enqueue(rawItem) {
      const normalized = normalizeSyncQueueItem({
        ...rawItem,
        status: rawItem.status || 'pending',
        attempts: rawItem.attempts ?? 0,
      });
      return syncQueueDriver.put(normalized);
    },
    /**
     * Returns pending/failed items whose backoff `next_retry_at` has elapsed.
     * @param {number} [nowMs]
     */
    async listPending(nowMs = Date.now()) {
      const all = await syncQueueDriver.getAll();
      return all
        .filter((item) => {
          if (item.next_retry_at) {
            const retryMs = Date.parse(item.next_retry_at);
            if (Number.isFinite(retryMs) && retryMs > nowMs) {
              return false;
            }
          }
          return true;
        })
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    },
    listAll: () => syncQueueDriver.getAll(),
    /**
     * Removes successfully pushed entries from the active outbox in a single write transaction.
     * @param {string[]} ids
     */
    async markCompletedBatch(ids) {
      if (!Array.isArray(ids) || ids.length === 0) return;
      const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
      if (cleanIds.length === 0) return;
      const memMap = getSharedMemoryMap(DB_STORES.SYNC_QUEUE);
      for (const id of cleanIds) {
        memMap.delete(id);
      }
      if (!forceMemory) {
        try {
          await withRepositoryDb(
            (db) =>
              new Promise((resolve, reject) => {
                const tx = db.transaction(DB_STORES.SYNC_QUEUE, 'readwrite');
                const store = tx.objectStore(DB_STORES.SYNC_QUEUE);
                for (const id of cleanIds) {
                  store.delete(id);
                }
                tx.oncomplete = () => resolve(undefined);
                tx.onerror = () => reject(tx.error);
              })
          );
          return;
        } catch (_) {
          // Fall back to per-item removal below
        }
      }
      for (const id of cleanIds) {
        await syncQueueDriver.remove(id);
      }
    },
    /**
     * @param {string[]} ids
     */
    async markCompleted(ids) {
      return this.markCompletedBatch(ids);
    },
    /**
     * Records failed push attempts in a single write transaction and schedules exponential backoff.
     * @param {Array<{ id: string, errorMsg: string, nextRetryAt?: string }>} entries
     */
    async markFailedBatch(entries) {
      if (!Array.isArray(entries) || entries.length === 0) return [];
      const all = await syncQueueDriver.getAll();
      const byId = new Map(all.map((item) => [item.id, item]));
      const updated = [];
      for (const entry of entries) {
        const existing = byId.get(entry.id);
        if (!existing) continue;
        const attempts = (existing.attempts || 0) + 1;
        const backoffMs = Math.min(60 * 60 * 1000, Math.pow(2, Math.min(attempts, 6)) * 15000);
        const retryIso = entry.nextRetryAt || new Date(Date.now() + backoffMs).toISOString();
        updated.push({
          ...existing,
          status: /** @type {const} */ ('failed'),
          attempts,
          last_error: String(entry.errorMsg || 'Push failed').slice(0, 300),
          next_retry_at: retryIso,
        });
      }
      if (updated.length > 0) {
        await syncQueueDriver.putMany(updated);
      }
      return updated;
    },
    /**
     * Records a failed push attempt and schedules exponential backoff without dropping the item.
     * @param {string} id
     * @param {string} errorMsg
     * @param {string} [nextRetryAt]
     */
    async markFailed(id, errorMsg, nextRetryAt) {
      const updated = await this.markFailedBatch([{ id, errorMsg, nextRetryAt }]);
      return updated[0] || null;
    },
    remove: (/** @type {string} */ id) => syncQueueDriver.remove(id),
    count: () => syncQueueDriver.count(),
    clear: () => syncQueueDriver.clear(),
  };

  const syncMeta = {
    /**
     * @returns {Promise<import('../../types/models.js').SyncMetaState>}
     */
    async get() {
      const existing = await syncMetaDriver.get(SYNC_META_RECORD_KEY);
      if (existing) return existing;
      const now = new Date().toISOString();
      /** @type {import('../../types/models.js').SyncMetaState} */
      const fresh = {
        id: SYNC_META_RECORD_KEY,
        deviceId: createId('dev'),
        targetUrl: '',
        updatedAt: now,
      };
      await syncMetaDriver.put(fresh);
      return fresh;
    },
    /**
     * @param {Partial<Omit<import('../../types/models.js').SyncMetaState, 'id'>>} patch
     * @returns {Promise<import('../../types/models.js').SyncMetaState>}
     */
    async update(patch) {
      const prev = await syncMeta.get();
      /** @type {import('../../types/models.js').SyncMetaState} */
      const next = {
        ...prev,
        ...patch,
        id: SYNC_META_RECORD_KEY,
        deviceId: patch.deviceId || prev.deviceId || createId('dev'),
        updatedAt: new Date().toISOString(),
      };
      await syncMetaDriver.put(next);
      return next;
    },
    async getOrCreateDeviceId() {
      const meta = await syncMeta.get();
      return meta.deviceId;
    },
    clear: () => syncMetaDriver.clear(),
  };

  /**
   * Computes counts & sampled byte estimates across all v5 structured repositories.
   */
  async function getStats() {
    const SAMPLE_LIMIT = 50;
    const [
      catalogCount,
      catalogSample,
      stagedCount,
      stagedSample,
      overrideCount,
      eventCount,
      queueCount,
    ] = await Promise.all([
      catalogDriver.count(),
      catalogDriver.sample(SAMPLE_LIMIT),
      stagedBooksDriver.count(),
      stagedBooksDriver.sample(SAMPLE_LIMIT),
      overridesDriver.count(),
      eventsDriver.count(),
      syncQueueDriver.count(),
    ]);
    /**
     * @param {number} total
     * @param {any[]} rows
     */
    const estimateTotalBytes = (total, rows) => {
      if (total <= 0 || rows.length === 0) return 0;
      const sampleBytes = estimateUtf8Bytes(rows);
      return total <= rows.length ? sampleBytes : Math.round((sampleBytes / rows.length) * total);
    };
    return {
      catalogBooksCount: catalogCount,
      catalogBooksBytes: estimateTotalBytes(catalogCount, catalogSample),
      stagedBooksCount: stagedCount,
      stagedBooksBytes: estimateTotalBytes(stagedCount, stagedSample),
      overridesCount: overrideCount,
      eventsCount: eventCount,
      syncQueueCount: queueCount,
    };
  }

  async function clearAll() {
    await Promise.all([
      catalogBooks.clear(),
      stagedBooks.clear(),
      overrides.clear(),
      events.clear(),
      syncQueue.clear(),
      syncMeta.clear(),
    ]);
  }

  return {
    catalogBooks,
    stagedBooks,
    overrides,
    events,
    syncQueue,
    syncMeta,
    getStats,
    clearAll,
  };
}
