export type ContextSourceType = 'paste' | 'txt' | 'pdf' | 'docx';

export interface AttachedContextAnalysis {
  summary: string;
  keyTheses: string[];
  connectionsToTopic: string[];
  tensionsOrQuestions: string[];
  keyTerms: string[];
  relevantExcerpts: string[];
}

export interface AttachedContextSource {
  id: string;
  title: string;
  sourceType: ContextSourceType;
  wordCount: number;
  charCount: number;
  linkedFolioLabel: string;
  focusNote?: string;
  previewText: string;
  analysis: AttachedContextAnalysis;
  enabled: boolean;
  savedLocally: boolean;
  addedByName?: string;
  createdAt: number;
}

export const DAF_FOCUS_CATEGORIES = [
  'gemara',
  'mishnah',
  'rashi',
  'tosafot',
  'masoret',
  'ein_mishpat',
  'torah_or',
  'gilyon',
] as const;

export type DafFocusCategory = (typeof DAF_FOCUS_CATEGORIES)[number];
export type DafFocusAction = 'focus' | 'return';

export interface DafFocusCommand {
  id: string;
  category: DafFocusCategory;
  query?: string;
  label?: string;
  action: DafFocusAction;
  origin: 'rabbi' | 'lookup' | 'room';
  timestamp: number;
}

export const CHAVRUTA_MAX_RAW_TEXT_CHARS = 200_000;
export const CHAVRUTA_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const CHAVRUTA_MAX_CONTEXT_SOURCES = 8;
export const CHAVRUTA_MAX_SILENT_CONTEXT_CHARS = 30_000;
export const CHAVRUTA_DAF_FOCUS_EVENT = 'talmud-chavruta-daf-focus';
export const CHAVRUTA_DAF_SYNC_STORAGE_KEY = 'chavruta-daf-sync-enabled-v1';
export const CHAVRUTA_SAVED_SOURCES_STORAGE_KEY = 'chavruta-saved-context-sources-v1';
const MAX_LOCAL_STORAGE_BYTES = 450_000;

const ALLOWED_FOCUS_CATEGORIES = new Set<string>(DAF_FOCUS_CATEGORIES);

const CATEGORY_LABELS_KA: Record<DafFocusCategory, string> = {
  gemara: 'გემარა',
  mishnah: 'მიშნა',
  rashi: 'რაში',
  tosafot: 'თოსაფოთი',
  masoret: 'მასორეთ ჰაშასი',
  ein_mishpat: 'ყეინ მიშფატი',
  torah_or: 'თორა ორ',
  gilyon: 'გილიონ ჰაშასი',
};

const CATEGORY_LABELS_EN: Record<DafFocusCategory, string> = {
  gemara: 'Gemara',
  mishnah: 'Mishnah',
  rashi: 'Rashi',
  tosafot: 'Tosafot',
  masoret: 'Masoret HaShas',
  ein_mishpat: 'Ein Mishpat',
  torah_or: 'Torah Or',
  gilyon: 'Gilyon HaShas',
};

export function getDafFocusCategoryLabel(category: DafFocusCategory, lang?: string): string {
  return lang === 'ka' ? CATEGORY_LABELS_KA[category] : CATEGORY_LABELS_EN[category];
}

export function normalizeDafFocusCategory(raw: unknown): DafFocusCategory | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ALLOWED_FOCUS_CATEGORIES.has(clean)) return clean as DafFocusCategory;
  if (clean.includes('rashi') || clean.includes('רשי') || clean.includes('რაშ')) return 'rashi';
  if (clean.includes('tos') || clean.includes('תוס') || clean.includes('თოს')) return 'tosafot';
  if (clean.includes('mishn') || clean.includes('מתני') || clean.includes('משנה') || clean.includes('მიშნ')) {
    return 'mishnah';
  }
  if (clean.includes('gemar') || clean.includes('גמ') || clean.includes('გემარ')) return 'gemara';
  if (clean.includes('masor') || clean.includes('מסורת') || clean.includes('მასორ')) return 'masoret';
  if (clean.includes('ein') || clean.includes('עין') || clean.includes('ყეინ')) return 'ein_mishpat';
  if (clean.includes('torah') || clean.includes('תורה') || clean.includes('თორა')) return 'torah_or';
  if (clean.includes('gily') || clean.includes('גילי') || clean.includes('გილი')) return 'gilyon';
  return null;
}

