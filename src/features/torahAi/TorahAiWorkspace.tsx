import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  BookOpen,
  Check,
  Compass,
  Copy,
  History,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  MessageSquare,
  Plus,
  Send,
  Settings,
  Shield,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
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
import { useTorahVoice } from './useTorahVoice';

export interface TorahAiWorkspaceProps {
  initialLang?: string;
  onOpenLocalTalmud?: (tractateId: string, dafId: string) => void;
  onOpenAiSettings?: () => void;
  onClose?: () => void;
}

function normalizeInitialLang(raw?: string): TorahAiLang {
  if (raw === 'he') return 'he';
  if (raw === 'en') return 'en';
  return 'ka';
}

function formatShortDate(iso: string, lang: TorahAiLang): string {
  try {
    const locale = lang === 'he' ? 'he-IL' : lang === 'en' ? 'en-US' : 'ka-GE';
    return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
      new Date(iso),
    );
  } catch {
    return '';
  }
}

export const TorahAiWorkspace: React.FC<TorahAiWorkspaceProps> = ({
  initialLang,
  onOpenLocalTalmud,
  onOpenAiSettings,
  onClose,
}) => {
  const [lang, setLang] = useState<TorahAiLang>(() => normalizeInitialLang(initialLang));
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

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'history' | 'saved' | 'bookmarks' | 'progress'>('history');
  const [sourcesDrawerOpen, setSourcesDrawerOpen] = useState(false);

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
    setIsStreaming(false);
    setRetrievalStatus(null);
  }, []);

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
              setRetrievalStatus(s.sourcesRetrieved(event.pgvectorCount, event.sefariaCount));
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        retrievalNotice: s.sourcesRetrieved(event.pgvectorCount, event.sefariaCount),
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

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="torah-ai-workspace"
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,_rgba(198,158,75,0.11),_transparent_52%),linear-gradient(180deg,#090B10_0%,#07090D_100%)] text-[#F6EFE0] [--background:#07090D] [--card:#0F131B] [--muted:#171B24] [--border:rgba(198,158,75,0.22)] [--input:rgba(198,158,75,0.28)] [--foreground:#F6EFE0] [--muted-foreground:#B7B0A1] [--primary:#C69E4B] [--primary-foreground:#0B0D12] [--study-accent:#DFC27C] [--ring:rgba(223,194,124,0.45)]"
    >
      {/* Sculpted single-row obsidian-gold study toolbar matching app chrome */}
      <div className="sticky top-0 shrink-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#C69E4B]/18 bg-[#0B0E14]/96 px-3 py-1.5 backdrop-blur-2xl sm:px-5">
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            data-testid="torah-history-toggle"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-transparent bg-transparent px-2.5 text-xs font-medium text-[#C9C1B0] hover:border-[#C69E4B]/20 hover:bg-[#C69E4B]/[0.07] hover:text-[#FFF6DC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5 shrink-0 text-[#C69E4B]" />
            <span className="hidden sm:inline">{s.history}</span>
          </button>

          <button
            type="button"
            onClick={handleNewSession}
            data-testid="torah-new-session-btn"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/28 bg-[#151923] px-3 text-xs font-medium text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:bg-[#1D2230] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0 text-[#C69E4B]" />
            <span className="hidden sm:inline">{s.newSession}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView((v) => (v === 'library' ? 'chat' : 'library'))}
            data-testid="torah-library-toggle"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'library'
                ? 'border-[#DFC27C] bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12] shadow-[0_0_16px_rgba(198,158,75,0.28)]'
                : 'border-[#C69E4B]/28 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:bg-[#1D2230]'
            }`}
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{s.knowledgeNavBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView((v) => (v === 'profile' ? 'chat' : 'profile'))}
            data-testid="torah-profile-toggle"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'profile'
                ? 'border-[#DFC27C] bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12] shadow-[0_0_16px_rgba(198,158,75,0.28)]'
                : 'border-[#C69E4B]/28 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:bg-[#1D2230]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{s.profileBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView((v) => (v === 'account' ? 'chat' : 'account'))}
            data-testid="torah-account-toggle"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'account'
                ? 'border-[#DFC27C] bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12] shadow-[0_0_16px_rgba(198,158,75,0.28)]'
                : 'border-[#C69E4B]/28 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:bg-[#1D2230]'
            }`}
          >
            <User className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {lang === 'he' ? 'חשבון' : lang === 'en' ? 'Account' : 'ანგარიში'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView((v) => (v === 'admin' ? 'chat' : 'admin'))}
            data-testid="torah-admin-toggle"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'admin'
                ? 'border-[#DFC27C] bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12] shadow-[0_0_16px_rgba(198,158,75,0.28)]'
                : 'border-[#C69E4B]/28 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:bg-[#1D2230]'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {lang === 'he' ? 'ניהול' : lang === 'en' ? 'Admin' : 'ადმინი'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSourcesDrawerOpen((v) => !v)}
            data-testid="torah-sources-toggle"
            className="inline-flex lg:hidden min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/28 bg-[#151923] px-3 text-xs font-medium text-[#E4CFA3] hover:border-[#DFC27C]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#C69E4B]" />
            <span>
              {s.sources}
              {activeCitations.length > 0 ? ` (${activeCitations.length})` : ''}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {/* Language segmented control */}
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center rounded-full border border-[#C69E4B]/28 bg-[#121620] p-0.5 shrink-0"
          >
            {(['ka', 'he', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                data-testid={`torah-lang-${code}`}
                onClick={() => setLang(code)}
                className={`min-h-[30px] px-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  lang === code
                    ? 'bg-[#C69E4B]/26 text-[#FFF6DC] shadow-[inset_0_0_0_1px_rgba(223,194,124,0.45)]'
                    : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                }`}
              >
                {code === 'ka' ? 'ქარ' : code === 'he' ? 'עב' : 'EN'}
              </button>
            ))}
          </div>

          {/* Provider selector (Gemini / OpenAI / Auto) */}
          <select
            aria-label={s.providerLabel}
            value={providerPref}
            onChange={(e) => setProviderPref(e.target.value as TorahProviderPreference)}
            className="hidden sm:block min-h-[34px] rounded-full border border-[#C69E4B]/28 bg-[#151923] px-3 text-xs text-[#E4CFA3] focus:outline-none focus:ring-2 focus:ring-[#DFC27C]/45 cursor-pointer"
          >
            <option value="auto">{s.providerAuto}</option>
            <option value="gemini">Gemini</option>
            <option value="openai">OpenAI</option>
          </select>

          {accessToken ? (
            <button
              type="button"
              onClick={handleSignOut}
              title={userEmail || s.signOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/28 bg-[#151923] px-3 text-xs font-medium text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:text-[#FFF6DC] cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">{s.signOut}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              data-testid="torah-signin-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#DFC27C]/70 bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-3.5 text-xs font-semibold text-[#0B0D12] shadow-[0_0_16px_rgba(198,158,75,0.22)] hover:brightness-105 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>{s.signIn}</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={s.close}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#C69E4B]/22 bg-[#151923] text-[#E4CFA3] hover:border-[#DFC27C]/60 hover:text-[#FFF6DC] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main 3-zone sculpted layout with independent column scrolling */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1880px] flex-1 items-stretch gap-0 overflow-hidden">
        {/* Start-edge Sidebar: Session History & Saved References */}
        <>
          <aside
            data-testid="torah-history-sidebar"
            className={`${sidebarOpen ? "fixed inset-y-0 end-0 z-40 flex w-[min(20rem,88vw)] shadow-2xl" : "hidden lg:flex"} order-last w-52 xl:w-60 flex-col border-s border-[#C69E4B]/30 bg-[linear-gradient(180deg,#0D1420_0%,#080C13_100%)] p-4 pt-20 lg:static lg:z-0 lg:pt-4 lg:shadow-[-12px_0_36px_rgba(0,0,0,0.28)] shrink-0` }
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#C69E4B]/25 px-1 pb-3">
              <div className="flex items-center gap-2 text-[#E7C77E]">
                <MessageSquare className="h-4 w-4" />
                <span className="text-sm font-semibold">{lang === 'he' ? 'השאלות שלי' : lang === 'en' ? 'My Questions' : 'ჩემი კითხვები'}</span>
              </div>
              <History className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-[#C69E4B]/20 pb-3">
              <div className="inline-flex min-w-0 flex-wrap rounded-xl border border-[#C69E4B]/20 bg-[#090D14]/80 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]">
                <button
                  type="button"
                  onClick={() => setSidebarTab('history')}
                  className={`min-h-[34px] px-2 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sidebarTab === 'history' ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#101116] shadow-[0_2px_12px_rgba(198,158,75,0.22)]' : 'text-[#A9A394] hover:text-[#F6EFE0]'
                  }`}
                >
                  {s.history}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('saved')}
                  className={`min-h-[34px] px-2 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sidebarTab === 'saved' ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#101116] shadow-[0_2px_12px_rgba(198,158,75,0.22)]' : 'text-[#A9A394] hover:text-[#F6EFE0]'
                  }`}
                >
                  {s.savedRefs}
                </button>
                <button
                  type="button"
                  data-testid="torah-bookmarks-tab"
                  onClick={() => setSidebarTab('bookmarks')}
                  className={`min-h-[34px] px-2 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sidebarTab === 'bookmarks' ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#101116] shadow-[0_2px_12px_rgba(198,158,75,0.22)]' : 'text-[#A9A394] hover:text-[#F6EFE0]'
                  }`}
                >
                  {s.bookmarkedQuestionsTab}
                </button>
                <button
                  type="button"
                  data-testid="torah-progress-tab"
                  onClick={() => setSidebarTab('progress')}
                  className={`min-h-[34px] px-2 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    sidebarTab === 'progress' ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#101116] shadow-[0_2px_12px_rgba(198,158,75,0.22)]' : 'text-[#A9A394] hover:text-[#F6EFE0]'
                  }`}
                >
                  {s.progressTab}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label={s.close}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground lg:hidden cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 flex-1 overflow-y-auto space-y-1.5">
              {!accessToken ? (
                <div className="py-6 text-center">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {s.signInPromptBody}
                  </p>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{s.signIn}</span>
                  </button>
                </div>
              ) : sidebarTab === 'history' ? (
                sessions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">{s.emptyHistory}</p>
                ) : (
                  sessions.map((item) => (
                    <div
                      key={item.id}
                      className={`group flex items-center justify-between gap-2 rounded-xl border border-transparent px-2.5 py-2.5 transition-all hover:border-[#C69E4B]/18 ${
                        activeSessionId === item.id ? 'border-[#C69E4B]/35 bg-[#C69E4B]/10 shadow-[inset_2px_0_0_#C69E4B]' : 'hover:bg-[#FFFFFF]/[0.035]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleLoadSession(item.id)}
                        className="min-w-0 flex-1 text-start cursor-pointer"
                      >
                        <p className="truncate text-xs font-semibold text-[#F2E9D5]">{item.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                          {s.scopes[item.topicScope]} · {formatShortDate(item.updatedAt, lang)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(item.id)}
                        aria-label={s.deleteSession}
                        className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )
              ) : sidebarTab === 'bookmarks' ? (
                bookmarkedQuestions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">{s.emptyBookmarks}</p>
                ) : (
                  bookmarkedQuestions.map((b) => (
                    <div key={b.id} className="border-b border-border/70 py-2.5 last:border-b-0 flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveView('chat');
                          setSidebarOpen(false);
                          void handleSubmitQuestion(b.question);
                        }}
                        className="min-w-0 flex-1 text-start cursor-pointer"
                      >
                        <p className="line-clamp-2 text-xs font-semibold text-foreground">{b.question}</p>
                        {b.canonicalRefs.length > 0 && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--study-accent)]">
                            {b.canonicalRefs.join(' · ')}
                          </p>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBookmark(b.id)}
                        aria-label={s.removeRef}
                        className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )
              ) : sidebarTab === 'progress' ? (
                lessonProgress.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">{s.emptyProgress}</p>
                ) : (
                  lessonProgress.map((item) => (
                    <div key={item.id} className="border-b border-border/70 py-2.5 last:border-b-0">
                      <p className="text-xs font-semibold text-foreground">{item.topic}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                        {s.dailyCompletedBadge(item.completedHalachot, item.totalHalachot)} ·{' '}
                        {s.levelLabels[item.studyLevel]}
                      </p>
                    </div>
                  ))
                )
              ) : savedRefs.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">{s.emptySaved}</p>
              ) : (
                savedRefs.map((ref) => (
                  <div key={ref.id} className="border-b border-border/70 py-2.5 last:border-b-0">
                    <div className="flex items-start justify-between gap-2">
                      <a
                        href={ref.sourceUrl || 'https://www.sefaria.org'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-foreground hover:text-[var(--study-accent)]"
                      >
                        {ref.canonicalRef}
                      </a>
                      <Bookmark className="w-3.5 h-3.5 text-[var(--study-accent)] shrink-0 mt-0.5" />
                    </div>
                    {ref.heText && (
                      <p dir="rtl" className="mt-1 line-clamp-2 font-serif text-xs text-muted-foreground">
                        {ref.heText}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        </>

        {/* Center Main Column (Chat | Knowledge Library | Learning Profile) */}
        <div className="order-first flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {activeView === 'library' ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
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
            <div className="min-h-0 flex-1 overflow-y-auto">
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
            <div className="min-h-0 flex-1 overflow-y-auto">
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
            <div className="min-h-0 flex-1 overflow-y-auto">
              <TorahAdminPanel
                lang={lang}
                accessToken={accessToken}
                onClose={() => setActiveView('chat')}
              />
            </div>
          ) : (
          <>
          {/* Learning Mode Switcher */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[#C69E4B]/18 bg-[#0B0E14]/90 px-3 py-2 sm:px-6">
            <div
              role="tablist"
              aria-label="Study mode"
              className="inline-flex items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-[#C69E4B]/24 bg-[#121620] p-0.5 max-w-full"
            >
              {TORAH_STUDY_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  data-testid={`torah-mode-${m}`}
                  onClick={() => setMode(m)}
                  className={`min-h-[32px] rounded-full px-3 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === m
                      ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12] shadow-[0_2px_10px_rgba(198,158,75,0.28)]'
                      : 'text-[#B7B0A1] hover:text-[#FFF6DC]'
                  }`}
                >
                  {s.modeLabels[m]}
                </button>
              ))}
            </div>

            {(mode === 'teacher' || mode === 'structured_study' || mode === 'deep_study') && (
              <div
                data-testid="torah-level-selector"
                className="inline-flex items-center gap-1 rounded-full border border-[#C69E4B]/24 bg-[#121620] p-0.5"
              >
                <span className="sr-only">{s.levelSelectorLabel}</span>
                {TORAH_STUDY_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    data-testid={`torah-level-${lvl}`}
                    onClick={() => setStudyLevel(lvl)}
                    className={`min-h-[30px] rounded-full px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      studyLevel === lvl
                        ? 'bg-[#C69E4B]/25 text-[#FFF6DC]'
                        : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                    }`}
                  >
                    {s.levelLabels[lvl]}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Topic scope selector bar */}
          <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#C69E4B]/16 bg-[#090C11]/70 px-3 py-2 sm:px-6">
            {TORAH_TOPIC_SCOPES.map((item) => (
              <button
                key={item}
                type="button"
                data-testid={`torah-scope-${item}`}
                onClick={() => setScope(item)}
                className={`min-h-[30px] rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  scope === item
                    ? 'border-[#DFC27C]/70 bg-[#C69E4B]/22 text-[#FFF6DC]'
                    : 'border-[#C69E4B]/15 bg-[#121620]/70 text-[#B7B0A1] hover:border-[#C69E4B]/38 hover:text-[#E4CFA3]'
                }`}
              >
                {s.scopes[item]}
              </button>
            ))}
          </div>

          {/* Scrollable editorial conversation thread */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-7 sm:px-8 xl:px-10">
            <div className="mx-auto w-full max-w-6xl">
              {!isOnline && (
                <div
                  role="status"
                  data-testid="torah-offline-banner"
                  className="mb-4 rounded-lg border border-border bg-muted/60 px-4 py-2.5 text-xs text-foreground"
                >
                  {s.offlineNotice}
                </div>
              )}

              {accessToken && !activeSessionId && messages.length > 0 && !guestImportDismissed && (
                <div
                  data-testid="torah-guest-import-banner"
                  className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--study-accent)]/40 bg-card px-4 py-3 text-xs"
                >
                  <p className="text-foreground/90">{s.importGuestPrompt}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isImportingGuest}
                      data-testid="torah-guest-import-btn"
                      onClick={() => void handleImportGuestSession()}
                      className="min-h-[34px] rounded-md bg-primary px-3 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {s.importGuestAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuestImportDismissed(true)}
                      className="min-h-[34px] rounded-md border border-border px-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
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
                <div className="py-6 sm:py-12">
                  {/* Continue Learning quick resume strip */}
                  {accessToken && (sessions.length > 0 || learningProfile.inProgressLessonsCount > 0) && (
                    <div
                      data-testid="torah-continue-learning"
                      className="mb-6 rounded-xl border border-[var(--study-accent)]/35 bg-card p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[var(--study-accent)]">
                          {s.continueLearningTitle}
                        </p>
                        <p className="mt-0.5 truncate text-xs sm:text-sm font-medium text-foreground">
                          {sessions[0]?.title || learningProfile.recommendedLessons[0]?.title}
                        </p>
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
                        className="min-h-[36px] shrink-0 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                      >
                        {s.continueLearningResume}
                      </button>
                    </div>
                  )}

                  <div className="relative mb-5 flex min-h-[19rem] flex-col items-center justify-center gap-3 overflow-hidden rounded-[1.5rem] border border-[#C69E4B]/25 bg-[radial-gradient(ellipse_at_18%_55%,rgba(198,158,75,0.2),transparent_38%),radial-gradient(ellipse_at_50%_0%,rgba(31,45,65,0.52),transparent_68%),linear-gradient(115deg,#0B1019,#090D15_58%,#0A0E16)] px-5 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(223,194,124,0.08)] sm:min-h-[21rem] sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-8">
                    <div className="relative h-44 w-full max-w-[25rem] shrink-0 overflow-hidden rounded-2xl border border-[#C69E4B]/45 bg-[#100E0B] shadow-[0_18px_48px_rgba(0,0,0,0.5)] sm:h-[18.5rem] sm:w-[42%] sm:max-w-none lg:w-[40%]">
                      <img
                        src="https://commons.wikimedia.org/wiki/Special:FilePath/Closeup_of_Torah_Scroll.jpg?width=1200"
                        alt={lang === 'he' ? 'ספר תורה פתוח עם כתב עברי על קלף' : lang === 'en' ? 'Open Sefer Torah with handwritten Hebrew on parchment' : 'გაშლილი სეფერ თორა, ხელნაწერი ებრაული ტექსტით პერგამენტზე'}
                        loading="eager"
                        className="absolute inset-0 h-full w-full object-cover object-center"
                      />
                      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#08090D]/85 via-[#08090D]/10 to-[#08090D]/15" />
                      <div className="absolute inset-x-0 bottom-0 p-3 text-start">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#F0D99D]">
                          {lang === 'he' ? 'ספר התורה' : lang === 'en' ? 'SEFER TORAH' : 'სეფერ თორა'}
                        </p>
                        <p className="mt-1 font-serif text-sm text-[#FFF5DC]">
                          {lang === 'he' ? 'תורת חיים' : lang === 'en' ? 'The living text' : 'ცოცხალი ტექსტი'}
                        </p>
                      </div>
                    </div>
                    <div className="relative z-10 max-w-2xl flex-1 text-center sm:text-start">
                      <p className="mb-2 inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#DFC27C]">
                        <span className="h-px w-6 bg-[#C69E4B]/70" />
                        {lang === 'he' ? 'תורה AI · לימוד מבוסס מקורות' : lang === 'en' ? 'Torah AI · Source-grounded learning' : 'თორა AI · წყაროებზე დაფუძნებული სწავლა'}
                        <span className="h-px w-6 bg-[#C69E4B]/70" />
                      </p>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#C9B98F]">
                        {s.modeLabels[mode]} · {s.scopes[scope]}
                      </p>
                      <div className="mx-auto mt-4 flex w-full max-w-[19rem] items-center justify-center gap-3 text-[#DFC27C] sm:mx-0"><span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#C69E4B]/70"/><span aria-hidden="true" className="text-xl leading-none drop-shadow-[0_0_12px_rgba(223,194,124,0.35)]">✡</span><span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#C69E4B]/70"/></div>
                      <h1 className="mt-3 text-center text-[1.55rem] sm:text-start sm:text-[1.85rem] lg:text-[2.15rem] font-serif font-semibold tracking-tight text-[#E7C77E] text-balance leading-[1.35] drop-shadow-[0_2px_18px_rgba(198,158,75,0.13)]">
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
                                  : s.title}
                      </h1>
                      <p className="mt-3 mx-auto max-w-2xl text-center text-sm leading-[1.9] text-[#D2CCBF] sm:mx-0 sm:text-start sm:text-[15px]">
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
                                  : s.subtitle}
                      </p>
                    </div>
                  </div>

                  {!accessToken && (
                    <p className="mt-3 text-center text-xs text-muted-foreground">{s.guestNotice}</p>
                  )}

                  {mode !== 'daily_halachot' && mode !== 'structured_study' && (
                    <div className="mt-6 grid gap-2.5 sm:grid-cols-1">
                      {(mode === 'teacher' ? TEACHER_STARTER_PROMPTS[lang] : s.starterQuestions).map(
                        (q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void handleSubmitQuestion(q)}
                            className="group flex min-h-[49px] w-full items-center gap-3 rounded-xl border border-white/[0.09] bg-[linear-gradient(145deg,rgba(19,25,36,0.92),rgba(11,15,22,0.94))] px-3 py-2.5 text-start text-[13px] leading-[1.55] text-[#EAE3D5] shadow-[inset_0_1px_0_rgba(255,255,255,0.035)] transition-all hover:border-[#DFC27C]/45 hover:bg-[#171E2A] hover:text-[#FFF6DC] cursor-pointer"
                          >
                            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#C69E4B]/25 bg-[#C69E4B]/10 text-[#DFC27C]">
                              <BookOpen className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">{q}</span>
                            <span aria-hidden="true" className="mt-1 text-[#C69E4B]/70 transition-transform group-hover:translate-x-0.5">↗</span>
                          </button>
                        ),
                      )}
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

                        {/* Evidence-backed differences: avoid labeling every difference a direct contradiction. */}
                        {hasConflicts && (
                          <div
                            data-testid="torah-conflicts-section"
                            className="mt-5 border-t border-border/70 pt-4"
                          >
                            <h3 className="text-xs font-semibold text-muted-foreground">
                              {lang === 'ka'
                                ? 'წყაროებში წარმოდგენილი განსხვავებული პოზიციები'
                                : lang === 'he'
                                  ? 'עמדות שונות המופיעות במקורות'
                                  : 'Distinct positions represented in the sources'}
                            </h3>
                            <div className="mt-2.5 divide-y divide-border/60 text-xs leading-relaxed">
                              {msg.conflicts!.map((conflict, idx) => (
                                <div key={`${conflict.topic}-${idx}`} className="py-3 first:pt-0 last:pb-0">
                                  <p className="font-semibold text-foreground">{conflict.topic}</p>
                                  <p className="mt-1 text-muted-foreground"><span className="font-medium">{lang === 'ka' ? 'AI-ის შეჯამება: ' : lang === 'he' ? 'סיכום AI: ' : 'AI summary: '}</span>{conflict.summary}</p>
                                  {conflict.positions && conflict.positions.length > 0 && (
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                      {conflict.positions.map((position) => (
                                        <div
                                          key={position.sourceId}
                                          className="rounded-lg border border-border/70 bg-background/50 p-3"
                                        >
                                          <p className="font-semibold text-[var(--study-accent)]">
                                            {position.authority}
                                          </p>
                                          <p className="mt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{lang === 'ka' ? 'პოზიციის განმარტება (AI)' : lang === 'he' ? 'הסבר העמדה (AI)' : 'Position summary (AI)'}</p>
                                          <p className="mt-0.5 text-foreground/90">{position.position}</p>
                                          <blockquote className="mt-2 border-s-2 border-[var(--study-accent)]/60 ps-2 text-muted-foreground">
                                            {position.passageExcerpt}
                                          </blockquote>
                                          <p className="mt-2 text-[10px] text-muted-foreground">
                                            {lang === 'ka' ? 'წყაროს ID' : lang === 'he' ? 'מזהה מקור' : 'Source ID'}: {position.sourceId}
                                          </p>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  <p className="mt-2 text-[10.5px] text-muted-foreground">
                                    {lang === 'ka'
                                      ? 'შენიშვნა: განსხვავებული პოზიციები თავისთავად არ ამტკიცებს პირდაპირ წინააღმდეგობას; საჭიროა საკითხის, პირობებისა და კონტექსტის შედარება.'
                                      : lang === 'he'
                                        ? 'הערה: עמדות שונות אינן מוכיחות כשלעצמן סתירה ישירה; יש להשוות את הנושא, התנאים וההקשר.'
                                        : 'Note: distinct positions do not by themselves prove a direct contradiction; the subject, conditions, and context must be compared.'}
                                  </p>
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

          {/* Bottom Composer (cleanly docked at bottom, obsidian-gold capsule styling) */}
          <div className="shrink-0 border-t border-[#C69E4B]/25 bg-[linear-gradient(180deg,rgba(12,15,22,0.98),rgba(7,9,13,1))] px-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur-2xl sm:px-7 sm:pt-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmitQuestion();
              }}
              className="mx-auto w-full max-w-6xl"
            >
              <div className="mb-2 flex items-center justify-between gap-3 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="h-px w-5 shrink-0 bg-[#C69E4B]/65" />
                  <p className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-[#DFC27C]">
                    {lang === 'he' ? 'שאל את הרב' : lang === 'en' ? 'ASK THE TORAH RABBI' : 'ჰკითხე თორას რაბინს'}
                  </p>
                </div>
                <span className="hidden text-[10px] text-[#89877F] sm:inline">
                  {lang === 'he' ? 'Enter לשליחה · Shift+Enter לשורה חדשה' : lang === 'en' ? 'Enter to send · Shift+Enter for a new line' : 'Enter — გაგზავნა · Shift+Enter — ახალი ხაზი'}
                </span>
              </div>
              {retrievalStatus && (
                <p className="mb-2 rounded-lg border border-[#C69E4B]/20 bg-[#C69E4B]/[0.06] px-3 py-2 text-[11.5px] text-[#DFC27C]">{retrievalStatus}</p>
              )}
              <div className="rounded-[1.55rem] border border-[#C69E4B]/55 bg-[linear-gradient(145deg,#171D28_0%,#10151E_55%,#0C1119_100%)] p-2 shadow-[0_18px_50px_rgba(0,0,0,0.46),inset_0_1px_0_rgba(240,217,157,0.12)] transition-all focus-within:border-[#E4CFA3] focus-within:shadow-[0_0_0_3px_rgba(198,158,75,0.13),0_18px_50px_rgba(0,0,0,0.46)]">
                <div className="flex items-end gap-2 sm:gap-3">
                  <div className="flex min-h-[66px] min-w-0 flex-1 items-center">
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSubmitQuestion();
                        }
                      }}
                      rows={2}
                      placeholder={mode === 'teacher' ? s.teacherInputPlaceholder : s.inputPlaceholder}
                      data-testid="torah-question-input"
                      className="max-h-40 min-h-[58px] w-full flex-1 resize-y bg-transparent px-3 py-3 text-[16px] sm:text-[15px] leading-[1.8] text-[#F6EFE0] placeholder:text-[#A09A8C] focus:outline-none"
                    />
                  </div>
                  <div className="mb-1 flex shrink-0 items-center gap-1.5">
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
                      className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${
                        voice.isListening
                          ? 'border-red-400/50 bg-red-500/15 text-red-300'
                          : 'border-[#C69E4B]/25 bg-[#080C12]/60 text-[#D8C69C] hover:border-[#DFC27C]/65 hover:bg-[#C69E4B]/10 hover:text-[#FFF3D0]'
                      }`}
                    >
                      {voice.isListening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
                    </button>
                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={handleStopStream}
                        aria-label={s.stop}
                        data-testid="torah-stop-btn"
                        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#C69E4B]/35 bg-[#171D28] text-[#E4CFA3] hover:bg-[#242B37] cursor-pointer shrink-0"
                      >
                        <Square className="w-[17px] h-[17px]" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!input.trim()}
                        aria-label={s.send}
                        data-testid="torah-send-btn"
                        className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#F0D99D]/70 bg-gradient-to-b from-[#E6CC8D] via-[#C69E4B] to-[#9D742E] text-[#11131A] shadow-[0_5px_16px_rgba(198,158,75,0.25)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer shrink-0"
                      >
                        <Send className="w-[18px] h-[18px]" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between gap-3 border-t border-white/[0.06] px-3 pt-2">
                  <p className="min-w-0 truncate text-[10.5px] text-[#A7A294]">
                    {voice.isListening ? s.voiceListening : s.disclaimer}
                  </p>
                  <span className="hidden shrink-0 text-[10px] tracking-wide text-[#8D8064] sm:inline">
                    {lang === 'he' ? 'מקורות לפני מסקנות' : lang === 'en' ? 'SOURCES BEFORE CONCLUSIONS' : 'წყაროები დასკვნამდე'}
                  </span>
                </div>
              </div>
            </form>
          </div>
          </>
          )}
        </div>

        {/* End-edge Desktop Verification Rail (~32%) */}
        <aside
          data-testid="torah-sources-rail"
          className={`${
            sourcesDrawerOpen ? 'fixed inset-y-0 end-0 z-40 flex shadow-2xl' : 'hidden'
          } w-56 xl:w-[17rem] flex-col border-s border-[#C69E4B]/22 bg-[#0C0F16]/95 p-5 pt-20 lg:static lg:z-0 lg:pt-5 lg:shadow-none shrink-0 overflow-y-auto`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#C69E4B]/20 pb-3">
            <h2 className="text-sm font-semibold text-[#E4CFA3] tabular-nums">
              {s.sources}
              {activeCitations.length > 0 ? ` (${activeCitations.length})` : ''}
            </h2>
            <button
              type="button"
              onClick={() => setSourcesDrawerOpen(false)}
              aria-label={s.close}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground lg:hidden cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 flex-1">
            {activeCitations.length === 0 ? (
              <p className="py-8 text-xs leading-relaxed text-muted-foreground">
                {s.emptySources}
              </p>
            ) : (
              activeCitations.map((cit) => (
                <TorahSourceCard
                  key={`rail-${cit.sourceId}`}
                  citation={cit}
                  strings={s}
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
            )}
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
