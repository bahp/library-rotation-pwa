/**
 * @fileoverview Pure Offline Re-Tagger operating on the two-tier IndexedDB architecture
 * (`books` core store + `book_payloads` untouched raw archive store).
 * Re-extracts deterministic metadata from stored Open Library, Wikidata, Wikipedia,
 * and Google Books JSON payloads and re-runs the hardened local rule-based tagger across
 * the library without making any network requests — while always preserving `manual` and `gemini` tags.
 */

import {
  getBookSubjects,
  getBookSynopsis,
  humanizeTagSlug,
  mergeStructuredBookTags,
  normalizeBookSeries,
  normalizeBookSubjectList,
  normalizeBookTags,
  normalizeOpenLibraryWorkKey,
  normalizeWikidataQid,
  syncTargetAgeRange,
} from '../../types/models.js';
import {
  cleanBookDescription,
  extractMetadataFromOpenLibraryPayload,
  normalizeGoogleBooksItem,
} from '../catalog/normalizer.js';
import {
  extractMetadataFromWikidataPayload,
  extractMetadataFromWikipediaPayload,
} from '../catalog/providers/wikidata-wikipedia-provider.js';
import { enrichBookWithLocalRules, sanitizeTagList } from './rule-tagger.js';

/**
 * Recomputes deterministic provider & rule-based tags (plus series/subjects/workKey/qid/synopsis
 * when missing or updated from raw JSON) purely offline from an archived `BookPayloadArchive`.
 * Preserves all `manual` and `gemini` tags cleanly!
 *
 * @param {import('../../types/models.js').Book} book
 * @param {import('../../types/models.js').BookPayloadArchive | null | undefined} payloadArchive
 * @param {import('../../types/models.js').TaggingRulesConfig | null | undefined} [taggingRules]
 * @param {{ autoInferAgeRange?: boolean, maxTags?: number }} [options]
 * @returns {{
 *   updatedBook: import('../../types/models.js').Book,
 *   addedCount: number,
 *   removedRuleCount: number,
 *   sourcesRecomputed: string[]
 * }}
 */
