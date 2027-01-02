import { describe, expect, it, vi } from "vitest";
import {
  AI_PROVIDER_SPECS,
  DEFAULT_HALAKHA_SYSTEM_INSTRUCTION,
  askWithAiFallbackRouter,
  checkProvidersHealth,
} from "../server/aiFallbackRouter";
import { rerankSourcesWithCohere } from "../server/cohereReranker";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("aiFallbackRouter", () => {
  it("maintains the exact 8-provider priority order, base URLs, and models", () => {
    expect(AI_PROVIDER_SPECS.map((p) => p.id)).toEqual([
      "gemini",
      "groq",
      "cerebras",
      "openrouter",
      "mistral",
      "requesty",
      "edenai",
      "cloudflare",
    ]);
    expect(AI_PROVIDER_SPECS[0]?.baseUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/",
    );
    expect(AI_PROVIDER_SPECS[0]?.defaultModel).toBe("gemini-3.5-flash-lite");
    expect(AI_PROVIDER_SPECS[1]?.defaultModel).toBe("gpt-oss-120b");
    expect(AI_PROVIDER_SPECS[2]?.defaultModel).toBe("gpt-oss-120b");
    expect(AI_PROVIDER_SPECS[3]?.defaultModel).toBe("google/gemma-4-31b-it:free");
    expect(AI_PROVIDER_SPECS[4]?.defaultModel).toBe("mistral-small-latest");
    expect(AI_PROVIDER_SPECS[5]?.baseUrl).toBe("https://router.requesty.ai/v1");
  });

  it("silently skips missing keys and falls back across 429, 401, 500, and timeout to the first healthy provider", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const calls: Array<{ url: string; auth: string | null; model: string; sys: string }> = [];

    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const payload = JSON.parse(String(init?.body || "{}")) as {
        model: string;
        messages: Array<{ role: string; content: string }>;
      };
      calls.push({
        url,
        auth: headers.get("authorization"),
        model: payload.model,
        sys: payload.messages[0]?.content ?? "",
      });

      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse({ error: "rate limit" }, 429);
      }
      if (url.includes("api.groq.com")) {
        return jsonResponse({ error: "unauthorized" }, 401);
      }
      // cerebras key intentionally missing -> skipped silently
      if (url.includes("openrouter.ai")) {
        return jsonResponse({ error: "server error" }, 503);
      }
      if (url.includes("api.mistral.ai")) {
        const abortErr = new Error("The operation was aborted.");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      if (url.includes("api.edenai.run")) {
        return jsonResponse({
          model: "openai/gpt-4o-mini",
          choices: [{ message: { content: "ברכת המוציא לחם מן הארץ (ברכות ל״ה ע״א)." } }],
        });
      }
      return jsonResponse({ error: "unexpected" }, 500);
    };

    const result = await askWithAiFallbackRouter({
      question: "מה הברכה על לחם?",
      systemInstruction: "Custom Halakha prompt.",
      env: {
        GEMINI_API_KEY: "gem-test",
        GROQ_API_KEY: "groq-test",
        OPENROUTER_API_KEY: "or-test",
        MISTRAL_API_KEY: "mis-test",
        EDENAI_API_KEY: "eden-test",
      },
      fetchFn,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.providerName).toBe("Eden AI");
      expect(result.modelUsed).toBe("openai/gpt-4o-mini");
      expect(result.fallbackCount).toBe(4);
      expect(result.answer).toContain("המוציא");
    }

    // Cerebras and Requesty were skipped silently (no HTTP calls made for them)
    expect(calls.some((c) => c.url.includes("cerebras"))).toBe(false);
    expect(calls.some((c) => c.url.includes("requesty"))).toBe(false);
    // Eden AI used Bearer header and custom system instruction
    const edenCall = calls.find((c) => c.url.includes("api.edenai.run"));
    expect(edenCall?.auth).toBe("Bearer eden-test");
    expect(edenCall?.sys).toBe("Custom Halakha prompt.");

    warnSpy.mockRestore();
  });

  it("uses default Halakha instruction and Cloudflare account URL validation properly", async () => {
    const urls: string[] = [];
    const fetchFn: typeof fetch = async (input, init) => {
      urls.push(String(input));
      const payload = JSON.parse(String(init?.body || "{}")) as {
        messages: Array<{ role: string; content: string }>;
      };
      expect(payload.messages[0]?.content).toBe(DEFAULT_HALAKHA_SYSTEM_INSTRUCTION);
      return jsonResponse({
        choices: [{ message: { content: "Source: Berakhot 35a." } }],
      });
    };

    const badAccount = await askWithAiFallbackRouter({
      question: "Test",
      env: {
        CLOUDFLARE_API_TOKEN: "cf-token",
        CLOUDFLARE_ACCOUNT_ID: "../evil/path",
      },
      fetchFn,
    });
    expect(badAccount.ok).toBe(false);
    if (!badAccount.ok) expect(badAccount.error).toBe("no_providers_configured");
    expect(urls).toHaveLength(0);

    const goodAccount = await askWithAiFallbackRouter({
      question: "Test",
      env: {
        CLOUDFLARE_API_TOKEN: "cf-token",
        CLOUDFLARE_ACCOUNT_ID: "abc12345def67890",
      },
      fetchFn,
    });
    expect(goodAccount.ok).toBe(true);
    expect(urls[0]).toBe(
      "https://api.cloudflare.com/client/v4/accounts/abc12345def67890/ai/v1/chat/completions",
    );
  });

  it("reports health status and optional live reachability without leaking secrets", async () => {
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) return jsonResponse({ data: [] }, 200);
      if (url.includes("api.cohere.com")) return jsonResponse({ models: [] }, 200);
      return jsonResponse({}, 403);
    };

    const health = await checkProvidersHealth({
      probe: true,
      env: {
        GEMINI_API_KEY: "super-secret-gemini-value",
        GROQ_API_KEY: "super-secret-groq-value",
        COHERE_API_KEY: "super-secret-cohere-value",
      },
      fetchFn,
    });

    const serialized = JSON.stringify(health);
    expect(serialized).not.toContain("super-secret-gemini-value");
    expect(serialized).not.toContain("super-secret-groq-value");
    expect(serialized).not.toContain("super-secret-cohere-value");

    expect(health.configuredCount).toBe(2);
    expect(health.totalChatProviders).toBe(8);
    expect(health.cohereConfigured).toBe(true);
    expect(health.providers.find((p) => p.providerId === "gemini")?.reachable).toBe(true);
    expect(health.providers.find((p) => p.providerId === "groq")?.reachable).toBe(false);
    expect(health.providers.find((p) => p.providerId === "cohere")?.reachable).toBe(true);
  });

  it("reranks sources via Cohere when configured and skips cleanly when missing", async () => {
    const skipped = await rerankSourcesWithCohere({
      query: "Shabbat candles",
      documents: ["Doc A", "Doc B"],
      env: {},
    });
    expect(skipped.skipped).toBe(true);
    expect(skipped.results.map((r) => r.document)).toEqual(["Doc A", "Doc B"]);

    const fetchFn: typeof fetch = async () =>
      jsonResponse({
        results: [
          { index: 1, relevance_score: 0.96 },
          { index: 0, relevance_score: 0.41 },
        ],
      });
    const ranked = await rerankSourcesWithCohere({
      query: "Shabbat candles",
      documents: ["Doc A", "Doc B"],
      env: { COHERE_API_KEY: "coh-test" },
      fetchFn,
    });
    expect(ranked.ok).toBe(true);
    expect(ranked.results.map((r) => r.document)).toEqual(["Doc B", "Doc A"]);
  });
});
