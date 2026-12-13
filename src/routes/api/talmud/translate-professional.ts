import { createFileRoute } from "@tanstack/react-router";
import { askJson, jsonAiHandler, readJsonBody, str } from "@/server/talmudAi";

const ALLOWED_SOURCE_LANGS = new Set(["auto", "iw", "he", "en", "ka", "ru", "fr", "es", "de"]);
const ALLOWED_TARGET_LANGS = new Set(["ka", "iw", "he", "en", "ru", "fr", "es", "de"]);

function normalizeGoogleLang(raw: string, allowed: Set<string>, fallback: string): string {
  const code = raw.trim().toLowerCase();
  if (!allowed.has(code)) return fallback;
  return code === "he" ? "iw" : code;
}

function splitIntoChunks(text: string, maxLen = 1350): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    let end = Math.min(cursor + maxLen, trimmed.length);
    if (end < trimmed.length) {
      const slice = trimmed.slice(cursor, end);
      const breakIdx = Math.max(
        slice.lastIndexOf("\n"),
        slice.lastIndexOf(". "),
        slice.lastIndexOf(": "),
        slice.lastIndexOf(" "),
      );
      if (breakIdx > Math.floor(maxLen * 0.5)) {
        end = cursor + breakIdx + 1;
      }
    }
    const piece = trimmed.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
  }
  return chunks;
}

async function translateViaGoogleServer(
  text: string,
  sourceLang: string,
  targetLang: string,
): Promise<string> {
  const sl = normalizeGoogleLang(sourceLang, ALLOWED_SOURCE_LANGS, "auto");
  const tl = normalizeGoogleLang(targetLang, ALLOWED_TARGET_LANGS, "ka");
  const chunks = splitIntoChunks(text, 1350);
  if (chunks.length === 0) return "";

  const translatedParts: string[] = [];
  for (const chunk of chunks) {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", sl);
    url.searchParams.set("tl", tl);
    url.searchParams.set("dt", "t");
    url.searchParams.set("q", chunk);

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`google_translate_http_${res.status}`);
    }
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const joined = data[0]
        .map((part: unknown) => (Array.isArray(part) ? String(part[0] || "") : ""))
        .join("");
      if (joined) translatedParts.push(joined);
    }
  }
  return translatedParts.join(" ").replace(/\s{2,}/g, " ").trim();
}

const aiTranslateHandler = jsonAiHandler("balanced", async (b, ctx) => {
  const target = str(b.targetLang, 5) === "he" ? "Hebrew" : "Georgian";
  const out = await askJson(
    `Translate the Hebrew/Aramaic original (use the English hint only as help) into fluent, faithful ${target}. Expand abbreviations. Translation only, no commentary.`,
    `{"translation":"string"}`,
    {
      hebrewOriginal: str(b.hebrewOriginal, 6000),
      englishHint: str(b.text, 6000),
      sectionType: str(b.sectionType, 40),
      tractate: str(b.tractate, 100),
      daf: str(b.daf, 20),
    },
    ctx,
  );
  return { translation: typeof out["translation"] === "string" ? out["translation"] : "" };
});

export const Route = createFileRoute("/api/talmud/translate-professional")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const cloned = request.clone();
        const body = (await readJsonBody(cloned)) as Record<string, unknown>;
        if (body["provider"] === "google") {
          const text = str(body["text"], 6000) || str(body["hebrewOriginal"], 6000);
          if (!text.trim()) {
            return Response.json({ translation: "", provider: "google" });
          }
          try {
            const translation = await translateViaGoogleServer(
              text,
              str(body["sourceLang"], 10) || "auto",
              str(body["targetLang"], 10) || "ka",
            );
            return Response.json({ translation, provider: "google" });
          } catch {
            return Response.json(
              { unavailable: true, translation: "", provider: "google" },
              { status: 200 },
            );
          }
        }
        return aiTranslateHandler({ request });
      },
    },
  },
});
