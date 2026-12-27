import {
  Behavior,
  FunctionResponseScheduling,
  GoogleGenAI,
  InteractionStatus,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from "@google/genai/web";
import {
  FOCUS_DAF_SECTION_TOOL_DECLARATION,
  FOCUS_DAF_SECTION_TOOL_NAME,
  LOOKUP_DAF_SOURCE_TOOL_DECLARATION,
  LOOKUP_DAF_SOURCE_TOOL_NAME,
  LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION,
  LOOKUP_SEFARIA_SOURCE_TOOL_NAME,
  NAVIGATE_TO_SOURCE_TOOL_DECLARATION,
  NAVIGATE_TO_SOURCE_TOOL_NAME,
  SET_RABBI_STATE_TOOL_DECLARATION,
  SET_RABBI_STATE_TOOL_NAME,
  SHOW_VISUAL_EXPLANATION_TOOL_DECLARATION,
  SHOW_VISUAL_EXPLANATION_TOOL_NAME,
  VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION,
  VERIFY_HEBREW_CALENDAR_TOOL_NAME,
  buildLevelSwitchPrompt,
  buildRabbiSystemInstruction,
  normalizeChavrutaLang,
} from "../features/chavruta/chavrutaPrompt";
import { validateDafFocusArgs } from "../features/chavruta/contextTextTypes";
import { validateNavigateSourceArgs } from "../features/chavruta/sourceNavigation";
import { validateVisualToolArgs } from "../features/chavruta/visualTypes";
import {
  buildCalendarFactBlockForQuery,
  detectFastDayRuleFromText,
  verifyHebrewDateWeekdays,
} from "./hebrewCalendarVerifier";
import {
  CHAVRUTA_DEFAULT_LIVE_MODEL,
  CHAVRUTA_LIVE_MODEL_OPTIONS,
  CHAVRUTA_VOICE_OPTIONS,
  RABBI_STATES,
  isValidChavrutaStudyLevel,
  normalizeChavrutaStudyLevel,
  type ChavrutaStudyLevel,
  type ChavrutaVoiceName,
  type RabbiState,
} from "../features/chavruta/chavrutaTypes";
import { readChavrutaEnv } from "./chavrutaRoomStore";

export const CHAVRUTA_LIVE_WS_PATH = "/api/chavruta/live-ws";

const ALLOWED_VOICES = new Set<string>(
  Array.isArray(CHAVRUTA_VOICE_OPTIONS) ? CHAVRUTA_VOICE_OPTIONS.map((v) => v.id) : []
);
const ALLOWED_MODELS = new Set<string>(
  Array.isArray(CHAVRUTA_LIVE_MODEL_OPTIONS) ? CHAVRUTA_LIVE_MODEL_OPTIONS.map((m) => m.id) : []
);
const ALLOWED_RABBI_STATES = new Set<string>(Array.isArray(RABBI_STATES) ? RABBI_STATES : []);
const ALLOWED_VIDEO_MIMES = new Set<string>(["image/jpeg", "image/png"]);

const MAX_CLIENT_MESSAGE_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BASE64_LEN = 1_000_000;
const MAX_VIDEO_BASE64_LEN = 1_500_000;
const MAX_REALTIME_TEXT_LEN = 4_000;
const MAX_CLIENT_TEXT_LEN = 96_000;
const MAX_SILENT_CONTEXT_LEN = 36_000;
const MAX_PENDING_MESSAGES = 32;
const LOOKUP_TOOL_TIMEOUT_MS = 3_000;
const SEFARIA_LOOKUP_TIMEOUT_MS = 5_000;
const SEFARIA_CACHE_TTL_MS = 5 * 60 * 1000;
const SEFARIA_CACHE_MAX_ENTRIES = 80;
const SEFARIA_TEXTS_BASE = "https://www.sefaria.org/api/texts/";
const SEFARIA_SEARCH_URL = "https://www.sefaria.org/api/search-wrapper";

type ToolDeclarationShape = {
  readonly name: string;
  readonly description: string;
  readonly parameters: {
    readonly properties: Record<
      string,
      { readonly type?: string; readonly description: string; readonly enum?: readonly string[] }
    >;
    readonly required: readonly string[];
  };
};

function toNonBlockingFunctionDeclaration(
  decl: ToolDeclarationShape | undefined,
  fallbackName: string
): FunctionDeclaration | null {
  if (!decl || typeof decl !== "object" || !decl.name || !decl.parameters) {
    console.warn(`[chavruta-live] Skipping unavailable tool declaration: ${fallbackName}`);
    return null;
  }
  const properties: Record<string, { type: Type; description: string; enum?: string[] }> = {};
  for (const [key, prop] of Object.entries(decl.parameters.properties ?? {})) {
    if (!prop) continue;
    const mappedType =
      prop.type === "NUMBER"
        ? Type.NUMBER
        : prop.type === "BOOLEAN"
          ? Type.BOOLEAN
          : Type.STRING;
    properties[key] = {
      type: mappedType,
      description: prop.description,
      ...(Array.isArray(prop.enum) ? { enum: [...prop.enum] } : {}),
    };
  }
  return {
    name: decl.name,
    behavior: Behavior.NON_BLOCKING,
    description: decl.description,
    parameters: {
      type: Type.OBJECT,
      properties,
      required: [...(decl.parameters.required ?? [])],
    },
  };
}

function getSafeDeclaration(
  decl: ToolDeclarationShape | undefined,
  fallbackName: string
): FunctionDeclaration {
  return (
    toNonBlockingFunctionDeclaration(decl, fallbackName) ?? {
      name: fallbackName,
      behavior: Behavior.NON_BLOCKING,
      description: `Tool ${fallbackName} is currently unavailable.`,
      parameters: { type: Type.OBJECT, properties: {}, required: [] },
    }
  );
}

export function buildLiveFunctionDeclarations(): FunctionDeclaration[] {
  const specs: Array<[ToolDeclarationShape | undefined, string]> = [
    [SET_RABBI_STATE_TOOL_DECLARATION, "set_rabbi_state"],
    [NAVIGATE_TO_SOURCE_TOOL_DECLARATION, "navigate_to_source"],
    [FOCUS_DAF_SECTION_TOOL_DECLARATION, "focus_daf_section"],
    [SHOW_VISUAL_EXPLANATION_TOOL_DECLARATION, "show_visual_explanation"],
    [LOOKUP_DAF_SOURCE_TOOL_DECLARATION, "lookup_daf_source"],
    [LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION, "lookup_sefaria_source"],
    [VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION, "verify_hebrew_calendar"],
  ];
  const out: FunctionDeclaration[] = [];
  for (const [spec, fallbackName] of specs) {
    const built = toNonBlockingFunctionDeclaration(spec, fallbackName);
    if (built) out.push(built);
  }
  return out;
}

export const NAVIGATE_TO_SOURCE_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  NAVIGATE_TO_SOURCE_TOOL_DECLARATION,
  "navigate_to_source"
);

