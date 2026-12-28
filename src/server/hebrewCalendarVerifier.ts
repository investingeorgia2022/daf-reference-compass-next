export const CALENDAR_START_YEAR = 2020;
export const CALENDAR_END_YEAR = 2080;

export const CALENDAR_KNOWN_LIMITATIONS: readonly string[] = [
  'UTC-only computation (does not apply local sunset / shkia boundary)',
  'No geographic location or Israel vs. diaspora second-day distinction',
  'Built-in halachic fast-day notes cover only 5 public fasts (10 Tevet, 17 Tammuz, 9 Av, 3 Tishri, 13 Adar)',
  'Fixed Gregorian check window is limited to years 2020-2080',
];

export interface HebrewDateWeekdayAnalysis {
  found: boolean;
  month: string;
  day: number;
  yearsChecked: number;
  yearRange: string;
  timeZoneUsed: 'UTC';
  outOfRange: boolean;
  limitations: string[];
  possibleWeekdays: string[];
  impossibleWeekdays: string[];
  canFallOnShabbat: boolean;
  canFallOnFriday: boolean;
  todayHebrewDate: string;
  halachicNote?: string;
  recommendedRefs?: string[];
}

const ALL_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const MONTH_ALIASES: Array<{ re: RegExp; canonical: string }> = [
  { re: /^(?:tishr(?:e?i)|תשרי|თიშრ)/i, canonical: "Tishri" },
  { re: /^(?:cheshvan|heshvan|marcheshvan|חשון|חשוון|ხეშვან)/i, canonical: "Heshvan" },
  { re: /^(?:kislev|כסלו|კისლევ)/i, canonical: "Kislev" },
  { re: /^(?:tevet|teveth|teves|טבת|ტევეთ)/i, canonical: "Tevet" },
  { re: /^(?:shevat|shvat|שבט|შევატ)/i, canonical: "Shevat" },
  { re: /^(?:adar\s*(?:ii|2|b|ב׳?)|אדר\s*ב)/i, canonical: "Adar II" },
  { re: /^(?:adar\s*(?:i|1|a|א׳?)|אדר\s*א)/i, canonical: "Adar I" },
  { re: /^(?:adar|אדר|ადარ)/i, canonical: "Adar" },
  { re: /^(?:nisan|nissan|ניסן|ნისან)/i, canonical: "Nisan" },
  { re: /^(?:iyar|iyyar|אייר|იარ)/i, canonical: "Iyar" },
  { re: /^(?:sivan|סיון|סיוון|სივან)/i, canonical: "Sivan" },
  { re: /^(?:tammuz|tamuz|תמוז|თამუზ)/i, canonical: "Tamuz" },
  { re: /^(?:av|ab|אב|ავ)/i, canonical: "Av" },
  { re: /^(?:elul|אלול|ელულ)/i, canonical: "Elul" },
];

const FAST_DAY_RULES: Array<{
  key: string;
  month: string;
  day: number;
  name: string;
  halachicNote: string;
  recommendedRefs: string[];
}> = [
  {
    key: "10_tevet",
    month: "Tevet",
    day: 10,
    name: "Asara B'Tevet (10 Tevet)",
    halachicNote:
      "Under the fixed Hebrew calendar (luach ha-kavuah), 10 Tevet can NEVER fall on Shabbat (nor on Monday). It CAN fall on Friday, and when it falls on Friday it IS observed on Friday (the only public fast observed on Friday; Shulchan Arukh, Orach Chayim 550:3). In addition, Rishonim (Abudraham, cited in Beit Yosef OC 550) note that because Ezekiel 24:2 writes 'בעצם היום הזה' ('on this very day') regarding 10 Tevet, even conceptually it would not be postponed to Sunday.",
    recommendedRefs: [
      "Shulchan Arukh, Orach Chayim 550:1-3",
      "Beit Yosef, Orach Chayim 550",
      "Ezekiel 24:2",
    ],
  },
  {
    key: "17_tamuz",
    month: "Tamuz",
    day: 17,
    name: "Shiva Asar B'Tammuz (17 Tammuz)",
    halachicNote:
      "When 17 Tammuz falls on Shabbat, the fast is postponed (nidcheh) to Sunday, 18 Tammuz (Shulchan Arukh, Orach Chayim 549:1 / 550:1).",
    recommendedRefs: ["Shulchan Arukh, Orach Chayim 549:1", "Shulchan Arukh, Orach Chayim 550:1"],
  },
  {
    key: "9_av",
    month: "Av",
    day: 9,
    name: "Tisha B'Av (9 Av)",
    halachicNote:
      "When 9 Av falls on Shabbat, the fast is postponed (nidcheh) to Sunday, 10 Av (Shulchan Arukh, Orach Chayim 554:19).",
    recommendedRefs: ["Shulchan Arukh, Orach Chayim 554:19", "Ta'anit 29a"],
  },
  {
    key: "3_tishri",
    month: "Tishri",
    day: 3,
    name: "Tzom Gedaliah (3 Tishri)",
    halachicNote:
      "When 3 Tishri falls on Shabbat (which occurs when Rosh Hashanah is Thursday–Friday), Tzom Gedaliah is postponed (nidcheh) to Sunday, 4 Tishri (Shulchan Arukh, Orach Chayim 549:1 / 550:1).",
    recommendedRefs: ["Shulchan Arukh, Orach Chayim 549:1", "Shulchan Arukh, Orach Chayim 550:1"],
  },
  {
    key: "13_adar",
    month: "Adar",
    day: 13,
    name: "Ta'anit Esther (13 Adar)",
    halachicNote:
      "When 13 Adar (or 13 Adar II in a leap year) falls on Shabbat, Ta'anit Esther is moved EARLIER (mukdam) to Thursday, 11 Adar — NOT postponed to Sunday, because Purim is on 14 Adar (Shulchan Arukh, Orach Chayim 686:2).",
    recommendedRefs: ["Shulchan Arukh, Orach Chayim 686:2"],
  },
];

