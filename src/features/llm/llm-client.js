/**
 * @fileoverview Frontend LLM client for Library Rotation:
 * Coordinates the three LLM actions with quota-conscious prompt generation and BYOK support:
 * 1. Book Tagging: Extracts categorized tags (interactive formats, developmental themes, concepts) + freeform tags.
 * 2. Smart Rotation Assistant: Analyzes the library and desired rotation criteria to select matching books with explanations.
 * 3. Smart Library Recommendations: Identifies collection gaps or recommends next-read acquisitions based on reader profile.
 */

import { sanitizeTagList, VALID_READING_STAGES } from '../tagging/rule-tagger.js';
import { DEFAULT_LLM_PROMPTS } from '../../config/defaults.js';
import { filterNonRedundantHighlights } from '../catalog/normalizer.js';
import {
  getBookSeriesName,
  getBookSubjects,
  getBookSynopsis,
  getBookTagSlugs,
  isBookLovedForProfile,
  isBookRotatable,
  normalizeBookSeries,
  syncTargetAgeRange,
} from '../../types/models.js';
import { queryLogger } from '../telemetry/query-logger.js';

export const GEMINI_ENRICHMENT_PROMPT_VERSION = '2026-11-v3';
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

/**
 * Checks whether a proxied server response succeeded (handles HTTP 200 error payloads).
 * @param {Response | null | undefined} res
 * @param {any} data
 * @returns {boolean}
 */
export function isApiResponseOk(res, data) {
  if (!res || !res.ok) return false;
  if (data && typeof data === 'object' && data.ok === false) return false;
  return true;
}

/**
 * @param {unknown} rawModel
 * @returns {string}
 */
function resolveDefaultGeminiModel(rawModel) {
  const clean = typeof rawModel === 'string' ? rawModel.trim() : '';
  if (!clean || clean === 'gemini-2.5-flash' || clean === 'gemini-3.8-flash') {
    return DEFAULT_GEMINI_MODEL;
  }
  return clean;
}

export const INTERACTIVE_FORMAT_CATEGORIES = Object.freeze([
  { id: 'lift-the-flap', label: 'Lift-the-Flap' },
  { id: 'slide-and-see', label: 'Slide-and-See / Sliders' },
  { id: 'touch-and-feel', label: 'Touch & Feel / Textures' },
  { id: 'sound-music-book', label: 'Musical / Sound Book' },
  { id: 'pop-up', label: 'Pop-Up Book' },
  { id: 'puppet-book', label: 'Finger / Hand Puppet' },
  { id: 'board-book', label: 'Sturdy Board Book' },
  { id: 'bath-book', label: 'Waterproof / Bath Book' },
  { id: 'search-and-find', label: 'Search & Find / I-Spy' },
  { id: 'tabbed-book', label: 'Tabbed / Shaped Pages' },
]);

export const DEVELOPMENTAL_THEME_CATEGORIES = Object.freeze([
  { id: 'bedtime', label: 'Bedtime & Sleep' },
  { id: 'potty-training', label: 'Potty & Growing Up' },
  { id: 'feelings-emotions', label: 'Feelings & Emotions (SEL)' },
  { id: 'friendship-sharing', label: 'Friendship & Sharing' },
  { id: 'family', label: 'Family & Siblings' },
  { id: 'daily-routines', label: 'Daily Routines & Habits' },
  { id: 'kindness', label: 'Kindness & Empathy' },
  { id: 'mindfulness', label: 'Calm & Mindfulness' },
  { id: 'milestones', label: 'Starting School & Milestones' },
]);

export const CONCEPT_CATEGORIES = Object.freeze([
  { id: 'alphabet', label: 'Alphabet & Phonics' },
  { id: 'counting-numbers', label: 'Numbers & Counting' },
  { id: 'shapes', label: 'Shapes & Patterns' },
  { id: 'colors', label: 'Colors & Visuals' },
  { id: 'opposites', label: 'Opposites & Contrasts' },
  { id: 'first-words', label: 'First Words & Vocabulary' },
  { id: 'animals', label: 'Animals & Pets' },
  { id: 'nature', label: 'Nature & Seasons' },
  { id: 'space', label: 'Space & Astronomy' },
  { id: 'vehicles', label: 'Vehicles & Machines' },
  { id: 'dinosaurs', label: 'Dinosaurs & Fossils' },
  { id: 'science-stem', label: 'STEM & Everyday Science' },
  { id: 'food', label: 'Food & Cooking' },
  { id: 'art-music', label: 'Art, Music & Rhyme' },
]);

/**
 * Extracts and parses a JSON object or array from raw model text (tolerating markdown code fences).
 * @param {string} rawText
 * @returns {any}
 */
export function extractJsonFromText(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Try parsing directly first
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    // Attempt to locate first JSON structure: object '{' or array '['
    const firstBrace = cleaned.indexOf('{');
    const firstBracket = cleaned.indexOf('[');
    let startIdx = -1;
    let endIdx = -1;

    if (firstBrace >= 0 && (firstBracket < 0 || firstBrace < firstBracket)) {
      startIdx = firstBrace;
      endIdx = cleaned.lastIndexOf('}');
    } else if (firstBracket >= 0) {
      startIdx = firstBracket;
      endIdx = cleaned.lastIndexOf(']');
    }

    if (startIdx >= 0 && endIdx > startIdx) {
      const candidate = cleaned.slice(startIdx, endIdx + 1);
      try {
        return JSON.parse(candidate);
      } catch (innerErr) {
        throw new Error(
          `Could not extract valid JSON from LLM output: ${innerErr instanceof Error ? innerErr.message : String(innerErr)}`
        );
      }
    }

    throw new Error('Could not extract valid JSON from LLM response.');
  }
}

/**
 * Checks if the backend server has a Gemini API key configured in its environment.
 */
export async function checkServerLlmStatus() {
  try {
    const res = await fetch('/api/llm/status');
    if (!res.ok) return { ok: false, serverKeyConfigured: false };
    return await res.json();
  } catch (_) {
    return { ok: false, serverKeyConfigured: false };
  }
}

/**
 * Resolves whether an external AI companion agent is configured and ready given
 * app settings and the server `/api/llm/status` response.
 *
 * @param {import('../../types/models.js').AppSettings | null | undefined} settings
 * @param {{ ok?: boolean, serverKeyConfigured?: boolean, defaultModel?: string } | null | undefined} serverStatus
 * @returns {{ connected: boolean, provider: string, providerLabel: string, reason: 'ready' | 'missing-key' | 'missing-endpoint' }}
 */
