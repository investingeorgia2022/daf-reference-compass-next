import { detectCalendarIntent } from "../../lib/hebrewCalendarHelper";

export type KacunaFollowUpMode =
  "clarify" | "deeper" | "more-sources" | "debate" | "summary" | "correct" | "example" | "compare";

export interface KacunaSpeechAnalysisFields {
  interruptionAckKa?: string;
  answerKa?: string;
  sugyaAnalysisKa?: string;
  geonimKa?: string;
  rishonimKa?: string;
  acharonimKa?: string;
  acharoneiAcharonimKa?: string;
  halachaTakeawayKa?: string;
  unverifiedNotesKa?: string;
}

export type KacunaVoiceCommand =
  | { type: "stop" }
  | { type: "reset-history" }
  | { type: "repeat" }
  | { type: "resume" }
  | { type: "speak-last" }
  | { type: "follow-up"; mode: KacunaFollowUpMode; defaultPrompt: string }
  | { type: "focus-source-index"; index: number }
  | {
      type: "focus-section";
      section:
        "daf-section-mishnah" | "daf-section-gemara" | "daf-section-rashi" | "daf-section-tosafot";
    }
  | { type: "none" };

const STOP_WORDS = [
  "არაფერი",
  "გაჩერდი",
  "სტოპ",
  "გაქრი",
  "დამალე",
  "დაიმალე",
  "stop",
  "nothing",
  "goodbye",
  "hide",
];

const RESET_PHRASES = [
  "გაასუფთავე საუბარი",
  "თავიდან დავიწყოთ",
  "ახალი საუბარი",
  "დაივიწყე წინა",
  "წაშალე საუბარი",
  "clear history",
  "reset chat",
];

const REPEAT_PHRASES = [
  "გაიმეორე",
  "თავიდან წაიკითხე",
  "თავიდან მითხარი",
  "თავიდან თქვი",
  "კიდევ ერთხელ წაიკითხე",
  "კიდევ ერთხელ მითხარი",
  "repeat",
  "say again",
  "from the beginning",
  "חזור",
  "מהתחלה",
];

const RESUME_PHRASES = [
  "გააგრძელე",
  "სადაც გაჩერდი",
  "იქიდან გააგრძელე",
  "შუა ადგილიდან",
  "განაგრძე",
  "continue",
  "resume",
  "keep going",
  "המשך",
];

const SPEAK_NOW_PHRASES = [
  "ილაპარაკე",
  "დაიწყე ლაპარაკი",
  "რატომ არ ლაპარაკობ",
  "რატომ არ იწყებ ლაპარაკს",
  "ხმა არ ისმის",
  "არ ისმის",
  "ხმამაღლა წაიკითხე",
  "ხმამაღლა",
  "წაიკითხე",
  "თქვი ხმამაღლა",
  "read aloud",
  "speak",
  "why aren't you speaking",
];

const ORDINAL_PATTERNS: Array<{ index: number; patterns: RegExp[] }> = [
  {
    index: 0,
    patterns: [/(?:^|[^\p{L}\p{N}])(?:პირველ\p{L}*|1-?ლი|1|one|first)(?:$|[^\p{L}\p{N}])/iu],
  },
  {
    index: 1,
    patterns: [/(?:^|[^\p{L}\p{N}])(?:მეორ\p{L}*|2-?ე|2|two|second)(?:$|[^\p{L}\p{N}])/iu],
  },
  {
    index: 2,
    patterns: [/(?:^|[^\p{L}\p{N}])(?:მესამ\p{L}*|3-?ე|3|three|third)(?:$|[^\p{L}\p{N}])/iu],
  },
  {
    index: 3,
    patterns: [/(?:^|[^\p{L}\p{N}])(?:მეოთხ\p{L}*|4-?ე|4|four|fourth)(?:$|[^\p{L}\p{N}])/iu],
  },
  {
    index: 4,
    patterns: [/(?:^|[^\p{L}\p{N}])(?:მეხუთ\p{L}*|5-?ე|5|five|fifth)(?:$|[^\p{L}\p{N}])/iu],
  },
];

