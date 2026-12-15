/**
 * @fileoverview Normalizes disparate external book metadata payloads (Google Books,
 * Open Library, Wikimedia, or custom adapters) into the internal BookCandidate / Book schema,
 * merges multi-provider records without data loss, and separates raw payloads into `book_payloads`.
 */

import {
  createId,
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  inferLanguageTagFromIsbn,
  mergeStructuredBookTags,
  normalizeBookLanguage,
  normalizeBookLanguageList,
  normalizeBookSeries,
  normalizeBookSubjectList,
  normalizeBookTags,
  normalizeIsbn,
  normalizeOpenLibraryWorkKey,
  normalizeWikidataQid,
  syncTargetAgeRange,
} from '../../types/models.js';
import {
  evaluateLocalRules,
  inferAgeAndStageFromSignals,
  inferLocalTopicTags,
  inferReadingLevelHint,
  stripDiacritics,
} from '../tagging/rule-tagger.js';

const SPINE_COLORS = ['teal', 'indigo', 'amber', 'rose', 'emerald'];

/**
 * @typedef {Omit<import('../../types/models.js').Book, 'id' | 'addedAt'> & {
 *   candidateKey: string,
 *   editionCount?: number,
 *   rawPayloads?: Partial<Omit<import('../../types/models.js').BookPayloadArchive, 'bookId' | 'updatedAt'>>
 * }} BookCandidate
 */

/**
 * Resolves a canonical sorted language string (`'english'`, `'spanish'`, `'english, spanish'`)
 * from provider ISO-639 codes or ISBN-13 registration group prefixes.
 * When `isWorkLanguageList` is true (Open Library `search.json` returns all languages across
 * every edition of a work, e.g. `['fre', 'eng']`), avoids mislabeling English editions as French.
 * @param {unknown} rawLanguage
 * @param {string} [isbn13]
 * @param {{ isWorkLanguageList?: boolean }} [options]
 * @returns {string}
 */
export function resolveLanguageTag(rawLanguage, isbn13 = '', options = {}) {
  const isbnLang = inferLanguageTagFromIsbn(isbn13);
  const normalizedList = normalizeBookLanguageList(rawLanguage);

  if (options.isWorkLanguageList && normalizedList.length > 1) {
    if (isbnLang) return isbnLang;
    if (normalizedList.includes('english')) return 'english';
    return '';
  }

  if (normalizedList.length > 0) {
    return normalizedList.join(', ');
  }

  return isbnLang;
}

/**
 * Upgrades insecure http:// image URLs to https:// and cleans Google Books curl artifacts.
 * @param {string | undefined | null} rawUrl
 * @returns {string | undefined}
 */
export function sanitizeCoverUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  let secure = trimmed.replace(/^http:\/\//i, 'https://');
  if (secure.includes('books.google.com')) {
    secure = secure.replace(/&edge=curl/gi, '');
  }
  return secure.startsWith('https://') || secure.startsWith('data:image/') ? secure : undefined;
}

/**
 * Strips leading URL path segments (such as Open Library's `/books/OL7353617M` or `/works/OL45804W`)
 * so provider record identifiers are stored and displayed as clean compact codes (`OL7353617M`).
 * @param {string | undefined | null} rawId
 * @returns {string | undefined}
 */
