/**
 * @fileoverview Full-stack LLM service proxy for Google Gemini & BYOK LLMs:
 * - Direct server-side Google GenAI SDK integration (@google/genai) using process.env.GEMINI_API_KEY.
 * - Support for user-provided Cloudflare Worker proxies (e.g. for Gemini API).
 * - Support for Bring-Your-Own-Key (BYOK) for Gemini and OpenAI-compatible endpoints
 *   (Groq, OpenRouter, Mistral, Ollama, Cloudflare Workers AI, etc.).
 * - Rate-limit / Quota-friendly error mapping (429 handling with user guidance).
 */

import { GoogleGenAI } from '@google/genai';

export interface LlmQueryPayload {
  task?:
    | 'book-tagging'
    | 'rotation-curator'
    | 'collection-recommendations'
    | 'discovery-expansion'
    | 'test'
    | 'custom';
  prompt: string;
  systemInstruction?: string;
  model?: string;
  provider?: 'server-gemini' | 'cloudflare-worker' | 'byok-gemini' | 'byok-openai';
  endpointUrl?: string;
  apiKey?: string;
  jsonMode?: boolean;
  responseSchema?: Record<string, unknown>;
}

export interface LlmQueryResult {
  ok: boolean;
  text: string;
  data?: unknown;
  error?: string;
  message?: string;
  status?: number;
  modelUsed?: string;
  providerUsed?: string;
}

/**
 * Extracts and parses a JSON object or array from raw model text (tolerating markdown code fences).
 */
export function extractJsonFromText(rawText: string): unknown {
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
      const slice = cleaned.slice(startIdx, endIdx + 1);
      return JSON.parse(slice);
    }
    throw new Error('LLM response did not contain valid JSON.');
  }
}

/**
 * Executes an LLM generation query across Server Gemini, Cloudflare Worker, or OpenAI-compatible endpoints.
 */
export async function executeLlmQuery(payload: LlmQueryPayload): Promise<LlmQueryResult> {
  const provider = payload.provider || 'server-gemini';
  const customKey = (payload.apiKey || '').trim();
  const endpointUrl = (payload.endpointUrl || '').trim();

  // 1. Cloudflare Worker or Custom HTTPS Webhook Proxy
  if (provider === 'cloudflare-worker' && endpointUrl) {
    return executeProxyQuery(endpointUrl, payload, customKey);
  }

  // 2. OpenAI-compatible BYOK (Groq, OpenRouter, Mistral, Ollama, Cloudflare Workers AI)
  if (provider === 'byok-openai') {
    return executeOpenAiCompatibleQuery(endpointUrl, payload, customKey);
  }

  // 3. Gemini via Google GenAI SDK (Server Key or BYOK Gemini Key)
  return executeGeminiSdkQuery(payload, customKey);
}

/**
 * Queries Google Gemini using the official @google/genai SDK on the server.
 */
