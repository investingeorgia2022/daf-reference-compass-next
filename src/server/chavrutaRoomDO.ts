import { timingSafeEqual } from 'node:crypto';
import {
  attachChavrutaLiveBridge,
  isAllowedWsOrigin,
  logWsOriginRejection,
  type LiveBridgeClientSocket,
} from './chavrutaLiveBridge';
import {
  MAX_RABBI_AUTO_RETRIES,
  RABBI_AUTO_RETRY_DELAYS_MS,
  buildGroupRabbiStartPrompt,
  isRetryableRabbiError,
  resolveEffectiveFolioLabel,
  resolveRoomDafSourceLookup,
} from './chavrutaRabbiRoomContext';
import {
  CHAVRUTA_ROOM_MAX_PARTICIPANTS,
  canParticipantShareScreen,
  sanitizeChatText,
  sanitizeRoomTitle,
  type RoomChatMessage,
  type RoomClientEvent,
  type RoomParticipant,
  type RoomRabbiState,
  type RoomRabbiStatus,
  type RoomRole,
  type RoomServerEvent,
  type RoomSettings,
  type RoomSnapshot,
  type RoomVisibility,
  type SyncedDafState,
} from '../features/chavruta/roomTypes';
import type { ChavrutaLang } from '../features/chavruta/chavrutaPrompt';
import {
  RABBI_STATES,
  type ChavrutaStudyLevel,
  type RabbiState,
} from '../features/chavruta/chavrutaTypes';
import {
  CHAVRUTA_MAX_CONTEXT_SOURCES,
  formatAttachedSourcesForPrompt,
  sanitizeContextSource,
  validateDafFocusArgs,
  type AttachedContextSource,
} from '../features/chavruta/contextTextTypes';
import {
  sanitizeVisualArtifact,
  validateVisualToolArgs,
  type VisualArtifact,
} from '../features/chavruta/visualTypes';
import {
  CHAVRUTA_ROOM_DEFAULT_TTL_MS,
  CHAVRUTA_ROOM_EMPTY_TTL_MS,
  RoomStoreError,
  hashParticipantToken,
  readChavrutaEnv,
  readChavrutaRoomsBinding,
  registerChavrutaRuntimeEnv,
  resolveChavrutaRoomStore,
  type ChavrutaRoomStore,
  type PersistedRoomWithParticipants,
} from './chavrutaRoomStore';
import {
  sanitizeResearchSession,
  type ChavrutaResearchSession,
} from '../features/chavruta/chavrutaResearchTypes';
import {
  formatResearchSessionForRabbiPrompt,
  handleChavrutaResearchEvent,
  isResearchClientEventType,
  parseResearchClientEvent,
} from './chavrutaResearchController';
import type { EngineExecutionDeps } from './torahIntelligenceEngine';

export const DO_STORAGE_STATE_KEY = 'chavruta_room_state_v1';
export const DO_HEARTBEAT_SWEEP_MS = 30_000;
export const DO_STALE_PRESENCE_MS = 90_000;
const MAX_CHAT_HISTORY = 120;
const MAX_CLIENT_MSG_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_CHUNK_LEN = 1_000_000;
const MAX_SNAPSHOT_LEN = 1_500_000;
const MAX_RTC_SDP_LEN = 128_000;
const MAX_RTC_CANDIDATE_LEN = 8_000;
const ALLOWED_RABBI_STATES = new Set<string>(RABBI_STATES);

export interface DurableObjectIdLike {
  toString(): string;
}

export interface DurableObjectStubLike {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): DurableObjectIdLike;
  get(id: DurableObjectIdLike): DurableObjectStubLike;
}

export interface DurableObjectStorageLike {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean | void>;
  deleteAll?(): Promise<void>;
  setAlarm?(scheduledTime: number | Date): Promise<void>;
  deleteAlarm?(): Promise<void>;
}

export interface DurableObjectWebSocketLike {
  accept?: () => void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener?(type: string, listener: (event: { data?: unknown }) => void): void;
  serializeAttachment?(value: unknown): void;
  deserializeAttachment?(): unknown;
}

export interface DurableObjectStateLike {
  id?: DurableObjectIdLike;
  storage: DurableObjectStorageLike;
  acceptWebSocket?(ws: DurableObjectWebSocketLike, tags?: string[]): void;
  getWebSockets?(tag?: string): DurableObjectWebSocketLike[];
  blockConcurrencyWhile?<T>(callback: () => Promise<T>): Promise<T>;
  waitUntil?(promise: Promise<unknown>): void;
}

interface StoredParticipant {
  id: string;
  name: string;
  role: RoomRole;
  muted: boolean;
  videoOn: boolean;
  screenSharing: boolean;
  handRaisedAt: number | null;
  isSpotlight: boolean;
  hasRabbiFloor: boolean;
  tokenHash: string;
  connected: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

interface StoredRoomState {
  id: string;
  title: string;
  visibility: RoomVisibility;
  inviteCode: string;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  hostId: string;
  settings: RoomSettings;
  syncedDaf: SyncedDafState;
  participants: Record<string, StoredParticipant>;
  chat: RoomChatMessage[];
  attachedContexts: AttachedContextSource[];
  activeVisual: VisualArtifact | null;
  rabbiState: RoomRabbiState;
  researchSession?: ChavrutaResearchSession | undefined;
  creatorTokenHash?: string | undefined;
  recentlyRemovedIds?: Record<string, number> | undefined;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  closedAt: number | null;
}

interface SocketAttachment {
  participantId: string;
  roomId: string;
  connectedAt: number;
}

interface ActiveRabbiHandle {
  sendToBridge: (payload: Record<string, unknown>) => void;
  closeBridge: () => void;
  activeOutputMessageId: string | null;
  activeOutputText: string;
  activeInputMessageId: string | null;
  activeInputText: string;
  usingUserKey: boolean;
  hasConnectedOnce: boolean;
  fallbackAttempted: boolean;
  activePassageText: string;
  activeFolioLabel: string;
  retryCount: number;
  manualStop: boolean;
}

export interface ChavrutaRoomDoOptions {
  store?: ChavrutaRoomStore;
  now?: () => number;
  stalePresenceMs?: number;
  roomTtlMs?: number;
  emptyRoomTtlMs?: number;
  webSocketPairFactory?: () => { 0: DurableObjectWebSocketLike; 1: DurableObjectWebSocketLike };
  researchEngineDeps?: EngineExecutionDeps;
}

export type DoInternalControlPayload =
  | { type: 'participant_reconcile'; participantId?: string; role?: RoomRole }
  | { type: 'participant_left'; participantId: string; newHostId?: string }
  | { type: 'room_deleted'; reason?: string }
  | { type: 'refresh_state' };

export function normalizeDurableObjectRoomKey(roomId: string): string {
  return roomId.trim().toLowerCase();
}

export function getChavrutaRoomsNamespace(env: unknown): DurableObjectNamespaceLike | null {
  const candidate = readChavrutaRoomsBinding(env);
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof (candidate as DurableObjectNamespaceLike).idFromName === 'function' &&
    typeof (candidate as DurableObjectNamespaceLike).get === 'function'
  ) {
    return candidate as DurableObjectNamespaceLike;
  }
  return null;
}

export function getRoomDurableObjectStub(
  namespace: DurableObjectNamespaceLike,
  roomId: string
): DurableObjectStubLike {
  const key = normalizeDurableObjectRoomKey(roomId);
  if (!key) {
    throw new Error('Cannot resolve Durable Object stub for an empty roomId.');
  }
  const id = namespace.idFromName(key);
  return namespace.get(id);
}

/**
 * Routes an incoming `/api/chavruta/room-ws` WebSocket upgrade directly to the
 * single deterministic Durable Object instance owning `roomId`.
 */
