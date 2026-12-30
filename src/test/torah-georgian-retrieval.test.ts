import { describe, expect, it, vi } from 'vitest';
import {
  buildSefariaSearchQuery,
  extractCandidateRefs,
  hasGeorgianScript,
  matchGeorgianConceptQuery,
  retrieveVerifiedTorahSources,
} from '@/server/torahRetrieval';
import {
  buildTorahRabbiSystemPrompt,
  sanitizeTranslatedSearchQuery,
  translateTorahSearchQuery,
  type ResolvedTorahProvider,
} from '@/server/torahAiStream';
import {
  containsLeakedInternalToken,
  sanitizeLeakedInternalTokens,
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import { runTorahRetrievalWithTranslationFallback } from '@/routes/api/torah/ask';
import type { RetrievedTorahSource } from '@/features/torahAi/torahAiTypes';

const MOCK_PROVIDER: ResolvedTorahProvider = {
  provider: 'gemini',
  apiKey: 'test-key-never-sent',
  source: 'system',
  model: 'gemini-flash-lite-latest',
};

const NO_PROVIDER: ResolvedTorahProvider = {
  provider: 'none',
  apiKey: '',
  source: 'none',
  model: '',
};

const VERIFIED_SAMPLE: RetrievedTorahSource = {
  sourceId: 'S1',
  canonicalRef: 'Shulchan Arukh, Orach Chayim 25:1',
  heRef: 'שולחן ערוך אורח חיים כה א',
  corpus: 'halacha',
  book: 'Shulchan Arukh, Orach Chayim',
  tradition: 'sephardic',
  rulingKind: 'din',
  sourceLayer: 'original',
  authorityRank: 60,
  heText: 'אחר שלבש טלית מצויץ יניח תפילין.',
  enText: 'After putting on the tallit with tzitzit, one puts on tefillin.',
  sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.25.1',
  retrievalOrigin: 'sefaria',
  score: 0.9,
};

describe('Georgian-to-Sefaria retrieval mappings & searchTermsOverride', () => {
  it('maps Georgian Torah, Talmud, Halacha, mitzvah, holiday, prayer, and lifecycle variants', () => {
    expect(hasGeorgianScript('რა წესია თეფილინი?')).toBe(true);
    expect(hasGeorgianScript('Shabbat 2a')).toBe(false);

    // Core preserved mappings
    expect(buildSefariaSearchQuery('რა წესია მეზუზის დაკიდება?', 'halacha')).toBe('');
    expect(buildSefariaSearchQuery('შაბათზე საჭმლის გათბობა', 'halacha')).toBe('');
    expect(buildSefariaSearchQuery('კრიათ შემა საღამოს', 'all')).toBe('');
    expect(buildSefariaSearchQuery('קביעת מזוזה', 'halacha')).toBe('קביעת מזוזה');

    // Spelling/transliteration variants across mitzvot & prayer
    expect(matchGeorgianConceptQuery('თეფილინის დადება')).toContain('tefillin');
    expect(matchGeorgianConceptQuery('ტეფილინი დილით')).toContain('tefillin');
    expect(matchGeorgianConceptQuery('ციცითი და ტალითი')).toContain('tzitzit');
    expect(matchGeorgianConceptQuery('ტალეთის წესი')).toContain('tzitzit');
    expect(matchGeorgianConceptQuery('ნეტილათ იადაიმი')).toContain('netilat yadayim');
    expect(matchGeorgianConceptQuery('ხელების დაბანა პურის წინ')).toContain('netilat yadayim');
    expect(matchGeorgianConceptQuery('ბირკატ ჰამაზონი')).toContain('Birkat Hamazon');
    expect(matchGeorgianConceptQuery('ბირქათ ჰამაზონი')).toContain('Birkat Hamazon');
    expect(matchGeorgianConceptQuery('ქიდუში შაბათზე')).toContain('kiddush');
    expect(matchGeorgianConceptQuery('კიდუში')).toContain('kiddush');
    expect(matchGeorgianConceptQuery('ჰავდალა')).toContain('havdalah');
    expect(matchGeorgianConceptQuery('შაბათის სანთლების ანთება')).toContain('Shabbat candles');
    expect(matchGeorgianConceptQuery('მუკცე')).toContain('muktzeh');
    expect(matchGeorgianConceptQuery('მუქცე')).toContain('muktzeh');
    expect(matchGeorgianConceptQuery('ბრახა ჭამის წინ')).toContain('blessings');
    expect(matchGeorgianConceptQuery('ლაშონ ჰარა')).toContain('lashon hara');
    expect(matchGeorgianConceptQuery('ცედაკა')).toContain('tzedakah');

    // Holidays
    expect(matchGeorgianConceptQuery('პესახის სედერი')).toContain('Pesach');
    expect(matchGeorgianConceptQuery('ფესახი და მაცა')).toContain('Pesach');
    expect(matchGeorgianConceptQuery('სუკოთი და ლულავი')).toContain('sukkah');
    expect(matchGeorgianConceptQuery('სუქოთი და ეთროგი')).toContain('sukkah');
    expect(matchGeorgianConceptQuery('ხანუკა')).toContain('Chanukah');
    expect(matchGeorgianConceptQuery('ჰანუკა')).toContain('Chanukah');
    expect(matchGeorgianConceptQuery('პურიმი და მეგილა')).toContain('Purim');
    expect(matchGeorgianConceptQuery('როშ ჰაშანა და შოფარი')).toContain('Rosh Hashanah');
    expect(matchGeorgianConceptQuery('იომ ქიფური')).toContain('Yom Kippur');
    expect(matchGeorgianConceptQuery('იომ კიფური')).toContain('Yom Kippur');
    expect(matchGeorgianConceptQuery('შავუოთი')).toContain('Shavuot');
    expect(matchGeorgianConceptQuery('თიშა ბეავი')).toContain('Tisha BAv');

    // Lifecycle & corpora
    expect(matchGeorgianConceptQuery('ბრით მილა')).toContain('brit milah');
    expect(matchGeorgianConceptQuery('ქიდუშინი და ქეთუბა')).toContain('marriage');
    expect(matchGeorgianConceptQuery('ბარ მიცვა')).toContain('bar mitzvah');
    expect(matchGeorgianConceptQuery('შივა და გლოვა')).toContain('mourning');
    expect(matchGeorgianConceptQuery('მიკვე')).toContain('mikveh');
    expect(matchGeorgianConceptQuery('გიური')).toContain('conversion');
    expect(matchGeorgianConceptQuery('მიშნა')).toContain('Mishnah');
    expect(matchGeorgianConceptQuery('შულხან არუხი')).toContain('Shulchan Arukh');
    expect(matchGeorgianConceptQuery('რამბამი')).toContain('Mishneh Torah');
    expect(matchGeorgianConceptQuery('იერუშალმი')).toContain('Jerusalem Talmud');
  });

  it('keeps direct-reference extraction active and never turns searchTermsOverride into a source', async () => {
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.ref) {
        return {
          found: true,
          ref: args.ref,
          textHe: 'מאימתי קורין את שמע בערבית',
          textEn: 'From when do we recite Shema in the evening?',
        };
      }
      return { found: false };
    });

    const refs = extractCandidateRefs('რას ამბობს Berakhot 2a?');
    expect(refs).toContain('Berakhot 2a');

    const directResult = await retrieveVerifiedTorahSources({
      query: 'რას ამბობს Berakhot 2a?',
      scope: 'talmud',
      searchTermsOverride: 'נושא אחר לבדיקה',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });
    expect(directResult.sources).toHaveLength(1);
    expect(directResult.sources[0]?.canonicalRef).toBe('Berakhot 2a');
    expect(directResult.sources[0]?.attributionVerified).toBe(false);

    // When Sefaria finds nothing for the override terms, override never enters verified sources
    const emptyResult = await retrieveVerifiedTorahSources({
      query: 'უცნობი თემა',
      scope: 'all',
      searchTermsOverride: 'מונח שאינו קיים',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async () => ({ found: false }),
      },
    });
    expect(emptyResult.sources).toHaveLength(0);

    // Georgian-only override is rejected; the known topic anchor is mapped to Hebrew before search.
    const capturedQueries: string[] = [];
    await retrieveVerifiedTorahSources({
      query: 'მეზუზის დაკიდება',
      scope: 'halacha',
      searchTermsOverride: 'მხოლოდ ქართული ტექსტი',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          if (args.query) capturedQueries.push(args.query);
          return { found: false };
        },
      },
    });
    expect(capturedQueries[0]).toContain('מזוזה');
  });
});

