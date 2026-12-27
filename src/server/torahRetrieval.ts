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

/** Split numbered user questions into independent retrieval queries, retaining shared context. */
function normalizeNumberedResearchLine(line: string): string {
  return line
    .trim()
    .replace(/^(?:[-*]\s*)?/, '')
    .replace(/^\*\*/, '')
    .replace(/\*\*$/, '')
    .replace(/\\([.)])/g, '$1')
    .trim();
}

export function extractTorahResearchQuestions(query: string, maxQuestions = 5): string[] {
  const lines = query.split(/\r?\n/);
  const numbered: string[] = [];
  for (const line of lines) {
    const normalizedLine = normalizeNumberedResearchLine(line);
    const match = normalizedLine.match(/^(\d{1,2})[.)]\s+(.+?)\s*$/);
    if (match) {
      const question = match[2].replace(/^\*\*|\*\*$/g, '').trim();
      if (question.length >= 8) numbered.push(question.slice(0, 700));
    }
  }
  if (numbered.length < 2) return [query.trim().slice(0, 500)];

  // Preserve explicit source citations even when they appear after a long numbered list.
  // Each independent retrieval pass must receive the same exact-reference requirements.
  const explicitRefs = extractCandidateRefs(query);
  const exactRefsContext = explicitRefs.length
    ? 'Exact requested source references: ' + explicitRefs.join('; ')
    : '';
  const requiresTraditionComparison =
    /sephard|sefard|ספרד|סეფარდ|სეფარდ/i.test(query) &&
    /ashkenaz|אשכנז|აშკენაზ/i.test(query);
  const traditionContext = requiresTraditionComparison
    ? 'Compare Sephardic and Ashkenazic traditions; retrieve relevant contemporary authorities.'
    : '';
  const sharedContext = lines
    .filter((line) => !/^(\d{1,2})[.)]\s+/.test(normalizeNumberedResearchLine(line)))
    .join(' ').replace(/\s+/g, ' ').trim().slice(0, 100);

  return numbered.slice(0, Math.max(1, Math.min(maxQuestions, 5))).map((part) =>
    [exactRefsContext, traditionContext, sharedContext, part].filter(Boolean).join(' — ').slice(0, 500),
  );
}

/** Merge question-level evidence without duplicate canonical refs or colliding source IDs. */
export function mergeTorahRetrievalOutputs(outputs: RetrievalOutput[], maxSources = 10): RetrievalOutput {
  const seen = new Set<string>();
  const sources: RetrievedTorahSource[] = [];
  // Round-robin selection prevents early subquestions from consuming the whole evidence budget.
  const maxDepth = Math.max(0, ...outputs.map((output) => output.sources.length));
  for (let depth = 0; depth < maxDepth && sources.length < maxSources; depth += 1) {
    for (const output of outputs) {
      const source = output.sources[depth];
      if (!source || sources.length >= maxSources) continue;
      const key = source.canonicalRef.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      sources.push({ ...source, sourceId: 'S' + (sources.length + 1) });
    }
  }
  return {
    sources,
    pgvectorCount: sources.filter((source) => source.retrievalOrigin === 'pgvector').length,
    sefariaCount: sources.filter((source) => source.retrievalOrigin === 'sefaria').length,
    usedFallback: outputs.length > 0 && outputs.every((output) => output.usedFallback),
  };
}

