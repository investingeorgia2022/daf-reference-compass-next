import React, { useCallback, useEffect, useRef, useState } from "react";
import { Hand } from "lucide-react";
import {
  isDirectVoiceModeCommand,
  isShortKacunaCommand,
} from "../../talmud/utils/kacunaVoiceCommands";
import {
  KACUNA_EMBEDDED_MIC_STATE_EVENT,
  KACUNA_EMBEDDED_MIC_TOGGLE_EVENT,
  KACUNA_EMBEDDED_MODE_EVENT,
  type KacunaEmbeddedModeDetail,
} from "../../talmud/utils/kacunaBridge";
import {
  getInstantLocalKacunaReply,
  isLightConversationalQuery,
} from "../../talmud/utils/kacunaQuickReply";
import {
  BARGE_IN_SETTLE_MS,
  POST_SPEECH_COOLDOWN_MS,
  isRecentAssistantEcho,
} from "../../lib/voiceEchoGuard";

const RABBI_OPEN_WEBP = "/kacuna-v2-open.webp";
const RABBI_LISTEN_WEBP = "/kacuna-v2-listen.webp";
const RABBI_SPEAK_WEBP = "/kacuna-v2-speak.webp";
const RABBI_IDLE_FALLBACK_PNG = "/kacuna-v2-idle.png";
const OPEN_DURATION_MS = 2800;

const ECHO_COOLDOWN_MS = POST_SPEECH_COOLDOWN_MS;
const MIC_RESTART_DELAY_MS = 380;

type EmbeddedPhase = "opening" | "listening" | "speaking";

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex?: number;
        results?: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal?: boolean; length: number }
        >;
      }) => void)
    | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecCtor = new () => SpeechRecLike;

interface SmartKacunaEmbeddedStageProps {
  active: boolean;
  sessionRunning: boolean;
  compact?: boolean;
  lang: "ka" | "he" | "en";
  onStageClick?: (() => void) | undefined;
  expandOverlay?: React.ReactNode;
}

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
  "აჰა",
  "uh",
  "um",
  "hm",
  "ok",
]);

function isMeaningfulEmbeddedQuery(raw: string): boolean {
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return false;
  if (
    isShortKacunaCommand(cleaned) ||
    isDirectVoiceModeCommand(cleaned) ||
    Boolean(getInstantLocalKacunaReply(cleaned)) ||
    isLightConversationalQuery(cleaned)
  ) {
    return true;
  }
  const words = cleaned
    .split(" ")
    .filter((w) => w.length >= 2 && !NOISE_FILLERS.has(w.toLocaleLowerCase()));
  return words.length >= 2 && words.join("").length >= 5;
}

