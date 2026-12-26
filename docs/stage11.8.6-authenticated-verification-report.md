# Stage 11.8.6 — Authenticated Admin Verification Report

Date: `2026-12-26`  
Preview URLs:
- Dev: `https://ais-dev-sjtos2arh3u2474kgqk24l-420734862318.europe-west2.run.app`
- Shared: `https://ais-pre-sjtos2arh3u2474kgqk24l-420734862318.europe-west2.run.app`  
Status: **BLOCKED** *(real signed-in browser session unavailable in this CLI container)*

## 1. What Was Verified Automated / Unauthenticated (Live Preview `http://127.0.0.1:3000`)

| Check | HTTP | Result | Status |
| --- | ---: | --- | --- |
| `GET /api/torah/admin?include=diagnostics` (unauthenticated) | **`401`** | `{"error":"unauthorized","message":"Administrator sign-in required."}` | **PASS** |
| `GET /api/torah/admin?include=diagnostics` (forged `Bearer invalid.jwt.token`) | **`401`** | `{"error":"unauthorized","message":"Session expired or invalid. Please sign in again."}` | **PASS** |
| Component/API unit coverage (`src/test/torah-stage11-8-2-admin-diagnostics-modal.test.tsx`) | — | `6/6` tests passed (5 sections, EN/KA/HE `dir="rtl"`, secret redaction, admin-only gate, diagnostic classifications) | **PASS** |

## 2. What Remains `BLOCKED` (Requires Real Interactive Browser Sessions)
No interactive browser with authenticated Supabase sessions (neither the authorized administrator `investingeorgia2022@gmail.com` nor a second non-admin user) exists in this CLI container. Authorization gates were **not** bypassed, mocked, or weakened.

## 3. Exact Manual Verification Steps (Run in Browser)

### A. Authorized Administrator Flow
1. Open the Preview URL and sign in as the authorized Torah administrator account (`investingeorgia2022@gmail.com`).
2. Confirm the Torah Admin Dashboard opens and displays live metrics (`Registered users`, Supabase / Service Role / LiveKit / Payments configuration status).
3. Click the **Diagnostics** button to open `TorahAdminDiagnosticsModal`.
4. Verify all **5 sections** load cleanly with no raw DB errors or stack traces:
   - **Environment** (`sefkyueigdnjgiirshll`, classification, runtime, env var presence only)
   - **Database** (17 expected public tables, private table isolation, RPC status)
   - **AI Providers** (Gemini / OpenAI configuration status)
   - **Chavruta / LiveKit / TTS**
   - **Authentication**
5. Switch UI language and confirm layout/copy in:
   - **Georgian (KA)**
   - **Hebrew (HE)** with **`dir="rtl"`**
   - **English (EN)**
6. Click **Refresh** and verify the timestamp updates (`GET /api/torah/admin?include=diagnostics` returns `200`).
7. Inspect DOM and Network response in DevTools: confirm **zero** API keys, tokens, passwords, service-role keys, or private user records appear.

### B. Non-Administrator Denial Flow
1. Open an incognito window and sign in with a **different, non-admin** Supabase user account.
2. Confirm the Admin navigation entry is hidden/inaccessible.
3. In DevTools Console (using that session's fetch context — do **not** paste tokens into chat), verify `GET /api/torah/admin` and `GET /api/torah/admin?include=diagnostics` return **`403`** (or `401` if signed out), never `200`.

### C. Sign-Off Record
Record date, tester, browser, screenshot confirmation (with no tokens/secrets visible), and pass/fail for A1–A7 and B1–B3 before promoting to GA.
