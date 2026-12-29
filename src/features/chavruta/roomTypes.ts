import type { ChavrutaStudyLevel, RabbiState } from './chavrutaTypes';
import type { ChavrutaLang } from './chavrutaPrompt';
import type {
  AttachedContextSource,
  DafFocusAction,
  DafFocusCategory,
} from './contextTextTypes';
import type { VisualArtifact, VisualKind, VisualMode } from './visualTypes';
import type {
  ChavrutaAiRole,
  ChavrutaResearchSession,
  ChavrutaResearchStatus,
} from './chavrutaResearchTypes';

export const CHAVRUTA_ROOM_MAX_PARTICIPANTS = 20;
export const CHAVRUTA_ROOM_WS_PATH = '/api/chavruta/room-ws';
export const CHAVRUTA_ROOM_QUERY_PARAM = 'chavrutaRoom';
export const CHAVRUTA_RABBI_IDENTITY_PREFIX = 'rabbi-ai-';

export function getRabbiLiveKitIdentity(roomId: string): string {
  return `${CHAVRUTA_RABBI_IDENTITY_PREFIX}${roomId.trim().toLowerCase()}`;
}

export function isRabbiLiveKitIdentity(identity: string | null | undefined): boolean {
  return typeof identity === 'string' && identity.startsWith(CHAVRUTA_RABBI_IDENTITY_PREFIX);
}

export type RoomVisibility = 'public' | 'private';
export type RoomRole = 'host' | 'cohost' | 'participant';
export type RoomErrorCode =
  | 'room_not_found'
  | 'room_expired'
  | 'room_locked'
  | 'room_full'
  | 'room_store_unavailable'
  | 'livekit_not_configured'
  | 'admin_not_configured'
  | 'forbidden'
  | 'invalid_request'
  | 'unauthorized';
export type RoomRabbiStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'rotating'
  | 'error';

export interface SyncedDafState {
  tractateId: string;
  dafId: string;
  folioLabel: string;
  activeSourceRef?: string | undefined;
  highlightWord?: string | undefined;
  updatedAt: number;
  updatedByName: string;
}

export interface RoomParticipant {
  id: string;
  name: string;
  role: RoomRole;
  muted: boolean;
  videoOn: boolean;
  screenSharing?: boolean | undefined;
  handRaisedAt: number | null;
  isSpotlight: boolean;
  hasRabbiFloor: boolean;
  joinedAt: number;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  kind: 'chat' | 'rabbi_question' | 'system' | 'rabbi_transcript';
  text: string;
  timestamp: number;
}

export interface RoomSettings {
  allowSelfUnmute: boolean;
  allowParticipantAskRabbi: boolean;
  allowParticipantScreenShare: boolean;
  isLocked: boolean;
}

export interface RoomPublicSummary {
  id: string;
  title: string;
  hostName: string;
  participantCount: number;
  maxParticipants: number;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  visibility: RoomVisibility;
  isLocked: boolean;
  dafLabel: string;
  hasRabbiActive: boolean;
  createdAt: number;
}

export interface RoomAdminSummary {
  total: number;
  publicCount: number;
  privateCount: number;
  expiredCount: number;
}

export interface RoomRabbiState {
  status: RoomRabbiStatus;
  expression: RabbiState;
  errorMessage: string | null;
  errorCode?: string | null | undefined;
  floorParticipantId: string | null;
  floorParticipantName: string | null;
  syncedRefLabel: string | null;
  publisherParticipantId?: string | null | undefined;
}

export interface RoomSnapshot {
  id: string;
  title: string;
  visibility: RoomVisibility;
  inviteCode: string;
  maxParticipants: number;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  hostId: string;
  settings: RoomSettings;
  syncedDaf: SyncedDafState;
  participants: RoomParticipant[];
  chat: RoomChatMessage[];
  rabbi: RoomRabbiState;
  attachedContexts?: AttachedContextSource[];
  activeVisual?: VisualArtifact | null;
  researchSession?: ChavrutaResearchSession;
  livekitConfigured: boolean;
  createdAt: number;
}

export interface JoinRoomMediaInfo {
  configured: boolean;
  url?: string | undefined;
  token?: string | undefined;
}

export interface CreateRoomPayload {
  title: string;
  displayName: string;
  visibility: RoomVisibility;
  lang: ChavrutaLang;
  studyLevel: ChavrutaStudyLevel;
  allowSelfUnmute?: boolean;
  allowParticipantAskRabbi?: boolean;
  allowParticipantScreenShare?: boolean;
  initialDaf: {
    tractateId: string;
    dafId: string;
    folioLabel: string;
  };
}

export interface JoinRoomResponse {
  ok: true;
  room: RoomPublicSummary;
  inviteCode: string;
  participantId: string;
  participantToken: string;
  role: RoomRole;
  media: JoinRoomMediaInfo;
}

