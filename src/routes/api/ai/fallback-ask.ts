import { createFileRoute } from "@tanstack/react-router";
import {
  DEFAULT_HALAKHA_SYSTEM_INSTRUCTION,
  askWithAiFallbackRouter,
  mergeRuntimeEnv,
  type AiRouterMessage,
  type AiRouterProviderId,
} from "@/server/aiFallbackRouter";
import {
  TIER_DEFINITIONS,
  buildProviderChainForTier,
  classifyHalakhaQuery,
  isAiModeSelection,
} from "@/server/aiTierClassifier";
import {
  buildGroundedHalakhaSystemPrompt,
  retrieveAndRerankHalakhaSources,
} from "@/server/rag/halakhaRag";
import {
  detectCalendarIntent,
  detectCalendarLang,
  formatCalendarAnswer,
  type CalendarLang,
} from "@/lib/hebrewCalendarHelper";
import { shouldAttachActiveDafContext } from "@/talmud/utils/kacunaVoiceCommands";
import { ensureChavrutaRuntimeEnv } from "@/server/chavrutaRoomStore";
import { isAllowedRequestOrigin } from "@/server/geminiRouter";

const ALLOWED_PROVIDER_IDS = new Set<AiRouterProviderId>([
  "gemini",
  "groq",
  "cerebras",
  "openrouter",
  "mistral",
  "requesty",
  "edenai",
  "cloudflare",
]);

