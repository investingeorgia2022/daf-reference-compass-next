export type TorahAiLang = 'ka' | 'he' | 'en';

export const TORAH_TOPIC_SCOPES = [
  'all',
  'torah',
  'talmud',
  'halacha',
  'rishonim',
  'acharonim',
  'kabbalah',
] as const;

export type TorahTopicScope = (typeof TORAH_TOPIC_SCOPES)[number];

export type TorahCorpusKind = TorahTopicScope | 'sefaria';

export type TorahTradition = 'sephardic' | 'ashkenazi' | 'general';

export type TorahRulingKind =
  | 'din'
  | 'minhag'
  | 'segulah'
  | 'practice'
  | 'disputed'
  | 'aggadah'
  | 'commentary';

export type TorahSourceLayer = 'original' | 'interpretation';

export type TorahQuoteType = 'direct' | 'paraphrase';

export type TorahVerificationStatus = 'verified' | 'partial' | 'insufficient';

export type TorahProviderPreference = 'auto' | 'gemini' | 'openai';

export type TorahActiveProvider = 'gemini' | 'openai' | 'cloudflare' | 'none';

export const TORAH_STUDY_MODES = [
  'qa',
  'teacher',
  'daily_halachot',
  'deep_study',
  'compare_opinions',
  'structured_study',
] as const;
export type TorahStudyMode = (typeof TORAH_STUDY_MODES)[number];

export const TORAH_STUDY_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type TorahStudyLevel = (typeof TORAH_STUDY_LEVELS)[number];

export type TorahPositionBasis = 'explicit' | 'inferred';

export type TorahDeepStudyLayerKind =
  | 'tanakh'
  | 'mishnah'
  | 'talmud'
  | 'rishonim'
  | 'shulchan_aruch'
  | 'acharonim'
  | 'responsa';

export type TorahStudyEventType =
  | 'lesson_completed'
  | 'answer_correct'
  | 'answer_incorrect'
  | 'topic_studied'
  | 'chavruta_discussion_saved';

export interface RetrievedTorahSource {
  /** Opaque citation identifier passed to the model, e.g. S1, S2 */
  sourceId: string;
  corpus: Exclude<TorahCorpusKind, 'all'>;
  canonicalRef: string;
  heRef?: string | undefined;
  book: string;
  chapter?: string | undefined;
  daf?: string | undefined;
  siman?: string | undefined;
  seif?: string | undefined;
  /** Exact commentary subsection marker (e.g. "ס״ק ה׳", "אות ג׳", "אות י׳"). */
  seifKatan?: string | undefined;
  author?: string | undefined;
  tradition: TorahTradition;
  rulingKind: TorahRulingKind;
  sourceLayer?: TorahSourceLayer | undefined;
  authorityRank?: number | undefined;
  heText?: string | undefined;
  enText?: string | undefined;
  kaText?: string | undefined;
  sourceUrl: string;
  retrievalOrigin: 'pgvector' | 'sefaria';
  score: number;
  localTalmud?: {
    tractateId: string;
    dafId: string;
  } | undefined;
}

export interface VerifiedTorahCitation {
  sourceId: string;
  index: number;
  canonicalRef: string;
  heRef?: string | undefined;
  book: string;
  chapter?: string | undefined;
  daf?: string | undefined;
  siman?: string | undefined;
  seif?: string | undefined;
  /** Exact commentary subsection marker (e.g. "ס״ק ה׳", "אות ג׳", "אות י׳"). */
  seifKatan?: string | undefined;
  author?: string | undefined;
  corpus: Exclude<TorahCorpusKind, 'all'>;
  tradition: TorahTradition;
  rulingKind: TorahRulingKind;
  sourceLayer?: TorahSourceLayer | undefined;
  authorityRank?: number | undefined;
  quoteType: TorahQuoteType;
  quotedText?: string | undefined;
  heText?: string | undefined;
  enText?: string | undefined;
  kaText?: string | undefined;
  excerpt?: string | undefined;
  verified: boolean;
  retrievalOrigin: 'pgvector' | 'sefaria';
  sourceUrl: string;
  localTalmud?: {
    tractateId: string;
    dafId: string;
  } | undefined;
}

