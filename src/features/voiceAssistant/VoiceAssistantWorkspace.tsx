import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Square,
  X,
} from "lucide-react";
import { RabbiCharacterStage } from "./RabbiCharacterStage";
import { detectCalendarIntent } from "../../lib/hebrewCalendarHelper";
import {
  BARGE_IN_SETTLE_MS,
  POST_SPEECH_COOLDOWN_MS,
  isRecentAssistantEcho,
} from "../../lib/voiceEchoGuard";
import {
  AI_MODE_OPTIONS,
  VOICE_LANG_OPTIONS,
  detectRtlFromText,
  type AiModeSelection,
  type AiQueryTier,
  type AssistantCharacterState,
  type CharacterAssetMap,
  type ConversationTurn,
  type SourceCitation,
  type VoiceLang,
} from "./types";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface FallbackAskResponse {
  ok: boolean;
  answer?: string;
  providerName?: string;
  modelUsed?: string;
  fallbackCount?: number;
  latencyMs?: number;
  tier?: AiQueryTier;
  tierLabel?: string;
  needsRag?: boolean;
  sources?: SourceCitation[];
  reranked?: boolean;
  error?: string;
  message?: string;
}

function getSafeExternalUrl(raw?: string | undefined): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

interface ProviderHealthRow {
  providerId: string;
  providerName: string;
  role: "primary" | "fallback" | "reranker";
  priority: number;
  model: string;
  configured: boolean;
  reachable?: boolean;
  httpStatus?: number;
  latencyMs?: number;
  note?: string;
}

interface HealthResponse {
  ok: boolean;
  checkedAt: string;
  configuredCount: number;
  totalChatProviders: number;
  cohereConfigured: boolean;
  providers: ProviderHealthRow[];
}

export interface VoiceAssistantWorkspaceProps {
  /**
   * Optional custom GIF/WebP/PNG paths for any of the 6 mascot states.
   */
  characterAssets?: Partial<CharacterAssetMap> | undefined;
}

type TtsStatus = "idle" | "playing" | "paused";

const MIC_DEBOUNCE_MS = 220;
const EMERGE_DURATION_MS = 500;
const RETURN_DURATION_MS = 850;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getSpeechSynthesisSafe(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  if (!("speechSynthesis" in window) || !window.speechSynthesis) return null;
  return window.speechSynthesis;
}

function detectResponseLang(text: string, fallback: VoiceLang): VoiceLang {
  if (detectRtlFromText(text)) return "he-IL";
  if (/[\u10A0-\u10FF]/.test(text)) return "ka-GE";
  if (fallback === "en-US" && /[A-Za-z]/.test(text)) return "en-US";
  return fallback;
}

function findNativeVoiceForLang(
  synth: SpeechSynthesis,
  lang: VoiceLang,
): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  if (!voices.length) return null;
  const lower = lang.toLowerCase();
  const base = lower.split("-")[0] ?? lower;
  const matchesBase = (vLang: string) => {
    const normalized = vLang.toLowerCase();
    if (base === "he") {
      return normalized.startsWith("he") || normalized.startsWith("iw");
    }
    return normalized.startsWith(base);
  };

  const exact = voices.find((v) => v.lang.toLowerCase() === lower);
  if (exact) return exact;
  return voices.find((v) => matchesBase(v.lang)) ?? null;
}

async function waitForVoicesIfEmpty(synth: SpeechSynthesis, timeoutMs = 150): Promise<void> {
  if (synth.getVoices().length > 0) return;
  if (typeof synth.addEventListener !== "function") return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        synth.removeEventListener?.("voiceschanged", finish);
      } catch {
        // ignore
      }
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    try {
      synth.addEventListener("voiceschanged", finish, { once: true });
    } catch {
      finish();
    }
  });
}

const REMOTE_TTS_MAX_CHARS = 2000;

