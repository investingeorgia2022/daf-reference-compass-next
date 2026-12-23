import { createFileRoute } from '@tanstack/react-router';
import { GoogleGenAI } from '@google/genai/web';
import {
  GeminiBusyError,
  GeminiKeyError,
  geminiGenerateJson,
  isAllowByokEnabled,
  isAllowedRequestOrigin,
  readUserGemini,
} from '@/server/geminiRouter';
import { ensureChavrutaRuntimeEnv, readChavrutaEnv } from '@/server/chavrutaRoomStore';
import {
  CHAVRUTA_MAX_RAW_TEXT_CHARS,
  countWords,
  type AttachedContextAnalysis,
  type ContextSourceType,
} from '@/features/chavruta/contextTextTypes';

const CHUNK_SIZE_CHARS = 32_000;
const CHUNK_OVERLAP_CHARS = 1_500;
const MAX_CHUNKS = 6;

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    keyTheses: { type: 'array', items: { type: 'string' } },
    connectionsToTopic: { type: 'array', items: { type: 'string' } },
    tensionsOrQuestions: { type: 'array', items: { type: 'string' } },
    keyTerms: { type: 'array', items: { type: 'string' } },
    relevantExcerpts: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'summary',
    'keyTheses',
    'connectionsToTopic',
    'tensionsOrQuestions',
    'keyTerms',
    'relevantExcerpts',
  ],
} as const;

const SYSTEM_INSTRUCTION = [
  'You are a scholarly Torah/Talmud research analyst helping a live Beit Midrash study session (Chavruta Live).',
  'Analyze the user-provided supplementary text and connect its arguments, concepts, citations, and questions directly to the active study topic (Gemara daf, Mishnah, Rashi, Tosafot, or parallel source).',
  'STRICT EPISTEMIC RULES:',
  '- Never fabricate citations or quotations not present in the provided text.',
  '- Extract `relevantExcerpts` verbatim from the provided text (short high-signal passages).',
  '- Clearly separate what the provided text argues from what the primary Talmudic text says.',
  '- Write all analytical fields (`summary`, `keyTheses`, `connectionsToTopic`, `tensionsOrQuestions`) in the requested output language; keep original Hebrew/Aramaic quotes and terms accurate.',
  '- Keep Georgian natural literary Georgian with strict Hebrew-to-Georgian phonetic transliteration (פ/פּ=ფ, ט=ტ, ק=კ, ח/כ/ך=ხ, ע=ყ, כּ=ქ, ת=თ, ה=ჰ, ב=ვ, בּ=ბ).',
].join('\n');

const LANG_NAMES: Record<string, string> = {
  ka: 'Georgian (ქართული)',
  he: 'Hebrew (עברית)',
  en: 'English',
  ru: 'Russian (Русский)',
  fr: 'French (Français)',
  es: 'Spanish (Español)',
  de: 'German (Deutsch)',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function splitTextIntoChunks(text: string): string[] {
  if (text.length <= CHUNK_SIZE_CHARS) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length && chunks.length < MAX_CHUNKS) {
    let end = Math.min(text.length, start + CHUNK_SIZE_CHARS);
    if (end < text.length) {
      const breakIdx = text.lastIndexOf('\n\n', end);
      if (breakIdx > start + CHUNK_SIZE_CHARS * 0.65) {
        end = breakIdx;
      } else {
        const spaceIdx = text.lastIndexOf(' ', end);
        if (spaceIdx > start + CHUNK_SIZE_CHARS * 0.75) end = spaceIdx;
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP_CHARS, start + 1);
  }
  return chunks;
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return {};
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
}

function toStringList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== 'string') continue;
    const clean = item.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeAnalysis(raw: Record<string, unknown>): AttachedContextAnalysis {
  const summary =
    typeof raw['summary'] === 'string' ? raw['summary'].trim().slice(0, 2400) : '';
  return {
    summary,
    keyTheses: toStringList(raw['keyTheses'], 8, 420),
    connectionsToTopic: toStringList(raw['connectionsToTopic'], 8, 480),
    tensionsOrQuestions: toStringList(raw['tensionsOrQuestions'], 6, 420),
    keyTerms: toStringList(raw['keyTerms'], 14, 80),
    relevantExcerpts: toStringList(raw['relevantExcerpts'], 6, 600),
  };
}

