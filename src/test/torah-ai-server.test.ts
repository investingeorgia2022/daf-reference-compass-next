import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  isQuoteSupportedBySource,
  parseRefMetadata,
  safeStreamProseLength,
  sanitizeSefariaUrl,
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '../server/torahCitationValidator';
import {
  buildContemporaryHalachicSearchQueries,
  buildPairedTraditionRefs,
  buildSefariaSearchQuery,
  extractCandidateRefs,
  retrieveVerifiedTorahSources,
} from '../server/torahRetrieval';
import {
  checkTorahRateLimit,
  isValidUuid,
  resetTorahRateLimitsForTest,
  verifyTorahBearerUser,
} from '../server/torahAiAuth';
import {
  resolveTorahProvider,
  reviewTorahAnswerWithGemini,
  streamTorahAiResponse,
  TorahProviderError,
} from '../server/torahAiStream';
import { handleTorahSessionsGet, handleTorahSessionsPost } from '../routes/api/torah/sessions';
import { applyIndependentReviewGate, findMissingRequestedTraditionEvidence, handleTorahAskPost, hasCompleteIndependentClaimAudit, hasSourceGroundedIndependentClaimAudit } from '../routes/api/torah/ask';
import { handleTorahSourcesGet } from '../routes/api/torah/sources';
import { resolveOpenAiModel } from '../server/openaiRouter';
import { parseTorahSseStream } from '../features/torahAi/torahAiClient';
import { lookupSefariaSourceServer } from '../server/chavrutaLiveBridge';
import type { RetrievedTorahSource, TorahSseEvent } from '../features/torahAi/torahAiTypes';

function makeSource(overrides: Partial<RetrievedTorahSource> = {}): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'talmud',
    canonicalRef: 'Berakhot 2a',
    heRef: 'ברכות ב׳ א׳',
    book: 'Berakhot',
    daf: '2a',
    tradition: 'general',
    rulingKind: 'din',
    heText: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִית מִשָּׁעָה שֶׁהַכֹּהֲנִים נִכְנָסִים לֶאֱכוֹל בִּתְרוּמָתָן',
    enText: 'From when do we recite Shema in the evening? From the time that priests enter to eat their terumah.',
    sourceUrl: 'https://www.sefaria.org/Berakhot_2a',
    retrievalOrigin: 'sefaria',
    score: 0.9,
    localTalmud: { tractateId: 'Berakhot', dafId: '2a' },
    ...overrides,
  };
}

  it('accepts a claim only when its cited passage is an exact retrieved-text substring', () => {
    const src = makeSource();
    const excerpt = 'From when do we recite Shema in the evening?';
    const rawOutput = [
      'The evening Shema discussion opens with the question of its time [S1].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        confidence: 'high',
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }],
        claimEvidence: [{ claim: 'The passage asks when evening Shema is recited.', sourceId: 'S1', passageExcerpt: excerpt }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\\n');
    const result = validateAndBuildTorahAnswer({
      rawOutput, retrievedSources: [src], lang: 'en', provider: 'gemini',
      model: 'gemini-flash-latest', pgvectorCount: 0, sefariaCount: 1,
    });
    expect(result.claimEvidence).toHaveLength(1);
    expect(result.claimEvidence[0]?.sourceId).toBe('S1');
    expect(result.verificationStatus).toBe('verified');
  });

  it('downgrades claims whose purported source excerpt is not present in retrieved text', () => {
    const src = makeSource();
    const rawOutput = [
      'The passage establishes a specific final halachic ruling [S1].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        confidence: 'high',
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }],
        claimEvidence: [{ claim: 'The passage establishes a specific final halachic ruling.', sourceId: 'S1', passageExcerpt: 'This fabricated passage does not occur in the source text.' }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\\n');
    const result = validateAndBuildTorahAnswer({
      rawOutput, retrievedSources: [src], lang: 'en', provider: 'gemini',
      model: 'gemini-flash-latest', pgvectorCount: 0, sefariaCount: 1,
    });
    expect(result.claimEvidence).toHaveLength(0);
    expect(result.verificationStatus).toBe('partial');
  });

