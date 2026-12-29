# Cloudflare Workers Deployment Runbook

> **Status:** Prepared and locally bundle-verified (`NITRO_PRESET=cloudflare-module NODE_ENV=production npm run build`). **Not yet deployed to Cloudflare** because `wrangler` and Cloudflare API credentials are not present in the build sandbox.

## 1. Confirmed Target Configuration

From `wrangler.jsonc` (kept unchanged):

- **Worker name:** `daf-reference-compass-next`
- **Account ID:** Not hardcoded in `wrangler.jsonc` — confirm interactively with `npx wrangler whoami` before deploying.
- **Compatibility date:** `2026-12-22`
- **Compatibility flags:** `["nodejs_compat"]`
- **Entry point (generated):** `.output/server/worker-entry.mjs` (exports `ChavrutaRoomDurableObject` alongside the default Nitro fetch handler)
- **Assets binding:** `ASSETS` → `../public` (relative to `.output/server/wrangler.json`)
- **Durable Object binding:** `CHAVRUTA_ROOMS` → `ChavrutaRoomDurableObject`
- **Durable Object migration:** tag `v1`, `new_sqlite_classes: ["ChavrutaRoomDurableObject"]`
- **Non-secret `vars` in `wrangler.jsonc`:**
  - `SUPABASE_URL`
  - `SUPABASE_PUBLISHABLE_KEY`
  - `LIVEKIT_URL`
- **Custom domain:** `daf.linguavision.net` (deferred to Cloudflare Dashboard → **Settings → Domains & Routes** after verifying `workers.dev`).

## 2. Dual-Target Build Behavior

- **Cloud Run (default, preserved):**
  ```bash
  npm run build
  npm start
  ```
  Builds Nitro `node-server` with `NODE_ENV=production`, serving HTTP on `0.0.0.0:$PORT`.
- **Cloudflare Workers (explicit):**
  ```bash
  npm run build:cf
  # equivalent to:
  NITRO_PRESET=cloudflare-module NODE_ENV=production npm run build
  ```
  Builds Nitro `cloudflare-module`, emits `.output/server/worker-entry.mjs` (exporting `ChavrutaRoomDurableObject`), and writes `.output/server/wrangler.json`.

> **Important:** Running `npm run build` overwrites `.output` with the `node-server` bundle. Always run `npm run build:cf` immediately before `npx wrangler deploy`.

## 3. Prerequisites (Local Operator Machine)

1. Node.js 22+ and npm dependencies installed (`npm ci` or `npm install`).
2. Authenticate Wrangler interactively (do not paste API tokens into chat or commit them to files):
   ```bash
   npx wrangler login
   npx wrangler whoami
   ```
3. Confirm the printed account name and ID match the account owning `daf-reference-compass-next`.

## 4. Provision Production Secrets (Names Only — Never Hardcode Values)

Set each required secret directly in Cloudflare's encrypted secret store using `wrangler secret put`:

### Required for Core AI, Rooms & Media
```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY -c .output/server/wrangler.json
npx wrangler secret put GEMINI_API_KEY -c .output/server/wrangler.json
npx wrangler secret put LIVEKIT_API_KEY -c .output/server/wrangler.json
npx wrangler secret put LIVEKIT_API_SECRET -c .output/server/wrangler.json
```

### Optional (Enable Only as Needed)
```bash
npx wrangler secret put OPENAI_API_KEY -c .output/server/wrangler.json
npx wrangler secret put ALLOW_BYOK -c .output/server/wrangler.json
npx wrangler secret put CHAVRUTA_ADMIN_KEY -c .output/server/wrangler.json
npx wrangler secret put TORAH_ADMIN_KEY -c .output/server/wrangler.json
npx wrangler secret put TORAH_ADMIN_EMAILS -c .output/server/wrangler.json
npx wrangler secret put TORAH_ADMIN_USER_IDS -c .output/server/wrangler.json
npx wrangler secret put CHAVRUTA_LIVE_WS_RELAY_URL -c .output/server/wrangler.json
npx wrangler secret put CHAVRUTA_ROOM_HTTP_RELAY_URL -c .output/server/wrangler.json
npx wrangler secret put CHAVRUTA_ROOM_WS_RELAY_URL -c .output/server/wrangler.json
npx wrangler secret put PADDLE_API_KEY -c .output/server/wrangler.json
npx wrangler secret put STRIPE_SECRET_KEY -c .output/server/wrangler.json
```

List configured secret names (values are never shown):
```bash
npx wrangler secret list -c .output/server/wrangler.json
```

## 5. Build & Deploy to Cloudflare Workers

```bash
# 1. Build the Cloudflare Workers + Durable Objects bundle
NITRO_PRESET=cloudflare-module NODE_ENV=production npm run build

# 2. Verify generated entry point and wrangler.json
cat .output/server/worker-entry.mjs
cat .output/server/wrangler.json

# 3. Deploy (only from an authenticated environment)
npx wrangler deploy -c .output/server/wrangler.json
```

## 6. Post-Deployment Verification

Replace `<WORKER_URL>` with the URL printed by `wrangler deploy` (or `https://daf.linguavision.net` after attaching the custom domain):

1. **Homepage SSR check (expect `200`):**
   ```bash
   curl -i "<WORKER_URL>/" | head -n 20
   ```
2. **Torah AI API check (expect `400`/`401`/`405` JSON rather than `500` crash):**
   ```bash
   curl -i -X POST "<WORKER_URL>/api/torah/ask" \
     -H "Content-Type: application/json" \
     -d '{}'
   ```
3. **Chavruta Live Durable Object WebSocket guard (expect `401`/`403` when unauthenticated or bad origin):**
   ```bash
   curl -i -H "Upgrade: websocket" -H "Origin: https://evil.example" \
     "<WORKER_URL>/api/chavruta/room-ws"
   ```
4. **Live tail logs (confirm zero unhandled exceptions):**
   ```bash
   npx wrangler tail -c .output/server/wrangler.json
   ```
5. **Custom domain (`daf.linguavision.net`):**
   - Open Cloudflare Dashboard → Workers & Pages → `daf-reference-compass-next` → **Settings → Domains & Routes**.
   - Add Custom Domain `daf.linguavision.net` and wait for TLS certificate issuance.

## 7. Rollback & Troubleshooting

- **Rollback to previous deployment:**
  ```bash
  npx wrangler rollback -c .output/server/wrangler.json
  ```
- **Durable Object migration errors:** Ensure `migrations` keeps `tag: "v1"` and `new_sqlite_classes: ["ChavrutaRoomDurableObject"]` unchanged if already deployed; do not delete or rename `ChavrutaRoomDurableObject`.
- **Missing `jsxDEV` error:** Never run `vite build` with `NODE_ENV=development`; always use `npm run build` or `npm run build:cf`.
