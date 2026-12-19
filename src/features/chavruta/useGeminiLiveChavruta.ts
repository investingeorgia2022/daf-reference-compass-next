import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PcmPlaybackQueue,
  capturePdfCanvasSnapshotJpeg,
  startMicPcmCapture,
  type MicCaptureController,
} from './audioPcm';
import { formatPassageContextText } from './chavrutaPrompt';
import {
  CHAVRUTA_DEFAULT_LIVE_MODEL,
  RABBI_STATES,
  type ChavrutaConnectionStatus,
  type ChavrutaPassageContext,
  type ChavrutaSnapshotResult,
  type ChavrutaTranscriptEntry,
  type ChavrutaVoiceName,
  type RabbiState,
} from './chavrutaTypes';

const LIVE_WS_PATH = '/api/chavruta/live-ws';
const VOICE_STORAGE_KEY = 'chavruta-live-voice-v1';
const MODEL_STORAGE_KEY = 'chavruta-live-model-v1';
const IDLE_TIMEOUT_SECONDS = 120;
const TEMP_STATE_OVERRIDE_MS = 3500;
const SNAPSHOT_MIN_INTERVAL_MS = 1050; // <= 1 FPS guardrail
const MAX_TRANSCRIPT_ITEMS = 80;

type ServerInboundEvent =
  | { type: 'ready' }
  | { type: 'audio'; data?: unknown }
  | { type: 'input_transcription'; text?: unknown }
  | { type: 'output_transcription'; text?: unknown }
  | { type: 'rabbi_state'; state?: unknown }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'go_away'; timeLeft?: unknown }
  | { type: 'error'; message?: unknown; code?: unknown }
  | { type: 'closed'; code?: unknown; reason?: unknown };

function isValidRabbiState(value: unknown): value is RabbiState {
  return typeof value === 'string' && (RABBI_STATES as readonly string[]).includes(value);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseGoAwaySeconds(timeLeft: string | undefined): number | null {
  if (!timeLeft) return null;
  const match = timeLeft.match(/(\d+(?:\.\d+)?)\s*s?/i);
  const rawSecs = match?.[1];
  if (!rawSecs) return null;
  const secs = Number.parseFloat(rawSecs);
  return Number.isFinite(secs) ? Math.max(0, Math.round(secs)) : null;
}

function buildLiveWsUrl(voice: string, model: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ voice, model });
  return `${protocol}//${window.location.host}${LIVE_WS_PATH}?${params.toString()}`;
}

export interface UseGeminiLiveChavrutaResult {
  voiceName: ChavrutaVoiceName;
  setVoiceName: (voice: ChavrutaVoiceName) => void;
  modelName: string;
  setModelName: (model: string) => void;
  connectionStatus: ChavrutaConnectionStatus;
  statusMessage: string | null;
  errorMessage: string | null;
  rabbiState: RabbiState;
  audioLevel: number;
  isMicActive: boolean;
  isRabbiSpeaking: boolean;
  idleSecondsLeft: number;
  goAwaySecondsLeft: number | null;
  transcript: ChavrutaTranscriptEntry[];
  clearTranscript: () => void;
  connect: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  toggleMic: () => Promise<void>;
  interruptRabbi: () => void;
  sendTextMessage: (text: string) => Promise<boolean>;
  studyPassage: (context: ChavrutaPassageContext) => Promise<boolean>;
  sendPageSnapshot: (
    canvas: HTMLCanvasElement | null,
    folioLabel: string
  ) => Promise<ChavrutaSnapshotResult>;
}

