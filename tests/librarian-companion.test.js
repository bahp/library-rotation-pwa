/**
 * @fileoverview Unit and integration tests for Bunko, the grounded Personal Librarian companion:
 * 1. Library grounding & analytics (`analyzeLibraryForProfile`)
 * 2. Strict PII redaction (`buildSanitizedLibrarianContext`)
 * 3. Core capabilities & Bunko specials (`find-search`, `discover-similar`, `compareTwoBooks`,
 *    `buildUnexpectedPairing`, `buildReadingPath`, non-mutating `rotation-create`)
 * 4. Store persistence, per-profile memory isolation, pause/reset toggles, and `migrateState` round-trip
 * 5. Graceful offline degradation (`isOnline: false`)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  analyzeLibraryForProfile,
  buildReadingPath,
  buildSanitizedLibrarianContext,
  buildUnexpectedPairing,
  compareTwoBooks,
  runLibrarianTurn,
} from '../src/features/librarian/librarian-engine.js';
import { createStorageAdapter, migrateState } from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';

/** @returns {any[]} */
function makeFixtureBooks() {
  const daysAgo = (/** @type {number} */ d) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'b1',
      isbn13: '9780000000001',
      title: 'Moonlight Foxes',
      authors: ['Sora Takahashi'],
      format: 'picture-book',
      readingStage: 'picture-book',
      ageMin: 3,
      ageMax: 6,
      pageCount: 32,
      tags: ['bedtime', 'nature', 'foxes'],
      collectionStatus: 'owned',
      loved: true,
      seriesName: 'Forest Tales',
      addedAt: daysAgo(40),
      lastRotatedAt: daysAgo(25),
      spineColor: '#d97706',
      sources: [{ provider: 'manual', fetchedAt: daysAgo(40) }],
    },
    {
      id: 'b2',
      isbn13: '9780000000002',
      title: 'Space Robot Repairs',
      authors: ['Elena Vance'],
      format: 'hardcover',
      readingStage: 'early-reader',
      ageMin: 5,
      ageMax: 8,
      pageCount: 64,
      tags: ['science-stem', 'space', 'robots'],
      collectionStatus: 'owned',
      addedAt: daysAgo(30),
      spineColor: '#0284c7',
      sources: [{ provider: 'manual', fetchedAt: daysAgo(30) }],
    },
    {
      id: 'b3',
      isbn13: '9780000000003',
      title: 'Forest Lanterns',
      authors: ['Mina Sato'],
      format: 'board-book',
      readingStage: 'board-toddler',
      ageMin: 1,
      ageMax: 4,
      pageCount: 18,
      tags: ['nature', 'lift-the-flap', 'calm'],
      collectionStatus: 'owned',
      addedAt: daysAgo(20),
      spineColor: '#16a34a',
      sources: [{ provider: 'manual', fetchedAt: daysAgo(20) }],
    },
    {
      id: 'b4',
      isbn13: '9780000000004',
      title: 'Quiet Harbor Mornings',
      authors: ['Sora Takahashi'],
      format: 'paperback',
      readingStage: 'picture-book',
      ageMin: 4,
      ageMax: 7,
      pageCount: 40,
      tags: ['bedtime', 'ocean', 'family'],
      collectionStatus: 'owned',
      loved: true,
      addedAt: daysAgo(35),
      lastRotatedAt: daysAgo(2),
      spineColor: '#0d9488',
      sources: [{ provider: 'manual', fetchedAt: daysAgo(35) }],
    },
    {
      id: 'b5',
      isbn13: '9780000000005',
      title: 'Starlight Train',
      authors: ['Kenji Mori'],
      format: 'hardcover',
      readingStage: 'picture-book',
      ageMin: 3,
      ageMax: 6,
      pageCount: 36,
      tags: ['bedtime', 'adventure'],
      collectionStatus: 'wishlist',
      addedAt: daysAgo(5),
      spineColor: '#6366f1',
      sources: [{ provider: 'manual', fetchedAt: daysAgo(5) }],
    },
  ];
}

/** @returns {any} */
function makeFixtureProfile() {
  return {
    id: 'prof_1',
    name: 'Momo SecretName',
    age: 4,
    birthDate: '2022-05-14',
    readingStage: 'picture-book',
    favoriteTopics: ['nature', 'bedtime'],
    defaultRotationSize: 3,
    cooldownDays: 14,
    readHistoryBookIds: ['b1'],
    avatarTone: 'teal',
    createdAt: new Date().toISOString(),
  };
}

