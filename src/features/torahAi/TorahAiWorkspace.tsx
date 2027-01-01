import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Crown,
  Globe,
  GraduationCap,
  History,
  Home,
  LogIn,
  LogOut,
  MessageSquare,
  MessageSquareText,
  Mic,
  MicOff,
  Moon,
  Plus,
  Scale,
  ScrollText,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Sun,
  Trash2,
  TreePine,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import torahScrollHeroImg from '../../assets/images/torah_scroll_hero_1798407568228.jpg';
import torahOpenBookEmblemImg from '../../assets/images/torah_open_book_emblem_1798407567144.jpg';
import {
  KACUNA_ANALYSIS_ERROR_EVENT,
  KACUNA_ANALYSIS_RESULT_EVENT,
  KACUNA_ANALYSIS_START_EVENT,
  KACUNA_ASK_EVENT,
  KACUNA_ENSURE_OPEN_EVENT,
  mapKacunaAnalysisToTorahMessage,
  type KacunaAnalysisBroadcastPayload,
} from '../../talmud/utils/kacunaBridge';
import { supabase } from '@/integrations/supabase/client';
import { hasBrowserSupabaseConfig } from './supabaseAuthSafe';
import { DAILY_HALACHA_TOPICS, TEACHER_STARTER_PROMPTS, type DailyHalachaTopic } from './dailyHalachotCatalog';
import { formatTorahMessageForCopy } from './formatTorahCopy';
import { buildTorahLearningProfile } from './learningProfile';
import {
  askTorahStream,
  bookmarkTorahQuestion,
  deleteChavrutaDiscussion,
  deleteTorahBookmarkedQuestion,
  deleteTorahReference,
  deleteTorahSession,
  fetchTorahSessionMessages,
  fetchTorahSessions,
  importGuestTorahSession,
  recordTorahStudyEvent,
  revealTeacherAnswer,
  saveTorahLessonProgress,
  saveTorahReference,
} from './torahAiClient';
import { getTorahAiStrings, isTorahRtlLang } from './torahAiI18n';
import {
  TORAH_STUDY_LEVELS,
  TORAH_STUDY_MODES,
  TORAH_TOPIC_SCOPES,
  type TorahAiLang,
  type TorahAiMessageRecord,
  type TorahAiSessionSummary,
  type TorahBookmarkedQuestionRecord,
  type TorahChavrutaSavedDiscussionRecord,
  type TorahLessonProgressRecord,
  type TorahProviderPreference,
  type TorahRecommendedLesson,
  type TorahSavedReferenceRecord,
  type TorahStudyEventRecord,
  type TorahStudyLevel,
  type TorahStudyMode,
  type TorahTopicScope,
  type VerifiedTorahCitation,
} from './torahAiTypes';
import { TorahAccountPanel } from './TorahAccountPanel';
import { TorahAdminPanel } from './TorahAdminPanel';
import { TorahAuthModal } from './TorahAuthModal';
import { TorahKnowledgeNav } from './TorahKnowledgeNav';
import { TorahOpinionCards } from './TorahOpinionCards';
import { TorahProgressDashboard } from './TorahProgressDashboard';
import { TorahSourceCard } from './TorahSourceCard';
import { TorahStructuredStudyPanel } from './TorahStructuredStudyPanel';
import { TorahTeacherPanel } from './TorahTeacherPanel';
import { TwoHalachotCards, TwoHalachotLessonHeader } from './TwoHalachotPanel';
import {
  SMOOTH_SHEET_DRAG_TRANSITION,
  SMOOTH_SHEET_SETTLE_TRANSITION,
  SheetResizeHandle,
  useResizableSheet,
} from '../../talmud/components/useResizableSheet';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { SefariaInAppLink } from '../../components/SefariaInAppLink';
import {
  localizeEmbeddedRefsDisplay,
  localizeRefDisplay,
} from '../../talmud/utils/sefariaGeorgianCatalog';
import { useTorahVoice } from './useTorahVoice';

export interface TorahAiWorkspaceProps {
  initialLang?: string;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onOpenDashboard?: () => void;
  onOpenChavruta?: () => void;
  onOpenLocalTalmud?: (tractateId: string, dafId: string) => void;
  onOpenAiSettings?: () => void;
  onClose?: () => void;
}

function normalizeInitialLang(raw?: string): TorahAiLang {
  if (raw === 'he') return 'he';
  if (raw === 'en') return 'en';
  return 'ka';
}

const SHORT_MONTHS: Record<TorahAiLang, readonly string[]> = {
  ka: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
  he: ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

function formatShortDate(iso: string, lang: TorahAiLang): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const months = SHORT_MONTHS[lang] ?? SHORT_MONTHS.ka;
    const month = months[dt.getMonth()] ?? '';
    const day = dt.getDate();
    return lang === 'he' ? `${day} ב${month}` : `${day} ${month}`;
  } catch {
    return '';
  }
}

