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
  resolveCloudflareTorahProvider,
  streamTorahAiResponse,
  TorahProviderError,
  translateTorahSearchQuery,
  type ResolvedTorahProvider,
} from '@/server/torahAiStream';
import {
  containsLeakedInternalToken,
  safeStreamProseLength,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import {
  extractCandidateRefs,
  hasGeorgianScript,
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

const MAX_QUESTION_LEN = 4000;
const GUEST_RATE_LIMIT_PER_MIN = 12;
const USER_RATE_LIMIT_PER_MIN = 30;

function isDeepTorahRequest(mode: string, question: string): boolean {
  if (mode === 'deep_study' || mode === 'compare_opinions' || mode === 'structured_study') return true;
  return (
    question.length > 180 ||
    /deep|comprehensive|exhaustive|in-depth|compare|all opinions|exact sources|without hallucinations|ღრმა|ამომწურავი|სიღრმისეული|წყარო|შედარ|ჰალახ|ტביל|კაშრუტ|כשרות|טבילה|טבילת כלים|tevil|kashrut|kosher|halacha|הלכה|עמוק|מעמיק|מקיף|מקורות|השוואה|ללא הזיות/i.test(
      question,
    )
  );
}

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