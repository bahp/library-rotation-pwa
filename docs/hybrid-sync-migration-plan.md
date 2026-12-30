# Bunko UI ↔ Bunko Server: Focused Hybrid Architecture & Migration Plan

> **Scope:** Architecture & migration specification only (**no code or schema changes yet**).  
> **Server Spec Reviewed:** `openapi.json` — *Bunko Ingestor QA API* `v0.3.0` (OpenAPI `3.1.0`, 77 paths / 88 operations).  
> **Client Reviewed:** `library-rotation-pwa` (`library_rotation_db` v5, `bunko_vectors_v1`, `bunko_discovery_cache_v1`, `server.ts` proxy).  
> **Core Principle:** Keep Bunko **100% usable locally and offline** today, connect **optionally** to `bunko-server` when available, and keep a clean seam so heavy work (external search, recommendations, enrichment, media & backups) can gradually move to the server—keeping the UI client thin.

> **Readability note:** Tables in this revision are intentionally compact (3–4 short columns) and paired with bulleted checklists so they stay readable in narrow panes without horizontal overflow or overlap.

---

## Key Correction & Architectural Simplification

1. **`GET /api/ingest/search-title` is EXTERNAL search (not catalog search).**
   - It queries **outside** Bunko (Open Library, Google Books, etc.) and returns `TitleSearchCandidateOut[]` with `in_catalog` / `existing_book_key` flags already resolved against Bunko's database.
   - Internal Bunko catalog search is **`GET /api/books/search`**.
   - Keep these two endpoints strictly separate—together they power the ideal two-step flow: **search Bunko first** → **search outside via `/api/ingest/search-title` if missing** → **save/ingest into Bunko**.

2. **Most of the 88 endpoints in `openapi.json` are QA/operator tools—`bunko-ui` does NOT need them.**
   - Out of 88 operations, the family app only needs **~12–15 existing endpoints** (to read books, search externally, get recommendations/digest, and trigger ISBN ingestion) plus a **compact set of new endpoints** (auth, push/pull sync, personal reading state, user tags, notes/comments, and audio/photo media).
   - The other **~65+ QA endpoints** (diagnostics, triage, CLI, scraping list configs, raw parse/merge, GitHub publish, query logs, encoding comparison) should simply be **ignored by `bunko-ui`** and locked behind admin auth on the server.

---

## Legend

- **`KEEP / ADAPT`** — Use it, with minor adjustments (auth, versioning, idempotency, soft delete, or typed schema).
- **`REPLACE / SPLIT`** — Separate client-facing runtime behavior from admin/QA internals or slow sync jobs.
- **`NEW`** — Must be added to `bunko-server` for sync, user data, tags, comments, audio, or accounts.
- **`LOCAL-ONLY`** — Stays in browser storage (or QA-only on the server); `bunko-ui` must not depend on it.

---

## 1. Current State Audit (What Really Matters from `openapi.json`)

### 1.1 The Essential Endpoints `bunko-ui` Actually Uses

**Health & Configuration**
- `GET /api/health` — **`REPLACE / SPLIT`**  
  Currently leaks `database_url` and `ollama_url`. Split into a lean public `GET /api/v1/health` (liveness + versions only) and an admin health route.
- `GET /api/meta` — **`REPLACE / SPLIT`**  
  Useful for discovering server capabilities (active sources, vocabularies, LLM models), but leaks internal URLs/config. Expose a safe subset at `GET /api/v1/capabilities`.
- `GET /api/recommendations/client-config/preview` — **`REPLACE / SPLIT`**  
  Exposes `client_config.json` (featured characters, creators, series, shelves, hidden tags). Replace with `GET /api/v1/config/client` (typed, `ETag`-cached, remove arbitrary `config_path` param).

**Getting Books from Bunko (Internal Catalog)**
- `GET /api/books/search` — **`KEEP / ADAPT`**  
  SQL-backed catalog search with filters and keyset cursor (`after_sort`, `after_key`). Add `updated_at` and `version` to `preview` fields and exclude soft-deleted rows.
- `GET /api/books` — **`REPLACE / SPLIT`**  
  Redundant with `/api/books/search`; ignore on client.
- `GET /api/books/{book_key}` — **`KEEP / ADAPT`**  
  Single book record (`UnifiedBookExport`). Default client reads to `detail=minimal` or `standard`; add `ETag`, `version`, `updated_at`, `deleted_at`.
- `GET /api/catalog` — **`KEEP / ADAPT`**  
  Use **only** for initial bulk bootstrap/offline snapshot download (paired with a `snapshot_cursor`). Don't re-fetch the whole catalog for updates once delta sync exists.
- `GET /api/series` & `GET /api/series/{series_name}` — **`KEEP / ADAPT`**  
  Powers Series Hubs. Add typed response schema + opaque `series_id` so renaming a series doesn't break URLs.
- `GET /api/diagnostics/same-work/groups` — **`KEEP / ADAPT`**  
  Read-only confirmed sibling-ISBN edition clusters (helps `bunko-ui` avoid showing paperback + hardcover duplicates as separate books).
