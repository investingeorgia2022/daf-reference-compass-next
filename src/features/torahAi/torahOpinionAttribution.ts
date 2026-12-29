import type { TorahTradition } from './torahAiTypes';

export type TorahPassageComposition =
  | 'mechaber_only'
  | 'rema_only'
  | 'mixed_mechaber_rema'
  | 'other'
  | 'uncertain';

export type TorahAttributionStatus =
  | 'attributed'
  | 'mixed'
  | 'uncertain'
  | 'unverified';

export type TorahAuthorityRole = 'mechaber' | 'rema' | 'both' | 'other';

export interface SegmentedPassage {
  composition: TorahPassageComposition;
  mechaberText?: string | undefined;
  remaText?: string | undefined;
  /** True when the passage comes from Shulchan Arukh / Rema (not Talmud, Rambam, etc.). */
  isShulchanAruchFamily: boolean;
}

const SA_REF_PATTERN =
  /\b(?:shulchan\s+aru?kh|shulhan\s+aru?kh|orach\s+chayim|orah\s+hayim|yoreh\s+de'?ah|even\s+ha'?ezer|choshen\s+mishpat)\b|שולחן\s+ערוך|שו["״]ע|אורח\s+חיים|יורה\s+דעה|אבן\s+העזר|חושן\s+משפט/i;

const REMA_REF_PATTERN =
  /\b(?:rema|ramah|isserles|darkei\s+moshe)\b|רמ["״']?א|דרכי\s+משה/i;

const NON_SA_COMMENTARY_PATTERN =
  /\b(?:mishnah\s+berurah|bi'?ur\s+halachah|eliy?ah?u?\s+rabbah|kaf\s+hachay?im|be'?er\s+hetev|taz|turei\s+zahav|magen\s+avraham|shach|siftei\s+kohen|pitchei\s+teshuvah|aruch\s+hashulchan|shulchan\s+arukh\s+harav|tur|beit\s+yosef|mishneh\s+torah|yabia\s+omer|yalkut\s+yosef|igrot\s+moshe|iggerot\s+moshe|or\s*le?tzion|ohr\s*le?tzion|minchat\s+shlomo|avnei\s+nezer|chelkat\s+yaakov|tzitz\s+eliezer|ben\s+ish\s+chai|chazon\s+ish|halichot\s+olam|responsa|abba\s+shaul|ovadia\s+yosef|feinstein)\b|משנה\s+ברורה|ביאור\s+הלכה|אליהו?\s+רבה|כף\s+החיים|ט["״]ז|טורי\s+זהב|מגן\s+אברהם|ש["״]ך|שפתי\s+כהן|ערוך\s+השולחן|יביע\s+אומר|ילקוט\s+יוסף|אגרות\s+משה|אור\s+לציון|מנחת\s+שלמה|אבני\s+נזר|חלקת\s+יעקב|ציץ\s+אליעזר|בן\s+איש\s+חי|חזון\s+איש|הליכות\s+עולם|שו["״]ת|אבא\s+שאול|עובדיה\s+יוסף|פיינשטיין/i;

// Matches Rema's gloss introducer in Hebrew text (with optional nikud or geresh/gershayim).
// We strip nikud before matching, so the core pattern stays compact and reliable.
const HEBREW_REMA_MARKER_GLOBAL = /(?:^|[\s.;,:()[\]־–—])(הג["״']?ה["״']?\s*:|הגה\s*:)/g;
const ENGLISH_REMA_MARKER_GLOBAL = /(?:^|[\s.;,:()[\]—–-])((?:Gloss|Rema|Ramah|Hagah|Haga)\s*:)/gi;

const CLAIM_MECHABER_PATTERN =
  /\b(?:mechaber|mehaber|shulchan\s+aru?kh|shulhan\s+aru?kh|beit\s+yosef|beth\s+yosef|maran|yosef\s+karo|karo)\b|שולחן\s+ערוך|שו["״]ע|מחבר|המחבר|בית\s+יוסף|מרן|יוסף\s+קארו/i;

const CLAIM_REMA_PATTERN =
  /\b(?:rema|ramah|isserles|darkei\s+moshe|hagah|gloss)\b|רמ["״']?א|הגה|הג["״]?ה|הגהה|איסרליש|דרכי\s+משה/i;

function stripHebrewNikudForIndex(input: string): { stripped: string; mapToOrig: number[] } {
  let stripped = '';
  const mapToOrig: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    // Hebrew cantillation/niqqud combining marks: U+0591..U+05C7
    if (code >= 0x0591 && code <= 0x05c7) continue;
    stripped += input[i]!;
    mapToOrig.push(i);
  }
  return { stripped, mapToOrig };
}

function findFirstRemaMarkerIndex(text: string, isHebrew: boolean): number {
  const regex = isHebrew
    ? new RegExp(HEBREW_REMA_MARKER_GLOBAL.source, 'g')
    : new RegExp(ENGLISH_REMA_MARKER_GLOBAL.source, 'gi');
  const match = regex.exec(text);
  if (!match) return -1;
  const group = match[1] ?? '';
  const offsetInMatch = match[0].lastIndexOf(group);
  return match.index + Math.max(0, offsetInMatch);
}

/**
 * Splits a Hebrew (or English) Shulchan Aruch passage into Mechaber base text
 * and Rema (`הגה:` / `Gloss:`) gloss text without modifying unrelated corpora.
 */
export function classifyAndSegmentSourcePassage(params: {
  canonicalRef?: string | undefined;
  author?: string | undefined;
  book?: string | undefined;
  heText?: string | undefined;
  enText?: string | undefined;
  retrievalOrigin?: string | undefined;
  verificationLevel?: string | undefined;
}): SegmentedPassage {
  if (
    params.retrievalOrigin === 'offline_reference' ||
    params.verificationLevel === 'unverified_reference'
  ) {
    return { composition: 'other', isShulchanAruchFamily: false };
  }
  const refHay = [params.canonicalRef, params.book, params.author].filter(Boolean).join(' ');
  const isCommentaryNotSA = NON_SA_COMMENTARY_PATTERN.test(refHay);
  const isRemaRef = REMA_REF_PATTERN.test(refHay) && !isCommentaryNotSA;
  const isSaRef = SA_REF_PATTERN.test(refHay) && !isCommentaryNotSA;

  if (!isSaRef && !isRemaRef) {
    return { composition: 'other', isShulchanAruchFamily: false };
  }

  const rawHe = (params.heText || '').trim();
  const rawEn = (params.enText || '').trim();

  if (rawHe.length > 0) {
    const { stripped, mapToOrig } = stripHebrewNikudForIndex(rawHe);
    const strippedMarkerIdx = findFirstRemaMarkerIndex(stripped, true);
    if (strippedMarkerIdx !== -1) {
      const origMarkerIdx = mapToOrig[strippedMarkerIdx] ?? 0;
      const before = rawHe.slice(0, origMarkerIdx).trim();
      const fromGloss = rawHe.slice(origMarkerIdx).trim();
      if (before.length >= 4 && fromGloss.length >= 4) {
        return {
          composition: 'mixed_mechaber_rema',
          mechaberText: before,
          remaText: fromGloss,
          isShulchanAruchFamily: true,
        };
      }
      if (fromGloss.length >= 4) {
        return {
          composition: 'rema_only',
          remaText: fromGloss,
          isShulchanAruchFamily: true,
        };
      }
    }
    if (isRemaRef && !/\bshulchan\s+aru?kh\b/i.test(params.canonicalRef || '')) {
      return {
        composition: 'rema_only',
        remaText: rawHe,
        isShulchanAruchFamily: true,
      };
    }
    return {
      composition: 'mechaber_only',
      mechaberText: rawHe,
      isShulchanAruchFamily: true,
    };
  }

  if (rawEn.length > 0) {
    const enMarkerIdx = findFirstRemaMarkerIndex(rawEn, false);
    if (enMarkerIdx !== -1) {
      const before = rawEn.slice(0, enMarkerIdx).trim();
      const fromGloss = rawEn.slice(enMarkerIdx).trim();
      if (before.length >= 8 && fromGloss.length >= 8) {
        return {
          composition: 'mixed_mechaber_rema',
          mechaberText: before,
          remaText: fromGloss,
          isShulchanAruchFamily: true,
        };
      }
      if (fromGloss.length >= 8) {
        return {
          composition: 'rema_only',
          remaText: fromGloss,
          isShulchanAruchFamily: true,
        };
      }
    }
    if (isRemaRef && !/\bshulchan\s+aru?kh\b/i.test(params.canonicalRef || '')) {
      return {
        composition: 'rema_only',
        remaText: rawEn,
        isShulchanAruchFamily: true,
      };
    }
    return {
      composition: 'mechaber_only',
      mechaberText: rawEn,
      isShulchanAruchFamily: true,
    };
  }

  return { composition: 'uncertain', isShulchanAruchFamily: true };
}

/**
 * Classifies what authority role an opinion entry claims from its `authority` label.
 */
export function detectClaimedAuthorityRole(authority: string): TorahAuthorityRole {
  const clean = authority.trim();
  if (!clean) return 'other';
  const mentionsMechaber = CLAIM_MECHABER_PATTERN.test(clean);
  const mentionsRema = CLAIM_REMA_PATTERN.test(clean);
  if (mentionsMechaber && mentionsRema) return 'both';
  if (mentionsRema) return 'rema';
  if (mentionsMechaber) return 'mechaber';
  return 'other';
}

export interface EntryAttributionResolution {
  attributionStatus: TorahAttributionStatus;
  passageComposition: TorahPassageComposition;
  excerptAuthority: 'mechaber' | 'rema' | 'mixed' | 'other';
  originalText?: string | undefined;
  mechaberExcerpt?: string | undefined;
  remaExcerpt?: string | undefined;
}

/**
 * Resolves the safe, non-misattributed excerpt and attribution certainty for a single
 * opinion entry against its primary verified citation.
 */
export function resolveOpinionEntryAttribution(params: {
  authority: string;
  traditionBucket: 'sephardic' | 'ashkenazi' | 'shared' | 'disputed';
  citation: {
    canonicalRef: string;
    author?: string | undefined;
    book?: string | undefined;
    tradition: TorahTradition;
    heText?: string | undefined;
    retrievalOrigin?: string | undefined;
    verificationLevel?: string | undefined;
  };
  maxExcerptLen?: number | undefined;
}): EntryAttributionResolution {
  const maxLen = params.maxExcerptLen ?? 420;
  const seg = classifyAndSegmentSourcePassage({
    canonicalRef: params.citation.canonicalRef,
    author: params.citation.author,
    book: params.citation.book,
    heText: params.citation.heText,
    retrievalOrigin: params.citation.retrievalOrigin,
    verificationLevel: params.citation.verificationLevel,
  });
  const claimed = detectClaimedAuthorityRole(params.authority);
  const fullHe = params.citation.heText?.trim();

  if (seg.composition === 'mixed_mechaber_rema') {
    const mech = seg.mechaberText?.slice(0, maxLen);
    const rema = seg.remaText?.slice(0, maxLen);

    if (claimed === 'mechaber') {
      return {
        attributionStatus: 'attributed',
        passageComposition: 'mixed_mechaber_rema',
        excerptAuthority: 'mechaber',
        originalText: mech,
      };
    }
    if (claimed === 'rema') {
      return {
        attributionStatus: 'attributed',
        passageComposition: 'mixed_mechaber_rema',
        excerptAuthority: 'rema',
        originalText: rema,
      };
    }
    if (claimed === 'both') {
      return {
        attributionStatus: 'mixed',
        passageComposition: 'mixed_mechaber_rema',
        excerptAuthority: 'mixed',
        originalText: fullHe ? fullHe.slice(0, maxLen) : undefined,
        mechaberExcerpt: mech,
        remaExcerpt: rema,
      };
    }

    // Never attribute the entire combined passage to one authority when ambiguous.
    return {
      attributionStatus: 'uncertain',
      passageComposition: 'mixed_mechaber_rema',
      excerptAuthority: 'mixed',
      mechaberExcerpt: mech,
      remaExcerpt: rema,
      originalText: undefined,
    };
  }

  if (seg.composition === 'mechaber_only') {
    const text = seg.mechaberText?.slice(0, maxLen);
    if (claimed === 'rema') {
      return {
        attributionStatus: 'uncertain',
        passageComposition: 'mechaber_only',
        excerptAuthority: 'mechaber',
        originalText: text,
      };
    }
    if (claimed === 'both') {
      return {
        attributionStatus: 'uncertain',
        passageComposition: 'mechaber_only',
        excerptAuthority: 'mechaber',
        originalText: text,
      };
    }
    if (params.traditionBucket === 'ashkenazi' && claimed === 'other') {
      return {
        attributionStatus: 'uncertain',
        passageComposition: 'mechaber_only',
        excerptAuthority: 'mechaber',
        originalText: text,
      };
    }
    return {
      attributionStatus: 'attributed',
      passageComposition: 'mechaber_only',
      excerptAuthority: 'mechaber',
      originalText: text,
    };
  }

  if (seg.composition === 'rema_only') {
    const text = seg.remaText?.slice(0, maxLen);
    if (claimed === 'mechaber' || claimed === 'both') {
      return {
        attributionStatus: 'uncertain',
        passageComposition: 'rema_only',
        excerptAuthority: 'rema',
        originalText: text,
      };
    }
    if (params.traditionBucket === 'sephardic' && claimed === 'other') {
      return {
        attributionStatus: 'uncertain',
        passageComposition: 'rema_only',
        excerptAuthority: 'rema',
        originalText: text,
      };
    }
    return {
      attributionStatus: 'attributed',
      passageComposition: 'rema_only',
      excerptAuthority: 'rema',
      originalText: text,
    };
  }

  if (seg.composition === 'uncertain') {
    return {
      attributionStatus: 'uncertain',
      passageComposition: 'uncertain',
      excerptAuthority: 'other',
      originalText: fullHe ? fullHe.slice(0, maxLen) : undefined,
    };
  }

  // Non-Shulchan-Aruch corpus: flag clear tradition mismatch as uncertain
  const traditionMismatch =
    (params.traditionBucket === 'sephardic' && params.citation.tradition === 'ashkenazi') ||
    (params.traditionBucket === 'ashkenazi' && params.citation.tradition === 'sephardic');

  return {
    attributionStatus: traditionMismatch ? 'uncertain' : 'attributed',
    passageComposition: 'other',
    excerptAuthority: 'other',
    originalText: fullHe ? fullHe.slice(0, maxLen) : undefined,
  };
}

export type TorahWorkFamily =
  | 'shulchan_arukh'
  | 'mishnah_berurah'
  | 'eliyah_rabbah'
  | 'kaf_hachayim'
  | 'other';

const WORK_FAMILY_PATTERNS: ReadonlyArray<{ family: Exclude<TorahWorkFamily, 'other'>; re: RegExp }> = [
  {
    family: 'mishnah_berurah',
    re: /\bmishnah\s+berurah\b|\bchafetz\s+chay?im\b|משנה\s+ברורה|מ["״']?ב\b/i,
  },
  {
    family: 'eliyah_rabbah',
    re: /\beliy?ah?u?\s+rabbah\b|\belia\s+rabbah\b|אליהו?\s+רבה|א["״']?ר\b/i,
  },
  {
    family: 'kaf_hachayim',
    re: /\bkaf\s+hachay?im\b|\bkaf\s+ha-?chay?im\b|כף\s+החיים|כה["״']?ח\b/i,
  },
  {
    family: 'shulchan_arukh',
    re: /\bshulchan\s+aru?kh\b|\bshulhan\s+aru?kh\b|\bmechaber\b|\bmaran\b|שולחן\s+ערוך|שו["״]ע/i,
  },
];

/** Identifies the canonical halachic work family from a ref, author, or title string. */
export function detectCanonicalWorkFamily(text: string | undefined | null): TorahWorkFamily {
  const clean = (text || '').trim();
  if (!clean) return 'other';
  // Check specific nosei keilim BEFORE "Shulchan Arukh" because Sefaria refs like
  // "Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3" and
  // "Kaf HaChayim on Shulchan Arukh, Orach Chayim 263:10" contain "on Shulchan Arukh".
  for (const { family, re } of WORK_FAMILY_PATTERNS) {
    if (re.test(clean)) return family;
  }
  return 'other';
}

const HEBREW_NUMERAL_MAP: Readonly<Record<string, number>> = {
  א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9,
  י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90,
  ק: 100, ר: 200, ש: 300, ת: 400,
};

/** Converts a Hebrew gematria numeral (e.g. "ה׳", "ג", "י׳", "י״א") to an integer. */
export function hebrewNumeralToInt(raw: string | undefined | null): number | null {
  const cleaned = (raw || '').replace(/["״׳'\s]/g, '');
  if (!cleaned || cleaned.length > 4) return null;
  let total = 0;
  for (const ch of cleaned) {
    const val = HEBREW_NUMERAL_MAP[ch];
    if (!val) return null;
    total += val;
  }
  return total > 0 && total <= 300 ? total : null;
}

export interface ParsedSubSection {
  number: number;
  kind: 'sk' | 'ot' | 'colon';
  raw: string;
}

/**
 * Extracts explicit subsection numbering from a ref/location string:
 * - Hebrew `ס״ק ה׳` / `סעיף קטן ה` / `seif katan 5` -> `{ number: 5, kind: 'sk' }`
 * - Hebrew `אות ג׳` / `אות י׳` / `ot 3` -> `{ number: 3, kind: 'ot' }`
 * - Trailing `siman:seif` colon segment (e.g. `263:5`, `263:10`) -> `{ number: 5, kind: 'colon' }`
 * Note: when a string has BOTH `263:1` and `ס״ק ה׳`, the explicit `ס״ק` / `אות` wins as the commentary subsection.
 */
export function extractSubSectionNumber(text: string | undefined | null): ParsedSubSection | null {
  const clean = (text || '').trim();
  if (!clean) return null;

  const skHeMatch = clean.match(/(?:ס["״']?ק|סעיף\s+קטן)\s*([\u0590-\u05FF]{1,3}["״׳']?)/);
  if (skHeMatch) {
    const n = hebrewNumeralToInt(skHeMatch[1]);
    if (n !== null) return { number: n, kind: 'sk', raw: skHeMatch[0].trim() };
  }
  const skNumMatch = clean.match(/(?:ס["״']?ק|סעיף\s+קטן|seif\s+katan|s\.?\s*k\.?)\s*(\d{1,3})\b/i);
  if (skNumMatch) {
    return { number: Number(skNumMatch[1]), kind: 'sk', raw: skNumMatch[0].trim() };
  }

  const otHeMatch = clean.match(/(?:אות|א['׳])\s*([\u0590-\u05FF]{1,3}["״׳']?)/);
  if (otHeMatch) {
    const n = hebrewNumeralToInt(otHeMatch[1]);
    if (n !== null) return { number: n, kind: 'ot', raw: otHeMatch[0].trim() };
  }
  const otNumMatch = clean.match(/\bot\s*(\d{1,3})\b/i);
  if (otNumMatch) {
    return { number: Number(otNumMatch[1]), kind: 'ot', raw: otNumMatch[0].trim() };
  }

  const colonMatch = clean.match(/\b\d{1,4}:(\d{1,3})(?::\d{1,3})?\b/);
  if (colonMatch) {
    return { number: Number(colonMatch[1]), kind: 'colon', raw: `:${colonMatch[1]}` };
  }
  return null;
}

export interface AttributionValidationResult {
  ok: boolean;
  reason?: 'wrong_work' | 'wrong_seif_katan' | undefined;
  expectedWork?: TorahWorkFamily | undefined;
  claimedWork?: TorahWorkFamily | undefined;
  expectedSubSection?: number | undefined;
  claimedSubSection?: number | undefined;
}

/**
 * Verifies that a claimed work/reference/subsection (e.g. "Mishnah Berurah 263:1, ס״ק ה׳"
 * or "Eliyah Rabbah 263:1, אות ג׳") actually matches the retrieved verified source.
 * Prevents misattributing Eliyah Rabbah to Mishnah Berurah or citing a wrong סעיף קטן / אות.
 */
export function validateWorkAndSubSectionAttribution(params: {
  claimedRef?: string | undefined;
  claimedAuthority?: string | undefined;
  sourceCanonicalRef: string;
  sourceHeRef?: string | undefined;
  sourceSeifKatan?: string | undefined;
  sourceSeif?: string | undefined;
}): AttributionValidationResult {
  const expectedWork = detectCanonicalWorkFamily(
    `${params.sourceCanonicalRef} ${params.sourceHeRef || ''}`,
  );
  const claimedWork = detectCanonicalWorkFamily(
    `${params.claimedRef || ''} ${params.claimedAuthority || ''}`,
  );

  if (
    expectedWork !== 'other' &&
    claimedWork !== 'other' &&
    expectedWork !== claimedWork
  ) {
    return {
      ok: false,
      reason: 'wrong_work',
      expectedWork,
      claimedWork,
    };
  }

  // Only enforce strict subsection checks when an explicit reference/seifKatan/ot is claimed
  const claimedSub = extractSubSectionNumber(params.claimedRef);
  if (claimedSub) {
    const expectedSub =
      extractSubSectionNumber(params.sourceSeifKatan) ??
      extractSubSectionNumber(params.sourceCanonicalRef) ??
      (params.sourceSeif && /^\d+$/.test(params.sourceSeif)
        ? { number: Number(params.sourceSeif), kind: 'colon' as const, raw: `:${params.sourceSeif}` }
        : null);

    if (expectedSub && claimedSub.number !== expectedSub.number) {
      // Special allowance: commentary `263:1, ס״ק ה׳` extracts `5` (because `ס״ק` wins over `:1`),
      // which matches `Mishnah Berurah 263:5` (`5`). A wrong `ס״ק` like `263:1, ס״ק א׳` (`1`) fails vs `5`.
      // Likewise, `Mishnah Berurah 263:1` (no `ס״ק`) extracts `1`, which fails vs `263:5` (`5`).
      return {
        ok: false,
        reason: 'wrong_seif_katan',
        expectedWork,
        claimedWork,
        expectedSubSection: expectedSub.number,
        claimedSubSection: claimedSub.number,
      };
    }
  }

  return { ok: true, expectedWork, claimedWork };
}

/**
 * Returns true if a quote/claim strongly contains distinctive Eliyah Rabbah 263:3 text
 * ("שבעה נרות" / "עשרה נרות") while attributed to Mishnah Berurah or Shulchan Arukh.
 */
export function hasCrossWorkTextMismatch(params: {
  sourceCanonicalRef: string;
  quotedOrClaimedText?: string | undefined;
}): boolean {
  const work = detectCanonicalWorkFamily(params.sourceCanonicalRef);
  const text = (params.quotedOrClaimedText || '').replace(/[\u0591-\u05C7]/g, '');
  if (!text) return false;

  // Eliyah Rabbah OC 263:1 אות ג׳ (Sefaria 263:3) distinctive wording about 7 or 10 candles
  const hasEliyahRabbahSevenTen =
    /(?:שבעה\s+נרות[\s\S]{0,40}עשרה|ויש\s+נוהגים\s+להדליק\s+שבעה|אליהו?\s+רבה)/i.test(text);
  if (hasEliyahRabbahSevenTen && (work === 'mishnah_berurah' || work === 'shulchan_arukh')) {
    return true;
  }

  // Mishnah Berurah OC 263:1 ס״ק ה׳ (Sefaria 263:5) distinctive braided wax candles / מנהג הגון wording
  const hasMbBraidedMinhagHagun =
    /(?:שני\s+נרות\s+קלועים\s+ביחד|ומנהג\s+הגון\s+הוא|מנהג\s+הגון)/i.test(text);
  if (hasMbBraidedMinhagHagun && (work === 'eliyah_rabbah' || work === 'kaf_hachayim')) {
    return true;
  }

  return false;
}

