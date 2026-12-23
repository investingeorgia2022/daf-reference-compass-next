# Stage 6 — Administration, Quotas, Billing & Launch Checklist

This document summarizes the operational requirements before launching the Torah AI & Chavruta platform to production. No production migrations, secret changes, or deployments were executed automatically during Stage 6 implementation.

## 1. Pending Supabase Migrations (Apply to Staging First)

Apply in order to the designated **staging** Supabase project first, verify RLS policies, and only then promote to production:

1. `supabase/migrations/20261221103000_*.sql` (base Torah AI tables)
2. `supabase/migrations/20261223120000_*.sql` (learning modes / sessions)
3. `supabase/migrations/20261223150000_stage3_learning_modes.sql` (`torah_learning_progress`)
4. `supabase/migrations/20261224100000_*.sql` (Stage 4/5 additions, if present)
5. `supabase/migrations/20261225100000_stage6_admin_quotas_subscriptions.sql` (Stage 6: `torah_user_roles`, `torah_platform_settings`, `torah_subscriptions`, `torah_usage_events`, `torah_user_preferences`, `torah_curated_content`, `torah_admin_audit_log`)

### Staging RLS Verification Checklist
- Confirm `RLS` is enabled on every user-owned and admin table.
- Confirm anonymous requests cannot read or modify another user's `torah_learning_progress`, `torah_user_preferences`, `torah_subscriptions`, or `torah_usage_events`.
- Confirm authenticated non-admin users cannot write to `torah_platform_settings`, `torah_subscriptions`, `torah_curated_content`, `torah_user_roles`, or `torah_admin_audit_log`.
- Confirm `torah_curated_content` CHECK constraint (`chk_curated_verified_requires_ref`) rejects `verification_status = 'verified'` when `canonical_refs` is empty.
- Confirm public read of `torah_curated_content` only returns rows where `verification_status = 'verified'`.

## 2. Server-Side Environment Variables (No Secrets in Client or DB)

Configure these as server/worker secrets (names listed in `.env.example`):

| Variable | Purpose | Required For |
| --- | --- | --- |
| `GEMINI_API_KEY` | Gemini AI provider (primary/fallback) | AI Rabbi live generation |
| `OPENAI_API_KEY` | Optional OpenAI hybrid provider | OpenAI fallback/default mode |
| `SUPABASE_URL` | Supabase project URL | Persistence, auth, shared quotas |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase anon/publishable key | User-scoped auth verification |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service key | Admin stats, audit logs, shared quota enforcement |
| `SUPABASE_STAGING_URL` | Separate staging project URL | Staging verification only |
| `TORAH_ADMIN_EMAILS` | Comma-separated verified admin emails | Admin panel access |
| `TORAH_ADMIN_USER_IDS` | Comma-separated Supabase user UUIDs | Admin panel access |
| `TORAH_ADMIN_KEY` | Optional high-entropy admin header key | Timing-safe admin access without role table |
| `STRIPE_SECRET_KEY` / `PADDLE_API_KEY` | Future payment provider webhook/checkout | Paid subscription checkout (not yet wired) |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | Real-time Chavruta audio/video | Live Chavruta rooms |

API keys are never stored in database tables and are never returned to the browser.

## 3. Admin Authorization Model

Admin routes (`/api/torah/admin`) are protected by `verifyTorahAdmin` in `src/server/torahPlatformConfig.ts` using server-side checks only:
1. Timing-safe match on `x-torah-admin-key` against `TORAH_ADMIN_KEY` (when configured).
2. Verified Supabase user UUID in `TORAH_ADMIN_USER_IDS`.
3. Verified Supabase user email in `TORAH_ADMIN_EMAILS`.
4. Database row in `torah_user_roles` with `role = 'admin'`.

If none match (or no admin credentials are configured), requests fail closed with HTTP `401`/`403`/`503`.

## 4. Usage & Quota Enforcement Scope

- **With Supabase + `SUPABASE_SERVICE_ROLE_KEY` + Stage 6 migration**: usage counters aggregate from `torah_usage_events` (`enforcementScope: 'supabase_shared'`).
- **Without Supabase configured (current sandbox state)**: quota enforcement falls back to in-memory per-isolate counters (`enforcementScope: 'isolate_memory'`). These counters reset on isolate restart and are not shared across multiple server instances.
- Exhausted quotas return HTTP `429` (`quota_exceeded`) when `exhaustionAction === 'block'`.
- Cost estimates are intentionally marked unavailable (`costEstimateAvailable: false`) until verified provider billing rates are configured — no synthetic pricing is shown.

## 5. Subscription & Payment Architecture Status

- Entitlements (`free`, `premium`, `scholar`) are resolved server-side from `torah_subscriptions` via `resolveUserEntitlements`.
- Any subscription with status other than `active` or `trialing` (e.g., `canceled`, `past_due`, `incomplete`) automatically falls back to `free`.
- Client-supplied plan names are ignored.
- Live Stripe/Paddle checkout and signed webhook handlers are **not yet connected** (no fake active payments are shown in the UI).

## 6. Privacy, Terms & Data Controls

- Account panel (`TorahAccountPanel`) provides:
  - AI educational disclaimer (responses are not binding halachic rulings).
  - Real usage quota status and plan status.
  - Learning preference persistence (`uiLang`, `studyLevel`, `defaultScope`).
  - JSON data export (`export_user_data`), which redacts unrevealed Teacher expected answers.
  - Explicit confirmed deletion (`delete_user_data` requiring `DELETE_MY_DATA`), scoped strictly to `.eq('user_id', userId)`.
