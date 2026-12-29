import {
  normalizeTorahAiLang,
  type TorahAiLang,
  type TorahStudyLevel,
} from '../features/torahAi/torahAiTypes';
import {
  MAX_RESEARCH_AI_COMMENTS,
  MAX_RESEARCH_ARGUMENTS,
  MAX_RESEARCH_HISTORY,
  MAX_RESEARCH_SOURCES,
  createEmptyResearchSession,
  makeResearchSessionId,
  sanitizeAiRole,
  sanitizeArgumentText,
  sanitizeCitedRefs,
  sanitizeResearchQuestion,
  type ChavrutaAiComment,
  type ChavrutaAiRole,
  type ChavrutaParticipantArgument,
  type ChavrutaResearchSession,
  type ChavrutaResearchStatus,
} from '../features/chavruta/chavrutaResearchTypes';
import type { RoomClientEvent, RoomRole, RoomSettings } from '../features/chavruta/roomTypes';
import { BYOK_HEADER_NAME } from './geminiRouter';
import { OPENAI_BYOK_HEADER_NAME } from './openaiRouter';
import { resolveTorahProvider, type ResolvedTorahProvider } from './torahAiStream';
import {
  buildChavrutaFinalReport,
  evaluateParticipantArgument,
  executeTorahIntelligenceResearch,
  type EngineExecutionDeps,
} from './torahIntelligenceEngine';

export interface ResearchActor {
  id: string;
  name: string;
  role: RoomRole;
}

export interface HandleResearchEventParams {
  event: Extract<
    RoomClientEvent,
    {
      type:
        | 'research:set_role'
        | 'research:submit_question'
        | 'research:add_argument'
        | 'research:evaluate_argument'
        | 'research:generate_report'
        | 'research:reset';
    }
  >;
  session: ChavrutaResearchSession | undefined;
  /** Optional getter returning the freshest room researchSession inside serialized commits. */
  getCurrentSession?: () => ChavrutaResearchSession | undefined;
  /** Optional per-room mutex runner to serialize researchSession state mutations. */
  runSerialized?: <T>(fn: () => Promise<T>) => Promise<T>;
  /** Optional per-room set preventing duplicate concurrent LLM calls for the same question id. */
  inFlightQuestionIds?: Set<string>;
  actor: ResearchActor;
  settings: RoomSettings;
  lang: TorahAiLang | string;
  studyLevel: TorahStudyLevel | 'scholar';
  folioLabel?: string | undefined;
  env?: unknown;
  engineDeps?: EngineExecutionDeps | undefined;
  now?: () => number;
  onState: (session: ChavrutaResearchSession) => void;
  onStatus: (status: ChavrutaResearchStatus, question?: string, errorMessage?: string) => void;
  onPersist: (session: ChavrutaResearchSession) => Promise<void>;
  onError: (code: string, message: string) => void;
}

