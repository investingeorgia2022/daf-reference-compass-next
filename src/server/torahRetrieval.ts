import { createClient } from '@supabase/supabase-js';
import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahCorpusKind,
  TorahRulingKind,
  TorahSourceLayer,
  TorahTopicScope,
  TorahTradition,
} from '../features/torahAi/torahAiTypes';
import { lookupSefariaSourceServer, type SefariaLookupResult } from './chavrutaLiveBridge';
import { readTorahEnv } from './torahAiAuth';
import {
  parseRefMetadata,
  sanitizeSefariaUrl,
} from './torahCitationValidator';
import { matchOfflineResponsaReferences } from './torahOfflineReferences';
import {
  buildKnownHebrewConceptSearchQuery,
  sanitizeHebrewSearchText,
} from './torahHebrewSearchPipeline';

const MAX_RETRIEVED_SOURCES = 10;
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
  offlineReferenceCount?: number | undefined;
  usedFallback: boolean;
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
  // Sefaria's OC 301:46 segment includes both the Mechaber text and the Rema gloss;
  // do not label the combined passage as exclusively Sephardic or Ashkenazic.
  if (/Shulchan Aru?kh,?\s+Orach Chayim\s+301:46/i.test(ref)) return 'general';
  if (clean === 'sephardic' || clean === 'ashkenazi') return clean;
  if (
    /rema|ramah|mishnah berurah|biur halacha|eliy?ah?u?\s+rabbah|elia\s+rabbah|sha'?arei teshuvah|arukh hashulchan|shulchan arukh harav|chazon ish|igrot moshe|iggerot moshe|minchat shlomo|avnei nezer|chelkat yaakov|siftei kohen|turei zahav|magen avraham|\btaz\b|\bshach\b|ashkenaz|רמ״א|רמא|משנה ברורה|ביאור הלכה|אליהו?\s+רבה|ערוך השולחן|אגרות משה|מנחת שלמה|אבני נזר|חלקת יעקב|שפתי כהן|טורי זהב|מגן אברהם|חזון איש/i.test(
      ref,
    )
  ) {
    return 'ashkenazi';
  }
  if (
    /beit yosef|shulchan aru?kh(?! harav)|yalkut yosef|yabia omer|or le?tzion|ohr le?tzion|kaf ha-?chay?im|ben ish chai|ovadia|sephard|ספרד|שולחן ערוך(?! הרב)|בית יוסף|ילקוט יוסף|יביע אומר|אור לציון|כף החיים|בן איש חי/i.test(
      ref,
    )
  ) {
    return 'sephardic';
  }
  return 'general';
}

export function normalizeRulingKind(raw?: string | null, ref = ''): TorahRulingKind {
  const clean = (raw || '').toLowerCase();
  if (
    clean === 'din' ||
    clean === 'minhag' ||
    clean === 'segulah' ||
    clean === 'practice' ||
    clean === 'disputed' ||
    clean === 'aggadah' ||
    clean === 'commentary'
  ) {
    return clean;
  }
  if (/machloket|disput|מחלוקת/i.test(ref)) return 'disputed';
  if (/segul|סגול/i.test(ref)) return 'segulah';
  if (/minhag|מנהג/i.test(ref)) return 'minhag';
  if (/shulchan aru?kh|mishnah berurah|eliy?ah?u?\s+rabbah|elia\s+rabbah|kaf ha-?chay?im|siftei kohen|turei zahav|mishneh torah|rambam|tur|arukh hashulchan|igrot moshe|iggerot moshe|yabia omer|or le?tzion|ohr le?tzion|minchat shlomo|avnei nezer|chelkat yaakov|yalkut yosef|tzitz eliezer/i.test(ref)) {
    return 'din';
  }
  if (/zohar|tikunei|etz chayim|kabbal/i.test(ref)) return 'commentary';
  return 'commentary';
}

