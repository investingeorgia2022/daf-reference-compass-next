// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TokenVerifier } from 'livekit-server-sdk';
import {
  ChavrutaRoomDurableObject,
  DO_STORAGE_STATE_KEY,
  type DurableObjectIdLike,
  type DurableObjectNamespaceLike,
  type DurableObjectStateLike,
  type DurableObjectStorageLike,
  type DurableObjectWebSocketLike,
  normalizeDurableObjectRoomKey,
  notifyRoomDurableObject,
  routeRoomWsToDurableObject,
} from '@/server/chavrutaRoomDO';
import {
  SupabaseRoomStore,
  hashParticipantToken,
  readCloudflareRequestEnv,
  registerChavrutaRuntimeEnv,
  type ChavrutaRoomStore,
  type ParticipantPatch,
  type PersistedParticipantRecord,
  type PersistedRoomRecord,
  type PersistedRoomWithParticipants,
  type RoomPatch,
} from '@/server/chavrutaRoomStore';

class FakeChavrutaRoomStore implements ChavrutaRoomStore {
  readonly kind = 'memory' as const;
  private rooms = new Map<string, PersistedRoomRecord>();
  private participants = new Map<string, Map<string, PersistedParticipantRecord>>();

  async createRoom(room: PersistedRoomRecord, host: PersistedParticipantRecord): Promise<void> {
    this.rooms.set(room.id, { ...room });
    const map = new Map<string, PersistedParticipantRecord>();
    map.set(host.id, { ...host });
    this.participants.set(room.id, map);
  }

  async getRoomById(roomId: string): Promise<PersistedRoomWithParticipants | null> {
    const target = roomId.trim().toLowerCase();
    for (const [id, room] of this.rooms.entries()) {
      if (id.trim().toLowerCase() === target) {
        const list = Array.from(this.participants.get(id)?.values() ?? []).map((p) => ({ ...p }));
        return { room: { ...room }, participants: list };
      }
    }
    return null;
  }

  async getRoomByInviteCode(inviteCode: string): Promise<PersistedRoomWithParticipants | null> {
    const code = inviteCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    for (const [id, room] of this.rooms.entries()) {
      if (room.inviteCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase() === code) {
        const list = Array.from(this.participants.get(id)?.values() ?? []).map((p) => ({ ...p }));
        return { room: { ...room }, participants: list };
      }
    }
    return null;
  }

  async listPublicRooms(now: number): Promise<PersistedRoomWithParticipants[]> {
    const out: PersistedRoomWithParticipants[] = [];
    for (const [id, room] of this.rooms.entries()) {
      if (room.visibility === 'public' && !room.closedAt && room.expiresAt > now) {
        const list = Array.from(this.participants.get(id)?.values() ?? []).map((p) => ({ ...p }));
        out.push({ room: { ...room }, participants: list });
      }
    }
    return out;
  }

  async listAllRooms(limit = 500): Promise<PersistedRoomWithParticipants[]> {
    const out: PersistedRoomWithParticipants[] = [];
    for (const [id, room] of Array.from(this.rooms.entries()).slice(0, limit)) {
      const list = Array.from(this.participants.get(id)?.values() ?? []).map((p) => ({ ...p }));
      out.push({ room: { ...room }, participants: list });
    }
    return out;
  }

  async updateRoom(roomId: string, patch: RoomPatch): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.rooms.set(roomId, { ...room, ...patch });
  }

  async addParticipant(
    participant: PersistedParticipantRecord,
    roomExpiresAt: number
  ): Promise<void> {
    const map = this.participants.get(participant.roomId) ?? new Map();
    map.set(participant.id, { ...participant });
    this.participants.set(participant.roomId, map);
    const room = this.rooms.get(participant.roomId);
    if (room) room.expiresAt = roomExpiresAt;
  }

  async updateParticipant(
    roomId: string,
    participantId: string,
    patch: ParticipantPatch
  ): Promise<void> {
    const map = this.participants.get(roomId);
    const existing = map?.get(participantId);
    if (map && existing) {
      map.set(participantId, { ...existing, ...patch });
    }
  }

  async removeParticipant(roomId: string, participantId: string): Promise<void> {
    this.participants.get(roomId)?.delete(participantId);
  }

  async deleteRoom(roomId: string): Promise<void> {
    this.rooms.delete(roomId);
    this.participants.delete(roomId);
  }

  async deleteAllRooms(): Promise<{ deletedCount: number; roomIds: string[] }> {
    const roomIds = Array.from(this.rooms.keys());
    this.rooms.clear();
    this.participants.clear();
    return { deletedCount: roomIds.length, roomIds };
  }
}
import { createChavrutaRoomHub, getLiveKitRoomName } from '@/server/chavrutaRoomHub';
import {
  getRabbiLiveKitIdentity,
  isRabbiLiveKitIdentity,
  type RoomServerEvent,
} from '@/features/chavruta/roomTypes';

class MockWebSocket implements DurableObjectWebSocketLike {
  readonly sent: RoomServerEvent[] = [];
  readonly rawSent: string[] = [];
  closed = false;
  closeCode?: number;
  closeReason?: string;
  private attachment: unknown = undefined;
  private listeners = new Map<string, Array<(event: { data?: unknown }) => void>>();
  peer?: MockWebSocket;

  accept(): void {
    // No-op in mock
  }

  send(data: string): void {
    if (this.closed) return;
    if (this.peer && !this.peer.closed) {
      this.peer.rawSent.push(data);
      try {
        this.peer.sent.push(JSON.parse(data) as RoomServerEvent);
      } catch {
        // Non-JSON payload
      }
      this.peer.emit('message', { data });
    }
  }

  close(code?: number, reason?: string): void {
    if (this.closed) return;
    this.closed = true;
    this.closeCode = code;
    this.closeReason = reason;
    if (this.peer && !this.peer.closed) {
      this.peer.closed = true;
      this.peer.closeCode = code;
      this.peer.closeReason = reason;
      this.peer.emit('close', {});
    }
    this.emit('close', {});
  }

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(listener);
    this.listeners.set(type, arr);
  }

  serializeAttachment(value: unknown): void {
    this.attachment = JSON.parse(JSON.stringify(value));
  }

  deserializeAttachment(): unknown {
    return this.attachment;
  }

  private emit(type: string, event: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }
}

function createMockWebSocketPair(): { 0: MockWebSocket; 1: MockWebSocket } {
  const client = new MockWebSocket();
  const server = new MockWebSocket();
  client.peer = server;
  server.peer = client;
  return { 0: client, 1: server };
}

