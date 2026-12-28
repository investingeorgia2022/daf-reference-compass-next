import { createFileRoute } from '@tanstack/react-router';
import {
  normalizeProviderPreference,
  normalizeTorahAiLang,
  normalizeTorahStudyLevel,
  normalizeTorahStudyMode,
  normalizeTorahTopicScope,
  type TorahHistoryTurn,
  type TorahSseEvent,
  type TorahTopicScope,
  type TorahStructuredAnswer,
} from '@/features/torahAi/torahAiTypes';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import {
  checkTorahGlobalRateLimit,
  getClientIp,
  isValidUuid,
  tryVerifyTorahBearerUser,
} from '@/server/torahAiAuth';
import {
  buildTorahRabbiSystemPrompt,
  resolveTorahProvider,
  streamTorahAiResponse,
  reviewTorahAnswerWithGemini,
  TorahProviderError,
  translateTorahSearchQuery,
  type ResolvedTorahProvider,
} from '@/server/torahAiStream';
import {
  containsLeakedInternalToken,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import {
  buildTorahEvidenceMatrix,
  buildTorahResearchPlan,
  extractCandidateRefs,
  extractTorahResearchQuestions,
  findMissingExplicitTorahRefs,
  hasGeorgianScript,
  mergeTorahRetrievalOutputs,
  retrieveVerifiedTorahSources,
  type RetrievalOutput,
} from '@/server/torahRetrieval';
import {
  consumeGuestTeacherAnswer,
  redactTeacherEvaluationForClient,
} from '@/server/torahTeacherRevealStore';
import {
  checkQuotaAllowance,
  createTorahRequestTraceId,
  loadPlatformSettings,
  loadUserSubscription,
  recordPlatformUsageEvent,
} from '@/server/torahPlatformConfig';
import type { TorahPlanTier } from '@/features/torahAi/torahPlatformTypes';

/** A reviewer pass counts only when it returns a machine-checkable, unanimous claim audit. */
export function hasCompleteIndependentClaimAudit(rawOutput: string): boolean {
  const start = rawOutput.indexOf('[[TORAH_META_JSON]]');
  if (start < 0) return false;
  const bodyStart = start + '[[TORAH_META_JSON]]'.length;
  const end = rawOutput.indexOf('[[/TORAH_META_JSON]]', bodyStart);
  if (end < 0) return false;
  try {
    const metaText = rawOutput.slice(bodyStart, end).replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
    const meta = JSON.parse(metaText) as Record<string, unknown>;
    const audit = meta['claimAudit'];
    if (!audit || typeof audit !== 'object' || Array.isArray(audit)) return false;
    const claims = (audit as Record<string, unknown>)['claims'];
    const evidence = meta['claimEvidence'];
    if (!Array.isArray(claims) || claims.length === 0 || claims.length > 40 || !Array.isArray(evidence) || evidence.length !== claims.length) return false;
    const matchedEvidence = new Set<number>();
    return claims.every((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const claim = item as Record<string, unknown>;
      if (
        claim['status'] !== 'supported' ||
        typeof claim['claim'] !== 'string' || claim['claim'].trim().length < 8 ||
        typeof claim['sourceId'] !== 'string' || !/^S\d+$/i.test(claim['sourceId']) ||
        typeof claim['passageExcerpt'] !== 'string' || claim['passageExcerpt'].trim().length < 12
      ) return false;
      const evidenceIndex = evidence.findIndex((item, index) => {
        if (matchedEvidence.has(index) || !item || typeof item !== 'object' || Array.isArray(item)) return false;
        const rec = item as Record<string, unknown>;
        return typeof rec['claim'] === 'string' &&
          typeof rec['sourceId'] === 'string' &&
          typeof rec['passageExcerpt'] === 'string' &&
          rec['claim'].trim() === claim['claim'].trim() &&
          rec['sourceId'].trim() === claim['sourceId'].trim() &&
          rec['passageExcerpt'].trim() === claim['passageExcerpt'].trim();
      });
      if (evidenceIndex < 0) return false;
      matchedEvidence.add(evidenceIndex);
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * An independent audit is accepted only when every evidence excerpt is an exact,
 * contiguous substring of the retrieved source text identified by that sourceId.
 * This proves provenance, not semantic entailment; the reviewer remains responsible
 * for the separate entailment judgment.
 */
export function hasSourceGroundedIndependentClaimAudit(
  rawOutput: string,
  sources: Array<{ sourceId: string; heText?: string | undefined; enText?: string | undefined; kaText?: string | undefined }>,
): boolean {
  if (!hasCompleteIndependentClaimAudit(rawOutput)) return false;
  const start = rawOutput.indexOf('[[TORAH_META_JSON]]');
  const bodyStart = start + '[[TORAH_META_JSON]]'.length;
  const end = rawOutput.indexOf('[[/TORAH_META_JSON]]', bodyStart);
  try {
    const metaText = rawOutput.slice(bodyStart, end)
      .replace(/^\s*```(?:json)?/i, '')
      .replace(/```\s*$/, '')
      .trim();
    const meta = JSON.parse(metaText) as Record<string, unknown>;
    const audit = meta['claimAudit'] as { claims: Array<Record<string, unknown>> };
    const byId = new Map(sources.map((source) => [source.sourceId.toUpperCase(), source]));
    return audit.claims.every((claim) => {
      const sourceId = String(claim['sourceId']).trim().toUpperCase();
      const excerpt = String(claim['passageExcerpt']).trim();
      const source = byId.get(sourceId);
      if (!source || excerpt.length < 12) return false;
      return [source.heText, source.enText, source.kaText]
        .some((text) => typeof text === 'string' && text.includes(excerpt));
    });
  } catch {
    return false;
  }
}

const MAX_QUESTION_LEN = 4000;
const GUEST_RATE_LIMIT_PER_MIN = 12;
const USER_RATE_LIMIT_PER_MIN = 30;

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(extraHeaders ?? {}),
    },
  });
}

function formatSseEvent(event: TorahSseEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown };
  const code = typeof rec.code === 'string' ? rec.code : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    /column .* does not exist|could not find the .* column/i.test(msg)
  );
}

