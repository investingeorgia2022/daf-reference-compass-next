import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  DEFAULT_CHARACTER_ASSETS,
  type AssistantCharacterState,
  type CharacterAssetMap,
} from "./types";

export interface RabbiCharacterStageProps {
  state: AssistantCharacterState;
  assets?: Partial<CharacterAssetMap> | undefined;
  thinkingProviderHint?: string | undefined;
  className?: string | undefined;
}

const STATE_LABEL: Record<AssistantCharacterState, string> = {
  idle: "Ready",
  emerging: "Emerging…",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "Speaking…",
  returning: "Returning…",
};

const WAVE_BAR_HEIGHTS = [10, 20, 14, 24, 16, 12];

export const RabbiCharacterStage: React.FC<RabbiCharacterStageProps> = ({
  state,
  assets,
  thinkingProviderHint,
  className = "",
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [failedSrcs, setFailedSrcs] = useState<Set<string>>(() => new Set());
  const [playNonce, setPlayNonce] = useState(0);

  const mergedAssets: CharacterAssetMap = {
    ...DEFAULT_CHARACTER_ASSETS,
    ...(assets ?? {}),
  };

  // Bump sequence key on one-shot emerging/returning transitions so animated GIFs/WebPs restart at frame 0.
  useEffect(() => {
    if (state === "emerging" || state === "returning") {
      setPlayNonce((n) => n + 1);
    }
  }, [state]);

  const rawSrc = mergedAssets[state];
  const resolvedSrc = failedSrcs.has(rawSrc) ? mergedAssets.idle : rawSrc;
  const isOneShot = state === "emerging" || state === "returning";
  const imgKey = isOneShot ? `${state}-${playNonce}-${resolvedSrc}` : `${state}-${resolvedSrc}`;

  const statusText =
    state === "thinking" && thinkingProviderHint
      ? `Thinking… ${thinkingProviderHint}`
      : STATE_LABEL[state];

  return (
    <div
      data-testid="rabbi-character-stage"
      data-character-state={state}
      className={`relative flex flex-col items-center justify-center select-none ${className}`}
    >
      {/* Visual container with bottle aura & state rings */}
      <div className="relative flex h-60 w-56 items-end justify-center sm:h-72 sm:w-64">
        {/* Soft sanctuary radial glow behind character */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-4 bottom-8 top-4 rounded-full transition-opacity duration-500 ${
            state === "speaking"
              ? "opacity-100"
              : state === "listening"
                ? "opacity-90"
                : state === "thinking"
                  ? "opacity-75"
                  : "opacity-45"
          }`}
          style={{
            background:
              "radial-gradient(circle at 50% 48%, rgba(217,168,78,0.28) 0%, rgba(180,122,42,0.10) 42%, rgba(11,18,32,0) 74%)",
          }}
        />

        {/* Listening pulsing concentric ring */}
        {state === "listening" && (
          <>
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 bottom-12 top-6 rounded-full border border-amber-300/45"
              animate={
                prefersReducedMotion
                  ? { opacity: 0.55 }
                  : { scale: [0.92, 1.12, 0.92], opacity: [0.55, 0.12, 0.55] }
              }
              transition={{ duration: 2.0, repeat: Infinity, ease: "easeInOut" }}
            />
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-12 bottom-16 top-10 rounded-full border border-amber-200/35"
              animate={
                prefersReducedMotion
                  ? { opacity: 0.45 }
                  : { scale: [0.95, 1.08, 0.95], opacity: [0.45, 0.18, 0.45] }
              }
              transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut", delay: 0.2 }}
            />
          </>
        )}

        {/* Speaking subtle golden halo pulse */}
        {state === "speaking" && !prefersReducedMotion && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 bottom-14 top-8 rounded-full border border-amber-300/40"
            animate={{ scale: [0.97, 1.06, 0.97], opacity: [0.42, 0.18, 0.42] }}
            transition={{ duration: 1.15, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        {/* Thinking slow rotating dashed ring */}
        {state === "thinking" && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-9 bottom-12 top-6 rounded-full border border-dashed border-amber-300/40"
            animate={prefersReducedMotion ? { opacity: 0.45 } : { rotate: 360 }}
            transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
          />
        )}

        {/* Animated character asset (smooth crossfade between configurable states) */}
        <div className="relative z-10 flex h-56 w-48 items-end justify-center sm:h-64 sm:w-56">
          <AnimatePresence mode="wait">
            <motion.img
              key={imgKey}
              src={resolvedSrc}
              alt={`Smart Rabbi mascot (${state})`}
              draggable={false}
              onError={() => {
                if (resolvedSrc !== mergedAssets.idle) {
                  setFailedSrcs((prev) => {
                    const next = new Set(prev);
                    next.add(resolvedSrc);
                    return next;
                  });
                }
              }}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : state === "emerging"
                    ? { opacity: 0, y: 18, scale: 0.9 }
                    : state === "returning"
                      ? { opacity: 1, y: 0, scale: 1 }
                      : { opacity: 0, scale: 0.97 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : state === "returning"
                    ? { opacity: 0.35, y: 20, scale: 0.82 }
                    : state === "idle"
                      ? { opacity: 1, y: [0, -5, 0], scale: 1 }
                      : { opacity: 1, y: 0, scale: 1 }
              }
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              transition={
                state === "idle" && !prefersReducedMotion
                  ? {
                      opacity: { duration: 0.25 },
                      scale: { duration: 0.25 },
                      y: { duration: 4.2, repeat: Infinity, ease: "easeInOut" },
                    }
                  : state === "returning"
                    ? { duration: 0.75, ease: [0.4, 0, 0.2, 1] }
                    : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }
              }
              className="max-h-full max-w-full object-contain object-bottom drop-shadow-[0_14px_28px_rgba(0,0,0,0.55)]"
            />
          </AnimatePresence>
        </div>

        {/* Subtle brass/gold bottle pedestal silhouette beneath the mascot */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 z-0 flex flex-col items-center"
        >
          <div className="h-2.5 w-14 rounded-t-full border-t border-amber-300/45 bg-gradient-to-b from-amber-300/35 to-amber-700/25 shadow-[0_0_24px_rgba(217,168,78,0.28)]" />
          <div className="h-1.5 w-28 rounded-full bg-gradient-to-r from-transparent via-amber-400/35 to-transparent blur-[1px]" />
        </div>
      </div>

      {/* Audio waveform indicator while listening or speaking */}
      {(state === "listening" || state === "speaking") && (
        <div
          aria-hidden="true"
          data-testid="voice-waveform"
          className="mt-2 flex h-7 items-center justify-center gap-1"
        >
          {WAVE_BAR_HEIGHTS.map((peak, idx) => (
            <motion.span
              key={idx}
              className={`w-1 rounded-full ${
                state === "listening" ? "bg-amber-300" : "bg-amber-200/85"
              }`}
              initial={{ height: 6 }}
              animate={
                prefersReducedMotion
                  ? { height: Math.round(peak * 0.6) }
                  : { height: [6, peak, 8, Math.round(peak * 0.72), 6] }
              }
              transition={{
                duration: state === "listening" ? 0.95 : 0.75,
                repeat: Infinity,
                ease: "easeInOut",
                delay: idx * 0.08,
              }}
            />
          ))}
        </div>
      )}

      {/* Quiet typographic status text (unboxed, high contrast) */}
      <p
        role="status"
        aria-live="polite"
        data-testid="character-state-label"
        className="mt-2 text-xs font-medium tracking-[0.02em] text-amber-200/85"
      >
        {statusText}
      </p>
    </div>
  );
};