export interface TorahOpinionEntry {
  /** Verified author of the retrieved work; distinct from any authority quoted inside it. */
  sourceAuthor?: string | undefined;
  /** Another authority explicitly named in the retrieved passage and text-matched by the validator. */
  reportedAuthority?: string | undefined;
  /** Whether reportedAuthority was found verbatim/normalized in the retrieved passage. */
  reportedAuthorityVerified?: boolean | undefined;
  authority: string;
  workTitle: string;
  location: string;
  originalText?: string | undefined;
  mechaberExcerpt?: string | undefined;
  remaExcerpt?: string | undefined;
  explanation: string;
  basis: TorahPositionBasis;
  attributionStatus?: 'attributed' | 'mixed' | 'uncertain' | 'unverified' | undefined;
  passageComposition?:
    | 'mechaber_only'
    | 'rema_only'
    | 'mixed_mechaber_rema'
    | 'other'
    | 'uncertain'
    | undefined;
  excerptAuthority?: 'mechaber' | 'rema' | 'mixed' | 'other' | undefined;
  sourceIds: string[];
}

export interface TorahTraditionComparison {
  hasDifference: boolean;
  sephardic?: string | undefined;
  sephardicSourceIds?: string[] | undefined;
  sephardicVerified?: boolean | undefined;
  sephardicAttributionStatus?: 'attributed' | 'mixed' | 'uncertain' | 'unverified' | undefined;
  sephardicPassageComposition?:
    | 'mechaber_only'
    | 'rema_only'
    | 'mixed_mechaber_rema'
    | 'other'
    | 'uncertain'
    | undefined;
  ashkenazi?: string | undefined;
  ashkenaziSourceIds?: string[] | undefined;
  ashkenaziVerified?: boolean | undefined;
  ashkenaziAttributionStatus?: 'attributed' | 'mixed' | 'uncertain' | 'unverified' | undefined;
  ashkenaziPassageComposition?:
    | 'mechaber_only'
    | 'rema_only'
    | 'mixed_mechaber_rema'
    | 'other'
    | 'uncertain'
    | undefined;
  sephardicEntries?: TorahOpinionEntry[] | undefined;
  ashkenaziEntries?: TorahOpinionEntry[] | undefined;
  sharedEntries?: TorahOpinionEntry[] | undefined;
  disputedEntries?: TorahOpinionEntry[] | undefined;
  notes?: string | undefined;
}

export interface TorahTeacherEvaluation {
  phase: 'prompt' | 'evaluated';
  studyLevel: TorahStudyLevel;
  isCorrect?: boolean | undefined;
  whatWasCorrect?: string | undefined;
  whatWasIncomplete?: string | undefined;
  hint?: string | undefined;
  fullAnswer?: string | undefined;
  answerRevealed: boolean;
  /** True when an expected answer is stored server-side and omitted until explicitly revealed. */
  hasHiddenAnswer?: boolean | undefined;
  /** Opaque single-use server token allowing guest learners to reveal their own answer. */
  revealToken?: string | undefined;
  followUpQuestion?: string | undefined;
  sourceIds: string[];
}

export interface TorahDailyHalachaItem {
  index: number;
  title: string;
  rulingKind: TorahRulingKind;
  canonicalRef: string;
  originalHebrew?: string | undefined;
  explanation: string;
  practicalImplications?: string | undefined;
  practicalImplicationsBasis?: 'source_based' | 'educational_inference' | undefined;
  practicalImplicationsSourceIds?: string[] | undefined;
  comprehensionQuestion?: string | undefined;
  sourceIds: string[];
}

export interface TorahRulingBreakdown {
  din?: string | undefined;
  dinSourceIds?: string[] | undefined;
  minhag?: string | undefined;
  minhagSourceIds?: string[] | undefined;
  segulah?: string | undefined;
  segulahSourceIds?: string[] | undefined;
  practice?: string | undefined;
  practiceSourceIds?: string[] | undefined;
  disputed?: string | undefined;
  disputedSourceIds?: string[] | undefined;
  historical?: string | undefined;
  historicalSourceIds?: string[] | undefined;
}

export interface TorahDeepStudyLayer {
  layer: TorahDeepStudyLayerKind;
  title: string;
  summary: string;
  sourceIds: string[];
}

export interface TorahStructuredLessonTerm {
  term: string;
  explanation: string;
}

export interface TorahStructuredLessonCommentary {
  authority: string;
  summary: string;
  sourceIds: string[];
}

