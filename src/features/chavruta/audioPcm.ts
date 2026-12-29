export const MIC_TARGET_SAMPLE_RATE = 16000;
export const PLAYBACK_SAMPLE_RATE = 24000;
// ~100ms chunk at 16kHz = 1600 Int16 samples = 3200 bytes
export const MIC_CHUNK_SAMPLES = 1600;

/**
 * Downsamples mono Float32 PCM audio from `inputRate` to `targetRate` via linear interpolation.
 */
export function downsampleFloat32(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (input.length === 0 || inputRate <= 0 || targetRate <= 0) {
    return new Float32Array(0);
  }
  if (inputRate === targetRate) {
    return input;
  }
  const ratio = inputRate / targetRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIndex - low;
    const lowSample = input[low] ?? 0;
    const highSample = input[high] ?? lowSample;
    result[i] = lowSample * (1 - frac) + highSample * frac;
  }
  return result;
}

/**
 * Converts Float32 samples (-1..1) into little-endian 16-bit signed PCM bytes.
 */
export function float32ToPcm16Bytes(samples: Float32Array): Uint8Array {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i] ?? 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  return new Uint8Array(buffer);
}

/**
 * Decodes little-endian 16-bit signed PCM bytes into Float32 samples (-1..1).
 */
export function pcm16BytesToFloat32(bytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = view.getInt16(i * 2, true);
    out[i] = sample < 0 ? sample / 0x8000 : sample / 0x7fff;
  }
  return out;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i] ?? 0;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return Math.min(1, rms * 3.8);
}

const PCM_CAPTURE_WORKLET_CODE = `
class ChavrutaPcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0].slice(0));
    }
    return true;
  }
}
registerProcessor('chavruta-pcm-capture', ChavrutaPcmCaptureProcessor);
`;

export interface MicCaptureController {
  stop: () => Promise<void>;
}

/**
 * Starts 16 kHz mono 16-bit LE PCM microphone capture using AudioWorklet
 * (with automatic ScriptProcessorNode fallback for older browsers).
 * Emits ~100ms chunks as base64 along with normalized RMS amplitude.
 */
