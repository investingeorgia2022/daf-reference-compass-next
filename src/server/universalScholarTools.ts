export interface UserLocationHint {
  latitude?: number;
  longitude?: number;
  timezone?: string;
  cityHint?: string;
}

export interface ZmanimItem {
  key: string;
  labelKa: string;
  timeLocal: string;
}

export interface ZmanimSnapshot {
  cityKa: string;
  cityEn: string;
  tzid: string;
  dateIso: string;
  latitude: number;
  longitude: number;
  items: ZmanimItem[];
  sourceUrl: string;
}

export interface OnlineBookLink {
  title: string;
  author?: string;
  year?: number;
  uri: string;
  source: "Open Library" | "Sefaria";
}

interface CityPreset {
  aliases: string[];
  cityKa: string;
  cityEn: string;
  tzid: string;
  latitude: number;
  longitude: number;
}

const CITY_PRESETS: CityPreset[] = [
  {
    aliases: ["თბილის", "tbilisi", "טביליסי"],
    cityKa: "თბილისი",
    cityEn: "Tbilisi",
    tzid: "Asia/Tbilisi",
    latitude: 41.7151,
    longitude: 44.8271,
  },
  {
    aliases: ["ბათუმ", "batumi", "בטומי"],
    cityKa: "ბათუმი",
    cityEn: "Batumi",
    tzid: "Asia/Tbilisi",
    latitude: 41.6168,
    longitude: 41.6367,
  },
  {
    aliases: ["ქუთაის", "kutaisi", "כותאיסי"],
    cityKa: "ქუთაისი",
    cityEn: "Kutaisi",
    tzid: "Asia/Tbilisi",
    latitude: 42.2679,
    longitude: 42.6946,
  },
  {
    aliases: ["იერუსალიმ", "jerusalem", "ירושלים"],
    cityKa: "იერუსალიმი",
    cityEn: "Jerusalem",
    tzid: "Asia/Jerusalem",
    latitude: 31.7683,
    longitude: 35.2137,
  },
  {
    aliases: ["თელ ავივ", "თელ-ავივ", "tel aviv", "תל אביב"],
    cityKa: "თელ-ავივი",
    cityEn: "Tel Aviv",
    tzid: "Asia/Jerusalem",
    latitude: 32.0853,
    longitude: 34.7818,
  },
  {
    aliases: ["ჰაიფ", "haifa", "חיפה"],
    cityKa: "ჰაიფა",
    cityEn: "Haifa",
    tzid: "Asia/Jerusalem",
    latitude: 32.794,
    longitude: 34.9896,
  },
  {
    aliases: ["ნიუ იორკ", "ნიუ-იორკ", "new york", "nyc", "ניו יורק"],
    cityKa: "ნიუ-იორკი",
    cityEn: "New York",
    tzid: "America/New_York",
    latitude: 40.7128,
    longitude: -74.006,
  },
  {
    aliases: ["ლონდონ", "london", "לונדון"],
    cityKa: "ლონდონი",
    cityEn: "London",
    tzid: "Europe/London",
    latitude: 51.5072,
    longitude: -0.1276,
  },
  {
    aliases: ["პარიზ", "paris", "פריז"],
    cityKa: "პარიზი",
    cityEn: "Paris",
    tzid: "Europe/Paris",
    latitude: 48.8566,
    longitude: 2.3522,
  },
  {
    aliases: ["ბერლინ", "berlin", "ברלין"],
    cityKa: "ბერლინი",
    cityEn: "Berlin",
    tzid: "Europe/Berlin",
    latitude: 52.52,
    longitude: 13.405,
  },
  {
    aliases: ["მოსკოვ", "moscow", "מוסקבה"],
    cityKa: "მოსკოვი",
    cityEn: "Moscow",
    tzid: "Europe/Moscow",
    latitude: 55.7558,
    longitude: 37.6173,
  },
];

