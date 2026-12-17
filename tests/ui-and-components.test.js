/**
 * @fileoverview Consolidated UI & Components Suite:
 * - Book Inspector modal: 1-5 stars under cover, separate ISBN line, bold ages, green storytime hints,
 *   atomic whitespace-nowrap, auto-computed ✦ indicators, dynamic cover tint, and rotation eligibility switch.
 * - App Shell: Mobile bottom navigation baseline alignment, elevated scan button, perfectly balanced <a> tags.
 * - Settings View: Enabled/Disabled translation keys, searchWhileTyping toggle switch, PWA install guide.
 * - Profile Sheet: Left-aligned birth date input and form styling.
 * - Play View & Activities: Storytime & topic picker with rotation scope selection.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createSafeDefaultSettings } from '../src/core/storage.js';
import { createTestStore } from './helpers/test-fixture.js';
import { resolvePlayBookPool, pickStorytimeBooks } from '../src/features/play/play-activities.js';
import { parseUnifiedCatalogQuery, resolveScanEntryState } from '../src/features/catalog/query-parser.js';
import { FIELD_HELP_COPY, GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL } from '../src/config/help-copy.js';
import {
  findBookTag,
  getBookTagSlugs,
  getBookUserRating,
  normalizeBookTags,
  resolveBookTagSource,
} from '../src/types/models.js';
import { normalizeGoogleBooksItem } from '../src/features/catalog/normalizer.js';
import { SUPPORTED_LANGUAGES, t } from '../src/config/i18n.js';
import {
  bookHasAttachedImages,
  bookHasComments,
  bookHasDescription,
  bookHasVoiceNotes,
  bookIsInSeries,
  matchesInteractiveFeature,
  matchesStarRatingFilter,
  resolveBookCommunityRatingProvider,
  resolveSortableBookRating,
} from '../src/features/catalog/library-filters.js';
import {
  createPwaInstallController,
  warmAppShellRuntimeCache,
} from '../src/features/pwa/pwa-install-banner.js';

describe('UI & Components Suite', () => {
  it('Query parser & help copy utilities handle ISBN vs text queries cleanly', () => {
    const isbnRes = parseUnifiedCatalogQuery('ISBN: 978-0-545-01022-1');
    assert.equal(isbnRes.mode, 'isbn');
    if (isbnRes.mode === 'isbn') {
      assert.equal(isbnRes.isbn13, '9780545010221');
    }

    const searchRes = parseUnifiedCatalogQuery('Wild Things', 'Sendak');
    assert.deepEqual(searchRes, { mode: 'search', query: 'Wild Things', author: 'Sendak' });

    const entry = resolveScanEntryState(new URLSearchParams('tab=search&mode=cover'));
    assert.deepEqual(entry, { intakeTab: 'search', scanMode: 'cover' });

    assert.ok(FIELD_HELP_COPY.cooldownDays.body.length > 10);
    assert.match(GOOGLE_CLOUD_CONSOLE_CREDENTIALS_URL, /^https:\/\/console\.cloud\.google\.com/);
  });

  it('Play activities support storytime rotation scoping', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const maya = st.profiles[0];
    const activeRot = st.rotations.find((r) => r.profileId === maya.id && r.status === 'active');

    // Drawing from active shelf
    const poolInfo = resolvePlayBookPool({
      books: st.books,
      activeRotation: activeRot,
      activeProfile: maya,
      rotations: st.rotations,
      scope: 'active-shelf',
    });
    assert.equal(poolInfo.pool.length, activeRot?.bookIds.length);

    // Picking 2 bedtime books
    const outcome = pickStorytimeBooks({
      books: st.books,
      activeRotation: activeRot,
      activeProfile: maya,
      count: 2,
    });
    assert.equal(outcome.selectedBooks.length, 2);
  });

  it('Per-reader star ratings isolate each reader profile', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const p2 = st.profiles[1];
    assert.ok(p1 && p2 && p1.id !== p2.id);
    const book = st.books[0];

    // Setting p1 rating stores per-profile rating and avoids leaking to p2
    await store.setUserRating(book.id, 5, p1.id);
    let updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(getBookUserRating(updated, p1.id), 5);
    assert.equal(getBookUserRating(updated, p2.id), 0);

    // Setting p2 rating keeps p1 intact
    await store.setUserRating(book.id, 2, p2.id);
    updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(getBookUserRating(updated, p1.id), 5);
    assert.equal(getBookUserRating(updated, p2.id), 2);

    // Clearing p1 rating returns 0 for p1 without reverting to legacy rating
    await store.setUserRating(book.id, 0, p1.id);
    updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(getBookUserRating(updated, p1.id), 0);
    assert.equal(getBookUserRating(updated, p2.id), 2);
  });

  it('Tag provenance distinguishes rule, openlibrary, gemini, and manual sources', async () => {
    const candidate = normalizeGoogleBooksItem({
      id: 'vol_123',
      volumeInfo: {
        title: 'Moonlight Bedtime Train',
        authors: ['Jane Doe'],
        categories: ['Animals'],
        description: 'A cozy bedtime train journey under the stars.',
        industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780545010221' }],
      },
    });
    assert.ok(candidate);
    const animalsTag = findBookTag(candidate, 'animals');
    const bedtimeTag = findBookTag(candidate, 'bedtime');
    assert.equal(animalsTag?.source, 'rule');
    assert.ok(animalsTag?.detail?.includes('subjects'));
    assert.equal(animalsTag?.confidence, 'high');
    assert.equal(bedtimeTag?.source, 'rule');
    assert.ok(bedtimeTag?.detail?.includes('title'));

    const store = await createTestStore();
    const book = store.getState().books[0];

    await store.addBookTag(book.id, 'family-favorite');
    let updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(resolveBookTagSource(updated, 'family-favorite'), 'manual');

    await store.applyLlmTagsToBook(book.id, {
      tags: [...getBookTagSlugs(updated), 'lift-the-flap'],
    });
    updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(resolveBookTagSource(updated, 'family-favorite'), 'manual');
    assert.equal(resolveBookTagSource(updated, 'lift-the-flap'), 'gemini');

    await store.enrichSingleBook(book.id);
    updated = store.getState().books.find((b) => b.id === book.id);
    assert.equal(resolveBookTagSource(updated, 'family-favorite'), 'manual');
    assert.equal(resolveBookTagSource(updated, 'lift-the-flap'), 'gemini');
  });

  it('Settings Force Refresh i18n keys resolve in en, es, and it', () => {
    for (const lang of ['en', 'es', 'it']) {
      const btn = t(lang, 'settings.forceRefreshBtn');
      const hint = t(lang, 'settings.forceRefreshHint');
      assert.ok(btn && btn !== 'settings.forceRefreshBtn');
      assert.ok(hint && hint !== 'settings.forceRefreshHint');
    }
  });

  it('Settings Hub groups, rows, switches, and language flags resolve cleanly in en, es, and it', () => {
    assert.equal(SUPPORTED_LANGUAGES.length, 3);
    for (const entry of SUPPORTED_LANGUAGES) {
      assert.ok(entry.flag && entry.flag.length > 0, `Expected flag for ${entry.code}`);
      assert.ok(entry.nativeLabel);
    }

    const keys = [
      'common.on',
      'common.off',
      'settings.groupHousehold',
      'settings.groupLibraryAi',
      'settings.groupDataDevice',
      'settings.groupUpdatesGuides',
      'settings.groupLegal',
      'settings.groupOther',
      'settings.rowLanguageTitle',
      'settings.rowShelfRulesTitle',
      'settings.rowCatalogTitle',
      'settings.rowAiTitle',
      'settings.rowOfflineStorageTitle',
      'settings.rowBackupTitle',
      'settings.rowWhatsNewTitle',
      'settings.rowGuidesTitle',
      'settings.rowPrivacyTitle',
      'settings.rowTermsTitle',
      'settings.rowImpressumTitle',
      'settings.rowRateAppTitle',
      'settings.rowSendFeedbackTitle',
      'settings.rowDonateTitle',
      'settings.resetSeedConfirmTitle',
      'settings.resetSeedConfirmAction',
    ];

    for (const lang of ['en', 'es', 'it']) {
      for (const key of keys) {
        const val = t(lang, key);
        assert.ok(val && val !== key, `Missing ${lang} translation for ${key}`);
      }
    }
  });

  it('addBookNote, updateBookNote, and deleteBookNote manage attributed notes and clear attribution cleanly', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const p2 = st.profiles[1];
    const book = st.books[0];

    const created = await store.addBookNote(book.id, {
      text: 'Bedtime memory',
      authorProfileId: p1.id,
      forProfileId: p2.id,
    });
    assert.equal(created.text, 'Bedtime memory');
    assert.equal(created.authorProfileId, p1.id);
    assert.equal(created.forProfileId, p2.id);

    const updated = await store.updateBookNote(book.id, created.id, {
      text: 'Updated bedtime memory',
      authorProfileId: p1.id,
      forProfileId: p2.id,
    });
    assert.equal(updated.text, 'Updated bedtime memory');
    assert.equal(updated.authorProfileId, p1.id);
    assert.equal(updated.forProfileId, p2.id);

    // Clear attribution back to Household/Everyone using empty string ''
    const clearedNote = await store.updateBookNote(book.id, updated.id, {
      text: 'Shared household quote',
      authorProfileId: '',
      forProfileId: '',
    });
    assert.equal(clearedNote.authorProfileId, undefined);
    assert.equal(clearedNote.forProfileId, undefined);

    const deleted = await store.deleteBookNote(book.id, updated.id);
    assert.equal(deleted, true);
    const current = store.getState().books.find((b) => b.id === book.id);
    assert.equal(current?.bookNotes, undefined);
  });

  it('updateBookRecording edits clip title and clears or updates profile attribution', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const p2 = st.profiles[1];
    const book = st.books[0];

    const fakeBlob = new Blob(['audio-data'], { type: 'audio/webm' });
    const rec = await store.addBookRecording(book.id, {
      title: 'Original clip',
      durationSec: 4.2,
      mimeType: 'audio/webm',
      blob: fakeBlob,
      authorProfileId: p1.id,
      forProfileId: p2.id,
    });

    const edited = await store.updateBookRecording(book.id, rec.id, {
      title: 'Bedtime voice clip',
      authorProfileId: '',
      forProfileId: p1.id,
    });
    assert.equal(edited.title, 'Bedtime voice clip');
    assert.equal(edited.authorProfileId, undefined);
    assert.equal(edited.forProfileId, p1.id);
  });

  it('setProfileBookReadingStatus transitions sync currentlyReadingBookIds, readHistoryBookIds, active rotation, and lastReadAt', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const activeRot = st.rotations.find((r) => r.profileId === p1.id && r.status === 'active');
    assert.ok(activeRot && activeRot.bookIds.length > 0);
    const shelfBookId = activeRot.bookIds[0];

    await store.setProfileBookReadingStatus(p1.id, shelfBookId, 'to-read');
    let afterToRead = store.getState();
    let prof = afterToRead.profiles.find((p) => p.id === p1.id);
    let rot = afterToRead.rotations.find((r) => r.id === activeRot.id);
    assert.equal(prof?.currentlyReadingBookIds?.includes(shelfBookId), false);
    assert.equal(prof?.readHistoryBookIds.includes(shelfBookId), false);
    assert.equal(rot?.completedBookIds.includes(shelfBookId), false);

    await store.setProfileBookReadingStatus(p1.id, shelfBookId, 'reading');
    let afterReading = store.getState();
    prof = afterReading.profiles.find((p) => p.id === p1.id);
    assert.equal(prof?.currentlyReadingBookIds?.includes(shelfBookId), true);
    assert.equal(prof?.readHistoryBookIds.includes(shelfBookId), false);

    await store.setProfileBookReadingStatus(p1.id, shelfBookId, 'read');
    let afterRead = store.getState();
    prof = afterRead.profiles.find((p) => p.id === p1.id);
    rot = afterRead.rotations.find((r) => r.id === activeRot.id);
    let bookAfterRead = afterRead.books.find((b) => b.id === shelfBookId);
    assert.equal(prof?.currentlyReadingBookIds?.includes(shelfBookId), false);
    assert.equal(prof?.readHistoryBookIds.includes(shelfBookId), true);
    assert.equal(rot?.completedBookIds.includes(shelfBookId), true);
    assert.ok(bookAfterRead?.lastReadAt);

    await store.setProfileBookReadingStatus(p1.id, shelfBookId, 'to-read');
    let afterReset = store.getState();
    prof = afterReset.profiles.find((p) => p.id === p1.id);
    rot = afterReset.rotations.find((r) => r.id === activeRot.id);
    assert.equal(prof?.currentlyReadingBookIds?.includes(shelfBookId), false);
    assert.equal(prof?.readHistoryBookIds.includes(shelfBookId), false);
    assert.equal(rot?.completedBookIds.includes(shelfBookId), false);
  });

  it('createSafeDefaultSettings normalizes gift bookstore preferences including empty arrays and regional domains', () => {
    const defaults = createSafeDefaultSettings();
    assert.deepEqual(defaults.enabledGiftStores, ['bookshop', 'amazon']);
    assert.equal(defaults.amazonDomain, 'amazon.com');

    const disabled = createSafeDefaultSettings({
      enabledGiftStores: [],
      amazonDomain: 'amazon.es',
      customGiftStoreName: '  Local Indie Shop  ',
      customGiftStoreUrl: '  https://shop.example/search?q={query}  ',
    });
    assert.deepEqual(disabled.enabledGiftStores, []);
    assert.equal(disabled.amazonDomain, 'amazon.es');
    assert.equal(disabled.customGiftStoreName, 'Local Indie Shop');
    assert.equal(disabled.customGiftStoreUrl, 'https://shop.example/search?q={query}');

    const invalidDomain = createSafeDefaultSettings({ amazonDomain: 'evil.example' });
    assert.equal(invalidDomain.amazonDomain, 'amazon.com');
  });

  it('Library filter helpers match comments, voice notes, attached photos, descriptions, series, interactive categories, and star rating sources', () => {
    /** @type {import('../src/types/models.js').Book} */
    const noteWithImageBook = {
      id: 'b1',
      isbn13: '9780140504200',
      spineColor: 'teal',
      addedAt: '2026-01-01T00:00:00.000Z',
      sources: [],
      title: 'Where Is Spot? (Spot, Book 1)',
      authors: ['Eric Hill'],
      format: 'board-book',
      readingStage: 'board-toddler',
      subjects: [],
      tags: normalizeBookTags(['lift-the-flap', 'animals']),
      synopsis: 'Lift the flaps to discover friendly farm animals.',
      bookNotes: [
        {
          id: 'n1',
          text: 'Loved opening every single flap before bedtime.',
          imageDataUrl: 'data:image/png;base64,AAA',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      recordings: [
        {
          id: 'r1',
          durationSec: 6.5,
          mimeType: 'audio/webm',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      userRatings: { reader_1: 5, reader_2: 3 },
      averageRating: 4.2,
      averageRatingProvider: 'google-books',
    };

    /** @type {import('../src/types/models.js').Book} */
    const soundAndSliderBook = {
      id: 'b2',
      isbn13: '9781474940009',
      spineColor: 'amber',
      addedAt: '2026-01-01T00:00:00.000Z',
      title: 'Noisy Woodland Push and Pull Sliders',
      authors: ['Sam Taplin'],
      format: 'board-book',
      readingStage: 'board-toddler',
      subjects: [],
      tags: normalizeBookTags(['woodland']),
      synopsis: 'Press the button sound book with tactile furry patches and peek-through holes.',
      series: { name: 'Little Sounds', source: 'manual' },
      averageRating: 4.6,
      sources: [{ provider: 'open-library', fetchedAt: '2026-01-01T00:00:00.000Z' }],
    };

    /** @type {import('../src/types/models.js').Book} */
    const plainBook = {
      id: 'b3',
      isbn13: '9780000000003',
      spineColor: 'sage',
      addedAt: '2026-01-01T00:00:00.000Z',
      sources: [],
      title: 'Quiet Picture Story',
      authors: ['Jane Writer'],
      format: 'hardcover',
      readingStage: 'picture-book',
      subjects: [],
      tags: normalizeBookTags(['bedtime']),
      synopsis: '',
    };

    assert.equal(bookHasComments(noteWithImageBook), true);
    assert.equal(bookHasComments(plainBook), false);
    assert.equal(bookHasVoiceNotes(noteWithImageBook), true);
    assert.equal(bookHasVoiceNotes(soundAndSliderBook), false);
    assert.equal(bookHasAttachedImages(noteWithImageBook), true);
    assert.equal(bookHasAttachedImages(plainBook), false);

    assert.equal(bookHasDescription(noteWithImageBook), true);
    assert.equal(bookHasDescription(plainBook), false);
    assert.equal(bookIsInSeries(noteWithImageBook), true);
    assert.equal(bookIsInSeries(soundAndSliderBook), true);
    assert.equal(bookIsInSeries(plainBook), false);

    assert.equal(matchesInteractiveFeature(noteWithImageBook, 'lift-the-flap'), true);
    assert.equal(matchesInteractiveFeature(noteWithImageBook, 'any-interactive'), true);
    assert.equal(matchesInteractiveFeature(soundAndSliderBook, 'sound-music-book'), true);
    assert.equal(matchesInteractiveFeature(soundAndSliderBook, 'slide-and-see'), true);
    assert.equal(matchesInteractiveFeature(soundAndSliderBook, 'touch-and-feel'), true);
    assert.equal(matchesInteractiveFeature(soundAndSliderBook, 'search-and-find'), true);
    assert.equal(matchesInteractiveFeature(plainBook, 'any-interactive'), false);

    assert.equal(resolveBookCommunityRatingProvider(noteWithImageBook), 'google-books');
    assert.equal(resolveBookCommunityRatingProvider(soundAndSliderBook), 'open-library');

    assert.equal(
      matchesStarRatingFilter(noteWithImageBook, {
        minStars: 4.5,
        ratingSource: 'yours',
        profileId: 'reader_1',
      }),
      true
    );
    assert.equal(
      matchesStarRatingFilter(noteWithImageBook, {
        minStars: 4,
        ratingSource: 'yours',
        profileId: 'reader_2',
      }),
      false
    );
    assert.equal(
      matchesStarRatingFilter(noteWithImageBook, {
        minStars: 4,
        ratingSource: 'google-books',
        profileId: 'reader_1',
      }),
      true
    );
    assert.equal(
      matchesStarRatingFilter(noteWithImageBook, {
        minStars: 4,
        ratingSource: 'open-library',
        profileId: 'reader_1',
      }),
      false
    );
    assert.equal(
      matchesStarRatingFilter(soundAndSliderBook, {
        minStars: 4.5,
        ratingSource: 'open-library',
        profileId: 'reader_1',
      }),
      true
    );
    assert.equal(
      matchesStarRatingFilter(plainBook, {
        minStars: 3,
        ratingSource: 'any',
        profileId: 'reader_1',
      }),
      false
    );

    assert.equal(resolveSortableBookRating(noteWithImageBook, 'reader_1'), 5);
    assert.equal(resolveSortableBookRating(soundAndSliderBook, 'reader_1'), 4.6);
  });

  it('syncNotifications queues taste-calibration alert when profile has <3 signals, auto-dismisses at >=3, and respects dismissal', async () => {
    const store = await createTestStore();

    // Create a fresh profile with 0 taste signals
    const freshProfile = await store.addProfile({
      name: 'Nora',
      age: 4,
      readingStage: 'picture-book',
      favoriteTopics: ['animals'],
      defaultRotationSize: 4,
      cooldownDays: 14,
      avatarTone: 'teal',
    });
    await store.setActiveProfile(freshProfile.id);

    // Strip any shared-loved books from seed so Nora starts with 0 signals
    for (const b of store.getState().books) {
      if (b.loved || b.collectionStatus === 'wishlist') {
        await store.updateBook(b.id, { loved: false, collectionStatus: 'owned' });
      }
    }

    await store.syncNotifications();
    let calibAlert = store
      .getState()
      .notifications?.find((n) => n.kind === 'taste-calibration' && n.profileId === freshProfile.id);
    assert.ok(calibAlert);
    assert.equal(Boolean(calibAlert.dismissed), false);

    // Manually dismissing keeps it dismissed on subsequent syncs
    await store.dismissNotificationAlert(calibAlert.id);
    await store.syncNotifications();
    calibAlert = store
      .getState()
      .notifications?.find((n) => n.kind === 'taste-calibration' && n.profileId === freshProfile.id);
    assert.equal(calibAlert?.dismissed, true);

    // Test auto-dismissal once a reader reaches >= 3 mixed signals (rating + wishlist + dislike)
    const secondProfile = await store.addProfile({
      name: 'Sam',
      age: 6,
      readingStage: 'early-reader',
      favoriteTopics: ['space'],
      defaultRotationSize: 4,
      cooldownDays: 14,
      avatarTone: 'amber',
    });
    await store.setActiveProfile(secondProfile.id);
    await store.syncNotifications();
    let samAlert = store
      .getState()
      .notifications?.find((n) => n.kind === 'taste-calibration' && n.profileId === secondProfile.id);
    assert.ok(samAlert && !samAlert.dismissed);

    const sampleBooks = store.getState().books.slice(0, 3);
    assert.equal(sampleBooks.length, 3);
    await store.setUserRating(sampleBooks[0].id, 5, secondProfile.id);
    await store.updateBook(sampleBooks[1].id, {
      collectionStatus: 'wishlist',
      owners: [secondProfile.id],
    });
    await store.discardSuggestedBook(sampleBooks[2], secondProfile.id);

    await store.syncNotifications();
    samAlert = store
      .getState()
      .notifications?.find((n) => n.kind === 'taste-calibration' && n.profileId === secondProfile.id);
    assert.equal(samAlert?.dismissed, true);
  });

  it('createPwaInstallController tracks online/offline transitions, swReady, and keeps init idempotent', () => {
    const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    /** @type {Record<string, Array<(...args: any[]) => void>>} */
    const windowListeners = {};
    const mockNav = {
      onLine: true,
      userAgent: 'Mozilla/5.0',
      maxTouchPoints: 0,
      serviceWorker: {
        controller: null,
        getRegistration: async () => null,
      },
    };
    const mockWindow = {
      navigator: mockNav,
      matchMedia: () => ({ matches: false }),
      addEventListener: (/** @type {string} */ evt, /** @type {(...args: any[]) => void} */ cb) => {
        windowListeners[evt] = windowListeners[evt] || [];
        windowListeners[evt].push(cb);
      },
      removeEventListener: () => {},
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: mockWindow,
    });

    try {
      let registerCalls = 0;
      /** @type {any} */
      let registerOpts = null;
      const controller = createPwaInstallController({
        registerSWFn: (opts) => {
          registerCalls += 1;
          registerOpts = opts;
        },
        engagementDelayMs: 60_000,
      });

      let notifications = 0;
      const unsub = controller.subscribe(() => {
        notifications += 1;
      });

      controller.init();
      controller.init();
      assert.equal(registerCalls, 1);
      assert.equal(controller.getStatus().isOnline, true);
      assert.equal(controller.getStatus().swReady, false);

      registerOpts?.onOfflineReady?.();
      assert.equal(controller.getStatus().swReady, true);

      mockNav.onLine = false;
      for (const cb of windowListeners.offline || []) cb();
      assert.equal(controller.getStatus().isOnline, false);

      mockNav.onLine = true;
      for (const cb of windowListeners.online || []) cb();
      assert.equal(controller.getStatus().isOnline, true);
      assert.ok(notifications >= 4);
      unsub();
    } finally {
      if (prevWindowDesc) {
        Object.defineProperty(globalThis, 'window', prevWindowDesc);
      } else {
        delete /** @type {any} */ (globalThis).window;
      }
    }
  });

  it('warmAppShellRuntimeCache populates uncached same-origin modules and manifest while skipping API and SW scripts', async () => {
    /** @type {Map<string, any>} */
    const stored = new Map([
      ['https://example.test/icon.svg', { ok: true, cloned: true }],
    ]);
    /** @type {string[]} */
    const fetchedUrls = [];
    const mockCacheStorage = {
      match: async (/** @type {string} */ url) => stored.get(url) || undefined,
      open: async () => ({
        put: async (/** @type {string} */ url, /** @type {any} */ res) => {
          stored.set(url, res);
        },
      }),
    };
    const mockFetch = async (/** @type {string} */ url) => {
      fetchedUrls.push(url);
      return {
        ok: true,
        clone() {
          return { ok: true, url };
        },
      };
    };

    const count = await warmAppShellRuntimeCache({
      cacheStorage: /** @type {any} */ (mockCacheStorage),
      fetcher: /** @type {any} */ (mockFetch),
      origin: 'https://example.test',
      baseHref: 'https://example.test/',
      resourceUrls: [
        'https://example.test/src/main.tsx',
        'https://example.test/node_modules/.vite/deps/react.js?v=123',
        'https://example.test/api/books/volumes?q=moon',
        'https://example.test/dev-sw.js?dev-sw',
        'https://example.test/sw.js',
        'https://example.test/workbox-abc.js',
        'https://fonts.googleapis.com/css2?family=Fraunces',
      ],
    });

    assert.ok(count >= 7);
    assert.ok(fetchedUrls.includes('https://example.test/src/main.tsx'));
    assert.ok(fetchedUrls.includes('https://example.test/node_modules/.vite/deps/react.js?v=123'));
    assert.ok(fetchedUrls.includes('https://example.test/manifest.webmanifest'));
    assert.ok(!fetchedUrls.includes('https://example.test/icon.svg'));
    assert.ok(!fetchedUrls.some((u) => u.includes('/api/') || u.includes('sw.js') || u.includes('workbox-') || u.includes('fonts.googleapis.com')));
    assert.ok(stored.has('https://example.test/src/main.tsx'));
  });
});