class MockDurableObjectStorage implements DurableObjectStorageLike {
  readonly data = new Map<string, unknown>();
  alarmTime: number | null = null;

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const val = this.data.get(key);
    return val === undefined ? undefined : (JSON.parse(JSON.stringify(val)) as T);
  }

  async put(key: string, value: unknown): Promise<void> {
    this.data.set(key, JSON.parse(JSON.stringify(value)));
  }

  async delete(key: string): Promise<boolean> {
    return this.data.delete(key);
  }

  async deleteAll(): Promise<void> {
    this.data.clear();
  }

  async setAlarm(scheduledTime: number | Date): Promise<void> {
    this.alarmTime = scheduledTime instanceof Date ? scheduledTime.getTime() : scheduledTime;
  }

  async deleteAlarm(): Promise<void> {
    this.alarmTime = null;
  }
}

interface MockDoRecord {
  id: string;
  state: DurableObjectStateLike;
  storage: MockDurableObjectStorage;
  sockets: Set<MockWebSocket>;
  instance: ChavrutaRoomDurableObject;
}

function createMockDoCluster(options: {
  store: FakeChavrutaRoomStore;
  env: Record<string, unknown>;
  now: () => number;
  stalePresenceMs?: number;
}) {
  const instances = new Map<string, MockDoRecord>();

  const createNamespace = (): DurableObjectNamespaceLike => ({
    idFromName(name: string): DurableObjectIdLike {
      const normalized = `do_${name}`;
      return { toString: () => normalized };
    },
    get(id: DurableObjectIdLike) {
      const idStr = id.toString();
      let record = instances.get(idStr);
      if (!record) {
        const storage = new MockDurableObjectStorage();
        const sockets = new Set<MockWebSocket>();
        const state: DurableObjectStateLike = {
          id,
          storage,
          acceptWebSocket(ws: DurableObjectWebSocketLike) {
            sockets.add(ws as MockWebSocket);
          },
          getWebSockets() {
            return Array.from(sockets).filter((ws) => !ws.closed);
          },
          waitUntil(promise: Promise<unknown>) {
            void promise.catch(() => undefined);
          },
        };
        const instance = new ChavrutaRoomDurableObject(state, options.env, {
          store: options.store,
          now: options.now,
          stalePresenceMs: options.stalePresenceMs ?? 90_000,
          webSocketPairFactory: () => createMockWebSocketPair(),
        });
        record = { id: idStr, state, storage, sockets, instance };
        instances.set(idStr, record);
      }
      const target = record;
      return {
        fetch(input: Request | string, init?: RequestInit) {
          const req = typeof input === 'string' ? new Request(input, init) : input;
          return target.instance.fetch(req);
        },
      };
    },
  });

  return {
    instances,
    createIsolateEnv(): Record<string, unknown> {
      return {
        ...options.env,
        CHAVRUTA_ROOMS: createNamespace(),
      };
    },
  };
}

function makeRoomFixtures(roomId: string, now: number) {
  const hostToken = `host-secret-${roomId}`;
  const cohostToken = `cohost-secret-${roomId}`;
  const guestToken = `guest-secret-${roomId}`;

  const room: PersistedRoomRecord = {
    id: roomId,
    title: 'Berakhot 2a Shiur',
    visibility: 'public',
    inviteCode: 'TEST1234',
    lang: 'ka',
    studyLevel: 'intermediate',
    hostId: 'p_host',
    settings: {
      locked: false,
      allowSelfUnmute: true,
      allowParticipantAskRabbi: true,
      allowParticipantScreenShare: true,
    },
    syncedDaf: {
      tractateId: 'berakhot',
      dafId: '2a',
      folioLabel: 'Berakhot 2a',
      updatedAt: now,
      updatedByName: 'Host',
    },
    chat: [],
    rabbiState: {
      status: 'disconnected',
      expression: 'listening',
      floorParticipantId: null,
      floorParticipantName: null,
      publisherParticipantId: null,
      errorMessage: null,
      errorCode: null,
    },
    creatorTokenHash: hashParticipantToken(`creator-${roomId}`),
    createdAt: now,
    updatedAt: now,
    expiresAt: now + 6 * 60 * 60 * 1000,
    closedAt: null,
  };

  const host: PersistedParticipantRecord = {
    id: 'p_host',
    roomId,
    name: 'Host',
    role: 'host',
    muted: false,
    videoOn: true,
    screenSharing: false,
    handRaisedAt: null,
    isSpotlight: false,
    hasRabbiFloor: false,
    tokenHash: hashParticipantToken(hostToken),
    connected: false,
    joinedAt: now,
    lastSeenAt: now,
  };

  const cohost: PersistedParticipantRecord = {
    id: 'p_cohost',
    roomId,
    name: 'Cohost',
    role: 'cohost',
    muted: true,
    videoOn: false,
    screenSharing: false,
    handRaisedAt: null,
    isSpotlight: false,
    hasRabbiFloor: false,
    tokenHash: hashParticipantToken(cohostToken),
    connected: false,
    joinedAt: now + 10,
    lastSeenAt: now + 10,
  };

  const guest: PersistedParticipantRecord = {
    id: 'p_guest',
    roomId,
    name: 'Guest',
    role: 'participant',
    muted: true,
    videoOn: false,
    screenSharing: false,
    handRaisedAt: null,
    isSpotlight: false,
    hasRabbiFloor: false,
    tokenHash: hashParticipantToken(guestToken),
    connected: false,
    joinedAt: now + 20,
    lastSeenAt: now + 20,
  };

  return { room, host, cohost, guest, hostToken, cohostToken, guestToken };
}

function makeWsRequest(params: {
  roomId: string;
  participantId?: string;
  token?: string;
  origin?: string;
  host?: string;
}): Request {
  const host = params.host ?? 'daf.linguavision.net';
  const url = new URL(`https://${host}/api/chavruta/room-ws`);
  url.searchParams.set('roomId', params.roomId);
  if (params.participantId !== undefined) url.searchParams.set('participantId', params.participantId);
  if (params.token !== undefined) url.searchParams.set('token', params.token);

  const headers = new Headers({
    upgrade: 'websocket',
    host,
  });
  if (params.origin) headers.set('origin', params.origin);
  return new Request(url.toString(), { method: 'GET', headers });
}

async function connectClient(params: {
  isolateEnv: Record<string, unknown>;
  recordLookup: () => MockDoRecord;
  roomId: string;
  participantId: string;
  token: string;
}) {
  const res = await routeRoomWsToDurableObject(
    makeWsRequest({
      roomId: params.roomId,
      participantId: params.participantId,
      token: params.token,
      origin: 'https://daf.linguavision.net',
    }),
    params.isolateEnv
  );
  expect(res).not.toBeNull();
  expect(res!.status).toBe(101);
  const clientWs = (res as unknown as { webSocket: MockWebSocket }).webSocket;
  const serverWs = clientWs.peer!;
  const send = async (payload: unknown) => {
    await params.recordLookup().instance.webSocketMessage(serverWs, JSON.stringify(payload));
  };
  const close = async () => {
    clientWs.close(1000, 'test_close');
    await params.recordLookup().instance.webSocketClose(serverWs, 1000, 'test_close');
  };
  return { res: res!, clientWs, serverWs, send, close };
}

