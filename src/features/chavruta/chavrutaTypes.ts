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

export const CHAVRUTA_DEFAULT_LIVE_MODEL = 'gemini-live-1';

export const CHAVRUTA_LIVE_MODEL_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
}> = [
  { id: 'gemini-live-1', label: 'gemini-live-1 (default)' },
  { id: 'gemini-4-live', label: 'gemini-4-live' },
];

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
