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
  buildForgottenShelf,
  buildReadingPath,
  buildSanitizedLibrarianContext,
  buildUnexpectedPairing,
  compareTwoBooks,
  computeBunkoDiscoveries,
  runLibrarianTurn,
} from '../src/features/librarian/librarian-engine.js';
import { formatLastReadPillLabel } from '../src/features/rotations/usage-insights.js';
import { migrateState } from '../src/core/storage.js';
import { createTestStore } from './helpers/test-fixture.js';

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

  it('buildSanitizedLibrarianContext strictly redacts PII (name, birthDate, bookNotes, recordings, householdName)', () => {
    const profile = makeFixtureProfile();
    const books = makeFixtureBooks().map((b, idx) =>
      idx === 0
        ? {
            ...b,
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
    const store = await createTestStore();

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

  it('read-tonight stays strictly at home, unread vs hidden gems differentiate & expand, forgotten shows restingLabel, pairings & discoveries rotate, and agent status is honest', async () => {
    const daysAgo = (/** @type {number} */ d) =>
      new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
    const books = makeFixtureBooks();
    // Add extra unread owned books & a Discovery ('interested') book
    for (let i = 6; i <= 15; i += 1) {
      books.push({
        id: `b${i}`,
        isbn13: `97800000000${i}`,
        title: `Owned Story ${i}`,
        authors: [`Author ${i}`],
        format: i % 2 === 0 ? 'hardcover' : 'paperback',
        readingStage: 'picture-book',
        ageMin: 3,
        ageMax: 7,
        pageCount: 32,
        tags: i % 2 === 0 ? ['nature', 'bedtime'] : ['animals', 'friendship'],
        collectionStatus: 'owned',
        addedAt: daysAgo(50 - i),
        lastRotatedAt: i % 3 === 0 ? daysAgo(42) : undefined,
        spineColor: '#0d9488',
        sources: [{ provider: 'manual', fetchedAt: daysAgo(40) }],
      });
    }
    books.push({
      id: 'b_disc',
      isbn13: '9780000000099',
      title: 'Discovery Bedtime Not Owned',
      authors: ['Outside Author'],
      format: 'hardcover',
      readingStage: 'picture-book',
      ageMin: 3,
      ageMax: 6,
      pageCount: 32,
      tags: ['bedtime', 'calm'],
      collectionStatus: 'interested',
      addedAt: daysAgo(2),
      spineColor: '#4f46e5',
      sources: [{ provider: 'googlebooks', fetchedAt: daysAgo(2) }],
    });

    const profile = makeFixtureProfile();

    // 1. "what should we read tonight?" MUST NEVER include 'interested' or 'wishlist'
    const tonightProgress = [];
    const tonightReply = await runLibrarianTurn({
      query: 'what should we read tonight?',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: true,
      llmAgentStatus: {
        connected: false,
        providerLabel: 'Gemini',
      },
      onProgress: (step) => tonightProgress.push(step),
    });
    assert.ok(tonightProgress.length >= 1);
    assert.ok(tonightReply.bookCards && tonightReply.bookCards.length > 0);
    assert.ok(
      tonightReply.bookCards.every(
        (c) => c.matchSource === 'owned' || c.matchSource === 'library'
      )
    );
    assert.ok(!tonightReply.bookCards.some((c) => c.bookId === 'b_disc' || c.bookId === 'b5'));
    assert.ok(tonightReply.offlineNotice?.toLowerCase().includes('no external ai agent'));

    // 2. Unread vs Hidden Gems differentiate when transitioned in conversation
    const unreadTurn = await runLibrarianTurn({
      query: 'Show unread books in my library',
      intentOverride: 'explore-unread',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(unreadTurn.initialVisibleCount, 6);
    assert.ok((unreadTurn.bookCards?.length || 0) > 6);
    assert.equal(unreadTurn.totalMatchingCount, unreadTurn.bookCards?.length);

    const gemsTurn = await runLibrarianTurn({
      query: 'Find hidden gems in my collection',
      intentOverride: 'discover-hidden-gems',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
      conversationMessages: [unreadTurn],
    });
    const unreadInitialIds = new Set(
      (unreadTurn.bookCards || []).slice(0, 6).map((c) => c.bookId)
    );
    const gemsInitialIds = (gemsTurn.bookCards || [])
      .slice(0, gemsTurn.initialVisibleCount || 5)
      .map((c) => c.bookId);
    assert.ok(gemsInitialIds.some((id) => !unreadInitialIds.has(id)));
    assert.ok(
      gemsTurn.text.toLowerCase().includes('why hidden gems') &&
        gemsTurn.text.toLowerCase().includes('overlooked')
    );

    // 3. Forgotten shelf carries restingLabel ('Never rotated' / 'Resting ...') & full expandable count
    const forgottenTurn = await runLibrarianTurn({
      query: 'Show forgotten books on my shelves',
      intentOverride: 'explore-forgotten',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(forgottenTurn.initialVisibleCount, 6);
    assert.equal(forgottenTurn.totalMatchingCount, forgottenTurn.bookCards?.length);
    assert.ok((forgottenTurn.bookCards || []).some((p) => p.restingLabel === 'Never rotated'));
    assert.ok(
      (forgottenTurn.bookCards || []).some((p) => (p.restingLabel || '').startsWith('Resting '))
    );
    const sidebarForgotten = buildForgottenShelf({ books, rotations: [], profile, limit: 5 });
    assert.ok(sidebarForgotten.length > 0 && sidebarForgotten.every((p) => Boolean(p.restingLabel)));

    // 4. Unexpected pairing rotates cleanly when excludePairKeys is passed
    const pair1 = buildUnexpectedPairing({ books, profile });
    assert.ok(pair1);
    const pair2 = buildUnexpectedPairing({
      books,
      profile,
      excludePairKeys: [pair1.pairKey],
    });
    assert.ok(pair2);
    assert.notEqual(pair1.pairKey, pair2.pairKey);

    // 5. Bunko's Discoveries vary across calendar days
    const dayOne = computeBunkoDiscoveries({
      books,
      rotations: [],
      profile,
      limit: 3,
      referenceDate: new Date('2026-06-01T10:00:00Z'),
    });
    const dayTwo = computeBunkoDiscoveries({
      books,
      rotations: [],
      profile,
      limit: 3,
      referenceDate: new Date('2026-06-02T10:00:00Z'),
    });
    const sig1 = dayOne.map((d) => d.bookId).join(',');
    const sig2 = dayTwo.map((d) => d.bookId).join(',');
    assert.notEqual(sig1, sig2);
  });

  it('formatLastReadPillLabel & store intake alreadyRead support', async () => {
    const ref = new Date(2026, 4, 20, 14, 0, 0); // May 20, 2026
    assert.equal(formatLastReadPillLabel(new Date(2026, 4, 20, 9, 0, 0).toISOString(), ref), 'Last read today');
    assert.equal(formatLastReadPillLabel(new Date(2026, 4, 17, 12, 0, 0).toISOString(), ref), 'Last read 3d ago');
    assert.equal(formatLastReadPillLabel('2025-05-13', ref), 'Last read 13 May 2025');

    const store = await createTestStore();
    const p1 = store.getState().profiles[0];

    const saved = await store.addBookFromCandidate(
      {
        candidateKey: 'cand_read_test',
        isbn13: '9781234567897',
        title: 'Already Read Classic',
        authors: ['Jane Doe'],
        format: 'hardcover',
        readingStage: 'picture-book',
        ageMin: 3,
        ageMax: 6,
        spineColor: '#0d9488',
        tags: [{ slug: 'bedtime', label: 'Bedtime', source: 'manual' }],
        subjects: ['Bedtime'],
        sources: [{ provider: 'manual', fetchedAt: new Date().toISOString() }],
      },
      {
        collectionStatus: 'owned',
        loved: true,
        alreadyRead: true,
        readByProfileId: p1.id,
      }
    );

    assert.ok(saved.lastReadAt);
    assert.ok(saved.lovedByProfileIds?.includes(p1.id));
    const updatedProfile = store.getState().profiles.find((p) => p.id === p1.id);
    assert.ok(updatedProfile?.readHistoryBookIds.includes(saved.id));
  });

  it('runLibrarianTurn handles focusedBook ("Chat about this book") Q&A turns with grounded metadata and honest agent notices', async () => {
    const books = makeFixtureBooks().map((b, idx) =>
      idx === 0
        ? {
            ...b,
            summaryPitch: 'A luminous woodland walk where two quiet foxes spot constellations.',
            averageRating: 4.8,
            ratingsCount: 215,
          }
        : b
    );
    const profile = makeFixtureProfile();
    /** @type {import('../src/types/models.js').LibrarianFocusedBook} */
    const focused = {
      key: 'book:b1',
      bookId: 'b1',
      title: 'Moonlight Foxes',
      authors: ['Sora Takahashi'],
      ageMin: 3,
      ageMax: 6,
      readingStage: 'picture-book',
      format: 'picture-book',
      tags: ['bedtime', 'nature', 'foxes'],
      summaryPitch: 'A luminous woodland walk where two quiet foxes spot constellations.',
      matchSource: 'owned',
    };

    const aboutTurn = await runLibrarianTurn({
      query: 'What is it about?',
      focusedBook: focused,
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(aboutTurn.intent, 'book-qa');
    assert.equal(aboutTurn.styleTag, 'book-qa');
    assert.ok(aboutTurn.text.includes('woodland walk'));
    assert.ok(aboutTurn.offlineNotice?.includes('full book contents are never accessed'));

    const reviewTurn = await runLibrarianTurn({
      query: 'Provide me some reviews?',
      focusedBook: focused,
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: true,
      llmAgentStatus: { connected: false, providerLabel: 'No AI agent' },
    });
    assert.ok(reviewTurn.text.includes('4.8/5'));
    assert.ok(reviewTurn.offlineNotice?.includes('Connect Gemini'));

    const ageTurn = await runLibrarianTurn({
      query: 'Will my 4yo like it?',
      focusedBook: focused,
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.ok(ageTurn.text.includes('Moonlight Foxes'));
    assert.ok(ageTurn.text.includes('3–6') || ageTurn.text.includes('3-6'));

    const similarTurn = await runLibrarianTurn({
      query: 'Find books like this',
      focusedBook: focused,
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(similarTurn.styleTag, 'similar-books');
    assert.ok((similarTurn.bookCards || []).length > 0);
  });

  it('runLibrarianTurn asks clarifying questions with author/mood/topic pills and understands direct follow-up replies', async () => {
    const books = makeFixtureBooks();
    const profile = makeFixtureProfile();

    // 1. Generic "Other books by an author" asks which author with shelf author pills
    const askAuthor = await runLibrarianTurn({
      query: 'Other books by an author',
      intentOverride: 'find-author',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(askAuthor.styleTag, 'clarify-author');
    assert.ok(askAuthor.disambiguation?.options.some((o) => o.label === 'Sora Takahashi'));

    // Direct short follow-up typing author name resolves to find-author
    const authorReply = await runLibrarianTurn({
      query: 'Sora Takahashi',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
      conversationMessages: [askAuthor],
    });
    assert.equal(authorReply.styleTag, 'author-search');
    assert.ok(authorReply.bookCards?.some((c) => c.authors.includes('Sora Takahashi')));

    // 2. Generic "Search by mood or setting" asks what mood with default mood pills
    const askMood = await runLibrarianTurn({
      query: 'Search by mood or setting',
      intentOverride: 'find-mood',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(askMood.styleTag, 'clarify-mood');
    assert.ok((askMood.disambiguation?.options.length || 0) >= 5);

    // 3. Generic "Search by title, author or subject" asks what to search with shelf topic pills
    const askSearch = await runLibrarianTurn({
      query: 'Search by title, author or subject',
      intentOverride: 'find-search',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(askSearch.styleTag, 'clarify-search');
    assert.ok((askSearch.disambiguation?.options.length || 0) >= 2);

    // Direct short follow-up typing subject resolves to find-search
    const searchReply = await runLibrarianTurn({
      query: 'foxes',
      books,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
      conversationMessages: [askSearch],
    });
    assert.equal(searchReply.styleTag, 'catalog-search');
    assert.ok(searchReply.bookCards?.some((c) => c.bookId === 'b1'));
  });

  it('runLibrarianTurn searches saved offline catalogBooks for search and wishlist queries when offline', async () => {
    const books = makeFixtureBooks();
    const profile = makeFixtureProfile();
    /** @type {import('../src/types/models.js').CatalogBookRecord[]} */
    const offlineCatalog = [
      {
        id: 'cat_9780140500325',
        book_key: '9780140500325',
        isbn_13: '9780140500325',
        title: 'The Snowy Day',
        authors: ['Ezra Jack Keats'],
        format: 'hardcover',
        reading_stage: 'picture-book',
        age_min: 2,
        age_max: 5,
        tags: ['seasons', 'snow', 'bedtime'],
        subjects: ['Winter'],
        source: 'canonical_catalog',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'cat_9780064431781',
        book_key: '9780064431781',
        isbn_13: '9780064431781',
        title: 'Goodnight Moon',
        authors: ['Margaret Wise Brown'],
        format: 'board-book',
        reading_stage: 'board-toddler',
        age_min: 0,
        age_max: 3,
        tags: ['bedtime', 'sleep'],
        subjects: ['Bedtime'],
        source: 'canonical_catalog',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    const offlineSearch = await runLibrarianTurn({
      query: 'Find Snowy Day',
      intentOverride: 'find-search',
      books,
      catalogBooks: offlineCatalog,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(offlineSearch.styleTag, 'catalog-search');
    assert.equal(offlineSearch.responseSource, 'catalog');
    assert.ok(offlineSearch.bookCards?.some((c) => c.title === 'The Snowy Day'));
    assert.ok(offlineSearch.offlineNotice?.toLowerCase().includes('offline'));

    const offlineWishlist = await runLibrarianTurn({
      query: 'Find bedtime ideas for my wishlist',
      intentOverride: 'wishlist-ideas',
      topicHint: 'bedtime',
      books,
      catalogBooks: offlineCatalog,
      rotations: [],
      profiles: [profile],
      activeProfileId: profile.id,
      isOnline: false,
    });
    assert.equal(offlineWishlist.styleTag, 'wishlist-proposal');
    assert.ok(
      (offlineWishlist.wishlistProposal?.books || []).some((c) => c.title === 'Goodnight Moon' || c.title === 'The Snowy Day')
    );
    assert.ok(offlineWishlist.offlineNotice?.toLowerCase().includes('offline'));
  });
});

