export interface CanvasRecoveryOptions {
  loading: boolean;
  failed: boolean;
  hasHotspots: boolean;
  hasInk: boolean;
  attempts: number;
  maxAttempts?: number;
}

const PROBE_SIZE = 64;
const MAX_TRANSPARENT_RATIO = 0.5;
const INK_CHANNEL_THRESHOLD = 248;

let reusableProbeCanvas: HTMLCanvasElement | null = null;

function getProbeContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!reusableProbeCanvas) {
    reusableProbeCanvas = document.createElement('canvas');
    reusableProbeCanvas.width = PROBE_SIZE;
    reusableProbeCanvas.height = PROBE_SIZE;
  }
  return reusableProbeCanvas.getContext('2d', { willReadFrequently: true });
}

/**
 * Checks whether a canvas actually holds visible non-blank ink pixels.
 * Returns `false` when the canvas is zero-sized, predominantly transparent
 * (e.g. Android Chrome evicted the backing store under memory pressure),
 * or solid blank white.
 *
 * Returns `true` when sampling is unavailable (e.g. tainted canvas or missing
 * 2D context in headless test environments) to avoid false recovery loops.
 */
export function canvasHasVisibleInk(
  canvas: HTMLCanvasElement | null | undefined,
): boolean {
  if (!canvas || canvas.width === 0 || canvas.height === 0) {
    return false;
  }

  try {
    const probeCtx = getProbeContext();
    if (!probeCtx) return true;

    probeCtx.clearRect(0, 0, PROBE_SIZE, PROBE_SIZE);
    probeCtx.drawImage(canvas, 0, 0, PROBE_SIZE, PROBE_SIZE);
    const { data } = probeCtx.getImageData(0, 0, PROBE_SIZE, PROBE_SIZE);
    const totalPixels = PROBE_SIZE * PROBE_SIZE;
    let transparentCount = 0;
    let inkCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 0;
      if (a < 16) {
        transparentCount++;
        continue;
      }
      const r = data[i] ?? 255;
      const g = data[i + 1] ?? 255;
      const b = data[i + 2] ?? 255;
      if (
        r < INK_CHANNEL_THRESHOLD ||
        g < INK_CHANNEL_THRESHOLD ||
        b < INK_CHANNEL_THRESHOLD
      ) {
        inkCount++;
      }
    }

    if (transparentCount / totalPixels > MAX_TRANSPARENT_RATIO) {
      return false;
    }
    return inkCount > 0;
  } catch {
    return true;
  }
}

export function isMobileMemoryConstrained(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod|Android/i.test(ua)) return true;
  return (navigator.maxTouchPoints || 0) > 0;
}

export function shouldTriggerCanvasRecovery({
  loading,
  failed,
  hasHotspots,
  hasInk,
  attempts,
  maxAttempts = 4,
}: CanvasRecoveryOptions): boolean {
  if (loading || failed || !hasHotspots || hasInk) {
    return false;
  }
  return attempts < maxAttempts;
}