/**
 * Assigns authoritative tier rank (lower = higher primary authority):
 * 10 Tanakh → 20 Mishnah/Tosefta → 30 Bavli/Yerushalmi → 35 Geonim →
 * 40 Rambam/Rif → 50 Tur → 60 Shulchan Arukh/Rema → 70 Major Commentaries/Nosei Keilim →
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
  if (/\b(Geonim|Gaonim|Geonic|Rav Saadia Gaon|Rav Hai Gaon|Rav Sherira Gaon|Teshuvot HaGeonim|Halachot Gedolot|Sheiltot|Halachot Pesukot)\b|גאונים|תשובות הגאונים|הלכות גדולות|שאילתות/i.test(clean)) {
    return 35;
  }
  if (/\b(Mishneh Torah|Rambam|Rif|Alfasi|Forbidden Foods|Ma'?akhalot Asurot)\b|משנה תורה|רמב״ם|רי״ף/i.test(clean)) {
    return 40;
  }
  if (/\b(Tur|Arba'?ah Turim)\b|טור\s/i.test(clean)) {
    return 50;
  }
  // Check Responsa (80) and Commentaries/Nosei Keilim (70) BEFORE bare section names (Orach Chayim / Yoreh Deah / ...)
  // so "Igrot Moshe, Orach Chayim 1:96" and "Yabia Omer, Orach Chayim 6:22" are never misranked as Shulchan Arukh (60).
  if (
    /\b(Igrot Moshe|Iggerot Moshe|Yabia Omer|Or Le?Tzion|Ohr Le?Tzion|Minchat Shlomo|Avnei Nezer|Chelkat Yaakov|Yalkut Yosef|Tzitz Eliezer|Teshuvot|Responsa|Shu"?t|Radvaz|Chatam Sofer|Noda BiYehudah|Minchat Yitzchak|Shevet HaLevi)\b|שו״ת|אגרות משה|יביע אומר|אור לציון|מנחת שלמה|אבני נזר|חלקת יעקב|ילקוט יוסף|ציץ אליעזר|חתם סופר|נודע ביהודה/i.test(
      clean,
    )
  ) {
    return 80;
  }
  if (
    /\b(Rashi|Tosafot|Ramban|Rashba|Rosh|Ritva|Ran|Beit Yosef|Mishnah Berurah|Biur Halacha|Eliy?ah?u?\s+Rabbah|Elia\s+Rabbah|Aruch HaShulchan|Magen Avraham|Taz|Shach|Siftei Kohen|Turei Zahav|Kaf Ha-?Chay?im|Shulchan Arukh HaRav|Chazon Ish|Meiri)\b|רש״י|תוספות|רמב״ן|רשב״א|רא״ש|בית יוסף|משנה ברורה|אליהו?\s+רבה|ערוך השולחן|מגן אברהם|שפתי כהן|טורי זהב|כף החיים|חזון איש/i.test(
      clean,
    )
  ) {
    return 70;
  }
  if (/\b(Shulchan Aru?kh|Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat|Rema)\b|שולחן ערוך|רמ״א/i.test(clean)) {
    return 60;
  }
  if (/\b(Peninei Halakhah)\b/i.test(clean)) return 75;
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
  // Tanakh (10), Mishnah (20), Talmud (30), Geonim (35), Rambam/Rif (40), Tur (50), Shulchan Arukh/Rema (60)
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

function convertHebrewNumeral(raw: string, max = 250): number | null {
  const cleaned = raw.replace(/["״׳'”’\s]/g, '');
  if (!cleaned || cleaned.length > 4) return null;
  let total = 0;
  for (const ch of cleaned) {
    const val = HEBREW_GEMATRIA_VALUES[ch];
    if (!val) return null;
    total += val;
  }
  return total > 0 && total <= max ? total : null;
}

const HALACHA_NON_NUMERAL_WORDS = new Set([
  'סימן', 'סי', 'סעיף', 'סע', 'אות', 'סק', 'אורח', 'חיים', 'יורה', 'דעה',
  'אבן', 'העזר', 'חושן', 'משפט', 'שולחן', 'ערוך', 'שו', 'כף', 'משנה', 'ברורה',
  'וכו', 'על', 'של', 'בהגה', 'שם', 'דף', 'פרק', 'הלכה', 'הלכות', 'כל', 'גם',
  'לא', 'זה', 'זאת', 'הוא', 'היא', 'מה', 'אל', 'אם', 'או', 'רק', 'עד', 'בין',
  'אחר', 'קודם', 'שבת', 'דין', 'כאן', 'קטן',
]);

function parseHalachaNumber(raw: string, max: number): number | null {
  const cleaned = raw.replace(/["״׳'”’\s]/g, '');
  if (!cleaned || HALACHA_NON_NUMERAL_WORDS.has(cleaned)) return null;
  if (/^\d{1,4}$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isInteger(num) && num >= 1 && num <= max ? num : null;
  }
  return convertHebrewNumeral(cleaned, max);
}

const HEBREW_HALACHA_SECTIONS: ReadonlyArray<{
  patternSource: string;
  canonical: 'Orach Chayim' | 'Yoreh Deah' | 'Even HaEzer' | 'Choshen Mishpat';
  maxSiman: number;
}> = [
  { patternSource: 'אורח\\s+חיים|או["״׳\'”’]?ח', canonical: 'Orach Chayim', maxSiman: 697 },
  { patternSource: 'יורה\\s+דעה|יו["״׳\'”’]?ד', canonical: 'Yoreh Deah', maxSiman: 403 },
  { patternSource: 'אבן\\s+העזר|אה["״׳\'”’]?ע', canonical: 'Even HaEzer', maxSiman: 178 },
  { patternSource: 'חושן\\s+משפט|חו["״׳\'”’]?מ', canonical: 'Choshen Mishpat', maxSiman: 427 },
];

/**
 * Normalizes Hebrew Shulchan Arukh and Kaf HaChayim citations conservatively:
 * - Preserves siman-only citations (e.g. "שולחן ערוך, אורח חיים, סימן רס״ג" -> "Shulchan Arukh, Orach Chayim 263") without inventing ":1".
 * - Emits "siman:seif" only when an explicit seif is present and cleanly parsed.
 * - Uses Sefaria's verified 2-segment Kaf HaChayim format ("siman:ot", schema: [Siman, Seif Katan, Paragraph]), never "siman:1:ot".
 * - Leaves incomplete, ranged, or ambiguous citations unresolved (unchanged).
 */
