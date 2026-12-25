# Stage 11.5 — Admin Dashboard & Stage 6 Database Readiness Audit Report

- **Repository:** `daf-reference-compass-next`
- **Date:** 2026-12-25
- **Target Supabase Project:** `sefkyueigdnjgiirshll` (`https://sefkyueigdnjgiirshll.supabase.co`)
- **Mode:** Strictly **read-only** (no writes, no migrations applied, no secret changes, no deploys, no DNS/production changes, no billing activation, `src/server/torahRetrieval.ts` untouched).

---

## 1. Executive Summary & Migration Status

**Stage 6 migration (`20261225100000_stage6_admin_quotas_subscriptions.sql`) status: NOT APPLIED**

This conclusion is verified **directly against live PostgREST schema cache on `https://sefkyueigdnjgiirshll.supabase.co`** (not inferred from UI text alone):
- Using the public publishable key in memory (never printed or logged), read-only `GET /rest/v1/<table>?select=<cols>&limit=0` requests returned:
  - **HTTP `404` / `PGRST205`** (`"Could not find the table 'public.<table>' in the schema cache"`) for **all 7 Stage 6 tables**, as well as **all 8 Stage 2/3/5 Torah AI tables** and **`rpc/match_torah_sources`** (`HTTP 404` / `PGRST202`).
  - **HTTP `401` / `42501`** (`permission denied for table ...`) for **`chavruta_rooms`** and **`chavruta_room_participants`** — proving those two tables **do exist** with RLS active and blocking anonymous reads, and proving the PostgREST endpoint itself is healthy and accurately distinguishes missing tables (`PGRST205`) from existing RLS-protected tables (`42501`).

### Full Migration State Observed on `sefkyueigdnjgiirshll`

