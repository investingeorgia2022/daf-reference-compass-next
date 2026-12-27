import { GoogleGenAI } from "@google/genai";
import { createFileRoute } from "@tanstack/react-router";
import {
  GeminiBusyError,
  GeminiKeyError,
  geminiGenerateJson,
  isAllowByokEnabled,
  isAllowedRequestOrigin,
  modelChain,
  readUserGemini,
  resolveGeminiKey,
  type GeminiKeySource,
  type UserGemini,
} from "@/server/geminiRouter";
import { lookupSefariaTranslationContext } from "@/server/sefariaTranslationContext";
import {
  BASE_SYSTEM,
  MissingAiConfigError,
  parseJson,
  readJsonBody,
  str,
} from "@/server/talmudAi";
import {
  ConcurrencyLimiter,
  InFlightDeduper,
  QueueSaturatedError,
  TtlLruCache,
  UpstreamTimeoutError,
  buildTranslateCacheKey,
  extractHttpStatus,
  isTransientUpstreamError,
  withRetryAndFallback,
} from "@/server/translateResilience";

export const TRANSLATE_SERVER_MODELS = ["gemini-helium", "gemini-4-hydrogen"] as const;

const TRANSLATE_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    translation: {
      type: "string",
      description:
        "Faithful, fluent translation only — no notes, headers, markdown fences, or meta-commentary.",
    },
  },
  required: ["translation"],
} as const;

const SCHOLAR_TRANSLATE_SYSTEM =
  `${BASE_SYSTEM}\n\n` +
  "SPECIALIZED TRANSLATION RULES (Talmud, Mishnah, Rashi, Tosafot, Perush Chavruta, Tanakh & Commentaries):\n" +
  "- Produce clear, natural, idiomatic, grammatically flawless literary Georgian (or Hebrew when targetLang is Hebrew). Translation only — no intro phrases, labels, or commentary.\n" +
  "- Use natural Georgian word order, case endings, and Georgian quotation marks („...“). NEVER produce choppy or incomprehensible literal word-by-word calques from Hebrew/Aramaic.\n" +
  "- Canonical Georgian Talmudic style example:\n" +
  "  Source: רבן גמליאל אומר: בשבעה במרחשון שואלים את הגשמים.\n" +
  "  Translation: რაბან გამლიელი ამბობს: „მარხეშვანის თვის მეშვიდე დღეს იწყებენ წვიმების თხოვნას.“\n" +
  "- Pay special attention to Mishnaic/Talmudic idioms and rabbinic abbreviations and translate them naturally (e.g., שואלים/שואלין את הגשמים = იწყებენ წვიმების თხოვნას / ითხოვენ წვიმებს — NEVER „წვიმებს ეკითხებიან“; מזכירין גבורות גשמים = იხსენიებენ წვიმების ძლიერებას; כדכתיב = როგორც წერია; ת\"ל = ამას გვასწავლის თორა / ნათქვამია; ד\"ה = სიტყვებზე / სათაურით; ת\"ר = ჩვენმა ბრძენებმა გვასწავლეს; ה\"ג = ასეა სწორი წაკითხვა; וכו' = და ა.შ.; פ\"ק = პირველ თავში; ר\"מ = რაბი მეირი; ר\"ג = რაბან გამლიელი; מ\"מ = მაინც / ყოველ შემთხვევაში; מנ\"ל = საიდან ვიცით).\n" +
  "- Translate biblical book names accurately into Georgian (e.g., בראשית = ბერეშითი, שמות = შემოთი, ויקרא = ვაიკრა, במדבר = ბამიდბარი, דברים = დვარიმი (მეორე რჯული), תהילים = თეჰილიმი (ფსალმუნები), ישעיה = იეშაიას წიგნი).\n" +
  "- NEVER invent bizarre pseudo-Greek/Latin transliterations or nonsensical word-by-word calques. Translate common Hebrew/Aramaic nouns and verbs accurately by their Talmudic/Mishnaic meaning in context (for example: שיבולים/שיבולות = თავთავები; מלילות = თავთავების წვერები; מולל בידו = ხელით სრესს/ფშვნის; וקטפת = და დაკრიფავ; קשין = ნამჯა/ჩალა/ღეროები).\n" +
  "- When sefariaVerifiedHebrew or sefariaEnglishHint is provided, use it to resolve abbreviated, truncated, or OCR-damaged characters in hebrewOriginal while remaining faithful to the exact passage being displayed.\n" +
  "- Output strictly the translation text with no Hebrew/English filler sentences unless keeping a standard canonical proper name or concise term in standard Georgian transliteration.";

