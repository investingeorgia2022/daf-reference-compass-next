# Stage 11.1 — Staging Credentials & Connectivity Setup Checklist

**Repository:** `daf-reference-compass-next`  
**Staging Supabase Project:** `sefkyueigdnjgiirshll` (`https://sefkyueigdnjgiirshll.supabase.co`)  
**Deployment Target:** Cloudflare Workers + Durable Objects (`wrangler.jsonc`)  
**Baseline Reports:** `docs/stage10-staging-integration-report.md`, `docs/stage11-staging-acceptance-report.md`

No secrets, deployments, DNS records, remote migrations, or database records were modified. **Do NOT paste secret values into chat.** Configure every secret directly in the target platform's secret store or an untracked local file (`.env.local` / `.dev.vars`).

---

## 1. Environment Separation

Secrets are **not** shared automatically across environments. A variable configured in Google AI Studio Preview does **not** exist in local development, Cloudflare staging Workers, or Cloudflare production Workers.

| Environment | Purpose | Where Config / Secrets Live | Current Status (Stage 11 Audit) |
| --- | --- | --- | --- |
| **Google AI Studio Preview** | Interactive app preview and sandbox checks | AI Studio **Settings → Secrets** | `GEMINI_API_KEY` and `APP_URL` set; Supabase, OpenAI, LiveKit, and Admin keys **missing** |
| **Local Development** | `npm run dev` / Vitest / `wrangler dev` | Untracked `.env.local` (Vite/Node) and `.dev.vars` (Wrangler local Worker) | None of `.env`, `.env.local`, `.env.staging`, or `.dev.vars` exist on disk |
| **Cloudflare Staging Worker** | Pre-production integration & DO sync testing | Cloudflare Worker staging env vars & `wrangler secret put <NAME> --env staging` (when a staging env block is added) | Not yet provisioned / unverified |
| **Cloudflare Production Worker** | Live `daf.linguavision.net` traffic | `wrangler.jsonc` non-secret `vars` + `wrangler secret put <NAME>` | **Do NOT touch during Stage 11.1** |

### Project Identity Alignment
- `wrangler.jsonc` sets non-secret `SUPABASE_URL` to `https://sefkyueigdnjgiirshll.supabase.co` and `LIVEKIT_URL` to `wss://daf-reference-compass-m3fmrrir.livekit.cloud`.
- `supabase/config.toml` sets `project_id = "sefkyueigdnjgiirshll"`.
- **Important:** When populating `SUPABASE_URL`, `VITE_SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for staging, confirm every key comes from Supabase Dashboard → Project **`sefkyueigdnjgiirshll`** → Settings → API.

---

## 2. Missing Variables Audit (From Stage 11 & Codebase Scan)

*(Existing only in `.env.example` does NOT mean a variable is configured.)*

**Important naming note discovered in codebase scan:** Server and client code read **`SUPABASE_PUBLISHABLE_KEY`** and **`VITE_SUPABASE_PUBLISHABLE_KEY`** (they do **not** read `SUPABASE_ANON_KEY`). If your Supabase project uses a legacy JWT `anon` key instead of an `sb_publishable_` key, supply that key value as `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`.

### Supabase (Database, Auth, RLS, Chavruta Room Persistence)
- `SUPABASE_URL` — Enables server-side REST, Auth verification, pgvector RPC, and Chavruta room storage.
- `SUPABASE_SERVICE_ROLE_KEY` — Enables server-only room persistence (`chavruta_rooms`), admin stats, platform settings, and usage logging. (Accepts `sb_secret_...` or legacy `service_role` JWT; stripped from `Authorization: Bearer` automatically when opaque.)
- `SUPABASE_PUBLISHABLE_KEY` — Enables server-side user-scoped Auth JWT checks and `match_torah_sources` pgvector queries under RLS.
- `VITE_SUPABASE_URL` — Public client-side Supabase project URL for browser sign-in/history.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Public client-side key for browser sign-in/history (never use service role here).
- `SUPABASE_STAGING_URL` *(optional reference)* — Listed in `.env.example`; not currently read directly by runtime routes.

### Gemini (Primary AI, Translation, Embeddings, TTS)
- `GEMINI_API_KEY` — Currently **configured in AI Studio Preview only**. Must also be set separately in Local Dev and Cloudflare Staging Worker secrets to enable AI Rabbi, Georgian→English query translation, and `/api/talmud/tts`.

### OpenAI (Secondary AI & Runtime Failover)
- `OPENAI_API_KEY` — Enables live OpenAI responses and automatic pre-emission failover when Gemini returns transient HTTP `429`/`503`/`504` (two live Gemini `503` spikes were observed during Stage 11).

### LiveKit (Real-Time Chavruta Audio/Video)
- `LIVEKIT_URL` — WebSocket endpoint (`wss://daf-reference-compass-m3fmrrir.livekit.cloud`, already present in `wrangler.jsonc` `vars`, missing from Preview runtime env).
- `LIVEKIT_API_KEY` — Server-side signing key ID for `/api/chavruta/livekit-token` and `/api/chavruta/rabbi-livekit-token`.
- `LIVEKIT_API_SECRET` — Server-side HMAC secret paired with `LIVEKIT_API_KEY`.