describe('requested halachic tradition evidence gate', () => {
  it('requires a cited Sephardic authority and does not treat Shulchan Arukh alone as that authority', () => {
    const sources = [
      makeSource({ sourceId: 'S1', canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' }),
      makeSource({ sourceId: 'S2', canonicalRef: 'Rema, Orach Chayim 263:10' }),
      makeSource({ sourceId: 'S3', canonicalRef: 'Yalkut Yosef, Orach Chayim 263:52' }),
    ];
    const question = 'Compare Sephardic and Ashkenazic practice for Shabbat candle lighting.';
    expect(findMissingRequestedTraditionEvidence(question, sources.slice(0, 2), ['S1', 'S2']))
      .toContain('a cited contemporary Sephardic authority');
    expect(findMissingRequestedTraditionEvidence(question, sources, ['S1', 'S2', 'S3']))
      .toEqual([]);
  });

  it('requires every explicitly named contemporary authority to be both retrieved and cited', () => {
    const sources = [
      makeSource({ sourceId: 'S1', canonicalRef: 'Yabia Omer, Orach Chayim 2:16' }),
      makeSource({ sourceId: 'S2', canonicalRef: 'Mishnah Berurah 263:44' }),
    ];
    const question = 'Compare Sephardic and Ashkenazic practice using Yabia Omer and Mishnah Berurah.';
    expect(findMissingRequestedTraditionEvidence(question, sources, ['S2']))
      .toContain('Yabia Omer');
    expect(findMissingRequestedTraditionEvidence(question, sources, ['S1', 'S2']))
      .toEqual([]);
  });

  it('does not activate for questions that do not request a tradition comparison', () => {
    expect(findMissingRequestedTraditionEvidence('When does Shabbat begin?', [], []))
      .toEqual([]);
  });
});

describe('torahCitationValidator', () => {
  it('validates direct quotations strictly and downgrades fabricated quotes to paraphrase', () => {
    const src = makeSource();
    expect(isQuoteSupportedBySource('מאימתי קורין את שמע בערבית', src)).toBe(true);
    expect(isQuoteSupportedBySource('Completely invented Hebrew phrase שלא כתוב בשום מקום', src)).toBe(false);
    expect(isQuoteSupportedBySource('שעה שהכהנים נכנסים לאכול בתרומתן', src)).toBe(true);
    // All words occur in the passage, but this reordered phrase is not a verbatim quotation.
    expect(isQuoteSupportedBySource('לאכול בתרומתן הכהנים נכנסים שעה שה', src)).toBe(false);

    const rawOutput = [
      'საღამოს კრიათ შემა იწყება იმ დროიდან, როცა კოჰენები თერუმას საჭმელად შედიან [S1].',
      'არარსებული წყარო [S99].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        confidence: 'high',
        citations: [
          {
            sourceId: 'S1',
            quoteType: 'direct',
            quotedText: 'מאימתי קורין את שמע בערבית',
            rulingKind: 'din',
          },
          {
            sourceId: 'S99',
            quoteType: 'direct',
            quotedText: 'fake quote',
          },
        ],
        opinions: {
          hasDifference: true,
          sephardic: 'შულხან არუხი განმარტავს ძირითად დროს.',
          ashkenazi: 'რემ״ა და მიშნა ბერურა განმარტავენ ტრადიციას.',
        },
        rulingBreakdown: {
          din: 'კრიათ შემა სავალდებულოა (დინი).',
          minhag: 'გავრცელებული წესი.',
        },
        followUps: ['როდის მთავრდება დრო?'],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: [src],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.citations).toHaveLength(1);
    expect(result.citations[0]?.canonicalRef).toBe('Berakhot 2a');
    expect(result.citations[0]?.quoteType).toBe('direct');
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain('S99');
    expect(result.answer).not.toContain('[S99]');
    expect(result.answer).toContain('[1]');
    expect(result.verificationStatus).toBe('partial');
    expect(result.opinions.hasDifference).toBe(true);
    expect(result.rulingBreakdown.din).toContain('კრიათ შემა');
    expect(result.followUps).toHaveLength(1);
  });

  it('downgrades unverified direct quote text on a real source to paraphrase', () => {
    const src = makeSource();
    const result = validateAndBuildTorahAnswer({
      rawOutput: `Explanation [S1].\n${TORAH_META_DELIMITER}\n{"citations":[{"sourceId":"S1","quoteType":"direct","quotedText":"This quote definitely is not present anywhere in the retrieved passage"}]}\n${TORAH_META_END_DELIMITER}`,
      retrievedSources: [src],
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 1,
      sefariaCount: 0,
    });
    expect(result.citations[0]?.quoteType).toBe('paraphrase');
    expect(result.citations[0]?.quotedText).toBeUndefined();
  });

  it('forces insufficient status and explicit uncertainty when no retrieved passages exist', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'I cannot confirm this from verified sources [S1].',
      retrievedSources: [],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(result.verificationStatus).toBe('insufficient');
    expect(result.citations).toHaveLength(0);
    expect(result.uncertaintyNote).toBeTruthy();
    expect(result.answer).not.toContain('[S1]');
  });

  it('sanitizes unsafe URLs and prevents javascript:/data: links', () => {
    expect(sanitizeSefariaUrl('javascript:alert(1)', 'Berakhot 2a')).toBe(
      'https://www.sefaria.org/Berakhot_2a',
    );
    expect(sanitizeSefariaUrl('data:text/html,<script>', 'Genesis 1:1')).toBe(
      'https://www.sefaria.org/Genesis_1%3A1',
    );
    expect(sanitizeSefariaUrl('https://www.sefaria.org/Shabbat_21b', 'Shabbat 21b')).toBe(
      'https://www.sefaria.org/Shabbat_21b',
    );
  });

  it('parses daf, siman/seif, and local Talmud targets cleanly', () => {
    const talmudMeta = parseRefMetadata('Berakhot 2a');
    expect(talmudMeta.daf).toBe('2a');
    expect(talmudMeta.localTalmud).toEqual({ tractateId: 'Berakhot', dafId: '2a' });

    const saMeta = parseRefMetadata('Shulchan Arukh, Orach Chayim 253:1');
    expect(saMeta.siman).toBe('253');
    expect(saMeta.seif).toBe('1');
  });

  it('holds back partial metadata delimiter prefixes during SSE streaming', () => {
    expect(safeStreamProseLength('Hello world [[TORAH_M')).toBe('Hello world '.length);
    expect(safeStreamProseLength(`Hello world\n${TORAH_META_DELIMITER}{}`)).toBe('Hello world\n'.length);
    expect(safeStreamProseLength('Plain answer text')).toBe('Plain answer text'.length);
  });
});

describe('torahRetrieval hybrid pgvector + Sefaria fallback', () => {
  it('extracts canonical refs and Georgian/Hebrew concept search queries', () => {
    expect(extractCandidateRefs('Compare Berakhot 2a and Orach Chayim 253:1')).toContain('Berakhot 2a');
    expect(buildSefariaSearchQuery('რა წესია მეზუზის დაკიდება?', 'halacha')).toContain('mezuzah');
    expect(buildSefariaSearchQuery('מה הדין של שהיה וחזרה בשבת', 'halacha')).toContain('שהיה');
  });

  it('searches authority-specific Sephardic candle-lighting rulings instead of relying only on Shulchan Arukh', async () => {
    const queries = buildContemporaryHalachicSearchQueries(
      'Compare Sephardic and Ashkenazic practice when a woman remembers forbidden work after Shabbat candle lighting.',
    );
    expect(queries).toContain(
      'Yalkut Yosef Kitzur Shulchan Arukh Orach Chayim 263:52 woman candle lighting Shabbat acceptance',
    );
    expect(queries).toContain(
      'Yalkut Yosef Orach Chayim 263:33 condition before candle lighting Shabbat',
    );
    expect(queries).toContain(
      'Yabia Omer Orach Chayim 2:16 candle lighting Shabbat acceptance',
    );

    const requestedQueries: string[] = [];
    await retrieveVerifiedTorahSources({
      query: 'Compare Sephardic and Ashkenazic practice when a woman remembers forbidden work after Shabbat candle lighting.',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async ({ query }) => {
          if (query) requestedQueries.push(query);
          return { found: false };
        },
      },
    });
    expect(requestedQueries).toEqual(expect.arrayContaining(queries));
  });

  it('falls back seamlessly to live Sefaria when pgvector returns empty or fails', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a evening Shema',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => {
          throw new Error('relation torah_source_chunks does not exist');
        },
        sefariaLookup: async ({ ref }) => ({
          found: true,
          ref: ref || 'Berakhot 2a',
          heRef: 'ברכות ב׳ א׳',
          textHe: 'מאימתי קורין את שמע בערבית',
          textEn: 'From when do we recite Shema in the evening?',
        }),
      },
    });
    expect(result.pgvectorCount).toBe(0);
    expect(result.sefariaCount).toBeGreaterThanOrEqual(1);
    expect(result.usedFallback).toBe(true);
    expect(result.sources[0]?.sourceId).toBe('S1');
    expect(result.sources[0]?.retrievalOrigin).toBe('sefaria');
  });

  it('prefers pgvector rows and deduplicates overlapping Sefaria hits', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [
          {
            canonical_ref: 'Berakhot 2a',
            he_ref: 'ברכות ב׳ א׳',
            corpus: 'talmud',
            book: 'Berakhot',
            daf: '2a',
            he_text: 'מאימתי קורין את שמע בערבית',
            score: 0.92,
          },
        ],
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          heRef: 'ברכות ב׳ א׳',
          textHe: 'duplicate',
        }),
      },
    });
    expect(result.pgvectorCount).toBe(1);
    expect(result.sefariaCount).toBe(0);
    expect(result.sources).toHaveLength(1);
  });
});

