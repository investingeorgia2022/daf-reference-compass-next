// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookMarked,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Languages,
  Loader2,
  Maximize2,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AramaicTermCard, DafPageData, SageEraGroup, ScholarNote, UILang } from '../types/talmud';
import { ARAMAIC_KEY_TERMS, TALMUD_SAGES, normalizeHebrewWord } from '../data/lexicon';
import { INITIAL_FLASHCARDS, TalmudFlashcard } from '../data/worldClassFeaturesData';
import { ReadingLineGuide } from './ReadingLineGuide';
import { WindowsWindowControls } from './WindowsWindowControls';
import { localizeRefDisplay } from '../utils/sefariaGeorgianCatalog';
import { getBackendUrl, translateTextToLangLive } from '../utils/georgianTranslator';
import { FlashcardsSpacedRepetitionPanel } from './WorldClassModulesPart2';

export type PanelTab = 'notes' | 'lexicon' | 'sages' | 'flashcards-srs';
type LexiconCategoryFilter = 'all' | AramaicTermCard['category'];
type SageEraFilter = 'all' | SageEraGroup;

interface LiveLexiconEntry {
  headword: string;
  parentLexicon: string;
  languageCode: string;
  definitions: string[];
}

export interface StudyToolMeta {
  id: PanelTab;
  icon: React.ComponentType<{ className?: string }>;
  label: { ka: string; he: string; en: string };
  shortLabel: { ka: string; he: string; en: string };
  description: { ka: string; he: string; en: string };
}

export const STUDY_CENTER_TOOL_IDS: PanelTab[] = [
  'notes',
  'lexicon',
  'sages',
  'flashcards-srs',
];

export const STUDY_CENTER_TOOLS: Record<PanelTab, StudyToolMeta> = {
  notes: {
    id: 'notes',
    icon: StickyNote,
    label: {
      ka: 'პირადი შენიშვნები',
      he: 'הערות אישיות',
      en: 'Personal Notes',
    },
    shortLabel: {
      ka: 'შენიშვნები',
      he: 'הערות',
      en: 'Notes',
    },
    description: {
      ka: 'ამ დაფსა და სხვა გვერდებზე შენახული თქვენი ჩანაწერები',
      he: 'הערות וביאורים ששמרת על הדף ובשאר הש״ס',
      en: 'Your saved notes for this daf and across the Shas',
    },
  },
  lexicon: {
    id: 'lexicon',
    icon: BookMarked,
    label: {
      ka: 'არამეული ლექსიკონი',
      he: 'מילון ארמי',
      en: 'Aramaic Lexicon',
    },
    shortLabel: {
      ka: 'ლექსიკონი',
      he: 'מילון',
      en: 'Lexicon',
    },
    description: {
      ka: 'ბაბილონური თალმუდის არამეული ტერმინები და ცოცხალი ძიება სეფარიას ლექსიკონში',
      he: 'מונחי יסוד בארמית תלמודית וחיפוש חי במילון ג׳סטרו / ספאריה',
      en: 'Babylonian Talmudic Aramaic terms with live Jastrow / Sefaria lookup',
    },
  },
  sages: {
    id: 'sages',
    icon: Users,
    label: {
      ka: 'ბრძენნი',
      he: 'חכמי הש״ס',
      en: 'Sages',
    },
    shortLabel: {
      ka: 'ბრძენნი',
      he: 'חכמים',
      en: 'Sages',
    },
    description: {
      ka: 'ზუგოთი, თანაიმი, ამორაიმი, გეონიმი, რიშონიმი და ახარონიმი — სრული ბიოგრაფიები',
      he: 'זוגות, תנאים, אמוראים, גאונים, ראשונים ואחרונים — תולדות ותקופות',
      en: 'Zugot, Tannaim, Amoraim, Geonim, Rishonim & Acharonim — full biographies',
    },
  },
  'flashcards-srs': {
    id: 'flashcards-srs',
    icon: Brain,
    label: {
      ka: 'ფლეშ-ბარათები',
      he: 'כרטיסיות זיכרון',
      en: 'Flashcards',
    },
    shortLabel: {
      ka: 'ბარათები',
      he: 'כרטיסיות',
      en: 'Cards',
    },
    description: {
      ka: 'არამეული ტერმინებისა და აბრევიატურების განმეორებითი სწავლა',
      he: 'חזרה מדורגת על מונחי ארמית וראשי תיבות',
      en: 'Spaced repetition for Aramaic terms and abbreviations',
    },
  },
};

const LEXICON_CATEGORY_ORDER: LexiconCategoryFilter[] = [
  'all',
  'question',
  'proof',
  'structure',
  'resolution',
  'source',
  'halacha',
  'abbreviation',
  'measure',
];

const LEXICON_CATEGORY_LABELS: Record<
  LexiconCategoryFilter,
  { ka: string; he: string; en: string }
> = {
  all: { ka: 'ყველა', he: 'הכל', en: 'All' },
  question: { ka: 'კითხვა', he: 'שאלה', en: 'Question' },
  proof: { ka: 'მტკიცებულება', he: 'ראיה', en: 'Proof' },
  structure: { ka: 'სტრუქტურა', he: 'מבנה', en: 'Structure' },
  resolution: { ka: 'გადაწყვეტა', he: 'תירוץ ופסק', en: 'Resolution' },
  source: { ka: 'წყარო', he: 'מקור', en: 'Source' },
  halacha: { ka: 'ჰალახა', he: 'הלכה', en: 'Halacha' },
  abbreviation: { ka: 'აბრევიატურა', he: 'ראשי תיבות', en: 'Abbreviation' },
  measure: { ka: 'საზომები', he: 'מידות', en: 'Measures' },
};

const SAGE_ERA_ORDER: SageEraFilter[] = [
  'all',
  'zugot',
  'tannaim',
  'amoraim',
  'geonim',
  'rishonim',
  'acharonim',
];

const SAGE_ERA_LABELS: Record<SageEraFilter, { ka: string; he: string; en: string }> = {
  all: { ka: 'ყველა', he: 'הכל', en: 'All' },
  zugot: { ka: 'ზუგოთი', he: 'זוגות', en: 'Zugot' },
  tannaim: { ka: 'თანაიმი', he: 'תנאים', en: 'Tannaim' },
  amoraim: { ka: 'ამორაიმი', he: 'אמוראים', en: 'Amoraim' },
  geonim: { ka: 'გეონიმი', he: 'גאונים', en: 'Geonim' },
  rishonim: { ka: 'რიშონიმი', he: 'ראשונים', en: 'Rishonim' },
  acharonim: { ka: 'ახარონიმი', he: 'אחרונים', en: 'Acharonim' },
};

function getLocaleKey(uiLang: UILang): 'ka' | 'he' | 'en' {
  if (uiLang === 'he') return 'he';
  if (uiLang === 'en') return 'en';
  return 'ka';
}

