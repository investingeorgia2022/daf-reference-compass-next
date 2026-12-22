export type VisualKind = 'images' | 'diagram' | 'map';
export type VisualMode = 'show' | 'offer';

export const VISUAL_KINDS = ['images', 'diagram', 'map'] as const;
export const VISUAL_MODES = ['show', 'offer'] as const;
export const MAX_SESSION_VISUALS = 12;
export const MAX_VISUAL_PROMPT_CHARS = 320;
export const SHOW_VISUAL_TOOL_NAME = 'show_visual_explanation';

export interface VisualRequest {
  id: string;
  kind: VisualKind;
  mode: VisualMode;
  topic: string;
  prompt: string;
  language: string;
  origin: 'rabbi' | 'user' | 'room';
  timestamp: number;
}

export interface VisualGalleryImage {
  id: string;
  title: string;
  imageUrl: string;
  thumbUrl: string;
  sourcePageUrl: string;
  description: string;
  credit: string;
  license: string;
  width?: number;
  height?: number;
}

export type DiagramElementType =
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'polyline'
  | 'path'
  | 'text';

export interface DiagramElement {
  id: string;
  type: DiagramElementType;
  step: number;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  width?: number;
  height?: number;
  r?: number;
  rx?: number;
  ry?: number;
  points?: string;
  d?: string;
  text?: string;
  fontSize?: number;
  textAnchor?: 'start' | 'middle' | 'end';
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  opacity?: number;
  fontWeight?: 'normal' | 'bold';
  animate?: 'fade' | 'pulse' | 'draw' | 'none';
}

export interface DiagramStep {
  step: number;
  title: string;
  caption: string;
  sourceNote?: string;
}

export interface DiagramSpec {
  title: string;
  subtitle: string;
  viewBoxWidth: number;
  viewBoxHeight: number;
  steps: DiagramStep[];
  elements: DiagramElement[];
  epistemicNote?: string;
}

export interface VisualMapPin {
  id: string;
  label: string;
  hebrewLabel?: string;
  lat: number;
  lng: number;
  era?: string;
  description: string;
  sourceRef?: string;
}

export interface VisualMapRoute {
  id: string;
  label: string;
  pinIds: string[];
  color?: string;
}

export interface VisualMapData {
  title: string;
  subtitle: string;
  center: { lat: number; lng: number };
  zoom: number;
  pins: VisualMapPin[];
  routes: VisualMapRoute[];
  epistemicNote?: string;
}

export interface VisualArtifact {
  id: string;
  kind: VisualKind;
  topic: string;
  prompt: string;
  createdAt: number;
  images?: VisualGalleryImage[];
  searchQueries?: string[];
  diagram?: DiagramSpec;
  map?: VisualMapData;
  note?: string;
}

const ALLOWED_KINDS = new Set<string>(VISUAL_KINDS);
const ALLOWED_MODES = new Set<string>(VISUAL_MODES);
const ALLOWED_ELEMENT_TYPES = new Set<string>([
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'path',
  'text',
]);

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|none|transparent|rgba?\([\d.,\s%]+\))$/;
const SAFE_PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const SAFE_POINTS_RE = /^[0-9.,\s-]+$/;
const SAFE_DASH_RE = /^[0-9.,\s]+$/;

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeVisualKind(raw: unknown): VisualKind {
  if (typeof raw !== 'string') return 'images';
  const clean = raw.trim().toLowerCase();
  if (ALLOWED_KINDS.has(clean)) return clean as VisualKind;
  if (
    clean.includes('map') ||
    clean.includes('geo') ||
    clean.includes('route') ||
    clean.includes('რუკ') ||
    clean.includes('რუქ') ||
    clean.includes('מפה')
  ) {
    return 'map';
  }
  if (
    clean.includes('diagram') ||
    clean.includes('anim') ||
    clean.includes('step') ||
    clean.includes('scheme') ||
    clean.includes('სქემ') ||
    clean.includes('ანიმ') ||
    clean.includes('დიაგ') ||
    clean.includes('תרשים')
  ) {
    return 'diagram';
  }
  return 'images';
}

export function getVisualKindLabel(kind: VisualKind, lang?: string): string {
  if (lang === 'he') {
    if (kind === 'map') return 'מפה';
    if (kind === 'diagram') return 'תרשים';
    return 'תמונות';
  }
  if (lang === 'en') {
    if (kind === 'map') return 'Map';
    if (kind === 'diagram') return 'Diagram';
    return 'Images';
  }
  if (kind === 'map') return 'რუკა';
  if (kind === 'diagram') return 'ანიმირებული სქემა';
  return 'სურათები';
}