export const Route = createFileRoute("/api/ai/fallback-ask")({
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

        const question =
          typeof body["question"] === "string" ? body["question"].trim().slice(0, 4000) : "";
        const systemInstruction =
          typeof body["systemInstruction"] === "string" && body["systemInstruction"].trim()
            ? body["systemInstruction"].trim().slice(0, 4000)
            : DEFAULT_HALAKHA_SYSTEM_INSTRUCTION;

        const messages: AiRouterMessage[] = [];
        if (Array.isArray(body["messages"])) {
          for (const raw of body["messages"].slice(-16)) {
            if (!raw || typeof raw !== "object") continue;
            const rec = raw as Record<string, unknown>;
            const role = rec["role"];
            const content =
              typeof rec["content"] === "string" ? rec["content"].trim().slice(0, 8000) : "";
            if ((role === "user" || role === "assistant") && content) {
              messages.push({ role, content });
            }
          }
        }

        const effectiveQuery =
          question || [...messages].reverse().find((m) => m.role === "user")?.content || "";

        if (!effectiveQuery) {
          return Response.json(
            { ok: false, error: "missing_question", message: "Please provide a question." },
            { status: 400 },
          );
        }

        const requestedMode = isAiModeSelection(body["mode"]) ? body["mode"] : "auto";
        const rawLang = typeof body["lang"] === "string" ? body["lang"].trim().toLowerCase() : "";
        const fallbackLang: CalendarLang = rawLang.startsWith("he")
          ? "he"
          : rawLang.startsWith("en")
            ? "en"
            : "ka";
        const rawUserLocation =
          body["userLocation"] && typeof body["userLocation"] === "object"
            ? (body["userLocation"] as Record<string, unknown>)
            : undefined;
        const timezone =
          typeof body["timezone"] === "string" && body["timezone"].trim()
            ? body["timezone"].trim().slice(0, 64)
            : typeof rawUserLocation?.["timezone"] === "string"
              ? rawUserLocation["timezone"].trim().slice(0, 64)
              : undefined;

        const rawDafCandidate =
          body["currentDaf"] && typeof body["currentDaf"] === "object"
            ? (body["currentDaf"] as Record<string, unknown>)
            : body["activeDaf"] && typeof body["activeDaf"] === "object"
              ? (body["activeDaf"] as Record<string, unknown>)
              : undefined;
        const sanitizedDaf =
          rawDafCandidate &&
          typeof rawDafCandidate["tractateId"] === "string" &&
          typeof rawDafCandidate["dafId"] === "string" &&
          rawDafCandidate["tractateId"].trim() &&
          rawDafCandidate["dafId"].trim()
            ? {
                tractateId: rawDafCandidate["tractateId"].trim().slice(0, 60),
                tractateKa:
                  typeof rawDafCandidate["tractateKa"] === "string"
                    ? rawDafCandidate["tractateKa"].trim().slice(0, 80)
                    : "",
                tractateHe:
                  typeof rawDafCandidate["tractateHe"] === "string"
                    ? rawDafCandidate["tractateHe"].trim().slice(0, 80)
                    : "",
                dafId: rawDafCandidate["dafId"].trim().slice(0, 20),
                excerpt:
                  typeof rawDafCandidate["excerpt"] === "string"
                    ? rawDafCandidate["excerpt"].trim().slice(0, 1800)
                    : "",
              }
            : undefined;

        // 0) Pre-RAG 0ms Hebrew Calendar / Date / Time / Shabbat / Holiday Guard.
        // Skips classifier LLM, Sefaria, local JSON seed, and Cohere reranking.
        // Only falls back to the LLM router if the calendar helper is unavailable.
        const calendarIntent =
          requestedMode === "auto" || requestedMode === "simple"
            ? detectCalendarIntent(effectiveQuery, { includeGeneralShabbatTimes: true })
            : null;
        if (calendarIntent) {
          const startedAt = Date.now();
          const detectedLang = detectCalendarLang(effectiveQuery, fallbackLang);
          const calAnswer = formatCalendarAnswer(calendarIntent, detectedLang, { timezone });
          if (calAnswer) {
            return Response.json(
              {
                ok: true,
                answer: calAnswer.answer,
                providerId: "hebrew-calendar",
                providerName: "Hebrew Calendar",
                modelUsed: "intl-he-ca-hebrew",
                fallbackCount: 0,
                latencyMs: Date.now() - startedAt,
                attempts: [],
                tier: "simple",
                tierLabel: "Calendar",
                tierReason: `Direct Hebrew calendar lookup (${calendarIntent})`,
                tierSource: "rule",
                needsRag: false,
                ragTopN: 0,
                searchQueryHe: "",
                sources: [],
                reranked: false,
                calendarResult: true,
                calendarSnapshot: calAnswer.snapshot,
                activeDafAttached: false,
              },
              {
                status: 200,
                headers: { "cache-control": "no-store" },
              },
            );
          }
        }

        const explicitTemperature =
          typeof body["temperature"] === "number" && Number.isFinite(body["temperature"])
            ? body["temperature"]
            : undefined;
        const explicitMaxTokens =
          typeof body["maxTokens"] === "number" && Number.isFinite(body["maxTokens"])
            ? body["maxTokens"]
            : undefined;
        const timeoutMs =
          typeof body["timeoutMs"] === "number" && Number.isFinite(body["timeoutMs"])
            ? body["timeoutMs"]
            : undefined;

        const modelOverrides: Partial<Record<AiRouterProviderId, string>> = {};
        if (
          body["modelOverrides"] &&
          typeof body["modelOverrides"] === "object" &&
          !Array.isArray(body["modelOverrides"])
        ) {
          for (const [k, v] of Object.entries(body["modelOverrides"] as Record<string, unknown>)) {
            if (
              ALLOWED_PROVIDER_IDS.has(k as AiRouterProviderId) &&
              typeof v === "string" &&
              /^[a-zA-Z0-9._/:@-]{2,120}$/.test(v.trim())
            ) {
              modelOverrides[k as AiRouterProviderId] = v.trim();
            }
          }
        }

        const runtimeEnv = mergeRuntimeEnv(requestEnv as Record<string, unknown>);

        // 1) Fast 5-tier classifier (rule check -> Groq/Gemini strict JSON -> heuristic fallback)
        const classification = await classifyHalakhaQuery({
          query: effectiveQuery,
          mode: requestedMode,
          env: runtimeEnv,
        });

        const tierDef = TIER_DEFINITIONS[classification.tier];
        const useRag = body["useRag"] !== false && classification.needsRag;

        // 2) Tier-aware RAG retrieval (Sefaria + local curated JSON) & Cohere reranking.
        // Automatically skipped inside halakhaRag.ts when needsRag is false or tier is "simple".
        const rag = await retrieveAndRerankHalakhaSources({
          query: effectiveQuery,
          searchQueryHe: classification.searchQueryHe,
          tier: classification.tier,
          needsRag: useRag,
          topN: classification.ragTopN,
          maxCandidates: Math.max(18, classification.ragTopN * 2),
          env: runtimeEnv,
        });

        // 3) Strict anti-hallucination system prompt grounding + scoped active Daf context.
        const attachActiveDaf = shouldAttachActiveDafContext({
          question: effectiveQuery,
          activeDaf: sanitizedDaf,
          tier: classification.tier,
          classifierRelevant:
            body["activeDafRelevant"] === true ||
            (Boolean(sanitizedDaf) &&
              classification.searchQueryHe
                .toLowerCase()
                .includes(sanitizedDaf!.tractateId.toLowerCase())),
        });
        const basePromptWithDaf =
          attachActiveDaf && sanitizedDaf
            ? `${systemInstruction}\n\nActive page context (relevant to this query): ${sanitizedDaf.tractateId} ${sanitizedDaf.dafId}${sanitizedDaf.excerpt ? `\nExcerpt:\n${sanitizedDaf.excerpt}` : ""}`
            : systemInstruction;
        const groundedSystemInstruction = useRag
          ? buildGroundedHalakhaSystemPrompt(basePromptWithDaf, rag.sources, classification.tier)
          : basePromptWithDaf;

        // 4) Tier-specific provider fallback chain & decoding parameters
        const providerCandidates = buildProviderChainForTier(classification.tier, runtimeEnv);
        const temperature =
          classification.tier === "source_lookup"
            ? (explicitTemperature ?? 0.1)
            : (explicitTemperature ?? tierDef.temperature);
        const maxTokens = explicitMaxTokens ?? tierDef.maxTokens;

        const result = await askWithAiFallbackRouter({
          question,
          messages,
          systemInstruction: groundedSystemInstruction,
          temperature,
          maxTokens,
          timeoutMs,
          env: runtimeEnv,
          modelOverrides,
          providerCandidates,
        });

        const tierMeta = {
          tier: classification.tier,
          tierLabel: tierDef.label,
          tierReason: classification.reason,
          tierSource: classification.source,
          needsRag: useRag,
          ragTopN: useRag ? classification.ragTopN : 0,
          searchQueryHe: classification.searchQueryHe,
          sources: rag.sources,
          reranked: rag.reranked,
          activeDafAttached: attachActiveDaf,
        };

        if (!result.ok) {
          const status = result.error === "no_providers_configured" ? 503 : 502;
          return Response.json(
            { ...result, ...tierMeta },
            {
              status,
              headers: { "cache-control": "no-store" },
            },
          );
        }

        return Response.json(
          {
            ...result,
            ...tierMeta,
          },
          {
            status: 200,
            headers: { "cache-control": "no-store" },
          },
        );
      },
    },
  },
});