export function resolveLlmAgentStatus(settings, serverStatus) {
  const provider = settings?.llmProvider || 'server-gemini';
  if (provider === 'byok-gemini') {
    const hasKey = Boolean(settings?.llmApiKey && settings.llmApiKey.trim());
    return {
      connected: hasKey,
      provider,
      providerLabel: 'Gemini (Personal Key)',
      reason: hasKey ? 'ready' : 'missing-key',
    };
  }
  if (provider === 'byok-openai') {
    const hasKey = Boolean(settings?.llmApiKey && settings.llmApiKey.trim());
    return {
      connected: hasKey,
      provider,
      providerLabel: 'AI Companion (Custom Key)',
      reason: hasKey ? 'ready' : 'missing-key',
    };
  }
  if (provider === 'cloudflare-worker') {
    const hasUrl = Boolean(settings?.llmCloudflareUrl && settings.llmCloudflareUrl.trim());
    return {
      connected: hasUrl,
      provider,
      providerLabel: 'Gemini (Worker Proxy)',
      reason: hasUrl ? 'ready' : 'missing-endpoint',
    };
  }
  const serverReady = Boolean(serverStatus?.serverKeyConfigured);
  return {
    connected: serverReady,
    provider: 'server-gemini',
    providerLabel: serverStatus?.defaultModel ? `Gemini (${serverStatus.defaultModel})` : 'Gemini Agent',
    reason: serverReady ? 'ready' : 'missing-key',
  };
}

/**
 * Sends a lightweight 5-token query to verify connection to the configured LLM provider.
 * @param {import('../../types/models.js').AppSettings} settings
 */