export interface TorahStructuredLesson {
  topic: string;
  sourceRef?: string | undefined;
  hebrewOriginal?: string | undefined;
  georgianTranslation?: string | undefined;
  difficultTerms: TorahStructuredLessonTerm[];
  commentaries: TorahStructuredLessonCommentary[];
  interpretationComparison?: string | undefined;
  comprehensionQuestion?: string | undefined;
  sourceIds: string[];
}

export interface TorahOpinionConflict {
  topic: string;
  authorities: string[];
  summary: string;
  sourceIds: string[];
}

export interface TorahLayerSummary {
  original?: string | undefined;
  originalSourceIds?: string[] | undefined;
  interpretation?: string | undefined;
  interpretationSourceIds?: string[] | undefined;
  aiExplanation?: string | undefined;
  aiExplanationSourceIds?: string[] | undefined;
}

export interface TorahHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface TorahStructuredAnswer {
  answer: string;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  verificationStatus: TorahVerificationStatus;
  confidenceLabel: 'high' | 'medium' | 'low';
  uncertaintyNote?: string | undefined;
  clarificationQuestion?: string | undefined;
  citations: VerifiedTorahCitation[];
  opinions: TorahTraditionComparison;
  rulingBreakdown: TorahRulingBreakdown;
  conflicts?: TorahOpinionConflict[] | undefined;
  layerSummary?: TorahLayerSummary | undefined;
  teacherEvaluation?: TorahTeacherEvaluation | undefined;
  dailyHalachot?: TorahDailyHalachaItem[] | undefined;
  deepStudyLayers?: TorahDeepStudyLayer[] | undefined;
  structuredLesson?: TorahStructuredLesson | undefined;
  followUps: string[];
  provider: TorahActiveProvider;
  model: string;
  retrievalMeta: {
    pgvectorCount: number;
    sefariaCount: number;
    totalRetrieved: number;
    droppedUnverifiedRefs: string[];
    droppedProseRefs?: string[] | undefined;
  };
}

export interface TorahAiMessageRecord {
  id: string;
  sessionId?: string | undefined;
  role: 'user' | 'assistant';
  content: string;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  lessonKey?: string | undefined;
  lessonTopic?: string | undefined;
  verificationStatus?: TorahVerificationStatus | undefined;
  uncertaintyNote?: string | undefined;
  clarificationQuestion?: string | undefined;
  citations: VerifiedTorahCitation[];
  opinions?: TorahTraditionComparison | undefined;
  rulingBreakdown?: TorahRulingBreakdown | undefined;
  conflicts?: TorahOpinionConflict[] | undefined;
  layerSummary?: TorahLayerSummary | undefined;
  teacherEvaluation?: TorahTeacherEvaluation | undefined;
  dailyHalachot?: TorahDailyHalachaItem[] | undefined;
  deepStudyLayers?: TorahDeepStudyLayer[] | undefined;
  structuredLesson?: TorahStructuredLesson | undefined;
  followUps: string[];
  provider?: string | undefined;
  model?: string | undefined;
  createdAt: string;
  isStreaming?: boolean | undefined;
  retrievalNotice?: string | undefined;
}

