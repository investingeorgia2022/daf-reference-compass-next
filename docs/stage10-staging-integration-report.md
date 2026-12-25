# Stage 10 — Staging Integration & Production Blockers Resolution Report

**Repository:** `daf-reference-compass-next`  
**Target Domain:** `https://daf.linguavision.net/`  
**Deployment Target:** Cloudflare Workers + Durable Objects (`wrangler.jsonc`)  
**Expected Supabase Project:** `sefkyueigdnjgiirshll` (`https://sefkyueigdnjgiirshll.supabase.co`)

No production deployment, DNS change, secret modification, remote database migration, or destructive data operation was performed. `src/server/torahRetrieval.ts` was left **100% unmodified**.

---

## 1. Files Modified and Created

### Modified
- `src/server/torahAiAuth.ts` — Added Cloudflare-compatible global rate-limiter adapter (`checkTorahGlobalRateLimit`) supporting `TORAH_RATE_LIMITER`, `TORAH_RATE_LIMITER_DO`, and honest `isolate_memory` fallback; added optional `email` to `VerifiedTorahUser` populated directly from `verifyTorahBearerUser`'s existing Auth lookup.
- `src/server/torahPlatformConfig.ts` — Updated `verifyTorahAdmin` to reuse `verified.user.email` instead of calling `supabase.auth.getUser(token)` a second time (retaining a fallback only when a mocked caller leaves `email` as `undefined`).
- `src/server/torahAiStream.ts` — Added `isRetryableProviderFailure`, pre-emission runtime failover in `streamTorahAiResponse` (primary → enabled `fallbackProvider` on HTTP `429`/`503`/`504`, `rate_limited`, `provider_timeout`, `empty_response`), `onProviderSelected` callback, and hoisted `emittedAny` outside the `try` block in `streamFromGemini` so mid-stream disconnects throw cleanly without splicing duplicate model output or raising a `ReferenceError`.
- `src/routes/api/torah/ask.ts` — Wired `checkTorahGlobalRateLimit` for both `reveal_teacher_answer` and question submission; resolved an enabled `runtimeFallbackProvider` for `auto` system-key requests; tracked `activeProvider` and `selectedModel` so validated answers, persisted messages, and usage events record the exact provider that served the reply.
- `src/routes/api/talmud/tts.ts` — Enforced `isAllowedRequestOrigin(request, requestEnv)` on **all** `POST /api/talmud/tts` requests (both BYOK and system-key paths), while still allowing approved origins and non-browser/server-side calls with no `Origin` header.

### Created
- `supabase/migrations/20261226100000_stage10_rls_hardening.sql` — Additive migration tightening `torah_ai_messages` `UPDATE` (`using` + `with check`) and `DELETE` (`using`) RLS policies to enforce `torah_ai_sessions` ownership. **Not applied remotely.**
- `src/test/torah-stage10.test.ts` — 11 regression tests covering embedding compatibility, Gemini→OpenAI runtime failover, global rate limiting, TTS origin guard, RLS migration assertions, admin auth deduplication, and non-binding Torah AI guardrails.
- `docs/stage10-staging-integration-report.md` — This report.

*(Unchanged by design: `src/server/torahRetrieval.ts`, `ChavrutaActionRail`, and `wrangler.jsonc`.)*

---

## 2. Supabase Connection Status

**Status:** `BLOCKED — MISSING CREDENTIALS`

Environment variables checked in the staging/sandbox runtime (names only — no values printed):

| Variable | Status |
| --- | --- |
| `SUPABASE_URL` | UNSET |
| `SUPABASE_STAGING_URL` | UNSET |
| `SUPABASE_SERVICE_ROLE_KEY` | UNSET |
| `SUPABASE_PUBLISHABLE_KEY` | UNSET |
| `SUPABASE_ANON_KEY` | UNSET |
| `VITE_SUPABASE_URL` | UNSET |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | UNSET |
| `VITE_SUPABASE_ANON_KEY` | UNSET |

