/**
 * @fileoverview Unit & integration tests for the Schema v3 clean-slate two-tier DB,
 * hardened local rule-based tagger edge cases (marketing-fluff scrubbing & provenance),
 * deterministic Open Library / Wikidata / Wikipedia extraction, offline payload re-tagging,
 * series/similar grouping, and versioned Gemini prompt caching.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createEmptyOnboardingState,
  createStorageAdapter,
  normalizeBookRecord,
} from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';
import {
  CURRENT_SCHEMA_VERSION,
  findBookTag,
  getBookTagSlugs,
} from '../src/types/models.js';
import {
  evaluateLocalRules,
  stripDiacritics,
  stripMarketingFluff,
} from '../src/features/tagging/rule-tagger.js';
import { recomputeBookFromPayloads } from '../src/features/tagging/payload-retagger.js';
import { getSeriesAndSimilarBooksForBook } from '../src/features/tagging/recommendations.js';
import {
  extractMetadataFromOpenLibraryPayload,
  normalizeGoogleBooksItem,
} from '../src/features/catalog/normalizer.js';
import {
  createWikimediaEnrichmentProvider,
  extractMetadataFromWikidataPayload,
  extractMetadataFromWikipediaPayload,
} from '../src/features/catalog/providers/wikidata-wikipedia-provider.js';
import { GEMINI_ENRICHMENT_PROMPT_VERSION } from '../src/features/llm/llm-client.js';

describe('Clean-Slate Two-Tier DB, Tightened Rule Tagger & Metadata Providers', () => {
  it('scrubs promotional blurbs ("soon to be a major movie star!") and avoids author/idiom false positives', () => {
    const fluffSample =
      '#1 New York Times bestseller! Five-star reviews call this soon to be a major movie star and rock star sensation a Friday night favorite.';
    const { cleaned, stripped } = stripMarketingFluff(fluffSample);
    assert.ok(stripped.length >= 3, 'Expected marketing fluff phrases to be scrubbed');
    assert.equal(/\bmovie star\b/i.test(cleaned), false);
    assert.equal(/\brock star\b/i.test(cleaned), false);

    // Core regression test: "soon to be a major movie star!" must NEVER trigger "space"
    const evalFalsePos = evaluateLocalRules({
      title: 'Pip Finds His Hat',
      authors: ['Clara Space', 'Ben Fox', 'Jane Star'],
      synopsis:
        'A warm neighborhood story about Pip, a lost yellow hat, and his backyard lemonade stand — soon to be a major movie star! Winner of five-star reviews for Friday night and late night readers.',
      separateCategories: true,
    });

    assert.equal(
      evalFalsePos.tagSlugs.includes('space'),
      false,
      '"soon to be a major movie star!" + author "Clara Space" must NOT trigger space'
    );
    assert.equal(
      evalFalsePos.tagSlugs.includes('bedtime'),
      false,
      '"Friday night" / "late night" must NOT trigger bedtime'
    );
    assert.equal(
      evalFalsePos.tagSlugs.includes('animals'),
      false,
      'Author surname "Ben Fox" must NOT trigger animals'
    );
    assert.ok(
      evalFalsePos.strippedFluff.length > 0,
      'strippedFluff should record neutralized marketing blurb text'
    );

    // Owl Moon and Goodnight Moon nocturnal / nature / bedtime regression
    const owlMoonEval = evaluateLocalRules({
      title: 'Owl Moon',
      authors: ['Jane Yolen'],
      synopsis:
        'On a winter night under a full moon, a father and daughter walk into the cold woods hoping to spot a great horned owl.',
      separateCategories: true,
    });
    assert.equal(
      owlMoonEval.tagSlugs.includes('space'),
      false,
      '"Owl Moon" must NOT trigger "space"'
    );
    assert.ok(owlMoonEval.tagSlugs.includes('animals'));
    assert.ok(owlMoonEval.tagSlugs.includes('winter'));

    const goodnightMoonEval = evaluateLocalRules({
      title: 'Goodnight Moon',
      authors: ['Margaret Wise Brown'],
      synopsis:
        'In a great green room, tucked away in bed, is a little bunny saying goodnight to everything.',
      separateCategories: true,
    });
    assert.equal(
      goodnightMoonEval.tagSlugs.includes('space'),
      false,
      '"Goodnight Moon" must NOT trigger "space"'
    );
    assert.ok(goodnightMoonEval.tagSlugs.includes('bedtime'));

    const lunarSpaceEval = evaluateLocalRules({
      title: 'If You Decide to Go to the Moon',
      authors: ['Faith McNulty'],
      synopsis:
        'A boy boards a rocket and takes an unforgettable journey to the moon, learning about astronauts, gravity, and the lunar surface.',
      separateCategories: true,
    });
    assert.ok(
      lunarSpaceEval.tagSlugs.includes('space'),
      'Genuine lunar spaceflight story must trigger "space"'
    );
  });

  it('weights high-signal subjects/titles higher than synopsis prose and normalizes diacritics', () => {
    // High-signal subjects -> confidence 'high', descriptive rule detail
    const highSignal = evaluateLocalRules({
      title: 'Exploring the Solar System',
      subjects: ['Outer Space', 'Planets'],
      synopsis: 'A gentle guide to orbits around the sun.',
      separateCategories: true,
    });
    const spaceHighTag = highSignal.tags.find((t) => t.slug === 'space');
    assert.ok(spaceHighTag, 'Expected space tag from high-signal subjects/title');
    assert.equal(spaceHighTag?.source, 'rule');
    assert.equal(spaceHighTag?.confidence, 'high');
    assert.match(spaceHighTag?.detail || '', /rule:space/);
    assert.match(spaceHighTag?.detail || '', /subjects|title/);

    // Single synopsis-only mention -> confidence 'medium'
    const singleSynopsisHit = evaluateLocalRules({
      title: 'Window View',
      synopsis: 'Mia spots a bright constellation beside the crescent.',
      separateCategories: true,
    });
    const spaceMedTag = singleSynopsisHit.tags.find((t) => t.slug === 'space');
    assert.ok(spaceMedTag);
    assert.equal(spaceMedTag?.confidence, 'medium');

    // Explicit multi-token space synopsis with astronauts/rocket/Saturn
    const explicitSpace = evaluateLocalRules({
      title: 'Blast Off',
      synopsis: 'Astronauts launch a rocket past Saturn to the moon.',
      separateCategories: true,
    });
    assert.ok(explicitSpace.tagSlugs.includes('space'));

    // Diacritic and case normalization (ES + IT)
    assert.equal(stripDiacritics('Astronomía y niños'), 'Astronomia y ninos');
    const esSpace = evaluateLocalRules({
      title: 'Astronomía y cohetes',
      subjects: ['Niños en el bosque'],
      separateCategories: true,
    });
    assert.ok(esSpace.tagSlugs.includes('space'));
    assert.ok(esSpace.tagSlugs.includes('forest') || esSpace.tagSlugs.includes('nature'));

    const itNight = evaluateLocalRules({
      title: 'Buonanotte stelle cadenti',
      separateCategories: true,
    });
    assert.ok(itNight.tagSlugs.includes('bedtime'));
  });

  it('archives raw provider payloads in book_payloads while keeping lean books records & index queries', async () => {
    const storage = createStorageAdapter({ forceMemory: true, seedOnEmpty: false });
    const store = createAppStore(storage);
    await store.init();
    assert.equal(store.getState().schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.equal(store.getState().settings.retainRawProviderPayloads, true);

    const gbCandidate = normalizeGoogleBooksItem({
      id: 'gb_space_1',
      volumeInfo: {
        title: 'Rocket to Mars',
        subtitle: 'Space Explorers #1',
        authors: ['Elena Vance'],
        publishedDate: '2024',
        categories: ['Juvenile Fiction / Science & Nature / Astronomy'],
        description: 'Astronauts pilot their rocket across the solar system to Mars.',
        industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780000991001' }],
      },
    });
    assert.ok(gbCandidate);
    gbCandidate.openLibraryWorkKey = '/works/OL991W';
    gbCandidate.wikidataQid = 'Q991001';
    gbCandidate.series = { name: 'Space Explorers', number: 1, source: 'openlibrary' };

    const added = await store.addBookFromCandidate(gbCandidate, { collectionStatus: 'owned' });
    // Lean books store omits inline rawPayload blobs
    const normalizedLean = normalizeBookRecord(added);
    assert.equal(normalizedLean.sources.some((s) => 'rawPayload' in s), false);

    // book_payloads preserves untouched Google Books JSON + fetchedAt
    const archive = await store.getBookPayloadArchive(added.id);
    assert.ok(archive);
    assert.equal(archive?.bookId, added.id);
    assert.ok(archive?.googleBooks?.fetchedAt);
    assert.equal(archive?.googleBooks?.volume?.id, 'gb_space_1');

    // Secondary index queries
    const bySeries = await store.queryBooksByIndex('by_seriesName', 'Space Explorers');
    assert.deepEqual(
      bySeries.map((b) => b.id),
      [added.id]
    );
    const byWorkKey = await store.queryBooksByIndex('by_openLibraryWorkKey', '/works/OL991W');
    assert.deepEqual(
      byWorkKey.map((b) => b.id),
      [added.id]
    );
    const byQid = await store.queryBooksByIndex('by_wikidataQid', 'Q991001');
    assert.deepEqual(
      byQid.map((b) => b.id),
      [added.id]
    );
    const byTag = await store.queryBooksByIndex('by_tagSlugs', 'space');
    assert.deepEqual(
      byTag.map((b) => b.id),
      [added.id]
    );
    const bySubj = await store.queryBooksByIndex(
      'by_subjects',
      added.subjects[0] || ''
    );
    assert.deepEqual(
      bySubj.map((b) => b.id),
      [added.id]
    );

    // Cascade delete removes book_payloads archive
    await store.deleteBook(added.id);
    const afterDelete = await store.getBookPayloadArchive(added.id);
    assert.equal(afterDelete, null);
  });

  it('recomputeLibraryRulesFromPayloads runs offline, drops stale false-positive rule tags, and preserves manual + gemini tags', async () => {
    const storage = createStorageAdapter({ forceMemory: true, seedOnEmpty: false });
    const initial = createEmptyOnboardingState();
    initial.books = [
      normalizeBookRecord({
        id: 'bk_retag_1',
        isbn13: '9780000992001',
        title: 'Backyard Lemonade',
        authors: ['Mina Park'],
        format: 'hardcover',
        readingStage: 'picture-book',
        subjects: ['Friendship'],
        synopsis:
          'Mina opens a sunny lemonade stand on her block — soon to be a major movie star!',
        tags: [
          { slug: 'space', label: 'Space', source: 'rule', detail: 'legacy-false-positive' },
          { slug: 'family-favorite', label: 'Family Favorite', source: 'manual' },
          { slug: 'community-spirit', label: 'Community Spirit', source: 'gemini', detail: 'gemini:2026-11-v3' },
        ],
        collectionStatus: 'owned',
        condition: 'good',
        loved: false,
        addedAt: '2026-11-01T00:00:00.000Z',
        sources: [{ provider: 'open-library', externalId: '/books/OL1M' }],
      }),
    ];
    await storage.save(initial);
    await storage.saveBookPayload('bk_retag_1', {
      openLibrary: {
        fetchedAt: '2026-11-01T00:00:00.000Z',
        workKey: '/works/OL992W',
        work: {
          key: '/works/OL992W',
          subjects: ['Friendship', 'Cooking', 'Bakers'],
          description: 'Mina bakes muffins and shares a summer lemonade stand with neighbors.',
        },
        edition: {
          title: 'Backyard Lemonade',
          series: ['Neighborhood Kids #2'],
        },
      },
      gemini: {
        latestPromptVersion: '2026-11-v3',
        byPromptVersion: {
          '2026-11-v3': {
            fetchedAt: '2026-11-02T00:00:00.000Z',
            promptVersion: '2026-11-v3',
            model: 'gemini-2.5-flash',
            payload: {
              tags: ['community-spirit'],
            },
          },
        },
      },
    });

    const store = createAppStore(storage);
    await store.init();

    // Ensure ZERO network access during offline re-tagging
    const originalFetch = globalThis.fetch;
    globalThis.fetch = /** @type {any} */ (
      async () => {
        throw new Error('Offline recompute must NOT call fetch()');
      }
    );

    try {
      const summary = await store.recomputeLibraryRulesFromPayloads();
      assert.equal(summary.updatedBooksCount, 1);
      assert.ok(summary.removedRuleTagsCount >= 1);

      const updated = store.getState().books.find((b) => b.id === 'bk_retag_1');
      assert.ok(updated);

      // Obsolete false-positive rule tag 'space' removed
      assert.equal(getBookTagSlugs(updated).includes('space'), false);
      // Newly discovered Open Library + rule tags added cleanly
      assert.equal(findBookTag(updated, 'friendship')?.source, 'openlibrary');
      assert.ok(getBookTagSlugs(updated).includes('food'));
      assert.equal(updated.openLibraryWorkKey, '/works/OL992W');
      assert.equal(updated.series?.name, 'Neighborhood Kids');
      assert.equal(updated.series?.number, 2);

      // Manual & Gemini tags strictly preserved with original provenance
      assert.equal(findBookTag(updated, 'family-favorite')?.source, 'manual');
      assert.equal(findBookTag(updated, 'community-spirit')?.source, 'gemini');
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Pure function smoke check
    const pureRes = recomputeBookFromPayloads(
      initial.books[0],
      await storage.getBookPayload('bk_retag_1')
    );
    assert.equal(findBookTag(pureRes.updatedBook, 'family-favorite')?.source, 'manual');
  });

  it('extracts deterministic Open Library / Wikidata / Wikipedia metadata and groups series & similar books', async () => {
    // 1. Open Library extraction (series + installment number, workKey, subjects, openlibrary tags)
    const olMeta = extractMetadataFromOpenLibraryPayload({
      fetchedAt: '2026-11-01T00:00:00.000Z',
      workKey: '/works/OL333W',
      work: {
        key: '/works/OL333W',
        subjects: ['Dinosaurs', 'Outer Space', 'Humor'],
        description: { value: 'Rex builds a cardboard rocket ship in his bedroom.' },
      },
      edition: {
        series: ['Dino Explorers, #3'],
      },
    });
    assert.equal(olMeta.openLibraryWorkKey, '/works/OL333W');
    assert.deepEqual(olMeta.series, {
      name: 'Dino Explorers',
      number: 3,
      source: 'openlibrary',
    });
    assert.ok(olMeta.subjects.includes('Dinosaurs'));
    assert.equal(olMeta.tags.find((t) => t.slug === 'dinosaurs')?.source, 'openlibrary');

    // 2. Wikidata P179/P1545/P136/P921/P2899 & Wikipedia extract via Wikimedia provider + store integration
    const wikidataEntity = {
      id: 'Q777888',
      claims: {
        P179: [
          {
            mainsnak: { datavalue: { value: { id: 'Q1001' } } },
            qualifiers: { P1545: [{ datavalue: { value: '2' } }] },
          },
        ],
        P136: [{ mainsnak: { datavalue: { value: { id: 'Q1002' } } } }],
        P921: [{ mainsnak: { datavalue: { value: { id: 'Q1003' } } } }],
        P2899: [{ mainsnak: { datavalue: { value: { amount: '+4' } } } }],
      },
      sitelinks: {
        enwiki: { title: 'The Barnacle Express' },
      },
    };
    const wdMeta = extractMetadataFromWikidataPayload({
      qid: 'Q777888',
      entity: wikidataEntity,
      resolvedLabels: {
        Q1001: 'Harbor Tales',
        Q1002: 'Picture book',
        Q1003: 'Ocean wildlife',
      },
    });
    assert.equal(wdMeta.wikidataQid, 'Q777888');
    assert.equal(wdMeta.series?.name, 'Harbor Tales');
    assert.equal(wdMeta.series?.number, 2);
    assert.equal(wdMeta.series?.source, 'wikidata');
    assert.equal(wdMeta.targetAgeRange?.min, 4);
    assert.ok(wdMeta.tags.some((t) => t.slug === 'ocean' && t.source === 'wikidata'));

    const wpMeta = extractMetadataFromWikipediaPayload({
      pageTitle: 'The Barnacle Express',
      summary: {
        title: 'The Barnacle Express',
        wikibase_item: 'Q777888',
        description: "Children's picture book",
        extract:
          "The Barnacle Express is a children's picture book for ages 4-7 about whales and ocean tides in the Harbor Tales series.",
      },
    });
    assert.equal(wpMeta.wikidataQid, 'Q777888');
    assert.equal(wpMeta.series?.name, 'Harbor Tales');
    assert.equal(wpMeta.targetAgeRange?.min, 4);
    assert.equal(wpMeta.targetAgeRange?.max, 7);
    assert.ok(wpMeta.tags.some((t) => t.slug === 'ocean' && t.source === 'wikipedia'));

    // Full Wikimedia fetch + store archival pipeline with mocked fetchImpl
    const wikimedia = createWikimediaEnrichmentProvider({
      fetchImpl: async (url) => {
        const u = decodeURIComponent(String(url));
        if (u.includes('haswbstatement:P212')) {
          return new Response(
            JSON.stringify({ query: { search: [{ title: 'Q777888' }] } }),
            { status: 200 }
          );
        }
        if (u.includes('action=wbgetentities') && u.includes('ids=Q777888')) {
          return new Response(
            JSON.stringify({ entities: { Q777888: wikidataEntity } }),
            { status: 200 }
          );
        }
        if (u.includes('action=wbgetentities')) {
          return new Response(
            JSON.stringify({
              entities: {
                Q1001: { labels: { en: { value: 'Harbor Tales' } } },
                Q1002: { labels: { en: { value: 'Picture book' } } },
                Q1003: { labels: { en: { value: 'Ocean wildlife' } } },
              },
            }),
            { status: 200 }
          );
        }
        if (u.includes('/page/summary/The_Barnacle_Express')) {
          return new Response(
            JSON.stringify({
              title: 'The Barnacle Express',
              wikibase_item: 'Q777888',
              description: "Children's picture book",
              extract:
                "The Barnacle Express is an illustrated story about playful whales and ocean tides for ages 4-7.",
              content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/The_Barnacle_Express' } },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      },
    });

    const storage = createStorageAdapter({ forceMemory: true, seedOnEmpty: false });
    const store = createAppStore(storage);
    await store.init();
    const added = await store.addManualBook({
      title: 'The Barnacle Express',
      authors: ['Nora Tide'],
      isbn: '9780000993007',
      format: 'hardcover',
      readingStage: 'picture-book',
      tags: ['ocean'],
    });
    const enrichRes = await store.enrichBookFromWikimedia(added.id, {
      enrichBookWithWikimedia: wikimedia.enrichBook,
    });
    assert.equal(enrichRes.book.wikidataQid, 'Q777888');
    assert.equal(enrichRes.book.series?.name, 'Harbor Tales');
    assert.equal(enrichRes.book.series?.number, 2);
    assert.ok(enrichRes.book.synopsis?.includes('playful whales'));

    const archive = await store.getBookPayloadArchive(added.id);
    assert.equal(archive?.wikidata?.qid, 'Q777888');
    assert.equal(archive?.wikipedia?.pageTitle, 'The Barnacle Express');

    // 3. Series grouping ordered by installment number + similar books
    const b1 = normalizeBookRecord({
      id: 'ht_1',
      isbn13: '9780000993101',
      title: 'Harbor Dawn',
      authors: ['Nora Tide'],
      format: 'hardcover',
      readingStage: 'picture-book',
      series: { name: 'Harbor Tales', number: 1, source: 'wikidata' },
      tags: [{ slug: 'ocean', label: 'Ocean', source: 'wikidata' }],
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      addedAt: '2026-01-01T00:00:00.000Z',
      sources: [],
    });
    const b3 = normalizeBookRecord({
      id: 'ht_3',
      isbn13: '9780000993103',
      title: 'Harbor Starlight',
      authors: ['Nora Tide'],
      format: 'hardcover',
      readingStage: 'picture-book',
      series: { name: 'Harbor Tales', number: 3, source: 'wikidata' },
      tags: [{ slug: 'ocean', label: 'Ocean', source: 'wikidata' }],
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      addedAt: '2026-01-01T00:00:00.000Z',
      sources: [],
    });
    const similarOcean = normalizeBookRecord({
      id: 'ocean_sim',
      isbn13: '9780000993199',
      title: 'Whale Song',
      authors: ['Sam Coral'],
      format: 'hardcover',
      readingStage: 'picture-book',
      tags: [{ slug: 'ocean', label: 'Ocean', source: 'rule' }],
      collectionStatus: 'owned',
      condition: 'good',
      loved: true,
      addedAt: '2026-01-01T00:00:00.000Z',
      sources: [],
    });

    const grouped = getSeriesAndSimilarBooksForBook(
      enrichRes.book,
      [enrichRes.book, b3, b1, similarOcean],
      null,
      6
    );
    assert.equal(grouped.seriesName, 'Harbor Tales');
    assert.deepEqual(
      grouped.seriesBooks.map((b) => b.id),
      ['ht_1', 'ht_3']
    );
    assert.ok(grouped.similarBooks.some((item) => item.book.id === 'ocean_sim'));
  });

  it('caches on-demand Gemini enrichment by promptVersion in book_payloads unless forceRefresh is set', async () => {
    const storage = createStorageAdapter({ forceMemory: true, seedOnEmpty: false });
    const store = createAppStore(storage);
    await store.init();
    const book = await store.addManualBook({
      title: 'Cloud Painter',
      authors: ['Ava Sky'],
      isbn: '9780000994004',
      format: 'hardcover',
      readingStage: 'picture-book',
      tags: ['seasons'],
      synopsis: 'A young painter captures drifting cloud shapes across seasons.',
    });

    let llmCalls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = /** @type {any} */ (
      async (/** @type {string | URL} */ url) => {
        if (String(url).includes('/api/llm/generate')) {
          llmCalls += 1;
          return new Response(
            JSON.stringify({
              ok: true,
              modelUsed: 'gemini-2.5-flash',
              data: {
                interactiveFormats: [],
                developmentalThemes: ['creativity'],
                concepts: ['seasons'],
                freeform: ['cloud-art'],
                readingStage: 'picture-book',
                readingLevelHint: 'Storytime Read-Aloud · ~5 min',
                descriptionHighlights: ['Celebrates imagination and seasonal observation'],
                seriesName: 'Sky Studio',
                seriesNumber: 1,
                targetAgeMin: 4,
                targetAgeMax: 7,
                synopsis: 'Ava watches shifting clouds and paints each season with wonder.',
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }
    );

    try {
      const first = await store.queryCategorizedTagsForBook(book.id);
      assert.equal(llmCalls, 1);
      assert.equal(first.fromCache, false);
      assert.equal(first.promptVersion, GEMINI_ENRICHMENT_PROMPT_VERSION);

      // Verify persisted in book_payloads keyed by promptVersion
      const archive = await store.getBookPayloadArchive(book.id);
      assert.equal(archive?.gemini?.latestPromptVersion, GEMINI_ENRICHMENT_PROMPT_VERSION);
      assert.ok(archive?.gemini?.byPromptVersion?.[GEMINI_ENRICHMENT_PROMPT_VERSION]);

      // Second call hits cache with 0 LLM network calls
      const second = await store.queryCategorizedTagsForBook(book.id);
      assert.equal(llmCalls, 1);
      assert.equal(second.fromCache, true);
      assert.ok(second.allTags.includes('creativity'));
      assert.equal(second.seriesName, 'Sky Studio');

      // forceRefresh: true triggers fresh Gemini query
      const refreshed = await store.queryCategorizedTagsForBook(book.id, { forceRefresh: true });
      assert.equal(llmCalls, 2);
      assert.equal(refreshed.fromCache, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