const ALLOWED_SOURCE_LANGS = new Set(["auto", "iw", "he", "en", "ka", "ru", "fr", "es", "de"]);
const ALLOWED_TARGET_LANGS = new Set(["ka", "iw", "he", "en", "ru", "fr", "es", "de"]);

const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours warm cache
const AI_ATTEMPT_TIMEOUT_MS = 16_000;
const GOOGLE_PROXY_TIMEOUT_MS = 8_000;

const translateCache = new TtlLruCache<CachedTranslationEntry>({
  maxEntries: 300,
  ttlMs: CACHE_TTL_MS,
});
const aiLimiter = new ConcurrencyLimiter({ maxConcurrent: 3, maxQueue: 12, waitTimeoutMs: 8_000 });
const googleLimiter = new ConcurrencyLimiter({
  maxConcurrent: 3,
  maxQueue: 12,
  waitTimeoutMs: 6_000,
});
const inFlightDeduper = new InFlightDeduper<AiTranslateOutcome>();

interface CachedTranslationEntry {
  translation: string;
  provider: "ai" | "google";
  usedSefariaContext?: boolean;
  model?: string;
}

interface AiTranslateOutcome {
  translation: string;
  model: string;
  usedSefariaContext: boolean;
}

function normalizeGoogleLang(raw: string, allowed: Set<string>, fallback: string): string {
  const code = raw.trim().toLowerCase();
  if (!allowed.has(code)) return fallback;
  return code === "he" ? "iw" : code;
}

function splitIntoChunks(text: string, maxLen = 1350): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    let end = Math.min(cursor + maxLen, trimmed.length);
    if (end < trimmed.length) {
      const slice = trimmed.slice(cursor, end);
      const breakIdx = Math.max(
        slice.lastIndexOf("\n"),
        slice.lastIndexOf(". "),
        slice.lastIndexOf(": "),
        slice.lastIndexOf(" "),
      );
      if (breakIdx > Math.floor(maxLen * 0.5)) {
        end = cursor + breakIdx + 1;
      }
    }
    const piece = trimmed.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
  }
  return chunks;
}

async function translateViaGoogleServer(
  text: string,
  sourceLang: string,
  targetLang: string,
): Promise<string> {
  const sl = normalizeGoogleLang(sourceLang, ALLOWED_SOURCE_LANGS, "auto");
  const tl = normalizeGoogleLang(targetLang, ALLOWED_TARGET_LANGS, "ka");
  const chunks = splitIntoChunks(text, 1350);
  if (chunks.length === 0) return "";

  const translatedParts: string[] = [];
  for (const chunk of chunks) {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", sl);
    url.searchParams.set("tl", tl);
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", chunk);

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(GOOGLE_PROXY_TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = new Error(`google_translate_http_${res.status}`) as Error & { status: number };
      err.status = res.status;
      throw err;
    }
    const data = (await res.json()) as unknown;
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const joined = data[0]
        .map((part: unknown) => (Array.isArray(part) ? String(part[0] || "") : ""))
        .join("");
      if (joined) translatedParts.push(joined);
    }
  }
  return translatedParts.join(" ").replace(/\s{2,}/g, " ").trim();
}

function buildUserModelScope(user: UserGemini | null): string {
  if (!user) {
    return `server:${TRANSLATE_SERVER_MODELS.join(">")}`;
  }
  return `user:${modelChain(user, "deep").join(">")}`;
}

