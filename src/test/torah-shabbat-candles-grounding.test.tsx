import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TorahSourceCard } from '@/features/torahAi/TorahSourceCard';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import {
  detectCanonicalWorkFamily,
  extractSubSectionNumber,
  hasCrossWorkTextMismatch,
  hebrewNumeralToInt,
  validateWorkAndSubSectionAttribution,
} from '@/features/torahAi/torahOpinionAttribution';
import type { RetrievedTorahSource, VerifiedTorahCitation } from '@/features/torahAi/torahAiTypes';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import { buildTorahRabbiSystemPrompt } from '@/server/torahAiStream';
import { normalizeRulingKind, normalizeTradition, retrieveVerifiedTorahSources } from '@/server/torahRetrieval';

const SA_263_1: RetrievedTorahSource = {
  sourceId: 'S1',
  corpus: 'halacha',
  canonicalRef: 'Shulchan Arukh, Orach Chayim 263:1',
  heRef: 'שולחן ערוך אורח חיים רס״ג א׳',
  book: 'Shulchan Arukh, Orach Chayim',
  siman: '263',
  seif: '1',
  tradition: 'general',
  rulingKind: 'din',
  sourceLayer: 'original',
  authorityRank: 60,
  heText:
    'יהא זהיר לעשות נר יפה ויש מכוונים לעשות שתי פתילות אחד כנגד זכור ואחד כנגד שמור: הגה: ויכולין להוסיף ולהדליק ג\' או ד\' נרות וכן נהגו. האשה ששכחה פעם אחת להדליק מדלקת כל ימיה ג\' נרות.',
  enText:
    'One should be careful to make a fine lamp; some intend two wicks for Zachor and Shamor. Gloss: One may add and light 3 or 4 candles. A woman who forgot once lights 3 candles all her days.',
  sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim_263%3A1',
  retrievalOrigin: 'sefaria',
  score: 0.94,
};

const MB_263_5: RetrievedTorahSource = {
  sourceId: 'S2',
  corpus: 'halacha',
  canonicalRef: 'Mishnah Berurah 263:5',
  heRef: 'משנה ברורה רס״ג ה׳',
  book: 'Mishnah Berurah',
  siman: '263',
  seif: '5',
  seifKatan: 'ס״ק ה׳',
  tradition: 'ashkenazi',
  rulingKind: 'din',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    'ויש שמכוונין לעשות נר של שעוה משני נרות קלועים ביחד זכר למה שאמרו חז"ל דזכור ושמור בדבור אחד נאמרו ומנהג הגון הוא.',
  enText:
    'Some intend to make a wax candle from two braided candles together, and it is a proper custom (minhag hagun).',
  sourceUrl: 'https://www.sefaria.org/Mishnah_Berurah_263%3A5',
  retrievalOrigin: 'sefaria',
  score: 0.92,
};

const ELIYAH_RABBAH_263_3: RetrievedTorahSource = {
  sourceId: 'S3',
  corpus: 'halacha',
  canonicalRef: 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3',
  heRef: 'אליהו רבה על שולחן ערוך אורח חיים רס״ג ג׳',
  book: 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim',
  siman: '263',
  seif: '3',
  seifKatan: 'אות ג׳',
  tradition: 'ashkenazi',
  rulingKind: 'minhag',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    '[ג] להוסיף וכו\'. ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה ואלו הנרות אינן צריכין להיות כולם על השולחן שאוכל (של"ה דף קל"ט):',
  enText:
    'Some have the custom to light seven candles, and some say ten, and these candles need not all be on the dining table.',
  sourceUrl:
    'https://www.sefaria.org/Eliyah_Rabbah_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A3',
  retrievalOrigin: 'sefaria',
  score: 0.9,
};

const KAF_HACHAYIM_263_10: RetrievedTorahSource = {
  sourceId: 'S4',
  corpus: 'halacha',
  canonicalRef: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
  heRef: 'כף החיים על שולחן ערוך אורח חיים רס״ג י׳',
  book: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim',
  siman: '263',
  seif: '10',
  seifKatan: 'אות י׳',
  tradition: 'sephardic',
  rulingKind: 'commentary',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    'י) שם בהגה. האשה ששכחה פעם אחת וכו\' ואם שכחה כמה פעמים צריכה להוסיף בכל פעם כי הדבר משום הכירא שתהיה זהירא מכאן ולהבא בכבוד שבת. ב"ח. ומה"ט נ"ל דאם נאנסה ולא הדליקה כגון שהיתה בבית האסורים וכיוצא דא"צ להוסיף. מ"א סק"ג. א"ר או' ח' תו"ש או' ג' ונראה דה"ה אם לא הדליקה מחמת עוני שלא היה לה כסף לקנות דא"צ להוסיף:',
  enText:
    'If she forgot several times, she must add a candle each time as a reminder. If she was prevented by circumstances beyond her control, such as imprisonment, she need not add one; the same applies if poverty prevented her from buying candles.',
  sourceUrl:
    'https://www.sefaria.org/Kaf_HaChayim_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A10',
  retrievalOrigin: 'sefaria',
  score: 0.89,
};

