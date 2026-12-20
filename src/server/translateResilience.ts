/**
 * Lightweight, Web-standards-compatible resilience primitives for translation routes:
 * - TTL + LRU in-memory response cache
 * - Bounded concurrency queue with fail-fast saturation errors
 * - Exponential backoff with jitter for transient 429/503/timeout failures
 * - In-flight request deduplication
 *
 * Works identically on Cloudflare Workers, Node.js 22, and Vite SSR.
 */

export const TRANSLATION_GLOSSARY_RULES_VERSION = "georgian-translit-v1";

export class QueueSaturatedError extends Error {
  readonly status = 429;
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds = 5, message = "Translation queue is busy; please retry shortly.") {
    super(message);
    this.name = "QueueSaturatedError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class UpstreamTimeoutError extends Error {
  readonly status = 503;
  readonly retryAfterSeconds = 10;
  constructor(timeoutMs: number) {
    super(`Translation upstream timed out after ${timeoutMs}ms`);
    this.name = "UpstreamTimeoutError";
  }
}

export function normalizeTranslationText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export interface TranslateCacheKeyParts {
  provider: "ai" | "google";
  hebrewOriginal: string;
  englishHint: string;
  sourceLang: string;
  targetLang: string;
  sectionType: string;
  modelScope: string;
  rulesVersion?: string | undefined;
}

export function buildTranslateCacheKey(parts: TranslateCacheKeyParts): string {
  const rules = parts.rulesVersion ?? TRANSLATION_GLOSSARY_RULES_VERSION;
  return JSON.stringify([
    parts.provider,
    parts.modelScope,
    rules,
    parts.sourceLang.trim().toLowerCase(),
    parts.targetLang.trim().toLowerCase(),
    parts.sectionType.trim().toLowerCase(),
    normalizeTranslationText(parts.hebrewOriginal),
    normalizeTranslationText(parts.englishHint),
  ]);
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

export class TtlLruCache<V> {
  private readonly store = new Map<string, CacheEntry<V>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: { maxEntries?: number; ttlMs?: number; now?: () => number } = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 300);
    this.ttlMs = Math.max(1000, options.ttlMs ?? 60 * 60 * 1000);
    this.now = options.now ?? (() => Date.now());
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency for LRU ordering.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, ttlMs = this.ttlMs): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: this.now() + Math.max(1000, ttlMs) });
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

interface Waiter {
  grant: () => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class ConcurrencyLimiter {
  private active = 0;
  private readonly queue: Waiter[] = [];
  private readonly maxConcurrent: number;
  private readonly maxQueue: number;
  private readonly waitTimeoutMs: number;

  constructor(options: { maxConcurrent?: number; maxQueue?: number; waitTimeoutMs?: number } = {}) {
    this.maxConcurrent = Math.max(1, options.maxConcurrent ?? 3);
    this.maxQueue = Math.max(0, options.maxQueue ?? 12);
    this.waitTimeoutMs = Math.max(100, options.waitTimeoutMs ?? 8000);
  }

  get inFlightCount(): number {
    return this.active;
  }

  get queuedCount(): number {
    return this.queue.length;
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve();
    }
    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(new QueueSaturatedError(5, "Translation queue is full; please retry shortly."));
    }
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        grant: () => {
          clearTimeout(waiter.timer);
          this.active += 1;
          resolve();
        },
        reject: (err: Error) => {
          clearTimeout(waiter.timer);
          reject(err);
        },
        timer: setTimeout(() => {
          const idx = this.queue.indexOf(waiter);
          if (idx !== -1) this.queue.splice(idx, 1);
          reject(new QueueSaturatedError(5, "Timed out waiting for a translation slot."));
        }, this.waitTimeoutMs),
      };
      this.queue.push(waiter);
    });
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) {
      next.grant();
    }
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }
}

export class InFlightDeduper<V> {
  private readonly pending = new Map<string, Promise<V>>();

  run(key: string, factory: () => Promise<V>): { promise: Promise<V>; deduped: boolean } {
    const existing = this.pending.get(key);
    if (existing) {
      return { promise: existing, deduped: true };
    }
    const promise = factory().finally(() => {
      this.pending.delete(key);
    });
    this.pending.set(key, promise);
    return { promise, deduped: false };
  }

