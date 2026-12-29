// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  getChavrutaLiveKitReconnectDelay,
  isCurrentChavrutaRoomSocket,
} from '../features/chavruta/useChavrutaRoom';

describe('Chavruta room WebSocket reconnect race', () => {
  it('accepts events only from the currently active socket', () => {
    const firstSocket = {} as WebSocket;
    const replacementSocket = {} as WebSocket;

    expect(isCurrentChavrutaRoomSocket(firstSocket, firstSocket)).toBe(true);
    expect(isCurrentChavrutaRoomSocket(replacementSocket, firstSocket)).toBe(false);
    expect(isCurrentChavrutaRoomSocket(null, firstSocket)).toBe(false);
    expect(isCurrentChavrutaRoomSocket(replacementSocket, replacementSocket)).toBe(true);
  });
});


describe('Chavruta LiveKit reconnect backoff', () => {
  it('uses bounded exponential delays', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(getChavrutaLiveKitReconnectDelay)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000,
    ]);
  });

  it('normalizes invalid and negative attempt counters safely', () => {
    expect(getChavrutaLiveKitReconnectDelay(-10)).toBe(1_000);
    expect(getChavrutaLiveKitReconnectDelay(Number.NaN)).toBe(1_000);
    expect(getChavrutaLiveKitReconnectDelay(Number.POSITIVE_INFINITY)).toBe(1_000);
  });
});
