/**
 * @fileoverview Unit & integration tests for client editorial config loading (`public/data/client_config.json`),
 * dynamic catalog+library entity hubs (`> 1` book rule, author/illustrator role separation, whole-word
 * character matching, target-age filtering), declarative config shelves, and Settings integration.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseClientConfigPayload,
  sanitizeClientConfigImageUrl,
  loadClientConfig,
} from '../src/features/catalog/client-config-loader.js';
import {
  bookMatchesEntityHub,
  buildCatalogEntityHubs,
  evaluateClientConfigShelves,
  filterBooksByEntityHub,
  getConfigurableHomeShelves,
  isWithinShelfScheduleWindow,
} from '../src/features/catalog/book-entity-index.js';
import { parseCatalogJsonPayload } from '../src/features/catalog/catalog-loader.js';
import { normalizeDiscoverySettings } from '../src/config/defaults.js';
import { planHomeDiscoveryShelves } from '../src/features/tagging/recommendations.js';
import { createStorageAdapter } from '../src/core/storage.js';
import { createAppStore } from '../src/core/store.js';

/**
 * @param {string} id
 * @param {Partial<import('../src/types/models.js').Book>} [overrides]
 * @returns {import('../src/types/models.js').Book}
 */
function makeBook(id, overrides = {}) {
  return {
    id,
    isbn13: `9780000000${id.replace(/\D/g, '').padStart(3, '0').slice(-3)}`,
    title: `Book ${id}`,
    authors: ['Unknown Author'],
    contributors: [],
    tags: [],
    subjects: [],
    collectionStatus: 'owned',
    condition: 'good',
    loved: false,
    owners: ['shared'],
    spineColor: '#5b7065',
    addedAt: '2026-01-01T00:00:00.000Z',
    sources: [{ provider: 'manual', fetchedAt: '2026-01-01T00:00:00.000Z' }],
    ...overrides,
  };
}

/**
 * @param {string} key
 * @param {Partial<import('../src/types/models.js').CatalogBookRecord>} [overrides]
 * @returns {import('../src/types/models.js').CatalogBookRecord}
 */
function makeCatalogRec(key, overrides = {}) {
  return {
    id: `cat_${key}`,
    book_key: key,
    canonical_id: key,
    title: `Catalog ${key}`,
    authors: ['Catalog Author'],
    contributors: [],
    tags: [],
    subjects: [],
    language: 'english',
    source: 'canonical_catalog',
    ...overrides,
  };
}

/**
 * @param {Partial<import('../src/types/models.js').ChildProfile>} [overrides]
 * @returns {import('../src/types/models.js').ChildProfile}
 */
