import React, { useEffect, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import {
  RABBI_STATES,
  type RabbiState,
} from './chavrutaTypes';
import {
  RABBI_EXPRESSION_META,
  RabbiExpressionMachine,
  rabbiStateToExpression,
  type RabbiExpressionSnapshot,
} from './rabbiExpressionMachine';
import type { AvatarFrame, AvatarSyncHandle } from './avatarTypes';

interface RabbiAvatarStageProps {
  state: RabbiState;
  audioLevel: number;
  subscribeAudioLevel?: (listener: (level: number) => void) => () => void;
  subscribeBargeIn?: ((listener: () => void) => () => void) | undefined;
  frameRef?: React.MutableRefObject<AvatarFrame> | undefined;
  avatarDriver?: AvatarSyncHandle | undefined;
  isLive: boolean;
  compact?: boolean;
  panelOpen?: boolean;
  fillHeight?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  hideExpandButton?: boolean;
  frameless?: boolean;
  onStageClick?: (() => void) | undefined;
  expandOverlay?: React.ReactNode | undefined;
}

type PortraitStage = 'webp' | 'png' | 'silhouette';

const WATCHDOG_INTERVAL_MS = 500;
const STALL_THRESHOLD_MS = 1500;
const EVENT_RECOVERY_DELAY_MS = 250;
const RETRY_DELAY_MS = 500;
const MAX_RECOVERY_ATTEMPTS = 2;

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && 'name' in err && err.name === 'AbortError');
}

function tryPlayVideo(
  el: HTMLVideoElement,
  state: RabbiState,
  loadInitiatedRef: React.MutableRefObject<Partial<Record<RabbiState, boolean>>>,
  options?: {
    isRecovery?: boolean;
    onPlaySuccess?: () => void;
    onPlayFailure?: () => void;
  }
): void {
  try {
    el.defaultMuted = true;
    el.muted = true;
    el.playsInline = true;
    // Never trigger redundant .load() calls on state changes, recovery, or when already loading/ready.
    if (
      !options?.isRecovery &&
      el.readyState === 0 &&
      el.networkState === 0 &&
      !loadInitiatedRef.current[state] &&
      typeof el.load === 'function'
    ) {
      loadInitiatedRef.current[state] = true;
      el.load();
    }
    if (el.ended) {
      el.currentTime = 0;
    }
    if (typeof el.play === 'function') {
      const maybePromise = el.play();
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise
          .then(() => {
            options?.onPlaySuccess?.();
          })
          .catch((err: unknown) => {
            if (isAbortError(err)) return;
            console.warn(`[RabbiAvatarStage] Could not autoplay ${state}.mp4:`, err);
            options?.onPlayFailure?.();
          });
      } else {
        options?.onPlaySuccess?.();
      }
    }
  } catch {
    // Ignore unsupported media APIs (e.g. jsdom)
  }
}