describe('ChavrutaRoomDurableObject multi-isolate architecture', () => {
  const OriginalResponse = globalThis.Response;
  let currentNow = 1_700_000_000_000;

  beforeEach(() => {
    currentNow = 1_700_000_000_000;
    // Match Cloudflare Workers runtime where `new Response(null, { status: 101, webSocket })` is valid.
    globalThis.Response = class WorkersCompatibleResponse extends OriginalResponse {
      webSocket?: unknown;
      constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
        if (init?.status === 101) {
          super(null, { ...init, status: 200 });
          Object.defineProperty(this, 'status', { value: 101 });
          this.webSocket = init.webSocket;
          return;
        }
        super(body, init);
      }
    } as typeof Response;
  });

  afterEach(() => {
    globalThis.Response = OriginalResponse;
  });

  it('routes participants from 3 different Worker isolates to the exact same deterministic DO instance', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = {
      LIVEKIT_URL: 'wss://test.livekit.cloud',
      LIVEKIT_API_KEY: 'APItestkey12345',
      LIVEKIT_API_SECRET: 'test-livekit-secret-value-at-least-32-chars',
      CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net',
    };
    const fixtures = makeRoomFixtures('RoomAlpha-1', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.cohost, fixtures.room.expiresAt);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateA = cluster.createIsolateEnv();
    const isolateB = cluster.createIsolateEnv();
    const isolateC = cluster.createIsolateEnv();

    const getAlphaRecord = () => {
      const id = `do_${normalizeDurableObjectRoomKey('RoomAlpha-1')}`;
      return cluster.instances.get(id)!;
    };

    const connA = await connectClient({
      isolateEnv: isolateA,
      recordLookup: getAlphaRecord,
      roomId: 'RoomAlpha-1',
      participantId: 'p_host',
      token: fixtures.hostToken,
    });
    const connB = await connectClient({
      isolateEnv: isolateB,
      recordLookup: getAlphaRecord,
      roomId: '  roomalpha-1  ', // Mixed case & whitespace normalize to same DO key
      participantId: 'p_cohost',
      token: fixtures.cohostToken,
    });
    const connC = await connectClient({
      isolateEnv: isolateC,
      recordLookup: getAlphaRecord,
      roomId: 'ROOMALPHA-1',
      participantId: 'p_guest',
      token: fixtures.guestToken,
    });

    // Only ONE Durable Object instance exists for all 3 Worker isolates
    expect(cluster.instances.size).toBe(1);
    const alphaRecord = getAlphaRecord();
    expect(alphaRecord.id).toBe('do_roomalpha-1');

    // Different room routes to a separate Durable Object instance
    const otherFixtures = makeRoomFixtures('RoomBeta-2', currentNow);
    await store.createRoom(otherFixtures.room, otherFixtures.host);
    const connOther = await connectClient({
      isolateEnv: isolateC,
      recordLookup: () => cluster.instances.get('do_roombeta-2')!,
      roomId: 'RoomBeta-2',
      participantId: 'p_host',
      token: otherFixtures.hostToken,
    });
    expect(cluster.instances.size).toBe(2);
    expect(connOther.clientWs.sent.some((e) => e.type === 'room_state')).toBe(true);

    // Every client receives room_state with zero leaked hashes or tokens
    const initEventA = connA.clientWs.sent.find((e) => e.type === 'room_state');
    expect(initEventA).toBeDefined();
    expect(connA.clientWs.rawSent.join('\n')).not.toContain('tokenHash');
    expect(connA.clientWs.rawSent.join('\n')).not.toContain('creatorTokenHash');
    expect(connA.clientWs.rawSent.join('\n')).not.toContain(fixtures.cohostToken);
    expect(connA.clientWs.rawSent.join('\n')).not.toContain(fixtures.guestToken);

    // Canonical cross-isolate events: participant_joined received by earlier isolate
    expect(
      connA.clientWs.sent.some(
        (e) => e.type === 'participant_joined' && e.participant.id === 'p_cohost'
      )
    ).toBe(true);
    expect(
      connA.clientWs.sent.some(
        (e) => e.type === 'participant_joined' && e.participant.id === 'p_guest'
      )
    ).toBe(true);
    expect(
      connB.clientWs.sent.some(
        (e) => e.type === 'participant_joined' && e.participant.id === 'p_guest'
      )
    ).toBe(true);

    // Broadcast chat_message across all isolates
    await connB.send({ type: 'chat:send', id: 'msg_iso_b_1', text: 'Shalom from Isolate B!' });
    for (const conn of [connA, connB, connC]) {
      expect(
        conn.clientWs.sent.some(
          (e) => e.type === 'chat_message' && e.message.text === 'Shalom from Isolate B!'
        )
      ).toBe(true);
    }

    // Other room MUST NOT receive RoomAlpha-1 chat
    expect(connOther.clientWs.sent.some((e) => e.type === 'chat_message')).toBe(false);

    // Broadcast hand_raise + participant_updated across all isolates
    await connC.send({ type: 'hand:toggle', raised: true });
    expect(
      connA.clientWs.sent.some(
        (e) => e.type === 'hand_raise' && e.participantId === 'p_guest' && e.raised === true
      )
    ).toBe(true);
    expect(
      connB.clientWs.sent.some(
        (e) =>
          e.type === 'participant_updated' &&
          e.participant.id === 'p_guest' &&
          e.participant.handRaisedAt !== null
      )
    ).toBe(true);

    // Disconnect guest on Isolate C → participant_left broadcast to A and B
    await connC.close();
    expect(
      connA.clientWs.sent.some(
        (e) => e.type === 'participant_left' && e.participantId === 'p_guest'
      )
    ).toBe(true);
    expect(
      connB.clientWs.sent.some(
        (e) => e.type === 'participant_left' && e.participantId === 'p_guest'
      )
    ).toBe(true);

    // Durable storage persisted room state
    const persisted = await alphaRecord.storage.get(DO_STORAGE_STATE_KEY);
    expect(persisted).toBeDefined();
  });

  it('rejects unauthenticated, wrong-origin, missing, and expired WS upgrades', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = {
      CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net',
    };
    const fixtures = makeRoomFixtures('AuthRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    const expiredFixtures = makeRoomFixtures('ExpiredRoom', currentNow - 10_000);
    expiredFixtures.room.expiresAt = currentNow - 1;
    await store.createRoom(expiredFixtures.room, expiredFixtures.host);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();

    // Missing token → 401
    const resMissing = await routeRoomWsToDurableObject(
      makeWsRequest({
        roomId: 'AuthRoom',
        participantId: 'p_host',
        origin: 'https://daf.linguavision.net',
      }),
      isolateEnv
    );
    expect(resMissing?.status).toBe(401);

    // Wrong token → 401
    const resBadToken = await routeRoomWsToDurableObject(
      makeWsRequest({
        roomId: 'AuthRoom',
        participantId: 'p_host',
        token: 'wrong-token',
        origin: 'https://daf.linguavision.net',
      }),
      isolateEnv
    );
    expect(resBadToken?.status).toBe(401);

    // Disallowed origin → 403
    const resBadOrigin = await routeRoomWsToDurableObject(
      makeWsRequest({
        roomId: 'AuthRoom',
        participantId: 'p_host',
        token: fixtures.hostToken,
        origin: 'https://evil.example',
      }),
      isolateEnv
    );
    expect(resBadOrigin?.status).toBe(403);

    // Unknown room → 404
    const resMissingRoom = await routeRoomWsToDurableObject(
      makeWsRequest({
        roomId: 'DoesNotExist',
        participantId: 'p_host',
        token: 'anything',
        origin: 'https://daf.linguavision.net',
      }),
      isolateEnv
    );
    expect(resMissingRoom?.status).toBe(404);

    // Expired room → 410
    const resExpired = await routeRoomWsToDurableObject(
      makeWsRequest({
        roomId: 'ExpiredRoom',
        participantId: 'p_host',
        token: expiredFixtures.hostToken,
        origin: 'https://daf.linguavision.net',
      }),
      isolateEnv
    );
    expect(resExpired?.status).toBe(410);
  });

  it('prevents duplicate participants on reconnect and delivers full room_state sync', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('ReconnectRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateA = cluster.createIsolateEnv();
    const isolateB = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_reconnectroom')!;

    const hostConn = await connectClient({
      isolateEnv: isolateA,
      recordLookup: getRecord,
      roomId: 'ReconnectRoom',
      participantId: 'p_host',
      token: fixtures.hostToken,
    });
    const guestOld = await connectClient({
      isolateEnv: isolateB,
      recordLookup: getRecord,
      roomId: 'ReconnectRoom',
      participantId: 'p_guest',
      token: fixtures.guestToken,
    });

    await hostConn.send({ type: 'chat:send', id: 'msg_before_rc_1', text: 'Before reconnect' });

    const joinedCountBefore = hostConn.clientWs.sent.filter(
      (e) => e.type === 'participant_joined' && e.participant.id === 'p_guest'
    ).length;
    expect(joinedCountBefore).toBe(1);

    // Reconnect same participant through a different Worker isolate
    const guestNew = await connectClient({
      isolateEnv: isolateA,
      recordLookup: getRecord,
      roomId: 'ReconnectRoom',
      participantId: 'p_guest',
      token: fixtures.guestToken,
    });

    expect(guestOld.serverWs.closed).toBe(true);
    expect(guestOld.serverWs.closeCode).toBe(1000);
    expect(guestOld.serverWs.closeReason).toBe('replaced_by_reconnect');

    const reconnectState = guestNew.clientWs.sent.find((e) => e.type === 'room_state');
    expect(reconnectState?.type).toBe('room_state');
    if (reconnectState?.type === 'room_state') {
      expect(reconnectState.reason).toBe('reconnect');
      expect(reconnectState.snapshot.participants.filter((p) => p.id === 'p_guest')).toHaveLength(1);
      expect(reconnectState.snapshot.chat.some((m) => m.text === 'Before reconnect')).toBe(true);
    }

    const joinedCountAfter = hostConn.clientWs.sent.filter(
      (e) => e.type === 'participant_joined' && e.participant.id === 'p_guest'
    ).length;
    expect(joinedCountAfter).toBe(1);
  });

  it('handles heartbeat ping/pong, stale presence cleanup via alarm, and Rabbi publisher lease failover', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('AlarmRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.cohost, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({
      store,
      env,
      now: () => currentNow,
      stalePresenceMs: 30_000,
    });
    const isolateA = cluster.createIsolateEnv();
    const isolateB = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_alarmroom')!;

    const hostConn = await connectClient({
      isolateEnv: isolateA,
      recordLookup: getRecord,
      roomId: 'AlarmRoom',
      participantId: 'p_host',
      token: fixtures.hostToken,
    });
    const cohostConn = await connectClient({
      isolateEnv: isolateB,
      recordLookup: getRecord,
      roomId: 'AlarmRoom',
      participantId: 'p_cohost',
      token: fixtures.cohostToken,
    });

    // Host initially holds the AI Rabbi LiveKit publisher lease
    const hostInit = hostConn.clientWs.sent.find((e) => e.type === 'room_state');
    if (hostInit?.type === 'room_state') {
      expect(hostInit.snapshot.rabbi.publisherParticipantId).toBe('p_host');
    }

    // Ping/pong heartbeat keeps cohost alive
    await hostConn.send({ type: 'ping' });
    expect(hostConn.clientWs.sent.some((e) => e.type === 'pong')).toBe(true);

    // Advance time 25s: cohost sends ping, host goes silent
    currentNow += 25_000;
    await cohostConn.send({ type: 'ping' });

    // Advance another 10s (host idle 35s > 30s stale threshold; cohost idle 10s)
    currentNow += 10_000;
    await getRecord().instance.alarm();

    expect(
      cohostConn.clientWs.sent.some(
        (e) => e.type === 'participant_left' && e.participantId === 'p_host' && e.newHostId === 'p_cohost'
      )
    ).toBe(true);
    expect(
      cohostConn.clientWs.sent.some(
        (e) => e.type === 'rabbi:publisher' && e.publisherParticipantId === 'p_cohost'
      )
    ).toBe(true);
  });

  it('enforces authorization for room mutations and AI Rabbi LiveKit publisher tokens', async () => {
    const store = new FakeChavrutaRoomStore();
    const apiKey = 'APItestkey12345';
    const apiSecret = 'test-livekit-secret-value-at-least-32-chars';
    const env = {
      LIVEKIT_URL: 'wss://test.livekit.cloud',
      LIVEKIT_API_KEY: apiKey,
      LIVEKIT_API_SECRET: apiSecret,
      CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net',
    };
    const fixtures = makeRoomFixtures('PermRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.cohost, fixtures.room.expiresAt);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const hub = createChavrutaRoomHub({ store, now: () => currentNow });

    // Guest (non-moderator) denied Rabbi publisher token
    const guestDenied = await hub.mintRabbiLiveKitPublisherToken({
      roomId: 'PermRoom',
      participantId: 'p_guest',
      participantToken: fixtures.guestToken,
      env,
    });
    expect(guestDenied.ok).toBe(false);
    if (!guestDenied.ok) expect(guestDenied.status).toBe(403);

    // Bad token denied with 401
    const badTokenDenied = await hub.mintRabbiLiveKitPublisherToken({
      roomId: 'PermRoom',
      participantId: 'p_host',
      participantToken: 'bad-token',
      env,
    });
    expect(badTokenDenied.ok).toBe(false);
    if (!badTokenDenied.ok) expect(badTokenDenied.status).toBe(401);

    // Host granted single-purpose publish-only LiveKit token under rabbi-ai-<roomId>
    const hostGranted = await hub.mintRabbiLiveKitPublisherToken({
      roomId: 'PermRoom',
      participantId: 'p_host',
      participantToken: fixtures.hostToken,
      env,
    });
    expect(hostGranted.ok).toBe(true);
    if (hostGranted.ok) {
      expect(hostGranted.data.identity).toBe(getRabbiLiveKitIdentity('PermRoom'));
      expect(isRabbiLiveKitIdentity(hostGranted.data.identity)).toBe(true);
      expect(hostGranted.data.room).toBe(getLiveKitRoomName('PermRoom'));

      const verifier = new TokenVerifier(apiKey, apiSecret);
      const claims = await verifier.verify(hostGranted.data.token);
      expect(claims.sub).toBe(getRabbiLiveKitIdentity('PermRoom'));
      expect(claims.video?.roomJoin).toBe(true);
      expect(claims.video?.canPublish).toBe(true);
      expect(claims.video?.canSubscribe).toBe(false);
      expect(claims.video?.canPublishData).toBe(false);
      expect(claims.video?.roomAdmin).toBe(false);
      expect(claims.video?.canPublishSources).toEqual(['microphone']);
    }

    // Cohost also allowed to publish AI Rabbi audio when holding lease
    const cohostGranted = await hub.mintRabbiLiveKitPublisherToken({
      roomId: 'PermRoom',
      participantId: 'p_cohost',
      participantToken: fixtures.cohostToken,
      env,
    });
    expect(cohostGranted.ok).toBe(true);

    // Non-host denied host:set_settings and host:delete_room inside DO
    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_permroom')!;

    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'PermRoom',
      participantId: 'p_guest',
      token: fixtures.guestToken,
    });

    await guestConn.send({ type: 'host:set_settings', settings: { locked: true } });
    await guestConn.send({ type: 'host:mute_all' });
    await guestConn.send({ type: 'host:delete_room' });

    expect(guestConn.clientWs.sent.some((e) => e.type === 'room:settings')).toBe(false);
    expect(guestConn.clientWs.sent.some((e) => e.type === 'force:mute')).toBe(false);
    expect(
      guestConn.clientWs.sent.some((e) => e.type === 'error' && e.code === 'forbidden')
    ).toBe(true);
    expect(guestConn.serverWs.closed).toBe(false);

    // Internal control route notifies connected clients on room deletion
    const deleted = await notifyRoomDurableObject(isolateEnv, 'PermRoom', {
      type: 'room_deleted',
      reason: 'Deleted by host',
    });
    expect(deleted).toBe(true);
    expect(
      guestConn.clientWs.sent.some((e) => e.type === 'kicked' && e.reason === 'Deleted by host')
    ).toBe(true);
    expect(guestConn.serverWs.closed).toBe(true);
    expect(guestConn.serverWs.closeCode).toBe(4410);
  });

  it('configures wrangler.jsonc with CHAVRUTA_ROOMS Durable Object binding and SQLite migration without wrangler.toml', () => {
    const root = process.cwd();
    expect(existsSync(resolve(root, 'wrangler.toml'))).toBe(false);

    const raw = readFileSync(resolve(root, 'wrangler.jsonc'), 'utf8');
    const stripped = raw.replace(/^\s*\/\/.*$/gm, '');
    const config = JSON.parse(stripped) as {
      main?: string;
      compatibility_flags?: string[];
      durable_objects?: { bindings?: Array<{ name: string; class_name: string }> };
      migrations?: Array<{ tag: string; new_sqlite_classes?: string[] }>;
    };

    expect(config.main).toBe('.output/server/worker-entry.mjs');
    expect(config.compatibility_flags).toContain('nodejs_compat');
    expect(config.durable_objects?.bindings).toEqual([
      { name: 'CHAVRUTA_ROOMS', class_name: 'ChavrutaRoomDurableObject' },
    ]);
    expect(config.migrations).toEqual([
      { tag: 'v1', new_sqlite_classes: ['ChavrutaRoomDurableObject'] },
    ]);
  });

  it('prunes stale/duplicate ghost participants and promotes a live user to host when prior host is gone', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('GhostRoom', currentNow - 180_000);
    // Simulate 3 stale ghost rows left in Supabase (including a stuck connected=true host)
    await store.createRoom(fixtures.room, {
      ...fixtures.host,
      connected: true,
      lastSeenAt: currentNow - 180_000,
    });
    await store.addParticipant(
      {
        ...fixtures.host,
        id: 'p_host_dup',
        connected: false,
        lastSeenAt: currentNow - 120_000,
      },
      fixtures.room.expiresAt
    );
    await store.addParticipant(
      {
        ...fixtures.guest,
        id: 'p_guest_old',
        name: 'Teati',
        connected: false,
        lastSeenAt: currentNow - 120_000,
      },
      fixtures.room.expiresAt
    );

    const hub = createChavrutaRoomHub({ store, now: () => currentNow });
    const joined = await hub.joinRoom({
      roomIdOrCode: 'TEST1234',
      displayName: 'Teati',
      env,
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    // Dead ghost host & stale duplicate rows were pruned, so Teati becomes host
    expect(joined.data.role).toBe('host');

    const persistedAfterJoin = await store.getRoomById('GhostRoom');
    expect(persistedAfterJoin?.participants.map((p) => p.id)).toEqual([joined.data.participantId]);

    // Connecting via DO also keeps only the single live participant as host with Rabbi publisher lease
    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_ghostroom')!;
    const conn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'GhostRoom',
      participantId: joined.data.participantId,
      token: joined.data.participantToken,
    });
    const init = conn.clientWs.sent.find((e) => e.type === 'room_state');
    expect(init?.type).toBe('room_state');
    if (init?.type === 'room_state') {
      expect(init.snapshot.participants).toHaveLength(1);
      expect(init.snapshot.participants[0]?.role).toBe('host');
      expect(init.snapshot.hostId).toBe(joined.data.participantId);
      expect(init.snapshot.rabbi.publisherParticipantId).toBe(joined.data.participantId);
    }
  });

  it('removes departing participants immediately on room:leave and HTTP leave without resurrecting them on sync', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('LeaveRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isoA = cluster.createIsolateEnv();
    const isoB = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_leaveroom')!;

    const hostConn = await connectClient({
      isolateEnv: isoA,
      recordLookup: getRecord,
      roomId: 'LeaveRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv: isoB,
      recordLookup: getRecord,
      roomId: 'LeaveRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    // Host leaves explicitly via room:leave
    await hostConn.send({ type: 'room:leave' });

    const persistedAfterLeave = await store.getRoomById('LeaveRoom');
    expect(persistedAfterLeave?.participants.map((p) => p.id)).toEqual([fixtures.guest.id]);
    expect(persistedAfterLeave?.room.hostId).toBe(fixtures.guest.id);

    const leftEv = guestConn.clientWs.sent.find((e) => e.type === 'participant_left');
    expect(leftEv).toMatchObject({
      type: 'participant_left',
      participantId: fixtures.host.id,
      newHostId: fixtures.guest.id,
    });

    // Syncing right after leave must NOT resurrect the departed host even if stale DB read returns it
    await guestConn.send({ type: 'sync:participants' });
    const syncState = [...guestConn.clientWs.sent].reverse().find((e) => e.type === 'room_state');
    expect(syncState?.type).toBe('room_state');
    if (syncState?.type === 'room_state') {
      expect(syncState.snapshot.participants.map((p) => p.id)).toEqual([fixtures.guest.id]);
      expect(syncState.snapshot.participants[0]?.role).toBe('host');
      expect(syncState.snapshot.hostId).toBe(fixtures.guest.id);
    }

    // Hub HTTP leaveParticipant is also idempotent and removes remaining participant cleanly
    const hub = createChavrutaRoomHub({ store, now: () => currentNow });
    const httpLeave = await hub.leaveParticipant({
      roomId: 'LeaveRoom',
      participantId: fixtures.guest.id,
      participantToken: fixtures.guestToken,
      env,
    });
    expect(httpLeave).toMatchObject({ ok: true, left: true });
    const persistedAfterAll = await store.getRoomById('LeaveRoom');
    expect(persistedAfterAll?.participants).toHaveLength(0);
  });

  it('preserves non-string CHAVRUTA_ROOMS Durable Object binding through readCloudflareRequestEnv', async () => {
    const store = new FakeChavrutaRoomStore();
    const cluster = createMockDoCluster({
      store,
      env: { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' },
      now: () => Date.now(),
    });
    const fakeNs = cluster.createIsolateEnv()['CHAVRUTA_ROOMS'] as DurableObjectNamespaceLike;

    registerChavrutaRuntimeEnv({
      SUPABASE_URL: 'https://example.supabase.co',
      CHAVRUTA_ROOMS: fakeNs,
    });

    const req = new Request('https://daf.linguavision.net/api/talmud/rooms-join', {
      method: 'POST',
    }) as Request & { runtime?: { cloudflare?: { env?: Record<string, unknown> } } };
    req.runtime = {
      cloudflare: {
        env: {
          SUPABASE_URL: 'https://example.supabase.co',
          CHAVRUTA_ROOMS: fakeNs,
        },
      },
    };

    const extracted = readCloudflareRequestEnv(req);
    expect(extracted?.['CHAVRUTA_ROOMS']).toBe(fakeNs);

    const notified = await notifyRoomDurableObject(extracted, 'bind-check-room', {
      type: 'refresh_state',
    });
    expect(notified).toBe(true);
  });

  it('relays directional screen-share ICE metadata to the intended participant', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('DirectionalIceRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get(`do_${normalizeDurableObjectRoomKey('DirectionalIceRoom')}`)!;

    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'DirectionalIceRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'DirectionalIceRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await hostConn.send({ type: 'screen:start' });
    await hostConn.send({
      type: 'rtc:offer',
      targetId: fixtures.guest.id,
      negotiationId: 'negotiation-42',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    expect(guestConn.clientWs.sent).toContainEqual({
      type: 'rtc:offer',
      fromId: fixtures.host.id,
      negotiationId: 'negotiation-42',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });

    await guestConn.send({
      type: 'rtc:answer',
      targetId: fixtures.host.id,
      negotiationId: 'negotiation-42',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    expect(hostConn.clientWs.sent).toContainEqual({
      type: 'rtc:answer',
      fromId: fixtures.guest.id,
      negotiationId: 'negotiation-42',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });

    await hostConn.send({
      type: 'rtc:ice',
      targetId: fixtures.guest.id,
      peerSide: 'outgoing',
      negotiationId: 'negotiation-42',
      candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host',
      sdpMid: '0',
      sdpMLineIndex: 0,
      kind: 'screen',
    });

    expect(guestConn.clientWs.sent).toContainEqual({
      type: 'rtc:ice',
      fromId: fixtures.host.id,
      peerSide: 'outgoing',
      negotiationId: 'negotiation-42',
      candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host',
      sdpMid: '0',
      sdpMLineIndex: 0,
      kind: 'screen',
    });
  });

  it('does not relay screen-share SDP or ICE when neither participant owns an active share', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('InactiveScreenShareRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get(`do_${normalizeDurableObjectRoomKey('InactiveScreenShareRoom')}`)!;
    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'InactiveScreenShareRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'InactiveScreenShareRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await guestConn.send({
      type: 'rtc:offer',
      targetId: fixtures.host.id,
      negotiationId: 'inactive-offer',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    await guestConn.send({
      type: 'rtc:answer',
      targetId: fixtures.host.id,
      negotiationId: 'inactive-answer',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    await guestConn.send({
      type: 'rtc:ice',
      targetId: fixtures.host.id,
      peerSide: 'outgoing',
      negotiationId: 'inactive-ice',
      candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host',
      kind: 'screen',
    });

    expect(hostConn.clientWs.sent).not.toContainEqual(expect.objectContaining({ type: 'rtc:offer' }));
    expect(hostConn.clientWs.sent).not.toContainEqual(expect.objectContaining({ type: 'rtc:answer' }));
    expect(hostConn.clientWs.sent).not.toContainEqual(expect.objectContaining({ type: 'rtc:ice' }));
    expect(guestConn.clientWs.sent).toContainEqual({ type: 'force:stop_screen' });
  });

  it('blocks late screen-share signaling after the active sharer stops sharing', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('StoppedScreenShareRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_' + normalizeDurableObjectRoomKey('StoppedScreenShareRoom'))!;
    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'StoppedScreenShareRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'StoppedScreenShareRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await hostConn.send({ type: 'screen:start' });
    await hostConn.send({
      type: 'rtc:offer',
      targetId: fixtures.guest.id,
      negotiationId: 'before-stop',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    expect(guestConn.clientWs.sent).toContainEqual(expect.objectContaining({
      type: 'rtc:offer',
      fromId: fixtures.host.id,
      negotiationId: 'before-stop',
    }));

    const relayedBeforeStop = guestConn.clientWs.sent.filter(
      (event) => event.type === 'rtc:offer' || event.type === 'rtc:ice'
    ).length;
    await hostConn.send({ type: 'screen:stop' });
    await hostConn.send({
      type: 'rtc:offer',
      targetId: fixtures.guest.id,
      negotiationId: 'after-stop',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });
    await hostConn.send({
      type: 'rtc:ice',
      targetId: fixtures.guest.id,
      peerSide: 'incoming',
      negotiationId: 'after-stop',
      candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host',
      kind: 'screen',
    });

    expect(
      guestConn.clientWs.sent.filter(
        (event) => event.type === 'rtc:offer' || event.type === 'rtc:ice'
      )
    ).toHaveLength(relayedBeforeStop);
    expect(hostConn.clientWs.sent).toContainEqual({ type: 'force:stop_screen' });
  });

  it('removes a disconnected screen-share owner and notifies the remaining room', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('ScreenShareDisconnectRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get(`do_${normalizeDurableObjectRoomKey('ScreenShareDisconnectRoom')}`)!;
    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'ScreenShareDisconnectRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'ScreenShareDisconnectRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await guestConn.send({ type: 'screen:start' });
    const activeRoom = await store.getRoomById('ScreenShareDisconnectRoom');
    expect(activeRoom?.participants.find((p) => p.id === fixtures.guest.id)?.screenSharing).toBe(true);

    await getRecord().instance.webSocketClose(guestConn.serverWs, 1001, 'network_disconnect');

    const afterDisconnect = await store.getRoomById('ScreenShareDisconnectRoom');
    expect(afterDisconnect?.participants.some((p) => p.id === fixtures.guest.id)).toBe(false);
    expect(hostConn.clientWs.sent).toContainEqual({
      type: 'participant_left',
      participantId: fixtures.guest.id,
    });
  });

  it('persists the previous screen-share owner as stopped when another participant takes over', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('ScreenShareHandoffRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get(`do_${normalizeDurableObjectRoomKey('ScreenShareHandoffRoom')}`)!;
    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'ScreenShareHandoffRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'ScreenShareHandoffRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await guestConn.send({ type: 'screen:start' });
    await hostConn.send({ type: 'screen:start' });

    const persistedRoom = await store.getRoomById('ScreenShareHandoffRoom');
    expect(persistedRoom?.participants.find((p) => p.id === fixtures.guest.id)?.screenSharing).toBe(false);
    expect(persistedRoom?.participants.find((p) => p.id === fixtures.host.id)?.screenSharing).toBe(true);
    expect(guestConn.clientWs.sent).toContainEqual({ type: 'force:stop_screen' });
  });

  it('rejects screen-share offers from participants when room settings restrict sharing', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('RestrictedScreenShareRoom', currentNow);
    fixtures.room.settings.allowParticipantScreenShare = false;
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get(`do_${normalizeDurableObjectRoomKey('RestrictedScreenShareRoom')}`)!;

    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'RestrictedScreenShareRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'RestrictedScreenShareRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    await guestConn.send({
      type: 'rtc:offer',
      targetId: fixtures.host.id,
      negotiationId: 'restricted-offer-1',
      sdp: 'v=0\\r\\n',
      kind: 'screen',
    });

    expect(hostConn.clientWs.sent).not.toContainEqual(expect.objectContaining({
      type: 'rtc:offer',
      fromId: fixtures.guest.id,
    }));
    expect(guestConn.clientWs.sent).toContainEqual({
      type: 'force:stop_screen',
    });
  });

  it('ignores queued messages from a superseded socket after participant reconnects', async () => {
    let currentNow = Date.now();
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('StaleSocketRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_stalesocketroom')!;

    const oldConnection = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'StaleSocketRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });
    // Distinguish the old and replacement connection generations in socket attachments.
    currentNow += 1;
    const replacementConnection = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'StaleSocketRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    // A queued leave from the replaced socket must not evict the active participant.
    await getRecord().instance.webSocketMessage(
      oldConnection.serverWs,
      JSON.stringify({ type: 'room:leave' })
    );
    const afterStaleLeave = await store.getRoomById('StaleSocketRoom');
    expect(afterStaleLeave?.participants.some((p) => p.id === fixtures.guest.id)).toBe(true);

    await replacementConnection.send({ type: 'ping' });
    const afterCurrentPing = await store.getRoomById('StaleSocketRoom');
    expect(afterCurrentPing?.participants.some((p) => p.id === fixtures.guest.id)).toBe(true);
  });

  it('does not broadcast a second participant_left when a delayed close follows alarm cleanup', async () => {
    let currentNow = Date.now();
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('LateCloseAfterAlarmRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({
      store,
      env,
      now: () => currentNow,
      stalePresenceMs: 1_000,
    });
    const isolateEnv = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_latecloseafteralarmroom')!;
    const hostConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'LateCloseAfterAlarmRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv,
      recordLookup: getRecord,
      roomId: 'LateCloseAfterAlarmRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    currentNow += 2_000;
    await hostConn.send({ type: 'ping' });
    await getRecord().instance.alarm();

    const afterAlarm = await store.getRoomById('LateCloseAfterAlarmRoom');
    expect(afterAlarm?.participants.some((p) => p.id === fixtures.guest.id)).toBe(false);
    const leftEventsAfterAlarm = hostConn.clientWs.sent.filter(
      (event) => event.type === 'participant_left' && event.participantId === fixtures.guest.id
    );
    expect(leftEventsAfterAlarm).toHaveLength(1);

    // Cloudflare can deliver the socket close callback after alarm() has already
    // removed the participant and cleared the active socket maps.
    await getRecord().instance.webSocketClose(guestConn.serverWs, 1001, 'late_alarm_close');

    const leftEventsAfterLateClose = hostConn.clientWs.sent.filter(
      (event) => event.type === 'participant_left' && event.participantId === fixtures.guest.id
    );
    expect(leftEventsAfterLateClose).toHaveLength(1);
  });

  it('cleans up participant on hibernation webSocketClose wrapper mismatch and reconciles on ping', async () => {
    let currentNow = Date.now();
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const fixtures = makeRoomFixtures('HibCloseRoom', currentNow);
    await store.createRoom(fixtures.room, fixtures.host);
    await store.addParticipant(fixtures.guest, fixtures.room.expiresAt);

    const cluster = createMockDoCluster({ store, env, now: () => currentNow });
    const isoA = cluster.createIsolateEnv();
    const isoB = cluster.createIsolateEnv();
    const getRecord = () => cluster.instances.get('do_hibcloseroom')!;

    const hostConn = await connectClient({
      isolateEnv: isoA,
      recordLookup: getRecord,
      roomId: 'HibCloseRoom',
      participantId: fixtures.host.id,
      token: fixtures.hostToken,
    });
    const guestConn = await connectClient({
      isolateEnv: isoB,
      recordLookup: getRecord,
      roomId: 'HibCloseRoom',
      participantId: fixtures.guest.id,
      token: fixtures.guestToken,
    });

    // Simulate hibernation returning a distinct JS wrapper with matching connectedAt attachment
    const guestAttachment = guestConn.serverWs.deserializeAttachment();
    const wrapperWs = new MockWebSocket();
    wrapperWs.serializeAttachment(guestAttachment);
    await getRecord().instance.webSocketClose(wrapperWs, 1001, 'hibernation_close');

    const afterClose = await store.getRoomById('HibCloseRoom');
    expect(afterClose?.participants.map((p) => p.id)).toEqual([fixtures.host.id]);
    expect(
      hostConn.clientWs.sent.some(
        (e) => e.type === 'participant_left' && e.participantId === fixtures.guest.id
      )
    ).toBe(true);

    // Simulate a missed internal control push when a new user joins Supabase directly
    const lateUserToken = 'late-user-token-123456';
    await store.addParticipant(
      {
        id: 'pt_late_user',
        roomId: 'HibCloseRoom',
        name: 'LateLearner',
        role: 'participant',
        muted: true,
        videoOn: false,
        screenSharing: false,
        handRaisedAt: null,
        isSpotlight: false,
        hasRabbiFloor: false,
        tokenHash: hashParticipantToken(lateUserToken),
        connected: true,
        joinedAt: currentNow + 5000,
        lastSeenAt: currentNow + 12000,
      },
      currentNow + 60_000
    );

    // Advance clock past 10s ping reconciliation window and send ping from host
    currentNow += 12_000;
    await hostConn.send({ type: 'ping' });
    // Flush background reconciliation microtasks
    await new Promise((r) => setTimeout(r, 15));

    expect(
      hostConn.clientWs.sent.some(
        (e) => e.type === 'participant_joined' && e.participant.id === 'pt_late_user'
      )
    ).toBe(true);
  });

  it('reuses device-saved participantId across 3x leave/rejoin without duplicates and preserves creator host role', async () => {
    const store = new FakeChavrutaRoomStore();
    const env = { CHAVRUTA_ALLOWED_ORIGINS: 'https://daf.linguavision.net' };
    const hub = createChavrutaRoomHub({ store, now: () => Date.now() });

    const created = await hub.createRoom(
      {
        title: 'Resume Test',
        displayName: 'HostA',
        visibility: 'public',
        lang: 'ka',
        studyLevel: 'intermediate',
        initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
      },
      null,
      env
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const { room, participantId, participantToken } = created.data;

    // Guest joins once
    const guestJoin = await hub.joinRoom({
      roomIdOrCode: room.id,
      displayName: 'GuestB',
      env,
    });
    expect(guestJoin.ok).toBe(true);
    if (!guestJoin.ok) return;

    // Guest rejoins 3 times using saved resumeParticipantId + resumeToken
    for (let i = 0; i < 3; i += 1) {
      const rejoined = await hub.joinRoom({
        roomIdOrCode: room.id,
        displayName: 'GuestB',
        resumeParticipantId: guestJoin.data.participantId,
        resumeToken: guestJoin.data.participantToken,
        env,
      });
      expect(rejoined.ok).toBe(true);
      if (!rejoined.ok) return;
      expect(rejoined.data.participantId).toBe(guestJoin.data.participantId);
      expect(rejoined.data.participantToken).toBe(guestJoin.data.participantToken);
    }

    // Host leaves and rejoins with creator reclaimToken -> must regain host without duplicating
    const hostLeave = await hub.leaveParticipant({
      roomId: room.id,
      participantId,
      participantToken,
      env,
    });
    expect(hostLeave.ok).toBe(true);

    const hostRejoin = await hub.joinRoom({
      roomIdOrCode: room.id,
      displayName: 'HostA',
      reclaimToken: participantToken,
      env,
    });
    expect(hostRejoin.ok).toBe(true);
    if (!hostRejoin.ok) return;
    expect(hostRejoin.data.role).toBe('host');

    const persisted = await store.getRoomById(room.id);
    expect(persisted?.participants).toHaveLength(2);
    expect(persisted?.room.hostId).toBe(hostRejoin.data.participantId);
  });

  it('preserves _creatorTokenHash on cold SupabaseRoomStore rabbiState updates', async () => {
    const patches: Array<Record<string, unknown>> = [];
    const coldFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        patches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return new Response(null, { status: 204 });
      }
      if (url.includes('select=rabbi_state')) {
        return new Response(
          JSON.stringify([{ rabbi_state: { status: 'disconnected', _creatorTokenHash: 'saved-hash-xyz' } }]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('[]', { status: 200 });
    };

    const store = new SupabaseRoomStore({
      supabaseUrl: 'https://example.supabase.co',
      serviceRoleKey: 'test-service-role-key',
      fetchImpl: coldFetch,
    });

    await store.updateRoom('rm_cold', {
      updatedAt: 123456,
      rabbiState: {
        status: 'connected',
        expression: 'listening',
        errorMessage: null,
        errorCode: null,
        floorParticipantId: null,
        floorParticipantName: null,
        syncedRefLabel: null,
      },
    });

    expect(patches).toHaveLength(1);
    expect(patches[0]?.['rabbi_state']).toMatchObject({
      status: 'connected',
      _creatorTokenHash: 'saved-hash-xyz',
    });
  });

  it('deletes all public, private, and expired rooms via hub admin helpers and clears cache', async () => {
    const now = Date.now();
    const store = new FakeChavrutaRoomStore();
    const hub = createChavrutaRoomHub({ store, now: () => now });
    const env = {};

    const pub = await hub.createRoom(
      {
        title: 'Public',
        displayName: 'A',
        visibility: 'public',
        lang: 'ka',
        studyLevel: 'intermediate',
        initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
      },
      null,
      env
    );
    const priv = await hub.createRoom(
      {
        title: 'Private',
        displayName: 'B',
        visibility: 'private',
        lang: 'ka',
        studyLevel: 'intermediate',
        initialDaf: { tractateId: 'berakhot', dafId: '2b', folioLabel: 'Berakhot 2b' },
      },
      null,
      env
    );
    expect(pub.ok && priv.ok).toBe(true);
    if (!pub.ok || !priv.ok) return;

    await store.updateRoom(priv.data.room.id, {
      updatedAt: now,
      expiresAt: now - 10_000,
    });

    const summary = await hub.getAllRoomsSummary(env);
    expect(summary.ok).toBe(true);
    if (!summary.ok) return;
    expect(summary.summary).toEqual({
      total: 2,
      publicCount: 1,
      privateCount: 1,
      expiredCount: 1,
    });

    const deleted = await hub.deleteAllRoomsByAdmin(env);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.deletedCount).toBe(2);
    expect(await store.listAllRooms()).toHaveLength(0);
    expect(await hub.listPublicRoomsAsync(env)).toHaveLength(0);
  });
});
