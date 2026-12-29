import { geminiHeaders } from '@/talmud/utils/geminiSettings';
import { openAiHeaders } from '@/talmud/utils/openaiSettings';
import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahAiMessageRecord,
  TorahAiSessionSummary,
  TorahBookmarkedQuestionRecord,
  TorahChavrutaHighlight,
  TorahChavrutaSavedDiscussionRecord,
  TorahHistoryTurn,
  TorahLessonProgressRecord,
  TorahProviderPreference,
  TorahRulingKind,
  TorahSavedReferenceRecord,
  TorahSseEvent,
  TorahStudyEventRecord,
  TorahStudyEventType,
  TorahStudyLevel,
  TorahStudyMode,
  TorahTopicScope,
} from './torahAiTypes';

export interface AskTorahParams {
  question: string;
  lang: TorahAiLang;
  scope: TorahTopicScope;
  provider: TorahProviderPreference;
  history: TorahHistoryTurn[];
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  lessonTopic?: string | undefined;
  revealAnswer?: boolean | undefined;
  sessionId?: string | undefined;
  accessToken?: string | null | undefined;
  signal?: AbortSignal | undefined;
  onEvent: (event: TorahSseEvent) => void;
}

/** Reads SSE frames incrementally from a Response body. */
export async function parseTorahSseStream(
  response: Response,
  onEvent: (event: TorahSseEvent) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Streaming body unavailable.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const flushBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const raw = dataLines.join('\n').trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as TorahSseEvent;
      if (parsed && typeof parsed === 'object' && typeof parsed.type === 'string') {
        onEvent(parsed);
      }
    } catch {
      // Ignore malformed SSE chunk
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) flushBlock(part);
    }
  }
  if (buffer.trim()) {
    flushBlock(buffer);
  }
}

export async function askTorahStream(params: AskTorahParams): Promise<void> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...geminiHeaders(),
    ...openAiHeaders(),
  };
  if (params.accessToken) {
    headers['Authorization'] = `Bearer ${params.accessToken}`;
  }

  const init: RequestInit = {
    method: 'POST',
    headers,
    body: JSON.stringify({
      question: params.question,
      lang: params.lang,
      scope: params.scope,
      provider: params.provider,
      history: params.history,
      mode: params.mode,
      studyLevel: params.studyLevel,
      lessonTopic: params.lessonTopic,
      revealAnswer: params.revealAnswer,
      sessionId: params.sessionId,
    }),
  };
  if (params.signal) init.signal = params.signal;
  const res = await fetch('/api/torah/ask', init);

  if (!res.ok) {
    let code = 'request_failed';
    let message = `Request failed (${res.status}).`;
    try {
      const errBody = (await res.json()) as { error?: string; code?: string; message?: string };
      code = errBody.code || errBody.error || code;
      message = errBody.message || message;
    } catch {
      // Ignore JSON parse errors
    }
    params.onEvent({ type: 'error', code, message, status: res.status });
    return;
  }

  await parseTorahSseStream(res, params.onEvent);
}

export async function fetchTorahSessions(accessToken: string): Promise<{
  sessions: TorahAiSessionSummary[];
  savedReferences: TorahSavedReferenceRecord[];
  progress: TorahLessonProgressRecord[];
  bookmarkedQuestions: TorahBookmarkedQuestionRecord[];
  studyEvents: TorahStudyEventRecord[];
  chavrutaDiscussions: TorahChavrutaSavedDiscussionRecord[];
  stage5MigrationRequired?: boolean;
}> {
  const res = await fetch('/api/torah/sessions', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`sessions_load_${res.status}`);
  const body = (await res.json()) as {
    sessions?: TorahAiSessionSummary[];
    savedReferences?: TorahSavedReferenceRecord[];
    progress?: TorahLessonProgressRecord[];
    bookmarkedQuestions?: TorahBookmarkedQuestionRecord[];
    studyEvents?: TorahStudyEventRecord[];
    chavrutaDiscussions?: TorahChavrutaSavedDiscussionRecord[];
    stage5MigrationRequired?: boolean;
  };
  return {
    sessions: Array.isArray(body.sessions) ? body.sessions : [],
    savedReferences: Array.isArray(body.savedReferences) ? body.savedReferences : [],
    progress: Array.isArray(body.progress) ? body.progress : [],
    bookmarkedQuestions: Array.isArray(body.bookmarkedQuestions) ? body.bookmarkedQuestions : [],
    studyEvents: Array.isArray(body.studyEvents) ? body.studyEvents : [],
    chavrutaDiscussions: Array.isArray(body.chavrutaDiscussions) ? body.chavrutaDiscussions : [],
    stage5MigrationRequired: Boolean(body.stage5MigrationRequired),
  };
}