export type RoomClientEvent =
  | { type: 'chat:send'; id: string; text: string }
  | { type: 'hand:toggle'; raised: boolean }
  | { type: 'media:state'; muted?: boolean; videoOn?: boolean }
  | { type: 'screen:start' }
  | { type: 'screen:stop' }
  | { type: 'rtc:offer'; targetId: string; sdp: string; kind: 'screen' }
  | { type: 'rtc:answer'; targetId: string; sdp: string; kind: 'screen' }
  | {
      type: 'rtc:ice';
      targetId: string;
      candidate: string;
      sdpMid?: string | null;
      sdpMLineIndex?: number | null;
      kind: 'screen';
    }
  | { type: 'daf:sync'; tractateId: string; dafId: string; folioLabel: string; activeSourceRef?: string; highlightWord?: string }
  | { type: 'rabbi:start'; passageText?: string; userApiKey?: string; folioLabel?: string }
  | { type: 'rabbi:stop' }
  | { type: 'rabbi:interrupt' }
  | { type: 'rabbi:ask'; id: string; text: string }
  | { type: 'rabbi:audio'; data: string }
  | { type: 'rabbi:audio_end' }
  | { type: 'rabbi:snapshot'; data: string; folioLabel: string }
  | { type: 'rabbi:claim_floor' }
  | { type: 'rabbi:release_floor' }
  | { type: 'host:grant_floor'; targetId: string | null }
  | { type: 'host:mute_participant'; targetId: string }
  | { type: 'host:mute_all' }
  | { type: 'host:set_settings'; settings: Partial<RoomSettings> }
  | { type: 'host:set_spotlight'; targetId: string | null }
  | { type: 'host:set_role'; targetId: string; role: 'cohost' | 'participant' }
  | { type: 'host:remove_participant'; targetId: string }
  | { type: 'context:attach'; source: AttachedContextSource }
  | { type: 'context:toggle'; id: string; enabled: boolean }
  | { type: 'context:remove'; id: string }
  | { type: 'visual:show'; artifact: VisualArtifact }
  | { type: 'visual:close' }
  | { type: 'research:set_role'; role: ChavrutaAiRole }
  | { type: 'research:submit_question'; id: string; text: string; userApiKey?: string }
  | { type: 'research:add_argument'; id: string; text: string; citedRefs?: string[] }
  | { type: 'research:evaluate_argument'; argumentId: string }
  | { type: 'research:generate_report' }
  | { type: 'research:reset' }
  | { type: 'host:delete_room' }
  | { type: 'room:leave' }
  | { type: 'sync:participants' }
  | { type: 'ping' };

export type RoomServerEvent =
  | { type: 'room:init'; snapshot: RoomSnapshot; selfId: string }
  | {
      type: 'room_state';
      snapshot: RoomSnapshot;
      selfId?: string;
      reason?: 'init' | 'reconnect' | 'sync' | 'mutation';
    }
  | { type: 'participant:joined'; participant: RoomParticipant }
  | { type: 'participant_joined'; participant: RoomParticipant }
  | { type: 'participant:left'; participantId: string; newHostId?: string }
  | { type: 'participant_left'; participantId: string; newHostId?: string }
  | { type: 'participant:updated'; participant: RoomParticipant }
  | { type: 'participant_updated'; participant: RoomParticipant }
  | { type: 'room:settings'; settings: RoomSettings }
  | { type: 'daf:sync'; syncedDaf: SyncedDafState }
  | { type: 'chat:message'; message: RoomChatMessage }
  | { type: 'chat_message'; message: RoomChatMessage }
  | {
      type: 'hand_raise';
      participantId: string;
      raised: boolean;
      handRaisedAt: number | null;
    }
  | { type: 'rabbi:status'; status: RoomRabbiStatus; errorMessage?: string | null; errorCode?: string | null }
  | { type: 'rabbi:state'; state: RabbiState }
  | { type: 'rabbi:floor'; participantId: string | null; participantName: string | null }
  | { type: 'rabbi:publisher'; publisherParticipantId: string | null }
  | { type: 'rabbi:audio'; data: string }
  | { type: 'rabbi:interrupted' }
  | { type: 'rabbi:navigate_source'; ref: string; kind: string; mode: string }
  | {
      type: 'rabbi:focus_section';
      category: DafFocusCategory;
      query?: string;
      label?: string;
      action: DafFocusAction;
    }
  | {
      type: 'rabbi:visual';
      kind: VisualKind;
      mode: VisualMode;
      topic: string;
      prompt: string;
    }
  | { type: 'visual:state'; artifact: VisualArtifact | null }
  | { type: 'context:state'; sources: AttachedContextSource[] }
  | { type: 'research:state'; session: ChavrutaResearchSession }
  | {
      type: 'research:status';
      status: ChavrutaResearchStatus;
      errorMessage?: string | null;
      version?: number;
    }
  | { type: 'rtc:offer'; fromId: string; sdp: string; kind: 'screen' }
  | { type: 'rtc:answer'; fromId: string; sdp: string; kind: 'screen' }
  | {
      type: 'rtc:ice';
      fromId: string;
      candidate: string;
      sdpMid?: string | null;
      sdpMLineIndex?: number | null;
      kind: 'screen';
    }
  | { type: 'force:mute' }
  | { type: 'force:stop_screen' }
  | { type: 'error'; message: string; code?: string }
  | { type: 'kicked'; reason?: string }
  | { type: 'pong'; ts?: number };

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? ' ' : input[i]!;
  }
  return out;
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).replace(/\s+/g, ' ').trim().slice(0, 48);
}

