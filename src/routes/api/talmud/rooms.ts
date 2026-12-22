import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub, isLiveKitConfigured } from '@/server/chavrutaRoomHub';
import {
  RoomStoreError,
  ensureChavrutaRuntimeEnv,
  readChavrutaEnv,
  tryProxyRoomApiToRelay,
} from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import type { CreateRoomPayload } from '@/features/chavruta/roomTypes';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export const Route = createFileRoute('/api/talmud/rooms')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        const proxied = await tryProxyRoomApiToRelay(request, '/api/talmud/rooms', requestEnv);
        if (proxied) return proxied;

        const hub = getChavrutaRoomHub();
        const hasWebSocketPair =
          typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === 'function';
        const relayUrl = readChavrutaEnv('CHAVRUTA_ROOM_WS_RELAY_URL', requestEnv);
        const isDev =
          typeof process !== 'undefined' && process.env['NODE_ENV'] !== 'production';

        try {
          const rooms = await hub.listPublicRoomsAsync(requestEnv);
          return json({
            ok: true,
            rooms,
            livekitConfigured: isLiveKitConfigured(requestEnv),
            roomWsSupported: hasWebSocketPair || Boolean(relayUrl) || isDev,
            roomWsRelayConfigured: Boolean(relayUrl),
          });
        } catch (err) {
          console.error('[Chavruta rooms] Failed to load public rooms:', err);
          if (err instanceof RoomStoreError) {
            return json(
              {
                ok: false,
                code: err.code,
                message: err.message,
                rooms: [],
                livekitConfigured: isLiveKitConfigured(requestEnv),
                roomWsSupported: hasWebSocketPair || Boolean(relayUrl) || isDev,
                roomWsRelayConfigured: Boolean(relayUrl),
              },
              err.status
            );
          }
          return json(
            {
              ok: false,
              code: 'room_store_unavailable',
              message: 'Could not load rooms from persistent storage.',
            },
            503
          );
        }
      },
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        const proxied = await tryProxyRoomApiToRelay(request, '/api/talmud/rooms', requestEnv);
        if (proxied) return proxied;

        let body: Partial<CreateRoomPayload>;
        try {
          body = (await request.json()) as Partial<CreateRoomPayload>;
        } catch {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid JSON request body.' },
            400
          );
        }

        if (!body || typeof body !== 'object') {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid request body.' },
            400
          );
        }

        const hub = getChavrutaRoomHub();
        const apiKeyOverride = readChavrutaEnv('GEMINI_API_KEY', requestEnv) || null;

        const payload: CreateRoomPayload = {
          title: typeof body.title === 'string' ? body.title : '',
          displayName: typeof body.displayName === 'string' ? body.displayName : '',
          visibility: body.visibility === 'private' ? 'private' : 'public',
          lang: (typeof body.lang === 'string' ? body.lang : 'ka') as CreateRoomPayload['lang'],
          studyLevel: (typeof body.studyLevel === 'string'
            ? body.studyLevel
            : 'intermediate') as CreateRoomPayload['studyLevel'],
          allowSelfUnmute: body.allowSelfUnmute !== false,
          allowParticipantAskRabbi: body.allowParticipantAskRabbi !== false,
          allowParticipantScreenShare: body.allowParticipantScreenShare !== false,
          initialDaf: {
            tractateId:
              typeof body.initialDaf?.tractateId === 'string'
                ? body.initialDaf.tractateId
                : 'berakhot',
            dafId: typeof body.initialDaf?.dafId === 'string' ? body.initialDaf.dafId : '2a',
            folioLabel:
              typeof body.initialDaf?.folioLabel === 'string'
                ? body.initialDaf.folioLabel
                : 'Berakhot 2a',
          },
        };

        const res = await hub.createRoom(payload, apiKeyOverride, requestEnv);
        if (!res.ok) {
          return json({ ok: false, code: res.code, message: res.message }, res.status);
        }
        return json(res.data, 201);
      },
      DELETE: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return json(
            { ok: false, code: 'unauthorized', message: 'Request origin is not allowed.' },
            403
          );
        }
        const proxied = await tryProxyRoomApiToRelay(request, '/api/talmud/rooms', requestEnv);
        if (proxied) return proxied;

        const url = new URL(request.url);
        let body: { roomId?: unknown; participantId?: unknown; participantToken?: unknown } = {};
        try {
          const text = await request.text();
          if (text.trim()) {
            body = JSON.parse(text) as {
              roomId?: unknown;
              participantId?: unknown;
              participantToken?: unknown;
            };
          }
        } catch {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid JSON request body.' },
            400
          );
        }

        const auth = request.headers.get('authorization') ?? '';
        const bearerMatch = auth.match(/^Bearer\s+(.+)$/i);
        const roomId =
          typeof body.roomId === 'string' && body.roomId.trim()
            ? body.roomId.trim()
            : (url.searchParams.get('roomId') ?? '').trim();
        const participantId =
          typeof body.participantId === 'string' && body.participantId.trim()
            ? body.participantId.trim()
            : (url.searchParams.get('participantId') ?? '').trim();
        const participantToken =
          bearerMatch?.[1]?.trim() ||
          (typeof body.participantToken === 'string' ? body.participantToken.trim() : '');

        const res = await getChavrutaRoomHub().deleteRoomByHost({
          roomId,
          participantId,
          participantToken,
          env: requestEnv,
        });
        if (!res.ok) {
          return json({ ok: false, code: res.code, message: res.message }, res.status);
        }
        return json({ ok: true, deleted: true }, 200);
      },
    },
  },
});
