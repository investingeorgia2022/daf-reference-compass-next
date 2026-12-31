// @ts-nocheck
// Links Rashi / Tosafot "dibbur hamatchil" openings on a Vilna PDF scan to the
// Gemara/Mishnah words they quote. Pure logic: works on hotspot-like boxes.
//
// How an opening is recognised (Vilna typesetting, every tractate): see extractDibburim —
// punctuation bounds the opening, its own typeface names the commentator. Small reference
// markers (א, 1, 2 …) are skipped.

export type DhCommentator = 'rashi' | 'tosafot';

export interface DhHotspotLike {
  id: string;
  word: string;
  section: string;
  rowId: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  inkTopPct?: number;
  inkHeightPct?: number;
  isSmallMarker?: boolean;
  /** Printed glyph height (pt) of the PDF run this word came from. */
  glyphH?: number;
  /** A "." or ":" is printed right after the word. */
  stopAfter?: '.' | ':';
  /** PDF font resource of the printed run. */
  font?: string;
  /** A separate geresh / gershayim printed right after the word (ר' / ק"ש). */
  quoteAfter?: '"' | "'";
}

export interface DhLink {
  key: string;
  commentator: DhCommentator;
  /** Hotspot ids of the opening words inside Rashi/Tosafot. */
  dhIds: string[];
  /** Hotspot ids of the quoted words in the main text. */
  mainIds: string[];
  /** True when the opening begins with הכי גרסינן or ה"ג (highlighted in purple). */
  hachiGarsinan?: boolean;
}

/** Per-hotspot interactive role. A shared main-text word carries both sides. */
export interface DhHotspotRole {
  rashi?: string; // link key
  tosafot?: string;
  /** Word quoted by both: right half Rashi (green), left half Tosafot (bordeaux). */
  splitWord?: boolean;
  /** True when either linked commentary opening is הכי גרסינן / ה"ג (purple). */
  hachiGarsinan?: boolean;
  rashiHachi?: boolean;
  tosafotHachi?: boolean;
  /** Unclaimed duplicate occurrence remaining in the Gemara text (carrot/orange). */
  duplicateGemara?: boolean;
}

