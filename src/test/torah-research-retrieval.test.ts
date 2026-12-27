import { describe, expect, it } from 'vitest';
import {
  buildContemporaryHalachicSearchQueries,
  buildFocusedHalachicRefs,
  buildTorahEvidenceMatrix,
  extractTorahResearchQuestions,
  mergeTorahRetrievalOutputs,
  retrieveVerifiedTorahSources,
  type RetrievalOutput,
} from '@/server/torahRetrieval';

describe('per-question Torah evidence retrieval helpers', () => {
  it('creates separate queries for numbered parts and retains shared context', () => {
    const queries = extractTorahResearchQuestions(
      'שאלת שבת: בדוק את המקורות המבוקשים.\n1. מתי מתקבלת שבת לאחר הדלקת נרות?\n2. מה ההבדל בין מנהג ספרדי לאשכנזי?\n3. האם מותר להמשיך במלאכה?',
    );
    expect(queries).toHaveLength(3);
    expect(queries[0]).toContain('שאלת שבת');
    expect(queries[0]).toContain('מתי מתקבלת שבת');
    expect(queries[1]).toContain('מנהג ספרדי');
    expect(queries[2]).toContain('להמשיך במלאכה');
  });

  it('splits escaped Markdown numbering and bold question lines into five independent searches', () => {
    const query = [
      'შაბათის სანთლების საკითხი — უპასუხე ხუთივე პუნქტს.',
      '1\\. **როდის ითვლება შაბათი მიღებულად სანთლების ანთების შემდეგ?**',
      '2\\. რა განსხვავებაა სეფარდულ და აშკენაზურ წეს-ჩვეულებებს შორის?',
      '3\\. შეუძლია თუ არა ქალს ანთების შემდეგ აკრძალული საქმის გაგრძელება?',
      '4\\. რა მნიშვნელობა აქვს წინასწარ תנאי-ს?',
      '5\\. რა წერია ზუსტად שולחן ערוך או״ח רס״ג סעיף י׳ და משנה ברורה ס״ק מ״ג–מ״ד-ში?',
    ].join('\n');
    const queries = extractTorahResearchQuestions(query);
    expect(queries).toHaveLength(5);
    expect(queries[0]).toContain('შაბათის სანთლების საკითხი');
    expect(queries[0]).toContain('როდის ითვლება შაბათი მიღებულად');
    expect(queries[1]).toContain('სეფარდულ და აშკენაზურ');
    expect(queries[2]).toContain('აკრძალული საქმის გაგრძელება');
    expect(queries[3]).toContain('წინასწარ תנאי');
    expect(queries[4]).toContain('משנה ברורה');
    expect(queries[0]).not.toContain('სეფარდულ და აშკენაზურ');
  });

  it('carries exact source references at the end of the prompt into every subquestion search', () => {
    const query = [
      'გთხოვ, საფუძვლიანი კვლევა ჩაატარე და ხუთივე ქვეკითხვას უპასუხე.',
      '1. როდის ითვლება შაბათი მიღებულად სანთლების ანთების შემდეგ?',
      '2. რა განსხვავებაა სეფარდულ და აშკენაზურ წეს-ჩვეულებებს შორის?',
      '3. შეუძლია თუ არა ქალს ანთების შემდეგ აკრძალული საქმის გაგრძელება?',
      '4. რა მნიშვნელობა აქვს წინასწარ תנאי-ს?',
      '5. რა პრაქტიკული დასკვნა გამომდინარეობს წყაროებიდან?',
      'ზუსტი წყაროები: שולחן ערוך, אורח חיים סימן רס״ג סעיף י׳; משנה ברורה סימן רס״ג סעיפים קטנים מ״ג–מ״ד.',
    ].join('\n');
    const queries = extractTorahResearchQuestions(query);
    expect(queries).toHaveLength(5);
    for (const subquery of queries) {
      expect(subquery).toContain('Shulchan Arukh, Orach Chayim 263:10');
      expect(subquery).toContain('Mishnah Berurah 263:43');
      expect(subquery).toContain('Mishnah Berurah 263:44');
    }
  });

  it('propagates a tradition comparison requirement to every numbered subquestion', () => {
    const queries = extractTorahResearchQuestions([
      'שאלת שבת — compare Sephardic and Ashkenazic customs.',
      '1. מתי מתקבלת שבת לאחר הדלקת נרות?',
      '2. מה ההבדל בין מנהג ספרדי לאשכנזי?',
      '3. האם מותר להמשיך במלאכה?',
    ].join('\n'));
    expect(queries).toHaveLength(3);
    for (const query of queries) {
      expect(query).toContain('Compare Sephardic and Ashkenazic traditions');
    }
  });

  it('selects the exact Shulchan Arukh and Mishnah Berurah passages for Shabbat-candle acceptance', () => {
    expect(buildFocusedHalachicRefs(
      'ქალმა შაბათის სანთლები აანთო და შემდეგ გაახსენდა აკრძალული სამუშაო',
    )).toEqual([
      'Shulchan Arukh, Orach Chayim 263:10',
      'Mishnah Berurah 263:43',
      'Mishnah Berurah 263:44',
    ]);
    expect(buildFocusedHalachicRefs('How do I prepare for Shabbat?')).toEqual([]);
  });

  it('keeps user-requested exact refs and adds the focused candle-acceptance passages', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    await retrieveVerifiedTorahSources({
      query: 'შეამოწმე שולחן ערוך אורח חיים סימן רס״ג סעיף י׳ და შაბათის სანთლების მიღება',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          calls.push(args);
          return { found: false };
        },
      },
    });
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ ref: 'Shulchan Arukh, Orach Chayim 263:10' }),
      expect.objectContaining({ ref: 'Mishnah Berurah 263:43' }),
      expect.objectContaining({ ref: 'Mishnah Berurah 263:44' }),
    ]));
  });

  it('retrieves exact Shabbat-candle acceptance anchors instead of only the generic OC 263:1 concept hit', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    await retrieveVerifiedTorahSources({
      query: 'ქალმა შაბათის სანთლები აანთო და შემდეგ გაახსენდა აკრძალული სამუშაო',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          calls.push(args);
          return { found: false };
        },
      },
    });
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ ref: 'Shulchan Arukh, Orach Chayim 263:10' }),
      expect.objectContaining({ ref: 'Mishnah Berurah 263:43' }),
      expect.objectContaining({ ref: 'Mishnah Berurah 263:44' }),
    ]));
    expect(calls.some((call) => call.ref === 'Shulchan Arukh, Orach Chayim 263:1')).toBe(false);
  });

  it('searches contemporary Sephardic authorities for Shabbat candle questions without asserting they were found', () => {
    const queries = buildContemporaryHalachicSearchQueries(
      'שאלת שבת: מה ההבדל בין מנהג ספרדי לאשכנזי בהדלקת נרות שבת?',
    );
    expect(queries).toHaveLength(7);
    expect(queries[0]).toContain('Yalkut Yosef Kitzur Shulchan Arukh Orach Chayim 263:52');
    expect(queries[1]).toContain('Yalkut Yosef Orach Chayim 263:33');
    expect(queries[2]).toContain('Yabia Omer Orach Chayim 2:16');
    expect(queries[2]).toContain('Yabia Omer');
    expect(queries[3]).toContain('Yechaveh Daat');
    expect(queries[4]).toContain('Chazon Ovadia');
    expect(queries[4]).toContain('Yalkut Yosef');
    expect(queries[5]).toContain('ילקוט יוסף');
    expect(queries[6]).toContain('יביע אומר');
  });

  it('still searches contemporary Sephardic authorities when pgvector already returns four general sources', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    await retrieveVerifiedTorahSources({
      query: 'Compare Sephardic and Ashkenazic customs on an obscure halachic topic',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => Array.from({ length: 4 }, (_, index) => ({
          canonical_ref: 'General source ' + index,
          corpus: 'halacha',
          he_text: 'טקסט מקור ' + index,
          en_text: 'General source text ' + index,
        })),
        sefariaLookup: async (args) => {
          calls.push(args);
          return { found: false };
        },
      },
    });
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ query: 'Yabia Omer Yechaveh Daat Sephardic halacha' }),
      expect.objectContaining({ query: 'Chazon Ovadia Yalkut Yosef Sephardic halacha' }),
    ]));
  });

  it('preserves a retrieved contemporary Sephardic authority when pgvector fills the entire source budget', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Compare Sephardic and Ashkenazic customs on Shabbat candle lighting',
      scope: 'all',
      maxSources: 10,
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => Array.from({ length: 10 }, (_, index) => ({
          canonical_ref: 'General source ' + index,
          corpus: 'halacha',
          he_text: 'טקסט מקור ' + index,
          en_text: 'General source text ' + index,
        })),
        sefariaLookup: async (args) => args.query?.includes('Yalkut Yosef')
          ? {
              found: true,
              ref: 'Yalkut Yosef, Orach Chayim 263:52',
              textHe: 'אין האשה מקבלת שבת בהדלקה בלבד.',
            }
          : { found: false },
      },
    });
    expect(result.sources).toHaveLength(10);
    expect(result.sources.some((source) =>
      source.canonicalRef.includes('Yalkut Yosef') && source.heText?.includes('אין האשה'),
    )).toBe(true);
    expect(result.sources.map((source) => source.sourceId)).toEqual(
      Array.from({ length: 10 }, (_, index) => `S${index + 1}`),
    );
  });

  it('keeps an explicitly requested exact source when pgvector fills the entire source budget', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Explain Shulchan Arukh Orach Chayim 263:10',
      scope: 'all',
      maxSources: 10,
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => Array.from({ length: 10 }, (_, index) => ({
          canonical_ref: 'General source ' + index,
          corpus: 'halacha',
          he_text: 'טקסט מקור ' + index,
          en_text: 'General source text ' + index,
        })),
        sefariaLookup: async (args) => args.ref?.includes('Shulchan Arukh')
          ? {
              found: true,
              ref: 'Shulchan Arukh, Orach Chayim 263:10',
              textHe: 'המדליק נר של שבת מברך.',
            }
          : { found: false },
      },
    });
    expect(result.sources).toHaveLength(10);
    expect(result.sources.some((source) =>
      source.canonicalRef === 'Shulchan Arukh, Orach Chayim 263:10',
    )).toBe(true);
  });

  it('does not add Sephardic-only searches when no Sephardic comparison is requested', () => {
    expect(buildContemporaryHalachicSearchQueries('When does Shabbat begin?')).toEqual([]);
  });

  it('runs a general Sefaria fallback when contemporary Sephardic searches return no text', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    await retrieveVerifiedTorahSources({
      query: 'מנהג ספרדי בהדלקת נרות שבת',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          calls.push(args);
          return { found: false };
        },
      },
    });
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ query: 'Yabia Omer Orach Chayim 2:16 candle lighting Shabbat acceptance' }),
      expect.objectContaining({ query: 'Yalkut Yosef Kitzur Shulchan Arukh Orach Chayim 263:52 woman candle lighting Shabbat acceptance' }),
      expect.objectContaining({ query: 'Yalkut Yosef Orach Chayim 263:33 condition before candle lighting Shabbat' }),
      expect.objectContaining({ query: 'Chazon Ovadia Yalkut Yosef Shabbat candles lighting' }),
    ]));
    expect(calls.some((call) => call.query && !call.query.startsWith('Yabia Omer') && !call.query.startsWith('Chazon Ovadia'))).toBe(true);
  });

  it('runs a general topical fallback when pgvector has sparse evidence and supplemental searches return no text', async () => {
    const calls: Array<{ ref?: string; query?: string }> = [];
    await retrieveVerifiedTorahSources({
      query: 'מנהג ספרדי בהדלקת נרות שבת',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [{
          canonical_ref: 'Shabbat 2a',
          corpus: 'talmud',
          he_text: 'טקסט מקור לבדיקה',
          en_text: 'Source text for testing',
        }],
        sefariaLookup: async (args) => {
          calls.push(args);
          return { found: false };
        },
      },
    });
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ query: 'Yechaveh Daat woman Shabbat candle lighting acceptance' }),
      expect.objectContaining({ query: 'Chazon Ovadia Yalkut Yosef Shabbat candles lighting' }),
    ]));
    expect(calls.some((call) =>
      call.query &&
      !call.query.startsWith('Yabia Omer') &&
      !call.query.startsWith('Chazon Ovadia')
    )).toBe(true);
  });

  it('allocates the limited source budget fairly across five subquestions', () => {
    const outputs: RetrievalOutput[] = Array.from({ length: 5 }, (_, index) => ({
      sources: Array.from({ length: 4 }, (_, depth) => ({
        sourceId: 'S' + (depth + 1),
        corpus: 'halacha' as const,
        canonicalRef: 'Unique source ' + index + ':' + depth,
        book: 'Orach Chayim',
        tradition: 'general' as const,
        rulingKind: 'din' as const,
        sourceUrl: 'https://www.sefaria.org/',
        retrievalOrigin: 'sefaria' as const,
        score: 0.9,
      })),
      pgvectorCount: 0,
      sefariaCount: 4,
      usedFallback: true,
    }));
    const merged = mergeTorahRetrievalOutputs(outputs, 10);
    const matrix = buildTorahEvidenceMatrix(
      ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
      outputs,
      merged,
    );
    expect(merged.sources).toHaveLength(10);
    for (const row of matrix) expect(row).not.toContain('NONE');
  });

  it('maps each subquestion to only the source IDs retrieved for it', () => {
    const source = (canonicalRef: string, sourceId: string) => ({
      sourceId,
      corpus: 'halacha' as const,
      canonicalRef,
      book: 'Orach Chayim',
      tradition: 'general' as const,
      rulingKind: 'din' as const,
      sourceUrl: 'https://www.sefaria.org/',
      retrievalOrigin: canonicalRef.includes('Mishnah') ? 'pgvector' as const : 'sefaria' as const,
      score: 0.9,
    });
    const first = source('Shulchan Arukh, Orach Chayim 263:10', 'S1');
    const second = source('Mishnah Berurah 263:43', 'S2');
    const outputs: RetrievalOutput[] = [
      { sources: [first], pgvectorCount: 0, sefariaCount: 1, usedFallback: true },
      { sources: [second], pgvectorCount: 0, sefariaCount: 1, usedFallback: true },
      { sources: [], pgvectorCount: 0, sefariaCount: 0, usedFallback: true },
    ];
    const merged = mergeTorahRetrievalOutputs(outputs);
    const matrix = buildTorahEvidenceMatrix(['Question one', 'Question two', 'Question three'], outputs, merged);
    expect(matrix[0]).toContain('S1');
    expect(matrix[0]).not.toContain('S2');
    expect(matrix[1]).toContain('S2');
    expect(matrix[1]).not.toContain('S1');
    expect(matrix[2]).toContain('NONE');
    expect(matrix[2]).toContain('do not infer or fabricate');
  });

  it('keeps an unnumbered question as one retrieval query', () => {
    expect(extractTorahResearchQuestions('מה הדין בהדלקת נרות שבת?')).toEqual([
      'מה הדין בהדלקת נרות שבת?',
    ]);
  });

  it('deduplicates merged evidence and assigns globally unique source IDs', () => {
    const source = (canonicalRef: string, sourceId: string) => ({
      sourceId,
      corpus: 'halacha' as const,
      canonicalRef,
      book: 'Orach Chayim',
      tradition: 'general' as const,
      rulingKind: 'din' as const,
      sourceUrl: 'https://www.sefaria.org/',
      retrievalOrigin: canonicalRef.includes('Mishnah') ? 'pgvector' as const : 'sefaria' as const,
      score: 0.9,
    });
    const outputs: RetrievalOutput[] = [
      { sources: [source('Shulchan Arukh, Orach Chayim 263:10', 'S1')], pgvectorCount: 0, sefariaCount: 1, usedFallback: true },
      { sources: [source('Shulchan Arukh, Orach Chayim 263:10', 'S1'), source('Mishnah Berurah 263:43', 'S2')], pgvectorCount: 1, sefariaCount: 1, usedFallback: false },
    ];
    const merged = mergeTorahRetrievalOutputs(outputs);
    expect(merged.sources.map((item) => item.canonicalRef)).toEqual([
      'Shulchan Arukh, Orach Chayim 263:10',
      'Mishnah Berurah 263:43',
    ]);
    expect(merged.sources.map((item) => item.sourceId)).toEqual(['S1', 'S2']);
    expect(merged.pgvectorCount).toBe(1);
    expect(merged.sefariaCount).toBe(1);
    expect(merged.usedFallback).toBe(false);
  });
});
