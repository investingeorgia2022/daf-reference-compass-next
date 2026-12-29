import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';
import {
  FIRST_CHUNK_TIMEOUT_MS,
  STREAM_IDLE_TIMEOUT_MS,
  STREAM_MAX_DURATION_MS,
  TorahProviderError,
  resolveTorahGeminiChain,
  resolveTorahProvider,
  streamTorahAiResponse,
  translateTorahSearchQuery,
} from '../server/torahAiStream';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '../server/torahCitationValidator';
import {
  resetEmbeddingNegativeCacheForTest,
  retrieveVerifiedTorahSources,
} from '../server/torahRetrieval';

function sseGeminiChunk(text: string): Uint8Array {
  return new TextEncoder().encode(
    `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`,
  );
}

function makeSource(overrides: Partial<RetrievedTorahSource>): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    canonicalRef: 'Mishnah Shabbat 2:1',
    heRef: 'משנה שבת ב׳:א׳',
    book: 'Mishnah Shabbat',
    corpus: 'talmud',
    tradition: 'general',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 30,
    heText: 'במה מדליקין ובמה אין מדליקין.',
    enText: 'With what may one light and with what may one not light.',
    retrievalOrigin: 'sefaria',
    ...overrides,
  } as RetrievedTorahSource;
}

describe('Stage 11.8.5 — Latency & streaming resilience', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetEmbeddingNegativeCacheForTest();
    vi.restoreAllMocks();
  });

  it('orders responsive gemini-flash-lite-latest first in auto mode and honors BYOK fixedModel', () => {
    const autoChain = resolveTorahGeminiChain({
      mode: 'auto',
      fixedModel: 'gemini-flash-latest',
      complexModel: '',
    });
    expect(autoChain[0]).toBe('gemini-flash-lite-latest');
    expect(autoChain).toContain('gemini-flash-latest');

    const fixedChain = resolveTorahGeminiChain({
      mode: 'fixed',
      fixedModel: 'gemini-pro-latest',
      complexModel: '',
    });
    expect(fixedChain[0]).toBe('gemini-pro-latest');

    const req = new Request('https://daf.linguavision.net/api/torah/ask');
    const resolved = resolveTorahProvider(req, 'gemini', { GEMINI_API_KEY: 'sys-test-key' });
    expect(resolved.model).toBe('gemini-flash-lite-latest');
  });

  it('defines distinct first-chunk, idle, and max-duration timeouts', () => {
    expect(FIRST_CHUNK_TIMEOUT_MS).toBeGreaterThanOrEqual(5_000);
    expect(FIRST_CHUNK_TIMEOUT_MS).toBeLessThan(STREAM_IDLE_TIMEOUT_MS);
    expect(STREAM_IDLE_TIMEOUT_MS).toBeLessThan(STREAM_MAX_DURATION_MS);
  });

  it('falls back immediately to the next Gemini model when the primary stalls past firstChunkMs', async () => {
    const calledModels: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const modelMatch = /models\/([^:]+):streamGenerateContent/.exec(url);
      const model = modelMatch?.[1] ?? 'unknown';
      calledModels.push(model);

      if (model === 'gemini-flash-lite-latest') {
        // Simulate hung first model that never responds until aborted
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          });
        });
      }

      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(sseGeminiChunk('Shalom fallback [S1].'));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const chunks: string[] = [];
    let selectedModel = '';
    for await (const c of streamTorahAiResponse({
      provider: {
        provider: 'gemini',
        apiKey: 'test-key',
        source: 'system',
        model: 'gemini-flash-lite-latest',
        geminiUser: {
          key: 'test-key',
          mode: 'auto',
          fixedModel: 'gemini-flash-latest',
          complexModel: '',
        },
      },
      systemPrompt: 'sys',
      history: [],
      question: 'Shabbat 2:1',
      fetchImpl,
      timeouts: { firstChunkMs: 60, idleMs: 120, maxDurationMs: 500 },
      onModelSelected: (m) => {
        selectedModel = m;
      },
    })) {
      chunks.push(c);
    }

    expect(calledModels).toEqual(['gemini-flash-lite-latest', 'gemini-flash-latest']);
    expect(selectedModel).toBe('gemini-flash-latest');
    expect(chunks.join('')).toBe('Shalom fallback [S1].');
  });

  it('keeps an actively streaming Hebrew/Georgian response alive past firstChunkMs', async () => {
    const fetchImpl = vi.fn(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const parts = [
            'משנה שבת ב:א ',
            'דנה בשמנים ',
            'שמדליקים בהם ',
            'בערב שבת [S1].',
          ];
          parts.forEach((p, idx) => {
            setTimeout(() => {
              controller.enqueue(sseGeminiChunk(p));
              if (idx === parts.length - 1) controller.close();
            }, 35 * (idx + 1));
          });
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const chunks: string[] = [];
    for await (const c of streamTorahAiResponse({
      provider: {
        provider: 'gemini',
        apiKey: 'test-key',
        source: 'system',
        model: 'gemini-flash-lite-latest',
        geminiUser: {
          key: 'test-key',
          mode: 'auto',
          fixedModel: 'gemini-flash-latest',
          complexModel: '',
        },
      },
      systemPrompt: 'sys',
      history: [],
      question: 'משנה שבת ב:א',
      fetchImpl,
      // Total stream duration (~140ms) exceeds firstChunkMs (70ms), but idle gap (35ms) stays under idleMs (110ms).
      timeouts: { firstChunkMs: 70, idleMs: 110, maxDurationMs: 500 },
    })) {
      chunks.push(c);
    }

    expect(chunks.join('')).toBe('משנה שבת ב:א דנה בשמנים שמדליקים בהם בערב שבת [S1].');
  });

  it('throws provider_timeout on a mid-stream idle stall (never silently succeeding on partial output)', async () => {
    const fetchImpl = vi.fn(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(sseGeminiChunk('Partial Hebrew start '));
          // Intentionally never enqueue another chunk or close
        },
        cancel() {
          // Cleaned up on abort
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const received: string[] = [];
    await expect(async () => {
      for await (const c of streamTorahAiResponse({
        provider: {
          provider: 'gemini',
          apiKey: 'test-key',
          source: 'system',
          model: 'gemini-flash-lite-latest',
          geminiUser: {
            key: 'test-key',
            mode: 'auto',
            fixedModel: 'gemini-flash-latest',
            complexModel: '',
          },
        },
        systemPrompt: 'sys',
        history: [],
        question: 'משנה שבת ב:א',
        fetchImpl,
        timeouts: { firstChunkMs: 60, idleMs: 80, maxDurationMs: 400 },
      })) {
        received.push(c);
      }
    }).rejects.toThrow(TorahProviderError);

    expect(received).toEqual(['Partial Hebrew start ']);
  });

  it('uses gemini-flash-lite-latest for Georgian query translation in auto mode', async () => {
    const requestedUrls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'הדלקת נרות שבת' }] } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const translated = await translateTorahSearchQuery({
      provider: {
        provider: 'gemini',
        apiKey: 'test-key',
        source: 'system',
        model: 'gemini-flash-latest',
        geminiUser: {
          key: 'test-key',
          mode: 'auto',
          fixedModel: 'gemini-flash-latest',
          complexModel: '',
        },
      },
      query: 'შაბათის სანთლების ანთება',
      scope: 'halacha',
      fetchImpl,
    });

    expect(translated).toBe('הדלקת נרות שבת');
    expect(requestedUrls[0]).toContain('gemini-flash-lite-latest:generateContent');
  });

  it('preserves exact refs and Mechaber/Rema + Sephardi/Ashkenazi attribution across EN/HE/KA validation', () => {
    const sa = makeSource({
      sourceId: 'S1',
      canonicalRef: 'Shulchan Arukh, Orach Chayim 263:1',
      heRef: 'שולחן ערוך אורח חיים רסג:א',
      corpus: 'halacha',
      tradition: 'sephardic',
      rulingKind: 'din',
      authorityRank: 60,
      heText: 'יזהר לעשות נר יפה.',
      enText: 'One should be careful to make a fine lamp.',
    });
    const mb = makeSource({
      sourceId: 'S2',
      canonicalRef: 'Mishnah Berurah 263:1',
      heRef: 'משנה ברורה רסג:א',
      corpus: 'acharonim',
      tradition: 'ashkenazi',
      rulingKind: 'minhag',
      sourceLayer: 'interpretation',
      authorityRank: 75,
      heText: 'מנהג אשכנז להדליק שתי נרות.',
      enText: 'Ashkenazi custom is to light two candles.',
    });

    const raw = [
      'შაბათის სანთლების ანთების წესი ეფუძნება შულხან არუხს [S1] და მიშნა ბრურას [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        confidence: 'high',
        citations: [
          { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
          { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'minhag' },
        ],
        opinions: {
          hasDifference: true,
          sephardic: 'שולחן ערוך / ספרდი: იცავენ მშვენიერ სანთელს [S1].',
          sephardicSourceIds: ['S1'],
          ashkenazi: 'רמ״א / משנה ברורה / אשכנზი: ორი სანთლის ჩვეულება [S2].',
          ashkenaziSourceIds: ['S2'],
        },
        followUps: ['როდის უნდა აინთოს სანთელი?'],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: [sa, mb],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: 2,
    });

    expect(result.verificationStatus).toBe('verified');
    expect(result.citations.map((c) => c.canonicalRef)).toEqual([
      'Shulchan Arukh, Orach Chayim 263:1',
      'Mishnah Berurah 263:1',
    ]);
    expect(result.opinions.sephardicSourceIds).toEqual(['S1']);
    expect(result.opinions.ashkenaziSourceIds).toEqual(['S2']);
    expect(result.opinions.hasDifference).toBe(true);
  });

  it('negative-caches HTTP 404 from deprecated embedding endpoint so subsequent queries skip round-trips', async () => {
    let embedCalls = 0;
    globalThis.fetch = vi.fn(async () => {
      embedCalls += 1;
      return new Response('model not found', { status: 404 });
    }) as typeof fetch;

    const noopPg = vi.fn(async () => []);
    const noopSefaria = vi.fn(async () => ({ found: false }));

    await retrieveVerifiedTorahSources({
      query: 'הלכות שבת במה מדליקין',
      scope: 'halacha',
      searchTermsOverride: 'משנה שבת ב:א',
      geminiApiKey: 'test-key',
      deps: { pgvectorQuery: noopPg, sefariaLookup: noopSefaria },
    });
    await retrieveVerifiedTorahSources({
      query: 'דיני הדלקת נרות שבת',
      scope: 'halacha',
      searchTermsOverride: 'משנה שבת ב:ב',
      geminiApiKey: 'test-key',
      deps: { pgvectorQuery: noopPg, sefariaLookup: noopSefaria },
    });

    expect(embedCalls).toBe(1);
  });
});
