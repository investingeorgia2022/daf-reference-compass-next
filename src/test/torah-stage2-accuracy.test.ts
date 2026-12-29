import { describe, expect, it } from 'vitest';
import {
  buildPairedTraditionRefs,
  classifySourceLayer,
  computeAuthorityRank,
  extractCandidateRefs,
  normalizeHebrewHalachaRefs,
  normalizeTradition,
  retrieveVerifiedTorahSources,
  sortSourcesByAuthority,
} from '../server/torahRetrieval';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '../server/torahCitationValidator';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';

function makeSource(overrides: Partial<RetrievedTorahSource> = {}): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
    heRef: 'שולחן ערוך, אורח חיים רנ״ג:א׳',
    book: 'Shulchan Arukh, Orach Chayim',
    siman: '253',
    seif: '1',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 60,
    heText: 'כירה שהסיקוה בקש וגבבא נותנים עליה תבשיל',
    enText: 'A stove fueled with straw or stubble may have food placed upon it.',
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim_253%3A1',
    retrievalOrigin: 'sefaria',
    score: 0.75,
    ...overrides,
  };
}

describe('Stage 2 — authoritative retrieval, ranking & Sefaria audit', () => {
  it('extracts Tanakh, Mishnah, Bavli, Yerushalmi, Rambam, Tur, SA/Rema, commentaries & responsa refs', () => {
    const query =
      'Compare Exodus 20:8, Mishnah Shabbat 3:1, Yerushalmi Berakhot 1:1, Tur Orach Chayim 253, Rema Orach Chayim 253:1, Rashi on Berakhot 2a, Igrot Moshe OC 1:96 and Yabia Omer OC 6:22';
    const refs = extractCandidateRefs(query);
    expect(refs.some((r) => /Exodus 20:8/i.test(r))).toBe(true);
    expect(refs.some((r) => /Mishnah Shabbat 3:1/i.test(r))).toBe(true);
    expect(refs.some((r) => /Jerusalem Talmud Berakhot 1:1/i.test(r))).toBe(true);
    expect(refs.some((r) => /Tur Orach Chayim 253/i.test(r))).toBe(true);
    expect(refs.some((r) => /Rashi on Berakhot 2a/i.test(r))).toBe(true);
  });

  it('orders authoritative primary texts ahead of commentaries, responsa, and Kabbalah', () => {
    expect(computeAuthorityRank('Exodus 20:8')).toBeLessThan(computeAuthorityRank('Mishnah Shabbat 3:1'));
    expect(computeAuthorityRank('Mishnah Shabbat 3:1')).toBeLessThan(computeAuthorityRank('Shabbat 36b'));
    expect(computeAuthorityRank('Jerusalem Talmud Berakhot 1:1')).toBeLessThan(
      computeAuthorityRank('Mishneh Torah, Sabbath 3:1'),
    );
    expect(computeAuthorityRank('Mishneh Torah, Sabbath 3:1')).toBeLessThan(
      computeAuthorityRank('Tur Orach Chayim 253'),
    );
    expect(computeAuthorityRank('Tur Orach Chayim 253')).toBeLessThan(
      computeAuthorityRank('Shulchan Arukh, Orach Chayim 253:1'),
    );
    expect(computeAuthorityRank('Shulchan Arukh, Orach Chayim 253:1')).toBeLessThan(
      computeAuthorityRank('Mishnah Berurah 253:1'),
    );
    expect(computeAuthorityRank('Mishnah Berurah 253:1')).toBeLessThan(
      computeAuthorityRank('Igrot Moshe, Orach Chayim 1:96'),
    );
    expect(computeAuthorityRank('Igrot Moshe, Orach Chayim 1:96')).toBeLessThan(
      computeAuthorityRank('Zohar 1:15a'),
    );
  });

  it('classifies original primary sources separately from later interpretations and identifies traditions', () => {
    expect(classifySourceLayer('Exodus 20:8')).toBe('original');
    expect(classifySourceLayer('Berakhot 2a')).toBe('original');
    expect(classifySourceLayer('Shulchan Arukh, Orach Chayim 253:1')).toBe('original');
    expect(classifySourceLayer('Mishnah Berurah 253:1')).toBe('interpretation');
    expect(classifySourceLayer('Rashi on Berakhot 2a')).toBe('interpretation');
    expect(classifySourceLayer('Yabia Omer, Orach Chayim 6:22')).toBe('interpretation');

    expect(normalizeTradition(undefined, 'Yabia Omer, Orach Chayim 6:22')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Kaf HaChaim 253:1')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Igrot Moshe, Orach Chayim 1:96')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Shulchan Arukh HaRav 253:1')).toBe('ashkenazi');
  });

  it('rejects empty Sefaria search hits with no text and pairs Sephardic/Ashkenazi halachic refs', async () => {
    const paired = buildPairedTraditionRefs(
      ['Shulchan Arukh, Orach Chayim 253:1'],
      'How do Sephardic and Ashkenazi rule on Orach Chayim 253:1?',
      'halacha',
    );
    expect(paired).toContain('Mishnah Berurah 253');

    const result = await retrieveVerifiedTorahSources({
      query: 'Orach Chayim 253:1 Shabbat cooking',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async ({ ref }) => {
          if (ref === 'Orach Chayim 253:1') {
            return {
              found: true,
              ref: 'Shulchan Arukh, Orach Chayim 253:1',
              textHe: 'כירה שהסיקוה בקש וגבבא',
            };
          }
          if (ref === 'Mishnah Berurah 253') {
            return {
              found: true,
              ref: 'Mishnah Berurah 253:1',
              textHe: 'משנה ברורה סעיף קטן א',
            };
          }
          // Empty hit must be rejected
          return { found: true, ref: 'Zohar 1:1a' };
        },
      },
    });

    expect(result.sources.some((s) => /Zohar/i.test(s.canonicalRef))).toBe(false);
    expect(result.sources.some((s) => /Shulchan Arukh/i.test(s.canonicalRef))).toBe(true);
    expect(result.sources.some((s) => /Mishnah Berurah/i.test(s.canonicalRef))).toBe(true);

    const sorted = sortSourcesByAuthority(result.sources);
    expect(sorted[0]?.canonicalRef).toContain('Shulchan Arukh');
  });
});

