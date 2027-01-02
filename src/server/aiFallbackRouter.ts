export type AiRouterProviderId =
  "gemini" | "groq" | "cerebras" | "openrouter" | "mistral" | "requesty" | "edenai" | "cloudflare";

export interface AiRouterEnvLike {
  [key: string]: unknown;
}

export interface AiRouterMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiProviderAttempt {
  providerId: AiRouterProviderId;
  providerName: string;
  model: string;
  status: "ok" | "skipped" | "failed";
  httpStatus?: number | undefined;
  reason?: string | undefined;
  latencyMs: number;
}

export interface AiProviderHealthItem {
  providerId: AiRouterProviderId | "cohere";
  providerName: string;
  role: "primary" | "fallback" | "reranker";
  priority: number;
  model: string;
  configured: boolean;
  requiredEnvVars: readonly string[];
  reachable?: boolean | undefined;
  httpStatus?: number | undefined;
  latencyMs?: number | undefined;
  note?: string | undefined;
}

export interface AiFallbackSuccessResult {
  ok: true;
  answer: string;
  providerId: AiRouterProviderId;
  providerName: string;
  modelUsed: string;
  fallbackCount: number;
  latencyMs: number;
  attempts: AiProviderAttempt[];
}

export interface AiFallbackErrorResult {
  ok: false;
  error: string;
  message: string;
  fallbackCount: number;
  attempts: AiProviderAttempt[];
}

export type AiFallbackResult = AiFallbackSuccessResult | AiFallbackErrorResult;

export interface AiProviderSpec {
  id: AiRouterProviderId;
  name: string;
  priority: number;
  baseUrl: string;
  probeUrl: string;
  defaultModel: string;
  requiredEnvVars: readonly string[];
  buildEndpoint: (
    env?: AiRouterEnvLike,
  ) => { url: string; probeUrl: string; apiKey: string } | null;
  extraHeaders?: Record<string, string>;
}

export const DEFAULT_HALAKHA_SYSTEM_INSTRUCTION = [
  "You are a knowledgeable, respectful Halakha and Torah study assistant.",
  "Answer clearly, accurately, and concisely in the exact language the user asked in (Georgian, Hebrew, or English).",
  "When citing sources (Tanakh, Mishnah, Talmud Bavli/Yerushalmi, Rashi, Tosafot, Rambam, Tur, Shulchan Aruch, Mishnah Berurah, etc.), cite only real, well-established sources and exact references you are confident in.",
  "Never fabricate quotations, tractate/daf numbers, simanim, seifim, or rabbinic opinions. If a citation or ruling is uncertain or subject to dispute (machloket), state that clearly and transparently.",
  "Keep tone warm, calm, and suitable for voice playback.",
].join(" ");

const DEFAULT_TIMEOUT_MS = 14_000;
const MIN_TIMEOUT_MS = 2_000;
const MAX_TIMEOUT_MS = 30_000;
const CF_ACCOUNT_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function mergeRuntimeEnv(requestEnv?: AiRouterEnvLike): AiRouterEnvLike {
  const g = globalThis as Record<string, unknown>;
  const cfGlobal =
    g["__env__"] && typeof g["__env__"] === "object" ? (g["__env__"] as AiRouterEnvLike) : {};
  const nodeEnv =
    typeof process !== "undefined" && process.env ? (process.env as AiRouterEnvLike) : {};
  return {
    ...nodeEnv,
    ...cfGlobal,
    ...(requestEnv ?? {}),
  };
}

export function readServerEnv(name: string, overrideEnv?: AiRouterEnvLike): string {
  const pick = (src: unknown): string => {
    if (!src || typeof src !== "object") return "";
    const raw = (src as Record<string, unknown>)[name];
    return typeof raw === "string" ? raw.trim() : "";
  };

  if (overrideEnv !== undefined) {
    return pick(overrideEnv);
  }

  const g = globalThis as Record<string, unknown>;
  const fromCfGlobal = pick(g["__env__"]);
  if (fromCfGlobal) return fromCfGlobal;

  if (typeof process !== "undefined" && process.env) {
    const fromProcess = pick(process.env);
    if (fromProcess) return fromProcess;
  }
  return "";
}

function resolveSimpleProvider(
  baseUrl: string,
  envVar: string,
  env?: AiRouterEnvLike,
  probeSuffix = "/models",
): { url: string; probeUrl: string; apiKey: string } | null {
  const apiKey = readServerEnv(envVar, env);
  if (!apiKey) return null;
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return {
    url: `${normalizedBase}/chat/completions`,
    probeUrl: `${normalizedBase}${probeSuffix}`,
    apiKey,
  };
}

/**
 * Exact 8-provider priority order for Halakha/Torah voice Q&A fallback routing.
 * Keys are read exclusively from server-side environment variables.
 */
