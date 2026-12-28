import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PcmPlaybackQueue,
  capturePdfCanvasSnapshotJpeg,
  startMicPcmCapture,
  type MicCaptureController,
} from './audioPcm';
import {
  LOOKUP_DAF_SOURCE_TOOL_NAME,
  buildLanguageSwitchPrompt,
  buildOpeningGreetingPrompt,
  formatPassageContextText,
  lookupActiveDafSources,
  normalizeChavrutaLang,
  readActiveAppLanguage,
  type ChavrutaLang,
} from './chavrutaPrompt';
import {
  validateNavigateSourceArgs,
  type ValidatedSourceTarget,
} from './sourceNavigation';
import { ChavrutaReadingSyncController } from './readingSyncHighlighter';
import {
  CHAVRUTA_MAX_CONTEXT_SOURCES,
  dispatchChavrutaDafFocus,
  formatAttachedSourcesForPrompt,
  getDafFocusCategoryLabel,
  loadDafSyncEnabled,
  loadSavedContextSources,
  normalizeDafFocusCategory,
  persistSavedContextSources,
  saveDafSyncEnabled,
  validateDafFocusArgs,
  type AttachedContextSource,
  type DafFocusCategory,
} from './contextTextTypes';
import {
  expressionToRabbiState,
  inferRabbiExpressionCue,
  rabbiStateToExpression,
  type RabbiExpression,
} from './rabbiExpressionMachine';
import {
  validateVisualToolArgs,
  type VisualArtifact,
  type VisualKind,
  type VisualRequest,
} from './visualTypes';
import { makeVisualId, useVisualStudio } from './useVisualStudio';
import {
  CHAVRUTA_DEFAULT_LIVE_MODEL,
  RABBI_STATES,
  getChavrutaStudyLevelMeta,
  isValidChavrutaStudyLevel,
  loadChavrutaStudyLevel,
  normalizeChavrutaStudyLevel,
  saveChavrutaStudyLevel,
  type ChavrutaConnectionStatus,
  type ChavrutaPassageContext,
  type ChavrutaSnapshotResult,
  type ChavrutaStudyLevel,
  type ChavrutaTranscriptEntry,
  type ChavrutaVoiceName,
  type RabbiState,
} from './chavrutaTypes';
import {
  CursorSyncGuard,
  DEFAULT_CURSOR_DEBOUNCE_MS,
  DEFAULT_THINKING_UI_THRESHOLD_MS,
  RequestGenerationTracker,
  SpokenWaitGuard,
  chavrutaTelemetry,
  routeChavrutaIntent,
  type ChavrutaWorkStage,
  type SourceVerificationStatus,
} from './chavrutaProtocol';

export interface ChavrutaSourceVerificationInfo {
  found: boolean;
  verificationStatus: SourceVerificationStatus;
  ref?: string;
  url?: string;
  versionTitle?: string;
  retrievedAt?: string;
  decision?: string;
  reason?: string;
  requestId?: string;
}

export const CHAVRUTA_LIVE_WS_PATH = '/api/chavruta/live-ws';
export const DEFAULT_CHAVRUTA_LIVE_WS_RELAY_URL =
  'wss://daf-reference-compass-next.investingeorgia2022.workers.dev/api/chavruta/live-ws';
const VOICE_STORAGE_KEY = 'chavruta-live-voice-v1';
const MODEL_STORAGE_KEY = 'chavruta-live-model-v2';
const IDLE_TIMEOUT_SECONDS = 120;
const TEMP_STATE_OVERRIDE_MS = 3500;
const SNAPSHOT_MIN_INTERVAL_MS = 1050; // <= 1 FPS guardrail
const SOURCE_SYNC_DEBOUNCE_MS = 650;
const MAX_TRANSCRIPT_ITEMS = 80;

type ServerInboundEvent =
  | { type: 'ready' }
  | { type: 'audio'; data?: unknown }
  | { type: 'input_transcription'; text?: unknown }
  | { type: 'output_transcription'; text?: unknown }
  | { type: 'rabbi_state'; state?: unknown }
  | { type: 'navigate_to_source'; ref?: unknown; kind?: unknown; mode?: unknown }
  | {
      type: 'focus_daf_section';
      category?: unknown;
      query?: unknown;
      label?: unknown;
      action?: unknown;
    }
  | { type: 'lookup_daf_source'; id?: unknown; category?: unknown; query?: unknown }
  | {
      type: 'visual_explanation';
      kind?: unknown;
      mode?: unknown;
      topic?: unknown;
      prompt?: unknown;
    }
  | { type: 'silent_context_ack'; accepted?: unknown; reason?: unknown; sequence?: unknown }
  | {
      type: 'work_stage';
      stage?: unknown;
      requestId?: unknown;
      generationId?: unknown;
      intent?: unknown;
    }
  | {
      type: 'source_verification';
      requestId?: unknown;
      generationId?: unknown;
      found?: unknown;
      verificationStatus?: unknown;
      ref?: unknown;
      url?: unknown;
      versionTitle?: unknown;
      retrievedAt?: unknown;
      decision?: unknown;
      reason?: unknown;
    }
  | { type: 'interaction_status'; status?: unknown }
  | { type: 'level_updated'; level?: unknown; method?: unknown }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'go_away'; timeLeft?: unknown }
  | { type: 'error'; message?: unknown; code?: unknown }
  | { type: 'closed'; code?: unknown; reason?: unknown };

const VALID_WORK_STAGES = new Set<ChavrutaWorkStage>([
  'idle',
  'thinking',
  'retrieving',
  'verifying',
  'streaming',
  'completed',
  'failed',
  'cancelled',
]);

function isValidWorkStage(value: unknown): value is ChavrutaWorkStage {
  return typeof value === 'string' && VALID_WORK_STAGES.has(value as ChavrutaWorkStage);
}

function isValidVerificationStatus(value: unknown): value is SourceVerificationStatus {
  return value === 'verified' || value === 'partially_verified' || value === 'unverified';
}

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

export interface ChavrutaLiveWsUrlParams {
  voice: string;
  model: string;
  lang: ChavrutaLang;
  level?: ChavrutaStudyLevel | undefined;
  /** Optional overrides for testing. */
  relayUrl?: string | undefined;
  hostname?: string | undefined;
  protocol?: string | undefined;
  host?: string | undefined;
}

function shouldUseDefaultRelay(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  if (!clean) return true;
  if (clean === 'daf.linguavision.net' || clean.endsWith('.linguavision.net')) {
    return true;
  }
  if (clean.endsWith('.vercel.app')) {
    return true;
  }
  return false;
}