const SOURCE_NAV_HINT =
  /(წყარო|ციტატა|source|გადადი|მაჩვენე|გახსენი|ფოკუს|focus|open|show|go to)/iu;

const MODE_DEFINITIONS: Array<{
  mode: KacunaFollowUpMode;
  labelKa: string;
  ackKa: string;
  defaultPrompt: string;
  patterns: RegExp[];
}> = [
  {
    mode: "correct",
    labelKa: "შესწორება / სხვა კუთხე",
    ackKa: "კარგი შენიშვნაა, მოდი შევასწოროთ და სხვა კუთხით შევხედოთ.",
    defaultPrompt:
      "გააანალიზე შენიშვნა, შეასწორე შესაძლო უზუსტობა და ახსენი ეს საკითხი სხვა კუთხით სრული მრავალდონიანი ანალიზით.",
    patterns: [
      /(შეცდომ|უზუსტობ|ეგრე არ|ასე არ|სხვა კუთხ|სხვანაირად|მეორე მხრივ|wrong|incorrect|mistake|reframe|different angle|טעות|זווית אחרת)/iu,
    ],
  },
  {
    mode: "debate",
    labelKa: "კამათი / დისკუსია",
    ackKa: "მზად ვარ კამათისთვის, მოდი განვიხილოთ საპირისპირო არგუმენტი.",
    defaultPrompt:
      "წარმოადგინე ყველაზე ძლიერი საპირისპირო არგუმენტი და გამართე სრული მრავალდონიანი დისკუსია.",
    patterns: [
      /(შევეკამათ|ვიკამათ|არ გეთანხმ|არ ვეთანხმ|საპირისპირო|კამათ|დისკუსი|debate|disagree|counterargument|challenge me|להתווכח|לא מסכים)/iu,
    ],
  },
  {
    mode: "deeper",
    labelKa: "უფრო ღრმად",
    ackKa: "საინტერესოა, ახლავე უფრო ღრმად გავარჩიოთ.",
    defaultPrompt:
      "ჩაუღრმავდი ამ საკითხს კიდევ უფრო ღრმად — დაამატე ძირითადი გარჩევა, ნიუანსები და სრული მრავალდონიანი ანალიზი.",
    patterns: [
      /(უფრო\s*ღრმ|ჩაუღრმ|ღრმად|სიღრმე|დეტალურად|ვრცლად|go deeper|deeper|in depth|more detail|לעומק)/iu,
    ],
  },
  {
    mode: "more-sources",
    labelKa: "მეტი წყარო",
    ackKa: "კარგი, მოვძებნოთ დამატებითი გადამოწმებული წყაროები.",
    defaultPrompt:
      "მოიყვანე დამატებითი გადამოწმებული პირველწყაროები, წიგნები და კომენტატორები ამ თემაზე.",
    patterns: [
      /(მეტი\s*წყარო|დამატებითი\s*წყარო|კიდევ\s*წყარო|სხვა\s*წყარო|წყაროები\s*მოიყვანე|more sources|additional sources|cite more|עוד מקורות)/iu,
    ],
  },
  {
    mode: "compare",
    labelKa: "ავტორების შედარება",
    ackKa: "კარგი, შევადაროთ ავტორები და მათი განსხვავებები.",
    defaultPrompt:
      "შეადარე მთავარი ავტორების, კომენტატორებისა და თაობების პოზიციები და მკაფიოდ აჩვენე განსხვავებები.",
    patterns: [
      /(შეადარ|განსხვავებ|ავტორებ|კომენტატორების\s*შედარ|ვინ\s*რას\s*ამბობს|compare|difference between|השוואה)/iu,
    ],
  },
  {
    mode: "example",
    labelKa: "მაგალითი და პრაქტიკა",
    ackKa: "ახლავე მოვიყვან ცხად მაგალითსა და პრაქტიკულ გამოყენებას.",
    defaultPrompt:
      "მოიყვანე ცხადი, ცხოვრებისეული მაგალითი და პრაქტიკული გამოყენება სრული ანალიზის კონტექსტში.",
    patterns: [
      /(მაგალით|პრაქტიკულ|ცხოვრებაში\s*როგორ|რეალურ\s*მაგალით|example|practical|in practice|דוגמה)/iu,
    ],
  },
  {
    mode: "clarify",
    labelKa: "დაზუსტება",
    ackKa: "კარგი, მოდი უფრო მკაფიოდ დავაზუსტოთ.",
    defaultPrompt:
      "უფრო მკაფიოდ და კონკრეტული ახსნით დააზუსტე წინა პასუხი სრული მრავალდონიანი კონტექსტით.",
    patterns: [
      /(დააზუსტ|უფრო\s*მკაფი|ვერ\s*გავიგე|უფრო\s*გასაგებ|განმარტე\s*უკეთ|clarify|be more specific|explain better|להבהיר)/iu,
    ],
  },
  {
    mode: "summary",
    labelKa: "მოკლე შეჯამება",
    ackKa: "კარგი, მოკლედ შევაჯამებ მთავარ აზრს.",
    defaultPrompt: "შეაჯამე მთავარი აზრი მოკლედ, მკაფიოდ და თაობების ძირითადი კონტექსტით.",
    patterns: [/(მოკლედ|შეაჯამ|მოკლე\s*შეჯამ|საბოლოოდ\s*მოკლ|summary|summarize|in short|בקיצור)/iu],
  },
];

