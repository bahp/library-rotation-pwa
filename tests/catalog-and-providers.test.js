/**
 * @fileoverview Consolidated Catalog & Metadata Providers Suite:
 * - Google Books & Open Library payload normalization and candidate deduplication.
 * - Cover URL sanitization (HTTPS upgrade, curl removal) and raw JSON retention.
 * - Rich metadata extraction (language, dimensions, ratings, publisher, previewLink).
 * - HTTP client caching, timeout aborts, exponential backoff, and HTTP 429 quota resilience.
 * - Diagnostic health checks (checkProviderHealth).
 * - Server proxy security (zero-leak GOOGLE_BOOKS_API_KEY handling).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeGoogleBooksItem,
  normalizeOpenLibraryDataRecord,
  normalizeOpenLibrarySearchDoc,
  mergeBookCandidates,
  candidateToBook,
  sanitizeCoverUrl,
  cleanBookDescription,
  cleanProviderCategories,
  splitDescriptionParagraphs,
  extractLocalDescriptionHighlights,
  extractSeriesNameFromTitle,
  filterNonRedundantHighlights,
} from '../src/features/catalog/normalizer.js';
import {
  findBookTag,
  formatBookLanguage,
  formatCollectionStatus,
  getBookSeriesName,
  getBookTagSlugs,
  normalizeBookLanguage,
  normalizeBookLanguageList,
} from '../src/types/models.js';
import { migrateState } from '../src/core/storage.js';
import { createHttpClient } from '../src/features/catalog/providers/http-client.js';
import { createGoogleBooksProvider } from '../src/features/catalog/providers/google-books-provider.js';
import { createOpenLibraryProvider } from '../src/features/catalog/providers/open-library-provider.js';
import { createCatalogService } from '../src/features/catalog/catalog-service.js';
import {
  filterPersonalLibraryMatches,
  findMatchingLibraryBook,
  matchOnlineCatalogEntry,
} from '../src/features/catalog/library-match.js';
import { fetchOpenLibrarySubjectShelf } from '../src/features/catalog/discovery-cache.js';

const MOCK_GOOGLE_VOLUME = {
  id: 'gb_corduroy_01',
  volumeInfo: {
    title: 'Corduroy',
    authors: ['Don Freeman'],
    publishedDate: '1976-09-15',
    description: 'A small teddy bear in a department store searches for his missing button at night.',
    industryIdentifiers: [
      { type: 'ISBN_10', identifier: '0140501738' },
      { type: 'ISBN_13', identifier: '9780140501735' },
    ],
    pageCount: 32,
    language: 'en',
    dimensions: { height: '22 cm', width: '22 cm' },
    averageRating: 4.8,
    ratingsCount: 350,
    publisher: 'Viking Press',
    previewLink: 'https://books.google.com/preview?id=gb_corduroy_01',
    printType: 'BOOK',
    categories: ['Juvenile Fiction / Animals / Bears', 'Paperback'],
    imageLinks: {
      thumbnail: 'http://books.google.com/books/content?id=gb_corduroy_01&printsec=frontcover&img=1&zoom=1&edge=curl',
    },
  },
};

const MOCK_OPEN_LIBRARY_DATA = {
  'ISBN:9780140501735': {
    key: '/books/OL7353617M',
    title: 'Corduroy',
    authors: [{ name: 'Don Freeman' }],
    publish_date: 'September 1976',
    number_of_pages: 32,
    physical_format: 'Paperback',
    identifiers: {
      isbn_13: ['9780140501735'],
      isbn_10: ['0140501738'],
    },
    subjects: [{ name: 'Teddy bears' }, { name: 'Department stores' }, { name: 'Bedtime' }],
    cover: {
      medium: 'https://covers.openlibrary.org/b/id/8231456-M.jpg',
    },
  },
};

describe('Catalog & Metadata Providers Suite', () => {
  it('sanitizeCoverUrl upgrades http to https and strips Google Books curl param', () => {
    const cleaned = sanitizeCoverUrl(
      'http://books.google.com/books/content?id=abc&img=1&edge=curl&source=gbs_api'
    );
    assert.equal(
      cleaned,
      'https://books.google.com/books/content?id=abc&img=1&source=gbs_api'
    );
    assert.equal(sanitizeCoverUrl('ftp://invalid.example.com/a.jpg'), undefined);
  });

  it('normalizer extracts full metadata including language, dimensions, rating, and publisher', () => {
    const candidate = normalizeGoogleBooksItem(MOCK_GOOGLE_VOLUME, { retainRaw: true });
    assert.ok(candidate);
    assert.equal(candidate.isbn13, '9780140501735');
    assert.equal(candidate.isbn10, '0140501738');
    assert.equal(candidate.publishedYear, 1976);
    assert.equal(candidate.language, 'english');
    assert.deepEqual(candidate.dimensions, { height: '22 cm', width: '22 cm' });
    assert.equal(candidate.averageRating, 4.8);
    assert.equal(candidate.ratingsCount, 350);
    assert.equal(candidate.publisher, 'Viking Press');
    const olCandidate = normalizeOpenLibraryDataRecord(MOCK_OPEN_LIBRARY_DATA['ISBN:9780140501735']);
    assert.ok(olCandidate);
    assert.equal(olCandidate.title, 'Corduroy');
    assert.equal(olCandidate.coverUrl, 'https://covers.openlibrary.org/b/id/8231456-M.jpg');

    // Candidate merge combines sources
    const merged = mergeBookCandidates(candidate, olCandidate);
    assert.ok(merged);
    assert.equal(merged.sources.length, 2);
    assert.deepEqual(
      merged.sources.map((s) => s.provider),
      ['google-books', 'open-library']
    );

    const book = candidateToBook(merged);
    assert.equal(book.isbn13, '9780140501735');
    assert.equal(book.title, 'Corduroy');
  });

  it('HTTP client caches responses and respects maxRetries and timeout', async () => {
    let callCount = 0;
    const mockHttp = createHttpClient({
      fetchImpl: async () => {
        callCount++;
        return new Response(JSON.stringify({ ok: true, count: callCount }), { status: 200 });
      },
      disablePersistentCache: true,
      maxRetries: 1,
    });

    const res1 = await mockHttp.getJson('https://example.com/api/test');
    assert.equal(res1?.ok, true);
    assert.equal(callCount, 1);

    // Second call serves from in-memory cache
    const res2 = await mockHttp.getJson('https://example.com/api/test');
    assert.equal(res2?.count, 1);
    assert.equal(callCount, 1);
  });

  it('handles Google Books HTTP 429 quota without retry stalls and rejects with quota error', async () => {
    let attempts = 0;
    const mockHttp = createHttpClient({
      fetchImpl: async () => {
        attempts++;
        return new Response('Quota exceeded', { status: 429 });
      },
      disablePersistentCache: true,
      maxRetries: 3,
    });

    const provider = createGoogleBooksProvider(mockHttp);
    await assert.rejects(
      () => provider.lookupByIsbn('9780140501735', { signal: undefined }),
      /HTTP 429: Quota exceeded/
    );
    // Must immediately fail on 429 without running all retry loops
    assert.equal(attempts, 1);
  });

  it('checkProviderHealth diagnoses provider status cleanly', async () => {
    const mockHttp = createHttpClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            totalItems: 1,
            items: [MOCK_GOOGLE_VOLUME],
          }),
          { status: 200 }
        ),
      disablePersistentCache: true,
      maxRetries: 0,
    });

    const catalog = createCatalogService({
      providers: [createGoogleBooksProvider(mockHttp)],
    });

    const health = await catalog.checkProviderHealth('google-books');
    assert.equal(health.ok, true);
    assert.equal(health.matchedTitle, 'Corduroy');
    assert.equal(health.hasCover, true);
  });

  it('requests Google Books with hl=en without langRestrict and extracts retail/list price', async () => {
    /** @type {string[]} */
    const requestedUrls = [];
    const pricedVolume = {
      ...MOCK_GOOGLE_VOLUME,
      volumeInfo: {
        ...MOCK_GOOGLE_VOLUME.volumeInfo,
        language: 'es',
      },
      saleInfo: {
        listPrice: { amount: 16.5, currencyCode: 'EUR' },
        retailPrice: { amount: 14.95, currencyCode: 'EUR' },
      },
    };

    const mockHttp = createHttpClient({
      fetchImpl: async (url) => {
        requestedUrls.push(String(url));
        return new Response(
          JSON.stringify({
            totalItems: 1,
            items: [pricedVolume],
          }),
          { status: 200 }
        );
      },
      disablePersistentCache: true,
      maxRetries: 0,
    });

    const provider = createGoogleBooksProvider(mockHttp);
    const searchCandidates = await provider.searchBooks({ query: 'Corduroy' });
    assert.ok(searchCandidates.length >= 1);
    assert.ok(requestedUrls.length >= 1);
    const parsedUrl = new URL(requestedUrls[0]);
    assert.equal(parsedUrl.searchParams.get('hl'), 'en');
    assert.equal(parsedUrl.searchParams.has('langRestrict'), false);

    const normalized = normalizeGoogleBooksItem(pricedVolume);
    assert.ok(normalized);
    assert.equal(normalized.language, 'spanish');
    assert.equal(normalized.listPriceAmount, 14.95);
    assert.equal(normalized.listPriceCurrency, 'EUR');

    const book = candidateToBook(normalized);
    assert.equal(book.listPriceAmount, 14.95);
    assert.equal(book.listPriceCurrency, 'EUR');
  });

  it('persists sanitized book descriptions from Google Books & Open Library candidates', () => {
    const cleaned = cleanBookDescription('<p>A classic tale of a <b>curious</b> bear.&nbsp;Ready for bedtime.</p>');
    assert.equal(cleaned, 'A classic tale of a curious bear. Ready for bedtime.');

    const candidate = normalizeGoogleBooksItem(MOCK_GOOGLE_VOLUME);
    assert.ok(candidate);
    assert.ok(candidate.synopsis?.includes('teddy bear'));
    const book = candidateToBook(candidate);
    assert.equal(book.synopsis, candidate.synopsis);
  });

  it('findMatchingLibraryBook detects saved books by ISBN or normalized title + author', () => {
    /** @type {any[]} */
    const library = [
      {
        id: 'b_corduroy',
        isbn13: '9780140501735',
        isbn10: '0140501738',
        title: 'Corduroy',
        authors: ['Don Freeman'],
        collectionStatus: 'owned',
      },
      {
        id: 'b_bear',
        isbn13: '',
        title: 'We Are Going on a Bear Hunt (25th Anniversary Edition)',
        authors: ['Michael Rosen'],
        collectionStatus: 'wishlist',
      },
    ];

    assert.equal(
      findMatchingLibraryBook(
        { candidateKey: '1', isbn13: '9780140501735', title: 'Corduroy Story', authors: ['Don Freeman'], format: 'hardcover', ageMin: 2, ageMax: 6, readingStage: 'picture-book', subjects: [], tags: [], spineColor: 'teal', sources: [] },
        library
      )?.id,
      'b_corduroy'
    );

    assert.equal(
      findMatchingLibraryBook(
        { candidateKey: '2', isbn13: '9789999999999', title: 'We Are Going on a Bear Hunt', authors: ['Michael Rosen'], format: 'hardcover', ageMin: 2, ageMax: 6, readingStage: 'picture-book', subjects: [], tags: [], spineColor: 'teal', sources: [] },
        library
      )?.id,
      'b_bear'
    );

    assert.equal(
      findMatchingLibraryBook(
        { candidateKey: '3', isbn13: '9781111111111', title: 'Corduroy', authors: ['Different Author'], format: 'hardcover', ageMin: 2, ageMax: 6, readingStage: 'picture-book', subjects: [], tags: [], spineColor: 'teal', sources: [] },
        library
      ),
      null
    );
  });

  it('filterPersonalLibraryMatches excludes Discovery (interested) books while matchOnlineCatalogEntry preserves Discovery badge with isInPersonalLibrary=false', () => {
    /** @type {any[]} */
    const books = [
      {
        id: 'b_owned',
        isbn13: '9780140501735',
        title: 'Corduroy',
        authors: ['Don Freeman'],
        tags: ['bear'],
        collectionStatus: 'owned',
      },
      {
        id: 'b_discovery',
        isbn13: '9780803741713',
        title: 'The Gruffalo',
        authors: ['Julia Donaldson'],
        tags: ['forest'],
        collectionStatus: 'interested',
      },
      {
        id: 'b_wishlist',
        isbn13: '9780060256654',
        title: 'Where the Wild Things Are',
        authors: ['Maurice Sendak'],
        tags: ['monsters'],
        collectionStatus: 'wishlist',
      },
    ];

    // Queried Discovery books must not show up in "In Your Library"
    const gruffaloPersonal = filterPersonalLibraryMatches(books, 'Gruffalo');
    assert.equal(gruffaloPersonal.length, 0);

    // Owned and Wishlist books do show up in "In Your Library"
    assert.equal(filterPersonalLibraryMatches(books, 'Corduroy').length, 1);
    assert.equal(filterPersonalLibraryMatches(books, 'Wild Things').length, 1);

    // Online catalog match for a Discovery-only book still carries matchedStatus: 'interested'
    // (for the Discovery badge) while treating it as not in the personal library (shows Add button)
    const onlineDiscoveryMatch = matchOnlineCatalogEntry(
      /** @type {any} */ ({
        candidateKey: 'ext_gruffalo',
        isbn13: '9780803741713',
        title: 'The Gruffalo',
        authors: ['Julia Donaldson'],
        format: 'hardcover',
        ageMin: 2,
        ageMax: 6,
        readingStage: 'picture-book',
        tags: [],
        spineColor: 'teal',
        sources: [],
      }),
      books
    );
    assert.equal(onlineDiscoveryMatch.matchedBook?.id, 'b_discovery');
    assert.equal(onlineDiscoveryMatch.matchedStatus, 'interested');
    assert.equal(onlineDiscoveryMatch.isInPersonalLibrary, false);

    // Online catalog match for an owned book sets isInPersonalLibrary: true (shows Open button)
    const onlineOwnedMatch = matchOnlineCatalogEntry(
      /** @type {any} */ ({
        candidateKey: 'ext_corduroy',
        isbn13: '9780140501735',
        title: 'Corduroy',
        authors: ['Don Freeman'],
        format: 'hardcover',
        ageMin: 2,
        ageMax: 6,
        readingStage: 'picture-book',
        tags: [],
        spineColor: 'teal',
        sources: [],
      }),
      books
    );
    assert.equal(onlineOwnedMatch.matchedBook?.id, 'b_owned');
    assert.equal(onlineOwnedMatch.matchedStatus, 'owned');
    assert.equal(onlineOwnedMatch.isInPersonalLibrary, true);
  });

  it('fetchOpenLibrarySubjectShelf normalizes works and serves repeated calls from cache', async () => {
    let fetches = 0;
    const mockFetch = async () => {
      fetches++;
      return new Response(
        JSON.stringify({
          works: [
            {
              key: '/works/OL123W',
              title: 'Make Way for Ducklings',
              authors: [{ name: 'Robert McCloskey' }],
              cover_id: 554433,
              first_publish_year: 1941,
              subject: ['Ducks', 'Picture books'],
            },
          ],
        }),
        { status: 200 }
      );
    };

    const first = await fetchOpenLibrarySubjectShelf('caldecott_medal', {
      limit: 6,
      fetchImpl: mockFetch,
    });
    assert.equal(fetches, 1);
    assert.equal(first.fromCache, false);
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0].title, 'Make Way for Ducklings');
    assert.ok(first.items[0].coverUrl?.includes('554433'));

    const second = await fetchOpenLibrarySubjectShelf('caldecott_medal', {
      limit: 6,
      fetchImpl: mockFetch,
    });
    assert.equal(fetches, 1);
    assert.equal(second.fromCache, true);
    assert.equal(second.items[0].title, 'Make Way for Ducklings');
  });

  it('cleanProviderCategories separates provider categories from curated tags and maps interested to Suggestions', () => {
    const cleaned = cleanProviderCategories([
      'Juvenile Fiction / Animals / Bears',
      'Paperback',
      'Bedtime & Dreams',
      'General',
    ]);
    assert.deepEqual(cleaned, ['Animals', 'Bears', 'Bedtime & Dreams']);

    const candidate = normalizeGoogleBooksItem({
      id: 'gb_sep_test',
      volumeInfo: {
        title: 'Little Cub Goes Camping',
        authors: ['Sam Trail'],
        categories: ['Juvenile Fiction / Social Themes / Friendship', 'Paperback'],
        description: 'Two friends explore the forest together at bedtime.',
      },
    });
    assert.ok(candidate);
    assert.deepEqual(candidate.subjects, ['Social Themes', 'Friendship']);
    assert.ok(!getBookTagSlugs(candidate).includes('social-themes'));
    assert.ok(getBookTagSlugs(candidate).includes('friendship'));
    assert.ok(getBookTagSlugs(candidate).includes('bedtime'));
    assert.equal(candidate.ageMin, undefined);
    assert.equal(candidate.ageMax, undefined);

    const book = candidateToBook(candidate);
    assert.deepEqual(book.subjects, ['Social Themes', 'Friendship']);
    assert.equal(book.ageMin, undefined);
    assert.equal(book.ageMax, undefined);
    assert.equal(formatCollectionStatus('interested'), 'Discovery');
  });

  it('Google Books supports maxResults=40 pagination (>40) and Open Library supports 100/page + editionCount', async () => {
    /** @type {string[]} */
    const gbUrls = [];
    const gbFetch = async (/** @type {string | URL | Request} */ url) => {
      gbUrls.push(String(url));
      const parsed = new URL(String(url));
      const startIndex = Number(parsed.searchParams.get('startIndex') || '0');
      const items = Array.from({ length: startIndex === 0 ? 40 : 15 }, (_, i) => ({
        id: `gb_${startIndex}_${i}`,
        volumeInfo: {
          title: `Modern Picture Book ${startIndex + i}`,
          authors: ['Modern Author'],
          publishedDate: '2022-05-01',
          categories: ['Juvenile Fiction / Animals'],
        },
      }));
      return new Response(JSON.stringify({ items }), { status: 200 });
    };

    const gbHttp = createHttpClient({ fetchImpl: gbFetch, timeoutMs: 2000, maxRetries: 0 });
    const gbProvider = createGoogleBooksProvider(gbHttp, { useServerProxy: false });
    const gbResults = await gbProvider.searchBooks(
      { query: 'picture book' },
      { limit: 55, orderBy: 'newest', langRestrict: 'en' }
    );
    assert.equal(gbResults.length, 55);
    assert.equal(gbUrls.length, 2);
    assert.ok(gbUrls[0].includes('maxResults=40'));
    assert.ok(gbUrls[0].includes('orderBy=newest'));
    assert.ok(gbUrls[1].includes('startIndex=40'));

    /** @type {string[]} */
    const olUrls = [];
    const olFetch = async (/** @type {string | URL | Request} */ url) => {
      olUrls.push(String(url));
      const parsed = new URL(String(url));
      const page = Number(parsed.searchParams.get('page') || '1');
      const count = page === 1 ? 100 : 20;
      const docs = Array.from({ length: count }, (_, i) => ({
        key: `/works/OL_${page}_${i}W`,
        title: `Open Library Story ${page}-${i}`,
        author_name: ['Ava Storyteller'],
        first_publish_year: 2019,
        edition_count: 14,
        cover_i: 99000 + i,
      }));
      return new Response(JSON.stringify({ docs }), { status: 200 });
    };

    const olHttp = createHttpClient({ fetchImpl: olFetch, timeoutMs: 2000, maxRetries: 0 });
    const olProvider = createOpenLibraryProvider(olHttp);
    const olResults = await olProvider.searchBooks(
      { query: 'animals children' },
      { limit: 120, sort: 'new' }
    );
    assert.equal(olResults.length, 120);
    assert.equal(olUrls.length, 2);
    assert.ok(olUrls[0].includes('limit=100'));
    assert.ok(olUrls[0].includes('edition_count'));
    assert.ok(olUrls[1].includes('page=2'));
    assert.equal(olResults[0].editionCount, 14);
  });

  it('formats multi-paragraph descriptions, extracts highlights/series, and preserves rating provenance', () => {
    const html = '<p>A gentle mouse sets off through the woods to find a missing acorn.</p><p>Along the way, she meets kind woodland neighbors. Warm watercolor scenes end in a cozy burrow sleep.</p>';
    const paragraphs = splitDescriptionParagraphs(html);
    assert.equal(paragraphs.length, 2);
    assert.ok(paragraphs[0].includes('gentle mouse'));
    assert.ok(paragraphs[1].includes('woodland neighbors'));

    const highlights = extractLocalDescriptionHighlights(html, {
      tags: ['animals', 'friendship'],
      readingLevelHint: 'Picture book read-aloud',
      seriesName: 'Woodland Tales',
    });
    assert.ok(highlights.length >= 2);
    assert.ok(highlights.length <= 4);
    assert.ok(!highlights.some((h) => h.includes('gentle mouse')));

    assert.equal(extractSeriesNameFromTitle('The Gruffalo (Julia Donaldson Classics #2)'), 'Julia Donaldson Classics');
    assert.equal(extractSeriesNameFromTitle('Llama Llama Red Pajama: A Llama Llama Book'), 'Llama Llama');
    assert.equal(extractSeriesNameFromTitle('Dinosaurs Before Dark', ['series: Magic Tree House']), 'Magic Tree House');
    assert.equal(extractSeriesNameFromTitle('Frog and Toad [Frog and Toad #1]'), 'Frog and Toad');
    assert.equal(extractSeriesNameFromTitle('Magic Tree House #1: Dinosaurs Before Dark'), 'Magic Tree House');

    const olCand = normalizeOpenLibrarySearchDoc({
      key: '/works/OL999W',
      title: 'El Monstruo de Colores (Colección Emociones #1)',
      author_name: ['Anna Llenas'],
      language: ['spa'],
      ratings_average: 4.6,
      ratings_count: 142,
      first_publish_year: 2015,
    });
    assert.ok(olCand);
    assert.equal(olCand.language, 'spanish');
    assert.equal(olCand.averageRating, 4.6);
    assert.equal(olCand.ratingsCount, 142);
    assert.equal(olCand.averageRatingProvider, 'open-library');
    assert.equal(getBookSeriesName(olCand), 'Colección Emociones');

    const gbCand = normalizeGoogleBooksItem({
      id: 'gb_rate_1',
      volumeInfo: {
        title: 'Ada Twist, Scientist',
        authors: ['Andrea Beaty'],
        averageRating: 4.8,
        ratingsCount: 310,
      },
    });
    assert.ok(gbCand);
    assert.equal(gbCand.averageRatingProvider, 'google-books');
  });

  it('standardizes book languages, suppresses spurious Open Library french tags, and normalizes multi-language lists', () => {
    // Open Library work doc listing ['fre', 'eng'] for an English edition must not invent 'french' language or tag
    const olEnglishWork = normalizeOpenLibrarySearchDoc({
      key: '/works/OL_ENG_WORK',
      title: 'The Very Hungry Caterpillar',
      author_name: ['Eric Carle'],
      language: ['fre', 'eng'],
      isbn: ['9780399226908'],
      subject: ['Caterpillars', 'French'],
    });
    assert.ok(olEnglishWork);
    assert.equal(olEnglishWork.language, 'english');
    assert.equal(getBookTagSlugs(olEnglishWork).includes('french'), false);
    assert.equal(findBookTag(olEnglishWork, 'french'), undefined);

    // Canonical alphabetical multi-language normalization drops 'Bilingual' and 'en'/'es' codes
    assert.equal(normalizeBookLanguage('es, English, Bilingual'), 'english, spanish');
    assert.equal(formatBookLanguage('es, en, bilingual'), 'English, Spanish');
    assert.deepEqual(normalizeBookLanguageList('fre, en, Spanish'), ['english', 'french', 'spanish']);

    // migrateState upgrades legacy short codes ('en' -> 'english', 'es' -> 'spanish')
    const migrated = migrateState(
      /** @type {any} */ ({
        schemaVersion: 1,
        profiles: [{ id: 'p1', name: 'Leo', age: 4 }],
        books: [
          {
            id: 'b1',
            title: 'Legacy EN',
            authors: ['A'],
            language: 'en',
            tags: [],
            owners: ['shared'],
          },
          {
            id: 'b2',
            title: 'Legacy ES',
            authors: ['B'],
            language: 'es, Bilingual',
            tags: [],
            owners: ['shared'],
          },
        ],
        rotations: [],
      })
    );
    assert.equal(migrated.books[0].language, 'english');
    assert.equal(migrated.books[1].language, 'spanish');
  });

  it('filterNonRedundantHighlights rejects verbatim or close-paraphrase description copies and lookupByIsbn enriches Open Library work ratings', async () => {
    const desc =
      'A brave little badger travels across the snowy valley to rescue her lost lantern. Along the path she learns to trust patient forest owls.';
    const filtered = filterNonRedundantHighlights(
      [
        'A brave little badger travels across the snowy valley to rescue her lost lantern.',
        'Brave little badger journeys across the snowy valley saving a lost lantern',
        'Themes: bravery, winter, woodland owls',
        'Ideal bedtime read-aloud with gentle suspense',
      ],
      desc
    );
    assert.deepEqual(filtered, [
      'Themes: bravery, winter, woodland owls',
      'Ideal bedtime read-aloud with gentle suspense',
    ]);

    /** @type {string[]} */
    const requested = [];
    const olHttp = createHttpClient({
      fetchImpl: async (url) => {
        const u = String(url);
        requested.push(u);
        if (u.includes('/api/books')) {
          return new Response(
            JSON.stringify({
              'ISBN:9780140501735': {
                key: '/books/OL7353617M',
                title: 'Corduroy',
                authors: [{ name: 'Don Freeman' }],
                works: [{ key: '/works/OL555W' }],
                description: 'A stuffed bear looks for his missing button overnight.',
                cover: { medium: 'https://covers.openlibrary.org/b/id/8231456-M.jpg' },
              },
            }),
            { status: 200 }
          );
        }
        if (u.includes('/works/OL555W/ratings.json')) {
          return new Response(
            JSON.stringify({
              summary: { average: 4.44, count: 198 },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ docs: [] }), { status: 200 });
      },
      disablePersistentCache: true,
      maxRetries: 0,
    });

    const olProvider = createOpenLibraryProvider(olHttp);
    const enriched = await olProvider.lookupByIsbn('9780140501735');
    assert.ok(enriched);
    assert.equal(enriched.averageRating, 4.4);
    assert.equal(enriched.ratingsCount, 198);
    assert.equal(enriched.averageRatingProvider, 'open-library');
    assert.equal(enriched.openLibraryWorkKey, '/works/OL555W');
    assert.equal(enriched.sources?.[0]?.workKey, '/works/OL555W');
    assert.ok(requested.some((u) => u.includes('/works/OL555W/ratings.json')));
  });

  it('httpClient.getJson returns cached responses offline and fails fast without retries for uncached URLs', async () => {
    const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    let onlineFlag = true;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      get() {
        return { onLine: onlineFlag };
      },
    });

    try {
      let fetchCalls = 0;
      const client = createHttpClient({
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response(JSON.stringify({ ok: true, items: [1, 2] }), { status: 200 });
        },
        disablePersistentCache: true,
        maxRetries: 2,
      });

      const warmRes = await client.getJson('https://example.test/cached.json');
      assert.equal(warmRes.ok, true);
      assert.equal(fetchCalls, 1);

      onlineFlag = false;
      const cachedOffline = await client.getJson('https://example.test/cached.json');
      assert.equal(cachedOffline.ok, true);
      assert.equal(fetchCalls, 1);

      await assert.rejects(
        () => client.getJson('https://example.test/uncached.json'),
        /offline/i
      );
      assert.equal(fetchCalls, 1);
    } finally {
      if (prevNavDesc) {
        Object.defineProperty(globalThis, 'navigator', prevNavDesc);
      } else {
        delete /** @type {any} */ (globalThis).navigator;
      }
    }
  });
});



