import { detectCalendarIntent } from "../lib/hebrewCalendarHelper";
import {
  askWithAiFallbackRouter,
  readServerEnv,
  type AiProviderCandidate,
  type AiRouterEnvLike,
} from "./aiFallbackRouter";
import { TIER_RAG_TOP_N, buildHebrewSearchTermsForGeorgian } from "./rag/halakhaRag";

export type AiQueryTier = "simple" | "source_lookup" | "practical_psak" | "standard" | "deep";
export type AiModeSelection = "auto" | "simple" | "practical_psak" | "source_lookup" | "deep";

export interface TierDefinition {
  tier: AiQueryTier;
  label: string;
  needsRag: boolean;
  ragTopN: number;
  temperature: number;
  maxTokens: number;
}

export interface TierClassification {
  tier: AiQueryTier;
  needsRag: boolean;
  ragTopN: number;
  searchQueryHe: string;
  reason: string;
  source: "rule" | "llm" | "manual" | "fallback";
}

export const TIER_DEFINITIONS: Record<AiQueryTier, TierDefinition> = {
  simple: {
    tier: "simple",
    label: "Fast",
    needsRag: false,
    ragTopN: TIER_RAG_TOP_N.simple,
    temperature: 0.4,
    maxTokens: 512,
  },
  source_lookup: {
    tier: "source_lookup",
    label: "Quote",
    needsRag: true,
    ragTopN: TIER_RAG_TOP_N.source_lookup,
    temperature: 0.1,
    maxTokens: 1200,
  },
  practical_psak: {
    tier: "practical_psak",
    label: "Psak",
    needsRag: true,
    ragTopN: TIER_RAG_TOP_N.practical_psak,
    temperature: 0.2,
    maxTokens: 1400,
  },
  standard: {
    tier: "standard",
    label: "Standard",
    needsRag: true,
    ragTopN: TIER_RAG_TOP_N.standard,
    temperature: 0.3,
    maxTokens: 1200,
  },
  deep: {
    tier: "deep",
    label: "Deep",
    needsRag: true,
    ragTopN: TIER_RAG_TOP_N.deep,
    temperature: 0.3,
    maxTokens: 2048,
  },
};

const VALID_TIERS = new Set<AiQueryTier>([
  "simple",
  "source_lookup",
  "practical_psak",
  "standard",
  "deep",
]);

const VALID_MODES = new Set<AiModeSelection>([
  "auto",
  "simple",
  "practical_psak",
  "source_lookup",
  "deep",
]);

const MODEL_NAME_RE = /^[a-zA-Z0-9._/:@-]{2,120}$/;

export function isAiModeSelection(value: unknown): value is AiModeSelection {
  return typeof value === "string" && VALID_MODES.has(value as AiModeSelection);
}

/**
 * Resolves the exact provider/model fallback chain for the selected Halakha/Torah tier.
 */
export function buildProviderChainForTier(
  tier: AiQueryTier,
  env?: AiRouterEnvLike | undefined,
): AiProviderCandidate[] {
  const configuredHydrogen = readServerEnv("GEMINI_HYDROGEN_MODEL", env);
  const hydrogenModel =
    configuredHydrogen && MODEL_NAME_RE.test(configuredHydrogen)
      ? configuredHydrogen
      : "gemini-4-hydrogen";

  const configuredDeep = readServerEnv("DEEP_ANALYSIS_MODEL", env);
  const deepFrontierModel =
    configuredDeep && MODEL_NAME_RE.test(configuredDeep) ? configuredDeep : "";

  switch (tier) {
    case "simple":
      return [
        { providerId: "groq" },
        { providerId: "cerebras" },
        { providerId: "gemini", model: "gemini-3.5-flash-lite" },
        { providerId: "openrouter" },
        { providerId: "cloudflare" },
      ];

    case "source_lookup":
      return [
        { providerId: "gemini", model: "gemini-3.5-flash-lite" },
        { providerId: "mistral" },
        { providerId: "groq" },
        { providerId: "openrouter" },
        { providerId: "cerebras" },
        { providerId: "cloudflare" },
      ];

    case "practical_psak":
    case "standard": {
      const geminiChain: AiProviderCandidate[] = [];
      if (configuredHydrogen && MODEL_NAME_RE.test(configuredHydrogen)) {
        geminiChain.push({ providerId: "gemini", model: configuredHydrogen });
      }
      geminiChain.push({ providerId: "gemini", model: "gemini-3.5-flash-lite" });
      return [
        ...geminiChain,
        { providerId: "mistral" },
        { providerId: "openrouter" },
        { providerId: "groq" },
        { providerId: "cerebras" },
        { providerId: "requesty" },
        { providerId: "edenai" },
        { providerId: "cloudflare" },
      ];
    }

    case "deep": {
      const deepChain: AiProviderCandidate[] = [];
      if (deepFrontierModel) {
        deepChain.push({ providerId: "gemini", model: deepFrontierModel });
      }
      deepChain.push({ providerId: "gemini", model: hydrogenModel });
      deepChain.push({ providerId: "gemini", model: "gemini-3.5-flash-lite" });
      deepChain.push({ providerId: "mistral" });
      deepChain.push({ providerId: "openrouter" });
      deepChain.push({ providerId: "groq" });
      return deepChain;
    }
  }
}