/**
 * Keeps Smart Chavruta Teacher evaluation turns anchored to the source discussed
 * in the previous turn when the student replies with plain prose lacking an explicit ref.
 */
function buildRetrievalQuery(
  question: string,
  mode: string,
  history: TorahHistoryTurn[],
): string {
  if ((mode !== 'teacher' && mode !== 'structured_study') || history.length === 0) return question;
  const hasExplicitRef =
    /\b(?:Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah|Orach Chayim|Yoreh Deah|Even HaEzer|Choshen Mishpat|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Mishneh Torah|Mishnah|Tur)\b/i.test(
      question,
    );
  if (hasExplicitRef) return question;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (turn?.role === 'user' && turn.content.trim().length > 0) {
      return `${turn.content.slice(0, 220)} ${question}`.slice(0, 500);
    }
  }
  return question;
}

export interface TranslationFallbackDeps {
  retrieve?: typeof retrieveVerifiedTorahSources;
  translate?: typeof translateTorahSearchQuery;
}

/**
 * Runs retrieval first via the glossary/direct-ref/pgvector path. Only when the
 * query is in Georgian without an explicit canonical reference AND the initial
 * pass returns 0 verified sources AND an AI provider is available, requests one
 * concise Hebrew/English search phrase strictly for a second Sefaria search.
 * The translated phrase is NEVER treated as evidence or a citation.
 */
export async function runTorahRetrievalWithTranslationFallback(params: {
  query: string;
  scope: TorahTopicScope;
  maxSources?: number | undefined;
  provider: ResolvedTorahProvider;
  geminiApiKey?: string | undefined;
  runtimeEnv?: unknown;
  signal?: AbortSignal | undefined;
  deps?: TranslationFallbackDeps | undefined;
}): Promise<RetrievalOutput> {
  const retrieveFn = params.deps?.retrieve ?? retrieveVerifiedTorahSources;
  const translateFn = params.deps?.translate ?? translateTorahSearchQuery;

  const initial = await retrieveFn({
    query: params.query,
    scope: params.scope,
    maxSources: params.maxSources ?? 8,
    geminiApiKey: params.geminiApiKey,
    runtimeEnv: params.runtimeEnv,
  });

  if (
    initial.sources.length > 0 ||
    params.signal?.aborted ||
    params.provider.provider === 'none' ||
    !params.provider.apiKey ||
    !hasGeorgianScript(params.query) ||
    extractCandidateRefs(params.query).length > 0
  ) {
    return initial;
  }

  let translatedQuery: string | null = null;
  try {
    translatedQuery = await translateFn({
      provider: params.provider,
      query: params.query,
      scope: params.scope,
      signal: params.signal,
      timeoutMs: 3_500,
    });
  } catch {
    translatedQuery = null;
  }

  if (!translatedQuery || params.signal?.aborted) {
    return initial;
  }

  const retry = await retrieveFn({
    query: params.query,
    scope: params.scope,
    maxSources: params.maxSources ?? 8,
    searchTermsOverride: translatedQuery,
    geminiApiKey: params.geminiApiKey,
    runtimeEnv: params.runtimeEnv,
  });

  return retry.sources.length > 0 ? retry : initial;
}

