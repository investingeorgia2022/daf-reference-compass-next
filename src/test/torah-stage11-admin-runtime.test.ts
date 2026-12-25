// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureChavrutaRuntimeEnv,
  readChavrutaEnv,
  readCloudflareRequestEnv,
} from '@/server/chavrutaRoomStore';
import { verifyTorahAdmin } from '@/server/torahPlatformConfig';
import { handleTorahAdminGet } from '@/routes/api/torah/admin';

const ADMIN_ENV_KEYS = [
  'TORAH_ADMIN_EMAILS',
  'TORAH_ADMIN_USER_IDS',
  'TORAH_ADMIN_KEY',
  'CHAVRUTA_ADMIN_KEY',
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
] as const;

const TEST_TORAH_KEY = 'synthetic-torah-admin-key-not-real';
const TEST_CHAVRUTA_KEY = 'synthetic-chavruta-admin-key-not-real';
const TEST_ADMIN_UID = '11111111-1111-4111-8111-111111111111';
const TEST_OTHER_UID = '22222222-2222-4222-8222-222222222222';
const TEST_ADMIN_EMAIL = 'verified-admin@example.test';
const TEST_OTHER_EMAIL = 'member@example.test';

function makeCfRequest(
  url: string,
  env: Record<string, unknown>,
  headers?: Record<string, string>,
): Request {
  const req = new Request(url, headers ? { headers } : undefined);
  Object.defineProperty(req, 'runtime', {
    value: { cloudflare: { env } },
    configurable: true,
  });
  return req;
}

