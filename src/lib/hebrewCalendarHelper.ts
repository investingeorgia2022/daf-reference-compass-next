export type CalendarLang = "ka" | "he" | "en";

export type CalendarIntentKind =
  "hebrew-date" | "gregorian-date" | "time" | "shabbat-status" | "holiday-status";

export interface HebrewCalendarSnapshot {
  timezone: string;
  isoTimestamp: string;
  timeHHMM: string;
  hebrewDay: number;
  hebrewMonthCanonical: string;
  hebrewYear: string;
  hebrewDateHe: string;
  hebrewDateEn: string;
  hebrewDateKa: string;
  gregorianKa: string;
  gregorianHe: string;
  gregorianEn: string;
  weekdayIndex: number;
  weekdayKa: string;
  weekdayHe: string;
  weekdayEn: string;
  isShabbat: boolean;
  isErevShabbat: boolean;
  holidayKa: string;
  holidayHe: string;
  holidayEn: string;
  isRoshChodesh: boolean;
}

export interface CalendarAnswerResult {
  kind: CalendarIntentKind;
  lang: CalendarLang;
  answer: string;
  snapshot: HebrewCalendarSnapshot;
}

const GEORGIAN_WEEKDAYS = [
  "კვირა",
  "ორშაბათი",
  "სამშაბათი",
  "ოთხშაბათი",
  "ხუთშაბათი",
  "პარასკევი",
  "შაბათი",
] as const;

const GEORGIAN_MONTHS = [
  "იანვარი",
  "თებერვალი",
  "მარტი",
  "აპრილი",
  "მაისი",
  "ივნისი",
  "ივლისი",
  "აგვისტო",
  "სექტემბერი",
  "ოქტომბერი",
  "ნოემბერი",
  "დეკემბერი",
] as const;

const HEBREW_WEEKDAYS = [
  "יום ראשון",
  "יום שני",
  "יום שלישי",
  "יום רביעי",
  "יום חמישי",
  "יום שישי",
  "שבת",
] as const;

const HEBREW_GREG_MONTHS = [
  "בינואר",
  "בפברואר",
  "במרץ",
  "באפריל",
  "במאי",
  "ביוני",
  "ביולי",
  "באוגוסט",
  "בספטמבר",
  "באוקטובר",
  "בנובמבר",
  "בדצמבר",
] as const;

const ENGLISH_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const HEBREW_MONTH_TO_KA: Record<string, string> = {
  Tishri: "თიშრი",
  Heshvan: "ხეშვანი",
  Kislev: "კისლევი",
  Tevet: "ტევეთი",
  Shevat: "შევატი",
  Adar: "ადარი",
  "Adar I": "ადარი I",
  "Adar II": "ადარი II",
  Nisan: "ნისანი",
  Iyar: "იარი",
  Sivan: "სივანი",
  Tamuz: "თამუზი",
  Av: "ავი",
  Elul: "ელული",
};

const HEBREW_MONTH_TO_HE: Record<string, string> = {
  Tishri: "תשרי",
  Heshvan: "חשוון",
  Kislev: "כסלו",
  Tevet: "טבת",
  Shevat: "שבט",
  Adar: "אדר",
  "Adar I": "אדר א׳",
  "Adar II": "אדר ב׳",
  Nisan: "ניסן",
  Iyar: "אייר",
  Sivan: "סיוון",
  Tamuz: "תמוז",
  Av: "אב",
  Elul: "אלול",
};

interface HolidayEntry {
  ka: string;
  he: string;
  en: string;
}

