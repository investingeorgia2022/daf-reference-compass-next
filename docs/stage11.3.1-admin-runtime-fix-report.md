# Stage 11.3.1 — Cloudflare Admin Environment Forwarding Fix Report

- **Repository:** `daf-reference-compass-next`
- **Date:** 2026-12-24
- **Scope:** Server-only Cloudflare Workers runtime environment forwarding for Torah admin configuration and verified-email enforcement in `verifyTorahAdmin()`.

---

## 1. Changed Files

| File | Summary of Change |
|---|---|
| `src/server/chavrutaRoomStore.ts` | Added `TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, and `TORAH_ADMIN_KEY` to `ALLOWED_RUNTIME_ENV_KEYS` so `readCloudflareRequestEnv()`, `registerChavrutaRuntimeEnv()`, `ensureChavrutaRuntimeEnv()`, and `readChavrutaEnv()` forward them from Cloudflare Worker bindings while preserving `CHAVRUTA_ADMIN_KEY` and all existing entries. |
| `src/server/torahAiAuth.ts` | Added `emailConfirmed?: boolean` to `VerifiedTorahUser`, derived strictly from Supabase Auth's non-empty `data.user.email_confirmed_at` timestamp in `verifyTorahBearerUser()`. |
| `src/server/torahPlatformConfig.ts` | Updated `verifyTorahAdmin()` so `TORAH_ADMIN_EMAILS` matches only when `emailConfirmed === true` (falling back to `supabase.auth.getUser(token)` only if `verified.user.email` is undefined). `TORAH_ADMIN_USER_IDS` UID-based authorization runs first and continues to work independently of `email_confirmed_at`. |
| `src/test/torah-stage10.test.ts` | Added `email_confirmed_at` to the existing verified-email admin mock in Stage 10's test to match the stricter confirmation requirement. |
| `src/test/torah-stage11-admin-runtime.test.ts` | New regression suite (4 test groups) covering Cloudflare env forwarding, fail-closed missing/invalid credentials, `TORAH_ADMIN_KEY` and `CHAVRUTA_ADMIN_KEY` verification through `handleTorahAdminGet()`, secret non-leakage in responses, confirmed vs. unconfirmed email handling, UID-based admin access, and unauthorized user denial. |

**Unchanged by strict requirement:** `src/server/torahRetrieval.ts` (confirmed unmodified, timestamp `Dec 24 21:14`), `ChavrutaActionRail`, `wrangler.jsonc`, `supabase/migrations/*`, and all secrets.

---

## 2. Security & Runtime Behavior

1. **Cloudflare Worker environment forwarding:**
   - `ALLOWED_RUNTIME_ENV_KEYS` now forwards `TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, `TORAH_ADMIN_KEY`, and `CHAVRUTA_ADMIN_KEY` strictly on the server (guarded by `assertServerOnlyRoomStore()`).
   - Unlisted keys in Cloudflare request env objects continue to be ignored.
2. **Email confirmation enforcement for `TORAH_ADMIN_EMAILS`:**
   - Previously, `verifyTorahAdmin()` matched `verified.user.email` against `TORAH_ADMIN_EMAILS` without checking whether the email address was confirmed in Supabase Auth.
   - Now, email-based admin access requires a non-empty `email_confirmed_at` timestamp from Supabase Auth. Unconfirmed or missing `email_confirmed_at` values are denied (`403 admin_forbidden` unless another valid admin path such as UID allowlist or `torah_user_roles` matches).
   - `TORAH_ADMIN_USER_IDS` checks the authenticated Supabase `userId` directly and does not require `email_confirmed_at`.
3. **Fail-closed & secret isolation:**
   - Missing admin configuration returns HTTP `503 admin_not_configured`.
   - Configured runtime with no credentials returns HTTP `401 unauthorized`.
   - Invalid `x-torah-admin-key` returns HTTP `403 admin_forbidden` immediately without falling back to Bearer auth or echoing configured values.
   - Constant-time key comparison remains active for both `TORAH_ADMIN_KEY` and `CHAVRUTA_ADMIN_KEY`.
   - Production client bundle scan of `.output/public/` confirmed **0 occurrences** of `TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, and `TORAH_ADMIN_KEY`; `CHAVRUTA_ADMIN_KEY` appears only in the 3 pre-existing localized (`ka`/`en`/`he`) `adminNotConfigured` display messages in `TalmudEntry-BbbABM6o.js` (0 env reads, 0 secret values). All 3 `TORAH_ADMIN_*` keys are present only in `.output/server/`.
4. **Separate follow-up note (not changed in this task):**
   - `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY` is still not in `ALLOWED_RUNTIME_ENV_KEYS`; verify how Cloudflare Workers exposes it during staging deployment before relying on `request.runtime.cloudflare.env` alone for Bearer token checks.

---

## 3. Verification Results

| Check | Command | Exact Result |
|---|---|---|
| Targeted Vitest suite | `npx vitest run src/test/torah-stage11-admin-runtime.test.ts src/test/torah-stage10.test.ts src/test/torah-stage6.test.ts src/test/chavruta-rooms-admin.test.ts src/test/chavruta-room-persistence.test.ts` | **5/5 files passed, 37/37 tests passed** (3.89s) |
| Post-fix Vitest re-run (after `exactOptionalPropertyTypes` helper fix) | `npx vitest run src/test/torah-stage11-admin-runtime.test.ts` | **1/1 file passed, 4/4 tests passed** (889ms) |
| ESLint (logic rules on 5 touched files) | `npx eslint --rule "prettier/prettier: off" src/server/chavrutaRoomStore.ts src/server/torahAiAuth.ts src/server/torahPlatformConfig.ts src/test/torah-stage10.test.ts src/test/torah-stage11-admin-runtime.test.ts` | **Exit 0 (0 errors, 0 warnings)** *(note: without disabling prettier, pre-existing single-quote style differences reported formatting-only errors across the touched files)* |
| Scoped TypeScript check | `npx tsc --noEmit --skipLibCheck` filtered to touched/admin routes | **`ZERO_STAGE1131_TS_ERRORS`** *(after fixing `exactOptionalPropertyTypes` on `makeCfRequest`)* |
| Production build | `npx vite build` | **Exit 0** (`.output/public` and `.output/server` built cleanly) |
| Client-bundle leak scan | `grep -rlE "TORAH_ADMIN_EMAILS\|TORAH_ADMIN_USER_IDS\|TORAH_ADMIN_KEY\|CHAVRUTA_ADMIN_KEY" .output/public/` | **0 hits** for all three `TORAH_ADMIN_*` keys; only pre-existing localized `adminNotConfigured` text for `CHAVRUTA_ADMIN_KEY` |

---

## 4. Confirmation

- **No secret values** were printed, logged, or modified.
- **No database writes or migrations** were performed against Supabase.
- **No deployments** to Cloudflare or Vercel occurred.
- **No DNS or production configuration** was changed.
- **`src/server/torahRetrieval.ts`** was not modified.
