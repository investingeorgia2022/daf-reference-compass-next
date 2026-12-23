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
  /\b(?:mishnah\s+berurah|bi'?ur\s+halachah|kaf\s+hachaim|be'?er\s+hetev|taz|magen\s+avraham|shach|pitchei\s+teshuvah|aruch\s+hashulchan|shulchan\s+arukh\s+harav|tur|beit\s+yosef|mishneh\s+torah|yabia\s+omer|igrot\s+moshe)\b|משנה\s+ברורה|ביאור\s+הלכה|כף\s+החיים|ט["״]ז|מגן\s+אברהם|ש["״]ך|ערוך\s+השולחן|יביע\s+אומר|אגרות\s+משה/i;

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
}): SegmentedPassage {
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
  };
  maxExcerptLen?: number | undefined;
}): EntryAttributionResolution {
  const maxLen = params.maxExcerptLen ?? 420;
  const seg = classifyAndSegmentSourcePassage({
    canonicalRef: params.citation.canonicalRef,
    author: params.citation.author,
    book: params.citation.book,
    heText: params.citation.heText,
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
