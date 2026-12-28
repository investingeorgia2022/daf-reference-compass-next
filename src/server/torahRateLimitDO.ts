export interface TorahRateLimitStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export interface TorahRateLimitState {
  storage: TorahRateLimitStorage;
}

interface RateLimitRequest {
  key?: unknown;
  maxRequests?: unknown;
  windowMs?: unknown;
  now?: unknown;
}

interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

const STORAGE_KEY = 'torah_rate_limit_timestamps_v1';
const MAX_KEY_LENGTH = 200;
const MAX_REQUESTS = 1_000;
const MAX_WINDOW_MS = 24 * 60 * 60 * 1_000;

/**
 * Shared, persistent rate limiter for Torah AI requests.
 *
 * The Worker maps each user/IP rate-limit key to one deterministic Durable
 * Object ID. All requests for that key are serialized by the DO instance and
 * share the timestamp window across Worker isolates and deployments.
 */
export class TorahRateLimitDurableObject {
  private readonly state: TorahRateLimitState;
  private serial: Promise<void> = Promise.resolve();

  constructor(state: TorahRateLimitState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/limit') {
      return new Response('Not found', { status: 404 });
    }

    let body: RateLimitRequest;
    try {
      const raw = await request.text();
      if (raw.length > 4_096) {
        return this.json({ error: 'request_too_large' }, 413);
      }
      body = JSON.parse(raw) as RateLimitRequest;
    } catch {
      return this.json({ error: 'invalid_json' }, 400);
    }

    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const maxRequests = body.maxRequests;
    const windowMs = body.windowMs;
    const now = typeof body.now === 'number' && Number.isFinite(body.now)
      ? body.now
      : Date.now();

    if (
      !key ||
      key.length > MAX_KEY_LENGTH ||
      typeof maxRequests !== 'number' ||
      !Number.isInteger(maxRequests) ||
      maxRequests < 1 ||
      maxRequests > MAX_REQUESTS ||
      typeof windowMs !== 'number' ||
      !Number.isInteger(windowMs) ||
      windowMs < 1_000 ||
      windowMs > MAX_WINDOW_MS
    ) {
      return this.json({ error: 'invalid_rate_limit_parameters' }, 400);
    }

    try {
      const result = await this.runExclusive(() => this.consume(maxRequests, windowMs, now));
      return this.json(result, 200);
    } catch {
      return this.json({ error: 'rate_limit_storage_unavailable' }, 503);
    }
  }

  private async consume(maxRequests: number, windowMs: number, now: number): Promise<RateLimitResult> {
    const stored = await this.state.storage.get<number[]>(STORAGE_KEY);
    const cutoff = now - windowMs;
    const recent = Array.isArray(stored)
      ? stored.filter((timestamp) =>
          typeof timestamp === 'number' &&
          Number.isFinite(timestamp) &&
          timestamp > cutoff &&
          timestamp <= now + 60_000,
        )
      : [];

    const allowed = recent.length < maxRequests;
    if (allowed) recent.push(now);

    // Persist even rejected requests so expired timestamps are continuously pruned.
    await this.state.storage.put(STORAGE_KEY, recent);

    // Requests can reach the same DO with slightly out-of-order Worker
    // timestamps. Use the true oldest live hit, not insertion order.
    const oldestTimestamp = recent.length > 0 ? Math.min(...recent) : now;
    const retryAfterSec = allowed || recent.length === 0
      ? 0
      : Math.max(1, Math.ceil((oldestTimestamp + windowMs - now) / 1_000));

    return { allowed, retryAfterSec };
  }

  private runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.serial.then(operation, operation);
    this.serial = result.then(() => undefined, () => undefined);
    return result;
  }

  private json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }
}
