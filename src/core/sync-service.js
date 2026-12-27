/**
 * @fileoverview Decoupled outbox push & reconciliation service for Bunko PWA.
 * Logs explicit and implicit user events, field-level book overrides, and staged
 * book additions to structured IndexedDB tables and pushes batched payloads to a
 * configurable webhook/Worker endpoint for downstream `bunko-metadata` reconciliation.
 */

import {
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
} from '../types/models.js';
import { resolveCanonicalBookKey } from './db/schema.js';

export const SYNC_24H_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_SYNC_DEBOUNCE_MS = 1500;
const BOOK_OPEN_DEDUPE_MS = 30 * 1000;

/**
 * Validates a user-configured push/reconciliation endpoint URL.
 * Empty strings are valid (sync disabled / local-only). Non-empty URLs must be
 * HTTPS or local development HTTP (`localhost`, `127.0.0.1`, `[::1]`) without
 * embedded credentials.
 *
 * @param {string | undefined | null} rawUrl
 * @returns {{ valid: boolean, url: string, error?: string }}
 */
export function validateSyncEndpointUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, url: '' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      url: trimmed,
      error: 'Enter a valid URL (for example, https://sync.example.workers.dev/push).',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      url: trimmed,
      error: 'Endpoint URLs must not contain embedded username or password credentials.',
    };
  }

  const isLocalHost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]';

  if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocalHost)) {
    return { valid: true, url: parsed.toString() };
  }

  return {
    valid: false,
    url: trimmed,
    error: 'Use an HTTPS endpoint URL (or http://localhost for local testing).',
  };
}

/**
 * Checks whether > 24 hours has elapsed since the last successful push (or no push has occurred yet).
 * @param {import('../types/models.js').SyncMetaState | null | undefined} meta
 * @param {number} [nowMs]
 * @returns {boolean}
 */
export function is24hWindowElapsed(meta, nowMs = Date.now()) {
  if (!meta?.lastPushedAt) return true;
  const lastMs = Date.parse(meta.lastPushedAt);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs > SYNC_24H_MS;
}

/**
 * Determines whether a periodic 24h catch-up push should execute right now.
 * @param {import('../types/models.js').SyncMetaState | null | undefined} meta
 * @param {number} [nowMs]
 * @param {number} [pendingCount]
 * @returns {boolean}
 */
export function isBulkSyncDue(meta, nowMs = Date.now(), pendingCount = 0) {
  if (pendingCount <= 0) return false;
  return is24hWindowElapsed(meta, nowMs);
}

/**
 * Projects a client `Book` record into a compact `bunko-metadata`-aligned payload
 * suitable for staged catalog storage and server reconciliation (omitting local blobs/logs).
 *
 * @param {import('../types/models.js').Book} book
 * @param {{ source?: 'canonical_catalog' | 'staged' | 'external' }} [opts]
 * @returns {Record<string, any>}
 */
export function bookToReconciliationPayload(book, opts = {}) {
  const bookKey = resolveCanonicalBookKey(book) || book.id;
  const seriesName = getBookSeriesName(book);
  const seriesNumber = book.series?.number;
  const serializedDimensions =
    typeof book.dimensions === 'string'
      ? book.dimensions.trim()
      : book.dimensions && typeof book.dimensions === 'object'
        ? [book.dimensions.height, book.dimensions.width, book.dimensions.thickness]
            .filter((p) => p !== undefined && p !== null && String(p).trim() !== '')
            .map((p) => String(p).trim())
            .join(' × ')
        : '';
  return {
    book_key: bookKey,
    id: book.id,
    ...(book.isbn13 ? { isbn_13: book.isbn13 } : {}),
    ...(book.isbn10 ? { isbn_10: book.isbn10 } : {}),
    ...(book.openLibraryWorkKey ? { open_library_work_key: book.openLibraryWorkKey } : {}),
    ...(book.wikidataQid ? { wikidata_qid: book.wikidataQid } : {}),
    title: book.title,
    ...(book.subtitle ? { subtitle: book.subtitle } : {}),
    authors: Array.isArray(book.authors) ? [...book.authors] : [],
    ...(Array.isArray(book.contributors) && book.contributors.length > 0
      ? { contributors: book.contributors.map((c) => ({ ...c })) }
      : {}),
    ...(typeof book.publishedYear === 'number' ? { published_year: book.publishedYear } : {}),
    ...(book.publisher ? { publisher: book.publisher } : {}),
    ...(book.language ? { language: book.language } : {}),
    ...(typeof book.pageCount === 'number' ? { page_count: book.pageCount } : {}),
    ...(book.format ? { format: book.format } : {}),
    ...(book.edition ? { edition: book.edition } : {}),
    ...(serializedDimensions ? { dimensions: serializedDimensions } : {}),
    ...(getBookSynopsis(book) ? { description: getBookSynopsis(book) } : {}),
    subjects: getBookSubjects(book),
    tags: getBookTagSlugs(book),
    ...(seriesName ? { series_name: seriesName } : {}),
    ...(seriesNumber !== undefined && seriesNumber !== null ? { series_number: seriesNumber } : {}),
    ...(typeof book.ageMin === 'number' ? { age_min: book.ageMin } : {}),
    ...(typeof book.ageMax === 'number' ? { age_max: book.ageMax } : {}),
    ...(book.readingStage ? { reading_stage: book.readingStage } : {}),
    ...(book.coverUrl ? { cover_url: book.coverUrl } : {}),
    ...(book.collectionStatus ? { collection_status: book.collectionStatus } : {}),
    source: opts.source || 'staged',
  };
}

