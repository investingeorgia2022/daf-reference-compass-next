// Synchronized sentence & word-level highlighter for on-screen text as Chavruta reads aloud.
// Uses the CSS Custom Highlight API (CSS.highlights) so React DOM nodes are never mutated.
import { chavrutaTelemetry } from './chavrutaProtocol';

const SENTENCE_HIGHLIGHT_NAME = 'chavruta-sentence';
const WORD_HIGHLIGHT_NAME = 'chavruta-word';
export const CHAVRUTA_READING_SYNC_EVENT = 'talmud-chavruta-reading-sync';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'NAV',
  'HEADER',
  'FOOTER',
  'SVG',
]);

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'LI',
  'ARTICLE',
  'SECTION',
  'BLOCKQUOTE',
  'TD',
  'TH',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'PRE',
]);

const HEBREW_NIKUD_RE = /[\u0591-\u05C7]/g;
const BIDI_MARKS_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const HEBREW_LETTER_RE = /[\u05D0-\u05EA]/;
const STRIP_PUNCT_RE = /["״׳'’`´.,:;!?()[\]{}<>«»„“—–\-/\\׃׀·•*]+/g;
const SENTENCE_BREAK_CHARS = new Set(['.', '?', '!', ':', '׃', ';', '\n']);

export interface ChavrutaReadingSyncDetail {
  active: boolean;
  word: string;
  sentence: string;
  source: 'sefaria' | 'daf' | 'speech' | null;
  recentWords?: string[];
}

interface TextToken {
  raw: string;
  norm: string;
  node: Text;
  start: number;
  end: number;
  blockEl: HTMLElement;
}

interface BlockTextIndex {
  el: HTMLElement;
  source: 'sefaria' | 'daf';
  fullText: string;
  tokens: TextToken[];
  nodeSlices: Array<{ node: Text; startOffset: number; endOffset: number }>;
}

export function normalizeSyncWord(raw: string): string {
  // Strip bidi marks, nikud/cantillation, and punctuation while preserving Hebrew final letters (ך ם ן ף ץ).
  return raw
    .replace(BIDI_MARKS_RE, '')
    .replace(HEBREW_NIKUD_RE, '')
    .replace(STRIP_PUNCT_RE, '')
    .trim()
    .toLowerCase();
}

export function tokenizeSpokenText(text: string): Array<{ raw: string; norm: string }> {
  const parts = text.split(/\s+/);
  const out: Array<{ raw: string; norm: string }> = [];
  for (const raw of parts) {
    const clean = raw.trim();
    if (!clean) continue;
    const norm = normalizeSyncWord(clean);
    if (!norm) continue;
    out.push({ raw: clean, norm });
  }
  return out;
}

function shouldSkipElement(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (
    el.closest(
      '[data-testid="chavruta-ai-panel"], [data-testid="chavruta-floating-window"], [aria-hidden="true"]'
    )
  ) {
    return true;
  }
  return false;
}

function findBlockAncestor(node: Node, boundary: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = node.parentElement;
  while (cur && cur !== boundary) {
    if (BLOCK_TAGS.has(cur.tagName)) return cur;
    cur = cur.parentElement;
  }
  return boundary;
}

function collectCandidateRoots(): Array<{ el: HTMLElement; source: 'sefaria' | 'daf' }> {
  if (typeof document === 'undefined') return [];
  const roots: Array<{ el: HTMLElement; source: 'sefaria' | 'daf' }> = [];

  // 1. Prioritize explicitly tagged reading targets inside the open side-by-side Sefaria drawer
  const sefariaTargets = document.querySelectorAll<HTMLElement>(
    '[data-daf-sefaria-drawer="true"] [data-chavruta-sync-target="sefaria"]'
  );
  for (const el of sefariaTargets) {
    roots.push({ el, source: 'sefaria' });
  }

  // 2. Any other text inside the open Sefaria drawer
  if (roots.length === 0) {
    const drawer = document.querySelector<HTMLElement>('[data-daf-sefaria-drawer="true"]');
    if (drawer) roots.push({ el: drawer, source: 'sefaria' });
  }

  // 3. Active Talmud Daf & Perush Chavruta HTML sections
  const dafSections = document.querySelectorAll<HTMLElement>(
    '[data-chavruta-sync-target="daf"], #daf-section-gemara, #daf-section-rashi, #daf-section-tosafot, #daf-section-mishnah, #daf-section-chavruta, #daf-chavruta-side-by-side-view, [data-perush-chavruta-panel="true"], main'
  );
  const seen = new Set<HTMLElement>(roots.map((r) => r.el));
  for (const el of dafSections) {
    if (!seen.has(el) && !shouldSkipElement(el)) {
      seen.add(el);
      roots.push({ el, source: 'daf' });
    }
  }
  return roots;
}

function indexRootBlocks(
  rootEl: HTMLElement,
  source: 'sefaria' | 'daf'
): BlockTextIndex[] {
  const byBlock = new Map<HTMLElement, BlockTextIndex>();
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();

  while (node) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    if (parent && !shouldSkipElement(parent)) {
      const value = textNode.nodeValue ?? '';
      if (value.trim().length > 0) {
        const blockEl = findBlockAncestor(textNode, rootEl);
        let entry = byBlock.get(blockEl);
        if (!entry) {
          entry = { el: blockEl, source, fullText: '', tokens: [], nodeSlices: [] };
          byBlock.set(blockEl, entry);
        }
        const startOffset = entry.fullText.length;
        entry.fullText += value;
        const endOffset = entry.fullText.length;
        entry.nodeSlices.push({ node: textNode, startOffset, endOffset });

        const wordRe = /\S+/g;
        let match: RegExpExecArray | null = wordRe.exec(value);
        while (match) {
          const raw = match[0];
          const norm = normalizeSyncWord(raw);
          if (norm) {
            entry.tokens.push({
              raw,
              norm,
              node: textNode,
              start: match.index,
              end: match.index + raw.length,
              blockEl,
            });
          }
          match = wordRe.exec(value);
        }
      }
    }
    node = walker.nextNode();
  }

  return Array.from(byBlock.values()).filter((b) => b.tokens.length > 0);
}