export function validateDafFocusArgs(args: Record<string, unknown> | undefined):
  | { ok: true; category: DafFocusCategory; query?: string; label?: string; action: DafFocusAction }
  | { ok: false; reason: string } {
  if (!args || typeof args !== 'object') {
    return { ok: false, reason: 'missing_args' };
  }
  const rawAction = typeof args['action'] === 'string' ? args['action'].trim().toLowerCase() : 'focus';
  const action: DafFocusAction = rawAction === 'return' ? 'return' : 'focus';
  const category = normalizeDafFocusCategory(args['category']) ?? (action === 'return' ? 'gemara' : null);
  if (!category) {
    return { ok: false, reason: 'invalid_category' };
  }
  const query =
    typeof args['query'] === 'string' ? args['query'].replace(/\s+/g, ' ').trim().slice(0, 180) : '';
  const label =
    typeof args['label'] === 'string' ? args['label'].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  return {
    ok: true,
    category,
    ...(query ? { query } : {}),
    ...(label ? { label } : {}),
    action,
  };
}

export function dispatchChavrutaDafFocus(command: DafFocusCommand): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<DafFocusCommand>(CHAVRUTA_DAF_FOCUS_EVENT, { detail: command }));
}

export function loadDafSyncEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_DAF_SYNC_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveDafSyncEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAVRUTA_DAF_SYNC_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function sanitizeStringArray(raw: unknown, maxItems = 12, maxLen = 500): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeContextSource(raw: unknown): AttachedContextSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj['id'] === 'string' ? obj['id'].trim().slice(0, 80) : '';
  const title = typeof obj['title'] === 'string' ? obj['title'].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const rawType = typeof obj['sourceType'] === 'string' ? obj['sourceType'] : 'paste';
  const sourceType: ContextSourceType =
    rawType === 'txt' || rawType === 'pdf' || rawType === 'docx' ? rawType : 'paste';
  if (!id || !title) return null;

  const rawAnalysis = (obj['analysis'] && typeof obj['analysis'] === 'object'
    ? obj['analysis']
    : {}) as Record<string, unknown>;
  const summary =
    typeof rawAnalysis['summary'] === 'string'
      ? rawAnalysis['summary'].trim().slice(0, 2400)
      : '';
  if (!summary) return null;

  return {
    id,
    title,
    sourceType,
    wordCount:
      typeof obj['wordCount'] === 'number' && Number.isFinite(obj['wordCount'])
        ? Math.max(0, Math.round(obj['wordCount']))
        : 0,
    charCount:
      typeof obj['charCount'] === 'number' && Number.isFinite(obj['charCount'])
        ? Math.max(0, Math.round(obj['charCount']))
        : 0,
    linkedFolioLabel:
      typeof obj['linkedFolioLabel'] === 'string'
        ? obj['linkedFolioLabel'].replace(/\s+/g, ' ').trim().slice(0, 100)
        : '',
    ...(typeof obj['focusNote'] === 'string' && obj['focusNote'].trim()
      ? { focusNote: obj['focusNote'].replace(/\s+/g, ' ').trim().slice(0, 240) }
      : {}),
    previewText:
      typeof obj['previewText'] === 'string' ? obj['previewText'].trim().slice(0, 600) : '',
    analysis: {
      summary,
      keyTheses: sanitizeStringArray(rawAnalysis['keyTheses'], 10, 420),
      connectionsToTopic: sanitizeStringArray(rawAnalysis['connectionsToTopic'], 10, 480),
      tensionsOrQuestions: sanitizeStringArray(rawAnalysis['tensionsOrQuestions'], 8, 420),
      keyTerms: sanitizeStringArray(rawAnalysis['keyTerms'], 16, 80),
      relevantExcerpts: sanitizeStringArray(rawAnalysis['relevantExcerpts'], 8, 600),
    },
    enabled: obj['enabled'] !== false,
    savedLocally: Boolean(obj['savedLocally']),
    ...(typeof obj['addedByName'] === 'string' && obj['addedByName'].trim()
      ? { addedByName: obj['addedByName'].trim().slice(0, 48) }
      : {}),
    createdAt:
      typeof obj['createdAt'] === 'number' && Number.isFinite(obj['createdAt'])
        ? obj['createdAt']
        : Date.now(),
  };
}