describe('pgvector source provenance is fail-closed', () => {
  it('does not label database-indexed text as a verified primary source without provenance metadata', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'שבת טלטול',
      scope: 'halacha',
      searchTermsOverride: 'שבת טלטול',
      deps: {
        embedQuery: async () => [0.1, 0.2],
        pgvectorQuery: async () => [{
          canonical_ref: 'Shabbat 123a',
          corpus: 'talmud',
          book: 'Shabbat',
          he_text: 'משנה שבת',
          source_url: 'https://www.sefaria.org/Shabbat.123a',
        }],
        sefariaLookup: async () => ({ found: false }),
      },
    });

    const pgvectorSource = result.sources.find((source) => source.retrievalOrigin === 'pgvector');
    expect(pgvectorSource).toBeDefined();
    expect(pgvectorSource?.verificationLevel).toBe('unverified_reference');
    expect(pgvectorSource?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(pgvectorSource?.attributionVerified).toBe(false);
    expect(pgvectorSource?.directCaseMatch).toBe(false);
    expect(pgvectorSource?.conclusionVerified).toBe(false);
  });
});

describe('Sefaria original-language verification', () => {
  it('does not call an English-only translation a verified primary text', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async () => ({
          found: true,
          ref: 'Berakhot 2a',
          verificationStatus: 'verified',
          textEn: 'From when may one recite the evening Shema?',
        }),
      },
    });

    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]?.verificationLevel).toBe('unverified_reference');
    expect(result.sources[0]?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(result.sources[0]?.attributionVerified).toBe(false);
  });
});

