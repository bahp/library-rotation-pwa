/**
 * @fileoverview Full-stack Express server on port 3000:
 * - Exposes leak-free `/api/books/volumes` & `/api/books/status` routes that attach
 *   `process.env.GOOGLE_BOOKS_API_KEY` strictly on the server so secrets never enter client bundles,
 *   network URLs visible to the browser, localStorage caches, or error messages.
 * - Mounts Vite dev middleware in development and serves `dist/` static assets in production.
 */

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// Clean up tsx leaking a non-absolute __dirname (e.g. '.') onto globalThis, which breaks
// ESM packages like vite-plugin-pwa that check `typeof __dirname !== 'undefined'` and call createRequire(__dirname).
const globalScope = globalThis as unknown as { __dirname?: string };
if (typeof globalScope.__dirname === 'string' && !path.isAbsolute(globalScope.__dirname)) {
  delete globalScope.__dirname;
}

import { createServer as createViteServer } from 'vite';
import { proxyBookCoverImage, proxyGoogleBooksVolumes } from './src/server/books-proxy.js';
import {
  embedTextsWithGemini,
  executeLlmQuery,
  generateImageWithGemini,
} from './src/server/llm-service.js';
import {
  getCanonPublisherStatus,
  publishCuratedCanon,
} from './src/server/canon-publisher.js';

// Dev server must run strictly on port 3000 in the AI Studio environment.
const PORT = 3000;
const HOST = '0.0.0.0';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  const httpServer = http.createServer(app);

  // LLM Status & configuration route (checks whether server Gemini API key is configured)
  app.get('/api/llm/status', (_req, res) => {
    const serverKeyConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      serverKeyConfigured,
      defaultModel: 'gemini-2.5-flash',
    });
  });

  // LLM query endpoint supporting server Gemini, Cloudflare Workers, and BYOK
  app.post('/api/llm/generate', async (req, res) => {
    try {
      const payload = req.body || {};
      const result = await executeLlmQuery(payload);
      res.setHeader('Cache-Control', 'no-store');
      // Note: Nginx intercepts 403, 502, 503, and 504 and replaces the body with HTML error pages (warmup.html/forbidden.html).
      // To ensure the client always receives structured JSON with user-facing messages, map status codes to 200 (or 400/429).
      const httpStatus = result.status === 429 ? 429 : result.status === 400 ? 400 : 200;
      res.status(httpStatus).json(result);
    } catch (err: unknown) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: false,
        error: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Preset corner illustration image generation endpoint via Gemini Image model
  app.post('/api/llm/generate-image', async (req, res) => {
    try {
      const payload = req.body || {};
      const result = await generateImageWithGemini({
        prompt: typeof payload.prompt === 'string' ? payload.prompt : '',
        apiKey: typeof payload.apiKey === 'string' ? payload.apiKey : '',
        model: typeof payload.model === 'string' ? payload.model : undefined,
        aspectRatio: payload.aspectRatio === '1:1' ? '1:1' : '1:1',
      });
      res.setHeader('Cache-Control', 'no-store');
      const httpStatus = result.status === 429 ? 429 : result.status === 400 ? 400 : 200;
      res.status(httpStatus).json(result);
    } catch (err: unknown) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: false,
        error: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Batch text embeddings endpoint via Gemini Embedding model (`gemini-embedding-2`)
  app.post('/api/llm/embed', async (req, res) => {
    try {
      const payload = req.body || {};
      const result = await embedTextsWithGemini({
        texts: Array.isArray(payload.texts) ? payload.texts : [],
        model: typeof payload.model === 'string' ? payload.model : undefined,
        apiKey: typeof payload.apiKey === 'string' ? payload.apiKey : '',
        taskType:
          payload.taskType === 'SEMANTIC_SIMILARITY' ||
          payload.taskType === 'RETRIEVAL_DOCUMENT' ||
          payload.taskType === 'RETRIEVAL_QUERY' ||
          payload.taskType === 'CLUSTERING'
            ? payload.taskType
            : undefined,
        outputDimensionality:
          typeof payload.outputDimensionality === 'number'
            ? payload.outputDimensionality
            : undefined,
      });
      res.setHeader('Cache-Control', 'no-store');
      const httpStatus = result.status === 429 ? 429 : result.status === 400 ? 400 : 200;
      res.status(httpStatus).json(result);
    } catch (err: unknown) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: false,
        vectors: [],
        error: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Health & configuration boolean check (NEVER returns the key value itself)
  app.get('/api/books/status', (_req, res) => {
    const keyConfigured = Boolean((process.env.GOOGLE_BOOKS_API_KEY || '').trim());
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      keyConfigured,
      mode: keyConfigured ? 'dedicated-server-key' : 'shared-anonymous-quota',
    });
  });

  // Server-side Google Books Volumes API proxy
  app.get('/api/books/volumes', async (req, res) => {
    const result = await proxyGoogleBooksVolumes({
      query: {
        q: typeof req.query.q === 'string' ? req.query.q : '',
        maxResults: typeof req.query.maxResults === 'string' ? req.query.maxResults : undefined,
        printType: typeof req.query.printType === 'string' ? req.query.printType : undefined,
        hl: typeof req.query.hl === 'string' ? req.query.hl : 'en',
        startIndex: typeof req.query.startIndex === 'string' ? req.query.startIndex : undefined,
        orderBy: typeof req.query.orderBy === 'string' ? req.query.orderBy : undefined,
        langRestrict: typeof req.query.langRestrict === 'string' ? req.query.langRestrict : undefined,
      },
      apiKey: process.env.GOOGLE_BOOKS_API_KEY || '',
    });

    res.setHeader('Cache-Control', result.status === 200 ? 'private, max-age=300' : 'no-store');
    res.status(result.status).json(result.body);
  });

  // Same-origin cover image proxy for CORS-clean canvas dominant-color extraction
  app.get('/api/books/cover-image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const result = await proxyBookCoverImage({ rawUrl });
    if (result.status !== 200 || !result.buffer) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status).json({ error: result.error || 'Cover proxy failed.' });
      return;
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(Buffer.from(result.buffer));
  });

  // Curated Discovery Canon GitHub publisher status (NEVER returns token)
  app.get('/api/canon/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(getCanonPublisherStatus());
  });

  // Publish Curated Discovery Canon locally and optionally push to GitHub Contents API
  app.post('/api/canon/publish', async (req, res) => {
    try {
      const payload = req.body || {};
      const result = await publishCuratedCanon(payload);
      res.setHeader('Cache-Control', 'no-store');
      res.status(result.status === 400 ? 400 : 200).json(result);
    } catch (err: unknown) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: false,
        error: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const enableHmr = process.env.ENABLE_HMR === 'true';
  const rootDir = process.cwd();
  const distDir = path.resolve(rootDir, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        ws: enableHmr ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    const hasKey = Boolean((process.env.GOOGLE_BOOKS_API_KEY || '').trim());
    console.log(
      `[library-rotation] listening on http://${HOST}:${PORT} (Google Books server key: ${
        hasKey ? 'configured' : 'not set — using shared quota + Open Library fallback'
      })`
    );
  });
}

startServer();
