import { cleanSefariaText, hasGeorgianScript, hasHebrewScript } from './sefariaGeorgianCatalog';
import {
  DEFAULT_SEFARIA_AUDIO_SETTINGS,
  loadSefariaAudioSettings,
  saveSefariaAudioLastPosition,
  SefariaAudioLanguage,
  SefariaAudioSettings,
  SefariaAudioSourceChoice,
  SefariaTtsReadingMode,
} from './sefariaAudioStorage';

export interface SefariaTtsPassage {
  id: string;
  ref: string;
  heRef: string;
  bookTitleKa: string;
  sectionRef: string;
  labelKa: string;
  hebrewText: string;
  georgianText?: string;
  englishText?: string;
  selectedExcerpt?: string;
  sourceKind: 'verse' | 'commentary' | 'sheet' | 'selection' | 'search';
  preferredLanguage?: SefariaAudioLanguage;
}

export interface SpeechToken {
  text: string;
  isWord: boolean;
  wordIndex: number; // -1 for whitespace/punctuation
  sentenceIndex: number;
  startChar: number;
  endChar: number;
  startWeight: number;
  endWeight: number;
}

export interface SpeechChunk {
  index: number;
  text: string;
  startChar: number;
  endChar: number;
  sentenceIndex: number;
  estimatedDurationSec: number;
}

export type SefariaTtsPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'error';

export type SefariaTtsActiveProvider = 'none' | 'cloud-gemini' | 'browser-local';

export type SefariaTtsErrorCode =
  | 'empty_text'
  | 'invalid_passage'
  | 'offline'
  | 'provider_unavailable'
  | 'rate_limit'
  | 'missing_voice'
  | 'unsupported_language'
  | 'audio_decode_error'
  | 'playback_blocked'
  | 'server_error';

export interface SefariaTtsErrorInfo {
  code: SefariaTtsErrorCode;
  messageKa: string;
  canRetry: boolean;
  canFallbackLocal: boolean;
}

export interface SefariaTtsSnapshot {
  isOpen: boolean;
  isMinimized: boolean;
  status: SefariaTtsPlaybackStatus;
  activeProvider: SefariaTtsActiveProvider;
  readingMode: SefariaTtsReadingMode;
  sourceChoice: SefariaAudioSourceChoice;
  activeLanguage: SefariaAudioLanguage;
  speed: number;
  volume: number;
  muted: boolean;
  queue: SefariaTtsPassage[];
  currentIndex: number;
  currentPassage: SefariaTtsPassage | null;
  spokenText: string;
  tokens: SpeechToken[];
  activeWordIndex: number;
  activeSentenceIndex: number;
  currentTimeSec: number;
  durationSec: number;
  durationIsEstimated: boolean;
  cloudAvailable: boolean | null;
  localVoices: SpeechSynthesisVoice[];
  error: SefariaTtsErrorInfo | null;
  statusHintKa: string | null;
}

type EngineListener = (snapshot: SefariaTtsSnapshot) => void;

/** Detect dominant language script of a text passage (never assumes every text is Georgian). */
export function detectTextLanguage(text: string): SefariaAudioLanguage {
  const clean = cleanSefariaText(text);
  if (!clean) return 'ka';
  const kaCount = (clean.match(/[\u10A0-\u10FF]/g) || []).length;
  const heCount = (clean.match(/[\u0590-\u05FF]/g) || []).length;
  const enCount = (clean.match(/[A-Za-z]/g) || []).length;
  if (heCount >= kaCount && heCount >= enCount && heCount > 0) return 'he';
  if (kaCount >= heCount && kaCount >= enCount && kaCount > 0) return 'ka';
  if (enCount > 0) return 'en';
  if (hasHebrewScript(clean)) return 'he';
  if (hasGeorgianScript(clean)) return 'ka';
  return 'ka';
}