async function executeGeminiSdkQuery(
  payload: LlmQueryPayload,
  customKey?: string
): Promise<LlmQueryResult> {
  const apiKey = customKey || process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    return {
      ok: false,
      text: '',
      status: 400,
      error: 'MISSING_API_KEY',
      message:
        'No Gemini API key found. Add GEMINI_API_KEY to server environment variables, or enter your personal key in Settings > AI Assistant.',
    };
  }

  const rawRequested = payload.model?.trim() || '';
  const requestedModel =
    !rawRequested || rawRequested === 'gemini-2.5-flash' || rawRequested === 'gemini-3.8-flash'
      ? 'gemini-4-hydrogen'
      : rawRequested;
  const modelsToTry = [requestedModel];
  if (requestedModel !== 'gemini-4-hydrogen') {
    modelsToTry.push('gemini-4-hydrogen');
  }
  if (!modelsToTry.includes('gemini-3.1-flash-lite')) {
    modelsToTry.push('gemini-3.1-flash-lite');
  }

  const isTest = payload.task === 'test';
  const isRotationCurator = payload.task === 'rotation-curator';
  // Minimum allowed deadline by Gemini API is 10 seconds.
  const modelTimeoutMs = isTest ? 12000 : isRotationCurator ? 15000 : 25000;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: modelTimeoutMs,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const config: Record<string, unknown> = {};
      if (payload.systemInstruction) {
        config.systemInstruction = payload.systemInstruction;
      }
      if (payload.jsonMode !== false) {
        config.responseMimeType = 'application/json';
        if (payload.responseSchema && typeof payload.responseSchema === 'object') {
          config.responseSchema = payload.responseSchema;
        }
      }

      const response = await ai.models.generateContent({
        model,
        contents: payload.prompt,
        config,
      });

      const text = response.text || '';
      let parsedData: unknown = null;
      if (payload.jsonMode !== false) {
        try {
          parsedData = extractJsonFromText(text);
        } catch (_) {
          parsedData = null;
        }
      }

      return {
        ok: true,
        text,
        data: parsedData,
        modelUsed: model,
        providerUsed: customKey ? 'byok-gemini' : 'server-gemini',
      };
    } catch (err: unknown) {
      lastError = err;
      const errorObj = err as {
        name?: string;
        status?: number;
        code?: string | number;
        message?: string;
      };
      const errMsg = String(errorObj?.message || err);
      const errMsgLower = errMsg.toLowerCase();

      const isTemporaryCapacityOrMissingModel =
        errorObj?.name === 'AbortError' ||
        errorObj?.status === 404 ||
        errorObj?.status === 503 ||
        errorObj?.status === 504 ||
        errMsg.includes('404') ||
        errMsg.includes('NOT_FOUND') ||
        errMsg.includes('503') ||
        errMsg.includes('504') ||
        errMsg.includes('UNAVAILABLE') ||
        errMsg.includes('DEADLINE_EXCEEDED') ||
        errMsg.includes('Deadline expired') ||
        errMsg.includes('high demand') ||
        errMsgLower.includes('aborted') ||
        errMsgLower.includes('timeout') ||
        errMsgLower.includes('timed out') ||
        errMsg.includes('ETIMEDOUT');

      // If temporary capacity spike, timeout, or retired model 404 and another candidate exists, try next model
      if (isTemporaryCapacityOrMissingModel && model !== modelsToTry[modelsToTry.length - 1]) {
        console.log(`[llm-service] Model ${model} unavailable/timed out, failing over to next model...`);
        continue;
      }
      break;
    }
  }

  const errorObj = lastError as { status?: number; code?: string | number; message?: string };
  const errMsg = String(errorObj?.message || lastError);

  const isQuotaExhausted =
    errorObj?.status === 429 ||
    errMsg.includes('429') ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    errMsg.toLowerCase().includes('quota');

  if (isQuotaExhausted) {
    return {
      ok: false,
      text: '',
      status: 429,
      error: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini rate limit or quota exceeded. Please wait a minute before retrying, or configure your own key/Cloudflare Worker in Settings.',
    };
  }

  const isPermissionDenied =
    errorObj?.status === 403 ||
    errMsg.includes('PERMISSION_DENIED') ||
    errMsg.includes('API_KEY_INVALID');

  if (isPermissionDenied) {
    return {
      ok: false,
      text: '',
      status: 403,
      error: 'PERMISSION_DENIED',
      message: 'Invalid Gemini API key or permission denied. Check your key in Settings.',
    };
  }

  return {
    ok: false,
    text: '',
    status: errorObj?.status || 500,
    error: 'GEMINI_ERROR',
    message: errMsg || 'Failed to query Gemini model.',
  };
}

/**
 * Queries a user-configured Cloudflare Worker or HTTPS webhook proxy.
 */
