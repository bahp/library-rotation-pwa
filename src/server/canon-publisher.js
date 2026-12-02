/**
 * @fileoverview Server-only publisher for Curated Discovery Canon:
 * - Writes validated canon JSON locally to `/public/curated-canon.json`
 *   and syncs the bundled JS mirror `/src/data/curated-canon.js`.
 * - Optionally commits & pushes `public/curated-canon.json` to GitHub via
 *   the Contents REST API when server env vars (`GITHUB_CANON_TOKEN`,
 *   `GITHUB_CANON_OWNER`, `GITHUB_CANON_REPO`) are configured.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  normalizeCanonEntryList,
  serializeCanonJson,
} from '../features/catalog/canon-engine.js';
import { DEFAULT_CURATED_CANON_META } from '../data/curated-canon.js';

/**
 * Returns non-secret status about GitHub Canon publishing capability.
 */
export function getCanonPublisherStatus() {
  const token = (process.env.GITHUB_CANON_TOKEN || '').trim();
  const owner = (process.env.GITHUB_CANON_OWNER || '').trim();
  const repo = (process.env.GITHUB_CANON_REPO || '').trim();
  const branch = (process.env.GITHUB_CANON_BRANCH || 'main').trim() || 'main';
  const filePath = (process.env.GITHUB_CANON_PATH || 'public/curated-canon.json').trim() || 'public/curated-canon.json';
  const githubConfigured = Boolean(token && owner && repo);

  return {
    ok: true,
    githubConfigured,
    repoSlug: githubConfigured ? `${owner}/${repo}` : '',
    branch,
    filePath,
  };
}

/**
 * Formats `src/data/curated-canon.js` matching the updated canon payload.
 * @param {import('../types/models.js').CanonBookEntry[]} entries
 * @param {{ name: string, description: string, updatedAt: string }} meta
 */
function formatBundledCanonModule(entries, meta) {
  const serializedEntries = JSON.stringify(entries, null, 2);
  const serializedMeta = JSON.stringify(
    {
      version: 1,
      name: meta.name,
      description: meta.description,
      updatedAt: meta.updatedAt,
    },
    null,
    2
  );
  return `/**
 * @fileoverview Bundled starter Discovery Canon matching \`/public/curated-canon.json\` so
 * discovery & Bunko librarian work immediately offline and in tests even before syncing a remote GitHub canon.
 */

export const DEFAULT_CURATED_CANON_META = Object.freeze(${serializedMeta});

/** @type {ReadonlyArray<import('../types/models.js').CanonBookEntry>} */
export const DEFAULT_CURATED_CANON_ENTRIES = Object.freeze(${serializedEntries});
`;
}

/**
 * Validates canon entries, persists `/public/curated-canon.json` + `/src/data/curated-canon.js`,
 * and optionally updates the single canon JSON file on GitHub via the GitHub Contents API.
 *
 * @param {{
 *   entries: unknown,
 *   name?: string,
 *   description?: string,
 *   commitMessage?: string,
 *   writeLocal?: boolean
 * }} payload
 */
export async function publishCuratedCanon(payload) {
  if (!payload || !Array.isArray(payload.entries)) {
    return {
      status: 400,
      ok: false,
      error: 'INVALID_PAYLOAD',
      message: 'Canon publish payload must include an "entries" array.',
    };
  }

  const normalizedEntries = normalizeCanonEntryList(payload.entries);
  if (normalizedEntries.length === 0) {
    return {
      status: 400,
      ok: false,
      error: 'EMPTY_CANON',
      message: 'Canon publish requires at least one valid book entry with a title.',
    };
  }

  const name =
    typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim().slice(0, 120)
      : String(DEFAULT_CURATED_CANON_META.name);
  const description =
    typeof payload.description === 'string' && payload.description.trim()
      ? payload.description.trim().slice(0, 320)
      : String(DEFAULT_CURATED_CANON_META.description);

  const jsonContent = serializeCanonJson(normalizedEntries, { name, description });
  const parsedEnvelope = JSON.parse(jsonContent);
  const updatedAt = String(parsedEnvelope.updatedAt || new Date().toISOString());

  let localUpdated = false;
  if (payload.writeLocal !== false) {
    const rootDir = process.cwd();
    const publicPath = path.resolve(rootDir, 'public/curated-canon.json');
    const jsModulePath = path.resolve(rootDir, 'src/data/curated-canon.js');
    await fs.writeFile(publicPath, `${jsonContent}\n`, 'utf8');
    await fs.writeFile(
      jsModulePath,
      formatBundledCanonModule(normalizedEntries, { name, description, updatedAt }),
      'utf8'
    );
    localUpdated = true;
  }

  const token = (process.env.GITHUB_CANON_TOKEN || '').trim();
  const owner = (process.env.GITHUB_CANON_OWNER || '').trim();
  const repo = (process.env.GITHUB_CANON_REPO || '').trim();
  const branch = (process.env.GITHUB_CANON_BRANCH || 'main').trim() || 'main';
  const filePath = (process.env.GITHUB_CANON_PATH || 'public/curated-canon.json').trim().replace(/^\/+/, '');

  if (!token || !owner || !repo) {
    return {
      status: 200,
      ok: true,
      localUpdated,
      githubUpdated: false,
      entryCount: normalizedEntries.length,
      updatedAt,
      message:
        'Updated local public/curated-canon.json and bundled starter canon. Set GITHUB_CANON_TOKEN, GITHUB_CANON_OWNER, and GITHUB_CANON_REPO on the server to push directly to GitHub.',
    };
  }

  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'bunko-canon-publisher',
  };

  let existingSha;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    method: 'GET',
    headers: ghHeaders,
  });
  if (getRes.status === 200) {
    const existingData = /** @type {Record<string, any>} */ (await getRes.json());
    if (typeof existingData?.sha === 'string') {
      existingSha = existingData.sha;
    }
  } else if (getRes.status !== 404) {
    const errText = await getRes.text().catch(() => '');
    return {
      status: 200,
      ok: false,
      localUpdated,
      githubUpdated: false,
      error: 'GITHUB_LOOKUP_FAILED',
      message: `Saved local canon file, but GitHub lookup failed (${getRes.status})${errText ? `: ${errText.slice(0, 140)}` : ''}.`,
    };
  }

  const commitMessage =
    typeof payload.commitMessage === 'string' && payload.commitMessage.trim()
      ? payload.commitMessage.trim().slice(0, 140)
      : `Update curated Discovery Canon (${normalizedEntries.length} books)`;

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...ghHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage,
      content: Buffer.from(`${jsonContent}\n`, 'utf8').toString('base64'),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errBody = await putRes.text().catch(() => '');
    return {
      status: 200,
      ok: false,
      localUpdated,
      githubUpdated: false,
      error: 'GITHUB_COMMIT_FAILED',
      message: `Saved local canon file, but GitHub commit failed (${putRes.status})${errBody ? `: ${errBody.slice(0, 140)}` : ''}.`,
    };
  }

  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
  return {
    status: 200,
    ok: true,
    localUpdated,
    githubUpdated: true,
    entryCount: normalizedEntries.length,
    updatedAt,
    repoSlug: `${owner}/${repo}`,
    branch,
    rawUrl,
    message: `Published ${normalizedEntries.length} books to ${owner}/${repo} (${branch}) and updated local files.`,
  };
}