const NIKUD = /[\u0591-\u05C7]/g;
const ABBREV_MARK = /["'\u05F3\u05F4\u201C\u201D\u2019]/;
const PREFIXES = ['ו', 'ש', 'ב', 'כ', 'ל', 'מ', 'ה', 'ד'];

export function normalizeHebrewWord(raw: string): string {
  return String(raw || '')
    .replace(NIKUD, '')
    .replace(/[^\u05D0-\u05EA"'\u05F3\u05F4]/g, '')
    .replace(/^["'\u05F3\u05F4]+|["'\u05F3\u05F4]+$/g, '');
}

const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const plain = (w: string) => w.replace(/["'\u05F3\u05F4]/g, '').replace(/[ךםןףץ]/g, (c) => FINALS[c]);
const plainWord = (w: string) => plain(normalizeHebrewWord(w));

/** Filler words that end a quotation ("etc.") and are not looked up in the Gemara. */
const ETC = new Set(['וכו', 'וגו', 'כו', 'וגומר', 'וכולי']);
/** Section headings inside the commentary that are never quoted text. */
const HEADINGS = new Set(['גמ', 'מתני', 'גמרא', 'משנה']);
/** Generic commentary meta-terms excluded when scoring contextual overlap against Gemara. */
const META_BODY_WORDS = new Set([
  'פירוש', 'כלומר', 'היינו', 'גרסינן', 'והיינו', 'דכתיב', 'שנאמר',
  'בגמרא', 'מתני', 'מתניתין', 'גמרא', 'וכו', 'וגו', 'כו', 'את',
  'של', 'על', 'אל', 'מן', 'אם', 'כי', 'או', 'לא', 'כל', 'זה', 'זאת',
  'מה', 'מי', 'הכי', 'הא', 'הני',
]);

export function isAbbreviation(word: string): boolean {
  const w = normalizeHebrewWord(word);
  return ABBREV_MARK.test(w.slice(0, -1)) && plain(w).length >= 2;
}

function stripPrefixes(w: string): string[] {
  const out = [w];
  let cur = w;
  for (let i = 0; i < 2 && cur.length > 3 && PREFIXES.includes(cur[0]); i++) {
    cur = cur.slice(1);
    out.push(cur);
  }
  return out;
}

/** A word cut short with a geresh: ר' (רבי), דר' (דרבי), כלומ' (כלומר). */
function isTruncated(raw: string): boolean {
  const s = String(raw || '').replace(NIKUD, '').replace(/[.:,;]+$/, '').trim();
  return /['\u05F3\u2019]$/.test(s) && !ABBREV_MARK.test(s.slice(0, -1));
}

const isInternalMater = (s: string, idx: number): boolean =>
  idx > 0 && idx < s.length - 1 && (s[idx] === 'י' || s[idx] === 'ו');

/**
 * Matches two words differing only by omitted/added internal י or ו (plene vs. defective
 * spelling / כתיב מלא וחסר, e.g. מיטרא ↔ מטרא, לישנא ↔ לשנא, מוציאין ↔ מוצאין).
 * Restricts skips to one side per consonant gap and requires >= 3 matched characters so
 * distinct words (שיר ≠ שור, דובר ≠ דיבר, יום ≠ ים, אמר ≠ יאמר/אמרו) never collide.
 */
function matchInternalMatres(a: string, b: string): boolean {
  if (a.length < 3 || b.length < 3) return false;
  let i = 0;
  let j = 0;
  let matched = 0;
  let skippedA = false;
  let skippedB = false;
  let gapSide: 'none' | 'a' | 'b' = 'none';

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      matched++;
      gapSide = 'none';
      continue;
    }
    if ((gapSide === 'none' || gapSide === 'a') && isInternalMater(a, i)) {
      gapSide = 'a';
      skippedA = true;
      i++;
      continue;
    }
    if ((gapSide === 'none' || gapSide === 'b') && isInternalMater(b, j)) {
      gapSide = 'b';
      skippedB = true;
      j++;
      continue;
    }
    return false;
  }

  while (i < a.length && isInternalMater(a, i)) {
    skippedA = true;
    i++;
  }
  while (j < b.length && isInternalMater(b, j)) {
    skippedB = true;
    j++;
  }
  const minMatched = skippedA && skippedB ? 4 : 3;
  return i === a.length && j === b.length && matched >= minMatched;
}

/** Unambiguous Talmudic spelling/dialect variants (e.g. אימתי / אמתי ↔ מתי, הוה ↔ הוו). */
const TALMUDIC_VARIANT_CANON = new Map<string, string>([
  ['אימתי', 'מתי'],
  ['אמתי', 'מתי'],
  ['מתי', 'מתי'],
  ['הוה', 'הוה'],
  ['הוו', 'הוה'],
]);

function isTalmudicVariant(a: string, b: string): boolean {
  const ca = TALMUDIC_VARIANT_CANON.get(a);
  return Boolean(ca && ca === TALMUDIC_VARIANT_CANON.get(b));
}

/** Curated Hebrew numeral letters (with geresh, e.g. ד' ↔ ארבע) for DH quotation matching. */
const HEBREW_NUMERAL_WORDS: Record<string, string[]> = {
  א: ['אחד', 'אחת'],
  ב: ['שתים', 'שתימ', 'שנים', 'שנימ', 'שתי', 'שני'],
  ג: ['שלש', 'שלוש', 'שלשה', 'שלושה'],
  ד: ['ארבע', 'ארבעה'],
  ה: ['חמש', 'חמשה', 'חמישה'],
  ו: ['שש', 'ששה', 'שישה'],
  ז: ['שבע', 'שבעה'],
  ח: ['שמנה', 'שמונה'],
  ט: ['תשע', 'תשעה'],
  י: ['עשר', 'עשרה'],
};

function isNumeralMatch(rawA: string, rawB: string): boolean {
  const check = (numRaw: string, wordRaw: string): boolean => {
    if (!isTruncated(numRaw)) return false;
    const pNum = plainWord(numRaw);
    const pWord = plainWord(wordRaw);
    if (!pNum || !pWord) return false;
    const forms = HEBREW_NUMERAL_WORDS[pNum];
    if (forms && forms.includes(pWord)) return true;
    if (pNum.length === 2 && PREFIXES.includes(pNum[0])) {
      const pForms = HEBREW_NUMERAL_WORDS[pNum[1]];
      if (
        pForms &&
        (pForms.includes(pWord) || (pWord.startsWith(pNum[0]) && pForms.includes(pWord.slice(1))))
      ) {
        return true;
      }
    }
    return false;
  };
  return check(rawA, rawB) || check(rawB, rawA);
}

/** Clause-initial proclitic particles that commentaries freely swap when quoting (והאמר ↔ דאמר, וכדאמר ↔ דאמר). */
const CLAUSE_PREFIXES = new Set(['ו', 'ה', 'ד', 'ש', 'כ']);

function stripClausePrefixes(w: string): string {
  let cur = w;
  for (let i = 0; i < 3 && cur.length > 3 && CLAUSE_PREFIXES.has(cur[0]); i++) {
    cur = cur.slice(1);
  }
  return cur;
}

/** Exact single-word comparison without prefix stripping (used for strict duplicate detection). */
function wordsMatchStrict(a: string, b: string): boolean {
  const pa = plainWord(a);
  const pb = plainWord(b);
  if (!pa || !pb) return false;
  if (pa === pb) return true;
  // ר' = רבי, דר' = דרבי: a geresh-shortened word matches the full word it begins.
  if (isTruncated(a) && !isTruncated(b) && !isAbbreviation(b) && pb.length > pa.length && pb.startsWith(pa)) return true;
  if (isTruncated(b) && !isTruncated(a) && !isAbbreviation(a) && pa.length > pb.length && pa.startsWith(pb)) return true;
  // Hebrew plural -ים and Aramaic plural -ין are the same word (טובלים / טובלין).
  const plur = (w: string) => (w.length >= 4 && /י[מנ]$/.test(w) ? w.slice(0, -1) : w);
  if (plur(pa) === plur(pb) && plur(pa) !== pa) return true;
  return pa.length >= 3 && pb.length >= 3 && matchInternalMatres(pa, pb);
}

/** Do two single words match, ignoring nikud, final letters, one-sided prefixes, optional internal י/ו, and curated variants? */
export function wordsMatch(a: string, b: string): boolean {
  const pa = plainWord(a);
  const pb = plainWord(b);
  if (!pa || !pb) return false;
  if (pa === pb) return true;
  // Leading conjunction ו- on one side of a 2+ letter word (והא ↔ הא, ולא ↔ לא, וכי ↔ כי, ורב ↔ רב).
  // Restricted strictly to 'ו' so other prefixes never merge unrelated 2-letter stems (דבר ≠ בר, שבת ≠ בת).
  if (pa.length >= 3 && pb.length >= 2 && pa.length === pb.length + 1 && pa[0] === 'ו' && pa.slice(1) === pb) return true;
  if (pb.length >= 3 && pa.length >= 2 && pb.length === pa.length + 1 && pb[0] === 'ו' && pb.slice(1) === pa) return true;
  // High-frequency 2-letter function words may carry ד-/ש-/ב- on one side (דלא ↔ לא, שלא ↔ לא, דכי ↔ כי)
  // without ever collapsing distinct lexical stems (דבר ≠ בר, שבת ≠ בת).
  const isFuncProclitic = (longer: string, shorter: string): boolean =>
    shorter.length === 2 &&
    longer.length === 3 &&
    (longer[0] === 'ד' || longer[0] === 'ש' || longer[0] === 'ב') &&
    longer.slice(1) === shorter &&
    (shorter === 'לא' || shorter === 'כי' || shorter === 'על' || shorter === 'אל' ||
      shorter === 'אם' || shorter === 'כל' || shorter === 'מי' || shorter === 'מה' ||
      shorter === 'בו' || shorter === 'לו' || shorter === 'בה' || shorter === 'לה' ||
      shorter === 'הא' || shorter === 'עד' || shorter === 'או' || shorter === 'זה');
  if (isFuncProclitic(pa, pb) || isFuncProclitic(pb, pa)) return true;
  if (isNumeralMatch(a, b)) return true;
  // ר' = רבי, דר' = דרבי: a geresh-shortened word matches the full word it begins.
  if (isTruncated(a) && !isTruncated(b) && !isAbbreviation(b) && pb.length > pa.length && pb.startsWith(pa)) return true;
  if (isTruncated(b) && !isTruncated(a) && !isAbbreviation(a) && pa.length > pb.length && pa.startsWith(pb)) return true;
  // Hebrew plural -ים and Aramaic plural -ין are the same word (טובלים / טובלין).
  const plur = (w: string) => (w.length >= 4 && /י[מנ]$/.test(w) ? w.slice(0, -1) : w);
  if (plur(pa) === plur(pb) && plur(pa) !== pa) return true;
  if (isTalmudicVariant(pa, pb)) return true;
  if (pa.length >= 4 && pb.length >= 4 && pa[0] === pb[0] && PREFIXES.includes(pa[0]) && isTalmudicVariant(pa.slice(1), pb.slice(1))) {
    return true;
  }
  // One-sided prefix stripping only: preserves proclitic drops/additions (ומאימתי ↔ מאימתי,
  // למיטרא ↔ מטרא, הראשון ↔ ראשון) while preventing cross-prefix verbal collisions (מזכיר ≠ להזכיר).
  const va = stripPrefixes(pa);
  const vb = stripPrefixes(pb);
  const stemMatches = (stem: string, full: string): boolean => {
    if (stem.length < 3 || full.length < 3) return false;
    if (stem === full) return true;
    if (plur(stem) === plur(full) && plur(stem) !== stem) return true;
    if (isTalmudicVariant(stem, full)) return true;
    return matchInternalMatres(stem, full);
  };
  if (va.some((x) => stemMatches(x, pb))) return true;
  if (vb.some((y) => stemMatches(y, pa))) return true;
  // Clause-initial proclitic swap (ו/ה/ד/ש/כ only, never ב/ל/מ): matches והאמר ↔ דאמר, וכדאמר ↔ דאמר,
  // דכתיב ↔ וכתיב while keeping verbal/prepositional prefixes distinct (מזכיר ≠ להזכיר).
  const ca = stripClausePrefixes(pa);
  const cb = stripClausePrefixes(pb);
  if ((ca !== pa || cb !== pb) && ca.length >= 3 && cb.length >= 3 && stemMatches(ca, cb)) return true;
  // Coordinated conjunctive preposition omission ("ביודעה ומכירה" ↔ "ביודעה ובמכירה"):
  // both begin with ו-, and one carries a single repeated preposition before a >=4-letter stem.
  if (pa.length >= 5 && pb.length >= 5 && pa[0] === 'ו' && pb[0] === 'ו') {
    const ra = pa.slice(1);
    const rb = pb.slice(1);
    if (rb.length >= 5 && PREFIXES.includes(rb[0]) && stemMatches(ra, rb.slice(1))) return true;
    if (ra.length >= 5 && PREFIXES.includes(ra[0]) && stemMatches(rb, ra.slice(1))) return true;
  }
  return false;
}

/** Collapses letters the scans' OCR confuses (ש/ס, א/ל, ב/כ, ה/ח/ת, ד/ר/ו, י/ז/נ, מ/ם, ע/צ). */
export function toOCRSkeleton(word: string): string {
  return plain(String(word || ''))
    .replace(/[^א-ת]/g, '')
    .replace(/[שס]/g, 'S')
    .replace(/[אל]/g, 'A')
    .replace(/[בכ]/g, 'B')
    .replace(/[החת]/g, 'H')
    .replace(/[דרו]/g, 'D')
    .replace(/[יזנ]/g, 'V')
    .replace(/[מ]/g, 'M')
    .replace(/[עצ]/g, 'E');
}

/** Equal skeletons (≥3 letters) match; long words (≥5) tolerate one differing letter. */
export function isSkeletonMatch(a: string, b: string): boolean {
  if (a.length < 3 || b.length < 3) return false;
  // No letter may differ: a one-letter tolerance confused distinct words (ודומו ↔ ואומר).
  return a === b;
}

/**
 * Tries to match one DH token at main[pos]. Returns how many main words it
 * consumed (0 = no match). Abbreviations (ראשי תיבות) like אע"פ / ק"ש consume one
 * full main word per initial letter.
 */
export function matchTokenAt(token: string, main: string[], pos: number): number {
  if (pos >= main.length) return 0;
  if (wordsMatch(token, main[pos])) return 1;
  return abbreviationSpan(token, main, pos);
}

/**
 * Closed canonical expansions for high-frequency fixed Talmudic acronyms so a 2-letter acronym
 * like ת"ר (תנו רבנן) can never falsely expand onto unrelated phrases sharing its initials
 * (e.g. Taanit 6a Rashi "תלמיה רוה." matching Gemara "ת"ר").
 */
const CANONICAL_ABBREV_EXPANSIONS: Record<string, string[][]> = {
  תר: [['תנו', 'רבנן']],
  תש: [['תא', 'שמע']],
  תל: [['תלמוד', 'לומר']],
  אל: [['אמר', 'ליה'], ['אמר', 'לו'], ['אמרי', 'לה'], ['אמר', 'לה'], ['אמר', 'להו'], ['אמרו', 'לו'], ['אמרו', 'לה']],
  מט: [['מאי', 'טעמא']],
  ממ: [['מכל', 'מקום']],
  קמל: [['קא', 'משמע', 'לן']],
  שמ: [['שמע', 'מינה']],
  הנ: [['הכי', 'נמי']],
  המ: [['הני', 'מילי']],
  הה: [['הוא', 'הדין']],
  אה: [['אי', 'הכי']],
  בש: [['בית', 'שמאי']],
  בה: [['בית', 'הלל']],
  יא: [['יש', 'אומרים']],
  סד: [['סלקא', 'דעתך']],
  סל: [['סבירא', 'ליה'], ['סבירא', 'להו']],
  דא: [['דבר', 'אחר'], ['דאמר', 'אביי']],
};

/**
 * How many full words at words[pos…] an abbreviation stands for (0 = none). The abbreviation's
 * letters are split into consecutive pieces, each beginning one of the words: אע"פ = אף על פי,
 * ק"ש = קריאת שמע, אדר"מ = אדר' מאיר (piece "אדר" begins the shortened אדר').
 */
export function abbreviationSpan(abbr: string, words: string[], pos: number): number {
  const norm = normalizeHebrewWord(abbr);
  if (!isAbbreviation(norm)) return 0;
  const full = plain(norm);
  // An attached prefix (ואע"פ) may stand outside the expanded words.
  const options = PREFIXES.includes(full[0]) && full.length > 2 ? [full, full.slice(1)] : [full];

  // If this is a fixed canonical Talmudic acronym, only allow its real canonical expansion(s).
  for (const letters of options) {
    const canonical = CANONICAL_ABBREV_EXPANSIONS[letters];
    if (canonical) {
      for (const exp of canonical) {
        if (
          pos + exp.length <= words.length &&
          exp.every((ew, idx) => wordsMatch(ew, words[pos + idx]))
        ) {
          return exp.length;
        }
      }
      return 0;
    }
  }

  // Pieces begin the words themselves; prefixes are written inside the abbreviation (וק"ש).
  const variants = (w: string) => {
    const p = plainWord(w);
    return p ? [p] : [];
  };
  const fits = (letters: string, start: number, n: number): boolean => {
    const split = (idx: number, j: number): boolean => {
      if (j === n) return idx === letters.length;
      const remainingWords = n - j - 1;
      for (let len = 1; idx + len + remainingWords <= letters.length; len++) {
        const piece = letters.slice(idx, idx + len);
        if (variants(words[start + j]).some((v) => v.startsWith(piece)) && split(idx + len, j + 1)) return true;
      }
      return false;
    };
    return split(0, 0);
  };
  for (const letters of options) {
    for (let n = 2; n <= letters.length && pos + n <= words.length; n++) {
      if (fits(letters, pos, n)) return n;
    }
  }
  return 0;
}

/**
 * Aligns a quotation with the main text starting at main[pos]. Abbreviations may appear on either
 * side (Rashi אדר' מאיר ↔ Gemara אדר"מ). Returns the index after the last main word, or -1.
 */
function alignAt(
  tokens: string[],
  main: string[],
  pos: number,
  strict = false,
  allowAbbrev = true
): number {
  let i = 0;
  let p = pos;
  const matchWord = strict ? wordsMatchStrict : wordsMatch;
  while (i < tokens.length) {
    if (p >= main.length) return -1;
    if (matchWord(tokens[i], main[p])) { i++; p++; continue; }
    if (allowAbbrev) {
      const mainUsed = abbreviationSpan(tokens[i], main, p);
      if (mainUsed) { i++; p += mainUsed; continue; }
      const tokUsed = abbreviationSpan(main[p], tokens, i);
      if (tokUsed) { i += tokUsed; p++; continue; }
    }
    return -1;
  }
  return p;
}

/**
 * Aligns a >=3-token DH starting at main[pos] when both the first and last tokens match
 * verbatim (including abbreviations) and exactly one interior token differs 1-for-1
 * (e.g. "עד שיצא ניסן" ↔ "עד שיעבור ניסן").
 */
function alignFramedSingleMismatch(
  tokens: string[],
  main: string[],
  pos: number,
  maxEnd: number
): number {
  if (tokens.length < 3 || pos > maxEnd) return -1;
  let i = 0;
  let p = pos;
  let hasStrongAnchor = false;
  const markAnchor = (tok: string, mainTok: string) => {
    if (plainWord(tok).length >= 3 || plainWord(mainTok).length >= 3) hasStrongAnchor = true;
  };

  const stepExact = (): boolean => {
    if (p > maxEnd) return false;
    if (wordsMatch(tokens[i], main[p])) {
      markAnchor(tokens[i], main[p]);
      i++;
      p++;
      return true;
    }
    const mUsed = abbreviationSpan(tokens[i], main, p);
    if (mUsed > 0 && p + mUsed - 1 <= maxEnd) {
      hasStrongAnchor = true;
      i++;
      p += mUsed;
      return true;
    }
    const tUsed = abbreviationSpan(main[p], tokens, i);
    if (tUsed > 0 && i + tUsed <= tokens.length) {
      hasStrongAnchor = true;
      i += tUsed;
      p++;
      return true;
    }
    return false;
  };

  if (!stepExact()) return -1;

  let mismatches = 0;
  while (i < tokens.length) {
    if (p > maxEnd) return -1;
    if (stepExact()) continue;
    // Both first and last tokens must match verbatim; only one interior token may differ 1-for-1.
    if (i < tokens.length - 1 && mismatches === 0) {
      mismatches = 1;
      i++;
      p++;
      continue;
    }
    return -1;
  }

  return mismatches === 1 && hasStrongAnchor ? p : -1;
}

interface Token<T> { text: string; hs: T[]; endsClause?: boolean }

/** A printed reference marker of any kind: (א) א) [א] 1 ⊙ * … — never quoted text. */
const MARKER_ONLY = /^[\(\[]?(?:[\u05D0-\u05EA]{1,2}|\d{1,3}|[⊙◉◎⊛●○*•°†])[\)\]][.:]?$|^[\(\[](?:[\u05D0-\u05EA]{1,2}|\d{1,3})[.:]?$|^\d{1,3}[.:]?$|^[⊙◉◎⊛●○*•°†]$/;
export function isInlineMarker(raw: string): boolean {
  return MARKER_ONLY.test(String(raw || '').replace(NIKUD, '').replace(/[\u200e\u200f\u202a-\u202e\s]/g, ''));
}
/** Removes a marker glued to a word (ב)איזהו → איזהו, איזהו1 → איזהו). */
export function stripGluedMarker(raw: string): string {
  return String(raw || '')
    .replace(/^[\(\[]?(?:[\u05D0-\u05EA]{1,2}|\d{1,3}|[⊙◉◎⊛●○*•°†])[\)\]]/, '')
    .replace(/^\d{1,3}|\d{1,3}$/g, '')
    .replace(/[\(\[](?:[\u05D0-\u05EA]{1,2}|\d{1,3})[\)\]]$/, '');
}

/**
 * Joins words the scan printed apart around a separate quote mark: ק + " + ש → ק"ש, ר + ' → ר'.
 * Hotspots must be in reading order.
 */
function toTokens<T extends DhHotspotLike>(all: T[]): Token<T>[] {
  // Markers anywhere inside a quotation are transparent.
  const hs = all.filter((h) => !h.isSmallMarker && !isInlineMarker(h.word) && plainWord(stripGluedMarker(h.word)));
  const out: Token<T>[] = [];
  for (let i = 0; i < hs.length; i++) {
    const h = hs[i];
    const next = hs[i + 1];
    if (h.quoteAfter === '"' && next && next.rowId === h.rowId && plainWord(next.word).length <= 2) {
      const endsClause =
        next.stopAfter === '.' ||
        next.stopAfter === ':' ||
        /[.:]\s*$/.test(String(next.word || '').trim());
      out.push({ text: `${normalizeHebrewWord(h.word)}"${normalizeHebrewWord(next.word)}`, hs: [h, next], endsClause });
      i++;
      continue;
    }
    const w = stripGluedMarker(h.word);
    const endsClause =
      h.stopAfter === '.' ||
      h.stopAfter === ':' ||
      /[.:]\s*$/.test(String(h.word || '').trim());
    out.push({ text: h.quoteAfter ? `${normalizeHebrewWord(w)}'` : w, hs: [h], endsClause });
  }
  return out;
}

/** Orders hotspots of one section in reading order (rows top→bottom by baseline, words right→left). */
export function readingOrder<
  T extends Pick<DhHotspotLike, 'topPct' | 'heightPct' | 'leftPct' | 'widthPct' | 'inkTopPct' | 'inkHeightPct'>,
>(hotspots: T[]): T[] {
  if (hotspots.length <= 1) return [...hotspots];
  const inkHeight = (h: T) => h.inkHeightPct ?? h.heightPct;
  const baseline = (h: T) => (h.inkTopPct ?? h.topPct) + inkHeight(h);
  const byBaseline = [...hotspots].sort((a, b) => baseline(a) - baseline(b));
  const rows: Array<{ baseline: number; avgH: number; items: T[] }> = [];
  for (const h of byBaseline) {
    const b = baseline(h);
    const ht = inkHeight(h);
    const cur = rows[rows.length - 1];
    if (cur) {
      const tol = Math.min(Math.max(cur.avgH, ht), Math.min(cur.avgH, ht) * 1.4) * 0.5;
      if (Math.abs(b - cur.baseline) <= tol) {
        const n = cur.items.length;
        cur.baseline = (cur.baseline * n + b) / (n + 1);
        cur.avgH = (cur.avgH * n + ht) / (n + 1);
        cur.items.push(h);
        continue;
      }
    }
    rows.push({ baseline: b, avgH: ht, items: [h] });
  }
  return rows.flatMap((r) =>
    r.items.sort((a, b) => b.leftPct + b.widthPct - (a.leftPct + a.widthPct))
  );
}

/**
 * Groups targets by printed baseline rows and, when jumping from main text to a multi-line
 * wrapped commentary opening, returns the wrapped second-line words so zoomed focus lands
 * directly on the continuation line rather than straddling both margins.
 */
export function pickDhFocusTargets<
  T extends Pick<DhHotspotLike, 'topPct' | 'heightPct' | 'leftPct' | 'widthPct' | 'inkTopPct' | 'inkHeightPct'>,
>(targets: T[], fromMain: boolean): T[] {
  if (!fromMain || targets.length <= 1) return targets;
  const inkHeight = (h: T) => h.inkHeightPct ?? h.heightPct;
  const baseline = (h: T) => (h.inkTopPct ?? h.topPct) + inkHeight(h);
  const byBaseline = [...targets].sort((a, b) => baseline(a) - baseline(b));
  const lines: Array<{ baseline: number; avgH: number; items: T[] }> = [];
  for (const h of byBaseline) {
    const b = baseline(h);
    const ht = inkHeight(h);
    const cur = lines[lines.length - 1];
    if (cur) {
      const tol = Math.min(Math.max(cur.avgH, ht), Math.min(cur.avgH, ht) * 1.4) * 0.5;
      if (Math.abs(b - cur.baseline) <= tol) {
        const n = cur.items.length;
        cur.baseline = (cur.baseline * n + b) / (n + 1);
        cur.avgH = (cur.avgH * n + ht) / (n + 1);
        cur.items.push(h);
        continue;
      }
    }
    lines.push({ baseline: b, avgH: ht, items: [h] });
  }
  if (lines.length < 2) return targets;
  return lines[1].items.sort((a, b) => b.leftPct + b.widthPct - (a.leftPct + a.widthPct));
}

/** Most common glyph height among the given words, weighted by letters. */
function modeHeight(words: DhHotspotLike[]): number {
  const count = new Map<number, number>();
  for (const h of words) {
    if (!h.glyphH) continue;
    const k = Math.round(h.glyphH * 10);
    count.set(k, (count.get(k) || 0) + Math.max(1, plainWord(h.word).length));
  }
  let best = 0;
  let bestN = 0;
  for (const [k, n] of count) if (n > bestN) { best = k; bestN = n; }
  return best / 10;
}


interface Piece<T> { commentator: DhCommentator; words: T[]; bodyWords?: string[] }

/** Longest opening (in words); a run cut at a line end continues on the commentator's next line. */
export const MAX_DH_WORDS = 15;

/** Extended cap specifically for הכי גרסינן / ה"ג textual emendation openings. */
export const MAX_HG_DH_WORDS = 30;

const HG_LEAD_IN_WORDS = new Set([
  'נראה',
  'לרבי',
  'לרשי',
  'לרי',
  'נל',
  'ונל',
  'אומר',
  'ואומר',
  'רבינו',
  'פרשי',
  'פי',
  'ומיהו',
  'לכן',
  'אלא',
  'אבל',
  'דנראה',
  'כנראה',
  'דלפי',
]);

function hachiGarsinanPrefixLenAt(
  tokens: Array<{ text: string; hasQuote: boolean }>,
  start: number
): number {
  if (start >= tokens.length) return 0;
  const p0 = plainWord(tokens[start].text);
  const p1 = start + 1 < tokens.length ? plainWord(tokens[start + 1].text) : '';
  const garsinanNorm = plainWord('גרסינן');
  if ((p0 === 'הכי' || p0 === 'דהכי') && p1 === garsinanNorm) return start + 2;
  if (
    (p0 === 'הג' || p0 === 'דהג') &&
    (tokens[start].hasQuote || tokens.length - start >= 3)
  ) {
    return start + 1;
  }
  if (
    (p0 === 'ה' || p0 === 'דה') &&
    p1 === 'ג' &&
    (tokens[start].hasQuote || tokens[start + 1].hasQuote)
  ) {
    return start + 2;
  }
  return 0;
}

function findHachiGarsinanPrefixLen(
  tokens: Array<{ text: string; hasQuote: boolean }>
): number {
  const direct = hachiGarsinanPrefixLenAt(tokens, 0);
  if (direct > 0) return direct;
  const maxLead = Math.min(4, tokens.length - 2);
  for (let start = 1; start <= maxLead; start++) {
    const leadWord = plainWord(tokens[start - 1].text);
    if (!HG_LEAD_IN_WORDS.has(leadWord)) break;
    const hit = hachiGarsinanPrefixLenAt(tokens, start);
    if (hit > 0) return hit;
  }
  return 0;
}

function startsWithHachiGarsinan<T extends Pick<DhHotspotLike, 'word' | 'quoteAfter'>>(words: T[]): boolean {
  if (words.length === 0) return false;
  const norm = words.map((w) => ({
    text: w.word,
    hasQuote: /["'״׳]/.test(String(w.word || '')) || Boolean(w.quoteAfter),
  }));
  return findHachiGarsinanPrefixLen(norm) > 0;
}

const endsWith = (w: string, ch: string) => String(w || '').trim().endsWith(ch);

/**
 * Finds every opening. Vilna typesetting rules:
 * - An entry starts at the commentator's first word or right after its previous entry's ":";
 *   its opening ends at the first "." (or וכו׳ / MAX_DH_WORDS; MAX_HG_DH_WORDS for הכי גרסינן / ה"ג).
 * - The commentator of every word was decided upstream from the scan's text streams and
 *   typefaces (vilnaCommentaryStreams), never from where on the page it sits.
 */
function extractDibburimInternal<T extends DhHotspotLike>(hotspots: T[], includeBody: boolean): Piece<T>[] {
  const raw: Array<Piece<T>> = [];
  for (const sec of ['rashi', 'tosafot'] as const) {
    // Punctuation alone bounds an opening.
    const words = readingOrder(
      hotspots.filter((h) => (h.isSmallMarker || plainWord(h.word)) && h.section === sec)
    );
    let open = true;
    let cur: Piece<T> | null = null;
    let lastClosed: Piece<T> | null = null;
    // An opening is only real once its closing "." (or וכו׳) is printed.
    const drop = () => {
      if (cur) {
        if (lastClosed === cur) lastClosed = null;
        raw.splice(raw.indexOf(cur), 1);
      }
      cur = null;
    };
    for (const w of words) {
      const colonMark = w.stopAfter === ':' || endsWith(w.word, ':');
      if (w.isSmallMarker || isInlineMarker(w.word)) {
        // A marker before ":" still closes the entry; the next word opens a new one.
        if (colonMark) { drop(); lastClosed = null; open = true; }
        continue;
      }
      const p = plainWord(w.word);
      const colon = colonMark;
      const dot =
        w.stopAfter === '.' ||
        endsWith(w.word, '.') ||
        /\.\s*['"״׳]$/.test(String(w.word || '').trim());
      if (open && !HEADINGS.has(p)) {
        if (!cur) {
          cur = includeBody ? { commentator: sec, words: [], bodyWords: [] } : { commentator: sec, words: [] };
          raw.push(cur);
        }
        cur.words.push(w);
        const wordLimit = startsWithHachiGarsinan(cur.words) ? MAX_HG_DH_WORDS : MAX_DH_WORDS;
        // Strictly require a printed period "." to close a dibbur hamatchil (never bare וגו'/וכו').
        if (dot) {
          open = false;
          lastClosed = cur;
          cur = null;
        } else if (cur.words.length >= wordLimit) {
          drop();
          open = false;
        }
      } else if (includeBody && !open && lastClosed && !colon) {
        const bw = plainWord(stripGluedMarker(w.word));
        if (bw.length >= 2 && !HEADINGS.has(bw) && !META_BODY_WORDS.has(bw)) {
          lastClosed.bodyWords!.push(w.word);
        }
      }
      if (colon) {
        if (includeBody && !open && lastClosed) {
          const bw = plainWord(stripGluedMarker(w.word));
          if (bw.length >= 2 && !HEADINGS.has(bw) && !META_BODY_WORDS.has(bw)) {
            lastClosed.bodyWords!.push(w.word);
          }
        }
        drop();
        lastClosed = null;
        open = true;
      }
    }
    drop();
  }

  return raw;
}

export function extractDibburim<T extends DhHotspotLike>(hotspots: T[]): Piece<T>[] {
  return extractDibburimInternal(hotspots, false);
}

function free(a: number, b: number, set: Set<number>): boolean {
  for (let i = a; i <= b; i++) if (set.has(i)) return false;
  return true;
}

function findAllInMain(
  tokens: string[],
  main: string[],
  claimed: Set<number>,
  enforceFree = true,
  strict = false
): Array<{ start: number; end: number }> {
  if (tokens.length === 0) return [];
  const collect = (allowAbbrev: boolean) => {
    const out: Array<{ start: number; end: number }> = [];
    for (let s = 0; s < main.length; s++) {
      if (enforceFree && claimed.has(s)) continue;
      const p = alignAt(tokens, main, s, strict, allowAbbrev);
      if (p > s && (!enforceFree || free(s, p - 1, claimed))) {
        out.push({ start: s, end: p - 1 });
        s = p - 1;
      }
    }
    return out;
  };
  // Always prefer verbatim word-for-word matches over abbreviation expansions so an acronym
  // in the Gemara can never steal a quotation or create false duplicates when the exact words exist.
  const verbatim = collect(false);
  if (verbatim.length > 0) return verbatim;
  return collect(true);
}

function findFramedSingleMismatchInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number }> {
  if (tokens.length < 3 || main.length === 0) return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];
  const out: Array<{ start: number; end: number }> = [];
  for (let s = lo; s <= hi; s++) {
    if (claimed.has(s)) continue;
    const p = alignFramedSingleMismatch(tokens, main, s, hi);
    if (p > s && free(s, p - 1, claimed)) {
      out.push({ start: s, end: p - 1 });
      s = p - 1;
    }
  }
  return out;
}

/**
 * Context-only word equivalence for chronological Pass 1.5 matching inside prev..next brackets:
 * 1) Strict wordsMatch
 * 2) Aramaic/Hebrew verb plural -י / -ו suffix inflection on >=4-letter stems (מיפטר ↔ מיפטרי)
 * 3) Scan-dropped initial נ on >=2-letter tails (נאה ↔ אה, נקרי ↔ קרי, נטיעות ↔ טיעות)
 */
function wordsMatchRelaxedInContext(
  a: string,
  b: string
): { match: boolean; strict: boolean } {
  if (wordsMatch(a, b)) return { match: true, strict: true };
  const pa = plainWord(a);
  const pb = plainWord(b);
  if (!pa || !pb) return { match: false, strict: false };
  const trimPluralVowel = (w: string) =>
    w.length >= 5 && (w.endsWith('י') || w.endsWith('ו') || w.endsWith('א')) ? w.slice(0, -1) : w;
  const ta = trimPluralVowel(pa);
  const tb = trimPluralVowel(pb);
  if ((ta !== pa || tb !== pb) && ta.length >= 4 && tb.length >= 4 && wordsMatch(ta, tb)) {
    return { match: true, strict: false };
  }
  if (pa.length >= 3 && pa[0] === 'נ' && wordsMatchStrict(pa.slice(1), pb)) {
    return { match: true, strict: false };
  }
  if (pb.length >= 3 && pb[0] === 'נ' && wordsMatchStrict(pa, pb.slice(1))) {
    return { match: true, strict: false };
  }
  return { match: false, strict: false };
}

/**
 * Finds a consecutive match inside [winLo, winHi] allowing verb sg/pl inflections or scan-dropped
 * initial נ, requiring at least one strict verbatim anchor word so unrelated words never collide.
 */
function findInflectedOrLostNunInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number }> {
  if (tokens.length < 2 || main.length === 0) return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];
  const out: Array<{ start: number; end: number }> = [];
  for (let s = lo; s + tokens.length - 1 <= hi; s++) {
    if (!free(s, s + tokens.length - 1, claimed)) continue;
    let ok = true;
    let strictAnchors = 0;
    for (let i = 0; i < tokens.length; i++) {
      const m = wordsMatchRelaxedInContext(tokens[i], main[s + i]);
      if (!m.match) {
        ok = false;
        break;
      }
      if (m.strict) strictAnchors++;
    }
    if (ok && strictAnchors >= 1) {
      out.push({ start: s, end: s + tokens.length - 1 });
      s += tokens.length - 1;
    }
  }
  return out;
}

/**
 * Short explanatory gloss particles inserted inside a DH quotation (e.g. "נחת הוא לגדודיה").
 * Skipped only as an interior word strictly inside a chronological prev..next bracket.
 */
const DH_GLOSS_PARTICLES = new Set(['הוא', 'היא', 'הם', 'הן', 'זה', 'זאת', 'את', 'הוי']);

const LONG_ROOT_SUFFIXES = [
  'יהמ', 'יהנ', 'יכמ', 'יכנ', 'ינו',
  'יה', 'ות', 'ימ', 'ינ', 'המ', 'הנ', 'יו', 'יכ',
  'ה', 'י', 'ו', 'מ', 'נ',
];

/**
 * Extracts normalized consonant stems of length >= 4 by stripping optional proclitic prefixes
 * and nominal/possessive suffixes (e.g. "לגדודיה" -> "גדוד", "גדודה" -> "גדוד").
 */
function extractLongCoreRoots(raw: string): string[] {
  const p = plainWord(raw);
  if (p.length < 4) return [];
  const afterPrefixes = [p];
  let stripped = p;
  for (let k = 0; k < 2 && stripped.length >= 5 && PREFIXES.includes(stripped[0]); k++) {
    stripped = stripped.slice(1);
    afterPrefixes.push(stripped);
  }
  const roots = new Set<string>();
  const minPrefixStrippedLen = stripped.length;
  for (const cand of afterPrefixes) {
    if (cand.length >= 4) roots.add(cand);
    for (const suf of LONG_ROOT_SUFFIXES) {
      // Measure remaining root after both prefix and suffix removal so a prefix letter
      // (e.g. ל in לשירן / לשירה -> שיר) can never pad a 3-letter stem to length 4.
      if (cand.endsWith(suf) && cand.length - suf.length >= 4 && minPrefixStrippedLen - suf.length >= 4) {
        roots.add(cand.slice(0, -suf.length));
      }
    }
  }
  return Array.from(roots);
}

function wordsMatchRootAffixInContext(a: string, b: string): boolean {
  if (wordsMatch(a, b)) return true;
  const ra = extractLongCoreRoots(a);
  const rb = extractLongCoreRoots(b);
  if (ra.length === 0 || rb.length === 0) return false;
  return ra.some((sa) => rb.some((sb) => wordsMatchStrict(sa, sb)));
}

const BRACKETED_ORTHO_PAIRS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['משיר', new Set(['מסיר'])],
  ['מסיר', new Set(['משיר'])],
]);

function isBracketedOrthoVariant(a: string, b: string): boolean {
  const candidates = (raw: string): string[] => {
    const p = plainWord(raw);
    if (!p) return [];
    const out = [p];
    if (p.length >= 5 && (p[0] === 'ש' || p[0] === 'ו' || p[0] === 'ה')) {
      out.push(p.slice(1));
    }
    return out;
  };
  const ca = candidates(a);
  const cb = candidates(b);
  for (const xa of ca) {
    const peers = BRACKETED_ORTHO_PAIRS.get(xa);
    if (!peers) continue;
    for (const xb of cb) {
      if (peers.has(xb)) return true;
    }
  }
  return false;
}

/**
 * Matches a DH paraphrase inside [winLo, winHi] when:
 * - Rashi inserts at most one interior explanatory gloss particle (DH_GLOSS_PARTICLES),
 * - Gemara contains at most one interior direct-object particle "את" omitted by Rashi,
 * - and/or prefix+suffix inflections change on a >=4-letter root (e.g. "ולהכניס פירותיהן"
 *   <-> "ולהכניס את פירותיהן", "שמעלה סקאים" <-> "ומעלה את הסקאין", "נחת הוא לגדודיה."
 *   <-> "נחת גדודה", "משיר פירותיהן" / "מסיר פירותיהן" <-> "שמשיר את הפירות").
 */
function findGlossParaphraseInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number }> {
  if (tokens.length < 2 || main.length === 0) return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];

  const out: Array<{ start: number; end: number }> = [];
  for (let s = lo; s <= hi; s++) {
    if (claimed.has(s)) continue;
    let i = 0;
    let p = s;
    let strictAnchors = 0;
    let affixMatches = 0;
    let orthoMatches = 0;
    let skippedGloss = 0;
    let skippedMainEt = 0;
    let ok = true;

    while (i < tokens.length) {
      if (p > hi || claimed.has(p)) {
        ok = false;
        break;
      }
      if (wordsMatch(tokens[i], main[p])) {
        strictAnchors++;
        i++;
        p++;
        continue;
      }
      if (i > 0 && p > s && skippedMainEt === 0 && plainWord(main[p]) === 'את') {
        skippedMainEt = 1;
        p++;
        continue;
      }
      if (i > 0 && i < tokens.length - 1 && skippedGloss === 0 && DH_GLOSS_PARTICLES.has(plainWord(tokens[i]))) {
        skippedGloss = 1;
        i++;
        continue;
      }
      if (affixMatches === 0 && wordsMatchRootAffixInContext(tokens[i], main[p])) {
        affixMatches = 1;
        i++;
        p++;
        continue;
      }
      if (orthoMatches === 0 && isBracketedOrthoVariant(tokens[i], main[p])) {
        orthoMatches = 1;
        i++;
        p++;
        continue;
      }
      ok = false;
      break;
    }

    const hasStrongSupport =
      (strictAnchors >= 1 && (skippedGloss === 0 || strictAnchors + affixMatches >= 2)) ||
      (orthoMatches === 1 && affixMatches === 1 && tokens.length >= 2);
    if (ok && p > s && hasStrongSupport && free(s, p - 1, claimed)) {
      out.push({ start: s, end: p - 1 });
      s = p - 1;
    }
  }
  return out;
}

/**
 * Matches a commentary opening strictly inside a chronological prev..next bracket when Rashi:
 *  - prepends 1 contextual topic/subject word before a >=2-word verbatim quotation
 *    (e.g. "גשמים ברביעה ראשונה." ↔ "רביעה ראשונה"), and/or
 *  - inserts 1 clarifying word inside a strongly anchored quotation
 *    (e.g. "אבל ירדו קודם ועצר דצפרא..." ↔ "אבל קודם ועצר דצפרא...",
 *     "הא דאתא מיטרא טובא." ↔ "דאתא טובא").
 * Requires >= 2 matched main words with strong length/anchor evidence so short filler words
 * never trigger false links on any page.
 */
function findTopicLeadOrInsertionInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number }> {
  if (tokens.length < 3 || main.length < 2) return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];

  const matchesWord = (dhTok: string, mainTok: string): boolean =>
    wordsMatchRelaxedInContext(dhTok, mainTok).match;

  const out: Array<{ start: number; end: number }> = [];
  // Try leadSkip = 0 (interior clarifying word only) first, then leadSkip = 1 (prepended subject word).
  for (const leadSkip of [0, 1]) {
    if (tokens.length - leadSkip < 2) continue;
    for (let s = lo; s <= hi; s++) {
      if (claimed.has(s)) continue;
      if (!matchesWord(tokens[leadSkip], main[s])) continue;

      let i = leadSkip + 1;
      let p = s + 1;
      let matched = 1;
      let strongLenCount = plainWord(tokens[leadSkip]).length >= 3 ? 1 : 0;
      let insertedSkips = 0;
      let ok = true;

      while (i < tokens.length) {
        if (p > hi || claimed.has(p)) {
          ok = false;
          break;
        }
        if (matchesWord(tokens[i], main[p])) {
          matched++;
          if (plainWord(tokens[i]).length >= 3) strongLenCount++;
          i++;
          p++;
          continue;
        }
        const mUsed = abbreviationSpan(tokens[i], main, p);
        if (mUsed > 0 && p + mUsed - 1 <= hi && free(p, p + mUsed - 1, claimed)) {
          matched++;
          strongLenCount++;
          i++;
          p += mUsed;
          continue;
        }
        // Allow exactly 1 interpolated clarifying word inside the DH when the next DH word aligns
        // directly at main[p] (not at the final DH word).
        if (
          insertedSkips === 0 &&
          i < tokens.length - 1 &&
          matchesWord(tokens[i + 1], main[p])
        ) {
          insertedSkips = 1;
          i++;
          continue;
        }
        ok = false;
        break;
      }

      const validMatch =
        ok &&
        (leadSkip === 1 || insertedSkips === 1) &&
        matched >= 2 &&
        (leadSkip === 0
          ? strongLenCount >= 2 || matched >= 3
          : insertedSkips === 0
            ? strongLenCount >= 1 && matched >= 2
            : strongLenCount >= 2 && matched >= 2);
      if (validMatch && p > s && free(s, p - 1, claimed)) {
        out.push({ start: s, end: p - 1 });
        s = p - 1;
      }
    }
    if (out.length > 0) return out;
  }
  return out;
}