export const AI_PROVIDER_SPECS: readonly AiProviderSpec[] = [
  {
    id: "gemini",
    name: "Gemini",
    priority: 1,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    probeUrl: "https://generativelanguage.googleapis.com/v1beta/openai/models",
    defaultModel: "gemini-3.5-flash-lite",
    requiredEnvVars: ["GEMINI_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider(
        "https://generativelanguage.googleapis.com/v1beta/openai/",
        "GEMINI_API_KEY",
        env,
      ),
  },
  {
    id: "groq",
    name: "Groq",
    priority: 2,
    baseUrl: "https://api.groq.com/openai/v1",
    probeUrl: "https://api.groq.com/openai/v1/models",
    defaultModel: "gpt-oss-120b",
    requiredEnvVars: ["GROQ_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://api.groq.com/openai/v1", "GROQ_API_KEY", env),
  },
  {
    id: "cerebras",
    name: "Cerebras",
    priority: 3,
    baseUrl: "https://api.cerebras.ai/v1",
    probeUrl: "https://api.cerebras.ai/v1/models",
    defaultModel: "gpt-oss-120b",
    requiredEnvVars: ["CEREBRAS_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://api.cerebras.ai/v1", "CEREBRAS_API_KEY", env),
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    priority: 4,
    baseUrl: "https://openrouter.ai/api/v1",
    probeUrl: "https://openrouter.ai/api/v1/models",
    defaultModel: "google/gemma-4-31b-it:free",
    requiredEnvVars: ["OPENROUTER_API_KEY"],
    extraHeaders: {
      "X-Title": "Talmud Bavli Halakha Voice Assistant",
    },
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://openrouter.ai/api/v1", "OPENROUTER_API_KEY", env),
  },
  {
    id: "mistral",
    name: "Mistral",
    priority: 5,
    baseUrl: "https://api.mistral.ai/v1",
    probeUrl: "https://api.mistral.ai/v1/models",
    defaultModel: "mistral-small-latest",
    requiredEnvVars: ["MISTRAL_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://api.mistral.ai/v1", "MISTRAL_API_KEY", env),
  },
  {
    id: "requesty",
    name: "Requesty",
    priority: 6,
    baseUrl: "https://router.requesty.ai/v1",
    probeUrl: "https://router.requesty.ai/v1/models",
    defaultModel: "openai/gpt-4o-mini",
    requiredEnvVars: ["REQUESTY_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://router.requesty.ai/v1", "REQUESTY_API_KEY", env),
  },
  {
    id: "edenai",
    name: "Eden AI",
    priority: 7,
    baseUrl: "https://api.edenai.run/v3",
    probeUrl: "https://api.edenai.run/v3/models",
    defaultModel: "openai/gpt-4o-mini",
    requiredEnvVars: ["EDENAI_API_KEY"],
    buildEndpoint: (env) =>
      resolveSimpleProvider("https://api.edenai.run/v3", "EDENAI_API_KEY", env),
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    priority: 8,
    baseUrl: "https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/v1",
    probeUrl:
      "https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/models/search",
    defaultModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    requiredEnvVars: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
    buildEndpoint: (env) => {
      const apiKey = readServerEnv("CLOUDFLARE_API_TOKEN", env);
      const accountId = readServerEnv("CLOUDFLARE_ACCOUNT_ID", env);
      if (!apiKey || !accountId || !CF_ACCOUNT_ID_RE.test(accountId)) return null;
      const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`;
      return {
        url: `${base}/chat/completions`,
        probeUrl: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search`,
        apiKey,
      };
    },
  },
];

function extractOpenAiContent(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const root = payload as Record<string, unknown>;
  const choices = Array.isArray(root["choices"]) ? root["choices"] : [];
  const first = choices[0];
  if (first && typeof first === "object") {
    const msg = (first as Record<string, unknown>)["message"];
    if (msg && typeof msg === "object") {
      const content = (msg as Record<string, unknown>)["content"];
      if (typeof content === "string") return content.trim();
      if (Array.isArray(content)) {
        return content
          .map((part) => {
            if (typeof part === "string") return part;
            if (
              part &&
              typeof part === "object" &&
              typeof (part as Record<string, unknown>)["text"] === "string"
            ) {
              return (part as Record<string, unknown>)["text"] as string;
            }
            return "";
          })
          .join("")
          .trim();
      }
    }
  }
  return "";
}

function classifyFailureReason(status: number): string {
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth_error";
  if (status >= 500) return "server_error";
  return `http_${status}`;
}

export interface AiProviderCandidate {
  providerId: AiRouterProviderId;
  model?: string | undefined;
}