// Scoped DOM block cache invalidated by a MutationObserver watching only active reading containers.
interface CachedReadingIndex {
  blocks: BlockTextIndex[];
  roots: HTMLElement[];
  dirty: boolean;
  observer: MutationObserver | null;
}

let cachedReadingIndex: CachedReadingIndex | null = null;

function disconnectIndexObserver(): void {
  if (cachedReadingIndex?.observer) {
    try {
      cachedReadingIndex.observer.disconnect();
    } catch {
      // ignore
    }
    cachedReadingIndex.observer = null;
  }
}

export function invalidateChavrutaReadingIndex(): void {
  if (cachedReadingIndex) {
    cachedReadingIndex.dirty = true;
  }
}

function sameRootList(a: HTMLElement[], b: Array<{ el: HTMLElement }>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]?.el) return false;
  }
  return true;
}

function getCachedIndexedBlocks(): BlockTextIndex[] {
  const roots = collectCandidateRoots();
  if (roots.length === 0) {
    disconnectIndexObserver();
    cachedReadingIndex = null;
    return [];
  }

  if (
    cachedReadingIndex &&
    !cachedReadingIndex.dirty &&
    sameRootList(cachedReadingIndex.roots, roots)
  ) {
    return cachedReadingIndex.blocks;
  }

  disconnectIndexObserver();
  const buildStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const allBlocks: BlockTextIndex[] = [];
  for (const r of roots) {
    allBlocks.push(...indexRootBlocks(r.el, r.source));
  }
  const buildDuration = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - buildStart;
  chavrutaTelemetry.recordIndexBuild(Math.max(0, buildDuration));

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => {
      if (cachedReadingIndex) {
        cachedReadingIndex.dirty = true;
      }
    });
    for (const r of roots) {
      try {
        observer.observe(r.el, { childList: true, characterData: true, subtree: true });
      } catch {
        // ignore detached node errors
      }
    }
  }

  cachedReadingIndex = {
    blocks: allBlocks,
    roots: roots.map((r) => r.el),
    dirty: false,
    observer,
  };
  return allBlocks;
}