export async function fetchTorahSessionMessages(
  accessToken: string,
  sessionId: string,
): Promise<{
  session: TorahAiSessionSummary;
  messages: TorahAiMessageRecord[];
}> {
  const res = await fetch(
    `/api/torah/sessions?sessionId=${encodeURIComponent(sessionId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`session_detail_${res.status}`);
  const body = (await res.json()) as {
    session: TorahAiSessionSummary;
    messages?: TorahAiMessageRecord[];
  };
  return {
    session: body.session,
    messages: Array.isArray(body.messages) ? body.messages : [],
  };
}

export async function deleteTorahSession(
  accessToken: string,
  sessionId: string,
): Promise<void> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'delete_session', sessionId }),
  });
  if (!res.ok) throw new Error(`session_delete_${res.status}`);
}

export async function saveTorahReference(
  accessToken: string,
  payload: {
    sessionId?: string | null;
    canonicalRef: string;
    label: string;
    heText?: string | null;
    excerpt?: string | null;
    quoteType: 'direct' | 'paraphrase';
    rulingKind?: TorahRulingKind | null;
    sourceUrl?: string | null;
  },
): Promise<TorahSavedReferenceRecord> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'save_reference', ...payload }),
  });
  if (!res.ok) throw new Error(`ref_save_${res.status}`);
  const body = (await res.json()) as { savedReference: TorahSavedReferenceRecord };
  return body.savedReference;
}

export async function deleteTorahReference(
  accessToken: string,
  referenceId: string,
): Promise<void> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'delete_reference', referenceId }),
  });
  if (!res.ok) throw new Error(`ref_delete_${res.status}`);
}

export async function importGuestTorahSession(
  accessToken: string,
  payload: {
    title?: string;
    language: TorahAiLang;
    topicScope: TorahTopicScope;
    mode: TorahStudyMode;
    studyLevel: TorahStudyLevel;
    messages: TorahAiMessageRecord[];
  },
): Promise<{ session: TorahAiSessionSummary; importedCount: number }> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      action: 'import_guest_session',
      title: payload.title,
      language: payload.language,
      topicScope: payload.topicScope,
      mode: payload.mode,
      studyLevel: payload.studyLevel,
      messages: payload.messages.map((m) => ({
        role: m.role,
        content: m.content,
        mode: m.mode,
        studyLevel: m.studyLevel,
        verificationStatus: m.verificationStatus,
        uncertaintyNote: m.uncertaintyNote,
        clarificationQuestion: m.clarificationQuestion,
        citations: m.citations,
        opinions: m.opinions,
        rulingBreakdown: m.rulingBreakdown,
        conflicts: m.conflicts,
        layerSummary: m.layerSummary,
        teacherEvaluation: m.teacherEvaluation,
        dailyHalachot: m.dailyHalachot,
        followUps: m.followUps,
      })),
    }),
  });
  if (!res.ok) throw new Error(`guest_import_${res.status}`);
  return (await res.json()) as {
    session: TorahAiSessionSummary;
    importedCount: number;
  };
}

export async function saveTorahLessonProgress(
  accessToken: string,
  payload: {
    lessonKey: string;
    topic: string;
    mode: TorahStudyMode;
    studyLevel: TorahStudyLevel;
    completedHalachot: number;
    totalHalachot: number;
    lastScore?: number | null;
    notes?: string | null;
  },
): Promise<TorahLessonProgressRecord> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'save_lesson_progress', ...payload }),
  });
  if (!res.ok) {
    let code = `progress_save_${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) code = errBody.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(code);
  }
  const body = (await res.json()) as { progress: TorahLessonProgressRecord };
  return body.progress;
}

export async function fetchTorahLessonProgress(
  accessToken: string,
): Promise<TorahLessonProgressRecord[]> {
  const res = await fetch('/api/torah/sessions?include=progress', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`progress_load_${res.status}`);
  const body = (await res.json()) as { progress?: TorahLessonProgressRecord[] };
  return Array.isArray(body.progress) ? body.progress : [];
}

export async function fetchTorahSources(params: {
  query: string;
  scope?: TorahTopicScope;
  limit?: number;
  signal?: AbortSignal;
}): Promise<{
  sources: RetrievedTorahSource[];
  pgvectorCount: number;
  sefariaCount: number;
}> {
  const qs = new URLSearchParams({
    q: params.query,
    scope: params.scope ?? 'all',
    limit: String(params.limit ?? 6),
  });
  const init: RequestInit = {};
  if (params.signal) init.signal = params.signal;
  const res = await fetch(`/api/torah/sources?${qs.toString()}`, init);
  if (!res.ok) throw new Error(`sources_load_${res.status}`);
  const body = (await res.json()) as {
    sources?: RetrievedTorahSource[];
    pgvectorCount?: number;
    sefariaCount?: number;
  };
  return {
    sources: Array.isArray(body.sources) ? body.sources : [],
    pgvectorCount: Number(body.pgvectorCount) || 0,
    sefariaCount: Number(body.sefariaCount) || 0,
  };
}

