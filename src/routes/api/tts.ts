import { createFileRoute } from "@tanstack/react-router";
import {
  MAX_TTS_TEXT_LENGTH,
  isEdgeTtsLang,
  resolveEdgeTtsVoice,
  synthesizeEdgeTtsMp3,
} from "@/server/edgeTts";
import { ensureChavrutaRuntimeEnv } from "@/server/chavrutaRoomStore";
import { isAllowedRequestOrigin } from "@/server/geminiRouter";

export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return Response.json(
            { ok: false, error: "origin_forbidden", message: "Origin not permitted." },
            { status: 403 },
          );
        }

        let body: Record<string, unknown>;
        try {
          const parsed = await request.json();
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return Response.json(
              { ok: false, error: "invalid_json", message: "Expected a JSON object body." },
              { status: 400 },
            );
          }
          body = parsed as Record<string, unknown>;
        } catch {
          return Response.json(
            { ok: false, error: "invalid_json", message: "Invalid JSON request body." },
            { status: 400 },
          );
        }

        const rawText = typeof body["text"] === "string" ? body["text"].trim() : "";
        if (!rawText) {
          return Response.json(
            { ok: false, error: "missing_text", message: "Text is required." },
            { status: 400 },
          );
        }

        if (rawText.length > MAX_TTS_TEXT_LENGTH) {
          return Response.json(
            {
              ok: false,
              error: "text_too_long",
              message: `Text exceeds maximum length of ${MAX_TTS_TEXT_LENGTH} characters.`,
            },
            { status: 400 },
          );
        }

        const lang = body["lang"];
        if (!isEdgeTtsLang(lang)) {
          return Response.json(
            {
              ok: false,
              error: "invalid_lang",
              message: 'Language must be one of "ka-GE", "he-IL", or "en-US".',
            },
            { status: 400 },
          );
        }

        const requestedVoice = typeof body["voice"] === "string" ? body["voice"].trim() : undefined;
        const resolvedVoice = resolveEdgeTtsVoice(
          lang,
          requestedVoice,
          requestEnv as Record<string, unknown>,
        );
        if (!resolvedVoice) {
          return Response.json(
            {
              ok: false,
              error: "invalid_voice",
              message: "Requested voice is not supported.",
            },
            { status: 400 },
          );
        }

        try {
          const result = await synthesizeEdgeTtsMp3({
            text: rawText,
            lang,
            voice: resolvedVoice,
            env: requestEnv as Record<string, unknown>,
          });

          const audioBuffer = result.audio.slice().buffer;
          return new Response(audioBuffer, {
            status: 200,
            headers: {
              "Content-Type": result.contentType,
              "Content-Length": String(result.audio.byteLength),
              "Cache-Control": "no-store",
              "X-TTS-Provider": "edge-neural",
              "X-TTS-Voice": result.voice,
            },
          });
        } catch (err) {
          console.warn(
            "[api/tts] synthesis failed:",
            err instanceof Error ? err.message : "unknown",
          );
          return Response.json(
            {
              ok: false,
              error: "tts_upstream_error",
              message: "Unable to synthesize speech right now. Please try again.",
            },
            { status: 502, headers: { "cache-control": "no-store" } },
          );
        }
      },
    },
  },
});