const FIXED_HOLIDAYS: Record<string, HolidayEntry> = {
  "Tishri:1": { ka: "როშ ჰაშანა (დღე 1)", he: "ראש השנה (יום א׳)", en: "Rosh Hashanah (Day 1)" },
  "Tishri:2": { ka: "როშ ჰაშანა (დღე 2)", he: "ראש השנה (יום ב׳)", en: "Rosh Hashanah (Day 2)" },
  "Tishri:3": { ka: "ცომ გედალია", he: "צום גדליה", en: "Tzom Gedaliah" },
  "Tishri:9": { ka: "ერევ იომ ქიფური", he: "ערב יום כיפור", en: "Erev Yom Kippur" },
  "Tishri:10": { ka: "იომ ქიფური", he: "יום כיפור", en: "Yom Kippur" },
  "Tishri:14": { ka: "ერევ სუკოთი", he: "ערב סוכות", en: "Erev Sukkot" },
  "Tishri:15": { ka: "სუკოთი (დღე 1)", he: "סוכות", en: "Sukkot (Day 1)" },
  "Tishri:16": { ka: "სუკოთი (დღე 2)", he: "סוכות (יום ב׳)", en: "Sukkot (Day 2)" },
  "Tishri:17": { ka: "ხოლ ჰამოედ სუკოთი", he: "חול המועד סוכות", en: "Chol HaMoed Sukkot" },
  "Tishri:18": { ka: "ხოლ ჰამოედ სუკოთი", he: "חול המועד סוכות", en: "Chol HaMoed Sukkot" },
  "Tishri:19": { ka: "ხოლ ჰამოედ სუკოთი", he: "חול המועד סוכות", en: "Chol HaMoed Sukkot" },
  "Tishri:20": { ka: "ხოლ ჰამოედ სუკოთი", he: "חול המועד סוכות", en: "Chol HaMoed Sukkot" },
  "Tishri:21": { ka: "ჰოშანა რაბა", he: "הושענא רבה", en: "Hoshana Rabbah" },
  "Tishri:22": {
    ka: "შმინი აცერეთი / სიმხათ თორა",
    he: "שמיני עצרת / שמחת תורה",
    en: "Shemini Atzeret / Simchat Torah",
  },
  "Tishri:23": {
    ka: "სიმხათ თორა (დიასპორა)",
    he: "שמחת תורה (חו״ל)",
    en: "Simchat Torah (Diaspora)",
  },
  "Kislev:25": { ka: "ხანუქა (სანთელი 1)", he: "חנוכה (נר ראשון)", en: "Chanukah (Day 1)" },
  "Kislev:26": { ka: "ხანუქა (დღე 2)", he: "חנוכה (יום ב׳)", en: "Chanukah (Day 2)" },
  "Kislev:27": { ka: "ხანუქა (დღე 3)", he: "חנוכה (יום ג׳)", en: "Chanukah (Day 3)" },
  "Kislev:28": { ka: "ხანუქა (დღე 4)", he: "חנוכה (יום ד׳)", en: "Chanukah (Day 4)" },
  "Kislev:29": { ka: "ხანუქა (დღე 5)", he: "חנוכה (יום ה׳)", en: "Chanukah (Day 5)" },
  "Kislev:30": { ka: "ხანუქა (დღე 6)", he: "חנוכה (יום ו׳)", en: "Chanukah (Day 6)" },
  "Tevet:10": {
    ka: "ასარა ბეტევეთი (10 ტევეთის მარხვა)",
    he: "עשרה בטבת",
    en: "Asara B'Tevet (Fast of 10 Tevet)",
  },
  "Shevat:15": { ka: "ტუ ბიშვატი", he: "ט״ו בשבט", en: "Tu BiShvat" },
  "Adar:13": { ka: "თაანით ესთერი", he: "תענית אסתר", en: "Ta'anit Esther" },
  "Adar:14": { ka: "ფურიმი", he: "פורים", en: "Purim" },
  "Adar:15": { ka: "შუშან ფურიმი", he: "שושן פורים", en: "Shushan Purim" },
  "Adar II:13": { ka: "თაანით ესთერი", he: "תענית אסתר", en: "Ta'anit Esther" },
  "Adar II:14": { ka: "ფურიმი", he: "פורים", en: "Purim" },
  "Adar II:15": { ka: "შუშან ფურიმი", he: "שושן פורים", en: "Shushan Purim" },
  "Nisan:14": { ka: "ერევ ფესახი", he: "ערב פסח", en: "Erev Pesach" },
  "Nisan:15": { ka: "ფესახი (დღე 1)", he: "פסח (יום א׳)", en: "Pesach (Day 1)" },
  "Nisan:16": { ka: "ფესახი (დღე 2)", he: "פסח (יום ב׳)", en: "Pesach (Day 2)" },
  "Nisan:17": { ka: "ხოლ ჰამოედ ფესახი", he: "חול המועד פסח", en: "Chol HaMoed Pesach" },
  "Nisan:18": { ka: "ხოლ ჰამოედ ფესახი", he: "חול המועד פסח", en: "Chol HaMoed Pesach" },
  "Nisan:19": { ka: "ხოლ ჰამოედ ფესახი", he: "חול המועד פסח", en: "Chol HaMoed Pesach" },
  "Nisan:20": { ka: "ხოლ ჰამოედ ფესახი", he: "חול המועד פסח", en: "Chol HaMoed Pesach" },
  "Nisan:21": { ka: "შვიი შელ ფესახი", he: "שביעי של פסח", en: "Shevi'i shel Pesach" },
  "Nisan:22": {
    ka: "ახარონ შელ ფესახი (დიასპორა)",
    he: "אחרון של פסח (חו״ל)",
    en: "Acharon shel Pesach (Diaspora)",
  },
  "Iyar:18": { ka: "ლაგ ბაომერი", he: "ל״ג בעומר", en: "Lag BaOmer" },
  "Sivan:5": { ka: "ერევ შავუოთი", he: "ערב שבועות", en: "Erev Shavuot" },
  "Sivan:6": { ka: "შავუოთი (დღე 1)", he: "שבועות", en: "Shavuot (Day 1)" },
  "Sivan:7": {
    ka: "შავუოთი (დღე 2, დიასპორა)",
    he: "שבועות (יום ב׳, חו״ל)",
    en: "Shavuot (Day 2, Diaspora)",
  },
  "Tamuz:17": { ka: "17 თამუზის მარხვა", he: "שבעה עשר בתמוז", en: "Fast of 17 Tammuz" },
  "Av:9": { ka: "თიშა ბეავი (9 ავი)", he: "תשעה באב", en: "Tisha B'Av" },
  "Av:15": { ka: "ტუ ბეავი", he: "ט״ו באב", en: "Tu B'Av" },
  "Elul:29": { ka: "ერევ როშ ჰაშანა", he: "ערב ראש השנה", en: "Erev Rosh Hashanah" },
};

