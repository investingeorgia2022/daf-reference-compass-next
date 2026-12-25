# Stage 11.2 — Supabase & Chavruta Live Verification Report

- **Repository:** `daf-reference-compass-next`
- **Date:** 2026-12-24
- **Target Staging Supabase Project ID:** `sefkyueigdnjgiirshll`
- **Target Staging Supabase URL:** `https://sefkyueigdnjgiirshll.supabase.co`
- **Deployment Target:** Cloudflare Workers + Durable Objects (`wrangler.jsonc`)
- **Mode:** Non-destructive read-only verification (no migrations executed, no records created/modified/deleted, no deploys, no DNS changes, no secret values printed).

> **Allowed Status Labels Used:** `VERIFIED`, `PASSED`, `FAILED`, `BLOCKED — MISSING CREDENTIALS`, `NOT RUN`, `REQUIRES APPROVAL`.

---

## 1. Confirmed Project Identity

| Check | Source | Observed Value | Status |
|---|---|---|---|
| `supabase/config.toml` project ID | Local repo (`line 1`) | `project_id = "sefkyueigdnjgiirshll"` | `VERIFIED` |
| `wrangler.jsonc` `SUPABASE_URL` | Local repo (`line 26`) | `https://sefkyueigdnjgiirshll.supabase.co` | `VERIFIED` |
| `wrangler.jsonc` `LIVEKIT_URL` | Local repo (`line 27`) | `wss://daf-reference-compass-m3fmrrir.livekit.cloud` | `VERIFIED` |
| Active Preview server `SUPABASE_URL` project ref | Dev server runtime (`http://127.0.0.1:3000`) | Server demonstrably reached a live Supabase REST & Auth instance, but this shell has no direct credentials or SQL access to independently read the active server project ref (`process.env` of the server was not inspected to avoid exposing secrets). | `BLOCKED — MISSING CREDENTIALS` |
| Live DB `current_database()` / `project_ref` check | Direct Postgres SQL | No direct Postgres / Supabase SQL access available in shell. | `BLOCKED — MISSING CREDENTIALS` |

**Note on project safety:** No database write operations, migrations, or user-creation calls were attempted.

---

## 2. Secret Readiness Matrix

**Critical runtime discovery in Stage 11.2:** In this container, the **running AI Studio Preview server (`http://127.0.0.1:3000`)** and the **diagnostic shell (`run_command`)** have **different injected environments**.

- **Shell (`run_command`)** reports only `GEMINI_API_KEY` and `APP_URL` as `SET`; all Supabase, OpenAI, LiveKit, and Admin variables are `MISSING`, and no `.env`, `.env.local`, `.env.staging`, or `.dev.vars` files exist (only `.env.example`).
- **Running Preview server (`http://127.0.0.1:3000`)** demonstrably has live **Supabase REST & Auth** credentials loaded (see Sections 3, 4, and 9): `GET /api/talmud/rooms` succeeded with HTTP `200` via `SupabaseRoomStore` (which has zero in-memory fallback), and `GET /api/torah/sessions` with a synthetic 3-part JWT bypassed `503 supabase_unconfigured` and returned HTTP `401` after `supabase.auth.getUser()`.

No secret values or partial secret strings were printed or inspected.

