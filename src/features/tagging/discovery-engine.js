/**
 * @fileoverview Two-Stage Discovery & Recommendation Pipeline:
 * Stage 1: Gemini Flash Query Expansion (with deterministic local fallback) ->
 *          Multi-query candidate retrieval (configurable 20..150+ pool size) ->
 *          Modern recency / edition-count / age / adult-noise filtering.
 * Stage 2: Semantic embedding reranking (`gemini-embedding-2` or local TF-IDF / Transformers.js)
 *          blending Positive Taste Centroid similarity, Negative Discard Centroid contrast,
 *          age/stage/language alignment, recency, and edition popularity.
 */

import { queryDiscoveryExpansionWithLlm } from '../llm/llm-client.js';
import {
  buildBookEmbeddingText,
  computeTasteProfileVectors,
  cosineSimilarity,
  embedTextsLocal,
  embedTextsWithEngine,
  ensureBookVectors,
  resolveVectorEntityKey,
} from './vector-store.js';
import {
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  isBookLovedForProfile,
  getBookUserRating,
  normalizeBookLanguageList,
  normalizeBookTags,
  normalizeCollectionStatus,
} from '../../types/models.js';
import { cleanBookDescription, extractSeriesNameFromTitle } from '../catalog/normalizer.js';
import { catalogBookRecordToCandidate } from '../catalog/catalog-loader.js';
import { inferLocalTopicTags } from './rule-tagger.js';

