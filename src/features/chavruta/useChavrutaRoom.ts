import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Room as LiveKitRoom,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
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

export type RoomConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'kicked';

export interface ActiveRoomCredentials {
  roomId: string;
  inviteCode: string;
  participantId: string;
  participantToken: string;
  displayName: string;
  initialMuted: boolean;
  initialVideoOn: boolean;
  media: JoinRoomMediaInfo;
}

export interface UseChavrutaRoomOptions {
  onRemoteDafSync?: (syncedDaf: SyncedDafState) => void;
  onRemoteNavigateSource?: (ref: string, kind: string, mode: string) => void;
  onKicked?: (reason?: string) => void;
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

export type LiveKitTokenRequestResult =
  | { ok: true; url: string; token: string }
  | { ok: false; unconfigured: true }
  | { ok: false; unconfigured: false; message: string };

export async function requestLiveKitToken(
  creds: Pick<ActiveRoomCredentials, 'roomId' | 'participantId' | 'participantToken'>,
  fetchImpl: typeof fetch = fetch
): Promise<LiveKitTokenRequestResult> {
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
      | { ok?: boolean; url?: string; token?: string; code?: string; message?: string }
      | null;

    if (res.status === 503 && data?.code === 'livekit_not_configured') {
      return { ok: false, unconfigured: true };
    }

    if (!res.ok || !data?.ok || !data.url || !data.token) {
      return {
        ok: false,
        unconfigured: false,
        message: 'ვიდეო/ხმის არხი დროებით მიუწვდომელია — ჩატი, დაფა და AI რაბი ჩვეულებრივ მუშაობს.',
      };
    }

    return { ok: true, url: data.url, token: data.token };
  } catch {
    return {
      ok: false,
      unconfigured: false,
      message: 'ვიდეო/ხმის სერვერთან დაკავშირება ვერ მოხერხდა — ჩატი, დაფა და AI რაბი მუშაობს.',
    };
  }
}

