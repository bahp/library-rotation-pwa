/**
 * @fileoverview Pure, deterministic Rotation Engine & Post-Generation Shelf Operations:
 * - Seeded deterministic PRNG (`xmur3` string hash + `mulberry32` stream)
 * - Free-text rotation objective parser (e.g., "hardcover + Christmas themes", "board books + bedtime")
 * - Multi-factor eligibility & scoring (child age/readingStage fit, recency/cooldown window, topic preferences)
 * - Variety-aware greedy selection (author diversity, primary-topic balance, binding mix)
 * - Post-generation operations:
 *   1) `pickRandomReplacements`: Replace 1 or add N random eligible books without shelf duplicates
 *   2) `applyManualReplacement`: Replace a specific book slot manually while preserving order
 *   3) `applyBookAdditions`: Append one or multiple manual/random books cleanly
 */

import { getBookTagSlugs, isBookLovedForProfile, isBookRotatable } from '../../types/models.js';
import { normalizeMatchingWeights } from '../../config/defaults.js';
import {
  countRotationsSinceLastSeen,
  syncRotationSlotAddedAt,
} from './usage-insights.js';

const DAY_MS = 1000 * 60 * 60 * 24;

const OBJECTIVE_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'the',
  'with',
  'for',
  'only',
  'books',
  'book',
  'theme',
  'themes',
  'topic',
  'topics',
  'stories',
  'story',
  'reads',
  'read',
  'shelf',
  'rotation',
  'plus',
  'or',
  'of',
  'in',
  'to',
]);

/**
 * @typedef {Object} ParsedObjective
 * @property {import('../../types/models.js').BookFormat[]} formats - Binding formats mentioned in objective
 * @property {import('../../types/models.js').ReadingStage[]} stages - Reading stages mentioned in objective
 * @property {string[]} keywords - Normalized topic/theme keywords extracted from objective
 */

/**
 * @typedef {Object} ScoredBookCandidate
 * @property {import('../../types/models.js').Book} book
 * @property {number} baseScore - Deterministic relevance score prior to diversity adjustments
 * @property {boolean} inCooldown - True if rotated within the active `cooldownDays` window
 * @property {boolean} ageMatched - True if child's age falls within `[ageMin - 1, ageMax + 1]`
 * @property {string[]} matchedReasons - Concise human-readable reasons for selection/ranking
 * @property {boolean} isRuleMatch - True when the book explicitly matches active rule criteria (or when no explicit criteria are set)
 * @property {string[]} ruleMatchReasons - Specific rule criteria matched (tag, keyword, stage, format)
 */

/**
 * Normalizes a simple plural token to its singular stem (`"animals"` -> `"animal"`).
 * @param {string} value
 * @returns {string}
 */
