/**
 * @fileoverview Normalizes disparate external book metadata payloads (Google Books,
 * Open Library, or custom adapters) into the internal BookCandidate / Book schema,
 * and merges multi-provider records without data loss.
 */

import {
  createId,
  inferLanguageTagFromIsbn,
  normalizeBookLanguage,
  normalizeBookLanguageList,
  normalizeIsbn,
} from '../../types/models.js';
import {
  inferAgeAndStageFromSignals,
  inferLocalTopicTags,
  inferReadingLevelHint,
  sanitizeTagList,
  stripDiacritics,
} from '../tagging/rule-tagger.js';

const SPINE_COLORS = ['teal', 'indigo', 'amber', 'rose', 'emerald'];

/**
 * @typedef {Omit<import('../../types/models.js').Book, 'id' | 'addedAt'> & {
 *   candidateKey: string,
 *   summary?: string,
 *   subjects?: string[],
 *   editionCount?: number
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
 * Infers binding format from raw provider format strings (EN/ES/IT), subjects, and page count.
 * @param {string[]} hints
 * @param {number | undefined} pageCount
 * @returns {import('../../types/models.js').BookFormat}
 */
export function inferBookFormat(hints, pageCount) {
  const joined = stripDiacritics(hints.join(' ')).toLowerCase();
  if (
    /\b(board\s*book|libro de carton|todo carton|cartonato)\b/.test(joined) ||
    (pageCount &&
      pageCount <= 26 &&
      /\b(toddler|baby|bebe|bebes|primera infancia|primi passi|cartone)\b/.test(joined))
  ) {
    return 'board-book';
  }
  if (
    /\b(paperback|softcover|mass market|tapa blanda|rustica|bolsillo|brossura|copertina flessibile)\b/.test(
      joined
    )
  ) {
    return 'paperback';
  }
  if (/\b(hardcover|hardback|tapa dura|cartone|copertina rigida|rilegato)\b/.test(joined)) {
    return 'hardcover';
  }
  return 'hardcover';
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
      if (out.length >= 12) return out;
    }
  }
  return out;
}

/**
 * Infers age range and reading stage from subjects/categories, description, format, and page count.
 * Heuristic age bounds default off unless `autoInferAgeRange: true` or explicit provider age text is found.
 * @param {{ hints: string[], pageCount?: number, format: import('../../types/models.js').BookFormat, autoInferAgeRange?: boolean }} input
 * @returns {{ ageMin?: number, ageMax?: number, readingStage: import('../../types/models.js').ReadingStage }}
 */
export function inferAgeAndStage({ hints, pageCount, format, autoInferAgeRange = false }) {
  return inferAgeAndStageFromSignals({ hints, pageCount, format, autoInferAgeRange });
}

/**
 * Extracts clean topic tags from provider subjects/categories, title, and summary text,
 * keeping raw provider categories separated from curated tags.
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
    summary,
    existingTags,
    maxTags: 8,
    separateCategories: true,
  });
}

/**
 * Separates provider-supplied tags (from categories/subjects/language) from rule-inferred tags
 * (matched only from title/description prose).
 *
 * @param {string[]} tags
 * @param {string[]} rawSubjects
 * @param {string[]} [existingProviderTags]
 * @returns {Record<string, import('../../types/models.js').TagOrigin>}
 */
