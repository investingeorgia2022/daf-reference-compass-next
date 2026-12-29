import { createHash } from 'node:crypto';
import type {
  RoomChatMessage,
  RoomErrorCode,
  RoomRabbiState,
  RoomRole,
  RoomSettings,
  RoomVisibility,
  SyncedDafState,
} from '../features/chavruta/roomTypes';
import type { ChavrutaLang } from '../features/chavruta/chavrutaPrompt';
import type { ChavrutaStudyLevel } from '../features/chavruta/chavrutaTypes';
import {
  sanitizeResearchSession,
  type ChavrutaResearchSession,
} from '../features/chavruta/chavrutaResearchTypes';

export const CHAVRUTA_ROOM_DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
export const CHAVRUTA_ROOM_EMPTY_TTL_MS = 15 * 60 * 1000;
export const CHAVRUTA_ROOM_RETENTION_AFTER_EXPIRY_MS = 24 * 60 * 60 * 1000;

export interface PersistedParticipantRecord {
  id: string;
  roomId: string;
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

export interface PersistedRoomRecord {
  id: string;
  inviteCode: string;
  title: string;
  visibility: RoomVisibility;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  hostId: string;
  settings: RoomSettings;
  syncedDaf: SyncedDafState;
  chat: RoomChatMessage[];
  rabbiState: RoomRabbiState;
  researchSession?: ChavrutaResearchSession | undefined;
  creatorTokenHash?: string | undefined;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  closedAt: number | null;
}

export interface PersistedRoomWithParticipants {
  room: PersistedRoomRecord;
  participants: PersistedParticipantRecord[];
}

export interface RoomPatch {
  hostId?: string;
  settings?: RoomSettings;
  syncedDaf?: SyncedDafState;
  chat?: RoomChatMessage[];
  rabbiState?: RoomRabbiState;
  researchSession?: ChavrutaResearchSession | undefined;
  creatorTokenHash?: string | undefined;
  updatedAt: number;
  expiresAt?: number;
  closedAt?: number | null;
}

export interface ParticipantPatch {
  role?: RoomRole;
  muted?: boolean;
  videoOn?: boolean;
  screenSharing?: boolean;
  handRaisedAt?: number | null;
  isSpotlight?: boolean;
  hasRabbiFloor?: boolean;
  connected?: boolean;
  lastSeenAt?: number;
}

export interface ChavrutaRoomStore {
  readonly kind: 'supabase' | 'memory';
  createRoom(room: PersistedRoomRecord, host: PersistedParticipantRecord): Promise<void>;
  getRoomById(roomId: string): Promise<PersistedRoomWithParticipants | null>;
  getRoomByInviteCode(inviteCode: string): Promise<PersistedRoomWithParticipants | null>;
  listPublicRooms(now: number): Promise<PersistedRoomWithParticipants[]>;
  listAllRooms(limit?: number): Promise<PersistedRoomWithParticipants[]>;
  updateRoom(roomId: string, patch: RoomPatch): Promise<void>;
  addParticipant(participant: PersistedParticipantRecord, roomExpiresAt: number): Promise<void>;
  updateParticipant(
    roomId: string,
    participantId: string,
    patch: ParticipantPatch
  ): Promise<void>;
  removeParticipant(roomId: string, participantId: string): Promise<void>;
  deleteRoom(roomId: string): Promise<void>;
  deleteAllRooms(): Promise<{ deletedCount: number; roomIds: string[] }>;
}

export type RoomStoreErrorReason = 'auth_invalid' | 'schema_missing' | 'unavailable';

export class RoomStoreError extends Error {
  readonly code: RoomErrorCode;
  readonly status: number;
  readonly reason: RoomStoreErrorReason;

  constructor(
    code: RoomErrorCode,
    message: string,
    status = 503,
    reason: RoomStoreErrorReason = 'unavailable'
  ) {
    super(message);
    this.name = 'RoomStoreError';
    this.code = code;
    this.status = status;
    this.reason = reason;
  }
}

export function hashParticipantToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

const RUNTIME_ENV_KEY = '__chavrutaRuntimeEnv__';
const RUNTIME_ROOMS_BINDING_KEY = '__chavrutaRoomsNamespace__';
const ALLOWED_RUNTIME_ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'ALLOW_BYOK',
  'CHAVRUTA_ALLOWED_ORIGINS',
  'ALLOWED_ORIGINS',
  'CHAVRUTA_LIVE_WS_RELAY_URL',
  'CHAVRUTA_ROOM_WS_RELAY_URL',
  'CHAVRUTA_ROOM_HTTP_RELAY_URL',
  'CHAVRUTA_ADMIN_KEY',
  'TORAH_ADMIN_EMAILS',
  'TORAH_ADMIN_USER_IDS',
  'TORAH_ADMIN_KEY',
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'STRIPE_SECRET_KEY',
  'PADDLE_API_KEY',
  'APP_URL',
] as const;

export type ChavrutaRuntimeEnvKey = (typeof ALLOWED_RUNTIME_ENV_KEYS)[number];

const GLOBAL_CF_ENV_KEY = '__env__';

function isDurableObjectNamespaceLike(candidate: unknown): boolean {
  return Boolean(
    candidate &&
      typeof candidate === 'object' &&
      typeof (candidate as { idFromName?: unknown }).idFromName === 'function' &&
      typeof (candidate as { get?: unknown }).get === 'function'
  );
}

/**
 * Syncs whitelisted Cloudflare Worker `env` bindings onto a global fallback map
 * so server API routes and WS upgrade handlers share the exact same runtime configuration,
 * while preserving the non-string `CHAVRUTA_ROOMS` Durable Object binding separately.
 */
