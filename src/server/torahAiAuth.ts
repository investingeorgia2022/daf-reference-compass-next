import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function readTorahEnv(name: string, runtimeEnv?: unknown): string {
  if (runtimeEnv && typeof runtimeEnv === 'object') {
    const val = (runtimeEnv as Record<string, unknown>)[name];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  if (typeof process !== 'undefined' && process.env) {
    const val = process.env[name];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return '';
}

export interface VerifiedTorahUser {
  userId: string;
  token: string;
  supabase: SupabaseClient;
}

const rateBuckets = new Map<string, number[]>();

/**
 * Sliding-window in-memory limiter (BEST EFFORT PER WORKER ISOLATE).
 *
 * Architecture note (Stage 3.2 / M6):
 * `wrangler.jsonc` currently only binds `ASSETS` and `CHAVRUTA_ROOMS`
 * (dedicated to single Chavruta live audio/video rooms). It does not define a
 * Workers Rate Limiting binding, KV namespace, dedicated rate-limit Durable Object,
 * or Redis/Upstash backend. Therefore:
 * - Counters reset on isolate cold starts/evictions and are not shared across
 *   concurrent Cloudflare isolates or PoPs.
 * - For strict production-wide limits, configure either:
 *   1. Cloudflare Workers Rate Limiting binding (`ratelimits`) / WAF rules for
 *      zero-storage edge IP throttling, or
 *   2. A dedicated sharded Durable Object / Upstash Redis for global per-user
 *      sliding-window quotas.
 */
export function checkTorahRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now(),
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = now - windowMs;
  const existing = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, existing);
    return { allowed: false, retryAfterSec };
  }
  existing.push(now);
  rateBuckets.set(key, existing);

  // Bound map size to prevent memory growth across long-lived dev processes
  if (rateBuckets.size > 2000) {
    for (const [k, list] of rateBuckets.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function resetTorahRateLimitsForTest(): void {
  rateBuckets.clear();
}

export function getClientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim().slice(0, 64);
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return (xff.split(',')[0] || '').trim().slice(0, 64);
  return 'unknown';
}

function isOpaqueSupabaseKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

function readSupabasePublicConfig(runtimeEnv?: unknown): { url: string; key: string } | null {
  const url =
    readTorahEnv('SUPABASE_URL', runtimeEnv) ||
    readTorahEnv('VITE_SUPABASE_URL', runtimeEnv);
  const key =
    readTorahEnv('SUPABASE_PUBLISHABLE_KEY', runtimeEnv) ||
    readTorahEnv('VITE_SUPABASE_PUBLISHABLE_KEY', runtimeEnv);
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

/**
 * Verifies the Bearer JWT against Supabase Auth and returns a user-scoped client
 * (using the publishable key + user JWT so PostgreSQL RLS policies are enforced).
 * Never falls back to service-role credentials for user-owned sessions or bookmarks.
 */
export async function verifyTorahBearerUser(
  request: Request,
  runtimeEnv?: unknown,
): Promise<{ ok: true; user: VerifiedTorahUser } | { ok: false; status: 401 | 503; code: string; message: string }> {
  const authHeader = (request.headers.get('authorization') || '').trim();
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      code: 'unauthorized',
      message: 'Authentication required. Please sign in with Supabase.',
    };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.split('.').length !== 3) {
    return {
      ok: false,
      status: 401,
      code: 'invalid_token',
      message: 'Invalid authentication token.',
    };
  }

  const config = readSupabasePublicConfig(runtimeEnv);
  if (!config) {
    return {
      ok: false,
      status: 503,
      code: 'supabase_unconfigured',
      message: 'Supabase authentication is not configured on the server.',
    };
  }

  const customFetch: typeof fetch = (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    }
    if (isOpaqueSupabaseKey(config.key) && headers.get('Authorization') === `Bearer ${config.key}`) {
      headers.delete('Authorization');
    }
    headers.set('apikey', config.key);
    return fetch(input, { ...init, headers });
  };

  const supabase = createClient(config.url, config.key, {
    global: {
      fetch: customFetch,
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user?.id) {
      return {
        ok: false,
        status: 401,
        code: 'unauthorized',
        message: 'Session expired or invalid. Please sign in again.',
      };
    }
    return {
      ok: true,
      user: {
        userId: data.user.id,
        token,
        supabase,
      },
    };
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'unauthorized',
      message: 'Could not verify authentication token.',
    };
  }
}

/** Optional auth lookup for routes that allow guests (e.g. POST /api/torah/ask). */
export async function tryVerifyTorahBearerUser(
  request: Request,
  runtimeEnv?: unknown,
): Promise<VerifiedTorahUser | null> {
  const authHeader = (request.headers.get('authorization') || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const result = await verifyTorahBearerUser(request, runtimeEnv);
  return result.ok ? result.user : null;
}

export function isValidUuid(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    raw.trim(),
  );
}
