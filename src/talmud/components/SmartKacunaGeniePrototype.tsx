import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Hand, Mic, MicOff, X } from "lucide-react";
import {
  isDirectVoiceModeCommand,
  isInterruptCue,
  isKacunaPromptEcho,
  isLikelyEcho,
  isShortKacunaCommand,
} from "../utils/kacunaVoiceCommands";
import {
  COMPACT_KACUNA_SCALE,
  KACUNA_ANALYSIS_START_EVENT,
  KACUNA_EMBEDDED_MODE_EVENT,
  KACUNA_ENSURE_OPEN_EVENT,
  clampKacunaPosition,
  computeCompactCornerOffset,
  shouldDismissOnFastFling,
  type KacunaEmbeddedModeDetail,
} from "../utils/kacunaBridge";

type GeniePhase = "hidden" | "opening" | "listening" | "speaking" | "closing";

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  lastX: number;
  lastY: number;
  lastAt: number;
  velocityX: number;
  velocityY: number;
  moved: boolean;
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results?: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

const RABBI_OPEN_WEBP = "/kacuna-v2-open.webp";
const RABBI_LISTEN_WEBP = "/kacuna-v2-listen.webp";
const RABBI_SPEAK_WEBP = "/kacuna-v2-speak.webp";
const RABBI_CLOSE_WEBP = "/kacuna-v2-close.webp";
const RABBI_IDLE_FALLBACK_PNG = "/kacuna-v2-idle.png";

const OPEN_DURATION_MS = 3000;
const CLOSE_DURATION_MS = 3400;
const CROSSFADE_MS = 220;
const CLOSE_FADE_IN_MS = 120;
const CLOSE_FADE_OUT_AT_MS = 3060;
const ERROR_CLOSE_DELAY_MS = 400;
const REDUCED_MOTION_CLOSE_DELAY_MS = 180;
const GREETING_MAX_WAIT_MS = 2600;
const ECHO_COOLDOWN_MS = 550;
const TRAILING_ECHO_WINDOW_MS = 2500;
const MIC_RESTART_DELAY_MS = 350;
const MAX_MIC_FAST_RETRIES = 6;
const TAP_MOVEMENT_THRESHOLD_PX = 8;
const DEFAULT_BASE_WIDTH_PX = 318;
const DEFAULT_BASE_HEIGHT_PX = 360;
const ORBS_BASE_WIDTH_MOBILE_PX = 122;
const ORBS_BASE_HEIGHT_MOBILE_PX = 138;
const ORBS_BASE_WIDTH_DESKTOP_PX = 140;
const ORBS_BASE_HEIGHT_DESKTOP_PX = 158;

const HIDE_WORDS = [
  "გაქრი",
  "დამალე",
  "დაიმალე",
  "გაქრეს",
  "წადი",
  "საკმარისია",
  "ჩადი ბოთლში",
  "არაფერი",
  "გაჩერდი",
  "სტოპ",
  "hide",
  "disappear",
  "go away",
  "close",
  "goodbye",
  "היעלם",
  "תיעלם",
  "לך",
];

const NOISE_FILLERS = new Set([
  "ჰო",
  "კი",
  "ა",
  "ე",
  "ი",
  "ო",
  "უ",
  "მ",
  "მმ",
  "ჰმ",
  "ჰმმ",
  "აჰა",
  "ოჰ",
  "უჰ",
  "ნუ",
  "და",
  "tu",
  "uh",
  "um",
  "hm",
  "hmm",
  "ah",
  "eh",
  "oh",
  "ok",
  "okay",
  "mm",
  "m",
]);

function isMeaningfulVoiceQuery(raw: string): boolean {
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return false;
  if (isShortKacunaCommand(cleaned)) return true;
  const words = cleaned
    .split(" ")
    .filter((w) => w.length >= 2 && !NOISE_FILLERS.has(w.toLocaleLowerCase()));
  // Require at least two real words and five letters so ambient sounds or single-word
  // recognition hallucinations never trigger an unrequested Gemini response.
  const totalLetters = words.join("").length;
  return words.length >= 2 && totalLetters >= 5;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  return reduced;
}

/**
 * Centered Smart Kacuna animated transparent WebP genie (4 states: open, listen, speak, close)
 * bridged to the existing SmartKacunaAgent.
 * - Outside the 3D Orbs screen, opening says only "გისმენთ".
 * - Microphone activates strictly after the prompt finishes + echo cooldown, and ambient noise
 *   / single-word hallucinations are filtered out so the assistant never talks unprompted.
 */
export interface SmartKacunaGeniePrototypeProps {
  openOnMount?: boolean;
  orbsMode?: boolean;
}

