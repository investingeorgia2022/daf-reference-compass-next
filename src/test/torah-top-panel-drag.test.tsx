import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { TorahAiWorkspace } from '../features/torahAi/TorahAiWorkspace';
import {
  SMOOTH_SHEET_DRAG_TRANSITION,
  SMOOTH_SHEET_SETTLE_TRANSITION,
} from '../talmud/components/useResizableSheet';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(async () => ({ error: null })),
      signInWithPassword: vi.fn(async () => ({ error: null })),
      signUp: vi.fn(async () => ({ error: null })),
      signInWithOtp: vi.fn(async () => ({ error: null })),
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function dispatchPointer(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientY: number,
  pointerId = 1,
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientY,
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'pointerType', { value: 'touch' });
  fireEvent(target, event);
}

describe('Torah AI unified top panel continuous drag and smooth motion', () => {
  it('supports free-height stopping at ~67%, ~50%, and 0% without snapping back to open/closed', () => {
    const { getByTestId } = render(<TorahAiWorkspace initialLang="ka" />);
    const panel = getByTestId('torah-top-collapsible-panel');
    const handle = getByTestId('torah-top-panel-drag-handle');

    expect(panel).toHaveAttribute('data-top-panel-ratio', '100');
    expect(panel.style.transition).toBe(SMOOTH_SHEET_SETTLE_TRANSITION);

    // Base height in jsdom fallback is 220px. Dragging up by 73px (~33%) leaves ~67%.
    dispatchPointer(handle, 'pointerdown', 220, 1);
    expect(panel.style.transition).toBe(SMOOTH_SHEET_DRAG_TRANSITION);
    dispatchPointer(handle, 'pointermove', 147, 1);
    dispatchPointer(handle, 'pointerup', 147, 1);

    const afterThird = Number(panel.getAttribute('data-top-panel-ratio'));
    expect(afterThird).toBeGreaterThanOrEqual(64);
    expect(afterThird).toBeLessThanOrEqual(70);
    expect(panel.style.transition).toBe(SMOOTH_SHEET_SETTLE_TRANSITION);

    // Drag up further to ~50% (delta = -37px -> -16.8% from ~67%)
    dispatchPointer(handle, 'pointerdown', 200, 2);
    dispatchPointer(handle, 'pointermove', 163, 2);
    dispatchPointer(handle, 'pointerup', 163, 2);

    const afterHalf = Number(panel.getAttribute('data-top-panel-ratio'));
    expect(afterHalf).toBeGreaterThanOrEqual(47);
    expect(afterHalf).toBeLessThanOrEqual(53);

    // Drag all the way up -> completely collapsed (0%), handle remains visible
    dispatchPointer(handle, 'pointerdown', 200, 3);
    dispatchPointer(handle, 'pointermove', 20, 3);
    dispatchPointer(handle, 'pointerup', 20, 3);

    expect(panel).toHaveAttribute('data-top-panel-ratio', '0');
    expect(panel.style.height).toBe('0px');
    expect(handle).toBeInTheDocument();

    // Tapping without dragging reopens to 100%
    dispatchPointer(handle, 'pointerdown', 50, 4);
    dispatchPointer(handle, 'pointerup', 50, 4);
    expect(panel).toHaveAttribute('data-top-panel-ratio', '100');
  });

  it('steps height smoothly by 15% with ArrowUp and ArrowDown keys', () => {
    const { getByTestId } = render(<TorahAiWorkspace initialLang="ka" />);
    const panel = getByTestId('torah-top-collapsible-panel');
    const handle = getByTestId('torah-top-panel-drag-handle');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(panel).toHaveAttribute('data-top-panel-ratio', '85');
    expect(handle).toHaveAttribute('aria-valuenow', '85');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(panel).toHaveAttribute('data-top-panel-ratio', '70');

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(panel).toHaveAttribute('data-top-panel-ratio', '85');
  });

  it('uses slow smooth drag and settle transition curves', () => {
    expect(SMOOTH_SHEET_DRAG_TRANSITION).toContain('160ms');
    expect(SMOOTH_SHEET_SETTLE_TRANSITION).toContain('440ms');
  });
});
