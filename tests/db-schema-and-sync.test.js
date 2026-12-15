/**
 * @fileoverview Unit tests for v4 structured local database schema, migrations,
 * repositories (catalog_books, overrides, events, sync_queue, sync_meta), and read-time override overlays.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CURRENT_SCHEMA_VERSION } from '../src/types/models.js';
import {
  DB_NAME,
  DB_STORES,
  DB_VERSION,
  applyBookOverrides,
  applyDatabaseSchemaUpgrade,
  diffBookFieldOverrides,
  mergeCatalogWithOverrides,
  normalizeCatalogBookRecord,
  resolveCanonicalBookKey,
} from '../src/core/db/schema.js';
import { createDatabaseRepositories } from '../src/core/db/repositories.js';
import { createStorageAdapter } from '../src/core/storage.js';
import { createTestStore } from './helpers/test-fixture.js';
import {
  SYNC_24H_MS,
  createSyncService,
  isBulkSyncDue,
  validateSyncEndpointUrl,
} from '../src/core/sync-service.js';

describe('Structured Local Database Schema v5 & Repositories', () => {
  it('exposes DB_VERSION = 5 aligned with CURRENT_SCHEMA_VERSION and all structured stores', () => {
    assert.equal(DB_NAME, 'library_rotation_db');
    assert.equal(DB_VERSION, 5);
    assert.equal(CURRENT_SCHEMA_VERSION, 5);
    assert.equal(DB_STORES.CATALOG_BOOKS, 'catalog_books');
    assert.equal(DB_STORES.STAGED_BOOKS, 'staged_books');
    assert.equal(DB_STORES.OVERRIDES, 'overrides');
    assert.equal(DB_STORES.EVENTS, 'events');
    assert.equal(DB_STORES.SYNC_QUEUE, 'sync_queue');
    assert.equal(DB_STORES.SYNC_META, 'sync_meta');
    assert.equal(DB_STORES.AUDIO_BLOBS, 'audio_blobs');
  });

  it('creates all structured schema stores and indexes cleanly while preserving existing stores', () => {
    /** @type {Set<string>} */
    const deleted = new Set();
    /** @type {Map<string, { indexes: string[] }>} */
    const stores = new Map([
      ['app_state', { indexes: [] }],
      ['audio_blobs', { indexes: [] }],
    ]);

    const fakeDb = /** @type {any} */ ({
      objectStoreNames: {
        contains: (/** @type {string} */ name) => stores.has(name),
      },
      deleteObjectStore: (/** @type {string} */ name) => {
        deleted.add(name);
        stores.delete(name);
      },
      createObjectStore: (/** @type {string} */ name) => {
        const meta = { indexes: /** @type {string[]} */ ([]) };
        stores.set(name, meta);
        return {
          indexNames: {
            contains: (/** @type {string} */ idxName) => meta.indexes.includes(idxName),
          },
          createIndex: (/** @type {string} */ idxName) => {
            meta.indexes.push(idxName);
          },
        };
      },
    });

    applyDatabaseSchemaUpgrade(fakeDb, null);

    assert.equal(deleted.size, 0, 'Schema upgrade must preserve existing stores cleanly');

    for (const storeName of Object.values(DB_STORES)) {
      assert.equal(stores.has(storeName), true, `Expected store ${storeName} to exist after upgrade`);
    }
    assert.ok(stores.get(DB_STORES.CATALOG_BOOKS)?.indexes.includes('by_isbn13'));
    assert.ok(stores.get(DB_STORES.STAGED_BOOKS)?.indexes.includes('by_isbn13'));
    assert.ok(stores.get(DB_STORES.OVERRIDES)?.indexes.includes('by_bookKey'));
    assert.ok(stores.get(DB_STORES.EVENTS)?.indexes.includes('by_eventType'));
    assert.ok(stores.get(DB_STORES.SYNC_QUEUE)?.indexes.includes('by_nextRetryAt'));
  });

  it('upgrades v4 to v5 non-destructively while creating staged_books', () => {
    /** @type {Set<string>} */
    const deleted = new Set();
    /** @type {Map<string, { indexes: string[] }>} */
    const stores = new Map([
      ['app_state', { indexes: [] }],
      ['books', { indexes: ['by_isbn13'] }],
      ['book_payloads', { indexes: ['by_savedAt'] }],
      ['catalog_books', { indexes: ['by_isbn13'] }],
      ['overrides', { indexes: ['by_bookKey'] }],
      ['events', { indexes: ['by_eventType'] }],
      ['sync_queue', { indexes: ['by_nextRetryAt'] }],
      ['sync_meta', { indexes: [] }],
      ['audio_blobs', { indexes: [] }],
    ]);

    const fakeDb = /** @type {any} */ ({
      objectStoreNames: {
        contains: (/** @type {string} */ name) => stores.has(name),
      },
      deleteObjectStore: (/** @type {string} */ name) => {
        deleted.add(name);
        stores.delete(name);
      },
      createObjectStore: (/** @type {string} */ name) => {
        const meta = { indexes: /** @type {string[]} */ ([]) };
        stores.set(name, meta);
        return {
          indexNames: {
            contains: (/** @type {string} */ idxName) => meta.indexes.includes(idxName),
          },
          createIndex: (/** @type {string} */ idxName) => {
            meta.indexes.push(idxName);
          },
        };
      },
    });

    applyDatabaseSchemaUpgrade(fakeDb, null);

    assert.equal(deleted.size, 0, 'v4 -> v5 upgrade must preserve all existing stores');
    assert.equal(stores.has(DB_STORES.STAGED_BOOKS), true);
    assert.ok(stores.get(DB_STORES.STAGED_BOOKS)?.indexes.includes('by_isbn13'));
    assert.ok(stores.get(DB_STORES.STAGED_BOOKS)?.indexes.includes('by_source'));
  });

  it('normalizes catalog records with optional neighbors and merges overrides at read-time without mutating canonical records', async () => {
    const repos = createDatabaseRepositories({ forceMemory: true });

    const canonical = normalizeCatalogBookRecord({
      book_key: '9780064430173',
      isbn_13: '9780064430173',
      title: 'Goodnight Moon',
      authors: ['Margaret Wise Brown'],
      published_year: 1947,
      language: 'en',
      page_count: 32,
      tags: ['bedtime', 'classics'],
      neighbors: [
        { book_key: '9780060207052', score: 0.91, reason: 'Calm bedtime rhythm' },
      ],
      source: 'canonical_catalog',
    });

    await repos.catalogBooks.upsert(canonical);
    const fetched = await repos.catalogBooks.getByIsbn13('9780064430173');
    assert.ok(fetched);
    assert.equal(fetched?.neighbors?.length, 1);
    assert.equal(fetched?.language, 'english');

    const ovr1 = await repos.overrides.put({
      book_id: 'cat_9780064430173',
      book_key: '9780064430173',
      field_name: 'title',
      old_value: 'Goodnight Moon',
      new_value: 'Goodnight Moon (Board Edition)',
      status: 'pending',
      updated_at: '2026-12-01T10:00:00.000Z',
    });
    const ovrRejected = await repos.overrides.put({
      book_id: 'cat_9780064430173',
      book_key: '9780064430173',
      field_name: 'title',
      old_value: 'Goodnight Moon',
      new_value: 'Rejected Title',
      status: 'rejected',
      updated_at: '2026-12-02T10:00:00.000Z',
    });

    const mergedSingle = applyBookOverrides(fetched, [ovr1, ovrRejected]);
    assert.equal(mergedSingle.title, 'Goodnight Moon (Board Edition)');
    assert.equal(fetched?.title, 'Goodnight Moon', 'Canonical object must not be mutated');

    const mergedList = mergeCatalogWithOverrides([fetched], [ovr1, ovrRejected]);
    assert.equal(mergedList[0].title, 'Goodnight Moon (Board Edition)');
    assert.equal(fetched?.title, 'Goodnight Moon');

    await repos.overrides.markSynced([ovr1.id]);
    const listAfterSync = await repos.overrides.list({ bookKey: '9780064430173' });
    const syncedItem = listAfterSync.find((o) => o.id === ovr1.id);
    assert.equal(syncedItem?.status, 'synced');
  });

  it('computes field-level override diffs, appends immutable events, and manages sync_queue retries & completion', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const { repositories } = storage;

    const prevBook = {
      id: 'bk_100',
      isbn13: '9780140501827',
      title: 'Make Way for Ducklings',
      authors: ['Robert McCloskey'],
      pageCount: 68,
      format: 'hardcover',
    };
    const nextBook = {
      ...prevBook,
      title: 'Make Way for Ducklings (Anniversary)',
      pageCount: 72,
    };

    const deviceId = await repositories.syncMeta.getOrCreateDeviceId();
    assert.ok(deviceId.startsWith('dev_'));
    assert.equal(resolveCanonicalBookKey(prevBook), '9780140501827');

    const diffs = diffBookFieldOverrides(prevBook, nextBook, {
      profileId: 'prof_1',
      deviceId,
    });
    assert.equal(diffs.length, 2);
    assert.deepEqual(
      diffs.map((d) => d.field_name).sort(),
      ['pageCount', 'title']
    );
    await repositories.overrides.putMany(diffs);

    await repositories.events.append({
      event_type: 'heart',
      signal_kind: 'explicit',
      book_id: 'bk_100',
      book_key: '9780140501827',
      profile_id: 'prof_1',
      device_id: deviceId,
      payload: { loved: true },
    });
    await repositories.events.append({
      event_type: 'book_open',
      signal_kind: 'implicit',
      book_id: 'bk_100',
      book_key: '9780140501827',
      profile_id: 'prof_1',
      device_id: deviceId,
    });

    const explicitEvents = await repositories.events.list({ signalKind: 'explicit' });
    assert.equal(explicitEvents.length, 1);
    assert.equal(explicitEvents[0].event_type, 'heart');

    const q1 = await repositories.syncQueue.enqueue({
      entity_type: 'override',
      entity_id: diffs[0].id,
      action: 'upsert',
      payload: diffs[0],
    });
    const q2 = await repositories.syncQueue.enqueue({
      entity_type: 'event',
      entity_id: explicitEvents[0].id,
      action: 'append',
      payload: explicitEvents[0],
    });

    const futureRetry = new Date(Date.now() + 60_000).toISOString();
    await repositories.syncQueue.markFailed(q1.id, 'Offline', futureRetry);

    // Only q2 is immediately eligible before q1's retry window
    const dueNow = await repositories.syncQueue.listPending(Date.now());
    assert.deepEqual(
      dueNow.map((i) => i.id),
      [q2.id]
    );

    // After backoff window expires, both appear
    const dueLater = await repositories.syncQueue.listPending(Date.now() + 120_000);
    assert.equal(dueLater.length, 2);

    await repositories.syncQueue.markCompleted([q1.id, q2.id]);
    assert.equal(await repositories.syncQueue.count(), 0);
  });
});