const SUBSTANTIVE_HALAKHA_EXCLUSION_RE =
  /(თალმუდ|გემარ|მიშნ|თორა|რაშ|თოსაფოთ|რამბამ|შულხან|ყარუხ|ტურ\b|ბეთ\s+იოსეფ|რიფ\b|როშ\b|რამბან|რაშბა|რიტვა|მეირი|გეონიმ|რიშონიმ|ახარონიმ|ჰალახ|სუგი|დაფ|ტრაქტატ|ფარაშ|ფასუკ|მუკცე|მუქცე|ქაშერ|ნებადართულია|აკრძალულია|ამიხსენი|განმარტე|შეადარე|წყარო|კრიათ\s*შმ|ლოცვ|talmud|gemara|mishnah|torah|rashi|tosafot|rambam|shulchan|aruch|halakha|halacha|sugya|daf|tractate|muktzeh|kosher|allowed|permitted|forbidden|explain|compare|source|parasha|pasuk|prayer|shema|תלמוד|גמרא|משנה|תורה|רש["״׳']י|תוספות|רמב["״׳']ם|שולחן\s+ערוך|הלכה|סוגיא|דף|מוקצה|מותר|אסור|הסבר|מקור|פרשה|שמע)/iu;

const CITY_SPECIFIC_ZMANIM_RE =
  /(თბილის|ბათუმ|ქუთაის|იერუსალიმ|თელ[\s-]ავივ|ჰაიფ|ნიუ[\s-]იორკ|ლონდონ|პარიზ|ბერლინ|მოსკოვ|tbilisi|batumi|kutaisi|jerusalem|tel\s+aviv|haifa|new\s+york|nyc|london|paris|berlin|moscow|טביליסי|ירושלים|תל\s+אביב|חיפה|ניו\s+יורק|לונדון)/iu;

const HEBREW_DATE_RE =
  /(?:ებრაულ(?:ად|ი)?\s+(?:რა\s+)?(?:რიცხვ|თარიღ|დღე|კალენდარ|წელ)|(?:რა\s+)?(?:რიცხვ|თარიღ|კალენდარ|წელ)\S*\s+(?:არის\s+|გვაქვს\s+)?(?:დღეს\s+)?ებრაულ(?:ად|ი)?|დღეს\s+იუდაიზმში|იუდაიზმში\s+რა\s+(?:დღე|რიცხვ|თარიღ)|ებრაული\s+კალენდარი|ებრაული\s+თარიღი|ებრაული\s+რიცხვი|hebrew\s+(?:date|calendar|month|year)|jewish\s+(?:date|calendar|month|year)|today\s+in\s+judaism|date\s+in\s+hebrew|תאריך\s+עברי|התאריך\s+העברי|מה\s+התאריך\s+העברי|היום\s+ביהדות|לוח\s+(?:ה)?עברי|איזה\s+חודש\s+עברי|איזה\s+תאריך\s+עברי)/iu;

const GREGORIAN_DATE_RE =
  /^(?:დღეს\s+)?(?:რა\s+დღეა\s+დღეს|რა\s+დღეა|რა\s+რიცხვია\s+დღეს|რა\s+რიცხვია|რა\s+თარიღია\s+დღეს|რა\s+თარიღია|დღევანდელი\s+თარიღი|what\s+day\s+is\s+it|what\s+day\s+is\s+today|what\s+date\s+is\s+it|what'?s\s+the\s+date|what\s+is\s+the\s+date(?:\s+today)?|today'?s\s+date|איזה\s+יום\s+היום|מה\s+התאריך(?:\s+היום)?|תאריך\s+היום)$/iu;

const TIME_RE =
  /^(?:ახლა\s+)?(?:რა\s+დროა|რომელი\s+საათია|რა\s+საათია|საათი\s+მითხარი|დრო\s+მითხარი|what\s+time\s+is\s+it|what'?s\s+the\s+time|current\s+time|time\s+now|מה\s+השעה|כמה\s+השעה)$/iu;

const SHABBAT_STATUS_RE =
  /(?:დღეს\s+შაბათია|შაბათია\s+დღეს|როდისაა\s+შაბათი|რამდენი\s+დღეა\s+შაბათამდე|is\s+(?:today|it)\s+shabbat|when\s+is\s+shabbat|days?\s+until\s+shabbat|היום\s+שבת|האם\s+היום\s+שבת|מתי\s+שבת|כמה\s+ימים\s+לשבת)/iu;

const SHABBAT_TIMES_GENERIC_RE =
  /(?:shabbat\s+times?|candle\s+lighting\s+times?|זמני\s+שבת|כניסת\s+שבת|יציאת\s+שבת|შაბათის\s+დროები)/iu;

const HOLIDAY_STATUS_RE =
  /(?:დღეს\s+რა\s+დღესასწაულია|რა\s+დღესასწაულია\s+დღეს|დღესასწაულია\s+დღეს|როშ\s+ხოდეშია\s+დღეს|რა\s+მარხვაა\s+დღეს|what\s+holiday\s+is\s+today|is\s+(?:today|it)\s+a\s+(?:jewish\s+)?holiday|jewish\s+holiday\s+today|is\s+today\s+rosh\s+chodesh|איזה\s+חג\s+היום|האם\s+היום\s+חג|היום\s+חג|האם\s+היום\s+ראש\s+חודש|מה\s+החג\s+היום)/iu;

function normalizeInput(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

export function detectCalendarLang(raw: string, fallback: CalendarLang = "ka"): CalendarLang {
  const kaCount = (raw.match(/[\u10A0-\u10FF]/g) || []).length;
  const heCount = (raw.match(/[\u0590-\u05FF]/g) || []).length;
  const enCount = (raw.match(/[A-Za-z]/g) || []).length;
  if (kaCount === 0 && heCount === 0 && enCount === 0) return fallback;
  if (kaCount >= heCount && kaCount >= enCount) return "ka";
  if (heCount >= kaCount && heCount >= enCount) return "he";
  return "en";
}

/**
 * 0ms deterministic detector for Hebrew/Gregorian date, time, weekday, Shabbat, and holiday
 * status questions in Georgian, Hebrew, and English.
 *
 * Excludes substantive Torah/Halakha study questions (and city-specific candle-lighting queries
 * unless `includeGeneralShabbatTimes` is enabled for routes without a live Zmanim fetcher).
 */
export function detectCalendarIntent(
  raw: string,
  opts?: { includeGeneralShabbatTimes?: boolean | undefined },
): CalendarIntentKind | null {
  const norm = normalizeInput(raw);
  if (!norm) return null;
  const words = norm.split(" ").filter(Boolean);
  if (words.length > 12) return null;

  // Never intercept substantive Torah / Halakha / commentary questions.
  if (SUBSTANTIVE_HALAKHA_EXCLUSION_RE.test(norm)) {
    return null;
  }

  // City-specific Shabbat candle-lighting/Zmanim requests belong to live Hebcal Zmanim.
  if (!opts?.includeGeneralShabbatTimes && CITY_SPECIFIC_ZMANIM_RE.test(norm)) {
    return null;
  }

  if (HEBREW_DATE_RE.test(norm)) return "hebrew-date";
  if (HOLIDAY_STATUS_RE.test(norm)) return "holiday-status";
  if (SHABBAT_STATUS_RE.test(norm)) return "shabbat-status";
  if (opts?.includeGeneralShabbatTimes && SHABBAT_TIMES_GENERIC_RE.test(norm)) {
    return "shabbat-status";
  }
  if (TIME_RE.test(norm)) return "time";
  if (GREGORIAN_DATE_RE.test(norm)) return "gregorian-date";

  return null;
}

export function sanitizeTimeZone(raw?: string | undefined): string {
  if (raw && typeof raw === "string" && raw.trim().length > 0 && raw.trim().length <= 64) {
    const candidate = raw.trim();
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: candidate });
      return candidate;
    } catch {
      // fall through
    }
  }
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved) return resolved;
  } catch {
    // fall through
  }
  return "UTC";
}