export async function testLlmConnection(settings) {
  const provider = settings.llmProvider || 'server-gemini';
  const payload = {
    task: 'test',
    prompt: 'Reply ONLY with JSON: {"status":"connected","provider":"ok"}',
    systemInstruction: 'You are a test probe. Respond with compact JSON.',
    provider,
    model: resolveDefaultGeminiModel(settings.llmModel),
    endpointUrl:
      provider === 'cloudflare-worker'
        ? settings.llmCloudflareUrl
        : provider === 'byok-openai'
          ? settings.llmBaseUrl
          : '',
    apiKey: settings.llmApiKey || '',
    jsonMode: true,
  };

  const service = provider === 'byok-openai' ? 'openai' : 'gemini';
  const startTime = Date.now();

  try {
    const res = await fetch('/api/llm/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      try {
        queryLogger?.recordQuery?.({
          service,
          endpoint: `Connection Test (${payload.model})`,
          status: res.status,
          statusText: 'Invalid Response',
          latencyMs: Date.now() - startTime,
        });
      } catch (_) {}
      return {
        ok: false,
        error: 'INVALID_SERVER_RESPONSE',
        message: `Server returned non-JSON response (HTTP ${res.status}). If using a custom proxy or worker, verify the endpoint URL.`,
      };
    }

    try {
      queryLogger?.recordQuery?.({
        service,
        endpoint: `Connection Test (${data?.modelUsed || payload.model})`,
        status: res.ok && data?.ok ? 200 : res.status || 500,
        statusText: res.ok && data?.ok ? 'OK' : data?.error || 'Connection Failed',
        latencyMs: Date.now() - startTime,
        error: !data?.ok ? data?.message : undefined,
      });
    } catch (_) {}

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data?.error || 'CONNECTION_FAILED',
        message: data?.message || `HTTP ${res.status}: Connection failed.`,
      };
    }

    return {
      ok: true,
      message: `Successfully connected to ${data.modelUsed || payload.model} via ${data.providerUsed || provider}!`,
    };
  } catch (err) {
    try {
      queryLogger?.recordQuery?.({
        service,
        endpoint: `Connection Test (${payload.model})`,
        status: 0,
        statusText: 'Network Error',
        latencyMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err),
      });
    } catch (_) {}
    return {
      ok: false,
      error: 'NETWORK_ERROR',
      message: `Network error connecting to LLM service: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Dispatches an LLM query to /api/llm/generate with settings-based routing.
 * @param {import('../../types/models.js').AppSettings} settings
 * @param {Record<string, unknown>} queryParams
 */
async function dispatchLlmQuery(settings, queryParams) {
  const provider = settings.llmProvider || 'server-gemini';
  const service = provider === 'byok-openai' ? 'openai' : 'gemini';
  const taskName = String(queryParams.task || 'generate');
  const modelName = resolveDefaultGeminiModel(settings.llmModel);
  const endpointLabel = `${taskName} (${modelName})`;
  const startTime = Date.now();

  const endpointUrl =
    provider === 'cloudflare-worker'
      ? settings.llmCloudflareUrl
      : provider === 'byok-openai'
        ? settings.llmBaseUrl
        : '';

  const body = {
    ...queryParams,
    provider,
    model: modelName,
    endpointUrl,
    apiKey: settings.llmApiKey || '',
    jsonMode: queryParams.jsonMode !== false,
  };

  let res;
  let text = '';
  try {
    res = await fetch('/api/llm/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    text = await res.text();
  } catch (fetchErr) {
    try {
      queryLogger?.recordQuery?.({
        service,
        endpoint: endpointLabel,
        status: 0,
        statusText: 'Network Error',
        latencyMs: Date.now() - startTime,
        error: fetchErr instanceof Error ? fetchErr.message : String(fetchErr),
      });
    } catch (_) {}
    throw fetchErr;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    try {
      queryLogger?.recordQuery?.({
        service,
        endpoint: endpointLabel,
        status: res.status,
        statusText: 'Invalid JSON',
        latencyMs: Date.now() - startTime,
      });
    } catch (_) {}
    const error = new Error(
      `Server returned non-JSON response (HTTP ${res.status}). If using a custom proxy or worker, verify the endpoint URL.`
    );
    // @ts-ignore
    error.status = res.status;
    // @ts-ignore
    error.code = 'INVALID_SERVER_RESPONSE';
    throw error;
  }

  try {
    queryLogger?.recordQuery?.({
      service,
      endpoint: endpointLabel,
      status: res.ok && data?.ok ? 200 : res.status || 500,
      statusText: res.ok && data?.ok ? 'OK' : data?.error || 'Failed',
      latencyMs: Date.now() - startTime,
      error: !data?.ok ? data?.message : undefined,
    });
  } catch (_) {}

  if (!res.ok || !data.ok) {
    const error = new Error(data?.message || `LLM query failed (HTTP ${res.status})`);
    // @ts-ignore
    error.status = data?.status || res.status;
    // @ts-ignore
    error.code = data?.error;
    throw error;
  }

  return data;
}

/**
 * ACTION 1: Queries the LLM to categorize and tag a book record:
 * Returns both category-based tags (interactive format, developmental themes, concepts)
 * and curated free-form topical tags.
 *
 * @param {import('../../types/models.js').Book | Record<string, any>} book
 * @param {import('../../types/models.js').AppSettings} settings
 */
export async function queryBookCategorizedTags(book, settings) {
  const rawDesc = getBookSynopsis(book).slice(0, 700);
  const existingSeries = getBookSeriesName(book);
  const prompt = JSON.stringify({
    title: book.title,
    authors: book.authors || [],
    format: book.format || 'hardcover',
    pageCount: book.pageCount || null,
    publishedYear: book.publishedYear || null,
    existingTags: getBookTagSlugs(book),
    existingSeries: existingSeries || null,
    description: rawDesc,
    subjects: getBookSubjects(book).slice(0, 8),
  });

  const formatList = INTERACTIVE_FORMAT_CATEGORIES.map((c) => c.id).join(', ');
  const themeList = DEVELOPMENTAL_THEME_CATEGORIES.map((c) => c.id).join(', ');
  const conceptList = CONCEPT_CATEGORIES.map((c) => c.id).join(', ');
  const customDirective = String(settings?.llmPrompts?.bookEnrichment || DEFAULT_LLM_PROMPTS.bookEnrichment).trim();

  const systemInstruction = `You are a specialist children's & family librarian cataloging books.
${customDirective}
Analyze the provided book metadata in ONE consolidated response and return valid JSON with:
1. "interactiveFormats": Array of applicable format/sensory tags selected ONLY from [${formatList}]. Omit if none apply.
2. "developmentalThemes": Array of emotional/social/routine tags selected ONLY from [${themeList}].
3. "concepts": Array of early learning concept tags selected ONLY from [${conceptList}].
4. "freeform": Array of 2 to 5 specific, high-value, lowercase hyphenated topic tags (e.g. "woodland-animals", "bedtime-rituals", "snowy-day", "ocean-creatures").
5. "readingStage": One of ["board-toddler", "picture-book", "early-reader", "chapter-book", "middle-grade", "teen-ya", "adult"].
6. "readingLevelHint": Concise read-aloud pacing note (e.g. "Sensory & Interactive · ~3–5 min" or "Storytime Read-Aloud · Rhyming verse · ~5–7 min").
7. "descriptionHighlights": Array of 2 to 3 concise editorial takeaways (each <= 12 words, plain text) ONLY when the description is long (>280 chars). NEVER copy or paraphrase sentences from the description — summarize read-aloud appeal, tone, or educational value instead, or return [].
8. "seriesName": Official series/collection name if this book belongs to a series, or empty string "" if standalone.
9. "seriesNumber": Optional integer/string installment number in the series if known, or null.
10. "targetAgeMin": Optional minimum recommended age integer (0..18) or null.
11. "targetAgeMax": Optional maximum recommended age integer (0..18) or null.
12. "targetAgeLabel": Optional short age guidance label (e.g. "Ages 3–6") or empty string.
13. "synopsis": Optional 1-2 sentence spoiler-free book synopsis ONLY if existing description is empty or < 60 chars, otherwise "".

Respond ONLY with valid JSON.`;

  const response = await dispatchLlmQuery(settings, {
    task: 'book-tagging',
    prompt: `Analyze, tag, and summarize this book in one JSON response: ${prompt}`,
    systemInstruction,
    jsonMode: true,
  });

  const result = response.data || {};
  const interactiveFormats = sanitizeTagList(Array.isArray(result.interactiveFormats) ? result.interactiveFormats : [], 6);
  const developmentalThemes = sanitizeTagList(Array.isArray(result.developmentalThemes) ? result.developmentalThemes : [], 6);
  const concepts = sanitizeTagList(Array.isArray(result.concepts) ? result.concepts : [], 6);
  const freeform = sanitizeTagList(Array.isArray(result.freeform) ? result.freeform : [], 6);

  const combinedTags = sanitizeTagList(
    [...interactiveFormats, ...developmentalThemes, ...concepts, ...freeform],
    12
  );

  const validStage =
    typeof result.readingStage === 'string' && VALID_READING_STAGES.has(result.readingStage)
      ? result.readingStage
      : book.readingStage || 'picture-book';

  const rawHighlights = Array.isArray(result.descriptionHighlights)
    ? Array.from(
        new Set(
          result.descriptionHighlights
            .map((/** @type {unknown} */ h) => String(h || '').replace(/^[•\-*]\s*/, '').trim().slice(0, 110))
            .filter((/** @type {string} */ h) => h.length >= 6)
        )
      ).slice(0, 4)
    : [];
  const descriptionHighlights = filterNonRedundantHighlights(rawHighlights, rawDesc);

  const seriesName =
    typeof result.seriesName === 'string' && result.seriesName.trim()
      ? result.seriesName.trim().slice(0, 80)
      : '';
  const series = seriesName
    ? normalizeBookSeries(
        {
          name: seriesName,
          ...(result.seriesNumber !== undefined && result.seriesNumber !== null && String(result.seriesNumber).trim()
            ? { number: result.seriesNumber }
            : {}),
          source: 'gemini',
        },
        'gemini'
      )
    : undefined;

  const parsedAgeMin =
    typeof result.targetAgeMin === 'number' && Number.isFinite(result.targetAgeMin)
      ? Math.max(0, Math.min(18, Math.round(result.targetAgeMin)))
      : undefined;
  const parsedAgeMax =
    typeof result.targetAgeMax === 'number' && Number.isFinite(result.targetAgeMax)
      ? Math.max(parsedAgeMin ?? 0, Math.min(18, Math.round(result.targetAgeMax)))
      : undefined;
  const ageSynced = syncTargetAgeRange(
    typeof result.targetAgeLabel === 'string' && result.targetAgeLabel.trim()
      ? { min: parsedAgeMin, max: parsedAgeMax, label: result.targetAgeLabel.trim(), source: 'gemini' }
      : undefined,
    parsedAgeMin,
    parsedAgeMax,
    parsedAgeMin !== undefined || parsedAgeMax !== undefined ? 'gemini' : undefined
  );

  const synopsis =
    typeof result.synopsis === 'string' && result.synopsis.trim().length >= 24
      ? result.synopsis.trim().slice(0, 800)
      : '';

  return {
    interactiveFormats,
    developmentalThemes,
    concepts,
    freeform,
    allTags: combinedTags,
    readingStage: validStage,
    readingLevelHint: typeof result.readingLevelHint === 'string' ? result.readingLevelHint : '',
    descriptionHighlights,
    seriesName,
    ...(series ? { series } : {}),
    ...(ageSynced.targetAgeRange ? { targetAgeRange: ageSynced.targetAgeRange } : {}),
    ...(synopsis ? { synopsis } : {}),
    promptVersion: GEMINI_ENRICHMENT_PROMPT_VERSION,
    modelUsed: response.modelUsed,
    rawPayload: result,
  };
}

/**
 * Formats and compacts a candidate books collection to minimize tokens and stay quota-friendly.
 * @param {import('../../types/models.js').Book[]} books
 * @param {number} [limit=45]
 * @param {Set<string>} [readBookIds]
 * @param {Set<string>} [activeBookIds]
 * @param {string} [profileId]
 */
export function formatCompactCandidateBooks(
  books,
  limit = 45,
  readBookIds = new Set(),
  activeBookIds = new Set(),
  profileId
) {
  return (books || [])
    .filter((b) => !b.excludeFromRotations && b.collectionStatus !== 'wishlist')
    .slice(0, limit)
    .map((b) => ({
      id: b.id,
      title: b.title,
      author: b.authors[0] || 'Unknown',
      format: b.format,
      age: b.targetAgeRange?.label || `${b.ageMin ?? 1}-${b.ageMax ?? 6}`,
      stage: b.readingStage,
      tags: getBookTagSlugs(b).slice(0, 5),
      loved: isBookLovedForProfile(b, profileId),
      read: readBookIds.has(b.id),
      onShelfNow: activeBookIds.has(b.id),
    }));
}

/**
 * ACTION 2: Smart Library Rotation Assistant
 * Takes library information and desired rotation criteria (description/objective, book count, reader age)
 * and returns the exact books from the library that should be included on the rotation, with reasons.
 *
 * @param {{
 *   libraryBooks: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   rules: { count: number, objective: string, requiredFormat?: string },
 *   rotations: import('../../types/models.js').RotationList[],
 *   settings: import('../../types/models.js').AppSettings
 * }} params
 */
export async function querySmartRotationPlan(params) {
  const { libraryBooks, profile, rules, rotations, settings } = params;
  const targetCount = Math.max(1, Math.min(20, Number(rules.count) || 5));

  // Filter to rotatable books
  const rotatableBooks = libraryBooks.filter((b) => isBookRotatable(b));
  if (rotatableBooks.length === 0) {
    throw new Error('No rotatable books available in the family library.');
  }

  // Active shelf book IDs to note
  const activeRotation = rotations.find((r) => r.profileId === profile.id && r.status === 'active');
  const activeBookIds = new Set(activeRotation ? activeRotation.bookIds : []);

  // Cooldown & read history
  const readBookIds = new Set(profile.readHistoryBookIds || []);

  // Compact candidates pool to at most 45 to be quota-friendly and fast
  // Sort candidate pool prioritizing unread books, matching themes, and off-shelf books
  const objectiveLower = (rules.objective || '').toLowerCase();
  const sortedCandidates = [...rotatableBooks].sort((a, b) => {
    // If objective mentions format or tags, boost matches
    const aMatch = getBookTagSlugs(a).some((t) => objectiveLower.includes(t)) || Boolean(a.format && objectiveLower.includes(a.format));
    const bMatch = getBookTagSlugs(b).some((t) => objectiveLower.includes(t)) || Boolean(b.format && objectiveLower.includes(b.format));
    if (aMatch && !bMatch) return -1;
    if (!aMatch && bMatch) return 1;

    // Boost books not currently on active shelf
    const aActive = activeBookIds.has(a.id);
    const bActive = activeBookIds.has(b.id);
    if (!aActive && bActive) return -1;
    if (aActive && !bActive) return 1;

    return 0;
  });

  const candidatesPool = formatCompactCandidateBooks(
    sortedCandidates,
    30,
    readBookIds,
    activeBookIds,
    profile?.id
  );

  const rotationDirective = String(settings?.llmPrompts?.rotationCuration || DEFAULT_LLM_PROMPTS.rotationCuration).trim();
  const systemInstruction = `You are an expert children's librarian and rotation curator designing a balanced home bookshelf for a child reader.
${rotationDirective}
Reader: ${profile.name}, Age ${profile.age} years old (${profile.readingStage}).
Favorite Topics: ${(profile.favoriteTopics || []).join(', ') || 'general children topics'}.
Target Shelf Count: ${targetCount} books.
${settings.llmCustomPromptHint ? `Parenting/Educational Focus: ${settings.llmCustomPromptHint}` : ''}

You MUST select up to ${targetCount} books strictly from the provided candidate library that genuinely match the requested theme/objective.
Do NOT pad the list with unrelated books just to reach ${targetCount} — if fewer books match, return only the relevant matches and briefly note in "curatorNote" that parents can add more anytime.
Return a JSON object:
{
  "themeTitle": "Engaging 2-5 word shelf title",
  "curatorNote": "1-2 sentences explaining why this curated collection supports the child's development and variety.",
  "selectedBooks": [
    {
      "bookId": "exact string ID from candidates",
      "title": "book title",
      "reason": "Specific 1-sentence reason why this book fits this rotation objective and age ${profile.age}"
    }
  ]
}`;

  const userPrompt = JSON.stringify({
    desiredRotationObjective: rules.objective || 'Balanced developmental storytime rotation with variety',
    requiredFormatPreference: rules.requiredFormat && rules.requiredFormat !== 'any' ? rules.requiredFormat : 'any format',
    candidateBooksInLibrary: candidatesPool,
  });

  const response = await dispatchLlmQuery(settings, {
    task: 'rotation-curator',
    prompt: `Please select the best ${targetCount} books for this rotation: ${userPrompt}`,
    systemInstruction,
    jsonMode: true,
  });

  const data = response.data || {};
  const selectedList = Array.isArray(data.selectedBooks) ? data.selectedBooks : [];

  // Validate that selected IDs actually exist in library
  const libraryById = new Map(libraryBooks.map((b) => [b.id, b]));
  const validatedSelections = [];

  for (const item of selectedList) {
    if (item && item.bookId && libraryById.has(item.bookId)) {
      validatedSelections.push({
        bookId: item.bookId,
        book: libraryById.get(item.bookId),
        title: item.title || libraryById.get(item.bookId)?.title,
        reason: item.reason || 'Selected for developmental balance and variety.',
      });
    }
  }

  // Fallback: If LLM returned fewer than targetCount due to hallucinations, pad with top candidates
  if (validatedSelections.length < targetCount) {
    const selectedSet = new Set(validatedSelections.map((s) => s.bookId));
    for (const cand of candidatesPool) {
      if (!selectedSet.has(cand.id)) {
        const book = libraryById.get(cand.id);
        if (book) {
          validatedSelections.push({
            bookId: cand.id,
            book,
            title: book.title,
            reason: 'Selected to complete shelf count with balanced variety.',
          });
          selectedSet.add(cand.id);
          if (validatedSelections.length >= targetCount) break;
        }
      }
    }
  }

  return {
    themeTitle: data.themeTitle || rules.objective || 'Curated Rotation Shelf',
    curatorNote: data.curatorNote || `Carefully curated for ${profile.name} (Age ${profile.age}).`,
    selectedBooks: validatedSelections.slice(0, targetCount),
    modelUsed: response.modelUsed,
  };
}

/**
 * ACTION 3: Smart Library Recommendations
 * Passes current library information and asks for X book recommendations + reasons to:
 * - Fill missing gaps (interactive formats, missing themes, underrepresented topics)
 * - Provide similar books to what the reader already loves
 * - Support age progression & next developmental stages
 *
 * @param {{
 *   libraryBooks: import('../../types/models.js').Book[],
 *   profile: import('../../types/models.js').ChildProfile,
 *   goal: 'gaps' | 'similar-favorites' | 'next-stage' | 'custom',
 *   customPrompt?: string,
 *   count?: number,
 *   settings: import('../../types/models.js').AppSettings
 * }} params
 */
export async function queryLibraryRecommendations(params) {
  const { libraryBooks, profile, goal = 'gaps', customPrompt = '', count = 4, settings } = params;
  const targetCount = Math.max(2, Math.min(8, Number(count) || 4));

  // Compute compact summary of collection
  const totalBooks = libraryBooks.length;
  const lovedBooks = libraryBooks
    .filter((b) => isBookLovedForProfile(b, profile?.id))
    .map((b) => `"${b.title}" by ${b.authors[0] || 'Unknown'} (${getBookTagSlugs(b).slice(0, 3).join(', ')})`);

  // Count top topics in library
  const topicFrequency = /** @type {Record<string, number>} */ ({});
  for (const b of libraryBooks) {
    for (const t of getBookTagSlugs(b)) {
      topicFrequency[t] = (topicFrequency[t] || 0) + 1;
    }
  }
  const topTopics = Object.entries(topicFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([topic, count]) => `${topic} (${count})`);

  const formatCounts = {
    'board-book': libraryBooks.filter((b) => b.format === 'board-book').length,
    'hardcover': libraryBooks.filter((b) => b.format === 'hardcover').length,
    'paperback': libraryBooks.filter((b) => b.format === 'paperback').length,
  };

  const sampleTitles = libraryBooks.slice(0, 15).map((b) => `"${b.title}"`);

  let goalDescription = '';
  switch (goal) {
    case 'gaps':
      goalDescription = `Identify underrepresented genres, formats (e.g. lift-the-flap, sensory books), topics, or skill areas missing from the collection, and suggest ${targetCount} real, award-winning or beloved children's books that fill these gaps.`;
      break;
    case 'similar-favorites':
      goalDescription = `Based on the reader's favorite/loved books (${lovedBooks.join('; ') || sampleTitles.join('; ')}), suggest ${targetCount} new books with similar charm, storytelling style, or humor that the child will adore.`;
      break;
    case 'next-stage':
      goalDescription = `Recommend ${targetCount} bridge books that prepare ${profile.name} (currently Age ${profile.age}, ${profile.readingStage}) for the next developmental reading stage, with slightly richer narrative and vocabulary.`;
      break;
    case 'custom':
    default:
      goalDescription = customPrompt || `Recommend ${targetCount} wonderful children's books tailored for ${profile.name}.`;
      break;
  }

  const recsDirective = String(settings?.llmPrompts?.libraryRecommendations || DEFAULT_LLM_PROMPTS.libraryRecommendations).trim();
  const systemInstruction = `You are an acclaimed children's literature advisor and family library consultant.
${recsDirective}
You must recommend ${targetCount} REAL, published, widely available children's books. Do NOT invent fictional books.
Child Reader: ${profile.name}, Age ${profile.age} years old (${profile.readingStage}).
Favorite Topics: ${(profile.favoriteTopics || []).join(', ') || 'early childhood topics'}.
${settings.llmCustomPromptHint ? `Family Preferences: ${settings.llmCustomPromptHint}` : ''}

Goal: ${goalDescription}

Return ONLY valid JSON matching this schema:
{
  "summary": "1-2 sentences assessing the reader's current library and explaining the strategy behind these recommendations.",
  "recommendations": [
    {
      "title": "Exact Real Book Title",
      "author": "Author Full Name",
      "ageRange": "e.g. 2–5",
      "readingStage": "board-toddler | picture-book | early-reader | chapter-book | middle-grade | teen-ya | adult",
      "category": "e.g. Interactive / Sensory or Bedtime / SEL or Nature / Science",
      "reason": "1-2 sentences explaining why this book resonates with ${profile.name}",
      "gapFilled": "Short phrase explaining what gap or growth it brings (e.g. 'Adds tactile flap exploration' or 'Expands emotional vocabulary')"
    }
  ]
}`;

  const collectionSnapshot = JSON.stringify({
    totalBooksInLibrary: totalBooks,
    formats: formatCounts,
    topTopicsCovered: topTopics,
    lovedBooksSample: lovedBooks.slice(0, 8),
    recentBooksSample: sampleTitles,
    childProfile: {
      name: profile.name,
      age: profile.age,
      readingStage: profile.readingStage,
      favoriteTopics: profile.favoriteTopics || [],
    },
    userRequest: customPrompt || goalDescription,
  });

  const response = await dispatchLlmQuery(settings, {
    task: 'collection-recommendations',
    prompt: `Analyze our current family library and generate ${targetCount} book recommendations:\n${collectionSnapshot}`,
    systemInstruction,
    jsonMode: true,
  });

  const data = response.data || {};
  const recommendations = Array.isArray(data.recommendations) ? data.recommendations : [];

  return {
    summary: data.summary || `Personalized recommendations for ${profile.name} (Age ${profile.age}).`,
    recommendations: recommendations.slice(0, targetCount),
    modelUsed: response.modelUsed,
  };
}

