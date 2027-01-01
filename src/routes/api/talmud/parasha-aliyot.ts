import { createFileRoute } from "@tanstack/react-router";

export interface ParashaAliyahEntry {
  number: number; // 1..7 (or 8 for Maftir)
  ref: string;
  bookId: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
}

export interface ParashaAliyotRecord {
  titleEn: string;
  titleHe: string;
  wholeRef: string;
  aliyot: ParashaAliyahEntry[];
}

export interface BookAliyotResponse {
  ok: boolean;
  bookId: string;
  parashot: ParashaAliyotRecord[];
}

const VALID_BOOKS = new Set(["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"]);
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const bookCache = new Map<string, { expiresAt: number; value: BookAliyotResponse }>();

function parseRefRange(
  rawRef: string,
  fallbackBookId: string,
): {
  bookId: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
} | null {
  const clean = rawRef.replace(/\s+/g, " ").trim();
  const match = clean.match(
    /^(Genesis|Exodus|Leviticus|Numbers|Deuteronomy)\s+(\d+):(\d+)(?:\s*[-–]\s*(?:(\d+):)?(\d+))?/i,
  );
  if (!match) return null;
  const bookRaw = match[1]!;
  const bookId =
    Array.from(VALID_BOOKS).find((b) => b.toLowerCase() === bookRaw.toLowerCase()) ??
    fallbackBookId;
  const startChapter = Number.parseInt(match[2]!, 10);
  const startVerse = Number.parseInt(match[3]!, 10);
  const endChapter = match[4] ? Number.parseInt(match[4], 10) : startChapter;
  const endVerse = match[5] ? Number.parseInt(match[5], 10) : startVerse;
  if (
    !Number.isFinite(startChapter) ||
    !Number.isFinite(startVerse) ||
    !Number.isFinite(endChapter) ||
    !Number.isFinite(endVerse)
  ) {
    return null;
  }
  return { bookId, startChapter, startVerse, endChapter, endVerse };
}

async function fetchWeeklyMaftir(): Promise<{
  titleEn: string;
  maftir: ParashaAliyahEntry;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch("https://www.sefaria.org/api/calendars", {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "aistudio-build" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      calendar_items?: Array<{
        title?: { en?: string };
        displayValue?: { en?: string };
        extraDetails?: { aliyot?: string[] };
      }>;
    };
    const item = (data.calendar_items ?? []).find((x) =>
      (x.title?.en ?? "").toLowerCase().includes("parashat"),
    );
    const aliyotList = item?.extraDetails?.aliyot;
    if (!Array.isArray(aliyotList) || aliyotList.length < 8) return null;
    const maftirRef = aliyotList[7];
    if (!maftirRef) return null;
    const parsed = parseRefRange(maftirRef, "Genesis");
    if (!parsed) return null;
    return {
      titleEn: (item?.displayValue?.en ?? "").trim().toLowerCase(),
      maftir: { number: 8, ref: maftirRef, ...parsed },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBookAliyot(bookId: string): Promise<BookAliyotResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const [indexRes, weeklyMaftir] = await Promise.all([
      fetch(`https://www.sefaria.org/api/v2/index/${encodeURIComponent(bookId)}`, {
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": "aistudio-build" },
        signal: controller.signal,
      }),
      fetchWeeklyMaftir(),
    ]);
    if (!indexRes.ok) return null;
    const json = (await indexRes.json()) as {
      alts?: {
        Parasha?: {
          nodes?: Array<{
            title?: string;
            heTitle?: string;
            wholeRef?: string;
            refs?: string[];
          }>;
        };
      };
    };
    const nodes = json.alts?.Parasha?.nodes ?? [];
    const parashot: ParashaAliyotRecord[] = [];
    for (const node of nodes) {
      const refs = Array.isArray(node.refs) ? node.refs : [];
      const aliyot: ParashaAliyahEntry[] = [];
      refs.forEach((rawRef, idx) => {
        if (idx >= 7 || typeof rawRef !== "string") return;
        const parsed = parseRefRange(rawRef, bookId);
        if (!parsed) return;
        aliyot.push({
          number: idx + 1,
          ref: rawRef,
          ...parsed,
        });
      });
      const titleEn = (node.title ?? "").trim();
      if (
        weeklyMaftir &&
        weeklyMaftir.maftir.bookId === bookId &&
        titleEn.toLowerCase() === weeklyMaftir.titleEn
      ) {
        aliyot.push(weeklyMaftir.maftir);
      }
      if (aliyot.length > 0) {
        parashot.push({
          titleEn,
          titleHe: (node.heTitle ?? "").trim(),
          wholeRef: (node.wholeRef ?? "").trim(),
          aliyot,
        });
      }
    }
    return { ok: true, bookId, parashot };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const Route = createFileRoute("/api/talmud/parasha-aliyot")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const rawBook = (url.searchParams.get("book") ?? "Genesis").trim();
        const bookId = Array.from(VALID_BOOKS).find(
          (b) => b.toLowerCase() === rawBook.toLowerCase(),
        );
        if (!bookId) {
          return Response.json(
            { ok: false, error: "invalid_torah_book" },
            { status: 400, headers: { "cache-control": "no-store" } },
          );
        }

        const cached = bookCache.get(bookId);
        if (cached && cached.expiresAt > Date.now()) {
          return Response.json(cached.value, {
            headers: { "cache-control": "public, max-age=3600" },
          });
        }

        const result = await fetchBookAliyot(bookId);
        if (!result) {
          return Response.json(
            { ok: false, error: "parasha_aliyot_unavailable" },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }

        bookCache.set(bookId, { expiresAt: Date.now() + CACHE_TTL_MS, value: result });
        return Response.json(result, {
          headers: { "cache-control": "public, max-age=3600" },
        });
      },
    },
  },
});