export function buildChavrutaLiveWsUrl({
  voice,
  model,
  lang,
  level,
  relayUrl,
  hostname,
  protocol,
  host,
}: ChavrutaLiveWsUrlParams): string {
  const envRelay = (
    relayUrl !== undefined
      ? relayUrl
      : (import.meta.env?.['VITE_CHAVRUTA_LIVE_WS_RELAY_URL'] as string | undefined) ?? ''
  ).trim();

  const winLoc = typeof window !== 'undefined' ? window.location : undefined;
  const resolvedHostname = (hostname ?? winLoc?.hostname ?? '').trim();
  const resolvedHost = (host ?? winLoc?.host ?? '').trim();
  const resolvedProtocol = (protocol ?? winLoc?.protocol ?? 'https:') === 'http:' ? 'ws:' : 'wss:';

  let baseUrl: string;
  if (envRelay) {
    baseUrl = envRelay;
  } else if (!resolvedHost || shouldUseDefaultRelay(resolvedHostname)) {
    baseUrl = DEFAULT_CHAVRUTA_LIVE_WS_RELAY_URL;
  } else {
    baseUrl = `${resolvedProtocol}//${resolvedHost}${CHAVRUTA_LIVE_WS_PATH}`;
  }

  try {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set('voice', voice);
    parsed.searchParams.set('model', model);
    parsed.searchParams.set('lang', lang);
    if (level) {
      parsed.searchParams.set('level', normalizeChavrutaStudyLevel(level));
    }
    return parsed.toString();
  } catch {
    const params = new URLSearchParams({ voice, model, lang });
    if (level) {
      params.set('level', normalizeChavrutaStudyLevel(level));
    }
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}${params.toString()}`;
  }
}

export interface UseGeminiLiveChavrutaOptions {
  language?: string | undefined;
  passageContext?: ChavrutaPassageContext | undefined;
  onNavigateToSource?: (target: ValidatedSourceTarget) => void;
}

export interface UseGeminiLiveChavrutaResult {
  activeLang: ChavrutaLang;
  voiceName: ChavrutaVoiceName;
  setVoiceName: (voice: ChavrutaVoiceName) => void;
  modelName: string;
  setModelName: (model: string) => void;
  studyLevel: ChavrutaStudyLevel;
  setStudyLevel: (level: ChavrutaStudyLevel) => void;
  connectionStatus: ChavrutaConnectionStatus;
  statusMessage: string | null;
  errorMessage: string | null;
  rabbiState: RabbiState;
  rabbiExpression: RabbiExpression;
  audioLevel: number;
  subscribeAudioLevel: (listener: (level: number) => void) => () => void;
  subscribeBargeIn: (listener: () => void) => () => void;
  subscribeAnalyser: (listener: (node: AnalyserNode | null) => void) => () => void;
  isMicActive: boolean;
  isRabbiSpeaking: boolean;
  idleSecondsLeft: number;
  goAwaySecondsLeft: number | null;
  syncedRefLabel: string | null;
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
  sendScreenFrame: (
    jpeg: { data: string; bytes: number },
    noteText?: string
  ) => ChavrutaSnapshotResult;
  syncSourceContext: (
    context: ChavrutaPassageContext,
    getCanvas: () => HTMLCanvasElement | null,
    refLabel: string,
    sourceKey: string
  ) => void;
  syncCursorContext: (context: ChavrutaPassageContext) => void;
  workStage: ChavrutaWorkStage;
  showThinkingHint: boolean;
  lastSourceVerification: ChavrutaSourceVerificationInfo | null;
  activeTopicId: string;
  dafSyncEnabled: boolean;
  setDafSyncEnabled: (enabled: boolean) => void;
  activeFocusLabel: string | null;
  returnFromFocus: () => void;
  attachedSources: AttachedContextSource[];
  addContextSource: (source: AttachedContextSource) => { ok: boolean; warning?: string };
  toggleContextSource: (id: string, enabled: boolean) => void;
  toggleSaveSourceLocally: (id: string, savedLocally: boolean) => { ok: boolean; warning?: string };
  removeContextSource: (id: string) => void;
  visualHistory: VisualArtifact[];
  activeVisual: VisualArtifact | null;
  visualOpen: boolean;
  visualLoading: boolean;
  visualError: string | null;
  visualOffer: VisualRequest | null;
  openVisualStudio: (preferredArtifactId?: string) => void;
  closeVisualStudio: () => void;
  generateVisual: (kind: VisualKind, prompt: string, topic?: string) => Promise<VisualArtifact | null>;
  acceptVisualOffer: () => Promise<VisualArtifact | null>;
  dismissVisualOffer: () => void;
  selectVisualArtifact: (artifactId: string) => void;
}

export function useGeminiLiveChavruta(
  options: UseGeminiLiveChavrutaOptions = {}
): UseGeminiLiveChavrutaResult {
  const [voiceName, setVoiceNameState] = useState<ChavrutaVoiceName>(() => {
    if (typeof window === 'undefined') return 'Orus';
    const saved = window.localStorage.getItem(VOICE_STORAGE_KEY);
    return (saved as ChavrutaVoiceName) || 'Orus';
  });
  const [modelName, setModelNameState] = useState<string>(() => {
    if (typeof window === 'undefined') return CHAVRUTA_DEFAULT_LIVE_MODEL;
    return window.localStorage.getItem(MODEL_STORAGE_KEY) || CHAVRUTA_DEFAULT_LIVE_MODEL;
  });
  const [studyLevel, setStudyLevelState] = useState<ChavrutaStudyLevel>(() =>
    loadChavrutaStudyLevel()
  );

  const [connectionStatus, setConnectionStatus] =
    useState<ChavrutaConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rabbiState, setRabbiState] = useState<RabbiState>('listening');
  const audioLevelRef = useRef<number>(0);
  const audioLevelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const emitAudioLevel = useCallback((nextLevel: number) => {
    const clamped = Math.max(0, Math.min(1, nextLevel));
    if (Math.abs(clamped - audioLevelRef.current) < 0.005 && clamped !== 0) return;
    audioLevelRef.current = clamped;
    for (const listener of audioLevelListenersRef.current) {
      try {
        listener(clamped);
      } catch {
        // Never allow UI animation listeners to disrupt audio playback or the Live socket.
      }
    }
  }, []);
  const subscribeAudioLevel = useCallback((listener: (level: number) => void) => {
    audioLevelListenersRef.current.add(listener);
    listener(audioLevelRef.current);
    return () => {
      audioLevelListenersRef.current.delete(listener);
    };
  }, []);
  const bargeInListenersRef = useRef<Set<() => void>>(new Set());
  const emitBargeIn = useCallback(() => {
    for (const listener of bargeInListenersRef.current) {
      try {
        listener();
      } catch {
        // Never allow UI animation listeners to disrupt audio/WS turn-taking.
      }
    }
  }, []);
  const subscribeBargeIn = useCallback((listener: () => void) => {
    bargeInListenersRef.current.add(listener);
    return () => {
      bargeInListenersRef.current.delete(listener);
    };
  }, []);
  const analyserListenersRef = useRef<Set<(node: AnalyserNode | null) => void>>(new Set());
  const activeAnalyserRef = useRef<AnalyserNode | null>(null);
  const emitAnalyser = useCallback((node: AnalyserNode | null) => {
    if (activeAnalyserRef.current === node) return;
    activeAnalyserRef.current = node;
    for (const listener of analyserListenersRef.current) {
      try {
        listener(node);
      } catch {
        // Never allow UI viseme listeners to disrupt audio playback or WS turn-taking.
      }
    }
  }, []);
  const subscribeAnalyser = useCallback((listener: (node: AnalyserNode | null) => void) => {
    analyserListenersRef.current.add(listener);
    listener(activeAnalyserRef.current);
    return () => {
      analyserListenersRef.current.delete(listener);
    };
  }, []);
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const [isRabbiSpeaking, setIsRabbiSpeaking] = useState<boolean>(false);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number>(IDLE_TIMEOUT_SECONDS);
  const [goAwaySecondsLeft, setGoAwaySecondsLeft] = useState<number | null>(null);
  const [syncedRefLabel, setSyncedRefLabel] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<ChavrutaTranscriptEntry[]>([]);
  const [dafSyncEnabled, setDafSyncEnabledState] = useState<boolean>(() => loadDafSyncEnabled());
  const [activeFocusLabel, setActiveFocusLabel] = useState<string | null>(null);
  const [workStage, setWorkStage] = useState<ChavrutaWorkStage>('idle');
  const [showThinkingHint, setShowThinkingHint] = useState<boolean>(false);
  const [lastSourceVerification, setLastSourceVerification] =
    useState<ChavrutaSourceVerificationInfo | null>(null);
  const [activeTopicId, setActiveTopicId] = useState<string>('initial');
  const [attachedSources, setAttachedSources] = useState<AttachedContextSource[]>(() =>
    loadSavedContextSources()
  );

  const activeLang: ChavrutaLang = options.language
    ? normalizeChavrutaLang(options.language)
    : readActiveAppLanguage();

  const wsRef = useRef<WebSocket | null>(null);
  const sessionReadyRef = useRef<boolean>(false);
  const micRef = useRef<MicCaptureController | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const readingSyncRef = useRef<ChavrutaReadingSyncController | null>(null);
  if (!readingSyncRef.current && typeof window !== 'undefined') {
    readingSyncRef.current = new ChavrutaReadingSyncController(
      () => playbackRef.current?.getRemainingDurationMs() ?? 0
    );
  }
  const activeLangRef = useRef<ChavrutaLang>(activeLang);
  const prevActiveLangRef = useRef<ChavrutaLang>(activeLang);
  const passageContextRef = useRef<ChavrutaPassageContext | undefined>(options.passageContext);
  const voiceNameRef = useRef<ChavrutaVoiceName>(voiceName);
  const modelNameRef = useRef<string>(modelName);
  const studyLevelRef = useRef<ChavrutaStudyLevel>(studyLevel);
  const statusRef = useRef<ChavrutaConnectionStatus>(connectionStatus);
  const micActiveRef = useRef<boolean>(false);
  const rabbiSpeakingRef = useRef<boolean>(false);
  const manualOverrideTimerRef = useRef<number | null>(null);
  const lastOverrideStateRef = useRef<RabbiState | null>(null);
  const receivedGoAwayRef = useRef<boolean>(false);
  const manualDisconnectRef = useRef<boolean>(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastSnapshotAtRef = useRef<number>(0);
  const sourceSyncTimerRef = useRef<number | null>(null);
  const lastSyncedSourceKeyRef = useRef<string | null>(null);
  const syncedRefLabelRef = useRef<string | null>(null);
  const greetingSentForSessionRef = useRef<boolean>(false);
  const pendingLangSwitchRef = useRef<{ syncedRef: string | null } | null>(null);
  const onNavigateToSourceRef = useRef<UseGeminiLiveChavrutaOptions['onNavigateToSource']>(
    options.onNavigateToSource
  );
  const activeInputTurnIdRef = useRef<string | null>(null);
  const activeOutputTurnIdRef = useRef<string | null>(null);
  const interactionInProgressRef = useRef<boolean>(false);
  const dafSyncEnabledRef = useRef<boolean>(dafSyncEnabled);
  const attachedSourcesRef = useRef<AttachedContextSource[]>(attachedSources);
  const genTrackerRef = useRef<RequestGenerationTracker>(new RequestGenerationTracker());
  const cursorGuardRef = useRef<CursorSyncGuard>(new CursorSyncGuard());
  const spokenWaitGuardRef = useRef<SpokenWaitGuard>(new SpokenWaitGuard());
  const cursorSyncTimerRef = useRef<number | null>(null);
  const lastCursorSignatureRef = useRef<string | null>(null);
  const lastConfirmedCursorSigRef = useRef<string | null>(null);
  const pendingCursorSigsRef = useRef<Map<number, string>>(new Map());
  const pendingSourcePageKeyRef = useRef<string | null>(null);
  const thinkingHintTimerRef = useRef<number | null>(null);
  const activeTopicIdRef = useRef<string>('initial');
  const cursorActiveForTopicRef = useRef<boolean>(true);
  const hasConnectedOnceRef = useRef<boolean>(false);
  const sessionIdRef = useRef<string>(makeId('sess'));

  activeLangRef.current = activeLang;
  passageContextRef.current = options.passageContext;
  voiceNameRef.current = voiceName;
  modelNameRef.current = modelName;
  studyLevelRef.current = studyLevel;
  statusRef.current = connectionStatus;
  syncedRefLabelRef.current = syncedRefLabel;
  onNavigateToSourceRef.current = options.onNavigateToSource;
  dafSyncEnabledRef.current = dafSyncEnabled;
  attachedSourcesRef.current = attachedSources;

  const visual = useVisualStudio({
    lang: activeLang,
    getFolioLabel: () => passageContextRef.current?.folioLabel || '',
    getContextSnippet: () =>
      passageContextRef.current?.selectedLineTextHe ||
      passageContextRef.current?.gemaraTextHe?.slice(0, 1200) ||
      '',
  });
  const visualRef = useRef(visual);
  visualRef.current = visual;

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

  const clearThinkingHintTimer = useCallback(() => {
    if (thinkingHintTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(thinkingHintTimerRef.current);
      thinkingHintTimerRef.current = null;
    }
    setShowThinkingHint(false);
  }, []);

  const scheduleThinkingHintTimer = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (thinkingHintTimerRef.current !== null) {
      window.clearTimeout(thinkingHintTimerRef.current);
    }
    setShowThinkingHint(false);
    thinkingHintTimerRef.current = window.setTimeout(() => {
      thinkingHintTimerRef.current = null;
      setShowThinkingHint(true);
    }, DEFAULT_THINKING_UI_THRESHOLD_MS);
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

  const setStudyLevel = useCallback(
    (level: ChavrutaStudyLevel) => {
      const next = normalizeChavrutaStudyLevel(level);
      const changed = next !== studyLevelRef.current;
      setStudyLevelState(next);
      studyLevelRef.current = next;
      saveChavrutaStudyLevel(next);
      if (wsRef.current && sessionReadyRef.current && changed) {
        touchActivity();
        const sent = sendWsJson({ type: 'update_level', level: next });
        if (sent) {
          const meta = getChavrutaStudyLevelMeta(next, activeLangRef.current);
          appendOrMergeTranscript('system', 'context', `Study level updated: ${meta.label}`);
        }
      }
    },
    [appendOrMergeTranscript, sendWsJson, touchActivity]
  );

  const setDafSyncEnabled = useCallback((enabled: boolean) => {
    dafSyncEnabledRef.current = enabled;
    setDafSyncEnabledState(enabled);
    saveDafSyncEnabled(enabled);
    if (!enabled) {
      setActiveFocusLabel(null);
    }
  }, []);

  const returnFromFocus = useCallback(() => {
    setActiveFocusLabel(null);
    dispatchChavrutaDafFocus({
      id: makeId('ret'),
      category: 'gemara',
      action: 'return',
      origin: 'rabbi',
      timestamp: Date.now(),
    });
  }, []);

  const pushSilentContextUpdate = useCallback(
    (sources: AttachedContextSource[]) => {
      if (!wsRef.current || !sessionReadyRef.current) return;
      sendWsJson({
        type: 'silent_context',
        text: formatAttachedSourcesForPrompt(sources),
      });
    },
    [sendWsJson]
  );

  const addContextSource = useCallback(
    (source: AttachedContextSource): { ok: boolean; warning?: string } => {
      const prev = attachedSourcesRef.current;
      const next = [source, ...prev.filter((s) => s.id !== source.id)].slice(
        0,
        CHAVRUTA_MAX_CONTEXT_SOURCES
      );
      attachedSourcesRef.current = next;
      setAttachedSources(next);
      pushSilentContextUpdate(next);
      if (source.savedLocally) {
        const res = persistSavedContextSources(next);
        if (!res.ok) {
          return {
            ok: true,
            warning: 'ბრაუზერის მეხსიერება სავსეა — წყარო შენახულია მხოლოდ მიმდინარე სესიაში.',
          };
        }
      }
      return { ok: true };
    },
    [pushSilentContextUpdate]
  );

  const toggleContextSource = useCallback(
    (id: string, enabled: boolean) => {
      const next = attachedSourcesRef.current.map((s) =>
        s.id === id ? { ...s, enabled } : s
      );
      attachedSourcesRef.current = next;
      setAttachedSources(next);
      persistSavedContextSources(next);
      pushSilentContextUpdate(next);
    },
    [pushSilentContextUpdate]
  );

  const toggleSaveSourceLocally = useCallback(
    (id: string, savedLocally: boolean): { ok: boolean; warning?: string } => {
      const next = attachedSourcesRef.current.map((s) =>
        s.id === id ? { ...s, savedLocally } : s
      );
      const res = persistSavedContextSources(next);
      if (!res.ok && savedLocally) {
        return {
          ok: false,
          warning: 'ბრაუზერის მეხსიერება სავსეა — სცადეთ სხვა შენახული წყაროს წაშლა.',
        };
      }
      attachedSourcesRef.current = next;
      setAttachedSources(next);
      return { ok: true };
    },
    []
  );

  const removeContextSource = useCallback(
    (id: string) => {
      const next = attachedSourcesRef.current.filter((s) => s.id !== id);
      attachedSourcesRef.current = next;
      setAttachedSources(next);
      persistSavedContextSources(next);
      pushSilentContextUpdate(next);
    },
    [pushSilentContextUpdate]
  );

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

  const disconnectInternal = useCallback(
    async (preserveLangSwitch = false) => {
      manualDisconnectRef.current = true;
      receivedGoAwayRef.current = false;
      sessionReadyRef.current = false;
      greetingSentForSessionRef.current = false;
      if (!preserveLangSwitch) {
        pendingLangSwitchRef.current = null;
      }
      setGoAwaySecondsLeft(null);
      setStatusMessage(null);
      setErrorMessage(null);
      if (manualOverrideTimerRef.current !== null) {
        window.clearTimeout(manualOverrideTimerRef.current);
        manualOverrideTimerRef.current = null;
      }
      if (sourceSyncTimerRef.current !== null) {
        window.clearTimeout(sourceSyncTimerRef.current);
        sourceSyncTimerRef.current = null;
      }
      if (cursorSyncTimerRef.current !== null) {
        window.clearTimeout(cursorSyncTimerRef.current);
        cursorSyncTimerRef.current = null;
      }
      clearThinkingHintTimer();
      genTrackerRef.current.bumpGeneration();
      spokenWaitGuardRef.current.reset();
      pendingCursorSigsRef.current.clear();
      setWorkStage('idle');
      if (!preserveLangSwitch) {
        cursorGuardRef.current.reset();
        lastCursorSignatureRef.current = null;
        lastConfirmedCursorSigRef.current = null;
        setLastSourceVerification(null);
      }
      lastSyncedSourceKeyRef.current = null;
      if (!preserveLangSwitch) {
        syncedRefLabelRef.current = null;
        setSyncedRefLabel(null);
      }
      lastOverrideStateRef.current = null;
      finalizeStreamingTurns();
      await stopMicInternal();
      playbackRef.current?.stopAndFlush();
      readingSyncRef.current?.clear();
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
      emitAudioLevel(0);
      setConnectionStatus('disconnected');
      setRabbiState('listening');
    },
    [clearThinkingHintTimer, emitAudioLevel, finalizeStreamingTurns, stopMicInternal]
  );

  const disconnect = useCallback(async () => {
    await disconnectInternal(false);
  }, [disconnectInternal]);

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
      await disconnectInternal(pendingLangSwitchRef.current !== null);
    }

    if (hasConnectedOnceRef.current) {
      chavrutaTelemetry.recordReconnect();
    }
    hasConnectedOnceRef.current = true;
    sessionIdRef.current = makeId('sess');
    cursorGuardRef.current.reset();
    lastCursorSignatureRef.current = null;
    pendingCursorSigsRef.current.clear();

    manualDisconnectRef.current = false;
    receivedGoAwayRef.current = false;
    sessionReadyRef.current = false;
    greetingSentForSessionRef.current = false;
    setGoAwaySecondsLeft(null);
    setErrorMessage(null);
    setWorkStage('thinking');
    scheduleThinkingHintTimer();
    setStatusMessage('Connecting to Rabbi Avraham…');
    setConnectionStatus('connecting');
    applyAutoState('thinking');

    if (!playbackRef.current) {
      const queue = new PcmPlaybackQueue((playing, level) => {
        const transitioned = rabbiSpeakingRef.current !== playing;
        rabbiSpeakingRef.current = playing;
        if (playing) {
          emitAudioLevel(level);
          if (transitioned) {
            setIsRabbiSpeaking(true);
            applyAutoState('speaking');
          }
        } else {
          if (!micActiveRef.current) {
            emitAudioLevel(0);
          }
          if (transitioned) {
            setIsRabbiSpeaking(false);
            applyAutoState('listening');
          }
        }
      });
      queue.subscribeAnalyser(emitAnalyser);
      playbackRef.current = queue;
    }

    const wsUrl = buildChavrutaLiveWsUrl({
      voice: voiceNameRef.current || 'Orus',
      model: modelNameRef.current || CHAVRUTA_DEFAULT_LIVE_MODEL,
      lang: activeLangRef.current,
      level: studyLevelRef.current,
    });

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
            if (!greetingSentForSessionRef.current) {
              greetingSentForSessionRef.current = true;
              const pendingSwitch = pendingLangSwitchRef.current;
              pendingLangSwitchRef.current = null;
              applyAutoState('thinking');
              if (pendingSwitch) {
                const refHint =
                  pendingSwitch.syncedRef ?? passageContextRef.current?.folioLabel ?? null;
                const formatted = passageContextRef.current
                  ? formatPassageContextText(passageContextRef.current)
                  : '';
                const switchText = formatted
                  ? `${buildLanguageSwitchPrompt(activeLangRef.current, refHint)}\n\n${formatted}`
                  : buildLanguageSwitchPrompt(activeLangRef.current, refHint);
                sendWsJson({ type: 'client_text', text: switchText });
                appendOrMergeTranscript(
                  'system',
                  'context',
                  `Language switched to ${activeLangRef.current.toUpperCase()}`
                );
              } else {
                sendWsJson({
                  type: 'client_text',
                  text: buildOpeningGreetingPrompt(
                    activeLangRef.current,
                    passageContextRef.current ?? null
                  ),
                });
              }
            } else {
              applyAutoState('listening');
            }
            if (attachedSourcesRef.current.some((s) => s.enabled)) {
              sendWsJson({
                type: 'silent_context',
                text: formatAttachedSourcesForPrompt(attachedSourcesRef.current),
              });
            }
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

          case 'navigate_to_source': {
            const validated = validateNavigateSourceArgs(msg);
            if (validated.ok) {
              onNavigateToSourceRef.current?.(validated);
            }
            break;
          }

          case 'focus_daf_section': {
            const validated = validateDafFocusArgs(msg as Record<string, unknown>);
            if (validated.ok && dafSyncEnabledRef.current) {
              if (validated.action === 'return') {
                setActiveFocusLabel(null);
              } else {
                const catLabel = getDafFocusCategoryLabel(validated.category, activeLangRef.current);
                setActiveFocusLabel(validated.label || (validated.query ? `${catLabel} — ${validated.query}` : catLabel));
              }
              dispatchChavrutaDafFocus({
                id: makeId('foc'),
                category: validated.category,
                ...(validated.query ? { query: validated.query } : {}),
                ...(validated.label ? { label: validated.label } : {}),
                action: validated.action,
                origin: 'rabbi',
                timestamp: Date.now(),
              });
            }
            break;
          }

          case 'visual_explanation': {
            const validated = validateVisualToolArgs(msg as Record<string, unknown>);
            if (validated.ok) {
              const req: VisualRequest = {
                id: makeVisualId('vis'),
                kind: validated.kind,
                mode: validated.mode,
                topic: validated.topic,
                prompt: validated.prompt,
                language: activeLangRef.current,
                origin: 'rabbi',
                timestamp: Date.now(),
              };
              if (validated.mode === 'show') {
                void visualRef.current.generateVisual(
                  validated.kind,
                  validated.prompt,
                  validated.topic,
                  'rabbi'
                );
              } else {
                visualRef.current.receiveVisualOffer(req);
              }
            }
            break;
          }

          case 'silent_context_ack': {
            const seq = typeof msg.sequence === 'number' ? msg.sequence : null;
            if (seq !== null) {
              const sig = pendingCursorSigsRef.current.get(seq);
              pendingCursorSigsRef.current.delete(seq);
              if (msg.accepted === false) {
                chavrutaTelemetry.recordStaleDiscard();
              } else if (sig) {
                lastConfirmedCursorSigRef.current = sig;
              }
            }
            break;
          }

          case 'work_stage': {
            const gen = typeof msg.generationId === 'number' ? msg.generationId : null;
            if (gen !== null && !genTrackerRef.current.isGenerationActive(gen)) {
              chavrutaTelemetry.recordStaleDiscard();
              break;
            }
            if (isValidWorkStage(msg.stage)) {
              setWorkStage(msg.stage);
              if (msg.stage === 'thinking' || msg.stage === 'retrieving' || msg.stage === 'verifying') {
                if (thinkingHintTimerRef.current === null && !rabbiSpeakingRef.current) {
                  scheduleThinkingHintTimer();
                }
              } else if (
                msg.stage === 'streaming' ||
                msg.stage === 'completed' ||
                msg.stage === 'failed' ||
                msg.stage === 'cancelled' ||
                msg.stage === 'idle'
              ) {
                clearThinkingHintTimer();
              }
            }
            break;
          }

          case 'source_verification': {
            const gen = typeof msg.generationId === 'number' ? msg.generationId : null;
            if (gen !== null && !genTrackerRef.current.isGenerationActive(gen)) {
              chavrutaTelemetry.recordStaleDiscard();
              break;
            }
            const status: SourceVerificationStatus = isValidVerificationStatus(msg.verificationStatus)
              ? msg.verificationStatus
              : msg.found === true
                ? 'partially_verified'
                : 'unverified';
            setLastSourceVerification({
              found: msg.found === true,
              verificationStatus: status,
              ...(typeof msg.ref === 'string' && msg.ref ? { ref: msg.ref } : {}),
              ...(typeof msg.url === 'string' && msg.url ? { url: msg.url } : {}),
              ...(typeof msg.versionTitle === 'string' && msg.versionTitle
                ? { versionTitle: msg.versionTitle }
                : {}),
              ...(typeof msg.retrievedAt === 'string' && msg.retrievedAt
                ? { retrievedAt: msg.retrievedAt }
                : {}),
              ...(typeof msg.decision === 'string' && msg.decision ? { decision: msg.decision } : {}),
              ...(typeof msg.reason === 'string' && msg.reason ? { reason: msg.reason } : {}),
              ...(typeof msg.requestId === 'string' && msg.requestId
                ? { requestId: msg.requestId }
                : {}),
            });
            break;
          }

          case 'lookup_daf_source': {
            const callId = typeof msg.id === 'string' && msg.id.trim() ? msg.id.trim() : '';
            if (callId) {
              const found = lookupActiveDafSources(
                passageContextRef.current,
                msg.category,
                msg.query
              );
              sendWsJson({
                type: 'tool_response',
                id: callId,
                name: LOOKUP_DAF_SOURCE_TOOL_NAME,
                response: found as unknown as Record<string, unknown>,
              });
              const focusCat: DafFocusCategory | null = normalizeDafFocusCategory(msg.category);
              if (focusCat && dafSyncEnabledRef.current && found.found) {
                const qText = typeof msg.query === 'string' ? msg.query.trim() : '';
                const firstEntryLabel = found.entries[0]?.label?.trim() || '';
                const queryHint = qText || firstEntryLabel;
                if (queryHint) {
                  const catLabel = getDafFocusCategoryLabel(focusCat, activeLangRef.current);
                  setActiveFocusLabel(`${catLabel} — ${queryHint}`);
                  dispatchChavrutaDafFocus({
                    id: makeId('lkp'),
                    category: focusCat,
                    query: queryHint,
                    label: `${catLabel} — ${queryHint}`,
                    action: 'focus',
                    origin: 'lookup',
                    timestamp: Date.now(),
                  });
                }
              }
            }
            break;
          }

          case 'interaction_status': {
            const st = typeof msg.status === 'string' ? msg.status : '';
            if (st === 'IN_PROGRESS' || st === 'REQUIRES_ACTION') {
              interactionInProgressRef.current = true;
              if (!rabbiSpeakingRef.current && !lastOverrideStateRef.current) {
                applyAutoState('thinking');
              }
            } else if (st === 'IDLE') {
              interactionInProgressRef.current = false;
              if (!rabbiSpeakingRef.current) {
                applyAutoState('listening');
              }
            }
            break;
          }

          case 'level_updated': {
            if (isValidChavrutaStudyLevel(msg.level)) {
              const confirmed = normalizeChavrutaStudyLevel(msg.level);
              studyLevelRef.current = confirmed;
              setStudyLevelState(confirmed);
            }
            break;
          }

          case 'interrupted':
            interactionInProgressRef.current = false;
            clearThinkingHintTimer();
            setWorkStage('cancelled');
            genTrackerRef.current.bumpGeneration();
            playbackRef.current?.stopAndFlush();
            emitAudioLevel(0);
            emitBargeIn();
            readingSyncRef.current?.clear();
            finalizeStreamingTurns();
            applyAutoState('listening');
            setStatusMessage('Listening — go ahead with your question.');
            break;

          case 'input_transcription':
            if (typeof msg.text === 'string' && msg.text) {
              if (rabbiSpeakingRef.current) {
                emitAudioLevel(0);
                emitBargeIn();
              }
              appendOrMergeTranscript('user', 'speech', msg.text, activeInputTurnIdRef, false);
            }
            break;

          case 'output_transcription':
            if (typeof msg.text === 'string' && msg.text) {
              const chunkText = msg.text;
              clearThinkingHintTimer();
              setWorkStage('streaming');
              readingSyncRef.current?.enqueueChunk(chunkText);
              appendOrMergeTranscript('rabbi', 'speech', chunkText, activeOutputTurnIdRef, false);
              if (!lastOverrideStateRef.current) {
                const cue = inferRabbiExpressionCue(chunkText);
                if (cue === 'aha' || cue === 'challenging') {
                  applyManualToolState(expressionToRabbiState(cue));
                }
              }
            }
            break;

          case 'audio':
            if (typeof msg.data === 'string' && msg.data) {
              clearThinkingHintTimer();
              setWorkStage('streaming');
              playbackRef.current?.enqueueBase64Pcm(msg.data);
            }
            break;

          case 'turn_complete':
            readingSyncRef.current?.finishTurn();
            finalizeStreamingTurns();
            if (!rabbiSpeakingRef.current) {
              if (interactionInProgressRef.current) {
                applyAutoState('thinking');
                setWorkStage('thinking');
              } else {
                clearThinkingHintTimer();
                setWorkStage('completed');
                applyAutoState('listening');
              }
            } else {
              clearThinkingHintTimer();
              setWorkStage('completed');
            }
            break;

          case 'error': {
            interactionInProgressRef.current = false;
            clearThinkingHintTimer();
            setWorkStage('failed');
            chavrutaTelemetry.recordSessionError();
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
            interactionInProgressRef.current = false;
            sawClosedEvent = true;
            window.clearTimeout(connectTimeout);
            const code = typeof msg.code === 'number' ? msg.code : 1000;
            const reason = typeof msg.reason === 'string' ? msg.reason : '';
            sessionReadyRef.current = false;
            wsRef.current = null;
            void stopMicInternal();
            playbackRef.current?.stopAndFlush();
            readingSyncRef.current?.clear();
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
        readingSyncRef.current?.clear();
        finalizeStreamingTurns();
        if (!manualDisconnectRef.current && event.code !== 1000 && typeof console !== 'undefined') {
          let safeHost = '';
          try {
            safeHost = new URL(wsUrl).host;
          } catch {
            safeHost = 'unknown';
          }
          const safeReason = (event.reason || '')
            .replace(/(AIza[0-9A-Za-z_-]{8,})/g, '[redacted]')
            .replace(/([?&](?:key|token|api_?key)=)[^&\s"'<>]+/gi, '$1[redacted]')
            .slice(0, 140);
          console.warn(
            JSON.stringify({
              scope: 'chavruta-live-ws-client',
              event: 'close',
              host: safeHost,
              code: event.code,
              wasClean: event.wasClean,
              ...(safeReason ? { reason: safeReason } : {}),
            })
          );
        }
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
    clearThinkingHintTimer,
    disconnectInternal,
    emitAnalyser,
    emitAudioLevel,
    emitBargeIn,
    finalizeStreamingTurns,
    handleCloseState,
    scheduleThinkingHintTimer,
    sendWsJson,
    stopMicInternal,
    touchActivity,
  ]);

  const toggleMic = useCallback(async () => {
    if (micActiveRef.current) {
      await stopMicInternal();
      if (!rabbiSpeakingRef.current) {
        emitAudioLevel(0);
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
            emitAudioLevel(rms);
            if (rms > 0.04) {
              emitBargeIn();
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
  }, [applyAutoState, connect, emitAudioLevel, emitBargeIn, sendWsJson, stopMicInternal, touchActivity]);

  const interruptRabbi = useCallback(() => {
    playbackRef.current?.stopAndFlush();
    emitAudioLevel(0);
    emitBargeIn();
    readingSyncRef.current?.clear();
    finalizeStreamingTurns();
    applyAutoState('listening');
    setStatusMessage('Paused Rabbi Avraham — listening for your question.');
  }, [applyAutoState, emitAudioLevel, emitBargeIn, finalizeStreamingTurns]);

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

      // Advance generation so in-flight results from an earlier turn cannot overwrite this turn.
      const generationId = genTrackerRef.current.bumpGeneration();
      const { requestId } = genTrackerRef.current.beginRequest('txt');
      const decision = routeChavrutaIntent(text, {
        currentTopicId: activeTopicIdRef.current,
        hasActiveDafCursor: Boolean(passageContextRef.current?.tractateId && passageContextRef.current?.dafId),
        cursorActiveForTopic: cursorActiveForTopicRef.current,
        requestId,
      });

      if (decision.intent === 'topic_pivot') {
        activeTopicIdRef.current = decision.topicId;
        cursorActiveForTopicRef.current = false;
        setActiveTopicId(decision.topicId);
        setLastSourceVerification(null);
      } else if (decision.intent === 'active_daf') {
        cursorActiveForTopicRef.current = true;
      }

      appendOrMergeTranscript('user', 'text', text);
      applyAutoState('thinking');
      setWorkStage('thinking');
      scheduleThinkingHintTimer();

      const sent = sendWsJson({
        type: 'client_text',
        text,
        requestId,
        generationId,
        topicId: activeTopicIdRef.current,
      });
      if (!sent) {
        clearThinkingHintTimer();
        setWorkStage('failed');
        setErrorMessage('Failed to send message.');
      }
      return sent;
    },
    [
      appendOrMergeTranscript,
      applyAutoState,
      clearThinkingHintTimer,
      connect,
      finalizeStreamingTurns,
      scheduleThinkingHintTimer,
      sendWsJson,
      touchActivity,
    ]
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
      const generationId = genTrackerRef.current.bumpGeneration();
      const { requestId } = genTrackerRef.current.beginRequest('pas');
      cursorActiveForTopicRef.current = true;
      applyAutoState('thinking');
      setWorkStage('thinking');
      scheduleThinkingHintTimer();
      const sent = sendWsJson({
        type: 'client_text',
        requestId,
        generationId,
        topicId: activeTopicIdRef.current,
        text: `Let us study this Talmud sugya in depth from the Vilna Daf. Prioritize the Focused Passage / Focused Word cursor below as your exact starting line. Read the relevant Hebrew/Aramaic text verbatim word-for-word (never paraphrasing when reading), unpack the pshat, explicitly distinguish textual proof (raya) from svara, incorporate exact relevant Rashi and Tosafot insights and any kushya/terutz, and close with one focused Socratic question:\n\n${formatted}`,
      });
      if (!sent) {
        clearThinkingHintTimer();
        setWorkStage('failed');
        setErrorMessage('Failed to send passage context.');
      }
      return sent;
    },
    [
      appendOrMergeTranscript,
      applyAutoState,
      clearThinkingHintTimer,
      connect,
      finalizeStreamingTurns,
      scheduleThinkingHintTimer,
      sendWsJson,
      touchActivity,
    ]
  );

  const dispatchSnapshotFrames = useCallback(
    (
      canvas: HTMLCanvasElement | null,
      folioLabel: string,
      noteText: string
    ): ChavrutaSnapshotResult => {
      const now = Date.now();
      if (now - lastSnapshotAtRef.current < SNAPSHOT_MIN_INTERVAL_MS) {
        return { ok: false, error: 'Snapshot rate-limited (max 1 per second).' };
      }
      const jpeg = capturePdfCanvasSnapshotJpeg(canvas, 1024, 0.78);
      if (!jpeg) {
        return { ok: false, error: 'PDF page canvas is not ready yet.' };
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
        text: noteText,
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
    [appendOrMergeTranscript, sendWsJson, touchActivity]
  );

  const sendPageSnapshot = useCallback(
    async (
      canvas: HTMLCanvasElement | null,
      folioLabel: string
    ): Promise<ChavrutaSnapshotResult> => {
      if (!capturePdfCanvasSnapshotJpeg(canvas, 1024, 0.78)) {
        return { ok: false, error: 'PDF page canvas is not ready yet.' };
      }
      if (!wsRef.current || !sessionReadyRef.current) {
        const ok = await connect();
        if (!ok || !wsRef.current) {
          return { ok: false, error: 'Connect your Live session first.' };
        }
      }
      return dispatchSnapshotFrames(
        canvas,
        folioLabel,
        `Here is a visual snapshot of the current Vilna Daf (${folioLabel}). Please keep this page layout in mind as we learn.`
      );
    },
    [connect, dispatchSnapshotFrames]
  );

  const sendScreenFrame = useCallback(
    (jpeg: { data: string; bytes: number }, noteText?: string): ChavrutaSnapshotResult => {
      if (!wsRef.current || !sessionReadyRef.current) {
        return { ok: false, error: 'Live session is not connected.' };
      }
      const now = Date.now();
      if (now - lastSnapshotAtRef.current < SNAPSHOT_MIN_INTERVAL_MS) {
        return { ok: false, error: 'rate_limited' };
      }
      lastSnapshotAtRef.current = now;
      touchActivity();
      const videoSent = sendWsJson({
        type: 'video',
        data: jpeg.data,
        mimeType: 'image/jpeg',
      });
      if (!videoSent) {
        return { ok: false, error: 'Failed to send screen frame.' };
      }
      if (noteText) {
        sendWsJson({
          type: 'text_realtime',
          text: noteText,
        });
      }
      return { ok: true, bytes: jpeg.bytes };
    },
    [sendWsJson, touchActivity]
  );

  const syncSourceContext = useCallback(
    (
      context: ChavrutaPassageContext,
      getCanvas: () => HTMLCanvasElement | null,
      refLabel: string,
      sourceKey: string
    ) => {
      if (!sourceKey || lastSyncedSourceKeyRef.current === sourceKey) {
        return;
      }
      if (sourceSyncTimerRef.current !== null) {
        window.clearTimeout(sourceSyncTimerRef.current);
      }
      const nextDocId = (context.tractateId || refLabel).trim();
      const nextPageId = (context.dafId || refLabel).trim();
      pendingSourcePageKeyRef.current = `${nextDocId}::${nextPageId}`;
      if (cursorSyncTimerRef.current !== null) {
        window.clearTimeout(cursorSyncTimerRef.current);
        cursorSyncTimerRef.current = null;
      }
      sourceSyncTimerRef.current = window.setTimeout(() => {
        sourceSyncTimerRef.current = null;
        pendingSourcePageKeyRef.current = null;
        if (lastSyncedSourceKeyRef.current === sourceKey) return;
        syncedRefLabelRef.current = refLabel;
        setSyncedRefLabel(refLabel);
        if (!wsRef.current || !sessionReadyRef.current) {
          return;
        }
        lastSyncedSourceKeyRef.current = sourceKey;
        const formatted = formatPassageContextText(context);
        if (formatted) {
          touchActivity();
          const docId = context.tractateId || refLabel;
          const pageId = context.dafId || refLabel;
          cursorGuardRef.current.invalidateForPageChange(docId, pageId);
          const seq = cursorGuardRef.current.allocateSequence();
          // Use silent_context so switching the viewer page updates the active reference
          // WITHOUT forcing the model to abandon the user's current topic or repeat its greeting.
          sendWsJson({
            type: 'silent_context',
            sequence: seq,
            documentId: docId,
            pageId,
            text: `[VIEWER PAGE UPDATED — SILENT REFERENCE ONLY: ${refLabel}. If the user asks about this page or "this line", use this updated context. If the user is currently discussing another topic, keep following their topic without pulling them back.]\n\n${formatted}`,
          });
        }
        const canvas = getCanvas();
        if (canvas) {
          dispatchSnapshotFrames(
            canvas,
            refLabel,
            `Updated visual snapshot for ${refLabel} (reference context only).`
          );
        }
        appendOrMergeTranscript('system', 'context', `Synced to ${refLabel}`);
      }, SOURCE_SYNC_DEBOUNCE_MS);
    },
    [appendOrMergeTranscript, dispatchSnapshotFrames, sendWsJson, touchActivity]
  );

  const syncCursorContext = useCallback(
    (context: ChavrutaPassageContext) => {
      if (typeof window === 'undefined') return;
      const docId = (context.tractateId || context.folioLabel || '').trim();
      const pageId = (context.dafId || context.folioLabel || '').trim();
      const lineHe = (context.selectedLineTextHe || '').trim();
      const word = (context.selectedHotspotWord || '').trim();
      const section = (context.activeSection || '').trim();
      if (!docId || !pageId || (!lineHe && !word && !section)) return;
      // Avoid sending a redundant cursor frame while a full page sync for the same page is already queued.
      if (pendingSourcePageKeyRef.current === `${docId}::${pageId}`) return;

      const sig = `${docId}::${pageId}::${section}::${word}::${lineHe.slice(0, 140)}`;
      if (sig === lastCursorSignatureRef.current) return;

      if (cursorSyncTimerRef.current !== null) {
        window.clearTimeout(cursorSyncTimerRef.current);
      }
      cursorSyncTimerRef.current = window.setTimeout(() => {
        cursorSyncTimerRef.current = null;
        if (!wsRef.current || !sessionReadyRef.current) return;

        cursorGuardRef.current.invalidateForPageChange(docId, pageId);
        const sequence = cursorGuardRef.current.allocateSequence();
        const payload = {
          sessionId: sessionIdRef.current,
          documentId: docId,
          pageId,
          ...(section ? { section } : {}),
          ...(word ? { word } : {}),
          ...(lineHe ? { lineTextHe: lineHe.slice(0, 600) } : {}),
          sequence,
          timestamp: Date.now(),
          sourceId: `${docId}:${pageId}`,
        };
        const check = cursorGuardRef.current.acceptCursor(payload);
        if (!check.accepted) {
          chavrutaTelemetry.recordStaleDiscard();
          return;
        }
        lastCursorSignatureRef.current = sig;
        cursorActiveForTopicRef.current = true;
        pendingCursorSigsRef.current.set(sequence, sig);
        if (pendingCursorSigsRef.current.size > 40) {
          const oldest = pendingCursorSigsRef.current.keys().next().value;
          if (oldest !== undefined) pendingCursorSigsRef.current.delete(oldest);
        }

        const formattedCursor = [
          `[ACTIVE DAF CURSOR UPDATE #${sequence} — SILENT]`,
          `Daf: ${context.folioLabel} (${docId} ${pageId})`,
          section ? `Section: ${section}` : '',
          word ? `Selected Word/Hotspot: "${word}"` : '',
          lineHe ? `Selected Line (HE): ${lineHe.slice(0, 600)}` : '',
          `INSTRUCTION: Treat this as the exact line/word where the user is currently standing if they ask to start here or explain "this line". Do NOT interrupt your current reply or pull a user back if they pivoted to an unrelated topic.`,
        ]
          .filter(Boolean)
          .join('\n');

        const sent = sendWsJson({
          type: 'silent_context',
          text: formattedCursor,
          sequence,
          documentId: docId,
          pageId,
        });
        if (!sent) {
          pendingCursorSigsRef.current.delete(sequence);
          // Preserve last confirmed signature so next update retries cleanly.
          lastCursorSignatureRef.current = lastConfirmedCursorSigRef.current;
        }
      }, DEFAULT_CURSOR_DEBOUNCE_MS);
    },
    [sendWsJson]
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

  // Reconnect cleanly when the app language switcher changes mid-session so systemInstruction updates.
  useEffect(() => {
    const prev = prevActiveLangRef.current;
    if (prev === activeLang) return;
    prevActiveLangRef.current = activeLang;
    activeLangRef.current = activeLang;

    if (wsRef.current && sessionReadyRef.current) {
      pendingLangSwitchRef.current = {
        syncedRef: syncedRefLabelRef.current ?? passageContextRef.current?.folioLabel ?? null,
      };
      lastSyncedSourceKeyRef.current = null;
      void connect();
    }
  }, [activeLang, connect]);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      sessionReadyRef.current = false;
      pendingLangSwitchRef.current = null;
      if (manualOverrideTimerRef.current !== null) {
        window.clearTimeout(manualOverrideTimerRef.current);
      }
      if (sourceSyncTimerRef.current !== null) {
        window.clearTimeout(sourceSyncTimerRef.current);
      }
      if (cursorSyncTimerRef.current !== null) {
        window.clearTimeout(cursorSyncTimerRef.current);
      }
      if (thinkingHintTimerRef.current !== null) {
        window.clearTimeout(thinkingHintTimerRef.current);
      }
      void micRef.current?.stop().catch(() => undefined);
      void playbackRef.current?.dispose().catch(() => undefined);
      readingSyncRef.current?.clear();
      try {
        wsRef.current?.close(1000, 'unmount');
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, []);

  return {
    activeLang,
    voiceName,
    setVoiceName,
    modelName,
    setModelName,
    studyLevel,
    setStudyLevel,
    connectionStatus,
    statusMessage,
    errorMessage,
    rabbiState,
    rabbiExpression: rabbiStateToExpression(rabbiState),
    audioLevel: 0,
    subscribeAudioLevel,
    subscribeBargeIn,
    subscribeAnalyser,
    isMicActive,
    isRabbiSpeaking,
    idleSecondsLeft,
    goAwaySecondsLeft,
    syncedRefLabel,
    transcript,
    clearTranscript,
    connect,
    disconnect,
    toggleMic,
    interruptRabbi,
    sendTextMessage,
    studyPassage,
    sendPageSnapshot,
    sendScreenFrame,
    syncSourceContext,
    syncCursorContext,
    workStage,
    showThinkingHint,
    lastSourceVerification,
    activeTopicId,
    dafSyncEnabled,
    setDafSyncEnabled,
    activeFocusLabel,
    returnFromFocus,
    attachedSources,
    addContextSource,
    toggleContextSource,
    toggleSaveSourceLocally,
    removeContextSource,
    visualHistory: visual.visualHistory,
    activeVisual: visual.activeVisual,
    visualOpen: visual.visualOpen,
    visualLoading: visual.visualLoading,
    visualError: visual.visualError,
    visualOffer: visual.visualOffer,
    openVisualStudio: visual.openVisualStudio,
    closeVisualStudio: () => visual.closeVisualStudio(false),
    generateVisual: (kind: VisualKind, prompt: string, topic?: string) =>
      visual.generateVisual(kind, prompt, topic, 'user'),
    acceptVisualOffer: visual.acceptVisualOffer,
    dismissVisualOffer: visual.dismissVisualOffer,
    selectVisualArtifact: visual.selectVisualArtifact,
  };
}
