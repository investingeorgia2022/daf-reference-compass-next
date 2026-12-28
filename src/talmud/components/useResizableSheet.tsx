import React, { useCallback, useEffect, useRef, useState } from 'react';

export const DEFAULT_SHEET_SNAP_POINTS = [0.3, 0.5, 0.96] as const;
export const DEFAULT_SHEET_CLOSE_THRESHOLD = 0.18;
export const DEFAULT_SHEET_MIN_RATIO = 0.12;
export const DEFAULT_SHEET_MAX_RATIO = 0.96;
export const SMOOTH_SHEET_DRAG_TRANSITION = 'height 160ms cubic-bezier(0.22, 1, 0.36, 1)';
export const SMOOTH_SHEET_SETTLE_TRANSITION = 'height 440ms cubic-bezier(0.22, 1, 0.36, 1)';

export interface SheetSnapOptions {
  snapPoints?: readonly number[];
  defaultRatio?: number;
  closeThreshold?: number;
  minRatio?: number;
  maxRatio?: number;
  /** Optional callback fired when the sheet is pulled/flicked below closeThreshold. */
  onClose?: () => void;
  /** Reset ratio to defaultRatio whenever activeKey changes (e.g. sheet reopened). */
  resetKey?: string | number | boolean | null;
  enabled?: boolean;
}

export function resolveResizableSheetSnap(
  currentRatio: number,
  velocityYPerMs = 0,
  snapPoints: readonly number[] = DEFAULT_SHEET_SNAP_POINTS,
  closeThreshold = DEFAULT_SHEET_CLOSE_THRESHOLD
): number | 'close' {
  const sorted = [...snapPoints].sort((a, b) => a - b);
  const lowest = sorted[0] ?? 0.3;
  const highest = sorted[sorted.length - 1] ?? 0.96;

  // Fast downward flick: close if near bottom snap, otherwise step down one level.
  if (velocityYPerMs > 0.95) {
    if (currentRatio <= lowest + 0.08) return 'close';
    const lower = [...sorted].reverse().find((p) => p < currentRatio - 0.04);
    return lower ?? lowest;
  }
  // Fast upward flick: step up one level.
  if (velocityYPerMs < -0.95) {
    const higher = sorted.find((p) => p > currentRatio + 0.04);
    return higher ?? highest;
  }
  if (currentRatio < closeThreshold) {
    return 'close';
  }
  let closest = lowest;
  let bestDist = Math.abs(currentRatio - closest);
  for (const snap of sorted) {
    const dist = Math.abs(currentRatio - snap);
    if (dist < bestDist) {
      bestDist = dist;
      closest = snap;
    }
  }
  return closest;
}

export function cycleResizableSheetSnap(
  currentRatio: number,
  snapPoints: readonly number[] = DEFAULT_SHEET_SNAP_POINTS
): number {
  const sorted = [...snapPoints].sort((a, b) => a - b);
  if (sorted.length === 0) return 0.5;
  const mid = sorted[Math.floor(sorted.length / 2)] ?? sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  const min = sorted[0]!;
  if (currentRatio < (min + mid) / 2) return mid;
  if (currentRatio < (mid + max) / 2) return max;
  return min;
}

export function stepResizableSheetSnap(
  currentRatio: number,
  direction: 'up' | 'down',
  snapPoints: readonly number[] = DEFAULT_SHEET_SNAP_POINTS
): number {
  const sorted = [...snapPoints].sort((a, b) => a - b);
  if (sorted.length === 0) return currentRatio;
  let idx = 0;
  let bestDist = Infinity;
  sorted.forEach((snap, i) => {
    const d = Math.abs(currentRatio - snap);
    if (d < bestDist) {
      bestDist = d;
      idx = i;
    }
  });
  if (direction === 'up') {
    return sorted[Math.min(sorted.length - 1, idx + 1)]!;
  }
  return sorted[Math.max(0, idx - 1)]!;
}

/**
 * Shared pointer + touch + keyboard vertical pull-up / pull-down controller
 * for bottom sheets and overlay panels across the application.
 */
