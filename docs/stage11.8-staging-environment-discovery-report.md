# Stage 11.8 — Staging Environment Discovery & Safety Audit Report

- **Date:** 2026-12-25
- **Mode:** Strictly **READ-ONLY** (no SQL writes, no migrations, no seed data, no DB connections/modifications, no secret/DNS/Cloudflare/deploy changes, no source code edits, no commits or branches).
- **Stage 11.8 Database Testing Status:** **BLOCKED — NO SEPARATE STAGING SUPABASE PROJECT IDENTIFIED OR CONFIGURED**

---

## 1. Executive Summary

No separate staging Supabase project exists in the workspace configuration, built artifacts, or environment. Every real Supabase reference in the codebase and in the built Preview client/SSR bundles points directly to the known **Production** project **`sefkyueigdnjgiirshll`** (`https://sefkyueigdnjgiirshll.supabase.co`).

**Critical discrepancy flagged:** Earlier reports (`stage10`, `stage11`, `stage11.1`, `stage11.2`, `stage11.5`, and `stage11.7`) treated `sefkyueigdnjgiirshll` as a "staging" target because it was the only configured project. Under the authoritative classification for Stage 11.8, `sefkyueigdnjgiirshll` is **Production**, meaning **Preview currently points to Production** and **Stage 11.8 database testing and migration application are BLOCKED** until a dedicated staging Supabase project is created and wired separately.

---

## 2. Workspace & Git Status

| Item | Finding |
| --- | --- |
| Workspace root (`pwd`) | `/app/applet` |
| `.git` directory | **Does NOT exist** (`NO_GIT_REPO_IN_CONTAINER`) |
| Git remote / branch | **Unavailable** (no `.git` repo inside container) |
| Local env files on disk | **None** (no `.env`, `.env.local`, `.env.staging`, or `.dev.vars`) |
| Template env file | `.env.example` (25 empty keys, including unused `SUPABASE_STAGING_URL=`) |
| Config files inspected | `supabase/config.toml`, `wrangler.jsonc`, `vite.config.ts`, `package.json`, `.lovable/project.json`, `src/integrations/supabase/client.ts`, `src/integrations/supabase/client.server.ts` |
| Env separation (`preview` / `staging` / `production`) | **NOT distinguishable** — `NO_ENV_SEPARATION_CONFIG` across `wrangler.jsonc`, `vite.config.ts`, `supabase/config.toml`, and `.lovable/` |

