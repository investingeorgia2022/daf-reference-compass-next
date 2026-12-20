import {
  Behavior,
  FunctionResponseScheduling,
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from "@google/genai/web";
import {
  LOOKUP_DAF_SOURCE_TOOL_DECLARATION,
  LOOKUP_DAF_SOURCE_TOOL_NAME,
  NAVIGATE_TO_SOURCE_TOOL_DECLARATION,
  NAVIGATE_TO_SOURCE_TOOL_NAME,
  SET_RABBI_STATE_TOOL_DECLARATION,
  SET_RABBI_STATE_TOOL_NAME,
  buildRabbiSystemInstruction,
  normalizeChavrutaLang,
} from "../features/chavruta/chavrutaPrompt";
import { validateNavigateSourceArgs } from "../features/chavruta/sourceNavigation";
import {
  CHAVRUTA_DEFAULT_LIVE_MODEL,
  CHAVRUTA_LIVE_MODEL_OPTIONS,
  CHAVRUTA_VOICE_OPTIONS,
  RABBI_STATES,
  type ChavrutaVoiceName,
  type RabbiState,
} from "../features/chavruta/chavrutaTypes";

export const CHAVRUTA_LIVE_WS_PATH = "/api/chavruta/live-ws";

const ALLOWED_VOICES = new Set<string>(CHAVRUTA_VOICE_OPTIONS.map((v) => v.id));
const ALLOWED_MODELS = new Set<string>(CHAVRUTA_LIVE_MODEL_OPTIONS.map((m) => m.id));
const ALLOWED_RABBI_STATES = new Set<string>(RABBI_STATES);
const ALLOWED_VIDEO_MIMES = new Set<string>(["image/jpeg", "image/png"]);

const MAX_CLIENT_MESSAGE_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BASE64_LEN = 1_000_000;
const MAX_VIDEO_BASE64_LEN = 1_500_000;
const MAX_REALTIME_TEXT_LEN = 4_000;
const MAX_CLIENT_TEXT_LEN = 96_000;
const MAX_PENDING_MESSAGES = 32;
const LOOKUP_TOOL_TIMEOUT_MS = 3_000;

const SET_RABBI_STATE_DECLARATION: FunctionDeclaration = {
  name: SET_RABBI_STATE_TOOL_DECLARATION.name,
  behavior: Behavior.NON_BLOCKING,
  description: SET_RABBI_STATE_TOOL_DECLARATION.description,
  parameters: {
    type: Type.OBJECT,
    properties: {
      state: {
        type: Type.STRING,
        description: SET_RABBI_STATE_TOOL_DECLARATION.parameters.properties.state.description,
        enum: [...SET_RABBI_STATE_TOOL_DECLARATION.parameters.properties.state.enum],
      },
    },
    required: [...SET_RABBI_STATE_TOOL_DECLARATION.parameters.required],
  },
};

export const NAVIGATE_TO_SOURCE_DECLARATION: FunctionDeclaration = {
  name: NAVIGATE_TO_SOURCE_TOOL_DECLARATION.name,
  behavior: Behavior.NON_BLOCKING,
  description: NAVIGATE_TO_SOURCE_TOOL_DECLARATION.description,
  parameters: {
    type: Type.OBJECT,
    properties: {
      ref: {
        type: Type.STRING,
        description: NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.ref.description,
      },
      kind: {
        type: Type.STRING,
        description: NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.kind.description,
        enum: [...NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.kind.enum],
      },
      mode: {
        type: Type.STRING,
        description: NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.mode.description,
        enum: [...NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.mode.enum],
      },
    },
    required: [...NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.required],
  },
};

export const LOOKUP_DAF_SOURCE_DECLARATION: FunctionDeclaration = {
  name: LOOKUP_DAF_SOURCE_TOOL_DECLARATION.name,
  behavior: Behavior.NON_BLOCKING,
  description: LOOKUP_DAF_SOURCE_TOOL_DECLARATION.description,
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        description: LOOKUP_DAF_SOURCE_TOOL_DECLARATION.parameters.properties.category.description,
        enum: [...LOOKUP_DAF_SOURCE_TOOL_DECLARATION.parameters.properties.category.enum],
      },
      query: {
        type: Type.STRING,
        description: LOOKUP_DAF_SOURCE_TOOL_DECLARATION.parameters.properties.query.description,
      },
    },
    required: [...LOOKUP_DAF_SOURCE_TOOL_DECLARATION.parameters.required],
  },
};