function wordsRoughlyMatch(spokenNorm: string, pageNorm: string): boolean {
  if (!spokenNorm || !pageNorm) return false;
  if (spokenNorm === pageNorm) return true;
  // Allow short Hebrew prefix tolerance (ו/ה/ב/ל/כ/מ/ש) when matching >= 3 chars
  if (spokenNorm.length >= 3 && pageNorm.length >= 3) {
    if (
      pageNorm.length === spokenNorm.length + 1 &&
      /^[והבלכמש]/.test(pageNorm) &&
      pageNorm.slice(1) === spokenNorm
    ) {
      return true;
    }
    if (
      spokenNorm.length === pageNorm.length + 1 &&
      /^[והבלכמש]/.test(spokenNorm) &&
      spokenNorm.slice(1) === pageNorm
    ) {
      return true;
    }
  }
  return false;
}

function locateSentenceBounds(
  block: BlockTextIndex,
  token: TextToken
): { startOffset: number; endOffset: number; sentenceText: string } {
  const slice = block.nodeSlices.find((s) => s.node === token.node);
  const absStart = (slice?.startOffset ?? 0) + token.start;
  const absEnd = (slice?.startOffset ?? 0) + token.end;
  const text = block.fullText;

  let sStart = absStart;
  while (sStart > 0) {
    const ch = text[sStart - 1];
    if (ch && SENTENCE_BREAK_CHARS.has(ch)) break;
    sStart -= 1;
  }
  while (sStart < absStart && /\s/.test(text[sStart] ?? '')) sStart += 1;

  let sEnd = absEnd;
  while (sEnd < text.length) {
    const ch = text[sEnd];
    if (ch && SENTENCE_BREAK_CHARS.has(ch)) {
      sEnd += 1;
      break;
    }
    sEnd += 1;
  }
  while (sEnd > absEnd && /\s/.test(text[sEnd - 1] ?? '')) sEnd -= 1;

  return {
    startOffset: sStart,
    endOffset: sEnd,
    sentenceText: text.slice(sStart, sEnd).trim(),
  };
}

function buildRangeFromOffsets(
  block: BlockTextIndex,
  startOffset: number,
  endOffset: number
): Range | null {
  if (typeof document === 'undefined' || !document.createRange) return null;
  let startNode: Text | null = null;
  let startLocal = 0;
  let endNode: Text | null = null;
  let endLocal = 0;

  for (const slice of block.nodeSlices) {
    if (!startNode && startOffset >= slice.startOffset && startOffset <= slice.endOffset) {
      startNode = slice.node;
      startLocal = Math.max(0, startOffset - slice.startOffset);
    }
    if (endOffset >= slice.startOffset && endOffset <= slice.endOffset) {
      endNode = slice.node;
      endLocal = Math.max(0, Math.min(slice.node.length, endOffset - slice.startOffset));
      break;
    }
  }

  if (!startNode || !endNode) return null;
  try {
    const range = document.createRange();
    range.setStart(startNode, Math.min(startLocal, startNode.length));
    range.setEnd(endNode, Math.min(endLocal, endNode.length));
    return range;
  } catch {
    return null;
  }
}