export function registerChavrutaRuntimeEnv(env: unknown): void {
  if (!env || typeof env !== 'object') return;
  const g = globalThis as Record<string, unknown>;
  const existing =
    g[RUNTIME_ENV_KEY] && typeof g[RUNTIME_ENV_KEY] === 'object'
      ? (g[RUNTIME_ENV_KEY] as Record<string, string>)
      : {};
  const src = env as Record<string, unknown>;
  for (const key of ALLOWED_RUNTIME_ENV_KEYS) {
    const val = src[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      existing[key] = val.trim();
    }
  }
  g[RUNTIME_ENV_KEY] = existing;
  if (isDurableObjectNamespaceLike(src['CHAVRUTA_ROOMS'])) {
    g[RUNTIME_ROOMS_BINDING_KEY] = src['CHAVRUTA_ROOMS'];
  }
}

/**
 * Reads the raw `CHAVRUTA_ROOMS` Durable Object binding without discarding non-string objects.
 */
export function readChavrutaRoomsBinding(
  overrideEnv?: unknown,
  request?: Request | null
): unknown {
  const pickFrom = (candidate: unknown): unknown => {
    if (!candidate || typeof candidate !== 'object') return undefined;
    const ns = (candidate as Record<string, unknown>)['CHAVRUTA_ROOMS'];
    return isDurableObjectNamespaceLike(ns) ? ns : undefined;
  };

  const fromOverride = pickFrom(overrideEnv);
  if (fromOverride) return fromOverride;

  if (request && typeof request === 'object') {
    const reqAny = request as unknown as {
      runtime?: { cloudflare?: { env?: unknown } };
      context?: { cloudflare?: { env?: unknown }; env?: unknown };
      cloudflare?: { env?: unknown };
    };
    const fromReq =
      pickFrom(reqAny.runtime?.cloudflare?.env) ??
      pickFrom(reqAny.cloudflare?.env) ??
      pickFrom(reqAny.context?.cloudflare?.env) ??
      pickFrom(reqAny.context?.env);
    if (fromReq) return fromReq;
  }

  const g = globalThis as Record<string, unknown>;
  const fromGlobalEnv = pickFrom(g[GLOBAL_CF_ENV_KEY]);
  if (fromGlobalEnv) return fromGlobalEnv;

  const fromRegistered = g[RUNTIME_ROOMS_BINDING_KEY];
  return isDurableObjectNamespaceLike(fromRegistered) ? fromRegistered : undefined;
}

/**
 * Extracts Cloudflare Worker bindings attached by Nitro (`request.runtime.cloudflare.env`
 * or `globalThis.__env__`) so route handlers always pass live per-request env bindings,
 * including the `CHAVRUTA_ROOMS` Durable Object namespace object.
 */
export function readCloudflareRequestEnv(request?: Request | null): Record<string, unknown> | undefined {
  const merged: Record<string, unknown> = {};
  const copyAllowed = (candidate: unknown) => {
    if (!candidate || typeof candidate !== 'object') return;
    const src = candidate as Record<string, unknown>;
    for (const key of ALLOWED_RUNTIME_ENV_KEYS) {
      const val = src[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        merged[key] = val.trim();
      }
    }
    if (isDurableObjectNamespaceLike(src['CHAVRUTA_ROOMS'])) {
      merged['CHAVRUTA_ROOMS'] = src['CHAVRUTA_ROOMS'];
    }
  };

  const g = globalThis as Record<string, unknown>;
  // Copy Nitro's global fallback first, then overlay live per-request bindings.
  copyAllowed(g[GLOBAL_CF_ENV_KEY]);

  if (request && typeof request === 'object') {
    const reqAny = request as unknown as {
      runtime?: { cloudflare?: { env?: unknown } };
      context?: { cloudflare?: { env?: unknown }; env?: unknown };
      cloudflare?: { env?: unknown };
    };
    copyAllowed(reqAny.context?.env);
    copyAllowed(reqAny.context?.cloudflare?.env);
    copyAllowed(reqAny.cloudflare?.env);
    copyAllowed(reqAny.runtime?.cloudflare?.env);
  }

  if (!merged['CHAVRUTA_ROOMS'] && isDurableObjectNamespaceLike(g[RUNTIME_ROOMS_BINDING_KEY])) {
    merged['CHAVRUTA_ROOMS'] = g[RUNTIME_ROOMS_BINDING_KEY];
  }

  if (Object.keys(merged).length > 0) {
    registerChavrutaRuntimeEnv(merged);
    return merged;
  }
  return undefined;
}

let cfWorkersEnvPromise: Promise<unknown> | null = null;

async function readCloudflareWorkersModuleEnv(): Promise<unknown> {
  const hasNodeOnly =
    typeof process !== 'undefined' &&
    Boolean(process.versions?.node) &&
    typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== 'function';
  if (hasNodeOnly) return undefined;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') return undefined;

  if (!cfWorkersEnvPromise) {
    const specifier = `${'cloudflare'}:workers`;
    cfWorkersEnvPromise = import(/* @vite-ignore */ specifier)
      .then((mod) => (mod as { env?: unknown } | undefined)?.env)
      .catch(() => undefined);
  }
  return cfWorkersEnvPromise;
}

/**
 * Lazily hydrates Cloudflare Worker bindings for a server request (per-request env,
 * Nitro's `globalThis.__env__`, and dynamic `cloudflare:workers` fallback).
 */
