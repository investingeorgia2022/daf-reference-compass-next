import { GoogleGenAI } from "@google/genai/web";
import { createFileRoute } from "@tanstack/react-router";
import {
  GeminiBusyError,
  GeminiKeyError,
  geminiSpeak,
  isAllowByokEnabled,
  isAllowedRequestOrigin,
  resolveGeminiKey,
} from "@/server/geminiRouter";
import {
  ensureChavrutaRuntimeEnv,
  readChavrutaEnv,
} from "@/server/chavrutaRoomStore";
import { readJsonBody, str } from "@/server/talmudAi";

const ALLOWED_VOICES = new Set([
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Zephyr",
  "Aoede",
  "Leda",
  "Iapetus",
]);

let cachedServerKey = "";
let cachedServerTtsAi: GoogleGenAI | null = null;

function getTtsClient(apiKey: string): GoogleGenAI {
  if (apiKey === cachedServerKey && cachedServerTtsAi) {
    return cachedServerTtsAi;
  }
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  if (apiKey === (process.env["GEMINI_API_KEY"] || "").trim()) {
    cachedServerKey = apiKey;
    cachedServerTtsAi = client;
  }
  return client;
}

function pcmToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      out[offset + i] = text.charCodeAt(i);
    }
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

export function ensureWavAudio(
  raw: Uint8Array,
  mimeType?: string,
): { bytes: Uint8Array; contentType: string } {
  const isRiffWav =
    raw.length >= 12 &&
    raw[0] === 0x52 &&
    raw[1] === 0x49 &&
    raw[2] === 0x46 &&
    raw[3] === 0x46 &&
    raw[8] === 0x57 &&
    raw[9] === 0x41 &&
    raw[10] === 0x56 &&
    raw[11] === 0x45;
  if (isRiffWav) {
    return { bytes: raw, contentType: "audio/wav" };
  }

  const lowerMime = (mimeType || "").toLowerCase();
  if (
    lowerMime.includes("audio/mpeg") ||
    lowerMime.includes("audio/mp3") ||
    lowerMime.includes("audio/ogg") ||
    lowerMime.includes("audio/webm")
  ) {
    return { bytes: raw, contentType: mimeType || "audio/mpeg" };
  }

  const rateMatch = lowerMime.match(/rate=(\d{4,6})/);
  const parsedRate = rateMatch?.[1] ? Number.parseInt(rateMatch[1], 10) : 24000;
  const sampleRate = Number.isFinite(parsedRate) && parsedRate >= 8000 ? parsedRate : 24000;
  return {
    bytes: pcmToWav(raw, sampleRate),
    contentType: "audio/wav",
  };
}

function styleForLanguage(lang: string): string {
  if (lang === "he") {
    return "Read this Hebrew or Aramaic sacred text clearly, naturally, and accurately at a steady scholarly pace.";
  }
  if (lang === "en") {
    return "Read this passage clearly and calmly at a steady scholarly pace.";
  }
  return "Read this Georgian passage clearly, naturally, and expressively with accurate Georgian pronunciation.";
}

async function generateSefariaTtsAudio(params: {
  apiKey: string;
  text: string;
  lang: string;
  voice: string;
  quality: "standard" | "hd";
}): Promise<{ bytes: Uint8Array; contentType: string }> {
  const client = getTtsClient(params.apiKey);
  const models =
    params.quality === "hd"
      ? ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]
      : ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];

  let lastErr: unknown = null;
  for (const model of models) {
    try {
      const response = await client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: params.text,
                speechMetadata: {
                  style: styleForLanguage(params.lang),
                },
              } as Record<string, unknown>,
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: params.voice,
              },
            },
          },
        },
      });
      const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const b64 = inline?.data;
      if (b64) {
        const raw = new Uint8Array(Buffer.from(b64, "base64"));
        return ensureWavAudio(raw, inline?.mimeType);
      }
      lastErr = new Error("tts_empty");
    } catch (e) {
      lastErr = e;
    }
  }

  // Fallback to 2.5 preview TTS chain if 3.8 TTS models return unsupported
  try {
    const wav = await geminiSpeak(params.apiKey, params.text, params.voice);
    return { bytes: wav, contentType: "audio/wav" };
  } catch (fallbackErr) {
    throw lastErr ?? fallbackErr;
  }
}