export async function routeRoomWsToDurableObject(
  request: Request,
  env: unknown
): Promise<Response | null> {
  const namespace = getChavrutaRoomsNamespace(env);
  if (!namespace) return null;

  let parsed: URL;
  try {
    parsed = new URL(request.url);
  } catch {
    return new Response(JSON.stringify({ ok: false, code: 'invalid_request', message: 'Invalid URL.' }), {
      status: 400,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const rawRoomId = (parsed.searchParams.get('roomId') ?? '').trim();
  if (!rawRoomId) {
    return new Response(
      JSON.stringify({ ok: false, code: 'unauthorized', message: 'roomId is required.' }),
      {
        status: 401,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      }
    );
  }

  const stub = getRoomDurableObjectStub(namespace, rawRoomId);
  return stub.fetch(request);
}

export async function notifyRoomDurableObject(
  env: unknown,
  roomId: string,
  payload: DoInternalControlPayload
): Promise<boolean> {
  const namespace = getChavrutaRoomsNamespace(env);
  if (!namespace || !roomId.trim()) return false;
  try {
    const stub = getRoomDurableObjectStub(namespace, roomId);
    const res = await stub.fetch('https://chavruta-room.internal/internal/room-event', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (err) {
    console.warn(
      '[chavruta-room-do] Failed to notify DO:',
      err instanceof Error ? err.message : 'unknown'
    );
    return false;
  }
}

function tokensEqualHash(storedHash: string, candidateToken: string): boolean {
  if (!storedHash || !candidateToken) return false;
  const candidateHash = hashParticipantToken(candidateToken);
  const a = Buffer.from(storedHash, 'utf8');
  const b = Buffer.from(candidateHash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isLiveKitConfiguredInEnv(env: unknown): boolean {
  return Boolean(
    readChavrutaEnv('LIVEKIT_URL', env) &&
      readChavrutaEnv('LIVEKIT_API_KEY', env) &&
      readChavrutaEnv('LIVEKIT_API_SECRET', env)
  );
}

function toPublicParticipant(p: StoredParticipant): RoomParticipant {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    muted: p.muted,
    videoOn: p.videoOn,
    screenSharing: Boolean(p.screenSharing),
    handRaisedAt: p.handRaisedAt,
    isSpotlight: p.isSpotlight,
    hasRabbiFloor: p.hasRabbiFloor,
    joinedAt: p.joinedAt,
  };
}

function isModeratorRole(role: RoomRole): boolean {
  return role === 'host' || role === 'cohost';
}

function makeMsgId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function parseDoClientEvent(raw: string): RoomClientEvent | null {
  if (raw.length > MAX_CLIENT_MSG_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const type = obj['type'];

  switch (type) {
    case 'ping':
      return { type: 'ping' };
    case 'room:leave':
      return { type: 'room:leave' };
    case 'sync:participants':
      return { type: 'sync:participants' };
    case 'host:delete_room':
      return { type: 'host:delete_room' };
    case 'chat:send': {
      const id = typeof obj['id'] === 'string' ? obj['id'].trim().slice(0, 80) : '';
      const text = sanitizeChatText(obj['text']);
      if (!id || !text) return null;
      return { type: 'chat:send', id, text };
    }
    case 'hand:toggle':
      return { type: 'hand:toggle', raised: Boolean(obj['raised']) };
    case 'media:state':
      return {
        type: 'media:state',
        ...(typeof obj['muted'] === 'boolean' ? { muted: obj['muted'] } : {}),
        ...(typeof obj['videoOn'] === 'boolean' ? { videoOn: obj['videoOn'] } : {}),
      };
    case 'screen:start':
      return { type: 'screen:start' };
    case 'screen:stop':
      return { type: 'screen:stop' };
    case 'rtc:offer': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      const sdp = typeof obj['sdp'] === 'string' ? obj['sdp'] : '';
      if (!targetId || !sdp || sdp.length > MAX_RTC_SDP_LEN || obj['kind'] !== 'screen') return null;
      return { type: 'rtc:offer', targetId, sdp, kind: 'screen' };
    }
    case 'rtc:answer': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      const sdp = typeof obj['sdp'] === 'string' ? obj['sdp'] : '';
      if (!targetId || !sdp || sdp.length > MAX_RTC_SDP_LEN || obj['kind'] !== 'screen') return null;
      return { type: 'rtc:answer', targetId, sdp, kind: 'screen' };
    }
    case 'rtc:ice': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      const candidate = typeof obj['candidate'] === 'string' ? obj['candidate'] : '';
      if (!targetId || !candidate || candidate.length > MAX_RTC_CANDIDATE_LEN || obj['kind'] !== 'screen') {
        return null;
      }
      const sdpMid =
        typeof obj['sdpMid'] === 'string' ? obj['sdpMid'].slice(0, 64) : obj['sdpMid'] === null ? null : undefined;
      const sdpMLineIndex =
        typeof obj['sdpMLineIndex'] === 'number' && Number.isFinite(obj['sdpMLineIndex'])
          ? obj['sdpMLineIndex']
          : obj['sdpMLineIndex'] === null
            ? null
            : undefined;
      return {
        type: 'rtc:ice',
        targetId,
        candidate,
        ...(sdpMid !== undefined ? { sdpMid } : {}),
        ...(sdpMLineIndex !== undefined ? { sdpMLineIndex } : {}),
        kind: 'screen',
      };
    }
    case 'daf:sync': {
      const tractateId = typeof obj['tractateId'] === 'string' ? obj['tractateId'].trim().slice(0, 80) : '';
      const dafId = typeof obj['dafId'] === 'string' ? obj['dafId'].trim().slice(0, 40) : '';
      const folioLabel = sanitizeRoomTitle(obj['folioLabel']);
      if (!tractateId || !dafId || !folioLabel) return null;
      const activeSourceRef =
        typeof obj['activeSourceRef'] === 'string' ? obj['activeSourceRef'].trim().slice(0, 140) : undefined;
      const highlightWord =
        typeof obj['highlightWord'] === 'string' ? obj['highlightWord'].trim().slice(0, 120) : undefined;
      return {
        type: 'daf:sync',
        tractateId,
        dafId,
        folioLabel,
        ...(activeSourceRef ? { activeSourceRef } : {}),
        ...(highlightWord ? { highlightWord } : {}),
      };
    }
    case 'rabbi:start': {
      const passageText = typeof obj['passageText'] === 'string' ? obj['passageText'].slice(0, 20_000) : undefined;
      const folioLabel = typeof obj['folioLabel'] === 'string' ? sanitizeRoomTitle(obj['folioLabel']) : undefined;
      let userApiKey: string | undefined;
      if (typeof obj['userApiKey'] === 'string') {
        const trimmed = obj['userApiKey'].trim();
        if (trimmed.length >= 10 && trimmed.length <= 200 && !/\s/.test(trimmed)) {
          userApiKey = trimmed;
        }
      }
      return {
        type: 'rabbi:start',
        ...(passageText ? { passageText } : {}),
        ...(folioLabel ? { folioLabel } : {}),
        ...(userApiKey ? { userApiKey } : {}),
      };
    }
    case 'rabbi:stop':
      return { type: 'rabbi:stop' };
    case 'rabbi:interrupt':
      return { type: 'rabbi:interrupt' };
    case 'rabbi:ask': {
      const id = typeof obj['id'] === 'string' ? obj['id'].trim().slice(0, 80) : '';
      const text = sanitizeChatText(obj['text']);
      if (!id || !text) return null;
      return { type: 'rabbi:ask', id, text };
    }
    case 'rabbi:audio': {
      const data = typeof obj['data'] === 'string' ? obj['data'] : '';
      if (!data || data.length > MAX_AUDIO_CHUNK_LEN) return null;
      return { type: 'rabbi:audio', data };
    }
    case 'rabbi:audio_end':
      return { type: 'rabbi:audio_end' };
    case 'rabbi:snapshot': {
      const data = typeof obj['data'] === 'string' ? obj['data'] : '';
      const folioLabel = sanitizeRoomTitle(obj['folioLabel']);
      if (!data || data.length > MAX_SNAPSHOT_LEN || !folioLabel) return null;
      return { type: 'rabbi:snapshot', data, folioLabel };
    }
    case 'rabbi:claim_floor':
      return { type: 'rabbi:claim_floor' };
    case 'rabbi:release_floor':
      return { type: 'rabbi:release_floor' };
    case 'host:grant_floor': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : null;
      return { type: 'host:grant_floor', targetId };
    }
    case 'host:mute_participant': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      if (!targetId) return null;
      return { type: 'host:mute_participant', targetId };
    }
    case 'host:mute_all':
      return { type: 'host:mute_all' };
    case 'host:set_settings': {
      const rawSettings = obj['settings'];
      if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) return null;
      const rs = rawSettings as Record<string, unknown>;
      const settings: Partial<RoomSettings> = {};
      if (typeof rs['allowSelfUnmute'] === 'boolean') settings.allowSelfUnmute = rs['allowSelfUnmute'];
      if (typeof rs['allowParticipantAskRabbi'] === 'boolean') {
        settings.allowParticipantAskRabbi = rs['allowParticipantAskRabbi'];
      }
      if (typeof rs['allowParticipantScreenShare'] === 'boolean') {
        settings.allowParticipantScreenShare = rs['allowParticipantScreenShare'];
      }
      if (typeof rs['isLocked'] === 'boolean') settings.isLocked = rs['isLocked'];
      return { type: 'host:set_settings', settings };
    }
    case 'host:set_spotlight': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : null;
      return { type: 'host:set_spotlight', targetId };
    }
    case 'host:set_role': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      const role = obj['role'];
      if (!targetId || (role !== 'cohost' && role !== 'participant')) return null;
      return { type: 'host:set_role', targetId, role };
    }
    case 'host:remove_participant': {
      const targetId = typeof obj['targetId'] === 'string' ? obj['targetId'].trim().slice(0, 80) : '';
      if (!targetId) return null;
      return { type: 'host:remove_participant', targetId };
    }
    case 'context:attach': {
      const source = sanitizeContextSource(obj['source']);
      if (!source) return null;
      return { type: 'context:attach', source };
    }
    case 'context:toggle': {
      const id = typeof obj['id'] === 'string' ? obj['id'].trim().slice(0, 80) : '';
      if (!id) return null;
      return { type: 'context:toggle', id, enabled: Boolean(obj['enabled']) };
    }
    case 'context:remove': {
      const id = typeof obj['id'] === 'string' ? obj['id'].trim().slice(0, 80) : '';
      if (!id) return null;
      return { type: 'context:remove', id };
    }
    case 'visual:show': {
      const artifact = sanitizeVisualArtifact(obj['artifact']);
      if (!artifact) return null;
      return { type: 'visual:show', artifact };
    }
    case 'visual:close':
      return { type: 'visual:close' };
    default:
      if (isResearchClientEventType(type)) {
        return parseResearchClientEvent(obj);
      }
      return null;
  }
}

/**
 * Single-room authoritative Cloudflare Durable Object core.
 * One instance strictly owns one Chavruta room, coordinates WebSocket hibernation,
 * persists room state to DO storage + Supabase, prevents duplicate presence, and
 * elects the single AI Rabbi LiveKit audio publisher lease holder.
 */
export class ChavrutaRoomDurableObject {
  private readonly ctx: DurableObjectStateLike;
  private readonly env: unknown;
  private readonly explicitStore: ChavrutaRoomStore | undefined;
  private readonly nowFn: () => number;
  private readonly stalePresenceMs: number;
  private readonly roomTtlMs: number;
  private readonly emptyRoomTtlMs: number;
  private readonly wsPairFactory: (() => { 0: DurableObjectWebSocketLike; 1: DurableObjectWebSocketLike }) | undefined;
  private readonly researchEngineDeps: EngineExecutionDeps | undefined;

  private roomState: StoredRoomState | null = null;
  private readonly sockets = new Map<string, DurableObjectWebSocketLike>();
  private readonly socketToParticipant = new Map<DurableObjectWebSocketLike, string>();
  private readonly socketConnectedAt = new Map<string, number>();
  private readonly recentlyRemovedIds = new Map<string, number>();
  private rabbiHandle: ActiveRabbiHandle | null = null;
  private researchQueue: Promise<void> = Promise.resolve();
  private readonly inFlightResearchIds = new Set<string>();
  private loadedFromStorage = false;
  private lastStoreSyncAt = 0;

  constructor(
    ctx: DurableObjectStateLike,
    env: unknown,
    options: ChavrutaRoomDoOptions = {}
  ) {
    this.ctx = ctx;
    this.env = env;
    this.explicitStore = options.store;
    this.nowFn = options.now ?? (() => Date.now());
    this.stalePresenceMs = options.stalePresenceMs ?? DO_STALE_PRESENCE_MS;
    this.roomTtlMs = options.roomTtlMs ?? CHAVRUTA_ROOM_DEFAULT_TTL_MS;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? CHAVRUTA_ROOM_EMPTY_TTL_MS;
    this.wsPairFactory = options.webSocketPairFactory;
    this.researchEngineDeps = options.researchEngineDeps;
    registerChavrutaRuntimeEnv(env);
  }

  private getStore(): ChavrutaRoomStore {
    return this.explicitStore ?? resolveChavrutaRoomStore(this.env);
  }

  private persistBackground(promise: Promise<unknown>, label: string): void {
    const safe = promise.catch((err) => {
      console.error(
        `[chavruta-room-do] Persist error (${label}):`,
        err instanceof Error ? err.message : 'unknown'
      );
    });
    if (typeof this.ctx.waitUntil === 'function') {
      this.ctx.waitUntil(safe);
    }
  }