| # | Migration File | Live PostgREST State | Status |
|---|---|---|---|
| 1 | `20261221103000_create_chavruta_rooms.sql` | `chavruta_rooms` (`401 42501`), `chavruta_room_participants` (`401 42501`) | **APPLIED** (2/2 tables exist, RLS blocks anon) |
| 2 | `20261223120000_create_torah_ai_rabbi.sql` | `torah_source_chunks`, `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references`, `rpc/match_torah_sources` (`404 PGRST205`/`PGRST202`) | **NOT APPLIED** |
| 3 | `20261223150000_stage3_learning_modes.sql` | `torah_learning_progress` (`404 PGRST205`) | **NOT APPLIED** |
| 4 | `20261224100000_stage5_torah_learning.sql` | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` (`404 PGRST205`) | **NOT APPLIED** |
| 5 | `20261225100000_stage6_admin_quotas_subscriptions.sql` | All 7 tables (`404 PGRST205`) | **NOT APPLIED** |
| 6 | `20261226100000_stage10_rls_hardening.sql` | Targets `public.torah_ai_messages` (missing) | **NOT APPLIED** |

*(Caveat: Direct PostgreSQL SQL access to `supabase_migrations.schema_migrations` and `pg_policies` is unavailable from this CLI shell, so table presence was verified strictly via PostgREST's exposed `public` schema cache.)*

---

## 2. Stage 6 Required Table, Column, Index, RLS & RPC Inventory

From `supabase/migrations/20261225100000_stage6_admin_quotas_subscriptions.sql` (requires `pgcrypto` extension; **0 Stage 6 RPC functions**):

| Table | Key Columns & Constraints | Indexes | RLS Policy | Used By Admin / Runtime | Live Probe |
|---|---|---|---|---|---|
| `public.torah_user_roles` | `user_id` PK (`auth.users`), `role` (`user`/`moderator`/`admin`), `granted_at`, `granted_by` | PK | RLS on; `SELECT` own (`to authenticated`) | `verifyTorahAdmin()` DB role fallback | `404 PGRST205` |
| `public.torah_platform_settings` | `id` PK (`'default'`), `default_provider`, `fallback_provider`, `gemini_enabled`, `openai_enabled`, `gemini_model`, `openai_model`, `request_timeout_ms`, `max_retries`, `exhaustion_action`, `quotas` (`jsonb`), `updated_by`, `updated_at` | PK | RLS on; **0 public policies** (service-role only) | `loadPlatformSettings()`, `savePlatformSettings()`, Admin Providers/Quotas tabs | `404 PGRST205` |
| `public.torah_subscriptions` | `user_id` PK (`auth.users`), `plan` (`free`/`premium`/`scholar`), `status`, `billing_provider`, `external_customer_id`, `external_subscription_id`, `current_period_end`, `updated_at` | PK | RLS on; `SELECT` own (`to authenticated`) | `loadUserSubscription()`, Admin `update_subscription` action | `404 PGRST205` |
| `public.torah_usage_events` | `id` PK, `request_id`, `user_id`, `subject_key`, `plan`, `mode`, `provider`, `model`, `status`, `latency_ms`, `prompt_tokens`, `completion_tokens`, `error_code`, `created_at` | `(subject_key, created_at desc)`, `(user_id, created_at desc)`, `(provider, created_at desc)` | RLS on; `SELECT` own (`to authenticated`) | `getPlatformAdminStats()`, `getUsageSummary()`, `recordPlatformUsageEvent()`, Provider 24h metrics | `404 PGRST205` |
| `public.torah_user_preferences` | `user_id` PK (`auth.users`), `ui_lang`, `study_level`, `default_scope`, `updated_at` | PK | RLS on; `FOR ALL` own (`to authenticated`) | `GET /api/torah/sessions?include=account` | `404 PGRST205` |
| `public.torah_curated_content` | `id` PK, `lesson_key` UNIQUE, `kind`, `title_*`, `summary_*`, `canonical_refs text[]`, `verification_status` + `chk_curated_verified_requires_ref`, `featured`, `sort_order`, `review_note`, `reviewed_by`, `reviewed_at`, `updated_at` | PK + UNIQUE(`lesson_key`) | RLS on; public `SELECT` `where verification_status = 'verified'` | `GET`/`POST /api/torah/admin` Content tab | `404 PGRST205` |
| `public.torah_admin_audit_log` | `id` PK, `actor_user_id`, `actor_label`, `action`, `target_type`, `target_id`, `details jsonb`, `created_at` | `(created_at desc)` | RLS on; **0 public policies** (service-role only) | `writeAdminAuditLog()`, `getPlatformAdminStats()` Audit tab | `404 PGRST205` |

### Cross-Stage Dependencies Read by Admin Dashboard (`getPlatformAdminStats`)
- `auth.users` (Supabase built-in Auth schema — **present**, returns `registeredUsers = 1`).
- `public.chavruta_rooms` (Stage 1 — **present**; `401 42501` for anon, readable by service role).
- `public.torah_study_events` (Stage 5 — **missing**, `404 PGRST205`).
- `public.torah_chavruta_saved_discussions` (Stage 5 — **missing**, `404 PGRST205`).

### Stage 6 RPC Check
- Stage 6 itself defines **no** RPC functions.
- Stage 2's `public.match_torah_sources` RPC was also probed and returned **HTTP `404` / `PGRST202`** (**missing**).

---

## 3. Admin Dashboard Metric-by-Metric Diagnosis

Source: `getPlatformAdminStats()` (`src/server/torahPlatformConfig.ts` lines 775–993) and `TorahAdminPanel.tsx` (lines 418–477).

| Dashboard Metric / Card | Data Source | Root Cause Category | Diagnosis |
|---|---|---|---|
| **Registered Users** (`1`) | `adminClient.auth.admin.listUsers({ page: 1, perPage: 1 })` | Working (live data) | Built-in `auth.users` exists; shows your 1 registered account. |
| **Active Users (24h)** | `torah_usage_events` | **Missing schema** (Stage 6) | Table returns `PGRST205` → stays `null` (`—`), sets `migrationRequired = true`. |
| **Guest Requests (24h)** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **AI Requests (24h)** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Teacher Lessons** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Daily Two Halachot** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Deep Study** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Quota Blocked** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Tokens (In / Out)** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`). |
| **Provider 24h (`req`/`err`/`timeout`/`avg`)** | `torah_usage_events` | **Missing schema** (Stage 6) | Same (`null` / `—`) on Providers tab. |
| **Learning Events** | `torah_study_events` | **Missing schema** (Stage 5) | Stage 5 table returns `PGRST205` → stays `null` (`—`). *(Note: does not set `anyMissing` on its own.)* |
| **Chavruta Rooms** | `chavruta_rooms` | **Schema exists** (service-role count) | Table exists (`401 42501` for anon); counts all rows (not just unexpired rooms). |
| **Saved Discussions** | `torah_chavruta_saved_discussions` | **Missing schema** (Stage 5) | Stage 5 table returns `PGRST205` → stays `null` (`—`). |
| **Curated Content tab** | `torah_curated_content` | **Missing schema** (Stage 6) | `/api/torah/admin` returns `contentMigrationRequired: true` and `[]` *(note: UI does not yet render this banner)*. |
| **Audit Log tab** | `torah_admin_audit_log` | **Missing schema** (Stage 6) | Query returns error and silently yields `[]` (`"No audit log entries yet."`) without setting `anyMissing` in the non-throwing Supabase error branch. |
| **Supabase** (`Configured`) | `SUPABASE_URL`/`VITE_SUPABASE_URL` + `*_PUBLISHABLE_KEY` | Working | Present in Preview runtime. |
| **Service Role** (`Configured`) | `SUPABASE_SERVICE_ROLE_KEY` | Working | Present in Preview runtime. |
| **LiveKit** (`Configured`) | `LIVEKIT_URL` + `LIVEKIT_API_KEY` | Working | Present in Preview runtime. |
| **Payments** (`Missing`) | `STRIPE_SECRET_KEY` or `PADDLE_API_KEY` | **Missing configuration (expected)** | Billing/payment provider intentionally not activated yet. |
| **UI Banner** (`"Data unavailable..."`) | `stats.migrationRequired` | **Missing schema** (Stage 6) | Triggered accurately because `torah_usage_events` returned an error (`anyMissing = true`). |