  get size(): number {
    return this.pending.size;
  }
}

export function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const candidate = (err as { status?: unknown; code?: unknown }).status;
  if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
  const msg = err instanceof Error ? err.message : "";
  const match = msg.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/);
  return match?.[1] ? Number(match[1]) : null;
}

export function isTransientUpstreamError(err: unknown): boolean {
  if (err instanceof UpstreamTimeoutError) return true;
  if (err instanceof Error && err.name === "GeminiBusyError") return true;
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) return true;
  const status = extractHttpStatus(err);
  if (status === 429 || status === 503 || status === 502 || status === 504) return true;
  if (err instanceof Error && /overloaded|unavailable|rate.?limit|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED/i.test(err.message)) {
    return true;
  }
  return false;
}

export function computeBackoffMs(
  attempt: number,
  options: { baseMs?: number; maxMs?: number; random?: () => number } = {},
): number {
  const baseMs = Math.max(10, options.baseMs ?? 300);
  const maxMs = Math.max(baseMs, options.maxMs ?? 2000);
  const rand = options.random ?? Math.random;
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  const jitter = Math.floor(rand() * Math.min(350, exp * 0.6));
  return Math.min(maxMs, exp + jitter);
}

export function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new UpstreamTimeoutError(timeoutMs));
    }, timeoutMs);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RetryFallbackOptions<T> {
  models: readonly string[];
  attemptFn: (model: string, attempt: number) => Promise<T>;
  isValid?: ((value: T) => boolean) | undefined;
  maxRetriesPerModel?: number | undefined;
  maxTotalAttempts?: number | undefined;
  attemptTimeoutMs?: number | undefined;
  baseBackoffMs?: number | undefined;
  maxBackoffMs?: number | undefined;
  sleep?: ((ms: number) => Promise<void>) | undefined;
  random?: (() => number) | undefined;
}

/**
 * Executes a call across an ordered same-project model chain (primary -> lighter fallback),
 * retrying transient 429/503/timeout failures with bounded exponential backoff + jitter.
 * Never retries non-transient errors such as 401 invalid API key or missing config.
 */
export async function withRetryAndFallback<T>(options: RetryFallbackOptions<T>): Promise<T> {
  const models = options.models.filter((m) => m.trim().length > 0);
  if (models.length === 0) {
    throw new Error("No models configured for translation request.");
  }
  const maxRetriesPerModel = Math.max(0, options.maxRetriesPerModel ?? 1);
  const maxTotalAttempts = Math.max(1, options.maxTotalAttempts ?? 3);
  const attemptTimeoutMs = Math.max(500, options.attemptTimeoutMs ?? 12_000);
  const sleep = options.sleep ?? defaultSleep;
  const isValid = options.isValid ?? ((v: T) => Boolean(v));

  let totalAttempts = 0;
  let lastError: unknown;

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx]!;
    for (let retry = 0; retry <= maxRetriesPerModel; retry += 1) {
      if (totalAttempts >= maxTotalAttempts) break;
      totalAttempts += 1;
      try {
        const result = await withTimeout(options.attemptFn(model, retry), attemptTimeoutMs);
        if (isValid(result)) {
          return result;
        }
        lastError = new Error(`Empty translation output from ${model}`);
        // Empty/malformed JSON output: fall through to the next fallback model without wasting backoff delay.
        break;
      } catch (err) {
        lastError = err;
        if (!isTransientUpstreamError(err)) {
          throw err;
        }
        const canRetrySameModel = retry < maxRetriesPerModel && totalAttempts < maxTotalAttempts;
        const canTryNextModel = mIdx + 1 < models.length && totalAttempts < maxTotalAttempts;
        if (!canRetrySameModel && !canTryNextModel) {
          throw err;
        }
        if (canRetrySameModel) {
          await sleep(
            computeBackoffMs(retry, {
              baseMs: options.baseBackoffMs ?? 300,
              maxMs: options.maxBackoffMs ?? 2000,
              ...(options.random ? { random: options.random } : {}),
            }),
          );
        } else {
          break;
        }
      }
    }
  }

  if (lastError !== undefined) throw lastError;
  throw new Error("Translation failed across all configured models.");
}
