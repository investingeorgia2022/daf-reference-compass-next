# Stage 11.8.6 — LiveKit Two-Participant Verification Report

Date: `2026-12-26`  
Status: **BLOCKED** *(two live test participants and interactive audio devices are unavailable in this CLI container)*

## 1. Automated & Read-Only Checks Verified Live (`http://127.0.0.1:3000`)

| Check | HTTP | Result | Status |
| --- | ---: | --- | --- |
| `GET /api/talmud/rooms` | **`200`** | `{"ok":true,"rooms":[],"livekitConfigured":true,"roomWsSupported":true,"roomWsRelayConfigured":false,"durableObjectsEnabled":false}` | **PASS** |
| `POST /api/talmud/rooms-join` (invalid payload) | **`400`** | `{"ok":false,"code":"invalid_request","message":"Room ID or invite code is required."}` | **PASS** |
| Credentials / tokens printed or exposed | — | None | **PASS** |

*Observation:* `livekitConfigured: true` confirms server-side LiveKit credentials are bound in Preview. `durableObjectsEnabled: false` and `roomWsRelayConfigured: false` are accurate for local/non-DO preview mode; confirm Cloudflare Durable Object bindings in production worker config before relying on multi-isolate room WS relay.

## 2. Checks Remaining `BLOCKED`
The following require **two real browsers/devices with microphones/speakers** and cannot be validly executed inside a headless CLI container:
1. Room creation via the Chavruta Live UI.
2. Both participants joining the same room via invite link/code.
3. Microphone & audio playback permission prompts (including denial/retry UX).
4. Two-way live audio quality, mute/unmute, and echo cancellation.
5. Leave and clean reconnect (network blip / tab refresh).
6. LiveKit token expiration handling.
7. Unauthorized join rejection (wrong/expired invite code, closed room).

## 3. Exact Manual Test Checklist (Two Devices / Browsers)
1. **Device A (Host):** Open Preview, create a Chavruta room, grant mic permission, and copy the invite link/code.
2. **Device B (Guest):** Open the invite link on a second browser/device (ideally separate network/cellular), enter display name, grant mic permission, and join.
3. Confirm both participants appear in the participant list and hear **clear two-way audio** with mute/unmute working independently.
4. **Leave & Reconnect:** Disconnect Device B briefly or refresh the tab, rejoin with the same room link, and confirm audio resumes cleanly without duplicate participant ghosts.
5. **Unauthorized Join Rejection:** On a third incognito tab, attempt to join with an invalid or closed room code and confirm rejection (`400`/`403`/`404`).
6. **Token Expiration:** Confirm the room session handles an expired LiveKit token gracefully (prompts refresh/rejoin without leaking raw JWTs or secrets in UI/console).
7. Close the room on Device A and verify `GET /api/talmud/rooms` no longer counts it as active.