### Minor Code Observations (Read-Only, Not Modified)
1. `torah_admin_audit_log` in `getPlatformAdminStats()` (lines 969–987) only sets `anyMissing = true` inside `catch`, not when PostgREST returns `{ error }`, so missing audit table silently looks like "no entries yet".
2. `loadPlatformSettings()` (lines 390–421) silently falls back to `isolateSettingsCache` when `torah_platform_settings` returns an error.
3. `chavrutaRoomsActive` counts all rows in `chavruta_rooms` without filtering `closed_at is null` / `expires_at > now`.
4. `torah_source_chunks` does not exist yet on `sefkyueigdnjgiirshll` — meaning there are **zero legacy `text-embedding-004` rows** to migrate when Stage 2 is eventually applied.

---

## 4. Quota & Telemetry Persistence Assessment

Inspected `src/server/torahPlatformConfig.ts` (`isolateUsageLog`, `isolateSettingsCache`, `getUsageSummary`, `checkQuotaAllowance`, `recordPlatformUsageEvent`) and `src/server/torahAiAuth.ts` (`checkTorahGlobalRateLimit`).

| Component | When Supabase Tables Exist | Current State (Stage 6 Not Applied) | Scope & Risks |
|---|---|---|---|
| **Daily/monthly plan quotas** (`getUsageSummary`, `checkQuotaAllowance`) | Queries `public.torah_usage_events` over 24h / 30d window (`enforcementScope: 'supabase_shared'`). | Query fails (`PGRST205`) → silently falls back to in-memory `isolateUsageLog` (`enforcementScope: 'isolate_memory'`). | Per-isolate only; resets on restart/cold start; not shared across Workers isolates/PoPs; capped at 1,500 records (31-day prune). `promptTokens`/`completionTokens` always return `null`. |
| **Usage event writes** (`recordPlatformUsageEvent`) | Dual-writes to `isolateUsageLog` AND `public.torah_usage_events`. | Writes succeed in `isolateUsageLog`; Supabase `insert` fails silently (`PGRST205`). | Zero durable telemetry or provider latency/error history is persisted. |
| **Platform AI/quota settings** (`loadPlatformSettings`, `savePlatformSettings`) | Reads/upserts `public.torah_platform_settings` (`id = 'default'`) and logs to `torah_admin_audit_log`. | Reads/writes stay in `isolateSettingsCache` (`persisted: false, migrationRequired: true`). | Admin edits disappear on cold start and do not propagate across isolates. |
| **Anti-abuse per-minute limiter** (`checkTorahGlobalRateLimit`) | Uses `TORAH_RATE_LIMITER` (CF binding) → `TORAH_RATE_LIMITER_DO` → isolate `Map` (`rateBuckets`). | Isolate-local `Map` (no CF binding in `wrangler.jsonc`). | Separate from Stage 6 SQL quotas; resets per isolate. |

