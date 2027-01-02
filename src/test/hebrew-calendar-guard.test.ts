import { describe, expect, it } from "vitest";
import {
  buildHebrewCalendarSnapshot,
  detectCalendarIntent,
  formatCalendarAnswer,
} from "../lib/hebrewCalendarHelper";
import { classifyKacunaQuery, getInstantLocalKacunaReply } from "../talmud/utils/kacunaQuickReply";
import { shouldAttachActiveDafContext } from "../talmud/utils/kacunaVoiceCommands";
import { tryRuleBasedClassification } from "../server/aiTierClassifier";

describe("Hebrew Calendar Guard & Active Daf Context Scoping", () => {
  const fixedShabbat = new Date("2027-01-02T14:00:00Z"); // Saturday, 23 Tevet 5787 (in UTC)

  it("detects calendar, date, time, holiday, and Shabbat intents in ka, he, and en", () => {
    expect(detectCalendarIntent("დღეს ებრაულად რა რიცხვია")).toBe("hebrew-date");
    expect(detectCalendarIntent("დღეს ებრაულად რა რიცხვია?")).toBe("hebrew-date");
    expect(detectCalendarIntent("ებრაული თარიღი")).toBe("hebrew-date");
    expect(detectCalendarIntent("დღეს იუდაიზმში რა დღეა?")).toBe("hebrew-date");
    expect(detectCalendarIntent("מה התאריך")).toBe("gregorian-date");
    expect(detectCalendarIntent("מה התאריך העברי היום?")).toBe("hebrew-date");
    expect(detectCalendarIntent("היום ביהדות")).toBe("hebrew-date");
    expect(detectCalendarIntent("what is the Hebrew date today")).toBe("hebrew-date");
    expect(detectCalendarIntent("is today Shabbat?")).toBe("shabbat-status");
    expect(detectCalendarIntent("what holiday is today?")).toBe("holiday-status");
    expect(detectCalendarIntent("shabbat times", { includeGeneralShabbatTimes: true })).toBe(
      "shabbat-status",
    );
    expect(detectCalendarIntent("זמני שבת", { includeGeneralShabbatTimes: true })).toBe(
      "shabbat-status",
    );
  });

  it("does not intercept substantive Torah/Halakha or city-specific Zmanim queries", () => {
    expect(detectCalendarIntent("როდის იწყება შაბათი თბილისში?")).toBeNull();
    expect(detectCalendarIntent("is it allowed to move a phone on Shabbat?")).toBeNull();
    expect(detectCalendarIntent("რა არის მუკცე შაბათს?")).toBeNull();
    expect(detectCalendarIntent("רש״י על ברכות דף כט")).toBeNull();
    expect(detectCalendarIntent("explain the Hebrew calendar in Rambam")).toBeNull();
  });

  it("computes deterministic timezone-aware Hebrew dates and Shabbat status", () => {
    const snap = buildHebrewCalendarSnapshot(fixedShabbat, "Asia/Tbilisi");
    expect(snap.isShabbat).toBe(true);
    expect(snap.hebrewMonthCanonical).toBe("Tevet");
    expect(snap.hebrewDay).toBeGreaterThanOrEqual(22);
    expect(snap.hebrewDay).toBeLessThanOrEqual(24);
    expect(snap.timezone).toBe("Asia/Tbilisi");

    const kaAnswer = formatCalendarAnswer("hebrew-date", "ka", {
      now: fixedShabbat,
      timezone: "Asia/Tbilisi",
    });
    expect(kaAnswer).not.toBeNull();
    expect(kaAnswer?.answer).toContain("ტევეთი");
    expect(kaAnswer?.answer).toContain("შაბათი");
    expect(kaAnswer?.answer).toContain("Asia/Tbilisi");

    const heAnswer = formatCalendarAnswer("hebrew-date", "he", {
      now: fixedShabbat,
      timezone: "Asia/Jerusalem",
    });
    expect(heAnswer?.answer).toContain("טבת");

    const enAnswer = formatCalendarAnswer("shabbat-status", "en", {
      now: fixedShabbat,
      timezone: "UTC",
    });
    expect(enAnswer?.answer).toContain("Shabbat");
  });

  it("routes Georgian/Hebrew/English Hebrew-date questions to 0ms instant-local replies", () => {
    const kaReply = getInstantLocalKacunaReply("დღეს ებრაულად რა რიცხვია", {
      now: fixedShabbat,
      timezone: "Asia/Tbilisi",
    });
    expect(kaReply).not.toBeNull();
    expect(kaReply?.kind).toBe("hebrew-date");
    expect(kaReply?.isCalendar).toBe(true);
    expect(kaReply?.lang).toBe("ka");
    expect(kaReply?.answerKa).toContain("ტევეთი");

    expect(classifyKacunaQuery("დღეს ებრაულად რა რიცხვია")).toBe("instant-local");
    expect(classifyKacunaQuery("היום ביהדות")).toBe("instant-local");
    expect(classifyKacunaQuery("what is the Hebrew date today")).toBe("instant-local");
  });

  it("classifies calendar queries as simple (needsRag: false) in 0ms in aiTierClassifier", () => {
    const ka = tryRuleBasedClassification("დღეს ებრაულად რა რიცხვია");
    expect(ka).not.toBeNull();
    expect(ka?.tier).toBe("simple");
    expect(ka?.needsRag).toBe(false);
    expect(ka?.ragTopN).toBe(0);
    expect(ka?.source).toBe("rule");

    const he = tryRuleBasedClassification("מה התאריך העברי היום?");
    expect(he?.tier).toBe("simple");
    expect(he?.needsRag).toBe(false);

    const en = tryRuleBasedClassification("shabbat times");
    expect(en?.tier).toBe("simple");
    expect(en?.needsRag).toBe(false);
  });

  it("prevents unrelated queries from inheriting active Daf context (Berakhot 29a)", () => {
    const activeDaf = {
      tractateId: "Berakhot",
      tractateKa: "ბერახოთი",
      tractateHe: "ברכות",
      dafId: "29a",
      excerpt: "רבי יהושע אומר עד שלוש שעות",
    };

    // Unrelated calendar, date, and general questions MUST NOT inherit Berakhot 29a.
    expect(
      shouldAttachActiveDafContext({
        question: "დღეს ებრაულად რა რიცხვია",
        activeDaf,
      }),
    ).toBe(false);
    expect(
      shouldAttachActiveDafContext({
        question: "what is the weather in Tbilisi?",
        activeDaf,
      }),
    ).toBe(false);
    expect(
      shouldAttachActiveDafContext({
        question: "is it allowed to move a phone on Shabbat?",
        activeDaf,
      }),
    ).toBe(false);
    expect(
      shouldAttachActiveDafContext({
        question: "give me a general quote about kindness",
        activeDaf,
        tier: "source_lookup",
        classifierRelevant: false,
      }),
    ).toBe(false);

    // Bare section keywords without current-page cues MUST NOT attach the open Daf.
    expect(
      shouldAttachActiveDafContext({
        question: "What does Rashi say about Shabbat?",
        activeDaf,
      }),
    ).toBe(false);
    expect(
      shouldAttachActiveDafContext({
        question: "რას ამბობს მიშნა სიკეთეზე?",
        activeDaf,
      }),
    ).toBe(false);
    // Follow-up mode after a non-Daf turn MUST NOT inherit the open Daf.
    expect(
      shouldAttachActiveDafContext({
        question: "ჩაუღრმავდი ამ საკითხს",
        activeDaf,
        followUpMode: "deeper",
        previousTurnDafScoped: false,
      }),
    ).toBe(false);

    // Explicit references to the current page/tractate/daf/commentary MUST attach activeDaf.
    expect(
      shouldAttachActiveDafContext({
        question: "ამ დაფზე რას ამბობს რაში?",
        activeDaf,
      }),
    ).toBe(true);
    expect(
      shouldAttachActiveDafContext({
        question: "What does Rashi say here?",
        activeDaf,
      }),
    ).toBe(true);
    expect(
      shouldAttachActiveDafContext({
        question: "What is happening on Berakhot 29a?",
        activeDaf,
      }),
    ).toBe(true);
    expect(
      shouldAttachActiveDafContext({
        question: "Explain this page",
        activeDaf,
      }),
    ).toBe(true);
    expect(
      shouldAttachActiveDafContext({
        question: "ჩაუღრმავდი ამ საკითხს",
        activeDaf,
        followUpMode: "deeper",
        previousTurnDafScoped: true,
      }),
    ).toBe(true);
    expect(
      shouldAttachActiveDafContext({
        question: "exact quote for Rabbi Yehoshua's opinion here",
        activeDaf,
        tier: "source_lookup",
        classifierRelevant: true,
      }),
    ).toBe(true);
  });
});
