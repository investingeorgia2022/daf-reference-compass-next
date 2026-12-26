# Stage 11.8.7 — Stage 11.8 Migration Synchronization Report

Date: `2026-12-26`  
Production Supabase Project: `sefkyueigdnjgiirshll`  
Overall Status: **`BLOCKED`** *(remote `supabase_migrations.schema_migrations` and original Stage 11.8 SQL statements are inaccessible from this container)*  
Safety: **Zero** SQL invented, **zero** placeholder migration written, **zero** Production DB writes or migrations applied.

## 1. Access & Source Verification
- Shell env vars matching `SUPABASE|POSTGRES|DATABASE|PG`: **none** (only `GEMINI_API_KEY` + Playwright runtime path vars).
- CLI binaries: **`NO_BROWSER_OR_DB_CLI`** (`supabase` and `psql` unavailable).
- Repository search: all `docs/` and `supabase/migrations/` files were checked; the original Stage 11.8 security/performance SQL text is **not** stored anywhere inside the repository.

## 2. Verified vs. Unrecoverable Portions (Explicit Distinction)

| Item | Status | Verification Source |
| --- | --- | --- |
| Local migrations `1–6` (`20261221103000` → `20261226100000`) | **PASS (VERIFIED)** | Directly read from `supabase/migrations/` (`6` files, strictly ascending, `0` duplicate versions, `17/17` tables with `ENABLE ROW LEVEL SECURITY`, `0` `SECURITY DEFINER`, `0` open `USING (true)` policies). |
| 17 public tables exist live on `sefkyueigdnjgiirshll` | **PASS (VERIFIED indirectly)** | Stage 11.8.1 read-only PostgREST checks (`torah_source_chunks` & `torah_curated_content` return `200`, `0` rows; `15` private tables return `401 / 42501`). |
| `public.rls_auto_enable()` public execution revoked | **PASS (VERIFIED indirectly)** | Stage 11.8.1 read-only `rpc/rls_auto_enable` → `401 / 42501`. |
| `public.match_torah_sources(...)` callable | **PASS (VERIFIED indirectly)** | Stage 11.8.1 read-only `rpc/match_torah_sources` → `200`. |
| `torah_platform_settings` default row & shared quotas active | **PASS (VERIFIED indirectly)** | Stage 11.8.5 live `429 quota_exceeded` with `enforcementScope: "supabase_shared"`. |
| Exact remote `schema_migrations` version number(s) | **BLOCKED (UNRECOVERABLE here)** | Not exposed via PostgREST; requires Dashboard SQL Editor or authenticated `supabase` CLI. |
| Exact original Stage 11.8 SQL statements (explicit grants, `ALTER DEFAULT PRIVILEGES`, `REVOKE EXECUTE ON FUNCTION rls_auto_enable()`, any `search_path` / index tweaks) | **BLOCKED (UNRECOVERABLE here)** | Not present in repo and not readable without DB access. **Not fabricated or falsely reconstructed.** |
| Low-severity local hygiene note: `touch_torah_session_updated_at()` lacks `SET search_path = public;` | **WARN (local inspection)** | Line 341 of `20261223120000_create_torah_ai_rabbi.sql` *(do not edit historical migration; verify whether Stage 11.8 already altered it remotely).* |

## 3. Exact Recovery Procedure (Workstation With Supabase Access)
1. Query the authoritative migration ledger (read-only):
   ```sql
   SELECT version, name
   FROM supabase_migrations.schema_migrations
   ORDER BY version;
   ```
2. Retrieve the exact original Stage 11.8 SQL from Supabase Dashboard migration history / SQL logs (if unavailable, dump current schema separately via `supabase db dump --schema public` and **label it explicitly as a schema snapshot, NOT the original migration**).
3. Save the verified file under `supabase/migrations/` using its **exact remote version prefix** (confirm strictly greater than `20261226100000` with zero duplicate version numbers).
4. **Do NOT reapply to Production `sefkyueigdnjgiirshll`.** Replay all migrations from scratch on a **separate empty staging Supabase project** and verify:
   - All 17 tables have RLS enabled.
   - Explicit grants limit `anon` strictly to verified `torah_source_chunks` and `torah_curated_content` reads.
   - `rls_auto_enable()` is revoked from `PUBLIC`, `anon`, and `authenticated`.
   - `search_path` is pinned on functions (`match_torah_sources`, `touch_torah_session_updated_at`, `rls_auto_enable`).
   - Future public tables stay unexposed by default (`ALTER DEFAULT PRIVILEGES`).
