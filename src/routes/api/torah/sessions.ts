import { createFileRoute } from '@tanstack/react-router';
import {
  normalizeTorahAiLang,
  normalizeTorahStudyLevel,
  normalizeTorahStudyMode,
  normalizeTorahTopicScope,
  type TorahRulingKind,
  type TorahStudyEventType,
  type TorahTeacherEvaluation,
} from '@/features/torahAi/torahAiTypes';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import { isValidUuid, verifyTorahBearerUser } from '@/server/torahAiAuth';
import { sanitizeSefariaUrl } from '@/server/torahCitationValidator';
import { redactTeacherEvaluationForClient } from '@/server/torahTeacherRevealStore';
import { getUsageSummary, loadUserSubscription } from '@/server/torahPlatformConfig';

const ALLOWED_RULINGS = new Set<TorahRulingKind>([
  'din',
  'minhag',
  'segulah',
  'practice',
  'disputed',
  'aggadah',
  'commentary',
]);

const ALLOWED_EVENT_TYPES = new Set<TorahStudyEventType>([
  'lesson_completed',
  'answer_correct',
  'answer_incorrect',
  'topic_studied',
  'chavruta_discussion_saved',
]);

const MAX_IMPORT_TURNS = 40;
const MAX_IMPORT_CONTENT_LEN = 6000;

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function handleTorahSessionsGet(request: Request): Promise<Response> {
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
  const auth = await verifyTorahBearerUser(request, runtimeEnv);
  if (!auth.ok) {
    return json({ error: auth.code, message: auth.message }, auth.status);
  }

  const url = new URL(request.url);
  const sessionId = (url.searchParams.get('sessionId') || '').trim();
  const include = (url.searchParams.get('include') || '').trim();
  const { supabase, userId } = auth.user;

  if (sessionId) {
    if (!isValidUuid(sessionId)) {
      return json({ error: 'invalid_session_id', message: 'Invalid sessionId format.' }, 400);
    }
    const sessionPrimary = await supabase
      .from('torah_ai_sessions')
      .select('id, title, language, topic_scope, mode, study_level, created_at, updated_at')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    const sessionFallback =
      sessionPrimary.error && isMissingColumnError(sessionPrimary.error)
        ? await supabase
            .from('torah_ai_sessions')
            .select('id, title, language, topic_scope, created_at, updated_at')
            .eq('id', sessionId)
            .eq('user_id', userId)
            .maybeSingle()
        : null;

    if (sessionFallback?.error || (sessionPrimary.error && !isMissingColumnError(sessionPrimary.error))) {
      return json({ error: 'db_error', message: 'Failed to load session.' }, 500);
    }
    const session = (
      sessionPrimary.error ? sessionFallback?.data : sessionPrimary.data
    ) as Record<string, unknown> | null;
    if (!session) {
      return json({ error: 'not_found', message: 'Session not found.' }, 404);
    }

    const messagesPrimary = await supabase
      .from('torah_ai_messages')
      .select(
        'id, session_id, role, content, learning_mode, study_level, verification_status, uncertainty_note, clarification_question, citations, opinions, ruling_breakdown, conflicts, layer_summary, teacher_evaluation, daily_halachot, structured_lesson, deep_study_layers, follow_ups, provider, model, created_at',
      )
      .eq('session_id', sessionId)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(120);
    const messagesFallback =
      messagesPrimary.error && isMissingColumnError(messagesPrimary.error)
        ? await supabase
            .from('torah_ai_messages')
            .select(
              'id, session_id, role, content, learning_mode, study_level, verification_status, uncertainty_note, clarification_question, citations, opinions, ruling_breakdown, conflicts, layer_summary, teacher_evaluation, daily_halachot, follow_ups, provider, model, created_at',
            )
            .eq('session_id', sessionId)
            .eq('user_id', userId)
            .order('created_at', { ascending: true })
            .limit(120)
        : null;
    const messagesLegacyFallback =
      messagesFallback?.error && isMissingColumnError(messagesFallback.error)
        ? await supabase
            .from('torah_ai_messages')
            .select(
              'id, session_id, role, content, verification_status, uncertainty_note, citations, opinions, ruling_breakdown, follow_ups, provider, model, created_at',
            )
            .eq('session_id', sessionId)
            .eq('user_id', userId)
            .order('created_at', { ascending: true })
            .limit(120)
        : null;

    if (
      messagesLegacyFallback?.error ||
      (messagesFallback?.error && !isMissingColumnError(messagesFallback.error)) ||
      (messagesPrimary.error && !isMissingColumnError(messagesPrimary.error))
    ) {
      return json({ error: 'db_error', message: 'Failed to load messages.' }, 500);
    }
    const messagesRows = (
      (messagesPrimary.error
        ? messagesFallback?.error
          ? messagesLegacyFallback?.data
          : messagesFallback?.data
        : messagesPrimary.data) || []
    ) as Array<Record<string, unknown>>;

    return json({
      ok: true,
      session: {
        id: session['id'],
        title: session['title'],
        language: session['language'],
        topicScope: session['topic_scope'],
        mode: session['mode'] ?? 'qa',
        studyLevel: session['study_level'] ?? 'intermediate',
        createdAt: session['created_at'],
        updatedAt: session['updated_at'],
      },
      messages: messagesRows.map((m) => ({
        id: m['id'],
        sessionId: m['session_id'],
        role: m['role'],
        content: m['content'],
        mode: m['learning_mode'] ?? undefined,
        studyLevel: m['study_level'] ?? undefined,
        verificationStatus: m['verification_status'] ?? undefined,
        uncertaintyNote: m['uncertainty_note'] ?? undefined,
        clarificationQuestion: m['clarification_question'] ?? undefined,
        citations: Array.isArray(m['citations']) ? m['citations'] : [],
        opinions: m['opinions'] ?? undefined,
        rulingBreakdown: m['ruling_breakdown'] ?? undefined,
        conflicts: Array.isArray(m['conflicts']) && m['conflicts'].length > 0 ? m['conflicts'] : undefined,
        layerSummary: m['layer_summary'] ?? undefined,
        teacherEvaluation: m['teacher_evaluation']
          ? redactTeacherEvaluationForClient(
              m['teacher_evaluation'] as TorahTeacherEvaluation,
              { isPersistedForUser: true },
            )
          : undefined,
        dailyHalachot:
          Array.isArray(m['daily_halachot']) && m['daily_halachot'].length > 0
            ? m['daily_halachot']
            : undefined,
        structuredLesson: m['structured_lesson'] ?? undefined,
        deepStudyLayers:
          Array.isArray(m['deep_study_layers']) && m['deep_study_layers'].length > 0
            ? m['deep_study_layers']
            : undefined,
        followUps: Array.isArray(m['follow_ups']) ? m['follow_ups'] : [],
        provider: m['provider'] ?? undefined,
        model: m['model'] ?? undefined,
        createdAt: m['created_at'],
      })),
    });
  }

  if (include === 'account') {
    const subscription = await loadUserSubscription(userId, supabase, runtimeEnv);
    const usage = await getUsageSummary({
      subjectKey: `user:${userId}`,
      plan: subscription.entitlements.plan,
      runtimeEnv,
    });

    let preferences: { uiLang: string; studyLevel: string; defaultScope: string; updatedAt?: string } | null = null;
    try {
      const { data: prefRow } = await supabase
        .from('torah_user_preferences')
        .select('ui_lang, study_level, default_scope, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (prefRow) {
        preferences = {
          uiLang: prefRow.ui_lang,
          studyLevel: prefRow.study_level,
          defaultScope: prefRow.default_scope,
          updatedAt: prefRow.updated_at,
        };
      }
    } catch {
      // Optional table
    }

    let recentUsage: Array<Record<string, unknown>> = [];
    try {
      const { data: evRows } = await supabase
        .from('torah_usage_events')
        .select(
          'id, request_id, mode, provider, model, status, latency_ms, prompt_tokens, completion_tokens, error_code, created_at',
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (Array.isArray(evRows)) {
        recentUsage = evRows.map((e) => ({
          id: e.id,
          requestId: e.request_id,
          mode: e.mode,
          provider: e.provider,
          model: e.model ?? null,
          status: e.status,
          latencyMs: e.latency_ms ?? null,
          promptTokens: e.prompt_tokens ?? null,
          completionTokens: e.completion_tokens ?? null,
          errorCode: e.error_code ?? null,
          createdAt: e.created_at,
        }));
      }
    } catch {
      // Optional table
    }

    return json({ ok: true, subscription, usage, preferences, recentUsage });
  }

  if (include === 'saved') {
    const { data: savedRefs, error: savedErr } = await supabase
      .from('torah_saved_references')
      .select(
        'id, session_id, canonical_ref, label, he_text, excerpt, quote_type, ruling_kind, source_url, note, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (savedErr) {
      return json({ error: 'db_error', message: 'Failed to load saved references.' }, 500);
    }

    return json({
      ok: true,
      savedReferences: (savedRefs || []).map((r) => ({
        id: r.id,
        sessionId: r.session_id,
        canonicalRef: r.canonical_ref,
        label: r.label,
        heText: r.he_text,
        excerpt: r.excerpt,
        quoteType: r.quote_type,
        rulingKind: r.ruling_kind,
        sourceUrl: r.source_url,
        note: r.note,
        createdAt: r.created_at,
      })),
    });
  }

  if (include === 'progress') {
    const { data: progressRows, error: progressErr } = await supabase
      .from('torah_learning_progress')
      .select(
        'id, lesson_key, topic, mode, study_level, completed_halachot, total_halachot, last_score, notes, updated_at',
      )
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(100);

    if (progressErr) {
      return json({ ok: true, progress: [], migrationRequired: true });
    }

    return json({
      ok: true,
      progress: (progressRows || []).map((p) => ({
        id: p.id,
        lessonKey: p.lesson_key,
        topic: p.topic,
        mode: p.mode,
        studyLevel: p.study_level,
        completedHalachot: p.completed_halachot,
        totalHalachot: p.total_halachot,
        lastScore: p.last_score,
        notes: p.notes,
        updatedAt: p.updated_at,
      })),
    });
  }

  if (include === 'chavruta') {
    const { data: rows, error } = await supabase
      .from('torah_chavruta_saved_discussions')
      .select(
        'id, room_id, room_title, invite_code, folio_label, source_ref, source_text, highlights, messages, summary_note, created_at, updated_at',
      )
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);
    if (error) {
      return json({ ok: true, chavrutaDiscussions: [], migrationRequired: true });
    }
    return json({
      ok: true,
      chavrutaDiscussions: (rows || []).map((r) => ({
        id: r.id,
        roomId: r.room_id,
        roomTitle: r.room_title,
        inviteCode: r.invite_code,
        folioLabel: r.folio_label,
        sourceRef: r.source_ref,
        sourceText: r.source_text,
        highlights: Array.isArray(r.highlights) ? r.highlights : [],
        messages: Array.isArray(r.messages) ? r.messages : [],
        summaryNote: r.summary_note,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  }

  if (include === 'bookmarks') {
    const { data: rows, error } = await supabase
      .from('torah_bookmarked_questions')
      .select(
        'id, session_id, message_id, question, answer_summary, topic_scope, learning_mode, canonical_refs, note, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      return json({ ok: true, bookmarkedQuestions: [], migrationRequired: true });
    }
    return json({
      ok: true,
      bookmarkedQuestions: (rows || []).map((b) => ({
        id: b.id,
        sessionId: b.session_id,
        messageId: b.message_id,
        question: b.question,
        answerSummary: b.answer_summary,
        topicScope: b.topic_scope,
        mode: b.learning_mode,
        canonicalRefs: Array.isArray(b.canonical_refs) ? b.canonical_refs : [],
        note: b.note,
        createdAt: b.created_at,
      })),
    });
  }

  const sessionsPrimary = await supabase
    .from('torah_ai_sessions')
    .select('id, title, language, topic_scope, mode, study_level, created_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(50);
  const sessionsFallback =
    sessionsPrimary.error && isMissingColumnError(sessionsPrimary.error)
      ? await supabase
          .from('torah_ai_sessions')
          .select('id, title, language, topic_scope, created_at, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .limit(50)
      : null;

  if (sessionsFallback?.error || (sessionsPrimary.error && !isMissingColumnError(sessionsPrimary.error))) {
    return json({ error: 'db_error', message: 'Failed to load sessions.' }, 500);
  }
  const sessionListRows = (
    (sessionsPrimary.error ? sessionsFallback?.data : sessionsPrimary.data) || []
  ) as Array<Record<string, unknown>>;

  const { data: savedRefs } = await supabase
    .from('torah_saved_references')
    .select(
      'id, session_id, canonical_ref, label, he_text, excerpt, quote_type, ruling_kind, source_url, note, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  const { data: progressRows, error: progressErr } = await supabase
    .from('torah_learning_progress')
    .select(
      'id, lesson_key, topic, mode, study_level, completed_halachot, total_halachot, last_score, notes, updated_at',
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(50);

  const { data: bookmarkRows, error: bookmarkErr } = await supabase
    .from('torah_bookmarked_questions')
    .select(
      'id, session_id, message_id, question, answer_summary, topic_scope, learning_mode, canonical_refs, note, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  const { data: eventRows, error: eventErr } = await supabase
    .from('torah_study_events')
    .select('id, event_type, lesson_key, topic, topic_scope, mode, study_level, metadata, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(250);

  const { data: chavrutaRows, error: chavrutaErr } = await supabase
    .from('torah_chavruta_saved_discussions')
    .select(
      'id, room_id, room_title, invite_code, folio_label, source_ref, source_text, highlights, messages, summary_note, created_at, updated_at',
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(50);

  return json({
    ok: true,
    ...(progressErr ? { progressMigrationRequired: true } : {}),
    ...(bookmarkErr || eventErr || chavrutaErr ? { stage5MigrationRequired: true } : {}),
    sessions: sessionListRows.map((s) => ({
      id: s['id'],
      title: s['title'],
      language: s['language'],
      topicScope: s['topic_scope'],
      mode: s['mode'] ?? 'qa',
      studyLevel: s['study_level'] ?? 'intermediate',
      createdAt: s['created_at'],
      updatedAt: s['updated_at'],
    })),
    savedReferences: (savedRefs || []).map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      canonicalRef: r.canonical_ref,
      label: r.label,
      heText: r.he_text,
      excerpt: r.excerpt,
      quoteType: r.quote_type,
      rulingKind: r.ruling_kind,
      sourceUrl: r.source_url,
      note: r.note,
      createdAt: r.created_at,
    })),
    progress: (progressRows || []).map((p) => ({
      id: p.id,
      lessonKey: p.lesson_key,
      topic: p.topic,
      mode: p.mode,
      studyLevel: p.study_level,
      completedHalachot: p.completed_halachot,
      totalHalachot: p.total_halachot,
      lastScore: p.last_score,
      notes: p.notes,
      updatedAt: p.updated_at,
    })),
    bookmarkedQuestions: (bookmarkRows || []).map((b) => ({
      id: b.id,
      sessionId: b.session_id,
      messageId: b.message_id,
      question: b.question,
      answerSummary: b.answer_summary,
      topicScope: b.topic_scope,
      mode: b.learning_mode,
      canonicalRefs: Array.isArray(b.canonical_refs) ? b.canonical_refs : [],
      note: b.note,
      createdAt: b.created_at,
    })),
    studyEvents: (eventRows || []).map((e) => ({
      id: e.id,
      eventType: e.event_type,
      lessonKey: e.lesson_key,
      topic: e.topic,
      topicScope: e.topic_scope,
      mode: e.mode,
      studyLevel: e.study_level,
      metadata: e.metadata && typeof e.metadata === 'object' ? e.metadata : {},
      createdAt: e.created_at,
    })),
    chavrutaDiscussions: (chavrutaRows || []).map((r) => ({
      id: r.id,
      roomId: r.room_id,
      roomTitle: r.room_title,
      inviteCode: r.invite_code,
      folioLabel: r.folio_label,
      sourceRef: r.source_ref,
      sourceText: r.source_text,
      highlights: Array.isArray(r.highlights) ? r.highlights : [],
      messages: Array.isArray(r.messages) ? r.messages : [],
      summaryNote: r.summary_note,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
}

export async function handleTorahSessionsPost(request: Request): Promise<Response> {
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
  if (!isAllowedRequestOrigin(request, runtimeEnv)) {
    return json({ error: 'origin_forbidden', message: 'Request origin is not permitted.' }, 403);
  }

  const auth = await verifyTorahBearerUser(request, runtimeEnv);
  if (!auth.ok) {
    return json({ error: auth.code, message: auth.message }, auth.status);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'invalid_json', message: 'Expected a JSON object body.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json', message: 'Invalid JSON request body.' }, 400);
  }

  const action = typeof body['action'] === 'string' ? body['action'].trim() : 'create_session';
  const { supabase, userId } = auth.user;

  if (action === 'create_session') {
    const rawTitle = typeof body['title'] === 'string' ? body['title'].trim() : '';
    const title = (rawTitle || 'Torah Study Session').slice(0, 120);
    const language = normalizeTorahAiLang(typeof body['language'] === 'string' ? body['language'] : 'ka');
    const topicScope = normalizeTorahTopicScope(
      typeof body['topicScope'] === 'string' ? body['topicScope'] : 'all',
    );
    const mode = normalizeTorahStudyMode(typeof body['mode'] === 'string' ? body['mode'] : 'qa');
    const studyLevel = normalizeTorahStudyLevel(
      typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
    );

    const primary = await supabase
      .from('torah_ai_sessions')
      .insert({
        user_id: userId,
        title,
        language,
        topic_scope: topicScope,
        mode,
        study_level: studyLevel,
      })
      .select('id, title, language, topic_scope, mode, study_level, created_at, updated_at')
      .single();
    const fallback =
      primary.error && isMissingColumnError(primary.error)
        ? await supabase
            .from('torah_ai_sessions')
            .insert({
              user_id: userId,
              title,
              language,
              topic_scope: topicScope,
            })
            .select('id, title, language, topic_scope, created_at, updated_at')
            .single()
        : null;

    const row = (primary.error ? fallback?.data : primary.data) as Record<string, unknown> | null;
    if (!row) {
      return json({ error: 'db_error', message: 'Failed to create session.' }, 500);
    }

    return json(
      {
        ok: true,
        session: {
          id: row['id'],
          title: row['title'],
          language: row['language'],
          topicScope: row['topic_scope'],
          mode: row['mode'] ?? mode,
          studyLevel: row['study_level'] ?? studyLevel,
          createdAt: row['created_at'],
          updatedAt: row['updated_at'],
        },
      },
      201,
    );
  }

  if (action === 'import_guest_session') {
    const rawMessages = Array.isArray(body['messages']) ? body['messages'] : [];
    const cleanMessages: Array<{
      role: 'user' | 'assistant';
      content: string;
      mode?: string | undefined;
      studyLevel?: string | undefined;
      verificationStatus?: string | undefined;
      uncertaintyNote?: string | undefined;
      clarificationQuestion?: string | undefined;
      citations: unknown[];
      opinions?: unknown;
      rulingBreakdown?: unknown;
      conflicts?: unknown[];
      layerSummary?: unknown;
      teacherEvaluation?: unknown;
      dailyHalachot?: unknown[];
      followUps: string[];
    }> = [];
    for (const item of rawMessages.slice(-MAX_IMPORT_TURNS)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const role = rec['role'] === 'assistant' ? 'assistant' : rec['role'] === 'user' ? 'user' : null;
      const content =
        typeof rec['content'] === 'string'
          ? rec['content'].trim().slice(0, MAX_IMPORT_CONTENT_LEN)
          : '';
      if (!role || !content) continue;
      const vs = rec['verificationStatus'];
      const verificationStatus =
        vs === 'verified' || vs === 'partial' || vs === 'insufficient' ? vs : undefined;
      const uncertaintyNote =
        typeof rec['uncertaintyNote'] === 'string'
          ? rec['uncertaintyNote'].trim().slice(0, 600)
          : undefined;
      const clarificationQuestion =
        typeof rec['clarificationQuestion'] === 'string'
          ? rec['clarificationQuestion'].trim().slice(0, 320)
          : undefined;
      const msgMode =
        typeof rec['mode'] === 'string' ? normalizeTorahStudyMode(rec['mode']) : undefined;
      const msgLevel =
        typeof rec['studyLevel'] === 'string'
          ? normalizeTorahStudyLevel(rec['studyLevel'])
          : undefined;
      const citations = Array.isArray(rec['citations']) ? rec['citations'].slice(0, 12) : [];
      const conflicts = Array.isArray(rec['conflicts']) ? rec['conflicts'].slice(0, 6) : [];
      const dailyHalachot = Array.isArray(rec['dailyHalachot'])
        ? rec['dailyHalachot'].slice(0, 2)
        : [];
      const followUps = Array.isArray(rec['followUps'])
        ? rec['followUps']
            .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
            .map((f) => f.trim().slice(0, 200))
            .slice(0, 4)
        : [];
      cleanMessages.push({
        role,
        content,
        mode: msgMode,
        studyLevel: msgLevel,
        verificationStatus,
        uncertaintyNote,
        clarificationQuestion,
        citations,
        opinions: rec['opinions'] && typeof rec['opinions'] === 'object' ? rec['opinions'] : {},
        rulingBreakdown:
          rec['rulingBreakdown'] && typeof rec['rulingBreakdown'] === 'object'
            ? rec['rulingBreakdown']
            : {},
        conflicts,
        layerSummary:
          rec['layerSummary'] && typeof rec['layerSummary'] === 'object'
            ? rec['layerSummary']
            : null,
        teacherEvaluation:
          rec['teacherEvaluation'] && typeof rec['teacherEvaluation'] === 'object'
            ? rec['teacherEvaluation']
            : null,
        dailyHalachot,
        followUps,
      });
    }

    if (cleanMessages.length === 0) {
      return json({ error: 'empty_messages', message: 'No valid messages to import.' }, 400);
    }

    const firstUser = cleanMessages.find((m) => m.role === 'user');
    const rawTitle = typeof body['title'] === 'string' ? body['title'].trim() : '';
    const title = (rawTitle || firstUser?.content || 'Imported Study Session').slice(0, 120);
    const language = normalizeTorahAiLang(typeof body['language'] === 'string' ? body['language'] : 'ka');
    const topicScope = normalizeTorahTopicScope(
      typeof body['topicScope'] === 'string' ? body['topicScope'] : 'all',
    );
    const mode = normalizeTorahStudyMode(typeof body['mode'] === 'string' ? body['mode'] : 'qa');
    const studyLevel = normalizeTorahStudyLevel(
      typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
    );

    const primary = await supabase
      .from('torah_ai_sessions')
      .insert({
        user_id: userId,
        title,
        language,
        topic_scope: topicScope,
        mode,
        study_level: studyLevel,
      })
      .select('id, title, language, topic_scope, mode, study_level, created_at, updated_at')
      .single();
    const fallback =
      primary.error && isMissingColumnError(primary.error)
        ? await supabase
            .from('torah_ai_sessions')
            .insert({
              user_id: userId,
              title,
              language,
              topic_scope: topicScope,
            })
            .select('id, title, language, topic_scope, created_at, updated_at')
            .single()
        : null;

    const sessionRow = (primary.error ? fallback?.data : primary.data) as Record<string, unknown> | null;
    if (!sessionRow) {
      return json({ error: 'db_error', message: 'Failed to import guest session.' }, 500);
    }
    const newSessionId = String(sessionRow['id']);

    const fullRowsToInsert = cleanMessages.map((m) => ({
      session_id: newSessionId,
      user_id: userId,
      role: m.role,
      content: m.content,
      learning_mode: m.mode ?? mode,
      study_level: m.studyLevel ?? studyLevel,
      verification_status: m.role === 'assistant' ? (m.verificationStatus ?? null) : null,
      uncertainty_note: m.role === 'assistant' ? (m.uncertaintyNote ?? null) : null,
      clarification_question: m.role === 'assistant' ? (m.clarificationQuestion ?? null) : null,
      citations: m.role === 'assistant' ? m.citations : [],
      opinions: m.role === 'assistant' ? (m.opinions ?? {}) : {},
      ruling_breakdown: m.role === 'assistant' ? (m.rulingBreakdown ?? {}) : {},
      conflicts: m.role === 'assistant' ? (m.conflicts ?? []) : [],
      layer_summary: m.role === 'assistant' ? (m.layerSummary ?? null) : null,
      teacher_evaluation: m.role === 'assistant' ? (m.teacherEvaluation ?? null) : null,
      daily_halachot: m.role === 'assistant' ? (m.dailyHalachot ?? []) : [],
      follow_ups: m.role === 'assistant' ? m.followUps : [],
    }));
    const insertPrimary = await supabase.from('torah_ai_messages').insert(fullRowsToInsert);
    const insertFallback =
      insertPrimary.error && isMissingColumnError(insertPrimary.error)
        ? await supabase.from('torah_ai_messages').insert(
            cleanMessages.map((m) => ({
              session_id: newSessionId,
              user_id: userId,
              role: m.role,
              content: m.content,
              verification_status: m.role === 'assistant' ? (m.verificationStatus ?? null) : null,
              uncertainty_note: m.role === 'assistant' ? (m.uncertaintyNote ?? null) : null,
              citations: m.role === 'assistant' ? m.citations : [],
              opinions: m.role === 'assistant' ? (m.opinions ?? {}) : {},
              ruling_breakdown: m.role === 'assistant' ? (m.rulingBreakdown ?? {}) : {},
              follow_ups: m.role === 'assistant' ? m.followUps : [],
            })),
          )
        : null;
    const msgErr = insertFallback ? insertFallback.error : insertPrimary.error;
    if (msgErr) {
      // Remove empty orphaned session row if importing messages failed
      await supabase.from('torah_ai_sessions').delete().eq('id', newSessionId).eq('user_id', userId);
      return json({ error: 'db_error', message: 'Failed to import guest messages.' }, 500);
    }
    const rowsToInsert = fullRowsToInsert;

    return json(
      {
        ok: true,
        importedCount: rowsToInsert.length,
        session: {
          id: sessionRow['id'],
          title: sessionRow['title'],
          language: sessionRow['language'],
          topicScope: sessionRow['topic_scope'],
          mode: sessionRow['mode'] ?? mode,
          studyLevel: sessionRow['study_level'] ?? studyLevel,
          createdAt: sessionRow['created_at'],
          updatedAt: sessionRow['updated_at'],
        },
      },
      201,
    );
  }

  if (action === 'save_lesson_progress') {
    const lessonKey =
      typeof body['lessonKey'] === 'string'
        ? body['lessonKey'].trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 100)
        : '';
    const topic = typeof body['topic'] === 'string' ? body['topic'].trim().slice(0, 160) : '';
    if (!lessonKey || !topic) {
      return json({ error: 'invalid_progress', message: 'lessonKey and topic are required.' }, 400);
    }
    const mode = normalizeTorahStudyMode(
      typeof body['mode'] === 'string' ? body['mode'] : 'daily_halachot',
    );
    const studyLevel = normalizeTorahStudyLevel(
      typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
    );
    const totalHalachot = Math.min(Math.max(Number(body['totalHalachot']) || 2, 1), 10);
    const completedHalachot = Math.min(
      Math.max(Number(body['completedHalachot']) || 0, 0),
      totalHalachot,
    );
    const rawScore = body['lastScore'];
    const lastScore =
      typeof rawScore === 'number' && Number.isFinite(rawScore)
        ? Math.min(Math.max(Math.round(rawScore), 0), 100)
        : null;
    const notes = typeof body['notes'] === 'string' ? body['notes'].trim().slice(0, 500) : null;

    const { data, error } = await supabase
      .from('torah_learning_progress')
      .upsert(
        {
          user_id: userId,
          lesson_key: lessonKey,
          topic,
          mode,
          study_level: studyLevel,
          completed_halachot: completedHalachot,
          total_halachot: totalHalachot,
          last_score: lastScore,
          notes,
        },
        { onConflict: 'user_id,lesson_key' },
      )
      .select(
        'id, lesson_key, topic, mode, study_level, completed_halachot, total_halachot, last_score, notes, updated_at',
      )
      .single();

    if (error || !data) {
      return json(
        {
          error: 'migration_required',
          message: 'Learning progress storage requires the Stage 3 database migration.',
        },
        503,
      );
    }

    return json({
      ok: true,
      progress: {
        id: data.id,
        lessonKey: data.lesson_key,
        topic: data.topic,
        mode: data.mode,
        studyLevel: data.study_level,
        completedHalachot: data.completed_halachot,
        totalHalachot: data.total_halachot,
        lastScore: data.last_score,
        notes: data.notes,
        updatedAt: data.updated_at,
      },
    });
  }

  if (action === 'delete_session') {
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim() : '';
    if (!isValidUuid(sessionId)) {
      return json({ error: 'invalid_session_id', message: 'Invalid sessionId.' }, 400);
    }
    const { error } = await supabase
      .from('torah_ai_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId);
    if (error) {
      return json({ error: 'db_error', message: 'Failed to delete session.' }, 500);
    }
    return json({ ok: true, deletedSessionId: sessionId });
  }

  if (action === 'save_reference') {
    const canonicalRef =
      typeof body['canonicalRef'] === 'string' ? body['canonicalRef'].trim().slice(0, 200) : '';
    if (!canonicalRef) {
      return json({ error: 'missing_ref', message: 'canonicalRef is required.' }, 400);
    }
    const label = (
      typeof body['label'] === 'string' && body['label'].trim() ? body['label'].trim() : canonicalRef
    ).slice(0, 220);
    const heText = typeof body['heText'] === 'string' ? body['heText'].slice(0, 4000) : null;
    const excerpt = typeof body['excerpt'] === 'string' ? body['excerpt'].slice(0, 1000) : null;
    const quoteType = body['quoteType'] === 'direct' ? 'direct' : 'paraphrase';
    const rawRuling = typeof body['rulingKind'] === 'string' ? body['rulingKind'] : '';
    const rulingKind = ALLOWED_RULINGS.has(rawRuling as TorahRulingKind)
      ? (rawRuling as TorahRulingKind)
      : null;
    const sourceUrl = sanitizeSefariaUrl(
      typeof body['sourceUrl'] === 'string' ? body['sourceUrl'] : undefined,
      canonicalRef,
    );
    const sessionId =
      typeof body['sessionId'] === 'string' && isValidUuid(body['sessionId'])
        ? body['sessionId'].trim()
        : null;
    const note = typeof body['note'] === 'string' ? body['note'].trim().slice(0, 1000) : null;

    const { data, error } = await supabase
      .from('torah_saved_references')
      .upsert(
        {
          user_id: userId,
          session_id: sessionId,
          canonical_ref: canonicalRef,
          label,
          he_text: heText,
          excerpt,
          quote_type: quoteType,
          ruling_kind: rulingKind,
          source_url: sourceUrl,
          note,
        },
        { onConflict: 'user_id,canonical_ref' },
      )
      .select(
        'id, session_id, canonical_ref, label, he_text, excerpt, quote_type, ruling_kind, source_url, note, created_at',
      )
      .single();

    if (error || !data) {
      return json({ error: 'db_error', message: 'Failed to save reference.' }, 500);
    }

    return json({
      ok: true,
      savedReference: {
        id: data.id,
        sessionId: data.session_id,
        canonicalRef: data.canonical_ref,
        label: data.label,
        heText: data.he_text,
        excerpt: data.excerpt,
        quoteType: data.quote_type,
        rulingKind: data.ruling_kind,
        sourceUrl: data.source_url,
        note: data.note,
        createdAt: data.created_at,
      },
    });
  }

  if (action === 'delete_reference') {
    const referenceId = typeof body['referenceId'] === 'string' ? body['referenceId'].trim() : '';
    if (!isValidUuid(referenceId)) {
      return json({ error: 'invalid_reference_id', message: 'Invalid referenceId.' }, 400);
    }
    const { error } = await supabase
      .from('torah_saved_references')
      .delete()
      .eq('id', referenceId)
      .eq('user_id', userId);
    if (error) {
      return json({ error: 'db_error', message: 'Failed to delete reference.' }, 500);
    }
    return json({ ok: true, deletedReferenceId: referenceId });
  }

  if (action === 'bookmark_question') {
    const question =
      typeof body['question'] === 'string' ? body['question'].trim().slice(0, 600) : '';
    if (!question) {
      return json({ error: 'missing_question', message: 'question is required.' }, 400);
    }
    const answerSummary =
      typeof body['answerSummary'] === 'string' ? body['answerSummary'].trim().slice(0, 1200) : '';
    const topicScope = normalizeTorahTopicScope(
      typeof body['topicScope'] === 'string' ? body['topicScope'] : 'all',
    );
    const mode = normalizeTorahStudyMode(typeof body['mode'] === 'string' ? body['mode'] : 'qa');
    const canonicalRefs = Array.isArray(body['canonicalRefs'])
      ? body['canonicalRefs']
          .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
          .map((r) => r.trim().slice(0, 160))
          .slice(0, 10)
      : [];
    const sessionId =
      typeof body['sessionId'] === 'string' && isValidUuid(body['sessionId'])
        ? body['sessionId'].trim()
        : null;
    const messageId =
      typeof body['messageId'] === 'string' && isValidUuid(body['messageId'])
        ? body['messageId'].trim()
        : null;
    const note = typeof body['note'] === 'string' ? body['note'].trim().slice(0, 600) : null;

    const { data, error } = await supabase
      .from('torah_bookmarked_questions')
      .insert({
        user_id: userId,
        session_id: sessionId,
        message_id: messageId,
        question,
        answer_summary: answerSummary,
        topic_scope: topicScope,
        learning_mode: mode,
        canonical_refs: canonicalRefs,
        note,
      })
      .select(
        'id, session_id, message_id, question, answer_summary, topic_scope, learning_mode, canonical_refs, note, created_at',
      )
      .single();

    if (error || !data) {
      return json(
        {
          error: 'migration_required',
          message: 'Question bookmarks require the Stage 5 database migration.',
        },
        503,
      );
    }

    return json(
      {
        ok: true,
        bookmarkedQuestion: {
          id: data.id,
          sessionId: data.session_id,
          messageId: data.message_id,
          question: data.question,
          answerSummary: data.answer_summary,
          topicScope: data.topic_scope,
          mode: data.learning_mode,
          canonicalRefs: Array.isArray(data.canonical_refs) ? data.canonical_refs : [],
          note: data.note,
          createdAt: data.created_at,
        },
      },
      201,
    );
  }

  if (action === 'delete_bookmarked_question') {
    const bookmarkId = typeof body['bookmarkId'] === 'string' ? body['bookmarkId'].trim() : '';
    if (!isValidUuid(bookmarkId)) {
      return json({ error: 'invalid_bookmark_id', message: 'Invalid bookmarkId.' }, 400);
    }
    const { error } = await supabase
      .from('torah_bookmarked_questions')
      .delete()
      .eq('id', bookmarkId)
      .eq('user_id', userId);
    if (error) {
      return json({ error: 'db_error', message: 'Failed to delete bookmark.' }, 500);
    }
    return json({ ok: true, deletedBookmarkId: bookmarkId });
  }

  if (action === 'record_study_event') {
    const rawEventType = typeof body['eventType'] === 'string' ? body['eventType'].trim() : '';
    if (!ALLOWED_EVENT_TYPES.has(rawEventType as TorahStudyEventType)) {
      return json({ error: 'invalid_event_type', message: 'Unsupported eventType.' }, 400);
    }
    const topic = typeof body['topic'] === 'string' ? body['topic'].trim().slice(0, 160) : '';
    if (!topic) {
      return json({ error: 'missing_topic', message: 'topic is required.' }, 400);
    }
    const lessonKey =
      typeof body['lessonKey'] === 'string'
        ? body['lessonKey'].trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 100)
        : null;
    const topicScope = normalizeTorahTopicScope(
      typeof body['topicScope'] === 'string' ? body['topicScope'] : 'all',
    );
    const mode = normalizeTorahStudyMode(typeof body['mode'] === 'string' ? body['mode'] : 'qa');
    const studyLevel = normalizeTorahStudyLevel(
      typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
    );
    const metadata =
      body['metadata'] && typeof body['metadata'] === 'object' && !Array.isArray(body['metadata'])
        ? body['metadata']
        : {};

    const { data, error } = await supabase
      .from('torah_study_events')
      .insert({
        user_id: userId,
        event_type: rawEventType,
        lesson_key: lessonKey || null,
        topic,
        topic_scope: topicScope,
        mode,
        study_level: studyLevel,
        metadata,
      })
      .select('id, event_type, lesson_key, topic, topic_scope, mode, study_level, metadata, created_at')
      .single();

    if (error || !data) {
      return json(
        {
          error: 'migration_required',
          message: 'Study events require the Stage 5 database migration.',
        },
        503,
      );
    }

    return json(
      {
        ok: true,
        studyEvent: {
          id: data.id,
          eventType: data.event_type,
          lessonKey: data.lesson_key,
          topic: data.topic,
          topicScope: data.topic_scope,
          mode: data.mode,
          studyLevel: data.study_level,
          metadata: data.metadata && typeof data.metadata === 'object' ? data.metadata : {},
          createdAt: data.created_at,
        },
      },
      201,
    );
  }

  if (action === 'save_chavruta_discussion') {
    const roomTitle =
      typeof body['roomTitle'] === 'string' ? body['roomTitle'].trim().slice(0, 140) : '';
    if (!roomTitle) {
      return json({ error: 'missing_room_title', message: 'roomTitle is required.' }, 400);
    }
    const roomId =
      typeof body['roomId'] === 'string' ? body['roomId'].trim().slice(0, 120) : null;
    const inviteCode =
      typeof body['inviteCode'] === 'string' ? body['inviteCode'].trim().slice(0, 40) : null;
    const folioLabel =
      typeof body['folioLabel'] === 'string' ? body['folioLabel'].trim().slice(0, 120) : null;
    const sourceRef =
      typeof body['sourceRef'] === 'string' ? body['sourceRef'].trim().slice(0, 180) : null;
    const sourceText =
      typeof body['sourceText'] === 'string' ? body['sourceText'].trim().slice(0, 3500) : null;
    const summaryNote =
      typeof body['summaryNote'] === 'string' ? body['summaryNote'].trim().slice(0, 1200) : null;

    const highlights = Array.isArray(body['highlights'])
      ? body['highlights']
          .slice(0, 30)
          .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object' && !Array.isArray(h)))
          .map((h, idx) => ({
            id: typeof h['id'] === 'string' ? h['id'].slice(0, 64) : `hl-${idx}`,
            quote: typeof h['quote'] === 'string' ? h['quote'].trim().slice(0, 500) : '',
            note: typeof h['note'] === 'string' ? h['note'].trim().slice(0, 300) : undefined,
            authorName:
              typeof h['authorName'] === 'string' ? h['authorName'].trim().slice(0, 80) : undefined,
            sourceRef:
              typeof h['sourceRef'] === 'string' ? h['sourceRef'].trim().slice(0, 160) : undefined,
            createdAt:
              typeof h['createdAt'] === 'string' ? h['createdAt'].slice(0, 40) : new Date().toISOString(),
          }))
          .filter((h) => h.quote.length > 0)
      : [];

    const messages = Array.isArray(body['messages'])
      ? body['messages']
          .slice(-60)
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && !Array.isArray(m)))
          .map((m) => ({
            senderName:
              typeof m['senderName'] === 'string' ? m['senderName'].trim().slice(0, 80) : 'Participant',
            kind: typeof m['kind'] === 'string' ? m['kind'].trim().slice(0, 40) : 'chat',
            text: typeof m['text'] === 'string' ? m['text'].trim().slice(0, 1200) : '',
            createdAt: typeof m['createdAt'] === 'string' ? m['createdAt'].slice(0, 40) : undefined,
          }))
          .filter((m) => m.text.length > 0)
      : [];

    const { data, error } = await supabase
      .from('torah_chavruta_saved_discussions')
      .insert({
        user_id: userId,
        room_id: roomId,
        room_title: roomTitle,
        invite_code: inviteCode,
        folio_label: folioLabel,
        source_ref: sourceRef,
        source_text: sourceText,
        highlights,
        messages,
        summary_note: summaryNote,
      })
      .select(
        'id, room_id, room_title, invite_code, folio_label, source_ref, source_text, highlights, messages, summary_note, created_at, updated_at',
      )
      .single();

    if (error || !data) {
      return json(
        {
          error: 'migration_required',
          message: 'Saved Chavruta discussions require the Stage 5 database migration.',
        },
        503,
      );
    }

    // Best-effort study event for Chavruta discussion save
    try {
      await supabase.from('torah_study_events').insert({
        user_id: userId,
        event_type: 'chavruta_discussion_saved',
        lesson_key: null,
        topic: (sourceRef || folioLabel || roomTitle).slice(0, 140),
        topic_scope: 'talmud',
        mode: 'qa',
        study_level: 'intermediate',
        metadata: { highlightCount: highlights.length, messageCount: messages.length },
      });
    } catch {
      // Optional event record
    }

    return json(
      {
        ok: true,
        chavrutaDiscussion: {
          id: data.id,
          roomId: data.room_id,
          roomTitle: data.room_title,
          inviteCode: data.invite_code,
          folioLabel: data.folio_label,
          sourceRef: data.source_ref,
          sourceText: data.source_text,
          highlights: Array.isArray(data.highlights) ? data.highlights : [],
          messages: Array.isArray(data.messages) ? data.messages : [],
          summaryNote: data.summary_note,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        },
      },
      201,
    );
  }

  if (action === 'delete_chavruta_discussion') {
    const discussionId =
      typeof body['discussionId'] === 'string' ? body['discussionId'].trim() : '';
    if (!isValidUuid(discussionId)) {
      return json({ error: 'invalid_discussion_id', message: 'Invalid discussionId.' }, 400);
    }
    const { error } = await supabase
      .from('torah_chavruta_saved_discussions')
      .delete()
      .eq('id', discussionId)
      .eq('user_id', userId);
    if (error) {
      return json({ error: 'db_error', message: 'Failed to delete saved discussion.' }, 500);
    }
    return json({ ok: true, deletedDiscussionId: discussionId });
  }

  if (action === 'reveal_teacher_answer') {
    const messageId = typeof body['messageId'] === 'string' ? body['messageId'].trim() : '';
    if (!isValidUuid(messageId)) {
      return json({ error: 'invalid_message_id', message: 'Invalid messageId.' }, 400);
    }

    const { data: msgRow, error: fetchErr } = await supabase
      .from('torah_ai_messages')
      .select('id, user_id, teacher_evaluation')
      .eq('id', messageId)
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingColumnError(fetchErr)) {
        return json(
          {
            error: 'migration_required',
            message: 'Apply the Stage 3 learning modes migration to reveal saved answers.',
          },
          503,
        );
      }
      return json({ error: 'db_error', message: 'Failed to load message.' }, 500);
    }
    if (!msgRow) {
      return json({ error: 'not_found', message: 'Message not found.' }, 404);
    }

    const ev = msgRow.teacher_evaluation as TorahTeacherEvaluation | null;
    const fullAnswer = typeof ev?.fullAnswer === 'string' ? ev.fullAnswer.trim() : '';
    if (!ev || !fullAnswer) {
      return json(
        { error: 'no_expected_answer', message: 'No expected answer available for this message.' },
        404,
      );
    }

    if (!ev.answerRevealed) {
      const updatedEval: TorahTeacherEvaluation = {
        ...ev,
        answerRevealed: true,
      };
      const { error: updateErr } = await supabase
        .from('torah_ai_messages')
        .update({ teacher_evaluation: updatedEval })
        .eq('id', messageId)
        .eq('user_id', userId);
      if (updateErr) {
        return json({ error: 'db_error', message: 'Failed to persist reveal state.' }, 500);
      }
    }

    return json({ ok: true, messageId, fullAnswer });
  }

  if (action === 'update_preferences') {
    const uiLang = normalizeTorahAiLang(typeof body['uiLang'] === 'string' ? body['uiLang'] : 'ka');
    const studyLevel = normalizeTorahStudyLevel(
      typeof body['studyLevel'] === 'string' ? body['studyLevel'] : 'intermediate',
    );
    const defaultScope = normalizeTorahTopicScope(
      typeof body['defaultScope'] === 'string' ? body['defaultScope'] : 'all',
    );
    const { data, error } = await supabase
      .from('torah_user_preferences')
      .upsert(
        {
          user_id: userId,
          ui_lang: uiLang,
          study_level: studyLevel,
          default_scope: defaultScope,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select('ui_lang, study_level, default_scope, updated_at')
      .single();
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return json({
          ok: true,
          persisted: false,
          migrationRequired: true,
          preferences: { uiLang, studyLevel, defaultScope },
        });
      }
      return json({ error: 'db_error', message: 'Failed to save preferences.' }, 500);
    }
    return json({
      ok: true,
      persisted: true,
      preferences: {
        uiLang: data.ui_lang,
        studyLevel: data.study_level,
        defaultScope: data.default_scope,
        updatedAt: data.updated_at,
      },
    });
  }

  if (action === 'export_user_data') {
    const safeSelect = async (table: string, cols = '*') => {
      try {
        const { data, error } = await supabase.from(table).select(cols).eq('user_id', userId).limit(500);
        return error || !Array.isArray(data) ? [] : data;
      } catch {
        return [];
      }
    };
    const [sessions, messagesRaw, savedReferences, progress, bookmarks, studyEvents, chavrutaDiscussions, prefs] =
      await Promise.all([
        safeSelect('torah_ai_sessions'),
        safeSelect('torah_ai_messages'),
        safeSelect('torah_saved_references'),
        safeSelect('torah_learning_progress'),
        safeSelect('torah_bookmarked_questions'),
        safeSelect('torah_study_events'),
        safeSelect('torah_chavruta_saved_discussions'),
        safeSelect('torah_user_preferences'),
      ]);

    const messages = messagesRaw.map((row) => {
      const rec = row as unknown as Record<string, unknown>;
      return {
        ...rec,
        teacher_evaluation: rec['teacher_evaluation']
          ? redactTeacherEvaluationForClient(rec['teacher_evaluation'] as TorahTeacherEvaluation, {
              isPersistedForUser: true,
            })
          : null,
      };
    });

    return json({
      ok: true,
      exportedAt: new Date().toISOString(),
      data: {
        sessions,
        messages,
        savedReferences,
        progress,
        bookmarkedQuestions: bookmarks,
        studyEvents,
        chavrutaDiscussions,
        preferences: prefs[0] ?? null,
      },
    });
  }

  if (action === 'delete_user_data') {
    if (body['confirm'] !== 'DELETE_MY_DATA') {
      return json(
        { error: 'confirmation_required', message: 'Explicit confirmation is required to delete data.' },
        400,
      );
    }
    const tables = [
      'torah_study_events',
      'torah_bookmarked_questions',
      'torah_chavruta_saved_discussions',
      'torah_saved_references',
      'torah_learning_progress',
      'torah_ai_messages',
      'torah_ai_sessions',
      'torah_user_preferences',
    ];
    for (const table of tables) {
      try {
        await supabase.from(table).delete().eq('user_id', userId);
      } catch {
        // Optional unmigrated table skipped cleanly
      }
    }
    return json({ ok: true, deleted: true });
  }

  return json({ error: 'invalid_action', message: 'Unsupported session action.' }, 400);
}

export const Route = createFileRoute('/api/torah/sessions')({
  server: {
    handlers: {
      GET: ({ request }) => handleTorahSessionsGet(request),
      POST: ({ request }) => handleTorahSessionsPost(request),
    },
  },
});
