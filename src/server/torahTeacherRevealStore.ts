import type { TorahTeacherEvaluation } from '../features/torahAi/torahAiTypes';

const REVEAL_TTL_MS = 30 * 60 * 1000;
const MAX_PENDING_REVEALS = 500;

interface PendingGuestReveal {
  fullAnswer: string;
  expiresAt: number;
}

const pendingGuestReveals = new Map<string, PendingGuestReveal>();

function pruneExpired(now: number): void {
  for (const [token, entry] of pendingGuestReveals) {
    if (entry.expiresAt <= now) {
      pendingGuestReveals.delete(token);
    }
  }
  while (pendingGuestReveals.size > MAX_PENDING_REVEALS) {
    const oldestKey = pendingGuestReveals.keys().next().value;
    if (!oldestKey) break;
    pendingGuestReveals.delete(oldestKey);
  }
}

function generateRevealToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rev-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Stores a guest learner's unrevealed Teacher expected answer server-side under
 * an opaque single-use token so the answer never ships in the initial SSE payload.
 */
export function stashGuestTeacherAnswer(fullAnswer: string): string {
  const now = Date.now();
  pruneExpired(now);
  const token = generateRevealToken();
  pendingGuestReveals.set(token, {
    fullAnswer,
    expiresAt: now + REVEAL_TTL_MS,
  });
  return token;
}

/** Consumes and returns a stashed guest Teacher expected answer if valid and unexpired. */
export function consumeGuestTeacherAnswer(token: string): string | null {
  const clean = token.trim();
  if (!clean) return null;
  const now = Date.now();
  pruneExpired(now);
  const entry = pendingGuestReveals.get(clean);
  if (!entry || entry.expiresAt <= now) {
    pendingGuestReveals.delete(clean);
    return null;
  }
  pendingGuestReveals.delete(clean);
  return entry.fullAnswer;
}

/**
 * Removes `fullAnswer` whenever `answerRevealed` is not true so unrevealed
 * expected answers are never exposed in SSE payloads or session GET responses.
 */
export function redactTeacherEvaluationForClient(
  evaluation: TorahTeacherEvaluation | undefined,
  options?: { isPersistedForUser?: boolean },
): TorahTeacherEvaluation | undefined {
  if (!evaluation) return undefined;
  if (evaluation.answerRevealed) return evaluation;

  const secret = typeof evaluation.fullAnswer === 'string' ? evaluation.fullAnswer.trim() : '';
  if (!secret) return evaluation;

  const { fullAnswer: _omitted, ...safeFields } = evaluation;
  if (options?.isPersistedForUser) {
    return {
      ...safeFields,
      answerRevealed: false,
      hasHiddenAnswer: true,
    };
  }

  return {
    ...safeFields,
    answerRevealed: false,
    hasHiddenAnswer: true,
    revealToken: stashGuestTeacherAnswer(secret),
  };
}

export function resetGuestTeacherRevealsForTest(): void {
  pendingGuestReveals.clear();
}