export function validateVisualToolArgs(args: Record<string, unknown> | undefined):
  | {
      ok: true;
      kind: VisualKind;
      mode: VisualMode;
      topic: string;
      prompt: string;
    }
  | { ok: false; reason: string } {
  if (!args || typeof args !== 'object') {
    return { ok: false, reason: 'missing_args' };
  }
  const kind = normalizeVisualKind(args['kind']);
  const rawMode = typeof args['mode'] === 'string' ? args['mode'].trim().toLowerCase() : 'offer';
  const mode: VisualMode = ALLOWED_MODES.has(rawMode) ? (rawMode as VisualMode) : 'offer';
  const topic = cleanString(args['topic'], 120);
  const prompt = cleanString(args['prompt'] ?? args['query'] ?? topic, MAX_VISUAL_PROMPT_CHARS);
  if (!topic && !prompt) {
    return { ok: false, reason: 'missing_topic' };
  }
  return {
    ok: true,
    kind,
    mode,
    topic: topic || prompt.slice(0, 80),
    prompt: prompt || topic,
  };
}

export function sanitizeGalleryImages(raw: unknown): VisualGalleryImage[] {
  if (!Array.isArray(raw)) return [];
  const out: VisualGalleryImage[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const imageUrl = rec['imageUrl'];
    const thumbUrl = rec['thumbUrl'];
    const sourcePageUrl = rec['sourcePageUrl'];
    if (!isSafeHttpsUrl(imageUrl) || !isSafeHttpsUrl(thumbUrl)) continue;
    if (seen.has(imageUrl)) continue;
    seen.add(imageUrl);
    const id = cleanString(rec['id'], 120) || `img-${out.length + 1}`;
    const img: VisualGalleryImage = {
      id,
      title: cleanString(rec['title'], 140) || 'Wikimedia Commons',
      imageUrl,
      thumbUrl,
      sourcePageUrl: isSafeHttpsUrl(sourcePageUrl) ? sourcePageUrl : imageUrl,
      description: cleanString(rec['description'], 360),
      credit: cleanString(rec['credit'], 140),
      license: cleanString(rec['license'], 90) || 'Public / Open License',
    };
    const w = Number(rec['width']);
    const h = Number(rec['height']);
    if (Number.isFinite(w) && w > 0) img.width = Math.round(w);
    if (Number.isFinite(h) && h > 0) img.height = Math.round(h);
    out.push(img);
    if (out.length >= 12) break;
  }
  return out;
}