describe('provider routing, rate limiting, and streaming error handling', () => {
  beforeEach(() => {
    resetTorahRateLimitsForTest();
  });

  it('allows the configured GPT-6.3 Astra API model and uses the admin model override for system OpenAI', () => {
    expect(resolveOpenAiModel('gpt-6.3-astra')).toBe('gpt-6.3-astra');
    expect(resolveOpenAiModel('unapproved-model')).toBe('gpt-4o');

    const req = new Request('https://daf.linguavision.net/api/torah/ask');
    const provider = resolveTorahProvider(req, 'openai', { OPENAI_API_KEY: 'sk-system-test' }, 'gpt-6.3-astra');
    expect(provider).toMatchObject({ provider: 'openai', source: 'system', model: 'gpt-6.3-astra' });
  });

  it('sends GPT-6.3 Astra compatible streaming parameters through Chat Completions', async () => {
    let requestBody: Record<string, unknown> | null = null;
    let requestHeaders: HeadersInit | undefined;
    const encoder = new TextEncoder();
    const responseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"OK"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      requestHeaders = init?.headers;
      return new Response(responseBody, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    });
    const chunks: string[] = [];
    for await (const chunk of streamTorahAiResponse({
      provider: { provider: 'openai', apiKey: 'sk-test', source: 'system', model: 'gpt-6.3-astra' },
      systemPrompt: 'Study only verified sources.',
      history: [],
      question: 'Test question',
      fetchImpl: fetchMock as unknown as typeof fetch,
    })) chunks.push(chunk);
    expect(chunks.join('')).toBe('OK');
    expect(requestBody).toMatchObject({ model: 'gpt-6.3-astra', stream: true, reasoning_effort: 'high', max_completion_tokens: 10000 });
    expect((requestBody?.['messages'] as Array<{ role: string }>)[0]?.role).toBe('developer');
    expect(requestBody).not.toHaveProperty('temperature');
    expect(requestBody).not.toHaveProperty('max_tokens');
  });

  it('runs the independent Gemini 4 Carbon high-reasoning audit only against retrieved source evidence', async () => {
    let requestedUrl = '';
    let requestBody: Record<string, unknown> | null = null;
    let requestHeaders: HeadersInit | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requestedUrl = String(input);
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      requestHeaders = init?.headers;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Corrected source-grounded answer' }] }, finishReason: 'STOP' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const reviewed = await reviewTorahAnswerWithGemini({
      request: new Request('https://daf.linguavision.net/api/torah/ask'),
      runtimeEnv: { GEMINI_API_KEY: 'AIzaDeveloperKey', GEMINI_VERTEX_API_KEY: 'AIzaVertexKey', GEMINI_VERTEX_PROJECT_ID: 'test-project-123', GEMINI_VERTEX_LOCATION: 'global' },
      question: 'When does Shabbat begin after candle lighting?',
      draft: 'Draft answer [S1].',
      retrievedSources: [makeSource()],
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(reviewed).toBe('Corrected source-grounded answer');
    expect(requestedUrl).toBe('https://aiplatform.googleapis.com/v1/projects/test-project-123/locations/global/publishers/google/models/gemini-4-carbon:generateContent');
    expect(new Headers(requestHeaders).get('x-goog-api-key')).toBe('AIzaVertexKey');
    expect(requestBody?.['generationConfig']).toMatchObject({ temperature: 0.1, maxOutputTokens: 16000, thinkingConfig: { thinkingLevel: 'HIGH' } });
    const contents = requestBody?.['contents'] as Array<{ parts: Array<{ text: string }> }>;
    expect(contents[0]?.parts[0]?.text).toContain('VERIFIED SOURCE PASSAGES');
    expect(contents[0]?.parts[0]?.text).toContain('Berakhot 2a');
    expect(contents[0]?.parts[0]?.text).toContain('Do not introduce any new source');
    expect(contents[0]?.parts[0]?.text).toContain('every substantive proposition in the final answer');
    expect(contents[0]?.parts[0]?.text).toContain('directly entails that exact proposition');
    expect(contents[0]?.parts[0]?.text).toContain('complete sentence or full immediately relevant textual unit');
    expect(contents[0]?.parts[0]?.text).toContain('qualifying words, exceptions, negations, conditions');
    expect(contents[0]?.parts[0]?.text).toContain('Do not infer a broader ruling from a narrower text');
  });

  it('does not reuse the Gemini Developer API key as a Vertex AI credential', async () => {
    const fetchMock = vi.fn();
    const reviewed = await reviewTorahAnswerWithGemini({
      request: new Request('https://daf.linguavision.net/api/torah/ask'),
      runtimeEnv: { GEMINI_API_KEY: 'AIzaDeveloperKey', GEMINI_VERTEX_PROJECT_ID: 'test-project-123' },
      question: 'When does Shabbat begin after candle lighting?',
      draft: 'Draft answer [S1].',
      retrievedSources: [makeSource()],
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(reviewed).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('resolves Gemini BYOK, OpenAI BYOK, or system keys without Lovable AI Gateway', () => {
    const geminiReq = new Request('https://daf.linguavision.net/api/torah/ask', {
      headers: { 'X-User-Gemini-Key': 'AIzaUserKey123' },
    });
    expect(resolveTorahProvider(geminiReq, 'auto', {}).provider).toBe('gemini');
    expect(resolveTorahProvider(geminiReq, 'auto', {}).source).toBe('byok');

    const openAiReq = new Request('https://daf.linguavision.net/api/torah/ask', {
      headers: { 'X-User-OpenAI-Key': 'sk-user-123' },
    });
    expect(resolveTorahProvider(openAiReq, 'openai', {}).provider).toBe('openai');
    expect(resolveTorahProvider(openAiReq, 'auto', {}).provider).toBe('openai');

    const prevGem = process.env['GEMINI_API_KEY'];
    const prevOpen = process.env['OPENAI_API_KEY'];
    delete process.env['GEMINI_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      const emptyReq = new Request('https://daf.linguavision.net/api/torah/ask');
      expect(resolveTorahProvider(emptyReq, 'auto', {}).provider).toBe('none');
    } finally {
      if (prevGem !== undefined) process.env['GEMINI_API_KEY'] = prevGem;
      if (prevOpen !== undefined) process.env['OPENAI_API_KEY'] = prevOpen;
    }
  });

  it('maps Gemini 429 rate-limit and 401 invalid key errors cleanly', async () => {
    const provider = {
      provider: 'gemini' as const,
      apiKey: 'bad-key',
      source: 'byok' as const,
      model: 'gemini-flash-latest',
      geminiUser: {
        key: 'bad-key',
        mode: 'fixed' as const,
        fixedModel: 'gemini-flash-latest',
        complexModel: '',
      },
    };

    await expect(async () => {
      for await (const _ of streamTorahAiResponse({
        provider,
        systemPrompt: 'sys',
        history: [],
        question: 'q',
        fetchImpl: vi.fn(async () => new Response('unauthorized', { status: 401 })) as unknown as typeof fetch,
      })) {
        // consume
      }
    }).rejects.toThrow(TorahProviderError);

    await expect(async () => {
      for await (const _ of streamTorahAiResponse({
        provider,
        systemPrompt: 'sys',
        history: [],
        question: 'q',
        fetchImpl: vi.fn(async () => new Response('quota', { status: 429 })) as unknown as typeof fetch,
      })) {
        // consume
      }
    }).rejects.toMatchObject({ status: 429, code: 'byok_quota_exceeded' });
  });

  it('fails over from a rejected SYSTEM OpenAI key to configured Gemini, but never bypasses BYOK', async () => {
    const systemOpenAi = {
      provider: 'openai' as const,
      apiKey: 'bad-system-key',
      source: 'system' as const,
      model: 'gpt-6.3-astra',
    };
    const systemGemini = {
      provider: 'gemini' as const,
      apiKey: 'good-system-gemini-key',
      source: 'system' as const,
      model: 'gemini-4-argon',
      geminiUser: {
        key: 'good-system-gemini-key',
        mode: 'fixed' as const,
        fixedModel: 'gemini-4-argon',
        complexModel: '',
      },
    };
    const encoder = new TextEncoder();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('api.openai.com')) {
        return new Response('unauthorized', { status: 401 });
      }
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"candidates":[{"content":{"parts":[{"text":"Gemini fallback answer"}]}}]}\n\n'));
            controller.close();
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    });
    const chunks: string[] = [];
    for await (const chunk of streamTorahAiResponse({
      provider: systemOpenAi,
      fallbackProvider: systemGemini,
      systemPrompt: 'Use verified sources only.',
      history: [],
      question: 'Test',
      fetchImpl: fetchMock as unknown as typeof fetch,
    })) chunks.push(chunk);
    expect(chunks.join('')).toContain('Gemini fallback answer');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const byokOpenAi = { ...systemOpenAi, source: 'byok' as const };
    const byokFetch = vi.fn(async () => new Response('unauthorized', { status: 401 }));
    await expect(async () => {
      for await (const _ of streamTorahAiResponse({
        provider: byokOpenAi,
        fallbackProvider: systemGemini,
        systemPrompt: 'sys',
        history: [],
        question: 'q',
        fetchImpl: byokFetch as unknown as typeof fetch,
      })) { /* consume */ }
    }).rejects.toMatchObject({ code: 'byok_invalid_key', status: 401 });
    expect(byokFetch).toHaveBeenCalledTimes(1);
  });

  it('enforces sliding-window rate limits', () => {
    expect(checkTorahRateLimit('ip:1', 2, 60_000, 1000).allowed).toBe(true);
    expect(checkTorahRateLimit('ip:1', 2, 60_000, 2000).allowed).toBe(true);
    const blocked = checkTorahRateLimit('ip:1', 2, 60_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('parses SSE events incrementally from a streamed response', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: retrieval\ndata: {"type":"retrieval","pgvectorCount":0,"sefariaCount":1,"totalRetrieved":1,"sources":[]}\n\n'));
        controller.enqueue(encoder.encode('event: delta\ndata: {"type":"delta","text":"Shalom "}\n\n'));
        controller.enqueue(encoder.encode('event: done\ndata: {"type":"done"}\n\n'));
        controller.close();
      },
    });
    const events: TorahSseEvent[] = [];
    await parseTorahSseStream(new Response(body), (e) => events.push(e));
    expect(events.map((e) => e.type)).toEqual(['retrieval', 'delta', 'done']);
  });
});

