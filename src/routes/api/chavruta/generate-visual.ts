import { createFileRoute } from '@tanstack/react-router';
import { GoogleGenAI } from '@google/genai/web';
import {
  geminiGenerateJson,
  isAllowByokEnabled,
  isAllowedRequestOrigin,
  readUserGemini,
  resolveGeminiKey,
} from '../../../server/geminiRouter';
import { ensureChavrutaRuntimeEnv, readChavrutaEnv } from '../../../server/chavrutaRoomStore';
import {
  MAX_VISUAL_PROMPT_CHARS,
  normalizeVisualKind,
  sanitizeDiagramSpec,
  sanitizeGalleryImages,
  sanitizeMapData,
  type VisualArtifact,
  type VisualGalleryImage,
  type VisualKind,
} from '../../../features/chavruta/visualTypes';

const TEXT_MODEL = 'gemini-helium';
const WIKIMEDIA_ENDPOINT = 'https://commons.wikimedia.org/w/api.php';
const SAFE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'image/gif',
]);

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function stripHtmlTags(input: string): string {
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanFileTitle(raw: string): string {
  return raw
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

function isBadWikimediaTitle(title: string): boolean {
  const lower = title.toLowerCase();
  return (
    lower.includes('logo') ||
    lower.includes('icon') ||
    lower.includes('coat of arms') ||
    lower.includes('flag of') ||
    lower.includes('stamp') ||
    lower.includes('disambig') ||
    lower.includes('commons-logo')
  );
}

async function searchWikimediaCommons(query: string, limit = 6): Promise<VisualGalleryImage[]> {
  const url = new URL(WIKIMEDIA_ENDPOINT);
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(limit));
  url.searchParams.set('gsrsearch', `${query} filetype:bitmap|drawing`);
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|mime|size|extmetadata');
  url.searchParams.set('iiurlwidth', '1200');
  url.searchParams.set('origin', '*');

  const res = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'ChavrutaVisualStudy/1.0 (https://daf.linguavision.net)',
      Accept: 'application/json',
    },
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          index?: number;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            width?: number;
            height?: number;
            extmetadata?: Record<string, { value?: string }>;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 999) - (b.index ?? 999)
  );

  const rawItems: Array<Record<string, unknown>> = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info || !info.mime || !SAFE_IMAGE_MIMES.has(info.mime.toLowerCase())) continue;
    const rawTitle = cleanFileTitle(page.title ?? '');
    if (!rawTitle || isBadWikimediaTitle(rawTitle)) continue;
    const width = Number(info.width ?? 0);
    const height = Number(info.height ?? 0);
    if (info.mime !== 'image/svg+xml' && (width < 220 || height < 160)) continue;

    const ext = info.extmetadata ?? {};
    const description = stripHtmlTags(ext['ImageDescription']?.value ?? '').slice(0, 320);
    const credit = stripHtmlTags(ext['Artist']?.value ?? ext['Credit']?.value ?? '').slice(0, 120);
    const license = stripHtmlTags(ext['LicenseShortName']?.value ?? 'Wikimedia Commons').slice(0, 80);

    rawItems.push({
      id: `wm-${page.pageid ?? rawItems.length + 1}`,
      title: rawTitle.slice(0, 130),
      imageUrl: info.url ?? info.thumburl ?? '',
      thumbUrl: info.thumburl ?? info.url ?? '',
      sourcePageUrl: info.descriptionurl ?? '',
      description,
      credit,
      license,
      width,
      height,
    });
  }

  return sanitizeGalleryImages(rawItems);
}

const IMAGE_QUERY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    queries: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 3,
    },
    caption: { type: 'string' },
  },
  required: ['queries', 'caption'],
};