const SIMPLE_GREETING_RE =
  /^(hi|hey|hello|shalom|thanks|thank you|thx|ok|okay|bye|good morning|good evening|how are you|what'?s up|שלום|היי|הי|מה נשמע|מה שלומך|תודה|תודה רבה|בסדר|בוקר טוב|ערב טוב|לילה טוב|להתראות|გამარჯობა|სალამი|შალომ|მადლობა|დიდი მადლობა|როგორ ხარ|კარგი|ნახვამდის|დილა მშვიდობის|საღამო მშვიდობის)[\s!?.…,"']*$/i;

const SOURCE_LOOKUP_RE =
  /(where does it say|exact quote|exact text|which verse|which siman|which seif|what daf|source for|quote from|cite the|איפה כתוב|היכן כתוב|ציטוט מדויק|מקור ל|פסוק מדויק|איזה סימן|איזה סעיף|איזה דף|სად წერია|ზუსტი ციტატა|რომელ მუხლში|რომელ დაფზე|წყარო)/i;

const PRACTICAL_PSAK_RE =
  /(is it allowed|is it permitted|is it forbidden|am i allowed|can i|may i|what should i do|practically|muktzeh|kosher|halakha|halacha|psak|sephardi|ashkenazi|מותר לי|אסור לי|האם מותר|האם אסור|למעשה|מה עושים|מוקצה|פסק|שולחן ערוך|משנה ברורה|ילקוט יוסף|ფსაკი|ნებადართულია|აკრძალულია|შეიძლება თუ არა|პრაქტიკულად|მუკცე|მუქცე|ქაშერ)/i;

const DEEP_ANALYSIS_RE =
  /(compare|comparison|rishonim|aharonim|achronim|machloket|chiluk|distinction|in[- ]depth|deep analysis|talmudic analysis|why do .* disagree|השווה|ראשונים|אחרונים|מחלוקת|חילוק|ניתוח מעמיק|לעומק|סוגיא|בעיון|შეადარე|რიშონიმ|ახარონიმ|ღრმა ანალიზი|განსხვავება|ხილუკი)/i;

const HALAKHA_KEYWORDS_RE =
  /(torah|talmud|gemara|mishnah|shabbat|shabbos|berach|blessing|kiddush|havdalah|mezuzah|shema|kosher|mitzvah|parasha|halakh|psak|rambam|rashi|tosafot|תורה|תלמוד|גמרא|משנה|שבת|ברכה|ברכות|קידוש|הבדלה|מזוזה|שמע|כשר|מצוה|פרשה|הלכה|רמבם|רשי|თორა|თალმუდ|შაბათ|კურთხევ|ქიდუშ|მეზუზ|შემა|ქაშერ|პური|ფესახ|ხანუქ|ფურიმ|სუკოთ|იომ|როშ)/i;

function heuristicSearchKeywordsHe(query: string): string {
  const hebrewWords = query.match(/[\u0590-\u05FF]{2,}/g);
  if (hebrewWords && hebrewWords.length > 0) {
    return Array.from(new Set(hebrewWords)).slice(0, 4).join(" ");
  }
  const mapped = buildHebrewSearchTermsForGeorgian(query);
  if (mapped.length > 0) {
    return mapped[0]!.split(/\s+/).slice(0, 3).join(" ");
  }
  return "";
}