export async function bookmarkTorahQuestion(
  accessToken: string,
  payload: {
    sessionId?: string | null;
    messageId?: string | null;
    question: string;
    answerSummary: string;
    topicScope: TorahTopicScope;
    mode: TorahStudyMode;
    canonicalRefs: string[];
    note?: string | null;
  },
): Promise<TorahBookmarkedQuestionRecord> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'bookmark_question', ...payload }),
  });
  if (!res.ok) {
    let code = `bookmark_save_${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) code = errBody.error;
    } catch {
      // Ignore parse errors
    }
    throw new Error(code);
  }
  const body = (await res.json()) as { bookmarkedQuestion: TorahBookmarkedQuestionRecord };
  return body.bookmarkedQuestion;
}

export async function deleteTorahBookmarkedQuestion(
  accessToken: string,
  bookmarkId: string,
): Promise<void> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'delete_bookmarked_question', bookmarkId }),
  });
  if (!res.ok) throw new Error(`bookmark_delete_${res.status}`);
}

export async function recordTorahStudyEvent(
  accessToken: string,
  payload: {
    eventType: TorahStudyEventType;
    lessonKey?: string | null;
    topic: string;
    topicScope: TorahTopicScope;
    mode: TorahStudyMode;
    studyLevel: TorahStudyLevel;
    metadata?: Record<string, unknown>;
  },
): Promise<TorahStudyEventRecord | null> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'record_study_event', ...payload }),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { studyEvent?: TorahStudyEventRecord };
  return body.studyEvent ?? null;
}

export async function fetchChavrutaDiscussions(
  accessToken: string,
): Promise<{ discussions: TorahChavrutaSavedDiscussionRecord[]; migrationRequired: boolean }> {
  const res = await fetch('/api/torah/sessions?include=chavruta', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`chavruta_load_${res.status}`);
  const body = (await res.json()) as {
    chavrutaDiscussions?: TorahChavrutaSavedDiscussionRecord[];
    migrationRequired?: boolean;
  };
  return {
    discussions: Array.isArray(body.chavrutaDiscussions) ? body.chavrutaDiscussions : [],
    migrationRequired: Boolean(body.migrationRequired),
  };
}

export async function saveChavrutaDiscussion(
  accessToken: string,
  payload: {
    roomId?: string | null;
    roomTitle: string;
    inviteCode?: string | null;
    folioLabel?: string | null;
    sourceRef?: string | null;
    sourceText?: string | null;
    highlights: TorahChavrutaHighlight[];
    messages: Array<{ senderName: string; kind: string; text: string; createdAt?: string }>;
    summaryNote?: string | null;
  },
): Promise<TorahChavrutaSavedDiscussionRecord> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'save_chavruta_discussion', ...payload }),
  });
  if (!res.ok) {
    let code = `chavruta_save_${res.status}`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) code = errBody.error;
    } catch {
      // Ignore parse errors
    }
    throw new Error(code);
  }
  const body = (await res.json()) as { chavrutaDiscussion: TorahChavrutaSavedDiscussionRecord };
  return body.chavrutaDiscussion;
}

export async function revealTeacherAnswer(params: {
  accessToken?: string | null | undefined;
  messageId?: string | undefined;
  revealToken?: string | undefined;
}): Promise<string> {
  if (params.accessToken && params.messageId && !params.revealToken) {
    const res = await fetch('/api/torah/sessions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({ action: 'reveal_teacher_answer', messageId: params.messageId }),
    });
    if (!res.ok) {
      throw new Error(`reveal_${res.status}`);
    }
    const body = (await res.json()) as { fullAnswer?: string };
    if (!body.fullAnswer) throw new Error('reveal_empty');
    return body.fullAnswer;
  }

  if (params.revealToken) {
    const res = await fetch('/api/torah/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'reveal_teacher_answer', revealToken: params.revealToken }),
    });
    if (!res.ok) {
      throw new Error(`reveal_${res.status}`);
    }
    const body = (await res.json()) as { fullAnswer?: string };
    if (!body.fullAnswer) throw new Error('reveal_empty');
    return body.fullAnswer;
  }

  throw new Error('reveal_missing_target');
}

export async function deleteChavrutaDiscussion(
  accessToken: string,
  discussionId: string,
): Promise<void> {
  const res = await fetch('/api/torah/sessions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action: 'delete_chavruta_discussion', discussionId }),
  });
  if (!res.ok) throw new Error(`chavruta_delete_${res.status}`);
}