- `GET /api/digest` — **`KEEP / ADAPT`**  
  Curated Home digest (`newest`, `popular`, `seasonal`, `rotation`). Add typed schema + `ETag`.

**Searching Outside Bunko & Growing the Catalog**
- `GET /api/ingest/search-title` — **`KEEP / ADAPT`**  
  **External provider search** (Open Library, Google Books, etc.). Add server-side caching, rate limiting, and optional language filter. Plugs straight into `bunko-ui`'s existing `MetadataProvider` seam (`src/features/catalog/catalog-service.js`) alongside the local fallback.
- `POST /api/discovery/authors/search` — **`KEEP / ADAPT`**  
  External search for missing books by an author, already deduplicated against Bunko's catalog. Great for "More by this author" / expansion shelves.
- `GET /api/discovery/authors` & `GET /api/discovery/candidates` — **`KEEP / ADAPT`**  
  Optional read-only Author Hub counts and tracked expansion candidates.
- `POST /api/books/{book_key}/pipeline` — **`REPLACE / SPLIT`**  
  Currently a synchronous multi-step QA endpoint. Wrap a clean client-facing `POST /api/v1/catalog/resolve-isbn` (fast cached fetch+parse+merge; enqueue slow scrape/LLM enrichment asynchronously).
- `POST /api/ingest/isbns` — **`REPLACE / SPLIT`**  
  Convert to an async `202 Accepted` batch job (poll `GET /api/v1/jobs/{job_id}`) so bulk barcode scanning never times out on mobile.
- `POST /api/books/{book_key}/enrich` — **`REPLACE / SPLIT`**  
  Make async (`202 Accepted`) and optional. Client keeps offline `rule-tagger.js` as fallback.

**Recommendations (Moving Heavy Compute Server-Side)**
- `POST /api/recommendations/similar` & `GET /api/recommendations/similar/{book_key}` — **`KEEP / ADAPT`**  
  Core thin-client similarity API (tags + metadata + server embeddings). Add optional `exclude_book_keys[]`, `age_min_months`/`age_max_months`, and typed response schema.
- `GET /api/recommendations/approaches` & `GET /api/recommendations/encodings` — **`KEEP / ADAPT`**  
  Exposes available scoring presets and embedding slots so client never mixes incompatible vector spaces.

**Catalog Corrections & Backups (Existing Curation Routes)**
- `GET /api/curation/overrides/{book_key}` — **`KEEP / ADAPT`**  
  Reads manual catalog overrides for a book.
- `PUT /api/curation/overrides/{book_key}` — **`REPLACE / SPLIT`**  
  Currently replaces the whole override blob per book; change to field-level `PATCH` (or require `base_version`) so edits from two devices merge cleanly.
- `DELETE /api/curation/overrides/{book_key}` — **`KEEP / ADAPT`**  
  Switch to soft-delete tombstone.
- `POST /api/curation/books/{book_key}/tag-reviews` & `DELETE` — **`KEEP / ADAPT`**  
  Useful if household feedback ("this tag is wrong/noise") feeds back into Bunko's shared catalog curation.
- `DELETE /api/books/{book_key}` — **`KEEP / ADAPT`**  
  Admin/curator-only; convert to soft delete (`deleted_at`) so offline devices notice removals.
- `GET /api/curation/export` & `POST /api/curation/import` — **`KEEP / ADAPT`**  
  Admin backup/restore (remove hardcoded `/home/bahp/...` disk write side effect from `GET`).

**Polling Async Jobs**
- `GET /api/jobs/{job_id}` & `POST /api/jobs/{job_id}/cancel` — **`KEEP / ADAPT`**  
  Used only to track async ISBN ingest / enrichment jobs kicked off by the client.

---

### 1.2 Everything Else in `openapi.json` (Ignored by `bunko-ui` / QA-Only)

These **~60 operations** stay server-internal or QA-workbench-only (`LOCAL-ONLY` / admin-gated). **`bunko-ui` does not call them:**

- **`diagnostics/*` (13 of 14 ops):** Summary, per-book QA, sync, title-fix suggestion, patch finding, bulk rule status, history, recompute, same-work suggestion review/discard/remove/dissolve. *(Only `GET /api/diagnostics/same-work/groups` is useful read-only to `bunko-ui`.)*
- **`triage/*` (4 ops):** Policies, run, batches, rollback.
- **`cli/*` (3 ops):** Command list, schema, run. *(Security: never expose to client PWA.)*
- **`discovery/lists/*` (10 ops):** Scraped list URL CRUD, server-local ISBN file reads, TOML import, scrape jobs.
- **`jobs` internals (4 ops):** List all jobs, logs, SSE log stream, diagnostics recompute.
- **`catalog` internals (5 ops):** `fetch`, `parse`, `merge`, `query-logs`, `books/{key}/export`, `publish` to GitHub.
- **`curation` internals (5 ops):** QA acknowledgements, `export_iter`, `books/{key}/review` PUT/DELETE.
- **`recommendations` internals (5 ops):** `compute` encodings (admin job), `compare` (GET/POST), `capabilities` (merged into `/api/v1/capabilities`; drop user-supplied `ollama_url` SSRF risk), `bundle/publish`, `similarity/export`.
- **`series` writes (4 ops):** Create/dissolve/add/remove series members (curator/admin-only).
- **`discovery/candidates/{group_key}` PATCH (1 op):** Curator-only status change.

