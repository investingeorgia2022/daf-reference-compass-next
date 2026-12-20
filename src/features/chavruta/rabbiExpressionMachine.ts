import type { RabbiState } from './chavrutaTypes';

export type RabbiExpression = 'listening' | 'thinking' | 'speaking' | 'challenging' | 'aha';

export interface RabbiExpressionMeta {
  label: string;
  labelHe: string;
  accentClass: string;
  ringColor: string;
  browColor: string;
  videoState: RabbiState;
}

export const RABBI_EXPRESSIONS: readonly RabbiExpression[] = [
  'listening',
  'thinking',
  'speaking',
  'challenging',
  'aha',
];

export const RABBI_EXPRESSION_META: Record<RabbiExpression, RabbiExpressionMeta> = {
  listening: {
    label: 'Listening',
    labelHe: 'מקשיב',
    accentClass: 'text-amber-300',
    ringColor: 'rgba(212, 164, 74, 0.55)',
    browColor: 'rgba(251, 191, 36, 0.7)',
    videoState: 'listening',
  },
  thinking: {
    label: 'Thinking',
    labelHe: 'מעיין',
    accentClass: 'text-sky-300',
    ringColor: 'rgba(125, 211, 252, 0.52)',
    browColor: 'rgba(125, 211, 252, 0.78)',
    videoState: 'thinking',
  },
  speaking: {
    label: 'Speaking',
    labelHe: 'מדבר',
    accentClass: 'text-amber-200',
    ringColor: 'rgba(245, 198, 92, 0.72)',
    browColor: 'rgba(253, 224, 71, 0.78)',
    videoState: 'speaking',
  },
  challenging: {
    label: 'Challenging',
    labelHe: 'מקשה',
    accentClass: 'text-orange-300',
    ringColor: 'rgba(251, 146, 60, 0.70)',
    browColor: 'rgba(251, 146, 60, 0.85)',
    videoState: 'challenging',
  },
  aha: {
    label: 'Aha!',
    labelHe: 'מבריק',
    accentClass: 'text-emerald-300',
    ringColor: 'rgba(110, 231, 183, 0.68)',
    browColor: 'rgba(110, 231, 183, 0.88)',
    videoState: 'agreeing',
  },
};

export function rabbiStateToExpression(state: RabbiState): RabbiExpression {
  return state === 'agreeing' ? 'aha' : state;
}

export function expressionToRabbiState(expression: RabbiExpression): RabbiState {
  return expression === 'aha' ? 'agreeing' : expression;
}

const AHA_CUE_RE =
  /\b(aha|yasher koach|chazak|exactly|precisely|sharp insight|well caught|bingo|good distinction)\b|ישר כוח|חזק וברוך|בדיוק|אכן|נכון מאוד|חידוש יפה|ზუსტად|სწორია|კარგი შენიშვნა|მართალია|გენიალური/i;

