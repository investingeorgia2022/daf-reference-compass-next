export type RabbiState = 'listening' | 'thinking' | 'speaking' | 'agreeing' | 'challenging';

export type ChavrutaMode = 'live' | 'companion';

export type ChavrutaConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'go_away'
  | 'idle_timeout'
  | 'error';

export type ChavrutaKeyStorageMode = 'local' | 'session';

export type ChavrutaVoiceName = 'Orus' | 'Kore' | 'Aoede' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export const CHAVRUTA_VOICE_OPTIONS: ReadonlyArray<{
  id: ChavrutaVoiceName;
  label: string;
  tone: string;
}> = [
  { id: 'Orus', label: 'Orus', tone: 'Warm scholarly (default)' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & steady' },
  { id: 'Puck', label: 'Puck', tone: 'Lively & crisp' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Resonant & firm' },
  { id: 'Kore', label: 'Kore', tone: 'Clear & calm' },
  { id: 'Aoede', label: 'Aoede', tone: 'Gentle & expressive' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Light & bright' },
];

export const CHAVRUTA_DEFAULT_LIVE_MODEL = 'gemini-4-live';

export const CHAVRUTA_LIVE_MODEL_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
}> = [
  { id: 'gemini-4-live', label: 'gemini-4-live (default · deep thinking)' },
  { id: 'gemini-live-1', label: 'gemini-live-1 (fast)' },
];

export type ChavrutaStudyLevel = 'beginner' | 'intermediate' | 'advanced' | 'scholar';

export const CHAVRUTA_DEFAULT_STUDY_LEVEL: ChavrutaStudyLevel = 'intermediate';

export const CHAVRUTA_STUDY_LEVELS: readonly ChavrutaStudyLevel[] = [
  'beginner',
  'intermediate',
  'advanced',
  'scholar',
];

export const CHAVRUTA_STUDY_LEVEL_STORAGE_KEY = 'talmud-chavruta-level-v1';

export interface ChavrutaStudyLevelMeta {
  id: ChavrutaStudyLevel;
  short: string;
  label: string;
  description: string;
}

const STUDY_LEVEL_LOCALIZED: Record<
  string,
  Record<ChavrutaStudyLevel, { short: string; label: string; description: string }>
> = {
  ka: {
    beginner: {
      short: 'დამწყ.',
      label: 'დამწყები',
      description: 'ნაბიჯ-ნაბიჯ განმარტებები და ტერმინების თარგმანი — სრული წყაროების შემოწმებით.',
    },
    intermediate: {
      short: 'საშ.',
      label: 'საშუალო',
      description: 'ბეით მიდრაშის ტემპი: ზუსტი ფშატი, რაში/თოსაფოთი და რაია vs. სვარა.',
    },
    advanced: {
      short: 'წინწ.',
      label: 'წინწაწეული',
      description: 'იიუნის სიღრმე: მაჰლოკეთები, რიშონიმის პოზიციები და მკაცრი კუშიები.',
    },
    scholar: {
      short: 'მკვლ.',
      label: 'მკვლევარი',
      description: 'მაღალი სიმჭიდროვის ლამდანური ანალიზი, ხაკირები და პირველწყაროების სიტყვასიტყვით შეჯერება.',
    },
  },
  he: {
    beginner: {
      short: 'מתחיל',
      label: 'מתחיל',
      description: 'הסבר שלב-אחר-שלב ופירוש מונחים, תוך אימות מלא במקורות.',
    },
    intermediate: {
      short: 'ביניים',
      label: 'ביניים',
      description: 'קצב בית מדרש: פשט מדויק, רש״י/תוספות והבחנה בין ראיה לסברא.',
    },
    advanced: {
      short: 'מתקדם',
      label: 'מתקדם',
      description: 'עיון מעמיק: מחלוקות ראשונים, חילוקים וקושיות חדות.',
    },
    scholar: {
      short: 'חוקר',
      label: 'תלמיד חכם / חוקר',
      description: 'ניתוח למדני מרוכז, חקירות, דיוקי גרסה ושיטות ראשונים ופוסקים.',
    },
  },
  en: {
    beginner: {
      short: 'Beg',
      label: 'Beginner',
      description: 'Step-by-step explanations with every term glossed — full source verification kept.',
    },
    intermediate: {
      short: 'Int',
      label: 'Intermediate',
      description: 'Beit Midrash pace: exact pshat, Rashi/Tosafot, and raya vs. svara.',
    },
    advanced: {
      short: 'Adv',
      label: 'Advanced',
      description: 'Deep iyun: machloket, Rishonim tensions, chillukim, and sharp kushyot.',
    },
    scholar: {
      short: 'Sch',
      label: 'Scholar',
      description: 'High-density lamdanic analysis, chakirot, and verbatim wording nuances.',
    },
  },
  ru: {
    beginner: {
      short: 'Нач.',
      label: 'Начинающий',
      description: 'Пошаговые пояснения и перевод терминов с полной проверкой источников.',
    },
    intermediate: {
      short: 'Сред.',
      label: 'Средний',
      description: 'Темп Бейт-Мидраша: точный пшат, Раши/Тосафот и райя vs. свара.',
    },
    advanced: {
      short: 'Продв.',
      label: 'Продвинутый',
      description: 'Глубокий ийюн: махлокет, позиции Ришоним и острые кушьот.',
    },
    scholar: {
      short: 'Исслед.',
      label: 'Исследователь',
      description: 'Ламданический анализ, хакирот и тонкости дословных формулировок.',
    },
  },
  fr: {
    beginner: {
      short: 'Déb',
      label: 'Débutant',
      description: 'Explications pas à pas avec chaque terme glosé — sources vérifiées.',
    },
    intermediate: {
      short: 'Int',
      label: 'Intermédiaire',
      description: 'Rythme Beit Midrash : pshat exact, Rachi/Tosafot et raya vs svara.',
    },
    advanced: {
      short: 'Av',
      label: 'Avancé',
      description: 'Iyoun approfondi : machloket, Richonim et kouchiot rigoureuses.',
    },
    scholar: {
      short: 'Érud',
      label: 'Érudit',
      description: 'Analyse lamdanique dense, chakirot et nuances textuelles verbatim.',
    },
  },
  es: {
    beginner: {
      short: 'Bás',
      label: 'Principiante',
      description: 'Explicaciones paso a paso con cada término glosado — fuentes verificadas.',
    },
    intermediate: {
      short: 'Int',
      label: 'Intermedio',
      description: 'Ritmo de Beit Midrash: pshat exacto, Rashi/Tosafot y raya vs. svara.',
    },
    advanced: {
      short: 'Av',
      label: 'Avanzado',
      description: 'Iyun profundo: machloket, Rishonim y kushyot rigurosas.',
    },
    scholar: {
      short: 'Erud',
      label: 'Erudito',
      description: 'Análisis lamdánico denso, chakirot y matices textuales literales.',
    },
  },
  de: {
    beginner: {
      short: 'Anf',
      label: 'Anfänger',
      description: 'Schritt-für-Schritt-Erklärungen mit Glossar — volle Quellenprüfung.',
    },
    intermediate: {
      short: 'Mit',
      label: 'Mittelstufe',
      description: 'Beit-Midrasch-Tempo: exakter Pschat, Raschi/Tosafot und Raja vs. Swara.',
    },
    advanced: {
      short: 'Fort',
      label: 'Fortgeschritten',
      description: 'Tiefes Ijun: Machloket, Rischonim-Spannungen und scharfe Kuschjot.',
    },
    scholar: {
      short: 'Gel',
      label: 'Gelehrter',
      description: 'Lamdanische Dichte, Chakirot und wörtliche Lesart-Nuancen.',
    },
  },
};

export function normalizeChavrutaStudyLevel(raw?: unknown): ChavrutaStudyLevel {
  if (typeof raw !== 'string') return CHAVRUTA_DEFAULT_STUDY_LEVEL;
  const clean = raw.trim().toLowerCase();
  if ((CHAVRUTA_STUDY_LEVELS as readonly string[]).includes(clean)) {
    return clean as ChavrutaStudyLevel;
  }
  return CHAVRUTA_DEFAULT_STUDY_LEVEL;
}

export function isValidChavrutaStudyLevel(raw: unknown): raw is ChavrutaStudyLevel {
  return (
    typeof raw === 'string' &&
    (CHAVRUTA_STUDY_LEVELS as readonly string[]).includes(raw.trim().toLowerCase())
  );
}

export function loadChavrutaStudyLevel(): ChavrutaStudyLevel {
  if (typeof window === 'undefined') return CHAVRUTA_DEFAULT_STUDY_LEVEL;
  try {
    return normalizeChavrutaStudyLevel(
      window.localStorage.getItem(CHAVRUTA_STUDY_LEVEL_STORAGE_KEY)
    );
  } catch {
    return CHAVRUTA_DEFAULT_STUDY_LEVEL;
  }
}

export function saveChavrutaStudyLevel(level: ChavrutaStudyLevel): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CHAVRUTA_STUDY_LEVEL_STORAGE_KEY,
      normalizeChavrutaStudyLevel(level)
    );
  } catch {
    // Ignore storage quota/access errors
  }
}