function normalizeSimpleSingular(value) {
  const token = String(value || '').toLowerCase().trim();
  if (token.endsWith('ies') && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.endsWith('es') && token.length > 4 && /(ch|sh|x|z|s)es$/.test(token)) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && token.length > 4 && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Builds a lowercase searchable text blob covering title, subtitle, tags (slugs + labels),
 * subjects, authors, and short description for accurate objective/keyword matching.
 * @param {import('../../types/models.js').Book} book
 * @returns {string}
 */
function buildBookRuleHaystack(book) {
  const tagSlugs = getBookTagSlugs(book);
  const tagLabels = Array.isArray(book.tags)
    ? book.tags
        .map((t) => (typeof t === 'string' ? t : `${t?.slug || ''} ${t?.label || ''}`))
        .filter(Boolean)
    : [];
  const subjects = Array.isArray(book.subjects) ? book.subjects.filter(Boolean) : [];
  const authors = Array.isArray(book.authors) ? book.authors.filter(Boolean) : [];
  return [
    book.title || '',
    book.subtitle || '',
    ...tagSlugs,
    ...tagLabels,
    ...subjects,
    ...authors,
    book.synopsis || '',
    book.summaryPitch || '',
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * Evaluates whether a book genuinely satisfies a rotation's explicit criteria
 * (preferred tags, binding format, objective keywords, or reading stages).
 * When no explicit criteria are provided, every rotatable book is considered eligible.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {{
 *   preferredTags?: string[],
 *   objective?: string,
 *   requiredFormat?: import('../../types/models.js').BookFormat | 'any'
 * }} rules
 * @returns {{ hasExplicitCriteria: boolean, isMatch: boolean, matchReasons: string[] }}
 */
export function evaluateBookRuleMatch(book, rules = {}) {
  const parsedObjective = parseRotationObjective(rules.objective || '');
  const ruleTagList = Array.from(
    new Set(
      (rules.preferredTags || [])
        .map((t) => String(t || '').toLowerCase().trim())
        .filter(Boolean)
    )
  );
  const ruleTagSet = new Set(ruleTagList);
  const ruleTagStems = new Set(ruleTagList.map((t) => normalizeSimpleSingular(t)));

  const explicitFormat =
    rules.requiredFormat && rules.requiredFormat !== 'any'
      ? rules.requiredFormat
      : parsedObjective.formats.length === 1
        ? parsedObjective.formats[0]
        : null;

  const hasTopicOrStageRule =
    ruleTagSet.size > 0 ||
    parsedObjective.keywords.length > 0 ||
    parsedObjective.stages.length > 0;
  const hasExplicitCriteria = Boolean(explicitFormat || hasTopicOrStageRule);

  if (!hasExplicitCriteria) {
    return { hasExplicitCriteria: false, isMatch: true, matchReasons: [] };
  }

  /** @type {string[]} */
  const matchReasons = [];

  // Format requirement acts as a gate when specified
  if (explicitFormat) {
    if (book.format !== explicitFormat) {
      return { hasExplicitCriteria: true, isMatch: false, matchReasons: [] };
    }
    matchReasons.push(`Binding: ${explicitFormat}`);
  }

  if (!hasTopicOrStageRule) {
    return { hasExplicitCriteria: true, isMatch: true, matchReasons };
  }

  const bookTagsLower = getBookTagSlugs(book);
  const bookTagStems = new Set(bookTagsLower.map((t) => normalizeSimpleSingular(t)));
  const haystack = buildBookRuleHaystack(book);

  const matchedTags = bookTagsLower.filter(
    (t) => ruleTagSet.has(t) || ruleTagStems.has(normalizeSimpleSingular(t))
  );
  if (matchedTags.length > 0) {
    matchReasons.push(`Tag: ${matchedTags.slice(0, 2).join(', ')}`);
  }

  // Also check preferredTags against subjects/title/description when a user types a topic not yet on tag slug
  const missingTagHits =
    matchedTags.length === 0
      ? ruleTagList.filter((tag) => {
          const stem = normalizeSimpleSingular(tag);
          return haystack.includes(tag) || (stem.length >= 3 && haystack.includes(stem));
        })
      : [];
  if (missingTagHits.length > 0) {
    matchReasons.push(`Mentions: ${missingTagHits.slice(0, 2).join(', ')}`);
  }

  const matchedStage =
    parsedObjective.stages.length > 0 &&
    Boolean(book.readingStage && parsedObjective.stages.includes(book.readingStage));
  if (matchedStage && book.readingStage) {
    matchReasons.push(`Stage: ${book.readingStage}`);
  }

  const keywordHits = parsedObjective.keywords.filter((kw) => {
    const stem = normalizeSimpleSingular(kw);
    return (
      bookTagStems.has(stem) ||
      haystack.includes(kw) ||
      (stem.length >= 3 && haystack.includes(stem))
    );
  });
  if (keywordHits.length > 0 && matchedTags.length === 0 && missingTagHits.length === 0) {
    matchReasons.push(`Matches "${keywordHits[0]}"`);
  }

  const isMatch =
    matchedTags.length > 0 ||
    missingTagHits.length > 0 ||
    matchedStage ||
    keywordHits.length > 0;

  return { hasExplicitCriteria: true, isMatch, matchReasons };
}

/**
 * Hashes an arbitrary string seed into a 32-bit unsigned integer (`xmur3` avalanche).
 * @param {string} seedStr
 * @returns {() => number}
 */
function createSeedHasher(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function nextSeedInt() {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/**
 * Creates a repeatable `[0, 1)` PRNG (`mulberry32`) from a string seed, or falls back to `Math.random`
 * when no deterministic seed is supplied.
 *
 * @param {string} [seed]
 * @returns {() => number}
 */
export function createSeededRng(seed) {
  const trimmed = String(seed || '').trim();
  if (!trimmed) {
    return () => Math.random();
  }
  const seedGen = createSeedHasher(trimmed);
  let a = seedGen();
  return function mulberry32() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parses a free-text rotation objective (e.g., `"hardcover + Christmas & woodland themes"`)
 * into structured binding constraints, reading stages, and searchable topic keywords.
 *
 * @param {string} objectiveText
 * @returns {ParsedObjective}
 */
export function parseRotationObjective(objectiveText) {
  const lower = String(objectiveText || '').toLowerCase();
  /** @type {Set<import('../../types/models.js').BookFormat>} */
  const formats = new Set();
  /** @type {Set<import('../../types/models.js').ReadingStage>} */
  const stages = new Set();

  if (/\bhard\s*-?\s*covers?\b/.test(lower)) {
    formats.add('hardcover');
  }
  if (/\bboard\s*-?\s*books?\b/.test(lower)) {
    formats.add('board-book');
  }
  if (/\bpaper\s*-?\s*backs?\b|\bsoft\s*-?\s*covers?\b/.test(lower)) {
    formats.add('paperback');
  }

  if (/\btoddlers?\b|\bbaby\b/.test(lower)) {
    stages.add('board-toddler');
  }
  if (/\bpicture\s*-?\s*books?\b/.test(lower)) {
    stages.add('picture-book');
  }
  if (/\bearly\s*-?\s*readers?\b|\bbeginning\s*-?\s*readers?\b/.test(lower)) {
    stages.add('early-reader');
  }
  if (/\bchapter\s*-?\s*books?\b/.test(lower)) {
    stages.add('chapter-book');
  }

  // Strip matched multi-word format phrases before tokenizing topic keywords
  const stripped = lower
    .replace(/\b(hard\s*-?\s*covers?|board\s*-?\s*books?|paper\s*-?\s*backs?|soft\s*-?\s*covers?)\b/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ');

  const rawTokens = stripped
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !OBJECTIVE_STOP_WORDS.has(t));

  /** @type {Set<string>} */
  const keywords = new Set();
  for (const token of rawTokens) {
    keywords.add(token);
    // Normalize simple plural to singular root as well (e.g., "animals" -> "animal", "dinosaurs" -> "dinosaur")
    if (token.endsWith('s') && token.length > 4 && !token.endsWith('ss')) {
      keywords.add(token.slice(0, -1));
    }
  }

  return {
    formats: Array.from(formats),
    stages: Array.from(stages),
    keywords: Array.from(keywords),
  };
}

/**
 * Checks whether a book was rotated within `cooldownDays` relative to `nowIso`.
 *
 * @param {import('../../types/models.js').Book} book
 * @param {number} cooldownDays
 * @param {string} nowIso
 * @returns {boolean}
 */
export function isBookInCooldown(book, cooldownDays, nowIso) {
  if (!cooldownDays || cooldownDays <= 0 || !book.lastRotatedAt) return false;
  const lastMs = Date.parse(book.lastRotatedAt);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(lastMs) || Number.isNaN(nowMs)) return false;
  const elapsedDays = (nowMs - lastMs) / DAY_MS;
  return elapsedDays >= 0 && elapsedDays < cooldownDays;
}

/**
 * Scores and ranks catalog books for a child profile and rule set.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rules: import('../../types/models.js').RotationRuleConfig,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   excludeBookIds?: Iterable<string>,
 *   nowIso?: string
 * }} params
 * @returns {ScoredBookCandidate[]}
 */
export function scoreEligibleBooks({
  books,
  profile,
  rules,
  rotations = [],
  weights,
  excludeBookIds = [],
  nowIso = new Date().toISOString(),
}) {
  const w = normalizeMatchingWeights(weights).rotation;
  const excluded = new Set(excludeBookIds);
  const parsedObjective = parseRotationObjective(rules.objective || '');
  const explicitFormat =
    rules.requiredFormat && rules.requiredFormat !== 'any' ? rules.requiredFormat : null;

  const preferredTagSet = new Set(
    [...(profile.favoriteTopics || []), ...(rules.preferredTags || [])]
      .map((t) => t.toLowerCase().trim())
      .filter(Boolean)
  );
  const readHistorySet = new Set(profile.readHistoryBookIds || []);

  // Sort input books by stable ID first so seeded tie-breakers are 100% order-independent,
  // excluding non-home (wishlist/interested) and broken/retired books.
  const sortedCatalog = [...books]
    .filter((b) => !excluded.has(b.id) && isBookRotatable(b))
    .sort((a, b) => a.id.localeCompare(b.id));

  // If explicit format filter is set and at least one book matches it, enforce hard filter;
  // otherwise treat as strong score boost so small libraries never dead-end on empty shelves.
  const hasExplicitFormatMatches = explicitFormat
    ? sortedCatalog.some((b) => b.format === explicitFormat)
    : false;

  /** @type {ScoredBookCandidate[]} */
  const scored = [];

  for (const book of sortedCatalog) {
    if (explicitFormat && hasExplicitFormatMatches && book.format !== explicitFormat) {
      continue;
    }

    let score = w.base;
    /** @type {string[]} */
    const reasons = [];

    // 1. Child age & reading stage alignment (neutral when book age range is unset)
    let nearAge = false;
    if (typeof book.ageMin === 'number' && typeof book.ageMax === 'number') {
      const exactAge = profile.age >= book.ageMin && profile.age <= book.ageMax;
      nearAge = profile.age >= book.ageMin - 1 && profile.age <= book.ageMax + 1;
      if (exactAge) {
        score += w.exactAge;
        reasons.push(`Age ${profile.age} match`);
      } else if (nearAge) {
        score += w.nearAge;
      } else {
        score += w.outOfAgePenalty;
      }
    }

    if (book.readingStage === profile.readingStage) {
      score += w.readingStage;
      reasons.push('Reading stage match');
    }

    // 2. Topic / favorite tag overlap
    const bookTagsLower = getBookTagSlugs(book);
    const matchedPreferred = bookTagsLower.filter((t) => preferredTagSet.has(t));
    if (matchedPreferred.length > 0) {
      score += Math.min(w.preferredTagMax, matchedPreferred.length * w.preferredTagPerMatch);
      reasons.push(`Topics: ${matchedPreferred.slice(0, 2).join(', ')}`);
    }

    // 3. Free-text objective alignment (formats, stages, title/tag keywords)
    if (parsedObjective.formats.length > 0) {
      if (book.format && parsedObjective.formats.includes(book.format)) {
        score += w.objectiveFormatMatch;
        reasons.push(`Objective binding (${book.format})`);
      } else {
        score += w.objectiveFormatMismatch;
      }
    }
    if (
      parsedObjective.stages.length > 0 &&
      book.readingStage &&
      parsedObjective.stages.includes(book.readingStage)
    ) {
      score += w.objectiveStageMatch;
    }
    if (parsedObjective.keywords.length > 0) {
      const searchableHaystack = buildBookRuleHaystack(book);
      const keywordHits = parsedObjective.keywords.filter((kw) => searchableHaystack.includes(kw));
      if (keywordHits.length > 0) {
        score += Math.min(w.objectiveKeywordMax, keywordHits.length * w.objectiveKeywordPerHit);
        reasons.push(`Objective match (${keywordHits[0]})`);
      }
    }

    // 4. Freshness, Cooldown & Multi-Rotation Box Diversity
    const inCooldown = isBookInCooldown(book, rules.cooldownDays, nowIso);
    if (inCooldown) {
      score += w.cooldownPenalty;
    } else {
      score += w.offCooldownBonus;
      if (!book.lastRotatedAt) {
        score += w.neverRotatedBonus;
        reasons.push('Never rotated yet');
      } else {
        const rotationsSince = countRotationsSinceLastSeen(book, rotations, profile.id);
        const lastMs = Date.parse(book.lastRotatedAt);
        const nowMs = Date.parse(nowIso);
        const elapsedDays =
          !Number.isNaN(lastMs) && !Number.isNaN(nowMs)
            ? Math.max(0, Math.floor((nowMs - lastMs) / DAY_MS))
            : 0;
        if (rotationsSince !== null && rotationsSince >= 2) {
          score += Math.min(14, rotationsSince * 4);
          reasons.push(`Unseen for ${rotationsSince} rotations`);
        } else if (elapsedDays >= 30) {
          score += Math.min(12, Math.floor(elapsedDays / 10) * 3);
          reasons.push(`Off shelf ${elapsedDays}d`);
        } else {
          reasons.push('Fresh off cooldown');
        }
      }
    }

    // Slight novelty bonus for unread books
    if (!readHistorySet.has(book.id)) {
      score += w.unreadBonus;
    }

    // Gentle favorite bonus when explicitly marked Loved
    if (isBookLovedForProfile(book, profile?.id)) {
      score += w.lovedBonus;
      reasons.push('Loved favorite');
    }

    const ruleEval = evaluateBookRuleMatch(book, {
      preferredTags: rules.preferredTags,
      objective: rules.objective,
      requiredFormat: rules.requiredFormat,
    });

    scored.push({
      book,
      baseScore: score,
      inCooldown,
      ageMatched: nearAge,
      matchedReasons: reasons,
      isRuleMatch: ruleEval.isMatch,
      ruleMatchReasons: ruleEval.matchReasons,
    });
  }

  return scored;
}

/**
 * Generates a curated rotation shelf using multi-factor scoring, cooldown filtering,
 * variety constraints (author & topic diversity), and deterministic seeded tie-breaking.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rules: import('../../types/models.js').RotationRuleConfig,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   excludeBookIds?: Iterable<string>,
 *   onlyMatches?: boolean,
 *   nowIso?: string
 * }} params
 * @returns {{
 *   selectedBooks: import('../../types/models.js').Book[],
 *   selectedBookIds: string[],
 *   relaxedCooldownCount: number,
 *   parsedObjective: ParsedObjective,
 *   hasExplicitCriteria: boolean,
 *   matchedCount: number
 * }}
 */
export function generateRotationSelection({
  books,
  profile,
  rules,
  rotations = [],
  weights,
  excludeBookIds = [],
  onlyMatches = false,
  nowIso = new Date().toISOString(),
}) {
  const w = normalizeMatchingWeights(weights).rotation;
  const targetCount = Math.max(
    1,
    Math.trunc(Number(rules.count) || profile.defaultRotationSize || 4)
  );
  const enforceVariety = rules.varietyMix !== false;
  const rng = createSeededRng(rules.seed);
  const parsedObjective = parseRotationObjective(rules.objective || '');
  const hasExplicitCriteria = Boolean(
    (Array.isArray(rules.preferredTags) && rules.preferredTags.some((t) => String(t || '').trim())) ||
      (rules.requiredFormat && rules.requiredFormat !== 'any') ||
      parsedObjective.formats.length > 0 ||
      parsedObjective.stages.length > 0 ||
      parsedObjective.keywords.length > 0
  );

  const scoredPool = scoreEligibleBooks({
    books,
    profile,
    rules,
    rotations,
    weights,
    excludeBookIds,
    nowIso,
  });

  const matchingEntries = scoredPool.filter((item) => item.isRuleMatch);
  // When onlyMatches is enabled and the user asked for specific criteria,
  // never blindly pad with unrelated books to hit targetCount.
  const activePool =
    onlyMatches && hasExplicitCriteria ? matchingEntries : scoredPool;

  // Assign a deterministic per-candidate jitter in [0, 9.5) so books within a similar
  // relevance tier shuffle naturally yet repeat identically for the same seed!
  const poolWithJitter = activePool.map((entry) => ({
    ...entry,
    jitter: rng() * 9.5,
  }));

  // Prefer books outside the cooldown window first; only dip into cooldown books if needed to reach targetCount
  const freshPool = poolWithJitter.filter((item) => !item.inCooldown);
  const cooldownPool = poolWithJitter.filter((item) => item.inCooldown);

  /** @type {import('../../types/models.js').Book[]} */
  const selectedBooks = [];
  /** @type {Set<string>} */
  const usedAuthors = new Set();
  /** @type {Map<string, number>} */
  const tagCounts = new Map();
  let relaxedCooldownCount = 0;

  /**
   * Greedily selects up to `needed` books from `candidates`, re-evaluating diversity penalties after each pick.
   * @param {typeof poolWithJitter} candidates
   * @param {number} needed
   * @param {boolean} isCooldownFallback
   */
  const pickFromPool = (candidates, needed, isCooldownFallback) => {
    const remaining = [...candidates];
    while (selectedBooks.length < needed && remaining.length > 0) {
      let bestIdx = 0;
      let bestEffectiveScore = -Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i];
        let effective = candidate.baseScore + candidate.jitter;

        if (enforceVariety) {
          const primaryAuthor = (candidate.book.authors[0] || '').toLowerCase().trim();
          if (primaryAuthor && usedAuthors.has(primaryAuthor)) {
            effective += w.repeatedAuthorPenalty; // Strongly prefer different authors when alternatives exist
          }
          const primaryTag = getBookTagSlugs(candidate.book)[0] || '';
          if (primaryTag && (tagCounts.get(primaryTag) || 0) >= 2) {
            effective += w.repeatedTagPenalty; // Prevent a single tag from monopolizing the entire shelf
          }
        }

        if (effective > bestEffectiveScore) {
          bestEffectiveScore = effective;
          bestIdx = i;
        }
      }

      const [picked] = remaining.splice(bestIdx, 1);
      selectedBooks.push(picked.book);
      if (isCooldownFallback) {
        relaxedCooldownCount += 1;
      }

      const primaryAuthor = (picked.book.authors[0] || '').toLowerCase().trim();
      if (primaryAuthor) usedAuthors.add(primaryAuthor);
      for (const slug of getBookTagSlugs(picked.book)) {
        tagCounts.set(slug, (tagCounts.get(slug) || 0) + 1);
      }
    }
  };

  pickFromPool(freshPool, targetCount, false);
  if (selectedBooks.length < targetCount && cooldownPool.length > 0) {
    pickFromPool(cooldownPool, targetCount, true);
  }

  return {
    selectedBooks,
    selectedBookIds: selectedBooks.map((b) => b.id),
    relaxedCooldownCount,
    parsedObjective,
    hasExplicitCriteria,
    matchedCount: matchingEntries.length,
  };
}

/**
 * Builds a transparent match preview for the Create Rotation Wizard:
 * separates genuinely matching books from non-matching library books so the UI
 * never blindly fills a shelf with irrelevant titles, while making it easy to add more.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rules: import('../../types/models.js').RotationRuleConfig,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   excludeBookIds?: Iterable<string>,
 *   useLimit?: boolean,
 *   nowIso?: string
 * }} params
 */
export function buildRotationMatchPreview({
  books,
  profile,
  rules,
  rotations = [],
  weights,
  excludeBookIds = [],
  useLimit = true,
  nowIso = new Date().toISOString(),
}) {
  const parsedObjective = parseRotationObjective(rules.objective || '');
  const hasExplicitCriteria = Boolean(
    (Array.isArray(rules.preferredTags) && rules.preferredTags.some((t) => String(t || '').trim())) ||
      (rules.requiredFormat && rules.requiredFormat !== 'any') ||
      parsedObjective.formats.length > 0 ||
      parsedObjective.stages.length > 0 ||
      parsedObjective.keywords.length > 0
  );

  const scoredPool = scoreEligibleBooks({
    books,
    profile,
    rules,
    rotations,
    weights,
    excludeBookIds,
    nowIso,
  });

  /**
   * @param {typeof scoredPool[number]} a
   * @param {typeof scoredPool[number]} b
   */
  const sortCandidates = (a, b) => {
    if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
    if (b.baseScore !== a.baseScore) return b.baseScore - a.baseScore;
    return a.book.title.localeCompare(b.book.title);
  };

  const matchedCandidates = scoredPool
    .filter((entry) => entry.isRuleMatch)
    .sort(sortCandidates);
  const otherCandidates = scoredPool
    .filter((entry) => !entry.isRuleMatch)
    .sort(sortCandidates);

  const requestedCount = Math.max(
    1,
    Math.trunc(Number(rules.count) || profile.defaultRotationSize || 5)
  );
  const effectiveCap = useLimit ? requestedCount : Math.min(20, matchedCandidates.length || scoredPool.length);

  const preselectedBookIds = matchedCandidates
    .slice(0, effectiveCap)
    .map((entry) => entry.book.id);

  const shortfallCount =
    useLimit && hasExplicitCriteria
      ? Math.max(0, requestedCount - preselectedBookIds.length)
      : 0;

  return {
    hasExplicitCriteria,
    requestedCount,
    matchedCandidates,
    otherCandidates,
    preselectedBookIds,
    shortfallCount,
  };
}

/**
 * Picks `count` random eligible books NOT currently on the rotation shelf,
 * respecting the rotation's rules and optional deterministic seed.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotation: import('../../types/models.js').RotationList,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   count?: number,
 *   seedOverride?: string,
 *   nowIso?: string
 * }} params
 * @returns {import('../../types/models.js').Book[]}
 */
export function pickRandomEligibleBooks({
  books,
  profile,
  rotation,
  rotations = [],
  weights,
  count = 1,
  seedOverride,
  nowIso = new Date().toISOString(),
}) {
  const effectiveRules = {
    ...rotation.rules,
    count,
    seed:
      seedOverride !== undefined
        ? seedOverride
        : rotation.rules.seed
          ? `${rotation.rules.seed}::op:${rotation.bookIds.join(',')}:${rotation.updatedAt}`
          : undefined,
  };

  const result = generateRotationSelection({
    books,
    profile,
    rules: effectiveRules,
    rotations,
    weights,
    excludeBookIds: rotation.bookIds,
    nowIso,
  });

  return result.selectedBooks;
}

/**
 * Pure helper that replaces `targetBookId` with `replacementBookId` in-place inside a RotationList,
 * preventing duplicate entries and pruning stale `completedBookIds`.
 *
 * @param {import('../../types/models.js').RotationList} rotation
 * @param {string} targetBookId
 * @param {string} replacementBookId
 * @param {string} [nowIso]
 * @returns {import('../../types/models.js').RotationList}
 */
export function applyBookReplacement(
  rotation,
  targetBookId,
  replacementBookId,
  nowIso = new Date().toISOString()
) {
  const idx = rotation.bookIds.indexOf(targetBookId);
  if (idx === -1) {
    throw new Error('Selected book is no longer in this rotation.');
  }
  if (targetBookId !== replacementBookId && rotation.bookIds.includes(replacementBookId)) {
    throw new Error('Replacement book is already in this rotation shelf.');
  }

  const nextBookIds = [...rotation.bookIds];
  nextBookIds[idx] = replacementBookId;

  const nextCompleted = rotation.completedBookIds.filter((id) => id !== targetBookId);
  const nextPicked = Array.isArray(rotation.pickedBookIds)
    ? rotation.pickedBookIds.filter((id) => id !== targetBookId)
    : [];
  const nextPickedAutoRead = Array.isArray(rotation.pickedAutoReadBookIds)
    ? rotation.pickedAutoReadBookIds.filter((id) => id !== targetBookId)
    : [];
  const nextPickedCycleOnlyRead = Array.isArray(rotation.pickedCycleOnlyReadBookIds)
    ? rotation.pickedCycleOnlyReadBookIds.filter((id) => id !== targetBookId)
    : [];
  const nextPlaced = Array.isArray(rotation.placedBookIds)
    ? rotation.placedBookIds.filter((id) => id !== targetBookId)
    : [];
  const fallbackAnchor = rotation.activatedAt || rotation.createdAt || nowIso;
  const baseSlots = syncRotationSlotAddedAt(rotation.slotAddedAt, rotation.bookIds, nowIso, {
    fallbackStartIso: fallbackAnchor,
  });
  delete baseSlots[targetBookId];
  baseSlots[replacementBookId] = nowIso;

  return {
    ...rotation,
    bookIds: nextBookIds,
    completedBookIds: nextCompleted,
    pickedBookIds: nextPicked,
    pickedAutoReadBookIds: nextPickedAutoRead,
    pickedCycleOnlyReadBookIds: nextPickedCycleOnlyRead,
    placedBookIds: nextPlaced,
    slotAddedAt: baseSlots,
    updatedAt: nowIso,
  };
}

/**
 * Pure helper that appends one or multiple unique book IDs to an existing RotationList.
 *
 * @param {import('../../types/models.js').RotationList} rotation
 * @param {string[]} bookIdsToAdd
 * @param {string} [nowIso]
 * @returns {{ rotation: import('../../types/models.js').RotationList, addedIds: string[] }}
 */
export function applyBookAdditions(rotation, bookIdsToAdd, nowIso = new Date().toISOString()) {
  const existing = new Set(rotation.bookIds);
  /** @type {string[]} */
  const addedIds = [];

  for (const id of bookIdsToAdd) {
    if (id && !existing.has(id)) {
      existing.add(id);
      addedIds.push(id);
    }
  }

  if (addedIds.length === 0) {
    return { rotation, addedIds: [] };
  }

  const nextBookIds = [...rotation.bookIds, ...addedIds];
  const fallbackAnchor = rotation.activatedAt || rotation.createdAt || nowIso;
  const nextSlots = syncRotationSlotAddedAt(rotation.slotAddedAt, rotation.bookIds, nowIso, {
    fallbackStartIso: fallbackAnchor,
  });
  for (const addedId of addedIds) {
    nextSlots[addedId] = nowIso;
  }

  return {
    rotation: {
      ...rotation,
      bookIds: nextBookIds,
      slotAddedAt: nextSlots,
      updatedAt: nowIso,
    },
    addedIds,
  };
}

/**
 * Finds off-shelf rotatable books in the family library that match an existing rotation's
 * rules (preferred tags, binding format, objective keywords/stages, and reader age), prioritizing
 * newly added books first so users can refresh a shelf when buying new books.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotation: import('../../types/models.js').RotationList,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   rulesOverride?: Partial<import('../../types/models.js').RotationRuleConfig>,
 *   nowIso?: string
 * }} params
 * @returns {{
 *   matchingBooks: Array<{ book: import('../../types/models.js').Book, baseScore: number, inCooldown: boolean, ageMatched: boolean, matchedReasons: string[], addedAtMs: number }>,
 *   allEligibleBooks: Array<{ book: import('../../types/models.js').Book, baseScore: number, inCooldown: boolean, ageMatched: boolean, matchedReasons: string[], addedAtMs: number }>,
 *   hasExplicitRuleFilters: boolean
 * }}
 */
export function findMatchingNewBooksForRotation({
  books,
  profile,
  rotation,
  rotations = [],
  weights,
  rulesOverride,
  nowIso = new Date().toISOString(),
}) {
  const effectiveRules = {
    ...rotation.rules,
    ...(rulesOverride || {}),
  };

  const parsedObjective = parseRotationObjective(effectiveRules.objective || '');
  const ruleTagSet = new Set(
    (effectiveRules.preferredTags || [])
      .map((t) => String(t || '').toLowerCase().trim())
      .filter(Boolean)
  );
  const explicitFormat =
    effectiveRules.requiredFormat && effectiveRules.requiredFormat !== 'any'
      ? effectiveRules.requiredFormat
      : parsedObjective.formats.length === 1
        ? parsedObjective.formats[0]
        : null;

  const hasTopicOrStageRule =
    ruleTagSet.size > 0 ||
    parsedObjective.keywords.length > 0 ||
    parsedObjective.stages.length > 0;
  const hasExplicitRuleFilters = Boolean(explicitFormat || hasTopicOrStageRule);

  const scoredPool = scoreEligibleBooks({
    books,
    profile,
    rules: effectiveRules,
    rotations,
    weights,
    excludeBookIds: rotation.bookIds,
    nowIso,
  });

  const enriched = scoredPool
    .map((entry) => {
      const parsedAdded = entry.book.addedAt ? Date.parse(entry.book.addedAt) : 0;
      return {
        ...entry,
        addedAtMs: Number.isFinite(parsedAdded) ? parsedAdded : 0,
      };
    })
    .sort((a, b) => {
      if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
      if (b.baseScore !== a.baseScore) return b.baseScore - a.baseScore;
      return b.addedAtMs - a.addedAtMs;
    });

  const matchingBooks = enriched.filter((entry) => {
    if (explicitFormat && entry.book.format !== explicitFormat) {
      return false;
    }
    if (!hasTopicOrStageRule) {
      return entry.ageMatched && !entry.inCooldown;
    }
    const bookTagsLower = getBookTagSlugs(entry.book);
    const matchesTag =
      ruleTagSet.size > 0 && bookTagsLower.some((t) => ruleTagSet.has(t));
    const matchesStage =
      parsedObjective.stages.length > 0 &&
      Boolean(entry.book.readingStage && parsedObjective.stages.includes(entry.book.readingStage));
    const haystack = `${entry.book.title} ${bookTagsLower.join(' ')} ${entry.book.authors.join(' ')}`.toLowerCase();
    const matchesKeyword =
      parsedObjective.keywords.length > 0 &&
      parsedObjective.keywords.some((kw) => haystack.includes(kw));

    return matchesTag || matchesStage || matchesKeyword;
  });

  matchingBooks.sort((a, b) => {
    if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
    // Newly acquired matching books appear first when relevance is comparable
    if (b.addedAtMs !== a.addedAtMs) return b.addedAtMs - a.addedAtMs;
    return b.baseScore - a.baseScore;
  });

  return {
    matchingBooks,
    allEligibleBooks: enriched,
    hasExplicitRuleFilters,
  };
}

/**
 * Re-draws unread & unpicked slots on an existing rotation using its rules and the current library,
 * preserving already-read and already-picked books cleanly.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rotation: import('../../types/models.js').RotationList,
 *   rotations?: import('../../types/models.js').RotationList[],
 *   weights?: Partial<import('../../types/models.js').MatchingWeightsConfig>,
 *   rulesOverride?: Partial<import('../../types/models.js').RotationRuleConfig>,
 *   nowIso?: string
 * }} params
 * @returns {{
 *   nextBookIds: string[],
 *   keptBookIds: string[],
 *   addedBookIds: string[],
 *   removedBookIds: string[],
 *   relaxedCooldownCount: number
 * }}
 */
export function computeRedrawnRotationBooks({
  books,
  profile,
  rotation,
  rotations = [],
  weights,
  rulesOverride,
  nowIso = new Date().toISOString(),
}) {
  const effectiveRules = {
    ...rotation.rules,
    ...(rulesOverride || {}),
  };
  const targetCount = Math.max(
    1,
    Math.trunc(Number(effectiveRules.count) || rotation.bookIds.length || 4)
  );
  const validBookSet = new Set(books.map((b) => b.id));
  const preservedSet = new Set([
    ...(rotation.completedBookIds || []),
    ...(rotation.pickedBookIds || []),
  ]);
  const keptBookIds = rotation.bookIds.filter(
    (id) => validBookSet.has(id) && preservedSet.has(id)
  );

  const slotsNeeded = Math.max(0, targetCount - keptBookIds.length);
  if (slotsNeeded === 0) {
    const nextBookIds = keptBookIds.slice(0, Math.max(targetCount, keptBookIds.length));
    const nextSet = new Set(nextBookIds);
    return {
      nextBookIds,
      keptBookIds,
      addedBookIds: [],
      removedBookIds: rotation.bookIds.filter((id) => !nextSet.has(id)),
      relaxedCooldownCount: 0,
    };
  }

  // Exclude kept books and prefer not repeating the exact unread books being rotated out unless needed
  const currentUnreadIds = rotation.bookIds.filter(
    (id) => validBookSet.has(id) && !preservedSet.has(id)
  );
  const redrawn = generateRotationSelection({
    books,
    profile,
    rules: {
      ...effectiveRules,
      count: slotsNeeded,
      seed: effectiveRules.seed
        ? `${effectiveRules.seed}::redraw:${nowIso}`
        : undefined,
    },
    rotations,
    weights,
    excludeBookIds: [...keptBookIds, ...currentUnreadIds],
    nowIso,
  });

  let addedBookIds = [...redrawn.selectedBookIds];
  let relaxedCooldownCount = redrawn.relaxedCooldownCount;

  // If the library doesn't have enough fresh unread candidates outside what's already on the shelf,
  // retain existing unread slots rather than shrinking the shelf below targetCount.
  if (addedBookIds.length < slotsNeeded) {
    const stillNeeded = slotsNeeded - addedBookIds.length;
    const alreadyChosen = new Set([...keptBookIds, ...addedBookIds]);
    const retained = currentUnreadIds
      .filter((id) => !alreadyChosen.has(id))
      .slice(0, stillNeeded);
    addedBookIds = [...addedBookIds, ...retained];
  }

  const nextBookIds = [...keptBookIds, ...addedBookIds];
  const prevSet = new Set(rotation.bookIds);
  const nextSet = new Set(nextBookIds);

  return {
    nextBookIds,
    keptBookIds,
    addedBookIds: nextBookIds.filter((id) => !prevSet.has(id)),
    removedBookIds: rotation.bookIds.filter((id) => !nextSet.has(id)),
    relaxedCooldownCount,
  };
}