describe('Stage 2 — citation stripping, 5-way classification, conflicts & layers', () => {
  it('strips fabricated prose references, preserves disputed category, conflicts, layers, and tradition sourceIds', () => {
    const sa = makeSource({ sourceId: 'S1', tradition: 'sephardic' });
    const mb = makeSource({
      sourceId: 'S2',
      canonicalRef: 'Mishnah Berurah 253:1',
      book: 'Mishnah Berurah',
      tradition: 'ashkenazi',
      sourceLayer: 'interpretation',
      authorityRank: 70,
      heText: 'והאשכנזים מחמירים בדבר שאינו יבש לגמרי',
      sourceUrl: 'https://www.sefaria.org/Mishnah_Berurah_253%3A1',
    });

    const rawOutput = [
      'According to [S1] Shulchan Arukh, Orach Chayim 253:1, there is a baseline ruling.',
      'Later [S2] Mishnah Berurah 253:1 notes the Ashkenazic stringency.',
      'Also compare with Berakhot 99b and Genesis 99:1.',
      TORAH_META_DELIMITER,
      JSON.stringify({
        confidence: 'high',
        citations: [
          { sourceId: 'S1', quoteType: 'direct', quotedText: 'כירה שהסיקוה בקש וגבבא', rulingKind: 'din' },
          { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'disputed' },
        ],
        opinions: {
          hasDifference: true,
          sephardic: 'Follows Shulchan Arukh baseline.',
          sephardicSourceIds: ['S1', 'S99'],
          ashkenazi: 'Follows Rema / Mishnah Berurah stringency.',
          ashkenaziSourceIds: ['S2'],
        },
        rulingBreakdown: {
          din: 'Core Shabbat warming prohibition.',
          disputed: 'Reheating foods with partial moisture remains disputed between authorities.',
        },
        conflicts: [
          {
            topic: 'Chazarah of semi-liquid foods',
            authorities: ['Shulchan Arukh', 'Mishnah Berurah'],
            summary: 'Different conditions apply for returning pots to the flame.',
            sourceIds: ['S1', 'S2', 'S77'],
          },
        ],
        layerSummary: {
          original: 'Shulchan Arukh sets the stove rule.',
          interpretation: 'Mishnah Berurah details Ashkenazic practice.',
          aiExplanation: 'Summary distinguishing law from later custom.',
        },
        followUps: ['What about dry cooked foods?'],
      }),
      TORAH_META_END_DELIMITER,
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: [sa, mb],
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 2,
    });

    // Unretrieved prose refs are stripped and logged
    expect(result.answer).not.toContain('Berakhot 99b');
    expect(result.answer).not.toContain('Genesis 99:1');
    expect(result.retrievalMeta.droppedProseRefs).toEqual(
      expect.arrayContaining(['Berakhot 99b', 'Genesis 99:1']),
    );
    expect(result.verificationStatus).toBe('partial');

    // Disputed classification & layers preserved
    expect(result.rulingBreakdown.disputed).toContain('disputed');
    expect(result.citations[1]?.rulingKind).toBe('disputed');
    expect(result.citations[0]?.sourceLayer).toBe('original');
    expect(result.citations[1]?.sourceLayer).toBe('interpretation');

    // Fake source IDs stripped from Sephardic/Ashkenazi & conflict records
    expect(result.opinions.sephardicSourceIds).toEqual(['S1']);
    expect(result.opinions.ashkenaziSourceIds).toEqual(['S2']);
    expect(result.conflicts?.[0]?.sourceIds).toEqual(['S1', 'S2']);
    expect(result.layerSummary?.original).toContain('Shulchan Arukh');
    expect(result.layerSummary?.interpretation).toContain('Mishnah Berurah');
    expect(result.layerSummary?.aiExplanation).toContain('Summary');
  });

  it('returns explicit insufficient evidence and a clarifying question when no sources exist', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'Please see Berakhot 99b for details.',
      retrievedSources: [],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(result.verificationStatus).toBe('insufficient');
    expect(result.citations).toHaveLength(0);
    expect(result.answer).not.toContain('Berakhot 99b');
    expect(result.clarificationQuestion).toBeTruthy();
  });

  it('builds Stage 2 system prompt with 5 classifications, 3 layers, and separate tradition rules', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: [makeSource()],
    });
    expect(prompt).toContain('Disputed / unresolved halachic question');
    expect(prompt).toContain('SEPARATELY');
    expect(prompt).toContain('layerSummary');
    expect(prompt).toContain('conflicts');
    expect(prompt).toContain('clarificationQuestion');
    expect(prompt).toContain('layer=original | rank=60');
  });
});