export const VoiceAssistantWorkspace: React.FC<VoiceAssistantWorkspaceProps> = ({
  characterAssets,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const [characterState, setCharacterState] = useState<AssistantCharacterState>("idle");
  const [thinkingHint, setThinkingHint] = useState<string | undefined>(undefined);
  const [lang, setLang] = useState<VoiceLang>("he-IL");
  const [selectedMode, setSelectedMode] = useState<AiModeSelection>("auto");
  const [questionInput, setQuestionInput] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [voiceNotice, setVoiceNotice] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<TtsStatus>("idle");
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsSourceLabel, setTtsSourceLabel] = useState("");
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Settings / Health Check modal state
  const [healthOpen, setHealthOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const activeTtsEngineRef = useRef<"native" | "remote" | null>(null);
  const activeListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const characterStateRef = useRef<AssistantCharacterState>("idle");
  const lastSpokenTextRef = useRef("");
  const lastSpeechEndedAtRef = useRef(0);
  const postSpeechCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bargeInTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMicTapRef = useRef(0);
  const finalTranscriptRef = useRef("");
  const emergeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const turnsRef = useRef<ConversationTurn[]>([]);
  const askRouterRef = useRef<(q: string, opts?: { fromVoice?: boolean }) => Promise<void>>(
    async () => {},
  );

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    characterStateRef.current = characterState;
  }, [characterState]);

  const setCharacterStateSync = useCallback((next: AssistantCharacterState) => {
    characterStateRef.current = next;
    setCharacterState(next);
  }, []);

  const clearCooldownTimer = useCallback(() => {
    if (postSpeechCooldownTimerRef.current) {
      clearTimeout(postSpeechCooldownTimerRef.current);
      postSpeechCooldownTimerRef.current = null;
    }
  }, []);

  const markSpeechEnded = useCallback(
    (spokenText?: string) => {
      if (isSpeakingRef.current || spokenText) {
        lastSpeechEndedAtRef.current = Date.now();
        if (spokenText) {
          lastSpokenTextRef.current = spokenText;
        }
      }
      isSpeakingRef.current = false;
      clearCooldownTimer();
      postSpeechCooldownTimerRef.current = setTimeout(() => {
        postSpeechCooldownTimerRef.current = null;
      }, POST_SPEECH_COOLDOWN_MS);
    },
    [clearCooldownTimer],
  );

  const langOption = useMemo(
    () => VOICE_LANG_OPTIONS.find((item) => item.code === lang) ?? VOICE_LANG_OPTIONS[0]!,
    [lang],
  );

  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const clearTimers = useCallback(() => {
    if (emergeTimerRef.current) {
      clearTimeout(emergeTimerRef.current);
      emergeTimerRef.current = null;
    }
    if (returnTimerRef.current) {
      clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    if (bargeInTimerRef.current) {
      clearTimeout(bargeInTimerRef.current);
      bargeInTimerRef.current = null;
    }
    clearCooldownTimer();
  }, [clearCooldownTimer]);

  const releaseRemoteAudio = useCallback((revokeUrl: boolean) => {
    const audio = audioRef.current;
    if (audio) {
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
      if (revokeUrl) {
        audio.src = "";
        audioRef.current = null;
      }
    }
    if (revokeUrl && audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        // ignore
      }
      audioUrlRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(
    (resetState = true, releaseBlob = false) => {
      if (ttsAbortRef.current) {
        ttsAbortRef.current.abort();
        ttsAbortRef.current = null;
      }
      setTtsLoading(false);

      const synth = getSpeechSynthesisSafe();
      if (synth) {
        try {
          if (synth.speaking || synth.pending) {
            synth.cancel();
          }
        } catch {
          // Ignore browser synthesis cancel errors
        }
      }
      utteranceRef.current = null;

      releaseRemoteAudio(releaseBlob);
      if (releaseBlob) {
        activeTtsEngineRef.current = null;
        setTtsSourceLabel("");
      }

      if (isSpeakingRef.current) {
        markSpeechEnded();
      } else {
        isSpeakingRef.current = false;
      }
      setTtsStatus("idle");
      if (resetState) {
        if (characterStateRef.current === "speaking") {
          characterStateRef.current = "idle";
        }
        setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
      }
    },
    [markSpeechEnded, releaseRemoteAudio],
  );

  const stopRecognition = useCallback((abortImmediately = true) => {
    activeListeningRef.current = false;
    finalTranscriptRef.current = "";
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onstart = null;
      if (abortImmediately) {
        try {
          rec.abort();
        } catch {
          try {
            rec.stop();
          } catch {
            // ignore
          }
        }
      } else {
        try {
          rec.stop();
        } catch {
          try {
            rec.abort();
          } catch {
            // ignore
          }
        }
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      stopRecognition();
      stopSpeech(false, true);
    };
  }, [clearTimers, stopRecognition, stopSpeech]);

  const playRemoteTts = useCallback(
    async (text: string, targetLang: VoiceLang) => {
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      activeTtsEngineRef.current = "remote";
      setTtsLoading(true);
      setTtsSourceLabel("");

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text.slice(0, REMOTE_TTS_MAX_CHARS),
            lang: targetLang,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          if (!mountedRef.current || ttsAbortRef.current !== controller) return;
          setTtsLoading(false);
          setTtsStatus("idle");
          setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
          setVoiceNotice("Server voice is temporarily unavailable.");
          return;
        }

        const voiceHeader = res.headers.get("X-TTS-Voice") || "";
        const blob = await res.blob();
        if (!mountedRef.current || ttsAbortRef.current !== controller) return;

        releaseRemoteAudio(true);
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;

        const audio = new Audio(objectUrl);
        audio.preload = "auto";
        audioRef.current = audio;

        setTtsLoading(false);
        setTtsSourceLabel(voiceHeader ? `Edge Neural · ${voiceHeader}` : "Edge Neural");

        audio.onplay = () => {
          if (!mountedRef.current || audioRef.current !== audio) return;
          stopRecognition(true);
          isSpeakingRef.current = true;
          lastSpokenTextRef.current = text;
          setTtsStatus("playing");
          setCharacterStateSync("speaking");
        };
        audio.onpause = () => {
          if (!mountedRef.current || audioRef.current !== audio) return;
          if (!audio.ended && audio.currentTime > 0 && audio.currentTime < audio.duration) {
            markSpeechEnded(text);
            setTtsStatus("paused");
            setCharacterStateSync("idle");
          }
        };
        audio.onended = () => {
          if (!mountedRef.current || audioRef.current !== audio) return;
          markSpeechEnded(text);
          setTtsStatus("idle");
          if (characterStateRef.current === "speaking") {
            characterStateRef.current = "idle";
          }
          setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
        };
        audio.onerror = () => {
          if (!mountedRef.current || audioRef.current !== audio) return;
          markSpeechEnded(text);
          setTtsStatus("idle");
          if (characterStateRef.current === "speaking") {
            characterStateRef.current = "idle";
          }
          setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
          setVoiceNotice("Could not play generated audio. Tap Play to retry.");
        };

        // Strict half-duplex: abort any active recognition immediately before playing MP3 audio.
        stopRecognition(true);
        isSpeakingRef.current = true;
        lastSpokenTextRef.current = text;
        setTtsStatus("playing");
        setCharacterStateSync("speaking");
        await audio.play();
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (!mountedRef.current || ttsAbortRef.current !== controller) return;
        isSpeakingRef.current = false;
        setTtsLoading(false);
        setTtsStatus("idle");
        if (characterStateRef.current === "speaking") {
          characterStateRef.current = "idle";
        }
        setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
        setVoiceNotice("Tap Play to hear the answer aloud.");
      } finally {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      }
    },
    [markSpeechEnded, releaseRemoteAudio, setCharacterStateSync, stopRecognition],
  );

  const speakAnswer = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      stopRecognition(true);
      stopSpeech(false, true);

      const targetLang = detectResponseLang(cleaned, lang);
      const synth = getSpeechSynthesisSafe();
      let nativeVoice: SpeechSynthesisVoice | null = null;

      if (synth && typeof SpeechSynthesisUtterance !== "undefined") {
        await waitForVoicesIfEmpty(synth, 150);
        if (!mountedRef.current) return;
        nativeVoice = findNativeVoiceForLang(synth, targetLang);
      }

      if (synth && typeof SpeechSynthesisUtterance !== "undefined" && nativeVoice) {
        activeTtsEngineRef.current = "native";
        setTtsSourceLabel("");

        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.lang = targetLang;
        utterance.rate = 0.96;
        utterance.voice = nativeVoice;

        utteranceRef.current = utterance;
        // Strict half-duplex: abort mic immediately before speechSynthesis.speak().
        stopRecognition(true);
        isSpeakingRef.current = true;
        lastSpokenTextRef.current = cleaned;
        setTtsStatus("playing");
        setCharacterStateSync("speaking");

        utterance.onstart = () => {
          if (!mountedRef.current || utteranceRef.current !== utterance) return;
          stopRecognition(true);
          isSpeakingRef.current = true;
          lastSpokenTextRef.current = cleaned;
          setTtsStatus("playing");
          setCharacterStateSync("speaking");
        };
        utterance.onpause = () => {
          if (!mountedRef.current || utteranceRef.current !== utterance) return;
          markSpeechEnded(cleaned);
          setTtsStatus("paused");
          setCharacterStateSync("idle");
        };
        utterance.onresume = () => {
          if (!mountedRef.current || utteranceRef.current !== utterance) return;
          stopRecognition(true);
          isSpeakingRef.current = true;
          setTtsStatus("playing");
          setCharacterStateSync("speaking");
        };
        utterance.onend = () => {
          if (!mountedRef.current || utteranceRef.current !== utterance) return;
          utteranceRef.current = null;
          markSpeechEnded(cleaned);
          setTtsStatus("idle");
          if (characterStateRef.current === "speaking") {
            characterStateRef.current = "idle";
          }
          setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
        };
        utterance.onerror = () => {
          if (!mountedRef.current || utteranceRef.current !== utterance) return;
          utteranceRef.current = null;
          markSpeechEnded(cleaned);
          setTtsStatus("idle");
          if (characterStateRef.current === "speaking") {
            characterStateRef.current = "idle";
          }
          setCharacterState((prev) => (prev === "speaking" ? "idle" : prev));
        };

        try {
          synth.speak(utterance);
        } catch {
          utteranceRef.current = null;
          isSpeakingRef.current = false;
          setTtsStatus("idle");
          setCharacterStateSync("idle");
        }
        return;
      }

      await playRemoteTts(cleaned, targetLang);
    },
    [lang, markSpeechEnded, playRemoteTts, setCharacterStateSync, stopRecognition, stopSpeech],
  );

  const askRouter = useCallback(
    async (rawQuestion: string, options?: { fromVoice?: boolean }) => {
      const question = rawQuestion.trim();
      if (!question || isBusy) return;

      // Guard against trailing speaker echo resubmitting as a new voice query.
      if (
        options?.fromVoice &&
        (isSpeakingRef.current ||
          isRecentAssistantEcho(question, lastSpokenTextRef.current, lastSpeechEndedAtRef.current))
      ) {
        setLiveTranscript("");
        return;
      }

      clearTimers();
      stopRecognition(true);
      stopSpeech(false, true);
      setErrorMsg("");
      setVoiceNotice("");
      setLiveTranscript("");
      setQuestionInput("");
      setIsBusy(true);
      const isCalendarQuery =
        (selectedMode === "auto" || selectedMode === "simple") &&
        Boolean(detectCalendarIntent(question, { includeGeneralShabbatTimes: true }));
      const browserTimezone = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      setThinkingHint(
        isCalendarQuery
          ? "Checking Hebrew calendar…"
          : selectedMode === "simple"
            ? "Fast answer…"
            : selectedMode === "auto"
              ? "Preparing answer…"
              : "Searching Torah & Halakha sources…",
      );
      setCharacterStateSync("thinking");

      const priorHistory = turnsRef.current
        .slice(-10)
        .map(({ role, content }) => ({ role, content }));

      setTurns((prev) => [...prev, { role: "user", content: question }]);

      try {
        const res = await fetch("/api/ai/fallback-ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question,
            messages: priorHistory,
            mode: selectedMode,
            lang,
            timezone: browserTimezone,
          }),
        });

        const data = (await res.json()) as FallbackAskResponse;
        if (!mountedRef.current) return;

        if (!res.ok || !data.ok || !data.answer) {
          setErrorMsg(
            data.message || data.error || "Could not reach the Halakha router. Please try again.",
          );
          setCharacterState("idle");
          return;
        }

        const sanitizedSources: SourceCitation[] = Array.isArray(data.sources)
          ? data.sources
              .filter(
                (s): s is SourceCitation =>
                  Boolean(s) &&
                  typeof s.ref === "string" &&
                  typeof s.excerpt === "string" &&
                  typeof s.index === "number",
              )
              .map((s) => ({
                index: s.index,
                ref: s.ref,
                title: typeof s.title === "string" ? s.title : s.ref,
                excerpt: s.excerpt,
                score:
                  typeof s.score === "number" && Number.isFinite(s.score) ? s.score : undefined,
                url: getSafeExternalUrl(s.url),
              }))
          : [];

        const answerTurn: ConversationTurn = {
          role: "assistant",
          content: data.answer,
          meta: {
            providerName: data.providerName || "AI Router",
            modelUsed: data.modelUsed || "unknown",
            fallbackCount: typeof data.fallbackCount === "number" ? data.fallbackCount : 0,
            latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
            tier: data.tier,
            tierLabel: typeof data.tierLabel === "string" ? data.tierLabel : undefined,
            needsRag:
              typeof data.needsRag === "boolean" ? data.needsRag : sanitizedSources.length > 0,
            sources: sanitizedSources,
            reranked: typeof data.reranked === "boolean" ? data.reranked : false,
          },
        };

        setSourcesOpen(false);
        setTurns((prev) => [...prev, answerTurn]);
        setThinkingHint(undefined);
        void speakAnswer(data.answer);
      } catch {
        if (!mountedRef.current) return;
        setErrorMsg(
          "Network error reaching the assistant. Please check your connection and retry.",
        );
        setCharacterState("idle");
      } finally {
        if (mountedRef.current) {
          setIsBusy(false);
          setThinkingHint(undefined);
        }
      }
    },
    [
      clearTimers,
      isBusy,
      lang,
      selectedMode,
      setCharacterStateSync,
      speakAnswer,
      stopRecognition,
      stopSpeech,
    ],
  );

  useEffect(() => {
    askRouterRef.current = askRouter;
  }, [askRouter]);

  const startRecognitionSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice("Voice input is not supported in this browser. Use the text box below.");
      setCharacterState("idle");
      return;
    }

    stopRecognition();
    finalTranscriptRef.current = "";
    setLiveTranscript("");
    setVoiceNotice("");
    setErrorMsg("");

    let recognition: SpeechRecognitionLike;
    try {
      recognition = new Ctor();
    } catch {
      setVoiceNotice("Could not start voice recognition. Use the text box below.");
      setCharacterState("idle");
      return;
    }

    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (
        !mountedRef.current ||
        isSpeakingRef.current ||
        characterStateRef.current === "thinking"
      ) {
        stopRecognition(true);
        return;
      }
      activeListeningRef.current = true;
      setCharacterStateSync("listening");
    };

    recognition.onresult = (event) => {
      if (
        !mountedRef.current ||
        recognitionRef.current !== recognition ||
        isSpeakingRef.current ||
        characterStateRef.current === "thinking" ||
        characterStateRef.current === "speaking"
      ) {
        return;
      }
      let interim = "";
      let finalChunk = finalTranscriptRef.current;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript ?? "";
        if (!piece) continue;
        if (result?.isFinal) {
          finalChunk = `${finalChunk} ${piece}`.trim();
        } else {
          interim = `${interim} ${piece}`.trim();
        }
      }

      finalTranscriptRef.current = finalChunk;
      setLiveTranscript(`${finalChunk}${interim ? ` ${interim}` : ""}`.trim());
    };

    recognition.onerror = (event) => {
      if (!mountedRef.current || recognitionRef.current !== recognition) return;
      activeListeningRef.current = false;
      const code = event?.error ?? "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        setVoiceNotice("Microphone permission was denied. You can type your question below.");
      } else if (code === "no-speech") {
        setVoiceNotice("No speech detected. Tap the microphone to try again.");
      } else if (code !== "aborted") {
        setVoiceNotice("Voice input was interrupted. Try again or type your question.");
      }
      setCharacterState((prev) => (prev === "listening" || prev === "emerging" ? "idle" : prev));
    };

    recognition.onend = () => {
      if (!mountedRef.current || recognitionRef.current !== recognition) return;
      const wasActive = activeListeningRef.current;
      activeListeningRef.current = false;
      recognitionRef.current = null;
      const captured = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = "";

      if (
        captured &&
        !isSpeakingRef.current &&
        characterStateRef.current !== "thinking" &&
        characterStateRef.current !== "speaking" &&
        !isRecentAssistantEcho(captured, lastSpokenTextRef.current, lastSpeechEndedAtRef.current)
      ) {
        void askRouterRef.current(captured, { fromVoice: true });
      } else if (wasActive) {
        setCharacterState((prev) => (prev === "listening" || prev === "emerging" ? "idle" : prev));
      }
    };

    recognitionRef.current = recognition;
    try {
      activeListeningRef.current = true;
      recognition.start();
    } catch {
      activeListeningRef.current = false;
      recognitionRef.current = null;
      setVoiceNotice("Could not open the microphone. Use the text box below.");
      setCharacterStateSync("idle");
    }
  }, [lang, setCharacterStateSync, stopRecognition]);

  const handleMicToggle = useCallback(() => {
    const now = Date.now();
    if (now - lastMicTapRef.current < MIC_DEBOUNCE_MS) return;
    lastMicTapRef.current = now;

    if (isBusy) return;

    // Cancel any pending post-speech cooldown immediately on manual user tap.
    clearCooldownTimer();

    if (
      activeListeningRef.current ||
      characterState === "listening" ||
      characterState === "emerging"
    ) {
      clearTimers();
      const pendingTranscript = finalTranscriptRef.current.trim() || liveTranscript.trim();
      stopRecognition(true);
      if (
        pendingTranscript &&
        !isSpeakingRef.current &&
        !isRecentAssistantEcho(
          pendingTranscript,
          lastSpokenTextRef.current,
          lastSpeechEndedAtRef.current,
        )
      ) {
        void askRouter(pendingTranscript, { fromVoice: true });
      } else {
        setCharacterStateSync("idle");
      }
      return;
    }

    if (!speechSupported) {
      setVoiceNotice(
        "Voice input is unavailable in this browser. Please type your question below.",
      );
      return;
    }

    const wasSpeaking = isSpeakingRef.current || ttsStatus === "playing" || ttsLoading;
    clearTimers();
    setErrorMsg("");
    setVoiceNotice("");

    if (wasSpeaking) {
      // Manual barge-in: stop TTS cleanly, wait ~150ms for speaker tail to clear, then listen.
      stopSpeech(false);
      setCharacterStateSync("emerging");
      bargeInTimerRef.current = setTimeout(() => {
        bargeInTimerRef.current = null;
        if (mountedRef.current && !isSpeakingRef.current) {
          startRecognitionSession();
        }
      }, BARGE_IN_SETTLE_MS);
      return;
    }

    stopSpeech(false);

    if (characterState === "idle") {
      setCharacterStateSync("emerging");
      emergeTimerRef.current = setTimeout(
        () => {
          emergeTimerRef.current = null;
          if (mountedRef.current && !isSpeakingRef.current) {
            startRecognitionSession();
          }
        },
        prefersReducedMotion ? 120 : EMERGE_DURATION_MS,
      );
    } else {
      startRecognitionSession();
    }
  }, [
    askRouter,
    characterState,
    clearCooldownTimer,
    clearTimers,
    isBusy,
    liveTranscript,
    prefersReducedMotion,
    setCharacterStateSync,
    speechSupported,
    startRecognitionSession,
    stopRecognition,
    stopSpeech,
    ttsLoading,
    ttsStatus,
  ]);

  const handleFormSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    void askRouter(questionInput);
  };

  const handleReset = useCallback(() => {
    clearTimers();
    stopRecognition();
    stopSpeech(false, true);
    setErrorMsg("");
    setVoiceNotice("");
    setLiveTranscript("");
    setQuestionInput("");
    setIsBusy(false);
    setThinkingHint(undefined);
    setTurns([]);
    setSourcesOpen(false);
    setHistoryOpen(false);
    setCharacterState("returning");

    returnTimerRef.current = setTimeout(
      () => {
        returnTimerRef.current = null;
        if (mountedRef.current) {
          setCharacterState("idle");
        }
      },
      prefersReducedMotion ? 180 : RETURN_DURATION_MS,
    );
  }, [clearTimers, prefersReducedMotion, stopRecognition, stopSpeech]);

  const latestAssistantTurn = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const turn = turns[i];
      if (turn?.role === "assistant") return turn;
    }
    return null;
  }, [turns]);

  const latestUserQuestion = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const turn = turns[i];
      if (turn?.role === "user") return turn.content;
    }
    return "";
  }, [turns]);

  const handlePlayOrResume = useCallback(() => {
    if (!latestAssistantTurn) return;

    if (activeTtsEngineRef.current === "remote" && audioRef.current) {
      const audio = audioRef.current;
      if (ttsStatus === "idle") {
        audio.currentTime = 0;
      }
      stopRecognition(true);
      isSpeakingRef.current = true;
      lastSpokenTextRef.current = latestAssistantTurn.content;
      setTtsStatus("playing");
      setCharacterStateSync("speaking");
      audio.play().catch(() => {
        void speakAnswer(latestAssistantTurn.content);
      });
      return;
    }

    const synth = getSpeechSynthesisSafe();
    if (ttsStatus === "paused" && activeTtsEngineRef.current === "native" && synth) {
      try {
        stopRecognition(true);
        isSpeakingRef.current = true;
        synth.resume();
        setTtsStatus("playing");
        setCharacterStateSync("speaking");
        return;
      } catch {
        // fall back to fresh speak
      }
    }
    void speakAnswer(latestAssistantTurn.content);
  }, [latestAssistantTurn, setCharacterStateSync, speakAnswer, stopRecognition, ttsStatus]);

  const handlePause = useCallback(() => {
    if (ttsStatus !== "playing") return;

    if (activeTtsEngineRef.current === "remote" && audioRef.current) {
      try {
        audioRef.current.pause();
        markSpeechEnded(latestAssistantTurn?.content);
        setTtsStatus("paused");
        setCharacterStateSync("idle");
      } catch {
        // ignore
      }
      return;
    }

    const synth = getSpeechSynthesisSafe();
    if (!synth) return;
    try {
      synth.pause();
      markSpeechEnded(latestAssistantTurn?.content);
      setTtsStatus("paused");
      setCharacterStateSync("idle");
    } catch {
      // ignore
    }
  }, [latestAssistantTurn?.content, markSpeechEnded, setCharacterStateSync, ttsStatus]);

  const handleStopAudio = useCallback(() => {
    stopSpeech(true);
  }, [stopSpeech]);

  const loadHealth = useCallback(async (probe: boolean) => {
    setHealthLoading(true);
    setHealthError("");
    try {
      const res = await fetch(probe ? "/api/health?probe=1" : "/api/health", {
        cache: "no-store",
      });
      if (!res.ok) {
        setHealthError(`Health check returned HTTP ${res.status}.`);
        return;
      }
      const data = (await res.json()) as HealthResponse;
      if (mountedRef.current) {
        setHealth(data);
      }
    } catch {
      if (mountedRef.current) {
        setHealthError("Could not reach /api/health.");
      }
    } finally {
      if (mountedRef.current) {
        setHealthLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!healthOpen) return;
    void loadHealth(false);
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setHealthOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [healthOpen, loadHealth]);

  const isListeningOrEmerging = characterState === "listening" || characterState === "emerging";
  const answerIsRtl = latestAssistantTurn ? detectRtlFromText(latestAssistantTurn.content) : false;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative flex min-h-dvh w-full flex-col bg-[#0B1220] text-amber-50"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 55% at 50% 18%, rgba(28,46,82,0.85) 0%, rgba(16,26,46,0.92) 48%, #0B1220 100%)",
        }}
      >
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex w-full items-center justify-between gap-2 border-b border-amber-200/10 bg-[#0B1220]/80 px-4 py-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/"
              aria-label="Back to Talmud App"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-amber-100/80 transition-colors hover:bg-white/5 hover:text-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-amber-50">
                Smart Rabbi
              </h1>
              <p className="truncate text-xs text-amber-100/65">
                Halakha &amp; Torah Voice Assistant
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="voice-reset-btn"
              onClick={handleReset}
              aria-label="Reset conversation"
              title="Reset conversation"
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl text-amber-100/80 transition-colors hover:bg-white/5 hover:text-amber-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="open-health-btn"
              onClick={() => setHealthOpen(true)}
              aria-label="Settings and Provider Health Check"
              title="Settings & Provider Health"
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl text-amber-100/80 transition-colors hover:bg-white/5 hover:text-amber-50 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main mobile-first column */}
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
          {/* Central animated character stage */}
          <RabbiCharacterStage
            state={characterState}
            assets={characterAssets}
            thinkingProviderHint={thinkingHint}
            className="w-full"
          />

          {/* Live partial transcript while listening */}
          {liveTranscript && (
            <p
              dir={langOption.dir}
              className="mt-2 max-w-md text-center text-sm italic text-amber-100/85"
            >
              “{liveTranscript}”
            </p>
          )}

          {/* Language selector segmented control */}
          <div
            role="group"
            aria-label="Voice input language"
            className="mt-5 inline-flex items-center rounded-2xl border border-amber-200/15 bg-[#101A2E]/90 p-1"
          >
            {VOICE_LANG_OPTIONS.map((opt) => {
              const active = opt.code === lang;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-testid={`lang-btn-${opt.code}`}
                  aria-pressed={active}
                  onClick={() => {
                    setLang(opt.code);
                    setVoiceNotice("");
                  }}
                  className={`min-h-[40px] min-w-[68px] cursor-pointer touch-manipulation select-none rounded-xl px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    active ? "bg-[#D9A84E] text-[#111827]" : "text-amber-100/75 active:bg-white/10"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Compact 5-tier mode selector pill above the mic button */}
          <div
            role="group"
            aria-label="Assistant reasoning mode"
            data-testid="mode-selector"
            className="mt-3 inline-flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-full border border-amber-200/15 bg-[#101A2E]/90 p-1"
          >
            {AI_MODE_OPTIONS.map((opt) => {
              const active = opt.value === selectedMode;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`mode-btn-${opt.value}`}
                  aria-pressed={active}
                  onClick={() => setSelectedMode(opt.value)}
                  className={`min-h-[36px] min-w-[48px] cursor-pointer touch-manipulation select-none rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    active
                      ? "bg-[#D9A84E]/25 text-amber-100"
                      : "text-amber-100/65 hover:text-amber-100"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Large touch-friendly Microphone button */}
          <div className="mt-5 flex flex-col items-center gap-2">
            <button
              type="button"
              data-testid="voice-mic-btn"
              onClick={handleMicToggle}
              disabled={isBusy}
              aria-pressed={isListeningOrEmerging}
              aria-label={isListeningOrEmerging ? "Stop listening and submit" : "Start speaking"}
              className={`relative inline-flex h-18 w-18 sm:h-20 sm:w-20 cursor-pointer touch-manipulation select-none items-center justify-center rounded-full border transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 ${
                isListeningOrEmerging
                  ? "border-amber-200 bg-[#D9A84E] text-[#0B1220] shadow-[0_0_32px_rgba(217,168,78,0.48)]"
                  : "border-amber-300/40 bg-[#15223B] text-amber-200 shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
              }`}
            >
              {isBusy ? (
                <Loader2
                  className="h-7 w-7 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : isListeningOrEmerging ? (
                <MicOff className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Mic className="h-7 w-7" aria-hidden="true" />
              )}
            </button>
            <span className="text-xs text-amber-100/65">
              {isListeningOrEmerging
                ? "Tap to finish speaking"
                : speechSupported
                  ? "Tap to ask aloud"
                  : "Voice unavailable — type below"}
            </span>
          </div>

          {/* Fallback text input box */}
          <form onSubmit={handleFormSubmit} className="mt-5 flex w-full items-center gap-2">
            <input
              type="text"
              data-testid="voice-text-input"
              value={questionInput}
              dir={langOption.dir}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder={langOption.placeholder}
              disabled={isBusy}
              className={`min-h-[48px] flex-1 min-w-0 rounded-2xl border border-amber-200/20 bg-[#101A2E]/95 px-4 text-sm text-amber-50 placeholder:text-amber-100/45 focus-visible:border-amber-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40 ${
                langOption.dir === "rtl" ? "text-right" : "text-left"
              }`}
            />
            <button
              type="submit"
              data-testid="voice-send-btn"
              disabled={isBusy || !questionInput.trim()}
              aria-label="Send question"
              className="inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-2xl bg-[#D9A84E] text-[#0B1220] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
            >
              {isBusy ? (
                <Loader2
                  className="h-5 w-5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Send className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </form>

          {/* Gentle voice / network notices */}
          {voiceNotice && (
            <p className="mt-3 w-full text-center text-xs text-amber-200/80" role="status">
              {voiceNotice}
            </p>
          )}
          {errorMsg && (
            <p className="mt-3 w-full text-center text-xs text-rose-300" role="alert">
              {errorMsg}
            </p>
          )}

          {/* Active Response Card */}
          <AnimatePresence mode="wait">
            {latestAssistantTurn && (
              <motion.section
                key={latestAssistantTurn.content.slice(0, 40) + turns.length}
                data-testid="assistant-response-card"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="mt-6 w-full rounded-2xl border border-amber-300/20 bg-[#101A2E]/95 p-5 shadow-[0_14px_38px_rgba(0,0,0,0.4)]"
              >
                {latestUserQuestion && (
                  <p
                    dir={detectRtlFromText(latestUserQuestion) ? "rtl" : "ltr"}
                    className={`mb-3 border-b border-amber-200/10 pb-2.5 text-xs font-medium text-amber-200/70 ${
                      detectRtlFromText(latestUserQuestion) ? "text-right" : "text-left"
                    }`}
                  >
                    {latestUserQuestion}
                  </p>
                )}

                <div
                  data-testid="assistant-response-text"
                  dir={answerIsRtl ? "rtl" : "ltr"}
                  className={`whitespace-pre-wrap text-[15px] leading-relaxed text-[#F7F1E3] ${
                    answerIsRtl ? "text-right" : "text-left"
                  }`}
                >
                  {latestAssistantTurn.content}
                </div>

                {/* TTS Audio Controls (Play / Pause / Stop) */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-amber-200/10 pt-3">
                  <div
                    className="flex items-center gap-1.5"
                    role="group"
                    aria-label="Audio playback controls"
                  >
                    <button
                      type="button"
                      data-testid="tts-play-btn"
                      onClick={handlePlayOrResume}
                      aria-label={ttsStatus === "paused" ? "Resume audio" : "Play answer aloud"}
                      className={`inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                        ttsStatus === "playing"
                          ? "bg-[#D9A84E]/20 text-amber-200"
                          : "bg-white/5 text-amber-100/85"
                      }`}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{ttsStatus === "paused" ? "Resume" : "Play"}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="tts-pause-btn"
                      onClick={handlePause}
                      disabled={ttsStatus !== "playing"}
                      aria-label="Pause audio"
                      className="inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl bg-white/5 px-3 text-xs font-medium text-amber-100/85 transition-colors active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                    >
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </button>
                    <button
                      type="button"
                      data-testid="tts-stop-btn"
                      onClick={handleStopAudio}
                      disabled={ttsStatus === "idle" && !ttsLoading}
                      aria-label="Stop audio"
                      className="inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl bg-white/5 px-3 text-xs font-medium text-amber-100/85 transition-colors active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  </div>
                  {(ttsLoading || ttsSourceLabel) && (
                    <span data-testid="tts-source-label" className="text-xs text-amber-100/55">
                      {ttsLoading ? "Generating voice…" : ttsSourceLabel}
                    </span>
                  )}
                </div>

                {/* Unboxed typographic provider metadata footer */}
                {latestAssistantTurn.meta && (
                  <footer
                    data-testid="response-provider-meta"
                    className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-xs text-amber-100/60 tabular-nums"
                  >
                    {latestAssistantTurn.meta.tier && (
                      <span
                        data-testid="response-tier-badge"
                        className="rounded-md border border-amber-300/25 bg-[#D9A84E]/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-200"
                      >
                        {latestAssistantTurn.meta.tierLabel || latestAssistantTurn.meta.tier}
                        {latestAssistantTurn.meta.needsRag &&
                        latestAssistantTurn.meta.sources &&
                        latestAssistantTurn.meta.sources.length > 0
                          ? ` · RAG (${latestAssistantTurn.meta.sources.length})`
                          : ""}
                      </span>
                    )}
                    <span>{latestAssistantTurn.meta.providerName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="break-all">{latestAssistantTurn.meta.modelUsed}</span>
                    {latestAssistantTurn.meta.fallbackCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300/90">
                          {latestAssistantTurn.meta.fallbackCount}{" "}
                          {latestAssistantTurn.meta.fallbackCount === 1 ? "fallback" : "fallbacks"}
                        </span>
                      </>
                    )}
                    {typeof latestAssistantTurn.meta.latencyMs === "number" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{latestAssistantTurn.meta.latencyMs}ms</span>
                      </>
                    )}
                  </footer>
                )}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Collapsible grounded sources section ("Sources / წყაროები") */}
          {latestAssistantTurn?.meta?.sources && latestAssistantTurn.meta.sources.length > 0 && (
            <section
              data-testid="sources-section"
              aria-label="Retrieved Halakha and Torah sources"
              className="mt-3 w-full border-t border-amber-200/15 pt-2"
            >
              <button
                type="button"
                data-testid="sources-toggle-btn"
                aria-expanded={sourcesOpen}
                onClick={() => setSourcesOpen((open) => !open)}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 text-left text-xs font-medium text-amber-200/85 transition-colors hover:bg-white/5 hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-[#D9A84E]" aria-hidden="true" />
                  <span>
                    Sources / წყაროები{" "}
                    <span className="text-amber-100/55 tabular-nums">
                      ({latestAssistantTurn.meta.sources.length})
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-normal text-amber-100/55">
                    {latestAssistantTurn.meta.reranked ? "Cohere reranked" : "Retrieved"}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                      sourcesOpen ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {sourcesOpen && (
                <div
                  data-testid="sources-list"
                  className="mt-1 divide-y divide-amber-200/10 border-t border-amber-200/10"
                >
                  {latestAssistantTurn.meta.sources.map((src) => {
                    const excerptIsRtl = detectRtlFromText(src.excerpt);
                    const safeHref = getSafeExternalUrl(src.url);
                    return (
                      <article
                        key={`${src.index}-${src.ref}`}
                        data-testid={`source-item-${src.index}`}
                        className="py-3 px-2 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                          <div className="flex min-w-0 items-baseline gap-1.5">
                            <span className="shrink-0 text-xs font-semibold text-[#D9A84E] tabular-nums">
                              [{src.index}]
                            </span>
                            {safeHref ? (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-amber-100 underline decoration-amber-300/35 underline-offset-2 transition-colors hover:text-amber-50 hover:decoration-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                              >
                                <span className="break-words">{src.ref}</span>
                                <ExternalLink
                                  className="h-3 w-3 shrink-0 text-amber-200/70"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : (
                              <span className="text-xs font-medium text-amber-100 break-words">
                                {src.ref}
                              </span>
                            )}
                          </div>
                          {typeof src.score === "number" && (
                            <span className="text-[11px] text-amber-100/50 tabular-nums">
                              score {src.score.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <p
                          dir={excerptIsRtl ? "rtl" : "ltr"}
                          className={`whitespace-pre-wrap text-xs leading-relaxed text-[#E9DFCA]/85 ${
                            excerptIsRtl ? "text-right" : "text-left"
                          }`}
                        >
                          {src.excerpt}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Optional collapsible conversation history */}
          {turns.length > 2 && (
            <div className="mt-5 w-full">
              <button
                type="button"
                onClick={() => setHistoryOpen((open) => !open)}
                className="min-h-[40px] w-full cursor-pointer rounded-xl py-2 text-center text-xs font-medium text-amber-200/70 transition-colors hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
              >
                {historyOpen
                  ? "Hide conversation history"
                  : `Show earlier turns (${turns.length - 2})`}
              </button>
              {historyOpen && (
                <div className="mt-2 divide-y divide-amber-200/10 border-t border-amber-200/10">
                  {turns.slice(0, -2).map((turn, idx) => {
                    const isRtl = detectRtlFromText(turn.content);
                    return (
                      <div key={idx} className="py-3">
                        <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-amber-200/55">
                          {turn.role === "user"
                            ? "Question"
                            : (turn.meta?.providerName ?? "Answer")}
                        </p>
                        <p
                          dir={isRtl ? "rtl" : "ltr"}
                          className={`whitespace-pre-wrap text-sm leading-relaxed text-amber-50/85 ${
                            isRtl ? "text-right" : "text-left"
                          }`}
                        >
                          {turn.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Settings / Provider Health Check Modal (Portal) */}
        {healthOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
              onClick={() => setHealthOpen(false)}
              role="presentation"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="health-dialog-title"
                data-testid="health-check-modal"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                transition={{ duration: 0.2 }}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-amber-200/20 bg-[#0F192B] text-amber-50 shadow-2xl sm:rounded-3xl"
              >
                <div className="flex items-center justify-between gap-3 border-b border-amber-200/10 px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-5 w-5 text-[#D9A84E]" aria-hidden="true" />
                    <div>
                      <h2 id="health-dialog-title" className="text-sm font-semibold text-amber-50">
                        Provider Health Check
                      </h2>
                      <p className="text-xs text-amber-100/60 tabular-nums">
                        {health
                          ? `${health.configuredCount}/${health.totalChatProviders} chat providers configured`
                          : "Inspecting server-side Secrets…"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHealthOpen(false)}
                    aria-label="Close health check"
                    className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl text-amber-100/75 hover:bg-white/5 hover:text-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-amber-100/65">
                      Keys stay strictly on the server; fallback runs in priority order.
                    </p>
                    <button
                      type="button"
                      data-testid="health-probe-btn"
                      onClick={() => void loadHealth(true)}
                      disabled={healthLoading}
                      className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/35 bg-[#D9A84E]/15 px-3.5 text-xs font-medium text-amber-100 active:scale-95 disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                    >
                      {healthLoading ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Check Providers</span>
                    </button>
                  </div>

                  {healthError && (
                    <p className="mb-3 text-xs text-rose-300" role="alert">
                      {healthError}
                    </p>
                  )}

                  {health && (
                    <div className="divide-y divide-amber-200/10 border-t border-amber-200/10">
                      {health.providers.map((item) => {
                        const statusText = !item.configured
                          ? "Missing key"
                          : item.reachable === true
                            ? "Reachable"
                            : item.reachable === false
                              ? `Unreachable${item.note ? ` (${item.note})` : ""}`
                              : "Configured";
                        const statusColor = !item.configured
                          ? "text-amber-100/50"
                          : item.reachable === true
                            ? "text-emerald-300"
                            : item.reachable === false
                              ? "text-rose-300"
                              : "text-amber-200";

                        return (
                          <div
                            key={item.providerId}
                            data-testid={`health-row-${item.providerId}`}
                            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-amber-50">
                                {item.role === "reranker" ? "" : `${item.priority}. `}
                                {item.providerName}
                              </span>
                              <span className="mx-1.5 text-amber-100/35" aria-hidden="true">
                                ·
                              </span>
                              <span className="break-all text-amber-100/60">{item.model}</span>
                            </div>
                            <div className="flex items-center gap-1.5 tabular-nums">
                              <span className={statusColor}>{statusText}</span>
                              {typeof item.latencyMs === "number" && (
                                <span className="text-amber-100/50">· {item.latencyMs}ms</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            </div>,
            document.body,
          )}
      </div>
    </MotionConfig>
  );
};