/**
 * Matches the Aramaic interrogative gloss "הי <anchor...>" against Hebrew
 * "איזו היא <anchor...>" / "איזה הוא <anchor...>" strictly inside a chronological
 * prev..next bracket with at least one strict verbatim anchor word immediately after.
 */
function findAramaicQuestionGlossInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number }> {
  if (tokens.length < 2 || main.length < 3) return [];
  if (plainWord(tokens[0]) !== 'הי') return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];

  const rest = tokens.slice(1);
  const out: Array<{ start: number; end: number }> = [];
  for (let s = lo; s + 2 <= hi; s++) {
    const m0 = plainWord(main[s]);
    const m1 = plainWord(main[s + 1]);
    const isQuestionPair =
      (m0 === 'איזו' && m1 === 'היא') || (m0 === 'איזה' && m1 === 'הוא');
    if (!isQuestionPair) continue;
    const endExcl = alignAt(rest, main, s + 2, false);
    if (endExcl > s + 2 && free(s, endExcl - 1, claimed)) {
      out.push({ start: s, end: endExcl - 1 });
      s = endExcl - 1;
    }
  }
  return out;
}

/**
 * Finds a gapped opening (e.g. "והיה ... צילו נאה") inside [winLo, winHi] where the opening's
 * very first word aligns at s1 and the consecutive remainder aligns shortly after at s2 (up to
 * 18 words ahead). Returns the full Gemara phrase span [s1..th.end] plus the matched anchor positions.
 */
