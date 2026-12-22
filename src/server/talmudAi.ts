import { GoogleGenAI, ThinkingLevel } from "@google/genai/web";
import {
  geminiGenerateJson,
  GeminiKeyError,
  GeminiBusyError,
  isAllowedRequestOrigin,
  readUserGemini,
  type AiTier,
  type UserGemini,
} from "./geminiRouter";

export interface AiCtx {
  user: UserGemini | null;
  tier: AiTier;
}

export const BASE_SYSTEM =
  "You are an expert Talmud scholar fluent in Hebrew, Aramaic and Georgian. " +
  "Answer accurately, cite real sources (Tractate + daf, Rambam, Shulchan Aruch, Tanakh) and never invent citations. " +
  "Georgian text must be natural literary Georgian using standard Jewish terminology (თალმუდი, გემარა, მიშნა, რაში, თოსაფოთი, ჰალახა). " +
  "When transliterating Hebrew or Aramaic names, terms, or words into Georgian (in Sefaria and all texts), STRICTLY obey these rules: " +
  "פ and פּ = ფ (never პ: ფესახი, ფარაშათ, ფასუკი, მიშფატი, ფიუტი); " +
  "ט = ტ (never თ: ტოვ, მატოთი, გიტინ); " +
  "ק = კ (never ქ: კიდუშინ, კოდაშიმ, კორახ, კალ ვახომერ); " +
  "ח = ხ (ხახამ, მახზორი, ხასიდუთი); " +
  "ע = ყ (always write ყ for ע: შემაყ, შულხან ყარუხი, ყოვადია, შიმყონ, ყეკევ, იორე დეყა, ევენ ჰაყეზერ, ბაყალ ჰატურიმ); " +
  "כ without dagesh and ך = ხ (ბერახა, ხოხმა, მეხილთა); " +
  "כּ with dagesh = ქ (ქოჰენ, ქეთუბოთ, ქლი იაკარ, ბირქათ, მაქოთ, სუქა, ქუზარი); " +
  "ת = თ (never ტ: თორა, თალმუდი, თოსაფოთი, ბერეშითი); " +
  "ה = ჰ (ჰალახა, ჰაშემ, თეჰილიმი); " +
  "ב without dagesh = ვ (ავოთ, ბავა, თეშუვა, ყერუვინ, ყავოდა); " +
  "בּ with dagesh = ბ (ბერახოთ, ბეთ ჰამიდრაშ, შაბათ). " +
  "Never invent a Daf number, Siman, Seif, Perek, Pasuk, or attribution; if an exact citation cannot be verified, explicitly state that you cannot verify it without checking the text inside (בפנים). " +
  "For substantive halachic/Talmudic analysis, trace the chain from Torah/Mishnah/Gemara through Geonim/Rishonim to Shulchan Aruch, Rema, Nosei Keilim, and Acharonim (Ashkenazi & Sephardi/Mizrahi where relevant). " +
  "Distinguish Torah study (לימוד) from practical ruling (פסק הלכה), reminding the user to consult their personal Rabbi (עשה לך רב) for binding personal/critical halachic rulings.";

export class MissingAiConfigError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured on the server");
  }
}

export function getServerGeminiClient(overrideKey?: string): GoogleGenAI {
  const apiKey = (overrideKey || process.env["GEMINI_API_KEY"] || "").trim();
  if (!apiKey) throw new MissingAiConfigError();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function serverModelsForTier(tier: AiTier): string[] {
  if (tier === "lite") return ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
  if (tier === "deep" || tier === "complex") {
    return ["gemini-helium", "gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  }
  return ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
}

/** Ask the model for a JSON object described by `shape`. Returns parsed object. */
export async function askJson(
  task: string,
  shape: string,
  payload: unknown,
  ctx?: AiCtx,
): Promise<Record<string, unknown>> {
  const prompt = `${task}\n\nReturn JSON only, with exactly this shape:\n${shape}\n\nInput:\n${JSON.stringify(payload)}`;
  if (ctx?.user) {
    // Gemini occasionally returns broken JSON (e.g. {"translation":}); retry once before giving up.
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = parseJson(await geminiGenerateJson(ctx.user, ctx.tier, BASE_SYSTEM, prompt));
      if (Object.keys(out).length > 0) return out;
    }
    return {};
  }

  const ai = getServerGeminiClient();
  const tier = ctx?.tier ?? "balanced";
  const isDeepTier = tier === "deep" || tier === "complex";
  let lastErr: unknown;
  for (const model of serverModelsForTier(tier)) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: BASE_SYSTEM,
          responseMimeType: "application/json",
          ...(isDeepTier ? { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } } : {}),
        },
      });
      const out = parseJson(response.text ?? "");
      if (Object.keys(out).length > 0) return out;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  return {};
}

