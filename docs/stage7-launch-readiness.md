# Stage 7 — Production Launch Readiness Report

**Status**: Audit & preparation complete. **NOT deployed.** No production migrations, secret updates, DNS changes, or data mutations were executed.

---

## Phase 1 — Deployment Architecture Summary (Verified from Repo)

| Aspect | Verified Configuration |
| --- | --- |
| Framework | React 19 + TanStack Start (`1.168.60`) + TanStack Router (`1.170.41`) + Vite (`8.1.5`) |
| Server build tool | Nitro (`3.0.260603-beta`) via `@lovable.dev/vite-tanstack-config` (`2.26.5`) |
| Build / start scripts | `"build": "vite build"` · `"start": "node .output/server/index.mjs"` · `"dev": "vite dev --host 0.0.0.0 --port 3000"` |
| **Active deployment target** | **Cloudflare Workers** (`wrangler.jsonc` — `main: ".output/server/worker-entry.mjs"`, `compatibility_date: "2026-12-22"`, `compatibility_flags: ["nodejs_compat"]`, Durable Object binding `CHAVRUTA_ROOMS` → `ChavrutaRoomDurableObject`) |
| Vercel configuration | **None found** (no `vercel.json`, no `.vercel/` directory). Only a single `nitro.vercel.functionRules` block exists in `vite.config.ts` for `/api/talmud/vilna-pdf` (`maxDuration: 60`). |
| Node runtime | `v22.24.0` in sandbox |
| API & streaming | TanStack Start file routes under `src/routes/api/torah/*` (`ask.ts` SSE streaming, `sessions.ts`, `sources.ts`, `admin.ts`) plus `src/server.ts` WebSocket upgrade bridge (`/api/chavruta/room-ws`, live AI bridge) with Durable Object / relay fallback. |
| Production domain | `daf.linguavision.net` is **commented out** in `wrangler.jsonc` (lines 29–33) — must be configured as a Cloudflare Custom Domain before launch. |
| **Supabase project mismatch (BLOCKER)** | `wrangler.jsonc` sets `SUPABASE_URL = "https://sefkyueigdnjgiirshll.supabase.co"` while `supabase/config.toml` sets `project_id = "cycfalpwpckmepzlplmb"`. Confirm which project is production and which (if either) is staging before running any migrations. |

---

## Phase 2 — Environment & Integration Readiness

No secret values were printed or stored.

| Variable | Status in Current Environment | Verification |
| --- | --- | --- |
| `GEMINI_API_KEY` | **Present** | **Live verified** (`HTTP 200` on read-only models endpoint) |
| `APP_URL` | **Present** | Unverified against production callbacks |
| `SUPABASE_URL` | **Missing** | Cannot test DB/Auth connectivity (referenced in `wrangler.jsonc` only) |
| `SUPABASE_PUBLISHABLE_KEY` | **Missing** | Cannot test client auth |
| `SUPABASE_SERVICE_ROLE_KEY` | **Missing** | Cannot test admin/shared-quota DB access |
| `SUPABASE_STAGING_URL` | **Missing** | Staging project not configured |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | **Missing** | App safely runs in guest mode without console errors |
| `OPENAI_API_KEY` | **Missing** | Optional hybrid fallback disabled |
| `LOVABLE_API_KEY` | **Missing** | Unused when Gemini key is present |
| `LIVEKIT_URL` | **Missing** | Referenced in `wrangler.jsonc` only; unverified live |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | **Missing** | Cannot mint live Chavruta tokens in sandbox |
| `TORAH_ADMIN_EMAILS` / `TORAH_ADMIN_USER_IDS` / `TORAH_ADMIN_KEY` | **Missing** | `/api/torah/admin` fails closed (`401`/`403`/`503`) |
| `STRIPE_SECRET_KEY` / `PADDLE_API_KEY` | **Missing** | Billing checkout/webhooks not connected |
| Sefaria public API | N/A (public) | **Live verified** (`HTTP 200` on `Berakhot_2a`, `hasHe: true`, `hasText: true`) |

---

## Phase 3 — Supabase Migration & RLS Readiness

No migrations were executed because staging credentials are missing and `wrangler.jsonc` vs. `supabase/config.toml` point to **two different Supabase project refs**.

### Migrations present (additive order)
1. `20261221103000_create_chavruta_rooms.sql` — `chavruta_rooms`, `chavruta_room_participants` (RLS enabled with no public policies → service-role only).
2. `20261223120000_create_torah_ai_rabbi.sql` — `torah_source_chunks`, `torah_ai_sessions`, `torah_ai_messages`, `torah_saved_references` (RLS enabled, owner `auth.uid() = user_id` policies).
3. `20261223150000_stage3_learning_modes.sql` — `torah_learning_progress` (RLS enabled, owner CRUD policies).
4. `20261224100000_stage5_torah_learning.sql` — `torah_bookmarked_questions`, `torah_study_events`, `torah_chavruta_saved_discussions` (RLS enabled, owner policies).
5. `20261225100000_stage6_admin_quotas_subscriptions.sql` — `torah_user_roles`, `torah_platform_settings`, `torah_subscriptions`, `torah_usage_events`, `torah_user_preferences`, `torah_curated_content` (CHECK: `verified` requires non-empty `canonical_refs`), `torah_admin_audit_log`.

### Staging Verification Runbook (Run Only Against Verified Staging Project)
1. Confirm exact staging project ref and set `SUPABASE_STAGING_URL` + staging anon/service-role keys (never reuse production credentials).
2. Apply migrations 1 → 5 in order without resetting or dropping tables.
3. Verify `pg_tables.rowsecurity = true` on all 16 tables above.
4. Test with **anon** client: confirm `torah_ai_sessions`, `torah_learning_progress`, `torah_user_preferences`, `torah_subscriptions`, and `torah_usage_events` return 0 rows / reject writes; `torah_curated_content` returns only `verification_status = 'verified'`.
5. Test with **two separate authenticated users (A and B)**: confirm A cannot read, update, or delete B's sessions, messages, progress, bookmarks, study events, discussions, or preferences.
6. Confirm non-admin user cannot write to `torah_platform_settings`, `torah_subscriptions`, `torah_curated_content`, `torah_user_roles`, or `torah_admin_audit_log`.
7. Confirm `torah_curated_content` rejects `INSERT` of `verification_status = 'verified'` with empty `canonical_refs`.

---

## Launch Blockers Summary
1. **Deployment target ambiguity**: Prompt specifies Vercel project `daf-reference-compass-next`, whereas repository is configured for **Cloudflare Workers + Durable Objects** (`wrangler.jsonc`). Clarify authoritative target before launch; Durable Objects WS rooms do not run natively on Vercel Serverless without `CHAVRUTA_ROOM_WS_RELAY_URL`.
2. **Supabase project ID mismatch**: `wrangler.jsonc` (`sefkyueigdnjgiirshll`) ≠ `supabase/config.toml` (`cycfalpwpckmepzlplmb`).
3. **Missing staging Supabase credentials & unapplied migrations**: Stages 3, 5, and 6 migrations have not been verified against a live staging database.
4. **Missing production secrets in sandbox/config**: LiveKit credentials, Supabase keys, admin allowlist/key, optional OpenAI key, and Stripe/Paddle billing provider.
5. **Custom domain routing**: `daf.linguavision.net` is commented out in `wrangler.jsonc` and must be confirmed in Cloudflare/DNS dashboard before go-live.
