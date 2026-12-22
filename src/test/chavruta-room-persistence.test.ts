import { describe, expect, it, vi } from 'vitest';
import {
  extractInviteCodeFromInput,
  normalizeInviteCode,
  type RoomServerEvent,
} from '../features/chavruta/roomTypes';
import {
  createChavrutaRoomHub,
  type RoomSocketAdapter,
} from '../server/chavrutaRoomHub';
import {
  InMemoryRoomStore,
  RoomStoreError,
  SupabaseRoomStore,
  readChavrutaEnv,
  readCloudflareRequestEnv,
  resolveChavrutaRoomStore,
  resolveRoomRelayHttpOrigin,
  tryProxyRoomApiToRelay,
} from '../server/chavrutaRoomStore';
import { isAllowByokEnabled } from '../server/geminiRouter';
import { isAllowedWsOrigin } from '../server/chavrutaLiveBridge';

function createMockSocket() {
  const sent: RoomServerEvent[] = [];
  const closed: Array<{ code: number | undefined; reason: string | undefined }> = [];
  let messageHandler: ((raw: string) => void) | null = null;
  let closeHandler: (() => void) | null = null;
  const socket: RoomSocketAdapter = {
    send(data) {
      sent.push(JSON.parse(data) as RoomServerEvent);
    },
    close(code, reason) {
      closed.push({ code, reason });
      closeHandler?.();
    },
    onMessage(handler) {
      messageHandler = handler;
    },
    onClose(handler) {
      closeHandler = handler;
    },
  };
  return {
    socket,
    sent,
    closed,
    emit(event: Record<string, unknown>) {
      messageHandler?.(JSON.stringify(event));
    },
    disconnect() {
      closeHandler?.();
    },
  };
}

describe('Chavruta invite code normalization', () => {
  it('trims, uppercases, collapses separators, and restores XXXX-XXXX for 8-char codes', () => {
    expect(normalizeInviteCode('  abcd-1234  ')).toBe('ABCD-1234');
    expect(normalizeInviteCode('abcd1234')).toBe('ABCD-1234');
    expect(normalizeInviteCode('abcd 1234')).toBe('ABCD-1234');
    expect(normalizeInviteCode('ab--cd12')).toBe('AB-CD12');
    expect(normalizeInviteCode('xy78--90pq')).toBe('XY78-90PQ');
    expect(extractInviteCodeFromInput('  ab12 cd34  ')).toBe('AB12-CD34');
    expect(extractInviteCodeFromInput('rm_0123456789ab')).toBe('rm_0123456789ab');
    expect(
      extractInviteCodeFromInput('https://daf.linguavision.net/?chavrutaRoom=ab12cd34&lang=ka')
    ).toBe('AB12-CD34');
  });
});