async function executeProxyQuery(
  endpointUrl: string,
  payload: LlmQueryPayload,
  customKey?: string
): Promise<LlmQueryResult> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (customKey) {
      headers['Authorization'] = `Bearer ${customKey}`;
      headers['x-api-key'] = customKey;
    }

    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        task: payload.task || 'custom',
        prompt: payload.prompt,
        systemInstruction: payload.systemInstruction,
        model: payload.model || 'gemini-4-hydrogen',
        jsonMode: payload.jsonMode !== false,
      }),
    });

    if (res.status === 429) {
      return {
        ok: false,
        text: '',
        status: 429,
        error: 'RESOURCE_EXHAUSTED',
        message: 'Proxy returned HTTP 429: Rate limit or quota exceeded.',
      };
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        text: '',
        status: res.status,
        error: 'PROXY_ERROR',
        message: `Cloudflare Worker/proxy returned HTTP ${res.status}: ${errBody.slice(0, 200)}`,
      };
    }

    const json = await res.json();
    const rawText =
      typeof json === 'string'
        ? json
        : typeof json.text === 'string'
          ? json.text
          : typeof json.response === 'string'
            ? json.response
            : JSON.stringify(json);

    let parsedData = json.data || null;
    if (!parsedData && payload.jsonMode !== false) {
      try {
        parsedData = extractJsonFromText(rawText);
      } catch (_) {
        parsedData = typeof json === 'object' && json !== null ? json : null;
      }
    }

    return {
      ok: true,
      text: rawText,
      data: parsedData,
      modelUsed: payload.model || 'proxy-model',
      providerUsed: 'cloudflare-worker',
    };
  } catch (err: unknown) {
    return {
      ok: false,
      text: '',
      status: 502,
      error: 'PROXY_CONNECTION_FAILED',
      message: `Failed to connect to Cloudflare Worker proxy: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Queries an OpenAI-compatible endpoint (Groq, OpenRouter, Mistral, Ollama, etc.).
 */
async function executeOpenAiCompatibleQuery(
  endpointUrl: string,
  payload: LlmQueryPayload,
  customKey?: string
): Promise<LlmQueryResult> {
  const baseUrl = (endpointUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const model = payload.model?.trim() || 'llama-3.3-70b-versatile';

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (customKey) {
      headers['Authorization'] = `Bearer ${customKey}`;
    }

    const messages = [];
    if (payload.systemInstruction) {
      messages.push({ role: 'system', content: payload.systemInstruction });
    }
    messages.push({ role: 'user', content: payload.prompt });

    const requestBody: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.3,
    };
    if (payload.jsonMode !== false) {
      requestBody.response_format = { type: 'json_object' };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
    });

    if (res.status === 429) {
      return {
        ok: false,
        text: '',
        status: 429,
        error: 'RESOURCE_EXHAUSTED',
        message: 'Endpoint returned HTTP 429: Rate limit or quota exhausted.',
      };
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        text: '',
        status: res.status,
        error: 'BYOK_ERROR',
        message: `Endpoint returned HTTP ${res.status}: ${errBody.slice(0, 200)}`,
      };
    }

    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json?.choices?.[0]?.message?.content || '';
    let parsedData = null;
    if (payload.jsonMode !== false) {
      try {
        parsedData = extractJsonFromText(content);
      } catch (_) {
        parsedData = null;
      }
    }

    return {
      ok: true,
      text: content,
      data: parsedData,
      modelUsed: model,
      providerUsed: 'byok-openai',
    };
  } catch (err: unknown) {
    return {
      ok: false,
      text: '',
      status: 502,
      error: 'ENDPOINT_CONNECTION_FAILED',
      message: `Failed to connect to endpoint: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface LlmImagePayload {
  prompt: string;
  apiKey?: string;
  model?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '16:9';
}

export interface LlmImageResult {
  ok: boolean;
  dataUrl?: string;
  modelUsed?: string;
  providerUsed?: string;
  status?: number;
  error?: string;
  message?: string;
}

/**
 * Generates a subtle corner watercolor spot illustration using Gemini Image Generation (`@google/genai`).
 */
export async function generateImageWithGemini(payload: LlmImagePayload): Promise<LlmImageResult> {
  const prompt = String(payload?.prompt || '').trim();
  if (!prompt) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_PROMPT',
      message: 'An illustration prompt is required.',
    };
  }

  const customKey = (payload.apiKey || '').trim();
  const apiKey = customKey || process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    return {
      ok: false,
      status: 400,
      error: 'MISSING_API_KEY',
      message:
        'No Gemini API key found. Configure GEMINI_API_KEY on the server or enter a personal Gemini key in Settings > AI Assistant.',
    };
  }

  const model = payload.model?.trim() || 'gemini-3.1-flash-lite-image';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 35000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: payload.aspectRatio || '1:1',
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const mimeType = part.inlineData.mimeType || 'image/png';
        return {
          ok: true,
          dataUrl: `data:${mimeType};base64,${part.inlineData.data}`,
          modelUsed: model,
          providerUsed: customKey ? 'byok-gemini' : 'server-gemini',
        };
      }
    }

    return {
      ok: false,
      status: 500,
      error: 'NO_IMAGE_RETURNED',
      message: 'Gemini image model did not return image data. Please try adjusting the prompt.',
    };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const errMsg = String(errorObj?.message || err);
    if (errorObj?.status === 429 || errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED')) {
      return {
        ok: false,
        status: 429,
        error: 'RESOURCE_EXHAUSTED',
        message: 'Gemini image quota exceeded. Please wait a minute before trying again.',
      };
    }
    return {
      ok: false,
      status: errorObj?.status || 500,
      error: 'GEMINI_IMAGE_ERROR',
      message: errMsg || 'Failed to generate illustration.',
    };
  }
}

