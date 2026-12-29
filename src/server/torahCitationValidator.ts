import { validateNavigateSourceArgs } from '../features/chavruta/sourceNavigation';
import {
  classifyAndSegmentSourcePassage,
  detectCanonicalWorkFamily,
  hasCrossWorkTextMismatch,
  resolveOpinionEntryAttribution,
  validateWorkAndSubSectionAttribution,
  type TorahAttributionStatus,
  type TorahPassageComposition,
} from '../features/torahAi/torahOpinionAttribution';
import {
  classifyHalachicCase,
  resolveEvidenceStatus,
  runClaimLevelValidation,
  sanitizeGeorgianText,
  UNRESOLVED_CONCLUSIONS,
} from './torahEvidenceEngine';
import type {
  RetrievedTorahSource,
  TorahActiveProvider,
  TorahAiLang,
  TorahDailyHalachaItem,
  TorahDeepStudyLayer,
  TorahDeepStudyLayerKind,
  TorahHistoryTurn,
  TorahLayerSummary,
  TorahOpinionConflict,
  TorahOpinionEntry,
  TorahPositionBasis,
  TorahPracticalOutcome,
  TorahQuoteType,
  TorahRulingBreakdown,
  TorahRulingKind,
  TorahSourceOrigin,
  TorahStructuredAnswer,
  TorahStructuredLesson,
  TorahStructuredLessonCommentary,
  TorahStructuredLessonTerm,
  TorahStudyLevel,
  TorahStudyMode,
  TorahTeacherEvaluation,
  TorahTraditionComparison,
  TorahVerificationStatus,
  VerifiedTorahCitation,
} from '../features/torahAi/torahAiTypes';

export const TORAH_META_DELIMITER = '[[TORAH_META_JSON]]';
export const TORAH_META_END_DELIMITER = '[[/TORAH_META_JSON]]';

const ALLOWED_RULING_KINDS = new Set<TorahRulingKind>([
  'din',
  'minhag',
  'segulah',
  'practice',
  'disputed',
  'aggadah',
  'commentary',
]);

const DEFAULT_UNCERTAINTY: Record<TorahAiLang, string> = {
  ka: 'მოცემულ კითხვაზე გადამოწმებული წყაროები არასაკმარისია. ზუსტი ჰალახური დასკვნისთვის გთხოვთ გადაამოწმოთ პირველწყაროები ან მიმართოთ კვალიფიციურ რაბის.',
  he: 'המקורות המאומתים שנמצאו אינם מספיקים לפסיקה מלאה. מומלץ לבדוק במקורות הראשוניים או להתייעץ עם רב מוסמך.',
  en: 'Retrieved verified sources are insufficient to confirm every point. Please verify the primary texts or consult a qualified rabbi.',
};

const NO_SOURCE_UNCERTAINTY: Record<TorahAiLang, string> = {
  ka: 'მოცემულ კითხვაზე გადამოწმებულ ბაზასა და სეფარიაში შესაბამისი ტექსტი ვერ მოიძებნა, ამიტომ ციტატების გამოგონების თავიდან ასაცილებლად პასუხი შეზღუდულია.',
  he: 'לא נמצא טקסט תואם במאגר המאומת או בספריא, ולכן לא הובאו ציטוטים כדי למנוע ייחוס לא מדויק.',
  en: 'No matching verified passage was found in the corpus or live Sefaria, so citations are intentionally omitted rather than invented.',
};

const DEFAULT_CLARIFICATION: Record<TorahAiLang, string> = {
  ka: 'გთხოვთ დააზუსტოთ კონკრეტული ტრაქტატი, თავი, სიმანი ან სეფარდული/აშკენაზური ტრადიცია, რომლის მიხედვითაც გსურთ წყაროს გადამოწმება?',
  he: 'האם תוכלו לחדד את המסכת, הפרק, הסימן או המסורת (ספרדית/אשכנזית) שלפיה תרצו שאאמת את המקורות?',
  en: 'Could you specify the tractate, chapter, siman, or custom (Sephardic/Ashkenazi) so I can verify the exact primary source?',
};

const INTERNAL_LEAK_PATTERNS: ReadonlyArray<RegExp> = [
  /\bRETRIEVED_SOURCES\b/i,
  /\bRETRIEVED_SOURCES\s*[:=]\s*NONE\b/i,
  /\[\[\/?TORAH_META(?:_JSON|_END)?\]\]/i,
  /\bTORAH_META(?:_JSON|_END)?\b/i,
  /\b(?:sourceId|retrievalOrigin|verificationStatus|uncertaintyNote|clarificationQuestion|rulingBreakdown|deepStudyLayers|teacherEvaluation|structuredLesson|canonicalRef|hasHiddenAnswer|revealToken|authorityRank|retrievalMeta|droppedUnverifiedRefs|droppedProseRefs)\b/,
  /(?:\b(?:is|are)\s+NONE\b|(?:=|:)\s*NONE\b)/,
  /\bNONE\s*\(\s*0\s+verified\s+passages/i,
  /\bstrict\s+verification\s+rules\b/i,
  /\b0\s+verified\s+passages\s+were\s+found\b/i,
];

/** Returns true if text contains leaked internal prompt tokens, placeholders, or schema field names. */
export function containsLeakedInternalToken(text: string): boolean {
  if (!text) return false;
  return INTERNAL_LEAK_PATTERNS.some((re) => re.test(text));
}

/**
 * Replaces leaked internal retrieval/prompt tokens (e.g. "RETRIEVED_SOURCES is NONE")
 * with natural learner-facing messaging in the active language without altering
 * valid citations or ordinary explanations.
 */
export function sanitizeLeakedInternalTokens(
  text: string | undefined,
  lang: TorahAiLang,
  kind: 'no_source' | 'partial' | 'prose' | 'clarification',
): string {
  const clean = (text || '').trim();
  if (!clean || !containsLeakedInternalToken(clean)) return clean;

  if (kind === 'no_source') return NO_SOURCE_UNCERTAINTY[lang];
  if (kind === 'partial') return DEFAULT_UNCERTAINTY[lang];
  if (kind === 'clarification') return DEFAULT_CLARIFICATION[lang];

  // For answer prose: drop only sentences/lines that leak internal tokens so helpful prose survives.
  const keptLines = clean
    .split('\n')
    .map((line) => {
      if (!containsLeakedInternalToken(line)) return line;
      const sentences = line.split(/(?<=[.!?।])\s+/);
      const safeSentences = sentences.filter((sent) => !containsLeakedInternalToken(sent));
      return safeSentences.join(' ').trim();
    })
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && (arr[idx - 1] ?? '').length > 0));

  const rebuilt = keptLines.join('\n').trim();
  if (!rebuilt || containsLeakedInternalToken(rebuilt)) {
    return NO_SOURCE_UNCERTAINTY[lang];
  }
  return rebuilt;
}

