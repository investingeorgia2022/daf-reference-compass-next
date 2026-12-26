# Stage 11.8.2 — Sefaria & Georgian Retrieval Investigation (Read-Only)

**Status:** Investigation complete — **no changes made to `src/server/torahRetrieval.ts` or citation verification policy.**

## Context

During Stage 11.8.1 live verification against Production Supabase (`sefkyueigdnjgiirshll`), a Georgian query to `POST /api/torah/ask` (`"რა არის შაბათის სანთლების ანთების მთავარი წესი?"`) returned:
- `HTTP 200` in ~54s (exceeding a 45s timeout on attempt 1)
- Provider/model: `gemini` / `gemini-flash-lite-latest`
- `verificationStatus: "insufficient"`
- `citationCount: 0`

## Root Causes Verified (Code + Live Sefaria API Probes)

### 1. Concatenated Citation + Topic Query Returns 0 Hits
- Location: `src/server/torahRetrieval.ts:311` (`GEORGIAN_CONCEPT_MAPPINGS[0]`)
- Mapped query: `"Orach Chayim 263 Shabbat candles"`
- Live Sefaria `POST /api/search-wrapper`: **`HTTP 200`, `hits = 0`**
- Live comparison: plain `"Shabbat candles"` in Sefaria `POST /api/search-wrapper` returns **`HTTP 200`, `hits = 5`** (e.g., `Peninei Halakhah, Shabbat 4:1:1`, `Sefer HaMiddot, Peace 1`, `Peninei Halakhah, Shabbat 16:4:1`).
- Cause: Combining a citation title (`Orach Chayim 263`) and topic words (`Shabbat candles`) into a single full-text Sefaria search query produces zero matches instead of fetching the canonical ref via `/api/texts/` separately from keyword search.

### 2. `"Shabbat 2:1"` Misses Direct Ref Extraction and Hits Over-Broad Concept Mapping
- `extractCandidateRefs()` (`src/server/torahRetrieval.ts:201–215`) requires `"Mishnah "` prefix for Mishnah citations (matching `Mishnah Berakhot 1:1`, etc.) and `[ab]` suffixes for Bavli pages — bare `"Shabbat 2:1"` is not extracted as a ref.
- Because no ref is extracted, `buildSefariaSearchQuery()` invokes `matchGeorgianConceptQuery()` (`src/server/torahRetrieval.ts:574, 602`), which matches the broad Shabbat rule at line 348 (`"Shabbat cooking shehiyah chazarah Orach Chayim 253"`) → Sefaria `search-wrapper` returns **`hits = 0`**.
- Under `scope: "halacha"`, `buildSefariaSearchQuery()` (`src/server/torahRetrieval.ts:624`) also prepends `"Shulchan Arukh "`, turning `"Shabbat 2:1"` into `"Shulchan Arukh Shabbat 2:1"` → Sefaria `search-wrapper` returns **`hits = 0`**.
- Live direct Sefaria text lookups ALL succeed with `HTTP 200` and resolve to `Mishnah Shabbat 2:1`:
  - `/api/texts/Shabbat_2:1` → `HTTP 200`
  - `/api/texts/Shabbat.2.1` → `HTTP 200`
  - `/api/texts/Mishnah_Shabbat_2:1` → `HTTP 200`
- Plain `"Shabbat 2:1"` in Sefaria `search-wrapper` returns **`hits = 5`** (e.g., `Mishneh Torah, Sabbath 5:5`).

### 3. Empty Local Vector Corpus & Embedding Model Alignment
- In Production Supabase (`sefkyueigdnjgiirshll`), `torah_source_chunks` currently returns **`HTTP 200`, `0` rows** (unseeded).
- `defaultEmbedQuery()` (`src/server/torahRetrieval.ts:646–662`) targets `models/text-embedding-004` via the Gemini `v1beta` `embedContent` endpoint; verify model availability/deprecation status when planning corpus ingestion.

### 4. Latency Observation
- The Stage 11.8.1 live Georgian question took ~54s and fell back to `gemini-flash-lite-latest`, surpassing the 45s default request timeout on the first attempt. Retrieval retries/timeouts and fallback latency should be profiled separately.

## Answer Integrity Confirmation

Returning `verificationStatus: "insufficient"` with `citationCount: 0` when retrieval produces zero verified sources is the **correct fail-closed behavior**. Citation verification policy was not weakened or altered.

## Recommended Future Fix Plan (Not Applied in Stage 11.8.2)

1. Split `GEORGIAN_CONCEPT_MAPPINGS` entries into structured `{ refs: string[], keywords: string }` so canonical citations are fetched directly via `/api/texts/<ref>` and plain topic terms are sent to `/api/search-wrapper`.
2. Extend `extractCandidateRefs()` to recognize bare Mishnah tractate `chapter:mishnah` citations (e.g., `Shabbat 2:1`) and avoid triggering broad concept mappings when a citation is already present.
3. Avoid blindly prepending `"Shulchan Arukh "` when a query already contains a citation pattern or specific tractate/siman.
4. Confirm active Gemini embedding model support before seeding `torah_source_chunks`.
5. Keep strict fail-closed verification unchanged: zero verified sources must always yield `verificationStatus: "insufficient"`.
