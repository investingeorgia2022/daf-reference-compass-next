// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route as RoomsAdminRoute } from '@/routes/api/talmud/rooms-admin';
import { InMemoryRoomStore, registerChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { getChavrutaRoomHub } from '@/server/chavrutaRoomHub';

type PostHandler = (ctx: { request: Request }) => Promise<Response>;

function getPostHandler(): PostHandler {
  const opts = RoomsAdminRoute.options as unknown as {
    server?: { handlers?: { POST?: PostHandler } };
  };
  const fn = opts?.server?.handlers?.POST;
  if (!fn) throw new Error('rooms-admin POST handler not found');
  return fn;
}

describe('/api/talmud/rooms-admin', () => {
  const g = globalThis as Record<string, unknown>;
  const origStore = g['__chavrutaRoomStoreInstance__'];
  const origSig = g['__chavrutaRoomStoreSignature__'];
  const origEnv = g['__chavrutaRuntimeEnv__'];
  const origNs = g['__chavrutaRoomsNamespace__'];

  afterEach(() => {
    g['__chavrutaRoomStoreInstance__'] = origStore;
    g['__chavrutaRoomStoreSignature__'] = origSig;
    g['__chavrutaRuntimeEnv__'] = origEnv;
    g['__chavrutaRoomsNamespace__'] = origNs;
    vi.restoreAllMocks();
  });

  function setupMemoryStore() {
    const store = new InMemoryRoomStore();
    g['__chavrutaRoomStoreInstance__'] = store;
    g['__chavrutaRoomStoreSignature__'] = 'memory:admin-test';
    return store;
  }

  function makeReq(body: unknown, headers: Record<string, string> = {}) {
    return new Request('https://daf.linguavision.net/api/talmud/rooms-admin', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://daf.linguavision.net',
        host: 'daf.linguavision.net',
        ...headers,
      },
      body: JSON.stringify(body),
    });
  }

  it('fails closed with 503 when CHAVRUTA_ADMIN_KEY is not configured', async () => {
    setupMemoryStore();
    g['__chavrutaRuntimeEnv__'] = {};
    const post = getPostHandler();
    const res = await post({
      request: makeReq({ action: 'summary' }, { authorization: 'Bearer any-key' }),
    });
    expect(res.status).toBe(503);
    const json = (await res.json()) as { ok: boolean; code: string };
    expect(json.ok).toBe(false);
    expect(json.code).toBe('admin_not_configured');
  });

  it('rejects disallowed origin with 403 and wrong key with 401', async () => {
    setupMemoryStore();
    g['__chavrutaRuntimeEnv__'] = { CHAVRUTA_ADMIN_KEY: 'super-secret-admin-key-123' };
    const post = getPostHandler();

    const badOriginRes = await post({
      request: makeReq(
        { action: 'summary' },
        { origin: 'https://evil.example', authorization: 'Bearer super-secret-admin-key-123' }
      ),
    });
    expect(badOriginRes.status).toBe(403);

    const badKeyRes = await post({
      request: makeReq({ action: 'summary' }, { authorization: 'Bearer wrong-key' }),
    });
    expect(badKeyRes.status).toBe(401);
  });

  it('requires DELETE_ALL_ROOMS confirmation and deletes all rooms while notifying DOs', async () => {
    const store = setupMemoryStore();
    const notifiedPayloads: Array<{ roomKey: string; body: Record<string, unknown> }> = [];
    const fakeNs = {
      idFromName: (name: string) => ({ toString: () => name }),
      get: (id: { toString: () => string }) => ({
        fetch: async (_input: Request | string, init?: RequestInit) => {
          notifiedPayloads.push({
            roomKey: id.toString(),
            body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
          });
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      }),
    };

    g['__chavrutaRuntimeEnv__'] = {
      CHAVRUTA_ADMIN_KEY: 'super-secret-admin-key-123',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'dummy-key',
      LIVEKIT_URL: 'wss://example.livekit.cloud',
      LIVEKIT_API_KEY: 'lk_key',
      LIVEKIT_API_SECRET: 'lk_secret',
    };
    // Register DO binding properly through registerChavrutaRuntimeEnv
    registerChavrutaRuntimeEnv({
      CHAVRUTA_ADMIN_KEY: 'super-secret-admin-key-123',
      CHAVRUTA_ROOMS: fakeNs,
    });

    const hub = getChavrutaRoomHub();
    const spy = vi.spyOn(hub as unknown as { getStore: () => InMemoryRoomStore }, 'getStore').mockReturnValue(store);

    const r1 = await hub.createRoom({
      title: 'Pub Room',
      displayName: 'Host',
      visibility: 'public',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    const r2 = await hub.createRoom({
      title: 'Priv Room',
      displayName: 'Host2',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2b', folioLabel: 'Berakhot 2b' },
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    const post = getPostHandler();
    const authHeader = { authorization: 'Bearer super-secret-admin-key-123' };

    const missingConfirmRes = await post({
      request: makeReq({ action: 'delete_all', confirm: 'YES' }, authHeader),
    });
    expect(missingConfirmRes.status).toBe(400);

    const summaryRes = await post({
      request: makeReq({ action: 'summary' }, authHeader),
    });
    expect(summaryRes.status).toBe(200);
    const summaryJson = (await summaryRes.json()) as {
      ok: boolean;
      summary: { total: number; publicCount: number; privateCount: number; expiredCount: number };
    };
    expect(summaryJson.summary).toEqual({
      total: 2,
      publicCount: 1,
      privateCount: 1,
      expiredCount: 0,
    });

    const delRes = await post({
      request: makeReq({ action: 'delete_all', confirm: 'DELETE_ALL_ROOMS' }, authHeader),
    });
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { ok: boolean; deletedCount: number };
    expect(delJson).toEqual({ ok: true, deletedCount: 2 });
    expect(await store.listAllRooms()).toHaveLength(0);
    expect(notifiedPayloads.length).toBe(2);
    expect(notifiedPayloads.every((p) => p.body['type'] === 'room_deleted')).toBe(true);

    spy.mockRestore();
  });
});