const PROSE_CANONICAL_REF_PATTERN =
  /(?:(?<![A-Za-z])(?:(?:Rashi|Tosafot|Ramban|Rashba|Rosh|Ritva|Ran|Meiri|Ibn Ezra|Sforno|Radak|Maharsha)\s+on\s+(?:Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Psalms|Proverbs|Isaiah|Jeremiah|Ezekiel)\s+\d{1,3}(?:[ab]|:\d{1,3})?|(?:Jerusalem Talmud|Yerushalmi)\s+[A-Za-z']+\s+\d{1,3}(?:[ab]|:\d{1,3})|Mishnah\s+(?!Berurah\b)[A-Za-z' ]+\s+\d{1,2}:\d{1,2}|(?:Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah)\s+\d{1,3}[ab]|(?:Siftei Kohen|Turei Zahav)\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?|(?:Shulchan Aru?kh|Tur|Beit Yosef|Aruch HaShulchan|Arukh HaShulchan),?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat)\s+\d{1,4}(?::\d{1,3})?|Mishnah Berurah\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:ס["״']?ק|סעיף\s+קטן|seif\s+katan)\s*[\u0590-\u05FF\d]{1,3}["״׳']?)?|Eliy?ah?u?\s+Rabbah(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF\d]{1,3}["״׳']?)?|Kaf Ha-?Chay?im(?:\s+on\s+Shulchan Aru?kh,?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat))?\s+\d{1,4}(?::\d{1,3})?(?:,?\s*(?:אות|ot)\s*[\u0590-\u05FF\d]{1,3}["״׳']?)?|(?:Igrot Moshe|Iggerot Moshe|Yabia Omer|Or Le?Tzion|Ohr Le?Tzion|Minchat Shlomo|Avnei Nezer|Chelkat Yaakov|Tzitz Eliezer|Yalkut Yosef),?\s+(?:Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat|Part\s+\d+)\s+\d{1,4}(?::\d{1,3})?|Mishneh Torah,?\s+[A-Za-z' ]+\s+\d{1,2}:\d{1,2}|(?:Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Psalms|Proverbs|Isaiah|Jeremiah|Ezekiel)\s+\d{1,3}:\d{1,3}))(?=$|[\s.,;:!?()[\]{}—–-])/gi;

/** Validates external URLs strictly against HTTPS Sefaria URLs (prevents javascript:/data: injection). */
export function sanitizeSefariaUrl(
  raw: string | undefined | null,
  fallbackRef: string,
  origin?: TorahSourceOrigin,
): string {
  if (origin === 'offline_reference') {
    return '';
  }
  const candidate = (raw || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'www.sefaria.org' || parsed.hostname === 'sefaria.org')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to canonical Sefaria ref URL builder.
    }
  }
  const slug = encodeURIComponent(fallbackRef.trim().replace(/\s+/g, '_'));
  return `https://www.sefaria.org/${slug}`;
}

/** Normalizes text for substring quote verification (strips nikud, cantillation, quotes, excess spaces). */
export function normalizeForQuoteMatch(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/["'״׳`“”‘’.,;:!?()[\]{}<>—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isQuoteSupportedBySource(
  quote: string | undefined,
  source: RetrievedTorahSource,
): boolean {
  const cleanQuote = normalizeForQuoteMatch(quote || '');
  if (cleanQuote.length < 8) return false;
  const haystacks = [source.heText, source.enText, source.kaText]
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map(normalizeForQuoteMatch);
  if (haystacks.length === 0) return false;

  if (haystacks.some((h) => h.includes(cleanQuote))) return true;

  const quoteTokens = cleanQuote.split(' ').filter((w) => w.length >= 2);
  if (quoteTokens.length < 3) return false;
  return haystacks.some((h) => {
    const hTokens = new Set(h.split(' '));
    let matched = 0;
    for (const tok of quoteTokens) {
      if (hTokens.has(tok)) matched += 1;
    }
    return matched / quoteTokens.length >= 0.85;
  });
}

const INT_TO_HE_ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const INT_TO_HE_TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];

function formatHebrewNumeral(n: number): string | undefined {
  if (!Number.isInteger(n) || n < 1 || n > 99) return undefined;
  if (n === 15) return 'ט״ו';
  if (n === 16) return 'ט״ז';
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  const raw = `${INT_TO_HE_TENS[tens] || ''}${INT_TO_HE_ONES[ones] || ''}`;
  if (!raw) return undefined;
  return raw.length === 1 ? `${raw}׳` : `${raw.slice(0, -1)}״${raw.slice(-1)}`;
}

function deriveSeifKatanLabel(canonicalRef: string, seif?: string): string | undefined {
  const explicitSk = canonicalRef.match(/(?:ס["״']?ק|סעיף\s+קטן)\s*([\u0590-\u05FF]{1,3}["״׳']?)/);
  if (explicitSk) return `ס״ק ${explicitSk[1]}`;
  const explicitOt = canonicalRef.match(/אות\s*([\u0590-\u05FF]{1,3}["״׳']?)/);
  if (explicitOt) return `אות ${explicitOt[1]}`;

  if (!seif || !/^\d{1,2}$/.test(seif)) return undefined;
  const num = Number(seif);
  const heNum = formatHebrewNumeral(num);
  if (!heNum) return undefined;

  const family = detectCanonicalWorkFamily(canonicalRef);
  if (family === 'mishnah_berurah') return `ס״ק ${heNum}`;
  if (family === 'eliyah_rabbah' || family === 'kaf_hachayim') return `אות ${heNum}`;
  return undefined;
}

export function parseRefMetadata(canonicalRef: string): {
  book: string;
  chapter?: string | undefined;
  daf?: string | undefined;
  siman?: string | undefined;
  seif?: string | undefined;
  seifKatan?: string | undefined;
  localTalmud?: { tractateId: string; dafId: string } | undefined;
} {
  const clean = canonicalRef.trim();
  const dafMatch = clean.match(/\b(\d{1,3}[ab])\b/i);
  const shulchanMatch = clean.match(
    /(?:shulchan\s+aru?kh|orach\s+chayim|yoreh\s+deah|even\s+haezer|choshen\s+mishpat|mishnah\s+berurah)[^0-9]*(\d{1,4})(?::(\d{1,3}))?/i,
  );
  const chapterVerseMatch = !shulchanMatch ? clean.match(/\b(\d{1,3}):(\d{1,3})\b/) : null;
  const chapterOnlyMatch =
    !shulchanMatch && !chapterVerseMatch && !dafMatch ? clean.match(/\b(\d{1,3})\s*$/) : null;

  const book = clean
    .replace(/\s+\d{1,3}[ab](?::\d{1,3})?$/i, '')
    .replace(/\s+\d{1,4}(?::\d{1,3})?$/i, '')
    .trim() || clean;

  let localTalmud: { tractateId: string; dafId: string } | undefined;
  const nav = validateNavigateSourceArgs({ ref: clean, kind: 'talmud', mode: 'in_app' });
  if (nav.ok && nav.localTalmud) {
    localTalmud = {
      tractateId: nav.localTalmud.tractateId,
      dafId: nav.localTalmud.dafId,
    };
  }

  const siman = shulchanMatch?.[1];
  const seif = shulchanMatch?.[2];

  return {
    book,
    daf: dafMatch?.[1]?.toLowerCase(),
    siman,
    seif,
    seifKatan: deriveSeifKatanLabel(clean, seif),
    chapter: chapterVerseMatch?.[1] ?? chapterOnlyMatch?.[1],
    localTalmud,
  };
}

/** Splits streamed model output into visible prose and optional trailing metadata JSON block. */
export function splitStreamedAnswerAndMeta(rawOutput: string): {
  prose: string;
  metaJsonRaw: string | null;
} {
  const startIdx = rawOutput.indexOf(TORAH_META_DELIMITER);
  if (startIdx === -1) {
    return { prose: rawOutput, metaJsonRaw: null };
  }
  const prose = rawOutput.slice(0, startIdx).trimEnd();
  const afterStart = rawOutput.slice(startIdx + TORAH_META_DELIMITER.length);
  const endIdx = afterStart.indexOf(TORAH_META_END_DELIMITER);
  const metaJsonRaw = (endIdx === -1 ? afterStart : afterStart.slice(0, endIdx))
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  return { prose, metaJsonRaw };
}

/** Extracts safe prose chunk from a growing buffer without leaking the trailing metadata delimiter. */
export function safeStreamProseLength(fullText: string): number {
  const idx = fullText.indexOf(TORAH_META_DELIMITER);
  if (idx !== -1) return idx;
  const maxHold = Math.min(fullText.length, TORAH_META_DELIMITER.length - 1);
  for (let len = maxHold; len > 0; len -= 1) {
    const suffix = fullText.slice(fullText.length - len);
    if (TORAH_META_DELIMITER.startsWith(suffix)) {
      return fullText.length - len;
    }
  }
  return fullText.length;
}

interface RawMetaCitation {
  sourceId?: unknown;
  canonicalRef?: unknown;
  quoteType?: unknown;
  quotedText?: unknown;
  rulingKind?: unknown;
}

function parseMetaObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return {};
      }
    }
  }
  return {};
}

function cleanShortText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

/** Strips any nested metadata field string that contains internal prompt/diagnostic tokens. */
function cleanSafeText(value: unknown, maxLen: number): string | undefined {
  const cleaned = cleanShortText(value, maxLen);
  if (!cleaned) return undefined;
  if (containsLeakedInternalToken(cleaned)) {
    const safeSentences = cleaned
      .split(/(?<=[.!?।])\s+/)
      .filter((s) => s.trim().length > 0 && !containsLeakedInternalToken(s));
    const rebuilt = safeSentences.join(' ').trim();
    return rebuilt && !containsLeakedInternalToken(rebuilt) ? rebuilt.slice(0, maxLen) : undefined;
  }
  return cleaned;
}

function inferUsedSourceIdsFromProse(prose: string, retrieved: RetrievedTorahSource[]): string[] {
  const byId = new Set(retrieved.map((s) => s.sourceId.toUpperCase()));
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /\[(S\d+)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(prose)) !== null) {
    const id = (match[1] || '').toUpperCase();
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      found.push(id);
    }
  }
  return found;
}

