# Stage 11.8.5 — Local Torah Source Corpus Ingestion Plan

Date: `2026-12-26`  
Status: **Design & Readiness Plan Only — NO bulk production ingestion performed.**

## 1. Current Corpus State (Verified Read-Only)
- Production table `public.torah_source_chunks` exists on Supabase project `sefkyueigdnjgiirshll` with **`0` rows** (confirmed in Stage 11.8.1 via PostgREST `200`, empty array).
- Schema (`supabase/migrations/20261223120000_create_torah_ai_rabbi.sql`):
  - Unique key: `canonical_ref text not null unique`
  - Allowed `corpus`: `'torah' | 'talmud' | 'halacha' | 'rishonim' | 'acharonim' | 'kabbalah' | 'sefaria'`
  - Allowed `tradition`: `'sephardic' | 'ashkenazi' | 'general'`
  - Allowed `ruling_kind`: `'din' | 'minhag' | 'segulah' | 'practice' | 'aggadah' | 'commentary'`
  - Text columns: `he_text`, `en_text`, `ka_text` (plus generated `tsv` `tsvector` with `'simple'` dictionary + GIN index)
  - Vector column: `embedding vector(768)` with partial HNSW cosine index (`where embedding is not null and verified = true`)
  - RPC: `public.match_torah_sources(query_text text, query_embedding vector(768), corpus_filter text, match_count integer)`
  - RLS: `anon` and `authenticated` may `SELECT` only rows where `verified = true`; writes are restricted to `service_role`.
- **Consequence today:** Every Torah AI query currently skips vector matches (`0` rows) and falls back to live Sefaria retrieval (`src/server/torahRetrieval.ts`), which is accurate and verified but introduces external API dependency and `140 ms – 1.8 s` per-query retrieval latency.

## 2. Target Collections (Phased Rollout)

Start with a small, high-signal, verified core before expanding:

| Phase | Collection | Sefaria Source Scope | Target `corpus` | Default `tradition` |
| --- | --- | --- | --- | --- |
| **Phase 1 (Seed)** | Chumash (Torah) | Genesis–Deuteronomy (pasuk/parasha chunks) | `torah` | `general` |
| **Phase 1 (Seed)** | Shulchan Arukh, Orach Chayim | Core daily/Shabbat/Yom Tov simanim (e.g., 1–344, 429–697) | `halacha` | `sephardic` |
| **Phase 1 (Seed)** | Rema glosses & Mishnah Berurah | Paired with Shulchan Arukh Orach Chayim simanim | `halacha` / `acharonim` | `ashkenazi` |
| **Phase 2** | Mishnah (6 Sedarim) | Individual mishnayot (e.g. `Mishnah Shabbat 2:1`) | `talmud` | `general` |
| **Phase 2** | Rambam Mishneh Torah | Hilchot Shabbat, Tefillah, Deot, Teshuvah, etc. | `halacha` | `general` |
| **Phase 3** | Talmud Bavli (core tractates) | Daf/amud segments with clean Sefaria refs (`Shabbat 21b`) | `talmud` | `general` |
| **Phase 4** | Rishonim, major Acharonim, Responsa & Kabbalah | Rashi, Tosafot, Beit Yosef, Tur, Tanya, Zohar (public-domain/permitted editions only) | `rishonim` / `acharonim` / `kabbalah` | per work |

## 3. Source Provenance & Licensing
- Only ingest **verified public-domain or Sefaria-licensed texts** (`CC0` / `CC-BY` / `PD`) fetched from the official Sefaria API or official Sefaria-Export repository.
- Respect `license` field in Sefaria API metadata — **exclude** copyrighted modern translations or proprietary commentaries lacking redistribution rights.
- Record for every chunk (in an additive `source_meta jsonb` or companion ingestion log table in a future migration):
  - `source_url` (exact Sefaria link, e.g., `https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.263.1`)
  - `sefaria_version_title` + `sefaria_license`
  - `ingested_at` timestamp + `content_sha256` hash
  - `embedding_model` (e.g. `'gemini-embedding-001'`) + `embedding_dim` (`768`) + `pipeline_version`

