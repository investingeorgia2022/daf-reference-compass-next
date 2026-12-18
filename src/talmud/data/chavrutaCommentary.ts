// @ts-nocheck
import type {
  ChavrutaDafDataset,
  ChavrutaDafPassage,
  SefariaCommentaryItem,
  TalmudSentence,
} from '../types/talmud';
import taanit6aJson from './chavruta/taanit-6a.json';
import legacyDapimJson from './chavruta/legacy-dapim.json';

export interface ChavrutaTextToken {
  type: 'text' | 'footnote';
  value: string;
}

export interface LoadedChavrutaDaf {
  key: string;
  hasDataset: boolean;
  isFallback: boolean;
  isLoading?: boolean;
  sourceTier?: 'curated' | 'torat-emet' | 'sefaria-biur' | 'fallback';
  sourceLabelHe?: string;
  titleHe: string;
  subtitleHe?: string;
  headerNoteHe?: string;
  items: TalmudSentence[];
}

export interface LiveChavrutaPayload extends ChavrutaDafDataset {
  sourceTier: 'torat-emet' | 'sefaria-biur';
  sourceLabelHe: string;
}

const ALL_DATASETS: ChavrutaDafDataset[] = [
  taanit6aJson as ChavrutaDafDataset,
  ...(legacyDapimJson as ChavrutaDafDataset[]),
];

export function normalizeChavrutaKey(tractateId: string, dafId: string): string {
  const cleanTr = String(tractateId || '')
    .trim()
    .replace(/[\s-]+/g, '_');
  const cleanDaf = String(dafId || '')
    .trim()
    .toLowerCase();
  return `${cleanTr.toLowerCase()}:${cleanDaf}`;
}

const DATASET_BY_NORMALIZED_KEY = new Map<string, ChavrutaDafDataset>();
for (const ds of ALL_DATASETS) {
  if (!ds?.tractateId || !ds?.dafId) continue;
  DATASET_BY_NORMALIZED_KEY.set(normalizeChavrutaKey(ds.tractateId, ds.dafId), ds);
}

const LIVE_MEMORY_CACHE = new Map<string, LiveChavrutaPayload>();
const LIVE_INFLIGHT = new Map<string, Promise<LiveChavrutaPayload | null>>();
const LIVE_STORAGE_KEY = 'talmud_chavruta_live_cache_v1';
const MAX_LOCAL_CACHE_ENTRIES = 8;

function readLocalChavrutaCache(normKey: string): LiveChavrutaPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, LiveChavrutaPayload>;
    const hit = parsed && typeof parsed === 'object' ? parsed[normKey] : null;
    return hit && Array.isArray(hit.passages) && hit.passages.length > 0 ? hit : null;
  } catch {
    return null;
  }
}

function writeLocalChavrutaCache(normKey: string, payload: LiveChavrutaPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LIVE_STORAGE_KEY);
    const parsed: Record<string, LiveChavrutaPayload> =
      raw && typeof JSON.parse(raw) === 'object' ? JSON.parse(raw) : {};
    delete parsed[normKey];
    const entries = Object.entries(parsed).slice(-(MAX_LOCAL_CACHE_ENTRIES - 1));
    const next: Record<string, LiveChavrutaPayload> = Object.fromEntries(entries);
    next[normKey] = payload;
    window.localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getCachedLiveChavruta(
  tractateId: string,
  dafId: string
): LiveChavrutaPayload | null {
  const normKey = normalizeChavrutaKey(tractateId, dafId);
  const mem = LIVE_MEMORY_CACHE.get(normKey);
  if (mem) return mem;
  const local = readLocalChavrutaCache(normKey);
  if (local) {
    LIVE_MEMORY_CACHE.set(normKey, local);
    return local;
  }
  return null;
}

export async function fetchLiveChavrutaForDaf(
  tractateId: string,
  dafId: string,
  signal?: AbortSignal
): Promise<LiveChavrutaPayload | null> {
  const normKey = normalizeChavrutaKey(tractateId, dafId);
  const cached = getCachedLiveChavruta(tractateId, dafId);
  if (cached) return cached;

  const inflight = LIVE_INFLIGHT.get(normKey);
  if (inflight) return inflight;

  const task = (async (): Promise<LiveChavrutaPayload | null> => {
    try {
      const url = `/api/talmud/chavruta-text?tractate=${encodeURIComponent(
        tractateId
      )}&daf=${encodeURIComponent(dafId)}`;
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      const json = (await res.json()) as LiveChavrutaPayload;
      if (!json || !Array.isArray(json.passages) || json.passages.length === 0) {
        return null;
      }
      LIVE_MEMORY_CACHE.set(normKey, json);
      writeLocalChavrutaCache(normKey, json);
      return json;
    } catch {
      return null;
    } finally {
      LIVE_INFLIGHT.delete(normKey);
    }
  })();

  LIVE_INFLIGHT.set(normKey, task);
  return task;
}