const STUDY_PANEL_COPY = {
  ka: {
    title: 'სასწავლო',
    markCompleted: 'შესწავლილად მონიშვნა',
    completed: 'შესწავლილია',
    show: 'ჩვენება',
    hide: 'დამალვა',
    fullscreen: 'სრული ეკრანი',
    restore: 'დაბრუნება',
    close: 'დახურვა',
    fullscreenSuffix: 'სრული ეკრანი',
    toolsLabel: 'სასწავლო ინსტრუმენტები',
    openFullscreen: 'მთელ ეკრანზე გახსნა',
    clearFilter: 'ძიების გასუფთავება',
    lexiconPlaceholder: 'მოძებნეთ არამეული ან ქართული ტერმინი...',
    lexiconEmpty: 'ადგილობრივ ბაზაში შესაბამისი ტერმინი ვერ მოიძებნა.',
    lexiconCount: (count: number) => `${count} ტერმინი`,
    lexiconCategoriesLabel: 'კატეგორიები',
    liveSearchBtn: 'სეფარია / Jastrow-ში ძიება',
    liveSearchHint: 'შეიყვანეთ ებრაული ან არამეული სიტყვა სრული ლექსიკონისთვის',
    liveSearching: 'იძებნება სეფარიას ლექსიკონში...',
    liveHeading: 'სეფარია / Jastrow — ცოცხალი შედეგები',
    liveEmpty: 'სეფარიას ლექსიკონში ამ სიტყვაზე ჩანაწერი ვერ მოიძებნა.',
    liveError: 'სეფარიას ლექსიკონთან დაკავშირება ვერ მოხერხდა.',
    retry: 'ხელახლა ცდა',
    translateKa: 'ქართულად თარგმნა',
    translating: 'ითარგმნება...',
    hideTranslation: 'თარგმანის დამალვა',
    showTranslation: 'თარგმანის ჩვენება',
    translationLabel: 'ქართული თარგმანი',
    translationError: 'თარგმნა ვერ მოხერხდა.',
    sagesFilterPlaceholder: 'მოძებნეთ ბრძენი სახელით, აკადემიით ან ეპოქით...',
    sagesEmpty: 'შესაბამისი ბრძენი ვერ მოიძებნა.',
    sagesCount: (count: number) => `${count} ბრძენი`,
    sagesErasLabel: 'ბრძენთა ეპოქები',
    keyTeachings: 'მთავარი სწავლება:',
    notesThisDaf: 'ამ დაფზე',
    notesAll: 'ყველა',
    notePlaceholder: (name: string, daf: string) =>
      `დაწერეთ კომენტარი ან შენიშვნა (${name} ${daf})...`,
    addNote: 'კომენტარის დამატება',
    notesEmptyDaf:
      'ამ დაფზე პირადი შენიშვნები ჯერ არ არის. გადართეთ „ყველა“-ზე ან დაამატეთ ახალი ჩანაწერი ზემოთ.',
    notesEmptyAll:
      'ჯერ არ დაგიმატებიათ პირადი კომენტარი. გამოიყენეთ ზემოთ არსებული ველი პირველი შენიშვნის ჩასაწერად.',
    wholeDaf: 'მთლიანი დაფი (כל הדף)',
    edited: '(რედაქტირებულია)',
    edit: 'რედაქტირება',
    deleteNote: 'კომენტარის წაშლა',
    cancel: 'გაუქმება',
    save: 'შენახვა',
    noteFullscreenTitle: (createdAt: string) => `პირადი კომენტარი (${createdAt})`,
    userSavedTerm: 'მომხმარებლის მიერ შენახული ტერმინი',
    readingGuideLabel: 'მთელ ეკრანზე სასწავლო ტექსტი',
  },
  he: {
    title: 'לימוד',
    markCompleted: 'סמן כנלמד',
    completed: 'נלמד',
    show: 'הצגה',
    hide: 'הסתרה',
    fullscreen: 'מסך מלא',
    restore: 'חזרה',
    close: 'סגירה',
    fullscreenSuffix: 'מסך מלא',
    toolsLabel: 'כלי לימוד',
    openFullscreen: 'פתיחה במסך מלא',
    clearFilter: 'ניקוי חיפוש',
    lexiconPlaceholder: 'סינון מונח בארמית או עברית...',
    lexiconEmpty: 'לא נמצא מונח מתאים במאגר המקומי.',
    lexiconCount: (count: number) => `${count} מונחים`,
    lexiconCategoriesLabel: 'קטגוריות',
    liveSearchBtn: 'חיפוש חי בג׳סטרו / ספאריה',
    liveSearchHint: 'הקלידו מילה בארמית או עברית לחיפוש במילון המלא',
    liveSearching: 'מחפש במילון ספאריה...',
    liveHeading: 'ג׳סטרו / ספאריה — תוצאות חיות',
    liveEmpty: 'לא נמצאו ערכים למילה זו במילון ספאריה.',
    liveError: 'לא ניתן להתחבר למילון ספאריה.',
    retry: 'נסה שוב',
    translateKa: 'תרגם לעברית',
    translating: 'מתרגם...',
    hideTranslation: 'הסתר תרגום',
    showTranslation: 'הצג תרגום',
    translationLabel: 'תרגום',
    translationError: 'התרגום נכשל.',
    sagesFilterPlaceholder: 'חיפוש חכם לפי שם, ישיבה או תקופה...',
    sagesEmpty: 'לא נמצא חכם מתאים.',
    sagesCount: (count: number) => `${count} חכמים`,
    sagesErasLabel: 'תקופות חכמים',
    keyTeachings: 'לימוד מרכזי:',
    notesThisDaf: 'בדף זה',
    notesAll: 'הכל',
    notePlaceholder: (name: string, daf: string) =>
      `כתבו הערה או ביאור (${name} ${daf})...`,
    addNote: 'הוספת הערה',
    notesEmptyDaf:
      'אין עדיין הערות אישיות בדף זה. עברו אל "הכל" או הוסיפו הערה חדשה למעלה.',
    notesEmptyAll:
      'עדיין לא נוספו הערות אישיות. השתמשו בשדה למעלה כדי לכתוב את ההערה הראשונה.',
    wholeDaf: 'כל הדף',
    edited: '(נערך)',
    edit: 'עריכה',
    deleteNote: 'מחיקת הערה',
    cancel: 'ביטול',
    save: 'שמירה',
    noteFullscreenTitle: (createdAt: string) => `הערה אישית (${createdAt})`,
    userSavedTerm: 'מונח שנשמר על ידי המשתמש',
    readingGuideLabel: 'טקסט לימוד במסך מלא',
  },
  en: {
    title: 'Study',
    markCompleted: 'Mark studied',
    completed: 'Studied',
    show: 'Show',
    hide: 'Hide',
    fullscreen: 'Fullscreen',
    restore: 'Restore',
    close: 'Close',
    fullscreenSuffix: 'Fullscreen',
    toolsLabel: 'Study tools',
    openFullscreen: 'Open fullscreen',
    clearFilter: 'Clear search',
    lexiconPlaceholder: 'Filter Aramaic or English term...',
    lexiconEmpty: 'No matching term found in offline lexicon.',
    lexiconCount: (count: number) => `${count} terms`,
    lexiconCategoriesLabel: 'Categories',
    liveSearchBtn: 'Search Sefaria / Jastrow',
    liveSearchHint: 'Type a Hebrew or Aramaic word to search the live dictionary',
    liveSearching: 'Searching Sefaria dictionary...',
    liveHeading: 'Sefaria / Jastrow — Live results',
    liveEmpty: 'No dictionary entries found on Sefaria for this word.',
    liveError: 'Could not reach the Sefaria dictionary.',
    retry: 'Retry',
    translateKa: 'Translate',
    translating: 'Translating...',
    hideTranslation: 'Hide translation',
    showTranslation: 'Show translation',
    translationLabel: 'Translation',
    translationError: 'Translation failed.',
    sagesFilterPlaceholder: 'Search sage by name, academy, or era...',
    sagesEmpty: 'No matching sage found.',
    sagesCount: (count: number) => `${count} sages`,
    sagesErasLabel: 'Sage eras',
    keyTeachings: 'Key teaching:',
    notesThisDaf: 'This daf',
    notesAll: 'All',
    notePlaceholder: (name: string, daf: string) =>
      `Write a personal note (${name} ${daf})...`,
    addNote: 'Add note',
    notesEmptyDaf:
      'No personal notes on this daf yet. Switch to "All" or add a new note above.',
    notesEmptyAll:
      'No personal notes yet. Use the field above to write your first note.',
    wholeDaf: 'Whole daf (כל הדף)',
    edited: '(edited)',
    edit: 'Edit',
    deleteNote: 'Delete note',
    cancel: 'Cancel',
    save: 'Save',
    noteFullscreenTitle: (createdAt: string) => `Personal note (${createdAt})`,
    userSavedTerm: 'Saved by user',
    readingGuideLabel: 'Fullscreen study text',
  },
} as const;

