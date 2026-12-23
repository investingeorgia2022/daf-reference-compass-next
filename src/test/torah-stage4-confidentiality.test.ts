import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  consumeGuestTeacherAnswer,
  redactTeacherEvaluationForClient,
  resetGuestTeacherRevealsForTest,
} from '@/server/torahTeacherRevealStore';
import type { TorahTeacherEvaluation } from '@/features/torahAi/torahAiTypes';
import { handleTorahAskPost } from '@/routes/api/torah/ask';

describe('Stage 4 — Teacher answer confidentiality', () => {
  beforeEach(() => {
    resetGuestTeacherRevealsForTest();
    vi.restoreAllMocks();
  });

  const secretAnswer = 'CONFIDENTIAL_EXPECTED_HALACHIC_ANSWER_253_1';

  it('strips fullAnswer for authenticated persisted evaluations without issuing guest token', () => {
    const rawEval: TorahTeacherEvaluation = {
      phase: 'evaluated',
      studyLevel: 'intermediate',
      hint: 'Check whether the food is fully cooked.',
      fullAnswer: secretAnswer,
      answerRevealed: false,
      sourceIds: ['S1'],
    };

    const safe = redactTeacherEvaluationForClient(rawEval, { isPersistedForUser: true });
    expect(safe).toBeDefined();
    expect(safe?.fullAnswer).toBeUndefined();
    expect(safe?.answerRevealed).toBe(false);
    expect(safe?.hasHiddenAnswer).toBe(true);
    expect(safe?.revealToken).toBeUndefined();
    expect(safe?.hint).toBe(rawEval.hint);
    expect(JSON.stringify(safe)).not.toContain(secretAnswer);
  });

  it('strips fullAnswer for guest evaluations and stores it behind a single-use token', () => {
    const rawEval: TorahTeacherEvaluation = {
      phase: 'evaluated',
      studyLevel: 'beginner',
      hint: 'Read the opening phrase of the Mishnah.',
      fullAnswer: secretAnswer,
      answerRevealed: false,
      sourceIds: ['S1'],
    };

    const safe = redactTeacherEvaluationForClient(rawEval, { isPersistedForUser: false });
    expect(safe).toBeDefined();
    expect(safe?.fullAnswer).toBeUndefined();
    expect(safe?.hasHiddenAnswer).toBe(true);
    expect(safe?.revealToken).toBeTruthy();
    expect(JSON.stringify(safe)).not.toContain(secretAnswer);

    // First consumption succeeds
    expect(consumeGuestTeacherAnswer(safe!.revealToken!)).toBe(secretAnswer);
    // Single-use: second consumption fails
    expect(consumeGuestTeacherAnswer(safe!.revealToken!)).toBeNull();
  });

  it('keeps already-revealed evaluations intact', () => {
    const revealedEval: TorahTeacherEvaluation = {
      phase: 'evaluated',
      studyLevel: 'advanced',
      fullAnswer: secretAnswer,
      answerRevealed: true,
      sourceIds: ['S1'],
    };

    const safe = redactTeacherEvaluationForClient(revealedEval, { isPersistedForUser: true });
    expect(safe?.fullAnswer).toBe(secretAnswer);
    expect(safe?.answerRevealed).toBe(true);
  });

  it('reveals a guest expected answer via POST /api/torah/ask once and rejects reuse or invalid token', async () => {
    const rawEval: TorahTeacherEvaluation = {
      phase: 'evaluated',
      studyLevel: 'intermediate',
      fullAnswer: secretAnswer,
      answerRevealed: false,
      sourceIds: ['S1'],
    };
    const safe = redactTeacherEvaluationForClient(rawEval, { isPersistedForUser: false });
    expect(safe?.revealToken).toBeTruthy();

    const okRes = await handleTorahAskPost(
      new Request('http://localhost:3000/api/torah/ask', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          action: 'reveal_teacher_answer',
          revealToken: safe!.revealToken,
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; fullAnswer: string };
    expect(okJson.ok).toBe(true);
    expect(okJson.fullAnswer).toBe(secretAnswer);

    // Replay must fail with 404
    const replayRes = await handleTorahAskPost(
      new Request('http://localhost:3000/api/torah/ask', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          action: 'reveal_teacher_answer',
          revealToken: safe!.revealToken,
        }),
      }),
    );
    expect(replayRes.status).toBe(404);
  });
});