---

### 1.3 Critical Gaps in `openapi.json` v0.3.0

1. **No auth or identity at all:** Zero `securitySchemes`, no users, no households, no device IDs, no role separation (`member` vs `curator` vs `admin`).
2. **No endpoint to receive local Bunko pushes:** `src/core/sync-service.js` already builds a push payload (`schema_version: 2`, `device_id`, `books[]`, `overrides[]`, `events[]`), but `openapi.json` has **no push/sync receiver**.
3. **No personal user-data layer:** No server tables/routes for **reader profiles**, **personal book copies** (owned/wishlist/loan/condition/loved/ratings), **user tags**, **comments/notes**, **audio recordings**, **rotations**, or **custom presets**.
4. **No sync primitives:** No monotonic `change_seq` cursor for delta pulls, no `deleted_at` tombstones, no `Idempotency-Key`, no `version` / optimistic locking.
5. **Data-model mismatches at the wire boundary:**
   - **Age:** client stores **years** (`ageMin`/`ageMax`); server stores **months** (`age_min_months`/`age_max_months`).
   - **Tags:** client stores structured `BookTag[]` (`{ slug, label, source, detail, confidence }`); server stores prefixed strings (`theme:friendship`, `tone:playful`).
   - **Format:** client uses `'board-book' | 'hardcover' | 'paperback'`; server carries raw adapter strings (`"Hardback"`, `"Paperback"`).
   - **Language:** client uses full names (`'english'`); server uses ISO codes (`"en"`).
   - **LLM / embeddings:** PWA `server.ts` uses **Gemini** (`gemini-4-hydrogen`, `gemini-embedding-2`); QA server uses **Ollama** (`qwen3:14b`, `gemma4:12b`, `bge-m3`). Never mix vector spaces.
6. **Security hardening needed before exposing beyond localhost:**
   - Gate `/api/cli/*`, `/api/discovery/lists/files/content`, and `write_files=true` behind admin/localhost.
   - Remove `database_url`, `ollama_url`, and `/home/bahp/...` paths from public responses.
   - Drop arbitrary `ollama_url` query param (SSRF) and `config_path` / `output_path` params (path traversal).

---

## 2. How to Combine `bunko-ui` with `bunko-server` (Clean Architecture)

### 2.1 Three Simple Modes (Client Stays 100% Offline-Safe)

| Mode | Behavior | When to Use |
| --- | --- | --- |
| **`local`** *(default today)* | 100% IndexedDB + direct/proxy Open Library & Google Books. | Privacy-first / offline / no server configured. |
| **`hybrid`** *(recommended next)* | Local-first UI + instant writes; pushes local data & pulls catalog/changes on demand, reconnect, or schedule. | Personal backup, growing Bunko's catalog, multi-device sync. |
| **`server-preferred`** *(future thin client)* | Delegates external search, catalog queries, recommendations, enrichment & media to `bunko-server`; keeps IndexedDB as fast offline cache. | Thin UI client with heavy logic centralized on server. |

### 2.2 Exact Integration Points in the Existing `bunko-ui` Codebase

No rewrite needed—`bunko-ui` already has clean seams:

- **`src/features/catalog/catalog-service.js`**  
  Plug in a new `BunkoServerProvider` right alongside `google-books-provider.js` and `open-library-provider.js`. In `hybrid`/`server-preferred` mode, it calls **`GET /api/ingest/search-title`** for external lookups and **`POST /api/v1/catalog/resolve-isbn`** for barcode scans—falling back automatically if offline.
- **`src/features/catalog/catalog-loader.js`**  
  Already maps `bunko-metadata` v2 JSON into `catalog_books`! Add delta-pull support (`GET /api/v1/sync/catalog/changes?cursor=...`) so devices stop re-downloading the full `public/data/catalog.json` file.
- **`src/features/catalog/client-config-loader.js`**  
  Fetch `GET /api/v1/config/client` with `ETag` caching; fall back to bundled `public/data/client_config.json`.
- **`src/core/sync-service.js`**  
  Already implements outbox enqueueing, exponential backoff, 24h catch-up, and `flushQueue()`. Extend it from **push-only** to **Push → Pull**, add per-item acknowledgements, and widen entity coverage (user tags, comments, audio metadata, profiles, rotations).
- **`src/features/tagging/recommendations.js` & `vector-store.js`**  
  Add a server adapter calling **`POST /api/recommendations/similar`** (and future `/for-profile`). If offline or server unavailable, fall back seamlessly to local `bunko_vectors_v1` (256d TF-IDF) + rule scoring.