export function normalizeHebrewHalachaRefs(raw: string): string {
  const numTok = '[\\u0590-\\u05FF"״׳\'”’\\d]{1,6}';
  const sep = '(?:\\s*,\\s*|\\s+)';
  const simanLabel = '(?:סימן|סי["״׳\'”’]?)(?![\\u0590-\\u05FF])(?:\\s*[:,]?\\s*|\\s+)';
  const tailRe = (subLabelSource: string) =>
    `(?:(\\s*:\\s*)(${numTok})?(?![\\u0590-\\u05FF\\d])|${sep}(${subLabelSource})(?:\\s+(${numTok})(?![\\u0590-\\u05FF\\d]))?)?(\\s*[-–—]\\s*[\\u0590-\\u05FF\\d])?`;

  const applyRule = (
    input: string,
    workPrefixSource: string,
    canonicalPrefix: string,
    subLabelSource: string,
    section: (typeof HEBREW_HALACHA_SECTIONS)[number],
    rejectSmallSeif: boolean,
  ): string => {
    const re = new RegExp(
      `(?<![\\u0590-\\u05FF])([ובלכמה]?)${workPrefixSource}${sep}(?:${section.patternSource})${sep}(?:${simanLabel})?(${numTok})(?![\\u0590-\\u05FF\\d])${tailRe(subLabelSource)}`,
      'g',
    );
    return input.replace(
      re,
      (
        full,
        leadPrefix: string,
        simanRaw: string,
        colonSep: string | undefined,
        colonNumRaw: string | undefined,
        subLabel: string | undefined,
        subNumRaw: string | undefined,
        rangeTail: string | undefined,
      ) => {
        const siman = parseHalachaNumber(simanRaw, section.maxSiman);
        if (siman === null) return full;
        // Leave ranges (e.g. "סימן רס״ג–רס״ד" or "סעיף א׳–ב׳") unresolved rather than truncating to a single section.
        if (rangeTail) return full;

        const outLead = leadPrefix ? `${leadPrefix} ` : '';

        // Explicit colon form (e.g. "רס״ג:א׳" or "רס״ג : ג׳")
        if (colonSep !== undefined) {
          if (!colonNumRaw) return full;
          const subNum = parseHalachaNumber(colonNumRaw, 99);
          if (subNum === null) return full;
          return `${outLead}${canonicalPrefix} ${section.canonical} ${siman}:${subNum}`;
        }

        // Explicit sub-section keyword (e.g. "סעיף א׳" / "אות י׳")
        if (subLabel !== undefined) {
          if (rejectSmallSeif && /^סעיף\s+קטן/.test(subLabel)) return full;
          if (!subNumRaw) return full;
          const subNum = parseHalachaNumber(subNumRaw, 99);
          if (subNum === null) return full;
          return `${outLead}${canonicalPrefix} ${section.canonical} ${siman}:${subNum}`;
        }

        return `${outLead}${canonicalPrefix} ${section.canonical} ${siman}`;
      },
    );
  };

  let out = raw;
  const kafWorkPrefix = 'כף\\s+החיים(?:\\s+על\\s+(?:שולחן\\s+ערוך|שו["״׳\'”’]?ע))?';
  const saWorkPrefix = '(?:שולחן\\s+ערוך|שו["״׳\'”’]?ע)';
  const kafSubLabel = 'אות|ס["״׳\'”’]?ק|סעיף\\s+קטן';
  const saSubLabel = 'סעיף\\s+קטן|סעיף|סע["״׳\'”’]?|ס["׳’]';

  for (const section of HEBREW_HALACHA_SECTIONS) {
    // Run Kaf HaChayim before Shulchan Arukh so "כף החיים על שולחן ערוך ..." keeps its commentator prefix.
    out = applyRule(
      out,
      kafWorkPrefix,
      'Kaf HaChayim on Shulchan Arukh,',
      kafSubLabel,
      section,
      false,
    );
    out = applyRule(out, saWorkPrefix, 'Shulchan Arukh,', saSubLabel, section, true);
  }
  return out;
}

