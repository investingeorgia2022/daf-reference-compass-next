# Stage 11.8.8 — LiveKit Two-Participant Verification

Date: `2026-12-26`  
Overall Status: **`BLOCKED`** *(two independent authorized test participants on separate browsers/devices with audio hardware are unavailable in this CLI container)*

## 1. Check-by-Check Status

| # | Verification Item | Status | Evidence |
| ---: | --- | --- | --- |
| 1 | LiveKit server-side readiness probe | **PASS *(Stage 11.8.7)*** | `GET /api/talmud/rooms` returned HTTP **`200`** with `livekitConfigured: true`, `roomWsSupported: true`, `rooms: []` (no tokens or secrets exposed). |
| 2 | Invalid room-join payload rejection | **PASS *(Stage 11.8.7)*** | `POST /api/talmud/rooms-join` (invalid payload) returned HTTP **`400`**. |
| 3 | Room creation from Chavruta UI | **BLOCKED** | Requires live browser session. |
| 4 | Two independent participants joining the same room | **BLOCKED** | Requires two independent authorized sessions/devices. |
| 5 | Microphone permission flow (grant / deny / retry) | **BLOCKED** | Requires interactive browser audio permissions. |
| 6 | Two-way audio & independent mute/unmute | **BLOCKED** | Requires two live participants with microphones/speakers. |
| 7 | Leave and clean rejoin | **BLOCKED** | Requires two live sessions. |
| 8 | Network interruption & automatic/guided reconnection | **BLOCKED** | Requires live WebRTC transport. |
| 9 | Token expiration & refresh/rejoin UX | **BLOCKED** | Requires live LiveKit token lifecycle. |
| 10 | Unauthorized join rejection (wrong code / closed room) | **BLOCKED *(live two-session)*** | Invalid empty payload verified `400`; full wrong-code and closed-room checks require a live room test. |

No LiveKit API keys, secrets, or participant tokens were exposed or printed.

## 2. Exact Manual Closure Checklist (Two Separate Devices / Browsers)

1. **Device A (Host):** Open Preview, create a Chavruta room, grant microphone permission, and copy the room invite link/code.
2. **Device B (Guest):** Open the invite link in a separate browser or device (ideally on a separate network), enter a display name, grant microphone permission, and join.
3. Verify **bidirectional audio**, independent mute/unmute toggles, and accurate participant list on both devices.
4. **Leave & Rejoin:** Leave the room from Device B, rejoin with the same invite link, and confirm clean audio with no duplicate participant entries.
5. **Network Drop & Reconnect:** Disable Wi-Fi / enable Airplane Mode on Device B for 5–10 seconds, restore connectivity, and verify clean reconnection and resumed audio.
6. **Unauthorized Rejection:** In a third incognito tab, attempt joining with an invalid room code and again after the room is closed; confirm clean rejection (`400`/`403`/`404`).
7. **Token Expiration:** Test with an expired token (or short TTL in a staging project) and verify graceful rejoin UX with zero raw JWTs shown in UI or console logs.
8. Close the room from Device A and confirm `GET /api/talmud/rooms` no longer lists it as active.
9. Record tester names, date, devices/browsers, network types, and pass/fail result per item.
