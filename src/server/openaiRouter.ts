import { LOOKUP_SEFARIA_SOURCE_TOOL_NAME } from "../features/chavruta/chavrutaPrompt";
import { lookupSefariaSourceServer } from "./chavrutaLiveBridge";

export const OPENAI_BYOK_HEADER_NAME = "X-User-OpenAI-Key";
export const OPENAI_MODEL_HEADER_NAME = "x-openai-model";
export const OPENAI_DEFAULT_MODEL = "gpt-4o";

export const ALLOWED_OPENAI_MODELS = new Set<string>([
  "gpt-6.3-astra",
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4.1",
  "gpt-4.1-mini",
  "o4-mini",
  "o3-mini",
]);

const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_TIMEOUT_MS = 25_000;
const MAX_TOOL_ROUNDS = 3;

export type OpenAiKeySource = "byok" | "system" | "none";

export interface ResolvedOpenAiKey {
  apiKey: string;
  source: OpenAiKeySource;
}

export function resolveOpenAiKey(
  request: Request,
  systemKey: string | undefined,
  allowByok: boolean,
): ResolvedOpenAiKey {
  if (allowByok) {
    const headerKey = (request.headers.get(OPENAI_BYOK_HEADER_NAME) || "").trim();
    if (headerKey && headerKey.length <= 240) {
      return { apiKey: headerKey, source: "byok" };
    }
  }
  const cleanSystem = (systemKey || "").trim();
  if (cleanSystem) {
    return { apiKey: cleanSystem, source: "system" };
  }
  return { apiKey: "", source: "none" };
}

export function resolveOpenAiModel(raw?: string | null): string {
  const clean = (raw || "").trim();
  if (ALLOWED_OPENAI_MODELS.has(clean)) {
    return clean;
  }
  return OPENAI_DEFAULT_MODEL;
}

function sanitizeOpenAiError(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[redacted_key]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted_key]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

const OPENAI_SEFARIA_TOOL = {
  type: "function",
  function: {
    name: LOOKUP_SEFARIA_SOURCE_TOOL_NAME,
    description:
      "Queries live Sefaria (Texts API with Search fallback) to verify exact verbatim Hebrew/English sources — Shulchan Aruch, Beit Yosef, Tur, Rambam, Mishnah Berurah, Tanakh, Bavli, Yerushalmi, Midrash, Rishonim. Always call this before answering halachic, calendar, or cross-source questions not verbatim in the open page.",
    parameters: {
      type: "object",
      properties: {
        ref: {
          type: "string",
          description:
            'Canonical Sefaria citation reference (no URLs), e.g. "Shulchan Arukh, Orach Chayim 550", "Ezekiel 24:2", "Ta\'anit 18b".',
        },
        query: {
          type: "string",
          description: "Optional Hebrew/Aramaic-only search phrase. Translate the learner question into Hebrew/Aramaic before searching; never send Georgian, English, or transliteration as free-text query.",
        },
        maxChars: {
          type: "number",
          description: "Optional maximum excerpt length (default 4000, max 8000).",
        },
      },
      required: [],
    },
  },
} as const;

export interface VerifiedOpenAiResult {
  ok: true;
  answer: string;
  model: string;
  sourcesUsed: string[];
}

export interface VerifiedOpenAiError {
  ok: false;
  status: number;
  code: string;
  message: string;
}