function sanitizeHistory(raw: unknown): TorahHistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: TorahHistoryTurn[] = [];
  for (const item of raw.slice(-12)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec['role'] === 'assistant' ? 'assistant' : rec['role'] === 'user' ? 'user' : null;
    const content = typeof rec['content'] === 'string' ? rec['content'].trim().slice(0, 3500) : '';
    if (role && content) turns.push({ role, content });
  }
  return turns;
}

/** Strips lines or sentences containing internal prompt/retrieval tokens from live SSE deltas. */
export function filterStreamDeltaText(chunk: string): string {
  if (!chunk || !containsLeakedInternalToken(chunk)) return chunk;
  const keptLines = chunk
    .split('\n')
    .map((line) => {
      if (!containsLeakedInternalToken(line)) return line;
      return line
        .split(/(?<=[.!?।])\s+/)
        .filter((s) => s.trim().length > 0 && !containsLeakedInternalToken(s))
        .join(' ');
    })
    .filter((line) => line.length > 0);
  const rebuilt = keptLines.join('\n');
  return containsLeakedInternalToken(rebuilt) ? '' : rebuilt;
}


/**
 * Hard gate for explicit tradition comparisons. A retrieved passage only counts
 * when the answer actually cites it; merely finding a Sephardic/Ashkenazic work
 * in the retrieval pool is not enough to substantiate the comparison.
 */
export function findMissingRequestedTraditionEvidence(
  question: string,
  sources: Array<{ sourceId: string; canonicalRef: string }>,
  citedSourceIds: string[],
): string[] {
  const asksSephardic = /sephard|sefard|ספרד|סეფარდ|სეფარდ/i.test(question);
  const asksAshkenazi = /ashkenaz|אשכנז|აშკენაზ/i.test(question);
  if (!asksSephardic || !asksAshkenazi) return [];

  const cited = new Set(citedSourceIds.map((id) => id.toUpperCase()));
  const citedRefs = sources
    .filter((source) => cited.has(source.sourceId.toUpperCase()))
    .map((source) => source.canonicalRef.toLowerCase());

  const sephardicAuthorities = [
    { label: 'Yalkut Yosef', pattern: /yalkut\s*yosef|ילקוט\s*יוסף|იალკუტ\s*იოსეფი/i },
    { label: 'Yabia Omer', pattern: /yabia\s*omer|יביע\s*אומר|იაბია\s*ომერი/i },
    { label: 'Yechaveh Daat', pattern: /yechaveh\s*daat|יחוה\s*דעת/i },
    { label: 'Chazon Ovadia', pattern: /chazon\s*ovadia|חזון\s*עובדיה/i },
    { label: 'Kaf HaChaim', pattern: /kaf\s*ha.?chaim|כף\s*החיים/i },
  ];
  const ashkenaziAuthorities = [
    { label: 'Rema', pattern: /\brema\b|רמ״?א|רמא/i },
    { label: 'Mishnah Berurah', pattern: /mishnah\s*berurah|משנה\s*ברורה/i },
    { label: 'Aruch HaShulchan', pattern: /aruch\s*hashulchan|ערוך\s*השולחן/i },
    { label: 'Igrot Moshe', pattern: /igrot\s*moshe|אגרות\s*משה/i },
  ];
  const requestedSephardic = sephardicAuthorities.filter((authority) => authority.pattern.test(question));
  const requestedAshkenazi = ashkenaziAuthorities.filter((authority) => authority.pattern.test(question));
  const contemporarySephardicAuthorities = sephardicAuthorities.filter(
    (authority) => authority.label !== 'Kaf HaChaim',
  );
  const sephardicFound = requestedSephardic.length
    ? requestedSephardic.filter((authority) => citedRefs.some((ref) => authority.pattern.test(ref))).map((authority) => authority.label)
    : citedRefs.some((ref) => contemporarySephardicAuthorities.some((authority) => authority.pattern.test(ref)))
      ? ['contemporary Sephardic authority']
      : [];
  const ashkenaziFound = requestedAshkenazi.length
    ? requestedAshkenazi.filter((authority) => citedRefs.some((ref) => authority.pattern.test(ref))).map((authority) => authority.label)
    : citedRefs.some((ref) => ashkenaziAuthorities.some((authority) => authority.pattern.test(ref)))
      ? ['Ashkenazic authority']
      : [];
  const missing = [
    ...requestedSephardic.filter((authority) => !sephardicFound.includes(authority.label)).map((authority) => authority.label),
    ...requestedAshkenazi.filter((authority) => !ashkenaziFound.includes(authority.label)).map((authority) => authority.label),
  ];
  if (!requestedSephardic.length && !sephardicFound.length) missing.push('a cited contemporary Sephardic authority');
  if (!requestedAshkenazi.length && !ashkenaziFound.length) missing.push('a cited Ashkenazic authority');
  return [...new Set(missing)];
}