export function sanitizeDiagramSpec(raw: unknown): DiagramSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const viewBoxWidth = clampNumber(rec['viewBoxWidth'], 320, 1200, 720);
  const viewBoxHeight = clampNumber(rec['viewBoxHeight'], 220, 800, 440);

  const rawSteps = Array.isArray(rec['steps']) ? rec['steps'] : [];
  const steps: DiagramStep[] = [];
  for (let i = 0; i < rawSteps.length && steps.length < 8; i += 1) {
    const s = rawSteps[i];
    if (!s || typeof s !== 'object') continue;
    const sr = s as Record<string, unknown>;
    const title = cleanString(sr['title'], 100);
    const caption = cleanString(sr['caption'], 360);
    if (!title && !caption) continue;
    const stepObj: DiagramStep = {
      step: Math.max(1, Math.round(clampNumber(sr['step'], 1, 8, i + 1))),
      title: title || `ნაბიჯი ${i + 1}`,
      caption,
    };
    const sourceNote = cleanString(sr['sourceNote'], 160);
    if (sourceNote) stepObj.sourceNote = sourceNote;
    steps.push(stepObj);
  }
  if (steps.length === 0) {
    steps.push({ step: 1, title: 'სქემა', caption: '' });
  }

  const rawElements = Array.isArray(rec['elements']) ? rec['elements'] : [];
  const elements: DiagramElement[] = [];
  for (let i = 0; i < rawElements.length && elements.length < 140; i += 1) {
    const el = rawElements[i];
    if (!el || typeof el !== 'object') continue;
    const er = el as Record<string, unknown>;
    const rawType = typeof er['type'] === 'string' ? er['type'].trim().toLowerCase() : '';
    if (!ALLOWED_ELEMENT_TYPES.has(rawType)) continue;
    const type = rawType as DiagramElementType;

    const animateRaw = typeof er['animate'] === 'string' ? er['animate'].trim().toLowerCase() : 'fade';
    const animate: DiagramElement['animate'] =
      animateRaw === 'pulse' || animateRaw === 'draw' || animateRaw === 'none' ? animateRaw : 'fade';

    const out: DiagramElement = {
      id: cleanString(er['id'], 48) || `el-${i + 1}`,
      type,
      step: Math.max(1, Math.round(clampNumber(er['step'], 1, steps.length, 1))),
      fill: safeColor(er['fill'], type === 'line' || type === 'polyline' || type === 'path' ? 'none' : '#d4a44a'),
      stroke: safeColor(er['stroke'], type === 'text' ? 'none' : '#f3cb77'),
      strokeWidth: clampNumber(er['strokeWidth'], 0, 14, type === 'text' ? 0 : 2),
      opacity: clampNumber(er['opacity'], 0.05, 1, 1),
      animate,
    };

    if (typeof er['x'] === 'number' || typeof er['x'] === 'string') {
      out.x = clampNumber(er['x'], 0, viewBoxWidth, 0);
    }
    if (typeof er['y'] === 'number' || typeof er['y'] === 'string') {
      out.y = clampNumber(er['y'], 0, viewBoxHeight, 0);
    }
    if (typeof er['x2'] === 'number' || typeof er['x2'] === 'string') {
      out.x2 = clampNumber(er['x2'], 0, viewBoxWidth, 0);
    }
    if (typeof er['y2'] === 'number' || typeof er['y2'] === 'string') {
      out.y2 = clampNumber(er['y2'], 0, viewBoxHeight, 0);
    }
    if (type === 'rect') {
      out.width = clampNumber(er['width'], 1, viewBoxWidth, 80);
      out.height = clampNumber(er['height'], 1, viewBoxHeight, 48);
      if (er['rx'] !== undefined) out.rx = clampNumber(er['rx'], 0, 48, 0);
    } else if (type === 'circle') {
      out.r = clampNumber(er['r'], 1, 240, 20);
    } else if (type === 'ellipse') {
      out.rx = clampNumber(er['rx'], 1, 300, 30);
      out.ry = clampNumber(er['ry'], 1, 240, 20);
    } else if (type === 'polyline') {
      const pts = typeof er['points'] === 'string' ? er['points'].trim() : '';
      if (!pts || !SAFE_POINTS_RE.test(pts)) continue;
      out.points = pts.slice(0, 600);
    } else if (type === 'path') {
      const d = typeof er['d'] === 'string' ? er['d'].trim() : '';
      if (!d || !SAFE_PATH_RE.test(d)) continue;
      out.d = d.slice(0, 900);
    } else if (type === 'text') {
      const text = cleanString(er['text'], 90);
      if (!text) continue;
      out.text = text;
      out.fontSize = clampNumber(er['fontSize'], 9, 36, 14);
      const anchor = typeof er['textAnchor'] === 'string' ? er['textAnchor'].trim() : 'middle';
      out.textAnchor = anchor === 'start' || anchor === 'end' ? anchor : 'middle';
      out.fontWeight = er['fontWeight'] === 'bold' ? 'bold' : 'normal';
    }

    if (typeof er['strokeDasharray'] === 'string') {
      const dash = er['strokeDasharray'].trim();
      if (SAFE_DASH_RE.test(dash)) out.strokeDasharray = dash.slice(0, 40);
    }

    elements.push(out);
  }

  if (elements.length === 0) return null;

  const spec: DiagramSpec = {
    title: cleanString(rec['title'], 120) || 'ინტერაქტიული სქემა',
    subtitle: cleanString(rec['subtitle'], 220),
    viewBoxWidth,
    viewBoxHeight,
    steps,
    elements,
  };
  const epistemicNote = cleanString(rec['epistemicNote'], 220);
  if (epistemicNote) spec.epistemicNote = epistemicNote;
  return spec;
}

