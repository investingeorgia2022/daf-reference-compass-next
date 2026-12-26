# Stage 11.8.7 — LiveKit Two-Participant Verification

Date: `2026-12-26`  
Overall Status: **`BLOCKED`** *(two independent authorized human/device test participants with audio hardware are unavailable in this CLI container)*

## 1. Check-by-Check Status

| # | Check | Status | Evidence |
| ---: | --- | --- | --- |
| 1 | LiveKit server-side readiness probe | **PASS** | Live Preview `GET /api/talmud/rooms` → HTTP **`200`** (`livekitConfigured: true`, `roomWsSupported: true`, `rooms: []`, no tokens exposed). |
| 2 | Invalid room-join rejection | **PASS** | Live Preview `POST /api/talmud/rooms-join` (invalid payload) → HTTP **`400`**. |
| 3 | Room creation via Chavruta UI | **BLOCKED** | Requires live browser participants. |
| 4 | Both participants joining the same room | **BLOCKED** | Requires two independent browser sessions/devices. |
| 5 | Microphone permissions (grant/deny/retry) | **BLOCKED** | Requires physical/interactive audio permissions. |
| 6 | Two-way audio & mute/unmute | **BLOCKED** | Requires two real participants with audio I/O. |
| 7 | Leave and clean rejoin | **BLOCKED** | Requires two live sessions. |
| 8 | Reconnection after temporary network interruption | **BLOCKED** | Requires live WebRTC transport. |
| 9 | Token expiration handling | **BLOCKED** | Requires live LiveKit token lifecycle. |
| 10 | Unauthorized participant rejection (wrong/closed room code) | **BLOCKED** *(UI/live)* | Invalid empty request verified `400`; full wrong-code/closed-room rejection pending two-session run. |

No LiveKit API keys, secrets, or participant tokens were printed or exposed.

## 2. Exact Manual Closure Instructions (Two Separate Devices / Browsers)
1. **Device A (Host):** Open Preview, create a Chavruta room, grant microphone permission, copy the invite link/code.
2. **Device B (Guest):** Open the invite link on a separate browser/device (ideally separate network), enter a display name, grant microphone permission, and join.
3. Verify **two-way audio**, mute/unmute independence, and accurate participant list.
4. **Leave & Rejoin:** Leave from Device B, rejoin via the same invite link, confirm clean audio without duplicate participant entries.
5. **Network Interruption:** Toggle Airplane Mode / Wi-Fi off for ~5–10 seconds on Device B, restore it, and verify automatic or guided reconnection.
6. **Unauthorized Rejection:** In a third incognito tab, try joining with a wrong code and after closing the room; confirm clean rejection (`400`/`403`/`404`).
7. **Token Expiration:** Allow a test token to expire (or test with short TTL in staging) and confirm graceful refresh/rejoin UX with zero raw JWTs in UI/console.
8. Close the room on Device A and confirm `GET /api/talmud/rooms` no longer lists it as active.
