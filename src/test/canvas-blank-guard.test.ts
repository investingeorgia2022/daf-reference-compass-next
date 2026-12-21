import { describe, expect, it, vi } from 'vitest';
import {
  canvasHasVisibleInk,
  shouldTriggerCanvasRecovery,
} from '../talmud/utils/canvasBlankGuard';

function makeMockCanvas(
  width: number,
  height: number,
  pixelFill: [number, number, number, number],
  overrideInkPixel?: [number, number, number, number],
): HTMLCanvasElement {
  const probeSize = 64;
  const data = new Uint8ClampedArray(probeSize * probeSize * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = pixelFill[0];
    data[i + 1] = pixelFill[1];
    data[i + 2] = pixelFill[2];
    data[i + 3] = pixelFill[3];
  }
  if (overrideInkPixel) {
    data[0] = overrideInkPixel[0];
    data[1] = overrideInkPixel[1];
    data[2] = overrideInkPixel[2];
    data[3] = overrideInkPixel[3];
  }

  const probeCtx = {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data })),
  } as unknown as CanvasRenderingContext2D;

  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag === 'canvas') {
      return {
        width: probeSize,
        height: probeSize,
        getContext: () => probeCtx,
      } as unknown as HTMLCanvasElement;
    }
    return document.createElementNS('http://www.w3.org/1999/xhtml', tag);
  });

  return { width, height } as HTMLCanvasElement;
}

describe('canvasBlankGuard', () => {
  it('detects null or zero-sized canvas as blank', () => {
    expect(canvasHasVisibleInk(null)).toBe(false);
    expect(canvasHasVisibleInk(undefined)).toBe(false);
    expect(canvasHasVisibleInk({ width: 0, height: 100 } as HTMLCanvasElement)).toBe(false);
    expect(canvasHasVisibleInk({ width: 100, height: 0 } as HTMLCanvasElement)).toBe(false);
  });

  it('detects transparent evicted backing store as blank', async () => {
    const mod = await import('../talmud/utils/canvasBlankGuard');
    vi.resetModules();
    const canvas = makeMockCanvas(800, 1200, [0, 0, 0, 0]);
    const fresh = await import('../talmud/utils/canvasBlankGuard');
    expect(mod).toBeDefined();
    expect(fresh.canvasHasVisibleInk(canvas)).toBe(false);
    vi.restoreAllMocks();
  });

  it('detects solid white canvas as blank', async () => {
    vi.resetModules();
    const canvas = makeMockCanvas(800, 1200, [255, 255, 255, 255]);
    const fresh = await import('../talmud/utils/canvasBlankGuard');
    expect(fresh.canvasHasVisibleInk(canvas)).toBe(false);
    vi.restoreAllMocks();
  });

  it('detects canvas with dark ink pixels as visible', async () => {
    vi.resetModules();
    const canvas = makeMockCanvas(800, 1200, [255, 255, 255, 255], [20, 18, 16, 255]);
    const fresh = await import('../talmud/utils/canvasBlankGuard');
    expect(fresh.canvasHasVisibleInk(canvas)).toBe(true);
    vi.restoreAllMocks();
  });

  it('guards recovery against loading, failed, missing hotspots, visible ink, and retry cap', () => {
    expect(
      shouldTriggerCanvasRecovery({
        loading: false,
        failed: false,
        hasHotspots: true,
        hasInk: false,
        attempts: 0,
      }),
    ).toBe(true);

    expect(
      shouldTriggerCanvasRecovery({
        loading: true,
        failed: false,
        hasHotspots: true,
        hasInk: false,
        attempts: 0,
      }),
    ).toBe(false);

    expect(
      shouldTriggerCanvasRecovery({
        loading: false,
        failed: true,
        hasHotspots: true,
        hasInk: false,
        attempts: 0,
      }),
    ).toBe(false);

    expect(
      shouldTriggerCanvasRecovery({
        loading: false,
        failed: false,
        hasHotspots: false,
        hasInk: false,
        attempts: 0,
      }),
    ).toBe(false);

    expect(
      shouldTriggerCanvasRecovery({
        loading: false,
        failed: false,
        hasHotspots: true,
        hasInk: true,
        attempts: 0,
      }),
    ).toBe(false);

    expect(
      shouldTriggerCanvasRecovery({
        loading: false,
        failed: false,
        hasHotspots: true,
        hasInk: false,
        attempts: 4,
      }),
    ).toBe(false);
  });
});