function applyCssHighlights(sentenceRange: Range | null, wordRange: Range | null): boolean {
  if (typeof window === 'undefined') return false;
  const cssObj = (window as unknown as {
    CSS?: {
      highlights?: {
        set: (name: string, highlight: unknown) => void;
        delete: (name: string) => void;
      };
    };
    Highlight?: new (...ranges: Range[]) => unknown;
  });
  const highlights = cssObj.CSS?.highlights;
  const HighlightCtor = cssObj.Highlight;
  if (!highlights || !HighlightCtor) return false;

  if (sentenceRange) {
    highlights.set(SENTENCE_HIGHLIGHT_NAME, new HighlightCtor(sentenceRange));
  } else {
    highlights.delete(SENTENCE_HIGHLIGHT_NAME);
  }
  if (wordRange) {
    highlights.set(WORD_HIGHLIGHT_NAME, new HighlightCtor(wordRange));
  } else {
    highlights.delete(WORD_HIGHLIGHT_NAME);
  }
  return true;
}

export function clearChavrutaReadingHighlights(): void {
  disconnectIndexObserver();
  cachedReadingIndex = null;
  if (typeof window === 'undefined') return;
  const highlights = (window as unknown as {
    CSS?: { highlights?: { delete: (name: string) => void } };
  }).CSS?.highlights;
  if (highlights) {
    highlights.delete(SENTENCE_HIGHLIGHT_NAME);
    highlights.delete(WORD_HIGHLIGHT_NAME);
  }
  window.dispatchEvent(
    new CustomEvent<ChavrutaReadingSyncDetail>(CHAVRUTA_READING_SYNC_EVENT, {
      detail: { active: false, word: '', sentence: '', source: null },
    })
  );
}

function ensureElementInView(el: HTMLElement): void {
  if (typeof el.scrollIntoView !== 'function') return;
  try {
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 0;
    if (rect.top < 72 || rect.bottom > vh - 36) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  } catch {
    // ignore jsdom / layout errors
  }
}

export interface SyncMatchResult {
  block: BlockTextIndex;
  tokenIndex: number;
  token: TextToken;
  sentence: string;
}

export function findNextMatchingOnScreenToken(
  spokenToken: string,
  prevBlockEl: HTMLElement | null,
  prevTokenIndex: number,
  recentContextNorms: string[] = []
): SyncMatchResult | null {
  const norm = normalizeSyncWord(spokenToken);
  if (!norm) return null;

  const allBlocks = getCachedIndexedBlocks();
  if (allBlocks.length === 0) return null;

  const ctx = recentContextNorms.filter(Boolean).slice(-4);
  const prevSpoken = ctx.length >= 2 ? ctx[ctx.length - 2] : undefined;

  // Fast path: advance forward inside the currently active block (widened window +18)
  if (prevBlockEl) {
    const activeBlock = allBlocks.find((b) => b.el === prevBlockEl);
    if (activeBlock) {
      const startIdx = Math.max(0, prevTokenIndex + 1);
      const windowEnd = Math.min(activeBlock.tokens.length, startIdx + 18);
      for (let i = startIdx; i < windowEnd; i += 1) {
        const tok = activeBlock.tokens[i];
        if (!tok || !wordsRoughlyMatch(norm, tok.norm)) continue;
        // For far jumps (>= 8 tokens ahead) with short words, require neighboring context confirmation
        if (i - startIdx >= 8 && norm.length < 4 && prevSpoken) {
          const pTok = i > 0 ? activeBlock.tokens[i - 1] : undefined;
          const pTok2 = i > 1 ? activeBlock.tokens[i - 2] : undefined;
          const hasCtx =
            (pTok && wordsRoughlyMatch(prevSpoken, pTok.norm)) ||
            (pTok2 && wordsRoughlyMatch(prevSpoken, pTok2.norm));
          if (!hasCtx) continue;
        }
        const bounds = locateSentenceBounds(activeBlock, tok);
        return { block: activeBlock, tokenIndex: i, token: tok, sentence: bounds.sentenceText };
      }
      // Small backtrack inside same sentence in case Gemini re-emitted the previous word
      const backStart = Math.max(0, prevTokenIndex - 1);
      for (let i = backStart; i <= Math.min(activeBlock.tokens.length - 1, prevTokenIndex); i += 1) {
        const tok = activeBlock.tokens[i];
        if (tok && wordsRoughlyMatch(norm, tok.norm)) {
          const bounds = locateSentenceBounds(activeBlock, tok);
          return { block: activeBlock, tokenIndex: i, token: tok, sentence: bounds.sentenceText };
        }
      }
    }
  }

  // Require at least 2-word context confirmation when jumping to a brand-new block
  // (prevents single common words like "את", "של", "the" from jumping randomly;
  // also enables short Hebrew words <4 chars to match accurately via context).
  if (ctx.length >= 2) {
    for (const block of allBlocks) {
      for (let i = 0; i < block.tokens.length; i += 1) {
        const tok = block.tokens[i];
        if (!tok || !wordsRoughlyMatch(norm, tok.norm)) continue;
        let contextHits = 0;
        if (prevSpoken) {
          for (let back = 1; back <= 2 && i - back >= 0; back += 1) {
            const pTok = block.tokens[i - back];
            if (pTok && wordsRoughlyMatch(prevSpoken, pTok.norm)) {
              contextHits += 1;
              break;
            }
          }
        }
        if (contextHits >= 1) {
          const bounds = locateSentenceBounds(block, tok);
          return { block, tokenIndex: i, token: tok, sentence: bounds.sentenceText };
        }
      }
    }
  }

  // First-word fallback only for distinctive words (>= 4 chars) when no block is locked yet
  if (!prevBlockEl && norm.length >= 4) {
    for (const block of allBlocks) {
      for (let i = 0; i < block.tokens.length; i += 1) {
        const tok = block.tokens[i];
        if (tok && wordsRoughlyMatch(norm, tok.norm)) {
          const bounds = locateSentenceBounds(block, tok);
          return { block, tokenIndex: i, token: tok, sentence: bounds.sentenceText };
        }
      }
    }
  }

  return null;
}