export const SmartKacunaEmbeddedStage: React.FC<SmartKacunaEmbeddedStageProps> = ({
  active,
  sessionRunning,
  compact = false,
  lang,
  onStageClick,
  expandOverlay,
}) => {
  const [phase, setPhase] = useState<EmbeddedPhase>("opening");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [liveInterim, setLiveInterim] = useState("");
  const [micNotice, setMicNotice] = useState("");
  const [imageFailed, setImageFailed] = useState(false);

  const openTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const bargeInTimerRef = useRef<number | null>(null);
  const micRetriesRef = useRef(0);
  const recRef = useRef<SpeechRecLike | null>(null);
  const userMutedRef = useRef(false);
  const assistantSpeakingRef = useRef(false);
  const currentSpeechRef = useRef("");
  const lastSpokenGuardTextRef = useRef("");
  const lastSpeechEndedAtRef = useRef(0);
  const lastBargeInRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const lastTranscriptRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const sessionRunningRef = useRef(sessionRunning);
  sessionRunningRef.current = sessionRunning;
  const activeRef = useRef(active);
  activeRef.current = active;

  const emitMicState = useCallback((nextListening: boolean) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(KACUNA_EMBEDDED_MIC_STATE_EVENT, {
        detail: { listening: nextListening },
      }),
    );
  }, []);

  const stopMic = useCallback(() => {
    if (bargeInTimerRef.current !== null) {
      window.clearTimeout(bargeInTimerRef.current);
      bargeInTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const existing = recRef.current;
    recRef.current = null;
    if (existing) {
      existing.onresult = null;
      existing.onend = null;
      existing.onerror = null;
      try {
        existing.abort();
      } catch {
        // ignore
      }
    }
    setListening(false);
    setLiveInterim("");
    emitMicState(false);
  }, [emitMicState]);

  const startMic = useCallback(
    (opts?: { interruptSpeech?: boolean }) => {
      if (typeof window === "undefined" || !activeRef.current || !sessionRunningRef.current) return;
      if (opts?.interruptSpeech) {
        userMutedRef.current = false;
        assistantSpeakingRef.current = false;
        setIsSpeaking(false);
        window.dispatchEvent(new CustomEvent("talmud-kacuna-stop-audio"));
      }
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecCtor;
        webkitSpeechRecognition?: SpeechRecCtor;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) {
        setMicNotice(
          lang === "he"
            ? "המיקרופון אינו נתמך בדפדפן זה — אפשר לכתוב שאלה בצ׳אט."
            : lang === "en"
              ? "Voice mic unavailable in this browser — you can type your question."
              : "ხმოვანი მიკროფონი ამ ბრაუზერში მიუწვდომელია — შეგიძლიათ კითხვა ჩაწეროთ.",
        );
        emitMicState(false);
        return;
      }
      if (recRef.current) return;

      const rec = new SpeechRec();
      rec.lang = lang === "he" ? "he-IL" : lang === "en" ? "en-US" : "ka-GE";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      rec.onstart = () => {
        if (recRef.current !== rec) return;
        micRetriesRef.current = 0;
        setMicNotice("");
        setListening(true);
        emitMicState(true);
      };

      rec.onerror = (event) => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        setListening(false);
        emitMicState(false);
        const errCode = String(event?.error || "");
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          setMicNotice(
            lang === "he"
              ? "אין הרשאה למיקרופון — אשרו גישה או כתבו שאלה."
              : lang === "en"
                ? "Mic permission denied — allow access or type a question."
                : "მიკროფონზე წვდომა აკრძალულია — მიეცით ნებართვა ან ჩაწერეთ კითხვა.",
          );
          return;
        }
        if (errCode === "audio-capture") {
          setMicNotice(
            lang === "he"
              ? "לא נמצא מיקרופון פעיל במכשיר."
              : lang === "en"
                ? "No active microphone detected."
                : "აქტიური მიკროფონი ვერ მოიძებნა.",
          );
          return;
        }
        if (
          activeRef.current &&
          sessionRunningRef.current &&
          !userMutedRef.current &&
          micRetriesRef.current < 4
        ) {
          micRetriesRef.current += 1;
          if (errCode === "network") {
            setMicNotice(
              lang === "he"
                ? "תקלת רשת במיקרופון — מנסה להתחבר מחדש..."
                : lang === "en"
                  ? "Mic network issue — reconnecting..."
                  : "მიკროფონის ქსელის შეფერხება — თავიდან ვუკავშირდები...",
            );
          }
          if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            startMic();
          }, MIC_RESTART_DELAY_MS * micRetriesRef.current);
        }
      };

      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        setListening(false);
        emitMicState(false);
        if (
          activeRef.current &&
          sessionRunningRef.current &&
          !userMutedRef.current &&
          !assistantSpeakingRef.current &&
          restartTimerRef.current === null
        ) {
          const delay =
            lastSpeechEndedAtRef.current &&
            Date.now() - lastSpeechEndedAtRef.current < ECHO_COOLDOWN_MS
              ? ECHO_COOLDOWN_MS
              : MIC_RESTART_DELAY_MS;
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            if (!assistantSpeakingRef.current) {
              startMic();
            }
          }, delay);
        }
      };

      rec.onresult = (event) => {
        // Strict half-duplex: ignore all recognition events while assistant is speaking.
        if (recRef.current !== rec || !event.results || assistantSpeakingRef.current) return;
        const startIdx = typeof event.resultIndex === "number" ? event.resultIndex : 0;
        let interim = "";
        let finalText = "";
        for (let i = startIdx; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (!item || !item[0]) continue;
          const t = String(item[0].transcript || "").trim();
          if (!t) continue;
          if (item.isFinal === false) {
            interim = `${interim} ${t}`.trim();
          } else {
            finalText = `${finalText} ${t}`.trim();
          }
        }

        const candidate = (finalText || interim).trim();
        if (!candidate) return;
        setLiveInterim(finalText ? "" : interim);

        const now = performance.now();
        if (!finalText || !isMeaningfulEmbeddedQuery(finalText)) return;
        // Duplicate / trailing echo guard within 2s of TTS completion.
        if (
          isRecentAssistantEcho(
            finalText,
            lastSpokenGuardTextRef.current || currentSpeechRef.current,
            lastSpeechEndedAtRef.current,
          )
        ) {
          setLiveInterim("");
          return;
        }
        const normFinal = finalText.toLocaleLowerCase();
        if (
          (finalText === lastTranscriptRef.current.text &&
            now - lastTranscriptRef.current.at < 1200) ||
          (now - lastBargeInRef.current.at < 1500 &&
            (lastBargeInRef.current.text === normFinal ||
              normFinal.includes(lastBargeInRef.current.text) ||
              lastBargeInRef.current.text.includes(normFinal)))
        ) {
          return;
        }
        lastTranscriptRef.current = { text: finalText, at: now };
        setLiveInterim("");
        window.dispatchEvent(
          new CustomEvent("talmud-kacuna-voice-command", {
            detail: { text: finalText, origin: "chavruta" },
          }),
        );
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        recRef.current = null;
        setListening(false);
        emitMicState(false);
      }
    },
    [emitMicState, lang],
  );

  // Claim ownership of Kacuna animation/mic while embedded inside Chavruta Live.
  // Never emit destructive genie-close on effect cleanup (StrictMode / re-renders);
  // ChavrutaPanel explicitly closes Kacuna when the user switches away or turns it off.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const detail: KacunaEmbeddedModeDetail = {
      active,
      owner: active ? "chavruta" : null,
    };
    window.dispatchEvent(new CustomEvent(KACUNA_EMBEDDED_MODE_EVENT, { detail }));
    return () => {
      stopMic();
      window.dispatchEvent(
        new CustomEvent(KACUNA_EMBEDDED_MODE_EVENT, {
          detail: { active: false, owner: null } satisfies KacunaEmbeddedModeDetail,
        }),
      );
    };
  }, [active, stopMic]);

  // Synchronize open/listening/speaking phases with Smart Kacuna's unified engine
  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const handleCurrentSpeech = (event: Event) => {
      const nextSpeech = String((event as CustomEvent<{ text?: string }>).detail?.text || "");
      currentSpeechRef.current = nextSpeech;
      if (nextSpeech.trim()) {
        lastSpokenGuardTextRef.current = nextSpeech;
      }
    };

    const handleSpeakingState = (event: Event) => {
      const speaking = Boolean((event as CustomEvent<{ speaking?: boolean }>).detail?.speaking);
      const wasSpeaking = assistantSpeakingRef.current;
      assistantSpeakingRef.current = speaking;
      setIsSpeaking(speaking);
      if (speaking) {
        setPhase("speaking");
        // Strict half-duplex: abort mic immediately when assistant starts speaking.
        if (restartTimerRef.current !== null) {
          window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = null;
        }
        stopMic();
      } else {
        if (wasSpeaking) {
          lastSpeechEndedAtRef.current = Date.now();
          if (currentSpeechRef.current.trim()) {
            lastSpokenGuardTextRef.current = currentSpeechRef.current;
          }
        }
        setPhase((p) => (p === "speaking" ? "listening" : p));
        if (sessionRunningRef.current && !userMutedRef.current && !recRef.current) {
          if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            if (!assistantSpeakingRef.current) {
              startMic();
            }
          }, ECHO_COOLDOWN_MS);
        }
      }
    };

    const handleMicToggle = () => {
      if (!sessionRunningRef.current) return;
      if (recRef.current) {
        userMutedRef.current = true;
        stopMic();
      } else if (assistantSpeakingRef.current) {
        userMutedRef.current = false;
        assistantSpeakingRef.current = false;
        setIsSpeaking(false);
        window.dispatchEvent(new CustomEvent("talmud-kacuna-stop-audio"));
        if (restartTimerRef.current !== null) {
          window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = null;
        }
        if (bargeInTimerRef.current !== null) {
          window.clearTimeout(bargeInTimerRef.current);
        }
        bargeInTimerRef.current = window.setTimeout(() => {
          bargeInTimerRef.current = null;
          if (!userMutedRef.current && sessionRunningRef.current && !assistantSpeakingRef.current) {
            startMic();
          }
        }, BARGE_IN_SETTLE_MS);
      } else {
        userMutedRef.current = false;
        startMic();
      }
    };

    window.addEventListener("talmud-kacuna-current-speech", handleCurrentSpeech);
    window.addEventListener("talmud-kacuna-speaking-state", handleSpeakingState);
    window.addEventListener(KACUNA_EMBEDDED_MIC_TOGGLE_EVENT, handleMicToggle);
    return () => {
      window.removeEventListener("talmud-kacuna-current-speech", handleCurrentSpeech);
      window.removeEventListener("talmud-kacuna-speaking-state", handleSpeakingState);
      window.removeEventListener(KACUNA_EMBEDDED_MIC_TOGGLE_EVENT, handleMicToggle);
    };
  }, [active, startMic, stopMic]);

  // Start or stop Smart Kacuna session smoothly when Chavruta Live Start/End runs
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    if (sessionRunning) {
      userMutedRef.current = false;
      setPhase("opening");
      window.dispatchEvent(new CustomEvent("talmud-kacuna-genie-open"));
      if (openTimerRef.current !== null) window.clearTimeout(openTimerRef.current);
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        setPhase(assistantSpeakingRef.current ? "speaking" : "listening");
        if (!userMutedRef.current && !recRef.current) {
          startMic();
        }
      }, OPEN_DURATION_MS);
    } else {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      stopMic();
      window.dispatchEvent(new CustomEvent("talmud-kacuna-stop-audio"));
      setPhase("listening");
    }
    return () => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
    };
  }, [active, sessionRunning, startMic, stopMic]);

  const currentSrc = imageFailed
    ? RABBI_IDLE_FALLBACK_PNG
    : phase === "opening"
      ? RABBI_OPEN_WEBP
      : phase === "speaking"
        ? RABBI_SPEAK_WEBP
        : RABBI_LISTEN_WEBP;

  const statusText = isSpeaking
    ? lang === "he"
      ? "חכם קצונה מדבר"
      : lang === "en"
        ? "Smart Kacuna speaking"
        : "ჭკვიანი კაცუნა საუბრობს"
    : listening
      ? lang === "he"
        ? "מאזין..."
        : lang === "en"
          ? "Listening..."
          : "გისმენთ..."
      : sessionRunning
        ? lang === "he"
          ? "חכם קצונה פעיל"
          : lang === "en"
            ? "Smart Kacuna active"
            : "ჭკვიანი კაცუნა აქტიურია"
        : lang === "he"
          ? "לחצו Start להפעלה"
          : lang === "en"
            ? "Tap Start to begin"
            : "დააჭირეთ Start-ს დასაწყებად";

  return (
    <div
      data-testid="chavruta-kacuna-embedded-stage"
      onClick={onStageClick}
      className="relative flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_center,rgba(36,24,14,0.85)_0%,rgba(9,13,24,0.98)_76%)] select-none"
    >
      <img
        src={currentSrc}
        alt="ჭკვიანი კაცუნა — ხავრუთა ლაივში"
        onError={() => setImageFailed(true)}
        draggable={false}
        referrerPolicy="no-referrer"
        className={`max-h-full max-w-full object-contain transition-opacity duration-200 ${
          compact ? "h-[92%] w-[92%]" : "h-[90%] w-[90%]"
        }`}
      />

      <div className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between gap-2 text-[11px] font-medium text-amber-100/85">
        <span className="truncate">{statusText}</span>
        <span className="shrink-0 text-amber-300/75">
          {lang === "he" ? "קצונה" : lang === "en" ? "Kacuna" : "კაცუნა"}
        </span>
      </div>

      {(liveInterim || micNotice) && (
        <div
          role="status"
          aria-live="polite"
          data-testid={micNotice ? "chavruta-kacuna-mic-notice" : undefined}
          className={`pointer-events-none absolute bottom-12 left-2 right-2 mx-auto max-w-[92%] rounded-lg border px-2.5 py-1 text-center text-[11px] font-semibold ${
            micNotice && !liveInterim
              ? "border-amber-300/45 bg-[#22170C]/92 text-amber-100"
              : "border-emerald-300/40 bg-[#0F1A15]/92 text-emerald-100"
          }`}
        >
          {liveInterim || micNotice}
        </div>
      )}

      {isSpeaking && !compact && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            assistantSpeakingRef.current = false;
            setIsSpeaking(false);
            window.dispatchEvent(
              new CustomEvent("talmud-kacuna-barge-in", {
                detail: { text: "", isFinal: false, origin: "chavruta" },
              }),
            );
            window.dispatchEvent(new CustomEvent("talmud-kacuna-stop-audio"));
            if (restartTimerRef.current !== null) {
              window.clearTimeout(restartTimerRef.current);
              restartTimerRef.current = null;
            }
            if (bargeInTimerRef.current !== null) {
              window.clearTimeout(bargeInTimerRef.current);
            }
            bargeInTimerRef.current = window.setTimeout(() => {
              bargeInTimerRef.current = null;
              if (
                !userMutedRef.current &&
                sessionRunningRef.current &&
                !assistantSpeakingRef.current
              ) {
                startMic();
              }
            }, BARGE_IN_SETTLE_MS);
          }}
          aria-label="საუბარში ჩაჭრა"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 flex h-10 items-center gap-1.5 rounded-full border border-amber-300/75 bg-amber-600/95 px-4 text-xs font-bold text-white shadow-lg cursor-pointer hover:bg-amber-500"
        >
          <Hand className="h-3.5 w-3.5" />
          <span>ჩაჭრა</span>
        </button>
      )}

      {expandOverlay}
    </div>
  );
};
