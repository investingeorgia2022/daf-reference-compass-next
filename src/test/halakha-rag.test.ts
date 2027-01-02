import { describe, expect, it, vi } from "vitest";
import {
  buildGroundedHalakhaSystemPrompt,
  buildHebrewSearchTermsForGeorgian,
  buildSefariaUrl,
  parseSefariaRef,
  retrieveAndRerankHalakhaSources,
  sanitizeSourceUrl,
  searchLocalHalakhaSources,
  stripHtmlToPlainText,
} from "../server/rag/halakhaRag";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("halakhaRag helpers", () => {
  it("strips HTML tags and decodes common entities safely to plain text", () => {
    expect(stripHtmlToPlainText("<b>המוציא</b> לחם &amp; &quot;יין&quot; &#39;טוב&#39;")).toBe(
      "המוציא לחם & \"יין\" 'טוב'",
    );
    expect(stripHtmlToPlainText("<script>alert(1)</script>Shabbat")).toBe("alert(1) Shabbat");
  });

  it("parses clean Sefaria refs and validates safe external URLs only", () => {
    expect(parseSefariaRef("Berakhot 42b:9 (William Davidson Edition - English [en])")).toBe(
      "Berakhot 42b:9",
    );
    expect(buildSefariaUrl("Shulchan Aruch, Orach Chayim 308:1")).toBe(
      "https://www.sefaria.org/Shulchan_Aruch,_Orach_Chayim_308.1",
    );
    expect(sanitizeSourceUrl("https://www.sefaria.org/Berakhot.35a")).toBe(
      "https://www.sefaria.org/Berakhot.35a",
    );
    expect(sanitizeSourceUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeSourceUrl("data:text/html,boom")).toBeUndefined();
  });

  it("maps Georgian Halakha queries to Hebrew search terms and matches local JSON sources", () => {
    const terms = buildHebrewSearchTermsForGeorgian("რა კურთხევა იკითხება პურზე?");
    expect(terms.join(" ")).toContain("לחם");
    expect(terms.join(" ")).toContain("ברכה");

    const local = searchLocalHalakhaSources(["რა კურთხევა", terms.join(" ")], 5);
    expect(local.length).toBeGreaterThan(0);
    expect(local.some((s) => s.ref.includes("Berakhot"))).toBe(true);
  });

  it("retrieves Sefaria + local candidates using searchQueryHe and reranks via Cohere", async () => {
    let cohereModel: string | undefined;
    let cohereTopN: number | undefined;
    let sefariaQuerySent: string | undefined;

    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("sefaria.org/api/search-wrapper")) {
        const body = JSON.parse(String(init?.body || "{}")) as { query?: string };
        sefariaQuerySent = body.query;
        return jsonResponse({
          hits: {
            hits: [
              {
                _id: "Shulchan Aruch, Orach Chayim 308:2 (Torat Emet [he])",
                _score: 40,
                highlight: { naive_lemmatizer: ["כלי שמלאכתו <b>לאיסור</b>"] },
              },
              {
                _id: "Shabbat 123b:1 (William Davidson Edition [he])",
                _score: 35,
                highlight: { naive_lemmatizer: ["אמר רב נחמן <b>מוקצה</b>"] },
              },
            ],
          },
        });
      }
      if (url.includes("api.cohere.com/v2/rerank")) {
        const parsed = JSON.parse(String(init?.body || "{}")) as {
          model?: string;
          top_n?: number;
        };
        cohereModel = parsed.model;
        cohereTopN = parsed.top_n;
        return jsonResponse({
          results: [
            { index: 1, relevance_score: 0.96 },
            { index: 0, relevance_score: 0.88 },
          ],
        });
      }
      return jsonResponse({}, 404);
    };

    const result = await retrieveAndRerankHalakhaSources({
      query: "Is a utensil muktzeh on Shabbat?",
      searchQueryHe: "מוקצה שבת",
      tier: "practical_psak",
      topN: 6,
      env: { COHERE_API_KEY: "test-key", COHERE_RERANK_MODEL: "rerank-v3.5" },
      fetchFn,
    });

    expect(sefariaQuerySent).toBe("מוקצה שבת");
    expect(result.reranked).toBe(true);
    expect(cohereModel).toBe("rerank-v3.5");
    expect(typeof cohereTopN).toBe("number");
    expect(result.sources.length).toBeGreaterThanOrEqual(2);
    expect(result.sources[0]?.score).toBe(0.96);
    expect(result.sources.every((s) => !s.excerpt.includes("<b>"))).toBe(true);
  });

  it("falls back gracefully when Cohere returns 429 (reranked: false)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("sefaria.org/api/search-wrapper")) {
        return jsonResponse({
          hits: {
            hits: [
              {
                _id: "Berakhot 35a:3 (William Davidson Edition [he])",
                _score: 52,
                highlight: { naive_lemmatizer: ["על הפת מברך <b>המוציא</b>"] },
              },
            ],
          },
        });
      }
      if (url.includes("api.cohere.com/v2/rerank")) {
        return jsonResponse({ message: "rate limited" }, 429);
      }
      return jsonResponse({}, 404);
    };

    const result = await retrieveAndRerankHalakhaSources({
      query: "המוציא לחם",
      topN: 5,
      env: { COHERE_API_KEY: "test-key" },
      fetchFn,
    });

    expect(result.reranked).toBe(false);
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources[0]?.score).toBeUndefined();
    warnSpy.mockRestore();
  });

  it("builds tier-specific anti-hallucination system prompts", () => {
    const sources = [
      {
        index: 1,
        ref: "Shulchan Aruch, Orach Chayim 308:1",
        title: "Shulchan Aruch, Orach Chayim 308:1",
        excerpt: "כלי שמלאכתו להיתר מותר לטלטלו לצורך גופו.",
      },
    ];
    const psak = buildGroundedHalakhaSystemPrompt("Base.", sources, "practical_psak");
    expect(psak).toContain("Sephardic vs. Ashkenazic");
    expect(psak).toContain("Answer ONLY using the provided sources [1]–[1]");

    const quote = buildGroundedHalakhaSystemPrompt("Base.", sources, "source_lookup");
    expect(quote).toContain("Exact Source Lookup");

    const deep = buildGroundedHalakhaSystemPrompt("Base.", sources, "deep");
    expect(deep).toContain("chilukim");

    const empty = buildGroundedHalakhaSystemPrompt("Base.", [], "standard");
    expect(empty).toContain("No verified Halakha or Torah sources were retrieved");
  });

  it("skips RAG when needsRag is false or tier is simple, and derives topN dynamically per tier", async () => {
    let fetchCalls = 0;
    const fetchFn: typeof fetch = async (input) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.includes("sefaria.org/api/search-wrapper")) {
        return jsonResponse({
          hits: {
            hits: Array.from({ length: 12 }, (_, idx) => ({
              _id: `Berakhot ${idx + 2}a:1 (William Davidson Edition [he])`,
              _score: 50 - idx,
              highlight: { naive_lemmatizer: [`קטע ${idx + 1} <b>הלכה</b>`] },
            })),
          },
        });
      }
      if (url.includes("api.cohere.com/v2/rerank")) {
        return jsonResponse({
          results: Array.from({ length: 10 }, (_, idx) => ({
            index: idx,
            relevance_score: 0.99 - idx * 0.05,
          })),
        });
      }
      return jsonResponse({}, 404);
    };

    const skippedExplicit = await retrieveAndRerankHalakhaSources({
      query: "hello",
      tier: "standard",
      needsRag: false,
      fetchFn,
    });
    expect(skippedExplicit.sources).toEqual([]);
    expect(fetchCalls).toBe(0);

    const skippedSimple = await retrieveAndRerankHalakhaSources({
      query: "hi there",
      tier: "simple",
      fetchFn,
    });
    expect(skippedSimple.sources).toEqual([]);
    expect(fetchCalls).toBe(0);

    const deepRes = await retrieveAndRerankHalakhaSources({
      query: "סוגיא הלכה",
      tier: "deep",
      env: { COHERE_API_KEY: "test-key" },
      fetchFn,
    });
    expect(deepRes.sources.length).toBe(10);

    const quoteRes = await retrieveAndRerankHalakhaSources({
      query: "סוגיא הלכה",
      tier: "source_lookup",
      env: { COHERE_API_KEY: "test-key" },
      fetchFn,
    });
    expect(quoteRes.sources.length).toBe(8);
  });
});
