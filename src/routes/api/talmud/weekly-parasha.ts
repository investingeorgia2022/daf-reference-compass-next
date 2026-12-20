import { createFileRoute } from "@tanstack/react-router";

export interface WeeklyParashaResult {
  ok: boolean;
  ref: string;
  bookId: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
  nameEn: string;
  nameHe: string;
  source: "sefaria" | "hebcal";
}

const VALID_TORAH_BOOKS = new Set(["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"]);
const CACHE_TTL_MS = 3 * 60 * 60 * 1000;
let cachedParasha: { expiresAt: number; value: WeeklyParashaResult } | null = null;

function parseTorahRefRange(rawRef: string): {
  bookId: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
} | null {
  const clean = rawRef.replace(/\s+/g, " ").trim();
  const match = clean.match(
    /^(Genesis|Exodus|Leviticus|Numbers|Deuteronomy)\s+(\d+):(\d+)(?:\s*[-–]\s*(\d+):(\d+))?/i,
  );
  if (!match) return null;
  const bookRaw = match[1]!;
  const bookId =
    Array.from(VALID_TORAH_BOOKS).find((b) => b.toLowerCase() === bookRaw.toLowerCase()) ?? "";
  if (!bookId) return null;
  const startChapter = Number.parseInt(match[2]!, 10);
  const startVerse = Number.parseInt(match[3]!, 10);
  const endChapter = match[4] ? Number.parseInt(match[4], 10) : startChapter;
  const endVerse = match[5] ? Number.parseInt(match[5], 10) : startVerse;
  if (!Number.isFinite(startChapter) || !Number.isFinite(startVerse)) return null;
  return { bookId, startChapter, startVerse, endChapter, endVerse };
}

async function fetchFromSefaria(): Promise<WeeklyParashaResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("https://www.sefaria.org/api/calendars", {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "aistudio-build" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      calendar_items?: Array<{
        title?: { en?: string; he?: string };
        displayValue?: { en?: string; he?: string };
        ref?: string;
      }>;
    };
    const items = Array.isArray(data?.calendar_items) ? data.calendar_items : [];
    const parashaItem = items.find((item) => {
      const enTitle = (item?.title?.en ?? "").toLowerCase();
      return enTitle === "parashat hashavua" || enTitle.includes("parashat");
    });
    if (!parashaItem?.ref) return null;
    const parsed = parseTorahRefRange(parashaItem.ref);
    if (!parsed) return null;
    return {
      ok: true,
      ref: parashaItem.ref,
      ...parsed,
      nameEn: parashaItem.displayValue?.en ?? "",
      nameHe: parashaItem.displayValue?.he ?? "",
      source: "sefaria",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromHebcal(): Promise<WeeklyParashaResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("https://www.hebcal.com/shabbat?cfg=json&geonameid=281184&M=on", {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "aistudio-build" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        category?: string;
        title?: string;
        hebrew?: string;
        leyning?: { torah?: string };
      }>;
    };
    const items = Array.isArray(data?.items) ? data.items : [];
    const parashaItem = items.find((item) => item?.category === "parashat");
    const torahRef = parashaItem?.leyning?.torah ?? "";
    if (!torahRef) return null;
    const parsed = parseTorahRefRange(torahRef);
    if (!parsed) return null;
    return {
      ok: true,
      ref: torahRef,
      ...parsed,
      nameEn: (parashaItem?.title ?? "").replace(/^Parashat\s+/i, ""),
      nameHe: (parashaItem?.hebrew ?? "").replace(/^פרשת\s+/, ""),
      source: "hebcal",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const Route = createFileRoute("/api/talmud/weekly-parasha")({
  server: {
    handlers: {
      GET: async () => {
        if (cachedParasha && cachedParasha.expiresAt > Date.now()) {
          return Response.json(cachedParasha.value, {
            headers: { "cache-control": "public, max-age=1800" },
          });
        }

        const result = (await fetchFromSefaria()) ?? (await fetchFromHebcal());
        if (!result) {
          return Response.json(
            { ok: false, error: "weekly_parasha_unavailable" },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }

        cachedParasha = { expiresAt: Date.now() + CACHE_TTL_MS, value: result };
        return Response.json(result, {
          headers: { "cache-control": "public, max-age=1800" },
        });
      },
    },
  },
});