const ZMANIM_INTENT_RE =
  /(ზმანიმ|ზმან|კრიათ\s*შმ|კერიათ\s*შემ|კრიათ\s*შემ|ლოცვის\s*(ბოლო\s*)?დრო|შახარით|მინხა|არვით|მზის\s*(ჩასვლ|ამოსვლ)|განთიად|შუადღ|ხაცოთ|შკია|ნეც|ცაით|ჰავდალ|სანთლების\s*ანთებ|შაბათის\s*შესვლ|შაბათის\s*გასვლ|zmanim|shema\s*time|sof\s*zman|sunset|sunrise|candle\s*lighting|tzait|shkiah|chatzot|שמע|שקיעה|זריחה|חצות|זמנים|צאת הכוכבים|סוף זמן)/iu;

const BOOK_INTENT_RE =
  /(წიგნ|რომან|ავტორ|ლიტერატურ|სახელმძღვანელო|მონოგრაფ|გამოცემ|ნაწარმოებ|წამიკითხ|წასაკითხ|book|novel|author|literature|publication|bibliography|edition|isbn|ספר|מחבר)/iu;

export function shouldRunZmanimLookup(question: string): boolean {
  return ZMANIM_INTENT_RE.test(question);
}

export function shouldRunBookLookup(question: string): boolean {
  return BOOK_INTENT_RE.test(question);
}

export function sanitizeUserLocation(raw: unknown): UserLocationHint | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const lat =
    typeof obj["latitude"] === "number" &&
    Number.isFinite(obj["latitude"]) &&
    Math.abs(obj["latitude"]) <= 90
      ? obj["latitude"]
      : undefined;
  const lon =
    typeof obj["longitude"] === "number" &&
    Number.isFinite(obj["longitude"]) &&
    Math.abs(obj["longitude"]) <= 180
      ? obj["longitude"]
      : undefined;
  const timezone =
    typeof obj["timezone"] === "string" && obj["timezone"].length <= 64
      ? obj["timezone"].trim()
      : undefined;
  const cityHint =
    typeof obj["cityHint"] === "string" && obj["cityHint"].length <= 60
      ? obj["cityHint"].trim()
      : undefined;
  if (lat === undefined && lon === undefined && !timezone && !cityHint) return undefined;
  const result: UserLocationHint = {};
  if (lat !== undefined) result.latitude = lat;
  if (lon !== undefined) result.longitude = lon;
  if (timezone) result.timezone = timezone;
  if (cityHint) result.cityHint = cityHint;
  return result;
}

export function resolveZmanimLocation(question: string, hint?: UserLocationHint) {
  const lower = question.toLocaleLowerCase();
  for (const preset of CITY_PRESETS) {
    if (preset.aliases.some((alias) => lower.includes(alias))) {
      return {
        cityKa: preset.cityKa,
        cityEn: preset.cityEn,
        tzid: preset.tzid,
        latitude: preset.latitude,
        longitude: preset.longitude,
      };
    }
  }

  if (hint?.latitude !== undefined && hint?.longitude !== undefined) {
    return {
      cityKa: hint.cityHint || "თქვენი მდებარეობა",
      cityEn: hint.cityHint || "Your Location",
      tzid: hint.timezone || "Asia/Tbilisi",
      latitude: hint.latitude,
      longitude: hint.longitude,
    };
  }

  if (hint?.timezone) {
    const tzLower = hint.timezone.toLowerCase();
    const matched = CITY_PRESETS.find((preset) => preset.tzid.toLowerCase() === tzLower);
    if (matched) {
      return {
        cityKa: matched.cityKa,
        cityEn: matched.cityEn,
        tzid: matched.tzid,
        latitude: matched.latitude,
        longitude: matched.longitude,
      };
    }
  }

  // Default to Tbilisi for Georgian queries, otherwise Jerusalem.
  const hasGeorgian = /[\u10A0-\u10FF]/.test(question);
  const fallback = hasGeorgian ? CITY_PRESETS[0]! : CITY_PRESETS[3]!;
  return {
    cityKa: fallback.cityKa,
    cityEn: fallback.cityEn,
    tzid: fallback.tzid,
    latitude: fallback.latitude,
    longitude: fallback.longitude,
  };
}

