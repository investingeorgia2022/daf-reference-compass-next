# Stage 11.8.5 — Performance Optimization Report

Date: `2026-12-26`  
Scope: `src/server/torahAiStream.ts`, `src/server/torahRetrieval.ts`, `src/test/torah-stage11-8-5-latency.test.ts`  
Unchanged: `src/server/geminiRouter.ts` (shared Talmud routes), `src/server/torahCitationValidator.ts` (verification policy), `src/routes/api/torah/ask.ts` (already fails closed on `provider_timeout`).

## 1. Root Cause Profiling (Before Any Code Changes)

Every phase was timed individually against the live Preview server (`http://127.0.0.1:3000`) and Gemini `v1beta`:

### Phase A — Sefaria Retrieval (`GET /api/torah/sources?scope=halacha&q=...`)
| Query | HTTP | Elapsed | Count |
| --- | ---: | ---: | ---: |
| `Shabbat 2:1` (EN) | `200` | `1,096 ms` | `3` |
| `משנה שבת ב:א` (HE) | `200` | `140 ms` | `3` |
| `შაბათი 2:1` (KA) | `200` | `141 ms` | `3` |
| Georgian Shabbat candles (KA) | `200` | `900 ms` | `6` |

**Conclusion:** Sefaria retrieval was **not** the 45–60s bottleneck.

### Phase B — Embedding Endpoint (`defaultEmbedQuery`)
- `POST .../models/text-embedding-004:embedContent` returned **HTTP `404`** in `84 ms` (`models/text-embedding-004 is not found for API version v1beta, or is not supported for embedContent`).
- Replacement candidate `POST .../models/gemini-embedding-001:embedContent` with `outputDimensionality: 768` returned **HTTP `200`** in **`288 ms`** with an exact **`768`-dimensional** vector.

### Phase C — Live `POST /api/torah/ask` Event-by-Event Profiling (Pre-Fix)
- `EN_SHABBAT_2_1`:
  - `tHeaders`: `469 ms`
  - **`firstDeltaMs`: `46,465 ms`**
  - `lastDeltaMs`: `47,066 ms`
  - `totalMs`: **`48,510 ms`**
  - Selected model: `gemini-flash-lite-latest` (`verificationStatus: "verified"`, `1` citation, `926` chars)

### Phase D — Direct Gemini Model Probe (Pre-Fix)
| Model | Result | `tHeaders` | `firstMs` | `totalMs` |
| --- | --- | ---: | ---: | ---: |
| `gemini-flash-latest` | **Aborted (hung past 12 s timeout)** | — | — | `> 12,005 ms` (and `> 45,000 ms` inside `streamFromGemini`) |
| `gemini-3.5-flash` | **Aborted (hung past 10 s timeout)** | — | — | `> 10,005 ms` |
| `gemini-2.5-flash` | **HTTP `404`** (retired for new users) | `64 ms` | — | — |
| `gemini-2.5-flash-lite` | **HTTP `404`** (retired for new users) | `53 ms` | — | — |
| **`gemini-flash-lite-latest` (EN)** | **HTTP `200`** | **`282 ms`** | **`284 ms`** | **`1,093 ms`** |
| **`gemini-flash-lite-latest` (HE)** | **HTTP `200`** | **`715 ms`** | **`715 ms`** | **`1,204 ms`** |
| **`gemini-flash-lite-latest` (KA)** | **HTTP `200`** | **`529 ms`** | **`530 ms`** | **`936 ms`** |
| `gemini-3.1-flash-lite` (EN) | HTTP `200` | `266 ms` | `267 ms` | `587 ms` |

### Root Causes Confirmed
1. **Primary bottleneck (~45 s wasted per request):** `streamFromGemini()` and `resolveTorahProvider()` called `modelChain(user, 'balanced')`, which puts `gemini-flash-latest` first. When `gemini-flash-latest` stalled before returning bytes, the single flat `STREAM_TIMEOUT_MS = 45_000` held the request open for **45 full seconds** before falling back to `gemini-flash-lite-latest` (which completed the entire answer in **2.0 s**).
2. **Mid-stream timeout bug (`HE_SHABBAT_2_1`):** That same flat `45_000 ms` wall-clock timer was never reset as chunks arrived. If a slow model began streaming Hebrew/Georgian text and crossed 45 s while still outputting, `controller.abort()` killed the active stream mid-flight with `provider_timeout` even after 22 chunks were already emitted.
3. **Georgian translation fallback overhead:** `translateTorahSearchQuery()` also defaulted to `provider.model` (`gemini-flash-latest`), risking a 3.5 s timeout on Georgian fallback queries.
4. **Repeated embedding 404 round-trip:** `defaultEmbedQuery()` re-called the retired `models/text-embedding-004` endpoint on every query despite deterministic HTTP `404`.

## 2. Minimal Evidence-Based Changes Implemented

