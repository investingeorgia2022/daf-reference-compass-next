import { createFileRoute } from "@tanstack/react-router";
import {
  buildRabbiSystemInstruction,
  normalizeChavrutaLang,
} from "@/features/chavruta/chavrutaPrompt";
import { normalizeChavrutaStudyLevel } from "@/features/chavruta/chavrutaTypes";
import { isAllowByokEnabled, isAllowedRequestOrigin } from "@/server/geminiRouter";
import {
  OPENAI_BYOK_HEADER_NAME,
  OPENAI_MODEL_HEADER_NAME,
  resolveOpenAiKey,
  resolveOpenAiModel,
  runVerifiedOpenAiChavruta,
} from "@/server/openaiRouter";

export const Route = createFileRoute("/api/talmud/openai-ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const allowByok = isAllowByokEnabled();
        const systemKey =
          typeof process !== "undefined" ? process.env["OPENAI_API_KEY"] : undefined;
        const resolved = resolveOpenAiKey(request, systemKey, allowByok);

        if (resolved.source === "byok" && !isAllowedRequestOrigin(request)) {
          return new Response(
            JSON.stringify({
              error: "forbidden_origin",
              code: "forbidden_origin",
              message: "Origin not permitted for BYOK.",
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          );
        }

        if (!resolved.apiKey) {
          const sentUserHeader = Boolean(
            (request.headers.get(OPENAI_BYOK_HEADER_NAME) || "").trim(),
          );
          if (!allowByok && sentUserHeader) {
            return new Response(
              JSON.stringify({
                error: "byok_disabled",
                code: "byok_disabled",
                source: "none",
                message: "BYOK is explicitly disabled on the server (ALLOW_BYOK=false).",
              }),
              { status: 503, headers: { "Content-Type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify({
              error: "missing_openai_key",
              code: "missing_openai_key",
              source: "none",
              message: "OpenAI API key is not configured.",
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }

        let body: Record<string, unknown> = {};
        try {
          const parsed = await request.json();
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            body = parsed as Record<string, unknown>;
          }
        } catch {
          return new Response(
            JSON.stringify({ error: "invalid_json", message: "Invalid JSON request body." }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        const testMode = body["test"] === true;
        const question = typeof body["question"] === "string" ? body["question"].trim().slice(0, 4000) : "";
        const contextText =
          typeof body["contextText"] === "string" ? body["contextText"].slice(0, 24000) : "";
        const lang = normalizeChavrutaLang(typeof body["lang"] === "string" ? body["lang"] : "ka");
        const level = normalizeChavrutaStudyLevel(body["level"]);
        const model = resolveOpenAiModel(
          request.headers.get(OPENAI_MODEL_HEADER_NAME) ||
            (typeof body["model"] === "string" ? body["model"] : null),
        );

        if (!testMode && !question) {
          return new Response(
            JSON.stringify({ error: "missing_question", message: "Please provide a question." }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        const result = await runVerifiedOpenAiChavruta({
          apiKey: resolved.apiKey,
          model,
          systemInstruction: buildRabbiSystemInstruction(lang, level),
          question,
          contextText,
          testMode,
        });

        if (!result.ok) {
          return new Response(
            JSON.stringify({
              error: result.code,
              code: result.code,
              source: resolved.source,
              message: result.message,
            }),
            { status: result.status, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            ok: true,
            source: resolved.source,
            model: result.model,
            answer: result.answer,
            sourcesUsed: result.sourcesUsed,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