describe('/api/torah/* authorization and input validation', () => {
  it('rejects unauthorized GET and POST /api/torah/sessions without valid Bearer JWT', async () => {
    const getRes = await handleTorahSessionsGet(
      new Request('https://daf.linguavision.net/api/torah/sessions'),
    );
    expect(getRes.status).toBe(401);

    const postRes = await handleTorahSessionsPost(
      new Request('https://daf.linguavision.net/api/torah/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'create_session', title: 'Test' }),
      }),
    );
    expect(postRes.status).toBe(401);

    const badToken = await verifyTorahBearerUser(
      new Request('https://daf.linguavision.net/api/torah/sessions', {
        headers: { Authorization: 'Bearer not-a-jwt' },
      }),
    );
    expect(badToken.ok).toBe(false);
    if (!badToken.ok) expect(badToken.status).toBe(401);
  });

  it('rejects cross-origin POST /api/torah/ask and missing question cleanly', async () => {
    const forbidden = await handleTorahAskPost(
      new Request('https://daf.linguavision.net/api/torah/ask', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example.com',
          host: 'daf.linguavision.net',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ question: 'test' }),
      }),
    );
    expect(forbidden.status).toBe(403);

    const emptyQ = await handleTorahAskPost(
      new Request('https://daf.linguavision.net/api/torah/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: '   ' }),
      }),
    );
    expect(emptyQ.status).toBe(400);

    const invalidBearer = await handleTorahAskPost(
      new Request('https://daf.linguavision.net/api/torah/ask', {
        method: 'POST',
        headers: {
          authorization: 'Bearer invalid-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ question: 'When does Shabbat begin?' }),
      }),
    );
    expect(invalidBearer.status).toBe(401);
    await expect(invalidBearer.json()).resolves.toMatchObject({ error: 'unauthorized' });

    const missingSrcQ = await handleTorahSourcesGet(
      new Request('https://daf.linguavision.net/api/torah/sources'),
    );
    expect(missingSrcQ.status).toBe(400);
    expect(isValidUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
  });
});


