import { describe, expect, it } from "vitest";
import {
  buildProviderChainForTier,
  classifyHalakhaQuery,
  parseClassifierJson,
  tryRuleBasedClassification,
} from "../server/aiTierClassifier";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("aiTierClassifier", () => {
  it("classifies greetings in Hebrew, Georgian, and English as simple with zero RAG via rules", () => {
    for (const q of ["שלום", "გამარჯობა", "Hello!", "תודה רבה", "მადლობა"]) {
      const res = tryRuleBasedClassification(q);
      expect(res?.tier).toBe("simple");
      expect(res?.needsRag).toBe(false);
      expect(res?.ragTopN).toBe(0);
      expect(res?.source).toBe("rule");
    }
    expect(tryRuleBasedClassification("האם מותר לטלטל מוקצה בשבת?")).toBeNull();
  });

  it("builds the exact 5-tier provider fallback chains including DEEP_ANALYSIS_MODEL", () => {
    expect(buildProviderChainForTier("simple").map((c) => c.providerId)).toEqual([
      "groq",
      "cerebras",
      "gemini",
      "openrouter",
      "cloudflare",
    ]);

    expect(buildProviderChainForTier("source_lookup").map((c) => c.providerId)).toEqual([
      "gemini",
      "mistral",
      "groq",
      "openrouter",
      "cerebras",
      "cloudflare",
    ]);

    expect(buildProviderChainForTier("practical_psak").map((c) => c.providerId)).toEqual([
      "gemini",
      "mistral",
      "openrouter",
      "groq",
      "cerebras",
      "requesty",
      "edenai",
      "cloudflare",
    ]);

    const deepChain = buildProviderChainForTier("deep", {
      DEEP_ANALYSIS_MODEL: "gemini-4-neon",
      GEMINI_HYDROGEN_MODEL: "gemini-4-hydrogen",
    });
    expect(deepChain[0]).toEqual({ providerId: "gemini", model: "gemini-4-neon" });
    expect(deepChain[1]).toEqual({ providerId: "gemini", model: "gemini-4-hydrogen" });
    expect(deepChain.map((c) => c.providerId)).toContain("mistral");
    expect(deepChain.map((c) => c.providerId)).toContain("openrouter");
    expect(deepChain.map((c) => c.providerId)).toContain("groq");
  });

  it("parses strict classifier JSON and clamps tier ragTopN invariants", () => {
    const parsed = parseClassifierJson(
      '```json\n{"tier":"practical_psak","needsRag":true,"ragTopN":99,"searchQueryHe":"מוקצה שבת","reason":"Practical Shabbat ruling"}\n```',
      "Is a phone muktzeh on Shabbat?",
    );
    expect(parsed?.tier).toBe("practical_psak");
    expect(parsed?.needsRag).toBe(true);
    expect(parsed?.ragTopN).toBe(6);
    expect(parsed?.searchQueryHe).toBe("מוקצה שבת");

    const simple = parseClassifierJson(
      '{"tier":"simple","needsRag":true,"ragTopN":5,"searchQueryHe":"שלום","reason":"greeting"}',
      "hi",
    );
    expect(simple?.needsRag).toBe(false);
    expect(simple?.ragTopN).toBe(0);
  });

  it("uses fast LLM classifier in auto mode and falls back to heuristics on failure", async () => {
    const llmFetch: typeof fetch = async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                tier: "source_lookup",
                needsRag: true,
                ragTopN: 8,
                searchQueryHe: "שמע ישראל",
                reason: "Exact verse lookup",
              }),
            },
          },
        ],
      });

    const classified = await classifyHalakhaQuery({
      query: "Where does it say Shema Yisrael exactly?",
      env: { GROQ_API_KEY: "test-groq" },
      fetchFn: llmFetch,
    });
    expect(classified.tier).toBe("source_lookup");
    expect(classified.ragTopN).toBe(8);
    expect(classified.searchQueryHe).toBe("שמע ישראל");
    expect(classified.source).toBe("llm");

    const failingFetch: typeof fetch = async () => jsonResponse({ error: "rate limit" }, 429);
    const fallback = await classifyHalakhaQuery({
      query: "Compare Rishonim and Aharonim on muktzeh chiluk",
      env: { GROQ_API_KEY: "test-groq" },
      fetchFn: failingFetch,
    });
    expect(fallback.tier).toBe("deep");
    expect(fallback.ragTopN).toBe(10);
    expect(fallback.source).toBe("fallback");
  });

  it("honors manual mode overrides and skips LLM for simple mode", async () => {
    let called = false;
    const fetchFn: typeof fetch = async () => {
      called = true;
      return jsonResponse({}, 500);
    };
    const manualSimple = await classifyHalakhaQuery({
      query: "Explain Shabbat candles briefly",
      mode: "simple",
      env: { GROQ_API_KEY: "test-groq" },
      fetchFn,
    });
    expect(called).toBe(false);
    expect(manualSimple.tier).toBe("simple");
    expect(manualSimple.needsRag).toBe(false);
    expect(manualSimple.source).toBe("manual");
  });
});