- **`server.ts` (current Express proxy in this repo)**  
  Keep it optional for **standalone/no-Bunko-server deployments** (Google Books key protection + optional Gemini). When connected to a full `bunko-server`, `bunko-ui` calls `bunko-server` directly for search, ingestion, recommendations, and sync.

---

## 3. Storage & Sync Topology (Push / Pull / Media / Conflicts)

### 3.1 Write Path (Local-First Outbox)

Every mutation writes to IndexedDB **first** (UI never waits on network) and queues a compact outbox item in `sync_queue` in the **same transaction**:

- **Mutation fields:** `id` (UUID = `idempotency_key`), `entity_type`, `entity_id`, `op` (`upsert` | `patch` | `delete` | `append`), `base_version`, `client_updated_at`, `payload` (JSON only — **no base64 photos or audio**).
- **Coalescing:** Repeated pending edits to the same `(entity_type, entity_id)` merge into one outbox item. Append-only `events` and `delete` boundaries are never merged away.
- **Per-item server acks:** `POST /api/v1/sync/push` returns status per item (`accepted`, `duplicate`, `conflict`, `retryable_error`, `rejected`). One bad record never blocks the rest of the queue.

### 3.2 Pull Path (Two Independent Cursors + Tombstones)

- **Catalog cursor (`catalogCursor`):** Pulls shared `catalog_books`, `series`, `same_work` clusters, and `client_config` version bumps.
- **User/Household cursor (`stateCursor`):** Pulls your synced books, user tags, comments/notes, audio metadata, overrides, profiles, rotations, and custom presets.
- **Cursor rule:** Use a monotonic integer `change_seq` generated inside the server DB transaction—never rely on wall-clock `updated_at` alone (clock skew causes skipped updates).
- **Soft deletes:** Deleted items arrive as `{ entity_type, entity_id, deleted_at, change_seq, version }` tombstones. Keep tombstones on the server for **90–180 days**.
- **Expired cursor (`410 Gone`):** Trigger a safe full resnapshot while preserving any unpushed local `sync_queue` items.

### 3.3 Sync Cadence & Failure Handling

- **Manual ("Sync now"):** Always available; ignores backoff timer.
- **On-change (debounced):** Existing `1500 ms` debounce batches rapid edits.
- **On reconnect / foreground:** Trigger catch-up on `window.online` or `visibilitychange` (if outbox non-empty or pull stale > 15 min).
- **Periodic catch-up:** Configurable **`6h` / `12h` / `24h` / `manual-only`** (extending existing `sync24hCatchUp`).
- **Backoff:** Exponential (`30s → 60s → 2m → 4m → 8m → 16m`, capped at `1h`) with ±20% jitter.
- **Auth errors (`401`/`403`):** Pause sync immediately without losing queue or burning retries; prompt re-auth.
- **Validation errors (`400`/`422`/`413`):** Mark just that item `rejected` with server reason; keep draining healthy items.
- **Cross-tab safety:** Use Web Locks API (`navigator.locks`) so two open browser tabs don't double-push.

### 3.4 Conflict Resolution (Simple, Predictable Rules)

| Entity | Strategy | Why |
| --- | --- | --- |
| **Shared `catalog_books`** | Server wins | Read-only reference catalog; user edits live in overrides / personal layer. |
| **`staged_books`** | Insert + dedupe | Server matches by ISBN-13 and returns canonical `book_key`. |
| **Overrides / user tags** | Field / tag-level merge | Different fields or tags merge cleanly; same-field concurrent edit → quarantine or LWW. |
| **Comments / notes** | Per-note ID merge | Different notes never collide; same-note delete wins over stale edit. |
| **Audio recordings** | Immutable blob + metadata LWW | Audio files never change once uploaded (SHA-256 keyed). |
| **Events** | Append-only union | Deduplicated by UUID `id`; zero conflicts possible. |
| **Profiles & read lists** | Scalar LWW + set union | `readHistoryBookIds` merges safely (`read` beats `currentlyReading`). |
| **Rotations** | Checkoff union + single active rule | Only 1 `active` rotation per profile (latest `activatedAt` wins; other becomes `saved`). |
| **UI settings & API keys** | **`LOCAL-ONLY`** | Theme, card size, nav chrome, tokens & keys never sync. |

### 3.5 Binary Media (Voice Notes & Photos)

**Never put audio bytes or base64 `data:image/` strings inside JSON sync payloads.**
- Push a small **JSON metadata record** (`recording_id`, `book_id`, `duration_sec`, `mime_type`, `byte_size`, `sha256`, `caption`, `author_profile_id`).
- Upload/download the actual binary separately via **`POST /api/v1/media/upload`** and **`GET /api/v1/media/{media_id}`** (content-hash deduplicated, e.g., ≤ 10 MB per audio clip, compressed cover/note images ≤ 1–2 MB).
- While offline or if media sync is disabled, recordings remain safely playable in IndexedDB `audio_blobs`.

---

## 4. Target Minimal API Contract (What `bunko-ui` Actually Calls)

Grouped cleanly by purpose under `/api/v1/`:

