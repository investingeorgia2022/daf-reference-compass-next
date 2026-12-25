# Stage 9 — Embedding Model Migration Proposal

Status: **Proposal only — do NOT apply against production without verifying stored row counts and running against staging first.**

## 1. Summary of Finding

During Stage 9 live verification against the Gemini `v1beta` API:

| Component | Current Value | Live Status |
| --- | --- | --- |
| Application query embedder (`src/server/torahRetrieval.ts:646-664`) | `models/text-embedding-004`, `outputDimensionality: 768` | **HTTP 404 NOT_FOUND** on live `v1beta` |
| Database column (`supabase/migrations/20261223120000_create_torah_ai_rabbi.sql:30`) | `public.torah_source_chunks.embedding vector(768)` | Dimension matches `768` |
| Vector RPC (`supabase/migrations/20261223120000_create_torah_ai_rabbi.sql:68-70, 184`) | `public.match_torah_sources(..., query_embedding vector(768), ...)` | Dimension matches `768` |
| Replacement candidate verified live | `models/gemini-embedding-001`, `outputDimensionality: 768` | **HTTP 200**, returned 768-dimensional float vector |

### Why this is a blocker even though both are 768-dimensional

`text-embedding-004` and `gemini-embedding-001` produce vectors in **different semantic embedding spaces**. Even though both accept `outputDimensionality: 768` (so no `vector(768)` column-width DDL change is required), mixing a `gemini-embedding-001` query vector against stored `text-embedding-004` document vectors produces meaningless cosine similarity scores and degrades retrieval silently.

Per Stage 9 safety rules, `src/server/torahRetrieval.ts` was **not** modified to silently swap the embedding model.

## 2. Pre-Migration Inspection (Read-Only on Staging / Production)

Run this read-only SQL before choosing Option A or Option B:

```sql
select
  count(*) as total_rows,
  count(embedding) as embedded_rows,
  min(created_at) as oldest_row,
  max(created_at) as newest_row
from public.torah_source_chunks;
```

## 3. Option A — Empty Index (`embedded_rows = 0`)

If `public.torah_source_chunks` contains **zero** embedded rows:

1. No schema migration or backfill is required (`vector(768)` and `match_torah_sources` remain compatible).
2. Update `defaultEmbedQuery` in `src/server/torahRetrieval.ts` from `models/text-embedding-004` to `models/gemini-embedding-001` with `outputDimensionality: 768` (and configure the same model in the ingestion pipeline).
3. Record `embedding_model` metadata (e.g., `'gemini-embedding-001'`) for every newly indexed chunk.
4. Run retrieval regression tests (Georgian, Hebrew, English, missing-source fallback) and verify live cosine ranking quality against a golden query set.

## 4. Option B — Existing Embedded Rows (`embedded_rows > 0`, Zero-Downtime)

If production already contains `text-embedding-004` embeddings:

1. **Additive schema step** (new migration, non-destructive):
   ```sql
   alter table public.torah_source_chunks
     add column if not exists embedding_v2 vector(768),
     add column if not exists embedding_model text;

   create index if not exists torah_source_chunks_embedding_v2_idx
     on public.torah_source_chunks
     using ivfflat (embedding_v2 vector_cosine_ops)
     with (lists = 100);
   ```
   (Use `hnsw` instead of `ivfflat` if pgvector version supports HNSW on the target Supabase instance.)
2. **Add shadow RPC** `public.match_torah_sources_v2` reading from `embedding_v2` while keeping `match_torah_sources` untouched during backfill.
3. **Offline backfill** all rows in batches with `models/gemini-embedding-001` (`outputDimensionality: 768`), setting `embedding_model = 'gemini-embedding-001'`. Respect rate limits and make the worker resumable (`where embedding_v2 is null`).
4. **Verify parity on staging**: compare top-5 recall across Georgian, Hebrew, and English test questions against `match_torah_sources_v2` before cutover.
5. **Application cutover**: deploy the worker reading `gemini-embedding-001` and calling `match_torah_sources_v2` behind a feature flag.
6. **Cleanup (later release)**: only after 7+ days of healthy production retrieval, deprecate the legacy `embedding` column in a separate migration.

## 5. Rollback Plan

- **Option A rollback**: revert the worker deployment (`wrangler rollback`) — no schema or data was modified.
- **Option B rollback**: flip the retrieval feature flag back to `text-embedding-004` / `match_torah_sources` (or `wrangler rollback`); the legacy `embedding` column and RPC remain intact throughout backfill and cutover.
- Note: while `text-embedding-004` returns HTTP 404 on Gemini `v1beta`, vector search gracefully falls back to lexical + live Sefaria lookup in `torahRetrieval.ts`.

## 6. Open Verification Items

- Actual row count in `public.torah_source_chunks` on `sefkyueigdnjgiirshll` (not verifiable without Supabase credentials).
- Confirm whether `gemini-embedding-001` vs `gemini-embedding-2` (also listed as `AVAILABLE` on live `v1beta`) is preferred before starting any backfill.
- Confirm pgvector index type (`hnsw` vs `ivfflat`) supported by the live Supabase Postgres version.
