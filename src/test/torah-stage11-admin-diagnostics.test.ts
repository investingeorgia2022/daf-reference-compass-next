import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyAdminDbError,
  getPlatformAdminStats,
  resetIsolatePlatformStateForTest,
} from '../server/torahPlatformConfig';

type TableHandler = (
  url: URL,
  init?: RequestInit,
) => Response | Promise<Response>;

const TEST_ENV = {
  SUPABASE_URL: 'https://test-project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'test-anon-key-placeholder',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-placeholder',
};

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
    headers: {
      'content-range': range,
    },
  });
}

function installSupabaseFetchMock(handlers: Record<string, TableHandler>) {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const url = new URL(rawUrl);

    if (url.pathname === '/auth/v1/admin/users') {
      return jsonRes({ users: [] }, 200, { 'x-total-count': '3' });
    }

    const match = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
    const table = match?.[1];
    if (table) {
      const handler = handlers[table];
      if (handler) return handler(url, init);
    }

    return jsonRes(
      { code: 'PGRST205', message: 'Could not find the table in the schema cache' },
      404,
    );
  });
  return spy;
}

function emptyTableHandlers(): Record<string, TableHandler> {
  return {
    torah_platform_settings: () => jsonRes(null, 200),
    torah_usage_events: () => jsonRes([], 200),
    torah_study_events: () => countRes(0),
    chavruta_rooms: () => countRes(0),
    torah_chavruta_saved_discussions: () => countRes(0),
    torah_admin_audit_log: () => jsonRes([], 200),
  };
}

interface MockChavrutaRoom {
  id: string;
  closed_at: number | null;
  expires_at: number;
}

function filterRoomsByPostgrestParams(rooms: MockChavrutaRoom[], url: URL): MockChavrutaRoom[] {
  const closedFilter = url.searchParams.get('closed_at');
  const expiresFilter = url.searchParams.get('expires_at');

  return rooms.filter((room) => {
    if (closedFilter === 'is.null' && room.closed_at !== null) return false;
    if (expiresFilter && expiresFilter.startsWith('gt.')) {
      const threshold = Number(expiresFilter.slice(3));
      if (!Number.isFinite(threshold) || !(room.expires_at > threshold)) return false;
    }
    return true;
  });
}