function makeProfile(overrides = {}) {
  return {
    id: 'p1',
    name: 'Leo',
    age: 4,
    readingStage: 'picture-book',
    favoriteTopics: ['nature'],
    defaultRotationSize: 8,
    cooldownDays: 14,
    avatarTone: 'teal',
    readHistoryBookIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Client Config Loader & URL Sanitization', () => {
  it('sanitizes Wikimedia /wiki/File: HTML pages while preserving valid direct URLs and relative assets', () => {
    assert.equal(
      sanitizeClientConfigImageUrl('https://commons.wikimedia.org/wiki/File:Axel_Scheffler.jpg'),
      null
    );
    assert.equal(
      sanitizeClientConfigImageUrl('https://en.wikipedia.org/wiki/File:Example.png'),
      null
    );
    assert.equal(
      sanitizeClientConfigImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/a1/Example.jpg'),
      'https://upload.wikimedia.org/wikipedia/commons/a/a1/Example.jpg'
    );
    assert.equal(
      sanitizeClientConfigImageUrl('images/creators/julia.jpeg'),
      './images/creators/julia.jpeg'
    );
    assert.equal(sanitizeClientConfigImageUrl(null), null);
  });

  it('parses the bundled public/data/client_config.json without breaking on wiki HTML URLs', () => {
    const cfgPath = path.resolve(process.cwd(), 'public/data/client_config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = parseClientConfigPayload(raw);

    assert.equal(parsed.schema_version, 1);
    assert.ok(parsed.featured_characters.length >= 20);
    assert.ok(parsed.featured_creators.length >= 20);
    assert.ok(parsed.series.length >= 15);
    assert.ok(parsed.shelves.length >= 8);

    // Ensure no HTML wiki file links slip through
    for (const creator of parsed.featured_creators) {
      if (creator.image_url) {
        assert.equal(/\/wiki\/File:/i.test(creator.image_url), false);
      }
    }
  });

  it('caches and warms clientConfig inside createAppStore', async () => {
    const storage = createStorageAdapter({ forceMemory: true });
    const store = createAppStore(storage);
    await store.init();
    const res = await store.warmClientConfig({
      configData: {
        schema_version: 1,
        featured_characters: [{ id: 'gruffalo', name: 'The Gruffalo', aliases: ['Gruffalo'] }],
      },
    });
    assert.equal(res.source, 'fetched');
    assert.equal(store.getClientConfig().featured_characters[0].name, 'The Gruffalo');
  });
});

describe('Generic Book Entity Index & Hub Engine (> 1 book, roles, age filter)', () => {
  it('discovers ALL authors & illustrators from catalog + user books and strictly enforces > 1 book', () => {
    const clientConfig = parseClientConfigPayload({
      featured_characters: [
        { id: 'spot', name: 'Spot', aliases: ['Spot the Dog'], match_terms: ['Spot'] },
        { id: 'rare-char', name: 'Unique Gnome', match_terms: ['Unique Gnome'] },
      ],
      featured_creators: [
        {
          id: 'julia-donaldson',
          name: 'Julia Donaldson',
          roles: ['author'],
          note: 'Rhyming classics',
        },
        {
          id: 'axel-scheffler',
          name: 'Axel Scheffler',
          roles: ['illustrator'],
          note: 'Expressive woodland illustrations',
        },
        {
          id: 'missing-creator',
          name: 'Creator With Zero Books',
          roles: ['author'],
        },
      ],
      series: [
        { id: 'gruffalo-world', name: 'Gruffalo', match_terms: ['Gruffalo'] },
      ],
    });

    const userBooks = [
      makeBook('u1', {
        isbn13: '9780000000001',
        title: 'The Gruffalo',
        authors: ['Julia Donaldson'],
        contributors: [
          { name: 'Julia Donaldson', role: 'author' },
          { name: 'Axel Scheffler', role: 'illustrator' },
        ],
        ageMin: 3,
        ageMax: 6,
      }),
    ];

    const catalogBooks = [
      // Duplicate ISBN of u1 should not double-count
      makeCatalogRec('k1', {
        isbn_13: '9780000000001',
        title: 'The Gruffalo',
        authors: ['Julia Donaldson'],
        contributors: [
          { name: 'Julia Donaldson', role: 'author' },
          { name: 'Axel Scheffler', role: 'illustrator' },
        ],
        age_min: 3,
        age_max: 6,
      }),
      makeCatalogRec('k2', {
        isbn_13: '9780000000002',
        title: 'The Gruffalo’s Child',
        authors: ['Julia Donaldson'],
        contributors: [
          { name: 'Julia Donaldson', role: 'author' },
          { name: 'Axel Scheffler', role: 'illustrator' },
        ],
        age_min: 3,
        age_max: 7,
      }),
      // Non-curated author & illustrator appearing on 2 books -> must be included dynamically!
      makeCatalogRec('k3', {
        isbn_13: '9780000000003',
        title: 'Where’s Spot?',
        authors: ['Eric Hill'],
        contributors: [
          { name: 'Eric Hill', role: 'author' },
          { name: 'Eric Hill', role: 'illustrator' },
        ],
        age_min: 1,
        age_max: 3,
      }),
      makeCatalogRec('k4', {
        isbn_13: '9780000000004',
        title: 'Spot Goes to the Farm',
        authors: ['Eric Hill'],
        contributors: [
          { name: 'Eric Hill', role: 'author' },
          { name: 'Eric Hill', role: 'illustrator' },
        ],
        age_min: 1,
        age_max: 3,
      }),
      // Single-book author & false-positive "Spotlight" synopsis test for "Spot"
      makeCatalogRec('k5', {
        isbn_13: '9780000000005',
        title: 'Night Sky Wonders',
        description: 'A spotlight on astronomy for older kids.',
        authors: ['One-Book Writer'],
        contributors: [{ name: 'One-Book Writer', role: 'author' }],
        age_min: 8,
        age_max: 11,
      }),
    ];

    const allHubs = buildCatalogEntityHubs({
      userBooks,
      catalogBooks,
      clientConfig,
      profile: makeProfile({ id: 'p1', name: 'Leo', age: 4 }),
      filterByAge: false,
      minBooks: 2,
    });

    // Authors: Julia Donaldson (2), Eric Hill (2). Missing Creator (0) & One-Book Writer (1) excluded.
    assert.deepEqual(
      allHubs.authors.map((a) => `${a.name}:${a.totalCount}`).sort(),
      ['Eric Hill:2', 'Julia Donaldson:2']
    );
    // Illustrators: Axel Scheffler (2), Eric Hill (2)
    assert.deepEqual(
      allHubs.illustrators.map((i) => `${i.name}:${i.totalCount}`).sort(),
      ['Axel Scheffler:2', 'Eric Hill:2']
    );
    // Characters: Spot matched ONLY Where's Spot & Spot Goes to the Farm (count 2, NOT "spotlight")
    assert.equal(allHubs.characters.length, 1);
    assert.equal(allHubs.characters[0].name, 'Spot');
    assert.equal(allHubs.characters[0].totalCount, 2);
    // Series: Gruffalo (2)
    assert.equal(allHubs.series.length, 1);
    assert.equal(allHubs.series[0].name, 'Gruffalo');

    // Now test age gating for age=4: Spot books are 1-3 -> filtered out; Julia/Axel/Gruffalo (3-6) kept!
    const age4Hubs = buildCatalogEntityHubs({
      userBooks,
      catalogBooks,
      clientConfig,
      profile: makeProfile({ id: 'p1', name: 'Leo', age: 4 }),
      filterByAge: true,
      minBooks: 2,
    });

    assert.deepEqual(
      age4Hubs.authors.map((a) => a.name),
      ['Julia Donaldson']
    );
    assert.deepEqual(
      age4Hubs.illustrators.map((i) => i.name),
      ['Axel Scheffler']
    );
    assert.equal(age4Hubs.characters.length, 0);
  });

  it('keeps author and illustrator role filtering isolated when clicking an Author vs Illustrator hub', () => {
    const books = [
      makeBook('b1', {
        title: 'Illustrated Work',
        authors: ['Writer Person'],
        contributors: [
          { name: 'Writer Person', role: 'author' },
          { name: 'Dual Artist', role: 'illustrator' },
        ],
        ageMin: 4,
        ageMax: 7,
      }),
      makeBook('b2', {
        title: 'Written Work',
        authors: ['Dual Artist'],
        contributors: [{ name: 'Dual Artist', role: 'author' }],
        ageMin: 8,
        ageMax: 11,
      }),
    ];

    const asAuthor = filterBooksByEntityHub(books, { kind: 'author', name: 'Dual Artist' });
    const asIllustrator = filterBooksByEntityHub(books, { kind: 'illustrator', name: 'Dual Artist' });

    assert.deepEqual(
      asAuthor.map((b) => b.id),
      ['b2']
    );
    assert.deepEqual(
      asIllustrator.map((b) => b.id),
      ['b1']
    );

    // Optional target-age filter on Library side
    const asIllustratorAge4 = filterBooksByEntityHub(
      books,
      { kind: 'illustrator', name: 'Dual Artist' },
      { ageOnly: true, profile: makeProfile({ id: 'p1', name: 'Leo', age: 5 }) }
    );
    assert.deepEqual(
      asIllustratorAge4.map((b) => b.id),
      ['b1']
    );
  });

  it('validates real bundled catalog.json + client_config.json integration produces rich valid hubs', () => {
    const catalogJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/data/catalog.json'), 'utf8')
    );
    const configJson = fs.readFileSync(
      path.resolve(process.cwd(), 'public/data/client_config.json'),
      'utf8'
    );
    const catalogParsed = parseCatalogJsonPayload(catalogJson);
    const clientConfig = parseClientConfigPayload(configJson);

    const res = buildCatalogEntityHubs({
      userBooks: [],
      catalogBooks: catalogParsed.records,
      clientConfig,
      profile: makeProfile({ id: 'p1', name: 'Reader', age: 4 }),
      filterByAge: false,
      minBooks: 2,
    });

    assert.ok(res.characters.length >= 15);
    assert.ok(res.authors.length >= 100);
    assert.ok(res.illustrators.length >= 50);
    assert.ok(res.characters.every((c) => c.totalCount >= 2));
    assert.ok(res.authors.every((a) => a.totalCount >= 2));
    assert.ok(res.illustrators.every((i) => i.totalCount >= 2));
    assert.ok(res.series.every((s) => s.totalCount >= 2));
  });
});