/**
 * Generates a subtle corner watercolor spot illustration for a Collection Preset using Gemini
 * (`gemini-3.1-flash-lite-image`) via `/api/llm/generate-image`.
 *
 * @param {{
 *   title: string,
 *   description?: string,
 *   promptTemplate?: string,
 *   settings: import('../../types/models.js').AppSettings
 * }} params
 * @returns {Promise<{ dataUrl: string, modelUsed?: string, providerUsed?: string }>}
 */
export async function generatePresetIllustrationImage(params) {
  const { title, description = '', promptTemplate = '', settings } = params;
  const provider = settings?.llmProvider || 'server-gemini';

  if (provider === 'byok-openai') {
    throw new Error(
      'Custom OpenAI-compatible endpoints do not support preset corner image generation. Switch to Gemini in Settings > AI Assistant.'
    );
  }

  const baseTemplate =
    promptTemplate.trim() ||
    'Subtle editorial storybook watercolor spot illustration in the top-right corner on a clean solid #FAF6EE warm cream background for "{title}" ({description}). Delicate hand-painted matte botanical and literary charm, generous empty margin across bottom-left for seamless blending, zero text, zero borders.';

  const builtPrompt = baseTemplate
    .replace(/\{title\}/gi, title.trim())
    .replace(/\{description\}/gi, description.trim() || title.trim());

  const startTime = Date.now();
  const res = await fetch('/api/llm/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: builtPrompt,
      apiKey: settings?.llmApiKey || '',
      aspectRatio: '1:1',
    }),
  });

  let data;
  try {
    data = await res.json();
  } catch (_) {
    throw new Error('Unexpected response from illustration generation server.');
  }

  try {
    queryLogger?.recordQuery?.({
      service: 'gemini',
      endpoint: 'Preset Illustration (gemini-3.1-flash-lite-image)',
      status: data?.ok ? 200 : data?.status || res.status,
      statusText: data?.ok ? 'OK' : data?.error || 'Error',
      latencyMs: Date.now() - startTime,
    });
  } catch (_) {}

  if (!data?.ok || !data?.dataUrl) {
    throw new Error(data?.message || data?.error || 'Failed to generate illustration image.');
  }

  return {
    dataUrl: data.dataUrl,
    modelUsed: data.modelUsed,
    providerUsed: data.providerUsed,
  };
}