| Variable Name | Shell Env (`run_command`) | Running Preview Server (Inferred from HTTP behavior) | Status |
|---|---|---|---|
| `SUPABASE_URL` | `MISSING` | Present (live REST & Auth reached) | `VERIFIED` (runtime active) / `BLOCKED — MISSING CREDENTIALS` (shell SQL/ref check) |
| `SUPABASE_SERVICE_ROLE_KEY` | `MISSING` | Present (`GET /api/talmud/rooms` returned `200` from `SupabaseRoomStore`) | `VERIFIED` (runtime active) |
| `SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`) | `MISSING` | Present (`verifyTorahBearerUser` passed config check and called Supabase Auth) | `VERIFIED` (runtime active) |
| `VITE_SUPABASE_URL` | `MISSING` | Not directly observable from server-only probe | `NOT RUN` |
| `SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY` | `MISSING` | Not read by codebase (app reads `*_PUBLISHABLE_KEY`) | `NOT RUN` |
| `GEMINI_API_KEY` | `SET` | Present (verified in Stage 11 live tests) | `VERIFIED` |
| `OPENAI_API_KEY` | `MISSING` | Not tested in Stage 11.2 | `BLOCKED — MISSING CREDENTIALS` |
| `LIVEKIT_URL` | `MISSING` | Reported `livekitConfigured: false` by `GET /api/talmud/rooms` | `BLOCKED — MISSING CREDENTIALS` |
| `LIVEKIT_API_KEY` | `MISSING` | Reported `livekitConfigured: false` by `GET /api/talmud/rooms` | `BLOCKED — MISSING CREDENTIALS` |
| `LIVEKIT_API_SECRET` | `MISSING` | Reported `livekitConfigured: false` by `GET /api/talmud/rooms` | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_EMAILS` | `MISSING` | Not configured (`GET /api/torah/admin` returned `503 admin_not_configured`) | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_USER_IDS` | `MISSING` | Not configured (`GET /api/torah/admin` returned `503 admin_not_configured`) | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_KEY` | `MISSING` | Not configured (`GET /api/torah/admin` returned `503 admin_not_configured`) | `BLOCKED — MISSING CREDENTIALS` |
| `CHAVRUTA_ADMIN_KEY` | `MISSING` | Not configured (`POST /api/talmud/rooms-admin` returned `503 admin_not_configured`) | `BLOCKED — MISSING CREDENTIALS` |
| `CHAVRUTA_ROOM_WS_RELAY_URL` | `MISSING` | Reported `roomWsRelayConfigured: false` | `NOT RUN` |
| `TORAH_RATE_LIMITER` / `TORAH_RATE_LIMITER_DO` | `MISSING` | Cloudflare-only bindings (`wrangler.jsonc` does not declare them yet) | `NOT RUN` |
| `APP_URL` | `SET` | Set | `VERIFIED` |

---

## 3. Supabase Connectivity Results

| Check | Method / Target | Result | Status |
|---|---|---|---|
| Chavruta persistent room store (REST) | `GET http://127.0.0.1:3000/api/talmud/rooms` | HTTP `200`, `ok: true`, returned 1 live persisted room (`rm_d20cad0617f5`, `createdAt: 1798148743802` / `2026-12-24T21:45:43.802Z`). `resolveChavrutaRoomStore()` has no in-memory fallback, confirming live Supabase PostgREST read. | `PASSED` |
| Chavruta room lookup miss (REST) | `POST http://127.0.0.1:3000/api/talmud/rooms-join` (`roomIdOrCode: "ZZZZ-0000"`) | HTTP `404`, `code: "room_not_found"`. Clean non-mutating miss from Supabase lookup. | `PASSED` |
| Hybrid source retrieval RPC (`match_torah_sources`) | `GET http://127.0.0.1:3000/api/torah/sources?q=shabbat&scope=all` | HTTP `200`, `pgvectorCount: 0`, `sefariaCount: 0`, `usedFallback: false`, `sources: []`. (Note: `defaultPgvectorQuery` swallows RPC errors and returns `[]`, so `0` does **not** prove whether `torah_source_chunks` is empty or the RPC returned an error.) | `VERIFIED` (endpoint responded; RPC count inconclusive) |
| Direct PostgreSQL SQL / Admin API connectivity | From `run_command` shell | No `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or Postgres connection string exported in shell. | `BLOCKED — MISSING CREDENTIALS` |
| Cloudflare Workers `CHAVRUTA_ROOMS` Durable Object binding | `GET /api/talmud/rooms` | `durableObjectsEnabled: false`, `roomWsSupported: true` (dev WS plugin), `roomWsRelayConfigured: false` (expected in local Preview; DO is Cloudflare-only). | `VERIFIED` |

---

## 4. Auth Results

| Check | Endpoint / Input | Observed Result | Status |
|---|---|---|---|
| Missing bearer token rejected | `GET /api/torah/sessions` (no `Authorization` header) | HTTP `401`, `{"error":"unauthorized","message":"Authentication required. Please sign in with Supabase."}` | `PASSED` |
| Malformed non-JWT token rejected | `GET /api/torah/sessions` (`Authorization: Bearer invalid-stage112-check`) | HTTP `401`, `{"error":"invalid_token","message":"Invalid authentication token."}` | `PASSED` |
| Synthetic 3-part JWT rejected by Supabase Auth | `GET /api/torah/sessions` (fake `header.payload.signature` JWT) | HTTP `401`, `{"error":"unauthorized","message":"Session expired or invalid. Please sign in again."}` (bypassed `503 supabase_unconfigured`, proving `supabase.auth.getUser()` executed). | `PASSED` |
| Real signed-in user JWT session check | Valid Staging User A & User B tokens | No test user tokens provisioned; creating users requires explicit approval. | `REQUIRES APPROVAL` |
| Admin auth fail-closed (`/api/torah/admin`) | `GET /api/torah/admin` (no auth) | HTTP `503`, `{"error":"admin_not_configured","message":"Admin authorization is not configured. Set TORAH_ADMIN_EMAILS, TORAH_ADMIN_USER_IDS, or TORAH_ADMIN_KEY."}` | `PASSED` |
| Room admin fail-closed (`/api/talmud/rooms-admin`) | `POST /api/talmud/rooms-admin` (`{"action":"summary"}`, no auth) | HTTP `503`, `{"ok":false,"code":"admin_not_configured","message":"CHAVRUTA_ADMIN_KEY is not configured on the server."}` | `PASSED` |

---

## 5. Database Row Counts

Direct SQL access to `sefkyueigdnjgiirshll` is unavailable from this shell (`BLOCKED — MISSING CREDENTIALS`). All 17 schema tables defined across the 6 local migration files are listed below with the exact read-only query to run in **Supabase Dashboard → Project `sefkyueigdnjgiirshll` → SQL Editor**.

| Table | Defining Migration | Observed Count | Status |
|---|---|---|---|
| `public.chavruta_rooms` | `20261221103000_create_chavruta_rooms.sql` | At least **1** active public room returned via REST (`rm_d20cad0617f5`); total including private/expired unverified. | `BLOCKED — MISSING CREDENTIALS` (exact SQL count) |
| `public.chavruta_room_participants` | `20261221103000_create_chavruta_rooms.sql` | Unverified (0 active shown in `rm_d20cad0617f5` summary) | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_source_chunks` | `20261223120000_create_torah_ai_rabbi.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_ai_sessions` | `20261223120000_create_torah_ai_rabbi.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_ai_messages` | `20261223120000_create_torah_ai_rabbi.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_saved_references` | `20261223120000_create_torah_ai_rabbi.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_learning_progress` | `20261223150000_stage3_learning_modes.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_bookmarked_questions` | `20261224100000_stage5_torah_learning.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_study_events` | `20261224100000_stage5_torah_learning.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_chavruta_saved_discussions` | `20261224100000_stage5_torah_learning.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_user_roles` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_platform_settings` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_subscriptions` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_usage_events` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_user_preferences` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_curated_content` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| `public.torah_admin_audit_log` | `20261225100000_stage6_admin_quotas_subscriptions.sql` | Unverified | `BLOCKED — MISSING CREDENTIALS` |

### Read-Only SQL Queries to Execute in Supabase SQL Editor (`sefkyueigdnjgiirshll`)

```sql
-- 1. Confirm row counts across all 17 app tables (read-only)
select 'chavruta_rooms' as table_name, count(*) from public.chavruta_rooms
union all select 'chavruta_room_participants', count(*) from public.chavruta_room_participants
union all select 'torah_source_chunks', count(*) from public.torah_source_chunks
union all select 'torah_ai_sessions', count(*) from public.torah_ai_sessions
union all select 'torah_ai_messages', count(*) from public.torah_ai_messages
union all select 'torah_saved_references', count(*) from public.torah_saved_references
union all select 'torah_learning_progress', count(*) from public.torah_learning_progress
union all select 'torah_bookmarked_questions', count(*) from public.torah_bookmarked_questions
union all select 'torah_study_events', count(*) from public.torah_study_events
union all select 'torah_chavruta_saved_discussions', count(*) from public.torah_chavruta_saved_discussions
union all select 'torah_user_roles', count(*) from public.torah_user_roles
union all select 'torah_platform_settings', count(*) from public.torah_platform_settings
union all select 'torah_subscriptions', count(*) from public.torah_subscriptions
union all select 'torah_usage_events', count(*) from public.torah_usage_events
union all select 'torah_user_preferences', count(*) from public.torah_user_preferences
union all select 'torah_curated_content', count(*) from public.torah_curated_content
union all select 'torah_admin_audit_log', count(*) from public.torah_admin_audit_log
order by table_name;

