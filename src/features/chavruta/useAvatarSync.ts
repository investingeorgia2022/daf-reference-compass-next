import { useEffect, useMemo, useRef } from 'react';
import type { RabbiState } from './chavrutaTypes';
import type { AvatarMode, AvatarSyncHandle } from './avatarTypes';
import { AvatarController } from './AvatarController';

export interface UseAvatarSyncOptions {
  state: RabbiState;
  isLive: boolean;
  active: boolean;
  mode?: AvatarMode | undefined;
  subscribeAudioLevel: (listener: (level: number) => void) => () => void;
  subscribeBargeIn: (listener: () => void) => () => void;
  subscribeAnalyser?: ((listener: (node: AnalyserNode | null) => void) => () => void) | undefined;
}

/**
 * React binding around the unified, zero-re-render `AvatarController`.
 * Updates `frameRef.current` (expressions + AnalyserNode visemes) in place every frame
 * so switching between 2D and lazy-loaded 3D renderers preserves continuous mouth sync,
 * breathing, gaze drift, and immediate barge-in decay.
 */
export function useAvatarSync({
  state,
  isLive,
  active,
  mode,
  subscribeAudioLevel,
  subscribeBargeIn,
  subscribeAnalyser,
}: UseAvatarSyncOptions): AvatarSyncHandle {
  const controllerRef = useRef<AvatarController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new AvatarController(mode);
  }

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !mode) return;
    controller.setMode(mode);
  }, [mode]);

  useEffect(() => {
    controllerRef.current?.setBaseState(state, {
      isLive,
      isSpeaking: state === 'speaking',
    });
  }, [state, isLive]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || typeof window === 'undefined') return;

    const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    controller.setReducedMotion(Boolean(mql?.matches));
    controller.setActive(active);

    const unsubAudio = subscribeAudioLevel((nextLevel) => {
      controller.setAudioLevel(nextLevel);
    });

    const unsubBargeIn = subscribeBargeIn(() => {
      controller.triggerBargeIn();
    });

    const unsubAnalyser = subscribeAnalyser
      ? subscribeAnalyser((node) => {
          controller.attachAnalyser(node);
        })
      : undefined;

    const handleVisibility = () => controller.handleVisibilityChange();
    const handleReducedMotion = () => controller.setReducedMotion(Boolean(mql?.matches));

    document.addEventListener('visibilitychange', handleVisibility);
    mql?.addEventListener?.('change', handleReducedMotion);

    controller.step(typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (active) {
      controller.ensureLoop();
    }

    return () => {
      unsubAudio();
      unsubBargeIn();
      unsubAnalyser?.();
      document.removeEventListener('visibilitychange', handleVisibility);
      mql?.removeEventListener?.('change', handleReducedMotion);
      controller.stopLoop();
    };
  }, [active, subscribeAudioLevel, subscribeBargeIn, subscribeAnalyser]);

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  return useMemo<AvatarSyncHandle>(() => {
    const controller = controllerRef.current!;
    return {
      frameRef: controller.frameRef,
      getSnapshot: () => controller.getSnapshot(),
      getAudioLevel: () => controller.getAudioLevel(),
      getVisemes: () => controller.getVisemes(),
      attachAnalyser: (node) => controller.attachAnalyser(node),
      getMode: () => controller.getMode(),
      setMode: (nextMode) => controller.setMode(nextMode),
      subscribe: (listener) => controller.subscribe(listener),
    };
  }, []);
}