function getPart(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((p) => p.type === type)?.value ?? "";
}

/**
 * Normalizes Intl's `en-US-u-ca-hebrew` month string into our canonical holiday-map key.
 */
function canonicalizeIntlHebrewMonth(rawMonth: string): string {
  const clean = rawMonth.trim();
  if (/^tishr/i.test(clean)) return "Tishri";
  if (/^(?:mar)?heshvan|cheshvan/i.test(clean)) return "Heshvan";
  if (/^kislev/i.test(clean)) return "Kislev";
  if (/^tevet/i.test(clean)) return "Tevet";
  if (/^shevat/i.test(clean)) return "Shevat";
  if (/^adar\s*(?:ii|2)/i.test(clean)) return "Adar II";
  if (/^adar\s*(?:i|1)/i.test(clean)) return "Adar I";
  if (/^adar/i.test(clean)) return "Adar";
  if (/^nisan/i.test(clean)) return "Nisan";
  if (/^iyar/i.test(clean)) return "Iyar";
  if (/^sivan/i.test(clean)) return "Sivan";
  if (/^tamuz|tammuz/i.test(clean)) return "Tamuz";
  if (/^av$/i.test(clean)) return "Av";
  if (/^elul/i.test(clean)) return "Elul";
  return clean;
}

/**
 * Builds a deterministic Hebrew + Gregorian calendar snapshot using `Intl.DateTimeFormat`.
 * Throws if the runtime lacks Intl Hebrew calendar support so callers can gracefully fall back.
 */