function findGappedLeadInWindow(
  tokens: string[],
  main: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): Array<{ start: number; end: number; anchorPositions: number[] }> {
  if (tokens.length < 3 || main.length === 0) return [];
  const lo = Math.max(0, winLo);
  const hi = Math.min(main.length - 1, winHi);
  if (lo > hi) return [];
  const lead = tokens[0];
  const tail = tokens.slice(1);
  const byTail = new Map<string, { start: number; end: number; anchorPositions: number[]; exactLead: boolean; gap: number }>();
  for (let s1 = lo; s1 <= hi; s1++) {
    if (claimed.has(s1) || !wordsMatch(lead, main[s1])) continue;
    const tailHits = findInflectedOrLostNunInWindow(
      tail,
      main,
      s1 + 1,
      Math.min(hi, s1 + 18),
      claimed
    );
    if (tailHits.length > 0) {
      const th = tailHits[0];
      const tailKey = `${th.start}:${th.end}`;
      const exactLead = plainWord(lead) === plainWord(main[s1]);
      const gap = th.start - s1;
      const prev = byTail.get(tailKey);
      if (!prev || (exactLead && !prev.exactLead) || (exactLead === prev.exactLead && gap < prev.gap)) {
        const anchorPositions = [s1];
        for (let k = th.start; k <= th.end; k++) anchorPositions.push(k);
        byTail.set(tailKey, { start: s1, end: th.end, anchorPositions, exactLead, gap });
      }
    }
  }
  return Array.from(byTail.values()).map(({ start, end, anchorPositions }) => ({ start, end, anchorPositions }));
}