export async function startMicPcmCapture(callbacks: {
  onPcmChunk: (base64Pcm: string, rms: number) => void;
  onError?: (err: Error) => void;
}): Promise<MicCaptureController> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  let audioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  try {
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) {
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    audioCtx = new AudioCtxCtor({ sampleRate: MIC_TARGET_SAMPLE_RATE });
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    source = audioCtx.createMediaStreamSource(stream);
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    if (audioCtx && audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => undefined);
    }
    const wrapped =
      err instanceof Error ? err : new Error('Failed to initialize microphone audio.');
    callbacks.onError?.(wrapped);
    throw wrapped;
  }

  // The initialization guard above guarantees both resources are available.
  if (!audioCtx || !source) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('Failed to initialize microphone audio.');
  }
  const captureAudioCtx: AudioContext = audioCtx;
  const captureSource: MediaStreamAudioSourceNode = source;
  let pending = new Float32Array(0);
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;
  let workletBlobUrl: string | null = null;
  let silentGain: GainNode | null = null;
  let stopped = false;

  const pushSamples = (raw: Float32Array) => {
    if (stopped || raw.length === 0) return;
    const resampled = downsampleFloat32(raw, captureAudioCtx.sampleRate, MIC_TARGET_SAMPLE_RATE);
    if (resampled.length === 0) return;

    const merged = new Float32Array(pending.length + resampled.length);
    merged.set(pending, 0);
    merged.set(resampled, pending.length);

    let offset = 0;
    while (offset + MIC_CHUNK_SAMPLES <= merged.length) {
      const chunk = merged.subarray(offset, offset + MIC_CHUNK_SAMPLES);
      const pcmBytes = float32ToPcm16Bytes(chunk);
      const base64 = uint8ToBase64(pcmBytes);
      const rms = computeRmsLevel(chunk);
      callbacks.onPcmChunk(base64, rms);
      offset += MIC_CHUNK_SAMPLES;
    }
    pending = merged.slice(offset);
  };

  try {
    if (typeof AudioWorkletNode !== 'undefined' && captureAudioCtx.audioWorklet) {
      const blob = new Blob([PCM_CAPTURE_WORKLET_CODE], { type: 'application/javascript' });
      workletBlobUrl = URL.createObjectURL(blob);
      await captureAudioCtx.audioWorklet.addModule(workletBlobUrl);
      workletNode = new AudioWorkletNode(captureAudioCtx, 'chavruta-pcm-capture');
      workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (event.data instanceof Float32Array) {
          pushSamples(event.data);
        }
      };
      // Route through a zero-gain node so worklet pulls audio without feedback.
      silentGain = captureAudioCtx.createGain();
      silentGain.gain.value = 0;
      captureSource.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(captureAudioCtx.destination);
    } else {
      scriptNode = captureAudioCtx.createScriptProcessor(2048, 1, 1);
      scriptNode.onaudioprocess = (event: AudioProcessingEvent) => {
        pushSamples(event.inputBuffer.getChannelData(0));
      };
      silentGain = captureAudioCtx.createGain();
      silentGain.gain.value = 0;
      captureSource.connect(scriptNode);
      scriptNode.connect(silentGain);
      silentGain.connect(captureAudioCtx.destination);
    }
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    if (workletBlobUrl) URL.revokeObjectURL(workletBlobUrl);
    await captureAudioCtx.close().catch(() => undefined);
    const wrapped = err instanceof Error ? err : new Error('Failed to start microphone worklet.');
    callbacks.onError?.(wrapped);
    throw wrapped;
  }

  return {
    stop: async () => {
      if (stopped) return;
      stopped = true;
      try {
        if (workletNode) {
          workletNode.port.onmessage = null;
          workletNode.disconnect();
        }
        if (scriptNode) {
          scriptNode.onaudioprocess = null;
          scriptNode.disconnect();
        }
        if (silentGain) silentGain.disconnect();
        captureSource.disconnect();
      } catch {
        // Ignore disconnect errors on already-torn-down nodes
      }
      if (workletBlobUrl) {
        URL.revokeObjectURL(workletBlobUrl);
        workletBlobUrl = null;
      }
      stream.getTracks().forEach((track) => track.stop());
      await captureAudioCtx.close().catch(() => undefined);
    },
  };
}

/**
 * Gapless 24 kHz mono 16-bit LE PCM playback queue with instant barge-in flush.
 */
export class PcmPlaybackQueue {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private levelRafId: number | null = null;
  private playing = false;
  private onStateChange?: ((playing: boolean, level: number) => void) | undefined;
  private analyserListeners = new Set<(node: AnalyserNode | null) => void>();