-- 2. Embedding counts, dimensions & verification metadata (read-only)
select
  count(*) as total_rows,
  count(*) filter (where embedding is not null) as rows_with_embedding,
  count(*) filter (where verified = true) as verified_rows,
  count(*) filter (where embedding is not null and verified = true) as verified_with_embedding,
  min(vector_dims(embedding)) as min_dims,
  max(vector_dims(embedding)) as max_dims
from public.torah_source_chunks;

-- 3. Applied migration history (read-only)
select version, name
from supabase_migrations.schema_migrations
order by version asc;

-- 4. RLS enabled status across all public tables (read-only)
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- 5. Active RLS policies (read-only)
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

---

## 6. Embedding Counts, Dimensions and Metadata

| Item | Observed State | Status |
|---|---|---|
| Active application model (`src/server/torahRetrieval.ts`) | `models/text-embedding-004`, `outputDimensionality: 768` (unchanged — `torahRetrieval.ts` was NOT modified). | `VERIFIED` |
| Schema column & RPC (`20261223120000_create_torah_ai_rabbi.sql`) | `embedding vector(768)`, HNSW cosine index (`where embedding is not null and verified = true`), `match_torah_sources(text, vector(768), text, integer)` granted to `anon, authenticated`. | `VERIFIED` |
| Earlier Stage 11 live Gemini API probe | `v1beta` returned HTTP `404` for `text-embedding-004` and HTTP `200` (768 dims) for `gemini-embedding-001`. | `VERIFIED` (from Stage 11) |
| Live DB `torah_source_chunks` counts & `vector_dims()` | Cannot execute SQL query #2 from shell. | `BLOCKED — MISSING CREDENTIALS` |
| **Embedding Migration Decision** | **Model kept unchanged.** Do not switch to `gemini-embedding-001` or re-embed until SQL query #2 confirms real row count: **Option A** (0 embedded rows → safe switch to `gemini-embedding-001` with `outputDimensionality: 768`) vs **Option B** (>0 embedded rows → dual-column or planned re-embed keeping `vector(768)` and rollback plan). | `REQUIRES APPROVAL` |