/**
 * Computes L2-normalized dense embeddings for a list of strings via `/api/llm/embed` (`gemini-embedding-2`).
 *
 * @param {{
 *   texts: string[],
 *   settings?: import('../../types/models.js').AppSettings | null,
 *   taskType?: 'SEMANTIC_SIMILARITY' | 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' | 'CLUSTERING',
 *   outputDimensionality?: number
 * }} params
 * @returns {Promise<{
 *   ok: boolean,
 *   vectors: number[][],
 *   dimensions?: number,
 *   modelUsed?: string,
 *   providerUsed?: string,
 *   error?: string,
 *   message?: string,
 *   status?: number
 * }>}
 */
export async function embedTextsWithLlm({
  texts,
  settings = null,
  taskType = 'SEMANTIC_SIMILARITY',
  outputDimensionality,
}) {
  const cleanTexts = Array.isArray(texts)
    ? texts.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  if (cleanTexts.length === 0) {
    return { ok: true, vectors: [], dimensions: 0 };
  }

  const startTime = Date.now();
  try {
    const res = await fetch('/api/llm/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: cleanTexts,
        model: 'gemini-embedding-2',
        apiKey: settings?.llmApiKey || '',
        taskType,
        ...(typeof outputDimensionality === 'number' ? { outputDimensionality } : {}),
      }),
    });

    const data = await res.json();
    try {
      queryLogger?.recordQuery?.({
        service: 'gemini',
        endpoint: `Embeddings (${data?.modelUsed || 'gemini-embedding-2'} · ${cleanTexts.length} items)`,
        status: data?.ok ? 200 : data?.status || res.status || 500,
        statusText: data?.ok ? 'OK' : data?.error || 'Error',
        latencyMs: Date.now() - startTime,
        error: !data?.ok ? data?.message : undefined,
      });
    } catch (_) {}

    if (!res.ok || !data?.ok || !Array.isArray(data?.vectors)) {
      return {
        ok: false,
        vectors: [],
        status: data?.status || res.status || 500,
        error: data?.error || 'EMBED_FAILED',
        message: data?.message || 'Embedding request failed.',
      };
    }

    return {
      ok: true,
      vectors: data.vectors,
      dimensions: data.dimensions || data.vectors[0]?.length || 0,
      modelUsed: data.modelUsed,
      providerUsed: data.providerUsed,
    };
  } catch (err) {
    return {
      ok: false,
      vectors: [],
      status: 503,
      error: 'EMBED_NETWORK_ERROR',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Stage 1 Flash Query Expansion: sends the active reader profile, loved/disliked anchors,
 * and shelf intent to Gemini (`gemini-4-hydrogen`) with strict `responseSchema` to obtain
 * targeted modern book search queries and subjects rather than stale public-domain catalogs.
 *
 * @param {{
 *   intent: string,
 *   topic?: string,
 *   seedBook?: import('../../types/models.js').Book | null,
 *   profile?: import('../../types/models.js').ChildProfile | null,
 *   lovedTitles?: string[],
 *   dislikedTitles?: string[],
 *   language?: string,
 *   recencyPreference?: 'modern' | 'balanced' | 'include-classics',
 *   settings: import('../../types/models.js').AppSettings
 * }} params
 * @returns {Promise<{
 *   queries: string[],
 *   subjects: string[],
 *   avoidTerms: string[],
 *   rationale: string,
 *   modelUsed?: string
 * }>}
 */
export async function queryDiscoveryExpansionWithLlm({
  intent,
  topic = '',
  seedBook = null,
  profile = null,
  lovedTitles = [],
  dislikedTitles = [],
  language = '',
  recencyPreference = 'modern',
  settings,
}) {
  const ageLabel = profile ? `${profile.age} years old (${profile.readingStage})` : 'children ages 2–8';
  const favTopics = (profile?.favoriteTopics || []).slice(0, 6).join(', ') || 'animals, nature, bedtime';
  const langInstruction =
    language && language !== 'english'
      ? `Target language: ${language}. Include natural search queries in ${language} and English editions.`
      : 'Target language: English.';
  const recencyRule =
    recencyPreference === 'modern'
      ? 'Strongly prioritize contemporary & modern classic published books (roughly 1985–present) with rich illustrations. Avoid 19th-century or early-1900s public domain compilations.'
      : recencyPreference === 'balanced'
        ? 'Mix modern contemporary picture/children books (1990–present) with enduring mid-century classics.'
        : 'Include timeless classics alongside modern children literature.';

  const discoveryDirective = String(settings?.llmPrompts?.discoveryExpansion || DEFAULT_LLM_PROMPTS.discoveryExpansion).trim();
  const intentHint =
    intent === 'series'
      ? `Focus specifically on finding other books and missing installments in the "${topic || getBookSeriesName(seedBook) || seedBook?.title || ''}" series or collection.`
      : intent === 'author'
        ? `Focus specifically on acclaimed books by author "${topic || seedBook?.authors?.[0] || ''}" matching this reader's age and stage.`
        : '';

  const systemInstruction = `You are a children's book discovery query strategist.
${discoveryDirective}
${intentHint}
Given a reader profile and shelf theme, output 4–6 targeted search queries and 3–4 catalog subjects that return real, modern, beloved books in Google Books and Open Library.
Reader: ${profile?.name || 'Child reader'}, ${ageLabel}.
Favorite topics: ${favTopics}.
${langInstruction}
${recencyRule}
${settings?.llmCustomPromptHint ? `Family preferences: ${settings.llmCustomPromptHint}` : ''}
Avoid academic textbooks, workbooks, literary criticism, adult non-fiction, and obscure 19th-century price catalogs.`;

  const promptPayload = {
    shelfIntent: intent,
    topicFocus: topic || undefined,
    seedBook: seedBook
      ? {
          title: seedBook.title,
          seriesName: getBookSeriesName(seedBook) || undefined,
          authors: seedBook.authors,
          tags: getBookTagSlugs(seedBook),
          readingStage: seedBook.readingStage,
          ageRange:
            seedBook.targetAgeRange?.label ||
            (typeof seedBook.ageMin === 'number'
              ? `${seedBook.ageMin}-${seedBook.ageMax || seedBook.ageMin}`
              : undefined),
        }
      : undefined,
    lovedExamples: lovedTitles.slice(0, 6),
    discardedAvoidExamples: dislikedTitles.slice(0, 5),
  };

  const provider = settings?.llmProvider || 'server-gemini';
  const isGemini = provider === 'server-gemini' || provider === 'byok-gemini';

  const discoverySettings = {
    ...settings,
    llmModel: resolveDefaultGeminiModel(settings?.llmModel),
  };

  const response = await dispatchLlmQuery(discoverySettings, {
    task: 'discovery-expansion',
    prompt: `Generate targeted external catalog search queries for this discovery shelf:\n${JSON.stringify(promptPayload)}`,
    systemInstruction,
    jsonMode: true,
    ...(isGemini
      ? {
          responseSchema: {
            type: 'OBJECT',
            properties: {
              queries: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: '4 to 6 concise keyword search queries for Google Books / Open Library.',
              },
              subjects: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: '3 to 4 clean Open Library / children genre subjects.',
              },
              avoidTerms: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: 'Short terms to penalize if returned.',
              },
              rationale: {
                type: 'STRING',
                description: 'Brief 1-sentence theme summary for this discovery shelf.',
              },
            },
            required: ['queries', 'subjects'],
          },
        }
      : {}),
  });

  const data = response?.data && typeof response.data === 'object' ? response.data : {};
  const cleanStringList = (/** @type {unknown} */ val, /** @type {number} */ max) =>
    Array.isArray(val)
      ? Array.from(
          new Set(val.map((item) => String(item || '').trim().slice(0, 90)).filter(Boolean))
        ).slice(0, max)
      : [];

  return {
    queries: cleanStringList(data.queries, 6),
    subjects: cleanStringList(data.subjects, 5),
    avoidTerms: cleanStringList(data.avoidTerms, 6),
    rationale: typeof data.rationale === 'string' ? data.rationale.trim().slice(0, 180) : '',
    modelUsed: response.modelUsed,
  };
}

