import type React from 'react';
import type { RabbiExpressionSnapshot } from './rabbiExpressionMachine';

export type AvatarMode = '2d' | '3d';

export const AVATAR_MODE_STORAGE_KEY = 'chavruta-avatar-mode-v1';

export interface AvatarFrame extends RabbiExpressionSnapshot {
  /** Normalized live audio RMS level (0..1). */
  audioLevel: number;
}

export interface AvatarSyncHandle {
  /** Mutated in place every animation frame for zero-re-render, zero-GC continuous sync. */
  frameRef: React.MutableRefObject<AvatarFrame>;
  getSnapshot: () => RabbiExpressionSnapshot;
  getAudioLevel: () => number;
  subscribe: (
    listener: (snapshot: RabbiExpressionSnapshot, audioLevel: number) => void
  ) => () => void;
}

export function readStoredAvatarMode(): AvatarMode {
  if (typeof window === 'undefined') return '2d';
  try {
    const raw = window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY);
    return raw === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
}

export function writeStoredAvatarMode(mode: AvatarMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(AVATAR_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}
