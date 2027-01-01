// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  Search,
  Languages,
  Loader2,
  X,
  Volume2,
  Copy,
  Check,
  RefreshCw,
  Globe,
  Bot,
  MessageSquareText,
  AlertCircle,
  Maximize2,
  Minimize2,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Sun,
  Moon,
} from 'lucide-react';
import { dispatchActiveSacredRef } from '../utils/sefariaCompanionLayout';
import {
  DEFAULT_CHUMASH_ZONE_SIZES,
  DEFAULT_TORAH_FONT,
  TORAH_FONT_OPTIONS,
  canCollapseChumashZone,
  clampOnkelosWidthPct,
  clampRashiHeightPct,
  clampUpperHeightPct,
  findActiveAliyahForPosition,
  getAliyahLabel,
  getAliyahStartsInChapter,
  getSteppedPasuk,
  getTorahFontFamily,
  isDefaultChumashZoneSizes,
  isValidTorahFontId,
  sanitizeChumashZoneSizes,
  type ChumashZoneSizes,
  type ParashaAliyahEntryClient,
  type ParashaAliyotRecordClient,
  type TorahFontId,
} from '../utils/torahLayoutAndAliyot';
import {
  AnalysisMode,
  SelectedDafTarget,
  TalmudSentence,
} from '../types/talmud';
import { publishChavrutaContext } from '../../features/chavruta/globalChavrutaContext';
import {
  SacredRealmId,
  TORAH_BOOKS,
  SacredBookItem,
  numberToHebrewGematria,
} from '../data/tanakhAndHalakhaData';
import { SelectOption } from './SearchableSelect';
import { VoiceSearchMicButton } from './VoiceSearchMicButton';
import {
  fetchSefariaText,
  fetchSefariaLinks,
  searchSefariaLibrary,
  SefariaReaderPage,
  SefariaLinkItem,
  SefariaSearchHit,
} from '../utils/sefariaGeorgianApi';
import {
  setTranslationEngine,
  fetchTranslateProfessional,
  normalizeGeorgianJewishTerms,
  getBackendUrl,
} from '../utils/georgianTranslator';

export interface TorahDafInterfaceProps {
  onChangeRealm: (realm: SacredRealmId) => void;
  initialBookId?: string;
  initialChapter?: number;
  isDark: boolean;
  dafFontSizeScale: number;
  onChangeDafFontSizeScale?: (updater: number | ((prev: number) => number)) => void;
  selectedTarget?: SelectedDafTarget | null;
  onSelectWordOrSentence: (
    word: string,
    sentence: TalmudSentence,
    anchorRect: DOMRect,
    initialMode?: AnalysisMode
  ) => void;
  searchHighlightQuery?: string;
  onNavigateToTalmudDaf?: (tractateId: string, dafId: string, sectionId?: string) => void;
  onRecordCitationReturnPoint?: (origin: {
    fromBookId?: string;
    fromBookNameKa?: string;
    fromBookNameHe?: string;
    fromChapter?: number;
    fromSentenceId?: string | null;
    fromElementId?: string | null;
    fromWindowScrollY: number;
    sourceLabelKa: string;
    sourceLabelHe?: string;
    targetLabelKa?: string;
  }) => void;
  onOpenFloatingSourceDaf?: (req: {
    tractateId: string;
    dafId: string;
    citeHe: string;
    citeEn?: string;
    snippetHe?: string;
    highlightSnippetHe?: string;
    anchorRect?: {
      left: number;
      top: number;
      right: number;
      bottom: number;
      width: number;
      height: number;
    } | null;
    originLabelKa?: string;
    sourceContextLabelKa?: string;
  }) => void;
  onOpenVoiceNav?: () => void;
  onOpenAiNav?: () => void;
  externalFullViewport?: boolean;
  onExternalToggleFullViewport?: () => void;
}

type TorahDisplayMode = 'chumash' | 'bilingual' | 'hebrew' | 'georgian' | 'shnayim-mikra';
type TorahTranslationMode = 'both' | 'ai' | 'google';
type BottomMeforeshId = 'siftei' | 'ramban' | 'ibn-ezra' | 'sforno' | 'or-hachaim' | 'chizkuni';
type ChumashZoneKey = 'mikra' | 'onkelos' | 'rashi' | 'bottom';
type CommentaryFilterId =
  | 'all'
  | 'rashi'
  | 'ramban'
  | 'ibn-ezra'
  | 'sforno'
  | 'or-hachaim'
  | 'chizkuni'
  | 'talmud-midrash'
  | 'other';

interface ChumashChapterComment {
  id: string;
  verse: number;
  commentIndex: number;
  ref: string;
  hebrewText: string;
  englishText: string;
}

interface ChumashActiveSelection {
  kind: 'pasuk' | 'onkelos' | 'rashi' | 'bottom';
  verse: number;
  labelKa: string;
  labelHe: string;
  cacheKey: string;
  hebrew: string;
  english?: string;
  sectionType: 'torah' | 'commentary';
}

interface CanonicalParasha {
  id: string;
  bookId: string;
  nameKa: string;
  nameHe: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
}

interface DualTranslationEntry {
  ai?: string;
  google?: string;
  loadingAi?: boolean;
  loadingGoogle?: boolean;
  errorAi?: boolean;
  errorGoogle?: boolean;
}

interface SavedTorahPrefs {
  bookId: string;
  chapter: number;
  pasuk: number;
  displayMode: TorahDisplayMode;
  translationMode: TorahTranslationMode;
  showOnkelos: boolean;
  showNikud: boolean;
  showTaamim: boolean;
  bottomMeforesh?: BottomMeforeshId;
  collapsedZones?: Partial<Record<ChumashZoneKey, boolean>>;
  zoneSizes?: ChumashZoneSizes;
  globalFont?: TorahFontId;
  zoneFonts?: Partial<Record<ChumashZoneKey, TorahFontId>>;
  torahTheme?: 'light' | 'dark';
}

const TORAH_STATE_KEY = 'torah_sefaria_state_v4';
const TORAH_TRANS_CACHE_KEY = 'torah_dual_trans_cache_v1';

const BOTTOM_MEFORESH_OPTIONS: Array<{
  id: BottomMeforeshId;
  labelHe: string;
  labelKa: string;
  sefariaPrefix: (bookEn: string) => string;
}> = [
  {
    id: 'siftei',
    labelHe: 'שפתי חכמים',
    labelKa: 'სიფთეი ხახამიმი',
    sefariaPrefix: (b) => `Siftei Chakhamim, ${b}`,
  },
  {
    id: 'ramban',
    labelHe: 'רמב"ן',
    labelKa: 'რამბანი',
    sefariaPrefix: (b) => `Ramban on ${b}`,
  },
  {
    id: 'ibn-ezra',
    labelHe: 'אבן עזרא',
    labelKa: 'იბნ ყეზრა',
    sefariaPrefix: (b) => `Ibn Ezra on ${b}`,
  },
  {
    id: 'sforno',
    labelHe: 'ספורנו',
    labelKa: 'სფორნო',
    sefariaPrefix: (b) => `Sforno on ${b}`,
  },
  {
    id: 'or-hachaim',
    labelHe: 'אור החיים',
    labelKa: 'ორ ჰახაიმი',
    sefariaPrefix: (b) => `Or HaChaim on ${b}`,
  },
  {
    id: 'chizkuni',
    labelHe: 'חזקוני',
    labelKa: 'ხიზკუნი',
    sefariaPrefix: (b) => `Chizkuni, ${b}`,
  },
];

const CHUMASH_SHORT_META: Record<string, { shortKa: string; shortHe: string; subtitleKa: string }> = {
  Genesis: { shortKa: 'ბერეშით', shortHe: 'בראשית', subtitleKa: 'დაბადება' },
  Exodus: { shortKa: 'შემოთ', shortHe: 'שמות', subtitleKa: 'გამოსვლა' },
  Leviticus: { shortKa: 'ვაიკრა', shortHe: 'ויקרא', subtitleKa: 'ლევიანნი' },
  Numbers: { shortKa: 'ბამიდბარ', shortHe: 'במדבר', subtitleKa: 'რიცხვნი' },
  Deuteronomy: { shortKa: 'დევარიმ', shortHe: 'דברים', subtitleKa: 'მეორე რჯული' },
};

const CANONICAL_PARASHOT: CanonicalParasha[] = [
  // Genesis
  { id: 'bereshit', bookId: 'Genesis', nameKa: 'ბერეშითი', nameHe: 'בראשית', startChapter: 1, startVerse: 1, endChapter: 6, endVerse: 8 },
  { id: 'noach', bookId: 'Genesis', nameKa: 'ნოახი', nameHe: 'נח', startChapter: 6, startVerse: 9, endChapter: 11, endVerse: 32 },
  { id: 'lech-lecha', bookId: 'Genesis', nameKa: 'ლეხ-ლეხა', nameHe: 'לך לך', startChapter: 12, startVerse: 1, endChapter: 17, endVerse: 27 },
  { id: 'vayera', bookId: 'Genesis', nameKa: 'ვაიერა', nameHe: 'וירא', startChapter: 18, startVerse: 1, endChapter: 22, endVerse: 24 },
  { id: 'chayei-sarah', bookId: 'Genesis', nameKa: 'ხაიეი სარა', nameHe: 'חיי שרה', startChapter: 23, startVerse: 1, endChapter: 25, endVerse: 18 },
  { id: 'toldot', bookId: 'Genesis', nameKa: 'თოლდოთი', nameHe: 'תולדות', startChapter: 25, startVerse: 19, endChapter: 28, endVerse: 9 },
  { id: 'vayetzei', bookId: 'Genesis', nameKa: 'ვაიეცე', nameHe: 'ויצא', startChapter: 28, startVerse: 10, endChapter: 32, endVerse: 3 },
  { id: 'vayishlach', bookId: 'Genesis', nameKa: 'ვაიიშლახი', nameHe: 'וישלח', startChapter: 32, startVerse: 4, endChapter: 36, endVerse: 43 },
  { id: 'vayeshev', bookId: 'Genesis', nameKa: 'ვაიეშევი', nameHe: 'וישב', startChapter: 37, startVerse: 1, endChapter: 40, endVerse: 23 },
  { id: 'miketz', bookId: 'Genesis', nameKa: 'მიკეცი', nameHe: 'מקץ', startChapter: 41, startVerse: 1, endChapter: 44, endVerse: 17 },
  { id: 'vayigash', bookId: 'Genesis', nameKa: 'ვაიიგაში', nameHe: 'ויגש', startChapter: 44, startVerse: 18, endChapter: 47, endVerse: 27 },
  { id: 'vayechi', bookId: 'Genesis', nameKa: 'ვაიეხი', nameHe: 'ויחי', startChapter: 47, startVerse: 28, endChapter: 50, endVerse: 26 },
  // Exodus
  { id: 'shemot', bookId: 'Exodus', nameKa: 'შემოთი', nameHe: 'שמות', startChapter: 1, startVerse: 1, endChapter: 6, endVerse: 1 },
  { id: 'vaera', bookId: 'Exodus', nameKa: 'ვაერა', nameHe: 'וארא', startChapter: 6, startVerse: 2, endChapter: 9, endVerse: 35 },
  { id: 'bo', bookId: 'Exodus', nameKa: 'ბო', nameHe: 'בא', startChapter: 10, startVerse: 1, endChapter: 13, endVerse: 16 },
  { id: 'beshalach', bookId: 'Exodus', nameKa: 'ბეშალახი', nameHe: 'בשלח', startChapter: 13, startVerse: 17, endChapter: 17, endVerse: 16 },
  { id: 'yitro', bookId: 'Exodus', nameKa: 'ითრო', nameHe: 'יתרו', startChapter: 18, startVerse: 1, endChapter: 20, endVerse: 23 },
  { id: 'mishpatim', bookId: 'Exodus', nameKa: 'მიშფატიმი', nameHe: 'משפטים', startChapter: 21, startVerse: 1, endChapter: 24, endVerse: 18 },
  { id: 'terumah', bookId: 'Exodus', nameKa: 'თერუმა', nameHe: 'תרומה', startChapter: 25, startVerse: 1, endChapter: 27, endVerse: 19 },
  { id: 'tetzaveh', bookId: 'Exodus', nameKa: 'თეცავე', nameHe: 'תצוה', startChapter: 27, startVerse: 20, endChapter: 30, endVerse: 10 },
  { id: 'ki-tisa', bookId: 'Exodus', nameKa: 'ქი თისა', nameHe: 'כי תשא', startChapter: 30, startVerse: 11, endChapter: 34, endVerse: 35 },
  { id: 'vayakhel', bookId: 'Exodus', nameKa: 'ვაიაკჰელი', nameHe: 'ויקהל', startChapter: 35, startVerse: 1, endChapter: 38, endVerse: 20 },
  { id: 'pekudei', bookId: 'Exodus', nameKa: 'ფეკუდეი', nameHe: 'פקודי', startChapter: 38, startVerse: 21, endChapter: 40, endVerse: 38 },
  // Leviticus
  { id: 'vayikra', bookId: 'Leviticus', nameKa: 'ვაიკრა', nameHe: 'ויקרא', startChapter: 1, startVerse: 1, endChapter: 5, endVerse: 26 },
  { id: 'tzav', bookId: 'Leviticus', nameKa: 'ცავი', nameHe: 'צו', startChapter: 6, startVerse: 1, endChapter: 8, endVerse: 36 },
  { id: 'shemini', bookId: 'Leviticus', nameKa: 'შემინი', nameHe: 'שמיני', startChapter: 9, startVerse: 1, endChapter: 11, endVerse: 47 },
  { id: 'tazria', bookId: 'Leviticus', nameKa: 'თაზრიაყ', nameHe: 'תזריע', startChapter: 12, startVerse: 1, endChapter: 13, endVerse: 59 },
  { id: 'metzora', bookId: 'Leviticus', nameKa: 'მეცორაყ', nameHe: 'מצורע', startChapter: 14, startVerse: 1, endChapter: 15, endVerse: 33 },
  { id: 'acharei-mot', bookId: 'Leviticus', nameKa: 'ახარეი მოთი', nameHe: 'אחרי מות', startChapter: 16, startVerse: 1, endChapter: 18, endVerse: 30 },
  { id: 'kedoshim', bookId: 'Leviticus', nameKa: 'კედოშიმი', nameHe: 'קדושים', startChapter: 19, startVerse: 1, endChapter: 20, endVerse: 27 },
  { id: 'emor', bookId: 'Leviticus', nameKa: 'ემორი', nameHe: 'אמור', startChapter: 21, startVerse: 1, endChapter: 24, endVerse: 23 },
  { id: 'behar', bookId: 'Leviticus', nameKa: 'ბეჰარი', nameHe: 'בהר', startChapter: 25, startVerse: 1, endChapter: 26, endVerse: 2 },
  { id: 'bechukotai', bookId: 'Leviticus', nameKa: 'ბეხუკოთაი', nameHe: 'בחקתי', startChapter: 26, startVerse: 3, endChapter: 27, endVerse: 34 },
  // Numbers
  { id: 'bamidbar', bookId: 'Numbers', nameKa: 'ბამიდბარი', nameHe: 'במדבר', startChapter: 1, startVerse: 1, endChapter: 4, endVerse: 20 },
  { id: 'naso', bookId: 'Numbers', nameKa: 'ნასო', nameHe: 'נשא', startChapter: 4, startVerse: 21, endChapter: 7, endVerse: 89 },
  { id: 'behaalotcha', bookId: 'Numbers', nameKa: 'ბეჰაყალოთხა', nameHe: 'בהעלתך', startChapter: 8, startVerse: 1, endChapter: 12, endVerse: 16 },
  { id: 'shelach', bookId: 'Numbers', nameKa: 'შელახი', nameHe: 'שלח לך', startChapter: 13, startVerse: 1, endChapter: 15, endVerse: 41 },
  { id: 'korach', bookId: 'Numbers', nameKa: 'კორახი', nameHe: 'קרח', startChapter: 16, startVerse: 1, endChapter: 18, endVerse: 32 },
  { id: 'chukat', bookId: 'Numbers', nameKa: 'ხუკათი', nameHe: 'חקת', startChapter: 19, startVerse: 1, endChapter: 22, endVerse: 1 },
  { id: 'balak', bookId: 'Numbers', nameKa: 'ბალაკი', nameHe: 'בלק', startChapter: 22, startVerse: 2, endChapter: 25, endVerse: 9 },
  { id: 'pinchas', bookId: 'Numbers', nameKa: 'ფინხასი', nameHe: 'פינחס', startChapter: 25, startVerse: 10, endChapter: 30, endVerse: 1 },
  { id: 'matot', bookId: 'Numbers', nameKa: 'მატოთი', nameHe: 'מטות', startChapter: 30, startVerse: 2, endChapter: 32, endVerse: 42 },
  { id: 'masei', bookId: 'Numbers', nameKa: 'მასყეი', nameHe: 'מסעי', startChapter: 33, startVerse: 1, endChapter: 36, endVerse: 13 },
  // Deuteronomy
  { id: 'devarim', bookId: 'Deuteronomy', nameKa: 'დევარიმი', nameHe: 'דברים', startChapter: 1, startVerse: 1, endChapter: 3, endVerse: 22 },
  { id: 'vaetchanan', bookId: 'Deuteronomy', nameKa: 'ვაეთხანანი', nameHe: 'ואתחנן', startChapter: 3, startVerse: 23, endChapter: 7, endVerse: 11 },
  { id: 'ekev', bookId: 'Deuteronomy', nameKa: 'ყეკევი', nameHe: 'עקב', startChapter: 7, startVerse: 12, endChapter: 11, endVerse: 25 },
  { id: 'reeh', bookId: 'Deuteronomy', nameKa: 'რეე', nameHe: 'ראה', startChapter: 11, startVerse: 26, endChapter: 16, endVerse: 17 },
  { id: 'shoftim', bookId: 'Deuteronomy', nameKa: 'შოფტიმი', nameHe: 'שופטים', startChapter: 16, startVerse: 18, endChapter: 21, endVerse: 9 },
  { id: 'ki-tetzei', bookId: 'Deuteronomy', nameKa: 'ქი თეცე', nameHe: 'כי תצא', startChapter: 21, startVerse: 10, endChapter: 25, endVerse: 19 },
  { id: 'ki-tavo', bookId: 'Deuteronomy', nameKa: 'ქი თავო', nameHe: 'כי תבוא', startChapter: 26, startVerse: 1, endChapter: 29, endVerse: 8 },
  { id: 'nitzavim', bookId: 'Deuteronomy', nameKa: 'ნიცავიმი', nameHe: 'נצבים', startChapter: 29, startVerse: 9, endChapter: 30, endVerse: 20 },
  { id: 'vayelech', bookId: 'Deuteronomy', nameKa: 'ვაიელეხი', nameHe: 'וילך', startChapter: 31, startVerse: 1, endChapter: 31, endVerse: 30 },
  { id: 'haazinu', bookId: 'Deuteronomy', nameKa: 'ჰააზინუ', nameHe: 'האזינו', startChapter: 32, startVerse: 1, endChapter: 32, endVerse: 52 },
  { id: 'vezot-haberakhah', bookId: 'Deuteronomy', nameKa: 'ვეზოთ ჰაბერახა', nameHe: 'וזאת הברכה', startChapter: 33, startVerse: 1, endChapter: 34, endVerse: 12 },
];

const COMMENTARY_FILTERS: Array<{ id: CommentaryFilterId; labelKa: string; labelHe?: string }> = [
  { id: 'all', labelKa: 'ყველა' },
  { id: 'rashi', labelKa: 'რაში', labelHe: 'רש״י' },
  { id: 'ramban', labelKa: 'რამბანი', labelHe: 'רמב״ן' },
  { id: 'ibn-ezra', labelKa: 'იბნ ყეზრა', labelHe: 'אבן עזרא' },
  { id: 'sforno', labelKa: 'სფორნო', labelHe: 'ספורנו' },
  { id: 'or-hachaim', labelKa: 'ორ ჰახაიმი', labelHe: 'אור החיים' },
  { id: 'chizkuni', labelKa: 'ხიზკუნი', labelHe: 'חזקוני' },
  { id: 'talmud-midrash', labelKa: 'თალმუდი / მიდრაში' },
  { id: 'other', labelKa: 'სხვა' },
];

// Session-level caches so revisiting chapters/commentaries is instant
const chapterPageCache = new Map<string, SefariaReaderPage>();
const onkelosPageCache = new Map<string, SefariaReaderPage>();
const verseLinksCache = new Map<string, SefariaLinkItem[]>();
const bookAliyotCache = new Map<string, ParashaAliyotRecordClient[]>();