describe('Push Sync Service & Store Event Hooks', () => {
  it('validates push endpoint URLs securely', () => {
    assert.equal(validateSyncEndpointUrl('').valid, true);
    assert.equal(validateSyncEndpointUrl('https://sync.example.workers.dev/push').valid, true);
    assert.equal(validateSyncEndpointUrl('http://localhost:8787/push').valid, true);
    assert.equal(validateSyncEndpointUrl('http://127.0.0.1:8787/push').valid, true);
    assert.equal(validateSyncEndpointUrl('http://remote.example.com/push').valid, false);
    assert.equal(validateSyncEndpointUrl('https://user:pass@sync.example.com/push').valid, false);
    assert.equal(validateSyncEndpointUrl('javascript:alert(1)').valid, false);
  });

  it('batches rapid explicit updates via debounced push-on-change and clears queue on 200 OK', async () => {
    const repositories = createDatabaseRepositories({ forceMemory: true });
    /** @type {Array<{ url: string, body: any }>} */
    const requests = [];

    const syncSvc = createSyncService({
      repositories,
      getSettings: () =>
        /** @type {any} */ ({
          syncEndpointUrl: 'https://worker.example.dev/bunko-push',
          syncAutoPush: true,
          sync24hCatchUp: true,
        }),
      debounceMs: 25,
      fetcher: /** @type {any} */ (async (/** @type {string} */ url, /** @type {any} */ init) => {
        requests.push({ url, body: JSON.parse(String(init.body || '{}')) });
        return { ok: true, status: 200 };
      }),
    });

    await syncSvc.recordInteractionEvent({
      event_type: 'heart',
      signal_kind: 'explicit',
      book: { id: 'b1', isbn13: '9780064430173', title: 'Goodnight Moon' },
      profileId: 'p1',
      payload: { loved: true },
    });
    await syncSvc.enqueueBookOverrides([
      {
        id: 'ovr_1',
        book_id: 'b1',
        book_key: '9780064430173',
        field_name: 'pageCount',
        old_value: 30,
        new_value: 32,
        status: 'pending',
        updated_at: new Date().toISOString(),
      },
    ]);

    // Wait briefly for debounce timer to flush a single batched request
    await new Promise((r) => setTimeout(r, 80));

    assert.equal(requests.length, 1, 'Rapid explicit actions should collapse into one batched POST');
    assert.equal(requests[0].url, 'https://worker.example.dev/bunko-push');
    assert.equal(requests[0].body.events.length, 1); // heart event pushed cleanly
    assert.equal(requests[0].body.overrides.length, 1);
    assert.equal(await repositories.events.count(), 2); // heart + override_submitted recorded locally

    const status = await syncSvc.getStatus();
    assert.equal(status.pendingCount, 0);
    assert.equal(status.pendingOverridesCount, 0);
    assert.equal(status.lastPushCount, 2);
    assert.ok(status.lastPushedAt);
  });

  it('retains queue on failure with backoff and runs 24h bulk catch-up when elapsed', async () => {
    const repositories = createDatabaseRepositories({ forceMemory: true });
    let shouldFail = true;
    let pushCalls = 0;

    const syncSvc = createSyncService({
      repositories,
      getSettings: () =>
        /** @type {any} */ ({
          syncEndpointUrl: 'https://worker.example.dev/bunko-push',
          syncAutoPush: false,
          sync24hCatchUp: true,
        }),
      fetcher: /** @type {any} */ (async () => {
        pushCalls += 1;
        if (shouldFail) {
          return { ok: false, status: 503 };
        }
        return { ok: true, status: 200 };
      }),
    });

    await syncSvc.recordInteractionEvent({
      event_type: 'book_open',
      signal_kind: 'implicit',
      book: { id: 'b2', isbn13: '9780140501827', title: 'Make Way for Ducklings' },
      profileId: 'p1',
      triggerAutoPush: false,
    });

    const t0 = Date.UTC(2026, 11, 10, 12, 0, 0);
    const failRes = await syncSvc.flushQueue({ nowMs: t0 });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.retainedCount, 1);

    const statusAfterFail = await syncSvc.getStatus();
    assert.equal(statusAfterFail.pendingCount, 1);
    assert.match(String(statusAfterFail.lastError || ''), /503/);

    // Retry fails inside backoff window when not forced, succeeds cleanly once backoff elapses
    shouldFail = false;
    const okRes = await syncSvc.flushQueue({ nowMs: t0 + 120_000 });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.pushedCount, 1);
    assert.equal(await repositories.syncQueue.count(), 0);

    // Enqueue another implicit event and verify 24h catch-up threshold
    await syncSvc.recordInteractionEvent({
      event_type: 'book_open',
      signal_kind: 'implicit',
      book: { id: 'b3', isbn13: '9780394800011', title: 'The Cat in the Hat' },
      profileId: 'p1',
      triggerAutoPush: false,
    });

    const within24h = await syncSvc.runStartupCheck({ nowMs: t0 + 120_000 + 60 * 60 * 1000 });
    assert.equal(within24h.skipped, true);
    assert.equal(isBulkSyncDue(await repositories.syncMeta.get(), t0 + 120_000 + SYNC_24H_MS + 1000, 1), true);

    const callsBeforeCatchUp = pushCalls;
    const catchUpRes = await syncSvc.runStartupCheck({ nowMs: t0 + 120_000 + SYNC_24H_MS + 1000 });
    assert.equal(catchUpRes.ok, true);
    assert.equal(pushCalls, callsBeforeCatchUp + 1);
  });

  it('store hooks record overrides, staged books, explicit signals, and implicit book opens', async () => {
    const store = await createTestStore(undefined, { syncDebounceMs: 10000 });
    await store.updateSettings({ syncEndpointUrl: '', syncAutoPush: false });

    const created = await store.addManualBook({
      title: 'Curious George',
      authors: ['H. A. Rey'],
      isbn: '9780395150238',
      format: 'hardcover',
      readingStage: 'picture-book',
      tags: ['animals'],
      pageCount: 56,
      collectionStatus: 'owned',
    });

    await store.updateBook(created.id, { pageCount: 64, edition: 'Bedtime edition' });
    await store.toggleBookLoved(created.id);
    await store.setUserRating(created.id, 5);
    await store.recordBookOpen(created.id);

    const repos = store.getRepositories();
    const overrides = await repos.overrides.listForBook('9780395150238');
    assert.ok(overrides.some((o) => o.field_name === 'pageCount' && o.new_value === 64 && o.old_value === 56));

    const events = await repos.events.list({ bookId: created.id });
    const eventTypes = new Set(events.map((e) => e.event_type));
    assert.ok(eventTypes.has('book_added'));
    assert.ok(eventTypes.has('override_submitted'));
    assert.ok(eventTypes.has('heart'));
    assert.ok(eventTypes.has('rating'));
    assert.ok(eventTypes.has('book_open'));

    const inReadOnlyCatalog = await repos.catalogBooks.get('9780395150238');
    assert.equal(inReadOnlyCatalog, null, 'Uncataloged manual book must not write to catalog_books');
    const staged = await repos.stagedBooks.get('9780395150238');
    assert.ok(staged, 'Uncataloged manual book must be saved into staged_books');
    assert.equal(staged?.source, 'staged');

    const queueCount = await repos.syncQueue.count();
    assert.ok(queueCount >= 5);
  });
});