/** Normalizes Georgian/Hebrew canonical tractate, halacha & Tanakh citations (preserving unknown words untouched). */
function normalizeMultilingualRefs(raw: string): string {
  let out = normalizeHebrewHalachaRefs(raw);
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
  const normalizedQuery = normalizeMultilingualRefs(normalizeSectionShorthand(query));
  const candidates: string[] = [];
  const rawMatched: string[] = [];
  const patterns: Array<{ re: RegExp; prefix?: string }> = [
    // Parse multi-part modern halachic references before their embedded tractate-like suffixes.
    { re: /\b(Peninei Halakhah,?\s+Shabbat\s+\d{1,2}:\d{1,2}:\d{1,2})\b/gi },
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
    { re: new RegExp(`(?<!Halakhah, )\\b(${TRACTATE_NAMES_RE})\\s+\\d{1,2}:\\d{1,2}\\b`, 'gi'), prefix: 'Mishnah ' },
    // Tanakh
    { re: new RegExp(`\\b(${TANAKH_BOOKS_RE})\\s+\\d{1,3}(?::\\d{1,3})?\\b`, 'gi') },
    // Mishnah Berurah, Eliyah Rabbah, Kaf HaChayim, Shach, Taz (must run before bare Shulchan Arukh)
    { re: /\b(Mishnah Berurah\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:ס["״']?ק|seif\s+katan)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    { re: /\b(Eliy?ah?u?\s+Rabbah(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    { re: /\b(Kaf Ha-?Chay?im(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF"״׳'\d]{1,4})?)\b/gi },
    { re: /\b((?:Siftei Kohen|Turei Zahav)\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Shulchan Arukh, Tur, Beit Yosef, Rema, Aruch HaShulchan
    { re: /\b(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Tur|Beit Yosef|Rema|Aruch HaShulchan)\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Rambam / Mishneh Torah
    { re: /\b(Mishneh Torah,?\s+[A-Za-z' ]+\s+\d{1,2}(?::\d{1,2})?)\b/gi },
    // Pirkei Avot
    { re: /\b(Pirkei Avot\s+\d{1,2}(?::\d{1,2})?)\b/gi },
    // Major Responsa
    { re: /\b((?:Igrot Moshe|Iggerot Moshe|Yabia Omer|Or Le?Tzion|Ohr Le?Tzion|Minchat Shlomo|Avnei Nezer|Chelkat Yaakov|Tzitz Eliezer|Yalkut Yosef),?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat|Part\s+\d+)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Hebrew Bavli ref (e.g. ברכות ב׳ א׳) — exclude halacha/question words and detached Hebrew prefixes before English canonical refs
    {
      re: /(?<![\u0590-\u05FF])(?!(?:מה|הדין|דין|סימן|סי|סעיף|סע|אות|שולחן|ערוך|אורח|חיים|יורה|דעה|אבן|העזר|חושן|משפט|כף|משנה|ברורה)(?![\u0590-\u05FF]))([\u0590-\u05FF]+\s+[\u0590-\u05FF"״׳']{1,4}\s+[אב])(?![\u0590-\u05FF])(?!\s+[A-Za-z])/g,
    },
  ];
  for (const { re, prefix } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalizedQuery)) !== null) {
      const raw = (m[0] || '').replace(/,\s*/g, ', ').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      const rawLower = raw.toLowerCase();
      if (rawMatched.some((c) => c === rawLower || c.includes(rawLower))) continue;

      let ref = prefix ? `${prefix}${raw}` : raw;
      if (/^Yerushalmi\s+/i.test(ref)) {
        ref = ref.replace(/^Yerushalmi\s+/i, 'Jerusalem Talmud ');
      }
      if (/^Rema\s+/i.test(ref)) {
        ref = ref.replace(/^Rema\s+/i, 'Shulchan Arukh, ');
      }
      const lower = ref.toLowerCase();
      // Skip bare refs already contained inside a richer commentary/codified candidate (e.g. "Berakhot 2a" inside "Rashi on Berakhot 2a")
      if (!candidates.some((c) => c.toLowerCase() === lower || c.toLowerCase().includes(lower))) {
        candidates.push(ref);
        rawMatched.push(rawLower);
      }
    }
  }
  return candidates.slice(0, 6);
}

/** Normalizes bare Shulchan Arukh section refs (e.g. "Orach Chayim 263") so Sefaria /api/texts/ resolves them. */
function normalizeBareShulchanArukhRef(ref: string): string {
  const bare = ref.trim();
  if (/^(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}$/i.test(bare)) {
    return `Shulchan Arukh, ${bare}:1`;
  }
  const saNoSeif = bare.match(/^(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4})$/i);
  if (saNoSeif) {
    return `${saNoSeif[1]!.replace(/^Shulchan Aru?kh,?\s+/i, 'Shulchan Arukh, ')}:1`;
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
    /shulchan aru?kh|orach chayim|yoreh de'?ah|even haezer|choshen mishpat|sephard|ashkenaz|rema|mishnah berurah|tevilat|טבילת|ტებილ|ტბილ|ტვილ|ჰალახ|სეფარდ|აშკენაზ|მინჰაგ|დინი|הלכה|ספרד|אשכנז|רמ״א/i.test(
      query,
    );
  if (!isHalachic) return [];

  const paired: string[] = [];
  const normalizeRefKey = (r: string) => r.toLowerCase().replace(/'/g, '');
  const lowerSet = new Set(existingRefs.map(normalizeRefKey));

  let maxPaired = 2;
  for (const ref of existingRefs) {
    const ydMatch = ref.match(/Yoreh De'?ah\s+(\d{1,4})/i);
    if (ydMatch && ydMatch[1] === '120') {
      maxPaired = 6;
      const exactYd120Refs = [
        'Numbers 31:22-23',
        'Avodah Zarah 75b',
        'Mishneh Torah, Forbidden Foods 17:3',
        "Shulchan Arukh, Yoreh De'ah 120:1",
        "Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120",
        "Turei Zahav on Shulchan Arukh, Yoreh De'ah 120",
      ];
      for (const exactRef of exactYd120Refs) {
        const key = normalizeRefKey(exactRef);
        if (!lowerSet.has(key)) {
          paired.push(exactRef);
          lowerSet.add(key);
        }
      }
      continue;
    }

    const ocMatch = ref.match(/Orach Chayim\s+(\d{1,4})/i);
    if (ocMatch) {
      const siman = ocMatch[1];
      if (siman === '263') {
        maxPaired = Math.max(maxPaired, 4);
        // Exact verified nosei keilim for Shabbat candles (OC 263:1):
        // - Mishnah Berurah 263:1, ס״ק ה׳ -> Sefaria "Mishnah Berurah 263:5"
        // - Eliyah Rabbah 263:1, אות ג׳ -> Sefaria "Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3"
        // - Kaf HaChayim 263:1, אות י׳ -> Sefaria "Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10"
        const exact263Refs = [
          'Shulchan Arukh, Orach Chayim 263:1',
          'Mishnah Berurah 263:5',
          'Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3',
          'Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10',
        ];
        for (const exactRef of exact263Refs) {
          const exactKey = normalizeRefKey(exactRef);
          if (!lowerSet.has(exactKey)) {
            paired.push(exactRef);
            lowerSet.add(exactKey);
          }
        }
        continue;
      }
      const mbRef = `Mishnah Berurah ${siman}`;
      const saRef = `Shulchan Arukh, Orach Chayim ${siman}:1`;
      if (!lowerSet.has(normalizeRefKey(mbRef)) && !existingRefs.some((r) => /mishnah berurah/i.test(r))) {
        paired.push(mbRef);
        lowerSet.add(normalizeRefKey(mbRef));
      }
      if (!lowerSet.has(normalizeRefKey(saRef)) && !existingRefs.some((r) => /shulchan aru?kh/i.test(r))) {
        paired.push(saRef);
        lowerSet.add(normalizeRefKey(saRef));
      }
    }
    const mbMatch = ref.match(/Mishnah Berurah\s+(\d{1,4})/i);
    if (mbMatch) {
      const siman = mbMatch[1];
      const saRef = `Shulchan Arukh, Orach Chayim ${siman}:1`;
      if (!lowerSet.has(normalizeRefKey(saRef)) && !existingRefs.some((r) => /shulchan aru?kh/i.test(r))) {
        paired.push(saRef);
        lowerSet.add(normalizeRefKey(saRef));
      }
    }
  }
  return paired.slice(0, maxPaired);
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

/** Returns true when text contains Georgian (Mkhedruli, Asomtavruli, or Mtavruli) characters. */
export function hasGeorgianScript(text: string): boolean {
  return /[\u10A0-\u10FF\u1C90-\u1CBF]/.test(text);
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
    pattern: /კრიათ შემა|ქრიათ შემა|შემა ისრაელ|\bშემა\b|shema|קריאת שמע/i,
    query: 'Berakhot 2a Shema evening',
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
    pattern: /სფირათ ჰაომერ|სეფირათ|(?<!იაბია\s)ომერ|sefirat haomer/i,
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
  // Tevilat Keilim (YD 120) MUST run before mikveh (YD 201)
  {
    pattern:
      /(?:ტებილათ|ტბილათ|ტვილათ)\s+(?:ქე?ილიმ|კე?ილიმ)|(?:ტებილ|ტბილ|ტვილ).*ჭურჭე?ლ|ჭურჭე?ლ.*(?:ტებილ|ტბილ|ტვილ|მიკვე|მიქვე|ჩაშვებ|შესვლა|ხილ|შესანახ|სათავს|კარად|მაგიდ|სუფრ)|(?:ხილ|საკვებ|შესანახ|სათავს|კარად|მაგიდ|სუფრ).{0,30}ჭურჭე?ლ|(?:მინის|ღვინის|საკვების).*(?:ბოთლ|ქილ|კონტეინერ|ჭურჭე?ლ)|ბოთლ.*(?:ტებილ|ტბილ|ტვილ|მიკვე|მიქვე|ხელახალ|შენახვ)|ქილ.*(?:ტებილ|ტბილ|ტვილ|მიკვე|მიქვე|შენახვ)|შეფუთვ.*(?:ტებილ|ტბილ|ტვილ|ჭურჭე?ლ)|storage.*glass|glass.*storage|tevilat\s+keilim|tevilas\s+keilim|immers(?:e|ing|ion)\s+(?:glass|vessel|bottle|jar|container|dish|utensil)|(?:glass|wine)\s+(?:bottle|jar|vessel|container|bowl|dish|cup|plate|pitcher)|(?:food|glass|wine|kitchen)?\s*storage\s+container|packaging\s+(?:and\s+)?reuse|reus(?:e|ing)\s+(?:a\s+)?(?:glass|bottle|jar|container)|טבילת\s+כלים|להטביל\s+כלים|בקבוק\s+יין|כלי\s+זכוכית|צנצנת/i,
    query: 'Yoreh Deah 120 tevilat keilim',
  },
  {
    pattern: /მიკვე|მიქვე|ტვილა(?!.*(?:ჭურჭ|ბოთლ|ქილ|მინ|ღვინ|ხილ|შეფუთ|storage|glass|bottle|jar|keilim))|mikveh/i,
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
  // Generic din/minhag/segulah fallback MUST stay after all specific halachic topics
  // so questions ending with "რა არის დინი?" route to their exact siman (e.g. YD 120).
  {
    pattern: /სეგულ|segul|მინჰაგ|minhag|დინი|\bdin\b/i,
    query: 'Shulchan Arukh minhag din custom',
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
export function buildSefariaSearchQuery(query: string, _scope: TorahTopicScope): string {
  // Free-text Sefaria search accepts only Hebrew/Aramaic. Canonical refs are
  // extracted and fetched through the separate direct-ref path.
  return sanitizeHebrewSearchText(query) ?? '';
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
    author: row.author || undefined,
    tradition: normalizeTradition(row.tradition, ref),
    rulingKind: normalizeRulingKind(row.ruling_kind, ref),
    sourceLayer: classifySourceLayer(ref, corpus),
    authorityRank: computeAuthorityRank(ref, corpus),
    heText,
    enText,
    kaText,
    sourceUrl: sanitizeSefariaUrl(row.source_url, ref),
    retrievalOrigin: 'pgvector',
    verificationLevel: 'unverified_reference',
    // The pgvector row schema has no independently auditable source/version provenance.
    // Text indexed in the database is a retrieval lead, not a verified primary-text witness.
    evidenceStatus: 'UNVERIFIED_REFERENCE',
    // Retrieval and reference matching establish provenance, not case applicability.
    directCaseMatch: false,
    // Source retrieval verifies text provenance, not independent author attribution.
    attributionVerified: false,
    conclusionVerified: false,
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
  if (!result.found) return null;
  const ref = (result.ref || fallbackRef || '').trim();
  if (!ref) return null;
  const heText = result.textHe?.trim() ? result.textHe.slice(0, 2600) : undefined;
  const enText = result.textEn?.trim() ? result.textEn.slice(0, 2200) : undefined;
  // Never accept an empty Sefaria search hit without actual retrieved text for verification
  if (!heText && !enText) return null;
  const parsedMeta = parseRefMetadata(ref);
  const inferredCorpus: Exclude<TorahCorpusKind, 'all'> =
    /shulchan aru?kh|orach chayim|yoreh de'?ah|even haezer|choshen mishpat|mishnah berurah|peninei halakhah|eliy?ah?u?\s+rabbah|elia\s+rabbah|siftei kohen|turei zahav|mishneh torah|rambam|tur|arukh hashulchan|kaf ha-?chay?im|igrot moshe|iggerot moshe|yabia omer|or le?tzion|ohr le?tzion|minchat shlomo|avnei nezer|chelkat yaakov|yalkut yosef|tzitz eliezer/i.test(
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
    tradition: normalizeTradition(undefined, ref),
    rulingKind: normalizeRulingKind(undefined, ref),
    sourceLayer: classifySourceLayer(ref, inferredCorpus),
    authorityRank: computeAuthorityRank(ref, inferredCorpus),
    heText,
    enText,
    sourceUrl: sanitizeSefariaUrl(undefined, ref),
    retrievalOrigin: 'sefaria',
    verificationLevel:
      result.verificationStatus === 'verified' && heText
        ? 'verified_primary_text'
        : 'unverified_reference',
    // Require both a verified Sefaria text fetch and original-language text. A selected search
    // candidate, partial match, missing status, or English translation alone is not primary proof.
    evidenceStatus:
      result.verificationStatus !== 'verified' || !heText
        ? 'UNVERIFIED_REFERENCE'
        : classifySourceLayer(ref, inferredCorpus) === 'interpretation'
          ? 'VERIFIED_SECONDARY'
          : 'VERIFIED_PRIMARY',
    // Even a direct Sefaria ref (high retrieval score) is not proof it decides the user's case.
    directCaseMatch: false,
    // Sefaria text retrieval confirms the referenced text payload, but this adapter does not
    // independently validate the work's author/attribution metadata.
    attributionVerified: false,
    conclusionVerified: false,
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
  lang?: TorahAiLang | undefined;
  maxSources?: number | undefined;
  searchTermsOverride?: string | undefined;
  allowTopicFallbackMappings?: boolean | undefined;
  geminiApiKey?: string | undefined;
  runtimeEnv?: unknown;
  deps?: RetrievalDeps | undefined;
}): Promise<RetrievalOutput> {
  const limit = Math.min(Math.max(params.maxSources ?? MAX_RETRIEVED_SOURCES, 1), 10);
  const query = params.query.trim().slice(0, 500);
  if (!query) {
    return { sources: [], pgvectorCount: 0, sefariaCount: 0, offlineReferenceCount: 0, usedFallback: false };
  }

  const embedFn = params.deps?.embedQuery
    ? params.deps.embedQuery
    : (q: string) => defaultEmbedQuery(q, params.geminiApiKey);
  const pgFn = params.deps?.pgvectorQuery
    ? params.deps.pgvectorQuery
    : (p: { query: string; scope: TorahTopicScope; embedding: number[] | null; limit: number }) =>
        defaultPgvectorQuery({ ...p, runtimeEnv: params.runtimeEnv });
  const sefariaFn = params.deps?.sefariaLookup ?? lookupSefariaSourceServer;

  // The original query is retained only for canonical-reference extraction and intent
  // classification. Semantic retrieval receives a validated Hebrew/Aramaic phrase only.
  const candidateRefs = extractCandidateRefs(query);
  const overrideClean = sanitizeHebrewSearchText(params.searchTermsOverride);
  const directHebrewQuery = sanitizeHebrewSearchText(query);
  // Model-translated or native Hebrew/Aramaic search is the universal path.
  // Deterministic topic shortcuts are a last-resort fallback only when no validated
  // source-language query is available; they must never override a fresh translation.
  const conceptMapped =
    params.allowTopicFallbackMappings !== false &&
    candidateRefs.length === 0 &&
    !overrideClean &&
    !directHebrewQuery
      ? matchGeorgianConceptQuery(query)
      : null;
  const conceptSplit = conceptMapped ? splitConceptQuery(conceptMapped) : null;
  const conceptHebrewQuery = buildKnownHebrewConceptSearchQuery(conceptMapped);
  const searchQuery = overrideClean || directHebrewQuery || conceptHebrewQuery || '';

  // Step 1: pgvector hybrid search. No non-Hebrew text or embedding is ever sent.
  const embedding = searchQuery ? await withTimeout(embedFn(searchQuery), 2_200, null) : null;
  const pgRows = searchQuery
    ? await withTimeout(
        pgFn({ query: searchQuery, scope: params.scope, embedding, limit }),
        PGVECTOR_TIMEOUT_MS,
        [],
      )
    : [];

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
  const validOverride = searchQuery;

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

    const seenDirectKeys = new Set<string>();
    for (const ref of allDirectRefs) {
      const key = ref.toLowerCase().replace(/'/g, '');
      if (seenRefs.has(ref.toLowerCase()) || seenDirectKeys.has(key)) continue;
      seenDirectKeys.add(key);
      lookups.push(
        runDirectRefWithRetry(ref).then((res) => ({ ref, res, isDirectRef: true })),
      );
    }

    if (lookups.length === 0 || combined.length === 0) {
      const searchPhrase = validOverride;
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
        if (mapped) {
          const canonKey = mapped.canonicalRef.toLowerCase().replace(/'/g, '');
          const alreadyHas = Array.from(seenRefs).some((r) => r.replace(/'/g, '') === canonKey);
          if (!alreadyHas) {
            seenRefs.add(mapped.canonicalRef.toLowerCase());
            combined.push(mapped);
            sefariaCount += 1;
          }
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

    // Follow several independently returned search leads to their full text.
    // Search hits remain leads only; mapSefariaResult rejects missing/empty source text.
    const secondaryRefs = secondaryCandidates
      .sort((a, b) => computeAuthorityRank(a, corpusHint) - computeAuthorityRank(b, corpusHint))
      .slice(0, 5);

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

  // Keep verified primary sources ranked first, then append matching offline responsa leads
  // without crowding out primary texts from pgvector or live Sefaria.
  const primaryRanked = sortSourcesByAuthority(combined).slice(0, limit);
  const primaryRefSet = new Set(primaryRanked.map((s) => s.canonicalRef.toLowerCase()));
  const offlineCandidates = matchOfflineResponsaReferences(
    searchQuery,
    params.scope,
    params.lang ?? 'ka',
  ).filter((ref) => !primaryRefSet.has(ref.canonicalRef.toLowerCase()));

  const maxTotal = Math.min(10, Math.max(limit, primaryRanked.length + offlineCandidates.length));
  const merged = [...primaryRanked, ...offlineCandidates].slice(0, maxTotal);
  const offlineReferenceCount = merged.filter((s) => s.retrievalOrigin === 'offline_reference').length;

  const ranked = merged.map((src, i) => ({
    ...src,
    sourceId: `S${i + 1}`,
  }));

  return {
    sources: ranked,
    pgvectorCount,
    sefariaCount,
    offlineReferenceCount,
    usedFallback: pgvectorCount === 0 && sefariaCount > 0,
  };
}