/**
 * Generates warm, library-aware Bunko companion responses and optional external book recommendations
 * from an anonymized library & taste context (zero reader names, birth dates, or personal notes).
 *
 * @param {{
 *   userPrompt: string,
 *   anonymizedContext: Record<string, any>,
 *   promptMode?: 'chat' | 'discover' | 'taste' | 'wishlist' | 'series' | 'rotation' | 'book-qa',
 *   focusedBook?: {
 *     title: string,
 *     authors?: string[],
 *     isbn13?: string,
 *     readingStage?: string,
 *     format?: string,
 *     ageMin?: number,
 *     ageMax?: number,
 *     publishedYear?: number,
 *     pageCount?: number,
 *     tags?: string[],
 *     seriesName?: string,
 *     summaryPitch?: string,
 *     synopsis?: string,
 *     averageRating?: number,
 *     ratingsCount?: number,
 *     matchSource?: string
 *   } | null,
 *   conversationHistory?: Array<{ role: string, text: string }>,
 *   homeOnlyRule?: boolean,
 *   settings?: import('../../types/models.js').AppSettings
 * }} params
 * @returns {Promise<{
 *   replyText: string,
 *   whyHighlight: string,
 *   recommendedExternalTitles: Array<{ title: string, author: string, reason: string, readingStage: string, category: string }>,
 *   followUpSuggestions: string[],
 *   modelUsed?: string
 * }>}
 */
