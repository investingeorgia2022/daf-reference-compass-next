# Stage 11.8.3 — Georgian Sefaria Retrieval Fix Report

- **Date:** 2026-12-26
- **Files Changed:**
  - `src/server/torahRetrieval.ts`
  - `src/test/torah-stage11-8-3-sefaria-retrieval-fix.test.ts`

---

## 1. Root Causes Fixed (Evidence-Based)

Based on `docs/stage11.8.2-sefaria-georgian-retrieval-investigation.md` and live Sefaria API probes:

1. **Multilingual reference parsing (`normalizeMultilingualRefs` + `extractCandidateRefs`):**
   - Added canonical Georgian and Hebrew tractate & Tanakh book dictionaries (with optional Georgian case suffixes like `შაბათი` / `შაბათ` / `შაბათის` and `დაბადება` / `ბერეშით`).
   - Added bounded Hebrew gematria numeral conversion (`convertHebrewNumeral`) supporting `משנה שבת ב:א`, `משנה שבת ב׳ א׳`, `בראשית א:א`, etc.
   - Added bare English/normalized tractate `chapter:mishnah` recognition (e.g., `Shabbat 2:1`, `შაბათი 2:1`, `שבת 2:1` → `Mishnah Shabbat 2:1`).
   - Tightened Hebrew lookahead so natural prose phrases (e.g., `מה הדין של הדלקת נרות שבת קודש?`, `שבת שלום`) and Georgian topic phrases (e.g., `რა არის შაბათის სანთლების ანთების მთავარი წესი?`) are **never** misparsed as citations.
   - Unknown tractates/references (e.g., `Atlantis 9:9`, `უცნობიტრაქტატი 2:1`) return `[]` — never guessed or fabricated.

2. **Preventing citation hijacking in `buildSefariaSearchQuery`:**
   - When `extractCandidateRefs(query)` finds an explicit canonical citation, `buildSefariaSearchQuery()` now returns that canonical citation directly instead of falling through to broad `matchGeorgianConceptQuery()` rules (which turned `Shabbat 2:1` into `Shabbat cooking shehiyah chazarah Orach Chayim 253`) or prepending `"Shulchan Arukh "` under `scope: "halacha"`.

3. **Splitting concatenated concept mappings (`splitConceptQuery` + `normalizeBareShulchanArukhRef`):**
   - Live Sefaria probes proved:
     - `POST /api/search-wrapper` for `"Orach Chayim 263 Shabbat candles"` returns **`hits = 0`**, while `"Shabbat candles"` alone returns **`hits = 5`**.
     - `GET /api/texts/Orach_Chayim_263` returns **`Could not find title in reference`**, while `GET /api/texts/Shulchan_Arukh,_Orach_Chayim_263:1` returns **`HTTP 200`** (`he: true, en: true`) and `GET /api/texts/Mishnah_Berurah_263` returns **`HTTP 200`** (`he: true, en: true`).
   - `matchGeorgianConceptQuery()` keeps its existing return value for backward compatibility.
   - In `retrieveVerifiedTorahSources()`, when no explicit ref is present in the raw query and a concept mapping matches, `splitConceptQuery()` splits it into:
     - **Direct canonical refs** (`Shulchan Arukh, Orach Chayim 263:1` + paired Ashkenazi `Mishnah Berurah 263`) fetched via `/api/texts/`.
     - **Clean topic keywords** (`Shabbat candles`) sent to `/api/search-wrapper`.

4. **Bounded transient retry (`runDirectRefWithRetry`):**
   - Retries a direct Sefaria lookup **at most once**, and **only** on transient `sefaria_lookup_timeout` or `sefaria_lookup_error`.
   - Never retries hard misses (`no_matching_sefaria_source` / `source_not_found`).

---

## 2. Integrity & Attribution Guarantees Preserved

- **No fabricated sources or text:** Empty Sefaria hits (`textHe` and `textEn` both blank) are strictly rejected.
- **Fail-closed verification preserved:** `verificationStatus: "insufficient"` with `citations: []` when no verified sources are retrieved. Citation validation policy (`src/server/torahCitationValidator.ts`) was **not** modified or weakened.
- **Sephardic / Ashkenazi attribution preserved:** Live Georgian Shabbat candles query retrieves both `Shulchan Arukh, Orach Chayim 263:1 (sephardic)` (Mechaber) and `Mishnah Berurah 263 (ashkenazi)`.

---

## 3. Verification Results

All checks executed sequentially (`NO_GIT_REPO_IN_CONTAINER`):

| Check | Result | Details |
| --- | --- | --- |
| **Vitest (6 targeted files)** | **PASS** | **`6 passed (6)`, `52 passed (52)` in `5.09s`** (`torah-stage11-8-3-sefaria-retrieval-fix.test.ts` [8], `torah-georgian-retrieval.test.ts` [7], `torah-stage8-retrieval.test.tsx` [9], `torah-stage11-8-2-admin-diagnostics-modal.test.tsx` [6], `torah-stage2-accuracy.test.ts` [7], `torah-ai-server.test.ts` [15]). |
| **Live Preview `GET /api/torah/sources`** | **PASS** | `Shabbat 2:1` (`3`), `შაბათი 2:1` (`3`), `משנה שבת ב:א` (`3`), `Genesis 1:1` (`5`), `დაბადება 1:1` (`5`), Georgian Shabbat candles (`6`, incl. `Shulchan Arukh, Orach Chayim 263:1` + `Mishnah Berurah 263`), `Atlantis 9:9` (`0`). |
| **ESLint (`--rule "prettier/prettier: off"`)** | **PASS** | Exit code `0`, zero errors/warnings on `src/server/torahRetrieval.ts` and `src/test/torah-stage11-8-3-sefaria-retrieval-fix.test.ts`. |
| **Scoped TypeScript (`tsc --noEmit --skipLibCheck`)** | **PASS** | `SCOPED_TSC_CLEAN`. |
| **Full Build (`npx vite build`)** | **PASS** | Exit code `0`: client (`5.45s`), SW (`69ms`), SSR (`2.10s`), Nitro `cloudflare-module` (`1.84s`), `worker-entry.mjs` generated. |
| **Signed-in Preview Browser Verification** | **BLOCKED** | See `docs/stage11.8.3-live-preview-verification-report.md`. |

---

## 4. Remaining Follow-Up Notes (Out of Scope for Stage 11.8.3)

- `torah_source_chunks` in Production Supabase (`sefkyueigdnjgiirshll`) currently has `0` rows (unseeded); vector search remains honestly empty until corpus ingestion is executed.
- Confirm active Gemini embedding model availability (`models/text-embedding-004` in `defaultEmbedQuery()`) before seeding `torah_source_chunks`.
- Profile Gemini `/api/torah/ask` upstream latency (~54s in Stage 11.8.1) separately.
