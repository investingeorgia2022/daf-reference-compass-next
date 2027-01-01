import { describe, expect, it } from "vitest";
import {
  buildFullAnalysisSpeechText,
  doesDiscussionRelateToActiveScreen,
  getLiveAckPhrase,
  isDirectVoiceModeCommand,
  isInterruptCue,
  isKacunaPromptEcho,
  isLikelyEcho,
  isShortKacunaCommand,
  parseKacunaVoiceCommand,
} from "../talmud/utils/kacunaVoiceCommands";
import { ThinkingLevel } from "@google/genai/web";
import {
  resolveZmanimLocation,
  shouldRunBookLookup,
  shouldRunZmanimLookup,
} from "../server/universalScholarTools";
import {
  selectThinkingLevelForQuery,
  shouldUseWebSearchForQuery,
} from "../routes/api/talmud/ask-gemini";

describe("kacunaVoiceCommands", () => {
  it("parses Georgian source navigation and section focus voice commands accurately", () => {
    expect(parseKacunaVoiceCommand("გადადი პირველ წყაროზე")).toEqual({
      type: "focus-source-index",
      index: 0,
    });
    expect(parseKacunaVoiceCommand("მაჩვენე მეორე წყარო")).toEqual({
      type: "focus-source-index",
      index: 1,
    });
    expect(parseKacunaVoiceCommand("გახსენი მესამე წყარო")).toEqual({
      type: "focus-source-index",
      index: 2,
    });
    expect(parseKacunaVoiceCommand("ფოკუსირდი რაშიზე")).toEqual({
      type: "focus-section",
      section: "daf-section-rashi",
    });
    expect(parseKacunaVoiceCommand("მაჩვენე თოსაფოთი")).toEqual({
      type: "focus-section",
      section: "daf-section-tosafot",
    });
    expect(parseKacunaVoiceCommand("მიშნა")).toEqual({
      type: "focus-section",
      section: "daf-section-mishnah",
    });
  });

  it("does not swallow analytical questions about commentators as bare jump commands", () => {
    expect(parseKacunaVoiceCommand("რას ამბობს რაში ამ სუგიაზე?")).toEqual({ type: "none" });
    expect(parseKacunaVoiceCommand("რა განსხვავებაა რაშისა და თოსაფოთს შორის?")).toMatchObject({
      type: "follow-up",
      mode: "compare",
    });
  });

  it("parses all 8 natural voice follow-up modes, repeat, resume, and returns live male ack phrases", () => {
    expect(parseKacunaVoiceCommand("დააზუსტე")).toMatchObject({
      type: "follow-up",
      mode: "clarify",
    });
    expect(parseKacunaVoiceCommand("უფრო ღრმად")).toMatchObject({
      type: "follow-up",
      mode: "deeper",
    });
    expect(parseKacunaVoiceCommand("მეტი წყარო")).toMatchObject({
      type: "follow-up",
      mode: "more-sources",
    });
    expect(parseKacunaVoiceCommand("შევეკამათოთ")).toMatchObject({
      type: "follow-up",
      mode: "debate",
    });
    expect(parseKacunaVoiceCommand("მოკლედ")).toMatchObject({
      type: "follow-up",
      mode: "summary",
    });
    expect(parseKacunaVoiceCommand("შეცდომაა, სხვა კუთხით ამიხსენი")).toMatchObject({
      type: "follow-up",
      mode: "correct",
    });
    expect(parseKacunaVoiceCommand("მაგალითი მომიყვანე პრაქტიკულად")).toMatchObject({
      type: "follow-up",
      mode: "example",
    });
    expect(parseKacunaVoiceCommand("შეადარე რაში და თოსაფოთი")).toMatchObject({
      type: "follow-up",
      mode: "compare",
    });
    expect(parseKacunaVoiceCommand("გაიმეორე თავიდან")).toEqual({ type: "repeat" });
    expect(parseKacunaVoiceCommand("გააგრძელე სადაც გაჩერდი")).toEqual({ type: "resume" });

    expect(isDirectVoiceModeCommand("დააზუსტე")).toBe(true);
    expect(isDirectVoiceModeCommand("გააგრძელე")).toBe(true);
    expect(isDirectVoiceModeCommand("გაიმეორე")).toBe(true);
    expect(isDirectVoiceModeCommand("რა არის შაბათი")).toBe(false);

    expect(getLiveAckPhrase("clarify").length).toBeGreaterThan(5);
    expect(getLiveAckPhrase("debate")).toContain("კამათ");
    expect(getLiveAckPhrase("correct")).toContain("შენიშვნ");
    expect(getLiveAckPhrase("example")).toContain("მაგალით");
    expect(getLiveAckPhrase("compare")).toContain("შევადარ");
    expect(getLiveAckPhrase("general").length).toBeGreaterThan(5);
  });

  it("parses stop and conversation reset commands", () => {
    expect(parseKacunaVoiceCommand("გაჩერდი")).toEqual({ type: "stop" });
    expect(parseKacunaVoiceCommand("არაფერი")).toEqual({ type: "stop" });
    expect(parseKacunaVoiceCommand("გაასუფთავე საუბარი")).toEqual({ type: "reset-history" });
    expect(parseKacunaVoiceCommand("თავიდან დავიწყოთ")).toEqual({ type: "reset-history" });
  });

  it("accepts meaningful short Georgian follow-up cues while rejecting filler noise", () => {
    expect(isShortKacunaCommand("რატომ?")).toBe(true);
    expect(isShortKacunaCommand("რაში")).toBe(true);
    expect(isShortKacunaCommand("კიდევ")).toBe(true);
    expect(isShortKacunaCommand("ჰო")).toBe(false);
    expect(isShortKacunaCommand("მმ აჰა")).toBe(false);
  });

  it("assembles complete multi-era analysis speech text in historical order without duplicating blanks", () => {
    const script = buildFullAnalysisSpeechText({
      answerKa: "მთავარი პასუხი კრიათ შმაზე.",
      sugyaAnalysisKa: "გემარა იკვლევს საღამოს დროს.",
      geonimKa: "გეონიმის განმარტება.",
      rishonimKa: "რაში და თოსაფოთი განმარტავენ.",
      acharonimKa: "შულხან ყარუხი და მიშნა ბერურა.",
      acharoneiAcharonimKa: "თანამედროვე ფოსკიმები.",
      halachaTakeawayKa: "მიმართეთ თქვენს რაბინს.",
      unverifiedNotesKa: "ზუსტი ციტატა გადაამოწმეთ בפנים.",
    });

    expect(script).toContain("მთავარი პასუხი კრიათ შმაზე.");
    expect(script).toContain("სუგიას ანალიზი. გემარა იკვლევს საღამოს დროს.");
    expect(script).toContain("გეონიმის პერიოდი. გეონიმის განმარტება.");
    expect(script).toContain("რიშონიმის კომენტარები. რაში და თოსაფოთი განმარტავენ.");
    expect(script).toContain("ახარონიმი და კოდექსები. შულხან ყარუხი და მიშნა ბერურა.");
    expect(script).toContain("ახარონე ახარონიმი და თანამედროვე ფოსკიმები. თანამედროვე ფოსკიმები.");
    expect(script.indexOf("გეონიმის პერიოდი")).toBeLessThan(
      script.indexOf("რიშონიმის კომენტარები"),
    );
    expect(script.indexOf("რიშონიმის კომენტარები")).toBeLessThan(
      script.indexOf("ახარონიმი და კოდექსები"),
    );
  });

  it("includes interruption acknowledgment before main answer in spoken script", () => {
    const script = buildFullAnalysisSpeechText({
      interruptionAckKa: "კარგი შენიშვნაა, სწორედ ამაზე შევჩერდეთ.",
      answerKa: "აქ რაში და თოსაფოთი სხვადასხვა კრიტერიუმს იყენებენ.",
    });
    expect(script.startsWith("კარგი შენიშვნაა")).toBe(true);
    expect(script).toContain("აქ რაში და თოსაფოთი");
  });

  it("filters speaker echo while recognizing genuine Georgian interruption cues", () => {
    const assistant = "საღამოს კრიათ შმას კითხვა იწყება ვარსკვლავების გამოჩენისთანავე";
    expect(isLikelyEcho("კრიათ შმას კითხვა იწყება", assistant)).toBe(true);
    expect(isLikelyEcho("მოიცა რაში სხვაგვარად ამბობს", assistant)).toBe(false);
    expect(isInterruptCue("მოიცა, არ გეთანხმები")).toBe(true);
    expect(isInterruptCue("უფრო ღრმად ამიხსენი")).toBe(true);
    expect(isInterruptCue("მშვენიერი ამინდია დღეს")).toBe(false);
  });

  it("blocks 'გისმენთ' self-trigger loops and detects whether discussion relates to the open daf", () => {
    expect(isKacunaPromptEcho("გისმენთ")).toBe(true);
    expect(isKacunaPromptEcho("გისმენ")).toBe(true);
    expect(parseKacunaVoiceCommand("გისმენთ")).toEqual({ type: "none" });
    expect(isShortKacunaCommand("გისმენთ")).toBe(false);
    expect(isShortKacunaCommand("გამარჯობა")).toBe(true);

    const openShabbatDaf = {
      tractateId: "Shabbat",
      tractateKa: "შაბათი",
      tractateHe: "שבת",
      dafId: "147a",
    };

    // Directly about the open Gemara daf -> true
    expect(
      doesDiscussionRelateToActiveScreen({
        isGlobeOpen: false,
        activeDaf: openShabbatDaf,
        question: "რას ამბობს რაში ამ დაფზე?",
      }),
    ).toBe(true);
    expect(
      doesDiscussionRelateToActiveScreen({
        isGlobeOpen: false,
        activeDaf: openShabbatDaf,
        question: "ახსენი შაბათის 147a გემარა",
      }),
    ).toBe(true);

    // Unrelated general question while Shabbat 147a is open -> false
    expect(
      doesDiscussionRelateToActiveScreen({
        isGlobeOpen: false,
        activeDaf: openShabbatDaf,
        question: "როდის არის დღეს მზის ჩასვლა თბილისში?",
      }),
    ).toBe(false);
    expect(
      doesDiscussionRelateToActiveScreen({
        isGlobeOpen: false,
        activeDaf: openShabbatDaf,
        question: "რა არის კვანტური ფიზიკა?",
      }),
    ).toBe(false);

    // On 3D Orbs screen -> always false
    expect(
      doesDiscussionRelateToActiveScreen({
        isGlobeOpen: true,
        activeDaf: openShabbatDaf,
        question: "რას ამბობს რაში ამ დაფზე?",
      }),
    ).toBe(false);
  });
});