export async function runVerifiedOpenAiChavruta(
  params: {
    apiKey: string;
    model: string;
    systemInstruction: string;
    question: string;
    contextText?: string;
    testMode?: boolean;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedOpenAiResult | VerifiedOpenAiError> {
  const model = resolveOpenAiModel(params.model);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);

  const isReasoningModel = model.startsWith("o3") || model.startsWith("o4") || model.startsWith("gpt-6");
  const systemRole = isReasoningModel ? "developer" : "system";
  const messages: Array<Record<string, unknown>> = [
    {
      role: systemRole,
      content: params.testMode
        ? "Reply with a single short greeting word only."
        : params.systemInstruction,
    },
  ];

  const userContent = params.testMode
    ? "Say OK."
    : params.contextText?.trim()
      ? `CURRENT STUDY CONTEXT:\n${params.contextText.trim().slice(0, 24000)}\n\nQUESTION:\n${params.question.trim()}`
      : params.question.trim();

  messages.push({ role: "user", content: userContent });
  const sourcesUsed = new Set<string>();

  try {
    for (let round = 0; round <= (params.testMode ? 0 : MAX_TOOL_ROUNDS); round++) {
      const bodyPayload: Record<string, unknown> = {
        model,
        messages,
        ...(!params.testMode
          ? { tools: [OPENAI_SEFARIA_TOOL], tool_choice: "auto" }
          : {}),
        ...(!isReasoningModel ? { temperature: params.testMode ? 0 : 0.2 } : {}),
        ...(params.testMode ? { max_completion_tokens: isReasoningModel ? 64 : 16 } : {}),
      };

      const res = await fetchImpl(OPENAI_CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errDetail = "";
        try {
          const errJson = (await res.json()) as Record<string, unknown>;
          const errObj = errJson?.["error"] as Record<string, unknown> | undefined;
          errDetail = sanitizeOpenAiError(errObj?.["message"]);
        } catch {
          errDetail = "";
        }
        if (res.status === 401) {
          return {
            ok: false,
            status: 401,
            code: "byok_invalid_key",
            message: errDetail || "OpenAI API key was rejected (401).",
          };
        }
        if (res.status === 403) {
          return {
            ok: false,
            status: 403,
            code: "byok_forbidden",
            message: errDetail || "OpenAI API key does not have access (403).",
          };
        }
        if (res.status === 429) {
          return {
            ok: false,
            status: 429,
            code: "byok_quota_exceeded",
            message: errDetail || "OpenAI API quota exceeded (429).",
          };
        }
        if (res.status === 404) {
          return {
            ok: false,
            status: 404,
            code: "model_not_found",
            message: errDetail || `Model "${model}" is not available for this OpenAI key (404).`,
          };
        }
        return {
          ok: false,
          status: res.status >= 400 && res.status < 600 ? res.status : 502,
          code: "openai_error",
          message: errDetail || `OpenAI request failed (${res.status}).`,
        };
      }

      const data = (await res.json()) as Record<string, unknown>;
      const choices = Array.isArray(data?.["choices"]) ? data["choices"] : [];
      const firstChoice = choices[0] as Record<string, unknown> | undefined;
      const msg = firstChoice?.["message"] as Record<string, unknown> | undefined;
      if (!msg) {
        return {
          ok: false,
          status: 502,
          code: "openai_empty",
          message: "OpenAI returned an empty response.",
        };
      }

      const toolCalls = Array.isArray(msg["tool_calls"]) ? msg["tool_calls"] : [];
      if (!params.testMode && toolCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
        messages.push({
          role: "assistant",
          content: typeof msg["content"] === "string" ? msg["content"] : null,
          tool_calls: toolCalls,
        });

        for (const tc of toolCalls) {
          const callObj = tc as Record<string, unknown>;
          const fn = callObj["function"] as Record<string, unknown> | undefined;
          const callId = typeof callObj["id"] === "string" ? callObj["id"] : `call-${round}`;
          const fnName = typeof fn?.["name"] === "string" ? fn["name"] : "";
          let args: Record<string, unknown> = {};
          try {
            const rawArgs = typeof fn?.["arguments"] === "string" ? fn["arguments"] : "{}";
            const parsed = JSON.parse(rawArgs);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              args = parsed as Record<string, unknown>;
            }
          } catch {
            args = {};
          }

          if (fnName === LOOKUP_SEFARIA_SOURCE_TOOL_NAME) {
            const result = await lookupSefariaSourceServer(args, fetchImpl, {
              translateQuery: async (rawQuery) => {
                const { translateTorahSearchQuery } = await import("./torahAiStream");
                return translateTorahSearchQuery({
                  provider: {
                    provider: "openai",
                    apiKey: params.apiKey,
                    source: "byok",
                    model,
                  },
                  query: rawQuery,
                  scope: "all",
                  timeoutMs: 3_000,
                  fetchImpl,
                });
              },
            });
            if (result.found && result.ref) sourcesUsed.add(result.ref);
            if (Array.isArray(result.sources)) {
              for (const s of result.sources.slice(0, 3)) {
                if (s.ref) sourcesUsed.add(s.ref);
              }
            }
            messages.push({
              role: "tool",
              tool_call_id: callId,
              content: JSON.stringify(result),
            });
          } else {
            messages.push({
              role: "tool",
              tool_call_id: callId,
              content: JSON.stringify({ found: false, reason: "unsupported_tool" }),
            });
          }
        }
        continue;
      }

      const answer = typeof msg["content"] === "string" ? msg["content"].trim() : "";
      if (!answer) {
        if (params.testMode) {
          return {
            ok: true,
            answer: "OK",
            model,
            sourcesUsed: [],
          };
        }
        return {
          ok: false,
          status: 502,
          code: "openai_empty",
          message: "OpenAI returned no answer text.",
        };
      }
      return {
        ok: true,
        answer,
        model,
        sourcesUsed: Array.from(sourcesUsed),
      };
    }

    return {
      ok: false,
      status: 504,
      code: "openai_tool_loop_limit",
      message: "Verification exceeded maximum source lookup steps.",
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: 504,
      code: isAbort ? "openai_timeout" : "openai_network_error",
      message: isAbort ? "OpenAI request timed out." : "Failed to reach OpenAI API.",
    };
  } finally {
    clearTimeout(timer);
  }
}