const liveTranslationCache = new Map<string, string>();

const LiveDefinitionTranslator: React.FC<{
  text: string;
  locale: 'ka' | 'he' | 'en';
  isDark: boolean;
}> = ({ text, locale, isDark }) => {
  const copy = STUDY_PANEL_COPY[locale];
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [translated, setTranslated] = useState('');
  const [open, setOpen] = useState(false);

  const runTranslate = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const cacheKey = `${locale}:${trimmed.slice(0, 400)}`;
    const cached = liveTranslationCache.get(cacheKey);
    if (cached) {
      setTranslated(cached);
      setStatus('ready');
      setOpen(true);
      return;
    }

    setStatus('loading');
    setOpen(true);
    try {
      const hasHebrew = /[\u0590-\u05FF]/.test(trimmed);
      const hasLatinWords = /[A-Za-z]{4,}/.test(trimmed);
      const sourceLang: 'en' | 'iw' = hasHebrew && !hasLatinWords ? 'iw' : 'en';
      const result = await translateTextToLangLive(trimmed, locale, sourceLang);
      const cleaned = (result || '').trim();
      if (!cleaned) {
        throw new Error('empty_translation');
      }
      liveTranslationCache.set(cacheKey, cleaned);
      setTranslated(cleaned);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  if (locale === 'en' && /[A-Za-z]{4,}/.test(text)) {
    return null;
  }

  return (
    <div className="space-y-1.5 pt-1">
      <button
        type="button"
        onClick={() => {
          if (status === 'ready') {
            setOpen((v) => !v);
            return;
          }
          void runTranslate();
        }}
        disabled={status === 'loading'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
          isDark
            ? 'border-amber-400/30 bg-amber-300/[0.08] text-amber-200 hover:bg-amber-300/[0.16]'
            : 'border-[#B68834]/35 bg-[#C89B43]/10 text-[#6F4810] hover:bg-[#C89B43]/20'
        }`}
      >
        {status === 'loading' ? (
          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
        ) : (
          <Languages className="w-3 h-3" aria-hidden="true" />
        )}
        <span>
          {status === 'loading'
            ? copy.translating
            : status === 'ready' && open
              ? copy.hideTranslation
              : status === 'ready'
                ? copy.showTranslation
                : copy.translateKa}
        </span>
      </button>

      {open && status === 'ready' && translated && (
        <div
          dir={locale === 'he' ? 'rtl' : 'ltr'}
          className={`rounded-xl px-2.5 py-2 text-xs leading-relaxed border ${
            isDark
              ? 'border-amber-400/20 bg-black/30 text-[#F3EFE6]'
              : 'border-[#B68834]/25 bg-white/75 text-[#1A1C22]'
          }`}
        >
          <span
            className={`block text-[10px] font-bold mb-0.5 ${
              isDark ? 'text-amber-300/80' : 'text-[#8A5A16]'
            }`}
          >
            {copy.translationLabel}
          </span>
          <p className="whitespace-pre-wrap">{translated}</p>
        </div>
      )}

      {open && status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-[11px] text-rose-400"
        >
          <span>{copy.translationError}</span>
          <button
            type="button"
            onClick={() => void runTranslate()}
            className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>{copy.retry}</span>
          </button>
        </div>
      )}
    </div>
  );
};

interface SmartStudyPanelsProps {
  dafData: DafPageData;
  tractateNameHe: string;
  tractateNameKa: string;
  isDark: boolean;
  uiLang: UILang;
  notes: ScholarNote[];
  onAddDafNote?: (sectionLabel: string, noteText: string) => void;
  onUpdateNote?: (id: string, noteText: string, sectionLabel?: string) => void;
  onDeleteNote: (id: string) => void;
  onHighlightSentence: (sentenceId: string | null) => void;
  completedDapim: string[];
  onToggleDafComplete: (dafKey: string) => void;
  onNavigateToDaf?: (tractateId: string, dafId: string) => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  initialTab?: PanelTab;
  inMobileSheet?: boolean;
  onRequestCloseSheet?: () => void;
}

function normalizeInitialTab(tab?: PanelTab): PanelTab {
  if (tab && tab in STUDY_CENTER_TOOLS) {
    return tab;
  }
  return 'notes';
}

export const SmartStudyPanels: React.FC<SmartStudyPanelsProps> = ({
  dafData,
  tractateNameHe,
  tractateNameKa,
  isDark,
  uiLang,
  notes,
  onAddDafNote,
  onUpdateNote,
  onDeleteNote,
  onHighlightSentence,
  completedDapim,
  onToggleDafComplete,
  onNavigateToDaf,
  isCollapsed = false,
  onToggleCollapse,
  initialTab = 'notes',
  inMobileSheet = false,
  onRequestCloseSheet,
}) => {
  const locale = getLocaleKey(uiLang);
  const copy = STUDY_PANEL_COPY[locale];
  const prefersReducedMotion = useReducedMotion();
  const isRtl = locale === 'he';

  const [activeTab, setActiveTab] = useState<PanelTab>(() => normalizeInitialTab(initialTab));
  const [isStudyCenterMaximized, setIsStudyCenterMaximized] = useState<boolean>(false);
  const [isActiveTabMinimized, setIsActiveTabMinimized] = useState<boolean>(false);
  const [isActiveTabMaximized, setIsActiveTabMaximized] = useState<boolean>(false);
  const [termFilter, setTermFilter] = useState('');
  const [lexiconCategory, setLexiconCategory] = useState<LexiconCategoryFilter>('all');
  const [sageFilter, setSageFilter] = useState('');
  const [sageEraFilter, setSageEraFilter] = useState<SageEraFilter>('all');
  const [quickNoteText, setQuickNoteText] = useState('');
  const [editingStudyNoteId, setEditingStudyNoteId] = useState<string | null>(null);
  const [editingStudyNoteText, setEditingStudyNoteText] = useState('');
  const [studyNotesOnlyCurrentDaf, setStudyNotesOnlyCurrentDaf] = useState(true);

  // Live Sefaria / Jastrow dictionary lookup state
  const [liveStatus, setLiveStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [liveQuery, setLiveQuery] = useState('');
  const [liveEntries, setLiveEntries] = useState<LiveLexiconEntry[]>([]);
  const [liveErrorMessage, setLiveErrorMessage] = useState('');

  const [fullscreenModal, setFullscreenModal] = useState<{
    title: string;
    subtitle?: string;
    hebrewText?: string;
    georgianText: string;
  } | null>(null);

  // Close fullscreen reader modal on Escape before the parent sheet sees it.
  useEffect(() => {
    if (!fullscreenModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setFullscreenModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [fullscreenModal]);

  const selectTab = (tab: PanelTab) => {
    setActiveTab(tab);
    setIsActiveTabMinimized(false);
  };

  const runLiveLexiconSearch = useCallback(
    async (rawWord?: string) => {
      const q = (rawWord ?? termFilter).replace(/[\u0591-\u05C7]/g, '').trim();
      if (!q) return;
      setLiveQuery(q);
      setLiveStatus('loading');
      setLiveErrorMessage('');
      setLiveEntries([]);
      try {
        const endpoint = `${getBackendUrl('/api/talmud/lexicon')}?q=${encodeURIComponent(q)}`;
        const res = await fetch(endpoint, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { entries?: LiveLexiconEntry[] };
        const entries = Array.isArray(data?.entries) ? data.entries : [];
        setLiveEntries(entries);
        setLiveStatus('ready');
      } catch {
        setLiveErrorMessage(copy.liveError);
        setLiveStatus('error');
      }
    },
    [copy.liveError, termFilter]
  );

  // Clear stale live lookup results when the user empties the input.
  useEffect(() => {
    if (!termFilter.trim() && liveStatus !== 'idle') {
      setLiveStatus('idle');
      setLiveEntries([]);
      setLiveQuery('');
      setLiveErrorMessage('');
    }
  }, [termFilter, liveStatus]);

  const [flashcards, setFlashcards] = useState<TalmudFlashcard[]>(() => {
    try {
      const saved = localStorage.getItem('talmud-flashcards-srs-v1');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return INITIAL_FLASHCARDS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('talmud-flashcards-srs-v1', JSON.stringify(flashcards));
    } catch {
      // ignore
    }
  }, [flashcards]);

  const handleUpdateFlashcardBox = (cardId: string, newBox: number) => {
    setFlashcards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, boxLevel: newBox } : c))
    );
  };

  const handleAddCustomFlashcard = (
    termHe: string,
    translitKa: string,
    meaningKa: string
  ) => {
    const displayTractate = locale === 'he' ? tractateNameHe || tractateNameKa : tractateNameKa;
    const newCard: TalmudFlashcard = {
      id: `fc-user-${Date.now()}`,
      termHe,
      translitKa,
      meaningKa,
      category: 'user-saved',
      exampleHe: `${tractateNameHe} ${dafData.dafId}: ${termHe}`,
      exampleKa: `${displayTractate} ${dafData.dafId} — ${copy.userSavedTerm}`,
      boxLevel: 1,
    };
    setFlashcards((prev) => [newCard, ...prev]);
  };

  const currentDafKey = `${dafData.tractateId}:${dafData.dafId}`;
  const isDafCompleted = completedDapim.includes(currentDafKey);
  const displayTractateName =
    locale === 'he' ? tractateNameHe || tractateNameKa : tractateNameKa || tractateNameHe;

  const filteredTerms = useMemo(() => {
    const trimmed = termFilter.trim();
    const qLower = trimmed.toLowerCase();
    const qHeNorm = normalizeHebrewWord(trimmed);
    return ARAMAIC_KEY_TERMS.filter((t) => {
      if (lexiconCategory !== 'all' && t.category !== lexiconCategory) return false;
      if (!trimmed) return true;
      const termHeNorm = normalizeHebrewWord(t.termHe);
      const meaningHeNorm = normalizeHebrewWord(t.meaningHe || '');
      return (
        t.termHe.includes(trimmed) ||
        (qHeNorm.length > 0 && (termHeNorm.includes(qHeNorm) || meaningHeNorm.includes(qHeNorm))) ||
        t.translitKa.toLowerCase().includes(qLower) ||
        t.meaningKa.toLowerCase().includes(qLower) ||
        (t.usageKa || '').toLowerCase().includes(qLower) ||
        (t.meaningHe || '').includes(trimmed)
      );
    });
  }, [termFilter, lexiconCategory]);

  const filteredSages = useMemo(() => {
    const trimmed = sageFilter.trim();
    const q = trimmed.toLowerCase();
    const qHeNorm = normalizeHebrewWord(trimmed);
    return TALMUD_SAGES.filter((sage) => {
      if (sageEraFilter !== 'all' && sage.eraGroup !== sageEraFilter) return false;
      if (!trimmed) return true;
      const nameHeNorm = normalizeHebrewWord(sage.nameHe);
      return (
        sage.nameHe.includes(trimmed) ||
        (qHeNorm.length > 0 && nameHeNorm.includes(qHeNorm)) ||
        sage.nameKa.toLowerCase().includes(q) ||
        (sage.era || sage.eraKa || '').toLowerCase().includes(q) ||
        (sage.academy || sage.generationKa || '').toLowerCase().includes(q) ||
        (sage.bioKa || '').toLowerCase().includes(q) ||
        (sage.keyTeachingsKa || '').toLowerCase().includes(q)
      );
    });
  }, [sageFilter, sageEraFilter]);

  const formatNoteTractate = (note: ScholarNote) => {
    if (note.tractateId === dafData.tractateId) {
      return displayTractateName;
    }
    const readableId = note.tractateId.replace(/_/g, ' ');
    const localized = localizeRefDisplay(
      readableId,
      locale === 'he' ? 'he' : locale === 'en' ? 'en' : 'ka'
    );
    return localized || readableId;
  };

  const activeToolMeta = STUDY_CENTER_TOOLS[activeTab];
  const expandedContentVisible = inMobileSheet ? true : !isCollapsed;

  // Shared Crystal Glass design tokens matching ShasSearchModal & floating drawers
  const glassCardClass = isDark
    ? 'rounded-2xl border border-amber-400/20 bg-white/[0.04] hover:border-amber-300/35 transition-colors'
    : 'rounded-2xl border border-[#B68834]/28 bg-white/75 hover:border-[#B68834]/45 transition-colors shadow-[0_2px_10px_rgba(20,22,28,0.05)]';

  const glassInputClass = isDark
    ? 'rounded-xl border border-amber-400/28 bg-black/35 text-[#F3EFE6] placeholder:text-amber-100/40 focus:outline-none focus:border-amber-300/60 focus:ring-2 focus:ring-amber-400/20 transition-all'
    : 'rounded-xl border border-[#B68834]/35 bg-white/85 text-[#1A1C22] placeholder:text-[#4A4132]/50 focus:outline-none focus:border-[#9E6B1E]/65 focus:ring-2 focus:ring-[#C89B43]/20 transition-all';

  const glassSubtleBtnClass = isDark
    ? 'rounded-xl border border-amber-400/25 bg-white/[0.05] text-amber-200 hover:bg-amber-300/[0.12] hover:border-amber-300/40 transition-colors cursor-pointer'
    : 'rounded-xl border border-[#B68834]/30 bg-white/80 text-[#6F4810] hover:bg-white hover:border-[#9E6B1E]/50 transition-colors cursor-pointer';

  const glassPrimaryBtnClass = isDark
    ? 'rounded-xl border border-amber-300/55 bg-gradient-to-b from-amber-300/25 to-amber-500/20 text-amber-100 hover:from-amber-300/35 hover:to-amber-500/30 shadow-[inset_0_1px_0_rgba(255,244,214,0.3)] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed'
    : 'rounded-xl border border-[#9E6B1E]/60 bg-gradient-to-b from-[#DFB664] to-[#C28D30] text-[#1A140B] hover:brightness-105 shadow-[0_3px_10px_rgba(148,100,22,0.22),inset_0_1px_0_rgba(255,250,234,0.7)] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

  const wrapperClass = inMobileSheet
    ? `flex flex-col h-full min-h-0 overflow-hidden ${isDark ? 'text-[#F3EFE6]' : 'text-[#1A1C22]'}`
    : isStudyCenterMaximized
      ? 'crystal-window-shell fixed inset-2 sm:inset-4 z-[320] flex flex-col rounded-3xl overflow-hidden'
      : 'crystal-window-shell rounded-2xl overflow-hidden';

  const fullscreenPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {fullscreenModal && (
              <motion.div
                key="smart-panel-fullscreen-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0.01 : 0.28, ease: 'easeOut' }}
                onClick={() => setFullscreenModal(null)}
                className={`${
                  isDark ? 'dark ' : ''
                }fixed inset-0 z-[440] bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-6`}
              >
                <motion.div
                  key="smart-panel-fullscreen-card"
                  role="dialog"
                  aria-modal="true"
                  aria-label={fullscreenModal.title}
                  data-study-fullscreen-modal="true"
                  data-crystal-dark={isDark ? 'true' : 'false'}
                  initial={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }
                  }
                  animate={
                    prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }
                  }
                  exit={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.34,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="crystal-window-shell relative w-full max-w-3xl max-h-[90dvh] rounded-[26px] flex flex-col overflow-hidden"
                >
                  <div className="crystal-window-header shrink-0 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="icon-orb icon-orb-lg shrink-0" aria-hidden="true">
                        <BookOpen className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <h3
                          className={`text-base sm:text-xl font-black truncate ${
                            isDark ? 'text-amber-200' : 'text-[#5A3A0E]'
                          }`}
                        >
                          {fullscreenModal.title}
                        </h3>
                        {fullscreenModal.subtitle && (
                          <p className="text-xs opacity-75 mt-0.5 truncate">
                            {fullscreenModal.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFullscreenModal(null)}
                      aria-label={copy.close}
                      className="crystal-orb crystal-orb-compact h-9 w-9 shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="crystal-thin-scrollbar relative flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
                    <ReadingLineGuide
                      initialY={78}
                      isDarkField={isDark}
                      fieldLabel={copy.readingGuideLabel}
                    />
                    {fullscreenModal.hebrewText && (
                      <div
                        dir="rtl"
                        lang="he"
                        className={`p-4 sm:p-5 rounded-2xl border font-serif text-xl sm:text-2xl font-bold leading-relaxed text-right ${
                          isDark
                            ? 'border-amber-400/25 bg-black/35 text-amber-100'
                            : 'border-[#B68834]/35 bg-white/80 text-[#2A1D0A]'
                        }`}
                      >
                        {fullscreenModal.hebrewText}
                      </div>
                    )}
                    <div className="text-sm sm:text-lg leading-relaxed whitespace-pre-line font-medium">
                      {fullscreenModal.georgianText}
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div
      data-study-center="true"
      data-study-center-glass="true"
      data-crystal-dark={isDark ? 'true' : 'false'}
      dir={isRtl ? 'rtl' : 'ltr'}
      className={wrapperClass}
    >
      <header
        className={`crystal-window-header shrink-0 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
          inMobileSheet ? 'pt-1' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="icon-orb icon-orb-lg shrink-0" aria-hidden="true">
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
          </span>
          <h2 className="text-sm sm:text-base font-black tracking-tight">{copy.title}</h2>
          <span
            className={`text-[11px] sm:text-xs font-medium truncate ${
              isDark ? 'text-amber-100/65' : 'text-[#524634]/75'
            }`}
          >
            {displayTractateName} {dafData.dafId}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleDafComplete(currentDafKey)}
            aria-pressed={isDafCompleted}
            className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full text-[11px] sm:text-xs font-bold border transition-all cursor-pointer ${
              isDafCompleted
                ? isDark
                  ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200'
                  : 'border-emerald-600/45 bg-emerald-500/15 text-emerald-900'
                : isDark
                  ? 'border-amber-400/30 bg-white/[0.05] text-amber-200 hover:bg-amber-300/[0.12]'
                  : 'border-[#B68834]/35 bg-white/75 text-[#6F4810] hover:bg-white'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isDafCompleted ? copy.completed : copy.markCompleted}</span>
          </button>

          {inMobileSheet ? (
            <button
              type="button"
              onClick={onRequestCloseSheet}
              title={copy.close}
              aria-label={copy.close}
              className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleCollapse}
                aria-expanded={!isCollapsed}
                title={isCollapsed ? copy.show : copy.hide}
                aria-label={isCollapsed ? copy.show : copy.hide}
                className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
              >
                {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  if (isCollapsed) onToggleCollapse?.();
                  setIsStudyCenterMaximized((v) => !v);
                }}
                title={isStudyCenterMaximized ? copy.restore : copy.fullscreen}
                aria-label={isStudyCenterMaximized ? copy.restore : copy.fullscreen}
                className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
              >
                {isStudyCenterMaximized ? <X className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </Button>
            </>
          )}
        </div>
      </header>

      <AnimatePresence initial={false}>
        {expandedContentVisible && (
          <motion.div
            key="smart-study-panels-collapsible-body"
            initial={inMobileSheet || prefersReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={inMobileSheet ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
            exit={inMobileSheet || prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.34, ease: [0.22, 1, 0.36, 1] }}
            className={
              inMobileSheet || isStudyCenterMaximized
                ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
                : 'overflow-hidden'
            }
          >
            {/* Crystal Glass Recessed 4-Tab Bar with Smooth layoutId Highlight */}
            <div
              className={`shrink-0 px-3 sm:px-4 pt-2.5 pb-2 border-b space-y-1.5 ${
                isDark
                  ? 'border-amber-400/18 bg-black/25'
                  : 'border-[#B68834]/22 bg-[#EAE2D2]/55'
              }`}
            >
              <div
                role="tablist"
                aria-label={copy.toolsLabel}
                className="crystal-window-trough grid grid-cols-4 gap-1 p-1 rounded-2xl"
              >
                {STUDY_CENTER_TOOL_IDS.map((toolId) => {
                  const meta = STUDY_CENTER_TOOLS[toolId];
                  const Icon = meta.icon;
                  const isActive = activeTab === toolId;
                  const labelText =
                    toolId === 'notes'
                      ? `${meta.shortLabel[locale]} (${notes.length})`
                      : meta.shortLabel[locale];
                  return (
                    <button
                      key={toolId}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={
                        toolId === 'notes'
                          ? `${meta.label[locale]} (${notes.length})`
                          : meta.label[locale]
                      }
                      data-study-tool={toolId}
                      onClick={() => selectTab(toolId)}
                      className={`relative min-h-[38px] flex flex-col sm:flex-row items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] sm:text-xs font-extrabold transition-colors cursor-pointer leading-tight ${
                        isActive
                          ? isDark
                            ? 'text-[#18130B]'
                            : 'text-[#1A140B]'
                          : isDark
                            ? 'text-amber-100/75 hover:text-amber-100'
                            : 'text-[#3D3324]/80 hover:text-[#1A1C22]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="study-panel-active-tab"
                          aria-hidden="true"
                          transition={
                            prefersReducedMotion
                              ? { duration: 0.01 }
                              : { type: 'spring', stiffness: 400, damping: 32 }
                          }
                          className={`absolute inset-0 rounded-xl border ${
                            isDark
                              ? 'bg-gradient-to-b from-[#DFBD72] to-[#C28E30] border-amber-200/75 shadow-[0_3px_12px_rgba(212,164,74,0.34),inset_0_1px_0_rgba(255,250,235,0.65)]'
                              : 'bg-gradient-to-b from-[#E7C67A] to-[#C9963A] border-[#9E6B1E]/65 shadow-[0_3px_10px_rgba(148,100,22,0.22),inset_0_1px_0_rgba(255,252,240,0.85)]'
                          }`}
                        />
                      )}
                      <span
                        className="icon-orb icon-orb-sm relative z-10 shrink-0"
                        data-active={isActive ? 'true' : 'false'}
                        aria-hidden="true"
                      >
                        <Icon className="w-3 h-3 shrink-0" />
                      </span>
                      <span className="relative z-10 truncate max-w-full">{labelText}</span>
                    </button>
                  );
                })}
              </div>

              <p
                className={`text-[11px] leading-snug px-1 ${
                  isDark ? 'text-amber-100/65' : 'text-[#4F4332]/75'
                }`}
              >
                {activeToolMeta.description[locale]}
              </p>
            </div>

            {/* Active Tool Content with Sleek Crystal Scrollbar & Smooth Crossfade */}
            <div
              className={
                isActiveTabMinimized
                  ? 'hidden'
                  : isActiveTabMaximized
                    ? 'crystal-window-shell crystal-thin-scrollbar fixed inset-2 sm:inset-4 z-[370] overflow-y-auto rounded-3xl p-4 sm:p-6 space-y-3'
                    : inMobileSheet || isStudyCenterMaximized
                      ? 'crystal-thin-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y relative p-3 sm:p-4 space-y-3 pb-6'
                      : 'study-tool-content relative p-3 sm:p-4 space-y-3'
              }
            >
              {isActiveTabMaximized && (
                <div className="crystal-window-header sticky top-0 z-30 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 py-3 mb-3 flex items-center justify-between">
                  <span className="text-xs font-black">
                    {copy.fullscreenSuffix} • {displayTractateName} {dafData.dafId} •{' '}
                    {activeToolMeta.label[locale]}
                  </span>
                  <WindowsWindowControls
                    isMinimized={false}
                    onToggleMinimize={() => {
                      setIsActiveTabMaximized(false);
                      setIsActiveTabMinimized(true);
                    }}
                    isMaximized={true}
                    onToggleMaximize={() => setIsActiveTabMaximized(false)}
                    onClose={() => setIsActiveTabMaximized(false)}
                    isDark={isDark}
                    size="sm"
                  />
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeTab}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.22,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  {activeTab === 'notes' &&
                    (() => {
                      const currentDafNotes = notes.filter(
                        (n) => n.tractateId === dafData.tractateId && n.dafId === dafData.dafId
                      );
                      const displayedNotes = studyNotesOnlyCurrentDaf ? currentDafNotes : notes;
                      return (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                              className={`inline-flex rounded-xl border p-0.5 gap-0.5 ${
                                isDark
                                  ? 'border-amber-400/25 bg-black/30'
                                  : 'border-[#B68834]/30 bg-white/60'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setStudyNotesOnlyCurrentDaf(true)}
                                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                                  studyNotesOnlyCurrentDaf
                                    ? isDark
                                      ? 'bg-amber-300/25 text-amber-100'
                                      : 'bg-[#C9963A] text-[#1A140B]'
                                    : isDark
                                      ? 'text-amber-100/70 hover:bg-white/5'
                                      : 'text-[#3D3324] hover:bg-black/5'
                                }`}
                              >
                                {copy.notesThisDaf} ({currentDafNotes.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setStudyNotesOnlyCurrentDaf(false)}
                                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                                  !studyNotesOnlyCurrentDaf
                                    ? isDark
                                      ? 'bg-amber-300/25 text-amber-100'
                                      : 'bg-[#C9963A] text-[#1A140B]'
                                    : isDark
                                      ? 'text-amber-100/70 hover:bg-white/5'
                                      : 'text-[#3D3324] hover:bg-black/5'
                                }`}
                              >
                                {copy.notesAll} ({notes.length})
                              </button>
                            </div>
                          </div>

                          {onAddDafNote && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const trimmed = quickNoteText.trim();
                                if (!trimmed) return;
                                onAddDafNote(copy.wholeDaf, trimmed);
                                setQuickNoteText('');
                              }}
                              className="space-y-2"
                            >
                              <textarea
                                rows={2}
                                dir="auto"
                                data-crystal-input="true"
                                value={quickNoteText}
                                onChange={(e) => setQuickNoteText(e.target.value)}
                                placeholder={copy.notePlaceholder(displayTractateName, dafData.dafId)}
                                className={`w-full p-3 text-base sm:text-sm leading-relaxed resize-y ${glassInputClass}`}
                              />
                              <div className="flex justify-end">
                                <button
                                  type="submit"
                                  disabled={!quickNoteText.trim()}
                                  className={`min-h-[38px] px-4 text-xs font-bold ${glassPrimaryBtnClass}`}
                                >
                                  {copy.addNote}
                                </button>
                              </div>
                            </form>
                          )}

                          {displayedNotes.length === 0 ? (
                            <div
                              className={`text-xs sm:text-sm text-center py-6 px-3 opacity-80 leading-relaxed ${glassCardClass}`}
                            >
                              {studyNotesOnlyCurrentDaf && notes.length > 0
                                ? copy.notesEmptyDaf
                                : copy.notesEmptyAll}
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {displayedNotes.map((n) => {
                                const isEditing = editingStudyNoteId === n.id;
                                return (
                                  <div key={n.id} className={`p-3.5 space-y-2 ${glassCardClass}`}>
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (n.sentenceId) {
                                            onRequestCloseSheet?.();
                                            onHighlightSentence(n.sentenceId);
                                          }
                                        }}
                                        className="text-left min-w-0 flex-1 cursor-pointer"
                                      >
                                        <div
                                          dir="auto"
                                          className={`font-bold text-xs sm:text-sm break-words ${
                                            isDark ? 'text-amber-200' : 'text-[#5A3A0E]'
                                          }`}
                                        >
                                          {n.word}
                                        </div>
                                        <div className="text-[11px] opacity-65 mt-0.5">
                                          {formatNoteTractate(n)} {n.dafId} · {n.createdAt}
                                          {n.updatedAt ? ` ${copy.edited}` : ''}
                                        </div>
                                      </button>
                                      <div className="flex items-center gap-1 shrink-0">
                                        {onUpdateNote && !isEditing && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingStudyNoteId(n.id);
                                              setEditingStudyNoteText(n.noteText);
                                            }}
                                            className={`min-h-[34px] px-2.5 text-xs font-semibold ${glassSubtleBtnClass}`}
                                          >
                                            {copy.edit}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setFullscreenModal({
                                              title: copy.noteFullscreenTitle(n.createdAt),
                                              hebrewText: n.hebrewSnippet || n.word,
                                              georgianText: n.noteText,
                                            });
                                          }}
                                          className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
                                          title={copy.openFullscreen}
                                          aria-label={copy.openFullscreen}
                                        >
                                          <Maximize2 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onDeleteNote(n.id)}
                                          className="crystal-orb crystal-orb-compact crystal-orb-rose h-8 w-8 shrink-0 cursor-pointer"
                                          title={copy.deleteNote}
                                          aria-label={copy.deleteNote}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                    {isEditing ? (
                                      <div className="space-y-2">
                                        <textarea
                                          rows={3}
                                          dir="auto"
                                          data-crystal-input="true"
                                          value={editingStudyNoteText}
                                          onChange={(e) => setEditingStudyNoteText(e.target.value)}
                                          className={`w-full p-2.5 text-base sm:text-sm leading-relaxed ${glassInputClass}`}
                                        />
                                        <div className="flex justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setEditingStudyNoteId(null)}
                                            className={`min-h-[34px] px-3 text-xs font-bold ${glassSubtleBtnClass}`}
                                          >
                                            {copy.cancel}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (editingStudyNoteText.trim()) {
                                                onUpdateNote?.(n.id, editingStudyNoteText.trim());
                                              }
                                              setEditingStudyNoteId(null);
                                            }}
                                            className={`min-h-[34px] px-3.5 text-xs font-bold ${glassPrimaryBtnClass}`}
                                          >
                                            {copy.save}
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <p
                                        dir="auto"
                                        className="text-xs sm:text-sm leading-relaxed font-medium break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
                                      >
                                        {n.noteText}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  {activeTab === 'lexicon' && (
                    <div className="space-y-3">
                      {/* Search input + live Sefaria / Jastrow trigger */}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1 min-w-0">
                          <Search
                            className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 ${
                              isRtl ? 'right-3' : 'left-3'
                            } opacity-55 pointer-events-none`}
                          />
                          <input
                            type="text"
                            data-crystal-input="true"
                            value={termFilter}
                            onChange={(e) => setTermFilter(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && termFilter.trim()) {
                                e.preventDefault();
                                void runLiveLexiconSearch(termFilter);
                              }
                            }}
                            placeholder={copy.lexiconPlaceholder}
                            className={`w-full py-2.5 text-sm sm:text-xs ${
                              isRtl ? 'pr-9 pl-9' : 'pl-9 pr-9'
                            } ${glassInputClass}`}
                          />
                          {termFilter && (
                            <button
                              type="button"
                              onClick={() => setTermFilter('')}
                              aria-label={copy.clearFilter}
                              className={`absolute top-1/2 -translate-y-1/2 ${
                                isRtl ? 'left-2' : 'right-2'
                              } p-1 rounded-full opacity-65 hover:opacity-100 cursor-pointer`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void runLiveLexiconSearch(termFilter)}
                          disabled={!termFilter.trim() || liveStatus === 'loading'}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 text-xs font-bold whitespace-nowrap shrink-0 ${glassPrimaryBtnClass}`}
                        >
                          {liveStatus === 'loading' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copy.liveSearchBtn}</span>
                        </button>
                      </div>

                      {/* Category filter chips + result count */}
                      <div className="flex items-center justify-between gap-2">
                        <div
                          role="group"
                          aria-label={copy.lexiconCategoriesLabel}
                          className="crystal-thin-scrollbar flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1"
                        >
                          {LEXICON_CATEGORY_ORDER.map((cat) => {
                            const selected = lexiconCategory === cat;
                            return (
                              <button
                                key={cat}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setLexiconCategory(cat)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                                  selected
                                    ? isDark
                                      ? 'border-amber-300/70 bg-amber-300/20 text-amber-100 shadow-[0_0_8px_rgba(212,164,74,0.2)]'
                                      : 'border-[#9E6B1E]/60 bg-[#C9963A]/20 text-[#5A3A0E]'
                                    : isDark
                                      ? 'border-amber-400/18 bg-white/[0.03] text-amber-100/70 hover:border-amber-300/35'
                                      : 'border-[#B68834]/25 bg-white/55 text-[#4A3F30] hover:bg-white/85'
                                }`}
                              >
                                {LEXICON_CATEGORY_LABELS[cat][locale]}
                              </button>
                            );
                          })}
                        </div>
                        <span
                          className={`text-[11px] font-bold whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full border ${
                            isDark
                              ? 'border-amber-400/25 bg-white/[0.04] text-amber-200/85'
                              : 'border-[#B68834]/30 bg-white/70 text-[#6F4810]'
                          }`}
                        >
                          {copy.lexiconCount(filteredTerms.length)}
                        </span>
                      </div>

                      {/* Live Sefaria / Jastrow API results */}
                      {liveStatus !== 'idle' && (
                        <section
                          aria-live="polite"
                          className={`p-3 rounded-2xl border space-y-2.5 ${
                            isDark
                              ? 'border-amber-300/35 bg-amber-300/[0.05]'
                              : 'border-[#B68834]/40 bg-[#F7EFDD]/85'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-extrabold">
                              <Globe
                                className={`w-3.5 h-3.5 ${
                                  isDark ? 'text-amber-300' : 'text-[#8A5A16]'
                                }`}
                              />
                              <span>
                                {copy.liveHeading}
                                {liveQuery ? ` · „${liveQuery}“` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setLiveStatus('idle');
                                setLiveEntries([]);
                                setLiveErrorMessage('');
                              }}
                              aria-label={copy.close}
                              className="p-1 rounded-full opacity-65 hover:opacity-100 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {liveStatus === 'loading' && (
                            <div className="flex items-center gap-2 text-xs py-2 opacity-80">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{copy.liveSearching}</span>
                            </div>
                          )}

                          {liveStatus === 'error' && (
                            <div
                              role="alert"
                              className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-400"
                            >
                              <span>{liveErrorMessage || copy.liveError}</span>
                              <button
                                type="button"
                                onClick={() => void runLiveLexiconSearch(liveQuery || termFilter)}
                                className="inline-flex items-center gap-1 font-bold underline underline-offset-2 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{copy.retry}</span>
                              </button>
                            </div>
                          )}

                          {liveStatus === 'ready' && liveEntries.length === 0 && (
                            <div className="text-xs opacity-75 py-1">{copy.liveEmpty}</div>
                          )}

                          {liveStatus === 'ready' && liveEntries.length > 0 && (
                            <div className="space-y-2">
                              {liveEntries.map((entry, idx) => (
                                <div
                                  key={`${entry.headword}-${idx}`}
                                  className={`p-3 space-y-1.5 ${glassCardClass}`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span
                                      dir="rtl"
                                      lang="he"
                                      className={`font-serif text-base font-bold ${
                                        isDark ? 'text-amber-200' : 'text-[#5A3A0E]'
                                      }`}
                                    >
                                      {entry.headword}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                        isDark
                                          ? 'border-amber-400/25 bg-black/30 text-amber-100/75'
                                          : 'border-[#B68834]/30 bg-white/80 text-[#6F4810]'
                                      }`}
                                    >
                                      {entry.parentLexicon}
                                    </span>
                                  </div>
                                  <ul className="space-y-1.5">
                                    {entry.definitions.slice(0, 3).map((def, defIdx) => (
                                      <li key={defIdx} className="text-xs leading-relaxed">
                                        <p>{def}</p>
                                        <LiveDefinitionTranslator
                                          text={def}
                                          locale={locale}
                                          isDark={isDark}
                                        />
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          )}
                        </section>
                      )}

                      {/* Offline curated Aramaic lexicon cards */}
                      {filteredTerms.length === 0 ? (
                        <div className={`text-xs text-center py-5 px-3 space-y-2 ${glassCardClass}`}>
                          <p className="opacity-80">{copy.lexiconEmpty}</p>
                          {termFilter.trim() && (
                            <p className="text-[11px] opacity-65">{copy.liveSearchHint}</p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredTerms.map((term) => (
                            <div
                              key={term.termHe}
                              className={`p-3 space-y-1.5 ${glassCardClass}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`font-bold text-xs ${
                                        isDark ? 'text-amber-200' : 'text-[#5A3A0E]'
                                      }`}
                                    >
                                      {locale === 'he' ? term.termHe : `[${term.translitKa}]`}
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                        isDark
                                          ? 'border-amber-400/20 bg-white/[0.04] text-amber-100/70'
                                          : 'border-[#B68834]/25 bg-[#F2E9D6]/75 text-[#6F4810]'
                                      }`}
                                    >
                                      {LEXICON_CATEGORY_LABELS[term.category]?.[locale] ||
                                        term.category}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    dir="rtl"
                                    lang="he"
                                    className="font-serif text-base font-bold"
                                  >
                                    {term.termHe}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFullscreenModal({
                                        title:
                                          locale === 'he'
                                            ? term.termHe
                                            : `${term.translitKa} (${term.termHe})`,
                                        subtitle:
                                          LEXICON_CATEGORY_LABELS[term.category]?.[locale] || '',
                                        hebrewText: `${term.termHe}${term.meaningHe ? ` — ${term.meaningHe}` : ''}`,
                                        georgianText: `${term.meaningKa}${term.usageKa ? `\n\n${term.usageKa}` : ''}`,
                                      })
                                    }
                                    className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
                                    title={copy.openFullscreen}
                                    aria-label={copy.openFullscreen}
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <div className="text-xs font-semibold leading-snug">
                                {locale === 'he' ? term.meaningHe || term.meaningKa : term.meaningKa}
                              </div>
                              {locale !== 'he' && term.usageKa && (
                                <div className="text-[11px] opacity-75 leading-relaxed">
                                  {term.usageKa}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'sages' && (
                    <div className="space-y-2.5">
                      <div className="relative">
                        <Search
                          className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 ${
                            isRtl ? 'right-3' : 'left-3'
                          } opacity-55 pointer-events-none`}
                        />
                        <input
                          type="text"
                          data-crystal-input="true"
                          value={sageFilter}
                          onChange={(e) => setSageFilter(e.target.value)}
                          placeholder={copy.sagesFilterPlaceholder}
                          className={`w-full py-2.5 text-sm sm:text-xs ${
                            isRtl ? 'pr-9 pl-9' : 'pl-9 pr-9'
                          } ${glassInputClass}`}
                        />
                        {sageFilter && (
                          <button
                            type="button"
                            onClick={() => setSageFilter('')}
                            aria-label={copy.clearFilter}
                            className={`absolute top-1/2 -translate-y-1/2 ${
                              isRtl ? 'left-2' : 'right-2'
                            } p-1 rounded-full opacity-65 hover:opacity-100 cursor-pointer`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Era filter pills + live count */}
                      <div className="flex items-center justify-between gap-2">
                        <div
                          role="group"
                          aria-label={copy.sagesErasLabel}
                          className="crystal-thin-scrollbar flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto pb-1"
                        >
                          {SAGE_ERA_ORDER.map((eraKey) => {
                            const selected = sageEraFilter === eraKey;
                            return (
                              <button
                                key={eraKey}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setSageEraFilter(eraKey)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                                  selected
                                    ? isDark
                                      ? 'border-amber-300/70 bg-amber-300/20 text-amber-100 shadow-[0_0_8px_rgba(212,164,74,0.2)]'
                                      : 'border-[#9E6B1E]/60 bg-[#C9963A]/20 text-[#5A3A0E]'
                                    : isDark
                                      ? 'border-amber-400/18 bg-white/[0.03] text-amber-100/70 hover:border-amber-300/35'
                                      : 'border-[#B68834]/25 bg-white/55 text-[#4A3F30] hover:bg-white/85'
                                }`}
                              >
                                {SAGE_ERA_LABELS[eraKey][locale]}
                              </button>
                            );
                          })}
                        </div>
                        <span
                          className={`text-[11px] font-bold whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full border ${
                            isDark
                              ? 'border-amber-400/25 bg-white/[0.04] text-amber-200/85'
                              : 'border-[#B68834]/30 bg-white/70 text-[#6F4810]'
                          }`}
                        >
                          {copy.sagesCount(filteredSages.length)}
                        </span>
                      </div>

                      {filteredSages.length === 0 ? (
                        <div className={`text-xs opacity-75 text-center py-5 ${glassCardClass}`}>
                          {copy.sagesEmpty}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredSages.map((sage) => (
                            <div key={sage.nameHe} className={`p-3 space-y-1.5 ${glassCardClass}`}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <div
                                      className={`font-bold text-xs ${
                                        isDark ? 'text-amber-200' : 'text-[#5A3A0E]'
                                      }`}
                                    >
                                      {locale === 'he' ? sage.nameHe : sage.nameKa}
                                    </div>
                                    {sage.eraGroup && (
                                      <span
                                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                          isDark
                                            ? 'border-amber-400/20 bg-white/[0.04] text-amber-100/70'
                                            : 'border-[#B68834]/25 bg-[#F2E9D6]/75 text-[#6F4810]'
                                        }`}
                                      >
                                        {SAGE_ERA_LABELS[sage.eraGroup][locale]}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] opacity-70 mt-0.5">
                                    {sage.era || sage.eraKa} · {sage.academy || sage.generationKa}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    dir="rtl"
                                    lang="he"
                                    className="font-serif text-base font-bold"
                                  >
                                    {sage.nameHe}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFullscreenModal({
                                        title:
                                          locale === 'he'
                                            ? sage.nameHe
                                            : `${sage.nameKa} (${sage.nameHe})`,
                                        subtitle: `${sage.era || sage.eraKa || ''} • ${sage.academy || sage.generationKa || ''}`,
                                        hebrewText: sage.nameHe,
                                        georgianText: `${sage.bioKa}${sage.keyTeachingsKa ? `\n\n${copy.keyTeachings} ${sage.keyTeachingsKa}` : ''}`,
                                      })
                                    }
                                    className="crystal-orb crystal-orb-compact h-8 w-8 shrink-0 cursor-pointer"
                                    title={copy.openFullscreen}
                                    aria-label={copy.openFullscreen}
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <p className="text-xs leading-relaxed opacity-90">{sage.bioKa}</p>
                              {sage.keyTeachingsKa && (
                                <p
                                  className={`text-[11px] leading-snug pt-0.5 ${
                                    isDark ? 'text-amber-200/80' : 'text-[#6F4810]'
                                  }`}
                                >
                                  <span className="font-bold">{copy.keyTeachings}</span>{' '}
                                  {sage.keyTeachingsKa}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'flashcards-srs' && (
                    <FlashcardsSpacedRepetitionPanel
                      dafData={dafData}
                      tractateNameHe={tractateNameHe}
                      tractateNameKa={tractateNameKa}
                      isDark={isDark}
                      notes={notes}
                      completedDapim={completedDapim}
                      onToggleDafComplete={onToggleDafComplete}
                      onNavigateToDaf={(trId, dId) => {
                        onRequestCloseSheet?.();
                        onNavigateToDaf?.(trId, dId);
                      }}
                      flashcards={flashcards}
                      onUpdateFlashcardBox={handleUpdateFlashcardBox}
                      onAddCustomFlashcard={handleAddCustomFlashcard}
                      onOpenFullscreen={setFullscreenModal}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {fullscreenPortal}
    </div>
  );
};