export interface EmbedTextsPayload {
  texts: string[];
  model?: string;
  apiKey?: string;
  taskType?: 'SEMANTIC_SIMILARITY' | 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' | 'CLUSTERING';
  outputDimensionality?: number;
}

export interface EmbedTextsResult {
  ok: boolean;
  vectors: number[][];
  dimensions?: number;
  modelUsed?: string;
  providerUsed?: string;
  status?: number;
  error?: string;
  message?: string;
}

function l2NormalizeVector(values: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = Number(values[i]) || 0;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm <= 0) return values.map(() => 0);
  return values.map((v) => Math.round(((Number(v) || 0) / norm) * 1e6) / 1e6);
}

/**
 * Generates L2-normalized dense embeddings for a list of strings via `@google/genai` (`gemini-embedding-2`),
 * batching safely in chunks of <= 50 items per request.
 */
export async function embedTextsWithGemini(payload: EmbedTextsPayload): Promise<EmbedTextsResult> {
  const rawTexts = Array.isArray(payload?.texts) ? payload.texts : [];
  const texts = rawTexts.map((t) => String(t || '').trim().slice(0, 2400)).filter(Boolean);
  if (texts.length === 0) {
    return {
      ok: false,
      vectors: [],
      status: 400,
      error: 'INVALID_TEXTS',
      message: 'Provide at least one non-empty text string to embed.',
    };
  }

  const customKey = (payload.apiKey || '').trim();
  const apiKey = customKey || process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    return {
      ok: false,
      vectors: [],
      status: 400,
      error: 'MISSING_API_KEY',
      message:
        'No Gemini API key found. Add GEMINI_API_KEY on the server or configure a Gemini key in Settings > AI Assistant.',
    };
  }

  const model = payload.model?.trim() || 'gemini-embedding-2';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 25000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const config: Record<string, unknown> = {};
  if (payload.taskType) {
    config.taskType = payload.taskType;
  }
  if (
    typeof payload.outputDimensionality === 'number' &&
    payload.outputDimensionality >= 64 &&
    payload.outputDimensionality <= 3072
  ) {
    config.outputDimensionality = Math.trunc(payload.outputDimensionality);
  }

  const CHUNK_SIZE = 50;
  const vectors: number[][] = [];

  try {
    for (let i = 0; i < texts.length; i += CHUNK_SIZE) {
      const chunk = texts.slice(i, i + CHUNK_SIZE);
      const response = await ai.models.embedContent({
        model,
        contents: chunk.map((text) => ({ role: 'user', parts: [{ text }] })),
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });

      const respRecord = response as {
        embeddings?: Array<{ values?: number[] }>;
        embedding?: { values?: number[] };
      };
      const rawEmbeddings = Array.isArray(respRecord.embeddings)
        ? respRecord.embeddings
        : respRecord.embedding
          ? [respRecord.embedding]
          : [];

      if (rawEmbeddings.length !== chunk.length) {
        return {
          ok: false,
          vectors: [],
          status: 500,
          error: 'EMBEDDING_COUNT_MISMATCH',
          message: `Expected ${chunk.length} embeddings from ${model}, got ${rawEmbeddings.length}.`,
        };
      }

      for (const item of rawEmbeddings) {
        const vals = Array.isArray(item?.values) ? item.values : [];
        vectors.push(l2NormalizeVector(vals));
      }
    }

    return {
      ok: true,
      vectors,
      dimensions: vectors[0]?.length || 0,
      modelUsed: model,
      providerUsed: customKey ? 'byok-gemini' : 'server-gemini',
    };
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const errMsg = String(errorObj?.message || err);

    if (
      errorObj?.status === 429 ||
      errMsg.includes('429') ||
      errMsg.includes('RESOURCE_EXHAUSTED') ||
      errMsg.toLowerCase().includes('quota')
    ) {
      return {
        ok: false,
        vectors: [],
        status: 429,
        error: 'RESOURCE_EXHAUSTED',
        message: 'Gemini embedding quota exceeded. Falling back to local semantic ranking.',
      };
    }

    if (
      errorObj?.status === 403 ||
      errMsg.includes('PERMISSION_DENIED') ||
      errMsg.includes('API_KEY_INVALID')
    ) {
      return {
        ok: false,
        vectors: [],
        status: 403,
        error: 'PERMISSION_DENIED',
        message: 'Invalid Gemini API key or permission denied for embeddings.',
      };
    }

    return {
      ok: false,
      vectors: [],
      status: errorObj?.status || 500,
      error: 'GEMINI_EMBED_ERROR',
      message: errMsg || 'Failed to compute Gemini embeddings.',
    };
  }
}