export function cleanProviderExternalId(rawId) {
  if (!rawId || typeof rawId !== 'string') return undefined;
  const trimmed = rawId.trim();
  if (!trimmed) return undefined;
  const stripped = trimmed
    .replace(/^\/?(?:books|works|authors|editions)\//i, '')
    .replace(/^\/+/, '');
  return stripped || undefined;
}

/**
 * Extracts a 4-digit publication year from free-form provider date strings.
 * @param {string | number | undefined | null} rawDate
 * @returns {number | undefined}
 */
export function parsePublishedYear(rawDate) {
  if (typeof rawDate === 'number' && rawDate >= 1800 && rawDate <= 2100) {
    return Math.trunc(rawDate);
  }
  if (typeof rawDate !== 'string') return undefined;
  const match = rawDate.match(/\b(18\d{2}|19\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : undefined;
}

/**
 * Deterministically picks a cloth spine color from title/ISBN.
 * @param {string} seedText
 * @returns {string}
 */
export function pickDeterministicSpineColor(seedText) {
  let hash = 0;
  const str = seedText || 'book';
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SPINE_COLORS[hash % SPINE_COLORS.length];
}

/**
 * Maps explicit provider format strings (EN/ES/IT) into `BookFormat`.
 * Returns `undefined` when binding is absent or unknown instead of guessing.
 * @param {string[]} hints
 * @param {number | undefined} _pageCount
 * @returns {import('../../types/models.js').BookFormat | undefined}
 */
export function inferBookFormat(hints, _pageCount) {
  const joined = stripDiacritics(hints.join(' ')).toLowerCase();
  if (/\b(board\s*book|libro de carton|todo carton|cartonato)\b/.test(joined)) {
    return 'board-book';
  }
  if (
    /\b(paperback|softcover|mass market|tapa blanda|rustica|bolsillo|brossura|copertina flessibile)\b/.test(
      joined
    )
  ) {
    return 'paperback';
  }
  if (/\b(hardcover|hardback|tapa dura|copertina rigida|rilegato)\b/.test(joined)) {
    return 'hardcover';
  }
  return undefined;
}

/**
 * Cleans and flattens hierarchical provider categories/subjects (e.g. "Juvenile Fiction / Animals / Bears")
 * while filtering generic binding/catalog noise (`Paperback`, `General`, `Juvenile Fiction`).
 * @param {string[]} rawCategories
 * @returns {string[]}
 */
export function cleanProviderCategories(rawCategories) {
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) return [];
  const noiseSet = new Set([
    'general',
    'fiction',
    'nonfiction',
    'non-fiction',
    'juvenile fiction',
    'juvenile nonfiction',
    'young adult fiction',
    'young adult nonfiction',
    'children s books',
    "children's books",
    'childrens books',
    'paperback',
    'hardcover',
    'board book',
    'books',
    'literature',
  ]);
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const raw of rawCategories) {
    const segments = String(raw || '').split(/[\/|;]/);
    for (const seg of segments) {
      const cleaned = seg.trim().replace(/\s+/g, ' ');
      if (!cleaned || cleaned.length < 2) continue;
      const lower = stripDiacritics(cleaned).toLowerCase();
      if (noiseSet.has(lower) || /^\d+$/.test(lower)) continue;
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(cleaned.slice(0, 64));
      if (out.length >= 16) return out;
    }
  }
  return out;
}

/**
 * Extracts explicit age range and reading stage cues without auto-computing defaults.
 * @param {{ hints: string[], pageCount?: number, format?: import('../../types/models.js').BookFormat, autoInferAgeRange?: boolean }} input
 * @returns {{ ageMin?: number, ageMax?: number, readingStage?: import('../../types/models.js').ReadingStage }}
 */
export function inferAgeAndStage({ hints, pageCount, format, autoInferAgeRange = false }) {
  return inferAgeAndStageFromSignals({ hints, pageCount, format, autoInferAgeRange });
}

/**
 * Extracts clean topic tag slugs from provider subjects/categories, title, and summary text.
 * @param {string[]} rawSubjects
 * @param {string} [summary]
 * @param {string} [title]
 * @param {string[]} [existingTags]
 * @returns {string[]}
 */
export function extractNormalizedTags(rawSubjects, summary = '', title = '', existingTags = []) {
  return inferLocalTopicTags({
    title,
    subjects: rawSubjects,
    synopsis: summary,
    existingTags,
    maxTags: 8,
    separateCategories: true,
  });
}

/**
 * Builds structured `BookTag[]` for a normalized catalog candidate.
 * Matches from explicit catalog `subjects` retain their catalog provider attribution
 * (e.g. `'openlibrary'` when coming from Open Library), whereas title/synopsis rule matches
 * get `source: 'rule'` with matched rule + token `detail`.
 *
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   series?: import('../../types/models.js').BookSeries,
 *   subjects: string[],
 *   synopsis?: string,
 *   subjectSource?: import('../../types/models.js').BookTagSource,
 *   subjectDetailPrefix?: string
 * }} input
 * @returns {import('../../types/models.js').BookTag[]}
 */
export function buildCandidateStructuredTags(input) {
  const subjectEval = input.subjects.length
    ? evaluateLocalRules({
        subjects: input.subjects,
        maxTags: 10,
        separateCategories: true,
      })
    : { tags: [] };

  const subjectTags = subjectEval.tags.map((t) => ({
    ...t,
    source: input.subjectSource || t.source,
    detail:
      input.subjectSource && input.subjectSource !== 'rule'
        ? `${input.subjectDetailPrefix || input.subjectSource} (${t.detail || 'subjects'})`
        : t.detail,
    confidence: /** @type {const} */ ('high'),
  }));

  const fullEval = evaluateLocalRules({
    title: input.title,
    subtitle: input.subtitle,
    series: input.series,
    subjects: input.subjects,
    synopsis: input.synopsis || '',
    maxTags: 12,
    separateCategories: true,
  });

  return mergeStructuredBookTags(subjectTags, fullEval.tags, { maxTags: 12 });
}

/**
 * Builds a canonical deduplication key for a candidate book (diacritic-insensitive).
 * @param {string} isbn13
 * @param {string} title
 * @param {string[]} authors
 * @returns {string}
 */
export function buildCandidateKey(isbn13, title, authors) {
  if (isbn13) return `isbn:${isbn13}`;
  const normTitle = stripDiacritics(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
  const normAuthor = stripDiacritics(authors[0] || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  return `ta:${normTitle}:${normAuthor}`;
}

/**
 * Strips basic HTML markup & entities from provider book descriptions while preserving clean paragraph breaks.
 * @param {unknown} raw
 * @param {number} [maxLen]
 * @returns {string}
 */
export function cleanBookDescription(raw, maxLen = 1800) {
  if (!raw) return '';
  let text = '';
  if (typeof raw === 'string') {
    text = raw;
  } else if (Array.isArray(raw)) {
    text = raw
      .map((entry) => (typeof entry === 'string' ? entry : entry?.value || ''))
      .filter(Boolean)
      .join('\n\n');
  } else if (typeof raw === 'object') {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    if (typeof obj.value === 'string') text = obj.value;
    else if (typeof obj.text === 'string') text = obj.text;
  }
  if (!text) return '';
  const withBreaks = text
    .replace(/\r\n/g, '\n')
    .replace(/<\s*br\s*\/?>\s*<\s*br\s*\/?>/gi, '\n\n')
    .replace(/<\/(?:p|div|li|blockquote|h[1-6])>\s*<(?:p|div|li|blockquote|h[1-6])[^>]*>/gi, '\n\n')
    .replace(/<\/(?:p|div|li|blockquote|h[1-6])>/gi, '\n\n')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#8217;|&rsquo;/gi, "'")
    .replace(/&#8216;|&lsquo;/gi, "'")
    .replace(/&#8220;|&ldquo;|&#8221;|&rdquo;/gi, '"')
    .replace(/&#8212;|&mdash;/gi, '—')
    .replace(/&#8211;|&ndash;/gi, '–')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');

  const paragraphs = withBreaks
    .split(/\n{2,}/)
    .map((para) =>
      para
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ')
    )
    .filter(Boolean);

  const cleaned = paragraphs.join('\n\n').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

/**
 * Splits a book description into clean readable paragraphs.
 * @param {string | undefined | null} rawText
 * @returns {string[]}
 */
export function splitDescriptionParagraphs(rawText) {
  const cleaned = cleanBookDescription(rawText, 3200);
  if (!cleaned) return [];
  const explicit = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (explicit.length > 1 || cleaned.length <= 340) {
    return explicit;
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(\[])/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) return [cleaned];

  /** @type {string[]} */
  const grouped = [];
  for (let i = 0; i < sentences.length; i += 2) {
    const chunk = sentences.slice(i, i + 2).join(' ').trim();
    if (chunk) grouped.push(chunk);
  }
  return grouped.length > 0 ? grouped : [cleaned];
}

/**
 * Extracts 2-4 crisp bullet takeaways from a book's description (or metadata fallback)
 * when LLM-generated descriptionHighlights are not yet stored.
 *
 * @param {string | undefined | null} rawText
 * @param {{ readingLevelHint?: string, tags?: Array<import('../../types/models.js').BookTag | string>, series?: import('../../types/models.js').BookSeries | string, seriesName?: string }} [meta]
 * @returns {string[]}
 */
export function extractLocalDescriptionHighlights(rawText, meta = {}) {
  const cleaned = cleanBookDescription(rawText, 2400);
  /** @type {string[]} */
  const highlights = [];
  const seen = new Set();

  const pushHighlight = (/** @type {string} */ item) => {
    const clean = String(item || '')
      .replace(/^[•\-*\u2022]\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[,:;.]+$/, '');
    if (clean.length < 12 || clean.length > 110) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    highlights.push(clean);
  };

  const resolvedSeriesName = getBookSeriesName(meta);
  if (resolvedSeriesName) {
    pushHighlight(`Part of the ${resolvedSeriesName} series`);
  }

  if (meta?.readingLevelHint) {
    pushHighlight(meta.readingLevelHint);
  }

  if (cleaned) {
    const awardMatches = [
      { regex: /\b(Caldecott (?:Medal|Honor)[^.!?,\n]*)/i, label: 'Caldecott Honor book' },
      { regex: /\b(Newbery (?:Medal|Honor)[^.!?,\n]*)/i, label: 'Newbery Honor book' },
      { regex: /\b(Coretta Scott King (?:Book )?Award[^.!?,\n]*)/i, label: 'Coretta Scott King Award winner' },
      { regex: /\b(Theodor Seuss Geisel (?:Award|Honor)[^.!?,\n]*)/i, label: 'Theodor Seuss Geisel Award' },
      { regex: /\b(New York Times(?: bestselling| bestseller)?)/i, label: 'New York Times Bestseller' },
    ];
    for (const { regex, label } of awardMatches) {
      if (regex.test(cleaned)) {
        pushHighlight(label);
        break;
      }
    }
  }

  const slugList = getBookTagSlugs({ tags: meta?.tags || [] });
  if (highlights.length < 2 && slugList.length > 0) {
    const contentTags = slugList
      .filter(
        (t) => !['board-book', 'picture-book', 'early-reader', 'chapter-book', 'middle-grade'].includes(t)
      )
      .slice(0, 3);
    if (contentTags.length > 0) {
      pushHighlight(`Themes: ${contentTags.join(', ')}`);
    }
  }

  return filterNonRedundantHighlights(highlights, cleaned).slice(0, 4);
}

/**
 * Removes any highlight bullet that verbatim-copies or closely echoes sentences from the description.
 * @param {string[] | undefined | null} highlights
 * @param {string | undefined | null} rawDescription
 * @returns {string[]}
 */
export function filterNonRedundantHighlights(highlights, rawDescription) {
  if (!Array.isArray(highlights) || highlights.length === 0) return [];
  const cleanedDesc = cleanBookDescription(rawDescription, 4000);
  const normalizeText = (/** @type {string} */ s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const descNorm = normalizeText(cleanedDesc);
  const descSentences = String(cleanedDesc || '')
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => normalizeText(s))
    .filter(Boolean);

  const STOPWORDS = new Set([
    'this', 'that', 'with', 'from', 'into', 'about', 'their', 'they', 'them', 'when',
    'where', 'what', 'which', 'your', 'will', 'have', 'more', 'book', 'story', 'stories',
  ]);

  const significantWords = (/** @type {string} */ norm) =>
    norm
      .split(' ')
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w));

  /** @type {string[]} */
  const filtered = [];
  const seen = new Set();

  for (const item of highlights) {
    const text = String(item || '').replace(/^[•\-*\u2022]\s*/, '').trim();
    const hNorm = normalizeText(text);
    if (!hNorm || hNorm.length < 8) continue;
    if (seen.has(hNorm)) continue;

    if (descNorm && hNorm.length >= 16 && descNorm.includes(hNorm)) {
      continue;
    }

    const hWords = significantWords(hNorm);
    if (hWords.length >= 3) {
      const isEcho = descSentences.some((sent) => {
        if (!sent) return false;
        const sWordSet = new Set(significantWords(sent));
        let overlap = 0;
        for (const w of hWords) {
          if (sWordSet.has(w)) overlap += 1;
        }
        return overlap >= 3 && overlap / hWords.length >= 0.65;
      });
      if (isEcho) continue;
    }

    seen.add(hNorm);
    filtered.push(text);
  }

  return filtered;
}

/**
 * Parses a raw series string (e.g. `"Magic Tree House #3"` or `"Mercy Watson, Book 2"`)
 * into a structured `{ name, number?, source }` object.
 *
 * @param {string | undefined | null} rawSeries
 * @param {import('../../types/models.js').BookMetadataSource} [source]
 * @returns {import('../../types/models.js').BookSeries | undefined}
 */
export function parseSeriesString(rawSeries, source) {
  const clean = String(rawSeries || '').replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;

  const numMatch = clean.match(
    /^(.{2,80}?)(?:,?\s*(?:#|no\.?|number|book|vol\.?|volume|bk\.?|pt\.?)\s*|\s*;\s*v\.?\s*)(\d+(?:\.\d+)?)\s*$/i
  );
  if (numMatch && numMatch[1]) {
    const name = numMatch[1].replace(/[,;:\-]+$/, '').trim();
    const number = Number(numMatch[2]);
    if (name.length >= 2) {
      return normalizeBookSeries(
        { name, number: Number.isFinite(number) ? number : numMatch[2], source },
        source
      );
    }
  }
  return normalizeBookSeries({ name: clean, source }, source);
}

/**
 * Extracts structured `BookSeries` from title, subjects, and explicit provider series arrays.
 * @param {{
 *   title?: string,
 *   subjects?: string[],
 *   rawSeries?: string[] | string,
 *   source?: import('../../types/models.js').BookMetadataSource
 * }} input
 * @returns {import('../../types/models.js').BookSeries | undefined}
 */
export function extractStructuredSeries(input) {
  const source = input.source;
  const rawSeriesList = Array.isArray(input.rawSeries)
    ? input.rawSeries
    : typeof input.rawSeries === 'string' && input.rawSeries.trim()
      ? [input.rawSeries]
      : [];

  for (const item of rawSeriesList) {
    const parsed = parseSeriesString(item, source);
    if (parsed) return parsed;
  }

  const cleanTitle = String(input.title || '').trim();
  if (cleanTitle) {
    const parenWithNum = cleanTitle.match(
      /[(\[](?:An?\s+)?([^()\[\]]{2,60}?),?\s*(?:#|book|vol\.?|volume|part)\s*(\d+(?:\.\d+)?)[)\]]/i
    );
    if (parenWithNum && parenWithNum[1]) {
      const candidate = parenWithNum[1].replace(/[,\-:]+$/, '').trim();
      if (candidate.length >= 2 && !/illustrated|anniversary|edition|reprint/i.test(candidate)) {
        return normalizeBookSeries(
          { name: candidate, number: Number(parenWithNum[2]), source },
          source
        );
      }
    }

    const parenSeries = cleanTitle.match(/[(\[](?:An?\s+)?([^()\[\]]{3,60}?)\s+series[)\]]/i);
    if (parenSeries && parenSeries[1]) {
      const candidate = parenSeries[1].replace(/[,\-:]+$/, '').trim();
      if (candidate.length >= 3 && !/illustrated|anniversary|edition|reprint/i.test(candidate)) {
        return normalizeBookSeries({ name: candidate, source }, source);
      }
    }

    const parenStoryMatch = cleanTitle.match(
      /[(\[](?:An?\s+)?([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s+(?:Book|Story|Adventure)[)\]]/i
    );
    if (parenStoryMatch && parenStoryMatch[1]) {
      const candidate = parenStoryMatch[1].trim();
      if (candidate.length >= 3 && !/picture|board|chapter|reading/i.test(candidate)) {
        return normalizeBookSeries({ name: candidate, source }, source);
      }
    }

    const aBookMatch = cleanTitle.match(
      /:\s+(?:An?\s+)([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s+(?:Book|Story|Adventure)$/i
    );
    if (aBookMatch && aBookMatch[1]) {
      const candidate = aBookMatch[1].trim();
      if (candidate.length >= 3 && !/picture|board|chapter|reading/i.test(candidate)) {
        return normalizeBookSeries({ name: candidate, source }, source);
      }
    }

    const prefixMatch = cleanTitle.match(
      /^([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s*(?:#\s*(\d+)|:\s*Book\s*(\d+))\s*:/i
    );
    if (prefixMatch && prefixMatch[1]) {
      const candidate = prefixMatch[1].trim();
      const num = Number(prefixMatch[2] || prefixMatch[3]);
      if (candidate.length >= 3 && !/chapter|edition|volume/i.test(candidate)) {
        return normalizeBookSeries(
          { name: candidate, number: Number.isFinite(num) ? num : undefined, source },
          source
        );
      }
    }
  }

  for (const subj of input.subjects || []) {
    const s = String(subj || '').trim();
    const match = s.match(/^series\s*:\s*(.+)$/i);
    if (match && match[1]) {
      const parsed = parseSeriesString(match[1], source);
      if (parsed) return parsed;
    }
  }

  return undefined;
}

/**
 * Convenience string helper returning just the series name.
 * @param {string | undefined | null} title
 * @param {string[]} [subjects]
 * @returns {string | undefined}
 */
export function extractSeriesNameFromTitle(title, subjects = []) {
  return extractStructuredSeries({ title: title || '', subjects })?.name;
}

/**
 * Pure deterministic extractor for Open Library raw payload archive (`edition`, `work`, `searchDoc`).
 * Shared by online Open Library normalization AND offline `recomputeBookFromPayloads`.
 *
 * @param {NonNullable<import('../../types/models.js').BookPayloadArchive['openLibrary']>} olPayload
 * @returns {{
 *   openLibraryWorkKey?: string,
 *   series?: import('../../types/models.js').BookSeries,
 *   subjects: string[],
 *   synopsis?: string,
 *   tags: import('../../types/models.js').BookTag[]
 * }}
 */
export function extractMetadataFromOpenLibraryPayload(olPayload) {
  if (!olPayload || typeof olPayload !== 'object') {
    return { subjects: [], tags: [] };
  }
  const { edition, work, searchDoc } = olPayload;
  const openLibraryWorkKey = normalizeOpenLibraryWorkKey(
    olPayload.workKey ||
      work?.key ||
      edition?.works?.[0]?.key ||
      searchDoc?.key
  );

  const rawEditionSubjects = Array.isArray(edition?.subjects)
    ? edition.subjects.map((/** @type {any} */ s) => String(s?.name || s || '').trim())
    : [];
  const rawWorkSubjects = [
    ...(Array.isArray(work?.subjects) ? work.subjects : []),
    ...(Array.isArray(work?.subject_places) ? work.subject_places : []),
    ...(Array.isArray(work?.subject_times) ? work.subject_times : []),
  ].map((s) => String(s || '').trim());
  const rawSearchSubjects = Array.isArray(searchDoc?.subject)
    ? searchDoc.subject.slice(0, 20).map((/** @type {any} */ s) => String(s || '').trim())
    : [];

  const subjects = normalizeBookSubjectList(
    cleanProviderCategories([...rawWorkSubjects, ...rawEditionSubjects, ...rawSearchSubjects]),
    16
  );

  const rawSeriesList = [
    ...(Array.isArray(edition?.series) ? edition.series : []),
    ...(Array.isArray(work?.series) ? work.series : []),
    ...(Array.isArray(searchDoc?.series) ? searchDoc.series : []),
  ].map((s) => String(s || '').trim());

  const title = String(work?.title || edition?.title || searchDoc?.title || '').trim();
  const series = extractStructuredSeries({
    title,
    subjects: [...rawWorkSubjects, ...rawEditionSubjects],
    rawSeries: rawSeriesList,
    source: 'openlibrary',
  });

  const synopsis =
    cleanBookDescription(
      work?.description ||
        edition?.description ||
        (Array.isArray(edition?.excerpts) && edition.excerpts[0]?.text) ||
        searchDoc?.description ||
        searchDoc?.first_sentence ||
        ''
    ) || undefined;

  const tags = buildCandidateStructuredTags({
    title,
    series,
    subjects,
    synopsis,
    subjectSource: 'openlibrary',
    subjectDetailPrefix: 'openlibrary:subject',
  });

  return {
    ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
    ...(series ? { series } : {}),
    subjects,
    ...(synopsis ? { synopsis } : {}),
    tags,
  };
}

/**
 * Normalizes a Google Books API Volume item into a BookCandidate.
 * Always captures untouched raw JSON inside `candidate.rawPayloads.googleBooks`
 * while omitting heavy raw blobs from `candidate.sources`.
 *
 * @param {Record<string, any>} item
 * @param {{ retainRaw?: boolean, fallbackIsbn?: string, autoInferAgeRange?: boolean }} [options]
 * @returns {BookCandidate | null}
 */
export function normalizeGoogleBooksItem(item, options = {}) {
  const info = item && typeof item.volumeInfo === 'object' ? item.volumeInfo : null;
  if (!info || !info.title) return null;

  const baseTitle = String(info.title).trim();
  const subtitle = typeof info.subtitle === 'string' && info.subtitle.trim() ? info.subtitle.trim() : undefined;
  const title = subtitle ? `${baseTitle}: ${subtitle}` : baseTitle;

  const authors = Array.isArray(info.authors)
    ? info.authors.map((/** @type {unknown} */ a) => String(a).trim()).filter(Boolean)
    : ['Unknown Author'];

  let isbn13 = '';
  /** @type {string | undefined} */
  let isbn10;

  if (Array.isArray(info.industryIdentifiers)) {
    for (const ident of info.industryIdentifiers) {
      if (!ident || !ident.identifier) continue;
      const checked = normalizeIsbn(String(ident.identifier));
      if (checked.valid && checked.isbn13) {
        isbn13 = isbn13 || checked.isbn13;
        if (checked.isbn10 && !isbn10) isbn10 = checked.isbn10;
      }
    }
  }

  if (!isbn13 && options.fallbackIsbn) {
    const checked = normalizeIsbn(options.fallbackIsbn);
    if (checked.valid) {
      isbn13 = checked.isbn13;
      isbn10 = isbn10 || checked.isbn10;
    }
  }

  const pageCount =
    typeof info.pageCount === 'number' && info.pageCount > 0
      ? Math.trunc(info.pageCount)
      : undefined;
  const publishedYear = parsePublishedYear(info.publishedDate);
  const rawCategories = Array.isArray(info.categories)
    ? info.categories.map((/** @type {unknown} */ c) => String(c))
    : [];
  const synopsis =
    cleanBookDescription(info.description || item?.searchInfo?.textSnippet || '') || undefined;

  const formatHints = [...rawCategories, String(info.printType || ''), title];
  const format = inferBookFormat(formatHints, pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...rawCategories, synopsis || ''],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });
  const subjects = normalizeBookSubjectList(cleanProviderCategories(rawCategories), 14);

  const links = info.imageLinks || {};
  const coverUrl = sanitizeCoverUrl(
    links.large ||
      links.medium ||
      links.thumbnail ||
      links.small ||
      links.smallThumbnail
  );

  const language = resolveLanguageTag(info.language, isbn13);
  const series = extractStructuredSeries({
    title,
    subjects: rawCategories,
    source: 'google-books',
  });
  const tags = buildCandidateStructuredTags({
    title,
    subtitle,
    series,
    subjects,
    synopsis,
  });

  const readingLevelHint = readingStage
    ? inferReadingLevelHint({
        readingStage,
        format,
        pageCount,
        tags,
        textCorpus: `${title} ${subjects.join(' ')} ${synopsis || ''}`,
      })
    : '';

  const cleanGoogleId = cleanProviderExternalId(typeof item.id === 'string' ? item.id : undefined);
  const dimensions = info.dimensions;
  const averageRating = typeof info.averageRating === 'number' ? info.averageRating : undefined;
  const ratingsCount = typeof info.ratingsCount === 'number' ? Math.trunc(info.ratingsCount) : undefined;
  const publisher = typeof info.publisher === 'string' ? info.publisher.trim() : undefined;
  const previewLink = typeof info.previewLink === 'string' ? info.previewLink.trim() : undefined;
  const salePriceObj =
    item?.saleInfo?.retailPrice && typeof item.saleInfo.retailPrice.amount === 'number'
      ? item.saleInfo.retailPrice
      : item?.saleInfo?.listPrice && typeof item.saleInfo.listPrice.amount === 'number'
        ? item.saleInfo.listPrice
        : null;
  const listPriceAmount =
    salePriceObj && Number.isFinite(salePriceObj.amount) && salePriceObj.amount > 0
      ? Number(salePriceObj.amount)
      : undefined;
  const listPriceCurrency =
    salePriceObj && typeof salePriceObj.currencyCode === 'string' && salePriceObj.currencyCode.trim()
      ? salePriceObj.currencyCode.trim().toUpperCase()
      : undefined;

  const syncedAge = syncTargetAgeRange(
    undefined,
    ageMin,
    ageMax,
    ageMin !== undefined ? 'google-books' : undefined
  );

  const fetchedAt = new Date().toISOString();
  /** @type {import('../../types/models.js').ProviderSource} */
  const source = {
    provider: 'google-books',
    ...(cleanGoogleId ? { externalId: cleanGoogleId } : {}),
    fetchedAt,
  };

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    title,
    ...(subtitle ? { subtitle } : {}),
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    ...(format ? { format } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(readingStage ? { readingStage } : {}),
    ...(readingLevelHint ? { readingLevelHint } : {}),
    subjects,
    tags,
    ...(coverUrl ? { coverUrl } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(series ? { series } : {}),
    ...(language ? { language } : {}),
    ...(dimensions ? { dimensions } : {}),
    ...(listPriceAmount !== undefined ? { listPriceAmount } : {}),
    ...(listPriceCurrency ? { listPriceCurrency } : {}),
    ...(averageRating !== undefined ? { averageRating, averageRatingProvider: 'google-books' } : {}),
    ...(ratingsCount !== undefined ? { ratingsCount } : {}),
    ...(publisher ? { publisher } : {}),
    ...(previewLink ? { previewLink } : {}),
    spineColor: pickDeterministicSpineColor(isbn13 || title),
    sources: [source],
    rawPayloads: {
      googleBooks: {
        fetchedAt,
        ...(cleanGoogleId ? { externalId: cleanGoogleId } : {}),
        volume: item,
      },
    },
  };
}

/**
 * Normalizes an Open Library `api/books?jscmd=data` record (+ optional Work record) into a BookCandidate.
 * Only sets `coverUrl` when Open Library explicitly confirms a `cover` object on the record.
 * @param {Record<string, any>} record
 * @param {{ retainRaw?: boolean, queriedIsbn?: string, autoInferAgeRange?: boolean, workPayload?: Record<string, any> }} [options]
 * @returns {BookCandidate | null}
 */
export function normalizeOpenLibraryDataRecord(record, options = {}) {
  if (!record || typeof record !== 'object' || !record.title) return null;

  const baseTitle = String(record.title).trim();
  const subtitle =
    typeof record.subtitle === 'string' && record.subtitle.trim()
      ? record.subtitle.trim()
      : undefined;
  const title = subtitle ? `${baseTitle}: ${subtitle}` : baseTitle;

  const authors =
    Array.isArray(record.authors) && record.authors.length > 0
      ? record.authors
          .map((/** @type {any} */ a) => String(a?.name || a || '').trim())
          .filter(Boolean)
      : ['Unknown Author'];

  const identifiers = record.identifiers || {};
  const rawIsbns = [
    ...(Array.isArray(identifiers.isbn_13) ? identifiers.isbn_13 : []),
    ...(Array.isArray(identifiers.isbn_10) ? identifiers.isbn_10 : []),
    ...(options.queriedIsbn ? [options.queriedIsbn] : []),
  ];

  let isbn13 = '';
  /** @type {string | undefined} */
  let isbn10;
  for (const candidateIsbn of rawIsbns) {
    const checked = normalizeIsbn(String(candidateIsbn));
    if (checked.valid && checked.isbn13) {
      isbn13 = isbn13 || checked.isbn13;
      if (checked.isbn10 && !isbn10) isbn10 = checked.isbn10;
    }
  }

  const pageCount =
    typeof record.number_of_pages === 'number' && record.number_of_pages > 0
      ? Math.trunc(record.number_of_pages)
      : undefined;
  const publishedYear = parsePublishedYear(record.publish_date);

  const openLibraryWorkKey = normalizeOpenLibraryWorkKey(
    options.workPayload?.key || record?.works?.[0]?.key
  );
  const fetchedAt = new Date().toISOString();
  const olArchive = {
    fetchedAt,
    editionKey: cleanProviderExternalId(typeof record.key === 'string' ? record.key : undefined),
    ...(openLibraryWorkKey ? { workKey: openLibraryWorkKey } : {}),
    edition: record,
    ...(options.workPayload ? { work: options.workPayload } : {}),
  };

  const extracted = extractMetadataFromOpenLibraryPayload(olArchive);
  const subjects = extracted.subjects;
  const physicalFormat = typeof record.physical_format === 'string' ? record.physical_format : '';
  const format = inferBookFormat([physicalFormat, ...subjects, title], pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...subjects, extracted.synopsis || ''],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });

  const coverObj = record.cover || {};
  const coverUrl = sanitizeCoverUrl(coverObj.large || coverObj.medium || coverObj.small);
  const langTag = resolveLanguageTag(record.languages, isbn13);
  const tags = extracted.tags;

  const readingLevelHint = readingStage
    ? inferReadingLevelHint({
        readingStage,
        format,
        pageCount,
        tags,
        textCorpus: `${title} ${subjects.join(' ')} ${extracted.synopsis || ''}`,
      })
    : '';

  const cleanOlDataId = olArchive.editionKey;
  const syncedAge = syncTargetAgeRange(
    undefined,
    ageMin,
    ageMax,
    ageMin !== undefined ? 'openlibrary' : undefined
  );

  /** @type {import('../../types/models.js').ProviderSource} */
  const source = {
    provider: 'open-library',
    ...(cleanOlDataId ? { externalId: cleanOlDataId } : {}),
    ...(openLibraryWorkKey ? { workKey: openLibraryWorkKey } : {}),
    fetchedAt,
  };

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
    title,
    ...(subtitle ? { subtitle } : {}),
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    ...(format ? { format } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(readingStage ? { readingStage } : {}),
    ...(readingLevelHint ? { readingLevelHint } : {}),
    subjects,
    tags,
    ...(coverUrl ? { coverUrl } : {}),
    ...(extracted.synopsis ? { synopsis: extracted.synopsis } : {}),
    ...(extracted.series ? { series: extracted.series } : {}),
    ...(langTag ? { language: langTag } : {}),
    spineColor: pickDeterministicSpineColor(isbn13 || title),
    sources: [source],
    rawPayloads: {
      openLibrary: olArchive,
    },
  };
}

/**
 * Normalizes an Open Library `search.json` doc into a BookCandidate.
 * @param {Record<string, any>} doc
 * @param {{ retainRaw?: boolean, queriedIsbn?: string, autoInferAgeRange?: boolean }} [options]
 * @returns {BookCandidate | null}
 */
export function normalizeOpenLibrarySearchDoc(doc, options = {}) {
  if (!doc || typeof doc !== 'object' || !doc.title) return null;

  const title = String(doc.title).trim();
  const subtitle =
    typeof doc.subtitle === 'string' && doc.subtitle.trim() ? doc.subtitle.trim() : undefined;
  const authors =
    Array.isArray(doc.author_name) && doc.author_name.length > 0
      ? doc.author_name.map((/** @type {unknown} */ a) => String(a).trim()).filter(Boolean)
      : ['Unknown Author'];

  let isbn13 = '';
  /** @type {string | undefined} */
  let isbn10;

  if (options.queriedIsbn) {
    const queriedChecked = normalizeIsbn(options.queriedIsbn);
    if (queriedChecked.valid && queriedChecked.isbn13) {
      isbn13 = queriedChecked.isbn13;
      isbn10 = queriedChecked.isbn10;
    }
  }

  if (Array.isArray(doc.isbn)) {
    for (const raw of doc.isbn.slice(0, 16)) {
      const checked = normalizeIsbn(String(raw));
      if (checked.valid && checked.isbn13) {
        isbn13 = isbn13 || checked.isbn13;
        if (checked.isbn10 && !isbn10) isbn10 = checked.isbn10;
        if (isbn13 && isbn10) break;
      }
    }
  }

  const pageCount =
    typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
      ? Math.trunc(doc.number_of_pages_median)
      : undefined;
  const publishedYear = parsePublishedYear(doc.first_publish_year);

  const openLibraryWorkKey = normalizeOpenLibraryWorkKey(doc.key);
  const fetchedAt = new Date().toISOString();
  const olArchive = {
    fetchedAt,
    ...(openLibraryWorkKey ? { workKey: openLibraryWorkKey } : {}),
    searchDoc: doc,
  };
  const extracted = extractMetadataFromOpenLibraryPayload(olArchive);
  const subjects = extracted.subjects;

  const formats = Array.isArray(doc.format)
    ? doc.format.map((/** @type {unknown} */ f) => String(f))
    : [];

  const format = inferBookFormat([...formats, ...subjects, title], pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...subjects, extracted.synopsis || ''],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });

  const coverUrl =
    typeof doc.cover_i === 'number' && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
      : undefined;

  const langTag = resolveLanguageTag(doc.language, isbn13, { isWorkLanguageList: true });
  const tags = extracted.tags;
  const readingLevelHint = readingStage
    ? inferReadingLevelHint({
        readingStage,
        format,
        pageCount,
        tags,
        textCorpus: `${title} ${subjects.join(' ')}`,
      })
    : '';

  const editionCount =
    typeof doc.edition_count === 'number' && doc.edition_count > 0
      ? Math.trunc(doc.edition_count)
      : undefined;
  const rawAvg = Number(doc.ratings_average);
  const averageRating =
    Number.isFinite(rawAvg) && rawAvg > 0
      ? Math.round(rawAvg * 10) / 10
      : undefined;
  const rawCount = Number(doc.ratings_count);
  const ratingsCount =
    Number.isFinite(rawCount) && rawCount > 0
      ? Math.trunc(rawCount)
      : undefined;
  const cleanOlSearchId = cleanProviderExternalId(
    typeof doc.key === 'string' ? doc.key : undefined
  );
  const syncedAge = syncTargetAgeRange(
    undefined,
    ageMin,
    ageMax,
    ageMin !== undefined ? 'openlibrary' : undefined
  );

  /** @type {import('../../types/models.js').ProviderSource} */
  const source = {
    provider: 'open-library',
    ...(cleanOlSearchId ? { externalId: cleanOlSearchId } : {}),
    ...(openLibraryWorkKey ? { workKey: openLibraryWorkKey } : {}),
    fetchedAt,
  };

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
    title,
    ...(subtitle ? { subtitle } : {}),
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    ...(format ? { format } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(readingStage ? { readingStage } : {}),
    ...(readingLevelHint ? { readingLevelHint } : {}),
    subjects,
    tags,
    ...(coverUrl ? { coverUrl } : {}),
    ...(extracted.synopsis ? { synopsis: extracted.synopsis } : {}),
    ...(extracted.series ? { series: extracted.series } : {}),
    ...(langTag ? { language: langTag } : {}),
    ...(editionCount !== undefined ? { editionCount } : {}),
    ...(averageRating !== undefined ? { averageRating, averageRatingProvider: 'open-library' } : {}),
    ...(ratingsCount !== undefined ? { ratingsCount } : {}),
    spineColor: pickDeterministicSpineColor(isbn13 || title),
    sources: [source],
    rawPayloads: {
      openLibrary: olArchive,
    },
  };
}

/**
 * Merges two BookCandidates representing the same edition/work, combining metadata,
 * structured `BookTag[]` provenance, `openLibraryWorkKey`, `wikidataQid`, and archived raw payloads.
 * @param {BookCandidate} primary
 * @param {BookCandidate} secondary
 * @returns {BookCandidate}
 */
export function mergeBookCandidates(primary, secondary) {
  const mergedTags = mergeStructuredBookTags(primary.tags, secondary.tags, { maxTags: 14 });
  const mergedAuthors =
    primary.authors[0] === 'Unknown Author' && secondary.authors[0] !== 'Unknown Author'
      ? secondary.authors
      : Array.from(new Set([...primary.authors, ...secondary.authors])).filter(
          (a) => a !== 'Unknown Author'
        );

  const isbn13 = primary.isbn13 || secondary.isbn13;
  const isbn10 = primary.isbn10 || secondary.isbn10;
  const openLibraryWorkKey =
    normalizeOpenLibraryWorkKey(primary.openLibraryWorkKey || secondary.openLibraryWorkKey);
  const wikidataQid = normalizeWikidataQid(primary.wikidataQid || secondary.wikidataQid);
  const subtitle = primary.subtitle || secondary.subtitle;
  const coverUrl = primary.coverUrl || secondary.coverUrl;
  const publishedYear = primary.publishedYear || secondary.publishedYear;
  const pageCount = primary.pageCount || secondary.pageCount;

  // Prefer fuller clean synopsis
  const pSyn = getBookSynopsis(primary);
  const sSyn = getBookSynopsis(secondary);
  const synopsis = (pSyn.length >= sSyn.length ? pSyn : sSyn) || undefined;

  const readingLevelHint = primary.readingLevelHint || secondary.readingLevelHint;
  const language =
    normalizeBookLanguage(primary.language || secondary.language) || undefined;
  const dimensions = primary.dimensions || secondary.dimensions;
  const averageRating =
    primary.averageRating !== undefined ? primary.averageRating : secondary.averageRating;
  const averageRatingProvider =
    primary.averageRating !== undefined
      ? primary.averageRatingProvider
      : secondary.averageRatingProvider;
  const ratingsCount =
    primary.averageRating !== undefined
      ? primary.ratingsCount
      : secondary.averageRating !== undefined
        ? secondary.ratingsCount
        : primary.ratingsCount !== undefined
          ? primary.ratingsCount
          : secondary.ratingsCount;

  // Prefer series with both name and installment number when available
  const primarySeries = normalizeBookSeries(primary.series);
  const secondarySeries = normalizeBookSeries(secondary.series);
  const series =
    primarySeries && secondarySeries
      ? {
          name: primarySeries.name,
          number: primarySeries.number ?? secondarySeries.number,
          source: primarySeries.source || secondarySeries.source,
        }
      : primarySeries || secondarySeries;

  const descriptionHighlights =
    Array.isArray(primary.descriptionHighlights) && primary.descriptionHighlights.length > 0
      ? primary.descriptionHighlights
      : secondary.descriptionHighlights;
  const editionCount =
    typeof primary.editionCount === 'number' && typeof secondary.editionCount === 'number'
      ? Math.max(primary.editionCount, secondary.editionCount)
      : primary.editionCount !== undefined
        ? primary.editionCount
        : secondary.editionCount;
  const publisher = primary.publisher || secondary.publisher;
  const previewLink = primary.previewLink || secondary.previewLink;
  const edition = primary.edition || secondary.edition;
  const listPriceAmount =
    primary.listPriceAmount !== undefined ? primary.listPriceAmount : secondary.listPriceAmount;
  const listPriceCurrency = primary.listPriceCurrency || secondary.listPriceCurrency;

  const subjects = normalizeBookSubjectList(
    [...getBookSubjects(primary), ...getBookSubjects(secondary)],
    16
  );

  const syncedAge = syncTargetAgeRange(
    primary.targetAgeRange || secondary.targetAgeRange,
    primary.ageMin !== undefined ? primary.ageMin : secondary.ageMin,
    primary.ageMax !== undefined ? primary.ageMax : secondary.ageMax
  );

  /** @type {BookCandidate['rawPayloads']} */
  const rawPayloads = {
    ...(secondary.rawPayloads || {}),
    ...(primary.rawPayloads || {}),
    ...(primary.rawPayloads?.openLibrary || secondary.rawPayloads?.openLibrary
      ? {
          openLibrary: {
            ...(secondary.rawPayloads?.openLibrary || {}),
            ...(primary.rawPayloads?.openLibrary || {}),
            fetchedAt:
              primary.rawPayloads?.openLibrary?.fetchedAt ||
              secondary.rawPayloads?.openLibrary?.fetchedAt ||
              new Date().toISOString(),
          },
        }
      : {}),
  };

  const contributors =
    Array.isArray(primary.contributors) && primary.contributors.length > 0
      ? primary.contributors
      : secondary.contributors;
  const bookKey = primary.book_key || secondary.book_key;
  const neighbors =
    Array.isArray(primary.neighbors) && primary.neighbors.length > 0
      ? primary.neighbors
      : secondary.neighbors;

  const mergedFormat = primary.format || secondary.format;
  const mergedStage = primary.readingStage || secondary.readingStage;

  return {
    ...primary,
    candidateKey: buildCandidateKey(isbn13, primary.title, mergedAuthors),
    ...(bookKey ? { book_key: bookKey } : {}),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
    ...(wikidataQid ? { wikidataQid } : {}),
    ...(subtitle ? { subtitle } : {}),
    authors: mergedAuthors.length ? mergedAuthors : ['Unknown Author'],
    ...(Array.isArray(contributors) && contributors.length > 0 ? { contributors } : {}),
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(descriptionHighlights?.length ? { descriptionHighlights } : {}),
    ...(series ? { series } : {}),
    ...(mergedStage ? { readingStage: mergedStage } : {}),
    ...(readingLevelHint ? { readingLevelHint } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    subjects,
    ...(language ? { language } : {}),
    ...(dimensions ? { dimensions } : {}),
    ...(edition ? { edition } : {}),
    ...(listPriceAmount !== undefined ? { listPriceAmount } : {}),
    ...(listPriceCurrency ? { listPriceCurrency } : {}),
    ...(editionCount !== undefined ? { editionCount } : {}),
    ...(averageRating !== undefined ? { averageRating } : {}),
    ...(averageRatingProvider ? { averageRatingProvider } : {}),
    ...(ratingsCount !== undefined ? { ratingsCount } : {}),
    ...(publisher ? { publisher } : {}),
    ...(previewLink ? { previewLink } : {}),
    ...(Array.isArray(neighbors) && neighbors.length > 0 ? { neighbors } : {}),
    ...(mergedFormat ? { format: mergedFormat } : {}),
    tags: mergedTags,
    sources: [...primary.sources, ...secondary.sources],
    ...(Object.keys(rawPayloads).length > 0 ? { rawPayloads } : {}),
  };
}

/**
 * Materializes a BookCandidate into a lean core persisted Book entity
 * (stripping any transient raw JSON blobs from `Book.sources` because untouched raw payloads
 * are stored cleanly in the `book_payloads` store).
 *
 * @param {BookCandidate} candidate
 * @param {{
 *   retainRaw?: boolean,
 *   collectionStatus?: import('../../types/models.js').CollectionStatus,
 *   discoveredAt?: string,
 *   discoveryQuery?: string,
 *   discoveryShelfKey?: string
 * }} [options]
 * @returns {import('../../types/models.js').Book}
 */
export function candidateToBook(candidate, options = {}) {
  const now = new Date().toISOString();
  const sources = (candidate.sources || []).map((src) => {
    const { rawPayload: _omitted, ...cleanSource } = src;
    return cleanSource;
  });

  const tags = normalizeBookTags(candidate.tags, { defaultSource: 'rule', maxTags: 14 });
  const subjects = normalizeBookSubjectList(getBookSubjects(candidate), 16);
  const synopsis = cleanBookDescription(getBookSynopsis(candidate)) || undefined;
  const series = normalizeBookSeries(candidate.series ?? /** @type {any} */ (candidate).seriesName);
  const openLibraryWorkKey = normalizeOpenLibraryWorkKey(candidate.openLibraryWorkKey);
  const wikidataQid = normalizeWikidataQid(candidate.wikidataQid);
  const syncedAge = syncTargetAgeRange(
    candidate.targetAgeRange,
    candidate.ageMin,
    candidate.ageMax
  );

  const resolvedStatus = options.collectionStatus || candidate.collectionStatus;
  const resolvedDiscoveredAt = options.discoveredAt || candidate.discoveredAt;
  const resolvedDiscoveryQuery = options.discoveryQuery || candidate.discoveryQuery;
  const resolvedDiscoveryShelfKey = options.discoveryShelfKey || candidate.discoveryShelfKey;

  return {
    id: createId('book'),
    ...(candidate.book_key ? { book_key: candidate.book_key } : {}),
    isbn13: candidate.isbn13,
    ...(candidate.isbn10 ? { isbn10: candidate.isbn10 } : {}),
    ...(openLibraryWorkKey ? { openLibraryWorkKey } : {}),
    ...(wikidataQid ? { wikidataQid } : {}),
    title: candidate.title,
    ...(candidate.subtitle ? { subtitle: candidate.subtitle } : {}),
    authors: candidate.authors.length ? candidate.authors : ['Unknown Author'],
    ...(Array.isArray(candidate.contributors) && candidate.contributors.length > 0
      ? { contributors: candidate.contributors.map((c) => ({ ...c })) }
      : {}),
    ...(candidate.publishedYear ? { publishedYear: candidate.publishedYear } : {}),
    ...(candidate.pageCount ? { pageCount: candidate.pageCount } : {}),
    ...(candidate.format ? { format: candidate.format } : {}),
    ...(syncedAge.targetAgeRange ? { targetAgeRange: syncedAge.targetAgeRange } : {}),
    ...(typeof syncedAge.ageMin === 'number' ? { ageMin: syncedAge.ageMin } : {}),
    ...(typeof syncedAge.ageMax === 'number' ? { ageMax: syncedAge.ageMax } : {}),
    ...(candidate.readingStage ? { readingStage: candidate.readingStage } : {}),
    ...(candidate.readingLevelHint ? { readingLevelHint: candidate.readingLevelHint } : {}),
    subjects,
    tags,
    ...(resolvedStatus ? { collectionStatus: resolvedStatus } : {}),
    ...(candidate.coverUrl ? { coverUrl: candidate.coverUrl } : {}),
    ...(typeof candidate.summaryPitch === 'string' && candidate.summaryPitch.trim()
      ? { summaryPitch: candidate.summaryPitch.trim().slice(0, 240) }
      : {}),
    ...(synopsis ? { synopsis } : {}),
    ...(Array.isArray(candidate.descriptionHighlights) && candidate.descriptionHighlights.length > 0
      ? { descriptionHighlights: candidate.descriptionHighlights }
      : {}),
    ...(series ? { series } : {}),
    ...(normalizeBookLanguage(candidate.language)
      ? { language: normalizeBookLanguage(candidate.language) }
      : {}),
    ...(candidate.dimensions ? { dimensions: candidate.dimensions } : {}),
    ...(candidate.edition ? { edition: candidate.edition } : {}),
    ...(candidate.listPriceAmount !== undefined
      ? { listPriceAmount: candidate.listPriceAmount }
      : {}),
    ...(candidate.listPriceCurrency ? { listPriceCurrency: candidate.listPriceCurrency } : {}),
    ...(candidate.editionCount !== undefined ? { editionCount: candidate.editionCount } : {}),
    ...(candidate.averageRating !== undefined
      ? { averageRating: candidate.averageRating }
      : {}),
    ...(candidate.averageRatingProvider
      ? { averageRatingProvider: candidate.averageRatingProvider }
      : {}),
    ...(candidate.ratingsCount !== undefined ? { ratingsCount: candidate.ratingsCount } : {}),
    ...(candidate.publisher ? { publisher: candidate.publisher } : {}),
    ...(candidate.previewLink ? { previewLink: candidate.previewLink } : {}),
    ...(Array.isArray(candidate.neighbors) && candidate.neighbors.length > 0
      ? { neighbors: candidate.neighbors }
      : {}),
    ...(resolvedDiscoveredAt ? { discoveredAt: resolvedDiscoveredAt } : {}),
    ...(resolvedDiscoveryQuery ? { discoveryQuery: resolvedDiscoveryQuery } : {}),
    ...(resolvedDiscoveryShelfKey ? { discoveryShelfKey: resolvedDiscoveryShelfKey } : {}),
    spineColor: candidate.spineColor || pickDeterministicSpineColor(candidate.isbn13 || candidate.title),
    addedAt: now,
    sources,
  };
}
