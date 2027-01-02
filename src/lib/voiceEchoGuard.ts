export const POST_SPEECH_COOLDOWN_MS = 700;
export const BARGE_IN_SETTLE_MS = 150;
export const ECHO_GUARD_WINDOW_MS = 2000;

/**
 * Normalizes a transcript or assistant utterance for reliable echo comparison
 * across Georgian, Hebrew, and English text.
 */
export function normalizeEchoText(raw: string): string {
  return raw
    .replace(/[\u0591-\u05C7]/g, "") // strip Hebrew nikud / cantillation
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

/**
 * Returns true when a recognized voice transcript is empty or closely matches
 * a tail/substring of the assistant's just-spoken TTS response within `windowMs`
 * of TTS completion (preventing trailing speaker echo from resubmitting).
 */
export function isRecentAssistantEcho(
  candidateRaw: string,
  lastSpokenRaw: string,
  lastSpeechEndedAtMs: number,
  nowMs: number = Date.now(),
  windowMs: number = ECHO_GUARD_WINDOW_MS,
): boolean {
  const candNorm = normalizeEchoText(candidateRaw);
  if (!candNorm) return true;

  if (!lastSpeechEndedAtMs || nowMs - lastSpeechEndedAtMs > windowMs) {
    return false;
  }

  const lastNorm = normalizeEchoText(lastSpokenRaw);
  if (!lastNorm) return false;

  // Direct substring or tail match against the just-spoken answer.
  if (lastNorm.includes(candNorm) || lastNorm.endsWith(candNorm)) {
    return true;
  }

  const candTokens = candNorm.split(" ").filter((t) => t.length >= 2);
  const lastTokens = lastNorm.split(" ").filter((t) => t.length >= 2);
  if (candTokens.length === 0 || lastTokens.length === 0) return false;

  const lastSet = new Set(lastTokens);
  const overlap = candTokens.filter((t) => lastSet.has(t)).length;

  // Multi-word transcript where >= 60% of words appear in the just-spoken utterance.
  if (candTokens.length >= 2 && overlap / candTokens.length >= 0.6) {
    return true;
  }

  // Single trailing word matching the final 8 words of the spoken response.
  if (candTokens.length === 1 && candTokens[0]!.length >= 4) {
    const tailSet = new Set(lastTokens.slice(-8));
    if (tailSet.has(candTokens[0]!)) {
      return true;
    }
  }

  return false;
}
