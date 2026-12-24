import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSefariaLookupRef,
  clearSefariaTranslationContextCacheForTests,
  lookupSefariaTranslationContext,
  matchBestSefariaEntry,
} from "../server/sefariaTranslationContext";
import { TRANSLATE_SERVER_MODELS } from "../routes/api/talmud/translate-professional";
import {
  resetTranslateClientStateForTests,
  setTranslationEngine,
  translateToGeorgianLive,
  translateWithTorahTalmudSpecWithMeta,
} from "../talmud/utils/georgianTranslator";
import { TRANSLATION_GLOSSARY_RULES_VERSION } from "../server/translateResilience";

describe("Georgian scholar translation upgrade", () => {
  beforeEach(() => {
    clearSefariaTranslationContextCacheForTests();
    resetTranslateClientStateForTests();
    window.localStorage.clear();
    setTranslationEngine("ai");
    vi.restoreAllMocks();
  });

  it("uses gemini-helium primary and gemini-4-hydrogen fallback with bumped cache rules version", () => {
    expect(TRANSLATE_SERVER_MODELS[0]).toBe("gemini-helium");
    expect(TRANSLATE_SERVER_MODELS[1]).toBe("gemini-4-hydrogen");
    expect(TRANSLATION_GLOSSARY_RULES_VERSION).toBe("georgian-scholar-v2");
  });

  it("builds canonical Sefaria refs for Talmud, Rashi, and Tosafot", () => {
    expect(buildSefariaLookupRef("taanit", "6a", "rashi")).toBe("Rashi on Ta'anit 6a");
    expect(buildSefariaLookupRef("taanis", "6b", "tosafot")).toBe("Tosafot on Ta'anit 6b");
    expect(buildSefariaLookupRef("berakhot", "2a", "gemara")).toBe("Berakhot 2a");
    expect(buildSefariaLookupRef("unknown_book", "2a", "rashi")).toBe("");
  });

  it("matches Rashi Ta'anit 6a 'מלילות' entry and recovers missing citation context", async () => {
    const entries = [
      {
        ref: "Rashi on Ta'anit 6a:1",
        he: "יורה - גשם ראשון שיורד במרחשון.",
        en: "Yoreh — the first rain that falls in Marcheshvan.",
      },
      {
        ref: "Rashi on Ta'anit 6a:2",
        he: "מלילות - ראשי שיבולות שאדם מולל בידו כדכתיב (דברים כג) וקטפת מלילות בידך.",
        en: "Melilot — ears of grain that a person rubs in his hand, as it is written (Deuteronomy 23:26): 'You may pluck ears of grain with your hand.'",
      },
    ];

    const matched = matchBestSefariaEntry(
      entries,
      "מלילות ראשי שיבולות שאדם מולל בידו כדכתיב (דברים וקטפת מלילות בידך:",
      "מלילות",
    );
    expect(matched?.ref).toBe("Rashi on Ta'anit 6a:2");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ref: "Rashi on Ta'anit 6a",
          he: [entries[0]?.he ?? "", entries[1]?.he ?? ""],
          text: [entries[0]?.en ?? "", entries[1]?.en ?? ""],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const ctx = await lookupSefariaTranslationContext(
      {
        tractate: "taanit",
        daf: "6a",
        sectionType: "rashi",
        headingHe: "מלילות",
        hebrewOriginal: "מלילות ראשי שיבולות שאדם מולל בידו כדכתיב (דברים וקטפת מלילות בידך:",
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(ctx?.ref).toBe("Rashi on Ta'anit 6a:2");
    expect(ctx?.englishHint).toContain("ears of grain");
    expect(ctx?.hebrewClean).toContain("דברים כג");
  });

  it("sends tractate/daf/headingHe to server AI, isolates Google fallback, and honors forceRefresh", async () => {
    let aiCalls = 0;
    const bodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("translate.googleapis.com/translate_a/single")) {
        return new Response(
          JSON.stringify([[["დროებითი მანქანური თარგმანი", "src", null, null, 1]]]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      bodies.push(body);
      aiCalls += 1;
      if (aiCalls === 1) {
        return new Response(JSON.stringify({ error: "gemini_busy", translation: "" }), {
          status: 503,
          headers: { "content-type": "application/json", "Retry-After": "120" },
        });
      }
      return new Response(
        JSON.stringify({
          translation: "მელილოთი — თავთავების წვერები, რომლებსაც ადამიანი ხელით სრესს.",
          provider: "ai",
          usedSefariaContext: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const sampleHe = "מלילות ראשי שיבולות שאדם מולל בידו בדיקה ייחודית";

    // First attempt: AI fails (503) -> Google fallback is clearly flagged as machine translation.
    const first = await translateWithTorahTalmudSpecWithMeta(sampleHe, {
      hebrewOriginal: sampleHe,
      headingHe: "מלילות",
      tractate: "taanit",
      daf: "6a",
      sectionType: "rashi",
      targetLang: "ka",
    });
    expect(first.source).toBe("google");
    expect(first.isMachineFallback).toBe(true);
    expect(bodies[0]).toMatchObject({
      tractate: "taanit",
      daf: "6a",
      headingHe: "מלילות",
      sectionType: "rashi",
    });

    // Clear cooldown to simulate user clicking "ხელახლა AI-თი" with forceRefresh after AI recovers.
    resetTranslateClientStateForTests();
    const second = await translateWithTorahTalmudSpecWithMeta(sampleHe, {
      hebrewOriginal: sampleHe,
      headingHe: "מלילות",
      tractate: "taanit",
      daf: "6a",
      sectionType: "rashi",
      targetLang: "ka",
      forceRefresh: true,
    });
    expect(second.source).toBe("ai");
    expect(second.isMachineFallback).toBe(false);
    expect(second.usedSefariaContext).toBe(true);
    expect(second.text).toContain("თავთავების წვერები");
    expect(bodies[1]?.["forceRefresh"]).toBe(true);
  });

  it("routes English Sefaria passages with Hebrew original through server AI when AI engine is active", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/talmud/translate-professional")) {
        return new Response(
          JSON.stringify({
            translation: "მარცვლოვნის თავთავები, რომლებსაც ხელით ფშვნიან.",
            provider: "ai",
            usedSefariaContext: false,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`Unexpected non-AI fetch: ${url}`);
    });

    const out = await translateToGeorgianLive(
      "Melilot are ears of grain that a person rubs with his hand",
      "en",
      {
        hebrewOriginal: "מלילות ראשי שיבולות שאדם מולל בידו",
        englishHint: "Melilot are ears of grain that a person rubs with his hand",
        section: "rashi",
      },
    );

    expect(out).toContain("თავთავები");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const reqBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body || "{}"));
    expect(reqBody.hebrewOriginal).toContain("מלילות");
    expect(reqBody.text).toContain("ears of grain");
  });
});