Because no Supabase credentials are configured in this runtime:
- Live project-ID/key matching verification could not be executed.
- Live `/api/talmud/rooms` verification against `sefkyueigdnjgiirshll` was **not** run.
- Live Chavruta lobby Retry button against a live Supabase endpoint was **not** run (verified only via prior unit tests in `chavruta-room-persistence.test.ts`).
- Live authenticated vs unauthenticated DB persistence tests were **not** run.
- `wrangler.jsonc` and `supabase/config.toml` remain aligned to `sefkyueigdnjgiirshll`.

---

## 3. Embedding Model Decision and Evidence

**Status:** `IMPLEMENTED — NOT LIVE-VERIFIED` (safe non-destructive hold)

- Inspected `docs/stage9-embedding-migration-proposal.md`.
- Confirmed `src/server/torahRetrieval.ts` retains `models/text-embedding-004:embedContent` with `outputDimensionality: 768` and rejects non-768 vectors.
- Confirmed `supabase/migrations/20261223120000_create_torah_ai_rabbi.sql` defines `vector(768)` on both `torah_source_chunks.embedding` and `match_torah_sources`.
- **Decision:** Because staging Supabase access is unavailable, the row count and source embedding model in `public.torah_source_chunks` **cannot** be verified. Per Stage 10 safety rules, the active query embedding model was **not** switched, and no vector spaces were mixed.
- **Automated coverage (`torah-stage10.test.ts`):** Verified model configuration alignment, rejection of mismatched dimensions (512-dim rejected, 768-dim accepted), missing `geminiApiKey` graceful fallback to Sefaria, and HTTP `404` graceful fallback to Sefaria without errors or leaked tokens.

---

## 4. Gemini Verification Results

**Status:** `VERIFIED`

Live read-only checks executed with sandbox `GEMINI_API_KEY` (no secrets printed):
- Georgian → English Sefaria search translation (`gemini-flash-lite-latest`): **HTTP 200**, returned `"Kriat Shema evening time"` (`HAS_GEORGIAN: false`).
- Live Sefaria text verification (`Berakhot.2a`): **HTTP 200**, `REF: Berakhot 2a`, `HAS_HE: true`, `HAS_EN: true`.
- Live Gemini SSE streaming (`gemini-flash-latest`): **HTTP 200**, returned Georgian prose (`HAS_GEORGIAN: true`, `LEAKED_INTERNAL: false`, 48 chars under the 512-token smoke-test budget; production uses `maxOutputTokens: 2800`).

*(Note: Stage 9 previously confirmed `text-embedding-004` returns HTTP 404 and `gemini-embedding-001` returns HTTP 200 with 768 dims on `v1beta`.)*

---

## 5. OpenAI Verification Results

**Status:** `BLOCKED — MISSING CREDENTIALS`

- `OPENAI_API_KEY` is **UNSET** in this runtime.
- OpenAI live streaming and live Gemini→OpenAI failover were **not** live-tested.

---

## 6. Runtime Failover Test Results

**Status:** `IMPLEMENTED — NOT LIVE-VERIFIED` (unit-tested with mocked upstream streams; live OpenAI key absent)

- `isRetryableProviderFailure` classifies HTTP `429`, `503`, `504`, `rate_limited`, `provider_timeout`, and `empty_response` as retryable; rejects `400`, `401`, `403`, `invalid_key`, `byok_invalid_key`, and `byok_quota_exceeded`.
- `streamTorahAiResponse` fails over from Gemini to OpenAI on HTTP `429`, `503`, and `504` **only before any chunk has been emitted**, with zero duplicate chunks, and updates `activeProvider`/`selectedModel` via `onProviderSelected`.
- Confirmed **no** failover occurs after a partial chunk has already been emitted (prevents spliced/duplicate answers).
- Confirmed `streamFromGemini` also stops immediately if a stream drops after emitting text (caught and fixed the `emittedAny` scoping defect discovered by scoped TypeScript check).
- Confirmed **no** failover occurs for user-supplied BYOK keys or `401` auth errors.
- Confirmed `ask.ts` honors `platformSettings.fallbackProvider` and `geminiEnabled`/`openaiEnabled` flags.

---

## 7. Rate-Limiting Implementation and Limitations