describe('Cross-isolate room persistence and expiration', () => {
  it('allows Isolate B to list, join, and attach sockets to rooms created in Isolate A', async () => {
    const fakeNow = 1_700_000_000_000;
    const sharedStore = new InMemoryRoomStore();

    const isolateA = createChavrutaRoomHub({ store: sharedStore, now: () => fakeNow });
    const isolateB = createChavrutaRoomHub({ store: sharedStore, now: () => fakeNow });

    const created = await isolateA.createRoom({
      title: 'Persistent Daf Room',
      displayName: 'Host',
      visibility: 'public',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Raw participant token must NOT be persisted in plaintext in the store
    const storedBundle = await sharedStore.getRoomById(created.data.room.id);
    expect(storedBundle).not.toBeNull();
    expect(storedBundle?.participants[0]?.tokenHash).toHaveLength(64);
    expect(storedBundle?.participants[0]?.tokenHash).not.toBe(created.data.participantToken);

    // Isolate B (with empty local memory) lists and joins using lowercase code without hyphen
    const publicList = await isolateB.listPublicRoomsAsync();
    expect(publicList.some((r) => r.id === created.data.room.id)).toBe(true);

    const messyCode = `  ${created.data.inviteCode.replace('-', ' ').toLowerCase()}  `;
    const joined = await isolateB.joinRoom({
      roomIdOrCode: messyCode,
      displayName: 'Guest',
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // Reject wrong token on Isolate B with 4401
    const badSock = createMockSocket();
    await isolateB.attachSocketAsync(badSock.socket, {
      roomId: created.data.room.id,
      participantId: joined.data.participantId,
      token: 'wrong-token-value',
    });
    expect(badSock.closed[0]?.code).toBe(4401);

    // Host & Guest both attach on Isolate B via shared store hydration
    const hostSock = createMockSocket();
    const guestSock = createMockSocket();
    await isolateB.attachSocketAsync(hostSock.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    await isolateB.attachSocketAsync(guestSock.socket, {
      roomId: joined.data.room.id,
      participantId: joined.data.participantId,
      token: joined.data.participantToken,
    });

    expect(hostSock.sent.some((e) => e.type === 'room:init')).toBe(true);
    expect(guestSock.sent.some((e) => e.type === 'room:init')).toBe(true);

    hostSock.disconnect();
    guestSock.disconnect();
  });

  it('distinguishes room_expired (410 / WS 4410) from room_not_found (404 / WS 4404)', async () => {
    let fakeNow = 1_700_000_000_000;
    const sharedStore = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({
      store: sharedStore,
      roomTtlMs: 60_000,
      emptyRoomTtlMs: 60_000,
      now: () => fakeNow,
    });

    const missing = await hub.joinRoom({ roomIdOrCode: 'ZZZZ-9999', displayName: 'Guest' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.status).toBe(404);
      expect(missing.code).toBe('room_not_found');
    }

    const created = await hub.createRoom({
      title: 'Expiring Room',
      displayName: 'Host',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    fakeNow += 61_000;

    const expiredJoin = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Late Guest',
    });
    expect(expiredJoin.ok).toBe(false);
    if (!expiredJoin.ok) {
      expect(expiredJoin.status).toBe(410);
      expect(expiredJoin.code).toBe('room_expired');
      expect(expiredJoin.message.toLowerCase()).toContain('expired');
    }

    const expiredWs = createMockSocket();
    await hub.attachSocketAsync(expiredWs.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    expect(expiredWs.closed[0]?.code).toBe(4410);
  });
});

describe('SupabaseRoomStore & relay HTTP helpers', () => {
  it('omits Bearer header for opaque sb_secret_ keys and surfaces missing-table 503 explicitly', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('apikey')).toBe('sb_secret_test_key');
      expect(headers.get('Authorization')).toBeNull();
      return new Response(JSON.stringify({ code: 'PGRST205', message: 'table not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    });

    const store = new SupabaseRoomStore({
      supabaseUrl: 'https://proj.supabase.co',
      serviceRoleKey: 'sb_secret_test_key',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(store.getRoomByInviteCode('ABCD-1234')).rejects.toMatchObject({
      name: 'RoomStoreError',
      code: 'room_store_unavailable',
      status: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('invite_code=eq.ABCD-1234');
    expect(RoomStoreError).toBeDefined();
  });

  it('trims URL/key, logs redacted error details on 401 without leaking the key, and returns safe 503', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const secret = 'sb_secret_super_sensitive_999';
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toMatch(/^https:\/\/proj\.supabase\.co\/rest\/v1\//);
      const headers = new Headers(init?.headers);
      expect(headers.get('apikey')).toBe(secret);
      expect(headers.get('Authorization')).toBeNull();
      return new Response(
        JSON.stringify({
          code: 'PGRST301',
          message: `Invalid API key ${secret} with Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig123`,
        }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    });

    try {
      const store = new SupabaseRoomStore({
        supabaseUrl: '  "https://proj.supabase.co/rest/v1/"  ',
        serviceRoleKey: `  '${secret}'  `,
        fetchImpl: fetchMock as unknown as typeof fetch,
      });

      await expect(store.listPublicRooms(Date.now())).rejects.toMatchObject({
        name: 'RoomStoreError',
        code: 'room_store_unavailable',
        status: 503,
        message: 'Chavruta room storage is temporarily unavailable.',
      });

      expect(errSpy).toHaveBeenCalledTimes(1);
      const logLine = String(errSpy.mock.calls[0]?.[0] ?? '');
      expect(logLine).not.toContain('\n');
      expect(logLine).toContain('[chavruta-room-store] Supabase request failed: {');
      expect(logLine).toContain('"status":401');
      expect(logLine).toContain('"code":"PGRST301"');
      expect(logLine).not.toContain(secret);
      expect(logLine).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(logLine).toContain('[redacted_key]');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('derives relay HTTP origin from WS relay URL when Supabase is absent and prevents proxy loops', async () => {
    const env = {
      CHAVRUTA_ROOM_WS_RELAY_URL: 'wss://relay.linguavision.net/api/chavruta/room-ws',
    };
    expect(resolveRoomRelayHttpOrigin(env)).toBe('https://relay.linguavision.net');

    const withSupabase = {
      ...env,
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_abc',
    };
    expect(resolveRoomRelayHttpOrigin(withSupabase)).toBeNull();

    const loopReq = new Request('https://daf.linguavision.net/api/talmud/rooms', {
      headers: { 'x-chavruta-relay-hop': '1' },
    });
    expect(await tryProxyRoomApiToRelay(loopReq, '/api/talmud/rooms', env)).toBeNull();

    const sameOriginReq = new Request('https://relay.linguavision.net/api/talmud/rooms');
    expect(await tryProxyRoomApiToRelay(sameOriginReq, '/api/talmud/rooms', env)).toBeNull();
  });

  it('fails closed with 503 room_store_unavailable when Supabase env vars are missing', () => {
    const prevUrl = process.env['SUPABASE_URL'];
    const prevKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
    const g = globalThis as Record<string, unknown>;
    const prevRuntime = g['__chavrutaRuntimeEnv__'];
    try {
      delete process.env['SUPABASE_URL'];
      delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
      delete g['__chavrutaRuntimeEnv__'];
      expect(() => resolveChavrutaRoomStore({})).toThrowError(RoomStoreError);
      try {
        resolveChavrutaRoomStore({});
      } catch (err) {
        expect(err).toMatchObject({
          code: 'room_store_unavailable',
          status: 503,
        });
      }
    } finally {
      if (prevUrl !== undefined) process.env['SUPABASE_URL'] = prevUrl;
      if (prevKey !== undefined) process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevKey;
      if (prevRuntime !== undefined) g['__chavrutaRuntimeEnv__'] = prevRuntime;
    }
  });

  it('reads Cloudflare Worker env bindings lazily from globalThis.__env__ and request.runtime.cloudflare.env', () => {
    const prevUrl = process.env['SUPABASE_URL'];
    const prevKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
    const g = globalThis as Record<string, unknown>;
    const prevRuntime = g['__chavrutaRuntimeEnv__'];
    const prevCfEnv = g['__env__'];
    try {
      delete process.env['SUPABASE_URL'];
      delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
      delete g['__chavrutaRuntimeEnv__'];
      delete g['__env__'];

      g['__env__'] = {
        SUPABASE_URL: '  https://cf-global.supabase.co/  ',
        SUPABASE_SERVICE_ROLE_KEY: '  sb_secret_from_global  ',
      };
      expect(readChavrutaEnv('SUPABASE_URL')).toBe('https://cf-global.supabase.co/');
      expect(readChavrutaEnv('SUPABASE_SERVICE_ROLE_KEY')).toBe('sb_secret_from_global');
      expect(resolveChavrutaRoomStore().kind).toBe('supabase');

      const fakeReq = new Request('https://daf.linguavision.net/api/talmud/rooms');
      (fakeReq as unknown as { runtime: { cloudflare: { env: Record<string, string> } } }).runtime = {
        cloudflare: {
          env: {
            SUPABASE_URL: 'https://cf-req.supabase.co',
            SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_from_req',
          },
        },
      };
      const reqEnv = readCloudflareRequestEnv(fakeReq);
      expect(reqEnv?.['SUPABASE_URL']).toBe('https://cf-req.supabase.co');
      expect(readChavrutaEnv('SUPABASE_URL', reqEnv)).toBe('https://cf-req.supabase.co');
      expect(resolveChavrutaRoomStore(reqEnv).kind).toBe('supabase');
    } finally {
      if (prevUrl !== undefined) process.env['SUPABASE_URL'] = prevUrl;
      else delete process.env['SUPABASE_URL'];
      if (prevKey !== undefined) process.env['SUPABASE_SERVICE_ROLE_KEY'] = prevKey;
      else delete process.env['SUPABASE_SERVICE_ROLE_KEY'];
      if (prevRuntime !== undefined) g['__chavrutaRuntimeEnv__'] = prevRuntime;
      else delete g['__chavrutaRuntimeEnv__'];
      if (prevCfEnv !== undefined) g['__env__'] = prevCfEnv;
      else delete g['__env__'];
    }
  });

  it('rejects WS attach when room is closed or participant is removed in the shared store', async () => {
    const fakeNow = 1_700_000_000_000;
    const sharedStore = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({ store: sharedStore, now: () => fakeNow });

    const created = await hub.createRoom({
      title: 'Store-authoritative WS Room',
      displayName: 'Host',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Guest',
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // Simulate another isolate removing the guest from Supabase
    await sharedStore.removeParticipant(created.data.room.id, joined.data.participantId);
    const removedSock = createMockSocket();
    await hub.attachSocketAsync(removedSock.socket, {
      roomId: created.data.room.id,
      participantId: joined.data.participantId,
      token: joined.data.participantToken,
    });
    expect(removedSock.closed[0]?.code).toBe(4401);

    // Simulate another isolate closing the room in Supabase
    await sharedStore.updateRoom(created.data.room.id, {
      updatedAt: fakeNow + 1000,
      closedAt: fakeNow + 1000,
      expiresAt: fakeNow + 1000,
    });
    const closedSock = createMockSocket();
    await hub.attachSocketAsync(closedSock.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    expect(closedSock.closed[0]?.code).toBe(4410);
  });

  it('reads ALLOW_BYOK and CHAVRUTA_ALLOWED_ORIGINS from runtime override env bindings', () => {
    expect(isAllowByokEnabled({ ALLOW_BYOK: 'false' })).toBe(false);
    expect(isAllowByokEnabled({ ALLOW_BYOK: '0' })).toBe(false);
    expect(isAllowByokEnabled({ ALLOW_BYOK: 'true' })).toBe(true);

    expect(
      isAllowedWsOrigin('https://preview.example.com', 'worker.example.com', undefined, {
        CHAVRUTA_ALLOWED_ORIGINS: 'https://preview.example.com',
      })
    ).toBe(true);
    expect(
      isAllowedWsOrigin('https://blocked.example.com', 'worker.example.com', undefined, {
        CHAVRUTA_ALLOWED_ORIGINS: 'https://preview.example.com',
      })
    ).toBe(false);
  });
});
