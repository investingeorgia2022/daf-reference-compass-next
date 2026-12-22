import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub } from '@/server/chavrutaRoomHub';
import {
  ensureChavrutaRuntimeEnv,
  tryProxyRoomApiToRelay,
} from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function readBearerToken(request: Request): string {
  const auth = request.headers.get('authorization') ?? '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? '';
}

export const Route = createFileRoute('/api/chavruta/rabbi-livekit-token')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return json(
            { ok: false, code: 'unauthorized', message: 'Request origin is not allowed.' },
            403
          );
        }

        const proxied = await tryProxyRoomApiToRelay(
          request,
          '/api/chavruta/rabbi-livekit-token',
          requestEnv
        );
        if (proxied) return proxied;

        let body: { roomId?: unknown; participantId?: unknown; participantToken?: unknown };
        try {
          body = (await request.json()) as {
            roomId?: unknown;
            participantId?: unknown;
            participantToken?: unknown;
          };
        } catch {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid JSON request body.' },
            400
          );
        }

        const roomId = typeof body?.roomId === 'string' ? body.roomId : '';
        const participantId = typeof body?.participantId === 'string' ? body.participantId : '';
        const bodyToken = typeof body?.participantToken === 'string' ? body.participantToken : '';
        const participantToken = readBearerToken(request) || bodyToken;

        const res = await getChavrutaRoomHub().mintRabbiLiveKitPublisherToken({
          roomId,
          participantId,
          participantToken,
          env: requestEnv,
        });
        if (!res.ok) {
          return json({ ok: false, code: res.code, message: res.message }, res.status);
        }
        return json(res.data, 200);
      },
    },
  },
});
