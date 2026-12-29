import { createFileRoute } from '@tanstack/react-router';
import { normalizeTorahTopicScope } from '@/features/torahAi/torahAiTypes';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { checkTorahRateLimit, getClientIp } from '@/server/torahAiAuth';
import { resolveTorahProvider } from '@/server/torahAiStream';
import { retrieveEngineSourcesWithFallback } from '@/server/torahIntelligenceEngine';

function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(extraHeaders ?? {}),
    },
  });
}

export async function handleTorahSourcesGet(request: Request): Promise<Response> {
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim().slice(0, 240);
  const scope = normalizeTorahTopicScope(url.searchParams.get('scope'));
  const rawLimit = Number(url.searchParams.get('limit') || '10');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 10) : 10;

  if (!query) {
    return json({ error: 'missing_query', message: 'Provide a non-empty q parameter.' }, 400);
  }

  const rateLimit = checkTorahRateLimit(`torah:src:${getClientIp(request)}`, 40, 60_000);
  if (!rateLimit.allowed) {
    return json(
      { error: 'rate_limited', message: 'Too many source lookup requests.' },
      429,
      { 'Retry-After': String(rateLimit.retryAfterSec) },
    );
  }

  const provider = resolveTorahProvider(request, 'auto', runtimeEnv);
  const result = await retrieveEngineSourcesWithFallback({
    query,
    scope,
    lang: 'ka',
    maxSources: limit,
    provider,
    geminiApiKey: provider.provider === 'gemini' ? provider.apiKey : undefined,
    runtimeEnv,
  });

  return json({
    ok: true,
    query,
    scope,
    pgvectorCount: result.pgvectorCount,
    sefariaCount: result.sefariaCount,
    usedFallback: result.usedFallback,
    sources: result.sources,
  });
}

export const Route = createFileRoute('/api/torah/sources')({
  server: {
    handlers: {
      GET: ({ request }) => handleTorahSourcesGet(request),
    },
  },
});