**Status:** `IMPLEMENTED — NOT LIVE-VERIFIED`

- Added `checkTorahGlobalRateLimit` in `src/server/torahAiAuth.ts` and wired it into `POST /api/torah/ask` (both `reveal_teacher_answer` and question requests), preserving per-user (`30/min`) and guest (`12/min`) limits plus `429` + `Retry-After`.
- Binding priority:
  1. `TORAH_RATE_LIMITER` (Cloudflare Workers Rate Limiting binding → `scope: 'cloudflare_ratelimit'`).
  2. `TORAH_RATE_LIMITER_DO` (Dedicated Durable Object namespace → `scope: 'durable_object'`).
  3. Isolate-local sliding window (`checkTorahRateLimit` → `scope: 'isolate_memory'`).
- **Limitation:** `wrangler.jsonc` was **not** modified during Stage 10, so no Cloudflare rate-limiter or dedicated rate-limit DO binding is attached yet. Until bound in staging/production, runtime enforcement honestly reports `scope: 'isolate_memory'`.
- Verified concurrent bursts (`Promise.all` of 10 simultaneous calls with cap 3 → exactly 3 allowed, 7 blocked), Cloudflare binding delegation, and Durable Object delegation in `torah-stage10.test.ts`.

---

## 8. TTS Origin Protection Results

**Status:** `VERIFIED`

- `POST /api/talmud/tts` now validates `isAllowedRequestOrigin(request, requestEnv)` for **both** system-key and BYOK requests before resolving keys or running synthesis.
- Verified in `torah-stage10.test.ts`:
  - Disallowed `Origin: https://evil.example` without BYOK header → **HTTP 403** (`origin_forbidden`).
  - Disallowed `Origin: https://evil.example` with BYOK header → **HTTP 403** (`origin_forbidden`).
  - Approved `Origin: https://daf.linguavision.net` → passes origin guard (returns `400` on empty text).
  - Non-browser / server-side call with no `Origin` header → passes origin guard (returns `400` on empty text).

---

## 9. RLS Hardening Changes and Migration Status

**Status:** `IMPLEMENTED — NOT LIVE-VERIFIED`

- Created `supabase/migrations/20261226100000_stage10_rls_hardening.sql` (additive, **not applied remotely**):
  - Drops and recreates `"Users update own torah messages"` with both `using` and `with check` verifying `auth.uid() = user_id` **and** `exists (select 1 from public.torah_ai_sessions s where s.id = session_id and s.user_id = auth.uid())`, preventing updates against another user's session or reassigning `session_id` to another user's session.
  - Drops and recreates `"Users delete own torah messages"` with the same session-ownership check.
- `verifyTorahAdmin` redundant `supabase.auth.getUser(token)` call eliminated when `verifyTorahBearerUser` returns `email` (verified `authGetUserCalls === 1` in `torah-stage10.test.ts`).
- Live Postgres RLS execution testing remains blocked on Supabase credentials.

---

## 10. Test Results (Exact Counts)

| Suite / Check | Status | Exact Result |
| --- | --- | --- |
| ESLint (`--rule 'prettier/prettier: off'`) on all Stage 10 modified/created files | **VERIFIED** | 0 errors, 0 warnings |
| Torah + Chavruta Vitest regression run (16 files) | **VERIFIED** | **16/16 files passed, 131/131 tests passed** |
| Post-fix re-run (`torah-stage10.test.ts`, `torah-ai-server.test.ts`) after `emittedAny` hoist | **VERIFIED** | **2/2 files passed, 26/26 tests passed** |
| Live Gemini + Sefaria smoke test | **VERIFIED** | Translate HTTP 200 (0 Georgian chars), Sefaria HTTP 200 (`Berakhot 2a`), Gemini SSE HTTP 200 (0 leaked internal tokens) |
| Live OpenAI failover test | **BLOCKED — MISSING CREDENTIALS** | `OPENAI_API_KEY` unset |
| Live Supabase DB / RLS / `/api/talmud/rooms` | **BLOCKED — MISSING CREDENTIALS** | Supabase env vars unset |
| Live LiveKit token & media verification | **BLOCKED — MISSING CREDENTIALS** | `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` unset |