const RESEARCH_TEXT_ERRORS = {
  forbiddenRole: {
    ka: 'მხოლოდ მასპინძელს ან თანამასპინძელს შეუძლია AI როლის შეცვლა, ანგარიშის გენერირება ან კვლევის გასუფთავება.',
    he: 'רק המארח או שותף לניהול יכולים לשנות תפקיד AI, ליצור דוח או לאפס את המחקר.',
    en: 'Only the host or co-host can change the AI role, generate the final report, or reset the session.',
  },
  askRestricted: {
    ka: 'ამჟამად მხოლოდ მასპინძელს შეუძლია AI კვლევის გაშვება ან არგუმენტის შეფასება.',
    he: 'כרגע רק המארח יכול להריץ מחקר AI או לבקש הערכת טיעון.',
    en: 'Currently only the host or co-host can run AI research or trigger argument evaluation.',
  },
  missingProvider: {
    ka: 'სერვერზე AI გასაღები არ არის კონფიგურირებული. გთხოვთ გამოიყენოთ საკუთარი გასაღები ან დაუკავშირდეთ ადმინისტრატორს.',
    he: 'מפתח AI אינו מוגדר בשרת. ניתן להשתמש במפתח אישי או לפנות למנהל.',
    en: 'No AI provider key is configured on the server. Provide a personal key or contact the administrator.',
  },
  researchFailed: {
    ka: 'კვლევის შესრულება ვერ მოხერხდა. წინა დადასტურებული ისტორია შენარჩუნებულია.',
    he: 'המחקר נכשל. ההיסטוריה המאומתת הקודמת נשמרה במלואה.',
    en: 'Research execution failed. Previous verified history was preserved unchanged.',
  },
  argNotFound: {
    ka: 'მითითებული არგუმენტი ვერ მოიძებნა.',
    he: 'הטיעון המבוקש לא נמצא.',
    en: 'The requested participant argument was not found.',
  },
  emptyResult: {
    ka: 'AI-მ ცარიელი პასუხი დააბრუნა — ისტორიაში არაფერი დამატებულა.',
    he: 'ה-AI החזיר תשובה ריקה — דבר לא נשמר בהיסטוריה.',
    en: 'The AI returned an empty response — nothing was committed to history.',
  },
} as const;

function isModerator(role: RoomRole): boolean {
  return role === 'host' || role === 'cohost';
}

function sanitizeOptionalApiKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 200 || /\s/.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeEventId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 80);
}

/**
 * Shared client event parser for all `research:*` WebSocket messages.
 * Reused identically by `ChavrutaRoomDurableObject` and `ChavrutaRoomHub`.
 */
export function parseResearchClientEvent(
  obj: Record<string, unknown>,
): HandleResearchEventParams['event'] | null {
  switch (obj['type']) {
    case 'research:set_role': {
      const role = sanitizeAiRole(obj['role']);
      if (!role) return null;
      return { type: 'research:set_role', role };
    }
    case 'research:submit_question': {
      const id = sanitizeEventId(obj['id']);
      const text = sanitizeResearchQuestion(obj['text']);
      if (!id || !text) return null;
      const userApiKey = sanitizeOptionalApiKey(obj['userApiKey']);
      return {
        type: 'research:submit_question',
        id,
        text,
        ...(userApiKey ? { userApiKey } : {}),
      };
    }
    case 'research:add_argument': {
      const id = sanitizeEventId(obj['id']);
      const text = sanitizeArgumentText(obj['text']);
      if (!id || !text) return null;
      const citedRefs = sanitizeCitedRefs(obj['citedRefs']);
      return {
        type: 'research:add_argument',
        id,
        text,
        ...(citedRefs.length > 0 ? { citedRefs } : {}),
      };
    }
    case 'research:evaluate_argument': {
      const argumentId = sanitizeEventId(obj['argumentId']);
      if (!argumentId) return null;
      return { type: 'research:evaluate_argument', argumentId };
    }
    case 'research:generate_report':
      return { type: 'research:generate_report' };
    case 'research:reset':
      return { type: 'research:reset' };
    default:
      return null;
  }
}

export function isResearchClientEventType(type: unknown): boolean {
  return (
    type === 'research:set_role' ||
    type === 'research:submit_question' ||
    type === 'research:add_argument' ||
    type === 'research:evaluate_argument' ||
    type === 'research:generate_report' ||
    type === 'research:reset'
  );
}

export function ensureResearchSession(
  existing: ChavrutaResearchSession | undefined,
  now = Date.now(),
): ChavrutaResearchSession {
  if (existing && existing.sessionId) {
    return existing;
  }
  return createEmptyResearchSession(makeResearchSessionId(), now);
}

/**
 * Formats the active shared research session as concise silent context for the
 * voice AI Rabbi so voice and text research share role & verified-source discipline.
 */