describe('Query translation sanitization & fallback orchestrator', () => {
  it('validates concise Hebrew/Aramaic terms and rejects English, mixed, internal, and Georgian outputs', () => {
    expect(sanitizeTranslatedSearchQuery('תפילין מצוות תפילין')).toBe('תפילין מצוות תפילין');
    expect(sanitizeTranslatedSearchQuery('  "מצוות תפילין"  ')).toBe('מצוות תפילין');
    expect(sanitizeTranslatedSearchQuery('query: תפילין מצוות')).toBe('תפילין מצוות');
    expect(sanitizeTranslatedSearchQuery('Orach Chayim 25 tefillin')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('תפילין tefillin')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('RETRIEVED_SOURCES is NONE')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('NONE')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('მხოლოდ ქართული')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('This is a full explanatory sentence with a period.')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('{"query":"tefillin"}')).toBeNull();
    expect(sanitizeTranslatedSearchQuery('a'.repeat(150))).toBeNull();
  });

  it('translateTorahSearchQuery handles success, timeout, unavailable provider, and invalid output', async () => {
    const noProv = await translateTorahSearchQuery({
      provider: NO_PROVIDER,
      query: 'უცნობი ჰალახური კითხვა',
      scope: 'halacha',
    });
    expect(noProv).toBeNull();

    const okRes = await translateTorahSearchQuery({
      provider: MOCK_PROVIDER,
      query: 'როგორია უცნობი რიტუალის წესი?',
      scope: 'halacha',
      fetchImpl: vi.fn(async (_url, init) => {
        const request = JSON.parse(String(init?.body)) as {
          systemInstruction?: { parts?: Array<{ text?: string }> };
        };
        const instructions = request.systemInstruction?.parts?.[0]?.text ?? '';
        expect(instructions).toContain('multilingual classical-Jewish-text retrieval query planner');
        expect(instructions).toContain('standard Hebrew/Aramaic terminology');
        expect(instructions).toContain('Do not invent citations');
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'תפילין מצוות תפילין' }] } }],
          }),
          { status: 200 },
        );
      }),
    });
    expect(okRes).toBe('תפילין מצוות תפילין');

    const badOut = await translateTorahSearchQuery({
      provider: MOCK_PROVIDER,
      query: 'როგორია უცნობი რიტუალის წესი?',
      scope: 'halacha',
      fetchImpl: vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'RETRIEVED_SOURCES is NONE' }] } }],
          }),
          { status: 200 },
        ),
      ),
    });
    expect(badOut).toBeNull();

    const timedOut = await translateTorahSearchQuery({
      provider: MOCK_PROVIDER,
      query: 'როგორია უცნობი რიტუალის წესი?',
      scope: 'halacha',
      timeoutMs: 250,
      fetchImpl: vi.fn(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('AbortError')));
          }),
      ),
    });
    expect(timedOut).toBeNull();
  });

  it('retries once with a distinct classical formulation when the first verified search is empty', async () => {
    let retrievalCount = 0;
    let translationCount = 0;
    const retrieve = vi.fn(async () => {
      retrievalCount += 1;
      return retrievalCount === 1
        ? { sources: [], pgvectorCount: 0, sefariaCount: 0, usedFallback: false }
        : { sources: [VERIFIED_SAMPLE], pgvectorCount: 0, sefariaCount: 1, usedFallback: true };
    });
    const translate = vi.fn(async () => {
      translationCount += 1;
      return translationCount === 1
        ? 'בגד רטוב טלטול שבת'
        : 'בגדים השרויים במים סחיטה הלכה';
    });
    const result = await runTorahRetrievalWithTranslationFallback({
      query: 'Can soaked clothing be moved on Shabbat?',
      scope: 'halacha',
      provider: MOCK_PROVIDER,
      deps: { retrieve, translate },
    });
    expect(translate).toHaveBeenCalledTimes(2);
    expect(translate).toHaveBeenNthCalledWith(2, expect.objectContaining({
      searchPass: 'alternate',
      avoidSearchPhrase: 'בגד רטוב טלטול שבת',
    }));
    expect(retrieve).toHaveBeenNthCalledWith(2, expect.objectContaining({
      searchTermsOverride: 'בגדים השרויים במים סחיטה הלכה',
    }));
    expect(result.sources).toEqual([VERIFIED_SAMPLE]);
  });

  it('runTorahRetrievalWithTranslationFallback covers all trigger & skip conditions', async () => {
    // 1. Triggers translation when Georgian, no explicit ref, 0 initial hits, provider available
    const translateOk = vi.fn(async () => 'תפילין מצוות תפילין');
    const retrieveRetry = vi.fn(async () => ({
      sources: [VERIFIED_SAMPLE],
      pgvectorCount: 0,
      sefariaCount: 1,
      usedFallback: true,
    }));

    const rescued = await runTorahRetrievalWithTranslationFallback({
      query: 'რა იშვიათი წესია მკლავზე თასმის შეკვრისა?',
      scope: 'halacha',
      provider: MOCK_PROVIDER,
      deps: { retrieve: retrieveRetry, translate: translateOk },
    });
    expect(translateOk).toHaveBeenCalledTimes(1);
    expect(retrieveRetry).toHaveBeenCalledTimes(1);
    expect(retrieveRetry).toHaveBeenCalledWith(
      expect.objectContaining({ searchTermsOverride: 'תפילין מצוות תפילין' }),
    );
    expect(retrieveRetry).toHaveBeenCalledWith(
      expect.objectContaining({ allowTopicFallbackMappings: false }),
    );
    expect(rescued.sources).toEqual([VERIFIED_SAMPLE]);

    // 2. Skips translation when provider unavailable
    const translateSkip1 = vi.fn(async () => 'tefillin');
    await runTorahRetrievalWithTranslationFallback({
      query: 'რა იშვიათი წესია?',
      scope: 'halacha',
      provider: NO_PROVIDER,
      deps: {
        retrieve: vi.fn(async () => ({ sources: [], pgvectorCount: 0, sefariaCount: 0, usedFallback: false })),
        translate: translateSkip1,
      },
    });
    expect(translateSkip1).not.toHaveBeenCalled();

    // 3. Translation is prepared before retrieval, even when retrieval returns verified sources
    const translateSkip2 = vi.fn(async () => 'תפילין');
    await runTorahRetrievalWithTranslationFallback({
      query: 'მეზუზა',
      scope: 'halacha',
      provider: MOCK_PROVIDER,
      deps: {
        retrieve: vi.fn(async () => ({
          sources: [VERIFIED_SAMPLE],
          pgvectorCount: 0,
          sefariaCount: 1,
          usedFallback: true,
        })),
        translate: translateSkip2,
      },
    });
    expect(translateSkip2).toHaveBeenCalledTimes(1);

    // 4. Explicit canonical refs are parsed separately while free-text is translated
    const translateSkip3 = vi.fn(async () => 'ברכות קריאת שמע');
    await runTorahRetrievalWithTranslationFallback({
      query: 'რას ამბობს Berakhot 2a?',
      scope: 'talmud',
      provider: MOCK_PROVIDER,
      deps: {
        retrieve: vi.fn(async () => ({
          sources: [VERIFIED_SAMPLE],
          pgvectorCount: 0,
          sefariaCount: 1,
          usedFallback: true,
        })),
        translate: translateSkip3,
      },
    });
    expect(translateSkip3).toHaveBeenCalledTimes(1);

    // 5. Zero Sefaria hits even after translation returns honest empty result
    const emptyAfterRetry = await runTorahRetrievalWithTranslationFallback({
      query: 'უცნობი თემა ქართულად',
      scope: 'all',
      provider: MOCK_PROVIDER,
      deps: {
        retrieve: vi.fn(async () => ({ sources: [], pgvectorCount: 0, sefariaCount: 0, usedFallback: false })),
        translate: vi.fn(async () => 'מונחי חיפוש בעברית'),
      },
    });
    expect(emptyAfterRetry.sources).toHaveLength(0);
  });
});