/** Normalize raw religious text for clean speech pronunciation without translating it. */
export function prepareTextForSpeech(rawText: string, lang: SefariaAudioLanguage): string {
  let cleaned = cleanSefariaText(rawText || '');
  if (!cleaned) return '';

  if (lang === 'he') {
    cleaned = cleaned
      // Strip cantillation trope marks (U+0591..U+05AF) which confuse synthesizers, keep vowel points (U+05B0..U+05C7)
      .replace(/[\u0591-\u05AF]/g, '')
      // Convert Biblical sof pasuk & paseq to natural pauses
      .replace(/\u05C3/g, '.')
      .replace(/\u05C0/g, ' ')
      // Convert Hebrew maqaf hyphen to space for clearer word boundaries
      .replace(/\u05BE/g, ' ')
      // Normalize Gershayim / Geresh
      .replace(/[״"]/g, '"')
      .replace(/[׳']/g, "'");
  } else {
    cleaned = cleaned
      .replace(/[„“”«»]/g, '"')
      .replace(/[—–]/g, ', ');
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

/** Tokenize text into words, punctuation/spaces, sentence boundaries, and cumulative speech weights. */
export function tokenizeSpeechText(text: string): {
  tokens: SpeechToken[];
  wordCount: number;
  sentenceCount: number;
  totalWeight: number;
} {
  if (!text) {
    return { tokens: [], wordCount: 0, sentenceCount: 0, totalWeight: 0 };
  }

  const tokens: SpeechToken[] = [];
  const regex = /(\s+|[^\s]+)/g;
  let match: RegExpExecArray | null;
  let wordIndex = 0;
  let sentenceIndex = 0;
  let cumulativeWeight = 0;

  while ((match = regex.exec(text)) !== null) {
    const part = match[0];
    const startChar = match.index;
    const endChar = startChar + part.length;
    const isSpace = /^\s+$/.test(part);
    const hasLetters = /[\u10A0-\u10FF\u0590-\u05FFA-Za-z0-9]/.test(part);
    const isWord = !isSpace && hasLetters;

    let weight = 0;
    if (isWord) {
      const strippedLen = part.replace(/[^\u10A0-\u10FF\u0590-\u05FFA-Za-z0-9]/g, '').length;
      const pauseExtra = /[.!?׃;]$/.test(part) ? 4.5 : /[,:]$/.test(part) ? 2.2 : 0;
      weight = Math.max(1.8, strippedLen) + 0.9 + pauseExtra;
    } else if (!isSpace) {
      weight = /[.!?׃;]/.test(part) ? 3.5 : 1.0;
    } else {
      weight = 0.25;
    }

    const startWeight = cumulativeWeight;
    cumulativeWeight += weight;

    tokens.push({
      text: part,
      isWord,
      wordIndex: isWord ? wordIndex++ : -1,
      sentenceIndex,
      startChar,
      endChar,
      startWeight,
      endWeight: cumulativeWeight,
    });

    if (!isSpace && /[.!?׃;]$/.test(part)) {
      sentenceIndex += 1;
    }
  }

  const lastWordSentence = tokens.reduce(
    (max, t) => (t.isWord && t.sentenceIndex > max ? t.sentenceIndex : max),
    0,
  );

  return {
    tokens,
    wordCount: wordIndex,
    sentenceCount: wordIndex > 0 ? lastWordSentence + 1 : 0,
    totalWeight: Math.max(1, cumulativeWeight),
  };
}

/** Split text into manageable sentence/clause chunks with exact character offsets and duration estimates. */
export function splitSpeechChunks(
  text: string,
  lang: SefariaAudioLanguage,
  maxChars = 240,
): SpeechChunk[] {
  const clean = text.trim();
  if (!clean) return [];

  const wordsPerSec = lang === 'he' ? 2.05 : lang === 'ka' ? 2.15 : 2.45;
  const chunks: SpeechChunk[] = [];
  let cursor = 0;

  const pushChunk = (sliceStart: number, sliceEnd: number, sentenceIdx: number) => {
    const rawSlice = clean.slice(sliceStart, sliceEnd);
    const leadingWs = rawSlice.match(/^\s*/)?.[0].length ?? 0;
    const trimmed = rawSlice.trim();
    if (!trimmed) return;
    const startChar = sliceStart + leadingWs;
    const endChar = startChar + trimmed.length;
    const wc = Math.max(1, trimmed.split(/\s+/).length);
    const est = Math.max(1.1, wc / wordsPerSec);
    chunks.push({
      index: chunks.length,
      text: trimmed,
      startChar,
      endChar,
      sentenceIndex: sentenceIdx,
      estimatedDurationSec: est,
    });
  };

  let sentenceIdx = 0;
  let chunkStart = 0;

  while (cursor < clean.length) {
    // Look ahead up to maxChars for a strong boundary (. ! ? ׃ ;), else comma/space
    const hardLimit = Math.min(clean.length, chunkStart + maxChars);
    if (hardLimit >= clean.length) {
      pushChunk(chunkStart, clean.length, sentenceIdx);
      break;
    }

    const windowStr = clean.slice(chunkStart, hardLimit);
    let splitOffset = -1;

    const strongMatches = Array.from(windowStr.matchAll(/[.!?׃;](?=\s|$)/g));
    if (strongMatches.length > 0) {
      const lastStrong = strongMatches[strongMatches.length - 1];
      if (lastStrong && typeof lastStrong.index === 'number' && lastStrong.index >= 24) {
        splitOffset = lastStrong.index + 1;
      }
    }

    if (splitOffset === -1) {
      const softMatches = Array.from(windowStr.matchAll(/[,:](?=\s|$)/g));
      if (softMatches.length > 0) {
        const lastSoft = softMatches[softMatches.length - 1];
        if (lastSoft && typeof lastSoft.index === 'number' && lastSoft.index >= 40) {
          splitOffset = lastSoft.index + 1;
        }
      }
    }

    if (splitOffset === -1) {
      const lastSpace = windowStr.lastIndexOf(' ');
      splitOffset = lastSpace > 20 ? lastSpace : windowStr.length;
    }

    const sliceEnd = chunkStart + splitOffset;
    pushChunk(chunkStart, sliceEnd, sentenceIdx);
    if (/[.!?׃;]$/.test(clean.slice(chunkStart, sliceEnd).trim())) {
      sentenceIdx += 1;
    }
    chunkStart = sliceEnd;
    while (chunkStart < clean.length && /\s/.test(clean.charAt(chunkStart))) {
      chunkStart += 1;
    }
    cursor = chunkStart;
  }

  return chunks;
}

export function estimateDurationSeconds(text: string, lang: SefariaAudioLanguage, speed = 1): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  if (words === 0) return 0;
  const wordsPerSec = lang === 'he' ? 2.05 : lang === 'ka' ? 2.15 : 2.45;
  return Math.max(1.5, words / (wordsPerSec * Math.max(0.5, speed)));
}

export function findTokenAtCharOffset(
  tokens: SpeechToken[],
  charOffset: number,
): SpeechToken | null {
  const wordTokens = tokens.filter((t) => t.isWord);
  if (wordTokens.length === 0) return null;
  for (const tok of wordTokens) {
    if (charOffset >= tok.startChar && charOffset < tok.endChar) return tok;
    if (tok.startChar > charOffset) return tok;
  }
  return wordTokens[wordTokens.length - 1] ?? null;
}

export function findTokenAtProgress(
  tokens: SpeechToken[],
  totalWeight: number,
  progress01: number,
): SpeechToken | null {
  const wordTokens = tokens.filter((t) => t.isWord);
  if (wordTokens.length === 0) return null;
  const targetWeight = Math.min(1, Math.max(0, progress01)) * Math.max(1, totalWeight);
  for (const tok of wordTokens) {
    if (targetWeight <= tok.endWeight) return tok;
  }
  return wordTokens[wordTokens.length - 1] ?? null;
}

export function resolvePassageSpeechContent(
  passage: SefariaTtsPassage,
  choice: SefariaAudioSourceChoice,
  readingMode: SefariaTtsReadingMode,
): { text: string; lang: SefariaAudioLanguage; actualSource: SefariaAudioSourceChoice } {
  if (readingMode === 'selected' && passage.selectedExcerpt?.trim()) {
    const detected = detectTextLanguage(passage.selectedExcerpt);
    return {
      text: prepareTextForSpeech(passage.selectedExcerpt, detected),
      lang: detected,
      actualSource: detected === 'ka' ? 'ka' : detected === 'en' ? 'en' : 'original',
    };
  }

  if (choice === 'ka') {
    if (passage.georgianText?.trim()) {
      return {
        text: prepareTextForSpeech(passage.georgianText, 'ka'),
        lang: 'ka',
        actualSource: 'ka',
      };
    }
    // Never silently fall back to Hebrew when the user explicitly chose Georgian!
    return { text: '', lang: 'ka', actualSource: 'ka' };
  }

  if (choice === 'en' && passage.englishText?.trim()) {
    return {
      text: prepareTextForSpeech(passage.englishText, 'en'),
      lang: 'en',
      actualSource: 'en',
    };
  }

  if (choice === 'original') {
    if (passage.hebrewText?.trim()) {
      return {
        text: prepareTextForSpeech(passage.hebrewText, 'he'),
        lang: 'he',
        actualSource: 'original',
      };
    }
    if (passage.georgianText?.trim()) {
      const detected = passage.preferredLanguage || detectTextLanguage(passage.georgianText);
      return {
        text: prepareTextForSpeech(passage.georgianText, detected),
        lang: detected,
        actualSource: detected === 'ka' ? 'ka' : 'original',
      };
    }
  }

  if (passage.hebrewText?.trim()) {
    return {
      text: prepareTextForSpeech(passage.hebrewText, 'he'),
      lang: 'he',
      actualSource: 'original',
    };
  }
  if (passage.georgianText?.trim()) {
    const lang = detectTextLanguage(passage.georgianText);
    return {
      text: prepareTextForSpeech(passage.georgianText, lang),
      lang,
      actualSource: 'ka',
    };
  }
  if (passage.englishText?.trim()) {
    return {
      text: prepareTextForSpeech(passage.englishText, 'en'),
      lang: 'en',
      actualSource: 'en',
    };
  }
  return { text: '', lang: 'ka', actualSource: choice };
}

function voiceMatchesLang(voice: SpeechSynthesisVoice, lang: SefariaAudioLanguage): boolean {
  const vLang = (voice.lang || '').toLowerCase();
  if (lang === 'he') return vLang.startsWith('he') || vLang.startsWith('iw');
  if (lang === 'ka') return vLang.startsWith('ka');
  return vLang.startsWith('en');
}

function selectBestLocalVoice(
  voices: SpeechSynthesisVoice[],
  lang: SefariaAudioLanguage,
  preferredURI: string,
  genderPref: 'any' | 'female' | 'male',
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI && voiceMatchesLang(v, lang));
    if (exact) return exact;
  }
  const matching = voices.filter((v) => voiceMatchesLang(v, lang));
  if (matching.length === 0) return null;

  const maleRe = /male|man|giorgi|david|daniel|asaf|avri|guy|mark|alex/i;
  const femaleRe = /female|woman|eka|nino|carmit|samantha|zira|aria|jenny|karen|tamar/i;
  if (genderPref === 'male') {
    const m = matching.find((v) => maleRe.test(v.name) && !femaleRe.test(v.name));
    if (m) return m;
  } else if (genderPref === 'female') {
    const f = matching.find((v) => femaleRe.test(v.name) && !maleRe.test(v.name));
    if (f) return f;
  }

  return matching.find((v) => /google|natural|neural|wavenet/i.test(v.name)) || matching[0] || null;
}

const MAX_AUDIO_CACHE = 32;

class SefariaTtsController {
  private listeners = new Set<EngineListener>();
  private settings: SefariaAudioSettings = loadSefariaAudioSettings();

  private isOpen = false;
  private isMinimized = false;
  private status: SefariaTtsPlaybackStatus = 'idle';
  private activeProvider: SefariaTtsActiveProvider = 'none';
  private readingMode: SefariaTtsReadingMode = 'chapter';
  private sourceChoice: SefariaAudioSourceChoice = 'original';
  private activeLanguage: SefariaAudioLanguage = 'he';
  private speed = this.settings.defaultSpeed || 1;
  private volume = this.settings.volume ?? 1;
  private muted = this.settings.muted ?? false;

  private queue: SefariaTtsPassage[] = [];
  private currentIndex = 0;
  private spokenText = '';
  private tokens: SpeechToken[] = [];
  private totalWeight = 1;
  private activeWordIndex = -1;
  private activeSentenceIndex = -1;
  private currentTimeSec = 0;
  private durationSec = 0;
  private durationIsEstimated = false;
  private cloudAvailable: boolean | null = null;
  private localVoices: SpeechSynthesisVoice[] = [];
  private error: SefariaTtsErrorInfo | null = null;
  private statusHintKa: string | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private activeFetchAbort: AbortController | null = null;
  private audioCache = new Map<string, { blobUrl: string; duration: number }>();
  private inFlightCache = new Map<string, Promise<{ blobUrl: string; duration: number }>>();
  private playbackSessionId = 0;

  // Local SpeechSynthesis runtime state
  private localChunks: SpeechChunk[] = [];
  private localChunkIndex = 0;
  private localChunkStartTimeSec = 0;
  private localCharCursor = 0;
  private localPauseClockStartMs = 0;
  private localElapsedBeforeChunk = 0;
  private localTimerId: number | null = null;
  private localBoundarySeen = false;
  private cloudRafId: number | null = null;

  private onRequestSectionNav: ((dir: 'prev' | 'next') => void) | null = null;
  private georgianTranslationResolver:
    | ((passage: SefariaTtsPassage) => Promise<string | null>)
    | null = null;
  private voicesBound = false;

  constructor() {
    this.initVoicesListener();
  }

  private initVoicesListener() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || this.voicesBound) return;
    this.voicesBound = true;
    const syncVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (Array.isArray(list)) {
          this.localVoices = list;
          this.emit();
        }
      } catch {
        // ignore environments without speechSynthesis.getVoices
      }
    };
    syncVoices();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    } catch {
      // ignore
    }
  }

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): SefariaTtsSnapshot {
    return {
      isOpen: this.isOpen,
      isMinimized: this.isMinimized,
      status: this.status,
      activeProvider: this.activeProvider,
      readingMode: this.readingMode,
      sourceChoice: this.sourceChoice,
      activeLanguage: this.activeLanguage,
      speed: this.speed,
      volume: this.volume,
      muted: this.muted,
      queue: this.queue,
      currentIndex: this.currentIndex,
      currentPassage: this.queue[this.currentIndex] ?? null,
      spokenText: this.spokenText,
      tokens: this.tokens,
      activeWordIndex: this.activeWordIndex,
      activeSentenceIndex: this.activeSentenceIndex,
      currentTimeSec: this.currentTimeSec,
      durationSec: this.durationSec,
      durationIsEstimated: this.durationIsEstimated,
      cloudAvailable: this.cloudAvailable,
      localVoices: this.localVoices,
      error: this.error,
      statusHintKa: this.statusHintKa,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  setSectionNavCallback(cb: ((dir: 'prev' | 'next') => void) | null) {
    this.onRequestSectionNav = cb;
  }

  setGeorgianTranslationResolver(
    resolver: ((passage: SefariaTtsPassage) => Promise<string | null>) | null
  ) {
    this.georgianTranslationResolver = resolver;
  }

  syncSettings(next: SefariaAudioSettings) {
    this.settings = next;
    this.speed = next.defaultSpeed;
    this.volume = next.volume;
    this.muted = next.muted;
    if (this.audioEl) {
      this.audioEl.playbackRate = this.speed;
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
    this.emit();
  }

  async probeCapabilities(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.cloudAvailable = false;
      this.emit();
      return false;
    }
    try {
      const res = await fetch('/api/talmud/tts?check=1');
      if (!res.ok) {
        this.cloudAvailable = false;
        this.emit();
        return false;
      }
      const data = (await res.json()) as { cloudConfigured?: boolean };
      this.cloudAvailable = Boolean(data?.cloudConfigured);
      this.emit();
      return this.cloudAvailable;
    } catch {
      this.cloudAvailable = false;
      this.emit();
      return false;
    }
  }

  private stopActiveDriversOnly() {
    this.playbackSessionId += 1;
    if (this.activeFetchAbort) {
      this.activeFetchAbort.abort();
      this.activeFetchAbort = null;
    }
    if (this.localTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.localTimerId);
      this.localTimerId = null;
    }
    if (this.cloudRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.cloudRafId);
      this.cloudRafId = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        this.audioEl.ontimeupdate = null;
        this.audioEl.onloadedmetadata = null;
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  private persistPosition() {
    if (!this.settings.rememberPosition) return;
    const passage = this.queue[this.currentIndex];
    if (!passage) return;
    const activeTok = this.tokens.find((t) => t.isWord && t.wordIndex === this.activeWordIndex);
    saveSefariaAudioLastPosition({
      ref: passage.ref,
      sectionRef: passage.sectionRef,
      passageId: passage.id,
      passageIndex: this.currentIndex,
      charOffset: activeTok?.startChar ?? this.localCharCursor,
      elapsedSec: Math.round(this.currentTimeSec * 10) / 10,
      sourceChoice: this.sourceChoice,
      readingMode: this.readingMode,
      updatedAt: new Date().toISOString(),
    });
  }

  /** Replace queue when changing chapters or launching playback on a passage. */
  async startSession(params: {
    queue: SefariaTtsPassage[];
    startIndex?: number;
    readingMode?: SefariaTtsReadingMode;
    sourceChoice?: SefariaAudioSourceChoice;
    autoplay?: boolean;
    startCharOffset?: number;
  }): Promise<void> {
    this.initVoicesListener();
    this.stopActiveDriversOnly();

    const cleanQueue = params.queue.filter(Boolean);
    if (cleanQueue.length === 0) {
      this.isOpen = true;
      this.isMinimized = false;
      this.queue = [];
      this.currentIndex = 0;
      this.status = 'error';
      this.error = {
        code: 'invalid_passage',
        messageKa: 'წასაკითხი მონაკვეთი ვერ მოიძებნა.',
        canRetry: false,
        canFallbackLocal: false,
      };
      this.emit();
      return;
    }

    this.queue = cleanQueue;
    this.currentIndex = Math.max(0, Math.min(cleanQueue.length - 1, params.startIndex ?? 0));
    if (params.readingMode) this.readingMode = params.readingMode;
    if (params.sourceChoice) this.sourceChoice = params.sourceChoice;
    this.isOpen = true;
    this.isMinimized = false;
    this.error = null;
    this.statusHintKa = null;

    this.prepareCurrentPassageMetrics(params.startCharOffset ?? 0);

    if (params.autoplay !== false) {
      await this.playCurrent(params.startCharOffset ?? 0);
    } else {
      this.status = 'idle';
      this.emit();
    }
  }

  /** Update passage queue gracefully (e.g. when a translation arrives or chapter reloads). */
  updateQueuePassages(nextQueue: SefariaTtsPassage[]) {
    if (nextQueue.length === 0) return;
    const currentId = this.queue[this.currentIndex]?.id;
    this.queue = nextQueue;
    if (currentId) {
      const foundIdx = nextQueue.findIndex((p) => p.id === currentId);
      if (foundIdx >= 0) this.currentIndex = foundIdx;
    }
    this.emit();
  }

  private prepareCurrentPassageMetrics(startCharOffset = 0) {
    const passage = this.queue[this.currentIndex];
    if (!passage) {
      this.spokenText = '';
      this.tokens = [];
      this.totalWeight = 1;
      this.activeWordIndex = -1;
      this.activeSentenceIndex = -1;
      this.currentTimeSec = 0;
      this.durationSec = 0;
      return;
    }

    const resolved = resolvePassageSpeechContent(passage, this.sourceChoice, this.readingMode);
    this.activeLanguage = resolved.lang;
    this.spokenText = resolved.text;

    const tokenized = tokenizeSpeechText(resolved.text);
    this.tokens = tokenized.tokens;
    this.totalWeight = tokenized.totalWeight;
    this.durationSec = estimateDurationSeconds(resolved.text, resolved.lang, this.speed);
    this.durationIsEstimated = true;

    if (startCharOffset > 0) {
      const tok = findTokenAtCharOffset(this.tokens, startCharOffset);
      this.activeWordIndex = tok ? tok.wordIndex : -1;
      this.activeSentenceIndex = tok ? tok.sentenceIndex : -1;
      this.localCharCursor = startCharOffset;
      this.currentTimeSec =
        tok && this.durationSec > 0
          ? (tok.startWeight / this.totalWeight) * this.durationSec
          : 0;
    } else {
      const firstWord = this.tokens.find((t) => t.isWord) ?? null;
      this.activeWordIndex = firstWord ? firstWord.wordIndex : -1;
      this.activeSentenceIndex = firstWord ? firstWord.sentenceIndex : -1;
      this.localCharCursor = 0;
      this.currentTimeSec = 0;
    }
  }

  private async fetchCloudWavUrl(
    text: string,
    lang: SefariaAudioLanguage,
    signal: AbortSignal,
  ): Promise<{ blobUrl: string; duration: number }> {
    const key = `${this.settings.defaultCloudVoice}|${lang}|${this.settings.audioQuality}|${text}`;
    const cached = this.audioCache.get(key);
    if (cached) {
      // refresh LRU position
      this.audioCache.delete(key);
      this.audioCache.set(key, cached);
      return cached;
    }
    const existingFlight = this.inFlightCache.get(key);
    if (existingFlight) return existingFlight;

    const task = (async () => {
      const res = await fetch('/api/talmud/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal,
        body: JSON.stringify({
          mode: 'sefaria',
          text: text.slice(0, 1800),
          lang,
          voice: this.settings.defaultCloudVoice,
          quality: this.settings.audioQuality,
        }),
      });

      if (!res.ok) {
        let code = '';
        try {
          const j = (await res.json()) as { error?: string };
          code = j.error || '';
        } catch {
          // ignore
        }
        const err = new Error(code || `http_${res.status}`) as Error & { status?: number; code?: string };
        err.status = res.status;
        err.code = code;
        throw err;
      }

      const blob = await res.blob();
      if (!blob || blob.size < 32) {
        const err = new Error('audio_decode_error') as Error & { code?: string };
        err.code = 'audio_decode_error';
        throw err;
      }
      const blobUrl = URL.createObjectURL(blob);

      // Evict oldest entry when LRU cache exceeds cap
      if (this.audioCache.size >= MAX_AUDIO_CACHE) {
        const oldestKey = this.audioCache.keys().next().value;
        if (oldestKey) {
          const old = this.audioCache.get(oldestKey);
          if (old) URL.revokeObjectURL(old.blobUrl);
          this.audioCache.delete(oldestKey);
        }
      }
      const entry = { blobUrl, duration: 0 };
      this.audioCache.set(key, entry);
      return entry;
    })();

    this.inFlightCache.set(key, task);
    try {
      return await task;
    } finally {
      this.inFlightCache.delete(key);
    }
  }

  private prefetchNextPassageIfCloud() {
    if (this.activeProvider !== 'cloud-gemini' || this.cloudAvailable === false) return;
    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.queue.length) return;
    if (this.readingMode === 'selected' || this.readingMode === 'paragraph') return;
    const nextPassage = this.queue[nextIdx];
    if (!nextPassage) return;
    const resolved = resolvePassageSpeechContent(nextPassage, this.sourceChoice, this.readingMode);
    if (!resolved.text || resolved.text.length > 1800) return;
    const dummyController = new AbortController();
    this.fetchCloudWavUrl(resolved.text, resolved.lang, dummyController.signal).catch(() => {});
  }

  private classifyError(err: unknown, context: 'cloud' | 'local'): SefariaTtsErrorInfo {
    const status = (err as { status?: number })?.status;
    const code = (err as { code?: string; message?: string })?.code ||
      (err instanceof Error ? err.message : '');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        code: 'offline',
        messageKa: 'ინტერნეტთან კავშირი გაწყვეტილია. სცადეთ მოწყობილობის ხმა ან ხელახლა.',
        canRetry: true,
        canFallbackLocal: true,
      };
    }
    if (status === 429 || code === 'tts_rate_limit') {
      return {
        code: 'rate_limit',
        messageKa: 'აუდიო სერვისის მოთხოვნების ლიმიტი დროებით შეიზღუდა. სცადეთ მოგვიანებით.',
        canRetry: true,
        canFallbackLocal: true,
      };
    }
    if (code === 'NotAllowedError') {
      return {
        code: 'playback_blocked',
        messageKa: 'ბრაუზერმა შეაჩერა ავტომატური დაკვრა. დააჭირეთ დაკვრის ღილაკს.',
        canRetry: true,
        canFallbackLocal: false,
      };
    }
    if (code === 'missing_voice') {
      return {
        code: 'missing_voice',
        messageKa:
          this.activeLanguage === 'ka'
            ? 'ქართული ლოკალური ხმა მოწყობილობაზე ვერ მოიძებნა. სცადეთ ორიგინალი (ებრაული) ან სერვერული AI ხმა.'
            : 'არჩეული ენის ხმა მოწყობილობაზე ვერ მოიძებნა.',
        canRetry: true,
        canFallbackLocal: false,
      };
    }
    if (code === 'audio_decode_error') {
      return {
        code: 'audio_decode_error',
        messageKa: 'აუდიო ფაილის გახსნა ვერ მოხერხდა. სცადეთ ხელახლა.',
        canRetry: true,
        canFallbackLocal: true,
      };
    }
    if (status === 503 || code === 'tts_not_configured' || code === 'missing_gemini_api_key') {
      return {
        code: 'provider_unavailable',
        messageKa: 'სერვერული AI ხმა კონფიგურირებული არ არის. ჩართეთ მოწყობილობის ხმა ან სცადეთ ხელახლა.',
        canRetry: true,
        canFallbackLocal: context === 'cloud',
      };
    }
    return {
      code: 'server_error',
      messageKa: 'აუდიოს ჩატვირთვა ვერ მოხერხდა. სცადეთ ხელახლა.',
      canRetry: true,
      canFallbackLocal: context === 'cloud',
    };
  }

  private async playCurrent(startCharOffset = 0, forceLocal = false): Promise<void> {
    this.stopActiveDriversOnly();
    const session = this.playbackSessionId;
    const passage = this.queue[this.currentIndex];

    if (!passage) {
      this.status = 'error';
      this.error = {
        code: 'invalid_passage',
        messageKa: 'მონაკვეთი არჩეული არ არის.',
        canRetry: false,
        canFallbackLocal: false,
      };
      this.emit();
      return;
    }

    let activePassage = passage;
    if (
      this.sourceChoice === 'ka' &&
      this.readingMode !== 'selected' &&
      !activePassage.georgianText?.trim()
    ) {
      if (this.georgianTranslationResolver) {
        this.error = null;
        this.activeLanguage = 'ka';
        this.statusHintKa = 'ითარგმნება ქართულად…';
        this.status = 'loading';
        this.emit();
        let translated: string | null = null;
        try {
          translated = await this.georgianTranslationResolver(activePassage);
        } catch {
          translated = null;
        }
        if (session !== this.playbackSessionId) return;
        const cleanKa = (translated || '').trim();
        if (cleanKa) {
          activePassage = { ...activePassage, georgianText: cleanKa };
          this.queue = this.queue.map((item, idx) =>
            idx === this.currentIndex ? activePassage : item
          );
        } else {
          this.status = 'error';
          this.statusHintKa = null;
          this.error = {
            code: 'server_error',
            messageKa: 'ქართული თარგმანი ვერ ჩაიტვირთა. სცადეთ ხელახლა.',
            canRetry: true,
            canFallbackLocal: false,
          };
          this.emit();
          return;
        }
      } else {
        this.status = 'error';
        this.statusHintKa = null;
        this.error = {
          code: 'empty_text',
          messageKa: 'ქართული თარგმანი ჯერ არ არის ხელმისაწვდომი.',
          canRetry: true,
          canFallbackLocal: false,
        };
        this.emit();
        return;
      }
    }

    this.prepareCurrentPassageMetrics(startCharOffset);

    if (!this.spokenText.trim()) {
      this.status = 'error';
      this.error = {
        code: 'empty_text',
        messageKa: 'ეს მონაკვეთი ცარიელია — წასაკითხი ტექსტი ვერ მოიძებნა.',
        canRetry: false,
        canFallbackLocal: false,
      };
      this.emit();
      return;
    }

    this.error = null;
    this.statusHintKa = null;
    this.status = 'loading';
    this.emit();

    const enginePref = forceLocal ? 'local' : this.settings.enginePreference;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const canTryCloud =
      enginePref !== 'local' &&
      !isOffline &&
      this.spokenText.length <= 1800 &&
      (enginePref === 'cloud' || this.cloudAvailable !== false);

    if (canTryCloud) {
      const controller = new AbortController();
      this.activeFetchAbort = controller;
      try {
        const cachedEntry = await this.fetchCloudWavUrl(
          this.spokenText,
          this.activeLanguage,
          controller.signal,
        );
        if (session !== this.playbackSessionId) return;
        this.cloudAvailable = true;
        await this.startCloudAudioElement(cachedEntry, session, startCharOffset);
        return;
      } catch (err: unknown) {
        if (session !== this.playbackSessionId) return;
        if ((err as { name?: string })?.name === 'AbortError') return;

        const status = (err as { status?: number })?.status;
        if (status === 503 || status === 401) {
          this.cloudAvailable = false;
        }

        // In 'auto' mode, gracefully try local browser TTS fallback
        if (enginePref === 'auto') {
          const startedLocal = this.startLocalSpeechEngine(session, startCharOffset, true);
          if (startedLocal) return;
          const localErr = this.error as SefariaTtsErrorInfo | null;
          if (localErr?.code === 'missing_voice' && (status === 503 || status === 401)) {
            this.status = 'error';
            this.emit();
            return;
          }
        }

        this.status = 'error';
        this.error = this.classifyError(err, 'cloud');
        this.emit();
        return;
      }
    }

    // Local Browser SpeechSynthesis engine
    const startedLocal = this.startLocalSpeechEngine(session, startCharOffset, false);
    if (!startedLocal && session === this.playbackSessionId) {
      this.status = 'error';
      if (!this.error) {
        this.error = this.classifyError(new Error('missing_voice'), 'local');
      }
      this.emit();
    }
  }

  private async startCloudAudioElement(
    cacheEntry: { blobUrl: string; duration: number },
    session: number,
    startCharOffset: number,
  ): Promise<void> {
    if (typeof Audio === 'undefined') {
      throw new Error('audio_decode_error');
    }

    const audio = this.audioEl ?? new Audio();
    this.audioEl = audio;
    audio.preload = 'auto';
    audio.src = cacheEntry.blobUrl;
    if (startCharOffset === 0) {
      try {
        audio.currentTime = 0;
      } catch {
        // ignore before metadata
      }
    }
    audio.playbackRate = this.speed;
    if ('preservesPitch' in audio) {
      (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
    }
    audio.volume = this.muted ? 0 : this.volume;

    const syncFromAudioTime = () => {
      if (session !== this.playbackSessionId) return;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : this.durationSec;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        cacheEntry.duration = audio.duration;
        this.durationSec = audio.duration;
        this.durationIsEstimated = false;
      }
      this.currentTimeSec = audio.currentTime || 0;
      const progress01 = dur > 0 ? this.currentTimeSec / dur : 0;
      const tok = findTokenAtProgress(this.tokens, this.totalWeight, progress01);
      if (tok) {
        this.activeWordIndex = tok.wordIndex;
        this.activeSentenceIndex = tok.sentenceIndex;
        this.localCharCursor = tok.startChar;
      }
      this.emit();
    };

    audio.onloadedmetadata = () => {
      if (session !== this.playbackSessionId) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.durationSec = audio.duration;
        cacheEntry.duration = audio.duration;
        this.durationIsEstimated = false;
        if (startCharOffset > 0) {
          const tok = findTokenAtCharOffset(this.tokens, startCharOffset);
          if (tok) {
            audio.currentTime = Math.max(
              0,
              Math.min(audio.duration - 0.1, (tok.startWeight / this.totalWeight) * audio.duration),
            );
          }
        }
      }
      this.emit();
    };

    audio.ontimeupdate = syncFromAudioTime;

    audio.onended = () => {
      if (session !== this.playbackSessionId) return;
      this.handlePassageFinished(session);
    };

    audio.onerror = () => {
      if (session !== this.playbackSessionId) return;
      if (this.settings.enginePreference === 'auto') {
        const fellBack = this.startLocalSpeechEngine(session, startCharOffset, true);
        if (fellBack) return;
      }
      this.status = 'error';
      this.error = this.classifyError(new Error('audio_decode_error'), 'cloud');
      this.emit();
    };

    try {
      await audio.play();
      if (session !== this.playbackSessionId) return;
      this.activeProvider = 'cloud-gemini';
      this.status = 'playing';
      this.error = null;
      this.updateMediaSession();
      this.prefetchNextPassageIfCloud();

      const tick = () => {
        if (session !== this.playbackSessionId || this.status !== 'playing') return;
        syncFromAudioTime();
        this.cloudRafId = window.requestAnimationFrame(tick);
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        this.cloudRafId = window.requestAnimationFrame(tick);
      }
      this.emit();
    } catch (err) {
      if (session !== this.playbackSessionId) return;
      const errName = (err as { name?: string })?.name || '';
      if (errName === 'NotAllowedError') {
        this.status = 'paused';
        this.activeProvider = 'cloud-gemini';
        this.error = this.classifyError({ code: 'NotAllowedError' }, 'cloud');
        this.emit();
        return;
      }
      throw err;
    }
  }

  private startLocalSpeechEngine(
    session: number,
    startCharOffset: number,
    isAutoFallback: boolean,
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.error = {
        code: 'unsupported_language',
        messageKa: 'ბრაუზერს არ აქვს აუდიო სინთეზის მხარდაჭერა.',
        canRetry: false,
        canFallbackLocal: false,
      };
      return false;
    }

    const voices = window.speechSynthesis.getVoices?.() ?? this.localVoices;
    this.localVoices = voices;

    const chosenVoice = selectBestLocalVoice(
      voices,
      this.activeLanguage,
      this.settings.defaultLocalVoiceURI,
      this.settings.voiceGender,
    );

    // If voices are enumerated and there is NO Georgian voice on the device, fail honestly rather than reading Georgian as gibberish
    if (this.activeLanguage === 'ka' && voices.length > 0 && !chosenVoice) {
      this.error = {
        code: 'missing_voice',
        messageKa:
          'ქართული ლოკალური ხმა მოწყობილობაზე არ არის. გადაერთეთ „ორიგინალი (ებრაული)“ ხმაზე ან დააყენეთ Gemini AI ხმა.',
        canRetry: true,
        canFallbackLocal: false,
      };
      return false;
    }

    const chunks = splitSpeechChunks(this.spokenText, this.activeLanguage, 220);
    if (chunks.length === 0) return false;

    this.localChunks = chunks;
    let startChunkIdx = 0;
    let elapsedBefore = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      const ch = chunks[i];
      if (!ch) continue;
      if (startCharOffset >= ch.startChar && startCharOffset <= ch.endChar) {
        startChunkIdx = i;
        break;
      }
      if (startCharOffset > ch.endChar) {
        elapsedBefore += ch.estimatedDurationSec / Math.max(0.5, this.speed);
        startChunkIdx = Math.min(chunks.length - 1, i + 1);
      }
    }

    const totalEst = chunks.reduce(
      (acc, ch) => acc + ch.estimatedDurationSec / Math.max(0.5, this.speed),
      0,
    );
    this.durationSec = Math.max(1.5, totalEst);
    this.durationIsEstimated = true;
    this.localChunkIndex = startChunkIdx;
    this.localElapsedBeforeChunk = elapsedBefore;
    this.localBoundarySeen = false;
    this.activeProvider = 'browser-local';
    if (isAutoFallback) {
      this.statusHintKa = 'ჩართულია მოწყობილობის ხმა (ლოკალური სინთეზი)';
    }

    this.speakLocalChunk(session, startChunkIdx);
    return true;
  }

  private speakLocalChunk(session: number, chunkIdx: number) {
    if (session !== this.playbackSessionId) return;
    const chunk = this.localChunks[chunkIdx];
    if (!chunk) {
      this.handlePassageFinished(session);
      return;
    }

    if (this.localTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.localTimerId);
      this.localTimerId = null;
    }

    this.localChunkIndex = chunkIdx;
    this.localChunkStartTimeSec = this.localElapsedBeforeChunk;
    this.localPauseClockStartMs = Date.now();
    this.localCharCursor = chunk.startChar;
    this.activeSentenceIndex = chunk.sentenceIndex;

    const firstTokInChunk = findTokenAtCharOffset(this.tokens, chunk.startChar);
    if (firstTokInChunk) {
      this.activeWordIndex = firstTokInChunk.wordIndex;
    }

    const voices = window.speechSynthesis.getVoices?.() ?? this.localVoices;
    const chosenVoice = selectBestLocalVoice(
      voices,
      this.activeLanguage,
      this.settings.defaultLocalVoiceURI,
      this.settings.voiceGender,
    );

    const UtterCtor =
      typeof SpeechSynthesisUtterance !== 'undefined'
        ? SpeechSynthesisUtterance
        : (window as unknown as { SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance })
            .SpeechSynthesisUtterance;

    if (!UtterCtor) {
      this.status = 'error';
      this.error = {
        code: 'unsupported_language',
        messageKa: 'ბრაუზერს არ აქვს მეტყველების სინთეზის მხარდაჭერა.',
        canRetry: false,
        canFallbackLocal: false,
      };
      this.emit();
      return;
    }

    const utter = new UtterCtor(chunk.text);
    utter.lang =
      this.activeLanguage === 'he' ? 'he-IL' : this.activeLanguage === 'en' ? 'en-US' : 'ka-GE';
    if (chosenVoice) utter.voice = chosenVoice;
    utter.rate = this.speed;
    utter.volume = this.muted ? 0 : this.volume;

    utter.onstart = () => {
      if (session !== this.playbackSessionId) return;
      this.status = 'playing';
      this.error = null;
      this.localPauseClockStartMs = Date.now();
      this.updateMediaSession();
      this.emit();
    };

    utter.onboundary = (evt: SpeechSynthesisEvent) => {
      if (session !== this.playbackSessionId) return;
      if (typeof evt.charIndex === 'number') {
        this.localBoundarySeen = true;
        const absChar = chunk.startChar + evt.charIndex;
        this.localCharCursor = absChar;
        const tok = findTokenAtCharOffset(this.tokens, absChar);
        if (tok) {
          this.activeWordIndex = tok.wordIndex;
          this.activeSentenceIndex = tok.sentenceIndex;
        }
        this.emit();
      }
    };

    utter.onend = () => {
      if (session !== this.playbackSessionId) return;
      if (this.status !== 'playing' && this.status !== 'loading') return;
      this.localElapsedBeforeChunk += chunk.estimatedDurationSec / Math.max(0.5, this.speed);
      this.currentTimeSec = Math.min(this.durationSec, this.localElapsedBeforeChunk);
      this.speakLocalChunk(session, chunkIdx + 1);
    };

    utter.onerror = (evt: SpeechSynthesisErrorEvent) => {
      if (session !== this.playbackSessionId) return;
      const errType = evt?.error || '';
      if (errType === 'canceled' || errType === 'interrupted') return;
      if (this.localTimerId !== null) {
        window.clearInterval(this.localTimerId);
        this.localTimerId = null;
      }
      this.status = 'error';
      this.error =
        errType === 'not-allowed'
          ? this.classifyError({ code: 'NotAllowedError' }, 'local')
          : {
              code: 'playback_blocked',
              messageKa: 'მოწყობილობის ხმით დაკვრა შეწყდა. დააჭირეთ ხელახლა.',
              canRetry: true,
              canFallbackLocal: false,
            };
      this.emit();
    };

    // Update progress clock smoothly; if no onboundary fires from this browser voice, keep sentence highlighted cleanly
    const chunkDur = chunk.estimatedDurationSec / Math.max(0.5, this.speed);
    this.localTimerId = window.setInterval(() => {
      if (session !== this.playbackSessionId || this.status !== 'playing') return;
      const dt = (Date.now() - this.localPauseClockStartMs) / 1000;
      const localProgress = Math.min(0.98, Math.max(0, dt / Math.max(0.4, chunkDur)));
      this.currentTimeSec = Math.min(this.durationSec, this.localChunkStartTimeSec + dt);
      if (!this.localBoundarySeen) {
        this.activeSentenceIndex = chunk.sentenceIndex;
        const approxChar = Math.round(
          chunk.startChar + localProgress * (chunk.endChar - chunk.startChar),
        );
        const tok = findTokenAtCharOffset(this.tokens, approxChar);
        if (tok && this.settings.highlightSentence) {
          this.activeSentenceIndex = tok.sentenceIndex;
        }
      }
      this.emit();
    }, 180);

    try {
      window.speechSynthesis.speak(utter);
      // Sync environments where speak() is queued synchronously without immediate onstart
      if (this.status === 'loading') {
        this.status = 'playing';
        this.updateMediaSession();
        this.emit();
      }
    } catch {
      this.status = 'error';
      this.error = this.classifyError(new Error('playback_blocked'), 'local');
      this.emit();
    }
  }

  private handlePassageFinished(session: number) {
    if (session !== this.playbackSessionId) return;
    if (this.localTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.localTimerId);
      this.localTimerId = null;
    }
    if (this.cloudRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.cloudRafId);
      this.cloudRafId = null;
    }

    const canAdvance =
      this.settings.autoContinue &&
      (this.readingMode === 'chapter' || this.readingMode === 'continuous');

    if (canAdvance && this.currentIndex + 1 < this.queue.length) {
      this.currentIndex += 1;
      this.persistPosition();
      void this.playCurrent(0);
      return;
    }

    if (canAdvance && this.readingMode === 'continuous' && this.onRequestSectionNav) {
      this.status = 'idle';
      this.emit();
      this.onRequestSectionNav('next');
      return;
    }

    this.currentTimeSec = this.durationSec;
    this.status = 'paused';
    this.persistPosition();
    this.emit();
  }

  pause() {
    if (this.status !== 'playing') return;
    if (this.activeProvider === 'cloud-gemini' && this.audioEl) {
      this.audioEl.pause();
    } else if (this.activeProvider === 'browser-local') {
      this.playbackSessionId += 1;
      if (this.localTimerId !== null && typeof window !== 'undefined') {
        window.clearInterval(this.localTimerId);
        this.localTimerId = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    }
    if (this.cloudRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.cloudRafId);
      this.cloudRafId = null;
    }
    this.status = 'paused';
    this.persistPosition();
    this.updateMediaSession();
    this.emit();
  }

  async resume(): Promise<void> {
    if (this.status === 'playing') return;
    if (this.activeProvider === 'cloud-gemini' && this.audioEl && this.audioEl.src) {
      const session = ++this.playbackSessionId;
      try {
        await this.audioEl.play();
        if (session !== this.playbackSessionId) return;
        this.status = 'playing';
        this.error = null;
        this.updateMediaSession();
        const tick = () => {
          if (session !== this.playbackSessionId || this.status !== 'playing' || !this.audioEl) return;
          this.currentTimeSec = this.audioEl.currentTime || 0;
          const dur = Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0
            ? this.audioEl.duration
            : this.durationSec;
          const tok = findTokenAtProgress(this.tokens, this.totalWeight, dur > 0 ? this.currentTimeSec / dur : 0);
          if (tok) {
            this.activeWordIndex = tok.wordIndex;
            this.activeSentenceIndex = tok.sentenceIndex;
            this.localCharCursor = tok.startChar;
          }
          this.emit();
          this.cloudRafId = window.requestAnimationFrame(tick);
        };
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          this.cloudRafId = window.requestAnimationFrame(tick);
        }
        this.emit();
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'NotAllowedError') {
          this.error = this.classifyError({ code: 'NotAllowedError' }, 'cloud');
          this.emit();
          return;
        }
      }
    }
    await this.playCurrent(this.localCharCursor);
  }

  async togglePlayPause(): Promise<void> {
    if (this.status === 'playing') {
      this.pause();
    } else if (this.status === 'paused' || this.status === 'idle' || this.status === 'error') {
      await this.resume();
    }
  }

  async seekToTime(targetSec: number): Promise<void> {
    const dur = Math.max(0.5, this.durationSec || 1);
    const clamped = Math.max(0, Math.min(dur, targetSec));
    const progress01 = clamped / dur;
    const tok = findTokenAtProgress(this.tokens, this.totalWeight, progress01);

    this.currentTimeSec = clamped;
    if (tok) {
      this.activeWordIndex = tok.wordIndex;
      this.activeSentenceIndex = tok.sentenceIndex;
      this.localCharCursor = tok.startChar;
    }

    if (this.activeProvider === 'cloud-gemini' && this.audioEl && this.audioEl.src) {
      try {
        this.audioEl.currentTime = clamped;
      } catch {
        // ignore seek before metadata
      }
      this.emit();
      return;
    }

    if (this.status === 'playing') {
      await this.playCurrent(this.localCharCursor, this.activeProvider === 'browser-local');
    } else {
      this.emit();
    }
  }

  async seekBy(deltaSec: number): Promise<void> {
    const nextTime = this.currentTimeSec + deltaSec;
    if (nextTime < 0 && this.currentIndex > 0) {
      await this.prevPassage();
      return;
    }
    if (this.durationSec > 0 && nextTime > this.durationSec && this.currentIndex + 1 < this.queue.length) {
      await this.nextPassage();
      return;
    }
    await this.seekToTime(nextTime);
  }

  async jumpToPassage(index: number): Promise<void> {
    if (index < 0 || index >= this.queue.length) return;
    this.currentIndex = index;
    await this.playCurrent(0);
  }

  async nextPassage(): Promise<void> {
    if (this.currentIndex + 1 < this.queue.length) {
      this.currentIndex += 1;
      await this.playCurrent(0);
    } else if (this.onRequestSectionNav) {
      this.onRequestSectionNav('next');
    }
  }

  async prevPassage(): Promise<void> {
    if (this.currentTimeSec > 4) {
      await this.seekToTime(0);
      return;
    }
    if (this.currentIndex > 0) {
      this.currentIndex -= 1;
      await this.playCurrent(0);
    } else if (this.onRequestSectionNav) {
      this.onRequestSectionNav('prev');
    }
  }

  async setSpeed(nextSpeed: number): Promise<void> {
    this.speed = nextSpeed;
    if (this.audioEl) {
      this.audioEl.playbackRate = nextSpeed;
      if ('preservesPitch' in this.audioEl) {
        (this.audioEl as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
      }
    }
    if (this.activeProvider === 'browser-local' && this.status === 'playing') {
      await this.playCurrent(this.localCharCursor, true);
      return;
    }
    this.emit();
  }

  setVolume(nextVol: number) {
    this.volume = Math.max(0, Math.min(1, nextVol));
    if (this.volume > 0 && this.muted) this.muted = false;
    if (this.audioEl) {
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
    this.emit();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.audioEl) {
      this.audioEl.volume = this.muted ? 0 : this.volume;
    }
    this.emit();
  }

  async setReadingMode(mode: SefariaTtsReadingMode): Promise<void> {
    this.readingMode = mode;
    if (this.status === 'playing') {
      await this.playCurrent(0);
    } else {
      this.prepareCurrentPassageMetrics(0);
      this.emit();
    }
  }

  async setSourceChoice(choice: SefariaAudioSourceChoice): Promise<void> {
    this.sourceChoice = choice;
    if (
      this.status === 'playing' ||
      this.status === 'loading' ||
      (choice === 'ka' && this.status === 'error')
    ) {
      await this.playCurrent(0);
      return;
    }
    const passage = this.queue[this.currentIndex];
    if (
      choice === 'ka' &&
      passage &&
      !passage.georgianText?.trim() &&
      this.georgianTranslationResolver
    ) {
      this.activeLanguage = 'ka';
      this.statusHintKa = 'ითარგმნება ქართულად…';
      this.emit();
      try {
        const translated = await this.georgianTranslationResolver(passage);
        if (translated && translated.trim()) {
          const updated = { ...passage, georgianText: translated.trim() };
          this.queue = this.queue.map((item, idx) =>
            idx === this.currentIndex ? updated : item
          );
        }
      } catch {
        // leave for play/retry
      }
      this.statusHintKa = null;
    }
    this.prepareCurrentPassageMetrics(0);
    this.emit();
  }

  async retry(): Promise<void> {
    await this.playCurrent(this.localCharCursor, false);
  }

  async fallbackToLocal(): Promise<void> {
    await this.playCurrent(this.localCharCursor, true);
  }

  minimize() {
    this.isMinimized = true;
    this.emit();
  }

  expand() {
    this.isMinimized = false;
    this.emit();
  }

  close() {
    this.persistPosition();
    this.stopActiveDriversOnly();
    this.status = 'idle';
    this.isOpen = false;
    this.isMinimized = false;
    this.activeWordIndex = -1;
    this.activeSentenceIndex = -1;
    this.error = null;
    this.statusHintKa = null;
    this.emit();
  }

  dispose() {
    this.close();
    this.georgianTranslationResolver = null;
    this.audioEl = null;
    this.cloudAvailable = null;
    this.audioCache.forEach((entry) => URL.revokeObjectURL(entry.blobUrl));
    this.audioCache.clear();
  }

  private updateMediaSession() {
    if (!this.settings.backgroundPlayback) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const passage = this.queue[this.currentIndex];
    if (!passage) return;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: passage.labelKa || passage.ref,
          artist: passage.bookTitleKa,
          album: 'სეფარია · აუდიო კითხვა',
        });
      }
      ms.playbackState = this.status === 'playing' ? 'playing' : 'paused';
      ms.setActionHandler('play', () => { void this.resume(); });
      ms.setActionHandler('pause', () => { this.pause(); });
      ms.setActionHandler('seekbackward', () => { void this.seekBy(-15); });
      ms.setActionHandler('seekforward', () => { void this.seekBy(15); });
      ms.setActionHandler('previoustrack', () => { void this.prevPassage(); });
      ms.setActionHandler('nexttrack', () => { void this.nextPassage(); });
    } catch {
      // Ignore platforms with partial MediaSession support
    }
  }
}

export const sefariaTtsEngine = new SefariaTtsController();