## 4. Reference Normalization Rules
- Reuse the exact canonical reference rules already tested in `src/server/torahRetrieval.ts` and `src/server/torahCitationValidator.ts`:
  - `canonical_ref`: Sefaria canonical English key (e.g., `Mishnah Shabbat 2:1`, `Shulchan Arukh, Orach Chayim 263:1`, `Mishnah Berurah 263:1`).
  - `he_ref`: exact Sefaria Hebrew ref (`משנה שבת ב׳:א׳`).
  - Populate structured locator columns (`book`, `chapter`, `daf`, `siman`, `seif`, `author`) deterministically from the Sefaria index schema — **never** by LLM guessing.
  - Keep `tradition` accurate (`sephardic` for Mechaber/Shulchan Arukh/Beit Yosef, `ashkenazi` for Rema/Mishnah Berurah/Aruch HaShulchan, `general` for Tanakh/Mishnah/Bavli/Rambam).

## 5. Multilingual Text Fields (`he_text`, `en_text`, `ka_text`)
- **`he_text`**: Strip HTML tags/footnotes cleanly while preserving Hebrew letters and punctuation; optionally strip cantillation marks (ta'amim) for indexing while keeping readable text.
- **`en_text`**: Store only verified Sefaria English editions with clean licensing; keep `NULL` if unavailable (never fabricate English text with an LLM into `en_text`!).
- **`ka_text`**: Keep **`NULL`** until human-reviewed/verified Georgian translations are supplied. **Never** populate `ka_text` with unverified machine translations as if they were primary source text (matches repository grounding policy: source texts remain strictly separated from generated translations).
- Cross-language retrieval works via multilingual semantic embeddings (`gemini-embedding-001` embeds Georgian, Hebrew, and English into a shared space!) + Georgian concept/ref normalization already implemented in `torahRetrieval.ts`.

## 6. Chunking Strategy
- **Unit of retrieval = atomic halachic/textual unit** (preserves exact citations without cutting mid-ruling):
  - Tanakh: 1–3 verses (primary key on exact verse or verse range).
  - Mishnah / Shulchan Arukh / Mishnah Berurah / Rambam: 1 mishnah / 1 se'if / 1 se'if katan / 1 halachah.
  - Talmud Bavli: 1 segment or ~800–1,400 character overlapping window per amud (anchored to exact `Tractate Daf:segment`).
- Hard ceiling: `<= 2,400` chars per text field to stay aligned with `buildSourcesContextBlock()` prompt budgets in `src/server/torahAiStream.ts`.
- Never split a Rema gloss away from its corresponding Mechaber `siman:seif` metadata; store both as linked atomic rows so Sephardic and Ashkenazic attribution stays explicit.

## 7. Embedding Model Compatibility & Migration Requirement (CRITICAL)
Verified live against Gemini `v1beta` during Stage 11.8.5 (consistent with `docs/stage9-embedding-migration-proposal.md`):

| Model | Live `v1beta` Status | Default Dim | `outputDimensionality: 768` | Compatible with `vector(768)`? |
| --- | --- | ---: | --- | --- |
| `models/text-embedding-004` *(currently referenced in `torahRetrieval.ts`)* | **HTTP `404` NOT_FOUND** | — | — | **NO — retired on `v1beta`** |
| **`models/gemini-embedding-001`** | **HTTP `200`** (`288 ms`) | `3072` | **HTTP `200`, `dims: 768`** | **YES** (must pass `outputDimensionality: 768` on both ingest and query!) |
| `models/gemini-embedding-2` | Listed in `ListModels` | Unbenchmarked | Unbenchmarked | Verify before choosing over `gemini-embedding-001` |

Because `public.torah_source_chunks` currently has **`0` rows** (Option A from `docs/stage9-embedding-migration-proposal.md`):
1. **No vector column DDL resize is required** — `vector(768)` and `match_torah_sources(..., query_embedding vector(768), ...)` stay compatible.
2. **Must switch BOTH ingestion AND `defaultEmbedQuery()` to the exact same model** (`models/gemini-embedding-001`, `outputDimensionality: 768`) in one coordinated release — never mix vector spaces!
3. Update `src/test/torah-stage10.test.ts` (line 74) simultaneously in that release to pin `gemini-embedding-001`.
4. Add an `embedding_model text` column in an additive migration before ingesting so future model upgrades can trigger targeted backfills cleanly.

## 8. Deduplication & Idempotency
- Primary deduplication key: `canonical_ref` (`unique` constraint) using `INSERT ... ON CONFLICT (canonical_ref) DO UPDATE`.
- Compute `content_sha256` over normalized `(he_text, en_text, ka_text, tradition, ruling_kind)`.
- Skip re-embedding unchanged rows when `content_sha256` AND `embedding_model` match (huge cost & rate-limit savings on incremental runs).
- Normalize punctuation/whitespace variations (`Shulchan Arukh, Orach Chayim 263:1` vs `Orach Chayim 263.1`) before generating `canonical_ref` so duplicates cannot enter under alternate spellings.

## 9. Versioning & Schema Evolution
- Track every ingestion batch with a monotonic `batch_id` (e.g., `sefaria-2026-12-seed-v1`) and `pipeline_version`.
- Never delete an existing verified row mid-batch; upsert with `verified = false` during staging validation, then atomically promote `verified = true` only after automated checks pass.
- For future embedding-model switches on a populated table, follow Option B in `docs/stage9-embedding-migration-proposal.md` (`embedding_v2` shadow column + `match_torah_sources_v2` RPC + parity benchmark before cutover).

## 10. Integrity, Validation & Security Checks (Pre-Promotion Gate)
Every batch must pass these checks before setting `verified = true`:
1. **Schema check:** valid `corpus`, `tradition`, `ruling_kind`, non-empty `book` and `canonical_ref`, at least one non-empty `he_text` or `en_text`.
2. **Vector check:** finite float array, exact length `768`, no `NaN`/`Infinity`, non-zero norm.
3. **Provenance check:** valid `https://www.sefaria.org/...` `source_url` and permitted license tag.
4. **Golden-query recall test (KA / HE / EN):**
   - `Shabbat 2:1` → top-3 includes `Mishnah Shabbat 2:1`
   - `משנה שבת ב:א` → top-3 includes `Mishnah Shabbat 2:1`
   - `შაბათის სანთლები` → top-5 includes `Shulchan Arukh, Orach Chayim 263:1` & `Mishnah Berurah 263`
   - `Atlantis 9:9` → score below `0.05` threshold (`0` rows)
5. **Security check:** ingestion script runs offline using `SUPABASE_SERVICE_ROLE_KEY` exclusively from server/CLI env (never committed, never in client bundles). `anon` / `authenticated` remain read-only (`verified = true`).

## 11. Recovery & Rollback Plan
- **Staging-first rule:** Run every batch against a **separate non-production Supabase project** first (once created — see `docs/stage11.8-staging-environment-discovery-report.md`).
- **Dry-run mode:** Require an explicit `--commit` flag; default mode parses, validates, and prints a summary report without writing to any database.
- **Batch rollback:** Delete/deactivate only rows tagged with the faulty `batch_id` (`UPDATE torah_source_chunks SET verified = false WHERE batch_id = $1;` first, inspect, then delete if needed).
- **Zero-downtime safety:** Because `torahRetrieval.ts` falls back seamlessly to live Sefaria whenever `torah_source_chunks` returns fewer than 4 verified rows, rolling back a corpus batch never breaks Torah AI answers.