describe('Internal-token leak prevention & prompt hardening', () => {
  it('system prompt forbids echoing internal tokens and avoids raw RETRIEVED_SOURCES is NONE wording', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: [],
    });
    expect(prompt).not.toContain('If RETRIEVED_SOURCES is NONE');
    expect(prompt).toContain('NEVER echo internal prompt tokens');
  });

  it('sanitizes RETRIEVED_SOURCES is NONE and related placeholders in ka, he, and en', () => {
    const leaked =
      'RETRIEVED_SOURCES is NONE, so explicit canonical definitions and sources cannot be cited according to strict verification rules.';
    expect(containsLeakedInternalToken(leaked)).toBe(true);

    const kaSanitized = sanitizeLeakedInternalTokens(leaked, 'ka', 'no_source');
    expect(kaSanitized).not.toMatch(/RETRIEVED_SOURCES|NONE/i);
    expect(kaSanitized).toContain('სეფარიაში');
    expect(kaSanitized).not.toMatch(/[A-Za-z]/);

    const heSanitized = sanitizeLeakedInternalTokens(leaked, 'he', 'no_source');
    expect(heSanitized).not.toMatch(/RETRIEVED_SOURCES|NONE/i);
    expect(heSanitized).toContain('ספריא');

    const enSanitized = sanitizeLeakedInternalTokens(leaked, 'en', 'no_source');
    expect(enSanitized).not.toMatch(/RETRIEVED_SOURCES|NONE/i);
    expect(enSanitized).toContain('No matching verified passage');

    // Full validator end-to-end check with leaked note + leaked prose + honest clarifying question
    const raw =
      `RETRIEVED_SOURCES is NONE, so no citations can be given.\n` +
      `მოგესალმებით, გთხოვთ დააზუსტოთ ტრაქტატი ან სიმანი.\n` +
      `${TORAH_META_DELIMITER}` +
      JSON.stringify({
        confidence: 'low',
        uncertaintyNote: leaked,
        clarificationQuestion: 'Please specify canonicalRef and sourceId.',
        citations: [],
      }) +
      `${TORAH_META_END_DELIMITER}`;

    const validated = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: [],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(validated.verificationStatus).toBe('insufficient');
    expect(validated.citations).toHaveLength(0);
    expect(validated.answer).not.toMatch(/RETRIEVED_SOURCES|NONE/i);
    expect(validated.answer).toContain('მოგესალმებით');
    expect(validated.uncertaintyNote).not.toMatch(/RETRIEVED_SOURCES|NONE|strict verification rules/i);
    expect(validated.clarificationQuestion).not.toMatch(/canonicalRef|sourceId/i);
    expect(validated.clarificationQuestion).toBeTruthy();
  });
});