/** A retrieved citation is not proof that every halachic claim was independently checked. */
export function applyIndependentReviewGate(
  answer: TorahStructuredAnswer,
  independentReviewCompleted: boolean,
  lang: 'ka' | 'he' | 'en',
): TorahStructuredAnswer {
  if (independentReviewCompleted || answer.verificationStatus !== 'verified') return answer;
  const note = lang === 'he'
    ? 'המקורות וההפניות נבדקו מול המאגר, אך לא הושלמה ביקורת הלכתית עצמאית של הטענות. לכן התשובה מסומנת כאימות חלקי.'
    : lang === 'en'
      ? 'The source references were matched to retrieved passages, but an independent review of the halachic claims was not completed. This answer is therefore marked as partially verified.'
      : 'წყაროებისა და მითითებების შესაბამისობა მოძიებულ ტექსტებთან შემოწმდა, თუმცა ჰალახური მტკიცებების დამოუკიდებელი გადახედვა არ დასრულებულა. ამიტომ პასუხი ნაწილობრივ გადამოწმებულად ინიშნება.';
  return {
    ...answer,
    verificationStatus: 'partial',
    confidenceLabel: 'medium',
    uncertaintyNote: note,
  };
}

export interface TorahAskPostDeps {
  /** Test seam for deterministic retrieval integration tests; production uses the verified retrieval pipeline. */
  retrieve?: typeof runTorahRetrievalWithTranslationFallback;
  /** Test seam for deterministic provider integration tests; production uses the configured AI provider stream. */
  stream?: typeof streamTorahAiResponse;
}