describe('Client Config Shelves, Schedules & Settings Normalization', () => {
  it('evaluates overnight time-window schedules accurately (18:30 to 07:00)', () => {
    const schedule = {
      active_window: { start: '18:30', end: '07:00' },
      priority_boost: 35,
      hide_outside_window: true,
    };
    assert.equal(isWithinShelfScheduleWindow(schedule, new Date(2026, 0, 1, 20, 0)), true);
    assert.equal(isWithinShelfScheduleWindow(schedule, new Date(2026, 0, 1, 2, 15)), true);
    assert.equal(isWithinShelfScheduleWindow(schedule, new Date(2026, 0, 1, 14, 0)), false);
  });

  it('evaluates spotlight shelves and deduplicates Home shelves cleanly in planHomeDiscoveryShelves', () => {
    const config = parseClientConfigPayload({
      featured_creators: [{ id: 'julia', name: 'Julia Donaldson', roles: ['author'] }],
      shelves: [
        {
          id: 'wind-down-bedtime-owned',
          kind: 'filter',
          title: 'Wind-Down & Bedtime Duplicate',
          include_tags_any: ['bedtime'],
          default_priority: 80,
        },
        {
          id: 'spotlight-author',
          kind: 'creator_spotlight',
          role: 'author',
          title_template: 'Spotlight: {creator_name}',
          rotate_weekly: true,
          default_priority: 65,
        },
      ],
    });

    const userBooks = [
      makeBook('1', {
        title: 'Room on the Broom',
        authors: ['Julia Donaldson'],
        contributors: [{ name: 'Julia Donaldson', role: 'author' }],
        tags: [{ slug: 'bedtime', label: 'Bedtime', source: 'manual' }],
      }),
      makeBook('2', {
        title: 'Stick Man',
        authors: ['Julia Donaldson'],
        contributors: [{ name: 'Julia Donaldson', role: 'author' }],
        tags: [{ slug: 'adventure', label: 'Adventure', source: 'manual' }],
      }),
    ];

    const profile = makeProfile({ id: 'p1', name: 'Leo', age: 4, favoriteTopics: ['nature'] });
    const { poolEntries, hubs } = buildCatalogEntityHubs({
      userBooks,
      catalogBooks: [],
      clientConfig: config,
    });
    const configShelves = evaluateClientConfigShelves({
      poolEntries,
      hubs,
      clientConfig: config,
      profile,
    });

    const planned = planHomeDiscoveryShelves({
      books: userBooks,
      profile,
      rotations: [],
      presets: [],
      hubs,
      configShelves,
      discoverySettings: {
        pinnedShelfKeys: ['hub-authors'],
        disabledShelfKeys: [],
      },
    });

    // Pinning hub-authors puts it first
    assert.equal(planned[0].key, 'hub-authors');
    // Spotlight author included
    assert.ok(planned.some((s) => s.key === 'spotlight-author' && s.title === 'Spotlight: Julia Donaldson'));
    // Built-in overlap wind-down-bedtime-owned filtered out cleanly
    assert.equal(planned.some((s) => s.key === 'wind-down-bedtime-owned'), false);

    // Configurable shelf list includes hub rows + non-overlapping custom shelves
    const configurable = getConfigurableHomeShelves(config);
    assert.ok(configurable.some((s) => s.key === 'hub-characters'));
    assert.ok(configurable.some((s) => s.key === 'hub-illustrators'));
    assert.ok(configurable.some((s) => s.key === 'spotlight-author'));
  });

  it('normalizes new filterHomeHubsByAge and homeHubClickScope discovery settings', () => {
    const normalized = normalizeDiscoverySettings({
      filterHomeHubsByAge: true,
      homeHubClickScope: 'target-age-only',
    });
    assert.equal(normalized.filterHomeHubsByAge, true);
    assert.equal(normalized.homeHubClickScope, 'target-age-only');

    const fallback = normalizeDiscoverySettings({
      filterHomeHubsByAge: 'invalid',
      homeHubClickScope: 'unexpected',
    });
    assert.equal(fallback.filterHomeHubsByAge, false);
    assert.equal(fallback.homeHubClickScope, 'all-books');
  });
});
