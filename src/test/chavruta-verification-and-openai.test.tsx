import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION,
  RABBI_AVRAHAM_SYSTEM_INSTRUCTION,
  VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION,
  formatPassageContextText,
} from "../features/chavruta/chavrutaPrompt";
import { CHAVRUTA_DEFAULT_LIVE_MODEL } from "../features/chavruta/chavrutaTypes";
import {
  LOOKUP_SEFARIA_SOURCE_DECLARATION,
  VERIFY_HEBREW_CALENDAR_DECLARATION,
  lookupSefariaSourceServer,
  processLiveToolCalls,
  shouldEnableLiveThinking,
} from "../server/chavrutaLiveBridge";
import {
  buildCalendarFactBlockForQuery,
  verifyHebrewDateWeekdays,
} from "../server/hebrewCalendarVerifier";
import { GeminiSettingsSection } from "../talmud/components/GeminiSettingsSection";
import {
  OPENAI_BYOK_HEADER_NAME,
  resolveOpenAiKey,
  runVerifiedOpenAiChavruta,
} from "../server/openaiRouter";
import {
  clearOpenAiByokKey,
  hasActiveOpenAiByokKey,
  loadOpenAiSettings,
  openAiHeaders,
  saveOpenAiSettings,
} from "../talmud/utils/openaiSettings";
import { clearByokKey } from "../talmud/utils/geminiSettings";

describe("Chavruta deep verification & gemini-4-live upgrade", () => {
  it("defaults to gemini-4-live with thinking enabled and declares BLOCKING verification tools", () => {
    expect(CHAVRUTA_DEFAULT_LIVE_MODEL).toBe("gemini-4-live");
    expect(shouldEnableLiveThinking("gemini-4-live")).toBe(true);
    expect(shouldEnableLiveThinking("gemini-live-1")).toBe(false);
    expect(LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION.behavior).toBe("BLOCKING");
    expect(LOOKUP_SEFARIA_SOURCE_DECLARATION.behavior).toBe("BLOCKING");
    expect(VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION.behavior).toBe("BLOCKING");
    expect(VERIFY_HEBREW_CALENDAR_DECLARATION.behavior).toBe("BLOCKING");
  });

  it("verifies fixed Hebrew calendar fast-day rules accurately including Georgian 10 Tevet queries", () => {
    const tevet10 = verifyHebrewDateWeekdays("Tevet", 10);
    expect(tevet10.found).toBe(true);
    expect(tevet10.canFallOnShabbat).toBe(false);
    expect(tevet10.canFallOnFriday).toBe(true);
    expect(tevet10.impossibleWeekdays).toContain("Saturday");

    const tamuz17 = verifyHebrewDateWeekdays("Tamuz", 17);
    expect(tamuz17.canFallOnShabbat).toBe(true);
    expect(tamuz17.halachicNote).toMatch(/postponed/i);

    const esther13 = verifyHebrewDateWeekdays("Adar", 13);
    expect(esther13.canFallOnShabbat).toBe(true);
    expect(esther13.halachicNote).toMatch(/Thursday/i);

    const kaFact = buildCalendarFactBlockForQuery("თუ გამოვიდა 10 ტევეთი შაბათს რა ხდება?");
    expect(kaFact).not.toBeNull();
    expect(kaFact?.note).toContain("NEVER under the fixed Hebrew calendar");
    expect(kaFact?.note).toContain("בעצם היום הזה");
    expect(kaFact?.recommendedRefs).toContain("Shulchan Arukh, Orach Chayim 550:1-3");
  });

  it("omits scheduling property on functionResponses when thinking mode is active", () => {
    const emitted: Array<Record<string, unknown>> = [];
    const responses = processLiveToolCalls(
      [
        {
          id: "c1",
          name: "set_rabbi_state",
          args: { state: "thinking" },
        },
        {
          id: "c2",
          name: "navigate_to_source",
          args: { ref: "Shulchan Arukh, Orach Chayim 550", kind: "halakha", mode: "in_app" },
        },
      ],
      (evt) => emitted.push(evt),
      { omitScheduling: true },
    );

    expect(emitted[0]).toEqual({ type: "rabbi_state", state: "thinking" });
    expect("scheduling" in responses[0]!).toBe(false);
    expect("scheduling" in responses[1]!).toBe(false);
  });

  it("enforces anti-hallucination, calendar verification, and explicit uncertainty refusal in prompt", () => {
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/lookup_sefaria_source/);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/luach ha-kavuah|fixed Hebrew calendar/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/refuse to guess/i);
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toMatch(/בעצם היום הזה/);

    const formatted = formatPassageContextText({
      realmId: "shulchan-aruch",
      folioLabel: "Orach Chayim 550:1",
      tractateId: "Shulchan_Arukh_Orach_Chayim",
      dafId: "550:1",
      marginalia: [],
    });
    expect(formatted).toContain("Active Study Interface / Realm: shulchan-aruch");
    expect(formatted).toContain("Orach Chayim 550:1");
  });

  it("lookupSefariaSourceServer fetches verbatim text, strips HTML, rejects URLs, and handles misses", async () => {
    const rejected = await lookupSefariaSourceServer({ ref: "https://evil.example/api" });
    expect(rejected).toEqual({ found: false, reason: "missing_ref_or_query" });

    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ref: "Ezekiel 24:2",
          heRef: "יחזקאל כ״ד:ב׳",
          he: "<b>בֶּן־אָדָם</b> כְּתָב־לְךָ אֶת־שֵׁם הַיּוֹם",
          text: "Son of man, write down the name of this day",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await lookupSefariaSourceServer(
      { ref: "Ezekiel 24:2" },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.found).toBe(true);
    expect(res.ref).toBe("Ezekiel 24:2");
    expect(res.textHe).toContain("בֶּן־אָדָם");
    expect(res.textHe).not.toContain("<b>");

    const missFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ hits: { hits: [] } }), { status: 200 }),
    );
    const miss = await lookupSefariaSourceServer(
      { query: "nonexistent-unique-halacha-phrase-xyz-999" },
      missFetch as unknown as typeof fetch,
    );
    expect(miss.found).toBe(false);
  });
});