### Environment Variables Referenced by Supabase Integration
- **Client (`src/integrations/supabase/client.ts`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (with SSR fallback to `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`).
- **Server Admin (`src/integrations/supabase/client.server.ts`):** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Listed only in `.env.example` / docs (NOT read by runtime code):** `SUPABASE_STAGING_URL`, `SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PROJECT_ID`.

### Diagnostic Shell Environment Presence Check (No Secret Values Printed)
- `GEMINI_API_KEY`: `PRESENT`
- `SUPABASE_URL`, `SUPABASE_PROJECT_ID`, `SUPABASE_STAGING_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, `TORAH_ADMIN_KEY`, `CHAVRUTA_ADMIN_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `PADDLE_API_KEY`: `MISSING` in diagnostic shell *(note: Preview runtime injects its own secrets separately from this shell)*.

---

## 3. Discovered Supabase Project IDs & URLs

All `*.supabase.co` URLs and known project IDs found across the entire workspace (excluding `node_modules` and `.git`):

| Project ID / URL | Where Found | Classification |
| --- | --- | --- |
| `sefkyueigdnjgiirshll` / `https://sefkyueigdnjgiirshll.supabase.co` | `supabase/config.toml` (`line 1`), `wrangler.jsonc` (`vars.SUPABASE_URL`, `line 26`), `.output/public/assets/*.js` (`index`, `TalmudEntry`, `button`), `.output/server/_ssr/start-*.mjs`, `.output/server/wrangler.json`, `src/server/chavrutaRoomStore.ts` (`line 766` hint), `src/features/chavruta/chavrutaRoomI18n.ts` (`lines 445, 672, 897` error copy), test files, and `docs/stage7`–`stage11.7` | **PRODUCTION** (real project) |
| `axioiloaexpyeumyyxjc` | Nowhere (`NO_OLD_PROJECT_ID_MATCHES`) | **Older project — not referenced anywhere in current workspace** |
| `https://test-project.supabase.co` | `src/test/torah-stage11-admin-diagnostics.test.ts` (`line 14`) | Synthetic test mock (NOT a real project) |
| `https://example.supabase.co`, `https://proj.supabase.co`, `https://cf-global.supabase.co`, `https://cf-req.supabase.co` | `src/test/chavruta-*.test.ts` | Synthetic test mocks (NOT real projects) |
| `https://xyzcompany.supabase.co`, `https://project-id.supabase.co`, `https://myproject.supabase.co`, `https://realtime.supabase.co` | `.output/server/_libs/@supabase/*` | Upstream `@supabase/*` SDK example strings (NOT real projects) |

**Result:** Only **one** real Supabase project is referenced anywhere in the repository or built artifacts: **`sefkyueigdnjgiirshll` (Production)**. No staging Supabase project ID or URL exists.

---

## 4. Production vs Staging Identification & Preview Target

| Environment | Expected Project | Actual Verified Project | Isolated from Production? |
| --- | --- | --- | --- |
| **Production** | `sefkyueigdnjgiirshll` | `sefkyueigdnjgiirshll` (`wrangler.jsonc`, `supabase/config.toml`) | — |
| **Preview / Built Client & SSR** | Separate staging project *(required before DB testing)* | **`sefkyueigdnjgiirshll`** (embedded in `.output/public/assets/*.js` and `.output/server/_ssr/start-*.mjs`; also confirmed in Stage 11.4.1 and Stage 11.5) | **NO — targets Production** |
| **Cloudflare Staging Worker** | Separate staging Worker + `env.staging` config | **Not configured** (`wrangler.jsonc` has only a single top-level `vars` block) | **NO** |
| **Local Dev** | `.env.local` / `.dev.vars` targeting staging | **No local env files exist** | N/A |

Because the built client bundle (`index-D5M7dHJ9.js`, `TalmudEntry-BY46hRM4.js`, `button-BHiJ6W4E.js`) and SSR bundle (`start-CnHIS_KH.mjs`) bake `https://sefkyueigdnjgiirshll.supabase.co` directly, **Preview is configured to use Production (`sefkyueigdnjgiirshll`)**, not a separate staging project.

---

## 5. Migration & Environment Requirements (from Stage 11.5 & Stage 11.7)

### Local Migrations in `supabase/migrations/` (6 files)
Per `docs/stage11.5-admin-dashboard-database-readiness-report.md` (which probed `sefkyueigdnjgiirshll` read-only via PostgREST schema cache — **no database calls were repeated in Stage 11.8**):

| # | Migration File | Stage 11.5 Status on `sefkyueigdnjgiirshll` | Required By |
| --- | --- | --- | --- |
| 1 | `20261221103000_create_chavruta_rooms.sql` | **APPLIED** (`chavruta_rooms`, `chavruta_room_participants` → `401 42501`) | Chavruta room persistence & Admin `chavrutaRoomsActive` |
| 2 | `20261223120000_create_torah_ai_rabbi.sql` | **NOT APPLIED** (`404 PGRST205`/`PGRST202`) | Torah AI chunks, sessions, messages, saved refs, `match_torah_sources` RPC |
| 3 | `20261223150000_stage3_learning_modes.sql` | **NOT APPLIED** (`404 PGRST205`) | `torah_learning_progress` |
| 4 | `20261224100000_stage5_torah_learning.sql` | **NOT APPLIED** (`404 PGRST205`) | `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` |
| 5 | `20261225100000_stage6_admin_quotas_subscriptions.sql` | **NOT APPLIED** (`404 PGRST205`) | All 7 Admin/quota/settings/subscription/content/audit tables (`supabase_shared` scope) |
| 6 | `20261226100000_stage10_rls_hardening.sql` | **NOT APPLIED** (target table missing) | `torah_ai_messages` `UPDATE`/`DELETE` session-ownership hardening |

### Stage 11.7 Readiness
- Stage 11.7 (`docs/stage11.7-admin-dashboard-accuracy-report.md`) verified:
  - Scoped TypeScript check: `SCOPED_TSC_CLEAN` (exit 0)
  - Full `npx vite build` (client, PWA, SSR, Nitro `cloudflare-module`, `worker-entry.mjs`): exit 0
  - Targeted Vitest suite: 4/4 files, 32/32 tests passed
  - ESLint (non-prettier logic rules): `ESLINT_CLEAN`
- Admin Dashboard now accurately distinguishes missing tables (`missing_table`), permission/credential errors (`permission_error`), unconfigured service role (`not_configured`), transient failures (`temporary_error`), and valid empty tables (`empty` with `0` rows), and filters `chavrutaRoomsActive` by `closed_at IS NULL` and `expires_at > Date.now()`.
- Note: Stage 11.7's report also carried over the prior "staging (`sefkyueigdnjgiirshll`)" wording — **now superseded by this audit's Production classification**.

---

## 6. Missing Configuration & Unresolved Questions

1. **Missing staging Supabase project:** No staging project ID/URL exists anywhere in the repo, config, or environment.
2. **No environment separation in `wrangler.jsonc`:** Only one top-level `vars` block exists (targeting Production `sefkyueigdnjgiirshll` and `wss://daf-reference-compass-m3fmrrir.livekit.cloud`). There is no `env.staging` or separate staging LiveKit/Supabase configuration.
3. **Unused `SUPABASE_STAGING_URL`:** Listed in `.env.example` but never consumed by any code path.
4. **Hardcoded Production project ID in user-facing hints:** `src/server/chavrutaRoomStore.ts` (`line 766`) and `src/features/chavruta/chavrutaRoomI18n.ts` (`lines 445, 672, 897`) reference `sefkyueigdnjgiirshll` directly — these should eventually avoid hardcoding a single project ref once staging and production diverge.
5. **No `.git` repo in container:** Cannot verify Git remotes, branches, or CI/CD branch-to-environment mapping from inside `/app/applet`.
6. **Unverified runtime Preview secrets:** This CLI shell only sees `GEMINI_API_KEY`; Preview runtime injects its own secrets independently (so we confirm Preview's target URL via the built client/SSR artifacts and prior Stage 11.4.1/11.5 records, not by probing Production directly).
7. **Unresolved decision:** Does the user already have a separate staging Supabase project (created outside this repo), or should a new dedicated staging Supabase project be provisioned before any Stage 11.8 migration/write tests run? Also, confirm whether LiveKit (`wss://daf-reference-compass-m3fmrrir.livekit.cloud`) is shared or needs a separate staging project.

---

## 7. Safe Recommendation for Next Step

**Do NOT apply migrations or run write tests while Preview points to `sefkyueigdnjgiirshll`.**

1. **Identify or create a dedicated staging Supabase project** (distinct from `sefkyueigdnjgiirshll` and `axioiloaexpyeumyyxjc`).
2. **Provide only the non-secret staging Project ID and URL first** (configure staging keys directly in AI Studio Preview Secrets / Cloudflare staging Worker secrets — never paste keys into chat).
3. **Add explicit environment separation** in a subsequent approved stage:
   - Add an `env.staging` block in `wrangler.jsonc` (without altering the production config or deploying).
   - Keep `supabase/config.toml` / CLI migration commands explicitly targeting the confirmed staging project ref.
   - Verify Preview runtime resolves to the new staging URL (not `sefkyueigdnjgiirshll`).
4. **Only after staging isolation is verified**, apply migrations 1–6 in chronological order against the **staging** project and re-verify Admin Dashboard diagnostics, RLS isolation, and Chavruta persistence.
5. *(Separately, once ready for Production)* Back up `sefkyueigdnjgiirshll` and schedule an explicit, approved Production migration window.

---

## 8. Strict Safety Confirmation

- **Read-only audit only:** Zero SQL queries, zero migrations, zero seed data, zero database writes, and zero connections to Production (`sefkyueigdnjgiirshll`) or `axioiloaexpyeumyyxjc`.
- **No deployments, DNS, secret, or Cloudflare changes.**
- **No source code modified** (only this report file was created).
- **No Git commits or branches created** (`NO_GIT_REPO_IN_CONTAINER`).
- **Zero secret values printed, logged, or included in this report.**