describe('Bunko Personal Librarian Suite', () => {
  it('analyzeLibraryForProfile grounds counts, unread, forgotten, formats, themes, gaps, and series', () => {
    const books = makeFixtureBooks();
    const profile = makeFixtureProfile();
    /** @type {import('../src/types/models.js').RotationList[]} */
    const rotations = [
      {
        id: 'rot_active',
        profileId: 'prof_1',
        title: 'Current Shelf',
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rules: { count: 1, objective: 'Weekly mix', preferredTags: [], cooldownDays: 14, varietyMix: true },
        bookIds: ['b4'],
        completedBookIds: [],
        pickedBookIds: [],
        placedBookIds: ['b4'],
      },
    ];

    const analysis = analyzeLibraryForProfile({ books, rotations, profile });

    assert.equal(analysis.ownedBooks.length, 4);
    assert.equal(analysis.wishlistBooks.length, 1);
    assert.equal(analysis.unreadBooks.length, 3);
    assert.ok(!analysis.unreadBooks.some((b) => b.id === 'b1'));

    // Forgotten excludes b4 (on active shelf) and includes b2/b3 (never rotated) and b1 (25d off-shelf)
    const forgottenIds = analysis.forgottenBooks.map((b) => b.id);
    assert.ok(!forgottenIds.includes('b4'));
    assert.ok(forgottenIds.includes('b2'));
    assert.ok(forgottenIds.includes('b3'));
    assert.ok(forgottenIds.includes('b1'));

    assert.ok(analysis.formatBreakdown.length >= 3);
    assert.equal(analysis.topThemes[0].tag, 'bedtime');
    assert.equal(analysis.topThemes[0].count, 2);
    assert.ok(analysis.gaps.some((g) => g.toLowerCase().includes('feelings')));
    assert.equal(analysis.seriesList.length, 1);
    assert.equal(analysis.seriesList[0].seriesName, 'Forest Tales');
  });

  it('buildSanitizedLibrarianContext strictly redacts PII (name, birthDate, notes, recordings, householdName)', () => {
    const profile = makeFixtureProfile();
    const books = makeFixtureBooks().map((b, idx) =>
      idx === 0
        ? {
            ...b,
            notes: 'Private parent note about Grandma house',
            bookNotes: [
              {
                id: 'n1',
                text: 'UltraSecretQuoteFromChild',
                authorProfileId: profile.id,
                createdAt: new Date().toISOString(),
              },
            ],
            recordings: [
              {
                id: 'rec_1',
                title: 'SecretBedtimeVoiceMemo',
                durationSec: 18,
                mimeType: 'audio/webm',
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : b
    );

    const sanitized = buildSanitizedLibrarianContext({
      books,
      rotations: [],
      profile,
      memory: null,
    });

    const serialized = JSON.stringify(sanitized);
    assert.equal(serialized.includes('Momo SecretName'), false);
    assert.equal(serialized.includes('2022-05-14'), false);
    assert.equal(serialized.includes('Private parent note about Grandma house'), false);
    assert.equal(serialized.includes('UltraSecretQuoteFromChild'), false);
    assert.equal(serialized.includes('SecretBedtimeVoiceMemo'), false);
    assert.equal(sanitized.reader.ageYears >= 3, true);
    assert.equal(sanitized.summaryStats.totalOwned, 4);
  });

  it('capabilities & specials: find-search, discover-similar disambiguation, compareTwoBooks, unexpectedPairing, readingPath, and non-mutating rotation-create', async () => {
    const books = makeFixtureBooks();
    const profile = makeFixtureProfile();
    /** @type {import('../src/types/models.js').RotationList[]} */
    const rotations = [];

    // 1. find-search matched + zero-match
    const matched = await runLibrarianTurn({
      query: 'find space robot',
      intentOverride: 'find-search',
      books,
      rotations,
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(matched.bookCards?.some((c) => c.bookId === 'b2'));
    assert.equal(matched.isZeroMatchState, undefined);

    const emptySearch = await runLibrarianTurn({
      query: 'find quantum astrophysics',
      intentOverride: 'find-search',
      books,
      rotations,
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(emptySearch.isZeroMatchState, true);

    // 2. discover-similar disambiguation when multiple matches & no seedBookId
    const ambig = await runLibrarianTurn({
      query: 'similar to bedtime',
      intentOverride: 'discover-similar',
      books,
      rotations,
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(ambig.disambiguation);
    assert.ok(ambig.disambiguation.options.length >= 2);

    // 3. compareTwoBooks dimensions & verdict
    const comparison = compareTwoBooks({
      bookA: books[0],
      bookB: books[1],
      profile,
    });
    assert.ok(comparison.dimensions.length >= 5);
    assert.equal(comparison.dimensions[0].label, 'Age Range');
    assert.ok(comparison.verdict.includes('Moonlight Foxes'));

    // 4. buildUnexpectedPairing
    const pairing = buildUnexpectedPairing({ books, profile });
    assert.ok(pairing);
    assert.equal(pairing.books.length, 2);
    assert.notEqual(pairing.books[0].bookId, pairing.books[1].bookId);

    // 5. buildReadingPath ordered by stage / complexity
    const path = buildReadingPath({ books, profile, topicOrGoal: 'nature' });
    assert.ok(path);
    assert.ok(path.steps.length >= 3);
    assert.equal(path.steps[0].stepNumber, 1);

    // 6. rotation-create returns rotationProposal WITHOUT mutating rotations array
    const rotSnapshot = JSON.stringify(rotations);
    const rotTurn = await runLibrarianTurn({
      query: 'create a cozy rotation',
      intentOverride: 'rotation-create',
      books,
      rotations,
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(rotTurn.rotationProposal);
    assert.ok(rotTurn.rotationProposal.bookIds.length >= 3);
    assert.equal(JSON.stringify(rotations), rotSnapshot);
  });

  it('store integration: conversation persistence, per-profile memory isolation, pause/reset toggles, and migrateState round-trip', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();

    const p1 = store.getState().profiles[0];
    const p2 = await store.addProfile({
      name: 'Second Reader',
      age: 7,
      readingStage: 'chapter-book',
      favoriteTopics: ['space'],
      defaultRotationSize: 5,
      cooldownDays: 14,
      avatarTone: 'amber',
    });
    const sampleBook = store.getState().books[0];

    // Save conversation on p1
    await store.saveLibrarianConversation(p1.id, {
      id: 'conv_1',
      profileId: p1.id,
      title: 'Bedtime Picks',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'm1',
          role: 'user',
          text: 'Find bedtime books',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm2',
          role: 'bunko',
          text: 'Here you go.',
          createdAt: new Date().toISOString(),
          rotationProposal: {
            title: 'Evening Shelf',
            description: 'Gentle picks',
            objective: 'Bedtime',
            bookIds: [sampleBook.id],
            preferredTags: ['bedtime'],
            swapDays: 14,
            cooldownDays: 14,
            reasonsByBookId: { [sampleBook.id]: 'Warm tone' },
          },
        },
      ],
    });

    // Mark proposal applied
    await store.markLibrarianProposalApplied(p1.id, 'conv_1', 'm2', 'rot_saved_1');
    const savedConv = store.getState().librarianConversationsByProfile?.[p1.id]?.[0];
    assert.equal(savedConv?.messages[1]?.rotationProposal?.appliedRotationId, 'rot_saved_1');

    // Feedback updates p1 memory only, leaving p2 untouched
    await store.recordLibrarianFeedback(p1.id, {
      bookId: sampleBook.id,
      vote: 'like',
      authors: ['Test Bunko Author'],
      tags: ['astronomy'],
    });

    const mem1 = store.getOrCreateLibrarianMemory(p1.id);
    const mem2 = store.getOrCreateLibrarianMemory(p2.id);
    assert.ok(mem1.likedBookIds.includes(sampleBook.id));
    assert.ok(mem1.preferredAuthors.includes('Test Bunko Author'));
    assert.ok(mem1.preferredGenres.includes('astronomy'));
    assert.equal(mem2.likedBookIds.length, 0);
    assert.equal(mem2.preferredAuthors.length, 0);

    // Pause learning: feedback should NOT append new authors/genres when memoryEnabled=false
    await store.updateLibrarianMemorySettings(p1.id, { memoryEnabled: false });
    await store.recordLibrarianFeedback(p1.id, {
      vote: 'like',
      authors: ['Ignored While Paused'],
      tags: ['ignored-genre'],
    });
    const memPaused = store.getOrCreateLibrarianMemory(p1.id);
    assert.equal(memPaused.memoryEnabled, false);
    assert.equal(memPaused.preferredAuthors.includes('Ignored While Paused'), false);
    assert.equal(memPaused.preferredGenres.includes('ignored-genre'), false);

    // migrateState round-trip preserves librarian data cleanly
    const migrated = migrateState(JSON.parse(JSON.stringify(store.getState())));
    assert.equal(migrated.librarianConversationsByProfile?.[p1.id]?.length, 1);
    assert.ok(migrated.librarianMemoryByProfile?.[p1.id]?.likedBookIds.includes(sampleBook.id));

    // Reset memory clears learned items for p1 only
    await store.resetLibrarianMemory(p1.id);
    const memReset = store.getOrCreateLibrarianMemory(p1.id);
    assert.equal(memReset.likedBookIds.length, 0);
    assert.equal(memReset.preferredAuthors.length, 0);
    assert.equal(memReset.memoryEnabled, true);
  });

  it('offline graceful degradation: wishlist & open-ended queries return calm fallback without throwing', async () => {
    const books = makeFixtureBooks();
    const profile = makeFixtureProfile();

    const wlReply = await runLibrarianTurn({
      query: 'recommend books for my wishlist',
      intentOverride: 'wishlist-ideas',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(wlReply.text.length > 10);
    assert.ok(wlReply.offlineNotice?.toLowerCase().includes('offline'));

    const openReply = await runLibrarianTurn({
      query: 'what should we read tonight?',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(openReply.text.length > 10);
    assert.ok(openReply.offlineNotice?.toLowerCase().includes('offline'));
    assert.ok(openReply.bookCards && openReply.bookCards.length > 0);
  });
});
