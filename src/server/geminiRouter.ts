// Routes a task to the user's own Gemini model by tier, falling back to the Flash alias on any failure.
export type AiTier = 'lite' | 'balanced' | 'deep' | 'complex';

export type GeminiKeySource = 'byok' | 'system' | 'none';

export const BYOK_HEADER_NAME = 'X-User-Gemini-Key';

export interface ResolvedGeminiKey {
  apiKey: string;
  source: GeminiKeySource;
}

export interface UserGemini {
  key: string;
  mode: 'auto' | 'fixed';
  fixedModel: string;
  complexModel: string;
}

export const FALLBACK_MODEL = 'gemini-flash-latest';

const TIER_MODEL: Record<AiTier, string> = {
  lite: 'gemini-flash-lite-latest',
  balanced: 'gemini-flash-latest',
  deep: 'gemini-pro-latest',
  complex: 'gemini-pro-latest',
};

const MODEL_RE = /^[a-zA-Z0-9._-]{3,80}$/;

const EXPLICIT_ALLOWED_ORIGINS = new Set<string>([
  'https://daf.linguavision.net',
  'https://www.daf.linguavision.net',
]);

function readConfiguredAllowedOrigins(): Set<string> {
  const out = new Set<string>(EXPLICIT_ALLOWED_ORIGINS);
  if (typeof process === 'undefined' || typeof process.env !== 'object') {
    return out;
  }
  const raw = [process.env['CHAVRUTA_ALLOWED_ORIGINS'], process.env['ALLOWED_ORIGINS']]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(',');
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        out.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed configured origins
    }
  }
  return out;
}

function normalizeHostCandidate(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return '';
  try {
    return new URL(`https://${clean}`).host.toLowerCase();
  } catch {
    return clean;
  }
}

export function isAllowByokEnabled(): boolean {
  if (typeof process === 'undefined' || typeof process.env !== 'object') {
    return true;
  }
  const raw = String(process.env['ALLOW_BYOK'] ?? '').trim().toLowerCase();
  return raw !== 'false' && raw !== '0' && raw !== 'off';
}

/**
 * Checks whether an HTTP request's Origin header is permitted (daf.linguavision.net,
 * env-configured ALLOWED_ORIGINS / CHAVRUTA_ALLOWED_ORIGINS, localhost dev hosts,
 * or same-host). Requests without an Origin header (non-browser / same-origin server
 * calls) are allowed.
 */
export function isAllowedRequestOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (readConfiguredAllowedOrigins().has(parsed.origin.toLowerCase())) {
    return true;
  }
  if (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
  ) {
    return true;
  }
  const originHost = parsed.host.toLowerCase();
  const originHostname = parsed.hostname.toLowerCase();
  const candidates = [request.headers.get('x-forwarded-host'), request.headers.get('host')]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => v.split(','))
    .map(normalizeHostCandidate)
    .filter(Boolean);
  if (candidates.includes(originHost)) return true;
  const isDefaultPort =
    parsed.port === '' ||
    (parsed.protocol === 'https:' && parsed.port === '443') ||
    (parsed.protocol === 'http:' && parsed.port === '80');
  return isDefaultPort && candidates.includes(originHostname);
}

/**
 * Resolves the Gemini API key for an HTTP request.
 * - Reads X-User-Gemini-Key ONLY when allowByok is true.
 * - Never reads user API keys from URL query parameters.
 * - Falls back to systemKey ONLY when no user key header is provided.
 * - Never logs raw API keys.
 */
export function resolveGeminiKey(
  request: Request,
  systemKey: string | undefined,
  allowByok: boolean,
): ResolvedGeminiKey {
  if (allowByok) {
    const headerKey = (request.headers.get(BYOK_HEADER_NAME) || '').trim();
    if (headerKey && headerKey.length <= 200) {
      return { apiKey: headerKey, source: 'byok' };
    }
  }
  const cleanSystem = (systemKey || '').trim();
  if (cleanSystem) {
    return { apiKey: cleanSystem, source: 'system' };
  }
  return { apiKey: '', source: 'none' };
}