export function formatResearchSessionForRabbiPrompt(
  session: ChavrutaResearchSession | undefined,
): string {
  if (!session) return '';
  if (
    !session.activeQuestion &&
    session.sources.length === 0 &&
    session.participantArguments.length === 0
  ) {
    return '';
  }

  const lines: string[] = [
    `SHARED RESEARCH SESSION CONTEXT (Active AI Role: ${session.aiRole.toUpperCase()})`,
  ];
  if (session.activeQuestion) {
    lines.push(`Active Question: ${session.activeQuestion.slice(0, 300)}`);
  }
  if (session.sources.length > 0) {
    lines.push('Session Sources (respect verification statuses strictly):');
    for (const s of session.sources.slice(0, 8)) {
      lines.push(`- [${s.evidenceStatus}] ${s.displayTitle} (${s.canonicalRef})`);
    }
  }
  if (session.participantArguments.length > 0) {
    lines.push('Participant Arguments:');
    for (const a of session.participantArguments.slice(-6)) {
      lines.push(
        `- ${a.participantName}${a.status ? ` [${a.status}]` : ''}: ${a.text.slice(0, 200)}`,
      );
    }
  }
  if (session.unresolvedReason) {
    lines.push(`Unresolved notice: ${session.unresolvedReason.slice(0, 240)}`);
  }
  lines.push(
    'Do not cite unverified references as established rulings or fabricate quotes.',
  );
  return lines.join('\n');
}

function resolveProviderForChavruta(
  userApiKey: string | undefined,
  env: unknown,
): ResolvedTorahProvider {
  const headers = new Headers();
  if (userApiKey) {
    // Route BYOK key strictly through server-side header without ever logging or persisting it.
    if (userApiKey.startsWith('sk-')) {
      headers.set(OPENAI_BYOK_HEADER_NAME, userApiKey);
    } else {
      headers.set(BYOK_HEADER_NAME, userApiKey);
    }
  }
  const req = new Request('https://chavruta.internal/research', { headers });
  return resolveTorahProvider(req, 'auto', env);
}

function bumpVersion(session: ChavrutaResearchSession, now: number): ChavrutaResearchSession {
  return {
    ...session,
    updatedAt: now,
    version: Math.max(1, session.version) + 1,
  };
}

/**
 * Single authoritative handler for ALL Chavruta Live `research:*` events.
 * Shared identically by `ChavrutaRoomDurableObject` and `ChavrutaRoomHub`.
 *
 * Guarantees:
 * - Server-side role enforcement (`host`/`cohost` for role/report/reset).
 * - Respects `settings.allowParticipantAskRabbi` for running research/evaluations.
 * - Server stamps verified `actor.id`/`actor.name` on participant arguments.
 * - Atomic history commit: never commits partial/failed AI responses.
 * - Progressive live status broadcasts (`planning` → `retrieving` → `analyzing` → `validating`).
 */