/**
 * Audio-paced controller that consumes streaming Gemini Live output_transcription chunks
 * and advances the full-sentence + word-by-word highlight in sync with spoken PCM playback.
 */
export class ChavrutaReadingSyncController {
  private pendingQueue: Array<{ raw: string; norm: string }> = [];
  private recentNorms: string[] = [];
  private recentHebrewNorms: string[] = [];
  private recentRawWords: string[] = [];
  private activeBlockEl: HTMLElement | null = null;
  private activeTokenIndex = -1;
  private stepTimer: number | null = null;
  private clearTimer: number | null = null;
  private lastScrollAt = 0;
  private getRemainingAudioMs: () => number;

  constructor(getRemainingAudioMs: () => number = () => 0) {
    this.getRemainingAudioMs = getRemainingAudioMs;
  }

  enqueueChunk(text: string): void {
    if (typeof window === 'undefined') return;
    const tokens = tokenizeSpokenText(text);
    if (tokens.length === 0) return;

    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    this.pendingQueue.push(...tokens);
    if (this.stepTimer === null) {
      this.drainNext();
    }
  }

  private computeStepDelayMs(currentRaw: string): number {
    const remainingAudio = this.getRemainingAudioMs();
    const queueLen = Math.max(1, this.pendingQueue.length + 1);
    if (remainingAudio > 0) {
      // Pace evenly across the remaining buffered PCM audio, weighted mildly by word length
      const basePerWord = remainingAudio / queueLen;
      const lenFactor = Math.max(0.75, Math.min(1.45, currentRaw.length / 5));
      return Math.round(Math.max(140, Math.min(620, basePerWord * lenFactor)));
    }
    // Gentle fallback cadence when audio duration is unavailable
    return Math.round(Math.max(160, Math.min(420, 140 + currentRaw.length * 32)));
  }

