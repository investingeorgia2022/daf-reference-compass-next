import type { RabbiState } from './chavrutaTypes';
import {
  RabbiExpressionMachine,
  type RabbiExpressionSnapshot,
} from './rabbiExpressionMachine';
import {
  createDefaultVisemes,
  readStoredAvatarMode,
  writeStoredAvatarMode,
  type AvatarFrame,
  type AvatarMode,
  type AvatarSyncHandle,
  type AvatarVisemes,
} from './avatarTypes';

export type AvatarListener = (snapshot: AvatarFrame, audioLevel: number) => void;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function bandEnergy(
  bins: Uint8Array<ArrayBuffer>,
  sampleRate: number,
  fftSize: number,
  minHz: number,
  maxHz: number
): number {
  if (bins.length === 0 || sampleRate <= 0 || fftSize <= 0) return 0;
  const hzPerBin = sampleRate / fftSize;
  const start = Math.max(0, Math.floor(minHz / hzPerBin));
  const end = Math.min(bins.length - 1, Math.ceil(maxHz / hzPerBin));
  if (end < start) return 0;
  let sum = 0;
  let count = 0;
  for (let i = start; i <= end; i += 1) {
    sum += (bins[i] ?? 0) / 255;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

function copyExpressionIntoFrame(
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

function zeroVisemes(target: AvatarVisemes): void {
  target.jaw = 0;
  target.openA = 0;
  target.roundO = 0;
  target.spreadE = 0;
  target.fricative = 0;
  target.closed = true;
}

/**
 * Unified, zero-React-render Chavruta Live avatar controller.
 * Coordinates 2D/3D presenter mode, Web Audio AnalyserNode FFT viseme extraction,
 * expression state machine progression, barge-in decay, and isolated error handling.
 * Mutates `frameRef.current` in place every frame to guarantee zero GC & zero React re-renders.
 */
export class AvatarController implements AvatarSyncHandle {
  readonly frameRef: { current: AvatarFrame };

  private readonly machine = new RabbiExpressionMachine();
  private readonly listeners = new Set<AvatarListener>();
  private mode: AvatarMode;
  private active = true;
  private isSpeaking = false;
  private audioLevel = 0;
  private rafId: number | null = null;
  private disposed = false;
  private reducedMotion = false;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;
  private timeBins: Uint8Array<ArrayBuffer> | null = null;

  constructor(initialMode?: AvatarMode) {
    this.mode = initialMode ?? readStoredAvatarMode();
    const initialSnap = this.machine.step(
      typeof performance !== 'undefined' ? performance.now() : 0
    );
    this.frameRef = {
      current: {
        ...initialSnap,
        audioLevel: 0,
        visemes: createDefaultVisemes(),
      },
    };
  }

  getMode(): AvatarMode {
    return this.mode;
  }

  setMode(mode: AvatarMode): void {
    const normalized: AvatarMode = mode === '3d' ? '3d' : '2d';
    if (this.mode === normalized) return;
    this.mode = normalized;
    writeStoredAvatarMode(normalized);
  }

  getSnapshot(): RabbiExpressionSnapshot {
    return this.frameRef.current;
  }

  getAudioLevel(): number {
    return this.audioLevel;
  }

  getVisemes(): AvatarVisemes {
    return this.frameRef.current.visemes;
  }

  setBaseState(state: RabbiState, opts?: { isLive?: boolean; isSpeaking?: boolean }): void {
    this.isSpeaking =
      opts?.isSpeaking !== undefined ? opts.isSpeaking : state === 'speaking';
    this.machine.setBaseState(state, opts);
    if (!this.isSpeaking) {
      zeroVisemes(this.frameRef.current.visemes);
    }
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.stopLoop();
    } else {
      this.ensureLoop();
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.stopLoop();
      this.stepAndNotify(typeof performance !== 'undefined' ? performance.now() : Date.now());
    } else {
      this.ensureLoop();
    }
  }

  setAudioLevel(level: number): void {
    const clamped = clamp01(level);
    this.audioLevel = clamped;
    this.frameRef.current.audioLevel = clamped;
    this.machine.setAudioLevel(clamped);
    if (!this.analyser) {
      this.updateVisemesFromScalar(clamped);
    }
    if (this.reducedMotion) {
      this.stepAndNotify(typeof performance !== 'undefined' ? performance.now() : Date.now());
    } else {
      this.ensureLoop();
    }
  }

  attachAnalyser(node: AnalyserNode | null): void {
    if (this.analyser === node) return;
    this.analyser = node;
    if (!node) {
      this.freqBins = null;
      this.timeBins = null;
      if (!this.isSpeaking || this.audioLevel < 0.02) {
        zeroVisemes(this.frameRef.current.visemes);
      }
      return;
    }
    const binCount = Math.max(16, node.frequencyBinCount || 128);
    this.freqBins = new Uint8Array(new ArrayBuffer(binCount));
    this.timeBins = new Uint8Array(new ArrayBuffer(Math.max(32, node.fftSize || 256)));
    this.ensureLoop();
  }

  triggerBargeIn(nowMs?: number): void {
    const ts = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.isSpeaking = false;
    this.audioLevel = 0;
    this.frameRef.current.audioLevel = 0;
    this.machine.triggerBargeInDecay(ts);
    zeroVisemes(this.frameRef.current.visemes);
    this.stepAndNotify(ts, true);
    this.ensureLoop();
  }

  subscribe(listener: AvatarListener): () => void {
    this.listeners.add(listener);
    try {
      listener(this.frameRef.current, this.audioLevel);
    } catch {
      // Ignore isolated subscriber errors on initial attach.
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  sampleAnalyser(): void {
    const node = this.analyser;
    const freq = this.freqBins;
    const time = this.timeBins;
    if (!node || !freq || !time) return;

    try {
      node.getByteTimeDomainData(time);
      node.getByteFrequencyData(freq);
    } catch {
      return;
    }

    let sumSq = 0;
    for (let i = 0; i < time.length; i += 1) {
      const v = ((time[i] ?? 128) - 128) / 128;
      sumSq += v * v;
    }
    const rms = clamp01(Math.sqrt(sumSq / time.length) * 4.2);

    // During user speech / non-speaking postures, keep visemes closed so user audio never moves Rabbi's mouth.
    if (!this.isSpeaking) {
      this.audioLevel = rms;
      this.frameRef.current.audioLevel = rms;
      this.machine.setAudioLevel(rms);
      zeroVisemes(this.frameRef.current.visemes);
      return;
    }

    this.audioLevel = rms;
    this.frameRef.current.audioLevel = rms;
    this.machine.setAudioLevel(rms);

    const sampleRate = node.context?.sampleRate || 24000;
    const fftSize = node.fftSize || freq.length * 2;
    const rawRoundO = clamp01(bandEnergy(freq, sampleRate, fftSize, 150, 460) * 1.9);
    const rawOpenA = clamp01(bandEnergy(freq, sampleRate, fftSize, 320, 960) * 2.1);
    const rawSpreadE = clamp01(bandEnergy(freq, sampleRate, fftSize, 1400, 3200) * 2.5);
    const rawFricative = clamp01(bandEnergy(freq, sampleRate, fftSize, 3500, 7500) * 3.1);
    const targetJaw = clamp01(Math.max(rms * 1.15, rawOpenA * 0.85 + rawRoundO * 0.35));

    this.smoothVisemes(targetJaw, rawOpenA, rawRoundO, rawSpreadE, rawFricative);
  }

  private updateVisemesFromScalar(level: number): void {
    if (!this.isSpeaking || level < 0.04) {
      zeroVisemes(this.frameRef.current.visemes);
      return;
    }
    const openA = clamp01(level * 0.92);
    const roundO = clamp01(level * 0.38);
    const spreadE = clamp01(level * 0.28);
    const fricative = clamp01(Math.max(0, level - 0.55) * 0.65);
    this.smoothVisemes(clamp01(level * 1.05), openA, roundO, spreadE, fricative);
  }

  private smoothVisemes(
    jaw: number,
    openA: number,
    roundO: number,
    spreadE: number,
    fricative: number
  ): void {
    const v = this.frameRef.current.visemes;
    const attack = 0.42;
    const release = 0.22;
    v.jaw += (jaw - v.jaw) * (jaw > v.jaw ? attack : release);
    v.openA += (openA - v.openA) * (openA > v.openA ? attack : release);
    v.roundO += (roundO - v.roundO) * (roundO > v.roundO ? attack : release);
    v.spreadE += (spreadE - v.spreadE) * (spreadE > v.spreadE ? attack : release);
    v.fricative += (fricative - v.fricative) * (fricative > v.fricative ? attack : release);
    v.closed = v.jaw < 0.045;
  }

  step(nowMs: number, skipAnalyser = false): AvatarFrame {
    if (this.analyser && !skipAnalyser) {
      this.sampleAnalyser();
    }
    const snap = this.machine.step(nowMs);
    copyExpressionIntoFrame(this.frameRef.current, snap, this.audioLevel);
    if (!this.isSpeaking) {
      zeroVisemes(this.frameRef.current.visemes);
    }
    return this.frameRef.current;
  }

  private stepAndNotify(nowMs: number, skipAnalyser = false): void {
    const frame = this.step(nowMs, skipAnalyser);
    const lvl = this.audioLevel;
    for (const listener of this.listeners) {
      try {
        listener(frame, lvl);
      } catch {
        // Never allow renderer errors to interrupt the shared controller or Live audio/WS.
      }
    }
  }

  private tick = (ts: number): void => {
    this.rafId = null;
    if (this.disposed || !this.active || this.reducedMotion) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    this.stepAndNotify(ts);
    this.rafId = window.requestAnimationFrame(this.tick);
  };

  ensureLoop(): void {
    if (
      this.disposed ||
      !this.active ||
      this.reducedMotion ||
      this.rafId !== null ||
      typeof window === 'undefined'
    ) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  handleVisibilityChange(): void {
    if (this.disposed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.stopLoop();
    } else {
      this.ensureLoop();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.analyser = null;
    this.freqBins = null;
    this.timeBins = null;
    this.listeners.clear();
  }
}
