import { beforeEach, describe, expect, it } from "vitest";
import {
  classifyKacunaQuery,
  detectKacunaInputLang,
  getInstantLocalKacunaReply,
  isLightConversationalQuery,
  pickStrictMaleSpeechVoice,
  resetQuickReplyRotation,
} from "../talmud/utils/kacunaQuickReply";

describe("kacunaQuickReply", () => {
  beforeEach(() => {
    resetQuickReplyRotation();
  });

  it("detects Georgian, Hebrew, and English input languages accurately", () => {
    expect(detectKacunaInputLang("გესმის ჩემი ხმა?")).toBe("ka");
    expect(detectKacunaInputLang("אתה שומע אותי?")).toBe("he");
    expect(detectKacunaInputLang("can you hear me?")).toBe("en");
    expect(detectKacunaInputLang("123 !?", "he")).toBe("he");
  });

  it("answers all 20 everyday categories instantaneously in Georgian, Hebrew, and English", () => {
    const fixedNow = new Date(2026, 4, 15, 14, 7, 0); // Friday, 15 May 2026, 14:07

    const cases: Array<[string, string, "ka" | "he" | "en"]> = [
      ["გამარჯობა!", "greeting", "ka"],
      ["შალომ", "greeting", "ka"],
      ["שלום עליכם", "greeting", "he"],
      ["hello", "greeting", "en"],
      ["გესმის ჩემი ხმა?", "mic-check", "ka"],
      ["კაცუნა, გესმის ჩემი ხმა?", "mic-check", "ka"],
      ["שומע אותי?", "mic-check", "he"],
      ["can you hear me?", "mic-check", "en"],
      ["როგორ ხარ?", "wellbeing", "ka"],
      ["מה שלומך?", "wellbeing", "he"],
      ["how are you?", "wellbeing", "en"],
      ["ვინ ხარ?", "identity", "ka"],
      ["מי אתה?", "identity", "he"],
      ["who are you?", "identity", "en"],
      ["რა შეგიძლია?", "capabilities", "ka"],
      ["מה אתה יכול לעשות?", "capabilities", "he"],
      ["what can you do?", "capabilities", "en"],
      ["რომელი საათია?", "time", "ka"],
      ["מה השעה?", "time", "he"],
      ["what time is it?", "time", "en"],
      ["რა რიცხვია დღეს?", "date", "ka"],
      ["מה התאריך היום?", "date", "he"],
      ["what's the date?", "date", "en"],
      ["მზად ხარ?", "presence", "ka"],
      ["אתה כאן?", "presence", "he"],
      ["are you ready?", "presence", "en"],
      ["მადლობა", "thanks", "ka"],
      ["תודה רבה", "thanks", "he"],
      ["thank you", "thanks", "en"],
      ["ბოდიში", "politeness", "ka"],
      ["סליחה", "politeness", "he"],
      ["sorry", "politeness", "en"],
      ["გასაგებია", "ack", "ka"],
      ["סבבה", "ack", "he"],
      ["got it", "ack", "en"],
      ["ნახვამდის", "farewell", "ka"],
      ["להתראות", "farewell", "he"],
      ["goodbye", "farewell", "en"],
      ["მოყევი ხუმრობა", "joke", "ka"],
      ["ספר לי בדיחה", "joke", "he"],
      ["tell me a joke", "joke", "en"],
      ["დავიღალე", "motivation", "ka"],
      ["אני עייף", "motivation", "he"],
      ["I'm tired", "motivation", "en"],
      ["ერთი წამით", "pace", "ka"],
      ["רגע", "pace", "he"],
      ["hold on", "pace", "en"],
      ["რა ვისწავლოთ დღეს?", "study-idea", "ka"],
      ["מה נלמד היום?", "study-idea", "he"],
      ["what should we learn?", "study-idea", "en"],
      ["დამლოცე", "blessing", "ka"],
      ["תברך אותי", "blessing", "he"],
      ["bless me", "blessing", "en"],
      ["მუშაობ?", "status", "ka"],
      ["אתה עובד?", "status", "he"],
      ["are you online?", "status", "en"],
      ["სასიამოვნოა საუბარი", "compliment-chat", "ka"],
      ["כיף לדבר איתך", "compliment-chat", "he"],
      ["nice talking to you", "compliment-chat", "en"],
      ["რომელ ენებზე საუბრობ?", "languages", "ka"],
      ["באילו שפות אתה מדבר?", "languages", "he"],
      ["what languages do you speak?", "languages", "en"],
    ];

    for (const [phrase, expectedKind, expectedLang] of cases) {
      const reply = getInstantLocalKacunaReply(phrase, { now: fixedNow });
      expect(reply, `expected match for "${phrase}"`).not.toBeNull();
      expect(reply?.kind, `kind for "${phrase}"`).toBe(expectedKind);
      expect(reply?.lang, `lang for "${phrase}"`).toBe(expectedLang);
      expect(reply?.answerKa.length).toBeGreaterThan(4);
      expect(reply?.speechKa).toBe(reply?.answerKa);
    }

    // Verify live clock & date formatting uses provided Date
    expect(getInstantLocalKacunaReply("რა დროა?", { now: fixedNow })?.answerKa).toContain("14:07");
    expect(getInstantLocalKacunaReply("מה השעה?", { now: fixedNow })?.answerKa).toContain("14:07");
    expect(getInstantLocalKacunaReply("what time is it?", { now: fixedNow })?.answerKa).toContain(
      "14:07",
    );

    expect(getInstantLocalKacunaReply("რა დღეა დღეს?", { now: fixedNow })?.answerKa).toContain(
      "პარასკევი",
    );
    expect(getInstantLocalKacunaReply("איזה יום היום?", { now: fixedNow })?.answerKa).toContain(
      "יום שישי",
    );
    expect(getInstantLocalKacunaReply("what day is today?", { now: fixedNow })?.answerKa).toContain(
      "Friday",
    );
  });

  it("rotates warm chavruta replies without repeating back-to-back", () => {
    const first = getInstantLocalKacunaReply("გამარჯობა")?.answerKa;
    const second = getInstantLocalKacunaReply("გამარჯობა")?.answerKa;
    const third = getInstantLocalKacunaReply("გამარჯობა")?.answerKa;
    expect(new Set([first, second, third]).size).toBe(3);

    const joke1 = getInstantLocalKacunaReply("tell me a joke")?.answerKa;
    const joke2 = getInstantLocalKacunaReply("tell me a joke")?.answerKa;
    expect(joke1).not.toBe(joke2);
  });

  it("never intercepts substantive Torah or research questions in any language", () => {
    expect(getInstantLocalKacunaReply("გამარჯობა, ამიხსენი ბერახოთ 2ა")).toBeNull();
    expect(getInstantLocalKacunaReply("მადლობა, ახლა რაში განმარტე")).toBeNull();
    expect(getInstantLocalKacunaReply("რა არის კარმა და ჰალახა?")).toBeNull();
    expect(getInstantLocalKacunaReply("როდის იწყება შაბათი თბილისში?")).toBeNull();
    expect(getInstantLocalKacunaReply("שלום, תסביר לי רש״י על ברכות")).toBeNull();
    expect(getInstantLocalKacunaReply("hello, explain Tosafot on Shabbat 31a")).toBeNull();
  });

  it("routes instant-local, fast-chat, and deep-scholar appropriately", () => {
    expect(isLightConversationalQuery("ვინ ხარ?")).toBe(true);
    expect(isLightConversationalQuery("რა შეგიძლია?")).toBe(true);
    expect(isLightConversationalQuery("კარგია, ძალიან მშვენიერია")).toBe(true);
    expect(isLightConversationalQuery("რაში რას ამბობს ამ დაფზე?")).toBe(false);
    expect(isLightConversationalQuery("ვინ ხარ?", "deeper")).toBe(false);

    expect(classifyKacunaQuery("გესმის ჩემი ხმა?")).toBe("instant-local");
    expect(classifyKacunaQuery("ვინ ხარ?")).toBe("instant-local");
    expect(classifyKacunaQuery("მშვენიერია დღევანდელი საუბარი, მომწონს")).toBe("fast-chat");
    expect(classifyKacunaQuery("ამიხსენი ტოსაფოთი შაბათის 31ა-ზე")).toBe("deep-scholar");
    expect(classifyKacunaQuery("გესმის ჩემი ხმა?", { wasInterrupted: true })).toBe("deep-scholar");
    expect(classifyKacunaQuery("მადლობა", { followUpMode: "debate" })).toBe("deep-scholar");
  });

  it("strictly picks only a verified male voice matching the target language", () => {
    const osDefaultFemaleEn = { name: "Samantha Female", lang: "en-US", default: true };
    const maleEn = { name: "Microsoft David - English", lang: "en-US", default: false };
    const femaleKa = { name: "Nino Georgian", lang: "ka-GE", default: false };
    const maleKa = { name: "Giorgi Male", lang: "ka-GE", default: false };
    const femaleHe = { name: "Carmit", lang: "he-IL", default: false };
    const maleHe = { name: "Avri", lang: "he-IL", default: false };

    // Georgian with only female Georgian + male/female English MUST return null (never garbled English/female!)
    expect(pickStrictMaleSpeechVoice([osDefaultFemaleEn, maleEn, femaleKa], "ka")).toBeNull();

    // Georgian with verified male Georgian returns it
    expect(pickStrictMaleSpeechVoice([osDefaultFemaleEn, femaleKa, maleKa], "ka")).toBe(maleKa);

    // Hebrew accepts iw/he prefixes and rejects Carmit
    expect(pickStrictMaleSpeechVoice([osDefaultFemaleEn, femaleHe], "he")).toBeNull();
    expect(pickStrictMaleSpeechVoice([femaleHe, maleHe], "he")).toBe(maleHe);
    expect(pickStrictMaleSpeechVoice([{ name: "Asaf", lang: "iw-IL" }], "he")?.name).toBe("Asaf");

    // English rejects default female voice and selects David
    expect(pickStrictMaleSpeechVoice([osDefaultFemaleEn], "en")).toBeNull();
    expect(pickStrictMaleSpeechVoice([osDefaultFemaleEn, maleEn], "en")).toBe(maleEn);

    // Empty voice list returns null
    expect(pickStrictMaleSpeechVoice([], "ka")).toBeNull();
  });
});