export function sanitizeMapData(raw: unknown): VisualMapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const rawPins = Array.isArray(rec['pins']) ? rec['pins'] : [];
  const pins: VisualMapPin[] = [];
  const pinIds = new Set<string>();

  for (let i = 0; i < rawPins.length && pins.length < 18; i += 1) {
    const p = rawPins[i];
    if (!p || typeof p !== 'object') continue;
    const pr = p as Record<string, unknown>;
    const lat = Number(pr['lat']);
    const lng = Number(pr['lng']);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -85 || lat > 85 || lng < -180 || lng > 180) continue;
    const id = cleanString(pr['id'], 40) || `pin-${i + 1}`;
    const label = cleanString(pr['label'], 100);
    if (!label) continue;
    pinIds.add(id);
    const pin: VisualMapPin = {
      id,
      label,
      lat,
      lng,
      description: cleanString(pr['description'], 320),
    };
    const he = cleanString(pr['hebrewLabel'], 80);
    if (he) pin.hebrewLabel = he;
    const era = cleanString(pr['era'], 80);
    if (era) pin.era = era;
    const sourceRef = cleanString(pr['sourceRef'], 120);
    if (sourceRef) pin.sourceRef = sourceRef;
    pins.push(pin);
  }

  if (pins.length === 0) return null;

  const rawRoutes = Array.isArray(rec['routes']) ? rec['routes'] : [];
  const routes: VisualMapRoute[] = [];
  for (let i = 0; i < rawRoutes.length && routes.length < 6; i += 1) {
    const r = rawRoutes[i];
    if (!r || typeof r !== 'object') continue;
    const rr = r as Record<string, unknown>;
    const ids = Array.isArray(rr['pinIds'])
      ? rr['pinIds']
          .map((x) => cleanString(x, 40))
          .filter((x) => pinIds.has(x))
      : [];
    if (ids.length < 2) continue;
    routes.push({
      id: cleanString(rr['id'], 40) || `route-${i + 1}`,
      label: cleanString(rr['label'], 90) || 'მარშრუტი',
      pinIds: ids,
      color: safeColor(rr['color'], '#f3cb77'),
    });
  }

  const avgLat = pins.reduce((acc, p) => acc + p.lat, 0) / pins.length;
  const avgLng = pins.reduce((acc, p) => acc + p.lng, 0) / pins.length;
  const rawCenter = rec['center'] as Record<string, unknown> | undefined;
  const centerLat = Number(rawCenter?.['lat']);
  const centerLng = Number(rawCenter?.['lng']);

  const mapData: VisualMapData = {
    title: cleanString(rec['title'], 120) || 'ინტერაქტიული რუკა',
    subtitle: cleanString(rec['subtitle'], 220),
    center: {
      lat: Number.isFinite(centerLat) && centerLat >= -85 && centerLat <= 85 ? centerLat : avgLat,
      lng: Number.isFinite(centerLng) && centerLng >= -180 && centerLng <= 180 ? centerLng : avgLng,
    },
    zoom: clampNumber(rec['zoom'], 2, 17, pins.length === 1 ? 11 : 7),
    pins,
    routes,
  };
  const epistemicNote = cleanString(rec['epistemicNote'], 220);
  if (epistemicNote) mapData.epistemicNote = epistemicNote;
  return mapData;
}

export function sanitizeVisualArtifact(raw: unknown): VisualArtifact | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = cleanString(rec['id'], 100);
  const kind = normalizeVisualKind(rec['kind']);
  const topic = cleanString(rec['topic'], 120);
  if (!id || !topic) return null;
  const artifact: VisualArtifact = {
    id,
    kind,
    topic,
    prompt: cleanString(rec['prompt'], MAX_VISUAL_PROMPT_CHARS) || topic,
    createdAt: typeof rec['createdAt'] === 'number' && Number.isFinite(rec['createdAt']) ? rec['createdAt'] : Date.now(),
  };
  if (rec['images'] !== undefined) {
    const imgs = sanitizeGalleryImages(rec['images']);
    if (imgs.length > 0) artifact.images = imgs;
  }
  if (Array.isArray(rec['searchQueries'])) {
    artifact.searchQueries = rec['searchQueries']
      .map((q) => cleanString(q, 80))
      .filter(Boolean)
      .slice(0, 4);
  }
  if (rec['diagram'] !== undefined) {
    const d = sanitizeDiagramSpec(rec['diagram']);
    if (d) artifact.diagram = d;
  }
  if (rec['map'] !== undefined) {
    const m = sanitizeMapData(rec['map']);
    if (m) artifact.map = m;
  }
  const note = cleanString(rec['note'], 260);
  if (note) artifact.note = note;
  if (!artifact.images && !artifact.diagram && !artifact.map) return null;
  return artifact;
}