### A. Discovery & Health
- `GET /api/v1/health` — **`REPLACE / SPLIT`** *(from `/api/health`; public, fast, no secrets/paths)*
- `GET /api/v1/capabilities` — **`REPLACE / SPLIT`** *(from `/api/meta` + `/api/recommendations/capabilities`; tells UI what's enabled)*
- `GET /api/v1/config/client` — **`REPLACE / SPLIT`** *(from `/api/recommendations/client-config/preview`; `ETag`-cached)*

### B. Auth & Device Identity *(New — see Section 6 for recommendation)*
- `POST /api/v1/auth/login` — **`NEW`**
- `POST /api/v1/auth/refresh` — **`NEW`**
- `POST /api/v1/auth/logout` — **`NEW`**
- `GET /api/v1/auth/me` — **`NEW`**
- `POST /api/v1/devices/register` — **`NEW`** *(registers `deviceId` from `sync_meta`)*
- `GET /api/v1/devices` & `DELETE /api/v1/devices/{device_id}` — **`NEW`**

### C. Reading Books from Bunko & Outside Providers
- `GET /api/v1/books/search` — **`KEEP / ADAPT`** *(internal Bunko catalog search)*
- `GET /api/v1/books/{book_key}` — **`KEEP / ADAPT`** *(single canonical book)*
- `GET /api/v1/series` & `/{series_id}` — **`KEEP / ADAPT`** *(series hubs)*
- `GET /api/v1/same-work/groups` — **`KEEP / ADAPT`** *(edition dedupe)*
- `GET /api/v1/digest` — **`KEEP / ADAPT`** *(curated digest)*
- `GET /api/v1/ingest/search-title` — **`KEEP / ADAPT`** *(external search: Open Library, Google Books, etc.)*
- `POST /api/v1/discovery/authors/search` — **`KEEP / ADAPT`** *(external author expansion)*
- `POST /api/v1/catalog/resolve-isbn` — **`REPLACE / SPLIT`** *(fast thin-client ISBN fetch+merge)*
- `POST /api/v1/catalog/ingest-batch` — **`REPLACE / SPLIT`** *(async `202` batch ISBN ingest)*
- `GET /api/v1/jobs/{job_id}` & `POST .../cancel` — **`KEEP / ADAPT`** *(poll async jobs)*

### D. Recommendations & Optional AI Enrichment
- `POST /api/v1/recommendations/similar` — **`KEEP / ADAPT`** *(hybrid similarity)*
- `GET /api/v1/recommendations/similar/{book_key}` — **`KEEP / ADAPT`** *(cacheable GET)*
- `POST /api/v1/recommendations/for-profile` — **`NEW`** *(uses synced profile ratings, loves, events)*
- `POST /api/v1/books/{book_key}/enrich` — **`REPLACE / SPLIT`** *(async `202` LLM tagging)*

### E. Syncing Local Data, User Tags, Comments, Audio & Catalog Expansion
- `POST /api/v1/sync/push` — **`NEW`** *(batched outbox push: staged books, overrides, personal books, user tags, comments, audio metadata, profiles, rotations, events)*
- `GET /api/v1/sync/changes` — **`NEW`** *(cursor delta pull for household/user data + tombstones)*
- `GET /api/v1/sync/catalog/changes` — **`NEW`** *(cursor delta pull for shared catalog + tombstones)*
- `GET /api/v1/sync/snapshot` & `/catalog/snapshot` — **`NEW` / `KEEP / ADAPT`** *(first-device bootstrap & `410` recovery)*
- `GET /api/v1/sync/conflicts` & `POST .../resolve` — **`NEW`** *(optional conflict inspection/resolution)*
- `POST /api/v1/media/upload` & `GET /api/v1/media/{media_id}` — **`NEW`** *(binary audio recordings & photos)*
- `PATCH /api/v1/catalog/overrides/{book_key}` — **`REPLACE / SPLIT`** *(field-level correction proposal/edit)*
- `POST /api/v1/catalog/books/{book_key}/tag-reviews` — **`KEEP / ADAPT`** *(community/owner tag quality feedback)*
- `GET /api/v1/backup/export` & `POST /api/v1/backup/import` — **`KEEP / ADAPT`** *(clean backup without disk-path side effects)*

---

## 5. Local Database Sync Readiness (Compact Summary)

Bunko stores data across **3 IndexedDB DBs** + `localStorage`:

- **`library_rotation_db` (v5 → future v6):**
  - `catalog_books` *(pull-only)* — key: `book_key` (ISBN-13). Add: `version`, `change_seq`, `deleted_at`. Limit: ≤ 16 KB/book.
  - `staged_books` *(push + reconcile)* — key: `book_key`. Add: `sync_status`, `canonical_book_key`, `deleted_at`. Limit: ≤ 16 KB/book.
  - `books` *(personal copies, bidirectional)* — key: `id` (UUID), ref `book_key`. Add: `updated_at`, `deleted_at`, `version`, `sync_status`. Limit: ≤ 24 KB JSON (no inline images).
  - `overrides` *(field diffs, bidirectional)* — key: `id` (`ovr_*`), logical `(book_key, field_name)`. Add: `version`, `base_version`, `deleted_at`. Limit: ≤ 8 KB/row.
  - `events` *(push-only, immutable)* — key: `id` (`evt_*`). Add: `sync_status`. Limit: ≤ 4 KB/row; keep 5,000-row cap (prune synced first).
  - `app_state` *(split before syncing!)* — Extract/track individually: `profiles[]`, `rotations[]`, `customPresets[]`, `presetOverrides{}`, `librarianMemoryByProfile{}`. Keep `notifications[]`, `librarianConversationsByProfile{}` (unless opted in), and UI/secret `settings` **`LOCAL-ONLY`**.
  - `sync_queue` *(outbox)* — key: `id` (= `idempotency_key`). Add: `op`, `base_version`, `'conflict'|'rejected'` status. Batch limit: ≤ 1 MB or 100 items.
  - `sync_meta` *(control)* — Add: `syncMode`, `syncCadence`, `stateCursor`, `catalogCursor`, `lastPulledAt`, `consecutiveFailures`.
  - `sync_conflicts` ***(new store)*** — Quarantined conflicts awaiting user/auto resolution.
  - `audio_blobs` *(optional binary sync)* — key: `recordingId`. Add upload manifest (`sha256`, `remote_media_id`, `upload_status`).
  - `book_payloads` — **`LOCAL-ONLY`** (server keeps its own raw snapshots).
- **`bunko_vectors_v1`** — **`LOCAL-ONLY`** (rebuildable embedding cache; clear if server encoding/dimension changes).
- **`bunko_discovery_cache_v1`** — **`LOCAL-ONLY`** (7-day Open Library subject cache).
- **`localStorage` (`lr_*`)** — **`LOCAL-ONLY`** (theme, layout, API keys, sync token, dismissed alerts).

**Push ordering (to satisfy foreign keys):**
`profiles` → `staged_books` → `books` → `overrides` → `presets` → `rotations` → `librarian_memory` → `events`. *(Soft deletes work in any order.)*

---

## 6. Recommended Server-Side Data Model (Users, Profiles, Tags, Comments, Audio)

Because `openapi.json` v0.3.0 only models the **shared book catalog**, here is the cleanest, minimal **relational design** to add on `bunko-server`:

### 6.1 Users vs. Households vs. Reader Profiles (Recommended)

Do **not** mix login accounts with kids' reading profiles. Use a 3-tier hierarchy—it works identically for **one person today** and **multiple families later**:

- **`users`** (Login identity)
  - `id` (UUID), `email` (nullable for single-owner mode), `role` (`owner` | `member` | `curator` | `admin`), `created_at`.
  - *Start simple:* For Phase 1 (solo/family self-hosted), you can seed **one household** and authenticate devices with a **long-lived device token generated from a pairing code/admin secret**—no email/password UI needed until you want public accounts!
- **`households`** (Tenant / sharing boundary)
  - `id` (UUID), `name`, `created_at`.
  - All personal data (`reader_profiles`, `household_books`, `user_tags`, `comments`, `media`, `rotations`) scopes to `household_id`. Two parents' phones share one `household_id` and see the exact same shelves and kids.
- **`household_members`** (Links `users` ↔ `households`)
  - `household_id`, `user_id`, `role`.
- **`devices`** (Revocable sync identity)
  - `id` (client `deviceId`), `household_id`, `user_id`, `name`, `token_hash`, `last_seen_at`, `revoked_at`.
- **`reader_profiles`** (Mirrors Bunko `ChildProfile`)
  - `id` (UUID), `household_id`, `name`, `birth_date` (nullable), `reading_stage`, `favorite_topics_json`, `default_rotation_size`, `cooldown_days`, `avatar_tone`, `version`, `updated_at`, `deleted_at`.

### 6.2 Separating Shared Catalog vs. Personal Library vs. Expansion Inbox

Keep the canonical catalog clean while letting users save *anything*:

- **`catalog_books`** *(existing — shared, curated)*  
  Keyed by `book_key` (ISBN-13). Add `version`, `updated_at`, `deleted_at`, `change_seq`.
- **`staged_books`** *(new inbox for catalog expansion)*  
  When `bunko-ui` pushes a scanned/manual book that isn't in `catalog_books`, store it here with `submitted_by_household_id`, `raw_payload_json`, `status` (`pending` | `promoted` | `merged` | `rejected`), `canonical_book_key`.  
  → Your existing QA UI can review these and promote popular/missing books into `catalog_books`!
- **`household_books`** *(new — user's personal copy & state)*  
  Keyed by `(id UUID, household_id)`, nullable FK `book_key → catalog_books.book_key`.  
  Stores: `collection_status` (`owned` | `wishlist` | `interested` | `library`), `condition`, `owners_json`, `exclude_from_rotations`, `spine_color`, `dominant_color`, `edition`, `estimated_value`, `version`, `updated_at`, `deleted_at`.
- **`profile_book_state`** *(new — per-reader love/rating/read state)*  
  Keyed by `(household_id, profile_id, book_id)`.  
  Stores: `status` (`unread` | `reading` | `read`), `loved` (bool), `rating` (1–5 nullable), `last_read_at`, `version`, `updated_at`, `deleted_at`.  
  *(Much cleaner and conflict-free than merging nested JSON maps!)*

### 6.3 User Tags, Comments/Notes, and Audio Recordings

Keep **personal annotations** distinct from **shared catalog curation**:

- **`user_tags`** *(personal tags — instant, zero moderation)*  
  `id`, `household_id`, `book_id`, `book_key` (nullable), `tag_slug`, `label`, `action` (`add` | `hide`), `created_by_profile_id`, `updated_at`, `deleted_at`.  
  *Bonus:* Aggregate anonymized counts later to suggest new canonical tags in QA!
- **`catalog_overrides`** *(existing `book_overrides` — shared catalog fixes)*  
  Keep for curator/admin edits (or user-submitted "suggest a fix" proposals in `pending` status before promotion).
- **`book_notes`** *(comments & quotes)*  
  `id` (UUID), `household_id`, `book_id`, `book_key`, `author_profile_id`, `for_profile_id`, `text`, `media_id` (optional photo), `version`, `created_at`, `updated_at`, `deleted_at`.
- **`media_assets`** *(binary audio recordings & photos)*  
  `id` (UUID), `household_id`, `book_id`, `kind` (`audio_note` | `cover_photo` | `note_photo` | `preset_art`), `mime_type`, `byte_size`, `sha256`, `storage_key` (local disk volume or S3/R2 path), `duration_sec`, `title`, `author_profile_id`, `for_profile_id`, `created_at`, `deleted_at`.  
  *(Store bytes on disk volume or object storage—never BLOBs inside SQLite!)*

### 6.4 Rotations, Presets & Events

- **`rotations`** — `id`, `household_id`, `profile_id`, `title`, `status` (`active` | `saved` | `archived`), `rules_json`, `book_ids_json`, `completed_ids_json`, `picked_ids_json`, `placed_ids_json`, `activated_at`, `version`, `updated_at`, `deleted_at`.  
  *(Enforce partial unique index or app constraint: at most 1 `active` rotation per `(household_id, profile_id)` where `deleted_at IS NULL`.)*
- **`custom_presets`** & **`preset_overrides`** — `id`, `household_id`, payload JSON, optional `media_id`, `version`, `updated_at`, `deleted_at`.
- **`user_events`** — `id` (UUID PK = dedupe key), `household_id`, `profile_id`, `device_id`, `book_key`, `book_id`, `event_type`, `signal_kind`, `payload_json`, `created_at`.  
  *(Fuels future personalized recommendations on the server.)*

### 6.5 Sync Infrastructure Tables (Required Once)

- **`sync_change_log`** — `seq` (autoincrement BIGSERIAL / INTEGER PK), `scope` (`catalog` | `household`), `household_id` (nullable for catalog), `entity_type`, `entity_id`, `op` (`upsert` | `delete`), `version`, `changed_at`.
- **`sync_idempotency`** — PK `(household_id, device_id, idempotency_key)`, `status`, `response_json`, `created_at` (prune after 30 days).
- **`sync_conflicts`** — `id`, `household_id`, `entity_type`, `entity_id`, `field_name`, `base_value_json`, `local_value_json`, `server_value_json`, `device_id`, `status` (`open` | `resolved`), `created_at`, `resolved_at`.

### 6.6 SQLite vs. Postgres Recommendation

- **Today / Single household (1–5 devices):** **SQLite (WAL mode)** is completely fine—just serialize writes in one writer loop and store audio/photos on a mounted disk directory (or S3/R2).
- **Later / Multi-household public app:** Migrate to **PostgreSQL** (+ `pgvector` if you want unified SQL vector recommendations) once concurrent households exceed a handful. Designing with UUID keys and `sync_change_log` now makes that migration painless.

---

## 7. Phased Migration Plan (Server + Client Together)

### Phase 0 — Contract Freeze (No Code Changes)
- Agree on minimal `/api/v1/*` contract (Section 4) and data model (Section 6).
- Pick wire standards: age in **months**, ISO 639-1 **languages**, canonical **format** enum, UTC ISO-8601 timestamps, unified error format `{ error: { code, message, retryable, request_id } }`.
- Decide **Phase 1 auth shortcut**: single-household device pairing token vs. full user accounts.
- **Done when:** Shared JSON fixtures exist for book, external candidate, push batch, and delta response.

### Phase 1 — Server Read Path + Hardening (Additive `/api/v1/*`)
- **Server work:**
  - Leave existing QA `/api/*` routes untouched.
  - Lock down `/api/cli/*`, `/api/discovery/lists/files*`, `/api/triage/*`, and `write_files=true` to admin/localhost.
  - Add `/api/v1/health`, `/api/v1/capabilities`, `/api/v1/config/client` (strip `database_url`, `ollama_url`, disk paths, SSRF/path-traversal params).
  - Add `/api/v1/books/search`, `/api/v1/books/{book_key}`, `/api/v1/ingest/search-title` (external lookup!), `/api/v1/series`, `/api/v1/same-work/groups`, `/api/v1/digest`, `/api/v1/recommendations/similar`.
  - Add auth middleware + `devices` registration + CORS allowlist.
- **Client work:**
  - Add optional **Server URL + Token** setting and **Mode toggle** (`local` default / `hybrid`).
  - Wire `BunkoServerProvider` into `catalog-service.js` for external search (`/api/v1/ingest/search-title`) with automatic offline fallback.
- **Rollback:** Toggle client back to `local`; zero local data touched.

### Phase 2 — Server Push Capture & Catalog Expansion Loop (MVP Sync)
- **Server work:**
  - Create `staged_books`, `user_events`, `sync_idempotency`, `sync_change_log`, and add `version`/`updated_at`/`deleted_at` to `catalog_books` (soft delete on `DELETE`).
  - Implement `POST /api/v1/sync/push` (initially accepting `staged_book`, `override`, `event`, `tag_review`) + `GET /api/v1/sync/catalog/changes` + `GET /api/v1/sync/catalog/snapshot`.
  - Surface `staged_books` in your QA workbench so missing user-scanned books can be enriched & promoted into `catalog_books`.
- **Client work:**
  - Connect existing `src/core/sync-service.js` outbox to `POST /api/v1/sync/push` with per-item acks & idempotency keys.
  - Add catalog cursor delta pull into `catalog-loader.js`.
- **Rollback:** Disable push toggle; `sync_queue` safely retains pending items until re-enabled.

### Phase 3 — Full Household Sync (Profiles, Tags, Comments, Rotations, Audio)
- **Server work:**
  - Create `users`, `households`, `household_members`, `reader_profiles`, `household_books`, `profile_book_state`, `user_tags`, `book_notes`, `rotations`, `custom_presets`, `media_assets`, and `sync_conflicts`.
  - Expand `POST /api/v1/sync/push` + add `GET /api/v1/sync/changes`, `GET /api/v1/sync/snapshot`, `GET /api/v1/sync/conflicts`, `POST .../resolve`.
  - Add `POST /api/v1/media/upload` and `GET /api/v1/media/{media_id}` backed by disk volume or S3/R2.
- **Client work:**
  - Upgrade IndexedDB `library_rotation_db` `v5 → v6` (backup-tested, adds `updated_at`/`deleted_at`/`version`/`sync_status` + `sync_conflicts` + cursors in `sync_meta`).
  - Wire Push → Pull loop, Web Locks cross-tab guard, and `manual` / `6h` / `12h` / `24h` cadence selector.
  - Upload `audio_blobs` and note/cover photos out-of-band via `/api/v1/media/*` (never in JSON batches).
- **Rollback:** `local` mode continues reading all IndexedDB data with zero server dependency.

### Phase 4 — Shadow Soak Test → Optional Thin-Client (`server-preferred`)
- Run 2+ real devices offline → edit/scan/tag/comment/record → reconnect → verify zero lost edits, zero duplicate events, clean conflict handling, and `410 CURSOR_EXPIRED` recovery.
- Gradually flip heavy features behind `/api/v1/capabilities` flags:
  1. Catalog delta sync & `client_config`
  2. External book lookup (`/ingest/search-title`) & fast ISBN resolve (`/catalog/resolve-isbn`)
  3. Server recommendations (`/similar` + `/for-profile`) & `/digest`
  4. Async LLM enrichment (`/books/{key}/enrich`)
- **Result:** `bunko-ui` remains a thin, fast, offline-resilient interface whether a user runs 100% locally or fully server-backed.

---

## 8. Open Questions (Decide Before Phase 1 Coding)

1. **Auth & tenancy:** Start with a single-household pairing token/API key (simplest), or build email/passkey/OAuth user accounts immediately?
2. **Database engine:** Stay on SQLite (WAL mode) for single-household deployment, or move to PostgreSQL now?
3. **Media storage:** Where will voice recordings (`audio_blobs`) and photos live—local server disk volume, S3/R2, or keep `LOCAL-ONLY` for now?
4. **LLM & embeddings unification:** Will server enrichment/embeddings standardize on **Ollama** (`openapi.json`), **Gemini** (current `server.ts`), or both behind `/api/v1/capabilities`?
5. **Staged books privacy:** When a user scans a missing ISBN and pushes to `staged_books`, should it auto-enqueue upstream fetch/enrichment, or wait for manual QA review?
6. **Sync scope for private data:** Should `events` (`book_open` telemetry) and `librarianConversationsByProfile` sync by default or be opt-in?
7. **Hosting & CORS:** Same-origin reverse proxy (simplest cookies/PWA) or cross-origin API domain (Bearer token + CORS allowlist)?
8. **Tag format canonicalization:** Confirm mapping between server prefixed tags (`theme:animals`, `tone:playful`) and client `BookTag` (`slug`, `label`, `source`, `confidence`, `detail`).
