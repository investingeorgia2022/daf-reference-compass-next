import {
  LocalAudioTrack,
  Room as LiveKitRoom,
  RoomEvent,
  Track,
} from 'livekit-client';
import {
  PLAYBACK_SAMPLE_RATE,
  base64ToUint8,
  computeRmsLevel,
  pcm16BytesToFloat32,
} from './audioPcm';

export interface RabbiLiveKitPublisherOptions {
  onLevel?: (level: number) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onConnectionChange?: (connected: boolean) => void;
}

/**
 * Isolated single-purpose LiveKit publisher that streams AI Rabbi 24kHz PCM audio
 * into the room under the dedicated `rabbi-ai-<roomId>` participant identity.
 * Only the DO-elected host/cohost lease holder creates an instance of this class.
 * Tokens are kept strictly in memory and never logged or persisted.
 */
export class RabbiLiveKitPublisher {
  private room: LiveKitRoom | null = null;
  private audioCtx: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private publishedTrack: LocalAudioTrack | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private connected = false;
  private disposed = false;
  private levelResetTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly options: RabbiLiveKitPublisherOptions;

  constructor(options: RabbiLiveKitPublisherOptions = {}) {
    this.options = options;
  }

  isConnected(): boolean {
    return this.connected && !this.disposed;
  }

  async connect(url: string, token: string): Promise<boolean> {
    if (this.disposed || !url.trim() || !token.trim()) return false;
    if (typeof window === 'undefined') return false;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return false;

    try {
      const audioCtx = new AudioCtxCtor({ sampleRate: PLAYBACK_SAMPLE_RATE });
      this.audioCtx = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => undefined);
      }

      const destination = audioCtx.createMediaStreamDestination();
      this.destination = destination;

      const mediaTrack = destination.stream.getAudioTracks()[0];
      if (!mediaTrack) {
        await this.dispose();
        return false;
      }

      const room = new LiveKitRoom({
        adaptiveStream: false,
        dynacast: false,
      });
      this.room = room;

      room.on(RoomEvent.Disconnected, () => {
        this.connected = false;
        this.options.onConnectionChange?.(false);
      });
      room.on(RoomEvent.Reconnected, () => {
        if (!this.disposed) {
          this.connected = true;
          this.options.onConnectionChange?.(true);
        }
      });

      await room.connect(url, token, { autoSubscribe: false });
      if (this.disposed) {
        await room.disconnect().catch(() => undefined);
        return false;
      }

      const localTrack = new LocalAudioTrack(mediaTrack, undefined, false, audioCtx);
      this.publishedTrack = localTrack;

      await room.localParticipant.publishTrack(localTrack, {
        source: Track.Source.Microphone,
        name: 'rabbi-ai-audio',
        dtx: false,
      });

      // dispose() may run while LiveKit is still publishing. Do not report a
      // late successful connection or leave a track published after teardown.
      if (this.disposed) {
        await room.localParticipant.unpublishTrack(localTrack).catch(() => undefined);
        localTrack.stop();
        await room.disconnect().catch(() => undefined);
        return false;
      }

      this.connected = true;
      this.nextStartTime = 0;
      this.options.onConnectionChange?.(true);
      return true;
    } catch {
      await this.dispose();
      return false;
    }
  }

  enqueueBase64Pcm(base64: string): boolean {
    if (!this.isConnected() || !base64) return false;
    const audioCtx = this.audioCtx;
    const destination = this.destination;
    if (!audioCtx || !destination || audioCtx.state === 'closed') return false;

    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => undefined);
    }

    let float32: Float32Array;
    try {
      const bytes = base64ToUint8(base64);
      if (bytes.byteLength < 2) return false;
      float32 = pcm16BytesToFloat32(bytes);
    } catch {
      return false;
    }
    if (float32.length === 0) return false;

    const buffer = audioCtx.createBuffer(1, float32.length, PLAYBACK_SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    channel.set(float32);

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);

    const now = audioCtx.currentTime;
    const startAt = this.nextStartTime > now + 0.01 ? this.nextStartTime : now + 0.025;
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.disposed) {
        this.options.onSpeakingChange?.(false);
        this.options.onLevel?.(0);
      }
    };

    try {
      source.start(startAt);
      const rms = computeRmsLevel(float32);
      const level = Math.min(1, rms * 3.4);
      this.options.onSpeakingChange?.(true);
      this.options.onLevel?.(level);
      if (this.levelResetTimer !== null) {
        clearTimeout(this.levelResetTimer);
      }
      this.levelResetTimer = setTimeout(() => {
        if (this.activeSources.size === 0 && !this.disposed) {
          this.options.onSpeakingChange?.(false);
          this.options.onLevel?.(0);
        }
      }, Math.max(250, Math.ceil((this.nextStartTime - now) * 1000) + 120));
      return true;
    } catch {
      this.activeSources.delete(source);
      return false;
    }
  }

  flush(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already-stopped sources
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.levelResetTimer !== null) {
      clearTimeout(this.levelResetTimer);
      this.levelResetTimer = null;
    }
    this.options.onSpeakingChange?.(false);
    this.options.onLevel?.(0);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.connected = false;
    this.flush();

    const track = this.publishedTrack;
    this.publishedTrack = null;
    const room = this.room;
    this.room = null;
    const destination = this.destination;
    this.destination = null;
    const audioCtx = this.audioCtx;
    this.audioCtx = null;

    if (track) {
      try {
        await room?.localParticipant.unpublishTrack(track).catch(() => undefined);
        track.stop();
      } catch {
        // Ignore track teardown errors
      }
    }
    if (destination) {
      try {
        for (const t of destination.stream.getTracks()) t.stop();
      } catch {
        // Ignore stream teardown errors
      }
    }
    if (room) {
      try {
        await room.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    if (audioCtx && audioCtx.state !== 'closed') {
      try {
        await audioCtx.close();
      } catch {
        // Ignore close errors
      }
    }
    this.options.onConnectionChange?.(false);
  }
}