export const LOOKUP_DAF_SOURCE_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  LOOKUP_DAF_SOURCE_TOOL_DECLARATION,
  "lookup_daf_source"
);

export const LOOKUP_SEFARIA_SOURCE_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION,
  "lookup_sefaria_source"
);

export const VERIFY_HEBREW_CALENDAR_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION,
  "verify_hebrew_calendar"
);

export const FOCUS_DAF_SECTION_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  FOCUS_DAF_SECTION_TOOL_DECLARATION,
  "focus_daf_section"
);

export const SHOW_VISUAL_EXPLANATION_DECLARATION: FunctionDeclaration = getSafeDeclaration(
  SHOW_VISUAL_EXPLANATION_TOOL_DECLARATION,
  "show_visual_explanation"
);

export function shouldEnableLiveThinking(modelName: string): boolean {
  return modelName === "gemini-4-live";
}

export interface SefariaLookupResult {
  found: boolean;
  ref?: string;
  heRef?: string;
  textHe?: string;
  textEn?: string;
  sources?: Array<{ ref: string; heRef?: string; snippet?: string }>;
  reason?: string;
}

const sefariaLookupCache = new Map<string, { expiresAt: number; value: SefariaLookupResult }>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

function stripHtmlAndCollapse(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function flattenSefariaTextField(value: unknown, maxChars: number): string {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (parts.join(" ").length >= maxChars) return;
    if (typeof node === "string") {
      const clean = stripHtmlAndCollapse(node);
      if (clean) parts.push(clean);
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        walk(child);
        if (parts.join(" ").length >= maxChars) break;
      }
    }
  };
  walk(value);
  const joined = parts.join(" ").trim();
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars).trimEnd()}…`;
}

function sanitizeSefariaInput(raw: unknown, maxLen = 200): string {
  if (typeof raw !== "string") return "";
  let stripped = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    stripped += code <= 0x1f || code === 0x7f ? " " : raw[i];
  }
  const cleaned = stripped.replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length > maxLen) return "";
  if (/^(?:https?|javascript|data|file):/i.test(cleaned)) return "";
  if (/https?:\/\//i.test(cleaned)) return "";
  return cleaned;
}

function setSefariaCache(key: string, value: SefariaLookupResult): void {
  if (sefariaLookupCache.size >= SEFARIA_CACHE_MAX_ENTRIES) {
    const oldestKey = sefariaLookupCache.keys().next().value;
    if (typeof oldestKey === "string") sefariaLookupCache.delete(oldestKey);
  }
  sefariaLookupCache.set(key, { expiresAt: Date.now() + SEFARIA_CACHE_TTL_MS, value });
}

export async function lookupSefariaSourceServer(
  args: Record<string, unknown> | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<SefariaLookupResult> {
  const refInput = sanitizeSefariaInput(args?.["ref"], 180);
  const queryInput = sanitizeSefariaInput(args?.["query"], 200);
  const rawMax = typeof args?.["maxChars"] === "number" ? args["maxChars"] : 4000;
  const maxChars = Math.min(8000, Math.max(500, Math.round(rawMax || 4000)));

  if (!refInput && !queryInput) {
    return { found: false, reason: "missing_ref_or_query" };
  }

  const cacheKey = `${refInput.toLowerCase()}||${queryInput.toLowerCase()}||${maxChars}`;
  const cached = sefariaLookupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEFARIA_LOOKUP_TIMEOUT_MS);

  const fetchTextByRef = async (refStr: string): Promise<SefariaLookupResult | null> => {
    // Sefaria URL refs use dot-separated section levels (e.g. 263.10),
    // even though human citations commonly use colons (263:10).
    const sefariaRefPath = refStr.trim().replace(/\s+(?=\d+[ab]?(?::\d+)*(?:-\d+[ab]?(?::\d+)*)?$)/, ".").replace(/\s+/g, "_").replace(/:(?=\d)/g, ".");\n    const normalizedPath = encodeURIComponent(sefariaRefPath);
    const targetUrl = `${SEFARIA_TEXTS_BASE}${normalizedPath}?context=0&pad=0`;
    const res = await fetchImpl(targetUrl, {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "aistudio-build" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    if (!data || typeof data !== "object" || data["error"]) return null;
    const textHe = flattenSefariaTextField(data["he"], maxChars);
    const textEn = flattenSefariaTextField(data["text"], maxChars);
    if (!textHe && !textEn) return null;
    return {
      found: true,
      ref: typeof data["ref"] === "string" ? data["ref"] : refStr,
      ...(typeof data["heRef"] === "string" ? { heRef: data["heRef"] } : {}),
      ...(textHe ? { textHe } : {}),
      ...(textEn ? { textEn } : {}),
    };
  };

  try {
    if (refInput) {
      const direct = await fetchTextByRef(refInput);
      if (direct) {
        setSefariaCache(cacheKey, direct);
        return direct;
      }
      // An exact-reference lookup must fail closed. Searching the failed ref as
      // free text can return an unrelated top hit, which must never become evidence.
      if (!queryInput) {
        const miss: SefariaLookupResult = { found: false, reason: "source_not_found" };
        setSefariaCache(cacheKey, miss);
        return miss;
      }
    }

    const searchPhrase = queryInput;
    if (!searchPhrase) {
      return { found: false, reason: "source_not_found" };
    }

    const searchRes = await fetchImpl(SEFARIA_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "aistudio-build",
      },
      body: JSON.stringify({
        query: searchPhrase,
        type: "text",
        size: 8,
        source_proj: true,
      }),
      signal: controller.signal,
    });
    if (!searchRes.ok) {
      return { found: false, reason: `sefaria_search_status_${searchRes.status}` };
    }

    const searchJson = (await searchRes.json()) as Record<string, unknown>;
    const hitsWrapper = searchJson?.["hits"] as Record<string, unknown> | undefined;
    const rawHits = Array.isArray(hitsWrapper?.["hits"]) ? hitsWrapper["hits"] : [];
    const sources: Array<{ ref: string; heRef?: string; snippet?: string }> = [];

    for (const hit of rawHits) {
      if (!hit || typeof hit !== "object") continue;
      const h = hit as Record<string, unknown>;
      const src = h["_source"] as Record<string, unknown> | undefined;
      const refVal = typeof src?.["ref"] === "string" ? src["ref"].trim() : "";
      if (!refVal) continue;
      const heRefVal = typeof src?.["heRef"] === "string" ? src["heRef"].trim() : "";
      const highlight = h["highlight"] as Record<string, unknown> | undefined;
      const exactArr = Array.isArray(highlight?.["exact"]) ? highlight["exact"] : [];
      const naiveArr = Array.isArray(highlight?.["naive_lemmatizer"])
        ? highlight["naive_lemmatizer"]
        : [];
      const snippetRaw =
        typeof exactArr[0] === "string"
          ? exactArr[0]
          : typeof naiveArr[0] === "string"
            ? naiveArr[0]
            : "";
      const snippet = snippetRaw ? stripHtmlAndCollapse(snippetRaw).slice(0, 600) : "";
      sources.push({
        ref: refVal,
        ...(heRefVal ? { heRef: heRefVal } : {}),
        ...(snippet ? { snippet } : {}),
      });
    }

    if (sources.length === 0) {
      const miss: SefariaLookupResult = { found: false, reason: "no_matching_sefaria_source" };
      setSefariaCache(cacheKey, miss);
      return miss;
    }

    const topText = await fetchTextByRef(sources[0]!.ref).catch(() => null);
    const result: SefariaLookupResult = topText
      ? { ...topText, sources }
      : { found: true, ref: sources[0]!.ref, sources };
    setSefariaCache(cacheKey, result);
    return result;
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return { found: false, reason: isAbort ? "sefaria_lookup_timeout" : "sefaria_lookup_error" };
  } finally {
    clearTimeout(timeout);
  }
}

export interface LiveToolCallItem {
  id?: string | undefined;
  name?: string | undefined;
  args?: Record<string, unknown> | undefined;
}

export interface ProcessLiveToolCallsOptions {
  omitScheduling?: boolean;
}

export function processLiveToolCalls(
  functionCalls: readonly LiveToolCallItem[],
  emitClientEvent: (payload: Record<string, unknown>) => void,
  options?: ProcessLiveToolCallsOptions,
) {
  const omitScheduling = options?.omitScheduling === true;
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
        ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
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
          ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
        };
      }
      return {
        ...(call.id !== undefined ? { id: call.id } : {}),
        ...(call.name !== undefined ? { name: call.name } : {}),
        response: { result: "rejected", reason: validated.reason },
        ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
      };
    }

    if (call.name === FOCUS_DAF_SECTION_TOOL_NAME) {
      const validated = validateDafFocusArgs(call.args);
      if (validated.ok) {
        emitClientEvent({
          type: "focus_daf_section",
          category: validated.category,
          ...(validated.query ? { query: validated.query } : {}),
          ...(validated.label ? { label: validated.label } : {}),
          action: validated.action,
        });
        return {
          ...(call.id !== undefined ? { id: call.id } : {}),
          ...(call.name !== undefined ? { name: call.name } : {}),
          response: { result: "ok", category: validated.category, action: validated.action },
          ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
        };
      }
      return {
        ...(call.id !== undefined ? { id: call.id } : {}),
        ...(call.name !== undefined ? { name: call.name } : {}),
        response: { result: "rejected", reason: validated.reason },
        ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
      };
    }

    if (call.name === SHOW_VISUAL_EXPLANATION_TOOL_NAME) {
      const validated = validateVisualToolArgs(call.args);
      if (validated.ok) {
        emitClientEvent({
          type: "visual_explanation",
          kind: validated.kind,
          mode: validated.mode,
          topic: validated.topic,
          prompt: validated.prompt,
        });
        return {
          ...(call.id !== undefined ? { id: call.id } : {}),
          ...(call.name !== undefined ? { name: call.name } : {}),
          response: {
            result: "ok",
            kind: validated.kind,
            mode: validated.mode,
            topic: validated.topic,
          },
          ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
        };
      }
      return {
        ...(call.id !== undefined ? { id: call.id } : {}),
        ...(call.name !== undefined ? { name: call.name } : {}),
        response: { result: "rejected", reason: validated.reason },
        ...(!omitScheduling ? { scheduling: FunctionResponseScheduling.SILENT } : {}),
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
  level?: string | null | undefined;
  apiKeyOverride?: string | null | undefined;
}

type ClientInboundMessage =
  | { type: "audio"; data: string }
  | { type: "audio_end" }
  | { type: "video"; data: string; mimeType?: string }
  | { type: "text_realtime"; text: string }
  | { type: "client_text"; text: string }
  | { type: "silent_context"; text: string }
  | { type: "update_level"; level: ChavrutaStudyLevel }
  | { type: "tool_response"; id: string; name: string; response: Record<string, unknown> }
  | { type: "close" };

const EXPLICIT_ALLOWED_WS_ORIGINS = new Set<string>([
  "https://daf.linguavision.net",
  "https://www.daf.linguavision.net",
]);

function readConfiguredAllowedWsOrigins(overrideEnv?: unknown): Set<string> {
  const out = new Set<string>(EXPLICIT_ALLOWED_WS_ORIGINS);
  const raw = [
    readChavrutaEnv("CHAVRUTA_ALLOWED_ORIGINS", overrideEnv),
    readChavrutaEnv("ALLOWED_ORIGINS", overrideEnv),
  ]
    .filter((v) => v.length > 0)
    .join(",");
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        out.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed configured origins
    }
  }
  return out;
}

function normalizeHostCandidate(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "";
  try {
    const u = new URL(`https://${clean}`);
    return u.host.toLowerCase();
  } catch {
    return clean;
  }
}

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
  overrideEnv?: unknown,
): boolean {
  if (!origin) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();
  if (!originHost) return false;

  if (readConfiguredAllowedWsOrigins(overrideEnv).has(parsedOrigin.origin.toLowerCase())) {
    return true;
  }
  if (isLocalhostOrigin(parsedOrigin)) {
    return true;
  }

  const candidates = [forwardedHost, host]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .flatMap((v) => v.split(","))
    .map(normalizeHostCandidate)
    .filter(Boolean);

  if (candidates.length === 0) return false;
  if (candidates.includes(originHost)) return true;
  // Also tolerate reverse proxies stripping default ports (:443 / :80)
  const isDefaultPort =
    parsedOrigin.port === "" ||
    (parsedOrigin.protocol === "https:" && parsedOrigin.port === "443") ||
    (parsedOrigin.protocol === "http:" && parsedOrigin.port === "80");
  if (isDefaultPort && candidates.includes(originHostname)) {
    return true;
  }
  return false;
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
  if (type === "silent_context") {
    const text = obj["text"];
    if (typeof text !== "string" || !text.trim() || text.length > MAX_SILENT_CONTEXT_LEN) {
      return null;
    }
    return { type: "silent_context", text: text.trim() };
  }
  if (type === "update_level") {
    const rawLevel = obj["level"];
    if (!isValidChavrutaStudyLevel(rawLevel)) {
      return null;
    }
    return { type: "update_level", level: normalizeChavrutaStudyLevel(rawLevel) };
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
  const apiKey =
    options.apiKeyOverride?.trim() ||
    (typeof process !== "undefined" ? process.env["GEMINI_API_KEY"]?.trim() : "") ||
    "";

  if (!apiKey) {
    logWsUpstreamEvent("warn", {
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
  let activeLevel: ChavrutaStudyLevel = normalizeChavrutaStudyLevel(options.level);
  const thinkingEnabled = shouldEnableLiveThinking(modelName);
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
        case "client_text": {
          const calendarFact = buildCalendarFactBlockForQuery(msg.text);
          if (calendarFact) {
            safeSendJson(client, { type: "rabbi_state", state: "thinking" });
            const primaryRef = calendarFact.recommendedRefs[0];
            void (async () => {
              let sefariaExcerpt = "";
              if (primaryRef) {
                try {
                  const res = await Promise.race([
                    lookupSefariaSourceServer({ ref: primaryRef, maxChars: 2400 }),
                    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
                  ]);
                  if (res?.found && (res.textHe || res.textEn)) {
                    sefariaExcerpt = [
                      `\nPrimary Sefaria Excerpt (${res.ref || primaryRef}):`,
                      res.textHe ? `HE: ${res.textHe.slice(0, 1400)}` : "",
                      res.textEn ? `EN: ${res.textEn.slice(0, 1000)}` : "",
                    ]
                      .filter(Boolean)
                      .join("\n");
                  }
                } catch {
                  // Calendar verification block still applies even if Sefaria times out
                }
              }
              if (closed || !session) return;
              try {
                session.sendClientContent({
                  turns: [
                    {
                      role: "user",
                      parts: [
                        {
                          text: `${calendarFact.note}${sefariaExcerpt}\n\nUSER QUESTION:\n${msg.text}`,
                        },
                      ],
                    },
                  ],
                  turnComplete: true,
                });
              } catch {
                // Ignore if closed mid-lookup
              }
            })();
          } else {
            activeSession.sendClientContent({
              turns: [{ role: "user", parts: [{ text: msg.text }] }],
              turnComplete: true,
            });
          }
          break;
        }
        case "silent_context":
          activeSession.sendClientContent({
            turns: [{ role: "user", parts: [{ text: msg.text }] }],
            turnComplete: false,
          });
          safeSendJson(client, { type: "silent_context_ack" });
          break;
        case "update_level": {
          activeLevel = msg.level;
          const updatedInstruction = buildRabbiSystemInstruction(activeLang, activeLevel);
          let method: "context_update" | "client_content" = "client_content";
          const sessionWithContext = activeSession as Session & {
            sendContextUpdate?: (params: { systemInstruction: string }) => void;
          };
          if (thinkingEnabled && typeof sessionWithContext.sendContextUpdate === "function") {
            try {
              sessionWithContext.sendContextUpdate({ systemInstruction: updatedInstruction });
              method = "context_update";
            } catch {
              activeSession.sendClientContent({
                turns: [
                  {
                    role: "user",
                    parts: [{ text: buildLevelSwitchPrompt(activeLang, activeLevel) }],
                  },
                ],
                turnComplete: false,
              });
            }
          } else {
            activeSession.sendClientContent({
              turns: [
                {
                  role: "user",
                  parts: [{ text: buildLevelSwitchPrompt(activeLang, activeLevel) }],
                },
              ],
              turnComplete: false,
            });
          }
          safeSendJson(client, { type: "level_updated", level: activeLevel, method });
          break;
        }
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
      const syncCalls = allCalls.filter(
        (c) =>
          c.name !== LOOKUP_DAF_SOURCE_TOOL_NAME &&
          c.name !== LOOKUP_SEFARIA_SOURCE_TOOL_NAME &&
          c.name !== VERIFY_HEBREW_CALENDAR_TOOL_NAME,
      );
      const lookupCalls = allCalls.filter((c) => c.name === LOOKUP_DAF_SOURCE_TOOL_NAME);
      const sefariaCalls = allCalls.filter((c) => c.name === LOOKUP_SEFARIA_SOURCE_TOOL_NAME);
      const calendarCalls = allCalls.filter((c) => c.name === VERIFY_HEBREW_CALENDAR_TOOL_NAME);

      if (syncCalls.length > 0) {
        const responses = processLiveToolCalls(
          syncCalls,
          (payload) => safeSendJson(client, payload),
          { omitScheduling: thinkingEnabled },
        );
        try {
          session?.sendToolResponse({ functionResponses: responses });
        } catch {
          // Ignore if session closed mid-response
        }
      }

      if (calendarCalls.length > 0) {
        const calResponses = calendarCalls.map((call) => {
          const check = verifyHebrewDateWeekdays(call.args?.["month"], call.args?.["day"]);
          return {
            ...(call.id !== undefined ? { id: call.id } : {}),
            ...(call.name !== undefined ? { name: call.name } : {}),
            response: check as unknown as Record<string, unknown>,
          };
        });
        try {
          session?.sendToolResponse({ functionResponses: calResponses });
        } catch {
          // Ignore closed session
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

      for (const call of sefariaCalls) {
        const callId =
          typeof call.id === "string" && call.id.trim()
            ? call.id.trim()
            : `sefaria-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        safeSendJson(client, { type: "rabbi_state", state: "thinking" });
        const joinedHint = `${String(call.args?.["ref"] ?? "")} ${String(call.args?.["query"] ?? "")}`;
        const fastRule = detectFastDayRuleFromText(joinedHint);
        const calendarVerification = fastRule
          ? verifyHebrewDateWeekdays(fastRule.month, fastRule.day)
          : null;
        void lookupSefariaSourceServer(call.args).then((result) => {
          if (closed || !session) return;
          try {
            session.sendToolResponse({
              functionResponses: [
                {
                  id: callId,
                  name: LOOKUP_SEFARIA_SOURCE_TOOL_NAME,
                  response: {
                    ...(result as unknown as Record<string, unknown>),
                    ...(calendarVerification ? { calendarVerification } : {}),
                  },
                },
              ],
            });
          } catch {
            // Ignore closed session
          }
        });
      }
    }

    const content = message.serverContent;
    if (!content) return;

    const interactionStatus = content.interactionStatus;
    if (
      interactionStatus === InteractionStatus.IN_PROGRESS ||
      interactionStatus === InteractionStatus.REQUIRES_ACTION ||
      interactionStatus === InteractionStatus.IDLE
    ) {
      safeSendJson(client, { type: "interaction_status", status: interactionStatus });
    }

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
        ...(thinkingEnabled
          ? {
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.HIGH,
              },
            }
          : {}),
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: buildRabbiSystemInstruction(activeLang, activeLevel),
        tools: [
          {
            functionDeclarations: buildLiveFunctionDeclarations(),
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
