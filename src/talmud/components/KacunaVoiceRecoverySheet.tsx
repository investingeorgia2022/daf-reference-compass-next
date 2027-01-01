import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, KeyRound, RotateCcw, Volume2, X } from "lucide-react";
import type { KacunaVoiceRecoveryState } from "../utils/kacunaVoiceRecovery";

export interface KacunaVoiceRecoverySheetProps {
  state: KacunaVoiceRecoveryState | null;
  onDismiss: () => void;
  onRetryNow: (state: KacunaVoiceRecoveryState) => void;
  onPlayLocalClip: (state: KacunaVoiceRecoveryState) => void;
  onOpenSettings?: (() => void) | undefined;
  onUseAnyBrowserVoice: (state: KacunaVoiceRecoveryState, rememberForSession: boolean) => void;
}

function getHeaderCopy(reason: KacunaVoiceRecoveryState["reason"]): {
  title: string;
  subtitle: string;
} {
  if (reason === "rate-limit") {
    return {
      title: "სერვერის მამაკაცის ხმა დროებით გადატვირთულია",
      subtitle: "პასუხი ეკრანზეა შენახული. აირჩიეთ, როგორ გსურთ გაგრძელება.",
    };
  }
  if (reason === "no-key") {
    return {
      title: "სერვერის ხმოვანი გასაღები არ არის გამართული",
      subtitle: "პასუხი ეკრანზეა. შეგიძლიათ ჩასვათ საკუთარი გასაღები ან აირჩიოთ ალტერნატივა.",
    };
  }
  return {
    title: "სერვერის მამაკაცის ხმა დროებით მიუწვდომელია",
    subtitle: "პასუხი ეკრანზეა შენახული. აირჩიეთ სასურველი გაგრძელების გზა.",
  };
}

