import { createHash, timingSafeEqual } from 'node:crypto';
import { createFileRoute } from '@tanstack/react-router';
import { getChavrutaRoomHub } from '@/server/chavrutaRoomHub';
import {
  ensureChavrutaRuntimeEnv,
  readChavrutaEnv,
} from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import { notifyRoomDurableObject } from '@/server/chavrutaRoomDO';

const DELETE_ALL_CONFIRM_PHRASE = 'DELETE_ALL_ROOMS';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function verifyAdminKey(configuredKey: string, providedKey: string): boolean {
  if (!configuredKey || !providedKey) return false;
  const expected = sha256Buffer(configuredKey);
  const actual = sha256Buffer(providedKey);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function extractAdminKeyFromRequest(request: Request): string {
  const auth = request.headers.get('authorization') ?? '';
  const bearerMatch = auth.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch?.[1]?.trim()) {
    return bearerMatch[1].trim();
  }
  const headerKey = request.headers.get('x-chavruta-admin-key') ?? '';
  return headerKey.trim();
}

export const Route = createFileRoute('/api/talmud/rooms-admin')({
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

        // Fail closed when CHAVRUTA_ADMIN_KEY is not configured on the server.
        const configuredKey = readChavrutaEnv('CHAVRUTA_ADMIN_KEY', requestEnv);
        if (!configuredKey) {
          return json(
            {
              ok: false,
              code: 'admin_not_configured',
              message: 'CHAVRUTA_ADMIN_KEY is not configured on the server.',
            },
            503
          );
        }

        const providedKey = extractAdminKeyFromRequest(request);
        if (!verifyAdminKey(configuredKey, providedKey)) {
          return json(
            {
              ok: false,
              code: 'unauthorized',
              message: 'Invalid administrator key.',
            },
            401
          );
        }

        let body: { action?: unknown; confirm?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return json(
            { ok: false, code: 'invalid_request', message: 'Invalid JSON request body.' },
            400
          );
        }

        const action = typeof body?.action === 'string' ? body.action.trim() : '';
        const hub = getChavrutaRoomHub();

        if (action === 'summary') {
          const res = await hub.getAllRoomsSummary(requestEnv);
          if (!res.ok) {
            return json({ ok: false, code: res.code, message: res.message }, res.status);
          }
          return json({ ok: true, summary: res.summary }, 200);
        }

        if (action === 'delete_all') {
          if (body?.confirm !== DELETE_ALL_CONFIRM_PHRASE) {
            return json(
              {
                ok: false,
                code: 'invalid_request',
                message: `Confirmation must equal ${DELETE_ALL_CONFIRM_PHRASE}.`,
              },
              400
            );
          }

          // Collect existing room IDs before wiping so every active DO gets notified.
          const summaryBefore = await hub.getAllRoomsSummary(requestEnv);
          const preIds = summaryBefore.ok ? summaryBefore.roomIds : [];

          const res = await hub.deleteAllRoomsByAdmin(requestEnv);
          if (!res.ok) {
            return json({ ok: false, code: res.code, message: res.message }, res.status);
          }

          const allIdsToNotify = Array.from(new Set([...preIds, ...res.roomIds]));
          if (allIdsToNotify.length > 0) {
            await Promise.allSettled(
              allIdsToNotify.map((roomId) =>
                notifyRoomDurableObject(requestEnv, roomId, {
                  type: 'room_deleted',
                  reason: 'Room deleted by administrator.',
                })
              )
            );
          }

          console.info(
            `[chavruta-room-admin] ${JSON.stringify({
              event: 'chavruta_admin_delete_all',
              deletedCount: res.deletedCount,
              notifiedDos: allIdsToNotify.length,
              timestamp: Date.now(),
            })}`
          );

          return json(
            {
              ok: true,
              deletedCount: res.deletedCount,
            },
            200
          );
        }

        return json(
          {
            ok: false,
            code: 'invalid_request',
            message: 'Supported actions: summary, delete_all.',
          },
          400
        );
      },
    },
  },
});