export async function handleTorahAskPost(
  request: Request,
  deps: TorahAskPostDeps = {},
): Promise<Response> {
  const retrieveSources = deps.retrieve ?? runTorahRetrievalWithTranslationFallback;
  const streamResponse = deps.stream ?? streamTorahAiResponse;
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);

  if (!isAllowedRequestOrigin(request, runtimeEnv)) {
    return jsonResponse(
      { error: 'origin_forbidden', message: 'Request origin is not permitted.' },
      403,
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_json', message: 'Expected a JSON object body.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_json', message: 'Invalid JSON request body.' }, 400);
  }

  if (body['action'] === 'reveal_teacher_answer') {
    const rateKey = `torah:reveal:ip:${getClientIp(request)}`;
    const limit = await checkTorahGlobalRateLimit(rateKey, 20, 60_000, runtimeEnv);
    if (!limit.allowed) {
      return jsonResponse(
        { error: 'rate_limited', message: 'Too many reveal requests. Please wait.' },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
    const revealToken = typeof body['revealToken'] === 'string' ? body['revealToken'].trim() : '';
    if (!revealToken || revealToken.length > 128) {
      return jsonResponse(
        { error: 'invalid_reveal_token', message: 'Valid revealToken is required.' },
        400,
      );
    }
    const fullAnswer = consumeGuestTeacherAnswer(revealToken);
    if (!fullAnswer) {
      return jsonResponse(
        {
          error: 'reveal_unavailable',
          message: 'Expected answer expired or has already been revealed.',
        },
        404,
      );
    }
    return jsonResponse({ ok: true, fullAnswer });
  }

  const question =
    typeof body['question'] === 'string' ? body['question'].trim().slice(0, MAX_QUESTION_LEN) : '';
  if (!question) {
    return jsonResponse(
      { error: 'missing_question', message: 'Please enter a Torah study question.' },
      400,
    );
  }

  const lang = normalizeTorahAiLang(typeof body['lang'] === 'string' ? body['lang'] : 'ka');
  const scope = normalizeTorahTopicScope(typeof body['scope'] === 'string' ? body['scope'] : 'all');
  const mode = normalizeTorahStudyMode(typeof body['mode'] === 'string' ? body['mode'] : 'qa');
  const studyLevel = normalizeTorahStudyLevel(
    typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
  );
  const revealAnswer = body['revealAnswer'] === true;
  const lessonTopic =
    typeof body['lessonTopic'] === 'string' ? body['lessonTopic'].trim().slice(0, 120) : undefined;
  const providerPref = normalizeProviderPreference(
    typeof body['provider'] === 'string' ? body['provider'] : 'auto',
  );
  const history = sanitizeHistory(body['history']);
  const requestedSessionId =
    typeof body['sessionId'] === 'string' && isValidUuid(body['sessionId'])
      ? body['sessionId'].trim()
      : undefined;

  const requestId = createTorahRequestTraceId();
  const requestStartMs = Date.now();
  const authorizationHeader = (request.headers.get('authorization') || '').trim();
  const authedUser = await tryVerifyTorahBearerUser(request, runtimeEnv);
  // Guests may omit Authorization, but a supplied invalid/expired credential must
  // never be downgraded to guest access or consume the guest quota.
  if (authorizationHeader && !authedUser) {
    return jsonResponse(
      { error: 'unauthorized', message: 'Session expired or invalid. Please sign in again.' },
      401,
      { 'x-request-id': requestId },
    );
  }
  const subjectKey = authedUser ? `user:${authedUser.userId}` : `guest:${getClientIp(request)}`;
  const rateKey = authedUser ? `torah:user:${authedUser.userId}` : `torah:ip:${getClientIp(request)}`;
  const rateLimit = await checkTorahGlobalRateLimit(
    rateKey,
    authedUser ? USER_RATE_LIMIT_PER_MIN : GUEST_RATE_LIMIT_PER_MIN,
    60_000,
    runtimeEnv,
  );
  if (!rateLimit.allowed) {
    return jsonResponse(
      {
        error: 'rate_limited',
        requestId,
        message: 'Too many requests. Please wait before asking another question.',
      },
      429,
      { 'Retry-After': String(rateLimit.retryAfterSec), 'x-request-id': requestId },
    );
  }

  // Server-side plan & quota enforcement (never trusts client-supplied plan)
  const subscription = authedUser
    ? await loadUserSubscription(authedUser.userId, authedUser.supabase, runtimeEnv)
    : null;
  const effectivePlan: TorahPlanTier = subscription ? subscription.entitlements.plan : 'guest';
  const quotaCheck = await checkQuotaAllowance({
    subjectKey,
    plan: effectivePlan,
    mode,
    runtimeEnv,
  });
  if (!quotaCheck.allowed && quotaCheck.action === 'block') {
    void recordPlatformUsageEvent({
      requestId,
      userId: authedUser?.userId ?? null,
      subjectKey,
      plan: effectivePlan,
      mode,
      provider: 'none',
      status: 'quota_blocked',
      errorCode: quotaCheck.reason ?? 'quota_exceeded',
      runtimeEnv,
    });
    return jsonResponse(
      {
        error: 'quota_exceeded',
        code: 'quota_exceeded',
        reason: quotaCheck.reason,
        requestId,
        enforcementScope: quotaCheck.summary.enforcementScope,
        message:
          'Your usage quota has been reached for this period. Please try again later or upgrade your plan.',
      },
      429,
      { 'x-request-id': requestId },
    );
  }

  const platformSettings = await loadPlatformSettings(runtimeEnv);
  // In automatic mode, use the strongest configured OpenAI reasoning model as
  // the Torah research author. Gemini remains the independent reviewer/fallback.
  // Explicit user provider choices are still respected.
  const resolvedPref =
    providerPref === 'auto'
      ? platformSettings.openaiEnabled
        ? 'openai'
        : platformSettings.geminiEnabled
          ? 'gemini'
          : platformSettings.defaultProvider
      : providerPref;
  const configuredOpenAiModel =
    platformSettings.openaiModel === 'gpt-4o-mini' || platformSettings.openaiModel === 'gpt-4o'
      ? 'gpt-6.3-astra'
      : platformSettings.openaiModel;
  let provider = resolveTorahProvider(request, resolvedPref, runtimeEnv, configuredOpenAiModel);
  if (providerPref === 'auto' && provider.provider === 'gemini' && provider.source === 'system') {
    provider = { ...provider, model: 'gemini-4-argon' };
  }
  // Honor admin provider disable flags when credentials are present
  if (
    (provider.provider === 'gemini' && !platformSettings.geminiEnabled) ||
    (provider.provider === 'openai' && !platformSettings.openaiEnabled)
  ) {
    const fallback = platformSettings.fallbackProvider;
    const canFallback =
      fallback !== 'none' &&
      fallback !== provider.provider &&
      ((fallback === 'gemini' && platformSettings.geminiEnabled) ||
        (fallback === 'openai' && platformSettings.openaiEnabled));
    provider = canFallback
      ? resolveTorahProvider(request, fallback, runtimeEnv, configuredOpenAiModel)
      : { provider: 'none', apiKey: '', source: 'none', model: '' };
  }
  if (provider.provider === 'none') {
    return jsonResponse(
      {
        error: 'missing_key',
        code: 'missing_key',
        requestId,
        message:
          'No AI provider key is configured on the server. Add GEMINI_API_KEY (or OPENAI_API_KEY) or enter your own API key in Settings.',
      },
      503,
      { 'x-request-id': requestId },
    );
  }

  let runtimeFallbackProvider: ResolvedTorahProvider | undefined;
  const fallbackName =
    platformSettings.fallbackProvider === provider.provider
      ? provider.provider === 'openai' ? 'gemini' : 'openai'
      : platformSettings.fallbackProvider;
  if (
    providerPref === 'auto' &&
    provider.source !== 'byok' &&
    fallbackName !== 'none' &&
    fallbackName !== provider.provider &&
    ((fallbackName === 'gemini' && platformSettings.geminiEnabled) ||
      (fallbackName === 'openai' && platformSettings.openaiEnabled))
  ) {
    const candidate = resolveTorahProvider(request, fallbackName, runtimeEnv, platformSettings.openaiModel);
    if (
      candidate.provider !== 'none' &&
      candidate.provider !== provider.provider &&
      candidate.apiKey
    ) {
      runtimeFallbackProvider =
        candidate.provider === 'gemini' && candidate.source === 'system'
          ? { ...candidate, model: 'gemini-4-argon' }
          : candidate;
    }
  }

  // Use a Gemini key for semantic embeddings when available
  const embeddingKey = provider.provider === 'gemini' ? provider.apiKey : undefined;

  const encoder = new TextEncoder();
  const streamAbort = new AbortController();
  const onRequestAbort = () => streamAbort.abort();
  request.signal.addEventListener('abort', onRequestAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      streamAbort.abort();
    },
    async start(controller) {
      const send = (evt: TorahSseEvent) => {
        if (streamAbort.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(formatSseEvent(evt)));
        } catch {
          streamAbort.abort();
        }
      };

      try {
        // 1. Retrieval-first pass (Supabase pgvector + live Sefaria fallback + Georgian translation fallback)
        const retrievalQuery = buildRetrievalQuery(question, mode, history);
        const researchQueries = extractTorahResearchQuestions(retrievalQuery, 5);
        const retrievalPasses = await Promise.all(
          researchQueries.map((researchQuery) =>
            retrieveSources({
              query: researchQuery,
              scope,
              maxSources: 6,
              provider,
              geminiApiKey: embeddingKey,
              runtimeEnv,
              signal: streamAbort.signal,
            }),
          ),
        );
        const retrieval = mergeTorahRetrievalOutputs(retrievalPasses, 18);
        if (streamAbort.signal.aborted) return;

        send({
          type: 'retrieval',
          pgvectorCount: retrieval.pgvectorCount,
          sefariaCount: retrieval.sefariaCount,
          totalRetrieved: retrieval.sources.length,
          sources: retrieval.sources.map((s) => ({
            sourceId: s.sourceId,
            canonicalRef: s.canonicalRef,
            heRef: s.heRef,
            corpus: s.corpus,
            retrievalOrigin: s.retrievalOrigin,
          })),
        });

        const researchPlan = [
          ...buildTorahResearchPlan(question),
          ...buildTorahEvidenceMatrix(researchQueries, retrievalPasses, retrieval),
        ];
        const systemPrompt = buildTorahRabbiSystemPrompt({
          lang,
          scope,
          mode,
          studyLevel,
          revealAnswer,
          lessonTopic,
          researchPlan,
          retrievedSources: retrieval.sources,
        });

        let activeProvider = provider.provider;
        let selectedModel = provider.model;
        let fullRawOutput = '';

        // Buffer model output until deterministic citation/source validation finishes.
        // Never stream unvalidated model prose to the learner.
        for await (const chunk of streamResponse({
          provider,
          fallbackProvider: runtimeFallbackProvider,
          systemPrompt,
          history,
          question,
          signal: streamAbort.signal,
          onModelSelected: (m) => {
            selectedModel = m;
          },
          onProviderSelected: (prov, m) => {
            activeProvider = prov;
            selectedModel = m;
          },
        })) {
          if (streamAbort.signal.aborted) return;
          fullRawOutput += chunk;
        }
        if (streamAbort.signal.aborted) return;

        let independentReviewCompleted = false;
        // A separate Gemini Pro pass audits GPT's complete draft against the
        // exact retrieved passages. If the reviewer is unavailable, keep the
        // GPT draft and let the deterministic validator fail closed as usual.
        if (activeProvider === 'openai' && platformSettings.geminiEnabled && fullRawOutput) {
          const reviewedOutput = await reviewTorahAnswerWithGemini({
            request,
            runtimeEnv,
            question,
            draft: fullRawOutput,
            retrievedSources: retrieval.sources,
            signal: streamAbort.signal,
          });
          if (reviewedOutput && !streamAbort.signal.aborted) {
            fullRawOutput = reviewedOutput;
            independentReviewCompleted = hasSourceGroundedIndependentClaimAudit(reviewedOutput, retrieval.sources);
          }
        }
        if (streamAbort.signal.aborted) return;

        const validated = applyIndependentReviewGate(
          validateAndBuildTorahAnswer({
            rawOutput: fullRawOutput,
            retrievedSources: retrieval.sources,
            lang,
            mode,
            studyLevel,
            revealAnswer,
            provider: activeProvider,
            model: selectedModel,
            pgvectorCount: retrieval.pgvectorCount,
            sefariaCount: retrieval.sefariaCount,
          }),
          independentReviewCompleted,
          lang,
        );

        // Explicitly requested source coverage is a hard gate: never issue a substantive
        // ruling when even one named citation was not retrieved at its exact reference.
        const missingExplicitRefs = findMissingExplicitTorahRefs(question, retrieval.sources);
        const missingTraditionEvidence = findMissingRequestedTraditionEvidence(
          question,
          retrieval.sources,
          validated.citations.map((citation) => citation.sourceId),
        );
        const missingEvidence = [...missingExplicitRefs, ...missingTraditionEvidence];
        if (missingEvidence.length > 0) {
          const missingList = missingEvidence.join(', ');
          const coverageNote =
            lang === 'he'
              ? `לא ניתן לתת מסקנה הלכתית מלאה: המקורות המבוקשים הבאים לא אותרו במדויק: ${missingList}. יש להשלים את המקורות לפני קביעת ההלכה.`
              : lang === 'en'
                ? `A complete halachic conclusion cannot be given: these explicitly requested sources were not retrieved at their exact references: ${missingList}. Retrieve and verify them before reaching a ruling.`
                : `სრული ჰალახური დასკვნა ვერ გაიცემა: ზუსტად ვერ მოიძებნა მოთხოვნილი წყარო(ები): ${missingList}. დასკვნამდე აუცილებელია ამ მონაკვეთების მოძიება და გადამოწმება.`;
          validated.answer = coverageNote;
          validated.verificationStatus = 'insufficient';
          validated.confidenceLabel = 'low';
          validated.uncertaintyNote = coverageNote;
          validated.clarificationQuestion =
            lang === 'he'
              ? 'האם תרצה להמשיך לאחר איתור המקורות החסרים?'
              : lang === 'en'
                ? 'Would you like to continue once the missing sources are retrieved?'
                : 'გსურთ გაგრძელება მას შემდეგ, რაც დაკარგული წყაროები მოიძებნება?';
        }

        // Emit only the validator-approved answer, never the raw provider stream.
        if (validated.answer) {
          send({ type: 'delta', text: validated.answer });
        }

        // 4. Optional authenticated persistence under PostgreSQL RLS
        let savedSessionId: string | undefined = requestedSessionId;
        let savedMessageId: string | undefined;

        if (authedUser && !streamAbort.signal.aborted) {
          try {
            if (savedSessionId) {
              // Confirm requested sessionId belongs to the authenticated user before appending messages
              const owned = await authedUser.supabase
                .from('torah_ai_sessions')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', savedSessionId)
                .eq('user_id', authedUser.userId)
                .select('id')
                .maybeSingle();
              if (owned.error || !owned.data?.id) {
                savedSessionId = undefined;
              }
            }

            if (!savedSessionId) {
              const title = question.slice(0, 80);
              const sessPrimary = await authedUser.supabase
                .from('torah_ai_sessions')
                .insert({
                  user_id: authedUser.userId,
                  title,
                  language: lang,
                  topic_scope: scope,
                  mode,
                  study_level: studyLevel,
                })
                .select('id')
                .single();
              const sessFallback =
                sessPrimary.error && isMissingColumnError(sessPrimary.error)
                  ? await authedUser.supabase
                      .from('torah_ai_sessions')
                      .insert({
                        user_id: authedUser.userId,
                        title,
                        language: lang,
                        topic_scope: scope,
                      })
                      .select('id')
                      .single()
                  : null;
              const sessId = sessPrimary.error ? sessFallback?.data?.id : sessPrimary.data?.id;
              if (sessId) savedSessionId = String(sessId);
            }

            if (savedSessionId) {
              await authedUser.supabase.from('torah_ai_messages').insert({
                session_id: savedSessionId,
                user_id: authedUser.userId,
                role: 'user',
                content: question,
              });
              const msgPrimary = await authedUser.supabase
                .from('torah_ai_messages')
                .insert({
                  session_id: savedSessionId,
                  user_id: authedUser.userId,
                  role: 'assistant',
                  content: validated.answer,
                  learning_mode: mode,
                  study_level: studyLevel,
                  verification_status: validated.verificationStatus,
                  uncertainty_note: validated.uncertaintyNote ?? null,
                  clarification_question: validated.clarificationQuestion ?? null,
                  citations: validated.citations,
                  opinions: validated.opinions,
                  ruling_breakdown: validated.rulingBreakdown,
                  conflicts: validated.conflicts ?? [],
                  layer_summary: validated.layerSummary ?? null,
                  teacher_evaluation: validated.teacherEvaluation ?? null,
                  daily_halachot: validated.dailyHalachot ?? [],
                  structured_lesson: validated.structuredLesson ?? null,
                  deep_study_layers: validated.deepStudyLayers ?? [],
                  follow_ups: validated.followUps,
                  provider: validated.provider,
                  model: validated.model,
                })
                .select('id')
                .single();
              const msgFallback =
                msgPrimary.error && isMissingColumnError(msgPrimary.error)
                  ? await authedUser.supabase
                      .from('torah_ai_messages')
                      .insert({
                        session_id: savedSessionId,
                        user_id: authedUser.userId,
                        role: 'assistant',
                        content: validated.answer,
                        verification_status: validated.verificationStatus,
                        uncertainty_note: validated.uncertaintyNote ?? null,
                        citations: validated.citations,
                        opinions: validated.opinions,
                        ruling_breakdown: validated.rulingBreakdown,
                        follow_ups: validated.followUps,
                        provider: validated.provider,
                        model: validated.model,
                      })
                      .select('id')
                      .single()
                  : null;
              const msgId = msgPrimary.error ? msgFallback?.data?.id : msgPrimary.data?.id;
              if (msgId) savedMessageId = String(msgId);

              // Record real study event (gracefully ignored if Stage 5 migration not yet applied)
              try {
                const evalResult = validated.teacherEvaluation;
                const eventType =
                  evalResult?.phase === 'evaluated' && typeof evalResult.isCorrect === 'boolean'
                    ? evalResult.isCorrect
                      ? 'answer_correct'
                      : 'answer_incorrect'
                    : validated.citations.length > 0
                      ? 'topic_studied'
                      : null;
                if (eventType) {
                  await authedUser.supabase.from('torah_study_events').insert({
                    user_id: authedUser.userId,
                    event_type: eventType,
                    lesson_key: null,
                    topic: (lessonTopic || question).slice(0, 140),
                    topic_scope: scope,
                    mode,
                    study_level: studyLevel,
                    metadata: {
                      citationCount: validated.citations.length,
                      verificationStatus: validated.verificationStatus,
                    },
                  });
                }
              } catch {
                // Optional analytics table may not be migrated yet
              }
            }
          } catch {
            // Persistence failure never breaks delivering the verified answer stream
          }
        }

        if (!streamAbort.signal.aborted) {
          void recordPlatformUsageEvent({
            requestId,
            userId: authedUser?.userId ?? null,
            subjectKey,
            plan: effectivePlan,
            mode,
            provider: activeProvider,
            model: selectedModel,
            status: 'ok',
            latencyMs: Date.now() - requestStartMs,
            runtimeEnv,
          });
          const safePayload = validated.teacherEvaluation
            ? {
                ...validated,
                teacherEvaluation: redactTeacherEvaluationForClient(validated.teacherEvaluation, {
                  isPersistedForUser: Boolean(authedUser && savedMessageId),
                }),
              }
            : validated;
          send({
            type: 'sources',
            payload: safePayload,
            savedSessionId,
            savedMessageId,
          });
          send({ type: 'done' });
        }
      } catch (err) {
        if (streamAbort.signal.aborted) return;
        const isTimeout = err instanceof TorahProviderError && err.code === 'provider_timeout';
        void recordPlatformUsageEvent({
          requestId,
          userId: authedUser?.userId ?? null,
          subjectKey,
          plan: effectivePlan,
          mode,
          provider: provider.provider,
          model: provider.model,
          status: isTimeout ? 'timeout' : 'error',
          latencyMs: Date.now() - requestStartMs,
          errorCode: err instanceof TorahProviderError ? err.code : 'internal_error',
          runtimeEnv,
        });
        if (err instanceof TorahProviderError) {
          send({
            type: 'error',
            code: err.code,
            message: err.message,
            status: err.status,
          });
        } else {
          send({
            type: 'error',
            code: 'internal_error',
            message: 'Unable to complete the Torah AI request. Please try again.',
            status: 500,
          });
        }
      } finally {
        request.signal.removeEventListener('abort', onRequestAbort);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}

export const Route = createFileRoute('/api/torah/ask')({
  server: {
    handlers: {
      POST: ({ request }) => handleTorahAskPost(request),
    },
  },
});