---

## 7. Migration History Comparison

All 6 local migration files were verified on disk (909 total SQL lines, zero `drop table`, `truncate`, or `delete from` statements). Remote `supabase_migrations.schema_migrations` could not be read from this shell.

| # | Local Migration File | Lines | Scope | Remote History | Status |
|---|---|---|---|---|---|
| 1 | `20261221103000_create_chavruta_rooms.sql` | 49 | `chavruta_rooms`, `chavruta_room_participants` (RLS enabled, no public policies — service-role only) | Inferred present (live REST returned `200` on `chavruta_rooms`) | `VERIFIED` (table reachable) / `BLOCKED — MISSING CREDENTIALS` (`schema_migrations` row) |
| 2 | `20261223120000_create_torah_ai_rabbi.sql` | 355 | `torah_source_chunks`, `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references`, `vector(768)` + `match_torah_sources` | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| 3 | `20261223150000_stage3_learning_modes.sql` | 129 | `torah_learning_progress` (`revoke all from anon, public`; `grant ... to authenticated`; 4 `to authenticated` policies) | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| 4 | `20261224100000_stage5_torah_learning.sql` | 167 | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` (RLS enabled, 11 `auth.uid() = user_id` policies — omit explicit `to authenticated`) | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| 5 | `20261225100000_stage6_admin_quotas_subscriptions.sql` | 175 | 7 tables (`torah_user_roles`, `torah_platform_settings`, `torah_subscriptions`, `torah_usage_events`, `torah_user_preferences`, `torah_curated_content`, `torah_admin_audit_log`), RLS enabled on all 7 | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| 6 | `20261226100000_stage10_rls_hardening.sql` | 34 | Additive `drop policy if exists` + `create policy` tightening `torah_ai_messages` `UPDATE` (`using` + `with check`) and `DELETE` (`using`) to verify parent `torah_ai_sessions.user_id = auth.uid()` | **Not applied remotely** | `REQUIRES APPROVAL` |

### Static Review of `20261226100000_stage10_rls_hardening.sql`
- Purely additive policy replacement on `public.torah_ai_messages` (`UPDATE` and `DELETE` only).
- Closes the session-ownership gap from `20261223120000_create_torah_ai_rabbi.sql` lines 280–290, where `UPDATE` and `DELETE` checked `auth.uid() = user_id` without checking that `session_id` belongs to `auth.uid()` (unlike `SELECT` and `INSERT`, which already had the `exists (...)` check).
- Contains zero schema changes, zero data mutations, and zero destructive statements (`drop table`, `truncate`, `delete from`).
- **Remote execution status:** `REQUIRES APPROVAL` (do not apply until SQL query #3 confirms project identity and migration state).

---

## 8. RLS Status and Policy Review

**Static migration audit result (17/17 tables have `enable row level security`):**

| Group | Tables | Policy Pattern (Static) | Live `pg_policies` Check | Status |
|---|---|---|---|---|
| Chavruta Live (service-role only) | `chavruta_rooms`, `chavruta_room_participants` | RLS enabled, **0 public policies** (blocks `anon`/`authenticated` completely; accessed only via server-side `SUPABASE_SERVICE_ROLE_KEY`). | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| Public verified catalog | `torah_source_chunks`, `torah_curated_content` | `SELECT` `to anon, authenticated` `using (verified = true)` / `using (verification_status = 'verified')`. No public writes. | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| User-owned core AI | `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references` | `to authenticated` + `auth.uid() = user_id`. `torah_ai_messages` `SELECT`/`INSERT` already check session ownership; `UPDATE`/`DELETE` need Stage 10 hardening migration. | Unverified | `REQUIRES APPROVAL` (apply Stage 10 hardening) |
| Stage 3 learning progress | `torah_learning_progress` | `revoke all from anon, public`, `grant` to `authenticated`, 4 `to authenticated` `auth.uid() = user_id` policies. | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| Stage 5 learning tables | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` | RLS enabled, 11 policies checking `auth.uid() = user_id`, **but omit explicit `to authenticated` role clause**. Still rejects `anon` (`auth.uid()` is null), though adding `to authenticated` is cleaner hardening. | Unverified | `VERIFIED` (static) / `BLOCKED — MISSING CREDENTIALS` (live) |
| Stage 6 read-own | `torah_user_roles`, `torah_subscriptions`, `torah_usage_events` | `SELECT` only `to authenticated` `using (auth.uid() = user_id)`. No client writes. | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| Stage 6 prefs | `torah_user_preferences` | `FOR ALL` `to authenticated` `using (auth.uid() = user_id)` `with check (auth.uid() = user_id)`. | Unverified | `BLOCKED — MISSING CREDENTIALS` |
| Stage 6 admin-only | `torah_platform_settings`, `torah_admin_audit_log` | RLS enabled, **0 public policies** (service-role only). | Unverified | `BLOCKED — MISSING CREDENTIALS` |