export async function handleChavrutaResearchEvent(
  params: HandleResearchEventParams,
): Promise<ChavrutaResearchSession> {
  const nowFn = params.now ?? (() => Date.now());
  const lang: TorahAiLang = normalizeTorahAiLang(params.lang);
  const studyLevel: TorahStudyLevel =
    params.studyLevel === 'scholar' ? 'advanced' : params.studyLevel;
  const getCurrent = params.getCurrentSession ?? (() => params.session);
  const runSerialized = params.runSerialized ?? (<T,>(fn: () => Promise<T>) => fn());
  const inFlightIds = params.inFlightQuestionIds;

  switch (params.event.type) {
    case 'research:set_role': {
      const targetRole = params.event.role;
      return runSerialized(async () => {
        const now = nowFn();
        let session = ensureResearchSession(getCurrent(), now);
        if (!isModerator(params.actor.role)) {
          params.onError('forbidden', RESEARCH_TEXT_ERRORS.forbiddenRole[lang]);
          return session;
        }
        if (session.aiRole === targetRole) {
          params.onState(session);
          return session;
        }
        session = bumpVersion(
          {
            ...session,
            aiRole: targetRole,
            errorMessage: undefined,
          },
          now,
        );
        await params.onPersist(session);
        params.onState(session);
        return session;
      });
    }

    case 'research:reset': {
      return runSerialized(async () => {
        const now = nowFn();
        const session = ensureResearchSession(getCurrent(), now);
        if (!isModerator(params.actor.role)) {
          params.onError('forbidden', RESEARCH_TEXT_ERRORS.forbiddenRole[lang]);
          return session;
        }
        const next = createEmptyResearchSession(makeResearchSessionId(), now);
        next.aiRole = session.aiRole;
        next.version = Math.max(1, session.version) + 1;
        await params.onPersist(next);
        params.onState(next);
        return next;
      });
    }

    case 'research:add_argument': {
      const argEvent = params.event;
      return runSerialized(async () => {
        const now = nowFn();
        let session = ensureResearchSession(getCurrent(), now);
        // Idempotency: ignore duplicate client retries with the same argument id.
        if (session.participantArguments.some((a) => a.id === argEvent.id)) {
          return session;
        }
        // Strictly stamp verified participant identity from server session — never trust client payload.
        const newArg: ChavrutaParticipantArgument = {
          id: argEvent.id,
          participantId: params.actor.id,
          participantName: params.actor.name,
          text: argEvent.text,
          citedRefs: argEvent.citedRefs ?? [],
          createdAt: now,
        };
        session = bumpVersion(
          {
            ...session,
            participantArguments: [...session.participantArguments, newArg].slice(
              -MAX_RESEARCH_ARGUMENTS,
            ),
            errorMessage: undefined,
          },
          now,
        );
        await params.onPersist(session);
        params.onState(session);
        return session;
      });
    }

    case 'research:evaluate_argument': {
      const evalEvent = params.event;
      return runSerialized(async () => {
        const now = nowFn();
        let session = ensureResearchSession(getCurrent(), now);
        if (!isModerator(params.actor.role) && !params.settings.allowParticipantAskRabbi) {
          params.onError('rabbi_ask_restricted', RESEARCH_TEXT_ERRORS.askRestricted[lang]);
          return session;
        }
        const targetIdx = session.participantArguments.findIndex(
          (a) => a.id === evalEvent.argumentId,
        );
        if (targetIdx < 0) {
          params.onError('not_found', RESEARCH_TEXT_ERRORS.argNotFound[lang]);
          return session;
        }
        const target = session.participantArguments[targetIdx]!;
        const evaluation = evaluateParticipantArgument({
          argument: target,
          sources: session.sources,
          activeQuestion: session.activeQuestion,
          lang,
          role: session.aiRole,
        });
        const updatedArgs = [...session.participantArguments];
        updatedArgs[targetIdx] = {
          ...target,
          status: evaluation.status,
          criteria: evaluation.criteria,
          evaluationNote: evaluation.evaluationNote,
          supportingSourceIds: evaluation.supportingSourceIds,
          contradictingSourceIds: evaluation.contradictingSourceIds,
          evaluatedByRole: evaluation.evaluatedByRole,
          evaluatedAt: evaluation.evaluatedAt,
        };
        session = bumpVersion(
          {
            ...session,
            participantArguments: updatedArgs,
            errorMessage: undefined,
          },
          nowFn(),
        );
        await params.onPersist(session);
        params.onState(session);
        return session;
      });
    }

    case 'research:generate_report': {
      return runSerialized(async () => {
        const now = nowFn();
        let session = ensureResearchSession(getCurrent(), now);
        if (!isModerator(params.actor.role)) {
          params.onError('forbidden', RESEARCH_TEXT_ERRORS.forbiddenRole[lang]);
          return session;
        }
        const report = buildChavrutaFinalReport({
          session,
          lang,
          generatedByName: params.actor.name,
          now,
        });
        session = bumpVersion(
          {
            ...session,
            report,
            errorMessage: undefined,
          },
          now,
        );
        await params.onPersist(session);
        params.onState(session);
        return session;
      });
    }

    case 'research:submit_question': {
      const qEvent = params.event;
      // Serialized admission check prevents duplicate concurrent LLM calls for the same id
      // and ensures missing-provider errors commit atomically on the latest state.
      const admission = await runSerialized(async (): Promise<{
        proceed: boolean;
        snapshot: ChavrutaResearchSession;
      }> => {
        const now = nowFn();
        const current = ensureResearchSession(getCurrent(), now);
        if (!isModerator(params.actor.role) && !params.settings.allowParticipantAskRabbi) {
          params.onError('rabbi_ask_restricted', RESEARCH_TEXT_ERRORS.askRestricted[lang]);
          return { proceed: false, snapshot: current };
        }
        if (
          current.aiComments.some((c) => c.id === qEvent.id) ||
          inFlightIds?.has(qEvent.id)
        ) {
          return { proceed: false, snapshot: current };
        }
        const providerCheck = resolveProviderForChavruta(qEvent.userApiKey, params.env);
        if (providerCheck.provider === 'none' && !params.engineDeps?.generateText) {
          const msg = RESEARCH_TEXT_ERRORS.missingProvider[lang];
          const errored = bumpVersion(
            {
              ...current,
              status: 'error',
              errorMessage: msg,
            },
            now,
          );
          await params.onPersist(errored);
          params.onStatus('error', qEvent.text, msg);
          params.onError('missing_provider', msg);
          params.onState(errored);
          return { proceed: false, snapshot: errored };
        }
        inFlightIds?.add(qEvent.id);
        if (!getCurrent()?.sessionId) {
          await params.onPersist(current);
        }
        return { proceed: true, snapshot: current };
      });

      if (!admission.proceed) {
        return admission.snapshot;
      }

      const priorSession = admission.snapshot;
      const provider = resolveProviderForChavruta(qEvent.userApiKey, params.env);

      try {
        const result = await executeTorahIntelligenceResearch({
          question: qEvent.text,
          lang,
          scope: 'halacha',
          studyLevel,
          history: priorSession.history,
          provider,
          chavrutaRole: priorSession.aiRole,
          participantArguments: priorSession.participantArguments,
          activeFolioLabel: params.folioLabel,
          runtimeEnv: params.env,
          onStatus: (stage) => {
            // Do not broadcast stale progress stages after a reset replaced the session.
            const live = getCurrent();
            if (live && live.sessionId !== priorSession.sessionId) return;
            params.onStatus(stage, qEvent.text);
          },
          deps: params.engineDeps,
        });

        const answerText = (result.answer.answer || '').trim();
        if (!answerText) {
          return runSerialized(async () => {
            const now = nowFn();
            const latest = ensureResearchSession(getCurrent(), now);
            if (latest.sessionId !== priorSession.sessionId) {
              return latest;
            }
            const msg = RESEARCH_TEXT_ERRORS.emptyResult[lang];
            const errored = bumpVersion(
              {
                ...latest,
                status: 'error',
                errorMessage: msg,
              },
              now,
            );
            await params.onPersist(errored);
            params.onStatus('error', qEvent.text, msg);
            params.onError('empty_response', msg);
            params.onState(errored);
            return errored;
          });
        }

        const completedAt = nowFn();
        const newComment: ChavrutaAiComment = {
          id: qEvent.id,
          role: priorSession.aiRole,
          question: qEvent.text,
          text: answerText.slice(0, 4000),
          archetype: result.plan.archetype,
          depth: result.plan.depth,
          verificationStatus: result.answer.verificationStatus,
          practicalOutcome: result.answer.practicalOutcome,
          unresolvedReason: result.answer.unresolvedReason,
          sourceIds: result.boardSources.map((s) => s.sourceId),
          timestamp: completedAt,
        };

        const pendingVerifications = new Set<string>();
        for (const s of result.boardSources) {
          if (
            s.retrievalOrigin === 'offline_reference' ||
            s.evidenceStatus === 'UNVERIFIED_REFERENCE'
          ) {
            pendingVerifications.add(s.displayTitle);
          }
          for (const pv of s.pendingVerification ?? []) {
            pendingVerifications.add(pv);
          }
        }
        if (result.answer.pendingVerifications) {
          for (const pv of result.answer.pendingVerifications) {
            pendingVerifications.add(pv);
          }
        }

        const missingFacts = Array.from(
          new Set(result.answer.caseClassification?.missingFacts ?? []),
        ).slice(0, 10);

        const nextStep =
          result.answer.clarificationQuestion ||
          (pendingVerifications.size > 0
            ? lang === 'ka'
              ? 'გადაამოწმეთ დაუდასტურებელი მითითებები ბეჭდურ პირველწყაროში.'
              : lang === 'he'
                ? 'יש לבדוק את ההפניות הלא מאומתות במקור ראשוני מודפס.'
                : 'Verify pending references against printed primary sources.'
            : result.answer.practicalOutcome === 'unresolved'
              ? lang === 'ka'
                ? 'დააზუსტეთ ფაქტობრივი გარემოებები და საჭიროების შემთხვევაში მიმართეთ რაბის.'
                : lang === 'he'
                  ? 'חדדו את פרטי המקרה והתייעצו עם רב מוסמך בעת הצורך.'
                  : 'Clarify missing facts and consult a qualified rabbi if needed.'
              : undefined);

        // Serialized atomic commit onto LATEST state:
        // - Discards stale AI output if `research:reset` replaced `sessionId` while in flight.
        // - Preserves concurrent participantArguments, aiRole, and report updates.
        return runSerialized(async () => {
          const latest = ensureResearchSession(getCurrent(), completedAt);
          if (latest.sessionId !== priorSession.sessionId) {
            return latest;
          }
          if (latest.aiComments.some((c) => c.id === qEvent.id)) {
            return latest;
          }
          const nextHistory = [
            ...latest.history,
            { role: 'user' as const, content: qEvent.text.slice(0, 2200) },
            { role: 'assistant' as const, content: answerText.slice(0, 2200) },
          ].slice(-MAX_RESEARCH_HISTORY);

          const committed: ChavrutaResearchSession = {
            ...latest,
            status: 'ready',
            activeQuestion: qEvent.text,
            archetype: result.plan.archetype,
            depth: result.plan.depth,
            sources: result.boardSources.slice(0, MAX_RESEARCH_SOURCES),
            opinions: result.answer.opinions,
            aiComments: [...latest.aiComments, newComment].slice(-MAX_RESEARCH_AI_COMMENTS),
            history: nextHistory,
            missingFacts,
            pendingVerifications: Array.from(pendingVerifications).slice(0, 12),
            unresolvedReason: result.answer.unresolvedReason,
            practicalOutcome: result.answer.practicalOutcome,
            nextStep,
            errorMessage: undefined,
            updatedAt: completedAt,
            version: Math.max(1, latest.version, priorSession.version) + 1,
          };

          await params.onPersist(committed);
          params.onStatus('ready', qEvent.text);
          params.onState(committed);
          return committed;
        });
      } catch (err) {
        // Redact raw upstream errors — never leak keys or stack traces; keep prior history untouched.
        console.error(
          '[chavruta-research] Engine failure:',
          err instanceof Error ? err.name : 'unknown',
        );
        return runSerialized(async () => {
          const now = nowFn();
          const latest = ensureResearchSession(getCurrent(), now);
          if (latest.sessionId !== priorSession.sessionId) {
            return latest;
          }
          const msg = RESEARCH_TEXT_ERRORS.researchFailed[lang];
          const errored = bumpVersion(
            {
              ...latest,
              status: 'error',
              errorMessage: msg,
            },
            now,
          );
          await params.onPersist(errored);
          params.onStatus('error', qEvent.text, msg);
          params.onError('research_failed', msg);
          params.onState(errored);
          return errored;
        });
      } finally {
        inFlightIds?.delete(qEvent.id);
      }
    }
  }
}

export type { ChavrutaAiRole };
