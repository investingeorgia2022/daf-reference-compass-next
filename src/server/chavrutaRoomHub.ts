import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import {
  attachChavrutaLiveBridge,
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
  extractInviteCodeFromInput,
  getRabbiLiveKitIdentity,
  normalizeInviteCode,
  sanitizeChatText,
  sanitizeDisplayName,
  sanitizeRoomTitle,
  type CreateRoomPayload,
  type JoinRoomMediaInfo,
  type JoinRoomResponse,
  type RoomAdminSummary,
  type RoomChatMessage,
  type RoomClientEvent,
  type RoomErrorCode,
  type RoomParticipant,
  type RoomPublicSummary,
  type RoomRabbiState,
  type RoomRabbiStatus,
  type RoomRole,
  type RoomServerEvent,
  type RoomSettings,
  type RoomSnapshot,
  type RoomVisibility,
  type SyncedDafState,
} from '../features/chavruta/roomTypes';
import {
  normalizeChavrutaLang,
  type ChavrutaLang,
} from '../features/chavruta/chavrutaPrompt';
import {
  RABBI_STATES,
  normalizeChavrutaStudyLevel,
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
  resolveChavrutaRoomStore,
  type ChavrutaRoomStore,
  type PersistedParticipantRecord,
  type PersistedRoomRecord,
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

const ALLOWED_RABBI_STATES = new Set<string>(RABBI_STATES);
const MAX_CHAT_HISTORY = 120;
const MAX_AUDIO_CHUNK_LEN = 1_000_000;
const MAX_SNAPSHOT_LEN = 1_500_000;
const MAX_RTC_SDP_LEN = 128_000;
const MAX_RTC_CANDIDATE_LEN = 8_000;
const MAX_CLIENT_MSG_BYTES = 2 * 1024 * 1024;
const MAX_ROOMS = 100;
const STALE_DISCONNECTED_PARTICIPANT_MS = 60_000;

export interface RoomSocketAdapter {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(handler: (raw: string) => void): void;
  onClose(handler: () => void): void;
}

interface InternalParticipantRecord extends RoomParticipant {
  tokenHash: string;
  socket: RoomSocketAdapter | null;
  connected: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

interface InternalRabbiHandle {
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
  retryTimer: ReturnType<typeof setTimeout> | null;
}

interface InternalRoom {
  id: string;
  title: string;
  visibility: RoomVisibility;
  inviteCode: string;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  hostId: string;
  settings: RoomSettings;
  syncedDaf: SyncedDafState;
  participants: Map<string, InternalParticipantRecord>;
  chat: RoomChatMessage[];
  chatIdSet: Set<string>;
  attachedContexts: AttachedContextSource[];
  activeVisual: VisualArtifact | null;
  rabbiState: RoomRabbiState;
  rabbiHandle: InternalRabbiHandle | null;
  researchSession?: ChavrutaResearchSession | undefined;
  researchQueue?: Promise<void> | undefined;
  inFlightResearchIds?: Set<string> | undefined;
  creatorTokenHash?: string | undefined;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  closedAt: number | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  lastStoreSyncAt?: number;
}

function generateId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
    if (i === 3) out += '-';
  }
  return out;
}

function generateToken(): string {
  return randomBytes(24).toString('base64url');
}