describe('structured independent claim audit', () => {
  const buildOutput = (status = 'supported', mismatch = false) => {
    const claim = { claim: 'The source establishes the stated time.', sourceId: 'S1', passageExcerpt: 'From when do we recite Shema', status };
    const evidence = { ...claim, ...(mismatch ? { passageExcerpt: 'different passage excerpt' } : {}) };
    return ['Answer text.', TORAH_META_DELIMITER, JSON.stringify({ claimAudit: { claims: [claim] }, claimEvidence: [evidence] }), TORAH_META_END_DELIMITER].join('\n');
  };
  it('accepts a unanimous supported audit bound to the same exact evidence anchor', () => {
    expect(hasCompleteIndependentClaimAudit(buildOutput())).toBe(true);
  });
  it('rejects missing, non-supported, or mismatched claim evidence', () => {
    expect(hasCompleteIndependentClaimAudit('Answer without audit')).toBe(false);
    expect(hasCompleteIndependentClaimAudit(buildOutput('ambiguous'))).toBe(false);
    expect(hasCompleteIndependentClaimAudit(buildOutput('supported', true))).toBe(false);
  });


  it('accepts an independent audit only when each excerpt exists in its identified retrieved source', () => {
    const source = makeSource();
    expect(hasSourceGroundedIndependentClaimAudit(buildOutput(), [source])).toBe(true);
  });

  it('rejects an audit with a fabricated excerpt or unknown source ID', () => {
    const fabricated = buildOutput().replace(
      'From when do we recite Shema',
      'A fabricated passage that is not in the source',
    );
    const unknownSource = buildOutput().replace('"sourceId":"S1"', '"sourceId":"S9"');
    expect(hasSourceGroundedIndependentClaimAudit(fabricated, [makeSource()])).toBe(false);
    expect(hasSourceGroundedIndependentClaimAudit(unknownSource, [makeSource()])).toBe(false);
  });

  it('does not confuse source-text provenance with semantic entailment', () => {
    const misleading = buildOutput().replaceAll(
      'The source establishes the stated time.',
      'The source establishes a final ruling for every community.',
    );
    // This deterministic layer checks only exact excerpt provenance. The separate
    // reviewer must still decide whether the passage entails the broader claim.
    expect(hasSourceGroundedIndependentClaimAudit(misleading, [makeSource()])).toBe(true);
  });

  it('does not allow one evidence anchor to be reused to cover multiple audited claims', () => {
    const repeatedClaim = { claim: 'The source establishes the stated time.', sourceId: 'S1', passageExcerpt: 'From when do we recite Shema', status: 'supported' };
    const unrelatedEvidence = { claim: 'A different claim is supported.', sourceId: 'S2', passageExcerpt: 'Another exact source excerpt' };
    const raw = [
      'Answer text.',
      TORAH_META_DELIMITER,
      JSON.stringify({
        claimAudit: { claims: [repeatedClaim, repeatedClaim] },
        claimEvidence: [repeatedClaim, unrelatedEvidence],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\\n');
    expect(hasCompleteIndependentClaimAudit(raw)).toBe(false);
  });
});

describe('independent halachic review confidence gate', () => {
  it('downgrades citation-only verification when no independent review completed', () => {
    const answer = {
      verificationStatus: 'verified',
      confidenceLabel: 'high',
    } as unknown as import('../features/torahAi/torahAiTypes').TorahStructuredAnswer;
    const result = applyIndependentReviewGate(answer, false, 'ka');
    expect(result.verificationStatus).toBe('partial');
    expect(result.confidenceLabel).toBe('medium');
    expect(result.uncertaintyNote).toContain('დამოუკიდებელი გადახედვა');
  });

  it('preserves verified status after the independent review pass', () => {
    const answer = {
      verificationStatus: 'verified',
      confidenceLabel: 'high',
    } as unknown as import('../features/torahAi/torahAiTypes').TorahStructuredAnswer;
    expect(applyIndependentReviewGate(answer, true, 'ka').verificationStatus).toBe('verified');
  });
});


describe('Sefaria exact-reference safety', () => {
  it('does not turn a failed exact ref into an unrelated free-text search hit', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/texts/')) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
      }
      return new Response(JSON.stringify({
        hits: { hits: [{ _source: { ref: 'Mishnah Berurah 263:1', heRef: 'משנה ברורה' } }] },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const result = await lookupSefariaSourceServer(
      { ref: 'Yabia Omer Orach Chayim 2:16' },
      fetchMock as unknown as typeof fetch,
    );
    expect(result.found).toBe(false);
    expect(result.reason).toBe('source_not_found');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a direct lookup result whose canonical ref differs from the requested ref', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Shulchan Arukh Orach Chayim 263:10',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async ({ ref }) => ref
          ? {
              found: true,
              ref: 'Mishnah Berurah 263:1',
              textHe: 'טקסט שאינו המקור המבוקש',
              textEn: 'This is not the requested passage.',
            }
          : { found: false },
      },
    });
    expect(result.sources.some((source) =>
      source.canonicalRef === 'Shulchan Arukh, Orach Chayim 263:10',
    )).toBe(false);
  });
});


describe('explicit citations do not fall through to broad Sefaria search', () => {
  it('does not accept unrelated topic-search hits when an exact source was requested', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    const result = await retrieveVerifiedTorahSources({
      query: 'Yabia Omer Orach Chayim 2:16',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          calls.push(args);
          if (args.ref) {
            return {
              found: true,
              ref: 'Shulchan Arukh, Orach Chayim 2:1',
              textHe: 'דין לבישת בגדים',
              textEn: 'Rules of dressing.',
            };
          }
          return {
            found: true,
            ref: 'Shulchan Arukh, Orach Chayim 2:1',
            textHe: 'דין לבישת בגדים',
            textEn: 'Rules of dressing.',
          };
        },
      },
    });
    expect(calls.some((call) => Boolean(call.query))).toBe(false);
    expect(extractCandidateRefs('Yabia Omer Orach Chayim 2:16')).toContain('Yabia Omer Orach Chayim 2:16');
    expect(extractCandidateRefs('Yabia Omer Orach Chayim 2:16')).not.toContain('Orach Chayim 2:16');
    expect(buildPairedTraditionRefs(
      ['Yabia Omer Orach Chayim 2:16'],
      'Yabia Omer Orach Chayim 2:16',
      'halacha',
    )).not.toContain('Shulchan Arukh, Orach Chayim 2:1');
    expect(result.sources.some((source) =>
      source.canonicalRef === 'Shulchan Arukh, Orach Chayim 2:1',
    )).toBe(false);
  });
});