function passageToTalmudSentence(
  passage: ChavrutaDafPassage,
  dataset: ChavrutaDafDataset
): TalmudSentence {
  const paragraphs = Array.isArray(passage.paragraphsHe)
    ? passage.paragraphsHe.filter((p) => typeof p === 'string' && p.trim().length > 0)
    : [];
  const joinedHe = paragraphs.join('\n\n');
  return {
    id: passage.id,
    source: 'chavruta',
    dibburHamatchil: `חברותא • ${passage.dibburHamatchil}`,
    commentatorNameHe: 'פירוש חברותא',
    commentatorNameKa: 'ხავრუთა (חברותא — გემარის ახსნა)',
    hebrewText: joinedHe,
    translationHe: passage.translationHe || joinedHe,
    translationKa: passage.translationKa || '',
    explanationKa: passage.explanationKa || '',
    explanationHe: passage.explanationHe || dataset.subtitleHe || joinedHe,
    chavrutaFootnotes: Array.isArray(passage.footnotes) ? passage.footnotes : [],
    chavrutaParagraphsHe: paragraphs,
    chavrutaSourcePhraseHe: passage.sourcePhraseHe,
    chavrutaSection: passage.section || 'gemara',
    chavrutaHasDataset: true,
    chavrutaIsFallback: false,
  };
}

export const BUILTIN_CHAVRUTA_COMMENTARY: Record<string, TalmudSentence[]> = ALL_DATASETS.reduce(
  (acc, ds) => {
    const key = ds.key || `${ds.tractateId}:${ds.dafId}`;
    acc[key] = (ds.passages || []).map((p) => passageToTalmudSentence(p, ds));
    return acc;
  },
  {} as Record<string, TalmudSentence[]>
);

/**
 * Splits a Chavruta Hebrew paragraph into plain text segments and inline footnote marker tokens (`[1]`, `[258]`, `[א]`).
 */
export function parseChavrutaParagraphTokens(text: string): ChavrutaTextToken[] {
  const raw = String(text || '');
  if (!raw) return [];
  const pattern = /\[([0-9]{1,4}|[א-ת]{1,3})\]/g;
  const tokens: ChavrutaTextToken[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', value: raw.slice(lastIdx, match.index) });
    }
    tokens.push({ type: 'footnote', value: match[1] });
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < raw.length) {
    tokens.push({ type: 'text', value: raw.slice(lastIdx) });
  }
  return tokens;
}

export function hasBuiltinChavrutaDataset(tractateId: string, dafId: string): boolean {
  return (
    DATASET_BY_NORMALIZED_KEY.has(normalizeChavrutaKey(tractateId, dafId)) ||
    Boolean(getCachedLiveChavruta(tractateId, dafId))
  );
}

