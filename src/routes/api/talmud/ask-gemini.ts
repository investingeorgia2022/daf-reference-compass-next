import { createFileRoute } from '@tanstack/react-router';
import { normalizeTorahTopicScope } from '@/features/torahAi/torahAiTypes';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import {
  askJson,
  errorResponse,
  readJsonBody,
  str,
  type AiCtx,
} from '@/server/talmudAi';
import { isAllowedRequestOrigin, readUserGemini } from '@/server/geminiRouter';
import {
  checkTorahGlobalRateLimit,
  getClientIp,
  readTorahEnv,
} from '@/server/torahAiAuth';
import { retrieveVerifiedTorahSources } from '@/server/torahRetrieval';
import { buildLegacyTalmudSourceCards } from '@/server/talmudGeminiSources';

const ANSWER_SHAPE = `{"answerKa":"string","summaryHe":"string","keyPointsKa":["string"],"halachaTakeawayKa":"string"}`;

function normalizeStringList(value: unknown, max = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, max)
    .map((item) => item.trim().slice(0, 500));
}

export const Route = createFileRoute('/api/talmud/ask-gemini')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, runtimeEnv)) {
          return Response.json({ error: 'origin_forbidden' }, { status: 403 });
        }

        const body = await readJsonBody(request);
        const question = str(body.question, 1000).trim();
        if (!question) {
          return Response.json(
            { error: 'missing_question', message: 'Please enter a question.' },
            { status: 400 },
          );
        }

        const rateLimit = await checkTorahGlobalRateLimit(
          `legacy-talmud:ip:${getClientIp(request)}`,
          12,
          60_000,
          runtimeEnv,
        );
        if (!rateLimit.allowed) {
          return Response.json(
            { error: 'rate_limited', message: 'Too many requests. Please wait before asking again.' },
            { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } },
          );
        }

        const scope = normalizeTorahTopicScope(str(body.scope, 40));
        const user = readUserGemini(request);
        const ctx: AiCtx = { user, tier: 'complex' };

        try {
          const systemGeminiKey = readTorahEnv('GEMINI_API_KEY', runtimeEnv);
          const retrieval = await retrieveVerifiedTorahSources({
            query: question,
            scope,
            maxSources: 5,
            geminiApiKey: user?.key || systemGeminiKey || undefined,
            runtimeEnv,
          });
          const sources = buildLegacyTalmudSourceCards(retrieval.sources, 5);

          if (sources.length === 0) {
            return Response.json({
              answerKa:
                'ამ კითხვაზე ამჟამად ვერ მოიძებნა ტექსტით გამყარებული წყარო. ამიტომ სანდო ჰალახურ დასკვნას არ წარმოვადგენ. სცადეთ უფრო ზუსტი მითითებით — ტრაქტატი და დაფი, წიგნი და თავი ან სიმანი.',
              summaryHe: '',
              keyPointsKa: [],
              halachaTakeawayKa: 'წყაროების გარეშე პრაქტიკული ჰალახური დასკვნა არ გაიცემა.',
              sources: [],
              retrieval: {
                pgvectorCount: retrieval.pgvectorCount,
                sefariaCount: retrieval.sefariaCount,
                totalRetrieved: 0,
              },
            });
          }

          const answer = await askJson(
            [
              'Answer the learner in natural Georgian using ONLY the retrieved source records supplied in the input.',
              'Treat each sourceId and canonicalRef as fixed metadata. Cite only source IDs and exact canonical references present in those records.',
              'Never invent a quotation, tractate, daf, siman, seif, author attribution, opinion, or source location.',
              'Use Hebrew/Aramaic text only when it appears verbatim in a retrieved record. Paraphrases must be clearly described as explanations, not quotations.',
              'If the retrieved passages do not directly establish the requested detail, say what is missing and do not infer a practical ruling.',
              'Distinguish the source text, your Georgian explanation, and any halachic orientation. The latter is study guidance, not a personal practical psak.',
              'The Hebrew summary is an AI-generated summary, never a primary-source quotation.',
              'If the question requires comparing Sephardic and Ashkenazi positions but the supplied records do not support both, disclose that limitation.',
            ].join(' '),
            ANSWER_SHAPE,
            {
              question,
              scope,
              retrievedSources: retrieval.sources.map((source) => ({
                sourceId: source.sourceId,
                canonicalRef: source.canonicalRef,
                heRef: source.heRef,
                corpus: source.corpus,
                tradition: source.tradition,
                rulingKind: source.rulingKind,
                heText: source.heText?.slice(0, 1600) || '',
                enText: source.enText?.slice(0, 1600) || '',
                kaText: source.kaText?.slice(0, 1600) || '',
              })),
            },
            ctx,
          );

          return Response.json({
            answerKa:
              typeof answer.answerKa === 'string' && answer.answerKa.trim()
                ? answer.answerKa.trim()
                : 'AI-მ პასუხი ვერ დააბრუნა. წყაროების ტექსტები ცალკე გადაამოწმეთ.',
            summaryHe: typeof answer.summaryHe === 'string' ? answer.summaryHe.trim() : '',
            keyPointsKa: normalizeStringList(answer.keyPointsKa),
            halachaTakeawayKa:
              typeof answer.halachaTakeawayKa === 'string'
                ? answer.halachaTakeawayKa.trim()
                : 'მოძიებული წყაროები პრაქტიკული ფსაკის გასაცემად საკმარისი არ არის.',
            sources,
            retrieval: {
              pgvectorCount: retrieval.pgvectorCount,
              sefariaCount: retrieval.sefariaCount,
              totalRetrieved: sources.length,
            },
          });
        } catch (error) {
          return errorResponse(error, user ? 'byok' : 'system');
        }
      },
    },
  },
});