/**
 * @typedef {Object} SyncStatusSnapshot
 * @property {string} targetUrl
 * @property {boolean} isValidUrl
 * @property {string} [urlError]
 * @property {string} deviceId
 * @property {number} pendingCount
 * @property {number} readyCount
 * @property {number} failedCount
 * @property {number} eventsCount
 * @property {number} overridesCount
 * @property {number} pendingOverridesCount
 * @property {string | undefined} lastPushedAt
 * @property {string | undefined} lastAttemptedAt
 * @property {string | undefined} lastError
 * @property {number} lastPushCount
 * @property {boolean} isSyncing
 */

/**
 * Creates a decoupled sync & outbox service backed by the v5 database repositories.
 *
 * @param {{
 *   repositories: ReturnType<typeof import('./db/repositories.js').createDatabaseRepositories>,
 *   getSettings: () => import('../types/models.js').AppSettings | undefined,
 *   fetcher?: typeof fetch,
 *   debounceMs?: number,
 * }} options
 */
export function createSyncService(options) {
  const { repositories, getSettings } = options;
  const fetcher = options.fetcher || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const debounceMs =
    typeof options.debounceMs === 'number' && options.debounceMs >= 0
      ? options.debounceMs
      : DEFAULT_SYNC_DEBOUNCE_MS;

  /** @type {Set<() => void>} */
  const listeners = new Set();
  /** @type {ReturnType<typeof setTimeout> | null} */
  let debounceTimer = null;
  /** @type {Promise<Record<string, any>> | null} */
  let inFlightFlush = null;
  let isSyncing = false;
  /** @type {Map<string, number>} */
  const recentOpenTimestamps = new Map();

  function emit() {
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // isolate subscriber UI errors
      }
    }
  }

  /**
   * Resolves the active sync target URL from AppSettings (or falls back to stored SyncMetaState).
   * @param {import('../types/models.js').SyncMetaState} [meta]
   */
  function resolveTargetUrl(meta) {
    const settingsUrl = getSettings?.()?.syncEndpointUrl;
    if (typeof settingsUrl === 'string') {
      return settingsUrl.trim();
    }
    return String(meta?.targetUrl || '').trim();
  }

  function cancelScheduledPush() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  /**
   * Schedules a debounced push-on-change flush when a valid endpoint URL is configured.
   * Rapid edits collapse into a single batch request.
   *
   * @param {{ immediate?: boolean }} [opts]
   */
  function schedulePush(opts = {}) {
    const settings = getSettings?.();
    if (settings?.syncAutoPush === false && !opts.immediate) return;
    const rawUrl = resolveTargetUrl();
    const validation = validateSyncEndpointUrl(rawUrl);
    if (!validation.url || !validation.valid) return;

    cancelScheduledPush();
    const delay = opts.immediate ? 0 : debounceMs;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void flushQueue();
    }, delay);
    if (debounceTimer && typeof /** @type {any} */ (debounceTimer).unref === 'function') {
      /** @type {any} */ (debounceTimer).unref();
    }
  }

  /**
   * Returns a full reactive snapshot of queue, override, event, and remote push state.
   * @returns {Promise<SyncStatusSnapshot>}
   */
  async function getStatus() {
    const [meta, queueItems, eventsCount, allOverrides] = await Promise.all([
      repositories.syncMeta.get(),
      repositories.syncQueue.listAll(),
      repositories.events.count(),
      repositories.overrides.list(),
    ]);

    const rawUrl = resolveTargetUrl(meta);
    const validation = validateSyncEndpointUrl(rawUrl);
    const failedCount = queueItems.filter((item) => item.status === 'failed').length;
    const readyCount = Math.max(0, queueItems.length - failedCount);
    const pendingOverridesCount = allOverrides.filter((o) => o.status === 'pending').length;

    return {
      targetUrl: validation.url,
      isValidUrl: validation.valid,
      ...(validation.error ? { urlError: validation.error } : {}),
      deviceId: meta.deviceId,
      pendingCount: queueItems.length,
      readyCount,
      failedCount,
      eventsCount,
      overridesCount: allOverrides.length,
      pendingOverridesCount,
      lastPushedAt: meta.lastPushedAt,
      lastAttemptedAt: meta.lastAttemptedAt,
      lastError: meta.lastError,
      lastPushCount: meta.lastPushCount ?? 0,
      isSyncing,
    };
  }

  /**
   * Stages a newly added/external/manual book in `staged_books` when not already in read-only
   * `catalog_books`, appends an explicit `book_added` event (plus `wishlist` when applicable),
   * and enqueues it for `bunko-metadata` reconciliation.
   *
   * @param {import('../types/models.js').Book} book
   * @param {{ profileId?: string, collectionStatus?: string, source?: 'staged' | 'external' }} [opts]
   */
  async function enqueueBookAdded(book, opts = {}) {
    if (!book || !book.id) return null;
    const deviceId = await repositories.syncMeta.getOrCreateDeviceId();
    const bookKey = resolveCanonicalBookKey(book) || book.id;
    const payload = bookToReconciliationPayload(book, { source: opts.source || 'staged' });

    // Never write user-added/scanned/external books into read-only `catalog_books`; stage in `staged_books`
    const existingCatalog = await repositories.catalogBooks.get(bookKey);
    if (!existingCatalog) {
      await repositories.stagedBooks.upsert({
        ...payload,
        source: opts.source || 'staged',
      });
    }

    await repositories.events.append({
      event_type: 'book_added',
      signal_kind: 'explicit',
      book_id: book.id,
      book_key: bookKey,
      profile_id: opts.profileId,
      device_id: deviceId,
      payload: {
        title: book.title,
        collection_status: opts.collectionStatus || book.collectionStatus || 'owned',
      },
    });

    const collectionStatus = opts.collectionStatus || book.collectionStatus;
    if (collectionStatus === 'wishlist') {
      await repositories.events.append({
        event_type: 'wishlist',
        signal_kind: 'explicit',
        book_id: book.id,
        book_key: bookKey,
        profile_id: opts.profileId,
        device_id: deviceId,
        payload: { title: book.title },
      });
    }

    const queued = await repositories.syncQueue.enqueue({
      entity_type: 'book',
      entity_id: book.id,
      action: 'upsert',
      payload: {
        ...payload,
        device_id: deviceId,
        ...(opts.profileId ? { profile_id: opts.profileId } : {}),
      },
    });

    emit();
    if (getSettings?.()?.syncAutoPush !== false) {
      schedulePush();
    }
    return queued;
  }

  /**
   * Persists field-level `BookOverrideRecord[]` edits, logs an `override_submitted` event,
   * and enqueues them for push/reconciliation.
   *
   * @param {import('../types/models.js').BookOverrideRecord[]} diffs
   */
  async function enqueueBookOverrides(diffs) {
    if (!Array.isArray(diffs) || diffs.length === 0) return [];
    const deviceId = await repositories.syncMeta.getOrCreateDeviceId();
    const enriched = diffs.map((ovr) => ({
      ...ovr,
      device_id: ovr.device_id || deviceId,
      status: /** @type {const} */ ('pending'),
    }));

    await repositories.overrides.putMany(enriched);

    const sample = enriched[0];
    await repositories.events.append({
      event_type: 'override_submitted',
      signal_kind: 'explicit',
      book_id: sample.book_id,
      book_key: sample.book_key,
      profile_id: sample.profile_id,
      device_id: deviceId,
      payload: {
        fields: enriched.map((d) => d.field_name),
        count: enriched.length,
      },
    });

    for (const ovr of enriched) {
      await repositories.syncQueue.enqueue({
        entity_type: 'override',
        entity_id: ovr.id,
        action: 'upsert',
        payload: ovr,
      });
    }

    emit();
    if (getSettings?.()?.syncAutoPush !== false) {
      schedulePush();
    }
    return enriched;
  }

  /**
   * Appends a single explicit or implicit user interaction event (`heart`, `wishlist`, `rating`,
   * `book_open`, `audio_save`, `reading_status`, `note_added`) and optionally enqueues it.
   *
   * @param {{
   *   event_type: import('../types/models.js').UserEventType,
   *   signal_kind: import('../types/models.js').UserEventSignalKind,
   *   book?: Record<string, any> | null,
   *   bookId?: string,
   *   profileId?: string,
   *   payload?: Record<string, any>,
   *   enqueueSync?: boolean,
   *   triggerAutoPush?: boolean,
   * }} input
   */
  async function recordInteractionEvent(input) {
    if (!input || !input.event_type) return null;
    const bookId = String(input.book?.id || input.bookId || '').trim() || undefined;
    const bookKey =
      (input.book ? resolveCanonicalBookKey(input.book) : '') || bookId || undefined;
    const profileId = String(input.profileId || '').trim() || undefined;

    // Deduplicate rapid repeated book_open events for the same book/profile within 30s
    if (input.event_type === 'book_open' && bookId) {
      const dedupeKey = `${profileId || 'shared'}::${bookId}`;
      const nowMs = Date.now();
      const prevMs = recentOpenTimestamps.get(dedupeKey) || 0;
      if (nowMs - prevMs < BOOK_OPEN_DEDUPE_MS) {
        return null;
      }
      recentOpenTimestamps.set(dedupeKey, nowMs);
      if (recentOpenTimestamps.size > 200) {
        const oldestKey = recentOpenTimestamps.keys().next().value;
        if (oldestKey) recentOpenTimestamps.delete(oldestKey);
      }
    }

    const deviceId = await repositories.syncMeta.getOrCreateDeviceId();
    const event = await repositories.events.append({
      event_type: input.event_type,
      signal_kind: input.signal_kind,
      ...(bookId ? { book_id: bookId } : {}),
      ...(bookKey ? { book_key: bookKey } : {}),
      ...(profileId ? { profile_id: profileId } : {}),
      device_id: deviceId,
      ...(input.payload ? { payload: input.payload } : {}),
    });

    const shouldEnqueue =
      input.enqueueSync !== undefined
        ? Boolean(input.enqueueSync)
        : true;
    if (shouldEnqueue) {
      await repositories.syncQueue.enqueue({
        entity_type: 'event',
        entity_id: event.id,
        action: 'append',
        payload: event,
      });
    }

    emit();

    const shouldTriggerPush =
      input.triggerAutoPush !== undefined
        ? Boolean(input.triggerAutoPush)
        : input.signal_kind === 'explicit';
    if (shouldEnqueue && shouldTriggerPush && getSettings?.()?.syncAutoPush !== false) {
      schedulePush();
    }

    return event;
  }

  /**
   * Pushes ready pending items from `sync_queue` to the configured target URL.
   * Offline or HTTP failures keep all items safely queued with exponential backoff.
   *
   * @param {{ force?: boolean, nowMs?: number }} [opts]
   */
  async function flushQueue(opts = {}) {
    if (inFlightFlush) return inFlightFlush;

    inFlightFlush = (async () => {
      const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
      const meta = await repositories.syncMeta.get();
      const rawUrl = resolveTargetUrl(meta);
      const validation = validateSyncEndpointUrl(rawUrl);

      if (!validation.url) {
        return {
          ok: false,
          skipped: true,
          reason: 'No push endpoint URL configured.',
          pushedCount: 0,
        };
      }
      if (!validation.valid) {
        return {
          ok: false,
          skipped: true,
          reason: validation.error || 'Invalid endpoint URL.',
          pushedCount: 0,
        };
      }
      if (!fetcher) {
        return {
          ok: false,
          skipped: true,
          reason: 'Fetch API unavailable in this environment.',
          pushedCount: 0,
        };
      }

      const pending = opts.force
        ? await repositories.syncQueue.listAll()
        : await repositories.syncQueue.listPending(nowMs);

      if (pending.length === 0) {
        return { ok: true, empty: true, pushedCount: 0 };
      }

      isSyncing = true;
      emit();

      const attemptIso = new Date(nowMs).toISOString();
      /** @type {Record<string, any>[]} */
      const booksBatch = [];
      /** @type {Record<string, any>[]} */
      const overridesBatch = [];
      /** @type {Record<string, any>[]} */
      const eventsBatch = [];

      for (const item of pending) {
        if (item.entity_type === 'book') booksBatch.push(item.payload);
        else if (item.entity_type === 'override') overridesBatch.push(item.payload);
        else eventsBatch.push(item.payload);
      }

      const body = {
        schema_version: 2,
        source_app: 'bunko-pwa',
        device_id: meta.deviceId,
        pushed_at: attemptIso,
        total_items: pending.length,
        books: booksBatch,
        overrides: overridesBatch,
        events: eventsBatch,
      };

      try {
        /** @type {Record<string, string>} */
        const headers = {
          'Content-Type': 'application/json',
        };
        const configuredToken = getSettings?.()?.syncAuthToken;
        const rawToken = typeof configuredToken === 'string' ? configuredToken.trim() : '';
        if (rawToken) {
          headers.Authorization = `Bearer ${rawToken}`;
        }

        const response = await fetcher(validation.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        });

        if (!response || !response.ok) {
          const status = response ? response.status : 0;
          throw new Error(`Sync endpoint responded with HTTP ${status || 'error'}`);
        }

        const queueIds = pending.map((i) => i.id);
        const overrideIds = pending
          .filter((i) => i.entity_type === 'override')
          .map((i) => i.entity_id)
          .filter(Boolean);

        await (typeof repositories.syncQueue.markCompletedBatch === 'function'
          ? repositories.syncQueue.markCompletedBatch(queueIds)
          : repositories.syncQueue.markCompleted(queueIds));
        if (overrideIds.length > 0) {
          await repositories.overrides.markSynced(overrideIds);
        }
        await repositories.syncMeta.update({
          targetUrl: validation.url,
          lastPushedAt: attemptIso,
          lastAttemptedAt: attemptIso,
          lastError: undefined,
          lastPushCount: pending.length,
        });

        return {
          ok: true,
          pushedCount: pending.length,
          pushedAt: attemptIso,
          booksCount: booksBatch.length,
          overridesCount: overridesBatch.length,
          eventsCount: eventsBatch.length,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err || 'Network error');
        const failureEntries = pending.map((item) => {
          const nextAttempts = (item.attempts || 0) + 1;
          const backoffMs = Math.min(60 * 60 * 1000, Math.pow(2, Math.min(nextAttempts, 6)) * 15000);
          return {
            id: item.id,
            errorMsg: message,
            nextRetryAt: new Date(nowMs + backoffMs).toISOString(),
          };
        });
        if (typeof repositories.syncQueue.markFailedBatch === 'function') {
          await repositories.syncQueue.markFailedBatch(failureEntries);
        } else {
          for (const entry of failureEntries) {
            await repositories.syncQueue.markFailed(entry.id, entry.errorMsg, entry.nextRetryAt);
          }
        }
        await repositories.syncMeta.update({
          targetUrl: validation.url,
          lastAttemptedAt: attemptIso,
          lastError: message,
        });
        return {
          ok: false,
          error: message,
          pushedCount: 0,
          retainedCount: pending.length,
        };
      } finally {
        isSyncing = false;
        emit();
      }
    })();

    try {
      return await inFlightFlush;
    } finally {
      inFlightFlush = null;
    }
  }

  /**
   * Startup / resume catch-up check: executes bulk push if `sync24hCatchUp !== false`,
   * a valid target URL is set, pending items exist, and `now - lastPushedAt > 24h` (or never pushed).
   *
   * @param {{ nowMs?: number }} [opts]
   */
  async function runStartupCheck(opts = {}) {
    const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
    const settings = getSettings?.();
    if (settings?.sync24hCatchUp === false) {
      return { skipped: true, reason: '24h catch-up disabled' };
    }
    const meta = await repositories.syncMeta.get();
    const rawUrl = resolveTargetUrl(meta);
    const validation = validateSyncEndpointUrl(rawUrl);
    if (!validation.url || !validation.valid) {
      return { skipped: true, reason: 'No valid sync endpoint configured' };
    }

    const pending = await repositories.syncQueue.listPending(nowMs);
    if (!isBulkSyncDue(meta, nowMs, pending.length)) {
      return {
        skipped: true,
        pendingCount: pending.length,
        reason: pending.length === 0 ? 'Queue is empty' : 'Within 24h sync window',
      };
    }

    return flushQueue({ nowMs });
  }

  return {
    getStatus,
    subscribe(/** @type {() => void} */ listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    enqueueBookAdded,
    enqueueBookOverrides,
    recordInteractionEvent,
    schedulePush,
    cancelScheduledPush,
    flushQueue,
    runStartupCheck,
  };
}
