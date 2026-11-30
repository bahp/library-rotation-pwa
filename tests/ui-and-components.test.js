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

import { createSafeDefaultSettings, createStorageAdapter } from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';
import { renderAppShell } from '../src/ui/components/app-shell.js';
import { renderBookInspectorModal } from '../src/ui/components/book-inspector-modal.js';
import { renderSettingsView } from '../src/features/settings/settings-view.js';
import { renderProfileFormSheet } from '../src/ui/components/profile-sheets.js';
import { renderPlayView, createDefaultPlayUiState } from '../src/features/play/play-view.js';
import { resolvePlayBookPool, pickStorytimeBooks } from '../src/features/play/play-activities.js';
import { resolveBookCardTintHex } from '../src/features/catalog/cover-color-extractor.js';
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

const DEFAULT_PWA_STATUS = {
  isInstallable: false,
  isInstalled: true,
  isIOS: false,
  isOnline: true,
  swReady: true,
  showIosInstructions: false,
};

async function createTestStore() {
  const storage = createStorageAdapter({ forceMemory: true });
  const store = createAppStore(storage);
  await store.init();
  return store;
}

describe('UI & Components Suite', () => {
  it('Book inspector renders 5 stars under cover, separate ISBN line, bold ages, and green storytime hints', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const book = {
      ...st.books[0],
      isbn13: '9780545010221',
      userRating: 3,
      readingLevelHint: 'Storytime Read-Aloud · Rich illustrations · ~5–7 min',
    };

    const html = renderBookInspectorModal({
      book,
      profiles: st.profiles,
      rotations: st.rotations,
    });

    // 5 stars are positioned directly underneath the cover image
    assert.match(html, /data-inspector-cover-stars="true"/);
    const coverIndex = html.indexOf('data-action="toggle-cover-picker"');
    const starsIndex = html.indexOf('data-inspector-cover-stars="true"');
    assert.ok(starsIndex > coverIndex);

    // ISBN is rendered on its own separated line
    assert.match(html, /ISBN\s+9780545010221/);

    // Ages are rendered darker and bold
    assert.match(html, /<span class="font-bold text-forest-900 dark:text-white">Ages\s+\d+–\d+<\/span>/);

    // Storytime, rich illustration, and read duration are colored green
    assert.match(html, /<span class="text-emerald-700 dark:text-emerald-400 font-medium">Storytime Read-Aloud<\/span>/);

    // Atomic wrapping: each metadata item is wrapped in whitespace-nowrap
    assert.match(html, /class="[^"]*whitespace-nowrap[^"]*"/);

    // Active star (star 3) has data-rating="0" to toggle clear when tapped again
    assert.match(html, /data-rating="0"[\s\S]*?aria-label="Remove rating"/);

    // Auto-computed indicator ✦
    assert.match(html, /<span[^>]*aria-label="Auto-computed age parameter"[^>]*>✦<\/span>/);

    // Responsive container classes
    assert.match(html, /max-w-lg\s+sm:max-w-xl\s+lg:max-w-2xl/);
  });

  it('Book inspector renders rotation eligibility row and honors excludeFromRotations toggle', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const eligibleBook = st.books[0];

    const eligibleHtml = renderBookInspectorModal({
      book: eligibleBook,
      profiles: st.profiles,
      rotations: st.rotations,
    });
    assert.match(eligibleHtml, /data-customize-row="rotations"/);
    assert.match(eligibleHtml, /Included\s*<\/button>/);

    const excludedBook = { ...eligibleBook, excludeFromRotations: true };
    const excludedHtml = renderBookInspectorModal({
      book: excludedBook,
      profiles: st.profiles,
      rotations: st.rotations,
    });
    assert.match(excludedHtml, /Excluded\s*<\/button>/);
    assert.match(excludedHtml, /Excluded from shelf rotations/);
  });

  it('Settings view renders without leaked keys, balances <a> tags, and toggles searchWhileTyping', async () => {
    const store = await createTestStore();
    const st = store.getState();

    const html = renderSettingsView({
      state: st,
      storageBackend: 'indexeddb',
      pwaStatus: DEFAULT_PWA_STATUS,
    });

    // Translation keys resolved
    assert.equal(html.includes('settings.enabled'), false);
    assert.equal(html.includes('settings.disabled'), false);

    // Search while typing switch
    assert.match(html, /data-action="toggle-search-while-typing"/);
    assert.match(html, /Search Quickly While Typing/);

    // Balanced <a> tags
    const openA = (html.match(/<a\b/gi) || []).length;
    const closeA = (html.match(/<\/a>/gi) || []).length;
    assert.equal(openA, closeA);
  });

  it('App shell renders all 5 bottom nav items with shared baseline and balanced markup', async () => {
    const store = await createTestStore();
    const st = store.getState();

    const fullHtml = renderAppShell({
      activeRoute: 'settings',
      state: st,
      toast: null,
      pwaStatus: DEFAULT_PWA_STATUS,
      contentHtml: '<div>Settings Content</div>',
    });

    const openA = (fullHtml.match(/<a\b/gi) || []).length;
    const closeA = (fullHtml.match(/<\/a>/gi) || []).length;
    assert.equal(openA, closeA);

    assert.match(fullHtml, /href="#\/home"/);
    assert.match(fullHtml, /href="#\/library"/);
    assert.match(fullHtml, /href="#\/scan"/);
    assert.match(fullHtml, /href="#\/rotations"/);
    assert.match(fullHtml, /href="#\/play"/);
  });

  it('Profile birth date input is styled correctly with text-left and px-3.5 padding', async () => {
    const store = await createTestStore();
    const st = store.getState();

    const html = renderProfileFormSheet({
      state: st,
      isOpen: true,
      editingProfileId: null,
    });

    assert.match(html, /id="profile-birth-date"[\s\S]*?class="[^"]*text-left[^"]*"/);
    assert.match(html, /id="profile-birth-date"[\s\S]*?class="[^"]*px-3\.5[^"]*"/);
  });

  it('Play view and activities support storytime rotation scoping', async () => {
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

    // Renders play view preview cards
    const playHtml = renderPlayView({
      state: st,
      playUiState: createDefaultPlayUiState(),
    });
    assert.match(playHtml, /data-action="open-play-app"/);
    assert.match(playHtml, /data-play-app-id="storytime-picker"/);
  });

  it('Per-reader star ratings isolate each reader profile while preserving legacy fallback', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const p2 = st.profiles[1];
    assert.ok(p1 && p2 && p1.id !== p2.id);
    const book = st.books[0];

    // Legacy single-user rating falls back cleanly when userRatings is absent
    assert.equal(getBookUserRating({ userRating: 4 }, p1.id), 4);
    assert.equal(getBookUserRating({ userRating: 4 }, p2.id), 4);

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

  it('updateBookNote and deleteBookNote handle modern and legacy notes and clear attribution cleanly', async () => {
    const store = await createTestStore();
    const st = store.getState();
    const p1 = st.profiles[0];
    const p2 = st.profiles[1];
    const book = st.books[0];

    // Legacy note conversion via legacy_${id} alias + clearing attribution
    await store.updateBook(book.id, { notes: 'Legacy bedtime memory' });
    let current = store.getState().books.find((b) => b.id === book.id);
    // Simulate purely legacy state without bookNotes array
    await store.importBackupJson(
      JSON.stringify({
        ...store.getState(),
        books: store.getState().books.map((b) =>
          b.id === book.id
            ? (() => {
                const { bookNotes: _drop, ...rest } = b;
                return { ...rest, notes: 'Legacy bedtime memory' };
              })()
            : b
        ),
      })
    );

    const updatedLegacy = await store.updateBookNote(book.id, `legacy_${book.id}`, {
      text: 'Updated legacy memory',
      authorProfileId: p1.id,
      forProfileId: p2.id,
    });
    assert.equal(updatedLegacy.text, 'Updated legacy memory');
    assert.equal(updatedLegacy.authorProfileId, p1.id);
    assert.equal(updatedLegacy.forProfileId, p2.id);

    // Clear attribution back to Household/Everyone using empty string ''
    const clearedNote = await store.updateBookNote(book.id, updatedLegacy.id, {
      text: 'Shared household quote',
      authorProfileId: '',
      forProfileId: '',
    });
    assert.equal(clearedNote.authorProfileId, undefined);
    assert.equal(clearedNote.forProfileId, undefined);

    // Delete via deleteBookNote on modern note and also via legacy_${id}
    const deleted = await store.deleteBookNote(book.id, updatedLegacy.id);
    assert.equal(deleted, true);
    current = store.getState().books.find((b) => b.id === book.id);
    assert.equal(current?.bookNotes, undefined);
    assert.equal(current?.notes, undefined);

    await store.importBackupJson(
      JSON.stringify({
        ...store.getState(),
        books: store.getState().books.map((b) =>
          b.id === book.id ? { ...b, notes: 'Another legacy note' } : b
        ),
      })
    );
    const deletedLegacy = await store.deleteBookNote(book.id, `legacy_${book.id}`);
    assert.equal(deletedLegacy, true);
    current = store.getState().books.find((b) => b.id === book.id);
    assert.equal(current?.notes, undefined);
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
      notes: '  ',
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
    await store.resetToSeedData();

    // Seed initially has onboardingPending: false; create a fresh profile with 0 taste signals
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
});