const CHALLENGING_CUE_RE =
  /\b(kushya|hold on|wait a second|push back|not so fast|doesn't the text|where is the proof|svara|weak claim|counterexample|objection)\b|קושיא|קשיא|אבל|רגע|מנא הני מילי|מניין לך|סברא|ראיה|הקשה|მაგრამ|მოიცადე|სად წერია|დამტკიცება|წინააღმდეგობა|რა უპასუხებ/i;

const THINKING_CUE_RE =
  /\b(let me check|weighing|pause to|subtle|distinction|compare)\b|נעיין|נבדוק|חילוק|დავფიქრდეთ|გავარჩიოთ|შევადაროთ/i;

/**
 * Lightweight, bounded cue detector for subtle avatar expression hints.
 * Never blocks WS frames or audio scheduling.
 */
export function inferRabbiExpressionCue(text: string): RabbiExpression | null {
  const sample = text.trim().slice(0, 240);
  if (sample.length < 4) return null;
  if (AHA_CUE_RE.test(sample)) return 'aha';
  if (CHALLENGING_CUE_RE.test(sample)) return 'challenging';
  if (THINKING_CUE_RE.test(sample)) return 'thinking';
  return null;
}

export interface RabbiExpressionSnapshot {
  expression: RabbiExpression;
  /** Subtle eyebrow lift (-1 = lowered/furrowed, +1 = lifted/bright). */
  browLift: number;
  /** Asymmetric eyebrow tilt (-1..1) for scholarly questioning posture. */
  browTilt: number;
  /** Subtle horizontal gaze drift (-1 = toward page, +1 = slightly outward). */
  gazeX: number;
  /** Subtle vertical gaze shift (-1 = down to text, +1 = lifted). */
  gazeY: number;
  /** Slow low-amplitude head/posture drift (-1..1). */
  headTilt: number;
  /** Continuous subtle breathing cycle (-1..1). */
  breath: number;
  /** Fast-attack, soft-release audio-synced mouth opening envelope (0..1). */
  mouthEnergy: number;
  /** Slower-decaying gesture/posture energy (0..1). */
  gestureEnergy: number;
  /** True during natural brief silences inside an active speaking turn. */
  microPause: boolean;
}

interface ExpressionTargets {
  browLift: number;
  browTilt: number;
  gazeX: number;
  gazeY: number;
  headTilt: number;
}

const EXPRESSION_TARGETS: Record<RabbiExpression, ExpressionTargets> = {
  listening: { browLift: 0.14, browTilt: 0.0, gazeX: 0.0, gazeY: 0.06, headTilt: 0.08 },
  thinking: { browLift: -0.22, browTilt: 0.35, gazeX: -0.58, gazeY: 0.32, headTilt: -0.52 },
  speaking: { browLift: 0.18, browTilt: -0.06, gazeX: 0.08, gazeY: 0.08, headTilt: 0.14 },
  challenging: { browLift: -0.45, browTilt: -0.48, gazeX: 0.18, gazeY: -0.08, headTilt: 0.44 },
  aha: { browLift: 0.78, browTilt: 0.12, gazeX: 0.0, gazeY: 0.24, headTilt: -0.18 },
};

const MICRO_PAUSE_LEVEL_THRESHOLD = 0.075;
const MICRO_PAUSE_ENTER_MS = 160;
const MICRO_PAUSE_EXIT_MS = 950;
const MAX_FRAME_DT_SEC = 0.1;

function damp(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * factor;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Pure, zero-DOM, zero-React-render continuous expression state machine.
 * Designed to run inside an isolated rAF loop completely decoupled from audio/WS streaming.
 */
export class RabbiExpressionMachine {
  private expression: RabbiExpression = 'listening';
  private baseExpression: RabbiExpression = 'listening';
  private overrideExpression: RabbiExpression | null = null;
  private overrideUntilMs = 0;

  private audioLevel = 0;
  private isLive = false;
  private isSpeaking = false;
  private bargeInActive = false;

  private browLift = 0.14;
  private browTilt = 0;
  private gazeX = 0;
  private gazeY = 0.06;
  private headTilt = 0.08;
  private breath = 0;
  private mouthEnergy = 0;
  private gestureEnergy = 0;
  private microPause = false;

  private lowAudioSinceMs: number | null = null;
  private lastStepMs: number | null = null;
  private phaseRad = 0;
  private breathRad = 0;

  getExpression(): RabbiExpression {
    return this.expression;
  }

  setBaseState(state: RabbiState, opts?: { isLive?: boolean; isSpeaking?: boolean }): void {
    this.baseExpression = rabbiStateToExpression(state);
    if (opts?.isLive !== undefined) this.isLive = opts.isLive;
    const nextSpeaking =
      opts?.isSpeaking !== undefined ? opts.isSpeaking : state === 'speaking';
    this.isSpeaking = nextSpeaking;
    if (nextSpeaking) {
      this.bargeInActive = false;
    }
    this.resolveExpression(this.lastStepMs ?? 0);
  }

  setExpression(expression: RabbiExpression, opts?: { isLive?: boolean; isSpeaking?: boolean }): void {
    this.baseExpression = expression;
    if (opts?.isLive !== undefined) this.isLive = opts.isLive;
    const nextSpeaking =
      opts?.isSpeaking !== undefined ? opts.isSpeaking : expression === 'speaking';
    this.isSpeaking = nextSpeaking;
    if (nextSpeaking) {
      this.bargeInActive = false;
    }
    this.resolveExpression(this.lastStepMs ?? 0);
  }

  setAudioLevel(level: number): void {
    this.audioLevel = clamp(Number.isFinite(level) ? level : 0, 0, 1);
  }

  /**
   * Immediately suppresses speaking mouth/gesture targets on user barge-in or speech start
   * so motion decays cleanly with zero delayed or overlapping lip movement.
   */
  triggerBargeInDecay(nowMs?: number): void {
    this.bargeInActive = true;
    this.isSpeaking = false;
    this.audioLevel = 0;
    this.lowAudioSinceMs = null;
    this.microPause = false;
    this.overrideExpression = null;
    this.overrideUntilMs = 0;
    this.baseExpression = 'listening';
    this.expression = 'listening';
    if (nowMs !== undefined) {
      this.lastStepMs = nowMs;
    }
  }

  triggerOverride(expression: RabbiExpression, durationMs: number, nowMs: number): void {
    this.bargeInActive = false;
    this.overrideExpression = expression;
    this.overrideUntilMs = nowMs + Math.max(250, durationMs);
    this.resolveExpression(nowMs);
  }

  clearOverride(nowMs = 0): void {
    this.overrideExpression = null;
    this.overrideUntilMs = 0;
    this.resolveExpression(nowMs);
  }

  private resolveExpression(nowMs: number): void {
    if (this.overrideExpression !== null && nowMs < this.overrideUntilMs) {
      this.expression = this.overrideExpression;
      return;
    }
    if (this.overrideExpression !== null && nowMs >= this.overrideUntilMs) {
      this.overrideExpression = null;
      this.overrideUntilMs = 0;
    }
    this.expression = this.baseExpression;
  }

  step(nowMs: number): RabbiExpressionSnapshot {
    const dt =
      this.lastStepMs === null
        ? 0.016
        : clamp((nowMs - this.lastStepMs) / 1000, 0, MAX_FRAME_DT_SEC);
    this.lastStepMs = nowMs;

    this.resolveExpression(nowMs);

    const activeSpeech = !this.bargeInActive && (this.isSpeaking || this.expression === 'speaking');

    // Track subtle natural micro-pauses inside active speaking turns.
    if (activeSpeech && this.audioLevel < MICRO_PAUSE_LEVEL_THRESHOLD) {
      if (this.lowAudioSinceMs === null) {
        this.lowAudioSinceMs = nowMs;
      }
      const silenceMs = nowMs - this.lowAudioSinceMs;
      this.microPause =
        silenceMs >= MICRO_PAUSE_ENTER_MS && silenceMs <= MICRO_PAUSE_EXIT_MS;
    } else {
      this.lowAudioSinceMs = null;
      this.microPause = false;
    }

    // Continuous subtle breathing (~0.24 Hz calm resting cadence).
    this.breathRad += dt * (activeSpeech ? 1.85 : 1.5);
    this.breath = Math.sin(this.breathRad);

    // Slow low-amplitude drift for natural gaze/head motion (zero discrete jumps).
    const driftSpeed = !this.isLive
      ? 0.42
      : this.expression === 'thinking'
        ? 0.85
        : this.expression === 'challenging'
          ? 1.05
          : this.expression === 'aha'
            ? 1.4
            : this.microPause
              ? 0.3
              : 0.95;
    this.phaseRad += dt * driftSpeed;

    // Fast-attack, soft-release audio RMS envelope for Rabbi mouth opening.
    // Strictly 0 when not actively speaking (or during barge-in decay) so user voice never moves Rabbi's mouth.
    const rawMouthTarget = activeSpeech
      ? this.microPause
        ? 0.02
        : clamp(this.audioLevel * 1.15, 0, 1)
      : 0;
    const mouthLambda = this.bargeInActive
      ? 36
      : rawMouthTarget > this.mouthEnergy
        ? 28
        : 7.5;
    this.mouthEnergy = damp(this.mouthEnergy, rawMouthTarget, mouthLambda, dt);
    if (this.bargeInActive && this.mouthEnergy < 0.01) {
      this.mouthEnergy = 0;
    }

    const gestureTarget = this.bargeInActive
      ? 0.04
      : Math.max(
          this.mouthEnergy * 0.82,
          this.expression === 'aha'
            ? 0.62
            : this.expression === 'challenging'
              ? 0.48
              : this.expression === 'thinking'
                ? 0.24
                : 0.06
        );
    const gestureLambda = this.bargeInActive
      ? 18
      : gestureTarget > this.gestureEnergy
        ? 6.5
        : 2.8;
    this.gestureEnergy = damp(this.gestureEnergy, gestureTarget, gestureLambda, dt);

    const base = EXPRESSION_TARGETS[this.expression];
    const breathWave = this.breath;
    const slowDrift = Math.sin(this.phaseRad * 0.57 + 0.8);
    const slowHeadWave = Math.sin(this.phaseRad * 0.41 + 1.9);

    // Subtle eyebrow reaction smoothly interpolated across posture shifts + breathing.
    const browTarget = clamp(
      base.browLift +
        (activeSpeech && !this.microPause ? this.mouthEnergy * 0.26 : 0) +
        (this.microPause ? 0.06 : 0) +
        breathWave * 0.045,
      -1,
      1
    );
    const tiltTarget = clamp(
      base.browTilt +
        (this.expression === 'challenging' ? -this.mouthEnergy * 0.1 : slowDrift * 0.045),
      -1,
      1
    );

    // Low-amplitude gaze & head drift (never snaps on state transitions).
    const gazeXTarget = clamp(
      base.gazeX + (this.expression === 'thinking' ? slowDrift * 0.14 : slowDrift * 0.06),
      -1,
      1
    );
    const gazeYTarget = clamp(
      base.gazeY + (this.microPause ? -0.08 : breathWave * 0.045),
      -1,
      1
    );
    const headTiltTarget = clamp(
      base.headTilt + slowHeadWave * 0.14 + (activeSpeech ? this.mouthEnergy * 0.08 : 0),
      -1,
      1
    );

    this.browLift = damp(this.browLift, browTarget, 6.2, dt);
    this.browTilt = damp(this.browTilt, tiltTarget, 5.8, dt);
    this.gazeX = damp(this.gazeX, gazeXTarget, 4.2, dt);
    this.gazeY = damp(this.gazeY, gazeYTarget, 4.2, dt);
    this.headTilt = damp(this.headTilt, headTiltTarget, 3.6, dt);

    return {
      expression: this.expression,
      browLift: this.browLift,
      browTilt: this.browTilt,
      gazeX: this.gazeX,
      gazeY: this.gazeY,
      headTilt: this.headTilt,
      breath: this.breath,
      mouthEnergy: this.mouthEnergy,
      gestureEnergy: this.gestureEnergy,
      microPause: this.microPause,
    };
  }
}