export const Route = createFileRoute("/api/talmud/tts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        const resolved = resolveGeminiKey(
          request,
          readChavrutaEnv("GEMINI_API_KEY", requestEnv),
          isAllowByokEnabled(requestEnv),
        );
        return Response.json({
          cloudConfigured: resolved.source !== "none",
          voices: Array.from(ALLOWED_VOICES),
        });
      },
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return Response.json(
            { error: "origin_forbidden", code: "origin_forbidden" },
            { status: 403 },
          );
        }
        const resolved = resolveGeminiKey(
          request,
          readChavrutaEnv("GEMINI_API_KEY", requestEnv),
          isAllowByokEnabled(requestEnv),
        );
        const b = (await readJsonBody(request)) as Record<string, unknown>;
        const mode = str(b["mode"], 24);
        const isByok = resolved.source === "byok";

        const byokErrorResponse = (e: unknown): Response | null => {
          const msg = e instanceof Error ? e.message : "";
          const status = (e as { status?: unknown })?.status;
          if (e instanceof GeminiKeyError) {
            return Response.json(
              {
                error: "byok_key_error",
                code: e.status === 403 ? "byok_forbidden" : "byok_invalid_key",
                source: "byok",
              },
              { status: e.status },
            );
          }
          if ((e instanceof GeminiBusyError && e.status === 429) || status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
            return Response.json(
              { error: "byok_quota_exceeded", code: "byok_quota_exceeded", source: "byok" },
              { status: 429, headers: { "Retry-After": "30" } },
            );
          }
          if (status === 401 || status === 403 || /API_KEY|PERMISSION_DENIED/i.test(msg)) {
            const errStatus = status === 403 ? 403 : 401;
            return Response.json(
              {
                error: "byok_key_error",
                code: errStatus === 403 ? "byok_forbidden" : "byok_invalid_key",
                source: "byok",
              },
              { status: errStatus },
            );
          }
          return null;
        };

        // Preserve legacy Kacuna greeter & key-test contract when mode !== "sefaria"
        if (mode !== "sefaria") {
          if (resolved.source === "none") return Response.json({ error: "no_key" }, { status: 503 });
          const text = str(b["text"], 1200).trim();
          if (!text) return Response.json({ error: "no_text" }, { status: 400 });
          const rawVoice = str(b["voice"], 24).trim();
          const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Iapetus";
          try {
            const wav = await geminiSpeak(resolved.apiKey, text, voice, {
              useCache: resolved.source === "system",
            });
            const buf = wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer;
            return new Response(buf, {
              headers: {
                "content-type": "audio/wav",
                "cache-control": resolved.source === "system" ? "private, max-age=1800" : "no-store",
              },
            });
          } catch (e) {
            if (isByok) {
              const mapped = byokErrorResponse(e);
              if (mapped) return mapped;
            }
            if (e instanceof GeminiBusyError) {
              return Response.json(
                { error: "tts_rate_limit" },
                { status: 429, headers: { "Retry-After": "15" } },
              );
            }
            console.warn("[tts] Gemini speech unavailable:", e instanceof Error ? e.name : "unknown_error");
            return Response.json({ error: "tts_unavailable" }, { status: 424 });
          }
        }

        // Sefaria multi-language server TTS path
        const text = str(b["text"], 2000).trim();
        if (!text) {
          return Response.json({ error: "no_text" }, { status: 400 });
        }

        if (resolved.source === "none") {
          return Response.json(
            { error: "tts_not_configured", code: "missing_gemini_api_key" },
            { status: 503 },
          );
        }

        const rawLang = str(b["lang"], 8).toLowerCase();
        const lang = rawLang === "he" || rawLang === "en" ? rawLang : "ka";
        const rawVoice = str(b["voice"], 24).trim();
        const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Iapetus";
        const quality = str(b["quality"], 16) === "hd" ? "hd" : "standard";

        try {
          const audio = await generateSefariaTtsAudio({
            apiKey: resolved.apiKey,
            text,
            lang,
            voice,
            quality,
          });
          const exactBuf = audio.bytes.buffer.slice(
            audio.bytes.byteOffset,
            audio.bytes.byteOffset + audio.bytes.byteLength,
          ) as ArrayBuffer;
          return new Response(exactBuf, {
            headers: {
              "content-type": audio.contentType,
              "cache-control": "private, max-age=3600",
            },
          });
        } catch (e) {
          if (isByok) {
            const mapped = byokErrorResponse(e);
            if (mapped) return mapped;
          }
          const msg = e instanceof Error ? e.message : String(e);
          const status = (e as { status?: unknown })?.status;
          if (status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
            return Response.json({ error: "tts_rate_limit" }, { status: 429 });
          }
          if (status === 401 || status === 403 || /API_KEY|PERMISSION_DENIED/i.test(msg)) {
            return Response.json({ error: "tts_auth_error" }, { status: 401 });
          }
          console.warn("[sefaria-tts] Gemini speech error:", e instanceof Error ? e.name : "unknown_error");
          return Response.json({ error: "tts_unavailable" }, { status: 502 });
        }
      },
    },
  },
});
