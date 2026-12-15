/**
 * @fileoverview Test-only deterministic fixture helpers (profiles, sample books, rotations)
 * used exclusively by the Node test suite after removing production seed/sample data.
 */

import { createDefaultAppSettings } from '../../src/config/defaults.js';
import { createStorageAdapter, migrateState } from '../../src/core/storage.js';
import { createAppStore } from '../../src/core/store.js';
import { CURRENT_SCHEMA_VERSION, normalizeBookTags } from '../../src/types/models.js';

/**
 * Builds a deterministic in-memory AppState fixture with two reader profiles,
 * ten children's books, and one active rotation shelf for tests.
 * @returns {import('../../src/types/models.js').AppState}
 */
export function createTestState() {
  /** @type {import('../../src/types/models.js').AppSettings} */
  const settings = {
    ...createDefaultAppSettings(),
    householdName: 'Test Family',
    onboarding: {
      status: /** @type {import('../../src/types/models.js').OnboardingStatus} */ ('completed'),
      currentStep: 6,
      completedSteps: [0, 1, 2, 3, 4, 5, 6],
      skippedSteps: [],
      completedAt: '2026-10-01T00:00:00.000Z',
    },
  };

  /** @type {import('../../src/types/models.js').ChildProfile[]} */
  const profiles = [
    {
      id: 'profile_maya',
      name: 'Maya',
      birthDate: '2022-04-10',
      age: 4,
      readingStage: 'picture-book',
      favoriteTopics: ['animals', 'nature', 'bedtime'],
      defaultRotationSize: 4,
      cooldownDays: 14,
      avatarTone: 'teal',
      readHistoryBookIds: ['book_snowy_day'],
      currentlyReadingBookIds: [],
      createdAt: '2026-10-01T00:00:00.000Z',
    },
    {
      id: 'profile_leo',
      name: 'Leo',
      birthDate: '2019-06-18',
      age: 7,
      readingStage: 'early-reader',
      favoriteTopics: ['dinosaurs', 'space', 'stem'],
      defaultRotationSize: 5,
      cooldownDays: 14,
      avatarTone: 'amber',
      readHistoryBookIds: [],
      currentlyReadingBookIds: [],
      createdAt: '2026-10-01T00:00:00.000Z',
    },
  ];

  const fetchedAt = '2026-10-01T00:00:00.000Z';

  /** @type {import('../../src/types/models.js').Book[]} */
  const books = [
    {
      id: 'book_owl_moon',
      isbn13: '9780399214578',
      title: 'Owl Moon',
      authors: ['Jane Yolen'],
      publishedYear: 1987,
      pageCount: 32,
      format: 'hardcover',
      ageMin: 3,
      ageMax: 7,
      readingStage: 'picture-book',
      subjects: ['Owls', 'Winter', 'Bedtime'],
      tags: normalizeBookTags(['nature', 'winter', 'bedtime']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'indigo',
      addedAt: '2026-10-01T00:00:00.000Z',
      lastRotatedAt: '2026-10-30T12:00:00.000Z',
      rotationCount: 1,
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_snowy_day',
      isbn13: '9780670867332',
      title: 'The Snowy Day',
      authors: ['Ezra Jack Keats'],
      publishedYear: 1962,
      pageCount: 40,
      format: 'hardcover',
      ageMin: 2,
      ageMax: 6,
      readingStage: 'picture-book',
      subjects: ['Snow', 'Winter'],
      tags: normalizeBookTags(['winter', 'nature', 'animals']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: true,
      owners: ['shared'],
      spineColor: 'teal',
      addedAt: '2026-10-02T00:00:00.000Z',
      lastRotatedAt: '2026-10-28T12:00:00.000Z',
      lastReadAt: '2026-10-29T12:00:00.000Z',
      rotationCount: 1,
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_mitten',
      isbn13: '9780399219207',
      title: 'The Mitten',
      authors: ['Jan Brett'],
      publishedYear: 1989,
      pageCount: 32,
      format: 'hardcover',
      ageMin: 3,
      ageMax: 7,
      readingStage: 'picture-book',
      subjects: ['Animals', 'Winter'],
      tags: normalizeBookTags(['animals', 'winter', 'nature']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'amber',
      addedAt: '2026-10-03T00:00:00.000Z',
      lastRotatedAt: '2026-10-28T12:00:00.000Z',
      rotationCount: 1,
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_goodnight_moon',
      isbn13: '9780064430173',
      title: 'Goodnight Moon',
      authors: ['Margaret Wise Brown'],
      publishedYear: 1947,
      pageCount: 32,
      format: 'board-book',
      ageMin: 0,
      ageMax: 4,
      readingStage: 'board-toddler',
      subjects: ['Bedtime', 'Rabbits'],
      tags: normalizeBookTags(['bedtime', 'animals', 'nature']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: true,
      owners: ['profile_maya'],
      spineColor: 'emerald',
      addedAt: '2026-10-04T00:00:00.000Z',
      lastRotatedAt: '2026-10-29T12:00:00.000Z',
      lastReadAt: '2026-10-30T12:00:00.000Z',
      rotationCount: 1,
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_very_hungry',
      isbn13: '9780399226908',
      title: 'The Very Hungry Caterpillar',
      authors: ['Eric Carle'],
      publishedYear: 1969,
      pageCount: 26,
      format: 'board-book',
      ageMin: 1,
      ageMax: 5,
      readingStage: 'board-toddler',
      subjects: ['Caterpillars', 'Counting'],
      tags: normalizeBookTags(['animals', 'counting-numbers', 'nature']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'emerald',
      addedAt: '2026-10-05T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_ada_twist',
      isbn13: '9781419721373',
      title: 'Ada Twist, Scientist',
      authors: ['Andrea Beaty'],
      publishedYear: 2016,
      pageCount: 32,
      format: 'hardcover',
      ageMin: 4,
      ageMax: 8,
      readingStage: 'picture-book',
      subjects: ['Science', 'Curiosity'],
      tags: normalizeBookTags(['stem', 'science', 'winter']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['profile_leo'],
      spineColor: 'rose',
      addedAt: '2026-10-06T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_shark_lady',
      isbn13: '9781492642046',
      title: 'Shark Lady',
      authors: ['Jess Keating'],
      publishedYear: 2017,
      pageCount: 40,
      format: 'hardcover',
      ageMin: 4,
      ageMax: 8,
      readingStage: 'picture-book',
      subjects: ['Marine Biology', 'Sharks'],
      tags: normalizeBookTags(['ocean', 'nature', 'animals']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'teal',
      addedAt: '2026-10-07T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_bear_snores_on',
      isbn13: '9780689831874',
      title: 'Bear Snores On',
      authors: ['Karma Wilson'],
      publishedYear: 2002,
      pageCount: 40,
      format: 'hardcover',
      ageMin: 2,
      ageMax: 6,
      readingStage: 'picture-book',
      subjects: ['Bears', 'Winter', 'Bedtime'],
      tags: normalizeBookTags(['animals', 'winter', 'bedtime', 'nature']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'amber',
      addedAt: '2026-10-08T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_blueberries_sal',
      isbn13: '9780140501698',
      title: 'Blueberries for Sal',
      authors: ['Robert McCloskey'],
      publishedYear: 1948,
      pageCount: 55,
      format: 'paperback',
      ageMin: 3,
      ageMax: 7,
      readingStage: 'picture-book',
      subjects: ['Bears', 'Nature'],
      tags: normalizeBookTags(['animals', 'nature', 'adventure']),
      collectionStatus: 'owned',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'indigo',
      addedAt: '2026-10-09T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
    {
      id: 'book_wishlist_starlight',
      isbn13: '9780545010221',
      title: 'Starlight Bedtime Express',
      authors: ['Nora Bright'],
      publishedYear: 2021,
      pageCount: 36,
      format: 'hardcover',
      ageMin: 3,
      ageMax: 7,
      readingStage: 'picture-book',
      subjects: ['Bedtime', 'Trains'],
      tags: normalizeBookTags(['bedtime', 'adventure']),
      collectionStatus: 'wishlist',
      condition: 'good',
      loved: false,
      owners: ['shared'],
      spineColor: 'rose',
      addedAt: '2026-10-10T00:00:00.000Z',
      sources: [{ provider: 'manual', fetchedAt }],
    },
  ];

  /** @type {import('../../src/types/models.js').RotationList[]} */
  const rotations = [
    {
      id: 'rot_maya_woodland',
      profileId: 'profile_maya',
      title: 'Woodland Winter Cozy Shelf',
      status: 'active',
      rules: {
        count: 4,
        objective: 'nature + winter bedtime stories',
        preferredTags: ['nature', 'winter', 'bedtime'],
        cooldownDays: 14,
        swapDays: 14,
        varietyMix: true,
      },
      bookIds: ['book_owl_moon', 'book_snowy_day', 'book_mitten', 'book_goodnight_moon'],
      completedBookIds: ['book_goodnight_moon'],
      pickedBookIds: ['book_goodnight_moon'],
      placedBookIds: [],
      createdAt: '2026-10-28T12:00:00.000Z',
      updatedAt: '2026-10-30T12:00:00.000Z',
      activatedAt: '2026-10-28T12:00:00.000Z',
      lastActiveAt: '2026-10-30T12:00:00.000Z',
    },
  ];

  return migrateState({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    activeProfileId: 'profile_maya',
    profiles,
    books,
    rotations,
    customPresets: [],
    presetOverrides: {},
    notifications: [],
    settings,
    updatedAt: '2026-10-30T12:00:00.000Z',
  });
}

/**
 * Creates an in-memory storage adapter pre-populated with `createTestState()` (or a custom state).
 * @param {import('../../src/types/models.js').AppState} [initialState]
 */
export async function createTestStorage(initialState = createTestState()) {
  const storage = createStorageAdapter({ forceMemory: true });
  await storage.save(initialState);
  return storage;
}

/**
 * Creates and initializes an in-memory AppStore pre-populated with deterministic test fixtures.
 * @param {import('../../src/types/models.js').AppState} [initialState]
 * @param {Parameters<typeof createAppStore>[1]} [storeOpts]
 */
export async function createTestStore(initialState = createTestState(), storeOpts) {
  const storage = await createTestStorage(initialState);
  const store = createAppStore(storage, storeOpts);
  await store.init();
  return store;
}