describe('Universal multilingual Torah retrieval — topic-independent regression', () => {
  it('does not route an arbitrary Shabbat question to an unrelated canned cooking topic', () => {
    expect(
      matchGeorgianConceptQuery('ტანსაცმელი, რომელიც ჩავარდა წყალში და დასველდა, შაბათს მისი გადატანა შეიძლება თუ არა?'),
    ).toBeNull();
    expect(matchGeorgianConceptQuery('შაბათზე საჭმლის გათბობა')).toBeNull();
  });

  it('uses a fresh translated concept query instead of adding unrelated canned direct references', async () => {
    const directRefs: string[] = [];
    const searchQueries: string[] = [];
    await retrieveVerifiedTorahSources({
      query: 'ტანსაცმელი, რომელიც ჩავარდა წყალში და დასველდა, შაბათს მისი გადატანა შეიძლება თუ არა?',
      scope: 'halacha',
      searchTermsOverride: 'בגדים רטובים טלטול מים סחיטה שבת',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          if (args.ref) directRefs.push(args.ref);
          if (args.query) searchQueries.push(args.query);
          return { found: false };
        },
      },
    });
    expect(directRefs).toEqual([]);
    expect(searchQueries).toEqual(['בגדים רטובים טלטול מים סחיטה שבת']);
  });

  it('uses the same validated Hebrew search-translation path for unrelated Georgian topics', async () => {
    const cases = [
      {
        question: 'ტანსაცმელი, რომელიც ჩავარდა წყალში და დასველდა, შაბათს მისი გადატანა შეიძლება თუ არა?',
        translated: 'בגדים רטובים טלטול מים סחיטה שבת',
      },
      {
        question: 'შეიძლება თუ არა ქათმის რძესთან ერთად მომზადება?',
        translated: 'בשר עוף חלב בישול תערובת',
      },
      {
        question: 'როდის შეიძლება საღამოს ლოცვის წაკითხვა?',
        translated: 'זמן תפילת ערבית קריאת שמע',
      },
      {
        question: 'What is the rule for fixing a mezuzah to a doorpost?',
        translated: 'מזוזה קביעת מזוזה פתח בית',
      },
    ];

    for (const item of cases) {
      const retrieve = vi.fn(async () => ({
        sources: [VERIFIED_SAMPLE],
        pgvectorCount: 0,
        sefariaCount: 1,
        usedFallback: true,
      }));
      const translate = vi.fn(async () => item.translated);
      await runTorahRetrievalWithTranslationFallback({
        query: item.question,
        scope: 'halacha',
        lang: 'ka',
        provider: MOCK_PROVIDER,
        deps: { retrieve, translate },
      });
      expect(translate).toHaveBeenCalledTimes(1);
      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({ searchTermsOverride: item.translated }),
      );
    }
  });
});

