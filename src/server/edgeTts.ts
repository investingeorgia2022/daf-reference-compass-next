import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export type EdgeTtsLang = "ka-GE" | "he-IL" | "en-US";

export const MAX_TTS_TEXT_LENGTH = 2000;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const CONNECTION_TIMEOUT_MS = 12_000;
const SYNTHESIS_TIMEOUT_MS = 20_000;

export interface EdgeVoiceGroup {
  defaultVoice: string;
  alternateVoices: readonly string[];
}

/**
 * Default free Microsoft Edge Neural voices per supported language.
 * Override Georgian server-side via EDGE_TTS_VOICE_KA (e.g. ka-GE-EkaNeural)
 * or pass an allowlisted `voice` field in POST /api/tts.
 */
export const EDGE_TTS_VOICES: Record<EdgeTtsLang, EdgeVoiceGroup> = {
  "ka-GE": {
    defaultVoice: "ka-GE-GiorgiNeural",
    alternateVoices: ["ka-GE-EkaNeural"],
  },
  "he-IL": {
    defaultVoice: "he-IL-AvriNeural",
    alternateVoices: ["he-IL-HilaNeural"],
  },
  "en-US": {
    defaultVoice: "en-US-AndrewNeural",
    alternateVoices: ["en-US-AvaNeural"],
  },
};

export const ALLOWED_EDGE_VOICES: ReadonlySet<string> = new Set(
  Object.values(EDGE_TTS_VOICES).flatMap((group) => [group.defaultVoice, ...group.alternateVoices]),
);

export function isEdgeTtsLang(value: unknown): value is EdgeTtsLang {
  return value === "ka-GE" || value === "he-IL" || value === "en-US";
}

/**
 * Removes disallowed XML control characters and escapes special XML entities
 * so untrusted text cannot inject SSML tags into MsEdgeTTS.
 */
export function escapeTextForSsml(raw: string): string {
  // Keep tab (0x09), LF (0x0A), CR (0x0D); strip other ASCII C0/DEL control chars.
  let cleaned = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      cleaned += raw[i];
    }
  }
  return cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Resolves and validates the Edge Neural voice name for the requested language.
 */
export function resolveEdgeTtsVoice(
  lang: EdgeTtsLang,
  requestedVoice?: string | undefined,
  env?: Record<string, unknown> | undefined,
): string | null {
  if (typeof requestedVoice === "string" && requestedVoice.trim() !== "") {
    const trimmed = requestedVoice.trim();
    return ALLOWED_EDGE_VOICES.has(trimmed) ? trimmed : null;
  }

  if (lang === "ka-GE" && env) {
    const envVoice = env["EDGE_TTS_VOICE_KA"];
    if (typeof envVoice === "string" && ALLOWED_EDGE_VOICES.has(envVoice.trim())) {
      return envVoice.trim();
    }
  }

  return EDGE_TTS_VOICES[lang].defaultVoice;
}

export interface SynthesizeEdgeTtsInput {
  text: string;
  lang: EdgeTtsLang;
  voice?: string | undefined;
  env?: Record<string, unknown> | undefined;
}

export interface SynthesizeEdgeTtsResult {
  audio: Uint8Array;
  voice: string;
  contentType: "audio/mpeg";
}

export async function synthesizeEdgeTtsMp3(
  input: SynthesizeEdgeTtsInput,
): Promise<SynthesizeEdgeTtsResult> {
  const voice = resolveEdgeTtsVoice(input.lang, input.voice, input.env);
  if (!voice) {
    throw new Error("invalid_voice");
  }

  const safeText = escapeTextForSsml(input.text.trim());
  if (!safeText) {
    throw new Error("missing_text");
  }

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: CONNECTION_TIMEOUT_MS,
    synthesisTimeoutMs: SYNTHESIS_TIMEOUT_MS,
  });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(safeText);

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    for await (const chunk of audioStream) {
      const part =
        chunk instanceof Uint8Array
          ? chunk
          : typeof chunk === "string"
            ? new TextEncoder().encode(chunk)
            : new Uint8Array(chunk as ArrayBufferLike);
      totalBytes += part.byteLength;
      if (totalBytes > MAX_AUDIO_BYTES) {
        throw new Error("audio_too_large");
      }
      chunks.push(part);
    }

    if (totalBytes === 0) {
      throw new Error("empty_audio");
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const part of chunks) {
      merged.set(part, offset);
      offset += part.byteLength;
    }

    return {
      audio: merged,
      voice,
      contentType: "audio/mpeg",
    };
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close cleanup errors
    }
  }
}