function isProseRefGrounded(refText: string, retrieved: RetrievedTorahSource[]): boolean {
  const normalizedRef = normalizeForQuoteMatch(refText).replace(/\bde\s+ah\b/g, 'deah');
  const claimedFamily = detectCanonicalWorkFamily(refText);
  const claimedSimanMatch = refText.match(/\b(\d{1,4})(?::\d{1,3})?\b/);
  const claimedSiman = claimedSimanMatch?.[1];

  for (const src of retrieved) {
    const srcFamily = detectCanonicalWorkFamily(`${src.canonicalRef} ${src.heRef || ''}`);

    // For known halachic nosei keilim & Shulchan Arukh, strictly validate work family, siman, AND ס״ק/אות subsection.
    if (claimedFamily !== 'other' && srcFamily !== 'other') {
      if (claimedFamily !== srcFamily) continue;
      if (claimedSiman && src.siman && claimedSiman !== src.siman) continue;
      const check = validateWorkAndSubSectionAttribution({
        claimedRef: refText,
        sourceCanonicalRef: src.canonicalRef,
        sourceHeRef: src.heRef,
        sourceSeifKatan: src.seifKatan,
        sourceSeif: src.seif,
      });
      if (!check.ok) continue;
      return true;
    }

    const hay = normalizeForQuoteMatch(
      [src.canonicalRef, src.heRef, src.book, src.daf, src.siman, src.seif ? `${src.siman}:${src.seif}` : '', src.enText, src.heText]
        .filter(Boolean)
        .join(' '),
    ).replace(/\bde\s+ah\b/g, 'deah');
    if (hay.includes(normalizedRef)) return true;
    const bareSection = normalizedRef.replace(/^shulchan aruk?h\s+/, '');
    if (bareSection.length >= 6 && hay.includes(bareSection)) return true;
  }
  return false;
}

function stripUnverifiedProseRefs(
  prose: string,
  retrieved: RetrievedTorahSource[],
): { cleaned: string; droppedProseRefs: string[] } {
  const droppedProseRefs: string[] = [];
  const cleaned = prose.replace(PROSE_CANONICAL_REF_PATTERN, (match) => {
    if (isProseRefGrounded(match, retrieved)) return match;
    const trimmed = match.trim();
    if (trimmed && !droppedProseRefs.includes(trimmed)) {
      droppedProseRefs.push(trimmed);
    }
    return '';
  });
  return {
    cleaned: cleaned
      .replace(/\(\s*\)/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+([.,;:])/g, '$1')
      .trim(),
    droppedProseRefs,
  };
}

function filterVerifiedSourceIds(raw: unknown, verifiedIds: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim().toUpperCase();
    if (verifiedIds.has(id) && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
}

function validateOpinionEntries(
  raw: unknown,
  verifiedIds: Set<string>,
  citById: Map<string, VerifiedTorahCitation>,
  traditionBucket: 'sephardic' | 'ashkenazi' | 'shared' | 'disputed',
  onAttributionMismatch?: (label: string) => void,
): TorahOpinionEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: TorahOpinionEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
    if (sourceIds.length === 0) continue;
    const primaryCit = citById.get(sourceIds[0]!)!;
    const explanation = cleanSafeText(rec['explanation'], 520);
    if (!explanation) continue;
    const authority =
      cleanSafeText(rec['authority'], 120) || primaryCit.author || primaryCit.book;
    const workTitle = cleanSafeText(rec['workTitle'], 140) || primaryCit.book;
    const rawLocation = cleanShortText(rec['location'], 120);
    const location =
      rawLocation ||
      (primaryCit.siman
        ? primaryCit.seifKatan
          ? `${primaryCit.siman}:1 · ${primaryCit.seifKatan}`
          : primaryCit.seif
            ? `${primaryCit.siman}:${primaryCit.seif}`
            : primaryCit.siman
        : primaryCit.daf || primaryCit.chapter || primaryCit.canonicalRef);
    const basis: TorahPositionBasis = rec['basis'] === 'explicit' ? 'explicit' : 'inferred';
    const workSubCheck = validateWorkAndSubSectionAttribution({
      claimedRef: `${workTitle} ${rawLocation || ''}`.trim(),
      claimedAuthority: authority,
      sourceCanonicalRef: primaryCit.canonicalRef,
      sourceHeRef: primaryCit.heRef,
      sourceSeifKatan: primaryCit.seifKatan,
      sourceSeif: primaryCit.seif,
    });
    const rawOrigText = cleanShortText(rec['originalText'], 480);
    const crossWorkMismatch =
      hasCrossWorkTextMismatch({
        sourceCanonicalRef: primaryCit.canonicalRef,
        quotedOrClaimedText: `${explanation} ${rawOrigText || ''}`,
      });

    if (!workSubCheck.ok || crossWorkMismatch) {
      const reason = crossWorkMismatch
        ? `misattributed:${primaryCit.canonicalRef}`
        : `${workSubCheck.reason}:${workTitle} ${rawLocation || ''}`.trim();
      onAttributionMismatch?.(reason);
      out.push({
        authority,
        workTitle,
        location,
        originalText: undefined,
        explanation,
        basis,
        attributionStatus: 'uncertain',
        passageComposition: 'uncertain',
        excerptAuthority: 'other',
        sourceIds,
      });
      if (out.length >= 4) break;
      continue;
    }

    const attribution = resolveOpinionEntryAttribution({
      authority,
      traditionBucket,
      citation: {
        canonicalRef: primaryCit.canonicalRef,
        author: primaryCit.author,
        book: primaryCit.book,
        tradition: primaryCit.tradition,
        heText: primaryCit.heText,
        retrievalOrigin: primaryCit.retrievalOrigin,
        verificationLevel: primaryCit.verificationLevel,
      },
      maxExcerptLen: 420,
    });
    const isOfflinePrimary =
      primaryCit.retrievalOrigin === 'offline_reference' ||
      primaryCit.verificationLevel === 'unverified_reference';
    out.push({
      authority,
      heAuthority: primaryCit.heAuthor,
      workTitle,
      heWorkTitle: primaryCit.heRef,
      location,
      originalText: isOfflinePrimary ? undefined : attribution.originalText,
      mechaberExcerpt: isOfflinePrimary ? undefined : attribution.mechaberExcerpt,
      remaExcerpt: isOfflinePrimary ? undefined : attribution.remaExcerpt,
      explanation,
      basis,
      attributionStatus: isOfflinePrimary ? 'unverified' : attribution.attributionStatus,
      passageComposition: isOfflinePrimary ? 'other' : attribution.passageComposition,
      excerptAuthority: isOfflinePrimary ? 'other' : attribution.excerptAuthority,
      sourceIds,
    });
    if (out.length >= 4) break;
  }
  return out;
}