describe('exact Shulchan Arukh subsection pairing', () => {
  it('does not add a whole Mishnah Berurah siman for an exact Shulchan Arukh seif request', () => {
    expect(buildPairedTraditionRefs(
      ['Shulchan Arukh, Orach Chayim 263:10'],
      'Shulchan Arukh, Orach Chayim 263:10',
      'halacha',
    )).not.toContain('Mishnah Berurah 263');
  });

  it('still pairs a whole Shulchan Arukh siman with the complementary Mishnah Berurah siman', () => {
    expect(buildPairedTraditionRefs(
      ['Shulchan Arukh, Orach Chayim 263'],
      'Shulchan Arukh, Orach Chayim 263',
      'halacha',
    )).toContain('Mishnah Berurah 263');
  });
});


describe('/api/torah/ask POST/SSE integration', () => {
  it('retrieves evidence, validates the model draft, and emits ordered SSE events', async () => {
    const previousGeminiKey = process.env['GEMINI_API_KEY'];
    process.env['GEMINI_API_KEY'] = 'test-gemini-system-key';
    try {
      const source = makeSource();
      const retrieval = vi.fn(async () => ({
        sources: [source],
        pgvectorCount: 0,
        sefariaCount: 1,
        usedFallback: true,
      }));
      const rawOutput = [
        'The evening Shema is recited from the time the priests enter to eat terumah [S1].',
        TORAH_META_DELIMITER,
        JSON.stringify({
          confidence: 'high',
          citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }],
        }),
        TORAH_META_END_DELIMITER,
      ].join('\n');
      const stream = vi.fn(async function* () {
        yield rawOutput;
      });

      const response = await handleTorahAskPost(
        new Request('https://daf.linguavision.net/api/torah/ask', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': '203.0.113.77',
          },
          body: JSON.stringify({
            question: 'When does evening Shema begin?',
            lang: 'en',
            provider: 'gemini',
          }),
        }),
        {
          retrieve: retrieval as unknown as typeof import('../routes/api/torah/ask').runTorahRetrievalWithTranslationFallback,
          stream: stream as unknown as typeof import('../server/torahAiStream').streamTorahAiResponse,
        },
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      const body = await response.text();
      const events = [...body.matchAll(/^event: ([a-z]+)$/gm)].map((match) => match[1]);
      expect(events).toEqual(['retrieval', 'delta', 'sources', 'done']);
      expect(retrieval).toHaveBeenCalledTimes(1);
      expect(stream).toHaveBeenCalledTimes(1);
      expect(body).toContain('"canonicalRef":"Berakhot 2a"');
      expect(body).toContain('The evening Shema is recited');
      expect(body).toContain('"verificationStatus"');
      expect(body).not.toContain('[[TORAH_META_JSON]]');
    } finally {
      if (previousGeminiKey === undefined) delete process.env['GEMINI_API_KEY'];
      else process.env['GEMINI_API_KEY'] = previousGeminiKey;
    }
  });
});


