import { createClient } from '@supabase/supabase-js';
import type {
  RetrievedTorahSource,
  TorahCorpusKind,
  TorahRulingKind,
  TorahSourceLayer,
  TorahTopicScope,
  TorahTradition,
} from '../features/torahAi/torahAiTypes';
import { lookupSefariaSourceServer, type SefariaLookupResult } from './chavrutaLiveBridge';
import { readTorahEnv } from './torahAiAuth';
import {
  containsLeakedInternalToken,
  parseRefMetadata,
  sanitizeSefariaUrl,
} from './torahCitationValidator';

const MAX_RETRIEVED_SOURCES = 8;
const PGVECTOR_TIMEOUT_MS = 4_500;
const SEFARIA_TIMEOUT_MS = 5_500;

interface PgvectorRow {
  id?: string;
  corpus?: string;
  canonical_ref?: string;
  he_ref?: string | null;
  book?: string;
  chapter?: string | null;
  daf?: string | null;
  siman?: string | null;
  seif?: string | null;
  author?: string | null;
  tradition?: string | null;
  ruling_kind?: string | null;
  he_text?: string | null;
  en_text?: string | null;
  ka_text?: string | null;
  source_url?: string | null;
  score?: number | null;
}

export interface RetrievalDeps {
  pgvectorQuery?: (params: {
    query: string;
    scope: TorahTopicScope;
    embedding: number[] | null;
    limit: number;
  }) => Promise<PgvectorRow[]>;
  sefariaLookup?: (args: {
    ref?: string;
    query?: string;
    maxChars?: number;
  }) => Promise<SefariaLookupResult>;
  embedQuery?: (query: string) => Promise<number[] | null>;
}

export interface RetrievalOutput {
  sources: RetrievedTorahSource[];
  pgvectorCount: number;
  sefariaCount: number;
  usedFallback: boolean;
}

/** Returns a well-known author only when the canonical work title identifies that author unambiguously. */
export function inferCanonicalAuthor(ref: string): string | undefined {
  if (/kaf ha-?chay?im|כף החיים/i.test(ref)) return 'Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר)';
  if (/magen avraham|מגן אברהם/i.test(ref)) return 'Rabbi Avraham Gombiner (רבי אברהם אבלי הלוי גומבינר)';
  if (/mishnah berurah|משנה ברורה/i.test(ref)) return 'Rabbi Yisrael Meir Kagan (רבי ישראל מאיר הכהן)';
  if (/eliyah? rabbah|אליהו רבה/i.test(ref)) return 'Rabbi Eliyahu Shapiro (רבי אליהו שפירא)';
  if (/\brema\b|\br\.?m\.?a\.?\b|רמ״א|רמא/i.test(ref)) return 'Rabbi Moses Isserles (רבי משה איסרליש)';
  if (/shulchan aru?kh|שולחן ערוך/i.test(ref) && !/harav|הרב/i.test(ref)) return 'Rabbi Joseph Karo (רבי יוסף קארו)';
  return undefined;
}

function normalizeCorpus(raw?: string | null): Exclude<TorahCorpusKind, 'all'> {
  const clean = (raw || '').toLowerCase();
  if (
    clean === 'torah' ||
    clean === 'talmud' ||
    clean === 'halacha' ||
    clean === 'rishonim' ||
    clean === 'acharonim' ||
    clean === 'kabbalah'
  ) {
    return clean;
  }
  return 'sefaria';
}