async function runGeminiJson(params: {
  prompt: string;
  userGemini: ReturnType<typeof readUserGemini>;
  serverApiKey: string;
}): Promise<Record<string, unknown>> {
  if (params.userGemini) {
    const raw = await geminiGenerateJson(
      params.userGemini,
      'deep',
      SYSTEM_INSTRUCTION,
      `${params.prompt}\n\nReturn ONLY valid JSON matching keys: summary, keyTheses, connectionsToTopic, tensionsOrQuestions, keyTerms, relevantExcerpts.`
    );
    return parseJsonObject(raw);
  }

  const ai = new GoogleGenAI({
    apiKey: params.serverApiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: SYSTEM_INSTRUCTION,
    input: params.prompt,
    store: false,
    generation_config: {
      thinking_level: 'high',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ANALYSIS_SCHEMA,
    },
  });
  return parseJsonObject(interaction.output_text ?? '');
}

export const Route = createFileRoute('/api/chavruta/analyze-context')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return json({ ok: false, code: 'forbidden_origin', message: 'Request origin is not allowed.' }, 403);
        }

        let body: Record<string, unknown>;
        try {
          const parsed = await request.json();
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return json({ ok: false, code: 'invalid_request', message: 'Invalid JSON body.' }, 400);
          }
          body = parsed as Record<string, unknown>;
        } catch {
          return json({ ok: false, code: 'invalid_request', message: 'Invalid JSON body.' }, 400);
        }

        const rawText = typeof body['text'] === 'string' ? body['text'].trim() : '';
        if (!rawText) {
          return json({ ok: false, code: 'empty_text', message: 'ტექსტი ცარიელია.' }, 400);
        }
        if (rawText.length > CHAVRUTA_MAX_RAW_TEXT_CHARS) {
          return json(
            {
              ok: false,
              code: 'text_too_large',
              message: `ტექსტი აჭარბებს მაქსიმალურ ზომას (${CHAVRUTA_MAX_RAW_TEXT_CHARS.toLocaleString()} სიმბოლო).`,
            },
            400
          );
        }

        const title =
          typeof body['title'] === 'string' && body['title'].trim()
            ? body['title'].replace(/\s+/g, ' ').trim().slice(0, 120)
            : 'დამატებული ტექსტი';
        const rawSourceType = typeof body['sourceType'] === 'string' ? body['sourceType'] : 'paste';
        const sourceType: ContextSourceType =
          rawSourceType === 'txt' || rawSourceType === 'pdf' || rawSourceType === 'docx'
            ? rawSourceType
            : 'paste';
        const folioLabel =
          typeof body['folioLabel'] === 'string'
            ? body['folioLabel'].replace(/\s+/g, ' ').trim().slice(0, 100)
            : '';
        const topicContext =
          typeof body['topicContext'] === 'string'
            ? body['topicContext'].trim().slice(0, 12_000)
            : '';
        const focusNote =
          typeof body['focusNote'] === 'string'
            ? body['focusNote'].replace(/\s+/g, ' ').trim().slice(0, 240)
            : '';
        const langCode = typeof body['lang'] === 'string' ? body['lang'].trim().toLowerCase() : 'ka';
        const outputLang = LANG_NAMES[langCode] ?? 'Georgian (ქართული)';

        const userGemini = readUserGemini(request, isAllowByokEnabled(requestEnv));
        const serverApiKey = readChavrutaEnv('GEMINI_API_KEY', requestEnv);
        if (!userGemini && !serverApiKey) {
          return json(
            {
              ok: false,
              code: 'missing_api_key',
              message: 'Gemini API გასაღები არ არის კონფიგურირებული სერვერზე.',
            },
            503
          );
        }

        try {
          const chunks = splitTextIntoChunks(rawText);
          let analysis: AttachedContextAnalysis;

          if (chunks.length === 1) {
            const prompt = [
              `OUTPUT LANGUAGE: ${outputLang}`,
              `SOURCE TITLE: ${title}`,
              folioLabel ? `ACTIVE STUDY TOPIC / FOLIO: ${folioLabel}` : '',
              focusNote ? `LEARNER FOCUS NOTE: ${focusNote}` : '',
              topicContext ? `\nACTIVE PAGE CONTEXT (excerpt):\n${topicContext}` : '',
              `\nSUPPLEMENTARY TEXT TO ANALYZE:\n${chunks[0]}`,
              '',
              'Produce a rich, accurate analysis tying this supplementary text directly to the active study topic so Rabbi Avraham can weave it into future spoken answers.',
            ]
              .filter(Boolean)
              .join('\n');

            const parsed = await runGeminiJson({ prompt, userGemini, serverApiKey });
            analysis = normalizeAnalysis(parsed);
          } else {
            const digests: string[] = [];
            for (let i = 0; i < chunks.length; i += 1) {
              const chunkPrompt = [
                `OUTPUT LANGUAGE: ${outputLang}`,
                `SOURCE TITLE: ${title} (Part ${i + 1} of ${chunks.length})`,
                folioLabel ? `ACTIVE STUDY TOPIC / FOLIO: ${folioLabel}` : '',
                focusNote ? `LEARNER FOCUS NOTE: ${focusNote}` : '',
                `\nTEXT CHUNK ${i + 1}/${chunks.length}:\n${chunks[i]}`,
                '',
                'Summarize the core arguments, citations, key terms, topic connections, and 1-2 short verbatim quotes from this chunk.',
              ]
                .filter(Boolean)
                .join('\n');
              const partJson = await runGeminiJson({
                prompt: chunkPrompt,
                userGemini,
                serverApiKey,
              });
              const part = normalizeAnalysis(partJson);
              digests.push(
                [
                  `[Part ${i + 1}/${chunks.length}] ${part.summary}`,
                  part.keyTheses.length ? `Theses: ${part.keyTheses.join(' | ')}` : '',
                  part.connectionsToTopic.length
                    ? `Connections: ${part.connectionsToTopic.join(' | ')}`
                    : '',
                  part.relevantExcerpts.length
                    ? `Quotes: ${part.relevantExcerpts.join(' / ')}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('\n')
              );
            }

            const mergePrompt = [
              `OUTPUT LANGUAGE: ${outputLang}`,
              `SOURCE TITLE: ${title} (Combined from ${chunks.length} sections)`,
              folioLabel ? `ACTIVE STUDY TOPIC / FOLIO: ${folioLabel}` : '',
              focusNote ? `LEARNER FOCUS NOTE: ${focusNote}` : '',
              topicContext ? `\nACTIVE PAGE CONTEXT (excerpt):\n${topicContext}` : '',
              `\nSECTION DIGESTS:\n${digests.join('\n\n')}`,
              '',
              'Synthesize these section digests into one coherent analysis connected directly to the active study topic.',
            ]
              .filter(Boolean)
              .join('\n');
            const mergedJson = await runGeminiJson({
              prompt: mergePrompt,
              userGemini,
              serverApiKey,
            });
            analysis = normalizeAnalysis(mergedJson);
          }

          if (!analysis.summary) {
            return json(
              {
                ok: false,
                code: 'empty_analysis',
                message: 'ანალიზის გენერაცია ვერ დასრულდა. გთხოვთ სცადოთ თავიდან.',
              },
              502
            );
          }

          return json({
            ok: true,
            source: {
              id: `ctx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              title,
              sourceType,
              wordCount: countWords(rawText),
              charCount: rawText.length,
              linkedFolioLabel: folioLabel,
              ...(focusNote ? { focusNote } : {}),
              previewText: rawText.slice(0, 500),
              analysis,
              enabled: true,
              savedLocally: false,
              createdAt: Date.now(),
            },
          });
        } catch (err) {
          if (err instanceof GeminiKeyError) {
            return json(
              {
                ok: false,
                code: err.status === 403 ? 'byok_forbidden' : 'byok_invalid_key',
                message:
                  err.status === 403
                    ? 'API გასაღებს არ აქვს ამ მოთხოვნაზე წვდომა.'
                    : 'API გასაღები უარყოფილია (401). შეამოწმეთ პარამეტრებში.',
              },
              err.status
            );
          }
          if (err instanceof GeminiBusyError) {
            return json(
              {
                ok: false,
                code: 'rate_limited',
                message: 'AI სერვისი დროებით გადატვირთულია ან ლიმიტი ამოიწურა (429). სცადეთ მოგვიანებით.',
              },
              429
            );
          }
          console.error(
            '[chavruta analyze-context] failed:',
            err instanceof Error ? err.message : 'unknown'
          );
          return json(
            {
              ok: false,
              code: 'analysis_failed',
              message: 'ტექსტის ანალიზი ვერ მოხერხდა. სცადეთ თავიდან.',
            },
            500
          );
        }
      },
    },
  },
});