### Admin & Security
- `TORAH_ADMIN_EMAILS` — Comma-separated verified Supabase email allowlist for `/api/torah/admin`.
- `TORAH_ADMIN_USER_IDS` — Comma-separated Supabase Auth UUID allowlist for `/api/torah/admin`.
- `TORAH_ADMIN_KEY` — Dedicated server-side admin key (`x-torah-admin-key`) for `/api/torah/admin` (constant-time verified).
- `CHAVRUTA_ADMIN_KEY` — Dedicated server-side admin key for `/api/talmud/rooms-admin` (also accepted as fallback admin key by `verifyTorahAdmin`).
- `ALLOW_BYOK` *(optional)* — Defaults to enabled when unset; set `false` only if you want to disable user-supplied keys.
- `ALLOWED_ORIGINS` / `CHAVRUTA_ALLOWED_ORIGINS` *(optional)* — Comma-separated extra allowed origins (e.g., staging preview URL) for CORS/origin checks on `/api/torah/*`, `/api/talmud/tts`, and Chavruta WebSockets.

---

## 3. Required Staging Secret Checklist & Configuration Locations

| Variable Name | Service | Req / Opt | Scope | Where to Configure | Verify Presence (No Value Exposed) |
| --- | --- | --- | --- | --- | --- |
| `SUPABASE_URL` | Supabase | Required | Server-only (non-secret URL) | Preview Secrets, `.dev.vars`, CF Worker `vars` | Check `SET` + URL host equals `sefkyueigdnjgiirshll.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase | Required | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` (`length > 20`) — never `VITE_*` |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase | Required | Server (public key) | Preview Secrets, `.dev.vars`, CF Worker `vars`/secret | Check `SET` |
| `VITE_SUPABASE_URL` | Supabase | Required (for browser auth) | Public client build var | Preview Secrets, `.env.local`, CF build env | Check `SET` + matches `sefkyueigdnjgiirshll.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase | Required (for browser auth) | Public client build var | Preview Secrets, `.env.local`, CF build env | Check `SET` |
| `GEMINI_API_KEY` | Gemini | Required | **Server-only secret** | Already in Preview; add to `.dev.vars` & CF Worker secret | `GET /api/talmud/tts` returns `cloudConfigured: true` |
| `OPENAI_API_KEY` | OpenAI | Required for failover | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` + non-destructive `GET /v1/models` returns HTTP `200` |
| `LIVEKIT_URL` | LiveKit | Required | Server-only (non-secret URL) | Preview Secrets, `.dev.vars` (already in `wrangler.jsonc`) | Check `SET` + starts with `wss://` |
| `LIVEKIT_API_KEY` | LiveKit | Required | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` |
| `LIVEKIT_API_SECRET` | LiveKit | Required | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` |
| `TORAH_ADMIN_EMAILS` | Admin | Required (choose ≥1 admin mode) | Server-only | Preview Secrets, `.dev.vars`, CF Worker secret | Check `SET` |
| `TORAH_ADMIN_USER_IDS` | Admin | Optional (alt admin mode) | Server-only | Preview Secrets, `.dev.vars`, CF Worker secret | Check `SET` |
| `TORAH_ADMIN_KEY` | Admin | Optional (alt admin mode) | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` |
| `CHAVRUTA_ADMIN_KEY` | Admin | Required for room admin | **Server-only secret** | Preview Secrets, `.dev.vars`, `wrangler secret put` | Check `SET` |
| `ALLOW_BYOK` | Security | Optional | Server-only | `.dev.vars`, CF Worker `vars` | Defaults to enabled when unset |
| `ALLOWED_ORIGINS` | Security | Optional | Server-only | `.dev.vars`, CF Worker `vars` | Add staging preview origin if testing cross-origin |
| `CHAVRUTA_ALLOWED_ORIGINS` | Security | Optional | Server-only | `.dev.vars`, CF Worker `vars` | Add staging preview origin for WS checks |

*(Billing variables `STRIPE_SECRET_KEY` and `PADDLE_API_KEY` are optional and not required for Stage 11.2 integration testing; subscriptions safely default to `free`.)*

---

## 4. Safe Non-Destructive Connectivity Verification Commands

Run these **only after** staging secrets are loaded into your shell/runtime. None of them print secret values, create test users, or write database records.

### A. Check Presence & Supabase Project Identity (Names/Booleans Only)
```bash
node -e "
const names = [
  'SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY',
  'GEMINI_API_KEY','OPENAI_API_KEY',
  'LIVEKIT_URL','LIVEKIT_API_KEY','LIVEKIT_API_SECRET',
  'TORAH_ADMIN_EMAILS','TORAH_ADMIN_USER_IDS','TORAH_ADMIN_KEY','CHAVRUTA_ADMIN_KEY'
];
for (const n of names) console.log(n + ':', process.env[n] ? 'SET' : 'MISSING');
if (process.env.SUPABASE_URL) {
  const h = new URL(process.env.SUPABASE_URL).host;
  console.log('SUPABASE_PROJECT_MATCH:', h === 'sefkyueigdnjgiirshll.supabase.co');
}
"
```

### B. Supabase REST & Auth Connectivity (Read-Only)
```bash
node --input-type=module -e "
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const pub = process.env.SUPABASE_PUBLISHABLE_KEY || '';
const svc = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const hPub = pub.startsWith('sb_') ? { apikey: pub } : { apikey: pub, Authorization: 'Bearer ' + pub };
const hSvc = svc.startsWith('sb_') ? { apikey: svc } : { apikey: svc, Authorization: 'Bearer ' + svc };

