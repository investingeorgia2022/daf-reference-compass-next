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
  startMicPcmCapture,
  type MicCaptureController,
} from './audioPcm';
import {
  CHAVRUTA_ROOM_WS_PATH,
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

function buildRoomWsUrl(creds: ActiveRoomCredentials): string {
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL(`${proto}//${window.location.host}${CHAVRUTA_ROOM_WS_PATH}`);
  url.searchParams.set('roomId', creds.roomId);
  url.searchParams.set('participantId', creds.participantId);
  url.searchParams.set('token', creds.participantToken);
  return url.toString();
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
  const [isSpeakingToRabbi, setIsSpeakingToRabbi] = useState<boolean>(false);
  const [isRabbiSpeaking, setIsRabbiSpeaking] = useState<boolean>(false);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<Set<string>>(new Set());
  const [livekitConnected, setLivekitConnected] = useState<boolean>(false);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoTracks, setRemoteVideoTracks] = useState<Map<string, MediaStreamTrack>>(
    () => new Map()
  );
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const livekitRef = useRef<LiveKitRoom | null>(null);
  const localPreviewStreamRef = useRef<MediaStream | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const rabbiMicRef = useRef<MicCaptureController | null>(null);
  const audioLevelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const bargeInListenersRef = useRef<Set<() => void>>(new Set());
  const audioLevelRef = useRef<number>(0);
  const manualLeaveRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const followHostRef = useRef<boolean>(followHost);
  const onRemoteDafSyncRef = useRef(options.onRemoteDafSync);
  const onRemoteNavigateSourceRef = useRef(options.onRemoteNavigateSource);
  const onKickedRef = useRef(options.onKicked);
  const remoteAudioContainerRef = useRef<HTMLDivElement | null>(null);

  followHostRef.current = followHost;
  onRemoteDafSyncRef.current = options.onRemoteDafSync;
  onRemoteNavigateSourceRef.current = options.onRemoteNavigateSource;
  onKickedRef.current = options.onKicked;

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
      if (!creds.media.configured || !creds.media.url || !creds.media.token) {
        setLivekitConnected(false);
        return;
      }
      await teardownLiveKit();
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
        _pub: RemoteTrackPublication,
        participant: RemoteParticipant
      ) => {
        if (track.kind === Track.Kind.Video && track.mediaStreamTrack) {
          setRemoteVideoTracks((prev) => {
            const next = new Map(prev);
            next.set(participant.identity, track.mediaStreamTrack);
            return next;
          });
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
        _pub: RemoteTrackPublication,
        participant: RemoteParticipant
      ) => {
        if (track.kind === Track.Kind.Video) {
          setRemoteVideoTracks((prev) => {
            if (!prev.has(participant.identity)) return prev;
            const next = new Map(prev);
            next.delete(participant.identity);
            return next;
          });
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
      });
      lk.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        setActiveSpeakerIds(new Set(speakers.map((s) => s.identity)));
      });
      lk.on(RoomEvent.Disconnected, () => {
        setLivekitConnected(false);
      });

      try {
        await lk.connect(creds.media.url, creds.media.token);
        setLivekitConnected(true);
        setMediaNotice(null);
        await lk.localParticipant.setMicrophoneEnabled(!creds.initialMuted).catch(() => undefined);
        if (creds.initialVideoOn) {
          await lk.localParticipant.setCameraEnabled(true).catch(() => undefined);
          const camPub = lk.localParticipant.getTrackPublication(Track.Source.Camera);
          const track = camPub?.videoTrack?.mediaStreamTrack;
          if (track) {
            setLocalVideoStream(new MediaStream([track]));
          }
        }
      } catch (err) {
        setLivekitConnected(false);
        setMediaNotice(
          err instanceof Error
            ? `ვიდეო/ხმის სერვერთან დაკავშირება ვერ მოხერხდა: ${err.message}`
            : 'ვიდეო/ხმის სერვერთან დაკავშირება ვერ მოხერხდა.'
        );
      }
    },
    [teardownLiveKit]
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
          setSettings(snap.settings);
          setSyncedDaf(snap.syncedDaf);
          setParticipants(snap.participants);
          setChat(snap.chat);
          setRabbi(snap.rabbi);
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
          break;
        case 'participant:left':
          setParticipants((prev) => prev.filter((p) => p.id !== event.participantId));
          if (event.newHostId) {
            setRoomMeta((prev) => (prev ? { ...prev, hostId: event.newHostId! } : prev));
          }
          break;
        case 'participant:updated':
          setParticipants((prev) =>
            prev.map((p) => (p.id === event.participant.id ? event.participant : p))
          );
          break;
        case 'room:settings':
          setSettings(event.settings);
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
        case 'force:mute':
          setIsMicOn(false);
          void stopRabbiMic();
          if (livekitRef.current) {
            void livekitRef.current.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
          }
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
    [emitAudioLevel, emitBargeIn, ensurePlaybackQueue, stopRabbiMic]
  );

  const openSocket = useCallback(
    (creds: ActiveRoomCredentials) => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      const url = buildRoomWsUrl(creds);
      if (!url) return;

      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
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
        if (manualLeaveRef.current || evt.code === 4401 || evt.code === 4403) {
          if (evt.code === 4401) {
            setConnectionStatus('error');
            setErrorMessage('ოთახის სესია ვადაგასულია — გთხოვთ ხელახლა შემოუერთდეთ.');
          }
          return;
        }
        const attempt = reconnectAttemptRef.current + 1;
        reconnectAttemptRef.current = attempt;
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
        await connectLiveKit(creds);
      } else if (initialVideoOn && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          localPreviewStreamRef.current = stream;
          setLocalVideoStream(stream);
        } catch {
          setIsCameraOn(false);
        }
      }
    },
    [connectLiveKit, ensurePlaybackQueue, openSocket]
  );

  const leaveRoom = useCallback(async () => {
    manualLeaveRef.current = true;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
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
    setConnectionStatus('idle');
  }, [emitAudioLevel, stopLocalPreviewStream, stopRabbiMic, teardownLiveKit]);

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
      } catch {
        setMediaNotice('მიკროფონზე წვდომა ვერ მოხერხდა.');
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
      } catch {
        setMediaNotice('კამერაზე წვდომა ვერ მოხერხდა.');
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
      } catch {
        setMediaNotice('კამერაზე წვდომა უარყოფილია.');
      }
    } else {
      stopLocalPreviewStream();
      setIsCameraOn(false);
      sendEvent({ type: 'media:state', videoOn: false });
    }
  }, [isCameraOn, sendEvent, stopLocalPreviewStream]);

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
    followHost,
    setFollowHost,
    isMicOn,
    isCameraOn,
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
    sendChat,
    askRabbiText,
    toggleHandRaise,
    toggleMic,
    toggleCamera,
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
  };
}
