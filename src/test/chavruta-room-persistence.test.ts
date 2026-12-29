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

describe('Chavruta research persistence failure handling', () => {
  it('does not publish or retain a research state when the shared store rejects persistence', async () => {
    class RejectResearchWriteStore extends InMemoryRoomStore {
      researchWriteAttempts = 0;

      override async updateRoom(
        roomId: string,
        patch: import('../server/chavrutaRoomStore').RoomPatch,
      ): Promise<void> {
        if (patch.researchSession) {
          this.researchWriteAttempts += 1;
          throw new Error('simulated durable research write failure');
        }
        return super.updateRoom(roomId, patch);
      }
    }

    const store = new RejectResearchWriteStore();
    const hub = createChavrutaRoomHub({ store, now: () => 1_700_000_000_000 });
    const created = await hub.createRoom({
      title: 'Research Persistence Failure',
      displayName: 'Host',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const hostSocket = createMockSocket();
    await hub.attachSocketAsync(hostSocket.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });

    hostSocket.emit({
      type: 'research:add_argument',
      id: 'argument-persistence-failure',
      text: 'The proposed interpretation requires a primary source.',
    });

    await vi.waitFor(() => {
      expect(store.researchWriteAttempts).toBe(1);
    });

    expect(hostSocket.sent.some((event) => event.type === 'research:state')).toBe(false);
    expect(hostSocket.sent).toContainEqual(
      expect.objectContaining({
        type: 'error',
        code: 'room_store_unavailable',
      }),
    );
    const persisted = await store.getRoomById(created.data.room.id);
    expect(persisted?.room.researchSession).toBeUndefined();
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
      reason: 'schema_missing',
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
        reason: 'auth_invalid',
        message: 'Chavruta room storage is temporarily unavailable.',
      });

      // Repeat call should still reject with auth_invalid without spamming console.error
      await expect(store.listPublicRooms(Date.now())).rejects.toMatchObject({
        reason: 'auth_invalid',
      });

      expect(errSpy).toHaveBeenCalledTimes(1);
      const logLine = String(errSpy.mock.calls[0]?.[0] ?? '');
      expect(logLine).not.toContain('\n');
      expect(logLine).toContain('[chavruta-room-store] Supabase request failed: {');
      expect(logLine).toContain('"status":401');
      expect(logLine).toContain('"code":"PGRST301"');
      expect(logLine).toContain('sefkyueigdnjgiirshll');
      expect(logLine).not.toContain('cycfalpwpckmepzlplmb');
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

  it('invokes native fetch with globalThis as `this` to prevent Cloudflare Workers Illegal invocation', async () => {
    const strictFetchCalls: string[] = [];
    const strictWorkerdFetch = function (
      this: unknown,
      input: string | URL | Request,
      init?: RequestInit
    ): Promise<Response> {
      if (this !== globalThis) {
        return Promise.reject(
          new TypeError('Illegal invocation: function called with incorrect `this` reference.')
        );
      }
      strictFetchCalls.push(`${init?.method ?? 'GET'} ${String(input)}`);
      return Promise.resolve(
        new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
      );
    };

    vi.stubGlobal('fetch', strictWorkerdFetch as unknown as typeof fetch);
    try {
      // Case 1: no fetchImpl passed (production Cloudflare Workers path)
      const defaultStore = new SupabaseRoomStore({
        supabaseUrl: 'https://sefkyueigdnjgiirshll.supabase.co',
        serviceRoleKey: 'sb_secret_worker_test',
      });
      await expect(defaultStore.listPublicRooms(Date.now())).resolves.toEqual([]);

      // Case 2: caller explicitly passes native globalThis.fetch as fetchImpl
      const explicitStore = new SupabaseRoomStore({
        supabaseUrl: 'https://sefkyueigdnjgiirshll.supabase.co',
        serviceRoleKey: 'sb_secret_worker_test',
        fetchImpl: globalThis.fetch,
      });
      await expect(explicitStore.listPublicRooms(Date.now())).resolves.toEqual([]);

      expect(strictFetchCalls).toHaveLength(2);
      expect(strictFetchCalls[0]).toContain(
        'https://sefkyueigdnjgiirshll.supabase.co/rest/v1/chavruta_rooms?'
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('supports empty list, create public/private, join, participant persistence, and updates via SupabaseRoomStore behind strict globalThis.fetch', async () => {
    const roomsDb = new Map<string, Record<string, unknown>>();
    const participantsDb = new Map<string, Record<string, unknown>>();

    const strictPostgrestFetch = function (
      this: unknown,
      input: string | URL | Request,
      init?: RequestInit
    ): Promise<Response> {
      if (this !== globalThis) {
        return Promise.reject(
          new TypeError('Illegal invocation: function called with incorrect `this` reference.')
        );
      }
      const url = new URL(String(input));
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      expect(headers.get('apikey')).toBe('sb_secret_lifecycle_key');
      expect(headers.get('Authorization')).toBeNull();

      if (url.pathname === '/rest/v1/chavruta_rooms') {
        if (method === 'POST') {
          const row = JSON.parse(String(init?.body)) as Record<string, unknown>;
          roomsDb.set(String(row['id']), row);
          return Promise.resolve(new Response(null, { status: 201 }));
        }
        if (method === 'PATCH') {
          const idEq = url.searchParams.get('id')?.replace(/^eq\./, '') ?? '';
          const patch = JSON.parse(String(init?.body)) as Record<string, unknown>;
          const existing = roomsDb.get(idEq);
          if (existing) roomsDb.set(idEq, { ...existing, ...patch });
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (method === 'GET') {
          let rows = Array.from(roomsDb.values());
          const vis = url.searchParams.get('visibility');
          if (vis?.startsWith('eq.')) {
            rows = rows.filter((r) => r['visibility'] === vis.slice(3));
          }
          if (url.searchParams.get('closed_at') === 'is.null') {
            rows = rows.filter((r) => r['closed_at'] === null || r['closed_at'] === undefined);
          }
          const exp = url.searchParams.get('expires_at');
          if (exp?.startsWith('gt.')) {
            const threshold = Number(exp.slice(3));
            rows = rows.filter((r) => Number(r['expires_at']) > threshold);
          }
          const idEq = url.searchParams.get('id');
          if (idEq?.startsWith('eq.')) {
            rows = rows.filter((r) => r['id'] === idEq.slice(3));
          }
          const codeEq = url.searchParams.get('invite_code');
          if (codeEq?.startsWith('eq.')) {
            rows = rows.filter((r) => r['invite_code'] === codeEq.slice(3));
          }
          return Promise.resolve(
            new Response(JSON.stringify(rows), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          );
        }
      }

      if (url.pathname === '/rest/v1/chavruta_room_participants') {
        if (method === 'POST') {
          const row = JSON.parse(String(init?.body)) as Record<string, unknown>;
          participantsDb.set(String(row['id']), row);
          return Promise.resolve(new Response(null, { status: 201 }));
        }
        if (method === 'GET') {
          const inParam = url.searchParams.get('room_id') ?? '';
          const match = inParam.match(/^in\.\((.*)\)$/);
          const ids = new Set(
            (match?.[1] ?? '')
              .split(',')
              .map((s) => s.replace(/^"|"$/g, ''))
              .filter(Boolean)
          );
          const rows = Array.from(participantsDb.values()).filter((p) =>
            ids.has(String(p['room_id']))
          );
          return Promise.resolve(
            new Response(JSON.stringify(rows), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          );
        }
      }

      return Promise.resolve(new Response('[]', { status: 200 }));
    };

    const g = globalThis as Record<string, unknown>;
    const prevStore = g['__chavrutaRoomStoreInstance__'];
    const prevSig = g['__chavrutaRoomStoreSignature__'];
    vi.stubGlobal('fetch', strictPostgrestFetch as unknown as typeof fetch);

    try {
      delete g['__chavrutaRoomStoreInstance__'];
      delete g['__chavrutaRoomStoreSignature__'];

      const workerEnv = {
        SUPABASE_URL: 'https://sefkyueigdnjgiirshll.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_lifecycle_key',
      };
      const fakeNow = 1_750_000_000_000;
      const store = resolveChavrutaRoomStore(workerEnv);
      const hub = createChavrutaRoomHub({ store, now: () => fakeNow });

      // 1. Empty list returns []
      expect(await hub.listPublicRoomsAsync(workerEnv)).toEqual([]);

      // 2. Create public and private rooms
      const pub = await hub.createRoom(
        {
          title: 'Public Sugya Room',
          displayName: 'HostA',
          visibility: 'public',
          lang: 'ka',
          studyLevel: 'intermediate',
          initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
        },
        null,
        workerEnv
      );
      const priv = await hub.createRoom(
        {
          title: 'Private Study Room',
          displayName: 'HostB',
          visibility: 'private',
          lang: 'he',
          studyLevel: 'scholar',
          initialDaf: { tractateId: 'shabbat', dafId: '31a', folioLabel: 'Shabbat 31a' },
        },
        null,
        workerEnv
      );
      expect(pub.ok).toBe(true);
      expect(priv.ok).toBe(true);
      if (!pub.ok || !priv.ok) return;

      // 3. Public listing returns ONLY the public room
      const listed = await hub.listPublicRoomsAsync(workerEnv);
      expect(listed).toHaveLength(1);
      expect(listed[0]?.id).toBe(pub.data.room.id);

      // 4 & 5. Joining persists participant info
      const joined = await hub.joinRoom({
        roomIdOrCode: pub.data.inviteCode,
        displayName: 'Chavruta Guest',
        env: workerEnv,
      });
      expect(joined.ok).toBe(true);
      const loaded = await store.getRoomById(pub.data.room.id);
      expect(loaded?.participants).toHaveLength(2);
      expect(loaded?.participants.some((p) => p.name === 'Chavruta Guest')).toBe(true);

      // 6. Room updates persist
      await store.updateRoom(pub.data.room.id, {
        updatedAt: fakeNow + 5000,
        syncedDaf: {
          tractateId: 'berakhot',
          dafId: '2b',
          folioLabel: 'Berakhot 2b',
          updatedByName: 'HostA',
          updatedAt: fakeNow + 5000,
        },
      });
      const updated = await store.getRoomById(pub.data.room.id);
      expect(updated?.room.syncedDaf.dafId).toBe('2b');
      expect(updated?.room.updatedAt).toBe(fakeNow + 5000);
    } finally {
      vi.unstubAllGlobals();
      if (prevStore !== undefined) g['__chavrutaRoomStoreInstance__'] = prevStore;
      else delete g['__chavrutaRoomStoreInstance__'];
      if (prevSig !== undefined) g['__chavrutaRoomStoreSignature__'] = prevSig;
      else delete g['__chavrutaRoomStoreSignature__'];
    }
  });

  it('restores host role with valid reclaimToken without leaking creatorTokenHash to snapshots', async () => {
    const store = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({ store });

    const created = await hub.createRoom({
      title: 'Reclaim Room',
      displayName: 'Creator',
      visibility: 'public',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const creatorWs = createMockSocket();
    await hub.attachSocketAsync(creatorWs.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    const initMsg = creatorWs.sent.find((m) => m['type'] === 'room:init');
    expect(JSON.stringify(initMsg)).not.toContain('_creatorTokenHash');
    expect(JSON.stringify(initMsg)).not.toContain('creatorTokenHash');

    // Guest joins, creator leaves -> guest becomes temporary host
    const guest = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Guest',
    });
    expect(guest.ok).toBe(true);
    if (!guest.ok) return;
    expect(guest.data.role).toBe('participant');

    const guestWs = createMockSocket();
    await hub.attachSocketAsync(guestWs.socket, {
      roomId: created.data.room.id,
      participantId: guest.data.participantId,
      token: guest.data.participantToken,
    });

    creatorWs.socket.close(1000, 'leave');

    // Joining with wrong reclaimToken stays participant
    const impostor = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Impostor',
      reclaimToken: 'wrong-token-value',
    });
    expect(impostor.ok).toBe(true);
    if (!impostor.ok) return;
    expect(impostor.data.role).toBe('participant');

    // Creator rejoins with original participantToken as reclaimToken -> restored host
    const reclaimed = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Creator',
      reclaimToken: created.data.participantToken,
    });
    expect(reclaimed.ok).toBe(true);
    if (!reclaimed.ok) return;
    expect(reclaimed.data.role).toBe('host');

    const updatedRoom = await store.getRoomById(created.data.room.id);
    const demotedGuest = updatedRoom?.participants.find((p) => p.id === guest.data.participantId);
    expect(demotedGuest?.role).toBe('cohost');

    // Creator can still delete the room using original creator credentials
    const deleted = await hub.deleteRoomByHost({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: created.data.participantToken,
    });
    expect(deleted.ok).toBe(true);
  });
});
