import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  AVATAR_MODE_STORAGE_KEY,
  readStoredAvatarMode,
  writeStoredAvatarMode,
} from '../features/chavruta/avatarTypes';
import { useAvatarSync } from '../features/chavruta/useAvatarSync';
import { ChavrutaPanel } from '../features/chavruta/ChavrutaPanel';

describe('Chavruta avatarMode (2D/3D) & shared driver', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to 2d and persists avatarMode strictly in sessionStorage', () => {
    expect(readStoredAvatarMode()).toBe('2d');
    writeStoredAvatarMode('3d');
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe('3d');
    expect(window.localStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBeNull();
    expect(readStoredAvatarMode()).toBe('3d');

    window.sessionStorage.setItem(AVATAR_MODE_STORAGE_KEY, 'invalid-mode');
    expect(readStoredAvatarMode()).toBe('2d');
  });

  it('shares a single continuous driver across subscribers and isolates listener errors', () => {
    let audioListener: ((lvl: number) => void) | null = null;
    let bargeInListener: (() => void) | null = null;
    const subscribeAudioLevel = (cb: (lvl: number) => void) => {
      audioListener = cb;
      cb(0);
      return () => {
        audioListener = null;
      };
    };
    const subscribeBargeIn = (cb: () => void) => {
      bargeInListener = cb;
      return () => {
        bargeInListener = null;
      };
    };

    const { result } = renderHook(() =>
      useAvatarSync({
        state: 'speaking',
        isLive: true,
        active: true,
        subscribeAudioLevel,
        subscribeBargeIn,
      })
    );

    const initialFrameIdentity = result.current.frameRef.current;
    const seenExpressions: string[] = [];
    const unsubBad = result.current.subscribe(() => {
      throw new Error('broken renderer');
    });
    const unsubGood = result.current.subscribe((snap) => {
      seenExpressions.push(snap.expression);
    });

    expect(seenExpressions.length).toBeGreaterThanOrEqual(1);
    act(() => {
      audioListener?.(0.8);
      bargeInListener?.();
    });
    expect(result.current.frameRef.current).toBe(initialFrameIdentity);
    expect(result.current.frameRef.current.expression).toBe('listening');
    expect(result.current.frameRef.current.audioLevel).toBe(0);
    expect(result.current.getAudioLevel()).toBe(0);

    unsubBad();
    unsubGood();
  });

  it('renders 2D/3D settings toggle and falls back cleanly to 2D with notice when WebGL is unavailable', async () => {
    render(
      <ChavrutaPanel
        open={true}
        onClose={() => undefined}
        passageContext={{
          folioLabel: 'Berakhot 2a',
          tractateId: 'berakhot',
          dafId: '2a',
          marginalia: [],
        }}
        getPdfCanvas={() => null}
        isWide={false}
        onToggleWide={() => undefined}
        uiLang="en"
      />
    );

    // Open settings drawer
    const settingsBtn = screen.getByTitle(/Voice & offline video settings/i);
    fireEvent.click(settingsBtn);

    const btn2d = screen.getByTestId('chavruta-avatar-mode-2d');
    const btn3d = screen.getByTestId('chavruta-avatar-mode-3d');
    expect(btn2d).toHaveAttribute('aria-pressed', 'true');
    expect(btn3d).toHaveAttribute('aria-pressed', 'false');

    // Switch to 3D — in jsdom without WebGL it must gracefully fall back to 2D with a non-intrusive notice
    fireEvent.click(btn3d);

    await waitFor(() => {
      expect(screen.getByTestId('chavruta-avatar-fallback-notice')).toBeInTheDocument();
    });
    expect(screen.getByTestId('chavruta-avatar-mode-2d')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rabbi-avatar-stage')).toHaveAttribute('data-avatar-mode', '2d');
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe('2d');
  });
});
