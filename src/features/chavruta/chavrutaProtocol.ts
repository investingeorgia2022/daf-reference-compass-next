// Shared, SDK-free protocol helpers for Chavruta Live:
// - Intent routing (replacing a fixed serial retrieval chain)
// - Claim-level source verification & multi-criteria Sefaria candidate ranking
// - Request/Generation/Sequence guards for race-condition protection
// - Isolated Active Topic / Active Daf Cursor / Conversation History state
// - Work-stage UX statuses & one-shot spoken wait guard
// - Privacy-safe structured observability metrics

export const CHAVRUTA_WORK_STAGES = [
  'idle',
  'thinking',
  'retrieving',
  'verifying',
  'streaming',
  'completed',
  'failed',
  'cancelled',
] as const;

export type ChavrutaWorkStage = (typeof CHAVRUTA_WORK_STAGES)[number];

export type SourceVerificationStatus = 'verified' | 'partially_verified' | 'unverified';

export type ChavrutaIntent =
  | 'active_daf'
  | 'exact_source'
  | 'topic_pivot'
  | 'calendar_halacha'
  | 'halacha'
  | 'general';

export interface ChavrutaIntentDecision {
  intent: ChavrutaIntent;
  requestId: string;
  topicId: string;
  includeActiveDaf: boolean;
  includeHistory: boolean;
  sourcesToConsult: Array<'active_daf' | 'calendar' | 'sefaria_direct' | 'sefaria_search' | 'model_fallback'>;
  prefersEmbeddedSefaria: boolean;
  requiresLocationOrTimezone: boolean;
  reason: string;
  fallbackReason?: string;
}

export interface ChavrutaCursorPayload {
  sessionId: string;
  documentId: string;
  pageId: string;
  lineId?: string;
  section?: string;
  word?: string;
  lineTextHe?: string;
  sequence: number;
  timestamp: number;
  sourceId: string;
}

export interface ChavrutaIsolatedContext {
  activeTopicId: string;
  activeTopicSummary: string;
  activeDafCursor: ChavrutaCursorPayload | null;
  cursorActiveForTopic: boolean;
  conversationHistoryRefCount: number;
}

export interface SefariaSearchCandidate {
  ref: string;
  heRef?: string;
  snippet?: string;
  versionTitle?: string;
  language?: string;
  author?: string;
  categories?: string[];
  url?: string;
}

export interface EvaluatedSefariaCandidate extends SefariaSearchCandidate {
  score: number;
  workMatch: boolean;
  identifierMatch: boolean;
  textOverlap: number;
  hasStableUrl: boolean;
  status: SourceVerificationStatus;
}

export interface CandidateVerificationOutcome {
  decision: 'verified_match' | 'partial_match' | 'ambiguous' | 'no_match';
  selected?: EvaluatedSefariaCandidate;
  candidates: EvaluatedSefariaCandidate[];
  reason: string;
}

export interface VerifiedSourceRecord {
  sourceId: string;
  ref: string;
  heRef?: string;
  url: string;
  workTitle?: string;
  author?: string;
  versionTitle?: string;
  language?: 'he' | 'en' | 'bilingual' | 'unknown';
  originalTextHe?: string;
  originalTextEn?: string;
  retrievedAt: string;
  status: SourceVerificationStatus;
}

export interface VerifiedClaimRecord {
  claimId: string;
  sourceId?: string;
  status: SourceVerificationStatus;
  originalQuote?: string;
  translation?: string;
  explanation?: string;
  versionTitle?: string;
  reason: string;
}

export const DEFAULT_CURSOR_DEBOUNCE_MS = 350;
export const DEFAULT_THINKING_UI_THRESHOLD_MS = 2_000;

let nextReqSeq = 0;