export const KACUNA_MODE_LABELS: Record<KacunaFollowUpMode, string> = Object.fromEntries(
  MODE_DEFINITIONS.map((def) => [def.mode, def.labelKa]),
) as Record<KacunaFollowUpMode, string>;

const SHORT_FOLLOWUP_TOKENS = new Set([
  "რატომ",
  "როგორ",
  "როდის",
  "სად",
  "ვინ",
  "რაში",
  "თოსაფოთი",
  "თოსაფოთ",
  "მიშნა",
  "გემარა",
  "რამბამი",
  "რამბამ",
  "გეონიმ",
  "რიშონიმ",
  "ახარონიმ",
  "ჰალახა",
  "კიდევ",
  "შემდეგი",
  "უკან",
  "განაგრძე",
  "გააგრძელე",
  "გაიმეორე",
  "თავიდან",
  "დააზუსტე",
  "შევეკამათოთ",
  "შეადარე",
  "მაგალითი",
  "შეცდომაა",
  "ვრცლად",
  "ღრმად",
  "მოკლედ",
  "შეაჯამე",
  "განსხვავება",
  "წყარო",
  "ილაპარაკე",
  "წაიკითხე",
  "ხმა",
  "ხმამაღლა",
  "გამარჯობა",
  "სალამი",
  "შალომ",
  "ამიხსენი",
  "მომიყევი",
  "დავიწყოთ",
  "პირველი",
  "მეორე",
  "მესამე",
  "მეოთხე",
  "მეხუთე",
  "why",
  "rashi",
  "tosafot",
  "mishnah",
  "gemara",
  "more",
  "next",
  "back",
  "source",
  "clarify",
  "deeper",
  "debate",
  "compare",
  "example",
  "repeat",
  "resume",
  "continue",
  "summary",
  "hello",
  "shalom",
  "explain",
]);