---

## 5. Safe Next Steps (Ordered by Priority)

1. **Back up / confirm empty target state in Supabase Dashboard (`sefkyueigdnjgiirshll`):**
   Open **SQL Editor** and run a quick read-only check on `supabase_migrations.schema_migrations` and `pg_tables` to confirm only `chavruta_rooms` and `chavruta_room_participants` exist before approving any migration.
2. **Approve & apply missing migrations in strict chronological order** (after explicit approval):
   1. `20261223120000_create_torah_ai_rabbi.sql` (Stage 2 — note: since `torah_source_chunks` does not exist yet, there are zero legacy embeddings to lose; decide separately whether to adopt `gemini-embedding-001` at 768 dims).
   2. `20261223150000_stage3_learning_modes.sql` (Stage 3 — `torah_learning_progress`).
   3. `20261224100000_stage5_torah_learning.sql` (Stage 5 — fixes `learningEvents24h` and `chavrutaDiscussionsSaved`).
   4. `20261225100000_stage6_admin_quotas_subscriptions.sql` (Stage 6 — enables all Admin Overview metrics, persistent settings, curated content, audit log, and `supabase_shared` quotas).
   5. `20261226100000_stage10_rls_hardening.sql` (Stage 10 — tightens `torah_ai_messages` `UPDATE`/`DELETE` session ownership).
3. **Reload & re-verify the Admin Dashboard in Preview** after migrations are applied:
   Confirm `migrationRequired` turns `false`, `rateLimitScope` switches from `isolate_memory` to `supabase_shared`, and verify `torah_platform_settings` / `torah_admin_audit_log` persist across refreshes.
4. **Harden minor dashboard diagnostics** (optional follow-up): flag `anyMissing` on `torah_admin_audit_log` / `torah_study_events` / `torah_chavruta_saved_discussions` PostgREST errors, display `contentMigrationRequired` in the Content tab, and consider adding `to authenticated` clauses to Stage 5 policies.
5. **Keep Payments disabled** (`STRIPE_SECRET_KEY` / `PADDLE_API_KEY` omitted) until ready for a dedicated billing stage; configure `TORAH_RATE_LIMITER` or a dedicated DO before production launch for strict global per-minute rate limiting.

---

## 6. Confirmation of Read-Only Execution

- **All checks were strictly read-only** (source inspection + `GET`/`HEAD`-style PostgREST schema-cache queries with `limit=0` and read-only `match_torah_sources` probe with empty text and `null` embedding).
- **No database writes** occurred.
- **No migrations** were applied.
- **No secrets** were changed, printed, logged, or exposed.
- **No deployments, DNS changes, production changes, or billing/payment activation** occurred.
- **`src/server/torahRetrieval.ts`** was not modified.
