// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isCurrentChavrutaRoomSocket } from '../features/chavruta/useChavrutaRoom';

describe('Chavruta room WebSocket reconnect race', () => {
  it('handles close events only for the currently active socket', () => {
    const firstSocket = {} as WebSocket;
    const replacementSocket = {} as WebSocket;

    expect(isCurrentChavrutaRoomSocket(firstSocket, firstSocket)).toBe(true);
    expect(isCurrentChavrutaRoomSocket(replacementSocket, firstSocket)).toBe(false);
    expect(isCurrentChavrutaRoomSocket(null, firstSocket)).toBe(false);
  });
});