function buildCandidateTagOrigins(tags, rawSubjects, existingProviderTags = []) {
  const providerTags = new Set(
    extractNormalizedTags(rawSubjects, '', '', existingProviderTags)
  );
  /** @type {Record<string, import('../../types/models.js').TagOrigin>} */
  const origins = {};
  for (const tag of tags) {
    origins[tag] = providerTags.has(tag) ? 'provider' : 'rules';
  }
  return origins;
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
 * If the text is a single long wall of text (> 340 chars) with multiple sentences,
 * groups sentences into balanced 2-3 sentence paragraphs for comfortable reading.
 *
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
 * @param {{ readingLevelHint?: string, tags?: string[], seriesName?: string }} [meta]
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

  // 1. Synthesize series context if known
  if (meta?.seriesName) {
    pushHighlight(`Part of the ${meta.seriesName} series`);
  }

  // 2. Synthesize reading level / stage hint if known
  if (meta?.readingLevelHint) {
    pushHighlight(meta.readingLevelHint);
  }

  // 3. Detect recognized literary awards/accolades in description text without copying narrative sentences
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

    // 4. Synthesize top theme summary only if helpful highlights are sparse
    if (highlights.length < 2 && Array.isArray(meta?.tags) && meta.tags.length > 0) {
      const contentTags = meta.tags
        .map((t) => String(t || '').trim())
        .filter(
          (t) =>
            t &&
            !['board-book', 'picture-book', 'early-reader', 'chapter-book', 'middle-grade'].includes(
              t.toLowerCase()
            )
        )
        .slice(0, 3);
      if (contentTags.length > 0) {
        pushHighlight(`Themes: ${contentTags.join(', ')}`);
      }
    }
  } else if (highlights.length < 2 && Array.isArray(meta?.tags) && meta.tags.length > 0) {
    const contentTags = meta.tags
      .map((t) => String(t || '').trim())
      .filter(
        (t) =>
          t &&
          !['board-book', 'picture-book', 'early-reader', 'chapter-book', 'middle-grade'].includes(
            t.toLowerCase()
          )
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
 * Ensures highlights only appear when they synthesize distinct editorial value.
 *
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

    // Reject substring copies of description text (ignoring short synthesized cues like "Themes: ...")
    if (descNorm && hNorm.length >= 16 && descNorm.includes(hNorm)) {
      continue;
    }

    // Reject close paraphrases / truncated sentence copies of any single description sentence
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
 * Extracts a likely book series/collection name from catalog title or subject tags.
 *
 * @param {string | undefined | null} title
 * @param {string[]} [subjects]
 * @returns {string | undefined}
 */
export function extractSeriesNameFromTitle(title, subjects = []) {
  const cleanTitle = String(title || '').trim();
  if (cleanTitle) {
    // Patterns like "Title (Series Name, Book 2)" or "Title (Series Name #3)"
    const parenMatch = cleanTitle.match(
      /[(\[](?:An?\s+)?([^()\[\]]{3,60}?)(?:,?\s*(?:#|book|vol\.?|volume|part)\s*\d+|\s+series)[)\]]/i
    );
    if (parenMatch && parenMatch[1]) {
      const candidate = parenMatch[1].replace(/[,\-:]+$/, '').trim();
      if (candidate.length >= 3 && !/illustrated|anniversary|edition|reprint/i.test(candidate)) {
        return candidate;
      }
    }

    // Patterns like "(A Pete the Cat Book)" or "(An Elephant & Piggie Book)"
    const parenStoryMatch = cleanTitle.match(
      /[(\[](?:An?\s+)?([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s+(?:Book|Story|Adventure)[)\]]/i
    );
    if (parenStoryMatch && parenStoryMatch[1]) {
      const candidate = parenStoryMatch[1].trim();
      if (candidate.length >= 3 && !/picture|board|chapter|reading/i.test(candidate)) {
        return candidate;
      }
    }

    // Patterns like "Title: A Llama Llama Book" or "Series Name: Title"
    const aBookMatch = cleanTitle.match(/:\s+(?:An?\s+)([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s+(?:Book|Story|Adventure)$/i);
    if (aBookMatch && aBookMatch[1]) {
      const candidate = aBookMatch[1].trim();
      if (candidate.length >= 3 && !/picture|board|chapter|reading/i.test(candidate)) {
        return candidate;
      }
    }

    // Prefix pattern like "Magic Tree House #1: Dinosaurs Before Dark"
    const prefixMatch = cleanTitle.match(/^([A-Z][A-Za-z0-9'&\-\s]{2,36}?)\s*(?:#\s*\d+|:\s*Book\s*\d+)\s*:/i);
    if (prefixMatch && prefixMatch[1]) {
      const candidate = prefixMatch[1].trim();
      if (candidate.length >= 3 && !/chapter|edition|volume/i.test(candidate)) {
        return candidate;
      }
    }
  }

  for (const subj of subjects || []) {
    const s = String(subj || '').trim();
    const match = s.match(/^series\s*:\s*(.+)$/i);
    if (match && match[1]) {
      const clean = match[1].trim().slice(0, 60);
      if (clean.length >= 3) return clean;
    }
  }
  return undefined;
}

/**
 * Normalizes a Google Books API Volume item into a BookCandidate.
 * @param {Record<string, any>} item
 * @param {{ retainRaw?: boolean, fallbackIsbn?: string, autoInferAgeRange?: boolean }} [options]
 * @returns {BookCandidate | null}
 */
export function normalizeGoogleBooksItem(item, options = {}) {
  const info = item && typeof item.volumeInfo === 'object' ? item.volumeInfo : null;
  if (!info || !info.title) return null;

  const title = info.subtitle
    ? `${String(info.title).trim()}: ${String(info.subtitle).trim()}`
    : String(info.title).trim();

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
  const categories = Array.isArray(info.categories)
    ? info.categories.map((/** @type {unknown} */ c) => String(c))
    : [];
  const description = cleanBookDescription(
    info.description || item?.searchInfo?.textSnippet || ''
  );

  const formatHints = [...categories, String(info.printType || ''), title];
  const format = inferBookFormat(formatHints, pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...categories, description],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });
  const cleanedCategories = cleanProviderCategories(categories);

  const links = info.imageLinks || {};
  const coverUrl = sanitizeCoverUrl(
    links.large ||
      links.medium ||
      links.thumbnail ||
      links.small ||
      links.smallThumbnail
  );

  const language = resolveLanguageTag(info.language, isbn13);
  const tags = extractNormalizedTags(categories, description, title);
  const tagOrigins = buildCandidateTagOrigins(tags, categories);
  const readingLevelHint = inferReadingLevelHint({
    readingStage,
    format,
    pageCount,
    tags,
    textCorpus: `${title} ${categories.join(' ')} ${description}`,
  });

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

  const seriesName = extractSeriesNameFromTitle(title, categories);

  /** @type {import('../../types/models.js').ProviderSource} */
  const source = {
    provider: 'google-books',
    ...(cleanGoogleId ? { externalId: cleanGoogleId } : {}),
    fetchedAt: new Date().toISOString(),
    ...(options.retainRaw ? { rawPayload: item } : {}),
  };

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    title,
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    format,
    ...(typeof ageMin === 'number' ? { ageMin } : {}),
    ...(typeof ageMax === 'number' ? { ageMax } : {}),
    readingStage,
    readingLevelHint,
    ...(cleanedCategories.length ? { categories: cleanedCategories } : {}),
    tags,
    tagOrigins,
    ...(coverUrl ? { coverUrl } : {}),
    ...(description ? { summary: description } : {}),
    ...(seriesName ? { seriesName } : {}),
    ...(categories.length ? { subjects: categories.slice(0, 12) } : {}),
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
  };
}

/**
 * Normalizes an Open Library `api/books?jscmd=data` record into a BookCandidate.
 * Only sets `coverUrl` when Open Library explicitly confirms a `cover` object on the record
 * (avoiding blind `covers.openlibrary.org/...?default=false` URLs that 404 in browsers).
 * @param {Record<string, any>} record
 * @param {{ retainRaw?: boolean, queriedIsbn?: string, autoInferAgeRange?: boolean }} [options]
 * @returns {BookCandidate | null}
 */
export function normalizeOpenLibraryDataRecord(record, options = {}) {
  if (!record || typeof record !== 'object' || !record.title) return null;

  const title = record.subtitle
    ? `${String(record.title).trim()}: ${String(record.subtitle).trim()}`
    : String(record.title).trim();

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

  const subjects = Array.isArray(record.subjects)
    ? record.subjects
        .map((/** @type {any} */ s) => String(s?.name || s || '').trim())
        .filter(Boolean)
    : [];

  const physicalFormat = typeof record.physical_format === 'string' ? record.physical_format : '';
  const format = inferBookFormat([physicalFormat, ...subjects, title], pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...subjects],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });
  const cleanedCategories = cleanProviderCategories(subjects);

  const coverObj = record.cover || {};
  const coverUrl = sanitizeCoverUrl(coverObj.large || coverObj.medium || coverObj.small);

  const langTag = resolveLanguageTag(record.languages, isbn13);
  const tags = extractNormalizedTags(subjects, '', title);
  const tagOrigins = buildCandidateTagOrigins(tags, subjects);
  const readingLevelHint = inferReadingLevelHint({
    readingStage,
    format,
    pageCount,
    tags,
    textCorpus: `${title} ${subjects.join(' ')}`,
  });

  const olDescription = cleanBookDescription(
    record.description ||
      (Array.isArray(record.excerpts) && record.excerpts[0]?.text) ||
      record.notes ||
      ''
  );
  const cleanOlDataId = cleanProviderExternalId(
    typeof record.key === 'string' ? record.key : undefined
  );
  const cleanOlWorkId = cleanProviderExternalId(
    typeof record?.works?.[0]?.key === 'string' ? record.works[0].key : undefined
  );
  /** @type {import('../../types/models.js').ProviderSource & { workId?: string }} */
  const source = {
    provider: 'open-library',
    ...(cleanOlDataId ? { externalId: cleanOlDataId } : {}),
    ...(cleanOlWorkId ? { workId: cleanOlWorkId } : {}),
    fetchedAt: new Date().toISOString(),
    ...(options.retainRaw ? { rawPayload: record } : {}),
  };

  const seriesName = extractSeriesNameFromTitle(title, subjects);

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    title,
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    format,
    ...(typeof ageMin === 'number' ? { ageMin } : {}),
    ...(typeof ageMax === 'number' ? { ageMax } : {}),
    readingStage,
    readingLevelHint,
    ...(cleanedCategories.length ? { categories: cleanedCategories } : {}),
    tags,
    tagOrigins,
    ...(coverUrl ? { coverUrl } : {}),
    ...(olDescription ? { summary: olDescription } : {}),
    ...(seriesName ? { seriesName } : {}),
    ...(subjects.length ? { subjects: subjects.slice(0, 12) } : {}),
    ...(langTag ? { language: langTag } : {}),
    spineColor: pickDeterministicSpineColor(isbn13 || title),
    sources: [source],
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

  const subjects = Array.isArray(doc.subject)
    ? doc.subject.slice(0, 20).map((/** @type {unknown} */ s) => String(s))
    : [];
  const formats = Array.isArray(doc.format)
    ? doc.format.map((/** @type {unknown} */ f) => String(f))
    : [];

  const format = inferBookFormat([...formats, ...subjects, title], pageCount);
  const { ageMin, ageMax, readingStage } = inferAgeAndStage({
    hints: [title, ...subjects],
    pageCount,
    format,
    autoInferAgeRange: Boolean(options.autoInferAgeRange),
  });
  const cleanedCategories = cleanProviderCategories(subjects);

  const coverUrl =
    typeof doc.cover_i === 'number' && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
      : undefined;

  const langTag = resolveLanguageTag(doc.language, isbn13, { isWorkLanguageList: true });
  const tags = extractNormalizedTags(subjects, '', title);
  const tagOrigins = buildCandidateTagOrigins(tags, subjects);
  const readingLevelHint = inferReadingLevelHint({
    readingStage,
    format,
    pageCount,
    tags,
    textCorpus: `${title} ${subjects.join(' ')}`,
  });

  const searchSummary = cleanBookDescription(doc.description || doc.first_sentence);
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
  /** @type {import('../../types/models.js').ProviderSource} */
  const source = {
    provider: 'open-library',
    ...(cleanOlSearchId ? { externalId: cleanOlSearchId } : {}),
    fetchedAt: new Date().toISOString(),
    ...(options.retainRaw ? { rawPayload: doc } : {}),
  };

  const seriesName = extractSeriesNameFromTitle(title, subjects);

  return {
    candidateKey: buildCandidateKey(isbn13, title, authors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    title,
    authors,
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    format,
    ...(typeof ageMin === 'number' ? { ageMin } : {}),
    ...(typeof ageMax === 'number' ? { ageMax } : {}),
    readingStage,
    readingLevelHint,
    ...(cleanedCategories.length ? { categories: cleanedCategories } : {}),
    tags,
    tagOrigins,
    ...(coverUrl ? { coverUrl } : {}),
    ...(searchSummary ? { summary: searchSummary } : {}),
    ...(seriesName ? { seriesName } : {}),
    ...(subjects.length ? { subjects: subjects.slice(0, 12) } : {}),
    ...(langTag ? { language: langTag } : {}),
    ...(editionCount !== undefined ? { editionCount } : {}),
    ...(averageRating !== undefined ? { averageRating, averageRatingProvider: 'open-library' } : {}),
    ...(ratingsCount !== undefined ? { ratingsCount } : {}),
    spineColor: pickDeterministicSpineColor(isbn13 || title),
    sources: [source],
  };
}

/**
 * Merges two BookCandidates representing the same edition/work, combining metadata and provenance.
 * @param {BookCandidate} primary
 * @param {BookCandidate} secondary
 * @returns {BookCandidate}
 */
export function mergeBookCandidates(primary, secondary) {
  const mergedTags = sanitizeTagList([...primary.tags, ...secondary.tags], 8);
  const mergedAuthors =
    primary.authors[0] === 'Unknown Author' && secondary.authors[0] !== 'Unknown Author'
      ? secondary.authors
      : Array.from(new Set([...primary.authors, ...secondary.authors])).filter(
          (a) => a !== 'Unknown Author'
        );

  const isbn13 = primary.isbn13 || secondary.isbn13;
  const isbn10 = primary.isbn10 || secondary.isbn10;
  const coverUrl = primary.coverUrl || secondary.coverUrl;
  const publishedYear = primary.publishedYear || secondary.publishedYear;
  const pageCount = primary.pageCount || secondary.pageCount;
  const summary = primary.summary || secondary.summary;
  const readingLevelHint = primary.readingLevelHint || secondary.readingLevelHint;
  const language =
    normalizeBookLanguage(primary.language || secondary.language) || undefined;
  const dimensions = primary.dimensions || secondary.dimensions;
  const averageRating = primary.averageRating !== undefined ? primary.averageRating : secondary.averageRating;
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
  const seriesName = primary.seriesName || secondary.seriesName;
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
  const mergedSubjects = Array.from(
    new Set([...(primary.subjects || []), ...(secondary.subjects || [])])
  ).slice(0, 14);
  const mergedCategories = cleanProviderCategories([
    ...(primary.categories || []),
    ...(secondary.categories || []),
  ]);
  const mergedAgeMin = primary.ageMin !== undefined ? primary.ageMin : secondary.ageMin;
  const mergedAgeMax = primary.ageMax !== undefined ? primary.ageMax : secondary.ageMax;
  /** @type {Record<string, import('../../types/models.js').TagOrigin>} */
  const mergedTagOrigins = {};
  for (const tag of mergedTags) {
    const pOrigin = primary.tagOrigins?.[tag];
    const sOrigin = secondary.tagOrigins?.[tag];
    if (pOrigin === 'provider' || sOrigin === 'provider') {
      mergedTagOrigins[tag] = 'provider';
    } else if (pOrigin) {
      mergedTagOrigins[tag] = pOrigin;
    } else if (sOrigin) {
      mergedTagOrigins[tag] = sOrigin;
    }
  }

  return {
    ...primary,
    candidateKey: buildCandidateKey(isbn13, primary.title, mergedAuthors),
    isbn13,
    ...(isbn10 ? { isbn10 } : {}),
    authors: mergedAuthors.length ? mergedAuthors : ['Unknown Author'],
    ...(publishedYear ? { publishedYear } : {}),
    ...(pageCount ? { pageCount } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    ...(summary ? { summary } : {}),
    ...(descriptionHighlights?.length ? { descriptionHighlights } : {}),
    ...(seriesName ? { seriesName } : {}),
    ...(readingLevelHint ? { readingLevelHint } : {}),
    ...(typeof mergedAgeMin === 'number' ? { ageMin: mergedAgeMin } : {}),
    ...(typeof mergedAgeMax === 'number' ? { ageMax: mergedAgeMax } : {}),
    ...(mergedCategories.length ? { categories: mergedCategories } : {}),
    ...(mergedSubjects.length ? { subjects: mergedSubjects } : {}),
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
    format: primary.format !== 'hardcover' ? primary.format : secondary.format,
    tags: mergedTags,
    ...(Object.keys(mergedTagOrigins).length > 0 ? { tagOrigins: mergedTagOrigins } : {}),
    sources: [...primary.sources, ...secondary.sources],
  };
}

/**
 * Materializes a BookCandidate into a persisted Book entity.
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
  const sources = candidate.sources.map((src) => {
    if (options.retainRaw) return src;
    const { rawPayload: _omitted, ...cleanSource } = src;
    return cleanSource;
  });
  const tags = sanitizeTagList(candidate.tags, 8);
  const categories = cleanProviderCategories(candidate.categories || candidate.subjects || []);
  /** @type {Record<string, import('../../types/models.js').TagOrigin>} */
  const tagOrigins = {};
  if (candidate.tagOrigins) {
    for (const tag of tags) {
      if (candidate.tagOrigins[tag]) {
        tagOrigins[tag] = candidate.tagOrigins[tag];
      }
    }
  }

  const description = cleanBookDescription(candidate.summary || '');
  const resolvedStatus = options.collectionStatus || candidate.collectionStatus;
  const resolvedDiscoveredAt = options.discoveredAt || candidate.discoveredAt;
  const resolvedDiscoveryQuery = options.discoveryQuery || candidate.discoveryQuery;
  const resolvedDiscoveryShelfKey = options.discoveryShelfKey || candidate.discoveryShelfKey;

  return {
    id: createId('book'),
    isbn13: candidate.isbn13,
    ...(candidate.isbn10 ? { isbn10: candidate.isbn10 } : {}),
    title: candidate.title,
    authors: candidate.authors.length ? candidate.authors : ['Unknown Author'],
    ...(candidate.publishedYear ? { publishedYear: candidate.publishedYear } : {}),
    ...(candidate.pageCount ? { pageCount: candidate.pageCount } : {}),
    format: candidate.format,
    ...(typeof candidate.ageMin === 'number' ? { ageMin: candidate.ageMin } : {}),
    ...(typeof candidate.ageMax === 'number' ? { ageMax: candidate.ageMax } : {}),
    readingStage: candidate.readingStage,
    ...(candidate.readingLevelHint ? { readingLevelHint: candidate.readingLevelHint } : {}),
    ...(categories.length ? { categories } : {}),
    tags,
    ...(Object.keys(tagOrigins).length > 0 ? { tagOrigins } : {}),
    ...(resolvedStatus ? { collectionStatus: resolvedStatus } : {}),
    ...(candidate.coverUrl ? { coverUrl: candidate.coverUrl } : {}),
    ...(description ? { description } : {}),
    ...(Array.isArray(candidate.descriptionHighlights) && candidate.descriptionHighlights.length > 0
      ? { descriptionHighlights: candidate.descriptionHighlights }
      : {}),
    ...(candidate.seriesName ? { seriesName: candidate.seriesName } : {}),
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
    ...(candidate.averageRating !== undefined ? { averageRating: candidate.averageRating } : {}),
    ...(candidate.averageRatingProvider
      ? { averageRatingProvider: candidate.averageRatingProvider }
      : {}),
    ...(candidate.ratingsCount !== undefined ? { ratingsCount: candidate.ratingsCount } : {}),
    ...(candidate.publisher ? { publisher: candidate.publisher } : {}),
    ...(candidate.previewLink ? { previewLink: candidate.previewLink } : {}),
    ...(resolvedDiscoveredAt ? { discoveredAt: resolvedDiscoveredAt } : {}),
    ...(resolvedDiscoveryQuery ? { discoveryQuery: resolvedDiscoveryQuery } : {}),
    ...(resolvedDiscoveryShelfKey ? { discoveryShelfKey: resolvedDiscoveryShelfKey } : {}),
    spineColor:
      candidate.spineColor || pickDeterministicSpineColor(candidate.isbn13 || candidate.title),
    addedAt: now,
    sources,
  };
}
