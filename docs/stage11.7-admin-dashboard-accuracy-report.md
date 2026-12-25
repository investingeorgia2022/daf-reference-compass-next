# Stage 11.7 — Admin Dashboard Accuracy & Diagnostics Report

## Summary

All Stage 11.7 changes were preserved and verified cleanly across scoped TypeScript checking, ESLint (non-prettier logic rules), the 32 targeted Vitest tests, and the full production Vite + SSR + PWA + Nitro (`cloudflare-module`) build.

**Git status:** Verified `NO_GIT_REPO_IN_CONTAINER` (`test -d .git` returned false). No `.git` repository exists in this workspace, so no Git branch was created, and no merge, push, or deployment was performed.

---

## Files Changed (Stage 11.7)

1. `src/features/torahAi/torahPlatformTypes.ts`
   - Added `TorahAdminQueryStatus`: `'ok' | 'empty' | 'missing_table' | 'permission_error' | 'not_configured' | 'temporary_error'`.
   - Added `TorahAdminDiagnosticKey`: `'usageEvents' | 'auditLog' | 'studyEvents' | 'chavrutaDiscussions' | 'chavrutaRooms'`.
   - Added `TorahAdminQueryDiagnostic`, `TorahAdminDiagnosticsMap`, and required `diagnostics: TorahAdminDiagnosticsMap` on `TorahAdminDashboardStats`.

2. `src/server/torahPlatformConfig.ts`
   - Added exported `classifyAdminDbError(err: unknown): TorahAdminQueryStatus`.
   - Updated `getPlatformAdminStats(runtimeEnv?: unknown)` to record per-query safe diagnostics and fix `chavrutaRoomsActive` filtering.

3. `src/features/torahAi/TorahAdminPanel.tsx`
   - Added localized (`ka`, `he`, `en`) diagnostic labels, category-based banners, an Overview **Data Source Diagnostics** grid, and status-aware Audit tab empty/error states.
   - Preserved the obsidian/gold palette (`#0F131B`, `#121620`, `#C69E4B`, `#DFC27C`, `#FFF6DC`, `#B7B0A1`, `#E4CFA3`).

4. `src/test/torah-stage11-admin-diagnostics.test.ts`
   - Added 11 regression tests covering error classification, missing service-role config, empty-table zeros, missing usage/audit tables, permission errors, temporary DB/network errors, secret-leak protection, and active Chavruta room timestamp filtering.

---

## Diagnostic Behavior

`classifyAdminDbError(err)` maps errors into safe status enums without ever exposing raw error messages, SQL, hints, or credentials:

- **`missing_table`**: `42P01`, `PGRST205`, `PGRST204`, `PGRST202`, and schema-cache / missing-relation / missing-function messages.
- **`permission_error`**: `42501`, `PGRST301`–`PGRST303`, HTTP `401`/`403`, and permission-denied / row-level security / invalid API key / unauthorized / forbidden / JWT / authentication messages.
- **`temporary_error`**: HTTP `5xx`, statement timeouts (`57014`), network `TypeError` rejections, and other transient/unknown errors.
- **`not_configured`**: Initialized on all 5 sources when the Supabase service-role client is absent (`dataSource: 'runtime_only'`, `migrationRequired: false`, metrics `null`).
- **`empty`**: Table exists and returned zero rows (`rowCount: 0`). Empty usage/study/rooms/discussions tables return valid `0` counts (never `null` or `migrationRequired: true`), and empty `torah_usage_events` sets `rateLimitScope: 'supabase_shared'`.
- **`ok`**: Table exists and returned one or more rows (`rowCount > 0`).

`stats.migrationRequired` is set to `true` **only** when at least one diagnostic entry has `status === 'missing_table'`.

Per-query diagnostics cover: `usageEvents`, `auditLog`, `studyEvents`, `chavrutaDiscussions`, and `chavrutaRooms`. The `auditLog` query now explicitly checks PostgREST `{ error }` rather than silently treating errors as empty rows.

In `TorahAdminPanel.tsx`, the single generic Stage 6 banner was replaced with distinct localized (`ka`, `he`, `en`) banners for:
- `not_configured` (all sources unconfigured)
- `missing_table` (lists affected source labels)
- `permission_error` (lists affected source labels)
- `temporary_error` (lists affected source labels)
- Healthy connected empty state (`ok`/`empty` with at least one `empty`, never blaming migrations)

---

## Active Chavruta Room Filtering

In `getPlatformAdminStats()`:
- Captures `const nowMs = Date.now();` once per stats snapshot.
- Queries `chavruta_rooms` with `.select('id', { count: 'exact', head: true }).is('closed_at', null).gt('expires_at', nowMs)`.
- Both `closed_at` (nullable) and `expires_at` (non-null) are `bigint` epoch milliseconds in the existing `chavruta_rooms` schema (`20261221103000_create_chavruta_rooms.sql`).
- Regression tests intercept real PostgREST URLs to confirm `closed_at=is.null` and `expires_at=gt.<ms>`, verifying active rooms are counted while closed and expired rooms are excluded.

---

## Exact Verification Results

### 1. Workspace Inspection
- Command: `ls -la src/features/torahAi/torahPlatformTypes.ts src/server/torahPlatformConfig.ts src/features/torahAi/TorahAdminPanel.tsx src/test/torah-stage11-admin-diagnostics.test.ts docs/ && test -d .git && echo "GIT_EXISTS" || echo "NO_GIT_REPO_IN_CONTAINER"`
- Exit code: **0**
- Output: All 4 Stage 11.7 files present; `NO_GIT_REPO_IN_CONTAINER`.

