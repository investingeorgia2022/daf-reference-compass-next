import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TorahSourceCard } from '@/features/torahAi/TorahSourceCard';
import { TorahOpinionCards } from '@/features/torahAi/TorahOpinionCards';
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
import { inferCanonicalAuthor, normalizeRulingKind, normalizeTradition, retrieveVerifiedTorahSources } from '@/server/torahRetrieval';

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
  rulingKind: 'minhag',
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
  author: 'Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר)',
  siman: '263',
  seif: '10',
  seifKatan: 'אות י׳',
  tradition: 'sephardic',
  rulingKind: 'commentary',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    `י) שם בהגה. האשה ששכחה פעם אחת וכו' ואם שכחה כמה פעמים צריכה להוסיף בכל פעם כי הדבר משום הכירא שתהיה זהירא מכאן ולהבא בכבוד שבת. ב"ח. ומה"ט נ"ל דאם נאנסה ולא הדליקה כגון שהיתה בבית האסורים וכיוצא דא"צ להוסיף. מ"א סק"ג. א"ר או' ח' תו"ש או' ג' ונראה דה"ה אם לא הדליקה מחמת עוני שלא היה לה כסף לקנות דא"צ להוסיף:`,
  enText:
    'If she forgot several times, she must add a candle each time as a reminder. If she was prevented by circumstances beyond her control, such as imprisonment, she need not add one; the same applies if poverty prevented her from buying candles.',
  sourceUrl:
    'https://www.sefaria.org/Kaf_HaChayim_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A10',
  retrievalOrigin: 'sefaria',
  score: 0.89,
};

const KAF_HACHAYIM_263_11: RetrievedTorahSource = {
  sourceId: 'S5',
  corpus: 'halacha',
  canonicalRef: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:11',
  heRef: 'כף החיים על שולחן ערוך אורח חיים רס״ג י״א',
  book: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim',
  author: 'Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר)',
  siman: '263',
  seif: '11',
  seifKatan: 'אות י״א',
  tradition: 'sephardic',
  rulingKind: 'commentary',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    'יא) וה"ה אם מתחלה היה דרכה להדליק ג׳ נרות בכל פעם אם שכחה צריך להוסיף נר אחד ותדליק כל פעם ד׳ וכן עד"ז לעולם. מחה"ש. וכן אם דרכה להדליק ב׳ נרות ופ"א הדליקה רק א׳ צריך להוסיף. וכן אם מדלקת הרבה ושכחה פ"א וחסר א׳ תדליק יותר שתהא זהירא. א"א או׳ ג׳ ודבר פשוט הוא שצריך להוסיף שמן ותדליק הנוסף אבל לא בשמן שהיתה מדלקת בו ב׳ נרות תדליק בו ג׳ דאדרבא בזה מגרעות נתן דנכבין מהרה וממעטת יותר בכבוד שבת:',
  enText:
    'If she usually lit three candles and forgot, she adds one and thereafter lights four; likewise, if she usually lit two but once lit only one, or if one was missing from a larger number. The added candle needs additional oil; do not divide the same oil among more candles so that they burn out sooner.',
  sourceUrl:
    'https://www.sefaria.org/Kaf_HaChayim_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A11',
  retrievalOrigin: 'sefaria',
  score: 0.88,
};

const KAF_HACHAYIM_263_12: RetrievedTorahSource = {
  sourceId: 'S6',
  corpus: 'halacha',
  canonicalRef: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:12',
  heRef: 'כף החיים על שולחן ערוך אורח חיים רס״ג י״ב',
  book: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim',
  author: 'Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר)',
  siman: '263',
  seif: '12',
  seifKatan: 'אות י״ב',
  tradition: 'sephardic',
  rulingKind: 'commentary',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    'יב) שם בהגה. מדלקת כל ימיה וכו׳ להוסיף על כל נר של מצוה יותר ממה שהיתה רגילה. מט״מ ומהרי״ל. שמעינן מהא תלת. א׳ דאף שרגילה בג׳ תדליק יותר. ב׳ אפי׳ נר מצוה אחר שאינה של שבת. ג׳ משמע דרק הוספה בעינן כגון שתדליק נר גדול יותר או ליתן מעט שמן יותר אבל א״צ להדליק עוד נר לתוספת דלא כהבנת רמ״א ולבוש ונראה להקל בזה לאשה עניה. א״ר או׳ ט׳ מחה״ש. א״א שם:',
  enText:
    'Kaf HaChayim explains that the increase may be fulfilled by making a mitzvah candle larger or adding a little more oil, without necessarily lighting another candle; he notes this as a leniency for a poor woman.',
  sourceUrl:
    'https://www.sefaria.org/Kaf_HaChayim_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A12',
  retrievalOrigin: 'sefaria',
  score: 0.87,
};