export function loadChavrutaForDaf(
  tractateId: string,
  dafId: string,
  gemaraSentences: TalmudSentence[] = [],
  allCommentaries: SefariaCommentaryItem[] = [],
  liveOverride?: LiveChavrutaPayload | null
): LoadedChavrutaDaf {
  const normKey = normalizeChavrutaKey(tractateId, dafId);
  const dataset = DATASET_BY_NORMALIZED_KEY.get(normKey);
  const liveDataset = liveOverride || getCachedLiveChavruta(tractateId, dafId);

  const steinsaltzItems: TalmudSentence[] = (allCommentaries || [])
    .filter(
      (c) =>
        c?.commentatorEn?.toLowerCase().includes('steinsaltz') ||
        c?.commentatorHe?.includes('שטיינזלץ') ||
        c?.commentatorHe?.includes('ביאור')
    )
    .map((c, idx): TalmudSentence => ({
      id: `chav-sef-${tractateId}-${dafId}-${idx + 1}`,
      source: 'chavruta',
      dibburHamatchil: c.anchorText
        ? `חברותא / ביאור • ${c.anchorText}`
        : `חברותא / ביאור על הדף (${idx + 1})`,
      commentatorNameHe: 'פירוש חברותא / ביאור',
      commentatorNameKa: 'ხავრუთა — გემარის გაშლილი ახსნა (חברותא)',
      hebrewText: c.he,
      translationHe: c.he,
      translationKa:
        c.translationKa || `ხავრუთას განმარტება გემარის მუხლზე (${c.heRef || c.ref}).`,
      explanationKa: `ხავრუთას ნაბიჯ-ნაბიჯ ახსნა გემარის სუგიაზე (${c.heRef || c.ref}).`,
      explanationHe: c.he,
      chavrutaParagraphsHe: c.he ? [c.he] : [],
      chavrutaFootnotes: [],
      chavrutaSourcePhraseHe: c.anchorText,
      chavrutaSection: 'gemara',
      chavrutaHasDataset: Boolean(dataset || liveDataset),
      chavrutaIsFallback: !(dataset || liveDataset),
    }));

  // Curated Taanit 6a and full curated datasets take immediate priority; if live full Torat Emet
  // has richer complete coverage beyond starter snippets (e.g. any other tractate/daf or Taanit full),
  // expose authentic passages while retaining curated lead commentary when curated has full notes.
  if (dataset) {
    const curated = (dataset.passages || []).map((p) => passageToTalmudSentence(p, dataset));
    if (liveDataset && liveDataset.passages.length > curated.length + 3) {
      const liveItems = liveDataset.passages.map((p) => passageToTalmudSentence(p, liveDataset));
      return {
        key: liveDataset.key || `${tractateId}:${dafId}`,
        hasDataset: true,
        isFallback: false,
        sourceTier: liveDataset.sourceTier,
        sourceLabelHe: liveDataset.sourceLabelHe,
        titleHe: liveDataset.titleHe,
        subtitleHe: liveDataset.subtitleHe,
        headerNoteHe: liveDataset.headerNoteHe,
        items: [...curated, ...liveItems.filter((l) => !curated.some((c) => c.id === l.id))],
      };
    }
    return {
      key: dataset.key || `${tractateId}:${dafId}`,
      hasDataset: true,
      isFallback: false,
      sourceTier: 'curated',
      sourceLabelHe: 'פירוש חברותא',
      titleHe: dataset.titleHe,
      subtitleHe: dataset.subtitleHe,
      headerNoteHe: dataset.headerNoteHe,
      items: [...curated, ...steinsaltzItems],
    };
  }

  if (liveDataset && liveDataset.passages.length > 0) {
    const liveItems = liveDataset.passages.map((p) => passageToTalmudSentence(p, liveDataset));
    return {
      key: liveDataset.key || `${tractateId}:${dafId}`,
      hasDataset: true,
      isFallback: false,
      sourceTier: liveDataset.sourceTier,
      sourceLabelHe: liveDataset.sourceLabelHe,
      titleHe: liveDataset.titleHe,
      subtitleHe: liveDataset.subtitleHe,
      headerNoteHe: liveDataset.headerNoteHe,
      items: liveItems,
    };
  }

  if (steinsaltzItems.length > 0) {
    return {
      key: `${tractateId}:${dafId}`,
      hasDataset: true,
      isFallback: false,
      sourceTier: 'sefaria-biur',
      sourceLabelHe: 'ביאור ספריא',
      titleHe: `פירוש חברותא / ביאור • ${tractateId} ${dafId}`,
      headerNoteHe: 'מוצג ביאור הדף הזמין ממקור ספריא.',
      items: steinsaltzItems,
    };
  }

  const safeGemara = Array.isArray(gemaraSentences) ? gemaraSentences : [];
  const fallbackItems: TalmudSentence[] = safeGemara.map((g, idx) => {
    const heRaw = g.hebrewText || g.hebrew || '';
    const snippet = heRaw.split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
    const elulHe = `לשון הגמרא וביאור כללי: ${heRaw} — קטע זה מבאר את המשך השקלא וטריא בדף ${dafId}.`;
    return {
      id: `chav-dyn-${tractateId}-${dafId}-${idx + 1}`,
      source: 'chavruta',
      dibburHamatchil: snippet
        ? `חברותא (כללי) • שלב ${idx + 1}: ${snippet}`
        : `חברותא (כללי) • שלב ${idx + 1}`,
      commentatorNameHe: 'פירוש חברותא (מצב גיבוי)',
      commentatorNameKa: 'ხავრუთა — სუგიის მიმოხილვა',
      hebrewText: elulHe,
      translationHe: g.translationHe || heRaw,
      translationKa: `ხავრუთას მიმოხილვა (ნაბიჯი ${idx + 1}): ${
        g.translationKa || g.explanationKa || ''
      }`,
      explanationKa: `ხავრუთას სასწავლო ანალიზი: ${g.explanationKa || g.translationKa || ''}`,
      explanationHe: g.explanationHe || heRaw,
      chavrutaParagraphsHe: [elulHe],
      chavrutaFootnotes: [],
      chavrutaSourcePhraseHe: heRaw,
      chavrutaSection: 'gemara',
      chavrutaHasDataset: false,
      chavrutaIsFallback: true,
    };
  });

  return {
    key: `${tractateId}:${dafId}`,
    hasDataset: false,
    isFallback: true,
    sourceTier: 'fallback',
    titleHe: `פירוש חברותא • ${tractateId} ${dafId}`,
    headerNoteHe:
      'פירוש חברותא המלא לדף זה טרם נטען. ניתן לעיין ברצף הגמרא כאן או לטעון מחדש עם חיבור לרשת.',
    items: fallbackItems,
  };
}