describe("universalScholarTools", () => {
  it("detects live Zmanim and online book lookup intents accurately", () => {
    expect(shouldRunZmanimLookup("დღეს როდის არის კერიათ შემაყის ბოლო დრო?")).toBe(true);
    expect(shouldRunZmanimLookup("როდის არის მზის ჩასვლა ბათუმში?")).toBe(true);
    expect(shouldRunZmanimLookup("What time is sunset in Jerusalem?")).toBe(true);
    expect(shouldRunZmanimLookup("რა არის კვანტური ფიზიკა?")).toBe(false);

    expect(shouldRunBookLookup("მირჩიე კარგი წიგნი იუდაიზმის ისტორიაზე")).toBe(true);
    expect(shouldRunBookLookup("Recommend a book about astronomy")).toBe(true);
  });

  it("resolves Zmanim city from explicit question mention, browser timezone, or Georgian default", () => {
    expect(resolveZmanimLocation("მზის ჩასვლა ბათუმში").cityEn).toBe("Batumi");
    expect(resolveZmanimLocation("ზმანიმ იერუსალიმში").cityEn).toBe("Jerusalem");
    expect(
      resolveZmanimLocation("როდის არის კრიათ შმა?", { timezone: "America/New_York" }).cityEn,
    ).toBe("New York");
    expect(resolveZmanimLocation("როდის არის მზის ჩასვლა?").cityEn).toBe("Tbilisi");
  });

  it("gates Google Search grounding and selects balanced ThinkingLevel without losing depth", () => {
    // Open active-daf question -> skip web search, MEDIUM thinking
    expect(
      shouldUseWebSearchForQuery({
        question: "რას ამბობს რაში ამ დაფზე?",
        hasActiveDafExcerpt: true,
      }),
    ).toBe(false);
    expect(selectThinkingLevelForQuery({ useWebSearch: false })).toBe(ThinkingLevel.MEDIUM);

    // Quick follow-ups -> skip web search, LOW thinking
    expect(
      shouldUseWebSearchForQuery({
        question: "დააზუსტე",
        followUpMode: "clarify",
      }),
    ).toBe(false);
    expect(selectThinkingLevelForQuery({ followUpMode: "clarify", useWebSearch: false })).toBe(
      ThinkingLevel.LOW,
    );
    expect(selectThinkingLevelForQuery({ followUpMode: "summary", useWebSearch: false })).toBe(
      ThinkingLevel.LOW,
    );
    expect(selectThinkingLevelForQuery({ followUpMode: "example", useWebSearch: false })).toBe(
      ThinkingLevel.LOW,
    );

    // Deep complex non-web debate/deeper/compare -> skip web search, keep HIGH thinking
    expect(
      shouldUseWebSearchForQuery({
        question: "შევეკამათოთ რაშის არგუმენტზე",
        followUpMode: "debate",
        hasActiveDafExcerpt: true,
      }),
    ).toBe(false);
    expect(selectThinkingLevelForQuery({ followUpMode: "debate", useWebSearch: false })).toBe(
      ThinkingLevel.HIGH,
    );

    // Live Zmanim already fetched -> skip web search, LOW thinking
    expect(
      shouldUseWebSearchForQuery({
        question: "როდის არის მზის ჩასვლა თბილისში?",
        hasLiveZmanim: true,
      }),
    ).toBe(false);
    expect(selectThinkingLevelForQuery({ useWebSearch: false, hasLiveZmanim: true })).toBe(
      ThinkingLevel.LOW,
    );

    // General web / news / explicit more-sources / online books -> enable web search, MEDIUM thinking
    expect(
      shouldUseWebSearchForQuery({
        question: "რა სიახლეებია კვანტურ ფიზიკაში 2026 წელს?",
      }),
    ).toBe(true);
    expect(
      shouldUseWebSearchForQuery({
        question: "მეტი წყარო",
        followUpMode: "more-sources",
        hasActiveDafExcerpt: true,
      }),
    ).toBe(true);
    expect(
      shouldUseWebSearchForQuery({
        question: "მირჩიე წიგნი",
        hasOnlineBooks: true,
      }),
    ).toBe(true);
    expect(selectThinkingLevelForQuery({ followUpMode: "debate", useWebSearch: true })).toBe(
      ThinkingLevel.MEDIUM,
    );
  });
});