function resolveLegacyTraditionStatus(
  side: 'sephardic' | 'ashkenazi',
  summary: string | undefined,
  sourceIds: string[],
  citById: Map<string, VerifiedTorahCitation>,
): {
  verified: boolean;
  attributionStatus?: TorahAttributionStatus | undefined;
  passageComposition?: TorahPassageComposition | undefined;
} {
  if (!summary) return { verified: false };
  if (sourceIds.length === 0) {
    return { verified: false, attributionStatus: 'unverified' };
  }
  const matched = sourceIds
    .map((id) => citById.get(id.toUpperCase()))
    .filter((c): c is VerifiedTorahCitation => Boolean(c));
  if (matched.length === 0) {
    return { verified: false, attributionStatus: 'unverified' };
  }

  let hasMixed = false;
  let hasMechaberOnly = false;
  let hasRemaOnly = false;
  let hasUncertain = false;

  for (const cit of matched) {
    const seg = classifyAndSegmentSourcePassage({
      canonicalRef: cit.canonicalRef,
      author: cit.author,
      book: cit.book,
      heText: cit.heText,
      enText: cit.enText,
      retrievalOrigin: cit.retrievalOrigin,
      verificationLevel: cit.verificationLevel,
    });
    if (seg.composition === 'mixed_mechaber_rema') {
      hasMixed = true;
    } else if (seg.composition === 'mechaber_only') {
      hasMechaberOnly = true;
      if (side === 'ashkenazi') hasUncertain = true;
    } else if (seg.composition === 'rema_only') {
      hasRemaOnly = true;
      if (side === 'sephardic') hasUncertain = true;
    } else if (seg.composition === 'uncertain') {
      hasUncertain = true;
    } else if (
      (side === 'sephardic' && cit.tradition === 'ashkenazi') ||
      (side === 'ashkenazi' && cit.tradition === 'sephardic')
    ) {
      hasUncertain = true;
    }
  }

  const passageComposition: TorahPassageComposition | undefined = hasMixed
    ? 'mixed_mechaber_rema'
    : hasMechaberOnly && hasRemaOnly
      ? 'mixed_mechaber_rema'
      : hasMechaberOnly
        ? 'mechaber_only'
        : hasRemaOnly
          ? 'rema_only'
          : hasUncertain
            ? 'uncertain'
            : undefined;

  const attributionStatus: TorahAttributionStatus = hasMixed
    ? 'mixed'
    : hasUncertain
      ? 'uncertain'
      : 'attributed';

  return { verified: true, attributionStatus, passageComposition };
}

function validateTeacherEvaluation(
  raw: unknown,
  verifiedIds: Set<string>,
  studyLevel: TorahStudyLevel,
  revealAnswer: boolean,
): TorahTeacherEvaluation | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const phase = rec['phase'] === 'evaluated' ? 'evaluated' : 'prompt';
  const isCorrect = typeof rec['isCorrect'] === 'boolean' ? rec['isCorrect'] : undefined;
  const whatWasCorrect = cleanSafeText(rec['whatWasCorrect'], 420);
  const whatWasIncomplete = cleanSafeText(rec['whatWasIncomplete'], 420);
  const hint = cleanSafeText(rec['hint'], 420);
  const fullAnswer = cleanSafeText(rec['fullAnswer'], 900);
  const followUpQuestion = cleanSafeText(rec['followUpQuestion'], 300);
  const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
  if (!hint && !whatWasCorrect && !whatWasIncomplete && !followUpQuestion && !fullAnswer) {
    return undefined;
  }
  return {
    phase,
    studyLevel,
    isCorrect,
    whatWasCorrect,
    whatWasIncomplete,
    hint,
    fullAnswer,
    answerRevealed: revealAnswer,
    followUpQuestion,
    sourceIds,
  };
}

function validateDailyHalachot(
  raw: unknown,
  verifiedIds: Set<string>,
  citById: Map<string, VerifiedTorahCitation>,
): TorahDailyHalachaItem[] {
  if (!Array.isArray(raw)) return [];
  const out: TorahDailyHalachaItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
    if (sourceIds.length === 0) continue;
    const primaryCit = citById.get(sourceIds[0]!)!;
    const title = cleanSafeText(rec['title'], 160) || primaryCit.canonicalRef;
    const explanation = cleanSafeText(rec['explanation'], 700);
    if (!explanation) continue;
    const rawKind = typeof rec['rulingKind'] === 'string' ? rec['rulingKind'] : '';
    const rulingKind: TorahRulingKind = ALLOWED_RULING_KINDS.has(rawKind as TorahRulingKind)
      ? (rawKind as TorahRulingKind)
      : primaryCit.rulingKind;
    out.push({
      index: out.length + 1,
      title,
      rulingKind,
      canonicalRef: primaryCit.canonicalRef,
      originalHebrew: primaryCit.heText ? primaryCit.heText.slice(0, 600) : undefined,
      explanation,
      practicalImplications: cleanSafeText(rec['practicalImplications'], 420),
      comprehensionQuestion: cleanSafeText(rec['comprehensionQuestion'], 280),
      sourceIds,
    });
    if (out.length >= 2) break;
  }
  return out;
}

const ALLOWED_DEEP_STUDY_LAYERS = new Set<TorahDeepStudyLayerKind>([
  'tanakh',
  'mishnah',
  'talmud',
  'geonim',
  'rishonim',
  'shulchan_aruch',
  'acharonim',
  'responsa',
  'kabbalah',
]);

function validateDeepStudyLayers(
  raw: unknown,
  verifiedIds: Set<string>,
): TorahDeepStudyLayer[] {
  if (!Array.isArray(raw)) return [];
  const out: TorahDeepStudyLayer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawLayer = typeof rec['layer'] === 'string' ? rec['layer'].trim().toLowerCase() : '';
    if (!ALLOWED_DEEP_STUDY_LAYERS.has(rawLayer as TorahDeepStudyLayerKind)) continue;
    const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
    if (sourceIds.length === 0) continue;
    const summary = cleanSafeText(rec['summary'], 700);
    if (!summary) continue;
    const title = cleanSafeText(rec['title'], 140) || rawLayer;
    out.push({
      layer: rawLayer as TorahDeepStudyLayerKind,
      title,
      summary,
      sourceIds,
    });
    if (out.length >= 6) break;
  }
  return out;
}

function validateStructuredLesson(
  raw: unknown,
  verifiedIds: Set<string>,
  citById: Map<string, VerifiedTorahCitation>,
): TorahStructuredLesson | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
  const fallbackIds = sourceIds.length > 0 ? sourceIds : Array.from(verifiedIds).slice(0, 2);
  if (fallbackIds.length === 0) return undefined;
  const primaryCit = citById.get(fallbackIds[0]!);
  const topic = cleanSafeText(rec['topic'], 180) || primaryCit?.canonicalRef;
  if (!topic) return undefined;

  const difficultTerms: TorahStructuredLessonTerm[] = [];
  if (Array.isArray(rec['difficultTerms'])) {
    for (const item of rec['difficultTerms']) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const t = item as Record<string, unknown>;
      const term = cleanSafeText(t['term'], 80);
      const explanation = cleanSafeText(t['explanation'], 320);
      if (term && explanation) difficultTerms.push({ term, explanation });
      if (difficultTerms.length >= 8) break;
    }
  }

  const commentaries: TorahStructuredLessonCommentary[] = [];
  if (Array.isArray(rec['commentaries'])) {
    for (const item of rec['commentaries']) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const c = item as Record<string, unknown>;
      const cIds = filterVerifiedSourceIds(c['sourceIds'], verifiedIds);
      const summary = cleanSafeText(c['summary'], 520);
      const authority = cleanSafeText(c['authority'], 120);
      if (authority && summary && cIds.length > 0) {
        commentaries.push({ authority, summary, sourceIds: cIds });
      }
      if (commentaries.length >= 5) break;
    }
  }

  return {
    topic,
    sourceRef: primaryCit?.canonicalRef,
    hebrewOriginal: primaryCit?.heText ? primaryCit.heText.slice(0, 1200) : undefined,
    georgianTranslation: cleanSafeText(rec['georgianTranslation'], 1200),
    difficultTerms,
    commentaries,
    interpretationComparison: cleanSafeText(rec['interpretationComparison'], 800),
    comprehensionQuestion: cleanSafeText(rec['comprehensionQuestion'], 320),
    sourceIds: fallbackIds,
  };
}

/**
 * Validates model output strictly against retrieved sources.
 * - Drops any citation ID or ref not present in `retrievedSources`.
 * - Strips unverified canonical references written directly inside prose (e.g. invented tractates/chapters).
 * - Verifies direct quotes against source text; downgrades unsupported direct quotes to paraphrase.
 * - Validates Sephardic/Ashkenazi/Shared/Disputed opinion entries, teacher evaluations, and daily Halachot.
 * - Never fabricates citations when `retrievedSources` is empty.
 */
