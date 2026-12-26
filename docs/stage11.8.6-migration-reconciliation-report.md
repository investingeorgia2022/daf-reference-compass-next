# Stage 11.8.6 — Migration Reconciliation Report

Date: `2026-12-26`  
Production Supabase Project: `sefkyueigdnjgiirshll`  
Status: **BLOCKED (remote migration ledger inaccessible) / WARN (local drift unmirrored)**  
Safety: **Zero** production DB writes, **zero** migrations applied, **zero** SQL invented.

## 1. Environment Access Check
- CLI shell environment variables matching `SUPABASE|POSTGRES|DATABASE|PG|LIVEKIT|GEMINI|OPENAI|STRIPE|PADDLE`: **`GEMINI_API_KEY` only**.
- CLI tools check: **`NO_SUPABASE_OR_PSQL_CLI`** (`supabase` and `psql` are not installed or authenticated in this container).
- Consequently, `supabase_migrations.schema_migrations` and `pg_proc` / `information_schema` on `sefkyueigdnjgiirshll` **cannot be read directly from this container**.

## 2. Static Validation of Local `supabase/migrations/` (6 Files)

| # | Filename | Version | Tables Created | RLS Enabled | `SECURITY DEFINER` | Open `USING (true)` Policies |
| ---: | --- | --- | --- | --- | ---: | --- |
| 1 | `20261221103000_create_chavruta_rooms.sql` | `20261221103000` | `chavruta_rooms`, `chavruta_room_participants` | `2/2` | `0` | none |
| 2 | `20261223120000_create_torah_ai_rabbi.sql` | `20261223120000` | `torah_source_chunks`, `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references` | `4/4` | `0` | none |
| 3 | `20261223150000_stage3_learning_modes.sql` | `20261223150000` | `torah_learning_progress` | `1/1` | `0` | none |
| 4 | `20261224100000_stage5_torah_learning.sql` | `20261224100000` | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` | `3/3` | `0` | none |
| 5 | `20261225100000_stage6_admin_quotas_subscriptions.sql` | `20261225100000` | `torah_user_roles`, `torah_platform_settings`, `torah_subscriptions`, `torah_usage_events`, `torah_user_preferences`, `torah_curated_content`, `torah_admin_audit_log` | `7/7` | `0` | none |
| 6 | `20261226100000_stage10_rls_hardening.sql` | `20261226100000` | *(tightens `torah_ai_messages` UPDATE/DELETE RLS)* | *(already on)* | `0` | none |

Static check results:
- **Total files:** `6`
- **Duplicate versions:** `[]` (none)
- **Strictly ascending order:** `true` (`20261221103000` → `20261226100000`)
- **Total unique public tables:** `17`
- **Tables missing `ENABLE ROW LEVEL SECURITY`:** `[]` (none)
- **Low-severity hygiene finding:** `public.touch_torah_session_updated_at()` (line 341 of `20261223120000_create_torah_ai_rabbi.sql`) does not specify `SET search_path = public;`. Do **not** edit already-applied historical migration files; address via an additive future migration if desired.

## 3. Identified Missing Remote Migration(s) (NOT Invented Locally)
- Production Supabase `sefkyueigdnjgiirshll` has Stage 11.8 security/performance DDL applied directly (verified indirectly via live Stage 11.8.1 checks: all 17 tables present, 2 public catalog tables return `200`, 15 private tables + `rpc/rls_auto_enable` return `401 / 42501`, `rpc/match_torah_sources` returns `200`, default `torah_platform_settings` active with live `supabase_shared` quota enforcement).
- Because the remote `supabase_migrations.schema_migrations` ledger and exact applied SQL text are inaccessible here, **no placeholder or reconstructed SQL file was created** (per Stage 11.8.6 strict rule: *"Reconstruct SQL only from verified migration history or database definitions"*).

## 4. Exact Operator Steps to Close Reconciliation (Workstation With Supabase Access)
1. Run read-only against `sefkyueigdnjgiirshll` SQL Editor:
   ```sql
   SELECT version, name
   FROM supabase_migrations.schema_migrations
   ORDER BY version;
   ```
2. Export the exact DDL for the Stage 11.8 security/performance migration(s) from Supabase Dashboard SQL history or:
   ```bash
   supabase migration list --project-ref sefkyueigdnjgiirshll
   supabase db dump --schema public --project-ref sefkyueigdnjgiirshll > /tmp/prod_public_schema.sql
   ```
3. Add each missing migration file to `supabase/migrations/` using its **exact remote version prefix** (non-conflicting, after `20261226100000`).
4. **Do NOT re-run against Production.** Verify parity by applying all migrations from scratch on a **separate empty staging Supabase project** and confirming:
   - 17 public tables with RLS enabled,
   - explicit grants (`anon` only reads verified `torah_source_chunks` & `torah_curated_content`),
   - `rls_auto_enable()` non-executable by `anon`/`authenticated`,
   - default `torah_platform_settings` row present.
