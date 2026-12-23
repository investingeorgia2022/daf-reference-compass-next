// Optional BYOK Gemini API key (sessionStorage / in-memory ONLY) and non-secret model preferences.
export type GeminiMode = 'auto' | 'fixed';

export interface GeminiSettings {
  apiKey: string;
  byokEnabled: boolean;
  mode: GeminiMode;
  fixedModel: string;
  complexModel: string; // model used for the "complex" tier (e.g. Argon); empty = pro alias
}

export const BYOK_HEADER_NAME = 'X-User-Gemini-Key';

const PREFS_KEY = 'talmud-gemini-settings-v1';
const SESSION_BYOK_KEY = 'talmud-gemini-byok-session-v1';

export const DEFAULT_GEMINI: GeminiSettings = {
  apiKey: '',
  byokEnabled: false,
  mode: 'auto',
  fixedModel: 'gemini-flash-latest',
  complexModel: '',
};

export const GEMINI_MODEL_CHOICES = [
  { id: 'gemini-flash-latest', label: '⚡ Flash (უახლესი) — ყოველდღიური' },
  { id: 'gemini-flash-lite-latest', label: '🚀 Flash-Lite (უახლესი) — უსწრაფესი' },
  { id: 'gemini-pro-latest', label: '🧠 Pro (უახლესი) — ღრმა ანალიზი' },
];

// In-memory fallback when sessionStorage is unavailable or blocked.
let memoryByok: { apiKey: string; byokEnabled: boolean } = {
  apiKey: '',
  byokEnabled: false,
};

function readPrefsFromLocalStorage(): Pick<GeminiSettings, 'mode' | 'fixedModel' | 'complexModel'> {
  if (typeof window === 'undefined') {
    return {
      mode: DEFAULT_GEMINI.mode,
      fixedModel: DEFAULT_GEMINI.fixedModel,
      complexModel: DEFAULT_GEMINI.complexModel,
    };
  }
  try {
    const rawText = window.localStorage.getItem(PREFS_KEY);
    if (!rawText) {
      return {
        mode: DEFAULT_GEMINI.mode,
        fixedModel: DEFAULT_GEMINI.fixedModel,
        complexModel: DEFAULT_GEMINI.complexModel,
      };
    }
    const raw = JSON.parse(rawText);
    const prefs = {
      mode: (raw?.mode === 'fixed' ? 'fixed' : 'auto') as GeminiMode,
      fixedModel: typeof raw?.fixedModel === 'string' && raw.fixedModel ? raw.fixedModel : DEFAULT_GEMINI.fixedModel,
      complexModel: typeof raw?.complexModel === 'string' ? raw.complexModel : '',
    };
    // Scrub any legacy apiKey/byokEnabled from localStorage immediately.
    if (raw && typeof raw === 'object' && ('apiKey' in raw || 'byokEnabled' in raw)) {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    }
    return prefs;
  } catch {
    return {
      mode: DEFAULT_GEMINI.mode,
      fixedModel: DEFAULT_GEMINI.fixedModel,
      complexModel: DEFAULT_GEMINI.complexModel,
    };
  }
}

function readByokFromSession(): { apiKey: string; byokEnabled: boolean } {
  if (typeof window === 'undefined') return { apiKey: '', byokEnabled: false };
  try {
    const rawText = window.sessionStorage.getItem(SESSION_BYOK_KEY);
    if (!rawText) return { ...memoryByok };
    const raw = JSON.parse(rawText);
    const apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey : '';
    const byokEnabled = Boolean(raw?.byokEnabled) && apiKey.trim().length > 0;
    memoryByok = { apiKey, byokEnabled };
    return { apiKey, byokEnabled };
  } catch {
    return { ...memoryByok };
  }
}