export interface LiveToolCallItem {
  id?: string | undefined;
  name?: string | undefined;
  args?: Record<string, unknown> | undefined;
}

export function processLiveToolCalls(
  functionCalls: readonly LiveToolCallItem[],
  emitClientEvent: (payload: Record<string, unknown>) => void,
) {
  return functionCalls.map((call) => {
    const isRabbiState = call.name === SET_RABBI_STATE_TOOL_NAME;
    const isNavigateSource = call.name === NAVIGATE_TO_SOURCE_TOOL_NAME;

    if (isRabbiState) {
      const requested = call.args?.["state"];
      if (isValidRabbiState(requested)) {
        emitClientEvent({ type: "rabbi_state", state: requested });
      }
      return {
        ...(call.id !== undefined ? { id: call.id } : {}),
        ...(call.name !== undefined ? { name: call.name } : {}),
        response: { result: "ok" },
        scheduling: FunctionResponseScheduling.SILENT,
      };
    }

    if (isNavigateSource) {
      const validated = validateNavigateSourceArgs(call.args);
      if (validated.ok) {
        emitClientEvent({
          type: "navigate_to_source",
          ref: validated.normalizedRef,
          kind: validated.kind,
          mode: validated.mode,
        });
        return {
          ...(call.id !== undefined ? { id: call.id } : {}),
          ...(call.name !== undefined ? { name: call.name } : {}),
          response: { result: "ok", ref: validated.normalizedRef },
          scheduling: FunctionResponseScheduling.SILENT,
        };
      }
      return {
        ...(call.id !== undefined ? { id: call.id } : {}),
        ...(call.name !== undefined ? { name: call.name } : {}),
        response: { result: "rejected", reason: validated.reason },
        scheduling: FunctionResponseScheduling.SILENT,
      };
    }

    return {
      ...(call.id !== undefined ? { id: call.id } : {}),
      ...(call.name !== undefined ? { name: call.name } : {}),
      response: { result: "ok" },
    };
  });
}

// Module-scope Live API client cached by resolved server API key (v1beta required for BidiGenerateContent).
let cachedLiveKey = "";
let cachedLiveAi: GoogleGenAI | null = null;

function getLiveAiClient(apiKey: string): GoogleGenAI {
  if (cachedLiveAi && cachedLiveKey === apiKey) {
    return cachedLiveAi;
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
  cachedLiveKey = apiKey;
  cachedLiveAi = client;
  return client;
}

export interface LiveBridgeClientSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(handler: (raw: string) => void): void;
  onClose(handler: () => void): void;
}

export interface LiveBridgeOptions {
  voice?: string | null | undefined;
  model?: string | null | undefined;
  lang?: string | null | undefined;
  apiKeyOverride?: string | null | undefined;
}

type ClientInboundMessage =
  | { type: "audio"; data: string }
  | { type: "audio_end" }
  | { type: "video"; data: string; mimeType?: string }
  | { type: "text_realtime"; text: string }
  | { type: "client_text"; text: string }
  | { type: "tool_response"; id: string; name: string; response: Record<string, unknown> }
  | { type: "close" };

const EXPLICIT_ALLOWED_WS_ORIGINS = new Set<string>([
  "https://daf.linguavision.net",
  "https://www.daf.linguavision.net",
]);

function isLocalhostOrigin(parsedOrigin: URL): boolean {
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return false;
  }
  const host = parsedOrigin.hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

export function isAllowedWsOrigin(
  origin: string | null | undefined,
  host: string | null | undefined,
  forwardedHost?: string | null | undefined,
): boolean {
  if (!origin) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  const originHost = parsedOrigin.host.toLowerCase();
  if (!originHost) return false;

  if (EXPLICIT_ALLOWED_WS_ORIGINS.has(parsedOrigin.origin.toLowerCase())) {
    return true;
  }
  if (isLocalhostOrigin(parsedOrigin)) {
    return true;
  }

  const candidates = [forwardedHost, host]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

  if (candidates.length === 0) return false;
  return candidates.includes(originHost);
}

export type WsCloseCategory =
  | "normal"
  | "going_away"
  | "policy_or_idle_timeout"
  | "internal_or_quota_error"
  | "rate_limited"
  | "origin_rejected"
  | "abnormal";

