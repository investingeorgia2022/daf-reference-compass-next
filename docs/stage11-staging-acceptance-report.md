# Stage 11 — Staging Integration & Acceptance Testing Report

**Repository:** `daf-reference-compass-next`  
**Expected Supabase Staging Project:** `sefkyueigdnjgiirshll` (`https://sefkyueigdnjgiirshll.supabase.co`)  
**Deployment Target:** Cloudflare Workers + Durable Objects (`wrangler.jsonc`)  
**Baseline Report:** `docs/stage10-staging-integration-report.md`

No deployment, DNS modification, secret change, remote database migration, or data deletion was executed. `src/server/torahRetrieval.ts` remains untouched.

---

## 1. Environment and Project Identity Verification

- `wrangler.jsonc` sets `SUPABASE_URL` to `https://sefkyueigdnjgiirshll.supabase.co` and `LIVEKIT_URL` to `wss://daf-reference-compass-m3fmrrir.livekit.cloud`.
- `supabase/config.toml` sets `project_id = "sefkyueigdnjgiirshll"`.
- Env files checked on disk (existence only): `.env` (absent), `.env.local` (absent), `.env.staging` (absent), `.dev.vars` (absent).
- Active runtime `SUPABASE_URL`: **not set**, so connected remote project identity could **not** be positively verified; no database writes or migrations were attempted.

---

## 2. Secrets Readiness Matrix (Names & Status Only)