describe('Hebrew halacha citation normalization & Kaf HaChayim structure', () => {
  it('preserves explicit siman-only Hebrew citations without inventing ":1"', () => {
    const simanOnlyCases: ReadonlyArray<[string, string]> = [
      ['שולחן ערוך, אורח חיים, סימן רס״ג', 'Shulchan Arukh, Orach Chayim 263'],
      ['שולחן ערוך אורח חיים סימן תקע״ה', 'Shulchan Arukh, Orach Chayim 575'],
      ['שו״ע או״ח סי׳ רס״ג', 'Shulchan Arukh, Orach Chayim 263'],
      ['שולחן ערוך יורה דעה סימן פ״ז', 'Shulchan Arukh, Yoreh Deah 87'],
      ['שולחן ערוך אבן העזר סימן ס״א', 'Shulchan Arukh, Even HaEzer 61'],
      ['שולחן ערוך חושן משפט סימן א׳', 'Shulchan Arukh, Choshen Mishpat 1'],
      ['שולחן ערוך, אורח חיים, סימן 263', 'Shulchan Arukh, Orach Chayim 263'],
    ];

    for (const [input, expected] of simanOnlyCases) {
      const normalized = normalizeHebrewHalachaRefs(input);
      expect(normalized, `Unexpected normalization for "${input}"`).toBe(expected);
      expect(normalized, `Must not invent ":1" for "${input}"`).not.toMatch(/:\d+/);
      expect(extractCandidateRefs(input), `Unexpected candidates for "${input}"`).toEqual([
        expected,
      ]);
    }
  });

  it('parses explicit siman + seif citations accurately', () => {
    const simanSeifCases: ReadonlyArray<[string, string]> = [
      ['שולחן ערוך, אורח חיים, סימן רס״ג סעיף א׳', 'Shulchan Arukh, Orach Chayim 263:1'],
      ['שולחן ערוך, אורח חיים, סימן רס״ג סעיף ג׳', 'Shulchan Arukh, Orach Chayim 263:3'],
      ['שולחן ערוך, אורח חיים, סימן תקע״ה סעיף א׳', 'Shulchan Arukh, Orach Chayim 575:1'],
      ['שולחן ערוך אורח חיים רס״ג:ג׳', 'Shulchan Arukh, Orach Chayim 263:3'],
      ['שולחן ערוך, אורח חיים, סימן 263 סעיף 4', 'Shulchan Arukh, Orach Chayim 263:4'],
      ['שולחן ערוך אורח חיים רנ״ג:ה׳', 'Shulchan Arukh, Orach Chayim 253:5'],
    ];

    for (const [input, expected] of simanSeifCases) {
      expect(normalizeHebrewHalachaRefs(input), `Failed for "${input}"`).toBe(expected);
      expect(extractCandidateRefs(input), `Candidates failed for "${input}"`).toEqual([expected]);
    }
  });

  it('handles Hebrew punctuation, quotes, prefixes, and spacing variants', () => {
    expect(normalizeHebrewHalachaRefs('שולחן ערוך,  אורח חיים ,  סימן  רס"ג ,  סעיף  ב\'')).toBe(
      'Shulchan Arukh, Orach Chayim 263:2',
    );
    expect(normalizeHebrewHalachaRefs('שו"ע או"ח סי\' רס"ג סע\' ג\'')).toBe(
      'Shulchan Arukh, Orach Chayim 263:3',
    );
    expect(normalizeHebrewHalachaRefs('שולחן ערוך אורח חיים רס״ג : ד׳')).toBe(
      'Shulchan Arukh, Orach Chayim 263:4',
    );
    expect(extractCandidateRefs('מה הדין בשולחן ערוך, אורח חיים, סימן רס״ג?')).toEqual([
      'Shulchan Arukh, Orach Chayim 263',
    ]);
    expect(extractCandidateRefs('עיין שולחן ערוך, אורח חיים, סימן רס״ג.')).toEqual([
      'Shulchan Arukh, Orach Chayim 263',
    ]);
  });

  it('leaves incomplete, out-of-range, or ambiguous citations unresolved without fabricating refs', () => {
    const unresolvedCases = [
      'שולחן ערוך, אורח חיים, סימן',
      'שולחן ערוך, אורח חיים, סימן רס״ג סעיף',
      'שולחן ערוך, אורח חיים, סימן רס״ג:',
      'שולחן ערוך, אורח חיים, סימן רס״ג: ',
      'שולחן ערוך, אורח חיים, סימן רס״ג סעיף קטן ה׳',
      'שולחן ערוך, אורח חיים, סימן רס״ג סעיף א׳–ב׳',
      'שולחן ערוך, אורח חיים, סימן רס״ג–רס״ד',
      'שולחן ערוך, אורח חיים, סימן ???',
      'שולחן ערוך, אורח חיים',
      'שולחן ערוך, אורח חיים, סימן תת״ן',
      'כף החיים, אורח חיים, סימן רס״ג אות',
    ];

    for (const input of unresolvedCases) {
      expect(normalizeHebrewHalachaRefs(input), `Should stay unresolved: "${input}"`).toBe(input);
      expect(extractCandidateRefs(input), `Must not fabricate ref for: "${input}"`).toEqual([]);
    }

    // Tolerant Hebrew Bavli fallback must not capture halacha fragments either
    expect(extractCandidateRefs('סימן רס״ג א')).toEqual([]);
    expect(extractCandidateRefs('סעיף רס״ג א')).toEqual([]);
  });

  it('uses verified 2-segment Sefaria Kaf HaChayim format (siman:ot), never siman:1:ot', () => {
    // Verified against Sefaria /api/v2/index/Kaf_HaChayim_on_Shulchan_Arukh,_Orach_Chayim:
    // schema.sectionNames = ['Siman', 'Seif Katan', 'Paragraph'] (depth 3).
    // "263:10" returns אות י׳ text; "263:1:10" returns empty text.
    const khWithOt = 'כף החיים, אורח חיים, סימן רס״ג אות י׳';
    expect(normalizeHebrewHalachaRefs(khWithOt)).toBe(
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
    );
    expect(normalizeHebrewHalachaRefs(khWithOt)).not.toContain('263:1:10');
    expect(extractCandidateRefs(khWithOt)).toEqual([
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
    ]);

    expect(normalizeHebrewHalachaRefs('כף החיים על שולחן ערוך, אורח חיים, סימן רס״ג, אות י׳')).toBe(
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
    );
    expect(normalizeHebrewHalachaRefs('כף החיים או״ח סי׳ רס״ג:י׳')).toBe(
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
    );
    // Siman-only Kaf HaChayim must not invent ":1"
    expect(normalizeHebrewHalachaRefs('כף החיים, אורח חיים, סימן רס״ג')).toBe(
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263',
    );

    const paired263 = buildPairedTraditionRefs(
      ['Shulchan Arukh, Orach Chayim 263:1'],
      'Shabbat candles OC 263:1',
      'halacha',
    );
    expect(paired263).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10');
    expect(paired263).not.toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:10');
  });
});