export function useResizableSheet({
  snapPoints = DEFAULT_SHEET_SNAP_POINTS,
  defaultRatio = 0.5,
  closeThreshold = DEFAULT_SHEET_CLOSE_THRESHOLD,
  minRatio = DEFAULT_SHEET_MIN_RATIO,
  maxRatio = DEFAULT_SHEET_MAX_RATIO,
  onClose,
  resetKey,
  enabled = true,
}: SheetSnapOptions) {
  const [ratio, setRatio] = useState<number>(defaultRatio);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startRatio: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setRatio(defaultRatio);
    dragRef.current = null;
    setIsDragging(false);
  }, [resetKey, defaultRatio]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
    };
  }, []);

  const getViewportHeight = () =>
    Math.max(320, typeof window !== 'undefined' ? window.innerHeight : 800);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      dragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startRatio: ratio,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        moved: false,
      };
      setIsDragging(true);
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = 'none';
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture environments (e.g. jsdom)
      }
    },
    [enabled, ratio]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const deltaY = e.clientY - drag.startY;
      if (Math.abs(deltaY) > 4) {
        drag.moved = true;
      }
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      drag.velocityY = (e.clientY - drag.lastY) / dt;
      drag.lastY = e.clientY;
      drag.lastTime = now;

      const next = drag.startRatio - deltaY / getViewportHeight();
      setRatio(Math.max(minRatio, Math.min(maxRatio, next)));
    },
    [minRatio, maxRatio]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      dragRef.current = null;
      setIsDragging(false);
      if (typeof document !== 'undefined') {
        document.body.style.userSelect = '';
      }
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      if (cancelled) {
        setRatio(drag.startRatio);
        return;
      }
      if (!drag.moved) {
        setRatio((prev) => cycleResizableSheetSnap(prev, snapPoints));
        return;
      }
      const finalRatio = Math.max(
        minRatio,
        Math.min(maxRatio, drag.startRatio - (e.clientY - drag.startY) / getViewportHeight())
      );
      const snap = resolveResizableSheetSnap(finalRatio, drag.velocityY, snapPoints, closeThreshold);
      if (snap === 'close') {
        if (onClose) {
          onClose();
        }
        setRatio(defaultRatio);
      } else {
        setRatio(snap);
      }
    },
    [closeThreshold, defaultRatio, maxRatio, minRatio, onClose, snapPoints]
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!enabled) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setRatio((prev) => stepResizableSheetSnap(prev, 'up', snapPoints));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const sorted = [...snapPoints].sort((a, b) => a - b);
        const lowest = sorted[0] ?? 0.3;
        if (ratio <= lowest + 0.02 && onClose) {
          onClose();
          setRatio(defaultRatio);
        } else {
          setRatio((prev) => stepResizableSheetSnap(prev, 'down', snapPoints));
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setRatio((prev) => cycleResizableSheetSnap(prev, snapPoints));
      } else if (e.key === 'Escape' && onClose) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        setRatio(defaultRatio);
      }
    },
    [defaultRatio, enabled, onClose, ratio, snapPoints]
  );

  const sortedSnaps = [...snapPoints].sort((a, b) => a - b);
  const minPercent = Math.round((sortedSnaps[0] ?? 0.3) * 100);
  const maxPercent = Math.round((sortedSnaps[sortedSnaps.length - 1] ?? 0.96) * 100);

  return {
    ratio,
    setRatio,
    isDragging,
    heightCss: `${Math.round(ratio * 1000) / 10}dvh`,
    transitionCss: isDragging ? SMOOTH_SHEET_DRAG_TRANSITION : SMOOTH_SHEET_SETTLE_TRANSITION,
    handleProps: {
      role: 'slider' as const,
      tabIndex: 0,
      'aria-orientation': 'vertical' as const,
      'aria-valuemin': minPercent,
      'aria-valuemax': maxPercent,
      'aria-valuenow': Math.round(ratio * 100),
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => finishDrag(e, false),
      onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => finishDrag(e, true),
      onKeyDown,
    },
  };
}

export interface SheetResizeHandleProps
  extends React.HTMLAttributes<HTMLDivElement> {
  isDragging?: boolean;
  isDark?: boolean;
  label?: string;
  barClassName?: string;
}

export const SheetResizeHandle: React.FC<SheetResizeHandleProps> = ({
  isDragging = false,
  isDark = true,
  label = 'პანელის სიმაღლის შეცვლა',
  className = '',
  barClassName = '',
  ...rest
}) => (
  <div
    aria-label={label}
    title="გადაათრიეთ ზემოთ ან ქვემოთ (დაკლიკებით დონე იცვლება)"
    className={`shrink-0 w-full min-h-[36px] sm:min-h-[32px] flex items-center justify-center cursor-ns-resize touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C69E4B]/60 ${className}`}
    {...rest}
  >
    <span
      aria-hidden="true"
      className={`block w-11 h-1.5 rounded-full transition-colors ${
        isDragging
          ? 'bg-[#C69E4B] dark:bg-[#E5C47A]'
          : isDark
            ? 'bg-white/30 hover:bg-white/50'
            : 'bg-black/22 hover:bg-black/40'
      } ${barClassName}`}
    />
  </div>
);
