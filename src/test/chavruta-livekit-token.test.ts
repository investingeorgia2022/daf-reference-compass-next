// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createChavrutaRoomHub, normalizeLiveKitUrl } from '../server/chavrutaRoomHub';
import { InMemoryRoomStore } from '../server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '../server/geminiRouter';
import { requestLiveKitToken } from '../features/chavruta/useChavrutaRoom';

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.');
  expect(parts).toHaveLength(3);
  const payload = parts[1]!;
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
}

const TEST_LIVEKIT_ENV = {
  LIVEKIT_URL: 'wss://livekit.example.org',
  LIVEKIT_API_KEY: 'APItestkey12345',
  LIVEKIT_API_SECRET: 'super_secret_livekit_signing_key_that_must_never_leak_987654321',
};

describe('Server-side LiveKit token minting', () => {
  it('validates room, expiry, and participant token before checking LiveKit config', async () => {
    let fakeNow = 1_700_000_000_000;
    const store = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({
      store,
      roomTtlMs: 60_000,
      emptyRoomTtlMs: 60_000,
      now: () => fakeNow,
    });

    const created = await hub.createRoom(
      {
        title: 'LiveKit Room',
        displayName: 'Host',
        visibility: 'private',
        lang: 'ka',
        studyLevel: 'intermediate',
        initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
      },
      null,
      {}
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    // createRoom must not pre-mint a token
    expect(created.data.media.token).toBeUndefined();

    // Unknown room -> 404
    const missing = await hub.mintLiveKitTokenForParticipant({
      roomId: 'rm_nonexistent',
      participantId: 'pt_1',
      participantToken: 'tok',
      env: TEST_LIVEKIT_ENV,
    });
    expect(missing).toMatchObject({ ok: false, status: 404, code: 'room_not_found' });

    // Wrong participant token -> 401
    const badAuth = await hub.mintLiveKitTokenForParticipant({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: 'wrong-token',
      env: TEST_LIVEKIT_ENV,
    });
    expect(badAuth).toMatchObject({ ok: false, status: 401, code: 'unauthorized' });

    // Valid auth with missing LiveKit env -> 503 livekit_not_configured
    const unconfigured = await hub.mintLiveKitTokenForParticipant({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: created.data.participantToken,
      env: {},
    });
    expect(unconfigured).toMatchObject({ ok: false, status: 503, code: 'livekit_not_configured' });

    // Expired room -> 410
    fakeNow += 61_000;
    const expired = await hub.mintLiveKitTokenForParticipant({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: created.data.participantToken,
      env: TEST_LIVEKIT_ENV,
    });
    expect(expired).toMatchObject({ ok: false, status: 410, code: 'room_expired' });
  });

  it('mints short-lived role-scoped JWTs without exposing LiveKit API secrets', async () => {
    const store = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({ store });

    const created = await hub.createRoom(
      {
        title: 'Grant Scope Room',
        displayName: 'Host',
        visibility: 'private',
        lang: 'ka',
        studyLevel: 'intermediate',
        allowSelfUnmute: false,
        allowParticipantScreenShare: false,
        initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
      },
      null,
      TEST_LIVEKIT_ENV
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.media.configured).toBe(true);
    expect(created.data.media.token).toBeUndefined();

    const joined = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Guest',
      env: TEST_LIVEKIT_ENV,
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const hostRes = await hub.mintLiveKitTokenForParticipant({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: created.data.participantToken,
      env: TEST_LIVEKIT_ENV,
    });
    expect(hostRes.ok).toBe(true);
    if (!hostRes.ok) return;

    expect(hostRes.data.url).toBe('wss://livekit.example.org');
    expect(hostRes.data.token).not.toContain(TEST_LIVEKIT_ENV.LIVEKIT_API_SECRET);
    const hostClaims = decodeJwtPayload(hostRes.data.token);
    const hostVideo = hostClaims['video'] as Record<string, unknown>;
    expect(hostVideo['roomJoin']).toBe(true);
    expect(hostVideo['room']).toBe(`chavruta-${created.data.room.id}`);
    expect(hostVideo['canSubscribe']).toBe(true);
    expect(hostVideo['canPublish']).toBe(true);
    expect(hostVideo['roomAdmin']).toBe(true);
    expect(Number(hostClaims['exp']) - Number(hostClaims['nbf'] ?? hostClaims['iat'])).toBe(3600);

    // Participant in a locked mic + locked screen room gets canSubscribe=true, canPublish=false, roomAdmin=false
    const guestRes = await hub.mintLiveKitTokenForParticipant({
      roomId: joined.data.room.id,
      participantId: joined.data.participantId,
      participantToken: joined.data.participantToken,
      env: TEST_LIVEKIT_ENV,
    });
    expect(guestRes.ok).toBe(true);
    if (!guestRes.ok) return;

    const guestClaims = decodeJwtPayload(guestRes.data.token);
    const guestVideo = guestClaims['video'] as Record<string, unknown>;
    expect(guestVideo['roomJoin']).toBe(true);
    expect(guestVideo['canSubscribe']).toBe(true);
    expect(guestVideo['canPublish']).toBe(false);
    expect(guestVideo['roomAdmin']).toBe(false);
  });

  it('normalizes quoted/trailing-slash LIVEKIT_URL and gives host and guest mutual publish/subscribe in the same room', async () => {
    expect(normalizeLiveKitUrl(' "wss://lk.example.org/" ')).toBe('wss://lk.example.org');
    expect(normalizeLiveKitUrl("'wss://lk.example.org///'")).toBe('wss://lk.example.org');

    const quotedEnv = {
      LIVEKIT_URL: '"wss://daf-lk.example.org/"',
      LIVEKIT_API_KEY: 'APItestkey12345',
      LIVEKIT_API_SECRET: 'super_secret_livekit_signing_key_that_must_never_leak_987654321',
    };

    const store = new InMemoryRoomStore();
    const hub = createChavrutaRoomHub({ store });
    const created = await hub.createRoom(
      {
        title: 'Mutual Video Room',
        displayName: 'Host',
        visibility: 'private',
        lang: 'ka',
        studyLevel: 'intermediate',
        initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
      },
      null,
      quotedEnv
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Invitee',
      env: quotedEnv,
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const hostTok = await hub.mintLiveKitTokenForParticipant({
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      participantToken: created.data.participantToken,
      env: quotedEnv,
    });
    const guestTok = await hub.mintLiveKitTokenForParticipant({
      roomId: joined.data.room.id,
      participantId: joined.data.participantId,
      participantToken: joined.data.participantToken,
      env: quotedEnv,
    });
    expect(hostTok.ok && guestTok.ok).toBe(true);
    if (!hostTok.ok || !guestTok.ok) return;

    expect(hostTok.data.url).toBe('wss://daf-lk.example.org');
    expect(guestTok.data.url).toBe('wss://daf-lk.example.org');
    expect(hostTok.data.room).toBe(guestTok.data.room);

    const hVideo = decodeJwtPayload(hostTok.data.token)['video'] as Record<string, unknown>;
    const gVideo = decodeJwtPayload(guestTok.data.token)['video'] as Record<string, unknown>;
    expect(hVideo['room']).toBe(gVideo['room']);
    expect(hVideo['canPublish']).toBe(true);
    expect(hVideo['canSubscribe']).toBe(true);
    expect(gVideo['canPublish']).toBe(true);
    expect(gVideo['canSubscribe']).toBe(true);

    const workerOriginReq = new Request('https://other-host.example/api/chavruta/livekit-token', {
      method: 'POST',
      headers: { origin: 'https://preview.linguavision.net', host: 'other-host.example' },
    });
    expect(isAllowedRequestOrigin(workerOriginReq, {})).toBe(false);
    expect(
      isAllowedRequestOrigin(workerOriginReq, {
        CHAVRUTA_ALLOWED_ORIGINS: 'https://preview.linguavision.net',
      })
    ).toBe(true);
  });
});

describe('Client requestLiveKitToken helper', () => {
  it('handles 200 tokens, quiet 503 livekit_not_configured, and calm network failure notices', async () => {
    const okFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer tok_abc');
      return new Response(
        JSON.stringify({ ok: true, url: 'wss://lk.example.org', token: 'jwt_123' }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });
    expect(
      await requestLiveKitToken(
        { roomId: 'rm_1', participantId: 'pt_1', participantToken: 'tok_abc' },
        okFetch as unknown as typeof fetch
      )
    ).toEqual({ ok: true, url: 'wss://lk.example.org', token: 'jwt_123' });

    const missingFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false, code: 'livekit_not_configured' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        })
    );
    expect(
      await requestLiveKitToken(
        { roomId: 'rm_1', participantId: 'pt_1', participantToken: 'tok_abc' },
        missingFetch as unknown as typeof fetch
      )
    ).toEqual({ ok: false, unconfigured: true });

    const failingFetch = vi.fn(async () => {
      throw new Error('network down');
    });
    const failed = await requestLiveKitToken(
      { roomId: 'rm_1', participantId: 'pt_1', participantToken: 'tok_abc' },
      failingFetch as unknown as typeof fetch
    );
    expect(failed.ok).toBe(false);
    if (!failed.ok && !failed.unconfigured) {
      expect(failed.message.length).toBeGreaterThan(0);
    }
  });
});