const NON_CHILDREN_NOISE_REGEX =
  /\b(price catalog|catalogue|annual report|directory|bibliography|textbook|study guide|workbook|exam prep|curriculum|teacher's guide|thesis|dissertation|proceedings|journal of|statutes|ordinances|complete works|collected essays|literary criticism)\b/i;

/**
 * Checks whether a book has been discarded globally or for a specific child profile.
 *
 * @param {import('../../types/models.js').Book | null | undefined} book
 * @param {string | null | undefined} [profileId]
 * @returns {boolean}
 */
export function isBookDiscardedForProfile(book, profileId) {
  if (!book) return false;
  const cleanProfileId = typeof profileId === 'string' ? profileId.trim() : '';
  if (Array.isArray(book.discardedByProfileIds) && book.discardedByProfileIds.length > 0) {
    return cleanProfileId ? book.discardedByProfileIds.includes(cleanProfileId) : true;
  }
  return Boolean(book.discardedAt);
}

/**
 * Deterministic Stage 1 local query expansion when Gemini Flash is offline or unconfigured.
 * Builds focused modern children's book search queries honoring age, reading stage, topic,
 * and language without drifting into archaic 19th-century catalogs.
 *
 * @param {{
 *   intent: string,
 *   topic?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   language?: string,
 *   seriesName?: string,
 *   author?: string,
 *   page?: number,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics'
 * }} params
 * @returns {{
 *   queries: string[],
 *   subjects: string[],
 *   avoidTerms: string[],
 *   rationale: string
 * }}
 */
export function expandDiscoveryQueriesLocal({
  intent,
  topic = '',
  seedBook = null,
  profile = null,
  language = '',
  seriesName = '',
  author = '',
  recencyPreference = 'modern',
}) {
  const stage = seedBook?.readingStage || profile?.readingStage || 'picture-book';
  const stagePhrase =
    stage === 'board-toddler'
      ? 'toddler board book'
      : stage === 'early-reader'
        ? 'early reader children book'
        : stage === 'chapter-book'
          ? 'children chapter book'
          : stage === 'middle-grade'
            ? 'middle grade fiction'
            : stage === 'teen-ya'
              ? 'young adult fiction'
              : 'children picture book';

  const cleanTopic = String(topic || '').trim();
  const favTopics = (profile?.favoriteTopics || [])
    .map((t) => String(t || '').replace(/-/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 3);

  /** @type {string[]} */
  const queries = [];
  /** @type {string[]} */
  const subjects = [];

  const targetSeries = String(
    seriesName || getBookSeriesName(seedBook) || (seedBook ? extractSeriesNameFromTitle(seedBook.title) : '') || ''
  ).trim();
  const seedAuthor =
    seedBook?.authors?.[0] && seedBook.authors[0] !== 'Unknown Author'
      ? seedBook.authors[0]
      : '';
  const targetAuthor = String(author || seedAuthor || '').trim();

  if (intent === 'series' && (targetSeries || cleanTopic)) {
    const sTerm = targetSeries || cleanTopic;
    queries.push(`"${sTerm}" series books ${stagePhrase}`);
    if (targetAuthor) {
      queries.push(`${sTerm} ${targetAuthor} books`);
    }
    queries.push(`${sTerm} children series`);
    subjects.push(sTerm.toLowerCase());
  } else if (intent === 'author' && (targetAuthor || cleanTopic)) {
    const aTerm = targetAuthor || cleanTopic;
    queries.push(`"${aTerm}" ${stagePhrase}`);
    queries.push(`books by ${aTerm} children`);
    if (favTopics[0]) {
      queries.push(`${aTerm} ${favTopics[0]} book`);
    }
    subjects.push(aTerm.toLowerCase());
  }

  if (seedBook && intent !== 'series' && intent !== 'author') {
    const seedTags = getBookTagSlugs(seedBook)
      .filter((t) => !['picture-book', 'board-book', 'early-reader', 'chapter-book'].includes(t))
      .slice(0, 3)
      .map((t) => t.replace(/-/g, ' '));
    if (seedAuthor) {
      queries.push(`${seedAuthor} ${stagePhrase}`);
    }
    if (targetSeries) {
      queries.push(`"${targetSeries}" series ${stagePhrase}`);
      subjects.push(targetSeries.toLowerCase());
    }
    if (seedTags.length > 0) {
      queries.push(`${seedTags.join(' ')} ${stagePhrase}`);
      subjects.push(...seedTags);
    }
    queries.push(`"${seedBook.title.split(/[:(]/)[0].trim()}" similar ${stagePhrase}`);
  }

  if (cleanTopic && intent !== 'series' && intent !== 'author') {
    queries.push(`${cleanTopic} ${stagePhrase}`);
    queries.push(`illustrated ${cleanTopic} children story`);
    subjects.push(cleanTopic);
  }

  if (intent === 'bedtime') {
    queries.push(`goodnight bedtime ${stagePhrase}`);
    queries.push(`sleepy animals cozy bedtime children book`);
    subjects.push('bedtime', 'sleep');
  } else if (intent === 'award-modern') {
    queries.push(`caldecott honor illustrated ${stagePhrase}`);
    queries.push(`award winning modern ${stagePhrase}`);
    subjects.push('picture books', 'juvenile fiction');
  } else if (intent === 'language' && language && language !== 'english') {
    queries.push(`${language} ${stagePhrase}`);
    queries.push(`cuentos infantiles ${language === 'spanish' ? 'ilustrados' : language}`);
    subjects.push(`${language} children books`);
  } else if (intent === 'seasonal' && cleanTopic) {
    queries.push(`${cleanTopic} celebration ${stagePhrase}`);
    subjects.push(cleanTopic);
  } else if (intent !== 'series' && intent !== 'author' && favTopics.length > 0) {
    queries.push(`${favTopics[0]} ${stagePhrase}`);
    if (favTopics[1]) {
      queries.push(`${favTopics[1]} illustrated ${stagePhrase}`);
    }
    subjects.push(...favTopics);
  }

  if (queries.length < 3) {
    queries.push(`beloved modern ${stagePhrase}`);
    queries.push(`read aloud illustrated ${stagePhrase}`);
  }

  if (recencyPreference === 'modern' && queries.length < 5 && intent !== 'series' && intent !== 'author') {
    queries.push(`new illustrated ${cleanTopic || favTopics[0] || 'nature'} ${stagePhrase}`);
  }

  return {
    queries: Array.from(new Set(queries.map((q) => q.trim()).filter(Boolean))).slice(0, 6),
    subjects: Array.from(new Set(subjects.map((s) => s.trim().toLowerCase()).filter(Boolean))).slice(0, 4),
    avoidTerms: ['catalog', 'textbook', 'workbook', 'study guide'],
    rationale:
      intent === 'series' && targetSeries
        ? `Missing installments from the ${targetSeries} series.`
        : intent === 'author' && targetAuthor
          ? `More stories by ${targetAuthor} matched to ${profile?.name || 'your reader'}.`
          : cleanTopic
            ? `Targeted ${stagePhrase} picks centered on ${cleanTopic}.`
            : `Tailored ${stagePhrase} picks for ${profile?.name || 'your reader'}.`,
  };
}

/**
 * Stage 1 Query Expansion: Uses Gemini Flash (`gemini-4-hydrogen`) when enabled and reachable,
 * seamlessly falling back to deterministic local query expansion.
 *
 * @param {{
 *   intent: string,
 *   topic?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   books?: import('../../types/models.js').Book[],
 *   language?: string,
 *   seriesName?: string,
 *   author?: string,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   settings?: import('../../types/models.js').AppSettings | null
 * }} params
 * @returns {Promise<{
 *   queries: string[],
 *   subjects: string[],
 *   avoidTerms: string[],
 *   rationale: string,
 *   usedFlash: boolean,
 *   modelUsed?: string
 * }>}
 */
export async function expandDiscoveryQueries({
  intent,
  topic = '',
  seedBook = null,
  profile = null,
  books = [],
  language = '',
  seriesName = '',
  author = '',
  recencyPreference = 'modern',
  settings = null,
}) {
  const local = expandDiscoveryQueriesLocal({
    intent,
    topic,
    seedBook,
    profile,
    language,
    seriesName,
    author,
    recencyPreference,
  });

  const useFlash = settings?.discoverySettings?.useFlashQueryExpansion !== false;
  if (!useFlash || typeof fetch !== 'function') {
    return { ...local, usedFlash: false };
  }

  const lovedTitles = (books || [])
    .filter((b) => isBookLovedForProfile(b, profile?.id) && !isBookDiscardedForProfile(b, profile?.id))
    .slice(0, 6)
    .map((b) => b.title);

  const dislikedTitles = (books || [])
    .filter((b) => isBookDiscardedForProfile(b, profile?.id))
    .slice(0, 5)
    .map((b) => b.title);

  try {
    const llmOut = await queryDiscoveryExpansionWithLlm({
      intent,
      topic: seriesName || author || topic,
      seedBook,
      profile,
      lovedTitles,
      dislikedTitles,
      language,
      recencyPreference,
      settings: /** @type {import('../../types/models.js').AppSettings} */ (settings),
    });

    if (Array.isArray(llmOut.queries) && llmOut.queries.length > 0) {
      return {
        queries: Array.from(new Set([...llmOut.queries, ...local.queries])).slice(0, 6),
        subjects: llmOut.subjects.length > 0 ? llmOut.subjects : local.subjects,
        avoidTerms: llmOut.avoidTerms.length > 0 ? llmOut.avoidTerms : local.avoidTerms,
        rationale: llmOut.rationale || local.rationale,
        usedFlash: true,
        modelUsed: llmOut.modelUsed,
      };
    }
  } catch (_) {
    // Graceful local fallback when offline, unconfigured, or rate-limited
  }

  return { ...local, usedFlash: false };
}

/**
 * Checks whether a candidate matches a book already owned/on-wishlist or discarded in the library.
 * @param {import('../catalog/normalizer.js').BookCandidate} candidate
 * @param {import('../../types/models.js').Book[]} existingBooks
 * @param {string | undefined} profileId
 * @returns {{ alreadyInLibrary: boolean, isDiscarded: boolean, matchedBook?: import('../../types/models.js').Book }}
 */
export function matchCandidateInLibrary(candidate, existingBooks, profileId) {
  const candTitle = String(candidate.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const candAuthor = String(candidate.authors?.[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const book of existingBooks || []) {
    const isbnMatch =
      Boolean(candidate.isbn13 && book.isbn13 && candidate.isbn13 === book.isbn13) ||
      Boolean(candidate.isbn10 && book.isbn10 && candidate.isbn10 === book.isbn10);
    const bookTitle = String(book.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const bookAuthor = String(book.authors?.[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const titleAuthorMatch =
      Boolean(candTitle && bookTitle && candTitle === bookTitle) &&
      (!candAuthor || !bookAuthor || candAuthor === bookAuthor || bookAuthor === 'unknownauthor');

    if (isbnMatch || titleAuthorMatch) {
      const status = normalizeCollectionStatus(book.collectionStatus);
      const isDiscarded = isBookDiscardedForProfile(book, profileId);
      const alreadyInLibrary = status === 'owned' || status === 'library' || status === 'wishlist';
      return { alreadyInLibrary, isDiscarded, matchedBook: book };
    }
  }
  return { alreadyInLibrary: false, isDiscarded: false };
}

/**
 * Filters out stale obscure catalogs, academic noise, and already-owned/discarded books.
 * Preserves high-edition modern classics while blocking random 19th-century / low-edition ephemera.
 *
 * @param {import('../catalog/normalizer.js').BookCandidate} candidate
 * @param {{
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   existingBooks?: import('../../types/models.js').Book[],
 *   avoidTerms?: string[]
 * }} [options]
 * @returns {boolean}
 */
export function isDiscoveryCandidateEligible(candidate, options = {}) {
  if (!candidate || !candidate.title) return false;
  const recencyPreference = options.recencyPreference || 'modern';
  const year = candidate.publishedYear;
  const editionCount = typeof candidate.editionCount === 'number' ? candidate.editionCount : 0;

  const textBlob = `${candidate.title} ${(candidate.subjects || []).join(' ')} ${getBookSynopsis(candidate)}`;
  if (NON_CHILDREN_NOISE_REGEX.test(textBlob)) {
    return false;
  }

  if (Array.isArray(options.avoidTerms) && options.avoidTerms.length > 0) {
    const titleLower = candidate.title.toLowerCase();
    for (const term of options.avoidTerms) {
      const cleanTerm = String(term || '').trim().toLowerCase();
      if (cleanTerm.length >= 4 && titleLower.includes(cleanTerm)) {
        return false;
      }
    }
  }

  // Reject adult-length encyclopedic works for early readers unless stage matches
  const readerAge = typeof options.profile?.age === 'number' ? options.profile.age : 5;
  if (readerAge <= 8 && typeof candidate.pageCount === 'number' && candidate.pageCount > 320) {
    return false;
  }

  const isCuratedCatalogSource = Boolean(
    candidate.sources?.some((s) => s?.provider === 'canonical-catalog')
  );

  // Recency & obscure-public-domain guard (directly addresses "old books from price catalogs")
  if (!isCuratedCatalogSource && typeof year === 'number' && year > 0) {
    if (recencyPreference === 'modern') {
      if (year < 1975 && editionCount < 12) return false;
    } else if (recencyPreference === 'balanced') {
      if (year < 1955 && editionCount < 8) return false;
    } else {
      if (year < 1920 && editionCount < 6) return false;
    }
  }

  const libMatch = matchCandidateInLibrary(
    candidate,
    options.existingBooks || [],
    options.profile?.id
  );
  if (libMatch.alreadyInLibrary || libMatch.isDiscarded) {
    return false;
  }

  return true;
}

const LANGUAGE_TO_ISO2 = /** @type {Record<string, string>} */ ({
  english: 'en',
  spanish: 'es',
  italian: 'it',
  french: 'fr',
  german: 'de',
  portuguese: 'pt',
});

const LANGUAGE_TO_OL3 = /** @type {Record<string, string>} */ ({
  english: 'eng',
  spanish: 'spa',
  italian: 'ita',
  french: 'fre',
  german: 'ger',
  portuguese: 'por',
});

/**
 * Fetches a configurable candidate pool (`candidatePoolSize`: 20–150+, default 60) across
 * expanded queries & subjects using Google Books and Open Library in parallel.
 *
 * @param {{
 *   queries: string[],
 *   subjects?: string[],
 *   catalogService: { searchBooks: (input: { query: string, author?: string }, opts?: any) => Promise<{ candidates: import('../catalog/normalizer.js').BookCandidate[], providerErrors: any[] }> },
 *   settings?: import('../../types/models.js').AppSettings | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   existingBooks?: import('../../types/models.js').Book[],
 *   candidatePoolSize?: number,
 *   page?: number,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   language?: string,
 *   avoidTerms?: string[],
 *   signal?: AbortSignal
 * }} params
 * @returns {Promise<{
 *   candidates: import('../catalog/normalizer.js').BookCandidate[],
 *   rawFetchedCount: number,
 *   providerErrors: Array<{ providerId: string, message: string }>
 * }>}
 */
export async function fetchDiscoveryCandidatePool({
  queries,
  catalogService,
  settings = null,
  profile = null,
  existingBooks = [],
  candidatePoolSize = 60,
  page = 1,
  recencyPreference = 'modern',
  language = '',
  avoidTerms = [],
  signal,
}) {
  const poolSize = Math.max(20, Math.min(150, Math.round(candidatePoolSize || 60)));
  const cleanQueries = (queries || []).map((q) => String(q || '').trim()).filter(Boolean).slice(0, 4);
  if (cleanQueries.length === 0) {
    return { candidates: [], rawFetchedCount: 0, providerErrors: [] };
  }

  const perQueryLimit = Math.min(80, Math.max(18, Math.ceil((poolSize * 1.35) / cleanQueries.length)));
  const pageNum = Math.max(1, Math.trunc(page || 1));
  const googleStartIndex = (pageNum - 1) * Math.min(40, perQueryLimit);

  const normalizedLang = String(language || '').trim().toLowerCase();
  const langRestrict = normalizedLang && normalizedLang !== 'english' ? LANGUAGE_TO_ISO2[normalizedLang] : undefined;
  const olLanguage = normalizedLang && normalizedLang !== 'english' ? LANGUAGE_TO_OL3[normalizedLang] : undefined;
  const enabledProviderIds = settings?.enabledMetadataProviders;

  const queryResults = await Promise.allSettled(
    cleanQueries.map((q, idx) =>
      catalogService.searchBooks(
        { query: q },
        {
          limit: perQueryLimit,
          enabledProviderIds,
          startIndex: googleStartIndex,
          page: pageNum,
          orderBy: recencyPreference === 'modern' && idx === 0 ? 'newest' : 'relevance',
          sort: recencyPreference === 'modern' && idx === 0 ? 'new' : 'rating',
          ...(langRestrict ? { langRestrict } : {}),
          ...(olLanguage ? { language: olLanguage } : {}),
          signal,
        }
      )
    )
  );

  /** @type {Map<string, import('../catalog/normalizer.js').BookCandidate>} */
  const dedupedRaw = new Map();
  /** @type {Array<{ providerId: string, message: string }>} */
  const providerErrors = [];

  queryResults.forEach((res, idx) => {
    const queryUsed = cleanQueries[idx];
    if (res.status === 'fulfilled') {
      for (const cand of res.value.candidates || []) {
        const key = cand.isbn13 ? `isbn:${cand.isbn13}` : cand.candidateKey;
        if (!dedupedRaw.has(key)) {
          dedupedRaw.set(key, {
            ...cand,
            discoveryQuery: cand.discoveryQuery || queryUsed,
          });
        }
      }
      if (Array.isArray(res.value.providerErrors)) {
        providerErrors.push(...res.value.providerErrors);
      }
    } else {
      providerErrors.push({
        providerId: 'catalog',
        message: res.reason instanceof Error ? res.reason.message : 'Discovery query failed',
      });
    }
  });

  const rawCandidates = Array.from(dedupedRaw.values());
  const eligible = rawCandidates.filter((cand) =>
    isDiscoveryCandidateEligible(cand, {
      recencyPreference,
      profile,
      existingBooks,
      avoidTerms,
    })
  );

  // If strict modern filter pruned too aggressively, gracefully include balanced fallback from raw
  const finalPool =
    eligible.length >= Math.min(8, poolSize) || recencyPreference === 'include-classics'
      ? eligible
      : rawCandidates.filter((cand) =>
          isDiscoveryCandidateEligible(cand, {
            recencyPreference: 'balanced',
            profile,
            existingBooks,
            avoidTerms,
          })
        );

  return {
    candidates: finalPool.slice(0, poolSize),
    rawFetchedCount: rawCandidates.length,
    providerErrors,
  };
}

/**
 * Stage 2 Semantic Reranking:
 * Embeds candidate books on the fly (Gemini `gemini-embedding-2`, optional browser Transformers.js,
 * or deterministic TF-IDF local fallback) and ranks them by blending Positive Taste Centroid,
 * Seed Book Similarity, Negative Discard contrast, age/stage/language match, recency, and edition popularity.
 *
 * @param {{
 *   candidates: import('../catalog/normalizer.js').BookCandidate[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   existingBooks?: import('../../types/models.js').Book[],
 *   seedBook?: import('../../types/models.js').Book | null,
 *   engine?: import('../../types/models.js').DiscoveryEmbeddingEngine,
 *   settings?: import('../../types/models.js').AppSettings | null,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   language?: string,
 *   topic?: string,
 *   seriesName?: string,
 *   author?: string
 * }} params
 * @returns {Promise<{
 *   ranked: Array<{
 *     candidate: import('../catalog/normalizer.js').BookCandidate,
 *     score: number,
 *     semanticScore: number,
 *     matchReasons: string[]
 *   }>,
 *   engineUsed: string
 * }>}
 */
export async function rerankDiscoveryCandidates({
  candidates,
  profile = null,
  existingBooks = [],
  seedBook = null,
  engine = 'gemini-with-fallback',
  settings = null,
  recencyPreference = 'modern',
  language = '',
  topic = '',
  seriesName = '',
  author = '',
}) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { ranked: [], engineUsed: engine };
  }

  // 1. Ensure vectors for library books (loved + read + wishlist + discarded) using the configured engine
  const libraryContextBooks = (existingBooks || []).filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st !== 'interested' || Boolean(b.discardedAt) || isBookLovedForProfile(b, profile?.id) || (getBookUserRating(b, profile?.id) ?? 0) >= 4;
  });

  const { vectorsByBookKey, engineUsed: libEngineUsed } = await ensureBookVectors({
    books: seedBook
      ? [seedBook, ...libraryContextBooks.filter((b) => b.id !== seedBook.id)]
      : libraryContextBooks,
    engine,
    settings,
  });

  const taste = computeTasteProfileVectors({
    books: libraryContextBooks,
    profile,
    vectorsByBookKey,
  });

  const seedVector = seedBook ? vectorsByBookKey.get(resolveVectorEntityKey(seedBook)) || null : null;

  // Build affinity sets for loved/wishlisted/high-rated series & authors
  /** @type {Set<string>} */
  const likedSeries = new Set();
  /** @type {Set<string>} */
  const likedAuthors = new Set();
  for (const b of existingBooks || []) {
    if (isBookDiscardedForProfile(b, profile?.id)) continue;
    const st = normalizeCollectionStatus(b.collectionStatus);
    const rating = getBookUserRating(b, profile?.id) ?? 0;
    if (isBookLovedForProfile(b, profile?.id) || rating >= 4 || st === 'wishlist') {
      const sName = String(getBookSeriesName(b) || extractSeriesNameFromTitle(b.title) || '').trim().toLowerCase();
      if (sName) likedSeries.add(sName);
      for (const a of b.authors || []) {
        const cleanA = String(a || '').trim().toLowerCase();
        if (cleanA && cleanA !== 'unknown author' && cleanA !== 'unknown') {
          likedAuthors.add(cleanA);
        }
      }
    }
  }
  const targetSeriesLower = String(
    seriesName || getBookSeriesName(seedBook) || (seedBook ? extractSeriesNameFromTitle(seedBook.title) : '') || ''
  )
    .trim()
    .toLowerCase();
  const targetAuthorLower = String(author || '').trim().toLowerCase();

  // 2. Embed candidate books on the fly in a single batch
  const candidateTexts = candidates.map((c) => buildBookEmbeddingText(c));
  const candEmbedResult = await embedTextsWithEngine({
    texts: candidateTexts,
    engine: /** @type {import('../../types/models.js').DiscoveryEmbeddingEngine} */ (
      libEngineUsed === 'local-tfidf' && engine === 'gemini-with-fallback'
        ? 'local-tfidf'
        : engine
    ),
    settings,
    taskType: 'SEMANTIC_SIMILARITY',
  });

  const favTopics = new Set((profile?.favoriteTopics || []).map((t) => t.toLowerCase().trim()));
  if (topic) favTopics.add(topic.toLowerCase().trim());

  const targetAge = typeof profile?.age === 'number' ? profile.age : null;
  const targetStage = seedBook?.readingStage || profile?.readingStage || 'picture-book';
  const targetLang = String(language || '').trim().toLowerCase();

  const scored = candidates.map((candidate, idx) => {
    const candVec = candEmbedResult.vectors[idx] || null;
    const posCos =
      candVec && taste.positiveVector ? cosineSimilarity(candVec, taste.positiveVector) : 0;
    const negCos =
      candVec && taste.negativeVector ? cosineSimilarity(candVec, taste.negativeVector) : 0;
    const seedCos = candVec && seedVector ? cosineSimilarity(candVec, seedVector) : 0;

    // Semantic similarity in normalized range [-35..+65]
    const semanticScore = Math.round((posCos * 42 + seedCos * 30 - negCos * 36) * 10) / 10;

    let score = semanticScore;
    /** @type {string[]} */
    const reasons = [];

    // Series continuation boost (missing books from a liked/wishlisted series)
    const candSeriesRaw = String(
      getBookSeriesName(candidate) || extractSeriesNameFromTitle(candidate.title) || ''
    ).trim();
    const candSeriesLower = candSeriesRaw.toLowerCase();
    const titleLower = String(candidate.title || '').toLowerCase();
    if (
      targetSeriesLower &&
      (candSeriesLower === targetSeriesLower || titleLower.includes(targetSeriesLower))
    ) {
      score += 26;
      reasons.push(`${seriesName || getBookSeriesName(seedBook) || candSeriesRaw} series`);
    } else if (candSeriesLower && likedSeries.has(candSeriesLower)) {
      score += 22;
      reasons.push(`${candSeriesRaw} series`);
    }

    if (seedBook && seedCos >= 0.25) {
      reasons.push(`Similar vibe to ${seedBook.title}`);
    } else if (posCos >= 0.22) {
      reasons.push('Matches your favorites');
    }

    // Age & reading stage alignment
    if (targetAge !== null && typeof candidate.ageMin === 'number') {
      const ageMax = typeof candidate.ageMax === 'number' ? candidate.ageMax : candidate.ageMin + 3;
      if (targetAge >= candidate.ageMin && targetAge <= ageMax) {
        score += 18;
        reasons.push(`Ages ${candidate.ageMin}–${ageMax}`);
      } else if (
        Math.min(Math.abs(targetAge - candidate.ageMin), Math.abs(targetAge - ageMax)) <= 1
      ) {
        score += 9;
      } else if (candidate.ageMin > targetAge + 4) {
        score -= 18;
      }
    }

    if (candidate.readingStage === targetStage) {
      score += 14;
    }

    // Language boost
    const candLangs = normalizeBookLanguageList(candidate.language);
    if (targetLang && targetLang !== 'english') {
      if (candLangs.includes(targetLang)) {
        score += 18;
        reasons.push(`${targetLang.charAt(0).toUpperCase()}${targetLang.slice(1)}`);
      }
    } else if (candLangs.length > 0 && !candLangs.every((l) => l === 'english')) {
      // Gently downrank non-English books in default English shelves unless household reads them
      score -= 6;
    }

    // Topic overlap & local keyword enrichment check
    const candTagSlugs = getBookTagSlugs(candidate);
    const candTags = new Set(
      candTagSlugs.length > 0
        ? candTagSlugs
        : inferLocalTopicTags({ title: candidate.title, summary: getBookSynopsis(candidate) }).map((t) =>
            t.toLowerCase()
          )
    );
    let matchedTopics = 0;
    for (const tag of candTags) {
      if (favTopics.has(tag)) matchedTopics += 1;
      if (taste.dislikedTags.has(tag)) score -= 10;
    }
    if (matchedTopics > 0) {
      score += Math.min(20, matchedTopics * 8);
    }

    // Author feedback (loved/wishlisted vs discarded)
    const candAuthorsLower = (candidate.authors || []).map((a) => String(a).trim().toLowerCase());
    if (candAuthorsLower.some((a) => taste.dislikedAuthors.has(a))) {
      score -= 30;
    } else if (targetAuthorLower && candAuthorsLower.some((a) => a === targetAuthorLower)) {
      score += 24;
      reasons.unshift(`By ${candidate.authors[0]}`);
    } else if (candAuthorsLower.some((a) => likedAuthors.has(a) || taste.lovedAuthors.has(a))) {
      score += 18;
      reasons.push(`By ${candidate.authors[0]}`);
    }

    // Negative contrast safeguard when candidate closely matches discarded books
    if (negCos >= 0.45 && posCos < negCos) {
      score -= 18;
    }

    // Recency & edition popularity bonuses
    const year = candidate.publishedYear;
    if (typeof year === 'number' && year > 0) {
      if (recencyPreference !== 'include-classics') {
        if (year >= 2015) score += 12;
        else if (year >= 2000) score += 8;
        else if (year >= 1985) score += 4;
      }
    }
    if (typeof candidate.editionCount === 'number' && candidate.editionCount >= 10) {
      score += 7;
    }

    // Metadata richness & cover quality
    if (candidate.coverUrl) score += 10;
    if (cleanBookDescription(getBookSynopsis(candidate)).length >= 40) score += 6;
    if (typeof candidate.averageRating === 'number' && candidate.averageRating >= 4.0) score += 6;
    if (candidate.isbn13) score += 3;

    if (reasons.length === 0) {
      if (typeof year === 'number' && year >= 2005) {
        reasons.push(`Published ${year}`);
      } else if (candTagSlugs[0]) {
        reasons.push(candTagSlugs[0].replace(/-/g, ' '));
      } else {
        reasons.push('Discovery pick');
      }
    }

    return {
      candidate,
      score: Math.round(score * 10) / 10,
      semanticScore,
      matchReasons: reasons.slice(0, 2),
    };
  });

  scored.sort((a, b) => b.score - a.score || (b.candidate.coverUrl ? 1 : 0) - (a.candidate.coverUrl ? 1 : 0));

  return {
    ranked: scored,
    engineUsed: candEmbedResult.engineUsed || libEngineUsed,
  };
}

/**
 * Convenience end-to-end Two-Stage Discovery Pipeline:
 * Stage 1 (Expand + Fetch Pool) -> Stage 2 (Embed + Taste Contrast Rerank).
 *
 * @param {{
 *   intent: string,
 *   topic?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   existingBooks?: import('../../types/models.js').Book[],
 *   catalogRecords?: import('../../types/models.js').CatalogBookRecord[],
 *   catalogService: any,
 *   settings?: import('../../types/models.js').AppSettings | null,
 *   candidatePoolSize?: number,
 *   page?: number,
 *   language?: string,
 *   seriesName?: string,
 *   author?: string,
 *   limit?: number,
 *   signal?: AbortSignal
 * }} params
 */
export async function runTwoStageDiscoveryPipeline({
  intent,
  topic = '',
  seedBook = null,
  profile = null,
  existingBooks = [],
  catalogRecords = [],
  catalogService,
  settings = null,
  candidatePoolSize,
  page = 1,
  language = '',
  seriesName = '',
  author = '',
  limit = 16,
  signal,
}) {
  const ds = settings?.discoverySettings;
  const poolSize = candidatePoolSize || ds?.candidatePoolSize || 60;
  const recencyPreference = ds?.recencyPreference || 'modern';
  const engine = ds?.embeddingEngine || 'gemini-with-fallback';

  const expansion = await expandDiscoveryQueries({
    intent,
    topic,
    seedBook,
    profile,
    books: existingBooks,
    language,
    seriesName,
    author,
    recencyPreference,
    settings,
  });

  const fetched = await fetchDiscoveryCandidatePool({
    queries: expansion.queries,
    subjects: expansion.subjects,
    catalogService,
    settings,
    profile,
    existingBooks,
    candidatePoolSize: poolSize,
    page,
    recencyPreference,
    language,
    avoidTerms: expansion.avoidTerms,
    signal,
  });

  let candidatesToRerank = [...fetched.candidates];
  /** @type {Map<string, any>} */
  const catalogReasonsByKey = new Map();

  const seenPoolKeys = new Set();
  for (const fc of candidatesToRerank) {
    if (fc.isbn13) seenPoolKeys.add(`isbn:${fc.isbn13}`);
    seenPoolKeys.add(
      `ta:${String(fc.title || '').toLowerCase()}::${String(fc.authors?.[0] || '').toLowerCase()}`
    );
  }

  // Merge local canonical catalog (`catalog.json`) picks before semantic rerank
  if (page === 1 && Array.isArray(catalogRecords) && catalogRecords.length > 0) {
    const catalogRanked = rankCatalogRecordsForShelf({
      catalogRecords,
      books: existingBooks,
      profile,
      intent,
      topic,
      seedBook,
      seriesName,
      author,
      language,
      recencyPreference,
      limit: Math.min(24, Math.max(12, limit * 2)),
    });
    for (const item of catalogRanked) {
      const isbnKey = item.candidate.isbn13 ? `isbn:${item.candidate.isbn13}` : '';
      const taKey = `ta:${String(item.candidate.title || '').toLowerCase()}::${String(item.candidate.authors?.[0] || '').toLowerCase()}`;
      catalogReasonsByKey.set(item.candidate.candidateKey, item);
      if ((isbnKey && seenPoolKeys.has(isbnKey)) || seenPoolKeys.has(taKey)) continue;
      if (isbnKey) seenPoolKeys.add(isbnKey);
      seenPoolKeys.add(taKey);
      candidatesToRerank.push(item.candidate);
    }
  }

  const reranked = await rerankDiscoveryCandidates({
    candidates: candidatesToRerank,
    profile,
    existingBooks,
    seedBook,
    engine,
    settings,
    recencyPreference,
    language,
    topic,
    seriesName,
    author,
  });

  const mergedItems = reranked.ranked
    .map((item) => {
      const catalogMeta = catalogReasonsByKey.get(item.candidate.candidateKey);
      const isCurated =
        Boolean(catalogMeta) || item.candidate.sources?.[0]?.provider === 'canonical-catalog';
      if (!isCurated) return item;
      const mergedReasons = Array.from(
        new Set([...(item.matchReasons || []), ...(catalogMeta?.matchReasons || ['Bunko Catalog'])])
      ).slice(0, 3);
      return {
        ...item,
        score: Math.round((item.score + 6) * 10) / 10,
        matchReasons: mergedReasons,
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    items: mergedItems.slice(0, limit),
    allFetchedCandidates: fetched.candidates,
    rawFetchedCount: fetched.rawFetchedCount,
    queriesUsed: expansion.queries,
    rationale: expansion.rationale,
    usedFlash: expansion.usedFlash,
    engineUsed: reranked.engineUsed,
    providerErrors: fetched.providerErrors,
  };
}

const BEDTIME_MATCH_REGEX = /\b(bedtime|sleep|goodnight|moon|lullaby|nap|night)\b/i;

/**
 * WeakMap caching normalized per-record metadata for `rankCatalogRecordsForShelf` so scoring
 * multiple Home discovery shelves across 1,790+ catalog items avoids repeated regex/string work.
 * @type {WeakMap<import('../../types/models.js').CatalogBookRecord, {
 *   isNoise: boolean,
 *   normT: string,
 *   normA: string,
 *   langs: string[],
 *   seriesLower: string,
 *   titleLower: string,
 *   authorsLower: string[],
 *   subjectBlob: string,
 *   bedtimeTextMatch: boolean
 * }>}
 */
const discoveryRecordPrepCache = new WeakMap();

/**
 * @param {import('../../types/models.js').CatalogBookRecord} rec
 */
function getPreppedDiscoveryRecord(rec) {
  let cached = discoveryRecordPrepCache.get(rec);
  if (cached) return cached;

  const isNoise = NON_CHILDREN_NOISE_REGEX.test(
    `${rec.title} ${(rec.subjects || []).join(' ')} ${rec.description || ''}`
  );
  const titleLower = rec.title.toLowerCase();
  const normT = titleLower.replace(/[^a-z0-9]/g, '');
  const normA = String(rec.authors?.[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const langs = normalizeBookLanguageList(rec.language);
  const seriesLower = String(rec.series_name || extractSeriesNameFromTitle(rec.title) || '')
    .trim()
    .toLowerCase();
  const authorsLower = (rec.authors || []).map((a) => String(a || '').trim().toLowerCase());
  const subjectBlob = `${titleLower} ${(rec.subjects || []).join(' ').toLowerCase()} ${(rec.tags || []).join(' ')}`;
  const bedtimeTextMatch = BEDTIME_MATCH_REGEX.test(`${rec.title} ${rec.description || ''}`);

  cached = {
    isNoise,
    normT,
    normA,
    langs,
    seriesLower,
    titleLower,
    authorsLower,
    subjectBlob,
    bedtimeTextMatch,
  };
  discoveryRecordPrepCache.set(rec, cached);
  return cached;
}

/**
 * Ranks unowned canonical `catalog_books` records directly for a Home discovery shelf
 * so offline / zero-API / fast Home loads stay populated and tailored to the active reader.
 *
 * @param {{
 *   catalogRecords?: import('../../types/models.js').CatalogBookRecord[],
 *   books?: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   intent?: string,
 *   topic?: string,
 *   language?: string,
 *   seriesName?: string,
 *   author?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   limit?: number
 * }} params
 */
export function rankCatalogRecordsForShelf({
  catalogRecords = [],
  books = [],
  profile = null,
  intent = 'profile',
  topic = '',
  language = '',
  seriesName = '',
  author = '',
  seedBook = null,
  limit = 12,
}) {
  if (!Array.isArray(catalogRecords) || catalogRecords.length === 0) return [];

  /** @type {Set<string>} */
  const blockedKeys = new Set();
  /** @type {Set<string>} */
  const lovedAuthors = new Set();
  /** @type {Set<string>} */
  const dislikedAuthors = new Set();
  /** @type {Set<string>} */
  const dislikedTags = new Set();

  for (const b of books || []) {
    if (!b) continue;
    const st = normalizeCollectionStatus(b.collectionStatus);
    const isDiscarded = isBookDiscardedForProfile(b, profile?.id);
    if (st === 'owned' || st === 'library' || st === 'wishlist' || isDiscarded) {
      if (b.book_key) blockedKeys.add(`bk:${b.book_key}`);
      if (b.isbn13) blockedKeys.add(`isbn:${b.isbn13}`);
      if (b.isbn10) blockedKeys.add(`isbn10:${b.isbn10}`);
      const normT = String(b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const normA = String(b.authors?.[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normT) blockedKeys.add(`ta:${normT}|${normA}`);
    }
    if (isDiscarded) {
      for (const a of b.authors || []) {
        const cleanA = String(a || '').trim().toLowerCase();
        if (cleanA && cleanA !== 'unknown author') dislikedAuthors.add(cleanA);
      }
      for (const t of getBookTagSlugs(b)) {
        if (t) dislikedTags.add(t);
      }
    } else if (isBookLovedForProfile(b, profile?.id) || (getBookUserRating(b, profile?.id) ?? 0) >= 4) {
      for (const a of b.authors || []) {
        const cleanA = String(a || '').trim().toLowerCase();
        if (cleanA && cleanA !== 'unknown author') lovedAuthors.add(cleanA);
      }
    }
  }

  /** @type {Map<string, { score?: number, reason?: string }>} */
  const seedNeighborMap = new Map();
  if (Array.isArray(seedBook?.neighbors)) {
    for (const nb of seedBook.neighbors) {
      if (nb?.book_key) seedNeighborMap.set(nb.book_key, nb);
      if (nb?.id) seedNeighborMap.set(nb.id, nb);
    }
  }

  const targetAge = typeof profile?.age === 'number' ? profile.age : null;
  const targetStage = seedBook?.readingStage || profile?.readingStage || 'picture-book';
  const targetLang = String(language || '').trim().toLowerCase();
  const targetSeriesLower = String(
    seriesName || getBookSeriesName(seedBook) || (seedBook ? extractSeriesNameFromTitle(seedBook.title) : '') || ''
  )
    .trim()
    .toLowerCase();
  const targetAuthorLower = String(author || '').trim().toLowerCase();
  const targetTopicLower = String(topic || '').trim().toLowerCase().replace(/\s+/g, '-');
  const topicWords = String(topic || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const favTopics = new Set((profile?.favoriteTopics || []).map((t) => String(t).toLowerCase().trim()));
  if (targetTopicLower) favTopics.add(targetTopicLower);
  const seedTags = new Set(getBookTagSlugs(seedBook));
  const seedAuthors = new Set(
    (seedBook?.authors || []).map((a) => String(a || '').trim().toLowerCase()).filter(Boolean)
  );

  /** @type {Array<{ record: import('../../types/models.js').CatalogBookRecord, score: number, semanticScore: number, matchReasons: string[] }>} */
  const scored = [];

  for (const rec of catalogRecords) {
    if (!rec || !rec.title) continue;

    if (
      (rec.book_key && blockedKeys.has(`bk:${rec.book_key}`)) ||
      (rec.isbn_13 && blockedKeys.has(`isbn:${rec.isbn_13}`)) ||
      (rec.isbn_10 && blockedKeys.has(`isbn10:${rec.isbn_10}`))
    ) {
      continue;
    }

    const prep = getPreppedDiscoveryRecord(rec);
    if (prep.isNoise) continue;
    if (prep.normT && blockedKeys.has(`ta:${prep.normT}|${prep.normA}`)) continue;

    const recLangs = prep.langs;
    if (targetLang && targetLang !== 'english' && !recLangs.includes(targetLang)) {
      continue;
    }

    const recSeriesLower = prep.seriesLower;
    const recTitleLower = prep.titleLower;
    const recAuthorsLower = prep.authorsLower;

    if (intent === 'series' && targetSeriesLower) {
      if (recSeriesLower !== targetSeriesLower && !recTitleLower.includes(targetSeriesLower)) {
        continue;
      }
    }
    if (intent === 'author' && targetAuthorLower) {
      if (!recAuthorsLower.some((a) => a === targetAuthorLower)) {
        continue;
      }
    }

    let score = 0;
    let semanticScore = 0;
    /** @type {string[]} */
    const reasons = [];

    const neighborHit =
      (rec.book_key ? seedNeighborMap.get(rec.book_key) : undefined) ||
      (rec.isbn_13 ? seedNeighborMap.get(rec.isbn_13) : undefined) ||
      seedNeighborMap.get(rec.id);
    if (neighborHit) {
      const nbBoost =
        typeof neighborHit.score === 'number' && Number.isFinite(neighborHit.score)
          ? Math.max(12, Math.round(neighborHit.score * 36))
          : 28;
      score += nbBoost;
      semanticScore += nbBoost;
      if (neighborHit.reason) reasons.push(neighborHit.reason);
    }

    if (targetSeriesLower && (recSeriesLower === targetSeriesLower || recTitleLower.includes(targetSeriesLower))) {
      score += 36;
      reasons.push(`${rec.series_name || seriesName || 'Same'} series`);
    }

    if (targetAuthorLower && recAuthorsLower.some((a) => a === targetAuthorLower)) {
      score += 34;
      reasons.push(`By ${rec.authors[0]}`);
    } else if (seedBook && recAuthorsLower.some((a) => seedAuthors.has(a))) {
      score += 24;
      reasons.push(`By ${rec.authors[0]}`);
    } else if (recAuthorsLower.some((a) => lovedAuthors.has(a))) {
      score += 18;
      reasons.push(`By ${rec.authors[0]}`);
    }

    if (recAuthorsLower.some((a) => dislikedAuthors.has(a))) {
      score -= 30;
    }

    if (intent === 'bedtime') {
      const bedtimeMatch =
        (rec.tags || []).some((t) => t === 'bedtime' || t === 'sleep' || t === 'calm') ||
        prep.bedtimeTextMatch;
      if (!bedtimeMatch) continue;
      score += 26;
      reasons.push('Bedtime pick');
    }

    if (targetAge !== null && typeof rec.age_min === 'number') {
      const ageMax = typeof rec.age_max === 'number' ? rec.age_max : rec.age_min + 3;
      if (targetAge >= rec.age_min && targetAge <= ageMax) {
        score += 16;
        reasons.push(`Ages ${rec.age_min}–${ageMax}`);
      } else if (rec.age_min > targetAge + 4) {
        score -= 18;
      }
    }

    if (rec.reading_stage === targetStage) {
      score += 12;
    }

    if (targetLang && targetLang !== 'english' && recLangs.includes(targetLang)) {
      score += 22;
      reasons.push(`${targetLang.charAt(0).toUpperCase()}${targetLang.slice(1)}`);
    } else if (!targetLang && recLangs.length > 0 && !recLangs.every((l) => l === 'english')) {
      score -= 6;
    }

    const recTags = rec.tags || [];
    const subjectBlob = prep.subjectBlob;
    let matchedTopics = 0;
    let seedOverlap = 0;
    for (const tag of recTags) {
      if (favTopics.has(tag)) matchedTopics += 1;
      if (seedTags.has(tag)) seedOverlap += 1;
      if (dislikedTags.has(tag)) score -= 10;
    }
    if (matchedTopics > 0) {
      score += Math.min(24, matchedTopics * 9);
      semanticScore += Math.min(20, matchedTopics * 8);
    }
    if (seedOverlap > 0) {
      score += Math.min(20, seedOverlap * 8);
      semanticScore += Math.min(18, seedOverlap * 7);
    }
    if (topicWords.length > 0) {
      const wordHits = topicWords.filter((w) => subjectBlob.includes(w)).length;
      if (wordHits > 0) {
        score += Math.min(18, wordHits * 7);
        if (reasons.length === 0 && topic) reasons.push(topic);
      }
    }

    if (intent === 'topic' || intent === 'seasonal') {
      if (matchedTopics === 0 && !topicWords.some((w) => subjectBlob.includes(w))) {
        continue;
      }
    }

    if (intent === 'similar' && seedBook) {
      if (!neighborHit && seedOverlap === 0 && !recAuthorsLower.some((a) => seedAuthors.has(a)) && !(targetSeriesLower && recSeriesLower === targetSeriesLower)) {
        continue;
      }
      if (reasons.length === 0) reasons.push(`Similar to ${seedBook.title}`);
    }

    if (rec.cover_url) score += 9;
    if (rec.description && rec.description.length >= 40) score += 5;
    if (typeof rec.average_rating === 'number' && rec.average_rating >= 4.0) score += 5;

    if (score <= 0) continue;

    if (reasons.length === 0) {
      if (rec.tags?.[0]) reasons.push(rec.tags[0].replace(/-/g, ' '));
      else reasons.push('Bunko Catalog');
    }

    scored.push({
      record: rec,
      score: Math.round(score * 10) / 10,
      semanticScore: Math.round(semanticScore * 10) / 10,
      matchReasons: reasons.slice(0, 2),
    });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (b.record.cover_url ? 1 : 0) - (a.record.cover_url ? 1 : 0) ||
      a.record.title.localeCompare(b.record.title)
  );

  return scored.slice(0, Math.max(1, limit)).map((entry) => ({
    candidate: catalogBookRecordToCandidate(entry.record),
    score: entry.score,
    semanticScore: entry.semanticScore,
    matchReasons: entry.matchReasons,
    savedBook: null,
  }));
}

/**
 * Converts a stored Suggestion `Book` record back into a `BookCandidate`-shaped object
 * for Home discovery carousels & FoundBookSheet display without redundant external API calls.
 * @param {import('../../types/models.js').Book} book
 * @returns {import('../catalog/normalizer.js').BookCandidate}
 */
function savedBookToCandidate(book) {
  const primarySrc = (book.sources || [])[0];
  const synopsis = getBookSynopsis(book);
  const subjects = getBookSubjects(book);
  return {
    candidateKey:
      (primarySrc?.provider && primarySrc?.externalId
        ? `${primarySrc.provider}:${primarySrc.externalId}`
        : '') ||
      (book.isbn13 ? `isbn:${book.isbn13}` : `book:${book.id}`),
    isbn13: book.isbn13 || '',
    ...(book.isbn10 ? { isbn10: book.isbn10 } : {}),
    ...(book.openLibraryWorkKey ? { openLibraryWorkKey: book.openLibraryWorkKey } : {}),
    ...(book.wikidataQid ? { wikidataQid: book.wikidataQid } : {}),
    title: book.title,
    ...(book.subtitle ? { subtitle: book.subtitle } : {}),
    authors: book.authors || ['Unknown Author'],
    ...(book.publishedYear ? { publishedYear: book.publishedYear } : {}),
    ...(book.pageCount ? { pageCount: book.pageCount } : {}),
    format: book.format || 'hardcover',
    ...(book.targetAgeRange ? { targetAgeRange: book.targetAgeRange } : {}),
    ...(typeof book.ageMin === 'number' ? { ageMin: book.ageMin } : {}),
    ...(typeof book.ageMax === 'number' ? { ageMax: book.ageMax } : {}),
    readingStage: book.readingStage || 'picture-book',
    ...(book.readingLevelHint ? { readingLevelHint: book.readingLevelHint } : {}),
    ...(book.series ? { series: book.series } : {}),
    subjects,
    tags: normalizeBookTags(book.tags),
    collectionStatus: 'interested',
    condition: book.condition || 'good',
    loved: isBookLovedForProfile(book, undefined),
    owners: book.owners || ['shared'],
    ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(book.language ? { language: book.language } : {}),
    ...(book.publisher ? { publisher: book.publisher } : {}),
    ...(typeof book.averageRating === 'number' ? { averageRating: book.averageRating } : {}),
    ...(typeof book.ratingsCount === 'number' ? { ratingsCount: book.ratingsCount } : {}),
    ...(book.averageRatingProvider ? { averageRatingProvider: book.averageRatingProvider } : {}),
    ...(book.previewLink ? { previewLink: book.previewLink } : {}),
    ...(typeof book.editionCount === 'number' ? { editionCount: book.editionCount } : {}),
    ...(book.discoveryQuery ? { discoveryQuery: book.discoveryQuery } : {}),
    ...(book.discoveryShelfKey ? { discoveryShelfKey: book.discoveryShelfKey } : {}),
    spineColor: book.spineColor || 'teal',
    sources: book.sources || [],
  };
}

/**
 * Ranks unreviewed `interested` (Suggestions) books already saved locally for a specific
 * Home discovery shelf so revisiting Home or switching readers reuses stored unreviewed books
 * before spending external API / LLM quota.
 *
 * @param {{
 *   books: import('../../types/models.js').Book[],
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   shelfKey?: string,
 *   intent?: string,
 *   topic?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   seriesName?: string,
 *   author?: string,
 *   language?: string,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   limit?: number
 * }} params
 */
export function rankStoredSuggestionsForShelf({
  books = [],
  profile = null,
  shelfKey = '',
  intent = 'profile',
  topic = '',
  seedBook = null,
  seriesName = '',
  author = '',
  language = '',
  recencyPreference = 'modern',
  limit = 12,
}) {
  const nonSuggestionBooks = (books || []).filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st !== 'interested' || Boolean(b.discardedAt) || isBookLovedForProfile(b, profile?.id);
  });
  const ownedOrWishlistBooks = (books || []).filter((b) => {
    const st = normalizeCollectionStatus(b.collectionStatus);
    return st === 'owned' || st === 'library' || st === 'wishlist';
  });

  const pool = (books || []).filter((b) => {
    if (normalizeCollectionStatus(b.collectionStatus) !== 'interested') return false;
    if (isBookDiscardedForProfile(b, profile?.id)) return false;
    const cand = savedBookToCandidate(b);
    const libMatch = matchCandidateInLibrary(cand, ownedOrWishlistBooks, profile?.id);
    if (libMatch.alreadyInLibrary) return false;
    if (NON_CHILDREN_NOISE_REGEX.test(`${b.title} ${getBookSynopsis(b)}`)) return false;
    if (
      recencyPreference === 'modern' &&
      typeof b.publishedYear === 'number' &&
      b.publishedYear > 0 &&
      b.publishedYear < 1975 &&
      (b.editionCount || 0) < 12
    ) {
      return false;
    }
    return true;
  });

  if (pool.length === 0) {
    return { items: [], totalAvailable: 0 };
  }

  const allDocs = [
    ...nonSuggestionBooks,
    ...(seedBook ? [seedBook] : []),
    ...pool,
  ];
  const vectors = embedTextsLocal(allDocs.map((d) => buildBookEmbeddingText(d)));
  /** @type {Map<string, number[]>} */
  const vectorsByBookKey = new Map();
  allDocs.forEach((doc, idx) => {
    const k = resolveVectorEntityKey(doc);
    if (k && vectors[idx]) vectorsByBookKey.set(k, vectors[idx]);
  });

  const taste = computeTasteProfileVectors({
    books: nonSuggestionBooks,
    profile,
    vectorsByBookKey,
  });
  const seedVec = seedBook ? vectorsByBookKey.get(resolveVectorEntityKey(seedBook)) || null : null;

  const targetSeriesLower = String(
    seriesName || getBookSeriesName(seedBook) || (seedBook ? extractSeriesNameFromTitle(seedBook.title) : '') || ''
  )
    .trim()
    .toLowerCase();
  const targetAuthorLower = String(author || '').trim().toLowerCase();
  const targetTopicLower = String(topic || '').trim().toLowerCase();
  const targetLang = String(language || '').trim().toLowerCase();
  const targetAge = typeof profile?.age === 'number' ? profile.age : null;
  const targetStage = seedBook?.readingStage || profile?.readingStage || 'picture-book';
  const favTopics = new Set((profile?.favoriteTopics || []).map((t) => String(t).toLowerCase().trim()));
  if (targetTopicLower) favTopics.add(targetTopicLower);

  const scored = pool.map((book) => {
    const vec = vectorsByBookKey.get(resolveVectorEntityKey(book)) || null;
    const posCos = vec && taste.positiveVector ? cosineSimilarity(vec, taste.positiveVector) : 0;
    const negCos = vec && taste.negativeVector ? cosineSimilarity(vec, taste.negativeVector) : 0;
    const seedCos = vec && seedVec ? cosineSimilarity(vec, seedVec) : 0;

    const semanticScore = Math.round((posCos * 42 + seedCos * 30 - negCos * 36) * 10) / 10;
    let score = semanticScore;
    /** @type {string[]} */
    const reasons = [];

    if (shelfKey && book.discoveryShelfKey === shelfKey) {
      score += 10;
    }

    const candSeriesRaw = String(
      getBookSeriesName(book) || extractSeriesNameFromTitle(book.title) || ''
    ).trim();
    const candSeriesLower = candSeriesRaw.toLowerCase();
    const titleLower = String(book.title || '').toLowerCase();
    const bookAuthorsLower = (book.authors || []).map((a) => String(a).trim().toLowerCase());

    if (
      intent === 'series' &&
      targetSeriesLower &&
      (candSeriesLower === targetSeriesLower || titleLower.includes(targetSeriesLower))
    ) {
      score += 36;
      reasons.push(`${candSeriesRaw || seriesName} series`);
    } else if (intent === 'series' && targetSeriesLower) {
      score -= 12;
    }

    if (
      intent === 'author' &&
      targetAuthorLower &&
      bookAuthorsLower.some((a) => a === targetAuthorLower)
    ) {
      score += 34;
      reasons.push(`By ${book.authors[0]}`);
    } else if (intent === 'author' && targetAuthorLower) {
      score -= 12;
    }

    if (intent === 'bedtime') {
      const bookSlugSet = new Set(getBookTagSlugs(book));
      const isBedtime =
        bookSlugSet.has('bedtime') ||
        bookSlugSet.has('sleep') ||
        bookSlugSet.has('calm') ||
        /\b(bedtime|sleep|goodnight|moon|lullaby|night)\b/i.test(`${book.title} ${getBookSynopsis(book)}`);
      if (isBedtime) {
        score += 24;
        reasons.push('Bedtime pick');
      } else {
        score -= 8;
      }
    }

    if (targetAge !== null && typeof book.ageMin === 'number') {
      const ageMax = typeof book.ageMax === 'number' ? book.ageMax : book.ageMin + 3;
      if (targetAge >= book.ageMin && targetAge <= ageMax) {
        score += 16;
        reasons.push(`Ages ${book.ageMin}–${ageMax}`);
      } else if (book.ageMin > targetAge + 4) {
        score -= 18;
      }
    }

    if (book.readingStage === targetStage) {
      score += 12;
    }

    const bookLangs = normalizeBookLanguageList(book.language);
    if (targetLang && targetLang !== 'english') {
      if (bookLangs.includes(targetLang)) {
        score += 22;
        reasons.push(`${targetLang.charAt(0).toUpperCase()}${targetLang.slice(1)}`);
      } else {
        score -= 15;
      }
    }

    const bookTags = new Set(getBookTagSlugs(book));
    let matchedTopics = 0;
    for (const tag of bookTags) {
      if (favTopics.has(tag)) matchedTopics += 1;
      if (taste.dislikedTags.has(tag)) score -= 10;
    }
    if (matchedTopics > 0) {
      score += Math.min(20, matchedTopics * 8);
    }
    if (targetTopicLower && bookTags.has(targetTopicLower)) {
      score += 14;
      reasons.push(targetTopicLower.replace(/-/g, ' '));
    }

    if (bookAuthorsLower.some((a) => taste.dislikedAuthors.has(a))) {
      score -= 30;
    } else if (bookAuthorsLower.some((a) => taste.lovedAuthors.has(a))) {
      score += 14;
      reasons.push(`By ${book.authors[0]}`);
    }

    if (book.coverUrl) score += 8;
    if (cleanBookDescription(getBookSynopsis(book)).length >= 40) score += 5;

    if (reasons.length === 0) {
      if (seedBook && seedCos >= 0.2) {
        reasons.push(`Similar to ${seedBook.title}`);
      } else if (posCos >= 0.18) {
        reasons.push('Matches your taste');
      } else {
        reasons.push('Discovery pick');
      }
    }

    return {
      candidate: savedBookToCandidate(book),
      savedBook: book,
      score: Math.round(score * 10) / 10,
      semanticScore,
      matchReasons: reasons.slice(0, 2),
    };
  });

  // For highly specific shelves (series/author/language), only keep actual relevant hits
  const filtered = scored.filter((item) => {
    if (intent === 'series' && targetSeriesLower) {
      const s = String(getBookSeriesName(item.savedBook) || extractSeriesNameFromTitle(item.savedBook.title) || '').toLowerCase();
      return s === targetSeriesLower || item.savedBook.title.toLowerCase().includes(targetSeriesLower);
    }
    if (intent === 'author' && targetAuthorLower) {
      return (item.savedBook.authors || []).some((a) => String(a).trim().toLowerCase() === targetAuthorLower);
    }
    if (targetLang && targetLang !== 'english') {
      return normalizeBookLanguageList(item.savedBook.language).includes(targetLang);
    }
    return true;
  });

  filtered.sort((a, b) => b.score - a.score);

  return {
    items: filtered.slice(0, limit),
    totalAvailable: filtered.length,
  };
}