const ALL_FOUR_SOURCES = [SA_263_1, MB_263_5, ELIYAH_RABBAH_263_3, KAF_HACHAYIM_263_10];

function wrapMeta(prose: string, meta: Record<string, unknown>): string {
  return `${prose}\n${TORAH_META_DELIMITER}\n${JSON.stringify(meta)}\n${TORAH_META_END_DELIMITER}`;
}

describe('Torah Citation Grounding — נרות שבת (OC 263:1)', () => {
  it('keeps source tradition and ruling labels distinct from work titles alone', () => {
    expect(normalizeTradition(undefined, 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition('sephardic', 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition('ashkenazi', 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition(undefined, 'Rema on Shulchan Arukh, Orach Chayim 263:1')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('sephardic');
    expect(normalizeRulingKind(undefined, 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3')).toBe('commentary');
    expect(normalizeRulingKind(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('commentary');
    expect(normalizeRulingKind('din', 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('din');
    expect(normalizeRulingKind(undefined, 'Shulchan Arukh, Orach Chayim 263:1')).toBe('din');
  });

  it('parses canonical work families, Hebrew numerals, and subsection markers accurately', () => {
    expect(detectCanonicalWorkFamily('Shulchan Arukh, Orach Chayim 263:1')).toBe('shulchan_arukh');
    expect(detectCanonicalWorkFamily('Mishnah Berurah 263:5')).toBe('mishnah_berurah');
    expect(
      detectCanonicalWorkFamily('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3'),
    ).toBe('eliyah_rabbah');
    expect(
      detectCanonicalWorkFamily('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10'),
    ).toBe('kaf_hachayim');

    expect(hebrewNumeralToInt('ה׳')).toBe(5);
    expect(hebrewNumeralToInt('ג׳')).toBe(3);
    expect(hebrewNumeralToInt('י׳')).toBe(10);

    // Explicit ס״ק / אות overrides base SA seif (:1)
    expect(extractSubSectionNumber('Mishnah Berurah 263:1, ס״ק ה׳')?.number).toBe(5);
    expect(extractSubSectionNumber('Eliyah Rabbah 263:1, אות ג׳')?.number).toBe(3);
    expect(extractSubSectionNumber('Kaf HaChayim 263:1, אות י׳')?.number).toBe(10);
    expect(extractSubSectionNumber('Mishnah Berurah 263:1')?.number).toBe(1);
  });

  it('retrieves all four exact Shabbat candle sources with proper tradition and seifKatan tags', async () => {
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.ref === SA_263_1.canonicalRef) {
        return { found: true, ref: SA_263_1.canonicalRef, heRef: SA_263_1.heRef, textHe: SA_263_1.heText, textEn: SA_263_1.enText };
      }
      if (args.ref === MB_263_5.canonicalRef) {
        return { found: true, ref: MB_263_5.canonicalRef, heRef: MB_263_5.heRef, textHe: MB_263_5.heText, textEn: MB_263_5.enText };
      }
      if (args.ref === ELIYAH_RABBAH_263_3.canonicalRef) {
        return { found: true, ref: ELIYAH_RABBAH_263_3.canonicalRef, heRef: ELIYAH_RABBAH_263_3.heRef, textHe: ELIYAH_RABBAH_263_3.heText, textEn: ELIYAH_RABBAH_263_3.enText };
      }
      if (args.ref === KAF_HACHAYIM_263_10.canonicalRef) {
        return { found: true, ref: KAF_HACHAYIM_263_10.canonicalRef, heRef: KAF_HACHAYIM_263_10.heRef, textHe: KAF_HACHAYIM_263_10.heText, textEn: KAF_HACHAYIM_263_10.enText };
      }
      return { found: false };
    });

    const out = await retrieveVerifiedTorahSources({
      query: 'შაბათის სანთლების ანთების წესი',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });

    const refs = out.sources.map((s) => s.canonicalRef);
    expect(refs).toContain('Shulchan Arukh, Orach Chayim 263:1');
    expect(refs).toContain('Mishnah Berurah 263:5');
    expect(refs).toContain('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10');

    expect(out.sources.find((s) => s.canonicalRef === MB_263_5.canonicalRef)?.seifKatan).toBe('ס״ק ה׳');
    expect(out.sources.find((s) => s.canonicalRef === ELIYAH_RABBAH_263_3.canonicalRef)?.seifKatan).toBe('אות ג׳');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_10.canonicalRef)?.seifKatan).toBe('אות י׳');
    expect(out.sources.find((s) => s.canonicalRef === ELIYAH_RABBAH_263_3.canonicalRef)?.tradition).toBe('ashkenazi');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_10.canonicalRef)?.tradition).toBe('sephardic');
  });

  it('flags cross-work misattribution when Eliyah Rabbah text is attributed to Mishnah Berurah', () => {
    expect(
      validateWorkAndSubSectionAttribution({
        claimedAuthority: 'Mishnah Berurah',
        claimedRef: 'Mishnah Berurah 263:5',
        sourceCanonicalRef: ELIYAH_RABBAH_263_3.canonicalRef,
        sourceSeifKatan: ELIYAH_RABBAH_263_3.seifKatan,
      }),
    ).toMatchObject({ ok: false, reason: 'wrong_work' });

    expect(
      hasCrossWorkTextMismatch({
        sourceCanonicalRef: MB_263_5.canonicalRef,
        quotedOrClaimedText: 'ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה',
      }),
    ).toBe(true);

    // Rejects wrong source attribution in citations metadata & opinion entries
    const result = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta(
        'მიშნა ბრურა [S2] ახსენებს შვიდ და ათ სანთელს.',
        {
          confidence: 'high',
          citations: [
            {
              sourceId: 'S2',
              canonicalRef: 'Mishnah Berurah 263:5',
              quoteType: 'direct',
              quotedText: 'ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה',
            },
          ],
          opinions: {
            hasDifference: true,
            ashkenaziEntries: [
              {
                authority: 'Eliyah Rabbah',
                workTitle: 'Eliyah Rabbah',
                location: '263:1, אות ג׳',
                explanation: 'ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה.',
                basis: 'explicit',
                sourceIds: ['S2'],
              },
            ],
          },
        },
      ),
      retrievedSources: ALL_FOUR_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 4,
    });

    expect(result.verificationStatus).not.toBe('verified');
    expect(result.citations[0]?.quoteType).toBe('paraphrase');
    expect(result.citations[0]?.quotedText).toBeUndefined();
    expect(result.opinions.ashkenaziEntries?.[0]?.attributionStatus).toBe('uncertain');
    expect(result.opinions.ashkenaziEntries?.[0]?.originalText).toBeUndefined();
    expect(
      result.retrievalMeta.droppedUnverifiedRefs.some((r) => r.includes('misattributed')),
    ).toBe(true);
  });

  it('rejects wrong סעיף קטן / אות citations in metadata, opinions, and inline prose', () => {
    expect(
      validateWorkAndSubSectionAttribution({
        claimedRef: 'Mishnah Berurah 263:1, ס״ק א׳',
        sourceCanonicalRef: MB_263_5.canonicalRef,
        sourceSeifKatan: MB_263_5.seifKatan,
      }),
    ).toMatchObject({ ok: false, reason: 'wrong_seif_katan', expectedSubSection: 5, claimedSubSection: 1 });

    expect(
      validateWorkAndSubSectionAttribution({
        claimedRef: 'Eliyah Rabbah 263:1, אות א׳',
        sourceCanonicalRef: ELIYAH_RABBAH_263_3.canonicalRef,
        sourceSeifKatan: ELIYAH_RABBAH_263_3.seifKatan,
      }),
    ).toMatchObject({ ok: false, reason: 'wrong_seif_katan', expectedSubSection: 3, claimedSubSection: 1 });

    expect(
      validateWorkAndSubSectionAttribution({
        claimedRef: 'Kaf HaChayim 263:1, אות ה׳',
        sourceCanonicalRef: KAF_HACHAYIM_263_10.canonicalRef,
        sourceSeifKatan: KAF_HACHAYIM_263_10.seifKatan,
      }),
    ).toMatchObject({ ok: false, reason: 'wrong_seif_katan', expectedSubSection: 10, claimedSubSection: 5 });

    const validated = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta(
        'იხ. Mishnah Berurah 263:1, ס״ק א׳ და Eliyah Rabbah 263:1, אות א׳ და Kaf HaChayim 263:1, אות ה׳ ასევე Mishnah Berurah 263:1 [S2].',
        {
          confidence: 'high',
          citations: [
            {
              sourceId: 'S2',
              canonicalRef: 'Mishnah Berurah 263:1, ס״ק א׳',
              quoteType: 'paraphrase',
            },
            {
              sourceId: 'S3',
              canonicalRef: 'Eliyah Rabbah 263:1, אות א׳',
              quoteType: 'paraphrase',
            },
            {
              sourceId: 'S4',
              canonicalRef: 'Kaf HaChayim 263:1, אות ה׳',
              quoteType: 'paraphrase',
            },
          ],
        },
      ),
      retrievedSources: ALL_FOUR_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 4,
    });

    expect(validated.verificationStatus).not.toBe('verified');
    expect(validated.answer).not.toContain('ס״ק א׳');
    expect(validated.answer).not.toContain('אות א׳');
    expect(validated.answer).not.toContain('אות ה׳');
    expect(validated.answer).not.toContain('Mishnah Berurah 263:1');
    expect(validated.retrievalMeta.droppedUnverifiedRefs.length).toBeGreaterThanOrEqual(4);
    expect(validated.citations).toEqual([]);
  });

  it('accepts exact verified citations and renders Hebrew text, exact section, and Sefaria link on TorahSourceCard', () => {
    const validated = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta(
        'შულხან არუხი Shulchan Arukh, Orach Chayim 263:1 [S1], მიშნა ბრურა Mishnah Berurah 263:1, ס״ק ה׳ [S2], ელია რაბა Eliyah Rabbah 263:1, אות ג׳ [S3], ქაფ ჰახაიმ Kaf HaChayim 263:1, אות י׳ [S4].',
        {
          confidence: 'high',
          citations: [
            {
              sourceId: 'S1',
              canonicalRef: 'Shulchan Arukh, Orach Chayim 263:1',
              quoteType: 'direct',
              quotedText: 'לעשות שתי פתילות אחד כנגד זכור ואחד כנגד שמור',
            },
            {
              sourceId: 'S2',
              canonicalRef: 'Mishnah Berurah 263:1, ס״ק ה׳',
              quoteType: 'direct',
              quotedText: 'משני נרות קלועים ביחד',
            },
            {
              sourceId: 'S3',
              canonicalRef: 'Eliyah Rabbah 263:1, אות ג׳',
              quoteType: 'direct',
              quotedText: 'ויש נוהגים להדליק שבעה נרות ויש אומרים עשרה',
            },
            {
              sourceId: 'S4',
              canonicalRef: 'Kaf HaChayim 263:1, אות י׳',
              quoteType: 'paraphrase',
            },
          ],
        },
      ),
      retrievedSources: ALL_FOUR_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 4,
    });

    expect(validated.verificationStatus).toBe('verified');
    expect(validated.citations).toHaveLength(4);
    expect(validated.retrievalMeta.droppedUnverifiedRefs).toEqual([]);

    const strings = getTorahAiStrings('ka');
    for (const cit of validated.citations as VerifiedTorahCitation[]) {
      const { getByTestId, unmount } = render(
        <TorahSourceCard
          citation={cit}
          strings={strings}
          isSaved={false}
          onSave={vi.fn()}
        />,
      );
      // Original Hebrew text must be visible immediately on every source card
      expect(getByTestId(`torah-source-he-text-${cit.sourceId}`).getAttribute('dir')).toBe('rtl');
      expect(getByTestId(`torah-source-he-text-${cit.sourceId}`).textContent).toContain(
        cit.heText!.slice(0, 12),
      );
      // Exact section / seifKatan must be displayed
      const sectionText = getByTestId(`torah-source-section-${cit.sourceId}`).textContent || '';
      if (cit.seifKatan) {
        expect(sectionText).toContain(cit.seifKatan);
      } else {
        expect(sectionText).toContain('263:1');
      }
      // Valid HTTPS Sefaria link must be present
      const link = getByTestId(`torah-source-sefaria-link-${cit.sourceId}`);
      expect(link.getAttribute('href')).toMatch(/^https:\/\/www\.sefaria\.org\//);
      unmount();
    }
  });

  it('includes anti-misattribution rule in the Torah AI Rabbi system prompt', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: ALL_FOUR_SOURCES,
    });
    expect(prompt).toContain('STRICT WORK & SUB-SECTION ATTRIBUTION');
    expect(prompt).toContain('NEVER attribute Eliyah Rabbah');
    expect(prompt).toContain('ס״ק ה׳');
    expect(prompt).toContain('אות ג׳');
    expect(prompt).toContain('אות י׳');
  });
});
