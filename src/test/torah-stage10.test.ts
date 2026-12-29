import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkTorahGlobalRateLimit,
  resetTorahRateLimitsForTest,
} from '@/server/torahAiAuth';
import {
  buildTorahRabbiSystemPrompt,
  isRetryableProviderFailure,
  streamTorahAiResponse,
  TorahProviderError,
  type ResolvedTorahProvider,
} from '@/server/torahAiStream';
import {
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import { retrieveVerifiedTorahSources } from '@/server/torahRetrieval';
import { verifyTorahAdmin } from '@/server/torahPlatformConfig';
import { Route as TtsRoute } from '@/routes/api/talmud/tts';

function sseStream(events: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const e of events) {
        controller.enqueue(enc.encode(e));
      }
      controller.close();
    },
  });
}

function makeGeminiProvider(overrides?: Partial<ResolvedTorahProvider>): ResolvedTorahProvider {
  return {
    provider: 'gemini',
    apiKey: 'test-gemini-key',
    source: 'system',
    model: 'gemini-flash-latest',
    geminiUser: {
      key: 'test-gemini-key',
      mode: 'auto',
      fixedModel: 'gemini-flash-latest',
      complexModel: '',
    },
    ...overrides,
  };
}

function makeOpenAiProvider(overrides?: Partial<ResolvedTorahProvider>): ResolvedTorahProvider {
  return {
    provider: 'openai',
    apiKey: 'test-openai-key',
    source: 'system',
    model: 'gpt-4o-mini',
    ...overrides,
  };
}

describe('Stage 10 — Embedding compatibility & safe fallback', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('keeps text-embedding-004 and vector(768) aligned while DB row count is unverified', () => {
    const retrievalSrc = readFileSync(resolve('src/server/torahRetrieval.ts'), 'utf8');
    const migrationSrc = readFileSync(
      resolve('supabase/migrations/20261223120000_create_torah_ai_rabbi.sql'),
      'utf8',
    );
    expect(retrievalSrc).toContain('models/text-embedding-004:embedContent');
    expect(retrievalSrc).toContain('outputDimensionality: 768');
    expect(retrievalSrc).toContain('values.length === 768');
    expect(migrationSrc).toContain('embedding vector(768)');
    expect(migrationSrc).toContain('query_embedding vector(768)');
  });

  it('rejects mismatched embedding dimensions and accepts exact 768-dim vectors', async () => {
    let capturedDim: number | null = null;
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ embedding: { values: new Array(512).fill(0.01) } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    const badDimResult = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      searchTermsOverride: 'ברכות קריאת שמע',
      geminiApiKey: 'test-key',
      deps: {
        pgvectorQuery: async (p) => {
          capturedDim = p.embedding ? p.embedding.length : null;
          return [];
        },
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          textHe: 'מאימתי קורין את שמע בערבין',
        }),
      },
    });
    expect(capturedDim).toBeNull();
    expect(badDimResult.sources.length).toBe(1);

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ embedding: { values: new Array(768).fill(0.02) } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      searchTermsOverride: 'ברכות קריאת שמע',
      geminiApiKey: 'test-key',
      deps: {
        pgvectorQuery: async (p) => {
          capturedDim = p.embedding ? p.embedding.length : null;
          return [];
        },
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          textHe: 'מאימתי קורין את שמע בערבין',
        }),
      },
    });
    expect(capturedDim).toBe(768);
  });

  it('falls back safely to Sefaria when embedding key is missing or returns HTTP 404', async () => {
    const fetchSpy = vi.fn(async () => new Response('NOT_FOUND', { status: 404 }));
    globalThis.fetch = fetchSpy as typeof fetch;

    const seenEmbeddings: Array<number[] | null> = [];
    const noKeyOut = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      searchTermsOverride: 'ברכות קריאת שמע',
      deps: {
        pgvectorQuery: async (p) => {
          seenEmbeddings.push(p.embedding);
          return [];
        },
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          textHe: 'מאימתי קורין את שמע בערבין',
        }),
      },
    });
    expect(noKeyOut.sources.length).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();

    const http404Out = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      searchTermsOverride: 'ברכות קריאת שמע',
      geminiApiKey: 'test-key',
      deps: {
        pgvectorQuery: async (p) => {
          seenEmbeddings.push(p.embedding);
          return [];
        },
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          textHe: 'מאימתי קורין את שמע בערבין',
        }),
      },
    });
    expect(http404Out.sources.length).toBe(1);
    expect(seenEmbeddings).toEqual([null, null]);
  });
});

