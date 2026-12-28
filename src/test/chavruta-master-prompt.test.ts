import { describe, expect, it, vi } from "vitest";
import {
  GEORGIAN_TRANSLITERATION_DIRECTIVE,
  RABBI_AVRAHAM_SYSTEM_INSTRUCTION,
  buildLanguageDirective,
  buildLanguageSwitchPrompt,
  buildRabbiSystemInstruction,
} from "../features/chavruta/chavrutaPrompt";
import { serverModelsForTier } from "../server/talmudAi";
import { geminiGenerateJson } from "../server/geminiRouter";

describe("Chavruta Live master Talmid Chacham prompt integration", () => {
  it("preserves all existing tools and verification guardrails alongside upgraded persona", () => {
    const prompt = RABBI_AVRAHAM_SYSTEM_INSTRUCTION;

    // Existing tools & verification guardrails
    expect(prompt).toContain("lookup_sefaria_source");
    expect(prompt).toContain("lookup_daf_source");
    expect(prompt).toContain("verify_hebrew_calendar");
    expect(prompt).toContain("focus_daf_section");
    expect(prompt).toContain("navigate_to_source");
    expect(prompt).toContain("set_rabbi_state");
    expect(prompt).toMatch(/refuse to guess/i);
    expect(prompt).toContain("בעצם היום הזה");
    expect(prompt).toContain("luach ha-kavuah");

    // Upgraded Talmid Chacham / Posek / Rosh Yeshiva corpus & methodology
    expect(prompt).toContain("Talmid Chacham");
    expect(prompt).toContain("Posek");
    expect(prompt).toContain("Rosh Yeshiva");
    expect(prompt).toContain("Tosefta");
    expect(prompt).toContain("Yerushalmi");
    expect(prompt).toContain("Rav Hai Gaon");
    expect(prompt).toContain("Rav Sherira Gaon");
    expect(prompt).toContain("Rif");
    expect(prompt).toContain("Ramban");
    expect(prompt).toContain("Rashba");
    expect(prompt).toContain("Nosei Keilim");
    expect(prompt).toContain("Mishnah Berurah");
    expect(prompt).toContain("Kaf HaChaim");
    expect(prompt).toContain("Chazon Ish");
    expect(prompt).toContain("Rav Moshe Feinstein");
    expect(prompt).toContain("Rav Ovadia Yosef");
    expect(prompt).toContain("Rav Shlomo Zalman Auerbach");

    // Bifnim, Shalshelet HaKabbalah, always-deep Iyun, Halacha L'Maaseh, Engagement
    expect(prompt).toContain("ACTIVE TEXT GROUNDING & ZERO TOPIC-LOCK");
    expect(prompt).toContain("Shalshelet HaKabbalah");
    expect(prompt).toContain("ALWAYS DEEP IYUN DEFAULT");
    expect(prompt).toContain("Opening greetings only");
    expect(prompt).toContain("Default to Deep Iyun");
    expect(prompt).toContain("EVERY substantive question");
    expect(prompt).toContain("one-sentence summary");
    expect(prompt).not.toContain("Dual-Speed Adaptive Mode");
    expect(prompt).not.toContain("Quick Clarification");
    expect(prompt).toContain("Deep Iyun");
    expect(prompt).toContain("Ashkenazi and Sephardi/Mizrahi");
    expect(prompt).toContain("עשה לך רב");
    expect(prompt).toContain("What would Tosafot ask here?");
    expect(prompt).toContain("How does the Rambam resolve this?");
    expect(prompt).toContain(
      "cannot verify the exact Siman/Daf without checking the text inside (בפנים)",
    );
  });

  it("enforces exact Hebrew-to-Georgian phonetic transliteration in Georgian directives and switch prompts", () => {
    const kaDirective = buildLanguageDirective("ka");
    const kaSystem = buildRabbiSystemInstruction("ka", "scholar");
    const kaSwitch = buildLanguageSwitchPrompt("ka", "Berakhot 2a");
    const enDirective = buildLanguageDirective("en");

    expect(GEORGIAN_TRANSLITERATION_DIRECTIVE).toContain("ט = ტ");
    expect(GEORGIAN_TRANSLITERATION_DIRECTIVE).toContain("ק = კ");
    expect(GEORGIAN_TRANSLITERATION_DIRECTIVE).toContain("ע = ყ");
    expect(GEORGIAN_TRANSLITERATION_DIRECTIVE).toContain("ח = ხ");
    expect(GEORGIAN_TRANSLITERATION_DIRECTIVE).toContain("ת = თ");

    expect(kaDirective).toContain("ט = ტ");
    expect(kaSystem).toContain("GEORGIAN HEBREW/ARAMAIC TRANSLITERATION");
    expect(kaSwitch).toContain("ט=ტ");
    expect(kaSwitch).toContain("ק=კ");
    expect(kaSwitch).toContain("ע=ყ");
    expect(kaSwitch).toContain("ת=თ");
    expect(enDirective).not.toContain("GEORGIAN HEBREW/ARAMAIC TRANSLITERATION");
  });

  it("prioritizes gemini-helium for deep/complex server tiers", () => {
    expect(serverModelsForTier("deep")[0]).toBe("gemini-helium");
    expect(serverModelsForTier("complex")[0]).toBe("gemini-helium");
    expect(serverModelsForTier("balanced")[0]).toBe("gemini-4-hydrogen");
    expect(serverModelsForTier("lite")[0]).toBe("gemini-3.1-flash-lite");
  });

  it("applies low temperature for deep BYOK Gemini Pro while omitting it for Gemini 4/Helium", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push({ url, body });
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    try {
      await geminiGenerateJson(
        { key: "test-key", mode: "auto", fixedModel: "", complexModel: "" },
        "deep",
        "sys",
        "prompt",
      );
      const proGenCfg = (calls[0]?.body?.["generationConfig"] ?? {}) as Record<string, unknown>;
      expect(calls[0]?.url).toContain("gemini-pro-latest");
      expect(proGenCfg["temperature"]).toBe(0.15);

      calls.length = 0;
      await geminiGenerateJson(
        { key: "test-key", mode: "fixed", fixedModel: "gemini-helium", complexModel: "" },
        "deep",
        "sys",
        "prompt",
      );
      const heliumGenCfg = (calls[0]?.body?.["generationConfig"] ?? {}) as Record<string, unknown>;
      expect(calls[0]?.url).toContain("gemini-helium");
      expect("temperature" in heliumGenCfg).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