const StarOfDavidDivider: React.FC = () => (
  <div className="flex w-full max-w-md items-center justify-center gap-3 mx-auto" aria-hidden="true">
    <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#C69E4B]/55 to-[#E5C47A]/80" />
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0 text-[#E5C47A]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <polygon points="12,2.5 20.2,17 3.8,17" />
      <polygon points="12,21.5 3.8,7 20.2,7" />
    </svg>
    <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#C69E4B]/55 to-[#E5C47A]/80" />
  </div>
);

function renderModeIcon(mode: TorahStudyMode) {
  switch (mode) {
    case 'qa':
      return <MessageSquareText className="h-3.5 w-3.5 shrink-0" />;
    case 'deep_study':
      return <BookOpen className="h-3.5 w-3.5 shrink-0" />;
    case 'daily_halachot':
      return <CalendarDays className="h-3.5 w-3.5 shrink-0" />;
    case 'structured_study':
      return <GraduationCap className="h-3.5 w-3.5 shrink-0" />;
    case 'compare_opinions':
      return <Star className="h-3.5 w-3.5 shrink-0" />;
    case 'teacher':
      return <Sparkles className="h-3.5 w-3.5 shrink-0" />;
  }
}

function renderStarterIcon(index: number) {
  switch (index % 4) {
    case 0:
      return <BookOpen className="h-4 w-4 text-[#E5C47A]" />;
    case 1:
      return <Scale className="h-4 w-4 text-[#E5C47A]" />;
    case 2:
      return <ScrollText className="h-4 w-4 text-[#E5C47A]" />;
    default:
      return <TreePine className="h-4 w-4 text-[#E5C47A]" />;
  }
}

export const TorahAiWorkspace: React.FC<TorahAiWorkspaceProps> = ({
  initialLang,
  isDark = true,
  onToggleTheme,
  onOpenDashboard,
  onOpenChavruta,
  onOpenLocalTalmud,
  onOpenAiSettings,
  onClose,
}) => {
  const [lang, setLang] = useState<TorahAiLang>(() => normalizeInitialLang(initialLang));
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [localTheme, setLocalTheme] = useState<'dark' | 'light'>(isDark ? 'dark' : 'light');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);
  const effectiveTheme = onToggleTheme ? (isDark ? 'dark' : 'light') : localTheme;
  const isLight = effectiveTheme === 'light';
  const [scope, setScope] = useState<TorahTopicScope>('all');
  const [mode, setMode] = useState<TorahStudyMode>('qa');
  const [studyLevel, setStudyLevel] = useState<TorahStudyLevel>('intermediate');
  const [activeLessonKey, setActiveLessonKey] = useState<string>(
    DAILY_HALACHA_TOPICS[0]?.lessonKey ?? 'shabbat-reheating',
  );
  const [providerPref, setProviderPref] = useState<TorahProviderPreference>('auto');

  const [messages, setMessages] = useState<TorahAiMessageRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [sessions, setSessions] = useState<TorahAiSessionSummary[]>([]);
  const [savedRefs, setSavedRefs] = useState<TorahSavedReferenceRecord[]>([]);
  const [lessonProgress, setLessonProgress] = useState<TorahLessonProgressRecord[]>([]);
  const [bookmarkedQuestions, setBookmarkedQuestions] = useState<TorahBookmarkedQuestionRecord[]>([]);
  const [studyEvents, setStudyEvents] = useState<TorahStudyEventRecord[]>([]);
  const [chavrutaDiscussions, setChavrutaDiscussions] = useState<TorahChavrutaSavedDiscussionRecord[]>([]);
  const [activeView, setActiveView] = useState<'chat' | 'library' | 'profile' | 'account' | 'admin'>('chat');

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [retrievalStatus, setRetrievalStatus] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<{ code: string; message: string } | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);

  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [bookmarkedMsgIds, setBookmarkedMsgIds] = useState<Record<string, boolean>>({});
  const [revealedTeacherMsgIds, setRevealedTeacherMsgIds] = useState<Record<string, boolean>>({});
  const [activeCitationMsgId, setActiveCitationMsgId] = useState<string | null>(null);
  const [kacunaModeEnabled, setKacunaModeEnabled] = useState(false);
  const kacunaPendingMsgIdRef = useRef<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'history' | 'sources' | 'saved' | 'bookmarks' | 'progress'>('history');
  const [sourcesDrawerOpen, setSourcesDrawerOpen] = useState(false);
  const mobileSidebarSheet = useResizableSheet({
    snapPoints: [0.35, 0.6, 0.96],
    defaultRatio: 0.6,
    closeThreshold: 0.18,
    minRatio: 0.18,
    maxRatio: 0.96,
    onClose: () => {
      setSidebarOpen(false);
      setSourcesDrawerOpen(false);
    },
    resetKey: sidebarOpen || sourcesDrawerOpen ? 'open' : 'closed',
    enabled: sidebarOpen || sourcesDrawerOpen,
  });

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [guestImportDismissed, setGuestImportDismissed] = useState(false);
  const [isImportingGuest, setIsImportingGuest] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true,
  );

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  // Continuous (free-height) pull-up / pull-down controller for the unified Torah AI top panel.
  const topPanelInnerRef = useRef<HTMLDivElement | null>(null);
  const [topPanelNaturalHeight, setTopPanelNaturalHeight] = useState<number>(0);
  const [topPanelRatio, setTopPanelRatio] = useState<number>(1);
  const [isTopPanelDragging, setIsTopPanelDragging] = useState<boolean>(false);
  const topPanelDragRef = useRef<{
    pointerId: number;
    startY: number;
    startRatio: number;
    baseHeight: number;
    moved: boolean;
    lastRatio: number;
  } | null>(null);

  useEffect(() => {
    const el = topPanelInnerRef.current;
    if (!el || typeof window === 'undefined') return;
    const measure = () => {
      const h = el.scrollHeight || el.getBoundingClientRect().height || 0;
      if (h > 0) {
        setTopPanelNaturalHeight((prev) => (Math.abs(prev - h) > 1 ? h : prev));
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [lang, activeView, mode]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
    };
  }, []);

  const handleTopPanelPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      if (langMenuOpen) setLangMenuOpen(false);
      const measured =
        topPanelInnerRef.current?.scrollHeight ||
        topPanelInnerRef.current?.getBoundingClientRect().height ||
        topPanelNaturalHeight ||
        220;
      if (measured > 0) setTopPanelNaturalHeight(measured);
      topPanelDragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startRatio: topPanelRatio,
        baseHeight: Math.max(80, measured),
        moved: false,
        lastRatio: topPanelRatio,
      };
      setIsTopPanelDragging(true);
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = 'none';
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture environments (e.g. jsdom)
      }
    },
    [langMenuOpen, topPanelNaturalHeight, topPanelRatio],
  );

  const handleTopPanelPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = topPanelDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const deltaY = e.clientY - drag.startY;
    if (Math.abs(deltaY) > 4) {
      drag.moved = true;
    }
    const rawRatio = drag.startRatio + deltaY / drag.baseHeight;
    const clamped = Math.max(0, Math.min(1, rawRatio));
    drag.lastRatio = clamped;
    setTopPanelRatio(clamped);
  }, []);

  const finishTopPanelDrag = useCallback((e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = topPanelDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    topPanelDragRef.current = null;
    setIsTopPanelDragging(false);
    if (typeof document !== 'undefined') {
      document.body.style.userSelect = '';
    }
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    if (cancelled) {
      setTopPanelRatio(drag.startRatio);
      return;
    }
    if (!drag.moved) {
      setTopPanelRatio((prev) => (prev >= 0.5 ? 0 : 1));
      return;
    }
    // Free-height release: keep the exact position stopped at (only tidy 4% edges).
    const finalRatio =
      drag.lastRatio <= 0.04 ? 0 : drag.lastRatio >= 0.96 ? 1 : Number(drag.lastRatio.toFixed(3));
    setTopPanelRatio(finalRatio);
  }, []);

  const handleTopPanelKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setTopPanelRatio((prev) => Math.max(0, Number((prev - 0.15).toFixed(2))));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setTopPanelRatio((prev) => Math.min(1, Number((prev + 0.15).toFixed(2))));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setTopPanelRatio((prev) => (prev >= 0.5 ? 0 : 1));
    }
  }, []);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [langMenuOpen]);

  const s = useMemo(() => getTorahAiStrings(lang), [lang]);
  const isRtl = isTorahRtlLang(lang);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const voice = useTorahVoice(
    lang,
    { sttUnsupported: s.voiceUnsupported, ttsUnsupported: s.voiceTtsUnsupported },
    showToast,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const refreshAuthedData = useCallback(async (token: string) => {
    try {
      const data = await fetchTorahSessions(token);
      setSessions(data.sessions);
      setSavedRefs(data.savedReferences);
      setLessonProgress(data.progress);
      setBookmarkedQuestions(data.bookmarkedQuestions);
      setStudyEvents(data.studyEvents);
      setChavrutaDiscussions(data.chavrutaDiscussions);
    } catch {
      // Non-fatal; keep current view
    }
  }, []);

  useEffect(() => {
    if (!hasBrowserSupabaseConfig()) {
      return () => {
        abortRef.current?.abort();
      };
    }
    let active = true;
    const init = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        const sess = data?.session;
        setAccessToken(sess?.access_token ?? null);
        setUserEmail(sess?.user?.email ?? null);
        if (sess?.access_token) {
          void refreshAuthedData(sess.access_token);
        }
      } catch {
        // Supabase optional in guest / test environments
      }
    };
    void init();

    let sub: { unsubscribe: () => void } | null = null;
    try {
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!active) return;
        const token = nextSession?.access_token ?? null;
        setAccessToken(token);
        setUserEmail(nextSession?.user?.email ?? null);
        if (token) {
          void refreshAuthedData(token);
        } else {
          setSessions([]);
          setSavedRefs([]);
          setLessonProgress([]);
          setBookmarkedQuestions([]);
          setStudyEvents([]);
          setChavrutaDiscussions([]);
        }
      });
      sub = data.subscription;
    } catch {
      // Ignore if auth listener unavailable in isolated tests
    }

    return () => {
      active = false;
      sub?.unsubscribe();
      abortRef.current?.abort();
    };
  }, [refreshAuthedData]);

  useEffect(() => {
    if (typeof threadEndRef.current?.scrollIntoView === 'function') {
      threadEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isStreaming]);

  const savedRefSet = useMemo(
    () => new Set(savedRefs.map((r) => r.canonicalRef.toLowerCase())),
    [savedRefs],
  );

  const progressMap = useMemo(
    () => new Map(lessonProgress.map((p) => [p.lessonKey, p])),
    [lessonProgress],
  );

  const activeDailyTopic = useMemo(
    () =>
      DAILY_HALACHA_TOPICS.find((t) => t.lessonKey === activeLessonKey) ||
      DAILY_HALACHA_TOPICS[0]!,
    [activeLessonKey],
  );

  const learningProfile = useMemo(
    () =>
      buildTorahLearningProfile({
        progress: lessonProgress,
        events: studyEvents,
        sessions,
        lang,
      }),
    [lessonProgress, studyEvents, sessions, lang],
  );

  const latestStructuredMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m?.role === 'assistant' && (m.structuredLesson || m.teacherEvaluation)) {
        return m;
      }
    }
    return null;
  }, [messages]);

  const activeCitations = useMemo(() => {
    if (activeCitationMsgId) {
      const target = messages.find((m) => m.id === activeCitationMsgId);
      if (target?.citations?.length) return target.citations;
    }
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.citations?.length) return messages[i]!.citations;
    }
    return [] as VerifiedTorahCitation[];
  }, [messages, activeCitationMsgId]);

  const handleStopStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (kacunaPendingMsgIdRef.current && typeof window !== 'undefined') {
      kacunaPendingMsgIdRef.current = null;
      window.dispatchEvent(new CustomEvent('talmud-kacuna-stop-audio'));
    }
    setIsStreaming(false);
    setRetrievalStatus(null);
  }, []);

  const handleToggleKacunaMode = useCallback(() => {
    setKacunaModeEnabled((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        if (next) {
          voice.stopSpeaking();
          window.dispatchEvent(
            new CustomEvent(KACUNA_ENSURE_OPEN_EVENT, { detail: { compact: true } }),
          );
        } else {
          kacunaPendingMsgIdRef.current = null;
          setIsStreaming(false);
          setRetrievalStatus(null);
          window.dispatchEvent(new CustomEvent('talmud-kacuna-hide'));
        }
      }
      return next;
    });
  }, [voice]);

  useEffect(() => {
    if (!kacunaModeEnabled || typeof window === 'undefined') return;

    const handleKacunaStart = (event: Event) => {
      const detail = (event as CustomEvent<{ question?: string; origin?: string }>).detail;
      const question = String(detail?.question || '').trim();
      if (!question || detail?.origin === 'chavruta') return;
      const userMsgId = `kacuna-u-${Date.now()}`;
      const assistantMsgId = `kacuna-a-${Date.now() + 1}`;
      kacunaPendingMsgIdRef.current = assistantMsgId;
      setIsStreaming(true);
      setRetrievalStatus(
        lang === 'he'
          ? 'חכם קצונה מכין תשובה...'
          : lang === 'en'
            ? 'Smart Kacuna is preparing an answer...'
            : 'ჭკვიანი კაცუნა ამზადებს პასუხს...',
      );
      setActiveView('chat');
      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          sessionId: activeSessionId,
          role: 'user',
          content: question,
          citations: [],
          followUps: [],
          createdAt: new Date().toISOString(),
        },
        {
          id: assistantMsgId,
          sessionId: activeSessionId,
          role: 'assistant',
          content: '',
          citations: [],
          followUps: [],
          provider: 'ჭკვიანი კაცუნა',
          createdAt: new Date().toISOString(),
          isStreaming: true,
        },
      ]);
    };

    const handleKacunaResult = (event: Event) => {
      const payload = (event as CustomEvent<KacunaAnalysisBroadcastPayload>).detail;
      if (!payload || payload.origin === 'chavruta') return;
      const targetId = kacunaPendingMsgIdRef.current || `kacuna-a-${Date.now()}`;
      kacunaPendingMsgIdRef.current = null;
      const mapped = mapKacunaAnalysisToTorahMessage(payload, targetId, activeSessionId);
      setIsStreaming(false);
      setRetrievalStatus(null);
      setActiveCitationMsgId(mapped.id);
      setActiveView('chat');
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === targetId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = mapped;
          return next;
        }
        return [
          ...prev,
          {
            id: `kacuna-u-${Date.now() - 1}`,
            sessionId: activeSessionId,
            role: 'user',
            content: payload.question,
            citations: [],
            followUps: [],
            createdAt: new Date().toISOString(),
          },
          mapped,
        ];
      });
    };

    const handleKacunaError = (event: Event) => {
      const detail = (event as CustomEvent<{ question?: string; messageKa?: string }>).detail;
      const targetId = kacunaPendingMsgIdRef.current;
      kacunaPendingMsgIdRef.current = null;
      setIsStreaming(false);
      setRetrievalStatus(null);
      if (targetId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetId
              ? {
                  ...m,
                  content:
                    detail?.messageKa ||
                    'ჭკვიანი კაცუნას პასუხის მიღება ვერ მოხერხდა. სცადეთ კიდევ ერთხელ.',
                  isStreaming: false,
                }
              : m,
          ),
        );
      }
    };

    window.addEventListener(KACUNA_ANALYSIS_START_EVENT, handleKacunaStart);
    window.addEventListener(KACUNA_ANALYSIS_RESULT_EVENT, handleKacunaResult);
    window.addEventListener(KACUNA_ANALYSIS_ERROR_EVENT, handleKacunaError);
    return () => {
      window.removeEventListener(KACUNA_ANALYSIS_START_EVENT, handleKacunaStart);
      window.removeEventListener(KACUNA_ANALYSIS_RESULT_EVENT, handleKacunaResult);
      window.removeEventListener(KACUNA_ANALYSIS_ERROR_EVENT, handleKacunaError);
    };
  }, [kacunaModeEnabled, activeSessionId, lang]);

  const handleNewSession = useCallback(() => {
    handleStopStream();
    voice.stopSpeaking();
    setMessages([]);
    setActiveSessionId(undefined);
    setActiveCitationMsgId(null);
    setRevealedTeacherMsgIds({});
    setStreamError(null);
    setLastFailedQuestion(null);
    setGuestImportDismissed(false);
    setSidebarOpen(false);
  }, [handleStopStream, voice]);

  const handleSubmitQuestion = useCallback(
    async (
      questionOverride?: string,
      opts?: { modeOverride?: TorahStudyMode; lessonKeyOverride?: string; lessonTopicOverride?: string },
    ) => {
      const trimmed = (questionOverride ?? input).trim();
      if (!trimmed || isStreaming || inFlightRef.current) return;
      if (kacunaModeEnabled && typeof window !== 'undefined') {
        const userMsgId = `kacuna-u-${Date.now()}`;
        const assistantMsgId = `kacuna-a-${Date.now() + 1}`;
        kacunaPendingMsgIdRef.current = assistantMsgId;
        setInput('');
        setStreamError(null);
        setLastFailedQuestion(null);
        setIsStreaming(true);
        setRetrievalStatus(
          lang === 'he'
            ? 'חכם קצונה מכין תשובה...'
            : lang === 'en'
              ? 'Smart Kacuna is preparing an answer...'
              : 'ჭკვიანი კაცუნა ამზადებს პასუხს...',
        );
        setActiveView('chat');
        setMessages((prev) => [
          ...prev,
          {
            id: userMsgId,
            sessionId: activeSessionId,
            role: 'user',
            content: trimmed,
            citations: [],
            followUps: [],
            createdAt: new Date().toISOString(),
          },
          {
            id: assistantMsgId,
            sessionId: activeSessionId,
            role: 'assistant',
            content: '',
            citations: [],
            followUps: [],
            provider: 'ჭკვიანი კაცუნა',
            createdAt: new Date().toISOString(),
            isStreaming: true,
          },
        ]);
        window.dispatchEvent(
          new CustomEvent(KACUNA_ENSURE_OPEN_EVENT, { detail: { compact: true } }),
        );
        window.dispatchEvent(
          new CustomEvent(KACUNA_ASK_EVENT, {
            detail: { question: trimmed, origin: 'torah-ai', playInstantAck: false },
          }),
        );
        return;
      }
      inFlightRef.current = true;
      const effectiveMode = opts?.modeOverride ?? mode;
      const effectiveLessonKey = opts?.lessonKeyOverride ?? activeDailyTopic.lessonKey;
      const effectiveLessonTopic = opts?.lessonTopicOverride ?? activeDailyTopic.labels[lang];

      setInput('');
      setStreamError(null);
      setLastFailedQuestion(null);
      setRetrievalStatus(s.retrievingSources);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now() + 1}`;
      const historyPayload = messages
        .filter((m) => !m.isStreaming && m.content.trim().length > 0)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          sessionId: activeSessionId,
          role: 'user',
          content: trimmed,
          citations: [],
          followUps: [],
          createdAt: new Date().toISOString(),
        },
        {
          id: assistantMsgId,
          sessionId: activeSessionId,
          role: 'assistant',
          content: '',
          citations: [],
          followUps: [],
          createdAt: new Date().toISOString(),
          isStreaming: true,
        },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      let hadError = false;
      let receivedSources = false;
      try {
        await askTorahStream({
          question: trimmed,
          lang,
          scope,
          provider: providerPref,
          history: historyPayload,
          mode: effectiveMode,
          studyLevel,
          lessonTopic:
            effectiveMode === 'daily_halachot' ||
            effectiveMode === 'structured_study' ||
            effectiveMode === 'deep_study' ||
            effectiveMode === 'compare_opinions'
              ? effectiveLessonTopic
              : undefined,
          sessionId: activeSessionId,
          accessToken,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'retrieval') {
              const statusText = s.sourcesRetrieved(
                event.pgvectorCount,
                event.sefariaCount,
                event.offlineReferenceCount ?? 0,
              );
              setRetrievalStatus(statusText);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        retrievalNotice: statusText,
                      }
                    : m,
                ),
              );
            } else if (event.type === 'delta') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: `${m.content}${event.text}` }
                    : m,
                ),
              );
            } else if (event.type === 'sources') {
              receivedSources = true;
              const p = event.payload;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        id: event.savedMessageId || m.id,
                        content: p.answer,
                        verificationStatus: p.verificationStatus,
                        uncertaintyNote: p.uncertaintyNote,
                        clarificationQuestion: p.clarificationQuestion,
                        citations: p.citations,
                        opinions: p.opinions,
                        rulingBreakdown: p.rulingBreakdown,
                        conflicts: p.conflicts,
                        layerSummary: p.layerSummary,
                        teacherEvaluation: p.teacherEvaluation,
                        dailyHalachot: p.dailyHalachot,
                        deepStudyLayers: p.deepStudyLayers,
                        structuredLesson: p.structuredLesson,
                        practicalOutcome: p.practicalOutcome,
                        unresolvedReason: p.unresolvedReason,
                        caseClassification: p.caseClassification,
                        claimValidations: p.claimValidations,
                        missingFacts: p.missingFacts,
                        pendingVerifications: p.pendingVerifications,
                        mode: p.mode ?? effectiveMode,
                        studyLevel: p.studyLevel ?? studyLevel,
                        lessonKey:
                          effectiveMode === 'daily_halachot' || effectiveMode === 'structured_study'
                            ? effectiveLessonKey
                            : undefined,
                        lessonTopic:
                          effectiveMode === 'daily_halachot' || effectiveMode === 'structured_study'
                            ? effectiveLessonTopic
                            : undefined,
                        followUps: p.followUps,
                        provider: p.provider,
                        model: p.model,
                        isStreaming: false,
                      }
                    : m,
                ),
              );
              setActiveCitationMsgId(event.savedMessageId || assistantMsgId);
              if (p.citations && p.citations.length > 0) {
                setSidebarTab('sources');
              }
              if (event.savedSessionId) {
                setActiveSessionId(event.savedSessionId);
                if (accessToken) void refreshAuthedData(accessToken);
              }
              setRetrievalStatus(null);
            } else if (event.type === 'error') {
              hadError = true;
              setStreamError({ code: event.code, message: event.message });
              setLastFailedQuestion(trimmed);
              setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
              setRetrievalStatus(null);
            } else if (event.type === 'done') {
              setRetrievalStatus(null);
            }
          },
        });
        if (!receivedSources && !hadError && !controller.signal.aborted) {
          setStreamError({
            code: 'stream_incomplete',
            message: 'The response stream ended before source verification completed. Please retry.',
          });
          setLastFailedQuestion(trimmed);
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError' && !hadError) {
          setStreamError({
            code: 'network_error',
            message: err instanceof Error ? err.message : 'Network error.',
          });
          setLastFailedQuestion(trimmed);
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        }
      } finally {
        inFlightRef.current = false;
        abortRef.current = null;
        setIsStreaming(false);
        setRetrievalStatus(null);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId && m.isStreaming ? { ...m, isStreaming: false } : m)),
        );
      }
    },
    [
      input,
      isStreaming,
      s,
      messages,
      activeSessionId,
      lang,
      scope,
      mode,
      studyLevel,
      activeDailyTopic,
      providerPref,
      accessToken,
      refreshAuthedData,
      kacunaModeEnabled,
    ],
  );

  const handleLoadSession = useCallback(
    async (sessionId: string) => {
      if (!accessToken) {
        setAuthModalOpen(true);
        return;
      }
      try {
        const res = await fetchTorahSessionMessages(accessToken, sessionId);
        setActiveSessionId(res.session.id);
        setLang(normalizeInitialLang(res.session.language));
        setScope(res.session.topicScope);
        if (res.session.mode) setMode(res.session.mode);
        if (res.session.studyLevel) setStudyLevel(res.session.studyLevel);
        setMessages(res.messages);
        setActiveCitationMsgId(null);
        setStreamError(null);
        setGuestImportDismissed(true);
        setSidebarOpen(false);
      } catch {
        showToast('Failed to load session.');
      }
    },
    [accessToken, showToast],
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      if (!accessToken) return;
      try {
        await deleteTorahSession(accessToken, sessionId);
        setSessions((prev) => prev.filter((item) => item.id !== sessionId));
        if (activeSessionId === sessionId) {
          handleNewSession();
        }
      } catch {
        showToast('Failed to delete session.');
      }
    },
    [accessToken, activeSessionId, handleNewSession, showToast],
  );

  const handleSaveCitation = useCallback(
    async (citation: VerifiedTorahCitation) => {
      if (!accessToken) {
        showToast(s.signInRequiredToSave);
        setAuthModalOpen(true);
        return;
      }
      const existing = savedRefs.find(
        (r) => r.canonicalRef.toLowerCase() === citation.canonicalRef.toLowerCase(),
      );
      try {
        if (existing) {
          await deleteTorahReference(accessToken, existing.id);
          setSavedRefs((prev) => prev.filter((r) => r.id !== existing.id));
        } else {
          const saved = await saveTorahReference(accessToken, {
            sessionId: activeSessionId ?? null,
            canonicalRef: citation.canonicalRef,
            label: citation.heRef || citation.canonicalRef,
            heText: citation.heText ?? null,
            excerpt: citation.excerpt ?? null,
            quoteType: citation.quoteType,
            rulingKind: citation.rulingKind,
            sourceUrl: citation.sourceUrl,
          });
          setSavedRefs((prev) => [
            saved,
            ...prev.filter((r) => r.canonicalRef.toLowerCase() !== saved.canonicalRef.toLowerCase()),
          ]);
          showToast(s.saved);
        }
      } catch {
        showToast('Could not update bookmark.');
      }
    },
    [accessToken, activeSessionId, savedRefs, s, showToast],
  );

  const handleCopyAnswer = useCallback(
    async (msg: TorahAiMessageRecord) => {
      const fullText = formatTorahMessageForCopy(msg, s, {
        teacherAnswerRevealed: Boolean(
          revealedTeacherMsgIds[msg.id] ?? msg.teacherEvaluation?.answerRevealed,
        ),
      });
      try {
        await navigator.clipboard.writeText(fullText);
        setCopiedMsgId(msg.id);
        setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 2000);
      } catch {
        showToast(s.copied);
      }
    },
    [revealedTeacherMsgIds, s, showToast],
  );

  const handleRevealTeacherAnswer = useCallback(
    async (msg: TorahAiMessageRecord): Promise<string | null> => {
      const ev = msg.teacherEvaluation;
      if (!ev) return null;
      if (ev.fullAnswer && ev.answerRevealed) return ev.fullAnswer;
      try {
        const hasGuestToken = Boolean(ev.revealToken);
        const canFetchAuthed = Boolean(accessToken && !msg.id.startsWith('assistant-'));
        if (hasGuestToken || canFetchAuthed) {
          const fullAnswer = await revealTeacherAnswer({
            accessToken,
            messageId: canFetchAuthed ? msg.id : undefined,
            revealToken: ev.revealToken,
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id && m.teacherEvaluation
                ? {
                    ...m,
                    teacherEvaluation: {
                      ...m.teacherEvaluation,
                      fullAnswer,
                      answerRevealed: true,
                      hasHiddenAnswer: false,
                      revealToken: undefined,
                    },
                  }
                : m,
            ),
          );
          setRevealedTeacherMsgIds((prev) => ({ ...prev, [msg.id]: true }));
          return fullAnswer;
        }
        return ev.fullAnswer ?? null;
      } catch {
        showToast('Could not reveal expected answer.');
        return null;
      }
    },
    [accessToken, showToast],
  );

  const handleToggleVoice = useCallback(() => {
    voice.toggleListening((transcript) => {
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    });
  }, [voice]);

  const handleImportGuestSession = useCallback(async () => {
    if (!accessToken || isImportingGuest || messages.length === 0) return;
    setIsImportingGuest(true);
    try {
      const completed = messages.filter((m) => !m.isStreaming && m.content.trim().length > 0);
      const res = await importGuestTorahSession(accessToken, {
        language: lang,
        topicScope: scope,
        mode,
        studyLevel,
        messages: completed,
      });
      setActiveSessionId(res.session.id);
      setGuestImportDismissed(true);
      showToast(s.importGuestDone(res.importedCount));
      void refreshAuthedData(accessToken);
    } catch {
      showToast('Could not import guest session.');
    } finally {
      setIsImportingGuest(false);
    }
  }, [accessToken, isImportingGuest, messages, lang, scope, mode, studyLevel, s, showToast, refreshAuthedData]);

  const handleSaveLessonProgress = useCallback(
    async (lessonKey: string, topicLabel: string, count: number) => {
      if (!accessToken) {
        showToast(s.signInRequiredToSave);
        setAuthModalOpen(true);
        return;
      }
      try {
        const saved = await saveTorahLessonProgress(accessToken, {
          lessonKey,
          topic: topicLabel,
          mode: 'daily_halachot',
          studyLevel,
          completedHalachot: count,
          totalHalachot: 2,
        });
        setLessonProgress((prev) => [
          saved,
          ...prev.filter((p) => p.lessonKey !== saved.lessonKey),
        ]);
        showToast(s.dailyProgressSaved);
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (code === 'migration_required') {
          showToast(s.dailyProgressMigrationNote);
        } else {
          showToast('Could not save lesson progress.');
        }
      }
    },
    [accessToken, studyLevel, s, showToast],
  );

  const handleStartDailyLesson = useCallback(
    (topic: DailyHalachaTopic) => {
      setActiveLessonKey(topic.lessonKey);
      setScope(topic.scope);
      void handleSubmitQuestion(topic.prompt[lang], {
        modeOverride: 'daily_halachot',
        lessonKeyOverride: topic.lessonKey,
        lessonTopicOverride: topic.labels[lang],
      });
    },
    [handleSubmitQuestion, lang],
  );

  const handleNextDailyLesson = useCallback(() => {
    const idx = DAILY_HALACHA_TOPICS.findIndex((t) => t.lessonKey === activeLessonKey);
    const nextTopic = DAILY_HALACHA_TOPICS[(idx + 1) % DAILY_HALACHA_TOPICS.length]!;
    handleStartDailyLesson(nextTopic);
  }, [activeLessonKey, handleStartDailyLesson]);

  const handleBookmarkMessage = useCallback(
    async (msg: TorahAiMessageRecord) => {
      if (!accessToken) {
        showToast(s.signInRequiredToSave);
        setAuthModalOpen(true);
        return;
      }
      const msgIdx = messages.findIndex((m) => m.id === msg.id);
      const prevUser = msgIdx > 0 ? messages[msgIdx - 1] : null;
      const questionText =
        prevUser?.role === 'user' ? prevUser.content : msg.lessonTopic || s.title;
      try {
        const saved = await bookmarkTorahQuestion(accessToken, {
          sessionId: activeSessionId ?? null,
          messageId: null,
          question: questionText.slice(0, 600),
          answerSummary: msg.content.slice(0, 1000),
          topicScope: scope,
          mode: msg.mode ?? mode,
          canonicalRefs: msg.citations.map((c) => c.canonicalRef).slice(0, 10),
        });
        setBookmarkedQuestions((prev) => [saved, ...prev]);
        setBookmarkedMsgIds((prev) => ({ ...prev, [msg.id]: true }));
        showToast(s.questionBookmarked);
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (code === 'migration_required') {
          showToast(s.chavrutaMigrationNote);
        } else {
          showToast('Could not bookmark question.');
        }
      }
    },
    [accessToken, activeSessionId, messages, mode, scope, s, showToast],
  );

  const handleDeleteBookmark = useCallback(
    async (bookmarkId: string) => {
      if (!accessToken) return;
      try {
        await deleteTorahBookmarkedQuestion(accessToken, bookmarkId);
        setBookmarkedQuestions((prev) => prev.filter((b) => b.id !== bookmarkId));
      } catch {
        showToast('Failed to delete bookmark.');
      }
    },
    [accessToken, showToast],
  );

  const handleDeleteDiscussion = useCallback(
    async (discussionId: string) => {
      if (!accessToken) return;
      try {
        await deleteChavrutaDiscussion(accessToken, discussionId);
        setChavrutaDiscussions((prev) => prev.filter((d) => d.id !== discussionId));
      } catch {
        showToast('Failed to delete discussion.');
      }
    },
    [accessToken, showToast],
  );

  const handleStartRecommendedLesson = useCallback(
    (lesson: TorahRecommendedLesson) => {
      setActiveView('chat');
      setScope(lesson.scope);
      setMode(lesson.mode);
      setActiveLessonKey(lesson.lessonKey);
      void handleSubmitQuestion(lesson.prompt, {
        modeOverride: lesson.mode,
        lessonKeyOverride: lesson.lessonKey,
        lessonTopicOverride: lesson.title,
      });
    },
    [handleSubmitQuestion],
  );

  const handleCompleteStructuredLesson = useCallback(
    async (topic: DailyHalachaTopic) => {
      if (!accessToken) {
        showToast(s.signInRequiredToSave);
        setAuthModalOpen(true);
        return;
      }
      await handleSaveLessonProgress(topic.lessonKey, topic.labels[lang], 2);
      void recordTorahStudyEvent(accessToken, {
        eventType: 'lesson_completed',
        lessonKey: topic.lessonKey,
        topic: topic.labels[lang],
        topicScope: topic.scope,
        mode: 'structured_study',
        studyLevel,
      }).then((ev) => {
        if (ev) setStudyEvents((prev) => [ev, ...prev]);
      });
    },
    [accessToken, handleSaveLessonProgress, lang, studyLevel, s, showToast],
  );

  const handleSignOut = useCallback(async () => {
    if (hasBrowserSupabaseConfig()) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore sign-out errors
      }
    }
    setAccessToken(null);
    setUserEmail(null);
    setSessions([]);
    setSavedRefs([]);
    setLessonProgress([]);
    setBookmarkedQuestions([]);
    setStudyEvents([]);
    setChavrutaDiscussions([]);
  }, []);

  const needsKeySettings =
    streamError &&
    (streamError.code === 'missing_key' ||
      streamError.code === 'invalid_key' ||
      streamError.code === 'byok_invalid_key');

  const handleThemeSwitch = useCallback(() => {
    if (onToggleTheme) {
      onToggleTheme();
    } else {
      setLocalTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    }
  }, [onToggleTheme]);

  const ChevronIcon = isRtl ? ChevronLeft : ChevronRight;
  const activeNavKey =
    activeView === 'library'
      ? 'torah'
      : activeView === 'account'
        ? 'settings'
        : activeView === 'chat' && scope === 'halacha'
          ? 'halacha'
          : 'ai-rabbi';

  const headerNavItems: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    testId?: string;
    onClick: () => void;
  }> = [
    {
      key: 'dashboard',
      label: s.navDashboard,
      icon: <Home className="h-3.5 w-3.5 shrink-0" />,
      active: activeView === 'profile',
      onClick: () => {
        if (onOpenDashboard) {
          onOpenDashboard();
        } else if (onClose) {
          onClose();
        } else {
          setActiveView('profile');
        }
      },
    },
    {
      key: 'torah',
      label: s.navTorah,
      icon: <BookOpen className="h-3.5 w-3.5 shrink-0" />,
      active: activeNavKey === 'torah',
      testId: 'torah-library-toggle',
      onClick: () => setActiveView((v) => (v === 'library' ? 'chat' : 'library')),
    },
    {
      key: 'chavruta',
      label: s.navChavruta,
      icon: <Users className="h-3.5 w-3.5 shrink-0" />,
      active: false,
      onClick: () => {
        if (onOpenChavruta) {
          onOpenChavruta();
        } else {
          setActiveView('chat');
          setMode('compare_opinions');
        }
      },
    },
    {
      key: 'ai-rabbi',
      label: s.navAiRabbi,
      icon: <Crown className="h-3.5 w-3.5 shrink-0" />,
      active: activeNavKey === 'ai-rabbi' && !kacunaModeEnabled,
      onClick: () => {
        if (kacunaModeEnabled) {
          kacunaPendingMsgIdRef.current = null;
          setKacunaModeEnabled(false);
          setIsStreaming(false);
          setRetrievalStatus(null);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('talmud-kacuna-hide'));
          }
        }
        setActiveView('chat');
        setScope('all');
      },
    },
    {
      key: 'kacuna',
      label: lang === 'he' ? 'קצונה' : lang === 'en' ? 'Kacuna' : 'კაცუნა',
      icon: <Sparkles className="h-3.5 w-3.5 shrink-0" />,
      active: kacunaModeEnabled,
      testId: 'torah-kacuna-toggle',
      onClick: handleToggleKacunaMode,
    },
    {
      key: 'halacha',
      label: s.navHalacha,
      icon: <Scale className="h-3.5 w-3.5 shrink-0" />,
      active: activeNavKey === 'halacha',
      onClick: () => {
        setActiveView('chat');
        setScope('halacha');
      },
    },
    {
      key: 'settings',
      label: s.navSettings,
      icon: <Settings className="h-3.5 w-3.5 shrink-0" />,
      active: activeNavKey === 'settings',
      onClick: () => {
        if (onOpenAiSettings) {
          onOpenAiSettings();
        } else {
          setActiveView((v) => (v === 'account' ? 'chat' : 'account'));
        }
      },
    },
  ];

  const orderedModes: TorahStudyMode[] = [
    'qa',
    'deep_study',
    'daily_halachot',
    'structured_study',
    'compare_opinions',
    'teacher',
  ];

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      data-torah-theme={effectiveTheme}
      data-testid="torah-ai-workspace"
      className={`relative flex h-full min-h-0 w-full flex-col overflow-hidden transition-colors duration-200 ${
        isLight
          ? 'bg-[#F8F4EA] text-[#1F1B16] [--background:#F8F4EA] [--card:#FFFFFF] [--muted:#EFE8D8] [--border:rgba(166,127,49,0.28)] [--input:rgba(166,127,49,0.34)] [--foreground:#1F1B16] [--muted-foreground:#5E5548] [--primary:#B0842A] [--primary-foreground:#FFFDF7] [--study-accent:#8E681E] [--ring:rgba(176,132,42,0.45)]'
          : 'bg-[#07090D] text-[#F6EFE0] [--background:#07090D] [--card:#101725] [--muted:#151D2B] [--border:rgba(198,158,75,0.24)] [--input:rgba(198,158,75,0.32)] [--foreground:#F6EFE0] [--muted-foreground:#B8B2A5] [--primary:#C69E4B] [--primary-foreground:#090C11] [--study-accent:#DFC27C] [--ring:rgba(229,196,122,0.45)]'
      }`}
    >
      {/* Subtle architectural obsidian-navy atmospheric backdrop */}
      {!isLight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_center,rgba(198,158,75,0.06)_0%,transparent_50%),linear-gradient(180deg,#080B11_0%,#07090D_100%)]"
        />
      )}

      {/* 1. UNIFIED FREE-HEIGHT COLLAPSIBLE TOP PANEL (Header + Mobile Nav + Modes + Scope Filters) */}
      <div
        data-testid="torah-top-collapsible-panel"
        data-top-panel-ratio={String(Math.round(topPanelRatio * 100))}
        style={{
          height:
            topPanelRatio >= 0.999 && !isTopPanelDragging
              ? undefined
              : topPanelNaturalHeight > 0
                ? `${Math.round(topPanelNaturalHeight * topPanelRatio)}px`
                : topPanelRatio <= 0
                  ? '0px'
                  : undefined,
          overflow:
            topPanelRatio >= 0.995 && !isTopPanelDragging
              ? 'visible'
              : 'hidden',
          transition: isTopPanelDragging
            ? SMOOTH_SHEET_DRAG_TRANSITION
            : SMOOTH_SHEET_SETTLE_TRANSITION,
          willChange: 'height',
        }}
        className="relative z-30 shrink-0 w-full"
      >
        <div ref={topPanelInnerRef} className="w-full">
      {/* 1a. COMPACT SINGLE-ROW PREMIUM TOP HEADER */}
      <header
        className={`relative z-30 shrink-0 border-b backdrop-blur-xl ${
          isLight
            ? 'border-[#C69E4B]/28 bg-[#FFFDF8]/95'
            : 'border-[#C69E4B]/20 bg-[#070A10]/96'
        }`}
      >
        <div className="mx-auto flex w-full max-w-[1920px] min-w-0 items-center justify-between gap-1.5 px-2 py-1.5 sm:gap-4 sm:px-5 lg:px-6">
          {/* Left: Open Torah emblem + Torah AI display wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveView('chat');
              setScope('all');
            }}
            className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2.5 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 rounded-lg overflow-hidden"
          >
            <span className="relative flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg">
              {!emblemImgFailed ? (
                <img
                  src={torahOpenBookEmblemImg}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemImgFailed(true)}
                  className={`h-full w-full object-cover ${
                    isLight ? 'brightness-90 contrast-110' : 'mix-blend-lighten scale-125'
                  }`}
                />
              ) : (
                <BookOpen className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-[#E5C47A]" />
              )}
            </span>
            <span className="flex min-w-0 flex-col leading-none">
              <span
                style={{ fontFamily: '"Cormorant Garamond", "Noto Serif Georgian", Georgia, serif' }}
                className={`text-[15px] min-[400px]:text-[17px] sm:text-[23px] font-bold tracking-[0.01em] sm:tracking-[0.02em] whitespace-nowrap truncate ${
                  isLight ? 'text-[#7A5915]' : 'text-[#F6EFE0]'
                }`}
              >
                {lang === 'ka' ? 'თორა AI' : lang === 'he' ? 'תורה AI' : 'Torah AI'}
              </span>
              <span
                className={`mt-0.5 hidden min-[420px]:block text-[9px] sm:text-[10px] font-medium tracking-[0.04em] sm:tracking-[0.08em] whitespace-nowrap truncate ${
                  isLight ? 'text-[#8A6D2F]' : 'text-[#C69E4B]/85'
                }`}
              >
                {s.brandSubtitle}
              </span>
            </span>
          </button>

          {/* Center: Clean Horizontal Navigation Links */}
          <nav
            aria-label={
              lang === 'ka'
                ? 'თორა AI ნავიგაცია'
                : lang === 'he'
                  ? 'ניווט תורה AI'
                  : 'Torah AI navigation'
            }
            className="hidden lg:flex min-w-0 items-center gap-1 xl:gap-1.5 overflow-x-auto no-scrollbar px-1"
          >
            {headerNavItems.map((item) => (
              <button
                key={item.key}
                type="button"
                data-testid={item.testId}
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 xl:px-3.5 text-[12.5px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 ${
                  item.active
                    ? isLight
                      ? 'border-[#B0842A]/60 bg-[#F5ECD4] text-[#4E390B] font-semibold'
                      : 'border-[#E5C47A]/50 bg-[#111925] text-[#F6EFE0] font-semibold'
                    : isLight
                      ? 'border-transparent text-[#493E2F] hover:bg-[#FAF4E4] hover:text-[#1F1B16]'
                      : 'border-transparent text-[#C8C1B1] hover:border-[#C69E4B]/22 hover:bg-[#0E141F] hover:text-[#F6EFE0]'
                }`}
              >
                <span className={item.active ? 'text-[#E5C47A]' : 'text-[#C69E4B]/85'}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
                {item.active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-3 bottom-0 h-[1.5px] rounded-full bg-[#E5C47A]/80"
                  />
                )}
              </button>
            ))}
          </nav>

          {/* Right: Appearance toggle + Language dropdown + User Profile */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Appearance toggle (Light / Dark) */}
            <button
              type="button"
              data-testid="torah-theme-toggle"
              onClick={handleThemeSwitch}
              aria-label={isLight ? s.toggleThemeDark : s.toggleThemeLight}
              title={isLight ? s.toggleThemeDark : s.toggleThemeLight}
              className={`inline-flex h-8 sm:h-9 items-center gap-0.5 sm:gap-1 rounded-full border px-0.5 sm:px-1 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 ${
                isLight
                  ? 'border-[#C69E4B]/40 bg-[#F3EAD3]'
                  : 'border-[#C69E4B]/32 bg-[#101725]'
              }`}
            >
              <span
                className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full transition-colors ${
                  isLight
                    ? 'bg-gradient-to-b from-[#E5C47A] to-[#B78B35] text-[#090C11]'
                    : 'text-[#E5C47A]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
              </span>
              <span
                className={`flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full transition-colors ${
                  !isLight
                    ? 'bg-[#1D273A] text-[#F6EFE0] ring-1 ring-[#C69E4B]/45'
                    : 'text-[#777D89]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* Compact Language dropdown */}
            <div ref={langMenuRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="torah-lang-dropdown"
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label="Language"
                onClick={() => setLangMenuOpen((open) => !open)}
                className={`inline-flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-full border px-2 sm:px-3 text-[11px] sm:text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 ${
                  isLight
                    ? 'border-[#C69E4B]/40 bg-white text-[#4E390B] hover:border-[#B0842A] hover:bg-[#FAF4E4]'
                    : 'border-[#C69E4B]/32 bg-[#101725] text-[#F6EFE0] hover:border-[#E5C47A]/65 hover:bg-[#161F2C]'
                }`}
              >
                <Globe aria-hidden="true" className="h-3.5 w-3.5 text-[#C69E4B] shrink-0" />
                <span>{lang === 'ka' ? 'ქარ' : lang === 'he' ? 'עב' : 'EN'}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-3 w-3 text-[#C69E4B] shrink-0 transition-transform duration-150 ${
                    langMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {langMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Language"
                  className={`absolute end-0 top-[calc(100%+6px)] z-50 min-w-[144px] overflow-hidden rounded-xl border p-1 shadow-xl backdrop-blur-xl ${
                    isLight
                      ? 'border-[#C69E4B]/35 bg-[#FFFDF8]/98'
                      : 'border-[#C69E4B]/32 bg-[#0B1019]/98'
                  }`}
                >
                  {(
                    [
                      { code: 'ka', label: 'ქართული', short: 'ქარ' },
                      { code: 'he', label: 'עברית', short: 'עב' },
                      { code: 'en', label: 'English', short: 'EN' },
                    ] as const
                  ).map((option) => {
                    const active = lang === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-testid={`torah-lang-${option.code}`}
                        onClick={() => {
                          setLang(option.code);
                          setLangMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? isLight
                              ? 'bg-[#F5ECD4] font-semibold text-[#4E390B]'
                              : 'bg-[#C69E4B]/18 font-semibold text-[#E5C47A]'
                            : isLight
                              ? 'text-[#3A3227] hover:bg-[#FAF4E4]'
                              : 'text-[#D8D1C2] hover:bg-[#161F2C] hover:text-[#F6EFE0]'
                        }`}
                      >
                        <span>{option.label}</span>
                        {active ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#E5C47A]" />
                        ) : (
                          <span className="text-[10.5px] opacity-60">{option.short}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* User profile / account control */}
            {accessToken ? (
              <button
                type="button"
                data-testid="torah-account-toggle"
                onClick={() => setActiveView((v) => (v === 'account' ? 'chat' : 'account'))}
                title={userEmail || s.navAccount}
                aria-label={s.navAccount}
                className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition-colors cursor-pointer shrink-0 ${
                  activeView === 'account'
                    ? 'border-[#E5C47A] bg-[#C69E4B]/25 text-[#F6EFE0]'
                    : isLight
                      ? 'border-[#C69E4B]/40 bg-white text-[#6A511D] hover:bg-[#FAF4E4]'
                      : 'border-[#C69E4B]/38 bg-[#101725] text-[#F6EFE0] hover:border-[#E5C47A]/70'
                }`}
              >
                <User className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="torah-signin-btn"
                onClick={() => setAuthModalOpen(true)}
                aria-label={s.signIn}
                title={s.signIn}
                className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition-colors cursor-pointer shrink-0 ${
                  isLight
                    ? 'border-[#C69E4B]/45 bg-white text-[#6A511D] hover:bg-[#FAF4E4]'
                    : 'border-[#C69E4B]/40 bg-[#101725] text-[#F6EFE0] hover:border-[#E5C47A]/75 hover:bg-[#151D2B]'
                }`}
              >
                <User className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Compact mobile/tablet horizontal main nav strip */}
        <nav
          aria-label={
            lang === 'ka'
              ? 'თორა AI მობილური ნავიგაცია'
              : lang === 'he'
                ? 'ניווט תורה AI בנייד'
                : 'Torah AI mobile navigation'
          }
          className={`flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar border-t px-3 py-1.5 ${
            isLight ? 'border-[#C69E4B]/20' : 'border-[#C69E4B]/14'
          }`}
        >
          {headerNavItems.map((item) => (
            <button
              key={`m-${item.key}`}
              type="button"
              data-testid={
                item.key === 'kacuna'
                  ? 'torah-kacuna-mobile-toggle'
                  : item.testId
                    ? `mobile-${item.testId}`
                    : undefined
              }
              aria-pressed={item.key === 'kacuna' ? kacunaModeEnabled : undefined}
              onClick={item.onClick}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${
                item.active
                  ? item.key === 'kacuna'
                    ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                    : isLight
                      ? 'border-[#B0842A] bg-[#F5ECD4] text-[#4E390B]'
                      : 'border-[#E5C47A]/60 bg-[#151D2B] text-[#F6EFE0]'
                  : isLight
                    ? 'border-[#C69E4B]/24 bg-white text-[#493E2F]'
                    : 'border-[#C69E4B]/18 bg-[#101725]/80 text-[#B8B2A5]'
              }`}
            >
              <span
                className={
                  item.key === 'kacuna' && item.active ? 'text-emerald-300' : 'text-[#C69E4B]'
                }
              >
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </header>

      {/* 1b. Consolidated Toolbar Rows inside the collapsible top panel */}
      <div className="mx-auto w-full max-w-[1920px] px-2.5 pt-1.5 sm:px-5 lg:px-6">
        {/* Toolbar Row 1: Study Modes */}
        <div className="shrink-0 flex items-center justify-between gap-2 pb-1.5">
          <div
            role="tablist"
            aria-label="Study mode"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
          >
            {orderedModes.map((m) => {
              const isSelected = mode === m && activeView === 'chat';
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  data-testid={`torah-mode-${m}`}
                  onClick={() => {
                    setActiveView('chat');
                    setMode(m);
                  }}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 ${
                    isSelected
                      ? 'border-[#E5C47A] bg-gradient-to-b from-[#E5C47A] via-[#C69E4B] to-[#A67F31] text-[#090C11] font-semibold shadow-[0_2px_10px_rgba(198,158,75,0.22)]'
                      : isLight
                        ? 'border-[#C69E4B]/24 bg-white/90 text-[#493E2F] hover:border-[#B0842A]/50 hover:bg-[#FAF4E4]'
                        : 'border-[#C69E4B]/18 bg-[#0E141F] text-[#D8D1C2] hover:border-[#C69E4B]/42 hover:bg-[#161F2C] hover:text-[#F6EFE0]'
                  }`}
                >
                  <span className={isSelected ? 'text-[#090C11]' : 'text-[#C69E4B]'}>
                    {renderModeIcon(m)}
                  </span>
                  <span>{s.modeLabels[m]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toolbar Row 2: Topic Scope Filters + Compact Right Utility Controls */}
        {activeView === 'chat' && (
          <div className="shrink-0 flex items-center justify-between gap-2 pb-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
              {TORAH_TOPIC_SCOPES.map((item) => {
                const active = scope === item;
                return (
                  <button
                    key={item}
                    type="button"
                    data-testid={`torah-scope-${item}`}
                    onClick={() => setScope(item)}
                    className={`inline-flex h-7 shrink-0 items-center rounded-md border px-2.5 sm:px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? isLight
                          ? 'border-[#B0842A]/75 bg-[#F5ECD4] text-[#4E390B] font-semibold'
                          : 'border-[#E5C47A]/65 bg-[#C69E4B]/12 text-[#F6EFE0] font-semibold'
                        : isLight
                          ? 'border-transparent text-[#5E5548] hover:border-[#C69E4B]/30 hover:bg-white/70'
                          : 'border-transparent text-[#A8A39A] hover:border-[#C69E4B]/22 hover:bg-[#111925] hover:text-[#F6EFE0]'
                    }`}
                  >
                    {s.scopes[item]}
                  </button>
                );
              })}

              {(mode === 'teacher' || mode === 'structured_study' || mode === 'deep_study') && (
                <div
                  data-testid="torah-level-selector"
                  className={`ms-1 inline-flex items-center gap-0.5 rounded-md border p-0.5 shrink-0 ${
                    isLight
                      ? 'border-[#C69E4B]/30 bg-white'
                      : 'border-[#C69E4B]/22 bg-[#0E141F]'
                  }`}
                >
                  <span className="sr-only">{s.levelSelectorLabel}</span>
                  {TORAH_STUDY_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      data-testid={`torah-level-${lvl}`}
                      onClick={() => setStudyLevel(lvl)}
                      className={`h-6 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        studyLevel === lvl
                          ? isLight
                            ? 'bg-[#B0842A] text-white'
                            : 'bg-[#C69E4B]/24 text-[#F6EFE0]'
                          : isLight
                            ? 'text-[#5E5548] hover:text-[#1F1B16]'
                            : 'text-[#B8B2A5] hover:text-[#DFC27C]'
                      }`}
                    >
                      {s.levelLabels[lvl]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right-aligned discreet utility triggers (NEVER wraps to a third row) */}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleNewSession}
                data-testid="torah-new-session-btn"
                title={s.newSession}
                aria-label={s.newSession}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isLight
                    ? 'border-[#C69E4B]/28 bg-white text-[#493E2F] hover:bg-[#FAF4E4]'
                    : 'border-[#C69E4B]/20 bg-[#0E141F] text-[#DFC27C] hover:border-[#E5C47A]/50 hover:bg-[#161F2C]'
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden 2xl:inline">{s.newSession}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveView((v) => (v === 'profile' ? 'chat' : 'profile'))}
                data-testid="torah-profile-toggle"
                title={s.profileBtn}
                aria-label={s.profileBtn}
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  activeView === 'profile'
                    ? 'border-[#E5C47A] bg-[#C69E4B]/22 text-[#F6EFE0]'
                    : isLight
                      ? 'border-[#C69E4B]/28 bg-white text-[#493E2F] hover:bg-[#FAF4E4]'
                      : 'border-[#C69E4B]/20 bg-[#0E141F] text-[#B8B2A5] hover:text-[#F6EFE0]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setActiveView((v) => (v === 'admin' ? 'chat' : 'admin'))}
                data-testid="torah-admin-toggle"
                title={s.navAdmin}
                aria-label={s.navAdmin}
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  activeView === 'admin'
                    ? 'border-[#E5C47A] bg-[#C69E4B]/22 text-[#F6EFE0]'
                    : isLight
                      ? 'border-[#C69E4B]/28 bg-white text-[#493E2F] hover:bg-[#FAF4E4]'
                      : 'border-[#C69E4B]/20 bg-[#0E141F] text-[#B8B2A5] hover:text-[#F6EFE0]'
                }`}
              >
                <Shield className="h-3.5 w-3.5 shrink-0" />
              </button>

              <select
                aria-label={s.providerLabel}
                value={providerPref}
                onChange={(e) => setProviderPref(e.target.value as TorahProviderPreference)}
                className={`hidden sm:block h-7 rounded-md border px-2 text-[11px] focus:outline-none focus:ring-1 focus:ring-[#E5C47A]/45 cursor-pointer ${
                  isLight
                    ? 'border-[#C69E4B]/28 bg-white text-[#493E2F]'
                    : 'border-[#C69E4B]/20 bg-[#0E141F] text-[#DFC27C]'
                }`}
              >
                <option value="auto">{s.providerAuto}</option>
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setSidebarTab('history');
                  setSidebarOpen((v) => !v);
                }}
                data-testid="torah-history-toggle"
                aria-label={s.history}
                className={`inline-flex lg:hidden h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  isLight
                    ? 'border-[#C69E4B]/28 bg-white text-[#493E2F]'
                    : 'border-[#C69E4B]/22 bg-[#0E141F] text-[#DFC27C]'
                }`}
              >
                <History className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{s.history}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarTab('sources');
                  setSourcesDrawerOpen((v) => !v);
                }}
                data-testid="torah-sources-toggle"
                aria-label={s.sources}
                className={`inline-flex lg:hidden h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer tabular-nums ${
                  isLight
                    ? 'border-[#C69E4B]/28 bg-white text-[#493E2F]'
                    : 'border-[#C69E4B]/22 bg-[#0E141F] text-[#DFC27C]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {s.sources}
                  {activeCitations.length > 0 ? ` (${activeCitations.length})` : ''}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
        </div>
      </div>

      {/* Persistent free-height pull-up / pull-down drag handle for Torah AI top panel */}
      <div
        role="slider"
        tabIndex={0}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(topPanelRatio * 100)}
        aria-label={
          lang === 'ka'
            ? 'თორა AI ზედა პანელის აწევა/ჩამოწევა'
            : lang === 'he'
              ? 'גרירת החלונית העליונה של תורה AI'
              : 'Resize Torah AI top panel'
        }
        data-testid="torah-top-panel-drag-handle"
        onPointerDown={handleTopPanelPointerDown}
        onPointerMove={handleTopPanelPointerMove}
        onPointerUp={(e) => finishTopPanelDrag(e, false)}
        onPointerCancel={(e) => finishTopPanelDrag(e, true)}
        onKeyDown={handleTopPanelKeyDown}
        className={`relative z-20 shrink-0 w-full min-h-[26px] sm:min-h-[22px] flex items-center justify-center cursor-ns-resize touch-none select-none border-b transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E5C47A]/60 ${
          isLight
            ? 'border-[#C69E4B]/18 bg-[#F8F4EA]/92'
            : 'border-[#C69E4B]/16 bg-[#07090D]/92'
        }`}
      >
        <span
          aria-hidden="true"
          className={`block w-12 h-1.5 rounded-full transition-colors ${
            isTopPanelDragging
              ? 'bg-[#E5C47A]'
              : isLight
                ? 'bg-[#B0842A]/40 hover:bg-[#B0842A]/75'
                : 'bg-[#C69E4B]/42 hover:bg-[#E5C47A]/80'
          }`}
        />
      </div>

      {/* 2. MAIN WORKSPACE SHELL: 76–78% CENTER COLUMN + 22–24% RIGHT SIDEBAR */}
      <div className="relative z-10 mx-auto flex min-h-0 w-full max-w-[1920px] flex-1 items-stretch gap-3 overflow-hidden px-2.5 pb-2 pt-1.5 sm:gap-4 sm:px-5 sm:pb-3 sm:pt-2">
        {/* Main Central Column */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

          {activeView === 'library' ? (
            <div
              className={`min-h-0 flex-1 overflow-y-auto rounded-2xl border ${
                isLight ? 'border-[#C69E4B]/30 bg-white/95' : 'border-[#C69E4B]/24 bg-[#0A0E17]/90'
              }`}
            >
              <TorahKnowledgeNav
                lang={lang}
                strings={s}
                onOpenLocalTalmud={onOpenLocalTalmud}
                onClose={() => setActiveView('chat')}
                onLaunchStudy={({ prompt, scope: targetScope, mode: targetMode, lessonTopic }) => {
                  setActiveView('chat');
                  setScope(targetScope);
                  setMode(targetMode);
                  void handleSubmitQuestion(prompt, {
                    modeOverride: targetMode,
                    lessonTopicOverride: lessonTopic,
                  });
                }}
              />
            </div>
          ) : activeView === 'profile' ? (
            <div
              className={`min-h-0 flex-1 overflow-y-auto rounded-2xl border ${
                isLight ? 'border-[#C69E4B]/30 bg-white/95' : 'border-[#C69E4B]/24 bg-[#0A0E17]/90'
              }`}
            >
              <TorahProgressDashboard
                lang={lang}
                strings={s}
                isAuthenticated={Boolean(accessToken)}
                profile={learningProfile}
                savedRefs={savedRefs}
                bookmarkedQuestions={bookmarkedQuestions}
                chavrutaDiscussions={chavrutaDiscussions}
                sessions={sessions}
                onSignIn={() => setAuthModalOpen(true)}
                onStartRecommended={handleStartRecommendedLesson}
                onLoadSession={(sid) => {
                  setActiveView('chat');
                  void handleLoadSession(sid);
                }}
                onDeleteBookmark={(bid) => void handleDeleteBookmark(bid)}
                onDeleteDiscussion={(did) => void handleDeleteDiscussion(did)}
                onClose={() => setActiveView('chat')}
              />
            </div>
          ) : activeView === 'account' ? (
            <div
              className={`min-h-0 flex-1 overflow-y-auto rounded-2xl border ${
                isLight ? 'border-[#C69E4B]/30 bg-white/95' : 'border-[#C69E4B]/24 bg-[#0A0E17]/90'
              }`}
            >
              <TorahAccountPanel
                lang={lang}
                userEmail={userEmail}
                accessToken={accessToken}
                currentLevel={studyLevel}
                currentScope={scope}
                onUpdatePreferences={(prefs) => {
                  setLang(prefs.uiLang);
                  setStudyLevel(prefs.studyLevel);
                  setScope(prefs.defaultScope);
                }}
                onDataDeleted={() => {
                  setSessions([]);
                  setSavedRefs([]);
                  setLessonProgress([]);
                  setBookmarkedQuestions([]);
                  setStudyEvents([]);
                  setChavrutaDiscussions([]);
                  handleNewSession();
                  setActiveView('chat');
                }}
                onSignIn={() => setAuthModalOpen(true)}
                onClose={() => setActiveView('chat')}
              />
            </div>
          ) : activeView === 'admin' ? (
            <div
              className={`min-h-0 flex-1 overflow-y-auto rounded-2xl border ${
                isLight ? 'border-[#C69E4B]/30 bg-white/95' : 'border-[#C69E4B]/24 bg-[#0A0E17]/90'
              }`}
            >
              <TorahAdminPanel
                lang={lang}
                accessToken={accessToken}
                onClose={() => setActiveView('chat')}
              />
            </div>
          ) : (
          <>
          {/* Scrollable editorial main workspace */}
          <div
            className={`relative min-h-0 flex-1 overflow-y-auto rounded-xl border [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full ${
              isLight
                ? 'border-[#C69E4B]/26 bg-white/95 [scrollbar-color:rgba(176,132,42,0.35)_transparent] [&::-webkit-scrollbar-thumb]:bg-[#B0842A]/35'
                : 'border-[#C69E4B]/20 bg-[#0B1019] [scrollbar-color:rgba(198,158,75,0.28)_transparent] [&::-webkit-scrollbar-thumb]:bg-[#C69E4B]/28 hover:[&::-webkit-scrollbar-thumb]:bg-[#E5C47A]/45'
            }`}
          >
            {/* Cinematic left Torah scroll illustration — framed strictly to support, not dominate */}
            {messages.length === 0 && !heroImgFailed && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 start-0 w-full overflow-hidden rounded-xl lg:w-[46%] ${
                  isLight ? 'opacity-[0.12]' : 'opacity-90'
                }`}
              >
                <img
                  src={torahScrollHeroImg}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className={`h-full w-full object-cover object-left ${isRtl ? 'scale-x-[-1]' : ''}`}
                />
                <div
                  className={`absolute inset-0 ${
                    isRtl
                      ? isLight
                        ? 'bg-gradient-to-r from-white via-white/75 to-transparent'
                        : 'bg-gradient-to-r from-[#0B1019] via-[#0B1019]/70 to-transparent'
                      : isLight
                        ? 'bg-gradient-to-l from-white via-white/75 to-transparent'
                        : 'bg-gradient-to-l from-[#0B1019] via-[#0B1019]/70 to-transparent'
                  }`}
                />
                <div
                  className={`absolute inset-0 ${
                    isLight
                      ? 'bg-gradient-to-t from-white/85 via-transparent to-white/30'
                      : 'bg-gradient-to-t from-[#0B1019]/85 via-transparent to-[#0B1019]/30'
                  }`}
                />
              </div>
            )}

            <div className={`relative z-10 px-4 sm:px-7 ${messages.length === 0 ? 'flex min-h-full flex-col justify-center py-4 sm:py-6' : 'py-6 sm:py-8'}`}>
            <div className={`w-full ${messages.length === 0 ? 'mx-auto max-w-[680px] lg:ms-[22%] xl:ms-[24%] lg:me-auto' : 'mx-auto max-w-3xl'}`}>
              {!isOnline && (
                <div
                  role="status"
                  data-testid="torah-offline-banner"
                  className={`mb-4 rounded-xl border px-4 py-2.5 text-xs ${
                    isLight
                      ? 'border-[#C69E4B]/38 bg-[#F4EBD6] text-[#3A3227]'
                      : 'border-[#C69E4B]/30 bg-[#151D2B] text-[#F6EFE0]'
                  }`}
                >
                  {s.offlineNotice}
                </div>
              )}

              {accessToken && !activeSessionId && messages.length > 0 && !guestImportDismissed && (
                <div
                  data-testid="torah-guest-import-banner"
                  className={`mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                    isLight
                      ? 'border-[#C69E4B]/38 bg-[#FBF6EA] text-[#2A241C]'
                      : 'border-[#C69E4B]/35 bg-[#101725]'
                  }`}
                >
                  <p className={isLight ? 'text-[#2A241C]' : 'text-[#F6EFE0]/90'}>{s.importGuestPrompt}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isImportingGuest}
                      data-testid="torah-guest-import-btn"
                      onClick={() => void handleImportGuestSession()}
                      className="min-h-[34px] rounded-lg bg-[#C69E4B] px-3 font-semibold text-[#090C11] hover:bg-[#E5C47A] disabled:opacity-50 cursor-pointer"
                    >
                      {s.importGuestAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuestImportDismissed(true)}
                      className={`min-h-[34px] rounded-lg border border-[#C69E4B]/24 px-2.5 cursor-pointer ${
                        isLight
                          ? 'text-[#5E5548] hover:text-[#1F1B16]'
                          : 'text-[#B8B2A5] hover:text-[#F6EFE0]'
                      }`}
                    >
                      {s.dismiss}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'daily_halachot' && (
                <TwoHalachotLessonHeader
                  topics={DAILY_HALACHA_TOPICS}
                  activeLessonKey={activeLessonKey}
                  lang={lang}
                  strings={s}
                  isStreaming={isStreaming}
                  progressMap={progressMap}
                  onSelectTopic={(t) => setActiveLessonKey(t.lessonKey)}
                  onStartLesson={handleStartDailyLesson}
                  onNextLesson={handleNextDailyLesson}
                />
              )}

              {mode === 'structured_study' && (
                <TorahStructuredStudyPanel
                  lang={lang}
                  strings={s}
                  activeTopicKey={activeLessonKey}
                  studyLevel={studyLevel}
                  lesson={latestStructuredMessage?.structuredLesson ?? null}
                  citations={latestStructuredMessage?.citations ?? activeCitations}
                  evaluation={latestStructuredMessage?.teacherEvaluation}
                  isStreaming={isStreaming}
                  canSaveProgress={Boolean(accessToken)}
                  isCompleted={Boolean(
                    progressMap.get(activeLessonKey) &&
                      progressMap.get(activeLessonKey)!.completedHalachot >=
                        progressMap.get(activeLessonKey)!.totalHalachot,
                  )}
                  onSelectTopic={(t) => {
                    setActiveLessonKey(t.lessonKey);
                    setScope(t.scope);
                  }}
                  onSelectStudyLevel={setStudyLevel}
                  onStartLesson={(t) => {
                    setActiveLessonKey(t.lessonKey);
                    setScope(t.scope);
                    void handleSubmitQuestion(t.prompt[lang], {
                      modeOverride: 'structured_study',
                      lessonKeyOverride: t.lessonKey,
                      lessonTopicOverride: t.labels[lang],
                    });
                  }}
                  onSubmitAnswer={(ans, t) => {
                    void handleSubmitQuestion(ans, {
                      modeOverride: 'teacher',
                      lessonKeyOverride: t.lessonKey,
                      lessonTopicOverride: t.labels[lang],
                    });
                  }}
                  onSaveComplete={(t) => void handleCompleteStructuredLesson(t)}
                  onOpenLocalTalmud={onOpenLocalTalmud}
                />
              )}

              {messages.length === 0 ? (
                <div className="py-1 sm:py-2">
                  <div className="text-center">
                    <StarOfDavidDivider />

                    <h1
                      style={{ fontFamily: '"Noto Serif Georgian", "Frank Ruhl Libre", Georgia, serif' }}
                      className={`mt-3 text-[24px] sm:text-[29px] xl:text-[32px] font-bold tracking-tight text-balance leading-[1.2] ${
                        isLight ? 'text-[#7A5915]' : 'text-[#E5C47A]'
                      }`}
                    >
                      {mode === 'teacher'
                        ? s.teacherTitle
                        : mode === 'daily_halachot'
                          ? s.dailyTitle
                          : mode === 'deep_study'
                            ? s.deepStudyTitle
                            : mode === 'compare_opinions'
                              ? s.compareTitle
                              : mode === 'structured_study'
                                ? s.structuredTitle
                                : s.welcomeHeadline}
                    </h1>

                    <p
                      className={`mt-2 mx-auto max-w-xl text-[13.5px] sm:text-[14.5px] leading-relaxed ${
                        isLight ? 'text-[#3A3227]' : 'text-[#E5DEC9]/90'
                      }`}
                    >
                      {mode === 'teacher'
                        ? s.teacherSubtitle
                        : mode === 'daily_halachot'
                          ? s.dailySubtitle
                          : mode === 'deep_study'
                            ? s.deepStudySubtitle
                            : mode === 'compare_opinions'
                              ? s.compareSubtitle
                              : mode === 'structured_study'
                                ? s.structuredSubtitle
                                : s.welcomeSubtitle}
                    </p>

                    <p
                      className={`mt-1.5 text-[11px] ${
                        isLight ? 'text-[#6D6252]' : 'text-[#858B96]'
                      }`}
                    >
                      <span>{s.title}</span>
                      {!accessToken && (
                        <>
                          <span aria-hidden="true" className="mx-1.5">·</span>
                          <span>{s.guestNotice}</span>
                        </>
                      )}
                    </p>
                  </div>

                  {mode !== 'daily_halachot' && mode !== 'structured_study' && (
                    <div className="mt-5 grid gap-2.5">
                      {(mode === 'teacher' ? TEACHER_STARTER_PROMPTS[lang] : s.starterQuestions).map(
                        (q, idx) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void handleSubmitQuestion(q)}
                            className={`group flex w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-start transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C47A]/60 ${
                              isLight
                                ? 'border-[#C69E4B]/28 bg-[#FFFDF8] text-[#221C14] hover:border-[#B0842A] hover:bg-[#FAF4E4]'
                                : 'border-[#C69E4B]/22 bg-[#111925]/92 text-[#F6EFE0] hover:border-[#E5C47A]/55 hover:bg-[#161F2C]'
                            }`}
                          >
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                                isLight
                                  ? 'border-[#C69E4B]/30 bg-[#F5ECD4]'
                                  : 'border-[#C69E4B]/25 bg-[#0B1019]'
                              }`}
                            >
                              {renderStarterIcon(idx)}
                            </span>
                            <span className="min-w-0 flex-1 text-[13.5px] sm:text-[14px] font-medium leading-snug">
                              {q}
                            </span>
                            <ChevronIcon
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-[#C69E4B] transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5"
                            />
                          </button>
                        ),
                      )}
                    </div>
                  )}

                  {/* Slim Continue Learning resume strip BELOW the welcome & starter cards */}
                  {accessToken && (sessions.length > 0 || learningProfile.inProgressLessonsCount > 0) && (
                    <div
                      data-testid="torah-continue-learning"
                      className={`mt-4 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2 ${
                        isLight
                          ? 'border-[#C69E4B]/30 bg-[#FBF6EA]'
                          : 'border-[#C69E4B]/20 bg-[#0E141F]/88'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className={`shrink-0 text-[11px] font-semibold ${isLight ? 'text-[#8A6D2F]' : 'text-[#DFC27C]'}`}>
                          {s.continueLearningTitle}:
                        </span>
                        <span className={`truncate text-[12px] ${isLight ? 'text-[#1F1B16]' : 'text-[#E5DEC9]'}`}>
                          {sessions[0]?.title || learningProfile.recommendedLessons[0]?.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (sessions[0]) {
                            void handleLoadSession(sessions[0].id);
                          } else if (learningProfile.recommendedLessons[0]) {
                            handleStartRecommendedLesson(learningProfile.recommendedLessons[0]);
                          }
                        }}
                        className="min-h-[30px] shrink-0 rounded-md border border-[#E5C47A]/55 bg-[#C69E4B]/18 px-3 text-[11.5px] font-semibold text-[#E5C47A] hover:bg-[#C69E4B] hover:text-[#090C11] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {s.continueLearningResume}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-8">
                  {messages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="border-b border-border/60 pb-5">
                          <p className="text-base sm:text-lg font-medium text-foreground leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                          </p>
                        </div>
                      );
                    }

                    const hasOpinions = Boolean(
                      msg.opinions &&
                        (msg.opinions.sephardic ||
                          msg.opinions.ashkenazi ||
                          msg.opinions.notes ||
                          msg.opinions.sephardicEntries?.length ||
                          msg.opinions.ashkenaziEntries?.length ||
                          msg.opinions.sharedEntries?.length ||
                          msg.opinions.disputedEntries?.length),
                    );
                    const hasRulingBreakdown =
                      msg.rulingBreakdown &&
                      (msg.rulingBreakdown.din ||
                        msg.rulingBreakdown.minhag ||
                        msg.rulingBreakdown.segulah ||
                        msg.rulingBreakdown.practice ||
                        msg.rulingBreakdown.disputed ||
                        msg.rulingBreakdown.historical);
                    const hasConflicts = Boolean(msg.conflicts && msg.conflicts.length > 0);
                    const hasLayerSummary =
                      msg.layerSummary &&
                      (msg.layerSummary.original ||
                        msg.layerSummary.interpretation ||
                        msg.layerSummary.aiExplanation);

                    return (
                      <article
                        key={msg.id}
                        data-testid="torah-assistant-message"
                        className="pb-6 border-b border-border last:border-b-0"
                      >
                        {/* Quiet unboxed verification & retrieval metadata row */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground tabular-nums">
                          {msg.verificationStatus && (
                            <span
                              className={
                                msg.verificationStatus === 'verified'
                                  ? 'font-semibold text-[var(--study-accent)]'
                                  : msg.verificationStatus === 'insufficient'
                                    ? 'font-semibold text-destructive'
                                    : 'font-medium text-foreground/80'
                              }
                            >
                              {s.verificationLabels[msg.verificationStatus]}
                            </span>
                          )}
                          {msg.retrievalNotice && (
                            <>
                              {msg.verificationStatus && <span aria-hidden="true">·</span>}
                              <span>{msg.retrievalNotice}</span>
                            </>
                          )}
                          {msg.citations.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCitationMsgId(msg.id);
                                  setSourcesDrawerOpen(true);
                                }}
                                className="hover:text-foreground underline-offset-2 hover:underline cursor-pointer"
                              >
                                {msg.citations.length} {s.sources}
                              </button>
                            </>
                          )}
                        </div>

                        {/* Main answer prose (65–75ch reading measure) */}
                        <div className="mt-3 text-[15px] leading-[1.8] text-foreground whitespace-pre-wrap">
                          {msg.content || (msg.isStreaming ? s.retrievingSources : '')}
                          {msg.isStreaming && (
                            <span className="ms-1 inline-block h-4 w-1.5 align-middle bg-[var(--study-accent)]" />
                          )}
                        </div>

                        {/* Explicit uncertainty notice + optional clarifying question when source verification is incomplete */}
                        {(msg.uncertaintyNote || msg.clarificationQuestion) && (
                          <div
                            data-testid="torah-uncertainty-note"
                            className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs leading-relaxed text-foreground/85"
                          >
                            {msg.uncertaintyNote && (
                              <div>
                                <span className="font-semibold">{s.uncertaintyTitle}: </span>
                                <span>{msg.uncertaintyNote}</span>
                              </div>
                            )}
                            {msg.clarificationQuestion && (
                              <button
                                type="button"
                                data-testid="torah-clarification-question"
                                onClick={() => void handleSubmitQuestion(msg.clarificationQuestion!)}
                                className="mt-2 block text-start text-xs font-medium text-[var(--study-accent)] hover:underline cursor-pointer"
                              >
                                {s.clarificationTitle}: {msg.clarificationQuestion}
                              </button>
                            )}
                          </div>
                        )}

                        {/* 5-category Halachic classification (Din / Minhag / Segulah / Recommended Practice / Disputed) */}
                        {hasRulingBreakdown && (
                          <div
                            data-testid="torah-ruling-breakdown"
                            className="mt-5 border-t border-border/70 pt-4"
                          >
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {s.rulingClassification}
                            </h3>
                            <dl className="mt-2.5 grid gap-3 sm:grid-cols-2 text-xs leading-relaxed">
                              {msg.rulingBreakdown!.din && (
                                <div>
                                  <dt className="font-semibold text-foreground">{s.rulingLabels.din}</dt>
                                  <dd className="mt-0.5 text-muted-foreground">{msg.rulingBreakdown!.din}</dd>
                                </div>
                              )}
                              {msg.rulingBreakdown!.minhag && (
                                <div>
                                  <dt className="font-semibold text-foreground">{s.rulingLabels.minhag}</dt>
                                  <dd className="mt-0.5 text-muted-foreground">{msg.rulingBreakdown!.minhag}</dd>
                                </div>
                              )}
                              {msg.rulingBreakdown!.segulah && (
                                <div>
                                  <dt className="font-semibold text-foreground">{s.rulingLabels.segulah}</dt>
                                  <dd className="mt-0.5 text-muted-foreground">{msg.rulingBreakdown!.segulah}</dd>
                                </div>
                              )}
                              {msg.rulingBreakdown!.practice && (
                                <div>
                                  <dt className="font-semibold text-foreground">{s.rulingLabels.practice}</dt>
                                  <dd className="mt-0.5 text-muted-foreground">{msg.rulingBreakdown!.practice}</dd>
                                </div>
                              )}
                              {msg.rulingBreakdown!.disputed && (
                                <div className="sm:col-span-2 border-t border-border/50 pt-2.5">
                                  <dt className="font-semibold text-[var(--study-accent)]">
                                    {s.rulingLabels.disputed}
                                  </dt>
                                  <dd className="mt-0.5 text-foreground/85">{msg.rulingBreakdown!.disputed}</dd>
                                </div>
                              )}
                              {msg.rulingBreakdown!.historical && (
                                <div className="sm:col-span-2 border-t border-border/50 pt-2.5">
                                  <dt className="font-semibold text-foreground">
                                    {s.historicalLabel}
                                  </dt>
                                  <dd className="mt-0.5 text-muted-foreground">
                                    {msg.rulingBreakdown!.historical}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          </div>
                        )}

                        {/* Deep multi-layer study progression (Tanakh → Responsa) */}
                        {msg.deepStudyLayers && msg.deepStudyLayers.length > 0 && (
                          <div
                            data-testid="torah-deep-study-layers"
                            className="mt-5 border-t border-border/70 pt-4"
                          >
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {s.deepStudyLayersTitle}
                            </h3>
                            <ol className="mt-2.5 space-y-2.5">
                              {msg.deepStudyLayers.map((layerItem, idx) => (
                                <li
                                  key={`${layerItem.layer}-${idx}`}
                                  className="rounded-lg border border-border/70 bg-background/60 p-3 text-xs leading-relaxed"
                                >
                                  <p className="font-semibold text-[var(--study-accent)]">
                                    {s.deepStudyLayerLabels[layerItem.layer]} · {layerItem.title}{' '}
                                    <span className="font-normal text-muted-foreground">
                                      [{layerItem.sourceIds.join(', ')}]
                                    </span>
                                  </p>
                                  <p className="mt-1 text-foreground/90">{layerItem.summary}</p>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {/* Smart Chavruta Teacher evaluation / hint / server-gated expected answer */}
                        {msg.teacherEvaluation && (
                          <TorahTeacherPanel
                            evaluation={msg.teacherEvaluation}
                            strings={s}
                            onAskFollowUp={(q) => void handleSubmitQuestion(q)}
                            onRevealRequest={() => handleRevealTeacherAnswer(msg)}
                            onRevealChange={(rev) =>
                              setRevealedTeacherMsgIds((prev) => ({ ...prev, [msg.id]: rev }))
                            }
                          />
                        )}

                        {/* Two Halachot daily structured lesson cards */}
                        {(msg.mode === 'daily_halachot' || Boolean(msg.dailyHalachot?.length)) &&
                          !msg.isStreaming && (
                            <TwoHalachotCards
                              items={msg.dailyHalachot ?? []}
                              lessonKey={msg.lessonKey ?? activeDailyTopic.lessonKey}
                              topicLabel={msg.lessonTopic ?? activeDailyTopic.labels[lang]}
                              strings={s}
                              canSaveProgress={Boolean(accessToken)}
                              onSaveProgress={(k, topic, count) =>
                                void handleSaveLessonProgress(k, topic, count)
                              }
                              onAskFollowUp={(q) => void handleSubmitQuestion(q)}
                            />
                          )}

                        {/* Structured Sephardic / Ashkenazic / Shared / Disputed opinion cards */}
                        {hasOpinions && msg.opinions && (
                          <TorahOpinionCards
                            opinions={msg.opinions}
                            citations={msg.citations}
                            strings={s}
                            onInspectSources={() => {
                              setActiveCitationMsgId(msg.id);
                              setSourcesDrawerOpen(true);
                            }}
                          />
                        )}

                        {/* Explicit disagreement / conflict disclosure naming authorities */}
                        {hasConflicts && (
                          <div
                            data-testid="torah-conflicts-section"
                            className="mt-5 border-t border-border/70 pt-4"
                          >
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {s.conflictsTitle}
                            </h3>
                            <div className="mt-2.5 divide-y divide-border/60 text-xs leading-relaxed">
                              {msg.conflicts!.map((conflict, idx) => (
                                <div key={`${conflict.topic}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                                  <p className="font-semibold text-foreground">{conflict.topic}</p>
                                  {conflict.authorities.length > 0 && (
                                    <p className="mt-0.5 text-[11.5px] text-[var(--study-accent)]">
                                      {s.conflictAuthorities}: {conflict.authorities.join(' · ')}
                                    </p>
                                  )}
                                  <p className="mt-0.5 text-muted-foreground">{conflict.summary}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 3-layer separation: Original source · Later interpretation · AI explanation */}
                        {hasLayerSummary && (
                          <div
                            data-testid="torah-layer-summary"
                            className="mt-5 border-t border-border/70 pt-4"
                          >
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {s.layerBreakdownTitle}
                            </h3>
                            <dl className="mt-2.5 divide-y divide-border/50 text-xs leading-relaxed">
                              {msg.layerSummary!.original && (
                                <div className="py-2 first:pt-0">
                                  <dt className="font-semibold text-foreground">
                                    {s.sourceLayerOriginal}
                                  </dt>
                                  <dd className="mt-0.5 text-muted-foreground">
                                    {msg.layerSummary!.original}
                                  </dd>
                                </div>
                              )}
                              {msg.layerSummary!.interpretation && (
                                <div className="py-2">
                                  <dt className="font-semibold text-foreground">
                                    {s.sourceLayerInterpretation}
                                  </dt>
                                  <dd className="mt-0.5 text-muted-foreground">
                                    {msg.layerSummary!.interpretation}
                                  </dd>
                                </div>
                              )}
                              {msg.layerSummary!.aiExplanation && (
                                <div className="py-2 last:pb-0">
                                  <dt className="font-semibold text-foreground">
                                    {s.sourceLayerAiExplanation}
                                  </dt>
                                  <dd className="mt-0.5 text-muted-foreground">
                                    {msg.layerSummary!.aiExplanation}
                                  </dd>
                                </div>
                              )}
                            </dl>
                          </div>
                        )}

                        {/* Inline source cards on mobile/when compact */}
                        {msg.citations.length > 0 && (
                          <div className="mt-5 border-t border-border/70 pt-3 lg:hidden">
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {s.sources} ({msg.citations.length})
                            </h3>
                            <div className="mt-1">
                              {msg.citations.map((cit) => (
                                <TorahSourceCard
                                  key={`${msg.id}-${cit.sourceId}`}
                                  citation={cit}
                                  strings={s}
                                  lang={lang}
                                  isSaved={savedRefSet.has(cit.canonicalRef.toLowerCase())}
                                  onSave={(c) => void handleSaveCitation(c)}
                                  onOpenLocalTalmud={onOpenLocalTalmud}
                                  onSpeakHebrew={(audioKey, heText) =>
                                    voice.speakMessage(audioKey, heText, 'he')
                                  }
                                  speakingSourceKey={voice.speakingMessageId}
                                  loadingSourceKey={voice.loadingMessageId}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Copy, read-aloud & follow-up actions */}
                        {!msg.isStreaming && (
                          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs">
                            <button
                              type="button"
                              onClick={() => void handleCopyAnswer(msg)}
                              data-testid={`torah-copy-${msg.id}`}
                              className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-[var(--study-accent)]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedMsgId === msg.id ? s.copied : s.copyAnswer}</span>
                            </button>

                            {(() => {
                              const primaryLang = lang;
                              const isPrimarySpeaking =
                                voice.speakingMessageId === msg.id &&
                                voice.speakingLang === primaryLang;
                              const isPrimaryLoading =
                                voice.loadingMessageId === msg.id &&
                                voice.speakingLang === primaryLang;
                              const hebrewSnippet = /[\u0590-\u05FF]{6,}/.test(msg.content)
                                ? (msg.content.match(/[\u0590-\u05FF][\u0590-\u05FF\s"'״׳.,;:!?()-]{5,}/g) || []).join(' ')
                                : msg.citations
                                    .map((c) => c.heText?.trim() || '')
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .join(' ');
                              const heAudioKey = `${msg.id}-he`;
                              const isHeSpeaking =
                                voice.speakingMessageId === heAudioKey &&
                                voice.speakingLang === 'he';
                              const isHeLoading =
                                voice.loadingMessageId === heAudioKey &&
                                voice.speakingLang === 'he';
                              const primaryLabel =
                                primaryLang === 'ka'
                                  ? s.voiceReadKa
                                  : primaryLang === 'he'
                                    ? s.voiceReadHe
                                    : s.voiceReadAloud;
                              return (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => voice.speakMessage(msg.id, msg.content, primaryLang)}
                                    data-testid={`torah-tts-${msg.id}`}
                                    title={voice.ttsSupported ? s.voiceDependencyNote : s.voiceTtsUnsupported}
                                    className={`inline-flex min-h-[36px] items-center gap-1.5 font-medium cursor-pointer ${
                                      isPrimarySpeaking || isPrimaryLoading
                                        ? 'text-[var(--study-accent)]'
                                        : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                  >
                                    {isPrimarySpeaking ? (
                                      <VolumeX className="w-3.5 h-3.5" />
                                    ) : (
                                      <Volume2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {isPrimaryLoading
                                        ? s.voiceAudioLoading
                                        : isPrimarySpeaking
                                          ? s.voiceStopReading
                                          : primaryLabel}
                                    </span>
                                  </button>

                                  {primaryLang !== 'he' && hebrewSnippet.trim().length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        voice.speakMessage(heAudioKey, hebrewSnippet, 'he')
                                      }
                                      data-testid={`torah-tts-he-${msg.id}`}
                                      title={
                                        voice.ttsSupported
                                          ? s.voiceDependencyNote
                                          : s.voiceTtsUnsupported
                                      }
                                      className={`inline-flex min-h-[36px] items-center gap-1.5 font-medium cursor-pointer ${
                                        isHeSpeaking || isHeLoading
                                          ? 'text-[var(--study-accent)]'
                                          : 'text-muted-foreground hover:text-[var(--study-accent)]'
                                      }`}
                                    >
                                      {isHeSpeaking ? (
                                        <VolumeX className="w-3.5 h-3.5" />
                                      ) : (
                                        <Volume2 className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        {isHeLoading
                                          ? s.voiceAudioLoading
                                          : isHeSpeaking
                                            ? s.voiceStopReading
                                            : s.voiceReadHe}
                                      </span>
                                    </button>
                                  )}

                                  {primaryLang === 'he' && /[\u10A0-\u10FF]{4,}/.test(msg.content) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        voice.speakMessage(`${msg.id}-ka`, msg.content, 'ka')
                                      }
                                      data-testid={`torah-tts-ka-${msg.id}`}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-muted-foreground hover:text-[var(--study-accent)] cursor-pointer"
                                    >
                                      <Volume2 className="w-3.5 h-3.5" />
                                      <span>{s.voiceReadKa}</span>
                                    </button>
                                  )}
                                </>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={() => void handleBookmarkMessage(msg)}
                              data-testid={`torah-bookmark-${msg.id}`}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 font-medium cursor-pointer ${
                                bookmarkedMsgIds[msg.id]
                                  ? 'text-[var(--study-accent)]'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              <span>
                                {bookmarkedMsgIds[msg.id]
                                  ? s.questionBookmarked
                                  : s.bookmarkQuestion}
                              </span>
                            </button>
                          </div>
                        )}

                        {msg.followUps.length > 0 && !msg.isStreaming && (
                          <div className="mt-4 border-t border-border/60 pt-3">
                            <p className="text-[11.5px] font-medium text-muted-foreground">
                              {s.followUpsTitle}
                            </p>
                            <div className="mt-1.5 divide-y divide-border/50">
                              {msg.followUps.map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => void handleSubmitQuestion(f)}
                                  className="block w-full py-2 text-start text-xs text-foreground/85 hover:text-[var(--study-accent)] transition-colors cursor-pointer"
                                >
                                  {f}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Stream / Provider Error */}
              {streamError && (
                <div
                  role="alert"
                  data-testid="torah-error-banner"
                  className="mt-6 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-xs text-foreground"
                >
                  <p className="leading-relaxed">{streamError.message}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {lastFailedQuestion && (
                      <button
                        type="button"
                        onClick={() => void handleSubmitQuestion(lastFailedQuestion)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border bg-card px-3 font-medium hover:bg-muted cursor-pointer"
                      >
                        {s.retry}
                      </button>
                    )}
                    {needsKeySettings && onOpenAiSettings && (
                      <button
                        type="button"
                        onClick={onOpenAiSettings}
                        data-testid="torah-open-key-settings"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-primary px-3 font-semibold text-primary-foreground cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>{s.openKeySettings}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div ref={threadEndRef} className="h-4" />
            </div>
            </div>
          </div>

          {/* 3. FLOATING QUESTION COMPOSER + RESTRAINED STATUS LINE */}
          <div className="shrink-0 pt-2 pb-[max(0.2rem,env(safe-area-inset-bottom))]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmitQuestion();
              }}
              className="w-full"
            >
              {retrievalStatus && (
                <p className="mb-1.5 px-1 text-[11.5px] font-medium text-[#DFC27C]">
                  {retrievalStatus}
                </p>
              )}
              <div
                className={`flex items-center gap-2 rounded-[14px] border px-2 py-1.5 sm:px-2.5 transition-all focus-within:ring-1 focus-within:ring-[#E5C47A]/40 ${
                  isLight
                    ? 'border-[#C69E4B]/60 bg-white shadow-sm focus-within:border-[#B0842A]'
                    : 'border-[#C69E4B]/52 bg-[#0B1019] shadow-[0_8px_28px_rgba(0,0,0,0.42)] focus-within:border-[#E5C47A]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#E5C47A]"
                >
                  <Sparkles className="h-4 w-4" />
                </span>

                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmitQuestion();
                    }
                  }}
                  rows={1}
                  placeholder={mode === 'teacher' ? s.teacherInputPlaceholder : s.inputPlaceholder}
                  data-testid="torah-question-input"
                  className={`max-h-32 min-h-[40px] flex-1 appearance-none resize-none border-0 bg-transparent px-1.5 py-2.5 text-[14px] leading-snug shadow-none ring-0 outline-none focus:border-0 focus:outline-none focus:ring-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                    input ? 'overflow-y-auto' : 'overflow-hidden whitespace-nowrap text-ellipsis'
                  } ${
                    isLight
                      ? 'text-[#1F1B16] placeholder:text-[#7A7061]'
                      : 'text-[#F6EFE0] placeholder:text-[#858B96]'
                  }`}
                />

                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-label={voice.isListening ? s.voiceStop : s.voiceStart}
                  title={
                    voice.sttSupported
                      ? voice.isListening
                        ? s.voiceStop
                        : s.voiceDependencyNote
                      : s.voiceUnsupported
                  }
                  data-testid="torah-voice-btn"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
                    voice.isListening
                      ? 'bg-destructive text-destructive-foreground'
                      : isLight
                        ? 'text-[#7A5915] hover:bg-[#FAF4E4]'
                        : 'text-[#DFC27C] hover:bg-[#161F2C] hover:text-[#F6EFE0]'
                  }`}
                >
                  {voice.isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>

                <span
                  aria-hidden="true"
                  className={`h-5 w-px shrink-0 ${
                    isLight ? 'bg-[#C69E4B]/28' : 'bg-[#C69E4B]/24'
                  }`}
                />

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopStream}
                    aria-label={s.stop}
                    data-testid="torah-stop-btn"
                    className="inline-flex h-9 w-11 items-center justify-center rounded-[10px] border border-[#C69E4B]/40 bg-[#161F2C] text-[#F6EFE0] cursor-pointer shrink-0"
                  >
                    <Square className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    aria-label={s.send}
                    data-testid="torah-send-btn"
                    className="inline-flex h-9 w-12 items-center justify-center rounded-[10px] bg-gradient-to-b from-[#E5C47A] via-[#C69E4B] to-[#A67F31] text-[#090C11] shadow-[0_2px_10px_rgba(198,158,75,0.22)] hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-all"
                  >
                    <Send className={`h-4 w-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                  </button>
                )}
              </div>

              {/* Restrained honest status footer */}
              <div
                className={`mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] ${
                  isLight ? 'text-[#5E5548]' : 'text-[#858B96]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        isOnline ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <span className={isOnline ? (isLight ? 'text-emerald-700' : 'text-emerald-400') : 'text-amber-400'}>
                      {isOnline ? s.statusOnline : s.statusOffline}
                    </span>
                  </span>
                  <span aria-hidden="true" className="opacity-35">|</span>
                  <span className={`inline-flex items-center gap-1 ${isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'}`}>
                    <ShieldCheck className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                    <span>{voice.isListening ? s.voiceListening : s.statusSourceGrounded}</span>
                  </span>
                </div>
                <span className="hidden xl:inline text-[10.5px] opacity-75">
                  {s.disclaimer}
                </span>
              </div>
            </form>
          </div>
          </>
          )}
        </div>

        {/* 4. RIGHT SIDEBAR — MY QUESTIONS ("ჩემი კითხვები") + VERIFIED SOURCES */}
        {(sidebarOpen || sourcesDrawerOpen) && (
          <div
            aria-hidden="true"
            onClick={() => {
              setSidebarOpen(false);
              setSourcesDrawerOpen(false);
            }}
            className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[1px] lg:hidden"
          />
        )}
        <aside
          data-testid="torah-sources-rail"
          data-torah-sidebar-sheet-height={String(Math.round(mobileSidebarSheet.ratio * 100))}
          style={
            {
              '--sheet-h': mobileSidebarSheet.heightCss,
              transition: mobileSidebarSheet.isDragging
                ? 'none'
                : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            } as React.CSSProperties
          }
          className={`${
            sidebarOpen || sourcesDrawerOpen
              ? 'fixed inset-x-0 bottom-0 z-40 flex h-[var(--sheet-h)] max-h-[96dvh] w-full shadow-2xl lg:h-auto lg:max-h-none'
              : 'hidden lg:flex'
          } flex-col lg:static lg:z-0 lg:w-[340px] xl:w-[372px] 2xl:w-[392px] lg:shadow-none shrink-0`}
        >
          <div
            data-testid="torah-history-sidebar"
            className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-2xl lg:rounded-xl border ${
              isLight
                ? 'border-[#C69E4B]/28 bg-white/95'
                : 'border-[#C69E4B]/22 bg-[#0B1019]'
            }`}
          >
            <SheetResizeHandle
              {...mobileSidebarSheet.handleProps}
              data-torah-sidebar-drag-handle="true"
              isDragging={mobileSidebarSheet.isDragging}
              isDark={!isLight}
              label="ისტორიისა და წყაროების პანელის სიმაღლის შეცვლა"
              className="lg:hidden min-h-[34px]"
            />
            {/* Sidebar Header */}
            <div
              className={`flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5 ${
                isLight ? 'border-[#C69E4B]/20' : 'border-[#C69E4B]/18'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <MessageSquare className="h-4 w-4 shrink-0 text-[#E5C47A]" />
                <h2
                  className={`truncate text-[14px] font-semibold ${
                    isLight ? 'text-[#7A5915]' : 'text-[#E5C47A]'
                  }`}
                >
                  {s.myQuestionsTitle}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('history')}
                  title={s.history}
                  aria-label={s.history}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    sidebarTab === 'history'
                      ? 'text-[#E5C47A] bg-[#C69E4B]/14'
                      : 'text-[#B8B2A5] hover:text-[#E5C47A]'
                  }`}
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    setSourcesDrawerOpen(false);
                  }}
                  aria-label={s.close}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#B8B2A5] hover:text-[#F6EFE0] lg:hidden cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Clean editorial underline tabs — ALL labels fit with zero clipping */}
            {(activeCitations.length > 0 || Boolean(accessToken)) && (
              <div
                className={`flex shrink-0 flex-wrap items-center justify-between gap-x-1 border-b px-2.5 ${
                  isLight ? 'border-[#C69E4B]/18' : 'border-[#C69E4B]/14'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSidebarTab('history')}
                  className={`relative shrink-0 border-b-2 px-1 py-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    sidebarTab === 'history'
                      ? isLight
                        ? 'border-[#B0842A] text-[#4E390B] font-semibold'
                        : 'border-[#E5C47A] text-[#E5C47A] font-semibold'
                      : 'border-transparent text-[#858B96] hover:text-[#D8D1C2]'
                  }`}
                >
                  {s.history}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('sources')}
                  className={`relative shrink-0 border-b-2 px-1 py-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                    sidebarTab === 'sources'
                      ? isLight
                        ? 'border-[#B0842A] text-[#4E390B] font-semibold'
                        : 'border-[#E5C47A] text-[#E5C47A] font-semibold'
                      : 'border-transparent text-[#858B96] hover:text-[#D8D1C2]'
                  }`}
                >
                  {s.sources}
                  {activeCitations.length > 0 ? ` (${activeCitations.length})` : ''}
                </button>
                {accessToken && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSidebarTab('saved')}
                      className={`relative shrink-0 border-b-2 px-1 py-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        sidebarTab === 'saved'
                          ? isLight
                            ? 'border-[#B0842A] text-[#4E390B] font-semibold'
                            : 'border-[#E5C47A] text-[#E5C47A] font-semibold'
                          : 'border-transparent text-[#858B96] hover:text-[#D8D1C2]'
                      }`}
                    >
                      {s.savedRefs}
                    </button>
                    <button
                      type="button"
                      data-testid="torah-bookmarks-tab"
                      onClick={() => setSidebarTab('bookmarks')}
                      className={`relative shrink-0 border-b-2 px-1 py-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        sidebarTab === 'bookmarks'
                          ? isLight
                            ? 'border-[#B0842A] text-[#4E390B] font-semibold'
                            : 'border-[#E5C47A] text-[#E5C47A] font-semibold'
                          : 'border-transparent text-[#858B96] hover:text-[#D8D1C2]'
                      }`}
                    >
                      {s.bookmarkedQuestionsTab}
                    </button>
                    <button
                      type="button"
                      data-testid="torah-progress-tab"
                      onClick={() => setSidebarTab('progress')}
                      className={`relative shrink-0 border-b-2 px-1 py-2 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        sidebarTab === 'progress'
                          ? isLight
                            ? 'border-[#B0842A] text-[#4E390B] font-semibold'
                            : 'border-[#E5C47A] text-[#E5C47A] font-semibold'
                          : 'border-transparent text-[#858B96] hover:text-[#D8D1C2]'
                      }`}
                    >
                      {s.progressTab}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Sidebar scrollable body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(198,158,75,0.24)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#C69E4B]/24">
              {sidebarTab === 'sources' && activeCitations.length > 0 ? (
                activeCitations.map((cit) => (
                  <TorahSourceCard
                    key={`rail-${cit.sourceId}`}
                    citation={cit}
                    strings={s}
                    lang={lang}
                    isSaved={savedRefSet.has(cit.canonicalRef.toLowerCase())}
                    onSave={(c) => void handleSaveCitation(c)}
                    onOpenLocalTalmud={onOpenLocalTalmud}
                    onSpeakHebrew={(audioKey, heText) =>
                      voice.speakMessage(audioKey, heText, 'he')
                    }
                    speakingSourceKey={voice.speakingMessageId}
                    loadingSourceKey={voice.loadingMessageId}
                  />
                ))
              ) : !accessToken || (sidebarTab === 'history' && sessions.length === 0) ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-4 text-center">
                  <div className="relative h-28 w-28 sm:h-32 sm:w-32 overflow-hidden">
                    {!emblemImgFailed ? (
                      <img
                        src={torahOpenBookEmblemImg}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setEmblemImgFailed(true)}
                        className={`h-full w-full object-contain ${
                          isLight ? 'brightness-90 contrast-110' : 'mix-blend-lighten scale-110'
                        }`}
                      />
                    ) : (
                      <BookOpen className="mx-auto mt-8 h-14 w-14 text-[#C69E4B]/70" />
                    )}
                  </div>
                  <p
                    className={`mt-4 max-w-[200px] text-[13px] leading-relaxed ${
                      isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'
                    }`}
                  >
                    {s.myQuestionsEmpty}
                  </p>
                  {!accessToken && (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className={`mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors cursor-pointer ${
                        isLight
                          ? 'border-[#B0842A]/55 bg-[#F5ECD4] text-[#4E390B] hover:bg-[#EDE0BC]'
                          : 'border-[#C69E4B]/38 bg-[#101725] text-[#E5C47A] hover:border-[#E5C47A]/70 hover:bg-[#151D2B]'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>{s.signIn}</span>
                    </button>
                  )}
                </div>
              ) : sidebarTab === 'history' ? (
                <div className="space-y-1.5">
                  {sessions.map((item) => (
                    <div
                      key={item.id}
                      className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                        activeSessionId === item.id
                          ? isLight
                            ? 'border-[#B0842A]/55 bg-[#F5ECD4]'
                            : 'border-[#E5C47A]/45 bg-[#151D2B]'
                          : isLight
                            ? 'border-transparent hover:bg-[#FAF4E4]'
                            : 'border-transparent hover:border-[#C69E4B]/22 hover:bg-[#101725]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleLoadSession(item.id)}
                        className="min-w-0 flex-1 text-start cursor-pointer"
                      >
                        <p className={`line-clamp-2 text-[12.5px] font-medium leading-snug ${isLight ? 'text-[#1F1B16]' : 'text-[#F6EFE0]'}`}>
                          {localizeEmbeddedRefsDisplay(item.title, lang)}
                        </p>
                        <p className="mt-1 text-[11px] text-[#858B96] tabular-nums">
                          {s.scopes[item.topicScope]} · {formatShortDate(item.updatedAt, lang)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(item.id)}
                        aria-label={s.deleteSession}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#777D89] hover:text-destructive cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : sidebarTab === 'bookmarks' ? (
                bookmarkedQuestions.length === 0 ? (
                  <p className={`py-8 text-center text-xs ${isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'}`}>
                    {s.emptyBookmarks}
                  </p>
                ) : (
                  <div className="divide-y divide-[#C69E4B]/16">
                    {bookmarkedQuestions.map((b) => (
                      <div key={b.id} className="py-2.5 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveView('chat');
                            setSidebarOpen(false);
                            void handleSubmitQuestion(b.question);
                          }}
                          className="min-w-0 flex-1 text-start cursor-pointer"
                        >
                          <p className={`line-clamp-2 text-[12.5px] font-semibold leading-snug ${isLight ? 'text-[#1F1B16]' : 'text-[#F6EFE0]'}`}>
                            {b.question}
                          </p>
                          {b.canonicalRefs.length > 0 && (
                            <p className={`mt-0.5 truncate text-[11px] ${isLight ? 'text-[#8A6D2F]' : 'text-[#DFC27C]'}`}>
                              {b.canonicalRefs
                                .map((r) => localizeRefDisplay(r, lang))
                                .join(' · ')}
                            </p>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBookmark(b.id)}
                          aria-label={s.removeRef}
                          className="flex h-7 w-7 items-center justify-center rounded text-[#858B96] hover:text-destructive cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : sidebarTab === 'progress' ? (
                lessonProgress.length === 0 ? (
                  <p className={`py-8 text-center text-xs ${isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'}`}>
                    {s.emptyProgress}
                  </p>
                ) : (
                  <div className="divide-y divide-[#C69E4B]/16">
                    {lessonProgress.map((item) => (
                      <div key={item.id} className="py-2.5">
                        <p className={`text-[12.5px] font-semibold ${isLight ? 'text-[#1F1B16]' : 'text-[#F6EFE0]'}`}>
                          {localizeEmbeddedRefsDisplay(item.topic, lang)}
                        </p>
                        <p className={`mt-0.5 text-[11px] tabular-nums ${isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'}`}>
                          {s.dailyCompletedBadge(item.completedHalachot, item.totalHalachot)} ·{' '}
                          {s.levelLabels[item.studyLevel]}
                        </p>
                      </div>
                    ))}
                  </div>
                )
              ) : savedRefs.length === 0 ? (
                <p className={`py-8 text-center text-xs ${isLight ? 'text-[#5E5548]' : 'text-[#B8B2A5]'}`}>
                  {s.emptySaved}
                </p>
              ) : (
                <div className="divide-y divide-[#C69E4B]/16">
                  {savedRefs.map((ref) => {
                    const displayRef = localizeRefDisplay(ref.canonicalRef, lang, ref.label);
                    return (
                      <div key={ref.id} className="py-2.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <SefariaInAppLink
                            sefariaRef={ref.canonicalRef}
                            sourceUrl={ref.sourceUrl || 'https://www.sefaria.org'}
                            label={displayRef}
                            titleKa={displayRef}
                            titleHe={ref.label}
                            contextSnippetHe={ref.heText ?? undefined}
                            externalAriaLabel={s.openExternalSefaria}
                            externalTitle={s.openExternalSefaria}
                            showPrimaryIcon={false}
                            buttonClassName={`min-h-0 text-[12.5px] font-semibold text-start whitespace-normal ${
                              isLight
                                ? 'text-[#1F1B16] hover:text-[#7A5915]'
                                : 'text-[#F6EFE0] hover:text-[#E5C47A]'
                            }`}
                          />
                          <Bookmark className="h-3.5 w-3.5 text-[#DFC27C] shrink-0 mt-0.5" />
                        </div>
                        {ref.heText && (
                          <div className="space-y-1.5">
                            <p
                              dir="rtl"
                              lang="he"
                              className="line-clamp-3 font-serif text-xs leading-relaxed text-[#B8B2A5]"
                            >
                              {ref.heText}
                            </p>
                            <InlineHebrewTranslator
                              text={ref.heText}
                              uiLang={lang}
                              compact
                              testIdPrefix={`saved-ref-translate-${ref.id}`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Subtle sign-out when authenticated */}
            {accessToken && (
              <div className={`shrink-0 border-t px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                isLight ? 'border-[#C69E4B]/18' : 'border-[#C69E4B]/16'
              }`}>
                <span className="truncate text-[11px] text-[#777D89]">{userEmail}</span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[#B8B2A5] hover:text-[#F6EFE0] cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  <span>{s.signOut}</span>
                </button>
              </div>
            )}
          </div>

          {/* Subtle sidebar footer branding matching reference */}
          <div className="mt-2 hidden lg:flex items-center justify-center gap-2.5 text-[11px]">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#C69E4B]/45" aria-hidden="true" />
            <span className={isLight ? 'text-[#8A6D2F] font-medium whitespace-nowrap' : 'text-[#DFC27C]/85 font-medium whitespace-nowrap'}>
              {lang === 'ka' ? 'თორა AI' : lang === 'he' ? 'תורה AI' : 'Torah AI'} · {s.footerTagline}
            </span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#C69E4B]/45" aria-hidden="true" />
          </div>
        </aside>
      </div>

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-[180] -translate-x-1/2 rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium text-foreground shadow-lg"
        >
          {toastMsg}
        </div>
      )}

      <TorahAuthModal
        open={authModalOpen}
        strings={s}
        isRtl={isRtl}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          if (!hasBrowserSupabaseConfig()) return;
          void supabase.auth.getSession().then(({ data }) => {
            if (data.session?.access_token) {
              setAccessToken(data.session.access_token);
              setUserEmail(data.session.user?.email ?? null);
              void refreshAuthedData(data.session.access_token);
            }
          });
        }}
      />
    </section>
  );
};
