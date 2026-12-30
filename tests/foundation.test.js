/**
 * @fileoverview Core Foundation Tests:
 * - Data models, ISBN normalizer & validation (ISBN-10, ISBN-13, hyphenation, check digits).
 * - HTML entity escaping & sanitization.
 * - Hash router parsing & query parameter handling.
 * - Storage cascade (IndexedDB -> localStorage -> memory fallback) & state migrations.
 * - Store lifecycle: profile management, duplicate ISBN safeguards, backup export/restore.
 * - Child profile birth date calculation across leap years and birthdays.
 * - Default configuration & constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeIsbn, escapeHtml } from '../src/types/models.js';
import { createRouter, parseHashRoute } from '../src/core/router.js';
import {
  createStorageAdapter,
  deleteBookAudioBlob,
  getDetailedStorageBreakdown,
  isValidAppState,
  migrateState,
  saveBookAudioBlob,
} from '../src/core/storage.js';
import {
  clearVectorCache,
  clearVectorCacheByEngine,
  saveVectorRecords,
} from '../src/features/tagging/vector-store.js';
import { createAppStore } from '../src/core/store.js';
import { createDefaultAppSettings, NUMERIC_BOUNDS } from '../src/config/defaults.js';
import { createTestStorage, createTestStore } from './helpers/test-fixture.js';

describe('Core Foundation & Storage Suite', () => {
  it('normalizeIsbn validates ISBN-13 and converts valid ISBN-10 to ISBN-13', () => {
    const valid13 = normalizeIsbn('978-0-399-21457-8');
    assert.equal(valid13.valid, true);
    assert.equal(valid13.isbn13, '9780399214578');

    const valid10 = normalizeIsbn('0-06-443017-0');
    assert.equal(valid10.valid, true);
    assert.equal(valid10.isbn10, '0064430170');
    assert.equal(valid10.isbn13, '9780064430173');

    const valid10WithX = normalizeIsbn('0-8044-2957-X');
    assert.equal(valid10WithX.valid, true);
    assert.equal(valid10WithX.isbn13, '9780804429573');

    const badCheck = normalizeIsbn('978-0-399-21457-9');
    assert.equal(badCheck.valid, false);
    assert.match(badCheck.error || '', /check digit/i);

    const blank = normalizeIsbn('   ');
    assert.equal(blank.valid, true);
    assert.equal(blank.isbn13, '');
  });

  it('escapeHtml sanitizes special markup characters', () => {
    assert.equal(
      escapeHtml('<script>"alert(\'x\')&"</script>'),
      '&lt;script&gt;&quot;alert(&#39;x&#39;)&amp;&quot;&lt;/script&gt;'
    );
  });

  it('parseHashRoute extracts valid routes, query params, and falls back to home', () => {
    const scanRoute = parseHashRoute('#/scan?mode=isbn-ocr');
    assert.equal(scanRoute.route, 'scan');
    assert.equal(scanRoute.params.get('mode'), 'isbn-ocr');

    const libRoute = parseHashRoute('#/library');
    assert.equal(libRoute.route, 'library');

    const unknownRoute = parseHashRoute('#/nonexistent-tab');
    assert.equal(unknownRoute.route, 'home');

    const emptyRoute = parseHashRoute('');
    assert.equal(emptyRoute.route, 'home');
  });

  it('createRouter tracks scroll memory, supports replace transitions, and restores fallback scroll', () => {
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    /** @type {Array<() => void>} */
    const hashListeners = [];
    /** @type {Array<() => void>} */
    const scrollListeners = [];
    let currentHash = '#/home';
    let currentScrollY = 640;
    let replaceStateCalls = 0;
    let backCalls = 0;
    /** @type {number | null} */
    let lastScrollToY = null;

    globalThis.document = /** @type {any} */ ({ title: '' });
    globalThis.window = /** @type {any} */ ({
      location: {
        get hash() {
          return currentHash;
        },
        set hash(next) {
          currentHash = next;
          for (const fn of hashListeners) fn();
        },
      },
      get scrollY() {
        return currentScrollY;
      },
      /** @param {{ top?: number }} opts */
      scrollTo(opts) {
        if (opts && typeof opts.top === 'number') {
          currentScrollY = opts.top;
          lastScrollToY = opts.top;
        }
      },
      history: {
        state: null,
        /** @param {any} _s @param {string} _t @param {string} url */
        replaceState(_s, _t, url) {
          replaceStateCalls += 1;
          currentHash = url;
        },
        back() {
          backCalls += 1;
          currentHash = '#/home';
          for (const fn of hashListeners) fn();
        },
      },
      /** @param {string} type @param {() => void} fn */
      addEventListener(type, fn) {
        if (type === 'hashchange') hashListeners.push(fn);
        if (type === 'scroll') scrollListeners.push(fn);
      },
    });

    try {
      const r = createRouter();
      /** @type {Array<{ route: string, params: URLSearchParams, navigationType: string }>} */
      const events = [];
      r.subscribe((ev) => events.push(ev));
      r.start();

      // Forward navigate from home -> library saves home scroll (640) and scrolls library top to 0
      r.navigate('library', { hubKind: 'character', hubId: 'bluey', hubName: 'Bluey' });
      assert.equal(r.getSavedScroll('home'), 640);
      assert.equal(lastScrollToY, 0);
      assert.equal(events.at(-1)?.navigationType, 'forward');

      // Switching sibling character uses replaceState without wiping home scroll
      r.navigate(
        'library',
        { hubKind: 'character', hubId: 'peppa', hubName: 'Peppa Pig' },
        { replace: true }
      );
      assert.equal(replaceStateCalls, 1);
      assert.equal(r.getSavedScroll('home'), 640);
      assert.equal(events.at(-1)?.navigationType, 'replace');
      assert.equal(events.at(-1)?.params.get('hubId'), 'peppa');

      // goBackOrNavigate('home') steps back via history.back() when session came from Home
      r.goBackOrNavigate('home');
      assert.equal(backCalls, 1);
      assert.equal(r.getCurrent().route, 'home');
      assert.equal(r.getSavedScroll('home'), 640);

      // Direct forward navigation into home with preserveScroll: true keeps saved scroll
      currentScrollY = 920;
      r.navigate('library');
      assert.equal(r.getSavedScroll('home'), 920);
      r.navigate('home', undefined, { preserveScroll: true });
      assert.equal(r.getSavedScroll('home'), 920);
    } finally {
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
    }
  });

  it('storage adapter initializes empty on clean boot and persists fixture updates in memory fallback', async () => {
    const cleanStorage = createStorageAdapter({ forceMemory: true });
    const cleanInitial = await cleanStorage.load();
    assert.equal(isValidAppState(cleanInitial), true);
    assert.equal(cleanStorage.getBackendName(), 'memory');
    assert.equal(cleanInitial.books.length, 0);
    assert.equal(cleanInitial.profiles.length, 0);

    const storage = await createTestStorage();
    const initial = await storage.load();
    assert.equal(isValidAppState(initial), true);
    assert.equal(storage.getBackendName(), 'memory');
    assert.ok(initial.books.length >= 8);
    assert.equal(initial.profiles.length, 2);

    const migrated = migrateState({ ...initial, activeProfileId: 'missing_profile' });
    assert.equal(migrated.activeProfileId, initial.profiles[0].id);
  });

  it('migrateState preserves multiple active rotations per profile and normalizes invalid statuses', () => {
    /** @type {any} */
    const stateWithMultiActive = {
      schemaVersion: 1,
      updatedAt: '2026-11-08T00:00:00.000Z',
      books: [],
      profiles: [{ id: 'child_1', name: 'Child 1', birthDate: '2022-01-01', readHistoryBookIds: [] }],
      rotations: [
        { id: 'rot_1', profileId: 'child_1', title: 'Shelf 1', status: 'active', bookIds: [] },
        { id: 'rot_2', profileId: 'child_1', title: 'Shelf 2', status: 'active', bookIds: [] },
        { id: 'rot_3', profileId: 'child_1', title: 'Shelf 3', status: 'unknown', bookIds: [] },
      ],
      activeProfileId: 'child_1',
      settings: {},
    };

    const cleaned = migrateState(stateWithMultiActive);
    const activeForChild = cleaned.rotations.filter(
      (r) => r.profileId === 'child_1' && r.status === 'active'
    );
    assert.deepEqual(
      activeForChild.map((r) => r.id),
      ['rot_1', 'rot_2']
    );
    assert.equal(cleaned.rotations[2].status, 'saved');
  });

  it('computes child age automatically from birthDate across boundaries', async () => {
    const store = await createTestStore();

    const nowYear = new Date().getFullYear();
    const dobFiveYearsAgo = `${nowYear - 5}-01-01`;

    const nora = await store.addProfile({
      name: 'Nora',
      birthDate: dobFiveYearsAgo,
      readingStage: 'early-reader',
      favoriteTopics: ['animals'],
      defaultRotationSize: 4,
      cooldownDays: 14,
      avatarTone: 'sky',
    });
    assert.equal(nora.birthDate, dobFiveYearsAgo);
    assert.equal(nora.age, 5);

    // migrateState dynamically updates age from birthDate as years pass
    const state = store.getState();
    const stateWithOldAge = {
      ...state,
      profiles: state.profiles.map((p) =>
        p.id === nora.id ? { ...p, birthDate: `${nowYear - 8}-01-01`, age: 2 } : p
      ),
    };
    const migrated = migrateState(stateWithOldAge);
    const rehydratedNora = migrated.profiles.find((p) => p.id === nora.id);
    assert.equal(rehydratedNora?.age, 8);
  });

  it('store handles profile lifecycle, duplicate ISBN guard, rotation check-off, and backup restore', async () => {
    const store = await createTestStore();

    // Add new profile and verify active switch
    const clara = await store.addProfile({
      name: 'Clara',
      birthDate: '2023-05-15',
      readingStage: 'board-toddler',
      favoriteTopics: ['animals', 'music'],
      defaultRotationSize: 3,
      cooldownDays: 10,
      avatarTone: 'rose',
    });
    assert.equal(store.getState().activeProfileId, clara.id);
    assert.equal(store.getState().profiles.length, 3);

    // Add manual book with valid ISBN-13
    const ducklings = await store.addManualBook({
      title: 'Make Way for Ducklings',
      authors: ['Robert McCloskey'],
      isbn: '978-0-670-45149-4',
      format: 'hardcover',
      ageMin: 2,
      ageMax: 6,
      readingStage: 'picture-book',
      tags: ['animals', 'family'],
    });
    assert.equal(ducklings.isbn13, '9780670451494');

    // Reject duplicate ISBN
    await assert.rejects(
      () =>
        store.addManualBook({
          title: 'Duplicate Copy',
          authors: ['Robert McCloskey'],
          isbn: '9780670451494',
          format: 'hardcover',
          ageMin: 2,
          ageMax: 6,
          readingStage: 'picture-book',
          tags: [],
        }),
      /already in your family library/i
    );

    // Create starter rotation for Clara and mark first book read
    const shelf = await store.createStarterRotation({
      title: 'Clara Morning Basket',
      objective: 'Board & picture books with animals',
      count: 3,
    });
    assert.equal(shelf.bookIds.length, 3);

    const firstBookId = shelf.bookIds[0];
    await store.toggleRotationBookRead(shelf.id, firstBookId);
    const updatedClara = store.getState().profiles.find((p) => p.id === clara.id);
    assert.ok(updatedClara && updatedClara.readHistoryBookIds.includes(firstBookId));

    // Safeguard prevents deleting down to zero profiles
    await store.deleteProfile('profile_maya');
    await store.deleteProfile('profile_leo');
    const blockedDelete = await store.deleteProfile(clara.id);
    assert.equal(blockedDelete, false);
    assert.equal(store.getState().profiles.length, 1);

    // Backup round-trip
    const exported = JSON.stringify(store.getState());
    await store.clearAllTestData();
    assert.equal(store.getState().profiles.length, 0);
    await store.importBackupJson(exported);
    assert.equal(store.getState().profiles.length, 1);
    assert.equal(store.getState().profiles[0].name, 'Clara');
  });

  it('createDefaultAppSettings supplies expected settings invariants', () => {
    const defaults = createDefaultAppSettings();
    assert.equal(typeof defaults.searchWhileTyping, 'boolean');
    assert.equal(defaults.searchWhileTyping, false);
    assert.equal(defaults.aiEnrichmentOptIn, false);
    assert.equal(NUMERIC_BOUNDS.rotationBooksMin, 1);
  });

  it('deduplicates repeated preset-upcoming and swap-due notifications across syncs and migrations', async () => {
    const store = await createTestStore();

    const state = store.getState();
    const duplicated = migrateState({
      ...state,
      notifications: [
        {
          id: 'notif_1',
          kind: 'preset-upcoming',
          title: 'Autumn Harvest soon',
          message: 'Starts in 3 days',
          presetId: 'autumn-harvest',
          alertKey: 'preset::autumn-harvest::2026-10-01',
          createdAt: '2026-09-28T09:00:00.000Z',
        },
        {
          id: 'notif_2',
          kind: 'preset-upcoming',
          title: 'Autumn Harvest soon',
          message: 'Starts in 3 days',
          presetId: 'autumn-harvest',
          alertKey: 'preset::autumn-harvest::2026-10-02',
          createdAt: '2026-09-29T09:00:00.000Z',
        },
        {
          id: 'notif_swap_1',
          kind: 'swap-due',
          title: 'Swap due',
          message: 'Ready to rotate',
          rotationId: 'rot_1',
          profileId: 'profile_maya',
          alertKey: 'swap::rot_1::2026-10-01',
          createdAt: '2026-10-01T09:00:00.000Z',
        },
        {
          id: 'notif_swap_2',
          kind: 'swap-due',
          title: 'Swap due',
          message: 'Ready to rotate',
          rotationId: 'rot_1',
          profileId: 'profile_maya',
          alertKey: 'swap::rot_1::2026-10-01',
          createdAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });

    const migratedNotifs = duplicated.notifications || [];
    const presetMatches = migratedNotifs.filter((n) => n.presetId === 'autumn-harvest');
    const swapMatches = migratedNotifs.filter((n) => n.rotationId === 'rot_1');
    assert.equal(presetMatches.length, 1);
    assert.equal(swapMatches.length, 1);

    // Concurrent syncNotifications calls serialize via queue without duplicating alerts
    const refDate = new Date('2026-11-18T12:00:00.000Z');
    await Promise.all([
      store.syncNotifications(refDate),
      store.syncNotifications(refDate),
      store.syncNotifications(refDate),
    ]);
    const afterSync = store.getState().notifications || [];
    const presetIds = afterSync
      .filter((n) => n.kind === 'preset-upcoming')
      .map((n) => `${n.presetId}::${n.profileId || ''}`);
    assert.equal(new Set(presetIds).size, presetIds.length);
  });

  it('getDetailedStorageBreakdown tracks cover photos, note photos, audio blobs, semantic embeddings, and metadata accurately', async () => {
    await clearVectorCache();
    const store = await createTestStore();

    const firstBook = store.getState().books[0];
    await store.updateBook(firstBook.id, {
      coverUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    });
    const savedNote = await store.addBookNote(firstBook.id, {
      text: 'Bedtime drawing page',
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
    });
    await saveBookAudioBlob('audio_test_1', new Blob(['hello-voice-note'], { type: 'audio/webm' }));

    await saveVectorRecords([
      {
        key: `local-tfidf::${firstBook.id}`,
        bookKey: firstBook.id,
        engine: 'local-tfidf',
        textHash: 'hash-1',
        vector: [0.5, 0.5, 0.5, 0.5],
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
      {
        key: `gemini-embedding-2::${firstBook.id}`,
        bookKey: firstBook.id,
        engine: 'gemini-embedding-2',
        textHash: 'hash-1',
        vector: [0.6, 0.8, 0.0],
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    ]);

    const breakdown = await getDetailedStorageBreakdown(store.getState());
    assert.ok(breakdown.coverPhotoCount >= 1);
    assert.ok(breakdown.coverPhotoBytes > 0);
    assert.ok(breakdown.notePhotoCount >= 1);
    assert.ok(breakdown.notePhotoBytes > 0);
    assert.equal(breakdown.photoCount, breakdown.coverPhotoCount + breakdown.notePhotoCount);
    assert.equal(breakdown.photoBytes, breakdown.coverPhotoBytes + breakdown.notePhotoBytes);
    assert.ok(breakdown.audioClipCount >= 1);
    assert.ok(breakdown.audioBytes > 0);
    assert.ok((breakdown.audioSizesById['audio_test_1'] || 0) > 0);
    assert.equal(breakdown.embeddingCount, 2);
    assert.ok(breakdown.embeddingBytes > 0);
    assert.equal(breakdown.embeddingByEngine.length, 2);
    assert.ok(breakdown.catalogMetadataBytes > 0);
    assert.equal(
      breakdown.totalAppBytes,
      breakdown.coverPhotoBytes +
        breakdown.notePhotoBytes +
        breakdown.audioBytes +
        breakdown.embeddingBytes +
        breakdown.customPresetArtBytes +
        breakdown.catalogMetadataBytes +
        breakdown.auxLocalStorageBytes
    );

    // Clearing a single embedding engine leaves the other engine intact
    const removedLocal = await clearVectorCacheByEngine('local-tfidf');
    assert.equal(removedLocal, 1);
    const afterEngineClear = await getDetailedStorageBreakdown(store.getState());
    assert.equal(afterEngineClear.embeddingCount, 1);
    assert.equal(afterEngineClear.embeddingByEngine[0].engine, 'gemini-embedding-2');

    // Individual media removal keeps note text intact when clearing note imageDataUrl
    await store.updateBookNote(firstBook.id, savedNote.id, { imageDataUrl: '' });
    await store.updateBook(firstBook.id, { coverUrl: '' });
    await deleteBookAudioBlob('audio_test_1');
    await clearVectorCache();

    const updatedBook = store.getState().books.find((b) => b.id === firstBook.id);
    const keptNote = updatedBook?.bookNotes?.find((n) => n.id === savedNote.id);
    assert.equal(keptNote?.text, 'Bedtime drawing page');
    assert.equal(keptNote?.imageDataUrl, undefined);

    const afterCleanup = await getDetailedStorageBreakdown(store.getState());
    assert.equal(afterCleanup.notePhotoCount, 0);
    assert.equal(afterCleanup.embeddingCount, 0);
    assert.equal(afterCleanup.audioSizesById['audio_test_1'], undefined);
  });
});