describe('halachic conflict evidence validation', () => {
  it('keeps a declared conflict only when it cites two verified sources and names two authorities', () => {
    const sources = [
      makeSource({
        sourceId: 'S1',
        canonicalRef: 'Mishnah Berurah 263:43',
        book: 'Mishnah Berurah',
        tradition: 'ashkenazi',
        enText: 'MB verified excerpt about candle lighting.',
      }),
      makeSource({
        sourceId: 'S2',
        canonicalRef: 'Yalkut Yosef, Orach Chayim 263:1',
        book: 'Yalkut Yosef',
        tradition: 'sephardic',
        enText: 'Yalkut verified excerpt about candle lighting.',
      }),
    ];
    const rawOutput = [
      'The two retrieved authorities differ on the stated point [S1] [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }, { sourceId: 'S2', quoteType: 'paraphrase' }],
        conflicts: [{
          topic: 'Shabbat candle lighting',
          authorities: ['Mishnah Berurah', 'Yalkut Yosef'],
          summary: 'The cited authorities present different approaches.',
          sourceIds: ['S1', 'S2'],
          positions: [
            { authority: 'Mishnah Berurah', sourceId: 'S1', position: 'Requires the candles to be lit before the local deadline', passageExcerpt: 'MB verified excerpt about candle lighting.' },
            { authority: 'Yalkut Yosef', sourceId: 'S2', position: 'Permits lighting later under the stated local custom', passageExcerpt: 'Yalkut verified excerpt about candle lighting.' },
          ],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: sources,
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 2,
    });

    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts?.[0]?.sourceIds).toEqual(['S1', 'S2']);
    expect(result.conflicts?.[0]?.authorities).toEqual(['Mishnah Berurah', 'Yalkut Yosef']);
  });

  it('drops a declared conflict supported by only one source or one named authority', () => {
    const rawOutput = [
      'A conflict is asserted [S1].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }],
        conflicts: [{
          topic: 'Unverified dispute',
          authorities: ['One authority only'],
          summary: 'The model claims there is a disagreement.',
          sourceIds: ['S1', 'S99'],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: [makeSource({ sourceId: 'S1' })],
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.conflicts).toBeUndefined();
  });
  it('drops conflict authorities that cannot be matched to the cited works', () => {
    const sources = [
      makeSource({ sourceId: 'S1', canonicalRef: 'Mishnah Berurah 263:43', book: 'Mishnah Berurah' }),
      makeSource({ sourceId: 'S2', canonicalRef: 'Mishnah Berurah 263:44', book: 'Mishnah Berurah' }),
    ];
    const rawOutput = [
      'The cited works allegedly disagree [S1] [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }, { sourceId: 'S2', quoteType: 'paraphrase' }],
        conflicts: [{
          topic: 'Unsupported authority attribution',
          authorities: ['Mishnah Berurah', 'Yalkut Yosef'],
          summary: 'The model attributes a position to an authority absent from the cited works.',
          sourceIds: ['S1', 'S2'],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: sources,
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 2,
    });

    expect(result.conflicts).toBeUndefined();
  });

  it('rejects conflict positions when their excerpts are not exact retrieved passages', () => {
    const sources = [
      makeSource({ sourceId: 'S1', book: 'Mishnah Berurah', canonicalRef: 'Mishnah Berurah 263:43', enText: 'Verified Mishnah Berurah passage on candle lighting timing.' }),
      makeSource({ sourceId: 'S2', book: 'Yalkut Yosef', canonicalRef: 'Yalkut Yosef, Orach Chayim 263:1', enText: 'Verified Yalkut Yosef passage on candle lighting timing.' }),
    ];
    const rawOutput = [
      'The sources are presented as conflicting [S1] [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1' }, { sourceId: 'S2' }],
        conflicts: [{
          topic: 'Candle lighting',
          summary: 'The model claims these positions conflict.',
          positions: [
            { authority: 'Mishnah Berurah', sourceId: 'S1', position: 'Requires lighting before the specified local deadline.', passageExcerpt: 'Invented Mishnah Berurah wording absent from the retrieved passage.' },
            { authority: 'Yalkut Yosef', sourceId: 'S2', position: 'Allows lighting later under a stated custom.', passageExcerpt: 'Verified Yalkut Yosef passage on candle lighting timing.' },
          ],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');
    const result = validateAndBuildTorahAnswer({
      rawOutput, retrievedSources: sources, lang: 'en', provider: 'gemini',
      model: 'test-model', pgvectorCount: 0, sefariaCount: 2,
    });
    expect(result.conflicts).toBeUndefined();
  });

  it('rejects identical position summaries even when authorities and excerpts differ', () => {
    const sources = [
      makeSource({ sourceId: 'S1', book: 'Mishnah Berurah', canonicalRef: 'Mishnah Berurah 263:43', enText: 'Verified Mishnah Berurah passage on candle lighting timing.' }),
      makeSource({ sourceId: 'S2', book: 'Yalkut Yosef', canonicalRef: 'Yalkut Yosef, Orach Chayim 263:1', enText: 'Verified Yalkut Yosef passage on candle lighting timing.' }),
    ];
    const rawOutput = [
      'The sources are presented as conflicting [S1] [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1' }, { sourceId: 'S2' }],
        conflicts: [{
          topic: 'Candle lighting',
          summary: 'The model claims these positions conflict.',
          positions: [
            { authority: 'Mishnah Berurah', sourceId: 'S1', position: 'Lighting must occur before the specified local deadline.', passageExcerpt: 'Verified Mishnah Berurah passage on candle lighting timing.' },
            { authority: 'Yalkut Yosef', sourceId: 'S2', position: 'Lighting must occur before the specified local deadline.', passageExcerpt: 'Verified Yalkut Yosef passage on candle lighting timing.' },
          ],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');
    const result = validateAndBuildTorahAnswer({
      rawOutput, retrievedSources: sources, lang: 'en', provider: 'gemini',
      model: 'test-model', pgvectorCount: 0, sefariaCount: 2,
    });
    expect(result.conflicts).toBeUndefined();
  });


  it('rejects excerpts stitched across separate source-language fields', () => {
    const sources = [
      makeSource({
        sourceId: 'S1', book: 'Mishnah Berurah', canonicalRef: 'Mishnah Berurah 263:43',
        heText: 'A unique boundary fragment', enText: 'another boundary fragment',
      }),
      makeSource({
        sourceId: 'S2', book: 'Yalkut Yosef', canonicalRef: 'Yalkut Yosef, Orach Chayim 263:1',
        heText: '', enText: 'A complete verified Yalkut Yosef passage on candle lighting.',
      }),
    ];
    const rawOutput = [
      'The sources are presented as conflicting [S1] [S2].',
      TORAH_META_DELIMITER,
      JSON.stringify({
        citations: [{ sourceId: 'S1' }, { sourceId: 'S2' }],
        conflicts: [{
          topic: 'Candle lighting',
          summary: 'The model claims these positions conflict.',
          positions: [
            { authority: 'Mishnah Berurah', sourceId: 'S1', position: 'Requires lighting before the specified local deadline.', passageExcerpt: 'boundary fragment another boundary' },
            { authority: 'Yalkut Yosef', sourceId: 'S2', position: 'Allows lighting later under a stated custom.', passageExcerpt: 'A complete verified Yalkut Yosef passage on candle lighting.' },
          ],
        }],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\\n');
    const result = validateAndBuildTorahAnswer({
      rawOutput, retrievedSources: sources, lang: 'en', provider: 'gemini',
      model: 'test-model', pgvectorCount: 0, sefariaCount: 2,
    });
    expect(result.conflicts).toBeUndefined();
  });

});