function loadPersistedDualTranslations(): Record<string, { ai?: string; google?: string }> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(TORAH_TRANS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersistedDualTranslations(map: Record<string, DualTranslationEntry>) {
  try {
    if (typeof window === 'undefined') return;
    const compact: Record<string, { ai?: string; google?: string }> = {};
    const entries = Object.entries(map).slice(-260);
    for (const [k, v] of entries) {
      if (v.ai || v.google) {
        compact[k] = {
          ...(v.ai ? { ai: v.ai } : {}),
          ...(v.google ? { google: v.google } : {}),
        };
      }
    }
    localStorage.setItem(TORAH_TRANS_CACHE_KEY, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

function findParashaForRef(bookId: string, chapter: number, verse: number): CanonicalParasha {
  const pos = chapter * 1000 + verse;
  const bookParashot = CANONICAL_PARASHOT.filter((p) => p.bookId === bookId);
  const exact = bookParashot.find(
    (p) => pos >= p.startChapter * 1000 + p.startVerse && pos <= p.endChapter * 1000 + p.endVerse
  );
  return exact || bookParashot[0] || CANONICAL_PARASHOT[0];
}

function formatHebrewDisplay(text: string, showNikud: boolean, showTaamim: boolean): string {
  if (!text) return '';
  let out = text;
  if (!showNikud) {
    out = out.replace(/[\u0591-\u05C7]/g, '');
  } else if (!showTaamim) {
    // Remove cantillation marks (taamim U+0591..U+05AF) while keeping nikud vowels
    out = out.replace(/[\u0591-\u05AF]/g, '');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

function classifyCommentator(link: SefariaLinkItem): CommentaryFilterId {
  const en = (link.commentatorEn || link.ref || '').toLowerCase();
  const cat = (link.category || '').toLowerCase();
  if (en.includes('rashi')) return 'rashi';
  if (en.includes('ramban') || en.includes('nachmanides')) return 'ramban';
  if (en.includes('ibn ezra')) return 'ibn-ezra';
  if (en.includes('sforno')) return 'sforno';
  if (en.includes('or hachaim') || en.includes('ohr hachaim')) return 'or-hachaim';
  if (en.includes('chizkuni')) return 'chizkuni';
  if (cat.includes('talmud') || cat.includes('midrash')) return 'talmud-midrash';
  return 'other';
}

function commentatorPriority(link: SefariaLinkItem): number {
  const en = (link.commentatorEn || link.ref || '').toLowerCase();
  if (en.includes('rashi')) return 1;
  if (en.includes('onkelos') || en.includes('targum')) return 2;
  if (en.includes('ramban')) return 3;
  if (en.includes('ibn ezra')) return 4;
  if (en.includes('sforno')) return 5;
  if (en.includes('or hachaim')) return 6;
  if (en.includes('chizkuni')) return 7;
  if (en.includes('kli yakar')) return 8;
  if (en.includes('rabbeinu bahya')) return 9;
  if (en.includes('baal haturim')) return 10;
  if ((link.category || '').toLowerCase().includes('commentary')) return 15;
  if ((link.category || '').toLowerCase().includes('midrash')) return 20;
  if ((link.category || '').toLowerCase().includes('talmud')) return 22;
  return 30;
}

function parseSefariaTorahRef(rawRef: string): { bookId: string; chapter: number; verse: number } | null {
  const match = rawRef.trim().match(/^(Genesis|Exodus|Leviticus|Numbers|Deuteronomy)\s+(\d+)(?::(\d+))?/i);
  if (!match) return null;
  const book = TORAH_BOOKS.find((b) => b.id.toLowerCase() === match[1].toLowerCase());
  if (!book) return null;
  const chapter = Math.max(1, Math.min(book.chaptersCount, parseInt(match[2], 10) || 1));
  const verse = Math.max(1, parseInt(match[3] || '1', 10) || 1);
  return { bookId: book.id, chapter, verse };
}

/** Direct explicit Gemini AI translation into Georgian (never falls back silently to Google). */
async function translateWithAIExplicit(params: {
  hebrew: string;
  english?: string;
  bookName: string;
  chapter: number;
  sectionType?: string;
}): Promise<string> {
  const he = (params.hebrew || '').trim();
  const en = (params.english || '').trim();
  if (!he && !en) return '';

  const res = await fetchTranslateProfessional({
    hebrewOriginal: he.slice(0, 5000),
    text: en.slice(0, 5000),
    tractate: params.bookName,
    daf: String(params.chapter),
    sectionType: params.sectionType || 'torah',
    targetLang: 'ka',
  });
  if (!res.ok) {
    throw new Error(res.skipped ? 'ai_cooldown_active' : `ai_http_${res.status}`);
  }
  const translated = res.translation.trim();
  if (!translated || !/[\u10A0-\u10FF]/.test(translated)) {
    throw new Error('ai_empty_translation');
  }
  return normalizeGeorgianJewishTerms(translated).replace(/\s{2,}/g, ' ').trim();
}

/** Direct explicit Google Translate into Georgian (browser GTX first, server Google proxy fallback). */
async function translateWithGoogleExplicit(params: {
  hebrew: string;
  english?: string;
}): Promise<string> {
  const en = (params.english || '').trim();
  const he = (params.hebrew || '').trim();
  // Prefer English Sefaria translation when present for higher grammatical fidelity, otherwise vocalized Hebrew
  const sourceText = en.length >= 4 ? en : he;
  const sourceLang = en.length >= 4 ? 'en' : 'iw';
  if (!sourceText) return '';

  const trimmed = sourceText.slice(0, 4500);

  // 1) Direct Google Translate endpoint
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=ka&dt=t&q=${encodeURIComponent(
      trimmed.slice(0, 1400)
    )}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const joined = data[0]
          .map((part: unknown) => (Array.isArray(part) ? String(part[0] || '') : ''))
          .join('')
          .trim();
        if (joined && /[\u10A0-\u10FF]/.test(joined)) {
          return normalizeGeorgianJewishTerms(joined).replace(/\s{2,}/g, ' ').trim();
        }
      }
    }
  } catch {
    // fall through to server proxy
  }

  // 2) Same-origin server Google Translate proxy (deduped + Retry-After cooldown)
  const res = await fetchTranslateProfessional({
    provider: 'google',
    text: trimmed,
    sourceLang,
    targetLang: 'ka',
  });
  if (!res.ok) {
    throw new Error(res.skipped ? 'google_cooldown_active' : `google_http_${res.status}`);
  }
  const translated = res.translation.trim();
  if (!translated || !/[\u10A0-\u10FF]/.test(translated)) {
    throw new Error('google_empty_translation');
  }
  return normalizeGeorgianJewishTerms(translated).replace(/\s{2,}/g, ' ').trim();
}

// Session cache for full-chapter Sefaria commentaries (Rashi, Siftei Chakhamim, Ramban, etc.)
const chapterCommentaryCache = new Map<string, ChumashChapterComment[]>();

function cleanSefariaRawHtml(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/\u200f|\u200e/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitDibburHaMatchil(heText: string): { dh: string; body: string } {
  const clean = heText.trim();
  if (!clean) return { dh: '', body: '' };
  // Traditional printed Rashi / Siftei Chakhamim opening lemma ends at first '.', '—', '–', or ':' within 90 chars
  const match = clean.match(/^(.{2,88}?[.:\u2013\u2014])\s+([\s\S]+)$/);
  if (match) {
    return { dh: match[1].trim(), body: match[2].trim() };
  }
  return { dh: '', body: clean };
}

async function fetchSefariaCommentaryChapter(
  titlePrefix: string,
  chapter: number,
  verseCount: number,
  signal?: AbortSignal
): Promise<ChumashChapterComment[]> {
  const safeCount = Math.max(1, Math.min(180, verseCount || 50));
  const rangeRef = `${titlePrefix} ${chapter}:1-${chapter}:${safeCount}`;
  const chapterOnlyRef = `${titlePrefix} ${chapter}`;
  const cacheKey = `${titlePrefix}:${chapter}`;
  const cached = chapterCommentaryCache.get(cacheKey);
  if (cached) return cached;

  let data: { he?: unknown[]; text?: unknown[] } | null = null;
  // 1) Try same-origin Sefaria proxy with explicit verse range (bypasses pad=1 single-verse truncation!)
  try {
    const proxyRes = await fetch(
      `/api/talmud/sefaria?action=text&ref=${encodeURIComponent(rangeRef)}`,
      { signal }
    );
    if (proxyRes.ok) {
      const json = await proxyRes.json();
      if (json && !json.error && (Array.isArray(json.he) || Array.isArray(json.text))) {
        data = json;
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }

  // 2) Direct Sefaria API fallback with pad=0
  if (!data) {
    try {
      const directRes = await fetch(
        `https://www.sefaria.org/api/texts/${encodeURIComponent(chapterOnlyRef)}?context=0&commentary=0&pad=0`,
        { signal }
      );
      if (directRes.ok) {
        const json = await directRes.json();
        if (json && !json.error) data = json;
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
    }
  }

  if (!data) return [];

  const heArr = Array.isArray(data.he) ? data.he : [];
  const enArr = Array.isArray(data.text) ? data.text : [];
  const maxVerses = Math.max(heArr.length, enArr.length);
  const items: ChumashChapterComment[] = [];

  for (let vIdx = 0; vIdx < maxVerses; vIdx++) {
    const verseNum = vIdx + 1;
    const heRaw = heArr[vIdx];
    const enRaw = enArr[vIdx];

    if (Array.isArray(heRaw) || Array.isArray(enRaw)) {
      const heList = Array.isArray(heRaw) ? heRaw : [];
      const enList = Array.isArray(enRaw) ? enRaw : [];
      const cLen = Math.max(heList.length, enList.length);
      for (let cIdx = 0; cIdx < cLen; cIdx++) {
        const he = cleanSefariaRawHtml(heList[cIdx]);
        const en = cleanSefariaRawHtml(enList[cIdx]);
        if (!he && !en) continue;
        const ref = `${titlePrefix} ${chapter}:${verseNum}:${cIdx + 1}`;
        items.push({
          id: ref,
          verse: verseNum,
          commentIndex: cIdx + 1,
          ref,
          hebrewText: he,
          englishText: en,
        });
      }
    } else {
      const he = cleanSefariaRawHtml(heRaw);
      const en = cleanSefariaRawHtml(enRaw);
      if (!he && !en) continue;
      const ref = `${titlePrefix} ${chapter}:${verseNum}:1`;
      items.push({
        id: ref,
        verse: verseNum,
        commentIndex: 1,
        ref,
        hebrewText: he,
        englishText: en,
      });
    }
  }

  chapterCommentaryCache.set(cacheKey, items);
  return items;
}

export const TorahDafInterface: React.FC<TorahDafInterfaceProps> = React.memo(({
  initialBookId,
  initialChapter,
  isDark: appIsDark,
  dafFontSizeScale,
  onSelectWordOrSentence,
  searchHighlightQuery,
  externalFullViewport = false,
  onExternalToggleFullViewport,
}) => {
  // Hydrate saved state cleanly
  const initialPrefs = useMemo<SavedTorahPrefs>(() => {
    const validInitBook = TORAH_BOOKS.find((b) => b.id === initialBookId)?.id;
    let saved: Partial<SavedTorahPrefs> = {};
    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(TORAH_STATE_KEY);
        if (raw) saved = JSON.parse(raw);
      }
    } catch {
      // ignore
    }
    const bookId = validInitBook || TORAH_BOOKS.find((b) => b.id === saved.bookId)?.id || 'Genesis';
    const bookObj = TORAH_BOOKS.find((b) => b.id === bookId) || TORAH_BOOKS[0];
    const rawChapter =
      initialChapter && initialChapter >= 1
        ? initialChapter
        : typeof saved.chapter === 'number'
          ? saved.chapter
          : 1;
    const chapter = Math.max(1, Math.min(bookObj.chaptersCount, rawChapter));
    const pasuk = typeof saved.pasuk === 'number' && saved.pasuk >= 1 ? saved.pasuk : 1;

    const sanitizedCollapsed: Partial<Record<ChumashZoneKey, boolean>> = {};
    if (saved.collapsedZones && typeof saved.collapsedZones === 'object') {
      for (const k of ['mikra', 'onkelos', 'rashi', 'bottom'] as ChumashZoneKey[]) {
        if (saved.collapsedZones[k] === true) sanitizedCollapsed[k] = true;
      }
    }
    const sanitizedZoneFonts: Partial<Record<ChumashZoneKey, TorahFontId>> = {};
    if (saved.zoneFonts && typeof saved.zoneFonts === 'object') {
      for (const k of ['mikra', 'onkelos', 'rashi', 'bottom'] as ChumashZoneKey[]) {
        const f = saved.zoneFonts[k];
        if (isValidTorahFontId(f)) sanitizedZoneFonts[k] = f;
      }
    }

    return {
      bookId,
      chapter,
      pasuk,
      displayMode: saved.displayMode || 'chumash',
      translationMode: saved.translationMode || 'both',
      showOnkelos: typeof saved.showOnkelos === 'boolean' ? saved.showOnkelos : true,
      showNikud: typeof saved.showNikud === 'boolean' ? saved.showNikud : true,
      showTaamim: typeof saved.showTaamim === 'boolean' ? saved.showTaamim : true,
      bottomMeforesh: saved.bottomMeforesh || 'siftei',
      collapsedZones: sanitizedCollapsed,
      zoneSizes: sanitizeChumashZoneSizes(saved.zoneSizes),
      globalFont: isValidTorahFontId(saved.globalFont) ? saved.globalFont : DEFAULT_TORAH_FONT,
      zoneFonts: sanitizedZoneFonts,
      torahTheme: saved.torahTheme === 'dark' || saved.torahTheme === 'light' ? saved.torahTheme : undefined,
    };
  }, [initialBookId, initialChapter]);

  const [selectedBookId, setSelectedBookId] = useState<string>(initialPrefs.bookId);
  const [selectedChapter, setSelectedChapter] = useState<number>(initialPrefs.chapter);
  const [selectedPasuk, setSelectedPasuk] = useState<number>(initialPrefs.pasuk);
  const [displayMode, setDisplayMode] = useState<TorahDisplayMode>(initialPrefs.displayMode);
  const [translationMode, setTranslationMode] = useState<TorahTranslationMode>(initialPrefs.translationMode);
  const [showOnkelos, setShowOnkelos] = useState<boolean>(initialPrefs.showOnkelos);
  const [showNikud, setShowNikud] = useState<boolean>(initialPrefs.showNikud);
  const [showTaamim, setShowTaamim] = useState<boolean>(initialPrefs.showTaamim);
  const [bottomMeforesh, setBottomMeforesh] = useState<BottomMeforeshId>(
    initialPrefs.bottomMeforesh || 'siftei'
  );
  const [collapsedZones, setCollapsedZones] = useState<Partial<Record<ChumashZoneKey, boolean>>>(
    initialPrefs.collapsedZones || {}
  );
  const [zoneSizes, setZoneSizes] = useState<ChumashZoneSizes>(
    initialPrefs.zoneSizes || { ...DEFAULT_CHUMASH_ZONE_SIZES }
  );
  const [globalFont, setGlobalFont] = useState<TorahFontId>(
    initialPrefs.globalFont || DEFAULT_TORAH_FONT
  );
  const [zoneFonts, setZoneFonts] = useState<Partial<Record<ChumashZoneKey, TorahFontId>>>(
    initialPrefs.zoneFonts || {}
  );
  const [torahTheme, setTorahTheme] = useState<'light' | 'dark' | undefined>(
    initialPrefs.torahTheme
  );
  const isDark = torahTheme ? torahTheme === 'dark' : appIsDark;
  const toggleTorahTheme = useCallback(() => {
    setTorahTheme((prev) => {
      const currentDark = prev ? prev === 'dark' : appIsDark;
      return currentDark ? 'light' : 'dark';
    });
  }, [appIsDark]);
  const [openFontMenu, setOpenFontMenu] = useState<ChumashZoneKey | 'global' | null>(null);
  const [fontMenuAnchor, setFontMenuAnchor] = useState<{
    left: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const [aliyahMenuOpen, setAliyahMenuOpen] = useState<boolean>(false);
  const [bookAliyot, setBookAliyot] = useState<ParashaAliyotRecordClient[]>([]);
  const [draggingDivider, setDraggingDivider] = useState<
    'onkelos-width' | 'upper-height' | 'rashi-height' | null
  >(null);
  const dividerDragRef = useRef<{
    kind: 'onkelos-width' | 'upper-height' | 'rashi-height';
    startX: number;
    startY: number;
    startSizes: ChumashZoneSizes;
    containerW: number;
    containerH: number;
  } | null>(null);
  const chumashBodyRef = useRef<HTMLDivElement | null>(null);
  const upperTierRowRef = useRef<HTMLDivElement | null>(null);
  const [chumashFocus, setChumashFocus] = useState<ChumashActiveSelection | null>(null);
  // Slide-up parallel AI + Google Translate drawer (opens on demand when tapping text or bottom dock button)
  const [isTranslationSheetOpen, setIsTranslationSheetOpen] = useState<boolean>(false);
  // Independent internal zoom per Chumash box (Mikra, Onkelos, Rashi, Bottom Meforesh)
  const [zoneZoom, setZoneZoom] = useState<Record<ChumashZoneKey, number>>({
    mikra: 1,
    onkelos: 1,
    rashi: 1,
    bottom: 1,
  });
  const zoneZoomRef = useRef(zoneZoom);
  zoneZoomRef.current = zoneZoom;
  const chumashArticleRef = useRef<HTMLElement | null>(null);
  const zoneRefs = useRef<Record<ChumashZoneKey, HTMLDivElement | null>>({
    mikra: null,
    onkelos: null,
    rashi: null,
    bottom: null,
  });
  const pinchStateRef = useRef<{
    zone: ChumashZoneKey;
    startDist: number;
    startZoom: number;
  } | null>(null);

  const adjustZoneZoom = useCallback((zone: ChumashZoneKey, delta: number) => {
    setZoneZoom((prev) => ({
      ...prev,
      [zone]: Math.max(0.65, Math.min(2.4, Number((prev[zone] + delta).toFixed(2)))),
    }));
  }, []);

  const resetZoneZoom = useCallback((zone: ChumashZoneKey) => {
    setZoneZoom((prev) => ({ ...prev, [zone]: 1 }));
  }, []);

  // Resolve which Chumash pane (mikra, onkelos, rashi, bottom) owns a touch or pointer event
  const resolveZoneAtPoint = useCallback((target: EventTarget | null, clientX: number, clientY: number): ChumashZoneKey | null => {
    const keys: ChumashZoneKey[] = ['onkelos', 'mikra', 'rashi', 'bottom'];
    if (target instanceof Node) {
      for (const k of keys) {
        const el = zoneRefs.current[k];
        if (el && el.contains(target)) return k;
      }
    }
    for (const k of keys) {
      const el = zoneRefs.current[k];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return k;
      }
    }
    return null;
  }, []);

  const [fullscreenZone, setFullscreenZone] = useState<ChumashZoneKey | null>(null);
  const lastChumashTapRef = useRef<{ key: string; time: number } | null>(null);

  // Scroll the corresponding verse/commentary into focus inside each other Chumash section
  const focusLinkedVerseInPanes = useCallback((verse: number, sourceZone?: ChumashZoneKey) => {
    const zones: ChumashZoneKey[] = ['onkelos', 'mikra', 'rashi', 'bottom'];
    requestAnimationFrame(() => {
      for (const z of zones) {
        if (z === sourceZone) continue;
        const container = zoneRefs.current[z];
        if (!container) continue;
        const target = container.querySelector<HTMLElement>(`[data-chumash-verse="${verse}"]`);
        if (!target) continue;
        const cRect = container.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        const nextTop =
          container.scrollTop +
          (tRect.top - cRect.top) -
          Math.max(10, (cRect.height - Math.min(tRect.height, cRect.height * 0.5)) * 0.28);
        container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      }
    });
  }, []);

  // Single tap: cross-highlight & focus linked paragraphs across all 4 sections (never opens modal).
  // Double-tap / double-click: opens the explanation & translation sheet.
  const handleChumashParagraphTap = useCallback(
    (
      itemKey: string,
      verse: number,
      sourceZone: ChumashZoneKey,
      focus: ChumashActiveSelection | null
    ) => {
      setSelectedPasuk(verse);
      setChumashFocus(focus);
      focusLinkedVerseInPanes(verse, sourceZone);

      const now = Date.now();
      const prev = lastChumashTapRef.current;
      if (prev && prev.key === itemKey && now - prev.time < 380) {
        lastChumashTapRef.current = null;
        setIsTranslationSheetOpen(true);
      } else {
        lastChumashTapRef.current = { key: itemKey, time: now };
      }
    },
    [focusLinkedVerseInPanes]
  );

  const resolveZoneFontId = useCallback(
    (zone: ChumashZoneKey): TorahFontId => zoneFonts[zone] || globalFont,
    [zoneFonts, globalFont]
  );

  const toggleZoneCollapse = useCallback(
    (zone: ChumashZoneKey) => {
      setCollapsedZones((prev) => {
        if (!canCollapseChumashZone(zone, prev, showOnkelos)) return prev;
        return { ...prev, [zone]: !prev[zone] };
      });
    },
    [showOnkelos]
  );

  const handleResetChumashLayout = useCallback(() => {
    setZoneSizes({ ...DEFAULT_CHUMASH_ZONE_SIZES });
    setCollapsedZones({});
    setZoneZoom({ mikra: 1, onkelos: 1, rashi: 1, bottom: 1 });
    setFullscreenZone(null);
  }, []);

  const isDefaultLayout = useMemo(() => {
    const anyCollapsed = Object.values(collapsedZones).some(Boolean);
    const anyZoomed = (['mikra', 'onkelos', 'rashi', 'bottom'] as ChumashZoneKey[]).some(
      (z) => Math.abs((zoneZoom[z] ?? 1) - 1) > 0.02
    );
    return !anyCollapsed && !anyZoomed && isDefaultChumashZoneSizes(zoneSizes);
  }, [collapsedZones, zoneZoom, zoneSizes]);

  const startDividerDrag = useCallback(
    (
      kind: 'onkelos-width' | 'upper-height' | 'rashi-height',
      event: React.PointerEvent<HTMLDivElement>
    ) => {
      event.preventDefault();
      event.stopPropagation();
      const bodyEl = chumashBodyRef.current;
      const upperEl = upperTierRowRef.current;
      const containerW = upperEl?.getBoundingClientRect().width || window.innerWidth;
      const containerH = bodyEl?.getBoundingClientRect().height || window.innerHeight * 0.7;
      dividerDragRef.current = {
        kind,
        startX: event.clientX,
        startY: event.clientY,
        startSizes: { ...zoneSizes },
        containerW: Math.max(120, containerW),
        containerH: Math.max(180, containerH),
      };
      setDraggingDivider(kind);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // ignore if unsupported
      }
    },
    [zoneSizes]
  );

  const handleDividerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dividerDragRef.current;
    if (!drag) return;
    event.preventDefault();
    if (drag.kind === 'onkelos-width') {
      // RTL upper row: Onkelos is on the left column, so dragging right increases its width
      const deltaPct = ((event.clientX - drag.startX) / drag.containerW) * 100;
      setZoneSizes((prev) => ({
        ...prev,
        onkelosWidthPct: clampOnkelosWidthPct(drag.startSizes.onkelosWidthPct + deltaPct),
      }));
    } else if (drag.kind === 'upper-height') {
      const deltaPct = ((event.clientY - drag.startY) / drag.containerH) * 100;
      setZoneSizes((prev) => ({
        ...prev,
        upperHeightPct: clampUpperHeightPct(
          drag.startSizes.upperHeightPct + deltaPct,
          prev.rashiHeightPct
        ),
      }));
    } else if (drag.kind === 'rashi-height') {
      const deltaPct = ((event.clientY - drag.startY) / drag.containerH) * 100;
      setZoneSizes((prev) => ({
        ...prev,
        rashiHeightPct: clampRashiHeightPct(
          drag.startSizes.rashiHeightPct + deltaPct,
          prev.upperHeightPct
        ),
      }));
    }
  }, []);

  const endDividerDrag = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    if (event) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }
    dividerDragRef.current = null;
    setDraggingDivider(null);
  }, []);

  const toggleFontMenuAtButton = useCallback(
    (target: ChumashZoneKey | 'global', el: HTMLElement | null) => {
      if (openFontMenu === target) {
        setOpenFontMenu(null);
        setFontMenuAnchor(null);
        return;
      }
      if (el && typeof window !== 'undefined') {
        const rect = el.getBoundingClientRect();
        const menuW = 196;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
        const openUp = window.innerHeight - rect.bottom < 270 && rect.top > 200;
        setFontMenuAnchor(
          openUp
            ? { left, bottom: Math.max(8, window.innerHeight - rect.top + 4) }
            : { left, top: rect.bottom + 4 }
        );
      } else {
        setFontMenuAnchor({ left: 12, top: 64 });
      }
      setAliyahMenuOpen(false);
      setOpenFontMenu(target);
    },
    [openFontMenu]
  );

  const renderFontMenu = (target: ChumashZoneKey | 'global') => {
    if (openFontMenu !== target || !fontMenuAnchor || typeof document === 'undefined') return null;
    const activeId = target === 'global' ? globalFont : resolveZoneFontId(target);
    return createPortal(
      <div
        dir="ltr"
        role="menu"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          left: fontMenuAnchor.left,
          ...(fontMenuAnchor.top !== undefined ? { top: fontMenuAnchor.top } : {}),
          ...(fontMenuAnchor.bottom !== undefined ? { bottom: fontMenuAnchor.bottom } : {}),
        }}
        className={`z-[950] w-48 max-h-[70vh] overflow-y-auto rounded-lg border p-1.5 shadow-xl text-left font-sans ${
          isDark
            ? 'border-[#DFC27C]/30 bg-[#1A1D24] text-[#EFE8D8] shadow-black/70'
            : 'border-[#C8BCA6] bg-[#FCFBF7] text-[#141414]'
        }`}
      >
        <div
          className={`px-2 py-1 text-[9.5px] font-bold tracking-wide border-b mb-1 ${
            isDark
              ? 'text-[#B8AF9B] border-white/10'
              : 'text-neutral-500 border-black/10'
          }`}
        >
          {target === 'global' ? 'საერთო ფონტი (ყველა სექცია)' : 'სექციის ფონტი'}
        </div>
        {TORAH_FONT_OPTIONS.map((opt) => {
          const isSelected = activeId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              data-raw-btn="true"
              data-flat-btn="true"
              onClick={() => {
                if (target === 'global') {
                  setGlobalFont(opt.id);
                  setZoneFonts({});
                } else {
                  setZoneFonts((prev) => ({ ...prev, [target]: opt.id }));
                }
                setOpenFontMenu(null);
                setFontMenuAnchor(null);
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[11px] cursor-pointer transition-colors ${
                isSelected
                  ? isDark
                    ? 'bg-[#986F1D]/40 text-[#FFF9EC] font-bold'
                    : 'bg-[#E4CFA3]/65 text-black font-bold'
                  : isDark
                    ? 'hover:bg-white/10 text-[#E6DFD0]'
                    : 'hover:bg-black/5 text-neutral-800'
              }`}
            >
              <span className="truncate">{opt.labelKa}</span>
              <span
                style={{ fontFamily: opt.family }}
                className={`text-xs shrink-0 ${isDark ? 'text-[#DFC27C]' : 'text-neutral-700'}`}
              >
                אבג
              </span>
            </button>
          );
        })}
        {target !== 'global' && (
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => {
              setGlobalFont(activeId);
              setZoneFonts({});
              setOpenFontMenu(null);
              setFontMenuAnchor(null);
            }}
            className={`mt-1 w-full rounded-md border px-2 py-1 text-[10px] font-bold cursor-pointer transition-colors text-center ${
              isDark
                ? 'border-[#DFC27C]/40 bg-[#2A2417] text-[#E6C981] hover:bg-[#3A301D]'
                : 'border-[#986F1D]/40 bg-[#F3EBD8] text-[#6E4F12] hover:bg-[#EBDDBB]'
            }`}
          >
            ყველა სექციაზე გამოყენება
          </button>
        )}
      </div>,
      document.body
    );
  };

  const renderZoneZoomBar = (zone: ChumashZoneKey) => {
    const pct = Math.round(zoneZoom[zone] * 100);
    const isZoneFs = fullscreenZone === zone;
    const isCollapsed = Boolean(collapsedZones[zone]);
    const canCollapse = canCollapseChumashZone(zone, collapsedZones, showOnkelos);
    return (
      <div
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
        className={`relative inline-flex items-center gap-0.5 rounded-md border px-1 py-0.5 font-sans text-[9.5px] font-bold shrink-0 select-none ${
          isDark
            ? 'border-white/15 bg-[#12151B]/90 text-[#DCD3BE]'
            : 'border-black/15 bg-white/85 text-neutral-700'
        }`}
      >
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          data-zone-font-btn={zone}
          aria-expanded={openFontMenu === zone}
          onClick={(e) => toggleFontMenuAtButton(zone, e.currentTarget)}
          className={`px-1 leading-none cursor-pointer ${
            isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'
          } ${
            openFontMenu === zone
              ? isDark
                ? 'text-[#DFC27C]'
                : 'text-[#7B5915]'
              : ''
          }`}
          title="ფონტის შეცვლა"
          aria-label="ფონტის შეცვლა"
        >
          <span className="font-serif text-[10.5px]">א</span>
        </button>
        <span className={`w-px h-2.5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} aria-hidden="true" />
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => adjustZoneZoom(zone, -0.15)}
          className={`px-0.5 leading-none cursor-pointer ${isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'}`}
          title="დაპატარავება"
          aria-label="დაპატარავება"
        >
          −
        </button>
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => resetZoneZoom(zone)}
          className={`px-0.5 tabular-nums leading-none cursor-pointer ${isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'}`}
          title="100%-ზე დაბრუნება"
        >
          {pct}%
        </button>
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => adjustZoneZoom(zone, 0.15)}
          className={`px-0.5 leading-none cursor-pointer ${isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'}`}
          title="გადიდება"
          aria-label="გადიდება"
        >
          +
        </button>
        {!isZoneFs && (
          <>
            <span className={`w-px h-2.5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} aria-hidden="true" />
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              data-zone-collapse-btn={zone}
              aria-expanded={!isCollapsed}
              disabled={!canCollapse}
              onClick={() => toggleZoneCollapse(zone)}
              className={`px-0.5 leading-none cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center ${
                isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'
              }`}
              title={isCollapsed ? 'სექციის გაშლა' : 'სექციის დაკეცვა'}
              aria-label={isCollapsed ? 'სექციის გაშლა' : 'სექციის დაკეცვა'}
            >
              {zone === 'onkelos' ? (
                isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />
              ) : zone === 'mikra' ? (
                isCollapsed ? <ChevronLeft className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />
              ) : isCollapsed ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>
          </>
        )}
        <span className={`w-px h-2.5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} aria-hidden="true" />
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          data-zone-fullscreen-btn={zone}
          aria-pressed={isZoneFs}
          onClick={() => {
            setFullscreenZone((prev) => {
              if (prev === zone) return null;
              setCollapsedZones((c) => (c[zone] ? { ...c, [zone]: false } : c));
              return zone;
            });
          }}
          className={`px-0.5 leading-none cursor-pointer inline-flex items-center justify-center ${
            isDark ? 'hover:text-[#FFF8E8]' : 'hover:text-black'
          }`}
          title={isZoneFs ? 'მთელი ეკრანიდან გამოსვლა' : 'სექციის მთლიან ეკრანზე გაშლა'}
          aria-label={isZoneFs ? 'მთელი ეკრანიდან გამოსვლა' : 'სექციის მთლიან ეკრანზე გაშლა'}
        >
          {isZoneFs ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
        {renderFontMenu(zone)}
      </div>
    );
  };

  const manualNavRef = useRef<boolean>(Boolean(initialBookId));

  // Sync external initialBookId / initialChapter updates (e.g., from Calendar or citations)
  useEffect(() => {
    if (initialBookId) {
      manualNavRef.current = true;
      const target = TORAH_BOOKS.find((b) => b.id === initialBookId);
      if (target) {
        setSelectedBookId(target.id);
        const nextChap =
          initialChapter && initialChapter >= 1
            ? Math.min(target.chaptersCount, initialChapter)
            : 1;
        setSelectedChapter(nextChap);
        setSelectedPasuk(1);
      }
    }
  }, [initialBookId, initialChapter]);

  // Automatically open on this week's Parasha when entering Torah interface normally
  useEffect(() => {
    if (initialBookId || typeof window === 'undefined') return;
    let cancelled = false;
    const applyWeeklyParasha = (data: {
      bookId?: string;
      startChapter?: number;
      startVerse?: number;
    }) => {
      if (cancelled || manualNavRef.current) return;
      const book = TORAH_BOOKS.find((b) => b.id === data.bookId);
      if (!book) return;
      const chap = Math.max(1, Math.min(book.chaptersCount, Number(data.startChapter) || 1));
      const verse = Math.max(1, Number(data.startVerse) || 1);
      setSelectedBookId(book.id);
      setSelectedChapter(chap);
      setSelectedPasuk(verse);
    };

    try {
      const cachedRaw = window.sessionStorage.getItem('torah_weekly_parasha_v1');
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as {
          expiresAt?: number;
          data?: { bookId?: string; startChapter?: number; startVerse?: number };
        };
        if (parsed?.expiresAt && parsed.expiresAt > Date.now() && parsed.data?.bookId) {
          applyWeeklyParasha(parsed.data);
          return () => {
            cancelled = true;
          };
        }
      }
    } catch {
      // Ignore cache read errors
    }

    void fetch('/api/talmud/weekly-parasha')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.ok || !data.bookId) return;
        try {
          window.sessionStorage.setItem(
            'torah_weekly_parasha_v1',
            JSON.stringify({ expiresAt: Date.now() + 60 * 60 * 1000, data })
          );
        } catch {
          // Ignore cache write errors
        }
        applyWeeklyParasha(data);
      })
      .catch(() => {
        // Keep fallback book/chapter silently when offline
      });

    return () => {
      cancelled = true;
    };
  }, [initialBookId]);

  // Listen to global AI / Google Translate engine setting changes
  useEffect(() => {
    const onGlobalEngineChange = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (detail === 'google' || detail === 'ai') {
        // Keep 'both' intact if user explicitly selected parallel mode, otherwise follow global setting
        setTranslationMode((prev) => (prev === 'both' ? 'both' : detail));
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('talmud-translation-engine-changed', onGlobalEngineChange);
      return () =>
        window.removeEventListener('talmud-translation-engine-changed', onGlobalEngineChange);
    }
  }, []);

  // Persist user Torah reading preferences
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const payload: SavedTorahPrefs = {
          bookId: selectedBookId,
          chapter: selectedChapter,
          pasuk: selectedPasuk,
          displayMode,
          translationMode,
          showOnkelos,
          showNikud,
          showTaamim,
          bottomMeforesh,
          collapsedZones,
          zoneSizes,
          globalFont,
          zoneFonts,
          ...(torahTheme ? { torahTheme } : {}),
        };
        localStorage.setItem(TORAH_STATE_KEY, JSON.stringify(payload));
      }
    } catch {
      // ignore
    }
  }, [
    selectedBookId,
    selectedChapter,
    selectedPasuk,
    displayMode,
    translationMode,
    showOnkelos,
    showNikud,
    showTaamim,
    bottomMeforesh,
    collapsedZones,
    zoneSizes,
    globalFont,
    zoneFonts,
    torahTheme,
  ]);

  const currentBook: SacredBookItem = useMemo(
    () => TORAH_BOOKS.find((b) => b.id === selectedBookId) || TORAH_BOOKS[0],
    [selectedBookId]
  );

  const currentParasha = useMemo(
    () => findParashaForRef(currentBook.id, selectedChapter, selectedPasuk),
    [currentBook.id, selectedChapter, selectedPasuk]
  );

  // Close open font/aliyah popovers on Escape, resize, or outside click
  useEffect(() => {
    if (!openFontMenu && !aliyahMenuOpen) return;
    const closeAll = () => {
      setOpenFontMenu(null);
      setFontMenuAnchor(null);
      setAliyahMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    window.addEventListener('click', closeAll);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', closeAll);
    return () => {
      window.removeEventListener('click', closeAll);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', closeAll);
    };
  }, [openFontMenu, aliyahMenuOpen]);

  // Load canonical Sefaria Aliyot ranges for the active Chumash book (cached per book)
  useEffect(() => {
    const bookId = currentBook.id;
    const cached = bookAliyotCache.get(bookId);
    if (cached) {
      setBookAliyot(cached);
      return;
    }
    let cancelled = false;
    fetch(getBackendUrl(`/api/talmud/parasha-aliyot?book=${encodeURIComponent(bookId)}`))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; parashot?: ParashaAliyotRecordClient[] } | null) => {
        if (cancelled || !data?.ok || !Array.isArray(data.parashot)) return;
        bookAliyotCache.set(bookId, data.parashot);
        setBookAliyot(data.parashot);
      })
      .catch(() => {
        if (!cancelled) setBookAliyot([]);
      });
    return () => {
      cancelled = true;
    };
  }, [currentBook.id]);

  const currentParashaAliyotRecord = useMemo(() => {
    if (bookAliyot.length === 0) return null;
    const normHe = (s: string) => s.replace(/[\u0591-\u05C7\s"״׳'-]/g, '');
    const targetHe = normHe(currentParasha.nameHe || '');
    if (targetHe) {
      const byHe = bookAliyot.find((r) => normHe(r.titleHe) === targetHe);
      if (byHe) return byHe;
    }
    const pos = selectedChapter * 1000 + selectedPasuk;
    return (
      bookAliyot.find((r) => {
        const first = r.aliyot[0];
        const last = r.aliyot.filter((a) => a.number <= 7).slice(-1)[0];
        if (!first || !last) return false;
        return (
          pos >= first.startChapter * 1000 + first.startVerse &&
          pos <= last.endChapter * 1000 + last.endVerse
        );
      }) || null
    );
  }, [bookAliyot, currentParasha.nameHe, selectedChapter, selectedPasuk]);

  const activeAliyah = useMemo(
    () => findActiveAliyahForPosition(currentParashaAliyotRecord, selectedChapter, selectedPasuk),
    [currentParashaAliyotRecord, selectedChapter, selectedPasuk]
  );

  const aliyahStartsInChapter = useMemo(
    () => getAliyahStartsInChapter(bookAliyot, selectedChapter),
    [bookAliyot, selectedChapter]
  );

  const handleJumpToAliyah = useCallback(
    (entry: ParashaAliyahEntryClient) => {
      manualNavRef.current = true;
      setAliyahMenuOpen(false);
      setCollapsedZones((prev) => (prev.mikra ? { ...prev, mikra: false } : prev));
      setSelectedChapter(entry.startChapter);
      setSelectedPasuk(entry.startVerse);
      setTimeout(() => {
        verseRefs.current[entry.startVerse]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        focusLinkedVerseInPanes(entry.startVerse, 'mikra');
      }, 120);
    },
    [focusLinkedVerseInPanes]
  );

  // Sefaria Chapter Data
  const [chapterPage, setChapterPage] = useState<SefariaReaderPage | null>(null);
  const [onkelosPage, setOnkelosPage] = useState<SefariaReaderPage | null>(null);
  const [rashiChapterComments, setRashiChapterComments] = useState<ChumashChapterComment[]>([]);
  const [bottomChapterComments, setBottomChapterComments] = useState<ChumashChapterComment[]>([]);
  const [isLoadingChumashMeforshim, setIsLoadingChumashMeforshim] = useState<boolean>(false);
  const [isLoadingChapter, setIsLoadingChapter] = useState<boolean>(true);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Sefaria Verse Commentaries (Links)
  const [verseLinks, setVerseLinks] = useState<SefariaLinkItem[]>([]);
  const [isLoadingLinks, setIsLoadingLinks] = useState<boolean>(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [commentaryFilter, setCommentaryFilter] = useState<CommentaryFilterId>('all');
  const [mobileCommentsOpen, setMobileCommentsOpen] = useState<boolean>(false);
  const [isCommentsFullscreen, setIsCommentsFullscreen] = useState<boolean>(false);
  const [desktopCommentsHidden, setDesktopCommentsHidden] = useState<boolean>(false);

  useEffect(() => {
    if ((!isCommentsFullscreen && !mobileCommentsOpen) || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isCommentsFullscreen) {
        setIsCommentsFullscreen(false);
      } else if (mobileCommentsOpen) {
        setMobileCommentsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCommentsFullscreen, mobileCommentsOpen]);

  // Native non-passive pinch-zoom listeners so 2-finger pinch zooms ONLY the touched pane
  // and NEVER triggers whole-screen browser zoom on Android Chrome / iOS Safari.
  useEffect(() => {
    const articleEl = chumashArticleRef.current;
    if (!articleEl) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const zone = resolveZoneAtPoint(t0.target, midX, midY) || resolveZoneAtPoint(t1.target, midX, midY);
        if (zone) {
          pinchStateRef.current = {
            zone,
            startDist: Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1,
            startZoom: zoneZoomRef.current[zone],
          };
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        if (!pinchStateRef.current) {
          const midX = (t0.clientX + t1.clientX) / 2;
          const midY = (t0.clientY + t1.clientY) / 2;
          const zone = resolveZoneAtPoint(t0.target, midX, midY) || resolveZoneAtPoint(t1.target, midX, midY);
          if (zone) {
            pinchStateRef.current = {
              zone,
              startDist: Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1,
              startZoom: zoneZoomRef.current[zone],
            };
          }
        }
        if (pinchStateRef.current) {
          const { zone, startDist, startZoom } = pinchStateRef.current;
          const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
          const ratio = dist / startDist;
          const next = Math.max(0.65, Math.min(2.4, Number((startZoom * ratio).toFixed(2))));
          setZoneZoom((prev) => (prev[zone] === next ? prev : { ...prev, [zone]: next }));
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
      }
    };

    const handleSafariGesture = (e: Event) => {
      e.preventDefault();
    };

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const zone = resolveZoneAtPoint(e.target, e.clientX, e.clientY);
      if (zone) {
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        adjustZoneZoom(zone, delta);
      }
    };

    articleEl.addEventListener('touchstart', handleTouchStart, { passive: false });
    articleEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    articleEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    articleEl.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    articleEl.addEventListener('gesturestart', handleSafariGesture, { passive: false });
    articleEl.addEventListener('gesturechange', handleSafariGesture, { passive: false });
    articleEl.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      articleEl.removeEventListener('touchstart', handleTouchStart);
      articleEl.removeEventListener('touchmove', handleTouchMove);
      articleEl.removeEventListener('touchend', handleTouchEnd);
      articleEl.removeEventListener('touchcancel', handleTouchEnd);
      articleEl.removeEventListener('gesturestart', handleSafariGesture);
      articleEl.removeEventListener('gesturechange', handleSafariGesture);
      articleEl.removeEventListener('wheel', handleWheel);
    };
  }, [displayMode, showOnkelos, isLoadingChapter, externalFullViewport, fullscreenZone, adjustZoneZoom, resolveZoneAtPoint]);

  // Dual Translation Cache (AI + Google Translate stored independently per key!)
  const [translations, setTranslations] = useState<Record<string, DualTranslationEntry>>(() =>
    loadPersistedDualTranslations()
  );
  const translationsRef = useRef(translations);
  translationsRef.current = translations;

  const [isTranslatingChapter, setIsTranslatingChapter] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sefaria Torah Search
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>(searchHighlightQuery || '');
  const [searchResults, setSearchResults] = useState<SefariaSearchHit[]>([]);
  const [isSearchingSefaria, setIsSearchingSefaria] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const verseRefs = useRef<Record<number, HTMLElement | null>>({});

  // Sync external search query if provided
  useEffect(() => {
    if (searchHighlightQuery && searchHighlightQuery.trim()) {
      setSearchInput(searchHighlightQuery.trim());
    }
  }, [searchHighlightQuery]);

  // 1. FETCH LIVE CHAPTER + TARGUM ONKELOS FROM SEFARIA
  useEffect(() => {
    const refKey = `${currentBook.sefariaRef} ${selectedChapter}`;
    const onkelosKey = `Onkelos ${currentBook.sefariaRef} ${selectedChapter}`;
    const controller = new AbortController();

    const cachedMain = chapterPageCache.get(refKey);
    const cachedOnk = onkelosPageCache.get(onkelosKey);

    if (cachedMain && reloadNonce === 0) {
      setChapterPage(cachedMain);
      setOnkelosPage(cachedOnk || null);
      setChapterError(null);
      setIsLoadingChapter(false);
      if (!cachedOnk) {
        fetchSefariaText(onkelosKey, controller.signal)
          .then((onk) => {
            onkelosPageCache.set(onkelosKey, onk);
            setOnkelosPage(onk);
          })
          .catch(() => {
            // Targum Onkelos is optional
          });
      }
      return () => controller.abort();
    }

    setIsLoadingChapter(true);
    setChapterError(null);

    Promise.allSettled([
      fetchSefariaText(refKey, controller.signal),
      fetchSefariaText(onkelosKey, controller.signal),
    ]).then(([mainRes, onkRes]) => {
      if (controller.signal.aborted) return;
      if (mainRes.status === 'fulfilled' && mainRes.value.segments.length > 0) {
        chapterPageCache.set(refKey, mainRes.value);
        setChapterPage(mainRes.value);
        setChapterError(null);
      } else {
        setChapterPage(null);
        setChapterError(
          mainRes.status === 'rejected' && mainRes.reason instanceof Error
            ? mainRes.reason.message
            : 'სეფარიადან ტექსტის ჩატვირთვა ვერ მოხერხდა'
        );
      }

      if (onkRes.status === 'fulfilled') {
        onkelosPageCache.set(onkelosKey, onkRes.value);
        setOnkelosPage(onkRes.value);
      } else {
        setOnkelosPage(null);
      }
      setIsLoadingChapter(false);
    });

    return () => controller.abort();
  }, [currentBook.sefariaRef, selectedChapter, reloadNonce]);

  // Clamp selectedPasuk when chapter segments load & reset custom focus on chapter change
  useEffect(() => {
    setChumashFocus(null);
  }, [currentBook.sefariaRef, selectedChapter]);

  useEffect(() => {
    if (!chapterPage || chapterPage.segments.length === 0) return;
    const maxSeg = chapterPage.segments[chapterPage.segments.length - 1].segmentNumber;
    if (selectedPasuk > maxSeg) {
      setSelectedPasuk(1);
    }
  }, [chapterPage, selectedPasuk]);

  // 1b. FETCH LIVE CHAPTER-WIDE RASHI + BOTTOM CHUMASH COMMENTARY (SIFTEI CHAKHAMIM / RAMBAN / ETC.) FROM SEFARIA
  useEffect(() => {
    const verseCount = chapterPage?.segments?.length || 45;
    const bottomMeta =
      BOTTOM_MEFORESH_OPTIONS.find((m) => m.id === bottomMeforesh) || BOTTOM_MEFORESH_OPTIONS[0];
    const rashiPrefix = `Rashi on ${currentBook.sefariaRef}`;
    const bottomPrefix = bottomMeta.sefariaPrefix(currentBook.sefariaRef);
    const controller = new AbortController();

    setIsLoadingChumashMeforshim(true);
    Promise.allSettled([
      fetchSefariaCommentaryChapter(rashiPrefix, selectedChapter, verseCount, controller.signal),
      fetchSefariaCommentaryChapter(bottomPrefix, selectedChapter, verseCount, controller.signal),
    ]).then(([rashiRes, bottomRes]) => {
      if (controller.signal.aborted) return;
      setRashiChapterComments(rashiRes.status === 'fulfilled' ? rashiRes.value : []);
      setBottomChapterComments(bottomRes.status === 'fulfilled' ? bottomRes.value : []);
      setIsLoadingChumashMeforshim(false);
    });

    return () => controller.abort();
  }, [currentBook.sefariaRef, selectedChapter, bottomMeforesh, chapterPage?.segments?.length]);

  // 2. FETCH LIVE SEFARIA COMMENTARIES (LINKS) FOR ACTIVE VERSE
  useEffect(() => {
    const verseRef = `${currentBook.sefariaRef} ${selectedChapter}:${selectedPasuk}`;
    const controller = new AbortController();

    const cached = verseLinksCache.get(verseRef);
    if (cached) {
      setVerseLinks(cached);
      setLinksError(null);
      setIsLoadingLinks(false);
      return () => controller.abort();
    }

    setIsLoadingLinks(true);
    setLinksError(null);

    fetchSefariaLinks(verseRef, controller.signal)
      .then((links) => {
        if (controller.signal.aborted) return;
        const sorted = [...links].sort((a, b) => commentatorPriority(a) - commentatorPriority(b));
        verseLinksCache.set(verseRef, sorted);
        setVerseLinks(sorted);
        setIsLoadingLinks(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setVerseLinks([]);
        setLinksError(err instanceof Error ? err.message : 'კომენტარების ჩატვირთვა ვერ მოხერხდა');
        setIsLoadingLinks(false);
      });

    return () => controller.abort();
  }, [currentBook.sefariaRef, selectedChapter, selectedPasuk]);

  // 3. DUAL TRANSLATION ENGINE (RUNS AI AND/OR GOOGLE TRANSLATE IN PARALLEL)
  const translateItem = useCallback(
    async (
      cacheKey: string,
      hebrew: string,
      english: string | undefined,
      modeOverride?: TorahTranslationMode,
      sectionType: string = 'torah'
    ) => {
      const mode = modeOverride || translationMode;
      const existing = translationsRef.current[cacheKey] || {};
      const needAi = (mode === 'both' || mode === 'ai') && !existing.ai && !existing.loadingAi;
      const needGoogle =
        (mode === 'both' || mode === 'google') && !existing.google && !existing.loadingGoogle;

      if (!needAi && !needGoogle) return;

      setTranslations((prev) => ({
        ...prev,
        [cacheKey]: {
          ...prev[cacheKey],
          ...(needAi ? { loadingAi: true, errorAi: false } : {}),
          ...(needGoogle ? { loadingGoogle: true, errorGoogle: false } : {}),
        },
      }));

      const tasks: Promise<void>[] = [];

      if (needGoogle) {
        tasks.push(
          translateWithGoogleExplicit({ hebrew, english })
            .then((googleKa) => {
              setTranslations((prev) => {
                const next = {
                  ...prev,
                  [cacheKey]: {
                    ...prev[cacheKey],
                    google: googleKa,
                    loadingGoogle: false,
                    errorGoogle: false,
                  },
                };
                savePersistedDualTranslations(next);
                return next;
              });
            })
            .catch(() => {
              setTranslations((prev) => ({
                ...prev,
                [cacheKey]: {
                  ...prev[cacheKey],
                  loadingGoogle: false,
                  errorGoogle: true,
                },
              }));
            })
        );
      }

      if (needAi) {
        tasks.push(
          translateWithAIExplicit({
            hebrew,
            english,
            bookName: currentBook.sefariaRef,
            chapter: selectedChapter,
            sectionType,
          })
            .then((aiKa) => {
              setTranslations((prev) => {
                const next = {
                  ...prev,
                  [cacheKey]: {
                    ...prev[cacheKey],
                    ai: aiKa,
                    loadingAi: false,
                    errorAi: false,
                  },
                };
                savePersistedDualTranslations(next);
                return next;
              });
            })
            .catch(() => {
              setTranslations((prev) => ({
                ...prev,
                [cacheKey]: {
                  ...prev[cacheKey],
                  loadingAi: false,
                  errorAi: true,
                },
              }));
            })
        );
      }

      await Promise.allSettled(tasks);
    },
    [translationMode, currentBook.sefariaRef, selectedChapter]
  );

  // Auto-translate the active verse (and first 3 verses in Georgian/Bilingual mode) so the screen opens translated immediately
  useEffect(() => {
    if (!chapterPage || chapterPage.segments.length === 0) return;
    if (displayMode === 'hebrew') return;

    const activeSeg = chapterPage.segments.find((s) => s.segmentNumber === selectedPasuk);
    if (activeSeg) {
      void translateItem(`torah:${activeSeg.ref}`, activeSeg.hebrewText, activeSeg.englishText);
    }
  }, [chapterPage, selectedPasuk, displayMode, translationMode, translateItem]);

  // Translate entire visible chapter smoothly in small batches (parallel Google + AI)
  const handleTranslateWholeChapter = useCallback(async () => {
    if (!chapterPage || chapterPage.segments.length === 0 || isTranslatingChapter) return;
    setIsTranslatingChapter(true);
    try {
      const segs = chapterPage.segments;
      const batchSize = 3;
      for (let i = 0; i < segs.length; i += batchSize) {
        const batch = segs.slice(i, i + batchSize);
        await Promise.allSettled(
          batch.map((seg) =>
            translateItem(`torah:${seg.ref}`, seg.hebrewText, seg.englishText)
          )
        );
      }
    } finally {
      setIsTranslatingChapter(false);
    }
  }, [chapterPage, isTranslatingChapter, translateItem]);

  // Chapter navigation (crosses book boundaries cleanly)
  const handlePrevChapter = useCallback(() => {
    if (selectedChapter > 1) {
      setSelectedChapter((c) => c - 1);
      setSelectedPasuk(1);
    } else {
      const idx = TORAH_BOOKS.findIndex((b) => b.id === currentBook.id);
      if (idx > 0) {
        const prevBook = TORAH_BOOKS[idx - 1];
        setSelectedBookId(prevBook.id);
        setSelectedChapter(prevBook.chaptersCount);
        setSelectedPasuk(1);
      }
    }
  }, [selectedChapter, currentBook.id]);

  const handleNextChapter = useCallback(() => {
    if (selectedChapter < currentBook.chaptersCount) {
      setSelectedChapter((c) => c + 1);
      setSelectedPasuk(1);
    } else {
      const idx = TORAH_BOOKS.findIndex((b) => b.id === currentBook.id);
      if (idx >= 0 && idx < TORAH_BOOKS.length - 1) {
        const nextBook = TORAH_BOOKS[idx + 1];
        setSelectedBookId(nextBook.id);
        setSelectedChapter(1);
        setSelectedPasuk(1);
      }
    }
  }, [selectedChapter, currentBook.chaptersCount, currentBook.id]);

  // Wire global bottom dock Prev/Next page arrows to flip Chumash chapters
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStep = (ev: Event) => {
      const dir = (ev as CustomEvent<{ dir?: 'prev' | 'next' }>).detail?.dir;
      if (dir === 'prev') handlePrevChapter();
      else if (dir === 'next') handleNextChapter();
    };
    window.addEventListener('sacred-daf-step', onStep);
    return () => window.removeEventListener('sacred-daf-step', onStep);
  }, [handlePrevChapter, handleNextChapter]);

  // Active selection for Chumash Folio Parallel AI + Google Translate panel
  const activeBottomMeforeshMeta = useMemo(
    () => BOTTOM_MEFORESH_OPTIONS.find((m) => m.id === bottomMeforesh) || BOTTOM_MEFORESH_OPTIONS[0],
    [bottomMeforesh]
  );

  const resolvedChumashFocus: ChumashActiveSelection | null = useMemo(() => {
    if (chumashFocus) return chumashFocus;
    const activeSeg = (chapterPage?.segments || []).find((s) => s.segmentNumber === selectedPasuk);
    if (!activeSeg) return null;
    return {
      kind: 'pasuk',
      verse: activeSeg.segmentNumber,
      labelKa: `${currentBook.nameKa.split(' ')[0]} ${selectedChapter}:${activeSeg.segmentNumber}`,
      labelHe: `${currentBook.nameHe} ${numberToHebrewGematria(selectedChapter)}:${numberToHebrewGematria(activeSeg.segmentNumber)}`,
      cacheKey: `torah:${activeSeg.ref}`,
      hebrew: activeSeg.hebrewText,
      english: activeSeg.englishText,
      sectionType: 'torah',
    };
  }, [chumashFocus, chapterPage, selectedPasuk, currentBook.nameKa, currentBook.nameHe, selectedChapter]);

  useEffect(() => {
    const segs = chapterPage?.segments || [];
    const primaryHe = segs
      .map((s) => `${s.segmentNumber}. ${(s.hebrewText || '').trim()}`)
      .filter((t) => t.length > 3)
      .join(' ');
    const marginalia: Array<{ category: 'Rashi' | 'Commentary'; label?: string; textHe: string }> = [];
    for (const s of (onkelosPage?.segments || []).slice(0, 40)) {
      if (s.hebrewText?.trim()) {
        marginalia.push({
          category: 'Commentary',
          label: `Onkelos ${selectedChapter}:${s.segmentNumber}`,
          textHe: s.hebrewText.trim(),
        });
      }
    }
    for (const c of (rashiChapterComments || []).slice(0, 28)) {
      if (c.hebrewText?.trim()) {
        marginalia.push({
          category: 'Rashi',
          label: c.dibburHamatchil || `Rashi ${selectedChapter}:${c.verse}`,
          textHe: c.hebrewText.trim(),
        });
      }
    }
    for (const c of (bottomChapterComments || []).slice(0, 16)) {
      if (c.hebrewText?.trim()) {
        marginalia.push({
          category: 'Commentary',
          label: `${activeBottomMeforeshMeta.labelHe} ${selectedChapter}:${c.verse}`,
          textHe: c.hebrewText.trim(),
        });
      }
    }
    const activeSeg = segs.find((s) => s.segmentNumber === selectedPasuk);
    publishChavrutaContext({
      realmId: 'torah',
      folioLabel: `${currentBook.nameKa.split(' ')[0]} ${selectedChapter}:${selectedPasuk}`,
      tractateId: currentBook.id,
      dafId: `${selectedChapter}:${selectedPasuk}`,
      tractateNameHe: currentBook.nameHe,
      tractateNameKa: currentBook.nameKa.split(' ')[0],
      dafMarkHe: `${numberToHebrewGematria(selectedChapter)}:${numberToHebrewGematria(selectedPasuk)}`,
      activeSection: activeBottomMeforeshMeta.labelHe,
      selectedLineTextHe: (resolvedChumashFocus?.hebrew || activeSeg?.hebrewText || '').trim() || undefined,
      gemaraTextHe: primaryHe || undefined,
      marginalia,
    });
  }, [
    chapterPage,
    onkelosPage,
    rashiChapterComments,
    bottomChapterComments,
    activeBottomMeforeshMeta.labelHe,
    selectedChapter,
    selectedPasuk,
    currentBook.id,
    currentBook.nameHe,
    currentBook.nameKa,
    resolvedChumashFocus,
  ]);

  // Auto-translate custom clicked Rashi / Onkelos / Siftei Chakhamim focus on Chumash page
  useEffect(() => {
    if (!chumashFocus) return;
    void translateItem(
      chumashFocus.cacheKey,
      chumashFocus.hebrew,
      chumashFocus.english,
      undefined,
      chumashFocus.sectionType
    );
  }, [chumashFocus, translationMode, translateItem]);

  const scrollToVerse = useCallback((verseNum: number) => {
    setSelectedPasuk(verseNum);
    setChumashFocus(null);
    setTimeout(() => {
      const el = verseRefs.current[verseNum];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  }, []);

  // PageUp / PageDown steps pasuk-by-pasuk inside any Torah section with the same
  // cross-section highlight, scroll, Aliyah indicator, and header update as a mouse click.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPageStepKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTranslationSheetOpen || openFontMenu || aliyahMenuOpen) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
        if (target.closest('[role="dialog"], [role="menu"]')) {
          return;
        }
      }

      const verseNums = (chapterPage?.segments || []).map((s) => s.segmentNumber);
      if (verseNums.length === 0) return;

      const direction = e.key === 'PageDown' ? 'next' : 'prev';
      const step = getSteppedPasuk(verseNums, selectedPasuk, direction);
      if (step.kind === 'none') return;

      e.preventDefault();

      if (step.kind === 'next-chapter') {
        setChumashFocus(null);
        handleNextChapter();
        return;
      }
      if (step.kind === 'prev-chapter') {
        setChumashFocus(null);
        handlePrevChapter();
        return;
      }

      if (displayMode === 'chumash') {
        setSelectedPasuk(step.verse);
        setChumashFocus(null);
        focusLinkedVerseInPanes(step.verse);
      } else {
        scrollToVerse(step.verse);
      }
    };

    window.addEventListener('keydown', onPageStepKeyDown);
    return () => window.removeEventListener('keydown', onPageStepKeyDown);
  }, [
    chapterPage,
    selectedPasuk,
    displayMode,
    isTranslationSheetOpen,
    openFontMenu,
    aliyahMenuOpen,
    focusLinkedVerseInPanes,
    scrollToVerse,
    handleNextChapter,
    handlePrevChapter,
  ]);

  // Live Sefaria Search inside Torah
  const handleRunSefariaSearch = useCallback(
    async (queryOverride?: string) => {
      const q = (typeof queryOverride === 'string' ? queryOverride : searchInput).trim();
      if (!q) {
        setSearchResults([]);
        return;
      }
      setIsSearchingSefaria(true);
      setSearchError(null);
      try {
        const res = await searchSefariaLibrary(q, ['Tanakh/Torah'], 20, 0);
        setSearchResults(res.hits || []);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'ძიება ვერ შესრულდა');
        setSearchResults([]);
      } finally {
        setIsSearchingSefaria(false);
      }
    },
    [searchInput]
  );

  // Speak Hebrew verse via Web Speech API
  const handleSpeakHebrew = useCallback((text: string) => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/[\u0591-\u05AF]/g, ''));
      utter.lang = 'he-IL';
      utter.rate = 0.88;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech errors
    }
  }, []);

  const handleCopyVerse = useCallback((key: string, text: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  // Selector options
  const parashaOptions: SelectOption[] = useMemo(
    () =>
      CANONICAL_PARASHOT.map((p) => {
        const bookShort = CHUMASH_SHORT_META[p.bookId]?.shortKa || p.bookId;
        return {
          value: p.id,
          badgeHe: p.nameHe,
          label: `${p.nameKa} (${bookShort} ${p.startChapter}:${p.startVerse}–${p.endChapter}:${p.endVerse})`,
        };
      }),
    []
  );

  const chapterOptions: SelectOption[] = useMemo(
    () =>
      Array.from({ length: currentBook.chaptersCount }, (_, idx) => {
        const ch = idx + 1;
        return {
          value: String(ch),
          badgeHe: `פרק ${numberToHebrewGematria(ch)}`,
          label: `თავი ${ch} • פרק ${numberToHebrewGematria(ch)}`,
        };
      }),
    [currentBook.chaptersCount]
  );

  const pasukOptions: SelectOption[] = useMemo(() => {
    const segs = chapterPage?.segments || [];
    if (segs.length === 0) {
      return [{ value: '1', badgeHe: 'א', label: 'მუხლი 1' }];
    }
    return segs.map((s) => ({
      value: String(s.segmentNumber),
      badgeHe: numberToHebrewGematria(s.segmentNumber),
      label: `მუხლი ${s.segmentNumber} — ${formatHebrewDisplay(s.hebrewText, false, false).slice(0, 32)}…`,
    }));
  }, [chapterPage]);

  // Bidirectional synchronization with App.tsx unified bottom crystal dock & slide-up sheet
  const buildSyncPayload = useCallback(
    () => ({
      bookId: currentBook.id,
      bookShortKa: CHUMASH_SHORT_META[currentBook.id]?.shortKa || currentBook.nameKa.split(' ')[0],
      bookNameKa: currentBook.nameKa,
      bookNameHe: currentBook.nameHe,
      chaptersCount: currentBook.chaptersCount,
      chapter: selectedChapter,
      pasuk: selectedPasuk,
      verseCount: chapterPage?.segments?.length || 1,
      parashaId: currentParasha.id,
      parashaNameKa: currentParasha.nameKa,
      parashaNameHe: currentParasha.nameHe,
      displayMode,
      translationMode,
      showOnkelos,
      showNikud,
      showTaamim,
      linksCount: verseLinks.length,
      isTranslatingChapter,
      isTranslationSheetOpen,
      parashaOptions,
      pasukOptions,
    }),
    [
      currentBook.id,
      currentBook.nameKa,
      currentBook.nameHe,
      currentBook.chaptersCount,
      selectedChapter,
      selectedPasuk,
      chapterPage?.segments?.length,
      currentParasha.id,
      currentParasha.nameKa,
      currentParasha.nameHe,
      displayMode,
      translationMode,
      showOnkelos,
      showNikud,
      showTaamim,
      verseLinks.length,
      isTranslatingChapter,
      isTranslationSheetOpen,
      parashaOptions,
      pasukOptions,
    ]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('torah-state-sync', { detail: buildSyncPayload() }));
    if (currentBook?.sefariaRef) {
      dispatchActiveSacredRef({
        realmId: 'torah',
        ref: `${currentBook.sefariaRef} ${selectedChapter}:${selectedPasuk}`,
        titleKa: `${currentBook.nameKa} ${selectedChapter}:${selectedPasuk}`,
        titleHe: currentBook.nameHe,
        sourceKindLabelKa: 'სეფარია · თორა',
      });
    }
  }, [buildSyncPayload, currentBook.sefariaRef, currentBook.nameKa, currentBook.nameHe, selectedChapter, selectedPasuk]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onRequestState = () => {
      window.dispatchEvent(new CustomEvent('torah-state-sync', { detail: buildSyncPayload() }));
    };
    window.addEventListener('torah-request-state', onRequestState);
    return () => window.removeEventListener('torah-request-state', onRequestState);
  }, [buildSyncPayload]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const DISPLAY_MODES: TorahDisplayMode[] = [
      'chumash',
      'bilingual',
      'hebrew',
      'georgian',
      'shnayim-mikra',
    ];
    const TRANS_MODES: TorahTranslationMode[] = ['both', 'ai', 'google'];

    const onTorahCommand = (ev: Event) => {
      const cmd = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!cmd || typeof cmd.type !== 'string') return;

      switch (cmd.type) {
        case 'select-book': {
          manualNavRef.current = true;
          const target = TORAH_BOOKS.find((b) => b.id === cmd.bookId);
          if (target) {
            setSelectedBookId(target.id);
            setSelectedChapter(1);
            setSelectedPasuk(1);
          }
          break;
        }
        case 'select-parasha': {
          manualNavRef.current = true;
          const target = CANONICAL_PARASHOT.find((p) => p.id === cmd.parashaId);
          if (target) {
            setSelectedBookId(target.bookId);
            setSelectedChapter(target.startChapter);
            setSelectedPasuk(target.startVerse);
          }
          break;
        }
        case 'select-chapter': {
          manualNavRef.current = true;
          const ch = Number(cmd.chapter);
          if (Number.isFinite(ch) && ch >= 1) {
            setSelectedChapter(Math.min(currentBook.chaptersCount, Math.max(1, ch)));
            setSelectedPasuk(1);
          }
          break;
        }
        case 'select-verse': {
          manualNavRef.current = true;
          const v = Number(cmd.verse);
          if (Number.isFinite(v) && v >= 1) {
            scrollToVerse(v);
          }
          break;
        }
        case 'step-verse': {
          const maxV = chapterPage?.segments?.length || 1;
          setSelectedPasuk((prev) => {
            const next = cmd.dir === 'prev' ? Math.max(1, prev - 1) : Math.min(maxV, prev + 1);
            setChumashFocus(null);
            setTimeout(() => {
              verseRefs.current[next]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 60);
            return next;
          });
          break;
        }
        case 'set-display-mode': {
          if (DISPLAY_MODES.includes(cmd.mode as TorahDisplayMode)) {
            setDisplayMode(cmd.mode as TorahDisplayMode);
            if (cmd.mode === 'chumash') {
              setMobileCommentsOpen(false);
              setIsSearchOpen(false);
              setIsTranslationSheetOpen(false);
              setFullscreenZone(null);
            }
          }
          break;
        }
        case 'cycle-display-mode': {
          setDisplayMode((prev) => {
            const idx = DISPLAY_MODES.indexOf(prev);
            return DISPLAY_MODES[(idx + 1) % DISPLAY_MODES.length];
          });
          break;
        }
        case 'set-translation-mode': {
          if (TRANS_MODES.includes(cmd.mode as TorahTranslationMode)) {
            const next = cmd.mode as TorahTranslationMode;
            setTranslationMode(next);
            if (next === 'ai' || next === 'google') setTranslationEngine(next);
          }
          break;
        }
        case 'cycle-translation-mode': {
          setTranslationMode((prev) => {
            const idx = TRANS_MODES.indexOf(prev);
            const next = TRANS_MODES[(idx + 1) % TRANS_MODES.length];
            if (next === 'ai' || next === 'google') setTranslationEngine(next);
            return next;
          });
          break;
        }
        case 'toggle-onkelos':
          setShowOnkelos((v) => !v);
          break;
        case 'toggle-nikud':
          setShowNikud((v) => !v);
          break;
        case 'toggle-taamim':
          setShowTaamim((v) => !v);
          break;
        case 'open-comments':
          setDesktopCommentsHidden(false);
          setMobileCommentsOpen(true);
          break;
        case 'toggle-translation-sheet':
          setIsTranslationSheetOpen((v) => !v);
          break;
        case 'open-search': {
          setIsSearchOpen(true);
          if (typeof cmd.query === 'string' && cmd.query.trim()) {
            setSearchInput(cmd.query.trim());
            void handleRunSefariaSearch(cmd.query.trim());
          }
          break;
        }
        case 'translate-chapter':
          void handleTranslateWholeChapter();
          break;
        case 'zoom-step': {
          const delta = Number(cmd.delta) || 0;
          if (delta !== 0) {
            setZoneZoom((prev) => ({
              mikra: Math.max(0.65, Math.min(2.4, Number((prev.mikra + delta).toFixed(2)))),
              onkelos: Math.max(0.65, Math.min(2.4, Number((prev.onkelos + delta).toFixed(2)))),
              rashi: Math.max(0.65, Math.min(2.4, Number((prev.rashi + delta).toFixed(2)))),
              bottom: Math.max(0.65, Math.min(2.4, Number((prev.bottom + delta).toFixed(2)))),
            }));
          }
          break;
        }
        case 'zoom-reset':
          setZoneZoom({ mikra: 1, onkelos: 1, rashi: 1, bottom: 1 });
          break;
        default:
          break;
      }
    };

    window.addEventListener('torah-command', onTorahCommand);
    return () => window.removeEventListener('torah-command', onTorahCommand);
  }, [
    currentBook.chaptersCount,
    chapterPage?.segments?.length,
    scrollToVerse,
    handleRunSefariaSearch,
    handleTranslateWholeChapter,
  ]);

  // Filtered Sefaria commentaries for active verse
  const commentaryCounts = useMemo(() => {
    const counts: Record<CommentaryFilterId, number> = {
      all: verseLinks.length,
      rashi: 0,
      ramban: 0,
      'ibn-ezra': 0,
      sforno: 0,
      'or-hachaim': 0,
      chizkuni: 0,
      'talmud-midrash': 0,
      other: 0,
    };
    for (const l of verseLinks) {
      const cat = classifyCommentator(l);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [verseLinks]);

  const filteredLinks = useMemo(() => {
    if (commentaryFilter === 'all') return verseLinks;
    return verseLinks.filter((l) => classifyCommentator(l) === commentaryFilter);
  }, [verseLinks, commentaryFilter]);

  // Onkelos map by verse number
  const onkelosByVerse = useMemo(() => {
    const map = new Map<number, string>();
    for (const seg of onkelosPage?.segments || []) {
      map.set(seg.segmentNumber, seg.hebrewText);
    }
    return map;
  }, [onkelosPage]);

  const buildZoneTranslationFocus = useCallback(
    (zone: ChumashZoneKey): ChumashActiveSelection | null => {
      const bookShortKa = currentBook.nameKa.split(' ')[0];
      const chapterHe = numberToHebrewGematria(selectedChapter);
      const segs = chapterPage?.segments || [];

      if (zone === 'mikra') {
        const seg = segs.find((s) => s.segmentNumber === selectedPasuk) || segs[0];
        if (!seg) return null;
        return {
          kind: 'pasuk',
          verse: seg.segmentNumber,
          labelKa: `${bookShortKa} ${selectedChapter}:${seg.segmentNumber}`,
          labelHe: `${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(seg.segmentNumber)}`,
          cacheKey: `torah:${seg.ref}`,
          hebrew: seg.hebrewText,
          english: seg.englishText,
          sectionType: 'torah',
        };
      }

      if (zone === 'onkelos') {
        let targetVerse = selectedPasuk;
        let onkText = onkelosByVerse.get(targetVerse);
        if (!onkText) {
          const firstSeg = segs.find((s) => onkelosByVerse.has(s.segmentNumber));
          if (!firstSeg) return null;
          targetVerse = firstSeg.segmentNumber;
          onkText = onkelosByVerse.get(targetVerse);
        }
        if (!onkText) return null;
        const matchingSeg = segs.find((s) => s.segmentNumber === targetVerse);
        return {
          kind: 'onkelos',
          verse: targetVerse,
          labelKa: `თარგუმ ონკელოსი · ${bookShortKa} ${selectedChapter}:${targetVerse}`,
          labelHe: `אונקלוס ${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(targetVerse)}`,
          cacheKey: `onkelos:${currentBook.sefariaRef}:${selectedChapter}:${targetVerse}`,
          hebrew: onkText,
          english: matchingSeg?.englishText,
          sectionType: 'commentary',
        };
      }

      if (zone === 'rashi') {
        if (rashiChapterComments.length === 0) return null;
        if (
          chumashFocus?.kind === 'rashi' &&
          chumashFocus.verse === selectedPasuk &&
          rashiChapterComments.some((c) => `rashi:${c.ref}` === chumashFocus.cacheKey)
        ) {
          return chumashFocus;
        }
        const forVerse = rashiChapterComments.filter((c) => c.verse === selectedPasuk);
        const list = forVerse.length > 0 ? forVerse : [rashiChapterComments[0]];
        const targetVerse = list[0].verse;
        if (list.length === 1) {
          const c = list[0];
          return {
            kind: 'rashi',
            verse: targetVerse,
            labelKa: `რაში · ${bookShortKa} ${selectedChapter}:${targetVerse}`,
            labelHe: `רש"י ${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(targetVerse)}`,
            cacheKey: `rashi:${c.ref}`,
            hebrew: c.hebrewText,
            english: c.englishText,
            sectionType: 'commentary',
          };
        }
        return {
          kind: 'rashi',
          verse: targetVerse,
          labelKa: `რაში · ${bookShortKa} ${selectedChapter}:${targetVerse}`,
          labelHe: `רש"י ${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(targetVerse)}`,
          cacheKey: `rashi:${currentBook.sefariaRef}:${selectedChapter}:${targetVerse}:all`,
          hebrew: list.map((c) => c.hebrewText).join('\n\n'),
          english: list
            .map((c) => c.englishText)
            .filter(Boolean)
            .join('\n\n'),
          sectionType: 'commentary',
        };
      }

      // bottom switchable meforesh
      if (bottomChapterComments.length === 0) return null;
      if (
        chumashFocus?.kind === 'bottom' &&
        chumashFocus.verse === selectedPasuk &&
        chumashFocus.cacheKey.startsWith(`${bottomMeforesh}:`)
      ) {
        return chumashFocus;
      }
      const forVerse = bottomChapterComments.filter((c) => c.verse === selectedPasuk);
      const list = forVerse.length > 0 ? forVerse : [bottomChapterComments[0]];
      const targetVerse = list[0].verse;
      if (list.length === 1) {
        const c = list[0];
        return {
          kind: 'bottom',
          verse: targetVerse,
          labelKa: `${activeBottomMeforeshMeta.labelKa} · ${bookShortKa} ${selectedChapter}:${targetVerse}`,
          labelHe: `${activeBottomMeforeshMeta.labelHe} ${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(targetVerse)}`,
          cacheKey: `${bottomMeforesh}:${c.ref}`,
          hebrew: c.hebrewText,
          english: c.englishText,
          sectionType: 'commentary',
        };
      }
      return {
        kind: 'bottom',
        verse: targetVerse,
        labelKa: `${activeBottomMeforeshMeta.labelKa} · ${bookShortKa} ${selectedChapter}:${targetVerse}`,
        labelHe: `${activeBottomMeforeshMeta.labelHe} ${currentBook.nameHe} ${chapterHe}:${numberToHebrewGematria(targetVerse)}`,
        cacheKey: `${bottomMeforesh}:${currentBook.sefariaRef}:${selectedChapter}:${targetVerse}:all`,
        hebrew: list.map((c) => c.hebrewText).join('\n\n'),
        english: list
          .map((c) => c.englishText)
          .filter(Boolean)
          .join('\n\n'),
        sectionType: 'commentary',
      };
    },
    [
      currentBook.nameKa,
      currentBook.nameHe,
      currentBook.sefariaRef,
      selectedChapter,
      selectedPasuk,
      chapterPage,
      onkelosByVerse,
      rashiChapterComments,
      bottomChapterComments,
      bottomMeforesh,
      activeBottomMeforeshMeta,
      chumashFocus,
    ]
  );

  const handleTranslateZone = useCallback(
    (zone: ChumashZoneKey) => {
      const focus = buildZoneTranslationFocus(zone);
      if (!focus) return;
      setSelectedPasuk(focus.verse);
      setChumashFocus(focus);
      focusLinkedVerseInPanes(focus.verse, zone);
      setIsTranslationSheetOpen(true);
    },
    [buildZoneTranslationFocus, focusLinkedVerseInPanes]
  );

  const renderZoneTranslateButton = (zone: ChumashZoneKey) => {
    const hasContent =
      zone === 'mikra'
        ? (chapterPage?.segments || []).length > 0
        : zone === 'onkelos'
          ? onkelosByVerse.size > 0
          : zone === 'rashi'
            ? rashiChapterComments.length > 0
            : bottomChapterComments.length > 0;
    const focusKind = zone === 'mikra' ? 'pasuk' : zone;
    const isActiveInSheet =
      isTranslationSheetOpen &&
      (chumashFocus
        ? chumashFocus.kind === focusKind &&
          (zone !== 'bottom' || chumashFocus.cacheKey.startsWith(`${bottomMeforesh}:`))
        : zone === 'mikra');
    const activeEntry =
      isActiveInSheet && chumashFocus ? translations[chumashFocus.cacheKey] : undefined;
    const isBusy = Boolean(activeEntry?.loadingAi || activeEntry?.loadingGoogle);
    const titleKa =
      zone === 'mikra'
        ? 'ხუმაშის მუხლის თარგმნა'
        : zone === 'onkelos'
          ? 'ონკელოსის თარგმნა'
          : zone === 'rashi'
            ? 'რაშის კომენტარის თარგმნა'
            : `${activeBottomMeforeshMeta.labelKa}-ის თარგმნა`;
    const isNarrowCol = zone === 'onkelos';
    return (
      <button
        type="button"
        dir="ltr"
        data-raw-btn="true"
        data-flat-btn="true"
        data-zone-translate-btn={zone}
        disabled={!hasContent}
        onClick={(e) => {
          e.stopPropagation();
          handleTranslateZone(zone);
        }}
        title={titleKa}
        aria-label={titleKa}
        aria-pressed={isActiveInSheet}
        className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 h-[20px] font-sans text-[9.5px] font-bold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 shadow-[0_1px_2px_rgba(26,28,34,0.14)] disabled:opacity-35 disabled:cursor-not-allowed ${
          isActiveInSheet
            ? 'bg-gradient-to-b from-[#986F1D] to-[#745110] text-[#FCFBF7] ring-1 ring-[#C9A455]/80'
            : 'bg-gradient-to-b from-[#262933] to-[#171920] text-[#E6C981] border border-[#986F1D]/45 hover:from-[#343846] hover:to-[#1F222B] hover:border-[#C9A455]/80'
        }`}
      >
        {isBusy ? (
          <Loader2 className="w-2.5 h-2.5 shrink-0 animate-spin" />
        ) : (
          <Languages className="w-2.5 h-2.5 shrink-0" />
        )}
        <span className={isNarrowCol ? 'hidden xl:inline' : 'hidden sm:inline'}>თარგმნა</span>
      </button>
    );
  };

  // Font sizing derived cleanly from dafFontSizeScale
  const hebrewFontPx = Math.round(22 * Math.max(0.75, Math.min(1.5, dafFontSizeScale || 1)));
  const georgianFontPx = Math.round(14.5 * Math.max(0.8, Math.min(1.4, dafFontSizeScale || 1)));

  // Reusable Dual Translation Block (AI + Google Translate side-by-side / stacked)
  const renderDualTranslationBlock = (
    cacheKey: string,
    hebrew: string,
    english: string | undefined,
    sectionType: string = 'torah'
  ) => {
    const entry = translations[cacheKey] || {};
    const showAi = translationMode === 'both' || translationMode === 'ai';
    const showGoogle = translationMode === 'both' || translationMode === 'google';
    const hasAnyContent = (showAi && (entry.ai || entry.loadingAi || entry.errorAi)) ||
      (showGoogle && (entry.google || entry.loadingGoogle || entry.errorGoogle));

    if (!hasAnyContent) {
      return (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={(e) => {
              e.stopPropagation();
              void translateItem(cacheKey, hebrew, english, undefined, sectionType);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
              isDark
                ? 'bg-[#1C1E25]/95 hover:bg-[#D4A44A]/20 border-[#D4A44A]/35 text-[#DFC27C]'
                : 'bg-[#FAF8F4] hover:bg-[#EFECE5] border-[#C89B3C]/65 text-[#1A1C22]'
            }`}
          >
            <Languages className="w-3.5 h-3.5 shrink-0" />
            <span>
              {translationMode === 'both'
                ? 'თარგმნა (AI + Google)'
                : translationMode === 'ai'
                  ? 'AI თარგმნა'
                  : 'Google თარგმნა'}
            </span>
          </button>
        </div>
      );
    }

    return (
      <div
        className={`grid gap-2 pt-1 ${
          showAi && showGoogle ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {showAi && (
          <div
            className={`p-3 rounded-xl border transition-all ${
              isDark
                ? 'bg-[#171920]/95 border-[#D4A44A]/40 text-[#F4F1EA]'
                : 'bg-[#F8F3E6] border-[#C89B3C]/70 text-[#1A1C22]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-black ${
                  isDark ? 'text-[#DFC27C]' : 'text-[#8C6212]'
                }`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>AI აკადემიური თარგმანი</span>
              </span>
              {!entry.ai && !entry.loadingAi && (
                <button
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    void translateItem(cacheKey, hebrew, english, 'ai', sectionType);
                  }}
                  className={`text-[11px] font-bold underline cursor-pointer ${
                    isDark ? 'text-[#DFC27C]' : 'text-[#8C6212]'
                  }`}
                >
                  ხელახლა ცდა
                </button>
              )}
            </div>
            {entry.loadingAi ? (
              <div className="flex items-center gap-2 text-xs opacity-80 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4A44A]" />
                <span>AI თარგმნის…</span>
              </div>
            ) : entry.ai ? (
              <p style={{ fontSize: `${georgianFontPx}px` }} className="leading-relaxed font-medium">
                {entry.ai}
              </p>
            ) : (
              <p className="text-xs opacity-75">
                AI თარგმანი დროებით მიუწვდომელია — შეგიძლიათ გამოიყენოთ Google Translate.
              </p>
            )}
          </div>
        )}

        {showGoogle && (
          <div
            className={`p-3 rounded-xl border transition-all ${
              isDark
                ? 'bg-[#14161C]/95 border-[#D4A44A]/28 text-[#F4F1EA]'
                : 'bg-[#FAF8F4] border-[#C89B3C]/55 text-[#1A1C22]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-black ${
                  isDark ? 'text-[#C69E4B]' : 'text-[#9A6D14]'
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Google Translate</span>
              </span>
              {!entry.google && !entry.loadingGoogle && (
                <button
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    void translateItem(cacheKey, hebrew, english, 'google', sectionType);
                  }}
                  className={`text-[11px] font-bold underline cursor-pointer ${
                    isDark ? 'text-[#C69E4B]' : 'text-[#9A6D14]'
                  }`}
                >
                  ხელახლა ცდა
                </button>
              )}
            </div>
            {entry.loadingGoogle ? (
              <div className="flex items-center gap-2 text-xs opacity-80 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4A44A]" />
                <span>Google Translate თარგმნის…</span>
              </div>
            ) : entry.google ? (
              <p style={{ fontSize: `${georgianFontPx}px` }} className="leading-relaxed font-medium">
                {entry.google}
              </p>
            ) : (
              <p className="text-xs opacity-75">Google Translate დროებით ვერ დაუკავშირდა.</p>
            )}
          </div>
        )}
      </div>
    );
  };

  // Reusable Sefaria Commentaries Panel (Desktop sticky right column + Mobile drawer)
  const renderCommentariesContent = () => (
    <div className="flex flex-col h-full gap-3">
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 pb-2.5 border-b ${
          isDark ? 'border-[#D4A44A]/22' : 'border-[#C89B3C]/45'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MessageSquareText
              className={`w-4 h-4 shrink-0 ${isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'}`}
            />
            <h3 className="text-sm font-black truncate">
              მეფორშიმები · Sefaria ({currentBook.nameKa.split(' ')[0]} {selectedChapter}:
              {selectedPasuk})
            </h3>
          </div>
          <p className="text-[11px] opacity-75 mt-0.5">
            <span dir="rtl" className="font-serif font-bold">
              {currentBook.nameHe} {numberToHebrewGematria(selectedChapter)}:
              {numberToHebrewGematria(selectedPasuk)}
            </span>{' '}
            · {verseLinks.length} წყარო
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => setIsCommentsFullscreen((prev) => !prev)}
            className={`p-2 rounded-xl border cursor-pointer transition-all ${
              isCommentsFullscreen
                ? isDark
                  ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                  : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                : isDark
                  ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#DFC27C] hover:bg-[#2A2D36]'
                  : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22] hover:bg-[#EFECE5]'
            }`}
            title={isCommentsFullscreen ? 'მთელი ეკრანიდან გამოსვლა' : 'მთელ ეკრანზე გაშლა'}
            aria-label={isCommentsFullscreen ? 'მთელი ეკრანიდან გამოსვლა' : 'მთელ ეკრანზე გაშლა'}
          >
            {isCommentsFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            data-testid="sefaria-comments-close-btn"
            onClick={() => {
              if (isCommentsFullscreen || mobileCommentsOpen) {
                setIsCommentsFullscreen(false);
                setMobileCommentsOpen(false);
              } else {
                setDesktopCommentsHidden(true);
              }
            }}
            className={`p-2 rounded-xl border cursor-pointer transition-colors ${
              isDark
                ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#F4F1EA] hover:bg-[#2A2D36]'
                : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22] hover:bg-[#EFECE5]'
            }`}
            title="კომენტარების დახურვა (Escape)"
            aria-label="კომენტარების დახურვა"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Commentator Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {COMMENTARY_FILTERS.map((f) => {
          const count = commentaryCounts[f.id] || 0;
          if (f.id !== 'all' && count === 0) return null;
          const active = commentaryFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onClick={() => setCommentaryFilter(f.id)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                active
                  ? isDark
                    ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                    : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                  : isDark
                    ? 'bg-[#1C1E25]/85 hover:bg-[#D4A44A]/20 text-[#E5E0D5] border-[#D4A44A]/25'
                    : 'bg-[#FAF8F4] hover:bg-[#EFECE5] text-[#1A1C22] border-[#C89B3C]/45'
              }`}
            >
              {f.labelKa} ({count})
            </button>
          );
        })}
      </div>

      {/* Links List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
        {isLoadingLinks ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 opacity-80">
            <Loader2 className="w-5 h-5 animate-spin text-[#D4A44A]" />
            <span className="text-xs font-bold">იტვირთება მეფორშიმები სეფარიადან…</span>
          </div>
        ) : linksError ? (
          <div className="p-4 rounded-xl border border-rose-400/40 bg-rose-500/10 text-xs space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{linksError}</span>
            </div>
          </div>
        ) : filteredLinks.length === 0 ? (
          <div className="py-8 text-center text-xs opacity-75">
            ამ მუხლისთვის არჩეულ კატეგორიაში კომენტარი არ მოიძებნა.
          </div>
        ) : (
          filteredLinks.slice(0, 45).map((link) => {
            const cKey = `torah-link:${link.sourceRef}`;
            return (
              <div
                key={link.id}
                className={`p-3 rounded-xl border space-y-2 ${
                  isDark
                    ? 'bg-[#14161C]/95 border-[#D4A44A]/22 text-[#F4F1EA]'
                    : 'bg-[#FAF8F4]/95 border-[#C89B3C]/45 text-[#1A1C22]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-xs font-black ${
                          isDark ? 'text-[#DFC27C]' : 'text-[#8C6212]'
                        }`}
                      >
                        {link.commentatorKa}
                      </span>
                      <span dir="rtl" className="font-serif text-xs opacity-80">
                        · {link.commentatorHe}
                      </span>
                    </div>
                    <div className="text-[10.5px] opacity-65 truncate">
                      {link.categoryKa} · {link.sourceRef}
                    </div>
                  </div>

                  {link.hebrewText && (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => handleSpeakHebrew(link.hebrewText)}
                      className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
                        isDark
                          ? 'bg-[#1C1E25] border-[#D4A44A]/30 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                          : 'bg-[#EFECE5] border-[#C89B3C]/50 text-[#1A1C22] hover:bg-[#E5DFD2]'
                      }`}
                      title="მოსმენა"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {link.hebrewText && (
                  <p
                    dir="rtl"
                    className={`font-serif text-[15px] leading-relaxed select-text ${
                      isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'
                    }`}
                  >
                    {formatHebrewDisplay(link.hebrewText, showNikud, false)}
                  </p>
                )}

                {renderDualTranslationBlock(
                  cKey,
                  link.hebrewText,
                  link.englishText,
                  classifyCommentator(link) === 'rashi' ? 'rashi' : 'commentary'
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div
      data-crystal-dark={isDark ? 'true' : 'false'}
      className={`${
        externalFullViewport
          ? 'w-full max-w-none mx-0 px-0 pt-0 pb-0'
          : 'w-full max-w-[1440px] mx-auto px-1.5 sm:px-3 pt-1 pb-2'
      } ${isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'}`}
    >
      {/* =====================================================================
          MAIN TWO-COLUMN BEIT MIDRASH STUDY WORKSPACE
          Navigation, 5 Books, 54 Parashot, Display Modes, AI+Google Engine,
          Targum/Nikud/Taamim & Search live in the unified bottom crystal dock!
         ===================================================================== */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 items-start ${externalFullViewport ? 'gap-0' : 'gap-3'}`}>
        {/* LEFT / MAIN: TORAH CHAPTER STREAM */}
        <div className={`${externalFullViewport || desktopCommentsHidden ? 'lg:col-span-12 space-y-0' : 'lg:col-span-7 xl:col-span-8 space-y-2.5'}`}>
          {/* Loading / Error / Verses */}
          {isLoadingChapter ? (
            <div
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${isDark ? 'dark ' : ''}crystal-window-shell rounded-2xl p-10 flex flex-col items-center justify-center gap-3`}
            >
              <Loader2 className="w-7 h-7 animate-spin text-[#D4A44A]" />
              <div className="text-sm font-bold">
                იტვირთება {currentBook.nameKa} თავი {selectedChapter} სეფარიადან…
              </div>
            </div>
          ) : chapterError ? (
            <div
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${isDark ? 'dark ' : ''}crystal-window-shell rounded-2xl p-6 text-center space-y-3`}
            >
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div className="text-sm font-black">{chapterError}</div>
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onClick={() => setReloadNonce((n) => n + 1)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 cursor-pointer ${
                  isDark
                    ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                    : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ხელახლა ჩატვირთვა</span>
              </button>
            </div>
          ) : displayMode === 'chumash' ? (
            <div className={externalFullViewport ? 'w-full' : 'space-y-2.5'}>
              {/* ===============================================================
                  AUTHENTIC FULL-SCREEN FIT PRINTED CHUMASH FOLIO (LIVE SEFARIA)
                  Fits completely on screen with independent internal zoom & scroll
                  in Mikra, Targum Onkelos, Rashi, and Siftei Chakhamim / Meforesh!
                 =============================================================== */}
              <article
                ref={chumashArticleRef}
                aria-label="რეალური ხუმაშის ფურცელი"
                data-torah-theme={isDark ? 'dark' : 'light'}
                style={{
                  background: isDark
                    ? 'linear-gradient(90deg, #0D0F13 0%, #15181F 4%, #1A1D24 10%, #1E222A 55%, #1A1D24 92%, #111318 100%)'
                    : 'linear-gradient(90deg, #E8E3D8 0%, #F8F5EE 3.5%, #FCFBF7 9%, #FFFFFF 55%, #FCFBF7 94%, #EFEAE0 100%)',
                  fontFamily: getTorahFontFamily(globalFont),
                  touchAction: draggingDivider ? 'none' : 'pan-y',
                }}
                className={`flex flex-col overflow-hidden transition-colors duration-200 ${
                  isDark ? 'text-[#EFE8D8]' : 'text-[#111111]'
                } ${
                  draggingDivider ? 'select-none' : ''
                } ${
                  fullscreenZone
                    ? 'fixed inset-0 z-[295] h-[100dvh] min-h-[100dvh] max-h-none rounded-none border-0 shadow-none px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5'
                    : externalFullViewport
                      ? 'relative h-[100dvh] min-h-[100dvh] max-h-none rounded-none border-0 shadow-none px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5'
                      : isDark
                        ? 'relative h-[var(--sacred-folio-h-mobile,calc(100dvh-190px))] sm:h-[var(--sacred-folio-h-desktop,calc(100dvh-208px))] min-h-[420px] sm:min-h-[460px] max-h-none transition-[height] duration-300 ease-out rounded-xl border border-[#DFC27C]/25 shadow-[0_14px_40px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] px-2.5 py-2 sm:px-4 sm:py-3'
                        : 'relative h-[var(--sacred-folio-h-mobile,calc(100dvh-190px))] sm:h-[var(--sacred-folio-h-desktop,calc(100dvh-208px))] min-h-[420px] sm:min-h-[460px] max-h-none transition-[height] duration-300 ease-out rounded-xl border border-[#D8D0C1] shadow-[0_14px_38px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.95)] px-2.5 py-2 sm:px-4 sm:py-3'
                }`}
              >
                {/* 1) RUNNING BOOK MARGIN HEADER */}
                <header
                  className={`shrink-0 flex items-center justify-between gap-2 pb-1 mb-1.5 border-b select-none ${
                    isDark ? 'border-white/15' : 'border-black/15'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      dir="ltr"
                      className={`text-[11px] sm:text-xs font-serif font-semibold tabular-nums shrink-0 ${
                        isDark ? 'text-[#C8BFA8]' : 'text-neutral-700'
                      }`}
                    >
                      {selectedChapter}
                    </span>
                    {currentParashaAliyotRecord && activeAliyah && (
                      <div
                        className="relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          data-aliyah-selector-btn="true"
                          aria-expanded={aliyahMenuOpen}
                          onClick={() => setAliyahMenuOpen((prev) => !prev)}
                          className={`inline-flex items-center gap-1 text-[10.5px] sm:text-[11.5px] font-sans font-semibold cursor-pointer whitespace-nowrap shrink-0 border-b border-dashed leading-tight ${
                            isDark
                              ? 'text-[#E6C981] hover:text-[#FFF2CC] border-[#DFC27C]/55'
                              : 'text-[#6E4F12] hover:text-[#3D2B08] border-[#986F1D]/60'
                          }`}
                          title="ალიის არჩევა"
                        >
                          <span>{getAliyahLabel(activeAliyah.number).labelKa}</span>
                          <span aria-hidden="true" className={isDark ? 'text-[#DFC27C]/60' : 'text-[#986F1D]/70'}>·</span>
                          <span dir="rtl" className="font-serif font-bold">
                            {getAliyahLabel(activeAliyah.number).labelHe}
                          </span>
                          <ChevronDown className="w-2.5 h-2.5 opacity-70" />
                        </button>
                        {aliyahMenuOpen && (
                          <div
                            dir="ltr"
                            role="menu"
                            className={`absolute left-0 top-full z-[330] mt-1 w-56 rounded-lg border p-1.5 shadow-xl font-sans ${
                              isDark
                                ? 'border-[#DFC27C]/30 bg-[#1A1D24] text-[#EFE8D8] shadow-black/70'
                                : 'border-[#C8BCA6] bg-[#FCFBF7] text-[#141414]'
                            }`}
                          >
                            <div
                              className={`px-2 py-1 text-[9.5px] font-bold border-b mb-1 flex items-center justify-between ${
                                isDark
                                  ? 'text-[#B8AF9B] border-white/10'
                                  : 'text-neutral-500 border-black/10'
                              }`}
                            >
                              <span>ალიები</span>
                              <span
                                dir="rtl"
                                className={`font-serif text-[11px] ${
                                  isDark ? 'text-[#DFC27C]' : 'text-neutral-800'
                                }`}
                              >
                                {currentParashaAliyotRecord.titleHe}
                              </span>
                            </div>
                            {currentParashaAliyotRecord.aliyot.map((entry) => {
                              const meta = getAliyahLabel(entry.number);
                              const isCurrent = activeAliyah.number === entry.number;
                              const rangeText = `${entry.startChapter}:${entry.startVerse}–${entry.endChapter}:${entry.endVerse}`;
                              return (
                                <button
                                  key={`${entry.number}-${entry.ref}`}
                                  type="button"
                                  role="menuitem"
                                  data-raw-btn="true"
                                  data-flat-btn="true"
                                  onClick={() => handleJumpToAliyah(entry)}
                                  className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[11px] cursor-pointer transition-colors ${
                                    isCurrent
                                      ? isDark
                                        ? 'bg-[#986F1D]/40 font-bold text-[#FFF9EC]'
                                        : 'bg-[#E4CFA3]/65 font-bold text-black'
                                      : isDark
                                        ? 'hover:bg-white/10 text-[#E6DFD0]'
                                        : 'hover:bg-black/5 text-neutral-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{meta.labelKa}</span>
                                    <span
                                      dir="rtl"
                                      className={`font-serif font-bold ${
                                        isDark ? 'text-[#DFC27C]' : 'text-[#6E4F12]'
                                      }`}
                                    >
                                      {meta.labelHe}
                                    </span>
                                  </span>
                                  <span
                                    className={`text-[10px] tabular-nums shrink-0 ${
                                      isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'
                                    }`}
                                  >
                                    {rangeText}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    dir="rtl"
                    className={`hidden sm:flex items-baseline gap-2.5 sm:gap-4 text-xs sm:text-sm font-bold tracking-wide whitespace-nowrap shrink-0 ${
                      isDark ? 'text-[#F3ECDC]' : 'text-[#141414]'
                    }`}
                  >
                    <span>{currentBook.nameHe}</span>
                    <span>{numberToHebrewGematria(selectedChapter)}</span>
                    <span>{currentParasha.nameHe}</span>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <span
                      className={`hidden md:inline text-[10px] font-sans font-semibold whitespace-nowrap ${
                        isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'
                      }`}
                    >
                      {currentBook.nameKa.split(' ')[0]} · {selectedChapter}:{selectedPasuk}
                    </span>
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      data-torah-theme-toggle="true"
                      aria-pressed={isDark}
                      onClick={toggleTorahTheme}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-sans font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isDark
                          ? 'border-[#DFC27C]/40 bg-[#12151B]/90 text-[#E6C981] hover:bg-[#232732]'
                          : 'border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100'
                      }`}
                      title={isDark ? 'დღის რეჟიმზე გადასვლა' : 'ღამის რეჟიმზე გადასვლა'}
                      aria-label={isDark ? 'დღის რეჟიმზე გადასვლა' : 'ღამის რეჟიმზე გადასვლა'}
                    >
                      {isDark ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
                      <span className="hidden sm:inline">{isDark ? 'დღე' : 'ღამე'}</span>
                    </button>
                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        data-global-font-btn="true"
                        aria-expanded={openFontMenu === 'global'}
                        onClick={(e) => toggleFontMenuAtButton('global', e.currentTarget)}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-sans font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                          isDark
                            ? 'border-white/15 bg-[#12151B]/90 text-[#E6DFD0] hover:bg-[#232732]'
                            : 'border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100'
                        }`}
                        title="ფონტის შეცვლა ყველა სექციაზე"
                        aria-label="ფონტის შეცვლა ყველა სექციაზე"
                      >
                        <span className="font-serif text-[11px] leading-none">א</span>
                        <span className="hidden sm:inline">ფონტი</span>
                      </button>
                      {renderFontMenu('global')}
                    </div>
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      data-reset-layout-btn="true"
                      onClick={handleResetChumashLayout}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-sans font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isDefaultLayout
                          ? isDark
                            ? 'border-white/15 bg-[#12151B]/70 text-[#B8AF9B] hover:text-[#F3ECDC] hover:bg-[#232732]'
                            : 'border-black/15 bg-white/70 text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100'
                          : isDark
                            ? 'border-[#DFC27C]/55 bg-[#2A2417] text-[#E6C981] hover:bg-[#3A301D]'
                            : 'border-[#986F1D]/60 bg-[#F3EBD8] text-[#6E4F12] hover:bg-[#EBDDBB]'
                      }`}
                      title="სტანდარტულ ზომებზე დაბრუნება"
                      aria-label="სტანდარტულ ზომებზე დაბრუნება"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="hidden sm:inline">საწყისი ზომები</span>
                    </button>
                    {fullscreenZone ? (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => setFullscreenZone(null)}
                        className={`p-1 rounded-md border cursor-pointer ${
                          isDark
                            ? 'border-white/15 bg-[#12151B]/90 text-[#E6DFD0] hover:bg-[#232732]'
                            : 'border-black/20 bg-white/85 text-neutral-800 hover:bg-neutral-100'
                        }`}
                        title="სექციის მთელი ეკრანიდან გამოსვლა"
                        aria-label="სექციის მთელი ეკრანიდან გამოსვლა"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      externalFullViewport &&
                      onExternalToggleFullViewport && (
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={onExternalToggleFullViewport}
                          className={`p-1 rounded-md border cursor-pointer ${
                            isDark
                              ? 'border-white/15 bg-[#12151B]/90 text-[#E6DFD0] hover:bg-[#232732]'
                              : 'border-black/20 bg-white/85 text-neutral-800 hover:bg-neutral-100'
                          }`}
                          title="მთელი ეკრანიდან გამოსვლა"
                          aria-label="მთელი ეკრანიდან გამოსვლა"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </header>

                {/* BODY TIERS WITH DRAGGABLE DIVIDERS */}
                <div ref={chumashBodyRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {(() => {
                  const onkelosVisible = showOnkelos && (!fullscreenZone || fullscreenZone === 'onkelos');
                  const mikraVisible = !fullscreenZone || fullscreenZone === 'mikra';
                  const upperVisible = onkelosVisible || mikraVisible;
                  const rashiVisible = !fullscreenZone || fullscreenZone === 'rashi';
                  const bottomVisible = !fullscreenZone || fullscreenZone === 'bottom';

                  const onkelosCollapsed = Boolean(collapsedZones.onkelos) && !fullscreenZone;
                  const mikraCollapsed = Boolean(collapsedZones.mikra) && !fullscreenZone;
                  const rashiCollapsed = Boolean(collapsedZones.rashi) && !fullscreenZone;
                  const bottomCollapsed = Boolean(collapsedZones.bottom) && !fullscreenZone;

                  const upperBothCollapsed =
                    (!onkelosVisible || onkelosCollapsed) && (!mikraVisible || mikraCollapsed);
                  const bottomShare = Math.max(
                    12,
                    100 - zoneSizes.upperHeightPct - zoneSizes.rashiHeightPct
                  );

                  const showUpperRashiDivider =
                    !fullscreenZone && !upperBothCollapsed && rashiVisible && !rashiCollapsed;
                  const showRashiBottomDivider =
                    !fullscreenZone && rashiVisible && !rashiCollapsed && bottomVisible && !bottomCollapsed;
                  const showUpperBottomFallbackDivider =
                    !fullscreenZone && !upperBothCollapsed && rashiCollapsed && bottomVisible && !bottomCollapsed;

                  return (
                    <>
                {/* 2) UPPER TIER: LEFT ONKELOS + RESIZABLE DIVIDER + RIGHT MIKRA */}
                {upperVisible && (
                <div
                  ref={upperTierRowRef}
                  style={
                    fullscreenZone
                      ? { flex: '1 1 0%' }
                      : upperBothCollapsed
                        ? undefined
                        : { flex: `${zoneSizes.upperHeightPct} 1 0%` }
                  }
                  className={`${
                    upperBothCollapsed ? 'shrink-0 flex flex-row items-center gap-2' : 'min-h-0 flex flex-row overflow-hidden'
                  }`}
                >
                  {/* LEFT COLUMN: TARGUM ONKELOS */}
                  {onkelosVisible && (
                    onkelosCollapsed ? (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => toggleZoneCollapse('onkelos')}
                        className={`shrink-0 flex items-center justify-center gap-1 rounded-md border cursor-pointer transition-colors ${
                          isDark
                            ? 'border-[#DFC27C]/20 bg-[#14171D] hover:bg-[#1E222B] text-[#E6DFD0]'
                            : 'border-black/15 bg-[#F4EFE3] hover:bg-[#EAE1CE] text-neutral-800'
                        } ${
                          upperBothCollapsed
                            ? 'flex-1 h-7 px-2'
                            : 'w-8 h-full flex-col py-2'
                        }`}
                        title="ონკელოსის გაშლა"
                        aria-label="ონკელოსის გაშლა"
                      >
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        <span
                          dir="rtl"
                          style={upperBothCollapsed ? undefined : { writingMode: 'vertical-rl' }}
                          className="text-[10.5px] font-bold tracking-wider"
                        >
                          אונקלוס
                        </span>
                      </button>
                    ) : (
                    <section
                      dir="rtl"
                      aria-label="תרגום אונקלוס"
                      style={{
                        fontFamily: getTorahFontFamily(resolveZoneFontId('onkelos')),
                        ...(fullscreenZone === 'onkelos' || mikraCollapsed
                          ? { flex: '1 1 0%' }
                          : { width: `${zoneSizes.onkelosWidthPct}%`, flexShrink: 0 }),
                      }}
                      className={`h-full min-h-0 min-w-0 flex flex-col overflow-hidden ${
                        fullscreenZone === 'onkelos'
                          ? ''
                          : 'pr-1 sm:pr-2'
                      }`}
                    >
                      <div
                        className={`shrink-0 flex items-center justify-between gap-1 pb-0.5 mb-1 border-b ${
                          isDark ? 'border-white/10' : 'border-black/10'
                        }`}
                      >
                        <span
                          className={`text-[10px] sm:text-[11px] font-bold tracking-wider truncate ${
                            isDark ? 'text-[#E6C981]' : 'text-neutral-800'
                          }`}
                        >
                          אונקלוס
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {renderZoneTranslateButton('onkelos')}
                          {renderZoneZoomBar('onkelos')}
                        </div>
                      </div>
                      <div
                        ref={(el) => {
                          zoneRefs.current.onkelos = el;
                        }}
                        style={{
                          fontSize: `${Math.max(8.5, Math.round(10.5 * zoneZoom.onkelos * Math.max(0.85, Math.min(1.25, dafFontSizeScale || 1))))}px`,
                          lineHeight: 1.45,
                          touchAction: 'pan-y',
                        }}
                        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5 text-justify break-words ${
                          isDark ? 'text-[#E3DBCA]' : 'text-[#1b1b1b]'
                        }`}
                      >
                        {(chapterPage?.segments || []).map((seg) => {
                          const onkText = onkelosByVerse.get(seg.segmentNumber);
                          if (!onkText) return null;
                          const isDirectlyFocused =
                            chumashFocus?.kind === 'onkelos' && chumashFocus.verse === seg.segmentNumber;
                          const isSameVerse = selectedPasuk === seg.segmentNumber;
                          return (
                            <span
                              key={`onk-${seg.segmentNumber}`}
                              data-chumash-verse={seg.segmentNumber}
                              onClick={() => {
                                handleChumashParagraphTap(
                                  `onkelos:${seg.segmentNumber}`,
                                  seg.segmentNumber,
                                  'onkelos',
                                  {
                                    kind: 'onkelos',
                                    verse: seg.segmentNumber,
                                    labelKa: `თარგუმ ონკელოსი · ${currentBook.nameKa.split(' ')[0]} ${selectedChapter}:${seg.segmentNumber}`,
                                    labelHe: `אונקלוס ${currentBook.nameHe} ${numberToHebrewGematria(selectedChapter)}:${numberToHebrewGematria(seg.segmentNumber)}`,
                                    cacheKey: `onkelos:${currentBook.sefariaRef}:${selectedChapter}:${seg.segmentNumber}`,
                                    hebrew: onkText,
                                    english: seg.englishText,
                                    sectionType: 'commentary',
                                  }
                                );
                              }}
                              className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                isDirectlyFocused
                                  ? isDark
                                    ? 'bg-[#986F1D]/45 text-[#FFF9EC] ring-1 ring-[#DFC27C]/70'
                                    : 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                  : isSameVerse
                                    ? isDark
                                      ? 'bg-[#DFC27C]/18 text-[#FAF4E6]'
                                      : 'bg-[#E4CFA3]/55 text-black'
                                    : isDark
                                      ? 'hover:bg-[#DFC27C]/12'
                                      : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <sup
                                className={`font-bold text-[0.76em] ml-0.5 ${
                                  isDark ? 'text-[#D9C086]' : 'text-neutral-700'
                                }`}
                              >
                                {numberToHebrewGematria(seg.segmentNumber)}
                              </sup>
                              {formatHebrewDisplay(onkText, showNikud, false)}{' '}
                            </span>
                          );
                        })}
                        {onkelosByVerse.size === 0 && (
                          <span className={`text-[10px] font-sans ${isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'}`}>
                            ონკელოსი იტვირთება…
                          </span>
                        )}
                      </div>
                    </section>
                    )
                  )}

                  {/* VERTICAL RESIZE DIVIDER BETWEEN ONKELOS & MIKRA */}
                  {!fullscreenZone && onkelosVisible && !onkelosCollapsed && mikraVisible && !mikraCollapsed && (
                    <div
                      role="separator"
                      tabIndex={0}
                      aria-orientation="vertical"
                      aria-label="ონკელოსსა და ხუმაშს შორის გამყოფი"
                      aria-valuenow={Math.round(zoneSizes.onkelosWidthPct)}
                      aria-valuemin={18}
                      aria-valuemax={55}
                      onPointerDown={(e) => startDividerDrag('onkelos-width', e)}
                      onPointerMove={handleDividerMove}
                      onPointerUp={endDividerDrag}
                      onPointerCancel={endDividerDrag}
                      onDoubleClick={() =>
                        setZoneSizes((prev) => ({
                          ...prev,
                          onkelosWidthPct: DEFAULT_CHUMASH_ZONE_SIZES.onkelosWidthPct,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          setZoneSizes((prev) => ({
                            ...prev,
                            onkelosWidthPct: clampOnkelosWidthPct(prev.onkelosWidthPct + 2),
                          }));
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          setZoneSizes((prev) => ({
                            ...prev,
                            onkelosWidthPct: clampOnkelosWidthPct(prev.onkelosWidthPct - 2),
                          }));
                        }
                      }}
                      style={{ touchAction: 'none' }}
                      title="გადაათრიეთ სიგანის შესაცვლელად (ორმაგი შეხება — საწყისი)"
                      className={`group shrink-0 w-3 -mx-0.5 flex items-center justify-center cursor-col-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#986F1D] ${
                        draggingDivider === 'onkelos-width' ? 'bg-[#D4B46A]/25' : ''
                      }`}
                    >
                      <span
                        className={`w-px h-full transition-colors ${
                          draggingDivider === 'onkelos-width'
                            ? isDark
                              ? 'bg-[#DFC27C] w-[2px]'
                              : 'bg-[#986F1D] w-[2px]'
                            : isDark
                              ? 'bg-white/15 group-hover:bg-[#DFC27C]'
                              : 'bg-black/20 group-hover:bg-[#986F1D]'
                        }`}
                      />
                    </div>
                  )}

                  {/* RIGHT COLUMN: MAIN TORAH TEXT (MIKRA) */}
                  {mikraVisible && (
                    mikraCollapsed ? (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => toggleZoneCollapse('mikra')}
                        className={`shrink-0 flex items-center justify-center gap-1 rounded-md border cursor-pointer transition-colors ${
                          isDark
                            ? 'border-[#DFC27C]/20 bg-[#14171D] hover:bg-[#1E222B] text-[#E6DFD0]'
                            : 'border-black/15 bg-[#F4EFE3] hover:bg-[#EAE1CE] text-neutral-800'
                        } ${
                          upperBothCollapsed
                            ? 'flex-1 h-7 px-2'
                            : 'w-8 h-full flex-col py-2 mr-1'
                        }`}
                        title="ხუმაშის გაშლა"
                        aria-label="ხუმაშის გაშლა"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                        <span
                          dir="rtl"
                          style={upperBothCollapsed ? undefined : { writingMode: 'vertical-rl' }}
                          className="text-[10.5px] font-bold tracking-wider"
                        >
                          מקרא · חומש
                        </span>
                      </button>
                    ) : (
                  <section
                    dir="rtl"
                    aria-label="מקרא — წმინდა თორა"
                    style={{ fontFamily: getTorahFontFamily(resolveZoneFontId('mikra')) }}
                    className="flex-1 h-full min-h-0 min-w-0 flex flex-col overflow-hidden pl-0.5 sm:pl-1.5"
                  >
                    <div
                      className={`shrink-0 flex items-center justify-between gap-1 pb-0.5 mb-1 border-b ${
                        isDark ? 'border-white/10' : 'border-black/10'
                      }`}
                    >
                      <span
                        className={`text-[10px] sm:text-[11px] font-bold tracking-wider truncate ${
                          isDark ? 'text-[#E6C981]' : 'text-neutral-800'
                        }`}
                      >
                        מקרא · חומש
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {renderZoneTranslateButton('mikra')}
                        {renderZoneZoomBar('mikra')}
                      </div>
                    </div>
                    <div
                      ref={(el) => {
                        zoneRefs.current.mikra = el;
                      }}
                      style={{
                        fontSize: `${Math.max(13, Math.round(18 * zoneZoom.mikra * Math.max(0.85, Math.min(1.25, dafFontSizeScale || 1))))}px`,
                        lineHeight: 1.5,
                        touchAction: 'pan-y',
                      }}
                      className={`flex-1 min-h-0 overflow-y-auto overscroll-contain pl-0.5 text-justify font-medium tracking-[0.004em] select-text ${
                        isDark ? 'text-[#F3ECDC]' : 'text-[#0c0c0c]'
                      }`}
                    >
                      {(chapterPage?.segments || []).map((seg) => {
                        const isSameVerse = seg.segmentNumber === selectedPasuk;
                        const isDirectlyFocused =
                          isSameVerse && (!chumashFocus || chumashFocus.kind === 'pasuk');
                        const aliyahMarkers = aliyahStartsInChapter.get(seg.segmentNumber);
                        const heFormatted = formatHebrewDisplay(
                          seg.hebrewText,
                          showNikud,
                          showTaamim
                        );
                        return (
                          <React.Fragment key={seg.ref}>
                            {aliyahMarkers && aliyahMarkers.length > 0 && (
                              <span
                                data-aliyah-marker={aliyahMarkers.map((m) => m.number).join(',')}
                                className={`inline-flex items-baseline gap-1 mx-1 text-[0.58em] font-serif font-bold select-none tracking-wide border-b ${
                                  isDark
                                    ? 'text-[#E6C981] border-[#DFC27C]/45'
                                    : 'text-[#7A5410] border-[#986F1D]/45'
                                }`}
                                title={aliyahMarkers.map((m) => `${m.labelKa} · ${m.labelHe}`).join(' / ')}
                              >
                                {aliyahMarkers.map((m) => m.shortHe).join(' · ')}
                              </span>
                            )}
                            <span
                              data-chumash-verse={seg.segmentNumber}
                              ref={(el) => {
                                verseRefs.current[seg.segmentNumber] = el;
                              }}
                              onClick={() => {
                                handleChumashParagraphTap(
                                  `mikra:${seg.segmentNumber}`,
                                  seg.segmentNumber,
                                  'mikra',
                                  null
                                );
                              }}
                              className={`cursor-pointer transition-colors rounded px-0.5 ${
                                isDirectlyFocused
                                  ? isDark
                                    ? 'bg-[#986F1D]/45 text-[#FFF9EC] ring-1 ring-[#DFC27C]/65'
                                    : 'bg-[#D4B46A]/60 text-black ring-1 ring-[#986F1D]/55'
                                  : isSameVerse
                                    ? isDark
                                      ? 'bg-[#DFC27C]/18 text-[#FAF4E6]'
                                      : 'bg-[#E4CFA3]/55 text-black'
                                    : isDark
                                      ? 'hover:bg-[#DFC27C]/12'
                                      : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <span
                                className={`inline-block text-[0.55em] font-bold align-baseline ml-1 mr-0.5 select-none ${
                                  isDark ? 'text-[#D9C086]' : 'text-neutral-700'
                                }`}
                              >
                                {numberToHebrewGematria(seg.segmentNumber)}
                              </span>
                              {heFormatted}{' '}
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </section>
                    )
                  )}
                </div>
                )}

                {/* HORIZONTAL RESIZE DIVIDER: UPPER <-> RASHI (or UPPER <-> BOTTOM when Rashi collapsed) */}
                {(showUpperRashiDivider || showUpperBottomFallbackDivider) && (
                  <div
                    role="separator"
                    tabIndex={0}
                    aria-orientation="horizontal"
                    aria-label="ზედა ნაწილსა და კომენტარებს შორის გამყოფი"
                    aria-valuenow={Math.round(zoneSizes.upperHeightPct)}
                    aria-valuemin={18}
                    aria-valuemax={72}
                    onPointerDown={(e) => startDividerDrag('upper-height', e)}
                    onPointerMove={handleDividerMove}
                    onPointerUp={endDividerDrag}
                    onPointerCancel={endDividerDrag}
                    onDoubleClick={() =>
                      setZoneSizes((prev) => ({
                        ...prev,
                        upperHeightPct: DEFAULT_CHUMASH_ZONE_SIZES.upperHeightPct,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setZoneSizes((prev) => ({
                          ...prev,
                          upperHeightPct: clampUpperHeightPct(prev.upperHeightPct + 2, prev.rashiHeightPct),
                        }));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setZoneSizes((prev) => ({
                          ...prev,
                          upperHeightPct: clampUpperHeightPct(prev.upperHeightPct - 2, prev.rashiHeightPct),
                        }));
                      }
                    }}
                    style={{ touchAction: 'none' }}
                    title="გადაათრიეთ სიმაღლის შესაცვლელად (ორმაგი შეხება — საწყისი)"
                    className={`group shrink-0 h-3 -my-0.5 flex items-center justify-center cursor-row-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#986F1D] ${
                      draggingDivider === 'upper-height' ? 'bg-[#D4B46A]/20' : ''
                    }`}
                  >
                    <span
                      className={`w-full transition-colors flex items-center justify-center ${
                        draggingDivider === 'upper-height'
                          ? isDark
                            ? 'h-[2px] bg-[#DFC27C]'
                            : 'h-[2px] bg-[#986F1D]'
                          : isDark
                            ? 'h-px bg-white/15 group-hover:bg-[#DFC27C]'
                            : 'h-px bg-black/25 group-hover:bg-[#986F1D]'
                      }`}
                    >
                      <span
                        className={`w-8 h-1 rounded-full ${
                          isDark
                            ? 'bg-white/25 group-hover:bg-[#DFC27C]/85'
                            : 'bg-black/20 group-hover:bg-[#986F1D]/80'
                        }`}
                      />
                    </span>
                  </div>
                )}

                {/* 3) MIDDLE TIER: RASHI (רש"י) */}
                {rashiVisible && (
                <section
                  dir="rtl"
                  aria-label='פירוש רש"י'
                  style={{
                    fontFamily: getTorahFontFamily(resolveZoneFontId('rashi')),
                    ...(fullscreenZone === 'rashi'
                      ? { flex: '1 1 0%' }
                      : rashiCollapsed
                        ? undefined
                        : { flex: `${zoneSizes.rashiHeightPct} 1 0%` }),
                  }}
                  className={`${
                    fullscreenZone === 'rashi'
                      ? 'mt-0 pt-0.5 border-t-0 min-h-0 flex flex-col overflow-hidden'
                      : rashiCollapsed
                        ? `shrink-0 mt-1 pt-1 border-t flex flex-col ${isDark ? 'border-white/15' : 'border-black/20'}`
                        : `${showUpperRashiDivider ? 'mt-0 pt-0.5' : `mt-1.5 pt-1 border-t ${isDark ? 'border-white/15' : 'border-black/25'}`} min-h-0 flex flex-col overflow-hidden`
                  }`}
                >
                  <div
                    onClick={rashiCollapsed ? () => toggleZoneCollapse('rashi') : undefined}
                    className={`shrink-0 flex items-center justify-between gap-2 ${
                      rashiCollapsed
                        ? `pb-0.5 cursor-pointer rounded px-1 ${isDark ? 'hover:bg-white/5' : 'hover:bg-black/5'}`
                        : 'mb-1'
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className={`h-px flex-1 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} />
                      <h3 className={`text-[11px] sm:text-xs font-black tracking-widest ${isDark ? 'text-[#E6C981]' : 'text-[#111111]'}`}>
                        רש&quot;י
                      </h3>
                      <span className={`h-px flex-1 ${isDark ? 'bg-white/15' : 'bg-black/15'}`} />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderZoneTranslateButton('rashi')}
                      {renderZoneZoomBar('rashi')}
                    </div>
                  </div>

                  {!rashiCollapsed && (isLoadingChumashMeforshim && rashiChapterComments.length === 0 ? (
                    <div className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-sans ${isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'}`}>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>იტვირთება რაშის კომენტარი…</span>
                    </div>
                  ) : rashiChapterComments.length === 0 ? (
                    <div className={`flex-1 flex items-center justify-center text-xs font-sans ${isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'}`}>
                      ამ თავზე რაშის კომენტარი ვერ მოიძებნა.
                    </div>
                  ) : (
                    <div
                      ref={(el) => {
                        zoneRefs.current.rashi = el;
                      }}
                      style={{ touchAction: 'pan-y' }}
                      className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5"
                    >
                      <div
                        style={{
                          fontSize: `${Math.max(8.5, Math.round(10.8 * zoneZoom.rashi * Math.max(0.85, Math.min(1.25, dafFontSizeScale || 1))))}px`,
                          lineHeight: 1.48,
                        }}
                        className={`columns-2 gap-2.5 sm:gap-4 text-justify ${isDark ? 'text-[#E6DFD0]' : 'text-[#181818]'}`}
                      >
                        {rashiChapterComments.map((c) => {
                          const { dh, body } = splitDibburHaMatchil(c.hebrewText);
                          const isFocused =
                            chumashFocus?.kind === 'rashi' && chumashFocus.cacheKey === `rashi:${c.ref}`;
                          const isSameVerse = c.verse === selectedPasuk;
                          return (
                            <span
                              key={c.id}
                              data-chumash-verse={c.verse}
                              onClick={() => {
                                handleChumashParagraphTap(
                                  `rashi:${c.ref}`,
                                  c.verse,
                                  'rashi',
                                  {
                                    kind: 'rashi',
                                    verse: c.verse,
                                    labelKa: `რაში · ${currentBook.nameKa.split(' ')[0]} ${selectedChapter}:${c.verse}`,
                                    labelHe: `רש"י ${currentBook.nameHe} ${numberToHebrewGematria(selectedChapter)}:${numberToHebrewGematria(c.verse)}`,
                                    cacheKey: `rashi:${c.ref}`,
                                    hebrew: c.hebrewText,
                                    english: c.englishText,
                                    sectionType: 'commentary',
                                  }
                                );
                              }}
                              className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                isFocused
                                  ? isDark
                                    ? 'bg-[#986F1D]/45 text-[#FFF9EC] ring-1 ring-[#DFC27C]/70'
                                    : 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                  : isSameVerse
                                    ? isDark
                                      ? 'bg-[#DFC27C]/18 text-[#FAF4E6]'
                                      : 'bg-[#E4CFA3]/55 text-black'
                                    : isDark
                                      ? 'hover:bg-[#DFC27C]/12'
                                      : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <span className={`font-bold ml-0.5 ${isDark ? 'text-[#D9C086]' : 'text-neutral-800'}`}>
                                ({numberToHebrewGematria(c.verse)})
                              </span>{' '}
                              {dh && (
                                <strong className={`font-black ${isDark ? 'text-[#FAF4E6]' : 'text-black'}`}>
                                  {dh}{' '}
                                </strong>
                              )}
                              <span>{body}</span>{' '}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </section>
                )}

                {/* HORIZONTAL RESIZE DIVIDER: RASHI <-> BOTTOM MEFORESH */}
                {showRashiBottomDivider && (
                  <div
                    role="separator"
                    tabIndex={0}
                    aria-orientation="horizontal"
                    aria-label="რაშისა და ქვედა კომენტატორს შორის გამყოფი"
                    aria-valuenow={Math.round(zoneSizes.rashiHeightPct)}
                    aria-valuemin={14}
                    aria-valuemax={62}
                    onPointerDown={(e) => startDividerDrag('rashi-height', e)}
                    onPointerMove={handleDividerMove}
                    onPointerUp={endDividerDrag}
                    onPointerCancel={endDividerDrag}
                    onDoubleClick={() =>
                      setZoneSizes((prev) => ({
                        ...prev,
                        rashiHeightPct: DEFAULT_CHUMASH_ZONE_SIZES.rashiHeightPct,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setZoneSizes((prev) => ({
                          ...prev,
                          rashiHeightPct: clampRashiHeightPct(prev.rashiHeightPct + 2, prev.upperHeightPct),
                        }));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setZoneSizes((prev) => ({
                          ...prev,
                          rashiHeightPct: clampRashiHeightPct(prev.rashiHeightPct - 2, prev.upperHeightPct),
                        }));
                      }
                    }}
                    style={{ touchAction: 'none' }}
                    title="გადაათრიეთ სიმაღლის შესაცვლელად (ორმაგი შეხება — საწყისი)"
                    className={`group shrink-0 h-3 -my-0.5 flex items-center justify-center cursor-row-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#986F1D] ${
                      draggingDivider === 'rashi-height' ? 'bg-[#D4B46A]/20' : ''
                    }`}
                  >
                    <span
                      className={`w-full transition-colors flex items-center justify-center ${
                        draggingDivider === 'rashi-height'
                          ? isDark
                            ? 'h-[2px] bg-[#DFC27C]'
                            : 'h-[2px] bg-[#986F1D]'
                          : isDark
                            ? 'h-px bg-white/15 group-hover:bg-[#DFC27C]'
                            : 'h-px bg-black/25 group-hover:bg-[#986F1D]'
                      }`}
                    >
                      <span
                        className={`w-8 h-1 rounded-full ${
                          isDark
                            ? 'bg-white/25 group-hover:bg-[#DFC27C]/85'
                            : 'bg-black/20 group-hover:bg-[#986F1D]/80'
                        }`}
                      />
                    </span>
                  </div>
                )}

                {/* 4) LOWER TIER: SIFTEI CHAKHAMIM / SWITCHABLE MEFORESH */}
                {bottomVisible && (
                <section
                  dir="rtl"
                  aria-label={activeBottomMeforeshMeta.labelHe}
                  style={{
                    fontFamily: getTorahFontFamily(resolveZoneFontId('bottom')),
                    ...(fullscreenZone === 'bottom'
                      ? { flex: '1 1 0%' }
                      : bottomCollapsed
                        ? undefined
                        : { flex: `${bottomShare} 1 0%` }),
                  }}
                  className={`${
                    fullscreenZone === 'bottom'
                      ? 'mt-0 pt-0.5 border-t-0 min-h-0 flex flex-col overflow-hidden'
                      : bottomCollapsed
                        ? `shrink-0 mt-1 pt-1 border-t flex flex-col ${isDark ? 'border-white/15' : 'border-black/20'}`
                        : `${showRashiBottomDivider || showUpperBottomFallbackDivider ? 'mt-0 pt-0.5' : `mt-1.5 pt-1 border-t ${isDark ? 'border-white/15' : 'border-black/25'}`} min-h-0 flex flex-col overflow-hidden`
                  }`}
                >
                  <div
                    onClick={bottomCollapsed ? () => toggleZoneCollapse('bottom') : undefined}
                    className={`shrink-0 flex items-center justify-between gap-1.5 ${
                      bottomCollapsed
                        ? `pb-0.5 cursor-pointer rounded px-1 ${isDark ? 'hover:bg-white/5' : 'hover:bg-black/5'}`
                        : 'mb-1'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className={`text-[10.5px] sm:text-xs font-black tracking-wider whitespace-nowrap ${isDark ? 'text-[#E6C981]' : 'text-[#111111]'}`}>
                        {activeBottomMeforeshMeta.labelHe}
                      </h3>
                      <div
                        dir="ltr"
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-0.5 overflow-x-auto no-scrollbar font-sans"
                      >
                        {BOTTOM_MEFORESH_OPTIONS.map((opt) => {
                          const active = bottomMeforesh === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              onClick={() => setBottomMeforesh(opt.id)}
                              className={`px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                                active
                                  ? isDark
                                    ? 'bg-[#DFC27C] text-[#14161B] border-[#DFC27C]'
                                    : 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                                  : isDark
                                    ? 'bg-[#12151B]/85 text-[#DCD3BE] border-white/15 hover:bg-white/10'
                                    : 'bg-white/80 text-neutral-700 border-black/15 hover:bg-amber-50'
                              }`}
                            >
                              {opt.labelHe}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderZoneTranslateButton('bottom')}
                      {renderZoneZoomBar('bottom')}
                    </div>
                  </div>

                  {!bottomCollapsed && (isLoadingChumashMeforshim && bottomChapterComments.length === 0 ? (
                    <div className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-sans ${isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'}`}>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>იტვირთება {activeBottomMeforeshMeta.labelKa}…</span>
                    </div>
                  ) : bottomChapterComments.length === 0 ? (
                    <div className={`flex-1 flex items-center justify-center text-[11px] font-sans ${isDark ? 'text-[#B8AF9B]' : 'text-neutral-500'}`}>
                      ამ თავზე {activeBottomMeforeshMeta.labelKa} არ მოიძებნა — აირჩიეთ სხვა მეფორშიმი.
                    </div>
                  ) : (
                    <div
                      ref={(el) => {
                        zoneRefs.current.bottom = el;
                      }}
                      style={{ touchAction: 'pan-y' }}
                      className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5"
                    >
                      <div
                        style={{
                          fontSize: `${Math.max(8, Math.round(9.8 * zoneZoom.bottom * Math.max(0.85, Math.min(1.25, dafFontSizeScale || 1))))}px`,
                          lineHeight: 1.44,
                        }}
                        className={`columns-2 gap-2.5 sm:gap-4 text-justify ${isDark ? 'text-[#E0D8C8]' : 'text-[#202020]'}`}
                      >
                        {bottomChapterComments.map((c) => {
                          const { dh, body } = splitDibburHaMatchil(c.hebrewText);
                          const isFocused =
                            chumashFocus?.kind === 'bottom' &&
                            chumashFocus.cacheKey === `${bottomMeforesh}:${c.ref}`;
                          const isSameVerse = c.verse === selectedPasuk;
                          return (
                            <span
                              key={c.id}
                              data-chumash-verse={c.verse}
                              onClick={() => {
                                handleChumashParagraphTap(
                                  `${bottomMeforesh}:${c.ref}`,
                                  c.verse,
                                  'bottom',
                                  {
                                    kind: 'bottom',
                                    verse: c.verse,
                                    labelKa: `${activeBottomMeforeshMeta.labelKa} · ${currentBook.nameKa.split(' ')[0]} ${selectedChapter}:${c.verse}`,
                                    labelHe: `${activeBottomMeforeshMeta.labelHe} ${currentBook.nameHe} ${numberToHebrewGematria(selectedChapter)}:${numberToHebrewGematria(c.verse)}`,
                                    cacheKey: `${bottomMeforesh}:${c.ref}`,
                                    hebrew: c.hebrewText,
                                    english: c.englishText,
                                    sectionType: 'commentary',
                                  }
                                );
                              }}
                              className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                isFocused
                                  ? isDark
                                    ? 'bg-[#986F1D]/45 text-[#FFF9EC] ring-1 ring-[#DFC27C]/70'
                                    : 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                  : isSameVerse
                                    ? isDark
                                      ? 'bg-[#DFC27C]/18 text-[#FAF4E6]'
                                      : 'bg-[#E4CFA3]/55 text-black'
                                    : isDark
                                      ? 'hover:bg-[#DFC27C]/12'
                                      : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <span className={`font-bold ml-0.5 ${isDark ? 'text-[#D9C086]' : 'text-neutral-800'}`}>
                                ({numberToHebrewGematria(c.verse)})
                              </span>{' '}
                              {dh && (
                                <strong className={`font-black ${isDark ? 'text-[#FAF4E6]' : 'text-black'}`}>
                                  {dh}{' '}
                                </strong>
                              )}
                              <span>{body}</span>{' '}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </section>
                )}
                    </>
                  );
                })()}
                </div>
              </article>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Minimal single-line chapter orientation header in list modes with direct Back to Chumash */}
              <div
                data-crystal-dark={isDark ? 'true' : 'false'}
                className={`${isDark ? 'dark ' : ''}crystal-window-shell rounded-2xl px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => setDisplayMode('chumash')}
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shrink-0 transition-all active:scale-95 ${
                      isDark
                        ? 'bg-[#1C1E25] hover:bg-[#D4A44A]/20 border-[#C69E4B]/55 text-[#DFC27C]'
                        : 'bg-[#FAF8F4] hover:bg-[#EFECE5] border-[#C89B3C]/65 text-[#1A1C22]'
                    }`}
                    title="დაბრუნება ხუმაშის ფურცელზე"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>ხუმაში</span>
                  </button>
                  <BookOpen className={`w-4 h-4 shrink-0 hidden sm:block ${isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'}`} />
                  <span className="text-xs sm:text-sm font-black truncate">
                    {currentBook.nameKa} · თავი {selectedChapter}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    data-torah-theme-toggle="true"
                    aria-pressed={isDark}
                    onClick={toggleTorahTheme}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-[10.5px] font-sans font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      isDark
                        ? 'border-[#DFC27C]/45 bg-[#1C1E25] text-[#DFC27C] hover:bg-[#D4A44A]/20'
                        : 'border-[#C89B3C]/55 bg-[#FAF8F4] text-[#1A1C22] hover:bg-[#EFECE5]'
                    }`}
                    title={isDark ? 'დღის რეჟიმზე გადასვლა' : 'ღამის რეჟიმზე გადასვლა'}
                    aria-label={isDark ? 'დღის რეჟიმზე გადასვლა' : 'ღამის რეჟიმზე გადასვლა'}
                  >
                    {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{isDark ? 'დღე' : 'ღამე'}</span>
                  </button>
                  <span
                    dir="rtl"
                    className={`font-serif text-xs sm:text-sm font-black shrink-0 ${
                      isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'
                    }`}
                  >
                    {currentBook.nameHe} {numberToHebrewGematria(selectedChapter)} · {currentParasha.nameHe}
                  </span>
                </div>
              </div>

              {(chapterPage?.segments || []).map((seg) => {
                const isSelected = seg.segmentNumber === selectedPasuk;
                const onkText = onkelosByVerse.get(seg.segmentNumber) || '';
                const tKey = `torah:${seg.ref}`;
                const heFormatted = formatHebrewDisplay(seg.hebrewText, showNikud, showTaamim);
                const heWords = heFormatted.split(/\s+/).filter(Boolean);

                const kaText =
                  translations[tKey]?.ai ||
                  translations[tKey]?.google ||
                  seg.englishText ||
                  '';
                const sentenceForPopup: TalmudSentence = {
                  id: `torah-${currentBook.id}-${selectedChapter}-${seg.segmentNumber}`,
                  source: 'gemara',
                  hebrew: seg.hebrewText,
                  hebrewText: seg.hebrewText,
                  translationKa: kaText,
                  explanationKa: kaText,
                  commentatorNameHe: currentBook.nameHe,
                  commentatorNameKa: currentBook.nameKa,
                };

                return (
                  <div
                    key={seg.ref}
                    ref={(el) => {
                      verseRefs.current[seg.segmentNumber] = el;
                    }}
                    onClick={() => setSelectedPasuk(seg.segmentNumber)}
                    className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? isDark
                          ? 'bg-[#20232B] border-[#C69E4B]/85 shadow-[0_0_24px_rgba(212,164,74,0.16)]'
                          : 'bg-[#FAF8F4] border-[#C89B3C] shadow-md ring-2 ring-[#C89B3C]/30'
                        : isDark
                          ? 'bg-[#171920]/92 border-[#D4A44A]/22 hover:border-[#D4A44A]/48'
                          : 'bg-[#FAF8F4]/95 border-[#C89B3C]/35 hover:border-[#C89B3C]/70 shadow-xs'
                    }`}
                  >
                    {/* Verse Header Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-xs font-black tabular-nums border ${
                            isSelected
                              ? isDark
                                ? 'bg-[#C69E4B] text-[#111215] border-[#DFC27C]'
                                : 'bg-[#1A1C22] text-[#DFC27C] border-[#C89B3C]'
                              : isDark
                                ? 'bg-[#111216] text-[#DFC27C] border-[#D4A44A]/30'
                                : 'bg-[#EFECE5] text-[#1A1C22] border-[#C89B3C]/45'
                          }`}
                        >
                          {selectedChapter}:{seg.segmentNumber}
                        </span>
                        <span
                          dir="rtl"
                          className={`font-serif text-sm font-black ${
                            isDark ? 'text-[#DFC27C]' : 'text-[#8C6212]'
                          }`}
                        >
                          פסוק {numberToHebrewGematria(seg.segmentNumber)}
                        </span>
                      </div>

                      {/* Verse Action Controls */}
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => handleSpeakHebrew(seg.hebrewText)}
                          className={`p-1.5 rounded-lg border cursor-pointer transition-all ${
                            isDark
                              ? 'bg-[#14161C] border-[#D4A44A]/25 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                              : 'bg-[#EFECE5] border-[#C89B3C]/45 text-[#1A1C22] hover:bg-[#E5DFD2]'
                          }`}
                          title="ებრაული მუხლის მოსმენა"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            const entry = translations[tKey];
                            const fullCopy = [
                              `${currentBook.nameKa} ${selectedChapter}:${seg.segmentNumber}`,
                              seg.hebrewText,
                              entry?.ai ? `AI: ${entry.ai}` : '',
                              entry?.google ? `Google: ${entry.google}` : '',
                            ]
                              .filter(Boolean)
                              .join('\n');
                            handleCopyVerse(tKey, fullCopy);
                          }}
                          className={`p-1.5 rounded-lg border cursor-pointer transition-all ${
                            isDark
                              ? 'bg-[#14161C] border-[#D4A44A]/25 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                              : 'bg-[#EFECE5] border-[#C89B3C]/45 text-[#1A1C22] hover:bg-[#E5DFD2]'
                          }`}
                          title="მუხლის კოპირება"
                        >
                          {copiedKey === tKey ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setSelectedPasuk(seg.segmentNumber);
                            setDesktopCommentsHidden(false);
                            setMobileCommentsOpen(true);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-all whitespace-nowrap ${
                            isDark
                              ? 'bg-[#14161C] border-[#D4A44A]/30 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                              : 'bg-[#EFECE5] border-[#C89B3C]/50 text-[#1A1C22] hover:bg-[#E5DFD2]'
                          }`}
                          title="მეფორშიმების ნახვა ამ მუხლზე"
                        >
                          <MessageSquareText className="w-3 h-3 shrink-0" />
                          <span className="hidden sm:inline">מפרשים</span>
                        </button>
                      </div>
                    </div>

                    {/* Vocalized Hebrew Verse (Interactive Word-by-Word tap!) */}
                    {displayMode !== 'georgian' && (
                      <div
                        dir="rtl"
                        style={{ fontSize: `${hebrewFontPx}px`, lineHeight: 1.75 }}
                        className={`font-serif font-semibold select-text ${
                          isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'
                        }`}
                      >
                        {displayMode === 'shnayim-mikra' ? (
                          <div className="space-y-2">
                            <div className="flex items-start gap-2">
                              <span className="text-[11px] font-sans font-black px-1.5 py-0.5 rounded bg-[#D4A44A]/20 text-[#D4A44A] shrink-0 mt-1.5">
                                1×
                              </span>
                              <p>{heFormatted}</p>
                            </div>
                            <div className="flex items-start gap-2 opacity-90">
                              <span className="text-[11px] font-sans font-black px-1.5 py-0.5 rounded bg-[#D4A44A]/20 text-[#D4A44A] shrink-0 mt-1.5">
                                2×
                              </span>
                              <p>{heFormatted}</p>
                            </div>
                          </div>
                        ) : (
                          heWords.map((word, wIdx) => (
                            <span
                              key={`${seg.ref}-w-${wIdx}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPasuk(seg.segmentNumber);
                                onSelectWordOrSentence(
                                  word,
                                  sentenceForPopup,
                                  e.currentTarget.getBoundingClientRect(),
                                  'lexicon'
                                );
                              }}
                              className={`inline-block px-0.5 rounded transition-colors ${
                                isDark
                                  ? 'hover:bg-[#D4A44A]/25 hover:text-[#DFC27C]'
                                  : 'hover:bg-[#D4A44A]/25 hover:text-[#1A1C22]'
                              }`}
                            >
                              {word}{' '}
                            </span>
                          ))
                        )}
                      </div>
                    )}

                    {/* Targum Onkelos (Shown when toggle active OR in Shnayim Mikra 2x+1x mode) */}
                    {(showOnkelos || displayMode === 'shnayim-mikra') && onkText && (
                      <div
                        dir="rtl"
                        className={`p-2.5 rounded-xl border font-serif text-base leading-relaxed ${
                          isDark
                            ? 'bg-[#14161C]/85 border-[#D4A44A]/22 text-[#E5E0D5]'
                            : 'bg-[#F5F1E8] border-[#C89B3C]/45 text-[#1A1C22]'
                        }`}
                      >
                        <div className="text-[10.5px] font-sans font-extrabold opacity-75 mb-0.5">
                          תרגום אונקלוס · თარგუმ ონკელოსი
                        </div>
                        {formatHebrewDisplay(onkText, showNikud, false)}
                      </div>
                    )}

                    {/* Parallel AI + Google Translate Georgian Output */}
                    {displayMode !== 'hebrew' &&
                      renderDualTranslationBlock(tKey, seg.hebrewText, seg.englishText, 'torah')}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT (DESKTOP STICKY / FULLSCREEN): LIVE SEFARIA COMMENTARIES PANEL */}
        <aside
          data-crystal-dark={isDark ? 'true' : 'false'}
          className={`${
            isCommentsFullscreen
              ? 'fixed inset-0 z-[325] block h-[100dvh] w-full rounded-none p-4 sm:p-5'
              : externalFullViewport || desktopCommentsHidden
                ? 'hidden'
                : 'hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-2 h-[var(--sacred-folio-h-mobile,calc(100dvh-190px))] sm:h-[var(--sacred-folio-h-desktop,calc(100dvh-208px))] min-h-[420px] sm:min-h-[460px] max-h-none transition-[height] duration-300 ease-out rounded-2xl p-3.5'
          } ${isDark ? 'dark ' : ''}crystal-window-shell overflow-hidden`}
        >
          {renderCommentariesContent()}
        </aside>
      </div>

      {/* ON-DEMAND SLIDE-UP PARALLEL TRANSLATION SHEET (AI + GOOGLE TRANSLATE + LEXICON) */}
      <AnimatePresence>
        {isTranslationSheetOpen && resolvedChumashFocus && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            onClick={() => setIsTranslationSheetOpen(false)}
            className="fixed inset-0 z-[310] bg-black/55 backdrop-blur-xs flex items-end justify-center px-1.5 sm:px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${
                isDark ? 'dark ' : ''
              }crystal-window-shell w-full max-w-[760px] max-h-[78dvh] rounded-3xl p-4 flex flex-col gap-3 overflow-hidden ${
                isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'
              }`}
            >
              <div className="w-10 h-1 rounded-full bg-[#D4A44A]/45 mx-auto shrink-0" />

              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black border whitespace-nowrap ${
                      isDark
                        ? 'bg-[#C69E4B] text-[#111215] border-[#DFC27C]'
                        : 'bg-[#1A1C22] text-[#DFC27C] border-[#C89B3C]'
                    }`}
                  >
                    {resolvedChumashFocus.labelKa}
                  </span>
                  <span
                    dir="rtl"
                    className={`font-serif text-xs sm:text-sm font-black truncate ${
                      isDark ? 'text-[#DFC27C]' : 'text-[#8C6212]'
                    }`}
                  >
                    {resolvedChumashFocus.labelHe}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => handleSpeakHebrew(resolvedChumashFocus.hebrew)}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      isDark
                        ? 'bg-[#14161C] border-[#D4A44A]/25 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                        : 'bg-[#EFECE5] border-[#C89B3C]/45 text-[#1A1C22] hover:bg-[#E5DFD2]'
                    }`}
                    title="ებრაულის მოსმენა"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => {
                      const entry = translations[resolvedChumashFocus.cacheKey];
                      const textToCopy = [
                        resolvedChumashFocus.labelKa,
                        resolvedChumashFocus.hebrew,
                        entry?.ai ? `AI: ${entry.ai}` : '',
                        entry?.google ? `Google: ${entry.google}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n');
                      handleCopyVerse(resolvedChumashFocus.cacheKey, textToCopy);
                    }}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      isDark
                        ? 'bg-[#14161C] border-[#D4A44A]/25 text-[#DFC27C] hover:bg-[#D4A44A]/20'
                        : 'bg-[#EFECE5] border-[#C89B3C]/45 text-[#1A1C22] hover:bg-[#E5DFD2]'
                    }`}
                    title="კოპირება"
                  >
                    {copiedKey === resolvedChumashFocus.cacheKey ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => {
                      setIsTranslationSheetOpen(false);
                      setDesktopCommentsHidden(false);
                      setMobileCommentsOpen(true);
                    }}
                    className={`lg:hidden px-2 py-1 rounded-lg border text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                      isDark
                        ? 'bg-[#14161C] border-[#D4A44A]/30 text-[#DFC27C]'
                        : 'bg-[#EFECE5] border-[#C89B3C]/50 text-[#1A1C22]'
                    }`}
                  >
                    <MessageSquareText className="w-3 h-3" />
                    <span>({verseLinks.length})</span>
                  </button>

                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => setIsTranslationSheetOpen(false)}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      isDark
                        ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#F4F1EA]'
                        : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22]'
                    }`}
                    aria-label="თარგმანის დახურვა"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quick Engine Switcher right inside the Translation Drawer */}
              <div className="crystal-window-trough rounded-xl p-1 flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'both', label: 'AI + Google', icon: Languages },
                    { id: 'ai', label: 'AI', icon: Bot },
                    { id: 'google', label: 'Google', icon: Globe },
                  ] as Array<{
                    id: TorahTranslationMode;
                    label: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map((eng) => {
                  const Icon = eng.icon;
                  const active = translationMode === eng.id;
                  return (
                    <button
                      key={eng.id}
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        setTranslationMode(eng.id);
                        if (eng.id === 'ai' || eng.id === 'google') {
                          setTranslationEngine(eng.id);
                        }
                      }}
                      className={`flex-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border flex items-center justify-center gap-1 cursor-pointer transition-all whitespace-nowrap ${
                        active
                          ? isDark
                            ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                            : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                          : isDark
                            ? 'bg-transparent border-transparent text-[#E5E0D5] hover:bg-[#D4A44A]/15'
                            : 'bg-transparent border-transparent text-[#1A1C22] hover:bg-[#EFECE5]'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{eng.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pr-0.5">
                {/* Interactive Word-Tap Hebrew Preview (opens Lexicon/Grammar popup) */}
                <div
                  dir="rtl"
                  className={`font-serif text-base sm:text-lg leading-relaxed p-2.5 rounded-xl border ${
                    isDark
                      ? 'bg-[#14161C]/90 border-[#D4A44A]/22 text-[#F4F1EA]'
                      : 'bg-[#F5F1E8] border-[#C89B3C]/45 text-[#1A1C22]'
                  }`}
                >
                  {formatHebrewDisplay(resolvedChumashFocus.hebrew, showNikud, showTaamim)
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((word, wIdx) => (
                      <span
                        key={`${resolvedChumashFocus.cacheKey}-w-${wIdx}`}
                        onClick={(e) => {
                          const kaText =
                            translations[resolvedChumashFocus.cacheKey]?.ai ||
                            translations[resolvedChumashFocus.cacheKey]?.google ||
                            resolvedChumashFocus.english ||
                            '';
                          const sentenceForPopup: TalmudSentence = {
                            id: resolvedChumashFocus.cacheKey,
                            source:
                              resolvedChumashFocus.sectionType === 'torah' ? 'gemara' : 'rashi',
                            hebrew: resolvedChumashFocus.hebrew,
                            hebrewText: resolvedChumashFocus.hebrew,
                            translationKa: kaText,
                            explanationKa: kaText,
                            commentatorNameHe: resolvedChumashFocus.labelHe,
                            commentatorNameKa: resolvedChumashFocus.labelKa,
                          };
                          onSelectWordOrSentence(
                            word,
                            sentenceForPopup,
                            e.currentTarget.getBoundingClientRect(),
                            'lexicon'
                          );
                        }}
                        className={`inline-block px-0.5 rounded cursor-pointer transition-colors ${
                          isDark
                            ? 'hover:bg-[#D4A44A]/25 hover:text-[#DFC27C]'
                            : 'hover:bg-[#D4A44A]/25 hover:text-[#1A1C22]'
                        }`}
                      >
                        {word}{' '}
                      </span>
                    ))}
                </div>

                {/* Parallel AI + Google Translate Output */}
                {renderDualTranslationBlock(
                  resolvedChumashFocus.cacheKey,
                  resolvedChumashFocus.hebrew,
                  resolvedChumashFocus.english,
                  resolvedChumashFocus.sectionType
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ON-DEMAND SLOW TOP-SLIDING SEFARIA TORAH SEARCH SHEET */}
      <AnimatePresence>
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            onClick={() => setIsSearchOpen(false)}
            className="fixed inset-0 z-[315] bg-black/55 backdrop-blur-xs flex items-start justify-center px-1.5 sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))]"
          >
            <motion.div
              initial={{ y: '-105%', opacity: 0.25 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '-105%', opacity: 0.25 }}
              transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${
                isDark ? 'dark ' : ''
              }crystal-window-shell w-full max-w-[760px] max-h-[82dvh] rounded-b-3xl rounded-t-2xl p-4 flex flex-col gap-3 overflow-hidden ${
                isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Search
                    className={`w-4 h-4 shrink-0 ${isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'}`}
                  />
                  <h3 className="text-sm font-black truncate">ძიება თორაში · Sefaria</h3>
                </div>
                <button
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  onClick={() => setIsSearchOpen(false)}
                  className={`p-1.5 rounded-xl border cursor-pointer ${
                    isDark
                      ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#F4F1EA]'
                      : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22]'
                  }`}
                  aria-label="ძიების დახურვა"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRunSefariaSearch();
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <div className="crystal-window-trough flex-1 rounded-xl px-3 py-1.5 flex items-center gap-2">
                  <Search className="w-4 h-4 opacity-70 shrink-0 text-[#D4A44A]" />
                  <input
                    type="text"
                    autoFocus
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="ძიება თორაში (ქართულად, ებრაულად ან ინგლისურად)..."
                    className={`w-full bg-transparent text-xs sm:text-sm font-semibold outline-none ${
                      isDark
                        ? 'text-[#F4F1EA] placeholder:text-[#C8C2B4]/55'
                        : 'text-[#1A1C22] placeholder:text-[#575B66]'
                    }`}
                  />
                  {searchInput && (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        setSearchInput('');
                        setSearchResults([]);
                      }}
                      className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <VoiceSearchMicButton
                    onTranscript={(txt) => setSearchInput(txt)}
                    isDark={isDark}
                    size="sm"
                  />
                </div>
                <button
                  type="submit"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  disabled={isSearchingSefaria}
                  className={`px-4 py-2 rounded-xl text-xs font-black border cursor-pointer transition-all whitespace-nowrap ${
                    isDark
                      ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                      : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                  }`}
                >
                  {isSearchingSefaria ? 'იძებნება…' : 'ძიება'}
                </button>
              </form>

              {searchError && (
                <p className="text-xs text-rose-400 font-bold shrink-0">{searchError}</p>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5">
                {isSearchingSefaria ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs opacity-80">
                    <Loader2 className="w-4 h-4 animate-spin text-[#D4A44A]" />
                    <span>იძებნება სეფარიაში…</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="py-8 text-center text-xs opacity-70">
                    ჩაწერეთ საძიებო სიტყვა ან ფრაზა ხუმაშის ტექსტში მოსაძებნად.
                  </div>
                ) : (
                  searchResults.map((hit, idx) => (
                    <button
                      key={`${hit.ref}-${idx}`}
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        const parsed = parseSefariaTorahRef(hit.ref);
                        if (parsed) {
                          setSelectedBookId(parsed.bookId);
                          setSelectedChapter(parsed.chapter);
                          scrollToVerse(parsed.verse);
                          setIsSearchOpen(false);
                        }
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isDark
                          ? 'bg-[#14161C]/95 hover:bg-[#1E2028] border-[#D4A44A]/22 text-[#F4F1EA]'
                          : 'bg-[#FAF8F4] hover:bg-[#EFECE5] border-[#C89B3C]/45 text-[#1A1C22]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-xs font-black text-[#9A6D14] dark:text-[#DFC27C]">
                          {hit.ref}
                        </span>
                        <span dir="rtl" className="font-serif text-xs font-bold opacity-80">
                          {hit.heRef}
                        </span>
                      </div>
                      <p dir="auto" className="text-xs opacity-85 line-clamp-2">
                        {(hit.snippet || '')
                          .split(/(<b>.*?<\/b>)/gi)
                          .map((part, pIdx) => {
                            const boldMatch = part.match(/^<b>(.*?)<\/b>$/i);
                            if (boldMatch) {
                              return (
                                <strong key={pIdx} className="font-black">
                                  {boldMatch[1].replace(/<[^>]*>/g, '')}
                                </strong>
                              );
                            }
                            return (
                              <React.Fragment key={pIdx}>
                                {part.replace(/<[^>]*>/g, '')}
                              </React.Fragment>
                            );
                          })}
                      </p>
                    </button>
                  ))
                )}
              </div>

              <div className="w-10 h-1 rounded-full bg-[#D4A44A]/45 mx-auto shrink-0" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBILE COMMENTARIES SHEET (WITH FULLSCREEN EXPAND OPTION) */}
      <AnimatePresence>
        {mobileCommentsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setIsCommentsFullscreen(false);
              setMobileCommentsOpen(false);
            }}
            className={`lg:hidden fixed inset-0 z-[325] bg-black/70 backdrop-blur-sm flex ${
              isCommentsFullscreen ? 'items-stretch p-0' : 'items-end'
            }`}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${
                isDark ? 'dark ' : ''
              }crystal-window-shell w-full flex flex-col overflow-hidden transition-[height,border-radius] duration-300 ${
                isCommentsFullscreen
                  ? 'h-[100dvh] rounded-none px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]'
                  : 'h-[82dvh] rounded-t-3xl p-4'
              } ${isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'}`}
            >
              {!isCommentsFullscreen && (
                <div className="w-10 h-1 rounded-full bg-[#D4A44A]/45 mx-auto mb-3 shrink-0" />
              )}
              <div className="flex-1 min-h-0 overflow-hidden">{renderCommentariesContent()}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

TorahDafInterface.displayName = 'TorahDafInterface';