export function useGeminiLiveChavruta(): UseGeminiLiveChavrutaResult {
  const [voiceName, setVoiceNameState] = useState<ChavrutaVoiceName>(() => {
    if (typeof window === 'undefined') return 'Orus';
    const saved = window.localStorage.getItem(VOICE_STORAGE_KEY);
    return (saved as ChavrutaVoiceName) || 'Orus';
  });
  const [modelName, setModelNameState] = useState<string>(() => {
    if (typeof window === 'undefined') return CHAVRUTA_DEFAULT_LIVE_MODEL;
    return window.localStorage.getItem(MODEL_STORAGE_KEY) || CHAVRUTA_DEFAULT_LIVE_MODEL;
  });

  const [connectionStatus, setConnectionStatus] =
    useState<ChavrutaConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rabbiState, setRabbiState] = useState<RabbiState>('listening');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const [isRabbiSpeaking, setIsRabbiSpeaking] = useState<boolean>(false);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number>(IDLE_TIMEOUT_SECONDS);
  const [goAwaySecondsLeft, setGoAwaySecondsLeft] = useState<number | null>(null);
  const [transcript, setTranscript] = useState<ChavrutaTranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionReadyRef = useRef<boolean>(false);
  const micRef = useRef<MicCaptureController | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const voiceNameRef = useRef<ChavrutaVoiceName>(voiceName);
  const modelNameRef = useRef<string>(modelName);
  const statusRef = useRef<ChavrutaConnectionStatus>(connectionStatus);
  const micActiveRef = useRef<boolean>(false);
  const rabbiSpeakingRef = useRef<boolean>(false);
  const manualOverrideTimerRef = useRef<number | null>(null);
  const lastOverrideStateRef = useRef<RabbiState | null>(null);
  const receivedGoAwayRef = useRef<boolean>(false);
  const manualDisconnectRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastSnapshotAtRef = useRef<number>(0);
  const activeInputTurnIdRef = useRef<string | null>(null);
  const activeOutputTurnIdRef = useRef<string | null>(null);

  voiceNameRef.current = voiceName;
  modelNameRef.current = modelName;
  statusRef.current = connectionStatus;

  const sendWsJson = useCallback((payload: Record<string, unknown>): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const touchActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdleSecondsLeft(IDLE_TIMEOUT_SECONDS);
  }, []);

  const appendOrMergeTranscript = useCallback(
    (
      role: ChavrutaTranscriptEntry['role'],
      kind: ChavrutaTranscriptEntry['kind'],
      text: string,
      streamingTurnRef?: React.MutableRefObject<string | null>,
      finalize?: boolean
    ) => {
      const cleaned = text;
      if (!cleaned.trim()) return;
      setTranscript((prev) => {
        if (streamingTurnRef && streamingTurnRef.current) {
          const idx = prev.findIndex((item) => item.id === streamingTurnRef.current);
          const copy = prev.slice();
          const existing = copy[idx];
          if (idx !== -1 && existing) {
            const needsSpace =
              existing.text.length > 0 &&
              !existing.text.endsWith(' ') &&
              !cleaned.startsWith(' ') &&
              !/^[.,!?;:]/.test(cleaned);
            copy[idx] = {
              ...existing,
              text: `${existing.text}${needsSpace ? ' ' : ''}${cleaned}`,
              streaming: !finalize,
              timestamp: Date.now(),
            };
            if (finalize) streamingTurnRef.current = null;
            return copy;
          }
        }
        const id = makeId(role);
        if (streamingTurnRef && !finalize) {
          streamingTurnRef.current = id;
        }
        const next: ChavrutaTranscriptEntry = {
          id,
          role,
          kind,
          text: cleaned.trim(),
          timestamp: Date.now(),
          streaming: Boolean(streamingTurnRef && !finalize),
        };
        const merged = [...prev, next];
        return merged.length > MAX_TRANSCRIPT_ITEMS
          ? merged.slice(merged.length - MAX_TRANSCRIPT_ITEMS)
          : merged;
      });
    },
    []
  );

  const finalizeStreamingTurns = useCallback(() => {
    const inId = activeInputTurnIdRef.current;
    const outId = activeOutputTurnIdRef.current;
    activeInputTurnIdRef.current = null;
    activeOutputTurnIdRef.current = null;
    if (!inId && !outId) return;
    setTranscript((prev) =>
      prev.map((item) =>
        item.id === inId || item.id === outId ? { ...item, streaming: false } : item
      )
    );
  }, []);

  const applyAutoState = useCallback((next: RabbiState) => {
    if (lastOverrideStateRef.current) return;
    setRabbiState(next);
  }, []);

  const applyManualToolState = useCallback((next: RabbiState) => {
    if (manualOverrideTimerRef.current !== null) {
      window.clearTimeout(manualOverrideTimerRef.current);
      manualOverrideTimerRef.current = null;
    }
    setRabbiState(next);
    if (next === 'agreeing' || next === 'challenging') {
      lastOverrideStateRef.current = next;
      manualOverrideTimerRef.current = window.setTimeout(() => {
        manualOverrideTimerRef.current = null;
        lastOverrideStateRef.current = null;
        setRabbiState(rabbiSpeakingRef.current ? 'speaking' : 'listening');
      }, TEMP_STATE_OVERRIDE_MS);
    } else {
      lastOverrideStateRef.current = null;
    }
  }, []);

  const setVoiceName = useCallback((voice: ChavrutaVoiceName) => {
    setVoiceNameState(voice);
    voiceNameRef.current = voice;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VOICE_STORAGE_KEY, voice);
    }
  }, []);

  const setModelName = useCallback((model: string) => {
    const clean = model.trim() || CHAVRUTA_DEFAULT_LIVE_MODEL;
    setModelNameState(clean);
    modelNameRef.current = clean;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MODEL_STORAGE_KEY, clean);
    }
  }, []);

  const stopMicInternal = useCallback(async () => {
    micActiveRef.current = false;
    setIsMicActive(false);
    const current = micRef.current;
    micRef.current = null;
    if (current) {
      await current.stop().catch(() => undefined);
    }
    sendWsJson({ type: 'audio_end' });
  }, [sendWsJson]);

  const disconnect = useCallback(async () => {
    manualDisconnectRef.current = true;
    receivedGoAwayRef.current = false;
    sessionReadyRef.current = false;
    setGoAwaySecondsLeft(null);
    setStatusMessage(null);
    setErrorMessage(null);
    if (manualOverrideTimerRef.current !== null) {
      window.clearTimeout(manualOverrideTimerRef.current);
      manualOverrideTimerRef.current = null;
    }
    lastOverrideStateRef.current = null;
    finalizeStreamingTurns();
    await stopMicInternal();
    playbackRef.current?.stopAndFlush();
    const socket = wsRef.current;
    wsRef.current = null;
    if (socket) {
      try {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'close' }));
        }
        socket.close(1000, 'client_disconnect');
      } catch {
        // Ignore close errors
      }
    }
    setAudioLevel(0);
    setConnectionStatus('disconnected');
    setRabbiState('listening');
  }, [finalizeStreamingTurns, stopMicInternal]);

  const handleCloseState = useCallback(
    (code: number, reason: string) => {
      if (manualDisconnectRef.current) {
        setConnectionStatus('disconnected');
        return;
      }
      const isIdleTimeoutClose =
        code === 1008 ||
        /idle|timeout|inactiv|ABORTED|409/i.test(reason) ||
        (!receivedGoAwayRef.current && Date.now() - lastActivityRef.current >= 110_000);
      if (receivedGoAwayRef.current) {
        setConnectionStatus('go_away');
        setStatusMessage('Server rotated the session. Tap Reconnect to resume.');
      } else if (isIdleTimeoutClose) {
        setConnectionStatus('idle_timeout');
        setStatusMessage('Session paused after inactivity (~120s). Tap Reconnect to continue.');
      } else if (code !== 1000) {
        setConnectionStatus('error');
        setErrorMessage(
          reason
            ? `Session closed (${code}): ${reason}`
            : `Session closed unexpectedly (${code}).`
        );
      } else {
        setConnectionStatus('disconnected');
        setStatusMessage(null);
      }
      applyAutoState('listening');
    },
    [applyAutoState]
  );

  const connect = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      setErrorMessage('Live voice sessions are only available in the browser.');
      setConnectionStatus('error');
      return false;
    }

    if (wsRef.current) {
      await disconnect();
    }

    manualDisconnectRef.current = false;
    receivedGoAwayRef.current = false;
    sessionReadyRef.current = false;
    setGoAwaySecondsLeft(null);
    setErrorMessage(null);
    setStatusMessage('Connecting to Rabbi Avraham…');
    setConnectionStatus('connecting');
    applyAutoState('thinking');

    if (!playbackRef.current) {
      playbackRef.current = new PcmPlaybackQueue((playing, level) => {
        rabbiSpeakingRef.current = playing;
        setIsRabbiSpeaking(playing);
        if (playing) {
          setAudioLevel(level);
          applyAutoState('speaking');
        } else if (!micActiveRef.current) {
          setAudioLevel(0);
          applyAutoState('listening');
        }
      });
    }

    const wsUrl = buildLiveWsUrl(
      voiceNameRef.current || 'Orus',
      modelNameRef.current || CHAVRUTA_DEFAULT_LIVE_MODEL
    );

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let sawError = false;
      let sawClosedEvent = false;
      const settle = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to open Live session.';
        setConnectionStatus('error');
        setErrorMessage(msg);
        setStatusMessage(null);
        applyAutoState('listening');
        settle(false);
        return;
      }

      wsRef.current = socket;

      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          setConnectionStatus('error');
          setErrorMessage('Timed out connecting to Rabbi Avraham live server.');
          setStatusMessage(null);
          applyAutoState('listening');
          try {
            socket.close(1000, 'connect_timeout');
          } catch {
            // ignore
          }
          settle(false);
        }
      }, 20_000);

      socket.onmessage = (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;
        let msg: ServerInboundEvent;
        try {
          msg = JSON.parse(event.data) as ServerInboundEvent;
        } catch {
          return;
        }

        touchActivity();

        switch (msg.type) {
          case 'ready':
            window.clearTimeout(connectTimeout);
            sessionReadyRef.current = true;
            setConnectionStatus('connected');
            setStatusMessage('Live in the Beit Midrash — speak or send a passage.');
            setErrorMessage(null);
            applyAutoState('listening');
            settle(true);
            break;

          case 'go_away': {
            receivedGoAwayRef.current = true;
            const timeLeft = typeof msg.timeLeft === 'string' ? msg.timeLeft : undefined;
            const secs = parseGoAwaySeconds(timeLeft);
            setGoAwaySecondsLeft(secs);
            setConnectionStatus('go_away');
            setStatusMessage(
              secs !== null
                ? `Session rotating soon (${secs}s left). Click Reconnect to continue seamlessly.`
                : 'Session is about to rotate. Click Reconnect to continue seamlessly.'
            );
            break;
          }

          case 'rabbi_state':
            if (isValidRabbiState(msg.state)) {
              applyManualToolState(msg.state);
            }
            break;

          case 'interrupted':
            playbackRef.current?.stopAndFlush();
            finalizeStreamingTurns();
            applyAutoState('listening');
            setStatusMessage('Interrupted — listening.');
            break;

          case 'input_transcription':
            if (typeof msg.text === 'string' && msg.text) {
              appendOrMergeTranscript('user', 'speech', msg.text, activeInputTurnIdRef, false);
            }
            break;

          case 'output_transcription':
            if (typeof msg.text === 'string' && msg.text) {
              appendOrMergeTranscript('rabbi', 'speech', msg.text, activeOutputTurnIdRef, false);
            }
            break;

          case 'audio':
            if (typeof msg.data === 'string' && msg.data) {
              playbackRef.current?.enqueueBase64Pcm(msg.data);
            }
            break;

          case 'turn_complete':
            finalizeStreamingTurns();
            if (!rabbiSpeakingRef.current) {
              applyAutoState('listening');
            }
            break;

          case 'error': {
            sawError = true;
            window.clearTimeout(connectTimeout);
            const message =
              typeof msg.message === 'string' && msg.message.trim()
                ? msg.message
                : 'Live connection error. Please try reconnecting.';
            setConnectionStatus('error');
            setErrorMessage(message);
            setStatusMessage(null);
            applyAutoState('listening');
            settle(false);
            break;
          }

          case 'closed': {
            sawClosedEvent = true;
            window.clearTimeout(connectTimeout);
            const code = typeof msg.code === 'number' ? msg.code : 1000;
            const reason = typeof msg.reason === 'string' ? msg.reason : '';
            sessionReadyRef.current = false;
            wsRef.current = null;
            void stopMicInternal();
            playbackRef.current?.stopAndFlush();
            finalizeStreamingTurns();
            if (!sawError) {
              handleCloseState(code, reason);
            }
            settle(false);
            break;
          }
        }
      };

      socket.onerror = () => {
        if (manualDisconnectRef.current) return;
        sawError = true;
        window.clearTimeout(connectTimeout);
        setConnectionStatus('error');
        setErrorMessage('Live connection error. Please try again in a moment.');
        setStatusMessage(null);
        applyAutoState('listening');
        settle(false);
      };

      socket.onclose = (event: CloseEvent) => {
        window.clearTimeout(connectTimeout);
        const wasCurrent = wsRef.current === socket;
        if (wasCurrent) {
          wsRef.current = null;
        }
        sessionReadyRef.current = false;
        void stopMicInternal();
        playbackRef.current?.stopAndFlush();
        finalizeStreamingTurns();
        if (!sawClosedEvent && !sawError && wasCurrent) {
          handleCloseState(event.code, event.reason || '');
        }
        settle(false);
      };
    });
  }, [
    appendOrMergeTranscript,
    applyAutoState,
    applyManualToolState,
    disconnect,
    finalizeStreamingTurns,
    handleCloseState,
    stopMicInternal,
    touchActivity,
  ]);

  const toggleMic = useCallback(async () => {
    if (micActiveRef.current) {
      await stopMicInternal();
      if (!rabbiSpeakingRef.current) {
        setAudioLevel(0);
        applyAutoState('listening');
      }
      return;
    }

    if (!wsRef.current || !sessionReadyRef.current) {
      const ok = await connect();
      if (!ok) return;
    }

    try {
      const controller = await startMicPcmCapture({
        onPcmChunk: (base64Pcm, rms) => {
          if (!rabbiSpeakingRef.current) {
            setAudioLevel(rms);
            if (rms > 0.14) {
              touchActivity();
              applyAutoState('listening');
            }
          }
          sendWsJson({ type: 'audio', data: base64Pcm });
        },
        onError: (err) => {
          setErrorMessage(err.message);
        },
      });
      micRef.current = controller;
      micActiveRef.current = true;
      setIsMicActive(true);
      touchActivity();
      setStatusMessage('Microphone open — speak naturally.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to access microphone.'
      );
    }
  }, [applyAutoState, connect, sendWsJson, stopMicInternal, touchActivity]);

  const interruptRabbi = useCallback(() => {
    playbackRef.current?.stopAndFlush();
    finalizeStreamingTurns();
    applyAutoState('listening');
    setStatusMessage('Paused Rabbi Avraham.');
  }, [applyAutoState, finalizeStreamingTurns]);

  const sendTextMessage = useCallback(
    async (rawText: string): Promise<boolean> => {
      const text = rawText.trim();
      if (!text) return false;
      if (!wsRef.current || !sessionReadyRef.current) {
        const ok = await connect();
        if (!ok || !wsRef.current) return false;
      }
      touchActivity();
      finalizeStreamingTurns();
      appendOrMergeTranscript('user', 'text', text);
      applyAutoState('thinking');
      const sent = sendWsJson({ type: 'client_text', text });
      if (!sent) {
        setErrorMessage('Failed to send message.');
      }
      return sent;
    },
    [appendOrMergeTranscript, applyAutoState, connect, finalizeStreamingTurns, sendWsJson, touchActivity]
  );

  const studyPassage = useCallback(
    async (context: ChavrutaPassageContext): Promise<boolean> => {
      const formatted = formatPassageContextText(context);
      if (!formatted) return false;
      if (!wsRef.current || !sessionReadyRef.current) {
        const ok = await connect();
        if (!ok || !wsRef.current) return false;
      }
      touchActivity();
      finalizeStreamingTurns();
      appendOrMergeTranscript(
        'system',
        'context',
        `Shared passage: ${context.folioLabel}${
          context.selectedHotspotWord ? ` — "${context.selectedHotspotWord}"` : ''
        }`
      );
      applyAutoState('thinking');
      const sent = sendWsJson({
        type: 'client_text',
        text: `Let us study this Talmud passage from the Vilna Daf together. Start with a concise warm reading of the focused phrase, explain the pshat, and ask me a short guiding question:\n\n${formatted}`,
      });
      if (!sent) {
        setErrorMessage('Failed to send passage context.');
      }
      return sent;
    },
    [appendOrMergeTranscript, applyAutoState, connect, finalizeStreamingTurns, sendWsJson, touchActivity]
  );

  const sendPageSnapshot = useCallback(
    async (
      canvas: HTMLCanvasElement | null,
      folioLabel: string
    ): Promise<ChavrutaSnapshotResult> => {
      const now = Date.now();
      if (now - lastSnapshotAtRef.current < SNAPSHOT_MIN_INTERVAL_MS) {
        return { ok: false, error: 'Snapshot rate-limited (max 1 per second).' };
      }
      const jpeg = capturePdfCanvasSnapshotJpeg(canvas, 1024, 0.78);
      if (!jpeg) {
        return { ok: false, error: 'PDF page canvas is not ready yet.' };
      }
      if (!wsRef.current || !sessionReadyRef.current) {
        const ok = await connect();
        if (!ok || !wsRef.current) {
          return { ok: false, error: 'Connect your Live session first.' };
        }
      }
      lastSnapshotAtRef.current = now;
      touchActivity();
      const videoSent = sendWsJson({
        type: 'video',
        data: jpeg.data,
        mimeType: 'image/jpeg',
      });
      const textSent = sendWsJson({
        type: 'text_realtime',
        text: `Here is a visual snapshot of the current Vilna Daf (${folioLabel}). Please keep this page layout in mind as we learn.`,
      });
      if (!videoSent || !textSent) {
        const msg = 'Failed to send page snapshot.';
        setErrorMessage(msg);
        return { ok: false, error: msg };
      }
      appendOrMergeTranscript(
        'system',
        'snapshot',
        `Sent page snapshot (${folioLabel}, ${Math.round(jpeg.bytes / 1024)} KB)`
      );
      return { ok: true, bytes: jpeg.bytes };
    },
    [appendOrMergeTranscript, connect, sendWsJson, touchActivity]
  );

  const clearTranscript = useCallback(() => {
    activeInputTurnIdRef.current = null;
    activeOutputTurnIdRef.current = null;
    setTranscript([]);
  }, []);

  // Countdown idle timer while connected
  useEffect(() => {
    if (connectionStatus !== 'connected') {
      setIdleSecondsLeft(IDLE_TIMEOUT_SECONDS);
      return;
    }
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      setIdleSecondsLeft(Math.max(0, IDLE_TIMEOUT_SECONDS - elapsed));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [connectionStatus]);

  // Countdown GoAway banner if server gave a numeric remaining window
  useEffect(() => {
    if (goAwaySecondsLeft === null || goAwaySecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setGoAwaySecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [goAwaySecondsLeft]);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      sessionReadyRef.current = false;
      if (manualOverrideTimerRef.current !== null) {
        window.clearTimeout(manualOverrideTimerRef.current);
      }
      void micRef.current?.stop().catch(() => undefined);
      void playbackRef.current?.dispose().catch(() => undefined);
      try {
        wsRef.current?.close(1000, 'unmount');
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, []);

  return {
    voiceName,
    setVoiceName,
    modelName,
    setModelName,
    connectionStatus,
    statusMessage,
    errorMessage,
    rabbiState,
    audioLevel,
    isMicActive,
    isRabbiSpeaking,
    idleSecondsLeft,
    goAwaySecondsLeft,
    transcript,
    clearTranscript,
    connect,
    disconnect,
    toggleMic,
    interruptRabbi,
    sendTextMessage,
    studyPassage,
    sendPageSnapshot,
  };
}
