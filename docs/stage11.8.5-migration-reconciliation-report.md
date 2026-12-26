# Stage 11.8.5 — Production Migration Reconciliation Report

Date: `2026-12-26`  
Target Project: Production Supabase `sefkyueigdnjgiirshll`  
Mode: **Read-only audit — NO migrations applied, NO schema altered, NO SQL invented.**

## 1. Local Migrations Present in Repository (`supabase/migrations/`)

There are **6** timestamped migration files in `supabase/migrations/`:

| # | Migration File | Size | Tables Created | RLS Enabled | Functions / Grants |
| ---: | --- | ---: | --- | --- | --- |
| 1 | `20261221103000_create_chavruta_rooms.sql` | `1,975 B` | `chavruta_rooms`, `chavruta_room_participants` | Both (`2/2`) | None in file |
| 2 | `20261223120000_create_torah_ai_rabbi.sql` | `11,808 B` | `torah_source_chunks`, `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references` | All (`4/4`) | `match_torah_sources`, `touch_torah_session_updated_at`; `grant execute on match_torah_sources(...) to anon, authenticated` |
| 3 | `20261223150000_stage3_learning_modes.sql` | `5,201 B` | `torah_learning_progress` | Yes (`1/1`) | `revoke all on torah_learning_progress from anon, public`; `grant select, insert, update, delete ... to authenticated` |
| 4 | `20261224100000_stage5_torah_learning.sql` | `7,386 B` | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` | All (`3/3`) | None in file |
| 5 | `20261225100000_stage6_admin_quotas_subscriptions.sql` | `8,486 B` | `torah_user_roles`, `torah_platform_settings`, `torah_subscriptions`, `torah_usage_events`, `torah_user_preferences`, `torah_curated_content`, `torah_admin_audit_log` | All (`7/7`) | None in file |
| 6 | `20261226100000_stage10_rls_hardening.sql` | `1,159 B` | *(policy hardening on `torah_ai_messages`)* | *(already enabled)* | None in file |

**Ordering & dependencies check:**
- All 6 timestamps are strictly ascending with zero duplicate version prefixes: `20261221103000` < `20261223120000` < `20261223150000` < `20261224100000` < `20261225100000` < `20261226100000`.
- Total application tables defined locally: **17** (`2 + 4 + 1 + 3 + 7`), matching the 17 live tables verified against `sefkyueigdnjgiirshll` in Stage 11.8.1.
- Every table has `ENABLE ROW LEVEL SECURITY` in its creating migration.
- Stage 10 (`20261226100000`) cleanly follows Stage 2 (`20261223120000`) and tightens `UPDATE` / `DELETE` RLS policies on `torah_ai_messages` to verify `torah_ai_sessions.user_id = auth.uid()`.

## 2. Remote Migration History Accessibility

- **Direct `supabase_migrations.schema_migrations` query:** **INACCESSIBLE from this container.**
  - Only `GEMINI_API_KEY` and `APP_URL` are present in the CLI shell; no Supabase database URL, CLI login token, or `SUPABASE_SERVICE_ROLE_KEY` is exposed to the shell.
  - Because `supabase_migrations.schema_migrations` is not exposed through the public PostgREST Data API, **exact remote migration version numbers and exact remote SQL text cannot be dumped automatically from here**.
- **Indirect live evidence (Stage 11.8.1 & Stage 11.8.5 read-only checks):**
  - All 17 public tables exist on `sefkyueigdnjgiirshll`.
  - `torah_source_chunks` and `torah_curated_content` return `200` (`0` rows) to public `anon` reads.
  - All 15 private tables return `401 / 42501` to unauthenticated reads.
  - `rpc/rls_auto_enable` returns `401 / 42501` (public execution revoked).
  - `rpc/match_torah_sources` returns `200`.
  - Live `POST /api/torah/ask` returned `enforcementScope: "supabase_shared"` on `429 quota_exceeded`, proving `torah_platform_settings` and `torah_usage_events` are active server-side.

## 3. Identified Drift — Missing Local Stage 11.8 Security / Performance Migration

- **Status:** **WARN — Repo-vs-Production drift confirmed (NOT invented or fabricated locally).**
- **What is missing from `supabase/migrations/`:**
  - The Stage 11.8 security/performance migration(s) applied directly in Production Supabase `sefkyueigdnjgiirshll` (which, per Stage 11.8.1 notes, included explicit Data API grants, `rls_auto_enable()` public execution revocation, default `torah_platform_settings` row/grants, and default privilege hardening so future public tables stay unexposed by default).
- **Why no SQL file was synthesized:**
  - Per Stage 11.8.5 safety rules, we must **never invent SQL** that claims to match remote state when the authoritative SQL cannot be read from `supabase_migrations.schema_migrations` or the Supabase dashboard history.
  - Note also that local migrations 1, 2, 4, 5 only include RLS policies and minimal grants (`match_torah_sources`, `torah_learning_progress`), relying on either default Supabase role grants or the unmirrored Stage 11.8 migration.

## 4. Safe Operator Reconciliation Procedure (Run Outside This Container)

To bring `supabase/migrations/` into 100% parity with `sefkyueigdnjgiirshll` without conflicts or accidental schema changes:

1. **Inspect remote migration ledger (read-only):**
   ```sql
   SELECT version, name
   FROM supabase_migrations.schema_migrations
   ORDER BY version;
   ```
2. **Export the exact applied Stage 11.8 SQL** from the Supabase Dashboard / SQL history (or `supabase db dump --schema public` / `supabase migration list` on an authenticated workstation).
3. **Choose a non-conflicting timestamp** strictly greater than `20261226100000` (matching the exact remote version recorded in `schema_migrations`, e.g., `20261226120000_stage11_8_security_performance.sql` or whatever version string `schema_migrations` already recorded).
4. **Do NOT re-run it against Production `sefkyueigdnjgiirshll`** — record/commit the exact file to Git so fresh staging/local environments reproduce Production accurately (`supabase migration repair` only if timestamp strings differ and after verifying diff is empty).
5. **Verify on a fresh separate staging project** that applying all migrations in ascending order succeeds cleanly and reproduces:
   - 17 public tables with RLS enabled,
   - `anon` limited to verified reads on `torah_source_chunks` and `torah_curated_content`,
   - `rpc/rls_auto_enable` non-executable by `anon`/`authenticated`,
   - default `torah_platform_settings` row present.

## 5. Mandatory Security Checklist for Every Future Public Table

Because Production `sefkyueigdnjgiirshll` keeps future public tables unexposed by default, every future migration adding a `public.*` table **must** explicitly include:

1. `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
2. `REVOKE ALL ON TABLE public.<table> FROM anon, authenticated, public;`
3. Minimal explicit `GRANT` statements only for roles that need access (e.g., `GRANT SELECT ON ... TO anon;` only for intentionally public verified catalogs; `GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated;` only for user-owned tables; no `anon`/`authenticated` grants for admin/internal tables).
4. Strict RLS policies checking `auth.uid() = user_id` (and parent session ownership where applicable, matching Stage 10) for both `USING` and `WITH CHECK`.
5. For any `SECURITY DEFINER` or trigger function: pin `SET search_path = public;` and `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated;` unless public RPC execution is explicitly intended.
6. Explicit `CREATE INDEX` on foreign-key and RLS predicate columns (`user_id`, `session_id`, `created_at`) to avoid sequential scans.