export function normalizeTradition(raw?: string | null, ref = ''): TorahTradition {
  const clean = (raw || '').toLowerCase();
  const isRemaOrHarav =
    /rema|ramah|isserles|shulchan arukh harav|שולחן ערוך הרב|רמ״א|רמא/i.test(ref);
  const isMechaberBase =
    /^(?:shulchan aru?kh|shulhan aru?kh|שולחן ערוך|שו["״]ע)/i.test(ref.trim()) && !isRemaOrHarav;
  // The Mechaber's base text is foundational/shared, even if an older corpus row
  // carries an inferred Sephardic/Ashkenazi tag.
  if (isMechaberBase) return 'general';
  if (clean === 'sephardic' || clean === 'ashkenazi') return clean;
  if (
    /rema|ramah|mishnah berurah|biur halacha|eliy?ah?u?\s+rabbah|elia\s+rabbah|sha'?arei teshuvah|arukh hashulchan|shulchan arukh harav|chazon ish|igrot moshe|magen avraham|\btaz\b|\bshach\b|ashkenaz|רמ״א|רמא|משנה ברורה|ביאור הלכה|אליהו?\s+רבה|ערוך השולחן|אגרות משה|מגן אברהם|חזון איש/i.test(
      ref,
    )
  ) {
    return 'ashkenazi';
  }
  if (
    /beit yosef|yalkut yosef|yabia omer|kaf ha-?chay?im|ben ish chai|ovadia|sephard|ספרד|בית יוסף|ילקוט יוסף|יביע אומר|כף החיים|בן איש חי/i.test(
      ref,
    )
  ) {
    return 'sephardic';
  }
  return 'general';
}

export function normalizeRulingKind(raw?: string | null, ref = '', passageText = ''): TorahRulingKind {
  const clean = (raw || '').toLowerCase();
  // Preserve every explicit passage-level ruling label before applying work-based defaults.
  if (clean === 'din' || clean === 'minhag' || clean === 'segulah' || clean === 'practice' ||
      clean === 'disputed' || clean === 'aggadah' || clean === 'commentary') {
    return clean;
  }
  if (/machloket|disput|מחלוקת/i.test(ref)) return 'disputed';
  if (/segul|סגול/i.test(ref)) return 'segulah';
  if (/minhag|מנהג/i.test(ref)) return 'minhag';
  // A passage-level explicit description such as מנהג הגון is stronger than a work-level commentary default.
  if (/מנהג\s+הגון|proper\s+custom|good\s+custom/i.test(passageText)) return 'minhag';
  // Nosei keilim are commentaries; a work title alone does not make every
  // passage a binding din. Passage-level metadata may still label a specific ruling.
  if (/mishnah berurah|biur halacha|eliy?ah?u?\s+rabbah|elia\s+rabbah|kaf ha-?chay?im|magen avraham|\btaz\b|\bshach\b|arukh hashulchan/i.test(ref)) {
    return 'commentary';
  }
  if (/shulchan aru?kh|mishneh torah|rambam|\btur\b|igrot moshe|yabia omer|yalkut yosef|tzitz eliezer/i.test(ref)) {
    return 'din';
  }
  if (/zohar|tikunei|etz chayim|kabbal/i.test(ref)) return 'commentary';
  return clean === 'din' ? 'din' : 'commentary';
}

/**
 * Assigns authoritative tier rank (lower = higher primary authority):
 * 10 Tanakh → 20 Mishnah/Tosefta → 30 Bavli/Yerushalmi → 40 Rambam/Rif →
 * 50 Tur → 60 Shulchan Arukh/Rema → 70 Major Commentaries/Nosei Keilim →
 * 80 Responsa → 90 Kabbalah/other → 100 fallback.
 */
export function computeAuthorityRank(ref: string, corpus?: string): number {
  const clean = ref.trim();
  if (/^(Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|I+ Samuel|I+ Kings|Isaiah|Jeremiah|Ezekiel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Psalms|Proverbs|Job|Song of Songs|Ruth|Lamentations|Ecclesiastes|Esther|Daniel|Ezra|Nehemiah|I+ Chronicles)\b/i.test(clean) || /^בראשית|שמות|ויקרא|במדבר|דברים|תהילים|משלי|ישעיהו|ירמיהו|יחזקאל/.test(clean)) {
    return 10;
  }
  if (/\b(Mishnah|Tosefta|Pirkei Avot)\b|משנה|אבות/i.test(clean) && !/Mishnah Berurah|משנה ברורה/i.test(clean)) {
    return 20;
  }
  if (/\b(Jerusalem Talmud|Yerushalmi)\b|ירושלמי/i.test(clean)) {
    return 30;
  }
  if (
    /^(Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah)\s+\d{1,3}[ab]/i.test(
      clean,
    )
  ) {
    return 30;
  }
  if (/\b(Mishneh Torah|Rambam|Rif|Alfasi)\b|משנה תורה|רמב״ם|רי״ף/i.test(clean)) {
    return 40;
  }
  if (/\b(Tur|Arba'?ah Turim)\b|טור\s/i.test(clean)) {
    return 50;
  }
  // Check Responsa (80) and Commentaries/Nosei Keilim (70) BEFORE bare section names (Orach Chayim / Yoreh Deah / ...)
  // so "Igrot Moshe, Orach Chayim 1:96" and "Yabia Omer, Orach Chayim 6:22" are never misranked as Shulchan Arukh (60).
  if (
    /\b(Igrot Moshe|Yabia Omer|Yalkut Yosef|Tzitz Eliezer|Teshuvot|Responsa|Shu"?t|Radvaz|Chatam Sofer|Noda BiYehudah|Minchat Yitzchak|Shevet HaLevi)\b|שו״ת|אגרות משה|יביע אומר|ילקוט יוסף|ציץ אליעזר|חתם סופר|נודע ביהודה/i.test(
      clean,
    )
  ) {
    return 80;
  }
  if (
    /\b(Rashi|Tosafot|Ramban|Rashba|Rosh|Ritva|Ran|Beit Yosef|Mishnah Berurah|Biur Halacha|Eliy?ah?u?\s+Rabbah|Elia\s+Rabbah|Aruch HaShulchan|Magen Avraham|Taz|Shach|Kaf Ha-?Chay?im|Shulchan Arukh HaRav|Chazon Ish|Meiri)\b|רש״י|תוספות|רמב״ן|רשב״א|רא״ש|בית יוסף|משנה ברורה|אליהו?\s+רבה|ערוך השולחן|מגן אברהם|כף החיים|חזון איש/i.test(
      clean,
    )
  ) {
    return 70;
  }
  if (/\b(Shulchan Aru?kh|Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat|Rema)\b|שולחן ערוך|רמ״א/i.test(clean)) {
    return 60;
  }
  if (/\b(Zohar|Tikunei|Etz Chayim|Ben Ish Chai)\b|זוהר|קבלה/i.test(clean) || corpus === 'kabbalah') {
    return 90;
  }
  if (corpus === 'torah') return 15;
  if (corpus === 'talmud') return 32;
  if (corpus === 'halacha') return 62;
  if (corpus === 'rishonim') return 70;
  if (corpus === 'acharonim') return 78;
  return 100;
}

/** Separates primary canonical source texts from later interpretations/commentaries/responsa. */
export function classifySourceLayer(ref: string, corpus?: string): TorahSourceLayer {
  const rank = computeAuthorityRank(ref, corpus);
  // Tanakh (10), Mishnah (20), Talmud (30), Rambam/Rif (40), Tur (50), Shulchan Arukh/Rema (60)
  return rank <= 60 ? 'original' : 'interpretation';
}

function normalizeSectionShorthand(raw: string): string {
  return raw
    .replace(/\bOC\b/gi, 'Orach Chayim')
    .replace(/\bYD\b/gi, 'Yoreh Deah')
    .replace(/\bEH\b/gi, 'Even HaEzer')
    .replace(/\bCM\b/gi, 'Choshen Mishpat')
    .replace(/\bMB\b/gi, 'Mishnah Berurah')
    .replace(/\bSA\b/gi, 'Shulchan Arukh')
    .replace(/\bMT\b/gi, 'Mishneh Torah');
}

const TRACTATE_NAMES_RE =
  'Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah';

const TANAKH_BOOKS_RE =
  'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Psalms|Proverbs|Isaiah|Jeremiah|Ezekiel|Job|Ecclesiastes|Song of Songs|Ruth|Lamentations|Esther|Daniel';

const MULTILINGUAL_TRACTATE_MAP: ReadonlyArray<{ pattern: RegExp; canonical: string }> = [
  // Georgian & Hebrew tractate names (with optional Georgian case endings)
  { pattern: /(?:ბერახოთ|ბერახოტ|ბრახოთ)(?:ი|ის|ს|ში|ზე|მა)?|ברכות/gi, canonical: 'Berakhot' },
  { pattern: /(?:შაბათ)(?:ი|ის|ს|ში|ზე|მა|ით)?|שבת/gi, canonical: 'Shabbat' },
  { pattern: /(?:ერუვინ)(?:ი|ის|ს|ში)?|עירובין|ערובין/gi, canonical: 'Eruvin' },
  { pattern: /(?:ფესახიმ|პესახიმ|ფესახ|პესახ)(?:ი|ის|ს|ში)?|פסחים/gi, canonical: 'Pesachim' },
  { pattern: /(?:იომა)(?:ი|ის|ს|ში)?|יומא/gi, canonical: 'Yoma' },
  { pattern: /(?:სუკა|სუქა|სუკოთ|სუქოთ)(?:ი|ის|ს|ში)?|סוכה/gi, canonical: 'Sukkah' },
  { pattern: /(?:ბეიცა)(?:ი|ის|ს|ში)?|ביצה/gi, canonical: 'Beitzah' },
  { pattern: /(?:როშ\s+ჰაშანა)(?:ი|ის|ს|ში)?|ראש\s+השנה/gi, canonical: 'Rosh Hashanah' },
  { pattern: /(?:თაანით|ტაანით)(?:ი|ის|ს|ში)?|תענית/gi, canonical: 'Taanit' },
  { pattern: /(?:მეგილა)(?:ი|ის|ს|ში)?|מגילה/gi, canonical: 'Megillah' },
  { pattern: /(?:მოედ\s+კატან|მოედ\s+ქატან)(?:ი|ის|ს)?|מועד\s+קטן/gi, canonical: 'Moed Katan' },
  { pattern: /(?:ხაგიგა)(?:ი|ის|ს)?|חגיגה/gi, canonical: 'Chagigah' },
  { pattern: /(?:იევამოთ|იევამოტ)(?:ი|ის|ს)?|יבמות/gi, canonical: 'Yevamot' },
  { pattern: /(?:ქეთუბოთ|კეტუბოთ|ქეთუბოტ)(?:ი|ის|ს)?|כתובות/gi, canonical: 'Ketubot' },
  { pattern: /(?:ნედარიმ)(?:ი|ის|ს)?|נדרים/gi, canonical: 'Nedarim' },
  { pattern: /(?:ნაზირ)(?:ი|ის|ს)?|נזיר/gi, canonical: 'Nazir' },
  { pattern: /(?:სოტა|სოთა)(?:ი|ის|ს)?|סוטה/gi, canonical: 'Sotah' },
  { pattern: /(?:გიტინ|გიტტინ)(?:ი|ის|ს)?|גיטין/gi, canonical: 'Gittin' },
  { pattern: /(?:ქიდუშინ|კიდუშინ)(?:ი|ის|ს)?|קידושין/gi, canonical: 'Kiddushin' },
  { pattern: /(?:ბავა\s+კამა|ბავა\s+ქამა)(?:ი|ის|ს)?|בבא\s+קמא/gi, canonical: 'Bava Kamma' },
  { pattern: /(?:ბავა\s+მეცია)(?:ი|ის|ს)?|בבא\s+מציעא/gi, canonical: 'Bava Metzia' },
  { pattern: /(?:ბავა\s+ბათრა|ბავა\s+ბატრა)(?:ი|ის|ს)?|בבא\s+בתרא/gi, canonical: 'Bava Batra' },
  { pattern: /(?:სანჰედრინ)(?:ი|ის|ს)?|סנהדרין/gi, canonical: 'Sanhedrin' },
  { pattern: /(?:მაკოთ|მაქოთ)(?:ი|ის|ს)?|מכות/gi, canonical: 'Makkot' },
  { pattern: /(?:შევუოთ|შევუოტ)(?:ი|ის|ს)?|שבועות/gi, canonical: 'Shevuot' },
  { pattern: /(?:ავოდა\s+ზარა)(?:ი|ის|ს)?|עבודה\s+זרה/gi, canonical: 'Avodah Zarah' },
  { pattern: /(?:ჰორაიოთ|ჰორაიოტ)(?:ი|ის|ს)?|הוריות/gi, canonical: 'Horayot' },
  { pattern: /(?:ზევახიმ)(?:ი|ის|ს)?|זבחים/gi, canonical: 'Zevachim' },
  { pattern: /(?:მენახოთ)(?:ი|ის|ს)?|מנחות/gi, canonical: 'Menachot' },
  { pattern: /(?:ხულინ)(?:ი|ის|ს)?|חולין/gi, canonical: 'Chullin' },
  { pattern: /(?:ნიდა)(?:ი|ის|ს)?|נידה|נדה/gi, canonical: 'Niddah' },
];

const MULTILINGUAL_TANAKH_MAP: ReadonlyArray<{ pattern: RegExp; canonical: string }> = [
  { pattern: /(?:ბერეშით|დაბადება|დაბადების)(?:ი|ის|ს|ში)?|בראשית/gi, canonical: 'Genesis' },
  { pattern: /(?:შემოთ|გამოსვლა|გამოსვლის)(?:ი|ის|ს|ში)?|שמות/gi, canonical: 'Exodus' },
  { pattern: /(?:ვაიკრა|ლევიანნი|ლევიანთა)(?:ი|ის|ს|ში)?|ויקרא/gi, canonical: 'Leviticus' },
  { pattern: /(?:ბამიდბარ|რიცხვნი|რიცხვთა)(?:ი|ის|ს|ში)?|במדבר/gi, canonical: 'Numbers' },
  { pattern: /(?:დევარიმ|მეორე\s+რჯულ|რჯულ)(?:ი|ის|ს|ში)?|דברים/gi, canonical: 'Deuteronomy' },
  { pattern: /(?:თეჰილიმ|ტეჰილიმ|ფსალმუნნ?|ფსალმუნ)(?:ი|ის|ს|ში)?|תהלים|תהילים/gi, canonical: 'Psalms' },
  { pattern: /(?:მიშლეი|იგავნ)(?:ი|ის|ს)?|משלי/gi, canonical: 'Proverbs' },
  { pattern: /(?:იეშაიაჰუ|ესაია)(?:ს|ში)?|ישעיהו|ישעיה/gi, canonical: 'Isaiah' },
  { pattern: /(?:ირმიაჰუ|იერემია)(?:ს|ში)?|ירמיהו|ירמיה/gi, canonical: 'Jeremiah' },
  { pattern: /(?:იეხეზკელ|ეზეკიელ)(?:ი|ის|ს)?|יחזקאל/gi, canonical: 'Ezekiel' },
];

const HEBREW_GEMATRIA_VALUES: Readonly<Record<string, number>> = {
  א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9,
  י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90,
  ק: 100, ר: 200, ש: 300, ת: 400,
};

function convertHebrewNumeral(raw: string): number | null {
  const cleaned = raw.replace(/["״׳'\s]/g, '');
  if (!cleaned || cleaned.length > 4) return null;
  let total = 0;
  let previousValue = Number.POSITIVE_INFINITY;
  for (const ch of cleaned) {
    const val = HEBREW_GEMATRIA_VALUES[ch];
    if (!val || val > previousValue) return null;
    // Hebrew numerals are conventionally written in descending value order.
    // This rejects ordinary words such as "אחד" (one) being mistaken for 13.
    previousValue = val;
    total += val;
  }
  return total > 0 && total <= 999 ? total : null;
}

/**
 * Converts an explicit Hebrew halachic citation into Sefaria's canonical English ref.
 * Only maps Orach Chayim citations with an explicit siman; it never guesses a missing siman.
 */
function normalizeHebrewHalachaRefs(raw: string): string {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (ref: string) => {
    const key = ref.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(ref); }
  };

  const sa = /(?:שולחן\s+ערוך|שו["״]ע)[\s,]+(?:אורח\s+חיים|או"ח|אורח\s+חיי?ם)[\s,]+סימן\s*([\u0590-\u05FF"״׳']{1,5})(?:\s+סעיף\s*([\u0590-\u05FF"״׳']{1,5}))?/gi;
  for (const m of raw.matchAll(sa)) {
    const simanNo = convertHebrewNumeral(m[1] ?? '');
    const hasSeif = Boolean(m[2]);
    const seifNo = hasSeif ? convertHebrewNumeral(m[2] ?? '') : null;
    if (simanNo !== null && simanNo <= 999 && (!hasSeif || (seifNo !== null && seifNo <= 99))) {
      // A siman-only citation must remain at siman level; do not invent seif 1.
      add(!hasSeif
        ? `Shulchan Arukh, Orach Chayim ${simanNo}`
        : `Shulchan Arukh, Orach Chayim ${simanNo}:${seifNo}`);
    }
  }

  // Tolerant fallback for Hebrew punctuation/spacing variants in copied citations.
  const saLoose = /(?:שולחן\s*ערוך|שו["״׳]?ע)[\s\S]{0,24}?(?:אורח\s*חיים|או["״׳]?ח)[\s\S]{0,20}?סימן\s*([\u0590-\u05FF"״׳']{1,5})[\s\S]{0,12}?סעיף\s*([\u0590-\u05FF"״׳']{1,5})/gi;
  for (const m of raw.matchAll(saLoose)) {
    const simanNo = convertHebrewNumeral(m[1] ?? '');
    const seifNo = convertHebrewNumeral(m[2] ?? '');
    if (simanNo !== null && simanNo <= 999 && seifNo !== null && seifNo <= 99) {
      add(`Shulchan Arukh, Orach Chayim ${simanNo}:${seifNo}`);
    }
  }

  const mb = /משנה\s+ברורה\s+(?:אורח\s+חיים\s+)?סימן\s*([\u0590-\u05FF"״׳']{1,5})\s*(?:ס"ק|ס״ק|סעיף\s+קטן)\s*([\u0590-\u05FF"״׳']{1,5})/gi;
  for (const m of raw.matchAll(mb)) {
    const simanNo = convertHebrewNumeral(m[1] ?? '');
    const seifKatan = convertHebrewNumeral(m[2] ?? '');
    if (simanNo !== null && simanNo <= 999 && seifKatan !== null && seifKatan <= 99) {
      add(`Mishnah Berurah ${simanNo}:${seifKatan}`);
    }
  }

  const kh = /כף\s+החיים\s+(?:אורח\s+חיים\s+)?(?:סימן\s*)?([\u0590-\u05FF"״׳']{1,5})\s*(?:אות|ס"ק|ס״ק)\s*([\u0590-\u05FF"״׳']{1,5})/gi;
  for (const m of raw.matchAll(kh)) {
    const simanNo = convertHebrewNumeral(m[1] ?? '');
    const otNo = convertHebrewNumeral(m[2] ?? '');
    if (simanNo !== null && simanNo <= 999 && otNo !== null && otNo <= 99) {
      add(`Kaf HaChayim on Shulchan Arukh, Orach Chayim ${simanNo}:1:${otNo}`);
    }
  }

  // Rema's gloss is embedded in the Shulchan Arukh text. A bare "רמ״א שם"
  // is deliberately not resolved without an explicit adjacent Shulchan Arukh citation.
  return out.join(' ; ');
}

/** Normalizes Georgian/Hebrew canonical tractate & Tanakh citations (preserving unknown words untouched). */
function normalizeMultilingualRefs(raw: string): string {
  let out = raw;
  // Normalize Georgian/Hebrew "Mishnah" marker before a known tractate
  out = out.replace(/(?:მიშნათ|მიშნა|משנה)\s+/gi, 'Mishnah ');
  out = out.replace(/(?:თალმუდი|თალმუდ|გემარა|גמרא|תלמוד)\s+/gi, '');

  for (const entry of MULTILINGUAL_TRACTATE_MAP) {
    out = out.replace(
      new RegExp(`(?<![\\u10A0-\\u10FF\\u0590-\\u05FF])(?:${entry.pattern.source})(?![\\u10A0-\\u10FF\\u0590-\\u05FF])`, 'gi'),
      (match, offset: number, full: string) => {
        // Only rewrite when a citation number follows closely (so topic words like "შაბათის სანთლები" or "שבת שלום" stay intact)
        const after = full.slice(offset + match.length);
        if (/^\s*(?:\d{1,3}(?:[ab]|:\d{1,3})|[\u0590-\u05FF]{1,3}["״׳']\s*[:׳']?\s*[\u0590-\u05FF]{1,3}|[\u0590-\u05FF]{1,3}\s*:\s*[\u0590-\u05FF]{1,3}|[\u0590-\u05FF]{1,3}\s+[אב](?![\u0590-\u05FF]))/i.test(after)) {
          return entry.canonical;
        }
        return match;
      },
    );
  }

  for (const entry of MULTILINGUAL_TANAKH_MAP) {
    out = out.replace(
      new RegExp(`(?<![\\u10A0-\\u10FF\\u0590-\\u05FF])(?:${entry.pattern.source})(?![\\u10A0-\\u10FF\\u0590-\\u05FF])`, 'gi'),
      (match, offset: number, full: string) => {
        const after = full.slice(offset + match.length);
        if (/^\s*(?:\d{1,3}(?::\d{1,3})?|[\u0590-\u05FF"״׳']{1,4}\s*[:]\s*[\u0590-\u05FF"״׳']{1,4})/i.test(after)) {
          return entry.canonical;
        }
        return match;
      },
    );
  }

  // Convert Hebrew Mishnah numerals (e.g. "Mishnah Shabbat ב:א" or "Mishnah Shabbat ב׳ א׳") into numeric "chapter:mishnah"
  out = out.replace(
    new RegExp(
      `\\b(Mishnah\\s+(?:${TRACTATE_NAMES_RE}))\\s+([\\u0590-\\u05FF"״׳']{1,4})(?:\\s*:\\s*|\\s+)([\\u0590-\\u05FF"״׳']{1,4})(?![\\u0590-\\u05FF])`,
      'gi',
    ),
    (full, prefix: string, chRaw: string, mRaw: string) => {
      const ch = convertHebrewNumeral(chRaw);
      const m = convertHebrewNumeral(mRaw);
      if (ch !== null && m !== null && ch <= 30 && m <= 30) {
        return `${prefix} ${ch}:${m}`;
      }
      return full;
    },
  );

  // Convert Hebrew Tanakh numeric Hebrew numerals with colon (e.g. "Genesis א:א")
  out = out.replace(
    new RegExp(
      `\\b(${TANAKH_BOOKS_RE})\\s+([\\u0590-\\u05FF"״׳']{1,4})\\s*:\\s*([\\u0590-\\u05FF"״׳']{1,4})(?![\\u0590-\\u05FF])`,
      'gi',
    ),
    (full, book: string, chRaw: string, vRaw: string) => {
      const ch = convertHebrewNumeral(chRaw);
      const v = convertHebrewNumeral(vRaw);
      if (ch !== null && v !== null && ch <= 150 && v <= 176) {
        return `${book} ${ch}:${v}`;
      }
      return full;
    },
  );

  return out;
}

/** Extracts likely explicit canonical refs across Tanakh, Mishnah, Bavli, Yerushalmi, Rambam, Tur, SA/Rema, commentaries, and responsa (EN/HE/KA). */
export function extractCandidateRefs(query: string): string[] {
  const normalizedQuery = normalizeHebrewHalachaRefs(query) + ' ; ' + normalizeMultilingualRefs(normalizeSectionShorthand(query));
  const candidates: string[] = [];
  const patterns: Array<{ re: RegExp; prefix?: string }> = [
    // Major commentaries anchored to a primary ref (must run before bare tractate/Tanakh)
    {
      re: new RegExp(
        `\\b((?:Rashi|Tosafot|Ramban|Rashba|Rosh|Ritva|Ran|Meiri|Ibn Ezra|Sforno|Radak|Maharsha)\\s+on\\s+(?:${TRACTATE_NAMES_RE}|${TANAKH_BOOKS_RE})\\s+\\d{1,3}(?:[ab]|:\\d{1,3})?)\\b`,
        'gi',
      ),
    },
    // Talmud Yerushalmi / Jerusalem Talmud
    { re: /\b((?:Jerusalem Talmud|Yerushalmi)\s+[A-Za-z' ]+\s+\d{1,3}(?:[ab]|:\d{1,3}))\b/gi },
    // Mishnah (excluding Mishnah Berurah)
    { re: /\b(Mishnah\s+(?!Berurah\b)[A-Za-z' ]+\s+\d{1,2}:\d{1,2})\b/gi },
    // Talmud Bavli
    { re: new RegExp(`\\b(${TRACTATE_NAMES_RE})\\s+\\d{1,3}[ab]\\b`, 'gi') },
    // Bare tractate chapter:mishnah (e.g. "Shabbat 2:1", "შაბათი 2:1", "שבת 2:1") → Mishnah Shabbat 2:1
    { re: new RegExp(`\\b(${TRACTATE_NAMES_RE})\\s+\\d{1,2}:\\d{1,2}\\b`, 'gi'), prefix: 'Mishnah ' },
    // Tanakh
    { re: new RegExp(`\\b(${TANAKH_BOOKS_RE})\\s+\\d{1,3}(?::\\d{1,3})?\\b`, 'gi') },
    // Commentaries must be matched before their embedded base-work refs.
    { re: /\b(Kaf Ha-?Chay?im(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3}){0,2}(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    { re: /\b(Eliy?ah?u?\s+Rabbah(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    { re: /\b(Mishnah Berurah\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:ס["״']?ק|seif\s+katan)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    // Shulchan Arukh, Tur, Beit Yosef, Rema, Aruch HaShulchan
    { re: /\b(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Tur|Beit Yosef|Rema|Aruch HaShulchan)\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Rambam / Mishneh Torah
    { re: /\b(Mishneh Torah,?\s+[A-Za-z' ]+\s+\d{1,2}(?::\d{1,2})?)\b/gi },
    { re: /\b(Pirkei Avot\s+\d{1,2}(?::\d{1,2})?)\b/gi },
    // Major Responsa
    { re: /\b((?:Igrot Moshe|Yabia Omer|Tzitz Eliezer|Yalkut Yosef),?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat|Part\s+\d+)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Hebrew Bavli ref (e.g. ברכות ב׳ א׳)
    { re: /([\u0590-\u05FF]+\s+[\u0590-\u05FF"״׳']{1,4}\s+[אב])(?![\u0590-\u05FF])/g },
  ];
  for (const { re, prefix } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalizedQuery)) !== null) {
      const raw = (m[0] || '').replace(/,\s*/g, ', ').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      let ref = prefix ? `${prefix}${raw}` : raw;
      if (/^Yerushalmi\s+/i.test(ref)) {
        ref = ref.replace(/^Yerushalmi\s+/i, 'Jerusalem Talmud ');
      }
      if (/^Rema\s+/i.test(ref)) {
        ref = ref.replace(/^Rema\s+/i, 'Shulchan Arukh, ');
      }
      const lower = ref.toLowerCase();
      // Skip a base ref only when this occurrence is actually embedded inside
      // an already captured richer citation (e.g. Berakhot 2a inside Rashi on Berakhot 2a).
      // Do not suppress a separately stated base source merely because a later
      // commentary citation contains the same canonical prefix.
      const candidateIndex = normalizedQuery.toLowerCase().indexOf(lower);
      const embeddedInExisting = candidates.some((existing) => {
        const existingLower = existing.toLowerCase();
        const existingIndex = normalizedQuery.toLowerCase().indexOf(existingLower);
        return (
          existingIndex >= 0 &&
          candidateIndex >= existingIndex &&
          candidateIndex + lower.length <= existingIndex + existingLower.length
        );
      });
      if (!embeddedInExisting && !candidates.some((c) => c.toLowerCase() === lower)) {
        candidates.push(ref);
      }
    }
  }
  // Preserve the user's citation order even though richer commentary patterns
  // are evaluated before base works to prevent embedded-ref duplication.
  const sourceOrder = new Map<string, number>();
  for (const candidate of candidates) {
    let index = normalizedQuery.toLowerCase().indexOf(candidate.toLowerCase());
    // Canonicalization can rename the matched label (e.g. Yerushalmi -> Jerusalem Talmud).
    if (index < 0 && /^Jerusalem Talmud\s+/i.test(candidate)) {
      const sourceAlias = candidate.replace(/^Jerusalem Talmud\s+/i, "Yerushalmi ");
      index = normalizedQuery.toLowerCase().indexOf(sourceAlias.toLowerCase());
    }
    sourceOrder.set(candidate, index < 0 ? Number.MAX_SAFE_INTEGER : index);
  }
  candidates.sort((a, b) => (sourceOrder.get(a) ?? 0) - (sourceOrder.get(b) ?? 0));
  return candidates.slice(0, 6);
}

/** Canonicalizes bare Shulchan Arukh section refs without inventing a first seif. */
function normalizeBareShulchanArukhRef(ref: string): string {
  const bare = ref.trim();
  if (/^(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}$/i.test(bare)) {
    return `Shulchan Arukh, ${bare}`;
  }
  const saNoSeif = bare.match(/^(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4})$/i);
  if (saNoSeif) {
    return saNoSeif[1]!.replace(/^Shulchan Aru?kh,?\s+/i, 'Shulchan Arukh, ');
  }
  return bare;
}

/** Splits a mapped concept string into direct canonical refs (for /api/texts/) and plain topic keywords (for search-wrapper). */
export function splitConceptQuery(mapped: string): { refs: string[]; keywords: string } {
  const rawRefs = extractCandidateRefs(mapped);
  const refs = rawRefs.map(normalizeBareShulchanArukhRef);
  let keywords = mapped;
  for (const r of rawRefs) {
    const escaped = r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    keywords = keywords.replace(new RegExp(escaped, 'gi'), ' ');
  }
  if (refs.length > 0) {
    keywords = keywords.replace(/\bShulchan Aru?kh,?\s*/gi, ' ');
  }
  keywords = keywords.replace(/\s+/g, ' ').trim();
  return { refs, keywords };
}

/** Builds paired Sephardic/Ashkenazi complementary refs when a halachic Shulchan Arukh siman is referenced. */
export function buildPairedTraditionRefs(existingRefs: string[], query: string, scope: TorahTopicScope): string[] {
  const isHalachic =
    scope === 'halacha' ||
    /shulchan aru?kh|orach chayim|yoreh deah|even haezer|choshen mishpat|sephard|ashkenaz|rema|mishnah berurah|ჰალახ|სეფარდ|აშკენაზ|მინჰაგ|დინი|הלכה|ספרד|אשכנז|רמ״א/i.test(
      query,
    );
  if (!isHalachic) return [];

  const paired: string[] = [];
  const lowerSet = new Set(existingRefs.map((r) => r.toLowerCase()));

  let hasSiman263 = false;
  for (const ref of existingRefs) {
    const ocMatch = ref.match(/Orach Chayim\s+(\d{1,4})/i);
    if (ocMatch) {
      const siman = ocMatch[1];
      if (siman === '263') {
        hasSiman263 = true;
        // Verified Sefaria refs relevant to forgetting Shabbat candle lighting (OC 263:1):
        // - Shulchan Arukh 263:1 includes the Rema's ruling (the gloss is embedded in the base text).
        // - Magen Avraham 263:3 discusses repeated forgetfulness and unavoidable circumstances.
        // - Kaf HaChayim 263:1:10-13 are the comments (אות י׳–י״ג) on Shulchan Arukh 263:1.
        // Do not use Mishnah Berurah 263:5 here: that ref comments on the blessing in seif 5,
        // not the forgotten-lighting ruling in seif 1.
        const exact263Refs = [
          'Shulchan Arukh, Orach Chayim 263:1',
          'Magen Avraham 263:3',
          'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:10',
          'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:11',
          'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:12',
          'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:1:13',
        ];
        for (const exactRef of exact263Refs) {
          const exactLower = exactRef.toLowerCase();
          if (
            !lowerSet.has(exactLower) &&
            !existingRefs.some((r) => r.toLowerCase() === exactLower)
          ) {
            paired.push(exactRef);
            lowerSet.add(exactLower);
          }
        }
        continue;
      }
      const mbRef = `Mishnah Berurah ${siman}`;
      const saRef = `Shulchan Arukh, Orach Chayim ${siman}:1`;
      if (!lowerSet.has(mbRef.toLowerCase()) && !existingRefs.some((r) => /mishnah berurah/i.test(r))) {
        paired.push(mbRef);
        lowerSet.add(mbRef.toLowerCase());
      }
      if (!lowerSet.has(saRef.toLowerCase()) && !existingRefs.some((r) => /shulchan aru?kh/i.test(r))) {
        paired.push(saRef);
        lowerSet.add(saRef.toLowerCase());
      }
    }
    const mbMatch = ref.match(/Mishnah Berurah\s+(\d{1,4})/i);
    if (mbMatch) {
      const siman = mbMatch[1];
      const saRef = `Shulchan Arukh, Orach Chayim ${siman}:1`;
      if (!lowerSet.has(saRef.toLowerCase()) && !existingRefs.some((r) => /shulchan aru?kh/i.test(r))) {
        paired.push(saRef);
        lowerSet.add(saRef.toLowerCase());
      }
    }
  }
  return paired.slice(0, hasSiman263 ? 7 : 2);
}

/** Sorts retrieved sources so authoritative primary texts precede secondary/later commentaries while honoring relevance. */
export function sortSourcesByAuthority(sources: RetrievedTorahSource[]): RetrievedTorahSource[] {
  return [...sources].sort((a, b) => {
    const rankA = a.authorityRank ?? computeAuthorityRank(a.canonicalRef, a.corpus);
    const rankB = b.authorityRank ?? computeAuthorityRank(b.canonicalRef, b.corpus);
    // Keep high-similarity pgvector matches competitive, otherwise order strictly by primary authority tier
    const effectiveA = rankA - a.score * 18;
    const effectiveB = rankB - b.score * 18;
    if (effectiveA !== effectiveB) return effectiveA - effectiveB;
    return rankA - rankB;
  });
}

/** Returns true when text contains Georgian (Mkhedruli/Asomtavruli) characters. */
export function hasGeorgianScript(text: string): boolean {
  return /[\u10A0-\u10FF]/.test(text);
}

const GEORGIAN_CONCEPT_MAPPINGS: ReadonlyArray<{ pattern: RegExp; query: string }> = [
  // Specific Shabbat sub-topics before generic Shabbat
  {
    pattern: /შაბათ[^\n]{0,24}(?:სანთ|ნერ)|სანთლ[^\n]{0,16}(?:ანთ|შაბათ)|ნეროთ|nerot shabbat|shabbat candles/i,
    query: 'Orach Chayim 263 Shabbat candles',
  },
  {
    pattern: /კაბალათ შაბათ|ქაბალათ შაბათ|kabbalat shabbat/i,
    query: 'Orach Chayim 267 Kabbalat Shabbat',
  },
  {
    pattern: /ჰავდალ|havdalah/i,
    query: 'Orach Chayim 296 havdalah',
  },
  {
    pattern: /ქიდუშინ|ქორწინ|ხუფა|ჩუფა|ქეთუბ|marriage|chuppah|ketubah|kiddushin/i,
    query: 'Even HaEzer 61 marriage chuppah',
  },
  {
    pattern: /ქიდუშ|კიდუშ|kiddush/i,
    query: 'Orach Chayim 271 kiddush',
  },
  {
    pattern: /მუკცე|მუქცე|muktzeh|muktze/i,
    query: 'Orach Chayim 308 muktzeh',
  },
  {
    pattern: /ერუვ|eruv/i,
    query: 'Eruvin 2a eruv',
  },
  {
    pattern: /პიკუახ ნეფეშ|პიქუახ ნეფეშ|სიცოცხლის გადარჩ|pikuach nefesh/i,
    query: 'Yoma 85b pikuach nefesh',
  },
  // Core existing mappings (preserved verbatim for backward compatibility)
  {
    pattern: /მეზუზ|mezuz/i,
    query: 'Shulchan Arukh Yoreh Deah 285 mezuzah',
  },
  {
    pattern: /შაბათ|shabbat|sabbath|השהיה|חזרה/i,
    query: 'Shabbat cooking shehiyah chazarah Orach Chayim 253',
  },
  {
    pattern: /კრიათ შემა|ქრიათ შემა|შემა ისრაელ|\bშემა\b|shema|קריאת שמע/i,
    query: 'Berakhot 2a Shema evening',
  },
  {
    pattern: /სეგულ|segul|მინჰაგ|minhag|დინი|\bdin\b/i,
    query: 'Shulchan Arukh minhag din custom',
  },
  {
    pattern: /კაბალ|kabbal|ზოჰარ|zohar/i,
    query: 'Zohar',
  },
  {
    pattern: /კაშრუთ|ქაშრუთ|კოშერ|ქოშერ|ხორც[^\n]{0,20}რძ|რძ[^\n]{0,20}ხორც|kashrut|kosher|meat.*milk/i,
    query: 'Yoreh Deah 87 meat milk',
  },
  // Prayer, blessings & daily ritual items
  {
    pattern: /თეფილინ|ტეფილინ|ტფილინ|თფილინ|tefillin|tefilin/i,
    query: 'Orach Chayim 25 tefillin',
  },
  {
    pattern: /ციცით|ტალით|ტალეთ|თალით|tzitzit|tallit/i,
    query: 'Orach Chayim 8 tzitzit tallit',
  },
  {
    pattern: /ნეტილათ|ნეტილატ|ხელების დაბან|ხელის დაბან|netilat yadayim/i,
    query: 'Orach Chayim 158 netilat yadayim',
  },
  {
    pattern: /ბირკატ ჰამაზონ|ბირქათ ჰამაზონ|ბენჩინგ|სუფრის ლოცვ|birkat hamazon/i,
    query: 'Orach Chayim 184 Birkat Hamazon',
  },
  {
    pattern: /მოდე ანი|modeh ani/i,
    query: 'Orach Chayim 1 modeh ani',
  },
  {
    pattern: /კადიშ|ყადიშ|kaddish/i,
    query: 'Orach Chayim 55 kaddish',
  },
  {
    pattern: /კდუშა|ქდუშა|kedushah/i,
    query: 'Orach Chayim 125 kedushah',
  },
  {
    pattern: /ჰალელ|hallel/i,
    query: 'Orach Chayim 422 Hallel',
  },
  {
    pattern: /თაშლიხ|tashlich/i,
    query: 'Orach Chayim 583 tashlich',
  },
  {
    pattern: /სელიხოთ|სელიჰოთ|selichot/i,
    query: 'Orach Chayim 581 selichot',
  },
  {
    pattern: /ბრახა|ბერახა|კურთხევ|bracha|berakha|blessing/i,
    query: 'Berakhot 35a blessings',
  },
  {
    pattern: /ლოცვ|თეფილა|თფილა|ამიდა|შმონე ესრე|prayer|tefil|amidah/i,
    query: 'Orach Chayim 89 prayer',
  },
  // Holidays & Fasts
  {
    pattern: /პესახ|ფესახ|მაცა|სედერ|ხამეც|ჰამეც|pesach|passover|chametz|matzah/i,
    query: 'Orach Chayim 431 Pesach chametz matzah',
  },
  {
    pattern: /სუკოთ|სუკა|სუქოთ|სუქა|ლულავ|ეთროგ|ესროგ|sukkot|sukkah|lulav|etrog/i,
    query: 'Orach Chayim 625 sukkah lulav',
  },
  {
    pattern: /შავუოთ|შავუოტ|shavuot/i,
    query: 'Orach Chayim 494 Shavuot',
  },
  {
    pattern: /ხანუკ|ჰანუკ|სევივონ|დრეიდლ|chanukah|hanukkah/i,
    query: 'Orach Chayim 670 Chanukah',
  },
  {
    pattern: /პურიმ|ფურიმ|მეგილ|ესთერ|purim|megillah/i,
    query: 'Orach Chayim 685 Purim megillah',
  },
  {
    pattern: /როშ ჰაშან|შოფარ|rosh hashanah|shofar/i,
    query: 'Orach Chayim 582 Rosh Hashanah shofar',
  },
  {
    pattern: /იომ ქიფურ|იომ კიფურ|ქიფურ|ყიფურ|yom kippur/i,
    query: 'Orach Chayim 604 Yom Kippur',
  },
  {
    pattern: /თიშა ბეავ|ტიშა ბეავ|tisha b'?av|tisha bav/i,
    query: 'Orach Chayim 551 Tisha BAv',
  },
  {
    pattern: /მარხვ|თაანით|ტაანით|taanit|fast day/i,
    query: 'Orach Chayim 549 fast days',
  },
  {
    pattern: /როშ ხოდეშ|როშ ჰოდეშ|ახალი თვე|rosh chodesh/i,
    query: 'Orach Chayim 417 Rosh Chodesh',
  },
  {
    pattern: /სფირათ ჰაომერ|სეფირათ|ომერ|sefirat haomer/i,
    query: 'Orach Chayim 489 Sefirat HaOmer',
  },
  {
    pattern: /ტუ ბიშვატ|ტუ ბიშვათ|tu bishvat/i,
    query: 'Rosh Hashanah 2a new year trees',
  },
  {
    pattern: /ლაგ ბაომერ|lag baomer/i,
    query: 'Orach Chayim 493 Lag BaOmer',
  },
  // Mitzvot, ethics & interpersonal laws
  {
    pattern: /ცედაკ|ქველმოქმ|შემოწირ|მაასერ|tzedakah|charity/i,
    query: 'Yoreh Deah 247 tzedakah',
  },
  {
    pattern: /ბიქურ ხოლიმ|ბიკურ ხოლიმ|ავადმყოფ|bikur cholim/i,
    query: 'Yoreh Deah 335 bikur cholim',
  },
  {
    pattern: /კიბუდ ავ|მშობლ[^\n]{0,16}პატივ|kibud av/i,
    query: 'Yoreh Deah 240 kibud av vaem',
  },
  {
    pattern: /ლაშონ ჰარა|ჭორ|ცილისწამ|lashon hara/i,
    query: 'Leviticus 19:16 lashon hara',
  },
  {
    pattern: /თეშუვ|ტეშუვ|მონანიებ|teshuvah|repentance/i,
    query: 'Mishneh Torah Repentance 1:1',
  },
  {
    pattern: /თორის სწავლ|თალმუდ თორა|ლიმუდ თორა|talmud torah/i,
    query: 'Yoreh Deah 246 Talmud Torah',
  },
  {
    pattern: /ფიც|ნედარ|ნედერ|nedarim|vows/i,
    query: 'Yoreh Deah 203 vows',
  },
  // Lifecycle
  {
    pattern: /ბრით მილ|ბრიტ მილ|წინადაცვეთ|brit milah|bris/i,
    query: 'Yoreh Deah 260 brit milah',
  },
  {
    pattern: /ბარ მიცვ|ბათ მიცვ|bar mitzvah|bat mitzvah/i,
    query: 'Orach Chayim 53 bar mitzvah',
  },
  {
    // Trigger only on an immersion/tevilah concept; generic bottle or utensil questions
    // must not be routed automatically to Yoreh Deah 120.
    pattern: /ტבילათ კეილიმ|ტבילათ კელიმ|ტבילა|ტביל|טבילת כלים|טבילה|טבילת|tevilat keilim|tevilas keilim|tevilah|immersion of utensils/i,
    // Retrieve the baseline law and Rav Moshe's directly relevant responsum, then search
    // the dispute over disposable glass bottles that are emptied and deliberately reused.
    query: 'Shulchan Arukh, Yoreh Deah 120; Igrot Moshe, Yoreh Deah 2:40; tevilat keilim disposable glass bottle reuse',
  },
  {
    pattern: /მიკვე|მიქვე|ტვილა|mikveh/i,
    query: 'Yoreh Deah 201 mikveh',
  },
  {
    pattern: /ნიდა|ტაჰარათ|niddah|taharah/i,
    query: 'Yoreh Deah 183 niddah',
  },
  {
    pattern: /განქორწინ|გეტი|divorce|gittin/i,
    query: 'Even HaEzer 119 gittin divorce',
  },
  {
    pattern: /დაკრძალვ|გარდაცვ|შივა|აველუთ|გლოვ|shiva|avelut|mourning|burial/i,
    query: 'Yoreh Deah 340 mourning avelut',
  },
  {
    pattern: /პიდიონ ჰაბენ|პირმშო|pidyon haben/i,
    query: 'Yoreh Deah 305 pidyon haben',
  },
  {
    pattern: /გიურ|კონვერს|giyur|conversion/i,
    query: 'Yoreh Deah 268 conversion giyur',
  },
  // Canonical works & Torah sections
  {
    pattern: /იერუშალმ|yerushalmi|jerusalem talmud/i,
    query: 'Jerusalem Talmud Berakhot 1:1',
  },
  {
    pattern: /მიშნა ბრურ|mishnah berurah/i,
    query: 'Mishnah Berurah 1:1',
  },
  {
    pattern: /მიშნა|mishnah/i,
    query: 'Mishnah Berakhot 1:1',
  },
  {
    pattern: /თალმუდ|გემარ|talmud|gemara/i,
    query: 'Berakhot 2a',
  },
  {
    pattern: /რამბამ|rambam|mishneh torah/i,
    query: 'Mishneh Torah',
  },
  {
    pattern: /შულხან არუხ|შულჰან არუხ|shulchan arukh/i,
    query: 'Shulchan Arukh Orach Chayim 1:1',
  },
  {
    pattern: /თოსაფოთ|ტოსაფოთ|tosafot/i,
    query: 'Tosafot on Berakhot 2a',
  },
  {
    pattern: /რაში|რასი|rashi/i,
    query: 'Rashi on Genesis 1:1',
  },
  {
    pattern: /ათი მცნებ|ასერეთ ჰადიბროთ|ten commandments/i,
    query: 'Exodus 20:1',
  },
  {
    pattern: /თორა|ხუმაშ|ფარაშა|პარაშა|chumash|parasha/i,
    query: 'Genesis 1:1',
  },
];

/** Matches known Georgian/transliterated Torah concepts to canonical Sefaria search phrases. */
export function matchGeorgianConceptQuery(query: string): string | null {
  const cleaned = query
    .replace(/[?!.,;:()[\]{}"'״׳]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = cleaned.toLowerCase();
  for (const entry of GEORGIAN_CONCEPT_MAPPINGS) {
    if (entry.pattern.test(lower)) {
      return entry.query;
    }
  }
  return null;
}

/** Extracts focused Hebrew/English topic search terms for Sefaria Search fallback. */
export function buildSefariaSearchQuery(query: string, scope: TorahTopicScope): string {
  const cleaned = query
    .replace(/[?!.,;:()[\]{}"'״׳]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // If the query already contains an explicit canonical citation (EN/HE/KA), keep it intact
  // without letting broad concept mappings hijack it or prepending "Shulchan Arukh ".
  const explicitRefs = extractCandidateRefs(query);
  if (explicitRefs.length > 0) {
    return explicitRefs[0]!;
  }

  // Apply concept mappings only when the learner's query contains Georgian script.
  // Hebrew-only questions should remain native Hebrew search phrases: broad mappings
  // such as שבת must not replace a specific query about shehiyah/chazarah or candle lighting.
  // Mixed Georgian/Hebrew questions still use the Georgian concept mapping so a term such
  // as טבילה inside a Georgian sentence reaches its canonical halachic topic.
  if (hasGeorgianScript(cleaned)) {
    const mapped = matchGeorgianConceptQuery(cleaned);
    if (mapped) return mapped;
  }

  // Keep otherwise-unmapped Hebrew phrases intact (Sefaria indexes Hebrew natively).
  const hebrewTokens = cleaned.match(/[\u0590-\u05FF]{2,}/g);
  if (hebrewTokens && hebrewTokens.length > 0) {
    return hebrewTokens.slice(0, 6).join(' ');
  }

  const stop = new Set([
    'what', 'how', 'does', 'the', 'and', 'for', 'with', 'about', 'from', 'into',
    'between', 'compare', 'difference', 'rule', 'rules', 'say', 'says', 'please',
    'რა', 'როგორ', 'რატომ', 'არის', 'და', 'ან', 'თუ', 'რომ', 'შესახებ', 'ამბობს',
    'განსხვავება', 'შორის', 'განმარტავს', 'მიხედვით', 'წესია', 'უნდა', 'შეიძლება',
    'მითხარი', 'ამიხსენი', 'გთხოვ',
  ]);
  // Never send raw Georgian script to Sefaria (Sefaria does not index Georgian).
  // Only keep Latin/English/Hebrew tokens; if none remain, return '' so the caller
  // relies on pgvector or translates the Georgian query to Hebrew/English first.
  const tokens = cleaned
    .split(' ')
    .filter((w) => w.length >= 3 && !hasGeorgianScript(w) && !stop.has(w.toLowerCase()))
    .slice(0, 6);
  if (tokens.length === 0) {
    return '';
  }
  const scopePrefix =
    scope === 'halacha'
      ? 'Shulchan Arukh '
      : scope === 'kabbalah'
        ? 'Zohar '
        : '';
  return `${scopePrefix}${tokens.join(' ')}`.trim().slice(0, 140);
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

const EMBEDDING_UNAVAILABLE_CACHE_TTL_MS = 10 * 60_000;
let embeddingUnavailableUntilMs = 0;

export function resetEmbeddingNegativeCacheForTest(): void {
  embeddingUnavailableUntilMs = 0;
}

async function defaultEmbedQuery(
  query: string,
  geminiApiKey?: string,
): Promise<number[] | null> {
  const key = (geminiApiKey || '').trim();
  if (!key) return null;
  if (Date.now() < embeddingUnavailableUntilMs) return null;
  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          model: 'models/text-embedding-004',
          content: { parts: [{ text: query.slice(0, 1500) }] },
          outputDimensionality: 768,
        }),
      },
    );
    if (res.status === 404 || res.status === 410) {
      embeddingUnavailableUntilMs = Date.now() + EMBEDDING_UNAVAILABLE_CACHE_TTL_MS;
      return null;
    }
    if (!res.ok) return null;
    const body = (await res.json()) as { embedding?: { values?: number[] } };
    const values = body.embedding?.values;
    return Array.isArray(values) && values.length === 768 ? values : null;
  } catch {
    return null;
  }
}

async function defaultPgvectorQuery(params: {
  query: string;
  scope: TorahTopicScope;
  embedding: number[] | null;
  limit: number;
  runtimeEnv?: unknown;
}): Promise<PgvectorRow[]> {
  const supabaseUrl =
    readTorahEnv('SUPABASE_URL', params.runtimeEnv) ||
    readTorahEnv('VITE_SUPABASE_URL', params.runtimeEnv);
  const supabaseKey =
    readTorahEnv('SUPABASE_PUBLISHABLE_KEY', params.runtimeEnv) ||
    readTorahEnv('VITE_SUPABASE_PUBLISHABLE_KEY', params.runtimeEnv);

  if (!supabaseUrl || !supabaseKey) return [];

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.rpc('match_torah_sources', {
    query_text: params.query.slice(0, 400),
    query_embedding: params.embedding,
    corpus_filter: params.scope === 'all' ? null : params.scope,
    match_count: params.limit,
  });
  if (error || !Array.isArray(data)) return [];
  return data as PgvectorRow[];
}

function mapPgvectorRow(row: PgvectorRow, index: number): RetrievedTorahSource | null {
  const ref = (row.canonical_ref || '').trim();
  if (!ref) return null;
  const heText = row.he_text?.trim() || undefined;
  const enText = row.en_text?.trim() || undefined;
  const kaText = row.ka_text?.trim() || undefined;
  if (!heText && !enText && !kaText) return null;
  const parsedMeta = parseRefMetadata(ref);
  const corpus = normalizeCorpus(row.corpus);
  return {
    sourceId: `S${index + 1}`,
    corpus,
    canonicalRef: ref,
    heRef: row.he_ref || undefined,
    book: row.book || parsedMeta.book,
    chapter: row.chapter || parsedMeta.chapter,
    daf: row.daf || parsedMeta.daf,
    siman: row.siman || parsedMeta.siman,
    seif: row.seif || parsedMeta.seif,
    seifKatan: parsedMeta.seifKatan,
    author: row.author || inferCanonicalAuthor(ref),
    tradition: normalizeTradition(row.tradition, ref),
    rulingKind: normalizeRulingKind(row.ruling_kind, ref, `${heText || ''} ${enText || ''}`),
    sourceLayer: classifySourceLayer(ref, corpus),
    authorityRank: computeAuthorityRank(ref, corpus),
    heText,
    enText,
    kaText,
    sourceUrl: sanitizeSefariaUrl(row.source_url, ref),
    retrievalOrigin: 'pgvector',
    score: typeof row.score === 'number' ? row.score : 0.7,
    localTalmud: parsedMeta.localTalmud,
  };
}

function computeSefariaRelevanceScore(params: {
  canonicalRef: string;
  heText?: string | undefined;
  enText?: string | undefined;
  inferredCorpus: Exclude<TorahCorpusKind, 'all'>;
  scope: TorahTopicScope;
  searchPhrase?: string | undefined;
  isDirectRef?: boolean | undefined;
}): number {
  if (params.isDirectRef) return 0.92;
  const rawTerms = (params.searchPhrase || '')
    .toLowerCase()
    .replace(/[?!.,;:()[\]{}"'״׳]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !hasGeorgianScript(t));
  if (rawTerms.length === 0) return 0.52;

  const refLower = params.canonicalRef.toLowerCase();
  const bodyLower = `${params.enText || ''} ${params.heText || ''}`.toLowerCase();
  let refMatches = 0;
  let bodyMatches = 0;
  for (const term of rawTerms) {
    if (refLower.includes(term)) refMatches += 1;
    else if (bodyLower.includes(term)) bodyMatches += 1;
  }
  const weightedOverlap = Math.min(1, (refMatches * 1.25 + bodyMatches * 0.85) / rawTerms.length);
  const scopeBonus = params.scope !== 'all' && params.inferredCorpus === params.scope ? 0.08 : 0;
  return Number(Math.min(0.9, 0.42 + weightedOverlap * 0.4 + scopeBonus).toFixed(3));
}

function mapSefariaResult(
  result: SefariaLookupResult,
  fallbackRef: string,
  index: number,
  corpusHint: Exclude<TorahCorpusKind, 'all'>,
  options?: { scope?: TorahTopicScope; searchPhrase?: string; isDirectRef?: boolean },
): RetrievedTorahSource | null {
  // A candidate that only partially matched Sefaria search is not a verified source.
  // Real Sefaria lookups always provide a status; undefined remains accepted for
  // legacy injected retrieval adapters and existing deterministic test fixtures.
  if (!result.found || (result.verificationStatus && result.verificationStatus !== 'verified')) return null;
  const ref = (result.ref || fallbackRef || '').trim();
  if (!ref) return null;
  const heText = result.textHe?.trim() ? result.textHe.slice(0, 2600) : undefined;
  const enText = result.textEn?.trim() ? result.textEn.slice(0, 2200) : undefined;
  // Never accept an empty Sefaria search hit without actual retrieved text for verification
  if (!heText && !enText) return null;
  const parsedMeta = parseRefMetadata(ref);
  const inferredCorpus: Exclude<TorahCorpusKind, 'all'> =
    /shulchan aru?kh|orach chayim|yoreh deah|even haezer|choshen mishpat|mishnah berurah|eliy?ah?u?\s+rabbah|elia\s+rabbah|mishneh torah|rambam|tur|arukh hashulchan|kaf ha-?chay?im|igrot moshe|yabia omer|yalkut yosef|tzitz eliezer/i.test(
      ref,
    )
      ? 'halacha'
      : /zohar|kabbal|etz chayim/i.test(ref)
        ? 'kabbalah'
        : parsedMeta.localTalmud || /jerusalem talmud|yerushalmi|mishnah/i.test(ref)
          ? 'talmud'
          : corpusHint;
  return {
    sourceId: `S${index + 1}`,
    corpus: inferredCorpus,
    canonicalRef: ref,
    heRef: result.heRef,
    book: parsedMeta.book,
    chapter: parsedMeta.chapter,
    daf: parsedMeta.daf,
    siman: parsedMeta.siman,
    seif: parsedMeta.seif,
    seifKatan: parsedMeta.seifKatan,
    author: inferCanonicalAuthor(ref),
    tradition: normalizeTradition(undefined, ref),
    rulingKind: normalizeRulingKind(undefined, ref, `${heText || ''} ${enText || ''}`),
    sourceLayer: classifySourceLayer(ref, inferredCorpus),
    authorityRank: computeAuthorityRank(ref, inferredCorpus),
    heText,
    enText,
    sourceUrl: sanitizeSefariaUrl(undefined, ref),
    retrievalOrigin: 'sefaria',
    score: computeSefariaRelevanceScore({
      canonicalRef: ref,
      heText,
      enText,
      inferredCorpus,
      scope: options?.scope ?? 'all',
      searchPhrase: options?.searchPhrase,
      isDirectRef: options?.isDirectRef,
    }),
    localTalmud: parsedMeta.localTalmud,
  };
}

/**
 * Hybrid retrieval orchestrator:
 * 1) Queries Supabase pgvector (match_torah_sources) when configured.
 * 2) Falls back to / supplements from live Sefaria Texts + Search verification (including paired Sephardic/Ashkenazi refs).
 * 3) Rejects empty-text hits, deduplicates by canonical ref, sorts by authoritative primary-source hierarchy, and assigns S1..S8.
 */
export async function retrieveVerifiedTorahSources(params: {
  query: string;
  scope: TorahTopicScope;
  maxSources?: number | undefined;
  searchTermsOverride?: string | undefined;
  geminiApiKey?: string | undefined;
  runtimeEnv?: unknown;
  deps?: RetrievalDeps | undefined;
}): Promise<RetrievalOutput> {
  const limit = Math.min(Math.max(params.maxSources ?? MAX_RETRIEVED_SOURCES, 1), 10);
  const query = params.query.trim().slice(0, 500);
  if (!query) {
    return { sources: [], pgvectorCount: 0, sefariaCount: 0, usedFallback: false };
  }

  const embedFn = params.deps?.embedQuery
    ? params.deps.embedQuery
    : (q: string) => defaultEmbedQuery(q, params.geminiApiKey);
  const pgFn = params.deps?.pgvectorQuery
    ? params.deps.pgvectorQuery
    : (p: { query: string; scope: TorahTopicScope; embedding: number[] | null; limit: number }) =>
        defaultPgvectorQuery({ ...p, runtimeEnv: params.runtimeEnv });
  const sefariaFn = params.deps?.sefariaLookup ?? lookupSefariaSourceServer;

  // Step 1: pgvector hybrid search (never throws; gracefully empty if table unseeded/unavailable)
  const embedding = await withTimeout(embedFn(query), 2_200, null);
  const pgRows = await withTimeout(
    pgFn({ query, scope: params.scope, embedding, limit }),
    PGVECTOR_TIMEOUT_MS,
    [],
  );

  const combined: RetrievedTorahSource[] = [];
  const seenRefs = new Set<string>();
  let pgvectorCount = 0;

  for (const row of pgRows) {
    const mapped = mapPgvectorRow(row, combined.length);
    if (!mapped) continue;
    const key = mapped.canonicalRef.toLowerCase();
    if (seenRefs.has(key)) continue;
    seenRefs.add(key);
    combined.push(mapped);
    pgvectorCount += 1;
    if (combined.length >= limit) break;
  }

  // Step 2: Live Sefaria fallback/supplement whenever explicit refs exist or pgvector returned < 4 results
  const candidateRefs = extractCandidateRefs(query);
  const overrideClean =
    typeof params.searchTermsOverride === 'string'
      ? params.searchTermsOverride
          .replace(/[?!.,;:()[\]{}"'`]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140)
      : '';
  const validOverride =
    overrideClean &&
    !hasGeorgianScript(overrideClean) &&
    !containsLeakedInternalToken(overrideClean)
      ? overrideClean
      : '';

  // For Georgian/conceptual questions without an explicit ref, split the concept mapping into:
  //   (a) canonical direct refs fetched via /api/texts/<ref>
  //   (b) plain topic keywords sent to /api/search-wrapper (avoiding concatenated "Orach Chayim 263 Shabbat candles" 0-hit bug).
  const conceptMapped =
    candidateRefs.length === 0 && !validOverride && hasGeorgianScript(query)
      ? matchGeorgianConceptQuery(query)
      : null;
  const conceptSplit = conceptMapped ? splitConceptQuery(conceptMapped) : null;

  const baseRefs = candidateRefs.length > 0 ? candidateRefs : conceptSplit?.refs ?? [];
  const pairedRefs = buildPairedTraditionRefs(
    [...baseRefs, ...combined.map((s) => s.canonicalRef)],
    query,
    params.scope,
  );
  const allDirectRefs = [...baseRefs];
  for (const pRef of pairedRefs) {
    if (!allDirectRefs.some((r) => r.toLowerCase() === pRef.toLowerCase())) {
      allDirectRefs.push(pRef);
    }
  }

  const runDirectRefWithRetry = async (ref: string): Promise<SefariaLookupResult> => {
    const first = await withTimeout(
      sefariaFn({ ref, maxChars: 2400 }),
      SEFARIA_TIMEOUT_MS,
      { found: false, reason: 'sefaria_lookup_timeout' },
    );
    if (
      !first.found &&
      (first.reason === 'sefaria_lookup_timeout' || first.reason === 'sefaria_lookup_error')
    ) {
      return withTimeout(
        sefariaFn({ ref, maxChars: 2400 }),
        SEFARIA_TIMEOUT_MS,
        { found: false, reason: 'sefaria_lookup_timeout' },
      );
    }
    return first;
  };

  const needSefaria = combined.length < Math.min(4, limit) || allDirectRefs.length > 0;
  let sefariaCount = 0;
  const corpusHint: Exclude<TorahCorpusKind, 'all'> =
    params.scope === 'all' ? 'sefaria' : params.scope;

  if (needSefaria) {
    const lookups: Array<Promise<{ ref: string; res: SefariaLookupResult; isDirectRef: boolean }>> = [];
    let effectiveSearchPhrase = '';

    for (const ref of allDirectRefs) {
      if (seenRefs.has(ref.toLowerCase())) continue;
      lookups.push(
        runDirectRefWithRetry(ref).then((res) => ({ ref, res, isDirectRef: true })),
      );
    }

    if (lookups.length === 0 || combined.length === 0) {
      const searchPhrase =
        validOverride ||
        (conceptSplit ? conceptSplit.keywords : buildSefariaSearchQuery(query, params.scope));
      effectiveSearchPhrase = searchPhrase;
      if (searchPhrase) {
        lookups.push(
          withTimeout(
            sefariaFn({ query: searchPhrase, maxChars: 2400 }).then((res) => ({
              ref: searchPhrase,
              res,
              isDirectRef: false,
            })),
            SEFARIA_TIMEOUT_MS,
            { ref: searchPhrase, res: { found: false }, isDirectRef: false },
          ),
        );
      }
    }

    const settled = await Promise.all(lookups);
    const secondaryCandidates: string[] = [];

    for (const { ref, res, isDirectRef } of settled) {
      if (res.found) {
        const mapped = mapSefariaResult(res, ref, combined.length, corpusHint, {
          scope: params.scope,
          searchPhrase: effectiveSearchPhrase,
          isDirectRef,
        });
        if (mapped && !seenRefs.has(mapped.canonicalRef.toLowerCase())) {
          seenRefs.add(mapped.canonicalRef.toLowerCase());
          combined.push(mapped);
          sefariaCount += 1;
        }
      }
      if (Array.isArray(res.sources)) {
        for (const extra of res.sources) {
          const extraRef = (extra.ref || '').trim();
          if (extraRef && !seenRefs.has(extraRef.toLowerCase()) && !secondaryCandidates.includes(extraRef)) {
            secondaryCandidates.push(extraRef);
          }
        }
      }
    }

    // Prioritize secondary Sefaria hits by primary authority tier before fetching their full text (up to 3)
    const secondaryRefs = secondaryCandidates
      .sort((a, b) => computeAuthorityRank(a, corpusHint) - computeAuthorityRank(b, corpusHint))
      .slice(0, 3);

    if (combined.length < limit && secondaryRefs.length > 0) {
      const extraSettled = await Promise.all(
        secondaryRefs.map((ref) =>
          withTimeout(
            sefariaFn({ ref, maxChars: 1800 }).then((res) => ({ ref, res })),
            SEFARIA_TIMEOUT_MS,
            { ref, res: { found: false } },
          ),
        ),
      );
      for (const { ref, res } of extraSettled) {
        if (combined.length >= limit) break;
        const mapped = mapSefariaResult(res, ref, combined.length, corpusHint, {
          scope: params.scope,
          searchPhrase: effectiveSearchPhrase,
          isDirectRef: false,
        });
        if (mapped && !seenRefs.has(mapped.canonicalRef.toLowerCase())) {
          seenRefs.add(mapped.canonicalRef.toLowerCase());
          combined.push(mapped);
          sefariaCount += 1;
        }
      }
    }
  }

  // Sort by authoritative primary-source hierarchy, then re-index sourceIds sequentially (S1, S2, ...)
  const ranked = sortSourcesByAuthority(combined).slice(0, limit).map((src, i) => ({
    ...src,
    sourceId: `S${i + 1}`,
  }));

  return {
    sources: ranked,
    pgvectorCount,
    sefariaCount,
    usedFallback: pgvectorCount === 0 && sefariaCount > 0,
  };
}