export async function ensureChavrutaRuntimeEnv(
  request?: Request | null
): Promise<Record<string, unknown> | undefined> {
  assertServerOnlyRoomStore();
  const reqEnv = readCloudflareRequestEnv(request);
  const hasAllRequired =
    Boolean(readChavrutaEnv('SUPABASE_URL', reqEnv)) &&
    Boolean(readChavrutaEnv('SUPABASE_SERVICE_ROLE_KEY', reqEnv)) &&
    Boolean(readChavrutaEnv('LIVEKIT_URL', reqEnv)) &&
    Boolean(readChavrutaEnv('LIVEKIT_API_KEY', reqEnv)) &&
    Boolean(readChavrutaEnv('LIVEKIT_API_SECRET', reqEnv)) &&
    Boolean(readChavrutaRoomsBinding(reqEnv, request));
  if (hasAllRequired) {
    return reqEnv;
  }
  const workerEnv = await readCloudflareWorkersModuleEnv();
  if (workerEnv && typeof workerEnv === 'object') {
    registerChavrutaRuntimeEnv(workerEnv);
    return readCloudflareRequestEnv(request) ?? (workerEnv as Record<string, unknown>);
  }
  return reqEnv;
}

export function readChavrutaEnv(key: ChavrutaRuntimeEnvKey, overrideEnv?: unknown): string {
  const readFrom = (source: unknown): string => {
    if (!source || typeof source !== 'object') return '';
    const raw = (source as Record<string, unknown>)[key];
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const fromOverride = readFrom(overrideEnv);
  if (fromOverride) return fromOverride;

  const g = globalThis as Record<string, unknown>;
  // Nitro's cloudflare-module runtime assigns live Worker bindings to globalThis.__env__.
  const fromCfGlobal = readFrom(g[GLOBAL_CF_ENV_KEY]);
  if (fromCfGlobal) return fromCfGlobal;

  const fromRegistered = readFrom(g[RUNTIME_ENV_KEY]);
  if (fromRegistered) return fromRegistered;

  if (typeof process !== 'undefined' && process.env) {
    const raw = process.env[key];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return '';
}

function cloneRoom(room: PersistedRoomRecord): PersistedRoomRecord {
  return {
    ...room,
    settings: { ...room.settings },
    syncedDaf: { ...room.syncedDaf },
    chat: room.chat.map((m) => ({ ...m })),
    rabbiState: { ...room.rabbiState },
    ...(room.researchSession
      ? { researchSession: JSON.parse(JSON.stringify(room.researchSession)) as ChavrutaResearchSession }
      : {}),
    ...(room.creatorTokenHash ? { creatorTokenHash: room.creatorTokenHash } : {}),
  };
}

function cloneParticipant(p: PersistedParticipantRecord): PersistedParticipantRecord {
  return { ...p };
}

export class InMemoryRoomStore implements ChavrutaRoomStore {
  readonly kind = 'memory' as const;
  private rooms = new Map<string, PersistedRoomRecord>();
  private inviteIndex = new Map<string, string>();
  private participantsByRoom = new Map<string, Map<string, PersistedParticipantRecord>>();

  private pruneOldExpired(now: number): void {
    for (const [roomId, room] of this.rooms.entries()) {
      const deadSince = room.closedAt ?? room.expiresAt;
      if (now - deadSince > CHAVRUTA_ROOM_RETENTION_AFTER_EXPIRY_MS) {
        this.inviteIndex.delete(room.inviteCode);
        this.participantsByRoom.delete(roomId);
        this.rooms.delete(roomId);
      }
    }
  }

  async createRoom(room: PersistedRoomRecord, host: PersistedParticipantRecord): Promise<void> {
    this.pruneOldExpired(room.createdAt);
    this.rooms.set(room.id, cloneRoom(room));
    this.inviteIndex.set(room.inviteCode.toUpperCase(), room.id);
    this.participantsByRoom.set(room.id, new Map([[host.id, cloneParticipant(host)]]));
  }

  async getRoomById(roomId: string): Promise<PersistedRoomWithParticipants | null> {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const pMap = this.participantsByRoom.get(roomId);
    const participants = pMap
      ? Array.from(pMap.values())
          .map(cloneParticipant)
          .sort((a, b) => a.joinedAt - b.joinedAt)
      : [];
    return { room: cloneRoom(room), participants };
  }

  async getRoomByInviteCode(inviteCode: string): Promise<PersistedRoomWithParticipants | null> {
    const normalized = inviteCode.trim().toUpperCase();
    if (!normalized) return null;
    const roomId = this.inviteIndex.get(normalized);
    if (!roomId) return null;
    return this.getRoomById(roomId);
  }

  async listPublicRooms(now: number): Promise<PersistedRoomWithParticipants[]> {
    this.pruneOldExpired(now);
    const out: PersistedRoomWithParticipants[] = [];
    for (const room of this.rooms.values()) {
      if (room.visibility !== 'public') continue;
      if (room.closedAt !== null || room.expiresAt <= now) continue;
      const pMap = this.participantsByRoom.get(room.id);
      const participants = pMap
        ? Array.from(pMap.values())
            .map(cloneParticipant)
            .sort((a, b) => a.joinedAt - b.joinedAt)
        : [];
      out.push({ room: cloneRoom(room), participants });
    }
    return out;
  }

  async listAllRooms(limit = 500): Promise<PersistedRoomWithParticipants[]> {
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
    const out: PersistedRoomWithParticipants[] = [];
    const sorted = Array.from(this.rooms.values()).sort((a, b) => b.createdAt - a.createdAt);
    for (const room of sorted.slice(0, safeLimit)) {
      const pMap = this.participantsByRoom.get(room.id);
      const participants = pMap
        ? Array.from(pMap.values())
            .map(cloneParticipant)
            .sort((a, b) => a.joinedAt - b.joinedAt)
        : [];
      out.push({ room: cloneRoom(room), participants });
    }
    return out;
  }

  async updateRoom(roomId: string, patch: RoomPatch): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;
    if (patch.hostId !== undefined) room.hostId = patch.hostId;
    if (patch.settings !== undefined) room.settings = { ...patch.settings };
    if (patch.syncedDaf !== undefined) room.syncedDaf = { ...patch.syncedDaf };
    if (patch.chat !== undefined) room.chat = patch.chat.map((m) => ({ ...m }));
    if (patch.rabbiState !== undefined) room.rabbiState = { ...patch.rabbiState };
    if (patch.researchSession !== undefined) {
      room.researchSession = JSON.parse(JSON.stringify(patch.researchSession)) as ChavrutaResearchSession;
    }
    if (patch.creatorTokenHash !== undefined) room.creatorTokenHash = patch.creatorTokenHash;
    room.updatedAt = patch.updatedAt;
    if (patch.expiresAt !== undefined) room.expiresAt = patch.expiresAt;
    if (patch.closedAt !== undefined) room.closedAt = patch.closedAt;
  }

  async addParticipant(
    participant: PersistedParticipantRecord,
    roomExpiresAt: number
  ): Promise<void> {
    const room = this.rooms.get(participant.roomId);
    if (!room) {
      throw new RoomStoreError('room_not_found', 'Room not found.', 404);
    }
    let pMap = this.participantsByRoom.get(participant.roomId);
    if (!pMap) {
      pMap = new Map();
      this.participantsByRoom.set(participant.roomId, pMap);
    }
    pMap.set(participant.id, cloneParticipant(participant));
    room.updatedAt = participant.joinedAt;
    room.expiresAt = roomExpiresAt;
  }

  async updateParticipant(
    roomId: string,
    participantId: string,
    patch: ParticipantPatch
  ): Promise<void> {
    const p = this.participantsByRoom.get(roomId)?.get(participantId);
    if (!p) return;
    if (patch.role !== undefined) p.role = patch.role;
    if (patch.muted !== undefined) p.muted = patch.muted;
    if (patch.videoOn !== undefined) p.videoOn = patch.videoOn;
    if (patch.screenSharing !== undefined) p.screenSharing = patch.screenSharing;
    if (patch.handRaisedAt !== undefined) p.handRaisedAt = patch.handRaisedAt;
    if (patch.isSpotlight !== undefined) p.isSpotlight = patch.isSpotlight;
    if (patch.hasRabbiFloor !== undefined) p.hasRabbiFloor = patch.hasRabbiFloor;
    if (patch.connected !== undefined) p.connected = patch.connected;
    if (patch.lastSeenAt !== undefined) p.lastSeenAt = patch.lastSeenAt;
  }

  async removeParticipant(roomId: string, participantId: string): Promise<void> {
    this.participantsByRoom.get(roomId)?.delete(participantId);
  }

  async deleteRoom(roomId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (room) {
      this.inviteIndex.delete(room.inviteCode.toUpperCase());
    }
    this.participantsByRoom.delete(roomId);
    this.rooms.delete(roomId);
  }

  async deleteAllRooms(): Promise<{ deletedCount: number; roomIds: string[] }> {
    const roomIds = Array.from(this.rooms.keys());
    this.inviteIndex.clear();
    this.participantsByRoom.clear();
    this.rooms.clear();
    return { deletedCount: roomIds.length, roomIds };
  }
}

interface DbRoomRow {
  id: string;
  invite_code: string;
  title: string;
  visibility: RoomVisibility;
  lang: ChavrutaLang;
  study_level: ChavrutaStudyLevel;
  host_id: string;
  settings: RoomSettings;
  synced_daf: SyncedDafState;
  chat: RoomChatMessage[];
  rabbi_state: RoomRabbiState;
  created_at: number | string;
  updated_at: number | string;
  expires_at: number | string;
  closed_at: number | string | null;
}

interface DbParticipantRow {
  id: string;
  room_id: string;
  name: string;
  role: RoomRole;
  muted: boolean;
  video_on: boolean;
  screen_sharing: boolean;
  hand_raised_at: number | string | null;
  is_spotlight: boolean;
  has_rabbi_floor: boolean;
  token_hash: string;
  connected: boolean;
  joined_at: number | string;
  last_seen_at: number | string;
}

function toNum(v: number | string | null | undefined, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNumOrNull(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const parsed = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(parsed) ? parsed : null;
}

function rowToRoom(row: DbRoomRow): PersistedRoomRecord {
  const rawRabbi =
    row.rabbi_state && typeof row.rabbi_state === 'object'
      ? (row.rabbi_state as unknown as Record<string, unknown>)
      : {};
  const rawCreatorHash = rawRabbi['_creatorTokenHash'];
  const creatorTokenHash =
    typeof rawCreatorHash === 'string' && rawCreatorHash.trim().length > 0
      ? rawCreatorHash.trim()
      : undefined;
  const researchSession = sanitizeResearchSession(rawRabbi['_researchSession']);
  const cleanRabbiEntries = Object.entries(rawRabbi).filter(
    ([k]) => k !== '_creatorTokenHash' && k !== '_researchSession'
  );
  const cleanRabbiState = Object.fromEntries(cleanRabbiEntries) as unknown as RoomRabbiState;

  return {
    id: row.id,
    inviteCode: row.invite_code,
    title: row.title,
    visibility: row.visibility,
    lang: row.lang,
    studyLevel: row.study_level,
    hostId: row.host_id,
    settings: {
      allowSelfUnmute: row.settings?.allowSelfUnmute !== false,
      allowParticipantAskRabbi: row.settings?.allowParticipantAskRabbi !== false,
      allowParticipantScreenShare: row.settings?.allowParticipantScreenShare !== false,
      isLocked: Boolean(row.settings?.isLocked),
    },
    syncedDaf: row.synced_daf,
    chat: Array.isArray(row.chat) ? row.chat : [],
    rabbiState: cleanRabbiState,
    ...(researchSession ? { researchSession } : {}),
    ...(creatorTokenHash ? { creatorTokenHash } : {}),
    createdAt: toNum(row.created_at),
    updatedAt: toNum(row.updated_at),
    expiresAt: toNum(row.expires_at),
    closedAt: toNumOrNull(row.closed_at),
  };
}

function rowToParticipant(row: DbParticipantRow): PersistedParticipantRecord {
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    role: row.role,
    muted: Boolean(row.muted),
    videoOn: Boolean(row.video_on),
    screenSharing: Boolean(row.screen_sharing),
    handRaisedAt: toNumOrNull(row.hand_raised_at),
    isSpotlight: Boolean(row.is_spotlight),
    hasRabbiFloor: Boolean(row.has_rabbi_floor),
    tokenHash: row.token_hash,
    connected: Boolean(row.connected),
    joinedAt: toNum(row.joined_at),
    lastSeenAt: toNum(row.last_seen_at),
  };
}

function assertServerOnlyRoomStore(): void {
  const hasNodeProcess = typeof process !== 'undefined' && Boolean(process.versions?.node);
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !hasNodeProcess) {
    throw new RoomStoreError(
      'room_store_unavailable',
      'Chavruta room storage can only run on the server.',
      503
    );
  }
}