function jsonWithHeaders(
  payload: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function translateErrorResponse(err: unknown, source: GeminiKeySource = "system"): Response {
  if (err instanceof GeminiKeyError) {
    if (source === "byok") {
      const code = err.status === 403 ? "byok_forbidden" : "byok_invalid_key";
      const message =
        err.status === 403
          ? "Your Gemini API key does not have permission for this request."
          : "Your Gemini API key was rejected as invalid.";
      return jsonWithHeaders(
        { error: "byok_key_error", code, source: "byok", message, translation: "" },
        err.status,
      );
    }
    return jsonWithHeaders({ error: "invalid_gemini_key" }, err.status);
  }
  if (err instanceof MissingAiConfigError) {
    return jsonWithHeaders(
      { error: "ai_unavailable", code: "missing_gemini_api_key" },
      503,
      { "Retry-After": "60" },
    );
  }
  if (err instanceof QueueSaturatedError) {
    return jsonWithHeaders(
      { error: "rate_limited", code: "queue_busy", translation: "" },
      429,
      { "Retry-After": String(err.retryAfterSeconds) },
    );
  }
  if (err instanceof UpstreamTimeoutError) {
    return jsonWithHeaders(
      { error: "ai_unavailable", code: "upstream_timeout", translation: "" },
      503,
      { "Retry-After": String(err.retryAfterSeconds) },
    );
  }
  if (err instanceof GeminiBusyError) {
    const status = err.status === 429 ? 429 : 503;
    if (source === "byok" && status === 429) {
      return jsonWithHeaders(
        {
          error: "byok_quota_exceeded",
          code: "byok_quota_exceeded",
          source: "byok",
          message: "Your Gemini API key hit its quota or rate limit.",
          translation: "",
        },
        429,
        { "Retry-After": "30" },
      );
    }
    return jsonWithHeaders(
      { error: "gemini_busy", busy: true, translation: "" },
      status,
      { "Retry-After": status === 429 ? "10" : "15" },
    );
  }
  const status = extractHttpStatus(err);
  if (source === "byok" && (status === 401 || status === 403)) {
    return jsonWithHeaders(
      {
        error: "byok_key_error",
        code: status === 403 ? "byok_forbidden" : "byok_invalid_key",
        source: "byok",
        message: "Your Gemini API key failed authentication or lacks permission.",
        translation: "",
      },
      status,
    );
  }
  if (status === 429 || status === 503) {
    if (source === "byok" && status === 429) {
      return jsonWithHeaders(
        {
          error: "byok_quota_exceeded",
          code: "byok_quota_exceeded",
          source: "byok",
          message: "Your Gemini API key hit its quota or rate limit.",
          translation: "",
        },
        429,
        { "Retry-After": "30" },
      );
    }
    return jsonWithHeaders(
      { error: "ai_unavailable", code: `status_${status}`, translation: "" },
      status,
      { "Retry-After": status === 429 ? "10" : "15" },
    );
  }
  if (status === 402) {
    return jsonWithHeaders(
      { error: "ai_unavailable", code: "status_402", translation: "" },
      402,
      { "Retry-After": "60" },
    );
  }
  if (isTransientUpstreamError(err)) {
    return jsonWithHeaders(
      { error: "ai_unavailable", code: "transient_upstream", translation: "" },
      503,
      { "Retry-After": "15" },
    );
  }
  console.error("translate-professional error", err instanceof Error ? err.name : "unknown_error");
  return jsonWithHeaders({ error: "server_error", translation: "" }, 500);
}

function getInteractionsGeminiClient(apiKey: string): GoogleGenAI {
  const cleanKey = apiKey.trim();
  if (!cleanKey) throw new MissingAiConfigError();
  return new GoogleGenAI({
    apiKey: cleanKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function runServerAiTranslate(
  prompt: string,
  user: UserGemini | null,
  usedSefariaContext: boolean,
  systemApiKey?: string,
): Promise<AiTranslateOutcome> {
  if (user) {
    // User-supplied key uses the stronger deep tier chain on the user's single key (never rotates system keys).
    const models = modelChain(user, "deep");
    let usedModel = models[0] || "";
    const translation = await withRetryAndFallback<string>({
      models,
      maxRetriesPerModel: 1,
      maxTotalAttempts: 3,
      attemptTimeoutMs: AI_ATTEMPT_TIMEOUT_MS,
      baseBackoffMs: 300,
      maxBackoffMs: 1800,
      isValid: (text) => text.trim().length > 0,
      attemptFn: async (model) => {
        usedModel = model;
        const raw = await geminiGenerateJson(
          { key: user.key, mode: "fixed", fixedModel: model, complexModel: user.complexModel },
          "deep",
          SCHOLAR_TRANSLATE_SYSTEM,
          prompt,
        );
        const parsed = parseJson(raw);
        return typeof parsed["translation"] === "string" ? parsed["translation"].trim() : "";
      },
    });
    return { translation, model: usedModel, usedSefariaContext };
  }

  // Server project key: use modern Interactions API with gemini-helium primary and gemini-4-hydrogen fallback.
  const ai = getInteractionsGeminiClient(systemApiKey || process.env["GEMINI_API_KEY"] || "");
  const models: string[] = [...TRANSLATE_SERVER_MODELS];
  let usedModel: string = TRANSLATE_SERVER_MODELS[0];
  const translation = await withRetryAndFallback<string>({
    models,
    maxRetriesPerModel: 1,
    maxTotalAttempts: 3,
    attemptTimeoutMs: AI_ATTEMPT_TIMEOUT_MS,
    baseBackoffMs: 350,
    maxBackoffMs: 2000,
    isValid: (text) => text.trim().length > 0,
    attemptFn: async (model) => {
      usedModel = model;
      const interaction = await ai.interactions.create({
        model,
        system_instruction: SCHOLAR_TRANSLATE_SYSTEM,
        input: prompt,
        store: false,
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: TRANSLATE_RESPONSE_SCHEMA,
        },
      });
      const parsed = parseJson(interaction.output_text ?? "");
      return typeof parsed["translation"] === "string" ? parsed["translation"].trim() : "";
    },
  });
  return { translation, model: usedModel, usedSefariaContext };
}

export const Route = createFileRoute("/api/talmud/translate-professional")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const body = (await readJsonBody(request)) as Record<string, unknown>;
        const hebrewOriginal = str(body["hebrewOriginal"], 6000);
        const englishHint = str(body["text"], 6000);
        const sectionType = str(body["sectionType"], 40);
        const tractate = str(body["tractate"], 100);
        const daf = str(body["daf"], 20);
        const headingHe = str(body["headingHe"], 180);
        const forceRefresh = body["forceRefresh"] === true;

        if (body["provider"] === "google") {
          const text = englishHint || hebrewOriginal;
          if (!text.trim()) {
            return jsonWithHeaders({ translation: "", provider: "google" }, 200);
          }
          const sl = normalizeGoogleLang(str(body["sourceLang"], 10) || "auto", ALLOWED_SOURCE_LANGS, "auto");
          const tl = normalizeGoogleLang(str(body["targetLang"], 10) || "ka", ALLOWED_TARGET_LANGS, "ka");
          const cacheKey = buildTranslateCacheKey({
            provider: "google",
            hebrewOriginal: "",
            englishHint: text,
            sourceLang: sl,
            targetLang: tl,
            sectionType,
            modelScope: "google-gtx",
          });

          if (!forceRefresh) {
            const cached = translateCache.get(cacheKey);
            if (cached !== undefined) {
              return jsonWithHeaders(
                { translation: cached.translation, provider: "google" },
                200,
                { "X-Translate-Cache": "HIT" },
              );
            }
          }

          try {
            const { promise, deduped } = inFlightDeduper.run(cacheKey, async () => {
              const translated = await googleLimiter.run(() =>
                translateViaGoogleServer(text, sl, tl),
              );
              return { translation: translated, model: "google-gtx", usedSefariaContext: false };
            });
            const outcome = await promise;
            if (outcome.translation) {
              translateCache.set(cacheKey, {
                translation: outcome.translation,
                provider: "google",
              });
            }
            return jsonWithHeaders(
              { translation: outcome.translation, provider: "google" },
              200,
              { "X-Translate-Cache": deduped ? "DEDUPED" : "MISS" },
            );
          } catch (err) {
            if (err instanceof QueueSaturatedError) {
              return jsonWithHeaders(
                { unavailable: true, translation: "", provider: "google" },
                429,
                { "Retry-After": String(err.retryAfterSeconds) },
              );
            }
            return jsonWithHeaders(
              { unavailable: true, translation: "", provider: "google" },
              200,
            );
          }
        }

        if (!hebrewOriginal.trim() && !englishHint.trim()) {
          return jsonWithHeaders({ translation: "", provider: "ai" }, 200);
        }

        const allowByok = isAllowByokEnabled();
        const resolvedKey = resolveGeminiKey(request, process.env["GEMINI_API_KEY"], allowByok);

        if (resolvedKey.source === "byok" && !isAllowedRequestOrigin(request)) {
          return jsonWithHeaders(
            { error: "origin_forbidden", code: "origin_forbidden", translation: "" },
            403,
          );
        }

        if (resolvedKey.source === "none") {
          return translateErrorResponse(new MissingAiConfigError(), "none");
        }

        const user = resolvedKey.source === "byok" ? readUserGemini(request, allowByok) : null;
        const targetLang = str(body["targetLang"], 5) === "he" ? "he" : "ka";
        const targetName = targetLang === "he" ? "Hebrew" : "Georgian";
        const cacheKey = buildTranslateCacheKey({
          provider: "ai",
          hebrewOriginal,
          englishHint,
          sourceLang: "auto",
          targetLang,
          sectionType,
          modelScope: `${buildUserModelScope(user)}:prompt-v2:${tractate.trim().toLowerCase()}:${daf.trim().toLowerCase()}:${headingHe.trim()}`,
        });

        if (!forceRefresh) {
          const cached = translateCache.get(cacheKey);
          if (cached !== undefined && cached.provider === "ai") {
            return jsonWithHeaders(
              {
                translation: cached.translation,
                provider: "ai",
                usedSefariaContext: Boolean(cached.usedSefariaContext),
                ...(cached.model ? { model: cached.model } : {}),
              },
              200,
              { "X-Translate-Cache": "HIT" },
            );
          }
        }

        try {
          const execute = async (): Promise<AiTranslateOutcome> => {
            // Enrich Hebrew/Rashi/Tosafot OCR snippets with verified Sefaria context when English hint is absent.
            let sefariaVerifiedHebrew = "";
            let sefariaEnglishHint = "";
            let sefariaRef = "";
            const hasSubstantialEnglishHint = /[A-Za-z]{4,}/.test(englishHint) && englishHint.length >= 24;
            if (
              !hasSubstantialEnglishHint &&
              hebrewOriginal &&
              tractate &&
              daf &&
              (sectionType === "rashi" ||
                sectionType === "tosafot" ||
                sectionType === "gemara" ||
                sectionType === "mishnah" ||
                sectionType === "meforshim" ||
                sectionType === "chavruta")
            ) {
              const ctx = await lookupSefariaTranslationContext({
                tractate,
                daf,
                sectionType,
                hebrewOriginal,
                headingHe,
              });
              if (ctx) {
                sefariaRef = ctx.ref;
                sefariaVerifiedHebrew = ctx.hebrewClean;
                sefariaEnglishHint = ctx.englishHint;
              }
            }

            const usedSefariaContext = Boolean(sefariaVerifiedHebrew || sefariaEnglishHint);
            const task =
              `Translate the Hebrew/Aramaic source accurately into fluent, faithful literary ${targetName}. ` +
              `Use any provided English hint or Sefaria verified context to expand abbreviations, restore missing citations, and avoid literal mistranslations or nonsense transliterations. ` +
              `Return ONLY the translation inside the JSON field "translation".`;

            const prompt = `${task}\n\nInput:\n${JSON.stringify({
              hebrewOriginal,
              englishHint,
              ...(headingHe ? { headingHe } : {}),
              ...(sefariaRef ? { sefariaRef } : {}),
              ...(sefariaVerifiedHebrew ? { sefariaVerifiedHebrew } : {}),
              ...(sefariaEnglishHint ? { sefariaEnglishHint } : {}),
              sectionType,
              tractate,
              daf,
            })}`;

            return await aiLimiter.run(() =>
              runServerAiTranslate(
                prompt,
                user,
                usedSefariaContext,
                resolvedKey.source === "system" ? resolvedKey.apiKey : undefined,
              ),
            );
          };

          const { promise, deduped } = forceRefresh
            ? { promise: execute(), deduped: false }
            : inFlightDeduper.run(cacheKey, execute);

          const outcome = await promise;
          if (outcome.translation) {
            translateCache.set(cacheKey, {
              translation: outcome.translation,
              provider: "ai",
              usedSefariaContext: outcome.usedSefariaContext,
              model: outcome.model,
            });
          }
          return jsonWithHeaders(
            {
              translation: outcome.translation,
              provider: "ai",
              usedSefariaContext: outcome.usedSefariaContext,
              ...(outcome.model ? { model: outcome.model } : {}),
            },
            200,
            { "X-Translate-Cache": deduped ? "DEDUPED" : "MISS" },
          );
        } catch (err) {
          return translateErrorResponse(err, resolvedKey.source);
        }
      },
    },
  },
});