  private drainNext(): void {
    this.stepTimer = null;
    const next = this.pendingQueue.shift();
    if (!next) return;

    this.recentNorms.push(next.norm);
    if (this.recentNorms.length > 6) {
      this.recentNorms.shift();
    }
    const isHebrewToken = HEBREW_LETTER_RE.test(next.norm);
    if (isHebrewToken) {
      // Rolling Hebrew buffer survives Georgian interjections/pauses between quoted words.
      this.recentHebrewNorms.push(next.norm);
      if (this.recentHebrewNorms.length > 6) {
        this.recentHebrewNorms.shift();
      }
    }
    this.recentRawWords.push(next.raw);
    if (this.recentRawWords.length > 6) {
      this.recentRawWords.shift();
    }

    const matchStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const match = findNextMatchingOnScreenToken(
      next.raw,
      this.activeBlockEl,
      this.activeTokenIndex,
      isHebrewToken ? this.recentHebrewNorms : this.recentNorms
    );
    const matchDuration = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - matchStart;
    chavrutaTelemetry.recordHighlight(Math.max(0, matchDuration), Boolean(match));

    if (match) {
      const switchedBlock = this.activeBlockEl !== match.block.el;
      this.activeBlockEl = match.block.el;
      this.activeTokenIndex = match.tokenIndex;

      const sentenceBounds = locateSentenceBounds(match.block, match.token);
      const sentenceRange = buildRangeFromOffsets(
        match.block,
        sentenceBounds.startOffset,
        sentenceBounds.endOffset
      );
      const wordRange =
        typeof document !== 'undefined' && document.createRange
          ? (() => {
              const r = document.createRange();
              r.setStart(match.token.node, match.token.start);
              r.setEnd(match.token.node, match.token.end);
              return r;
            })()
          : null;

      applyCssHighlights(sentenceRange, wordRange);

      const now = Date.now();
      if (switchedBlock || now - this.lastScrollAt > 1600) {
        this.lastScrollAt = now;
        ensureElementInView(match.block.el);
      }

      window.dispatchEvent(
        new CustomEvent<ChavrutaReadingSyncDetail>(CHAVRUTA_READING_SYNC_EVENT, {
          detail: {
            active: true,
            word: match.token.raw,
            sentence: sentenceBounds.sentenceText,
            source: match.block.source,
            recentWords: this.recentRawWords.slice(-3),
          },
        })
      );
    } else {
      window.dispatchEvent(
        new CustomEvent<ChavrutaReadingSyncDetail>(CHAVRUTA_READING_SYNC_EVENT, {
          detail: {
            active: true,
            word: next.raw,
            sentence: this.recentRawWords.slice(-6).join(' '),
            source: 'speech',
            recentWords: this.recentRawWords.slice(-3),
          },
        })
      );
    }

    if (this.pendingQueue.length > 0) {
      const delayMs = this.computeStepDelayMs(next.raw);
      this.stepTimer = window.setTimeout(() => this.drainNext(), delayMs);
    }
  }

  finishTurn(): void {
    if (typeof window === 'undefined') return;
    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
    }
    const audioLeft = this.getRemainingAudioMs();
    const pendingWait = this.pendingQueue.length * 240;
    const lingerMs = Math.max(900, audioLeft + 450, pendingWait + 450);
    this.clearTimer = window.setTimeout(() => {
      this.clearTimer = null;
      this.clear();
    }, lingerMs);
  }

  clear(): void {
    if (typeof window !== 'undefined') {
      if (this.stepTimer !== null) {
        window.clearTimeout(this.stepTimer);
        this.stepTimer = null;
      }
      if (this.clearTimer !== null) {
        window.clearTimeout(this.clearTimer);
        this.clearTimer = null;
      }
    }
    this.pendingQueue = [];
    this.recentNorms = [];
    this.recentHebrewNorms = [];
    this.recentRawWords = [];
    this.activeBlockEl = null;
    this.activeTokenIndex = -1;
    clearChavrutaReadingHighlights();
  }
}
