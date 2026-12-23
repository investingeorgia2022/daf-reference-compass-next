import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub } from '@/server/chavrutaRoomHub';
import {
  ensureChavrutaRuntimeEnv,
  tryProxyRoomApiToRelay,
} from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import { notifyRoomDurableObject } from '@/server/chavrutaRoomDO';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export const Route = createFileRoute('/api/talmud/rooms-join')({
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
        const proxied = await tryProxyRoomApiToRelay(request, '/api/talmud/rooms-join', requestEnv);
        if (proxied) return proxied;

        let body: {
          roomIdOrCode?: unknown;
          displayName?: unknown;
          reclaimToken?: unknown;
          resumeParticipantId?: unknown;
          resumeToken?: unknown;
        };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid JSON request body.' },
            400
          );
        }

        const roomIdOrCode = typeof body?.roomIdOrCode === 'string' ? body.roomIdOrCode : '';
        const displayName = typeof body?.displayName === 'string' ? body.displayName : '';
        const reclaimToken =
          typeof body?.reclaimToken === 'string' && body.reclaimToken.trim().length > 0
            ? body.reclaimToken.trim()
            : undefined;
        const resumeParticipantId =
          typeof body?.resumeParticipantId === 'string' &&
          body.resumeParticipantId.trim().length > 0
            ? body.resumeParticipantId.trim()
            : undefined;
        const resumeToken =
          typeof body?.resumeToken === 'string' && body.resumeToken.trim().length > 0
            ? body.resumeToken.trim()
            : undefined;
        if (!roomIdOrCode.trim()) {
          return json(
            { ok: false, code: 'invalid_request', message: 'Room ID or invite code is required.' },
            400
          );
        }
        if (!displayName.trim()) {
          return json(
            { ok: false, code: 'invalid_request', message: 'Display name is required.' },
            400
          );
        }

        const hub = getChavrutaRoomHub();
        const res = await hub.joinRoom({
          roomIdOrCode,
          displayName,
          ...(reclaimToken ? { reclaimToken } : {}),
          ...(resumeParticipantId && resumeToken
            ? { resumeParticipantId, resumeToken }
            : {}),
          env: requestEnv,
        });
        if (!res.ok) {
          return json({ ok: false, code: res.code, message: res.message }, res.status);
        }
        await notifyRoomDurableObject(requestEnv, res.data.room.id, {
          type: 'participant_reconcile',
          participantId: res.data.participantId,
          role: res.data.role,
        });
        return json(res.data, 200);
      },
    },
  },
});