### Isolated Two-User Staging Write-Test Procedure (Not Executed — `REQUIRES APPROVAL`)
To verify live RLS isolation on staging `sefkyueigdnjgiirshll` after approval:
1. Create two disposable test accounts (`userA`, `userB`) in Supabase Auth on `sefkyueigdnjgiirshll` using synthetic `@example.test` addresses.
2. As `userA`, `POST /api/torah/sessions` (`create_session`), insert 1 message into `userA`'s session, bookmark 1 question, save 1 reference, and save 1 Chavruta discussion.
3. As `userB`, verify:
   - `GET /api/torah/sessions?sessionId=<userA_session_id>` returns `404` (`not_found`).
   - Direct PostgREST `UPDATE` / `DELETE` against `userA`'s `torah_ai_messages`, `torah_bookmarked_questions`, `torah_study_events`, and `torah_chavruta_saved_discussions` affects **0 rows** (and attempting to update `userB`'s message `session_id` to `userA`'s session fails RLS `with check` after Stage 10 migration).
   - Direct PostgREST `SELECT` on `chavruta_rooms` and `chavruta_room_participants` as `anon` and `authenticated` returns **0 rows**.
4. Clean up only the disposable `userA` / `userB` records and accounts by explicit ID (never `truncate`).

---

## 9. Chavruta & Torah Endpoint Results