describe('Stage 11.3.1 — Cloudflare admin env forwarding & email verification', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const g = globalThis as Record<string, unknown>;
  let prevGlobalCfEnv: unknown;
  let prevRegisteredEnv: unknown;
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    prevGlobalCfEnv = g['__env__'];
    prevRegisteredEnv = g['__chavrutaRuntimeEnv__'];
    delete g['__env__'];
    delete g['__chavrutaRuntimeEnv__'];
    for (const k of ADMIN_ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (prevGlobalCfEnv === undefined) delete g['__env__'];
    else g['__env__'] = prevGlobalCfEnv;
    if (prevRegisteredEnv === undefined) delete g['__chavrutaRuntimeEnv__'];
    else g['__chavrutaRuntimeEnv__'] = prevRegisteredEnv;
    for (const k of ADMIN_ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    vi.restoreAllMocks();
  });

  it('forwards TORAH_ADMIN_EMAILS, TORAH_ADMIN_USER_IDS, TORAH_ADMIN_KEY, and CHAVRUTA_ADMIN_KEY from Cloudflare request env', async () => {
    const req = makeCfRequest('https://daf.linguavision.net/api/torah/admin', {
      TORAH_ADMIN_EMAILS: ` ${TEST_ADMIN_EMAIL} `,
      TORAH_ADMIN_USER_IDS: ` ${TEST_ADMIN_UID} `,
      TORAH_ADMIN_KEY: ` ${TEST_TORAH_KEY} `,
      CHAVRUTA_ADMIN_KEY: ` ${TEST_CHAVRUTA_KEY} `,
      UNRELATED_UNKNOWN_SECRET: 'must-not-be-forwarded',
    });

    const fromRead = readCloudflareRequestEnv(req);
    expect(fromRead?.['TORAH_ADMIN_EMAILS']).toBe(TEST_ADMIN_EMAIL);
    expect(fromRead?.['TORAH_ADMIN_USER_IDS']).toBe(TEST_ADMIN_UID);
    expect(fromRead?.['TORAH_ADMIN_KEY']).toBe(TEST_TORAH_KEY);
    expect(fromRead?.['CHAVRUTA_ADMIN_KEY']).toBe(TEST_CHAVRUTA_KEY);
    expect(fromRead?.['UNRELATED_UNKNOWN_SECRET']).toBeUndefined();

    const ensured = await ensureChavrutaRuntimeEnv(req);
    expect(ensured?.['TORAH_ADMIN_EMAILS']).toBe(TEST_ADMIN_EMAIL);
    expect(ensured?.['TORAH_ADMIN_USER_IDS']).toBe(TEST_ADMIN_UID);
    expect(ensured?.['TORAH_ADMIN_KEY']).toBe(TEST_TORAH_KEY);
    expect(ensured?.['CHAVRUTA_ADMIN_KEY']).toBe(TEST_CHAVRUTA_KEY);
    expect(readChavrutaEnv('TORAH_ADMIN_KEY', ensured)).toBe(TEST_TORAH_KEY);
    expect(readChavrutaEnv('CHAVRUTA_ADMIN_KEY', ensured)).toBe(TEST_CHAVRUTA_KEY);
  });

  it('fails closed when admin variables are missing and never leaks secret names/values on invalid keys', async () => {
    const unconfiguredReq = makeCfRequest('https://daf.linguavision.net/api/torah/admin', {});
    const resUnconfigured = await handleTorahAdminGet(unconfiguredReq);
    expect(resUnconfigured.status).toBe(503);
    const bodyUnconfigured = (await resUnconfigured.json()) as { error?: string };
    expect(bodyUnconfigured.error).toBe('admin_not_configured');

    const badKeyReq = makeCfRequest(
      'https://daf.linguavision.net/api/torah/admin',
      {
        TORAH_ADMIN_KEY: TEST_TORAH_KEY,
        TORAH_ADMIN_EMAILS: TEST_ADMIN_EMAIL,
        TORAH_ADMIN_USER_IDS: TEST_ADMIN_UID,
      },
      { 'x-torah-admin-key': 'wrong-key' },
    );
    const resBadKey = await handleTorahAdminGet(badKeyReq);
    expect(resBadKey.status).toBe(403);
    const rawBadKey = await resBadKey.text();
    expect(rawBadKey).toContain('admin_forbidden');
    expect(rawBadKey).not.toContain(TEST_TORAH_KEY);
    expect(rawBadKey).not.toContain(TEST_ADMIN_EMAIL);
    expect(rawBadKey).not.toContain(TEST_ADMIN_UID);

    const noAuthReq = makeCfRequest('https://daf.linguavision.net/api/torah/admin', {
      TORAH_ADMIN_KEY: TEST_TORAH_KEY,
    });
    const resNoAuth = await handleTorahAdminGet(noAuthReq);
    expect(resNoAuth.status).toBe(401);
  });

  it('preserves TORAH_ADMIN_KEY and CHAVRUTA_ADMIN_KEY verification through handleTorahAdminGet with Cloudflare env', async () => {
    const torahKeyReq = makeCfRequest(
      'https://daf.linguavision.net/api/torah/admin',
      { TORAH_ADMIN_KEY: TEST_TORAH_KEY },
      { 'x-torah-admin-key': TEST_TORAH_KEY },
    );
    const resTorah = await handleTorahAdminGet(torahKeyReq);
    expect(resTorah.status).toBe(200);
    const payloadTorah = (await resTorah.json()) as {
      ok?: boolean;
      admin?: { authMode?: string; role?: string };
    };
    expect(payloadTorah.ok).toBe(true);
    expect(payloadTorah.admin?.authMode).toBe('admin_key');
    expect(payloadTorah.admin?.role).toBe('admin');
    expect(JSON.stringify(payloadTorah)).not.toContain(TEST_TORAH_KEY);

    const chavrutaKeyReq = makeCfRequest(
      'https://daf.linguavision.net/api/torah/admin',
      { CHAVRUTA_ADMIN_KEY: TEST_CHAVRUTA_KEY },
      { 'x-torah-admin-key': TEST_CHAVRUTA_KEY },
    );
    const resChavruta = await handleTorahAdminGet(chavrutaKeyReq);
    expect(resChavruta.status).toBe(200);
    const payloadChavruta = (await resChavruta.json()) as {
      ok?: boolean;
      admin?: { authMode?: string };
    };
    expect(payloadChavruta.ok).toBe(true);
    expect(payloadChavruta.admin?.authMode).toBe('admin_key');
    expect(JSON.stringify(payloadChavruta)).not.toContain(TEST_CHAVRUTA_KEY);
  });

  it('requires confirmed Supabase email for TORAH_ADMIN_EMAILS while keeping UID-based admin access working', async () => {
    let mockedUser: Record<string, unknown> = {};

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify(mockedUser), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const baseEnv = {
      SUPABASE_URL: 'https://sefkyueigdnjgiirshll.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
      TORAH_ADMIN_EMAILS: TEST_ADMIN_EMAIL,
      TORAH_ADMIN_USER_IDS: TEST_ADMIN_UID,
    };

    const bearerReq = () =>
      new Request('https://daf.linguavision.net/api/torah/admin', {
        headers: { Authorization: 'Bearer header.payload.signature' },
      });

    // 1. Confirmed email in allowlist -> allowed
    mockedUser = {
      id: TEST_OTHER_UID,
      email: TEST_ADMIN_EMAIL,
      email_confirmed_at: '2026-12-24T12:00:00.000Z',
    };
    const confirmedRes = await verifyTorahAdmin(bearerReq(), baseEnv);
    expect(confirmedRes.ok).toBe(true);
    if (confirmedRes.ok) {
      expect(confirmedRes.admin.authMode).toBe('env_allowlist');
      expect(confirmedRes.admin.actorLabel).toBe(TEST_ADMIN_EMAIL);
    }

    // 2. Unconfirmed email matching allowlist -> denied
    mockedUser = {
      id: TEST_OTHER_UID,
      email: TEST_ADMIN_EMAIL,
      email_confirmed_at: null,
    };
    const unconfirmedRes = await verifyTorahAdmin(bearerReq(), baseEnv);
    expect(unconfirmedRes.ok).toBe(false);
    if (!unconfirmedRes.ok) {
      expect(unconfirmedRes.status).toBe(403);
      expect(unconfirmedRes.code).toBe('admin_forbidden');
    }

    // 3. Omitted email_confirmed_at matching allowlist -> denied
    mockedUser = {
      id: TEST_OTHER_UID,
      email: TEST_ADMIN_EMAIL,
    };
    const omittedConfirmRes = await verifyTorahAdmin(bearerReq(), baseEnv);
    expect(omittedConfirmRes.ok).toBe(false);
    if (!omittedConfirmRes.ok) {
      expect(omittedConfirmRes.status).toBe(403);
    }

    // 4. Valid UID in TORAH_ADMIN_USER_IDS without email_confirmed_at -> still allowed
    mockedUser = {
      id: TEST_ADMIN_UID,
      email: TEST_OTHER_EMAIL,
      email_confirmed_at: null,
    };
    const uidRes = await verifyTorahAdmin(bearerReq(), baseEnv);
    expect(uidRes.ok).toBe(true);
    if (uidRes.ok) {
      expect(uidRes.admin.authMode).toBe('env_allowlist');
      expect(uidRes.admin.actorUserId).toBe(TEST_ADMIN_UID);
    }

    // 5. Unauthorized verified user not in email/UID allowlist or torah_user_roles -> denied
    mockedUser = {
      id: TEST_OTHER_UID,
      email: TEST_OTHER_EMAIL,
      email_confirmed_at: '2026-12-24T12:00:00.000Z',
    };
    const unauthorizedRes = await verifyTorahAdmin(bearerReq(), baseEnv);
    expect(unauthorizedRes.ok).toBe(false);
    if (!unauthorizedRes.ok) {
      expect(unauthorizedRes.status).toBe(403);
      expect(unauthorizedRes.code).toBe('admin_forbidden');
    }
  });
});
