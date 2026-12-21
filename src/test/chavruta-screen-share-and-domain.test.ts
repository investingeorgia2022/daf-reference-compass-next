import { afterEach, describe, expect, it } from 'vitest';
import { isAllowedWsOrigin } from '../server/chavrutaLiveBridge';
import { isAllowedRequestOrigin } from '../server/geminiRouter';
import { createChavrutaRoomHub, type RoomSocketAdapter } from '../server/chavrutaRoomHub';
import { InMemoryRoomStore } from '../server/chavrutaRoomStore';
import { canParticipantShareScreen, type RoomServerEvent } from '../features/chavruta/roomTypes';
import { buildChavrutaRoomWsUrl } from '../features/chavruta/useChavrutaRoom';

function createMockSocket() {
  const sent: RoomServerEvent[] = [];
  let messageHandler: ((raw: string) => void) | null = null;
  let closeHandler: (() => void) | null = null;
  const socket: RoomSocketAdapter = {
    send(data) {
      sent.push(JSON.parse(data) as RoomServerEvent);
    },
    close() {
      closeHandler?.();
    },
    onMessage(handler) {
      messageHandler = handler;
    },
    onClose(handler) {
      closeHandler = handler;
    },
  };
  return {
    socket,
    sent,
    emit(event: Record<string, unknown>) {
      messageHandler?.(JSON.stringify(event));
    },
    disconnect() {
      closeHandler?.();
    },
  };
}

describe('custom domain origin validation & room WS relay', () => {
  const origAllowed = process.env['ALLOWED_ORIGINS'];
  const origChavrutaAllowed = process.env['CHAVRUTA_ALLOWED_ORIGINS'];

  afterEach(() => {
    if (origAllowed === undefined) delete process.env['ALLOWED_ORIGINS'];
    else process.env['ALLOWED_ORIGINS'] = origAllowed;
    if (origChavrutaAllowed === undefined) delete process.env['CHAVRUTA_ALLOWED_ORIGINS'];
    else process.env['CHAVRUTA_ALLOWED_ORIGINS'] = origChavrutaAllowed;
  });

  it('allows configured custom domains via env without accepting wildcard *', () => {
    process.env['ALLOWED_ORIGINS'] = '*, https://study.example.org';
    expect(isAllowedWsOrigin('https://study.example.org', 'api.internal')).toBe(true);
    expect(isAllowedWsOrigin('https://evil.example.net', 'api.internal')).toBe(false);

    const allowedReq = new Request('https://api.internal/api/talmud/rooms', {
      headers: { origin: 'https://study.example.org', host: 'api.internal' },
    });
    const blockedReq = new Request('https://api.internal/api/talmud/rooms', {
      headers: { origin: 'https://evil.example.net', host: 'api.internal' },
    });
    expect(isAllowedRequestOrigin(allowedReq)).toBe(true);
    expect(isAllowedRequestOrigin(blockedReq)).toBe(false);
  });

  it('normalizes default :443 port across reverse-proxy host headers', () => {
    expect(
      isAllowedWsOrigin('https://my-daf.example.com:443', 'internal:3000', 'my-daf.example.com')
    ).toBe(true);
  });

  it('builds room WS URL using relay override or same-host fallback', () => {
    const relayUrl = buildChavrutaRoomWsUrl(
      { roomId: 'rm_1', participantId: 'pt_1', participantToken: 'tok_1' },
      { relayUrl: 'wss://relay.example.org/api/chavruta/room-ws' }
    );
    expect(relayUrl).toBe(
      'wss://relay.example.org/api/chavruta/room-ws?roomId=rm_1&participantId=pt_1&token=tok_1'
    );

    const sameHostUrl = buildChavrutaRoomWsUrl(
      { roomId: 'rm_2', participantId: 'pt_2', participantToken: 'tok_2' },
      { relayUrl: '', protocol: 'https:', host: 'custom-daf.example.org' }
    );
    expect(sameHostUrl).toBe(
      'wss://custom-daf.example.org/api/chavruta/room-ws?roomId=rm_2&participantId=pt_2&token=tok_2'
    );
  });
});

describe('screen share permissions & signaling in ChavrutaRoomHub', () => {
  it('evaluates canParticipantShareScreen accurately', () => {
    expect(
      canParticipantShareScreen({ role: 'host' }, { allowParticipantScreenShare: false })
    ).toBe(true);
    expect(
      canParticipantShareScreen({ role: 'cohost' }, { allowParticipantScreenShare: false })
    ).toBe(true);
    expect(
      canParticipantShareScreen({ role: 'participant' }, { allowParticipantScreenShare: true })
    ).toBe(true);
    expect(
      canParticipantShareScreen({ role: 'participant' }, { allowParticipantScreenShare: false })
    ).toBe(false);
  });

  it('supports WebRTC signaling relay and enforces host restriction live', async () => {
    const hub = createChavrutaRoomHub({ store: new InMemoryRoomStore() });
    const created = await hub.createRoom({
      title: 'Screen Share Room',
      displayName: 'Host User',
      visibility: 'private',
      lang: 'ka',
      studyLevel: 'intermediate',
      initialDaf: { tractateId: 'berakhot', dafId: '2a', folioLabel: 'Berakhot 2a' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = await hub.joinRoom({
      roomIdOrCode: created.data.inviteCode,
      displayName: 'Guest User',
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const hostSock = createMockSocket();
    const guestSock = createMockSocket();

    await hub.attachSocketAsync(hostSock.socket, {
      roomId: created.data.room.id,
      participantId: created.data.participantId,
      token: created.data.participantToken,
    });
    await hub.attachSocketAsync(guestSock.socket, {
      roomId: joined.data.room.id,
      participantId: joined.data.participantId,
      token: joined.data.participantToken,
    });

    // Participant starts sharing (allowed by default) and sends WebRTC offer to host
    guestSock.emit({ type: 'screen:start' });
    guestSock.emit({
      type: 'rtc:offer',
      targetId: created.data.participantId,
      sdp: 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n',
      kind: 'screen',
    });

    expect(
      hostSock.sent.some(
        (ev) =>
          ev.type === 'participant:updated' &&
          ev.participant.id === joined.data.participantId &&
          ev.participant.screenSharing === true
      )
    ).toBe(true);
    expect(
      hostSock.sent.some(
        (ev) => ev.type === 'rtc:offer' && ev.fromId === joined.data.participantId
      )
    ).toBe(true);

    // Host restricts screen sharing -> participant gets force:stop_screen
    hostSock.emit({
      type: 'host:set_settings',
      settings: { allowParticipantScreenShare: false },
    });
    expect(guestSock.sent.some((ev) => ev.type === 'force:stop_screen')).toBe(true);

    // Subsequent attempt by participant is blocked
    guestSock.sent.length = 0;
    guestSock.emit({ type: 'screen:start' });
    expect(
      guestSock.sent.some((ev) => ev.type === 'error' && ev.code === 'screen_share_restricted')
    ).toBe(true);

    // Clean up test sockets
    hostSock.disconnect();
    guestSock.disconnect();
  });
});