const INTERRUPT_CUES = [
  "მოიცა",
  "დაიცა",
  "შეჩერდი",
  "გაჩერდი",
  "არა",
  "მაგრამ",
  "დააზუსტე",
  "მოკლედ",
  "შეაჯამე",
  "ღრმად",
  "უფრო ღრმად",
  "წყარო",
  "მეტი წყარო",
  "შეკითხვა",
  "ერთი წუთი",
  "სხვაგვარად",
  "სხვა კუთხით",
  "შეცდომა",
  "მაგალითი",
  "შეადარე",
  "განსხვავება",
  "გაიმეორე",
  "გააგრძელე",
  "თავიდან",
  "ვერ გავიგე",
  "არ გეთანხმები",
  "შევეკამათ",
  "wait",
  "hold on",
  "stop",
  "excuse me",
  "no",
  "but",
  "clarify",
  "deeper",
  "compare",
  "example",
  "repeat",
  "resume",
  "continue",
  "חכה",
  "רגע",
  "לא",
  "אבל",
];

function normalizeText(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

export function getLiveAckPhrase(modeOrIntent?: KacunaFollowUpMode | "general"): string {
  if (modeOrIntent && modeOrIntent !== "general") {
    const found = MODE_DEFINITIONS.find((def) => def.mode === modeOrIntent);
    if (found) return found.ackKa;
  }
  return "კარგი, მოიცა — ახლავე განვიხილოთ.";
}

export function isInterruptCue(raw: string): boolean {
  const normalized = normalizeText(raw);
  if (!normalized) return false;
  return INTERRUPT_CUES.some((cue) => {
    if (normalized === cue) return true;
    return cue.length >= 3 && normalized.includes(cue);
  });
}

/**
 * Returns true when a recognized speech transcript closely overlaps with what Smart Kacuna
 * is currently speaking aloud (likely speaker echo rather than a real user interruption).
 */
export function isLikelyEcho(candidateRaw: string, assistantCurrentRaw: string): boolean {
  const candidateTokens = normalizeText(candidateRaw)
    .split(" ")
    .filter((w) => w.length >= 2);
  if (candidateTokens.length === 0) return true;

  const assistantNormalized = normalizeText(assistantCurrentRaw);
  if (!assistantNormalized) return false;

  const assistantSet = new Set(assistantNormalized.split(" ").filter((w) => w.length >= 2));
  if (assistantSet.size === 0) return false;

  const candidatePhrase = candidateTokens.join(" ");
  if (candidateTokens.length >= 2 && assistantNormalized.includes(candidatePhrase)) {
    return true;
  }

  let matched = 0;
  for (const token of candidateTokens) {
    if (assistantSet.has(token)) {
      matched += 1;
      continue;
    }
    if (token.length >= 4) {
      for (const aTok of assistantSet) {
        if (
          aTok.length >= 4 &&
          (aTok.startsWith(token.slice(0, 4)) || token.startsWith(aTok.slice(0, 4)))
        ) {
          matched += 1;
          break;
        }
      }
    }
  }

  return matched / candidateTokens.length >= 0.55;
}

export function isShortKacunaCommand(raw: string): boolean {
  const cleaned = normalizeText(raw);
  if (!cleaned) return false;
  const words = cleaned.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;
  return words.some((word) => {
    if (SHORT_FOLLOWUP_TOKENS.has(word)) return true;
    for (const token of SHORT_FOLLOWUP_TOKENS) {
      if (token.length >= 4 && word.startsWith(token)) return true;
    }
    return false;
  });
}

export function isDirectVoiceModeCommand(raw: string): boolean {
  const parsed = parseKacunaVoiceCommand(raw);
  return (
    parsed.type === "follow-up" ||
    parsed.type === "repeat" ||
    parsed.type === "resume" ||
    parsed.type === "speak-last" ||
    parsed.type === "stop" ||
    parsed.type === "reset-history" ||
    parsed.type === "focus-source-index"
  );
}

export function parseKacunaVoiceCommand(raw: string): KacunaVoiceCommand {
  const trimmed = raw.trim();
  const normalized = normalizeText(trimmed);
  if (!normalized) return { type: "none" };

  const words = normalized.split(" ").filter(Boolean);

  if (RESET_PHRASES.some((phrase) => normalized.includes(phrase))) {
    return { type: "reset-history" };
  }

  if (words.length <= 5 && REPEAT_PHRASES.some((phrase) => normalized.includes(phrase))) {
    return { type: "repeat" };
  }

  if (words.length <= 6 && RESUME_PHRASES.some((phrase) => normalized.includes(phrase))) {
    return { type: "resume" };
  }

  if (words.length <= 7 && SPEAK_NOW_PHRASES.some((phrase) => normalized.includes(phrase))) {
    return { type: "speak-last" };
  }

  if (
    STOP_WORDS.some((word) => {
      if (normalized === word) return true;
      return word.length >= 4 && normalized.includes(word);
    })
  ) {
    return { type: "stop" };
  }

  // Only treat ordinal references as source navigation when accompanied by a source/focus/nav cue
  if (SOURCE_NAV_HINT.test(normalized)) {
    const hasSourceWord = /(წყარო|ციტატა|source)/iu.test(normalized);
    for (const entry of ORDINAL_PATTERNS) {
      if (entry.patterns.some((re) => re.test(normalized)) && hasSourceWord) {
        return { type: "focus-source-index", index: entry.index };
      }
    }
  }

  // Natural voice debate & refinement commands (short/medium utterances or explicit interjections)
  if (words.length <= 9) {
    for (const def of MODE_DEFINITIONS) {
      if (def.patterns.some((re) => re.test(normalized))) {
        return {
          type: "follow-up",
          mode: def.mode,
          defaultPrompt: def.defaultPrompt,
        };
      }
    }
  }

  // Explicit focus/show commands for active-daf sections (avoid swallowing deep analytical questions)
  const isSectionJumpPhrase =
    /(მაჩვენე|ფოკუს|გადადი|გახსენი|გადაიყვანე|ჩართე|focus|show|open|go to)/iu.test(normalized) ||
    words.length <= 2;

  const isQuestionAboutCommentator =
    /(\?|რას ამბობს|რას ფიქრობს|რატომ|როგორ|შეადარე|განსხვავება|ახსენი|მომიყევი)/iu.test(trimmed);

  if (isSectionJumpPhrase && !isQuestionAboutCommentator) {
    if (/(რაში|რაშზე|rashi|רש["״׳']י)/iu.test(normalized)) {
      return { type: "focus-section", section: "daf-section-rashi" };
    }
    if (/(თოსაფოთ|tosafot|תוספות)/iu.test(normalized)) {
      return { type: "focus-section", section: "daf-section-tosafot" };
    }
    if (/(მიშნა|mishnah|משנה)/iu.test(normalized)) {
      return { type: "focus-section", section: "daf-section-mishnah" };
    }
    if (/(გემარა|gemara|גמרא)/iu.test(normalized)) {
      return { type: "focus-section", section: "daf-section-gemara" };
    }
  }

  return { type: "none" };
}

export function buildFullAnalysisSpeechText(result: KacunaSpeechAnalysisFields | null): string {
  if (!result) return "";
  const segments: string[] = [];

  const pushSection = (heading: string | null, content?: string) => {
    const clean = (content || "").replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (segments.some((existing) => existing === clean || existing.endsWith(clean))) return;
    segments.push(heading ? `${heading}. ${clean}` : clean);
  };

  pushSection(null, result.interruptionAckKa);
  pushSection(null, result.answerKa);
  pushSection("სუგიას ანალიზი", result.sugyaAnalysisKa);
  pushSection("გეონიმის პერიოდი", result.geonimKa);
  pushSection("რიშონიმის კომენტარები", result.rishonimKa);
  pushSection("ახარონიმი და კოდექსები", result.acharonimKa);
  pushSection("ახარონე ახარონიმი და თანამედროვე ფოსკიმები", result.acharoneiAcharonimKa);
  pushSection("პრაქტიკული დასკვნა", result.halachaTakeawayKa);
  pushSection("გადამოწმების შენიშვნა", result.unverifiedNotesKa);

  return segments.join(" ");
}

const KACUNA_PROMPT_ECHO_RE =
  /^(?:გისმენთ?|გისმენთ?\s+დამისვით\s+კითხვა|გავჩერდი\s+გისმენთ?|კარგი\s+მოიცა\s+ახლავე\s+განვიხილოთ|მზად\s+ვარ)$/iu;

/**
 * Returns true when a speech transcript is just Kacuna's own short opening/ack prompt
 * bleeding back through the microphone (prevents "გისმენთ" feedback loops).
 */
export function isKacunaPromptEcho(raw: string): boolean {
  const normalized = normalizeText(raw);
  if (!normalized) return false;
  return KACUNA_PROMPT_ECHO_RE.test(normalized);
}

export interface ActiveScreenDafSummary {
  tractateId?: string;
  tractateKa?: string;
  tractateHe?: string;
  dafId?: string;
}

const EXPLICIT_SCREEN_REF_RE =
  /(ამ\s+დაფ|ეს\s+დაფ|ამ\s+გემარ|ეს\s+გემარ|ამ\s+მიშნ|ეს\s+მიშნ|ამ\s+რაშ|ამ\s+თოსაფოთ|ამ\s+სუგი|ეს\s+სუგი|ამ\s+გვერდ|ეს\s+გვერდ|გახსნილ\s+დაფ|გახსნილ\s+გვერდ|ეკრანზე|აქ\s+რა\s+წერია|აქ\s+რას|this\s+daf|this\s+page|open\s+daf|open\s+page|on\s+screen|בדף\s+הזה|כאן\s+בדף|בעמוד\s+הזה)/iu;

const CURRENT_PAGE_DEICTIC_RE =
  /(?:^|[^\p{L}])(?:this|here|current|open|above|below|ამ|ეს|აქ|მიმდინარე|გახსნილ|הזה|הזאת|כאן|נוכחי|פתוח)(?:$|[^\p{L}])/iu;

const DAF_SECTION_REF_RE =
  /(?:^|[^\p{L}])(?:რაშ\p{L}*|თოსაფოთ\p{L}*|მიშნ\p{L}*|გემარ\p{L}*|დაფ\p{L}*|სუგი\p{L}*|rashi|tosafot|mishnah|gemara|sugya|רש["״׳']י|תוספות|משנה|גמרא|דף|סוגיא)/iu;

/**
 * Determines whether Kacuna's discussion directly pertains to the topic currently open
 * on screen (e.g., the open Gemara daf). Kacuna ONLY moves to the compact top-right corner
 * when this returns true so the user can read the open page unobstructed while listening.
 */
export function doesDiscussionRelateToActiveScreen(params: {
  isGlobeOpen?: boolean;
  activeDaf?: ActiveScreenDafSummary | null;
  question?: string;
  modelRelatesToActiveScreen?: boolean;
  sources?: Array<{ tractateId?: string; dafId?: string }>;
}): boolean {
  if (params.isGlobeOpen) return false;
  const daf = params.activeDaf;
  if (!daf?.tractateId && !daf?.dafId) return false;

  if (typeof params.modelRelatesToActiveScreen === "boolean") {
    return params.modelRelatesToActiveScreen;
  }

  const q = normalizeText(params.question || "");
  if (q && EXPLICIT_SCREEN_REF_RE.test(q)) {
    return true;
  }

  const tractateIdNorm = normalizeText(daf.tractateId || "");
  const tractateKaNorm = normalizeText(daf.tractateKa || "");
  const tractateHeNorm = (daf.tractateHe || "").trim();
  const dafIdNorm = normalizeText(daf.dafId || "");
  const dafIdKaNorm = dafIdNorm.replace(/a$/, "ა").replace(/b$/, "ბ");

  if (q) {
    if (tractateIdNorm && tractateIdNorm.length >= 3 && q.includes(tractateIdNorm)) return true;
    if (tractateKaNorm && tractateKaNorm.length >= 3) {
      const stem = tractateKaNorm.slice(0, Math.max(4, tractateKaNorm.length - 1));
      if (q.includes(stem)) return true;
    }
    if (tractateHeNorm && (params.question || "").includes(tractateHeNorm)) return true;
    if (dafIdNorm && (q.includes(dafIdNorm) || (dafIdKaNorm && q.includes(dafIdKaNorm)))) {
      return true;
    }
    if (DAF_SECTION_REF_RE.test(q) && CURRENT_PAGE_DEICTIC_RE.test(q)) {
      return true;
    }
  }

  if (Array.isArray(params.sources) && params.sources.length > 0 && tractateIdNorm) {
    return params.sources.some((src) => {
      const srcTr = normalizeText(src.tractateId || "");
      if (!srcTr || srcTr !== tractateIdNorm) return false;
      if (!dafIdNorm || !src.dafId) return true;
      return normalizeText(src.dafId) === dafIdNorm;
    });
  }

  return false;
}

const ACTIVE_FOLLOW_UP_MODES = new Set([
  "clarify",
  "deeper",
  "more-sources",
  "debate",
  "correct",
  "example",
  "compare",
  "summary",
]);

/**
 * Decides whether the currently open page (e.g., Berakhot 29a) should be attached
 * to an AI request at all. Prevents unrelated queries (dates, calendar, greetings,
 * general Halakha/knowledge) from silently inheriting the active Daf.
 */
export function shouldAttachActiveDafContext(params: {
  question?: string | undefined;
  activeDaf?: ActiveScreenDafSummary | null | undefined;
  followUpMode?: string | undefined;
  previousTurnDafScoped?: boolean | undefined;
  tier?: string | undefined;
  classifierRelevant?: boolean | undefined;
}): boolean {
  const daf = params.activeDaf;
  if (!daf?.tractateId || !daf?.dafId) return false;

  const rawQ = (params.question || "").trim();
  if (!rawQ) return false;

  // Never attach active Daf context to calendar, date, time, holiday, or Shabbat-status questions.
  if (detectCalendarIntent(rawQ, { includeGeneralShabbatTimes: true })) {
    return false;
  }

  // Follow-up chips keep active Daf context only when the previous turn was actually Daf-scoped.
  const mode = (params.followUpMode || "").trim();
  if (mode && ACTIVE_FOLLOW_UP_MODES.has(mode) && params.previousTurnDafScoped === true) {
    return true;
  }

  const q = normalizeText(rawQ);
  if (!q) return false;

  if (EXPLICIT_SCREEN_REF_RE.test(q)) {
    return true;
  }

  const tractateIdNorm = normalizeText(daf.tractateId || "");
  const tractateKaNorm = normalizeText(daf.tractateKa || "");
  const tractateHeNorm = (daf.tractateHe || "").trim();
  const dafIdNorm = normalizeText(daf.dafId || "");
  const dafIdKaNorm = dafIdNorm.replace(/a$/, "ა").replace(/b$/, "ბ");

  if (tractateIdNorm && tractateIdNorm.length >= 3 && q.includes(tractateIdNorm)) return true;
  if (tractateKaNorm && tractateKaNorm.length >= 3) {
    const stem = tractateKaNorm.slice(0, Math.max(4, tractateKaNorm.length - 1));
    if (q.includes(stem)) return true;
  }
  if (tractateHeNorm && rawQ.includes(tractateHeNorm)) return true;
  if (dafIdNorm && (q.includes(dafIdNorm) || (dafIdKaNorm && q.includes(dafIdKaNorm)))) {
    return true;
  }
  if (DAF_SECTION_REF_RE.test(q) && CURRENT_PAGE_DEICTIC_RE.test(q)) {
    return true;
  }

  // In Quote / Deep mode, allow active Daf only when the classifier explicitly confirmed relevance.
  if (
    (params.tier === "source_lookup" || params.tier === "deep") &&
    params.classifierRelevant === true
  ) {
    return true;
  }

  return false;
}
