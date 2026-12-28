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
import { lookupSefariaSourceServer } from '@/server/chavrutaLiveBridge';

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
  it('converts human colon refs to Sefaria dot-separated URL paths', async () => {
    let requestedUrl = '';
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          ref: 'Shulchan Arukh, Orach Chayim 263:10',
          heRef: 'שולחן ערוך, אורח חיים רס״ג:י׳',
          he: 'לבעל הלכות גדולות כיון שהדליק נר של שבת חל עליו שבת ונאסר במלאכה.',
          text: 'According to Behag, once the Shabbat lamp is lit, Shabbat takes effect.',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const result = await lookupSefariaSourceServer(
      { ref: 'Shulchan Arukh, Orach Chayim 263:10', maxChars: 2400 },
      fetchImpl,
    );

    expect(requestedUrl).toContain('Shulchan_Arukh%2C_Orach_Chayim.263.10');
    expect(result.found).toBe(true);
    expect(result.ref).toBe('Shulchan Arukh, Orach Chayim 263:10');
    expect(result.textHe).toContain('לבעל הלכות גדולות');
    expect(result.textEn).toContain('Behag');
  });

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

  it('retrieves Rambam Shabbat 5:1 as Mishneh Torah, Sabbath 5:1 rather than Mishnah Shabbat', async () => {
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.ref === 'Mishneh Torah, Sabbath 5:1') {
        return {
          found: true,
          ref: 'Mishneh Torah, Sabbath 5:1',
          heRef: 'משנה תורה, הלכות שבת ה׳:א׳',
          textHe: 'הדלקת נר בשבת אינה רשות אלא חובה.',
          textEn: 'Kindling a Sabbath lamp is an obligation.',
        };
      }
      return { found: false, reason: 'no_matching_sefaria_source' };
    });
    const result = await retrieveVerifiedTorahSources({
      query: 'Rambam Shabbat 5:1',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });
    expect(sefariaLookup).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'Mishneh Torah, Sabbath 5:1' }),
    );
    expect(sefariaLookup).not.toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'Mishnah Shabbat 5:1' }),
    );
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]?.canonicalRef).toBe('Mishneh Torah, Sabbath 5:1');
    expect(result.sources[0]?.sourceLayer).toBe('original');
    expect(result.sources[0]?.authorityRank).toBe(40);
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
        if (args.ref === 'Shulchan Arukh, Orach Chayim 263:10') {
          return {
            found: true,
            ref: 'Shulchan Arukh, Orach Chayim 263:10',
            heRef: 'שולחן ערוך אורח חיים רס״ג י׳',
            textHe: 'לבה״ג כיון שהדליק נר של שבת חל עליו שבת ונאסר במלאכה.',
            textEn: 'According to Behag, once the Shabbat lamp is lit, Shabbat takes effect and labor is prohibited.',
          };
        }
        if (args.ref === 'Mishnah Berurah 263:43') {
          return {
            found: true,
            ref: 'Mishnah Berurah 263:43',
            heRef: 'משנה ברורה רס״ג ס״ק מ״ג',
            textHe: 'מקבלת שבת בהדלקה.',
            textEn: 'She accepts Shabbat through candle lighting.',
          };
        }
        if (args.ref === 'Mishnah Berurah 263:44') {
          return {
            found: true,
            ref: 'Mishnah Berurah 263:44',
            heRef: 'משנה ברורה רס״ג ס״ק מ״ד',
            textHe: 'תנאי קודם ההדלקה.',
            textEn: 'A condition is made before lighting.',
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

    expect(capturedRefs).toContain('Shulchan Arukh, Orach Chayim 263:10');
    expect(capturedRefs).toContain('Mishnah Berurah 263:43');
    expect(capturedRefs).toContain('Mishnah Berurah 263:44');
    expect(capturedRefs).not.toContain('Shulchan Arukh, Orach Chayim 263:1');
    expect(capturedQueries).toEqual(['Shabbat candles']);
    expect(capturedQueries[0]).not.toContain('Orach Chayim 263');

    const mechaber = res.sources.find((s) => s.canonicalRef === 'Shulchan Arukh, Orach Chayim 263:10');
    const mb = res.sources.find((s) => s.canonicalRef === 'Mishnah Berurah 263:43');
    expect(mechaber?.tradition).toBe('general');
    expect(mb?.tradition).toBe('ashkenazi');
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
          claimEvidence: [
            {
              claim: 'The Mishnah asks which materials may be used to light the Shabbat lamp.',
              sourceId: 'S1',
              passageExcerpt: 'במה מדליקין ובמה אין מדליקין.',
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