export function createChavrutaRequestId(prefix = 'req'): string {
  nextReqSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${nextReqSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const HEBREW_NIKUD_STRIP_RE = /[\u0591-\u05C7]/g;
const STRIP_PUNCT_RE = /["״׳'’`´.,:;!?()[\]{}<>«»„“—–\-/\\׃׀·•*]+/g;

export function normalizeVerificationText(raw: string): string {
  return raw
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(HEBREW_NIKUD_STRIP_RE, '')
    .replace(STRIP_PUNCT_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenizeNormalized(raw: string): string[] {
  const norm = normalizeVerificationText(raw);
  if (!norm) return [];
  return norm.split(' ').filter((w) => w.length >= 2);
}

const TOPIC_PIVOT_RE =
  /(?:სხვა\s+თემა|სხვა\s+კითხვა|ახალ[ი]?\s+თემა|შეცვალე\s+თემა|არ\s+მინდა\s+ამ\s+თემა|არა\s+ამ\s+დაფ|different\s+topic|another\s+topic|change\s+topic|new\s+topic|unrelated\s+question|forget\s+(?:the|this)\s+(?:daf|page)|נושא\s+אחר|שאלה\s+אחרת|נעבור\s+לנושא|другая\s+тема|другой\s+вопрос|autre\s+sujet|otro\s+tema|anderes\s+thema)/i;

const ACTIVE_DAF_RE =
  /(?:აქედან\s+დაიწყ|ამ\s+ხაზ|ამ\s+სიტყვ|ამ\s+გვერდ|ამ\s+დაფ|მიმდინარე\s+ხაზ|სადაც\s+ვდგავარ|მონიშნულ[ი]?\s+ხაზ|წაიკითხე\s+აქედან|start\s+(?:from\s+)?(?:here|this\s+line)|this\s+line|current\s+line|this\s+page|this\s+daf|from\s+where\s+i\s+am|read\s+from\s+here|מהשורה\s+הזו|מכאן|תתחיל\s+מכאן|השורה\s+הזאת|הדף\s+הזה|с\s+этой\s+строки|начни\s+отсюда|à\s+partir\s+d['’]ici|desde\s+esta\s+línea|ab\s+dieser\s+zeile)/i;

const HISTORY_BACKREF_RE =
  /(?:\b(?:ამაზე|წინა\s+წყარო|წინა\s+პასუხ|როგორც\s+თქვი|that\s+earlier|previous\s+source|what\s+you\s+said|as\s+you\s+mentioned|על\s+זה|המקור\s+הקודם|כמו\s+שאמרת|об\s+этом|предыдущий\s+источник)\b)/i;

const SEFARIA_OPEN_REQUEST_RE =
  /(?:სეფარია|sefaria|ספריא|сефари)/i;

const CALENDAR_QUERY_RE =
  /(?:მარხვ|შაბათ[ზ]?ე\s+უწევს|როდის\s+უწევს|გადაიტან|ტევეთ|თამუზ|თიშრი|ადარ|ნისან|კალენდ|დღესასწაულ|fast\s+day|asara\s+b['’]?tevet|tisha\s+b['’]?av|tzom\s+gedaliah|ta['’]?anit\s+esther|10\s*tevet|17\s*tammuz|17\s*tamuz|9\s*av|13\s*adar|hebrew\s+calendar|sunset|shkia|shkiah|postpone|nidcheh|mukdam|תענית|צום|עשרה\s+בטבת|שבעה\s+עשר\s+בתמוז|תשעה\s+באב|גדליה|אסתר|לוח|נדחה|מוקדם|אדר\s*[אב]|שקיעה|пост|календар)/i;

const HALACHA_QUERY_RE =
  /(?:ჰალახ|დაშვებულია|აკრძალულია|შეიძლება\s+თუ\s+არა|მუთარ|ასურ|ფსაკ|პოსეკ|შულხან\s+ყარუხ|halach|halakh|psak|posek|permitted|forbidden|mutar|assur|shulchan\s+arukh|shulchan\s+aruch|mishnah\s+berurah|הלכה|פסק|פוסק|מותר|אסור|שולחן\s+ערוך|משנה\s+ברורה|галах|разрешено|запрещено)/i;

const EXACT_REF_RE =
  /(?:\b(?:berakhot|berachot|shabbat|eruvin|pesachim|yoma|sukkah|beitzah|rosh\s+hashanah|taanit|megillah|moed\s+katan|chagigah|yevamot|ketubot|nedarim|nazir|sotah|gittin|kiddushin|bava\s+(?:kamma|metzia|batra)|sanhedrin|makkot|shevuot|avodah\s+zarah|horayot|zevachim|menachot|chullin|bekhorot|arakhin|temurah|keritot|meilah|tamid|niddah)\s+\d{1,3}[ab]\b|\b(?:genesis|exodus|leviticus|numbers|deuteronomy|ezekiel|isaiah|jeremiah|psalms|proverbs|shulchan\s+arukh|shulchan\s+aruch|beit\s+yosef|mishneh\s+torah|rambam)\s+[^?!]{1,40}\d)/i;

export function routeChavrutaIntent(
  rawQuery: string,
  options: {
    currentTopicId: string;
    hasActiveDafCursor: boolean;
    cursorActiveForTopic: boolean;
    requestId?: string;
    newTopicIdFactory?: () => string;
  }
): ChavrutaIntentDecision {
  const query = rawQuery.trim();
  const requestId = options.requestId || createChavrutaRequestId('req');
  const prefersEmbeddedSefaria = SEFARIA_OPEN_REQUEST_RE.test(query);
  const referencesHistory = HISTORY_BACKREF_RE.test(query);

  if (TOPIC_PIVOT_RE.test(query)) {
    const newTopicId = options.newTopicIdFactory
      ? options.newTopicIdFactory()
      : createChavrutaRequestId('topic');
    return {
      intent: 'topic_pivot',
      requestId,
      topicId: newTopicId,
      includeActiveDaf: false,
      includeHistory: false,
      sourcesToConsult: prefersEmbeddedSefaria
        ? ['sefaria_direct', 'sefaria_search', 'model_fallback']
        : ['sefaria_search', 'model_fallback'],
      prefersEmbeddedSefaria,
      requiresLocationOrTimezone: CALENDAR_QUERY_RE.test(query),
      reason: 'User explicitly pivoted to a different topic; detaching active daf cursor.',
    };
  }

  if (ACTIVE_DAF_RE.test(query) && options.hasActiveDafCursor) {
    return {
      intent: 'active_daf',
      requestId,
      topicId: options.currentTopicId,
      includeActiveDaf: true,
      includeHistory: referencesHistory,
      sourcesToConsult: prefersEmbeddedSefaria
        ? ['active_daf', 'sefaria_direct']
        : ['active_daf'],
      prefersEmbeddedSefaria,
      requiresLocationOrTimezone: false,
      reason: 'User explicitly pointed to the active daf line/word cursor.',
    };
  }

  if (CALENDAR_QUERY_RE.test(query)) {
    return {
      intent: 'calendar_halacha',
      requestId,
      topicId: options.currentTopicId,
      includeActiveDaf: false,
      includeHistory: referencesHistory,
      sourcesToConsult: ['calendar', 'sefaria_direct', 'sefaria_search', 'model_fallback'],
      prefersEmbeddedSefaria,
      requiresLocationOrTimezone: true,
      reason: 'Calendar/fast-day query routed to deterministic verifier plus primary sources.',
    };
  }

  if (EXACT_REF_RE.test(query) || prefersEmbeddedSefaria) {
    return {
      intent: 'exact_source',
      requestId,
      topicId: options.currentTopicId,
      includeActiveDaf: false,
      includeHistory: referencesHistory,
      sourcesToConsult: ['sefaria_direct', 'sefaria_search', 'model_fallback'],
      prefersEmbeddedSefaria,
      requiresLocationOrTimezone: false,
      reason: 'Explicit citation or Sefaria request routed directly without forcing active daf.',
    };
  }

  if (HALACHA_QUERY_RE.test(query)) {
    return {
      intent: 'halacha',
      requestId,
      topicId: options.currentTopicId,
      includeActiveDaf: options.cursorActiveForTopic && options.hasActiveDafCursor,
      includeHistory: referencesHistory,
      sourcesToConsult: ['sefaria_direct', 'sefaria_search', 'model_fallback'],
      prefersEmbeddedSefaria,
      requiresLocationOrTimezone: false,
      reason: 'Halachic question requires multi-source verification; model memory alone cannot confirm psak.',
    };
  }

  return {
    intent: 'general',
    requestId,
    topicId: options.currentTopicId,
    includeActiveDaf: options.cursorActiveForTopic && options.hasActiveDafCursor && !referencesHistory ? false : false,
    includeHistory: referencesHistory,
    sourcesToConsult: ['model_fallback'],
    prefersEmbeddedSefaria,
    requiresLocationOrTimezone: false,
    reason: 'General conversation/explanation; no unnecessary Sefaria/Calendar calls triggered.',
  };
}

/**
 * Evaluates Sefaria search candidates using 5 explicit criteria instead of blindly trusting sources[0].
 */
export function rankAndVerifySefariaCandidates(
  candidates: readonly SefariaSearchCandidate[],
  params: {
    requestedRef?: string;
    query?: string;
    expectedLanguage?: string;
  }
): CandidateVerificationOutcome {
  if (!candidates || candidates.length === 0) {
    return {
      decision: 'no_match',
      candidates: [],
      reason: 'no_sefaria_candidates',
    };
  }

  const refNorm = normalizeVerificationText(params.requestedRef ?? '');
  const refTokens = tokenizeNormalized(params.requestedRef ?? '');
  const queryTokens = tokenizeNormalized(params.query ?? '');
  const targetTokens = Array.from(new Set([...refTokens, ...queryTokens]));
  const refWorkStem = refNorm.split(/\d/)[0]?.trim() ?? '';

  const evaluated: EvaluatedSefariaCandidate[] = candidates.map((cand) => {
    const candRefNorm = normalizeVerificationText(cand.ref);
    const candHeRefNorm = normalizeVerificationText(cand.heRef ?? '');
    const candSnippetNorm = normalizeVerificationText(cand.snippet ?? '');
    const candUrl = cand.url?.trim() || '';
    const hasStableUrl = /^https:\/\/www\.sefaria\.org\//.test(candUrl);

    const exactRefMatch = Boolean(
      refNorm &&
        (candRefNorm === refNorm ||
          candHeRefNorm === refNorm ||
          candRefNorm.startsWith(`${refNorm} `) ||
          candRefNorm.replace(/\s+/g, '') === refNorm.replace(/\s+/g, ''))
    );

    const workMatch = Boolean(
      exactRefMatch ||
        (refWorkStem && refWorkStem.length >= 3 && (candRefNorm.includes(refWorkStem) || candHeRefNorm.includes(refWorkStem)))
    );

    // Numeric / section / daf identifier match (e.g. "550", "24", "2a", "18b")
    const requestedIds = (params.requestedRef ?? '').match(/\b\d+[ab]?(?::\d+)?\b/gi) ?? [];
    const candRefLower = `${cand.ref} ${cand.heRef ?? ''}`.toLowerCase();
    const identifierMatch =
      requestedIds.length > 0
        ? requestedIds.every((id) => candRefLower.includes(id.toLowerCase()))
        : exactRefMatch;

    let overlapHits = 0;
    const hay = `${candRefNorm} ${candHeRefNorm} ${candSnippetNorm}`;
    for (const tok of targetTokens) {
      if (hay.includes(tok)) overlapHits += 1;
    }
    const textOverlap = targetTokens.length > 0 ? overlapHits / targetTokens.length : 0;

    let score = 0;
    if (exactRefMatch) score += 0.55;
    else if (workMatch) score += 0.25;
    if (identifierMatch && requestedIds.length > 0) score += 0.2;
    score += Math.min(0.35, textOverlap * 0.35);
    if (candSnippetNorm.length > 0) score += 0.05;
    if (hasStableUrl) score += 0.05;
    if (
      params.expectedLanguage &&
      cand.language &&
      cand.language.toLowerCase().startsWith(params.expectedLanguage.toLowerCase())
    ) {
      score += 0.05;
    }
    score = Math.min(1, Number(score.toFixed(3)));

    const status: SourceVerificationStatus =
      exactRefMatch || (workMatch && identifierMatch && textOverlap >= 0.4 && candSnippetNorm.length > 0)
        ? 'verified'
        : workMatch || textOverlap >= 0.45
          ? 'partially_verified'
          : 'unverified';

    return {
      ...cand,
      score,
      workMatch,
      identifierMatch,
      textOverlap: Number(textOverlap.toFixed(3)),
      hasStableUrl,
      status,
    };
  });

  evaluated.sort((a, b) => b.score - a.score);
  const top = evaluated[0]!;
  const second = evaluated[1];

  // Reject blind sources[0] when top candidate is unverified or closely tied with a different work
  if (top.status === 'verified' && (!second || second.score + 0.12 <= top.score || second.ref === top.ref)) {
    return {
      decision: 'verified_match',
      selected: top,
      candidates: evaluated,
      reason: 'verified_work_identifier_and_text_overlap',
    };
  }

  if (second && Math.abs(top.score - second.score) < 0.12 && top.score < 0.85) {
    return {
      decision: 'ambiguous',
      candidates: evaluated.slice(0, 5),
      reason: 'multiple_similar_candidates_require_clarification',
    };
  }

  if (top.status === 'partially_verified') {
    return {
      decision: 'partial_match',
      selected: top,
      candidates: evaluated.slice(0, 5),
      reason: 'work_or_snippet_partial_match_only',
    };
  }

  return {
    decision: 'ambiguous',
    candidates: evaluated.slice(0, 5),
    reason: 'insufficient_verification_score_do_not_blindly_pick_first',
  };
}

/**
 * Verifies that a displayed quote is genuinely supported by a retrieved source excerpt.
 */
export function verifyClaimAgainstSource(
  quote: string,
  sourceText: string | undefined,
  options: { hasWorkMatch: boolean; versionTitle?: string; sourceId?: string; claimId?: string }
): VerifiedClaimRecord {
  const claimId = options.claimId || createChavrutaRequestId('claim');
  const cleanQuote = normalizeVerificationText(quote);
  const cleanSource = normalizeVerificationText(sourceText ?? '');

  if (!cleanQuote || !cleanSource) {
    return {
      claimId,
      ...(options.sourceId ? { sourceId: options.sourceId } : {}),
      status: 'unverified',
      originalQuote: quote,
      ...(options.versionTitle ? { versionTitle: options.versionTitle } : {}),
      reason: 'missing_source_text_or_quote',
    };
  }

  if (cleanSource.includes(cleanQuote)) {
    return {
      claimId,
      ...(options.sourceId ? { sourceId: options.sourceId } : {}),
      status: options.hasWorkMatch ? 'verified' : 'partially_verified',
      originalQuote: quote,
      ...(options.versionTitle ? { versionTitle: options.versionTitle } : {}),
      reason: options.hasWorkMatch
        ? 'exact_verbatim_quote_match'
        : 'quote_found_but_work_identity_unconfirmed',
    };
  }

  const qTokens = tokenizeNormalized(quote);
  if (qTokens.length === 0) {
    return {
      claimId,
      ...(options.sourceId ? { sourceId: options.sourceId } : {}),
      status: 'unverified',
      originalQuote: quote,
      reason: 'empty_normalized_quote_tokens',
    };
  }
  let matched = 0;
  for (const t of qTokens) {
    if (cleanSource.includes(t)) matched += 1;
  }
  const ratio = matched / qTokens.length;
  if (ratio >= 0.7 && options.hasWorkMatch) {
    return {
      claimId,
      ...(options.sourceId ? { sourceId: options.sourceId } : {}),
      status: 'partially_verified',
      originalQuote: quote,
      ...(options.versionTitle ? { versionTitle: options.versionTitle } : {}),
      reason: 'partial_token_overlap_not_exact_verbatim',
    };
  }
  return {
    claimId,
    ...(options.sourceId ? { sourceId: options.sourceId } : {}),
    status: 'unverified',
    originalQuote: quote,
    ...(options.versionTitle ? { versionTitle: options.versionTitle } : {}),
    reason: 'quote_not_supported_by_retrieved_source',
  };
}

/**
 * Race-condition guard using unique requestId + generationId (never timestamp-only).
 */
export class RequestGenerationTracker {
  private generationId = 1;
  private activeRequestId: string | null = null;
  private staleDiscardedCount = 0;

  get currentGenerationId(): number {
    return this.generationId;
  }

  get currentRequestId(): string | null {
    return this.activeRequestId;
  }

  get discardedStaleCount(): number {
    return this.staleDiscardedCount;
  }

  bumpGeneration(): number {
    this.generationId += 1;
    this.activeRequestId = null;
    return this.generationId;
  }

  beginRequest(prefix = 'req'): { requestId: string; generationId: number } {
    const requestId = createChavrutaRequestId(prefix);
    this.activeRequestId = requestId;
    return { requestId, generationId: this.generationId };
  }

  isCommitAllowed(requestId: string, generationId: number): boolean {
    const allowed = generationId === this.generationId && requestId === this.activeRequestId;
    if (!allowed) {
      this.staleDiscardedCount += 1;
    }
    return allowed;
  }

  isGenerationActive(generationId: number): boolean {
    const allowed = generationId === this.generationId;
    if (!allowed) {
      this.staleDiscardedCount += 1;
    }
    return allowed;
  }
}

/**
 * Safe monotonic cursor guard: rejects stale sequence numbers, invalidates on page/doc change,
 * and preserves last confirmed cursor on error.
 */
export class CursorSyncGuard {
  private lastConfirmed: ChavrutaCursorPayload | null = null;
  private nextSequence = 0;

  get current(): ChavrutaCursorPayload | null {
    return this.lastConfirmed;
  }

  allocateSequence(): number {
    this.nextSequence += 1;
    return this.nextSequence;
  }

  acceptCursor(candidate: ChavrutaCursorPayload): { accepted: boolean; reason?: string } {
    if (!candidate.sessionId || !candidate.documentId || !candidate.pageId) {
      return { accepted: false, reason: 'missing_cursor_identifiers' };
    }
    if (this.lastConfirmed) {
      const sameScope =
        this.lastConfirmed.documentId === candidate.documentId &&
        this.lastConfirmed.pageId === candidate.pageId &&
        this.lastConfirmed.sessionId === candidate.sessionId;
      if (sameScope && candidate.sequence <= this.lastConfirmed.sequence) {
        return { accepted: false, reason: 'stale_cursor_sequence' };
      }
      if (!sameScope && candidate.timestamp < this.lastConfirmed.timestamp) {
        return { accepted: false, reason: 'older_scope_cursor' };
      }
    }
    this.lastConfirmed = candidate;
    if (candidate.sequence > this.nextSequence) {
      this.nextSequence = candidate.sequence;
    }
    return { accepted: true };
  }

  invalidateForPageChange(documentId: string, pageId: string): boolean {
    if (!this.lastConfirmed) return false;
    if (this.lastConfirmed.documentId !== documentId || this.lastConfirmed.pageId !== pageId) {
      this.lastConfirmed = null;
      return true;
    }
    return false;
  }

  reset(): void {
    this.lastConfirmed = null;
    this.nextSequence = 0;
  }
}

/**
 * Ensures at most ONE short spoken waiting acknowledgment per requestId,
 * avoiding nagging repetition across multiple tool calls.
 */
export class SpokenWaitGuard {
  private notifiedRequests = new Set<string>();

  shouldEmitSpokenNotice(requestId: string | null | undefined, elapsedMs: number, minDelayMs = DEFAULT_THINKING_UI_THRESHOLD_MS): boolean {
    if (!requestId || elapsedMs < minDelayMs) return false;
    if (this.notifiedRequests.has(requestId)) return false;
    if (this.notifiedRequests.size > 120) {
      const first = this.notifiedRequests.values().next().value;
      if (first) this.notifiedRequests.delete(first);
    }
    this.notifiedRequests.add(requestId);
    return true;
  }

  clearRequest(requestId: string): void {
    this.notifiedRequests.delete(requestId);
  }

  reset(): void {
    this.notifiedRequests.clear();
  }
}

export function getChavrutaWorkStageLabel(stage: ChavrutaWorkStage, lang = 'ka'): string {
  const key = lang.trim().toLowerCase().split(/[-_]/)[0] ?? 'en';
  if (key === 'ka') {
    switch (stage) {
      case 'thinking':
        return 'ვფიქრობ...';
      case 'retrieving':
        return 'ვტვირთავ ტექსტს...';
      case 'verifying':
        return 'ვამოწმებ წყაროს...';
      case 'streaming':
        return 'ვპასუხობ...';
      case 'completed':
        return 'დასრულდა';
      case 'failed':
        return 'ვერ მოხერხდა';
      case 'cancelled':
        return 'გაუქმდა';
      default:
        return '';
    }
  }
  if (key === 'he') {
    switch (stage) {
      case 'thinking':
        return 'חושב...';
      case 'retrieving':
        return 'טוען טקסט...';
      case 'verifying':
        return 'מאמת מקור...';
      case 'streaming':
        return 'משיב...';
      case 'completed':
        return 'הושלם';
      case 'failed':
        return 'נכשל';
      case 'cancelled':
        return 'בוטל';
      default:
        return '';
    }
  }
  switch (stage) {
    case 'thinking':
      return 'Thinking...';
    case 'retrieving':
      return 'Loading source...';
    case 'verifying':
      return 'Verifying source...';
    case 'streaming':
      return 'Responding...';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return '';
  }
}

export interface SafeChavrutaMetricsSnapshot {
  indexBuilds: number;
  lastIndexBuildMs: number;
  highlightSamples: number;
  highlightAvgMs: number;
  highlightP95Ms: number;
  highlightMisses: number;
  sefariaSuccesses: number;
  sefariaTimeouts: number;
  sefariaErrors: number;
  sefariaCacheHits: number;
  staleRequestsDiscarded: number;
  reconnectCount: number;
  sessionErrorCount: number;
}

class ChavrutaTelemetryStore {
  private indexBuilds = 0;
  private lastIndexBuildMs = 0;
  private highlightDurations: number[] = [];
  private highlightMisses = 0;
  private sefariaSuccesses = 0;
  private sefariaTimeouts = 0;
  private sefariaErrors = 0;
  private sefariaCacheHits = 0;
  private staleRequestsDiscarded = 0;
  private reconnectCount = 0;
  private sessionErrorCount = 0;

  recordIndexBuild(durationMs: number): void {
    this.indexBuilds += 1;
    this.lastIndexBuildMs = Number(durationMs.toFixed(2));
  }

  recordHighlight(durationMs: number, matched: boolean): void {
    this.highlightDurations.push(durationMs);
    if (this.highlightDurations.length > 200) {
      this.highlightDurations.shift();
    }
    if (!matched) this.highlightMisses += 1;
  }

  recordSefariaOutcome(outcome: 'success' | 'timeout' | 'error' | 'cache_hit'): void {
    if (outcome === 'success') this.sefariaSuccesses += 1;
    else if (outcome === 'timeout') this.sefariaTimeouts += 1;
    else if (outcome === 'error') this.sefariaErrors += 1;
    else this.sefariaCacheHits += 1;
  }

  recordStaleDiscard(): void {
    this.staleRequestsDiscarded += 1;
  }

  recordReconnect(): void {
    this.reconnectCount += 1;
  }

  recordSessionError(): void {
    this.sessionErrorCount += 1;
  }

  snapshot(): SafeChavrutaMetricsSnapshot {
    const sorted = this.highlightDurations.slice().sort((a, b) => a - b);
    const avg = sorted.length > 0 ? sorted.reduce((s, n) => s + n, 0) / sorted.length : 0;
    const p95Idx = sorted.length > 0 ? Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95)) : 0;
    return {
      indexBuilds: this.indexBuilds,
      lastIndexBuildMs: this.lastIndexBuildMs,
      highlightSamples: sorted.length,
      highlightAvgMs: Number(avg.toFixed(2)),
      highlightP95Ms: Number((sorted[p95Idx] ?? 0).toFixed(2)),
      highlightMisses: this.highlightMisses,
      sefariaSuccesses: this.sefariaSuccesses,
      sefariaTimeouts: this.sefariaTimeouts,
      sefariaErrors: this.sefariaErrors,
      sefariaCacheHits: this.sefariaCacheHits,
      staleRequestsDiscarded: this.staleRequestsDiscarded,
      reconnectCount: this.reconnectCount,
      sessionErrorCount: this.sessionErrorCount,
    };
  }

  reset(): void {
    this.indexBuilds = 0;
    this.lastIndexBuildMs = 0;
    this.highlightDurations = [];
    this.highlightMisses = 0;
    this.sefariaSuccesses = 0;
    this.sefariaTimeouts = 0;
    this.sefariaErrors = 0;
    this.sefariaCacheHits = 0;
    this.staleRequestsDiscarded = 0;
    this.reconnectCount = 0;
    this.sessionErrorCount = 0;
  }
}

export const chavrutaTelemetry = new ChavrutaTelemetryStore();

/**
 * Privacy-safe structured logger: emits ONLY operational metadata (requestId, stage, duration, errorType).
 * Never logs user speech, transcripts, or PII.
 */
export function buildSafeChavrutaLogEntry(entry: {
  requestId?: string;
  stage: string;
  durationMs?: number;
  errorType?: string;
  status?: string;
}): Record<string, string | number> {
  const safe: Record<string, string | number> = {
    scope: 'chavruta-live',
    stage: entry.stage.slice(0, 64),
  };
  if (entry.requestId) safe['requestId'] = entry.requestId.slice(0, 80);
  if (typeof entry.durationMs === 'number' && Number.isFinite(entry.durationMs)) {
    safe['durationMs'] = Math.round(entry.durationMs);
  }
  if (entry.errorType) safe['errorType'] = entry.errorType.slice(0, 64);
  if (entry.status) safe['status'] = entry.status.slice(0, 48);
  return safe;
}
