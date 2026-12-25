# Stage 11.4.1 — Preview Admin Access Diagnosis Report

- **Repository:** `daf-reference-compass-next`
- **Date:** 2026-12-24
- **Overall Status:** **BLOCKED** *(live browser session is unavailable to this CLI environment; no user identity or HTTP `200` admin response was fabricated)*
- **Scope:** Read-only diagnosis of Admin UI visibility, Supabase client project alignment, session flow, email confirmation behavior, and `GET /api/torah/admin` invocation.

---

## 1. Admin UI Visibility & Navigation Conditions

- **Entry point:** `TorahAiWorkspace` (mounted from `src/talmud/App.tsx` line 5690).
- **Admin button (`data-testid="torah-admin-toggle"`, `src/features/torahAi/TorahAiWorkspace.tsx` lines 935–949):**
  - Always rendered in the top workspace header bar — **not** hidden by a client-side role check.
  - Label displays `ადმინი` (`ka`), `Admin` (`en`), or `ניהול` (`he`) on `sm` and wider screens.
  - On narrow/mobile viewports (`< sm`), the text label is hidden (`hidden sm:inline`), leaving only the `<Shield />` icon next to the Account (`<User />`) button.
- **View mount (`src/features/torahAi/TorahAiWorkspace.tsx` lines 1286–1293):**
  - Clicking the toggle switches `activeView` to `'admin'` and renders `<TorahAdminPanel lang={lang} accessToken={accessToken} onClose={...} />`.
  - There is no client-side redirect or hidden gate preventing the panel from opening.

---

## 2. Supabase Project Verification (`sefkyueigdnjgiirshll`)

Inspected the built client bundle (`.output/public/assets/`), `src/features/torahAi/supabaseAuthSafe.ts`, and `src/integrations/supabase/client.ts`:

- **Client bundle configuration (confirmed without printing any key value):**
  - `VITE_SUPABASE_PROJECT_ID`: **`sefkyueigdnjgiirshll`**
  - `VITE_SUPABASE_URL`: **`https://sefkyueigdnjgiirshll.supabase.co`**
  - `VITE_SUPABASE_PUBLISHABLE_KEY`: present (format `sb_publishable_...`, value omitted).
- **Server config alignment:** `wrangler.jsonc` and `supabase/config.toml` both target `sefkyueigdnjgiirshll`.
- **Result:** Preview client authentication and server configuration point to the intended Supabase project **`sefkyueigdnjgiirshll`**.

---

## 3. Signed-In Session Verification (Why CLI Cannot See It)

- `src/integrations/supabase/client.ts` (line 70) passes `brokeredPreviewStorage()` (`src/integrations/supabase/previewAuthStorage.ts`) to Supabase Auth.
- On the AI Studio Preview domain (`ais-dev-sjtos2arh3u2474kgqk24l-420734862318.europe-west2.run.app`), `onPreviewZone` evaluates to `false`, so sessions are stored in **browser `localStorage`** inside the user's Preview origin.
- `TorahAiWorkspace` loads that session via `supabase.auth.getSession()` and `supabase.auth.onAuthStateChange(...)` (`lines 206–228`), storing `session.access_token` in React state as `accessToken`.
- **CLI limitation:** This CLI environment has no access to the user's browser `localStorage`, Preview cookies, or signed-in session, so it **cannot** read the current user, email, `email_confirmed_at`, or UID, and **must retain `BLOCKED` status**.

---

## 4. Email Confirmation & Admin Allowlist Behavior

- **Current user `email_confirmed_at`:** Cannot be read from CLI (`BLOCKED`).
- **Matches against `TORAH_ADMIN_USER_IDS` / `TORAH_ADMIN_EMAILS`:** Cannot be checked without the signed-in browser session and server allowlist values (`BLOCKED`). No secret values were inspected or revealed.
- **Authorization implementation (`src/server/torahAiAuth.ts` + `src/server/torahPlatformConfig.ts`):**
  1. `x-torah-admin-key` is checked **first** against `TORAH_ADMIN_KEY || CHAVRUTA_ADMIN_KEY` using constant-time equality. If the header is non-empty and wrong, `verifyTorahAdmin()` immediately returns HTTP `403 admin_forbidden` **even if a valid admin Bearer token is also present**.
  2. Otherwise, `Authorization: Bearer <token>` is verified via `supabase.auth.getUser(token)`.
  3. `TORAH_ADMIN_USER_IDS` (case-insensitive CSV) is checked **first** and works regardless of `email_confirmed_at`.
  4. `TORAH_ADMIN_EMAILS` (case-insensitive CSV) is checked **only when `emailConfirmed === true`** (non-empty `email_confirmed_at` from Supabase Auth).
  5. Otherwise, `torah_user_roles` is queried for `role = 'admin'`.
  6. If none match, the route fails closed with HTTP `403 admin_forbidden`.

