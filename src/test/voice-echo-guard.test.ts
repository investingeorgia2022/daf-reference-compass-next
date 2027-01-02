import { describe, expect, it } from "vitest";
import {
  BARGE_IN_SETTLE_MS,
  ECHO_GUARD_WINDOW_MS,
  POST_SPEECH_COOLDOWN_MS,
  isRecentAssistantEcho,
  normalizeEchoText,
} from "../lib/voiceEchoGuard";

describe("voiceEchoGuard", () => {
  it("exports expected half-duplex timing constants", () => {
    expect(POST_SPEECH_COOLDOWN_MS).toBe(700);
    expect(BARGE_IN_SETTLE_MS).toBe(150);
    expect(ECHO_GUARD_WINDOW_MS).toBe(2000);
  });

  it("normalizes Georgian, Hebrew with nikud, and English punctuation", () => {
    expect(normalizeEchoText("შაბათს, სინათლის ანთება!")).toBe("შაბათს სინათლის ანთება");
    expect(normalizeEchoText("שָׁלוֹם עֲלֵיכֶם — בְּרָכוֹת כ״ט:")).toBe("שלום עליכם ברכות כ ט");
    expect(normalizeEchoText("  Hello,   Shabbat Shalom?! ")).toBe("hello shabbat shalom");
  });

  it("treats empty or punctuation-only transcripts as ignorable echo", () => {
    expect(isRecentAssistantEcho("", "anything", 0, 1000)).toBe(true);
    expect(isRecentAssistantEcho("   ... !!! ", "Shalom", Date.now())).toBe(true);
  });

  it("detects exact substring and tail echo within the 2-second post-speech window", () => {
    const endedAt = 10_000;
    const spoken =
      "დღეს ებრაული კალენდრით არის 23 ტევეთი, 5787 წელი. შაბათი მოდის პარასკევს საღამოს.";

    expect(
      isRecentAssistantEcho("შაბათი მოდის პარასკევს საღამოს", spoken, endedAt, endedAt + 400),
    ).toBe(true);

    expect(isRecentAssistantEcho("23 ტევეთი 5787 წელი", spoken, endedAt, endedAt + 1900)).toBe(
      true,
    );
  });

  it("detects Hebrew nikud-stripped echo and multi-word >=60% overlap", () => {
    const endedAt = 5_000;
    const spoken = "לְפִי הַשּׁוּלְחָן עָרוּךְ אָסוּר לְהַדְלִיק אוֹר בְּשַׁבָּת";

    expect(isRecentAssistantEcho("אסור להדליק אור בשבת", spoken, endedAt, endedAt + 600)).toBe(
      true,
    );

    // 2 of 3 words overlap (66.7% >= 60%)
    expect(isRecentAssistantEcho("אור בשבת עכשיו", spoken, endedAt, endedAt + 600)).toBe(true);
  });

  it("detects single trailing word and exact substring echo within the 2-second window", () => {
    const endedAt = 8_000;
    const spoken =
      "This is a detailed explanation about keeping the laws of Shabbat peacefully at home";

    expect(isRecentAssistantEcho("peacefully", spoken, endedAt, endedAt + 500)).toBe(true);
    // Exact substrings from the just-spoken utterance are also suppressed during the 2s window
    expect(isRecentAssistantEcho("detailed", spoken, endedAt, endedAt + 500)).toBe(true);
    // Unrelated word is allowed through
    expect(isRecentAssistantEcho("passover", spoken, endedAt, endedAt + 500)).toBe(false);
  });

  it("allows genuinely new questions even during the echo guard window", () => {
    const endedAt = 12_000;
    const spoken = "The blessing before bread is Hamotzi Lechem Min Haaretz.";

    expect(
      isRecentAssistantEcho("What is the blessing over wine?", spoken, endedAt, endedAt + 300),
    ).toBe(false);
  });

  it("expires echo suppression once more than 2000ms have passed since TTS ended", () => {
    const endedAt = 20_000;
    const spoken = "Shabbat shalom and have a wonderful evening.";

    expect(
      isRecentAssistantEcho("Shabbat shalom", spoken, endedAt, endedAt + ECHO_GUARD_WINDOW_MS + 1),
    ).toBe(false);
  });
});