const DIAGRAM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string' },
    subtitle: { type: 'string' },
    viewBoxWidth: { type: 'number' },
    viewBoxHeight: { type: 'number' },
    epistemicNote: { type: 'string' },
    steps: {
      type: 'array',
      minItems: 2,
      maxItems: 6,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          step: { type: 'number' },
          title: { type: 'string' },
          caption: { type: 'string' },
          sourceNote: { type: 'string' },
        },
        required: ['step', 'title', 'caption'],
      },
    },
    elements: {
      type: 'array',
      minItems: 4,
      maxItems: 80,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          type: {
            type: 'string',
            enum: ['rect', 'circle', 'ellipse', 'line', 'polyline', 'path', 'text'],
          },
          step: { type: 'number' },
          x: { type: 'number' },
          y: { type: 'number' },
          x2: { type: 'number' },
          y2: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          r: { type: 'number' },
          rx: { type: 'number' },
          ry: { type: 'number' },
          points: { type: 'string' },
          d: { type: 'string' },
          text: { type: 'string' },
          fontSize: { type: 'number' },
          textAnchor: { type: 'string', enum: ['start', 'middle', 'end'] },
          fill: { type: 'string' },
          stroke: { type: 'string' },
          strokeWidth: { type: 'number' },
          strokeDasharray: { type: 'string' },
          opacity: { type: 'number' },
          fontWeight: { type: 'string', enum: ['normal', 'bold'] },
          animate: { type: 'string', enum: ['fade', 'pulse', 'draw', 'none'] },
        },
        required: ['id', 'type', 'step'],
      },
    },
  },
  required: ['title', 'subtitle', 'viewBoxWidth', 'viewBoxHeight', 'steps', 'elements'],
};

const MAP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string' },
    subtitle: { type: 'string' },
    epistemicNote: { type: 'string' },
    zoom: { type: 'number' },
    center: {
      type: 'object',
      additionalProperties: false,
      properties: {
        lat: { type: 'number' },
        lng: { type: 'number' },
      },
      required: ['lat', 'lng'],
    },
    pins: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          hebrewLabel: { type: 'string' },
          lat: { type: 'number' },
          lng: { type: 'number' },
          era: { type: 'string' },
          description: { type: 'string' },
          sourceRef: { type: 'string' },
        },
        required: ['id', 'label', 'lat', 'lng', 'description'],
      },
    },
    routes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          pinIds: { type: 'array', items: { type: 'string' } },
          color: { type: 'string' },
        },
        required: ['id', 'label', 'pinIds'],
      },
    },
  },
  required: ['title', 'subtitle', 'center', 'zoom', 'pins', 'routes'],
};

function langName(code: string): string {
  if (code === 'he') return 'Hebrew';
  if (code === 'en') return 'English';
  return 'Georgian';
}

async function runStructuredJson<T>(
  request: Request,
  prompt: string,
  systemInstruction: string,
  schema: Record<string, unknown>,
  requestEnv?: unknown
): Promise<T> {
  const allowByok = isAllowByokEnabled(requestEnv);
  const userGemini = readUserGemini(request, allowByok);
  if (userGemini?.key) {
    const raw = await geminiGenerateJson(
      userGemini,
      'balanced',
      `${systemInstruction}\nReturn strictly valid JSON matching the requested schema.`,
      prompt
    );
    const trimmed = raw.trim();
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      const match = trimmed.match(/\{[\s\S]*\}/);
      if (!match) {
        throw Object.assign(new Error('empty_model_output'), { status: 502 });
      }
      return JSON.parse(match[0]) as T;
    }
  }
  const serverApiKey = readChavrutaEnv('GEMINI_API_KEY', requestEnv);
  const resolved = resolveGeminiKey(request, serverApiKey, allowByok);
  if (!resolved.apiKey) {
    throw Object.assign(new Error('missing_gemini_key'), { status: 503 });
  }
  const ai = new GoogleGenAI({
    apiKey: resolved.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    system_instruction: systemInstruction,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });
  const rawText = (interaction.output_text ?? '').trim();
  if (!rawText) {
    throw Object.assign(new Error('empty_model_output'), { status: 502 });
  }
  return JSON.parse(rawText) as T;
}