Live non-destructive HTTP probes against `http://127.0.0.1:3000`, separating **HTTP status**, **Auth**, **DB**, and **Authorization**:

| Endpoint | Test Case | HTTP | Auth | DB | Authorization | Status |
|---|---|---|---|---|---|---|
| `GET /api/talmud/rooms` | Unauthenticated public room list | `200` | Public endpoint (no bearer required) | Live Supabase `chavruta_rooms` read succeeded (`1` room returned) | Public rooms only (`visibility = public`) | `PASSED` |
| `POST /api/talmud/rooms` | Disallowed `Origin: https://evil.example` | `403` | N/A (blocked pre-handler) | Not touched | Origin allowlist rejected (`unauthorized`) | `PASSED` |
| `POST /api/talmud/rooms-join` | Nonexistent invite code `ZZZZ-0000` | `404` | Invite-code lookup | Live Supabase lookup returned no match | Safe non-mutating miss (`room_not_found`) | `PASSED` |
| `POST /api/talmud/rooms-admin` | Disallowed `Origin: https://evil.example` | `403` | N/A (blocked pre-handler) | Not touched | Origin allowlist rejected (`unauthorized`) | `PASSED` |
| `POST /api/talmud/rooms-admin` | Valid local origin, no key | `503` | Fail-closed (`CHAVRUTA_ADMIN_KEY` unset) | Not touched | `admin_not_configured` | `PASSED` |
| `GET /api/torah/sessions` | No bearer token | `401` | Rejected (`unauthorized`) | Not touched | Denied before DB | `PASSED` |
| `GET /api/torah/sessions` | Malformed token | `401` | Rejected (`invalid_token`) | Not touched | Denied before DB | `PASSED` |
| `GET /api/torah/sessions` | Fake 3-part JWT | `401` | Supabase `getUser()` rejected token | Not touched | Denied before DB | `PASSED` |
| `GET /api/torah/admin` | No auth | `503` | Fail-closed (no admin mode configured) | Not touched | `admin_not_configured` | `PASSED` |
| `POST /api/torah/admin` | Disallowed `Origin: https://evil.example` | `403` | N/A (blocked pre-handler) | Not touched | Origin allowlist rejected (`origin_forbidden`) | `PASSED` |
| `GET /api/torah/sources?q=shabbat&scope=all` | Read-only hybrid source search | `200` | Public endpoint (rate-limited) | `pgvectorCount: 0` (errors silently mapped to `[]`) | Public verified sources only | `VERIFIED` |
| `POST /api/talmud/rooms` (create) | Creating a room | — | — | — | — | `REQUIRES APPROVAL` |
| `DELETE /api/talmud/rooms` | Deleting a room | — | — | — | — | `REQUIRES APPROVAL` |

---

## 10. Security Findings