function pickCandidateByContextOrChronology<T>(
  candidates: Array<{ start: number; end: number }>,
  bodyWords: string[],
  mainTokens: Token<T>[],
  cursor: number,
  prevBound: number,
  nextBound: number
): { start: number; end: number } {
  if (candidates.length === 1) return candidates[0];

  // Deduplicate commentary body content tokens so repeated filler doesn't dominate.
  const uniqueBody: string[] = [];
  const seenBody = new Set<string>();
  for (const w of bodyWords) {
    const pw = plainWord(w);
    if (pw.length >= 2 && !seenBody.has(pw)) {
      seenBody.add(pw);
      uniqueBody.push(w);
    }
  }

  const hasValidBracket =
    (prevBound >= 0 || nextBound < mainTokens.length) && prevBound < nextBound;
  // Chronological bracket enforcement: when a DH sits between resolved prevBound and unique
  // nextBound and at least one candidate lies strictly inside that bracket, restrict selection
  // to in-bracket candidates so commentary body mentions of later lines never jump past nextBound.
  const inBracketCandidates = hasValidBracket
    ? candidates.filter(
        (c) =>
          (prevBound < 0 || c.start > prevBound) &&
          (nextBound >= mainTokens.length || c.end < nextBound)
      )
    : [];
  const activeCandidates = inBracketCandidates.length > 0 ? inBracketCandidates : candidates;
  if (activeCandidates.length === 1) return activeCandidates[0];

  // Immediate-phrase context only: +/-5 tokens, never crossing "." or ":" sentence boundaries.
  const IMMEDIATE_RADIUS = 5;
  const MIN_CONTEXT_SCORE = 1.5;

  const lexicalScores = activeCandidates.map((c, cIdx) => {
    if (uniqueBody.length === 0) return 0;
    const prevCandEnd = cIdx > 0 ? activeCandidates[cIdx - 1].end : -1;
    const nextCandStart =
      cIdx + 1 < activeCandidates.length ? activeCandidates[cIdx + 1].start : mainTokens.length;
    const immediatePositions: number[] = [];

    const bMin = Math.max(0, prevCandEnd + 1, c.start - IMMEDIATE_RADIUS);
    for (let p = c.start - 1; p >= bMin; p--) {
      if (mainTokens[p]?.endsClause) break;
      immediatePositions.push(p);
    }

    if (!mainTokens[c.end]?.endsClause) {
      const fMax = Math.min(mainTokens.length - 1, nextCandStart - 1, c.end + IMMEDIATE_RADIUS);
      for (let p = c.end + 1; p <= fMax; p++) {
        immediatePositions.push(p);
        if (mainTokens[p]?.endsClause) break;
      }
    }

    let lexical = 0;
    for (const bw of uniqueBody) {
      const len = plainWord(bw).length;
      let bestW = 0;
      for (const p of immediatePositions) {
        if (wordsMatch(bw, mainTokens[p].text)) {
          const dist = p > c.end ? p - c.end : c.start - p;
          const base = len >= 3 ? 3 : 1.5;
          const weight = base / (1 + dist * 0.08);
          if (weight > bestW) bestW = weight;
        }
      }
      lexical += bestW;
    }
    return lexical;
  });

  const bestLexical = Math.max(...lexicalScores);
  if (bestLexical >= MIN_CONTEXT_SCORE) {
    const topCandidates = activeCandidates.filter(
      (_, idx) => Math.abs(lexicalScores[idx] - bestLexical) < 0.01
    );
    if (topCandidates.length === 1) return topCandidates[0];
    // Multiple candidates tied on contextual score -> chronological order among tied winners.
    const fromCursor = Math.max(0, cursor - 3);
    return topCandidates.find((c) => c.start >= fromCursor) || topCandidates[0];
  }

  // Context inconclusive -> chronological fallback from current cursor (first free occurrence).
  const fromCursor = Math.max(0, cursor - 3);
  return activeCandidates.find((c) => c.start >= fromCursor) || activeCandidates[0];
}

