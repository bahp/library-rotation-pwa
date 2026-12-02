/**
 * @fileoverview Unit and integration tests for the GitHub-shareable Curated Discovery Canon:
 * 1. GitHub/HTTPS URL normalization and private-host / unsafe-scheme rejection
 * 2. Static `public/curated-canon.json` validation & 1:1 parity with bundled starter entries
 * 3. Privacy-safe PII stripping (`bookToCanonEntry` + `serializeCanonJson`)
 * 4. Age/stage/topic ranking & household exclusion (`rankCanonCandidatesForProfile`)
 * 5. Store CRUD actions, remote URL sync, reset, and `migrateState` persistence
 * 6. Offline Bunko librarian integration (`wishlist-ideas` returning curated canon picks)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  bookToCanonEntry,
  canonEntryToCandidate,
  fetchRemoteCanon,
  getEffectiveCanonEntries,
  getVisibleCanonEntries,
  isCanonEntryInHousehold,
  normalizeGitHubCanonUrl,
  parseCanonJsonPayload,
  rankCanonCandidatesForProfile,
  resolveCanonCoverUrl,
  serializeCanonJson,
} from '../src/features/catalog/canon-engine.js';
import { DEFAULT_CURATED_CANON_ENTRIES } from '../src/data/curated-canon.js';
import { runLibrarianTurn } from '../src/features/librarian/librarian-engine.js';
import {
  deriveSummaryPitch,
  getBookSummaryPitch,
  normalizeBookTags,
  resolveBookTagSource,
} from '../src/types/models.js';
import { createStorageAdapter, migrateState } from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';

describe('Curated Discovery Canon Engine', () => {
  it('normalizes GitHub blob/raw URLs and rejects unsafe schemes or private hosts', () => {
    const blob = normalizeGitHubCanonUrl(
      'https://github.com/octocat/family-library/blob/main/public/curated-canon.json'
    );
    assert.equal(blob.ok, true);
    assert.equal(
      blob.normalizedUrl,
      'https://raw.githubusercontent.com/octocat/family-library/main/public/curated-canon.json'
    );
    assert.ok(blob.displayLabel.includes('octocat/family-library'));

    const raw = normalizeGitHubCanonUrl(
      'https://raw.githubusercontent.com/octocat/family-library/main/public/curated-canon.json'
    );
    assert.equal(raw.ok, true);
    assert.equal(
      raw.normalizedUrl,
      'https://raw.githubusercontent.com/octocat/family-library/main/public/curated-canon.json'
    );

    const staticPath = normalizeGitHubCanonUrl('./curated-canon.json');
    assert.equal(staticPath.ok, true);
    assert.equal(staticPath.normalizedUrl, './curated-canon.json');

    const ghPagesPath = normalizeGitHubCanonUrl('/library-rotation/curated-canon.json');
    assert.equal(ghPagesPath.ok, true);
    assert.equal(ghPagesPath.normalizedUrl, '/library-rotation/curated-canon.json');

    for (const badUrl of [
      'http://raw.githubusercontent.com/a/b/main/canon.json',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://user:pass@raw.githubusercontent.com/a/b/main/canon.json',
      'https://localhost:3000/curated-canon.json',
      'https://127.0.0.1/curated-canon.json',
      'https://192.168.1.25/curated-canon.json',
      'https://github.com/octocat/family-library',
    ]) {
      const checked = normalizeGitHubCanonUrl(badUrl);
      assert.equal(checked.ok, false, `Expected failure for ${badUrl}`);
    }
  });

  it('validates /public/curated-canon.json and bundled DEFAULT_CURATED_CANON_ENTRIES independently', () => {
    const jsonPath = path.resolve(process.cwd(), 'public/curated-canon.json');
    const rawJson = fs.readFileSync(jsonPath, 'utf8');
    const parsed = parseCanonJsonPayload(rawJson);

    assert.ok(parsed.entries.length >= 1);
    assert.equal(new Set(parsed.entries.map((e) => e.id)).size, parsed.entries.length);

    assert.ok(DEFAULT_CURATED_CANON_ENTRIES.length >= 25);
    const bundledParsed = parseCanonJsonPayload({
      version: 1,
      name: 'Bundled Canon',
      entries: [...DEFAULT_CURATED_CANON_ENTRIES],
    });
    assert.equal(bundledParsed.entries.length, DEFAULT_CURATED_CANON_ENTRIES.length);
    assert.equal(
      new Set(DEFAULT_CURATED_CANON_ENTRIES.map((e) => e.id)).size,
      DEFAULT_CURATED_CANON_ENTRIES.length
    );
  });

  it('strips all household PII when exporting books to a Curated Canon', () => {
    const householdBook = {
      id: 'bk_private_1',
      isbn13: '9780399226908',
      title: 'The Very Hungry Caterpillar',
      authors: ['Eric Carle'],
      format: 'board-book',
      readingStage: 'board-toddler',
      ageMin: 1,
      ageMax: 4,
      language: 'english',
      tags: [
        { slug: 'animals', label: 'Animals', source: 'rule' },
        { slug: 'counting', label: 'Counting', source: 'manual' },
      ],
      coverUrl: 'https://covers.openlibrary.org/b/isbn/9780399226908-L.jpg',
      synopsis: 'A caterpillar eats through the week before becoming a butterfly.',
      // Private household metadata that MUST NEVER appear in exported JSON:
      notes: 'Bought for Mia 3rd birthday at Powell Books',
      bookNotes: [{ id: 'n1', authorName: 'Mom', text: 'Mia loves the holes', createdAt: '2026-01-01' }],
      recordings: [{ id: 'r1', title: 'Grandpa reading', durationMs: 12000 }],
      owners: ['child_mia', 'shared'],
      rotationHistory: ['rot_1'],
      userRating: 5,
      discardedAt: '2026-02-01',
      estimatedValue: 18.99,
      purchasePrice: 12.5,
      shelfLocation: 'Nursery Top Shelf',
    };

    const canonEntry = bookToCanonEntry(householdBook, {
      whyRecommended: 'Tactile classic for toddlers learning days and counting.',
    });
    assert.ok(canonEntry);
    assert.equal(canonEntry.title, 'The Very Hungry Caterpillar');
    assert.deepEqual(canonEntry.tags, ['animals', 'counting']);

    const exportedJson = serializeCanonJson([canonEntry]);
    const serializedRecord = /** @type {Record<string, any>} */ (JSON.parse(exportedJson).entries[0]);

    for (const forbidden of [
      'notes',
      'bookNotes',
      'recordings',
      'owners',
      'rotationHistory',
      'userRating',
      'discardedAt',
      'estimatedValue',
      'purchasePrice',
      'shelfLocation',
    ]) {
      assert.equal(Object.hasOwn(serializedRecord, forbidden), false, `Found leaked field: ${forbidden}`);
    }
    assert.equal(exportedJson.includes('Mia'), false);
    assert.equal(exportedJson.includes('Grandpa'), false);
    assert.equal(exportedJson.includes('Powell'), false);
  });

  it('ranks canon entries by reader age, topics, and excludes household/discarded books', () => {
    /** @type {import('../src/types/models.js').ChildProfile} */
    const profile = {
      id: 'p_leo',
      name: 'Leo',
      age: 5,
      readingStage: 'picture-book',
      defaultRotationSize: 5,
      cooldownDays: 21,
      avatarTone: 'teal',
      favoriteTopics: ['space', 'science-stem'],
      readHistoryBookIds: [],
      createdAt: new Date().toISOString(),
    };

    const firstSeed = DEFAULT_CURATED_CANON_ENTRIES[0];
    const spaceSeed = DEFAULT_CURATED_CANON_ENTRIES.find((e) => e.tags.includes('space')) || firstSeed;

    /** @type {import('../src/types/models.js').Book[]} */
    const existingBooks = [
      {
        id: 'owned_1',
        isbn13: firstSeed.isbn13 || '',
        title: firstSeed.title,
        authors: firstSeed.authors,
        format: firstSeed.format || 'hardcover',
        readingStage: firstSeed.readingStage || 'picture-book',
        ageMin: 3,
        ageMax: 7,
        subjects: [...firstSeed.tags],
        tags: firstSeed.tags.map((slug) => ({ slug, label: slug, source: 'manual' })),
        collectionStatus: 'owned',
        addedAt: new Date().toISOString(),
        spineColor: 'teal',
        sources: [{ provider: 'manual', fetchedAt: new Date().toISOString() }],
      },
      {
        id: 'disc_1',
        isbn13: spaceSeed.isbn13 || '',
        title: spaceSeed.title,
        authors: spaceSeed.authors,
        format: spaceSeed.format || 'hardcover',
        readingStage: spaceSeed.readingStage || 'picture-book',
        ageMin: 3,
        ageMax: 7,
        subjects: [...spaceSeed.tags],
        tags: spaceSeed.tags.map((slug) => ({ slug, label: slug, source: 'manual' })),
        collectionStatus: 'interested',
        discardedByProfileIds: [profile.id],
        addedAt: new Date().toISOString(),
        spineColor: 'amber',
        sources: [{ provider: 'curated-canon', fetchedAt: new Date().toISOString() }],
      },
    ];

    assert.equal(isCanonEntryInHousehold(firstSeed, existingBooks, profile.id), true);
    assert.equal(isCanonEntryInHousehold(spaceSeed, existingBooks, profile.id), true);

    const ranked = rankCanonCandidatesForProfile({
      canonEntries: DEFAULT_CURATED_CANON_ENTRIES,
      books: existingBooks,
      profile,
      topic: 'animals',
      limit: 6,
    });

    assert.ok(ranked.length > 0 && ranked.length <= 6);
    assert.ok(!ranked.some((r) => r.entry.id === firstSeed.id));
    assert.ok(!ranked.some((r) => r.entry.id === spaceSeed.id));
    assert.ok(ranked[0].candidate.sources[0].provider === 'curated-canon');
    assert.ok(canonEntryToCandidate(ranked[0].entry).title === ranked[0].entry.title);
  });

  it('supports store Canon Studio CRUD, remote GitHub URL sync, reset, and migrateState persistence', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();

    const saved = await store.addBookFromCandidate(
      {
        candidateKey: 'cand_canon_add_1',
        isbn13: '9780385376716',
        title: 'The Wonderful Things You Will Be',
        authors: ['Emily Winfield Martin'],
        format: 'hardcover',
        readingStage: 'picture-book',
        ageMin: 2,
        ageMax: 6,
        spineColor: 'amber',
        tags: [{ slug: 'family', label: 'Family', source: 'manual' }],
        subjects: ['Family'],
        sources: [{ provider: 'manual', fetchedAt: new Date().toISOString() }],
      },
      { collectionStatus: 'owned' }
    );

    const addRes = await store.addBooksToDiscoveryCanon([saved.id], {
      [saved.id]: { whyRecommended: 'Sweet keepsake picture book for our shared wishlist.' },
    });
    assert.equal(addRes.addedCount, 1);

    const addedEntry = getEffectiveCanonEntries(store.getState().settings).find(
      (e) => e.isbn13 === '9780385376716'
    );
    assert.ok(addedEntry);
    assert.equal(
      addedEntry.whyRecommended,
      'Sweet keepsake picture book for our shared wishlist.'
    );

    await store.updateDiscoveryCanonEntry(addedEntry.id, {
      whyRecommended: 'Updated editorial note for families.',
      tags: ['family', 'bedtime'],
    });
    const updatedEntry = getEffectiveCanonEntries(store.getState().settings).find(
      (e) => e.id === addedEntry.id
    );
    assert.equal(updatedEntry?.whyRecommended, 'Updated editorial note for families.');
    assert.deepEqual(updatedEntry?.tags, ['family', 'bedtime']);

    // Verify migrateState preserves canon fields cleanly
    const migrated = migrateState(store.getState());
    assert.ok(
      migrated.settings.discoverySettings?.canonEntries?.some((e) => e.id === addedEntry.id)
    );

    await store.removeDiscoveryCanonEntry(addedEntry.id);
    assert.equal(
      getEffectiveCanonEntries(store.getState().settings).some((e) => e.id === addedEntry.id),
      false
    );

    // Mock globalThis.fetch for syncDiscoveryCanonFromUrl
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      assert.equal(
        String(url),
        'https://raw.githubusercontent.com/family/library/main/public/curated-canon.json'
      );
      return new Response(
        JSON.stringify({
          version: 1,
          name: 'Remote Family Canon',
          entries: [
            {
              title: 'The Snowy Day',
              authors: ['Ezra Jack Keats'],
              isbn13: '9780140501827',
              readingStage: 'picture-book',
              ageMin: 2,
              ageMax: 5,
              tags: ['seasons', 'classic'],
              whyRecommended: 'Quiet winter wonder.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const synced = await store.syncDiscoveryCanonFromUrl(
        'https://github.com/family/library/blob/main/public/curated-canon.json'
      );
      assert.equal(synced.entries.length, 1);
      assert.equal(synced.entries[0].title, 'The Snowy Day');
      assert.equal(
        store.getState().settings.discoverySettings?.discoveryCanonUrl,
        'https://raw.githubusercontent.com/family/library/main/public/curated-canon.json'
      );

      // Direct fetchRemoteCanon rejects unsafe URL before calling fetch
      await assert.rejects(
        () => fetchRemoteCanon('http://127.0.0.1/curated-canon.json'),
        /HTTPS/i
      );
    } finally {
      globalThis.fetch = origFetch;
    }

    await store.resetDiscoveryCanonToDefault();
    assert.equal(
      getEffectiveCanonEntries(store.getState().settings).length,
      DEFAULT_CURATED_CANON_ENTRIES.length
    );
    assert.equal(store.getState().settings.discoverySettings?.discoveryCanonUrl, '');
  });

  it('serves Curated Discovery Canon picks in Bunko offline wishlist-ideas turns', async () => {
    const reply = await runLibrarianTurn({
      query: 'Recommend a few great books for our wishlist',
      intentOverride: 'wishlist-ideas',
      books: [],
      rotations: [],
      profiles: [
        {
          id: 'p1',
          name: 'Maya',
          age: 5,
          readingStage: 'picture-book',
          defaultRotationSize: 5,
          cooldownDays: 21,
          avatarTone: 'amber',
          favoriteTopics: ['nature', 'bedtime'],
          readHistoryBookIds: [],
          createdAt: new Date().toISOString(),
        },
      ],
      activeProfileId: 'p1',
      isOnline: false,
    });

    const proposedBooks = reply.wishlistProposal?.books || [];
    assert.ok(proposedBooks.length > 0);
    assert.ok(proposedBooks.every((card) => card.matchSource === 'external'));
    assert.ok(reply.progressTrace?.some((s) => s.label.includes('Curated Discovery Canon')));
    assert.ok(reply.text.toLowerCase().includes('discovery canon'));
  });

  it('supports curated provenance priority, hidden canon entries, Open Library cover fallback, summaryPitch, and Discovery seeding', async () => {
    // 1. Curated tag provenance priority
    const tags = normalizeBookTags(
      [
        { slug: 'bedtime', label: 'Bedtime', source: 'rule' },
        { slug: 'bedtime', label: 'Bedtime', source: 'curated' },
        { slug: 'curated', label: 'Curated', source: 'curated' },
      ],
      { defaultSource: 'curated' }
    );
    const curatedBook = /** @type {any} */ ({
      tags,
      sources: [{ provider: 'curated-canon', fetchedAt: new Date().toISOString() }],
    });
    assert.equal(resolveBookTagSource(curatedBook, 'bedtime'), 'curated');
    assert.equal(resolveBookTagSource(curatedBook, 'curated'), 'curated');

    const cand = canonEntryToCandidate({
      id: 'c_cover_test',
      title: 'Coverless ISBN Test Book',
      authors: ['Test Author'],
      isbn13: '9780140501827',
      tags: ['animals'],
      whyRecommended: 'A gentle test pitch.',
    });
    assert.equal(cand.tags[0].source, 'curated');
    assert.equal(
      resolveCanonCoverUrl(undefined, '9780140501827'),
      'https://covers.openlibrary.org/b/isbn/9780140501827-L.jpg?default=false'
    );
    assert.equal(cand.coverUrl, 'https://covers.openlibrary.org/b/isbn/9780140501827-L.jpg?default=false');

    // 2. Summary pitch helpers for all books
    assert.equal(
      deriveSummaryPitch('First luminous sentence about foxes! Second sentence with extra plot details.'),
      'First luminous sentence about foxes!'
    );
    assert.equal(
      getBookSummaryPitch({ summaryPitch: 'Editorial pitch.', synopsis: 'Longer synopsis.' }),
      'Editorial pitch.'
    );
    assert.equal(
      getBookSummaryPitch({ synopsis: 'Derived opener sentence. More context follows.' }),
      'Derived opener sentence.'
    );

    // 3. Hidden canon entries excluded from visible entries, ranking, and discovery seeding
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();

    // Pre-add an unseeded visible canon entry as OWNED so seeding must NOT overwrite collectionStatus to 'interested'
    const initialTitles = new Set(store.getState().books.map((b) => b.title));
    const availableSeeds = DEFAULT_CURATED_CANON_ENTRIES.filter(
      (e) => !e.hidden && !initialTitles.has(e.title)
    );
    const existingSeed = availableSeeds[0];
    assert.ok(existingSeed);
    await store.addBookFromCandidate(
      {
        candidateKey: 'existing_seed_book',
        isbn13: existingSeed.isbn13 || '9780399214578',
        title: existingSeed.title,
        authors: existingSeed.authors,
        format: 'hardcover',
        readingStage: 'picture-book',
        spineColor: 'navy',
        tags: [],
        subjects: [],
        sources: [{ provider: 'manual', fetchedAt: new Date().toISOString() }],
      },
      { collectionStatus: 'owned' }
    );

    const hiddenTarget = availableSeeds[1];
    assert.ok(hiddenTarget);
    await store.updateDiscoveryCanonEntry(hiddenTarget.id, { hidden: true });
    const effectiveAfterHide = getEffectiveCanonEntries(store.getState().settings);
    const visibleAfterHide = getVisibleCanonEntries(store.getState().settings);
    assert.equal(effectiveAfterHide.some((e) => e.id === hiddenTarget.id && e.hidden === true), true);
    assert.equal(visibleAfterHide.some((e) => e.id === hiddenTarget.id), false);

    const rankedVisible = rankCanonCandidatesForProfile({
      canonEntries: effectiveAfterHide,
      books: [],
      profile: store.getState().profiles[0],
      limit: 50,
    });
    assert.equal(rankedVisible.some((r) => r.entry.id === hiddenTarget.id), false);

    const seedRes = await store.seedDiscoveryFromCanon();
    assert.ok(seedRes.seededCount >= 1);

    const allBooks = store.getState().books;
    // Hidden book was NOT seeded
    assert.equal(allBooks.some((b) => b.title === hiddenTarget.title), false);
    // Owned seed book remained 'owned' (never overwritten to 'interested')
    const keptOwnedBook = allBooks.find((b) => b.title === existingSeed.title);
    assert.equal(keptOwnedBook?.collectionStatus, 'owned');
    // Seeded Discovery book got 'curated' tag & provenance + coverUrl + summaryPitch
    const seededSample = allBooks.find((b) => b.collectionStatus === 'interested');
    assert.ok(seededSample);
    assert.ok(resolveBookTagSource(seededSample, 'curated') === 'curated');
    assert.ok(Boolean(seededSample.coverUrl));
    assert.ok(Boolean(seededSample.summaryPitch));
  });

  it('downloads hosted curated-canon.json on startup and updates Discovery automatically', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();

    const origFetch = globalThis.fetch;
    let payloadMode = 'initial';
    globalThis.fetch = async (url) => {
      assert.equal(String(url), './curated-canon.json');
      const entries =
        payloadMode === 'initial'
          ? [
              {
                id: 'canon_startup_visible',
                title: 'Startup Canon Pick',
                authors: ['Startup Author'],
                isbn13: '9780316515825',
                readingStage: 'picture-book',
                ageMin: 3,
                ageMax: 7,
                tags: ['adventure'],
                whyRecommended: 'Loaded on startup into Discovery.',
              },
              {
                id: 'canon_startup_hidden',
                title: 'Startup Hidden Adult Title',
                authors: ['Adult Author'],
                isbn13: '9780552149518',
                readingStage: 'adult',
                ageMin: 18,
                ageMax: 99,
                tags: [],
                hidden: true,
              },
            ]
          : [
              {
                id: 'canon_startup_visible',
                title: 'Startup Canon Pick',
                authors: ['Startup Author'],
                isbn13: '9780316515825',
                readingStage: 'picture-book',
                ageMin: 3,
                ageMax: 7,
                tags: ['adventure'],
                hidden: true,
              },
            ];
      return new Response(
        JSON.stringify({ version: 1, name: 'Hosted Canon', entries }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const res1 = await store.syncDiscoveryCanonOnStartup();
      assert.equal(res1.skipped, false);
      assert.equal(res1.fetchedCount, 2);
      assert.equal(res1.seededCount, 1);

      const books1 = store.getState().books;
      assert.equal(books1.some((b) => b.title === 'Startup Canon Pick' && b.collectionStatus === 'interested'), true);
      assert.equal(books1.some((b) => b.title === 'Startup Hidden Adult Title'), false);
      assert.equal(getEffectiveCanonEntries(store.getState().settings).length, 2);

      // Subsequent startup where the entry was hidden prunes the untouched Discovery seed
      payloadMode = 'hidden_update';
      await store.syncDiscoveryCanonOnStartup();
      const books2 = store.getState().books;
      assert.equal(books2.some((b) => b.title === 'Startup Canon Pick'), false);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