  constructor(onStateChange?: (playing: boolean, level: number) => void) {
    this.onStateChange = onStateChange;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  subscribeAnalyser(listener: (node: AnalyserNode | null) => void): () => void {
    this.analyserListeners.add(listener);
    listener(this.analyser);
    return () => {
      this.analyserListeners.delete(listener);
    };
  }

  private notifyAnalyser(node: AnalyserNode | null): void {
    for (const listener of this.analyserListeners) {
      try {
        listener(node);
      } catch {
        // Never allow UI viseme listeners to interrupt scheduled Web Audio playback.
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.audioCtx && this.audioCtx.state === 'closed') {
      this.audioCtx = null;
      this.analyser = null;
      this.analyserData = null;
      this.nextStartTime = 0;
    }
    if (!this.audioCtx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) return null;
      this.audioCtx = new AudioCtxCtor({ sampleRate: PLAYBACK_SAMPLE_RATE });
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.55;
      const buf = new ArrayBuffer(this.analyser.frequencyBinCount);
      this.analyserData = new Uint8Array(buf);
      this.analyser.connect(this.audioCtx.destination);
      this.notifyAnalyser(this.analyser);
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    return this.audioCtx;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  private startLevelLoop() {
    if (this.levelRafId !== null || typeof window === 'undefined') return;
    const tick = () => {
      if (!this.playing || !this.analyser || !this.analyserData) {
        this.levelRafId = null;
        return;
      }
      try {
        this.analyser.getByteTimeDomainData(this.analyserData);
        let sumSq = 0;
        for (let i = 0; i < this.analyserData.length; i += 1) {
          const v = ((this.analyserData[i] ?? 128) - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.min(1, Math.sqrt(sumSq / this.analyserData.length) * 4.2);
        this.onStateChange?.(true, rms);
      } catch {
        // UI/analyser errors must never interrupt scheduled Web Audio playback or the Live socket.
      }
      this.levelRafId = this.playing ? window.requestAnimationFrame(tick) : null;
    };
    this.levelRafId = window.requestAnimationFrame(tick);
  }

  private stopLevelLoop() {
    if (this.levelRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
  }

  enqueueBase64Pcm(base64Pcm: string, sampleRate = PLAYBACK_SAMPLE_RATE): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.analyser || !base64Pcm) return;

    const bytes = base64ToUint8(base64Pcm);
    const samples = pcm16BytesToFloat32(bytes);
    if (samples.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, samples.length, sampleRate);
    audioBuffer.copyToChannel(new Float32Array(samples), 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.analyser);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    if (!this.playing) {
      this.playing = true;
      this.onStateChange?.(true, 0.25);
      this.startLevelLoop();
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.playing) {
        this.playing = false;
        this.stopLevelLoop();
        this.nextStartTime = 0;
        this.onStateChange?.(false, 0);
      }
    };

    source.start(startAt);
  }

  stopAndFlush(): void {
    this.stopLevelLoop();
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop(0);
        source.disconnect();
      } catch {
        // Source may already be stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.playing) {
      this.playing = false;
      this.onStateChange?.(false, 0);
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getRemainingDurationMs(): number {
    if (!this.audioCtx || !this.playing || this.nextStartTime <= 0) return 0;
    const remainingSec = this.nextStartTime - this.audioCtx.currentTime;
    return remainingSec > 0 ? Math.round(remainingSec * 1000) : 0;
  }

  async dispose(): Promise<void> {
    this.stopAndFlush();
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
      this.analyserData = null;
      this.notifyAnalyser(null);
    }
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      await ctx.close().catch(() => undefined);
    }
  }
}

/**
 * Captures a PDF canvas element as a compressed inline base64 JPEG (maxWidth ~1024px)
 * without the `data:image/jpeg;base64,` prefix, ready for `sendRealtimeInput({ video })`.
 */
export function capturePdfCanvasSnapshotJpeg(
  canvas: HTMLCanvasElement | null,
  maxWidth = 1024,
  quality = 0.78
): { data: string; bytes: number; width: number; height: number } | null {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
  const scale = canvas.width > maxWidth ? maxWidth / canvas.width : 1;
  const targetWidth = Math.max(1, Math.round(canvas.width * scale));
  const targetHeight = Math.max(1, Math.round(canvas.height * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = targetWidth;
  offscreen.height = targetHeight;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);

  const dataUrl = offscreen.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  const approxBytes = Math.round((base64.length * 3) / 4);
  return {
    data: base64,
    bytes: approxBytes,
    width: targetWidth,
    height: targetHeight,
  };
}

/**
 * Captures a frame from an active HTMLVideoElement (e.g., getDisplayMedia screen share)
 * as a compressed inline base64 JPEG (maxWidth ~1024px) without the data URL prefix.
 */
export function captureVideoFrameJpeg(
  video: HTMLVideoElement | null,
  maxWidth = 1024,
  quality = 0.72
): { data: string; bytes: number; width: number; height: number } | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
  const targetWidth = Math.max(1, Math.round(video.videoWidth * scale));
  const targetHeight = Math.max(1, Math.round(video.videoHeight * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = targetWidth;
  offscreen.height = targetHeight;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

  const dataUrl = offscreen.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  const approxBytes = Math.round((base64.length * 3) / 4);
  return {
    data: base64,
    bytes: approxBytes,
    width: targetWidth,
    height: targetHeight,
  };
}