1. **`src/server/torahAiStream.ts`**
   - Added `resolveTorahGeminiChain(user)` using `modelChain(user, 'lite')`: puts responsive `gemini-flash-lite-latest` first in `auto` mode (keeping `gemini-flash-latest` as fallback) while still honoring `user.fixedModel` in BYOK `fixed` mode. Shared `src/server/geminiRouter.ts` was left untouched so unrelated Talmud routes and `gemini-router.test.ts` remain unchanged.
   - Replaced the single flat `45_000 ms` timer with `createStreamDeadline()` enforcing three distinct deadlines (in both Gemini and OpenAI streams):
     - `FIRST_CHUNK_TIMEOUT_MS = 12_000`: aborts a stalled model quickly so fallback kicks in within 12 s instead of 45 s.
     - `STREAM_IDLE_TIMEOUT_MS = 20_000`: reset on **every** emitted text chunk, so healthy actively streaming Hebrew/Georgian responses are never cut off mid-stream.
     - `STREAM_MAX_DURATION_MS = 90_000`: hard ceiling preventing runaway streams.
   - Added optional `timeouts?: StreamTimeoutOptions` parameter on `streamTorahAiResponse()` for deterministic millisecond-scale unit testing.
   - Updated `translateTorahSearchQuery()` to prefer `gemini-flash-lite-latest` in Gemini `auto` mode (still honoring BYOK `fixedModel`).
2. **`src/server/torahRetrieval.ts`**
   - Added a 10-minute in-memory negative cache in `defaultEmbedQuery()` when the embedding endpoint returns HTTP `404` or `410` (plus `resetEmbeddingNegativeCacheForTest()`). Left the `models/text-embedding-004:embedContent` URL intact to preserve the Stage 10 contract test (`src/test/torah-stage10.test.ts`) until corpus migration is approved (see `docs/stage11.8.5-torah-corpus-ingestion-plan.md`).
3. **`src/routes/api/torah/ask.ts`** *(audited, unchanged)*
   - Confirmed fail-closed behavior: on `TorahProviderError` (`provider_timeout`), `validateAndBuildTorahAnswer()` and `event: sources` are never emitted; partial/interrupted streams are never labeled `verified`.

## 3. Before vs. After Verification

| Query | Before | After | Details |
| --- | ---: | ---: | --- |
| **EN `Shabbat 2:1`** (`POST /api/torah/ask`) | **`48.5 s`** *(pre-fix profile)* / `5.1 s` *(lucky Stage 11.8.4 run)* | **`4.48 s`** | `retrievalMs: 1,768 ms`, `firstDeltaMs: 2,827 ms`, `model: gemini-flash-lite-latest`, `verificationStatus: "verified"`, `citations: ["Mishnah Shabbat 2:1"]`, `1,018` chars |
| **HE `משנה שבת ב:א`** (`POST /api/torah/ask`) | **`45.4 s` TIMEOUT (`event: error`)** | **`6.14 s`** | `retrievalMs: 2,291 ms`, `firstDeltaMs: 3,296 ms`, `model: gemini-flash-lite-latest`, `verificationStatus: "verified"`, `citations: ["Mishnah Shabbat 2:1"]`, `758` chars |
| **KA Shabbat candles** *(direct benchmark)* | **`60.0 s`** (`POST /api/torah/ask` Stage 11.8.4) | **`3.90 s`** | Live Preview `POST /api/torah/ask` returned `429 quota_exceeded` (`enforcementScope: "supabase_shared"`, `reason: "daily_questions"`) after the EN + HE runs — confirming live Stage 6 shared quota enforcement is active. Measured end-to-end via live Preview `GET /api/torah/sources` (`1,232 ms`, 6 verified sources incl. `Shulchan Arukh, Orach Chayim 263:1` & `Mishnah Berurah 263`) + direct `gemini-flash-lite-latest` stream (`firstDeltaMs: 381 ms`, `genMs: 2,665 ms`, `28` chunks, `1,531` chars, `[S1]`, Sephardic & Ashkenazic attribution preserved). |

### Regression Tests Added
`src/test/torah-stage11-8-5-latency.test.ts` (8 tests):
- `auto` mode orders `gemini-flash-lite-latest` first; BYOK `fixed` mode honors `fixedModel`.
- Distinct `FIRST_CHUNK_TIMEOUT_MS < STREAM_IDLE_TIMEOUT_MS < STREAM_MAX_DURATION_MS` invariants.
- Hung primary model fails over to fallback model once `firstChunkMs` elapses.
- Actively streaming Hebrew/Georgian response completes even when total duration exceeds `firstChunkMs`.
- Mid-stream idle stall throws `TorahProviderError('provider_timeout', 504)` (never silently marks partial output `verified`).
- `translateTorahSearchQuery()` uses `gemini-flash-lite-latest` in `auto` mode.
- Georgian Shabbat candles citation validation preserves exact canonical refs plus separate Sephardic (`Shulchan Arukh, Orach Chayim 263:1`) and Ashkenazic (`Mishnah Berurah 263:1`) attribution.
- HTTP `404` embedding response is negative-cached so subsequent queries skip the wasted round-trip.

## 4. Residual Notes
- `KA` full `POST /api/torah/ask` round-trip was rate-limited by the live `supabase_shared` `daily_questions` quota after EN+HE verification; it should be spot-checked once the daily quota window resets (no quota policy was weakened or bypassed).
- Embedding model upgrade (`text-embedding-004` → `gemini-embedding-001` at `768` dims) is intentionally deferred to the approved corpus ingestion rollout documented in `docs/stage11.8.5-torah-corpus-ingestion-plan.md`.
