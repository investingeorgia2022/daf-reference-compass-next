import { describe, expect, it, vi } from 'vitest';
import {
  buildSefariaSearchQuery,
  extractCandidateRefs,
  retrieveVerifiedTorahSources,
  splitConceptQuery,
} from '@/server/torahRetrieval';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import type { SefariaLookupResult } from '@/server/chavrutaLiveBridge';

const MISHNAH_SHABBAT_2_1: SefariaLookupResult = {
  found: true,
  ref: 'Mishnah Shabbat 2:1',
  heRef: 'משנה שבת ב׳:א׳',
  textHe: 'במה מדליקין ובמה אין מדליקין.',
  textEn: 'With what may one light the Shabbat lamp, and with what may one not light it?',
};

const GENESIS_1_1: SefariaLookupResult = {
  found: true,
  ref: 'Genesis 1:1',
  heRef: 'בראשית א׳:א׳',
  textHe: 'בְּרֵאשִׁית בָּרָא אֱלֹהִים אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ',
  textEn: 'When God began to create heaven and earth.',
};

describe('Stage 11.8.3 — Multilingual Sefaria retrieval fix', () => {
  it('parses Georgian, Hebrew, and bare English Shabbat 2:1 refs without hijacking to Orach Chayim 253', () => {
    const variants = [
      'შაბათი 2:1',
      'შაბათ 2:1',
      'შაბათის 2:1',
      'მიშნა შაბათი 2:1',
      'Shabbat 2:1',
      'Mishnah Shabbat 2:1',
      'שבת 2:1',
      'משנה שבת 2:1',
      'משנה שבת ב:א',
      'משנה שבת ב׳ א׳',
    ];

    for (const q of variants) {
      expect(extractCandidateRefs(q), `Failed for variant: ${q}`).toEqual(['Mishnah Shabbat 2:1']);
      expect(buildSefariaSearchQuery(q, 'halacha'), `Wrong search query for: ${q}`).toBe(
        'Mishnah Shabbat 2:1',
      );
      expect(buildSefariaSearchQuery(q, 'all')).toBe('Mishnah Shabbat 2:1');
    }

    // Hebrew prose without citation numbers must NOT be rewritten into a canonical ref
    expect(extractCandidateRefs('מה הדין של הדלקת נרות שבת קודש?')).toEqual([]);
    expect(extractCandidateRefs('שבת שלום לכולם')).toEqual([]);
    // Georgian topic phrase without numbers must stay unparsed so concept mapping handles it
    expect(extractCandidateRefs('რა არის შაბათის სანთლების ანთების მთავარი წესი?')).toEqual([]);
  });

  it('parses explicit Hebrew Orach Chayim, Mishnah Berurah, and Kaf HaChayim references', () => {
    const query = [
      'שולחן ערוך אורח חיים סימן רס״ג סעיף א׳',
      'רמ״א שם סעיף א׳',
      'משנה ברורה סימן רס״ג ס״ק ה׳',
      'כף החיים סימן רס״ג אות ה׳',
    ].join(' ; ');

    expect(extractCandidateRefs(query)).toEqual([
      'Shulchan Arukh, Orach Chayim 263:1',
      'Mishnah Berurah 263:5',
      'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:5',
    ]);
  });

  it('retrieves Mishnah Shabbat 2:1 cleanly for Georgian, Hebrew, and English queries', async () => {
    for (const q of ['შაბათი 2:1', 'משנה שבת ב:א', 'Shabbat 2:1']) {
      const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
        if (args.ref === 'Mishnah Shabbat 2:1') return MISHNAH_SHABBAT_2_1;
        return { found: false };
      });
      const res = await retrieveVerifiedTorahSources({
        query: q,
        scope: 'halacha',
        deps: {
          embedQuery: async () => null,
          pgvectorQuery: async () => [],
          sefariaLookup,
        },
      });
      expect(sefariaLookup).toHaveBeenCalledWith(
        expect.objectContaining({ ref: 'Mishnah Shabbat 2:1' }),
      );
      expect(res.sources).toHaveLength(1);
      expect(res.sources[0]?.canonicalRef).toBe('Mishnah Shabbat 2:1');
      expect(res.sources[0]?.sourceLayer).toBe('original');
      expect(res.sources[0]?.authorityRank).toBe(20);
      expect(res.usedFallback).toBe(true);
    }
  });

  it('splits Georgian concept mappings into direct Shulchan Arukh + Ashkenazi refs and plain keyword search', async () => {
    expect(splitConceptQuery('Orach Chayim 263 Shabbat candles')).toEqual({
      refs: ['Shulchan Arukh, Orach Chayim 263:1'],
      keywords: 'Shabbat candles',
    });
    expect(splitConceptQuery('Shulchan Arukh Yoreh Deah 285 mezuzah')).toEqual({
      refs: ['Shulchan Arukh, Yoreh Deah 285:1'],
      keywords: 'mezuzah',
    });
    expect(splitConceptQuery('Shabbat cooking shehiyah chazarah Orach Chayim 253')).toEqual({
      refs: ['Shulchan Arukh, Orach Chayim 253:1'],
      keywords: 'Shabbat cooking shehiyah chazarah',
    });

    const capturedRefs: string[] = [];
    const capturedQueries: string[] = [];
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.ref) {
        capturedRefs.push(args.ref);
        if (args.ref === 'Shulchan Arukh, Orach Chayim 263:1') {
          return {
            found: true,
            ref: 'Shulchan Arukh, Orach Chayim 263:1',
            heRef: 'שולחן ערוך אורח חיים רס״ג א׳',
            textHe: 'יהא זהיר לעשות נר יפה.',
            textEn: 'One should be careful to make a fine Shabbat lamp.',
          };
        }
        if (args.ref === 'Mishnah Berurah 263:5') {
          return {
            found: true,
            ref: 'Mishnah Berurah 263:5',
            heRef: 'משנה ברורה רס״ג ה׳',
            textHe: 'ויש שמכוונין לעשות נר של שעוה משני נרות קלועים ביחד ... ומנהג הגון הוא.',
            textEn: 'Some make a wax candle from two braided candles together, and it is a proper custom.',
          };
        }
        if (args.ref === 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3') {
          return {
            found: true,
            ref: 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3',
            heRef: 'אליהו רבה על שולחן ערוך אורח חיים רס״ג ג׳',
            textHe: '[ג] להוסיף וכו\'. ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה.',
            textEn: 'Some have the custom to light seven candles, and some say ten.',
          };
        }
        if (args.ref === 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10') {
          return {
            found: true,
            ref: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
            heRef: 'כף החיים על שולחן ערוך אורח חיים רס״ג י׳',
            textHe: 'ואם שכחה מאונס אינה צריכה להוסיף.',
            textEn: 'If she forgot due to unavoidable circumstances (ones), she need not add a candle.',
          };
        }
      }
      if (args.query) {
        capturedQueries.push(args.query);
        return { found: false, reason: 'no_matching_sefaria_source' };
      }
      return { found: false };
    });

    const res = await retrieveVerifiedTorahSources({
      query: 'რა არის შაბათის სანთლების ანთების მთავარი წესი?',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });

    expect(capturedRefs).toContain('Shulchan Arukh, Orach Chayim 263:1');
    expect(capturedRefs).toContain('Mishnah Berurah 263:5');
    expect(capturedRefs).toContain('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3');
    expect(capturedRefs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10');
    expect(capturedQueries).toEqual(['Shabbat candles']);
    expect(capturedQueries[0]).not.toContain('Orach Chayim 263');

    const mechaber = res.sources.find((s) => s.canonicalRef === 'Shulchan Arukh, Orach Chayim 263:1');
    const mb = res.sources.find((s) => s.canonicalRef === 'Mishnah Berurah 263:5');
    const er = res.sources.find((s) => s.canonicalRef === 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3');
    const kh = res.sources.find((s) => s.canonicalRef === 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10');
    expect(mechaber?.tradition).toBe('general');
    expect(mb?.tradition).toBe('ashkenazi');
    expect(mb?.seifKatan).toBe('ס״ק ה׳');
    expect(er?.tradition).toBe('ashkenazi');
    expect(er?.seifKatan).toBe('אות ג׳');
    expect(kh?.tradition).toBe('sephardic');
    expect(kh?.seifKatan).toBe('אות י׳');
  });

  it('retrieves Genesis 1:1 across English, Hebrew, and Georgian variants', async () => {
    for (const q of ['Genesis 1:1', 'בראשית 1:1', 'בראשית א:א', 'დაბადება 1:1', 'ბერეშით 1:1']) {
      expect(extractCandidateRefs(q), `Failed to parse: ${q}`).toEqual(['Genesis 1:1']);
      const res = await retrieveVerifiedTorahSources({
        query: q,
        scope: 'torah',
        deps: {
          embedQuery: async () => null,
          pgvectorQuery: async () => [],
          sefariaLookup: async (args) => (args.ref === 'Genesis 1:1' ? GENESIS_1_1 : { found: false }),
        },
      });
      expect(res.sources).toHaveLength(1);
      expect(res.sources[0]?.canonicalRef).toBe('Genesis 1:1');
      expect(res.sources[0]?.authorityRank).toBe(10);
    }
  });

  it('returns empty results for unknown tractates/references without fabricating sources', async () => {
    expect(extractCandidateRefs('უცნობიტრაქტატი 2:1')).toEqual([]);
    expect(extractCandidateRefs('Atlantis 9:9')).toEqual([]);

    const res = await retrieveVerifiedTorahSources({
      query: 'Atlantis 9:9',
      scope: 'all',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async () => ({ found: false, reason: 'no_matching_sefaria_source' }),
      },
    });
    expect(res.sources).toEqual([]);
    expect(res.sefariaCount).toBe(0);
    expect(res.usedFallback).toBe(false);
  });

  it('retries once on transient timeout/error, recovers verified source, and does not retry on miss', async () => {
    // 1. Transient timeout -> succeeds on retry
    let attempts = 0;
    const recovered = await retrieveVerifiedTorahSources({
      query: 'შაბათი 2:1',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          if (args.ref === 'Mishnah Shabbat 2:1') {
            attempts += 1;
            if (attempts === 1) {
              return { found: false, reason: 'sefaria_lookup_timeout' };
            }
            return MISHNAH_SHABBAT_2_1;
          }
          return { found: false };
        },
      },
    });
    expect(attempts).toBe(2);
    expect(recovered.sources).toHaveLength(1);
    expect(recovered.sources[0]?.canonicalRef).toBe('Mishnah Shabbat 2:1');

    // 2. Hard miss (no_matching_sefaria_source) -> no redundant retry
    let missAttempts = 0;
    const missed = await retrieveVerifiedTorahSources({
      query: 'Shabbat 99:9',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          if (args.ref) {
            missAttempts += 1;
            return { found: false, reason: 'no_matching_sefaria_source' };
          }
          return { found: false, reason: 'no_matching_sefaria_source' };
        },
      },
    });
    expect(missAttempts).toBe(1);
    expect(missed.sources).toEqual([]);
  });

  it('rejects empty-text hits and keeps verificationStatus=insufficient with zero fabricated citations', async () => {
    const emptyTextRes = await retrieveVerifiedTorahSources({
      query: 'Shabbat 2:1',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async () => ({
          found: true,
          ref: 'Mishnah Shabbat 2:1',
          textHe: '   ',
          textEn: '',
        }),
      },
    });
    expect(emptyTextRes.sources).toEqual([]);

    const validated = validateAndBuildTorahAnswer({
      rawOutput:
        `Claimed citation without retrieved source.\n${TORAH_META_DELIMITER}` +
        JSON.stringify({
          confidence: 'high',
          uncertaintyNote: '',
          citations: [
            {
              sourceId: 'S1',
              canonicalRef: 'Mishnah Shabbat 2:1',
              quote: 'Fabricated quote',
            },
          ],
        }) +
        `${TORAH_META_END_DELIMITER}`,
      retrievedSources: emptyTextRes.sources,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(validated.verificationStatus).toBe('insufficient');
    expect(validated.citations).toEqual([]);
  });

  it('verifies grounded citation when real Sefaria text is retrieved', async () => {
    const retrieved = await retrieveVerifiedTorahSources({
      query: 'შაბათი 2:1',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) =>
          args.ref === 'Mishnah Shabbat 2:1' ? MISHNAH_SHABBAT_2_1 : { found: false },
      },
    });

    const validated = validateAndBuildTorahAnswer({
      rawOutput:
        `მიშნა შაბათი 2:1 განმარტავს რით შეიძლება სანთლის ანთება [S1].\n${TORAH_META_DELIMITER}` +
        JSON.stringify({
          confidence: 'high',
          uncertaintyNote: '',
          citations: [
            {
              sourceId: 'S1',
              canonicalRef: 'Mishnah Shabbat 2:1',
              quote: 'במה מדליקין ובמה אין מדליקין.',
            },
          ],
        }) +
        `${TORAH_META_END_DELIMITER}`,
      retrievedSources: retrieved.sources,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: retrieved.sefariaCount,
    });

    expect(validated.verificationStatus).toBe('verified');
    expect(validated.citations).toHaveLength(1);
    expect(validated.citations[0]?.canonicalRef).toBe('Mishnah Shabbat 2:1');
  });
});