export function getChavrutaStudyLevelMeta(
  level: ChavrutaStudyLevel,
  lang?: string
): ChavrutaStudyLevelMeta {
  const safeLevel = normalizeChavrutaStudyLevel(level);
  const langKey = (lang ?? 'en').trim().toLowerCase().split(/[-_]/)[0] ?? 'en';
  const table = STUDY_LEVEL_LOCALIZED[langKey] ?? STUDY_LEVEL_LOCALIZED['en']!;
  const entry = table[safeLevel];
  return {
    id: safeLevel,
    short: entry.short,
    label: entry.label,
    description: entry.description,
  };
}

export function getChavrutaLevelVerificationNote(lang?: string): string {
  const langKey = (lang ?? 'en').trim().toLowerCase().split(/[-_]/)[0] ?? 'en';
  switch (langKey) {
    case 'ka':
      return 'ყველა დონეზე მკაცრად მოქმედებს Sefaria-ს პირველწყაროებით გადამოწმება და ჰალუცინაციის აკრძალვა.';
    case 'he':
      return 'בכל הרמות חלים אימות מקורות חי ב-Sefaria ואיסור מוחלט על ניחושים או המצאות.';
    case 'ru':
      return 'На всех уровнях строго действуют проверка по Sefaria и запрет на догадки и вымысел.';
    case 'fr':
      return 'La vérification en direct sur Sefaria et l’interdiction d’inventer restent strictes à chaque niveau.';
    case 'es':
      return 'La verificación en vivo en Sefaria y la prohibición de adivinar se aplican estrictamente en todos los niveles.';
    case 'de':
      return 'Live-Quellenprüfung über Sefaria und das Verbot zu raten gelten auf allen Stufen strikt.';
    default:
      return 'Live Sefaria verification and strict zero-guesswork rules stay fully enforced at every level.';
  }
}