describe('Stage 10 — Gemini to OpenAI runtime failover', () => {
  it('classifies only transient upstream errors as retryable', () => {
    expect(isRetryableProviderFailure(new TorahProviderError('limit', 429, 'rate_limited'))).toBe(true);
    expect(isRetryableProviderFailure(new TorahProviderError('down', 503, 'provider_error'))).toBe(true);
    expect(isRetryableProviderFailure(new TorahProviderError('timeout', 504, 'provider_timeout'))).toBe(true);
    expect(isRetryableProviderFailure(new TorahProviderError('empty', 502, 'empty_response'))).toBe(true);

    expect(isRetryableProviderFailure(new TorahProviderError('bad req', 400, 'invalid_input'))).toBe(false);
    expect(isRetryableProviderFailure(new TorahProviderError('unauth', 401, 'invalid_key'))).toBe(false);
    expect(isRetryableProviderFailure(new TorahProviderError('forb', 403, 'byok_invalid_key'))).toBe(false);
    expect(isRetryableProviderFailure(new TorahProviderError('byok limit', 429, 'byok_quota_exceeded'))).toBe(false);
  });

  it('fails over from Gemini 429/503/504 to OpenAI without duplicate output', async () => {
    for (const status of [429, 503, 504]) {
      const selected: Array<{ provider: string; model: string }> = [];
      const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('generativelanguage.googleapis.com')) {
          return new Response(`upstream ${status}`, { status });
        }
        return new Response(
          sseStream([
            'data: {"choices":[{"delta":{"content":"Shalom from OpenAI."}}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      }) as typeof fetch;

      const chunks: string[] = [];
      for await (const chunk of streamTorahAiResponse({
        provider: makeGeminiProvider(),
        fallbackProvider: makeOpenAiProvider(),
        systemPrompt: 'sys',
        history: [],
        question: 'q',
        fetchImpl: mockFetch,
        onProviderSelected: (provider, model) => {
          selected.push({ provider, model });
        },
      })) {
        chunks.push(chunk);
      }

      expect(chunks.join('')).toBe('Shalom from OpenAI.');
      expect(selected.at(-1)).toEqual({ provider: 'openai', model: 'gpt-4o-mini' });
    }
  });

  it('never fails over after partial chunks were emitted or for BYOK/auth errors', async () => {
    let openAiCalled = false;
    const partialFailFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.openai.com')) {
        openAiCalled = true;
        return new Response('', { status: 200 });
      }
      const enc = new TextEncoder();
      let pulled = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (!pulled) {
            pulled = true;
            controller.enqueue(
              enc.encode('data: {"candidates":[{"content":{"parts":[{"text":"Partial "}]}}]}\n\n'),
            );
            return;
          }
          controller.error(new Error('stream dropped'));
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }) as typeof fetch;

    const received: string[] = [];
    await expect(
      (async () => {
        for await (const c of streamTorahAiResponse({
          provider: makeGeminiProvider(),
          fallbackProvider: makeOpenAiProvider(),
          systemPrompt: 'sys',
          history: [],
          question: 'q',
          fetchImpl: partialFailFetch,
        })) {
          received.push(c);
        }
      })(),
    ).rejects.toThrow();
    expect(received).toEqual(['Partial ']);
    expect(openAiCalled).toBe(false);

    // BYOK key must never fail over to system OpenAI
    const byokFetch = vi.fn(async (_input: RequestInfo | URL) => new Response('quota', { status: 429 }));
    await expect(
      (async () => {
        for await (const _ of streamTorahAiResponse({
          provider: makeGeminiProvider({ source: 'byok' }),
          fallbackProvider: makeOpenAiProvider(),
          systemPrompt: 'sys',
          history: [],
          question: 'q',
          fetchImpl: byokFetch as typeof fetch,
        })) {
          // noop
        }
      })(),
    ).rejects.toMatchObject({ status: 429 });
    expect(byokFetch.mock.calls.some(([u]) => String(u).includes('openai.com'))).toBe(false);

    // 401 invalid key must never fail over
    const authFailFetch = vi.fn(async () => new Response('unauth', { status: 401 })) as typeof fetch;
    await expect(
      (async () => {
        for await (const _ of streamTorahAiResponse({
          provider: makeGeminiProvider(),
          fallbackProvider: makeOpenAiProvider(),
          systemPrompt: 'sys',
          history: [],
          question: 'q',
          fetchImpl: authFailFetch,
        })) {
          // noop
        }
      })(),
    ).rejects.toMatchObject({ status: 401 });
    expect(authFailFetch).toHaveBeenCalledTimes(1);
  });
});