---

## 5. `GET /api/torah/admin` Invocation Inspection

Inspected `src/features/torahAi/TorahAdminPanel.tsx` (lines 204–242):
- `authHeaders()` attaches:
  - `Authorization: Bearer ${accessToken}` when `accessToken` is present.
  - `x-torah-admin-key: ${adminKey.trim()}` when the password input is non-empty.
- `loadAdmin()` runs automatically on mount and whenever `authHeaders` changes (including after `accessToken` updates).
- Live unauthenticated check on `http://127.0.0.1:3000/api/torah/admin` confirmed HTTP `401` (`"Administrator sign-in required."`), proving the Preview server endpoint is live and configured to require authentication.

---

## 6. Root Causes & Potential Mismatches Identified

No single confirmed server-side configuration bug was found, because the signed-in session itself cannot be observed from CLI. However, **three concrete client/UX issues** can explain why a newly created Supabase account might fail or appear stuck when verifying Preview admin access:

1. **Silent unconfirmed sign-up (`src/features/torahAi/TorahAuthModal.tsx` lines 43–52):**
   After `supabase.auth.signUp()`, the modal immediately calls `onSuccess(); onClose();` **without checking whether `res.data.session` is `null`**. If Supabase email confirmation is enabled on `sefkyueigdnjgiirshll`, the user receives no confirmation notice and remains silently signed out (`accessToken = null`), causing `GET /api/torah/admin` to return HTTP `401`.
2. **Unconfirmed email denied by `TORAH_ADMIN_EMAILS` (`verifyTorahAdmin()`):**
   Since Stage 11.3.1, email-based admin access strictly requires a confirmed email (`email_confirmed_at`). If the new account's email is not yet confirmed in Supabase Auth, `TORAH_ADMIN_EMAILS` returns HTTP `403 admin_forbidden` (unless the user's UID is listed in `TORAH_ADMIN_USER_IDS`).
3. **Stale/wrong admin key input overrides valid Bearer session (`TorahAdminPanel.tsx` lines 204–209):**
   If anything is entered in the optional admin key box and **Apply** is clicked, `x-torah-admin-key` is sent alongside `Authorization: Bearer ...`. Because `verifyTorahAdmin()` evaluates the header first and returns `403` on mismatch without falling through, a mistyped key blocks an otherwise valid signed-in admin.
4. **Minor UI discoverability on mobile (`TorahAiWorkspace.tsx` line 946):**
   The Admin button shows only a `<Shield />` icon on screens narrower than `sm`.

---

## 7. Safe Manual Preview Verification Steps (No Secrets or Tokens in Chat)

1. **Confirm email status in Supabase:**
   In **Supabase Dashboard → Project `sefkyueigdnjgiirshll` → Authentication → Users**, locate your account and check:
   - Whether **Confirmed At** (`email_confirmed_at`) has a timestamp (if not, click the confirmation email or confirm via Supabase Dashboard).
   - Note the account's **User UID** if using `TORAH_ADMIN_USER_IDS`.
2. **Sign in inside the exact Preview origin:**
   Open `https://ais-dev-sjtos2arh3u2474kgqk24l-420734862318.europe-west2.run.app`, open **AI Torah Rabbi → Account** (person icon), and sign in with email/password or magic link. Confirm your email address is shown in the Account panel (proving `accessToken` is loaded).
3. **Verify the Admin panel request:**
   Click **Admin** (`<Shield />` icon next to Account) **with the admin key input left blank**, then inspect the Browser DevTools **Network** tab for `GET /api/torah/admin`:
   - **HTTP `200`:** Signed-in admin verification succeeded (`authMode` will be `env_allowlist` or `supabase_role`).
   - **HTTP `401`:** Session is missing or expired (sign out and sign back in; if you used Sign Up, confirm your email first).
   - **HTTP `403`:** Session is valid, but either `email_confirmed_at` is missing for `TORAH_ADMIN_EMAILS`, the email/UID does not match your Settings → Secrets value (check exact spelling/whitespace/CSV formatting), or a wrong value is typed in the admin key box.
4. **Report back only the HTTP status code** (`200`, `401`, or `403`) and the short non-secret error message text — **never paste tokens, passwords, or keys into chat**.

---

## 8. Confirmation

- **Overall Stage 11.4.1 Status:** **BLOCKED** (manual Preview browser verification still needed for live HTTP `200`).
- **No secrets** were printed, revealed, or modified.
- **No source files** were changed (no auth weakening, no automatic admin grant).
- **No database records, migrations, DNS records, deployments, or production settings** were modified.
