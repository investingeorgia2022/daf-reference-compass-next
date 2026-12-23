import { createFileRoute } from '@tanstack/react-router';
import {
  normalizeTorahAiLang,
  normalizeTorahStudyLevel,
  normalizeTorahStudyMode,
  normalizeTorahTopicScope,
  type TorahRulingKind,
} from '@/features/torahAi/torahAiTypes';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import { isValidUuid, verifyTorahBearerUser } from '@/server/torahAiAuth';
import { sanitizeSefariaUrl } from '@/server/torahCitationValidator';

const ALLOWED_RULINGS = new Set<TorahRulingKind>([
  'din',
  'minhag',
  'segulah',
  'practice',
  'disputed',
  'aggadah',
  'commentary',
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
        'id, session_id, role, content, learning_mode, study_level, verification_status, uncertainty_note, clarification_question, citations, opinions, ruling_breakdown, conflicts, layer_summary, teacher_evaluation, daily_halachot, follow_ups, provider, model, created_at',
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
              'id, session_id, role, content, verification_status, uncertainty_note, citations, opinions, ruling_breakdown, follow_ups, provider, model, created_at',
            )
            .eq('session_id', sessionId)
            .eq('user_id', userId)
            .order('created_at', { ascending: true })
            .limit(120)
        : null;

    if (messagesFallback?.error || (messagesPrimary.error && !isMissingColumnError(messagesPrimary.error))) {
      return json({ error: 'db_error', message: 'Failed to load messages.' }, 500);
    }
    const messagesRows = (
      (messagesPrimary.error ? messagesFallback?.data : messagesPrimary.data) || []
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
        teacherEvaluation: m['teacher_evaluation'] ?? undefined,
        dailyHalachot:
          Array.isArray(m['daily_halachot']) && m['daily_halachot'].length > 0
            ? m['daily_halachot']
            : undefined,
        followUps: Array.isArray(m['follow_ups']) ? m['follow_ups'] : [],
        provider: m['provider'] ?? undefined,
        model: m['model'] ?? undefined,
        createdAt: m['created_at'],
      })),
    });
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

  return json({
    ok: true,
    ...(progressErr ? { progressMigrationRequired: true } : {}),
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