export function recomputeBookFromPayloads(book, payloadArchive, taggingRules, options = {}) {
  const maxTags = options.maxTags || 14;
  const currentTags = normalizeBookTags(book.tags, { defaultSource: 'manual', maxTags: 30 });

  // 1. Preserve authoritative human & Gemini tags verbatim
  const preservedTags = currentTags.filter(
    (t) => t.source === 'manual' || t.source === 'gemini'
  );

  // Also restore any cached Gemini tags inside payloadArchive if the book lost them
  /** @type {import('../../types/models.js').BookTag[]} */
  const archivedGeminiTags = [];
  if (payloadArchive?.gemini?.latestPromptVersion) {
    const entry = payloadArchive.gemini.byPromptVersion?.[payloadArchive.gemini.latestPromptVersion];
    const cachedList = entry?.payload?.tags;
    if (Array.isArray(cachedList)) {
      for (const slug of sanitizeTagList(cachedList, 8)) {
        archivedGeminiTags.push({
          slug,
          label: humanizeTagSlug(slug),
          source: 'gemini',
          detail: `gemini:${entry.promptVersion}`,
          confidence: 'high',
        });
      }
    }
  }

  /** @type {string[]} */
  const sourcesRecomputed = ['rule'];
  let nextWorkKey = normalizeOpenLibraryWorkKey(book.openLibraryWorkKey);
  let nextQid = normalizeWikidataQid(book.wikidataQid);
  let nextSeries = normalizeBookSeries(book.series);
  let nextSynopsis = getBookSynopsis(book);
  /** @type {string[]} */
  let collectedSubjects = [...getBookSubjects(book)];
  let nextTargetAgeRange = book.targetAgeRange;
  let nextAgeMin = book.ageMin;
  let nextAgeMax = book.ageMax;

  /** @type {import('../../types/models.js').BookTag[]} */
  let deterministicProviderTags = [];

  // 2. Re-extract from archived Google Books payload if present
  if (payloadArchive?.googleBooks?.volume) {
    sourcesRecomputed.push('google-books');
    const gbCandidate = normalizeGoogleBooksItem(payloadArchive.googleBooks.volume, {
      autoInferAgeRange: Boolean(options.autoInferAgeRange),
    });
    if (gbCandidate) {
      collectedSubjects = [...collectedSubjects, ...(gbCandidate.subjects || [])];
      if (!nextSynopsis && gbCandidate.synopsis) nextSynopsis = gbCandidate.synopsis;
      if (!nextSeries && gbCandidate.series) nextSeries = gbCandidate.series;
    }
  }

  // 3. Re-extract from archived Open Library payload if present
  if (payloadArchive?.openLibrary) {
    sourcesRecomputed.push('open-library');
    const olMeta = extractMetadataFromOpenLibraryPayload(payloadArchive.openLibrary);
    if (olMeta.openLibraryWorkKey) nextWorkKey = olMeta.openLibraryWorkKey;
    if (olMeta.subjects.length) collectedSubjects = [...collectedSubjects, ...olMeta.subjects];
    if (olMeta.series && (!nextSeries || (olMeta.series.number !== undefined && nextSeries.number === undefined))) {
      nextSeries = olMeta.series;
    }
    if (olMeta.synopsis && olMeta.synopsis.length > nextSynopsis.length) {
      nextSynopsis = olMeta.synopsis;
    }
    deterministicProviderTags = mergeStructuredBookTags(
      deterministicProviderTags,
      olMeta.tags.filter((t) => t.source === 'openlibrary'),
      { maxTags: 16 }
    );
  }

  // 4. Re-extract from archived Wikipedia & Wikidata payloads if present
  if (payloadArchive?.wikidata) {
    sourcesRecomputed.push('wikidata');
    const wdMeta = extractMetadataFromWikidataPayload(payloadArchive.wikidata);
    if (wdMeta.wikidataQid) nextQid = wdMeta.wikidataQid;
    if (wdMeta.subjects.length) collectedSubjects = [...collectedSubjects, ...wdMeta.subjects];
    if (wdMeta.series && (!nextSeries || wdMeta.series.number !== undefined)) {
      nextSeries = wdMeta.series;
    }
    if (!nextTargetAgeRange && wdMeta.targetAgeRange) {
      nextTargetAgeRange = wdMeta.targetAgeRange;
      nextAgeMin = wdMeta.targetAgeRange.min;
      nextAgeMax = wdMeta.targetAgeRange.max;
    }
    deterministicProviderTags = mergeStructuredBookTags(deterministicProviderTags, wdMeta.tags, {
      maxTags: 16,
    });
  }

  if (payloadArchive?.wikipedia) {
    sourcesRecomputed.push('wikipedia');
    const wpMeta = extractMetadataFromWikipediaPayload(payloadArchive.wikipedia);
    if (!nextQid && wpMeta.wikidataQid) nextQid = wpMeta.wikidataQid;
    if (wpMeta.synopsis && (!nextSynopsis || nextSynopsis.length < 140)) {
      nextSynopsis = cleanBookDescription(wpMeta.synopsis);
    }
    if (!nextSeries && wpMeta.series) nextSeries = wpMeta.series;
    if (!nextTargetAgeRange && wpMeta.targetAgeRange) {
      nextTargetAgeRange = wpMeta.targetAgeRange;
      nextAgeMin = wpMeta.targetAgeRange.min;
      nextAgeMax = wpMeta.targetAgeRange.max;
    }
    deterministicProviderTags = mergeStructuredBookTags(deterministicProviderTags, wpMeta.tags, {
      maxTags: 16,
    });
  }

  const normalizedSubjects = normalizeBookSubjectList(collectedSubjects, 16);

  // 5. Re-evaluate hardened local rule-based tagger across cleaned channels
  const seededTags = mergeStructuredBookTags(
    mergeStructuredBookTags(preservedTags, archivedGeminiTags, { maxTags: 20 }),
    deterministicProviderTags,
    { maxTags: 20 }
  );

  const ruleResult = enrichBookWithLocalRules(
    {
      title: book.title,
      subtitle: book.subtitle,
      authors: book.authors,
      series: nextSeries,
      format: book.format,
      pageCount: book.pageCount,
      ageMin: nextAgeMin,
      ageMax: nextAgeMax,
      targetAgeRange: nextTargetAgeRange,
      readingStage: book.readingStage,
      readingLevelHint: book.readingLevelHint,
      tags: seededTags,
      synopsis: nextSynopsis,
      subjects: normalizedSubjects,
      edition: book.edition,
      language: book.language,
      bookNotes: book.bookNotes,
    },
    {
      maxTags,
      preserveExplicitAgeAndStage: true,
      taggingRules: taggingRules || undefined,
      autoInferAgeRange: Boolean(options.autoInferAgeRange),
      separateCategories: true,
    }
  );

  const finalTags = mergeStructuredBookTags(seededTags, ruleResult.tags, { maxTags });
  const syncedAge = syncTargetAgeRange(
    nextTargetAgeRange,
    ruleResult.ageMin ?? nextAgeMin,
    ruleResult.ageMax ?? nextAgeMax
  );

  const prevRuleSlugs = new Set(currentTags.filter((t) => t.source === 'rule').map((t) => t.slug));
  const nextRuleSlugs = new Set(finalTags.filter((t) => t.source === 'rule').map((t) => t.slug));
  const addedCount = Array.from(nextRuleSlugs).filter((s) => !prevRuleSlugs.has(s)).length;
  const removedRuleCount = Array.from(prevRuleSlugs).filter((s) => !nextRuleSlugs.has(s)).length;

  /** @type {import('../../types/models.js').Book} */
  const updatedBook = {
    ...book,
    ...(nextWorkKey ? { openLibraryWorkKey: nextWorkKey } : {}),
    ...(nextQid ? { wikidataQid: nextQid } : {}),
    ...(nextSeries ? { series: nextSeries } : {}),
    ...(nextSynopsis ? { synopsis: nextSynopsis } : {}),
    subjects: normalizedSubjects,
    tags: finalTags,
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(ruleResult.readingStage ? { readingStage: ruleResult.readingStage } : {}),
    ...(ruleResult.readingLevelHint || book.readingLevelHint
      ? { readingLevelHint: ruleResult.readingLevelHint || book.readingLevelHint }
      : {}),
  };

  return {
    updatedBook,
    addedCount,
    removedRuleCount,
    sourcesRecomputed,
  };
}
