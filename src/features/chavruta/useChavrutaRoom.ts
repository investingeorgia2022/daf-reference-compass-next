import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionQuality,
  ConnectionState,
  Room as LiveKitRoom,
  RoomEvent,
  Track,
  createLocalVideoTrack,
  type LocalVideoTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteVideoTrack,
} from 'livekit-client';
import {
  PcmPlaybackQueue,
  capturePdfCanvasSnapshotJpeg,
  captureVideoFrameJpeg,
  startMicPcmCapture,
  type MicCaptureController,
} from './audioPcm';
import {
  dispatchChavrutaDafFocus,
  loadDafSyncEnabled,
  type AttachedContextSource,
} from './contextTextTypes';
import {
  CHAVRUTA_ROOM_WS_PATH,
  canParticipantShareScreen,
  isRabbiLiveKitIdentity,
  type JoinRoomMediaInfo,
  type JoinRoomResponse,
  type RoomChatMessage,
  type RoomClientEvent,
  type RoomParticipant,
  type RoomRabbiState,
  type RoomServerEvent,
  type RoomSettings,
  type RoomSnapshot,
  type SyncedDafState,
} from './roomTypes';
import type { RabbiState } from './chavrutaTypes';
import {
  sanitizeVisualArtifact,
  validateVisualToolArgs,
  type VisualKind,
  type VisualRequest,
} from './visualTypes';
import { makeVisualId, useVisualStudio } from './useVisualStudio';
import {
  classifyLiveKitConnectError,
  classifyMediaError,
  getRoomStrings,
} from './chavrutaRoomI18n';
import { RabbiLiveKitPublisher } from './rabbiLiveKitPublisher';

export type RoomConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'kicked';

export type RoomQualityLevel = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';

/** Ignore close events from superseded sockets after a reconnect has already opened. */
export function isCurrentChavrutaRoomSocket(
  activeSocket: WebSocket | null,
  closingSocket: WebSocket
): boolean {
  return activeSocket === closingSocket;
}

/** Bounded exponential backoff for recovering the Chavruta LiveKit transport. */
export function getChavrutaLiveKitReconnectDelay(attempt: number): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  return Math.min(1_000 * 2 ** Math.min(safeAttempt, 5), 30_000);
}

function screenIceQueueKey(participantId: string, peerSide: 'incoming' | 'outgoing'): string {
  return `${participantId}:${peerSide}`;
}

export interface ActiveRoomCredentials {
  roomId: string;
  inviteCode: string;
  participantId: string;
  participantToken: string;
  reclaimToken?: string;
  displayName: string;
  initialMuted: boolean;
  initialVideoOn: boolean;
  media: JoinRoomMediaInfo;
}

export interface UseChavrutaRoomOptions {
  uiLang?: string;
  onRemoteDafSync?: (syncedDaf: SyncedDafState) => void;
  onRemoteNavigateSource?: (ref: string, kind: string, mode: string) => void;
  onKicked?: (reason?: string) => void;
  onCredentialsRefreshed?: (next: ActiveRoomCredentials) => void;
}

function makeClientId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const ROOM_SCREEN_RABBI_INTERVAL_MS = 1500;

export function buildChavrutaRoomWsUrl(
  creds: Pick<ActiveRoomCredentials, 'roomId' | 'participantId' | 'participantToken'>,
  overrides?: {
    relayUrl?: string | undefined;
    protocol?: string | undefined;
    host?: string | undefined;
  }
): string {
  const envRelay = (
    overrides?.relayUrl !== undefined
      ? overrides.relayUrl
      : (import.meta.env?.['VITE_CHAVRUTA_ROOM_WS_RELAY_URL'] as string | undefined) ?? ''
  ).trim();
  const winLoc = typeof window !== 'undefined' ? window.location : undefined;
  const resolvedHost = (overrides?.host ?? winLoc?.host ?? '').trim();
  const proto = (overrides?.protocol ?? winLoc?.protocol ?? 'https:') === 'http:' ? 'ws:' : 'wss:';

  let base: string;
  if (envRelay) {
    base = envRelay;
  } else if (resolvedHost) {
    base = `${proto}//${resolvedHost}${CHAVRUTA_ROOM_WS_PATH}`;
  } else {
    return '';
  }

  try {
    const url = new URL(base);
    url.searchParams.set('roomId', creds.roomId);
    url.searchParams.set('participantId', creds.participantId);
    url.searchParams.set('token', creds.participantToken);
    return url.toString();
  } catch {
    return '';
  }
}

export const CHAVRUTA_LIVEKIT_TOKEN_PATH = '/api/chavruta/livekit-token';
export const CHAVRUTA_RABBI_LIVEKIT_TOKEN_PATH = '/api/chavruta/rabbi-livekit-token';

export type LiveKitTokenRequestResult =
  | { ok: true; url: string; token: string; room?: string; role?: string }
  | { ok: false; unconfigured: true }
  | { ok: false; unconfigured: false; message: string };