/**
 * Strips internal matres lectionis (י/ו) from a Hebrew word after optional leading prefix
 * so closely related variant spellings (e.g. פוסק ↔ פסיק) can extend an already-anchored
 * הכי גרסינן span without ever triggering standalone false positives.
 */
function consonantSkeletonNoMatres(raw: string): string {
  const p = plainWord(raw);
  if (p.length < 3) return p;
  return p[0] + p.slice(1, -1).replace(/[יו]/g, '') + p[p.length - 1];
}

function sameTailVariant(a: string, b: string): boolean {
  const sa = consonantSkeletonNoMatres(a);
  const sb = consonantSkeletonNoMatres(b);
  return sa.length >= 3 && sb.length >= 3 && sa === sb;
}

/**
 * Extracts הכי גרסינן / ה"ג prefix and splits before ולא גרסינן (if present).
 */
function extractHachiGarsinan<T extends Pick<DhHotspotLike, 'quoteAfter'>>(toks: Token<T>[]): {
  isHg: boolean;
  positive: Token<T>[];
  negative: Token<T>[];
} {
  if (toks.length === 0) return { isHg: false, positive: toks, negative: [] };
  const garsinanNorm = plainWord('גרסינן');
  const norm = toks.map((t) => ({
    text: t.text,
    hasQuote: /["'״׳]/.test(t.text) || t.hs.some((h) => Boolean(h?.quoteAfter)),
  }));
  const prefixLen = findHachiGarsinanPrefixLen(norm);
  if (!prefixLen) return { isHg: false, positive: toks, negative: [] };

  const rest = toks.slice(prefixLen);
  for (let i = 0; i + 1 < rest.length; i++) {
    if (plainWord(rest[i].text) === 'ולא' && plainWord(rest[i + 1].text) === garsinanNorm) {
      return {
        isHg: true,
        positive: rest.slice(0, i),
        negative: rest.slice(i + 2),
      };
    }
  }
  return { isHg: true, positive: rest, negative: [] };
}

/**
 * Contextual, emendation-aware matcher for הכי גרסינן / ה"ג openings inside a Gemara window
 * [winLo, winHi]. Bridges short textual differences (extra words like לא קשיא or substituted
 * emendations like והזכרה ↔ להזכיר / פוסק ↔ פסיק) once strong verbatim anchors align.
 */
function findHachiGarsinanInWindow(
  quoteTokens: string[],
  mainWords: string[],
  winLo: number,
  winHi: number,
  claimed: Set<number>
): { start: number; end: number; matched: number; consecutive: number; q0: number; score: number } | null {
  const qLen = quoteTokens.length;
  if (qLen === 0 || mainWords.length === 0) return null;
  const lo = Math.max(0, winLo);
  const hi = Math.min(mainWords.length - 1, winHi);
  if (lo > hi) return null;

  const isClaimedRange = (a: number, b: number) => {
    for (let x = a; x <= b; x++) if (claimed.has(x)) return true;
    return false;
  };

  let best: { start: number; end: number; matched: number; consecutive: number; q0: number; score: number } | null = null;
  const maxQ0 = qLen >= 4 ? Math.min(4, qLen - 2) : 0;

  for (let q0 = 0; q0 <= maxQ0; q0++) {
    if (qLen - q0 === 1 && plainWord(quoteTokens[q0]).length < 2) continue;

    for (let s = lo; s <= hi; s++) {
      if (claimed.has(s)) continue;
      // Anchor check at (q0, s)
      let i = q0;
      let p = s;
      let firstUsedP = 0;
      if (wordsMatch(quoteTokens[i], mainWords[p])) {
        firstUsedP = 1;
        i++;
        p++;
      } else {
        const mUsed = abbreviationSpan(quoteTokens[i], mainWords, p);
        if (mUsed > 0 && p + mUsed - 1 <= hi) {
          firstUsedP = mUsed;
          i++;
          p += mUsed;
        } else {
          const tUsed = abbreviationSpan(mainWords[p], quoteTokens, i);
          if (tUsed > 0) {
            firstUsedP = 1;
            i += tUsed;
            p++;
          } else {
            continue;
          }
        }
      }
      if (!firstUsedP) continue;

      let matched = 1;
      let curRun = 1;
      let maxConsecutive = 1;
      let lastMatchedEnd = p - 1;
      let gapPenalty = 0;
      let usedBridges = 0;
      const maxSpan = Math.max(qLen * 2 + 4, 20);

      while (i < qLen && p <= hi && p - s < maxSpan) {
        if (claimed.has(p)) break;
        if (wordsMatch(quoteTokens[i], mainWords[p])) {
          matched++;
          curRun++;
          if (curRun > maxConsecutive) maxConsecutive = curRun;
          lastMatchedEnd = p;
          i++;
          p++;
          continue;
        }
        const mUsed = abbreviationSpan(quoteTokens[i], mainWords, p);
        if (mUsed > 0 && p + mUsed - 1 <= hi && !isClaimedRange(p, p + mUsed - 1)) {
          matched++;
          curRun++;
          if (curRun > maxConsecutive) maxConsecutive = curRun;
          lastMatchedEnd = p + mUsed - 1;
          i++;
          p += mUsed;
          continue;
        }
        const tUsed = abbreviationSpan(mainWords[p], quoteTokens, i);
        if (tUsed > 0) {
          matched += tUsed;
          curRun += tUsed;
          if (curRun > maxConsecutive) maxConsecutive = curRun;
          lastMatchedEnd = p;
          i += tUsed;
          p++;
          continue;
        }

        // Look ahead across small differences in Gemara (0..4 words) and DH (0..3 words) to re-sync.
        let resynced: { dq: number; dm: number; cost: number } | null = null;
        for (let totalSkip = 1; totalSkip <= 5 && !resynced; totalSkip++) {
          for (let dq = 0; dq <= Math.min(3, totalSkip); dq++) {
            const dm = totalSkip - dq;
            if (dm > 4) continue;
            const ni = i + dq;
            const np = p + dm;
            if (ni >= qLen || np > hi || np - s >= maxSpan) continue;
            if (isClaimedRange(p, np)) continue;
            const hitDirect =
              wordsMatch(quoteTokens[ni], mainWords[np]) ||
              abbreviationSpan(quoteTokens[ni], mainWords, np) > 0 ||
              abbreviationSpan(mainWords[np], quoteTokens, ni) > 0;
            if (!hitDirect) continue;
            // Require either a 2-word follow-up match or >= 3 letter word to prevent jumping on single 1-2 letter particles.
            const strongHit =
              plainWord(quoteTokens[ni]).length >= 3 ||
              (ni + 1 < qLen &&
                np + 1 <= hi &&
                (wordsMatch(quoteTokens[ni + 1], mainWords[np + 1]) ||
                  abbreviationSpan(quoteTokens[ni + 1], mainWords, np + 1) > 0));
            if (strongHit) {
              resynced = { dq, dm, cost: dm * 0.45 + dq * 0.5 };
              break;
            }
          }
        }
        if (resynced) {
          i += resynced.dq;
          p += resynced.dm;
          gapPenalty += resynced.cost;
          usedBridges++;
          curRun = 0;
          continue;
        }

        // Tail variant match right after an already-matched span (e.g. פוסק ↔ פסיק).
        if (matched >= 2 && i === qLen - 1 && sameTailVariant(quoteTokens[i], mainWords[p])) {
          matched++;
          lastMatchedEnd = p;
          i++;
          p++;
        }
        break;
      }

      if (isClaimedRange(s, lastMatchedEnd)) continue;

      const isSingleExact = qLen === 1 && matched === 1 && plainWord(quoteTokens[0]).length >= 2;
      const isCleanPrefix = q0 === 0 && usedBridges === 0 && matched >= 2;
      const isStrongBridged = matched >= 3 && maxConsecutive >= 2;
      if (!isSingleExact && !isCleanPrefix && !isStrongBridged) continue;

      const score =
        matched * 3 +
        maxConsecutive * 1.5 -
        (q0 > 0 ? q0 * 0.8 : 0) -
        gapPenalty;
      if (
        !best ||
        score > best.score ||
        (score === best.score && matched > best.matched)
      ) {
        best = {
          start: s,
          end: lastMatchedEnd,
          matched,
          consecutive: maxConsecutive,
          q0,
          score,
        };
      }
    }
  }
  return best;
}

/** Builds Rashi/Tosafot ↔ main-text links for one page. */
export function buildDibburHamatchilLinks<T extends DhHotspotLike>(hotspots: T[]): {
  links: DhLink[];
  roles: Map<string, DhHotspotRole>;
} {
  const mainAll = hotspots.filter(
    (h) => (h.section === 'gemara' || h.section === 'mishnah') && !h.isSmallMarker && plainWord(h.word)
  );
  // Small inline citations such as (דף ג.) are not part of the quoted text.
  const mainH = modeHeight(mainAll);
  const main = toTokens(readingOrder(mainAll.filter((h) => !mainH || !h.glyphH || h.glyphH >= mainH * 0.8)));
  const mainWords = main.map((t) => t.text);
  const links: DhLink[] = [];
  const roles = new Map<string, DhHotspotRole>();

  // Word-level state: each commentator claims main words independently. Rashi links first,
  // so Tosafot can join (split half/half) but never steal its own earlier claims.
  const claimed: Record<DhCommentator, Set<number>> = { rashi: new Set(), tosafot: new Set() };
  const spans: Array<{ key: string; start: number; end: number }> = [];
  const subPhraseLinkKeys = new Set<string>();
  const gappedLinkKeys = new Set<string>();
  const duplicateCandidateSpans: Array<{ start: number; end: number }> = [];
  const pieces = extractDibburimInternal(hotspots, true);
  const emptyClaimed = new Set<number>();

  for (const commentator of ['rashi', 'tosafot'] as const) {
    const compPieces = pieces.filter((p) => p.commentator === commentator);
    interface PreparedPiece {
      piece: Piece<T>;
      key: string;
      hasEtc: boolean;
      toks: Token<T>[];
      hg: { isHg: boolean; positive: Token<T>[]; negative: Token<T>[] };
      uniqueAnchorStart: number | null;
      found: { start: number; end: number; anchorPositions?: number[] } | null;
      isSubPhrase?: boolean;
    }
    const prepared: PreparedPiece[] = [];
    let counter = 0;

    for (const piece of compPieces) {
      const hasEtc = piece.words.some((h) => ETC.has(plainWord(h.word)));
      const words = piece.words.filter((h) => {
        const p = plainWord(h.word);
        return p && !ETC.has(p) && !HEADINGS.has(p);
      });
      if (words.length === 0) continue;
      const toks = toTokens(words);
      const hg = extractHachiGarsinan(toks);
      // Pre-compute read-only unique anchor landmark for contextual bracketing.
      let uniqueAnchorStart: number | null = null;
      if (!hg.isHg) {
        const minK = toks.length === 1 ? 1 : 2;
        for (let k = toks.length; k >= minK; k--) {
          if (k === 1 && plainWord(toks[0].text).length < 2) break;
          const allHits = findAllInMain(toks.slice(0, k).map((t) => t.text), mainWords, emptyClaimed, false);
          if (allHits.length > 0) {
            if (allHits.length === 1) uniqueAnchorStart = allHits[0].start;
            break;
          }
        }
      }
      prepared.push({
        piece,
        key: `${commentator}:${counter++}`,
        hasEtc,
        toks,
        hg,
        uniqueAnchorStart,
        found: null,
      });
    }

    // Pass 1: Resolve all standard (non-הכי גרסינן) openings.
    // When multiple free occurrences exist in Gemara, apply strict chronological bracketing,
    // then contextual matching, then chronological fallback.
    // A strict sub-phrase drill-down DH (e.g. "שהן ארבע." right after "שתים שהן ארבע בפנים.")
    // binds directly to those words inside the immediately preceding matched DH of the same commentator.
    let cursor = 0;
    let prevParent: PreparedPiece | null = null;
    let prevParentSubClaimed = new Set<number>();
    for (let idx = 0; idx < prepared.length; idx++) {
      const item = prepared[idx];
      if (item.hg.isHg) continue;
      const { piece, key, hasEtc, toks } = item;
      const bodyWords = piece.bodyWords || [];

      if (
        prevParent?.found &&
        prevParent.found.end > prevParent.found.start &&
        toks.length >= 1 &&
        (toks.length > 1 || plainWord(toks[0].text).length >= 2)
      ) {
        const fullSlice = toks.map((t) => t.text);
        const pStart = prevParent.found.start;
        const pEnd = prevParent.found.end;
        let subHit: { start: number; end: number } | null = null;
        for (let s = pStart; s <= pEnd; s++) {
          if (prevParentSubClaimed.has(s)) continue;
          const endExcl = alignAt(fullSlice, mainWords, s, false);
          if (
            endExcl > s &&
            endExcl - 1 <= pEnd &&
            free(s, endExcl - 1, prevParentSubClaimed) &&
            (s > pStart || endExcl - 1 < pEnd)
          ) {
            subHit = { start: s, end: endExcl - 1 };
            break;
          }
        }
        if (subHit) {
          for (let i = subHit.start; i <= subHit.end; i++) prevParentSubClaimed.add(i);
          item.found = subHit;
          item.isSubPhrase = true;
          subPhraseLinkKeys.add(key);
          if (commentator === 'rashi') spans.push({ key, start: subHit.start, end: subHit.end });
          continue;
        }
      }

      let candidates: Array<{ start: number; end: number }> = [];
      let matchedTokens: string[] = [];

      // The quotation always begins with the opening's first word — never from its middle or end.
      // One-word openings quote one word; longer ones need at least two matching words.
      const minK = toks.length === 1 ? 1 : 2;
      for (let k = toks.length; k >= minK; k--) {
        if (k === 1 && plainWord(toks[0].text).length < 2) break;
        const slice = toks.slice(0, k).map((t) => t.text);
        const hits = findAllInMain(slice, mainWords, claimed[commentator], true);
        if (hits.length > 0) {
          candidates = hits;
          matchedTokens = slice;
          break;
        }
      }
      // An abbreviation at the opening's start (קמ״ל ↔ קא משמע לן) may not align with the main text:
      // set it aside and match the words that follow it.
      if (candidates.length === 0) {
        const abbr = toks.findIndex((t) => /["'״׳]/.test(t.text));
        const rest = abbr >= 0 && abbr < 2 ? toks.slice(abbr + 1).map((t) => t.text) : [];
        for (let k = rest.length; k >= 2 && candidates.length === 0; k--) {
          const slice = rest.slice(0, k);
          const hits = findAllInMain(slice, mainWords, claimed[commentator], true);
          if (hits.length > 0) {
            candidates = hits;
            matchedTokens = slice;
          }
        }
      }
      if (candidates.length === 0) continue;

      let prevBound = -1;
      for (let j = idx - 1; j >= 0; j--) {
        if (prepared[j].found) {
          prevBound = prepared[j].found!.end;
          break;
        }
      }
      let nextBound = mainWords.length;
      for (let j = idx + 1; j < prepared.length; j++) {
        if (prepared[j].uniqueAnchorStart !== null) {
          nextBound = prepared[j].uniqueAnchorStart!;
          break;
        }
      }

      let found = pickCandidateByContextOrChronology(
        candidates,
        bodyWords,
        main,
        cursor,
        prevBound,
        nextBound
      );

      if (matchedTokens.length >= 2) {
        const totalOccurrences = findAllInMain(matchedTokens, mainWords, emptyClaimed, false, true);
        if (totalOccurrences.length >= 2) {
          for (const occ of totalOccurrences) duplicateCandidateSpans.push(occ);
        }
      }

      cursor = found.start + 1;
      // If a trailing DH word(s) sit immediately before the matched span due to word-order
      // transposition (e.g. Tosafot "ביודעה ומכירה קאמינא." ↔ Gemara "קאמינא ביודעה ובמכירה"),
      // include them in the Gemara span too.
      if (
        matchedTokens.length >= 2 &&
        matchedTokens.length < toks.length &&
        toks.length - matchedTokens.length <= 2
      ) {
        const rem = toks.slice(matchedTokens.length);
        const canPrepend =
          rem.every((t) => plainWord(t.text).length >= 3) &&
          found.start - rem.length >= 0 &&
          free(found.start - rem.length, found.start - 1, claimed[commentator]) &&
          rem.every((t, ri) => wordsMatch(t.text, mainWords[found.start - rem.length + ri]));
        if (canPrepend) {
          found = { start: found.start - rem.length, end: found.end };
        }
      }
      // Also extend forward by 1 word if a trailing DH word lost its initial נ in the scan
      // (e.g. "כל האומר רחב רחב מיד נקרי" ↔ Gemara "כל האומר רחב רחב מיד קרי").
      if (
        matchedTokens.length >= 2 &&
        matchedTokens.length + 1 === toks.length &&
        found.end + 1 < mainWords.length &&
        !claimed[commentator].has(found.end + 1) &&
        wordsMatchRelaxedInContext(toks[toks.length - 1].text, mainWords[found.end + 1]).match
      ) {
        found = { start: found.start, end: found.end + 1 };
      }
      // וכו׳: a Tosafot opening that starts where a longer Rashi quotation starts quotes all of it.
      if (commentator === 'tosafot' && hasEtc) {
        const r = spans.find((x) => x.start === found.start && x.end > found.end);
        if (r && free(found.start, r.end, claimed.tosafot)) found = { start: found.start, end: r.end };
      }
      for (let i = found.start; i <= found.end; i++) claimed[commentator].add(i);
      if (commentator === 'rashi') spans.push({ key, start: found.start, end: found.end });
      item.found = found;
      prevParent = item;
      prevParentSubClaimed = new Set<number>();
    }

    // Pass 1.5: Chronological bracketed bridges for unmatched standard openings:
    //  a) Aramaic verb sg/pl inflection or scan-dropped initial נ (כי הוה מיפטר ↔ כי הוו מיפטרי)
    //  b) Gapped lead-word + verbatim/lost-nun tail (והיה צילו נאה ↔ והיה ... וצילו נאה)
    //  c) Framed single interior mismatch (עד שיצא ניסן ↔ עד שיעבור ניסן)
    for (let idx = 0; idx < prepared.length; idx++) {
      const item = prepared[idx];
      if (item.hg.isHg || item.found || item.toks.length < 2) continue;

      let prevEnd = -1;
      for (let j = idx - 1; j >= 0; j--) {
        if (prepared[j].found) {
          prevEnd = prepared[j].found!.end;
          break;
        }
      }
      let nextStart = mainWords.length;
      let next2Start = mainWords.length;
      for (let j = idx + 1; j < prepared.length; j++) {
        if (prepared[j].found) {
          if (nextStart === mainWords.length) {
            nextStart = prepared[j].found!.start;
          } else {
            next2Start = prepared[j].found!.start;
            break;
          }
        }
      }
      const winLo = prevEnd + 1;
      const winHi = nextStart - 1;
      const tokTexts = item.toks.map((t) => t.text);

      let resolved: { start: number; end: number; anchorPositions?: number[] } | null = null;
      if (winLo <= winHi) {
        const inflectedHits = findInflectedOrLostNunInWindow(
          tokTexts,
          mainWords,
          winLo,
          winHi,
          claimed[commentator]
        );
        if (inflectedHits.length > 0) {
          resolved = pickCandidateByContextOrChronology(
            inflectedHits,
            item.piece.bodyWords || [],
            main,
            winLo,
            prevEnd,
            nextStart
          );
        } else if (item.toks.length >= 3) {
          for (let k = item.toks.length; k >= 3; k--) {
            const slice = tokTexts.slice(0, k);
            const hits = findFramedSingleMismatchInWindow(slice, mainWords, winLo, winHi, claimed[commentator]);
            if (hits.length > 0) {
              resolved = pickCandidateByContextOrChronology(
                hits,
                item.piece.bodyWords || [],
                main,
                winLo,
                prevEnd,
                nextStart
              );
              break;
            }
          }
        }
        if (!resolved) {
          const glossHits = findGlossParaphraseInWindow(
            tokTexts,
            mainWords,
            winLo,
            winHi,
            claimed[commentator]
          );
          if (glossHits.length > 0) {
            resolved = pickCandidateByContextOrChronology(
              glossHits,
              item.piece.bodyWords || [],
              main,
              winLo,
              prevEnd,
              nextStart
            );
          }
        }
        if (!resolved) {
          const qGlossHits = findAramaicQuestionGlossInWindow(
            tokTexts,
            mainWords,
            winLo,
            winHi,
            claimed[commentator]
          );
          if (qGlossHits.length > 0) {
            resolved = pickCandidateByContextOrChronology(
              qGlossHits,
              item.piece.bodyWords || [],
              main,
              winLo,
              prevEnd,
              nextStart
            );
          }
        }
        if (!resolved && item.toks.length >= 3) {
          const topicHits = findTopicLeadOrInsertionInWindow(
            tokTexts,
            mainWords,
            winLo,
            winHi,
            claimed[commentator]
          );
          if (topicHits.length > 0) {
            resolved = pickCandidateByContextOrChronology(
              topicHits,
              item.piece.bodyWords || [],
              main,
              winLo,
              prevEnd,
              nextStart
            );
          }
        }
      }

      if (!resolved && item.toks.length >= 3) {
        // When a commentary entry skips intervening words and sits inside the chronological
        // bracket (or immediately spans across one swapped neighbor like "והיה צילו נאה." before
        // "ופירותיו מתוקין."), allow gapped-lead lookup up to next2Start - 1.
        const gappedHi = Math.min(mainWords.length - 1, Math.max(winHi, next2Start - 1));
        if (winLo <= gappedHi) {
          const gappedHits = findGappedLeadInWindow(
            tokTexts,
            mainWords,
            winLo,
            gappedHi,
            claimed[commentator]
          );
          if (gappedHits.length > 0) {
            const picked = pickCandidateByContextOrChronology(
              gappedHits,
              item.piece.bodyWords || [],
              main,
              winLo,
              prevEnd,
              gappedHi + 1
            ) as { start: number; end: number; anchorPositions?: number[] };
            resolved = picked;
            gappedLinkKeys.add(item.key);
          }
        }
      }

      if (!resolved) continue;
      if (commentator === 'tosafot' && item.hasEtc) {
        const r = spans.find((x) => x.start === resolved!.start && x.end > resolved!.end);
        if (r && free(resolved.start, r.end, claimed.tosafot)) {
          resolved = { start: resolved.start, end: r.end };
        }
      }
      if (resolved.anchorPositions) {
        for (const i of resolved.anchorPositions) claimed[commentator].add(i);
      } else {
        for (let i = resolved.start; i <= resolved.end; i++) claimed[commentator].add(i);
      }
      if (commentator === 'rashi') spans.push({ key: item.key, start: resolved.start, end: resolved.end });
      item.found = resolved;
    }

    // Pass 2: Resolve הכי גרסינן / ה"ג openings using contextual brackets between resolved anchors.
    for (let idx = 0; idx < prepared.length; idx++) {
      const item = prepared[idx];
      if (!item.hg.isHg) continue;
      let prevEnd = -1;
      let prevStart = -1;
      for (let j = idx - 1; j >= 0; j--) {
        if (prepared[j].found) {
          prevEnd = prepared[j].found!.end;
          prevStart = prepared[j].found!.start;
          break;
        }
      }
      let nextStart = mainWords.length;
      let nextEnd = mainWords.length - 1;
      for (let j = idx + 1; j < prepared.length; j++) {
        if (prepared[j].found) {
          nextStart = prepared[j].found!.start;
          nextEnd = prepared[j].found!.end;
          break;
        }
      }

      const trySearch = (qToks: Token<T>[]) => {
        const qWords = qToks.map((t) => t.text);
        if (qWords.length === 0) return null;
        // 1) Strict bracketed window between previous and next linked DH
        if (prevEnd + 1 <= nextStart - 1) {
          const hit = findHachiGarsinanInWindow(qWords, mainWords, prevEnd + 1, nextStart - 1, claimed[commentator]);
          if (hit) return hit;
        }
        // 2) Slightly relaxed boundary window
        const relLo = Math.max(0, prevStart + 1);
        const relHi = Math.min(mainWords.length - 1, nextEnd);
        if (relLo <= relHi) {
          const hit = findHachiGarsinanInWindow(qWords, mainWords, relLo, relHi, claimed[commentator]);
          if (hit) return hit;
        }
        // 3) Full page fallback for strong matches (>= 3 matched words or >= 2 clean verbatim words)
        const hit = findHachiGarsinanInWindow(qWords, mainWords, 0, mainWords.length - 1, claimed[commentator]);
        if (hit && (hit.matched >= 3 || (hit.q0 === 0 && hit.consecutive >= 2))) return hit;
        return null;
      };

      const hit = trySearch(item.hg.positive) || (item.hg.negative.length >= 2 ? trySearch(item.hg.negative) : null);
      if (hit) {
        let found: { start: number; end: number } = { start: hit.start, end: hit.end };
        if (commentator === 'tosafot' && item.hasEtc) {
          const r = spans.find((x) => x.start === found.start && x.end > found.end);
          if (r && free(found.start, r.end, claimed.tosafot)) found = { start: found.start, end: r.end };
        }
        for (let i = found.start; i <= found.end; i++) claimed[commentator].add(i);
        if (commentator === 'rashi') spans.push({ key: item.key, start: found.start, end: found.end });
        item.found = found;
      }
    }

    // Emit links and commentary-side roles in original reading order.
    for (const item of prepared) {
      const { piece, key, hg, found } = item;
      const isHg = hg.isHg;
      if (!found) {
        // Still an opening: colour it in its column even when the quotation is not on this page.
        for (const h of piece.words) {
          if (h.section === 'rashi' || h.section === 'tosafot') {
            const role: DhHotspotRole = { [commentator]: key };
            if (isHg) {
              role.hachiGarsinan = true;
              if (commentator === 'rashi') role.rashiHachi = true;
              else role.tosafotHachi = true;
            }
            roles.set(h.id, role);
          }
        }
        continue;
      }
      const link: DhLink = {
        key,
        commentator,
        dhIds: piece.words.map((h) => h.id),
        mainIds: main.slice(found.start, found.end + 1).flatMap((t) => t.hs.map((h) => h.id)),
        ...(isHg ? { hachiGarsinan: true } : {}),
      };
      links.push(link);
      for (const id of link.dhIds) {
        const role: DhHotspotRole = { [commentator]: key };
        if (isHg) {
          role.hachiGarsinan = true;
          if (commentator === 'rashi') role.rashiHachi = true;
          else role.tosafotHachi = true;
        }
        roles.set(id, role);
      }
    }
  }

  // Main-text roles: Rashi green, Tosafot bordeaux, הכי גרסינן / ה"ג purple, shared words split in half.
  // A strict sub-phrase DH (or non-gapped exact DH inside a wider gapped phrase) owns tap
  // navigation on its own narrower sub-span while outer words keep pointing to the parent DH.
  for (const l of links) {
    const isSubPhrase = subPhraseLinkKeys.has(l.key);
    const isGapped = gappedLinkKeys.has(l.key);
    for (const id of l.mainIds) {
      const r: DhHotspotRole = { ...(roles.get(id) || {}) };
      const existingKey = r[l.commentator];
      if (!existingKey || isSubPhrase || (!isGapped && gappedLinkKeys.has(existingKey))) {
        r[l.commentator] = l.key;
      }
      if (l.hachiGarsinan) {
        r.hachiGarsinan = true;
        if (l.commentator === 'rashi') r.rashiHachi = true;
        else r.tosafotHachi = true;
      }
      if (r.rashi && r.tosafot) r.splitWord = true;
      roles.set(id, r);
    }
  }

  // Mark remaining unclaimed duplicate DH occurrences in the Gemara text in carrot/orange.
  for (const span of duplicateCandidateSpans) {
    const spanHotspots = main.slice(span.start, span.end + 1).flatMap((t) => t.hs);
    if (spanHotspots.length === 0) continue;
    const anyClaimed = spanHotspots.some((h) => {
      const r = roles.get(h.id);
      return Boolean(r?.rashi || r?.tosafot || r?.hachiGarsinan);
    });
    if (anyClaimed) continue;
    for (const h of spanHotspots) {
      roles.set(h.id, { ...(roles.get(h.id) || {}), duplicateGemara: true });
    }
  }

  return { links, roles };
}

/** For a split word, which side was tapped? RTL: right half = Rashi. */
export function splitSideAt(clientX: number, rect: { left: number; width: number }): DhCommentator {
  return clientX >= rect.left + rect.width / 2 ? 'rashi' : 'tosafot';
}