Full 16-file Vitest breakdown (`131 passed`): `chavruta-durable-object.test.ts` (13), `chavruta-room-persistence.test.ts` (13), `chavruta-rooms-admin.test.ts` (3), `chavruta-livekit-token.test.ts` (4), `byok-key-resolution.test.ts` (12), `torah-stage10.test.ts` (11), `torah-stage8-retrieval.test.tsx` (9), `torah-stage6.test.ts` (6), `torah-stage5.test.ts` (7), `torah-stage4-confidentiality.test.ts` (4), `torah-stage32.test.tsx` (6), `torah-stage3.test.ts` (9), `torah-stage3-audit.test.ts` (5), `torah-stage2-accuracy.test.ts` (7), `torah-georgian-retrieval.test.ts` (7), `torah-ai-server.test.ts` (15).

---

## 11. Build and TypeScript Results

- **Production build (`npx vite build`):** **VERIFIED — Exit 0**. Generated client bundle, SSR bundle, Nitro `cloudflare-module` worker, PWA service worker, `.output/server/wrangler.json`, `.wrangler/deploy/config.json`, and `worker-entry.mjs` exporting `ChavrutaRoomDurableObject`.
- **Scoped TypeScript check (`npx tsc --noEmit --skipLibCheck` filtered to Stage 10 files):** **VERIFIED — `ZERO_STAGE10_TS_ERRORS`**. Caught and fixed `src/server/torahAiStream.ts(414,11): TS2304 Cannot find name 'emittedAny'` and two mock type annotations in `src/test/torah-stage10.test.ts`.
- **Full-repo `tsc --noEmit --skipLibCheck`:** Exit 2 due to pre-existing strict/legacy errors outside Stage 10 (`musafRashiMatcher.ts`, older test fixtures, `vite.config.ts`). Not modified in Stage 10 to stay strictly within scope.

---

## 12. Remaining Blockers

1. **Missing staging/production secrets in runtime:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and admin allowlist/key variables.
2. **Unverified Supabase DB & migrations 1–6:** Migrations `20261221103000` through `20261226100000` have not yet been verified against `sefkyueigdnjgiirshll`.
3. **Embedding model cutover still gated on row count:** `text-embedding-004` returns HTTP 404 live; must inspect `public.torah_source_chunks` row count before choosing Option A or Option B (`docs/stage9-embedding-migration-proposal.md`).
4. **Cloudflare global rate-limit binding not yet attached:** Attach `TORAH_RATE_LIMITER` (or `TORAH_RATE_LIMITER_DO`) in `wrangler.jsonc` / Cloudflare Dashboard to move off `isolate_memory`.
5. **Custom domain DNS/routing (`daf.linguavision.net`):** Still commented out in `wrangler.jsonc` and unresolved externally (`ENOTFOUND`, per Stage 9).

---

## 13. Exact Next Steps for Stage 11

1. Provide staging credentials for `sefkyueigdnjgiirshll`, `OPENAI_API_KEY`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and admin allowlists in the staging environment / Cloudflare Worker secrets.
2. Run read-only SQL to inspect `public.torah_source_chunks` (`count(*)`, `count(embedding)`) and confirm which migrations 1–5 are already applied.
3. Apply any missing migrations in order, including `20261226100000_stage10_rls_hardening.sql`, on staging first; verify `/api/talmud/rooms`, Chavruta lobby Retry, authenticated vs guest history, and RLS isolation with two test users.
4. Execute Option A or Option B from `docs/stage9-embedding-migration-proposal.md` to transition cleanly from `text-embedding-004` to `gemini-embedding-001` (768 dims).
5. Run live Gemini→OpenAI failover test and LiveKit media/token smoke tests on staging.
6. Attach Cloudflare global rate-limiting binding (`TORAH_RATE_LIMITER` or `TORAH_RATE_LIMITER_DO`) and configure `daf.linguavision.net` custom domain routing when approved for launch.

**Stage 10 complete — stopping here without deploying, changing DNS, modifying production secrets, or running remote migrations.**