const auth = await fetch(url + '/auth/v1/settings', { headers: hPub });
console.log('SUPABASE_AUTH_SETTINGS:', auth.status);

const rooms = await fetch(url + '/rest/v1/chavruta_rooms?select=id&limit=1', { headers: hSvc });
console.log('SUPABASE_CHAVRUTA_ROOMS_SELECT:', rooms.status);

const chunks = await fetch(url + '/rest/v1/torah_source_chunks?select=id&limit=1', { headers: hSvc });
console.log('SUPABASE_TORAH_CHUNKS_SELECT:', chunks.status);
"
```
*(Expected healthy responses: `200`. A `401`/`403` means key/project mismatch; a `404` on a table means its migration has not been applied yet.)*

### C. App Endpoints Read-Only Checks (Against Local Dev or Staging URL)
Replace `$BASE_URL` with your local/staging preview URL:
```bash
# Chavruta room persistence (read-only list; confirms 200 instead of 503 auth_invalid/schema_missing)
curl -sS -o /dev/null -w "ROOMS_GET:%{http_code}\n" "$BASE_URL/api/talmud/rooms"

# TTS server key readiness (never returns key)
curl -sS "$BASE_URL/api/talmud/tts" && echo ""

# Admin guard check (unauthenticated must return 401 or 503, never 200)
curl -sS -o /dev/null -w "ADMIN_UNAUTH:%{http_code}\n" "$BASE_URL/api/torah/admin"