/**
 * Lightweight 0ms rule check for greetings / very short casual chat.
 */
export function tryRuleBasedClassification(query: string): TierClassification | null {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      tier: "simple",
      needsRag: false,
      ragTopN: 0,
      searchQueryHe: "",
      reason: "Empty input",
      source: "rule",
    };
  }

  if (SIMPLE_GREETING_RE.test(trimmed)) {
    return {
      tier: "simple",
      needsRag: false,
      ragTopN: 0,
      searchQueryHe: "",
      reason: "Greeting or casual acknowledgment",
      source: "rule",
    };
  }

  const calendarIntent = detectCalendarIntent(trimmed, { includeGeneralShabbatTimes: true });
  if (calendarIntent) {
    return {
      tier: "simple",
      needsRag: false,
      ragTopN: 0,
      searchQueryHe: "",
      reason: `Direct calendar lookup (${calendarIntent})`,
      source: "rule",
    };
  }

  // Very short non-Halakhic chat (<= 2 words, <= 14 chars, no Torah/Halakha keyword).
  const wordCount = trimmed.split(/\s+/).length;
  if (
    wordCount <= 2 &&
    trimmed.length <= 14 &&
    !HALAKHA_KEYWORDS_RE.test(trimmed) &&
    !trimmed.includes("?")
  ) {
    return {
      tier: "simple",
      needsRag: false,
      ragTopN: 0,
      searchQueryHe: "",
      reason: "Very short casual message",
      source: "rule",
    };
  }

  return null;
}

function heuristicFallbackClassification(query: string): TierClassification {
  const searchQueryHe = heuristicSearchKeywordsHe(query);
  if (DEEP_ANALYSIS_RE.test(query)) {
    return {
      tier: "deep",
      needsRag: true,
      ragTopN: TIER_DEFINITIONS.deep.ragTopN,
      searchQueryHe,
      reason: "Heuristic match: comparative or deep Halakhic analysis",
      source: "fallback",
    };
  }
  if (SOURCE_LOOKUP_RE.test(query)) {
    return {
      tier: "source_lookup",
      needsRag: true,
      ragTopN: TIER_DEFINITIONS.source_lookup.ragTopN,
      searchQueryHe,
      reason: "Heuristic match: exact source or quote request",
      source: "fallback",
    };
  }
  if (PRACTICAL_PSAK_RE.test(query)) {
    return {
      tier: "practical_psak",
      needsRag: true,
      ragTopN: TIER_DEFINITIONS.practical_psak.ragTopN,
      searchQueryHe,
      reason: "Heuristic match: practical Halakhic ruling question",
      source: "fallback",
    };
  }
  return {
    tier: "standard",
    needsRag: true,
    ragTopN: TIER_DEFINITIONS.standard.ragTopN,
    searchQueryHe,
    reason: "Default standard Torah/Halakha explanation",
    source: "fallback",
  };
}

/**
 * Parses and strictly validates the classifier's JSON payload.
 */
