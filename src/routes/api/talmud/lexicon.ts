import { createFileRoute } from "@tanstack/react-router";

const SEFARIA_WORDS_API = "https://www.sefaria.org/api/words";
const CACHE_TTL_MS = 15 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 7000;

export interface LiveLexiconEntry {
  headword: string;
  parentLexicon: string;
  languageCode: string;
  definitions: string[];
}

interface CacheBucket {
  expiresAt: number;
  entries: LiveLexiconEntry[];
}

const lexiconCache = new Map<string, CacheBucket>();

function jsonResponse(body: unknown, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
    },
  });
}

function stripHtmlAndDecode(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|span)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&rsquo;/gi, "’")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&rdquo;/gi, "”")
    .replace(/&ldquo;/gi, "“")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/\s+/g, " ")
    .trim();
}

function collectDefinitionsFromSenses(rawSenses: unknown, out: string[], depth = 0): void {
  if (!Array.isArray(rawSenses) || depth > 4 || out.length >= 6) return;
  for (const sense of rawSenses) {
    if (out.length >= 6) break;
    if (!sense || typeof sense !== "object") continue;
    const obj = sense as Record<string, unknown>;
    if (typeof obj.definition === "string") {
      const cleaned = stripHtmlAndDecode(obj.definition);
      if (cleaned && !out.includes(cleaned)) {
        out.push(cleaned);
      }
    }
    if (Array.isArray(obj.senses)) {
      collectDefinitionsFromSenses(obj.senses, out, depth + 1);
    }
  }
}

function normalizeUpstreamEntries(raw: unknown): LiveLexiconEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: LiveLexiconEntry[] = [];
  for (const item of raw) {
    if (entries.length >= 6) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const headword =
      typeof obj.headword === "string" ? stripHtmlAndDecode(obj.headword) : "";
    const parentLexicon =
      typeof obj.parent_lexicon === "string"
        ? stripHtmlAndDecode(obj.parent_lexicon)
        : "Sefaria Dictionary";
    const languageCode =
      typeof obj.language_code === "string" ? obj.language_code.trim() : "";

    const definitions: string[] = [];
    const content =
      obj.content && typeof obj.content === "object"
        ? (obj.content as Record<string, unknown>)
        : null;
    if (content && Array.isArray(content.senses)) {
      collectDefinitionsFromSenses(content.senses, definitions);
    }
    if (definitions.length === 0 && typeof obj.definition === "string") {
      const cleaned = stripHtmlAndDecode(obj.definition);
      if (cleaned) definitions.push(cleaned);
    }
    if (!headword && definitions.length === 0) continue;
    if (definitions.length === 0) continue;

    entries.push({
      headword: headword || "—",
      parentLexicon,
      languageCode,
      definitions,
    });
  }
  return entries;
}

export const Route = createFileRoute("/api/talmud/lexicon")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (request.signal?.aborted) {
          return new Response(null, { status: 499 });
        }

        const url = new URL(request.url);
        const rawQuery = url.searchParams.get("q") || "";
        const query = rawQuery
          .replace(/[\u0591-\u05C7]/g, "")
          .replace(/\s+/g, " ")
          .trim();

        if (!query) {
          return jsonResponse({ error: "Missing query parameter 'q'" }, 400);
        }
        if (query.length > 80) {
          return jsonResponse({ error: "Query is too long (max 80 chars)" }, 400);
        }

        const cacheKey = query.toLowerCase();
        const cached = lexiconCache.get(cacheKey);
        if (cached && Date.now() < cached.expiresAt) {
          return jsonResponse(
            { query, entries: cached.entries },
            200,
            "public, max-age=600",
          );
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
        const onAbort = () => controller.abort();
        request.signal?.addEventListener("abort", onAbort, { once: true });

        try {
          const upstreamRes = await fetch(
            `${SEFARIA_WORDS_API}/${encodeURIComponent(query)}`,
            {
              signal: controller.signal,
              headers: {
                Accept: "application/json",
              },
            },
          );

          if (!upstreamRes.ok) {
            return jsonResponse(
              { error: "Sefaria lexicon lookup failed", status: upstreamRes.status },
              upstreamRes.status >= 400 && upstreamRes.status < 600
                ? upstreamRes.status
                : 502,
            );
          }

          const rawData: unknown = await upstreamRes.json();
          const entries = normalizeUpstreamEntries(rawData);

          if (lexiconCache.size > 300) {
            const oldestKey = lexiconCache.keys().next().value;
            if (oldestKey) lexiconCache.delete(oldestKey);
          }
          lexiconCache.set(cacheKey, {
            entries,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });

          return jsonResponse({ query, entries }, 200, "public, max-age=600");
        } catch (err) {
          if (request.signal?.aborted) {
            return new Response(null, { status: 499 });
          }
          const isTimeout = err instanceof Error && err.name === "AbortError";
          return jsonResponse(
            { error: isTimeout ? "Lexicon request timed out" : "Lexicon upstream unavailable" },
            isTimeout ? 504 : 502,
          );
        } finally {
          clearTimeout(timer);
          request.signal?.removeEventListener("abort", onAbort);
        }
      },
    },
  },
});