1. **Browser-bundle isolation (`VERIFIED`):** Built client bundle `.output/public/assets/TalmudEntry-DvxY5qIB.js` contains zero `SUPABASE_SERVICE_ROLE_KEY` env reads and zero `sb_secret_` literals — only 3 localized (`ka`/`en`/`he`) user-facing error strings referencing the variable name.
2. **Service-role isolation for user data (`VERIFIED`):** `verifyTorahBearerUser()` (`src/server/torahAiAuth.ts`) always creates a user-scoped client with the publishable key + user JWT so PostgreSQL RLS is enforced; it never falls back to service-role credentials.
3. **Origin protection active on all tested mutating routes (`PASSED`):** `POST /api/talmud/rooms`, `POST /api/talmud/rooms-admin`, and `POST /api/torah/admin` all returned HTTP `403` for `Origin: https://evil.example`.
4. **Admin routes fail closed (`PASSED`):** Both `/api/torah/admin` and `/api/talmud/rooms-admin` return HTTP `503 admin_not_configured` when admin credentials are absent.
5. **Silent pgvector error masking in `src/server/torahRetrieval.ts` (`VERIFIED` — not modified):** `defaultPgvectorQuery()` (lines 693–704) does not strip `Authorization: Bearer sb_publishable_...` on opaque keys and silently returns `[]` on any RPC error. This keeps the endpoint resilient, but masks whether `pgvectorCount: 0` means "empty table" or "RPC/key failure". Left untouched per Stage 11.2 read-only rule.
6. **Stage 5 RLS role clause omission (`VERIFIED`):** The 11 policies in `20261224100000_stage5_torah_learning.sql` omit `to authenticated` (unlike Stages 2, 3, 6, and 10). They still enforce `auth.uid() = user_id` (blocking unauthenticated callers), so risk is low, but adding `to authenticated` in a future hardening pass keeps policies uniform.
7. **Stage 10 `torah_ai_messages` session-ownership hardening pending remote application (`REQUIRES APPROVAL`):** `20261226100000_stage10_rls_hardening.sql` is ready and statically verified, but has not been applied to `sefkyueigdnjgiirshll`.
8. **Failover & global rate limiting gap (`VERIFIED`):** `OPENAI_API_KEY` is still missing in shell env (Stage 11 observed two transient Gemini HTTP `503` spikes), and `wrangler.jsonc` does not yet bind `TORAH_RATE_LIMITER` or `TORAH_RATE_LIMITER_DO` (rate limiting currently uses per-isolate memory).
9. **Env var naming note (`VERIFIED`):** The app reads `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`, not `SUPABASE_ANON_KEY`.

---

## 11. Tests Executed and Exact Results

### Live Stage 11.2 Read-Only Probes (`http://127.0.0.1:3000`)
- `GET /api/talmud/rooms` → HTTP `200` (`1` room, `livekitConfigured: false`, `durableObjectsEnabled: false`) — `PASSED`
- `POST /api/talmud/rooms-join` (`ZZZZ-0000`) → HTTP `404` (`room_not_found`) — `PASSED`
- `POST /api/talmud/rooms` (`Origin: https://evil.example`) → HTTP `403` (`unauthorized`) — `PASSED`
- `POST /api/talmud/rooms-admin` (`Origin: https://evil.example`) → HTTP `403` (`unauthorized`) — `PASSED`
- `POST /api/talmud/rooms-admin` (no key) → HTTP `503` (`admin_not_configured`) — `PASSED`
- `GET /api/torah/sessions` (no token) → HTTP `401` (`unauthorized`) — `PASSED`
- `GET /api/torah/sessions` (malformed token) → HTTP `401` (`invalid_token`) — `PASSED`
- `GET /api/torah/sessions` (fake 3-part JWT) → HTTP `401` (`unauthorized` via Supabase Auth) — `PASSED`
- `GET /api/torah/admin` (no auth) → HTTP `503` (`admin_not_configured`) — `PASSED`
- `POST /api/torah/admin` (`Origin: https://evil.example`) → HTTP `403` (`origin_forbidden`) — `PASSED`
- `GET /api/torah/sources?q=shabbat&scope=all` → HTTP `200` (`pgvectorCount: 0`, `sefariaCount: 0`) — `VERIFIED`
- `GET /api/torah/sources?q=Berakhot%202a` (10s client timeout) → Timed out at 10s (upstream Sefaria/Gemini latency) — `FAILED`