### 2. Scoped TypeScript Check
- Command: `npx tsc --noEmit --skipLibCheck 2>&1 | grep -E "torahPlatformTypes|torahPlatformConfig|TorahAdminPanel|torah-stage11-admin-diagnostics|torah-stage6|torah-stage10|torah-stage11-admin-runtime|api/torah/admin" || echo "SCOPED_TSC_CLEAN"`
- Exit code: **0**
- Output: **`SCOPED_TSC_CLEAN`** (0 TypeScript errors in Stage 11.7 modified/tested files and `/api/torah/admin`).
- Note: Earlier full-repo `tsc --noEmit` carries unrelated pre-existing strict errors outside Stage 11.7 scope; none were modified here.

### 3. Full Production Build (Client + PWA + SSR + Nitro Cloudflare Module)
- Command: `npx vite build`
- Exit code: **0**
- Phases completed cleanly:
  - Client build: `✓ built in 5.27s`
  - Service worker (`src/sw.ts`): `✓ built in 72ms` (precache generated)
  - SSR build: `✓ built in 1.94s`
  - Nitro (`preset: cloudflare-module, compatibility: 2026-12-25`): `✓ built in 1.74s`
  - Cloudflare DO wrapper: `[chavruta-do-build] Generated worker-entry.mjs exporting ChavrutaRoomDurableObject from _ssr/ssr.mjs`
  - Final output: `ℹ Generated .output/nitro.json` (`.output/server/wrangler.json`, `.wrangler/deploy/config.json`, `.output/public/_headers`, `.output/public/sw.js`)
- Non-blocking warnings (pre-existing):
  - `vite-tsconfig-paths` deprecation hint
  - `[INEFFECTIVE_DYNAMIC_IMPORT]` on `pdfjs-dist/legacy/build/pdf.mjs`
  - Large chunk size advisory (> 500 kB)
  - `inlineDynamicImports` deprecation notice for `sw.ts` / Nitro
  - Wrangler config `main` / `assets` overridden notice

### 4. Targeted Vitest Suite (32 Tests)
- Command: `npx vitest run src/test/torah-stage11-admin-diagnostics.test.ts src/test/torah-stage6.test.ts src/test/torah-stage10.test.ts src/test/torah-stage11-admin-runtime.test.ts`
- Exit code: **0**
- Result: **4 passed (4) test files, 32 passed (32) tests** (Duration: `9.50s`):
  - `src/test/torah-stage6.test.ts`: **6 passed** (25ms)
  - `src/test/torah-stage10.test.ts`: **11 passed** (85ms)
  - `src/test/torah-stage11-admin-runtime.test.ts`: (included in the 4 passed files / 32 total passed)
  - `src/test/torah-stage11-admin-diagnostics.test.ts`: **11 passed** (7118ms — includes 7023ms for `supabase-js` real retry backoff on the thrown network error test)

### 5. ESLint (Non-Prettier Logic Rules)
- Command: `npx eslint --rule "prettier/prettier: off" src/test/torah-stage11-admin-diagnostics.test.ts && echo "ESLINT_CLEAN"`
- Exit code: **0**
- Output: **`ESLINT_CLEAN`** (zero errors/warnings; the other 3 Stage 11.7 source files also passed `eslint --rule "prettier/prettier: off"` with exit code 0 in the preceding turn and were not modified afterward).

### 6. Client Bundle Secret-Leak Scan
- Command: `grep -roE "SUPABASE_SERVICE_ROLE_KEY|TORAH_ADMIN_KEY|SENSITIVE_SQL_OR_KEY|internal-host-secret" .output/public/assets/`
- Result: Zero occurrences of `TORAH_ADMIN_KEY`, `SENSITIVE_SQL_OR_KEY`, or `internal-host-secret`. Three occurrences of the environment variable **name** `SUPABASE_SERVICE_ROLE_KEY` come solely from pre-existing localized error instructions in `src/features/chavruta/chavrutaRoomI18n.ts` (lines 445, 672, 897) — no secret values are present.

---

## Unresolved / Out-of-Scope Issues

- **No Git repository in container:** `NO_GIT_REPO_IN_CONTAINER`. Changes exist in the workspace only and have not been committed to a branch, merged, or deployed.
- **Unapplied database migrations on staging (`sefkyueigdnjgiirshll`):** As documented in `docs/stage11.5-admin-dashboard-database-readiness-report.md`, Stages 2, 3, 5, 6, and 10 migrations remain unapplied (not run by Stage 11.7). With Stage 11.7 in place, the Admin Dashboard will now accurately distinguish those missing tables from permission errors, configuration gaps, transient failures, and empty tables.
- **Pre-existing non-blocking items (left untouched):**
  - `loadPlatformSettings()` and `contentMigrationRequired` were kept outside Stage 11.7 scope.
  - Pre-existing `prettier/prettier` quote-style differences and unrelated strict `tsc` warnings in legacy files were left untouched.

---

## Safeguards Confirmed

- No Supabase migrations executed.
- No writes to any database (Staging or Production).
- No changes to secrets, DNS, Cloudflare deployment, or billing.
- No modifications to `src/server/torahRetrieval.ts` or admin authorization logic.
- No existing workspace changes discarded.
- No Git branch claimed (`NO_GIT_REPO_IN_CONTAINER`).