export async function queryLibrarianCompanionWithLlm({
  userPrompt,
  anonymizedContext,
  promptMode = 'chat',
  focusedBook = null,
  conversationHistory = [],
  homeOnlyRule = false,
  settings,
}) {
  const bunkoDirective = String(
    settings?.llmPrompts?.librarianChat || DEFAULT_LLM_PROMPTS.librarianChat
  ).trim();

  const homeAvailabilityRule = homeOnlyRule
    ? '- CRITICAL HOME-ONLY RULE: The user is asking what to read right now / tonight at home. ONLY discuss or suggest titles present in anonymizedContext.libraryDigest (owned or currently on-loan at home). Leave recommendedExternalTitles as [].'
    : '- When recommending external/new books to explore or wishlist, suggest ONLY real, published books suited to the anonymized reader\'s stage and tastes.';

  const bookQaRule = focusedBook?.title
    ? `- FOCUSED BOOK Q&A: The parent is asking specifically about "${focusedBook.title}"${focusedBook.authors?.length ? ` by ${focusedBook.authors.join(', ')}` : ''}. Answer their question directly (plot/themes overview, general reader/parent reception or review takeaways, illustrations/read-aloud pacing, and age suitability for anonymizedContext.reader). Remember you do NOT have the full copyrighted text inside the book—never fabricate verbatim quotes or claim to have read hidden pages. Leave recommendedExternalTitles as [] unless the user explicitly asks for similar books.`
    : '';

  const systemInstruction = `You are Bunko, a warm, curious, knowledgeable personal librarian inspired by calm Japanese aesthetics.
${bunkoDirective}
Mode: ${promptMode}.
IMPORTANT PRIVACY & GROUNDING RULES:
- Never invent books as "already in the library". Only treat books listed in anonymizedContext.libraryDigest as owned/saved.
- Keep your tone gentle, thoughtful, and easy to scan—never write a dense wall of text.
- Formatting & NO-REPETITION rule:
  - For short replies or intros before book cards: write 1–2 concise sentences only (no bullets, no headings).
  - For richer answers${focusedBook?.title ? ' (e.g., book overview, reader reception, age fit)' : ''}: write ONE short bottom-line sentence first (the direct verdict only—do NOT summarize the bullets inside it), then a blank line (\\n\\n), then 3–4 short bullets, one per line separated by \\n, formatted as \`- **Label:** new concrete detail.\` Every bullet MUST add new information and never repeat the opening sentence.
  - Omit section headings unless separating two genuinely different topics (at most 1–2 short headings).
- Acknowledge prior turns naturally if relevant.
${homeAvailabilityRule}
${bookQaRule}
- Avoid any topics listed in anonymizedContext.learnedMemory.avoidedTopics.
${settings?.llmCustomPromptHint ? `Family reading preferences: ${settings.llmCustomPromptHint}` : ''}`;

  const provider = settings?.llmProvider || 'server-gemini';
  const isGemini = provider === 'server-gemini' || provider === 'byok-gemini';

  const llmSettings = /** @type {import('../../types/models.js').AppSettings} */ ({
    ...(settings || {}),
    llmModel: resolveDefaultGeminiModel(settings?.llmModel),
  });

  const cleanHistory = Array.isArray(conversationHistory)
    ? conversationHistory
        .slice(-4)
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'bunko',
          text: String(m.text || '').trim().slice(0, 240),
        }))
        .filter((m) => m.text.length > 0)
    : [];

  const sanitizedFocusedBook = focusedBook?.title
    ? {
        title: String(focusedBook.title).trim().slice(0, 140),
        authors: Array.isArray(focusedBook.authors)
          ? focusedBook.authors.map((a) => String(a || '').trim().slice(0, 80)).filter(Boolean).slice(0, 4)
          : [],
        ...(focusedBook.isbn13 ? { isbn13: String(focusedBook.isbn13).slice(0, 20) } : {}),
        ...(focusedBook.readingStage ? { readingStage: focusedBook.readingStage } : {}),
        ...(focusedBook.format ? { format: focusedBook.format } : {}),
        ...(typeof focusedBook.ageMin === 'number' ? { ageMin: focusedBook.ageMin } : {}),
        ...(typeof focusedBook.ageMax === 'number' ? { ageMax: focusedBook.ageMax } : {}),
        ...(typeof focusedBook.publishedYear === 'number' ? { publishedYear: focusedBook.publishedYear } : {}),
        ...(typeof focusedBook.pageCount === 'number' ? { pageCount: focusedBook.pageCount } : {}),
        ...(Array.isArray(focusedBook.tags) && focusedBook.tags.length > 0
          ? { tags: focusedBook.tags.slice(0, 8) }
          : {}),
        ...(focusedBook.seriesName ? { seriesName: String(focusedBook.seriesName).slice(0, 80) } : {}),
        ...(focusedBook.summaryPitch ? { summaryPitch: String(focusedBook.summaryPitch).slice(0, 280) } : {}),
        ...(focusedBook.synopsis ? { synopsis: String(focusedBook.synopsis).slice(0, 600) } : {}),
        ...(typeof focusedBook.averageRating === 'number'
          ? { averageRating: focusedBook.averageRating, ratingsCount: focusedBook.ratingsCount || undefined }
          : {}),
        ...(focusedBook.matchSource ? { householdStatus: focusedBook.matchSource } : {}),
      }
    : undefined;

  const payloadPrompt = JSON.stringify({
    question: String(userPrompt || '').trim().slice(0, 600),
    mode: promptMode,
    ...(sanitizedFocusedBook ? { focusedBook: sanitizedFocusedBook } : {}),
    ...(cleanHistory.length > 0 ? { recentConversation: cleanHistory } : {}),
    context: anonymizedContext,
  });

  const response = await dispatchLlmQuery(llmSettings, {
    task: 'custom',
    prompt: `Respond as Bunko the personal librarian in valid JSON:\n${payloadPrompt}`,
    systemInstruction,
    jsonMode: true,
    ...(isGemini
      ? {
          responseSchema: {
            type: 'OBJECT',
            properties: {
              replyText: {
                type: 'STRING',
                description: 'Warm, concise, non-repetitive reply. Either 1-2 plain sentences, OR 1 short verdict sentence + blank line (\\n\\n) + 3-4 newline-separated `- **Label:** new detail.` bullets that never repeat the verdict.',
              },
              whyHighlight: {
                type: 'STRING',
                description: 'Brief 1-sentence note explaining how this connects to the reader taste or library.',
              },
              recommendedExternalTitles: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    title: { type: 'STRING' },
                    author: { type: 'STRING' },
                    reason: { type: 'STRING' },
                    readingStage: { type: 'STRING' },
                    category: { type: 'STRING' },
                  },
                  required: ['title', 'author', 'reason'],
                },
                description: 'Up to 4 real published external book recommendations when helpful, otherwise empty array.',
              },
              followUpSuggestions: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: '2 to 3 short follow-up prompt suggestions (under 7 words each).',
              },
            },
            required: ['replyText'],
          },
        }
      : {}),
  });

  const data = response?.data && typeof response.data === 'object' ? response.data : {};
  const recsRaw = Array.isArray(data.recommendedExternalTitles)
    ? data.recommendedExternalTitles
    : [];
  const recommendedExternalTitles = recsRaw
    .filter((/** @type {any} */ item) => item && typeof item.title === 'string' && item.title.trim())
    .slice(0, 5)
    .map((/** @type {any} */ item) => ({
      title: String(item.title).trim().slice(0, 120),
      author: String(item.author || 'Unknown Author').trim().slice(0, 80),
      reason: String(item.reason || 'Thoughtfully matched to your library.').trim().slice(0, 180),
      readingStage: VALID_READING_STAGES.has(String(item.readingStage || ''))
        ? String(item.readingStage)
        : String(anonymizedContext?.reader?.readingStage || 'picture-book'),
      category: String(item.category || 'curated-pick').trim().slice(0, 40),
    }));

  const followUpSuggestions = Array.isArray(data.followUpSuggestions)
    ? Array.from(
        new Set(
          data.followUpSuggestions
            .map((/** @type {any} */ s) => String(s || '').trim().slice(0, 48))
            .filter(Boolean)
        )
      ).slice(0, 3)
    : [];

  return {
    replyText:
      typeof data.replyText === 'string' && data.replyText.trim()
        ? data.replyText.trim().slice(0, 1800)
        : '',
    whyHighlight:
      typeof data.whyHighlight === 'string' ? data.whyHighlight.trim().slice(0, 220) : '',
    recommendedExternalTitles,
    followUpSuggestions,
    modelUsed: response.modelUsed,
  };
}