function writeByokToSession(apiKey: string, byokEnabled: boolean): void {
  const cleanKey = apiKey;
  const enabled = Boolean(byokEnabled);
  memoryByok = { apiKey: cleanKey, byokEnabled: enabled };
  if (typeof window === 'undefined') return;
  try {
    if (!cleanKey.trim() && !enabled) {
      window.sessionStorage.removeItem(SESSION_BYOK_KEY);
    } else {
      window.sessionStorage.setItem(
        SESSION_BYOK_KEY,
        JSON.stringify({ apiKey: cleanKey, byokEnabled: enabled }),
      );
    }
  } catch {
    // Fall back to in-memory only when sessionStorage is blocked.
  }
}

export function loadGeminiSettings(): GeminiSettings {
  if (typeof window === 'undefined') return DEFAULT_GEMINI;
  const prefs = readPrefsFromLocalStorage();
  const byok = readByokFromSession();
  return {
    ...DEFAULT_GEMINI,
    ...prefs,
    apiKey: byok.apiKey,
    byokEnabled: byok.byokEnabled,
  };
}

export function saveGeminiSettings(s: GeminiSettings): void {
  if (typeof window === 'undefined') return;
  const prefs = {
    mode: (s.mode === 'fixed' ? 'fixed' : 'auto') as GeminiMode,
    fixedModel: s.fixedModel || DEFAULT_GEMINI.fixedModel,
    complexModel: s.complexModel || '',
  };
  try {
    // Never persist apiKey or byokEnabled to localStorage.
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy errors.
  }
  writeByokToSession(s.apiKey || '', Boolean(s.byokEnabled));
}

export function clearByokKey(): void {
  memoryByok = { apiKey: '', byokEnabled: false };
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_BYOK_KEY);
  } catch {
    // Ignore storage errors.
  }
  // Ensure no legacy apiKey remains in localStorage.
  readPrefsFromLocalStorage();
}

export function hasActiveByokKey(): boolean {
  const s = readByokFromSession();
  return s.byokEnabled && s.apiKey.trim().length > 0;
}

export function geminiHeaders(): Record<string, string> {
  const s = loadGeminiSettings();
  const trimmedKey = s.apiKey.trim();
  if (!s.byokEnabled || !trimmedKey) return {};
  return {
    [BYOK_HEADER_NAME]: trimmedKey,
    'x-gemini-mode': s.mode,
    'x-gemini-model': s.fixedModel,
    'x-gemini-complex': s.complexModel.trim(),
  };
}

/** Returns true when a URL is a same-origin /api/talmud/, /api/chavruta/, or /api/torah/ endpoint eligible for BYOK headers. */
export function shouldAttachGeminiHeaders(url: string, currentOrigin?: string): boolean {
  if (!url) return false;
  let path = url;
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      const origin =
        currentOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
      if (origin && parsed.origin !== origin) return false;
      path = parsed.pathname;
    } catch {
      return false;
    }
  }
  return (
    path.includes('/api/talmud/') ||
    path.includes('/api/chavruta/') ||
    path.includes('/api/torah/')
  );
}

/** Adds the user's Gemini headers to every same-origin /api/talmud/*, /api/chavruta/*, and /api/torah/* request when BYOK is enabled. Idempotent. */
export function installGeminiFetchHeaders() {
  if (typeof window === 'undefined' || (window as any).__geminiFetchPatched) return;
  (window as any).__geminiFetchPatched = true;
  const orig = window.fetch.bind(window);
  const patchedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (shouldAttachGeminiHeaders(url)) {
      const extra = geminiHeaders();
      if (Object.keys(extra).length) {
        const headers = new Headers(
          init?.headers || (input instanceof Request ? input.headers : undefined),
        );
        for (const [k, v] of Object.entries(extra)) headers.set(k, v);
        return orig(input, { ...init, headers });
      }
    }
    return orig(input, init);
  };
  try {
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: patchedFetch,
    });
  } catch {
    // Some embedded preview environments expose a non-configurable getter-only window.fetch.
  }
}