| Variable | Status |
| --- | --- |
| `SUPABASE_URL` | `BLOCKED — MISSING CREDENTIALS` |
| `SUPABASE_STAGING_URL` | `BLOCKED — MISSING CREDENTIALS` |
| `SUPABASE_SERVICE_ROLE_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `SUPABASE_PUBLISHABLE_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `SUPABASE_ANON_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `VITE_SUPABASE_URL` | `BLOCKED — MISSING CREDENTIALS` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `VITE_SUPABASE_ANON_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `GEMINI_API_KEY` | `VERIFIED` (configured in runtime; live API returned HTTP 200) |
| `OPENAI_API_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `LIVEKIT_URL` | `BLOCKED — MISSING CREDENTIALS` (unset in runtime env; non-secret URL present in `wrangler.jsonc`) |
| `LIVEKIT_API_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `LIVEKIT_API_SECRET` | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_EMAILS` | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_USER_IDS` | `BLOCKED — MISSING CREDENTIALS` |
| `TORAH_ADMIN_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `CHAVRUTA_ADMIN_KEY` | `BLOCKED — MISSING CREDENTIALS` |
| `APP_URL` | `VERIFIED` (configured in runtime) |
| `ALLOW_BYOK` | `NOT APPLICABLE` (defaults to enabled when unset) |
| `CHAVRUTA_ALLOWED_ORIGINS` | `NOT APPLICABLE` (optional override) |
| `ALLOWED_ORIGINS` | `NOT APPLICABLE` (optional override) |

---

## 3. Supabase Connectivity and Schema

| Check | Status | Notes |
| --- | --- | --- |
| Live Supabase REST connectivity | `BLOCKED — MISSING CREDENTIALS` | No `SUPABASE_URL` or service/anon keys set in runtime |
| Live Supabase Auth connectivity | `BLOCKED — MISSING CREDENTIALS` | No Supabase keys set in runtime |
| Live project ID match (`sefkyueigdnjgiirshll`) | `BLOCKED — MISSING CREDENTIALS` | Config files match, live endpoint unauthenticated |
| Remote migration history inspection | `BLOCKED — MISSING CREDENTIALS` | Cannot query remote database |
| Remote table existence & structure inspection | `BLOCKED — MISSING CREDENTIALS` | Cannot query remote database |
| Remote RLS status & policies | `BLOCKED — MISSING CREDENTIALS` | Cannot query remote database |
| `torah_source_chunks` row count & embeddings | `BLOCKED — MISSING CREDENTIALS` | Cannot query remote database |

---

## 4. Migration Status (Local Files Present)

Six additive migration files exist locally under `supabase/migrations/`:

1. `20261221103000_create_chavruta_rooms.sql` — `NOT RUN` (remote DB blocked)
2. `20261223120000_create_torah_ai_rabbi.sql` — `NOT RUN` (remote DB blocked)
3. `20261223150000_stage3_learning_modes.sql` — `NOT RUN` (remote DB blocked)
4. `20261224100000_stage5_torah_learning.sql` — `NOT RUN` (remote DB blocked)
5. `20261225100000_stage6_admin_quotas_subscriptions.sql` — `NOT RUN` (remote DB blocked)
6. `20261226100000_stage10_rls_hardening.sql` — `NOT RUN` (additive SQL verified locally by regex test; **not** applied remotely because staging project identity could not be verified with live credentials)

---

## 5. RLS Test Results

| Check | Status | Notes |
| --- | --- | --- |
| Live Postgres RLS isolation (two users) | `BLOCKED — MISSING CREDENTIALS` | Requires live staging Supabase + test users |
| Stage 10 migration SQL checks (`UPDATE` `using`+`with check` and `DELETE` `using` verify `torah_ai_sessions` ownership) | `PASSED` | Verified locally in `torah-stage10.test.ts` |
| Admin email allowlist check without redundant `getUser` call | `PASSED` | Verified locally in `torah-stage10.test.ts` (`authGetUserCalls === 1`) |

---

## 6. Chavruta Acceptance Test Results

*(Live remote staging Supabase tests are blocked; local unit/integration tests cover store, Durable Object, admin, and retry logic.)*

| Scenario | Live Staging | Local Automated Test | Notes |
| --- | --- | --- | --- |
| Authenticated user creates a room | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Mocked store & DO (`chavruta-room-persistence.test.ts`, `chavruta-durable-object.test.ts`) |
| Second authorized user joins | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Verified in local DO/room tests |
| Room data persists across requests | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Mocked `SupabaseRoomStore` tests |
| Refresh restores room state | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Mocked room state hydration tests |
| Unauthorized user blocked from private room data | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Auth & origin rejection checks in DO tests |
| User cannot update/delete another user's messages | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Verified in migration SQL assertions + authorization tests |
| Retry button recovers from temporary storage errors | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | `chavruta-room-persistence.test.ts` (401 `auth_invalid`, 404 `schema_missing`, log deduplication) |
| Durable Object synchronization | `NOT RUN` | `PASSED` | Local multi-isolate DO tests pass (13/13); requires Cloudflare staging Worker deploy for live check |

---

## 7. Gemini and OpenAI Acceptance Results

### Gemini (Live API with sandbox `GEMINI_API_KEY`)

| Scenario | Status | Live Evidence |
| --- | --- | --- |
| Georgian input → English Sefaria query translation (`gemini-flash-lite-latest`) | `PASSED` | HTTP `200`, returned `"Krias Shema night time"`, `hasGeorgian: false` |
| Initial live Georgian SSE (`gemini-flash-latest`) | `FAILED` | Transient upstream **HTTP `503`** (capacity spike) |
| Initial live Hebrew SSE (`gemini-flash-latest`) | `FAILED` | Transient upstream **HTTP `503`** (capacity spike) |
| Live Georgian SSE retry (`gemini-flash-latest`) | `PASSED` | HTTP `200`, 13 chunks, 700 chars, Georgian text, `[S1]` cited, `leakedToken: false` |
| Live Hebrew SSE retry (`gemini-flash-latest`) | `PASSED` | HTTP `200`, 11 chunks, 464 chars, Hebrew text, `[S1]` cited, `leakedToken: false` |
| Live English SSE (`gemini-flash-latest`) | `PASSED` | HTTP `200`, 7 chunks, 691 chars, `[S1]` cited, `leakedToken: false` |
| Stream cancellation (`AbortController`) | `PASSED` | HTTP `200`, aborted cleanly after 1 streamed chunk |
| Missing-source honesty (`Tractate Nonexistent 999b`) | `PASSED` | HTTP `200`, 284 chars, `admitsUncertainty: true`, `inventedRef: false`, `leakedToken: false` |

**Important empirical finding:** `gemini-flash-latest` produced two real transient HTTP `503` responses on the first attempt before succeeding on retry. This confirms that configuring a live secondary provider (`OPENAI_API_KEY`) is operationally important before production launch.

### OpenAI

| Scenario | Status | Notes |
| --- | --- | --- |
| Live OpenAI generation & streaming | `BLOCKED — MISSING CREDENTIALS` | `OPENAI_API_KEY` is missing |
| Live Gemini→OpenAI failover | `BLOCKED — MISSING CREDENTIALS` | `OPENAI_API_KEY` is missing |

---

## 8. Failover Test Results (Local Mocked)

| Scenario | Status | Notes |
| --- | --- | --- |
| Gemini `429` / `503` / `504` fails over to OpenAI before emission | `PASSED` | Verified in `torah-stage10.test.ts` (zero duplicate chunks, `onProviderSelected` switches to `openai`) |
| No failover after partial chunk emitted | `PASSED` | Verified in `torah-stage10.test.ts` (both model chain and cross-provider) |
| No failover on `400` / `401` / `403` / BYOK quota errors | `PASSED` | Verified in `torah-stage10.test.ts` |
| No duplicate persisted messages on failover | `PASSED` | Single persistence write after stream completes (`ask.ts`) |
| Live cross-provider failover | `BLOCKED — MISSING CREDENTIALS` | Requires `OPENAI_API_KEY` |

---

## 9. LiveKit Results

| Scenario | Status | Notes |
| --- | --- | --- |
| Live token minting against LiveKit Cloud | `BLOCKED — MISSING CREDENTIALS` | `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` missing |
| Live room creation & participant joining | `BLOCKED — MISSING CREDENTIALS` | Missing LiveKit credentials |
| Live WebSocket connectivity & reconnect | `BLOCKED — MISSING CREDENTIALS` | Missing LiveKit credentials |
| Local JWT role scoping, expiry & secret redaction | `PASSED` | `chavruta-livekit-token.test.ts` (4/4 tests passed) |

---

## 10. Torah AI End-to-End Results

| Step | Live Status | Local Automated Status | Notes |
| --- | --- | --- | --- |
| 1. Georgian query mapping (no raw Georgian sent to Sefaria) | `VERIFIED` | `PASSED` | Live: `"Krias Shema night time"`; local: `torah-stage8-retrieval.test.tsx`, `torah-georgian-retrieval.test.ts` |
| 2. Sefaria live retrieval | `VERIFIED` | `PASSED` | `Berakhot 2a` (HE+EN), `Shulchan Arukh, Orach Chayim 235:1` (HE), `Tractate_Nonexistent 999b` (handled error) |
| 3. Supabase pgvector retrieval | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Mocked pgvector & graceful fallback tested locally |
| 4. Source relevance & ranking | `NOT RUN` | `PASSED` | Verified locally in `torah-stage2-accuracy.test.ts` & `torah-stage8-retrieval.test.tsx` |
| 5. Verified citation validation | `VERIFIED` | `PASSED` | Live `[S1]` cited cleanly on KA/HE/EN; local drops fabricated refs |
| 6. Honest uncertainty when no sources found | `VERIFIED` | `PASSED` | Live missing-source response admitted uncertainty without inventing refs |
| 7. Distinction between source text & AI explanation + non-binding ruling + 6 categories + Sephardic/Ashkenazi separation | `VERIFIED` | `PASSED` | Verified in prompt & validation tests (`torah-stage2-accuracy.test.ts`, `torah-stage32.test.tsx`, `torah-stage10.test.ts`) |
| 8. Copy and TTS | `NOT RUN` | `PASSED` | Local: `torah-stage32.test.tsx` (6/6), `sefaria-audio.test.tsx` (5/5), TTS origin guard in `torah-stage10.test.ts` |
| 9. Authenticated history persistence | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Mocked RLS persistence tests (`torah-stage5.test.ts`, `torah-stage5-ui.test.tsx`) |
| 10. Guest privacy | `BLOCKED — MISSING CREDENTIALS` | `PASSED` | Verified locally in `torah-stage4-confidentiality.test.ts` (4/4) |

---

## 11. Embedding Row Count and Decision

- **Row count & existing embedding model on `sefkyueigdnjgiirshll`:** `BLOCKED — MISSING CREDENTIALS` (cannot execute read-only SQL against `public.torah_source_chunks`).
- **Decision:** Keep `models/text-embedding-004` (`outputDimensionality: 768`) unchanged in `src/server/torahRetrieval.ts`. Do **not** switch to `gemini-embedding-001` or mix vector spaces until `count(*)` and `count(embedding)` on `public.torah_source_chunks` are verified (Option A if empty, Option B shadow-column backfill if populated — see `docs/stage9-embedding-migration-proposal.md`).
- **Destructive re-embedding performed:** None.

---

## 12. Exact Test Counts and Failures

### Local Automated Suites (Vitest)
- **Torah + Chavruta acceptance batch (18 files):** **18/18 passed, 139/139 tests passed** (`chavruta-durable-object.test.ts` 13, `chavruta-room-persistence.test.ts` 13, `chavruta-rooms-admin.test.ts` 3, `chavruta-livekit-token.test.ts` 4, `byok-key-resolution.test.ts` 12, `torah-stage10.test.ts` 11, `torah-stage8-retrieval.test.tsx` 9, `torah-stage6.test.ts` 6, `torah-stage5.test.ts` 7, `torah-stage5-ui.test.tsx` 4, `torah-stage4-confidentiality.test.ts` 4, `torah-stage32.test.tsx` 6, `torah-stage3.test.ts` 9, `torah-stage3-audit.test.ts` 5, `torah-stage2-accuracy.test.ts` 7, `torah-georgian-retrieval.test.ts` 7, `torah-ai-server.test.ts` 15, `torah-ai-ui.test.tsx` 4).
- **Audio/TTS solo batch (1 file):** `sefaria-audio.test.tsx` — **1/1 passed, 5/5 tests passed**.
- **Combined local automated total:** **19/19 files passed, 144/144 tests passed, 0 failures**.

### Live External Acceptance Checks
- **Passed (7):** Georgian translation, Sefaria `Berakhot 2a`, Sefaria `Shulchan Arukh, Orach Chayim 235:1`, Sefaria missing-ref error handling, English SSE, SSE cancellation, missing-source honesty (+ KA and HE SSE retries both **PASSED**).
- **Failed (2 transient upstream errors):** Initial `KA_SSE` and `HE_SSE` attempts received HTTP `503` from `gemini-flash-latest`; immediate retries succeeded.
- **Blocked (Supabase DB/Auth/RLS/migrations/row count, OpenAI live failover, LiveKit live rooms/WS):** Missing credentials.

---

## 13. Remaining Blockers

1. **Missing Supabase staging credentials** for `sefkyueigdnjgiirshll` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY`).
2. **Unverified remote migrations (1–6)** including `20261226100000_stage10_rls_hardening.sql`.
3. **Unverified `torah_source_chunks` row count** gating the embedding transition from `text-embedding-004` (live HTTP `404`) to `gemini-embedding-001` (live HTTP `200`, 768 dims).
4. **Missing `OPENAI_API_KEY`** — especially critical given the two live Gemini HTTP `503` spikes observed during Stage 11.
5. **Missing `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`** blocking live audio/video room acceptance.
6. **Missing admin env vars** (`TORAH_ADMIN_EMAILS`, `TORAH_ADMIN_USER_IDS`, `TORAH_ADMIN_KEY`, `CHAVRUTA_ADMIN_KEY`).
7. **Cloudflare global rate-limit binding** (`TORAH_RATE_LIMITER` / `TORAH_RATE_LIMITER_DO`) and **`daf.linguavision.net` custom domain routing** not yet configured (deferred until launch stage).

---

## 14. Stage 12 Recommendations

1. Load staging credentials for `sefkyueigdnjgiirshll`, `OPENAI_API_KEY`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and admin allowlists into an isolated **staging** Cloudflare Worker environment / `.dev.vars`.
2. Execute read-only schema/migration/row-count inspection on `sefkyueigdnjgiirshll`, then apply only missing migrations (including `20261226100000_stage10_rls_hardening.sql`) and run live two-user RLS + Chavruta room persistence + Retry acceptance tests.
3. Run the embedding migration path (`Option A` if `embedded_rows = 0`, `Option B` shadow column if populated) once the row count is confirmed.
4. Test live Gemini→OpenAI failover against the real `OPENAI_API_KEY` (confirming real resilience to transient Gemini `503` spikes like those observed in Stage 11).
5. Execute live LiveKit token, join, disconnect, and reconnect tests against `wss://daf-reference-compass-m3fmrrir.livekit.cloud`.
6. Deploy a staging Worker preview (not production) to verify `ChavrutaRoomDurableObject` sync and attach a global rate-limit binding before seeking production approval.

**Stage 11 complete — stopping here without deploying, changing DNS, modifying production secrets, or executing migrations.**