const KAF_HACHAYIM_263_13: RetrievedTorahSource = {
  sourceId: 'S7',
  corpus: 'halacha',
  canonicalRef: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:13',
  heRef: 'כף החיים על שולחן ערוך אורח חיים רס״ג י״ג',
  book: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim',
  author: 'Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר)',
  siman: '263',
  seif: '13',
  seifKatan: 'אות י״ג',
  tradition: 'sephardic',
  rulingKind: 'commentary',
  sourceLayer: 'interpretation',
  authorityRank: 70,
  heText:
    'יג) שם בהגה. ג׳ נרות. ויותר טוב שתספיק לעניה אחת כ"כ שמן כדי שתדליק. מהר״ש שער אריה בהגהו׳ כ״י. ברכ״י בשיו״ב או׳ א׳ והביאו השע״ת או׳ ג׳ וכתב אבל המנהג להוסיף נר כדברי מהרי״ל עכ״ל אמנם לפי מ״ש באו׳ הקודם דמהרי״ל לא כתב בהדיא להוסיף נר דיותר טוב להספיק לענים אם אפשר:',
  enText:
    'Kaf HaChayim cites the view that it is better, where possible, to provide a poor woman enough oil to light. He also records the prevailing custom of adding a candle according to Mahari״l, while noting that Mahari״l did not explicitly state that another candle must be added.',
  sourceUrl:
    'https://www.sefaria.org/Kaf_HaChayim_on_Shulchan_Arukh%2C_Orach_Chayim_263%3A13',
  retrievalOrigin: 'sefaria',
  score: 0.86,
};

const ALL_SEVEN_SOURCES = [
  SA_263_1,
  MB_263_5,
  ELIYAH_RABBAH_263_3,
  KAF_HACHAYIM_263_10,
  KAF_HACHAYIM_263_11,
  KAF_HACHAYIM_263_12,
  KAF_HACHAYIM_263_13,
];

function wrapMeta(prose: string, meta: Record<string, unknown>): string {
  return `${prose}\n${TORAH_META_DELIMITER}\n${JSON.stringify(meta)}\n${TORAH_META_END_DELIMITER}`;
}

