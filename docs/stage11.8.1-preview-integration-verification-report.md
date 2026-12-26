# Stage 11.8.1 — Production Supabase / AI Studio Preview Integration Verification Report

- **Date:** 2026-12-26
- **Target Project:** `sefkyueigdnjgiirshll` (`https://sefkyueigdnjgiirshll.supabase.co`) — **Production Supabase**
- **Preview Server Tested:** `http://127.0.0.1:3000` (AI Studio Preview dev server)
- **Mode:** Non-destructive verification only (no migrations, no SQL writes, no DB setting edits, no deploy/Cloudflare/DNS changes, no secret changes, no source code edits, no secrets/tokens/headers printed).

---

## 1. Executive Summary

All **17 public application tables**, **`match_torah_sources`**, and **`rls_auto_enable()` revocation** were confirmed live against `sefkyueigdnjgiirshll` using strictly read-only PostgREST checks with the public publishable key in memory (no `404 PGRST205` missing tables remain).

Unauthenticated security gates fail closed cleanly (`GET /api/torah/admin` → `401`, `GET /api/torah/sessions` → `401`), live Sefaria retrieval works (`Genesis 1:1` → `5` sources), and a real Georgian `POST /api/torah/ask` request succeeded with `HTTP 200` and honest `verificationStatus: "insufficient"` (0 fabricated citations) via `gemini` / `gemini-flash-lite-latest`.

**Two real performance/retrieval findings** and **three session-dependent checks (`BLOCKED` in CLI)** are documented below.

---

## 2. Runtime Environment Verification (No Secret Values Printed)

### A. Diagnostic Shell vs Preview Server
| Variable / Check | Diagnostic Shell | Preview Runtime (`http://127.0.0.1:3000`) | Evidence |
| --- | --- | --- | --- |
| `SUPABASE_URL` / `VITE_SUPABASE_URL` | `MISSING` | **`https://sefkyueigdnjgiirshll.supabase.co`** | `supabase/config.toml`, `wrangler.jsonc`, and live client module `/src/integrations/supabase/client.ts` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `MISSING` | **`PRESENT`** (`sb_publishable_` format) | Live client module `/src/integrations/supabase/client.ts`; zero `sb_secret_` in browser code |
| `SUPABASE_SERVICE_ROLE_KEY` | `MISSING` | **Unverifiable directly without admin session** | Not exposed to browser; verified absent from client module |
| `GEMINI_API_KEY` | `PRESENT` | **`PRESENT`** | `GET /api/talmud/tts` → `HTTP 200 {"cloudConfigured":true}` |
| `LIVEKIT_URL` + `LIVEKIT_API_KEY` | `MISSING` | **`PRESENT`** | `GET /api/talmud/rooms` → `HTTP 200 {"livekitConfigured":true}` |
| Admin allowlist / key (`TORAH_ADMIN_*` / `CHAVRUTA_ADMIN_KEY`) | `MISSING` | **At least one configured** | `GET /api/torah/admin` returns `HTTP 401 unauthorized` (not `503 admin_not_configured`) |
| `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `PADDLE_API_KEY` | `MISSING` | Not verified | — |
| `APP_URL` | `PRESENT` (`ais-dev-...europe-west2.run.app`) | Active | Matches Development App URL |

*(Note: `.output/public/assets/` does not exist in this fresh container session; browser wiring was verified directly against the live Vite dev server module `/src/integrations/supabase/client.ts`.)*

### B. Outbound Connectivity
- `https://www.sefaria.org/api/texts/Shabbat.2.1?commentary=0&context=0` → **`HTTP 200`** (`0.425s`)
- `https://sefkyueigdnjgiirshll.supabase.co/rest/v1/` (bare request, no key) → **`HTTP 401`** (`0.077s`)

---

## 3. Live Read-Only Database Schema, Grant & RLS Verification (`sefkyueigdnjgiirshll`)

Checked strictly via read-only HTTP requests using the public publishable key in memory (never printed):

| Object | Anon HTTP Status | Error Code / Rows | Assessment |
| --- | --- | --- | --- |
| `torah_source_chunks` | **`200`** | `rowsReturned=0` | Exists; public read works; **0 rows currently loaded** |
| `torah_curated_content` | **`200`** | `rowsReturned=0` | Exists; public verified read works; **0 rows currently loaded** |
| `chavruta_rooms` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `chavruta_room_participants` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_ai_sessions` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_ai_messages` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_saved_references` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_learning_progress` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_bookmarked_questions` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_study_events` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_chavruta_saved_discussions` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_user_roles` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_platform_settings` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_subscriptions` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_usage_events` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_user_preferences` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `torah_admin_audit_log` | **`401`** | `42501` | Exists; anon blocked by RLS/grants |
| `rpc/rls_auto_enable` | **`401`** | `42501` | **Public execution revoked (confirmed)** |
| `rpc/match_torah_sources` | **`200`** | Empty / callable | Exists and callable by anon |

**Comparison vs Stage 11.5:** All previously missing tables from Stages 2, 3, 5, 6, and 10 (15 tables + `match_torah_sources`) now exist with expected anon RLS/grant behavior — **zero `404 PGRST205` responses remain**.

---

## 4. Live Preview Endpoint Test Outcomes