function isOpaqueSupabaseKey(key: string): boolean {
  return key.startsWith('sb_secret_') || key.startsWith('sb_publishable_');
}

function redactSupabaseErrorDetail(
  bodyText: string,
  secretKey: string
): { code: string; message: string } {
  let code = 'unknown';
  let rawMessage = bodyText;
  try {
    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed['code'] === 'string' && parsed['code'].trim()) {
        code = parsed['code'].trim().slice(0, 64);
      }
      const msgParts = [parsed['message'], parsed['hint'], parsed['details']]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());
      if (msgParts.length > 0) {
        rawMessage = msgParts.join(' | ');
      }
    }
  } catch {
    // Non-JSON upstream response; keep sanitized plain text
  }

  let redacted = rawMessage || '';
  if (secretKey) {
    redacted = redacted.split(secretKey).join('[redacted_key]');
  }
  redacted = redacted
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9._-]+/g, '[redacted_key]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted_key]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, '[redacted_jwt]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);

  return { code, message: redacted || '(empty response body)' };
}

function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeSupabaseServiceKey(raw: string): string {
  return stripSurroundingQuotes(raw)
    .replace(/[\u200B-\u200D\uFEFF\r\n]+/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

export function normalizeSupabaseUrl(raw: string): string {
  return stripSurroundingQuotes(raw)
    .replace(/[\u200B-\u200D\uFEFF\r\n]+/g, '')
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '')
    .replace(/\/+$/, '');
}

export class SupabaseRoomStore implements ChavrutaRoomStore {
  readonly kind = 'supabase' as const;
  private readonly baseUrl: string;
  private readonly serviceKey: string;
  private readonly fetchImpl: typeof fetch | undefined;
  private warnedSchemaMissing = false;
  private warnedAuthFailure = false;
  private readonly creatorTokenHashes = new Map<string, string>();

  constructor(options: { supabaseUrl: string; serviceRoleKey: string; fetchImpl?: typeof fetch }) {
    assertServerOnlyRoomStore();
    this.baseUrl = normalizeSupabaseUrl(options.supabaseUrl);
    this.serviceKey = normalizeSupabaseServiceKey(options.serviceRoleKey);
    this.fetchImpl = options.fetchImpl;
  }

  private async request(
    pathWithQuery: string,
    init: RequestInit = {}
  ): Promise<Response> {
    assertServerOnlyRoomStore();
    const headers = new Headers(init.headers);
    headers.set('apikey', this.serviceKey);
    if (isOpaqueSupabaseKey(this.serviceKey)) {
      // Opaque sb_secret_/sb_publishable_ keys are never Bearer JWTs.
      headers.delete('Authorization');
    } else if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${this.serviceKey}`);
    }
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const url = `${this.baseUrl}/rest/v1/${pathWithQuery}`;
    const requestInit: RequestInit = {
      ...init,
      headers,
    };
    const customFetch = this.fetchImpl;
    // Cloudflare Workers requires native fetch to run with globalThis as `this`, never the store instance.
    const res = customFetch
      ? await customFetch.call(globalThis, url, requestInit)
      : await globalThis.fetch(url, requestInit);

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      const detail = redactSupabaseErrorDetail(bodyText, this.serviceKey);
      const isMissingTable =
        res.status === 404 ||
        /PGRST205|relation\s+"?public\.chavruta_room/i.test(bodyText);
      const isAuthFailure = res.status === 401 || res.status === 403;
      if (isMissingTable && !this.warnedSchemaMissing) {
        this.warnedSchemaMissing = true;
        console.error(
          '[chavruta-room-store] Supabase table chavruta_rooms is missing. Apply supabase/migrations/20261221103000_create_chavruta_rooms.sql.'
        );
      } else if (!isAuthFailure || !this.warnedAuthFailure) {
        if (isAuthFailure) {
          this.warnedAuthFailure = true;
        }
        console.error(
          `[chavruta-room-store] Supabase request failed: ${JSON.stringify({
            status: res.status,
            code: detail.code,
            message: detail.message,
            ...(isAuthFailure
              ? {
                  hint: 'Verify SUPABASE_SERVICE_ROLE_KEY is the active service_role or sb_secret_ key for project sefkyueigdnjgiirshll.',
                }
              : {}),
          })}`
        );
      }
      const errorReason: RoomStoreErrorReason = isMissingTable
        ? 'schema_missing'
        : isAuthFailure
          ? 'auth_invalid'
          : 'unavailable';
      throw new RoomStoreError(
        'room_store_unavailable',
        isMissingTable
          ? 'Chavruta room database table is not initialized yet. Apply the Supabase chavruta_rooms migration.'
          : 'Chavruta room storage is temporarily unavailable.',
        503,
        errorReason
      );
    }

    return res;
  }

  async createRoom(room: PersistedRoomRecord, host: PersistedParticipantRecord): Promise<void> {
    if (room.creatorTokenHash) {
      this.creatorTokenHashes.set(room.id, room.creatorTokenHash);
    }
    const persistedRabbiState = room.creatorTokenHash
      ? { ...room.rabbiState, _creatorTokenHash: room.creatorTokenHash }
      : room.rabbiState;
    await this.request('chavruta_rooms', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: room.id,
        invite_code: room.inviteCode.toUpperCase(),
        title: room.title,
        visibility: room.visibility,
        lang: room.lang,
        study_level: room.studyLevel,
        host_id: room.hostId,
        settings: room.settings,
        synced_daf: room.syncedDaf,
        chat: room.chat,
        rabbi_state: persistedRabbiState,
        created_at: room.createdAt,
        updated_at: room.updatedAt,
        expires_at: room.expiresAt,
        closed_at: room.closedAt,
      }),
    });

    try {
      await this.insertParticipantRow(host);
    } catch (err) {
      await this.deleteRoom(room.id).catch(() => undefined);
      throw err;
    }
  }

  private async insertParticipantRow(p: PersistedParticipantRecord): Promise<void> {
    await this.request('chavruta_room_participants', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: p.id,
        room_id: p.roomId,
        name: p.name,
        role: p.role,
        muted: p.muted,
        video_on: p.videoOn,
        screen_sharing: p.screenSharing,
        hand_raised_at: p.handRaisedAt,
        is_spotlight: p.isSpotlight,
        has_rabbi_floor: p.hasRabbiFloor,
        token_hash: p.tokenHash,
        connected: p.connected,
        joined_at: p.joinedAt,
        last_seen_at: p.lastSeenAt,
      }),
    });
  }

  private async fetchParticipantsForRooms(
    roomIds: string[]
  ): Promise<Map<string, PersistedParticipantRecord[]>> {
    const out = new Map<string, PersistedParticipantRecord[]>();
    if (roomIds.length === 0) return out;
    const encodedList = roomIds.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
    const res = await this.request(
      `chavruta_room_participants?room_id=in.(${encodeURIComponent(encodedList)})&order=joined_at.asc&select=*`
    );
    const rows = (await res.json()) as DbParticipantRow[];
    for (const row of rows) {
      const p = rowToParticipant(row);
      const list = out.get(p.roomId) ?? [];
      list.push(p);
      out.set(p.roomId, list);
    }
    return out;
  }

  async getRoomById(roomId: string): Promise<PersistedRoomWithParticipants | null> {
    const trimmed = roomId.trim();
    if (!trimmed) return null;
    const res = await this.request(
      `chavruta_rooms?id=eq.${encodeURIComponent(trimmed)}&limit=1&select=*`
    );
    const rows = (await res.json()) as DbRoomRow[];
    const row = rows[0];
    if (!row) return null;
    const pMap = await this.fetchParticipantsForRooms([row.id]);
    const mapped = rowToRoom(row);
    if (mapped.creatorTokenHash) {
      this.creatorTokenHashes.set(mapped.id, mapped.creatorTokenHash);
    }
    return {
      room: mapped,
      participants: pMap.get(row.id) ?? [],
    };
  }

  async getRoomByInviteCode(inviteCode: string): Promise<PersistedRoomWithParticipants | null> {
    const normalized = inviteCode.trim().toUpperCase();
    if (!normalized) return null;
    const res = await this.request(
      `chavruta_rooms?invite_code=eq.${encodeURIComponent(normalized)}&limit=1&select=*`
    );
    const rows = (await res.json()) as DbRoomRow[];
    const row = rows[0];
    if (!row) return null;
    const pMap = await this.fetchParticipantsForRooms([row.id]);
    const mapped = rowToRoom(row);
    if (mapped.creatorTokenHash) {
      this.creatorTokenHashes.set(mapped.id, mapped.creatorTokenHash);
    }
    return {
      room: mapped,
      participants: pMap.get(row.id) ?? [],
    };
  }

  async listPublicRooms(now: number): Promise<PersistedRoomWithParticipants[]> {
    const res = await this.request(
      `chavruta_rooms?visibility=eq.public&closed_at=is.null&expires_at=gt.${encodeURIComponent(
        String(Math.floor(now))
      )}&order=created_at.desc&limit=50&select=*`
    );
    const rows = (await res.json()) as DbRoomRow[];
    if (rows.length === 0) return [];
    const pMap = await this.fetchParticipantsForRooms(rows.map((r) => r.id));
    return rows.map((row) => ({
      room: rowToRoom(row),
      participants: pMap.get(row.id) ?? [],
    }));
  }

  async listAllRooms(limit = 500): Promise<PersistedRoomWithParticipants[]> {
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
    const res = await this.request(
      `chavruta_rooms?order=created_at.desc&limit=${encodeURIComponent(String(safeLimit))}&select=*`
    );
    const rows = (await res.json()) as DbRoomRow[];
    if (rows.length === 0) return [];
    const pMap = new Map<string, PersistedParticipantRecord[]>();
    const allIds = rows.map((r) => r.id);
    for (let i = 0; i < allIds.length; i += 50) {
      const batch = allIds.slice(i, i + 50);
      const batchMap = await this.fetchParticipantsForRooms(batch);
      for (const [rid, list] of batchMap.entries()) {
        pMap.set(rid, list);
      }
    }
    return rows.map((row) => ({
      room: rowToRoom(row),
      participants: pMap.get(row.id) ?? [],
    }));
  }

  async updateRoom(roomId: string, patch: RoomPatch): Promise<void> {
    const body: Record<string, unknown> = {
      updated_at: patch.updatedAt,
    };
    if (patch.hostId !== undefined) body['host_id'] = patch.hostId;
    if (patch.settings !== undefined) body['settings'] = patch.settings;
    if (patch.syncedDaf !== undefined) body['synced_daf'] = patch.syncedDaf;
    if (patch.chat !== undefined) body['chat'] = patch.chat;
    if (patch.creatorTokenHash) {
      this.creatorTokenHashes.set(roomId, patch.creatorTokenHash);
    }
    if (patch.rabbiState !== undefined || patch.researchSession !== undefined) {
      let hashToKeep = patch.creatorTokenHash ?? this.creatorTokenHashes.get(roomId);
      let existingRabbiRaw: Record<string, unknown> | undefined;
      if (!hashToKeep || patch.rabbiState === undefined || patch.researchSession === undefined) {
        // Cold isolate guard: never silently wipe _creatorTokenHash or _researchSession on partial JSONB patches.
        try {
          const existingRes = await this.request(
            `chavruta_rooms?id=eq.${encodeURIComponent(roomId)}&limit=1&select=rabbi_state`
          );
          const existingRows = (await existingRes.json()) as Array<{ rabbi_state?: Record<string, unknown> }>;
          existingRabbiRaw = existingRows[0]?.rabbi_state;
          const rawExisting = existingRabbiRaw?.['_creatorTokenHash'];
          if (!hashToKeep && typeof rawExisting === 'string' && rawExisting.trim().length > 0) {
            hashToKeep = rawExisting.trim();
            this.creatorTokenHashes.set(roomId, hashToKeep);
          }
        } catch {
          // Proceed best-effort if pre-read fails; caller may still have explicit creatorTokenHash
        }
      }
      const baseRabbi =
        patch.rabbiState !== undefined
          ? { ...patch.rabbiState }
          : Object.fromEntries(
              Object.entries(existingRabbiRaw ?? {}).filter(
                ([k]) => k !== '_creatorTokenHash' && k !== '_researchSession'
              )
            );
      const researchToKeep =
        patch.researchSession !== undefined
          ? patch.researchSession
          : existingRabbiRaw?.['_researchSession'];
      body['rabbi_state'] = {
        ...baseRabbi,
        ...(hashToKeep ? { _creatorTokenHash: hashToKeep } : {}),
        ...(researchToKeep ? { _researchSession: researchToKeep } : {}),
      };
    }
    if (patch.expiresAt !== undefined) body['expires_at'] = patch.expiresAt;
    if (patch.closedAt !== undefined) body['closed_at'] = patch.closedAt;

    await this.request(`chavruta_rooms?id=eq.${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    });
  }

  async addParticipant(
    participant: PersistedParticipantRecord,
    roomExpiresAt: number
  ): Promise<void> {
    await this.insertParticipantRow(participant);
    await this.updateRoom(participant.roomId, {
      updatedAt: participant.joinedAt,
      expiresAt: roomExpiresAt,
    });
  }

  async updateParticipant(
    roomId: string,
    participantId: string,
    patch: ParticipantPatch
  ): Promise<void> {
    const body: Record<string, unknown> = {};
    if (patch.role !== undefined) body['role'] = patch.role;
    if (patch.muted !== undefined) body['muted'] = patch.muted;
    if (patch.videoOn !== undefined) body['video_on'] = patch.videoOn;
    if (patch.screenSharing !== undefined) body['screen_sharing'] = patch.screenSharing;
    if (patch.handRaisedAt !== undefined) body['hand_raised_at'] = patch.handRaisedAt;
    if (patch.isSpotlight !== undefined) body['is_spotlight'] = patch.isSpotlight;
    if (patch.hasRabbiFloor !== undefined) body['has_rabbi_floor'] = patch.hasRabbiFloor;
    if (patch.connected !== undefined) body['connected'] = patch.connected;
    if (patch.lastSeenAt !== undefined) body['last_seen_at'] = patch.lastSeenAt;
    if (Object.keys(body).length === 0) return;

    await this.request(
      `chavruta_room_participants?id=eq.${encodeURIComponent(
        participantId
      )}&room_id=eq.${encodeURIComponent(roomId)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(body),
      }
    );
  }

  async removeParticipant(roomId: string, participantId: string): Promise<void> {
    await this.request(
      `chavruta_room_participants?id=eq.${encodeURIComponent(
        participantId
      )}&room_id=eq.${encodeURIComponent(roomId)}`,
      {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      }
    );
  }

  async deleteRoom(roomId: string): Promise<void> {
    this.creatorTokenHashes.delete(roomId);
    await this.request(`chavruta_rooms?id=eq.${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }

  async deleteAllRooms(): Promise<{ deletedCount: number; roomIds: string[] }> {
    const deletedIds: string[] = [];
    const seen = new Set<string>();
    const MAX_BATCHES = 20;
    for (let batchIdx = 0; batchIdx < MAX_BATCHES; batchIdx += 1) {
      const res = await this.request('chavruta_rooms?select=id&limit=100');
      const rows = (await res.json()) as Array<{ id?: unknown }>;
      const batchIds = rows
        .map((r) => (typeof r?.id === 'string' ? r.id.trim() : ''))
        .filter((id) => id.length > 0 && !seen.has(id));
      if (batchIds.length === 0) break;
      for (const id of batchIds) {
        seen.add(id);
      }
      for (let i = 0; i < batchIds.length; i += 50) {
        const chunk = batchIds.slice(i, i + 50);
        const encodedList = chunk.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
        await this.request(
          `chavruta_room_participants?room_id=in.(${encodeURIComponent(encodedList)})`,
          {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' },
          }
        );
        await this.request(
          `chavruta_rooms?id=in.(${encodeURIComponent(encodedList)})`,
          {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' },
          }
        );
        for (const id of chunk) {
          this.creatorTokenHashes.delete(id);
          deletedIds.push(id);
        }
      }
      if (rows.length < 100) break;
    }
    return { deletedCount: deletedIds.length, roomIds: deletedIds };
  }
}

const GLOBAL_STORE_KEY = '__chavrutaRoomStoreInstance__';
const GLOBAL_STORE_SIG_KEY = '__chavrutaRoomStoreSignature__';

export function resolveChavrutaRoomStore(overrideEnv?: unknown): ChavrutaRoomStore {
  assertServerOnlyRoomStore();
  const supabaseUrl = normalizeSupabaseUrl(readChavrutaEnv('SUPABASE_URL', overrideEnv));
  const serviceRoleKey = normalizeSupabaseServiceKey(
    readChavrutaEnv('SUPABASE_SERVICE_ROLE_KEY', overrideEnv)
  );
  const g = globalThis as Record<string, unknown>;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new RoomStoreError(
      'room_store_unavailable',
      'Chavruta room storage requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
      503
    );
  }

  const keyDigest = hashParticipantToken(serviceRoleKey);
  const signature = `supabase:${supabaseUrl}:${keyDigest}`;
  if (g[GLOBAL_STORE_KEY] && g[GLOBAL_STORE_SIG_KEY] === signature) {
    return g[GLOBAL_STORE_KEY] as ChavrutaRoomStore;
  }
  const store = new SupabaseRoomStore({ supabaseUrl, serviceRoleKey });
  g[GLOBAL_STORE_KEY] = store;
  g[GLOBAL_STORE_SIG_KEY] = signature;
  return store;
}

export function resolveRoomRelayHttpOrigin(overrideEnv?: unknown): string | null {
  const explicitHttp = readChavrutaEnv('CHAVRUTA_ROOM_HTTP_RELAY_URL', overrideEnv);
  if (explicitHttp) {
    try {
      const parsed = new URL(explicitHttp);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      return null;
    }
  }
  // If Supabase is configured, HTTP room API routes read/write Supabase directly.
  if (
    readChavrutaEnv('SUPABASE_URL', overrideEnv) &&
    readChavrutaEnv('SUPABASE_SERVICE_ROLE_KEY', overrideEnv)
  ) {
    return null;
  }
  const wsRelay = readChavrutaEnv('CHAVRUTA_ROOM_WS_RELAY_URL', overrideEnv);
  if (!wsRelay) return null;
  try {
    const parsed = new URL(wsRelay);
    if (parsed.protocol === 'wss:') return `https://${parsed.host}`;
    if (parsed.protocol === 'ws:') return `http://${parsed.host}`;
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin;
  } catch {
    return null;
  }
  return null;
}

export async function tryProxyRoomApiToRelay(
  request: Request,
  apiPath: '/api/talmud/rooms' | '/api/talmud/rooms-join' | '/api/chavruta/livekit-token',
  overrideEnv?: unknown
): Promise<Response | null> {
  if (request.headers.get('x-chavruta-relay-hop') === '1') return null;
  const relayOrigin = resolveRoomRelayHttpOrigin(overrideEnv);
  if (!relayOrigin) return null;
  try {
    const reqUrl = new URL(request.url);
    if (reqUrl.origin.toLowerCase() === relayOrigin.toLowerCase()) {
      return null;
    }
    const targetUrl = `${relayOrigin}${apiPath}${reqUrl.search}`;
    const headers = new Headers();
    const ct = request.headers.get('content-type');
    if (ct) headers.set('content-type', ct);
    headers.set('accept', 'application/json');
    headers.set('x-chavruta-relay-hop', '1');
    const origin = request.headers.get('origin');
    if (origin) headers.set('origin', origin);
    const authHeader = request.headers.get('authorization');
    if (authHeader) headers.set('authorization', authHeader);

    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      ...(request.method !== 'GET' && request.method !== 'HEAD'
        ? { body: await request.arrayBuffer() }
        : {}),
    });

    const respHeaders = new Headers();
    respHeaders.set(
      'content-type',
      upstream.headers.get('content-type') || 'application/json; charset=utf-8'
    );
    respHeaders.set('cache-control', 'no-store');
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    const safeMsg = err instanceof Error ? err.message : 'unknown';
    console.error('[chavruta-room-store] Relay HTTP proxy error:', safeMsg);
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'room_store_unavailable',
        message: 'Could not reach the configured Chavruta room relay server.',
      }),
      {
        status: 502,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      }
    );
  }
}