beforeEach(() => {
  resetIsolatePlatformStateForTest();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('classifyAdminDbError', () => {
  it('classifies missing table / schema-cache errors accurately', () => {
    expect(classifyAdminDbError({ code: '42P01', message: 'relation "x" does not exist' })).toBe(
      'missing_table',
    );
    expect(classifyAdminDbError({ code: 'PGRST205', message: 'schema cache miss' })).toBe(
      'missing_table',
    );
    expect(classifyAdminDbError({ code: 'PGRST204', message: 'column missing' })).toBe(
      'missing_table',
    );
    expect(classifyAdminDbError({ code: 'PGRST202', message: 'function missing' })).toBe(
      'missing_table',
    );
    expect(
      classifyAdminDbError({
        message: "Could not find the table 'public.torah_usage_events' in the schema cache",
      }),
    ).toBe('missing_table');
  });

  it('classifies permission and authentication errors accurately', () => {
    expect(classifyAdminDbError({ code: '42501', message: 'permission denied' })).toBe(
      'permission_error',
    );
    expect(classifyAdminDbError({ code: 'PGRST301', message: 'JWT expired' })).toBe(
      'permission_error',
    );
    expect(classifyAdminDbError({ status: 401, message: 'unauthorized' })).toBe(
      'permission_error',
    );
    expect(classifyAdminDbError({ status: 403, message: 'forbidden' })).toBe('permission_error');
    expect(classifyAdminDbError({ message: 'new row violates row-level security policy' })).toBe(
      'permission_error',
    );
  });

  it('classifies network, timeout, and unknown errors as temporary_error', () => {
    expect(classifyAdminDbError({ code: '57014', message: 'statement timeout' })).toBe(
      'temporary_error',
    );
    expect(classifyAdminDbError({ status: 500, message: 'internal error' })).toBe(
      'temporary_error',
    );
    expect(classifyAdminDbError(new TypeError('fetch failed'))).toBe('temporary_error');
    expect(classifyAdminDbError(null)).toBe('temporary_error');
    expect(classifyAdminDbError('unexpected')).toBe('temporary_error');
  });
});

describe('getPlatformAdminStats — Stage 11.7 diagnostics & room accuracy', () => {
  it('marks all sources as not_configured (not migrationRequired) when service role is missing', async () => {
    const { stats, auditLog } = await getPlatformAdminStats({
      SUPABASE_URL: TEST_ENV.SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: TEST_ENV.SUPABASE_PUBLISHABLE_KEY,
    });

    expect(stats.dataSource).toBe('runtime_only');
    expect(stats.migrationRequired).toBe(false);
    expect(stats.rateLimitScope).toBe('isolate_memory');
    expect(auditLog).toEqual([]);
    for (const key of [
      'usageEvents',
      'auditLog',
      'studyEvents',
      'chavrutaDiscussions',
      'chavrutaRooms',
    ] as const) {
      expect(stats.diagnostics[key]).toEqual({
        key,
        status: 'not_configured',
        rowCount: null,
      });
    }
    expect(stats.aiRequests24h).toBeNull();
    expect(stats.chavrutaRoomsActive).toBeNull();
  });

  it('returns valid zeros and status empty (never migrationRequired) when all tables are empty', async () => {
    installSupabaseFetchMock(emptyTableHandlers());

    const { stats, auditLog } = await getPlatformAdminStats(TEST_ENV);

    expect(stats.dataSource).toBe('supabase');
    expect(stats.migrationRequired).toBe(false);
    expect(stats.rateLimitScope).toBe('supabase_shared');
    expect(stats.activeUsers24h).toBe(0);
    expect(stats.guestRequests24h).toBe(0);
    expect(stats.aiRequests24h).toBe(0);
    expect(stats.teacherLessons24h).toBe(0);
    expect(stats.dailyHalachot24h).toBe(0);
    expect(stats.deepStudy24h).toBe(0);
    expect(stats.quotaBlocked24h).toBe(0);
    expect(stats.learningEvents24h).toBe(0);
    expect(stats.chavrutaRoomsActive).toBe(0);
    expect(stats.chavrutaDiscussionsSaved).toBe(0);
    expect(stats.promptTokens24h).toBeNull();
    expect(stats.completionTokens24h).toBeNull();
    expect(auditLog).toEqual([]);
    for (const provider of stats.providers) {
      expect(provider.requests24h).toBe(0);
      expect(provider.errors24h).toBe(0);
      expect(provider.timeouts24h).toBe(0);
      expect(provider.avgLatencyMs).toBeNull();
    }
    for (const key of [
      'usageEvents',
      'auditLog',
      'studyEvents',
      'chavrutaDiscussions',
      'chavrutaRooms',
    ] as const) {
      expect(stats.diagnostics[key]).toEqual({
        key,
        status: 'empty',
        rowCount: 0,
      });
    }
  });

  it('reports missing_table and migrationRequired=true when usage table is missing', async () => {
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      torah_usage_events: () =>
        jsonRes(
          {
            code: 'PGRST205',
            message: "Could not find the table 'public.torah_usage_events' in the schema cache",
          },
          404,
        ),
    });

    const { stats } = await getPlatformAdminStats(TEST_ENV);

    expect(stats.migrationRequired).toBe(true);
    expect(stats.rateLimitScope).toBe('isolate_memory');
    expect(stats.diagnostics.usageEvents).toEqual({
      key: 'usageEvents',
      status: 'missing_table',
      rowCount: null,
    });
    expect(stats.aiRequests24h).toBeNull();
    expect(stats.activeUsers24h).toBeNull();
    expect(stats.diagnostics.auditLog.status).toBe('empty');
    expect(stats.chavrutaRoomsActive).toBe(0);
  });

  it('reports missing_table and migrationRequired=true when audit table is missing', async () => {
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      torah_admin_audit_log: () =>
        jsonRes({ code: '42P01', message: 'relation "torah_admin_audit_log" does not exist' }, 404),
    });

    const { stats, auditLog } = await getPlatformAdminStats(TEST_ENV);

    expect(stats.migrationRequired).toBe(true);
    expect(auditLog).toEqual([]);
    expect(stats.diagnostics.auditLog).toEqual({
      key: 'auditLog',
      status: 'missing_table',
      rowCount: null,
    });
    expect(stats.diagnostics.usageEvents.status).toBe('empty');
    expect(stats.aiRequests24h).toBe(0);
  });

  it('reports permission_error without setting migrationRequired and without leaking raw error text', async () => {
    const secretFragment = 'SENSITIVE_SQL_OR_KEY_DO_NOT_LEAK_9876';
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      torah_usage_events: () =>
        jsonRes({ code: '42501', message: `permission denied for ${secretFragment}` }, 403),
      torah_admin_audit_log: () =>
        jsonRes({ code: '42501', message: `permission denied for ${secretFragment}` }, 403),
    });

    const result = await getPlatformAdminStats(TEST_ENV);
    const serialized = JSON.stringify(result);

    expect(result.stats.migrationRequired).toBe(false);
    expect(result.stats.diagnostics.usageEvents).toEqual({
      key: 'usageEvents',
      status: 'permission_error',
      rowCount: null,
    });
    expect(result.stats.diagnostics.auditLog).toEqual({
      key: 'auditLog',
      status: 'permission_error',
      rowCount: null,
    });
    expect(result.stats.aiRequests24h).toBeNull();
    expect(serialized).not.toContain(secretFragment);
  });

  it('reports temporary_error without setting migrationRequired on network or DB failures', async () => {
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      torah_study_events: () => {
        throw new TypeError('network reset internal-host-secret');
      },
      torah_chavruta_saved_discussions: () =>
        jsonRes({ code: '57014', message: 'canceling statement due to statement timeout' }, 500),
    });

    const result = await getPlatformAdminStats(TEST_ENV);

    expect(result.stats.migrationRequired).toBe(false);
    expect(result.stats.diagnostics.studyEvents).toEqual({
      key: 'studyEvents',
      status: 'temporary_error',
      rowCount: null,
    });
    expect(result.stats.diagnostics.chavrutaDiscussions).toEqual({
      key: 'chavrutaDiscussions',
      status: 'temporary_error',
      rowCount: null,
    });
    expect(result.stats.learningEvents24h).toBeNull();
    expect(result.stats.chavrutaDiscussionsSaved).toBeNull();
    expect(JSON.stringify(result)).not.toContain('internal-host-secret');
  }, 20_000);

  it('counts only active chavruta rooms (closed_at IS NULL and expires_at > now)', async () => {
    const now = Date.now();
    const rooms: MockChavrutaRoom[] = [
      { id: 'room-active', closed_at: null, expires_at: now + 60 * 60 * 1000 },
      { id: 'room-closed', closed_at: now - 5_000, expires_at: now + 60 * 60 * 1000 },
      { id: 'room-expired', closed_at: null, expires_at: now - 5_000 },
    ];
    let capturedRoomUrl: URL | null = null;

    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      chavruta_rooms: (url) => {
        capturedRoomUrl = url;
        return countRes(filterRoomsByPostgrestParams(rooms, url).length);
      },
    });

    const { stats } = await getPlatformAdminStats(TEST_ENV);

    expect(capturedRoomUrl).not.toBeNull();
    expect(capturedRoomUrl!.searchParams.get('closed_at')).toBe('is.null');
    const expiresParam = capturedRoomUrl!.searchParams.get('expires_at');
    expect(expiresParam).toMatch(/^gt\.\d+$/);
    expect(Number(expiresParam!.slice(3))).toBeGreaterThanOrEqual(now - 500);

    expect(stats.chavrutaRoomsActive).toBe(1);
    expect(stats.diagnostics.chavrutaRooms).toEqual({
      key: 'chavrutaRooms',
      status: 'ok',
      rowCount: 1,
    });
  });

  it('excludes closed rooms and expired rooms when no active room remains', async () => {
    const now = Date.now();
    const closedOnly: MockChavrutaRoom[] = [
      { id: 'room-closed', closed_at: now - 10_000, expires_at: now + 60_000 },
    ];
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      chavruta_rooms: (url) => countRes(filterRoomsByPostgrestParams(closedOnly, url).length),
    });

    const closedRes = await getPlatformAdminStats(TEST_ENV);
    expect(closedRes.stats.chavrutaRoomsActive).toBe(0);
    expect(closedRes.stats.diagnostics.chavrutaRooms).toEqual({
      key: 'chavrutaRooms',
      status: 'empty',
      rowCount: 0,
    });

    vi.restoreAllMocks();
    const expiredOnly: MockChavrutaRoom[] = [
      { id: 'room-expired', closed_at: null, expires_at: now - 10_000 },
    ];
    installSupabaseFetchMock({
      ...emptyTableHandlers(),
      chavruta_rooms: (url) => countRes(filterRoomsByPostgrestParams(expiredOnly, url).length),
    });

    const expiredRes = await getPlatformAdminStats(TEST_ENV);
    expect(expiredRes.stats.chavrutaRoomsActive).toBe(0);
    expect(expiredRes.stats.diagnostics.chavrutaRooms).toEqual({
      key: 'chavrutaRooms',
      status: 'empty',
      rowCount: 0,
    });
  });
});