### A. Security Gates (Unauthenticated)
| Endpoint | HTTP Status | Safe Error Body | Result |
| --- | --- | --- | --- |
| `GET /api/torah/admin` | **`401`** | `{"error":"unauthorized","message":"Administrator sign-in required."}` | **PASS** (fails closed; admin auth configured) |
| `GET /api/torah/sessions` | **`401`** | `{"error":"unauthorized","message":"Authentication required. Please sign in with Supabase."}` | **PASS** (fails closed) |

### B. Source Retrieval Endpoints
| Endpoint | HTTP Status | Outcome | Result |
| --- | --- | --- | --- |
| `GET /api/torah/sources?q=Genesis%201:1` | **`200`** | `pgvectorCount: 0, sefariaCount: 5, usedFallback: true` | **PASS** (live Sefaria works) |
| `GET /api/torah/sources?q=Shabbat` | **`200`** | `pgvectorCount: 0, sefariaCount: 0, usedFallback: false, sources: []` | **WARN** (bare tractate name returned 0) |
| `GET /api/torah/sources?q=Shabbat%202:1` | **`200`** | `pgvectorCount: 0, sefariaCount: 0, usedFallback: false, sources: []` | **FINDING** (`Shabbat 2:1` returned 0 even though Sefaria serves `Shabbat.2.1` HTTP `200`) |

### C. Georgian Torah AI Question (`POST /api/torah/ask`)
Request: `{"question":"რა არის შაბათის სანთლების ანთების მთავარი წესი?","lang":"ka","scope":"halacha","mode":"qa","studyLevel":"intermediate"}`

- **Attempt 1 (`45s` timeout):** HTTP `200`, emitted `retrieval` (`pgvectorCount: 0, sefariaCount: 0, totalRetrieved: 0`), then **timed out at `45001ms`** with `0` delta chunks.
- **Attempt 2 (`75s` timeout):** Completed cleanly in **`~54s`** with HTTP `200`:
  - `retrieval`: `pgvectorCount: 0, sefariaCount: 0, totalRetrieved: 0, refs: []`
  - `delta`: `3` chunks, `159` chars
  - `sources`:
    - `provider`: `"gemini"`
    - `model`: `"gemini-flash-lite-latest"`
    - `verificationStatus`: `"insufficient"` *(correctly refused to fabricate citations)*
    - `answerLen`: `157`
    - `citationCount`: `0`, `citations`: `[]`
    - `savedSessionId`: `false`, `savedMessageId`: `false` *(unauthenticated request)*
  - `done`: emitted

*(Note: Unauthenticated `/api/torah/ask` triggers `void recordPlatformUsageEvent(...)` on completion, which writes to `torah_usage_events` only if `SUPABASE_SERVICE_ROLE_KEY` is configured in the Preview server runtime; cannot verify the row count from this CLI shell.)*

---

## 5. Checks BLOCKED Pending Live Signed-In Browser Session

The following steps require either a signed-in Supabase user/admin Bearer token from your browser or direct service-role read access — neither is accessible to this CLI shell (per strict rules, no tokens/passwords were requested or fabricated):

| Step | Requirement | Status | How to Complete in Preview / Dashboard |
| --- | --- | --- | --- |
| **5–7** | Open Admin Dashboard with verified admin session, inspect `GET /api/torah/admin` (`torah_platform_settings`, empty-table `0` statuses, `chavrutaRoomsActive`, no `migrationRequired` warning) | **`BLOCKED`** | Open Admin Dashboard in Preview browser, click Refresh, confirm all 5 diagnostics show `Loaded` or `Empty (0)` and no missing-table banner appears. |
| **8d** | Verify usage event row written to `torah_usage_events` | **`BLOCKED`** | Check **AI Requests (24h)** / **Usage Events** row count in Admin Dashboard Overview (should show `>= 1` after the test question above if `SUPABASE_SERVICE_ROLE_KEY` is active in Preview). |
| **9** | Save & reload an authenticated learning session | **`BLOCKED`** | While signed in inside Preview, ask a question in Torah AI, refresh the page, and confirm the session reloads from History. |

---

## 6. Findings & Bugs Reported (No Source Code Modified)

1. **Slow Gemini latency (~54s) & fallback to `gemini-flash-lite-latest`:**
   The Georgian `/api/torah/ask` request took ~54s (timing out a 45s client window on attempt 1) and landed on `gemini-flash-lite-latest`. Primary Gemini model latency / upstream `503`/`429` retry timing should be inspected in a follow-up step.
2. **Georgian & tractate-style Sefaria retrieval returned `0` sources:**
   - `torah_source_chunks` is empty (`0` rows), so semantic `pgvector` retrieval currently contributes `0` sources.
   - `GET /api/torah/sources?q=Shabbat%202:1` returned `0` sources even though Sefaria serves `/api/texts/Shabbat.2.1` (`HTTP 200` in `0.42s`).
   - Georgian Shabbat candle-lighting query returned `sefariaCount: 0` (likely the translation fallback phrase or `scope: "halacha"` filter missed).
3. **Diagnostic Modal request note:**
   Because Stage 11.8.1 explicitly instructs *"Do not modify source code unless a specific bug is identified; report it first"*, no source code changes were made in this turn (including holding off on adding an Admin Dashboard staging-discovery diagnostic modal until you confirm).

---

## 7. Strict Rules & Safeguards Confirmed

- No migrations applied and no SQL writes executed.
- No Production database settings modified.
- No deployments, Cloudflare, DNS, or secret changes made.
- No API keys, tokens, cookies, authorization headers, or secret values printed (even prefixes omitted from this report).
- RLS and admin authorization untouched and verified failing closed (`401`).
- No source code files modified.