export interface ChavrutaMarginaliaItem {
  category:
    | 'Rashi'
    | 'Tosafot'
    | 'Masoret HaShas'
    | 'Ein Mishpat'
    | 'Torah Or'
    | 'Commentary';
  label?: string;
  textHe: string;
  translation?: string;
}

export interface ChavrutaPassageContext {
  realmId?: string;
  folioLabel: string;
  tractateId: string;
  dafId: string;
  tractateNameHe?: string;
  tractateNameKa?: string;
  dafMarkHe?: string;
  activeSection?: string;
  selectedHotspotWord?: string;
  selectedLineTextHe?: string;
  gemaraTextHe?: string;
  marginalia: ChavrutaMarginaliaItem[];
}

export interface ChavrutaTranscriptEntry {
  id: string;
  role: 'user' | 'rabbi' | 'system';
  text: string;
  kind: 'speech' | 'text' | 'context' | 'snapshot';
  timestamp: number;
  streaming?: boolean;
}

export interface ChavrutaSnapshotResult {
  ok: boolean;
  bytes?: number;
  error?: string;
}

export const RABBI_STATES: readonly RabbiState[] = [
  'listening',
  'thinking',
  'speaking',
  'agreeing',
  'challenging',
];

export const RABBI_STATE_META: Record<
  RabbiState,
  { label: string; labelHe: string; accentClass: string; ringColor: string }
> = {
  listening: {
    label: 'Listening',
    labelHe: 'מקשיב',
    accentClass: 'text-amber-300',
    ringColor: 'rgba(212, 164, 74, 0.55)',
  },
  thinking: {
    label: 'Thinking',
    labelHe: 'מעיין',
    accentClass: 'text-sky-300',
    ringColor: 'rgba(125, 211, 252, 0.52)',
  },
  speaking: {
    label: 'Speaking',
    labelHe: 'מדבר',
    accentClass: 'text-amber-200',
    ringColor: 'rgba(245, 198, 92, 0.72)',
  },
  agreeing: {
    label: 'Agreeing',
    labelHe: 'מסכים',
    accentClass: 'text-emerald-300',
    ringColor: 'rgba(110, 231, 183, 0.65)',
  },
  challenging: {
    label: 'Challenging',
    labelHe: 'מקשה',
    accentClass: 'text-orange-300',
    ringColor: 'rgba(251, 146, 60, 0.70)',
  },
};