export function sanitizeRoomTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).replace(/\s+/g, ' ').trim().slice(0, 1200);
}

export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9-\s]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase()
    .slice(0, 16);
  const compact = cleaned.replace(/-/g, '');
  if (/^[A-Z0-9]{8}$/.test(compact)) {
    return `${compact.slice(0, 4)}-${compact.slice(4)}`;
  }
  return cleaned;
}

export function getParticipantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

/**
 * Verified production Cloudflare Worker origin already used by this repository
 * for real-time WebSocket relay (`useGeminiLiveChavruta.ts`).
 */
export const DEFAULT_CHAVRUTA_BACKUP_ORIGIN =
  'https://daf-reference-compass-next.investingeorgia2022.workers.dev';

/**
 * Resolves the configured HTTPS backup origin (from VITE_CHAVRUTA_ALT_INVITE_ORIGIN
 * if provided and valid, otherwise the verified Cloudflare Worker origin).
 */
export function getConfiguredBackupOrigin(overrideOrigin?: string): string {
  const envRaw =
    overrideOrigin !== undefined
      ? overrideOrigin
      : ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[
          'VITE_CHAVRUTA_ALT_INVITE_ORIGIN'
        ] ?? '');
  const candidate = (envRaw || DEFAULT_CHAVRUTA_BACKUP_ORIGIN).trim();
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fall through to verified default
  }
  return DEFAULT_CHAVRUTA_BACKUP_ORIGIN;
}

export function buildRoomInviteUrl(inviteCode: string): string {
  if (typeof window === 'undefined') return `?${CHAVRUTA_ROOM_QUERY_PARAM}=${encodeURIComponent(inviteCode)}`;
  const url = new URL(window.location.href);
  url.searchParams.set(CHAVRUTA_ROOM_QUERY_PARAM, inviteCode);
  return url.toString();
}

/**
 * Builds an explicit manual backup URL on the verified production origin
 * preserving the invite code (or current room query param) with zero redirects.
 */
export function buildRoomBackupInviteUrl(
  inviteCode?: string,
  backupOriginOverride?: string
): string {
  const origin = getConfiguredBackupOrigin(backupOriginOverride);
  const url = new URL(origin);
  if (typeof window !== 'undefined') {
    try {
      const current = new URL(window.location.href);
      url.pathname = current.pathname || '/';
      current.searchParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });
    } catch {
      // Keep root path
    }
  }
  if (inviteCode && inviteCode.trim()) {
    url.searchParams.set(CHAVRUTA_ROOM_QUERY_PARAM, inviteCode.trim());
  }
  return url.toString();
}

export function extractInviteCodeFromInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Preserve direct room IDs (e.g. rm_1a2b3c4d5e6f)
  if (/^rm_[a-f0-9]{6,32}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  // Support full URLs (https://.../?chavrutaRoom=ABCD-1234), relative queries (?chavrutaRoom=...), or hash params.
  const queryMatch = trimmed.match(new RegExp(`[?&#]${CHAVRUTA_ROOM_QUERY_PARAM}=([^&#\\s]+)`, 'i'));
  if (queryMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(queryMatch[1]).trim();
      return /^rm_[a-f0-9]{6,32}$/i.test(decoded)
        ? decoded.toLowerCase()
        : normalizeInviteCode(decoded);
    } catch {
      return normalizeInviteCode(queryMatch[1]);
    }
  }

  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get(CHAVRUTA_ROOM_QUERY_PARAM)?.trim();
    if (param) {
      return /^rm_[a-f0-9]{6,32}$/i.test(param)
        ? param.toLowerCase()
        : normalizeInviteCode(param);
    }
  } catch {
    // Not a full URL; fall through to bare invite code normalization.
  }

  return normalizeInviteCode(trimmed);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for sandboxed iframes or restricted mobile contexts.
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function canParticipantShareScreen(
  participant: Pick<RoomParticipant, 'role'> | null | undefined,
  settings: Pick<RoomSettings, 'allowParticipantScreenShare'>
): boolean {
  if (!participant) return false;
  if (participant.role === 'host' || participant.role === 'cohost') return true;
  return settings.allowParticipantScreenShare !== false;
}