describe('Stage 10 — Security hardening', () => {
  beforeEach(() => {
    resetTorahRateLimitsForTest();
  });

  it('enforces global rate limiter bindings, concurrent burst caps, and honest scope reporting', async () => {
    // 1. Concurrent isolate-memory requests enforce exact limit without over-admission
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkTorahGlobalRateLimit('torah:user:concurrent', 3, 60_000, undefined, 1_000_000),
      ),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(results.filter((r) => !r.allowed)).toHaveLength(7);
    expect(results.every((r) => r.scope === 'isolate_memory')).toBe(true);

    // 2. Cloudflare Workers Rate Limiting binding takes priority
    let cfCalls = 0;
    const cfEnv = {
      TORAH_RATE_LIMITER: {
        limit: async () => {
          cfCalls += 1;
          return { success: cfCalls <= 1 };
        },
      },
    };
    const cf1 = await checkTorahGlobalRateLimit('torah:user:cf', 1, 60_000, cfEnv);
    const cf2 = await checkTorahGlobalRateLimit('torah:user:cf', 1, 60_000, cfEnv);
    expect(cf1).toMatchObject({ allowed: true, scope: 'cloudflare_ratelimit' });
    expect(cf2).toMatchObject({ allowed: false, scope: 'cloudflare_ratelimit' });

    // 3. Durable Object binding is used when TORAH_RATE_LIMITER is absent
    const doEnv = {
      TORAH_RATE_LIMITER_DO: {
        idFromName: (name: string) => `id:${name}`,
        get: () => ({
          fetch: async () =>
            new Response(JSON.stringify({ allowed: false, retryAfterSec: 17 }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        }),
      },
    };
    const doRes = await checkTorahGlobalRateLimit('torah:user:do', 5, 60_000, doEnv);
    expect(doRes).toEqual({ allowed: false, retryAfterSec: 17, scope: 'durable_object' });
  });

  it('rejects disallowed Origin on POST /api/talmud/tts for both system-key and BYOK requests', async () => {
    const handlers = TtsRoute.options.server?.handlers as {
      POST: (ctx: { request: Request }) => Promise<Response>;
    };
    const postHandler = handlers.POST;

    const badSystemReq = new Request('https://daf.linguavision.net/api/talmud/tts', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
      },
      body: JSON.stringify({ mode: 'sefaria', text: 'Shalom' }),
    });
    const badSystemRes = await postHandler({ request: badSystemReq } as never);
    expect(badSystemRes.status).toBe(403);
    expect(await badSystemRes.json()).toMatchObject({ error: 'origin_forbidden' });

    const badByokReq = new Request('https://daf.linguavision.net/api/talmud/tts', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        'x-user-gemini-key': 'test-byok-key',
      },
      body: JSON.stringify({ mode: 'sefaria', text: 'Shalom' }),
    });
    const badByokRes = await postHandler({ request: badByokReq } as never);
    expect(badByokRes.status).toBe(403);

    // Approved origin proceeds past origin guard (returns 400 for empty text)
    const okOriginReq = new Request('https://daf.linguavision.net/api/talmud/tts', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://daf.linguavision.net',
      },
      body: JSON.stringify({ mode: 'sefaria', text: '' }),
    });
    const okOriginRes = await postHandler({ request: okOriginReq } as never);
    expect(okOriginRes.status).toBe(400);

    // Server-side request without Origin proceeds past origin guard
    const noOriginReq = new Request('https://daf.linguavision.net/api/talmud/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'sefaria', text: '' }),
    });
    const noOriginRes = await postHandler({ request: noOriginReq } as never);
    expect(noOriginRes.status).toBe(400);
  });

  it('hardens torah_ai_messages UPDATE and DELETE RLS policies in an additive migration', () => {
    const sql = readFileSync(
      resolve('supabase/migrations/20261226100000_stage10_rls_hardening.sql'),
      'utf8',
    );
    expect(sql).toMatch(/for update[\s\S]*using\s*\([\s\S]*torah_ai_sessions[\s\S]*with check\s*\([\s\S]*torah_ai_sessions/i);
    expect(sql).toMatch(/for delete[\s\S]*using\s*\([\s\S]*torah_ai_sessions/i);
  });

  it('verifies allowlisted admin emails without a redundant Supabase Auth getUser call', async () => {
    const originalFetch = globalThis.fetch;
    let authGetUserCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) {
        authGetUserCalls += 1;
        return new Response(
          JSON.stringify({
            id: '11111111-1111-4111-8111-111111111111',
            email: 'admin@example.com',
            email_confirmed_at: '2026-12-24T12:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const req = new Request('https://daf.linguavision.net/api/torah/admin', {
        headers: { Authorization: 'Bearer header.payload.signature' },
      });
      const res = await verifyTorahAdmin(req, {
        SUPABASE_URL: 'https://sefkyueigdnjgiirshll.supabase.co',
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
        TORAH_ADMIN_EMAILS: 'admin@example.com',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.admin.authMode).toBe('env_allowlist');
        expect(res.admin.actorLabel).toBe('admin@example.com');
      }
      expect(authGetUserCalls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Stage 10 — Torah AI accuracy & non-binding ruling guardrails', () => {
  it('preserves halachic categories, Sephardic/Ashkenazi separation, and non-binding stance', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: [],
    });
    expect(prompt).toContain('Din');
    expect(prompt).toContain('Minhag');
    expect(prompt).toContain('Segulah');
    expect(prompt).toContain('Recommended practice');
    expect(prompt).toContain('Disputed');
    expect(prompt).toContain('Sephardic');
    expect(prompt).toContain('Ashkenazic');
    expect(prompt).toContain('never a final Posek');

    const validated = validateAndBuildTorahAnswer({
      rawOutput:
        'RETRIEVED_SOURCES=NONE სანდო წყარო ვერ მოიძებნა. იხილეთ Berakhot 99z. <<<TORAH_META>>>{"confidence":"low","citations":[{"sourceId":"S99","quoteType":"paraphrase"}],"followUps":[]}<<<END_TORAH_META>>>',
      retrievedSources: [],
      lang: 'ka',
      mode: 'qa',
      studyLevel: 'intermediate',
      revealAnswer: false,
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(validated.citations).toHaveLength(0);
    expect(validated.verificationStatus).toBe('insufficient');
    expect(validated.answer).not.toContain('RETRIEVED_SOURCES');
  });
});