export function loadSavedContextSources(): AttachedContextSource[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_SAVED_SOURCES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: AttachedContextSource[] = [];
    for (const item of parsed) {
      const clean = sanitizeContextSource(item);
      if (clean) out.push({ ...clean, savedLocally: true });
      if (out.length >= CHAVRUTA_MAX_CONTEXT_SOURCES) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function persistSavedContextSources(
  sources: AttachedContextSource[]
): { ok: boolean; reason?: 'quota_exceeded' } {
  if (typeof window === 'undefined') return { ok: true };
  const toSave = sources
    .filter((s) => s.savedLocally)
    .slice(0, CHAVRUTA_MAX_CONTEXT_SOURCES)
    .map((s) => ({ ...s, savedLocally: true }));
  try {
    if (toSave.length === 0) {
      window.localStorage.removeItem(CHAVRUTA_SAVED_SOURCES_STORAGE_KEY);
      return { ok: true };
    }
    const serialized = JSON.stringify(toSave);
    if (serialized.length > MAX_LOCAL_STORAGE_BYTES) {
      return { ok: false, reason: 'quota_exceeded' };
    }
    window.localStorage.setItem(CHAVRUTA_SAVED_SOURCES_STORAGE_KEY, serialized);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'quota_exceeded' };
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Formats active supplementary context sources into a compact silent context update.
 * Enforces an explicit epistemic boundary so Rabbi Avraham never treats user-uploaded
 * commentary or essays as primary Talmudic proof (raya) or binding halacha.
 */
export function formatAttachedSourcesForPrompt(
  sources: readonly AttachedContextSource[],
  maxChars = CHAVRUTA_MAX_SILENT_CONTEXT_CHARS
): string {
  const active = sources.filter((s) => s.enabled);
  if (active.length === 0) {
    return [
      '[SILENT CONTEXT UPDATE — NO SUPPLEMENTARY TEXTS ACTIVE]',
      'All user-provided supplementary texts have been cleared or disabled. Continue studying strictly from the active primary page and verified Sefaria sources without acknowledging this update aloud.',
    ].join('\n');
  }

  const header = [
    '[SILENT CONTEXT UPDATE — USER-PROVIDED SUPPLEMENTARY SOURCES]',
    'Absorb these analyzed supplementary texts silently into your background knowledge for future turns. DO NOT reply or greet right now.',
    'EPISTEMIC RULE: These texts are USER-PROVIDED SUPPLEMENTARY SOURCES (articles, notes, or external essays) — NOT primary Talmudic text (raya) and NOT binding halacha (psak). Always distinguish their claims from verbatim Gemara, Mishnah, Rashi, Tosafot, or Sefaria sources, and weave their insights into your reasoning when relevant to the learner\'s questions.',
    '',
  ].join('\n');

  const chunks: string[] = [header];
  let used = header.length;

  for (let i = 0; i < active.length; i += 1) {
    const src = active[i]!;
    const lines: string[] = [
      `--- Source ${i + 1}: "${src.title}" (${src.sourceType.toUpperCase()}, ${src.wordCount} words${src.linkedFolioLabel ? `, linked to ${src.linkedFolioLabel}` : ''}) ---`,
    ];
    if (src.focusNote) {
      lines.push(`Focus Note: ${src.focusNote}`);
    }
    lines.push(`Summary: ${src.analysis.summary}`);
    if (src.analysis.keyTheses.length > 0) {
      lines.push('Key Theses:');
      for (const t of src.analysis.keyTheses) lines.push(`- ${t}`);
    }
    if (src.analysis.connectionsToTopic.length > 0) {
      lines.push('Connections to Active Study Topic:');
      for (const c of src.analysis.connectionsToTopic) lines.push(`- ${c}`);
    }
    if (src.analysis.tensionsOrQuestions.length > 0) {
      lines.push('Tensions / Discussion Questions:');
      for (const q of src.analysis.tensionsOrQuestions) lines.push(`- ${q}`);
    }
    if (src.analysis.keyTerms.length > 0) {
      lines.push(`Key Terms: ${src.analysis.keyTerms.join(', ')}`);
    }
    if (src.analysis.relevantExcerpts.length > 0) {
      lines.push('Relevant Verbatim Excerpts:');
      for (const ex of src.analysis.relevantExcerpts) lines.push(`> ${ex}`);
    }
    const block = `${lines.join('\n')}\n`;
    if (used + block.length > maxChars) {
      const remaining = maxChars - used - 20;
      if (remaining > 300) {
        chunks.push(`${block.slice(0, remaining).trimEnd()}…\n`);
      }
      break;
    }
    chunks.push(block);
    used += block.length;
  }

  return chunks.join('\n').trim();
}
