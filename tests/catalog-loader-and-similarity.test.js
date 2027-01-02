/**
 * @fileoverview Unit & integration tests for canonical catalog loading (`public/data/catalog.json`),
 * `bunko-metadata` v2 mapping, curation override support, local caching, and optional
 * precomputed similarity neighbors + cold-start fallback.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CATALOG_MAPPING_VERSION,
  catalogBookRecordToBook,
  catalogBookRecordToCandidate,
  loadCanonicalCatalog,
  mapBunkoMetadataItemToCatalogRecord,
  parseCatalogJsonPayload,
  searchCatalogRecords,
} from '../src/features/catalog/catalog-loader.js';
import {
  getSeriesAndSimilarBooksForBook,
  rankCatalogSimilarCandidates,
  scoreSimilarBooksForAnchor,
} from '../src/features/tagging/recommendations.js';
import { rankCatalogRecordsForShelf } from '../src/features/tagging/discovery-engine.js';
import { createStorageAdapter } from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';

describe('Canonical Catalog Loader & Optional Similarity Neighbors', () => {
  it('parses the bundled public/data/catalog.json cleanly and honors curation.override fields', () => {
    const catalogPath = path.resolve(process.cwd(), 'public/data/catalog.json');
    const rawJson = fs.readFileSync(catalogPath, 'utf8');
    const parsed = parseCatalogJsonPayload(rawJson);

    assert.equal(parsed.schemaVersion, 2);
    assert.ok(parsed.records.length >= 1472);

    const mog = parsed.records.find((r) => r.book_key === '9780006647553');
    assert.ok(mog);
    assert.equal(mog?.title?.replace(/[’‘]/g, "'"), "Mog's Bad Thing");
    assert.deepEqual(mog?.authors, ['Judith Kerr']);
    assert.equal(mog?.format, 'paperback');
    assert.equal(mog?.published_year, 2026);
    assert.equal(mog?.language, 'english');
    assert.equal(mog?.page_count, 32);
    assert.ok(mog?.subjects?.includes('Animals & Nature'));
    assert.equal(mog?.tags?.includes('string'), false);

    const ivy = parsed.records.find((r) => r.book_key === '9780811849098');
    assert.ok(ivy);
    assert.equal(ivy?.title, 'Ivy + Bean');
    assert.ok(ivy?.curation_override);
  });

  it('maps optional neighbors, dimensions, contributors, and audience age months while omitting heavy provenance internals', () => {
    const mapped = mapBunkoMetadataItemToCatalogRecord({
      book_key: '9780140501827',
      title: 'Make Way for Ducklings',
      contributors: [
        { name: 'Robert McCloskey', role: 'author' },
        { name: 'Jane Illustrator', role: 'illustrator' },
      ],
      identifiers: { isbn13: '9780140501827', isbn10: '0140501827' },
      publication: {
        format: 'Hardback',
        language: 'en',
        page_count: 68,
        publish_date: '1941',
        dimensions_text: '240 x 195 x 12 mm',
        weight_grams: 340,
      },
      audience: { age_min_months: 36, age_max_months: 84 },
      taxonomy: {
        categories: ['YNN: Animals & Nature'],
        tags: ['Ducks', 'Boston', 'string'],
        consensus_tags: ['animals'],
      },
      media: {
        cover_url: 'https://covers.openlibrary.org/b/isbn/9780140501827-L.jpg',
        source_url: 'https://openlibrary.org/books/OL123M',
      },
      commerce: { primary: { price: 18.99 } },
      ratings: { primary: { average: 4.9, count: 420, source: 'open_library' } },
      extensions: { heavyInternalData: true },
      neighbors: [
        { book_key: '9780064430173', score: 0.88, reason: 'Classic illustrated animal tale' },
      ],
    });

    assert.ok(mapped);
    assert.equal(mapped?.age_min, 3);
    assert.equal(mapped?.age_max, 7);
    assert.equal(mapped?.format, 'hardcover');
    assert.equal(mapped?.dimensions, '240 x 195 x 12 mm');
    assert.equal(mapped?.weight_grams, 340);
    assert.equal(mapped?.average_rating, 4.9);
    assert.equal(mapped?.ratings_count, 420);
    assert.equal(mapped?.rating_source, 'open_library');
    assert.equal(mapped?.source_url, 'https://openlibrary.org/books/OL123M');
    assert.equal(mapped?.contributors?.length, 2);
    assert.equal(mapped?.tags?.includes('string'), false);
    assert.equal(mapped?.neighbors?.length, 1);
    assert.equal('commerce' in /** @type {any} */ (mapped), false);
    assert.equal('ratings' in /** @type {any} */ (mapped), false);
    assert.equal('extensions' in /** @type {any} */ (mapped), false);

    const candidate = catalogBookRecordToCandidate(mapped);
    assert.equal(candidate.isbn13, '9780140501827');
    assert.equal(candidate.neighbors?.length, 1);
    assert.equal(candidate.ageMin, 3);
    assert.equal(candidate.ageMax, 7);
    assert.equal(candidate.averageRating, 4.9);
    assert.equal(candidate.previewLink, 'https://openlibrary.org/books/OL123M');
  });

  it('caches canonical catalog in repositories, merges overrides at read-time, and supports offline cache fallback', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();
    const repos = store.getRepositories();

    const samplePayload = {
      schema_version: 2,
      exported_at: '2026-12-10T15:04:48Z',
      total: 2,
      items: [
        {
          book_key: '9780399226908',
          title: 'The Very Hungry Caterpillar',
          contributors: [{ name: 'Eric Carle', role: 'author' }],
          identifiers: { isbn13: '9780399226908' },
          publication: { format: 'Board book', language: 'en', page_count: 26 },
          taxonomy: { tags: ['Caterpillars', 'Counting'], consensus_tags: ['animals'] },
        },
        {
          book_key: '9780064430173',
          title: 'Goodnight Moon',
          contributors: [{ name: 'Margaret Wise Brown', role: 'author' }],
          identifiers: { isbn13: '9780064430173' },
          publication: { format: 'Hardback', language: 'en', page_count: 32 },
          taxonomy: { tags: ['Bedtime'], consensus_tags: ['bedtime'] },
        },
      ],
    };

    const res1 = await store.warmCanonicalCatalog({
      fetcher: async () =>
        new Response(JSON.stringify(samplePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(res1.source, 'fetched');
    assert.equal(res1.count, 2);

    // Local field override alters read-time view without mutating stored catalog_books record
    await repos.overrides.put({
      book_id: 'cat_9780399226908',
      book_key: '9780399226908',
      field_name: 'title',
      old_value: 'The Very Hungry Caterpillar',
      new_value: 'The Very Hungry Caterpillar (Board Book)',
      status: 'pending',
    });

    const cachedRaw = await repos.catalogBooks.get('9780399226908');
    assert.equal(cachedRaw?.title, 'The Very Hungry Caterpillar');

    const isbnHits = await store.lookupCanonicalCatalog('9780399226908');
    assert.equal(isbnHits.length, 1);
    assert.equal(isbnHits[0].title, 'The Very Hungry Caterpillar (Board Book)');

    // Record a catalog override through store.recordCatalogOverride and confirm reactive cache + queue update
    const updatedFromOverride = await store.recordCatalogOverride(
      isbnHits[0].book_key || '9780399226908',
      {
        publisher: 'Philomel Books',
      }
    );
    assert.equal(updatedFromOverride?.publisher, 'Philomel Books');
    const refreshedCatalog = store.getCanonicalCatalogCache();
    const updatedRec = refreshedCatalog.find((r) => r.book_key === '9780399226908');
    assert.equal(updatedRec?.publisher, 'Philomel Books');
    const pendingSync = await repos.syncQueue.listPending();
    assert.ok(pendingSync.some((item) => item.entity_type === 'override' && item.payload?.field_name === 'publisher'));

    // Stale catalogMappingVersion triggers automatic re-fetch rather than serving stale cache
    await repos.syncMeta.update({ catalogMappingVersion: CATALOG_MAPPING_VERSION - 1 });
    const revalidated = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async () =>
        new Response(JSON.stringify(samplePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(revalidated.source, 'fetched');

    // Offline forceRefresh falls back gracefully to cached records
    const offlineRes = await loadCanonicalCatalog({
      repositories: repos,
      forceRefresh: true,
      fetcher: async () => {
        throw new Error('Network offline');
      },
    });
    assert.equal(offlineRes.source, 'offline-cache');
    assert.equal(offlineRes.count, 2);
  });

  it('uses optional precomputed neighbors when present and falls back cleanly for cold-start or unlinked books', () => {
    /** @type {import('../src/types/models.js').ChildProfile} */
    const profile = {
      id: 'prof_1',
      name: 'Maya',
      age: 4,
      readingStage: 'picture-book',
      favoriteTopics: ['animals'],
      defaultRotationSize: 5,
      cooldownDays: 14,
      avatarTone: 'teal',
      readHistoryBookIds: [],
      createdAt: '2026-12-01T00:00:00.000Z',
    };

    // Cold-start external book with NO neighbors and only minimal tags/author
    /** @type {import('../src/types/models.js').Book} */
    const coldStartAnchor = {
      id: 'ext_cold_1',
      isbn13: '9789999999001',
      title: 'Cold Start External Book',
      authors: ['Eric Carle'],
      format: 'picture-book' === 'picture-book' ? 'hardcover' : 'paperback',
      readingStage: 'picture-book',
      subjects: ['Animals'],
      tags: [{ slug: 'animals', label: 'Animals', source: 'rule' }],
      addedAt: '2026-12-01T00:00:00.000Z',
      spineColor: 'teal',
      sources: [{ provider: 'google-books', fetchedAt: '2026-12-01T00:00:00.000Z' }],
    };

    const neighborAnchor = {
      ...coldStartAnchor,
      id: 'cat_anchor_2',
      book_key: '9789999999002',
      authors: ['Unique Author'],
      tags: [],
      neighbors: [
        { book_key: '9780064430173', score: 0.92, reason: 'Gentle visual pacing match' },
      ],
    };

    const catalogRecords = [
      mapBunkoMetadataItemToCatalogRecord({
        book_key: '9780399226908',
        title: 'The Very Hungry Caterpillar',
        contributors: [{ name: 'Eric Carle', role: 'author' }],
        identifiers: { isbn13: '9780399226908' },
        publication: { format: 'Board book', language: 'en' },
        taxonomy: { consensus_tags: ['animals'] },
      }),
      mapBunkoMetadataItemToCatalogRecord({
        book_key: '9780064430173',
        title: 'Goodnight Moon',
        contributors: [{ name: 'Margaret Wise Brown', role: 'author' }],
        identifiers: { isbn13: '9780064430173' },
        publication: { format: 'Hardback', language: 'en' },
        taxonomy: { consensus_tags: ['bedtime'] },
      }),
    ].filter((r) => Boolean(r));

    // Cold-start anchor falls back seamlessly to author + tag matching
    const coldResults = rankCatalogSimilarCandidates({
      anchorBook: coldStartAnchor,
      catalogRecords: /** @type {any} */ (catalogRecords),
      profile,
      limit: 5,
    });
    assert.equal(coldResults.length, 1);
    assert.equal(coldResults[0].book.title, 'The Very Hungry Caterpillar');

    // Anchor with precomputed neighbor matches Goodnight Moon even without shared tags/authors
    const neighborResults = scoreSimilarBooksForAnchor({
      anchorBook: neighborAnchor,
      candidatePool: /** @type {any} */ (catalogRecords).map((/** @type {any} */ r) =>
        catalogBookRecordToBook(r)
      ),
      profile,
    });
    assert.equal(neighborResults.length, 1);
    assert.equal(neighborResults[0].book.title, 'Goodnight Moon');
    assert.equal(neighborResults[0].matchReasons[0], 'Gentle visual pacing match');

    // getSeriesAndSimilarBooksForBook includes canonical catalog entries
    const groupedFromCatalog = getSeriesAndSimilarBooksForBook(
      coldStartAnchor,
      /** @type {any} */ (catalogRecords).map((/** @type {any} */ r) =>
        catalogBookRecordToBook(r)
      ),
      profile,
      5
    );
    assert.equal(groupedFromCatalog.similarBooks.length, 1);
    assert.equal(groupedFromCatalog.similarBooks[0].book.title, 'The Very Hungry Caterpillar');

    // rankCatalogRecordsForShelf ranks local catalog picks for bedtime/topic shelves
    const bedtimePicks = rankCatalogRecordsForShelf({
      catalogRecords: /** @type {any} */ (catalogRecords),
      books: [],
      profile,
      intent: 'bedtime',
      topic: 'bedtime',
      limit: 5,
    });
    assert.equal(bedtimePicks.length, 1);
    assert.equal(bedtimePicks[0].candidate.title, 'Goodnight Moon');

    // Search helper finds records by author or title
    const searchHits = searchCatalogRecords(/** @type {any} */ (catalogRecords), 'carle');
    assert.equal(searchHits.length, 1);
    assert.equal(searchHits[0].book_key, '9780399226908');
  });

  it('preserves Arlo-shaped publisher/language/format/dimensions end-to-end without auto-computing age or stage, and clears removed items on catalog refresh', async () => {
    const arloRaw = {
      book_key: '9781529500001',
      title: 'Arlo and the Raven',
      subtitle: null,
      contributors: [{ name: 'Lucy Fleming', role: 'author' }],
      identifiers: { isbn13: '9781529500001' },
      publication: {
        publisher: 'Walker Books Ltd',
        publish_date: '2026-08-10',
        language: 'en',
        format: 'Paperback',
        page_count: 32,
        dimensions_text: '230 x 268 x 4 mm',
        weight_grams: null,
      },
    };

    const record = mapBunkoMetadataItemToCatalogRecord(arloRaw);
    assert.ok(record);
    assert.equal(record?.publisher, 'Walker Books Ltd');
    assert.equal(record?.language, 'english');
    assert.equal(record?.format, 'paperback');
    assert.equal(record?.page_count, 32);
    assert.equal(record?.published_year, 2026);
    assert.equal(record?.dimensions, '230 x 268 x 4 mm');
    assert.equal(record?.age_min, undefined);
    assert.equal(record?.age_max, undefined);
    assert.equal(record?.reading_stage, undefined);

    const candidate = catalogBookRecordToCandidate(record);
    assert.equal(candidate.publisher, 'Walker Books Ltd');
    assert.equal(candidate.language, 'english');
    assert.equal(candidate.format, 'paperback');
    assert.equal(candidate.dimensions, '230 x 268 x 4 mm');
    assert.equal(candidate.ageMin, undefined);
    assert.equal(candidate.ageMax, undefined);
    assert.equal(candidate.readingStage, undefined);

    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();
    const repos = store.getRepositories();

    // Load v1 catalog with 2 books, then replace with v2 catalog containing only Arlo
    const v1Payload = {
      schema_version: 2,
      exported_at: '2026-12-01T00:00:00Z',
      items: [
        arloRaw,
        {
          book_key: '9789999999999',
          title: 'Temporary Removed Title',
          contributors: [{ name: 'Old Author', role: 'author' }],
          identifiers: { isbn13: '9789999999999' },
        },
      ],
    };
    const v2Payload = {
      schema_version: 2,
      exported_at: '2026-12-12T00:00:00Z',
      items: [arloRaw],
    };

    await loadCanonicalCatalog({
      repositories: repos,
      catalogData: v1Payload,
      forceRefresh: true,
    });
    assert.equal(await repos.catalogBooks.count(), 2);

    await loadCanonicalCatalog({
      repositories: repos,
      catalogData: v2Payload,
      forceRefresh: true,
    });
    assert.equal(await repos.catalogBooks.count(), 1);
    assert.equal(await repos.catalogBooks.get('9789999999999'), null);

    const savedBook = await store.addBookFromCandidate(candidate, { collectionStatus: 'owned' });
    assert.equal(savedBook.publisher, 'Walker Books Ltd');
    assert.equal(savedBook.language, 'english');
    assert.equal(savedBook.format, 'paperback');
    assert.equal(savedBook.dimensions, '230 x 268 x 4 mm');
    assert.equal(savedBook.ageMin, undefined);
    assert.equal(savedBook.ageMax, undefined);
    assert.equal(savedBook.readingStage, undefined);
  });

  it('catalogBookRecordToCandidate & catalogBookRecordToBook memoize per record object', () => {
    const rec = mapBunkoMetadataItemToCatalogRecord({
      book_key: '9781406310000',
      title: 'Owl Babies',
      contributors: [{ name: 'Martin Waddell', role: 'author' }],
      identifiers: { isbn13: '9781406310000' },
      tags: ['animals', 'bedtime'],
    });
    assert.ok(rec);
    const candA = catalogBookRecordToCandidate(rec);
    const candB = catalogBookRecordToCandidate(rec);
    assert.strictEqual(candA, candB);

    const bookA = catalogBookRecordToBook(rec);
    const bookB = catalogBookRecordToBook(rec);
    assert.strictEqual(bookA, bookB);

    // Merged/overridden copy receives fresh conversion
    const updatedRec = { ...rec, title: 'Owl Babies (Board Book)' };
    const updatedBook = catalogBookRecordToBook(updatedRec);
    assert.notStrictEqual(updatedBook, bookA);
    assert.equal(updatedBook.title, 'Owl Babies (Board Book)');
  });

  it('skips re-parsing and DB rewrites when ETag, 304, or payload content hash matches remote catalog.json', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();
    const repos = store.getRepositories();

    const jsonBody = JSON.stringify({
      schema_version: 2,
      exported_at: '2026-12-15T14:59:40Z',
      items: [
        {
          book_key: '9780006647553',
          title: 'Mog’s Bad Thing',
          contributors: [{ name: 'Judith Kerr', role: 'author' }],
          identifiers: { isbn13: '9780006647553' },
        },
      ],
    });

    // 1. Initial load persists catalogHash and ETag
    const first = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async () =>
        new Response(jsonBody, {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"cat-v1"' },
        }),
    });
    assert.equal(first.source, 'fetched');
    const meta1 = await repos.syncMeta.get();
    assert.equal(meta1.catalogEtag, '"cat-v1"');
    assert.ok(meta1.catalogHash?.startsWith('fnv2-'));

    // 2. Conditional 304 Not Modified sends If-None-Match and avoids body download/parse
    let sentIfNoneMatch = '';
    const res304 = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async (_url, init) => {
        sentIfNoneMatch = /** @type {Record<string, string>} */ (init?.headers || {})['If-None-Match'] || '';
        return new Response(null, { status: 304 });
      },
    });
    assert.equal(sentIfNoneMatch, '"cat-v1"');
    assert.equal(res304.source, 'cache');
    assert.equal(res304.unchanged, true);
    assert.equal(res304.count, 1);

    // 3. Same ETag header returns cache without needing JSON body parse
    const resEtag = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async () =>
        new Response('NOT_EVEN_READ', {
          status: 200,
          headers: { ETag: '"cat-v1"' },
        }),
    });
    assert.equal(resEtag.source, 'cache');
    assert.equal(resEtag.unchanged, true);

    // 4. Different/missing ETag but identical payload content hits catalogHash fast-path
    const resHash = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async () =>
        new Response(jsonBody, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(resHash.source, 'cache');
    assert.equal(resHash.unchanged, true);

    // 5. Changed payload content detects diff, parses, and updates cache
    const updatedJsonBody = JSON.stringify({
      schema_version: 2,
      exported_at: '2026-12-16T10:00:00Z',
      items: [
        {
          book_key: '9780006647553',
          title: 'Mog’s Bad Thing',
          contributors: [{ name: 'Judith Kerr', role: 'author' }],
          identifiers: { isbn13: '9780006647553' },
        },
        {
          book_key: '9780064430173',
          title: 'Goodnight Moon',
          contributors: [{ name: 'Margaret Wise Brown', role: 'author' }],
          identifiers: { isbn13: '9780064430173' },
        },
      ],
    });
    const resUpdated = await loadCanonicalCatalog({
      repositories: repos,
      fetcher: async () =>
        new Response(updatedJsonBody, {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"cat-v2"' },
        }),
    });
    assert.equal(resUpdated.source, 'fetched');
    assert.equal(resUpdated.count, 2);
    const meta2 = await repos.syncMeta.get();
    assert.equal(meta2.catalogEtag, '"cat-v2"');
    assert.notEqual(meta2.catalogHash, meta1.catalogHash);
  });
});

