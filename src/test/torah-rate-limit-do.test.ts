import { describe, expect, it } from 'vitest';
import { checkTorahGlobalRateLimit } from '@/server/torahAiAuth';
import { readCloudflareRequestEnv } from '@/server/chavrutaRoomStore';
import {
  TorahRateLimitDurableObject,
  type TorahRateLimitState,
} from '@/server/torahRateLimitDO';

class MemoryRateLimitStorage {
  readonly values = new Map<string, unknown>();

  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.values.get(key) as T | undefined;
  }

  async put(key: string, value: unknown): Promise<void> {
    this.values.set(key, structuredClone(value));
  }
}

function makeDo(storage = new MemoryRateLimitStorage()) {
  const state: TorahRateLimitState = { storage };
  return { limiter: new TorahRateLimitDurableObject(state), storage };
}

async function limit(
  limiter: TorahRateLimitDurableObject,
  options: { key?: string; maxRequests?: number; windowMs?: number; now?: number } = {},
) {
  const response = await limiter.fetch(new Request('https://torah-ratelimit.internal/limit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      key: options.key ?? 'guest:127.0.0.1',
      maxRequests: options.maxRequests ?? 2,
      windowMs: options.windowMs ?? 60_000,
      now: options.now ?? 1_000_000,
    }),
  }));
  return { response, body: await response.json() as { allowed?: boolean; retryAfterSec?: number; error?: string } };
}

describe('TorahRateLimitDurableObject', () => {
  it('enforces a sliding window and returns a useful retry delay', async () => {
    const { limiter } = makeDo();
    expect((await limit(limiter)).body).toMatchObject({ allowed: true, retryAfterSec: 0 });
    expect((await limit(limiter, { now: 1_000_100 })).body).toMatchObject({ allowed: true });
    expect((await limit(limiter, { now: 1_000_200 })).body).toMatchObject({ allowed: false, retryAfterSec: 60 });
    expect((await limit(limiter, { now: 1_060_001 })).body).toMatchObject({ allowed: true });
  });

  it('calculates retry time from the oldest timestamp when requests arrive out of order', async () => {
    const { limiter } = makeDo();
    expect((await limit(limiter, { maxRequests: 2, now: 1_000_000 })).body.allowed).toBe(true);
    expect((await limit(limiter, { maxRequests: 2, now: 999_900 })).body.allowed).toBe(true);
    expect((await limit(limiter, { maxRequests: 2, now: 999_950 })).body)
      .toMatchObject({ allowed: false, retryAfterSec: 60 });
  });

  it('persists the shared window when a Durable Object instance is recreated', async () => {
    const storage = new MemoryRateLimitStorage();
    const first = makeDo(storage).limiter;
    expect((await limit(first, { maxRequests: 1 })).body.allowed).toBe(true);

    const restarted = makeDo(storage).limiter;
    expect((await limit(restarted, { maxRequests: 1, now: 1_000_010 })).body)
      .toMatchObject({ allowed: false, retryAfterSec: 60 });
  });

  it('serializes concurrent requests so the configured limit cannot be exceeded', async () => {
    const { limiter } = makeDo();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => limit(limiter, { maxRequests: 5, now: 1_000_000 + i })),
    );
    expect(results.filter((result) => result.body.allowed)).toHaveLength(5);
    expect(results.filter((result) => result.body.allowed === false)).toHaveLength(15);
  });

  it('preserves the Cloudflare Durable Object binding when hydrating request runtime env', async () => {
    const { limiter } = makeDo();
    const namespace = {
      idFromName: (name: string) => ({ toString: () => name }),
      get: () => ({
        fetch: (input: Request | string, init?: RequestInit) =>
          limiter.fetch(typeof input === 'string' ? new Request(input, init) : input),
      }),
    };
    const request = new Request('https://daf.linguavision.net/api/torah/ask');
    Object.defineProperty(request, 'runtime', {
      value: { cloudflare: { env: { TORAH_RATE_LIMITER_DO: namespace } } },
    });

    const runtimeEnv = readCloudflareRequestEnv(request);
    expect(runtimeEnv?.TORAH_RATE_LIMITER_DO).toBe(namespace);
    const result = await checkTorahGlobalRateLimit(
      'torah:user:hydrated',
      1,
      60_000,
      runtimeEnv,
      1_000_000,
    );
    expect(result).toMatchObject({ allowed: true, scope: 'durable_object' });
  });

  it('is selected by the production rate-limit helper and reports durable-object scope', async () => {
    const { limiter } = makeDo();
    const namespace = {
      idFromName: (name: string) => ({ toString: () => name }),
      get: () => ({
        fetch: (input: Request | string, init?: RequestInit) =>
          limiter.fetch(typeof input === 'string' ? new Request(input, init) : input),
      }),
    };
    const env = { TORAH_RATE_LIMITER_DO: namespace };
    const first = await checkTorahGlobalRateLimit('torah:user:test', 1, 60_000, env, 1_000_000);
    const second = await checkTorahGlobalRateLimit('torah:user:test', 1, 60_000, env, 1_000_001);
    expect(first).toMatchObject({ allowed: true, scope: 'durable_object' });
    expect(second).toMatchObject({ allowed: false, scope: 'durable_object' });
  });

  it('fails closed rather than downgrading to isolate memory when a configured Durable Object is unavailable', async () => {
    const env = {
      TORAH_RATE_LIMITER_DO: {
        idFromName: (name: string) => name,
        get: () => ({ fetch: async () => { throw new Error('DO unavailable'); } }),
      },
    };
    const result = await checkTorahGlobalRateLimit('torah:user:outage', 10, 60_000, env, 1_000_000);
    expect(result).toMatchObject({
      allowed: false,
      retryAfterSec: 60,
      scope: 'binding_unavailable',
    });
  });

  it('fails closed when the configured Cloudflare rate-limit binding errors and no fallback is available', async () => {
    const env = {
      TORAH_RATE_LIMITER: { limit: async () => { throw new Error('binding unavailable'); } },
    };
    const result = await checkTorahGlobalRateLimit('torah:user:cf-outage', 10, 60_000, env, 1_000_000);
    expect(result).toMatchObject({
      allowed: false,
      retryAfterSec: 60,
      scope: 'binding_unavailable',
    });
  });

  it('rejects malformed or out-of-range requests', async () => {
    const { limiter } = makeDo();
    const response = await limiter.fetch(new Request('https://torah-ratelimit.internal/limit', {
      method: 'POST',
      body: JSON.stringify({ key: '', maxRequests: 0, windowMs: 1 }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'invalid_rate_limit_parameters' });

    const wrongMethod = await limiter.fetch(new Request('https://torah-ratelimit.internal/limit'));
    expect(wrongMethod.status).toBe(404);
  });
});
