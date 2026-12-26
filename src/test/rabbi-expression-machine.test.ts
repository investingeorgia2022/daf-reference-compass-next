import { describe, expect, it } from 'vitest';
import {
  RABBI_EXPRESSIONS,
  RABBI_EXPRESSION_META,
  RabbiExpressionMachine,
  expressionToRabbiState,
  inferRabbiExpressionCue,
  rabbiStateToExpression,
} from '../features/chavruta/rabbiExpressionMachine';
import { RABBI_AVRAHAM_SYSTEM_INSTRUCTION } from '../features/chavruta/chavrutaPrompt';

describe('RabbiExpressionMachine', () => {
  it('supports all five expressive states mapped onto the existing five avatar videos', () => {
    expect(RABBI_EXPRESSIONS).toEqual([
      'listening',
      'thinking',
      'speaking',
      'challenging',
      'aha',
    ]);
    expect(rabbiStateToExpression('agreeing')).toBe('aha');
    expect(expressionToRabbiState('aha')).toBe('agreeing');
    expect(RABBI_EXPRESSION_META.aha.videoState).toBe('agreeing');
    expect(RABBI_EXPRESSION_META.challenging.videoState).toBe('challenging');
    expect(RABBI_EXPRESSION_META.thinking.videoState).toBe('thinking');
    expect(RABBI_EXPRESSION_META.speaking.videoState).toBe('speaking');
    expect(RABBI_EXPRESSION_META.listening.videoState).toBe('listening');
  });

  it('produces distinct eyebrow and gaze postures for thinking, challenging, and aha', () => {
    const machine = new RabbiExpressionMachine();

    // Thinking: slight gaze toward the Gemara page and lifted focus
    machine.setBaseState('thinking', { isLive: true, isSpeaking: false });
    let snap = machine.step(0);
    for (let t = 50; t <= 1200; t += 50) {
      snap = machine.step(t);
    }
    expect(snap.expression).toBe('thinking');
    expect(snap.gazeX).toBeLessThan(-0.2);

    // Challenging: furrowed brow with opposite tilt
    machine.setBaseState('challenging', { isLive: true, isSpeaking: true });
    for (let t = 1250; t <= 2400; t += 50) {
      snap = machine.step(t);
    }
    expect(snap.expression).toBe('challenging');
    expect(snap.browLift).toBeLessThan(0);

    // Aha (mapped from agreeing): bright lifted eyebrows
    machine.triggerOverride('aha', 2000, 2400);
    for (let t = 2450; t <= 3400; t += 50) {
      snap = machine.step(t);
    }
    expect(snap.expression).toBe('aha');
    expect(snap.browLift).toBeGreaterThan(0.35);

    // Override expires back to base posture cleanly
    snap = machine.step(4500);
    expect(snap.expression).toBe('challenging');
  });

  it('tracks mouth energy faster than gesture energy and detects speaking micro-pauses', () => {
    const machine = new RabbiExpressionMachine();
    machine.setBaseState('speaking', { isLive: true, isSpeaking: true });
    machine.setAudioLevel(0.85);

    let snap = machine.step(0);
    for (let t = 50; t <= 600; t += 50) {
      snap = machine.step(t);
    }
    expect(snap.mouthEnergy).toBeGreaterThan(0.5);
    expect(snap.gestureEnergy).toBeGreaterThan(0.3);
    expect(snap.microPause).toBe(false);

    // Drop into a brief natural silence inside the speaking turn
    machine.setAudioLevel(0.01);
    snap = machine.step(700);
    expect(snap.microPause).toBe(false); // < 160ms
    snap = machine.step(900);
    expect(snap.microPause).toBe(true); // >= 160ms and <= 950ms
    const mouthDuringPause = snap.mouthEnergy;
    const gestureDuringPause = snap.gestureEnergy;
    expect(gestureDuringPause).toBeGreaterThan(mouthDuringPause);

    // Long silence exits micro-pause cleanly
    snap = machine.step(1750);
    expect(snap.microPause).toBe(false);
  });

  it('clamps large frame-drop deltas safely without exploding animation state', () => {
    const machine = new RabbiExpressionMachine();
    machine.setBaseState('speaking', { isLive: true, isSpeaking: true });
    machine.setAudioLevel(1);
    machine.step(0);
    const afterFreeze = machine.step(15_000);
    expect(Number.isFinite(afterFreeze.browLift)).toBe(true);
    expect(Number.isFinite(afterFreeze.gazeX)).toBe(true);
    expect(afterFreeze.mouthEnergy).toBeGreaterThanOrEqual(0);
    expect(afterFreeze.mouthEnergy).toBeLessThanOrEqual(1);
    expect(afterFreeze.gestureEnergy).toBeGreaterThanOrEqual(0);
    expect(afterFreeze.gestureEnergy).toBeLessThanOrEqual(1);
  });

  it('infers aha and challenging cues across English, Hebrew, and Georgian', () => {
    expect(inferRabbiExpressionCue('Yasher koach! That distinction holds.')).toBe('aha');
    expect(inferRabbiExpressionCue('ישר כוח! חידוש יפה מאוד.')).toBe('aha');
    expect(inferRabbiExpressionCue('ზუსტად! კარგი შენიშვნაა.')).toBe('aha');
    expect(inferRabbiExpressionCue('Wait a second — where is the proof for that claim?')).toBe(
      'challenging'
    );
    expect(inferRabbiExpressionCue('רגע, מנא הני מילי — יש כאן קושיא.')).toBe('challenging');
    expect(inferRabbiExpressionCue('მაგრამ მოიცადე, სად წერია ეს ტექსტში?')).toBe('challenging');
    expect(inferRabbiExpressionCue('Let us read the Mishnah.')).toBeNull();
  });

  it('uses fast attack and soft release on the mouth RMS envelope with continuous breathing and head drift', () => {
    const machine = new RabbiExpressionMachine();
    machine.setBaseState('speaking', { isLive: true, isSpeaking: true });

    // Fast attack on sudden speech onset
    machine.setAudioLevel(0.95);
    machine.step(0);
    const attackSnap = machine.step(80);
    expect(attackSnap.mouthEnergy).toBeGreaterThan(0.75);

    // Soft release when audio drops smoothly inside an active speaking turn
    machine.setAudioLevel(0);
    const softReleaseSnap = machine.step(160);
    expect(softReleaseSnap.mouthEnergy).toBeGreaterThan(0.35);
    expect(softReleaseSnap.mouthEnergy).toBeLessThan(attackSnap.mouthEnergy);

    // Subtle breathing and slow head drift evolve smoothly without jumping
    const driftA = machine.step(400);
    const driftB = machine.step(900);
    expect(driftA.breath).not.toBe(driftB.breath);
    expect(Math.abs(driftB.headTilt - driftA.headTilt)).toBeLessThan(0.5);
  });

  it('immediately decays mouth and gesture motion on barge-in and keeps mouth closed during user speech', () => {
    const machine = new RabbiExpressionMachine();
    machine.setBaseState('speaking', { isLive: true, isSpeaking: true });
    machine.setAudioLevel(0.9);
    machine.step(0);
    for (let t = 50; t <= 400; t += 50) {
      machine.step(t);
    }

    // User barges in
    machine.triggerBargeInDecay(400);
    const afterBargeIn = machine.step(480);
    expect(afterBargeIn.expression).toBe('listening');
    expect(afterBargeIn.mouthEnergy).toBeLessThan(0.08);
    const settled = machine.step(560);
    expect(settled.mouthEnergy).toBe(0);

    // Even if user's microphone RMS is loud while listening, Rabbi's mouth stays closed
    machine.setAudioLevel(0.95);
    const whileUserSpeaks = machine.step(700);
    expect(whileUserSpeaks.mouthEnergy).toBe(0);
  });

  it('enforces the always-deep Iyun default with source-grounded reasoning and authentic Chavruta pedagogy', () => {
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('ALWAYS DEEP IYUN DEFAULT');
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/Opening greetings only/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/1–2 sentences/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/EVERY substantive question/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/one-sentence summary/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/textual proof/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/svara/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/ask incisive Chavruta questions/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/one focused \*kushya\*/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/Push back calmly/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(
      /authentic Hebrew\/Aramaic Torah terminology/i
    );
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).not.toContain('Quick Clarification');
  });
});