export const Route = createFileRoute('/api/chavruta/generate-visual')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        if (!isAllowedRequestOrigin(request, requestEnv)) {
          return jsonResponse({ ok: false, error: 'forbidden_origin' }, 403);
        }

        let body: {
          kind?: unknown;
          topic?: unknown;
          prompt?: unknown;
          language?: unknown;
          folioLabel?: unknown;
          topicContext?: unknown;
        };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ ok: false, error: 'invalid_json', message: 'არასწორი მოთხოვნის ფორმატი.' }, 400);
        }

        const kind: VisualKind = normalizeVisualKind(body.kind);
        const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 120) : '';
        const prompt =
          typeof body.prompt === 'string'
            ? body.prompt.trim().slice(0, MAX_VISUAL_PROMPT_CHARS)
            : topic;
        const language = typeof body.language === 'string' ? body.language.trim().toLowerCase() : 'ka';
        const folioLabel = typeof body.folioLabel === 'string' ? body.folioLabel.trim().slice(0, 100) : '';
        const topicContext =
          typeof body.topicContext === 'string' ? body.topicContext.trim().slice(0, 1400) : '';

        if (!topic && !prompt) {
          return jsonResponse(
            { ok: false, error: 'missing_topic', message: 'მიუთითეთ თემა ან აღწერა ვიზუალისთვის.' },
            400
          );
        }

        const effectiveTopic = topic || prompt.slice(0, 80);
        const artifactId = `vis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        try {
          if (kind === 'images') {
            let searchQueries: string[] = [prompt || effectiveTopic];
            let caption = '';

            try {
              const planned = await runStructuredJson<{ queries?: string[]; caption?: string }>(
                request,
                `Topic: "${effectiveTopic}"\nUser request: "${prompt}"\nActive folio: "${folioLabel}"`,
                `Generate 2-3 concise, high-precision Wikimedia Commons search queries (mostly English plus optional Hebrew term) to find real educational photographs, historical maps, museum models, or diagrams illustrating this Jewish/Talmudic/biblical topic. Avoid generic filler words. Also write a 1-sentence introductory caption in ${langName(language)}.`,
                IMAGE_QUERY_SCHEMA,
                requestEnv
              );
              if (Array.isArray(planned.queries) && planned.queries.length > 0) {
                searchQueries = planned.queries
                  .map((q) => q.trim())
                  .filter((q) => q.length >= 2)
                  .slice(0, 3);
              }
              if (typeof planned.caption === 'string') {
                caption = planned.caption.trim().slice(0, 240);
              }
            } catch {
              // Fall back directly to user query on Wikimedia Commons even without Gemini key.
            }

            const merged: VisualGalleryImage[] = [];
            const seen = new Set<string>();
            for (const q of searchQueries) {
              const hits = await searchWikimediaCommons(q, 5);
              for (const img of hits) {
                if (seen.has(img.imageUrl)) continue;
                seen.add(img.imageUrl);
                merged.push(img);
                if (merged.length >= 10) break;
              }
              if (merged.length >= 10) break;
            }

            if (merged.length === 0 && prompt !== effectiveTopic && effectiveTopic.length >= 2) {
              const fallbackHits = await searchWikimediaCommons(effectiveTopic, 6);
              for (const img of fallbackHits) {
                if (!seen.has(img.imageUrl)) merged.push(img);
              }
            }

            if (merged.length === 0) {
              return jsonResponse(
                {
                  ok: false,
                  error: 'no_images_found',
                  message:
                    'ამ თემაზე ღია ლიცენზიის სურათები ვერ მოიძებნა. სცადეთ სხვა ფორმულირება ან გადართეთ „ანიმირებული სქემა“-ზე.',
                  searchQueries,
                },
                404
              );
            }

            const artifact: VisualArtifact = {
              id: artifactId,
              kind: 'images',
              topic: effectiveTopic,
              prompt,
              createdAt: Date.now(),
              images: merged,
              searchQueries,
              note:
                caption ||
                (language === 'en'
                  ? 'Open-licensed images sourced from Wikimedia Commons.'
                  : language === 'he'
                    ? 'תמונות חופשיות ממקור Wikimedia Commons.'
                    : 'ღია ლიცენზიის სურათები Wikimedia Commons-იდან.'),
            };
            return jsonResponse({ ok: true, artifact }, 200);
          }

          if (kind === 'diagram') {
            const rawDiagram = await runStructuredJson<Record<string, unknown>>(
              request,
              `Topic: "${effectiveTopic}"\nRequest: "${prompt}"\nActive folio: "${folioLabel}"\nContext excerpt: "${topicContext}"`,
              `You are an educational visual designer specializing in Jewish/Talmudic/Halachic study diagrams (dark navy #0b1120 canvas with warm gold #f3cb77, emerald #34d399, sky #38bdf8, cream #f5f0e3, soft slate #334155).
Design a clear, step-by-step animated SVG schematic (viewBoxWidth 720, viewBoxHeight 440, 3 to 6 progressive steps, 12 to 65 clean geometric SVG elements with generous padding and legible labels >= 12px that never overlap).
Every element must have a "step" integer (1..steps.length) showing when it enters. Use animate: "fade", "draw", or "pulse" purposefully to teach sequence (e.g., tying tzitzit knots, Temple courts layout, Shabbat 39 melachot categories, sukkah walls, mikveh layers, halachic measurement comparisons).
All visible titles, captions, labels, and sourceNote strings MUST be written in ${langName(language)} (with optional brief Hebrew terms where accurate). Include a calm epistemicNote clarifying this is an illustrative learning schematic, not a binding halachic ruling (psak).`,
              DIAGRAM_SCHEMA,
              requestEnv
            );

            const diagram = sanitizeDiagramSpec(rawDiagram);
            if (!diagram) {
              return jsonResponse(
                { ok: false, error: 'diagram_invalid', message: 'სქემის აგება ვერ მოხერხდა. სცადეთ უფრო კონკრეტული მოთხოვნა.' },
                502
              );
            }

            const artifact: VisualArtifact = {
              id: artifactId,
              kind: 'diagram',
              topic: effectiveTopic,
              prompt,
              createdAt: Date.now(),
              diagram,
            };
            return jsonResponse({ ok: true, artifact }, 200);
          }

          // kind === 'map'
          const rawMap = await runStructuredJson<Record<string, unknown>>(
            request,
            `Topic: "${effectiveTopic}"\nRequest: "${prompt}"\nActive folio: "${folioLabel}"\nContext excerpt: "${topicContext}"`,
            `You are a careful historical-geographic guide for Talmudic and Biblical study.
Return real-world geographic coordinates (WGS84 latitude/longitude) for authentic locations directly connected to the topic (e.g., Jerusalem / Temple Mount, Tiberias, Zippori, Sura / Iraq, Pumbedita / Fallujah area, Mount Sinai traditional site, Jordan River, Hebron, Beersheba, etc.).
Never invent absurd coordinates. Provide 1 to 10 verified pins, optional ordered routes between pins if the topic describes a journey or comparison, an appropriate zoom (6–13), and clear descriptions in ${langName(language)} (with optional Hebrew names in hebrewLabel). Add an epistemicNote noting when historical site identifications are approximate or debated among scholars.`,
            MAP_SCHEMA,
            requestEnv
          );

          const map = sanitizeMapData(rawMap);
          if (!map) {
            return jsonResponse(
              { ok: false, error: 'map_invalid', message: 'ამ თემისთვის ზუსტი გეოგრაფიული წერტილები ვერ მოიძებნა.' },
              502
            );
          }

          const artifact: VisualArtifact = {
            id: artifactId,
            kind: 'map',
            topic: effectiveTopic,
            prompt,
            createdAt: Date.now(),
            map,
          };
          return jsonResponse({ ok: true, artifact }, 200);
        } catch (err) {
          const status =
            err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
              ? err.status
              : 502;
          const msg = err instanceof Error ? err.message : '';
          if (status === 503 || msg === 'missing_gemini_key') {
            return jsonResponse(
              {
                ok: false,
                error: 'missing_api_key',
                message: 'სქემისა და რუკის გასაგენერირებლად საჭიროა GEMINI_API_KEY ან მომხმარებლის გასაღები.',
              },
              503
            );
          }
          if (status === 429 || msg.includes('429')) {
            return jsonResponse(
              { ok: false, error: 'rate_limited', message: 'დროებითი ლიმიტი ამოიწურა — სცადეთ რამდენიმე წამში.' },
              429
            );
          }
          return jsonResponse(
            { ok: false, error: 'visual_generation_failed', message: 'ვიზუალის მომზადება ვერ მოხერხდა. სცადეთ ხელახლა.' },
            502
          );
        }
      },
    },
  },
});
