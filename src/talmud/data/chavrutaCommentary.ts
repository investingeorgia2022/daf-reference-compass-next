// @ts-nocheck
import type {
  ChavrutaDafDataset,
  ChavrutaDafPassage,
  SefariaCommentaryItem,
  TalmudSentence,
} from '../types/talmud';
import taanit6aJson from './chavruta/taanit-6a.json';
import legacyDapimJson from './chavruta/legacy-dapim.json';
import {
  abbreviationSpan,
  matchTokenAt,
  normalizeHebrewWord as dhNormalizeHebrewWord,
  wordsMatch,
} from '../utils/dibburHamatchilMatcher';

export interface ChavrutaTextToken {
  type: 'text' | 'footnote';
  value: string;
}

export interface ChavrutaRichTextToken {
  type: 'text' | 'gemara-quote' | 'footnote';
  value: string;
}

export interface ChavrutaQuoteMatchOptions {
  gemaraQuotesHe?: string[] | undefined;
  sourcePhraseHe?: string | undefined;
  gemaraSentences?: TalmudSentence[] | undefined;
}

export interface ChavrutaPreparedQuoteSources {
  explicitQuoteTokenLists: Array<{ raw: string; tokens: string[] }>;
  sourcePhraseTokens: string[];
  gemaraSentenceTokenLists: string[][];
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
    ...(Array.isArray(passage.gemaraQuotesHe) && passage.gemaraQuotesHe.length > 0
      ? { chavrutaGemaraQuotesHe: passage.gemaraQuotesHe }
      : {}),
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

interface RawHebrewWordSpan {
  start: number;
  end: number;
  norm: string;
  inBrackets: boolean;
  isContent: boolean;
}

function tokenizeHebrewWordSpans(raw: string): RawHebrewWordSpan[] {
  const spans: RawHebrewWordSpan[] = [];
  const wordRe = /\S+/g;
  let bracketDepth = 0;
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(raw)) !== null) {
    const token = m[0];
    const start = m.index;
    const end = start + token.length;
    const opens = (token.match(/\[/g) || []).length;
    const closes = (token.match(/\]/g) || []).length;
    const inBrackets = bracketDepth > 0 || opens > 0;
    const norm = dhNormalizeHebrewWord(
      token.replace(/^[.:,;?!()[\]{}\-–—"״'׳]+|[.:,;?!()[\]{}\-–—"״'׳]+$/g, '')
    );
    const hasHe = /[\u05D0-\u05EA]/.test(norm);
    const isContent = hasHe && norm.length >= 2 && !CHAVRUTA_STOP_TOKENS.has(norm);
    spans.push({
      start,
      end,
      norm: hasHe ? norm : '',
      inBrackets,
      isContent,
    });
    bracketDepth = Math.max(0, bracketDepth + opens - closes);
  }
  return spans;
}

function matchSpanRunAt(
  spans: RawHebrewWordSpan[],
  startIdx: number,
  srcTokens: string[],
  srcStartIdx: number,
  quoted: boolean[]
): { spanCount: number; srcCount: number; contentCount: number } {
  const normList = spans.map((s) => s.norm);
  let pi = startIdx;
  let si = srcStartIdx;
  let contentCount = 0;

  while (pi < spans.length && si < srcTokens.length) {
    const sp = spans[pi]!;
    if (quoted[pi] || sp.inBrackets || !sp.norm) break;
    const sTok = srcTokens[si]!;

    if (tokenPairMatches(sp.norm, sTok)) {
      if (sp.isContent) contentCount++;
      pi++;
      si++;
      continue;
    }

    const fwdAbbr = matchTokenAt(sp.norm, srcTokens, si);
    if (fwdAbbr > 0 && si + fwdAbbr <= srcTokens.length) {
      if (sp.isContent) contentCount++;
      pi++;
      si += fwdAbbr;
      continue;
    }

    const revAbbr = abbreviationSpan(sTok, normList, pi);
    if (revAbbr > 0 && pi + revAbbr <= spans.length) {
      let ok = true;
      let addedContent = 0;
      for (let k = 0; k < revAbbr; k++) {
        const sub = spans[pi + k]!;
        if (quoted[pi + k] || sub.inBrackets || !sub.norm) {
          ok = false;
          break;
        }
        if (sub.isContent) addedContent++;
      }
      if (!ok) break;
      contentCount += addedContent;
      pi += revAbbr;
      si++;
      continue;
    }

    break;
  }

  return {
    spanCount: pi - startIdx,
    srcCount: si - srcStartIdx,
    contentCount,
  };
}

/**
 * Prepares normalized source token arrays once per passage so paragraph rendering
 * stays fast on mobile devices while matching authentic quotes and aligned clauses.
 */
export function prepareChavrutaQuoteSources(
  options: ChavrutaQuoteMatchOptions | undefined
): ChavrutaPreparedQuoteSources {
  const explicitQuoteTokenLists: Array<{ raw: string; tokens: string[] }> = [];
  const seenExplicit = new Set<string>();
  const rawQuotes = Array.isArray(options?.gemaraQuotesHe) ? options!.gemaraQuotesHe! : [];
  for (const q of rawQuotes) {
    const clean = String(q || '')
      .replace(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const tokens = normalizeAnchorTokens(clean);
    if (tokens.length === 0 || seenExplicit.has(clean)) continue;
    seenExplicit.add(clean);
    explicitQuoteTokenLists.push({ raw: clean, tokens });
  }
  explicitQuoteTokenLists.sort((a, b) => b.tokens.length - a.tokens.length || b.raw.length - a.raw.length);

  const sourcePhraseTokens = normalizeAnchorTokens(String(options?.sourcePhraseHe || ''));
  const gemaraSentenceTokenLists: string[][] = [];
  if (Array.isArray(options?.gemaraSentences)) {
    for (const s of options!.gemaraSentences!) {
      const toks = normalizeAnchorTokens(String(s?.hebrewText || s?.hebrew || ''));
      if (toks.length >= 2) {
        gemaraSentenceTokenLists.push(toks);
      }
    }
  }

  return {
    explicitQuoteTokenLists,
    sourcePhraseTokens,
    gemaraSentenceTokenLists,
  };
}

function splitTextSegmentWithQuoteSpans(
  rawText: string,
  prepared: ChavrutaPreparedQuoteSources,
  cursorState: { sourcePhraseCursor: number }
): ChavrutaRichTextToken[] {
  if (!rawText) return [];
  const hasAnySource =
    prepared.explicitQuoteTokenLists.length > 0 ||
    prepared.sourcePhraseTokens.length >= 2 ||
    prepared.gemaraSentenceTokenLists.length > 0;
  if (!hasAnySource || !/[\u05D0-\u05EA]/.test(rawText)) {
    return [{ type: 'text', value: rawText }];
  }

  const spans = tokenizeHebrewWordSpans(rawText);
  if (spans.length === 0) return [{ type: 'text', value: rawText }];
  const quoted = new Array<boolean>(spans.length).fill(false);

  // Layer 1: Exact authentic bold quote spans (e.g. Torat Emet <b font-size:20px>)
  if (prepared.explicitQuoteTokenLists.length > 0) {
    for (const entry of prepared.explicitQuoteTokenLists) {
      if (entry.tokens.length < 2) {
        const single = entry.tokens[0] || '';
        const lettersOnly = single.replace(/[^\u05D0-\u05EA]/g, '');
        if (lettersOnly.length < 4 || CHAVRUTA_STOP_TOKENS.has(single)) continue;
        const confirmedInSource =
          prepared.sourcePhraseTokens.some((t) => tokenPairMatches(t, single)) ||
          prepared.gemaraSentenceTokenLists.some((list) => list.some((t) => tokenPairMatches(t, single)));
        if (!confirmedInSource) continue;
      }
      for (let i = 0; i < spans.length; i++) {
        if (quoted[i] || spans[i]!.inBrackets || !spans[i]!.norm) continue;
        const res = matchSpanRunAt(spans, i, entry.tokens, 0, quoted);
        if (res.srcCount === entry.tokens.length && res.spanCount >= 1) {
          for (let k = i; k < i + res.spanCount; k++) quoted[k] = true;
          i += res.spanCount - 1;
        }
      }
    }
  }

  // Layer 2: Monotonic forward alignment against passage sourcePhraseHe so repeated explanatory
  // phrases after "דהיינו" do not false-highlight after the real quote has already been consumed.
  if (prepared.sourcePhraseTokens.length >= 2) {
    const src = prepared.sourcePhraseTokens;
    for (let i = 0; i < spans.length; i++) {
      if (quoted[i] || spans[i]!.inBrackets || !spans[i]!.norm) continue;
      let best: { spanCount: number; srcIdx: number; srcCount: number; contentCount: number } | null = null;

      // Prefer matches starting at or after the forward cursor
      for (let sIdx = cursorState.sourcePhraseCursor; sIdx < src.length; sIdx++) {
        const res = matchSpanRunAt(spans, i, src, sIdx, quoted);
        const qualifies =
          res.spanCount >= 2 && (res.contentCount >= 2 || (res.spanCount >= 3 && res.contentCount >= 1));
        if (!qualifies) continue;
        if (
          !best ||
          res.spanCount > best.spanCount ||
          (res.spanCount === best.spanCount && sIdx < best.srcIdx)
        ) {
          best = { spanCount: res.spanCount, srcIdx: sIdx, srcCount: res.srcCount, contentCount: res.contentCount };
        }
      }

      // Allow strong out-of-order matches (>= 4 words) only when they stay fully before the cursor
      if (!best && cursorState.sourcePhraseCursor > 0) {
        for (let sIdx = 0; sIdx < cursorState.sourcePhraseCursor; sIdx++) {
          const res = matchSpanRunAt(spans, i, src, sIdx, quoted);
          if (
            res.spanCount >= 4 &&
            res.contentCount >= 3 &&
            sIdx + res.srcCount <= cursorState.sourcePhraseCursor
          ) {
            if (!best || res.spanCount > best.spanCount) {
              best = { spanCount: res.spanCount, srcIdx: sIdx, srcCount: res.srcCount, contentCount: res.contentCount };
            }
          }
        }
      }

      if (best) {
        for (let k = i; k < i + best.spanCount; k++) quoted[k] = true;
        if (best.srcIdx >= cursorState.sourcePhraseCursor) {
          cursorState.sourcePhraseCursor = best.srcIdx + best.srcCount;
        }
        i += best.spanCount - 1;
      }
    }
  }

  // Layer 3: Fallback alignment against daf Gemara sentences when no explicit source phrase matched
  // (requires >= 3 consecutive matching words and >= 2 content words to avoid noisy short overlaps).
  if (prepared.explicitQuoteTokenLists.length === 0 && prepared.gemaraSentenceTokenLists.length > 0) {
    for (let i = 0; i < spans.length; i++) {
      if (quoted[i] || spans[i]!.inBrackets || !spans[i]!.norm) continue;
      let bestSpanCount = 0;
      for (const sentTokens of prepared.gemaraSentenceTokenLists) {
        for (let sIdx = 0; sIdx < sentTokens.length; sIdx++) {
          const res = matchSpanRunAt(spans, i, sentTokens, sIdx, quoted);
          if (res.spanCount >= 3 && res.contentCount >= 2 && res.spanCount > bestSpanCount) {
            bestSpanCount = res.spanCount;
          }
        }
      }
      if (bestSpanCount >= 3) {
        for (let k = i; k < i + bestSpanCount; k++) quoted[k] = true;
        i += bestSpanCount - 1;
      }
    }
  }

  // Build exact character-preserving output tokens so punctuation & spacing stay untouched
  const out: ChavrutaRichTextToken[] = [];
  let charPos = 0;
  let i = 0;
  while (i < spans.length) {
    if (!quoted[i]) {
      i++;
      continue;
    }
    const runStart = spans[i]!.start;
    let runEndIdx = i;
    while (runEndIdx + 1 < spans.length && quoted[runEndIdx + 1]) {
      runEndIdx++;
    }
    const runEnd = spans[runEndIdx]!.end;
    if (runStart > charPos) {
      out.push({ type: 'text', value: rawText.slice(charPos, runStart) });
    }
    out.push({ type: 'gemara-quote', value: rawText.slice(runStart, runEnd) });
    charPos = runEnd;
    i = runEndIdx + 1;
  }
  if (charPos < rawText.length) {
    out.push({ type: 'text', value: rawText.slice(charPos) });
  }
  return out;
}

/**
 * Splits a Chavruta Hebrew paragraph into plain text, inline Gemara quotes, and interactive footnote tokens.
 */
export function parseChavrutaParagraphRichTokens(
  text: string,
  options?: ChavrutaQuoteMatchOptions,
  preparedOverride?: ChavrutaPreparedQuoteSources,
  sharedCursorState?: { sourcePhraseCursor: number }
): ChavrutaRichTextToken[] {
  const baseTokens = parseChavrutaParagraphTokens(text);
  if (baseTokens.length === 0) return [];
  const prepared = preparedOverride || prepareChavrutaQuoteSources(options);
  const cursorState = sharedCursorState || { sourcePhraseCursor: 0 };
  const result: ChavrutaRichTextToken[] = [];
  for (const tok of baseTokens) {
    if (tok.type === 'footnote') {
      result.push(tok);
    } else {
      result.push(...splitTextSegmentWithQuoteSpans(tok.value, prepared, cursorState));
    }
  }
  return result;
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
      ...(c.anchorText ? { chavrutaGemaraQuotesHe: [c.anchorText] } : {}),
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
    .replace(/[.:,;?!()[\]{}\-–—/\\\n\r]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .map((w) => dhNormalizeHebrewWord(w))
    .filter((w) => /[\u05D0-\u05EA]/.test(w) && w.length >= 2);
}

export function buildSearchWordTokens(raw: string): string[] {
  return normalizeAnchorTokens(raw).filter((w) => !CHAVRUTA_STOP_TOKENS.has(w));
}

function stripChavrutaHeadingNoise(raw: string): string {
  return String(raw || '')
    .replace(/^(חברותא[^•]*•\s*(?:שלב\s*\d+:?\s*)?|ד״ה\s*|ד"ה\s*|לשון הגמרא:?\s*|מתניתין:?\s*)/, '')
    .replace(/\[[^\]]{1,8}\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Splits a Chavruta source quote or dibbur-hamatchil on ellipsis/newline/bullet boundaries
 * so separate quoted clauses are matched independently instead of smeared together.
 */
export function splitChavrutaAnchorSegments(raw: string): string[] {
  const cleaned = stripChavrutaHeadingNoise(raw);
  if (!cleaned) return [];
  return cleaned
    .split(/(?:\.{2,}|…+|\r?\n+|•|—\s*(?=(?:ת״ר|ת"ר|ד״א|ד"א|מתני|גמרא)))/)
    .map((seg) =>
      seg
        .replace(/^[\s.:,;?!\-–—]+|[\s.:,;?!\-–—]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
    )
    .filter((seg) => normalizeAnchorTokens(seg).length >= 1);
}

/**
 * Returns ordered candidate anchor phrases for a Chavruta passage:
 * sourcePhraseHe segments first, then dibburHamatchil segments, then opening prose words.
 */
export function extractChavrutaAnchorSegmentsHe(
  item: TalmudSentence | null | undefined
): string[] {
  if (!item) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (seg: string) => {
    const clean = seg.trim().slice(0, 180);
    const key = clean.replace(/\s+/g, ' ');
    if (key.length < 4 || seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  for (const seg of splitChavrutaAnchorSegments(String(item.chavrutaSourcePhraseHe || ''))) {
    pushUnique(seg);
  }
  for (const seg of splitChavrutaAnchorSegments(String(item.dibburHamatchil || ''))) {
    pushUnique(seg);
  }

  if (out.length === 0) {
    const fallbackHe = stripChavrutaHeadingNoise(String(item.hebrewText || item.translationHe || ''));
    const opening = fallbackHe.split(/\s+/).slice(0, 12).join(' ');
    if (opening) pushUnique(opening);
  }
  return out;
}

export function extractChavrutaAnchorSnippetHe(item: TalmudSentence | null | undefined): string {
  const segments = extractChavrutaAnchorSegmentsHe(item);
  if (segments.length > 0) return segments[0]!;
  return '';
}

function tokenPairMatches(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return wordsMatch(a, b);
}

/**
 * Computes the best ordered alignment score between query tokens and target tokens
 * using dibburHamatchilMatcher's canonical wordsMatch/matchTokenAt/abbreviationSpan rules.
 * Handles abbreviations (ת״ר <-> תנו רבנן, ד״א <-> דבר אחר, ר״מ <-> רבי מאיר)
 * and plene/defective Hebrew spelling (רוה <-> רווה) in either direction.
 */
function scoreOrderedPhraseMatch(queryTokens: string[], targetTokens: string[]): {
  score: number;
  matchedCount: number;
  consecutiveBonus: number;
} {
  if (queryTokens.length === 0 || targetTokens.length === 0) {
    return { score: 0, matchedCount: 0, consecutiveBonus: 0 };
  }

  // 1. Sliding contiguous phrase match (strongest signal: preserves exact word order)
  let bestRunScore = 0;
  let bestRunCount = 0;
  for (let startT = 0; startT < targetTokens.length; startT++) {
    let qIdx = 0;
    let tIdx = startT;
    let runMatched = 0;
    let runScore = 0;
    let gaps = 0;

    // Allow matching starting from any token in the first 3 tokens of the query
    for (let startQ = 0; startQ < Math.min(3, queryTokens.length); startQ++) {
      qIdx = startQ;
      tIdx = startT;
      runMatched = 0;
      runScore = 0;
      gaps = 0;
      while (qIdx < queryTokens.length && tIdx < targetTokens.length && gaps <= 2) {
        const qTok = queryTokens[qIdx]!;
        const tTok = targetTokens[tIdx]!;

        // Forward: query token matches 1..N target tokens (e.g., ת״ר -> תנו רבנן)
        const forwardSpan = matchTokenAt(qTok, targetTokens, tIdx);
        if (forwardSpan > 0) {
          const isStop = CHAVRUTA_STOP_TOKENS.has(qTok) && forwardSpan === 1;
          runMatched += forwardSpan;
          runScore += isStop ? 1.0 : forwardSpan > 1 ? 6.5 : 4.5;
          qIdx += 1;
          tIdx += forwardSpan;
          gaps = 0;
          continue;
        }

        // Reverse: target abbreviation matches 1..N query tokens (e.g., תנו רבנן -> ת״ר)
        const reverseSpan = abbreviationSpan(tTok, queryTokens, qIdx);
        if (reverseSpan > 0) {
          runMatched += reverseSpan;
          runScore += reverseSpan > 1 ? 6.5 : 4.5;
          qIdx += reverseSpan;
          tIdx += 1;
          gaps = 0;
          continue;
        }

        // Tolerate small OCR/marker gap inside target or extra prefix word in query
        if (
          tIdx + 1 < targetTokens.length &&
          tokenPairMatches(qTok, targetTokens[tIdx + 1]!)
        ) {
          tIdx += 1;
          gaps += 1;
        } else if (
          qIdx + 1 < queryTokens.length &&
          tokenPairMatches(queryTokens[qIdx + 1]!, tTok)
        ) {
          qIdx += 1;
          gaps += 1;
        } else {
          break;
        }
      }

      if (runScore > bestRunScore) {
        bestRunScore = runScore;
        bestRunCount = runMatched;
      }
    }
  }

  // 2. Unique content-token overlap (secondary signal when OCR dropped/reordered words)
  const contentQuery = queryTokens.filter((w) => !CHAVRUTA_STOP_TOKENS.has(w));
  const usedTarget = new Set<number>();
  let overlapScore = 0;
  let overlapCount = 0;
  for (const qt of contentQuery) {
    let foundIdx = -1;
    let pts = 0;
    for (let ti = 0; ti < targetTokens.length; ti++) {
      if (usedTarget.has(ti)) continue;
      const tt = targetTokens[ti]!;
      if (qt === tt) {
        foundIdx = ti;
        pts = qt.length >= 4 ? 3.2 : 2.2;
        break;
      }
      if (wordsMatch(qt, tt)) {
        foundIdx = ti;
        pts = qt.length >= 4 ? 2.6 : 1.8;
      }
    }
    if (foundIdx >= 0) {
      usedTarget.add(foundIdx);
      overlapCount += 1;
      overlapScore += pts;
    }
  }

  const consecutiveBonus = bestRunCount >= 3 ? bestRunCount * 2.5 : bestRunCount >= 2 ? 3.5 : 0;
  const totalScore = Math.max(bestRunScore + consecutiveBonus, overlapScore);
  return {
    score: totalScore,
    matchedCount: Math.max(bestRunCount, overlapCount),
    consecutiveBonus,
  };
}

export interface ChavrutaMatchOptions {
  section?: string | undefined;
  sentenceId?: string | undefined;
}

export function findMatchingChavrutaPassageId(
  items: TalmudSentence[],
  dafQueryHe: string,
  options?: ChavrutaMatchOptions
): string | null {
  if (!items || items.length === 0) return null;
  const queryTokens = normalizeAnchorTokens(dafQueryHe);
  const queryContentTokens = queryTokens.filter((w) => !CHAVRUTA_STOP_TOKENS.has(w));
  if (queryContentTokens.length === 0) return null;

  const preferredSection =
    options?.section === 'mishnah' || options?.section === 'gemara' ? options.section : undefined;

  let bestId: string | null = null;
  let bestScore = 0;

  for (const item of items) {
    // Score sourcePhraseHe & dibburHamatchil segments FIRST (canonical anchors)
    const primarySegments = [
      ...splitChavrutaAnchorSegments(String(item.chavrutaSourcePhraseHe || '')),
      ...splitChavrutaAnchorSegments(String(item.dibburHamatchil || '')),
    ];

    let bestPrimary = 0;
    let bestPrimaryCount = 0;
    for (const seg of primarySegments) {
      const segTokens = normalizeAnchorTokens(seg);
      if (segTokens.length === 0) continue;
      // Score in both directions so short Daf line matches inside long quote AND vice versa
      const fwd = scoreOrderedPhraseMatch(queryTokens, segTokens);
      const rev = scoreOrderedPhraseMatch(segTokens, queryTokens);
      const s = Math.max(fwd.score, rev.score);
      const c = Math.max(fwd.matchedCount, rev.matchedCount);
      if (s > bestPrimary) {
        bestPrimary = s;
        bestPrimaryCount = c;
      }
    }

    // Score prose body at reduced weight (only disambiguates or catches unquoted lines)
    const bodyRaw =
      (item.chavrutaParagraphsHe || []).join(' ') || item.hebrewText || '';
    const bodyTokens = normalizeAnchorTokens(bodyRaw);
    const bodyMatch = scoreOrderedPhraseMatch(queryTokens, bodyTokens);

    let score = bestPrimary * 1.35 + bodyMatch.score * 0.3;

    // Require genuine multi-token or strong primary-anchor agreement
    if (bestPrimaryCount >= 2) {
      score += 4;
    }
    if (preferredSection && item.chavrutaSection === preferredSection && score > 0) {
      score += 1.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = item.id;
    }
  }

  return bestScore >= 4.5 ? bestId : null;
}

export interface DafSentenceMatch {
  sentence: TalmudSentence;
  matchedPhraseHe: string;
  score: number;
}

/**
 * Resolves a Perush Chavruta passage to its exact Gemara/Mishnah sentence on the Text Daf.
 * Never returns a `chav-*` ID. Uses ordered DH matching so abbreviations (ת״ר/ד״א/ר״מ)
 * and plene/defective spellings align accurately across curated and Torat Emet datasets.
 */
export function findMatchingDafSentenceForChavruta(
  item: TalmudSentence | null | undefined,
  candidates: TalmudSentence[],
  options?: { preferredSection?: string | undefined }
): DafSentenceMatch | null {
  if (!item || !candidates || candidates.length === 0) return null;
  const segments = extractChavrutaAnchorSegmentsHe(item);
  if (segments.length === 0) return null;

  const preferredSection =
    options?.preferredSection === 'mishnah' || options?.preferredSection === 'gemara'
      ? options.preferredSection
      : item.chavrutaSection === 'mishnah' || item.chavrutaSection === 'gemara'
        ? item.chavrutaSection
        : undefined;

  let best: DafSentenceMatch | null = null;

  for (let segIdx = 0; segIdx < segments.length; segIdx++) {
    const seg = segments[segIdx]!;
    const segTokens = normalizeAnchorTokens(seg);
    if (segTokens.length === 0) continue;
    // Slight preference for earlier anchor segments (lead quote of the passage)
    const segPriority = Math.max(0.85, 1.0 - segIdx * 0.04);

    for (const sent of candidates) {
      if (!sent || !sent.id || sent.id.startsWith('chav-')) continue;
      const sentRaw = `${sent.dibburHamatchil || ''} ${sent.hebrewText || sent.hebrew || ''}`.trim();
      const sentTokens = normalizeAnchorTokens(sentRaw);
      if (sentTokens.length === 0) continue;

      const fwd = scoreOrderedPhraseMatch(segTokens, sentTokens);
      const rev = scoreOrderedPhraseMatch(sentTokens, segTokens);
      const matchedCount = Math.max(fwd.matchedCount, rev.matchedCount);
      if (matchedCount === 0) continue;

      let score = Math.max(fwd.score, rev.score) * segPriority;
      if (preferredSection && sent.source === preferredSection) {
        score += 1.5;
      }

      if (!best || score > best.score) {
        best = {
          sentence: sent,
          matchedPhraseHe: seg,
          score,
        };
      }
    }
  }

  return best && best.score >= 4.0 ? best : null;
}