let cachedFormatter: Intl.DateTimeFormat | null = null;
let cachedWeekdayTable: Map<string, Set<string>> | null = null;
const YEARS_CHECKED = CALENDAR_END_YEAR - CALENDAR_START_YEAR;

function getHebrewFormatter(): Intl.DateTimeFormat {
  if (!cachedFormatter) {
    cachedFormatter = new Intl.DateTimeFormat("en-US-u-ca-hebrew", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long",
      timeZone: "UTC",
    });
  }
  return cachedFormatter;
}

function getWeekdayTable(): Map<string, Set<string>> {
  if (cachedWeekdayTable) return cachedWeekdayTable;
  const fmt = getHebrewFormatter();
  const table = new Map<string, Set<string>>();
  const cursor = new Date(`${CALENDAR_START_YEAR}-01-01T12:00:00Z`);
  const totalDays = 365 * YEARS_CHECKED + 15;
  for (let i = 0; i < totalDays; i += 1) {
    const parts = fmt.formatToParts(cursor);
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    const weekday = parts.find((p) => p.type === "weekday")?.value ?? "";
    if (month && day && weekday) {
      const key = `${month}:${day}`;
      let set = table.get(key);
      if (!set) {
        set = new Set<string>();
        table.set(key, set);
      }
      set.add(weekday);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  cachedWeekdayTable = table;
  return table;
}

export function getTodayHebrewDateLabel(now: Date = new Date()): string {
  const parts = getHebrewFormatter().formatToParts(now);
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  return `${wd}, ${day} ${month} ${year}`.trim();
}

export function normalizeHebrewMonthName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const clean = raw.trim().replace(/\s+/g, " ");
  for (const alias of MONTH_ALIASES) {
    if (alias.re.test(clean)) return alias.canonical;
  }
  return "";
}

export function verifyHebrewDateWeekdays(
  rawMonth: unknown,
  rawDay: unknown,
  rawYear?: unknown,
): HebrewDateWeekdayAnalysis {
  const month = normalizeHebrewMonthName(rawMonth);
  const day = typeof rawDay === "number" ? Math.round(rawDay) : Number.parseInt(String(rawDay ?? ""), 10);
  const parsedYear =
    rawYear === undefined || rawYear === null || rawYear === ""
      ? null
      : typeof rawYear === "number"
        ? Math.round(rawYear)
        : Number.parseInt(String(rawYear), 10);
  const outOfRange =
    parsedYear !== null &&
    Number.isFinite(parsedYear) &&
    (parsedYear < CALENDAR_START_YEAR || parsedYear > CALENDAR_END_YEAR);
  const todayHebrewDate = getTodayHebrewDateLabel();
  const baseMeta = {
    yearsChecked: YEARS_CHECKED,
    yearRange: `${CALENDAR_START_YEAR}-${CALENDAR_END_YEAR}`,
    timeZoneUsed: "UTC" as const,
    outOfRange,
    limitations: [...CALENDAR_KNOWN_LIMITATIONS],
    todayHebrewDate,
  };

  if (!month || !Number.isFinite(day) || day < 1 || day > 30 || outOfRange) {
    return {
      found: false,
      month: String(rawMonth ?? ""),
      day: Number.isFinite(day) ? day : 0,
      possibleWeekdays: [],
      impossibleWeekdays: [],
      canFallOnShabbat: false,
      canFallOnFriday: false,
      ...baseMeta,
    };
  }

  const table = getWeekdayTable();
  const weekdaysSet = new Set<string>();
  const primary = table.get(`${month}:${day}`);
  if (primary) {
    for (const wd of primary) weekdaysSet.add(wd);
  }
  if (month === "Adar") {
    const adar2 = table.get(`Adar II:${day}`);
    if (adar2) {
      for (const wd of adar2) weekdaysSet.add(wd);
    }
  }

  const possibleWeekdays = ALL_WEEKDAYS.filter((wd) => weekdaysSet.has(wd));
  const impossibleWeekdays = ALL_WEEKDAYS.filter((wd) => !weekdaysSet.has(wd));
  const rule = FAST_DAY_RULES.find((r) => r.month === month && r.day === day);

  return {
    found: possibleWeekdays.length > 0,
    month,
    day,
    possibleWeekdays,
    impossibleWeekdays,
    canFallOnShabbat: weekdaysSet.has("Saturday"),
    canFallOnFriday: weekdaysSet.has("Friday"),
    ...baseMeta,
    ...(rule
      ? {
          halachicNote: rule.halachicNote,
          recommendedRefs: rule.recommendedRefs,
        }
      : {}),
  };
}

export function detectFastDayRuleFromText(
  text: string,
): (typeof FAST_DAY_RULES)[number] | null {
  const lower = text.toLowerCase();
  if (
    /(?:10|tenth|י׳?|י'|עשרה|ათი|მეათე).{0,18}(?:tevet|teves|טבת|ტევეთ)|(?:tevet|teves|טבת|ტევეთ).{0,18}(?:10|tenth|י׳?|י'|ათი)|asara\s*b['’]?tevet/i.test(
      lower,
    )
  ) {
    return FAST_DAY_RULES.find((r) => r.key === "10_tevet") ?? null;
  }
  if (
    /(?:17|seventeenth|י״ז|יז|ჩვიდმეტი).{0,18}(?:tammuz|tamuz|תמוז|თამუზ)|(?:tammuz|tamuz|תמוז|თამუზ).{0,18}(?:17|seventeenth|י״ז|ჩვიდმეტი)/i.test(
      lower,
    )
  ) {
    return FAST_DAY_RULES.find((r) => r.key === "17_tamuz") ?? null;
  }
  if (
    /(?:9|ninth|tisha|ט׳?|תשעה|ცხრა|მეცხრე).{0,18}(?:av|ab|אב|ავ)|(?:av|אב|ავ).{0,12}(?:9|ninth)/i.test(
      lower,
    )
  ) {
    return FAST_DAY_RULES.find((r) => r.key === "9_av") ?? null;
  }
  if (/gedaliah|gedalya|גדליה|გედალია/i.test(lower)) {
    return FAST_DAY_RULES.find((r) => r.key === "3_tishri") ?? null;
  }
  if (/(?:ta['’]?anit|fast\s+of|תענית|მარხვა).{0,18}(?:esther|אסתר|ესთერ)/i.test(lower)) {
    return FAST_DAY_RULES.find((r) => r.key === "13_adar") ?? null;
  }
  return null;
}

export function buildCalendarFactBlockForQuery(text: string): {
  note: string;
  recommendedRefs: string[];
} | null {
  const rule = detectFastDayRuleFromText(text);
  if (!rule) return null;
  const check = verifyHebrewDateWeekdays(rule.month, rule.day);
  if (!check.found) return null;
  return {
    note: [
      `[SERVER-VERIFIED HEBREW CALENDAR & HALACHA CHECK — DO NOT CONTRADICT]`,
      `Today's Hebrew date (UTC): ${check.todayHebrewDate}`,
      `Date analyzed: ${rule.name} (${check.month} ${check.day}), verified across ${check.yearsChecked} consecutive years of the fixed Hebrew calendar (luach ha-kavuah).`,
      `- Possible weekdays: ${check.possibleWeekdays.join(", ")}.`,
      `- IMPOSSIBLE weekdays (never occurs): ${check.impossibleWeekdays.join(", ")}.`,
      `- Can fall on Shabbat (Saturday)? ${check.canFallOnShabbat ? "YES" : "NO — NEVER under the fixed Hebrew calendar."}`,
      `- Can fall on Friday? ${check.canFallOnFriday ? "YES" : "NO"}`,
      `- Verified Halachic Fact: ${rule.halachicNote}`,
      `- Known Calendar Limitations (DISCLOSE HONESTLY): ${check.limitations.join(" ")}`,
      `INSTRUCTION: Present this verified calendar reality FIRST and clearly (never say it postpones to Sunday when it cannot or does not!). Explicitly note the UTC / ${check.yearRange} / sunset-and-location / Israel-vs-diaspora limitations whenever relevant to the user's question. Verify exact Hebrew wording via Sefaria before quoting verbatim.`,
    ].join("\n"),
    recommendedRefs: rule.recommendedRefs,
  };
}
