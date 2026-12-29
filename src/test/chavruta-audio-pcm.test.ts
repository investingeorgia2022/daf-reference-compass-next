// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  base64ToUint8,
  computeRmsLevel,
  downsampleFloat32,
  float32ToPcm16Bytes,
  pcm16BytesToFloat32,
  uint8ToBase64,
} from '../features/chavruta/audioPcm';

describe('Chavruta PCM audio pipeline', () => {
  it('downsamples with linear interpolation and handles invalid rates safely', () => {
    expect(Array.from(downsampleFloat32(new Float32Array([0, 1, 0, -1]), 4, 2))).toEqual([
      0, 0,
    ]);
    expect(downsampleFloat32(new Float32Array([0.25, -0.25]), 16_000, 16_000)).toEqual(
      new Float32Array([0.25, -0.25])
    );
    expect(downsampleFloat32(new Float32Array([1]), 0, 16_000).length).toBe(0);
    expect(downsampleFloat32(new Float32Array(0), 48_000, 16_000).length).toBe(0);
  });

  it('encodes and decodes signed 16-bit little-endian PCM without clipping overflow', () => {
    const pcm = float32ToPcm16Bytes(new Float32Array([-1, -0.5, 0, 0.5, 1, 2, -2]));
    expect(pcm.byteLength).toBe(14);
    const decoded = pcm16BytesToFloat32(pcm);
    expect(Array.from(decoded)).toHaveLength(7);
    expect(decoded[0]).toBe(-1);
    expect(decoded[1]).toBeCloseTo(-0.5, 4);
    expect(decoded[2]).toBe(0);
    expect(decoded[3]).toBeCloseTo(0.5, 4);
    expect(decoded[4]).toBe(1);
    expect(decoded[5]).toBe(1);
    expect(decoded[6]).toBe(-1);
  });

  it('round-trips PCM bytes through base64 without changing the payload', () => {
    const original = new Uint8Array([0, 1, 127, 128, 254, 255]);
    expect(base64ToUint8(uint8ToBase64(original))).toEqual(original);
  });

  it('keeps silence at zero and clamps normalized RMS to one', () => {
    expect(computeRmsLevel(new Float32Array(0))).toBe(0);
    expect(computeRmsLevel(new Float32Array([0, 0, 0]))).toBe(0);
    expect(computeRmsLevel(new Float32Array([1, -1, 1, -1]))).toBe(1);
  });
});
