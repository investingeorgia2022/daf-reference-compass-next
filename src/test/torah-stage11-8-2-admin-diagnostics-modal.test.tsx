import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { handleTorahAdminGet } from '@/routes/api/torah/admin';
import {
  buildAdminDiagnosticsReport,
  resetIsolatePlatformStateForTest,
} from '@/server/torahPlatformConfig';
import { TorahAdminDiagnosticsModal } from '@/features/torahAi/TorahAdminDiagnosticsModal';
import type { TorahAdminDiagnosticsReport } from '@/features/torahAi/torahPlatformTypes';

const TEST_SECRETS = {
  SUPABASE_URL: 'https://sefkyueigdnjgiirshll.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake_public_value_1182',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_DO_NOT_LEAK_SERVICE_ROLE_1182',
  TORAH_ADMIN_KEY: 'SUPER_SECRET_TORAH_ADMIN_KEY_1182',
  CHAVRUTA_ADMIN_KEY: 'SUPER_SECRET_CHAVRUTA_ADMIN_KEY_1182',
  GEMINI_API_KEY: 'AIza_DO_NOT_LEAK_GEMINI_KEY_1182',
  OPENAI_API_KEY: 'sk-DO_NOT_LEAK_OPENAI_KEY_1182',
  LIVEKIT_URL: 'wss://livekit.example.test',
  LIVEKIT_API_KEY: 'API_KEY_DO_NOT_LEAK_LIVEKIT_1182',
  LIVEKIT_API_SECRET: 'SECRET_DO_NOT_LEAK_LIVEKIT_1182',
  STRIPE_SECRET_KEY: 'sk_live_DO_NOT_LEAK_STRIPE_1182',
  TORAH_ADMIN_EMAILS: 'admin-secret@example.test',
  TORAH_ADMIN_USER_IDS: '11111111-1111-4111-8111-111111111111',
  APP_URL: 'https://ais-dev-sjtos2arh3u2474kgqk24l-420734862318.europe-west2.run.app',
} as const;

const RAW_DB_ERROR_LEAK = 'SENSITIVE_SQL_DETAIL_NEVER_EXPOSE_1182';

const ADMIN_ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'TORAH_ADMIN_KEY',
  'CHAVRUTA_ADMIN_KEY',
  'TORAH_ADMIN_EMAILS',
  'TORAH_ADMIN_USER_IDS',
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'STRIPE_SECRET_KEY',
  'PADDLE_API_KEY',
  'APP_URL',
] as const;

function jsonRes(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      ...extraHeaders,
    },
  });
}

function countRes(count: number, status = 200): Response {
  const range = count === 0 ? '*/0' : `0-${count - 1}/${count}`;
  return new Response(null, {
    status,
    headers: { 'content-range': range },
  });
}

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

function extractHeaders(init?: RequestInit, input?: RequestInfo | URL): Headers {
  if (init?.headers) return new Headers(init.headers);
  if (input instanceof Request) return new Headers(input.headers);
  return new Headers();
}

function extractUrl(input: RequestInfo | URL): URL {
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  return new URL(raw);
}

interface MockDbOptions {
  publicCounts?: Record<string, number>;
  missingTables?: string[];
  permissionDeniedTables?: string[];
  tempErrorTables?: string[];
  unblockedPrivateTables?: string[];
  rpcStatus?: 'ok' | 'missing' | 'permission_error';
  activeRooms?: number;
  settingsRow?: Record<string, unknown> | null;
  authUser?: Record<string, unknown> | null;
}