export function KacunaVoiceRecoverySheet({
  state,
  onDismiss,
  onRetryNow,
  onPlayLocalClip,
  onOpenSettings,
  onUseAnyBrowserVoice,
}: KacunaVoiceRecoverySheetProps) {
  const prefersReducedMotion = useReducedMotion();
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [autoRetryEnabled, setAutoRetryEnabled] = useState<boolean>(false);
  const [rememberForSession, setRememberForSession] = useState<boolean>(false);
  const autoRetriedForRef = useRef<KacunaVoiceRecoveryState | null>(null);
  const onRetryRef = useRef(onRetryNow);
  onRetryRef.current = onRetryNow;

  useEffect(() => {
    if (!state) {
      setSecondsLeft(0);
      setAutoRetryEnabled(false);
      autoRetriedForRef.current = null;
      return;
    }
    const shouldCountdown = state.reason === "rate-limit" && state.retryAfterSec > 0;
    setSecondsLeft(shouldCountdown ? state.retryAfterSec : 0);
    setAutoRetryEnabled(shouldCountdown);
    autoRetriedForRef.current = null;
  }, [state]);

  useEffect(() => {
    if (!state || !autoRetryEnabled || secondsLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [state, autoRetryEnabled, secondsLeft]);

  useEffect(() => {
    if (!state || !autoRetryEnabled || secondsLeft !== 0 || state.retryAfterSec <= 0) return;
    if (autoRetriedForRef.current === state) return;
    autoRetriedForRef.current = state;
    onRetryRef.current(state);
  }, [state, autoRetryEnabled, secondsLeft]);

  useEffect(() => {
    if (!state) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onDismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [state, onDismiss]);

  if (typeof document === "undefined") return null;

  const header = state ? getHeaderCopy(state.reason) : null;

  return createPortal(
    <AnimatePresence>
      {state && header && (
        <motion.div
          key="kacuna-voice-recovery-backdrop"
          data-kacuna-voice-recovery="true"
          data-kacuna-dialog="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
          onClick={onDismiss}
          className="fixed inset-0 z-[620] flex items-end justify-center bg-black/45 p-4 backdrop-blur-[3px] sm:items-center"
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="kacuna-voice-recovery-title"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-300/25 bg-[rgba(26,18,12,0.95)] text-amber-50 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
              <div className="min-w-0">
                <h2
                  id="kacuna-voice-recovery-title"
                  className="text-base font-semibold leading-snug tracking-[0.01em] text-amber-50 [text-wrap:balance]"
                >
                  {header.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-100/72">
                  {header.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="ფანჯრის დახურვა"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-amber-100/70 transition-colors hover:bg-amber-200/10 hover:text-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-amber-200/10 border-t border-amber-200/10">
              {/* Option 1: Keep text + retry with live countdown */}
              <div className="px-5 py-3">
                <button
                  type="button"
                  data-recovery-action="retry"
                  onClick={() => onRetryNow(state)}
                  className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-amber-200/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  <span className="flex items-center gap-3.5">
                    <RotateCcw className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-amber-50">
                        პასუხის დატოვება და ხელახლა ცდა
                      </span>
                      <span className="text-xs text-amber-100/65">
                        {autoRetryEnabled && secondsLeft > 0
                          ? `ავტომატური ცდა ${secondsLeft} წამში — ან დააჭირეთ ახლავე`
                          : "ხელახლა სცადეთ სერვერის მამაკაცის ხმის ჩართვა"}
                      </span>
                    </span>
                  </span>
                  {autoRetryEnabled && secondsLeft > 0 && (
                    <span className="shrink-0 text-xs font-medium text-amber-300 tabular-nums">
                      {secondsLeft} წმ
                    </span>
                  )}
                </button>
                {state.reason === "rate-limit" && state.retryAfterSec > 0 && (
                  <button
                    type="button"
                    onClick={() => setAutoRetryEnabled((prev) => !prev)}
                    className="mt-1 ml-9 cursor-pointer text-xs text-amber-200/65 underline-offset-4 transition-colors hover:text-amber-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                  >
                    {autoRetryEnabled ? "ავტომატური ცდის შეჩერება" : "ავტომატური ცდის ჩართვა"}
                  </button>
                )}
              </div>

              {/* Option 2: Pre-recorded local male clip */}
              <div className="px-5 py-2.5">
                <button
                  type="button"
                  data-recovery-action="local-clip"
                  onClick={() => onPlayLocalClip(state)}
                  className="flex min-h-[48px] w-full cursor-pointer items-center gap-3.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-amber-200/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  <Volume2 className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-amber-50">
                      მოკლე ჩაწერილი ხმით პასუხი
                    </span>
                    <span className="text-xs text-amber-100/65">
                      მამაკაცის ლოკალური აუდიო ლიმიტის გარეშე
                    </span>
                  </span>
                </button>
              </div>

              {/* Option 3: Open Gemini API Key Settings (BYOK) */}
              {onOpenSettings && (
                <div className="px-5 py-2.5">
                  <button
                    type="button"
                    data-recovery-action="open-settings"
                    onClick={() => {
                      onDismiss();
                      onOpenSettings();
                    }}
                    className="flex min-h-[48px] w-full cursor-pointer items-center gap-3.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-amber-200/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                  >
                    <KeyRound className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium text-amber-50">
                        საკუთარი Gemini გასაღების ჩასმა
                      </span>
                      <span className="text-xs text-amber-100/65">
                        პარამეტრების გახსნა პირადი ხმოვანი ლიმიტისთვის
                      </span>
                    </span>
                  </button>
                </div>
              )}

              {/* Option 4: Explicit consent to use any available browser voice */}
              <div className="px-5 pt-2.5 pb-4">
                <button
                  type="button"
                  data-recovery-action="browser-voice"
                  onClick={() => onUseAnyBrowserVoice(state, rememberForSession)}
                  className="flex min-h-[48px] w-full cursor-pointer items-center gap-3.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-amber-200/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  <AudioLines className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-amber-50">
                      ბრაუზერის ნებისმიერი ხმით წაკითხვა
                    </span>
                    <span className="text-xs text-amber-100/65">
                      წაიკითხავს მოწყობილობის ხელმისაწვდომი ხმით
                    </span>
                  </span>
                </button>
                <label className="mt-1 ml-9 inline-flex cursor-pointer items-center gap-2 text-xs text-amber-200/65 transition-colors hover:text-amber-100">
                  <input
                    type="checkbox"
                    checked={rememberForSession}
                    onChange={(e) => setRememberForSession(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-amber-300/40 bg-transparent accent-amber-400"
                  />
                  <span>დაიმახსოვრე ამ სესიაში</span>
                </label>
              </div>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