describe("OpenAI / ChatGPT BYOK key hygiene and Sefaria-verified router", () => {
  beforeEach(() => {
    clearOpenAiByokKey();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("ignores X-User-OpenAI-Key when allowByok is false and never reads query params", () => {
    const req = new Request("https://daf.linguavision.net/api/talmud/openai-ask?key=bad-query", {
      headers: { [OPENAI_BYOK_HEADER_NAME]: "sk-user-secret-123" },
    });
    expect(resolveOpenAiKey(req, undefined, false)).toEqual({ apiKey: "", source: "none" });
    expect(resolveOpenAiKey(req, undefined, true)).toEqual({
      apiKey: "sk-user-secret-123",
      source: "byok",
    });

    const queryOnly = new Request("https://daf.linguavision.net/api/talmud/openai-ask?apiKey=sk-leak");
    expect(resolveOpenAiKey(queryOnly, undefined, true)).toEqual({ apiKey: "", source: "none" });
  });

  it("stores OpenAI API key only in sessionStorage/memory, never localStorage", () => {
    saveOpenAiSettings({ apiKey: "sk-test-session-only", byokEnabled: true, model: "gpt-4o" });
    expect(hasActiveOpenAiByokKey()).toBe(true);
    expect(openAiHeaders()).toEqual({
      [OPENAI_BYOK_HEADER_NAME]: "sk-test-session-only",
      "x-openai-model": "gpt-4o",
    });

    const lsRaw = window.localStorage.getItem("talmud-openai-settings-v1") || "";
    expect(lsRaw).not.toContain("sk-test-session-only");
    expect(lsRaw).toContain("gpt-4o");

    clearOpenAiByokKey();
    expect(hasActiveOpenAiByokKey()).toBe(false);
    expect(loadOpenAiSettings().apiKey).toBe("");
  });

  it("returns explicit 401 on rejected OpenAI key and redacts key material from errors", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: "Incorrect API key provided: sk-secret99999999." },
        }),
        { status: 401 },
      ),
    );
    const out = await runVerifiedOpenAiChavruta(
      {
        apiKey: "sk-secret99999999",
        model: "gpt-4o",
        systemInstruction: "Be accurate.",
        question: "Test",
      },
      mockFetch as unknown as typeof fetch,
    );
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.status).toBe(401);
      expect(out.code).toBe("byok_invalid_key");
      expect(out.message).not.toContain("sk-secret99999999");
      expect(out.message).toContain("[redacted_key]");
    }
  });

  it("enables Test buttons immediately after pasting Gemini or OpenAI API keys without requiring checkbox first", async () => {
    clearByokKey();
    clearOpenAiByokKey();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<GeminiSettingsSection isDark />);
    const geminiInput = screen.getByTestId("gemini-byok-key-input");
    const geminiTestBtn = screen.getByTestId("gemini-byok-test-btn") as HTMLButtonElement;
    expect(geminiTestBtn.disabled).toBe(true);

    fireEvent.change(geminiInput, { target: { value: "AIzaTestKey12345" } });
    expect(geminiTestBtn.disabled).toBe(false);

    const openAiInput = screen.getByTestId("openai-byok-key-input");
    const openAiTestBtn = screen.getByTestId("openai-byok-test-btn") as HTMLButtonElement;
    expect(openAiTestBtn.disabled).toBe(true);

    fireEvent.change(openAiInput, { target: { value: "sk-test-openai-999" } });
    expect(openAiTestBtn.disabled).toBe(false);

    fireEvent.click(openAiTestBtn);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/talmud/openai-ask",
        expect.objectContaining({ method: "POST" }),
      );
    });
    fetchSpy.mockRestore();
  });
});
