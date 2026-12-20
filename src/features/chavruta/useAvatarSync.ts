import { useEffect, useMemo, useRef } from 'react';
import type { RabbiState } from './chavrutaTypes';
import {
  RabbiExpressionMachine,
  type RabbiExpressionSnapshot,
} from './rabbiExpressionMachine';
import type { AvatarFrame, AvatarSyncHandle } from './avatarTypes';

export interface UseAvatarSyncOptions {
  state: RabbiState;
  isLive: boolean;
  active: boolean;
  subscribeAudioLevel: (listener: (level: number) => void) => () => void;
  subscribeBargeIn: (listener: () => void) => () => void;
}

function writeFrame(
  target: AvatarFrame,
  snap: RabbiExpressionSnapshot,
  audioLevel: number
): void {
  target.expression = snap.expression;
  target.browLift = snap.browLift;
  target.browTilt = snap.browTilt;
  target.gazeX = snap.gazeX;
  target.gazeY = snap.gazeY;
  target.headTilt = snap.headTilt;
  target.breath = snap.breath;
  target.mouthEnergy = snap.mouthEnergy;
  target.gestureEnergy = snap.gestureEnergy;
  target.microPause = snap.microPause;
  target.audioLevel = audioLevel;
}

/**
 * Shared requestAnimationFrame + Web Audio RMS/envelope sync driver.
 * Updates `frameRef.current` in place every frame (zero React re-renders per frame)
 * so switching between 2D and lazy-loaded 3D renderers preserves continuous mouth sync,
 * breathing, gaze drift, and immediate barge-in decay.
 */
export function useAvatarSync({
  state,
  isLive,
  active,
  subscribeAudioLevel,
  subscribeBargeIn,
}: UseAvatarSyncOptions): AvatarSyncHandle {
  const machineRef = useRef<RabbiExpressionMachine | null>(null);
  if (!machineRef.current) {
    machineRef.current = new RabbiExpressionMachine();
  }
  const initialSnap = machineRef.current.step(
    typeof performance !== 'undefined' ? performance.now() : 0
  );
  const frameRef = useRef<AvatarFrame>({
    ...initialSnap,
    audioLevel: 0,
  });
  const audioLevelRef = useRef(0);
  const listenersRef = useRef<
    Set<(snapshot: RabbiExpressionSnapshot, audioLevel: number) => void>
  >(new Set());

  useEffect(() => {
    machineRef.current?.setBaseState(state, {
      isLive,
      isSpeaking: state === 'speaking',
    });
  }, [state, isLive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const machine = machineRef.current;
    if (!machine) return;

    let rafId: number | null = null;
    let alive = true;
    const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = Boolean(mql?.matches);

    const notify = () => {
      const frame = frameRef.current;
      const lvl = audioLevelRef.current;
      for (const listener of listenersRef.current) {
        try {
          listener(frame, lvl);
        } catch {
          // Never allow renderer errors to interrupt the shared driver or Live audio/WS.
        }
      }
    };

    const stepAndNotify = (nowMs: number) => {
      const snap = machine.step(nowMs);
      writeFrame(frameRef.current, snap, audioLevelRef.current);
      notify();
    };

    const tick = (ts: number) => {
      rafId = null;
      if (!alive || !active || reducedMotion) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      stepAndNotify(ts);
      rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (!alive || !active || reducedMotion || rafId !== null) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      rafId = window.requestAnimationFrame(tick);
    };

    const unsubAudio = subscribeAudioLevel((nextLevel) => {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(nextLevel) ? nextLevel : 0));
      audioLevelRef.current = clamped;
      frameRef.current.audioLevel = clamped;
      machine.setAudioLevel(clamped);
      if (reducedMotion) {
        stepAndNotify(typeof performance !== 'undefined' ? performance.now() : Date.now());
      } else {
        ensureLoop();
      }
    });

    const unsubBargeIn = subscribeBargeIn(() => {
      audioLevelRef.current = 0;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      machine.triggerBargeInDecay(now);
      stepAndNotify(now);
      ensureLoop();
    });

    const handleVisibility = () => {
      if (!alive) return;
      if (document.visibilityState === 'hidden' && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (document.visibilityState === 'visible') {
        ensureLoop();
      }
    };

    const handleReducedMotion = () => {
      reducedMotion = Boolean(mql?.matches);
      if (reducedMotion && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
        stepAndNotify(typeof performance !== 'undefined' ? performance.now() : Date.now());
      } else {
        ensureLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    mql?.addEventListener?.('change', handleReducedMotion);

    stepAndNotify(typeof performance !== 'undefined' ? performance.now() : Date.now());
    ensureLoop();

    return () => {
      alive = false;
      unsubAudio();
      unsubBargeIn();
      document.removeEventListener('visibilitychange', handleVisibility);
      mql?.removeEventListener?.('change', handleReducedMotion);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, [active, subscribeAudioLevel, subscribeBargeIn]);

  return useMemo<AvatarSyncHandle>(
    () => ({
      frameRef,
      getSnapshot: () => frameRef.current,
      getAudioLevel: () => audioLevelRef.current,
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        try {
          listener(frameRef.current, audioLevelRef.current);
        } catch {
          // Ignore initial listener error
        }
        return () => {
          listenersRef.current.delete(listener);
        };
      },
    }),
    []
  );
}
