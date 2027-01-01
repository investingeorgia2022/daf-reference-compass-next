import {
  pickStrictMaleSpeechVoice,
  type KacunaLang,
  type SpeechVoiceLike,
} from "./kacunaQuickReply";

export type KacunaVoiceRecoveryReason = "rate-limit" | "unavailable" | "no-key";

export interface KacunaVoiceRecoveryState {
  reason: KacunaVoiceRecoveryReason;
  retryAfterSec: number;
  text: string;
  lang: KacunaLang;
  startChunkIndex?: number | undefined;
  isAck?: boolean | undefined;
  isGreeting?: boolean | undefined;
  compactOnSpeak?: boolean | undefined;
}

export class KacunaTtsHttpError extends Error {
  public readonly reason: KacunaVoiceRecoveryReason;
  public readonly retryAfterSec: number;
  public readonly status: number;

  constructor(
    reason: KacunaVoiceRecoveryReason,
    retryAfterSec: number,
    status: number,
    message?: string,
  ) {
    super(message || `tts_${reason}`);
    this.name = "KacunaTtsHttpError";
    this.reason = reason;
    this.retryAfterSec = retryAfterSec;
    this.status = status;
  }
}

export function classifyTtsFailureResponse(
  status: number,
  retryAfterHeader: string | null,
  errorCode?: string,
): { reason: KacunaVoiceRecoveryReason; retryAfterSec: number } {
  const rawRetry = retryAfterHeader ? Number.parseInt(retryAfterHeader.trim(), 10) : Number.NaN;
  const parsedRetry =
    Number.isFinite(rawRetry) && rawRetry > 0 ? Math.min(120, Math.max(3, rawRetry)) : 0;

  if (status === 429 || errorCode === "tts_rate_limit" || errorCode === "byok_quota_exceeded") {
    return {
      reason: "rate-limit",
      retryAfterSec: parsedRetry || 15,
    };
  }

  if (
    status === 503 &&
    (errorCode === "no_key" ||
      errorCode === "tts_not_configured" ||
      errorCode === "missing_gemini_api_key")
  ) {
    return {
      reason: "no-key",
      retryAfterSec: 0,
    };
  }

  return {
    reason: "unavailable",
    retryAfterSec: parsedRetry,
  };
}

export function langToBcp47(lang: KacunaLang): string {
  if (lang === "he") return "he-IL";
  if (lang === "en") return "en-US";
  return "ka-GE";
}

function getLangPrefixes(lang: KacunaLang): string[] {
  return lang === "he" ? ["he", "iw"] : lang === "en" ? ["en"] : ["ka"];
}

function isGoogleOrNaturalVoice(voice: SpeechVoiceLike): boolean {
  return /google|natural|enhanced|premium|neural|microsoft\s+\w+\s+online/i.test(voice.name || "");
}

/**
 * Selects the best available browser voice when the user EXPLICITLY opts in
 * to using any device voice inside the Voice Recovery Sheet.
 * Never called automatically without explicit user consent.
 */
export function pickPreferredBrowserVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  lang: KacunaLang,
): T | null {
  return buildBrowserVoiceCandidates(voices, lang, 1)[0] ?? null;
}

/**
 * Builds a ranked, deduplicated fallback chain of browser voices for explicit
 * user opt-in playback:
 * 1) Strict verified male voice matching target language
 * 2) Google / natural voices matching target language
 * 3) Remaining voices matching target language
 * 4) Default system voice
 * 5) Other Google / natural voices (to handle missing ka-GE packs)
 * 6) Remaining system voices
 */