export interface AskAiFallbackOptions {
  question?: string | undefined;
  messages?: AiRouterMessage[] | undefined;
  systemInstruction?: string | undefined;
  temperature?: number | undefined;
  maxTokens?: number | undefined;
  timeoutMs?: number | undefined;
  env?: AiRouterEnvLike | undefined;
  fetchFn?: typeof fetch | undefined;
  modelOverrides?: Partial<Record<AiRouterProviderId, string>> | undefined;
  providerCandidates?: ReadonlyArray<AiProviderCandidate> | undefined;
}

export async function askWithAiFallbackRouter(
  opts: AskAiFallbackOptions,
): Promise<AiFallbackResult> {
  const env = opts.env;
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = Math.min(
    MAX_TIMEOUT_MS,
    Math.max(MIN_TIMEOUT_MS, Math.round(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)),
  );
  const temperature = Math.min(1.5, Math.max(0, opts.temperature ?? 0.3));
  const maxTokens = Math.min(4096, Math.max(64, Math.round(opts.maxTokens ?? 1200)));
  const systemPrompt = (opts.systemInstruction || DEFAULT_HALAKHA_SYSTEM_INSTRUCTION).trim();

  const requestMessages: AiRouterMessage[] = [];
  if (systemPrompt) {
    requestMessages.push({ role: "system", content: systemPrompt });
  }
  if (Array.isArray(opts.messages) && opts.messages.length > 0) {
    for (const m of opts.messages.slice(-16)) {
      if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
      const content = typeof m.content === "string" ? m.content.trim().slice(0, 8000) : "";
      if (content) requestMessages.push({ role: m.role, content });
    }
  }
  const cleanQuestion =
    typeof opts.question === "string" ? opts.question.trim().slice(0, 4000) : "";
  if (cleanQuestion) {
    requestMessages.push({ role: "user", content: cleanQuestion });
  }

  if (!requestMessages.some((m) => m.role === "user")) {
    return {
      ok: false,
      error: "missing_question",
      message: "Please provide a question.",
      fallbackCount: 0,
      attempts: [],
    };
  }

  const specById = new Map<AiRouterProviderId, AiProviderSpec>(
    AI_PROVIDER_SPECS.map((s) => [s.id, s]),
  );
  const executionPlan: Array<{ spec: AiProviderSpec; explicitModel?: string | undefined }> = [];
  if (opts.providerCandidates && opts.providerCandidates.length > 0) {
    for (const candidate of opts.providerCandidates) {
      const spec = specById.get(candidate.providerId);
      if (!spec) continue;
      const explicitModel = candidate.model?.trim() || undefined;
      executionPlan.push(explicitModel ? { spec, explicitModel } : { spec });
    }
  } else {
    for (const spec of AI_PROVIDER_SPECS) {
      executionPlan.push({ spec });
    }
  }

  const attempts: AiProviderAttempt[] = [];
  let failedAttemptsCount = 0;

  for (const { spec, explicitModel } of executionPlan) {
    const endpoint = spec.buildEndpoint(env);
    const model = explicitModel || opts.modelOverrides?.[spec.id]?.trim() || spec.defaultModel;
    if (!endpoint) {
      // Missing API key / account ID: skip silently without counting as a runtime failure.
      attempts.push({
        providerId: spec.id,
        providerName: spec.name,
        model,
        status: "skipped",
        reason: "not_configured",
        latencyMs: 0,
      });
      continue;
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${endpoint.apiKey}`,
        ...(spec.extraHeaders ?? {}),
      };

      const res = await fetchFn(endpoint.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: requestMessages,
          temperature,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        const reason = classifyFailureReason(res.status);
        console.warn(
          `[ai-fallback-router] ${spec.name} failed (${res.status} ${reason}, ${latencyMs}ms) — falling back.`,
        );
        attempts.push({
          providerId: spec.id,
          providerName: spec.name,
          model,
          status: "failed",
          httpStatus: res.status,
          reason,
          latencyMs,
        });
        failedAttemptsCount += 1;
        continue;
      }

      let data: unknown;
      try {
        data = await res.json();
      } catch {
        console.warn(`[ai-fallback-router] ${spec.name} returned invalid JSON — falling back.`);
        attempts.push({
          providerId: spec.id,
          providerName: spec.name,
          model,
          status: "failed",
          httpStatus: res.status,
          reason: "invalid_json",
          latencyMs,
        });
        failedAttemptsCount += 1;
        continue;
      }

      const answer = extractOpenAiContent(data);
      if (!answer) {
        console.warn(`[ai-fallback-router] ${spec.name} returned empty answer — falling back.`);
        attempts.push({
          providerId: spec.id,
          providerName: spec.name,
          model,
          status: "failed",
          httpStatus: res.status,
          reason: "empty_response",
          latencyMs,
        });
        failedAttemptsCount += 1;
        continue;
      }

      const resolvedModel =
        data &&
        typeof data === "object" &&
        typeof (data as Record<string, unknown>)["model"] === "string" &&
        ((data as Record<string, unknown>)["model"] as string).trim()
          ? ((data as Record<string, unknown>)["model"] as string).trim()
          : model;

      attempts.push({
        providerId: spec.id,
        providerName: spec.name,
        model: resolvedModel,
        status: "ok",
        httpStatus: res.status,
        latencyMs,
      });

      return {
        ok: true,
        answer,
        providerId: spec.id,
        providerName: spec.name,
        modelUsed: resolvedModel,
        fallbackCount: failedAttemptsCount,
        latencyMs,
        attempts,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const isTimeout =
        (err instanceof Error && err.name === "AbortError") ||
        String(err).toLowerCase().includes("abort");
      const reason = isTimeout ? "timeout" : "network_error";
      console.warn(
        `[ai-fallback-router] ${spec.name} failed (${reason}, ${latencyMs}ms) — falling back.`,
      );
      attempts.push({
        providerId: spec.id,
        providerName: spec.name,
        model,
        status: "failed",
        reason,
        latencyMs,
      });
      failedAttemptsCount += 1;
    } finally {
      clearTimeout(timer);
    }
  }

  const anyConfigured = attempts.some((a) => a.status !== "skipped");
  return {
    ok: false,
    error: anyConfigured ? "all_providers_failed" : "no_providers_configured",
    message: anyConfigured
      ? "All configured AI providers failed or timed out."
      : "No AI provider API keys are configured in server environment variables.",
    fallbackCount: failedAttemptsCount,
    attempts,
  };
}

export interface CheckProvidersHealthOptions {
  probe?: boolean;
  timeoutMs?: number;
  env?: AiRouterEnvLike;
  fetchFn?: typeof fetch;
}

export async function checkProvidersHealth(opts?: CheckProvidersHealthOptions): Promise<{
  ok: true;
  checkedAt: string;
  configuredCount: number;
  totalChatProviders: number;
  cohereConfigured: boolean;
  providers: AiProviderHealthItem[];
}> {
  const env = opts?.env;
  const probe = opts?.probe === true;
  const fetchFn = opts?.fetchFn ?? fetch;
  const timeoutMs = Math.min(10_000, Math.max(2_000, Math.round(opts?.timeoutMs ?? 5_000)));

  const items: AiProviderHealthItem[] = await Promise.all(
    AI_PROVIDER_SPECS.map(async (spec): Promise<AiProviderHealthItem> => {
      const endpoint = spec.buildEndpoint(env);
      const baseItem: AiProviderHealthItem = {
        providerId: spec.id,
        providerName: spec.name,
        role: spec.priority === 1 ? "primary" : "fallback",
        priority: spec.priority,
        model: spec.defaultModel,
        configured: Boolean(endpoint),
        requiredEnvVars: spec.requiredEnvVars,
      };
      if (!endpoint || !probe) return baseItem;

      const startedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchFn(endpoint.probeUrl, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${endpoint.apiKey}`,
            ...(spec.extraHeaders ?? {}),
          },
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        // Treat 2xx as reachable; 401/403/429/5xx indicate reachability/auth/quota issues cleanly.
        const reachable = res.ok;
        return {
          ...baseItem,
          reachable,
          httpStatus: res.status,
          latencyMs,
          note: reachable ? "ok" : classifyFailureReason(res.status),
        };
      } catch (err) {
        const latencyMs = Date.now() - startedAt;
        const isTimeout =
          (err instanceof Error && err.name === "AbortError") ||
          String(err).toLowerCase().includes("abort");
        return {
          ...baseItem,
          reachable: false,
          latencyMs,
          note: isTimeout ? "timeout" : "network_error",
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  const cohereKey = readServerEnv("COHERE_API_KEY", env);
  const cohereItem: AiProviderHealthItem = {
    providerId: "cohere",
    providerName: "Cohere (RAG Reranker)",
    role: "reranker",
    priority: 9,
    model: "rerank-v3.5",
    configured: Boolean(cohereKey),
    requiredEnvVars: ["COHERE_API_KEY"],
  };

  if (cohereKey && probe) {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn("https://api.cohere.com/v1/models", {
        method: "GET",
        headers: { Authorization: `Bearer ${cohereKey}` },
        signal: controller.signal,
      });
      cohereItem.reachable = res.ok;
      cohereItem.httpStatus = res.status;
      cohereItem.latencyMs = Date.now() - startedAt;
      cohereItem.note = res.ok ? "ok" : classifyFailureReason(res.status);
    } catch (err) {
      cohereItem.reachable = false;
      cohereItem.latencyMs = Date.now() - startedAt;
      cohereItem.note =
        err instanceof Error && err.name === "AbortError" ? "timeout" : "network_error";
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    configuredCount: items.filter((i) => i.configured).length,
    totalChatProviders: items.length,
    cohereConfigured: Boolean(cohereKey),
    providers: [...items, cohereItem],
  };
}