export interface TorahAiSessionSummary {
  id: string;
  title: string;
  language: TorahAiLang;
  topicScope: TorahTopicScope;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface TorahSavedReferenceRecord {
  id: string;
  sessionId?: string | null | undefined;
  canonicalRef: string;
  label: string;
  heText?: string | null | undefined;
  excerpt?: string | null | undefined;
  quoteType: TorahQuoteType;
  rulingKind?: TorahRulingKind | null | undefined;
  sourceUrl?: string | null | undefined;
  note?: string | null | undefined;
  createdAt: string;
}

export interface TorahLessonProgressRecord {
  id: string;
  lessonKey: string;
  topic: string;
  mode: TorahStudyMode;
  studyLevel: TorahStudyLevel;
  completedHalachot: number;
  totalHalachot: number;
  lastScore?: number | null | undefined;
  notes?: string | null | undefined;
  updatedAt: string;
}

export interface TorahBookmarkedQuestionRecord {
  id: string;
  sessionId?: string | null | undefined;
  messageId?: string | null | undefined;
  question: string;
  answerSummary: string;
  topicScope: TorahTopicScope;
  mode: TorahStudyMode;
  canonicalRefs: string[];
  note?: string | null | undefined;
  createdAt: string;
}

export interface TorahStudyEventRecord {
  id: string;
  eventType: TorahStudyEventType;
  lessonKey?: string | null | undefined;
  topic: string;
  topicScope: TorahTopicScope;
  mode: TorahStudyMode;
  studyLevel: TorahStudyLevel;
  metadata?: Record<string, unknown> | undefined;
  createdAt: string;
}

export interface TorahRecommendedLesson {
  lessonKey: string;
  title: string;
  scope: TorahTopicScope;
  mode: TorahStudyMode;
  prompt: string;
  reason: string;
}

export interface TorahLearningProfileSummary {
  completedLessonsCount: number;
  inProgressLessonsCount: number;
  streakDays: number;
  topicsStudied: string[];
  correctAnswers: number;
  incorrectAnswers: number;
  accuracyPercent: number | null;
  savedDiscussionsCount: number;
  recommendedLevel: TorahStudyLevel;
  recommendedLessons: TorahRecommendedLesson[];
}

export interface TorahChavrutaHighlight {
  id: string;
  quote: string;
  note?: string | undefined;
  authorName?: string | undefined;
  sourceRef?: string | undefined;
  createdAt: string;
}

export interface TorahChavrutaSavedDiscussionRecord {
  id: string;
  roomId?: string | null | undefined;
  roomTitle: string;
  inviteCode?: string | null | undefined;
  folioLabel?: string | null | undefined;
  sourceRef?: string | null | undefined;
  sourceText?: string | null | undefined;
  highlights: TorahChavrutaHighlight[];
  messages: Array<{ senderName: string; kind: string; text: string; createdAt?: string }>;
  summaryNote?: string | null | undefined;
  createdAt: string;
  updatedAt: string;
}

export type TorahKnowledgeCategory =
  | 'topics'
  | 'books'
  | 'tractates'
  | 'halacha'
  | 'primary'
  | 'commentaries';

export interface TorahKnowledgeNode {
  id: string;
  category: TorahKnowledgeCategory;
  scope: TorahTopicScope;
  canonicalRef: string;
  query: string;
  labels: Record<TorahAiLang, string>;
  description: Record<TorahAiLang, string>;
  localTalmud?: { tractateId: string; dafId: string } | undefined;
  relatedIds: string[];
}

export interface TorahSseRetrievalEvent {
  type: 'retrieval';
  pgvectorCount: number;
  sefariaCount: number;
  totalRetrieved: number;
  sources: Array<{
    sourceId: string;
    canonicalRef: string;
    heRef?: string | undefined;
    corpus: string;
    retrievalOrigin: 'pgvector' | 'sefaria';
  }>;
}

export interface TorahSseDeltaEvent {
  type: 'delta';
  text: string;
}

export interface TorahSseSourcesEvent {
  type: 'sources';
  payload: TorahStructuredAnswer;
  savedSessionId?: string | undefined;
  savedMessageId?: string | undefined;
}

export interface TorahSseErrorEvent {
  type: 'error';
  code: string;
  message: string;
  status: number;
}

export interface TorahSseDoneEvent {
  type: 'done';
}

export type TorahSseEvent =
  | TorahSseRetrievalEvent
  | TorahSseDeltaEvent
  | TorahSseSourcesEvent
  | TorahSseErrorEvent
  | TorahSseDoneEvent;

export function normalizeTorahAiLang(raw?: string | null): TorahAiLang {
  if (raw === 'he') return 'he';
  if (raw === 'en') return 'en';
  return 'ka';
}

export function normalizeTorahTopicScope(raw?: string | null): TorahTopicScope {
  const clean = (raw || '').trim().toLowerCase();
  if ((TORAH_TOPIC_SCOPES as readonly string[]).includes(clean)) {
    return clean as TorahTopicScope;
  }
  return 'all';
}

export function normalizeProviderPreference(raw?: string | null): TorahProviderPreference {
  // Keep legacy provider hints for explicit BYOK callers; the public chat UI exposes only free auto mode.
  if (raw === 'gemini' || raw === 'openai') return raw;
  return 'auto';
}

export function normalizeTorahStudyMode(raw?: string | null): TorahStudyMode {
  const clean = (raw || '').trim().toLowerCase();
  if ((TORAH_STUDY_MODES as readonly string[]).includes(clean)) {
    return clean as TorahStudyMode;
  }
  return 'qa';
}

export function normalizeTorahStudyLevel(raw?: string | null): TorahStudyLevel {
  const clean = (raw || '').trim().toLowerCase();
  if ((TORAH_STUDY_LEVELS as readonly string[]).includes(clean)) {
    return clean as TorahStudyLevel;
  }
  return 'intermediate';
}