export function buildBrowserVoiceCandidates<T extends SpeechVoiceLike>(
  voices: readonly T[],
  lang: KacunaLang,
  maxCandidates = 4,
): T[] {
  if (voices.length === 0 || maxCandidates <= 0) return [];

  const prefixes = getLangPrefixes(lang);
  const matchesLang = (v: T) => prefixes.some((p) => (v.lang || "").toLowerCase().startsWith(p));
  const strictMale = pickStrictMaleSpeechVoice(voices, lang);

  const ordered: T[] = [];
  const seen = new Set<string>();
  const pushUnique = (v: T | null | undefined) => {
    if (!v || ordered.length >= maxCandidates) return;
    const key = `${(v.name || "").trim().toLowerCase()}\0${(v.lang || "").trim().toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(v);
  };

  pushUnique(strictMale);
  voices.filter((v) => matchesLang(v) && isGoogleOrNaturalVoice(v)).forEach(pushUnique);
  voices.filter(matchesLang).forEach(pushUnique);
  voices.filter((v) => v.default).forEach(pushUnique);
  voices.filter(isGoogleOrNaturalVoice).forEach(pushUnique);
  voices.forEach(pushUnique);

  return ordered;
}

/**
 * Splits long answers into natural sentence chunks under maxLen so Chromium's
 * speechSynthesis never cuts off silently after ~15 seconds.
 */
export function splitBrowserSpeechChunks(text: string, maxLen = 180): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[.!?;։])\s+/u).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  const pushLongSegment = (segment: string) => {
    const words = segment.split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      if (!line) {
        if (word.length <= maxLen) {
          line = word;
        } else {
          for (let i = 0; i < word.length; i += maxLen) {
            chunks.push(word.slice(i, i + maxLen));
          }
        }
      } else if (line.length + 1 + word.length <= maxLen) {
        line = `${line} ${word}`;
      } else {
        chunks.push(line);
        line = word;
      }
    }
    if (line) chunks.push(line);
  };

  for (const sentence of sentences) {
    if (!current) {
      if (sentence.length <= maxLen) current = sentence;
      else pushLongSegment(sentence);
    } else if (current.length + 1 + sentence.length <= maxLen) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      if (sentence.length <= maxLen) current = sentence;
      else {
        current = "";
        pushLongSegment(sentence);
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface SpeechSynthLike {
  speaking?: boolean;
  pending?: boolean;
  cancel: () => void;
  resume?: () => void;
  getVoices: () => SpeechSynthesisVoice[];
  speak: (utter: SpeechSynthesisUtterance) => void;
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

export interface BrowserFallbackChainOptions {
  text: string;
  lang: KacunaLang;
  synth: SpeechSynthLike;
  createUtterance?: (text: string) => SpeechSynthesisUtterance;
  isActive: () => boolean;
  onUtteranceChange?: (utter: SpeechSynthesisUtterance | null) => void;
  onStart?: () => void;
  onComplete?: () => void;
  onAllFailed?: () => void;
  cancelDelayMs?: number;
  voicesWaitMs?: number;
  startWatchdogMs?: number;
  maxAttempts?: number;
}

function waitForBrowserVoices(
  synth: SpeechSynthLike,
  timeoutMs: number,
  isActive: () => boolean,
): Promise<SpeechSynthesisVoice[]> {
  try {
    const immediate = synth.getVoices();
    if (immediate.length > 0) return Promise.resolve(immediate);
  } catch {
    return Promise.resolve([]);
  }
  if (!synth.addEventListener || timeoutMs <= 0) {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      try {
        synth.removeEventListener?.("voiceschanged", onChanged);
      } catch {
        // ignore
      }
      if (!isActive()) {
        resolve([]);
        return;
      }
      try {
        resolve(synth.getVoices());
      } catch {
        resolve([]);
      }
    };
    const onChanged = () => finish();
    timer = setTimeout(finish, timeoutMs);
    try {
      synth.addEventListener?.("voiceschanged", onChanged);
    } catch {
      finish();
    }
  });
}

/**
 * Resilient Chromium-safe speechSynthesis runner used ONLY after explicit user
 * opt-in. Fixes cancel()+speak() swallowing, empty initial getVoices(), utterance
 * garbage collection, >15s utterance cutoffs, and silent single-voice failures
 * by rotating automatically through ranked Google/system voices.
 */
export function speakWithBrowserFallbackChain(opts: BrowserFallbackChainOptions): () => void {
  const {
    text,
    lang,
    synth,
    isActive,
    onUtteranceChange,
    onStart,
    onComplete,
    onAllFailed,
    cancelDelayMs = 60,
    voicesWaitMs = 350,
    startWatchdogMs = 900,
    maxAttempts = 4,
  } = opts;
  const createUtterance = opts.createUtterance ?? ((t: string) => new SpeechSynthesisUtterance(t));
  const chunks = splitBrowserSpeechChunks(text, 180);

  let cancelled = false;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const cleanup = () => {
    cancelled = true;
    clearTimers();
    onUtteranceChange?.(null);
  };

  if (chunks.length === 0) {
    onComplete?.();
    return cleanup;
  }

  const stillAlive = () => !cancelled && isActive();

  const begin = () => {
    if (!stillAlive()) return;
    try {
      synth.resume?.();
    } catch {
      // ignore
    }

    void waitForBrowserVoices(synth, voicesWaitMs, stillAlive).then((voices) => {
      if (!stillAlive()) return;

      const prefixes = getLangPrefixes(lang);
      const hasMatchingLangVoice = voices.some((v) =>
        prefixes.some((p) => (v.lang || "").toLowerCase().startsWith(p)),
      );
      const ranked = buildBrowserVoiceCandidates(voices, lang, maxAttempts);

      interface AttemptSpec {
        voice: SpeechSynthesisVoice | null;
        langTag: string;
        pitch: number;
      }

      const attempts: AttemptSpec[] = [];
      // If no matching-language voice is installed, try default synthesis with the
      // text's natural BCP-47 tag first, then step through Google/system voices.
      if (!hasMatchingLangVoice) {
        attempts.push({ voice: null, langTag: langToBcp47(lang), pitch: 1.0 });
      }
      for (const v of ranked) {
        if (attempts.length >= maxAttempts) break;
        attempts.push({ voice: v, langTag: v.lang || langToBcp47(lang), pitch: 1.0 });
      }
      if (attempts.length === 0) {
        attempts.push({ voice: null, langTag: langToBcp47(lang), pitch: 1.0 });
      }

      const playChunksWithSpec = (spec: AttemptSpec, chunkIdx: number, attemptIdx: number) => {
        if (!stillAlive()) return;
        const chunkText = chunks[chunkIdx];
        if (!chunkText) {
          cleanup();
          onComplete?.();
          return;
        }

        let started = false;
        let settled = false;
        const utter = createUtterance(chunkText);
        if (spec.voice) {
          utter.voice = spec.voice;
        }
        utter.lang = spec.langTag;
        utter.rate = 0.96;
        utter.pitch = spec.pitch;
        utter.volume = 1;

        const clearWatchdog = () => {
          if (watchdogTimer !== null) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
        };

        const advanceToNextAttempt = () => {
          if (settled || !stillAlive()) return;
          settled = true;
          clearWatchdog();
          onUtteranceChange?.(null);
          try {
            if (synth.speaking || synth.pending) synth.cancel();
          } catch {
            // ignore
          }
          const nextAttemptIdx = attemptIdx + 1;
          if (nextAttemptIdx < attempts.length) {
            pendingTimer = setTimeout(() => {
              if (!stillAlive()) return;
              try {
                synth.resume?.();
              } catch {
                // ignore
              }
              playChunksWithSpec(attempts[nextAttemptIdx]!, 0, nextAttemptIdx);
            }, cancelDelayMs);
          } else {
            cleanup();
            onAllFailed?.();
          }
        };

        utter.onstart = () => {
          if (settled || !stillAlive()) return;
          started = true;
          clearWatchdog();
          if (chunkIdx === 0) {
            onStart?.();
          }
        };

        utter.onend = () => {
          if (settled || !stillAlive()) return;
          settled = true;
          clearWatchdog();
          if (chunkIdx + 1 < chunks.length) {
            playChunksWithSpec(spec, chunkIdx + 1, attemptIdx);
          } else {
            cleanup();
            onComplete?.();
          }
        };

        utter.onerror = () => {
          if (settled || !stillAlive()) return;
          if (!started && chunkIdx === 0) {
            advanceToNextAttempt();
          } else {
            settled = true;
            clearWatchdog();
            cleanup();
            onComplete?.();
          }
        };

        onUtteranceChange?.(utter);

        if (chunkIdx === 0 && startWatchdogMs > 0) {
          watchdogTimer = setTimeout(() => {
            if (!started && !settled && stillAlive()) {
              advanceToNextAttempt();
            }
          }, startWatchdogMs);
        }

        try {
          synth.resume?.();
          synth.speak(utter);
        } catch {
          advanceToNextAttempt();
        }
      };

      playChunksWithSpec(attempts[0]!, 0, 0);
    });
  };

  try {
    const needsCancel = Boolean(synth.speaking || synth.pending);
    if (needsCancel) {
      synth.cancel();
      pendingTimer = setTimeout(begin, cancelDelayMs);
    } else {
      pendingTimer = setTimeout(begin, 16);
    }
  } catch {
    pendingTimer = setTimeout(begin, 16);
  }

  return cleanup;
}