### Automated Vitest Suite Run in Stage 11.2 (Sequential)
Command:
```bash
npx vitest run src/test/chavruta-room-persistence.test.ts src/test/chavruta-durable-object.test.ts src/test/chavruta-rooms-admin.test.ts src/test/torah-ai-server.test.ts src/test/torah-stage5.test.ts src/test/torah-stage6.test.ts src/test/torah-stage10.test.ts
```
Exact result: **7/7 test files passed, 68/68 tests passed (5.49s)** — `PASSED`:
- `src/test/chavruta-durable-object.test.ts`: 13/13 passed
- `src/test/chavruta-room-persistence.test.ts`: 13/13 passed
- `src/test/chavruta-rooms-admin.test.ts`: 3/3 passed
- `src/test/torah-ai-server.test.ts`: 15/15 passed
- `src/test/torah-stage5.test.ts`: 7/7 passed
- `src/test/torah-stage6.test.ts`: 6/6 passed
- `src/test/torah-stage10.test.ts`: 11/11 passed

*(Note: Prior Stage 11 full run passed 19/19 files, 144/144 tests; not re-run in full during Stage 11.2.)*

---

## 12. Blocked Tests and Missing Prerequisites

| Blocked Item | Missing Prerequisite | Status |
|---|---|---|
| Exact `project_ref` confirmation from live SQL | Direct Postgres / Supabase SQL access to `sefkyueigdnjgiirshll` | `BLOCKED — MISSING CREDENTIALS` |
| Exact row counts for all 17 tables | Direct SQL execution (queries provided in Section 5) | `BLOCKED — MISSING CREDENTIALS` |
| `torah_source_chunks` embedding count, `vector_dims()`, and Option A/B choice | SQL query #2 output from `sefkyueigdnjgiirshll` | `BLOCKED — MISSING CREDENTIALS` |
| Remote `supabase_migrations.schema_migrations` comparison | SQL query #3 output from `sefkyueigdnjgiirshll` | `BLOCKED — MISSING CREDENTIALS` |
| Live `pg_tables` & `pg_policies` RLS audit | SQL queries #4 & #5 output from `sefkyueigdnjgiirshll` | `BLOCKED — MISSING CREDENTIALS` |
| Authenticated admin route verification (`/api/torah/admin`, `/api/talmud/rooms-admin`) | `TORAH_ADMIN_EMAILS`/`TORAH_ADMIN_USER_IDS`/`TORAH_ADMIN_KEY` and `CHAVRUTA_ADMIN_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| OpenAI fallback live verification | `OPENAI_API_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| LiveKit token minting & media verification | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `BLOCKED — MISSING CREDENTIALS` |
| Apply `20261226100000_stage10_rls_hardening.sql` | Explicit user approval after reviewing SQL queries #3–#5 | `REQUIRES APPROVAL` |
| Isolated two-user write/RLS test & Chavruta create/delete test | Explicit user approval to create & clean up disposable staging test records | `REQUIRES APPROVAL` |

---

## 13. Recommended Next Action

1. **Run the 5 read-only SQL queries in Section 5** inside **Supabase Dashboard → Project `sefkyueigdnjgiirshll` → SQL Editor** and paste the output back here (no secrets required — only counts, dimensions, migration versions, and policy definitions).
2. **Add the missing staging secrets in Settings → Secrets** (never paste secret values in chat): `CHAVRUTA_ADMIN_KEY`, one Torah admin option (`TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, or `TORAH_ADMIN_KEY`), `OPENAI_API_KEY`, and `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`.
3. **Once you share the SQL output**, approve whether to:
   - Apply `supabase/migrations/20261226100000_stage10_rls_hardening.sql` to `sefkyueigdnjgiirshll`.
   - Select **Option A** (empty table → switch to `gemini-embedding-001` at 768 dims) or **Option B** (populated table → planned re-embed) for embeddings.
   - Run the isolated two-user staging RLS write-test and Chavruta create/join/delete lifecycle test with cleanup.

**No database write operations, migrations, or deployments were performed. Waiting for your SQL output and explicit approval before proceeding.**