function formatIsoTimeInTz(iso: string | undefined, tzid: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ka-GE", {
      timeZone: tzid,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dt);
  } catch {
    return iso.slice(11, 16);
  }
}

function todayDateInTz(tzid: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tzid,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fall through to UTC ISO date
  }
  return new Date().toISOString().slice(0, 10);
}

export async function fetchLiveZmanimForQuery(
  question: string,
  hint?: UserLocationHint,
): Promise<ZmanimSnapshot | null> {
  if (!shouldRunZmanimLookup(question)) return null;
  const loc = resolveZmanimLocation(question, hint);
  const dateIso = todayDateInTz(loc.tzid);
  const url = `https://www.hebcal.com/zmanim?cfg=json&latitude=${loc.latitude}&longitude=${loc.longitude}&tzid=${encodeURIComponent(loc.tzid)}&date=${dateIso}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { times?: Record<string, string> };
    const times = data.times ?? {};
    const fields: Array<{ key: string; labelKa: string }> = [
      { key: "alotHaShachar", labelKa: "ალოთ ჰაშახარი (განთიადი)" },
      { key: "sunrise", labelKa: "ნეც ჰახამა (მზის ამოსვლა)" },
      { key: "sofZmanShmaMGA", labelKa: "სოფ ზმან კრიათ შმა (მაგენ ავრაჰამი)" },
      { key: "sofZmanShma", labelKa: "სოფ ზმან კრიათ შმა (გრა)" },
      { key: "sofZmanTfillaMGA", labelKa: "სოფ ზმან თეფილა (მაგენ ავრაჰამი)" },
      { key: "sofZmanTfilla", labelKa: "სოფ ზმან თეფილა (ლოცვის ბოლო დრო, გრა)" },
      { key: "chatzot", labelKa: "ხაცოთ (შუადღე)" },
      { key: "minchaGedola", labelKa: "მინხა გედოლა" },
      { key: "minchaKetana", labelKa: "მინხა კეტანა" },
      { key: "plagHaMincha", labelKa: "ფლაგ ჰამინხა" },
      { key: "sunset", labelKa: "შკია (მზის ჩასვლა)" },
      { key: "tzeit7083deg", labelKa: "ცაით ჰაქოხავიმ (ვარსკვლავების გამოჩენა)" },
    ];
    const items: ZmanimItem[] = [];
    for (const f of fields) {
      const formatted = formatIsoTimeInTz(times[f.key], loc.tzid);
      if (formatted) {
        items.push({ key: f.key, labelKa: f.labelKa, timeLocal: formatted });
      }
    }
    if (items.length === 0) return null;
    return {
      cityKa: loc.cityKa,
      cityEn: loc.cityEn,
      tzid: loc.tzid,
      dateIso,
      latitude: loc.latitude,
      longitude: loc.longitude,
      items,
      sourceUrl: "https://www.hebcal.com/zmanim",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchOnlineBookSources(question: string): Promise<OnlineBookLink[]> {
  if (!shouldRunBookLookup(question)) return [];
  const cleanedQuery = question
    .replace(/[?!.,;:„“"']/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!cleanedQuery) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(cleanedQuery)}&limit=4&fields=key,title,author_name,first_publish_year`,
      { signal: controller.signal },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      docs?: Array<{
        key?: string;
        title?: string;
        author_name?: string[];
        first_publish_year?: number;
      }>;
    };
    const out: OnlineBookLink[] = [];
    for (const doc of data.docs ?? []) {
      if (!doc.key || !doc.title) continue;
      const entry: OnlineBookLink = {
        title: doc.title,
        uri: `https://openlibrary.org${doc.key}`,
        source: "Open Library",
      };
      if (doc.author_name?.[0]) entry.author = doc.author_name[0];
      if (typeof doc.first_publish_year === "number") entry.year = doc.first_publish_year;
      out.push(entry);
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