export function buildHebrewCalendarSnapshot(
  now: Date = new Date(),
  rawTimezone?: string | undefined,
): HebrewCalendarSnapshot {
  const timezone = sanitizeTimeZone(rawTimezone);

  const gregParts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const gregYear = Number.parseInt(getPart(gregParts, "year"), 10);
  const gregMonth = Number.parseInt(getPart(gregParts, "month"), 10);
  const gregDay = Number.parseInt(getPart(gregParts, "day"), 10);
  const rawHour = getPart(gregParts, "hour");
  const hour = rawHour === "24" ? "00" : rawHour.padStart(2, "0");
  const minute = getPart(gregParts, "minute").padStart(2, "0");
  const wdShort = getPart(gregParts, "weekday");
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekdayIndex = weekdayMap[wdShort] ?? now.getUTCDay();

  // Hebrew date via `en-US-u-ca-hebrew` for canonical day/month/year parts.
  const hebEnParts = new Intl.DateTimeFormat("en-US-u-ca-hebrew", {
    timeZone: timezone,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).formatToParts(now);

  const hebDay = Number.parseInt(getPart(hebEnParts, "day"), 10);
  const hebMonthRaw = getPart(hebEnParts, "month");
  const hebYearRaw = getPart(hebEnParts, "year");
  const hebrewMonthCanonical = canonicalizeIntlHebrewMonth(hebMonthRaw);

  if (!Number.isFinite(hebDay) || !hebrewMonthCanonical || !hebYearRaw) {
    throw new Error("Hebrew calendar Intl parts unavailable");
  }

  // Native Hebrew script formatting via `he-IL-u-ca-hebrew`.
  let hebrewDateHe = `${hebDay} ${HEBREW_MONTH_TO_HE[hebrewMonthCanonical] ?? hebMonthRaw} ${hebYearRaw}`;
  try {
    const formattedHe = new Intl.DateTimeFormat("he-IL-u-ca-hebrew", {
      timeZone: timezone,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(now);
    if (formattedHe && formattedHe.trim()) {
      hebrewDateHe = formattedHe.trim();
    }
  } catch {
    // Keep synthesized Hebrew label above
  }

  const monthKa = HEBREW_MONTH_TO_KA[hebrewMonthCanonical] ?? hebMonthRaw;
  const hebrewDateEn = `${hebDay} ${hebrewMonthCanonical} ${hebYearRaw}`;
  const hebrewDateKa = `${hebDay} ${monthKa}, ${hebYearRaw}`;

  const weekdayKa = GEORGIAN_WEEKDAYS[weekdayIndex] ?? GEORGIAN_WEEKDAYS[0];
  const weekdayHe = HEBREW_WEEKDAYS[weekdayIndex] ?? HEBREW_WEEKDAYS[0];
  const weekdayEn = ENGLISH_WEEKDAYS[weekdayIndex] ?? ENGLISH_WEEKDAYS[0];

  const monthIdx = Math.max(0, Math.min(11, gregMonth - 1));
  const gregorianKa = `${weekdayKa}, ${gregDay} ${GEORGIAN_MONTHS[monthIdx]}, ${gregYear} წელი`;
  const gregorianHe = `${weekdayHe}, ${gregDay} ${HEBREW_GREG_MONTHS[monthIdx]} ${gregYear}`;
  const gregorianEn = `${weekdayEn}, ${ENGLISH_MONTHS[monthIdx]} ${gregDay}, ${gregYear}`;

  const isShabbat = weekdayIndex === 6;
  const isErevShabbat = weekdayIndex === 5;
  const isRoshChodesh = hebDay === 1 || hebDay === 30;

  const fixedKey = `${hebrewMonthCanonical}:${hebDay}`;
  const holiday = FIXED_HOLIDAYS[fixedKey];
  const rcNote =
    isRoshChodesh && hebrewMonthCanonical !== "Tishri"
      ? {
          ka: "როშ ხოდეში (ახალი თვის დასაწყისი)",
          he: "ראש חודש",
          en: "Rosh Chodesh (New Month)",
        }
      : null;

  const holidayPartsKa = [holiday?.ka, rcNote?.ka].filter(Boolean);
  const holidayPartsHe = [holiday?.he, rcNote?.he].filter(Boolean);
  const holidayPartsEn = [holiday?.en, rcNote?.en].filter(Boolean);

  return {
    timezone,
    isoTimestamp: now.toISOString(),
    timeHHMM: `${hour}:${minute}`,
    hebrewDay: hebDay,
    hebrewMonthCanonical,
    hebrewYear: hebYearRaw,
    hebrewDateHe,
    hebrewDateEn,
    hebrewDateKa,
    gregorianKa,
    gregorianHe,
    gregorianEn,
    weekdayIndex,
    weekdayKa,
    weekdayHe,
    weekdayEn,
    isShabbat,
    isErevShabbat,
    holidayKa: holidayPartsKa.join(" • "),
    holidayHe: holidayPartsHe.join(" • "),
    holidayEn: holidayPartsEn.join(" • "),
    isRoshChodesh,
  };
}

/**
 * Formats a concise, accurate, plain-text answer for calendar/date/time/Shabbat/holiday queries.
 * Returns `null` if the runtime lacks Intl Hebrew calendar support.
 */
export function formatCalendarAnswer(
  kind: CalendarIntentKind,
  lang: CalendarLang,
  opts?: { now?: Date | undefined; timezone?: string | undefined },
): CalendarAnswerResult | null {
  let snapshot: HebrewCalendarSnapshot;
  try {
    snapshot = buildHebrewCalendarSnapshot(opts?.now ?? new Date(), opts?.timezone);
  } catch {
    return null;
  }

  const daysUntilShabbat = (6 - snapshot.weekdayIndex + 7) % 7;

  if (kind === "time") {
    const answer =
      lang === "he"
        ? `השעה כעת ${snapshot.timeHHMM} (${snapshot.timezone}).`
        : lang === "en"
          ? `The current time is ${snapshot.timeHHMM} (${snapshot.timezone}).`
          : `ახლა ზუსტად ${snapshot.timeHHMM} საათია (${snapshot.timezone}).`;
    return { kind, lang, answer, snapshot };
  }

  if (kind === "shabbat-status") {
    if (lang === "he") {
      const status = snapshot.isShabbat
        ? "היום שבת קודש! שבת שלום ומבורך."
        : snapshot.isErevShabbat
          ? "היום ערב שבת (יום שישי) — שבת נכנסת הערב בשקיעה (זמן הדלקת נרות תלוי במיקום שלך)."
          : `היום ${snapshot.weekdayHe} (${snapshot.hebrewDateHe}). עד שבת נותרו ${daysUntilShabbat} ימים.`;
      return { kind, lang, answer: status, snapshot };
    }
    if (lang === "en") {
      const status = snapshot.isShabbat
        ? `Today is Shabbat (${snapshot.hebrewDateEn}). Shabbat Shalom!`
        : snapshot.isErevShabbat
          ? `Today is Erev Shabbat (Friday, ${snapshot.hebrewDateEn}) — Shabbat begins this evening at sunset. Exact candle-lighting time depends on your city.`
          : `Today is ${snapshot.weekdayEn} (${snapshot.hebrewDateEn}). Shabbat is in ${daysUntilShabbat} ${daysUntilShabbat === 1 ? "day" : "days"}. Exact candle-lighting times depend on your city.`;
      return { kind, lang, answer: status, snapshot };
    }
    const status = snapshot.isShabbat
      ? `დღეს შაბათია (${snapshot.hebrewDateKa}). შაბათ შალომ!`
      : snapshot.isErevShabbat
        ? `დღეს ერევ შაბათია — პარასკევი (${snapshot.hebrewDateKa}). შაბათი დღეს საღამოს, მზის ჩასვლისას იწყება (ზუსტი დრო ქალაქზეა დამოკიდებული).`
        : `დღეს არის ${snapshot.weekdayKa} (${snapshot.hebrewDateKa}). შაბათამდე დარჩა ${daysUntilShabbat} დღე.`;
    return { kind, lang, answer: status, snapshot };
  }

  if (kind === "holiday-status") {
    if (lang === "he") {
      const answer = snapshot.holidayHe
        ? `היום ${snapshot.hebrewDateHe} (${snapshot.weekdayHe}) — ${snapshot.holidayHe}.`
        : snapshot.isShabbat
          ? `היום ${snapshot.hebrewDateHe} — שבת קודש (אין חג נוסף היום).`
          : `היום ${snapshot.hebrewDateHe} (${snapshot.weekdayHe}) — יום חול רגיל, אין חג או צום היום.`;
      return { kind, lang, answer, snapshot };
    }
    if (lang === "en") {
      const answer = snapshot.holidayEn
        ? `Today is ${snapshot.hebrewDateEn} (${snapshot.weekdayEn}) — ${snapshot.holidayEn}.`
        : snapshot.isShabbat
          ? `Today is ${snapshot.hebrewDateEn} — Shabbat (no additional holiday today).`
          : `Today is ${snapshot.hebrewDateEn} (${snapshot.weekdayEn}) — a regular weekday with no major Jewish holiday or fast today.`;
      return { kind, lang, answer, snapshot };
    }
    const answer = snapshot.holidayKa
      ? `დღეს არის ${snapshot.hebrewDateKa} (${snapshot.weekdayKa}) — ${snapshot.holidayKa}.`
      : snapshot.isShabbat
        ? `დღეს არის ${snapshot.hebrewDateKa} — შაბათი (დამატებითი დღესასწაული დღეს არ არის).`
        : `დღეს არის ${snapshot.hebrewDateKa} (${snapshot.weekdayKa}) — ჩვეულებრივი დღეა, დღესასწაული ან მარხვა არ აღინიშნება.`;
    return { kind, lang, answer, snapshot };
  }

  // `hebrew-date` and `gregorian-date`: return both Gregorian and Hebrew dates clearly.
  if (lang === "he") {
    const holidaySuffix = snapshot.holidayHe ? ` · ${snapshot.holidayHe}` : "";
    const answer =
      kind === "hebrew-date"
        ? `היום ${snapshot.hebrewDateHe} (${snapshot.gregorianHe})${holidaySuffix}. שים לב: היום העברי מתחלף בשקיעה (${snapshot.timezone}).`
        : `היום ${snapshot.gregorianHe} · ${snapshot.hebrewDateHe}${holidaySuffix}. שיהיה יום מבורך ומוצלח!`;
    return { kind, lang, answer, snapshot };
  }

  if (lang === "en") {
    const holidaySuffix = snapshot.holidayEn ? ` · ${snapshot.holidayEn}` : "";
    const answer =
      kind === "hebrew-date"
        ? `Today's Hebrew date is ${snapshot.hebrewDateEn} (${snapshot.gregorianEn})${holidaySuffix}. Note: the Jewish day changes at sunset (${snapshot.timezone}).`
        : `Today is ${snapshot.gregorianEn} (${snapshot.hebrewDateEn})${holidaySuffix}. Wishing you a blessed day!`;
    return { kind, lang, answer, snapshot };
  }

  const holidaySuffix = snapshot.holidayKa ? ` · ${snapshot.holidayKa}` : "";
  const answer =
    kind === "hebrew-date"
      ? `დღეს ებრაული კალენდრით არის ${snapshot.hebrewDateKa} (${snapshot.hebrewDateHe}) — ${snapshot.gregorianKa}${holidaySuffix}. გაითვალისწინეთ, რომ ებრაული დღე მზის ჩასვლისას იცვლება (${snapshot.timezone}).`
      : `დღეს არის ${snapshot.gregorianKa} · ებრაულად: ${snapshot.hebrewDateKa}${holidaySuffix}. კურთხეულ და ნაყოფიერ დღეს გისურვებთ!`;
  return { kind, lang, answer, snapshot };
}
