import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub, isLiveKitConfigured } from '@/server/chavrutaRoomHub';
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
      GET: async () => {
        const hub = getChavrutaRoomHub();
        const hasWebSocketPair =
          typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === 'function';
        const relayUrl =
          typeof process !== 'undefined'
            ? (process.env['CHAVRUTA_ROOM_WS_RELAY_URL'] ?? '').trim()
            : '';
        const isDev =
          typeof process !== 'undefined' && process.env['NODE_ENV'] !== 'production';
        return json({
          ok: true,
          rooms: hub.listPublicRooms(),
          livekitConfigured: isLiveKitConfigured(),
          roomWsSupported: hasWebSocketPair || Boolean(relayUrl) || isDev,
          roomWsRelayConfigured: Boolean(relayUrl),
        });
      },
      POST: async ({ request }) => {
        let body: Partial<CreateRoomPayload>;
        try {
          body = (await request.json()) as Partial<CreateRoomPayload>;
        } catch {
          return json({ ok: false, message: 'Invalid JSON request body.' }, 400);
        }

        if (!body || typeof body !== 'object') {
          return json({ ok: false, message: 'Invalid request body.' }, 400);
        }

        const hub = getChavrutaRoomHub();
        const apiKeyOverride =
          typeof process !== 'undefined' ? process.env['GEMINI_API_KEY'] || null : null;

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

        const res = await hub.createRoom(payload, apiKeyOverride);
        if (!res.ok) {
          return json({ ok: false, message: res.message }, res.status);
        }
        return json(res.data, 201);
      },
    },
  },
});
