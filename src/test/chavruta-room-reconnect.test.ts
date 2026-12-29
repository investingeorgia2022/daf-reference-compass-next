// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  getChavrutaLiveKitReconnectDelay,
  isCurrentChavrutaRoomSocket,
  resolveChavrutaDeviceSelection,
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

describe('Chavruta media device hotplug recovery', () => {
  it('keeps a selected input while it remains available', () => {
    expect(
      resolveChavrutaDeviceSelection(
        [{ deviceId: 'usb-mic' }, { deviceId: 'built-in-mic' }],
        'usb-mic'
      )
    ).toBe('usb-mic');
  });

  it('falls back to the browser default when a selected input disappears', () => {
    expect(
      resolveChavrutaDeviceSelection(
        [{ deviceId: 'default' }, { deviceId: 'built-in-mic' }],
        'usb-mic'
      )
    ).toBe('default');
  });

  it('falls back to the first available input when no default is exposed', () => {
    expect(
      resolveChavrutaDeviceSelection([{ deviceId: 'built-in-camera' }], 'usb-camera')
    ).toBe('built-in-camera');
  });

  it('does not force a selection when the user uses the browser default', () => {
    expect(resolveChavrutaDeviceSelection([{ deviceId: 'default' }], '')).toBe('');
  });

  it('clears a selection when no inputs remain', () => {
    expect(resolveChavrutaDeviceSelection([], 'disconnected-device')).toBe('');
  });
});