/** Build a prompt-side evidence matrix that preserves which subquestion found each source. */
export function buildTorahEvidenceMatrix(
  questions: string[],
  outputs: RetrievalOutput[],
  merged: RetrievalOutput,
): string[] {
  const idsByRef = new Map(merged.sources.map((source) => [source.canonicalRef.trim().toLowerCase(), source.sourceId]));
  return questions.map((question, index) => {
    const output = outputs[index];
    const refs = (output?.sources ?? [])
      .map((source) => idsByRef.get(source.canonicalRef.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id));
    const uniqueRefs = [...new Set(refs)];
    return 'Evidence matrix — subquestion ' + (index + 1) + ': ' + question +
      '\nRetrieved source IDs: ' + (uniqueRefs.length ? uniqueRefs.join(', ') : 'NONE') + '. ' +
      (uniqueRefs.length
        ? 'Answer this subquestion only from these sources or explicitly state that evidence is incomplete.'
        : 'No source was retrieved for this subquestion; do not infer or fabricate an answer.');
  });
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
  if (clean === 'sephardic' || clean === 'ashkenazi') return clean;
  if (
    /beit yosef|yalkut yosef|yabia omer|kaf hachaim|ben ish chai|ovadia|sephard|ספרד|בית יוסף|ילקוט יוסף|יביע אומר|כף החיים|בן איש חי/i.test(
      ref,
    )
  ) {
    return 'sephardic';
  }
  if (
    /(?:^|[^a-z])(?:rema|ramah)(?:$|[^a-z])|mishnah berurah|biur halacha|sha'?arei teshuvah|arukh hashulchan|shulchan arukh harav|chazon ish|igrot moshe|magen avraham|\\btaz\\b|\\bshach\\b|ashkenaz|רמ״א|רמא|משנה ברורה|ביאור הלכה|ערוך השולחן|אגרות משה|מגן אברהם|חזון איש/i.test(
      ref,
    )
  ) {
    return 'ashkenazi';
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
  if (/shulchan aru?kh|mishnah berurah|mishneh torah|rambam|tur|arukh hashulchan|igrot moshe|yabia omer|yalkut yosef|tzitz eliezer/i.test(ref)) {
    return 'din';
  }
  if (/zohar|tikunei|etz chayim|kabbal/i.test(ref)) return 'commentary';
  return 'commentary';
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
    /\b(Rashi|Tosafot|Ramban|Rashba|Rosh|Ritva|Ran|Beit Yosef|Mishnah Berurah|Biur Halacha|Aruch HaShulchan|Magen Avraham|Taz|Shach|Kaf HaChaim|Ben Ish Chai|Shulchan Arukh HaRav|Chazon Ish|Meiri)\b|רש״י|תוספות|רמב״ן|רשב״א|רא״ש|בית יוסף|משנה ברורה|ערוך השולחן|מגן אברהם|כף החיים|בן איש חי|חזון איש/i.test(
      clean,
    )
  ) {
    return 70;
  }
  if (/\b(Shulchan Aru?kh|Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat|Rema)\b|שולחן ערוך|רמ״א/i.test(clean)) {
    return 60;
  }
  if (/\b(Zohar|Tikunei|Etz Chayim)\b|זוהר|קבלה/i.test(clean) || corpus === 'kabbalah') {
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
  for (const ch of cleaned) {
    const val = HEBREW_GEMATRIA_VALUES[ch];
    if (!val) return null;
    total += val;
  }
  return total > 0 && total <= 1500 ? total : null;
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

/**
 * Parses explicit Hebrew halachic citations before broad topic retrieval.
 * Examples:
 *   שולחן ערוך, אורח חיים סימן רס״ג סעיף י׳ -> Shulchan Arukh, Orach Chayim 263:10
 *   משנה ברורה סימן רס״ג סעיפים קטנים מ״ג–מ״ד -> Mishnah Berurah 263:43 + 263:44
 *
 * Hebrew numerals are converted with the same gematria parser used by the
 * multilingual Tanakh/Mishnah citation normalizer. A range is expanded into
 * separate exact subsection lookups; it is never widened to the whole siman.
 */
function extractHebrewHalachicRefs(query: string): string[] {
  const text = query
    .normalize('NFKC')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[־]/g, ' ')
    .replace(/\s+/g, ' ');
  const refs: string[] = [];
  const seen = new Set<string>();
  const add = (ref: string) => {
    const key = ref.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(ref);
    }
  };

  const saPattern =
    /(?:שולחן\s+ערוך|שלחן\s+ערוך|שו[״״"]?ע)\s*,?\s*(?:אורח\s+חיים|או[״״"]?ח)\s+(?:סימן\s*)?([א-ת״׳'""]{1,6})\s+(?:סעיף|סעי[׳״']?|סע[׳״']?)\s*([א-ת״׳'""]{1,6})/g;
  for (const match of text.matchAll(saPattern)) {
    const siman = convertHebrewNumeral(match[1] ?? '');
    const seif = convertHebrewNumeral(match[2] ?? '');
    if (siman !== null && seif !== null && siman <= 1500 && seif <= 500) {
      add(`Shulchan Arukh, Orach Chayim ${siman}:${seif}`);
    }
  }

  const mbPattern =
    /(?:משנה\s+ברורה|משנ[״״"]?ב)\s+(?:סימן\s*)?([א-ת״׳'""]{1,6})\s+(?:סעיפים?\s+קטנים?|סע[״״"]?ק|ס[״״"]?ק|סק)\s*([א-ת״׳'""]{1,6})(?:\s*(?:-|–|—|עד|ועד)\s*([א-ת״׳'""]{1,6}))?/g;
  for (const match of text.matchAll(mbPattern)) {
    const siman = convertHebrewNumeral(match[1] ?? '');
    const first = convertHebrewNumeral(match[2] ?? '');
    const last = match[3] ? convertHebrewNumeral(match[3]) : first;
    if (siman === null || first === null || last === null || siman > 1500 || first > 500 || last > 500) {
      continue;
    }
    const low = Math.min(first, last);
    const high = Math.max(first, last);
    // Guard against malformed or accidentally enormous ranges.
    if (high - low > 20) continue;
    for (let seifKatan = low; seifKatan <= high; seifKatan += 1) {
      add(`Mishnah Berurah ${siman}:${seifKatan}`);
    }
  }

  return refs;
}

/** Returns explicitly requested citations that were not retrieved at their exact canonical reference. */
export function findMissingExplicitTorahRefs(
  query: string,
  sources: Array<Pick<RetrievedTorahSource, 'canonicalRef'>>,
): string[] {
  const normalize = (value: string) => value.toLowerCase().replace(/[’'״׳".,]/g, '').replace(/\s+/g, ' ').trim();
  const retrieved = new Set(sources.map((source) => normalize(source.canonicalRef)));
  const requiredRefs = [
    ...new Set([...extractCandidateRefs(query), ...buildFocusedHalachicRefs(query)]),
  ];
  return requiredRefs.filter((ref) => !retrieved.has(normalize(ref)));
}

/** Extracts likely explicit canonical refs across Tanakh, Mishnah, Bavli, Yerushalmi, Rambam, Tur, SA/Rema, commentaries, and responsa (EN/HE/KA). */
export function extractCandidateRefs(query: string): string[] {
  const normalizedQuery = normalizeMultilingualRefs(normalizeSectionShorthand(query))
    // Sefaria indexes Rambam's Hilchot Shabbat under the canonical title "Mishneh Torah, Sabbath".
    // Normalize common author/work aliases before generic tractate patterns can misclassify
    // "Rambam Shabbat 5:1" as the Mishnah's Shabbat 5:1.
    .replace(/\b(?:Rambam|Maimonides)\s+(?:Hilchot\s+)?(?:Shabbat|Sabbath)\b/gi, 'Mishneh Torah, Sabbath')
    .replace(/\bMishneh Torah,\s+Shabbat\b/gi, 'Mishneh Torah, Sabbath');
  // Parse the original Hebrew before normalizeMultilingualRefs rewrites משנה to Mishnah.
  const candidates: string[] = extractHebrewHalachicRefs(query);
  const rawMatched: string[] = candidates.map((ref) => ref.toLowerCase());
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
    // Shulchan Arukh, Tur, Beit Yosef, Rema, Aruch HaShulchan
    { re: /\b(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Tur|Beit Yosef|Rema|Aruch HaShulchan)\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Parse named responsa before generic bare siman refs so the work title is not lost.
    { re: /\b((?:Igrot Moshe|Yabia Omer|Tzitz Eliezer|Yalkut Yosef),?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat|Part\s+\d+)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b((?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    // Rambam / Mishneh Torah
    { re: /\b(Mishneh Torah,?\s+[A-Za-z' ]+\s+\d{1,2}(?::\d{1,2})?)\b/gi },
    // Mishnah Berurah, Kaf HaChaim, Pirkei Avot
    { re: /\b(Mishnah Berurah\s+\d{1,4}(?::\d{1,3})?)\b/gi },
    { re: /\b(Kaf HaChaim(?:\s+on\s+Shulchan Arukh,?\s+[A-Za-z ]+)?\s+\d{1,4}(?::\d{1,3})?)\b/gi },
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
  if (/^(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}$/i.test(bare)) {
    return `Shulchan Arukh, ${bare}:1`;
  }
  const saNoSeif = bare.match(/^(Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat)\s+\d{1,4})$/i);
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

/**
 * Adds exact, topic-specific halachic anchors for Shabbat-candle acceptance questions.
 * A generic concept mapping to OC 263:1 is not adequate evidence for the acceptance
 * discussion in OC 263:10 and Mishnah Berurah 263:43-44.
 */
export function buildFocusedHalachicRefs(query: string): string[] {
  const isShabbatCandleQuestion =
    /(?:שבת|shabbat|sabbath|შაბათ)/i.test(query) &&
    /(?:נרות|הדלקת|candle|lighting|სანთ)/i.test(query);
  if (!isShabbatCandleQuestion) return [];
  return [
    'Shulchan Arukh, Orach Chayim 263:10',
    'Mishnah Berurah 263:43',
    'Mishnah Berurah 263:44',
  ];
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
  const requiresTraditionComparison =
    /sephard|sefard|ספרד|სეფარდ/i.test(query) &&
    /ashkenaz|אשכנז|აშკენაზ/i.test(query);

  for (const ref of existingRefs) {
    // Only pair canonical Shulchan Arukh/Orach Chayim sections, not responsa titles.
    const ocMatch = ref.match(/^(?:Shulchan Aru?kh,?\s*)?Orach Chayim\s+(\d{1,4})(?::(\d{1,3}))?$/i);
    // A whole-siman request may be paired with the whole Mishnah Berurah siman.
    // An exact SA se'if is paired only for an explicit tradition comparison, and
    // then only with the corresponding MB se'if—not the entire parent siman.
    if (ocMatch && (!ocMatch[2] || requiresTraditionComparison)) {
      const siman = ocMatch[1];
      const mbRef = `Mishnah Berurah ${siman}${ocMatch[2] ? `:${ocMatch[2]}` : ''}`;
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
      const saRef = `Shulchan Arukh, Orach Chayim ${mbMatch[1]}:1`;
      if (!lowerSet.has(saRef.toLowerCase()) && !existingRefs.some((r) => /shulchan aru?kh/i.test(r))) {
        paired.push(saRef);
        lowerSet.add(saRef.toLowerCase());
      }
    }
  }
  return paired.slice(0, 2);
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

/**
 * Adds focused Sefaria search phrases for contemporary Sephardic authorities when
 * a user explicitly asks for a Sephardic comparison. These are search requests,
 * never presumed citations: only returned passages with retrieved text become evidence.
 */
export function buildContemporaryHalachicSearchQueries(query: string): string[] {
  const asksSephardic =
    /sephard|sefard|ספרד|סეფარდ|სეფარდ|ספרדים/i.test(query);
  if (!asksSephardic) return [];

  const isShabbatCandleTopic =
    /שבת|שבתית|shabbat|sabbath|შაბათ|נרות|הדלקת|candle|lighting|სანთ/i.test(query);
  if (isShabbatCandleTopic) {
    return [
      // Search both the foundational Rav Ovadia Yosef responsa and the practical
      // Yalkut Yosef rulings. These are search phrases, not assumed canonical refs:
      // only Sefaria passages returned with actual text may be cited as evidence.
      'Yalkut Yosef Kitzur Shulchan Arukh Orach Chayim 263:52 woman candle lighting Shabbat acceptance',
      'Yalkut Yosef Orach Chayim 263:33 condition before candle lighting Shabbat',
      'Yabia Omer Orach Chayim 2:16 candle lighting Shabbat acceptance',
      'Yechaveh Daat woman Shabbat candle lighting acceptance',
      'Chazon Ovadia Yalkut Yosef Shabbat candles lighting',
      // Hebrew-native searches improve recall for Sefaria records indexed under Hebrew titles.
      'ילקוט יוסף שבת הדלקת נרות קבלת שבת תנאי אורח חיים רסג',
      'יביע אומר חלק ב אורח חיים סימן טז הדלקת נרות שבת קבלת שבת',
    ];
  }

  return [
    'Yabia Omer Yechaveh Daat Sephardic halacha',
    'Chazon Ovadia Yalkut Yosef Sephardic halacha',
  ];
}

/**
 * Creates a deterministic research checklist for multi-part Torah/halachic questions.
 * This is a reasoning plan, not evidence: every conclusion must still be grounded in
 * the exact passages returned by retrieval and checked by the citation validator.
 */
export function buildTorahResearchPlan(query: string): string[] {
  const q = query.toLowerCase();
  const plan = [
    'Decompose the user question into distinct factual and halachic subquestions; do not omit any numbered part.',
    'Identify the governing primary sources and analyze only exact passages present in the retrieved evidence.',
    'Trace relevant interpretations through Rishonim and Acharonim when such sources were actually retrieved.',
  ];
  if (/סეფარდ|ספרד|אשכנז|אשכנזי|sephard|ashkenaz|מנהג|מינהג|minhag|tradition|custom|სეფარდ|აშკენაზ|ჩვეულებ|ტრადიცი/i.test(q)) {
    plan.push('Compare Sephardic, Ashkenazic, and shared practice separately; do not infer a community-wide custom from one authority.');
    plan.push('Seek relevant contemporary responsa and halachic works for each tradition; cite them only when their exact retrieved text is available, otherwise state that the modern-source check remains unverified.');
  }
  if (/תנאי|תנאי|condition|stipulat|accept|קבלת שבת|הדלקת נרות|שבת|shabbat|candle|lighting|work|מלאכה|מלאכות|შაბათ|სანთ|პირობ|სამუშაო/i.test(q)) {
    plan.push('Examine timing, conditions, exceptions, and practical consequences separately; distinguish the legal rule from custom and recommended practice.');
  }
  if (/מחלוקת|disput|controvers|difference|განსხვავებ|დავა/i.test(q)) {
    plan.push('Map each dispute by named authority and exact source; do not flatten conflicting views into a single ruling.');
  }
  plan.push('State what the retrieved evidence establishes, what remains unresolved or missing, and avoid a practical ruling beyond the sources.');
  return plan;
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

  // Keep Hebrew phrases intact when present (Sefaria indexes Hebrew natively with highest precision).
  const hebrewTokens = cleaned.match(/[\u0590-\u05FF]{2,}/g);
  if (hebrewTokens && hebrewTokens.length > 0) {
    return hebrewTokens.slice(0, 6).join(' ');
  }

  // Known Georgian/English Torah concept hints → canonical Sefaria search anchors
  const mapped = matchGeorgianConceptQuery(cleaned);
  if (mapped) return mapped;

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
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          model: 'models/gemini-embedding-001',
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
    /shulchan aru?kh|orach chayim|yoreh deah|even haezer|choshen mishpat|mishnah berurah|mishneh torah|rambam|tur|arukh hashulchan|kaf hachaim|igrot moshe|yabia omer|yalkut yosef|tzitz eliezer/i.test(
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
    tradition: normalizeTradition(undefined, ref),
    rulingKind: normalizeRulingKind(undefined, ref),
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
    candidateRefs.length === 0 && !validOverride ? matchGeorgianConceptQuery(query) : null;
  const conceptSplit = conceptMapped ? splitConceptQuery(conceptMapped) : null;

  const focusedHalachicRefs = buildFocusedHalachicRefs(query);
  // Prefer precise topic anchors over a broad concept-mapped parent section (e.g. OC 263:1).
  // The exact passages are still fetched live and are never treated as evidence if unavailable.
  const baseRefs = [
    ...new Set([
      ...candidateRefs,
      ...focusedHalachicRefs,
      ...(candidateRefs.length === 0 && focusedHalachicRefs.length === 0
        ? conceptSplit?.refs ?? []
        : []),
    ]),
  ];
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

  const normalizeExactRef = (value: string) => {
    let normalized = value.toLowerCase().replace(/_/g, ' ').replace(/[’'״׳".,]/g, '').replace(/\s+/g, ' ').trim();
    normalized = normalized.replace(/^orach chayim\s+/, 'shulchan arukh orach chayim ');
    return normalized;
  };
  const isExactOrParentRefMatch = (requested: string, returned: string) => {
    const expected = normalizeExactRef(requested);
    const actual = normalizeExactRef(returned);
    return actual === expected || (!expected.includes(':') && actual.startsWith(expected + ':'));
  };

  const runDirectRefWithRetry = async (ref: string): Promise<SefariaLookupResult> => {
    const first = await withTimeout(
      sefariaFn({ ref, maxChars: 2400 }),
      SEFARIA_TIMEOUT_MS,
      { found: false, reason: 'sefaria_lookup_timeout' },
    );
    const result = !first.found &&
      (first.reason === 'sefaria_lookup_timeout' || first.reason === 'sefaria_lookup_error')
      ? await withTimeout(
          sefariaFn({ ref, maxChars: 2400 }),
          SEFARIA_TIMEOUT_MS,
          { found: false, reason: 'sefaria_lookup_timeout' },
        )
      : first;

    // Some search fallbacks/redirects may return a different Sefaria ref with
    // real text. A direct citation is valid only if the returned canonical ref
    // is the exact requested passage (after harmless punctuation normalization).
    if (result.found && !isExactOrParentRefMatch(ref, result.ref || ref)) {
      return { found: false, reason: 'direct_ref_mismatch' };
    }
    return result;
  };

  // Contemporary authority checks are mandatory when the user asks for a Sephardic comparison,
  // even if pgvector already returned enough general sources to satisfy the normal fallback threshold.
  const contemporaryQueries = buildContemporaryHalachicSearchQueries(query);
  const needSefaria =
    combined.length < Math.min(4, limit) || allDirectRefs.length > 0 || contemporaryQueries.length > 0;
  let sefariaCount = 0;
  const corpusHint: Exclude<TorahCorpusKind, 'all'> =
    params.scope === 'all' ? 'sefaria' : params.scope;

  if (needSefaria) {
    const lookups: Array<Promise<{ ref: string; res: SefariaLookupResult; isDirectRef: boolean; searchPhrase?: string }>> = [];
    let effectiveSearchPhrase = '';

    for (const ref of allDirectRefs) {
      if (seenRefs.has(ref.toLowerCase())) continue;
      lookups.push(
        runDirectRefWithRetry(ref).then((res) => ({ ref, res, isDirectRef: true })),
      );
    }

    // Search contemporary Sephardic authorities independently from exact primary refs.
    // Sefaria results are accepted only when the lookup returns actual Hebrew/English text.
    for (const supplementalQuery of contemporaryQueries) {
      lookups.push(
        withTimeout(
          sefariaFn({ query: supplementalQuery, maxChars: 2400 }).then((res) => ({
            ref: supplementalQuery,
            res,
            isDirectRef: false,
            searchPhrase: supplementalQuery,
          })),
          SEFARIA_TIMEOUT_MS,
          { ref: supplementalQuery, res: { found: false }, isDirectRef: false, searchPhrase: supplementalQuery },
        ),
      );
    }

    // When the user supplied an exact canonical citation, do not feed that same
    // citation to broad text search: Sefaria may return an unrelated top hit.
    // Exact refs are handled only by direct lookups above; topic search remains
    // available for questions without explicit canonical refs.
    if (candidateRefs.length === 0 && (lookups.length === 0 || combined.length < Math.min(4, limit))) {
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
              searchPhrase,
            })),
            SEFARIA_TIMEOUT_MS,
            { ref: searchPhrase, res: { found: false }, isDirectRef: false },
          ),
        );
      }
    }

    const settled = await Promise.all(lookups);
    const secondaryCandidates: string[] = [];

    for (const { ref, res, isDirectRef, searchPhrase } of settled) {
      if (res.found) {
        const mapped = mapSefariaResult(res, ref, combined.length, corpusHint, {
          scope: params.scope,
          searchPhrase: searchPhrase || effectiveSearchPhrase,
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

  // Preserve evidence for exact citations explicitly requested by the user before
  // filling the remaining budget with ranked topical results. This prevents a full
  // pgvector result set from crowding out the very passage the user asked us to examine.
  const rankedAll = sortSourcesByAuthority(combined);
  const normalizeRefForSelection = (value: string) =>
    value.toLowerCase().replace(/[’'״׳".,]/g, '').replace(/\s+/g, ' ').trim();
  const explicitlyRequestedSources = candidateRefs
    .map((ref) => rankedAll.find((source) =>
      normalizeRefForSelection(source.canonicalRef) === normalizeRefForSelection(ref),
    ))
    .filter((source): source is RetrievedTorahSource => Boolean(source));
  const selectedSources: RetrievedTorahSource[] = [];
  const addSelected = (source: RetrievedTorahSource | undefined) => {
    if (
      source &&
      selectedSources.length < limit &&
      !selectedSources.some((item) => item.canonicalRef.toLowerCase() === source.canonicalRef.toLowerCase())
    ) selectedSources.push(source);
  };
  explicitlyRequestedSources.forEach(addSelected);

  // For an explicit Sephardic comparison, also retain one actually retrieved
  // contemporary Sephardic authority when the budget permits.
  if (contemporaryQueries.length > 0) {
    const contemporarySephardicSource = rankedAll.find((source) =>
      /yalkut yosef|yabia omer|yechaveh daat|chazon ovadia|kaf hachaim|ילקוט יוסף|יביע אומר|יחוה דעת|חזון עובדיה|כף החיים/i.test(
        source.canonicalRef,
      ),
    );
    addSelected(contemporarySephardicSource);
  }
  for (const source of rankedAll) {
    if (selectedSources.length >= limit) break;
    addSelected(source);
  }
  const finalSelectedSources = sortSourcesByAuthority(selectedSources);
  // Re-index sourceIds sequentially (S1, S2, ...) after final evidence selection.
  const ranked = finalSelectedSources.map((src, i) => ({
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
