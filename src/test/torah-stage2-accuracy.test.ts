import { describe, expect, it } from 'vitest';
import {
  buildPairedTraditionRefs,
  classifySourceLayer,
  computeAuthorityRank,
  extractCandidateRefs,
  splitConceptQuery,
  normalizeTradition,
  retrieveVerifiedTorahSources,
  sortSourcesByAuthority,
} from '../server/torahRetrieval';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  isQuoteSupportedBySource,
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

describe('Stage 2 — exact direct-quote verification', () => {
  it('accepts contiguous source text and rejects reordered or stitched-together words', () => {
    const source = makeSource({
      heText: 'כירה שהסיקוה בקש וגבבא נותנים עליה תבשיל',
      enText: 'A stove fueled with straw or stubble may have food placed upon it.',
    });

    expect(isQuoteSupportedBySource('כירה שהסיקוה בקש וגבבא', source)).toBe(true);
    expect(isQuoteSupportedBySource('food placed upon it', source)).toBe(true);
    expect(isQuoteSupportedBySource('stubble straw fueled stove A', source)).toBe(false);
    expect(isQuoteSupportedBySource('A stove food stubble straw placed upon', source)).toBe(false);
  });
});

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

  it('preserves siman-only Shulchan Arukh citations without inventing seif 1', () => {
    const simanOnly = extractCandidateRefs('שולחן ערוך, אורח חיים, סימן רס״ג');
    expect(simanOnly).toContain('Shulchan Arukh, Orach Chayim 263');
    expect(simanOnly).not.toContain('Shulchan Arukh, Orach Chayim 263:1');

    const explicitSeif = extractCandidateRefs('שולחן ערוך, אורח חיים, סימן רס״ג סעיף א׳');
    expect(explicitSeif).toContain('Shulchan Arukh, Orach Chayim 263:1');

    const invalidSeif = extractCandidateRefs('שולחן ערוך, אורח חיים, סימן רס״ג סעיף שלום');
    expect(invalidSeif).not.toContain('Shulchan Arukh, Orach Chayim 263:1');

    const mapped = splitConceptQuery('Orach Chayim 263');
    expect(mapped.refs).toContain('Shulchan Arukh, Orach Chayim 263');
    expect(mapped.refs).not.toContain('Shulchan Arukh, Orach Chayim 263:1');
  });

  it('rejects Hebrew number words and noncanonical letter order as citation numerals', () => {
    const wordNumber = extractCandidateRefs('שולחן ערוך, אורח חיים, סימן רס״ג סעיף אחד');
    expect(wordNumber).not.toContain('Shulchan Arukh, Orach Chayim 263:13');

    const validNumeral = extractCandidateRefs('שולחן ערוך, אורח חיים, סימן רס״ג סעיף ט״ו');
    expect(validNumeral).toContain('Shulchan Arukh, Orach Chayim 263:15');
  });

  it('keeps Kaf HaChayim note numbering anchored to the cited Shulchan Arukh seif', () => {
    const refs = extractCandidateRefs('כף החיים אורח חיים סימן רס״ג אות י׳');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:10');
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
    const sa = makeSource({ sourceId: 'S1', tradition: 'general' });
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
          sephardicSourceIds: ['S1', 'S99'], // S1 is Shulchan Arukh and must not be treated as Sephardic-only
          ashkenazi: 'Follows Rema / Mishnah Berurah stringency.',
          ashkenaziSourceIds: ['S2'],
        },
        rulingBreakdown: {
          din: 'Core Shabbat warming prohibition.',
          disputed: 'Reheating foods with partial moisture remains disputed between authorities.',
          disputedSourceIds: ['S1', 'S2'],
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
          originalSourceIds: ['S1'],
          interpretation: 'Mishnah Berurah details Ashkenazic practice.',
          interpretationSourceIds: ['S2'],
          aiExplanation: 'Summary distinguishing law from later custom.',
          aiExplanationSourceIds: ['S1', 'S2'],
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
    expect(result.rulingBreakdown.disputed).toBeUndefined();
    expect(result.citations[1]?.rulingKind).toBe('din');
    expect(result.citations[0]?.sourceLayer).toBe('original');
    expect(result.citations[1]?.sourceLayer).toBe('interpretation');

    // Fake source IDs stripped from Sephardic/Ashkenazi & conflict records
    expect(result.opinions.sephardicSourceIds).toBeUndefined();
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