export function validateAndBuildTorahAnswer(params: {
  rawOutput: string;
  retrievedSources: RetrievedTorahSource[];
  lang: TorahAiLang;
  provider: TorahActiveProvider;
  model: string;
  pgvectorCount: number;
  sefariaCount: number;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  revealAnswer?: boolean | undefined;
  question?: string | undefined;
  history?: TorahHistoryTurn[] | undefined;
}): TorahStructuredAnswer {
  const { prose, metaJsonRaw } = splitStreamedAnswerAndMeta(params.rawOutput);
  const meta = parseMetaObject(metaJsonRaw);
  const sourceById = new Map<string, RetrievedTorahSource>();
  const sourceByRef = new Map<string, RetrievedTorahSource>();

  for (const src of params.retrievedSources) {
    sourceById.set(src.sourceId.toUpperCase(), src);
    sourceByRef.set(src.canonicalRef.trim().toLowerCase(), src);
  }

  const droppedUnverifiedRefs: string[] = [];
  const verifiedCitations: VerifiedTorahCitation[] = [];
  const seenIds = new Set<string>();
  const rejectedIds = new Set<string>();

  const rawCitations = Array.isArray(meta['citations'])
    ? (meta['citations'] as RawMetaCitation[])
    : [];

  for (const rawCit of rawCitations) {
    if (!rawCit || typeof rawCit !== 'object') continue;
    const rawId = typeof rawCit.sourceId === 'string' ? rawCit.sourceId.trim().toUpperCase() : '';
    const rawRef = typeof rawCit.canonicalRef === 'string' ? rawCit.canonicalRef.trim() : '';

    const matched =
      (rawId && sourceById.get(rawId)) ||
      (rawRef && sourceByRef.get(rawRef.toLowerCase())) ||
      undefined;

    if (!matched) {
      if (rawId || rawRef) {
        droppedUnverifiedRefs.push(rawRef || rawId);
      }
      continue;
    }

    if (rawRef) {
      const attrCheck = validateWorkAndSubSectionAttribution({
        claimedRef: rawRef,
        sourceCanonicalRef: matched.canonicalRef,
        sourceHeRef: matched.heRef,
        sourceSeifKatan: matched.seifKatan,
        sourceSeif: matched.seif,
      });
      if (!attrCheck.ok) {
        rejectedIds.add(matched.sourceId.toUpperCase());
        droppedUnverifiedRefs.push(`${rawRef} (${attrCheck.reason})`);
        continue;
      }
    }

    if (seenIds.has(matched.sourceId)) continue;
    seenIds.add(matched.sourceId);

    const requestedQuoteType: TorahQuoteType =
      rawCit.quoteType === 'direct' ? 'direct' : 'paraphrase';
    const quotedText =
      cleanShortText(rawCit.quotedText, 480) ??
      cleanShortText((rawCit as Record<string, unknown>)['quote'], 480);
    const quoteCrossMismatch = hasCrossWorkTextMismatch({
      sourceCanonicalRef: matched.canonicalRef,
      quotedOrClaimedText: quotedText,
    });
    if (quoteCrossMismatch) {
      const mismatchTag = `misattributed:${matched.canonicalRef}`;
      if (!droppedUnverifiedRefs.includes(mismatchTag)) {
        droppedUnverifiedRefs.push(mismatchTag);
      }
    }
    const isOfflineRef = matched.retrievalOrigin === 'offline_reference';
    const effectiveLevel =
      matched.verificationLevel ??
      (isOfflineRef ? 'unverified_reference' : 'verified_primary_text');
    const isUnverifiedRef = isOfflineRef || effectiveLevel === 'unverified_reference';
    const quoteSupported =
      !isUnverifiedRef &&
      !quoteCrossMismatch &&
      requestedQuoteType === 'direct' &&
      isQuoteSupportedBySource(quotedText, matched);
    const finalQuoteType: TorahQuoteType = quoteSupported ? 'direct' : 'paraphrase';

    const rawKind = typeof rawCit.rulingKind === 'string' ? rawCit.rulingKind : '';
    const rulingKind: TorahRulingKind = ALLOWED_RULING_KINDS.has(rawKind as TorahRulingKind)
      ? (rawKind as TorahRulingKind)
      : matched.rulingKind;

    verifiedCitations.push({
      sourceId: matched.sourceId,
      index: verifiedCitations.length + 1,
      canonicalRef: matched.canonicalRef,
      heRef: matched.heRef,
      book: matched.book,
      chapter: matched.chapter,
      daf: matched.daf,
      siman: matched.siman,
      seif: matched.seif,
      seifKatan: matched.seifKatan,
      author: matched.authorByLang?.[params.lang] || matched.author,
      heAuthor: matched.heAuthor,
      authorByLang: matched.authorByLang,
      displayTitleByLang: matched.displayTitleByLang,
      volume: matched.volume,
      corpus: matched.corpus,
      tradition: matched.tradition,
      rulingKind,
      sourceLayer: matched.sourceLayer,
      authorityRank: matched.authorityRank,
      quoteType: finalQuoteType,
      quotedText: quoteSupported ? quotedText : undefined,
      heText: isUnverifiedRef ? undefined : matched.heText,
      enText: matched.enText,
      kaText: matched.kaText,
      excerpt:
        (isUnverifiedRef ? undefined : matched.heText?.slice(0, 320)) ||
        matched.kaText?.slice(0, 320) ||
        matched.enText?.slice(0, 320),
      verified: !isUnverifiedRef,
      retrievalOrigin: matched.retrievalOrigin,
      verificationLevel: effectiveLevel,
      evidenceStatus:
        matched.evidenceStatus ??
        resolveEvidenceStatus({
          retrievalOrigin: matched.retrievalOrigin,
          verificationLevel: effectiveLevel,
          isAnalogyExtension: matched.isAnalogyExtension,
          directCaseMatch: matched.directCaseMatch,
          sourceLayer: matched.sourceLayer,
        }),
      directCaseMatch: isUnverifiedRef || matched.isAnalogyExtension ? false : matched.directCaseMatch,
      attributionVerified: isUnverifiedRef ? false : (matched.attributionVerified ?? true),
      conclusionVerified: isUnverifiedRef || matched.isAnalogyExtension ? false : matched.conclusionVerified,
      verificationNote: matched.verificationNote,
      verificationProvenance: matched.verificationProvenance,
      verificationDate: matched.verificationDate,
      pendingVerification: matched.pendingVerification,
      isAnalogyExtension: matched.isAnalogyExtension,
      sourceUrl: sanitizeSefariaUrl(matched.sourceUrl, matched.canonicalRef, matched.retrievalOrigin),
      localTalmud: matched.localTalmud,
    });
  }

  // If the model referenced [S1] inline in prose without populating metadata JSON, bind those real retrieved IDs cleanly.
  if (verifiedCitations.length === 0 && params.retrievedSources.length > 0) {
    const inlineIds = inferUsedSourceIdsFromProse(prose, params.retrievedSources);
    for (const id of inlineIds) {
      if (rejectedIds.has(id.toUpperCase())) continue;
      const matched = sourceById.get(id);
      if (!matched || seenIds.has(matched.sourceId)) continue;
      seenIds.add(matched.sourceId);
      const isOfflineRef = matched.retrievalOrigin === 'offline_reference';
      const effectiveLevel =
        matched.verificationLevel ??
        (isOfflineRef ? 'unverified_reference' : 'verified_primary_text');
      const isUnverifiedRef = isOfflineRef || effectiveLevel === 'unverified_reference';
      verifiedCitations.push({
        sourceId: matched.sourceId,
        index: verifiedCitations.length + 1,
        canonicalRef: matched.canonicalRef,
        heRef: matched.heRef,
        book: matched.book,
        chapter: matched.chapter,
        daf: matched.daf,
        siman: matched.siman,
        seif: matched.seif,
        seifKatan: matched.seifKatan,
        author: matched.authorByLang?.[params.lang] || matched.author,
        heAuthor: matched.heAuthor,
        authorByLang: matched.authorByLang,
        displayTitleByLang: matched.displayTitleByLang,
        volume: matched.volume,
        corpus: matched.corpus,
        tradition: matched.tradition,
        rulingKind: matched.rulingKind,
        sourceLayer: matched.sourceLayer,
        authorityRank: matched.authorityRank,
        quoteType: 'paraphrase',
        quotedText: undefined,
        heText: isUnverifiedRef ? undefined : matched.heText,
        enText: matched.enText,
        kaText: matched.kaText,
        excerpt:
          (isUnverifiedRef ? undefined : matched.heText?.slice(0, 320)) ||
          matched.kaText?.slice(0, 320) ||
          matched.enText?.slice(0, 320),
        verified: !isUnverifiedRef,
        retrievalOrigin: matched.retrievalOrigin,
        verificationLevel: effectiveLevel,
        evidenceStatus:
          matched.evidenceStatus ??
          resolveEvidenceStatus({
            retrievalOrigin: matched.retrievalOrigin,
            verificationLevel: effectiveLevel,
            isAnalogyExtension: matched.isAnalogyExtension,
            directCaseMatch: matched.directCaseMatch,
            sourceLayer: matched.sourceLayer,
          }),
        directCaseMatch: isUnverifiedRef || matched.isAnalogyExtension ? false : matched.directCaseMatch,
        attributionVerified: isUnverifiedRef ? false : (matched.attributionVerified ?? true),
        conclusionVerified: isUnverifiedRef || matched.isAnalogyExtension ? false : matched.conclusionVerified,
        verificationNote: matched.verificationNote,
        verificationProvenance: matched.verificationProvenance,
        verificationDate: matched.verificationDate,
        pendingVerification: matched.pendingVerification,
        isAnalogyExtension: matched.isAnalogyExtension,
        sourceUrl: sanitizeSefariaUrl(matched.sourceUrl, matched.canonicalRef, matched.retrievalOrigin),
        localTalmud: matched.localTalmud,
      });
    }
  }

  // Strip any bracketed fake/unretrieved source IDs (e.g. [S99]) from rendered prose.
  const idCleanedProse = prose
    .replace(/\[(S\d+)\]/gi, (full, id: string) => {
      const upper = id.toUpperCase();
      if (!sourceById.has(upper)) {
        if (!droppedUnverifiedRefs.includes(upper)) droppedUnverifiedRefs.push(upper);
        return '';
      }
      const cit = verifiedCitations.find((c) => c.sourceId === upper);
      return cit ? `[${cit.index}]` : full;
    })
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  // Strip any canonical references written directly in prose that are not backed by retrieved sources.
  const { cleaned: refCleanedAnswer, droppedProseRefs } = stripUnverifiedProseRefs(
    idCleanedProse,
    params.retrievedSources,
  );
  const sanitizedAnswer = sanitizeLeakedInternalTokens(refCleanedAnswer, params.lang, 'prose');
  for (const droppedRef of droppedProseRefs) {
    if (!droppedUnverifiedRefs.includes(droppedRef)) {
      droppedUnverifiedRefs.push(droppedRef);
    }
  }

  const verifiedIds = new Set(verifiedCitations.map((c) => c.sourceId.toUpperCase()));
  const citById = new Map(verifiedCitations.map((c) => [c.sourceId.toUpperCase(), c]));

  const rawOpinions =
    meta['opinions'] && typeof meta['opinions'] === 'object' && !Array.isArray(meta['opinions'])
      ? (meta['opinions'] as Record<string, unknown>)
      : {};
  const sephardic = cleanSafeText(rawOpinions['sephardic'], 600);
  const ashkenazi = cleanSafeText(rawOpinions['ashkenazi'], 600);
  const opinionNotes = cleanSafeText(rawOpinions['notes'], 400);
  const explicitSephIds = filterVerifiedSourceIds(rawOpinions['sephardicSourceIds'], verifiedIds);
  const explicitAshkIds = filterVerifiedSourceIds(rawOpinions['ashkenaziSourceIds'], verifiedIds);
  const sephardicSourceIds = explicitSephIds;
  const ashkenaziSourceIds = explicitAshkIds;
  const sephMeta = resolveLegacyTraditionStatus('sephardic', sephardic, sephardicSourceIds, citById);
  const ashkMeta = resolveLegacyTraditionStatus('ashkenazi', ashkenazi, ashkenaziSourceIds, citById);
  const recordOpinionMismatch = (label: string) => {
    if (label && !droppedUnverifiedRefs.includes(label)) {
      droppedUnverifiedRefs.push(label);
    }
  };
  const sephardicEntries = validateOpinionEntries(
    rawOpinions['sephardicEntries'],
    verifiedIds,
    citById,
    'sephardic',
    recordOpinionMismatch,
  );
  const ashkenaziEntries = validateOpinionEntries(
    rawOpinions['ashkenaziEntries'],
    verifiedIds,
    citById,
    'ashkenazi',
    recordOpinionMismatch,
  );
  const sharedEntries = validateOpinionEntries(
    rawOpinions['sharedEntries'],
    verifiedIds,
    citById,
    'shared',
    recordOpinionMismatch,
  );
  const disputedEntries = validateOpinionEntries(
    rawOpinions['disputedEntries'],
    verifiedIds,
    citById,
    'disputed',
    recordOpinionMismatch,
  );
  const opinions: TorahTraditionComparison = {
    hasDifference: Boolean(
      rawOpinions['hasDifference'] ||
        (sephardic && ashkenazi) ||
        (sephardicEntries.length > 0 && ashkenaziEntries.length > 0) ||
        disputedEntries.length > 0,
    ),
    sephardic,
    sephardicSourceIds: sephardicSourceIds.length > 0 ? sephardicSourceIds : undefined,
    sephardicVerified: sephardic ? sephMeta.verified : undefined,
    sephardicAttributionStatus: sephMeta.attributionStatus,
    sephardicPassageComposition: sephMeta.passageComposition,
    ashkenazi,
    ashkenaziSourceIds: ashkenaziSourceIds.length > 0 ? ashkenaziSourceIds : undefined,
    ashkenaziVerified: ashkenazi ? ashkMeta.verified : undefined,
    ashkenaziAttributionStatus: ashkMeta.attributionStatus,
    ashkenaziPassageComposition: ashkMeta.passageComposition,
    sephardicEntries: sephardicEntries.length > 0 ? sephardicEntries : undefined,
    ashkenaziEntries: ashkenaziEntries.length > 0 ? ashkenaziEntries : undefined,
    sharedEntries: sharedEntries.length > 0 ? sharedEntries : undefined,
    disputedEntries: disputedEntries.length > 0 ? disputedEntries : undefined,
    notes: opinionNotes,
  };

  const rawRulings =
    meta['rulingBreakdown'] &&
    typeof meta['rulingBreakdown'] === 'object' &&
    !Array.isArray(meta['rulingBreakdown'])
      ? (meta['rulingBreakdown'] as Record<string, unknown>)
      : {};
  const rulingBreakdown: TorahRulingBreakdown = {
    din: cleanSafeText(rawRulings['din'], 420),
    minhag: cleanSafeText(rawRulings['minhag'], 420),
    segulah: cleanSafeText(rawRulings['segulah'], 420),
    practice: cleanSafeText(rawRulings['practice'], 420),
    disputed: cleanSafeText(rawRulings['disputed'], 420),
    historical: cleanSafeText(rawRulings['historical'], 420),
  };

  const rawConflicts = Array.isArray(meta['conflicts']) ? (meta['conflicts'] as unknown[]) : [];
  const conflicts: TorahOpinionConflict[] = [];
  for (const item of rawConflicts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const topic = cleanSafeText(rec['topic'], 180);
    const summary = cleanSafeText(rec['summary'], 420);
    if (!topic || !summary) continue;
    const authorities = Array.isArray(rec['authorities'])
      ? (rec['authorities'] as unknown[])
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 1 && !containsLeakedInternalToken(a))
          .map((a) => a.trim().slice(0, 80))
          .slice(0, 6)
      : [];
    const sourceIds = filterVerifiedSourceIds(rec['sourceIds'], verifiedIds);
    conflicts.push({ topic, authorities, summary, sourceIds });
    if (conflicts.length >= 4) break;
  }

  const rawLayers =
    meta['layerSummary'] &&
    typeof meta['layerSummary'] === 'object' &&
    !Array.isArray(meta['layerSummary'])
      ? (meta['layerSummary'] as Record<string, unknown>)
      : {};
  const layerSummaryCandidate: TorahLayerSummary = {
    original: cleanSafeText(rawLayers['original'], 420),
    interpretation: cleanSafeText(rawLayers['interpretation'], 420),
    aiExplanation: cleanSafeText(rawLayers['aiExplanation'], 420),
  };
  const layerSummary =
    layerSummaryCandidate.original ||
    layerSummaryCandidate.interpretation ||
    layerSummaryCandidate.aiExplanation
      ? layerSummaryCandidate
      : undefined;

  const followUps = Array.isArray(meta['followUps'])
    ? (meta['followUps'] as unknown[])
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 2 && !containsLeakedInternalToken(f))
        .map((f) => f.trim().slice(0, 180))
        .slice(0, 4)
    : [];

  let verificationStatus: TorahVerificationStatus;
  let uncertaintyNote = cleanShortText(meta['uncertaintyNote'], 500);
  let clarificationQuestion = sanitizeLeakedInternalTokens(
    cleanShortText(meta['clarificationQuestion'], 280),
    params.lang,
    'clarification',
  );

  const hasNonPrimaryOrOfflineCitation = verifiedCitations.some(
    (c) =>
      c.retrievalOrigin === 'offline_reference' ||
      (c.verificationLevel !== undefined && c.verificationLevel !== 'verified_primary_text'),
  );

  if (params.retrievedSources.length === 0 || verifiedCitations.length === 0) {
    verificationStatus = 'insufficient';
    const noteKind = params.retrievedSources.length === 0 ? 'no_source' : 'partial';
    const cleanedNote = sanitizeLeakedInternalTokens(uncertaintyNote, params.lang, noteKind);
    uncertaintyNote =
      cleanedNote ||
      (params.retrievedSources.length === 0
        ? NO_SOURCE_UNCERTAINTY[params.lang]
        : DEFAULT_UNCERTAINTY[params.lang]);
    clarificationQuestion = clarificationQuestion || DEFAULT_CLARIFICATION[params.lang];
  } else if (
    hasNonPrimaryOrOfflineCitation ||
    droppedUnverifiedRefs.length > 0 ||
    meta['confidence'] === 'low' ||
    meta['confidence'] === 'medium'
  ) {
    verificationStatus = 'partial';
    uncertaintyNote =
      sanitizeLeakedInternalTokens(uncertaintyNote, params.lang, 'partial') ||
      DEFAULT_UNCERTAINTY[params.lang];
  } else {
    verificationStatus = 'verified';
    uncertaintyNote = uncertaintyNote
      ? sanitizeLeakedInternalTokens(uncertaintyNote, params.lang, 'partial')
      : '';
  }

  const confidenceLabel: 'high' | 'medium' | 'low' =
    verificationStatus === 'verified'
      ? 'high'
      : verificationStatus === 'partial'
        ? 'medium'
        : 'low';

  const activeMode: TorahStudyMode = params.mode ?? 'qa';
  const activeLevel: TorahStudyLevel = params.studyLevel ?? 'intermediate';
  const teacherEvaluation =
    activeMode === 'teacher' || meta['teacherEvaluation']
      ? validateTeacherEvaluation(
          meta['teacherEvaluation'],
          verifiedIds,
          activeLevel,
          Boolean(params.revealAnswer),
        )
      : undefined;
  const dailyHalachot =
    activeMode === 'daily_halachot' || Array.isArray(meta['dailyHalachot'])
      ? validateDailyHalachot(meta['dailyHalachot'], verifiedIds, citById)
      : [];
  const deepStudyLayers =
    activeMode === 'deep_study' || Array.isArray(meta['deepStudyLayers'])
      ? validateDeepStudyLayers(meta['deepStudyLayers'], verifiedIds)
      : [];
  const structuredLesson =
    activeMode === 'structured_study' || meta['structuredLesson']
      ? validateStructuredLesson(meta['structuredLesson'], verifiedIds, citById)
      : undefined;

  const ALLOWED_OUTCOMES = new Set<TorahPracticalOutcome>([
    'required_with_bracha',
    'stringent_without_bracha',
    'exempt',
    'needs_clarification',
    'unresolved',
  ]);
  const rawOutcome = typeof meta['practicalOutcome'] === 'string' ? meta['practicalOutcome'].trim() : '';
  const requestedOutcome = ALLOWED_OUTCOMES.has(rawOutcome as TorahPracticalOutcome)
    ? (rawOutcome as TorahPracticalOutcome)
    : undefined;

  const isKa = params.lang === 'ka';
  const sanitizeKaField = (val: string | undefined, allowEmpty = true, fallback = ''): string | undefined => {
    if (!val) return allowEmpty ? undefined : fallback;
    if (!isKa) return val;
    const cleaned = sanitizeGeorgianText(val, { allowEmpty, fallback });
    return cleaned || (allowEmpty ? undefined : fallback);
  };

  // Run deterministic halachic case classification & claim-level evidence validation across ALL modes.
  const caseClassification = classifyHalachicCase({
    question: params.question ?? '',
    history: params.history,
    lang: params.lang,
  });

  const claimCheck = runClaimLevelValidation({
    prose: sanitizedAnswer,
    citations: verifiedCitations,
    retrievedSources: params.retrievedSources,
    caseClassification,
    requestedOutcome,
    lang: params.lang,
  });

  const finalAnswerProse = isKa
    ? sanitizeGeorgianText(claimCheck.prose, {
        isProse: true,
        fallback: claimCheck.forcedUnresolved
          ? UNRESOLVED_CONCLUSIONS.ka
          : NO_SOURCE_UNCERTAINTY.ka,
      })
    : claimCheck.prose || NO_SOURCE_UNCERTAINTY[params.lang];

  const finalUncertaintyNote = isKa
    ? sanitizeKaField(
        claimCheck.forcedUnresolved ? claimCheck.unresolvedReason || uncertaintyNote : uncertaintyNote,
        true,
        DEFAULT_UNCERTAINTY.ka,
      ) ?? (verificationStatus === 'verified' ? '' : DEFAULT_UNCERTAINTY.ka)
    : (claimCheck.forcedUnresolved ? claimCheck.unresolvedReason || uncertaintyNote : uncertaintyNote);

  const finalClarification = isKa
    ? sanitizeKaField(
        clarificationQuestion || caseClassification.primaryClarificationQuestion,
        true,
        DEFAULT_CLARIFICATION.ka,
      )
    : clarificationQuestion || caseClassification.primaryClarificationQuestion;

  const cleanedMissingSet = new Set<string>();
  if (Array.isArray(meta['missingFacts'])) {
    for (const f of meta['missingFacts'] as unknown[]) {
      if (typeof f !== 'string' || f.trim().length <= 1 || containsLeakedInternalToken(f)) continue;
      const cleaned = isKa ? sanitizeGeorgianText(f, { allowEmpty: true }) : f.trim();
      if (cleaned) cleanedMissingSet.add(cleaned.slice(0, 180));
    }
  }
  for (const cf of caseClassification.missingFacts) {
    if (cleanedMissingSet.size >= 8) break;
    cleanedMissingSet.add(cf.slice(0, 180));
  }
  const missingFacts = Array.from(cleanedMissingSet).slice(0, 8);

  const pendingVerificationSet = new Set<string>();
  for (const cit of verifiedCitations) {
    for (const item of cit.pendingVerification ?? []) {
      const clean = isKa ? sanitizeGeorgianText(item, { allowEmpty: true }) : item.trim();
      if (clean && !containsLeakedInternalToken(clean)) pendingVerificationSet.add(clean.slice(0, 220));
    }
  }
  if (Array.isArray(meta['pendingVerifications'])) {
    for (const item of meta['pendingVerifications'] as unknown[]) {
      if (typeof item === 'string' && item.trim().length > 1 && !containsLeakedInternalToken(item)) {
        const clean = isKa ? sanitizeGeorgianText(item, { allowEmpty: true }) : item.trim();
        if (clean) pendingVerificationSet.add(clean.slice(0, 220));
      }
    }
  }
  const pendingVerifications = Array.from(pendingVerificationSet).slice(0, 12);

  // Sanitize all user-facing metadata objects strictly to Georgian when lang === 'ka'
  const cleanEntryForLang = (entry: TorahOpinionEntry): TorahOpinionEntry => {
    if (!isKa) return entry;
    const primaryCit = citById.get((entry.sourceIds[0] || '').toUpperCase());
    return {
      ...entry,
      authority:
        sanitizeGeorgianText(entry.authority, { allowEmpty: true }) ||
        primaryCit?.authorByLang?.ka ||
        primaryCit?.author ||
        entry.authority,
      workTitle:
        sanitizeGeorgianText(entry.workTitle, { allowEmpty: true }) ||
        primaryCit?.displayTitleByLang?.ka ||
        entry.workTitle,
      location: sanitizeGeorgianText(entry.location, { allowEmpty: true }) || entry.location,
      explanation: sanitizeGeorgianText(entry.explanation, { allowEmpty: true }) || entry.explanation,
    };
  };

  const finalOpinions: TorahTraditionComparison = {
    ...opinions,
    sephardic: sanitizeKaField(opinions.sephardic),
    ashkenazi: sanitizeKaField(opinions.ashkenazi),
    notes: sanitizeKaField(opinions.notes),
    sephardicEntries: opinions.sephardicEntries?.map(cleanEntryForLang),
    ashkenaziEntries: opinions.ashkenaziEntries?.map(cleanEntryForLang),
    sharedEntries: opinions.sharedEntries?.map(cleanEntryForLang),
    disputedEntries: opinions.disputedEntries?.map(cleanEntryForLang),
  };

  const finalRulingBreakdown: TorahRulingBreakdown = isKa
    ? {
        din: sanitizeKaField(rulingBreakdown.din),
        minhag: sanitizeKaField(rulingBreakdown.minhag),
        segulah: sanitizeKaField(rulingBreakdown.segulah),
        practice: sanitizeKaField(rulingBreakdown.practice),
        disputed: sanitizeKaField(rulingBreakdown.disputed),
        historical: sanitizeKaField(rulingBreakdown.historical),
      }
    : rulingBreakdown;

  const finalConflicts = isKa
    ? conflicts
        .map((c) => ({
          ...c,
          topic: sanitizeGeorgianText(c.topic, { allowEmpty: true }),
          summary: sanitizeGeorgianText(c.summary, { allowEmpty: true }),
          authorities: c.authorities
            .map((a) => sanitizeGeorgianText(a, { allowEmpty: true }))
            .filter(Boolean),
        }))
        .filter((c) => c.topic && c.summary)
    : conflicts;

  const finalLayerSummary =
    layerSummary && isKa
      ? (() => {
          const orig = sanitizeKaField(layerSummary.original);
          const interp = sanitizeKaField(layerSummary.interpretation);
          const ai = sanitizeKaField(layerSummary.aiExplanation);
          return orig || interp || ai ? { original: orig, interpretation: interp, aiExplanation: ai } : undefined;
        })()
      : layerSummary;

  const finalFollowUps = isKa
    ? followUps
        .map((f) => sanitizeGeorgianText(f, { allowEmpty: true }))
        .filter(Boolean)
    : followUps;

  const finalDailyHalachot = isKa
    ? dailyHalachot.map((item) => ({
        ...item,
        title: sanitizeGeorgianText(item.title, { allowEmpty: true }) || item.title,
        explanation: sanitizeGeorgianText(item.explanation, { allowEmpty: true }) || item.explanation,
        practicalImplications: sanitizeKaField(item.practicalImplications),
        comprehensionQuestion: sanitizeKaField(item.comprehensionQuestion),
      }))
    : dailyHalachot;

  const finalDeepStudyLayers = isKa
    ? deepStudyLayers.map((item) => ({
        ...item,
        title: sanitizeGeorgianText(item.title, { allowEmpty: true }) || item.title,
        summary: sanitizeGeorgianText(item.summary, { allowEmpty: true }) || item.summary,
      }))
    : deepStudyLayers;

  const finalStructuredLesson =
    structuredLesson && isKa
      ? {
          ...structuredLesson,
          topic: sanitizeGeorgianText(structuredLesson.topic, { allowEmpty: true }) || structuredLesson.topic,
          georgianTranslation: sanitizeKaField(structuredLesson.georgianTranslation),
          difficultTerms: structuredLesson.difficultTerms
            .map((t) => ({
              term: sanitizeGeorgianText(t.term, { allowEmpty: true }) || t.term,
              explanation: sanitizeGeorgianText(t.explanation, { allowEmpty: true }),
            }))
            .filter((t) => t.explanation),
          commentaries: structuredLesson.commentaries
            .map((c) => ({
              ...c,
              authority: sanitizeGeorgianText(c.authority, { allowEmpty: true }) || c.authority,
              summary: sanitizeGeorgianText(c.summary, { allowEmpty: true }) || c.summary,
            })),
          interpretationComparison: sanitizeKaField(structuredLesson.interpretationComparison),
          comprehensionQuestion: sanitizeKaField(structuredLesson.comprehensionQuestion),
        }
      : structuredLesson;

  const finalTeacherEval =
    teacherEvaluation && isKa
      ? {
          ...teacherEvaluation,
          whatWasCorrect: sanitizeKaField(teacherEvaluation.whatWasCorrect),
          whatWasIncomplete: sanitizeKaField(teacherEvaluation.whatWasIncomplete),
          hint: sanitizeKaField(teacherEvaluation.hint),
          fullAnswer: sanitizeKaField(teacherEvaluation.fullAnswer),
          followUpQuestion: sanitizeKaField(teacherEvaluation.followUpQuestion),
        }
      : teacherEvaluation;

  const offlineReferenceCount = params.retrievedSources.filter(
    (s) => s.retrievalOrigin === 'offline_reference',
  ).length;

  return {
    answer: finalAnswerProse || NO_SOURCE_UNCERTAINTY[params.lang],
    mode: activeMode,
    studyLevel: activeLevel,
    verificationStatus: claimCheck.forcedUnresolved && verificationStatus === 'verified' ? 'partial' : verificationStatus,
    confidenceLabel: claimCheck.forcedUnresolved && confidenceLabel === 'high' ? 'medium' : confidenceLabel,
    uncertaintyNote: finalUncertaintyNote,
    clarificationQuestion: finalClarification,
    citations: verifiedCitations,
    opinions: finalOpinions,
    rulingBreakdown: finalRulingBreakdown,
    conflicts: finalConflicts.length > 0 ? finalConflicts : undefined,
    layerSummary: finalLayerSummary,
    teacherEvaluation: finalTeacherEval,
    dailyHalachot: finalDailyHalachot.length > 0 ? finalDailyHalachot : undefined,
    deepStudyLayers: finalDeepStudyLayers.length > 0 ? finalDeepStudyLayers : undefined,
    structuredLesson: finalStructuredLesson,
    practicalOutcome: claimCheck.practicalOutcome,
    unresolvedReason: claimCheck.unresolvedReason,
    caseClassification: caseClassification.domain === 'tevilat_keilim' ? caseClassification : undefined,
    claimValidations: claimCheck.claimValidations.length > 0 ? claimCheck.claimValidations : undefined,
    missingFacts: missingFacts.length > 0 ? missingFacts : undefined,
    pendingVerifications: pendingVerifications.length > 0 ? pendingVerifications : undefined,
    followUps: finalFollowUps,
    provider: params.provider,
    model: params.model,
    retrievalMeta: {
      pgvectorCount: params.pgvectorCount,
      sefariaCount: params.sefariaCount,
      offlineReferenceCount,
      totalRetrieved: params.retrievedSources.length,
      droppedUnverifiedRefs,
      droppedProseRefs: droppedProseRefs.length > 0 ? droppedProseRefs : undefined,
    },
  };
}