function installDiagnosticFetchMock(options: MockDbOptions = {}) {
  const recordedRequests: Array<{ method: string; path: string }> = [];
  const publicCounts = options.publicCounts ?? {
    torah_source_chunks: 42,
    torah_curated_content: 7,
  };
  const missingSet = new Set(options.missingTables ?? []);
  const permSet = new Set(options.permissionDeniedTables ?? []);
  const tempSet = new Set(options.tempErrorTables ?? []);
  const unblockedSet = new Set(options.unblockedPrivateTables ?? []);

  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = extractUrl(input);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = extractHeaders(init, input);
    const apiKey = headers.get('apikey') ?? '';
    const isAnonCall = apiKey === TEST_SECRETS.SUPABASE_PUBLISHABLE_KEY;

    recordedRequests.push({ method, path: url.pathname });

    if (url.pathname === '/auth/v1/user') {
      if (!options.authUser) {
        return jsonRes({ message: 'Invalid JWT' }, 401);
      }
      return jsonRes(options.authUser, 200);
    }

    if (url.pathname === '/rest/v1/rpc/match_torah_sources') {
      if (options.rpcStatus === 'missing') {
        return jsonRes(
          { code: 'PGRST202', message: `Could not find function ${RAW_DB_ERROR_LEAK}` },
          404,
        );
      }
      if (options.rpcStatus === 'permission_error') {
        return jsonRes(
          { code: '42501', message: `permission denied ${RAW_DB_ERROR_LEAK}` },
          403,
        );
      }
      return jsonRes([], 200);
    }

    const match = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
    const table = match?.[1];
    if (table) {
      if (table === 'torah_platform_settings' && method === 'GET' && !isAnonCall) {
        return jsonRes(options.settingsRow ?? null, 200);
      }

      if (table === 'torah_user_roles' && method === 'GET' && !isAnonCall && url.searchParams.has('user_id')) {
        return jsonRes([], 200);
      }

      if (isAnonCall) {
        const isPublic = table === 'torah_source_chunks' || table === 'torah_curated_content';
        if (!isPublic && !unblockedSet.has(table)) {
          return jsonRes(
            { code: '42501', message: `permission denied for table ${table} ${RAW_DB_ERROR_LEAK}` },
            401,
          );
        }
        return method === 'HEAD' ? countRes(0) : jsonRes([], 200);
      }

      if (missingSet.has(table)) {
        return jsonRes(
          { code: 'PGRST205', message: `Could not find the table ${table} ${RAW_DB_ERROR_LEAK}` },
          404,
        );
      }
      if (permSet.has(table)) {
        return jsonRes(
          { code: '42501', message: `permission denied for table ${table} ${RAW_DB_ERROR_LEAK}` },
          403,
        );
      }
      if (tempSet.has(table)) {
        return jsonRes(
          { code: '57014', message: `statement timeout ${RAW_DB_ERROR_LEAK}` },
          500,
        );
      }

      if (table in publicCounts) {
        return method === 'HEAD' ? countRes(publicCounts[table]!) : jsonRes([], 200);
      }
      if (table === 'chavruta_rooms' && url.searchParams.get('closed_at') === 'is.null') {
        return countRes(options.activeRooms ?? 2);
      }
      return method === 'HEAD' ? countRes(0) : jsonRes([], 200);
    }

    return jsonRes({ code: 'PGRST205', message: RAW_DB_ERROR_LEAK }, 404);
  });

  return { spy, recordedRequests };
}

function assertZeroDbWrites(recordedRequests: Array<{ method: string; path: string }>) {
  for (const req of recordedRequests) {
    if (!req.path.startsWith('/rest/v1/')) continue;
    const isReadOnlyRpc = req.method === 'POST' && req.path === '/rest/v1/rpc/match_torah_sources';
    expect(
      req.method === 'GET' || req.method === 'HEAD' || isReadOnlyRpc,
      `Unexpected non-read-only request: ${req.method} ${req.path}`,
    ).toBe(true);
  }
}

function assertNoSecretLeakage(serialized: string) {
  const sensitiveValues = [
    TEST_SECRETS.SUPABASE_SERVICE_ROLE_KEY,
    TEST_SECRETS.TORAH_ADMIN_KEY,
    TEST_SECRETS.CHAVRUTA_ADMIN_KEY,
    TEST_SECRETS.GEMINI_API_KEY,
    TEST_SECRETS.OPENAI_API_KEY,
    TEST_SECRETS.LIVEKIT_API_KEY,
    TEST_SECRETS.LIVEKIT_API_SECRET,
    TEST_SECRETS.STRIPE_SECRET_KEY,
    TEST_SECRETS.TORAH_ADMIN_EMAILS,
    TEST_SECRETS.TORAH_ADMIN_USER_IDS,
    RAW_DB_ERROR_LEAK,
  ];
  for (const secret of sensitiveValues) {
    expect(serialized).not.toContain(secret);
  }
}