export function parseClassifierJson(raw: string, fallbackQuery: string): TierClassification | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    cleaned = fenceMatch[1].trim();
  } else {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      cleaned = cleaned.slice(start, end + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const rec = parsed as Record<string, unknown>;
  const rawTier = rec["tier"];
  if (typeof rawTier !== "string" || !VALID_TIERS.has(rawTier as AiQueryTier)) {
    return null;
  }

  const tier = rawTier as AiQueryTier;
  const def = TIER_DEFINITIONS[tier];
  const needsRag = tier === "simple" ? false : def.needsRag;
  const ragTopN = needsRag ? def.ragTopN : 0;

  const rawSearchHe = typeof rec["searchQueryHe"] === "string" ? rec["searchQueryHe"].trim() : "";
  const searchQueryHe = (
    rawSearchHe || (needsRag ? heuristicSearchKeywordsHe(fallbackQuery) : "")
  ).slice(0, 120);
  const reason =
    typeof rec["reason"] === "string" && rec["reason"].trim()
      ? rec["reason"].trim().slice(0, 160)
      : `Classified as ${tier}`;

  return {
    tier,
    needsRag,
    ragTopN,
    searchQueryHe,
    reason,
    source: "llm",
  };
}

const CLASSIFIER_SYSTEM_PROMPT = [
  "You are a fast, strict query classifier for a Halakha and Torah voice assistant.",
  "Classify the user's question into EXACTLY ONE tier and return ONLY valid JSON with no markdown or extra text:",
  '{ "tier": "simple" | "source_lookup" | "practical_psak" | "standard" | "deep", "needsRag": boolean, "ragTopN": number, "searchQueryHe": string, "reason": string }',
  "",
  "Tier definitions:",
  '- "simple": greetings, casual chat, basic non-research translations, quick general chat. (needsRag: false, ragTopN: 0)',
  '- "source_lookup": exact quote, verse, siman/seif, daf, or "where does it say X?". (needsRag: true, ragTopN: 8)',
  '- "practical_psak": daily practical Halakha ("is X allowed/muktzeh?", "what do I do practically?"). (needsRag: true, ragTopN: 6)',
  '- "standard": general Torah/Parasha explanations, concepts, or single-topic questions. (needsRag: true, ragTopN: 5)',
  '- "deep": complex Halakhic analysis comparing Talmud/Rishonim/Aharonim, chilukim, or explicit deep analysis. (needsRag: true, ragTopN: 10)',
  "",
  "searchQueryHe MUST be 2 to 4 concise Hebrew Halakhic search keywords extracted or translated from the query (Georgian, Hebrew, or English) suitable for Sefaria search, or empty string for simple greetings.",
].join("\n");

export interface ClassifyHalakhaQueryOptions {
  query: string;
  mode?: AiModeSelection | undefined;
  env?: AiRouterEnvLike | undefined;
  fetchFn?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
}

/**
 * Classifies a Halakha/Torah question into one of the 5 adaptive tiers:
 * 1) Manual mode override (still extracts `searchQueryHe` when RAG is enabled)
 * 2) Fast 0ms rule check for greetings / very short casual chat
 * 3) Fast LLM classifier (Groq -> Gemini 3.5 Flash-Lite) returning strict JSON
 * 4) Heuristic fallback if the classifier LLM times out or fails
 */
export async function classifyHalakhaQuery(
  opts: ClassifyHalakhaQueryOptions,
): Promise<TierClassification> {
  const query = opts.query.trim();
  const mode: AiModeSelection = isAiModeSelection(opts.mode) ? opts.mode : "auto";

  // 1) Manual mode override
  if (mode !== "auto") {
    const def = TIER_DEFINITIONS[mode];
    let searchQueryHe = def.needsRag ? heuristicSearchKeywordsHe(query) : "";
    if (def.needsRag && !searchQueryHe) {
      const quick = await askWithAiFallbackRouter({
        question: query,
        systemInstruction:
          "Extract or translate this Halakha/Torah question into 2 to 4 concise Hebrew search keywords ONLY. No punctuation or explanation.",
        temperature: 0,
        maxTokens: 64,
        timeoutMs: Math.min(4_500, opts.timeoutMs ?? 4_000),
        env: opts.env,
        fetchFn: opts.fetchFn,
        providerCandidates: [
          { providerId: "groq" },
          { providerId: "gemini", model: "gemini-3.5-flash-lite" },
        ],
      });
      if (quick.ok) {
        searchQueryHe = quick.answer
          .replace(/[^\u0590-\u05FF\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120);
      }
    }
    return {
      tier: mode,
      needsRag: def.needsRag,
      ragTopN: def.ragTopN,
      searchQueryHe,
      reason: `Manual mode selected: ${def.label}`,
      source: "manual",
    };
  }

  // 2) Fast 0ms rule check
  const ruled = tryRuleBasedClassification(query);
  if (ruled) return ruled;

  // 3) Fast LLM classifier (Groq -> Gemini 3.5 Flash-Lite)
  const res = await askWithAiFallbackRouter({
    question: query,
    systemInstruction: CLASSIFIER_SYSTEM_PROMPT,
    temperature: 0,
    maxTokens: 160,
    timeoutMs: Math.min(5_500, opts.timeoutMs ?? 4_500),
    env: opts.env,
    fetchFn: opts.fetchFn,
    providerCandidates: [
      { providerId: "groq" },
      { providerId: "gemini", model: "gemini-3.5-flash-lite" },
    ],
  });

  if (res.ok) {
    const parsed = parseClassifierJson(res.answer, query);
    if (parsed) return parsed;
  }

  // 4) Graceful heuristic fallback
  return heuristicFallbackClassification(query);
}