export function getChavrutaCommentaryForDaf(
  tractateId: string,
  dafId: string,
  gemaraSentences: TalmudSentence[] = [],
  allCommentaries: SefariaCommentaryItem[] = [],
  liveOverride?: LiveChavrutaPayload | null
): TalmudSentence[] {
  return loadChavrutaForDaf(tractateId, dafId, gemaraSentences, allCommentaries, liveOverride)
    .items;
}

const CHAVRUTA_STOP_TOKENS = new Set([
  'את',
  'על',
  'של',
  'לא',
  'או',
  'אם',
  'כי',
  'זה',
  'כל',
  'בו',
  'לו',
  'לה',
  'הוא',
  'היא',
  'אל',
  'מן',
  'עד',
  'אין',
  'יש',
  'גמ',
  'גמרא',
  'מתני',
  'מתניתין',
]);

function normalizeAnchorTokens(raw: string): string[] {
  const cleaned = String(raw || '')
    .replace(/\[[^\]]{1,8}\]/g, ' ')
    .replace(/[\u0591-\u05C7"״׳'.:,;?!()[\]{}\-–—/\\]/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => /[\u05D0-\u05EA]/.test(w) && w.length >= 2 && !CHAVRUTA_STOP_TOKENS.has(w));
}

function stripLeadingHePrefix(token: string): string {
  if (token.length <= 3) return token;
  return token.replace(/^(וב|דב|שב|מה|וה|ול|וכ|ומ|ה|ו|ב|ל|מ|ד|כ|ש)/, '');
}

export function extractChavrutaAnchorSnippetHe(item: TalmudSentence | null | undefined): string {
  if (!item) return '';
  const sourcePhrase = String(item.chavrutaSourcePhraseHe || '')
    .replace(/\[[^\]]{1,8}\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (sourcePhrase.length >= 4) return sourcePhrase.slice(0, 220);

  const dh = String(item.dibburHamatchil || '')
    .replace(/^(חברותא[^•]*•\s*(?:שלב\s*\d+:?\s*)?|ד״ה\s*)/, '')
    .replace(/\[[^\]]{1,8}\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (dh.length >= 4) return dh.slice(0, 180);

  const fallbackHe = String(item.hebrewText || item.translationHe || '')
    .replace(/\[[^\]]{1,8}\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return fallbackHe.split(/\s+/).slice(0, 12).join(' ');
}

export function findMatchingChavrutaPassageId(
  items: TalmudSentence[],
  dafQueryHe: string
): string | null {
  if (!items || items.length === 0) return null;
  const queryTokens = normalizeAnchorTokens(dafQueryHe);
  if (queryTokens.length === 0) return null;

  const queryNormSet = new Set<string>();
  const queryStemSet = new Set<string>();
  for (const t of queryTokens) {
    queryNormSet.add(t);
    const stem = stripLeadingHePrefix(t);
    if (stem.length >= 2) queryStemSet.add(stem);
  }

  let bestId: string | null = null;
  let bestScore = 0;

  for (const item of items) {
    const primaryHe = `${item.chavrutaSourcePhraseHe || ''} ${item.dibburHamatchil || ''}`.trim();
    const fullHe = `${primaryHe} ${(item.chavrutaParagraphsHe || []).join(' ') || item.hebrewText || ''}`;

    const primaryTokens = normalizeAnchorTokens(primaryHe);
    const fullTokens = normalizeAnchorTokens(fullHe);
    if (fullTokens.length === 0) continue;

    let score = 0;
    const seenPrimary = new Set<string>();
    for (const pt of primaryTokens) {
      const stem = stripLeadingHePrefix(pt);
      if (queryNormSet.has(pt) && !seenPrimary.has(pt)) {
        seenPrimary.add(pt);
        score += 4.5;
      } else if (stem.length >= 3 && queryStemSet.has(stem) && !seenPrimary.has(stem)) {
        seenPrimary.add(stem);
        score += 2.5;
      }
    }

    const seenBody = new Set<string>();
    for (const bt of fullTokens) {
      const stem = stripLeadingHePrefix(bt);
      if (queryNormSet.has(bt) && !seenBody.has(bt)) {
        seenBody.add(bt);
        score += 1.6;
      } else if (stem.length >= 3 && queryStemSet.has(stem) && !seenBody.has(stem)) {
        seenBody.add(stem);
        score += 0.9;
      }
    }

    // Bigram consecutive bonus for multi-word quote alignment
    for (let i = 0; i < queryTokens.length - 1; i++) {
      const a = queryTokens[i];
      const b = queryTokens[i + 1];
      if (primaryHe.includes(`${a} ${b}`)) {
        score += 6;
      } else if (fullHe.includes(`${a} ${b}`)) {
        score += 2.5;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = item.id;
    }
  }

  return bestScore >= 2.5 ? bestId : null;
}