describe('Stage 11.8.2 — Secure Admin Diagnostics API & Report', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const g = globalThis as Record<string, unknown>;
  let prevGlobalCfEnv: unknown;
  let prevRegisteredEnv: unknown;

  beforeEach(() => {
    resetIsolatePlatformStateForTest();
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

  it('denies unauthenticated GET /api/torah/admin?include=diagnostics with 401', async () => {
    const { recordedRequests } = installDiagnosticFetchMock();
    const req = makeCfRequest('https://daf.linguavision.net/api/torah/admin?include=diagnostics', {
      ...TEST_SECRETS,
    });
    const res = await handleTorahAdminGet(req);
    expect(res.status).toBe(401);
    const body = await res.text();
    assertNoSecretLeakage(body);
    expect(recordedRequests.length).toBe(0);
  });

  it('denies authenticated non-admin user with 403 and performs zero diagnostic probes', async () => {
    const { recordedRequests } = installDiagnosticFetchMock({
      authUser: {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'member@example.test',
        email_confirmed_at: '2026-12-24T12:00:00.000Z',
      },
    });
    const req = makeCfRequest(
      'https://daf.linguavision.net/api/torah/admin?include=diagnostics',
      { ...TEST_SECRETS },
      { Authorization: 'Bearer header.payload.signature' },
    );
    const res = await handleTorahAdminGet(req);
    expect(res.status).toBe(403);
    const body = await res.text();
    assertNoSecretLeakage(body);
    assertZeroDbWrites(recordedRequests);
    expect(recordedRequests.some((r) => r.path.includes('match_torah_sources'))).toBe(false);
  });

  it('returns healthy 5-section diagnostics for authorized admin with zero writes and zero secret leakage', async () => {
    const { recordedRequests } = installDiagnosticFetchMock({
      publicCounts: { torah_source_chunks: 120, torah_curated_content: 9 },
      activeRooms: 3,
    });

    const req = makeCfRequest(
      'https://daf.linguavision.net/api/torah/admin?include=diagnostics',
      { ...TEST_SECRETS },
      { 'x-torah-admin-key': TEST_SECRETS.TORAH_ADMIN_KEY },
    );

    const res = await handleTorahAdminGet(req);
    expect(res.status).toBe(200);
    const raw = await res.text();
    assertNoSecretLeakage(raw);
    assertZeroDbWrites(recordedRequests);

    const payload = JSON.parse(raw) as { ok: boolean; diagnostics: TorahAdminDiagnosticsReport };
    expect(payload.ok).toBe(true);
    const d = payload.diagnostics;

    expect(d.overallStatus).toBe('healthy');
    expect(d.environment.supabaseProjectRef).toBe('sefkyueigdnjgiirshll');
    expect(d.environment.supabaseUrl).toBe('https://sefkyueigdnjgiirshll.supabase.co');
    expect(d.environment.classification).toBe('production');
    expect(d.environment.envPresence.length).toBeGreaterThanOrEqual(10);

    expect(d.database.tables).toHaveLength(17);
    expect(d.database.matchTorahSourcesRpc.available).toBe(true);
    expect(d.database.rlsSummary).toEqual({
      verifiedBlockedCount: 15,
      privateTableCount: 15,
      status: 'healthy',
    });

    const chunks = d.database.tables.find((t) => t.name === 'torah_source_chunks');
    const curated = d.database.tables.find((t) => t.name === 'torah_curated_content');
    expect(chunks?.rowCount).toBe(120);
    expect(curated?.rowCount).toBe(9);

    const privateTables = d.database.tables.filter((t) => t.visibility === 'private');
    expect(privateTables).toHaveLength(15);
    for (const tbl of privateTables) {
      expect(tbl.rowCount).toBeNull();
      expect(tbl.rlsEnabled).toBe(true);
    }

    expect(d.aiProviders.status).toBe('healthy');
    expect(d.realtime.livekitStatus).toBe('healthy');
    expect(d.realtime.ttsStatus).toBe('healthy');
    expect(d.realtime.chavrutaRoomsActive).toBe(3);
    expect(d.auth.adminAuthorized).toBe(true);
    expect(d.auth.authMode).toBe('admin_key');
    expect(d.auth.status).toBe('healthy');
  });

  it('classifies missing table, permission error, temp failure, exposed private table, and missing provider keys accurately', async () => {
    const { recordedRequests } = installDiagnosticFetchMock({
      missingTables: ['torah_curated_content'],
      permissionDeniedTables: ['torah_admin_audit_log'],
      tempErrorTables: ['torah_study_events'],
      unblockedPrivateTables: ['torah_ai_sessions'],
      rpcStatus: 'missing',
    });

    const report = await buildAdminDiagnosticsReport(
      {
        actorLabel: 'admin-key',
        actorUserId: null,
        role: 'admin',
        authMode: 'admin_key',
      },
      {
        SUPABASE_URL: TEST_SECRETS.SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY: TEST_SECRETS.SUPABASE_PUBLISHABLE_KEY,
        SUPABASE_SERVICE_ROLE_KEY: TEST_SECRETS.SUPABASE_SERVICE_ROLE_KEY,
        LIVEKIT_URL: TEST_SECRETS.LIVEKIT_URL,
        LIVEKIT_API_KEY: TEST_SECRETS.LIVEKIT_API_KEY,
        // Missing GEMINI_API_KEY, OPENAI_API_KEY, LIVEKIT_API_SECRET
      },
    );

    assertZeroDbWrites(recordedRequests);
    assertNoSecretLeakage(JSON.stringify(report));

    expect(report.database.tables.find((t) => t.name === 'torah_curated_content')?.health).toBe(
      'unavailable',
    );
    expect(report.database.tables.find((t) => t.name === 'torah_admin_audit_log')?.health).toBe(
      'blocked',
    );
    expect(report.database.tables.find((t) => t.name === 'torah_study_events')?.health).toBe(
      'warning',
    );
    const sessions = report.database.tables.find((t) => t.name === 'torah_ai_sessions');
    expect(sessions?.rlsEnabled).toBe(false);
    expect(sessions?.health).toBe('warning');
    expect(report.database.rlsSummary.status).toBe('warning');
    expect(report.database.matchTorahSourcesRpc.available).toBe(false);
    expect(report.database.matchTorahSourcesRpc.health).toBe('unavailable');

    expect(report.aiProviders.status).toBe('unavailable');
    expect(report.aiProviders.providers.find((p) => p.provider === 'gemini')?.errorCategory).toBe(
      'missing_key',
    );
    expect(report.realtime.livekitStatus).toBe('warning');
    expect(report.realtime.ttsStatus).toBe('unavailable');
  }, 20_000);
});

describe('Stage 11.8.2 — TorahAdminDiagnosticsModal UI (EN / KA / HE)', () => {
  const sampleReport: TorahAdminDiagnosticsReport = {
    generatedAt: '2026-12-26T18:00:00.000Z',
    overallStatus: 'warning',
    environment: {
      supabaseUrl: 'https://sefkyueigdnjgiirshll.supabase.co',
      supabaseProjectRef: 'sefkyueigdnjgiirshll',
      classification: 'production',
      hostingRuntime: 'ai_studio_preview',
      envPresence: [
        { name: 'SUPABASE_URL', scope: 'public', present: true, required: true },
        { name: 'SUPABASE_SERVICE_ROLE_KEY', scope: 'server', present: true, required: true },
        { name: 'OPENAI_API_KEY', scope: 'server', present: false, required: false },
      ],
      status: 'healthy',
    },
    database: {
      tables: [
        {
          name: 'torah_source_chunks',
          visibility: 'public',
          status: 'empty',
          rlsEnabled: true,
          rowCount: 0,
          health: 'healthy',
        },
        {
          name: 'torah_ai_sessions',
          visibility: 'private',
          status: 'ok',
          rlsEnabled: true,
          rowCount: null,
          health: 'healthy',
        },
      ],
      matchTorahSourcesRpc: { available: true, status: 'ok', health: 'healthy' },
      rlsSummary: { verifiedBlockedCount: 15, privateTableCount: 15, status: 'healthy' },
      status: 'healthy',
    },
    aiProviders: {
      defaultProvider: 'gemini',
      fallbackProvider: 'openai',
      providers: [
        {
          provider: 'gemini',
          configured: true,
          enabled: true,
          model: 'gemini-2.5-flash',
          status: 'healthy',
          errorCategory: 'none',
        },
        {
          provider: 'openai',
          configured: false,
          enabled: false,
          model: 'gpt-4o-mini',
          status: 'unavailable',
          errorCategory: 'missing_key',
        },
      ],
      status: 'warning',
    },
    realtime: {
      livekitConfigured: true,
      livekitStatus: 'healthy',
      ttsConfigured: true,
      ttsStatus: 'healthy',
      chavrutaRoomsStatus: 'healthy',
      chavrutaRoomsActive: 1,
      status: 'healthy',
    },
    auth: {
      adminAuthorized: true,
      authMode: 'env_allowlist',
      adminEndpointStatus: 'healthy',
      sessionEndpointStatus: 'healthy',
      status: 'healthy',
    },
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all 5 sections in EN, KA, and HE (dir="rtl") without exposing secrets', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonRes({ ok: true, diagnostics: sampleReport }, 200),
    );

    const { rerender, unmount } = render(
      <TorahAdminDiagnosticsModal
        lang="en"
        open={true}
        authHeaders={() => ({ Authorization: 'Bearer fake-token' })}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-section-environment')).toBeTruthy();
    });
    const modalEn = screen.getByTestId('torah-admin-diagnostics-modal');
    expect(modalEn.getAttribute('dir')).toBe('ltr');
    expect(screen.getByText('Secure Diagnostics Report')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-section-database')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-section-ai')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-section-realtime')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-section-auth')).toBeTruthy();
    expect(screen.getByTestId('diagnostics-timestamp')).toBeTruthy();
    expect(modalEn.textContent).toContain('sefkyueigdnjgiirshll');
    expect(modalEn.textContent).toContain('Healthy');
    expect(modalEn.textContent).toContain('Warning');
    expect(modalEn.textContent).toContain('Unavailable');
    assertNoSecretLeakage(modalEn.textContent ?? '');

    rerender(
      <TorahAdminDiagnosticsModal
        lang="ka"
        open={true}
        authHeaders={() => ({ Authorization: 'Bearer fake-token' })}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('უსაფრთხო დიაგნოსტიკის ანგარიში')).toBeTruthy();
    });
    expect(screen.getByTestId('torah-admin-diagnostics-modal').getAttribute('dir')).toBe('ltr');
    expect(screen.getByText('გარემო')).toBeTruthy();
    expect(screen.getByText('მონაცემთა ბაზა')).toBeTruthy();

    rerender(
      <TorahAdminDiagnosticsModal
        lang="he"
        open={true}
        authHeaders={() => ({ Authorization: 'Bearer fake-token' })}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText('דוח אבחון מאובטח')).toBeTruthy();
    });
    expect(screen.getByTestId('torah-admin-diagnostics-modal').getAttribute('dir')).toBe('rtl');
    expect(screen.getByText('סביבה')).toBeTruthy();
    expect(screen.getByText('בסיס נתונים')).toBeTruthy();

    unmount();
  });

  it('refreshes on button click, closes on Escape/button, and hides stale report on 403', async () => {
    let callCount = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        return jsonRes({ ok: true, diagnostics: sampleReport }, 200);
      }
      return jsonRes({ error: 'admin_forbidden', message: 'Forbidden' }, 403);
    });
    const onClose = vi.fn();

    render(
      <TorahAdminDiagnosticsModal
        lang="en"
        open={true}
        authHeaders={() => ({ Authorization: 'Bearer fake-token' })}
        onClose={onClose}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-section-environment')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('diagnostics-refresh-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-error')).toBeTruthy();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('diagnostics-section-environment')).toBeNull();
    expect(screen.getByTestId('diagnostics-error').textContent).toContain(
      'Administrator authorization could not be verified.',
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('diagnostics-close-btn'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
