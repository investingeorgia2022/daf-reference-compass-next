import type React from "react";
import type { RabbiExpressionSnapshot } from "./rabbiExpressionMachine";

export type AvatarMode = "2d" | "3d" | "kacuna";

export const AVATAR_MODE_STORAGE_KEY = "chavruta-avatar-mode-v1";

export interface AvatarVisemes {
  /** Combined jaw opening (0..1). */
  jaw: number;
  /** Open low-mid vowel weight ("ah", 300-900 Hz) (0..1). */
  openA: number;
  /** Rounded low vowel weight ("oh/oo", 150-450 Hz) (0..1). */
  roundO: number;
  /** Spread mid-high vowel weight ("ee/eh", 1.4-3.2 kHz) (0..1). */
  spreadE: number;
  /** High-frequency fricative/sibilant energy ("s/sh/f", 3.5-7.5 kHz) (0..1). */
  fricative: number;
  /** True when vocal energy is below the closure gate. */
  closed: boolean;
}

export function createDefaultVisemes(): AvatarVisemes {
  return {
    jaw: 0,
    openA: 0,
    roundO: 0,
    spreadE: 0,
    fricative: 0,
    closed: true,
  };
}

export interface AvatarFrame extends RabbiExpressionSnapshot {
  /** Normalized live audio RMS level (0..1). */
  audioLevel: number;
  /** Real-time frequency-derived viseme weights mutated in place every frame. */
  visemes: AvatarVisemes;
}

export interface AvatarSyncHandle {
  /** Mutated in place every animation frame for zero-re-render, zero-GC continuous sync. */
  frameRef: React.MutableRefObject<AvatarFrame>;
  getSnapshot: () => RabbiExpressionSnapshot;
  getAudioLevel: () => number;
  getVisemes: () => AvatarVisemes;
  attachAnalyser?: (node: AnalyserNode | null) => void;
  getMode?: () => AvatarMode;
  setMode?: (mode: AvatarMode) => void;
  subscribe: (
    listener: (snapshot: RabbiExpressionSnapshot, audioLevel: number) => void,
  ) => () => void;
}

export function readStoredAvatarMode(): AvatarMode {
  if (typeof window === "undefined") return "2d";
  try {
    const raw = window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY);
    if (raw === "3d") return "3d";
    if (raw === "kacuna") return "kacuna";
    return "2d";
  } catch {
    return "2d";
  }
}

export function writeStoredAvatarMode(mode: AvatarMode): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(AVATAR_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}