  private async ensureLoaded(roomId?: string): Promise<StoredRoomState | null> {
    if (!this.loadedFromStorage) {
      const saved = await this.ctx.storage.get<StoredRoomState>(DO_STORAGE_STATE_KEY);
      if (saved && saved.id) {
        this.roomState = saved;
        if (saved.recentlyRemovedIds && typeof saved.recentlyRemovedIds === 'object') {
          const now = this.nowFn();
          const ttl = Math.max(this.stalePresenceMs, 120_000);
          for (const [id, ts] of Object.entries(saved.recentlyRemovedIds)) {
            if (typeof ts === 'number' && Number.isFinite(ts) && now - ts <= ttl) {
              this.recentlyRemovedIds.set(id, ts);
            }
          }
        }
      }
      this.loadedFromStorage = true;
      // Rebuild active socket map after Durable Object hibernation wake-up
      if (typeof this.ctx.getWebSockets === 'function') {
        for (const ws of this.ctx.getWebSockets()) {
          const att = ws.deserializeAttachment?.() as SocketAttachment | undefined;
          if (att?.participantId) {
            this.sockets.set(att.participantId, ws);
            this.socketToParticipant.set(ws, att.participantId);
            if (typeof att.connectedAt === 'number' && Number.isFinite(att.connectedAt)) {
              this.socketConnectedAt.set(att.participantId, att.connectedAt);
            }
          }
        }
      }
    }
    if (roomId && (!this.roomState || this.roomState.id !== roomId)) {
      await this.hydrateFromStore(roomId);
    }
    return this.roomState;
  }

  private async saveRoomState(): Promise<void> {
    if (!this.roomState) return;
    const now = this.nowFn();
    const ttl = Math.max(this.stalePresenceMs, 120_000);
    const serializedRemoved: Record<string, number> = {};
    for (const [id, ts] of this.recentlyRemovedIds.entries()) {
      if (now - ts <= ttl) {
        serializedRemoved[id] = ts;
      } else {
        this.recentlyRemovedIds.delete(id);
      }
    }
    this.roomState.recentlyRemovedIds = serializedRemoved;
    await this.ctx.storage.put(DO_STORAGE_STATE_KEY, this.roomState);
  }

  private async scheduleAlarm(): Promise<void> {
    if (typeof this.ctx.storage.setAlarm !== 'function') return;
    try {
      await this.ctx.storage.setAlarm(this.nowFn() + DO_HEARTBEAT_SWEEP_MS);
    } catch {
      // Ignore alarm scheduling failures in mock runtimes
    }
  }

  private mergePersistedRoom(persisted: PersistedRoomWithParticipants): StoredRoomState {
    const existing = this.roomState;
    const now = this.nowFn();
    const participants: Record<string, StoredParticipant> = {};

    for (const [removedId, removedAt] of this.recentlyRemovedIds.entries()) {
      if (now - removedAt > Math.max(this.stalePresenceMs, 120_000)) {
        this.recentlyRemovedIds.delete(removedId);
      }
    }

    const persistedIsNewer =
      !existing ||
      persisted.room.updatedAt >= existing.updatedAt ||
      persisted.room.hostId !== existing.hostId;

    for (const p of persisted.participants) {
      if (this.recentlyRemovedIds.has(p.id) && !this.sockets.has(p.id)) {
        continue;
      }
      const local = existing?.participants[p.id];
      const hasLiveSocket = this.sockets.has(p.id);
      const lastSeen = hasLiveSocket && local
        ? Math.max(local.lastSeenAt, p.lastSeenAt)
        : p.lastSeenAt || p.joinedAt || now;
      const recentlySeen = now - lastSeen <= this.stalePresenceMs;
      const isEffectivelyConnected = hasLiveSocket || (p.connected && recentlySeen);
      if (!hasLiveSocket && !recentlySeen) {
        continue;
      }
      participants[p.id] = {
        id: p.id,
        name: p.name,
        role: persistedIsNewer ? p.role : (local?.role ?? p.role),
        muted: hasLiveSocket && local ? local.muted : p.muted,
        videoOn: hasLiveSocket && local ? local.videoOn : p.videoOn,
        screenSharing: hasLiveSocket && local ? local.screenSharing : Boolean(p.screenSharing),
        handRaisedAt: hasLiveSocket && local ? local.handRaisedAt : p.handRaisedAt,
        isSpotlight: hasLiveSocket && local ? local.isSpotlight : p.isSpotlight,
        hasRabbiFloor: hasLiveSocket && local ? local.hasRabbiFloor : p.hasRabbiFloor,
        tokenHash: p.tokenHash,
        connected: isEffectivelyConnected,
        joinedAt: p.joinedAt,
        lastSeenAt: lastSeen,
      };
    }

    const chat = existing && existing.chat.length >= persisted.room.chat.length
      ? existing.chat.slice(-MAX_CHAT_HISTORY)
      : persisted.room.chat.slice(-MAX_CHAT_HISTORY);

    const next: StoredRoomState = {
      id: persisted.room.id,
      title: persisted.room.title,
      visibility: persisted.room.visibility,
      inviteCode: persisted.room.inviteCode.toUpperCase(),
      lang: persisted.room.lang,
      studyLevel: persisted.room.studyLevel,
      hostId: persisted.room.hostId,
      settings: { ...persisted.room.settings },
      syncedDaf: { ...persisted.room.syncedDaf },
      participants,
      chat,
      attachedContexts: existing?.attachedContexts ?? [],
      activeVisual: existing?.activeVisual ?? null,
      rabbiState: {
        ...(existing?.rabbiState ?? persisted.room.rabbiState),
        publisherParticipantId: existing?.rabbiState.publisherParticipantId ?? null,
      },
      ...(() => {
        const localRs = sanitizeResearchSession(existing?.researchSession);
        const persistedRs = sanitizeResearchSession(persisted.room.researchSession);
        const chosen =
          localRs && persistedRs
            ? localRs.version > persistedRs.version ||
              (localRs.version === persistedRs.version && localRs.updatedAt >= persistedRs.updatedAt)
              ? localRs
              : persistedRs
            : localRs ?? persistedRs;
        return chosen ? { researchSession: chosen } : {};
      })(),
      ...(persisted.room.creatorTokenHash || existing?.creatorTokenHash
        ? { creatorTokenHash: persisted.room.creatorTokenHash ?? existing?.creatorTokenHash }
        : {}),
      createdAt: persisted.room.createdAt,
      updatedAt: Math.max(existing?.updatedAt ?? 0, persisted.room.updatedAt),
      expiresAt: Math.max(existing?.expiresAt ?? 0, persisted.room.expiresAt),
      closedAt: persisted.room.closedAt,
    };

    this.roomState = next;
    return next;
  }

  private async hydrateFromStore(roomId: string): Promise<StoredRoomState | null> {
    const store = this.getStore();
    const persisted = await store.getRoomById(roomId);
    if (!persisted) return null;
    this.lastStoreSyncAt = this.nowFn();
    const merged = this.mergePersistedRoom(persisted);
    await this.saveRoomState();
    return merged;
  }

