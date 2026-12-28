# Stage 12.1 — Safe Sefaria Corpus Seed Pipeline

Status: implemented in code; **not executed against Production**.

- Additive migration records provenance, batch ID, SHA-256, embedding model/dimension, pipeline version, and verification timestamp.
- The CLI only ingests an explicitly allowlisted seed set and requires an explicitly permitted Sefaria Hebrew edition (CC0, CC-BY, or Public Domain).
- Hebrew source text only; English and Georgian remain NULL. No machine translation is stored as primary text.
- Embeddings use models/gemini-embedding-001 at exactly 768 dimensions.
- Dry-run is default. Database writes require --commit and --batch-id.
- Staged rows are always verified=false. Promotion is a separate operation requiring --confirm-golden-queries and checks text, provenance, license, and vector integrity.
- Existing verified rows are never overwritten; unchanged staged rows are skipped by content hash and model.

Seed refs: Genesis 1:1; Shulchan Arukh, Orach Chayim 263:1; Mishnah Berurah 263:1.

Required trusted environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY. Never expose service-role credentials in browser code, commits, or chat.

Commands:
    node scripts/ingest-sefaria-corpus.mjs
    node scripts/ingest-sefaria-corpus.mjs --commit --batch-id sefaria-seed-2026-12-27-v1
    node scripts/ingest-sefaria-corpus.mjs --promote-batch sefaria-seed-2026-12-27-v1 --confirm-golden-queries

The migration must be reviewed and applied to a separate staging Supabase project first. Per-edition licensing is checked at runtime; missing and noncommercial-only licenses are excluded.