export const RabbiAvatarStage: React.FC<RabbiAvatarStageProps> = React.memo(({
  state,
  audioLevel,
  subscribeAudioLevel,
  subscribeBargeIn,
  frameRef,
  avatarDriver,
  isLive,
  compact = false,
  panelOpen = true,
  fillHeight = false,
  expanded = false,
  onToggleExpand,
  hideExpandButton = false,
  frameless = false,
  onStageClick,
  expandOverlay,
}) => {
  const [failedVideos, setFailedVideos] = useState<Partial<Record<RabbiState, boolean>>>({});
  const [readyVideos, setReadyVideos] = useState<Partial<Record<RabbiState, boolean>>>({});
  const [portraitStage, setPortraitStage] = useState<PortraitStage>('webp');
  const [reducedMotion, setReducedMotion] = useState(false);
  const videoRefs = useRef<Partial<Record<RabbiState, HTMLVideoElement | null>>>({});
  const audioBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const browLeftRef = useRef<HTMLSpanElement | null>(null);
  const browRightRef = useRef<HTMLSpanElement | null>(null);
  const browClusterRef = useRef<HTMLDivElement | null>(null);
  const gazeGlintRef = useRef<HTMLSpanElement | null>(null);
  const cadenceBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const microPauseDotRef = useRef<HTMLSpanElement | null>(null);
  const expressionMachineRef = useRef<RabbiExpressionMachine | null>(null);
  if (!expressionMachineRef.current) {
    expressionMachineRef.current = new RabbiExpressionMachine();
  }
  const haloRef = useRef<HTMLDivElement | null>(null);
  const liveAudioLevelRef = useRef<number>(Math.max(0, Math.min(1, audioLevel)));
  const pauseTimersRef = useRef<Partial<Record<RabbiState, number>>>({});
  const recoveryTimersRef = useRef<Partial<Record<RabbiState, number>>>({});
  const loadInitiatedRef = useRef<Partial<Record<RabbiState, boolean>>>({});
  const intentionalPauseRef = useRef<Partial<Record<RabbiState, boolean>>>({});
  const rejectCountRef = useRef<Partial<Record<RabbiState, number>>>({});
  const hardFailedRef = useRef<Partial<Record<RabbiState, boolean>>>({});
  const lastTimeRef = useRef<Partial<Record<RabbiState, number>>>({});
  const lastAdvanceAtRef = useRef<Partial<Record<RabbiState, number>>>({});
  const mountedRef = useRef(true);
  const stateRef = useRef<RabbiState>(state);
  const panelOpenRef = useRef<boolean>(panelOpen);
  const failedVideosRef = useRef<Partial<Record<RabbiState, boolean>>>(failedVideos);

  stateRef.current = state;
  panelOpenRef.current = panelOpen;
  failedVideosRef.current = failedVideos;

  const clearRecoveryTimer = (videoState: RabbiState) => {
    const timer = recoveryTimersRef.current[videoState];
    if (timer !== undefined) {
      window.clearTimeout(timer);
      delete recoveryTimersRef.current[videoState];
    }
  };

  const attemptRecoveryPlay = (
    el: HTMLVideoElement,
    videoState: RabbiState,
    options?: { nudgeLoop?: boolean }
  ) => {
    if (
      !mountedRef.current ||
      !panelOpenRef.current ||
      stateRef.current !== videoState ||
      failedVideosRef.current[videoState] ||
      hardFailedRef.current[videoState] ||
      intentionalPauseRef.current[videoState]
    ) {
      return;
    }

    // Do not attempt recovery while the tab is actually hidden or still actively buffering.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      lastAdvanceAtRef.current[videoState] = Date.now();
      return;
    }

    // Never kill a video that is still actively downloading metadata/frames.
    if (el.readyState < 2 && el.networkState === 2) {
      lastAdvanceAtRef.current[videoState] = Date.now();
      return;
    }

    // Only rewind to 0 when genuinely at/past the end — never assign el.currentTime = el.currentTime
    // (a self-seek forces a D3D11VideoDecoder flush / kPause in Chromium media internals).
    if (options?.nudgeLoop && !el.paused && el.readyState >= 2) {
      try {
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
        if (el.ended || (dur > 0 && el.currentTime >= dur - 0.05)) {
          el.currentTime = 0;
        }
      } catch {
        // Ignore seek errors on unseekable streams
      }
    }

    tryPlayVideo(el, videoState, loadInitiatedRef, {
      isRecovery: true,
      onPlaySuccess: () => {
        if (!mountedRef.current) return;
        lastAdvanceAtRef.current[videoState] = Date.now();
        lastTimeRef.current[videoState] = el.currentTime;
      },
      onPlayFailure: () => {
        if (
          !mountedRef.current ||
          !panelOpenRef.current ||
          stateRef.current !== videoState ||
          intentionalPauseRef.current[videoState]
        ) {
          return;
        }
        const nextRejects = (rejectCountRef.current[videoState] ?? 0) + 1;
        rejectCountRef.current[videoState] = nextRejects;
        if (nextRejects >= MAX_RECOVERY_ATTEMPTS) {
          setFailedVideos((prev) =>
            prev[videoState] ? prev : { ...prev, [videoState]: true }
          );
          return;
        }
        clearRecoveryTimer(videoState);
        recoveryTimersRef.current[videoState] = window.setTimeout(() => {
          delete recoveryTimersRef.current[videoState];
          const currentEl = videoRefs.current[videoState];
          if (currentEl) {
            attemptRecoveryPlay(currentEl, videoState);
          }
        }, RETRY_DELAY_MS);
      },
    });
  };

  const scheduleEventRecovery = (videoState: RabbiState) => {
    if (
      !mountedRef.current ||
      !panelOpenRef.current ||
      stateRef.current !== videoState ||
      failedVideosRef.current[videoState] ||
      intentionalPauseRef.current[videoState]
    ) {
      return;
    }
    if (recoveryTimersRef.current[videoState] !== undefined) return;
    recoveryTimersRef.current[videoState] = window.setTimeout(() => {
      delete recoveryTimersRef.current[videoState];
      const el = videoRefs.current[videoState];
      if (!el) return;
      attemptRecoveryPlay(el, videoState);
    }, EVENT_RECOVERY_DELAY_MS);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mql.matches);
    sync();
    mql.addEventListener?.('change', sync);
    return () => mql.removeEventListener?.('change', sync);
  }, []);

  const activeVideoFailed = Boolean(failedVideos[state]);

  // Explicitly start the active state's <video> and pause inactive ones only once after fade.
  // Scoped to primitive activeVideoFailed so failures on other clips never disturb the active clip.
  useEffect(() => {
    for (const videoState of RABBI_STATES) {
      const el = videoRefs.current[videoState];
      if (!el || failedVideosRef.current[videoState]) continue;

      if (panelOpen && videoState === state) {
        const existingTimer = pauseTimersRef.current[videoState];
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
          delete pauseTimersRef.current[videoState];
        }
        clearRecoveryTimer(videoState);
        intentionalPauseRef.current[videoState] = false;
        rejectCountRef.current[videoState] = 0;
        lastTimeRef.current[videoState] = el.currentTime;
        lastAdvanceAtRef.current[videoState] = Date.now();
        if (el.readyState >= 2) {
          setReadyVideos((prev) =>
            prev[videoState] ? prev : { ...prev, [videoState]: true }
          );
        }
        // Never re-invoke .play() on an already-playing, non-ended hardware-decoded video.
        if (el.paused || el.ended) {
          tryPlayVideo(el, videoState, loadInitiatedRef, {
            onPlaySuccess: () => {
              lastAdvanceAtRef.current[videoState] = Date.now();
              lastTimeRef.current[videoState] = el.currentTime;
            },
          });
        }
      } else {
        clearRecoveryTimer(videoState);
        intentionalPauseRef.current[videoState] = true;
        // Skip scheduling pause timers for videos that are already paused.
        if (el.paused || pauseTimersRef.current[videoState] !== undefined) {
          continue;
        }
        const pauseDelay = expanded ? 0 : 320;
        pauseTimersRef.current[videoState] = window.setTimeout(() => {
          delete pauseTimersRef.current[videoState];
          if (
            !mountedRef.current ||
            (panelOpenRef.current && stateRef.current === videoState) ||
            !intentionalPauseRef.current[videoState]
          ) {
            return;
          }
          const currentEl = videoRefs.current[videoState];
          if (!currentEl || currentEl.paused) return;
          try {
            if (typeof currentEl.pause === 'function') {
              currentEl.pause();
            }
          } catch {
            // Ignore unsupported media APIs (e.g. jsdom)
          }
        }, pauseDelay);
      }
    }
  }, [state, panelOpen, activeVideoFailed, expanded]);

  // Clear transient (non-onError) failure flags when the user switches back to a state
  // so a temporary autoplay rejection never locks the avatar onto the static portrait forever.
  useEffect(() => {
    if (!panelOpen || hardFailedRef.current[state]) return;
    setFailedVideos((prev) => {
      if (!prev[state]) return prev;
      const next = { ...prev };
      delete next[state];
      return next;
    });
  }, [state, panelOpen]);

  // Lightweight stall watchdog: if currentTime does not advance for ~1.5s while active, re-issue guarded play().
  useEffect(() => {
    if (!panelOpen || activeVideoFailed || typeof window === 'undefined') return;
    const intervalId = window.setInterval(() => {
      if (
        !mountedRef.current ||
        !panelOpenRef.current ||
        stateRef.current !== state ||
        failedVideosRef.current[state] ||
        hardFailedRef.current[state] ||
        intentionalPauseRef.current[state] ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden')
      ) {
        return;
      }
      const el = videoRefs.current[state];
      if (!el) return;
      const now = Date.now();
      const prevTime = lastTimeRef.current[state];
      if (prevTime === undefined || el.currentTime !== prevTime) {
        lastTimeRef.current[state] = el.currentTime;
        lastAdvanceAtRef.current[state] = now;
        rejectCountRef.current[state] = 0;
        return;
      }
      const lastAdvance = lastAdvanceAtRef.current[state] ?? now;
      if (now - lastAdvance >= STALL_THRESHOLD_MS) {
        lastAdvanceAtRef.current[state] = now;
        attemptRecoveryPlay(el, state, { nudgeLoop: true });
      }
    }, WATCHDOG_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, panelOpen, activeVideoFailed]);

  useEffect(() => {
    mountedRef.current = true;
    const timers = pauseTimersRef.current;
    const recoveryTimers = recoveryTimersRef.current;
    const intentional = intentionalPauseRef.current;
    return () => {
      mountedRef.current = false;
      for (const s of RABBI_STATES) {
        intentional[s] = true;
      }
      for (const timer of Object.values(timers)) {
        if (timer !== undefined) {
          window.clearTimeout(timer);
        }
      }
      for (const timer of Object.values(recoveryTimers)) {
        if (timer !== undefined) {
          window.clearTimeout(timer);
        }
      }
    };
  }, []);

  const expression = rabbiStateToExpression(state);
  const meta = RABBI_EXPRESSION_META[expression];
  const clampedLevel = Math.max(0, Math.min(1, audioLevel));
  const hasActiveVideo = !failedVideos[state];
  const isVideoPlaying = panelOpen && hasActiveVideo && Boolean(readyVideos[state]);
  const haloScale = reducedMotion || isVideoPlaying ? 1 : 1 + clampedLevel * 0.14;
  const haloOpacity = isLive ? 0.35 + clampedLevel * 0.55 : 0.2;

  // Keep the decoupled expression state machine synced with session posture transitions.
  useEffect(() => {
    expressionMachineRef.current?.setBaseState(state, {
      isLive,
      isSpeaking: state === 'speaking',
    });
  }, [state, isLive]);

  // Drive ONLY the sibling audio meter bars, ambient halo & expression micro-overlays via refs/rAF —
  // NEVER apply scale/translate/transform to <video>, <img>, or the stage wrapper.
  useEffect(() => {
    const weights = [0.45, 0.9, 0.6];
    const cadenceWeights = [0.5, 0.85, 1.0, 0.8, 0.45];
    let audioRafId: number | null = null;
    let exprRafId: number | null = null;
    let active = true;

    const paintLevel = () => {
      audioRafId = null;
      const lvl = liveAudioLevelRef.current;
      expressionMachineRef.current?.setAudioLevel(lvl);
      for (let idx = 0; idx < weights.length; idx += 1) {
        const bar = audioBarRefs.current[idx];
        if (!bar) continue;
        const scaleY = Math.max(0.22, Math.min(1, 0.18 + lvl * (weights[idx] ?? 0.5)));
        bar.style.transform = `scaleY(${scaleY.toFixed(3)})`;
      }
      if (!isVideoPlaying && !reducedMotion) {
        const halo = haloRef.current;
        if (halo) {
          halo.style.transform = `translate(-50%, -50%) scale(${(1 + lvl * 0.14).toFixed(3)})`;
          halo.style.opacity = (isLive ? 0.35 + lvl * 0.55 : 0.2).toFixed(3);
        }
      }
    };

    const applyExpressionSnapshot = (snap: RabbiExpressionSnapshot) => {
      const cluster = browClusterRef.current;
      if (cluster) {
        const breathY = (snap.breath * 1.4).toFixed(2);
        const tiltDeg = (snap.headTilt * 1.8).toFixed(2);
        cluster.style.transform = `translate3d(0, ${breathY}px, 0) rotate(${tiltDeg}deg)`;
      }

      const leftBrow = browLeftRef.current;
      const rightBrow = browRightRef.current;
      if (leftBrow && rightBrow) {
        const liftPx = (-snap.browLift * 3.5).toFixed(2);
        const leftRot = (snap.browTilt * 11).toFixed(2);
        const rightRot = (-snap.browTilt * 11).toFixed(2);
        leftBrow.style.transform = `translate3d(0, ${liftPx}px, 0) rotate(${leftRot}deg)`;
        rightBrow.style.transform = `translate3d(0, ${liftPx}px, 0) rotate(${rightRot}deg)`;
        const browOpacity = (0.35 + Math.min(0.55, Math.abs(snap.browLift) * 0.38 + snap.gestureEnergy * 0.25)).toFixed(2);
        leftBrow.style.opacity = browOpacity;
        rightBrow.style.opacity = browOpacity;
      }

      const glint = gazeGlintRef.current;
      if (glint) {
        const gx = (snap.gazeX * 18).toFixed(2);
        const gy = (-snap.gazeY * 6).toFixed(2);
        glint.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
        glint.style.opacity = (isLive ? 0.55 + snap.gestureEnergy * 0.35 : 0.22).toFixed(2);
      }

      const visemes = (snap as Partial<AvatarFrame>).visemes;
      for (let i = 0; i < cadenceWeights.length; i += 1) {
        const seg = cadenceBarRefs.current[i];
        if (!seg) continue;
        const w = cadenceWeights[i] ?? 0.6;
        let energy = i === 0 || i === 4 ? snap.gestureEnergy : snap.mouthEnergy;
        if (visemes && !visemes.closed) {
          if (i === 0) energy = Math.max(energy * 0.5, visemes.roundO);
          else if (i === 1) energy = Math.max(energy * 0.5, visemes.openA);
          else if (i === 2) energy = Math.max(energy * 0.5, visemes.jaw);
          else if (i === 3) energy = Math.max(energy * 0.5, visemes.spreadE);
          else energy = Math.max(energy * 0.5, visemes.fricative);
        }
        const scaleX = Math.max(0.18, Math.min(1, 0.18 + energy * w * (snap.microPause ? 0.35 : 0.85)));
        seg.style.transform = `scaleX(${scaleX.toFixed(3)})`;
      }

      const pauseDot = microPauseDotRef.current;
      if (pauseDot) {
        pauseDot.style.opacity = snap.microPause ? '1' : '0';
      }
    };

    const paintExpression = (nowMs: number) => {
      const machine = expressionMachineRef.current;
      if (!machine) return;
      applyExpressionSnapshot(machine.step(nowMs));
    };

    const activeFrameRef = frameRef ?? avatarDriver?.frameRef;
    if (avatarDriver) {
      const unsubDriver = avatarDriver.subscribe((snap, lvl) => {
        const frame = activeFrameRef?.current ?? snap;
        liveAudioLevelRef.current = activeFrameRef?.current?.audioLevel ?? lvl;
        paintLevel();
        if (!reducedMotion) {
          applyExpressionSnapshot(frame);
        }
      });
      return () => {
        active = false;
        unsubDriver();
        if (audioRafId !== null && typeof window !== 'undefined') {
          window.cancelAnimationFrame(audioRafId);
        }
      };
    }

    const tickExpression = (ts: number) => {
      exprRafId = null;
      if (!active || !panelOpen || reducedMotion) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      paintExpression(ts);
      if (isLive) {
        exprRafId = window.requestAnimationFrame(tickExpression);
      }
    };

    if (!subscribeAudioLevel) {
      liveAudioLevelRef.current = clampedLevel;
      paintLevel();
    }

    const unsubscribe = subscribeAudioLevel
      ? subscribeAudioLevel((nextLevel) => {
          liveAudioLevelRef.current = Math.max(0, Math.min(1, nextLevel));
          expressionMachineRef.current?.setAudioLevel(liveAudioLevelRef.current);
          if (audioRafId !== null || typeof window === 'undefined') return;
          audioRafId = window.requestAnimationFrame(paintLevel);
        })
      : undefined;

    const unsubscribeBargeIn = subscribeBargeIn
      ? subscribeBargeIn(() => {
          liveAudioLevelRef.current = 0;
          expressionMachineRef.current?.triggerBargeInDecay(
            typeof performance !== 'undefined' ? performance.now() : Date.now()
          );
          if (audioRafId === null && typeof window !== 'undefined') {
            audioRafId = window.requestAnimationFrame(paintLevel);
          }
        })
      : undefined;

    if (typeof window !== 'undefined' && panelOpen && !reducedMotion) {
      paintExpression(typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (isLive) {
        exprRafId = window.requestAnimationFrame(tickExpression);
      }
    }

    const handleVisibility = () => {
      if (!active || !panelOpen || reducedMotion || !isLive) return;
      if (document.visibilityState === 'visible' && exprRafId === null) {
        exprRafId = window.requestAnimationFrame(tickExpression);
      } else if (document.visibilityState === 'hidden' && exprRafId !== null) {
        window.cancelAnimationFrame(exprRafId);
        exprRafId = null;
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      active = false;
      unsubscribe?.();
      unsubscribeBargeIn?.();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (audioRafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(audioRafId);
      }
      if (exprRafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(exprRafId);
      }
    };
  }, [avatarDriver, frameRef, subscribeAudioLevel, subscribeBargeIn, clampedLevel, isLive, isVideoPlaying, reducedMotion, panelOpen, state]);

  const mediaFitClass =
    fillHeight || expanded
      ? 'object-contain object-center'
      : 'object-cover object-[50%_20%]';

  const sizeClass = expanded
    ? 'h-full w-full min-h-0 flex-1 rounded-none border-0 shadow-none'
    : frameless
      ? 'h-full w-full min-h-0 flex-1 rounded-none border-0 shadow-none'
      : fillHeight
        ? 'h-full w-full min-h-0 flex-1 rounded-xl border border-amber-300/25 shadow-md'
        : compact
          ? 'aspect-[16/9] max-h-[190px] md:aspect-square md:max-h-none shrink-0 rounded-2xl border border-amber-300/25 shadow-[0_8px_20px_rgba(0,0,0,0.4)]'
          : 'aspect-square shrink-0 rounded-2xl border border-amber-300/25 shadow-md';

  return (
    <div
      data-testid="rabbi-avatar-stage"
      data-avatar-mode="2d"
      data-rabbi-state={state}
      data-rabbi-expression={expression}
      data-video-playing={isVideoPlaying ? 'true' : 'false'}
      data-stage-expanded={expanded ? 'true' : 'false'}
      style={{
        transform: 'translate3d(0, 0, 0)',
        willChange: 'transform',
        contain: 'layout style paint',
        isolation: 'isolate',
      }}
      onClick={onStageClick}
      className={`relative flex flex-col overflow-hidden bg-[#060a14] ${sizeClass}`}
    >
      {/* Dedicated spotless portrait/video viewport (status capsule sits below, never over the rabbi) */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#060a14]">
      {/* Ambient midnight study backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgba(218,175,85,0.12)_0%,rgba(8,14,26,0.96)_62%,rgba(4,7,14,1)_100%)]"
      />

      {/* Audio-reactive amber/gold halo ring — sibling behind portrait, omitted while video plays */}
      {!isVideoPlaying && (
        <div
          ref={haloRef}
          data-testid="rabbi-halo-ring"
          aria-hidden="true"
          style={{
            transform: `translate(-50%, -50%) scale(${haloScale.toFixed(3)})`,
            opacity: haloOpacity,
            boxShadow: `0 0 36px 8px ${meta.ringColor}`,
          }}
          className="pointer-events-none absolute left-1/2 top-1/2 h-[156px] w-[156px] sm:h-[188px] sm:w-[188px] rounded-full border border-amber-200/35"
        />
      )}

      {/* Static portrait fallback (webp -> png -> gold-framed silhouette) — never scales with audio */}
      <div
        data-testid="rabbi-portrait-layer"
        style={{
          transform: 'translate3d(0, 0, 0)',
        }}
        className="absolute inset-0 flex items-center justify-center"
      >
        {portraitStage === 'webp' && (
          <img
            src="/assets/rabbi/portrait.webp"
            alt="Rabbi Avraham portrait"
            decoding="async"
            className={`h-full w-full ${mediaFitClass}`}
            onError={() => setPortraitStage('png')}
          />
        )}
        {portraitStage === 'png' && (
          <img
            src="/assets/rabbi/portrait.png"
            alt="Rabbi Avraham portrait"
            decoding="async"
            className={`h-full w-full ${mediaFitClass}`}
            onError={() => setPortraitStage('silhouette')}
          />
        )}
        {portraitStage === 'silhouette' && (
          <div
            data-testid="rabbi-silhouette-fallback"
            className="flex flex-col items-center justify-center px-4 text-center"
          >
            <div
              className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-amber-300/50 bg-[radial-gradient(circle_at_50%_35%,rgba(235,196,114,0.22),rgba(14,17,26,0.95))] shadow-[0_0_24px_rgba(212,164,74,0.25)]"
            >
              <svg
                viewBox="0 0 96 96"
                className="h-20 w-20 sm:h-24 sm:w-24 text-amber-200/85"
                fill="none"
                aria-hidden="true"
              >
                {/* Kippah & head */}
                <path
                  d="M32 30c0-9 7.2-15 16-15s16 6 16 15"
                  fill="rgba(212,164,74,0.28)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <ellipse
                  cx="48"
                  cy="38"
                  rx="12.5"
                  ry="14.5"
                  fill="rgba(24,29,43,0.92)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                {/* Classic round scholarly beard */}
                <path
                  d="M35.5 41c0 10 5.5 18 12.5 18s12.5-8 12.5-18c-3.5 3.2-7.6 4.8-12.5 4.8S39 44.2 35.5 41Z"
                  fill="rgba(226,204,158,0.22)"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                {/* Tallit / coat shoulders */}
                <path
                  d="M18 82c2-16 14-24 30-24s28 8 30 24"
                  fill="rgba(24,29,43,0.92)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                {/* Open Gemara silhouette below */}
                <path
                  d="M30 74c6-2.5 12-2.5 18 1 6-3.5 12-3.5 18-1v11c-6-2.5-12-2.5-18 1-6-3.5-12-3.5-18-1V74Z"
                  fill="rgba(212,164,74,0.18)"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <line
                  x1="48"
                  y1="75"
                  x2="48"
                  y2="86"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
              </svg>
            </div>
            <div className="mt-2 font-serif text-sm font-semibold tracking-wide text-amber-100/90">
              ר׳ אברהם • Rabbi Avraham
            </div>
          </div>
        )}
      </div>

      {/* Dedicated isolated compositor layer for the 5 persistent muted looping videos */}
      <div
        data-testid="rabbi-video-layer"
        style={{
          contain: 'layout style paint',
          isolation: 'isolate',
          transform: 'translate3d(0, 0, 0)',
          backfaceVisibility: 'hidden',
        }}
        className="pointer-events-none absolute inset-0"
      >
        {RABBI_STATES.map((videoState) => {
          const isActive = videoState === state;
          const isFailed = Boolean(failedVideos[videoState]);
          if (isFailed) return null;
          return (
            <video
              key={videoState}
              ref={(el) => {
                videoRefs.current[videoState] = el;
              }}
              data-video-state={videoState}
              src={`/assets/rabbi/${videoState}.mp4`}
              muted
              loop
              playsInline
              disablePictureInPicture
              autoPlay={panelOpen && isActive}
              preload={!panelOpen ? 'none' : expanded && !isActive ? 'metadata' : 'auto'}
              poster={portraitStage === 'webp' ? '/assets/rabbi/portrait.webp' : undefined}
              style={{
                transform: 'translate3d(0, 0, 0)',
                willChange: isActive ? 'transform' : 'auto',
                backfaceVisibility: 'hidden',
              }}
              onLoadedData={(e) => {
                loadInitiatedRef.current[videoState] = true;
                setReadyVideos((prev) =>
                  prev[videoState] ? prev : { ...prev, [videoState]: true }
                );
                if (
                  panelOpen &&
                  isActive &&
                  !intentionalPauseRef.current[videoState] &&
                  e.currentTarget.paused
                ) {
                  tryPlayVideo(e.currentTarget, videoState, loadInitiatedRef);
                }
              }}
              onCanPlay={(e) => {
                loadInitiatedRef.current[videoState] = true;
                setReadyVideos((prev) =>
                  prev[videoState] ? prev : { ...prev, [videoState]: true }
                );
                if (
                  panelOpen &&
                  isActive &&
                  !intentionalPauseRef.current[videoState] &&
                  e.currentTarget.paused
                ) {
                  tryPlayVideo(e.currentTarget, videoState, loadInitiatedRef);
                }
              }}
              onPlaying={(e) => {
                loadInitiatedRef.current[videoState] = true;
                clearRecoveryTimer(videoState);
                rejectCountRef.current[videoState] = 0;
                lastTimeRef.current[videoState] = e.currentTarget.currentTime;
                lastAdvanceAtRef.current[videoState] = Date.now();
                setReadyVideos((prev) =>
                  prev[videoState] ? prev : { ...prev, [videoState]: true }
                );
              }}
              onTimeUpdate={(e) => {
                const nextTime = e.currentTarget.currentTime;
                if (lastTimeRef.current[videoState] !== nextTime) {
                  lastTimeRef.current[videoState] = nextTime;
                  lastAdvanceAtRef.current[videoState] = Date.now();
                  rejectCountRef.current[videoState] = 0;
                }
              }}
              onStalled={() => scheduleEventRecovery(videoState)}
              onWaiting={() => scheduleEventRecovery(videoState)}
              onSuspend={(e) => {
                // In Chrome/Safari, suspend fires normally once a short looping MP4 finishes buffering.
                // Only attempt recovery if the active video actually paused unexpectedly.
                if (
                  panelOpen &&
                  isActive &&
                  !intentionalPauseRef.current[videoState] &&
                  e.currentTarget.paused &&
                  !e.currentTarget.ended
                ) {
                  scheduleEventRecovery(videoState);
                }
              }}
              onPause={(e) => {
                if (
                  panelOpen &&
                  isActive &&
                  !intentionalPauseRef.current[videoState] &&
                  !e.currentTarget.ended
                ) {
                  scheduleEventRecovery(videoState);
                }
              }}
              onError={(e) => {
                clearRecoveryTimer(videoState);
                hardFailedRef.current[videoState] = true;
                console.warn(
                  `[RabbiAvatarStage] Failed to load /assets/rabbi/${videoState}.mp4`,
                  e.currentTarget.error
                );
                setFailedVideos((prev) =>
                  prev[videoState] ? prev : { ...prev, [videoState]: true }
                );
              }}
              className={`pointer-events-none absolute inset-0 h-full w-full ${mediaFitClass} transition-opacity duration-200 ${
                isActive && hasActiveVideo && readyVideos[videoState]
                  ? 'opacity-100'
                  : 'opacity-0'
              }`}
            />
          );
        })}
      </div>

      {/* Top-right Expand stage button (normal mode, omitted when rail hosts expand control) */}
      {onToggleExpand && !expanded && !hideExpandButton && (
        <button
          type="button"
          data-testid="chavruta-expand-stage-btn"
          aria-label="Expand stage"
          title="Expand rabbi stage"
          onClick={onToggleExpand}
          className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/30 bg-[#0A0E18]/80 text-amber-100 hover:bg-[#141A2B] hover:border-amber-300/60 transition-colors cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Optional floating overlay in Expand mode (no backdrop-blur for smooth video playback) */}
      {expanded && expandOverlay}

      {/* Compositor-isolated expressive brow/gaze/cadence micro-cue overlay (kept ultra-subtle so portrait stays spotless) */}
      <div
        data-testid="rabbi-expression-overlay"
        aria-hidden="true"
        style={{
          contain: 'layout style paint',
          isolation: 'isolate',
          transform: 'translate3d(0, 0, 0)',
        }}
        className={`pointer-events-none absolute inset-x-0 top-1.5 bottom-2 z-[5] flex flex-col items-center justify-between transition-opacity duration-300 ${
          isLive || state !== 'listening' ? 'opacity-45' : 'opacity-0'
        }`}
      >
        <div
          ref={browClusterRef}
          data-testid="rabbi-brow-cluster"
          style={{ transform: 'translate3d(0, 0, 0) rotate(0deg)' }}
          className="flex items-center gap-3"
        >
          <span
            ref={browLeftRef}
            data-testid="rabbi-brow-left"
            style={{
              backgroundColor: meta.browColor,
              transform: 'translate3d(0, 0, 0) rotate(0deg)',
            }}
            className="h-[2px] w-5 rounded-full transition-colors duration-300"
          />
          <span
            ref={gazeGlintRef}
            data-testid="rabbi-gaze-glint"
            style={{
              backgroundColor: meta.browColor,
              boxShadow: `0 0 8px 1px ${meta.ringColor}`,
              transform: 'translate3d(0, 0, 0)',
            }}
            className="h-1.5 w-1.5 rounded-full transition-colors duration-300"
          />
          <span
            ref={browRightRef}
            data-testid="rabbi-brow-right"
            style={{
              backgroundColor: meta.browColor,
              transform: 'translate3d(0, 0, 0) rotate(0deg)',
            }}
            className="h-[2px] w-5 rounded-full transition-colors duration-300"
          />
        </div>
        <div className="flex items-center gap-2 self-end pr-3">
          <span
            ref={microPauseDotRef}
            data-testid="rabbi-micro-pause-dot"
            style={{ opacity: 0 }}
            className="h-1 w-1 rounded-full bg-amber-100/80 transition-opacity duration-200 shrink-0"
          />
          <div
            data-testid="rabbi-mouth-cadence"
            className="hidden sm:flex items-center gap-0.5"
          >
            {[0, 1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                ref={(el) => {
                  cadenceBarRefs.current[idx] = el;
                }}
                style={{
                  backgroundColor: meta.browColor,
                  transform: 'scaleX(0.22)',
                }}
                className="h-[2px] w-2 origin-center rounded-full opacity-75 transition-colors duration-300"
              />
            ))}
          </div>
        </div>
      </div>
      </div>

      {/* Sculpted dark navy footer band below portrait with recessed golden-rimmed status capsule */}
      <div
        data-testid="rabbi-audio-overlay"
        style={{
          contain: 'layout style paint',
          isolation: 'isolate',
          transform: 'translate3d(0, 0, 0)',
        }}
        className="pointer-events-none shrink-0 w-full bg-[#060a14] px-2.5 pb-2.5 pt-2"
      >
        <div className="chavruta-status-capsule flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                isLive
                  ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.95)]'
                  : 'bg-[#f6b83e] shadow-[0_0_12px_rgba(246,184,62,0.95)]'
              }`}
            />
            <span className={`text-[15px] font-semibold tracking-wide truncate ${meta.accentClass}`}>
              {meta.label}
            </span>
            <span className="h-4 w-px bg-amber-100/30 shrink-0" aria-hidden="true" />
            <span dir="rtl" className="text-[13.5px] text-[#f0e9da] font-sans shrink-0">
              {meta.labelHe}
            </span>
          </div>
          {/* Three glowing golden dots (DOM ref transform scaleY — zero React re-renders) */}
          <div className="flex items-center gap-1.5 h-3.5 shrink-0" aria-hidden="true">
            {[0.45, 0.9, 0.6].map((weight, idx) => {
              const scaleY = Math.max(0.6, Math.min(1.15, 0.78 + clampedLevel * weight * 0.37));
              return (
                <span
                  key={idx}
                  ref={(el) => {
                    audioBarRefs.current[idx] = el;
                  }}
                  style={{ transform: `scaleY(${scaleY.toFixed(3)})` }}
                  className="h-1.5 w-1.5 origin-center rounded-full bg-[#f7cb6a] shadow-[0_0_8px_rgba(247,203,106,0.9)]"
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

RabbiAvatarStage.displayName = 'RabbiAvatarStage';