  private async reconcileWithStore(roomId: string): Promise<StoredRoomState | null> {
    const prevState = this.roomState;
    const prevHostId = prevState?.hostId ?? '';
    const prevIds = new Set(Object.keys(prevState?.participants ?? {}));
    const prevRoles = new Map(
      Object.values(prevState?.participants ?? {}).map((p) => [p.id, p.role])
    );

    const refreshed = await this.hydrateFromStore(roomId);
    if (!refreshed) return null;

    for (const prevId of prevIds) {
      if (!refreshed.participants[prevId]) {
        this.broadcast({ type: 'participant_left', participantId: prevId });
      }
    }
    for (const p of Object.values(refreshed.participants)) {
      if (!prevIds.has(p.id)) {
        this.broadcast({ type: 'participant_joined', participant: toPublicParticipant(p) });
      } else if (prevRoles.get(p.id) !== p.role) {
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(p) });
      }
    }

    if (prevHostId && prevHostId !== refreshed.hostId) {
      this.electRabbiPublisher(refreshed);
      await this.saveRoomState();
      this.broadcast({
        type: 'room_state',
        snapshot: this.toSnapshot(refreshed),
        reason: 'mutation',
      });
    }
    return refreshed;
  }

  private isExpired(state: StoredRoomState, now = this.nowFn()): boolean {
    return state.closedAt !== null || state.expiresAt <= now;
  }

  private toSnapshot(state: StoredRoomState): RoomSnapshot {
    return {
      id: state.id,
      title: state.title,
      visibility: state.visibility,
      inviteCode: state.inviteCode,
      maxParticipants: CHAVRUTA_ROOM_MAX_PARTICIPANTS,
      lang: state.lang,
      studyLevel: state.studyLevel,
      hostId: state.hostId,
      settings: { ...state.settings },
      syncedDaf: { ...state.syncedDaf },
      participants: Object.values(state.participants)
        .filter((p) => {
          if (this.sockets.has(p.id)) return true;
          if (this.recentlyRemovedIds.has(p.id)) return false;
          return this.nowFn() - p.lastSeenAt <= this.stalePresenceMs;
        })
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map(toPublicParticipant),
      chat: state.chat.slice(-MAX_CHAT_HISTORY),
      rabbi: {
        ...state.rabbiState,
        publisherParticipantId: state.rabbiState.publisherParticipantId ?? null,
      },
      attachedContexts: state.attachedContexts.slice(0, CHAVRUTA_MAX_CONTEXT_SOURCES),
      activeVisual: state.activeVisual,
      ...(state.researchSession ? { researchSession: state.researchSession } : {}),
      livekitConfigured: isLiveKitConfiguredInEnv(this.env),
      createdAt: state.createdAt,
    };
  }

  private sendToSocket(ws: DurableObjectWebSocketLike | undefined, event: RoomServerEvent): void {
    if (!ws) return;
    try {
      ws.send(JSON.stringify(event));
    } catch {
      // Ignore closed/broken sockets; sweep handles cleanup
    }
  }

  private broadcast(event: RoomServerEvent, excludeId?: string): void {
    const encoded = JSON.stringify(event);
    for (const [pid, ws] of this.sockets.entries()) {
      if (excludeId && pid === excludeId) continue;
      try {
        ws.send(encoded);
      } catch {
        // Ignore broken sockets; alarm/close cleans up
      }
    }
  }

  private electRabbiPublisher(state: StoredRoomState): boolean {
    const currentId = state.rabbiState.publisherParticipantId ?? null;
    const currentValid =
      currentId !== null &&
      this.sockets.has(currentId) &&
      state.participants[currentId] &&
      isModeratorRole(state.participants[currentId]!.role);

    if (currentValid) return false;

    const candidates = Object.values(state.participants)
      .filter((p) => this.sockets.has(p.id) && isModeratorRole(p.role))
      .sort((a, b) => {
        if (a.role === 'host' && b.role !== 'host') return -1;
        if (b.role === 'host' && a.role !== 'host') return 1;
        return a.joinedAt - b.joinedAt;
      });

    const nextId = candidates[0]?.id ?? null;
    if (nextId === currentId) return false;
    state.rabbiState.publisherParticipantId = nextId;
    this.broadcast({ type: 'rabbi:publisher', publisherParticipantId: nextId });
    return true;
  }

  private pushChatMessage(state: StoredRoomState, message: RoomChatMessage): boolean {
    if (state.chat.some((m) => m.id === message.id)) return false;
    state.chat.push(message);
    if (state.chat.length > MAX_CHAT_HISTORY) {
      state.chat.splice(0, state.chat.length - MAX_CHAT_HISTORY);
    }
    this.broadcast({ type: 'chat_message', message });
    return true;
  }

  private setRabbiFloor(state: StoredRoomState, nextTargetId: string | null): void {
    const prevId = state.rabbiState.floorParticipantId;
    if (prevId && prevId !== nextTargetId) {
      const prev = state.participants[prevId];
      if (prev) {
        prev.hasRabbiFloor = false;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(prev) });
      }
    }

    let resolvedName: string | null = null;
    if (nextTargetId) {
      const next = state.participants[nextTargetId];
      if (next) {
        next.hasRabbiFloor = true;
        next.handRaisedAt = null;
        resolvedName = next.name;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(next) });
      } else {
        nextTargetId = null;
      }
    }

    state.rabbiState.floorParticipantId = nextTargetId;
    state.rabbiState.floorParticipantName = resolvedName;
    this.broadcast({
      type: 'rabbi:floor',
      participantId: nextTargetId,
      participantName: resolvedName,
    });
  }

  private setRabbiStatus(
    state: StoredRoomState,
    status: RoomRabbiStatus,
    errorMessage: string | null = null,
    errorCode: string | null = null
  ): void {
    const prevStatus = state.rabbiState.status;
    state.rabbiState.status = status;
    state.rabbiState.errorMessage = errorMessage;
    state.rabbiState.errorCode = errorCode;
    this.broadcast({ type: 'rabbi:status', status, errorMessage, errorCode });
    if (
      prevStatus !== status &&
      (status === 'connected' ||
        status === 'disconnected' ||
        status === 'error' ||
        status === 'rotating')
    ) {
      const store = this.getStore();
      this.persistBackground(
        store.updateRoom(state.id, {
          rabbiState: { ...state.rabbiState },
          ...(state.creatorTokenHash ? { creatorTokenHash: state.creatorTokenHash } : {}),
          updatedAt: this.nowFn(),
        }),
        'do_rabbi_status'
      );
    }
  }

  private createWebSocketPair(): { 0: DurableObjectWebSocketLike; 1: DurableObjectWebSocketLike } {
    if (this.wsPairFactory) return this.wsPairFactory();
    const PairCtor = (
      globalThis as {
        WebSocketPair?: new () => { 0: DurableObjectWebSocketLike; 1: DurableObjectWebSocketLike };
      }
    ).WebSocketPair;
    if (typeof PairCtor !== 'function') {
      throw new Error('WebSocketPair is unavailable in this runtime.');
    }
    return new PairCtor();
  }

  async fetch(request: Request): Promise<Response> {
    registerChavrutaRuntimeEnv(this.env);
    let parsed: URL;
    try {
      parsed = new URL(request.url);
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    // Internal control routes (called strictly via DurableObjectStub.fetch from Worker routes)
    if (parsed.pathname === '/internal/room-state') {
      const roomId = parsed.searchParams.get('roomId') ?? undefined;
      const state = await this.ensureLoaded(roomId);
      if (!state || this.isExpired(state)) {
        return new Response(JSON.stringify({ ok: false, code: 'room_not_found' }), {
          status: 404,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      return new Response(JSON.stringify({ ok: true, snapshot: this.toSnapshot(state) }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    if (parsed.pathname === '/internal/room-event' && request.method === 'POST') {
      let body: DoInternalControlPayload;
      try {
        body = (await request.json()) as DoInternalControlPayload;
      } catch {
        return new Response('Invalid JSON', { status: 400 });
      }
      return this.handleInternalControl(body);
    }

    // Public WebSocket upgrade route
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    if (
      !isAllowedWsOrigin(
        request.headers.get('origin'),
        request.headers.get('host'),
        request.headers.get('x-forwarded-host'),
        this.env
      )
    ) {
      logWsOriginRejection(request.headers.get('origin'));
      return new Response('Forbidden', { status: 403 });
    }

    const roomId = (parsed.searchParams.get('roomId') ?? '').trim();
    const participantId = (parsed.searchParams.get('participantId') ?? '').trim();
    const authHeader = request.headers.get('authorization') ?? '';
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
    const token = (bearer || parsed.searchParams.get('token') || '').trim();

    if (!roomId || !participantId || !token) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'unauthorized',
          message: 'Missing room or participant credentials.',
        }),
        { status: 401, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      persisted = await this.getStore().getRoomById(roomId);
    } catch (err) {
      const code = err instanceof RoomStoreError ? err.code : 'room_store_unavailable';
      const status = err instanceof RoomStoreError ? err.status : 503;
      return new Response(
        JSON.stringify({ ok: false, code, message: 'Room storage is temporarily unavailable.' }),
        { status, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    if (!persisted) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'room_not_found',
          message: 'No active room matches this room ID.',
        }),
        { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    const now = this.nowFn();
    if (persisted.room.closedAt !== null || persisted.room.expiresAt <= now) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'room_expired',
          message: 'This room has expired or been closed.',
        }),
        { status: 410, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    const persistedParticipant = persisted.participants.find((p) => p.id === participantId);
    if (!persistedParticipant || !tokensEqualHash(persistedParticipant.tokenHash, token)) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'unauthorized',
          message: 'Invalid room or participant credentials.',
        }),
        { status: 401, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    await this.ensureLoaded();
    const state = this.mergePersistedRoom(persisted);
    const participant = state.participants[participantId];
    if (!participant) {
      return new Response(
        JSON.stringify({ ok: false, code: 'unauthorized', message: 'Participant not found.' }),
        { status: 401, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    const pair = this.createWebSocketPair();
    const clientWs = pair[0];
    const serverWs = pair[1];

    // Prevent duplicate presence: replace any previous socket for the same participantId
    const prevWs = this.sockets.get(participantId);
    const isReconnect = Boolean(prevWs) || participant.connected;
    if (prevWs && prevWs !== serverWs) {
      this.socketToParticipant.delete(prevWs);
      try {
        prevWs.close(1000, 'replaced_by_reconnect');
      } catch {
        // ignore
      }
    }

    const attachment: SocketAttachment = {
      participantId,
      roomId: state.id,
      connectedAt: now,
    };

    if (typeof this.ctx.acceptWebSocket === 'function') {
      this.ctx.acceptWebSocket(serverWs, [participantId]);
      serverWs.serializeAttachment?.(attachment);
    } else {
      serverWs.accept?.();
      serverWs.addEventListener?.('message', (evt) => {
        if (typeof evt.data === 'string') {
          void this.webSocketMessage(serverWs, evt.data);
        }
      });
      serverWs.addEventListener?.('close', () => {
        void this.webSocketClose(serverWs, 1000, 'closed');
      });
      serverWs.addEventListener?.('error', () => {
        void this.webSocketError(serverWs);
      });
    }

    this.sockets.set(participantId, serverWs);
    this.socketToParticipant.set(serverWs, participantId);
    this.socketConnectedAt.set(participantId, now);
    this.lastStoreSyncAt = now;

    this.recentlyRemovedIds.delete(participantId);
    participant.connected = true;
    participant.lastSeenAt = now;
    state.updatedAt = now;
    state.expiresAt = now + this.roomTtlMs;
    state.closedAt = null;

    // Purge any stale or same-name ghost rows that hold no live WebSocket in this DO
    const normalizedSelfName = participant.name.trim().toLowerCase();
    const prunedIds: string[] = [];
    for (const other of Object.values(state.participants)) {
      if (other.id === participantId) continue;
      if (this.sockets.has(other.id)) continue;
      const sameName = other.name.trim().toLowerCase() === normalizedSelfName;
      const stale = now - other.lastSeenAt > this.stalePresenceMs;
      if (stale || (sameName && !other.connected)) {
        delete state.participants[other.id];
        this.recentlyRemovedIds.set(other.id, now);
        prunedIds.push(other.id);
      }
    }

    // If the recorded host is missing or not live (no socket and not freshly connected), promote this live participant
    let promotedSelfHost = false;
    const currentHost = state.participants[state.hostId];
    const currentHostLive = Boolean(
      currentHost &&
        (this.sockets.has(currentHost.id) ||
          (!this.recentlyRemovedIds.has(currentHost.id) &&
            now - currentHost.lastSeenAt <= 15_000))
    );
    if (!currentHostLive && participant.role !== 'host') {
      participant.role = 'host';
      state.hostId = participantId;
      promotedSelfHost = true;
    }

    this.electRabbiPublisher(state);

    await this.saveRoomState();
    await this.scheduleAlarm();

    const store = this.getStore();
    const dbOps: Array<Promise<unknown>> = [
      store.updateParticipant(state.id, participantId, {
        connected: true,
        lastSeenAt: now,
        ...(promotedSelfHost ? { role: 'host' } : {}),
      }),
      store.updateRoom(state.id, {
        ...(promotedSelfHost ? { hostId: participantId } : {}),
        updatedAt: now,
        expiresAt: state.expiresAt,
        closedAt: null,
      }),
      ...prunedIds.map((id) => store.removeParticipant(state.id, id).catch(() => undefined)),
    ];
    this.persistBackground(Promise.all(dbOps), 'do_connect');

    for (const id of prunedIds) {
      this.broadcast({ type: 'participant_left', participantId: id }, participantId);
    }
    if (promotedSelfHost) {
      this.broadcast(
        { type: 'participant_updated', participant: toPublicParticipant(participant) },
        participantId
      );
    }

    // Authoritative full room_state sync sent directly to connecting/reconnecting participant
    this.sendToSocket(serverWs, {
      type: 'room_state',
      snapshot: this.toSnapshot(state),
      selfId: participantId,
      reason: isReconnect ? 'reconnect' : 'init',
    });

    if (!isReconnect) {
      this.broadcast(
        { type: 'participant_joined', participant: toPublicParticipant(participant) },
        participantId
      );
      if (participant.role !== 'host') {
        this.pushChatMessage(state, {
          id: makeMsgId('sys'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${participant.name} შემოუერთდა სესიას`,
          timestamp: now,
        });
        this.persistBackground(
          store.updateRoom(state.id, { chat: state.chat.slice(-MAX_CHAT_HISTORY), updatedAt: now }),
          'do_join_chat'
        );
      }
    } else {
      // Reconnect: broadcast refreshed participant state without creating duplicates
      this.broadcast(
        { type: 'participant_updated', participant: toPublicParticipant(participant) },
        participantId
      );
    }

    return new Response(null, {
      status: 101,
      webSocket: clientWs,
    } as ResponseInit);
  }

  private async handleInternalControl(payload: DoInternalControlPayload): Promise<Response> {
    await this.ensureLoaded();
    if (!this.roomState) {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (payload.type === 'room_deleted') {
      await this.closeAndPurgeRoom(payload.reason || 'Room deleted by host.', false);
      return new Response(JSON.stringify({ ok: true, deleted: true }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (payload.type === 'participant_left' && payload.participantId) {
      const targetId = payload.participantId.trim();
      const ws = this.sockets.get(targetId);
      if (ws) {
        this.socketToParticipant.delete(ws);
        this.sockets.delete(targetId);
        this.socketConnectedAt.delete(targetId);
        try {
          ws.close(1000, 'user_left');
        } catch {
          // ignore
        }
      }
      await this.removeParticipant(this.roomState, targetId, payload.newHostId);
      return new Response(JSON.stringify({ ok: true, removed: targetId }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    const refreshed = await this.reconcileWithStore(this.roomState.id);
    if (!refreshed) {
      return new Response(JSON.stringify({ ok: true, missing: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  async webSocketMessage(ws: DurableObjectWebSocketLike, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    await this.ensureLoaded();
    const state = this.roomState;
    if (!state || this.isExpired(state)) return;

    const participantId =
      this.socketToParticipant.get(ws) ??
      (ws.deserializeAttachment?.() as SocketAttachment | undefined)?.participantId;
    if (!participantId) return;
    const actor = state.participants[participantId];
    if (!actor) return;

    const ev = parseDoClientEvent(message);
    if (!ev) return;

    const now = this.nowFn();
    actor.lastSeenAt = now;
    actor.connected = true;
    state.updatedAt = now;

    const store = this.getStore();
    const apiKeyOverride = readChavrutaEnv('GEMINI_API_KEY', this.env) || null;

    switch (ev.type) {
      case 'ping':
        this.sendToSocket(ws, { type: 'pong', ts: now });
        await this.saveRoomState();
        this.persistBackground(
          store.updateParticipant(state.id, actor.id, { connected: true, lastSeenAt: now }),
          'do_heartbeat'
        );
        if (now - this.lastStoreSyncAt > 10_000) {
          this.lastStoreSyncAt = now;
          this.persistBackground(this.reconcileWithStore(state.id), 'do_ping_reconcile');
        }
        return;

      case 'sync:participants': {
        const refreshed = await this.reconcileWithStore(state.id).catch(() => state);
        if (refreshed) {
          this.electRabbiPublisher(refreshed);
          await this.saveRoomState();
          this.sendToSocket(ws, {
            type: 'room_state',
            snapshot: this.toSnapshot(refreshed),
            selfId: actor.id,
            reason: 'sync',
          });
        }
        return;
      }

      case 'room:leave': {
        this.socketToParticipant.delete(ws);
        const att = ws.deserializeAttachment?.() as SocketAttachment | undefined;
        const activeWs = this.sockets.get(actor.id);
        const isCurrent =
          activeWs === ws ||
          (typeof att?.connectedAt === 'number' &&
            this.socketConnectedAt.get(actor.id) === att.connectedAt);
        if (isCurrent) {
          this.sockets.delete(actor.id);
          this.socketConnectedAt.delete(actor.id);
        }
        await this.removeParticipant(state, actor.id);
        try {
          ws.close(1000, 'user_left');
        } catch {
          // ignore
        }
        return;
      }

      case 'host:delete_room':
        if (!isModeratorRole(actor.role)) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია ოთახის წაშლა.',
          });
          return;
        }
        await this.closeAndPurgeRoom('Room deleted by host.', true);
        return;

      case 'host:grant_floor':
        if (!isModeratorRole(actor.role)) return;
        this.setRabbiFloor(state, ev.targetId);
        await this.saveRoomState();
        return;

      case 'host:mute_participant': {
        if (!isModeratorRole(actor.role)) return;
        const target = state.participants[ev.targetId];
        if (!target || target.id === actor.id || target.role === 'host') return;
        target.muted = true;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
        this.sendToSocket(this.sockets.get(target.id), { type: 'force:mute' });
        await this.saveRoomState();
        this.persistBackground(
          store.updateParticipant(state.id, target.id, { muted: true, lastSeenAt: now }),
          'do_host_mute_participant'
        );
        return;
      }

      case 'host:mute_all':
        if (!isModeratorRole(actor.role)) return;
        for (const target of Object.values(state.participants)) {
          if (target.id === actor.id || target.role === 'host' || target.muted) continue;
          target.muted = true;
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
          this.sendToSocket(this.sockets.get(target.id), { type: 'force:mute' });
          this.persistBackground(
            store.updateParticipant(state.id, target.id, { muted: true, lastSeenAt: now }),
            'do_host_mute_all'
          );
        }
        await this.saveRoomState();
        return;

      case 'host:set_settings': {
        if (!isModeratorRole(actor.role)) return;
        state.settings = { ...state.settings, ...ev.settings };
        this.broadcast({ type: 'room:settings', settings: { ...state.settings } });
        await this.saveRoomState();
        this.persistBackground(
          store.updateRoom(state.id, { settings: { ...state.settings }, updatedAt: now }),
          'do_host_set_settings'
        );
        return;
      }

      case 'host:set_spotlight':
        if (!isModeratorRole(actor.role)) return;
        for (const target of Object.values(state.participants)) {
          const spotlight = ev.targetId !== null && target.id === ev.targetId;
          if (target.isSpotlight !== spotlight) {
            target.isSpotlight = spotlight;
            this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
          }
        }
        await this.saveRoomState();
        this.persistBackground(
          Promise.all(
            Object.values(state.participants).map((target) =>
              store.updateParticipant(state.id, target.id, {
                isSpotlight: target.isSpotlight,
                lastSeenAt: now,
              })
            )
          ),
          'do_host_set_spotlight'
        );
        return;

      case 'host:set_role': {
        if (!isModeratorRole(actor.role)) return;
        const target = state.participants[ev.targetId];
        if (!target || target.role === 'host' || target.id === actor.id) return;
        target.role = ev.role;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
        await this.saveRoomState();
        this.persistBackground(
          store.updateParticipant(state.id, target.id, { role: ev.role, lastSeenAt: now }),
          'do_host_set_role'
        );
        return;
      }

      case 'host:remove_participant': {
        if (!isModeratorRole(actor.role)) return;
        const target = state.participants[ev.targetId];
        if (!target || target.id === actor.id || target.role === 'host') return;
        const targetSocket = this.sockets.get(target.id);
        if (targetSocket) {
          this.sendToSocket(targetSocket, { type: 'kicked', reason: 'Removed by room moderator.' });
          setTimeout(() => {
            try {
              targetSocket.close(4403, 'removed_by_host');
            } catch {
              // ignore
            }
          }, 250);
        }
        await this.removeParticipant(state, target.id);
        return;
      }

      case 'chat:send': {
        const msg: RoomChatMessage = {
          id: ev.id,
          senderId: actor.id,
          senderName: actor.name,
          kind: 'chat',
          text: ev.text,
          timestamp: now,
        };
        if (this.pushChatMessage(state, msg)) {
          await this.saveRoomState();
          this.persistBackground(
            store.updateRoom(state.id, { chat: state.chat.slice(-MAX_CHAT_HISTORY), updatedAt: now }),
            'do_chat_send'
          );
        }
        return;
      }

      case 'hand:toggle': {
        actor.handRaisedAt = ev.raised ? now : null;
        this.broadcast({
          type: 'hand_raise',
          participantId: actor.id,
          raised: ev.raised,
          handRaisedAt: actor.handRaisedAt,
        });
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(actor) });
        await this.saveRoomState();
        this.persistBackground(
          store.updateParticipant(state.id, actor.id, {
            handRaisedAt: actor.handRaisedAt,
            lastSeenAt: now,
          }),
          'do_hand_toggle'
        );
        return;
      }

      case 'media:state': {
        let changed = false;
        if (typeof ev.muted === 'boolean') {
          if (!ev.muted && !state.settings.allowSelfUnmute && !isModeratorRole(actor.role)) {
            this.sendToSocket(ws, {
              type: 'error',
              code: 'unmute_blocked',
              message: 'მასპინძელმა დროებით შეზღუდა მიკროფონის ჩართვა.',
            });
            this.sendToSocket(ws, { type: 'force:mute' });
          } else if (actor.muted !== ev.muted) {
            actor.muted = ev.muted;
            changed = true;
          }
        }
        if (typeof ev.videoOn === 'boolean' && actor.videoOn !== ev.videoOn) {
          actor.videoOn = ev.videoOn;
          changed = true;
        }
        if (changed) {
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(actor) });
          await this.saveRoomState();
          this.persistBackground(
            store.updateParticipant(state.id, actor.id, {
              muted: actor.muted,
              videoOn: actor.videoOn,
              lastSeenAt: now,
            }),
            'do_media_state'
          );
        }
        return;
      }

      case 'screen:start': {
        if (!canParticipantShareScreen(actor, state.settings)) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'screen_share_restricted',
            message: 'მასპინძელმა დროებით შეზღუდა ეკრანის გაზიარება.',
          });
          this.sendToSocket(ws, { type: 'force:stop_screen' });
          return;
        }
        for (const p of Object.values(state.participants)) {
          if (p.id !== actor.id && p.screenSharing) {
            p.screenSharing = false;
            this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(p) });
            this.sendToSocket(this.sockets.get(p.id), { type: 'force:stop_screen' });
          }
        }
        if (!actor.screenSharing) {
          actor.screenSharing = true;
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(actor) });
          this.pushChatMessage(state, {
            id: makeMsgId('sys'),
            senderId: 'system',
            senderName: 'System',
            kind: 'system',
            text: `${actor.name} აზიარებს ეკრანს`,
            timestamp: now,
          });
          await this.saveRoomState();
          this.persistBackground(
            store.updateParticipant(state.id, actor.id, { screenSharing: true, lastSeenAt: now }),
            'do_screen_start'
          );
        }
        return;
      }

      case 'screen:stop': {
        if (actor.screenSharing) {
          actor.screenSharing = false;
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(actor) });
          await this.saveRoomState();
          this.persistBackground(
            store.updateParticipant(state.id, actor.id, { screenSharing: false, lastSeenAt: now }),
            'do_screen_stop'
          );
        }
        return;
      }

      case 'rtc:offer': {
        if (!canParticipantShareScreen(actor, state.settings)) {
          this.sendToSocket(ws, { type: 'force:stop_screen' });
          return;
        }
        const targetWs = this.sockets.get(ev.targetId);
        if (!targetWs || ev.targetId === actor.id) return;
        this.sendToSocket(targetWs, {
          type: 'rtc:offer',
          fromId: actor.id,
          sdp: ev.sdp,
          kind: 'screen',
        });
        return;
      }

      case 'rtc:answer': {
        const targetWs = this.sockets.get(ev.targetId);
        if (!targetWs || ev.targetId === actor.id) return;
        this.sendToSocket(targetWs, {
          type: 'rtc:answer',
          fromId: actor.id,
          sdp: ev.sdp,
          kind: 'screen',
        });
        return;
      }

      case 'rtc:ice': {
        const targetWs = this.sockets.get(ev.targetId);
        if (!targetWs || ev.targetId === actor.id) return;
        this.sendToSocket(targetWs, {
          type: 'rtc:ice',
          fromId: actor.id,
          candidate: ev.candidate,
          ...(ev.sdpMid !== undefined ? { sdpMid: ev.sdpMid } : {}),
          ...(ev.sdpMLineIndex !== undefined ? { sdpMLineIndex: ev.sdpMLineIndex } : {}),
          kind: 'screen',
        });
        return;
      }

      case 'daf:sync': {
        if (!isModeratorRole(actor.role)) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია საერთო დაფის შეცვლა.',
          });
          return;
        }
        state.syncedDaf = {
          tractateId: ev.tractateId,
          dafId: ev.dafId,
          folioLabel: ev.folioLabel,
          ...(ev.activeSourceRef ? { activeSourceRef: ev.activeSourceRef } : {}),
          ...(ev.highlightWord ? { highlightWord: ev.highlightWord } : {}),
          updatedAt: now,
          updatedByName: actor.name,
        };
        this.broadcast({ type: 'daf:sync', syncedDaf: { ...state.syncedDaf } });
        await this.saveRoomState();
        this.persistBackground(
          store.updateRoom(state.id, {
            syncedDaf: { ...state.syncedDaf },
            updatedAt: now,
            expiresAt: now + this.roomTtlMs,
          }),
          'do_daf_sync'
        );
        if (this.rabbiHandle) {
          this.rabbiHandle.activeFolioLabel = ev.folioLabel;
          this.rabbiHandle.sendToBridge({
            type: 'text_realtime',
            text: `Host ${actor.name} switched the shared Vilna Daf to ${ev.folioLabel}${
              ev.activeSourceRef ? ` (source: ${ev.activeSourceRef})` : ''
            }. Follow along smoothly on this page.`,
          });
        }
        return;
      }

      case 'rabbi:start':
        if (!isModeratorRole(actor.role)) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია AI რაბის სესიის ჩართვა.',
          });
          return;
        }
        this.electRabbiPublisher(state);
        this.startRabbiSession(
          state,
          apiKeyOverride,
          ev.passageText,
          ev.userApiKey ?? null,
          false,
          ev.folioLabel
        );
        await this.saveRoomState();
        return;

      case 'rabbi:stop':
        if (!isModeratorRole(actor.role)) return;
        this.stopRabbiSession(state, true);
        await this.saveRoomState();
        return;

      case 'rabbi:interrupt':
        if (!isModeratorRole(actor.role) && state.rabbiState.floorParticipantId !== actor.id) return;
        this.broadcast({ type: 'rabbi:interrupted' });
        return;

      case 'rabbi:ask': {
        if (!isModeratorRole(actor.role) && !state.settings.allowParticipantAskRabbi) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'rabbi_ask_restricted',
            message: 'ამჟამად მხოლოდ მასპინძელს შეუძლია რაბისთან კითხვის გაგზავნა.',
          });
          return;
        }
        if (!this.rabbiHandle) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'rabbi_offline',
            message: 'ჯერ მასპინძელმა უნდა ჩართოს საერთო AI რაბი.',
          });
          return;
        }
        this.pushChatMessage(state, {
          id: ev.id,
          senderId: actor.id,
          senderName: actor.name,
          kind: 'rabbi_question',
          text: ev.text,
          timestamp: now,
        });
        await this.saveRoomState();
        this.rabbiHandle.sendToBridge({
          type: 'client_text',
          text: `[${actor.name}]: ${ev.text}`,
        });
        return;
      }

      case 'rabbi:claim_floor':
        if (!isModeratorRole(actor.role) && !state.settings.allowParticipantAskRabbi) {
          actor.handRaisedAt = now;
          this.broadcast({
            type: 'hand_raise',
            participantId: actor.id,
            raised: true,
            handRaisedAt: now,
          });
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(actor) });
          await this.saveRoomState();
          return;
        }
        this.setRabbiFloor(state, actor.id);
        await this.saveRoomState();
        return;

      case 'rabbi:release_floor':
        if (state.rabbiState.floorParticipantId === actor.id || isModeratorRole(actor.role)) {
          this.setRabbiFloor(state, null);
          await this.saveRoomState();
        }
        return;

      case 'rabbi:audio':
        if (!this.rabbiHandle || state.rabbiState.floorParticipantId !== actor.id) return;
        this.rabbiHandle.sendToBridge({ type: 'audio', data: ev.data });
        return;

      case 'rabbi:audio_end':
        if (!this.rabbiHandle || state.rabbiState.floorParticipantId !== actor.id) return;
        this.rabbiHandle.sendToBridge({ type: 'audio_end' });
        return;

      case 'rabbi:snapshot':
        if (!this.rabbiHandle || !isModeratorRole(actor.role)) return;
        this.rabbiHandle.sendToBridge({
          type: 'video',
          data: ev.data,
          mimeType: 'image/jpeg',
        });
        this.rabbiHandle.sendToBridge({
          type: 'text_realtime',
          text: `Shared Vilna Daf snapshot from host: ${ev.folioLabel}.`,
        });
        return;

      case 'context:attach': {
        if (!isModeratorRole(actor.role)) return;
        const entry: AttachedContextSource = {
          ...ev.source,
          savedLocally: false,
          addedByName: actor.name,
        };
        state.attachedContexts = [
          entry,
          ...state.attachedContexts.filter((c) => c.id !== entry.id),
        ].slice(0, CHAVRUTA_MAX_CONTEXT_SOURCES);
        this.broadcast({ type: 'context:state', sources: state.attachedContexts });
        await this.saveRoomState();
        if (this.rabbiHandle) {
          this.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(state.attachedContexts),
          });
        }
        return;
      }

      case 'context:toggle': {
        if (!isModeratorRole(actor.role)) return;
        state.attachedContexts = state.attachedContexts.map((c) =>
          c.id === ev.id ? { ...c, enabled: ev.enabled } : c
        );
        this.broadcast({ type: 'context:state', sources: state.attachedContexts });
        await this.saveRoomState();
        if (this.rabbiHandle) {
          this.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(state.attachedContexts),
          });
        }
        return;
      }

      case 'context:remove': {
        if (!isModeratorRole(actor.role)) return;
        state.attachedContexts = state.attachedContexts.filter((c) => c.id !== ev.id);
        this.broadcast({ type: 'context:state', sources: state.attachedContexts });
        await this.saveRoomState();
        if (this.rabbiHandle) {
          this.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(state.attachedContexts),
          });
        }
        return;
      }

      case 'visual:show': {
        if (!isModeratorRole(actor.role)) return;
        const safe = sanitizeVisualArtifact(ev.artifact);
        if (!safe) return;
        state.activeVisual = safe;
        this.broadcast({ type: 'visual:state', artifact: safe });
        await this.saveRoomState();
        return;
      }

      case 'visual:close':
        if (!isModeratorRole(actor.role)) return;
        state.activeVisual = null;
        this.broadcast({ type: 'visual:state', artifact: null });
        await this.saveRoomState();
        return;

      case 'research:set_role':
      case 'research:submit_question':
      case 'research:add_argument':
      case 'research:evaluate_argument':
      case 'research:generate_report':
      case 'research:reset': {
        const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
          const next = this.researchQueue.then(fn, fn);
          this.researchQueue = next.then(
            () => undefined,
            () => undefined,
          );
          return next;
        };
        await handleChavrutaResearchEvent({
          event: ev,
          session: state.researchSession,
          getCurrentSession: () => state.researchSession,
          runSerialized,
          inFlightQuestionIds: this.inFlightResearchIds,
          actor: { id: actor.id, name: actor.name, role: actor.role },
          settings: state.settings,
          lang: state.lang,
          studyLevel: state.studyLevel,
          folioLabel: state.syncedDaf.folioLabel,
          env: this.env,
          engineDeps: this.researchEngineDeps,
          now: this.nowFn,
          onState: (next) => {
            state.researchSession = next;
            this.broadcast({ type: 'research:state', session: next });
            if (this.rabbiHandle) {
              const ctx = formatResearchSessionForRabbiPrompt(next);
              if (ctx) {
                this.rabbiHandle.sendToBridge({ type: 'silent_context', text: ctx });
              }
            }
          },
          onStatus: (status, question, errorMessage) => {
            this.broadcast({
              type: 'research:status',
              status,
              ...(question ? { question } : {}),
              ...(errorMessage ? { errorMessage } : {}),
            });
          },
          onPersist: async (next) => {
            const updatedAt = Math.max(state.updatedAt, next.updatedAt);
            try {
              // The shared room store is canonical; do not mutate the DO snapshot first.
              await this.getStore().updateRoom(state.id, {
                researchSession: next,
                updatedAt,
              });
            } catch (err) {
              this.sendToSocket(ws, {
                type: 'error',
                code: 'room_store_unavailable',
                message: 'კვლევის შენახვა ვერ მოხერხდა. ცვლილება არ გამოქვეყნებულა; სცადეთ ხელახლა.',
              });
              throw err;
            }

            // The DO storage is a recoverable local snapshot. The shared store is already
            // committed, so a snapshot failure must not suppress the successful state broadcast.
            state.researchSession = next;
            state.updatedAt = updatedAt;
            try {
              await this.saveRoomState();
            } catch (err) {
              console.error(
                '[chavruta-room-do] Research snapshot write failed:',
                err instanceof Error ? err.name : 'unknown',
              );
            }
          },
          onError: (code, message) => {
            this.sendToSocket(ws, { type: 'error', code, message });
          },
        });
        return;
      }

      case 'host:grant_floor':
        if (!isModeratorRole(actor.role)) return;
        this.setRabbiFloor(state, ev.targetId);
        await this.saveRoomState();
        return;

      case 'host:mute_participant': {
        if (!isModeratorRole(actor.role)) return;
        const target = state.participants[ev.targetId];
        if (!target || (target.role === 'host' && actor.role !== 'host')) return;
        target.muted = true;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
        this.sendToSocket(this.sockets.get(target.id), { type: 'force:mute' });
        await this.saveRoomState();
        return;
      }

      case 'host:mute_all':
        if (!isModeratorRole(actor.role)) return;
        for (const p of Object.values(state.participants)) {
          if (p.id === actor.id || p.role === 'host') continue;
          p.muted = true;
          this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(p) });
          this.sendToSocket(this.sockets.get(p.id), { type: 'force:mute' });
        }
        this.pushChatMessage(state, {
          id: makeMsgId('sys'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${actor.name}-მ გააჩუმა ყველა მონაწილე`,
          timestamp: now,
        });
        await this.saveRoomState();
        return;

      case 'host:set_settings': {
        if (!isModeratorRole(actor.role)) return;
        const prevAllowScreen = state.settings.allowParticipantScreenShare;
        state.settings = { ...state.settings, ...ev.settings };
        this.broadcast({ type: 'room:settings', settings: { ...state.settings } });
        this.persistBackground(
          store.updateRoom(state.id, { settings: { ...state.settings }, updatedAt: now }),
          'do_set_settings'
        );
        if (prevAllowScreen && !state.settings.allowParticipantScreenShare) {
          for (const p of Object.values(state.participants)) {
            if (!isModeratorRole(p.role) && p.screenSharing) {
              p.screenSharing = false;
              this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(p) });
              this.sendToSocket(this.sockets.get(p.id), { type: 'force:stop_screen' });
              this.persistBackground(
                store.updateParticipant(state.id, p.id, { screenSharing: false, lastSeenAt: now }),
                'do_restrict_screen'
              );
            }
          }
        }
        await this.saveRoomState();
        return;
      }

      case 'host:set_spotlight': {
        if (!isModeratorRole(actor.role)) return;
        for (const p of Object.values(state.participants)) {
          const shouldSpotlight = ev.targetId !== null && p.id === ev.targetId;
          if (p.isSpotlight !== shouldSpotlight) {
            p.isSpotlight = shouldSpotlight;
            this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(p) });
          }
        }
        await this.saveRoomState();
        return;
      }

      case 'host:set_role': {
        if (actor.role !== 'host') return;
        const target = state.participants[ev.targetId];
        if (!target || target.role === 'host') return;
        target.role = ev.role;
        this.broadcast({ type: 'participant_updated', participant: toPublicParticipant(target) });
        this.electRabbiPublisher(state);
        await this.saveRoomState();
        this.persistBackground(
          store.updateParticipant(state.id, target.id, { role: ev.role, lastSeenAt: now }),
          'do_set_role'
        );
        return;
      }

      case 'host:remove_participant': {
        if (!isModeratorRole(actor.role)) return;
        const target = state.participants[ev.targetId];
        if (!target || target.id === actor.id || target.role === 'host') return;
        const targetWs = this.sockets.get(target.id);
        this.sendToSocket(targetWs, { type: 'kicked', reason: 'Removed by room host.' });
        try {
          targetWs?.close(4403, 'removed_by_host');
        } catch {
          // ignore
        }
        await this.removeParticipant(state, target.id);
        return;
      }
    }
  }

  async webSocketClose(ws: DurableObjectWebSocketLike, _code?: number, _reason?: string): Promise<void> {
    await this.ensureLoaded();
    const att = ws.deserializeAttachment?.() as SocketAttachment | undefined;
    const participantId = this.socketToParticipant.get(ws) ?? att?.participantId;
    this.socketToParticipant.delete(ws);
    if (!participantId || !this.roomState) return;
    // Guard against closing a superseded socket after fast reconnect, while tolerating
    // hibernation wake-ups that return a distinct JS wrapper for the same socket attachment.
    const currentWs = this.sockets.get(participantId);
    const currentConnectedAt = this.socketConnectedAt.get(participantId);
    const matchesCurrent =
      currentWs === ws ||
      (typeof att?.connectedAt === 'number' &&
        typeof currentConnectedAt === 'number' &&
        att.connectedAt === currentConnectedAt);
    if (currentWs && !matchesCurrent) return;
    this.sockets.delete(participantId);
    this.socketConnectedAt.delete(participantId);
    await this.removeParticipant(this.roomState, participantId);
  }

  async webSocketError(ws: DurableObjectWebSocketLike): Promise<void> {
    await this.webSocketClose(ws, 1006, 'error');
  }

  /**
   * Periodic Durable Object alarm for stale presence cleanup & room TTL expiry.
   */
  async alarm(): Promise<void> {
    await this.ensureLoaded();
    const state = this.roomState;
    if (!state) return;

    const now = this.nowFn();
    if (this.isExpired(state, now)) {
      await this.closeAndPurgeRoom('Room expired.', false);
      return;
    }

    const staleIds: string[] = [];
    for (const p of Object.values(state.participants)) {
      if (now - p.lastSeenAt > this.stalePresenceMs) {
        staleIds.push(p.id);
      }
    }

    for (const id of staleIds) {
      const deadWs = this.sockets.get(id);
      if (deadWs) {
        this.socketToParticipant.delete(deadWs);
        this.sockets.delete(id);
        try {
          deadWs.close(1001, 'stale_presence');
        } catch {
          // ignore
        }
      }
      await this.removeParticipant(state, id);
    }

    if (this.sockets.size > 0) {
      await this.scheduleAlarm();
    } else if (Object.keys(state.participants).length === 0) {
      state.expiresAt = Math.min(state.expiresAt, now + this.emptyRoomTtlMs);
      await this.saveRoomState();
      await this.scheduleAlarm();
    }
  }

  private async removeParticipant(
    state: StoredRoomState,
    participantId: string,
    explicitNewHostId?: string
  ): Promise<void> {
    const participant = state.participants[participantId];
    const now = this.nowFn();
    this.recentlyRemovedIds.set(participantId, now);
    this.sockets.delete(participantId);
    this.socketConnectedAt.delete(participantId);

    const store = this.getStore();
    if (!participant) {
      // Still broadcast removal and scrub Supabase in case local state was stale
      this.broadcast({
        type: 'participant_left',
        participantId,
        ...(explicitNewHostId ? { newHostId: explicitNewHostId } : {}),
      });
      await this.saveRoomState();
      await store.removeParticipant(state.id, participantId).catch((err) => {
        console.error(
          '[chavruta-room-do] Persist error (do_remove_missing_participant):',
          err instanceof Error ? err.message : 'unknown'
        );
      });
      return;
    }

    delete state.participants[participantId];

    if (state.rabbiState.floorParticipantId === participantId) {
      const nextHost = state.participants[state.hostId];
      this.setRabbiFloor(state, nextHost ? nextHost.id : null);
    }

    let newHostId: string | undefined = explicitNewHostId;
    if (state.hostId === participantId) {
      const preferred = explicitNewHostId ? state.participants[explicitNewHostId] : undefined;
      const candidates = Object.values(state.participants).sort((a, b) => {
        const aLive = this.sockets.has(a.id);
        const bLive = this.sockets.has(b.id);
        if (aLive !== bLive) return aLive ? -1 : 1;
        if (a.role === 'cohost' && b.role !== 'cohost') return -1;
        if (b.role === 'cohost' && a.role !== 'cohost') return 1;
        return a.joinedAt - b.joinedAt;
      });
      const promoted = preferred ?? candidates[0];
      if (promoted) {
        promoted.role = 'host';
        state.hostId = promoted.id;
        newHostId = promoted.id;
        this.broadcast({
          type: 'participant_updated',
          participant: toPublicParticipant(promoted),
        });
      }
    }

    this.electRabbiPublisher(state);

    this.broadcast({
      type: 'participant_left',
      participantId,
      ...(newHostId ? { newHostId } : {}),
    });

    if (Object.keys(state.participants).length > 0) {
      this.pushChatMessage(state, {
        id: makeMsgId('sys'),
        senderId: 'system',
        senderName: 'System',
        kind: 'system',
        text: `${participant.name} გავიდა ოთახიდან`,
        timestamp: now,
      });
    } else {
      state.expiresAt = Math.min(state.expiresAt, now + this.emptyRoomTtlMs);
      this.stopRabbiSession(state, false);
    }

    await this.saveRoomState();

    await Promise.all([
      store.removeParticipant(state.id, participantId),
      ...(newHostId
        ? [store.updateParticipant(state.id, newHostId, { role: 'host', lastSeenAt: now })]
        : []),
      store.updateRoom(state.id, {
        hostId: state.hostId,
        chat: state.chat.slice(-MAX_CHAT_HISTORY),
        rabbiState: { ...state.rabbiState },
        ...(state.creatorTokenHash ? { creatorTokenHash: state.creatorTokenHash } : {}),
        updatedAt: now,
        expiresAt: state.expiresAt,
      }),
    ]).catch((err) => {
      console.error(
        '[chavruta-room-do] Persist error (do_remove_participant):',
        err instanceof Error ? err.message : 'unknown'
      );
    });
  }

  private async closeAndPurgeRoom(reason: string, deleteFromStore: boolean): Promise<void> {
    const state = this.roomState;
    if (state) {
      this.stopRabbiSession(state, false);
      state.closedAt = this.nowFn();
      state.expiresAt = state.closedAt;
    }

    const toClose = Array.from(this.sockets.values());
    this.sockets.clear();
    this.socketToParticipant.clear();

    for (const ws of toClose) {
      this.sendToSocket(ws, { type: 'kicked', reason });
      try {
        ws.close(4410, 'room_deleted');
      } catch {
        // ignore
      }
    }

    await this.ctx.storage.deleteAlarm?.();
    await this.ctx.storage.delete(DO_STORAGE_STATE_KEY);
    if (deleteFromStore && state) {
      this.persistBackground(this.getStore().deleteRoom(state.id), 'do_delete_room');
    }
    this.roomState = null;
  }

  private rabbiRetryTimer: ReturnType<typeof setTimeout> | null = null;

  private clearRabbiRetryTimer(): void {
    if (this.rabbiRetryTimer !== null) {
      clearTimeout(this.rabbiRetryTimer);
      this.rabbiRetryTimer = null;
    }
  }

  private startRabbiSession(
    state: StoredRoomState,
    serverApiKeyOverride: string | null,
    passageText?: string,
    userApiKey?: string | null,
    isFallbackAttempt = false,
    explicitFolioLabel?: string | null,
    retryAttempt = 0
  ): void {
    this.clearRabbiRetryTimer();
    const effectiveFolio = resolveEffectiveFolioLabel({
      syncedFolioLabel: state.syncedDaf.folioLabel,
      explicitFolioLabel,
      passageText,
    });
    const cleanPassage = (passageText ?? '').trim();

    if (this.rabbiHandle) {
      this.rabbiHandle.activeFolioLabel = effectiveFolio;
      if (cleanPassage) {
        this.rabbiHandle.activePassageText = cleanPassage;
        this.rabbiHandle.sendToBridge({
          type: 'client_text',
          text: `The group is currently studying **${effectiveFolio}**. ${cleanPassage}`,
        });
      }
      return;
    }

    const cleanUserKey = (userApiKey ?? '').trim();
    const cleanServerKey =
      (serverApiKeyOverride ?? '').trim() || readChavrutaEnv('GEMINI_API_KEY', this.env);
    const selectedKey = cleanUserKey || cleanServerKey;
    const usingUserKey = Boolean(cleanUserKey);

    if (!selectedKey) {
      this.setRabbiStatus(
        state,
        'error',
        'დაამატეთ Gemini გასაღები პარამეტრებში ან სერვერის Secrets-ში.',
        'missing_api_key'
      );
      return;
    }

    this.setRabbiStatus(
      state,
      'connecting',
      retryAttempt > 0 ? 'კავშირის აღდგენა…' : null,
      null
    );

    let onBridgeMessage: ((raw: string) => void) | null = null;
    let onBridgeClose: (() => void) | null = null;
    let bridgeClosed = false;

    const handle: ActiveRabbiHandle = {
      sendToBridge(payload) {
        if (bridgeClosed || !onBridgeMessage) return;
        onBridgeMessage(JSON.stringify(payload));
      },
      closeBridge() {
        if (bridgeClosed) return;
        bridgeClosed = true;
        onBridgeClose?.();
      },
      activeOutputMessageId: null,
      activeOutputText: '',
      activeInputMessageId: null,
      activeInputText: '',
      usingUserKey,
      hasConnectedOnce: false,
      fallbackAttempted: isFallbackAttempt,
      activePassageText: cleanPassage,
      activeFolioLabel: effectiveFolio,
      retryCount: retryAttempt,
      manualStop: false,
    };

    const scheduleAutoRetry = (cur: StoredRoomState, reason?: string) => {
      if (handle.manualStop || handle.retryCount >= MAX_RABBI_AUTO_RETRIES) return false;
      const nextAttempt = handle.retryCount + 1;
      const delayMs =
        RABBI_AUTO_RETRY_DELAYS_MS[Math.min(handle.retryCount, RABBI_AUTO_RETRY_DELAYS_MS.length - 1)] ??
        1800;
      bridgeClosed = true;
      if (this.rabbiHandle === handle) this.rabbiHandle = null;
      onBridgeClose?.();
      this.setRabbiStatus(cur, 'connecting', reason || 'კავშირის აღდგენა…', 'reconnecting');
      this.clearRabbiRetryTimer();
      this.rabbiRetryTimer = setTimeout(() => {
        this.rabbiRetryTimer = null;
        if (!this.roomState || this.rabbiHandle) return;
        this.startRabbiSession(
          this.roomState,
          cleanServerKey || serverApiKeyOverride,
          handle.activePassageText || undefined,
          usingUserKey ? cleanUserKey : null,
          handle.fallbackAttempted,
          handle.activeFolioLabel,
          nextAttempt
        );
      }, delayMs);
      return true;
    };

    const virtualSocket: LiveBridgeClientSocket = {
      send: (raw) => {
        if (bridgeClosed || !this.roomState) return;
        const cur = this.roomState;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return;
        }
        switch (msg['type']) {
          case 'ready':
            handle.hasConnectedOnce = true;
            handle.retryCount = 0;
            this.electRabbiPublisher(cur);
            this.setRabbiStatus(cur, 'connected', null, null);
            if (retryAttempt === 0) {
              this.pushChatMessage(cur, {
                id: makeMsgId('sys'),
                senderId: 'system',
                senderName: 'System',
                kind: 'system',
                text: 'რაბი აბრაამი შეუერთდა ოთახს — ყველა მონაწილეს ერთდროულად ესმის.',
                timestamp: this.nowFn(),
              });
            }
            handle.sendToBridge({
              type: 'client_text',
              text: buildGroupRabbiStartPrompt({
                roomTitle: cur.title,
                folioLabel: handle.activeFolioLabel,
                passageText: handle.activePassageText,
              }),
            });
            if (cur.attachedContexts.some((c) => c.enabled)) {
              handle.sendToBridge({
                type: 'silent_context',
                text: formatAttachedSourcesForPrompt(cur.attachedContexts),
              });
            }
            {
              const researchCtx = formatResearchSessionForRabbiPrompt(cur.researchSession);
              if (researchCtx) {
                handle.sendToBridge({
                  type: 'silent_context',
                  text: researchCtx,
                });
              }
            }
            break;
          case 'lookup_daf_source': {
            const callId = typeof msg['id'] === 'string' ? msg['id'].trim() : '';
            if (!callId) break;
            const category = typeof msg['category'] === 'string' ? msg['category'] : 'all';
            const query = typeof msg['query'] === 'string' ? msg['query'] : undefined;
            const lookupRes = resolveRoomDafSourceLookup({
              passageText: handle.activePassageText,
              folioLabel: handle.activeFolioLabel,
              category,
              query,
            });
            handle.sendToBridge({
              type: 'tool_response',
              id: callId,
              name: 'lookup_daf_source',
              response: lookupRes as unknown as Record<string, unknown>,
            });
            break;
          }
          case 'audio':
            if (typeof msg['data'] === 'string' && msg['data']) {
              this.broadcast({ type: 'rabbi:audio', data: msg['data'] });
            }
            break;
          case 'rabbi_state':
            if (typeof msg['state'] === 'string' && ALLOWED_RABBI_STATES.has(msg['state'])) {
              const expr = msg['state'] as RabbiState;
              cur.rabbiState.expression = expr;
              this.broadcast({ type: 'rabbi:state', state: expr });
            }
            break;
          case 'interrupted':
            handle.activeOutputMessageId = null;
            handle.activeOutputText = '';
            this.broadcast({ type: 'rabbi:interrupted' });
            break;
          case 'input_transcription':
            if (typeof msg['text'] === 'string' && msg['text']) {
              const chunk = msg['text'];
              const speaker = cur.rabbiState.floorParticipantName || 'Speaker';
              if (!handle.activeInputMessageId) {
                handle.activeInputMessageId = makeMsgId('rin');
                handle.activeInputText = chunk;
              } else {
                handle.activeInputText += `${handle.activeInputText.endsWith(' ') ? '' : ' '}${chunk}`;
              }
              const message: RoomChatMessage = {
                id: handle.activeInputMessageId,
                senderId: cur.rabbiState.floorParticipantId || 'speaker',
                senderName: speaker,
                kind: 'rabbi_question',
                text: handle.activeInputText.trim(),
                timestamp: this.nowFn(),
              };
              const idx = cur.chat.findIndex((m) => m.id === message.id);
              if (idx >= 0) cur.chat[idx] = message;
              else cur.chat.push(message);
              this.broadcast({ type: 'chat_message', message });
            }
            break;
          case 'output_transcription':
            if (typeof msg['text'] === 'string' && msg['text']) {
              const chunk = msg['text'];
              if (!handle.activeOutputMessageId) {
                handle.activeOutputMessageId = makeMsgId('rout');
                handle.activeOutputText = chunk;
              } else {
                handle.activeOutputText += `${handle.activeOutputText.endsWith(' ') ? '' : ' '}${chunk}`;
              }
              const message: RoomChatMessage = {
                id: handle.activeOutputMessageId,
                senderId: 'rabbi',
                senderName: 'Rabbi Avraham',
                kind: 'rabbi_transcript',
                text: handle.activeOutputText.trim(),
                timestamp: this.nowFn(),
              };
              const idx = cur.chat.findIndex((m) => m.id === message.id);
              if (idx >= 0) cur.chat[idx] = message;
              else cur.chat.push(message);
              this.broadcast({ type: 'chat_message', message });
            }
            break;
          case 'turn_complete':
            handle.activeInputMessageId = null;
            handle.activeInputText = '';
            handle.activeOutputMessageId = null;
            handle.activeOutputText = '';
            break;
          case 'navigate_to_source':
            if (typeof msg['ref'] === 'string' && msg['ref']) {
              this.broadcast({
                type: 'rabbi:navigate_source',
                ref: msg['ref'],
                kind: typeof msg['kind'] === 'string' ? msg['kind'] : 'talmud',
                mode: typeof msg['mode'] === 'string' ? msg['mode'] : 'study',
              });
            }
            break;
          case 'focus_daf_section': {
            const validated = validateDafFocusArgs(msg);
            if (validated.ok) {
              this.broadcast({
                type: 'rabbi:focus_section',
                category: validated.category,
                ...(validated.query ? { query: validated.query } : {}),
                ...(validated.label ? { label: validated.label } : {}),
                action: validated.action,
              });
            }
            break;
          }
          case 'visual_explanation': {
            const validated = validateVisualToolArgs(msg);
            if (validated.ok) {
              this.broadcast({
                type: 'rabbi:visual',
                kind: validated.kind,
                mode: validated.mode,
                topic: validated.topic,
                prompt: validated.prompt,
              });
            }
            break;
          }
          case 'go_away':
            if (!scheduleAutoRetry(cur, 'AI სესია ახლდება…')) {
              this.setRabbiStatus(cur, 'rotating', 'AI სესია ახლდება — შეგიძლიათ ხელახლა ჩართოთ რაბი.', 'go_away');
            }
            break;
          case 'error': {
            const rawCode = typeof msg['code'] === 'string' ? msg['code'] : null;
            const errMsg =
              typeof msg['message'] === 'string' && msg['message'].trim()
                ? msg['message']
                : 'საერთო რაბისთან კავშირის შეცდომა.';
            const isKeyOrAuthIssue =
              rawCode === 'missing_gemini_api_key' ||
              /api.?key|unauth|401|403|invalid|permission|quota|429|RESOURCE_EXHAUSTED/i.test(errMsg);
            if (
              handle.usingUserKey &&
              !handle.hasConnectedOnce &&
              !handle.fallbackAttempted &&
              cleanServerKey &&
              isKeyOrAuthIssue
            ) {
              bridgeClosed = true;
              if (this.rabbiHandle === handle) this.rabbiHandle = null;
              onBridgeClose?.();
              this.startRabbiSession(
                cur,
                cleanServerKey,
                handle.activePassageText || undefined,
                null,
                true,
                handle.activeFolioLabel,
                0
              );
              return;
            }
            if (isRetryableRabbiError(rawCode, errMsg) && scheduleAutoRetry(cur, 'კავშირის აღდგენა…')) {
              return;
            }
            this.setRabbiStatus(cur, 'error', errMsg, rawCode || 'rabbi_error');
            break;
          }
          case 'closed':
            if (this.rabbiHandle === handle) {
              if (!handle.manualStop && cur.rabbiState.status !== 'error' && scheduleAutoRetry(cur, 'კავშირის აღდგენა…')) {
                return;
              }
              this.rabbiHandle = null;
              if (cur.rabbiState.status !== 'error') {
                this.setRabbiStatus(cur, 'disconnected', null, null);
              }
            }
            break;
        }
      },
      close: () => {
        bridgeClosed = true;
        if (this.rabbiHandle === handle && this.roomState) {
          this.rabbiHandle = null;
          if (this.roomState.rabbiState.status !== 'error') {
            this.setRabbiStatus(this.roomState, 'disconnected', null, null);
          }
        }
      },
      onMessage: (fn) => {
        onBridgeMessage = fn;
      },
      onClose: (fn) => {
        onBridgeClose = fn;
      },
    };

    this.rabbiHandle = handle;
    attachChavrutaLiveBridge(virtualSocket, {
      lang: state.lang,
      level: state.studyLevel,
      apiKeyOverride: selectedKey,
    });
  }

  private stopRabbiSession(state: StoredRoomState, announce = true): void {
    this.clearRabbiRetryTimer();
    const active = this.rabbiHandle;
    this.rabbiHandle = null;
    if (active) {
      active.manualStop = true;
      active.sendToBridge({ type: 'close' });
      active.closeBridge();
    }
    this.setRabbiStatus(state, 'disconnected', null);
    state.rabbiState.expression = 'listening';
    this.broadcast({ type: 'rabbi:state', state: 'listening' });
    if (announce) {
      this.pushChatMessage(state, {
        id: makeMsgId('sys'),
        senderId: 'system',
        senderName: 'System',
        kind: 'system',
        text: 'რაბი აბრაამის სესია შეჩერდა.',
        timestamp: this.nowFn(),
      });
    }
  }
}
