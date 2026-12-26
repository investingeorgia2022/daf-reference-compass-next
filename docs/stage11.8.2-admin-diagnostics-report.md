# Stage 11.8.2 — Secure Admin Diagnostics Modal Report

## Summary

Implemented a strictly read-only, administrator-only Diagnostics Modal in the Torah Admin Dashboard (matching the existing obsidian/gold palette) with full **KA / HE (`dir="rtl"`) / EN** localization, backed by `GET /api/torah/admin?include=diagnostics` and protected by `verifyTorahAdmin`.

During integration testing, the new Cloudflare Workers runtime test also caught and resolved a real runtime-forwarding gap in `src/server/chavrutaRoomStore.ts` (`ALLOWED_RUNTIME_ENV_KEYS` was missing `SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `PADDLE_API_KEY`, and `APP_URL`, which caused JWT admin auth to return `503` and diagnostics to report missing keys under Workers request `env`).

## Files Changed

| File | Purpose |
| --- | --- |
| `src/features/torahAi/torahPlatformTypes.ts` | Added `TorahDiagnosticHealth`, `TorahEnvPresenceItem`, `TorahTableDiagnosticItem`, `TorahProviderDiagnosticItem`, and `TorahAdminDiagnosticsReport` types. |
| `src/server/torahPlatformConfig.ts` | Added `buildAdminDiagnosticsReport(admin, runtimeEnv)` performing strictly read-only checks across all 17 expected public tables, `match_torah_sources` RPC, anon RLS blocking probes, AI providers, LiveKit/TTS/Chavruta rooms, and auth status with zero secret or raw DB error leakage. |
| `src/routes/api/torah/admin.ts` | Handled `GET /api/torah/admin?include=diagnostics` strictly **after** `verifyTorahAdmin` succeeds. |
| `src/server/chavrutaRoomStore.ts` | Added `SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `PADDLE_API_KEY`, and `APP_URL` to `ALLOWED_RUNTIME_ENV_KEYS` so Workers request bindings forward properly to `verifyTorahAdmin` and `buildAdminDiagnosticsReport`. |
| `src/features/torahAi/TorahAdminDiagnosticsModal.tsx` | New obsidian/gold read-only modal with localized KA / HE (`dir="rtl"`) / EN UI, localized table headers (including `Status`), timestamp, Refresh, Close (`Escape`/backdrop/button), and fail-closed handling on `401`/`403`/`503`. |
| `src/features/torahAi/TorahAdminPanel.tsx` | Added localized header button (`data-testid="torah-admin-diagnostics-button"`) opening the modal when admin stats and settings are loaded. |
| `src/test/torah-stage11-8-2-admin-diagnostics-modal.test.tsx` | New automated test suite covering API auth (`401`/`403`/`200`), 5 sections, 17 tables, zero DB writes, zero secret leakage, failure classification (`healthy`/`warning`/`blocked`/`unavailable`), and KA/HE/EN modal interactions. |
| `docs/stage11.8.2-sefaria-georgian-retrieval-investigation.md` | Separate read-only investigation report documenting Sefaria and Georgian retrieval root causes (`src/server/torahRetrieval.ts` untouched). |

## Modal Sections & Security Guarantees

1. **Environment** — sanitized Supabase origin URL, project ref (`sefkyueigdnjgiirshll`), classification (`Production` / `Preview` / `Unknown`), hosting/runtime detection, and boolean presence flags only (never secret values).
2. **Database** — availability of all 17 expected public tables (2 public, 15 private), `match_torah_sources` RPC status, anon RLS probe summary, and row counts **only** for public catalog tables (`torah_source_chunks`, `torah_curated_content`); private table row counts remain `null`.
3. **AI Providers** — default/fallback providers, enabled/disabled state, model name, and safe error category (`none` / `missing_key` / `disabled`).
4. **Chavruta / LiveKit / TTS** — configuration status and active Chavruta room count (`closed_at IS NULL` and `expires_at > now`).
5. **Authentication** — admin authorization status, auth mode, Admin endpoint health, and session table protection status.

**Security controls:**
- Server-enforced `verifyTorahAdmin` gate before any diagnostic probe runs.
- Strictly read-only (`HEAD`/`GET` table probes + read-only `POST /rest/v1/rpc/match_torah_sources`).
- Never exposes API keys, tokens, passwords, service-role keys, raw SQL/DB error messages, or private user records.
- Fails closed on `401`/`403`/`503` in both API and UI (clears any stale report on denied refresh).

## Verification Results

All checks were executed sequentially in the workspace container (`NO_GIT_REPO_IN_CONTAINER`).

| Check | Result | Details |
| --- | --- | --- |
| **Vitest (targeted 5 files)** | **PASS** | `5 passed (5)`, `38 passed (38)` in `9.96s` (`torah-stage11-8-2-admin-diagnostics-modal.test.tsx`, `torah-stage11-admin-diagnostics.test.ts`, `torah-stage11-admin-runtime.test.ts`, `torah-stage6.test.ts`, `torah-stage10.test.ts`). |
| **ESLint (`--rule "prettier/prettier: off"`)** | **PASS** | Exit code `0`, zero warnings/errors across all 7 touched source/test files. |
| **Scoped TypeScript (`tsc --noEmit --skipLibCheck`)** | **PASS** | `SCOPED_TSC_CLEAN` (zero errors across all touched/Stage 11.7–11.8.2 files). |
| **Full Build (`npx vite build`)** | **PASS** | Exit code `0`: client (`5.74s`), SW (`65ms`), SSR (`1.99s`), Nitro `cloudflare-module` (`1.96s`), `worker-entry.mjs` generated. |
| **Client Bundle Secret Scan** | **PASS** | `ZERO_SECRET_VALUES_IN_CLIENT_BUNDLE` (no `sb_secret_*`, `AIza*`, or `sk_live_*` values in `.output/public/assets/`). |
| **Live Signed-In Browser Check (Preview)** | **BLOCKED** | No authenticated browser session is available in this CLI container; manual click-through of the Admin Diagnostics Modal while signed into Preview remains to be performed by the user. |

## Constraints Respected

- No database migrations executed.
- No production database writes performed.
- No Cloudflare deployment, DNS change, or secret change performed.
- No changes to production auth policy or RLS rules (only Cloudflare runtime env forwarding fix in `ALLOWED_RUNTIME_ENV_KEYS`).
- No staging project created.
- `src/server/torahRetrieval.ts` and citation verification policy were **not** modified.
- `NO_GIT_REPO_IN_CONTAINER` confirmed (no Git branch/commit claims made).