export function SmartKacunaGeniePrototype({
  openOnMount = false,
  orbsMode = false,
}: SmartKacunaGeniePrototypeProps = {}) {
  const [phase, setPhase] = useState<GeniePhase>("hidden");
  const [playSeq, setPlaySeq] = useState(0);
  const [openSrc, setOpenSrc] = useState<string>(RABBI_OPEN_WEBP);
  const [closeSrc, setCloseSrc] = useState<string>(RABBI_CLOSE_WEBP);
  const [openOverlayVisible, setOpenOverlayVisible] = useState(false);
  const [openFadingOut, setOpenFadingOut] = useState(false);
  const [closeReady, setCloseReady] = useState(false);
  const [closeUnderlayPhase, setCloseUnderlayPhase] = useState<
    "opening" | "listening" | "speaking" | null
  >(null);
  const [closingFadingOut, setClosingFadingOut] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [listening, setListening] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [liveInterimText, setLiveInterimText] = useState("");
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState(false);
  const [isCompactCorner, setIsCompactCorner] = useState(false);
  const [embeddedActive, setEmbeddedActive] = useState(false);

  const prefersReducedMotion = usePrefersReducedMotion();
  const prefersReducedMotionRef = useRef(prefersReducedMotion);
  prefersReducedMotionRef.current = prefersReducedMotion;

  const phaseRef = useRef<GeniePhase>(phase);
  phaseRef.current = phase;

  const listeningRef = useRef(listening);
  listeningRef.current = listening;

  const openTimerRef = useRef<number | null>(null);
  const openCrossfadeTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closeFadeOutTimerRef = useRef<number | null>(null);
  const greetingWaitTimerRef = useRef<number | null>(null);
  const echoCooldownTimerRef = useRef<number | null>(null);
  const micRestartTimerRef = useRef<number | null>(null);
  const fatalMicErrorRef = useRef(false);
  const fastMicRetriesRef = useRef(0);
  const lastTranscriptRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const lastBargeInRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const didAutoOpenRef = useRef(false);
  const openBlobRef = useRef<Blob | null>(null);
  const closeBlobRef = useRef<Blob | null>(null);
  const activeOpenObjectUrlRef = useRef<string | null>(null);
  const activeCloseObjectUrlRef = useRef<string | null>(null);
  const micArmedRef = useRef(false);
  const assistantSpeakingRef = useRef(false);
  const currentAssistantSpeechRef = useRef("");
  const currentSpeechKindRef = useRef<"prompt" | "ack" | "answer" | "none">("none");
  const currentSpeechRelatesToScreenRef = useRef(false);
  const lastAssistantSpeechRef = useRef<{ text: string; endedAt: number }>({
    text: "",
    endedAt: 0,
  });
  const pendingInterimRef = useRef("");
  const userMutedMicRef = useRef(false);
  const lastToggleAtRef = useRef(-Infinity);
  const dragRef = useRef<DragState | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isCompactCornerRef = useRef(false);
  isCompactCornerRef.current = isCompactCorner;
  const userDraggedCompactRef = useRef(false);
  const embeddedActiveRef = useRef(false);
  embeddedActiveRef.current = embeddedActive;
  const sectionRef = useRef<HTMLElement | null>(null);
  const orbsModeRef = useRef(orbsMode);
  orbsModeRef.current = orbsMode;

  const getBaseDimensions = useCallback(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;
    if (orbsModeRef.current) {
      return vw >= 640
        ? { baseW: ORBS_BASE_WIDTH_DESKTOP_PX, baseH: ORBS_BASE_HEIGHT_DESKTOP_PX }
        : { baseW: ORBS_BASE_WIDTH_MOBILE_PX, baseH: ORBS_BASE_HEIGHT_MOBILE_PX };
    }
    const el = sectionRef.current;
    if (el) {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 40 && h > 40) return { baseW: w, baseH: h };
    }
    return {
      baseW: Math.min(DEFAULT_BASE_WIDTH_PX, vw * 0.76),
      baseH: Math.min(DEFAULT_BASE_HEIGHT_PX, vh * 0.54),
    };
  }, []);

  const computeOrbsAnchorOffset = useCallback(() => {
    if (typeof window === "undefined") return { x: 0, y: 0 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { baseW, baseH } = getBaseDimensions();
    const isSm = vw >= 640;
    const targetLeft = isSm ? 20 : 12;
    const targetTop = isSm ? 64 : 60;
    const targetCenterX = targetLeft + baseW / 2;
    const targetCenterY = targetTop + baseH / 2;
    return clampKacunaPosition({
      x: targetCenterX - vw / 2,
      y: targetCenterY - vh / 2,
      visualW: baseW,
      visualH: baseH,
      viewportW: vw,
      viewportH: vh,
    });
  }, [getBaseDimensions]);

  const enterCompactCorner = useCallback(() => {
    if (typeof window === "undefined") return;
    isCompactCornerRef.current = true;
    setIsCompactCorner(true);
    if (!userDraggedCompactRef.current) {
      const { baseW, baseH } = getBaseDimensions();
      const compactScale = orbsModeRef.current ? 0.86 : COMPACT_KACUNA_SCALE;
      setDragOffset(
        computeCompactCornerOffset({
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
          baseW,
          baseH,
          scale: compactScale,
        }),
      );
    }
  }, [getBaseDimensions]);

  const expandFromCompact = useCallback(() => {
    isCompactCornerRef.current = false;
    userDraggedCompactRef.current = false;
    setIsCompactCorner(false);
    setDragOffset(orbsModeRef.current ? computeOrbsAnchorOffset() : { x: 0, y: 0 });
  }, [computeOrbsAnchorOffset]);

  const revokeObjectUrl = useCallback((ref: React.MutableRefObject<string | null>) => {
    const prev = ref.current;
    if (prev && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(prev);
      } catch {
        // ignore revoke errors
      }
    }
    ref.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (openCrossfadeTimerRef.current !== null) {
      window.clearTimeout(openCrossfadeTimerRef.current);
      openCrossfadeTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (closeFadeOutTimerRef.current !== null) {
      window.clearTimeout(closeFadeOutTimerRef.current);
      closeFadeOutTimerRef.current = null;
    }
    if (greetingWaitTimerRef.current !== null) {
      window.clearTimeout(greetingWaitTimerRef.current);
      greetingWaitTimerRef.current = null;
    }
    if (echoCooldownTimerRef.current !== null) {
      window.clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
    if (micRestartTimerRef.current !== null) {
      window.clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = null;
    }
  }, []);

  const makeFreshOneShotSrc = useCallback(
    (
      baseUrl: string,
      blobRef: React.MutableRefObject<Blob | null>,
      activeUrlRef: React.MutableRefObject<string | null>,
      seq: number,
    ) => {
      revokeObjectUrl(activeUrlRef);
      if (
        blobRef.current &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const objUrl = URL.createObjectURL(blobRef.current);
        activeUrlRef.current = objUrl;
        return objUrl;
      }
      return `${baseUrl}?play=${seq}`;
    },
    [revokeObjectUrl],
  );

  const emitLiveTranscript = useCallback((text: string, isFinal: boolean) => {
    setLiveInterimText(isFinal ? "" : text);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-live-transcript", {
          detail: { text, isFinal },
        }),
      );
    }
  }, []);

  const emitMicStatus = useCallback(
    (
      status: "listening" | "paused" | "permission-denied" | "no-device" | "unavailable",
      messageKa: string,
    ) => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("talmud-kacuna-mic-status", {
            detail: { status, messageKa },
          }),
        );
      }
    },
    [],
  );

  const stopVoiceListening = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {
        // ignore abort failures from stopped recognizers
      }
    }
    pendingInterimRef.current = "";
    setListening(false);
    setLiveInterimText("");
  }, []);

  const hideGenie = useCallback(() => {
    if (phaseRef.current === "hidden" || phaseRef.current === "closing") return;
    const prevPhase = phaseRef.current;
    clearTimers();
    micArmedRef.current = false;
    assistantSpeakingRef.current = false;
    userMutedMicRef.current = false;
    stopVoiceListening();
    emitLiveTranscript("", true);
    dragRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });
    setImageFailed(false);

    window.dispatchEvent(new CustomEvent("talmud-kacuna-genie-close"));

    if (prefersReducedMotionRef.current) {
      setOpenOverlayVisible(false);
      setOpenFadingOut(false);
      setCloseReady(true);
      setCloseUnderlayPhase(null);
      setClosingFadingOut(true);
      phaseRef.current = "closing";
      setPhase("closing");
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        phaseRef.current = "hidden";
        setClosingFadingOut(false);
        setCloseReady(false);
        setPhase("hidden");
      }, REDUCED_MOTION_CLOSE_DELAY_MS);
      return;
    }

    const nextSeq = playSeq + 1;
    setPlaySeq(nextSeq);
    setOpenOverlayVisible(false);
    setOpenFadingOut(false);
    setCloseUnderlayPhase(
      prevPhase === "opening" ? "opening" : prevPhase === "speaking" ? "speaking" : "listening",
    );
    setCloseReady(false);
    setClosingFadingOut(false);
    setCloseSrc(
      makeFreshOneShotSrc(RABBI_CLOSE_WEBP, closeBlobRef, activeCloseObjectUrlRef, nextSeq),
    );
    phaseRef.current = "closing";
    setPhase("closing");
  }, [clearTimers, emitLiveTranscript, makeFreshOneShotSrc, playSeq, stopVoiceListening]);

  const startVoiceListening = useCallback(
    (options?: { interruptSpeech?: boolean }) => {
      if (typeof window === "undefined") return;
      if (phaseRef.current === "hidden" || phaseRef.current === "closing") return;
      if (options?.interruptSpeech) {
        if (greetingWaitTimerRef.current !== null) {
          window.clearTimeout(greetingWaitTimerRef.current);
          greetingWaitTimerRef.current = null;
        }
        if (echoCooldownTimerRef.current !== null) {
          window.clearTimeout(echoCooldownTimerRef.current);
          echoCooldownTimerRef.current = null;
        }
        fatalMicErrorRef.current = false;
        fastMicRetriesRef.current = 0;
        assistantSpeakingRef.current = false;
        userMutedMicRef.current = false;
        window.dispatchEvent(new CustomEvent("talmud-kacuna-stop-audio"));
      }
      if (micRestartTimerRef.current !== null) {
        window.clearTimeout(micRestartTimerRef.current);
        micRestartTimerRef.current = null;
      }

      const speechWin = window as WindowWithSpeechRecognition;
      const SpeechRecognition = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setListening(false);
        emitMicStatus(
          "unavailable",
          "ამ ბრაუზერში ხმოვანი ამოცნობა მიუწვდომელია — შეგიძლიათ კითხვა ტექსტით მომწეროთ.",
        );
        window.dispatchEvent(new CustomEvent("talmud-kacuna-voice-unavailable"));
        return;
      }

      micArmedRef.current = true;
      stopVoiceListening();

      const recognition = new SpeechRecognition();
      recognition.lang = "ka-GE";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      const startedAt = performance.now();

      recognition.onstart = () => {
        if (recognitionRef.current === recognition) {
          fastMicRetriesRef.current = 0;
          setListening(true);
          emitMicStatus("listening", "გისმენთ… ისაუბრეთ თავისუფლად");
        }
      };

      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        setListening(false);
        // Android Chrome frequently ends recognition right after an interim result without ever
        // emitting isFinal=true; commit a meaningful non-echo interim query so speech is never lost.
        const pendingInterim = pendingInterimRef.current.trim();
        pendingInterimRef.current = "";
        if (
          pendingInterim &&
          phaseRef.current !== "hidden" &&
          phaseRef.current !== "closing" &&
          micArmedRef.current &&
          !assistantSpeakingRef.current &&
          !isKacunaPromptEcho(pendingInterim)
        ) {
          const now = performance.now();
          const isTrailingEcho =
            Boolean(lastAssistantSpeechRef.current.text) &&
            now - lastAssistantSpeechRef.current.endedAt < TRAILING_ECHO_WINDOW_MS &&
            isLikelyEcho(pendingInterim, lastAssistantSpeechRef.current.text);
          const normPending = pendingInterim.toLocaleLowerCase();
          if (!isTrailingEcho && HIDE_WORDS.some((word) => normPending.includes(word))) {
            emitLiveTranscript("", true);
            hideGenie();
            return;
          }
          if (
            !isTrailingEcho &&
            isMeaningfulVoiceQuery(pendingInterim) &&
            !(
              pendingInterim === lastTranscriptRef.current.text &&
              now - lastTranscriptRef.current.at < 1500
            ) &&
            !(
              now - lastBargeInRef.current.at < 1500 &&
              (lastBargeInRef.current.text === normPending ||
                normPending.includes(lastBargeInRef.current.text) ||
                lastBargeInRef.current.text.includes(normPending))
            )
          ) {
            emitLiveTranscript("", true);
            lastTranscriptRef.current = { text: pendingInterim, at: now };
            window.dispatchEvent(
              new CustomEvent("talmud-kacuna-voice-command", {
                detail: { text: pendingInterim },
              }),
            );
          }
        }
        // Self-heal continuous recognition when browsers end a session after silence or a query,
        // so the 2nd, 3rd, and subsequent voice questions always work cleanly.
        const elapsed = performance.now() - startedAt;
        if (
          phaseRef.current !== "hidden" &&
          phaseRef.current !== "closing" &&
          micArmedRef.current &&
          !assistantSpeakingRef.current &&
          !userMutedMicRef.current &&
          !fatalMicErrorRef.current
        ) {
          if (elapsed < 600) {
            fastMicRetriesRef.current += 1;
            if (fastMicRetriesRef.current > MAX_MIC_FAST_RETRIES) {
              emitMicStatus(
                "paused",
                "მიკროფონი შეჩერდა — შეეხეთ მიკროფონის ღილაკს გასაგრძელებლად.",
              );
              return;
            }
          } else {
            fastMicRetriesRef.current = 0;
          }
          const retryDelay =
            fastMicRetriesRef.current <= 1
              ? MIC_RESTART_DELAY_MS
              : Math.min(2000, MIC_RESTART_DELAY_MS * fastMicRetriesRef.current);
          if (micRestartTimerRef.current !== null) {
            window.clearTimeout(micRestartTimerRef.current);
          }
          micRestartTimerRef.current = window.setTimeout(() => {
            micRestartTimerRef.current = null;
            if (
              phaseRef.current !== "hidden" &&
              phaseRef.current !== "closing" &&
              micArmedRef.current &&
              !assistantSpeakingRef.current &&
              !userMutedMicRef.current &&
              !fatalMicErrorRef.current &&
              !recognitionRef.current
            ) {
              startVoiceListening();
            }
          }, retryDelay);
        }
      };

      recognition.onerror = (event?: SpeechRecognitionErrorEventLike) => {
        const code = String(event?.error || "").toLowerCase();
        if (code === "not-allowed" || code === "service-not-allowed") {
          fatalMicErrorRef.current = true;
          micArmedRef.current = false;
          emitLiveTranscript("", true);
          emitMicStatus(
            "permission-denied",
            "მიკროფონზე წვდომა აკრძალულია — დაუშვით მიკროფონი ბრაუზერის პარამეტრებში.",
          );
        } else if (code === "audio-capture") {
          fatalMicErrorRef.current = true;
          micArmedRef.current = false;
          emitLiveTranscript("", true);
          emitMicStatus("no-device", "მიკროფონი ვერ მოიძებნა — შეამოწმეთ მოწყობილობა.");
        }
        if (recognitionRef.current === recognition) {
          setListening(false);
        }
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (!micArmedRef.current) return;
        const results = event.results;
        if (!results || results.length === 0) return;

        const startIdx = typeof event.resultIndex === "number" ? event.resultIndex : 0;
        const alternatives: string[] = [];
        let primaryTranscript = "";
        let interimTranscript = "";

        for (let i = startIdx; i < results.length; i += 1) {
          const result = results[i];
          if (!result || result.length === 0) continue;
          if (result.isFinal === false) {
            const partial = String(result[0]?.transcript || "").trim();
            if (partial) {
              interimTranscript = interimTranscript ? `${interimTranscript} ${partial}` : partial;
            }
            continue;
          }
          const finalPart = String(result[0]?.transcript || "").trim();
          if (finalPart) {
            primaryTranscript = primaryTranscript ? `${primaryTranscript} ${finalPart}` : finalPart;
          }
          for (let j = 0; j < result.length; j += 1) {
            const alt = result[j]?.transcript;
            if (alt) alternatives.push(String(alt).toLocaleLowerCase());
          }
        }

        // Barge-in mode: while the assistant is speaking, only distinct user speech (never speaker echo)
        // triggers an immediate mid-sentence interruption. Direct voice mode commands ("დააზუსტე",
        // "შევეკამათოთ", "გააგრძელე", "გაიმეორე", etc.) fire instantly on interim recognition.
        if (assistantSpeakingRef.current) {
          pendingInterimRef.current = "";
          const candidate = (primaryTranscript || interimTranscript).trim();
          if (!candidate) return;
          if (isKacunaPromptEcho(candidate)) return;
          if (isLikelyEcho(candidate, currentAssistantSpeechRef.current)) return;

          const isDirectModeCmd = isDirectVoiceModeCommand(candidate);
          const shouldBargeIn =
            isDirectModeCmd ||
            isInterruptCue(candidate) ||
            (Boolean(primaryTranscript) && isMeaningfulVoiceQuery(primaryTranscript)) ||
            candidate.split(/\s+/).filter((w) => w.length >= 2).length >= 2;

          if (!shouldBargeIn) return;

          const now = performance.now();
          const normCandidate = candidate.toLocaleLowerCase();
          if (
            now - lastBargeInRef.current.at < 1500 &&
            (lastBargeInRef.current.text === normCandidate ||
              normCandidate.includes(lastBargeInRef.current.text) ||
              lastBargeInRef.current.text.includes(normCandidate))
          ) {
            return;
          }

          const shouldExecuteImmediately = Boolean(primaryTranscript) || isDirectModeCmd;
          lastBargeInRef.current = { text: normCandidate, at: now };
          assistantSpeakingRef.current = false;
          setIsAssistantSpeaking(false);
          emitLiveTranscript(shouldExecuteImmediately ? "" : candidate, shouldExecuteImmediately);
          if (shouldExecuteImmediately) {
            lastTranscriptRef.current = { text: candidate, at: now };
          }
          window.dispatchEvent(
            new CustomEvent("talmud-kacuna-barge-in", {
              detail: {
                text: shouldExecuteImmediately ? candidate : "",
                isFinal: shouldExecuteImmediately,
              },
            }),
          );
          if (HIDE_WORDS.some((word) => normCandidate.includes(word))) {
            hideGenie();
          }
          return;
        }

        if (interimTranscript && !primaryTranscript) {
          if (!isKacunaPromptEcho(interimTranscript)) {
            pendingInterimRef.current = interimTranscript;
            emitLiveTranscript(interimTranscript, false);
          }
        }

        const combined = alternatives.join(" ").trim();
        if (!combined) return;

        pendingInterimRef.current = "";
        emitLiveTranscript("", true);

        if (isKacunaPromptEcho(primaryTranscript || combined)) {
          return;
        }

        const now = performance.now();
        if (
          primaryTranscript &&
          lastAssistantSpeechRef.current.text &&
          now - lastAssistantSpeechRef.current.endedAt < TRAILING_ECHO_WINDOW_MS &&
          isLikelyEcho(primaryTranscript, lastAssistantSpeechRef.current.text)
        ) {
          return;
        }

        if (HIDE_WORDS.some((word) => combined.includes(word))) {
          hideGenie();
          return;
        }

        if (primaryTranscript && isMeaningfulVoiceQuery(primaryTranscript)) {
          const normPrimary = primaryTranscript.toLocaleLowerCase();
          if (
            (primaryTranscript === lastTranscriptRef.current.text &&
              now - lastTranscriptRef.current.at < 1200) ||
            (now - lastBargeInRef.current.at < 1500 &&
              (lastBargeInRef.current.text === normPrimary ||
                normPrimary.includes(lastBargeInRef.current.text) ||
                lastBargeInRef.current.text.includes(normPrimary)))
          ) {
            return;
          }
          lastTranscriptRef.current = { text: primaryTranscript, at: now };
          window.dispatchEvent(
            new CustomEvent("talmud-kacuna-voice-command", {
              detail: { text: primaryTranscript },
            }),
          );
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        setListening(false);
        emitMicStatus("paused", "მიკროფონი ვერ ჩაირთო — სცადეთ ღილაკზე თავიდან დაჭერა.");
      }
    },
    [emitLiveTranscript, emitMicStatus, hideGenie, stopVoiceListening],
  );

  const armMicAfterCooldown = useCallback(
    (delayMs = ECHO_COOLDOWN_MS) => {
      if (echoCooldownTimerRef.current !== null) {
        window.clearTimeout(echoCooldownTimerRef.current);
      }
      micArmedRef.current = false;
      echoCooldownTimerRef.current = window.setTimeout(() => {
        echoCooldownTimerRef.current = null;
        if (phaseRef.current === "hidden" || phaseRef.current === "closing") return;
        if (assistantSpeakingRef.current || userMutedMicRef.current) return;
        startVoiceListening();
      }, delayMs);
    },
    [startVoiceListening],
  );

  const triggerPromptOnOpen = useCallback(() => {
    if (phaseRef.current === "hidden" || phaseRef.current === "closing") return;
    if (greetingWaitTimerRef.current !== null) {
      window.clearTimeout(greetingWaitTimerRef.current);
      greetingWaitTimerRef.current = null;
    }
    // Start "გისმენთ" (or Orbs greeting) in parallel with the opening animation.
    window.dispatchEvent(new CustomEvent("talmud-kacuna-genie-open"));

    greetingWaitTimerRef.current = window.setTimeout(() => {
      greetingWaitTimerRef.current = null;
      if (phaseRef.current === "hidden" || phaseRef.current === "closing") return;
      if (!assistantSpeakingRef.current && !micArmedRef.current && !userMutedMicRef.current) {
        startVoiceListening();
      }
    }, GREETING_MAX_WAIT_MS);
  }, [startVoiceListening]);

  const openGenie = useCallback(
    (opts?: { compact?: boolean }) => {
      if (embeddedActiveRef.current) return;
      clearTimers();
      micArmedRef.current = false;
      assistantSpeakingRef.current = false;
      currentAssistantSpeechRef.current = "";
      currentSpeechKindRef.current = "none";
      currentSpeechRelatesToScreenRef.current = false;
      pendingInterimRef.current = "";
      userMutedMicRef.current = false;
      fatalMicErrorRef.current = false;
      fastMicRetriesRef.current = 0;
      userDraggedCompactRef.current = false;
      if (opts?.compact && typeof window !== "undefined") {
        isCompactCornerRef.current = true;
        setIsCompactCorner(true);
        const { baseW, baseH } = getBaseDimensions();
        const compactScale = orbsModeRef.current ? 0.86 : COMPACT_KACUNA_SCALE;
        setDragOffset(
          computeCompactCornerOffset({
            viewportW: window.innerWidth,
            viewportH: window.innerHeight,
            baseW,
            baseH,
            scale: compactScale,
          }),
        );
      } else {
        isCompactCornerRef.current = false;
        setIsCompactCorner(false);
        setDragOffset(orbsModeRef.current ? computeOrbsAnchorOffset() : { x: 0, y: 0 });
      }
      setIsDragging(false);
      setImageFailed(false);
      setCloseReady(false);
      setCloseUnderlayPhase(null);
      setClosingFadingOut(false);
      setOpenFadingOut(false);
      revokeObjectUrl(activeCloseObjectUrlRef);

      const nextSeq = playSeq + 1;
      setPlaySeq(nextSeq);

      if (prefersReducedMotionRef.current) {
        setOpenOverlayVisible(false);
        phaseRef.current = "listening";
        setPhase("listening");
        triggerPromptOnOpen();
        return;
      }

      setOpenSrc(
        makeFreshOneShotSrc(RABBI_OPEN_WEBP, openBlobRef, activeOpenObjectUrlRef, nextSeq),
      );
      setOpenOverlayVisible(true);
      phaseRef.current = "opening";
      setPhase("opening");
      // Play "გისმენთ" in parallel immediately as the rabbi begins emerging.
      triggerPromptOnOpen();
    },
    [
      clearTimers,
      computeOrbsAnchorOffset,
      getBaseDimensions,
      makeFreshOneShotSrc,
      playSeq,
      revokeObjectUrl,
      triggerPromptOnOpen,
    ],
  );

  // Consume initial openOnMount handshake exactly once so the very first tap always opens.
  useEffect(() => {
    if (!openOnMount || didAutoOpenRef.current) return;
    didAutoOpenRef.current = true;
    openGenie();
  }, [openGenie, openOnMount]);

  // Preload all 4 transparent animated WebPs (and cache open/close blobs in RAM so repeat plays
  // restart cleanly at frame 0 with zero network blink).
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const sources = [
      RABBI_OPEN_WEBP,
      RABBI_LISTEN_WEBP,
      RABBI_SPEAK_WEBP,
      RABBI_CLOSE_WEBP,
      RABBI_IDLE_FALLBACK_PNG,
    ];
    const preloaded = sources.map((src) => {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
      return img;
    });

    if (typeof fetch === "function") {
      const cacheBlob = (url: string, target: React.MutableRefObject<Blob | null>) => {
        void fetch(url)
          .then((res) => (res.ok ? res.blob() : null))
          .then((blob) => {
            if (!cancelled && blob && blob.size > 0) {
              target.current = blob;
            }
          })
          .catch(() => {
            // Keep direct URL fallback if fetch is unavailable
          });
      };
      cacheBlob(RABBI_OPEN_WEBP, openBlobRef);
      cacheBlob(RABBI_CLOSE_WEBP, closeBlobRef);
    }

    return () => {
      cancelled = true;
      preloaded.length = 0;
      revokeObjectUrl(activeOpenObjectUrlRef);
      revokeObjectUrl(activeCloseObjectUrlRef);
    };
  }, [revokeObjectUrl]);

  useEffect(() => {
    const handleToggle = () => {
      const now = performance.now();
      if (now - lastToggleAtRef.current < 80) return;
      lastToggleAtRef.current = now;

      if (phaseRef.current === "hidden" || phaseRef.current === "closing") {
        openGenie();
      } else {
        hideGenie();
      }
    };

    const handleEnsureOpen = (event: Event) => {
      if (embeddedActiveRef.current) return;
      const detail = (event as CustomEvent<{ compact?: boolean }>).detail;
      if (phaseRef.current === "hidden" || phaseRef.current === "closing") {
        openGenie({ compact: Boolean(detail?.compact) });
      } else if (detail?.compact) {
        enterCompactCorner();
      }
    };

    const handleAnalysisStart = (event: Event) => {
      if (embeddedActiveRef.current) return;
      const detail = (event as CustomEvent<{ relatesToScreenTopic?: boolean }>).detail;
      // Only glide to top-right corner when discussing the topic currently open on screen (e.g. Gemara daf).
      if (
        detail?.relatesToScreenTopic === true &&
        phaseRef.current !== "hidden" &&
        phaseRef.current !== "closing"
      ) {
        enterCompactCorner();
      }
    };

    const handleEmbeddedMode = (event: Event) => {
      const detail = (event as CustomEvent<KacunaEmbeddedModeDetail>).detail;
      const active = Boolean(detail?.active);
      embeddedActiveRef.current = active;
      setEmbeddedActive(active);
      if (active) {
        // Yield microphone & floating stage cleanly to Chavruta Live embedded stage
        clearTimers();
        stopVoiceListening();
        phaseRef.current = "hidden";
        setPhase("hidden");
      }
    };

    const handleHide = () => hideGenie();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        phaseRef.current !== "hidden" &&
        phaseRef.current !== "closing"
      ) {
        hideGenie();
      }
    };

    const handleCurrentSpeech = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          text?: string;
          spokenText?: string;
          kind?: "prompt" | "ack" | "answer" | "none";
          relatesToScreenTopic?: boolean;
        }>
      ).detail;
      const text = String(detail?.text || "");
      const spokenText = String(detail?.spokenText || text || "");
      currentAssistantSpeechRef.current = text;
      currentSpeechKindRef.current = detail?.kind || (text.trim() ? "answer" : "none");
      currentSpeechRelatesToScreenRef.current = detail?.relatesToScreenTopic === true;
      if (spokenText.trim()) {
        lastAssistantSpeechRef.current = {
          text: spokenText,
          endedAt: performance.now(),
        };
      }
    };

    const handleSpeakingState = (event: Event) => {
      if (embeddedActiveRef.current) return;
      const detail = (event as CustomEvent<{ speaking?: boolean }>).detail;
      if (!detail) return;
      if (detail.speaking) {
        assistantSpeakingRef.current = true;
        pendingInterimRef.current = "";
        setIsAssistantSpeaking(true);
        if (greetingWaitTimerRef.current !== null) {
          window.clearTimeout(greetingWaitTimerRef.current);
          greetingWaitTimerRef.current = null;
        }
        if (echoCooldownTimerRef.current !== null) {
          window.clearTimeout(echoCooldownTimerRef.current);
          echoCooldownTimerRef.current = null;
        }
        const isPromptOrAck =
          currentSpeechKindRef.current === "prompt" || currentSpeechKindRef.current === "ack";
        const hasSpokenBody = !isPromptOrAck && currentAssistantSpeechRef.current.trim().length > 0;
        // Move to compact top-right corner ONLY when speaking about the topic currently open on screen
        // (e.g. the open Gemara daf), never on opening prompts ("გისმენთ") or unrelated topics.
        if (
          hasSpokenBody &&
          currentSpeechRelatesToScreenRef.current &&
          phaseRef.current !== "hidden" &&
          phaseRef.current !== "closing"
        ) {
          enterCompactCorner();
        }
        // Keep microphone armed with echo-guard during a spoken answer body for barge-in,
        // while keeping it strictly disarmed during short prompts ("გისმენთ") so it never hears itself.
        if (
          phaseRef.current !== "hidden" &&
          phaseRef.current !== "closing" &&
          !userMutedMicRef.current &&
          !fatalMicErrorRef.current
        ) {
          if (hasSpokenBody && !recognitionRef.current) {
            startVoiceListening();
          } else if (!hasSpokenBody) {
            micArmedRef.current = false;
            stopVoiceListening();
          }
        }
        if (phaseRef.current === "listening") {
          phaseRef.current = "speaking";
          setPhase("speaking");
        }
      } else {
        const wasSpeaking = assistantSpeakingRef.current;
        assistantSpeakingRef.current = false;
        pendingInterimRef.current = "";
        if (lastAssistantSpeechRef.current.text) {
          lastAssistantSpeechRef.current.endedAt = performance.now();
        }
        setIsAssistantSpeaking(false);
        if (phaseRef.current === "speaking") {
          phaseRef.current = "listening";
          setPhase("listening");
        }
        if (
          (wasSpeaking ||
            greetingWaitTimerRef.current !== null ||
            phaseRef.current === "listening") &&
          phaseRef.current !== "hidden" &&
          phaseRef.current !== "closing" &&
          !userMutedMicRef.current &&
          !fatalMicErrorRef.current &&
          !recognitionRef.current
        ) {
          if (greetingWaitTimerRef.current !== null) {
            window.clearTimeout(greetingWaitTimerRef.current);
            greetingWaitTimerRef.current = null;
          }
          armMicAfterCooldown(ECHO_COOLDOWN_MS);
        } else if (recognitionRef.current) {
          micArmedRef.current = true;
        }
      }
    };

    const handleDialogState = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      if (detail && typeof detail.open === "boolean") {
        setDialogOpen(detail.open);
      }
    };

    window.addEventListener("talmud-toggle-kacuna-genie", handleToggle);
    window.addEventListener("talmud-toggle-kacuna", handleToggle);
    window.addEventListener(KACUNA_ENSURE_OPEN_EVENT, handleEnsureOpen);
    window.addEventListener(KACUNA_ANALYSIS_START_EVENT, handleAnalysisStart);
    window.addEventListener(KACUNA_EMBEDDED_MODE_EVENT, handleEmbeddedMode);
    window.addEventListener("talmud-kacuna-hide", handleHide);
    window.addEventListener("talmud-kacuna-current-speech", handleCurrentSpeech);
    window.addEventListener("talmud-kacuna-speaking-state", handleSpeakingState);
    window.addEventListener("talmud-kacuna-dialog-state", handleDialogState);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("talmud-toggle-kacuna-genie", handleToggle);
      window.removeEventListener("talmud-toggle-kacuna", handleToggle);
      window.removeEventListener(KACUNA_ENSURE_OPEN_EVENT, handleEnsureOpen);
      window.removeEventListener(KACUNA_ANALYSIS_START_EVENT, handleAnalysisStart);
      window.removeEventListener(KACUNA_EMBEDDED_MODE_EVENT, handleEmbeddedMode);
      window.removeEventListener("talmud-kacuna-hide", handleHide);
      window.removeEventListener("talmud-kacuna-current-speech", handleCurrentSpeech);
      window.removeEventListener("talmud-kacuna-speaking-state", handleSpeakingState);
      window.removeEventListener("talmud-kacuna-dialog-state", handleDialogState);
      window.removeEventListener("keydown", handleKeyDown);
      clearTimers();
      stopVoiceListening();
    };
  }, [
    armMicAfterCooldown,
    clearTimers,
    enterCompactCorner,
    hideGenie,
    openGenie,
    startVoiceListening,
    stopVoiceListening,
  ]);

  // Keep the miniature orbs-mode Rabbi cleanly anchored in the top-left corner,
  // and re-sync the compact top-right corner offset when switching between orbs and daf views.
  useEffect(() => {
    if (phase === "hidden" || phase === "closing" || userDraggedCompactRef.current) {
      return;
    }
    if (isCompactCorner) {
      const repositionCompact = () => {
        const { baseW, baseH } = getBaseDimensions();
        const compactScale = orbsMode ? 0.86 : COMPACT_KACUNA_SCALE;
        setDragOffset(
          computeCompactCornerOffset({
            viewportW: window.innerWidth,
            viewportH: window.innerHeight,
            baseW,
            baseH,
            scale: compactScale,
          }),
        );
      };
      repositionCompact();
      window.addEventListener("resize", repositionCompact);
      return () => {
        window.removeEventListener("resize", repositionCompact);
      };
    }
    if (!orbsMode) return;
    const reposition = () => setDragOffset(computeOrbsAnchorOffset());
    reposition();
    const timer = window.setTimeout(reposition, 240);
    window.addEventListener("resize", reposition);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", reposition);
    };
  }, [orbsMode, phase, isCompactCorner, computeOrbsAnchorOffset, getBaseDimensions]);

  // Start phase countdowns only after the WebP loads so slow delivery never cuts an animation short.
  const handleOpenImageLoad = () => {
    if (
      phaseRef.current === "opening" &&
      openTimerRef.current === null &&
      !prefersReducedMotionRef.current
    ) {
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        if (phaseRef.current === "opening") {
          const next: GeniePhase = assistantSpeakingRef.current ? "speaking" : "listening";
          phaseRef.current = next;
          setOpenFadingOut(true);
          setPhase(next);
          if (openCrossfadeTimerRef.current !== null) {
            window.clearTimeout(openCrossfadeTimerRef.current);
          }
          openCrossfadeTimerRef.current = window.setTimeout(() => {
            openCrossfadeTimerRef.current = null;
            setOpenOverlayVisible(false);
            setOpenFadingOut(false);
            revokeObjectUrl(activeOpenObjectUrlRef);
          }, CROSSFADE_MS + 30);
        }
      }, OPEN_DURATION_MS);
    }
  };

  const handleCloseImageLoad = () => {
    if (phaseRef.current === "closing" && !prefersReducedMotionRef.current) {
      setCloseReady(true);
      if (closeFadeOutTimerRef.current === null) {
        closeFadeOutTimerRef.current = window.setTimeout(() => {
          closeFadeOutTimerRef.current = null;
          if (phaseRef.current === "closing") {
            setClosingFadingOut(true);
          }
        }, CLOSE_FADE_OUT_AT_MS);
      }
      if (closeTimerRef.current === null) {
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          if (phaseRef.current === "closing") {
            phaseRef.current = "hidden";
            setPhase("hidden");
            setOpenOverlayVisible(false);
            setOpenFadingOut(false);
            setCloseReady(false);
            setCloseUnderlayPhase(null);
            setClosingFadingOut(false);
            revokeObjectUrl(activeCloseObjectUrlRef);
          }
        }, CLOSE_DURATION_MS);
      }
    }
  };

  const handleOpenImageError = () => {
    setImageFailed(true);
    setOpenOverlayVisible(false);
    setOpenFadingOut(false);
    if (phaseRef.current === "opening") {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      const next: GeniePhase = assistantSpeakingRef.current ? "speaking" : "listening";
      phaseRef.current = next;
      setPhase(next);
    }
  };

  const handleCloseImageError = () => {
    if (phaseRef.current === "closing") {
      setCloseReady(true);
      setClosingFadingOut(true);
      if (closeFadeOutTimerRef.current !== null) {
        window.clearTimeout(closeFadeOutTimerRef.current);
        closeFadeOutTimerRef.current = null;
      }
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        phaseRef.current = "hidden";
        setPhase("hidden");
        setCloseReady(false);
        setCloseUnderlayPhase(null);
        setClosingFadingOut(false);
        revokeObjectUrl(activeCloseObjectUrlRef);
      }, ERROR_CLOSE_DELAY_MS);
    }
  };

  const handleMicButtonClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (phaseRef.current === "closing" || phaseRef.current === "hidden") return;
    if (assistantSpeakingRef.current || greetingWaitTimerRef.current !== null) {
      startVoiceListening({ interruptSpeech: true });
      return;
    }
    if (listeningRef.current) {
      userMutedMicRef.current = true;
      micArmedRef.current = false;
      stopVoiceListening();
    } else {
      startVoiceListening({ interruptSpeech: true });
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (phaseRef.current === "closing") return;
    if ((event.target as HTMLElement).closest("button")) return;

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: dragOffset.x,
      offsetY: dragOffset.y,
      lastX: event.clientX,
      lastY: event.clientY,
      lastAt: performance.now(),
      velocityX: 0,
      velocityY: 0,
      moved: false,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastAt);
    drag.velocityX = (event.clientX - drag.lastX) / elapsed;
    drag.velocityY = (event.clientY - drag.lastY) / elapsed;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastAt = now;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.hypot(deltaX, deltaY) >= TAP_MOVEMENT_THRESHOLD_PX) {
      drag.moved = true;
    }

    const { baseW, baseH } = getBaseDimensions();
    const scale = isCompactCornerRef.current
      ? orbsModeRef.current
        ? 0.86
        : COMPACT_KACUNA_SCALE
      : 1;
    const clamped = clampKacunaPosition({
      x: drag.offsetX + deltaX,
      y: drag.offsetY + deltaY,
      visualW: baseW * scale,
      visualH: baseH * scale,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
    });
    setDragOffset(clamped);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);

    if (!drag.moved) {
      if (isCompactCornerRef.current) {
        expandFromCompact();
      } else {
        window.dispatchEvent(new CustomEvent("talmud-kacuna-toggle-dialog"));
      }
      return;
    }

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    const dismiss = shouldDismissOnFastFling({
      velocityX: drag.velocityX,
      velocityY: drag.velocityY,
      clientX: event.clientX,
      clientY: event.clientY,
      deltaY,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
    });

    if (dismiss) {
      // Fold immediately while preserving conversation history & last answer for replay.
      hideGenie();
      return;
    }

    // Keep Kacuna exactly where the user dropped it, clamped cleanly inside screen bounds.
    if (isCompactCornerRef.current) {
      userDraggedCompactRef.current = true;
    }
    const { baseW, baseH } = getBaseDimensions();
    const scale = isCompactCornerRef.current
      ? orbsModeRef.current
        ? 0.86
        : COMPACT_KACUNA_SCALE
      : 1;
    setDragOffset(
      clampKacunaPosition({
        x: drag.offsetX + deltaX,
        y: drag.offsetY + deltaY,
        visualW: baseW * scale,
        visualH: baseH * scale,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
      }),
    );
  };

  if (typeof document === "undefined" || phase === "hidden" || embeddedActive) return null;

  const useStaticFallback = prefersReducedMotion || imageFailed;
  const isClosing = phase === "closing";
  const showOpenLayer =
    !useStaticFallback &&
    (phase === "opening" ||
      openOverlayVisible ||
      (isClosing && closeUnderlayPhase === "opening" && !closeReady));
  const showListenActive = phase === "listening";
  const showSpeakActive = phase === "speaking";
  const listenOpacity =
    phase === "listening" || (isClosing && closeUnderlayPhase === "listening" && !closeReady)
      ? 1
      : 0;
  const speakOpacity =
    phase === "speaking" || (isClosing && closeUnderlayPhase === "speaking" && !closeReady) ? 1 : 0;
  const openOpacity =
    phase === "opening"
      ? 1
      : isClosing && closeUnderlayPhase === "opening" && !closeReady
        ? 1
        : openOverlayVisible && !openFadingOut
          ? 1
          : 0;
  const closeOpacity = isClosing && closeReady && !closingFadingOut ? 1 : 0;
  const zIndexClass = orbsMode ? "z-[560]" : dialogOpen ? "z-[226]" : "z-[560]";
  const activeCompactScale = orbsMode ? 0.86 : COMPACT_KACUNA_SCALE;

  return createPortal(
    <div
      data-smart-kacuna-genie-prototype="true"
      data-kacuna-dialog="true"
      data-genie-phase={phase}
      className={`pointer-events-none fixed inset-0 ${zIndexClass}`}
    >
      <style>{`
        @keyframes kacuna-genie-fade-in {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes kacuna-genie-fade-out {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          [data-smart-kacuna-genie-prototype="true"] section {
            transition: none !important;
          }
        }
      `}</style>
      <section
        ref={sectionRef}
        role="dialog"
        aria-label="ჭკვიანი კაცუნა — ხმოვანი ასისტენტი"
        data-kacuna-compact={isCompactCorner ? "true" : "false"}
        data-kacuna-orbs-mode={orbsMode ? "true" : "false"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setIsDragging(false);
        }}
        className={`${
          isClosing
            ? "pointer-events-none"
            : "pointer-events-auto cursor-grab active:cursor-grabbing"
        } fixed left-1/2 top-1/2 ${
          orbsMode
            ? "h-[138px] w-[122px] sm:h-[158px] sm:w-[140px]"
            : "h-[min(360px,54vh)] w-[min(318px,76vw)]"
        } aspect-[480/544] touch-none select-none overflow-visible bg-transparent`}
        style={{
          transform: `translate3d(calc(-50% + ${dragOffset.x}px), calc(-50% + ${dragOffset.y}px), 0) scale(${isCompactCorner ? activeCompactScale : 1})`,
          transformOrigin: "center center",
          willChange: "transform, opacity",
          contain: "layout style",
          transition: isDragging
            ? "none"
            : "transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease-out",
          animation:
            prefersReducedMotion && isClosing
              ? "kacuna-genie-fade-out 180ms ease-out forwards"
              : "kacuna-genie-fade-in 200ms ease-out both",
        }}
      >
        {!isClosing && !dialogOpen && !isCompactCorner && liveInterimText && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute z-20 w-max max-w-[82vw] rounded-xl border border-emerald-300/60 bg-[#1B120C]/92 px-3 py-1.5 text-center text-xs font-bold text-amber-50 shadow-lg ${
              orbsMode ? "left-0 -bottom-20" : "left-1/2 -top-24 -translate-x-1/2"
            }`}
          >
            {liveInterimText}
          </div>
        )}
        {!isClosing && (
          <div
            className={
              isCompactCorner
                ? orbsMode
                  ? "pointer-events-auto absolute right-0 top-full mt-1.5 z-20 flex items-center gap-1.5"
                  : "pointer-events-auto absolute right-0 top-full mt-2 z-20 flex items-center gap-2"
                : orbsMode
                  ? "pointer-events-auto absolute left-0 -bottom-9 z-20 flex items-center gap-1.5"
                  : "pointer-events-auto absolute left-1/2 -top-12 z-20 flex -translate-x-1/2 items-center gap-2.5"
            }
            style={
              isCompactCorner
                ? {
                    transform: `scale(${1 / activeCompactScale})`,
                    transformOrigin: "top right",
                  }
                : undefined
            }
          >
            {isAssistantSpeaking && (
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  assistantSpeakingRef.current = false;
                  setIsAssistantSpeaking(false);
                  window.dispatchEvent(
                    new CustomEvent("talmud-kacuna-barge-in", {
                      detail: { text: "", isFinal: false },
                    }),
                  );
                  startVoiceListening({ interruptSpeech: true });
                }}
                aria-label="საუბარში ჩაჭრა"
                title="ჩაჭრა და შეკითხვის დასმა"
                className={`flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-600/95 font-black text-white shadow-lg backdrop-blur-md transition-colors hover:bg-amber-500 cursor-pointer ${
                  orbsMode && !isCompactCorner ? "h-8 px-2 text-[10.5px]" : "h-11 px-3 text-xs"
                }`}
              >
                <Hand className={orbsMode && !isCompactCorner ? "h-3.5 w-3.5" : "h-4 w-4"} />
                <span>ჩაჭრა</span>
              </button>
            )}
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={handleMicButtonClick}
              aria-label={listening ? "მიკროფონის გამორთვა" : "მიკროფონის ჩართვა"}
              aria-pressed={listening}
              title={
                listening
                  ? "ისმენს… დააჭირეთ გამოსართავად ან დასვით კითხვა"
                  : "მიკროფონის ჩართვა (კითხვა ან „გაქრი“)"
              }
              className={`flex items-center justify-center rounded-full border text-amber-50 shadow-lg backdrop-blur-md transition-colors focus:outline-none focus:ring-2 focus:ring-amber-300/70 cursor-pointer ${
                orbsMode && !isCompactCorner ? "h-8 w-8" : "h-11 w-11"
              } ${
                listening
                  ? "border-emerald-300/80 bg-emerald-600/90 ring-2 ring-emerald-400/50"
                  : "border-amber-300/60 bg-[#1B120C]/85 hover:bg-[#2C1D13]/90"
              }`}
            >
              {listening ? (
                <Mic
                  className={
                    orbsMode && !isCompactCorner
                      ? "h-3.5 w-3.5 animate-pulse"
                      : "h-5 w-5 animate-pulse"
                  }
                />
              ) : (
                <MicOff
                  className={
                    orbsMode && !isCompactCorner
                      ? "h-3.5 w-3.5 text-amber-200"
                      : "h-5 w-5 text-amber-200"
                  }
                />
              )}
            </button>
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                hideGenie();
              }}
              aria-label="ჭკვიანი კაცუნას დამალვა"
              title="ბოთლში დაბრუნება და დამალვა"
              className={`flex items-center justify-center rounded-full border border-amber-300/60 bg-[#1B120C]/85 text-amber-100 shadow-lg backdrop-blur-md transition-colors hover:bg-[#2C1D13]/90 focus:outline-none focus:ring-2 focus:ring-amber-300/70 cursor-pointer ${
                orbsMode && !isCompactCorner ? "h-8 w-8" : "h-11 w-11"
              }`}
            >
              <X className={orbsMode && !isCompactCorner ? "h-3.5 w-3.5" : "h-5 w-5"} />
            </button>
          </div>
        )}

        {/* Lightweight GPU-composited ground glow replaces costly per-frame alpha drop-shadow */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.42)_0%,rgba(0,0,0,0)_72%)] ${
            orbsMode ? "bottom-0.5 h-5 w-24" : "bottom-1 h-10 w-44"
          }`}
          style={{
            opacity: isClosing && closingFadingOut ? 0 : 1,
            transition: "opacity 280ms ease-out",
          }}
        />

        <div className="absolute inset-0 flex items-end justify-center pointer-events-none">
          {useStaticFallback ? (
            <img
              src={RABBI_IDLE_FALLBACK_PNG}
              alt="ჭკვიანი კაცუნა — ანიმაციური რაბი ბოთლთან"
              draggable={false}
              referrerPolicy="no-referrer"
              className="h-full w-full select-none object-contain"
              style={{
                opacity: isClosing && closingFadingOut ? 0 : 1,
                transition: "opacity 180ms ease-out",
              }}
            />
          ) : (
            <>
              {/* Persistent decoded listening loop (GPU isolated, hidden when inactive) */}
              <img
                src={RABBI_LISTEN_WEBP}
                alt={showListenActive ? "ჭკვიანი კაცუნა — ანიმაციური რაბი ბოთლთან" : ""}
                aria-hidden={!showListenActive}
                draggable={false}
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full select-none object-contain"
                style={{
                  opacity: listenOpacity,
                  visibility:
                    listenOpacity === 0 && phase === "closing" && closeReady ? "hidden" : "visible",
                  transform: "translateZ(0)",
                  willChange: "opacity",
                  transition: `opacity ${isClosing ? CLOSE_FADE_IN_MS : CROSSFADE_MS}ms ease-out`,
                }}
              />
              {/* Persistent decoded speaking loop */}
              <img
                src={RABBI_SPEAK_WEBP}
                alt={showSpeakActive ? "ჭკვიანი კაცუნა — ანიმაციური რაბი ბოთლთან" : ""}
                aria-hidden={!showSpeakActive}
                draggable={false}
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full select-none object-contain"
                style={{
                  opacity: speakOpacity,
                  visibility:
                    speakOpacity === 0 && phase === "closing" && closeReady ? "hidden" : "visible",
                  transform: "translateZ(0)",
                  willChange: "opacity",
                  transition: `opacity ${isClosing ? CLOSE_FADE_IN_MS : CROSSFADE_MS}ms ease-out`,
                }}
              />
              {/* One-shot opening animation (holds frame 29 for 60s so it never pops back to frame 0) */}
              {showOpenLayer && (
                <img
                  key={openSrc}
                  src={openSrc}
                  onLoad={handleOpenImageLoad}
                  onError={handleOpenImageError}
                  alt={phase === "opening" ? "ჭკვიანი კაცუნა — ანიმაციური რაბი ბოთლთან" : ""}
                  aria-hidden={phase !== "opening"}
                  draggable={false}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full select-none object-contain"
                  style={{
                    opacity: openOpacity,
                    transform: "translateZ(0)",
                    willChange: "opacity",
                    transition: `opacity ${isClosing ? CLOSE_FADE_IN_MS : CROSSFADE_MS}ms ease-out`,
                  }}
                />
              )}
              {/* One-shot closing animation (holds final empty bottle for 60s then fades out cleanly) */}
              {isClosing && (
                <img
                  key={closeSrc}
                  src={closeSrc}
                  onLoad={handleCloseImageLoad}
                  onError={handleCloseImageError}
                  alt="ჭკვიანი კაცუნა — ანიმაციური რაბი ბოთლთან"
                  draggable={false}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full select-none object-contain"
                  style={{
                    opacity: closeOpacity,
                    transform: "translateZ(0)",
                    willChange: "opacity",
                    transition: closingFadingOut
                      ? "opacity 320ms ease-out"
                      : `opacity ${CLOSE_FADE_IN_MS}ms ease-out`,
                  }}
                />
              )}
            </>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