describe('Torah Citation Grounding — נרות שבת (OC 263:1)', () => {
  it('identifies canonical authors without confusing a work with an authority it cites', () => {
    expect(inferCanonicalAuthor('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toContain('Yaakov Chaim Sofer');
    expect(inferCanonicalAuthor('Mishnah Berurah 263:5')).toContain('Yisrael Meir Kagan');
    expect(inferCanonicalAuthor('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3')).toContain('Eliyahu Shapiro');
    expect(inferCanonicalAuthor('Rema on Shulchan Arukh, Orach Chayim 263:1')).toContain('Moses Isserles');
    expect(inferCanonicalAuthor('Shulchan Arukh, Orach Chayim 263:1')).toContain('Joseph Karo');
    expect(inferCanonicalAuthor('Unknown commentary on Orach Chayim 263:1')).toBeUndefined();
  });

  it('keeps source tradition and ruling labels distinct from work titles alone', () => {
    expect(normalizeTradition(undefined, 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition('sephardic', 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition('ashkenazi', 'Shulchan Arukh, Orach Chayim 263:1')).toBe('general');
    expect(normalizeTradition(undefined, 'Rema on Shulchan Arukh, Orach Chayim 263:1')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:11')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:12')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:13')).toBe('sephardic');
    expect(normalizeRulingKind(undefined, 'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3')).toBe('commentary');
    expect(normalizeRulingKind(undefined, 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('commentary');
    expect(normalizeRulingKind('din', 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10')).toBe('din');
    expect(normalizeRulingKind(undefined, 'Shulchan Arukh, Orach Chayim 263:1')).toBe('din');
    expect(normalizeRulingKind(undefined, 'Mishnah Berurah 263:5', MB_263_5.heText)).toBe('minhag');
    expect(MB_263_5.rulingKind).toBe('minhag');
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

  it('retrieves all seven exact Shabbat candle sources with proper tradition and seifKatan tags', async () => {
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
      if (args.ref === KAF_HACHAYIM_263_11.canonicalRef) {
        return { found: true, ref: KAF_HACHAYIM_263_11.canonicalRef, heRef: KAF_HACHAYIM_263_11.heRef, textHe: KAF_HACHAYIM_263_11.heText, textEn: KAF_HACHAYIM_263_11.enText };
      }
      if (args.ref === KAF_HACHAYIM_263_12.canonicalRef) {
        return { found: true, ref: KAF_HACHAYIM_263_12.canonicalRef, heRef: KAF_HACHAYIM_263_12.heRef, textHe: KAF_HACHAYIM_263_12.heText, textEn: KAF_HACHAYIM_263_12.enText };
      }
      if (args.ref === KAF_HACHAYIM_263_13.canonicalRef) {
        return { found: true, ref: KAF_HACHAYIM_263_13.canonicalRef, heRef: KAF_HACHAYIM_263_13.heRef, textHe: KAF_HACHAYIM_263_13.heText, textEn: KAF_HACHAYIM_263_13.enText };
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
    expect(out.sources).toHaveLength(7);
    expect(refs).toContain('Shulchan Arukh, Orach Chayim 263:1');
    expect(refs).toContain('Mishnah Berurah 263:5');
    expect(refs).toContain('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:11');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:12');
    expect(refs).toContain('Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:13');

    expect(out.sources.find((s) => s.canonicalRef === MB_263_5.canonicalRef)?.seifKatan).toBe('ס״ק ה׳');
    expect(out.sources.find((s) => s.canonicalRef === ELIYAH_RABBAH_263_3.canonicalRef)?.seifKatan).toBe('אות ג׳');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_10.canonicalRef)?.seifKatan).toBe('אות י׳');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_11.canonicalRef)?.seifKatan).toBe('אות י״א');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_12.canonicalRef)?.seifKatan).toBe('אות י״ב');
    expect(out.sources.find((s) => s.canonicalRef === KAF_HACHAYIM_263_13.canonicalRef)?.seifKatan).toBe('אות י״ג');
    const kafSources = out.sources.filter((s) => s.canonicalRef.includes('Kaf HaChayim') && s.siman === '263');
    expect(kafSources).toHaveLength(4);
    expect(kafSources.every((s) => s.rulingKind === 'commentary')).toBe(true);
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
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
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

  it('preserves the verified Mishnah Berurah 263:5 braided-candle attribution', () => {
    expect(
      validateWorkAndSubSectionAttribution({
        claimedAuthority: 'Mishnah Berurah',
        claimedRef: 'Mishnah Berurah 263:1, ס״ק ה׳',
        sourceCanonicalRef: MB_263_5.canonicalRef,
        sourceSeifKatan: MB_263_5.seifKatan,
      }),
    ).toMatchObject({ ok: true });

    expect(
      hasCrossWorkTextMismatch({
        sourceCanonicalRef: MB_263_5.canonicalRef,
        quotedOrClaimedText: 'משני נרות קלועים ביחד ומנהג הגון הוא',
      }),
    ).toBe(false);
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
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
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
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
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
      if (cit.author) expect(sectionText).toContain(cit.author);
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

  it('does not let model metadata promote a commentary or minhag into din', () => {
    const commentaryAnswer = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta('Kaf HaChayim discusses the custom [S4].', {
        confidence: 'high',
        citations: [{
          sourceId: 'S4',
          canonicalRef: KAF_HACHAYIM_263_10.canonicalRef,
          quoteType: 'paraphrase',
          rulingKind: 'din',
        }, {
          sourceId: 'S2',
          canonicalRef: MB_263_5.canonicalRef,
          quoteType: 'paraphrase',
        }],
        layerSummary: {
          original: 'This unbound claim must be removed.',
          interpretation: 'The verified commentary discusses the custom.',
          interpretationSourceIds: ['S2'],
          aiExplanation: 'This is a clearly labelled synthesis.',
          aiExplanationSourceIds: ['S4', 'S2'],
        },
        rulingBreakdown: {
          din: 'The model incorrectly labels this commentary as binding din.',
          dinSourceIds: ['S4'],
          minhag: 'The model adds an unsupported custom label.',
          minhagSourceIds: ['S4'],
        },
        dailyHalachot: [{
          title: 'Additional candle',
          explanation: 'Model metadata incorrectly calls this a binding din.',
          rulingKind: 'din',
          sourceIds: ['S4'],
          practicalImplications: 'This unsupported takeaway must be suppressed.',
        }, {
          title: 'Proper custom',
          explanation: 'The passage describes a custom.',
          rulingKind: 'din',
          sourceIds: ['S2'],
          practicalImplications: 'The source describes this as a proper custom; do not present it as a binding obligation.',
          practicalImplicationsBasis: 'educational_inference',
          practicalImplicationsSourceIds: ['S2'],
        }],
      }),
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
      mode: 'daily_halachot',
    });

    expect(commentaryAnswer.citations[0]?.rulingKind).toBe('commentary');
    expect(commentaryAnswer.layerSummary?.original).toBeUndefined();
    expect(commentaryAnswer.layerSummary?.interpretation).toBe('The verified commentary discusses the custom.');
    expect(commentaryAnswer.layerSummary?.interpretationSourceIds).toEqual(['S2']);
    expect(commentaryAnswer.layerSummary?.originalSourceIds).toBeUndefined();
    expect(commentaryAnswer.layerSummary?.aiExplanation).toBe('This is a clearly labelled synthesis.');
    expect(commentaryAnswer.layerSummary?.aiExplanationSourceIds).toEqual(['S4', 'S2']);
    expect(commentaryAnswer.rulingBreakdown.din).toBeUndefined();
    expect(commentaryAnswer.rulingBreakdown.minhag).toBeUndefined();
    expect(commentaryAnswer.dailyHalachot?.[0]?.rulingKind).toBe('commentary');
    expect(commentaryAnswer.dailyHalachot?.[0]?.practicalImplications).toBeUndefined();
    expect(commentaryAnswer.dailyHalachot?.[1]?.rulingKind).toBe('minhag');
    expect(commentaryAnswer.dailyHalachot?.[1]?.practicalImplicationsBasis).toBe('educational_inference');
    expect(commentaryAnswer.dailyHalachot?.[1]?.practicalImplicationsSourceIds).toEqual(['S2']);

    const minhagAnswer = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta('The passage describes a proper custom [S2].', {
        confidence: 'high',
        citations: [{
          sourceId: 'S2',
          canonicalRef: MB_263_5.canonicalRef,
          quoteType: 'paraphrase',
          rulingKind: 'din',
        }],
        rulingBreakdown: {
          din: 'The model incorrectly promotes this custom to din.',
          dinSourceIds: ['S2'],
          minhag: 'The source describes a proper custom.',
          minhagSourceIds: ['S2'],
        },
      }),
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
    });

    expect(minhagAnswer.citations[0]?.rulingKind).toBe('minhag');
    expect(minhagAnswer.rulingBreakdown.din).toBeUndefined();
    expect(minhagAnswer.rulingBreakdown.minhag).toBe('The source describes a proper custom.');
    expect(minhagAnswer.rulingBreakdown.minhagSourceIds).toEqual(['S2']);
  });

  it('keeps the retrieved work author separate and only accepts a reported authority named in the passage', () => {
    const validated = validateAndBuildTorahAnswer({
      rawOutput: wrapMeta('Kaf HaChayim reports earlier views [S4].', {
        confidence: 'high',
        citations: [{ sourceId: 'S4', canonicalRef: 'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10', quoteType: 'paraphrase' }],
        opinions: {
          hasDifference: false,
          sephardicEntries: [
            {
              authority: 'Kaf HaChayim',
              workTitle: 'Kaf HaChayim',
              location: '263:1, אות י׳',
              explanation: 'The passage cites the Bach.',
              basis: 'explicit',
              reportedAuthority: 'ב"ח',
              sourceIds: ['S4'],
            },
            {
              authority: 'Kaf HaChayim',
              workTitle: 'Kaf HaChayim',
              location: '263:1, אות י׳',
              explanation: 'Unsupported name must not be accepted.',
              basis: 'inferred',
              reportedAuthority: 'Rabbi Chaim Palagi',
              sourceIds: ['S4'],
            },
            {
              authority: 'Kaf HaChayim',
              workTitle: 'Kaf HaChayim',
              location: '263:1, אות י׳',
              explanation: 'A partial word is not evidence of a quoted authority.',
              basis: 'inferred',
              reportedAuthority: 'remind',
              sourceIds: ['S4'],
            },
          ],
        },
      }),
      retrievedSources: ALL_SEVEN_SOURCES,
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-latest',
      pgvectorCount: 0,
      sefariaCount: 7,
    });

    const entries = validated.opinions.sephardicEntries || [];
    expect(entries[0]?.sourceAuthor).toContain('Rabbi Yaakov Chaim Sofer');
    expect(entries[0]?.reportedAuthority).toBe('ב"ח');
    expect(entries[0]?.reportedAuthorityVerified).toBe(true);
    expect(entries[1]?.sourceAuthor).toContain('Rabbi Yaakov Chaim Sofer');
    expect(entries[1]?.reportedAuthority).toBeUndefined();
    expect(entries[1]?.reportedAuthorityVerified).toBe(false);
    expect(entries[2]?.reportedAuthority).toBeUndefined();
    expect(entries[2]?.reportedAuthorityVerified).toBe(false);

    const strings = getTorahAiStrings('ka');
    const { getByTestId, getAllByTestId, queryByText, unmount } = render(
      <TorahOpinionCards
        opinions={validated.opinions}
        citations={validated.citations}
        strings={strings}
        onInspectSources={vi.fn()}
      />,
    );
    expect(getAllByTestId('torah-opinion-source-author')).toHaveLength(3);
    expect(getAllByTestId('torah-opinion-source-author')[0]?.textContent).toContain('Rabbi Yaakov Chaim Sofer');
    expect(getByTestId('torah-opinion-reported-authority').textContent).toContain('ב"ח');
    expect(getAllByTestId('torah-opinion-reported-authority-unverified')).toHaveLength(2);
    expect(queryByText('Rabbi Chaim Palagi')).toBeNull();
    unmount();
  });

  it('includes anti-misattribution rule in the Torah AI Rabbi system prompt', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: ALL_SEVEN_SOURCES,
    });
    expect(prompt).toContain('STRICT WORK & SUB-SECTION ATTRIBUTION');
    expect(prompt).toContain('SOURCE-GENRE VS RULING-STATUS');
    expect(prompt).toContain('Never upgrade a commentary');
    expect(prompt).toContain('If the passage does not establish the status clearly');
    expect(prompt).toContain('NEVER attribute Eliyah Rabbah');
    expect(prompt).toContain('ס״ק ה׳');
    expect(prompt).toContain('Mishnah Berurah 263:5 (ס״ק ה׳ on Shulchan Arukh OC 263:1)');
    expect(prompt).toContain('really does describe two braided wax candles as מנהג הגון');
    expect(prompt).toContain('do not confuse its numbered commentary 263:5 with Shulchan Arukh OC 263:5');
    expect(prompt).toContain('Kaf HaChayim OC 263:1, אות ה׳ separately discusses');
    expect(prompt).toContain('אות ג׳');
    expect(prompt).toContain('אות י׳');
    expect(prompt).toContain('KAF HACHAYIM OC 263:11-13 NUANCE');
    expect(prompt).toContain('Rabbi Yaakov Chaim Sofer');
    expect(prompt).toContain('author=Rabbi Yaakov Chaim Sofer');
    expect(prompt).toContain('Never identify Kaf HaChayim as Rabbi Chaim Palagi');
    expect(prompt).toContain('poor woman');
    expect(prompt).toContain('dividing the same oil');
    expect(prompt).toContain('AUTHOR VS QUOTED AUTHORITY');
    expect(prompt).toContain('TRANSMITTED OPINIONS & COMMUNITY SCOPE');
    expect(prompt).toContain('FORGOTTEN-CANDLE STATUS');
    expect(prompt).toContain('not as the universal baseline din of Shabbat lighting');
    expect(prompt).toContain('Kaf HaChayim\'s stated exceptions for circumstances beyond control or poverty');
    expect(prompt).toContain('SOURCE-LINKED BREAKDOWN');
    expect(prompt).toContain('dinSourceIds');
    expect(prompt).toContain('minhagSourceIds');
    expect(prompt).toContain('Do not turn a transmitted view into the retrieved author');
    expect(prompt).toContain('Do not infer a Sephardic/Ashkenazic community-wide practice from one individual authority');
    expect(prompt).toContain('reportedAuthority');
    expect(prompt).toContain('server-filled');
  });
});