export function sanitizeWsDiagnosticReason(raw: unknown, maxLen = 180): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/(AIza[0-9A-Za-z_-]{8,})/g, "[redacted_key]")
    .replace(/([?&](?:key|access_token|token|api_?key)=)[^&\s"'<>]+/gi, "$1[redacted]")
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function classifyWsCloseCode(code: number, reason = ""): WsCloseCategory {
  if (code === 429 || /\b429\b|rate.?limit|quota|RESOURCE_EXHAUSTED/i.test(reason)) {
    return "rate_limited";
  }
  if (code === 1000) return "normal";
  if (code === 1001) return "going_away";
  if (code === 1008) return "policy_or_idle_timeout";
  if (code === 1011) return "internal_or_quota_error";
  return "abnormal";
}

function extractSafeOriginHost(origin: string | null | undefined): string {
  if (!origin) return "none";
  try {
    return new URL(origin).host.toLowerCase().slice(0, 120) || "invalid";
  } catch {
    return "invalid";
  }
}

export function logWsOriginRejection(origin: string | null | undefined): void {
  console.warn(
    JSON.stringify({
      scope: "chavruta-live-ws",
      event: "origin_rejected",
      category: "origin_rejected",
      code: 403,
      originHost: extractSafeOriginHost(origin),
    }),
  );
}

function logWsUpstreamEvent(
  level: "warn" | "error",
  payload: {
    event: "missing_api_key" | "upstream_error" | "upstream_close" | "upstream_connect_failed";
    code: number;
    model: string;
    voice: string;
    lang: string;
    reason?: string;
  },
): void {
  const safeReason = sanitizeWsDiagnosticReason(payload.reason);
  const category = classifyWsCloseCode(payload.code, safeReason);
  const line = JSON.stringify({
    scope: "chavruta-live-ws",
    event: payload.event,
    category,
    code: payload.code,
    model: payload.model,
    voice: payload.voice,
    lang: payload.lang,
    ...(safeReason ? { reason: safeReason } : {}),
  });
  if (level === "error") {
    console.error(line);
  } else {
    console.warn(line);
  }
}

function isValidRabbiState(value: unknown): value is RabbiState {
  return typeof value === "string" && ALLOWED_RABBI_STATES.has(value);
}

function resolveVoice(raw: string | null | undefined): ChavrutaVoiceName {
  const clean = (raw ?? "").trim();
  if (ALLOWED_VOICES.has(clean)) {
    return clean as ChavrutaVoiceName;
  }
  return "Orus";
}

function resolveModel(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim();
  if (ALLOWED_MODELS.has(clean)) {
    return clean;
  }
  return CHAVRUTA_DEFAULT_LIVE_MODEL;
}

function parseClientMessage(raw: string): ClientInboundMessage | null {
  if (raw.length > MAX_CLIENT_MESSAGE_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const type = obj["type"];

  if (type === "audio") {
    const data = obj["data"];
    if (typeof data !== "string" || !data || data.length > MAX_AUDIO_BASE64_LEN) return null;
    return { type: "audio", data };
  }
  if (type === "audio_end") {
    return { type: "audio_end" };
  }
  if (type === "video") {
    const data = obj["data"];
    if (typeof data !== "string" || !data || data.length > MAX_VIDEO_BASE64_LEN) return null;
    const rawMime = typeof obj["mimeType"] === "string" ? obj["mimeType"].trim().toLowerCase() : "";
    const mimeType = ALLOWED_VIDEO_MIMES.has(rawMime) ? rawMime : "image/jpeg";
    return { type: "video", data, mimeType };
  }
  if (type === "text_realtime") {
    const text = obj["text"];
    if (typeof text !== "string" || !text.trim() || text.length > MAX_REALTIME_TEXT_LEN) {
      return null;
    }
    return { type: "text_realtime", text: text.trim() };
  }
  if (type === "client_text") {
    const text = obj["text"];
    if (typeof text !== "string" || !text.trim() || text.length > MAX_CLIENT_TEXT_LEN) {
      return null;
    }
    return { type: "client_text", text: text.trim() };
  }
  if (type === "tool_response") {
    const id = obj["id"];
    const name = obj["name"];
    const response = obj["response"];
    if (
      typeof id !== "string" ||
      !id.trim() ||
      id.length > 160 ||
      name !== LOOKUP_DAF_SOURCE_TOOL_NAME ||
      !response ||
      typeof response !== "object" ||
      Array.isArray(response)
    ) {
      return null;
    }
    return {
      type: "tool_response",
      id: id.trim(),
      name,
      response: response as Record<string, unknown>,
    };
  }
  if (type === "close") {
    return { type: "close" };
  }
  return null;
}

function safeSendJson(client: LiveBridgeClientSocket, payload: Record<string, unknown>): void {
  try {
    client.send(JSON.stringify(payload));
  } catch {
    // Client socket may already be closed
  }
}

export function attachChavrutaLiveBridge(
  client: LiveBridgeClientSocket,
  options: LiveBridgeOptions = {},
): void {
  const apiKey = (
    options.apiKeyOverride ??
    (typeof process !== "undefined" ? process.env["GEMINI_API_KEY"] : undefined) ??
    ""
  ).trim();

  if (!apiKey) {
    logWsUpstreamEvent("error", {
      event: "missing_api_key",
      code: 1011,
      model: resolveModel(options.model),
      voice: resolveVoice(options.voice),
      lang: normalizeChavrutaLang(options.lang),
      reason: "missing_gemini_api_key",
    });
    safeSendJson(client, {
      type: "error",
      code: "missing_gemini_api_key",
      message: "Gemini API key is not configured on the server. Check Settings > Secrets.",
    });
    client.close(1011, "missing_gemini_api_key");
    return;
  }

  const voiceName = resolveVoice(options.voice);
  const modelName = resolveModel(options.model);
  const activeLang = normalizeChavrutaLang(options.lang);
  const liveAi = getLiveAiClient(apiKey);

  let closed = false;
  let session: Session | null = null;
  const pendingMessages: ClientInboundMessage[] = [];
  const pendingLookups = new Map<string, ReturnType<typeof setTimeout>>();

  const clearPendingLookups = () => {
    for (const timer of pendingLookups.values()) {
      clearTimeout(timer);
    }
    pendingLookups.clear();
  };

  const closeUpstream = () => {
    clearPendingLookups();
    const active = session;
    session = null;
    if (active) {
      try {
        active.close();
      } catch {
        // Ignore close errors
      }
    }
  };

  const forwardToGemini = (msg: ClientInboundMessage, activeSession: Session) => {
    try {
      switch (msg.type) {
        case "audio":
          activeSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
          break;
        case "audio_end":
          activeSession.sendRealtimeInput({ audioStreamEnd: true });
          break;
        case "video":
          activeSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: msg.mimeType ?? "image/jpeg" },
          });
          break;
        case "text_realtime":
          activeSession.sendRealtimeInput({ text: msg.text });
          break;
        case "client_text":
          activeSession.sendClientContent({
            turns: [{ role: "user", parts: [{ text: msg.text }] }],
            turnComplete: true,
          });
          break;
        case "tool_response": {
          const timer = pendingLookups.get(msg.id);
          if (timer !== undefined) {
            clearTimeout(timer);
            pendingLookups.delete(msg.id);
          }
          activeSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.id,
                name: msg.name,
                response: msg.response,
              },
            ],
          });
          break;
        }
        case "close":
          closed = true;
          closeUpstream();
          client.close(1000, "client_closed");
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to forward message to Live API.";
      safeSendJson(client, { type: "error", message });
    }
  };

  client.onMessage((raw) => {
    if (closed) return;
    const msg = parseClientMessage(raw);
    if (!msg) return;
    if (msg.type === "close") {
      closed = true;
      closeUpstream();
      client.close(1000, "client_closed");
      return;
    }
    if (!session) {
      if (pendingMessages.length < MAX_PENDING_MESSAGES) {
        pendingMessages.push(msg);
      }
      return;
    }
    forwardToGemini(msg, session);
  });

  client.onClose(() => {
    closed = true;
    pendingMessages.length = 0;
    closeUpstream();
  });

  const handleGeminiMessage = (message: LiveServerMessage) => {
    if (closed) return;

    if (message.goAway) {
      safeSendJson(client, {
        type: "go_away",
        ...(message.goAway.timeLeft ? { timeLeft: message.goAway.timeLeft } : {}),
      });
    }

    if (message.toolCall?.functionCalls?.length) {
      const allCalls = message.toolCall.functionCalls as readonly LiveToolCallItem[];
      const syncCalls = allCalls.filter((c) => c.name !== LOOKUP_DAF_SOURCE_TOOL_NAME);
      const lookupCalls = allCalls.filter((c) => c.name === LOOKUP_DAF_SOURCE_TOOL_NAME);

      if (syncCalls.length > 0) {
        const responses = processLiveToolCalls(syncCalls, (payload) => safeSendJson(client, payload));
        try {
          session?.sendToolResponse({ functionResponses: responses });
        } catch {
          // Ignore if session closed mid-response
        }
      }

      for (const call of lookupCalls) {
        const callId =
          typeof call.id === "string" && call.id.trim()
            ? call.id.trim()
            : `lookup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const category = typeof call.args?.["category"] === "string" ? call.args["category"] : "all";
        const query = typeof call.args?.["query"] === "string" ? call.args["query"] : "";
        safeSendJson(client, {
          type: "lookup_daf_source",
          id: callId,
          category,
          ...(query ? { query } : {}),
        });
        const timer = setTimeout(() => {
          pendingLookups.delete(callId);
          if (closed || !session) return;
          try {
            session.sendToolResponse({
              functionResponses: [
                {
                  id: callId,
                  name: LOOKUP_DAF_SOURCE_TOOL_NAME,
                  response: { found: false, reason: "client_lookup_timeout" },
                },
              ],
            });
          } catch {
            // Ignore closed session
          }
        }, LOOKUP_TOOL_TIMEOUT_MS);
        pendingLookups.set(callId, timer);
      }
    }

    const content = message.serverContent;
    if (!content) return;

    if (content.interrupted) {
      safeSendJson(client, { type: "interrupted" });
    }

    if (content.inputTranscription?.text) {
      safeSendJson(client, {
        type: "input_transcription",
        text: content.inputTranscription.text,
      });
    }

    if (content.outputTranscription?.text) {
      safeSendJson(client, {
        type: "output_transcription",
        text: content.outputTranscription.text,
      });
    }

    if (!content.interrupted) {
      const parts = content.modelTurn?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          safeSendJson(client, { type: "audio", data: part.inlineData.data });
        }
      }
    }

    if (content.turnComplete) {
      safeSendJson(client, { type: "turn_complete" });
    }
  };

  void liveAi.live
    .connect({
      model: modelName,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: buildRabbiSystemInstruction(activeLang),
        tools: [
          {
            functionDeclarations: [
              SET_RABBI_STATE_DECLARATION,
              NAVIGATE_TO_SOURCE_DECLARATION,
              LOOKUP_DAF_SOURCE_DECLARATION,
            ],
          },
        ],
      },
      callbacks: {
        onopen: () => {
          if (closed) return;
          safeSendJson(client, { type: "ready" });
        },
        onmessage: handleGeminiMessage,
        onerror: (err: ErrorEvent) => {
          const safeMsg = sanitizeWsDiagnosticReason(err.message) || "unknown_error";
          const detectedCode = /\b429\b|rate.?limit|quota|RESOURCE_EXHAUSTED/i.test(safeMsg)
            ? 429
            : 1011;
          logWsUpstreamEvent("error", {
            event: "upstream_error",
            code: detectedCode,
            model: modelName,
            voice: voiceName,
            lang: activeLang,
            reason: safeMsg,
          });
          if (closed) return;
          safeSendJson(client, {
            type: "error",
            message: safeMsg !== "unknown_error" ? safeMsg : "Live connection error on server.",
          });
        },
        onclose: (event: CloseEvent) => {
          const code = event.code || 1000;
          const safeReason = sanitizeWsDiagnosticReason(event.reason);
          if (code !== 1000) {
            logWsUpstreamEvent(code === 1011 ? "error" : "warn", {
              event: "upstream_close",
              code,
              model: modelName,
              voice: voiceName,
              lang: activeLang,
              reason: safeReason,
            });
          }
          session = null;
          if (closed) return;
          closed = true;
          safeSendJson(client, {
            type: "closed",
            code,
            reason: safeReason,
          });
          client.close(
            code >= 1000 && code <= 4999 && code !== 1005 && code !== 1006 && code !== 1015
              ? code
              : 1000,
            safeReason || "upstream_closed",
          );
        },
      },
    })
    .then((connected) => {
      if (closed) {
        try {
          connected.close();
        } catch {
          // ignore
        }
        return;
      }
      session = connected;
      while (pendingMessages.length > 0 && !closed) {
        const next = pendingMessages.shift();
        if (next) forwardToGemini(next, connected);
      }
    })
    .catch((err) => {
      const safeMessage =
        sanitizeWsDiagnosticReason(
          err instanceof Error ? err.message : "Failed to open Gemini Live session on server.",
        ) || "Failed to open Gemini Live session on server.";
      const detectedCode = /\b429\b|rate.?limit|quota|RESOURCE_EXHAUSTED/i.test(safeMessage)
        ? 429
        : 1011;
      logWsUpstreamEvent("error", {
        event: "upstream_connect_failed",
        code: detectedCode,
        model: modelName,
        voice: voiceName,
        lang: activeLang,
        reason: safeMessage,
      });
      if (closed) return;
      closed = true;
      safeSendJson(client, { type: "error", message: safeMessage });
      client.close(1011, "live_connect_failed");
    });
}