export async function requestLiveKitToken(
  creds: Pick<ActiveRoomCredentials, 'roomId' | 'participantId' | 'participantToken'>,
  fetchImpl: typeof fetch = fetch,
  lang?: string
): Promise<LiveKitTokenRequestResult> {
  const s = getRoomStrings(lang);
  try {
    const res = await fetchImpl(CHAVRUTA_LIVEKIT_TOKEN_PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${creds.participantToken}`,
      },
      body: JSON.stringify({
        roomId: creds.roomId,
        participantId: creds.participantId,
      }),
    });

    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          url?: string;
          token?: string;
          room?: string;
          role?: string;
          code?: string;
          message?: string;
        }
      | null;

    if (res.status === 503 && data?.code === 'livekit_not_configured') {
      return { ok: false, unconfigured: true };
    }

    if (!res.ok || !data?.ok || !data.url || !data.token) {
      const detail = data?.code || `HTTP ${res.status}`;
      return {
        ok: false,
        unconfigured: false,
        message: s.errLiveKitTokenUnavailable(detail),
      };
    }

    return {
      ok: true,
      url: data.url,
      token: data.token,
      ...(typeof data.room === 'string' ? { room: data.room } : {}),
      ...(typeof data.role === 'string' ? { role: data.role } : {}),
    };
  } catch {
    return {
      ok: false,
      unconfigured: false,
      message: s.errLiveKitTokenUnreachable,
    };
  }
}

function mapConnectionQuality(quality: ConnectionQuality): RoomQualityLevel {
  switch (quality) {
    case ConnectionQuality.Excellent:
      return 'excellent';
    case ConnectionQuality.Good:
      return 'good';
    case ConnectionQuality.Poor:
      return 'poor';
    case ConnectionQuality.Lost:
      return 'lost';
    default:
      return 'unknown';
  }
}

function logLk(level: 'info' | 'warn', event: string, details?: Record<string, unknown>): void {
  const logger = level === 'warn' ? console.warn : console.info;
  if (details) {
    logger(`[chavruta-lk] ${event} ${JSON.stringify(details)}`);
  } else {
    logger(`[chavruta-lk] ${event}`);
  }
}

function safeUrlHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host;
  } catch {
    return 'invalid';
  }
}

async function probeCameraPermissionState(): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unsupported';
  }
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}

async function enableAndPublishCamera(
  lk: LiveKitRoom,
  deviceId: string | undefined,
  phase: 'initial' | 'toggle' | 'reconnected'
): Promise<LocalVideoTrack | null> {
  const permission = await probeCameraPermissionState();
  logLk('info', 'camera_permission_state', { phase, permission });

  const captureOpts = deviceId ? { deviceId } : undefined;

  logLk('info', 'camera_enable_start', {
    phase,
    hasDeviceId: Boolean(deviceId),
  });

  let primaryErr: unknown = null;
  const maxAttempts = phase === 'initial' ? 3 : 1;
  const retryDelaysMs = [280, 560];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const camPub = await lk.localParticipant.setCameraEnabled(true, captureOpts);
      const localVid =
        (camPub?.videoTrack as LocalVideoTrack | undefined) ??
        (lk.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as
          | LocalVideoTrack
          | undefined) ??
        null;
      if (localVid) {
        const mt = localVid.mediaStreamTrack;
        logLk('info', 'camera_publish_ok', {
          phase,
          attempt,
          method: 'setCameraEnabled',
          trackSid: camPub?.trackSid ?? null,
          muted: camPub?.isMuted ?? mt?.muted ?? false,
          readyState: mt?.readyState ?? 'missing',
        });
        return localVid;
      }
      logLk('warn', 'camera_set_enabled_no_track', { phase, attempt });
    } catch (err) {
      primaryErr = err;
      const errName = err instanceof Error ? err.name : 'unknown';
      logLk('warn', 'camera_set_enabled_failed', {
        phase,
        attempt,
        name: errName,
        message: err instanceof Error ? err.message.slice(0, 120) : String(err).slice(0, 120),
      });
      // Only fall back / retry on transient hardware-busy or constraint errors
      // (never bypass explicit NotAllowedError / NotFoundError).
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError'
      ) {
        throw err;
      }
      const isBusyOrTransient =
        errName === 'NotReadableError' ||
        errName === 'AbortError' ||
        errName === 'TrackStartError';
      if (isBusyOrTransient && attempt < maxAttempts - 1) {
        const waitMs = retryDelaysMs[attempt] ?? 450;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
    }
    break;
  }

  // Fallback: explicitly create and publish a local video track without strict constraints
  logLk('info', 'camera_fallback_create_start', { phase });
  try {
    const track = await createLocalVideoTrack(deviceId ? { deviceId } : {});
    const mt = track.mediaStreamTrack;
    logLk('info', 'camera_track_created', {
      phase,
      readyState: mt?.readyState ?? 'missing',
      muted: mt?.muted ?? false,
    });
    const pub = await lk.localParticipant.publishTrack(track, {
      source: Track.Source.Camera,
    });
    logLk('info', 'camera_publish_ok', {
      phase,
      method: 'createLocalVideoTrack+publishTrack',
      trackSid: pub?.trackSid ?? null,
      muted: pub?.isMuted ?? mt?.muted ?? false,
      readyState: mt?.readyState ?? 'missing',
    });
    return track;
  } catch (fallbackErr) {
    logLk('warn', 'camera_publish_failed', {
      phase,
      name: fallbackErr instanceof Error ? fallbackErr.name : 'unknown',
      message:
        fallbackErr instanceof Error
          ? fallbackErr.message.slice(0, 120)
          : String(fallbackErr).slice(0, 120),
    });
    throw primaryErr ?? fallbackErr;
  }
}

/** Keep a device selection only while that physical input is still present. */
export function resolveChavrutaDeviceSelection(
  devices: Array<Pick<MediaDeviceInfo, 'deviceId'>>,
  selectedDeviceId: string
): string {
  if (!selectedDeviceId || devices.some((device) => device.deviceId === selectedDeviceId)) {
    return selectedDeviceId;
  }
  return devices.find((device) => device.deviceId === 'default')?.deviceId ??
    devices[0]?.deviceId ??
    '';
}

export function useChavrutaRoom(options: UseChavrutaRoomOptions = {}) {
  const [credentials, setCredentials] = useState<ActiveRoomCredentials | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RoomConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [roomMeta, setRoomMeta] = useState<Omit<
    RoomSnapshot,
    'participants' | 'chat' | 'rabbi' | 'settings' | 'syncedDaf'
  > | null>(null);
  const [settings, setSettings] = useState<RoomSettings>({
    allowSelfUnmute: true,
    allowParticipantAskRabbi: true,
    allowParticipantScreenShare: true,
    isLocked: false,
  });
  const [syncedDaf, setSyncedDaf] = useState<SyncedDafState | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [chat, setChat] = useState<RoomChatMessage[]>([]);
  const [rabbi, setRabbi] = useState<RoomRabbiState>({
    status: 'disconnected',
    expression: 'listening',
    errorMessage: null,
    errorCode: null,
    floorParticipantId: null,
    floorParticipantName: null,
    syncedRefLabel: null,
  });
  const [selfId, setSelfId] = useState<string | null>(null);
  const [followHost, setFollowHost] = useState<boolean>(true);
  const [isMicOn, setIsMicOn] = useState<boolean>(false);
  const [isCameraOn, setIsCameraOn] = useState<boolean>(false);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [screenShareMode, setScreenShareMode] = useState<'none' | 'livekit' | 'webrtc'>('none');
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenShares, setRemoteScreenShares] = useState<Map<string, MediaStreamTrack>>(
    () => new Map()
  );
  const [isSpeakingToRabbi, setIsSpeakingToRabbi] = useState<boolean>(false);
  const [isRabbiSpeaking, setIsRabbiSpeaking] = useState<boolean>(false);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(new Set());
  const [livekitConnected, setLivekitConnected] = useState<boolean>(false);
  const [livekitConnecting, setLivekitConnecting] = useState<boolean>(false);
  const [livekitQuality, setLivekitQuality] = useState<RoomQualityLevel>('unknown');
  const [rabbiPublisherRetryVersion, setRabbiPublisherRetryVersion] = useState(0);
  const [roomConnectedAt, setRoomConnectedAt] = useState<number | null>(null);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [localLiveKitVideoTrack, setLocalLiveKitVideoTrack] = useState<LocalVideoTrack | null>(null);
  const [localVideoMuted, setLocalVideoMuted] = useState<boolean>(false);
  const [remoteVideoTracks, setRemoteVideoTracks] = useState<Map<string, MediaStreamTrack>>(
    () => new Map()
  );
  const [remoteLiveKitVideoTracks, setRemoteLiveKitVideoTracks] = useState<
    Map<string, RemoteVideoTrack>
  >(() => new Map());
  const [remoteVideoTrackVersions, setRemoteVideoTrackVersions] = useState<Map<string, number>>(
    () => new Map()
  );
  const [remoteVideoMutedIds, setRemoteVideoMutedIds] = useState<Set<string>>(() => new Set());
  const [remoteLiveKitScreenTracks, setRemoteLiveKitScreenTracks] = useState<
    Map<string, RemoteVideoTrack>
  >(() => new Map());
  const [availableAudioInputs, setAvailableAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [availableVideoInputs, setAvailableVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState<string>('');
  const [selectedVideoInputId, setSelectedVideoInputId] = useState<string>('');
  const [attachedContexts, setAttachedContexts] = useState<AttachedContextSource[]>([]);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const wsEverOpenedRef = useRef<boolean>(false);
  const livekitRef = useRef<LiveKitRoom | null>(null);
  const livekitConnectedRef = useRef<boolean>(false);
  const livekitConnectingPromiseRef = useRef<Promise<void> | null>(null);
  const livekitReconnectTimerRef = useRef<number | null>(null);
  const livekitReconnectAttemptRef = useRef(0);
  const livekitReconnectCallbackRef = useRef<((creds: ActiveRoomCredentials) => void) | null>(null);
  const uiLangRef = useRef<string | undefined>(options.uiLang);
  const localPreviewStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenPreviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenRabbiTimerRef = useRef<number | null>(null);
  const outgoingScreenPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const incomingScreenPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, Array<{ candidate: RTCIceCandidateInit; negotiationId?: string }>>>(new Map());
  const outgoingScreenNegotiationsRef = useRef<Map<string, string>>(new Map());
  const incomingScreenNegotiationsRef = useRef<Map<string, string>>(new Map());
  const participantsRef = useRef<RoomParticipant[]>(participants);
  const selfIdRef = useRef<string | null>(selfId);
  const settingsRef = useRef<RoomSettings>(settings);
  const rabbiStatusRef = useRef<RoomRabbiState['status']>(rabbi.status);
  const syncedDafRef = useRef<SyncedDafState | null>(syncedDaf);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const rabbiMicRef = useRef<MicCaptureController | null>(null);
  const rabbiMicStartGenerationRef = useRef(0);
  const rabbiMicStartingRef = useRef(false);
  const rabbiPublisherRef = useRef<RabbiLiveKitPublisher | null>(null);
  const rabbiPublisherRetryTimerRef = useRef<number | null>(null);
  const rabbiPublisherRetryAttemptRef = useRef(0);
  const rabbiLiveKitTrackActiveRef = useRef<boolean>(false);
  const audioLevelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const bargeInListenersRef = useRef<Set<() => void>>(new Set());
  const audioLevelRef = useRef<number>(0);
  const manualLeaveRef = useRef<boolean>(false);
  const activeRoomIdRef = useRef<string | null>(null);
  const credentialsRef = useRef<ActiveRoomCredentials | null>(credentials);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const autoRejoinAttemptedRef = useRef<boolean>(false);
  const rejoinInFlightRef = useRef<
    Promise<
      | { ok: true; creds: ActiveRoomCredentials }
      | { ok: false; fatal: true; message: string }
      | { ok: false; fatal: false }
    > | null
  >(null);
  const recentlyLeftIdsRef = useRef<Map<string, number>>(new Map());
  const isMicOnRef = useRef<boolean>(isMicOn);
  const isCameraOnRef = useRef<boolean>(isCameraOn);
  const initialCameraPendingRef = useRef<boolean>(false);
  const followHostRef = useRef<boolean>(followHost);
  const onRemoteDafSyncRef = useRef(options.onRemoteDafSync);
  const onRemoteNavigateSourceRef = useRef(options.onRemoteNavigateSource);
  const onKickedRef = useRef(options.onKicked);
  const onCredentialsRefreshedRef = useRef(options.onCredentialsRefreshed);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);
  const mediaDeviceRefreshVersionRef = useRef(0);
  const selectedAudioInputIdRef = useRef<string>(selectedAudioInputId);
  const selectedVideoInputIdRef = useRef<string>(selectedVideoInputId);

  isMicOnRef.current = isMicOn;
  isCameraOnRef.current = isCameraOn;
  followHostRef.current = followHost;
  livekitConnectedRef.current = livekitConnected;
  selectedAudioInputIdRef.current = selectedAudioInputId;
  selectedVideoInputIdRef.current = selectedVideoInputId;
  uiLangRef.current = options.uiLang;
  participantsRef.current = participants;
  selfIdRef.current = selfId;
  credentialsRef.current = credentials;
  settingsRef.current = settings;
  rabbiStatusRef.current = rabbi.status;
  syncedDafRef.current = syncedDaf;
  onRemoteDafSyncRef.current = options.onRemoteDafSync;
  onRemoteNavigateSourceRef.current = options.onRemoteNavigateSource;
  onKickedRef.current = options.onKicked;
  onCredentialsRefreshedRef.current = options.onCredentialsRefreshed;

  const roomMetaLangRef = useRef<string>(roomMeta?.lang || 'ka');
  roomMetaLangRef.current = roomMeta?.lang || 'ka';
  const visualRef = useRef<ReturnType<typeof useVisualStudio> | null>(null);

  const emitAudioLevel = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    audioLevelRef.current = clamped;
    for (const listener of audioLevelListenersRef.current) {
      try {
        listener(clamped);
      } catch {
        // ignore animation listener errors
      }
    }
  }, []);

  const emitBargeIn = useCallback(() => {
    for (const listener of bargeInListenersRef.current) {
      try {
        listener();
      } catch {
        // ignore animation listener errors
      }
    }
  }, []);

  const subscribeRabbiAudioLevel = useCallback((listener: (level: number) => void) => {
    audioLevelListenersRef.current.add(listener);
    listener(audioLevelRef.current);
    return () => {
      audioLevelListenersRef.current.delete(listener);
    };
  }, []);

  const subscribeRabbiBargeIn = useCallback((listener: () => void) => {
    bargeInListenersRef.current.add(listener);
    return () => {
      bargeInListenersRef.current.delete(listener);
    };
  }, []);

  const sendEvent = useCallback((event: RoomClientEvent): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(event));
      return true;
    } catch {
      return false;
    }
  }, []);

  const isCurrentUserModerator = useCallback(() => {
    const self = participantsRef.current.find((p) => p.id === selfIdRef.current);
    return self?.role === 'host' || self?.role === 'cohost';
  }, []);

  const visual = useVisualStudio({
    lang: roomMeta?.lang || 'ka',
    getFolioLabel: () => syncedDafRef.current?.folioLabel || '',
    onArtifactGenerated: (artifact) => {
      if (isCurrentUserModerator()) {
        sendEvent({ type: 'visual:show', artifact });
      }
    },
    onStudioClosed: () => {
      if (isCurrentUserModerator()) {
        sendEvent({ type: 'visual:close' });
      }
    },
  });
  visualRef.current = visual;

  const stopRabbiMic = useCallback(async () => {
    // Invalidate any getUserMedia request still waiting on the browser permission prompt.
    rabbiMicStartGenerationRef.current += 1;
    rabbiMicStartingRef.current = false;
    setIsSpeakingToRabbi(false);
    const active = rabbiMicRef.current;
    rabbiMicRef.current = null;
    if (active) {
      await active.stop().catch(() => undefined);
      sendEvent({ type: 'rabbi:audio_end' });
    }
  }, [sendEvent]);

  const stopLocalPreviewStream = useCallback(() => {
    const s = localPreviewStreamRef.current;
    localPreviewStreamRef.current = null;
    if (s) {
      for (const track of s.getTracks()) {
        track.stop();
      }
    }
    setLocalVideoStream(null);
  }, []);

  const stopScreenRabbiPump = useCallback(() => {
    if (screenRabbiTimerRef.current !== null) {
      window.clearInterval(screenRabbiTimerRef.current);
      screenRabbiTimerRef.current = null;
    }
    if (screenPreviewVideoRef.current) {
      screenPreviewVideoRef.current.srcObject = null;
      screenPreviewVideoRef.current = null;
    }
  }, []);

  const closePeerMap = useCallback((map: Map<string, RTCPeerConnection>) => {
    for (const pc of map.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    map.clear();
  }, []);

  const stopWebRtcScreenPeers = useCallback(() => {
    closePeerMap(outgoingScreenPeersRef.current);
    closePeerMap(incomingScreenPeersRef.current);
    outgoingScreenNegotiationsRef.current.clear();
    incomingScreenNegotiationsRef.current.clear();
    pendingIceRef.current.clear();
  }, [closePeerMap]);

  const stopScreenShareInternal = useCallback(
    async (notifyServer: boolean) => {
      stopScreenRabbiPump();
      const s = localScreenStreamRef.current;
      localScreenStreamRef.current = null;
      if (s) {
        for (const track of s.getTracks()) {
          track.onended = null;
          track.stop();
        }
      }
      if (livekitRef.current && livekitConnectedRef.current) {
        await livekitRef.current.localParticipant.setScreenShareEnabled(false).catch(() => undefined);
      }
      for (const participantId of outgoingScreenPeersRef.current.keys()) {
        pendingIceRef.current.delete(screenIceQueueKey(participantId, 'outgoing'));
        outgoingScreenNegotiationsRef.current.delete(participantId);
      }
      closePeerMap(outgoingScreenPeersRef.current);
      setLocalScreenStream(null);
      setIsScreenSharing(false);
      setScreenShareMode('none');
      if (notifyServer) {
        sendEvent({ type: 'screen:stop' });
      }
    },
    [closePeerMap, sendEvent, stopScreenRabbiPump]
  );

  const sendWebRtcOfferForScreen = useCallback(
    async (targetId: string, stream: MediaStream) => {
      if (typeof RTCPeerConnection === 'undefined') return;
      const existing = outgoingScreenPeersRef.current.get(targetId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }
      // Do not let candidates queued for a superseded outgoing negotiation leak into its replacement.
      pendingIceRef.current.delete(screenIceQueueKey(targetId, 'outgoing'));
      const negotiationId = crypto.randomUUID();
      outgoingScreenNegotiationsRef.current.set(targetId, negotiationId);
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
      outgoingScreenPeersRef.current.set(targetId, pc);

      for (const track of stream.getVideoTracks()) {
        pc.addTrack(track, stream);
      }

      pc.onicecandidate = (evt) => {
        if (outgoingScreenPeersRef.current.get(targetId) !== pc) return;
        if (!evt.candidate) return;
        sendEvent({
          type: 'rtc:ice',
          targetId,
          candidate: evt.candidate.candidate,
          sdpMid: evt.candidate.sdpMid,
          sdpMLineIndex: evt.candidate.sdpMLineIndex,
          kind: 'screen',
          peerSide: 'incoming',
          negotiationId,
        });
      };

      pc.onconnectionstatechange = () => {
        if (outgoingScreenPeersRef.current.get(targetId) !== pc) return;
        if (pc.connectionState === 'failed') {
          setMediaNotice(
            'პირდაპირი ეკრანის გაზიარება შეფერხდა ამ ქსელზე. სრული მხარდაჭერისთვის დაამატეთ LiveKit.'
          );
        }
      };

      try {
        const offer = await pc.createOffer();
        if (outgoingScreenPeersRef.current.get(targetId) !== pc) return;
        await pc.setLocalDescription(offer);
        if (outgoingScreenPeersRef.current.get(targetId) !== pc) return;
        if (offer.sdp) {
          sendEvent({ type: 'rtc:offer', targetId, negotiationId, sdp: offer.sdp, kind: 'screen' });
        }
      } catch {
        pc.close();
        if (outgoingScreenPeersRef.current.get(targetId) === pc) {
          outgoingScreenPeersRef.current.delete(targetId);
          if (outgoingScreenNegotiationsRef.current.get(targetId) === negotiationId) {
            outgoingScreenNegotiationsRef.current.delete(targetId);
          }
          pendingIceRef.current.delete(screenIceQueueKey(targetId, 'outgoing'));
        }
      }
    },
    [sendEvent]
  );

  const ensurePlaybackQueue = useCallback(() => {
    if (!playbackRef.current) {
      playbackRef.current = new PcmPlaybackQueue((playing, level) => {
        setIsRabbiSpeaking(playing);
        emitAudioLevel(playing ? level : 0);
      });
    }
    return playbackRef.current;
  }, [emitAudioLevel]);

  const refreshMediaDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    const refreshVersion = ++mediaDeviceRefreshVersionRef.current;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      // Rapid plug/unplug events can resolve enumeration out of order. Only
      // the newest snapshot may change selected devices or active media state.
      if (refreshVersion !== mediaDeviceRefreshVersionRef.current) return;
      const audios = devices.filter((d) => d.kind === 'audioinput');
      const videos = devices.filter((d) => d.kind === 'videoinput');
      setAvailableAudioInputs(audios);
      setAvailableVideoInputs(videos);

      // A selected device can disappear while a room is active (USB/Bluetooth
      // unplug, headset power-off). Move to an available input rather than
      // keeping a dead device ID in the selector and capture pipeline.
      const previousAudioId = selectedAudioInputIdRef.current;
      const previousVideoId = selectedVideoInputIdRef.current;
      const nextAudioId = resolveChavrutaDeviceSelection(audios, previousAudioId);
      const nextVideoId = resolveChavrutaDeviceSelection(videos, previousVideoId);
      if (nextAudioId !== previousAudioId) {
        selectedAudioInputIdRef.current = nextAudioId;
        setSelectedAudioInputId(nextAudioId);
      }
      if (nextVideoId !== previousVideoId) {
        selectedVideoInputIdRef.current = nextVideoId;
        setSelectedVideoInputId(nextVideoId);
      }

      const activeRoom = livekitRef.current;
      if (activeRoom && livekitConnectedRef.current) {
        if (!nextAudioId && previousAudioId && isMicOnRef.current) {
          try {
            await activeRoom.localParticipant.setMicrophoneEnabled(false);
          } catch {
            // The physical device may already have disappeared from the browser.
          }
          if (livekitRef.current === activeRoom) {
            isMicOnRef.current = false;
            setIsMicOn(false);
            sendEvent({ type: 'media:state', muted: true });
            setMediaNotice(getRoomStrings(uiLangRef.current).errDeviceUnsupported);
          }
        } else if (nextAudioId && nextAudioId !== previousAudioId && isMicOnRef.current) {
          void activeRoom.switchActiveDevice('audioinput', nextAudioId).catch(() => {
            if (livekitRef.current === activeRoom) {
              setMediaNotice(getRoomStrings(uiLangRef.current).deviceSwitchFailed);
            }
          });
        }

        if (!nextVideoId && previousVideoId && isCameraOnRef.current) {
          try {
            await activeRoom.localParticipant.setCameraEnabled(false);
          } catch {
            // The physical device may already have disappeared from the browser.
          }
          if (livekitRef.current === activeRoom) {
            isCameraOnRef.current = false;
            setIsCameraOn(false);
            setLocalLiveKitVideoTrack(null);
            setLocalVideoStream(null);
            setLocalVideoMuted(false);
            sendEvent({ type: 'media:state', videoOn: false });
            setMediaNotice(getRoomStrings(uiLangRef.current).errDeviceUnsupported);
          }
        } else if (nextVideoId && nextVideoId !== previousVideoId && isCameraOnRef.current) {
          void activeRoom.switchActiveDevice('videoinput', nextVideoId).then(() => {
            if (livekitRef.current !== activeRoom) return;
            const publication = activeRoom.localParticipant.getTrackPublication(Track.Source.Camera);
            const videoTrack = publication?.videoTrack as LocalVideoTrack | undefined;
            if (videoTrack?.mediaStreamTrack) {
              setLocalLiveKitVideoTrack(videoTrack);
              setLocalVideoStream(new MediaStream([videoTrack.mediaStreamTrack]));
              setLocalVideoMuted(videoTrack.mediaStreamTrack.muted);
            }
          }).catch(() => {
            if (livekitRef.current === activeRoom) {
              setMediaNotice(getRoomStrings(uiLangRef.current).deviceSwitchFailed);
            }
          });
        }
      }
    } catch {
      // ignore enumeration errors on restricted browsers
    }
  }, [sendEvent]);

  useEffect(() => {
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices) return;

    const handleDeviceChange = () => {
      void refreshMediaDevices();
    };
    mediaDevices.addEventListener?.('devicechange', handleDeviceChange);
    // Older WebViews expose ondevicechange without EventTarget listener support.
    if (!mediaDevices.addEventListener) {
      mediaDevices.ondevicechange = handleDeviceChange;
    }
    void refreshMediaDevices();

    return () => {
      mediaDeviceRefreshVersionRef.current += 1;
      mediaDevices.removeEventListener?.('devicechange', handleDeviceChange);
      if (!mediaDevices.addEventListener && mediaDevices.ondevicechange === handleDeviceChange) {
        mediaDevices.ondevicechange = null;
      }
    };
  }, [refreshMediaDevices]);

  const teardownLiveKit = useCallback(async () => {
    if (livekitReconnectTimerRef.current !== null) {
      window.clearTimeout(livekitReconnectTimerRef.current);
      livekitReconnectTimerRef.current = null;
    }
    const lk = livekitRef.current;
    livekitRef.current = null;
    livekitConnectedRef.current = false;
    livekitConnectingPromiseRef.current = null;
    setLivekitConnected(false);
    setLivekitConnecting(false);
    setLivekitQuality('unknown');
    setLocalLiveKitVideoTrack(null);
    setLocalVideoMuted(false);
    setRemoteVideoTracks(new Map());
    setRemoteLiveKitVideoTracks(new Map());
    setRemoteVideoTrackVersions(new Map());
    setRemoteVideoMutedIds(new Set());
    setRemoteScreenShares(new Map());
    setRemoteLiveKitScreenTracks(new Map());
    setActiveSpeakerIds(new Set());
    rabbiLiveKitTrackActiveRef.current = false;
    const publisher = rabbiPublisherRef.current;
    rabbiPublisherRef.current = null;
    if (publisher) {
      void publisher.dispose().catch(() => undefined);
    }
    if (remoteAudioContainerRef.current) {
      remoteAudioContainerRef.current.innerHTML = '';
    }
    if (lk) {
      try {
        await lk.disconnect();
      } catch {
        // ignore
      }
    }
  }, []);

  const connectLiveKit = useCallback(
    async (creds: ActiveRoomCredentials) => {
      if (!creds.media.configured) {
        if (livekitReconnectTimerRef.current !== null) {
          window.clearTimeout(livekitReconnectTimerRef.current);
          livekitReconnectTimerRef.current = null;
        }
        livekitReconnectAttemptRef.current = 0;
        logLk('info', 'skip_unconfigured', { roomId: creds.roomId });
        setLivekitConnected(false);
        setLivekitConnecting(false);
        return;
      }

      // Deduplicate concurrent connect attempts for the same active room so we never
      // tear down a live or in-flight handshake.
      if (livekitConnectingPromiseRef.current && activeRoomIdRef.current === creds.roomId) {
        logLk('info', 'connect_deduped', { roomId: creds.roomId });
        return livekitConnectingPromiseRef.current;
      }
      if (
        livekitRef.current &&
        livekitConnectedRef.current &&
        activeRoomIdRef.current === creds.roomId
      ) {
        logLk('info', 'connect_already_active', { roomId: creds.roomId });
        return;
      }

      const run = async () => {
        const scheduleReconnect = () => {
          if (
            manualLeaveRef.current ||
            activeRoomIdRef.current !== creds.roomId ||
            livekitReconnectTimerRef.current !== null
          ) return;
          const attempt = livekitReconnectAttemptRef.current;
          const delayMs = getChavrutaLiveKitReconnectDelay(attempt);
          livekitReconnectAttemptRef.current = Math.min(attempt + 1, 5);
          logLk('warn', 'reconnect_scheduled', { roomId: creds.roomId, attempt: attempt + 1, delayMs });
          livekitReconnectTimerRef.current = window.setTimeout(() => {
            livekitReconnectTimerRef.current = null;
            if (
              !manualLeaveRef.current &&
              activeRoomIdRef.current === creds.roomId &&
              !livekitConnectedRef.current
            ) {
              livekitReconnectCallbackRef.current?.(creds);
            }
          }, delayMs);
        };
        const s = getRoomStrings(uiLangRef.current);
        setLivekitConnecting(true);
        logLk('info', 'token_request', {
          roomId: creds.roomId,
          participantId: creds.participantId,
        });
        let tokenRes: Awaited<ReturnType<typeof requestLiveKitToken>>;
        try {
          tokenRes = await requestLiveKitToken(creds, fetch, uiLangRef.current);
        } catch (tokenErr) {
          if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) return;
          setLivekitConnected(false);
          setLivekitConnecting(false);
          setLivekitQuality('lost');
          setMediaNotice(classifyLiveKitConnectError(tokenErr, uiLangRef.current));
          logLk('warn', 'token_request_failed', {
            name: tokenErr instanceof Error ? tokenErr.name : 'unknown',
          });
          scheduleReconnect();
          return;
        }
        if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
          setLivekitConnecting(false);
          return;
        }
        if (!tokenRes.ok) {
          setLivekitConnected(false);
          setLivekitConnecting(false);
          logLk('warn', 'token_failed', {
            roomId: creds.roomId,
            unconfigured: tokenRes.unconfigured,
          });
          if (!tokenRes.unconfigured) {
            setMediaNotice(tokenRes.message);
            scheduleReconnect();
          }
          return;
        }

        logLk('info', 'token_received', {
          roomId: creds.roomId,
          lkRoom: tokenRes.room ?? `chavruta-${creds.roomId}`,
          role: tokenRes.role ?? 'unknown',
          urlHost: safeUrlHost(tokenRes.url),
        });

        await teardownLiveKit();
        if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
          return;
        }
        setLivekitConnecting(true);

        const lk = new LiveKitRoom({
          // Disable adaptiveStream so collapsible/scrollable/animated room tiles
          // never get paused into black frames on mobile or desktop browsers.
          adaptiveStream: false,
          dynacast: true,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        livekitRef.current = lk;

        const ensureAudioContainer = () => {
          if (typeof document === 'undefined') return null;
          if (!remoteAudioContainerRef.current) {
            const el = document.createElement('div');
            el.setAttribute('data-chavruta-lk-audio', 'true');
            el.style.display = 'none';
            document.body.appendChild(el);
            remoteAudioContainerRef.current = el;
          }
          return remoteAudioContainerRef.current;
        };

        const attachTrack = (
          track: RemoteTrack,
          pub: RemoteTrackPublication,
          participant: RemoteParticipant
        ) => {
          const isRabbiTrack = isRabbiLiveKitIdentity(participant.identity);
          if (track.kind === Track.Kind.Video) {
            if (isRabbiTrack) return;
            const videoTrack = track as RemoteVideoTrack;
            const mediaTrack = track.mediaStreamTrack;
            logLk('info', 'remote_track_subscribed', {
              participantId: participant.identity,
              source: pub.source,
              trackSid: pub.trackSid,
              muted: pub.isMuted,
              readyState: mediaTrack?.readyState ?? 'missing',
            });
            if (pub.source === Track.Source.ScreenShare) {
              setRemoteLiveKitScreenTracks((prev) => {
                const next = new Map(prev);
                next.set(participant.identity, videoTrack);
                return next;
              });
              if (mediaTrack) {
                setRemoteScreenShares((prev) => {
                  const next = new Map(prev);
                  next.set(participant.identity, mediaTrack);
                  return next;
                });
              }
            } else {
              setRemoteLiveKitVideoTracks((prev) => {
                const next = new Map(prev);
                next.set(participant.identity, videoTrack);
                return next;
              });
              setRemoteVideoTrackVersions((prev) => {
                const next = new Map(prev);
                next.set(participant.identity, (prev.get(participant.identity) ?? 0) + 1);
                return next;
              });
              setRemoteVideoMutedIds((prev) => {
                const isMutedNow = Boolean(pub.isMuted || mediaTrack?.muted);
                const has = prev.has(participant.identity);
                if (isMutedNow === has) return prev;
                const next = new Set(prev);
                if (isMutedNow) next.add(participant.identity);
                else next.delete(participant.identity);
                return next;
              });
              if (mediaTrack) {
                setRemoteVideoTracks((prev) => {
                  const next = new Map(prev);
                  next.set(participant.identity, mediaTrack);
                  return next;
                });
              }
            }
          } else if (track.kind === Track.Kind.Audio) {
            const container = ensureAudioContainer();
            if (container) {
              // Avoid duplicate audio elements for the same trackSid
              if (pub.trackSid) {
                container
                  .querySelectorAll(`[data-lk-track-sid="${pub.trackSid}"]`)
                  .forEach((existing) => existing.remove());
              }
              const audioEl = track.attach();
              audioEl.setAttribute('data-lk-participant', participant.identity);
              if (pub.trackSid) {
                audioEl.setAttribute('data-lk-track-sid', pub.trackSid);
              }
              if (isRabbiTrack) {
                audioEl.setAttribute('data-lk-rabbi-audio', 'true');
                rabbiLiveKitTrackActiveRef.current = true;
                playbackRef.current?.stopAndFlush();
              }
              container.appendChild(audioEl);
              void lk
                .startAudio()
                .then(() => ensurePlaybackQueue().unlock())
                .catch(() => undefined);
            }
            logLk('info', 'remote_audio_attached', {
              participantId: participant.identity,
              trackSid: pub.trackSid,
              isRabbiTrack,
            });
          }
        };

        const detachTrack = (
          track: RemoteTrack,
          pub: RemoteTrackPublication,
          participant: RemoteParticipant
        ) => {
          logLk('info', 'remote_track_unsubscribed', {
            participantId: participant.identity,
            kind: track.kind,
            source: pub.source,
            trackSid: pub.trackSid,
          });
          if (track.kind === Track.Kind.Video) {
            if (pub.source === Track.Source.ScreenShare) {
              setRemoteLiveKitScreenTracks((prev) => {
                if (!prev.has(participant.identity)) return prev;
                const next = new Map(prev);
                next.delete(participant.identity);
                return next;
              });
              setRemoteScreenShares((prev) => {
                if (!prev.has(participant.identity)) return prev;
                const next = new Map(prev);
                next.delete(participant.identity);
                return next;
              });
            } else {
              setRemoteLiveKitVideoTracks((prev) => {
                if (!prev.has(participant.identity)) return prev;
                const next = new Map(prev);
                next.delete(participant.identity);
                return next;
              });
              setRemoteVideoTracks((prev) => {
                if (!prev.has(participant.identity)) return prev;
                const next = new Map(prev);
                next.delete(participant.identity);
                return next;
              });
            }
          } else if (track.kind === Track.Kind.Audio) {
            if (isRabbiLiveKitIdentity(participant.identity)) {
              rabbiLiveKitTrackActiveRef.current = false;
            }
            track.detach().forEach((el) => el.remove());
          }
        };

        const removeParticipantMedia = (participantId: string) => {
          if (isRabbiLiveKitIdentity(participantId)) {
            rabbiLiveKitTrackActiveRef.current = false;
            return;
          }
          setRemoteLiveKitVideoTracks((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Map(prev);
            next.delete(participantId);
            return next;
          });
          setRemoteVideoTrackVersions((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Map(prev);
            next.delete(participantId);
            return next;
          });
          setRemoteVideoMutedIds((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Set(prev);
            next.delete(participantId);
            return next;
          });
          setRemoteVideoTracks((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Map(prev);
            next.delete(participantId);
            return next;
          });
          setRemoteLiveKitScreenTracks((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Map(prev);
            next.delete(participantId);
            return next;
          });
          setRemoteScreenShares((prev) => {
            if (!prev.has(participantId)) return prev;
            const next = new Map(prev);
            next.delete(participantId);
            return next;
          });
        };

        const isCurrentRoomConnection = () =>
          !manualLeaveRef.current &&
          activeRoomIdRef.current === creds.roomId &&
          livekitRef.current === lk;

        const syncAllRemotePublications = () => {
          if (!isCurrentRoomConnection()) return;
          for (const remoteParticipant of lk.remoteParticipants.values()) {
            for (const pub of remoteParticipant.trackPublications.values()) {
              if (!pub.isSubscribed) {
                try {
                  pub.setSubscribed(true);
                } catch {
                  // ignore
                }
              }
              if (pub.track && pub.isSubscribed) {
                attachTrack(pub.track, pub, remoteParticipant);
              }
            }
          }
        };

        lk.on(RoomEvent.TrackPublished, (pub, participant) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'remote_track_published', {
            participantId: participant.identity,
            kind: pub.kind,
            source: pub.source,
            trackSid: pub.trackSid,
            subscribed: pub.isSubscribed,
          });
          if (!pub.isSubscribed) {
            try {
              pub.setSubscribed(true);
            } catch (err) {
              logLk('warn', 'set_subscribed_failed', {
                participantId: participant.identity,
                trackSid: pub.trackSid,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          if (pub.track && pub.isSubscribed) {
            attachTrack(pub.track, pub, participant);
          }
          if (!isRabbiLiveKitIdentity(participant.identity)) {
            sendEvent({ type: 'sync:participants' });
          }
        });
        lk.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
          if (!isCurrentRoomConnection()) return;
          attachTrack(track, pub, participant);
          if (!isRabbiLiveKitIdentity(participant.identity)) {
            sendEvent({ type: 'sync:participants' });
          }
        });
        lk.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
          if (!isCurrentRoomConnection()) return;
          detachTrack(track, pub, participant);
        });
        lk.on(RoomEvent.TrackMuted, (pub, participant) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'track_muted', {
            participantId: participant.identity,
            kind: pub.kind,
            source: pub.source,
          });
          if (pub.kind === Track.Kind.Video && pub.source !== Track.Source.ScreenShare) {
            if (participant.identity === lk.localParticipant.identity) {
              setLocalVideoMuted(true);
            } else {
              setRemoteVideoMutedIds((prev) => {
                if (prev.has(participant.identity)) return prev;
                const next = new Set(prev);
                next.add(participant.identity);
                return next;
              });
            }
          }
        });
        lk.on(RoomEvent.TrackUnmuted, (pub, participant) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'track_unmuted', {
            participantId: participant.identity,
            kind: pub.kind,
            source: pub.source,
          });
          if (pub.kind === Track.Kind.Video && pub.source !== Track.Source.ScreenShare) {
            if (participant.identity === lk.localParticipant.identity) {
              setLocalVideoMuted(false);
            } else {
              setRemoteVideoMutedIds((prev) => {
                if (!prev.has(participant.identity)) return prev;
                const next = new Set(prev);
                next.delete(participant.identity);
                return next;
              });
            }
          }
          if (participant.identity !== lk.localParticipant.identity && pub.track) {
            attachTrack(
              pub.track as RemoteTrack,
              pub as RemoteTrackPublication,
              participant as RemoteParticipant
            );
          }
        });
        lk.on(RoomEvent.TrackSubscriptionFailed, (trackSid, participant, reason) => {
          if (!isCurrentRoomConnection()) return;
          logLk('warn', 'track_subscription_failed', {
            participantId: participant.identity,
            trackSid,
            reason: String(reason ?? 'unknown').slice(0, 120),
          });
        });
        lk.on(RoomEvent.MediaDevicesError, (err) => {
          if (!isCurrentRoomConnection()) return;
          logLk('warn', 'media_devices_error', {
            name: err?.name ?? 'unknown',
            message: err?.message?.slice(0, 120) ?? '',
          });
          setMediaNotice(classifyMediaError(err, 'camera', uiLangRef.current));
        });
        lk.on(RoomEvent.LocalTrackPublished, (pub) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'local_track_published', {
            kind: pub.kind,
            source: pub.source,
            trackSid: pub.trackSid,
            muted: pub.isMuted,
          });
          if (pub.source === Track.Source.Camera && pub.videoTrack) {
            const localVid = pub.videoTrack as LocalVideoTrack;
            setLocalLiveKitVideoTrack(localVid);
            setLocalVideoMuted(Boolean(pub.isMuted));
            if (localVid.mediaStreamTrack) {
              setLocalVideoStream(new MediaStream([localVid.mediaStreamTrack]));
            }
          }
        });
        lk.on(RoomEvent.LocalTrackSubscribed, (pub) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'local_track_subscribed_by_sfu', {
            kind: pub.kind,
            source: pub.source,
            trackSid: pub.trackSid,
          });
        });
        lk.on(RoomEvent.LocalTrackUnpublished, (pub) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'local_track_unpublished', {
            kind: pub.kind,
            source: pub.source,
            trackSid: pub.trackSid,
          });
          if (pub.source === Track.Source.Camera) {
            if (initialCameraPendingRef.current) return;
            setLocalLiveKitVideoTrack(null);
            setLocalVideoStream(null);
            setLocalVideoMuted(false);
            setIsCameraOn(false);
            sendEvent({ type: 'media:state', videoOn: false });
          }
        });
        lk.on(RoomEvent.Reconnected, () => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'reconnected_resync_remote', {
            remoteCount: lk.remoteParticipants.size,
          });
          livekitConnectedRef.current = true;
          livekitReconnectAttemptRef.current = 0;
          if (livekitReconnectTimerRef.current !== null) {
            window.clearTimeout(livekitReconnectTimerRef.current);
            livekitReconnectTimerRef.current = null;
          }
          setLivekitConnected(true);
          setLivekitConnecting(false);
          syncAllRemotePublications();
          // LiveKit normally restores published tracks itself, but explicitly
          // re-assert the participant's intended media state after recovery.
          void (async () => {
            if (!isCurrentRoomConnection()) return;
            if (isMicOnRef.current) {
              try {
                await lk.localParticipant.setMicrophoneEnabled(true);
                if (!isCurrentRoomConnection()) return;
              } catch (err) {
                if (!isCurrentRoomConnection()) return;
                setIsMicOn(false);
                sendEvent({ type: 'media:state', muted: true });
                setMediaNotice(classifyMediaError(err, 'microphone', uiLangRef.current));
              }
            }
            if (isCameraOnRef.current) {
              try {
                const localVideo = await enableAndPublishCamera(
                  lk,
                  selectedVideoInputIdRef.current || undefined,
                  'reconnected'
                );
                if (!isCurrentRoomConnection()) {
                  if (localVideo) await lk.localParticipant.unpublishTrack(localVideo).catch(() => undefined);
                  localVideo?.stop();
                  return;
                }
                const mediaTrack = localVideo?.mediaStreamTrack ?? null;
                if (!localVideo) throw new Error('camera_track_unavailable');
                setLocalLiveKitVideoTrack(localVideo);
                setLocalVideoMuted(Boolean(mediaTrack?.muted));
                setLocalVideoStream(mediaTrack ? new MediaStream([mediaTrack]) : null);
                setIsCameraOn(true);
                sendEvent({ type: 'media:state', videoOn: true });
              } catch (err) {
                if (!isCurrentRoomConnection()) return;
                setIsCameraOn(false);
                sendEvent({ type: 'media:state', videoOn: false });
                setMediaNotice(classifyMediaError(err, 'camera', uiLangRef.current));
              }
            }
          })();
        });
        lk.on(RoomEvent.ParticipantConnected, (participant) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'participant_connected', { participantId: participant.identity });
          if (!isRabbiLiveKitIdentity(participant.identity)) {
            sendEvent({ type: 'sync:participants' });
          }
        });
        lk.on(RoomEvent.ParticipantDisconnected, (participant) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'participant_disconnected', { participantId: participant.identity });
          removeParticipantMedia(participant.identity);
          if (!isRabbiLiveKitIdentity(participant.identity)) {
            sendEvent({ type: 'sync:participants' });
          }
        });
        lk.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          if (!isCurrentRoomConnection()) return;
          const humanSpeakers: string[] = [];
          let rabbiActive = false;
          for (const sp of speakers) {
            if (isRabbiLiveKitIdentity(sp.identity)) {
              rabbiActive = true;
            } else {
              humanSpeakers.push(sp.identity);
            }
          }
          setActiveSpeakerIds(new Set(humanSpeakers));
          if (rabbiLiveKitTrackActiveRef.current) {
            setIsRabbiSpeaking(rabbiActive);
            if (!rabbiActive) emitAudioLevel(0);
          }
        });
        lk.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
          if (!isCurrentRoomConnection()) return;
          if (participant.identity === lk.localParticipant.identity) {
            setLivekitQuality(mapConnectionQuality(quality));
          }
        });
        lk.on(RoomEvent.ConnectionStateChanged, (state) => {
          if (!isCurrentRoomConnection()) return;
          logLk('info', 'connection_state', { state });
          if (state === ConnectionState.Connected) {
            livekitConnectedRef.current = true;
            livekitReconnectAttemptRef.current = 0;
            if (livekitReconnectTimerRef.current !== null) {
              window.clearTimeout(livekitReconnectTimerRef.current);
              livekitReconnectTimerRef.current = null;
            }
            setLivekitConnected(true);
            setLivekitConnecting(false);
          } else if (state === ConnectionState.Reconnecting || state === ConnectionState.Connecting) {
            setLivekitConnecting(true);
          } else if (state === ConnectionState.Disconnected) {
            livekitConnectedRef.current = false;
            setLivekitConnected(false);
            setLivekitConnecting(false);
            if (livekitRef.current === lk) scheduleReconnect();
          }
        });
        lk.on(RoomEvent.Disconnected, (reason) => {
          if (!isCurrentRoomConnection()) return;
          logLk('warn', 'disconnected', { reason: reason ?? 'unknown' });
          livekitConnectedRef.current = false;
          setLivekitConnected(false);
          setLivekitConnecting(false);
          setLivekitQuality('lost');
          if (livekitRef.current === lk) scheduleReconnect();
        });

        try {
          await lk.connect(tokenRes.url, tokenRes.token, { autoSubscribe: true });
          if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
            await lk.disconnect().catch(() => undefined);
            return;
          }
          livekitConnectedRef.current = true;
          livekitReconnectAttemptRef.current = 0;
          if (livekitReconnectTimerRef.current !== null) {
            window.clearTimeout(livekitReconnectTimerRef.current);
            livekitReconnectTimerRef.current = null;
          }
          setLivekitConnected(true);
          setLivekitConnecting(false);
          setLivekitQuality(mapConnectionQuality(lk.localParticipant.connectionQuality));
          setMediaNotice(null);
          void lk
            .startAudio()
            .then(() => ensurePlaybackQueue().unlock())
            .catch(() => undefined);
          void refreshMediaDevices();

          logLk('info', 'connected', {
            lkRoom: lk.name,
            participantId: lk.localParticipant.identity,
            canPublish: lk.localParticipant.permissions?.canPublish ?? null,
            canSubscribe: lk.localParticipant.permissions?.canSubscribe ?? null,
            remoteCount: lk.remoteParticipants.size,
          });

          // Sync any already-published/subscribed remote tracks present when joining late
          syncAllRemotePublications();

          const canPublish = lk.localParticipant.permissions?.canPublish;

          if (!creds.initialMuted) {
            if (canPublish === false) {
              setIsMicOn(false);
              sendEvent({ type: 'media:state', muted: true });
              setMediaNotice(s.errPublishDenied);
              logLk('warn', 'initial_mic_blocked_no_publish');
            } else {
              try {
                logLk('info', 'initial_mic_enable_start');
                await lk.localParticipant.setMicrophoneEnabled(true);
                logLk('info', 'initial_mic_enable_ok');
              } catch (micErr) {
                const msg = classifyMediaError(micErr, 'microphone', uiLangRef.current);
                logLk('warn', 'initial_mic_enable_failed', {
                  name: micErr instanceof Error ? micErr.name : 'unknown',
                });
                setIsMicOn(false);
                sendEvent({ type: 'media:state', muted: true });
                setMediaNotice(msg);
              }
            }
          }

          if (creds.initialVideoOn) {
            if (canPublish === false) {
              setIsCameraOn(false);
              sendEvent({ type: 'media:state', videoOn: false });
              setMediaNotice(s.errPublishDenied);
              logLk('warn', 'initial_cam_blocked_no_publish');
            } else {
              initialCameraPendingRef.current = true;
              try {
                const localVid = await enableAndPublishCamera(
                  lk,
                  selectedVideoInputIdRef.current || undefined,
                  'initial'
                );
                const mediaTrack = localVid?.mediaStreamTrack ?? null;
                if (localVid) {
                  setLocalLiveKitVideoTrack(localVid);
                  setLocalVideoMuted(Boolean(mediaTrack?.muted));
                  setLocalVideoStream(mediaTrack ? new MediaStream([mediaTrack]) : null);
                  setIsCameraOn(true);
                  sendEvent({ type: 'media:state', videoOn: true });
                } else {
                  setIsCameraOn(false);
                  sendEvent({ type: 'media:state', videoOn: false });
                  setMediaNotice(s.errCamGeneric('no_video_track'));
                }
                void refreshMediaDevices();
              } catch (camErr) {
                const msg = classifyMediaError(camErr, 'camera', uiLangRef.current);
                logLk('warn', 'initial_cam_enable_failed', {
                  name: camErr instanceof Error ? camErr.name : 'unknown',
                });
                setIsCameraOn(false);
                sendEvent({ type: 'media:state', videoOn: false });
                setMediaNotice(msg);
              } finally {
                initialCameraPendingRef.current = false;
              }
            }
          }
        } catch (connErr) {
          logLk('warn', 'connect_failed', {
            name: connErr instanceof Error ? connErr.name : 'unknown',
            message: connErr instanceof Error ? connErr.message.slice(0, 120) : String(connErr).slice(0, 120),
          });
          // Clear stale disconnected instance so subsequent toggles don't fail silently
          if (livekitRef.current === lk) {
            livekitRef.current = null;
          }
          livekitConnectedRef.current = false;
          setLivekitConnected(false);
          setLivekitConnecting(false);
          setLivekitQuality('lost');
          await lk.disconnect().catch(() => undefined);
          setMediaNotice(classifyLiveKitConnectError(connErr, uiLangRef.current));
          scheduleReconnect();
        }
      };

      const promise = run().finally(() => {
        if (livekitConnectingPromiseRef.current === promise) {
          livekitConnectingPromiseRef.current = null;
        }
      });
      livekitConnectingPromiseRef.current = promise;
      return promise;
    },
    [refreshMediaDevices, sendEvent, teardownLiveKit]
  );
  livekitReconnectCallbackRef.current = (creds) => {
    void connectLiveKit(creds);
  };

  const applyServerEvent = useCallback(
    (event: RoomServerEvent) => {
      switch (event.type) {
        case 'room:init':
        case 'room_state': {
          const snap = event.snapshot;
          if (event.selfId) {
            setSelfId(event.selfId);
          }
          setRoomMeta({
            id: snap.id,
            title: snap.title,
            visibility: snap.visibility,
            inviteCode: snap.inviteCode,
            maxParticipants: snap.maxParticipants,
            lang: snap.lang,
            studyLevel: snap.studyLevel,
            hostId: snap.hostId,
            livekitConfigured: snap.livekitConfigured,
            createdAt: snap.createdAt,
          });
          setSettings({
            ...snap.settings,
            allowParticipantScreenShare: snap.settings.allowParticipantScreenShare !== false,
          });
          setSyncedDaf(snap.syncedDaf);
          const nowMs = Date.now();
          for (const [leftId, ts] of recentlyLeftIdsRef.current.entries()) {
            if (nowMs - ts > 30_000) {
              recentlyLeftIdsRef.current.delete(leftId);
            }
          }
          const filteredParticipants =
            event.type === 'room_state' && event.reason !== 'reconnect'
              ? snap.participants.filter((p) => {
                  if (event.selfId && p.id === event.selfId) return true;
                  const leftAt = recentlyLeftIdsRef.current.get(p.id);
                  return leftAt === undefined || nowMs - leftAt > 10_000;
                })
              : snap.participants;
          setParticipants(filteredParticipants);
          setChat(snap.chat);
          setRabbi(snap.rabbi);
          setAttachedContexts(Array.isArray(snap.attachedContexts) ? snap.attachedContexts : []);
          if (snap.activeVisual) {
            const safeVis = sanitizeVisualArtifact(snap.activeVisual);
            if (safeVis) {
              visualRef.current?.applyExternalArtifact(safeVis, true);
            }
          }
          setErrorMessage(null);
          if (followHostRef.current && snap.syncedDaf) {
            onRemoteDafSyncRef.current?.(snap.syncedDaf);
          }
          break;
        }
        case 'participant:joined':
        case 'participant_joined':
          recentlyLeftIdsRef.current.delete(event.participant.id);
          setParticipants((prev) =>
            prev.some((p) => p.id === event.participant.id)
              ? prev.map((p) => (p.id === event.participant.id ? event.participant : p))
              : [...prev, event.participant]
          );
          if (
            event.participant.id !== selfIdRef.current &&
            localScreenStreamRef.current &&
            !livekitConnectedRef.current
          ) {
            void sendWebRtcOfferForScreen(event.participant.id, localScreenStreamRef.current);
          }
          break;
        case 'participant:left':
        case 'participant_left': {
          recentlyLeftIdsRef.current.set(event.participantId, Date.now());
          setParticipants((prev) =>
            prev
              .filter((p) => p.id !== event.participantId)
              .map((p) =>
                event.newHostId && p.id === event.newHostId ? { ...p, role: 'host' } : p
              )
          );
          const outPc = outgoingScreenPeersRef.current.get(event.participantId);
          if (outPc) {
            try {
              outPc.close();
            } catch {
              // ignore
            }
            outgoingScreenPeersRef.current.delete(event.participantId);
          }
          const inPc = incomingScreenPeersRef.current.get(event.participantId);
          if (inPc) {
            try {
              inPc.close();
            } catch {
              // ignore
            }
            incomingScreenPeersRef.current.delete(event.participantId);
          }
          pendingIceRef.current.delete(screenIceQueueKey(event.participantId, 'incoming'));
          pendingIceRef.current.delete(screenIceQueueKey(event.participantId, 'outgoing'));
          incomingScreenNegotiationsRef.current.delete(event.participantId);
          outgoingScreenNegotiationsRef.current.delete(event.participantId);
          setRemoteScreenShares((prev) => {
            if (!prev.has(event.participantId)) return prev;
            const next = new Map(prev);
            next.delete(event.participantId);
            return next;
          });
          if (event.newHostId) {
            setRoomMeta((prev) => (prev ? { ...prev, hostId: event.newHostId! } : prev));
          }
          break;
        }
        case 'participant:updated':
        case 'participant_updated': {
          const leftAt = recentlyLeftIdsRef.current.get(event.participant.id);
          if (leftAt !== undefined && Date.now() - leftAt <= 30_000) {
            // Never resurrect a participant that just left from a delayed update frame
            break;
          }
          setParticipants((prev) =>
            prev.some((p) => p.id === event.participant.id)
              ? prev.map((p) => (p.id === event.participant.id ? event.participant : p))
              : [...prev, event.participant]
          );
          if (!event.participant.screenSharing && event.participant.id !== selfIdRef.current) {
            const inPc = incomingScreenPeersRef.current.get(event.participant.id);
            if (inPc) {
              try {
                inPc.close();
              } catch {
                // ignore
              }
              incomingScreenPeersRef.current.delete(event.participant.id);
            }
            pendingIceRef.current.delete(screenIceQueueKey(event.participant.id, 'incoming'));
            pendingIceRef.current.delete(screenIceQueueKey(event.participant.id, 'outgoing'));
            incomingScreenNegotiationsRef.current.delete(event.participant.id);
            outgoingScreenNegotiationsRef.current.delete(event.participant.id);
            setRemoteScreenShares((prev) => {
              if (!prev.has(event.participant.id)) return prev;
              const next = new Map(prev);
              next.delete(event.participant.id);
              return next;
            });
          }
          break;
        }
        case 'room:settings':
          setSettings({
            ...event.settings,
            allowParticipantScreenShare: event.settings.allowParticipantScreenShare !== false,
          });
          break;
        case 'daf:sync':
          setSyncedDaf(event.syncedDaf);
          if (followHostRef.current) {
            onRemoteDafSyncRef.current?.(event.syncedDaf);
          }
          break;
        case 'chat:message':
        case 'chat_message':
          setChat((prev) => {
            const idx = prev.findIndex((m) => m.id === event.message.id);
            if (idx >= 0) {
              const copy = prev.slice();
              copy[idx] = event.message;
              return copy;
            }
            const merged = [...prev, event.message];
            return merged.length > 150 ? merged.slice(merged.length - 150) : merged;
          });
          break;
        case 'hand_raise':
          setParticipants((prev) =>
            prev.map((p) =>
              p.id === event.participantId ? { ...p, handRaisedAt: event.handRaisedAt } : p
            )
          );
          break;
        case 'rabbi:status':
          setRabbi((prev) => ({
            ...prev,
            status: event.status,
            errorMessage: event.errorMessage ?? null,
            errorCode: event.errorCode ?? null,
          }));
          break;
        case 'rabbi:state':
          setRabbi((prev) => ({ ...prev, expression: event.state as RabbiState }));
          break;
        case 'rabbi:floor':
          setRabbi((prev) => ({
            ...prev,
            floorParticipantId: event.participantId,
            floorParticipantName: event.participantName,
          }));
          break;
        case 'rabbi:publisher':
          setRabbi((prev) => ({
            ...prev,
            publisherParticipantId: event.publisherParticipantId,
          }));
          break;
        case 'rabbi:audio': {
          const pushedToLiveKit = rabbiPublisherRef.current?.enqueueBase64Pcm(event.data) ?? false;
          if (!rabbiLiveKitTrackActiveRef.current && !pushedToLiveKit) {
            ensurePlaybackQueue().enqueueBase64Pcm(event.data);
          }
          break;
        }
        case 'rabbi:interrupted':
          rabbiPublisherRef.current?.flush();
          playbackRef.current?.stopAndFlush();
          emitAudioLevel(0);
          emitBargeIn();
          setIsRabbiSpeaking(false);
          break;
        case 'rabbi:navigate_source':
          if (followHostRef.current) {
            onRemoteNavigateSourceRef.current?.(event.ref, event.kind, event.mode);
          }
          break;
        case 'rabbi:focus_section':
          if (followHostRef.current && loadDafSyncEnabled()) {
            dispatchChavrutaDafFocus({
              id: `rmf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              category: event.category,
              ...(event.query ? { query: event.query } : {}),
              ...(event.label ? { label: event.label } : {}),
              action: event.action,
              origin: 'room',
              timestamp: Date.now(),
            });
          }
          break;
        case 'rabbi:visual': {
          const validated = validateVisualToolArgs(event as unknown as Record<string, unknown>);
          if (validated.ok) {
            const req: VisualRequest = {
              id: makeVisualId('rmv'),
              kind: validated.kind,
              mode: validated.mode,
              topic: validated.topic,
              prompt: validated.prompt,
              language: roomMetaLangRef.current,
              origin: 'room',
              timestamp: Date.now(),
            };
            const self = participantsRef.current.find((p) => p.id === selfIdRef.current);
            const isMod = self?.role === 'host' || self?.role === 'cohost';
            if (validated.mode === 'show' && isMod) {
              void visualRef.current?.generateVisual(
                validated.kind,
                validated.prompt,
                validated.topic,
                'room'
              );
            } else {
              visualRef.current?.receiveVisualOffer(req);
            }
          }
          break;
        }
        case 'visual:state':
          visualRef.current?.applyExternalArtifact(event.artifact, Boolean(event.artifact));
          break;
        case 'context:state':
          setAttachedContexts(Array.isArray(event.sources) ? event.sources : []);
          break;
        case 'rtc:offer': {
          if (typeof RTCPeerConnection === 'undefined') break;
          void (async () => {
            // Retain early candidates, but bind this peer to the offer's negotiation generation.
            if (event.negotiationId) incomingScreenNegotiationsRef.current.set(event.fromId, event.negotiationId);
            else incomingScreenNegotiationsRef.current.delete(event.fromId);
            const existing = incomingScreenPeersRef.current.get(event.fromId);
            if (existing) {
              try {
                existing.close();
              } catch {
                // ignore
              }
            }
            const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
            incomingScreenPeersRef.current.set(event.fromId, pc);
            pc.ontrack = (trackEvent) => {
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              const incomingTrack = trackEvent.track;
              if (!incomingTrack) return;
              setRemoteScreenShares((prev) => {
                const next = new Map(prev);
                next.set(event.fromId, incomingTrack);
                return next;
              });
              incomingTrack.onended = () => {
                if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
                setRemoteScreenShares((prev) => {
                  if (prev.get(event.fromId) !== incomingTrack) return prev;
                  const next = new Map(prev);
                  next.delete(event.fromId);
                  return next;
                });
              };
            };
            pc.onicecandidate = (iceEvent) => {
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              if (!iceEvent.candidate) return;
              sendEvent({
                type: 'rtc:ice',
                targetId: event.fromId,
                candidate: iceEvent.candidate.candidate,
                sdpMid: iceEvent.candidate.sdpMid,
                sdpMLineIndex: iceEvent.candidate.sdpMLineIndex,
                kind: 'screen',
                peerSide: 'outgoing',
                ...(event.negotiationId ? { negotiationId: event.negotiationId } : {}),
              });
            };
            try {
              await pc.setRemoteDescription({ type: 'offer', sdp: event.sdp });
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              const queueKey = screenIceQueueKey(event.fromId, 'incoming');
              const queued = pendingIceRef.current.get(queueKey);
              if (queued && pendingIceRef.current.get(queueKey) === queued) {
                pendingIceRef.current.delete(queueKey);
              }
              for (const entry of queued ?? []) {
                if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
                if (entry.negotiationId && entry.negotiationId !== event.negotiationId) continue;
                await pc.addIceCandidate(entry.candidate).catch(() => undefined);
              }
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              const answer = await pc.createAnswer();
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              await pc.setLocalDescription(answer);
              if (incomingScreenPeersRef.current.get(event.fromId) !== pc) return;
              if (answer.sdp) {
                sendEvent({ type: 'rtc:answer', targetId: event.fromId, ...(event.negotiationId ? { negotiationId: event.negotiationId } : {}), sdp: answer.sdp, kind: 'screen' });
              }
            } catch {
              pc.close();
              if (incomingScreenPeersRef.current.get(event.fromId) === pc) {
                incomingScreenPeersRef.current.delete(event.fromId);
                if (incomingScreenNegotiationsRef.current.get(event.fromId) === event.negotiationId) {
                  incomingScreenNegotiationsRef.current.delete(event.fromId);
                }
                pendingIceRef.current.delete(screenIceQueueKey(event.fromId, 'incoming'));
              }
            }
          })();
          break;
        }
        case 'rtc:answer': {
          const pc = outgoingScreenPeersRef.current.get(event.fromId);
          if (!pc) break;
          const activeNegotiationId = outgoingScreenNegotiationsRef.current.get(event.fromId);
          if (event.negotiationId && activeNegotiationId !== event.negotiationId) break;
          void pc
            .setRemoteDescription({ type: 'answer', sdp: event.sdp })
            .then(async () => {
              if (outgoingScreenPeersRef.current.get(event.fromId) !== pc) return;
              const queueKey = screenIceQueueKey(event.fromId, 'outgoing');
              const queued = pendingIceRef.current.get(queueKey);
              if (queued && pendingIceRef.current.get(queueKey) === queued) {
                pendingIceRef.current.delete(queueKey);
              }
              for (const entry of queued ?? []) {
                if (outgoingScreenPeersRef.current.get(event.fromId) !== pc) return;
                if (entry.negotiationId && entry.negotiationId !== activeNegotiationId) continue;
                await pc.addIceCandidate(entry.candidate).catch(() => undefined);
              }
            })
            .catch(() => undefined);
          break;
        }
        case 'rtc:ice': {
          const cand: RTCIceCandidateInit = {
            candidate: event.candidate,
            ...(event.sdpMid !== undefined ? { sdpMid: event.sdpMid } : {}),
            ...(event.sdpMLineIndex !== undefined ? { sdpMLineIndex: event.sdpMLineIndex } : {}),
          };
          // New clients identify the receiver-side peer explicitly; legacy messages retain the old fallback.
          const peerSide = event.peerSide;
          const pc = peerSide === 'incoming'
            ? incomingScreenPeersRef.current.get(event.fromId)
            : peerSide === 'outgoing'
              ? outgoingScreenPeersRef.current.get(event.fromId)
              : incomingScreenPeersRef.current.get(event.fromId) ?? outgoingScreenPeersRef.current.get(event.fromId);
          const expectedNegotiationId = peerSide === 'incoming'
            ? incomingScreenNegotiationsRef.current.get(event.fromId)
            : peerSide === 'outgoing'
              ? outgoingScreenNegotiationsRef.current.get(event.fromId)
              : undefined;
          if (event.negotiationId && expectedNegotiationId && expectedNegotiationId !== event.negotiationId) {
            // ICE for a replacement negotiation can arrive before its offer. Queue it
            // instead of applying it to the currently active (older) peer connection.
            const queueSide = peerSide ?? 'incoming';
            const queueKey = screenIceQueueKey(event.fromId, queueSide);
            const list = pendingIceRef.current.get(queueKey) ?? [];
            if (list.length < 40) list.push({ candidate: cand, negotiationId: event.negotiationId });
            pendingIceRef.current.set(queueKey, list);
            break;
          }
          if (event.negotiationId && !expectedNegotiationId && pc?.remoteDescription) {
            const queueSide = peerSide ?? 'incoming';
            const queueKey = screenIceQueueKey(event.fromId, queueSide);
            const list = pendingIceRef.current.get(queueKey) ?? [];
            if (list.length < 40) list.push({ candidate: cand, negotiationId: event.negotiationId });
            pendingIceRef.current.set(queueKey, list);
            break;
          }
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(cand).catch(() => undefined);
          } else {
            const queueSide = peerSide ?? 'incoming';
            const queueKey = screenIceQueueKey(event.fromId, queueSide);
            const list = pendingIceRef.current.get(queueKey) ?? [];
            if (list.length < 40) list.push({ candidate: cand, ...(event.negotiationId ? { negotiationId: event.negotiationId } : {}) });
            pendingIceRef.current.set(queueKey, list);
          }
          break;
        }
        case 'force:mute':
          setIsMicOn(false);
          void stopRabbiMic();
          if (livekitRef.current) {
            void livekitRef.current.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
          }
          break;
        case 'force:stop_screen':
          void stopScreenShareInternal(false);
          break;
        case 'error':
          setErrorMessage(event.message);
          window.setTimeout(() => {
            setErrorMessage((cur) => (cur === event.message ? null : cur));
          }, 5000);
          break;
        case 'kicked':
          manualLeaveRef.current = true;
          setConnectionStatus('kicked');
          setErrorMessage(event.reason || 'მასპინძელმა გამოგაძევათ ოთახიდან.');
          onKickedRef.current?.(event.reason);
          break;
        case 'pong':
          break;
      }
    },
    [
      emitAudioLevel,
      emitBargeIn,
      ensurePlaybackQueue,
      sendEvent,
      sendWebRtcOfferForScreen,
      stopRabbiMic,
      stopScreenShareInternal,
    ]
  );

  const refreshRoomSession = useCallback(async (creds: ActiveRoomCredentials) => {
    if (rejoinInFlightRef.current) {
      return rejoinInFlightRef.current;
    }
    const task = (async (): Promise<
      | { ok: true; creds: ActiveRoomCredentials }
      | { ok: false; fatal: true; message: string }
      | { ok: false; fatal: false }
    > => {
      try {
        const res = await fetch('/api/talmud/rooms-join', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            roomIdOrCode: creds.roomId || creds.inviteCode,
            displayName: creds.displayName,
            resumeParticipantId: creds.participantId,
            resumeToken: creds.participantToken,
            ...(creds.reclaimToken ? { reclaimToken: creds.reclaimToken } : {}),
          }),
        });
        let data: (JoinRoomResponse & { code?: string; message?: string }) | null = null;
        try {
          data = (await res.json()) as JoinRoomResponse & { code?: string; message?: string };
        } catch {
          data = null;
        }
        if (res.status === 404 || res.status === 410) {
          return {
            ok: false,
            fatal: true,
            message:
              res.status === 410
                ? 'ეს ოთახი ვადაგასულია ან დახურულია — სთხოვეთ მასპინძელს ახალი ბმული ან შექმენით ახალი ოთახი.'
                : 'აქტიური ოთახი ვერ მოიძებნა — შეამოწმეთ მოწვევის ბმული ან შექმენით ახალი ოთახი.',
          };
        }
        if (res.status === 403 && data?.code === 'room_locked') {
          return {
            ok: false,
            fatal: true,
            message: 'ოთახი დაბლოკილია მასპინძლის მიერ.',
          };
        }
        if (!res.ok || !data?.ok || !data.participantId || !data.participantToken) {
          return { ok: false, fatal: false };
        }
        const nextCreds: ActiveRoomCredentials = {
          roomId: data.room?.id || creds.roomId,
          inviteCode: data.inviteCode || creds.inviteCode,
          participantId: data.participantId,
          participantToken: data.participantToken,
          ...(creds.reclaimToken ? { reclaimToken: creds.reclaimToken } : {}),
          displayName: creds.displayName,
          initialMuted: !isMicOnRef.current,
          initialVideoOn: isCameraOnRef.current,
          media: data.media ?? creds.media,
        };
        if (!manualLeaveRef.current && activeRoomIdRef.current === creds.roomId) {
          activeRoomIdRef.current = nextCreds.roomId;
          credentialsRef.current = nextCreds;
          setCredentials(nextCreds);
          onCredentialsRefreshedRef.current?.(nextCreds);
        }
        return { ok: true, creds: nextCreds };
      } catch {
        return { ok: false, fatal: false };
      } finally {
        rejoinInFlightRef.current = null;
      }
    })();
    rejoinInFlightRef.current = task;
    return task;
  }, []);

  const openSocket = useCallback(
    (creds: ActiveRoomCredentials) => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      const url = buildChavrutaRoomWsUrl(creds);
      if (!url) {
        setConnectionStatus('error');
        setErrorMessage('ოთახის WebSocket მისამართი ვერ ჩამოყალიბდა ამ დომეინზე.');
        return;
      }

      wsEverOpenedRef.current = false;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!isCurrentChavrutaRoomSocket(wsRef.current, socket)) {
          try {
            socket.close(1000, 'superseded');
          } catch {
            // Ignore a socket that is already closed.
          }
          return;
        }
        wsEverOpenedRef.current = true;
        reconnectAttemptRef.current = 0;
        autoRejoinAttemptedRef.current = false;
        setErrorMessage(null);
        setConnectionStatus('connected');
        sendEvent({
          type: 'media:state',
          muted: !isMicOnRef.current,
          videoOn: isCameraOnRef.current,
        });
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
        }
        pingTimerRef.current = window.setInterval(() => {
          if (wsRef.current === socket && socket.readyState === WebSocket.OPEN) {
            sendEvent({ type: 'ping' });
          }
        }, 4_000);
      };

      socket.onmessage = (evt) => {
        // Never let queued messages from a superseded connection overwrite current room state.
        if (!isCurrentChavrutaRoomSocket(wsRef.current, socket)) return;
        if (typeof evt.data !== 'string') return;
        let parsed: RoomServerEvent;
        try {
          parsed = JSON.parse(evt.data) as RoomServerEvent;
        } catch {
          return;
        }
        applyServerEvent(parsed);
      };

      socket.onclose = (evt) => {
        // A replaced socket may close after the new socket has already connected.
        // Its close event must not schedule another reconnect or clear the new socket's heartbeat.
        if (!isCurrentChavrutaRoomSocket(wsRef.current, socket)) return;
        wsRef.current = null;
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (
          manualLeaveRef.current ||
          evt.code === 4401 ||
          evt.code === 4403 ||
          evt.code === 4404 ||
          evt.code === 4410
        ) {
          if (evt.code === 4410) {
            setConnectionStatus('error');
            setErrorMessage(
              'ეს ოთახი ვადაგასულია ან დახურულია — სთხოვეთ მასპინძელს ახალი ბმული ან შექმენით ახალი ოთახი.'
            );
          } else if (evt.code === 4404) {
            setConnectionStatus('error');
            setErrorMessage(
              'აქტიური ოთახი ვერ მოიძებნა — შეამოწმეთ მოწვევის ბმული ან შექმენით ახალი ოთახი.'
            );
          } else if (evt.code === 4401) {
            setConnectionStatus('error');
            setErrorMessage('ოთახის სესია ვადაგასულია — გთხოვთ ხელახლა შემოუერთდეთ.');
          }
          return;
        }
        const attempt = reconnectAttemptRef.current + 1;
        reconnectAttemptRef.current = attempt;
        // Stop retrying fast if the initial WS handshake never succeeded (e.g. deleted participant row -> 401 or WS unavailable).
        if (!wsEverOpenedRef.current && attempt >= 2) {
          if (!autoRejoinAttemptedRef.current) {
            autoRejoinAttemptedRef.current = true;
            setConnectionStatus('reconnecting');
            void refreshRoomSession(creds).then((result) => {
              if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) return;
              if (result.ok) {
                reconnectAttemptRef.current = 0;
                openSocket(result.creds);
                if (result.creds.media.configured && !livekitConnectedRef.current) {
                  void connectLiveKit(result.creds);
                }
                return;
              }
              if (result.fatal) {
                setConnectionStatus('error');
                setErrorMessage(result.message);
                return;
              }
              setConnectionStatus('error');
              setErrorMessage(
                'ამ დომეინზე ოთახის რეალურ დროში WebSocket კავშირი მიუწვდომელია (შეამოწმეთ სერვერის WS მხარდაჭერა ან CHAVRUTA_ROOM_WS_RELAY_URL).'
              );
            });
            return;
          }
          setConnectionStatus('error');
          setErrorMessage(
            'ამ დომეინზე ოთახის რეალურ დროში WebSocket კავშირი მიუწვდომელია (შეამოწმეთ სერვერის WS მხარდაჭერა ან CHAVRUTA_ROOM_WS_RELAY_URL).'
          );
          return;
        }
        if (attempt > 6) {
          setConnectionStatus('error');
          setErrorMessage('კავშირი ოთახთან შეწყდა.');
          return;
        }
        setConnectionStatus('reconnecting');
        const delay = Math.min(8000, 700 * 2 ** (attempt - 1));
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!manualLeaveRef.current) {
            openSocket(credentialsRef.current ?? creds);
          }
        }, delay);
      };

      socket.onerror = () => {
        // Handled in onclose
      };
    },
    [applyServerEvent, connectLiveKit, refreshRoomSession, sendEvent]
  );

  const enterRoom = useCallback(
    async (
      joinData: JoinRoomResponse,
      displayName: string,
      initialMuted: boolean,
      initialVideoOn: boolean,
      enterOpts?: { reclaimToken?: string }
    ) => {
      // A room switch must not carry peer connections or queued ICE from the prior room.
      stopWebRtcScreenPeers();
      manualLeaveRef.current = false;
      activeRoomIdRef.current = joinData.room.id;
      reconnectAttemptRef.current = 0;
      autoRejoinAttemptedRef.current = false;
      rejoinInFlightRef.current = null;
      recentlyLeftIdsRef.current.clear();
      isMicOnRef.current = !initialMuted;
      isCameraOnRef.current = initialVideoOn;
      const creds: ActiveRoomCredentials = {
        roomId: joinData.room.id,
        inviteCode: joinData.inviteCode,
        participantId: joinData.participantId,
        participantToken: joinData.participantToken,
        ...(enterOpts?.reclaimToken ? { reclaimToken: enterOpts.reclaimToken } : {}),
        displayName,
        initialMuted,
        initialVideoOn,
        media: joinData.media,
      };
      setCredentials(creds);
      setRoomConnectedAt(Date.now());
      setIsMicOn(!initialMuted);
      setIsCameraOn(initialVideoOn);
      setFollowHost(true);
      setErrorMessage(null);
      setMediaNotice(null);
      setConnectionStatus('connecting');
      ensurePlaybackQueue().unlock();
      openSocket(creds);
      void refreshMediaDevices();

      if (joinData.media.configured) {
        void connectLiveKit(creds);
      } else if (initialVideoOn && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          localPreviewStreamRef.current = stream;
          setLocalVideoStream(stream);
        } catch (camErr) {
          setIsCameraOn(false);
          setMediaNotice(classifyMediaError(camErr, 'camera', uiLangRef.current));
        }
      }
    },
    [connectLiveKit, ensurePlaybackQueue, openSocket, refreshMediaDevices, stopWebRtcScreenPeers]
  );

  const leaveRoom = useCallback(async () => {
    manualLeaveRef.current = true;
    activeRoomIdRef.current = null;
    autoRejoinAttemptedRef.current = false;
    rejoinInFlightRef.current = null;
    const activeCreds = credentialsRef.current;
    credentialsRef.current = null;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    // Signal departure IMMEDIATELY over both WS and keepalive HTTP before media teardowns
    recentlyLeftIdsRef.current.clear();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      let sentLeaveFrame = false;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'room:leave' }));
          sentLeaveFrame = true;
        }
      } catch {
        // ignore
      }
      if (sentLeaveFrame) {
        window.setTimeout(() => {
          try {
            ws.close(1000, 'user_left');
          } catch {
            // ignore
          }
        }, 180);
      } else {
        try {
          ws.close(1000, 'user_left');
        } catch {
          // ignore
        }
      }
    }
    if (activeCreds) {
      const payload = JSON.stringify({
        action: 'leave',
        roomId: activeCreds.roomId,
        participantId: activeCreds.participantId,
      });
      try {
        void fetch('/api/talmud/rooms', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${activeCreds.participantToken}`,
          },
          body: payload,
          keepalive: true,
        }).catch(() => undefined);
      } catch {
        // ignore
      }
    }
    setCredentials(null);
    await stopScreenShareInternal(true);
    stopWebRtcScreenPeers();
    await stopRabbiMic();
    await teardownLiveKit();
    stopLocalPreviewStream();
    playbackRef.current?.stopAndFlush();
    emitAudioLevel(0);
    setRoomConnectedAt(null);
    setRoomMeta(null);
    setParticipants([]);
    setChat([]);
    setSyncedDaf(null);
    setSelfId(null);
    setIsMicOn(false);
    setIsCameraOn(false);
    setIsScreenSharing(false);
    setScreenShareMode('none');
    setLocalScreenStream(null);
    setRemoteScreenShares(new Map());
    setRemoteLiveKitScreenTracks(new Map());
    setRemoteLiveKitVideoTracks(new Map());
    setRemoteVideoTrackVersions(new Map());
    setRemoteVideoMutedIds(new Set());
    setLocalLiveKitVideoTrack(null);
    setLocalVideoMuted(false);
    setRabbi({
      status: 'disconnected',
      expression: 'listening',
      errorMessage: null,
      errorCode: null,
      floorParticipantId: null,
      floorParticipantName: null,
      syncedRefLabel: null,
    });
    setIsRabbiSpeaking(false);
    visualRef.current?.resetVisualStudio();
    setConnectionStatus('idle');
  }, [
    emitAudioLevel,
    stopLocalPreviewStream,
    stopRabbiMic,
    stopScreenShareInternal,
    stopWebRtcScreenPeers,
    teardownLiveKit,
  ]);

  const toggleMic = useCallback(async () => {
    ensurePlaybackQueue().unlock();
    const s = getRoomStrings(uiLangRef.current);
    const next = !isMicOn;
    if (next) {
      const self = participants.find((p) => p.id === selfId);
      const isMod = self?.role === 'host' || self?.role === 'cohost';
      if (!settings.allowSelfUnmute && !isMod) {
        setErrorMessage(s.errHostMutedMic);
        return;
      }
    }
    if (livekitConnectingPromiseRef.current && !livekitConnectedRef.current) {
      await livekitConnectingPromiseRef.current;
    }
    const lk = livekitRef.current;
    if (lk && livekitConnectedRef.current) {
      if (next && lk.localParticipant.permissions?.canPublish === false) {
        setMediaNotice(s.errPublishDenied);
        setIsMicOn(false);
        sendEvent({ type: 'media:state', muted: true });
        return;
      }
      try {
        void lk
          .startAudio()
          .then(() => ensurePlaybackQueue().unlock())
          .catch(() => undefined);
        await lk.localParticipant.setMicrophoneEnabled(next);
        setIsMicOn(next);
        sendEvent({ type: 'media:state', muted: !next });
        if (next) void refreshMediaDevices();
        logLk('info', 'toggle_mic_ok', { enabled: next });
      } catch (err) {
        logLk('warn', 'toggle_mic_failed', {
          enabled: next,
          name: err instanceof Error ? err.name : 'unknown',
        });
        setMediaNotice(classifyMediaError(err, 'microphone', uiLangRef.current));
        setIsMicOn(false);
        sendEvent({ type: 'media:state', muted: true });
      }
      return;
    }
    if (next) {
      // Without a connected SFU there is no outgoing microphone transport. Do not
      // advertise an enabled microphone when only the room signaling socket is alive.
      setIsMicOn(false);
      setMediaNotice(s.errPublishDenied);
      sendEvent({ type: 'media:state', muted: true });
      return;
    }
    setIsMicOn(false);
    sendEvent({ type: 'media:state', muted: true });
  }, [
    ensurePlaybackQueue,
    isMicOn,
    participants,
    refreshMediaDevices,
    selfId,
    sendEvent,
    settings.allowSelfUnmute,
  ]);

  const toggleCamera = useCallback(async () => {
    ensurePlaybackQueue().unlock();
    const s = getRoomStrings(uiLangRef.current);
    const next = !isCameraOn;
    if (livekitConnectingPromiseRef.current && !livekitConnectedRef.current) {
      await livekitConnectingPromiseRef.current;
    }
    const lk = livekitRef.current;
    if (lk && livekitConnectedRef.current) {
      if (next && lk.localParticipant.permissions?.canPublish === false) {
        setMediaNotice(s.errPublishDenied);
        setIsCameraOn(false);
        sendEvent({ type: 'media:state', videoOn: false });
        return;
      }
      try {
        if (next) {
          const localVid = await enableAndPublishCamera(
            lk,
            selectedVideoInputIdRef.current || undefined,
            'toggle'
          );
          if (!localVid) {
            setIsCameraOn(false);
            sendEvent({ type: 'media:state', videoOn: false });
            setMediaNotice(s.errCamGeneric('no_video_track'));
            return;
          }
          const mediaTrack = localVid.mediaStreamTrack ?? null;
          setLocalLiveKitVideoTrack(localVid);
          setLocalVideoMuted(Boolean(mediaTrack?.muted));
          setLocalVideoStream(mediaTrack ? new MediaStream([mediaTrack]) : null);
          setIsCameraOn(true);
          sendEvent({ type: 'media:state', videoOn: true });
          void refreshMediaDevices();
        } else {
          logLk('info', 'toggle_camera_disable');
          await lk.localParticipant.setCameraEnabled(false);
          setLocalLiveKitVideoTrack(null);
          setLocalVideoStream(null);
          setLocalVideoMuted(false);
          setIsCameraOn(false);
          sendEvent({ type: 'media:state', videoOn: false });
        }
      } catch (err) {
        logLk('warn', 'toggle_camera_failed', {
          enabled: next,
          name: err instanceof Error ? err.name : 'unknown',
        });
        setMediaNotice(classifyMediaError(err, 'camera', uiLangRef.current));
        if (next) {
          setIsCameraOn(false);
          sendEvent({ type: 'media:state', videoOn: false });
        }
      }
      return;
    }

    // Fallback: local self camera preview when LiveKit is not connected
    if (next) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaNotice(s.errDeviceUnsupported);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: selectedVideoInputId ? { deviceId: { exact: selectedVideoInputId } } : true,
          audio: false,
        });
        localPreviewStreamRef.current = stream;
        setLocalVideoStream(stream);
        setIsCameraOn(true);
        // This is a local-only preview; the room has no video transport while
        // LiveKit is disconnected, so keep the shared participant state truthful.
        sendEvent({ type: 'media:state', videoOn: false });
        void refreshMediaDevices();
      } catch (err) {
        setMediaNotice(classifyMediaError(err, 'camera', uiLangRef.current));
      }
    } else {
      stopLocalPreviewStream();
      setIsCameraOn(false);
      sendEvent({ type: 'media:state', videoOn: false });
    }
  }, [
    ensurePlaybackQueue,
    isCameraOn,
    refreshMediaDevices,
    selectedVideoInputId,
    sendEvent,
    stopLocalPreviewStream,
  ]);

  const selectAudioDevice = useCallback(async (deviceId: string) => {
    setSelectedAudioInputId(deviceId);
    const lk = livekitRef.current;
    if (lk && livekitConnectedRef.current) {
      try {
        await lk.switchActiveDevice('audioinput', deviceId);
        logLk('info', 'switch_audio_device_ok');
      } catch (err) {
        logLk('warn', 'switch_audio_device_failed', {
          name: err instanceof Error ? err.name : 'unknown',
        });
        setMediaNotice(getRoomStrings(uiLangRef.current).deviceSwitchFailed);
      }
    }
  }, []);

  const selectVideoDevice = useCallback(async (deviceId: string) => {
    setSelectedVideoInputId(deviceId);
    const lk = livekitRef.current;
    if (lk && livekitConnectedRef.current) {
      try {
        await lk.switchActiveDevice('videoinput', deviceId);
        const localVid =
          (lk.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as
            | LocalVideoTrack
            | undefined) ?? null;
        if (localVid) {
          setLocalLiveKitVideoTrack(localVid);
          if (localVid.mediaStreamTrack) {
            setLocalVideoStream(new MediaStream([localVid.mediaStreamTrack]));
          }
        }
        logLk('info', 'switch_video_device_ok');
      } catch (err) {
        logLk('warn', 'switch_video_device_failed', {
          name: err instanceof Error ? err.name : 'unknown',
        });
        setMediaNotice(getRoomStrings(uiLangRef.current).deviceSwitchFailed);
      }
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    const s = getRoomStrings(uiLangRef.current);
    if (localScreenStreamRef.current || isScreenSharing) {
      await stopScreenShareInternal(true);
      return;
    }

    const self = participantsRef.current.find((p) => p.id === selfIdRef.current);
    if (!canParticipantShareScreen(self, settingsRef.current)) {
      setMediaNotice(s.errHostBlockedScreenShare);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice(s.errScreenShareUnsupported);
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        return;
      }
      setMediaNotice(s.errScreenShareFailed(name));
      return;
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      setMediaNotice(s.errScreenNoVideoTrack);
      return;
    }

    localScreenStreamRef.current = stream;
    setLocalScreenStream(stream);
    setIsScreenSharing(true);
    setMediaNotice(null);

    videoTrack.onended = () => {
      void stopScreenShareInternal(true);
    };

    // Start optional <=1 FPS frame forwarding to the room's shared AI Rabbi when moderator shares.
    if (typeof document !== 'undefined') {
      const hiddenVideo = document.createElement('video');
      hiddenVideo.muted = true;
      hiddenVideo.playsInline = true;
      hiddenVideo.srcObject = stream;
      void hiddenVideo.play().catch(() => undefined);
      screenPreviewVideoRef.current = hiddenVideo;
      screenRabbiTimerRef.current = window.setInterval(() => {
        const curSelf = participantsRef.current.find((p) => p.id === selfIdRef.current);
        const isMod = curSelf?.role === 'host' || curSelf?.role === 'cohost';
        if (!isMod || rabbiStatusRef.current !== 'connected') return;
        const jpeg = captureVideoFrameJpeg(screenPreviewVideoRef.current, 1024, 0.7);
        if (!jpeg) return;
        sendEvent({
          type: 'rabbi:snapshot',
          data: jpeg.data,
          folioLabel: `${syncedDafRef.current?.folioLabel || 'Shared Screen'} (ეკრანი)`,
        });
      }, ROOM_SCREEN_RABBI_INTERVAL_MS);
    }

    // Auto-select transport: LiveKit SFU when connected, otherwise WebRTC P2P over room-ws.
    if (livekitRef.current && livekitConnectedRef.current) {
      try {
        await livekitRef.current.localParticipant.publishTrack(videoTrack, {
          source: Track.Source.ScreenShare,
        });
        setScreenShareMode('livekit');
        sendEvent({ type: 'screen:start' });
        return;
      } catch {
        // Fallback smoothly to WebRTC P2P if LiveKit track publish fails
      }
    }

    setScreenShareMode('webrtc');
    sendEvent({ type: 'screen:start' });
    for (const p of participantsRef.current) {
      if (p.id !== selfIdRef.current) {
        void sendWebRtcOfferForScreen(p.id, stream);
      }
    }
  }, [isScreenSharing, sendEvent, sendWebRtcOfferForScreen, stopScreenShareInternal]);

  const retryConnection = useCallback(() => {
    const activeCreds = credentialsRef.current ?? credentials;
    if (!activeCreds || rejoinInFlightRef.current) return;
    manualLeaveRef.current = false;
    reconnectAttemptRef.current = 0;
    autoRejoinAttemptedRef.current = true;
    setErrorMessage(null);
    setMediaNotice(null);
    setConnectionStatus('connecting');
    void refreshRoomSession(activeCreds).then((result) => {
      if (manualLeaveRef.current || activeRoomIdRef.current !== activeCreds.roomId) return;
      if (!result.ok && result.fatal) {
        setConnectionStatus('error');
        setErrorMessage(result.message);
        return;
      }
      const nextCreds = result.ok ? result.creds : activeCreds;
      openSocket(nextCreds);
      if (nextCreds.media.configured && !livekitConnectedRef.current) {
        void connectLiveKit(nextCreds);
      }
    });
  }, [connectLiveKit, credentials, openSocket, refreshRoomSession]);

  const toggleSpeakToRabbi = useCallback(async () => {
    ensurePlaybackQueue().unlock();
    const s = getRoomStrings(uiLangRef.current);
    if (isSpeakingToRabbi || rabbiMicStartingRef.current) {
      await stopRabbiMic();
      return;
    }
    if (rabbi.status !== 'connected') {
      setErrorMessage(s.errStartRabbiFirst);
      return;
    }

    const roomIdAtStart = activeRoomIdRef.current;
    if (!roomIdAtStart || manualLeaveRef.current) return;
    const generation = ++rabbiMicStartGenerationRef.current;
    rabbiMicStartingRef.current = true;
    try {
      const controller = await startMicPcmCapture({
        onPcmChunk: (base64Pcm) => {
          if (
            generation === rabbiMicStartGenerationRef.current &&
            activeRoomIdRef.current === roomIdAtStart &&
            !manualLeaveRef.current
          ) {
            sendEvent({ type: 'rabbi:audio', data: base64Pcm });
          }
        },
        onError: (err) => {
          if (generation === rabbiMicStartGenerationRef.current) {
            setMediaNotice(err.message);
          }
        },
      });

      // The user may have left the room, cancelled, or lost the Rabbi session
      // while the browser was waiting for microphone permission.
      if (
        generation !== rabbiMicStartGenerationRef.current ||
        activeRoomIdRef.current !== roomIdAtStart ||
        manualLeaveRef.current ||
        rabbiStatusRef.current !== 'connected'
      ) {
        await controller.stop();
        return;
      }

      if (rabbi.floorParticipantId !== selfId) {
        sendEvent({ type: 'rabbi:claim_floor' });
      }
      rabbiMicRef.current = controller;
      setIsSpeakingToRabbi(true);
    } catch {
      if (generation === rabbiMicStartGenerationRef.current) {
        setMediaNotice(s.errRabbiMicFailed);
      }
    } finally {
      if (generation === rabbiMicStartGenerationRef.current) {
        rabbiMicStartingRef.current = false;
      }
    }
  }, [
    ensurePlaybackQueue,
    isSpeakingToRabbi,
    rabbi.floorParticipantId,
    rabbi.status,
    selfId,
    sendEvent,
    stopRabbiMic,
  ]);

  // Resume suspended Rabbi playback AudioContext on any user gesture while inside a room
  useEffect(() => {
    if (!credentials) return;
    const onGesture = () => {
      playbackRef.current?.unlock();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [credentials]);

  // Auto-stop Rabbi mic if another participant takes the floor
  useEffect(() => {
    if (isSpeakingToRabbi && rabbi.floorParticipantId !== selfId) {
      void stopRabbiMic();
    }
  }, [isSpeakingToRabbi, rabbi.floorParticipantId, selfId, stopRabbiMic]);

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      return sendEvent({ type: 'chat:send', id: makeClientId('msg'), text: trimmed });
    },
    [sendEvent]
  );

  const askRabbiText = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      return sendEvent({ type: 'rabbi:ask', id: makeClientId('rq'), text: trimmed });
    },
    [sendEvent]
  );

  const toggleHandRaise = useCallback(() => {
    const self = participants.find((p) => p.id === selfId);
    const nextRaised = !self?.handRaisedAt;
    sendEvent({ type: 'hand:toggle', raised: nextRaised });
  }, [participants, selfId, sendEvent]);

  const syncDafToRoom = useCallback(
    (daf: {
      tractateId: string;
      dafId: string;
      folioLabel: string;
      activeSourceRef?: string;
      highlightWord?: string;
    }) => {
      sendEvent({ type: 'daf:sync', ...daf });
    },
    [sendEvent]
  );

  const sendRabbiSnapshot = useCallback(
    (canvas: HTMLCanvasElement | null, folioLabel: string) => {
      const jpeg = capturePdfCanvasSnapshotJpeg(canvas, 1024, 0.72);
      if (!jpeg) return false;
      return sendEvent({ type: 'rabbi:snapshot', data: jpeg.data, folioLabel });
    },
    [sendEvent]
  );

  // Broadcast AI Rabbi audio through a dedicated LiveKit audio track when this client
  // holds the DO-elected publisher lease (host preferred, then cohost).
  useEffect(() => {
    const shouldPublish = Boolean(
      credentials &&
        livekitConnected &&
        selfId &&
        rabbi.publisherParticipantId === selfId &&
        rabbi.status === 'connected'
    );

    if (!shouldPublish) {
      const existing = rabbiPublisherRef.current;
      rabbiPublisherRef.current = null;
      if (rabbiPublisherRetryTimerRef.current !== null) {
        window.clearTimeout(rabbiPublisherRetryTimerRef.current);
        rabbiPublisherRetryTimerRef.current = null;
      }
      rabbiPublisherRetryAttemptRef.current = 0;
      if (existing) {
        void existing.dispose().catch(() => undefined);
      }
      return;
    }

    let cancelled = false;
    const publisher = new RabbiLiveKitPublisher({
      onLevel: (level) => emitAudioLevel(level),
      onSpeakingChange: (speaking) => setIsRabbiSpeaking(speaking),
      onConnectionChange: (connected) => {
        if (connected) {
          rabbiPublisherRetryAttemptRef.current = 0;
          if (rabbiPublisherRetryTimerRef.current !== null) {
            window.clearTimeout(rabbiPublisherRetryTimerRef.current);
            rabbiPublisherRetryTimerRef.current = null;
          }
          return;
        }
        if (cancelled) return;
        if (rabbiPublisherRef.current === publisher) {
          rabbiPublisherRef.current = null;
        }
        // The main room may remain connected after the dedicated Rabbi publisher
        // drops. Re-fetch a short-lived publisher token and rebuild the audio track
        // with bounded exponential backoff instead of silently losing Rabbi audio.
        if (rabbiPublisherRetryTimerRef.current === null) {
          const attempt = rabbiPublisherRetryAttemptRef.current;
          const delayMs = Math.min(1_000 * 2 ** attempt, 30_000);
          rabbiPublisherRetryAttemptRef.current = Math.min(attempt + 1, 5);
          rabbiPublisherRetryTimerRef.current = window.setTimeout(() => {
            rabbiPublisherRetryTimerRef.current = null;
            if (!cancelled) setRabbiPublisherRetryVersion((version) => version + 1);
          }, delayMs);
        }
      },
    });

    void (async () => {
      try {
        const res = await fetch(CHAVRUTA_RABBI_LIVEKIT_TOKEN_PATH, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            authorization: `Bearer ${credentials!.participantToken}`,
          },
          body: JSON.stringify({
            roomId: credentials!.roomId,
            participantId: credentials!.participantId,
          }),
        });
        if (!res.ok || cancelled) {
          await publisher.dispose();
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          url?: string;
          token?: string;
        } | null;
        if (!data?.ok || !data.url || !data.token || cancelled) {
          await publisher.dispose();
          return;
        }
        const ok = await publisher.connect(data.url, data.token);
        if (!ok || cancelled) {
          await publisher.dispose();
          return;
        }
        rabbiPublisherRef.current = publisher;
      } catch {
        await publisher.dispose().catch(() => undefined);
      }
    })();

    return () => {
      cancelled = true;
      if (rabbiPublisherRetryTimerRef.current !== null) {
        window.clearTimeout(rabbiPublisherRetryTimerRef.current);
        rabbiPublisherRetryTimerRef.current = null;
      }
      if (rabbiPublisherRef.current === publisher) {
        rabbiPublisherRef.current = null;
      }
      void publisher.dispose().catch(() => undefined);
    };
  }, [
    credentials,
    emitAudioLevel,
    livekitConnected,
    rabbi.publisherParticipantId,
    rabbi.status,
    rabbiPublisherRetryVersion,
    selfId,
  ]);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      manualLeaveRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (livekitReconnectTimerRef.current !== null) {
        window.clearTimeout(livekitReconnectTimerRef.current);
        livekitReconnectTimerRef.current = null;
      }
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      void rabbiMicRef.current?.stop().catch(() => undefined);
      const publisher = rabbiPublisherRef.current;
      rabbiPublisherRef.current = null;
      rabbiLiveKitTrackActiveRef.current = false;
      void publisher?.dispose().catch(() => undefined);
      void livekitRef.current?.disconnect().catch(() => undefined);
      if (screenRabbiTimerRef.current !== null) {
        window.clearInterval(screenRabbiTimerRef.current);
        screenRabbiTimerRef.current = null;
      }
      if (screenPreviewVideoRef.current) {
        screenPreviewVideoRef.current.srcObject = null;
        screenPreviewVideoRef.current = null;
      }
      if (localScreenStreamRef.current) {
        for (const t of localScreenStreamRef.current.getTracks()) t.stop();
        localScreenStreamRef.current = null;
      }
      for (const pc of outgoingScreenPeersRef.current.values()) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      outgoingScreenPeersRef.current.clear();
      for (const pc of incomingScreenPeersRef.current.values()) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      incomingScreenPeersRef.current.clear();
      incomingScreenNegotiationsRef.current.clear();
      outgoingScreenNegotiationsRef.current.clear();
      pendingIceRef.current.clear();
      if (localPreviewStreamRef.current) {
        for (const t of localPreviewStreamRef.current.getTracks()) t.stop();
      }
      void playbackRef.current?.dispose().catch(() => undefined);
      if (remoteAudioContainerRef.current) {
        remoteAudioContainerRef.current.remove();
        remoteAudioContainerRef.current = null;
      }
      try {
        wsRef.current?.close(1000, 'unmount');
      } catch {
        // ignore
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      const activeCreds = credentialsRef.current;
      if (!activeCreds || manualLeaveRef.current) return;
      manualLeaveRef.current = true;
      try {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
        }
      } catch {
        // ignore
      }
      const payload = JSON.stringify({
        action: 'leave',
        roomId: activeCreds.roomId,
        participantId: activeCreds.participantId,
        participantToken: activeCreds.participantToken,
      });
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          navigator.sendBeacon(
            '/api/talmud/rooms',
            new Blob([payload], { type: 'application/json' })
          );
          return;
        } catch {
          // fall through to fetch keepalive
        }
      }
      try {
        void fetch('/api/talmud/rooms', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => undefined);
      } catch {
        // ignore
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  const selfParticipant = participants.find((p) => p.id === selfId) ?? null;
  const isHost =
    selfParticipant?.role === 'host' || (Boolean(selfId) && roomMeta?.hostId === selfId);
  const isModerator = isHost || selfParticipant?.role === 'cohost';
  const canShareScreen = canParticipantShareScreen(selfParticipant, settings);
  const activeScreenSharer =
    (isScreenSharing && selfParticipant ? selfParticipant : null) ??
    participants.find((p) => p.screenSharing) ??
    participants.find((p) => remoteScreenShares.has(p.id)) ??
    null;

  return {
    inRoom: Boolean(credentials),
    credentials,
    connectionStatus,
    errorMessage,
    mediaNotice,
    clearMediaNotice: () => setMediaNotice(null),
    roomMeta,
    settings,
    syncedDaf,
    participants,
    chat,
    rabbi,
    selfId,
    selfParticipant,
    isHost,
    isModerator,
    canShareScreen,
    activeScreenSharer,
    followHost,
    setFollowHost,
    isMicOn,
    isCameraOn,
    isScreenSharing,
    screenShareMode,
    localScreenStream,
    remoteScreenShares,
    remoteLiveKitScreenTracks,
    isSpeakingToRabbi,
    isRabbiSpeaking,
    activeSpeakerIds,
    livekitConnected,
    livekitConnecting,
    livekitQuality,
    roomConnectedAt,
    localVideoStream,
    localLiveKitVideoTrack,
    localVideoMuted,
    remoteVideoTracks,
    remoteLiveKitVideoTracks,
    remoteVideoTrackVersions,
    remoteVideoMutedIds,
    availableAudioInputs,
    availableVideoInputs,
    selectedAudioInputId,
    selectedVideoInputId,
    refreshMediaDevices,
    selectAudioDevice,
    selectVideoDevice,
    subscribeRabbiAudioLevel,
    subscribeRabbiBargeIn,
    enterRoom,
    leaveRoom,
    retryConnection,
    sendChat,
    askRabbiText,
    toggleHandRaise,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    stopScreenShare: () => stopScreenShareInternal(true),
    toggleSpeakToRabbi,
    claimRabbiFloor: () => sendEvent({ type: 'rabbi:claim_floor' }),
    releaseRabbiFloor: () => sendEvent({ type: 'rabbi:release_floor' }),
    startRabbi: (passageText?: string, userApiKey?: string, folioLabel?: string) => {
      ensurePlaybackQueue().unlock();
      const cleanKey = userApiKey?.trim();
      const cleanFolio = folioLabel?.trim();
      return sendEvent({
        type: 'rabbi:start',
        ...(passageText ? { passageText } : {}),
        ...(cleanFolio ? { folioLabel: cleanFolio } : {}),
        ...(cleanKey ? { userApiKey: cleanKey } : {}),
      });
    },
    stopRabbi: () => sendEvent({ type: 'rabbi:stop' }),
    interruptRabbi: () => sendEvent({ type: 'rabbi:interrupt' }),
    sendRabbiSnapshot,
    syncDafToRoom,
    hostGrantFloor: (targetId: string | null) => sendEvent({ type: 'host:grant_floor', targetId }),
    hostMuteParticipant: (targetId: string) => sendEvent({ type: 'host:mute_participant', targetId }),
    hostMuteAll: () => sendEvent({ type: 'host:mute_all' }),
    hostUpdateSettings: (partial: Partial<RoomSettings>) =>
      sendEvent({ type: 'host:set_settings', settings: partial }),
    hostSetSpotlight: (targetId: string | null) =>
      sendEvent({ type: 'host:set_spotlight', targetId }),
    hostSetRole: (targetId: string, role: 'cohost' | 'participant') =>
      sendEvent({ type: 'host:set_role', targetId, role }),
    hostRemoveParticipant: (targetId: string) =>
      sendEvent({ type: 'host:remove_participant', targetId }),
    attachedContexts,
    attachContext: (source: AttachedContextSource) =>
      sendEvent({ type: 'context:attach', source }),
    toggleContext: (id: string, enabled: boolean) =>
      sendEvent({ type: 'context:toggle', id, enabled }),
    removeContext: (id: string) =>
      sendEvent({ type: 'context:remove', id }),
    visualHistory: visual.visualHistory,
    activeVisual: visual.activeVisual,
    visualOpen: visual.visualOpen,
    visualLoading: visual.visualLoading,
    visualError: visual.visualError,
    visualOffer: visual.visualOffer,
    openVisualStudio: visual.openVisualStudio,
    closeVisualStudio: () => visual.closeVisualStudio(true),
    generateVisual: (kind: VisualKind, prompt: string, topic?: string) =>
      visual.generateVisual(kind, prompt, topic, 'room'),
    acceptVisualOffer: visual.acceptVisualOffer,
    dismissVisualOffer: visual.dismissVisualOffer,
    selectVisualArtifact: visual.selectVisualArtifact,
  };
}
