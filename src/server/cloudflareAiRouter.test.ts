import { describe, expect, it, vi } from 'vitest';
import { CLOUDFLARE_TORAH_MODEL, resolveCloudflareAiBinding, runCloudflareAiCompletion } from './cloudflareAiRouter';
import { normalizeProviderPreference } from '../features/torahAi/torahAiTypes';
import { runTorahRetrievalWithTranslationFallback } from '../routes/api/torah/ask';
import { buildTorahRabbiSystemPrompt, isRetryableProviderFailure, resolveTorahProvider, streamTorahAiResponse, translateTorahSearchQuery, TorahProviderError } from './torahAiStream';
import { buildSefariaSearchQuery, matchGeorgianConceptQuery, splitConceptQuery } from './torahRetrieval';

describe('Cloudflare Workers AI free fallback adapter', () => {
  it('normalizes paid OpenAI selection back to automatic free routing', () => {
    expect(normalizeProviderPreference('openai')).toBe('openai');
    expect(normalizeProviderPreference('gemini')).toBe('gemini');
  });
  it('resolves only a runtime AI binding with a callable run method', () => {
    expect(resolveCloudflareAiBinding(undefined)).toBeNull();
    expect(resolveCloudflareAiBinding({ AI: {} })).toBeNull();
    const binding = { run: vi.fn(async () => ({ response: 'ok' })) };
    expect(resolveCloudflareAiBinding({ AI: binding })).toBe(binding);
  });

  it('uses the configured open model with non-streaming chat completion arguments', async () => {
    const run = vi.fn(async () => ({ response: 'Verified answer.' }));
    const result = await runCloudflareAiCompletion({
      binding: { run },
      messages: [
        { role: 'system', content: 'Be accurate.' },
        { role: 'user', content: 'Explain the source.' },
      ],
    });
    expect(result).toEqual({ text: 'Verified answer.', model: CLOUDFLARE_TORAH_MODEL });
    expect(run).toHaveBeenCalledWith(CLOUDFLARE_TORAH_MODEL, {
      messages: [
        { role: 'system', content: 'Be accurate.' },
        { role: 'user', content: 'Explain the source.' },
      ],
      stream: false,
      max_tokens: 2800,
      temperature: 0.2,
    });
  });

  it('accepts OpenAI-compatible response shapes', async () => {
    const result = await runCloudflareAiCompletion({
      binding: { run: async () => ({ choices: [{ message: { content: 'Compatible response.' } }] }) },
      model: '@cf/example/model',
      messages: [{ role: 'user', content: 'Hi' }],
    });
    expect(result).toEqual({ text: 'Compatible response.', model: '@cf/example/model' });
  });

  it('fails closed on empty model output', async () => {
    await expect(runCloudflareAiCompletion({
      binding: { run: async () => ({ response: '' }) },
      messages: [{ role: 'user', content: 'Hi' }],
    })).rejects.toThrow('Cloudflare AI returned an empty response.');
  });
  it('selects Cloudflare Workers AI when Gemini is unavailable', () => {
    const binding = { run: vi.fn(async () => ({ response: 'free fallback' })) };
    const provider = resolveTorahProvider(
      new Request('https://daf.linguavision.net/api/torah/ask'),
      'gemini',
      { AI: binding, ALLOW_BYOK: 'false' },
    );
    expect(provider.provider).toBe('cloudflare');
    expect(provider.cloudflareAi).toBe(binding);
  });

  it('never selects a configured paid OpenAI key in free automatic mode', () => {
    const binding = { run: vi.fn(async () => ({ response: 'free fallback' })) };
    const provider = resolveTorahProvider(
      new Request('https://daf.linguavision.net/api/torah/ask'),
      'gemini',
      { AI: binding, OPENAI_API_KEY: 'must-not-be-used', ALLOW_BYOK: 'false' },
    );
    expect(provider.provider).toBe('cloudflare');
  });

  it('fails over from Gemini quota exhaustion to the free Workers AI binding', async () => {
    const binding = { run: vi.fn(async () => ({ response: 'Fallback answer.' })) };
    const chunks: string[] = [];
    const providers: string[] = [];
    const geminiUser = {
      key: 'test-gemini-key',
      mode: 'auto' as const,
      fixedModel: 'gemini-flash-latest',
      complexModel: '',
    };
    for await (const chunk of streamTorahAiResponse({
      provider: {
        provider: 'gemini',
        apiKey: 'test-gemini-key',
        source: 'system',
        model: 'gemini-flash-lite-latest',
        geminiUser,
      },
      fallbackProvider: {
        provider: 'cloudflare',
        apiKey: '',
        source: 'system',
        model: CLOUDFLARE_TORAH_MODEL,
        cloudflareAi: binding,
      },
      systemPrompt: 'Only use verified sources.',
      history: [],
      question: 'Explain the halachic dispute.',
      fetchImpl: async () => new Response('quota', { status: 429 }),
      onProviderSelected: (provider) => providers.push(provider),
      timeouts: { firstChunkMs: 1000, idleMs: 1000, maxDurationMs: 2000 },
    })) {
      chunks.push(chunk);
    }
    expect(chunks.join('')).toBe('Fallback answer.');
    expect(providers).toContain('cloudflare');
    expect(binding.run).toHaveBeenCalledTimes(1);
  });

  it('selects the Gemini Pro tier for deep source-based questions', () => {
    const provider = resolveTorahProvider(
      new Request('https://daf.linguavision.net/api/torah/ask'),
      'gemini',
      { GEMINI_API_KEY: 'test-gemini-key', ALLOW_BYOK: 'false' },
      undefined,
      'deep',
    );
    expect(provider.provider).toBe('gemini');
    expect(provider.model).toBe('gemini-pro-latest');
    expect(provider.qualityTier).toBe('deep');
  });

  it('maps Georgian tevilah questions to both the baseline law and the directly relevant responsum', () => {
    const question = 'საჭიროა თუ არა ღვინის ბოთლის טבילה ხელახლა გამოყენებამდე?';
    const mapped = matchGeorgianConceptQuery(question);
    expect(mapped).toContain('Shulchan Arukh, Yoreh Deah 120');
    expect(mapped).toContain('Igrot Moshe, Yoreh Deah 2:40');
    expect(buildSefariaSearchQuery(question, 'halacha')).toBe(mapped);
    expect(splitConceptQuery(mapped!)).toEqual({
      refs: ['Shulchan Arukh, Yoreh Deah 120', 'Igrot Moshe, Yoreh Deah 2:40'],
      keywords: 'tevilat keilim disposable glass bottle reuse',
    });
  });

  it('does not route a generic bottle question to tevilat keilim', () => {
    expect(matchGeorgianConceptQuery('როგორ შევინახო ღვინო მინის ბოთლში?')).not.toContain('Yoreh Deah 120');
  });

  it('activates the structured, source-exhaustive answer format for deep questions', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: [],
      qualityTier: 'deep',
    });
    expect(prompt).toContain('DEEP, SOURCE-EXHAUSTIVE HALACHIC ANALYSIS MODE');
    expect(prompt).toContain('Never add an authority or citation from model memory');
    expect(prompt).toContain('RESEARCH BEFORE CLARIFICATION');
    expect(prompt).toContain('Do NOT ask the learner to choose a tractate, siman, code, commentator, rabbi, or tradition');
    expect(prompt).toContain('Ask at most ONE concise clarification');
    expect(prompt).not.toContain('ask for the exact tractate, siman, or tradition');
  });

  it('fails over for an invalid server key but never for an invalid user-owned key', () => {
    expect(isRetryableProviderFailure(new TorahProviderError('bad server key', 401, 'server_invalid_key'))).toBe(true);
    expect(isRetryableProviderFailure(new TorahProviderError('bad user key', 401, 'byok_invalid_key'))).toBe(false);
    expect(isRetryableProviderFailure(new TorahProviderError('generic invalid key', 401, 'invalid_key'))).toBe(false);
  });
  it('translates Georgian Sefaria search terms with Cloudflare when no Gemini key exists', async () => {
    const run = vi.fn(async () => ({ response: 'tevilah glass bottle utensils' }));
    const provider = {
      provider: 'cloudflare' as const,
      apiKey: '',
      source: 'system' as const,
      model: CLOUDFLARE_TORAH_MODEL,
      cloudflareAi: { run },
    };
    const translated = await translateTorahSearchQuery({
      provider,
      query: 'საჭიროა თუ არა მინის ბოთლის ტבילה ხელახლა გამოყენებამდე?',
      scope: 'halacha',
      timeoutMs: 1000,
    });
    expect(translated).toBe('tevilah glass bottle utensils');
    expect(run).toHaveBeenCalledWith(CLOUDFLARE_TORAH_MODEL, expect.objectContaining({
      max_tokens: 64,
      stream: false,
    }));
  });

  it('retries Georgian Sefaria query translation through Cloudflare when Gemini translation is unavailable', async () => {
    const emptyRetrieval = { sources: [], pgvectorCount: 0, sefariaCount: 0 };
    const retrieve = vi.fn(async () => emptyRetrieval);
    const translate = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('tevilah glass bottle utensils');
    const fallbackBinding = { run: vi.fn(async () => ({ response: 'unused in mocked translation' })) };

    await runTorahRetrievalWithTranslationFallback({
      query: 'საჭიროა თუ არა მინის ბოთლის ტבילה ხელახლა გამოყენებამდე?',
      scope: 'halacha',
      provider: {
        provider: 'gemini',
        apiKey: 'test-gemini-key',
        source: 'system',
        model: 'gemini-flash-lite-latest',
      },
      fallbackProvider: {
        provider: 'cloudflare',
        apiKey: '',
        source: 'system',
        model: CLOUDFLARE_TORAH_MODEL,
        cloudflareAi: fallbackBinding,
      },
      deps: {
        retrieve: retrieve as never,
        translate: translate as never,
      },
    });

    expect(translate).toHaveBeenCalledTimes(2);
    expect(translate.mock.calls[0][0].provider.provider).toBe('gemini');
    expect(translate.mock.calls[1][0].provider.provider).toBe('cloudflare');
    expect(translate.mock.calls[0][0].timeoutMs).toBe(3_500);
    expect(translate.mock.calls[1][0].timeoutMs).toBe(6_000);
    expect(retrieve).toHaveBeenCalledTimes(2);
  });


});