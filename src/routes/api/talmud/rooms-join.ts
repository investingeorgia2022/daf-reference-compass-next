import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub } from '@/server/chavrutaRoomHub';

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
        let body: { roomIdOrCode?: unknown; displayName?: unknown };
        try {
          body = (await request.json()) as { roomIdOrCode?: unknown; displayName?: unknown };
        } catch {
          return json({ ok: false, message: 'Invalid JSON request body.' }, 400);
        }

        const roomIdOrCode = typeof body?.roomIdOrCode === 'string' ? body.roomIdOrCode : '';
        const displayName = typeof body?.displayName === 'string' ? body.displayName : '';
        if (!roomIdOrCode.trim()) {
          return json({ ok: false, message: 'Room ID or invite code is required.' }, 400);
        }
        if (!displayName.trim()) {
          return json({ ok: false, message: 'Display name is required.' }, 400);
        }

        const hub = getChavrutaRoomHub();
        const res = await hub.joinRoom({ roomIdOrCode, displayName });
        if (!res.ok) {
          return json({ ok: false, message: res.message }, res.status);
        }
        return json(res.data, 200);
      },
    },
  },
});
