export type AssistantCharacterState =
  "idle" | "emerging" | "listening" | "thinking" | "speaking" | "returning";

export type VoiceLang = "ka-GE" | "he-IL" | "en-US";

export interface CharacterAssetMap {
  idle: string;
  emerging: string;
  listening: string;
  thinking: string;
  speaking: string;
  returning: string;
}

/**
 * Default animated character assets (configurable via props so any custom
 * transparent GIFs or WebPs can be swapped in without touching component logic).
 */
export const DEFAULT_CHARACTER_ASSETS: CharacterAssetMap = {
  idle: "/kacuna-v2-idle.png",
  emerging: "/kacuna-v2-open.webp",
  listening: "/kacuna-v2-listen.webp",
  thinking: "/kacuna-v2-listen.webp",
  speaking: "/kacuna-v2-speak.webp",
  returning: "/kacuna-v2-close.webp",
};

export interface VoiceLangOption {
  code: VoiceLang;
  shortLabel: string;
  label: string;
  placeholder: string;
  dir: "ltr" | "rtl";
}

export const VOICE_LANG_OPTIONS: readonly VoiceLangOption[] = [
  {
    code: "ka-GE",
    shortLabel: "ქართ.",
    label: "ქართული",
    placeholder: "დაუსვით კითხვა ჰალახასა ან თორაზე…",
    dir: "ltr",
  },
  {
    code: "he-IL",
    shortLabel: "עבר.",
    label: "עברית",
    placeholder: "שאל שאלה בהלכה או בתורה…",
    dir: "rtl",
  },
  {
    code: "en-US",
    shortLabel: "EN",
    label: "English",
    placeholder: "Ask a question about Halakha or Torah…",
    dir: "ltr",
  },
];

export type AiQueryTier = "simple" | "source_lookup" | "practical_psak" | "standard" | "deep";
export type AiModeSelection = "auto" | "simple" | "practical_psak" | "source_lookup" | "deep";

export interface AiModeOption {
  value: AiModeSelection;
  label: string;
}

export const AI_MODE_OPTIONS: readonly AiModeOption[] = [
  { value: "auto", label: "Auto" },
  { value: "simple", label: "Fast" },
  { value: "practical_psak", label: "Psak" },
  { value: "source_lookup", label: "Quote" },
  { value: "deep", label: "Deep" },
];

export interface SourceCitation {
  index: number;
  ref: string;
  title: string;
  excerpt: string;
  score?: number | undefined;
  url?: string | undefined;
}

export interface RouterAnswerMetadata {
  providerName: string;
  modelUsed: string;
  fallbackCount: number;
  latencyMs?: number | undefined;
  tier?: AiQueryTier | undefined;
  tierLabel?: string | undefined;
  needsRag?: boolean | undefined;
  sources?: SourceCitation[] | undefined;
  reranked?: boolean | undefined;
}

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
  meta?: RouterAnswerMetadata | undefined;
}

/**
 * Detects whether text should render right-to-left (Hebrew script dominates).
 */
export function detectRtlFromText(text: string): boolean {
  const heCount = (text.match(/[\u0590-\u05FF]/g) || []).length;
  if (heCount === 0) return false;
  const ltrCount = (text.match(/[\u10A0-\u10FFA-Za-z]/g) || []).length;
  return heCount >= ltrCount * 0.5;
}

export function voiceLangToShort(lang: VoiceLang): "ka" | "he" | "en" {
  if (lang === "he-IL") return "he";
  if (lang === "en-US") return "en";
  return "ka";
}
