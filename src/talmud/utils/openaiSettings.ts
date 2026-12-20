// Optional BYOK OpenAI / ChatGPT API key (sessionStorage / in-memory ONLY) and non-secret model preferences.

export interface OpenAiSettings {
  apiKey: string;
  byokEnabled: boolean;
  model: string;
}

export const OPENAI_BYOK_HEADER_NAME = 'X-User-OpenAI-Key';
export const OPENAI_MODEL_HEADER_NAME = 'x-openai-model';

const PREFS_KEY = 'talmud-openai-settings-v1';
const SESSION_BYOK_KEY = 'talmud-openai-byok-session-v1';

export const OPENAI_MODEL_CHOICES = [
  { id: 'gpt-4o', label: 'GPT-4o — ღრმა ანალიზი და სიზუსტე' },
  { id: 'gpt-4.1', label: 'GPT-4.1 — ვრცელი წყაროების კვლევა' },
  { id: 'gpt-4o-mini', label: 'GPT-4o Mini — სწრაფი და ეკონომიური' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini — სწრაფი კვლევა' },
  { id: 'o4-mini', label: 'o4-mini — ნაბიჯ-ნაბიჯ მსჯელობა' },
] as const;

export const DEFAULT_OPENAI: OpenAiSettings = {
  apiKey: '',
  byokEnabled: false,
  model: 'gpt-4o',
};

let memoryOpenAiByok: { apiKey: string; byokEnabled: boolean } = {
  apiKey: '',
  byokEnabled: false,
};

function readModelFromLocalStorage(): string {
  if (typeof window === 'undefined') return DEFAULT_OPENAI.model;
  try {
    const rawText = window.localStorage.getItem(PREFS_KEY);
    if (!rawText) return DEFAULT_OPENAI.model;
    const raw = JSON.parse(rawText);
    const model =
      typeof raw?.model === 'string' && raw.model.trim() ? raw.model.trim() : DEFAULT_OPENAI.model;
    // Scrub any legacy apiKey/byokEnabled from localStorage immediately.
    if (raw && typeof raw === 'object' && ('apiKey' in raw || 'byokEnabled' in raw)) {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify({ model }));
    }
    return model;
  } catch {
    return DEFAULT_OPENAI.model;
  }
}

function readOpenAiByokFromSession(): { apiKey: string; byokEnabled: boolean } {
  if (typeof window === 'undefined') return { apiKey: '', byokEnabled: false };
  try {
    const rawText = window.sessionStorage.getItem(SESSION_BYOK_KEY);
    if (!rawText) return { ...memoryOpenAiByok };
    const raw = JSON.parse(rawText);
    const apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey : '';
    const byokEnabled = Boolean(raw?.byokEnabled) && apiKey.trim().length > 0;
    memoryOpenAiByok = { apiKey, byokEnabled };
    return { apiKey, byokEnabled };
  } catch {
    return { ...memoryOpenAiByok };
  }
}

function writeOpenAiByokToSession(apiKey: string, byokEnabled: boolean): void {
  const cleanKey = apiKey;
  const enabled = Boolean(byokEnabled);
  memoryOpenAiByok = { apiKey: cleanKey, byokEnabled: enabled };
  if (typeof window === 'undefined') return;
  try {
    if (!cleanKey.trim() && !enabled) {
      window.sessionStorage.removeItem(SESSION_BYOK_KEY);
    } else {
      window.sessionStorage.setItem(
        SESSION_BYOK_KEY,
        JSON.stringify({ apiKey: cleanKey, byokEnabled: enabled })
      );
    }
  } catch {
    // Fall back to in-memory only when sessionStorage is blocked.
  }
}

export function loadOpenAiSettings(): OpenAiSettings {
  if (typeof window === 'undefined') return DEFAULT_OPENAI;
  const model = readModelFromLocalStorage();
  const byok = readOpenAiByokFromSession();
  return {
    ...DEFAULT_OPENAI,
    model,
    apiKey: byok.apiKey,
    byokEnabled: byok.byokEnabled,
  };
}

export function saveOpenAiSettings(s: OpenAiSettings): void {
  if (typeof window === 'undefined') return;
  const model = (s.model || DEFAULT_OPENAI.model).trim();
  try {
    // Never persist apiKey or byokEnabled to localStorage.
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ model }));
  } catch {
    // Ignore storage errors.
  }
  writeOpenAiByokToSession(s.apiKey || '', Boolean(s.byokEnabled));
  window.dispatchEvent(new CustomEvent('talmud-openai-settings-changed'));
}

export function clearOpenAiByokKey(): void {
  memoryOpenAiByok = { apiKey: '', byokEnabled: false };
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_BYOK_KEY);
  } catch {
    // Ignore storage errors.
  }
  readModelFromLocalStorage();
  window.dispatchEvent(new CustomEvent('talmud-openai-settings-changed'));
}

export function hasActiveOpenAiByokKey(): boolean {
  const s = readOpenAiByokFromSession();
  return s.byokEnabled && s.apiKey.trim().length > 0;
}

export function openAiHeaders(): Record<string, string> {
  const s = loadOpenAiSettings();
  const trimmedKey = s.apiKey.trim();
  if (!s.byokEnabled || !trimmedKey) return {};
  return {
    [OPENAI_BYOK_HEADER_NAME]: trimmedKey,
    [OPENAI_MODEL_HEADER_NAME]: s.model || DEFAULT_OPENAI.model,
  };
}