export function readUserGemini(
  request: Request,
  allowByok = isAllowByokEnabled(),
): UserGemini | null {
  const resolved = resolveGeminiKey(request, '', allowByok);
  if (resolved.source !== 'byok' || !resolved.apiKey) return null;
  const fixed = (request.headers.get('x-gemini-model') || '').trim();
  const complex = (request.headers.get('x-gemini-complex') || '').trim();
  return {
    key: resolved.apiKey,
    mode: request.headers.get('x-gemini-mode') === 'fixed' ? 'fixed' : 'auto',
    fixedModel: MODEL_RE.test(fixed) ? fixed : FALLBACK_MODEL,
    complexModel: MODEL_RE.test(complex) ? complex : '',
  };
}

/** Ordered, de-duplicated list of models to try for a tier; always ends with the Flash fallback. */
export function modelChain(
  user: Pick<UserGemini, 'mode' | 'fixedModel' | 'complexModel'>,
  tier: AiTier,
): string[] {
  const first =
    user.mode === 'fixed'
      ? user.fixedModel
      : tier === 'complex' && user.complexModel
        ? user.complexModel
        : TIER_MODEL[tier];
  return Array.from(new Set([first, FALLBACK_MODEL, 'gemini-flash-lite-latest']));
}

export class GeminiKeyError extends Error {
  readonly status: 401 | 403;
  constructor(message = 'invalid_key', status: 401 | 403 = 401) {
    super(message);
    this.name = 'GeminiKeyError';
    this.status = status;
  }
}

/** Every model was rate-limited or overloaded (Gemini 429/503). */
export class GeminiBusyError extends Error {
  constructor(public status: 429 | 503) {
    super(`gemini_busy_${status}`);
    this.name = 'GeminiBusyError';
  }
}

export async function geminiGenerateJson(
  user: UserGemini,
  tier: AiTier,
  system: string,
  prompt: string,
  alreadyRetried = false,
): Promise<string> {
  let lastErr: unknown = null;
  let retried503 = alreadyRetried;
  let busy: 429 | 503 | null = null;
  for (const model of modelChain(user, tier)) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': user.key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              ...((tier === 'deep' || tier === 'complex') && !/^gemini-(?:4|helium)\b/i.test(model)
                ? { temperature: 0.15 }
                : {}),
            },
          }),
        },
      );
      if (res.status === 401 || res.status === 403) {
        throw new GeminiKeyError(res.status === 403 ? 'forbidden_key' : 'invalid_key', res.status);
      }
      if (res.status === 400) {
        const t = await res.text();
        if (/API_KEY|api key|PERMISSION_DENIED/i.test(t)) {
          throw new GeminiKeyError('invalid_key', 401);
        }
        lastErr = new Error(`gemini ${res.status}`);
        continue;
      }
      if (res.status === 503 && !retried503) {
        // Overloaded: wait briefly and retry this model once.
        retried503 = true;
        await new Promise((r) => setTimeout(r, 1200));
        const again = await geminiGenerateJson(user, tier, system, prompt, true).catch((e) => e);
        if (typeof again === 'string') return again;
        throw again;
      }
      if (!res.ok) {
        if (res.status === 429 || res.status === 503) busy = res.status;
        lastErr = new Error(`gemini ${res.status}`);
        continue;
      }
      const j = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
      if (text) return text;
      lastErr = new Error('empty');
    } catch (e) {
      if (e instanceof GeminiKeyError || e instanceof GeminiBusyError) throw e;
      lastErr = e;
    }
  }
  if (busy) throw new GeminiBusyError(busy);
  throw lastErr ?? new Error('gemini_failed');
}

/** Gemini TTS with a male voice; returns a WAV file. */
export async function geminiSpeak(key: string, text: string, voice = 'Iapetus'): Promise<Uint8Array> {
  let lastErr = 'tts_failed';
  for (const model of TTS_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
          },
        }),
      },
    );
    if (res.status === 401 || res.status === 403) {
      throw new GeminiKeyError(res.status === 403 ? 'forbidden_key' : 'invalid_key', res.status);
    }
    if (res.status === 429) {
      throw new GeminiBusyError(429);
    }
    if (!res.ok) {
      lastErr = `tts ${res.status}`;
      continue;
    }
    const j = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string } }> } }>;
    };
    const b64 = j.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) {
      lastErr = 'tts_empty';
      continue;
    }
    const pcm = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return pcmToWav(pcm, 24000);
  }
  throw new Error(lastErr);
}

const TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];

function pcmToWav(pcm: Uint8Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i);
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}