# Authenticated sessions guard check (unauthenticated must return 401, never 200)
curl -sS -o /dev/null -w "SESSIONS_UNAUTH:%{http_code}\n" "$BASE_URL/api/torah/sessions"
```

### D. Gemini Generation & Streaming Check (Read-Only)
```bash
node --input-type=module -e "
const key = process.env.GEMINI_API_KEY;
const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:streamGenerateContent?alt=sse', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
  body: JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: 'Reply with one word: SHALOM' }] }],
    generationConfig: { maxOutputTokens: 256 }
  })
});
console.log('GEMINI_SSE_STATUS:', res.status, 'CT:', res.headers.get('content-type'));
"
```

### E. OpenAI Connectivity & Failover Readiness Check (Read-Only)
```bash
node --input-type=module -e "
const key = process.env.OPENAI_API_KEY;
if (!key) { console.log('OPENAI_KEY_MISSING'); process.exit(0); }
const models = await fetch('https://api.openai.com/v1/models', {
  headers: { Authorization: 'Bearer ' + key }
});
console.log('OPENAI_MODELS_STATUS:', models.status);
const sse = await fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key },
  body: JSON.stringify({
    model: 'gpt-4o-mini',
    stream: true,
    max_tokens: 16,
    messages: [{ role: 'user', content: 'Reply with one word: SHALOM' }]
  })
});
console.log('OPENAI_SSE_STATUS:', sse.status, 'CT:', sse.headers.get('content-type'));
"
```
*(After confirming HTTP `200`, live Gemini→OpenAI failover can be verified safely in a staging test script by forcing the primary call to return `503` while allowing the fallback call to hit OpenAI.)*

### F. LiveKit Credential Format & Endpoint Reachability Check (Non-Destructive)
```bash
node --input-type=module -e "
const rawUrl = process.env.LIVEKIT_URL || '';
const apiKey = process.env.LIVEKIT_API_KEY || '';
const apiSecret = process.env.LIVEKIT_API_SECRET || '';
if (!rawUrl || !apiKey || !apiSecret) {
  console.log('LIVEKIT_MISSING_VARS');
  process.exit(0);
}
const httpUrl = rawUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
const res = await fetch(httpUrl);
console.log('LIVEKIT_HOST_REACHABLE:', res.status, 'HOST:', new URL(httpUrl).host);
"
```
*(Do **not** create persistent rooms or mint tokens until an approved staging test procedure runs with `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` via `POST /api/chavruta/livekit-token`.)*

---

## 5. Read-Only Embedding Database Inspection Query

Run this strictly **read-only** SQL in the Supabase SQL Editor for project **`sefkyueigdnjgiirshll`** before making any embedding model change:

```sql
-- 1. Confirm row counts and whether embeddings exist
select
  count(*) as total_rows,
  count(embedding) as embedded_rows,
  count(*) filter (where verified = true) as verified_rows,
  min(created_at) as oldest_row,
  max(created_at) as newest_row
from public.torah_source_chunks;

-- 2. Inspect actual columns to check whether embedding model metadata exists
select column_name, data_type, udt_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'torah_source_chunks'
order by ordinal_position;

-- 3. Inspect vector dimension of stored embeddings (only when embedded_rows > 0)
select
  vector_dims(embedding) as dims,
  count(*) as row_count
from public.torah_source_chunks
where embedding is not null
group by vector_dims(embedding);

-- 4. Inspect existing migration history & RLS policies on torah_ai_messages
select version, name
from supabase_migrations.schema_migrations
order by version;

select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'torah_ai_messages'
order by policyname;
```

**Decision rule (do not execute changes yet):**
- If `embedded_rows = 0`: Option A (`models/gemini-embedding-001`, 768 dims) is safe after approval.
- If `embedded_rows > 0`: Option B (additive `embedding_v2` shadow column + controlled backfill) is required — do not mix vector spaces.

---

## 6. Missing Prerequisites

1. **Staging Supabase secrets** (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) configured for project `sefkyueigdnjgiirshll`.
2. **`OPENAI_API_KEY`** configured in Preview / staging to verify live failover against real Gemini `503` spikes.
3. **`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`** configured in Preview / staging.
4. **Admin configuration** (`TORAH_ADMIN_EMAILS` / `TORAH_ADMIN_USER_IDS` / `TORAH_ADMIN_KEY` + `CHAVRUTA_ADMIN_KEY`).
5. **Read-only SQL output** from Section 5 confirming applied migrations (`1–6`) and `torah_source_chunks` row count.
6. **Approved staging test account procedure** before creating any temporary test users or rooms for live RLS/Chavruta testing.

---

## 7. Exact Next Steps for Stage 11.2

1. User adds the required staging variables in **AI Studio Settings → Secrets** (for Preview checks) and/or untracked local `.dev.vars` + Cloudflare **staging** Worker secrets (for Worker checks) — never pasted into chat.
2. User runs the read-only SQL queries in Section 5 on project **`sefkyueigdnjgiirshll`** and shares only the non-secret row counts, applied migration versions, and column names.
3. Run the non-destructive connectivity commands in Section 4 (Supabase REST/Auth, `/api/talmud/rooms`, Gemini, OpenAI, LiveKit host reachability).
4. Once `sefkyueigdnjgiirshll` identity and migration history are confirmed, request approval to apply any missing additive migrations (including `20261226100000_stage10_rls_hardening.sql`) on staging.
5. Run approved two-user staging acceptance tests (RLS isolation, Chavruta persistence/retry, live Gemini→OpenAI failover, LiveKit join/reconnect) and decide Option A vs Option B for embeddings.

**Stage 11.1 complete — stopping here without modifying secrets, deploying, changing DNS, running migrations, or writing to any database.**