function tokensEqual(storedHash: string, candidateToken: string): boolean {
  const candidateHash = hashParticipantToken(candidateToken);
  const bufA = Buffer.from(storedHash, 'utf8');
  const bufB = Buffer.from(candidateHash, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function toPersistedRoom(room: InternalRoom): PersistedRoomRecord {
  return {
    id: room.id,
    inviteCode: room.inviteCode,
    title: room.title,
    visibility: room.visibility,
    lang: room.lang,
    studyLevel: room.studyLevel,
    hostId: room.hostId,
    settings: { ...room.settings },
    syncedDaf: { ...room.syncedDaf },
    chat: room.chat.slice(-MAX_CHAT_HISTORY).map((m) => ({ ...m })),
    rabbiState: { ...room.rabbiState },
    ...(room.researchSession ? { researchSession: room.researchSession } : {}),
    ...(room.creatorTokenHash ? { creatorTokenHash: room.creatorTokenHash } : {}),
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    expiresAt: room.expiresAt,
    closedAt: room.closedAt,
  };
}

function toPersistedParticipant(
  roomId: string,
  p: InternalParticipantRecord,
  lastSeenAt: number
): PersistedParticipantRecord {
  return {
    id: p.id,
    roomId,
    name: p.name,
    role: p.role,
    muted: p.muted,
    videoOn: p.videoOn,
    screenSharing: Boolean(p.screenSharing),
    handRaisedAt: p.handRaisedAt,
    isSpotlight: p.isSpotlight,
    hasRabbiFloor: p.hasRabbiFloor,
    tokenHash: p.tokenHash,
    connected: p.connected,
    joinedAt: p.joinedAt,
    lastSeenAt,
  };
}

function isRoomExpired(
  room: Pick<PersistedRoomRecord, 'expiresAt' | 'closedAt'>,
  now: number
): boolean {
  return room.closedAt !== null || room.expiresAt <= now;
}

export function normalizeLiveKitUrl(raw: string): string {
  const unquoted = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return unquoted.replace(/\/+$/, '');
}

export function isLiveKitConfigured(overrideEnv?: unknown): boolean {
  return Boolean(
    normalizeLiveKitUrl(readChavrutaEnv('LIVEKIT_URL', overrideEnv)) &&
      readChavrutaEnv('LIVEKIT_API_KEY', overrideEnv) &&
      readChavrutaEnv('LIVEKIT_API_SECRET', overrideEnv)
  );
}

export function getLiveKitRoomName(roomId: string): string {
  return `chavruta-${roomId.trim().toLowerCase()}`;
}

export async function mintLiveKitToken(params: {
  roomId: string;
  participantId: string;
  participantName: string;
  role: RoomRole;
  joinedAt?: number;
  allowParticipantPublish?: boolean;
  env?: unknown;
}): Promise<JoinRoomMediaInfo> {
  const url = normalizeLiveKitUrl(readChavrutaEnv('LIVEKIT_URL', params.env));
  const apiKey = readChavrutaEnv('LIVEKIT_API_KEY', params.env);
  const apiSecret = readChavrutaEnv('LIVEKIT_API_SECRET', params.env);
  if (!url || !apiKey || !apiSecret) {
    return { configured: false };
  }
  try {
    const lkRoom = getLiveKitRoomName(params.roomId);
    const isMod = params.role === 'host' || params.role === 'cohost';
    const canPublish = isMod || params.allowParticipantPublish !== false;
    const safeMetadata = JSON.stringify({
      role: params.role,
      joinedAt: typeof params.joinedAt === 'number' && Number.isFinite(params.joinedAt)
        ? params.joinedAt
        : Date.now(),
    });
    const at = new AccessToken(apiKey, apiSecret, {
      identity: params.participantId,
      name: params.participantName,
      metadata: safeMetadata,
      ttl: '1h',
    });
    at.addGrant({
      room: lkRoom,
      roomJoin: true,
      canPublish,
      canSubscribe: true,
      canPublishData: false,
      roomAdmin: isMod,
    });
    const token = await at.toJwt();
    let urlHost = 'invalid';
    try {
      urlHost = new URL(url).host;
    } catch {
      urlHost = 'invalid';
    }
    console.info(
      `[chavruta-lk-server] token_minted ${JSON.stringify({
        room: lkRoom,
        participantId: params.participantId,
        role: params.role,
        canPublish,
        canSubscribe: true,
        roomAdmin: isMod,
        urlHost,
      })}`
    );
    return { configured: true, url, token };
  } catch (err) {
    console.error(
      '[chavruta-room-hub] Failed to mint LiveKit token:',
      err instanceof Error ? err.message : 'unknown'
    );
    return { configured: false };
  }
}

function toPublicParticipant(p: InternalParticipantRecord): RoomParticipant {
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

function toPublicSummaryFromPersisted(
  room: PersistedRoomRecord,
  participants: PersistedParticipantRecord[]
): RoomPublicSummary {
  const host = participants.find((p) => p.id === room.hostId) ?? participants[0];
  return {
    id: room.id,
    title: room.title,
    hostName: host?.name ?? 'Host',
    participantCount: participants.length,
    maxParticipants: CHAVRUTA_ROOM_MAX_PARTICIPANTS,
    lang: room.lang,
    studyLevel: room.studyLevel,
    visibility: room.visibility,
    isLocked: room.settings.isLocked,
    dafLabel: room.syncedDaf.folioLabel,
    hasRabbiActive:
      room.rabbiState.status === 'connected' ||
      room.rabbiState.status === 'connecting',
    createdAt: room.createdAt,
  };
}

function toPublicSummary(room: InternalRoom): RoomPublicSummary {
  const host = room.participants.get(room.hostId);
  return {
    id: room.id,
    title: room.title,
    hostName: host?.name ?? 'Host',
    participantCount: room.participants.size,
    maxParticipants: CHAVRUTA_ROOM_MAX_PARTICIPANTS,
    lang: room.lang,
    studyLevel: room.studyLevel,
    visibility: room.visibility,
    isLocked: room.settings.isLocked,
    dafLabel: room.syncedDaf.folioLabel,
    hasRabbiActive:
      room.rabbiState.status === 'connected' ||
      room.rabbiState.status === 'connecting',
    createdAt: room.createdAt,
  };
}

function toSnapshot(room: InternalRoom): RoomSnapshot {
  return {
    id: room.id,
    title: room.title,
    visibility: room.visibility,
    inviteCode: room.inviteCode,
    maxParticipants: CHAVRUTA_ROOM_MAX_PARTICIPANTS,
    lang: room.lang,
    studyLevel: room.studyLevel,
    hostId: room.hostId,
    settings: { ...room.settings },
    syncedDaf: { ...room.syncedDaf },
    participants: Array.from(room.participants.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(toPublicParticipant),
    chat: room.chat.slice(-MAX_CHAT_HISTORY),
    rabbi: { ...room.rabbiState },
    attachedContexts: room.attachedContexts.slice(0, CHAVRUTA_MAX_CONTEXT_SOURCES),
    activeVisual: room.activeVisual,
    ...(room.researchSession ? { researchSession: room.researchSession } : {}),
    livekitConfigured: isLiveKitConfigured(),
    createdAt: room.createdAt,
  };
}

function sendJson(socket: RoomSocketAdapter | null, event: RoomServerEvent): void {
  if (!socket) return;
  try {
    socket.send(JSON.stringify(event));
  } catch {
    // Ignore closed sockets
  }
}

function broadcast(room: InternalRoom, event: RoomServerEvent, excludeId?: string): void {
  const encoded = JSON.stringify(event);
  for (const p of room.participants.values()) {
    if (excludeId && p.id === excludeId) continue;
    if (!p.socket) continue;
    try {
      p.socket.send(encoded);
    } catch {
      // Ignore closed sockets
    }
  }
}

function pushChatMessage(room: InternalRoom, message: RoomChatMessage): boolean {
  if (room.chatIdSet.has(message.id)) return false;
  room.chatIdSet.add(message.id);
  room.chat.push(message);
  if (room.chat.length > MAX_CHAT_HISTORY) {
    const removed = room.chat.shift();
    if (removed) room.chatIdSet.delete(removed.id);
  }
  broadcast(room, { type: 'chat:message', message });
  return true;
}

function isModerator(p: InternalParticipantRecord): boolean {
  return p.role === 'host' || p.role === 'cohost';
}

function parseClientEvent(raw: string): RoomClientEvent | null {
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
      const id = typeof obj['id'] === 'string' ? obj['id'].slice(0, 80) : '';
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
      const id = typeof obj['id'] === 'string' ? obj['id'].slice(0, 80) : '';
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

export type RoomHubFailure = {
  ok: false;
  status: number;
  code: RoomErrorCode;
  message: string;
};

export interface ChavrutaRoomHubOptions {
  store?: ChavrutaRoomStore;
  roomTtlMs?: number;
  emptyRoomTtlMs?: number;
  now?: () => number;
  researchEngineDeps?: EngineExecutionDeps;
}

class ChavrutaRoomHub {
  private rooms = new Map<string, InternalRoom>();
  private inviteIndex = new Map<string, string>();
  private readonly explicitStore: ChavrutaRoomStore | undefined;
  private readonly roomTtlMs: number;
  private readonly emptyRoomTtlMs: number;
  private readonly nowFn: () => number;
  private readonly researchEngineDeps: EngineExecutionDeps | undefined;

  constructor(options: ChavrutaRoomHubOptions = {}) {
    this.explicitStore = options.store;
    this.roomTtlMs = options.roomTtlMs ?? CHAVRUTA_ROOM_DEFAULT_TTL_MS;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? CHAVRUTA_ROOM_EMPTY_TTL_MS;
    this.nowFn = options.now ?? (() => Date.now());
    this.researchEngineDeps = options.researchEngineDeps;
  }

  private getStore(env?: unknown): ChavrutaRoomStore {
    return this.explicitStore ?? resolveChavrutaRoomStore(env);
  }

  private persistInBackground(task: Promise<unknown>, context: string): void {
    void task.catch((err) => {
      console.error(
        `[chavruta-room-hub] Persist failed (${context}):`,
        err instanceof Error ? err.message : 'unknown'
      );
    });
  }

  private hydrateRoom(bundle: PersistedRoomWithParticipants): InternalRoom {
    const existing = this.rooms.get(bundle.room.id);
    if (existing) {
      // Sync metadata from store while keeping active live sockets untouched
      existing.hostId = bundle.room.hostId;
      existing.settings = { ...bundle.room.settings };
      existing.syncedDaf = { ...bundle.room.syncedDaf };
      existing.creatorTokenHash = existing.creatorTokenHash ?? bundle.room.creatorTokenHash;
      const localRs = sanitizeResearchSession(existing.researchSession);
      const persistedRs = sanitizeResearchSession(bundle.room.researchSession);
      const mergedRs =
        localRs && persistedRs
          ? localRs.version > persistedRs.version ||
            (localRs.version === persistedRs.version && localRs.updatedAt >= persistedRs.updatedAt)
            ? localRs
            : persistedRs
          : localRs ?? persistedRs;
      if (mergedRs) {
        existing.researchSession = mergedRs;
      }
      existing.updatedAt = Math.max(existing.updatedAt, bundle.room.updatedAt);
      existing.expiresAt = Math.max(existing.expiresAt, bundle.room.expiresAt);
      existing.closedAt = bundle.room.closedAt;
      const now = this.nowFn();
      for (const p of bundle.participants) {
        const lastSeen = p.lastSeenAt || p.joinedAt || now;
        const maxAge = p.connected
          ? STALE_DISCONNECTED_PARTICIPANT_MS * 2
          : STALE_DISCONNECTED_PARTICIPANT_MS;
        if (now - lastSeen > maxAge) {
          continue;
        }
        const cur = existing.participants.get(p.id);
        if (!cur) {
          existing.participants.set(p.id, {
            id: p.id,
            name: p.name,
            role: p.role,
            muted: p.muted,
            videoOn: p.videoOn,
            screenSharing: p.screenSharing,
            handRaisedAt: p.handRaisedAt,
            isSpotlight: p.isSpotlight,
            hasRabbiFloor: p.hasRabbiFloor,
            joinedAt: p.joinedAt,
            lastSeenAt: lastSeen,
            tokenHash: p.tokenHash,
            socket: null,
            connected: p.connected,
          });
        } else if (!cur.socket) {
          cur.lastSeenAt = Math.max(cur.lastSeenAt || 0, lastSeen);
        }
      }
      this.inviteIndex.set(existing.inviteCode.toUpperCase(), existing.id);
      return existing;
    }

    const participants = new Map<string, InternalParticipantRecord>();
    const now = this.nowFn();
    for (const p of bundle.participants) {
      const lastSeen = p.lastSeenAt || p.joinedAt || now;
      const maxAge = p.connected
        ? STALE_DISCONNECTED_PARTICIPANT_MS * 2
        : STALE_DISCONNECTED_PARTICIPANT_MS;
      if (now - lastSeen > maxAge) {
        continue;
      }
      participants.set(p.id, {
        id: p.id,
        name: p.name,
        role: p.role,
        muted: p.muted,
        videoOn: p.videoOn,
        screenSharing: p.screenSharing,
        handRaisedAt: p.handRaisedAt,
        isSpotlight: p.isSpotlight,
        hasRabbiFloor: p.hasRabbiFloor,
        joinedAt: p.joinedAt,
        lastSeenAt: lastSeen,
        tokenHash: p.tokenHash,
        socket: null,
        connected: false,
      });
    }

    const chat = bundle.room.chat.slice(-MAX_CHAT_HISTORY).map((m) => ({ ...m }));
    const room: InternalRoom = {
      id: bundle.room.id,
      title: bundle.room.title,
      visibility: bundle.room.visibility,
      inviteCode: bundle.room.inviteCode.toUpperCase(),
      lang: bundle.room.lang,
      studyLevel: bundle.room.studyLevel,
      hostId: bundle.room.hostId,
      settings: { ...bundle.room.settings },
      syncedDaf: { ...bundle.room.syncedDaf },
      participants,
      chat,
      chatIdSet: new Set(chat.map((m) => m.id)),
      attachedContexts: [],
      activeVisual: null,
      rabbiState: {
        status: bundle.room.rabbiState?.status ?? 'disconnected',
        expression: bundle.room.rabbiState?.expression ?? 'listening',
        errorMessage: bundle.room.rabbiState?.errorMessage ?? null,
        errorCode: bundle.room.rabbiState?.errorCode ?? null,
        floorParticipantId: bundle.room.rabbiState?.floorParticipantId ?? null,
        floorParticipantName: bundle.room.rabbiState?.floorParticipantName ?? null,
        syncedRefLabel: bundle.room.rabbiState?.syncedRefLabel ?? null,
      },
      rabbiHandle: null,
      ...(bundle.room.researchSession
        ? { researchSession: sanitizeResearchSession(bundle.room.researchSession) }
        : {}),
      ...(bundle.room.creatorTokenHash ? { creatorTokenHash: bundle.room.creatorTokenHash } : {}),
      createdAt: bundle.room.createdAt,
      updatedAt: bundle.room.updatedAt,
      expiresAt: bundle.room.expiresAt,
      closedAt: bundle.room.closedAt,
      cleanupTimer: null,
    };

    this.rooms.set(room.id, room);
    this.inviteIndex.set(room.inviteCode, room.id);
    return room;
  }

  private async lookupPersistedRoom(
    roomIdOrCode: string,
    env?: unknown
  ): Promise<PersistedRoomWithParticipants | null> {
    const store = this.getStore(env);
    const trimmed = roomIdOrCode.trim();
    if (!trimmed) return null;

    if (/^rm_[a-f0-9]{6,32}$/i.test(trimmed)) {
      const byId = await store.getRoomById(trimmed.toLowerCase());
      if (byId) return byId;
    }

    const extracted = extractInviteCodeFromInput(trimmed);
    if (extracted && /^rm_[a-f0-9]{6,32}$/i.test(extracted)) {
      const byExtractedId = await store.getRoomById(extracted);
      if (byExtractedId) return byExtractedId;
    }

    const canonicalCode = extracted || normalizeInviteCode(trimmed);
    if (canonicalCode) {
      const byCode = await store.getRoomByInviteCode(canonicalCode);
      if (byCode) return byCode;
    }

    // Last resort exact ID lookup only for safe ID-shaped inputs
    if (/^[a-zA-Z0-9_-]{3,64}$/.test(trimmed)) {
      return store.getRoomById(trimmed);
    }
    return null;
  }

  listPublicRooms(): RoomPublicSummary[] {
    const now = this.nowFn();
    const out: RoomPublicSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.visibility === 'public' && !isRoomExpired(room, now)) {
        out.push(toPublicSummary(room));
      }
    }
    return out.sort((a, b) => b.participantCount - a.participantCount || b.createdAt - a.createdAt);
  }

  async listPublicRoomsAsync(env?: unknown): Promise<RoomPublicSummary[]> {
    const now = this.nowFn();
    const persisted = await this.getStore(env).listPublicRooms(now);
    const out: RoomPublicSummary[] = [];
    for (const bundle of persisted) {
      const activePersisted = bundle.participants.filter((p) => {
        const lastSeen = p.lastSeenAt || p.joinedAt || now;
        const maxAge = p.connected
          ? STALE_DISCONNECTED_PARTICIPANT_MS * 2
          : STALE_DISCONNECTED_PARTICIPANT_MS;
        return now - lastSeen <= maxAge;
      });
      const local = this.rooms.get(bundle.room.id);
      if (local && !isRoomExpired(local, now)) {
        out.push({
          ...toPublicSummary(local),
          participantCount: Math.max(local.participants.size, activePersisted.length),
        });
      } else {
        out.push(toPublicSummaryFromPersisted(bundle.room, activePersisted));
      }
    }
    return out.sort((a, b) => b.participantCount - a.participantCount || b.createdAt - a.createdAt);
  }

  getRoomByIdOrCode(roomIdOrCode: string): InternalRoom | undefined {
    const trimmed = roomIdOrCode.trim();
    const direct = this.rooms.get(trimmed) ?? this.rooms.get(trimmed.toLowerCase());
    if (direct) return direct;
    const code = extractInviteCodeFromInput(trimmed) || normalizeInviteCode(trimmed);
    if (code && this.rooms.has(code)) return this.rooms.get(code);
    const mappedId = code ? this.inviteIndex.get(code) : undefined;
    return mappedId ? this.rooms.get(mappedId) : undefined;
  }

  async createRoom(
    payload: CreateRoomPayload,
    _apiKeyOverride?: string | null,
    env?: unknown
  ): Promise<{ ok: true; data: JoinRoomResponse } | RoomHubFailure> {
    if (this.rooms.size >= MAX_ROOMS) {
      return {
        ok: false,
        status: 429,
        code: 'room_full',
        message: 'Maximum active rooms reached. Try joining an existing room.',
      };
    }

    const title = sanitizeRoomTitle(payload.title);
    const displayName = sanitizeDisplayName(payload.displayName);
    if (!title) {
      return { ok: false, status: 400, code: 'invalid_request', message: 'Room title is required.' };
    }
    if (!displayName) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'Your display name is required.',
      };
    }

    const roomId = generateId('rm');
    let inviteCode = generateInviteCode();
    let store: ChavrutaRoomStore;
    try {
      store = this.getStore(env);
      for (let attempts = 0; attempts < 5; attempts++) {
        if (this.inviteIndex.has(inviteCode)) {
          inviteCode = generateInviteCode();
          continue;
        }
        const collision = await store.getRoomByInviteCode(inviteCode);
        if (!collision) break;
        inviteCode = generateInviteCode();
      }
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    const hostId = generateId('pt');
    const hostToken = generateToken();
    const hostTokenHash = hashParticipantToken(hostToken);
    const now = this.nowFn();
    const expiresAt = now + this.roomTtlMs;
    const lang = normalizeChavrutaLang(payload.lang);
    const studyLevel: ChavrutaStudyLevel = normalizeChavrutaStudyLevel(payload.studyLevel);
    const visibility: RoomVisibility = payload.visibility === 'private' ? 'private' : 'public';

    const hostRecord: InternalParticipantRecord = {
      id: hostId,
      name: displayName,
      role: 'host',
      muted: true,
      videoOn: false,
      screenSharing: false,
      handRaisedAt: null,
      isSpotlight: false,
      hasRabbiFloor: true,
      joinedAt: now,
      lastSeenAt: now,
      tokenHash: hostTokenHash,
      socket: null,
      connected: false,
    };

    const room: InternalRoom = {
      id: roomId,
      title,
      visibility,
      inviteCode,
      lang,
      studyLevel,
      hostId,
      settings: {
        allowSelfUnmute: payload.allowSelfUnmute !== false,
        allowParticipantAskRabbi: payload.allowParticipantAskRabbi !== false,
        allowParticipantScreenShare: payload.allowParticipantScreenShare !== false,
        isLocked: false,
      },
      syncedDaf: {
        tractateId: (payload.initialDaf?.tractateId || 'berakhot').slice(0, 80),
        dafId: (payload.initialDaf?.dafId || '2a').slice(0, 40),
        folioLabel: sanitizeRoomTitle(payload.initialDaf?.folioLabel) || 'Berakhot 2a',
        updatedAt: now,
        updatedByName: displayName,
      },
      participants: new Map([[hostId, hostRecord]]),
      chat: [
        {
          id: generateId('msg'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${displayName} შექმნა ოთახი „${title}“`,
          timestamp: now,
        },
      ],
      chatIdSet: new Set(),
      attachedContexts: [],
      activeVisual: null,
      rabbiState: {
        status: 'disconnected',
        expression: 'listening',
        errorMessage: null,
        errorCode: null,
        floorParticipantId: hostId,
        floorParticipantName: displayName,
        syncedRefLabel: null,
      },
      rabbiHandle: null,
      creatorTokenHash: hostTokenHash,
      createdAt: now,
      updatedAt: now,
      expiresAt,
      closedAt: null,
      cleanupTimer: null,
    };

    room.chatIdSet.add(room.chat[0]!.id);

    try {
      await store.createRoom(
        toPersistedRoom(room),
        toPersistedParticipant(roomId, hostRecord, now)
      );
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      console.error(
        '[chavruta-room-hub] Failed to persist new room:',
        err instanceof Error ? err.message : 'unknown'
      );
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Failed to persist new room. Please check database configuration and try again.',
      };
    }

    this.rooms.set(roomId, room);
    this.inviteIndex.set(inviteCode, roomId);
    this.scheduleCleanupIfEmpty(room);

    const media: JoinRoomMediaInfo = { configured: isLiveKitConfigured(env) };

    return {
      ok: true,
      data: {
        ok: true,
        room: toPublicSummary(room),
        inviteCode,
        participantId: hostId,
        participantToken: hostToken,
        role: 'host',
        media,
      },
    };
  }

  async joinRoom(params: {
    roomIdOrCode: string;
    displayName: string;
    reclaimToken?: string;
    resumeParticipantId?: string;
    resumeToken?: string;
    isAppAdmin?: boolean;
    env?: unknown;
  }): Promise<{ ok: true; data: JoinRoomResponse } | RoomHubFailure> {
    const displayName = sanitizeDisplayName(params.displayName);
    if (!displayName) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'Display name is required.',
      };
    }

    let store: ChavrutaRoomStore;
    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      store = this.getStore(params.env);
      persisted = await this.lookupPersistedRoom(params.roomIdOrCode, params.env);
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    if (!persisted) {
      return {
        ok: false,
        status: 404,
        code: 'room_not_found',
        message:
          'No active room matches this invite code. Double-check the code or ask the host for the latest invite link.',
      };
    }

    const now = this.nowFn();
    if (isRoomExpired(persisted.room, now)) {
      return {
        ok: false,
        status: 410,
        code: 'room_expired',
        message:
          'This room has expired or been closed due to inactivity. Ask the host to share a new link or create a new room.',
      };
    }

    const room = this.hydrateRoom(persisted);
    const candidateReclaim = typeof params.reclaimToken === 'string' ? params.reclaimToken.trim() : '';
    const isReclaimingCreator =
      candidateReclaim.length > 0 &&
      Boolean(room.creatorTokenHash) &&
      tokensEqual(room.creatorTokenHash!, candidateReclaim);

    const candidateResumeId =
      typeof params.resumeParticipantId === 'string' ? params.resumeParticipantId.trim() : '';
    const candidateResumeToken =
      typeof params.resumeToken === 'string' ? params.resumeToken.trim() : '';
    const resumedPersisted =
      candidateResumeId && candidateResumeToken
        ? persisted.participants.find(
            (p) => p.id === candidateResumeId && tokensEqual(p.tokenHash, candidateResumeToken)
          ) ?? null
        : null;

    if (room.settings.isLocked && !isReclaimingCreator && !resumedPersisted) {
      return {
        ok: false,
        status: 403,
        code: 'room_locked',
        message: 'This room is currently locked by the host.',
      };
    }

    // Prune stale ghost rows and disconnected duplicates across ALL persisted rows
    // (including ones skipped during hydrateRoom) BEFORE checking capacity or assigning roles.
    const normalizedDisplayName = displayName.trim().toLowerCase();
    const staleIdSet = new Set<string>();
    for (const existing of persisted.participants) {
      if (resumedPersisted && existing.id === resumedPersisted.id) continue;
      const liveRecord = room.participants.get(existing.id);
      if (liveRecord?.socket) continue;
      const lastSeen = Math.max(liveRecord?.lastSeenAt ?? 0, existing.lastSeenAt || existing.joinedAt);
      const age = now - lastSeen;
      const isDisconnected = !existing.connected && !liveRecord?.connected;
      const sameName = existing.name.trim().toLowerCase() === normalizedDisplayName;
      const isStale = isDisconnected
        ? age > STALE_DISCONNECTED_PARTICIPANT_MS
        : age > STALE_DISCONNECTED_PARTICIPANT_MS * 2;
      const isDeadReclaimedHost = isReclaimingCreator && existing.role === 'host' && sameName;
      if (isStale || (isDisconnected && sameName) || isDeadReclaimedHost) {
        staleIdSet.add(existing.id);
      }
    }
    for (const existing of room.participants.values()) {
      if (resumedPersisted && existing.id === resumedPersisted.id) continue;
      if (existing.socket) continue;
      const age = now - (existing.lastSeenAt || existing.joinedAt);
      const isDisconnected = !existing.connected;
      const sameName = existing.name.trim().toLowerCase() === normalizedDisplayName;
      const isStale = isDisconnected
        ? age > STALE_DISCONNECTED_PARTICIPANT_MS
        : age > STALE_DISCONNECTED_PARTICIPANT_MS * 2;
      const isDeadReclaimedHost = isReclaimingCreator && existing.role === 'host' && sameName;
      if (isStale || (isDisconnected && sameName) || isDeadReclaimedHost) {
        staleIdSet.add(existing.id);
      }
    }
    for (const staleId of staleIdSet) {
      room.participants.delete(staleId);
      broadcast(room, { type: 'participant:left', participantId: staleId });
      await store.removeParticipant(room.id, staleId).catch(() => undefined);
    }

    const nextExpiresAt = now + this.roomTtlMs;

    // Device-saved identity resume: reuse existing participantId + token instead of duplicating.
    if (resumedPersisted) {
      const hasRemainingOtherHost = Array.from(room.participants.values()).some(
        (p) => p.id !== resumedPersisted.id && p.role === 'host'
      );
      const assignedRole: RoomRole =
        isReclaimingCreator || resumedPersisted.role === 'host' || !hasRemainingOtherHost
          ? 'host'
          : params.isAppAdmin
            ? 'cohost'
            : resumedPersisted.role;

      const existingLive = room.participants.get(resumedPersisted.id);
      const record: InternalParticipantRecord = existingLive
        ? {
            ...existingLive,
            role: assignedRole,
            lastSeenAt: now,
            connected: Boolean(existingLive.socket),
          }
        : {
            id: resumedPersisted.id,
            name: resumedPersisted.name,
            role: assignedRole,
            muted: resumedPersisted.muted,
            videoOn: resumedPersisted.videoOn,
            screenSharing: false,
            handRaisedAt: resumedPersisted.handRaisedAt,
            isSpotlight: resumedPersisted.isSpotlight,
            hasRabbiFloor:
              resumedPersisted.hasRabbiFloor ||
              (assignedRole === 'host' && !room.rabbiState.floorParticipantId),
            joinedAt: resumedPersisted.joinedAt,
            lastSeenAt: now,
            tokenHash: resumedPersisted.tokenHash,
            socket: null,
            connected: false,
          };

      try {
        await store.updateParticipant(room.id, record.id, {
          role: assignedRole,
          screenSharing: false,
          lastSeenAt: now,
          ...(existingLive?.socket ? {} : { connected: false }),
        });
        if (assignedRole === 'host') {
          for (const existing of room.participants.values()) {
            if (existing.id !== record.id && existing.role === 'host') {
              existing.role = 'cohost';
              broadcast(room, {
                type: 'participant:updated',
                participant: toPublicParticipant(existing),
              });
              await store
                .updateParticipant(room.id, existing.id, { role: 'cohost', lastSeenAt: now })
                .catch(() => undefined);
            }
          }
          await store.updateRoom(room.id, {
            hostId: record.id,
            updatedAt: now,
            expiresAt: nextExpiresAt,
            closedAt: null,
            ...(room.creatorTokenHash ? { creatorTokenHash: room.creatorTokenHash } : {}),
          });
        } else {
          await store.updateRoom(room.id, {
            updatedAt: now,
            expiresAt: nextExpiresAt,
            closedAt: null,
          });
        }
      } catch (err) {
        if (err instanceof RoomStoreError) {
          return { ok: false, status: err.status, code: err.code, message: err.message };
        }
        return {
          ok: false,
          status: 503,
          code: 'room_store_unavailable',
          message: 'Failed to resume room session right now. Please try again.',
        };
      }

      if (assignedRole === 'host') {
        room.hostId = record.id;
      }
      room.participants.set(record.id, record);
      room.updatedAt = now;
      room.expiresAt = nextExpiresAt;
      room.closedAt = null;
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      return {
        ok: true,
        data: {
          ok: true,
          room: toPublicSummary(room),
          inviteCode: room.inviteCode,
          participantId: record.id,
          participantToken: candidateResumeToken,
          role: assignedRole,
          media: { configured: isLiveKitConfigured(params.env) },
        },
      };
    }

    if (room.participants.size >= CHAVRUTA_ROOM_MAX_PARTICIPANTS) {
      return {
        ok: false,
        status: 409,
        code: 'room_full',
        message: `Room is full (${CHAVRUTA_ROOM_MAX_PARTICIPANTS}/${CHAVRUTA_ROOM_MAX_PARTICIPANTS}).`,
      };
    }

    const hasRemainingHost = Array.from(room.participants.values()).some((p) => p.role === 'host');
    const assignedRole: RoomRole =
      isReclaimingCreator || !hasRemainingHost
        ? 'host'
        : params.isAppAdmin
          ? 'cohost'
          : 'participant';
    const participantId = generateId('pt');
    const participantToken = generateToken();
    const participantTokenHash = hashParticipantToken(participantToken);
    const record: InternalParticipantRecord = {
      id: participantId,
      name: displayName,
      role: assignedRole,
      muted: true,
      videoOn: false,
      screenSharing: false,
      handRaisedAt: null,
      isSpotlight: false,
      hasRabbiFloor: (isReclaimingCreator || !hasRemainingHost) && !room.rabbiState.floorParticipantId,
      joinedAt: now,
      lastSeenAt: now,
      tokenHash: participantTokenHash,
      socket: null,
      connected: false,
    };

    try {
      await store.addParticipant(
        toPersistedParticipant(room.id, record, now),
        nextExpiresAt
      );
      if (assignedRole === 'host') {
        for (const existing of room.participants.values()) {
          if (existing.id !== participantId && existing.role === 'host') {
            existing.role = 'cohost';
            broadcast(room, {
              type: 'participant:updated',
              participant: toPublicParticipant(existing),
            });
            await store
              .updateParticipant(room.id, existing.id, { role: 'cohost', lastSeenAt: now })
              .catch(() => undefined);
          }
        }
        await store.updateRoom(room.id, {
          hostId: participantId,
          updatedAt: now,
          ...(room.creatorTokenHash ? { creatorTokenHash: room.creatorTokenHash } : {}),
        });
      }
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      console.error(
        '[chavruta-room-hub] Failed to persist joining participant:',
        err instanceof Error ? err.message : 'unknown'
      );
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Failed to join room right now. Please try again.',
      };
    }

    if (assignedRole === 'host') {
      room.hostId = participantId;
    }
    room.participants.set(participantId, record);
    room.updatedAt = now;
    room.expiresAt = nextExpiresAt;
    room.closedAt = null;
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    const media: JoinRoomMediaInfo = { configured: isLiveKitConfigured(params.env) };

    return {
      ok: true,
      data: {
        ok: true,
        room: toPublicSummary(room),
        inviteCode: room.inviteCode,
        participantId,
        participantToken,
        role: assignedRole,
        media,
      },
    };
  }

  async mintLiveKitTokenForParticipant(params: {
    roomId: string;
    participantId: string;
    participantToken: string;
    env?: unknown;
  }): Promise<
    | { ok: true; data: { ok: true; url: string; token: string; room: string; role: RoomRole } }
    | RoomHubFailure
  > {
    const roomId = params.roomId.trim();
    const participantId = params.participantId.trim();
    const participantToken = params.participantToken.trim();
    if (!roomId || !participantId || !participantToken) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'roomId, participantId, and participantToken are required.',
      };
    }

    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      const store = this.getStore(params.env);
      persisted = await store.getRoomById(roomId);
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    if (!persisted) {
      return {
        ok: false,
        status: 404,
        code: 'room_not_found',
        message: 'No active room matches this room ID.',
      };
    }

    if (isRoomExpired(persisted.room, this.nowFn())) {
      return {
        ok: false,
        status: 410,
        code: 'room_expired',
        message: 'This room has expired or been closed.',
      };
    }

    const participant = persisted.participants.find((p) => p.id === participantId);
    if (!participant || !tokensEqual(participant.tokenHash, participantToken)) {
      return {
        ok: false,
        status: 401,
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      };
    }

    if (!isLiveKitConfigured(params.env)) {
      return {
        ok: false,
        status: 503,
        code: 'livekit_not_configured',
        message: 'LiveKit is not configured on the server.',
      };
    }

    const allowParticipantPublish =
      persisted.room.settings.allowSelfUnmute !== false ||
      persisted.room.settings.allowParticipantScreenShare !== false;
    const media = await mintLiveKitToken({
      roomId: persisted.room.id,
      participantId: participant.id,
      participantName: participant.name,
      role: participant.role,
      joinedAt: participant.joinedAt,
      allowParticipantPublish,
      env: params.env,
    });

    if (!media.configured || !media.url || !media.token) {
      return {
        ok: false,
        status: 503,
        code: 'livekit_not_configured',
        message: 'Could not mint LiveKit access token.',
      };
    }

    return {
      ok: true,
      data: {
        ok: true,
        url: media.url,
        token: media.token,
        room: getLiveKitRoomName(persisted.room.id),
        role: participant.role,
      },
    };
  }

  async mintRabbiLiveKitPublisherToken(params: {
    roomId: string;
    participantId: string;
    participantToken: string;
    env?: unknown;
  }): Promise<
    | {
        ok: true;
        data: { ok: true; url: string; token: string; room: string; identity: string };
      }
    | RoomHubFailure
  > {
    const roomId = params.roomId.trim();
    const participantId = params.participantId.trim();
    const participantToken = params.participantToken.trim();
    if (!roomId || !participantId || !participantToken) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'roomId, participantId, and participantToken are required.',
      };
    }

    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      const store = this.getStore(params.env);
      persisted = await store.getRoomById(roomId);
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    if (!persisted) {
      return {
        ok: false,
        status: 404,
        code: 'room_not_found',
        message: 'No active room matches this room ID.',
      };
    }

    if (isRoomExpired(persisted.room, this.nowFn())) {
      return {
        ok: false,
        status: 410,
        code: 'room_expired',
        message: 'This room has expired or been closed.',
      };
    }

    const participant = persisted.participants.find((p) => p.id === participantId);
    if (!participant || !tokensEqual(participant.tokenHash, participantToken)) {
      return {
        ok: false,
        status: 401,
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      };
    }

    if (participant.role !== 'host' && participant.role !== 'cohost') {
      return {
        ok: false,
        status: 403,
        code: 'unauthorized',
        message: 'Only hosts or cohosts can publish AI Rabbi audio.',
      };
    }

    const url = normalizeLiveKitUrl(readChavrutaEnv('LIVEKIT_URL', params.env));
    const apiKey = readChavrutaEnv('LIVEKIT_API_KEY', params.env);
    const apiSecret = readChavrutaEnv('LIVEKIT_API_SECRET', params.env);
    if (!url || !apiKey || !apiSecret) {
      return {
        ok: false,
        status: 503,
        code: 'livekit_not_configured',
        message: 'LiveKit is not configured on the server.',
      };
    }

    try {
      const lkRoom = getLiveKitRoomName(persisted.room.id);
      const identity = getRabbiLiveKitIdentity(persisted.room.id);
      const at = new AccessToken(apiKey, apiSecret, {
        identity,
        name: 'Rabbi Avraham',
        metadata: JSON.stringify({
          role: 'rabbi_publisher',
          isAiRabbi: true,
        }),
        ttl: '1h',
      });
      at.addGrant({
        room: lkRoom,
        roomJoin: true,
        canPublish: true,
        canPublishSources: [TrackSource.MICROPHONE],
        canSubscribe: false,
        canPublishData: false,
        roomAdmin: false,
      });
      const token = await at.toJwt();
      console.info(
        `[chavruta-lk-server] rabbi_publisher_token_minted ${JSON.stringify({
          room: lkRoom,
          identity,
          grantedBy: participant.id,
          role: participant.role,
        })}`
      );
      return {
        ok: true,
        data: {
          ok: true,
          url,
          token,
          room: lkRoom,
          identity,
        },
      };
    } catch (err) {
      console.error(
        '[chavruta-lk-server] rabbi_publisher_token_error:',
        err instanceof Error ? err.message : 'unknown'
      );
      return {
        ok: false,
        status: 503,
        code: 'livekit_not_configured',
        message: 'Could not mint AI Rabbi LiveKit publisher token.',
      };
    }
  }

  async deleteRoomByHost(params: {
    roomId: string;
    participantId: string;
    participantToken: string;
    env?: unknown;
  }): Promise<{ ok: true; deleted: true } | RoomHubFailure> {
    const roomId = params.roomId.trim();
    const participantId = params.participantId.trim();
    const participantToken = params.participantToken.trim();
    if (!roomId || !participantId || !participantToken) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'roomId, participantId, and participantToken are required.',
      };
    }

    let store: ChavrutaRoomStore;
    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      store = this.getStore(params.env);
      persisted = await store.getRoomById(roomId);
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    if (!persisted) {
      return {
        ok: false,
        status: 404,
        code: 'room_not_found',
        message: 'No active room matches this room ID.',
      };
    }

    const participant = persisted.participants.find((p) => p.id === participantId);
    const isCurrentHost =
      Boolean(participant) &&
      participant!.role === 'host' &&
      tokensEqual(participant!.tokenHash, participantToken);
    const isOriginalCreator =
      Boolean(persisted.room.creatorTokenHash) &&
      tokensEqual(persisted.room.creatorTokenHash!, participantToken);

    if (!isCurrentHost && !isOriginalCreator) {
      if (participant && tokensEqual(participant.tokenHash, participantToken)) {
        return {
          ok: false,
          status: 403,
          code: 'unauthorized',
          message: 'Only the room host can delete this room.',
        };
      }
      return {
        ok: false,
        status: 401,
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      };
    }

    const localRoom = this.rooms.get(persisted.room.id);
    if (localRoom) {
      await this.closeAndDeleteRoom(localRoom, params.env, 'Room deleted by host.');
      return { ok: true, deleted: true };
    }

    await store.deleteRoom(persisted.room.id);
    this.inviteIndex.delete(persisted.room.inviteCode.toUpperCase());
    this.rooms.delete(persisted.room.id);
    return { ok: true, deleted: true };
  }

  async getAllRoomsSummary(
    env?: unknown
  ): Promise<{ ok: true; summary: RoomAdminSummary; roomIds: string[] } | RoomHubFailure> {
    try {
      const store = this.getStore(env);
      const all = await store.listAllRooms(500);
      const now = this.nowFn();
      let publicCount = 0;
      let privateCount = 0;
      let expiredCount = 0;
      const roomIds: string[] = [];
      for (const entry of all) {
        roomIds.push(entry.room.id);
        if (entry.room.visibility === 'public') publicCount += 1;
        else privateCount += 1;
        if (isRoomExpired(entry.room, now)) expiredCount += 1;
      }
      return {
        ok: true,
        summary: {
          total: all.length,
          publicCount,
          privateCount,
          expiredCount,
        },
        roomIds,
      };
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Could not read rooms from persistent storage.',
      };
    }
  }

  async deleteAllRoomsByAdmin(
    env?: unknown
  ): Promise<{ ok: true; deletedCount: number; roomIds: string[] } | RoomHubFailure> {
    try {
      const store = this.getStore(env);
      const result = await store.deleteAllRooms();
      const deletedSet = new Set(result.roomIds);
      for (const [roomId, room] of this.rooms.entries()) {
        if (deletedSet.has(roomId) || result.deletedCount === 0) {
          if (room.cleanupTimer) {
            clearTimeout(room.cleanupTimer);
            room.cleanupTimer = null;
          }
          this.stopRabbiSession(room, false);
          for (const p of room.participants.values()) {
            sendJson(p.socket, { type: 'kicked', reason: 'Room deleted by administrator.' });
            try {
              p.socket?.close(4410, 'room_deleted');
            } catch {
              // ignore
            }
          }
          this.inviteIndex.delete(room.inviteCode.toUpperCase());
          this.rooms.delete(roomId);
          deletedSet.add(roomId);
        }
      }
      this.inviteIndex.clear();
      return {
        ok: true,
        deletedCount: result.deletedCount,
        roomIds: Array.from(deletedSet),
      };
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Failed to delete rooms from persistent storage.',
      };
    }
  }

  async leaveParticipant(params: {
    roomId: string;
    participantId: string;
    participantToken: string;
    env?: unknown;
  }): Promise<{ ok: true; left: true; newHostId?: string } | RoomHubFailure> {
    const roomId = params.roomId.trim();
    const participantId = params.participantId.trim();
    const participantToken = params.participantToken.trim();
    if (!roomId || !participantId || !participantToken) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_request',
        message: 'roomId, participantId, and participantToken are required.',
      };
    }

    let store: ChavrutaRoomStore;
    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      store = this.getStore(params.env);
      persisted = await store.getRoomById(roomId);
    } catch (err) {
      if (err instanceof RoomStoreError) {
        return { ok: false, status: err.status, code: err.code, message: err.message };
      }
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      };
    }

    const localRoom = this.rooms.get(roomId);
    const persistedParticipant = persisted?.participants.find((p) => p.id === participantId);
    const localParticipant = localRoom?.participants.get(participantId);
    const expectedHash = localParticipant?.tokenHash ?? persistedParticipant?.tokenHash;

    if (!expectedHash) {
      // Already removed (idempotent leave)
      return { ok: true, left: true };
    }
    if (!tokensEqual(expectedHash, participantToken)) {
      return {
        ok: false,
        status: 401,
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      };
    }

    const now = this.nowFn();
    let newHostId: string | undefined;

    if (localRoom && localParticipant) {
      const sock = localParticipant.socket;
      localParticipant.socket = null;
      localParticipant.connected = false;
      localRoom.participants.delete(participantId);
      if (sock) {
        try {
          sock.close(1000, 'user_left');
        } catch {
          // ignore
        }
      }
      if (localRoom.rabbiState.floorParticipantId === participantId) {
        const nextHost = localRoom.participants.get(localRoom.hostId);
        this.setRabbiFloor(
          localRoom,
          nextHost && nextHost.id !== participantId && nextHost.connected ? nextHost.id : null
        );
      }
      if (localRoom.hostId === participantId) {
        const candidates = Array.from(localRoom.participants.values()).sort((a, b) => {
          if (a.connected !== b.connected) return a.connected ? -1 : 1;
          if (a.role === 'cohost' && b.role !== 'cohost') return -1;
          if (b.role === 'cohost' && a.role !== 'cohost') return 1;
          return a.joinedAt - b.joinedAt;
        });
        const nextHost = candidates[0];
        if (nextHost) {
          nextHost.role = 'host';
          localRoom.hostId = nextHost.id;
          newHostId = nextHost.id;
          broadcast(localRoom, {
            type: 'participant:updated',
            participant: toPublicParticipant(nextHost),
          });
        }
      }
      broadcast(localRoom, {
        type: 'participant:left',
        participantId,
        ...(newHostId ? { newHostId } : {}),
      });
      this.scheduleCleanupIfEmpty(localRoom);
    }

    // Remove synchronously from persistent store so immediate rejoins/syncs never see a ghost
    try {
      await store.removeParticipant(roomId, participantId);
    } catch (err) {
      console.error(
        `[chavruta-room-hub] ${JSON.stringify({
          event: 'leave_remove_participant_failed',
          roomId,
          participantId,
          error: err instanceof Error ? err.message : 'unknown',
        })}`
      );
      return {
        ok: false,
        status: 503,
        code: 'room_store_unavailable',
        message: 'Could not remove participant from room storage.',
      };
    }

    if (persisted && persisted.room.hostId === participantId && !newHostId) {
      const remaining = persisted.participants
        .filter((p) => p.id !== participantId)
        .filter((p) => {
          const lastSeen = p.lastSeenAt || p.joinedAt || now;
          const maxAge = p.connected
            ? STALE_DISCONNECTED_PARTICIPANT_MS * 2
            : STALE_DISCONNECTED_PARTICIPANT_MS;
          return now - lastSeen <= maxAge;
        })
        .sort((a, b) => {
          if (a.connected !== b.connected) return a.connected ? -1 : 1;
          if (a.role === 'cohost' && b.role !== 'cohost') return -1;
          if (b.role === 'cohost' && a.role !== 'cohost') return 1;
          return a.joinedAt - b.joinedAt;
        });
      const promoted = remaining[0];
      if (promoted) {
        newHostId = promoted.id;
        await store
          .updateParticipant(roomId, promoted.id, { role: 'host', lastSeenAt: now })
          .catch(() => undefined);
      }
    }

    const creatorHash = localRoom?.creatorTokenHash ?? persisted?.room.creatorTokenHash;
    if (newHostId) {
      await store
        .updateParticipant(roomId, newHostId, { role: 'host', lastSeenAt: now })
        .catch(() => undefined);
      await store
        .updateRoom(roomId, {
          hostId: newHostId,
          updatedAt: now,
          ...(creatorHash ? { creatorTokenHash: creatorHash } : {}),
        })
        .catch(() => undefined);
    } else if (persisted) {
      await store.updateRoom(roomId, { updatedAt: now }).catch(() => undefined);
    }

    return { ok: true, left: true, ...(newHostId ? { newHostId } : {}) };
  }

  private async closeAndDeleteRoom(
    room: InternalRoom,
    env: unknown,
    reason: string
  ): Promise<void> {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    this.stopRabbiSession(room, false);
    const closedAt = this.nowFn();
    room.closedAt = closedAt;
    room.expiresAt = closedAt;
    const socketsToClose: RoomSocketAdapter[] = [];
    for (const p of room.participants.values()) {
      if (p.socket) {
        sendJson(p.socket, { type: 'kicked', reason });
        socketsToClose.push(p.socket);
        p.socket = null;
        p.connected = false;
      }
    }
    this.inviteIndex.delete(room.inviteCode.toUpperCase());
    this.rooms.delete(room.id);
    for (const sock of socketsToClose) {
      try {
        sock.close(4410, 'room_deleted');
      } catch {
        // ignore
      }
    }
    try {
      await this.getStore(env).deleteRoom(room.id);
    } catch (err) {
      console.error(
        '[chavruta-room-hub] Failed to delete room from store:',
        err instanceof Error ? err.message : 'unknown'
      );
    }
  }

  async syncRoomParticipantsFromStore(room: InternalRoom, env?: unknown): Promise<void> {
    if (isRoomExpired(room, this.nowFn())) return;
    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      persisted = await this.getStore(env).getRoomById(room.id);
    } catch {
      return;
    }
    if (!persisted || isRoomExpired(persisted.room, this.nowFn())) return;

    const now = this.nowFn();
    room.lastStoreSyncAt = now;
    room.hostId = persisted.room.hostId;
    const activeRemoteIds = new Set<string>();
    for (const p of persisted.participants) {
      const lastSeen = p.lastSeenAt || p.joinedAt || now;
      const maxAge = p.connected
        ? STALE_DISCONNECTED_PARTICIPANT_MS * 2
        : STALE_DISCONNECTED_PARTICIPANT_MS;
      const existing = room.participants.get(p.id);
      if (now - lastSeen > maxAge && !existing?.socket) {
        continue;
      }
      activeRemoteIds.add(p.id);
      if (!existing) {
        const record: InternalParticipantRecord = {
          id: p.id,
          name: p.name,
          role: p.role,
          muted: p.muted,
          videoOn: p.videoOn,
          screenSharing: p.screenSharing,
          handRaisedAt: p.handRaisedAt,
          isSpotlight: p.isSpotlight,
          hasRabbiFloor: p.hasRabbiFloor,
          joinedAt: p.joinedAt,
          lastSeenAt: lastSeen,
          tokenHash: p.tokenHash,
          socket: null,
          connected: p.connected,
        };
        room.participants.set(p.id, record);
        broadcast(room, { type: 'participant:joined', participant: toPublicParticipant(record) });
      } else if (!existing.socket) {
        // Only apply remote state updates for participants whose socket is NOT hosted in this isolate
        const changed =
          existing.name !== p.name ||
          existing.role !== p.role ||
          existing.muted !== p.muted ||
          existing.videoOn !== p.videoOn ||
          Boolean(existing.screenSharing) !== Boolean(p.screenSharing) ||
          existing.handRaisedAt !== p.handRaisedAt ||
          existing.isSpotlight !== p.isSpotlight ||
          existing.hasRabbiFloor !== p.hasRabbiFloor ||
          existing.connected !== p.connected;
        existing.lastSeenAt = Math.max(existing.lastSeenAt || 0, lastSeen);
        if (changed) {
          existing.name = p.name;
          existing.role = p.role;
          existing.muted = p.muted;
          existing.videoOn = p.videoOn;
          existing.screenSharing = Boolean(p.screenSharing);
          existing.handRaisedAt = p.handRaisedAt;
          existing.isSpotlight = p.isSpotlight;
          existing.hasRabbiFloor = p.hasRabbiFloor;
          existing.connected = p.connected;
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(existing) });
        }
      }
    }

    for (const [id, cur] of Array.from(room.participants.entries())) {
      if (!activeRemoteIds.has(id) && !cur.socket) {
        room.participants.delete(id);
        broadcast(room, { type: 'participant:left', participantId: id });
      }
    }
  }

  private scheduleCleanupIfEmpty(room: InternalRoom): void {
    const anyConnected = Array.from(room.participants.values()).some((p) => p.connected);
    if (anyConnected) {
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      return;
    }
    if (room.cleanupTimer) return;
    const now = this.nowFn();
    const emptyExpiry = now + this.emptyRoomTtlMs;
    room.expiresAt = Math.min(room.expiresAt, emptyExpiry);
    room.cleanupTimer = setTimeout(() => {
      const stillEmpty = !Array.from(room.participants.values()).some((p) => p.connected);
      if (stillEmpty) {
        const closedAt = this.nowFn();
        room.closedAt = closedAt;
        room.expiresAt = closedAt;
        this.stopRabbiSession(room, false);
        try {
          this.persistInBackground(
            this.getStore().updateRoom(room.id, {
              updatedAt: closedAt,
              expiresAt: closedAt,
              closedAt,
            }),
            'expire_empty_room'
          );
        } catch (err) {
          console.error(
            '[chavruta-room-hub] Could not resolve store for room expiry:',
            err instanceof Error ? err.message : 'unknown'
          );
        }
        this.inviteIndex.delete(room.inviteCode);
        this.rooms.delete(room.id);
      }
    }, this.emptyRoomTtlMs);
    if (typeof room.cleanupTimer === 'object' && 'unref' in room.cleanupTimer) {
      (room.cleanupTimer as { unref: () => void }).unref();
    }
  }

  private setRabbiFloor(room: InternalRoom, nextTargetId: string | null): void {
    const prevId = room.rabbiState.floorParticipantId;
    if (prevId && prevId !== nextTargetId) {
      const prev = room.participants.get(prevId);
      if (prev) {
        prev.hasRabbiFloor = false;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(prev) });
      }
    }

    let resolvedName: string | null = null;
    if (nextTargetId) {
      const next = room.participants.get(nextTargetId);
      if (next) {
        next.hasRabbiFloor = true;
        next.handRaisedAt = null;
        resolvedName = next.name;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(next) });
      } else {
        nextTargetId = null;
      }
    }

    room.rabbiState.floorParticipantId = nextTargetId;
    room.rabbiState.floorParticipantName = resolvedName;
    broadcast(room, {
      type: 'rabbi:floor',
      participantId: nextTargetId,
      participantName: resolvedName,
    });
  }

  private setRabbiStatus(
    room: InternalRoom,
    status: RoomRabbiStatus,
    errorMessage: string | null = null,
    errorCode: string | null = null
  ): void {
    room.rabbiState.status = status;
    room.rabbiState.errorMessage = errorMessage;
    room.rabbiState.errorCode = errorCode;
    broadcast(room, { type: 'rabbi:status', status, errorMessage, errorCode });
  }

  private startRabbiSession(
    room: InternalRoom,
    serverApiKeyOverride: string | null,
    passageText?: string,
    userApiKey?: string | null,
    isFallbackAttempt = false,
    env?: unknown,
    explicitFolioLabel?: string | null,
    retryAttempt = 0
  ): void {
    const effectiveFolio = resolveEffectiveFolioLabel({
      syncedFolioLabel: room.syncedDaf.folioLabel,
      explicitFolioLabel,
      passageText,
    });
    const cleanPassage = (passageText ?? '').trim();

    if (room.rabbiHandle) {
      room.rabbiHandle.activeFolioLabel = effectiveFolio;
      if (cleanPassage) {
        room.rabbiHandle.activePassageText = cleanPassage;
        room.rabbiHandle.sendToBridge({
          type: 'client_text',
          text: `The group is currently studying **${effectiveFolio}**. ${cleanPassage}`,
        });
      }
      return;
    }

    const cleanUserKey = (userApiKey ?? '').trim();
    const cleanServerKey =
      (serverApiKeyOverride ?? '').trim() || readChavrutaEnv('GEMINI_API_KEY', env);
    const selectedKey = cleanUserKey || cleanServerKey;
    const usingUserKey = Boolean(cleanUserKey);

    if (!selectedKey) {
      this.setRabbiStatus(
        room,
        'error',
        'დაამატეთ Gemini გასაღები პარამეტრებში ან სერვერის Secrets-ში.',
        'missing_api_key'
      );
      return;
    }

    this.setRabbiStatus(
      room,
      'connecting',
      retryAttempt > 0 ? 'კავშირის აღდგენა…' : null,
      null
    );

    let onBridgeMessage: ((raw: string) => void) | null = null;
    let onBridgeClose: (() => void) | null = null;
    let bridgeClosed = false;

    const handle: InternalRabbiHandle = {
      sendToBridge(payload: Record<string, unknown>) {
        if (bridgeClosed || !onBridgeMessage) return;
        onBridgeMessage(JSON.stringify(payload));
      },
      closeBridge() {
        if (bridgeClosed) return;
        bridgeClosed = true;
        if (handle.retryTimer !== null) {
          clearTimeout(handle.retryTimer);
          handle.retryTimer = null;
        }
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
      retryTimer: null,
    };

    const scheduleAutoRetry = (reason?: string) => {
      if (handle.manualStop || handle.retryCount >= MAX_RABBI_AUTO_RETRIES) return false;
      const nextAttempt = handle.retryCount + 1;
      const delayMs =
        RABBI_AUTO_RETRY_DELAYS_MS[Math.min(handle.retryCount, RABBI_AUTO_RETRY_DELAYS_MS.length - 1)] ??
        1800;
      bridgeClosed = true;
      if (room.rabbiHandle === handle) {
        room.rabbiHandle = null;
      }
      if (handle.retryTimer !== null) {
        clearTimeout(handle.retryTimer);
        handle.retryTimer = null;
      }
      onBridgeClose?.();
      this.setRabbiStatus(room, 'connecting', reason || 'კავშირის აღდგენა…', 'reconnecting');
      const timer = setTimeout(() => {
        if (room.closedAt || room.rabbiHandle) return;
        this.startRabbiSession(
          room,
          cleanServerKey || serverApiKeyOverride,
          handle.activePassageText || undefined,
          usingUserKey ? cleanUserKey : null,
          handle.fallbackAttempted,
          env,
          handle.activeFolioLabel,
          nextAttempt
        );
      }, delayMs);
      handle.retryTimer = timer;
      return true;
    };

    const virtualSocket: LiveBridgeClientSocket = {
      send: (raw: string) => {
        if (bridgeClosed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = msg['type'];
        switch (type) {
          case 'ready':
            handle.hasConnectedOnce = true;
            handle.retryCount = 0;
            this.setRabbiStatus(room, 'connected', null, null);
            if (retryAttempt === 0) {
              pushChatMessage(room, {
                id: generateId('sys'),
                senderId: 'system',
                senderName: 'System',
                kind: 'system',
                text: 'რაბი აბრაამი შეუერთდა ოთახს — ყველა მონაწილეს ერთდროულად ესმის.',
                timestamp: Date.now(),
              });
            }
            handle.sendToBridge({
              type: 'client_text',
              text: buildGroupRabbiStartPrompt({
                roomTitle: room.title,
                folioLabel: handle.activeFolioLabel,
                passageText: handle.activePassageText,
              }),
            });
            if (room.attachedContexts.some((c) => c.enabled)) {
              handle.sendToBridge({
                type: 'silent_context',
                text: formatAttachedSourcesForPrompt(room.attachedContexts),
              });
            }
            {
              const researchCtx = formatResearchSessionForRabbiPrompt(room.researchSession);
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
              broadcast(room, { type: 'rabbi:audio', data: msg['data'] });
            }
            break;
          case 'rabbi_state':
            if (typeof msg['state'] === 'string' && ALLOWED_RABBI_STATES.has(msg['state'])) {
              const expr = msg['state'] as RabbiState;
              room.rabbiState.expression = expr;
              broadcast(room, { type: 'rabbi:state', state: expr });
            }
            break;
          case 'interrupted':
            handle.activeOutputMessageId = null;
            handle.activeOutputText = '';
            broadcast(room, { type: 'rabbi:interrupted' });
            break;
          case 'input_transcription':
            if (typeof msg['text'] === 'string' && msg['text']) {
              const chunk = msg['text'];
              const speaker = room.rabbiState.floorParticipantName || 'Speaker';
              if (!handle.activeInputMessageId) {
                handle.activeInputMessageId = generateId('rin');
                handle.activeInputText = chunk;
              } else {
                handle.activeInputText += `${handle.activeInputText.endsWith(' ') ? '' : ' '}${chunk}`;
              }
              const message: RoomChatMessage = {
                id: handle.activeInputMessageId,
                senderId: room.rabbiState.floorParticipantId || 'speaker',
                senderName: speaker,
                kind: 'rabbi_question',
                text: handle.activeInputText.trim(),
                timestamp: Date.now(),
              };
              const idx = room.chat.findIndex((m) => m.id === message.id);
              if (idx >= 0) room.chat[idx] = message;
              else {
                room.chatIdSet.add(message.id);
                room.chat.push(message);
              }
              broadcast(room, { type: 'chat:message', message });
            }
            break;
          case 'output_transcription':
            if (typeof msg['text'] === 'string' && msg['text']) {
              const chunk = msg['text'];
              if (!handle.activeOutputMessageId) {
                handle.activeOutputMessageId = generateId('rout');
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
                timestamp: Date.now(),
              };
              const idx = room.chat.findIndex((m) => m.id === message.id);
              if (idx >= 0) room.chat[idx] = message;
              else {
                room.chatIdSet.add(message.id);
                room.chat.push(message);
              }
              broadcast(room, { type: 'chat:message', message });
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
              broadcast(room, {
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
              broadcast(room, {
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
              broadcast(room, {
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
            if (!scheduleAutoRetry('AI სესია ახლდება…')) {
              this.setRabbiStatus(room, 'rotating', 'AI სესია ახლდება — შეგიძლიათ ხელახლა ჩართოთ რაბი.', 'go_away');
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
              if (room.rabbiHandle === handle) {
                room.rabbiHandle = null;
              }
              onBridgeClose?.();
              pushChatMessage(room, {
                id: generateId('sys'),
                senderId: 'system',
                senderName: 'System',
                kind: 'system',
                text: 'პირადი გასაღებით კავშირი ვერ მოხერხდა — გადაირთო სერვერის გასაღებზე.',
                timestamp: Date.now(),
              });
              this.startRabbiSession(
                room,
                cleanServerKey,
                handle.activePassageText || undefined,
                null,
                true,
                env,
                handle.activeFolioLabel,
                0
              );
              return;
            }
            if (isRetryableRabbiError(rawCode, errMsg) && scheduleAutoRetry('კავშირის აღდგენა…')) {
              return;
            }
            const normalizedCode =
              rawCode === 'missing_gemini_api_key'
                ? 'missing_api_key'
                : handle.usingUserKey && isKeyOrAuthIssue
                  ? 'user_key_failed'
                  : rawCode || 'rabbi_error';
            const friendlyMsg =
              normalizedCode === 'missing_api_key'
                ? 'დაამატეთ Gemini გასაღები პარამეტრებში ან სერვერის Secrets-ში.'
                : normalizedCode === 'user_key_failed'
                  ? 'პირადი Gemini გასაღებით კავშირი ვერ მოხერხდა — შეამოწმეთ პარამეტრებში.'
                  : errMsg;
            this.setRabbiStatus(room, 'error', friendlyMsg, normalizedCode);
            break;
          }
          case 'closed':
            if (room.rabbiHandle === handle) {
              if (!handle.manualStop && room.rabbiState.status !== 'error' && scheduleAutoRetry('კავშირის აღდგენა…')) {
                return;
              }
              room.rabbiHandle = null;
              if (room.rabbiState.status !== 'error') {
                this.setRabbiStatus(room, 'disconnected', null, null);
              }
            }
            break;
        }
      },
      close: () => {
        bridgeClosed = true;
        if (room.rabbiHandle === handle) {
          room.rabbiHandle = null;
          if (room.rabbiState.status !== 'error') {
            this.setRabbiStatus(room, 'disconnected', null, null);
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

    room.rabbiHandle = handle;
    attachChavrutaLiveBridge(virtualSocket, {
      lang: room.lang,
      level: room.studyLevel,
      apiKeyOverride: selectedKey,
    });
  }

  private stopRabbiSession(room: InternalRoom, announce = true): void {
    const active = room.rabbiHandle;
    room.rabbiHandle = null;
    if (active) {
      active.manualStop = true;
      active.sendToBridge({ type: 'close' });
      active.closeBridge();
    }
    this.setRabbiStatus(room, 'disconnected', null);
    room.rabbiState.expression = 'listening';
    broadcast(room, { type: 'rabbi:state', state: 'listening' });
    if (announce) {
      pushChatMessage(room, {
        id: generateId('sys'),
        senderId: 'system',
        senderName: 'System',
        kind: 'system',
        text: 'რაბი აბრაამის სესია შეჩერდა.',
        timestamp: Date.now(),
      });
    }
  }

  async attachSocketAsync(
    socket: RoomSocketAdapter,
    params: {
      roomId: string | null;
      participantId: string | null;
      token: string | null;
      apiKeyOverride?: string | null;
      env?: unknown;
    }
  ): Promise<void> {
    if (!params.roomId || !params.participantId || !params.token) {
      sendJson(socket, {
        type: 'error',
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      });
      socket.close(4401, 'unauthorized');
      return;
    }

    let persisted: PersistedRoomWithParticipants | null = null;
    try {
      const store = this.getStore(params.env);
      persisted = await store.getRoomById(params.roomId);
    } catch (err) {
      console.error(
        '[chavruta-room-hub] Failed to load room for WebSocket:',
        err instanceof Error ? err.message : 'unknown'
      );
      sendJson(socket, {
        type: 'error',
        code: 'room_store_unavailable',
        message: 'Room storage is temporarily unavailable.',
      });
      socket.close(1011, 'room_store_unavailable');
      return;
    }

    if (!persisted) {
      sendJson(socket, {
        type: 'error',
        code: 'room_not_found',
        message: 'No active room matches this invite or room ID.',
      });
      socket.close(4404, 'room_not_found');
      return;
    }
    if (isRoomExpired(persisted.room, this.nowFn())) {
      this.inviteIndex.delete(persisted.room.inviteCode.toUpperCase());
      this.rooms.delete(persisted.room.id);
      sendJson(socket, {
        type: 'error',
        code: 'room_expired',
        message: 'This room has expired or been closed. Ask the host for a new link.',
      });
      socket.close(4410, 'room_expired');
      return;
    }

    const persistedParticipant = persisted.participants.find(
      (p) => p.id === params.participantId
    );
    const room = this.hydrateRoom(persisted);
    const participant = persistedParticipant
      ? room.participants.get(persistedParticipant.id)
      : undefined;

    this.finalizeSocketAttachment(socket, room, participant, params.token, params.apiKeyOverride ?? null, params.env);
  }

  attachSocket(
    socket: RoomSocketAdapter,
    params: {
      roomId: string | null;
      participantId: string | null;
      token: string | null;
      apiKeyOverride?: string | null;
    }
  ): void {
    const room = params.roomId ? this.rooms.get(params.roomId) : undefined;
    const participant =
      room && params.participantId ? room.participants.get(params.participantId) : undefined;

    if (!room) {
      sendJson(socket, {
        type: 'error',
        code: 'room_not_found',
        message: 'No active room matches this invite or room ID.',
      });
      socket.close(4404, 'room_not_found');
      return;
    }
    if (isRoomExpired(room, this.nowFn())) {
      sendJson(socket, {
        type: 'error',
        code: 'room_expired',
        message: 'This room has expired or been closed. Ask the host for a new link.',
      });
      socket.close(4410, 'room_expired');
      return;
    }

    this.finalizeSocketAttachment(socket, room, participant, params.token, params.apiKeyOverride ?? null);
  }

  private finalizeSocketAttachment(
    socket: RoomSocketAdapter,
    room: InternalRoom,
    participant: InternalParticipantRecord | undefined,
    token: string | null,
    apiKeyOverride: string | null,
    env?: unknown
  ): void {
    if (!participant || !token || !tokensEqual(participant.tokenHash, token)) {
      sendJson(socket, {
        type: 'error',
        code: 'unauthorized',
        message: 'Invalid room or participant credentials.',
      });
      socket.close(4401, 'unauthorized');
      return;
    }

    // Close previous socket for same participant (reconnect race safety)
    if (participant.socket && participant.socket !== socket) {
      try {
        participant.socket.close(1000, 'replaced_by_reconnect');
      } catch {
        // ignore
      }
    }

    const now = this.nowFn();
    const wasAlreadyConnected = participant.connected;
    participant.socket = socket;
    participant.connected = true;
    participant.lastSeenAt = now;
    room.updatedAt = now;
    room.expiresAt = now + this.roomTtlMs;
    room.closedAt = null;

    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    const store = this.getStore(env);
    this.persistInBackground(
      Promise.all([
        store.updateParticipant(room.id, participant.id, {
          connected: true,
          lastSeenAt: now,
        }),
        store.updateRoom(room.id, {
          updatedAt: now,
          expiresAt: room.expiresAt,
          closedAt: null,
        }),
      ]),
      'socket_connect'
    );

    sendJson(socket, {
      type: 'room:init',
      snapshot: toSnapshot(room),
      selfId: participant.id,
    });
    void this.syncRoomParticipantsFromStore(room, env);

    if (!wasAlreadyConnected) {
      broadcast(
        room,
        { type: 'participant:joined', participant: toPublicParticipant(participant) },
        participant.id
      );
      if (participant.role !== 'host') {
        pushChatMessage(room, {
          id: generateId('sys'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${participant.name} შემოუერთდა სესიას`,
          timestamp: now,
        });
        this.persistInBackground(
          store.updateRoom(room.id, {
            chat: room.chat.slice(-MAX_CHAT_HISTORY),
            updatedAt: now,
          }),
          'participant_joined_chat'
        );
      }
    }

    socket.onMessage((raw) => {
      const ev = parseClientEvent(raw);
      if (!ev) return;
      this.handleEvent(room, participant, ev, apiKeyOverride, env);
    });

    socket.onClose(() => {
      if (participant.socket !== socket) return;
      participant.socket = null;
      participant.connected = false;
      this.handleDisconnect(room, participant, env);
    });
  }

  private handleDisconnect(
    room: InternalRoom,
    participant: InternalParticipantRecord,
    env?: unknown
  ): void {
    const store = this.getStore(env);
    const now = this.nowFn();

    // Release Rabbi floor if this speaker disconnected
    if (room.rabbiState.floorParticipantId === participant.id) {
      const nextHost = room.participants.get(room.hostId);
      this.setRabbiFloor(
        room,
        nextHost && nextHost.id !== participant.id && nextHost.connected ? nextHost.id : null
      );
    }

    if (participant.screenSharing) {
      participant.screenSharing = false;
    }

    room.participants.delete(participant.id);
    this.persistInBackground(
      store.removeParticipant(room.id, participant.id),
      'participant_disconnect'
    );

    let newHostId: string | undefined;
    if (room.hostId === participant.id) {
      const candidates = Array.from(room.participants.values()).sort((a, b) => {
        if (a.connected !== b.connected) return a.connected ? -1 : 1;
        if (a.role === 'cohost' && b.role !== 'cohost') return -1;
        if (b.role === 'cohost' && a.role !== 'cohost') return 1;
        return a.joinedAt - b.joinedAt;
      });
      const nextHost = candidates[0];
      if (nextHost) {
        nextHost.role = 'host';
        room.hostId = nextHost.id;
        newHostId = nextHost.id;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(nextHost) });
        this.persistInBackground(
          store.updateParticipant(room.id, nextHost.id, { role: 'host', lastSeenAt: now }),
          'promote_new_host'
        );
        if (!room.rabbiState.floorParticipantId) {
          this.setRabbiFloor(room, nextHost.id);
        }
      }
    }

    broadcast(room, {
      type: 'participant:left',
      participantId: participant.id,
      ...(newHostId ? { newHostId } : {}),
    });

    if (room.participants.size > 0) {
      pushChatMessage(room, {
        id: generateId('sys'),
        senderId: 'system',
        senderName: 'System',
        kind: 'system',
        text: `${participant.name} გავიდა ოთახიდან`,
        timestamp: now,
      });
      this.persistInBackground(
        store.updateRoom(room.id, {
          hostId: room.hostId,
          chat: room.chat.slice(-MAX_CHAT_HISTORY),
          rabbiState: { ...room.rabbiState },
          ...(room.creatorTokenHash ? { creatorTokenHash: room.creatorTokenHash } : {}),
          updatedAt: now,
        }),
        'participant_left_room_update'
      );
    }

    this.scheduleCleanupIfEmpty(room);
  }

  private handleEvent(
    room: InternalRoom,
    actor: InternalParticipantRecord,
    ev: RoomClientEvent,
    apiKeyOverride: string | null,
    env?: unknown
  ): void {
    const store = this.getStore(env);
    const now = this.nowFn();
    room.updatedAt = now;

    switch (ev.type) {
      case 'ping':
        sendJson(actor.socket, { type: 'pong' });
        if (!room.lastStoreSyncAt || now - room.lastStoreSyncAt > 3_000) {
          room.lastStoreSyncAt = now;
          void this.syncRoomParticipantsFromStore(room, env);
        }
        break;

      case 'sync:participants':
        void this.syncRoomParticipantsFromStore(room, env);
        break;

      case 'room:leave': {
        const sock = actor.socket;
        actor.socket = null;
        actor.connected = false;
        this.handleDisconnect(room, actor, env);
        try {
          sock?.close(1000, 'user_left');
        } catch {
          // ignore
        }
        break;
      }

      case 'host:delete_room':
        if (!isModerator(actor)) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია ოთახის წაშლა.',
          });
          return;
        }
        void this.closeAndDeleteRoom(room, env, 'Room deleted by host.');
        break;

      case 'chat:send':
        pushChatMessage(room, {
          id: ev.id,
          senderId: actor.id,
          senderName: actor.name,
          kind: 'chat',
          text: ev.text,
          timestamp: now,
        });
        this.persistInBackground(
          store.updateRoom(room.id, {
            chat: room.chat.slice(-MAX_CHAT_HISTORY),
            updatedAt: now,
          }),
          'chat_send'
        );
        break;

      case 'hand:toggle':
        actor.handRaisedAt = ev.raised ? now : null;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(actor) });
        this.persistInBackground(
          store.updateParticipant(room.id, actor.id, {
            handRaisedAt: actor.handRaisedAt,
            lastSeenAt: now,
          }),
          'hand_toggle'
        );
        break;

      case 'media:state': {
        let changed = false;
        if (typeof ev.muted === 'boolean') {
          if (!ev.muted && !room.settings.allowSelfUnmute && !isModerator(actor)) {
            sendJson(actor.socket, {
              type: 'error',
              code: 'unmute_blocked',
              message: 'მასპინძელმა დროებით შეზღუდა მიკროფონის ჩართვა.',
            });
            sendJson(actor.socket, { type: 'force:mute' });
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
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(actor) });
          this.persistInBackground(
            store.updateParticipant(room.id, actor.id, {
              muted: actor.muted,
              videoOn: actor.videoOn,
              lastSeenAt: now,
            }),
            'media_state'
          );
        }
        break;
      }

      case 'screen:start': {
        if (!canParticipantShareScreen(actor, room.settings)) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'screen_share_restricted',
            message: 'მასპინძელმა დროებით შეზღუდა ეკრანის გაზიარება.',
          });
          sendJson(actor.socket, { type: 'force:stop_screen' });
          return;
        }
        // Keep one active presenter at a time for a clear presentation stage.
        for (const p of room.participants.values()) {
          if (p.id !== actor.id && p.screenSharing) {
            p.screenSharing = false;
            broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(p) });
            sendJson(p.socket, { type: 'force:stop_screen' });
          }
        }
        if (!actor.screenSharing) {
          actor.screenSharing = true;
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(actor) });
          this.persistInBackground(
            store.updateParticipant(room.id, actor.id, {
              screenSharing: true,
              lastSeenAt: now,
            }),
            'screen_start'
          );
          pushChatMessage(room, {
            id: generateId('sys'),
            senderId: 'system',
            senderName: 'System',
            kind: 'system',
            text: `${actor.name} აზიარებს ეკრანს`,
            timestamp: now,
          });
        }
        break;
      }

      case 'screen:stop': {
        if (actor.screenSharing) {
          actor.screenSharing = false;
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(actor) });
          this.persistInBackground(
            store.updateParticipant(room.id, actor.id, {
              screenSharing: false,
              lastSeenAt: now,
            }),
            'screen_stop'
          );
        }
        break;
      }

      case 'rtc:offer': {
        if (!canParticipantShareScreen(actor, room.settings)) {
          sendJson(actor.socket, { type: 'force:stop_screen' });
          return;
        }
        const target = room.participants.get(ev.targetId);
        if (!target || target.id === actor.id || !target.socket) return;
        sendJson(target.socket, {
          type: 'rtc:offer',
          fromId: actor.id,
          sdp: ev.sdp,
          kind: 'screen',
        });
        break;
      }

      case 'rtc:answer': {
        const target = room.participants.get(ev.targetId);
        if (!target || target.id === actor.id || !target.socket) return;
        sendJson(target.socket, {
          type: 'rtc:answer',
          fromId: actor.id,
          sdp: ev.sdp,
          kind: 'screen',
        });
        break;
      }

      case 'rtc:ice': {
        const target = room.participants.get(ev.targetId);
        if (!target || target.id === actor.id || !target.socket) return;
        sendJson(target.socket, {
          type: 'rtc:ice',
          fromId: actor.id,
          candidate: ev.candidate,
          ...(ev.sdpMid !== undefined ? { sdpMid: ev.sdpMid } : {}),
          ...(ev.sdpMLineIndex !== undefined ? { sdpMLineIndex: ev.sdpMLineIndex } : {}),
          kind: 'screen',
        });
        break;
      }

      case 'daf:sync': {
        if (!isModerator(actor)) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია საერთო დაფის შეცვლა.',
          });
          return;
        }
        room.syncedDaf = {
          tractateId: ev.tractateId,
          dafId: ev.dafId,
          folioLabel: ev.folioLabel,
          ...(ev.activeSourceRef ? { activeSourceRef: ev.activeSourceRef } : {}),
          ...(ev.highlightWord ? { highlightWord: ev.highlightWord } : {}),
          updatedAt: now,
          updatedByName: actor.name,
        };
        broadcast(room, { type: 'daf:sync', syncedDaf: { ...room.syncedDaf } });
        this.persistInBackground(
          store.updateRoom(room.id, {
            syncedDaf: { ...room.syncedDaf },
            updatedAt: now,
            expiresAt: now + this.roomTtlMs,
          }),
          'daf_sync'
        );
        if (room.rabbiHandle) {
          room.rabbiHandle.activeFolioLabel = ev.folioLabel;
          room.rabbiHandle.sendToBridge({
            type: 'text_realtime',
            text: `Host ${actor.name} switched the shared Vilna Daf to ${ev.folioLabel}${
              ev.activeSourceRef ? ` (source: ${ev.activeSourceRef})` : ''
            }. Follow along smoothly on this page.`,
          });
        }
        break;
      }

      case 'rabbi:start':
        if (!isModerator(actor)) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია AI რაბის სესიის ჩართვა.',
          });
          return;
        }
        this.startRabbiSession(
          room,
          apiKeyOverride,
          ev.passageText,
          ev.userApiKey ?? null,
          false,
          env,
          ev.folioLabel
        );
        break;

      case 'context:attach': {
        if (!isModerator(actor)) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'forbidden',
            message: 'მხოლოდ მასპინძელს შეუძლია წყაროების დამატება ოთახში.',
          });
          return;
        }
        const entry: AttachedContextSource = {
          ...ev.source,
          savedLocally: false,
          addedByName: actor.name,
        };
        room.attachedContexts = [
          entry,
          ...room.attachedContexts.filter((c) => c.id !== entry.id),
        ].slice(0, CHAVRUTA_MAX_CONTEXT_SOURCES);
        broadcast(room, { type: 'context:state', sources: room.attachedContexts });
        pushChatMessage(room, {
          id: generateId('ctx'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${actor.name} ჩუმად დაამატა წყარო „${entry.title}“ კონტექსტში.`,
          timestamp: Date.now(),
        });
        if (room.rabbiHandle) {
          room.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(room.attachedContexts),
          });
        }
        break;
      }

      case 'context:toggle': {
        if (!isModerator(actor)) return;
        room.attachedContexts = room.attachedContexts.map((c) =>
          c.id === ev.id ? { ...c, enabled: ev.enabled } : c
        );
        broadcast(room, { type: 'context:state', sources: room.attachedContexts });
        if (room.rabbiHandle) {
          room.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(room.attachedContexts),
          });
        }
        break;
      }

      case 'context:remove': {
        if (!isModerator(actor)) return;
        room.attachedContexts = room.attachedContexts.filter((c) => c.id !== ev.id);
        broadcast(room, { type: 'context:state', sources: room.attachedContexts });
        if (room.rabbiHandle) {
          room.rabbiHandle.sendToBridge({
            type: 'silent_context',
            text: formatAttachedSourcesForPrompt(room.attachedContexts),
          });
        }
        break;
      }

      case 'visual:show': {
        if (!isModerator(actor)) return;
        const safe = sanitizeVisualArtifact(ev.artifact);
        if (!safe) return;
        room.activeVisual = safe;
        broadcast(room, { type: 'visual:state', artifact: safe });
        break;
      }

      case 'visual:close': {
        if (!isModerator(actor)) return;
        room.activeVisual = null;
        broadcast(room, { type: 'visual:state', artifact: null });
        break;
      }

      case 'research:set_role':
      case 'research:submit_question':
      case 'research:add_argument':
      case 'research:evaluate_argument':
      case 'research:generate_report':
      case 'research:reset': {
        const inFlightQuestionIds = (room.inFlightResearchIds ??= new Set<string>());
        const runSerialized = <T,>(fn: () => Promise<T>): Promise<T> => {
          const prev = room.researchQueue ?? Promise.resolve();
          const next = prev.then(fn, fn);
          room.researchQueue = next.then(
            () => undefined,
            () => undefined,
          );
          return next;
        };
        void handleChavrutaResearchEvent({
          event: ev,
          session: room.researchSession,
          getCurrentSession: () => room.researchSession,
          runSerialized,
          inFlightQuestionIds,
          actor: { id: actor.id, name: actor.name, role: actor.role },
          settings: room.settings,
          lang: room.lang,
          studyLevel: room.studyLevel,
          folioLabel: room.syncedDaf.folioLabel,
          env,
          engineDeps: this.researchEngineDeps,
          now: this.nowFn,
          onState: (next) => {
            room.researchSession = next;
            broadcast(room, { type: 'research:state', session: next });
            if (room.rabbiHandle) {
              const ctx = formatResearchSessionForRabbiPrompt(next);
              if (ctx) {
                room.rabbiHandle.sendToBridge({ type: 'silent_context', text: ctx });
              }
            }
          },
          onStatus: (status, question, errorMessage) => {
            broadcast(room, {
              type: 'research:status',
              status,
              ...(question ? { question } : {}),
              ...(errorMessage ? { errorMessage } : {}),
            });
          },
          onPersist: async (next) => {
            const updatedAt = Math.max(room.updatedAt, next.updatedAt);
            // Persist first: if the store rejects the write, keep the in-memory
            // session unchanged so connected participants cannot observe an
            // update that was never durably committed.
            await this.getStore(env).updateRoom(room.id, {
              researchSession: next,
              updatedAt,
            });
            room.researchSession = next;
            room.updatedAt = updatedAt;
          },
          onError: (code, message) => {
            sendJson(actor.socket, { type: 'error', code, message });
          },
        }).catch((err) => {
          console.error(
            '[chavruta-room-hub] research event failed:',
            err instanceof Error ? err.name : 'unknown',
          );
          sendJson(actor.socket, {
            type: 'error',
            code: 'room_store_unavailable',
            message: 'კვლევის შენახვა ვერ მოხერხდა. ცვლილება არ გამოქვეყნებულა; სცადეთ ხელახლა.',
          });
        });
        break;
      }

      case 'rabbi:stop':
        if (!isModerator(actor)) return;
        this.stopRabbiSession(room, true);
        break;

      case 'rabbi:interrupt':
        if (!isModerator(actor) && room.rabbiState.floorParticipantId !== actor.id) return;
        broadcast(room, { type: 'rabbi:interrupted' });
        break;

      case 'rabbi:ask': {
        if (!isModerator(actor) && !room.settings.allowParticipantAskRabbi) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'rabbi_ask_restricted',
            message: 'ამჟამად მხოლოდ მასპინძელს შეუძლია რაბისთან კითხვის გაგზავნა.',
          });
          return;
        }
        if (!room.rabbiHandle) {
          sendJson(actor.socket, {
            type: 'error',
            code: 'rabbi_offline',
            message: 'ჯერ მასპინძელმა უნდა ჩართოს საერთო AI რაბი.',
          });
          return;
        }
        pushChatMessage(room, {
          id: ev.id,
          senderId: actor.id,
          senderName: actor.name,
          kind: 'rabbi_question',
          text: ev.text,
          timestamp: Date.now(),
        });
        room.rabbiHandle.sendToBridge({
          type: 'client_text',
          text: `[${actor.name}]: ${ev.text}`,
        });
        break;
      }

      case 'rabbi:claim_floor':
        if (!isModerator(actor) && !room.settings.allowParticipantAskRabbi) {
          actor.handRaisedAt = Date.now();
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(actor) });
          return;
        }
        this.setRabbiFloor(room, actor.id);
        break;

      case 'rabbi:release_floor':
        if (room.rabbiState.floorParticipantId === actor.id || isModerator(actor)) {
          this.setRabbiFloor(room, null);
        }
        break;

      case 'rabbi:audio':
        if (!room.rabbiHandle) return;
        if (room.rabbiState.floorParticipantId !== actor.id) return;
        room.rabbiHandle.sendToBridge({ type: 'audio', data: ev.data });
        break;

      case 'rabbi:audio_end':
        if (!room.rabbiHandle) return;
        if (room.rabbiState.floorParticipantId !== actor.id) return;
        room.rabbiHandle.sendToBridge({ type: 'audio_end' });
        break;

      case 'rabbi:snapshot':
        if (!room.rabbiHandle || !isModerator(actor)) return;
        room.rabbiHandle.sendToBridge({
          type: 'video',
          data: ev.data,
          mimeType: 'image/jpeg',
        });
        room.rabbiHandle.sendToBridge({
          type: 'text_realtime',
          text: `Shared Vilna Daf snapshot from host: ${ev.folioLabel}.`,
        });
        break;

      case 'host:grant_floor':
        if (!isModerator(actor)) return;
        this.setRabbiFloor(room, ev.targetId);
        break;

      case 'host:mute_participant': {
        if (!isModerator(actor)) return;
        const target = room.participants.get(ev.targetId);
        if (!target || (target.role === 'host' && actor.role !== 'host')) return;
        target.muted = true;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(target) });
        sendJson(target.socket, { type: 'force:mute' });
        break;
      }

      case 'host:mute_all':
        if (!isModerator(actor)) return;
        for (const p of room.participants.values()) {
          if (p.id === actor.id || p.role === 'host') continue;
          p.muted = true;
          broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(p) });
          sendJson(p.socket, { type: 'force:mute' });
        }
        pushChatMessage(room, {
          id: generateId('sys'),
          senderId: 'system',
          senderName: 'System',
          kind: 'system',
          text: `${actor.name}-მ გააჩუმა ყველა მონაწილე`,
          timestamp: Date.now(),
        });
        break;

      case 'host:set_settings': {
        if (!isModerator(actor)) return;
        const prevAllowScreen = room.settings.allowParticipantScreenShare;
        room.settings = {
          ...room.settings,
          ...ev.settings,
        };
        broadcast(room, { type: 'room:settings', settings: { ...room.settings } });
        this.persistInBackground(
          store.updateRoom(room.id, {
            settings: { ...room.settings },
            updatedAt: now,
          }),
          'host_set_settings'
        );
        if (prevAllowScreen && !room.settings.allowParticipantScreenShare) {
          for (const p of room.participants.values()) {
            if (!isModerator(p) && p.screenSharing) {
              p.screenSharing = false;
              broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(p) });
              sendJson(p.socket, { type: 'force:stop_screen' });
              sendJson(p.socket, {
                type: 'error',
                code: 'screen_share_restricted',
                message: 'მასპინძელმა გამორთო ეკრანის გაზიარების უფლება.',
              });
              this.persistInBackground(
                store.updateParticipant(room.id, p.id, { screenSharing: false, lastSeenAt: now }),
                'restrict_screen_share'
              );
            }
          }
        }
        break;
      }

      case 'host:set_spotlight': {
        if (!isModerator(actor)) return;
        for (const p of room.participants.values()) {
          const shouldSpotlight = ev.targetId !== null && p.id === ev.targetId;
          if (p.isSpotlight !== shouldSpotlight) {
            p.isSpotlight = shouldSpotlight;
            broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(p) });
          }
        }
        break;
      }

      case 'host:set_role': {
        if (!isModerator(actor)) return;
        const target = room.participants.get(ev.targetId);
        if (!target || target.role === 'host') return;
        target.role = ev.role;
        broadcast(room, { type: 'participant:updated', participant: toPublicParticipant(target) });
        this.persistInBackground(
          store.updateParticipant(room.id, target.id, { role: ev.role, lastSeenAt: now }),
          'host_set_role'
        );
        break;
      }

      case 'host:remove_participant': {
        if (!isModerator(actor)) return;
        const target = room.participants.get(ev.targetId);
        if (!target || target.id === actor.id || target.role === 'host') return;
        sendJson(target.socket, { type: 'kicked', reason: 'Removed by room host.' });
        // Give the browser time to process the terminal kick event before the
        // close frame; immediate close can race the queued application message.
        setTimeout(() => {
          try {
            target.socket?.close(4403, 'removed_by_host');
          } catch {
            // ignore
          }
        }, 120);
        this.handleDisconnect(room, target, env);
        break;
      }
    }
  }
}

export function createChavrutaRoomHub(options: ChavrutaRoomHubOptions = {}): ChavrutaRoomHub {
  return new ChavrutaRoomHub(options);
}

const GLOBAL_KEY = '__chavrutaRoomHubInstance__';

export function getChavrutaRoomHub(): ChavrutaRoomHub {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = new ChavrutaRoomHub();
  }
  return g[GLOBAL_KEY] as ChavrutaRoomHub;
}