export function parseJson(text: string): Record<string, unknown> {
  const raw = text.trim();
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]) as Record<string, unknown>;
      } catch {
        // fall through: malformed model output must never crash the route
      }
    }
    return {};
  }
}

export interface TalmudBody {
  question?: unknown;
  scope?: unknown;
  query?: unknown;
  word?: unknown;
  localContext?: unknown;
  sentence?: unknown;
  sourceType?: unknown;
  tractate?: unknown;
  daf?: unknown;
  text?: unknown;
  hebrewOriginal?: unknown;
  sectionType?: unknown;
  targetLang?: unknown;
  tractateHebrew?: unknown;
  tractateGeorgian?: unknown;
  dafExcerpt?: unknown;
  language?: unknown;
  audioBase64?: unknown;
  mimeType?: unknown;
  lang?: unknown;
}

export async function readJsonBody(request: Request): Promise<TalmudBody> {
  try {
    const b = await request.json();
    return b && typeof b === "object" ? (b as TalmudBody) : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");

export function errorResponse(e: unknown, source: 'byok' | 'system' = 'system'): Response {
  if (e instanceof GeminiKeyError) {
    if (source === 'byok') {
      const code = e.status === 403 ? 'byok_forbidden' : 'byok_invalid_key';
      const message =
        e.status === 403
          ? 'Your Gemini API key does not have permission for this request.'
          : 'Your Gemini API key was rejected as invalid.';
      return Response.json({ error: 'byok_key_error', code, source: 'byok', message }, { status: e.status });
    }
    return Response.json({ error: 'invalid_gemini_key' }, { status: e.status });
  }
  // Busy Gemini: for BYOK return explicit 429 so the client knows their own key hit quota.
  if (e instanceof GeminiBusyError) {
    if (source === 'byok' && e.status === 429) {
      return Response.json(
        {
          error: 'byok_quota_exceeded',
          code: 'byok_quota_exceeded',
          source: 'byok',
          message: 'Your Gemini API key hit its quota or rate limit.',
          translation: '',
        },
        { status: 429, headers: { 'Retry-After': '30' } },
      );
    }
    return Response.json(
      { error: 'gemini_busy', busy: true, translation: '', text: '' },
      { status: 200 },
    );
  }
  if (e instanceof MissingAiConfigError)
    return Response.json(
      { error: 'ai_unavailable', code: 'missing_gemini_api_key' },
      { status: 503 },
    );
  const status = (e as { status?: unknown })?.status;
  if (status === 429 || status === 402) {
    return Response.json({ error: 'ai_unavailable', code: `status_${status}` }, { status });
  }
  console.error('talmud ai error', e instanceof Error ? e.name : 'unknown_error');
  return Response.json({ error: 'server_error' }, { status: 500 });
}

/** Wraps a JSON AI handler with body parsing and error handling. */
export function jsonAiHandler(
  tier: AiTier,
  fn: (body: TalmudBody, ctx: AiCtx) => Promise<unknown>,
) {
  return async ({ request }: { request: Request }) => {
    const body = await readJsonBody(request);
    const user = readUserGemini(request);
    if (user && !isAllowedRequestOrigin(request)) {
      return Response.json({ error: 'origin_forbidden', code: 'origin_forbidden' }, { status: 403 });
    }
    const ctx: AiCtx = { user, tier };
    try {
      return Response.json(await fn(body, ctx));
    } catch (e) {
      return errorResponse(e, user ? 'byok' : 'system');
    }
  };
}