function isMediaPermissionDenied(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  return name === 'NotAllowedError' || name === 'PermissionDeniedError';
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
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoTracks, setRemoteVideoTracks] = useState<Map<string, MediaStreamTrack>>(
    () => new Map()
  );
  const [attachedContexts, setAttachedContexts] = useState<AttachedContextSource[]>([]);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const wsEverOpenedRef = useRef<boolean>(false);
  const livekitRef = useRef<LiveKitRoom | null>(null);
  const livekitConnectedRef = useRef<boolean>(false);
  const localPreviewStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenPreviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenRabbiTimerRef = useRef<number | null>(null);
  const outgoingScreenPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const incomingScreenPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const participantsRef = useRef<RoomParticipant[]>(participants);
  const selfIdRef = useRef<string | null>(selfId);
  const settingsRef = useRef<RoomSettings>(settings);
  const rabbiStatusRef = useRef<RoomRabbiState['status']>(rabbi.status);
  const syncedDafRef = useRef<SyncedDafState | null>(syncedDaf);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const rabbiMicRef = useRef<MicCaptureController | null>(null);
  const audioLevelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const bargeInListenersRef = useRef<Set<() => void>>(new Set());
  const audioLevelRef = useRef<number>(0);
  const manualLeaveRef = useRef<boolean>(false);
  const activeRoomIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const followHostRef = useRef<boolean>(followHost);
  const onRemoteDafSyncRef = useRef(options.onRemoteDafSync);
  const onRemoteNavigateSourceRef = useRef(options.onRemoteNavigateSource);
  const onKickedRef = useRef(options.onKicked);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);

  followHostRef.current = followHost;
  livekitConnectedRef.current = livekitConnected;
  participantsRef.current = participants;
  selfIdRef.current = selfId;
  settingsRef.current = settings;
  rabbiStatusRef.current = rabbi.status;
  syncedDafRef.current = syncedDaf;
  onRemoteDafSyncRef.current = options.onRemoteDafSync;
  onRemoteNavigateSourceRef.current = options.onRemoteNavigateSource;
  onKickedRef.current = options.onKicked;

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
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
      outgoingScreenPeersRef.current.set(targetId, pc);

      for (const track of stream.getVideoTracks()) {
        pc.addTrack(track, stream);
      }

      pc.onicecandidate = (evt) => {
        if (!evt.candidate) return;
        sendEvent({
          type: 'rtc:ice',
          targetId,
          candidate: evt.candidate.candidate,
          sdpMid: evt.candidate.sdpMid,
          sdpMLineIndex: evt.candidate.sdpMLineIndex,
          kind: 'screen',
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          setMediaNotice(
            'პირდაპირი ეკრანის გაზიარება შეფერხდა ამ ქსელზე. სრული მხარდაჭერისთვის დაამატეთ LiveKit.'
          );
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (offer.sdp) {
          sendEvent({ type: 'rtc:offer', targetId, sdp: offer.sdp, kind: 'screen' });
        }
      } catch {
        pc.close();
        outgoingScreenPeersRef.current.delete(targetId);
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

  const teardownLiveKit = useCallback(async () => {
    const lk = livekitRef.current;
    livekitRef.current = null;
    setLivekitConnected(false);
    setRemoteVideoTracks(new Map());
    setRemoteScreenShares(new Map());
    setActiveSpeakerIds(new Set());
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
        setLivekitConnected(false);
        return;
      }

      const tokenRes = await requestLiveKitToken(creds);
      if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
        return;
      }
      if (!tokenRes.ok) {
        setLivekitConnected(false);
        if (!tokenRes.unconfigured) {
          setMediaNotice(tokenRes.message);
        }
        return;
      }

      await teardownLiveKit();
      if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
        return;
      }
      const lk = new LiveKitRoom({
        adaptiveStream: true,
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
        if (track.kind === Track.Kind.Video && track.mediaStreamTrack) {
          if (pub.source === Track.Source.ScreenShare) {
            setRemoteScreenShares((prev) => {
              const next = new Map(prev);
              next.set(participant.identity, track.mediaStreamTrack);
              return next;
            });
          } else {
            setRemoteVideoTracks((prev) => {
              const next = new Map(prev);
              next.set(participant.identity, track.mediaStreamTrack);
              return next;
            });
          }
        } else if (track.kind === Track.Kind.Audio) {
          const container = ensureAudioContainer();
          if (container) {
            const audioEl = track.attach();
            audioEl.setAttribute('data-lk-participant', participant.identity);
            container.appendChild(audioEl);
          }
        }
      };

      const detachTrack = (
        track: RemoteTrack,
        pub: RemoteTrackPublication,
        participant: RemoteParticipant
      ) => {
        if (track.kind === Track.Kind.Video) {
          if (pub.source === Track.Source.ScreenShare) {
            setRemoteScreenShares((prev) => {
              if (!prev.has(participant.identity)) return prev;
              const next = new Map(prev);
              next.delete(participant.identity);
              return next;
            });
          } else {
            setRemoteVideoTracks((prev) => {
              if (!prev.has(participant.identity)) return prev;
              const next = new Map(prev);
              next.delete(participant.identity);
              return next;
            });
          }
        } else if (track.kind === Track.Kind.Audio) {
          track.detach().forEach((el) => el.remove());
        }
      };

      lk.on(RoomEvent.TrackSubscribed, attachTrack);
      lk.on(RoomEvent.TrackUnsubscribed, detachTrack);
      lk.on(RoomEvent.ParticipantDisconnected, (participant) => {
        setRemoteVideoTracks((prev) => {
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
      });
      lk.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setActiveSpeakerIds(new Set(speakers.map((s) => s.identity)));
      });
      lk.on(RoomEvent.Disconnected, () => {
        setLivekitConnected(false);
      });

      try {
        await lk.connect(tokenRes.url, tokenRes.token);
        if (manualLeaveRef.current || activeRoomIdRef.current !== creds.roomId) {
          await lk.disconnect().catch(() => undefined);
          return;
        }
        setLivekitConnected(true);
        setMediaNotice(null);
        if (!creds.initialMuted) {
          try {
            await lk.localParticipant.setMicrophoneEnabled(true);
          } catch (micErr) {
            setIsMicOn(false);
            sendEvent({ type: 'media:state', muted: true });
            setMediaNotice(
              isMediaPermissionDenied(micErr)
                ? 'მიკროფონის ნებართვა უარყოფილია — ჩართვა შეგიძლიათ ბრაუზერის პარამეტრებიდან.'
                : 'მიკროფონის ჩართვა ვერ მოხერხდა — სწავლა ჩვეულებრივ გრძელდება.'
            );
          }
        }
        if (creds.initialVideoOn) {
          try {
            await lk.localParticipant.setCameraEnabled(true);
            const camPub = lk.localParticipant.getTrackPublication(Track.Source.Camera);
            const track = camPub?.videoTrack?.mediaStreamTrack;
            if (track) {
              setLocalVideoStream(new MediaStream([track]));
            }
          } catch (camErr) {
            setIsCameraOn(false);
            sendEvent({ type: 'media:state', videoOn: false });
            setMediaNotice(
              isMediaPermissionDenied(camErr)
                ? 'კამერის ნებართვა უარყოფილია — შეგიძლიათ გააგრძელოთ ვიდეოს გარეშე.'
                : 'კამერის ჩართვა ვერ მოხერხდა — შეგიძლიათ გააგრძელოთ ვიდეოს გარეშე.'
            );
          }
        }
      } catch {
        setLivekitConnected(false);
        setMediaNotice(
          'ვიდეო/ხმის არხთან დაკავშირება დროებით ვერ მოხერხდა — ჩატი, დაფა და AI რაბი ჩვეულებრივ მუშაობს.'
        );
      }
    },
    [sendEvent, teardownLiveKit]
  );

  const applyServerEvent = useCallback(
    (event: RoomServerEvent) => {
      switch (event.type) {
        case 'room:init': {
          const snap = event.snapshot;
          setSelfId(event.selfId);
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
          setParticipants(snap.participants);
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
        case 'participant:left': {
          setParticipants((prev) => prev.filter((p) => p.id !== event.participantId));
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
          pendingIceRef.current.delete(event.participantId);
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
          setParticipants((prev) =>
            prev.map((p) => (p.id === event.participant.id ? event.participant : p))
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
            setRemoteScreenShares((prev) => {
              if (!prev.has(event.participant.id)) return prev;
              const next = new Map(prev);
              next.delete(event.participant.id);
              return next;
            });
          }
          break;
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
        case 'rabbi:audio':
          ensurePlaybackQueue().enqueueBase64Pcm(event.data);
          break;
        case 'rabbi:interrupted':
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
              const incomingTrack = trackEvent.track;
              if (!incomingTrack) return;
              setRemoteScreenShares((prev) => {
                const next = new Map(prev);
                next.set(event.fromId, incomingTrack);
                return next;
              });
              incomingTrack.onended = () => {
                setRemoteScreenShares((prev) => {
                  if (prev.get(event.fromId) !== incomingTrack) return prev;
                  const next = new Map(prev);
                  next.delete(event.fromId);
                  return next;
                });
              };
            };
            pc.onicecandidate = (iceEvent) => {
              if (!iceEvent.candidate) return;
              sendEvent({
                type: 'rtc:ice',
                targetId: event.fromId,
                candidate: iceEvent.candidate.candidate,
                sdpMid: iceEvent.candidate.sdpMid,
                sdpMLineIndex: iceEvent.candidate.sdpMLineIndex,
                kind: 'screen',
              });
            };
            try {
              await pc.setRemoteDescription({ type: 'offer', sdp: event.sdp });
              const queued = pendingIceRef.current.get(event.fromId) ?? [];
              pendingIceRef.current.delete(event.fromId);
              for (const cand of queued) {
                await pc.addIceCandidate(cand).catch(() => undefined);
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (answer.sdp) {
                sendEvent({ type: 'rtc:answer', targetId: event.fromId, sdp: answer.sdp, kind: 'screen' });
              }
            } catch {
              pc.close();
              incomingScreenPeersRef.current.delete(event.fromId);
            }
          })();
          break;
        }
        case 'rtc:answer': {
          const pc = outgoingScreenPeersRef.current.get(event.fromId);
          if (!pc) break;
          void pc
            .setRemoteDescription({ type: 'answer', sdp: event.sdp })
            .then(async () => {
              const queued = pendingIceRef.current.get(event.fromId) ?? [];
              pendingIceRef.current.delete(event.fromId);
              for (const cand of queued) {
                await pc.addIceCandidate(cand).catch(() => undefined);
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
          const pc =
            incomingScreenPeersRef.current.get(event.fromId) ??
            outgoingScreenPeersRef.current.get(event.fromId);
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(cand).catch(() => undefined);
          } else {
            const list = pendingIceRef.current.get(event.fromId) ?? [];
            if (list.length < 40) list.push(cand);
            pendingIceRef.current.set(event.fromId, list);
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

  const openSocket = useCallback(
    (creds: ActiveRoomCredentials) => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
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
        wsEverOpenedRef.current = true;
        reconnectAttemptRef.current = 0;
        setConnectionStatus('connected');
        sendEvent({
          type: 'media:state',
          muted: creds.initialMuted,
          videoOn: creds.initialVideoOn,
        });
      };

      socket.onmessage = (evt) => {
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
        if (wsRef.current === socket) {
          wsRef.current = null;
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
        // Stop retrying fast if the initial WS handshake never succeeded (e.g. 503/403 on custom domain).
        if (!wsEverOpenedRef.current && attempt >= 2) {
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
            openSocket(creds);
          }
        }, delay);
      };

      socket.onerror = () => {
        // Handled in onclose
      };
    },
    [applyServerEvent, sendEvent]
  );

  const enterRoom = useCallback(
    async (
      joinData: JoinRoomResponse,
      displayName: string,
      initialMuted: boolean,
      initialVideoOn: boolean
    ) => {
      manualLeaveRef.current = false;
      activeRoomIdRef.current = joinData.room.id;
      reconnectAttemptRef.current = 0;
      const creds: ActiveRoomCredentials = {
        roomId: joinData.room.id,
        inviteCode: joinData.inviteCode,
        participantId: joinData.participantId,
        participantToken: joinData.participantToken,
        displayName,
        initialMuted,
        initialVideoOn,
        media: joinData.media,
      };
      setCredentials(creds);
      setIsMicOn(!initialMuted);
      setIsCameraOn(initialVideoOn);
      setFollowHost(true);
      setErrorMessage(null);
      setMediaNotice(null);
      setConnectionStatus('connecting');
      ensurePlaybackQueue();
      openSocket(creds);

      if (joinData.media.configured) {
        void connectLiveKit(creds);
      } else if (initialVideoOn && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          localPreviewStreamRef.current = stream;
          setLocalVideoStream(stream);
        } catch (camErr) {
          setIsCameraOn(false);
          setMediaNotice(
            isMediaPermissionDenied(camErr)
              ? 'კამერის ნებართვა უარყოფილია — შეგიძლიათ გააგრძელოთ ვიდეოს გარეშე.'
              : 'კამერის ჩართვა ვერ მოხერხდა.'
          );
        }
      }
    },
    [connectLiveKit, ensurePlaybackQueue, openSocket]
  );

  const leaveRoom = useCallback(async () => {
    manualLeaveRef.current = true;
    activeRoomIdRef.current = null;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    await stopScreenShareInternal(true);
    stopWebRtcScreenPeers();
    await stopRabbiMic();
    await teardownLiveKit();
    stopLocalPreviewStream();
    playbackRef.current?.stopAndFlush();
    emitAudioLevel(0);
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        ws.close(1000, 'user_left');
      } catch {
        // ignore
      }
    }
    setCredentials(null);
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
    const next = !isMicOn;
    if (next) {
      const self = participants.find((p) => p.id === selfId);
      const isMod = self?.role === 'host' || self?.role === 'cohost';
      if (!settings.allowSelfUnmute && !isMod) {
        setErrorMessage('მასპინძელმა დროებით შეზღუდა მიკროფონის ჩართვა.');
        return;
      }
    }
    setIsMicOn(next);
    sendEvent({ type: 'media:state', muted: !next });
    if (livekitRef.current) {
      try {
        await livekitRef.current.localParticipant.setMicrophoneEnabled(next);
      } catch (err) {
        setMediaNotice(
          isMediaPermissionDenied(err)
            ? 'მიკროფონის ნებართვა უარყოფილია — ჩართვა შეგიძლიათ ბრაუზერის პარამეტრებიდან.'
            : 'მიკროფონზე წვდომა ვერ მოხერხდა.'
        );
        setIsMicOn(false);
        sendEvent({ type: 'media:state', muted: true });
      }
    }
  }, [isMicOn, participants, selfId, sendEvent, settings.allowSelfUnmute]);

  const toggleCamera = useCallback(async () => {
    const next = !isCameraOn;
    if (livekitRef.current) {
      try {
        await livekitRef.current.localParticipant.setCameraEnabled(next);
        if (next) {
          const camPub = livekitRef.current.localParticipant.getTrackPublication(
            Track.Source.Camera
          );
          const track = camPub?.videoTrack?.mediaStreamTrack;
          setLocalVideoStream(track ? new MediaStream([track]) : null);
        } else {
          setLocalVideoStream(null);
        }
        setIsCameraOn(next);
        sendEvent({ type: 'media:state', videoOn: next });
      } catch (err) {
        setMediaNotice(
          isMediaPermissionDenied(err)
            ? 'კამერის ნებართვა უარყოფილია — შეგიძლიათ გააგრძელოთ ვიდეოს გარეშე.'
            : 'კამერაზე წვდომა ვერ მოხერხდა.'
        );
      }
      return;
    }

    // Fallback: local self camera preview until LiveKit credentials are configured
    if (next) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('კამერა მიუწვდომელია ამ ბრაუზერში.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        localPreviewStreamRef.current = stream;
        setLocalVideoStream(stream);
        setIsCameraOn(true);
        sendEvent({ type: 'media:state', videoOn: true });
      } catch (err) {
        setMediaNotice(
          isMediaPermissionDenied(err)
            ? 'კამერის ნებართვა უარყოფილია — შეგიძლიათ გააგრძელოთ ვიდეოს გარეშე.'
            : 'კამერაზე წვდომა ვერ მოხერხდა.'
        );
      }
    } else {
      stopLocalPreviewStream();
      setIsCameraOn(false);
      sendEvent({ type: 'media:state', videoOn: false });
    }
  }, [isCameraOn, sendEvent, stopLocalPreviewStream]);

  const toggleScreenShare = useCallback(async () => {
    if (localScreenStreamRef.current || isScreenSharing) {
      await stopScreenShareInternal(true);
      return;
    }

    const self = participantsRef.current.find((p) => p.id === selfIdRef.current);
    if (!canParticipantShareScreen(self, settingsRef.current)) {
      setMediaNotice('მასპინძელმა დროებით შეზღუდა ეკრანის გაზიარება.');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('ეკრანის გაზიარება მიუწვდომელია ამ ბრაუზერში ან მოწყობილობაზე.');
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
      setMediaNotice('ეკრანის გაზიარების ჩართვა ვერ მოხერხდა.');
      return;
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      setMediaNotice('ეკრანის ვიდეო ნაკადი ვერ მოიძებნა.');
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
    if (!credentials) return;
    manualLeaveRef.current = false;
    reconnectAttemptRef.current = 0;
    setErrorMessage(null);
    setConnectionStatus('connecting');
    openSocket(credentials);
  }, [credentials, openSocket]);

  const toggleSpeakToRabbi = useCallback(async () => {
    if (isSpeakingToRabbi) {
      await stopRabbiMic();
      return;
    }
    if (rabbi.status !== 'connected') {
      setErrorMessage('ჯერ ჩართეთ საერთო AI რაბი.');
      return;
    }
    if (rabbi.floorParticipantId !== selfId) {
      sendEvent({ type: 'rabbi:claim_floor' });
    }
    try {
      const controller = await startMicPcmCapture({
        onPcmChunk: (base64Pcm) => {
          sendEvent({ type: 'rabbi:audio', data: base64Pcm });
        },
        onError: (err) => {
          setMediaNotice(err.message);
        },
      });
      rabbiMicRef.current = controller;
      setIsSpeakingToRabbi(true);
    } catch {
      setMediaNotice('მიკროფონზე წვდომა ვერ მოხერხდა რაბისთან სასაუბროდ.');
    }
  }, [isSpeakingToRabbi, rabbi.floorParticipantId, rabbi.status, selfId, sendEvent, stopRabbiMic]);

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

  // Unmount cleanup
  useEffect(() => {
    return () => {
      manualLeaveRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      void rabbiMicRef.current?.stop().catch(() => undefined);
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

  const selfParticipant = participants.find((p) => p.id === selfId) ?? null;
  const isHost = selfParticipant?.role === 'host';
  const isModerator = selfParticipant?.role === 'host' || selfParticipant?.role === 'cohost';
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
    isSpeakingToRabbi,
    isRabbiSpeaking,
    activeSpeakerIds,
    livekitConnected,
    localVideoStream,
    remoteVideoTracks,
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
    startRabbi: (passageText?: string, userApiKey?: string) => {
      const cleanKey = userApiKey?.trim();
      return sendEvent({
        type: 'rabbi:start',
        ...(passageText ? { passageText } : {}),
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
