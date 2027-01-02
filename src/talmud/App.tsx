// @ts-nocheck
import { installGeminiFetchHeaders } from './utils/geminiSettings';
installGeminiFetchHeaders();
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
const SmartKacunaGeniePrototype = React.lazy(() =>
  import('./components/SmartKacunaGeniePrototype').then((module) => ({
    default: module.SmartKacunaGeniePrototype,
  }))
);
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { loadAppSettings, readPreference, writePreference } from './utils/appPreferences';
import { ECHO_GUARD_WINDOW_MS, POST_SPEECH_COOLDOWN_MS } from '../lib/voiceEchoGuard';
import {
  BookOpen,
  Sun,
  Moon,
  ScrollText,
  Sparkles,
  Compass,
  Calendar,
  Award,
  Layers,
  Loader2,
  Library,
  Search,
  CheckCircle2,
  Smartphone,
  Settings,
  Eye,
  EyeOff,
  ArrowUpDown,
  Globe,
  ChevronUp,
  ChevronDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Mic,
  History,
  ArrowLeft,
  ArrowRight,
  HardDrive,
  WifiOff,
  X,
  Users,
  HeartHandshake,
  Flame,
  Undo2,
  Scale,
  Plus,
  Coins,
  Bookmark,
  Maximize2,
  Minimize2,
  Languages,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Minus,
  Square,
  Gamepad2,
  Scroll,
  Crown,
  BookMarked,
  BookKey,
  SunMedium,
  CalendarCheck,
  Archive,
  Copy,
  Check,
  Headphones,
  Bot,
  MessageSquareText,
} from 'lucide-react';
import {
  AnalysisMode,
  AppSettings,
  AppTheme,
  CitationReturnPoint,
  DafPageData,
  MasoretRef,
  RecentlyViewedDaf,
  ScholarNote,
  SefariaCommentaryItem,
  SelectedDafTarget,
  SourceLookupResult,
  TalmudSentence,
  UILang,
  WordSentenceAnalysisResult,
} from './types/talmud';
import {
  SEDARIM,
  TRACTATES,
  generateDafListForTractate,
  toHebrewDafNumber,
} from './data/tractates';
import {
  getCuratedOrDynamicDaf,
  getInitialActiveMishnahForTractate,
} from './data/curatedDapim';
import { findLexiconEntry, normalizeHebrewWord } from './data/lexicon';
import { findBuiltinSourceForText } from './data/sourceDatabase';
import {
  getBuiltinSefariaCommentaries,
  mapSefariaCommentatorMeta,
} from './data/sefariaCommentators';
import { SearchableSelect, SelectOption } from './components/SearchableSelect';
import { VoiceSearchMicButton } from './components/VoiceSearchMicButton';
import { WindowsWindowControls } from './components/WindowsWindowControls';
import { ClassicTalmudDaf } from './components/ClassicTalmudDaf';
import { WordSentencePopover } from './components/WordSentencePopover';
import { SmartStudyPanels } from './components/SmartStudyPanels';
import { StudyCenterMobileSheet } from './components/StudyCenterMobileSheet';
import { VoiceAndAiNavModal } from './components/VoiceAndAiNavModal';
import { ShasSearchModal } from './components/ShasSearchModal';
import { SearchReturnPill } from './components/SearchReturnPill';
import type { ShasJumpOptions, ShasSearchResultItem } from './types/shasSearch';
import { SHAS_SECTION_LABELS } from './utils/shasSearchEngine';
import { SettingsModal, LANGUAGE_OPTIONS } from './components/SettingsModal';
import { ExportProjectModal } from './components/ExportProjectModal';
import { CascadingTalmudMishnahSelectorModal } from './components/CascadingTalmudMishnahSelectorModal';
import { MishnahMapModal, MishnahGuideModal, useMishnahChapter } from './components/MishnahGuide';
import { OfflineLibraryPanel } from './components/OfflineLibraryPanel';
import { SACRED_REALMS, SacredRealmId, TORAH_BOOKS, TUR_BOOKS, numberToHebrewGematria } from './data/tanakhAndHalakhaData';
import { ClassicSacredDafView } from './components/ClassicSacredDafView';
import { TurDafInterface } from './components/TurDafInterface';
import { DailyBlessingsView } from './components/DailyBlessingsView';
import { SiddurInteractiveView } from './components/SiddurInteractiveView';
import { DailyTwoHalakhotView } from './components/DailyTwoHalakhotView';
import { SefariaGeorgiaView } from './components/SefariaGeorgiaView';
import {
  loadLastDafState,
  loadLastDafStateIfMatches,
  patchLastDafState,
  switchLastDafTo,
  loadSefariaReturnTarget,
  saveSefariaReturnTarget,
} from './utils/lastDafPersistence';
import {
  buildTalmudSefariaRef,
  DAF_SEFARIA_DRAWER_EVENT,
  DAF_SEFARIA_FULL_EVENT,
  DafSefariaSlideUpDrawer,
  dispatchOpenDafSefariaDrawer,
  type DafSefariaDrawerRequest,
} from './components/DafSefariaSlideUpDrawer';
import {
  DEFAULT_SEFARIA_SPLIT_WIDTH_PCT,
  MAX_SEFARIA_SPLIT_WIDTH_PCT,
  MIN_SEFARIA_SPLIT_WIDTH_PCT,
  SEFARIA_ACTIVE_REF_SYNC_EVENT,
  SEFARIA_SPLIT_WIDTH_STORAGE_KEY,
  clampSefariaSplitWidthPct,
  resolveActiveSefariaTarget,
  sanitizeSefariaSplitWidthPct,
  type ActiveSacredRefSnapshot,
} from './utils/sefariaCompanionLayout';
import { KACUNA_ENSURE_OPEN_EVENT } from './utils/kacunaBridge';
import { SheetResizeHandle, useResizableSheet } from './components/useResizableSheet';
import { ChavrutaPanel } from '../features/chavruta/ChavrutaPanel';
import { TorahAiWorkspace } from '../features/torahAi/TorahAiWorkspace';
import {
  CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO,
  CHAVRUTA_MOBILE_SPLIT_MAX_RATIO,
  CHAVRUTA_MOBILE_SPLIT_MIN_RATIO,
  CHAVRUTA_SPLIT_DEFAULT_RATIO,
  CHAVRUTA_SPLIT_WIDE_RATIO,
  clampChavrutaMobileSplitRatio,
  clampChavrutaSplitRatio,
  loadChavrutaMobileSplitRatio,
  loadChavrutaSplitRatio,
  saveChavrutaMobileSplitRatio,
  saveChavrutaSplitRatio,
} from '../features/chavruta/splitLayout';
import type { ChavrutaPassageContext } from '../features/chavruta/chavrutaTypes';
import {
  GLOBAL_CHAVRUTA_CONTEXT_EVENT,
  getLatestChavrutaContext,
  getRegisteredChavrutaPdfCanvas,
} from '../features/chavruta/globalChavrutaContext';
import { parseBiblicalCitation } from './utils/biblicalCitation';
import {
  FloatingSourceDafNoteWindow,
  FloatingSourceDafRequest,
} from './components/FloatingSourceDafNoteWindow';
import {
  GalacticGlobeAndAiGreeter,
  LifelikeGlassOrbKacunaAvatar,
} from './components/GalacticGlobeAndAiGreeter';
import { SpinningCrystalCrownMagenDavidEmblem, AnimatedMiniGlobeIcon, AnimatedGlobeIconWrapper, AxialRotatingSphereCanvas } from './components/CrystalGlobeHelpers';
import { PopularTractatesD3Chart } from './components/PopularTractatesD3Chart';
import {
  getTopSearchedTractates30Days,
  recordTractateSearch,
  type TopTractateStat,
} from './utils/tractateSearchStats';
import { CrystalMouseJoystick } from './components/CrystalMouseJoystick';
import { DafCompletionConfetti, emitDafCompletedCelebration } from './components/DafCompletionConfetti';
import { HebrewHalakhicCalendarView } from './components/HebrewHalakhicCalendarView';
import { PageFlip3DWrapper, playBookPageTurnSound } from './components/PageFlip3DWrapper';
import {
  TopLeftLogoInterfacesMenu,
  DailyStudyDedicationRibbon,
  CommunityModalsManager,
  useLiveOnlinePresence,
  RegisteredScholarUser,
  StudyDedicationItem,
} from './components/CommunityHubModals';
import {
  getAllOfflineStorageStats,
  getDafFromOfflineStorage,
  saveDafToOfflineStorage,
  pruneStaleOfflineCache,
} from './utils/offlineTalmudStorage';
import {
  containsLatinButNoGeorgian,
  getBackendUrl,
  getTranslationEngine,
  normalizeGeorgianJewishTerms,
  setTranslationEngine,
  translateToGeorgianLive,
  translateToModernHebrewLive,
  translateWithTorahTalmudSpecServer,
  transliterateHebrewToGeorgian,
} from './utils/georgianTranslator';

export interface FloatingViewportClampInput {
  anchorRect: {
    top: number;
    left: number;
    bottom: number;
    right: number;
    width: number;
    height: number;
  };
  windowWidth: number;
  windowHeight: number;
  viewportW: number;
  viewportH: number;
  topSafePx?: number;
  bottomSafePx?: number;
  paddingX?: number;
  gap?: number;
}

export interface FloatingViewportClampResult {
  left: number;
  top: number;
  placement: 'above' | 'below';
  arrowLeft: number;
}

function clampFloatingWindowToViewport({
  anchorRect,
  windowWidth,
  windowHeight,
  viewportW,
  viewportH,
  topSafePx = 66,
  bottomSafePx = 92,
  paddingX = 12,
  gap = 12,
}: FloatingViewportClampInput): FloatingViewportClampResult {
  const safeW = Math.min(windowWidth, Math.max(180, viewportW - paddingX * 2));
  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const left = Math.max(
    paddingX,
    Math.min(viewportW - safeW - paddingX, Math.round(anchorCenterX - safeW / 2))
  );
  const arrowLeft = Math.max(20, Math.min(safeW - 20, Math.round(anchorCenterX - left)));

  const spaceBelow = viewportH - bottomSafePx - anchorRect.bottom - gap;
  const spaceAbove = anchorRect.top - topSafePx - gap;
  const placement: 'above' | 'below' =
    spaceBelow >= windowHeight || spaceBelow >= spaceAbove ? 'below' : 'above';

  const rawTop =
    placement === 'below'
      ? Math.round(anchorRect.bottom + gap)
      : Math.round(anchorRect.top - windowHeight - gap);

  const maxTop = Math.max(topSafePx, viewportH - bottomSafePx - windowHeight);
  const top = Math.max(topSafePx, Math.min(maxTop, rawTop));

  return { left, top, placement, arrowLeft };
}

const UI_STRINGS: Record<
  UILang,
  {
    appTitle: string;
    appSubtitle: string;
    sederLabel: string;
    tractateLabel: string;
    dafLabel: string;
    searchPlaceholder: string;
    dafYomiBadge: string;
    completedCount: string;
    loadingSefaria: string;
    globeBtn: string;
    abovePanel: string;
    belowPanel: string;
    historyBtn: string;
    offlineShas: string;
    blessingsBtn: string;
    settingsBtn: string;
    voiceNav: string;
    aiSearch: string;
    studyCenter: string;
    commentaries: string;
    onlineLabel: string;
  }
> = {
  ka: {
    appTitle: 'თალმუდ ბავლი 3D • תלמוד בבלי',
    appSubtitle:
      'ვილნის შასის სრული კოდექსი • სიტყვებისა და წინადადებების ყივრითულ-ქართული ანალიზი',
    sederLabel: 'სედერი (סדר)',
    tractateLabel: 'მასეხეთი / ტრაქტატი (מסכת)',
    dafLabel: 'დაფი / გვერდი (דף)',
    searchPlaceholder: 'ძიება ტრაქტატში ან გვერდზე...',
    dafYomiBadge: 'დღის დაფი (דף היומי)',
    completedCount: 'შესწავლილი დაფი',
    loadingSefaria: 'იტვირთება ორიგინალი ტექსტი და ყველა კომენტატორი Sefaria-დან...',
    globeBtn: '3D გლობუსი',
    abovePanel: 'ზედა პანელი',
    belowPanel: 'ქვედა პანელი',
    historyBtn: 'ისტორია',
    offlineShas: 'ოფლაინ შასი',
    blessingsBtn: 'კურთხევები',
    settingsBtn: 'პარამეტრები',
    voiceNav: 'ხმოვანი',
    aiSearch: 'AI ძიება',
    studyCenter: 'სასწავლო',
    commentaries: 'მეფორშიმი',
    onlineLabel: 'ონლაინ',
  },
  he: {
    appTitle: 'תלמוד בבלי • מהדורת וילנא 3D',
    appSubtitle: 'ש״ס וילנא אינטראקטיבי עם תרגום וביאור מילה במילה לעברית ולגאורגית',
    sederLabel: 'סדר בש״ס',
    tractateLabel: 'מסכת',
    dafLabel: 'דף ועמוד',
    searchPlaceholder: 'חיפוש מסכת או דף...',
    dafYomiBadge: 'דף היומי',
    completedCount: 'דפים שנלמדו',
    loadingSefaria: 'טוען טקסט ומפרשים ממאגר ספריא...',
    globeBtn: 'גלובוס 3D',
    abovePanel: 'לוח עליון',
    belowPanel: 'לוח תחתון',
    historyBtn: 'היסטוריה',
    offlineShas: 'ש״ס אופליין',
    blessingsBtn: 'ברכות',
    settingsBtn: 'הגדרות',
    voiceNav: 'קולי',
    aiSearch: 'חיפוש AI',
    studyCenter: 'לימוד',
    commentaries: 'מפרשים',
    onlineLabel: 'מחוברים',
  },
  en: {
    appTitle: 'Talmud Bavli 3D • Vilna Edition',
    appSubtitle: 'Interactive Vilna Shas with Word & Sentence Hebrew/Georgian Analysis',
    sederLabel: 'Seder (Order)',
    tractateLabel: 'Masechet (Tractate)',
    dafLabel: 'Daf / Folio',
    searchPlaceholder: 'Search tractate or folio...',
    dafYomiBadge: 'Daf Yomi',
    completedCount: 'Completed Dapim',
    loadingSefaria: 'Loading live text & all commentators from Sefaria...',
    globeBtn: '3D Globe',
    abovePanel: 'Top Panel',
    belowPanel: 'Bottom Panel',
    historyBtn: 'History',
    offlineShas: 'Offline Shas',
    blessingsBtn: 'Blessings',
    settingsBtn: 'Settings',
    voiceNav: 'Voice',
    aiSearch: 'AI Search',
    studyCenter: 'Study',
    commentaries: 'Commentaries',
    onlineLabel: 'Online',
  },
  ru: {
    appTitle: 'Вавилонский Талмуд 3D • Виленское издание',
    appSubtitle: 'Интерактивный Виленский Шас с пословным и построчным анализом',
    sederLabel: 'Седер (Раздел)',
    tractateLabel: 'Масехет (Трактат)',
    dafLabel: 'Даф / Лист',
    searchPlaceholder: 'Поиск трактата или листа...',
    dafYomiBadge: 'Даф Йоми',
    completedCount: 'Изучено листов',
    loadingSefaria: 'Загрузка оригинального текста и всех комментаторов из Sefaria...',
    globeBtn: '3D Глобус',
    abovePanel: 'Верх. панель',
    belowPanel: 'Нижн. панель',
    historyBtn: 'История',
    offlineShas: 'Офлайн Шас',
    blessingsBtn: 'Брахот',
    settingsBtn: 'Настройки',
    voiceNav: 'Голос',
    aiSearch: 'AI Поиск',
    studyCenter: 'Учёба',
    commentaries: 'Мефоршим',
    onlineLabel: 'Онлайн',
  },
  fr: {
    appTitle: 'Talmud de Babylone 3D • Édition de Vilna',
    appSubtitle: 'Shas de Vilna interactif avec analyse mot à mot et commentaires',
    sederLabel: 'Séder (Ordre)',
    tractateLabel: 'Massékhet (Traité)',
    dafLabel: 'Daf / Folio',
    searchPlaceholder: 'Rechercher un traité ou un folio...',
    dafYomiBadge: 'Daf Yomi',
    completedCount: 'Dapim étudiés',
    loadingSefaria: 'Chargement du texte et de tous les commentateurs depuis Sefaria...',
    globeBtn: 'Globe 3D',
    abovePanel: 'Panneau haut',
    belowPanel: 'Panneau bas',
    historyBtn: 'Historique',
    offlineShas: 'Shas hors-ligne',
    blessingsBtn: 'Bénédictions',
    settingsBtn: 'Paramètres',
    voiceNav: 'Voix',
    aiSearch: 'Recherche IA',
    studyCenter: 'Étude',
    commentaries: 'Commentaires',
    onlineLabel: 'En ligne',
  },
  es: {
    appTitle: 'Talmud de Babilonia 3D • Edición de Vilna',
    appSubtitle: 'Shas de Vilna interactivo con análisis palabra por palabra y comentarios',
    sederLabel: 'Séder (Orden)',
    tractateLabel: 'Masejet (Tratado)',
    dafLabel: 'Daf / Folio',
    searchPlaceholder: 'Buscar tratado o folio...',
    dafYomiBadge: 'Daf Yomi',
    completedCount: 'Dapim completados',
    loadingSefaria: 'Cargando texto original y comentaristas desde Sefaria...',
    globeBtn: 'Globo 3D',
    abovePanel: 'Panel sup.',
    belowPanel: 'Panel inf.',
    historyBtn: 'Historial',
    offlineShas: 'Shas offline',
    blessingsBtn: 'Bendiciones',
    settingsBtn: 'Ajustes',
    voiceNav: 'Voz',
    aiSearch: 'Búsqueda IA',
    studyCenter: 'Estudio',
    commentaries: 'Comentarios',
    onlineLabel: 'En línea',
  },
  de: {
    appTitle: 'Babylonischer Talmud 3D • Wilnaer Ausgabe',
    appSubtitle: 'Interaktiver Wilnaer Schas mit Wort-für-Wort-Analyse und Kommentaren',
    sederLabel: 'Seder (Ordnung)',
    tractateLabel: 'Massechet (Traktat)',
    dafLabel: 'Daf / Blatt',
    searchPlaceholder: 'Traktat oder Blatt suchen...',
    dafYomiBadge: 'Daf Jomi',
    completedCount: 'Gelernte Dapim',
    loadingSefaria: 'Originaltext und alle Kommentatoren werden von Sefaria geladen...',
    globeBtn: '3D-Globus',
    abovePanel: 'Oberes Panel',
    belowPanel: 'Unteres Panel',
    historyBtn: 'Verlauf',
    offlineShas: 'Offline-Schas',
    blessingsBtn: 'Segenssprüche',
    settingsBtn: 'Einstellungen',
    voiceNav: 'Sprache',
    aiSearch: 'KI-Suche',
    studyCenter: 'Studium',
    commentaries: 'Kommentare',
    onlineLabel: 'Online',
  },
};

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function flattenSefariaTextArray(input: unknown): string[] {
  if (!input) return [];
  if (typeof input === 'string') {
    const cleaned = stripHtmlTags(input);
    return cleaned ? [cleaned] : [];
  }
  if (Array.isArray(input)) {
    const out: string[] = [];
    for (const item of input) {
      out.push(...flattenSefariaTextArray(item));
    }
    return out;
  }
  return [];
}

function stripHebrewNikud(str: string): string {
  return str.replace(/[\u0591-\u05C7]/g, '').trim();
}

function isMishnahMarkerStart(he: string, en: string = ''): boolean {
  const plainHe = stripHebrewNikud(he);
  const headHe = plainHe.slice(0, 28);
  if (
    /^מתני(׳|'|״|תין)?(\s|:|$)/.test(headHe) ||
    /^משנה(\s|:|$)/.test(headHe) ||
    headHe.startsWith('מתני׳') ||
    headHe.startsWith("מתני'") ||
    headHe.startsWith('מתניתין')
  ) {
    return true;
  }
  const headEn = en.trim().slice(0, 24);
  if (/^MISHNAH\b/i.test(headEn)) {
    return true;
  }
  return false;
}

function isGemaraMarkerStart(he: string, en: string = ''): boolean {
  const plainHe = stripHebrewNikud(he);
  const headHe = plainHe.slice(0, 24);
  if (
    /^גמ(׳|'|״|רא)?(\s|:|$)/.test(headHe) ||
    headHe.startsWith('גמ׳') ||
    headHe.startsWith("גמ'") ||
    headHe.startsWith('גמרא')
  ) {
    return true;
  }
  const headEn = en.trim().slice(0, 24);
  if (/^GEMARA\b/i.test(headEn)) {
    return true;
  }
  return false;
}

interface ClassifiedSegment {
  kind: 'mishnah' | 'gemara';
  he: string;
  en: string;
}

function classifyDafSegments(
  heSegments: string[],
  enSegments: string[],
  isFirstDaf2a: boolean
): {
  newMishnahSegments: ClassifiedSegment[];
  gemaraSegments: ClassifiedSegment[];
  hasGemaraBeforeFirstNewMishnah: boolean;
} {
  // First, split any single segment that embeds both Gemara and a mid-segment "מתני׳" or "גמ׳"
  const expanded: { he: string; en: string }[] = [];
  for (let i = 0; i < heSegments.length; i++) {
    const he = heSegments[i];
    const en = enSegments[i] || '';
    const plain = stripHebrewNikud(he);

    const midMatniMatch = plain.slice(12).search(/\b(מתני׳|מתני'|מתניתין)\s/);
    const midGemaraMatch = plain.slice(12).search(/\b(גמ׳|גמ')\s/);

    if (midMatniMatch !== -1) {
      const rawSplitIdx = he.search(/(מתני׳|מתני'|מתניתין)/);
      if (rawSplitIdx > 10) {
        expanded.push({ he: he.slice(0, rawSplitIdx).trim(), en });
        expanded.push({ he: he.slice(rawSplitIdx).trim(), en: 'MISHNAH. ' + en });
        continue;
      }
    } else if (midGemaraMatch !== -1) {
      const rawSplitIdx = he.search(/(גמ׳|גמ')/);
      if (rawSplitIdx > 10) {
        expanded.push({ he: he.slice(0, rawSplitIdx).trim(), en });
        expanded.push({ he: he.slice(rawSplitIdx).trim(), en: 'GEMARA. ' + en });
        continue;
      }
    }
    expanded.push({ he, en });
  }

  const newMishnahSegments: ClassifiedSegment[] = [];
  const gemaraSegments: ClassifiedSegment[] = [];
  let inMishnah = isFirstDaf2a;
  let seenFirstNewMishnah = false;
  let hasGemaraBeforeFirstNewMishnah = false;

  for (let i = 0; i < expanded.length; i++) {
    const { he, en } = expanded[i];
    if (!he.trim()) continue;

    if (isMishnahMarkerStart(he, en)) {
      inMishnah = true;
      seenFirstNewMishnah = true;
    } else if (isGemaraMarkerStart(he, en)) {
      inMishnah = false;
    } else if (isFirstDaf2a && i === 0) {
      inMishnah = true;
      seenFirstNewMishnah = true;
    } else if (isFirstDaf2a && i > 0 && inMishnah) {
      // On 2a, unless English still says Mishnah and we haven't hit Gemara, segment 1+ is Gemara
      const enLooksLikeMishnah = /^MISHNAH\b/i.test(en.trim());
      if (!enLooksLikeMishnah) {
        inMishnah = false;
      }
    } else if (!isFirstDaf2a && inMishnah) {
      // On 2b+, a multi-segment Mishnah continues only until Gemara starts
      const enLooksLikeGemara = /^GEMARA\b/i.test(en.trim());
      if (enLooksLikeGemara) {
        inMishnah = false;
      } else {
        // Usually each Mishnah in Sefaria Bavli is 1 segment unless the next segment is still before "גמ׳"
        // Check if any subsequent segment within 2 steps has "גמ׳"
        const nextHasGemaraMarker = expanded
          .slice(i + 1, i + 4)
          .some((item) => isGemaraMarkerStart(item.he, item.en));
        if (!nextHasGemaraMarker) {
          inMishnah = false;
        }
      }
    }

    if (inMishnah) {
      seenFirstNewMishnah = true;
      newMishnahSegments.push({ kind: 'mishnah', he, en });
    } else {
      if (!seenFirstNewMishnah && !isFirstDaf2a) {
        hasGemaraBeforeFirstNewMishnah = true;
      }
      gemaraSegments.push({ kind: 'gemara', he, en });
    }
  }

  return {
    newMishnahSegments,
    gemaraSegments,
    hasGemaraBeforeFirstNewMishnah,
  };
}

const cascadingMenuContainerVariants: Variants = {
  hidden: {
    opacity: 0.2,
    y: '100%',
    scale: 1,
    transition: {
      duration: 1.0,
      ease: [0.37, 0, 0.63, 1] as const,
    },
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 1.15,
      ease: [0.37, 0, 0.63, 1] as const,
    },
  },
};

const cascadingMenuItemVariants: Variants = {
  hidden: {
    opacity: 1,
    y: 0,
    scale: 1,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
  },
};

const searchResultsCascadeVariants: Variants = {
  hidden: {
    opacity: 0,
    transition: {
      duration: 0.14,
      ease: 'easeOut',
    },
  },
  visible: {
    opacity: 1,
    transition: {
      duration: 0.18,
      when: 'beforeChildren',
      staggerChildren: 0.032,
    },
  },
};

const searchResultItemVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 8,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  },
};

export function App() {
  const [isGenieMounted, setIsGenieMounted] = useState(false);
  const [genieOpenOnMount, setGenieOpenOnMount] = useState(false);
  const [genieCompactOnMount, setGenieCompactOnMount] = useState(false);
  const isGenieMountedRef = useRef(false);
  isGenieMountedRef.current = isGenieMounted;

  // Warm-preload the genie bundle so the opening animation appears immediately on the first tap.
  useEffect(() => {
    if (isGenieMounted) return;
    const timer = window.setTimeout(() => {
      void import('./components/SmartKacunaGeniePrototype');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [isGenieMounted]);

  // Allow any realm (Orbs button, Torah AI toggle, etc.) to launch/mount the genie on the very first tap.
  useEffect(() => {
    const handleRequestGenie = () => {
      if (!isGenieMountedRef.current) {
        setGenieCompactOnMount(false);
        setGenieOpenOnMount(true);
        setIsGenieMounted(true);
        window.dispatchEvent(new CustomEvent('talmud-kacuna-genie-open'));
        return;
      }
      window.dispatchEvent(new CustomEvent('talmud-toggle-kacuna-genie'));
    };
    const handleEnsureOpenGenie = (event: Event) => {
      if (isGenieMountedRef.current) return;
      const detail = (event as CustomEvent<{ compact?: boolean }>).detail;
      setGenieCompactOnMount(Boolean(detail?.compact));
      setGenieOpenOnMount(true);
      setIsGenieMounted(true);
      window.dispatchEvent(new CustomEvent('talmud-kacuna-genie-open'));
    };
    window.addEventListener('talmud-request-kacuna-genie', handleRequestGenie);
    window.addEventListener(KACUNA_ENSURE_OPEN_EVENT, handleEnsureOpenGenie);
    return () => {
      window.removeEventListener('talmud-request-kacuna-genie', handleRequestGenie);
      window.removeEventListener(KACUNA_ENSURE_OPEN_EVENT, handleEnsureOpenGenie);
    };
  }, []);

  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = readPreference('talmud_theme_3d');
    return (saved as AppTheme) || 'sanctuary-3d';
  });

  const [settings, setSettings] = useState<AppSettings>(loadAppSettings);

  const [uiLang, setUiLang] = useState<UILang>(() => settings.uiLang || 'ka');
  const [dafFontSizeScale, setDafFontSizeScale] = useState<number>(
    () => settings.dafFontSizeScale ?? 100
  );
  const [showAboveDaf, setShowAboveDaf] = useState<boolean>(false);
  const [showBelowDaf, setShowBelowDaf] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState<boolean>(false);
  const [isRecentDropdownOpen, setIsRecentDropdownOpen] = useState<boolean>(false);
  const [showReturnToDafPearl, setShowReturnToDafPearl] = useState<boolean>(false);
  const [pearlDirection, setPearlDirection] = useState<'up' | 'down'>('up');

  const initialSessionInfo = useMemo(() => {
    let hasUrlTractate = false;
    let hasUrlDaf = false;
    let tractateId = 'Taanit';
    let dafId = '2a';
    let savedScroll: { scrollY: number; folioScrollTop: number; folioRatio: number } | null = null;
    let savedLastDaf: ReturnType<typeof loadLastDafState> = null;

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('tractate');
      const d = params.get('daf');
      if (p && TRACTATES.some((tr) => tr.id === p)) {
        tractateId = p;
        hasUrlTractate = true;
      }
      if (d && /^\d+[ab]$/.test(d)) {
        dafId = d;
        hasUrlDaf = true;
      }

      if (!hasUrlTractate && !hasUrlDaf) {
        try {
          const parsed = loadLastDafState();
          if (parsed && TRACTATES.some((tr) => tr.id === parsed.tractateId)) {
            tractateId = parsed.tractateId;
            dafId = parsed.dafId;
            savedLastDaf = parsed;
            if (parsed.scrollY > 10 || parsed.folioScrollTop > 10 || parsed.folioRatio > 0.01) {
              savedScroll = {
                scrollY: parsed.scrollY,
                folioScrollTop: parsed.folioScrollTop,
                folioRatio: parsed.folioRatio,
              };
            }
          } else {
            const rawRecent = localStorage.getItem('talmud_recently_viewed_v1');
            const recentList = rawRecent ? JSON.parse(rawRecent) : [];
            const firstRecent = Array.isArray(recentList) ? recentList[0] : null;
            if (
              firstRecent &&
              TRACTATES.some((tr) => tr.id === firstRecent.tractateId) &&
              /^\d+[ab]$/.test(String(firstRecent.dafId || ''))
            ) {
              tractateId = firstRecent.tractateId;
              dafId = firstRecent.dafId;
            }
          }
        } catch {
          // ignore storage errors
        }
      }
    }
    const trObj = TRACTATES.find((tr) => tr.id === tractateId) || TRACTATES[0];
    return {
      tractateId: trObj.id,
      trObj,
      dafId,
      savedScroll,
      savedLastDaf,
      hasUrlOverride: hasUrlTractate || hasUrlDaf,
    };
  }, []);

  // Always start with the top navigation panel visible on fresh domain launch (never hydrate stale fullscreen from localStorage)
  const [isDafMobileFullscreen, setIsDafMobileFullscreen] = useState<boolean>(false);
  const [selectedSederId, setSelectedSederId] = useState<string>('all');
  const [selectedTractateId, setSelectedTractateId] = useState<string>(initialSessionInfo.tractateId);
  const [selectedDafId, setSelectedDafId] = useState<string>(initialSessionInfo.dafId);
  const [pageTurnDirection, setPageTurnDirection] = useState<1 | -1>(1);
  const [restoreScrollTrigger, setRestoreScrollTrigger] = useState<number>(0);
  const prevDafSessionKeyRef = useRef<string>(`${initialSessionInfo.tractateId}:${initialSessionInfo.dafId}`);
  const isDafMobileFullscreenRef = useRef<boolean>(isDafMobileFullscreen);
  isDafMobileFullscreenRef.current = isDafMobileFullscreen;
  const selectedTractateIdRef = useRef<string>(selectedTractateId);
  selectedTractateIdRef.current = selectedTractateId;
  const selectedDafIdRef = useRef<string>(selectedDafId);
  selectedDafIdRef.current = selectedDafId;

  // Recently Viewed Talmud Pages persisted in localStorage
  const [recentlyViewedDapim, setRecentlyViewedDapim] = useState<RecentlyViewedDaf[]>(() => {
    try {
      const saved = localStorage.getItem('talmud_recently_viewed_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [recentSortOrder, setRecentSortOrder] = useState<'recent' | 'tractate'>('recent');

  const sortedRecentlyViewedDapim = useMemo(() => {
    if (recentSortOrder === 'recent') {
      return recentlyViewedDapim;
    }
    return [...recentlyViewedDapim].sort((a, b) => {
      const idxA = TRACTATES.findIndex((tr) => tr.id === a.tractateId);
      const idxB = TRACTATES.findIndex((tr) => tr.id === b.tractateId);
      const orderA = idxA === -1 ? 999 : idxA;
      const orderB = idxB === -1 ? 999 : idxB;
      if (orderA !== orderB) return orderA - orderB;
      const numA = parseInt(a.dafId, 10) || 2;
      const numB = parseInt(b.dafId, 10) || 2;
      if (numA !== numB) return numA - numB;
      return a.dafId.localeCompare(b.dafId);
    });
  }, [recentlyViewedDapim, recentSortOrder]);

  const [dafData, setDafData] = useState<DafPageData>(() =>
    getCuratedOrDynamicDaf(
      initialSessionInfo.trObj.id,
      initialSessionInfo.dafId,
      initialSessionInfo.trObj.nameHe,
      initialSessionInfo.trObj.nameKa
    )
  );
  const [loadingDaf, setLoadingDaf] = useState<boolean>(false);

  // Interactive word/sentence selection + dropdown mode
  const [selectedTarget, setSelectedTarget] = useState<SelectedDafTarget | null>(null);
  const [activeMode, setActiveMode] = useState<AnalysisMode>('word-ka');
  const [analysisResult, setAnalysisResult] = useState<WordSentenceAnalysisResult | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);
  const [analysisCache, setAnalysisCache] = useState<
    Record<string, WordSentenceAnalysisResult>
  >({});

  // Personal scholar notes & completed dapim persisted in localStorage
  const [notes, setNotes] = useState<ScholarNote[]>(() => {
    try {
      const saved = localStorage.getItem('talmud_scholar_notes');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [completedDapim, setCompletedDapim] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('talmud_completed_dapim');
      return saved ? JSON.parse(saved) : ['Taanit:2a'];
    } catch {
      return ['Taanit:2a'];
    }
  });

  const [highlightedSentenceId, setHighlightedSentenceId] = useState<string | null>(null);
  const [wordExplainStage, setWordExplainStage] = useState<'none' | 'marked' | 'note' | 'deep'>('none');
  const [copiedFloatingSelection, setCopiedFloatingSelection] = useState<boolean>(false);
  const [hasPdfSelectionCapsule, setHasPdfSelectionCapsule] = useState<boolean>(false);
  const [floatingViewportSize, setFloatingViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    setCopiedFloatingSelection(false);
    if (typeof document === 'undefined' || wordExplainStage !== 'marked' || !selectedTarget) {
      setHasPdfSelectionCapsule(false);
      return;
    }
    const syncCapsuleState = () => {
      setHasPdfSelectionCapsule(Boolean(document.querySelector('[data-selection-capsule="true"]')));
    };
    syncCapsuleState();
    const rafId = window.requestAnimationFrame(syncCapsuleState);
    const onResize = () =>
      setFloatingViewportSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [selectedTarget, wordExplainStage]);

  const [searchHighlightQuery, setSearchHighlightQuery] = useState<string>('');
  const [workspaceTab, setWorkspaceTab] = useState<'daf' | 'controls' | 'study-hub' | 'torah-ai'>('daf');
  const workspaceTabRef = useRef<'daf' | 'controls' | 'study-hub' | 'torah-ai'>(workspaceTab);
  workspaceTabRef.current = workspaceTab;
  const [isGlobalBottomSheetOpen, setIsGlobalBottomSheetOpen] = useState<boolean>(false);
  const [sheetDragOffsetY, setSheetDragOffsetY] = useState<number>(0);
  const globalSheetResize = useResizableSheet({
    snapPoints: [0.35, 0.62, 0.94],
    defaultRatio: 0.62,
    closeThreshold: 0.18,
    minRatio: 0.2,
    maxRatio: 0.96,
    onClose: () => setIsGlobalBottomSheetOpen(false),
    resetKey: isGlobalBottomSheetOpen ? 'open' : 'closed',
    enabled: isGlobalBottomSheetOpen,
  });
  const sheetScrollBodyRef = useRef<HTMLDivElement | null>(null);
  const sheetSwipeRef = useRef<{
    startY: number;
    startX: number;
    lastY: number;
    startTime: number;
    source: 'pointer' | 'touch';
    origin: 'handle' | 'scroll';
    didSwipe: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isGlobalBottomSheetOpen) {
      sheetSwipeRef.current = null;
      setSheetDragOffsetY(0);
    }
  }, [isGlobalBottomSheetOpen]);

  const startSheetSwipe = useCallback(
    (
      y: number,
      x: number,
      source: 'pointer' | 'touch',
      origin: 'handle' | 'scroll',
      target: EventTarget | null
    ) => {
      if (target instanceof HTMLElement) {
        if (origin === 'handle' && target.closest('button, input, textarea, select')) {
          return;
        }
        if (origin === 'scroll' && target.closest('[role="listbox"], input, textarea, select')) {
          return;
        }
      }
      if (origin === 'scroll' && (sheetScrollBodyRef.current?.scrollTop ?? 0) > 1) {
        return;
      }
      sheetSwipeRef.current = {
        startY: y,
        startX: x,
        lastY: y,
        startTime: Date.now(),
        source,
        origin,
        didSwipe: false,
      };
    },
    []
  );

  const moveSheetSwipe = useCallback((y: number, x: number, source: 'pointer' | 'touch') => {
    const st = sheetSwipeRef.current;
    if (!st || st.source !== source) return;
    st.lastY = y;
    const dy = y - st.startY;
    const dx = x - st.startX;

    if (st.origin === 'scroll') {
      if (!st.didSwipe) {
        if ((sheetScrollBodyRef.current?.scrollTop ?? 0) > 1 || dy < -4) {
          sheetSwipeRef.current = null;
          setSheetDragOffsetY(0);
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
          sheetSwipeRef.current = null;
          return;
        }
        if (dy > 8 && dy > Math.abs(dx) * 1.15) {
          st.didSwipe = true;
        }
      }
    } else if (!st.didSwipe && dy > 6 && dy >= Math.abs(dx)) {
      st.didSwipe = true;
    }

    if (st.didSwipe) {
      setSheetDragOffsetY(dy > 0 ? Math.min(280, dy) : 0);
    }
  }, []);

  const endSheetSwipe = useCallback((y: number | undefined, source: 'pointer' | 'touch') => {
    const st = sheetSwipeRef.current;
    if (!st || st.source !== source) return;
    const finalY = typeof y === 'number' && !Number.isNaN(y) ? y : st.lastY;
    const dy = finalY - st.startY;
    const elapsed = Math.max(1, Date.now() - st.startTime);
    const velocity = dy / elapsed;
    const shouldDismiss =
      (st.didSwipe || st.origin === 'handle') &&
      (dy >= 56 || (dy >= 28 && velocity >= 0.38));

    sheetSwipeRef.current = null;
    if (shouldDismiss) {
      setIsGlobalBottomSheetOpen(false);
    }
    setSheetDragOffsetY(0);
  }, []);

  useEffect(() => {
    if (!isGlobalBottomSheetOpen) return;
    const onWinSheetPointerMove = (e: PointerEvent) => {
      if (sheetSwipeRef.current?.source === 'pointer') {
        moveSheetSwipe(e.clientY, e.clientX, 'pointer');
      }
    };
    const onWinSheetPointerUp = (e: PointerEvent) => {
      if (sheetSwipeRef.current?.source === 'pointer') {
        endSheetSwipe(e.clientY, 'pointer');
      }
    };
    const onWinSheetPointerCancel = () => {
      if (sheetSwipeRef.current?.source === 'pointer') {
        sheetSwipeRef.current = null;
        setSheetDragOffsetY(0);
      }
    };
    window.addEventListener('pointermove', onWinSheetPointerMove);
    window.addEventListener('pointerup', onWinSheetPointerUp);
    window.addEventListener('pointercancel', onWinSheetPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinSheetPointerMove);
      window.removeEventListener('pointerup', onWinSheetPointerUp);
      window.removeEventListener('pointercancel', onWinSheetPointerCancel);
    };
  }, [isGlobalBottomSheetOpen, moveSheetSwipe, endSheetSwipe]);
  const [isCascadingSelectorOpen, setIsCascadingSelectorOpen] = useState<boolean>(false);
  const [navDragOffsetY, setNavDragOffsetY] = useState<number>(0);
  const navSwipeRef = useRef<{
    startY: number;
    startX: number;
    lastY: number;
    source: 'pointer' | 'touch';
    axisLocked: 'x' | 'y' | null;
    startedInGroove: boolean;
    didSwipe: boolean;
    collapsedAtStart: boolean;
  } | null>(null);
  const suppressNavClickRef = useRef<boolean>(false);
  // Bottom dock stays visible; a downward pull folds the panel so Kacuna, Prev, Search, Next, and Back-to-Top spheres remain at the bottom edge.
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);
  const collapsedDockElRefs = useRef<(HTMLElement | null)[]>([null, null, null, null, null]);
  const lastCollapsedOpacitiesRef = useRef<[number, number, number, number, number]>([
    0.12, 0.12, 0.12, 0.12, 0.12,
  ]);
  const isCollapsedDockVisible = isDockCollapsed && !isGlobalBottomSheetOpen;
  const [talmudNavWidth, setTalmudNavWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(760, Math.max(316, window.innerWidth - 16)) : 720
  );
  const dockObserverRef = useRef<ResizeObserver | null>(null);
  const dockPanelRef = useCallback((el: HTMLDivElement | null) => {
    dockObserverRef.current?.disconnect();
    dockObserverRef.current = null;
    if (!el) return;
    if (el.clientWidth > 0) setTalmudNavWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0) setTalmudNavWidth(el.clientWidth);
    });
    ro.observe(el);
    dockObserverRef.current = ro;
  }, []);

  // Proximity-based opacity for collapsed bottom dock controls: maximally transparent at rest (0.12), smoothly revealing as cursor approaches.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyOpacity = (idx: number, val: number) => {
      lastCollapsedOpacitiesRef.current[idx] = val;
      const el = collapsedDockElRefs.current[idx];
      if (el) {
        el.style.opacity = String(val);
        el.setAttribute('data-dock-proximity-opacity', val.toFixed(2));
      }
    };

    if (!isCollapsedDockVisible) {
      for (let i = 0; i < 5; i++) applyOpacity(i, 1);
      return;
    }

    for (let i = 0; i < 5; i++) applyOpacity(i, 0.12);

    const MIN_DIST = 8;
    const MAX_DIST = 190;
    const IDLE_OPACITY = 0.12;

    const updateForCursor = (clientX: number, clientY: number) => {
      for (let i = 0; i < 5; i++) {
        const el = collapsedDockElRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const dx = Math.max(r.left - clientX, 0, clientX - r.right);
        const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
        const dist = Math.hypot(dx, dy);
        const t = 1 - Math.min(1, Math.max(0, (dist - MIN_DIST) / (MAX_DIST - MIN_DIST)));
        const eased = t * t * (3 - 2 * t);
        const nextOpacity = Number((IDLE_OPACITY + (1 - IDLE_OPACITY) * eased).toFixed(2));
        applyOpacity(i, nextOpacity);
      }
    };

    const onMouseMove = (e: MouseEvent) => updateForCursor(e.clientX, e.clientY);
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') updateForCursor(e.clientX, e.clientY);
    };
    const onResetIdle = () => {
      for (let i = 0; i < 5; i++) applyOpacity(i, IDLE_OPACITY);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onResetIdle);
    window.addEventListener('blur', onResetIdle);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onResetIdle);
      window.removeEventListener('blur', onResetIdle);
    };
  }, [isCollapsedDockVisible]);

  const talmudNavGeo = useMemo(() => {
    const W = Math.max(316, talmudNavWidth);
    const isNarrow = W < 420;
    const isWide = W >= 560;
    const H = isNarrow ? 92 : isWide ? 108 : 98;
    const topY = isNarrow ? 20 : isWide ? 24 : 22;

    // Symmetrical upper-left (AI Assistant) & upper-right ("თავში") circular pockets
    const orbD = isNarrow ? 34 : isWide ? 42 : 38;
    const orbR = orbD / 2;
    const orbCy = topY - (isWide ? 5 : 4);
    const pGap = isWide ? 4 : 3;
    const pR = orbR + pGap;
    const outerX = 1.5;
    const lipW = isWide ? 6 : 4.5;
    const lipR = lipW / 2;
    const cxL = outerX + lipW + pR;
    const cxR = W - cxL;

    const rF = isWide ? 9 : 7;
    const dyF = topY + rF - orbCy;
    const dxF = Math.sqrt(Math.max(1, (pR + rF) ** 2 - dyF ** 2));
    const xFL = cxL + dxF;
    const tLx = cxL + dxF * (pR / (pR + rF));
    const tLy = orbCy + dyF * (pR / (pR + rF));
    const xFR = W - xFL;
    const tRx = W - tLx;
    const tRy = tLy;

    const rBot = Math.min(isWide ? 22 : 18, (H - orbCy) * 0.42);

    // Enlarged, slightly raised central Search sphere with curved upper pocket beneath golden crescent
    const searchD = isNarrow ? 58 : isWide ? 68 : 62;
    const searchTop = topY + (isWide ? 7 : 6) - searchD * 0.85;
    const cxM = W / 2;
    const sW = isNarrow ? 32 : isWide ? 44 : 36;
    const pD = isNarrow ? 12 : isWide ? 15 : 13;
    const sShoulderL = cxM - sW;
    const sShoulderR = cxM + sW;
    const sJ1x = cxM - sW * 0.62;
    const sJ2x = cxM + sW * 0.62;
    const sJy = topY + pD * 0.54;

    const path = [
      `M ${xFL.toFixed(2)} ${topY.toFixed(2)}`,
      `L ${sShoulderL.toFixed(2)} ${topY.toFixed(2)}`,
      `C ${(cxM - sW * 0.8).toFixed(2)} ${topY.toFixed(2)}, ${(cxM - sW * 0.72).toFixed(2)} ${(topY + pD * 0.26).toFixed(2)}, ${sJ1x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM - sW * 0.5).toFixed(2)} ${(topY + pD * 0.92).toFixed(2)}, ${(cxM + sW * 0.5).toFixed(2)} ${(topY + pD * 0.92).toFixed(2)}, ${sJ2x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM + sW * 0.72).toFixed(2)} ${(topY + pD * 0.26).toFixed(2)}, ${(cxM + sW * 0.8).toFixed(2)} ${topY.toFixed(2)}, ${sShoulderR.toFixed(2)} ${topY.toFixed(2)}`,
      `L ${xFR.toFixed(2)} ${topY.toFixed(2)}`,
      `A ${rF} ${rF} 0 0 1 ${tRx.toFixed(2)} ${tRy.toFixed(2)}`,
      `A ${pR} ${pR} 0 0 0 ${(cxR + pR).toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${lipR} ${lipR} 0 0 1 ${(W - outerX).toFixed(2)} ${orbCy.toFixed(2)}`,
      `L ${(W - outerX).toFixed(2)} ${(H - rBot).toFixed(2)}`,
      `A ${rBot} ${rBot} 0 0 1 ${(W - outerX - rBot).toFixed(2)} ${H.toFixed(2)}`,
      `L ${(outerX + rBot).toFixed(2)} ${H.toFixed(2)}`,
      `A ${rBot} ${rBot} 0 0 1 ${outerX.toFixed(2)} ${(H - rBot).toFixed(2)}`,
      `L ${outerX.toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${lipR} ${lipR} 0 0 1 ${(cxL - pR).toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${pR} ${pR} 0 0 0 ${tLx.toFixed(2)} ${tLy.toFixed(2)}`,
      `A ${rF} ${rF} 0 0 1 ${xFL.toFixed(2)} ${topY.toFixed(2)}`,
      'Z',
    ].join(' ');

    const isSm = W >= 608;
    const barInset = isSm ? 16 : 8;
    const pageD = isSm ? 38 : isNarrow ? 32 : 34;
    const socketD = pageD + 10;
    // Compact vertical clearance below upper corner pocket arcs and central search dip
    const rowTop = Math.ceil(Math.max(orbCy + pR, topY + pD) + 4);
    const rowBottomPad = isWide ? 6 : 5;
    const pageTopExpanded = Math.round((rowTop + (H - rowBottomPad) - socketD) / 2);
    const pageTopCollapsed = H - socketD - 2;
    const pageDyCollapsed = pageTopCollapsed - pageTopExpanded;
    const orbDyCollapsed = pageTopCollapsed - 6 - orbD - (orbCy - orbR);
    const pageDxLeftCollapsed = Math.round(cxL - socketD / 2) - barInset;
    const pageDxRightCollapsed = -pageDxLeftCollapsed;

    return {
      W,
      H,
      topY,
      rowTop,
      orbD,
      orbR,
      orbCy,
      cxL,
      cxR,
      searchD,
      searchTop,
      barInset,
      pageD,
      socketD,
      pageTopExpanded,
      pageDyCollapsed,
      orbDyCollapsed,
      pageDxLeftCollapsed,
      pageDxRightCollapsed,
      path,
    };
  }, [talmudNavWidth]);

  const handleTalmudScrollToTop = useCallback(() => {
    window.dispatchEvent(new CustomEvent('talmud-reset-zoom'));
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    document.documentElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    document.body.scrollTop = 0;
    if (document.scrollingElement) {
      document.scrollingElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      document.scrollingElement.scrollTop = 0;
    }
    const dafFolio = document.getElementById('talmud-daf-folio-anchor');
    if (dafFolio) {
      dafFolio.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      dafFolio.scrollTop = 0;
    }
    document
      .querySelectorAll('[data-daf-scroll-pane="true"], .overflow-y-auto')
      .forEach((el) => {
        try {
          (el as HTMLElement).scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          (el as HTMLElement).scrollTop = 0;
        } catch {
          // ignore
        }
      });
    window.dispatchEvent(new CustomEvent('torah-reveal-top-panel'));
    window.dispatchEvent(new CustomEvent('torah-scroll-to-top'));
  }, []);

  const startNavSwipe = useCallback(
    (y: number, x: number, source: 'pointer' | 'touch', target: EventTarget | null) => {
      if (navSwipeRef.current && navSwipeRef.current.source !== source) return;
      const startedInGroove = Boolean(
        (target as HTMLElement | null)?.closest?.('[data-talmud-groove-scroll="true"]')
      );
      navSwipeRef.current = {
        startY: y,
        startX: x,
        lastY: y,
        source,
        axisLocked: null,
        startedInGroove,
        didSwipe: false,
        collapsedAtStart: isDockCollapsed,
      };
    },
    [isDockCollapsed]
  );

  const moveNavSwipe = useCallback((y: number, x: number, source: 'pointer' | 'touch') => {
    const st = navSwipeRef.current;
    if (!st || st.source !== source) return;
    st.lastY = y;
    const dy = y - st.startY;
    const dx = x - st.startX;
    if (st.axisLocked === null && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
      if (st.startedInGroove && Math.abs(dx) > Math.abs(dy) * 1.15) {
        st.axisLocked = 'x';
        return;
      }
      if (Math.abs(dy) >= Math.abs(dx)) {
        st.axisLocked = 'y';
        st.didSwipe = true;
      }
    }
    if (st.axisLocked === 'y') {
      if (!st.collapsedAtStart) {
        setNavDragOffsetY(dy >= 0 ? Math.min(78, dy) : Math.max(-36, dy * 0.45));
      } else {
        setNavDragOffsetY(Math.min(0, Math.max(-52, dy)));
      }
    }
  }, []);

  const endNavSwipe = useCallback(
    (y: number | undefined, source: 'pointer' | 'touch') => {
      const st = navSwipeRef.current;
      if (!st || st.source !== source) return;
      const finalY = typeof y === 'number' && !Number.isNaN(y) ? y : st.lastY;
      const dy = finalY - st.startY;
      if (st.axisLocked !== 'x' && (st.didSwipe || Math.abs(dy) >= 22)) {
        suppressNavClickRef.current = true;
        window.setTimeout(() => {
          suppressNavClickRef.current = false;
        }, 60);
        if (!st.collapsedAtStart) {
          if (dy >= 22) {
            if (isGlobalBottomSheetOpen) {
              setIsGlobalBottomSheetOpen(false);
            } else {
              setIsDockCollapsed(true);
            }
          } else if (dy <= -24 && !isGlobalBottomSheetOpen) {
            setIsGlobalBottomSheetOpen(true);
          }
        } else if (dy <= -20) {
          setIsDockCollapsed(false);
        }
      }
      navSwipeRef.current = null;
      setNavDragOffsetY(0);
    },
    [isGlobalBottomSheetOpen]
  );

  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent) => {
      if (navSwipeRef.current?.source === 'pointer') {
        moveNavSwipe(e.clientY, e.clientX, 'pointer');
      }
    };
    const onWinPointerUp = (e: PointerEvent) => {
      if (navSwipeRef.current?.source === 'pointer') {
        endNavSwipe(e.clientY, 'pointer');
      }
    };
    const onWinPointerCancel = () => {
      if (navSwipeRef.current?.source === 'pointer') {
        navSwipeRef.current = null;
        setNavDragOffsetY(0);
      }
    };
    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [moveNavSwipe, endNavSwipe]);
  const lastBottomNavClickRef = useRef<number>(0);
  const [voiceAiModalState, setVoiceAiModalState] = useState<{
    isOpen: boolean;
    initialTab: 'voice' | 'ai' | 'gemini' | 'shas';
  }>({ isOpen: false, initialTab: 'voice' });
  const [isOfflineLibraryModalOpen, setIsOfflineLibraryModalOpen] = useState<boolean>(false);
  useEffect(() => {
    const open = () => setIsOfflineLibraryModalOpen(true);
    window.addEventListener('talmud-open-offline-library', open);
    return () => window.removeEventListener('talmud-open-offline-library', open);
  }, []);
  const [isJoystickOpen, setIsJoystickOpen] = useState<boolean>(false);
  const [isStudyCenterCollapsed, setIsStudyCenterCollapsed] = useState<boolean>(false);
  const [isStudyCenterSheetOpen, setIsStudyCenterSheetOpen] = useState<boolean>(false);
  const [activeRealm, setActiveRealm] = useState<SacredRealmId>('talmud');
  const [realmTarget, setRealmTarget] = useState<{ bookId?: string; chapter?: number }>({});
  const [turBookId, setTurBookId] = useState<string>('Tur,_Orach_Chaim');
  const [turSiman, setTurSiman] = useState<number>(1);
  const [turPageDirection, setTurPageDirection] = useState<1 | -1>(1);
  const [torahDockState, setTorahDockState] = useState<{
    bookId: string;
    bookShortKa: string;
    bookNameKa: string;
    bookNameHe: string;
    chaptersCount: number;
    chapter: number;
    pasuk: number;
    verseCount: number;
    parashaId: string;
    parashaNameKa: string;
    parashaNameHe: string;
    displayMode: 'chumash' | 'bilingual' | 'hebrew' | 'georgian' | 'shnayim-mikra';
    translationMode: 'both' | 'ai' | 'google';
    showOnkelos: boolean;
    showNikud: boolean;
    showTaamim: boolean;
    linksCount: number;
    isTranslatingChapter: boolean;
    isTranslationSheetOpen: boolean;
    parashaOptions: SelectOption[];
    pasukOptions: SelectOption[];
  }>({
    bookId: 'Genesis',
    bookShortKa: 'ბერეშით',
    bookNameKa: 'ბერეშითი (დაბადება)',
    bookNameHe: 'בראשית',
    chaptersCount: 50,
    chapter: 1,
    pasuk: 1,
    verseCount: 31,
    parashaId: 'bereshit',
    parashaNameKa: 'ბერეშითი',
    parashaNameHe: 'בראשית',
    displayMode: 'chumash',
    translationMode: 'both',
    showOnkelos: true,
    showNikud: true,
    showTaamim: true,
    linksCount: 0,
    isTranslatingChapter: false,
    isTranslationSheetOpen: false,
    parashaOptions: [],
    pasukOptions: [{ value: '1', badgeHe: 'א', label: 'მუხლი 1' }],
  });

  const dispatchTorahCmd = useCallback((detail: Record<string, unknown>) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('torah-command', { detail }));
    }
  }, []);

  useEffect(() => {
    const onTorahSync = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<typeof torahDockState>>).detail;
      if (detail && typeof detail === 'object') {
        setTorahDockState((prev) => ({ ...prev, ...detail }));
      }
    };
    window.addEventListener('torah-state-sync', onTorahSync);
    return () => window.removeEventListener('torah-state-sync', onTorahSync);
  }, []);

  useEffect(() => {
    if (activeRealm === 'torah') {
      window.dispatchEvent(new CustomEvent('torah-request-state'));
    }
  }, [activeRealm]);

  const torahChapterOptions = useMemo<SelectOption[]>(
    () =>
      Array.from({ length: Math.max(1, torahDockState.chaptersCount || 50) }, (_, idx) => {
        const ch = idx + 1;
        return {
          value: String(ch),
          badgeHe: `פרק ${numberToHebrewGematria(ch)}`,
          label: `თავი ${ch} • פרק ${numberToHebrewGematria(ch)}`,
        };
      }),
    [torahDockState.chaptersCount]
  );

  const [citationReturnStack, setCitationReturnStack] = useState<CitationReturnPoint[]>([]);
  const [globalFocusedPane, setGlobalFocusedPane] = useState<{
    paneId: string;
    titleHe: string;
    titleKa: string;
    isMinimized: boolean;
    isMaximized: boolean;
  } | null>(null);

  useEffect(() => {
    const onFocus = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          paneId: string;
          titleHe: string;
          titleKa: string;
          isMinimized: boolean;
          isMaximized: boolean;
        }>
      ).detail;
      if (detail) {
        setGlobalFocusedPane(detail);
      }
    };
    const onOpenBottomSheet = () => {
      setIsGlobalBottomSheetOpen(true);
    };
    window.addEventListener('global-daf-pane-focus', onFocus);
    window.addEventListener('global-open-bottom-sheet', onOpenBottomSheet);
    return () => {
      window.removeEventListener('global-daf-pane-focus', onFocus);
      window.removeEventListener('global-open-bottom-sheet', onOpenBottomSheet);
    };
  }, []);
  const [pendingReturnRestore, setPendingReturnRestore] = useState<
    | (CitationReturnPoint & {
        restoreTrigger: number;
        seq: number;
        pdfRowId?: string | null;
        pdfSelectedRange?: { startIdx: number; endIdx: number } | null;
        sentenceId?: string | null;
        elementId?: string | null;
        windowScrollY?: number;
        labelKa?: string;
      })
    | null
  >(null);

  const handleRecordCitationReturnPoint = useCallback(
    (origin: {
      fromBookId?: string;
      fromBookNameKa?: string;
      fromBookNameHe?: string;
      fromChapter?: number;
      fromSectionId?: string | null;
      fromSentenceId?: string | null;
      fromElementId?: string | null;
      fromPdfRowId?: string | null;
      fromPdfSelectedRange?: { startIdx: number; endIdx: number } | null;
      fromWindowScrollY: number;
      sourceLabelKa: string;
      sourceLabelHe?: string;
      targetLabelKa?: string;
    }) => {
      const tr = TRACTATES.find((item) => item.id === selectedTractateId) || TRACTATES[0];
      const point: CitationReturnPoint = {
        id: `ret-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromRealm: activeRealm,
        fromTractateId: tr.id,
        fromTractateNameKa: tr.nameKa,
        fromTractateNameHe: tr.nameHe,
        fromDafId: selectedDafId,
        fromBookId: origin.fromBookId,
        fromBookNameKa: origin.fromBookNameKa,
        fromBookNameHe: origin.fromBookNameHe,
        fromChapter: origin.fromChapter,
        fromSectionId: origin.fromSectionId ?? null,
        fromSentenceId: origin.fromSentenceId ?? null,
        fromElementId: origin.fromElementId ?? null,
        fromPdfRowId: origin.fromPdfRowId ?? null,
        fromPdfSelectedRange: origin.fromPdfSelectedRange ?? null,
        fromWindowScrollY:
          typeof origin.fromWindowScrollY === 'number'
            ? origin.fromWindowScrollY
            : typeof window !== 'undefined'
              ? window.scrollY
              : 0,
        sourceLabelKa: origin.sourceLabelKa,
        sourceLabelHe: origin.sourceLabelHe,
        targetLabelKa: origin.targetLabelKa,
        timestamp: Date.now(),
      };
      setCitationReturnStack((prev) => [point, ...prev.slice(0, 14)]);
    },
    [activeRealm, selectedTractateId, selectedDafId]
  );

  const handleReturnToCitationOrigin = useCallback(() => {
    if (citationReturnStack.length === 0) return;
    const [top, ...rest] = citationReturnStack;
    setCitationReturnStack(rest);

    const targetRealm = (top.fromRealm as SacredRealmId) || 'talmud';
    setActiveRealm(targetRealm);

    if (targetRealm === 'talmud') {
      setSelectedSederId('all');
      setSelectedTractateId(top.fromTractateId);
      setSelectedDafId(top.fromDafId);
      const tr =
        TRACTATES.find((item) => item.id === top.fromTractateId) || TRACTATES[0];
      const instantBase = getCuratedOrDynamicDaf(
        tr.id,
        top.fromDafId,
        tr.nameHe,
        tr.nameKa
      );
      const instantComms = getBuiltinSefariaCommentaries(tr.id, top.fromDafId);
      setDafData({
        ...instantBase,
        allCommentaries:
          instantBase.allCommentaries && instantBase.allCommentaries.length > 0
            ? instantBase.allCommentaries
            : instantComms,
      });
    } else if (top.fromBookId) {
      setRealmTarget({ bookId: top.fromBookId, chapter: top.fromChapter || 1 });
    }

    const nowSeq = Date.now();
    setPendingReturnRestore({
      ...top,
      restoreTrigger: nowSeq,
      seq: nowSeq,
      pdfRowId: top.fromPdfRowId,
      pdfSelectedRange: top.fromPdfSelectedRange,
      sentenceId: top.fromSentenceId,
      elementId: top.fromElementId,
      windowScrollY: top.fromWindowScrollY,
      labelKa: top.sourceLabelKa,
    });

    const restoreExactDomPosition = () => {
      if (top.fromElementId) {
        const el = document.getElementById(top.fromElementId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
      if (top.fromSentenceId) {
        const sentEl = document.getElementById(`daf-sent-${top.fromSentenceId}`);
        if (sentEl) {
          sentEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedSentenceId(top.fromSentenceId);
          return;
        }
      }
      if (typeof top.fromWindowScrollY === 'number') {
        window.scrollTo({ top: top.fromWindowScrollY, behavior: 'smooth' });
      }
    };

    requestAnimationFrame(restoreExactDomPosition);
    setTimeout(restoreExactDomPosition, 180);
    setTimeout(restoreExactDomPosition, 420);
  }, [citationReturnStack]);
  const [isGlobeOpen, setIsGlobeOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('chavrutaRoom')?.trim()) return false;
    return !/[?&#]chavrutaRoom=[^&#\s]+/i.test(window.location.hash || '');
  });

  // Immediately warm-preload Smart Kacuna bundle and opening visual/audio assets on the 3D Orbs screen
  // so the very first tap displays the opening animation without waiting for a chunk or WebP download.
  useEffect(() => {
    if (!isGlobeOpen || typeof window === 'undefined') return;
    if (!isGenieMountedRef.current) {
      void import('./components/SmartKacunaGeniePrototype');
    }
    const preloadImages = [
      '/kacuna-v2-open.webp',
      '/kacuna-v2-idle.png',
      '/kacuna-v2-listen.webp',
      '/kacuna-v2-speak.webp',
    ];
    const imgs = preloadImages.map((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      return img;
    });
    const linkId = 'kacuna-open-webp-preload';
    if (!document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'preload';
      link.as = 'image';
      link.href = '/kacuna-v2-open.webp';
      document.head.appendChild(link);
    }
    if (typeof fetch === 'function') {
      void fetch('/tts-cache/kacuna-prompt.wav').catch(() => {
        // Best-effort cache warm
      });
    }
    return () => {
      imgs.length = 0;
    };
  }, [isGlobeOpen]);
  const [floatingSourceDafRequest, setFloatingSourceDafRequest] =
    useState<FloatingSourceDafRequest | null>(null);
  const [dafSefariaDrawerRequest, setDafSefariaDrawerRequest] =
    useState<DafSefariaDrawerRequest | null>(null);
  const [syncedRealmRefs, setSyncedRealmRefs] = useState<Record<string, ActiveSacredRefSnapshot>>(
    {}
  );
  const [sefariaSplitWidthPct, setSefariaSplitWidthPct] = useState<number>(() => {
    try {
      return sanitizeSefariaSplitWidthPct(localStorage.getItem(SEFARIA_SPLIT_WIDTH_STORAGE_KEY));
    } catch {
      return DEFAULT_SEFARIA_SPLIT_WIDTH_PCT;
    }
  });
  const sefariaSplitWidthPctRef = useRef<number>(sefariaSplitWidthPct);
  useEffect(() => {
    sefariaSplitWidthPctRef.current = sefariaSplitWidthPct;
  }, [sefariaSplitWidthPct]);
  const [isDraggingSefariaSplit, setIsDraggingSefariaSplit] = useState<boolean>(false);
  const sefariaFollowActiveTextRef = useRef<boolean>(false);
  const [sefariaFullDeepLink, setSefariaFullDeepLink] = useState<{
    ref: string;
    seq: number;
    returnRealm: SacredRealmId;
    returnLabelKa: string;
  } | null>(null);
  const [sefariaReturnTarget, setSefariaReturnTarget] = useState<{
    returnRealm: SacredRealmId;
    returnLabelKa: string;
  }>(() => {
    const saved = loadSefariaReturnTarget();
    if (saved && saved.returnRealm && saved.returnRealm !== 'sefaria-ka') {
      return {
        returnRealm: saved.returnRealm as SacredRealmId,
        returnLabelKa: saved.returnLabelKa,
      };
    }
    return {
      returnRealm: 'talmud',
      returnLabelKa: `${initialSessionInfo.trObj.nameKa.split(' (')[0]} ${initialSessionInfo.dafId}`,
    };
  });
  const prevNonSefariaRealmRef = useRef<SacredRealmId>('talmud');
  const [isLogoMenuOpen, setIsLogoMenuOpen] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isDedicationModalOpen, setIsDedicationModalOpen] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<RegisteredScholarUser | null>(() => {
    try {
      const saved = localStorage.getItem('talmud_registered_user_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [activeDedication, setActiveDedication] = useState<StudyDedicationItem>({
    id: 'ded-default',
    type: 'leilui-nishmat',
    typeLabelKa: 'სულის მოსამაღლებლად (לעילוי נשמת)',
    typeLabelHe: 'לעילוי נשמת',
    honoreeNameKa: 'მარან რავ ოვაдия იოსეფი ბენ გორჯია და ყველა წმინდა ცადიკი',
    honoreeNameHe: 'מרן עובדיה בן גורג׳יה זצוק״ל',
    sponsorNameKa: 'ბეთ-მიდრაშის საზოგადოება',
    noteKa: 'დღევანდელი სწავლა ეძღვნება სულის საოხად და მთელი ისრაელის კეთილდღეობისთვის.',
  });
  const [isOnlineStatus, setIsOnlineStatus] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineCachedCount, setOfflineCachedCount] = useState<number>(0);
  const [globalBottomSearchQuery, setGlobalBottomSearchQuery] = useState<string>('');
  const [bottomSearchMatchIndex, setBottomSearchMatchIndex] = useState<number>(0);
  const [topTractates30Days, setTopTractates30Days] = useState<TopTractateStat[]>(() =>
    getTopSearchedTractates30Days(5)
  );
  const [isBottomSearchFocused, setIsBottomSearchFocused] = useState<boolean>(false);
  const bottomSearchInputRef = useRef<HTMLInputElement>(null);

  // Dedicated Real-time Georgian Voice-to-Text state for Search Bar
  const [isRealtimeVoiceActive, setIsRealtimeVoiceActive] = useState<boolean>(false);
  const realtimeSpeechRecRef = useRef<any>(null);
  const kacunaSpeakingRef = useRef<boolean>(false);
  const kacunaLastSpeechEndedAtRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKacunaSpeaking = (event: Event) => {
      const speaking = Boolean((event as CustomEvent<{ speaking?: boolean }>).detail?.speaking);
      const wasSpeaking = kacunaSpeakingRef.current;
      kacunaSpeakingRef.current = speaking;
      if (speaking) {
        if (realtimeSpeechRecRef.current) {
          try {
            if (typeof realtimeSpeechRecRef.current.abort === 'function') {
              realtimeSpeechRecRef.current.abort();
            } else {
              realtimeSpeechRecRef.current.stop();
            }
          } catch {
            // ignore
          }
          realtimeSpeechRecRef.current = null;
          setIsRealtimeVoiceActive(false);
        }
      } else if (wasSpeaking) {
        kacunaLastSpeechEndedAtRef.current = Date.now();
      }
    };
    window.addEventListener('talmud-kacuna-speaking-state', handleKacunaSpeaking);
    return () => {
      window.removeEventListener('talmud-kacuna-speaking-state', handleKacunaSpeaking);
    };
  }, []);

  const handleToggleRealtimeVoiceSearch = useCallback(() => {
    if (isRealtimeVoiceActive && realtimeSpeechRecRef.current) {
      try {
        realtimeSpeechRecRef.current.stop();
      } catch {
        // ignore
      }
      realtimeSpeechRecRef.current = null;
      setIsRealtimeVoiceActive(false);
      return;
    }

    if (typeof window === 'undefined') return;
    const win = window as any;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'ka-GE'; // Real-time Georgian voice-to-text
      rec.continuous = true;
      rec.interimResults = true;

      // Expand bottom drawer so user sees search bar live
      setIsGlobalBottomSheetOpen(true);
      setIsBottomSearchFocused(true);

      rec.onresult = (event: any) => {
        // Ignore global search mic results while Smart Rabbi TTS is speaking or within echo window.
        if (
          kacunaSpeakingRef.current ||
          (kacunaLastSpeechEndedAtRef.current > 0 &&
            Date.now() - kacunaLastSpeechEndedAtRef.current <
              Math.max(POST_SPEECH_COOLDOWN_MS, ECHO_GUARD_WINDOW_MS))
        ) {
          return;
        }
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = 0; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript + ' ';
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        const text = (finalTranscript + interimTranscript).trim();
        if (text) {
          setGlobalBottomSearchQuery(text);
          setSearchHighlightQuery(text);
        }
      };

      rec.onerror = () => {
        setIsRealtimeVoiceActive(false);
        realtimeSpeechRecRef.current = null;
      };

      rec.onend = () => {
        setIsRealtimeVoiceActive(false);
        realtimeSpeechRecRef.current = null;
      };

      rec.start();
      realtimeSpeechRecRef.current = rec;
      setIsRealtimeVoiceActive(true);
    } catch {
      setIsRealtimeVoiceActive(false);
    }
  }, [isRealtimeVoiceActive]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !e.repeat &&
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        (e.code === 'KeyS' || e.key.toLowerCase() === 's')
      ) {
        e.preventDefault();
        handleToggleRealtimeVoiceSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleRealtimeVoiceSearch]);

  const parseDirectBottomDafQuery = useCallback(
    (rawQuery: string): { tractate: (typeof TRACTATES)[number]; dafId: string } | null => {
      const cleaned = rawQuery.trim().replace(/\s+/g, ' ');
      if (!cleaned) return null;

      // Match bare daf like "24b", "5a", "12" on the currently open tractate
      const bareMatch = cleaned.match(/^(\d{1,3})\s*([abAB]|[:.])?$/);
      if (bareMatch) {
        const dafNum = parseInt(bareMatch[1], 10);
        const rawSide = (bareMatch[2] || 'a').toLowerCase();
        const side = rawSide === 'b' || rawSide === ':' ? 'b' : 'a';
        const activeTr = TRACTATES.find((tr) => tr.id === selectedTractateId) || TRACTATES[0];
        if (activeTr && dafNum >= 2 && dafNum <= activeTr.lastDaf) {
          return { tractate: activeTr, dafId: `${dafNum}${side}` };
        }
      }

      // Match "tractate daf" like "შაბათი 21b", "ברכות 5a", "berakhot 12:"
      const combinedMatch = cleaned.match(/^(.+?)\s+(\d{1,3})\s*([abAB]|[:.])?$/);
      if (combinedMatch) {
        const trPart = combinedMatch[1].trim().toLowerCase();
        const trPartRaw = combinedMatch[1].trim();
        const dafNum = parseInt(combinedMatch[2], 10);
        const rawSide = (combinedMatch[3] || 'a').toLowerCase();
        const side = rawSide === 'b' || rawSide === ':' ? 'b' : 'a';
        const matchedTr = TRACTATES.find(
          (tr) =>
            tr.nameKa.toLowerCase().includes(trPart) ||
            tr.nameEn.toLowerCase().includes(trPart) ||
            tr.nameHe.includes(trPartRaw)
        );
        if (matchedTr && dafNum >= 2 && dafNum <= matchedTr.lastDaf) {
          return { tractate: matchedTr, dafId: `${dafNum}${side}` };
        }
      }
      return null;
    },
    [selectedTractateId]
  );

  const bottomSearchInstantData = useMemo(() => {
    const qRaw = globalBottomSearchQuery.trim();
    if (!qRaw) {
      return {
        directDafTarget: null as { tractate: (typeof TRACTATES)[number]; dafId: string } | null,
        matchedTractates: [] as (typeof TRACTATES)[number][],
        matchedSentences: [] as TalmudSentence[],
      };
    }
    const qLower = qRaw.toLowerCase();
    const directDafTarget = parseDirectBottomDafQuery(qRaw);
    const matchedTractates = TRACTATES.filter(
      (tr) =>
        tr.nameKa.toLowerCase().includes(qLower) ||
        tr.nameHe.includes(qRaw) ||
        tr.nameEn.toLowerCase().includes(qLower)
    ).slice(0, 5);
    const matchedSentences = [
      ...(dafData.mishnah || []),
      ...(dafData.gemara || []),
      ...(dafData.rashi || []),
      ...(dafData.tosafot || []),
    ]
      .filter(
        (s) =>
          (s.translationKa || '').toLowerCase().includes(qLower) ||
          (s.hebrewText || '').includes(qRaw)
      )
      .slice(0, 20);
    return { directDafTarget, matchedTractates, matchedSentences };
  }, [globalBottomSearchQuery, dafData, parseDirectBottomDafQuery]);

  const handleStepBottomSearchMatch = useCallback(
    (dir: 'prev' | 'next') => {
      const list = bottomSearchInstantData.matchedSentences;
      if (!list.length) return;
      const nextIdx =
        dir === 'next'
          ? (bottomSearchMatchIndex + 1) % list.length
          : (bottomSearchMatchIndex - 1 + list.length) % list.length;
      setBottomSearchMatchIndex(nextIdx);
      const target = list[nextIdx];
      if (target) {
        setHighlightedSentenceId(target.id);
        const anchorEl = document.getElementById('talmud-daf-folio-anchor');
        if (anchorEl) {
          anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [bottomSearchInstantData.matchedSentences, bottomSearchMatchIndex]
  );

  const handleExecuteSearch = useCallback(() => {
    const q = globalBottomSearchQuery.trim();
    if (!q) {
      bottomSearchInputRef.current?.focus();
      return;
    }
    setSearchHighlightQuery(q);

    if (activeRealm === 'torah') {
      setIsGlobalBottomSheetOpen(false);
      dispatchTorahCmd({ type: 'open-search', query: q });
      return;
    }

    // 1. Direct daf or "tractate + daf" query (e.g. "24b", "შაბათი 21b", "ברכות 5a")
    const directTarget = parseDirectBottomDafQuery(q);
    if (directTarget) {
      recordTractateSearch(directTarget.tractate.id);
      setTopTractates30Days(getTopSearchedTractates30Days(5));
      if (activeRealm !== 'talmud') navigateRealm('talmud');
      setSelectedTractateId(directTarget.tractate.id);
      setSelectedDafId(directTarget.dafId);
      setGlobalBottomSearchQuery('');
      setBottomSearchMatchIndex(0);
      setIsGlobalBottomSheetOpen(false);
      return;
    }

    // 2. Check if matching any tractate name
    const matchTr = TRACTATES.find(
      (tr) =>
        tr.nameKa.toLowerCase().includes(q.toLowerCase()) ||
        tr.nameHe.includes(q) ||
        tr.nameEn.toLowerCase().includes(q.toLowerCase())
    );
    if (matchTr) {
      recordTractateSearch(matchTr.id);
      setTopTractates30Days(getTopSearchedTractates30Days(5));
      if (activeRealm !== 'talmud') navigateRealm('talmud');
      if (matchTr.id !== selectedTractateId) {
        setSelectedTractateId(matchTr.id);
        setSelectedDafId('2a');
      }
      setGlobalBottomSearchQuery('');
      setBottomSearchMatchIndex(0);
      setIsGlobalBottomSheetOpen(false);
      return;
    }

    // 3. Check if matching any sentence on current daf
    const matchSent = bottomSearchInstantData.matchedSentences[0];
    if (matchSent) {
      setBottomSearchMatchIndex(0);
      setHighlightedSentenceId(matchSent.id);
      setIsGlobalBottomSheetOpen(false);
      const anchorEl = document.getElementById('talmud-daf-folio-anchor');
      if (anchorEl) {
        anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    // 4. If no local match, forward the query directly to full Shas search
    setIsGlobalBottomSheetOpen(false);
    window.dispatchEvent(
      new CustomEvent('talmud-open-shas-search', { detail: { query: q } })
    );
  }, [
    globalBottomSearchQuery,
    selectedTractateId,
    activeRealm,
    dispatchTorahCmd,
    parseDirectBottomDafQuery,
    bottomSearchInstantData.matchedSentences,
  ]);

  useEffect(() => {
    return () => {
      if (realtimeSpeechRecRef.current) {
        try {
          realtimeSpeechRecRef.current.stop();
        } catch {
          // ignore
        }
        realtimeSpeechRecRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const syncOfflineCount = async () => {
      await pruneStaleOfflineCache();
      const st = await getAllOfflineStorageStats();
      setOfflineCachedCount(st.totalDapimCount);
    };
    void syncOfflineCount();
    const onOnline = () => setIsOnlineStatus(true);
    const onOffline = () => setIsOnlineStatus(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('talmud-offline-updated', syncOfflineCount);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('talmud-offline-updated', syncOfflineCount);
    };
  }, []);

  // Cache of the active Mishnah at the end of each Daf (keyed by `${tractateId}:${dafId}`)
  const activeMishnahByDafRef = useRef<Record<string, TalmudSentence[]>>({});

  const isDark = theme === 'sanctuary-3d' || theme === 'royal-sapphire';
  const colorPalette = settings.colorPalette === 'classic-sapphire' ? 'classic-sapphire' : 'graphite-gold';
  const isClassicPalette = colorPalette === 'classic-sapphire';
  const t = UI_STRINGS[uiLang] || UI_STRINGS.ka;

  const cycleNextTheme = useCallback(() => {
    setTheme((prev) => {
      const isCurrentlyDark = prev === 'sanctuary-3d' || prev === 'royal-sapphire';
      return isCurrentlyDark ? 'parchment-day' : 'sanctuary-3d';
    });
  }, []);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    if (typeof next.dafFontSizeScale === 'number') {
      setDafFontSizeScale(next.dafFontSizeScale);
    }
    if (next.uiLang !== uiLang) {
      setUiLang(next.uiLang);
    }
    if (next.translationEngine === 'google' || next.translationEngine === 'ai') {
      setTranslationEngine(next.translationEngine);
    }
    try {
      localStorage.setItem('talmud_app_settings_v2', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleChangeDafFontSizeScale = useCallback((nextScale: number) => {
    const clamped = Math.max(70, Math.min(500, Math.round(nextScale)));
    setDafFontSizeScale(clamped);
    setSettings((prev) => {
      const updated = { ...prev, dafFontSizeScale: clamped };
      try {
        localStorage.setItem('talmud_app_settings_v2', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, []);

  const handleToggleKacunaAutoSpeak = useCallback(() => {
    setSettings((prev) => {
      const updated = {
        ...prev,
        enableKacunaAutoSpeak: !(prev.enableKacunaAutoSpeak ?? false),
      };
      try {
        localStorage.setItem('talmud_app_settings_v2', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, []);

  const handleToggleSettingFlag = useCallback(
    (
      key:
        | 'enableDhInteractionDimming'
        | 'enableInPlaceCommentaryPopup'
        | 'enableHoverTooltips'
    ) => {
      setSettings((prev) => {
        const updated = {
          ...prev,
          [key]: !Boolean(prev[key]),
        };
        try {
          localStorage.setItem('talmud_app_settings_v2', JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
    },
    []
  );

  // Live 3D/Canvas and Font Zoom synchronization state
  const [liveTalmudZoomScale, setLiveTalmudZoomScale] = useState<number>(1);

  useEffect(() => {
    const onZoomState = (e: Event) => {
      const detail = (e as CustomEvent<{ scale?: number }>).detail;
      if (detail && typeof detail.scale === 'number') {
        setLiveTalmudZoomScale(detail.scale);
      }
    };
    window.addEventListener('talmud-zoom-state-change', onZoomState);
    return () => window.removeEventListener('talmud-zoom-state-change', onZoomState);
  }, []);

  const handleStepZoomIn = useCallback(() => {
    if (activeRealm === 'torah') {
      dispatchTorahCmd({ type: 'zoom-step', delta: 0.15 });
    }
    window.dispatchEvent(
      new CustomEvent('talmud-zoom-step', {
        detail: { delta: 0.15 },
      })
    );
    handleChangeDafFontSizeScale(dafFontSizeScale + 6);
  }, [activeRealm, dispatchTorahCmd, dafFontSizeScale, handleChangeDafFontSizeScale]);

  const handleStepZoomOut = useCallback(() => {
    if (activeRealm === 'torah') {
      dispatchTorahCmd({ type: 'zoom-step', delta: -0.15 });
    }
    window.dispatchEvent(
      new CustomEvent('talmud-zoom-step', {
        detail: { delta: -0.15 },
      })
    );
    handleChangeDafFontSizeScale(dafFontSizeScale - 6);
  }, [activeRealm, dispatchTorahCmd, dafFontSizeScale, handleChangeDafFontSizeScale]);

  const handleResetZoomScale = useCallback(() => {
    if (activeRealm === 'torah') {
      dispatchTorahCmd({ type: 'zoom-reset' });
    }
    window.dispatchEvent(new CustomEvent('talmud-reset-zoom'));
    handleChangeDafFontSizeScale(100);
    setLiveTalmudZoomScale(1);
  }, [activeRealm, dispatchTorahCmd, handleChangeDafFontSizeScale]);

  useEffect(() => {
    writePreference('talmud_theme_3d', theme);
  }, [theme]);

  useEffect(() => {
    writePreference('talmud_ui_lang', uiLang);
    document.documentElement.lang = uiLang;
    setSettings((prev) => {
      const updated = { ...prev, uiLang };
      try {
        localStorage.setItem('talmud_app_settings_v2', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, [uiLang]);

  // Dynamic Header & Bottom Navigation Bar visibility synchronized with scrolling
  const [hideBarsOnScroll, setHideBarsOnScroll] = useState<boolean>(false);
  const hideBarsOnScrollRef = useRef<boolean>(false);
  hideBarsOnScrollRef.current = hideBarsOnScroll;
  const [isDafSearchOpen, setIsDafSearchOpen] = useState<boolean>(false);
  const isDafSearchOpenRef = useRef<boolean>(false);
  const [isGazeHudOpen, setIsGazeHudOpen] = useState<boolean>(false);
  const isGazeHudOpenRef = useRef<boolean>(false);
  const [isAudioSyncOpen, setIsAudioSyncOpen] = useState<boolean>(false);
  const isAudioSyncOpenRef = useRef<boolean>(false);
  const [isChavrutaDrawerOpen, setIsChavrutaDrawerOpen] = useState<boolean>(false);
  const [isChavrutaSplitActive, setIsChavrutaSplitActive] = useState<boolean>(false);
  const [isAiChavrutaOpen, setIsAiChavrutaOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('chavrutaRoom')?.trim()) return true;
    return /[?&#]chavrutaRoom=[^&#\s]+/i.test(window.location.hash || '');
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const hasInvite =
      Boolean(params.get('chavrutaRoom')?.trim()) ||
      /[?&#]chavrutaRoom=[^&#\s]+/i.test(window.location.hash || '');
    if (hasInvite) {
      setIsGlobeOpen(false);
      setIsAiChavrutaOpen(true);
    }
  }, []);
  const [isAiChavrutaFloating, setIsAiChavrutaFloating] = useState<boolean>(false);
  const [isAiChavrutaWide, setIsAiChavrutaWide] = useState<boolean>(false);
  const [aiChavrutaRatio, setAiChavrutaRatio] = useState<number>(() => loadChavrutaSplitRatio());
  const [isDraggingAiSplit, setIsDraggingAiSplit] = useState<boolean>(false);
  const [mobileChavrutaRatio, setMobileChavrutaRatio] = useState<number>(() =>
    loadChavrutaMobileSplitRatio()
  );
  const [isDraggingMobileSplit, setIsDraggingMobileSplit] = useState<boolean>(false);
  const [isMobileRoomCollapsed, setIsMobileRoomCollapsed] = useState<boolean>(false);
  const aiSplitContainerRef = useRef<HTMLDivElement | null>(null);
  const aiSplitRatioRef = useRef<number>(aiChavrutaRatio);
  aiSplitRatioRef.current = aiChavrutaRatio;
  const mobileChavrutaRatioRef = useRef<number>(mobileChavrutaRatio);
  mobileChavrutaRatioRef.current = mobileChavrutaRatio;
  const aiPrevCompactRatioRef = useRef<number>(aiChavrutaRatio);
  const [globalChavrutaContext, setGlobalChavrutaContext] = useState<ChavrutaPassageContext | null>(
    () => getLatestChavrutaContext()
  );
  const [isDesktopSplitViewport, setIsDesktopSplitViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [mobileSplitTopOffset, setMobileSplitTopOffset] = useState<number>(56);
  const topHeaderRef = useRef<HTMLElement | null>(null);
  const [topHeaderDragOffsetY, setTopHeaderDragOffsetY] = useState<number>(0);
  const topHeaderSwipeRef = useRef<{
    startY: number;
    startX: number;
    lastY: number;
    source: 'pointer' | 'touch';
    axisLocked: 'x' | 'y' | null;
    didSwipe: boolean;
    hiddenAtStart: boolean;
  } | null>(null);
  const suppressTopHeaderHandleClickRef = useRef<{ expiresAt: number; sourceHidden: boolean } | null>(
    null
  );
  const [dockSplitStyle, setDockSplitStyle] = useState<{ left: number; width: number } | null>(null);
  const hideBarsBeforeSearchRef = useRef<boolean>(false);
  const [isScrolledCompact, setIsScrolledCompact] = useState<boolean>(false);
  const lastScrollPosRef = useRef<Map<EventTarget, number>>(new Map());
  const scrollDeltaAccumRef = useRef<number>(0);
  const manualRevealLockUntilRef = useRef<number>(0);
  const touchStartYRef = useRef<number | null>(null);
  const isGlobeOpenRef = useRef<boolean>(isGlobeOpen);
  isGlobeOpenRef.current = isGlobeOpen;
  const activeRealmRef = useRef<SacredRealmId>(activeRealm);
  activeRealmRef.current = activeRealm;

  const startTopHeaderSwipe = useCallback(
    (y: number, x: number, source: 'pointer' | 'touch', target: EventTarget | null) => {
      if (topHeaderSwipeRef.current && topHeaderSwipeRef.current.source !== source) return;
      const startedInGroove = Boolean(
        (target as HTMLElement | null)?.closest?.('[data-top-header-scroll="true"]')
      );
      topHeaderSwipeRef.current = {
        startY: y,
        startX: x,
        lastY: y,
        source,
        axisLocked: null,
        didSwipe: false,
        hiddenAtStart: hideBarsOnScrollRef.current,
      };
      if (startedInGroove) {
        topHeaderSwipeRef.current.axisLocked = null;
      }
    },
    []
  );

  const moveTopHeaderSwipe = useCallback(
    (y: number, x: number, source: 'pointer' | 'touch', target?: EventTarget | null) => {
      const st = topHeaderSwipeRef.current;
      if (!st || st.source !== source) return;
      st.lastY = y;
      const dy = y - st.startY;
      const dx = x - st.startX;
      if (st.axisLocked === null && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
        const startedInGroove = Boolean(
          (target as HTMLElement | null)?.closest?.('[data-top-header-scroll="true"]')
        );
        if (startedInGroove && Math.abs(dx) > Math.abs(dy) * 1.15) {
          st.axisLocked = 'x';
          return;
        }
        if (Math.abs(dy) >= Math.abs(dx)) {
          st.axisLocked = 'y';
          st.didSwipe = true;
        }
      }
      if (st.axisLocked === 'y') {
        if (!st.hiddenAtStart) {
          setTopHeaderDragOffsetY(dy <= 0 ? Math.max(-72, dy) : Math.min(18, dy * 0.35));
        } else {
          setTopHeaderDragOffsetY(Math.max(0, Math.min(48, dy)));
        }
      }
    },
    []
  );

  const endTopHeaderSwipe = useCallback(
    (y: number | undefined, source: 'pointer' | 'touch') => {
      const st = topHeaderSwipeRef.current;
      if (!st || st.source !== source) return;
      const finalY = typeof y === 'number' && !Number.isNaN(y) ? y : st.lastY;
      const dy = finalY - st.startY;
      if (st.axisLocked !== 'x' && (st.didSwipe || Math.abs(dy) >= 22)) {
        suppressTopHeaderHandleClickRef.current = {
          expiresAt: Date.now() + 90,
          sourceHidden: st.hiddenAtStart,
        };
        if (!st.hiddenAtStart && dy <= -20) {
          setHideBarsOnScroll(true);
        } else if (st.hiddenAtStart && dy >= 18) {
          setHideBarsOnScroll(false);
        }
      }
      topHeaderSwipeRef.current = null;
      setTopHeaderDragOffsetY(0);
    },
    []
  );

  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent) => {
      if (topHeaderSwipeRef.current?.source === 'pointer') {
        moveTopHeaderSwipe(e.clientY, e.clientX, 'pointer', e.target);
      }
    };
    const onWinPointerUp = (e: PointerEvent) => {
      if (topHeaderSwipeRef.current?.source === 'pointer') {
        endTopHeaderSwipe(e.clientY, 'pointer');
      }
    };
    const onWinPointerCancel = () => {
      if (topHeaderSwipeRef.current?.source === 'pointer') {
        topHeaderSwipeRef.current = null;
        setTopHeaderDragOffsetY(0);
      }
    };
    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [moveTopHeaderSwipe, endTopHeaderSwipe]);

  useEffect(() => {
    const syncTopDrawerBars = (wasAnyOpen: boolean, isAnyOpen: boolean) => {
      if (!wasAnyOpen && isAnyOpen) {
        hideBarsBeforeSearchRef.current = hideBarsOnScrollRef.current;
      } else if (wasAnyOpen && !isAnyOpen) {
        scrollDeltaAccumRef.current = 0;
        touchStartYRef.current = null;
        setHideBarsOnScroll(hideBarsBeforeSearchRef.current);
      }
    };
    const onDafSearchState = (e: Event) => {
      const nextOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open);
      if (nextOpen === isDafSearchOpenRef.current) return;
      const wasAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      isDafSearchOpenRef.current = nextOpen;
      setIsDafSearchOpen(nextOpen);
      const isAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      syncTopDrawerBars(wasAny, isAny);
    };
    const onGazeHudState = (e: Event) => {
      const nextOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open);
      if (nextOpen === isGazeHudOpenRef.current) return;
      const wasAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      isGazeHudOpenRef.current = nextOpen;
      setIsGazeHudOpen(nextOpen);
      const isAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      syncTopDrawerBars(wasAny, isAny);
    };
    const onAudioSyncState = (e: Event) => {
      const nextOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open);
      if (nextOpen === isAudioSyncOpenRef.current) return;
      const wasAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      isAudioSyncOpenRef.current = nextOpen;
      setIsAudioSyncOpen(nextOpen);
      const isAny =
        isDafSearchOpenRef.current || isGazeHudOpenRef.current || isAudioSyncOpenRef.current;
      syncTopDrawerBars(wasAny, isAny);
    };
    const onChavrutaDrawerState = (e: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean; splitView?: boolean }>).detail;
      setIsChavrutaDrawerOpen(Boolean(detail?.open));
      setIsChavrutaSplitActive(Boolean(detail?.splitView));
    };
    const onAiChavrutaState = (e: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      setIsAiChavrutaOpen(Boolean(detail?.open));
    };
    const onGlobalToggleAiChavruta = (e: Event) => {
      const requested = (e as CustomEvent<{ open?: boolean }>).detail?.open;
      setIsAiChavrutaOpen((prev) => {
        const next = typeof requested === 'boolean' ? requested : !prev;
        if (!next) setIsAiChavrutaFloating(false);
        return next;
      });
    };
    const onGlobalChavrutaContextUpdate = (e: Event) => {
      const detail = (e as CustomEvent<ChavrutaPassageContext>).detail;
      if (detail && detail.folioLabel) {
        setGlobalChavrutaContext(detail);
      }
    };
    const onViewportResize = () => {
      setIsDesktopSplitViewport(window.innerWidth >= 768);
      const width = aiSplitContainerRef.current?.getBoundingClientRect().width ?? 0;
      if (width > 0 && window.innerWidth >= 768) {
        setAiChavrutaRatio((prev) => {
          const next = clampChavrutaSplitRatio(prev, width);
          if (Math.abs(next - prev) > 0.001) {
            saveChavrutaSplitRatio(next);
          }
          return next;
        });
      }
    };
    window.addEventListener('talmud-daf-search-state', onDafSearchState);
    window.addEventListener('talmud-gaze-hud-state', onGazeHudState);
    window.addEventListener('talmud-audio-sync-state', onAudioSyncState);
    window.addEventListener('talmud-chavruta-drawer-state', onChavrutaDrawerState);
    window.addEventListener('talmud-ai-chavruta-state', onAiChavrutaState);
    window.addEventListener('talmud-toggle-ai-chavruta', onGlobalToggleAiChavruta);
    window.addEventListener(GLOBAL_CHAVRUTA_CONTEXT_EVENT, onGlobalChavrutaContextUpdate);
    window.addEventListener('resize', onViewportResize, { passive: true });
    return () => {
      window.removeEventListener('talmud-daf-search-state', onDafSearchState);
      window.removeEventListener('talmud-gaze-hud-state', onGazeHudState);
      window.removeEventListener('talmud-audio-sync-state', onAudioSyncState);
      window.removeEventListener('talmud-chavruta-drawer-state', onChavrutaDrawerState);
      window.removeEventListener('talmud-ai-chavruta-state', onAiChavrutaState);
      window.removeEventListener('talmud-toggle-ai-chavruta', onGlobalToggleAiChavruta);
      window.removeEventListener(GLOBAL_CHAVRUTA_CONTEXT_EVENT, onGlobalChavrutaContextUpdate);
      window.removeEventListener('resize', onViewportResize);
    };
  }, []);

  useEffect(() => {
    if (!isDraggingAiSplit && !isDraggingMobileSplit) return;
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;
    let pendingCoord: number | null = null;

    const flush = () => {
      rafId = null;
      if (pendingCoord === null) return;
      const rect = aiSplitContainerRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (isDraggingAiSplit && rect.width > 0) {
        const nextRatio = clampChavrutaSplitRatio((pendingCoord - rect.left) / rect.width, rect.width);
        aiSplitRatioRef.current = nextRatio;
        setAiChavrutaRatio(nextRatio);
      } else if (isDraggingMobileSplit && rect.height > 0) {
        const nextRatio = clampChavrutaMobileSplitRatio((pendingCoord - rect.top) / rect.height);
        mobileChavrutaRatioRef.current = nextRatio;
        setMobileChavrutaRatio(nextRatio);
      }
    };

    const onWindowMove = (e: PointerEvent) => {
      pendingCoord = isDraggingAiSplit ? e.clientX : e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const finishDrag = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (isDraggingAiSplit) {
        setIsDraggingAiSplit(false);
        saveChavrutaSplitRatio(aiSplitRatioRef.current);
      }
      if (isDraggingMobileSplit) {
        setIsDraggingMobileSplit(false);
        saveChavrutaMobileSplitRatio(mobileChavrutaRatioRef.current);
      }
    };

    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [isDraggingAiSplit, isDraggingMobileSplit]);

  const handleToggleGlobalAiChavrutaWide = useCallback(() => {
    const width = aiSplitContainerRef.current?.getBoundingClientRect().width ?? 0;
    setIsAiChavrutaWide((prev) => {
      const nextWide = !prev;
      if (nextWide) {
        aiPrevCompactRatioRef.current = aiSplitRatioRef.current;
        const target = clampChavrutaSplitRatio(CHAVRUTA_SPLIT_WIDE_RATIO, width);
        setAiChavrutaRatio(target);
        saveChavrutaSplitRatio(target);
      } else {
        const restored = clampChavrutaSplitRatio(aiPrevCompactRatioRef.current, width);
        setAiChavrutaRatio(restored);
        saveChavrutaSplitRatio(restored);
      }
      return nextWide;
    });
  }, []);

  const resolvedGlobalChavrutaContext = useMemo<ChavrutaPassageContext>(() => {
    if (globalChavrutaContext && globalChavrutaContext.realmId === activeRealm) {
      return globalChavrutaContext;
    }
    if (activeRealm === 'talmud') {
      const tr = TRACTATES.find((t) => t.id === selectedTractateId) || TRACTATES[0];
      const cleanName = (tr?.nameKa || selectedTractateId).split(' (')[0].trim();
      return {
        realmId: 'talmud',
        folioLabel: `${cleanName} ${selectedDafId}`,
        tractateId: selectedTractateId,
        dafId: selectedDafId,
        tractateNameHe: tr?.nameHe,
        tractateNameKa: cleanName,
        marginalia: [],
      };
    }
    if (activeRealm === 'tur') {
      const turBook = TUR_BOOKS.find((b) => b.id === turBookId) || TUR_BOOKS[0];
      return {
        realmId: 'tur',
        folioLabel: `${turBook?.nameKa || 'Tur'} ${turSiman}`,
        tractateId: turBook?.id || 'tur',
        dafId: String(turSiman),
        tractateNameHe: turBook?.nameHe,
        tractateNameKa: turBook?.nameKa || 'טורי',
        marginalia: [],
      };
    }
    const realmMeta = SACRED_REALMS.find((r) => r.id === activeRealm);
    return {
      realmId: activeRealm,
      folioLabel: realmMeta?.titleKa || activeRealm,
      tractateId: activeRealm,
      dafId: String(realmTarget.chapter || 1),
      tractateNameHe: realmMeta?.titleHe,
      tractateNameKa: realmMeta?.titleKa || activeRealm,
      marginalia: [],
    };
  }, [
    globalChavrutaContext,
    activeRealm,
    selectedTractateId,
    selectedDafId,
    turBookId,
    turSiman,
    realmTarget.chapter,
  ]);

  const isSefariaRightSplitActive =
    Boolean(dafSefariaDrawerRequest) &&
    isDesktopSplitViewport &&
    activeRealm !== 'sefaria-ka' &&
    !isGlobeOpen;

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !isDesktopSplitViewport ||
      isGlobeOpen ||
      activeRealm === 'sefaria-ka'
    ) {
      setDockSplitStyle(null);
      return;
    }
    let observedDafEl: HTMLElement | null = null;
    let observedGlobalEl: HTMLElement | null = null;
    let observedContainerEl: HTMLElement | null = null;
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measureMainTextPane()) : null;

    const resolveMainTextPane = (): HTMLElement | null => {
      const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
      const dafPane = document.querySelector(
        '#talmud-daf-folio-anchor [data-daf-split-pane="true"]'
      ) as HTMLElement | null;
      if (dafPane) {
        const dafRect = dafPane.getBoundingClientRect();
        if (dafRect.width > 200 && dafRect.width < vw * 0.88) {
          return dafPane;
        }
      }
      const globalPane = document.querySelector(
        '[data-global-realm-pane="true"]'
      ) as HTMLElement | null;
      if (globalPane) {
        const globalRect = globalPane.getBoundingClientRect();
        if (globalRect.width > 200 && globalRect.width < vw * 0.88) {
          return globalPane;
        }
      }
      return null;
    };

    const syncObservedElements = () => {
      if (!ro) return;
      const nextDaf = document.querySelector(
        '#talmud-daf-folio-anchor [data-daf-split-pane="true"]'
      ) as HTMLElement | null;
      if (nextDaf !== observedDafEl) {
        if (observedDafEl) ro.unobserve(observedDafEl);
        observedDafEl = nextDaf;
        if (observedDafEl) ro.observe(observedDafEl);
      }
      const nextGlobal = document.querySelector(
        '[data-global-realm-pane="true"]'
      ) as HTMLElement | null;
      if (nextGlobal !== observedGlobalEl) {
        if (observedGlobalEl) ro.unobserve(observedGlobalEl);
        observedGlobalEl = nextGlobal;
        if (observedGlobalEl) ro.observe(observedGlobalEl);
      }
      const nextContainer = aiSplitContainerRef.current;
      if (nextContainer !== observedContainerEl) {
        if (observedContainerEl) ro.unobserve(observedContainerEl);
        observedContainerEl = nextContainer;
        if (observedContainerEl) ro.observe(observedContainerEl);
      }
    };

    const measureMainTextPane = () => {
      syncObservedElements();
      const paneEl = resolveMainTextPane();
      if (!paneEl) {
        setDockSplitStyle(null);
        return;
      }
      const rect = paneEl.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
      if (rect.width > 200 && rect.width < vw * 0.88) {
        const nextLeft = Math.round(rect.left);
        const nextWidth = Math.round(rect.width);
        setDockSplitStyle((prev) =>
          prev && prev.left === nextLeft && prev.width === nextWidth
            ? prev
            : { left: nextLeft, width: nextWidth }
        );
      } else {
        setDockSplitStyle(null);
      }
    };
    measureMainTextPane();
    const raf = window.requestAnimationFrame(measureMainTextPane);
    const settleTimer = window.setTimeout(measureMainTextPane, 90);
    window.addEventListener('resize', measureMainTextPane, { passive: true });
    const anchorEl = document.getElementById('talmud-daf-folio-anchor') || document.body;
    const mo =
      anchorEl && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(measureMainTextPane)
        : null;
    if (mo && anchorEl) {
      mo.observe(anchorEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'style',
          'data-chavruta-split-view',
          'data-daf-split-pane',
          'data-global-realm-pane',
          'data-sefaria-split-pane',
          'data-perush-chavruta-split-pane',
        ],
      });
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', measureMainTextPane);
      mo?.disconnect();
      ro?.disconnect();
    };
  }, [
    isDesktopSplitViewport,
    isChavrutaSplitActive,
    isAiChavrutaOpen,
    isAiChavrutaFloating,
    isSefariaRightSplitActive,
    sefariaSplitWidthPct,
    isGlobeOpen,
    activeRealm,
    selectedTractateId,
    selectedDafId,
    aiChavrutaRatio,
  ]);

  const handleRevealBothBars = useCallback(() => {
    manualRevealLockUntilRef.current = Date.now() + 900;
    scrollDeltaAccumRef.current = 0;
    touchStartYRef.current = null;
    hideBarsBeforeSearchRef.current = false;
    setHideBarsOnScroll(false);
    setIsScrolledCompact(false);
  }, []);

  const getRealmReturnLabelKa = useCallback(
    (realmId: SacredRealmId, tractateNameKa: string, dafId: string): string => {
      if (realmId === 'talmud') {
        return `${tractateNameKa.split(' (')[0]} ${dafId}`;
      }
      const found = SACRED_REALMS.find((r) => r.id === realmId);
      if (found?.nameKa) return found.nameKa;
      if (realmId === 'calendar') return 'კალენდარი';
      if (realmId === 'blessings') return 'ყოველდღიური კურთხევები';
      if (realmId === 'daily-halakhot') return 'ყოველდღიური 2 ჰალახა';
      return 'მთავარი ინტერფეისი';
    },
    []
  );

  const flushCurrentDafSnapshot = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (activeRealmRef.current !== 'talmud' || isGlobeOpenRef.current) return;
    const trId = selectedTractateIdRef.current;
    const dId = selectedDafIdRef.current;
    const currentKey = `${trId}:${dId}`;
    if ((window as any).__talmudRestoringLastSessionScroll === currentKey) return;
    const scrollY = Math.max(0, Math.round(window.scrollY || document.documentElement.scrollTop || 0));
    const folioEl = document.getElementById('talmud-daf-folio-anchor');
    const folioScrollTop = folioEl ? Math.max(0, Math.round(folioEl.scrollTop)) : 0;
    const folioMax = folioEl ? Math.max(1, folioEl.scrollHeight - folioEl.clientHeight) : 1;
    const folioRatio = folioEl ? Number(Math.min(1, Math.max(0, folioEl.scrollTop / folioMax)).toFixed(4)) : 0;
    const snapOut: Record<string, any> = {};
    window.dispatchEvent(new CustomEvent('talmud-view-snapshot', { detail: { out: snapOut } }));
    const existing = loadLastDafStateIfMatches(trId, dId);
    const hasTransform = typeof snapOut.scale === 'number' && Number.isFinite(snapOut.scale);
    patchLastDafState(trId, dId, {
      scrollY,
      folioScrollTop,
      folioRatio,
      isDafFullViewport: isDafMobileFullscreenRef.current,
      transform: hasTransform
        ? {
            scale: snapOut.scale,
            panX: Number(snapOut.panX) || 0,
            panY: Number(snapOut.panY) || 0,
            tiltX: Number(snapOut.tiltX) || 0,
            tiltY: Number(snapOut.tiltY) || 0,
            is3DTiltActive: Boolean(snapOut.is3DTiltActive),
            focusedAreaName:
              typeof snapOut.focusedAreaName === 'string' ? snapOut.focusedAreaName : null,
          }
        : existing?.transform ?? null,
    });
  }, []);

  const openGlobeSafely = useCallback(() => {
    flushCurrentDafSnapshot();
    setIsGlobeOpen(true);
  }, [flushCurrentDafSnapshot]);

  const navigateRealm = useCallback(
    (nextOrUpdater: SacredRealmId | ((prev: SacredRealmId) => SacredRealmId)) => {
      const current = activeRealmRef.current;
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(current) : nextOrUpdater;
      if (current === 'talmud' && next !== 'talmud') {
        flushCurrentDafSnapshot();
      }
      if (next === 'sefaria-ka') {
        const originRealm: SacredRealmId =
          current !== 'sefaria-ka' ? current : prevNonSefariaRealmRef.current;
        const trObj =
          TRACTATES.find((tr) => tr.id === selectedTractateIdRef.current) || TRACTATES[0];
        const labelKa = getRealmReturnLabelKa(
          originRealm,
          trObj.nameKa,
          selectedDafIdRef.current
        );
        setSefariaReturnTarget({ returnRealm: originRealm, returnLabelKa: labelKa });
        saveSefariaReturnTarget({
          returnRealm: originRealm,
          returnLabelKa: labelKa,
          tractateId: selectedTractateIdRef.current,
          dafId: selectedDafIdRef.current,
        });
      } else {
        prevNonSefariaRealmRef.current = next;
      }
      setActiveRealm(next);
    },
    [flushCurrentDafSnapshot, getRealmReturnLabelKa]
  );

  // Guarantee top panel is visible by default whenever entering Torah interface (or switching realms / closing Globe)
  useEffect(() => {
    manualRevealLockUntilRef.current = Date.now() + 900;
    scrollDeltaAccumRef.current = 0;
    touchStartYRef.current = null;
    hideBarsBeforeSearchRef.current = false;
    setHideBarsOnScroll(false);
    setIsScrolledCompact(false);

    const currentKey = `${selectedTractateId}:${selectedDafId}`;
    const isDifferentDaf = prevDafSessionKeyRef.current !== currentKey;
    if (isDifferentDaf) {
      prevDafSessionKeyRef.current = currentKey;
      switchLastDafTo(selectedTractateId, selectedDafId, {
        isDafFullViewport: isDafMobileFullscreenRef.current,
      });
    }

    if (activeRealm !== 'talmud' || isGlobeOpen) {
      if (isDafMobileFullscreenRef.current) {
        isDafMobileFullscreenRef.current = false;
        setIsDafMobileFullscreen(false);
      }
    }

    const saved = loadLastDafStateIfMatches(selectedTractateId, selectedDafId);
    const hasSavedPos =
      activeRealm === 'talmud' &&
      !isGlobeOpen &&
      saved &&
      (saved.scrollY > 10 || saved.folioScrollTop > 10 || saved.folioRatio > 0.01);

    if (typeof window !== 'undefined' && !hasSavedPos) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      const fEl = document.getElementById('talmud-daf-folio-anchor');
      if (fEl) {
        fEl.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    }
  }, [activeRealm, isGlobeOpen, selectedTractateId, selectedDafId]);

  // Continuously save last-visited Talmud Daf + scroll position (including on Globe exit, realm switch, or unexpected browser exit)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentKey = `${selectedTractateId}:${selectedDafId}`;

    const captureAndSave = () => {
      if (activeRealmRef.current !== 'talmud' || isGlobeOpenRef.current) return;
      if ((window as any).__talmudRestoringLastSessionScroll === currentKey) return;
      const scrollY = Math.max(0, Math.round(window.scrollY || document.documentElement.scrollTop || 0));
      const folioEl = document.getElementById('talmud-daf-folio-anchor');
      const folioScrollTop = folioEl ? Math.max(0, Math.round(folioEl.scrollTop)) : 0;
      const folioMax = folioEl ? Math.max(1, folioEl.scrollHeight - folioEl.clientHeight) : 1;
      const folioRatio = folioEl ? Number(Math.min(1, Math.max(0, folioEl.scrollTop / folioMax)).toFixed(4)) : 0;
      patchLastDafState(selectedTractateId, selectedDafId, {
        scrollY,
        folioScrollTop,
        folioRatio,
        isDafFullViewport: isDafMobileFullscreenRef.current,
      });
    };

    if (activeRealm === 'talmud' && !isGlobeOpen && !loadLastDafStateIfMatches(selectedTractateId, selectedDafId)) {
      switchLastDafTo(selectedTractateId, selectedDafId, {
        isDafFullViewport: isDafMobileFullscreenRef.current,
      });
    }

    let timer: number | null = null;
    const onScrollDebounced = () => {
      if (activeRealmRef.current !== 'talmud' || isGlobeOpenRef.current) return;
      if ((window as any).__talmudRestoringLastSessionScroll === currentKey) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(captureAndSave, 140);
    };
    const onUrgentExit = () => flushCurrentDafSnapshot();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushCurrentDafSnapshot();
    };

    const folioEl = document.getElementById('talmud-daf-folio-anchor');
    window.addEventListener('scroll', onScrollDebounced, { passive: true });
    folioEl?.addEventListener('scroll', onScrollDebounced, { passive: true });
    window.addEventListener('pagehide', onUrgentExit);
    window.addEventListener('beforeunload', onUrgentExit);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('scroll', onScrollDebounced);
      folioEl?.removeEventListener('scroll', onScrollDebounced);
      window.removeEventListener('pagehide', onUrgentExit);
      window.removeEventListener('beforeunload', onUrgentExit);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeRealm, isGlobeOpen, selectedTractateId, selectedDafId, isDafMobileFullscreen, flushCurrentDafSnapshot]);

  // Restore saved scroll position when entering/returning to the last-visited Talmud Daf (including after async Vilna PDF layout settles)
  useEffect(() => {
    if (typeof window === 'undefined' || activeRealm !== 'talmud' || isGlobeOpen) return;
    const saved = loadLastDafStateIfMatches(selectedTractateId, selectedDafId);
    if (!saved || (saved.scrollY <= 10 && saved.folioScrollTop <= 10 && saved.folioRatio <= 0.01)) {
      return;
    }
    const sessionKey = `${selectedTractateId}:${selectedDafId}`;
    (window as any).__talmudRestoringLastSessionScroll = sessionKey;

    let cancelled = false;
    const cancelOnUserScroll = () => {
      cancelled = true;
      if ((window as any).__talmudRestoringLastSessionScroll === sessionKey) {
        delete (window as any).__talmudRestoringLastSessionScroll;
      }
    };
    window.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true });
    window.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true });

    const applyScrollRestore = () => {
      if (cancelled) return;
      const folioEl = document.getElementById('talmud-daf-folio-anchor');
      const useFull = isDafMobileFullscreenRef.current;
      if (useFull && folioEl) {
        const targetTop =
          saved.folioScrollTop > 10
            ? saved.folioScrollTop
            : Math.round(saved.folioRatio * Math.max(0, folioEl.scrollHeight - folioEl.clientHeight));
        if (targetTop > 0) folioEl.scrollTo({ top: targetTop, behavior: 'auto' });
      } else if (saved.scrollY > 10) {
        window.scrollTo({ top: saved.scrollY, behavior: 'auto' });
      }
    };

    const onHotspotsReady = (e: Event) => {
      const detail = (e as CustomEvent<{ tractateId?: string; dafId?: string }>).detail;
      if (detail?.tractateId === selectedTractateId && detail?.dafId === selectedDafId) {
        window.requestAnimationFrame(applyScrollRestore);
      }
    };
    window.addEventListener('talmud-pdf-hotspots-ready', onHotspotsReady);

    const rafId = window.requestAnimationFrame(applyScrollRestore);
    const t1 = window.setTimeout(applyScrollRestore, 160);
    const t2 = window.setTimeout(applyScrollRestore, 480);
    const t3 = window.setTimeout(applyScrollRestore, 950);
    const tClear = window.setTimeout(() => {
      if ((window as any).__talmudRestoringLastSessionScroll === sessionKey) {
        delete (window as any).__talmudRestoringLastSessionScroll;
      }
    }, 1450);

    return () => {
      cancelled = true;
      window.removeEventListener('talmud-pdf-hotspots-ready', onHotspotsReady);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tClear);
      window.removeEventListener('wheel', cancelOnUserScroll);
      window.removeEventListener('touchstart', cancelOnUserScroll);
    };
  }, [activeRealm, isGlobeOpen, selectedTractateId, selectedDafId, isDafMobileFullscreen, restoreScrollTrigger]);

  useEffect(() => {
    const handleRevealAndScrollTop = () => {
      handleRevealBothBars();
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      document.documentElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      document.body.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      if (document.scrollingElement) {
        document.scrollingElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      }
      const dafFolio = document.getElementById('talmud-daf-folio-anchor');
      if (dafFolio) {
        dafFolio.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      }
      document
        .querySelectorAll('[data-daf-scroll-pane="true"], .overflow-y-auto')
        .forEach((el) => {
          try {
            (el as HTMLElement).scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          } catch {
            // ignore
          }
        });
    };
    window.addEventListener('torah-reveal-top-panel', handleRevealAndScrollTop);
    window.addEventListener('torah-scroll-to-top', handleRevealAndScrollTop);
    return () => {
      window.removeEventListener('torah-reveal-top-panel', handleRevealAndScrollTop);
      window.removeEventListener('torah-scroll-to-top', handleRevealAndScrollTop);
    };
  }, [handleRevealBothBars]);

  // Synchronize documentElement dark mode class & selectable color palette attribute
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.setAttribute('data-color-palette', colorPalette);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute(
          'content',
          isClassicPalette ? (isDark ? '#061538' : '#0B224B') : '#13151A'
        );
      }
    }
  }, [isDark, colorPalette, isClassicPalette]);

  // Fullscreen Daf on Mobile & Desktop (დაფის გაშლა მთლიან მობილურის ეკრანზე — In-App Pure Viewport Fullscreen)
  const handleToggleDafFullscreen = useCallback(() => {
    setIsDafMobileFullscreen((prev) => {
      const next = !prev;
      isDafMobileFullscreenRef.current = next;
      patchLastDafState(selectedTractateIdRef.current, selectedDafIdRef.current, {
        isDafFullViewport: next,
      });
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDafMobileFullscreen) {
        setIsDafMobileFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDafMobileFullscreen]);

  useEffect(() => {
    const handler = () => handleToggleDafFullscreen();
    window.addEventListener('global-toggle-daf-fullscreen', handler);
    return () => window.removeEventListener('global-toggle-daf-fullscreen', handler);
  }, [handleToggleDafFullscreen]);

  // Monitor scroll position to show/hide the floating Pearl "Return to Talmud Daf" button
  // AND dynamically hide/show BOTH the fixed top header & fixed bottom bar in 100% sync with scrolling
  useEffect(() => {
    const isIgnoredControlTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(
        target.closest('header') ||
          target.closest('[data-daf-search-panel="true"]') ||
          target.closest('[data-modern-dock="true"]') ||
          target.closest('[data-searchable-select-portal="true"]') ||
          target.closest('[data-globe-control="true"]') ||
          target.classList.contains('marquee-auto-scroll') ||
          target.classList.contains('marquee-text-wrap')
      );
    };

    let dafVisRaf = 0;
    const checkDafVisibility = () => {
      dafVisRaf = 0;
      if (isGlobeOpenRef.current || activeRealmRef.current === 'sefaria-ka') return;
      const winY = window.scrollY || document.documentElement.scrollTop || 0;
      const el = document.getElementById('talmud-daf-folio-anchor');
      if (!el) {
        const shouldShow = winY > 150;
        setShowReturnToDafPearl((prev) => (prev === shouldShow ? prev : shouldShow));
        if (shouldShow) setPearlDirection('up');
        return;
      }
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const isScrolledPastTop = r.top < -120 || winY > 220;
      const isScrolledBelowView = r.top > vh * 0.48;
      if (isScrolledPastTop) {
        setPearlDirection((prev) => (prev === 'up' ? prev : 'up'));
        setShowReturnToDafPearl((prev) => (prev ? prev : true));
      } else if (isScrolledBelowView) {
        setPearlDirection((prev) => (prev === 'down' ? prev : 'down'));
        setShowReturnToDafPearl((prev) => (prev ? prev : true));
      } else {
        setShowReturnToDafPearl((prev) => (prev ? false : prev));
      }
    };

    const scheduleCheckDafVisibility = () => {
      if (!dafVisRaf) {
        dafVisRaf = requestAnimationFrame(checkDafVisibility);
      }
    };

    const handleDynamicScroll = (e?: Event) => {
      if (
        isGlobeOpenRef.current ||
        activeRealmRef.current === 'sefaria-ka' ||
        workspaceTabRef.current === 'torah-ai'
      )
        return;
      scheduleCheckDafVisibility();
      const target = (e?.target as HTMLElement | Document | Window) || window;
      if (isIgnoredControlTarget(target)) return;
      // Top header visibility is strictly swipe/handle-controlled (never auto-hides or compacts on scroll).
    };

    const handleRevealEvent = () => {
      manualRevealLockUntilRef.current = Date.now() + 900;
      scrollDeltaAccumRef.current = 0;
      hideBarsBeforeSearchRef.current = false;
      setHideBarsOnScroll(false);
    };

    window.addEventListener('scroll', handleDynamicScroll, { passive: true, capture: true });
    window.addEventListener('resize', checkDafVisibility, { passive: true });
    window.addEventListener('reveal-top-header-bar', handleRevealEvent);
    return () => {
      if (dafVisRaf) cancelAnimationFrame(dafVisRaf);
      window.removeEventListener('scroll', handleDynamicScroll, { capture: true } as EventListenerOptions);
      window.removeEventListener('resize', checkDafVisibility);
      window.removeEventListener('reveal-top-header-bar', handleRevealEvent);
    };
  }, []);

  useEffect(() => {
    writePreference('talmud_scholar_notes', JSON.stringify(notes));
  }, [notes]);

  useEffect(() => {
    writePreference('talmud_completed_dapim', JSON.stringify(completedDapim));
  }, [completedDapim]);

  const [sharedCalendarDate, setSharedCalendarDate] = useState<Date>(() => new Date());

  const currentTractate = useMemo(
    () => TRACTATES.find((tr) => tr.id === selectedTractateId) || TRACTATES[0],
    [selectedTractateId]
  );

  const openFullSefariaFromDaf = useCallback(
    (targetRef: string, customReturnLabelKa?: string) => {
      const cleanRef = (targetRef || '').trim();
      const returnRealm: SacredRealmId =
        activeRealmRef.current === 'sefaria-ka' ? 'talmud' : activeRealmRef.current;
      const returnLabelKa =
        customReturnLabelKa ||
        (returnRealm === 'talmud'
          ? `${currentTractate.nameKa.split(' (')[0]} ${selectedDafId}`
          : SACRED_REALMS.find((r) => r.id === returnRealm)?.titleKa || 'დაფი');
      if (activeRealmRef.current === 'talmud') {
        flushCurrentDafSnapshot();
      }
      setSefariaReturnTarget({ returnRealm, returnLabelKa });
      saveSefariaReturnTarget({
        returnRealm,
        returnLabelKa,
        tractateId: selectedTractateIdRef.current,
        dafId: selectedDafIdRef.current,
      });
      setDafSefariaDrawerRequest(null);
      setSefariaFullDeepLink(
        cleanRef
          ? {
              ref: cleanRef,
              seq: Date.now(),
              returnRealm,
              returnLabelKa,
            }
          : null
      );
      setIsGlobeOpen(false);
      setActiveRealm('sefaria-ka');
    },
    [currentTractate.nameKa, selectedDafId, flushCurrentDafSnapshot]
  );

  const resolveCurrentSefariaTarget = useCallback(() => {
    const trObj = TRACTATES.find((t) => t.id === selectedTractateIdRef.current) || currentTractate;
    const turObj = TUR_BOOKS.find((b) => b.id === turBookId) || TUR_BOOKS[0];
    const torahObj = TORAH_BOOKS.find((b) => b.id === torahDockState.bookId);
    const shortTrKa = trObj?.nameKa ? trObj.nameKa.split(' (')[0] : '';
    return resolveActiveSefariaTarget({
      activeRealm: activeRealmRef.current,
      talmudRef: buildTalmudSefariaRef(selectedTractateIdRef.current, selectedDafIdRef.current),
      talmudTitleKa: shortTrKa ? `${shortTrKa} ${selectedDafIdRef.current}` : undefined,
      talmudTitleHe: trObj?.nameHe,
      torah: {
        bookId: torahDockState.bookId,
        chapter: torahDockState.chapter,
        pasuk: torahDockState.pasuk,
        bookNameKa: torahDockState.bookNameKa,
        bookNameHe: torahDockState.bookNameHe,
        sefariaRef: torahObj?.sefariaRef || torahDockState.bookId,
      },
      tur: {
        bookRef: turObj?.sefariaRef || 'Tur, Orach Chaim',
        siman: turSiman,
        titleKa: turObj?.nameKa ? `${turObj.nameKa} ${turSiman}` : undefined,
      },
      syncedRealmRefs,
    });
  }, [currentTractate, torahDockState, turBookId, turSiman, syncedRealmRefs]);

  const openSefariaCompanionFromActiveText = useCallback(() => {
    const target = resolveCurrentSefariaTarget();
    sefariaFollowActiveTextRef.current = true;
    setIsGlobeOpen(false);
    if (isDesktopSplitViewport && isAiChavrutaOpen && !isAiChavrutaFloating) {
      setIsAiChavrutaFloating(true);
    }
    setDafSefariaDrawerRequest({
      ref: target.ref,
      titleKa: target.titleKa,
      titleHe: target.titleHe,
      sourceKindLabelKa: target.sourceKindLabelKa,
      origin: 'daf',
    });
  }, [resolveCurrentSefariaTarget, isDesktopSplitViewport, isAiChavrutaOpen, isAiChavrutaFloating]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onActiveRefSync = (e: Event) => {
      const detail = (e as CustomEvent<ActiveSacredRefSnapshot>).detail;
      if (!detail?.realmId || !detail?.ref) return;
      setSyncedRealmRefs((prev) => {
        const existing = prev[detail.realmId];
        if (
          existing &&
          existing.ref === detail.ref &&
          existing.titleKa === detail.titleKa &&
          existing.titleHe === detail.titleHe
        ) {
          return prev;
        }
        return { ...prev, [detail.realmId]: detail };
      });
    };
    window.addEventListener(SEFARIA_ACTIVE_REF_SYNC_EVENT, onActiveRefSync);
    return () => window.removeEventListener(SEFARIA_ACTIVE_REF_SYNC_EVENT, onActiveRefSync);
  }, []);

  useEffect(() => {
    if (!dafSefariaDrawerRequest || !sefariaFollowActiveTextRef.current) return;
    if (activeRealm === 'sefaria-ka') return;
    const target = resolveCurrentSefariaTarget();
    if (!target.ref) return;
    setDafSefariaDrawerRequest((prev) => {
      if (!prev || !sefariaFollowActiveTextRef.current) return prev;
      if (
        prev.ref === target.ref &&
        prev.titleKa === target.titleKa &&
        prev.sourceKindLabelKa === target.sourceKindLabelKa
      ) {
        return prev;
      }
      return {
        ...prev,
        ref: target.ref,
        titleKa: target.titleKa,
        titleHe: target.titleHe,
        sourceKindLabelKa: target.sourceKindLabelKa,
      };
    });
  }, [
    dafSefariaDrawerRequest,
    activeRealm,
    selectedTractateId,
    selectedDafId,
    torahDockState.bookId,
    torahDockState.chapter,
    torahDockState.pasuk,
    turBookId,
    turSiman,
    syncedRealmRefs,
    resolveCurrentSefariaTarget,
  ]);

  const handleOpenFullSefariaButton = useCallback(() => {
    openSefariaCompanionFromActiveText();
  }, [openSefariaCompanionFromActiveText]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOpenDrawer = (e: Event) => {
      const detail = (e as CustomEvent<DafSefariaDrawerRequest>).detail;
      if (detail?.ref) {
        sefariaFollowActiveTextRef.current = false;
        if (isDesktopSplitViewport && isAiChavrutaOpen && !isAiChavrutaFloating) {
          setIsAiChavrutaFloating(true);
        }
        setDafSefariaDrawerRequest({ ...detail });
      }
    };
    const onOpenFull = (e: Event) => {
      const detail = (e as CustomEvent<{ ref?: string; returnLabelKa?: string }>).detail;
      openFullSefariaFromDaf(detail?.ref || '', detail?.returnLabelKa);
    };
    window.addEventListener(DAF_SEFARIA_DRAWER_EVENT, onOpenDrawer);
    window.addEventListener(DAF_SEFARIA_FULL_EVENT, onOpenFull);
    return () => {
      window.removeEventListener(DAF_SEFARIA_DRAWER_EVENT, onOpenDrawer);
      window.removeEventListener(DAF_SEFARIA_FULL_EVENT, onOpenFull);
    };
  }, [openFullSefariaFromDaf, isDesktopSplitViewport, isAiChavrutaOpen, isAiChavrutaFloating]);

  const [isMishnahMapOpen, setIsMishnahMapOpen] = useState(false);
  const [isMishnahGuideOpen, setIsMishnahGuideOpen] = useState(false);
  const dafMishnahHe = useMemo(
    () => (dafData.mishnah || []).map((m) => m.hebrew || m.hebrewText || '').filter(Boolean),
    [dafData.mishnah]
  );
  const mishnahChapter = useMishnahChapter(
    currentTractate.id,
    selectedDafId,
    dafMishnahHe,
    isMishnahMapOpen || isMishnahGuideOpen
  );
  const mishnahPct = useMemo(() => {
    const len = (arr) => (arr || []).reduce((n, x) => n + (x.hebrew || x.hebrewText || '').length, 0);
    const m = len(dafData.mishnah), g = len(dafData.gemara);
    return m + g > 0 ? Math.round((m / (m + g)) * 100) : 0;
  }, [dafData.mishnah, dafData.gemara]);

  // Sync selectedSederId to the active Daf's Seder so filter windows always display the active Daf by default
  useEffect(() => {
    if (currentTractate?.sederId && selectedSederId !== currentTractate.sederId) {
      setSelectedSederId(currentTractate.sederId);
    }
  }, [currentTractate?.sederId]);

  const { onlineCount, activeScholars } = useLiveOnlinePresence(
    activeRealm,
    `${currentTractate.nameHe} ${selectedDafId}`
  );

  const handleNavigateRealmOrTalmud = useCallback(
    (
      realmId: SacredRealmId,
      bookId?: string,
      chapter?: number,
      tractateId?: string,
      dafId?: string
    ) => {
      manualRevealLockUntilRef.current = Date.now() + 900;
      scrollDeltaAccumRef.current = 0;
      setHideBarsOnScroll(false);
      navigateRealm(realmId);
      if (bookId || chapter) {
        setRealmTarget({ bookId, chapter });
      }
      if (realmId === 'tur') {
        if (bookId) {
          const matchedTur = TUR_BOOKS.find(
            (b) => b.id === bookId || b.sefariaRef === bookId || b.nameHe === bookId
          );
          if (matchedTur) setTurBookId(matchedTur.id);
        }
        if (chapter && Number.isFinite(chapter) && chapter >= 1) {
          setTurSiman(chapter);
        }
      }
      if (realmId === 'talmud' && tractateId) {
        const norm = tractateId.trim().toLowerCase().replace(/[\s-]+/g, '_');
        const canon = TRACTATES.find((tr) => tr.id.toLowerCase() === norm);
        setSelectedTractateId(canon ? canon.id : tractateId);
        if (dafId) setSelectedDafId(dafId);
      }
    },
    [navigateRealm]
  );

  // Record current Daf in Recently Viewed list
  useEffect(() => {
    setRecentlyViewedDapim((prev) => {
      const entry: RecentlyViewedDaf = {
        tractateId: currentTractate.id,
        dafId: selectedDafId,
        tractateNameHe: currentTractate.nameHe,
        tractateNameKa: currentTractate.nameKa,
        timestamp: Date.now(),
      };
      const filtered = prev.filter(
        (item) => !(item.tractateId === entry.tractateId && item.dafId === entry.dafId)
      );
      const updated = [entry, ...filtered].slice(0, 10);
      try {
        localStorage.setItem('talmud_recently_viewed_v1', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  }, [currentTractate, selectedDafId]);

  const sederOptions: SelectOption[] = useMemo(() => {
    return [
      {
        value: 'all',
        badgeHe: 'כל הש״ס',
        label: 'ყველა სედერი (6 სედერი • 37 ტრაქტატი)',
        sublabel: 'ბაბილონის თალმუდის სრული კატალოგი',
      },
      ...SEDARIM.map((s) => ({
        value: s.id,
        badgeHe: s.nameHe,
        label: `${s.nameKa} (${s.nameEn})`,
        sublabel: `${TRACTATES.filter((tr) => tr.sederId === s.id).length} ტრაქტატი • ${s.nameEn}`,
      })),
    ];
  }, []);

  const filteredTractates = useMemo(() => {
    if (selectedSederId === 'all') return TRACTATES;
    return TRACTATES.filter((tr) => tr.sederId === selectedSederId);
  }, [selectedSederId]);

  const tractateOptions: SelectOption[] = useMemo(() => {
    return filteredTractates.map((tr) => ({
      value: tr.id,
      badgeHe: tr.nameHe,
      label: `${tr.nameKa} • ${tr.nameEn}`,
      sublabel: `${tr.descriptionKa} (2a–${tr.lastDaf}b • ${tr.chapters} თავი)`,
    }));
  }, [filteredTractates]);

  const dafList = useMemo(
    () => generateDafListForTractate(currentTractate.lastDaf),
    [currentTractate]
  );

  const dafOptions: SelectOption[] = useMemo(() => {
    return dafList.map((dafId) => {
      const num = parseInt(dafId, 10);
      const isB = dafId.endsWith('b');
      const dafHe = toHebrewDafNumber(num);
      const amudSign = isB ? ':' : '.';
      return {
        value: dafId,
        badgeHe: `דף ${dafHe}${amudSign}`,
        label: `დაფი ${dafId} • ${currentTractate.nameKa.split(' (')[0]}`,
        sublabel: isB ? 'უკანა გვერდი — ამუდ ბეთი (עמוד ב׳)' : 'წინა გვერდი — ამუდ ალეფი (עמוד א׳)',
      };
    });
  }, [dafList, currentTractate]);

  const currentTurBook = useMemo(
    () => TUR_BOOKS.find((b) => b.id === turBookId) || TUR_BOOKS[0],
    [turBookId]
  );

  const turBookOptions: SelectOption[] = useMemo(
    () =>
      TUR_BOOKS.map((b) => ({
        value: b.id,
        badgeHe: b.subGroupHe || b.nameHe,
        label: b.nameKa,
        sublabel: `${b.nameHe} • 1–${b.chaptersCount} სიმანი`,
      })),
    []
  );

  const turSimanOptions: SelectOption[] = useMemo(() => {
    const count = currentTurBook?.chaptersCount || 697;
    return Array.from({ length: count }, (_, idx) => {
      const n = idx + 1;
      const gem = numberToHebrewGematria(n);
      return {
        value: String(n),
        badgeHe: `סי׳ ${gem}`,
        label: `სიმანი ${n} (סימן ${gem})`,
        sublabel: currentTurBook.nameKa.split(' (')[0],
      };
    });
  }, [currentTurBook]);

  // Load Daf data (Curated or live Sefaria with full Commentary Connections)
  useEffect(() => {
    let cancelled = false;
    setSelectedTarget(null);
    setWordExplainStage('none');
    setHighlightedSentenceId(null);

    const baseData = getCuratedOrDynamicDaf(
      currentTractate.id,
      selectedDafId,
      currentTractate.nameHe,
      currentTractate.nameKa
    );

    const builtinComms = getBuiltinSefariaCommentaries(currentTractate.id, selectedDafId);
    const initialDafPayload: DafPageData = {
      ...baseData,
      allCommentaries:
        baseData.allCommentaries && baseData.allCommentaries.length > 0
          ? baseData.allCommentaries
          : builtinComms,
    };
    setDafData(initialDafPayload);

    const isFullyCurated =
      (currentTractate.id === 'Berakhot' &&
        (selectedDafId === '2a' || selectedDafId === '2b' || selectedDafId === '9a' || selectedDafId === '9b')) ||
      (currentTractate.id === 'Taanit' &&
        (selectedDafId === '2a' || selectedDafId === '2b' || selectedDafId === '5a')) ||
      (currentTractate.id === 'Shabbat' &&
        (selectedDafId === '2a' || selectedDafId === '21b')) ||
      (currentTractate.id === 'Bava_Metzia' &&
        (selectedDafId === '2a' || selectedDafId === '21a')) ||
      (currentTractate.id === 'Pesachim' &&
        (selectedDafId === '2a' || selectedDafId === '108a')) ||
      (currentTractate.id === 'Sanhedrin' && selectedDafId === '37a') ||
      (currentTractate.id === 'Kiddushin' && selectedDafId === '40b') ||
      (currentTractate.id === 'Bava_Kamma' && selectedDafId === '2a') ||
      (currentTractate.id === 'Sukkah' && selectedDafId === '45b') ||
      (currentTractate.id === 'Ketubot' && selectedDafId === '17a');

    if (baseData.mishnah && baseData.mishnah.length > 0) {
      activeMishnahByDafRef.current[`${currentTractate.id}:${selectedDafId}`] =
        baseData.mishnah;
    }

    // Check IndexedDB local offline cache first so previously viewed or pack-downloaded Dapim load instantaneously offline!
    getDafFromOfflineStorage(currentTractate.id, selectedDafId).then((cachedRec) => {
      if (cancelled) return;
      if (
        cachedRec &&
        cachedRec.dafData &&
        cachedRec.dafData.tractateId === currentTractate.id &&
        cachedRec.dafData.dafId === selectedDafId &&
        cachedRec.dafData.gemara?.length > 0 &&
        !(
          currentTractate.id !== 'Taanit' &&
          (cachedRec.dafData.gemara[0]?.id?.toLowerCase().includes('taanit') ||
            cachedRec.dafData.gemara[0]?.hebrewText?.includes('גבורות גשמים') ||
            cachedRec.dafData.gemara[0]?.explanationKa?.includes('თაანით'))
        )
      ) {
        setDafData(cachedRec.dafData);
      } else {
        saveDafToOfflineStorage(initialDafPayload, 'viewed');
      }
    });

    async function resolvePreviousActiveMishnah(): Promise<TalmudSentence[]> {
      const dafIdx = dafList.indexOf(selectedDafId);
      if (dafIdx <= 0) {
        return getInitialActiveMishnahForTractate(currentTractate.id);
      }

      // 1. Check in-memory cache of preceding dapim
      for (let i = dafIdx - 1; i >= 0; i--) {
        const prevDaf = dafList[i];
        const cached = activeMishnahByDafRef.current[`${currentTractate.id}:${prevDaf}`];
        if (cached && cached.length > 0) {
          return [cached[cached.length - 1]];
        }
      }

      // 2. Scan up to 3 preceding dapim (and 2a) from Sefaria to find the latest Mishnah before this Daf
      const candidateDapim: string[] = [];
      for (let i = dafIdx - 1; i >= Math.max(0, dafIdx - 3); i--) {
        candidateDapim.push(dafList[i]);
      }
      if (!candidateDapim.includes('2a')) {
        candidateDapim.push('2a');
      }

      for (const candDaf of candidateDapim) {
        try {
          const resp = await fetch(
            `https://www.sefaria.org/api/texts/${encodeURIComponent(
              `${currentTractate.id}.${candDaf}`
            )}?commentary=0&context=0`
          );
          if (!resp.ok) continue;
          const j = await resp.json();
          const hSegs = flattenSefariaTextArray(j.he).slice(0, 16);
          const eSegs = flattenSefariaTextArray(j.text).slice(0, 16);
          const parsed = classifyDafSegments(hSegs, eSegs, candDaf === '2a');
          if (parsed.newMishnahSegments.length > 0) {
            const lastM =
              parsed.newMishnahSegments[parsed.newMishnahSegments.length - 1];
            const kaTrans = await translateToGeorgianLive(
              lastM.en || lastM.he,
              lastM.en ? 'en' : 'iw'
            );
            const foundSentence: TalmudSentence = {
              id: `${currentTractate.id}-${candDaf}-active-m`,
              source: 'mishnah',
              dibburHamatchil: `המשנה הנוכחית (מדף ${candDaf})`,
              hebrewText: lastM.he,
              translationHe: lastM.he,
              translationKa:
                kaTrans ||
                `მიმდინარე მიშნა გვერდიდან ${candDaf}, რომელზეც გრძელდება გემარის მსჯელობა.`,
              explanationKa: `მიმდინარე მიშნა (${currentTractate.nameKa} ${candDaf}), რომელზეც აგებულია ამ გვერდის გემარა.`,
              explanationHe: `המשנה מדף ${candDaf} שעליה נסוב המשך הגמרא.`,
              sugyaStage: {
                type: 'mishnah',
                labelHe: `המשנה הנוכחית (מדף ${candDaf})`,
                labelKa: `მიმდინარე მიშნა (დაფი ${candDaf}-დან)`,
              },
            };
            activeMishnahByDafRef.current[`${currentTractate.id}:${candDaf}`] = [
              foundSentence,
            ];
            return [foundSentence];
          }
        } catch {
          // continue
        }
      }

      return getInitialActiveMishnahForTractate(currentTractate.id);
    }

    async function enrichFromSefaria() {
      if (!isFullyCurated) {
        setLoadingDaf(true);
      }

      try {
        const ref = `${currentTractate.id}.${selectedDafId}`;
        const url = `https://www.sefaria.org/api/texts/${encodeURIComponent(
          ref
        )}?commentary=1&context=1`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('Sefaria fetch error');
        const json = await response.json();
        if (cancelled) return;

        // Extract ALL linked commentaries & cross-references from Sefaria
        const rawLinks: Record<string, unknown>[] = Array.isArray(json.commentary)
          ? json.commentary
          : [];

        const extractedCommentaries: SefariaCommentaryItem[] = [];
        const seenCommentaries = new Set<string>();

        for (let idx = 0; idx < rawLinks.length; idx++) {
          const item = rawLinks[idx];
          const rawHeText = flattenSefariaTextArray(item.he).join(' ');
          const heText = rawHeText.replace(/[A-Za-z]/g, '').replace(/\s+/g, ' ').trim();
          const enText = flattenSefariaTextArray(item.text).join(' ');
          if (!heText) continue;

          const rawTitleEn = String(
            item.collectiveTitle && typeof item.collectiveTitle === 'object'
              ? (item.collectiveTitle as Record<string, unknown>).en || item.index_title || 'Commentator'
              : item.index_title || item.type || 'Commentator'
          );
          const rawTitleHe = String(
            item.collectiveTitle && typeof item.collectiveTitle === 'object'
              ? (item.collectiveTitle as Record<string, unknown>).he || 'מפרש'
              : 'מפרש'
          );
          const rawCat = String(item.category || item.type || 'Commentary');
          const refStr = String(item.ref || item.sourceRef || `${rawTitleEn}-${idx}`);
          if (seenCommentaries.has(refStr)) continue;
          seenCommentaries.add(refStr);

          const mappedMeta = mapSefariaCommentatorMeta(rawTitleEn, rawTitleHe, rawCat);

          extractedCommentaries.push({
            id: `sef-comm-${idx}`,
            commentatorEn: rawTitleEn,
            commentatorHe: mappedMeta.he,
            commentatorKa: mappedMeta.ka,
            category: rawCat,
            categoryKa: mappedMeta.categoryKa,
            ref: refStr,
            heRef: String(item.heRef || item.sourceHeRef || mappedMeta.he),
            anchorText: item.anchorText ? stripHtmlTags(String(item.anchorText)) : undefined,
            anchorVerse: typeof item.anchorVerse === 'number' ? item.anchorVerse : undefined,
            he: heText,
            en: enText,
            translationKa: '',
          });

          if (extractedCommentaries.length >= 160) break;
        }

        const mergedCommentaries = [
          ...builtinComms,
          ...extractedCommentaries.filter(
            (ext) => !builtinComms.some((b) => b.commentatorHe === ext.commentatorHe && b.he.slice(0, 25) === ext.he.slice(0, 25))
          ),
        ];

        // Also extract all Rashi and Tosafot from Sefaria so curated dapim also have 100% complete Rashi & Tosafot
        const allRashiLinks = extractedCommentaries.filter(
          (c) =>
            c.commentatorEn.toLowerCase().includes('rashi') ||
            c.commentatorHe.includes('רש"י') ||
            c.commentatorHe.includes('רש״י')
        );
        const allTosafotLinks = extractedCommentaries.filter(
          (c) =>
            c.commentatorEn.toLowerCase().includes('tosafot') ||
            c.commentatorHe.includes('תוספות')
        );

        if (isFullyCurated) {
          const extraRashi: TalmudSentence[] = [];
          for (let idx = 0; idx < allRashiLinks.length; idx++) {
            const r = allRashiLinks[idx];
            const cleanHe = r.he;
            const alreadyInBase = baseData.rashi.some(
              (br) =>
                br.hebrewText.slice(0, 18) === cleanHe.slice(0, 18) ||
                (br.dibburHamatchil && cleanHe.startsWith(br.dibburHamatchil.slice(0, 10)))
            );
            if (!alreadyInBase) {
              const splitParts = cleanHe.split(/[-–:]/);
              const dibbur =
                splitParts.length > 1
                  ? splitParts[0].trim()
                  : cleanHe.split(' ').slice(0, 3).join(' ');
              const body =
                splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
              const ka = await translateToGeorgianLive(r.en || r.he, r.en ? 'en' : 'iw');
              extraRashi.push({
                id: `${currentTractate.id}-${selectedDafId}-r-extra-${idx + 1}`,
                source: 'rashi',
                dibburHamatchil: dibbur,
                hebrewText: body,
                translationHe: cleanHe,
                translationKa: ka || 'რაშის კლასიკური განმარტება გემარის მოცემულ სტრიქონზე.',
                explanationKa: `რაშის განმარტება (${r.heRef || r.ref}): ${ka || cleanHe}`,
                explanationHe: `פירוש רש"י על הסוגיה בדף ${selectedDafId}.`,
              });
            }
          }

          const extraTosafot: TalmudSentence[] = [];
          for (let idx = 0; idx < allTosafotLinks.length; idx++) {
            const tos = allTosafotLinks[idx];
            const cleanHe = tos.he;
            const alreadyInBase = baseData.tosafot.some(
              (bt) =>
                bt.hebrewText.slice(0, 18) === cleanHe.slice(0, 18) ||
                (bt.dibburHamatchil && cleanHe.startsWith(bt.dibburHamatchil.slice(0, 10)))
            );
            if (!alreadyInBase) {
              const splitParts = cleanHe.split(/[-–:]/);
              const dibbur =
                splitParts.length > 1
                  ? splitParts[0].trim()
                  : cleanHe.split(' ').slice(0, 4).join(' ');
              const body =
                splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
              const ka = await translateToGeorgianLive(tos.en || tos.he, tos.en ? 'en' : 'iw');
              extraTosafot.push({
                id: `${currentTractate.id}-${selectedDafId}-t-extra-${idx + 1}`,
                source: 'tosafot',
                dibburHamatchil: dibbur,
                hebrewText: body,
                translationHe: cleanHe,
                translationKa: ka || 'თოსაფოთის შედარებითი ანალიზი და კითხვა-პასუხი.',
                explanationKa: `თოსაფოთის დიალექტიკური განმარტება (${tos.heRef || tos.ref}): ${ka || cleanHe}`,
                explanationHe: `חידושי התוספות על הסוגיה בדף ${selectedDafId}.`,
              });
            }
          }

          if (!cancelled) {
            setDafData((prev) => {
              const updatedCurated: DafPageData = {
                ...prev,
                rashi: extraRashi.length > 0 ? [...baseData.rashi, ...extraRashi] : prev.rashi,
                tosafot: extraTosafot.length > 0 ? [...baseData.tosafot, ...extraTosafot] : prev.tosafot,
                allCommentaries:
                  mergedCommentaries.length > 0 ? mergedCommentaries : prev.allCommentaries,
              };
              saveDafToOfflineStorage(updatedCurated, 'viewed');
              return updatedCurated;
            });
          }
          return;
        }

        // For non-curated dapim, accurately classify Mishnah vs Gemara segments!
        const heSegments = flattenSefariaTextArray(json.he);
        const enSegments = flattenSefariaTextArray(json.text);

        if (heSegments.length > 0) {
          const isFirstDaf2a = selectedDafId === '2a';
          const {
            newMishnahSegments,
            gemaraSegments,
            hasGemaraBeforeFirstNewMishnah,
          } = classifyDafSegments(heSegments, enSegments, isFirstDaf2a);

          const rashiLinks = allRashiLinks;
          const tosafotLinks = allTosafotLinks;
          const masoretLinks = extractedCommentaries
            .filter(
              (c) =>
                c.category.toLowerCase().includes('talmud') ||
                c.category.toLowerCase().includes('tanakh')
            )
            .slice(0, 4);

          const masoretItems: MasoretRef[] =
            masoretLinks.length > 0
              ? masoretLinks.map((m, idx) => ({
                  id: `mas-live-${idx}`,
                  marker: ['א', 'ב', 'ג', 'ד'][idx] || 'א',
                  refHe: m.heRef,
                  refKa: `${m.commentatorKa} (${m.ref})`,
                }))
              : baseData.masoretHaShas;

          // PHASE 1: Instant update with Sefaria Hebrew text so Daf transitions feel immediate (<300ms)
          if (!cancelled) {
            const quickMishnah: TalmudSentence[] =
              newMishnahSegments.length > 0
                ? newMishnahSegments.map((seg, idx) => ({
                    id: `${currentTractate.id}-${selectedDafId}-m-new-${idx + 1}`,
                    source: 'mishnah',
                    dibburHamatchil: isFirstDaf2a ? undefined : `מתני׳ דף ${selectedDafId}`,
                    hebrewText: seg.he,
                    translationHe: seg.he,
                    translationKa: `მიშნა (${currentTractate.nameKa} ${selectedDafId}, მონაკვეთი ${idx + 1}).`,
                    explanationKa: `მიშნა (${currentTractate.nameKa} ${selectedDafId}).`,
                    explanationHe: `משנה בדף ${selectedDafId} במסכת ${currentTractate.nameHe}.`,
                    sugyaStage: {
                      type: 'mishnah',
                      labelHe: isFirstDaf2a ? 'מתני׳ • משנה' : `מתני׳ חדשה בדף זה (${selectedDafId})`,
                      labelKa: isFirstDaf2a
                        ? 'მიშნა (დაფის დასაწყისი)'
                        : `ახალი მიშნა ამ დაფზე (${selectedDafId})`,
                    },
                  }))
                : baseData.mishnah;

            const quickGemara: TalmudSentence[] =
              gemaraSegments.length > 0
                ? gemaraSegments.map((seg, idx) => ({
                    id: `${currentTractate.id}-${selectedDafId}-g${idx + 1}`,
                    source: 'gemara',
                    hebrewText: seg.he,
                    translationHe: seg.he,
                    translationKa: `კომენტარი იხილეთ — გემარა (${currentTractate.nameKa} ${selectedDafId}, მონაკვეთი ${idx + 1}).`,
                    explanationKa: `გემარის სუგია (მონაკვეთი ${idx + 1}) — ${currentTractate.nameKa} ${selectedDafId}.`,
                    explanationHe: `סוגיית הגמרא בדף ${selectedDafId} (קטע ${idx + 1}).`,
                    sugyaStage: {
                      type: idx % 2 === 0 ? 'question' : 'answer',
                      labelHe: idx % 2 === 0 ? 'שקלא וטריא' : 'תירוץ הגמרא',
                      labelKa: idx % 2 === 0 ? 'სუგიის განხილვა' : 'გემარის განმარტება',
                    },
                  }))
                : baseData.gemara;

            const quickRashi: TalmudSentence[] =
              rashiLinks.length > 0
                ? rashiLinks.map((r, idx) => {
                    const cleanHe = r.he;
                    const splitParts = cleanHe.split(/[-–:]/);
                    const dibbur =
                      splitParts.length > 1
                        ? splitParts[0].trim()
                        : cleanHe.split(' ').slice(0, 3).join(' ');
                    const body =
                      splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
                    return {
                      id: `${currentTractate.id}-${selectedDafId}-r${idx + 1}`,
                      source: 'rashi',
                      dibburHamatchil: dibbur,
                      hebrewText: body,
                      translationHe: cleanHe,
                      translationKa: 'კომენტარი იხილეთ — რაშის განმარტება ითარგმნება მოთხოვნით.',
                      explanationKa: `რაშის განმარტება (${currentTractate.nameKa} ${selectedDafId}).`,
                      explanationHe: `פירוש רש"י על הסוגיה בדף ${selectedDafId}.`,
                    };
                  })
                : baseData.rashi;

            const quickTosafot: TalmudSentence[] =
              tosafotLinks.length > 0
                ? tosafotLinks.map((tos, idx) => {
                    const cleanHe = tos.he;
                    const splitParts = cleanHe.split(/[-–:]/);
                    const dibbur =
                      splitParts.length > 1
                        ? splitParts[0].trim()
                        : cleanHe.split(' ').slice(0, 4).join(' ');
                    const body =
                      splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
                    return {
                      id: `${currentTractate.id}-${selectedDafId}-t${idx + 1}`,
                      source: 'tosafot',
                      dibburHamatchil: dibbur,
                      hebrewText: body,
                      translationHe: cleanHe,
                      translationKa: 'კომენტარი იხილეთ — თოსაფოთის განმარტება ითარგმნება მოთხოვნით.',
                      explanationKa: `თოსაფოთის განმარტება (${currentTractate.nameKa} ${selectedDafId}).`,
                      explanationHe: `חידושי התוספות על הסוגיה בדף ${selectedDafId}.`,
                    };
                  })
                : baseData.tosafot;

            setDafData({
              ...baseData,
              openingWordHe: heSegments[0].split(' ')[0] || baseData.openingWordHe,
              mishnah: quickMishnah,
              gemara: quickGemara,
              rashi: quickRashi,
              tosafot: quickTosafot,
              masoretHaShas: masoretItems,
              allCommentaries: mergedCommentaries,
            });
            setLoadingDaf(false);
          }

          // PHASE 2: Background live Georgian translations for top segments
          const newMishnahItems: TalmudSentence[] = await Promise.all(
            newMishnahSegments.map(async (seg, idx) => {
              const ka = await translateToGeorgianLive(
                seg.en || seg.he,
                seg.en ? 'en' : 'iw'
              );
              const labelKa = isFirstDaf2a
                ? 'მიშნა (დაფის დასაწყისი)'
                : `ახალი მიშნა ამ დაფზე (${selectedDafId})`;
              const labelHe = isFirstDaf2a
                ? 'מתני׳ • משנה'
                : `מתני׳ חדשה בדף זה (${selectedDafId})`;
              return {
                id: `${currentTractate.id}-${selectedDafId}-m-new-${idx + 1}`,
                source: 'mishnah',
                dibburHamatchil: isFirstDaf2a ? undefined : `מתני׳ דף ${selectedDafId}`,
                hebrewText: seg.he,
                translationHe: seg.he,
                translationKa:
                  ka ||
                  `მიშნა (${currentTractate.nameKa} ${selectedDafId}, მონაკვეთი ${idx + 1}).`,
                explanationKa: `${labelKa}: ${
                  ka || `${currentTractate.nameKa} ${selectedDafId}`
                }`,
                explanationHe: `משנה בדף ${selectedDafId} במסכת ${currentTractate.nameHe}.`,
                sugyaStage: {
                  type: 'mishnah',
                  labelHe,
                  labelKa,
                },
              };
            })
          );

          let finalMishnahItems: TalmudSentence[] = [];
          if (newMishnahItems.length === 0) {
            const prevMishnah = await resolvePreviousActiveMishnah();
            finalMishnahItems = prevMishnah.map((pm, idx) => ({
              ...pm,
              id: `${currentTractate.id}-${selectedDafId}-prev-m-${idx + 1}`,
              dibburHamatchil: pm.dibburHamatchil || 'המשנה הנוכחית (מהדף הקודם)',
              sugyaStage: {
                type: 'mishnah',
                labelHe: 'המשנה הנוכחית (נמשך בגמרא)',
                labelKa: 'მიმდინარე მიშნა (წინა დაფიდან — გრძელდება გემარა)',
              },
            }));
            activeMishnahByDafRef.current[`${currentTractate.id}:${selectedDafId}`] =
              finalMishnahItems;
          } else if (hasGemaraBeforeFirstNewMishnah && !isFirstDaf2a) {
            const prevMishnah = await resolvePreviousActiveMishnah();
            const taggedPrevMishnah = prevMishnah.map((pm, idx) => ({
              ...pm,
              id: `${currentTractate.id}-${selectedDafId}-prev-m-${idx + 1}`,
              dibburHamatchil: 'משנה קודמת (המשך הגמרא בדף זה)',
              sugyaStage: {
                type: 'mishnah' as const,
                labelHe: 'משנה קודמת (המשך הגמרא בדף זה)',
                labelKa: 'წინა მიშნა (ამ დაფზე ჯერ კიდევ გრძელდება მისი გემარა)',
              },
            }));
            finalMishnahItems = [...taggedPrevMishnah, ...newMishnahItems];
            activeMishnahByDafRef.current[`${currentTractate.id}:${selectedDafId}`] = [
              newMishnahItems[newMishnahItems.length - 1],
            ];
          } else {
            finalMishnahItems = newMishnahItems;
            activeMishnahByDafRef.current[`${currentTractate.id}:${selectedDafId}`] = [
              newMishnahItems[newMishnahItems.length - 1],
            ];
          }

          const gemaraItems: TalmudSentence[] = await Promise.all(
            gemaraSegments.map(async (seg, idx) => {
              const fallbackKa = `კომენტარი იხილეთ — გემარა (${currentTractate.nameKa} ${selectedDafId}, მონაკვეთი ${idx + 1}).`;
              const kaText =
                idx < 8
                  ? (await translateToGeorgianLive(
                      seg.en || seg.he,
                      seg.en ? 'en' : 'iw'
                    )) || fallbackKa
                  : fallbackKa;
              return {
                id: `${currentTractate.id}-${selectedDafId}-g${idx + 1}`,
                source: 'gemara',
                hebrewText: seg.he,
                translationHe: seg.he,
                translationKa: kaText,
                explanationKa: `გემარის სუგია (მონაკვეთი ${idx + 1}) — ${currentTractate.nameKa} ${selectedDafId}: ${kaText}`,
                explanationHe: `סוגיית הגמרא בדף ${selectedDafId} (קטע ${idx + 1}).`,
                sugyaStage: {
                  type: idx % 2 === 0 ? 'question' : 'answer',
                  labelHe: idx % 2 === 0 ? 'שקלא וטריא' : 'תירוץ הגמרא',
                  labelKa: idx % 2 === 0 ? 'სუგიის განხილვა' : 'გემარის განმარტება',
                },
              };
            })
          );

          const rashiTranslations = await Promise.all(
            rashiLinks.map(async (r, idx) => {
              const fallbackKa = 'კომენტარი იხილეთ — რაშის განმარტება ითარგმნება მოთხოვნით.';
              if (idx >= 8) return fallbackKa;
              const ka = await translateToGeorgianLive(r.en || r.he, r.en ? 'en' : 'iw');
              return ka || fallbackKa;
            })
          );

          const rashiItems: TalmudSentence[] =
            rashiLinks.length > 0
              ? rashiLinks.map((r, idx) => {
                  const cleanHe = r.he;
                  const splitParts = cleanHe.split(/[-–:]/);
                  const dibbur =
                    splitParts.length > 1
                      ? splitParts[0].trim()
                      : cleanHe.split(' ').slice(0, 3).join(' ');
                  const body =
                    splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
                  return {
                    id: `${currentTractate.id}-${selectedDafId}-r${idx + 1}`,
                    source: 'rashi',
                    dibburHamatchil: dibbur,
                    hebrewText: body,
                    translationHe: cleanHe,
                    translationKa: rashiTranslations[idx],
                    explanationKa: `რაშის განმარტება (${currentTractate.nameKa} ${selectedDafId}): ${rashiTranslations[idx]}`,
                    explanationHe: `פירוש רש"י על הסוגיה בדף ${selectedDafId}.`,
                  };
                })
              : baseData.rashi;

          const tosafotTranslations = await Promise.all(
            tosafotLinks.map(async (tos, idx) => {
              const fallbackKa = 'კომენტარი იხილეთ — თოსაფოთის განმარტება ითარგმნება მოთხოვნით.';
              if (idx >= 6) return fallbackKa;
              const ka = await translateToGeorgianLive(tos.en || tos.he, tos.en ? 'en' : 'iw');
              return ka || fallbackKa;
            })
          );

          const tosafotItems: TalmudSentence[] =
            tosafotLinks.length > 0
              ? tosafotLinks.map((tos, idx) => {
                  const cleanHe = tos.he;
                  const splitParts = cleanHe.split(/[-–:]/);
                  const dibbur =
                    splitParts.length > 1
                      ? splitParts[0].trim()
                      : cleanHe.split(' ').slice(0, 4).join(' ');
                  const body =
                    splitParts.length > 1 ? splitParts.slice(1).join(' ').trim() : cleanHe;
                  return {
                    id: `${currentTractate.id}-${selectedDafId}-t${idx + 1}`,
                    source: 'tosafot',
                    dibburHamatchil: dibbur,
                    hebrewText: body,
                    translationHe: cleanHe,
                    translationKa: tosafotTranslations[idx],
                    explanationKa: `თოსაფოთის განმარტება (${currentTractate.nameKa} ${selectedDafId}): ${tosafotTranslations[idx]}`,
                    explanationHe: `חידושי התוספות על הסוגיה בדף ${selectedDafId}.`,
                  };
                })
              : baseData.tosafot;

          if (!cancelled) {
            const enrichedDafPayload: DafPageData = {
              ...baseData,
              openingWordHe: heSegments[0].split(' ')[0] || baseData.openingWordHe,
              mishnah: finalMishnahItems,
              gemara: gemaraItems.length > 0 ? gemaraItems : baseData.gemara,
              rashi: rashiItems,
              tosafot: tosafotItems,
              masoretHaShas: masoretItems,
              allCommentaries: mergedCommentaries,
            };
            setDafData(enrichedDafPayload);
            saveDafToOfflineStorage(enrichedDafPayload, 'viewed');
          }
        }
      } catch {
        // Keep instantaneous fallback
      } finally {
        if (!cancelled) setLoadingDaf(false);
      }
    }

    if (activeRealm !== 'talmud' || isGlobeOpen) {
      return () => {
        cancelled = true;
      };
    }

    enrichFromSefaria();

    return () => {
      cancelled = true;
    };
  }, [currentTractate, selectedDafId, activeRealm, isGlobeOpen]);

  // When searchHighlightQuery is active and dafData updates, locate the matching sentence/word and highlight + scroll to it
  useEffect(() => {
    if (!searchHighlightQuery.trim()) return;
    const qRaw = searchHighlightQuery.trim();
    const qLower = qRaw.toLowerCase();
    const qCleanHe = normalizeHebrewWord(qRaw);
    const qTokensHe = qRaw
      .split(/[\s,.:;?!()[\]"'„“״׳—–-]+/)
      .map((w) => normalizeHebrewWord(w))
      .filter((w) => w.length >= 2);

    const allSentences: TalmudSentence[] = [
      ...(dafData.mishnah || []),
      ...(dafData.gemara || []),
      ...(dafData.rashi || []),
      ...(dafData.tosafot || []),
      ...(dafData.chavruta || []),
      ...(dafData.meforshim || []),
    ];
    if (allSentences.length === 0) return;

    const matchedSentence =
      allSentences.find((s) => {
        const heNorm = normalizeHebrewWord(s.hebrewText || '');
        const kaLower = (s.translationKa || '').toLowerCase();
        const expLower = (s.explanationKa || '').toLowerCase();
        if (qCleanHe.length >= 2 && heNorm.includes(qCleanHe)) return true;
        if (qTokensHe.length >= 2) {
          const hitCount = qTokensHe.filter((tok) => heNorm.includes(tok)).length;
          if (hitCount >= Math.min(2, qTokensHe.length)) return true;
        }
        if (qLower.length >= 2 && (kaLower.includes(qLower) || expLower.includes(qLower))) return true;
        const words = qLower.split(/\s+/).filter((w) => w.length >= 3);
        return words.some(
          (w) =>
            kaLower.includes(w) ||
            expLower.includes(w) ||
            (normalizeHebrewWord(w).length >= 2 && heNorm.includes(normalizeHebrewWord(w)))
        );
      }) || allSentences[0];

    if (matchedSentence) {
      setHighlightedSentenceId(matchedSentence.id);
      const heWords = (matchedSentence.hebrewText || '').trim().split(/\s+/).filter(Boolean);
      const matchedWord =
        heWords.find((w) => {
          const nw = normalizeHebrewWord(w);
          return (
            nw &&
            ((qCleanHe.length >= 2 && (nw.includes(qCleanHe) || qCleanHe.includes(nw))) ||
              qTokensHe.some((tok) => nw.includes(tok) || tok.includes(nw)))
          );
        }) ||
        heWords[0] ||
        qRaw;

      const timer = window.setTimeout(() => {
        const sentEl = document.getElementById(`sentence-${matchedSentence.id}`);
        if (sentEl) {
          const scrollCol = sentEl.closest('.overflow-y-auto') as HTMLElement | null;
          if (scrollCol) {
            const elRect = sentEl.getBoundingClientRect();
            const colRect = scrollCol.getBoundingClientRect();
            const deltaTop = elRect.top - colRect.top - colRect.height * 0.25;
            scrollCol.scrollTo({
              top: Math.max(0, scrollCol.scrollTop + deltaTop),
              behavior: 'smooth',
            });
          }
          sentEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const r = sentEl.getBoundingClientRect();
          setSelectedTarget({
            word: matchedWord,
            cleanWord: normalizeHebrewWord(matchedWord) || matchedWord,
            sentence: matchedSentence,
            rect: {
              top: r.top,
              left: r.left,
              bottom: r.bottom,
              right: r.right,
              width: Math.min(120, r.width),
              height: Math.min(36, r.height),
            },
          });
          setWordExplainStage('marked');
        }
      }, 360);
      return () => window.clearTimeout(timer);
    }
  }, [searchHighlightQuery, dafData]);

  // 3-Stage Word & Sentence Selection Handler:
  // Tap 1: Marks word/sentence in soft color + cross-highlights related Rashi/Tosafot/Commentary entries across the Daf.
  // Tap 2 (on already marked word/sentence): Opens compact Note window right below/above the word.
  // From Note window: User can open the full Deep Explanation Screen.
  const latestSelectReqIdRef = useRef(0);
  const selectionOpenedAtRef = useRef(0);

  // Close floating explanation/selection capsule & WordSentencePopover ONLY via X, Escape, or outside click (never on scroll)
  useEffect(() => {
    if (typeof document === 'undefined' || (!selectedTarget && wordExplainStage === 'none')) return;

    const dismissExplainPopup = () => {
      setSelectedTarget(null);
      setWordExplainStage('none');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissExplainPopup();
      }
    };

    const onOutsidePointer = (e: Event) => {
      if (Date.now() - selectionOpenedAtRef.current < 400) return;
      const el = e.target instanceof Element ? e.target : null;
      if (
        el?.closest(
          '[data-floating-copy-explain="true"], [data-word-sentence-popover="true"], [data-word-note-pointer="true"], [data-pdf-selection-popover="true"], [data-daf-word="true"], [data-interactive-word="true"], [data-vilna-pdf-page="true"]'
        )
      ) {
        return;
      }
      dismissExplainPopup();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onOutsidePointer);
    document.addEventListener('mousedown', onOutsidePointer);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onOutsidePointer);
      document.removeEventListener('mousedown', onOutsidePointer);
    };
  }, [selectedTarget, wordExplainStage]);

  useEffect(() => {
    if (isGlobalBottomSheetOpen || isSettingsModalOpen) {
      setSelectedTarget(null);
      setWordExplainStage('none');
    }
  }, [activeRealm, isGlobalBottomSheetOpen, isSettingsModalOpen]);

  const handleSelectWordOrSentence = useCallback(
    async (
      word: string,
      sentence: TalmudSentence,
      rect: DOMRect,
      initialMode?: AnalysisMode
    ) => {
      selectionOpenedAtRef.current = Date.now();
      const reqId = ++latestSelectReqIdRef.current;
      const cleanWord = normalizeHebrewWord(word);
      const isSameTarget =
        selectedTarget &&
        selectedTarget.sentence.id === sentence.id &&
        selectedTarget.cleanWord === cleanWord;

      setHighlightedSentenceId(sentence.id);

      const targetObj: SelectedDafTarget = {
        word,
        cleanWord,
        sentence,
        rect: {
          top: rect.top,
          left: rect.left,
          bottom: rect.bottom,
          right: rect.right,
          width: rect.width,
          height: rect.height,
        },
      };

      setSelectedTarget(targetObj);
      if (initialMode) {
        setActiveMode(initialMode);
      }

      if (wordExplainStage === 'deep') {
        // User is inside the Deep Study Window: tapping any word explains it immediately right inside the window!
        setWordExplainStage('deep');
      } else if (wordExplainStage === 'note') {
        // User is inside the Note Window: tapping another word keeps note window open with the new word
        if (isSameTarget) {
          setWordExplainStage('deep');
        } else {
          setWordExplainStage('note');
        }
      } else if (wordExplainStage === 'marked') {
        if (isSameTarget) {
          setWordExplainStage('note');
        } else {
          setWordExplainStage('marked');
        }
      } else {
        setWordExplainStage('marked');
      }

      const safeHeb = (sentence.hebrewText || sentence.hebrew || '').trim();
      const extractLocalHebrewClause = (fullHe: string, targetWord: string, radiusWords = 6): string => {
        const tokens = fullHe.split(/\s+/).filter(Boolean);
        if (tokens.length <= radiusWords * 2 + 2) return fullHe;
        const cleanTarget = normalizeHebrewWord(targetWord.split(/\s+/)[0] || targetWord);
        if (!cleanTarget) return tokens.slice(0, radiusWords * 2 + 1).join(' ');
        const matchIdx = tokens.findIndex((t) => normalizeHebrewWord(t) === cleanTarget);
        if (matchIdx === -1) return fullHe;
        const start = Math.max(0, matchIdx - radiusWords);
        const end = Math.min(tokens.length, matchIdx + radiusWords + 1);
        return tokens.slice(start, end).join(' ');
      };
      const localContextHe = extractLocalHebrewClause(safeHeb, word);
      const heSnippetKey = localContextHe.slice(0, 48);
      const cacheKey = `${activeRealm}:${currentTractate.id}:${selectedDafId}:${sentence.id}:${heSnippetKey}:${cleanWord}`;
      if (analysisCache[cacheKey]) {
        const cached = analysisCache[cacheKey];
        if (initialMode === 'source-lookup' && !cached.sourceDetails) {
          // Proceed to fetch sourceDetails
        } else {
          setAnalysisResult(cached);
          return;
        }
      }

      const lex = findLexiconEntry(word);
      const safeSource = (sentence.source || 'torah').toString();
      const builtinSource: SourceLookupResult | undefined =
        sentence.sourceDetails ||
        findBuiltinSourceForText(`${word} ${localContextHe}`) ||
        undefined;

      // Ensure sentence Georgian translation is truly Georgian (never raw English)
      let initialSentenceKa = sentence.translationKa || '';
      if (!initialSentenceKa || containsLatinButNoGeorgian(initialSentenceKa)) {
        initialSentenceKa = 'მიმდინარეობს ქართული თარგმანის მომზადება...';
      }

      const instantResult: WordSentenceAnalysisResult = {
        wordTranslationHebrew:
          lex?.translationHe || `משמעות המילה "${word}" בהקשר: ${localContextHe || safeHeb}`,
        wordTranslationGeorgian:
          lex?.translationKa ||
          `სიტყვა „${word}“ (${transliterateHebrewToGeorgian(word)})`,
        wordTransliterationGeorgian: lex?.translitKa || transliterateHebrewToGeorgian(word),
        wordRootAndGrammar:
          lex?.rootAndGrammar || 'ებრაულ-არამეული კანონიკური ლექსიკური ერთეული',
        wordExplanationGeorgian:
          lex?.explanationKa || sentence.explanationKa || initialSentenceKa,
        wordExplanationHebrew: lex?.explanationHe || sentence.explanationHe || localContextHe || safeHeb,
        sentenceTranslationHebrew: sentence.translationHe || localContextHe || safeHeb,
        sentenceTranslationGeorgian: initialSentenceKa,
        sentenceExplanationGeorgian: sentence.explanationKa || initialSentenceKa,
        sentenceExplanationHebrew: sentence.explanationHe || localContextHe || safeHeb,
        sugyaRole: sentence.sugyaStage
          ? `${sentence.sugyaStage.labelKa} (${sentence.sugyaStage.labelHe})`
          : `წყარო: ${safeSource.toUpperCase()}`,
        sourceDetails: builtinSource,
      };

      // Immediately update analysisResult synchronously so the Note window NEVER shows a stale previous word!
      setAnalysisResult(instantResult);

      // Immediately ensure Georgian translations are populated even if offline/APK or non-lexicon word
      const needsWordKa = !lex?.translationKa;
      const needsSentKa =
        !sentence.translationKa ||
        containsLatinButNoGeorgian(sentence.translationKa) ||
        sentence.translationKa.includes('თალმუდის ორიგინალური სტრიქონი');
      const needsExplainKa =
        !sentence.explanationKa ||
        containsLatinButNoGeorgian(sentence.explanationKa) ||
        sentence.explanationKa.includes('ვილნას შასის კლასიკური ტექსტი');

      if (needsWordKa || needsSentKa || needsExplainKa || !builtinSource) {
        setAnalysisLoading(true);
        const buildContextualFallback = async (): Promise<WordSentenceAnalysisResult> => {
          const [liveWordKa, liveWordHe, liveSentKa, liveExplainKa] = await Promise.all([
            needsWordKa ? translateToGeorgianLive(word, 'iw') : Promise.resolve(lex?.translationKa || ''),
            needsWordKa ? translateToModernHebrewLive(word) : Promise.resolve(lex?.translationHe || ''),
            needsSentKa
              ? translateToGeorgianLive(
                  containsLatinButNoGeorgian(sentence.translationKa)
                    ? sentence.translationKa
                    : localContextHe || safeHeb,
                  containsLatinButNoGeorgian(sentence.translationKa) ? 'en' : 'iw'
                )
              : Promise.resolve(sentence.translationKa),
            needsExplainKa
              ? translateToGeorgianLive(
                  containsLatinButNoGeorgian(sentence.explanationKa)
                    ? sentence.explanationKa
                    : localContextHe || safeHeb,
                  containsLatinButNoGeorgian(sentence.explanationKa) ? 'en' : 'iw'
                )
              : Promise.resolve(sentence.explanationKa),
          ]);
          const normalizedSentKa = normalizeGeorgianJewishTerms(liveSentKa);
          const normalizedWordKa = normalizeGeorgianJewishTerms(liveWordKa);
          const normalizedExplainKa = normalizeGeorgianJewishTerms(liveExplainKa);
          return {
            ...instantResult,
            wordTranslationGeorgian:
              lex?.translationKa || normalizedWordKa || instantResult.wordTranslationGeorgian,
            wordTranslationHebrew:
              lex?.translationHe || liveWordHe || instantResult.wordTranslationHebrew,
            wordExplanationGeorgian:
              lex?.explanationKa ||
              (normalizedWordKa
                ? `სიტყვა „${word}“ (${instantResult.wordTransliterationGeorgian}) კონტექსტის გარეშე (სავარაუდო თარგმანი): „${normalizedWordKa}“. კონტექსტი: ${
                    normalizedSentKa || instantResult.sentenceTranslationGeorgian
                  }`
                : normalizedExplainKa || instantResult.wordExplanationGeorgian),
            sentenceTranslationGeorgian:
              normalizedSentKa || instantResult.sentenceTranslationGeorgian,
            sentenceExplanationGeorgian:
              normalizedExplainKa || instantResult.sentenceExplanationGeorgian,
          };
        };

        try {
          // 1) Query contextual AI analysis FIRST so prefixed words (e.g. שמרוה = ש+מרוה) are disambiguated
          //    by their immediate localContext rather than flashing a misleading bare-word Google Translate guess.
          let appliedAi = false;
          try {
            const res = await fetch(getBackendUrl('/api/talmud/analyze'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                word,
                localContext: localContextHe,
                sentence: safeHeb,
                sourceType: safeSource,
                tractate: activeRealm === 'siddur' ? 'სიდური כוונת הלב' : currentTractate.nameKa,
                daf: selectedDafId,
              }),
            });

            if (reqId !== latestSelectReqIdRef.current) return;

            if (res.ok) {
              const aiData = await res.json();
              const isGenericWordFallback =
                !aiData.wordTranslationGeorgian ||
                aiData.wordTranslationGeorgian.includes('თალმუდური ტერმინი მოცემულ სუგიაში');
              const isGenericExplainFallback =
                !aiData.wordExplanationGeorgian ||
                aiData.wordExplanationGeorgian.includes('წარმოადგენს მსჯელობის საკვანძო ელემენტს');
              const isGenericSentFallback =
                !aiData.sentenceTranslationGeorgian ||
                aiData.sentenceTranslationGeorgian.includes('თალმუდის სტრიქონის კონტექსტუალური თარგმანი');

              if (!isGenericWordFallback || !isGenericSentFallback || aiData.sourceDetails) {
                appliedAi = !isGenericWordFallback || !isGenericSentFallback;
                const merged: WordSentenceAnalysisResult = {
                  wordTranslationHebrew:
                    lex?.translationHe ||
                    (!isGenericWordFallback ? aiData.wordTranslationHebrew : '') ||
                    instantResult.wordTranslationHebrew,
                  wordTranslationGeorgian:
                    lex?.translationKa ||
                    (!isGenericWordFallback
                      ? normalizeGeorgianJewishTerms(aiData.wordTranslationGeorgian)
                      : '') ||
                    instantResult.wordTranslationGeorgian,
                  wordTransliterationGeorgian:
                    lex?.translitKa ||
                    (!isGenericWordFallback ? aiData.wordTransliterationGeorgian : '') ||
                    instantResult.wordTransliterationGeorgian,
                  wordRootAndGrammar:
                    lex?.rootAndGrammar ||
                    (!isGenericWordFallback ? aiData.wordRootAndGrammar : '') ||
                    instantResult.wordRootAndGrammar,
                  wordExplanationGeorgian:
                    lex?.explanationKa ||
                    (!isGenericExplainFallback
                      ? normalizeGeorgianJewishTerms(aiData.wordExplanationGeorgian)
                      : '') ||
                    instantResult.wordExplanationGeorgian,
                  wordExplanationHebrew:
                    lex?.explanationHe ||
                    (!isGenericExplainFallback ? aiData.wordExplanationHebrew : '') ||
                    instantResult.wordExplanationHebrew,
                  sentenceTranslationHebrew:
                    (!isGenericSentFallback ? aiData.sentenceTranslationHebrew : '') ||
                    instantResult.sentenceTranslationHebrew,
                  sentenceTranslationGeorgian:
                    (!needsSentKa ? sentence.translationKa : '') ||
                    (!isGenericSentFallback
                      ? normalizeGeorgianJewishTerms(aiData.sentenceTranslationGeorgian)
                      : '') ||
                    instantResult.sentenceTranslationGeorgian,
                  sentenceExplanationGeorgian:
                    (!needsExplainKa ? sentence.explanationKa : '') ||
                    (!isGenericSentFallback
                      ? normalizeGeorgianJewishTerms(aiData.sentenceExplanationGeorgian)
                      : '') ||
                    instantResult.sentenceExplanationGeorgian,
                  sentenceExplanationHebrew:
                    aiData.sentenceExplanationHebrew || instantResult.sentenceExplanationHebrew,
                  sugyaRole: aiData.sugyaRole || instantResult.sugyaRole,
                  sourceDetails: aiData.sourceDetails || builtinSource,
                };
                if (reqId === latestSelectReqIdRef.current) {
                  setAnalysisResult(merged);
                }
                if (appliedAi) {
                  setAnalysisCache((prev) => ({ ...prev, [cacheKey]: merged }));
                }
              }
            }
          } catch {
            // Fall through to phrase-based live translation fallback
          }

          if (reqId !== latestSelectReqIdRef.current) return;

          // 2) If contextual AI is unavailable (e.g. missing key, offline, or generic output), fall back to
          //    live Georgian translation of the tight local clause & word.
          if (!appliedAi) {
            const fallbackResult = await buildContextualFallback();
            if (reqId !== latestSelectReqIdRef.current) return;
            setAnalysisResult(fallbackResult);
            setAnalysisCache((prev) => ({ ...prev, [cacheKey]: fallbackResult }));
          }
        } catch {
          // Keep instantResult
        } finally {
          if (reqId === latestSelectReqIdRef.current) {
            setAnalysisLoading(false);
          }
        }
      } else {
        setAnalysisCache((prev) => ({ ...prev, [cacheKey]: instantResult }));
      }
    },
    [activeRealm, currentTractate, selectedDafId, analysisCache, selectedTarget, wordExplainStage]
  );

  // If user switches to 'source-lookup' and sourceDetails isn't populated yet, fetch it on demand
  const handleSelectMode = useCallback(
    async (mode: AnalysisMode) => {
      setActiveMode(mode);
      if (
        mode === 'source-lookup' &&
        selectedTarget &&
        analysisResult &&
        !analysisResult.sourceDetails
      ) {
        const builtin = findBuiltinSourceForText(
          `${selectedTarget.word} ${selectedTarget.sentence.hebrewText}`
        );
        if (builtin) {
          setAnalysisResult((prev) => (prev ? { ...prev, sourceDetails: builtin } : prev));
          return;
        }

        setAnalysisLoading(true);
        try {
          const res = await fetch(getBackendUrl('/api/talmud/source-lookup'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              word: selectedTarget.word,
              sentence: selectedTarget.sentence.hebrewText,
              tractate: currentTractate.nameKa,
              daf: selectedDafId,
            }),
          });
          if (res.ok) {
            const srcData: SourceLookupResult = await res.json();
            setAnalysisResult((prev) =>
              prev ? { ...prev, sourceDetails: srcData } : prev
            );
          }
        } catch {
          // Keep default fallback inside WordSentencePopover
        } finally {
          setAnalysisLoading(false);
        }
      }
    },
    [selectedTarget, analysisResult, currentTractate, selectedDafId]
  );

  const handlePrevAmud = useCallback(
    (fromBottomBar = false) => {
      if (fromBottomBar) {
        lastBottomNavClickRef.current = Date.now();
        setHideBarsOnScroll(false);
      }
      setPageTurnDirection(-1);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery('');
      playBookPageTurnSound();
      const idx = dafList.indexOf(selectedDafId);
      if (idx > 0) {
        setSelectedDafId(dafList[idx - 1]);
      } else {
        const trIdx = TRACTATES.findIndex((t) => t.id === currentTractate.id);
        const prevTr =
          trIdx > 0 ? TRACTATES[trIdx - 1] : TRACTATES[TRACTATES.length - 1];
        const prevDafList = generateDafListForTractate(prevTr.lastDaf);
        setSelectedTractateId(prevTr.id);
        setSelectedDafId(prevDafList[prevDafList.length - 1] || '2a');
      }
    },
    [dafList, selectedDafId, currentTractate]
  );

  const handleNextAmud = useCallback(
    (fromBottomBar = false) => {
      if (fromBottomBar) {
        lastBottomNavClickRef.current = Date.now();
        setHideBarsOnScroll(false);
      }
      setPageTurnDirection(1);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery('');
      playBookPageTurnSound();
      const idx = dafList.indexOf(selectedDafId);
      if (idx >= 0 && idx < dafList.length - 1) {
        setSelectedDafId(dafList[idx + 1]);
      } else {
        const trIdx = TRACTATES.findIndex((t) => t.id === currentTractate.id);
        const nextTr =
          trIdx >= 0 && trIdx < TRACTATES.length - 1
            ? TRACTATES[trIdx + 1]
            : TRACTATES[0];
        setSelectedTractateId(nextTr.id);
        setSelectedDafId('2a');
      }
    },
    [dafList, selectedDafId, currentTractate]
  );

  const adjacentDafContextCacheRef = useRef<
    Record<string, { dafExcerptHe: string; dafReferenceKa?: string }>
  >({});

  const handleAudioSyncNavigateToDaf = useCallback(
    (targetDafId: string) => {
      const clean = targetDafId.trim().toLowerCase();
      const curIdx = dafList.indexOf(selectedDafId);
      const nextIdx = dafList.indexOf(clean);
      if (nextIdx < 0 || clean === selectedDafId) return;
      setPageTurnDirection(curIdx >= 0 && nextIdx < curIdx ? -1 : 1);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery('');
      playBookPageTurnSound();
      setSelectedDafId(clean);
    },
    [dafList, selectedDafId]
  );

  const handleLoadAdjacentDafContext = useCallback(
    async (
      targetDafId: string
    ): Promise<{ dafExcerptHe: string; dafReferenceKa?: string } | null> => {
      const cleanDafId = targetDafId.trim().toLowerCase();
      const cacheKey = `${currentTractate.id}:${cleanDafId}`;
      const memCached = adjacentDafContextCacheRef.current[cacheKey];
      if (memCached) return memCached;

      try {
        const offlineRec = await getDafFromOfflineStorage(currentTractate.id, cleanDafId);
        if (offlineRec?.dafData && offlineRec.dafData.tractateId === currentTractate.id) {
          const allSents = [
            ...(offlineRec.dafData.mishnah || []),
            ...(offlineRec.dafData.gemara || []),
          ];
          const excerptHe = allSents
            .map((s) => s.hebrewText || s.hebrew)
            .filter(Boolean)
            .join('\n')
            .slice(0, 10_000);
          const refKa = allSents
            .map((s, idx) => {
              const he = (s.hebrewText || s.hebrew || '').trim();
              const ka = (s.translationKa || s.explanationKa || '').trim();
              if (!he && !ka) return '';
              const tag = s.source === 'mishnah' ? 'მიშნა' : 'გემარა';
              return ka ? `[${idx + 1} • ${tag}] ${he}\n→ ${ka}` : `[${idx + 1} • ${tag}] ${he}`;
            })
            .filter(Boolean)
            .join('\n')
            .slice(0, 12_000);
          if (excerptHe) {
            const payload = { dafExcerptHe: excerptHe, dafReferenceKa: refKa || undefined };
            adjacentDafContextCacheRef.current[cacheKey] = payload;
            return payload;
          }
        }
      } catch {
        // Fallback to network / curated
      }

      try {
        const resp = await fetch(
          `https://www.sefaria.org/api/texts/${encodeURIComponent(
            `${currentTractate.id}.${cleanDafId}`
          )}?commentary=0&context=0`
        );
        if (resp.ok) {
          const j = await resp.json();
          const hSegs = flattenSefariaTextArray(j.he);
          const eSegs = flattenSefariaTextArray(j.text);
          if (hSegs.length > 0) {
            const excerptHe = hSegs.join('\n').slice(0, 10_000);
            const refKa = hSegs
              .map((he, idx) =>
                eSegs[idx] ? `[${idx + 1}] ${he}\n→ ${eSegs[idx]}` : `[${idx + 1}] ${he}`
              )
              .join('\n')
              .slice(0, 12_000);
            const payload = { dafExcerptHe: excerptHe, dafReferenceKa: refKa || undefined };
            adjacentDafContextCacheRef.current[cacheKey] = payload;
            return payload;
          }
        }
      } catch {
        // Fallback to curated/dynamic
      }

      const base = getCuratedOrDynamicDaf(
        currentTractate.id,
        cleanDafId,
        currentTractate.nameHe,
        currentTractate.nameKa
      );
      const fallbackSents = [...(base.mishnah || []), ...(base.gemara || [])];
      const fallbackHe = fallbackSents
        .map((s) => s.hebrewText || s.hebrew)
        .filter(Boolean)
        .join('\n')
        .slice(0, 10_000);
      if (!fallbackHe) return null;
      const fallbackPayload = { dafExcerptHe: fallbackHe };
      adjacentDafContextCacheRef.current[cacheKey] = fallbackPayload;
      return fallbackPayload;
    },
    [currentTractate.id, currentTractate.nameHe, currentTractate.nameKa]
  );

  const formatNoteTimestamp = () =>
    new Date().toLocaleString('ka-GE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const handleAddNote = (noteText: string) => {
    const trimmed = noteText.trim();
    if (!selectedTarget || !trimmed) return;
    const newNote: ScholarNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tractateId: currentTractate.id,
      dafId: selectedDafId,
      sentenceId: selectedTarget.sentence.id,
      word: selectedTarget.word,
      hebrewSnippet: selectedTarget.sentence.hebrewText.slice(0, 90),
      noteText: trimmed,
      createdAt: formatNoteTimestamp(),
      authorName: currentUser?.fullName || undefined,
      replies: [],
    };
    setNotes((prev) => [newNote, ...prev]);
  };

  const handleAddDafNote = (sectionLabel: string, noteText: string) => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    const firstSentence =
      dafData.mishnah[0] || dafData.gemara[0] || dafData.rashi[0];
    const newNote: ScholarNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tractateId: currentTractate.id,
      dafId: selectedDafId,
      sentenceId: firstSentence?.id || `${currentTractate.id}-${selectedDafId}`,
      word: sectionLabel || 'მთლიანი დაფი (כל הדף)',
      hebrewSnippet: firstSentence ? firstSentence.hebrewText.slice(0, 90) : `${currentTractate.nameHe} ${selectedDafId}`,
      noteText: trimmed,
      createdAt: formatNoteTimestamp(),
      authorName: currentUser?.fullName || undefined,
      replies: [],
    };
    setNotes((prev) => [newNote, ...prev]);
  };

  const handleUpdateNote = (id: string, noteText: string, sectionLabel?: string) => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    const updatedAt = formatNoteTimestamp();
    setNotes((prev) =>
      prev.map((n) =>
        n.id === id
          ? {
              ...n,
              noteText: trimmed,
              word: sectionLabel !== undefined ? sectionLabel : n.word,
              updatedAt,
            }
          : n
      )
    );
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleAddNoteReply = (noteId: string, replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    const newReply = {
      id: `reply-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      createdAt: formatNoteTimestamp(),
      authorName: currentUser?.fullName || undefined,
    };
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: [...(n.replies || []), newReply],
            }
          : n
      )
    );
  };

  const handleUpdateNoteReply = (noteId: string, replyId: string, replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    const updatedAt = formatNoteTimestamp();
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: (n.replies || []).map((r) =>
                r.id === replyId ? { ...r, text: trimmed, updatedAt } : r
              ),
            }
          : n
      )
    );
  };

  const handleDeleteNoteReply = (noteId: string, replyId: string) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: (n.replies || []).filter((r) => r.id !== replyId),
            }
          : n
      )
    );
  };

  const handlePrevTurSiman = useCallback(
    (fromBottomBar = false) => {
      if (fromBottomBar) {
        lastBottomNavClickRef.current = Date.now();
        setHideBarsOnScroll(false);
      }
      setTurPageDirection(-1);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery('');
      playBookPageTurnSound();
      if (turSiman > 1) {
        setTurSiman(turSiman - 1);
      } else {
        const curIdx = TUR_BOOKS.findIndex((b) => b.id === currentTurBook.id);
        const prevVol =
          curIdx > 0 ? TUR_BOOKS[curIdx - 1] : TUR_BOOKS[TUR_BOOKS.length - 1];
        setTurBookId(prevVol.id);
        setTurSiman(prevVol.chaptersCount);
      }
    },
    [turSiman, currentTurBook]
  );

  const handleNextTurSiman = useCallback(
    (fromBottomBar = false) => {
      if (fromBottomBar) {
        lastBottomNavClickRef.current = Date.now();
        setHideBarsOnScroll(false);
      }
      setTurPageDirection(1);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery('');
      playBookPageTurnSound();
      if (turSiman < currentTurBook.chaptersCount) {
        setTurSiman(turSiman + 1);
      } else {
        const curIdx = TUR_BOOKS.findIndex((b) => b.id === currentTurBook.id);
        const nextVol =
          curIdx >= 0 && curIdx < TUR_BOOKS.length - 1
            ? TUR_BOOKS[curIdx + 1]
            : TUR_BOOKS[0];
        setTurBookId(nextVol.id);
        setTurSiman(1);
      }
    },
    [turSiman, currentTurBook]
  );

  const handleToggleDafComplete = (dafKey: string) => {
    const isMarkingComplete = !completedDapim.includes(dafKey);
    setCompletedDapim((prev) =>
      prev.includes(dafKey) ? prev.filter((k) => k !== dafKey) : [...prev, dafKey]
    );
    if (isMarkingComplete) {
      const [trId, dId] = dafKey.split(':');
      const turVol = TUR_BOOKS.find((b) => b.id === trId);
      if (turVol) {
        const sNum = Number(dId) || turSiman;
        emitDafCompletedCelebration({
          dafKey,
          labelKa: `${turVol.nameKa.split(' (')[0]} • სიმანი ${sNum}`,
          labelHe: `${turVol.nameHe} סי׳ ${numberToHebrewGematria(sNum)}`,
        });
        return;
      }
      const trObj = TRACTATES.find((tr) => tr.id === trId) || currentTractate;
      emitDafCompletedCelebration({
        dafKey,
        labelKa: `${trObj.nameKa} • დაფი ${dId || selectedDafId}`,
        labelHe: `${trObj.nameHe} דף ${dId || selectedDafId}`,
      });
    }
  };

  const handleNavigateFromVoiceOrAi = useCallback(
    (
      tractateId: string,
      dafId: string,
      sectionId?: string,
      highlightQuery?: string,
      navOptions?: { skipInitialScroll?: boolean }
    ) => {
      const cleanTractate =
        TRACTATES.find(
          (tr) =>
            tr.id.toLowerCase() === tractateId.trim().toLowerCase() ||
            tr.nameKa === tractateId.trim() ||
            tr.nameHe === tractateId.trim()
        ) ||
        TRACTATES.find((tr) => tr.id === tractateId) ||
        currentTractate;

      let cleanDafId = dafId.trim().toLowerCase();
      if (/^\d+$/.test(cleanDafId)) {
        cleanDafId = `${cleanDafId}a`;
      }
      const validDapim = generateDafListForTractate(cleanTractate.lastDaf);
      if (!validDapim.includes(cleanDafId)) {
        cleanDafId = validDapim[0] || '2a';
      }

      setActiveRealm('talmud');
      setWorkspaceTab('daf');
      setPageTurnDirection(1);
      setSelectedSederId('all');
      setSelectedTractateId(cleanTractate.id);
      setSelectedDafId(cleanDafId);
      setSelectedTarget(null);
      setWordExplainStage('none');
      setSearchHighlightQuery(highlightQuery ? highlightQuery.trim() : '');
      if (!navOptions?.skipInitialScroll) {
        setRestoreScrollTrigger((c) => c + 1);
      }

      const instantBase = getCuratedOrDynamicDaf(
        cleanTractate.id,
        cleanDafId,
        cleanTractate.nameHe,
        cleanTractate.nameKa
      );
      const instantComms = getBuiltinSefariaCommentaries(cleanTractate.id, cleanDafId);
      setDafData({
        ...instantBase,
        allCommentaries:
          instantBase.allCommentaries && instantBase.allCommentaries.length > 0
            ? instantBase.allCommentaries
            : instantComms,
      });

      if (navOptions?.skipInitialScroll) {
        return;
      }

      const scrollToTarget = () => {
        if (sectionId) {
          const el = document.getElementById(sectionId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        }
        const anchorEl = document.getElementById('talmud-daf-folio-anchor');
        if (anchorEl) {
          anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      };

      requestAnimationFrame(scrollToTarget);
      setTimeout(scrollToTarget, 140);
    },
    [currentTractate]
  );

  const handleNavigateFromShasSearch = useCallback(
    (item: ShasSearchResultItem, options?: ShasJumpOptions) => {
      const sectionMeta = SHAS_SECTION_LABELS[item.section];
      const targetPhrase = (item.matchedPhraseHe || item.plainSnippetHe || '').trim();
      handleNavigateFromVoiceOrAi(
        item.tractateId,
        item.dafId,
        sectionMeta?.domSectionId,
        targetPhrase,
        { skipInitialScroll: true }
      );

      if (typeof window === 'undefined') return;
      const requestId = `shas-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const focusDetail = {
        requestId,
        tractateId: item.tractateId,
        dafId: item.dafId,
        section: item.section,
        phrase: targetPhrase,
        focusCommentary: Boolean(options?.focusCommentary),
        activatedAt: Date.now(),
      };
      window.dispatchEvent(new CustomEvent('talmud-shas-search-focus', { detail: focusDetail }));
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('talmud-shas-search-focus', { detail: focusDetail })
        );
      }, 280);
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('talmud-shas-commentary-focus', {
            detail: {
              tractateId: item.tractateId,
              dafId: item.dafId,
              section: item.section,
              phrase: targetPhrase,
              focusCommentary: Boolean(options?.focusCommentary),
            },
          })
        );
      }, 120);
    },
    [handleNavigateFromVoiceOrAi]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onNavigateReq = (e: Event) => {
      const detail = (
        e as CustomEvent<{ item?: ShasSearchResultItem; options?: ShasJumpOptions }>
      ).detail;
      if (detail?.item) {
        handleNavigateFromShasSearch(detail.item, detail.options);
      }
    };
    window.addEventListener('talmud-shas-navigate-request', onNavigateReq);
    return () => {
      window.removeEventListener('talmud-shas-navigate-request', onNavigateReq);
    };
  }, [handleNavigateFromShasSearch]);

  const activeLangObj =
    LANGUAGE_OPTIONS.find((l) => l.id === uiLang) || LANGUAGE_OPTIONS[0];

  const barsHidden = hideBarsOnScroll;
  const isMobileChavrutaSplitActive =
    !isDesktopSplitViewport && isAiChavrutaOpen && !isAiChavrutaFloating && !isGlobeOpen;
  const isTopHeaderHidden =
    activeRealm === 'sefaria-ka' ||
    workspaceTab === 'torah-ai' ||
    (!isMobileChavrutaSplitActive &&
      (barsHidden ||
        isDafMobileFullscreen ||
        isDafSearchOpen ||
        isGazeHudOpen ||
        isAudioSyncOpen));

  useEffect(() => {
    const shouldMeasureHeader =
      isMobileChavrutaSplitActive || workspaceTab === 'torah-ai';
    if (typeof window === 'undefined' || !shouldMeasureHeader || activeRealm === 'sefaria-ka') {
      return;
    }
    const measureHeader = () => {
      const h = topHeaderRef.current?.getBoundingClientRect().height ?? 0;
      setMobileSplitTopOffset(h > 20 ? Math.ceil(h) : 56);
    };
    measureHeader();
    const raf = window.requestAnimationFrame(measureHeader);
    window.addEventListener('resize', measureHeader, { passive: true });
    const headerEl = topHeaderRef.current;
    const ro = headerEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureHeader) : null;
    if (ro && headerEl) ro.observe(headerEl);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measureHeader);
      ro?.disconnect();
    };
  }, [isMobileChavrutaSplitActive, workspaceTab, activeRealm, isScrolledCompact]);

  return (
    <div
      data-talmud-app="true"
      style={
        {
          '--sacred-folio-h-mobile': isDafMobileFullscreen
            ? '100dvh'
            : isMobileChavrutaSplitActive
              ? `calc(${Number((mobileChavrutaRatio * 100).toFixed(2))}dvh - ${Math.round(mobileSplitTopOffset * mobileChavrutaRatio)}px)`
              : `calc(100dvh - ${(barsHidden ? 0 : 64) + (isDockCollapsed ? 12 : 124)}px)`,
          '--sacred-folio-h-desktop': isDafMobileFullscreen
            ? '100dvh'
            : `calc(100dvh - ${(barsHidden ? 0 : 68) + (isDockCollapsed ? 12 : 140)}px)`,
        } as React.CSSProperties
      }
      className={`min-h-screen w-full max-w-[100vw] overflow-x-clip ${
        isMobileChavrutaSplitActive
          ? 'h-[100dvh] overflow-hidden pb-0'
          : isDafMobileFullscreen || activeRealm === 'sefaria-ka'
            ? 'pt-0 pb-0'
            : `${barsHidden ? 'pt-0' : 'pt-[60px] sm:pt-[64px]'} ${isDockCollapsed ? 'pb-0' : 'pb-28'}`
      } transition-all duration-300 ${
        isClassicPalette
          ? theme === 'celestial-slate'
            ? 'bg-[#EEF5FC] text-[#0B2147]'
            : isDark
              ? 'bg-[#051029] text-[#E6F2FF]'
              : 'bg-[#EEF5FC] text-[#0B2147]'
          : theme === 'celestial-slate'
            ? 'bg-[#F2F0EB] text-[#1A1C22]'
            : isDark
              ? 'bg-[#111216] text-[#F5F2EB]'
              : 'bg-[#F2F0EB] text-[#1A1C22]'
      }`}
    >
      {/* FIXED CRYSTAL TOP HEADER — SWIPE-ONLY HIDE/REVEAL (GRAPHITE & GOLD / CLASSIC SAPPHIRE) */}
      <header
        ref={topHeaderRef}
        data-crystal-bar="true"
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          startTopHeaderSwipe(e.clientY, e.clientX, 'pointer', e.target);
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            startTopHeaderSwipe(e.touches[0].clientY, e.touches[0].clientX, 'touch', e.target);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 1) {
            moveTopHeaderSwipe(e.touches[0].clientY, e.touches[0].clientX, 'touch', e.target);
          }
        }}
        onTouchEnd={(e) => {
          endTopHeaderSwipe(e.changedTouches[0]?.clientY, 'touch');
        }}
        onTouchCancel={() => {
          topHeaderSwipeRef.current = null;
          setTopHeaderDragOffsetY(0);
        }}
        style={{
          background: isClassicPalette
            ? 'linear-gradient(180deg, rgba(12, 37, 84, 0.96) 0%, rgba(7, 24, 59, 0.97) 54%, rgba(3, 11, 30, 0.98) 100%)'
            : 'linear-gradient(180deg, rgba(35, 37, 44, 0.96) 0%, rgba(22, 24, 30, 0.97) 54%, rgba(14, 15, 19, 0.98) 100%)',
          boxShadow: isClassicPalette
            ? '0 4px 22px rgba(56, 189, 248, 0.28), 0 2px 10px rgba(2, 8, 25, 0.62), inset 0 -1px 0 rgba(186, 230, 253, 0.56)'
            : '0 4px 22px rgba(198, 158, 75, 0.22), 0 2px 10px rgba(0, 0, 0, 0.58), inset 0 -1px 0 rgba(212, 180, 106, 0.52)',
          ...(topHeaderDragOffsetY !== 0 && !isTopHeaderHidden
            ? { transform: `translateY(${topHeaderDragOffsetY}px)`, transition: 'none' }
            : {}),
        }}
        className={`fixed top-0 left-0 right-0 z-[95] w-full max-w-[100vw] box-border px-1.5 sm:px-4 lg:px-6 rounded-b-[20px] sm:rounded-b-[24px] border-b-[1.5px] ${
          isClassicPalette ? 'border-[#38BDF8]/80 text-[#F0F9FF]' : 'border-[#C69E4B]/80 text-[#F5F2EB]'
        } ${
          isScrolledCompact
            ? 'pt-[max(0.375rem,env(safe-area-inset-top))] pb-2 sm:py-1.5'
            : 'pt-[max(0.375rem,env(safe-area-inset-top))] pb-2 sm:py-2'
        } backdrop-blur-xl flex items-center justify-between gap-1.5 sm:gap-3 transition-all duration-300 ease-in-out ${
          isTopHeaderHidden
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        {/* Left Brand Zone: Deep Recessed 3D Glass Socket with Golden Rim + Spinning Sphere Crown & Magen David */}
        <div className="crystal-sphere-socket shrink-0">
          <button
            type="button"
            data-raw-btn="true"
            onClick={() => setIsLogoMenuOpen((v) => !v)}
            title="აპლიკაციის მენიუ — კრისტალური სამეფო გვირგვინი და მბრუნავი მაგენ დავითი"
            aria-label="აპლიკაციის მენიუ"
            className="crystal-orb relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none"
          >
            <AxialRotatingSphereCanvas accentColor={isClassicPalette ? '#38BDF8' : '#C69E4B'} idx={0} />
            <motion.span
              animate={{ rotateY: [0, 360] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
              style={{ transformStyle: 'preserve-3d' }}
              className="relative z-10 flex items-center justify-center"
            >
              <SpinningCrystalCrownMagenDavidEmblem size={24} />
            </motion.span>
          </button>
        </div>

        {/* Center Recessed Groove — Mirrors Bottom Dock Pill Groove */}
        <div
          className={`flex-1 min-w-0 rounded-full p-[3px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.88)] overflow-hidden ${
            isClassicPalette
              ? 'bg-gradient-to-b from-[#030B1E]/95 to-[#0B224B]/72 border border-[#38BDF8]/30'
              : 'bg-gradient-to-b from-[#0B0C0F]/95 to-[#1E2028]/68 border border-[#C69E4B]/28'
          }`}
        >
          <div data-top-header-scroll="true" className="w-full flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar flex-nowrap whitespace-nowrap scroll-smooth rounded-full px-0.5 sm:px-1 py-0.5 [mask-image:linear-gradient(to_right,transparent,black_6px,black_calc(100%-10px),transparent)] sm:[mask-image:none]">
          {/* Tab Concept Switcher styled to match bottom dock pills */}
          <div
            className={`inline-flex items-center gap-0.5 sm:gap-1 p-0.5 rounded-full shrink-0 ${
              isClassicPalette
                ? 'border border-[#38BDF8]/28 bg-[#051029]/82'
                : 'border border-[#C69E4B]/26 bg-[#111318]/80'
            }`}
          >
            {(
              activeRealm === 'torah'
                ? ([
                    { id: 'daf', icon: '📜', labelKa: 'ხუმაში', title: 'რეალური ხუმაშის ფურცელი' },
                    { id: 'controls', icon: '🧭', labelKa: 'ფარაშა', title: 'წიგნი, 54 ფარაშა, თავი და პარამეტრები' },
                    { id: 'chavruta', icon: '', labelKa: 'Chavruta', title: 'Chavruta AI Rabbi — Real-time Beit Midrash study partner (Imaginary AI, Not a Posek)' },
                    { id: 'torah-ai', icon: '📖', labelKa: 'თორის AI', title: 'ინტერაქტიული თორის AI რაბი — წყაროებით გადამოწმებული კვლევა' },
                    { id: 'study-hub', icon: '🏛️', labelKa: 'მეფორშიმები', title: 'სეფარიას მეფორშიმები (რაში, რამბანი, იბნ ყეზრა...)' },
                  ] as const)
                : ([
                    { id: 'daf', icon: '📜', labelKa: 'დაფი', title: 'წმინდა დაფის მთავარი ეკრანი' },
                    { id: 'controls', icon: '🧭', labelKa: 'ტრაქტატი', title: 'კასკადური სარჩევი (სედერი • ტრაქტატი • ფერეკი • მიშნა)' },
                    { id: 'chavruta', icon: '', labelKa: 'Chavruta', title: 'Chavruta AI Rabbi — Real-time Beit Midrash study partner (Imaginary AI, Not a Posek)' },
                    { id: 'torah-ai', icon: '📖', labelKa: 'თორის AI', title: 'ინტერაქტიული თორის AI რაბი — წყაროებით გადამოწმებული კვლევა' },
                    { id: 'study-hub', icon: '🏛️', labelKa: 'სასწავლო', title: 'შენიშვნები, არამეული ლექსიკონი, ბრძენნი და ფლეშ-ბარათები' },
                  ] as const)
            ).map((tab) => {
              if (tab.id === 'chavruta') {
                return (
                  <React.Fragment key={tab.id}>
                    <button
                      type="button"
                      data-testid="chavruta-ai-header-toggle"
                      aria-pressed={isAiChavrutaOpen}
                      onClick={() => {
                        setIsAiChavrutaOpen((prev) => {
                          const next = !prev;
                          if (!next) setIsAiChavrutaFloating(false);
                          return next;
                        });
                      }}
                      className={`h-[30px] sm:h-[34px] px-2 sm:px-3 rounded-full border text-[10.5px] sm:text-xs font-extrabold inline-flex items-center gap-1 transition-all duration-300 cursor-pointer whitespace-nowrap shrink-0 ${
                        isAiChavrutaOpen
                          ? 'bg-gradient-to-b from-amber-400 to-amber-500 border-amber-200 text-stone-950 shadow-[0_0_14px_rgba(245,198,92,0.45)]'
                          : 'border-[#D4A44A]/45 bg-[#1C1E25]/88 hover:bg-[#2A2D37] text-[#F2D89D]'
                      }`}
                      title={tab.title}
                    >
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span>{tab.labelKa}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="top-bar-sefaria-btn"
                      aria-pressed={activeRealm === 'sefaria-ka'}
                      onClick={handleOpenFullSefariaButton}
                      className={`h-[30px] sm:h-[34px] px-2 sm:px-3 rounded-full border text-[10.5px] sm:text-xs font-extrabold inline-flex items-center gap-1 transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                        activeRealm === 'sefaria-ka'
                          ? 'bg-gradient-to-b from-[#DFC27C] to-[#C69E4B] border-[#F2D89D] text-[#090C11]'
                          : 'border-[#C69E4B]/55 bg-[#1A2130]/92 hover:bg-[#252E42] text-[#E5C47A]'
                      }`}
                      title="სრული სეფარია (ქართული)"
                    >
                      <Library className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span>სეფარია</span>
                    </button>
                  </React.Fragment>
                );
              }
              const active = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  data-testid={tab.id === 'torah-ai' ? 'torah-ai-header-tab' : undefined}
                  onClick={() => {
                    setWorkspaceTab(tab.id);
                    if (tab.id === 'torah-ai') {
                      setIsGlobalBottomSheetOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                      return;
                    }
                    if (activeRealm === 'torah') {
                      if (tab.id === 'daf') {
                        setIsGlobalBottomSheetOpen(false);
                        dispatchTorahCmd({ type: 'set-display-mode', mode: 'chumash' });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      } else if (tab.id === 'controls') {
                        setIsGlobalBottomSheetOpen((v) => !v);
                      } else if (tab.id === 'study-hub') {
                        dispatchTorahCmd({ type: 'open-comments' });
                      }
                      return;
                    }
                    if (tab.id === 'daf') {
                      setShowAboveDaf(false);
                      document
                        .getElementById('talmud-daf-folio-anchor')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    } else if (tab.id === 'controls') {
                      setIsCascadingSelectorOpen(true);
                    } else if (tab.id === 'study-hub') {
                      setIsStudyCenterSheetOpen((v) => !v);
                    }
                  }}
                  title={tab.title}
                  style={
                    active
                      ? {
                          background:
                            'linear-gradient(180deg, rgba(58, 40, 20, 0.94) 0%, rgba(34, 22, 10, 0.97) 55%, rgba(22, 14, 6, 0.99) 100%)',
                          boxShadow:
                            'inset 0 1px 1.5px rgba(228,207,163, 0.30), inset 0 -3px 6px rgba(0, 0, 0, 0.65), 0 2px 8px rgba(0, 0, 0, 0.45)',
                        }
                      : undefined
                  }
                  className={`h-[30px] sm:h-[34px] px-2 sm:px-3 rounded-full text-[10.5px] sm:text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                    active
                      ? 'border-[#C69E4B]/90 text-[#E4CFA3]'
                      : 'border-transparent text-[#E6DFD1]/90 hover:text-white hover:bg-[#D4A44A]/15'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="hidden sm:inline-flex">
                      <AnimatedGlobeIconWrapper duration={6}>
                        <span className="text-xs select-none">{tab.icon}</span>
                      </AnimatedGlobeIconWrapper>
                    </span>
                    <span>{tab.labelKa}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Settings Trigger inside scrollable toolbar */}
          <button
            type="button"
            onClick={() => {
              setIsSettingsModalOpen(true);
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            className="h-8 sm:h-9 px-2.5 rounded-full border border-[#D4A44A]/32 bg-[#1C1E25]/88 hover:bg-[#2A2D37] text-[#F5F2EB] text-[11px] sm:text-xs font-black flex items-center gap-1.5 transition-all duration-300 cursor-pointer shrink-0 shadow-xs"
            title="პარამეტრების მენიუ"
          >
            <AnimatedGlobeIconWrapper duration={6.5}>
              <Settings className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            </AnimatedGlobeIconWrapper>
            <span className="hidden sm:inline">პარამეტრები</span>
          </button>

          {/* Export & Download Trigger inside scrollable toolbar */}
          <button
            type="button"
            onClick={() => {
              setIsExportModalOpen(true);
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            className={`h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] sm:text-xs font-black flex items-center gap-1.5 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              isDark
                ? 'bg-amber-950/70 hover:bg-amber-900 border-amber-600/50 text-amber-200'
                : 'bg-amber-100/80 hover:bg-amber-200/90 border-amber-400 text-amber-950'
            }`}
            title="პროექტისა და კოდის ექსპორტი (Source Code ZIP, Full ZIP, APK)"
          >
            <Archive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="font-extrabold">ექსპორტი</span>
          </button>

          {/* 0a) Live Online Users Counter & Modern Auth Trigger */}
          <button
            type="button"
            onClick={() => {
              setIsAuthModalOpen(true);
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            title="ამჟამად აპლიკაციაში ონლაინ მყოფი მომხმარებლები და რეგისტრაცია"
            className="h-8 sm:h-9 px-2.5 rounded-xl border border-emerald-600/70 bg-emerald-100 hover:bg-emerald-200/90 dark:bg-emerald-950/90 dark:hover:bg-emerald-900 text-emerald-950 dark:text-emerald-100 text-[11px] sm:text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs transition-all"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-pulse shrink-0" />
            <AnimatedGlobeIconWrapper duration={5.5}>
              <Users className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-300 shrink-0" />
            </AnimatedGlobeIconWrapper>
            <span className="tabular-nums font-black text-emerald-950 dark:text-emerald-100">{onlineCount}</span>
            <span className="hidden xl:inline text-[11px] font-black text-emerald-950 dark:text-emerald-100">
              {currentUser ? currentUser.fullName.split(' ')[0] : t.onlineLabel}
            </span>
          </button>

          {/* 0b) 3D Galactic Globe Trigger */}
          <button
            type="button"
            onClick={() => {
              openGlobeSafely();
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            title="გალაქტიკური 3D გლობუსი"
            className="h-8 sm:h-9 px-2.5 rounded-xl border border-[#C5B49D] dark:border-amber-500/30 bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] text-[#120B04] dark:text-[#FAF5EB] text-[11px] sm:text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs transition-all"
          >
            <AnimatedMiniGlobeIcon sizeClass="w-5 h-5 sm:w-5.5 sm:h-5.5" iconSizeClass="w-2.5 h-2.5 sm:w-3 sm:h-3" />
            <span className="hidden lg:inline">{t.globeBtn}</span>
          </button>

          {/* 0c) Crystal Mouse Joystick & Smart Line Navigator Trigger */}
          <button
            type="button"
            onClick={() => {
              setIsJoystickOpen((v) => !v);
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            title="კრისტალური ჯოისტიკი & ვირტუალური მაუსი (სტრიქონებზე გადასვლა, ეკრანზე მოძრაობა, იად-თორა)"
            className={`h-8 sm:h-9 px-2.5 rounded-xl border text-[11px] sm:text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 transition-all shadow-xs ${
              isJoystickOpen
                ? 'bg-[#78350F] dark:bg-amber-600 text-white border-[#4E2106] dark:border-amber-300 shadow-sm ring-1 ring-[#78350F]/40'
                : 'border-[#C5B49D] dark:border-amber-500/30 bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] text-[#120B04] dark:text-[#FAF5EB]'
            }`}
          >
            <AnimatedGlobeIconWrapper duration={6}>
              <Gamepad2 className="w-4 h-4 text-amber-700 dark:text-amber-400 stroke-[2.2] shrink-0" />
            </AnimatedGlobeIconWrapper>
            <span className="hidden lg:inline">ჯოისტიკი</span>
          </button>

          {/* 1) Above-Daf Show/Hide Button */}
          <button
            type="button"
            onClick={() => setShowAboveDaf((v) => !v)}
            className={`h-8 sm:h-9 min-w-[32px] sm:min-w-[36px] px-2.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              showAboveDaf
                ? 'bg-[#78350F] dark:bg-amber-600 text-white border-[#4E2106] dark:border-amber-300 shadow-sm'
                : 'bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] border-[#C5B49D] dark:border-amber-500/30 text-[#120B04] dark:text-[#FAF5EB]'
            }`}
            title="თალმუდის დაფის ზემოთ არსებული პანელის გამოჩენა / დამალვა"
          >
            <span className="flex flex-col items-center justify-center leading-none">
              <span className="w-3.5 sm:w-4 h-[2px] rounded-full bg-current mb-[2px]" />
              <AnimatedGlobeIconWrapper duration={5.8}>
                {showAboveDaf ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
              </AnimatedGlobeIconWrapper>
            </span>
            <span className="hidden xl:inline whitespace-nowrap">
              {t.abovePanel}
            </span>
          </button>

          {/* 2) Below-Daf Show/Hide Button */}
          <button
            type="button"
            onClick={() => setShowBelowDaf((v) => !v)}
            className={`h-8 sm:h-9 min-w-[32px] sm:min-w-[36px] px-2.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              showBelowDaf
                ? 'bg-[#78350F] dark:bg-amber-600 text-white border-[#4E2106] dark:border-amber-300 shadow-sm'
                : 'bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] border-[#C5B49D] dark:border-amber-500/30 text-[#120B04] dark:text-[#FAF5EB]'
            }`}
            title="თალმუდის დაფის ქვემოთ არსებული პანელის გამოჩენა / დამალვა"
          >
            <span className="flex flex-col items-center justify-center leading-none">
              <AnimatedGlobeIconWrapper duration={5.8}>
                {showBelowDaf ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
              </AnimatedGlobeIconWrapper>
              <span className="w-3.5 sm:w-4 h-[2px] rounded-full bg-current mt-[2px]" />
            </span>
            <span className="hidden xl:inline whitespace-nowrap">
              {t.belowPanel}
            </span>
          </button>

          {/* 2b) Recently Viewed Pages Trigger */}
          <button
            type="button"
            onClick={() => {
              setIsRecentDropdownOpen((v) => !v);
              setIsLangDropdownOpen(false);
            }}
            className={`h-8 sm:h-9 min-w-[32px] sm:min-w-[36px] px-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              isRecentDropdownOpen
                ? 'bg-[#78350F] dark:bg-amber-600 text-white border-[#4E2106] dark:border-amber-300 shadow-sm'
                : 'bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] border-[#C5B49D] dark:border-amber-500/30 text-[#120B04] dark:text-[#FAF5EB]'
            }`}
            title="ბოლოს ნანახი დაფები (Recently Viewed)"
          >
            <AnimatedGlobeIconWrapper duration={6.2}>
              <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            </AnimatedGlobeIconWrapper>
            <span className="hidden xl:inline whitespace-nowrap">{t.historyBtn}</span>
          </button>

          {/* 2c) Full Offline Library Button */}
          <button
            type="button"
            onClick={() => {
              setIsOfflineLibraryModalOpen(true);
              setIsRecentDropdownOpen(false);
              setIsLangDropdownOpen(false);
            }}
            className={`h-8 sm:h-9 min-w-[32px] sm:min-w-[36px] px-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              !isOnlineStatus
                ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-600 text-[#422006] dark:text-[#FAF5EB] shadow-sm'
                : 'bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] border-[#C5B49D] dark:border-amber-500/30 text-[#120B04] dark:text-[#FAF5EB]'
            }`}
            title="სრული ოფლაინ ბიბლიოთეკა და ტრაქტატების ჩამომტვირთავი"
          >
            <AnimatedGlobeIconWrapper duration={6}>
              {!isOnlineStatus ? (
                <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              ) : (
                <HardDrive className="w-3.5 h-3.5 text-amber-800 dark:text-[#DECAA9] shrink-0" />
              )}
            </AnimatedGlobeIconWrapper>
            <span className="hidden xl:inline whitespace-nowrap">{t.offlineShas}</span>
            {offlineCachedCount > 0 && (
              <span className="hidden sm:inline px-1.5 py-0.2 rounded-full text-[10px] bg-[#6B4226] border border-[#C49A6C]/60 text-[#FAF5EB] font-bold">
                {offlineCachedCount}
              </span>
            )}
          </button>

          {/* 3) Language Dropdown Trigger — Animated Mini Globe Icon */}
          <button
            type="button"
            onClick={() => {
              setIsLangDropdownOpen((v) => !v);
              setIsRecentDropdownOpen(false);
            }}
            className={`h-8 sm:h-9 px-2 rounded-xl border text-[11px] sm:text-xs font-black flex items-center gap-1.5 transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              isLangDropdownOpen
                ? 'bg-[#78350F] dark:bg-amber-600 text-white border-[#4E2106] dark:border-amber-300 shadow-sm'
                : 'bg-white dark:bg-[#201812] hover:bg-[#FAF6F0] dark:hover:bg-[#2C211A] border-[#C5B49D] dark:border-amber-500/30 text-[#120B04] dark:text-[#FAF5EB]'
            }`}
            title="ენის არჩევა (7 ენა)"
          >
            <AnimatedMiniGlobeIcon sizeClass="w-5 h-5" iconSizeClass="w-2.5 h-2.5" />
            <span className="uppercase tracking-tight font-black">{activeLangObj.short}</span>
            <ChevronDown
              className={`w-3 h-3 shrink-0 transition-transform duration-300 ${
                isLangDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* 3a) Direct Torah / Chumash Access (Icon-only) */}
          <button
            type="button"
            onClick={() => navigateRealm((prev) => (prev === 'torah' ? 'talmud' : 'torah'))}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              activeRealm === 'torah'
                ? 'bg-[#C89456] text-[#140A02] border-[#8C5D2A] shadow-sm ring-1 ring-[#C89456]/40'
                : 'bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-amber-800 dark:text-amber-300'
            }`}
            title="ხუმაში • חומש — წმინდა თორა და צורת הדף"
            aria-label="ხუმაში"
          >
            <AnimatedGlobeIconWrapper duration={6}>
              <BookOpen className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>

          {/* 3a-1) Direct Siddur Access (Icon-only) */}
          <button
            type="button"
            onClick={() => navigateRealm((prev) => (prev === 'siddur' ? 'talmud' : 'siddur'))}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              activeRealm === 'siddur'
                ? 'bg-[#C89456] text-[#140A02] border-[#8C5D2A] shadow-sm ring-1 ring-[#C89456]/40'
                : 'bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-amber-700 dark:text-amber-300'
            }`}
            title="სიდური • סידור כוונת הלב — ლოცვები და კავანოთი"
            aria-label="სიდური"
          >
            <AnimatedGlobeIconWrapper duration={5.5}>
              <Flame className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>

          {/* 3a-2) Direct Yalkut Yosef Access (Icon-only) */}
          <button
            type="button"
            onClick={() =>
              navigateRealm((prev) => (prev === 'yalkut-yosef' ? 'talmud' : 'yalkut-yosef'))
            }
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              activeRealm === 'yalkut-yosef'
                ? 'bg-[#C89456] text-[#140A02] border-[#8C5D2A] shadow-sm ring-1 ring-[#C89456]/40'
                : 'bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-amber-800 dark:text-amber-300'
            }`}
            title="იალკუტ იოსეფი • ילקוט יוסף — ჰალახა და შულხან არუხი"
            aria-label="იალკუტ იოსეფი"
          >
            <AnimatedGlobeIconWrapper duration={6.2}>
              <Scale className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>

          {/* 3a-3) Direct Daily Two Halakhot Access (Icon-only) */}
          <button
            type="button"
            onClick={() =>
              navigateRealm((prev) => (prev === 'daily-halakhot' ? 'talmud' : 'daily-halakhot'))
            }
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              activeRealm === 'daily-halakhot'
                ? 'bg-emerald-700 text-white border-emerald-900 shadow-sm ring-1 ring-emerald-600/40'
                : 'bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-emerald-800 dark:text-emerald-300'
            }`}
            title="ყოველდღიური 2 ჰალახა • שתי הלכות בכל יום"
            aria-label="2 ჰალახა"
          >
            <AnimatedGlobeIconWrapper duration={6}>
              <Calendar className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>

          {/* 3b) Direct Daily Blessings Access (Icon-only, not gift icon) */}
          <button
            type="button"
            onClick={() =>
              navigateRealm((prev) => (prev === 'blessings' ? 'talmud' : 'blessings'))
            }
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs ${
              activeRealm === 'blessings'
                ? 'bg-[#C89456] text-[#140A02] border-[#8C5D2A] shadow-sm'
                : 'bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-amber-800 dark:text-amber-300'
            }`}
            title="ყოველდღიური კურთხევები • ברכות הנהנין והמצוות"
            aria-label="კურთხევები"
          >
            <AnimatedGlobeIconWrapper duration={6}>
              <HeartHandshake className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>

          {/* 3c) Direct Shas-wide Text Search Modal */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('talmud-open-shas-search'))}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shrink-0 shadow-xs bg-white hover:bg-[#FAF4EC] dark:bg-[#152338] dark:hover:bg-[#203656] border-[#DECAB3] dark:border-[#253D63] text-amber-800 dark:text-amber-300"
            title="მთელ შასში ძიება — მიშნა, გემარა, რაში, თოსაფოთი (Ctrl+Shift+F)"
            aria-label="მთელ შასში ძიება"
          >
            <AnimatedGlobeIconWrapper duration={6}>
              <Search className="w-4 h-4 stroke-[2.2]" />
            </AnimatedGlobeIconWrapper>
          </button>
          </div>
        </div>

        {/* Fixed day/night switch — seated inside deep recessed 3D golden-rimmed glass sphere socket */}
        <div className="crystal-sphere-socket shrink-0">
          <button
            type="button"
            data-raw-btn="true"
            onClick={cycleNextTheme}
            className="crystal-orb relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none"
            title={isDark ? 'დღის რეჟიმი' : 'ღამის რეჟიმი'}
            aria-label={isDark ? 'დღის რეჟიმზე გადასვლა' : 'ღამის რეჟიმზე გადასვლა'}
          >
            <AxialRotatingSphereCanvas accentColor="#B58932" idx={1} />
            <AnimatedGlobeIconWrapper duration={6}>
              {isDark ? <Sun className="w-4 h-4 stroke-[2.25]" /> : <Moon className="w-4 h-4 stroke-[2.25]" />}
            </AnimatedGlobeIconWrapper>
          </button>
        </div>

        {/* Subtle bottom-edge swipe/tap handle to hide the top header */}
        <button
          type="button"
          data-raw-btn="true"
          data-testid="top-header-swipe-handle"
          data-top-header-handle="visible"
          aria-label="ზედა პანელის დამალვა"
          title="აიქაჩეთ ზემოთ ან დააჭირეთ ზედა პანელის დასამალად"
          style={{ touchAction: 'none' }}
          onClick={() => {
            const sup = suppressTopHeaderHandleClickRef.current;
            if (sup && !sup.sourceHidden && Date.now() < sup.expiresAt) return;
            suppressTopHeaderHandleClickRef.current = null;
            setHideBarsOnScroll(true);
          }}
          className="group absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-[4px] w-24 h-5 flex items-center justify-center cursor-ns-resize focus:outline-none z-20"
        >
          <span
            className={`block w-11 h-[3px] rounded-full transition-all duration-200 ${
              isClassicPalette
                ? 'bg-[#7DD3FC]/35 group-hover:bg-[#38BDF8]/85 group-focus-visible:bg-[#38BDF8]'
                : 'bg-[#E5C97B]/35 group-hover:bg-[#C69E4B]/90 group-focus-visible:bg-[#C69E4B]'
            }`}
          />
        </button>
      </header>

      {/* Subtle collapsed top-edge swipe/tap handle to reveal the hidden top header */}
      {isTopHeaderHidden &&
        activeRealm !== 'sefaria-ka' &&
        workspaceTab !== 'torah-ai' &&
        !isDafMobileFullscreen &&
        !isDafSearchOpen &&
        !isGazeHudOpen &&
        !isAudioSyncOpen && (
          <div
            data-top-header-collapsed-swipe-strip="true"
            className="fixed top-0 inset-x-0 z-[96] flex justify-center pointer-events-none pt-[env(safe-area-inset-top)]"
          >
            <button
              type="button"
              data-raw-btn="true"
              data-testid="top-header-collapsed-handle"
              data-top-header-handle="collapsed"
              aria-label="ზედა პანელის გამოჩენა"
              title="ჩამოქაჩეთ ქვემოთ ან დააჭირეთ ზედა პანელის გასახსნელად"
              style={{
                touchAction: 'none',
                ...(topHeaderDragOffsetY > 0
                  ? { transform: `translateY(${Math.min(18, topHeaderDragOffsetY * 0.4)}px)` }
                  : {}),
              }}
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                startTopHeaderSwipe(e.clientY, e.clientX, 'pointer', e.target);
              }}
              onTouchStart={(e) => {
                if (e.touches.length === 1) {
                  startTopHeaderSwipe(e.touches[0].clientY, e.touches[0].clientX, 'touch', e.target);
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 1) {
                  moveTopHeaderSwipe(e.touches[0].clientY, e.touches[0].clientX, 'touch', e.target);
                }
              }}
              onTouchEnd={(e) => {
                endTopHeaderSwipe(e.changedTouches[0]?.clientY, 'touch');
              }}
              onTouchCancel={() => {
                topHeaderSwipeRef.current = null;
                setTopHeaderDragOffsetY(0);
              }}
              onClick={() => {
                const sup = suppressTopHeaderHandleClickRef.current;
                if (sup && sup.sourceHidden && Date.now() < sup.expiresAt) return;
                suppressTopHeaderHandleClickRef.current = null;
                setHideBarsOnScroll(false);
              }}
              className="group pointer-events-auto w-28 h-6 flex items-start justify-center pt-1 cursor-ns-resize focus:outline-none"
            >
              <span
                className={`block w-14 h-[4px] rounded-full shadow-md transition-all duration-200 ${
                  isClassicPalette
                    ? 'bg-[#38BDF8]/55 group-hover:bg-[#38BDF8] border border-[#BAE6FD]/40'
                    : 'bg-[#C69E4B]/55 group-hover:bg-[#E5C97B] border border-[#F2D89D]/40'
                }`}
              />
            </button>
          </div>
        )}

      {/* VIEWPORT-CLAMPED RECENTLY VIEWED DAFIM DROPDOWN (SOFT SLOW FADE-IN / FADE-OUT) */}
      <AnimatePresence>
        {isRecentDropdownOpen && (
          <>
            <motion.div
              key="recent-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: 'easeInOut' }}
              onClick={() => setIsRecentDropdownOpen(false)}
              className="fixed inset-0 z-[125] bg-black/25"
            />
            <motion.div
              key="recent-dropdown-panel"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className={`fixed top-[62px] sm:top-[68px] left-3 right-3 mx-auto w-[calc(100vw-24px)] max-w-[350px] sm:left-auto sm:right-6 sm:mx-0 sm:w-80 box-border rounded-2xl border-2 p-3 shadow-[0_18px_45px_rgba(0,0,0,0.75)] backdrop-blur-2xl z-[130] ${
                isDark
                  ? 'bg-[#21160F]/98 border-[#C49A6C]/70 text-[#FAF5EB]'
                  : 'bg-[#FAF5EB]/98 border-[#4A2E1B]/70 text-[#21160F]'
              }`}
            >
              <div className="px-2 py-1.5 text-[11px] font-extrabold uppercase tracking-wider opacity-85 border-b border-[#8C6239]/35 mb-2 flex items-center justify-between gap-2">
                <span className="truncate">ბოლოს ნანახი დაფები</span>
                <span dir="rtl" className="shrink-0">דפים אחרונים</span>
              </div>
              {/* Sort Mode Toggle: Most Recently Viewed vs Tractate Order */}
              <div className="grid grid-cols-2 gap-1.5 mb-2.5 p-1 rounded-xl bg-black/15 border border-[#8C6239]/30">
                <button
                  type="button"
                  onClick={() => setRecentSortOrder('recent')}
                  className={`px-2 py-1.5 rounded-lg text-[10.5px] font-extrabold transition-all cursor-pointer truncate ${
                    recentSortOrder === 'recent'
                      ? 'bg-gradient-to-b from-[#6B4226] to-[#4A2E1B] text-[#FAF5EB] shadow-sm border border-[#C49A6C]/60'
                      : isDark
                        ? 'text-[#E8D8BE]/75 hover:text-[#FAF5EB]'
                        : 'text-[#3B2313]/75 hover:text-[#21160F]'
                  }`}
                  title="დალაგება ბოლოს ნანახის მიხედვით (Most Recently Viewed)"
                >
                  ბოლოს ნანახით
                </button>
                <button
                  type="button"
                  onClick={() => setRecentSortOrder('tractate')}
                  className={`px-2 py-1.5 rounded-lg text-[10.5px] font-extrabold transition-all cursor-pointer truncate ${
                    recentSortOrder === 'tractate'
                      ? 'bg-gradient-to-b from-[#6B4226] to-[#4A2E1B] text-[#FAF5EB] shadow-sm border border-[#C49A6C]/60'
                      : isDark
                        ? 'text-[#E8D8BE]/75 hover:text-[#FAF5EB]'
                        : 'text-[#3B2313]/75 hover:text-[#21160F]'
                  }`}
                  title="დალაგება ტრაქტატების კანონიკური რიგით (Tractate Order)"
                >
                  ტრაქტატის რიგით
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
                {sortedRecentlyViewedDapim.map((item) => {
                  const isCurrent =
                    item.tractateId === currentTractate.id && item.dafId === selectedDafId;
                  const tractateOrderIndex =
                    TRACTATES.findIndex((tr) => tr.id === item.tractateId) + 1;
                  return (
                    <button
                      key={`${item.tractateId}:${item.dafId}`}
                      type="button"
                      onClick={() => {
                        handleNavigateFromVoiceOrAi(item.tractateId, item.dafId);
                        setIsRecentDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer box-border ${
                        isCurrent
                          ? 'bg-[#5C3A21] text-[#FAF5EB] shadow-sm'
                          : isDark
                            ? 'hover:bg-[#332217] text-[#F5ECDA] bg-[#2B1B10]/60'
                            : 'hover:bg-[#E8D8BE] text-[#21160F] bg-[#EFE4D0]/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1 text-left">
                        <div className="truncate font-extrabold flex items-center gap-1.5">
                          {recentSortOrder === 'tractate' && tractateOrderIndex > 0 && (
                            <span className="px-1.5 py-0.2 rounded-md text-[9.5px] bg-[#8C6239]/35 border border-[#C49A6C]/40">
                              #{tractateOrderIndex}
                            </span>
                          )}
                          <span className="truncate">
                            {item.tractateNameKa} • {item.dafId}
                          </span>
                        </div>
                        <div
                          dir="rtl"
                          className={`text-[11px] font-serif truncate ${
                            isCurrent ? 'text-[#E8D8BE]' : 'text-[#8C6239]'
                          }`}
                        >
                          {item.tractateNameHe} דף {item.dafId}
                        </div>
                      </div>
                      {isCurrent && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* VIEWPORT-CLAMPED LANGUAGE DROPDOWN (SOFT SLOW FADE-IN / FADE-OUT) */}
      <AnimatePresence>
        {isLangDropdownOpen && (
          <>
            <motion.div
              key="lang-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: 'easeInOut' }}
              onClick={() => setIsLangDropdownOpen(false)}
              className="fixed inset-0 z-[125] bg-black/25"
            />
            <motion.div
              key="lang-dropdown-panel"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className={`fixed top-[62px] sm:top-[68px] left-3 right-3 mx-auto w-[calc(100vw-24px)] max-w-[260px] sm:left-auto sm:right-4 sm:mx-0 sm:w-60 box-border rounded-2xl border-2 p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.75)] backdrop-blur-2xl z-[130] ${
                isDark
                  ? 'bg-[#21160F]/98 border-[#C49A6C]/70 text-[#FAF5EB]'
                  : 'bg-[#FAF5EB]/98 border-[#4A2E1B]/70 text-[#21160F]'
              }`}
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider opacity-80 border-b border-[#8C6239]/30 mb-1.5">
                ენის არჩევა • Language
              </div>
              <div className="space-y-1">
                {LANGUAGE_OPTIONS.map((lang) => {
                  const active = uiLang === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setUiLang(lang.id);
                        setIsLangDropdownOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer box-border ${
                        active
                          ? 'bg-[#5C3A21] text-[#FAF5EB] shadow-sm'
                          : isDark
                            ? 'hover:bg-[#332217] text-[#F5ECDA]'
                            : 'hover:bg-[#E8D8BE] text-[#21160F]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-black uppercase min-w-[28px] text-left">
                          {lang.short}
                        </span>
                        <span className="truncate">{lang.native}</span>
                      </div>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* DAILY STUDY DEDICATION & SINGLE-LINE QUICK ACCESS REALMS RIBBON (Hidden in Siddur, Torah & Tur so user lands directly on Daf) */}
      {showAboveDaf && activeRealm !== 'siddur' && activeRealm !== 'torah' && activeRealm !== 'tur' && (
        <DailyStudyDedicationRibbon
          activeDedication={activeDedication}
          onOpenDedicationModal={() => setIsDedicationModalOpen(true)}
          activeRealm={activeRealm}
          onSelectRealm={(r) => navigateRealm(r)}
          isDark={isDark}
        />
      )}



      {!isGlobeOpen && workspaceTab === 'torah-ai' && (
        <div
          style={{
            top: 0,
            paddingTop: 'env(safe-area-inset-top)',
          }}
          className="fixed inset-x-0 bottom-0 z-[85] w-full overflow-hidden bg-[#07090D]"
        >
          <TorahAiWorkspace
            initialLang={uiLang}
            isDark={isDark}
            onToggleTheme={cycleNextTheme}
            onClose={() => setWorkspaceTab('daf')}
            onOpenDashboard={() => setWorkspaceTab('daf')}
            onOpenChavruta={() => {
              setWorkspaceTab('daf');
              setIsAiChavrutaOpen(true);
            }}
            onOpenAiSettings={() => setIsSettingsModalOpen(true)}
            onOpenLocalTalmud={(tractateId, dafId) => {
              const targetId = tractateId.toLowerCase().replace(/_/g, '-');
              setSelectedTractateId(targetId);
              setSelectedDafId(dafId);
              navigateRealm('talmud');
              setWorkspaceTab('daf');
            }}
          />
        </div>
      )}

      {/* MAIN TZURAT HADAF 3D FOLIO CANVAS — TALMUD, TANAKH, HALAKHA SCHOOLS, BLESSINGS OR CALENDAR */}
      {!isGlobeOpen && (
      <main
        id="talmud-main-content"
        style={{
          scrollSnapType:
            isDafMobileFullscreen || activeRealm === 'sefaria-ka' ? 'none' : 'y proximity',
          scrollPaddingTop: '64px',
        }}
        className={`w-full max-w-[1920px] mx-auto transition-all ${
          workspaceTab === 'torah-ai' ? 'hidden' : ''
        } ${
          isMobileChavrutaSplitActive ||
          isDafMobileFullscreen ||
          (activeRealm === 'sefaria-ka' && !isAiChavrutaOpen)
            ? 'p-0 m-0 max-w-none'
            : 'px-1 sm:px-3 lg:px-5 py-1.5'
        }`}
      >
        <div
          ref={aiSplitContainerRef}
          data-mobile-chavruta-split={isMobileChavrutaSplitActive ? 'true' : 'false'}
          style={
            isMobileChavrutaSplitActive
              ? { top: `${activeRealm === 'sefaria-ka' ? 0 : mobileSplitTopOffset}px` }
              : undefined
          }
          className={
            isMobileChavrutaSplitActive
              ? `fixed inset-x-0 bottom-0 z-[80] flex flex-col w-full min-w-0 overflow-hidden ${
                  isDraggingMobileSplit ? 'select-none cursor-row-resize' : ''
                }`
              : (isSefariaRightSplitActive || (isAiChavrutaOpen && !isAiChavrutaFloating && isDesktopSplitViewport))
                ? `flex flex-row items-stretch w-full min-w-0 gap-0 ${
                    isDraggingAiSplit || isDraggingSefariaSplit ? 'select-none cursor-col-resize' : ''
                  }`
                : 'w-full min-w-0'
          }
        >
        <div
          data-global-realm-pane="true"
          style={
            isMobileChavrutaSplitActive
              ? isMobileRoomCollapsed
                ? { flex: '0 0 calc(100% - 56px)' }
                : { flex: `0 0 ${Number((mobileChavrutaRatio * 100).toFixed(2))}%` }
              : isSefariaRightSplitActive
                ? { flex: '1 1 0%', minWidth: 0 }
                : isAiChavrutaOpen && !isAiChavrutaFloating && isDesktopSplitViewport
                  ? { flex: `${aiChavrutaRatio.toFixed(4)} 1 0%` }
                  : undefined
          }
          className={
            isMobileChavrutaSplitActive
              ? `w-full min-w-0 max-w-full min-h-0 overflow-y-auto overscroll-contain px-1 py-1 ${
                  isDraggingMobileSplit ? 'pointer-events-none' : ''
                }`
              : (isSefariaRightSplitActive || (isAiChavrutaOpen && !isAiChavrutaFloating && isDesktopSplitViewport))
                ? `w-full min-w-0 md:min-w-[300px] max-w-full ${
                    isDraggingAiSplit || isDraggingSefariaSplit ? 'pointer-events-none' : ''
                  }`
                : 'w-full min-w-0 max-w-full flex-1'
          }
        >
        {activeRealm === 'sefaria-ka' ? (
          <SefariaGeorgiaView
            isDark={isDark}
            onBackToGlobe={openGlobeSafely}
            onOpenMainMenu={() => setIsLogoMenuOpen((v) => !v)}
            isChavrutaOpen={isAiChavrutaOpen}
            initialRef={sefariaFullDeepLink?.ref ?? null}
            initialRefSeq={sefariaFullDeepLink?.seq ?? 0}
            returnToDafLabel={
              sefariaFullDeepLink?.returnLabelKa ?? sefariaReturnTarget.returnLabelKa
            }
            onReturnToDaf={() => {
              const targetRealm =
                sefariaFullDeepLink?.returnRealm ?? sefariaReturnTarget.returnRealm ?? 'talmud';
              setSefariaFullDeepLink(null);
              setIsGlobeOpen(false);
              navigateRealm(targetRealm);
              if (targetRealm === 'talmud') {
                setRestoreScrollTrigger((v) => v + 1);
              }
            }}
          />
        ) : activeRealm === 'calendar' ? (
          <HebrewHalakhicCalendarView
            isDark={isDark}
            onNavigateToRealm={handleNavigateRealmOrTalmud}
            externalSelectedDate={sharedCalendarDate}
            onSelectDateExternal={(d) => setSharedCalendarDate(d)}
            onOpenSiddurDailyPrayer={(d) => {
              setSharedCalendarDate(d);
              setActiveRealm('siddur');
            }}
            onBackHome={() => setActiveRealm('talmud')}
            onToggleTheme={cycleNextTheme}
            onOpenMenu={() => setIsLogoMenuOpen((v) => !v)}
          />
        ) : activeRealm === 'siddur' ? (
          <SiddurInteractiveView
            isDark={isDark}
            selectedTarget={selectedTarget}
            wordExplainStage={wordExplainStage === 'none' ? 'marked' : wordExplainStage}
            onSelectWordOrSentence={handleSelectWordOrSentence}
            onOpenWordNote={() => setWordExplainStage('note')}
            onOpenVoiceNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'voice' })
            }
            onOpenAiNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'ai' })
            }
            onAddDafNote={handleAddDafNote}
            onDeleteNote={handleDeleteNote}
            notes={notes}
            highlightedSentenceId={highlightedSentenceId}
            searchHighlightQuery={searchHighlightQuery}
            showAboveDaf={showAboveDaf}
            onToggleAboveDaf={() => setShowAboveDaf((v) => !v)}
            showBelowDaf={showBelowDaf}
            onToggleBelowDaf={() => setShowBelowDaf((v) => !v)}
            dafFontSizeScale={dafFontSizeScale}
            onChangeDafFontSizeScale={handleChangeDafFontSizeScale}
            onNavigateToTractateDaf={(trId, dId, secId, hlQuery) =>
              handleNavigateFromVoiceOrAi(trId, dId, secId, hlQuery)
            }
            onOpenFloatingSourceDaf={(req) => setFloatingSourceDafRequest(req)}
            onRecordCitationReturnPoint={handleRecordCitationReturnPoint}
            pendingReturnRestore={pendingReturnRestore}
            onOpenDailyBlessingsGuide={() => setActiveRealm('blessings')}
            externalCalendarDate={sharedCalendarDate}
            onChangeExternalCalendarDate={(d) => setSharedCalendarDate(d)}
            onNavigateToRealm={handleNavigateRealmOrTalmud}
          />
        ) : activeRealm === 'daily-halakhot' ? (
          <DailyTwoHalakhotView
            isDark={isDark}
            externalDate={sharedCalendarDate}
            onChangeExternalDate={(d) => setSharedCalendarDate(d)}
            onNavigateToRealm={(realmId, target) =>
              handleNavigateRealmOrTalmud(
                realmId,
                target?.bookId,
                target?.chapter,
                target?.tractateId,
                target?.dafId
              )
            }
            onNavigateToTalmudDaf={(trId, dId, secId) => {
              handleRecordCitationReturnPoint({
                fromWindowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
                sourceLabelKa: 'ყოველდღიური 2 ჰალახა (ב׳ הלכות ביום)',
                targetLabelKa: `${trId} ${dId}`,
              });
              handleNavigateFromVoiceOrAi(trId, dId, secId);
            }}
          />
        ) : activeRealm === 'blessings' ? (
          <DailyBlessingsView
            isDark={isDark}
            fontSize={Math.round((18 * dafFontSizeScale) / 100)}
            appLanguage={uiLang}
            selectedTarget={selectedTarget}
            onSelectWordOrSentence={handleSelectWordOrSentence}
            onOpenSiddurPdfView={() => setActiveRealm('siddur')}
            onNavigateToTalmudDaf={(trId, dId, secId) => {
              handleRecordCitationReturnPoint({
                fromWindowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
                sourceLabelKa: 'ყოველდღიური ბერახოთი / სიდური',
                targetLabelKa: `${trId} ${dId}`,
              });
              handleNavigateFromVoiceOrAi(trId, dId, secId);
            }}
          />
        ) : activeRealm === 'tur' ? (
          <TurDafInterface
            bookId={turBookId}
            siman={turSiman}
            direction={turPageDirection}
            isDark={isDark}
            dafFontSizeScale={dafFontSizeScale}
            selectedTarget={selectedTarget}
            onSelectWordOrSentence={handleSelectWordOrSentence}
            searchHighlightQuery={searchHighlightQuery}
            onPrevSiman={() => handlePrevTurSiman(false)}
            onNextSiman={() => handleNextTurSiman(false)}
            externalFullViewport={isDafMobileFullscreen}
            onExternalToggleFullViewport={handleToggleDafFullscreen}
            onOpenFloatingSourceDaf={(req) => setFloatingSourceDafRequest(req)}
            onRecordCitationReturnPoint={handleRecordCitationReturnPoint}
            pendingReturnRestore={pendingReturnRestore}
          />
        ) : activeRealm !== 'talmud' ? (
          <ClassicSacredDafView
            realmId={activeRealm}
            onChangeRealm={(r) => setActiveRealm(r)}
            initialBookId={realmTarget.bookId}
            initialChapter={realmTarget.chapter}
            isDark={isDark}
            dafFontSizeScale={dafFontSizeScale}
            onChangeDafFontSizeScale={handleChangeDafFontSizeScale}
            selectedTarget={selectedTarget}
            onSelectWordOrSentence={handleSelectWordOrSentence}
            onOpenWordNote={(word, sentence, rect) => {
              handleSelectWordOrSentence(word, sentence, rect, 'word-ka');
              setWordExplainStage('note');
            }}
            searchHighlightQuery={searchHighlightQuery}
            showAboveDaf={showAboveDaf}
            onToggleAboveDaf={() => setShowAboveDaf((v) => !v)}
            showBelowDaf={showBelowDaf}
            onToggleBelowDaf={() => setShowBelowDaf((v) => !v)}
            onNavigateToTalmudDaf={(trId, dId, secId) =>
              handleNavigateFromVoiceOrAi(trId, dId, secId)
            }
            onOpenFloatingSourceDaf={(req) => setFloatingSourceDafRequest(req)}
            onRecordCitationReturnPoint={handleRecordCitationReturnPoint}
            pendingReturnRestore={pendingReturnRestore}
            onOpenVoiceNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'voice' })
            }
            onOpenAiNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'ai' })
            }
            externalFullViewport={isDafMobileFullscreen}
            onExternalToggleFullViewport={handleToggleDafFullscreen}
          />
        ) : (
          <ClassicTalmudDaf
            dafData={dafData}
            tractateNameHe={currentTractate.nameHe}
            tractateNameKa={currentTractate.nameKa}
            selectedTarget={selectedTarget}
            wordExplainStage={
              wordExplainStage === 'none' ? 'marked' : wordExplainStage
            }
            onSelectWordOrSentence={handleSelectWordOrSentence}
            onOpenWordNote={() => setWordExplainStage('note')}
            onPrevAmud={() => handlePrevAmud(false)}
            onNextAmud={() => handleNextAmud(false)}
            onOpenVoiceNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'voice' })
            }
            onOpenAiNav={() =>
              setVoiceAiModalState({ isOpen: true, initialTab: 'ai' })
            }
            onAddDafNote={handleAddDafNote}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={handleDeleteNote}
            onAddNoteReply={handleAddNoteReply}
            onUpdateNoteReply={handleUpdateNoteReply}
            onDeleteNoteReply={handleDeleteNoteReply}
            currentUserName={currentUser?.fullName}
            isDark={isDark}
            theme={theme}
            notes={notes}
            highlightedSentenceId={highlightedSentenceId}
            searchHighlightQuery={searchHighlightQuery}
            showAboveDaf={showAboveDaf}
            onToggleAboveDaf={() => setShowAboveDaf((v) => !v)}
            showBelowDaf={showBelowDaf}
            onToggleBelowDaf={() => setShowBelowDaf((v) => !v)}
            pageTurnDirection={pageTurnDirection}
            restoreScrollTrigger={restoreScrollTrigger}
            dafFontSizeScale={dafFontSizeScale}
            onChangeDafFontSizeScale={handleChangeDafFontSizeScale}
            onNavigateToTractateDaf={(trId, dId, secId, hlQuery) =>
              handleNavigateFromVoiceOrAi(trId, dId, secId, hlQuery)
            }
            onOpenFloatingSourceDaf={(req) => setFloatingSourceDafRequest(req)}
            onRecordCitationReturnPoint={handleRecordCitationReturnPoint}
            pendingReturnRestore={pendingReturnRestore}
            externalFullViewport={isDafMobileFullscreen}
            onExternalToggleFullViewport={handleToggleDafFullscreen}
            enablePdfProgressHighlight={Boolean(settings.enablePdfProgressHighlight)}
            enableGemaraBoldToggle={Boolean(settings.enableGemaraBoldToggle)}
            enableRashiFocusMode={Boolean(settings.enableRashiFocusMode)}
            enableCommentaryJumpSpotlight={Boolean(settings.enableCommentaryJumpSpotlight)}
            enableDhInteractionDimming={Boolean(settings.enableDhInteractionDimming)}
            enableInPlaceCommentaryPopup={Boolean(settings.enableInPlaceCommentaryPopup)}
            enableHoverTooltips={settings.enableHoverTooltips ?? true}
            onLoadAdjacentDafContext={handleLoadAdjacentDafContext}
            onNavigateToAudioSyncDaf={handleAudioSyncNavigateToDaf}
            uiLang={uiLang}
            onChangeUiLang={(nextLang) => setUiLang(nextLang as UILang)}
            globalChavrutaHosted={true}
          />
        )}
        </div>

        {/* GLOBAL PERSISTENT CHAVRUTA AI RABBI HOST (ALL REALMS: SPLIT OR FLOATING) */}
        {isAiChavrutaOpen && (
          <>
            {!isAiChavrutaFloating && isMobileChavrutaSplitActive && (
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="დაფისა და ხავრუთას სიმაღლის შეცვლა"
                aria-valuemin={Math.round(CHAVRUTA_MOBILE_SPLIT_MIN_RATIO * 100)}
                aria-valuemax={Math.round(CHAVRUTA_MOBILE_SPLIT_MAX_RATIO * 100)}
                aria-valuenow={Math.round(mobileChavrutaRatio * 100)}
                tabIndex={0}
                data-testid="chavruta-mobile-split-resizer"
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                  if (rect && rect.height > 0) {
                    const nextRatio = clampChavrutaMobileSplitRatio(
                      (e.clientY - rect.top) / rect.height
                    );
                    mobileChavrutaRatioRef.current = nextRatio;
                    setMobileChavrutaRatio(nextRatio);
                  }
                  setIsDraggingMobileSplit(true);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore unsupported pointer capture environments
                  }
                }}
                onPointerMove={(e) => {
                  if (!isDraggingMobileSplit) return;
                  const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                  if (!rect || rect.height <= 0) return;
                  const nextRatio = clampChavrutaMobileSplitRatio(
                    (e.clientY - rect.top) / rect.height
                  );
                  mobileChavrutaRatioRef.current = nextRatio;
                  setMobileChavrutaRatio(nextRatio);
                }}
                onPointerUp={(e) => {
                  if (!isDraggingMobileSplit) return;
                  setIsDraggingMobileSplit(false);
                  saveChavrutaMobileSplitRatio(mobileChavrutaRatioRef.current);
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                }}
                onPointerCancel={() => {
                  setIsDraggingMobileSplit(false);
                  saveChavrutaMobileSplitRatio(mobileChavrutaRatioRef.current);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const next = clampChavrutaMobileSplitRatio(mobileChavrutaRatio - 0.04);
                    mobileChavrutaRatioRef.current = next;
                    setMobileChavrutaRatio(next);
                    saveChavrutaMobileSplitRatio(next);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const next = clampChavrutaMobileSplitRatio(mobileChavrutaRatio + 0.04);
                    mobileChavrutaRatioRef.current = next;
                    setMobileChavrutaRatio(next);
                    saveChavrutaMobileSplitRatio(next);
                  }
                }}
                onDoubleClick={() => {
                  mobileChavrutaRatioRef.current = CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO;
                  setMobileChavrutaRatio(CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO);
                  saveChavrutaMobileSplitRatio(CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO);
                }}
                className="flex md:hidden relative z-30 h-3.5 w-full shrink-0 cursor-row-resize items-center justify-center border-y border-amber-300/35 bg-amber-950/35 group focus:outline-none"
                title="გადაათრიეთ ზემოთ/ქვემოთ დაფისა და ხავრუთას ზომის შესაცვლელად"
              >
                <span
                  className={`h-1 w-14 rounded-full transition-colors ${
                    isDraggingMobileSplit
                      ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.85)]'
                      : 'bg-amber-300/55 group-hover:bg-amber-300 group-focus-visible:bg-amber-300'
                  }`}
                />
              </div>
            )}

            {!isAiChavrutaFloating && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="დაფისა და ხავრუთას ზომის შეცვლა"
                aria-valuemin={20}
                aria-valuemax={80}
                aria-valuenow={Math.round(aiChavrutaRatio * 100)}
                tabIndex={0}
                data-testid="chavruta-split-resizer"
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                  if (rect && rect.width > 0) {
                    const nextRatio = clampChavrutaSplitRatio(
                      (e.clientX - rect.left) / rect.width,
                      rect.width
                    );
                    aiSplitRatioRef.current = nextRatio;
                    setAiChavrutaRatio(nextRatio);
                  }
                  setIsDraggingAiSplit(true);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                }}
                onPointerMove={(e) => {
                  if (!isDraggingAiSplit) return;
                  const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0) return;
                  const nextRatio = clampChavrutaSplitRatio(
                    (e.clientX - rect.left) / rect.width,
                    rect.width
                  );
                  aiSplitRatioRef.current = nextRatio;
                  setAiChavrutaRatio(nextRatio);
                }}
                onPointerUp={(e) => {
                  if (!isDraggingAiSplit) return;
                  setIsDraggingAiSplit(false);
                  saveChavrutaSplitRatio(aiSplitRatioRef.current);
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                }}
                onPointerCancel={() => {
                  setIsDraggingAiSplit(false);
                  saveChavrutaSplitRatio(aiSplitRatioRef.current);
                }}
                onKeyDown={(e) => {
                  const width = aiSplitContainerRef.current?.getBoundingClientRect().width ?? 0;
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    const next = clampChavrutaSplitRatio(aiChavrutaRatio - 0.03, width);
                    aiSplitRatioRef.current = next;
                    setAiChavrutaRatio(next);
                    saveChavrutaSplitRatio(next);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    const next = clampChavrutaSplitRatio(aiChavrutaRatio + 0.03, width);
                    aiSplitRatioRef.current = next;
                    setAiChavrutaRatio(next);
                    saveChavrutaSplitRatio(next);
                  }
                }}
                onDoubleClick={() => {
                  const width = aiSplitContainerRef.current?.getBoundingClientRect().width ?? 0;
                  const resetRatio = clampChavrutaSplitRatio(CHAVRUTA_SPLIT_DEFAULT_RATIO, width);
                  aiSplitRatioRef.current = resetRatio;
                  setAiChavrutaRatio(resetRatio);
                  saveChavrutaSplitRatio(resetRatio);
                }}
                className="hidden md:flex relative z-30 w-3.5 shrink-0 self-stretch cursor-col-resize items-center justify-center md:sticky md:top-16 md:h-[calc(100dvh-88px)] group focus:outline-none"
                title="გადაათრიეთ მარჯვნივ/მარცხნივ დაფისა და ხავრუთას ზომის შესაცვლელად (ორმაგი კლიკი — განულება)"
              >
                <span
                  className={`flex h-20 w-1.5 flex-col items-center justify-center gap-1 rounded-full transition-colors ${
                    isDraggingAiSplit
                      ? 'bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.85)]'
                      : 'bg-amber-300/45 group-hover:bg-amber-300/90 group-focus-visible:bg-amber-300'
                  }`}
                >
                  <span className="h-1 w-1 rounded-full bg-[#1a1308]/75" />
                  <span className="h-1 w-1 rounded-full bg-[#1a1308]/75" />
                  <span className="h-1 w-1 rounded-full bg-[#1a1308]/75" />
                </span>
              </div>
            )}

            <div
              data-ai-chavruta-split-pane={
                isAiChavrutaFloating
                  ? 'floating'
                  : isMobileChavrutaSplitActive
                    ? 'mobile-vertical'
                    : 'true'
              }
              style={
                !isAiChavrutaFloating && isMobileChavrutaSplitActive
                  ? { flex: '1 1 0%' }
                  : !isAiChavrutaFloating && isDesktopSplitViewport
                    ? { flex: `${(1 - aiChavrutaRatio).toFixed(4)} 1 0%` }
                    : undefined
              }
              className={
                isAiChavrutaFloating
                  ? 'hidden'
                  : isMobileChavrutaSplitActive
                    ? `w-full min-w-0 max-w-full min-h-0 overflow-hidden ${
                        isDraggingMobileSplit ? 'pointer-events-none' : ''
                      }`
                    : `w-full min-w-0 max-w-full overflow-x-clip md:min-w-[280px] md:sticky md:top-16 md:h-[calc(100dvh-88px)] ${
                        isDraggingAiSplit ? 'pointer-events-none' : ''
                      }`
              }
            >
              <ChavrutaPanel
                open={isAiChavrutaOpen}
                isWide={isAiChavrutaWide}
                compactMobileSplit={isMobileChavrutaSplitActive}
                onToggleWide={handleToggleGlobalAiChavrutaWide}
                onFloatingChange={setIsAiChavrutaFloating}
                onClose={() => {
                  setIsAiChavrutaFloating(false);
                  setIsAiChavrutaOpen(false);
                }}
                passageContext={resolvedGlobalChavrutaContext}
                onMobileRoomCollapsedChange={setIsMobileRoomCollapsed}
                getPdfCanvas={getRegisteredChavrutaPdfCanvas}
                uiLang={uiLang}
                onLanguageChange={(nextLang) => setUiLang(nextLang as UILang)}
                onSyncRemoteDaf={(synced) => {
                  setActiveRealm('talmud');
                  handleNavigateFromVoiceOrAi(synced.tractateId, synced.dafId);
                }}
                onNavigateSource={(target) => {
                  const commentaryFilter: DafSefariaDrawerRequest['commentaryFilter'] =
                    target.kind === 'tanakh'
                      ? 'Tanakh'
                      : target.kind === 'halakha'
                        ? 'Halakhah'
                        : target.kind === 'talmud'
                          ? 'Talmud'
                          : 'all';

                  const shouldSwitchLocalDaf =
                    target.kind === 'talmud' && Boolean(target.localTalmud);

                  if (shouldSwitchLocalDaf && target.localTalmud) {
                    setActiveRealm('talmud');
                    handleNavigateFromVoiceOrAi(
                      target.localTalmud.tractateId,
                      target.localTalmud.dafId,
                      target.localTalmud.sectionId,
                      target.localTalmud.highlightQuery
                    );
                  }

                  dispatchOpenDafSefariaDrawer({
                    ref: target.embeddedSefariaRef,
                    commentaryFilter,
                    origin: 'chavruta-live',
                    ...(target.localTalmud
                      ? {
                          vilnaJump: {
                            tractateId: target.localTalmud.tractateId,
                            dafId: target.localTalmud.dafId,
                            citeHe: target.normalizedRef,
                          },
                        }
                      : {}),
                  });
                  return shouldSwitchLocalDaf ? true : 'pending';
                }}
              />
            </div>
          </>
        )}

        {/* RIGHT-SIDE DESKTOP SEFARIA COMPANION SPLIT (ALL REALMS) */}
        {isSefariaRightSplitActive && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="ტექსტისა და სეფარიას ზომის შეცვლა"
              aria-valuemin={MIN_SEFARIA_SPLIT_WIDTH_PCT}
              aria-valuemax={MAX_SEFARIA_SPLIT_WIDTH_PCT}
              aria-valuenow={Math.round(sefariaSplitWidthPct)}
              tabIndex={0}
              data-testid="sefaria-split-resizer"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                e.preventDefault();
                const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                if (rect && rect.width > 0) {
                  const nextPct = clampSefariaSplitWidthPct(
                    ((rect.right - e.clientX) / rect.width) * 100
                  );
                  sefariaSplitWidthPctRef.current = nextPct;
                  setSefariaSplitWidthPct(nextPct);
                }
                setIsDraggingSefariaSplit(true);
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore unsupported capture
                }
              }}
              onPointerMove={(e) => {
                if (!isDraggingSefariaSplit) return;
                const rect = aiSplitContainerRef.current?.getBoundingClientRect();
                if (!rect || rect.width <= 0) return;
                const nextPct = clampSefariaSplitWidthPct(
                  ((rect.right - e.clientX) / rect.width) * 100
                );
                sefariaSplitWidthPctRef.current = nextPct;
                setSefariaSplitWidthPct(nextPct);
              }}
              onPointerUp={(e) => {
                if (!isDraggingSefariaSplit) return;
                setIsDraggingSefariaSplit(false);
                try {
                  localStorage.setItem(
                    SEFARIA_SPLIT_WIDTH_STORAGE_KEY,
                    String(sefariaSplitWidthPctRef.current)
                  );
                } catch {
                  // Ignore storage errors
                }
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                setIsDraggingSefariaSplit(false);
                try {
                  localStorage.setItem(
                    SEFARIA_SPLIT_WIDTH_STORAGE_KEY,
                    String(sefariaSplitWidthPctRef.current)
                  );
                } catch {
                  // Ignore
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const next = clampSefariaSplitWidthPct(sefariaSplitWidthPct + 2);
                  sefariaSplitWidthPctRef.current = next;
                  setSefariaSplitWidthPct(next);
                  try {
                    localStorage.setItem(SEFARIA_SPLIT_WIDTH_STORAGE_KEY, String(next));
                  } catch {
                    // Ignore
                  }
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = clampSefariaSplitWidthPct(sefariaSplitWidthPct - 2);
                  sefariaSplitWidthPctRef.current = next;
                  setSefariaSplitWidthPct(next);
                  try {
                    localStorage.setItem(SEFARIA_SPLIT_WIDTH_STORAGE_KEY, String(next));
                  } catch {
                    // Ignore
                  }
                }
              }}
              onDoubleClick={() => {
                sefariaSplitWidthPctRef.current = DEFAULT_SEFARIA_SPLIT_WIDTH_PCT;
                setSefariaSplitWidthPct(DEFAULT_SEFARIA_SPLIT_WIDTH_PCT);
                try {
                  localStorage.setItem(
                    SEFARIA_SPLIT_WIDTH_STORAGE_KEY,
                    String(DEFAULT_SEFARIA_SPLIT_WIDTH_PCT)
                  );
                } catch {
                  // Ignore
                }
              }}
              className="hidden md:flex relative z-30 w-3 shrink-0 self-stretch cursor-col-resize items-center justify-center md:sticky md:top-16 md:h-[calc(100dvh-88px)] group focus:outline-none"
              title="გადაათრიეთ სეფარიას ზომის შესაცვლელად (ორმაგი კლიკი — განულება)"
            >
              <span
                className={`flex h-20 w-1.5 flex-col items-center justify-center gap-1 rounded-full transition-colors ${
                  isDraggingSefariaSplit
                    ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                    : isDark
                      ? 'bg-amber-300/40 group-hover:bg-amber-300/85 group-focus-visible:bg-amber-300'
                      : 'bg-[#8B5A2B]/30 group-hover:bg-[#8B5A2B]/70 group-focus-visible:bg-[#8B5A2B]'
                }`}
              >
                <span className="h-1 w-1 rounded-full bg-[#1a1308]/65" />
                <span className="h-1 w-1 rounded-full bg-[#1a1308]/65" />
                <span className="h-1 w-1 rounded-full bg-[#1a1308]/65" />
              </span>
            </div>

            <div
              data-sefaria-split-pane="true"
              style={{
                width: `${sefariaSplitWidthPct}%`,
                flexShrink: 0,
                height: 'calc(100dvh - 88px)',
                position: 'sticky',
                top: '64px',
              }}
              className={`hidden md:flex flex-col min-w-[300px] overflow-hidden ${
                isDraggingSefariaSplit ? 'pointer-events-none' : ''
              }`}
            >
              <DafSefariaSlideUpDrawer
                variant="inline-split"
                request={dafSefariaDrawerRequest}
                isDark={isDark}
                isChavrutaOpen={false}
                onClose={() => {
                  sefariaFollowActiveTextRef.current = false;
                  setDafSefariaDrawerRequest(null);
                }}
                onOpenFullSefaria={(targetRef) => openFullSefariaFromDaf(targetRef)}
                onJumpToVilnaDaf={(jump) => {
                  handleNavigateFromVoiceOrAi(
                    jump.tractateId,
                    jump.dafId,
                    'daf-section-gemara',
                    jump.citeHe
                  );
                }}
              />
            </div>
          </>
        )}
        </div>
      </main>
      )}

      {/* TOP-LEFT LOGO MASTER INTERFACES MENU */}
      <TopLeftLogoInterfacesMenu
        isOpen={isLogoMenuOpen}
        onClose={() => setIsLogoMenuOpen(false)}
        activeRealm={activeRealm}
        onSelectRealm={(r) => navigateRealm(r)}
        onOpenGlobe={openGlobeSafely}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenDedicationModal={() => setIsDedicationModalOpen(true)}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        colorPalette={colorPalette}
        onSelectColorPalette={(nextPalette) => {
          writePreference('talmud_color_palette_v1', nextPalette);
          if (typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-color-palette', nextPalette);
          }
          handleUpdateSettings({
            ...settings,
            colorPalette: nextPalette,
          });
        }}
        theme={theme}
        onSelectTheme={(nextTheme) => setTheme(nextTheme)}
        isDark={isDark}
      />

      {/* GALACTIC 3D GLOBE OPENING SCREEN & AI KACUNA GREETER */}
      <GalacticGlobeAndAiGreeter
        isGlobeOpen={isGlobeOpen}
        onCloseGlobe={() => setIsGlobeOpen(false)}
        onOpenGlobe={openGlobeSafely}
        onSelectRealm={handleNavigateRealmOrTalmud}
        activeRealm={activeRealm}
        bottomSheetExpanded={isGlobalBottomSheetOpen}
        isDark={isDark}
        hasOverlayModalOpen={
          isSettingsModalOpen ||
          isExportModalOpen ||
          isOfflineLibraryModalOpen ||
          isAuthModalOpen ||
          isDedicationModalOpen ||
          isCascadingSelectorOpen ||
          voiceAiModalState.isOpen
        }
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        onOpenOfflineLibrary={() => setIsOfflineLibraryModalOpen(true)}
        onOpenCascadingSelector={() => {
          setIsGlobeOpen(false);
          setIsCascadingSelectorOpen(true);
        }}
        onOpenSearchSheet={() => {
          setIsGlobeOpen(false);
          setIsGlobalBottomSheetOpen(true);
        }}
        onOpenVoiceAi={(initialTab) =>
          setVoiceAiModalState({ isOpen: true, initialTab })
        }
        onOpenExportModal={() => setIsExportModalOpen(true)}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenDedicationModal={() => setIsDedicationModalOpen(true)}
        theme={theme}
        onToggleTheme={cycleNextTheme}
        uiLang={uiLang}
        onChangeUiLang={setUiLang}
        onlineCount={onlineCount}
        enableAutoSpeak={settings.enableKacunaAutoSpeak ?? false}
        onToggleAutoSpeak={handleToggleKacunaAutoSpeak}
        activeDafContext={
          currentTractate && selectedDafId
            ? {
                tractateId: currentTractate.id,
                tractateKa: currentTractate.nameKa,
                tractateHe: currentTractate.nameHe,
                dafId: selectedDafId,
                excerpt: [
                  ...(dafData.mishnah || []).slice(0, 2).map((s) => s.hebrew || s.hebrewText || ''),
                  ...(dafData.gemara || []).slice(0, 4).map((s) => s.hebrew || s.hebrewText || ''),
                ]
                  .filter(Boolean)
                  .join(' ')
                  .slice(0, 1500),
              }
            : undefined
        }
        onFocusSource={(src) => {
          setIsGlobeOpen(false);
          handleNavigateFromVoiceOrAi(
            src.tractateId || currentTractate.id,
            src.dafId || selectedDafId || '2a',
            src.section || 'daf-section-gemara',
            src.quoteHe || undefined
          );
        }}
      />

      {/* AUTH / ONLINE USERS, STUDY DEDICATION, AND FINANCE/ALIYOT MODALS */}
      <CommunityModalsManager
        authModalOpen={isAuthModalOpen}
        onCloseAuthModal={() => setIsAuthModalOpen(false)}
        dedicationModalOpen={isDedicationModalOpen}
        onCloseDedicationModal={() => setIsDedicationModalOpen(false)}
        currentUser={currentUser}
        onUpdateUser={setCurrentUser}
        activeDedication={activeDedication}
        onSelectDedication={setActiveDedication}
        onlineCount={onlineCount}
        activeScholars={activeScholars}
        isDark={isDark}
        uiLang={uiLang}
      />

      {/* FLOATING SOURCE DAF NOTE WINDOW (Requirement 2: Opens cited Daf right inside the current interface without switching screens!) */}
      <FloatingSourceDafNoteWindow
        request={floatingSourceDafRequest}
        onClose={() => setFloatingSourceDafRequest(null)}
        onOpenInMainTalmud={(trId, dId) => {
          setFloatingSourceDafRequest(null);
          handleNavigateFromVoiceOrAi(trId, dId);
        }}
        isDark={isDark}
        onSelectWordOrSentence={handleSelectWordOrSentence}
      />

      {/* UNIFIED STRETCHING BOTTOM NAVIGATION PANEL — SPRING PHYSICS & SLEEK MODERN FILTERING */}
      {!isGlobeOpen &&
        activeRealm !== 'sefaria-ka' &&
        !isMobileChavrutaSplitActive &&
        workspaceTab !== 'torah-ai' && (
        <>
          <AnimatePresence>
            {isGlobalBottomSheetOpen && (
              <motion.div
                key="global-bottom-sheet-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.95, ease: [0.37, 0, 0.63, 1] }}
                onClick={() => setIsGlobalBottomSheetOpen(false)}
                className="fixed inset-0 z-[205] bg-slate-950/45 backdrop-blur-xs"
              />
            )}
          </AnimatePresence>

          <motion.nav
            data-modern-dock="true"
            data-collapsed={isDockCollapsed && !isGlobalBottomSheetOpen ? 'true' : 'false'}
            aria-label="ქვედა ნავიგაციის პანელი"
            initial={false}
            animate={{ opacity: 1 }}
            style={
              dockSplitStyle
                ? {
                    left: `${dockSplitStyle.left}px`,
                    width: `${dockSplitStyle.width}px`,
                    right: 'auto',
                  }
                : undefined
            }
            className={`fixed bottom-0 z-[290] pointer-events-none flex flex-col items-center px-1.5 sm:px-3 pb-[max(0.35rem,env(safe-area-inset-bottom))] ${
              isDraggingAiSplit || isDraggingSefariaSplit
                ? 'transition-opacity'
                : 'transition-[left,width,opacity] duration-150 ease-out'
            } ${dockSplitStyle ? '' : 'left-0 right-0 w-full'}`}
          >
            {/* EXPANDABLE DRAWER (Glides slowly out from behind the bottom dock with zero jump) */}
            <div
              data-global-bottom-sheet-stage="true"
              className="w-full max-w-[760px] overflow-hidden mb-3 pointer-events-none"
            >
              <AnimatePresence initial={false}>
                {isGlobalBottomSheetOpen && (
                  <motion.div
                    key="global-panel-expanded-body"
                    data-global-bottom-sheet="true"
                    data-crystal-dark={isDark ? 'true' : 'false'}
                    role="dialog"
                    aria-label="სწრაფი ნავიგაციის და ძიების პანელი"
                    variants={cascadingMenuContainerVariants}
                    initial="hidden"
                    animate={
                      sheetDragOffsetY > 0
                        ? {
                            opacity: Math.max(0.45, 1 - sheetDragOffsetY / 360),
                            y: sheetDragOffsetY,
                            scale: 1,
                            transition: { duration: 0 },
                          }
                        : 'visible'
                    }
                    exit="hidden"
                    style={{
                      willChange: 'transform, opacity, height',
                      height: globalSheetResize.heightCss,
                      maxHeight: 'calc(100dvh - 88px)',
                      minHeight: '22dvh',
                      transition: globalSheetResize.transitionCss,
                    }}
                    data-global-bottom-sheet-height={String(Math.round(globalSheetResize.ratio * 100))}
                    className={`${
                      isDark ? 'dark ' : ''
                    }crystal-window-shell pointer-events-auto w-full flex flex-col overflow-hidden rounded-[24px] transition-colors`}
                  >
                  {/* FIXED CRYSTAL HEADER: SWIPE/RESIZE HANDLE + ACTIVE LOCATION + CLOSE + SEARCH INPUT */}
                  <div className="crystal-window-header shrink-0 px-3 sm:px-4 pt-1 pb-2.5 flex flex-col gap-2">
                    <div
                      data-global-bottom-sheet-handle="true"
                      aria-label="ჩამოწიეთ დასახურად"
                      onPointerDown={(e) => {
                        if (e.pointerType !== 'touch') {
                          startSheetSwipe(e.clientY, e.clientX, 'pointer', 'handle', e.target);
                        }
                      }}
                      onTouchStart={(e) => {
                        const touch = e.touches[0];
                        if (touch) {
                          startSheetSwipe(touch.clientY, touch.clientX, 'touch', 'handle', e.target);
                        }
                      }}
                      onTouchMove={(e) => {
                        const touch = e.touches[0];
                        if (touch) {
                          moveSheetSwipe(touch.clientY, touch.clientX, 'touch');
                        }
                      }}
                      onTouchEnd={(e) => {
                        const touch = e.changedTouches[0];
                        endSheetSwipe(touch?.clientY, 'touch');
                      }}
                      onTouchCancel={() => {
                        sheetSwipeRef.current = null;
                        setSheetDragOffsetY(0);
                      }}
                      className="flex flex-col gap-1 cursor-grab active:cursor-grabbing select-none"
                    >
                      <SheetResizeHandle
                        {...globalSheetResize.handleProps}
                        isDragging={globalSheetResize.isDragging}
                        isDark={isDark}
                        label="პანელის სიმაღლის შეცვლა"
                        className="min-h-[30px] sm:min-h-[26px]"
                        barClassName={
                          globalSheetResize.isDragging
                            ? 'bg-[#E5C47A]'
                            : isDark
                              ? 'bg-[#D4A44A]/50 hover:bg-[#E5C47A]/80'
                              : 'bg-[#1A1C22]/28 hover:bg-[#1A1C22]/50'
                        }
                      />

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isDark
                                ? 'bg-[#C69E4B] shadow-[0_0_8px_rgba(229,184,75,0.75)]'
                                : 'bg-[#B5842B] shadow-[0_0_6px_rgba(181,132,43,0.45)]'
                            }`}
                          />
                          <div className="min-w-0 flex items-baseline gap-1.5 truncate">
                            <span
                              className={`text-xs sm:text-[13px] font-black tracking-tight truncate ${
                                isDark ? 'text-[#F5F2EB]' : 'text-[#1A1C22]'
                              }`}
                            >
                              {activeRealm === 'torah'
                                ? `${torahDockState.bookShortKa} • თავი ${torahDockState.chapter}:${torahDockState.pasuk}`
                                : activeRealm === 'tur'
                                  ? `${currentTurBook.nameKa.split(' (')[0]} • სიმანი ${turSiman}`
                                  : `${currentTractate.nameKa} • ${selectedDafId}`}
                            </span>
                            <span
                              dir="rtl"
                              className={`font-serif text-xs font-bold shrink-0 ${
                                isDark ? 'text-[#DFC27C]/90' : 'text-[#9A6D14]'
                              }`}
                            >
                              {activeRealm === 'torah'
                                ? `${torahDockState.bookNameHe} ${numberToHebrewGematria(torahDockState.chapter)} · ${torahDockState.parashaNameHe}`
                                : activeRealm === 'tur'
                                  ? currentTurBook.subGroupHe
                                  : currentTractate.nameHe}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => setIsGlobalBottomSheetOpen(false)}
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-all shrink-0 active:scale-95 ${
                            isDark
                              ? 'bg-[#1C1E25]/88 hover:bg-[#D4A44A]/20 border-[#D4A44A]/32 text-[#F5EFE0]'
                              : 'bg-[#FAF8F4]/90 hover:bg-[#EDE6D6] border-[#C89B3C]/65 text-[#1A1C22]'
                          }`}
                          title="პანელის დახურვა"
                          aria-label="პანელის დახურვა"
                        >
                          <X className="w-4 h-4 stroke-[2.4]" />
                        </button>
                      </div>
                    </div>

                    {/* CRYSTAL SEARCH BAR (STAYS PINNED WITHOUT BLOCKING SCROLLABLE BODY) */}
                    <div
                      onClick={() => {
                        bottomSearchInputRef.current?.focus();
                        setIsBottomSearchFocused(true);
                      }}
                      className={`crystal-window-trough relative flex items-center gap-2 rounded-xl px-2.5 sm:px-3 min-h-[44px] py-1 transition-all cursor-text overflow-hidden ${
                        isDark
                          ? 'focus-within:ring-2 focus-within:ring-[#D4A44A]/45'
                          : 'focus-within:ring-2 focus-within:ring-[#B5842B]/35'
                      }`}
                    >
                      <Search
                        className={`w-4 h-4 shrink-0 z-20 ${
                          isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'
                        }`}
                      />

                      {/* Dedicated flex-1 slot so running marquee never overlaps left icon or right mic/search controls */}
                      <div className="relative flex-1 min-w-0 flex items-center overflow-hidden min-h-[30px]">
                        {!globalBottomSearchQuery && !isBottomSearchFocused && (
                          <div className="absolute inset-0 pointer-events-none flex items-center overflow-hidden z-0">
                            <div
                              className={`search-marquee-track text-xs font-semibold select-none ${
                                isDark ? 'text-[#D6CBB8]/75' : 'text-[#1A1C22]/65'
                              }`}
                            >
                              {activeRealm === 'torah' ? (
                                <>
                                  <span className="mr-8">ძიება თორაში სეფარიას მეშვეობით (ქართულად, ებრაულად ან ინგლისურად)...</span>
                                  <span className="mr-8 font-serif" dir="rtl">חיפוש בחומש ובתורה דרך ספריא (עברית / גיאורגית)...</span>
                                  <span className="mr-8">ძიება თორაში სეფარიას მეშვეობით (ქართულად, ებრაულად ან ინგლისურად)...</span>
                                  <span className="mr-8 font-serif" dir="rtl">חיפוש בחומש ובתורה דרך ספריא (עברית / גיאורגית)...</span>
                                </>
                              ) : (
                                <>
                                  <span className="mr-8">ძიება ტექსტში, ტრაქტატში ან დაფზე (მაგ. შაბათი 21b)...</span>
                                  <span className="mr-8 font-serif" dir="rtl">חיפוש בטקסט, במסכת או בדף (עברית / גיאורגית)...</span>
                                  <span className="mr-8">ძიება ტექსტში, ტრაქტატში ან დაფზე (მაგ. შაბათი 21b)...</span>
                                  <span className="mr-8 font-serif" dir="rtl">חיפוש בטקסט, במסכת או בדף (עברית / גיאורגית)...</span>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        <input
                          ref={bottomSearchInputRef}
                          type="text"
                          data-crystal-input="true"
                          value={globalBottomSearchQuery}
                          onFocus={() => {
                            setIsBottomSearchFocused(true);
                            setHideBarsOnScroll(false);
                          }}
                          onBlur={() => setIsBottomSearchFocused(false)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGlobalBottomSearchQuery(val);
                            setBottomSearchMatchIndex(0);
                            setSearchHighlightQuery(val.trim());
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleExecuteSearch();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              if (globalBottomSearchQuery) {
                                setGlobalBottomSearchQuery('');
                                setSearchHighlightQuery('');
                              } else {
                                setIsGlobalBottomSheetOpen(false);
                              }
                            }
                          }}
                          placeholder={
                            isBottomSearchFocused
                              ? activeRealm === 'torah'
                                ? 'ჩაწერეთ სიტყვა ან მუხლი თორაში ძიებისთვის...'
                                : 'ჩაწერეთ სიტყვა, ტრაქტატი ან დაფი...'
                              : ''
                          }
                          aria-label={
                            activeRealm === 'torah'
                              ? 'ძიება თორაში (Sefaria)'
                              : 'ძიება ტექსტში, ტრაქტატში ან დაფზე'
                          }
                          className={`w-full min-w-0 bg-transparent text-sm sm:text-xs font-semibold outline-none z-10 ${
                            isDark
                              ? 'text-[#F5F2EB] placeholder:text-[#D6CBB8]/55'
                              : 'text-[#1A1C22] placeholder:text-[#575B66]'
                          }`}
                        />
                      </div>

                      {globalBottomSearchQuery && bottomSearchInstantData.matchedSentences.length > 0 && (
                        <div
                          className={`flex items-center gap-0.5 z-20 shrink-0 rounded-lg px-1 py-0.5 border tabular-nums ${
                            isDark
                              ? 'bg-[#16181E]/92 border-[#D4A44A]/30 text-[#F5EFE0]'
                              : 'bg-[#FAF8F4]/92 border-[#C89B3C]/65 text-[#1A1C22]'
                          }`}
                        >
                          <span className="text-[10px] font-bold px-1 opacity-85">
                            {Math.min(bottomSearchMatchIndex + 1, bottomSearchInstantData.matchedSentences.length)}/
                            {bottomSearchInstantData.matchedSentences.length}
                          </span>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStepBottomSearchMatch('prev');
                            }}
                            className="w-6 h-7 rounded flex items-center justify-center hover:bg-amber-400/20 cursor-pointer text-[10px] font-black active:scale-95"
                            title="წინა დამთხვევაზე გადასვლა"
                            aria-label="წინა დამთხვევა"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStepBottomSearchMatch('next');
                            }}
                            className="w-6 h-7 rounded flex items-center justify-center hover:bg-amber-400/20 cursor-pointer text-[10px] font-black active:scale-95"
                            title="შემდეგ დამთხვევაზე გადასვლა"
                            aria-label="შემდეგი დამთხვევა"
                          >
                            ▼
                          </button>
                        </div>
                      )}

                      {globalBottomSearchQuery && (
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            setGlobalBottomSearchQuery('');
                            setBottomSearchMatchIndex(0);
                            setSearchHighlightQuery('');
                          }}
                          className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer z-20 transition-colors ${
                            isDark
                              ? 'text-[#D6CBB8]/75 hover:text-white hover:bg-white/10'
                              : 'text-[#575B66] hover:text-[#1A1C22] hover:bg-[#EDE6D6]'
                          }`}
                          title="ძიების გასუფთავება"
                          aria-label="ძიების გასუფთავება"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <div className="z-20 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <VoiceSearchMicButton
                          onTranscript={(spoken) => {
                            setGlobalBottomSearchQuery(spoken);
                            setBottomSearchMatchIndex(0);
                            setSearchHighlightQuery(spoken.trim());
                          }}
                          size="sm"
                        />
                      </div>

                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleExecuteSearch();
                        }}
                        className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition-all active:scale-95 shrink-0 z-20 ${
                          isDark
                            ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] hover:from-[#F2CE74] hover:to-[#C9962E] text-[#111215] border border-[#DFC27C]/75'
                            : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] hover:from-[#343844] hover:to-[#1E2028] text-[#DFC27C] border border-[#C89B3C]/75'
                        }`}
                        title="ძიების გაშვება • Execute Search"
                        aria-label="ძიება"
                      >
                        <Search className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span className="font-black">ძიება</span>
                      </button>
                    </div>
                  </div>

                  {/* DEDICATED SCROLLABLE SHEET BODY (BLOCK FLOW SO OVERFLOW-X STRIPS NEVER FLEX-SQUISH VERTICALLY) */}
                  <div
                    ref={sheetScrollBodyRef}
                    data-global-bottom-sheet-scroll="true"
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      if (touch) {
                        startSheetSwipe(touch.clientY, touch.clientX, 'touch', 'scroll', e.target);
                      }
                    }}
                    onTouchMove={(e) => {
                      const touch = e.touches[0];
                      if (touch) {
                        moveSheetSwipe(touch.clientY, touch.clientX, 'touch');
                      }
                    }}
                    onTouchEnd={(e) => {
                      const touch = e.changedTouches[0];
                      endSheetSwipe(touch?.clientY, 'touch');
                    }}
                    onTouchCancel={() => {
                      sheetSwipeRef.current = null;
                      setSheetDragOffsetY(0);
                    }}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 pt-3 pb-7 space-y-3"
                  >
                    {/* INSTANT SEARCH RESULTS (WHEN QUERY IS ACTIVE) */}
                    <AnimatePresence mode="wait">
                      {globalBottomSearchQuery.trim().length > 0 && activeRealm === 'torah' && (
                        <motion.div
                          key={`bottom-torah-search-${globalBottomSearchQuery.trim()}`}
                          variants={searchResultsCascadeVariants}
                          initial="hidden"
                          animate="visible"
                          exit="hidden"
                          className="crystal-window-trough rounded-2xl p-2 flex flex-col gap-1.5"
                        >
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={handleExecuteSearch}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-black cursor-pointer transition-all active:scale-[0.99] ${
                              isDark
                                ? 'bg-[#D4A44A]/18 hover:bg-[#D4A44A]/28 border-[#DFC27C]/60 text-[#DFC27C]'
                                : 'bg-[#D4A44A]/15 hover:bg-[#D4A44A]/25 border-[#C89B3C]/55 text-[#1A1C22]'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Search className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                ძიება თორაში (Sefaria): &ldquo;{globalBottomSearchQuery.trim()}&rdquo;
                              </span>
                            </span>
                            <span className="text-[11px] font-extrabold opacity-80 shrink-0">Enter ↵</span>
                          </button>
                        </motion.div>
                      )}
                      {globalBottomSearchQuery.trim().length > 0 && activeRealm !== 'torah' && (() => {
                        const qRaw = globalBottomSearchQuery.trim();
                        const { directDafTarget, matchedTractates, matchedSentences } =
                          bottomSearchInstantData;

                        return (
                          <motion.div
                            key={`bottom-search-results-${qRaw}`}
                            data-bottom-search-results="true"
                            variants={searchResultsCascadeVariants}
                            initial="hidden"
                            animate="visible"
                            exit="hidden"
                            className="crystal-window-trough rounded-2xl p-2 max-h-56 overflow-y-auto overscroll-contain flex flex-col gap-1.5"
                          >
                            {directDafTarget && (
                              <motion.button
                                key={`bottom-search-direct-${directDafTarget.tractate.id}-${directDafTarget.dafId}`}
                                variants={searchResultItemVariants}
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  recordTractateSearch(directDafTarget.tractate.id);
                                  setTopTractates30Days(getTopSearchedTractates30Days(5));
                                  setActiveRealm('talmud');
                                  setSelectedTractateId(directDafTarget.tractate.id);
                                  setSelectedDafId(directDafTarget.dafId);
                                  setGlobalBottomSearchQuery('');
                                  setBottomSearchMatchIndex(0);
                                  setIsGlobalBottomSheetOpen(false);
                                }}
                                className={`w-full text-left px-3 py-2 min-h-[40px] rounded-xl border flex items-center justify-between gap-2 text-xs font-black cursor-pointer transition-all active:scale-[0.99] ${
                                  isDark
                                    ? 'bg-[#D4A44A]/18 hover:bg-[#D4A44A]/28 border-[#DFC27C]/60 text-[#DFC27C]'
                                    : 'bg-[#D4A44A]/15 hover:bg-[#D4A44A]/25 border-[#C89B3C]/55 text-[#1A1C22]'
                                }`}
                              >
                                <span className="truncate">
                                  პირდაპირი გადასვლა: {directDafTarget.tractate.nameKa} {directDafTarget.dafId}
                                </span>
                                <span dir="rtl" className="font-serif font-black shrink-0 text-[#C69E4B]">
                                  {directDafTarget.tractate.nameHe} {directDafTarget.dafId}
                                </span>
                              </motion.button>
                            )}

                            {matchedTractates.map((tr) => (
                              <motion.button
                                key={`bottom-search-tr-${tr.id}`}
                                variants={searchResultItemVariants}
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  recordTractateSearch(tr.id);
                                  setTopTractates30Days(getTopSearchedTractates30Days(5));
                                  setActiveRealm('talmud');
                                  setSelectedTractateId(tr.id);
                                  setSelectedDafId('2a');
                                  setGlobalBottomSearchQuery('');
                                  setBottomSearchMatchIndex(0);
                                  setIsGlobalBottomSheetOpen(false);
                                }}
                                className={`w-full text-left px-3 py-2 min-h-[40px] rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                  isDark
                                    ? 'hover:bg-[#D4A44A]/15 text-[#F5F2EB]'
                                    : 'hover:bg-[#D4A44A]/15 text-[#1A1C22]'
                                }`}
                              >
                                <span className="font-bold truncate">
                                  ტრაქტატი: {tr.nameKa}
                                </span>
                                <span
                                  dir="rtl"
                                  className={`font-serif font-black shrink-0 ${
                                    isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'
                                  }`}
                                >
                                  {tr.nameHe}
                                </span>
                              </motion.button>
                            ))}

                            {matchedSentences.slice(0, 6).map((s, sIdx) => (
                              <motion.button
                                key={`bottom-search-sent-${s.id}`}
                                variants={searchResultItemVariants}
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  setBottomSearchMatchIndex(sIdx);
                                  setHighlightedSentenceId(s.id);
                                  setIsGlobalBottomSheetOpen(false);
                                  const anchorEl = document.getElementById('talmud-daf-folio-anchor');
                                  if (anchorEl) {
                                    anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  }
                                }}
                                className={`w-full text-left px-3 py-2 min-h-[40px] rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                  isDark
                                    ? 'hover:bg-[#D4A44A]/15 text-[#F5F2EB]'
                                    : 'hover:bg-[#D4A44A]/15 text-[#1A1C22]'
                                }`}
                              >
                                <span className="font-semibold truncate flex-1">
                                  {s.translationKa || s.hebrewText}
                                </span>
                                <span
                                  dir="rtl"
                                  className={`font-serif text-[11px] font-bold truncate max-w-[42%] ${
                                    isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'
                                  }`}
                                >
                                  {s.hebrewText}
                                </span>
                              </motion.button>
                            ))}

                            {!directDafTarget &&
                              matchedTractates.length === 0 &&
                              matchedSentences.length === 0 && (
                                <motion.div
                                  variants={searchResultItemVariants}
                                  className={`px-2.5 py-2 text-center text-[11px] font-semibold ${
                                    isDark ? 'text-[#D6CBB8]/80' : 'text-[#575B66]'
                                  }`}
                                >
                                  მიმდინარე დაფზე დამთხვევა ვერ მოიძებნა — მოძებნეთ მთელ შასში ან AI-ით
                                </motion.div>
                              )}

                            <div
                              className={`flex items-center gap-2 pt-1.5 mt-0.5 border-t ${
                                isDark ? 'border-[#D4A44A]/18' : 'border-[#C89B3C]/40'
                              }`}
                            >
                              <button
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  setIsGlobalBottomSheetOpen(false);
                                  window.dispatchEvent(
                                    new CustomEvent('talmud-open-shas-search', {
                                      detail: { query: qRaw },
                                    })
                                  );
                                }}
                                className={`flex-1 min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-all active:scale-95 ${
                                  isDark
                                    ? 'bg-[#23252C]/90 hover:bg-[#2F323C] border-[#D4A44A]/45 text-[#F5EFE0]'
                                    : 'bg-[#F5EFE2] hover:bg-[#ECE2CE] border-[#C89B3C]/60 text-[#1A1C22]'
                                }`}
                              >
                                <Search className="w-3.5 h-3.5 shrink-0" />
                                <span>მთელ შასში ძიება</span>
                              </button>
                              <button
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  setIsGlobalBottomSheetOpen(false);
                                  setVoiceAiModalState({ isOpen: true, initialTab: 'ai' });
                                }}
                                className={`flex-1 min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border transition-all active:scale-95 ${
                                  isDark
                                    ? 'bg-amber-400/18 hover:bg-amber-400/28 border-amber-300/50 text-amber-200'
                                    : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                <span>AI ანალიზი</span>
                              </button>
                            </div>
                          </motion.div>
                        );
                      })()}
                    </AnimatePresence>

                    {/* TOP 5 SEARCHED TRACTATES D3 BUBBLE VISUALIZATION (SCROLLS NATURALLY — NEVER STICKY) */}
                    {globalBottomSearchQuery.trim().length === 0 && activeRealm !== 'torah' && (
                      <PopularTractatesD3Chart
                        stats={topTractates30Days}
                        theme={theme}
                        isDark={isDark}
                        onSelectTractate={(tractateId) => {
                          recordTractateSearch(tractateId);
                          setTopTractates30Days(getTopSearchedTractates30Days(5));
                          setActiveRealm('talmud');
                          setSelectedTractateId(tractateId);
                          setSelectedDafId('2a');
                          setGlobalBottomSearchQuery('');
                          setBottomSearchMatchIndex(0);
                          setIsGlobalBottomSheetOpen(false);
                        }}
                      />
                    )}

                    {/* SACRED REALMS SELECTOR (CLEAR LABELS + UNIFIED CRYSTAL NAVY/GOLD PALETTE) */}
                    <motion.div variants={cascadingMenuItemVariants} className="w-full flex flex-col gap-1.5">
                      <div className="flex items-center justify-between px-0.5">
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider ${
                            isDark ? 'text-[#E6DFD1]/80' : 'text-[#1A1C22]/75'
                          }`}
                        >
                          წმინდა წიგნები და სფეროები
                        </span>
                      </div>
                      <div
                        data-global-bottom-sheet-hscroll="true"
                        onWheel={(e) => {
                          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                            e.currentTarget.scrollLeft += e.deltaY;
                          }
                        }}
                        className="crystal-window-trough flex items-stretch gap-2 p-2 rounded-2xl overflow-x-auto no-scrollbar transition-colors"
                      >
                        {[
                          { id: 'sefaria-ka' as SacredRealmId, icon: <Library className="w-4 h-4 stroke-[2.2]" />, he: 'ספריא • ספרייה', ka: 'სეფარია (ქართული)', shortKa: 'სეფარია' },
                          { id: 'talmud' as SacredRealmId, icon: <Scroll className="w-4 h-4 stroke-[2.2]" />, he: 'תלמוד בבלי', ka: 'თალმუდი', shortKa: 'თალმუდი' },
                          { id: 'torah' as SacredRealmId, icon: <BookOpen className="w-4 h-4 stroke-[2.2]" />, he: 'חומש • תורה', ka: 'თორა (ხუმაში)', shortKa: 'თორა' },
                          { id: 'neviim' as SacredRealmId, icon: <Compass className="w-4 h-4 stroke-[2.2]" />, he: 'נביאים', ka: 'ნევიიმ (წინასწარმეტყველნი)', shortKa: 'ნევიიმ' },
                          { id: 'ketuvim' as SacredRealmId, icon: <BookMarked className="w-4 h-4 stroke-[2.2]" />, he: 'כתובים', ka: 'ქეთუვიმ (წმინდა წერილები)', shortKa: 'ქეთუვიმ' },
                          { id: 'mishnayot' as SacredRealmId, icon: <Layers className="w-4 h-4 stroke-[2.2]" />, he: 'משניות', ka: 'მიშნაიოთ (ექვსი სედერი)', shortKa: 'მიშნაიოთ' },
                          { id: 'siddur' as SacredRealmId, icon: <Flame className="w-4 h-4 stroke-[2.2]" />, he: 'סידור כוונת הלב', ka: 'სიდური (ლოცვები)', shortKa: 'სიდური' },
                          { id: 'rambam' as SacredRealmId, icon: <Crown className="w-4 h-4 stroke-[2.2]" />, he: 'משנה תורה לרמב"ם', ka: 'რამბამი', shortKa: 'რამბამი' },
                          { id: 'tur' as SacredRealmId, icon: <Library className="w-4 h-4 stroke-[2.2]" />, he: 'ארבעה טורים', ka: 'არბაა ტურიმი', shortKa: 'ტური' },
                          { id: 'shulchan-aruch' as SacredRealmId, icon: <BookKey className="w-4 h-4 stroke-[2.2]" />, he: 'שולחן ערוך', ka: 'შულხან არუხი', shortKa: 'შულხან არუხი' },
                          { id: 'mishnah-berurah' as SacredRealmId, icon: <SunMedium className="w-4 h-4 stroke-[2.2]" />, he: 'משנה ברורה', ka: 'მიშნა ბრურა', shortKa: 'მიშნა ბრურა' },
                          { id: 'yalkut-yosef' as SacredRealmId, icon: <Scale className="w-4 h-4 stroke-[2.2]" />, he: 'ילקוט יוסף', ka: 'იალკუტ იოსები', shortKa: 'იალკუტ იოსები' },
                          { id: 'daily-halakhot' as SacredRealmId, icon: <CalendarCheck className="w-4 h-4 stroke-[2.2]" />, he: 'שתי הלכות ביום', ka: 'ყოველდღიური ჰალახა', shortKa: '2 ჰალახა' },
                          { id: 'sephardic-halakha' as SacredRealmId, icon: <Award className="w-4 h-4 stroke-[2.2]" />, he: 'הלכה ספרדית', ka: 'სეფარდული ჰალახა', shortKa: 'სეფარდული' },
                          { id: 'calendar' as SacredRealmId, icon: <Calendar className="w-4 h-4 stroke-[2.2]" />, he: 'לוח שנה עברי וזמנים', ka: 'ებრაული კალენდარი და ზმანიმები', shortKa: 'კალენდარი' },
                          { id: 'blessings' as SacredRealmId, icon: <HeartHandshake className="w-4 h-4 stroke-[2.2]" />, he: 'מאה ברכות', ka: 'ყოველდღიური კურთხევები', shortKa: 'კურთხევები' },
                        ].map((realmItem, rIdx) => {
                          const isActive =
                            realmItem.id === 'sefaria-ka'
                              ? activeRealm === 'sefaria-ka' || Boolean(dafSefariaDrawerRequest)
                              : activeRealm === realmItem.id;
                          return (
                            <button
                              key={realmItem.id}
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              aria-pressed={isActive}
                              onClick={() => {
                                if (realmItem.id === 'sefaria-ka') {
                                  openSefariaCompanionFromActiveText();
                                } else {
                                  navigateRealm(realmItem.id);
                                }
                                setIsGlobalBottomSheetOpen(false);
                              }}
                              className={`min-w-[68px] min-h-[54px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 shrink-0 cursor-pointer transition-all active:scale-95 border select-none ${
                                isActive
                                  ? isDark
                                    ? 'bg-gradient-to-b from-[#C69E4B]/28 to-[#B88624]/25 text-[#DFC27C] border-[#DFC27C]/80 font-black shadow-[0_0_16px_rgba(212,164,74,0.25)]'
                                    : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C] font-black shadow-sm'
                                  : isDark
                                    ? 'bg-[#1A1C23]/85 hover:bg-[#D4A44A]/15 text-[#E6DFD1]/90 hover:text-white border-[#D4A44A]/22'
                                    : 'bg-[#FAF8F4]/90 hover:bg-[#EFECE5] text-[#1A1C22] border-[#D6CEBE]'
                              }`}
                              title={`${realmItem.ka} • ${realmItem.he}`}
                              aria-label={realmItem.ka}
                            >
                              <AnimatedGlobeIconWrapper duration={5 + (rIdx % 4) * 0.4}>
                                {realmItem.icon}
                              </AnimatedGlobeIconWrapper>
                              <span className="text-[10px] font-bold leading-none whitespace-nowrap max-w-[74px] truncate">
                                {realmItem.shortKa}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>

                    {/* CONTEXTUAL REALM NAVIGATION INSIDE THE SHARED CRYSTAL PANEL */}
                    {activeRealm === 'torah' ? (
                      <div className="space-y-3" data-torah-bottom-sheet-controls="true">
                        {/* 1) 5 CHUMASH BOOKS STRIP */}
                        <motion.div variants={cascadingMenuItemVariants} className="w-full space-y-1.5">
                          <div className="flex items-center justify-between px-0.5">
                            <span
                              className={`text-[11px] font-extrabold uppercase tracking-wider ${
                                isDark ? 'text-[#E6DFD1]/80' : 'text-[#1A1C22]/75'
                              }`}
                            >
                              ხუმაშის ხუთი წიგნი (חמשה חומשי תורה)
                            </span>
                            <span className="text-[10.5px] font-bold opacity-75">
                              ფარაშა: {torahDockState.parashaNameKa}
                            </span>
                          </div>
                          <div
                            data-global-bottom-sheet-hscroll="true"
                            onWheel={(e) => {
                              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                                e.currentTarget.scrollLeft += e.deltaY;
                              }
                            }}
                            className="crystal-window-trough rounded-2xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
                          >
                            {TORAH_BOOKS.map((book) => {
                              const isBookActive = book.id === torahDockState.bookId;
                              const shortKa = book.nameKa.split(' ')[0];
                              return (
                                <button
                                  key={book.id}
                                  type="button"
                                  data-raw-btn="true"
                                  data-flat-btn="true"
                                  onClick={() => dispatchTorahCmd({ type: 'select-book', bookId: book.id })}
                                  className={`flex-1 min-w-[104px] py-2 px-2.5 rounded-xl border text-center cursor-pointer transition-all shrink-0 whitespace-nowrap active:scale-95 ${
                                    isBookActive
                                      ? isDark
                                        ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80 font-black shadow-sm'
                                        : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]/80 font-black shadow-sm'
                                      : isDark
                                        ? 'bg-[#1A1C23]/80 border-[#D4A44A]/22 text-[#E6DFD1] hover:bg-[#D4A44A]/15 font-bold'
                                        : 'bg-[#FAF8F4]/90 border-[#D6CEBE] text-[#1A1C22] hover:bg-[#EFECE5] font-bold'
                                  }`}
                                >
                                  <div className="flex items-center justify-center gap-1.5">
                                    <span dir="rtl" className="font-serif text-sm font-black">
                                      {book.nameHe}
                                    </span>
                                    <span className="text-[11px]">{shortKa}</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>

                        {/* 2) 3 SYMMETRICAL CRYSTAL SELECTORS: PARASHA, CHAPTER, VERSE */}
                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                        >
                          <SearchableSelect
                            label="ფარაშა (פרשת השבוע)"
                            options={torahDockState.parashaOptions}
                            value={torahDockState.parashaId}
                            onChange={(val) => {
                              dispatchTorahCmd({ type: 'select-parasha', parashaId: val });
                              setIsGlobalBottomSheetOpen(false);
                            }}
                            placeholder="54 ფარაშა..."
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />

                          <SearchableSelect
                            label="თავი (פרק)"
                            options={torahChapterOptions}
                            value={String(torahDockState.chapter)}
                            onChange={(val) => {
                              const parsed = parseInt(val, 10);
                              if (Number.isFinite(parsed) && parsed >= 1) {
                                dispatchTorahCmd({ type: 'select-chapter', chapter: parsed });
                                setIsGlobalBottomSheetOpen(false);
                              }
                            }}
                            placeholder="აირჩიეთ თავი..."
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />

                          <SearchableSelect
                            label="მუხლი (פסוק)"
                            options={torahDockState.pasukOptions}
                            value={String(torahDockState.pasuk)}
                            onChange={(val) => {
                              const parsed = parseInt(val, 10);
                              if (Number.isFinite(parsed) && parsed >= 1) {
                                dispatchTorahCmd({ type: 'select-verse', verse: parsed });
                                setIsGlobalBottomSheetOpen(false);
                              }
                            }}
                            placeholder="აირჩიეთ მუხლი..."
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />
                        </motion.div>

                        {/* 3) DISPLAY MODE + PARALLEL AI / GOOGLE TRANSLATE ENGINE */}
                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                        >
                          <div className="crystal-window-trough rounded-xl p-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
                            {(
                              [
                                { id: 'chumash', label: 'חומש · ფურცელი' },
                                { id: 'bilingual', label: 'ებრ + ქარ' },
                                { id: 'hebrew', label: 'עברית' },
                                { id: 'georgian', label: 'ქართული' },
                                { id: 'shnayim-mikra', label: '2×+1×' },
                              ] as const
                            ).map((m) => {
                              const active = torahDockState.displayMode === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  data-raw-btn="true"
                                  data-flat-btn="true"
                                  onClick={() => dispatchTorahCmd({ type: 'set-display-mode', mode: m.id })}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                                    active
                                      ? isDark
                                        ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                                        : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                                      : isDark
                                        ? 'bg-transparent border-transparent text-[#E5E0D5] hover:bg-[#D4A44A]/15'
                                        : 'bg-transparent border-transparent text-[#1A1C22] hover:bg-[#EFECE5]'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              );
                            })}
                          </div>

                          <div
                            className="crystal-window-trough rounded-xl p-1 flex items-center gap-1 overflow-x-auto no-scrollbar"
                            aria-label="თორის თარგმნის ძრავა"
                          >
                            {(
                              [
                                { id: 'both', label: 'AI + Google', icon: Languages },
                                { id: 'ai', label: 'AI', icon: Bot },
                                { id: 'google', label: 'Google', icon: Globe },
                              ] as const
                            ).map((eng) => {
                              const Icon = eng.icon;
                              const active = torahDockState.translationMode === eng.id;
                              return (
                                <button
                                  key={eng.id}
                                  type="button"
                                  data-raw-btn="true"
                                  data-flat-btn="true"
                                  onClick={() => dispatchTorahCmd({ type: 'set-translation-mode', mode: eng.id })}
                                  className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border flex items-center justify-center gap-1 cursor-pointer transition-all whitespace-nowrap shrink-0 ${
                                    active
                                      ? isDark
                                        ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                                        : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                                      : isDark
                                        ? 'bg-transparent border-transparent text-[#E5E0D5] hover:bg-[#D4A44A]/15'
                                        : 'bg-transparent border-transparent text-[#1A1C22] hover:bg-[#EFECE5]'
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5 shrink-0" />
                                  <span>{eng.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>

                        {/* 4) QUICK CHUMASH READING CONTROLS & ACTIONS */}
                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => dispatchTorahCmd({ type: 'toggle-onkelos' })}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
                              torahDockState.showOnkelos
                                ? isDark
                                  ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                                  : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                                : isDark
                                  ? 'bg-[#1C1E25]/85 border-[#D4A44A]/30 text-[#E5E0D5]'
                                  : 'bg-[#FAF8F4] border-[#C89B3C]/55 text-[#1A1C22]'
                            }`}
                          >
                            אונקלוס
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => dispatchTorahCmd({ type: 'toggle-nikud' })}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
                              torahDockState.showNikud
                                ? isDark
                                  ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                                  : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                                : isDark
                                  ? 'bg-[#1C1E25]/85 border-[#D4A44A]/30 text-[#E5E0D5]'
                                  : 'bg-[#FAF8F4] border-[#C89B3C]/55 text-[#1A1C22]'
                            }`}
                          >
                            ניקוד
                          </button>

                          {torahDockState.showNikud && (
                            <button
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              onClick={() => dispatchTorahCmd({ type: 'toggle-taamim' })}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
                                torahDockState.showTaamim
                                  ? isDark
                                    ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                                    : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                                  : isDark
                                    ? 'bg-[#1C1E25]/85 border-[#D4A44A]/30 text-[#E5E0D5]'
                                    : 'bg-[#FAF8F4] border-[#C89B3C]/55 text-[#1A1C22]'
                              }`}
                            >
                              טעמים
                            </button>
                          )}

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            disabled={torahDockState.isTranslatingChapter}
                            onClick={() => {
                              dispatchTorahCmd({ type: 'translate-chapter' });
                              setIsGlobalBottomSheetOpen(false);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                              isDark
                                ? 'bg-[#D4A44A]/20 hover:bg-[#D4A44A]/30 border-[#C69E4B]/60 text-[#DFC27C]'
                                : 'bg-[#F5EFE0] hover:bg-[#EBE1C9] border-[#C89B3C] text-[#1A1C22]'
                            }`}
                          >
                            {torahDockState.isTranslatingChapter ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <Languages className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>მთელი თავის თარგმნა</span>
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => {
                              setIsGlobalBottomSheetOpen(false);
                              dispatchTorahCmd({ type: 'open-comments' });
                            }}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                              isDark
                                ? 'bg-[#1C1E25]/90 hover:bg-[#D4A44A]/20 border-[#D4A44A]/35 text-[#F4F1EA]'
                                : 'bg-[#FAF8F4] hover:bg-[#EFECE5] border-[#C89B3C]/65 text-[#1A1C22]'
                            }`}
                          >
                            <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
                            <span>მეფორშიმები ({torahDockState.linksCount})</span>
                          </button>
                        </motion.div>
                      </div>
                    ) : activeRealm === 'tur' ? (
                      <>
                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                        >
                          {TUR_BOOKS.map((vol) => {
                            const isActiveVol = vol.id === currentTurBook.id;
                            return (
                              <button
                                key={vol.id}
                                type="button"
                                data-raw-btn="true"
                                data-flat-btn="true"
                                onClick={() => {
                                  setTurBookId(vol.id);
                                  setTurSiman(1);
                                }}
                                className={`px-3 py-2 min-h-[48px] rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-0.5 active:scale-95 ${
                                  isActiveVol
                                    ? isDark
                                      ? 'bg-gradient-to-r from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C] font-black shadow-sm'
                                      : 'bg-gradient-to-r from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C] font-black shadow-sm'
                                    : isDark
                                      ? 'crystal-window-trough text-[#F4F1EA] hover:brightness-110'
                                      : 'crystal-window-trough text-[#1A1C22] hover:brightness-[0.98]'
                                }`}
                              >
                                <span dir="rtl" className="font-serif text-sm font-black leading-tight">
                                  {vol.subGroupHe}
                                </span>
                                <span className="text-[11px] font-bold opacity-85 truncate">
                                  {vol.nameKa.split(' (')[0]}
                                </span>
                              </button>
                            );
                          })}
                        </motion.div>

                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        >
                          <SearchableSelect
                            label="ტურის ტომი (ארבעה טורים)"
                            options={turBookOptions}
                            value={currentTurBook.id}
                            onChange={(val) => {
                              setTurBookId(val);
                              setTurSiman(1);
                            }}
                            placeholder="აირჩიეთ ტური..."
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />

                          <SearchableSelect
                            label="სიმანი (סימן)"
                            options={turSimanOptions}
                            value={String(turSiman)}
                            onChange={(val) => {
                              const parsed = parseInt(val, 10);
                              if (Number.isFinite(parsed) && parsed >= 1) {
                                setTurPageDirection(parsed >= turSiman ? 1 : -1);
                                setTurSiman(parsed);
                                setIsGlobalBottomSheetOpen(false);
                              }
                            }}
                            placeholder="ძიება სიმანით..."
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />
                        </motion.div>
                      </>
                    ) : (
                      <>
                        {/* CASCADING 4-COLUMN SELECTOR QUICK LAUNCHER */}
                        <motion.div variants={cascadingMenuItemVariants} className="w-full">
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => {
                              setIsGlobalBottomSheetOpen(false);
                              setIsCascadingSelectorOpen(true);
                            }}
                            className={`crystal-window-trough w-full min-h-[44px] py-2.5 px-3.5 rounded-xl font-extrabold text-xs sm:text-[13px] flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99] ${
                              isDark
                                ? 'text-[#DFC27C] hover:brightness-110'
                                : 'text-[#1A1C22] hover:brightness-[0.98]'
                            }`}
                          >
                            <Layers
                              className={`w-4 h-4 shrink-0 ${
                                isDark ? 'text-[#C69E4B]' : 'text-[#9A6D14]'
                              }`}
                            />
                            <span className="truncate">
                              კასკადური სარჩევი • 4 სვეტიანი ფილტრაცია (სედერი • ტრაქტატი • ფერეკი • მიშნა)
                            </span>
                          </button>
                        </motion.div>

                        {/* 3 SYMMETRICAL CRYSTAL FILTER SELECTORS FOR SHAS */}
                        <motion.div
                          variants={cascadingMenuItemVariants}
                          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                        >
                          <SearchableSelect
                            label={t.sederLabel}
                            options={sederOptions}
                            value={selectedSederId}
                            onChange={(val) => {
                              setSelectedSederId(val);
                              if (val !== 'all') {
                                const firstInSeder = TRACTATES.find((tr) => tr.sederId === val);
                                if (firstInSeder) {
                                  setSelectedTractateId(firstInSeder.id);
                                  setSelectedDafId('2a');
                                }
                              }
                            }}
                            placeholder={t.searchPlaceholder}
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />

                          <SearchableSelect
                            label={t.tractateLabel}
                            options={tractateOptions}
                            value={selectedTractateId}
                            onChange={(val) => {
                              recordTractateSearch(val);
                              setTopTractates30Days(getTopSearchedTractates30Days(5));
                              if (activeRealm !== 'talmud') setActiveRealm('talmud');
                              setSelectedTractateId(val);
                              setSelectedDafId('2a');
                            }}
                            placeholder={t.searchPlaceholder}
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />

                          <SearchableSelect
                            label={t.dafLabel}
                            options={dafOptions}
                            value={selectedDafId}
                            onChange={(val) => {
                              if (activeRealm !== 'talmud') setActiveRealm('talmud');
                              const curIdx = dafList.indexOf(selectedDafId);
                              const nextIdx = dafList.indexOf(val);
                              setPageTurnDirection(nextIdx >= curIdx ? 1 : -1);
                              setSelectedDafId(val);
                              setIsGlobalBottomSheetOpen(false);
                            }}
                            placeholder={t.searchPlaceholder}
                            variant="crystal"
                            compact
                            inlineDropdown
                            theme={theme}
                            isDark={isDark}
                          />
                        </motion.div>
                      </>
                    )}
                  </div>
                </motion.div>
              )}
              </AnimatePresence>
            </div>

            {/* FLOATING FUTURISTIC SVG-CONTOURED NAVIGATION PANEL */}
            <div
              ref={dockPanelRef}
              data-talmud-nav-shell="true"
              style={{ height: `${talmudNavGeo.H}px` }}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch') {
                  startNavSwipe(e.clientY, e.clientX, 'pointer', e.target);
                }
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0];
                if (touch) startNavSwipe(touch.clientY, touch.clientX, 'touch', e.target);
              }}
              onTouchMove={(e) => {
                const touch = e.touches[0];
                if (touch) moveNavSwipe(touch.clientY, touch.clientX, 'touch');
              }}
              onTouchEnd={(e) => {
                if (navSwipeRef.current?.didSwipe && e.cancelable) {
                  e.preventDefault();
                }
                const touch = e.changedTouches[0];
                endNavSwipe(touch?.clientY, 'touch');
              }}
              onTouchCancel={() => {
                navSwipeRef.current = null;
                setNavDragOffsetY(0);
              }}
              onClickCapture={(e) => {
                if (suppressNavClickRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                  suppressNavClickRef.current = false;
                }
              }}
              className={`relative z-10 w-full max-w-[760px] mx-auto select-none touch-pan-x ${
                isDockCollapsed && !isGlobalBottomSheetOpen ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            >
              {/* Invisible bottom-edge swipe-up hit strip when collapsed */}
              {isDockCollapsed && !isGlobalBottomSheetOpen && (
                <div
                  aria-hidden="true"
                  data-talmud-collapsed-swipe-strip="true"
                  className="pointer-events-auto touch-none absolute inset-x-0 bottom-0 h-[50px] z-[5]"
                />
              )}

              {/* Sliding Dark-Navy Glassmorphism Contour Panel */}
              <div
                aria-hidden={isDockCollapsed && !isGlobalBottomSheetOpen ? 'true' : undefined}
                style={{
                  transform: `translateY(${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? talmudNavGeo.H + 34 + Math.round(navDragOffsetY * 1.4)
                      : navDragOffsetY
                  }px)`,
                  opacity: isDockCollapsed && !isGlobalBottomSheetOpen ? 0 : 1,
                }}
                className={`pointer-events-none absolute inset-0 ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
                }`}
              >
                {typeof CSS !== 'undefined' &&
                  typeof CSS.supports === 'function' &&
                  CSS.supports('clip-path', 'path("M 0 0")') && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        clipPath: `path('${talmudNavGeo.path}')`,
                        backdropFilter: 'blur(18px)',
                        WebkitBackdropFilter: 'blur(18px)',
                      }}
                    />
                  )}

                <svg
                  aria-hidden="true"
                  viewBox={`-16 -14 ${talmudNavGeo.W + 32} ${talmudNavGeo.H + 28}`}
                  width={talmudNavGeo.W + 32}
                  height={talmudNavGeo.H + 28}
                  className="pointer-events-none absolute overflow-visible"
                  style={{ left: -16, top: -14 }}
                >
                  <defs>
                    <linearGradient id="talmud-bnav-fill" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor={isClassicPalette ? '#0C2554' : '#23262E'} stopOpacity="0.96" />
                      <stop offset="52%" stopColor={isClassicPalette ? '#07183B' : '#16181E'} stopOpacity="0.97" />
                      <stop offset="100%" stopColor={isClassicPalette ? '#030B1E' : '#0B0C0F'} stopOpacity="0.99" />
                    </linearGradient>
                    <radialGradient id="talmud-bnav-glow-center" cx="50%" cy="100%" r="58%">
                      <stop offset="0%" stopColor={isClassicPalette ? '#38BDF8' : '#C69E4B'} stopOpacity="0.26" />
                      <stop offset="45%" stopColor={isClassicPalette ? '#0284C7' : '#986F1D'} stopOpacity="0.11" />
                      <stop offset="100%" stopColor={isClassicPalette ? '#030B1E' : '#0A0B0E'} stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="talmud-bnav-border" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor={isClassicPalette ? '#0EA5E9' : '#986F1D'} stopOpacity="0.90" />
                      <stop offset="22%" stopColor={isClassicPalette ? '#38BDF8' : '#C69E4B'} stopOpacity="0.96" />
                      <stop offset="50%" stopColor={isClassicPalette ? '#BAE6FD' : '#E4CFA3'} stopOpacity="1" />
                      <stop offset="78%" stopColor={isClassicPalette ? '#38BDF8' : '#C69E4B'} stopOpacity="0.96" />
                      <stop offset="100%" stopColor={isClassicPalette ? '#0EA5E9' : '#986F1D'} stopOpacity="0.90" />
                    </linearGradient>
                    <filter id="talmud-bnav-neon" x="-15%" y="-35%" width="130%" height="170%">
                      <feGaussianBlur stdDeviation="3.4" result="blur" />
                    </filter>
                  </defs>

                  <path
                    d={talmudNavGeo.path}
                    fill="none"
                    stroke={isClassicPalette ? '#38BDF8' : '#C69E4B'}
                    strokeOpacity="0.46"
                    strokeWidth="4.4"
                    filter="url(#talmud-bnav-neon)"
                  />
                  <path d={talmudNavGeo.path} fill="url(#talmud-bnav-fill)" />
                  <path d={talmudNavGeo.path} fill="url(#talmud-bnav-glow-center)" />
                  <path
                    d={talmudNavGeo.path}
                    fill="none"
                    stroke="url(#talmud-bnav-border)"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {/* A. LEFT FLOATING CIRCULAR SPHERE — ORIGINAL AI ASSISTANT (KACUNA) */}
              <button
                ref={(el) => {
                  collapsedDockElRefs.current[0] = el;
                }}
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                data-kacuna-toggle="true"
                data-dock-proximity-opacity={
                  isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[0].toFixed(2) : '1.00'
                }
                aria-label="AI ასისტენტი"
                title="AI ასისტენტი"
                onClick={() => {
                  if (!isGenieMounted) {
                    setGenieOpenOnMount(true);
                    setIsGenieMounted(true);
                    // Dispatch inside the direct user tap gesture so mobile unlocks audio
                    // and starts "გისმენთ" in parallel with the opening animation.
                    window.dispatchEvent(new CustomEvent('talmud-kacuna-genie-open'));
                    return;
                  }
                  window.dispatchEvent(new CustomEvent('talmud-toggle-kacuna-genie'));
                }}
                onTouchStart={() => {
                  if (isCollapsedDockVisible && collapsedDockElRefs.current[0]) {
                    lastCollapsedOpacitiesRef.current[0] = 1;
                    collapsedDockElRefs.current[0].style.opacity = '1';
                  }
                }}
                onFocus={() => {
                  if (isCollapsedDockVisible && collapsedDockElRefs.current[0]) {
                    lastCollapsedOpacitiesRef.current[0] = 1;
                    collapsedDockElRefs.current[0].style.opacity = '1';
                  }
                }}
                style={{
                  left: `${talmudNavGeo.cxL - talmudNavGeo.orbR}px`,
                  top: `${talmudNavGeo.orbCy - talmudNavGeo.orbR}px`,
                  width: `${talmudNavGeo.orbD}px`,
                  height: `${talmudNavGeo.orbD}px`,
                  opacity: isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[0] : 1,
                  transform: `translateY(${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? talmudNavGeo.orbDyCollapsed + Math.round(navDragOffsetY * 0.4)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                  boxShadow: isClassicPalette
                    ? '0 0 14px rgba(56, 189, 248, 0.52), 0 0 22px rgba(14, 165, 233, 0.28), inset 0 1px 2px rgba(224, 242, 254, 0.70)'
                    : '0 0 14px rgba(198, 158, 75, 0.46), 0 0 22px rgba(181, 137, 50, 0.22), inset 0 1px 2px rgba(228, 207, 163, 0.62)',
                }}
                className={`pointer-events-auto touch-none absolute z-20 rounded-full border-[1.5px] ${
                  isClassicPalette
                    ? 'border-[#7DD3FC]/95 bg-[#07183B] focus-visible:ring-[#38BDF8]'
                    : 'border-[#C69E4B]/95 bg-[#121419] focus-visible:ring-[#C69E4B]'
                } flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : 'transition-opacity duration-200 ease-out'
                }`}
              >
                <LifelikeGlassOrbKacunaAvatar speaking={false} stopped={false} sizeClass="w-full h-full" />
              </button>

              {/* B. RIGHT FLOATING CIRCULAR SPHERE — ORIGINAL BACK TO TOP ("თავში") */}
              <button
                ref={(el) => {
                  collapsedDockElRefs.current[1] = el;
                }}
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                data-dock-top-btn="true"
                data-dock-proximity-opacity={
                  isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[1].toFixed(2) : '1.00'
                }
                aria-label="თავში დაბრუნება"
                title="თავში დაბრუნება (Return to Top)"
                onClick={handleTalmudScrollToTop}
                onTouchStart={() => {
                  if (isCollapsedDockVisible && collapsedDockElRefs.current[1]) {
                    lastCollapsedOpacitiesRef.current[1] = 1;
                    collapsedDockElRefs.current[1].style.opacity = '1';
                  }
                }}
                onFocus={() => {
                  if (isCollapsedDockVisible && collapsedDockElRefs.current[1]) {
                    lastCollapsedOpacitiesRef.current[1] = 1;
                    collapsedDockElRefs.current[1].style.opacity = '1';
                  }
                }}
                style={{
                  left: `${talmudNavGeo.cxR - talmudNavGeo.orbR}px`,
                  top: `${talmudNavGeo.orbCy - talmudNavGeo.orbR}px`,
                  width: `${talmudNavGeo.orbD}px`,
                  height: `${talmudNavGeo.orbD}px`,
                  opacity: isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[1] : 1,
                  transform: `translateY(${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? talmudNavGeo.orbDyCollapsed + Math.round(navDragOffsetY * 0.4)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                }}
                className={`pointer-events-auto touch-none absolute z-20 rounded-full flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 ${
                  isClassicPalette
                    ? 'bg-[#07183B] focus-visible:ring-[#38BDF8]'
                    : 'bg-[#121419] focus-visible:ring-[#C69E4B]'
                } ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : 'transition-opacity duration-200 ease-out'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1.5 rounded-full blur-[5px] opacity-75"
                  style={{
                    background: isClassicPalette
                      ? 'radial-gradient(circle, rgba(56,189,248,0.54) 0%, rgba(14,165,233,0.28) 55%, rgba(0,0,0,0) 100%)'
                      : 'radial-gradient(circle, rgba(198,158,75,0.48) 0%, rgba(152,111,29,0.26) 55%, rgba(0,0,0,0) 100%)',
                  }}
                />
                <span className="crystal-orb relative overflow-hidden z-10 w-full h-full rounded-full flex flex-col items-center justify-center">
                  <AxialRotatingSphereCanvas accentColor={isClassicPalette ? '#38BDF8' : '#C69E4B'} idx={1} />
                  <AnimatedGlobeIconWrapper duration={5}>
                    <span className="flex flex-col items-center justify-center gap-0.5">
                      <ArrowUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2] shrink-0" />
                      <span className="text-[7.5px] sm:text-[8.5px] font-bold tracking-tight leading-none">
                        თავში
                      </span>
                    </span>
                  </AnimatedGlobeIconWrapper>
                </span>
              </button>

              {/* D. CENTRAL RAISED ENLARGED SEARCH SPHERE WITH ORIGINAL GOLDEN CRESCENT CRADLE */}
              <div
                ref={(el) => {
                  collapsedDockElRefs.current[2] = el;
                }}
                data-dock-search-slot="true"
                data-dock-proximity-opacity={
                  isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[2].toFixed(2) : '1.00'
                }
                style={{
                  top: `${talmudNavGeo.searchTop}px`,
                  width: `${talmudNavGeo.searchD}px`,
                  height: `${talmudNavGeo.searchD}px`,
                  opacity: isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[2] : 1,
                  transform: `translate(-50%, ${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? Math.max(0, talmudNavGeo.H - talmudNavGeo.searchD - talmudNavGeo.searchTop + 4) +
                        Math.round(navDragOffsetY * 0.35)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                }}
                className={`pointer-events-none absolute left-1/2 z-30 flex items-center justify-center ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : 'transition-opacity duration-200 ease-out'
                }`}
              >
                <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
                  <defs>
                    <clipPath id="dock-search-3d-cradle-clip" clipPathUnits="objectBoundingBox">
                      <path d="M 0.156 0.460 L 0.172 0.462 C 0.255 0.742, 0.735 0.742, 0.818 0.462 L 0.866 0.462 Q 0.873 0.464 0.872 0.474 A 0.374 0.365 0 0 1 0.118 0.474 Q 0.117 0.464 0.124 0.462 Z" />
                    </clipPath>
                  </defs>
                </svg>
                <motion.button
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  onTouchStart={(e) => {
                    (e.currentTarget as any)._sy = e.touches[0]?.clientY ?? 0;
                    (e.currentTarget as any)._moved = false;
                  }}
                  onTouchMove={(e) => {
                    const sy = (e.currentTarget as any)._sy ?? 0;
                    if (Math.abs((e.touches[0]?.clientY ?? sy) - sy) > 10) (e.currentTarget as any)._moved = true;
                  }}
                  onClick={(e) => {
                    if ((e.currentTarget as any)._moved) {
                      (e.currentTarget as any)._moved = false;
                      return;
                    }
                    if (isDockCollapsed) {
                      setIsDockCollapsed(false);
                      return;
                    }
                    if (activeRealm === 'torah') {
                      dispatchTorahCmd({ type: 'open-search' });
                      return;
                    }
                    window.dispatchEvent(new CustomEvent('talmud-open-daf-search'));
                  }}
                  whileTap={{ scale: 0.92 }}
                  aria-label={
                    activeRealm === 'torah'
                      ? 'ძებნა თორაში სეფარიას მეშვეობით (ზემოთ/ქვემოთ გაწევით — პანელის გაშლა/ჩაკეცვა)'
                      : 'ძებნა დაფზე (ზემოთ/ქვემოთ გაწევით — პანელის გაშლა/ჩაკეცვა)'
                  }
                  title={activeRealm === 'torah' ? 'ძებნა თორაში (Sefaria)' : 'ძებნა დაფზე'}
                  style={{ pointerEvents: 'auto' }}
                  className={`relative w-full h-full flex items-center justify-center cursor-pointer select-none focus:outline-none ${
                    isClassicPalette
                      ? 'drop-shadow-[0_4px_14px_rgba(56,189,248,0.48)]'
                      : 'drop-shadow-[0_4px_14px_rgba(198,158,75,0.42)]'
                  }`}
                >
                  <span className="relative block w-full aspect-[1268/1218] pointer-events-none select-none">
                    {/* Rotating 3D globe inside the stationary golden cradle */}
                    <span
                      className="absolute left-[15.6%] top-[7.0%] w-[67.8%] h-[70.6%] rounded-full overflow-hidden z-10 pointer-events-none"
                      style={{
                        background: isClassicPalette
                          ? 'radial-gradient(circle at 31% 24%, #93C5FD 0%, #3B82F6 24%, #1D4ED8 52%, #1E3A8A 76%, #0B193D 100%)'
                          : 'radial-gradient(circle at 31% 24%, #616575 0%, #373A46 22%, #22242D 48%, #15171D 74%, #08090C 100%)',
                        boxShadow: isClassicPalette
                          ? 'inset 0 0 0 1.4px rgba(186, 230, 253, 0.92), inset 0 2px 4px rgba(255,255,255,0.52), inset 0 -6px 10px rgba(3,11,30,0.68)'
                          : 'inset 0 0 0 1.4px rgba(212, 180, 106, 0.92), inset 0 2px 4px rgba(255,255,255,0.42), inset 0 -6px 10px rgba(0,0,0,0.72)',
                      }}
                    >
                      <AxialRotatingSphereCanvas accentColor={isClassicPalette ? '#BAE6FD' : '#D4B46A'} idx={0} />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full"
                        style={{
                          background: isClassicPalette
                            ? 'radial-gradient(ellipse at 28% 22%, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.18) 24%, transparent 54%), radial-gradient(ellipse at 65% 86%, rgba(56,189,248,0.28) 0%, transparent 45%)'
                            : 'radial-gradient(ellipse at 28% 22%, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0.14) 24%, transparent 54%), radial-gradient(ellipse at 65% 86%, rgba(198,158,75,0.24) 0%, transparent 45%)',
                        }}
                      />
                      <svg
                        viewBox="0 0 40 40"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 m-auto w-[58%] h-[58%] drop-shadow-[0_1.5px_2.5px_rgba(0,0,0,0.65)]"
                      >
                        <defs>
                          <linearGradient id="dock-search-3d-loupe-gold" x1="15%" y1="10%" x2="85%" y2="90%">
                            <stop offset="0%" stopColor="#F6EFE0" />
                            <stop offset="28%" stopColor="#DEC078" />
                            <stop offset="68%" stopColor="#B58932" />
                            <stop offset="100%" stopColor="#7C5814" />
                          </linearGradient>
                        </defs>
                        <circle
                          cx="21.5"
                          cy="17.5"
                          r="8.8"
                          fill="none"
                          stroke="url(#dock-search-3d-loupe-gold)"
                          strokeWidth="3.6"
                        />
                        <circle
                          cx="21.5"
                          cy="17.5"
                          r="8.8"
                          fill="none"
                          stroke="rgba(255,255,255,0.55)"
                          strokeWidth="0.9"
                        />
                        <line
                          x1="15.1"
                          y1="23.9"
                          x2="8.8"
                          y2="30.2"
                          stroke="url(#dock-search-3d-loupe-gold)"
                          strokeWidth="4.0"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    {/* Stationary uploaded golden half-sphere cradle */}
                    <img
                      src="/assets/aistudio/Screenshot_2026-11-16-15-32-33-867_com.android.chrome-edit_6e09314e.jpg"
                      alt="ძებნა დაფზე"
                      draggable={false}
                      style={{
                        clipPath:
                          'polygon(12.0% 46.2%, 15.6% 46.0%, 17.2% 46.2%, 23.9% 53.8%, 30.9% 59.6%, 38.2% 63.8%, 45.6% 66.4%, 49.5% 67.2%, 53.4% 66.4%, 60.8% 63.8%, 68.1% 59.6%, 75.1% 53.8%, 81.8% 46.2%, 86.6% 46.2%, 87.2% 47.4%, 84.3% 61.4%, 76.2% 73.2%, 63.9% 81.1%, 49.5% 83.9%, 35.1% 81.1%, 22.8% 73.2%, 14.7% 61.4%, 11.8% 47.4%)',
                      }}
                      className="relative z-20 w-full h-full object-fill pointer-events-none select-none"
                    />
                  </span>
                </motion.button>
              </div>

              {/* C-LEFT: PREVIOUS PAGE SPHERE (Remains docked directly below Kacuna when collapsed) */}
              <div
                ref={(el) => {
                  collapsedDockElRefs.current[3] = el;
                }}
                data-dock-prev-slot="true"
                data-dock-proximity-opacity={
                  isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[3].toFixed(2) : '1.00'
                }
                style={{
                  position: 'absolute',
                  left: `${talmudNavGeo.barInset}px`,
                  top: `${talmudNavGeo.pageTopExpanded}px`,
                  width: `${talmudNavGeo.socketD}px`,
                  height: `${talmudNavGeo.socketD}px`,
                  opacity: isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[3] : 1,
                  transform: `translate(${
                    isDockCollapsed && !isGlobalBottomSheetOpen ? talmudNavGeo.pageDxLeftCollapsed : 0
                  }px, ${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? talmudNavGeo.pageDyCollapsed + Math.round(navDragOffsetY * 0.4)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                }}
                className={`pointer-events-auto touch-none z-20 flex items-center justify-center ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : 'transition-opacity duration-200 ease-out'
                }`}
              >
                <div className="crystal-sphere-socket shrink-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    style={{ width: `${talmudNavGeo.pageD}px`, height: `${talmudNavGeo.pageD}px` }}
                    onClick={() => {
                      lastBottomNavClickRef.current = Date.now();
                      setHideBarsOnScroll(false);
                      if (activeRealm === 'talmud') {
                        handlePrevAmud(true);
                      } else if (activeRealm === 'tur') {
                        handlePrevTurSiman(true);
                      } else {
                        playBookPageTurnSound();
                        window.dispatchEvent(new CustomEvent('global-page-prev'));
                        window.dispatchEvent(
                          new CustomEvent('sacred-daf-step', { detail: { dir: 'prev' } })
                        );
                      }
                    }}
                    className="crystal-orb relative overflow-hidden rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none touch-none"
                    title={
                      activeRealm === 'torah'
                        ? 'წინა თავზე გადასვლა'
                        : activeRealm === 'tur'
                          ? 'წინა სიმანზე გადაფურცვლა'
                          : 'წინა დაფზე გადაფურცვლა'
                    }
                    aria-label={
                      activeRealm === 'torah'
                        ? 'წინა თავი'
                        : activeRealm === 'tur'
                          ? 'წინა სიმანი'
                          : 'წინა დაფი'
                    }
                  >
                    <AxialRotatingSphereCanvas accentColor="#B58932" idx={2} />
                    <AnimatedGlobeIconWrapper duration={5}>
                      <ArrowRight className="w-4 h-4 stroke-[2.25] shrink-0" />
                    </AnimatedGlobeIconWrapper>
                  </button>
                </div>
              </div>

              {/* C-RIGHT: NEXT PAGE SPHERE (Remains docked directly below თავში when collapsed) */}
              <div
                ref={(el) => {
                  collapsedDockElRefs.current[4] = el;
                }}
                data-dock-next-slot="true"
                data-dock-proximity-opacity={
                  isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[4].toFixed(2) : '1.00'
                }
                style={{
                  position: 'absolute',
                  right: `${talmudNavGeo.barInset}px`,
                  top: `${talmudNavGeo.pageTopExpanded}px`,
                  width: `${talmudNavGeo.socketD}px`,
                  height: `${talmudNavGeo.socketD}px`,
                  opacity: isCollapsedDockVisible ? lastCollapsedOpacitiesRef.current[4] : 1,
                  transform: `translate(${
                    isDockCollapsed && !isGlobalBottomSheetOpen ? talmudNavGeo.pageDxRightCollapsed : 0
                  }px, ${
                    isDockCollapsed && !isGlobalBottomSheetOpen
                      ? talmudNavGeo.pageDyCollapsed + Math.round(navDragOffsetY * 0.4)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                }}
                className={`pointer-events-auto touch-none z-20 flex items-center justify-center ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : 'transition-opacity duration-200 ease-out'
                }`}
              >
                <div className="crystal-sphere-socket shrink-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    style={{ width: `${talmudNavGeo.pageD}px`, height: `${talmudNavGeo.pageD}px` }}
                    onClick={() => {
                      lastBottomNavClickRef.current = Date.now();
                      setHideBarsOnScroll(false);
                      if (activeRealm === 'talmud') {
                        handleNextAmud(true);
                      } else if (activeRealm === 'tur') {
                        handleNextTurSiman(true);
                      } else {
                        playBookPageTurnSound();
                        window.dispatchEvent(new CustomEvent('global-page-next'));
                        window.dispatchEvent(
                          new CustomEvent('sacred-daf-step', { detail: { dir: 'next' } })
                        );
                      }
                    }}
                    className="crystal-orb relative overflow-hidden rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none touch-none"
                    title={
                      activeRealm === 'torah'
                        ? 'შემდეგ თავზე გადასვლა'
                        : activeRealm === 'tur'
                          ? 'შემდეგ სიმანზე გადაფურცვლა'
                          : 'შემდეგ დაფზე გადაფურცვლა'
                    }
                    aria-label={
                      activeRealm === 'torah'
                        ? 'შემდეგი თავი'
                        : activeRealm === 'tur'
                          ? 'შემდეგი სიმანი'
                          : 'შემდეგი დაფი'
                    }
                  >
                    <AxialRotatingSphereCanvas accentColor="#B58932" idx={3} />
                    <AnimatedGlobeIconWrapper duration={5}>
                      <ArrowLeft className="w-4 h-4 stroke-[2.25] shrink-0" />
                    </AnimatedGlobeIconWrapper>
                  </button>
                </div>
              </div>

              {/* MAIN INTERIOR NAVIGATION ROW: LEFT SPACER | HORIZONTAL GROOVE (მიშნა + TRACTATE/DAF + ALL GROOVE BUTTONS) | RIGHT SPACER */}
              <div
                aria-hidden={isDockCollapsed && !isGlobalBottomSheetOpen ? 'true' : undefined}
                data-crystal-bar="true"
                style={{
                  left: `${talmudNavGeo.barInset}px`,
                  right: `${talmudNavGeo.barInset}px`,
                  top: `${talmudNavGeo.rowTop}px`,
                  bottom: '6px',
                  transform: `translateY(${
                    isDockCollapsed && !isGlobalBottomSheetOpen ? talmudNavGeo.H + 34 : navDragOffsetY
                  }px)`,
                  opacity: isDockCollapsed && !isGlobalBottomSheetOpen ? 0 : 1,
                }}
                className={`absolute z-10 flex items-center justify-between gap-1.5 sm:gap-3 ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
                } ${
                  isDockCollapsed && !isGlobalBottomSheetOpen ? 'pointer-events-none' : 'pointer-events-auto'
                }`}
              >
                {/* LEFT SPACER PRESERVING GROOVE WIDTH FOR PREVIOUS PAGE SPHERE */}
                <div
                  aria-hidden="true"
                  style={{ width: `${talmudNavGeo.socketD}px`, height: `${talmudNavGeo.socketD}px` }}
                  className="shrink-0 pointer-events-none"
                />

                {/* SCROLLABLE RECESSED GROOVE: PRIMARY SYMMETRICAL PILLS + ALL PRESERVED DAF GROOVE CONTROLS */}
                <div
                  className={`flex-1 min-w-0 rounded-full p-[2.5px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.88)] overflow-hidden ${
                    isClassicPalette
                      ? 'bg-gradient-to-b from-[#030B1E]/95 to-[#0B224B]/74 border border-[#38BDF8]/30'
                      : 'bg-gradient-to-b from-[#0A0B0E]/94 to-[#1A1C24]/72 border border-[#C69E4B]/28'
                  }`}
                >
                  <div
                    data-talmud-groove-scroll="true"
                    onWheel={(e) => {
                      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                        e.currentTarget.scrollLeft += e.deltaY;
                      }
                    }}
                    className="w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap whitespace-nowrap touch-pan-x scroll-smooth rounded-full"
                  >
                    {/* LEFT PRIMARY CONTENT BUTTON: მიშნა (משנה) / მეფორშიმები (מפרשים) / სარჩევი */}
                    {activeRealm === 'talmud' ? (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => setIsMishnahMapOpen(true)}
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(40, 43, 52, 0.94) 0%, rgba(23, 25, 31, 0.97) 55%, rgba(13, 14, 18, 0.99) 100%)',
                          boxShadow:
                            'inset 0 1px 1.5px rgba(228,207,163, 0.28), inset 0 -3px 6px rgba(0, 0, 0, 0.68), 0 2px 8px rgba(0, 0, 0, 0.45)',
                        }}
                        className="w-[calc((100%-12px)/3)] shrink-0 h-[35px] sm:h-[40px] rounded-full border border-[#D4A44A]/85 px-1.5 sm:px-2.5 flex items-center justify-start gap-1 sm:gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C69E4B]"
                        title="მიმდინარე ტრაქტატის მიშნები"
                        aria-label="მიშნა"
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            background:
                              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.52) 0%, rgba(212,164,74,0.24) 32%, rgba(34,37,46,0.92) 76%, rgba(12,13,17,0.99) 100%)',
                            boxShadow:
                              '0 2px 6px rgba(0,0,0,0.55), inset 0 1px 2px rgba(228,207,163,0.55)',
                          }}
                          className="crystal-orb relative overflow-hidden w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] rounded-full shrink-0 flex items-center justify-center border border-[#D4A44A]/55"
                        >
                          <AxialRotatingSphereCanvas accentColor="#DFC27C" idx={4} />
                          <AnimatedGlobeIconWrapper duration={5.5}>
                            <ScrollText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DFC27C] shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </span>
                        <span className="flex-1 min-w-0 flex items-baseline justify-center gap-1 sm:gap-1.5 overflow-hidden">
                          <span className="text-[11px] sm:text-[13px] font-bold text-[#F4F1EA] leading-none whitespace-nowrap">
                            მიშნა
                          </span>
                          <span
                            className="font-serif text-[10px] sm:text-[11.5px] font-bold text-[#DFC27C] leading-none whitespace-nowrap"
                            dir="rtl"
                          >
                            משנה
                          </span>
                        </span>
                      </button>
                    ) : activeRealm === 'torah' ? (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => dispatchTorahCmd({ type: 'open-comments' })}
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(40, 43, 52, 0.94) 0%, rgba(23, 25, 31, 0.97) 55%, rgba(13, 14, 18, 0.99) 100%)',
                          boxShadow:
                            'inset 0 1px 1.5px rgba(228,207,163, 0.28), inset 0 -3px 6px rgba(0, 0, 0, 0.68), 0 2px 8px rgba(0, 0, 0, 0.45)',
                        }}
                        className="w-[calc((100%-12px)/3)] shrink-0 h-[35px] sm:h-[40px] rounded-full border border-[#D4A44A]/85 px-1.5 sm:px-2.5 flex items-center justify-start gap-1 sm:gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C69E4B]"
                        title="სეფარიას მეფორშიმები მიმდინარე მუხლზე"
                        aria-label="მეფორშიმები"
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            background:
                              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.52) 0%, rgba(212,164,74,0.24) 32%, rgba(34,37,46,0.92) 76%, rgba(12,13,17,0.99) 100%)',
                            boxShadow:
                              '0 2px 6px rgba(0,0,0,0.55), inset 0 1px 2px rgba(228,207,163,0.55)',
                          }}
                          className="crystal-orb relative overflow-hidden w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] rounded-full shrink-0 flex items-center justify-center border border-[#D4A44A]/55"
                        >
                          <AxialRotatingSphereCanvas accentColor="#DFC27C" idx={4} />
                          <AnimatedGlobeIconWrapper duration={5.5}>
                            <MessageSquareText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DFC27C] shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </span>
                        <span className="flex-1 min-w-0 flex items-baseline justify-center gap-1 overflow-hidden">
                          <span className="text-[10.5px] sm:text-[12.5px] font-bold text-[#F4F1EA] leading-none truncate">
                            მეფორშიმები
                          </span>
                          {torahDockState.linksCount > 0 ? (
                            <span className="text-[9.5px] sm:text-[10.5px] font-black text-[#DFC27C] tabular-nums leading-none shrink-0">
                              ({torahDockState.linksCount})
                            </span>
                          ) : (
                            <span
                              className="font-serif text-[10px] sm:text-[11px] font-bold text-[#DFC27C] leading-none whitespace-nowrap"
                              dir="rtl"
                            >
                              מפרשים
                            </span>
                          )}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => setIsGlobalBottomSheetOpen((v) => !v)}
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(40, 43, 52, 0.94) 0%, rgba(23, 25, 31, 0.97) 55%, rgba(13, 14, 18, 0.99) 100%)',
                          boxShadow:
                            'inset 0 1px 1.5px rgba(228,207,163, 0.28), inset 0 -3px 6px rgba(0, 0, 0, 0.68), 0 2px 8px rgba(0, 0, 0, 0.45)',
                        }}
                        className="w-[calc((100%-12px)/3)] shrink-0 h-[35px] sm:h-[40px] rounded-full border border-[#D4A44A]/85 px-1.5 sm:px-2.5 flex items-center justify-start gap-1 sm:gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C69E4B]"
                        title="ინსტრუმენტებისა და წიგნების პანელი"
                        aria-label="პანელი"
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            background:
                              'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.52) 0%, rgba(212,164,74,0.24) 32%, rgba(34,37,46,0.92) 76%, rgba(12,13,17,0.99) 100%)',
                            boxShadow:
                              '0 2px 6px rgba(0,0,0,0.55), inset 0 1px 2px rgba(228,207,163,0.55)',
                          }}
                          className="crystal-orb relative overflow-hidden w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] rounded-full shrink-0 flex items-center justify-center border border-[#D4A44A]/55"
                        >
                          <AxialRotatingSphereCanvas accentColor="#DFC27C" idx={4} />
                          <AnimatedGlobeIconWrapper duration={5.5}>
                            <ScrollText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DFC27C] shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </span>
                        <span className="flex-1 min-w-0 text-center text-[11px] sm:text-[13px] font-bold text-[#F4F1EA] leading-none truncate">
                          სარჩევი
                        </span>
                      </button>
                    )}

                    {/* CENTER PRIMARY CONTENT BUTTON: ALWAYS-VISIBLE GEORGIAN SEFARIA */}
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      data-testid="bottom-dock-sefaria-btn"
                      tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                      onClick={handleOpenFullSefariaButton}
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(46, 39, 26, 0.96) 0%, rgba(28, 25, 19, 0.98) 55%, rgba(16, 15, 12, 0.99) 100%)',
                        boxShadow:
                          'inset 0 1px 1.5px rgba(229,196,122, 0.34), inset 0 -3px 6px rgba(0, 0, 0, 0.68), 0 2px 8px rgba(0, 0, 0, 0.45)',
                      }}
                      className="w-[calc((100%-12px)/3)] shrink-0 h-[35px] sm:h-[40px] rounded-full border border-[#E5C47A]/80 px-1.5 sm:px-2.5 flex items-center justify-start gap-1 sm:gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E5C47A]"
                      title="სრული სეფარია (ქართული)"
                      aria-label="სეფარია"
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          background:
                            'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.52) 0%, rgba(212,164,74,0.32) 34%, rgba(34,37,46,0.92) 76%, rgba(12,13,17,0.99) 100%)',
                          boxShadow:
                            '0 2px 6px rgba(0,0,0,0.55), inset 0 1px 2px rgba(228,207,163,0.6)',
                        }}
                        className="crystal-orb relative overflow-hidden w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] rounded-full shrink-0 flex items-center justify-center border border-[#E5C47A]/65"
                      >
                        <AxialRotatingSphereCanvas accentColor="#E5C47A" idx={11} />
                        <AnimatedGlobeIconWrapper duration={5.2}>
                          <Library className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E5C47A] shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </span>
                      <span className="flex-1 min-w-0 text-center text-[10.5px] sm:text-[13px] font-bold text-[#F6EFE0] leading-none truncate">
                        სეფარია
                      </span>
                    </button>

                    {/* RIGHT PRIMARY CONTENT BUTTON: CURRENT TRACTATE + DAF / CHUMASH BOOK + CHAPTER / REALM */}
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                      onClick={() => {
                        if (activeRealm === 'talmud') {
                          setIsCascadingSelectorOpen(true);
                        } else {
                          setIsGlobalBottomSheetOpen((v) => !v);
                        }
                      }}
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(40, 43, 52, 0.94) 0%, rgba(23, 25, 31, 0.97) 55%, rgba(13, 14, 18, 0.99) 100%)',
                        boxShadow:
                          'inset 0 1px 1.5px rgba(228,207,163, 0.28), inset 0 -3px 6px rgba(0, 0, 0, 0.68), 0 2px 8px rgba(0, 0, 0, 0.45)',
                      }}
                      className="w-[calc((100%-12px)/3)] shrink-0 h-[35px] sm:h-[40px] rounded-full border border-[#D4A44A]/85 px-1.5 sm:px-2.5 flex items-center justify-start gap-1 sm:gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C69E4B]"
                      title={
                        activeRealm === 'torah'
                          ? 'ხუმაშის წიგნი, 54 ფარაშა, თავი და პარამეტრები'
                          : activeRealm === 'tur'
                            ? 'არბაა ტურიმის ტომისა და სიმანის არჩევა'
                            : activeRealm === 'talmud'
                              ? 'კასკადური სარჩევი • 4 სვეტიანი არჩევა (სედერი • ტრაქტატი • ფერეკი • მიშნა)'
                              : 'წიგნისა და თავის არჩევა'
                      }
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          background:
                            'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.52) 0%, rgba(212,164,74,0.24) 32%, rgba(34,37,46,0.92) 76%, rgba(12,13,17,0.99) 100%)',
                          boxShadow:
                            '0 2px 6px rgba(0,0,0,0.55), inset 0 1px 2px rgba(228,207,163,0.55)',
                        }}
                        className="crystal-orb relative overflow-hidden w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] rounded-full shrink-0 flex items-center justify-center border border-[#D4A44A]/55"
                      >
                        <AxialRotatingSphereCanvas accentColor="#DFC27C" idx={5} />
                        <AnimatedGlobeIconWrapper duration={5.8}>
                          <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#DFC27C] shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </span>
                      <span className="flex-1 min-w-0 flex items-baseline justify-center gap-1 overflow-hidden">
                        {activeRealm === 'torah' ? (
                          <>
                            <span className="text-[11px] sm:text-[13px] font-bold text-[#F4F1EA] leading-none truncate">
                              {torahDockState.bookShortKa} {torahDockState.chapter}
                            </span>
                            <span
                              dir="rtl"
                              className="hidden min-[390px]:inline font-serif text-[10px] sm:text-[11.5px] font-bold text-[#DFC27C] leading-none whitespace-nowrap"
                            >
                              {numberToHebrewGematria(torahDockState.chapter)}
                            </span>
                          </>
                        ) : (
                          <span className="text-center text-[11px] sm:text-[13px] font-bold text-[#F4F1EA] leading-none truncate">
                            {activeRealm === 'talmud'
                              ? `${currentTractate.nameKa.split(' (')[0]} ${selectedDafId}`
                              : activeRealm === 'tur'
                                ? `ტური • ${currentTurBook.subGroupHe} ${turSiman}`
                                : SACRED_REALMS.find((r) => r.id === activeRealm)?.titleKa || 'თალმუდი'}
                          </span>
                        )}
                      </span>
                    </button>

                    {/* ALL GROOVE CONTROL BUTTONS — CHUMASH-TAILORED WHEN IN TORAH REALM, TALMUD CONTROLS OTHERWISE */}
                    {activeRealm === 'torah' ? (
                      <div className="flex items-center gap-1.5 pr-1.5 shrink-0" data-torah-groove-controls="true">
                        <span aria-hidden="true" className="w-px h-5 bg-[#D4A44A]/28 mx-0.5 shrink-0" />

                        {/* 1. Mark Chumash Chapter Completed */}
                        {(() => {
                          const completionKey = `torah:${torahDockState.bookId}:${torahDockState.chapter}`;
                          const isDone = completedDapim.includes(completionKey);
                          return (
                            <button
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                              onClick={() => handleToggleDafComplete(completionKey)}
                              className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full border flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                                isDone
                                  ? 'ring-2 ring-emerald-400/80 text-emerald-200 font-bold'
                                  : 'text-[#F4F1EA]'
                              }`}
                              title={isDone ? 'თავი შესწავლილია ✓' : 'მონიშნე თავი შესწავლილად'}
                              aria-label="მონიშნე თავი შესწავლილად"
                            >
                              <AxialRotatingSphereCanvas accentColor={isDone ? '#34D399' : '#C69E4B'} idx={6} />
                              <AnimatedGlobeIconWrapper duration={5.2}>
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </button>
                          );
                        })()}

                        {/* 2. Pasuk (Verse) Stepper */}
                        <div className="flex items-center gap-0.5 rounded-full border border-[#D4A44A]/35 bg-[#15171E]/95 px-1 h-[34px] sm:h-[38px] shrink-0 shadow-xs">
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={() => dispatchTorahCmd({ type: 'step-verse', dir: 'prev' })}
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                            title="წინა მუხლი (פסוק)"
                            aria-label="წინა მუხლი"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={8} />
                            <AnimatedGlobeIconWrapper duration={5}>
                              <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                            </AnimatedGlobeIconWrapper>
                          </button>
                          <span className="px-1 text-[10.5px] font-black text-[#DFC27C] tabular-nums">
                            :{torahDockState.pasuk}
                          </span>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={() => dispatchTorahCmd({ type: 'step-verse', dir: 'next' })}
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                            title="შემდეგი მუხლი (פסוק)"
                            aria-label="შემდეგი მუხლი"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={9} />
                            <AnimatedGlobeIconWrapper duration={5}>
                              <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                            </AnimatedGlobeIconWrapper>
                          </button>
                        </div>

                        {/* 3. Parallel AI + Google Translation Drawer Toggle */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          aria-pressed={torahDockState.isTranslationSheetOpen}
                          onClick={() => dispatchTorahCmd({ type: 'toggle-translation-sheet' })}
                          className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                            torahDockState.isTranslationSheetOpen
                              ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                              : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                          }`}
                          title="მუხლის / კომენტარის პარალელური თარგმანი (AI + Google Translate)"
                          aria-label="თარგმანი"
                        >
                          <span
                            aria-hidden="true"
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={10} />
                            <AnimatedGlobeIconWrapper duration={5.6}>
                              <Languages className="w-3.5 h-3.5 shrink-0" />
                            </AnimatedGlobeIconWrapper>
                          </span>
                          <span className="text-[11px] font-bold whitespace-nowrap">თარგმანი</span>
                        </button>

                        {/* 4. Display Mode Cycle Pill */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => dispatchTorahCmd({ type: 'cycle-display-mode' })}
                          className="h-[34px] sm:h-[38px] px-2.5 rounded-full border bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#DFC27C] border-[#D4A44A]/45 flex items-center gap-1 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-extrabold whitespace-nowrap"
                          title="ჩვენების რეჟიმის შეცვლა (ხუმაში / ებრ+ქარ / ებრაული / ქართული / 2×+1×)"
                          aria-label="ჩვენების რეჟიმი"
                        >
                          <span>
                            {torahDockState.displayMode === 'chumash'
                              ? 'חומש'
                              : torahDockState.displayMode === 'bilingual'
                                ? 'ებრ+ქარ'
                                : torahDockState.displayMode === 'hebrew'
                                  ? 'עברית'
                                  : torahDockState.displayMode === 'georgian'
                                    ? 'ქართული'
                                    : '2×+1×'}
                          </span>
                        </button>

                        {/* 5. Parallel Translation Engine Cycle (AI+G / AI / Google) */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => dispatchTorahCmd({ type: 'cycle-translation-mode' })}
                          className="h-[34px] sm:h-[38px] px-2.5 rounded-full border bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/40 flex items-center gap-1 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-extrabold whitespace-nowrap"
                          title="თარგმნის ძრავა: AI + Google / AI / Google"
                          aria-label="თარგმნის ძრავა"
                        >
                          {torahDockState.translationMode === 'google' ? (
                            <Globe className="w-3.5 h-3.5 text-[#C69E4B] shrink-0" />
                          ) : torahDockState.translationMode === 'ai' ? (
                            <Bot className="w-3.5 h-3.5 text-[#DFC27C] shrink-0" />
                          ) : (
                            <Languages className="w-3.5 h-3.5 text-[#DFC27C] shrink-0" />
                          )}
                          <span>
                            {torahDockState.translationMode === 'both'
                              ? 'AI+G'
                              : torahDockState.translationMode === 'ai'
                                ? 'AI'
                                : 'Google'}
                          </span>
                        </button>

                        {/* 6. Onkelos Toggle */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          aria-pressed={torahDockState.showOnkelos}
                          onClick={() => dispatchTorahCmd({ type: 'toggle-onkelos' })}
                          className={`h-[34px] sm:h-[38px] px-2.5 rounded-full border cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-extrabold whitespace-nowrap ${
                            torahDockState.showOnkelos
                              ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C]'
                              : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                          }`}
                          title="თარგუმ ონკელოსი"
                          aria-label="ონკელოსი"
                        >
                          אונקלוס
                        </button>

                        {/* 7. Nikud Toggle */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          aria-pressed={torahDockState.showNikud}
                          onClick={() => dispatchTorahCmd({ type: 'toggle-nikud' })}
                          className={`h-[34px] sm:h-[38px] px-2.5 rounded-full border cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-extrabold whitespace-nowrap ${
                            torahDockState.showNikud
                              ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C]'
                              : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                          }`}
                          title="ნიკუდი (ხმოვნები)"
                          aria-label="ნიკუდი"
                        >
                          ניקוד
                        </button>

                        {/* 8. Taamim Toggle */}
                        {torahDockState.showNikud && (
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            aria-pressed={torahDockState.showTaamim}
                            onClick={() => dispatchTorahCmd({ type: 'toggle-taamim' })}
                            className={`h-[34px] sm:h-[38px] px-2.5 rounded-full border cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-extrabold whitespace-nowrap ${
                              torahDockState.showTaamim
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C]'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="ტაყამიმი (კანტილაცია)"
                            aria-label="ტაყამიმი"
                          >
                            טעמים
                          </button>
                        )}

                        {/* 9. Chumash Zoom Controls */}
                        <div className="flex items-center gap-0.5 rounded-full border border-[#D4A44A]/35 bg-[#15171E]/95 px-1 h-[34px] sm:h-[38px] shrink-0 shadow-xs">
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={handleStepZoomOut}
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                            title="შრიფტის დაპატარავება"
                            aria-label="დაპატარავება"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={11} />
                            <AnimatedGlobeIconWrapper duration={5.4}>
                              <ZoomOut className="w-3.5 h-3.5 stroke-[2.2]" />
                            </AnimatedGlobeIconWrapper>
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={handleResetZoomScale}
                            className="px-1.5 h-6 sm:h-7 rounded-full hover:bg-[#D4A44A]/20 text-[#DFC27C] flex items-center gap-1 justify-center cursor-pointer text-[11px] font-black font-mono tracking-tight transition-colors active:scale-95"
                            title="საწყის ზომაზე დაბრუნება (100%)"
                            aria-label="100% ზომა"
                          >
                            <span>{Math.round(dafFontSizeScale)}%</span>
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={handleStepZoomIn}
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                            title="შრიფტის გადიდება"
                            aria-label="გადიდება"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={12} />
                            <AnimatedGlobeIconWrapper duration={5.4}>
                              <ZoomIn className="w-3.5 h-3.5 stroke-[2.2]" />
                            </AnimatedGlobeIconWrapper>
                          </button>
                        </div>

                        {/* 10. Fullscreen Toggle */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={handleToggleDafFullscreen}
                          className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                            isDafMobileFullscreen ? 'ring-2 ring-[#DFC27C]/85' : ''
                          }`}
                          title={isDafMobileFullscreen ? 'მთლიანი ეკრანიდან გამოსვლა' : 'მთლიან ეკრანზე გაშლა'}
                          aria-label="მთლიან ეკრანზე გაშლა"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={13} />
                          <AnimatedGlobeIconWrapper duration={5.6}>
                            {isDafMobileFullscreen ? (
                              <Minimize2 className="w-4 h-4 stroke-[2.25] shrink-0" />
                            ) : (
                              <Maximize2 className="w-4 h-4 stroke-[2.25] shrink-0" />
                            )}
                          </AnimatedGlobeIconWrapper>
                        </button>

                        {/* 11. Translate Whole Chapter */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          disabled={torahDockState.isTranslatingChapter}
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => dispatchTorahCmd({ type: 'translate-chapter' })}
                          className="h-[34px] sm:h-[38px] px-2.5 rounded-full border bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#DFC27C] border-[#D4A44A]/40 flex items-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 text-[11px] font-bold whitespace-nowrap"
                          title="მთელი თავის თარგმნა (AI + Google)"
                          aria-label="მთელი თავის თარგმნა"
                        >
                          {torahDockState.isTranslatingChapter ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Languages className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>მთელი თავი</span>
                        </button>

                        {/* 12. Voice & AI & Torah Search */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={handleToggleRealtimeVoiceSearch}
                          className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                            isRealtimeVoiceActive ? 'ring-2 ring-rose-400/90 animate-pulse' : ''
                          }`}
                          title="ხმოვანი ნავიგაცია"
                          aria-label="ხმოვანი ნავიგაცია"
                        >
                          <AxialRotatingSphereCanvas accentColor={isRealtimeVoiceActive ? '#FB7185' : '#C69E4B'} idx={16} />
                          <AnimatedGlobeIconWrapper duration={5}>
                            <Mic className="w-4 h-4 shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </button>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => setVoiceAiModalState({ isOpen: true, initialTab: 'ai' })}
                          className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                          title="AI ანალიზი"
                          aria-label="AI ანალიზი"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={17} />
                          <AnimatedGlobeIconWrapper duration={5.5}>
                            <Sparkles className="w-4 h-4 shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </button>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => dispatchTorahCmd({ type: 'open-search' })}
                          className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                          title="ძიება თორაში (Sefaria)"
                          aria-label="ძიება თორაში"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={18} />
                          <AnimatedGlobeIconWrapper duration={5.7}>
                            <Search className="w-4 h-4 shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </button>

                        {/* 13. Expandable Bottom Sheet Trigger */}
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          aria-expanded={isGlobalBottomSheetOpen}
                          onClick={() => setIsGlobalBottomSheetOpen((v) => !v)}
                          className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                            isGlobalBottomSheetOpen
                              ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C]'
                              : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#DFC27C] border-[#D4A44A]/45'
                          }`}
                          title="სრული პანელი — წიგნი, 54 ფარაშა და წმინდა წიგნები"
                          aria-label="სრული პანელი"
                        >
                          <span
                            aria-hidden="true"
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={23} />
                            <AnimatedGlobeIconWrapper duration={5.5}>
                              <Layers className="w-3.5 h-3.5 shrink-0" />
                            </AnimatedGlobeIconWrapper>
                          </span>
                          <span className="text-[11px] font-bold whitespace-nowrap">მეტი</span>
                        </button>
                      </div>
                    ) : (
                    <div className="flex items-center gap-1.5 pr-1.5 shrink-0">
                      {/* 3rd from left: Expand Daf to Full Screen */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        data-testid="dock-fullscreen-toggle"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={handleToggleDafFullscreen}
                        className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                          isDafMobileFullscreen ? 'ring-2 ring-[#DFC27C]/85' : ''
                        }`}
                        title={
                          isDafMobileFullscreen
                            ? 'მთლიანი ეკრანიდან გამოსვლა'
                            : 'დაფის გაშლა მთლიან ეკრანზე (Fullscreen)'
                        }
                        aria-label="მთლიან ეკრანზე გაშლა"
                      >
                        <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={13} />
                        <AnimatedGlobeIconWrapper duration={5.6}>
                          {isDafMobileFullscreen ? (
                            <Minimize2 className="w-4 h-4 stroke-[2.25] shrink-0" />
                          ) : (
                            <Maximize2 className="w-4 h-4 stroke-[2.25] shrink-0" />
                          )}
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {/* 4th from left: Perush Chavruta (חברותא) Drawer Toggle */}
                      {activeRealm === 'talmud' && (
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          data-testid="vilna-chavruta-drawer-toggle"
                          data-dock-chavruta-toggle="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          aria-pressed={isChavrutaDrawerOpen}
                          onClick={() => window.dispatchEvent(new CustomEvent('talmud-toggle-chavruta-drawer'))}
                          className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                            isChavrutaDrawerOpen
                              ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                              : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                          }`}
                          title="פירוש חברותא — კომენტარის პანელი"
                          aria-label="פירוש חברותא"
                        >
                          <span
                            aria-hidden="true"
                            className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={24} />
                            <AnimatedGlobeIconWrapper duration={5.3}>
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            </AnimatedGlobeIconWrapper>
                          </span>
                          <span dir="rtl" lang="he" className="font-serif text-[12px] font-bold whitespace-nowrap">
                            חברותא
                          </span>
                        </button>
                      )}

                      <span aria-hidden="true" className="w-px h-5 bg-[#D4A44A]/28 mx-0.5 shrink-0" />

                      {/* Toggle Daf / Siman Completed */}
                      {(() => {
                        const completionKey =
                          activeRealm === 'tur'
                            ? `${currentTurBook.id}:${turSiman}`
                            : `${currentTractate.id}:${selectedDafId}`;
                        const isDone = completedDapim.includes(completionKey);
                        return (
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={() => handleToggleDafComplete(completionKey)}
                            className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full border flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              isDone
                                ? 'ring-2 ring-emerald-400/80 text-emerald-200 font-bold'
                                : 'text-[#F4F1EA]'
                            }`}
                            title={
                              isDone
                                ? activeRealm === 'tur'
                                  ? 'სიმანი შესწავლილია ✓'
                                  : 'დაფი შესწავლილია ✓'
                                : activeRealm === 'tur'
                                  ? 'მონიშნე სიმანი შესწავლილად (Completed)'
                                  : 'მონიშნე დაფი შესწავლილად (Completed)'
                            }
                            aria-label="მონიშნე შესწავლილად"
                          >
                            <AxialRotatingSphereCanvas accentColor={isDone ? '#34D399' : '#C69E4B'} idx={6} />
                            <AnimatedGlobeIconWrapper duration={5.2}>
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            </AnimatedGlobeIconWrapper>
                          </button>
                        );
                      })()}

                      {/* Bookmark / Jump to Stopped Line */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => {
                          window.dispatchEvent(
                            new CustomEvent('global-talmud-bookmark-step', {
                              detail: { dir: 'jump' },
                            })
                          );
                        }}
                        className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                        title="სანიშნე — ბოლოს შეჩერებულ სტრიქონზე გადასვლა (Bookmark Jump)"
                        aria-label="სანიშნე"
                      >
                        <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={7} />
                        <AnimatedGlobeIconWrapper duration={5.6}>
                          <Bookmark className="w-4 h-4 shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {/* Stopped Line Stepper */}
                      <div className="flex items-center gap-0.5 rounded-full border border-[#D4A44A]/35 bg-[#15171E]/95 px-1 h-[34px] sm:h-[38px] shrink-0 shadow-xs">
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent('global-talmud-bookmark-step', {
                                detail: { dir: 'prev' },
                              })
                            );
                          }}
                          className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                          title="წინა სტრიქონზე გადასვლა"
                          aria-label="წინა სტრიქონი"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={8} />
                          <AnimatedGlobeIconWrapper duration={5}>
                            <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                          </AnimatedGlobeIconWrapper>
                        </button>
                        <div className="w-[1px] h-3.5 bg-[#D4A44A]/28" />
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent('global-talmud-bookmark-step', {
                                detail: { dir: 'next' },
                              })
                            );
                          }}
                          className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                          title="შემდეგ სტრიქონზე გადასვლა"
                          aria-label="შემდეგი სტრიქონი"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={9} />
                          <AnimatedGlobeIconWrapper duration={5}>
                            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                          </AnimatedGlobeIconWrapper>
                        </button>
                      </div>

                      {/* Line Translation Mode Toggle */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('talmud-toggle-line-translate'));
                        }}
                        className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                        title="სტრიქონის ავტო-თარგმანი / ახსნა (ქართულად)"
                        aria-label="ხაზის თარგმანი"
                      >
                        <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={10} />
                        <AnimatedGlobeIconWrapper duration={5.8}>
                          <Languages className="w-4 h-4 shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {/* Interactive Zoom Controls */}
                      <div className="flex items-center gap-0.5 rounded-full border border-[#D4A44A]/35 bg-[#15171E]/95 px-1 h-[34px] sm:h-[38px] shrink-0 shadow-xs">
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={handleStepZoomOut}
                          className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                          title="ზუმის დაპატარავება (-15%)"
                          aria-label="დაპატარავება"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={11} />
                          <AnimatedGlobeIconWrapper duration={5.4}>
                            <ZoomOut className="w-3.5 h-3.5 stroke-[2.2]" />
                          </AnimatedGlobeIconWrapper>
                        </button>
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={handleResetZoomScale}
                          className="px-1.5 h-6 sm:h-7 rounded-full hover:bg-[#D4A44A]/20 text-[#DFC27C] flex items-center gap-1 justify-center cursor-pointer text-[11px] font-black font-mono tracking-tight transition-colors group active:scale-95"
                          title="საწყის ზომაზე დაბრუნება (100%)"
                          aria-label="100% ზომა"
                        >
                          <span>{Math.round(liveTalmudZoomScale * 100)}%</span>
                          {Math.round(liveTalmudZoomScale * 100) !== 100 && (
                            <AnimatedGlobeIconWrapper duration={4.5}>
                              <RotateCcw className="w-2.5 h-2.5 opacity-80 text-[#C69E4B]" />
                            </AnimatedGlobeIconWrapper>
                          )}
                        </button>
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                          onClick={handleStepZoomIn}
                          className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                          title="ზუმის გადიდება (+15%)"
                          aria-label="გადიდება"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={12} />
                          <AnimatedGlobeIconWrapper duration={5.4}>
                            <ZoomIn className="w-3.5 h-3.5 stroke-[2.2]" />
                          </AnimatedGlobeIconWrapper>
                        </button>
                      </div>

                      {/* Active-Field Collapse / Expand */}
                      {globalFocusedPane && (
                        <>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('global-daf-pane-action', {
                                  detail: { paneId: globalFocusedPane.paneId, action: 'minimize' },
                                })
                              )
                            }
                            className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 active:scale-95 ${
                              globalFocusedPane.isMinimized ? 'ring-2 ring-[#DFC27C]/85' : ''
                            }`}
                            title={
                              globalFocusedPane.isMinimized
                                ? `${globalFocusedPane.titleKa} — ჩაკეცილი ველის აღდგენა`
                                : `${globalFocusedPane.titleKa} — ამ ველის ჩაკეცვა (Minimize)`
                            }
                            aria-label="ველის ჩაკეცვა"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={14} />
                            <AnimatedGlobeIconWrapper duration={5.2}>
                              <Minus className="w-4 h-4 stroke-[2.5]" />
                            </AnimatedGlobeIconWrapper>
                            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#C69E4B] z-20" />
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('global-daf-pane-action', {
                                  detail: { paneId: globalFocusedPane.paneId, action: 'maximize' },
                                })
                              )
                            }
                            className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                            title={`${globalFocusedPane.titleKa} — ამ ველის გაშლა (Expand)`}
                            aria-label="ველის გაშლა"
                          >
                            <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={15} />
                            <AnimatedGlobeIconWrapper duration={5.2}>
                              <Square className="w-3.5 h-3.5 stroke-[2.2]" />
                            </AnimatedGlobeIconWrapper>
                            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#C69E4B] z-20" />
                          </button>
                        </>
                      )}

                      {/* Fast Voice Search */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={handleToggleRealtimeVoiceSearch}
                        className={`crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                          isRealtimeVoiceActive ? 'ring-2 ring-rose-400/90 animate-pulse' : ''
                        }`}
                        title={
                          isRealtimeVoiceActive
                            ? 'ქართული ხმოვანი ჩაწერის შეჩერება (Ctrl+Shift+S)'
                            : 'ქართული ხმოვანი ძიება დაფზე (Ctrl+Shift+S)'
                        }
                        aria-label="ქართული ხმოვანი ძიება"
                      >
                        <AxialRotatingSphereCanvas accentColor={isRealtimeVoiceActive ? '#FB7185' : '#C69E4B'} idx={16} />
                        <AnimatedGlobeIconWrapper duration={5}>
                          <Mic className="w-4 h-4 shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {/* AI Analysis */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => setVoiceAiModalState({ isOpen: true, initialTab: 'ai' })}
                        className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                        title="AI ანალიზი და ჭკვიანი ძიება"
                        aria-label="AI ანალიზი"
                      >
                        <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={17} />
                        <AnimatedGlobeIconWrapper duration={5.5}>
                          <Sparkles className="w-4 h-4 shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {/* Shas Search */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        onClick={() => window.dispatchEvent(new CustomEvent('talmud-open-shas-search'))}
                        className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-xs active:scale-95"
                        title="მთელ შასში ძიება — მიშნა, გემარა, რაში, თოსაფოთი (Ctrl+Shift+F)"
                        aria-label="მთელ შასში ძიება"
                      >
                        <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={18} />
                        <AnimatedGlobeIconWrapper duration={5.7}>
                          <Search className="w-4 h-4 shrink-0" />
                        </AnimatedGlobeIconWrapper>
                      </button>

                      {activeRealm === 'talmud' && (
                        <>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            aria-pressed={isAudioSyncOpen}
                            onClick={() => window.dispatchEvent(new CustomEvent('talmud-toggle-audio-sync'))}
                            className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              isAudioSyncOpen
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="აუდიო სინქი — აუდიო გაკვეთილის სინქრონიზაცია დაფის ტექსტთან"
                            aria-label="აუდიო სინქი"
                          >
                            <span
                              aria-hidden="true"
                              className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                            >
                              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={19} />
                              <AnimatedGlobeIconWrapper duration={5.4}>
                                <Headphones className="w-3.5 h-3.5 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </span>
                            <span className="text-[11px] font-bold whitespace-nowrap">აუდიო სინქი</span>
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            aria-pressed={isGazeHudOpen}
                            onClick={() => window.dispatchEvent(new CustomEvent('talmud-toggle-gaze-hud'))}
                            className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              isGazeHudOpen
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="თვალით ნავიგაცია — თვალის მოძრაობით ინტერაქცია"
                            aria-label="თვალით ნავიგაცია"
                          >
                            <span
                              aria-hidden="true"
                              className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                            >
                              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={20} />
                              <AnimatedGlobeIconWrapper duration={5.6}>
                                <Eye className="w-3.5 h-3.5 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </span>
                            <span className="text-[11px] font-bold whitespace-nowrap">თვალით ნავიგაცია</span>
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            role="switch"
                            aria-checked={Boolean(settings.enableDhInteractionDimming)}
                            onClick={() => handleToggleSettingFlag('enableDhInteractionDimming')}
                            className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              settings.enableDhInteractionDimming
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="რაშისა და თოსაფოთის დიბურ ჰამათხილის ინტერაქცია"
                            aria-label="დიბურ ჰამათხილის ინტერაქცია"
                          >
                            <span
                              aria-hidden="true"
                              className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                            >
                              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={21} />
                              <AnimatedGlobeIconWrapper duration={5.8}>
                                <Eye className="w-3.5 h-3.5 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </span>
                            <span className="text-[11px] font-bold whitespace-nowrap">დიბურ ჰამათხილი</span>
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            role="switch"
                            aria-checked={Boolean(settings.enableInPlaceCommentaryPopup)}
                            onClick={() => handleToggleSettingFlag('enableInPlaceCommentaryPopup')}
                            className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              settings.enableInPlaceCommentaryPopup
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="კომენტარის ადგილზე ფანჯარა (გადასვლის გარეშე რაში/თოსაფოთი/ნიშნულები)"
                            aria-label="ადგილზე ფანჯარა"
                          >
                            <span
                              aria-hidden="true"
                              className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                            >
                              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={22} />
                              <AnimatedGlobeIconWrapper duration={6}>
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </span>
                            <span className="text-[11px] font-bold whitespace-nowrap">ადგილზე ფანჯარა</span>
                          </button>

                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            data-testid="dock-hover-tooltips-toggle"
                            tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                            role="switch"
                            aria-checked={Boolean(settings.enableHoverTooltips)}
                            onClick={() => handleToggleSettingFlag('enableHoverTooltips')}
                            className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                              settings.enableHoverTooltips
                                ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C] ring-1 ring-[#DFC27C]/60'
                                : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#F4F1EA] border-[#D4A44A]/35'
                            }`}
                            title="მაუსის მინიშნებები (რაში, თოსაფოთი და ყველა ნიშნული)"
                            aria-label="მაუსის მინიშნებები"
                          >
                            <span
                              aria-hidden="true"
                              className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                            >
                              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={23} />
                              <AnimatedGlobeIconWrapper duration={6.2}>
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              </AnimatedGlobeIconWrapper>
                            </span>
                            <span className="text-[11px] font-bold whitespace-nowrap">მინიშნებები</span>
                          </button>
                        </>
                      )}

                      {/* Expandable Bottom Drawer / Realms Trigger */}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        tabIndex={isDockCollapsed && !isGlobalBottomSheetOpen ? -1 : 0}
                        aria-expanded={isGlobalBottomSheetOpen}
                        onClick={() => setIsGlobalBottomSheetOpen((v) => !v)}
                        className={`h-[34px] sm:h-[38px] pl-1 pr-2.5 rounded-full border flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0 shadow-xs active:scale-95 ${
                          isGlobalBottomSheetOpen
                            ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] font-black border-[#DFC27C]'
                            : 'bg-[#1C1E25]/92 hover:bg-[#2A2D36] text-[#DFC27C] border-[#D4A44A]/45'
                        }`}
                        title="სრული პანელი — ძიება, სეფარია და წმინდა წიგნები"
                        aria-label="სრული პანელი"
                      >
                        <span
                          aria-hidden="true"
                          className="crystal-orb relative overflow-hidden w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full inline-flex items-center justify-center shrink-0"
                        >
                          <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={23} />
                          <AnimatedGlobeIconWrapper duration={5.5}>
                            <Layers className="w-3.5 h-3.5 shrink-0" />
                          </AnimatedGlobeIconWrapper>
                        </span>
                        <span className="text-[11px] font-bold whitespace-nowrap">მეტი</span>
                      </button>
                    </div>
                    )}
                  </div>
                </div>

                {/* RIGHT SPACER PRESERVING GROOVE WIDTH FOR NEXT PAGE SPHERE */}
                <div
                  aria-hidden="true"
                  style={{ width: `${talmudNavGeo.socketD}px`, height: `${talmudNavGeo.socketD}px` }}
                  className="shrink-0 pointer-events-none"
                />
              </div>
            </div>
          </motion.nav>
        </>
      )}

      {/* FLOATING 3D CRYSTAL-TROUGH COPY / EXPLAIN WINDOW (Viewport-clamped with dynamic above/below flip) */}
      <AnimatePresence>
        {selectedTarget &&
          wordExplainStage === 'marked' &&
          !hasPdfSelectionCapsule &&
          (() => {
            const floatW = Math.min(324, Math.max(240, floatingViewportSize.w - 24));
            const floatH = 92;
            const pos = clampFloatingWindowToViewport({
              anchorRect: selectedTarget.rect,
              windowWidth: floatW,
              windowHeight: floatH,
              viewportW: floatingViewportSize.w,
              viewportH: floatingViewportSize.h,
            });
            return (
              <motion.div
                key="floating-copy-explain-crystal"
                data-floating-copy-explain="true"
                initial={{
                  opacity: 0,
                  scale: 0.94,
                  y: pos.placement === 'above' ? 8 : -8,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.95,
                  y: pos.placement === 'above' ? 6 : -6,
                }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  left: `${pos.left}px`,
                  top: `${pos.top}px`,
                  width: `${floatW}px`,
                  zIndex: 318,
                  maxWidth: 'calc(100vw - 24px)',
                }}
                className="pointer-events-auto crystal-selection-capsule px-2.5 pt-2 pb-2 select-none"
                onClick={(e) => e.stopPropagation()}
              >
                <span
                  aria-hidden="true"
                  data-placement={pos.placement}
                  style={{
                    left: `${pos.arrowLeft}px`,
                    ...(pos.placement === 'above' ? { bottom: '-6px' } : { top: '-6px' }),
                  }}
                  className="crystal-selection-caret"
                />

                <div className="px-1.5 pb-1.5 flex items-center justify-between gap-2 min-w-0">
                  <div
                    className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
                    dir="rtl"
                  >
                    <span className="crystal-selection-meta-he text-[14px] font-bold text-amber-800 dark:text-amber-200">
                      {selectedTarget.word}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10.5px] font-extrabold opacity-75 whitespace-nowrap">
                    {selectedTarget.sentence.source === 'rashi'
                      ? 'რაში'
                      : selectedTarget.sentence.source === 'tosafot'
                        ? 'თოსაფოთი'
                        : selectedTarget.sentence.source === 'mishnah'
                          ? 'მიშნა'
                          : 'მონიშნული'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="crystal-selection-trough flex-1 min-w-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      data-raw-btn="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        const text = (selectedTarget.word || '').trim();
                        if (text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                          navigator.clipboard.writeText(text).catch(() => {});
                        }
                        setCopiedFloatingSelection(true);
                        window.setTimeout(() => setCopiedFloatingSelection(false), 1600);
                      }}
                      className="crystal-selection-action-pill flex-1 justify-center cursor-pointer"
                      title="მონიშნული ტექსტის კოპირება"
                    >
                      <span
                        className="crystal-selection-orb-badge"
                        data-tone={copiedFloatingSelection ? 'emerald' : 'amber'}
                      >
                        {copiedFloatingSelection ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                        )}
                      </span>
                      <span>{copiedFloatingSelection ? 'დაკოპირდა' : 'კოპირება'}</span>
                    </button>

                    <button
                      type="button"
                      data-raw-btn="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setWordExplainStage('note');
                      }}
                      className="crystal-selection-action-pill flex-1 justify-center cursor-pointer"
                      title="სიტყვისა და კონტექსტის ახსნა"
                    >
                      <span className="crystal-selection-orb-badge" data-tone="sky">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      </span>
                      <span>ახსნა</span>
                    </button>

                    {activeRealm === 'talmud' && (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-floating-open-sefaria="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          const snippet =
                            selectedTarget.sentence.hebrewText || selectedTarget.word || '';
                          const bib = parseBiblicalCitation(selectedTarget.word || '');
                          const src = selectedTarget.sentence.source;
                          setSelectedTarget(null);
                          setWordExplainStage('none');
                          setDafSefariaDrawerRequest(
                            bib
                              ? {
                                  ref: bib.verse
                                    ? `${bib.book} ${bib.chapter}:${bib.verse}`
                                    : `${bib.book} ${bib.chapter}`,
                                  titleHe: `${bib.bookHe} ${bib.chapter}${bib.verse ? `:${bib.verse}` : ''}`,
                                  sourceKindLabelKa: 'ფასუკი · სეფარია',
                                  contextSnippetHe: bib.quote || selectedTarget.word,
                                  commentaryFilter: 'Commentary',
                                }
                              : {
                                  ref: buildTalmudSefariaRef(currentTractate.id, selectedDafId),
                                  sourceKindLabelKa:
                                    src === 'rashi'
                                      ? 'რაში · სეფარია'
                                      : src === 'tosafot'
                                        ? 'თოსაფოთი · სეფარია'
                                        : src === 'mishnah'
                                          ? 'მიშნა · სეფარია'
                                          : 'გემარის მონაკვეთი · სეფარია',
                                  contextSnippetHe: snippet,
                                  commentaryFilter:
                                    src === 'rashi' || src === 'tosafot' ? 'Commentary' : 'all',
                                }
                          );
                        }}
                        className="crystal-selection-action-pill flex-1 justify-center cursor-pointer"
                        title="გახსნა სეფარიას პანელში"
                      >
                        <span className="crystal-selection-orb-badge" data-tone="emerald">
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        </span>
                        <span>სეფარია</span>
                      </button>
                    )}
                  </div>

                  <div className="crystal-selection-close-socket">
                    <button
                      type="button"
                      data-raw-btn="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTarget(null);
                        setWordExplainStage('none');
                      }}
                      title="დახურვა"
                      className="crystal-selection-close-btn cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })()}
      </AnimatePresence>

      {/* WORD & SENTENCE INTERACTIVE POPOVER (Stage 2: Compact Note Window -> Stage 3: Deep Explanation Screen) */}
      <AnimatePresence>
        {selectedTarget && (wordExplainStage === 'note' || wordExplainStage === 'deep') && (
          <WordSentencePopover
            key={`word-sentence-popover-${wordExplainStage}`}
            target={selectedTarget}
            analysis={analysisResult}
            loading={analysisLoading}
            activeMode={activeMode}
            onSelectMode={handleSelectMode}
            onSelectWord={(word, sentence, rect) =>
              handleSelectWordOrSentence(word, sentence, rect, activeMode)
            }
            onClose={() => {
              setSelectedTarget(null);
              setWordExplainStage('none');
            }}
            onAddNote={handleAddNote}
            allCommentaries={dafData.allCommentaries}
            isDark={isDark}
            uiLang={uiLang}
            stage={wordExplainStage === 'note' ? 'note' : 'deep'}
            onOpenDeepStudy={(mode) => {
              if (mode) handleSelectMode(mode);
              setWordExplainStage('deep');
            }}
            onBackToNote={() => setWordExplainStage('note')}
          />
        )}
      </AnimatePresence>

      <DafSefariaSlideUpDrawer
        variant="sheet"
        request={isSefariaRightSplitActive ? null : dafSefariaDrawerRequest}
        isDark={isDark}
        isChavrutaOpen={isAiChavrutaOpen}
        onClose={() => {
          sefariaFollowActiveTextRef.current = false;
          setDafSefariaDrawerRequest(null);
        }}
        onOpenFullSefaria={(targetRef) => openFullSefariaFromDaf(targetRef)}
        onJumpToVilnaDaf={(jump) => {
          handleNavigateFromVoiceOrAi(jump.tractateId, jump.dafId, 'daf-section-gemara', jump.citeHe);
        }}
      />

      <StudyCenterMobileSheet
        isOpen={isStudyCenterSheetOpen}
        onClose={() => setIsStudyCenterSheetOpen(false)}
        dafData={dafData}
        tractateNameHe={currentTractate.nameHe}
        tractateNameKa={currentTractate.nameKa}
        isDark={isDark}
        uiLang={uiLang}
        notes={notes}
        onAddDafNote={handleAddDafNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onHighlightSentence={(id) => {
          setHighlightedSentenceId(null);
          setTimeout(() => {
            setHighlightedSentenceId(id);
            if (!id || !id.startsWith('chav-')) {
              const anchorEl = document.getElementById('talmud-daf-folio-anchor');
              if (anchorEl) {
                anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }
          }, 25);
        }}
        completedDapim={completedDapim}
        onToggleDafComplete={handleToggleDafComplete}
        onNavigateToDaf={(trId, dId) => {
          handleRecordCitationReturnPoint({
            fromSectionId: 'daf-section-study-center',
            fromElementId: 'daf-section-study-center',
            fromWindowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
            sourceLabelKa: `${currentTractate.nameKa} ${selectedDafId} • სასწავლო`,
            targetLabelKa: `${trId} ${dId}`,
          });
          handleNavigateFromVoiceOrAi(trId, dId);
        }}
      />

      {/* SETTINGS MODAL (Font Size + Recently Viewed + 7 Languages + 4 Themes + Nikud) */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        dafFontSizeScale={dafFontSizeScale}
        onChangeDafFontSizeScale={handleChangeDafFontSizeScale}
        showAboveDaf={showAboveDaf}
        onToggleAboveDaf={(val) => setShowAboveDaf(val)}
        showBelowDaf={showBelowDaf}
        onToggleBelowDaf={(val) => setShowBelowDaf(val)}
        theme={theme}
        onToggleTheme={cycleNextTheme}
        onSelectTheme={(nextTheme) => setTheme(nextTheme)}
        isDark={isDark}
        recentlyViewedDapim={recentlyViewedDapim}
        onSelectRecentDaf={(tractateId, dafId) => {
          handleNavigateFromVoiceOrAi(tractateId, dafId);
        }}
      />

      {/* EXPORT PROJECT & DOWNLOADS MODAL */}
      <ExportProjectModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        isDark={isDark}
      />

      {/* VOICE & AI NAVIGATION MODAL */}
      <VoiceAndAiNavModal
        isOpen={voiceAiModalState.isOpen}
        initialTab={voiceAiModalState.initialTab}
        onClose={() => setVoiceAiModalState((prev) => ({ ...prev, isOpen: false }))}
        onNavigateToDaf={handleNavigateFromVoiceOrAi}
        onNavigateFromShas={handleNavigateFromShasSearch}
        onNavigateToRealm={(realmId, bookId, chapter, highlightQuery) => {
          setSearchHighlightQuery(highlightQuery ? highlightQuery.trim() : '');
          handleNavigateRealmOrTalmud(realmId as SacredRealmId, bookId, chapter);
        }}
        onPrevAmud={() => handlePrevAmud(true)}
        onNextAmud={() => handleNextAmud(true)}
        currentDafData={dafData}
        isDark={isDark}
      />

      {/* FULL OFFLINE TRACTATE PACK DOWNLOADER & WORKBOX CACHE MODAL */}
      <AnimatePresence>
        {isOfflineLibraryModalOpen && (
          <motion.div
            key="offline-library-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: 'easeInOut' }}
            onClick={() => setIsOfflineLibraryModalOpen(false)}
            className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          >
            <motion.div
              key="offline-library-modal-content"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl border-2 p-4 sm:p-6 shadow-2xl ${
                isDark
                  ? 'bg-[#1D140E] border-[#C49A6C]/55 text-[#FAF5EB]'
                  : 'bg-[#EDE0C8] border-[#6B4226] text-[#21150B]'
              }`}
            >
              <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-[#8C6239]/35">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#6B4226] text-[#FAF5EB] border border-[#C49A6C]/60">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold font-serif-ka">
                      სრული ოფლაინ ბიბლიოთეკა • Full Offline Tractate Pack Downloader
                    </h3>
                    <p className="text-[11px] opacity-80">
                      Workbox Service Worker + IndexedDB • წაიკითხეთ ნანახი და ჩამოტვირთული დაფები ინტერნეტის გარეშე
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOfflineLibraryModalOpen(false)}
                  className="p-2 rounded-xl border border-[#C49A6C]/40 hover:bg-[#6B4226]/30 transition-colors cursor-pointer"
                  title="დახურვა"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <OfflineLibraryPanel
                currentDafData={dafData}
                isDark={isDark}
                onNavigateToDaf={(tractateId, dafId) => {
                  handleNavigateFromVoiceOrAi(tractateId, dafId);
                  setIsOfflineLibraryModalOpen(false);
                }}
                onCloseModal={() => setIsOfflineLibraryModalOpen(false)}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <MishnahMapModal
        open={isMishnahMapOpen}
        onClose={() => setIsMishnahMapOpen(false)}
        onOpenGuide={() => { setIsMishnahMapOpen(false); setIsMishnahGuideOpen(true); }}
        data={mishnahChapter}
        tractateNameKa={currentTractate.nameKa}
        dafId={selectedDafId}
        mishnahPct={mishnahPct}
      />
      <MishnahGuideModal
        open={isMishnahGuideOpen}
        onClose={() => setIsMishnahGuideOpen(false)}
        data={mishnahChapter}
        tractateNameKa={currentTractate.nameKa}
        tractateNameHe={currentTractate.nameHe}
        dafId={selectedDafId}
      />

      {/* 4-COLUMN CASCADING MISHNAH & TALMUD SELECTOR MODAL (EXACT SPEC MATCH) */}
      <CascadingTalmudMishnahSelectorModal
        isOpen={isCascadingSelectorOpen}
        onClose={() => setIsCascadingSelectorOpen(false)}
        initialSederId={currentTractate?.sederId || 'moed'}
        initialTractateId={dafData?.tractateId || selectedTractateId}
        initialDafId={dafData?.dafId || selectedDafId}
        initialChapter={1}
        initialMishnah={1}
        isDark={isDark}
        theme={theme}
        recentlyViewedDapim={recentlyViewedDapim}
        onClearHistory={() => {
          setRecentlyViewedDapim([]);
          localStorage.removeItem('talmud_recently_viewed_v1');
        }}
        onSelectDaf={(trId, dafId) => {
          if (activeRealm !== 'talmud') setActiveRealm('talmud');
          setSelectedTractateId(trId);
          setSelectedDafId(dafId);
        }}
        onSelectMishnah={(trId, chapter, mishnah) => {
          if (activeRealm !== 'talmud') setActiveRealm('talmud');
          setSelectedTractateId(trId);
          const tr = TRACTATES.find((t) => t.id === trId);
          const totalCh = tr?.chapters || 5;
          const lastD = tr?.lastDaf || 64;
          const targetDafNum = Math.min(
            lastD,
            Math.max(2, Math.round((chapter / totalCh) * (lastD - 2) + 2))
          );
          setSelectedDafId(`${targetDafNum}a`);
          setHighlightedSentenceId(`${trId}-init-m1`);
        }}
      />

      {/* CRYSTAL MOUSE JOYSTICK & SMART LINE/SCREEN CONTROLLER */}
      <CrystalMouseJoystick
        isDark={isDark}
        onPrevDaf={() => {
          if (activeRealm === 'talmud') {
            handlePrevAmud(true);
          } else {
            window.dispatchEvent(new CustomEvent('global-page-prev'));
          }
        }}
        onNextDaf={() => {
          if (activeRealm === 'talmud') {
            handleNextAmud(true);
          } else {
            window.dispatchEvent(new CustomEvent('global-page-next'));
          }
        }}
        onAdjustFontScale={(delta) =>
          setDafFontSizeScale((prev) => Math.max(70, Math.min(160, prev + delta)))
        }
        externalOpen={isJoystickOpen}
        onToggleExternalOpen={() => setIsJoystickOpen((v) => !v)}
      />

      {/* SUBTLE CELEBRATORY CONFETTI ANIMATION WHEN A DAF IS MARKED COMPLETED */}
      <DafCompletionConfetti />
      {/* Load the isolated genie chunk only after the user opens the assistant. */}
      {isGenieMounted ? (
        <React.Suspense fallback={null}>
          <SmartKacunaGeniePrototype
            openOnMount={genieOpenOnMount}
            compactOnMount={genieCompactOnMount}
            orbsMode={isGlobeOpen}
          />
        </React.Suspense>
      ) : null}

      {/* FULL SHAS-WIDE TEXT SEARCH MODAL (MISHNAH · GEMARA · RASHI · TOSAFOT) */}
      <ShasSearchModal
        currentDafData={dafData}
        isDark={isDark}
        onJumpToResult={handleNavigateFromShasSearch}
      />

      {/* RETURN TO SAVED SEARCH POSITION */}
      <SearchReturnPill isDark={isDark} />
    </div>
  );
}

export default App;
