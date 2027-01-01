export type ChumashZoneKey = "mikra" | "onkelos" | "rashi" | "bottom";

export type TorahFontId =
  "frank-ruhl" | "david-libre" | "noto-rashi" | "noto-serif-hebrew" | "heebo";

export interface TorahFontOption {
  id: TorahFontId;
  labelKa: string;
  labelHe: string;
  family: string;
}

export const TORAH_FONT_OPTIONS: TorahFontOption[] = [
  {
    id: "frank-ruhl",
    labelKa: "კლასიკური ხუმაში",
    labelHe: "Frank Ruhl",
    family: "'Frank Ruhl Libre', 'SBL Hebrew', 'Ezra SIL', 'David', 'Times New Roman', serif",
  },
  {
    id: "david-libre",
    labelKa: "წიგნის სერიფი",
    labelHe: "David Libre",
    family: "'David Libre', 'Frank Ruhl Libre', 'David', 'Times New Roman', serif",
  },
  {
    id: "noto-rashi",
    labelKa: "რაშის შრიფტი",
    labelHe: 'כתב רש"י',
    family: "'Noto Rashi Hebrew', 'Frank Ruhl Libre', serif",
  },
  {
    id: "noto-serif-hebrew",
    labelKa: "მკაფიო სერიფი",
    labelHe: "Noto Serif",
    family: "'Noto Serif Hebrew', 'Frank Ruhl Libre', serif",
  },
  {
    id: "heebo",
    labelKa: "თანამედროვე სუფთა",
    labelHe: "Heebo",
    family: "'Heebo', 'Noto Sans Georgian', sans-serif",
  },
];

export const DEFAULT_TORAH_FONT: TorahFontId = "frank-ruhl";

export function isValidTorahFontId(val: unknown): val is TorahFontId {
  return typeof val === "string" && TORAH_FONT_OPTIONS.some((f) => f.id === val);
}

export function getTorahFontFamily(fontId: TorahFontId | undefined): string {
  const found = TORAH_FONT_OPTIONS.find((f) => f.id === fontId);
  return found ? found.family : TORAH_FONT_OPTIONS[0]!.family;
}

export interface ChumashZoneSizes {
  /** Left Targum Onkelos column share inside upper row (percentage 18..55). */
  onkelosWidthPct: number;
  /** Upper tier (Onkelos + Mikra) share of total folio height (percentage 20..70). */
  upperHeightPct: number;
  /** Middle Rashi tier share of total folio height (percentage 15..60). */
  rashiHeightPct: number;
}

export const DEFAULT_CHUMASH_ZONE_SIZES: ChumashZoneSizes = {
  onkelosWidthPct: 29,
  upperHeightPct: 44,
  rashiHeightPct: 31,
};

export function clampOnkelosWidthPct(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_CHUMASH_ZONE_SIZES.onkelosWidthPct;
  return Math.round(Math.max(18, Math.min(55, val)) * 10) / 10;
}

export function clampUpperHeightPct(val: number, currentRashiPct: number): number {
  if (!Number.isFinite(val)) return DEFAULT_CHUMASH_ZONE_SIZES.upperHeightPct;
  const maxUpper = Math.max(24, 85 - currentRashiPct);
  return Math.round(Math.max(18, Math.min(Math.min(72, maxUpper), val)) * 10) / 10;
}

export function clampRashiHeightPct(val: number, currentUpperPct: number): number {
  if (!Number.isFinite(val)) return DEFAULT_CHUMASH_ZONE_SIZES.rashiHeightPct;
  const maxRashi = Math.max(18, 86 - currentUpperPct);
  return Math.round(Math.max(14, Math.min(Math.min(62, maxRashi), val)) * 10) / 10;
}

export function sanitizeChumashZoneSizes(raw: unknown): ChumashZoneSizes {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_CHUMASH_ZONE_SIZES };
  const obj = raw as Record<string, unknown>;
  const onkelosWidthPct =
    typeof obj["onkelosWidthPct"] === "number"
      ? clampOnkelosWidthPct(obj["onkelosWidthPct"])
      : DEFAULT_CHUMASH_ZONE_SIZES.onkelosWidthPct;
  const upperRaw =
    typeof obj["upperHeightPct"] === "number"
      ? obj["upperHeightPct"]
      : DEFAULT_CHUMASH_ZONE_SIZES.upperHeightPct;
  const rashiRaw =
    typeof obj["rashiHeightPct"] === "number"
      ? obj["rashiHeightPct"]
      : DEFAULT_CHUMASH_ZONE_SIZES.rashiHeightPct;
  const upperHeightPct = clampUpperHeightPct(upperRaw, Math.max(14, Math.min(50, rashiRaw)));
  const rashiHeightPct = clampRashiHeightPct(rashiRaw, upperHeightPct);
  return { onkelosWidthPct, upperHeightPct, rashiHeightPct };
}

export function isDefaultChumashZoneSizes(sizes: ChumashZoneSizes): boolean {
  return (
    Math.abs(sizes.onkelosWidthPct - DEFAULT_CHUMASH_ZONE_SIZES.onkelosWidthPct) < 0.2 &&
    Math.abs(sizes.upperHeightPct - DEFAULT_CHUMASH_ZONE_SIZES.upperHeightPct) < 0.2 &&
    Math.abs(sizes.rashiHeightPct - DEFAULT_CHUMASH_ZONE_SIZES.rashiHeightPct) < 0.2
  );
}

/**
 * Safeguard so the user can never collapse every single visible Chumash section at once.
 */
export function canCollapseChumashZone(
  targetZone: ChumashZoneKey,
  collapsedZones: Partial<Record<ChumashZoneKey, boolean>>,
  showOnkelos: boolean,
): boolean {
  if (collapsedZones[targetZone]) return true; // already collapsed -> toggling expands it
  const visibleZones: ChumashZoneKey[] = showOnkelos
    ? ["onkelos", "mikra", "rashi", "bottom"]
    : ["mikra", "rashi", "bottom"];
  const expandedCount = visibleZones.filter((z) => !collapsedZones[z]).length;
  return expandedCount > 1;
}

export interface AliyahLabelMeta {
  number: number;
  labelKa: string;
  labelHe: string;
  shortHe: string;
}

export const ALIYAH_LABELS: AliyahLabelMeta[] = [
  { number: 1, labelKa: "პირველი", labelHe: "ראשון", shortHe: "ראשון" },
  { number: 2, labelKa: "მეორე", labelHe: "שני", shortHe: "שני" },
  { number: 3, labelKa: "მესამე", labelHe: "שלישי", shortHe: "שלישי" },
  { number: 4, labelKa: "მეოთხე", labelHe: "רביעי", shortHe: "רביעי" },
  { number: 5, labelKa: "მეხუთე", labelHe: "חמישי", shortHe: "חמישי" },
  { number: 6, labelKa: "მეექვსე", labelHe: "שישי", shortHe: "שישי" },
  { number: 7, labelKa: "მეშვიდე", labelHe: "שביעי", shortHe: "שביעי" },
  { number: 8, labelKa: "მაფტირი", labelHe: "מפטיר", shortHe: "מפטיר" },
];

export function getAliyahLabel(num: number): AliyahLabelMeta {
  return ALIYAH_LABELS.find((a) => a.number === num) ?? ALIYAH_LABELS[0]!;
}

export interface ParashaAliyahEntryClient {
  number: number;
  ref: string;
  bookId: string;
  startChapter: number;
  startVerse: number;
  endChapter: number;
  endVerse: number;
}

export interface ParashaAliyotRecordClient {
  titleEn: string;
  titleHe: string;
  wholeRef: string;
  aliyot: ParashaAliyahEntryClient[];
}

function posKey(chapter: number, verse: number): number {
  return chapter * 1000 + verse;
}

/**
 * Returns the canonical Aliyah (1..7) containing the given chapter:verse inside a parasha record.
 * Prefers regular aliyot 1..7 over overlapping Maftir (8) when reading sequentially,
 * while still exposing Maftir explicitly in the aliyah list.
 */
export function findActiveAliyahForPosition(
  parashaRecord: ParashaAliyotRecordClient | null | undefined,
  chapter: number,
  verse: number,
): ParashaAliyahEntryClient | null {
  if (!parashaRecord || !Array.isArray(parashaRecord.aliyot) || parashaRecord.aliyot.length === 0) {
    return null;
  }
  const pos = posKey(chapter, verse);
  const regular = parashaRecord.aliyot.filter((a) => a.number >= 1 && a.number <= 7);
  for (const a of regular) {
    if (pos >= posKey(a.startChapter, a.startVerse) && pos <= posKey(a.endChapter, a.endVerse)) {
      return a;
    }
  }
  const maftir = parashaRecord.aliyot.find((a) => a.number === 8);
  if (
    maftir &&
    pos >= posKey(maftir.startChapter, maftir.startVerse) &&
    pos <= posKey(maftir.endChapter, maftir.endVerse)
  ) {
    return maftir;
  }
  return null;
}

/**
 * Maps opening verse numbers inside the given chapter to their Aliyah metadata
 * so inline classical bronze markers appear precisely where each Aliyah begins.
 */
export function getAliyahStartsInChapter(
  parashaRecords: ParashaAliyotRecordClient[] | null | undefined,
  chapter: number,
): Map<number, AliyahLabelMeta[]> {
  const result = new Map<number, AliyahLabelMeta[]>();
  if (!Array.isArray(parashaRecords)) return result;
  for (const rec of parashaRecords) {
    for (const a of rec.aliyot) {
      if (a.startChapter !== chapter) continue;
      const meta = getAliyahLabel(a.number);
      const list = result.get(a.startVerse) ?? [];
      if (!list.some((item) => item.number === meta.number)) {
        list.push(meta);
        result.set(a.startVerse, list);
      }
    }
  }
  return result;
}

export type SteppedPasukResult =
  | { kind: "verse"; verse: number }
  | { kind: "prev-chapter" }
  | { kind: "next-chapter" }
  | { kind: "none" };

/**
 * Computes the next or previous pasuk when stepping via PageDown / PageUp.
 * Crosses chapter boundaries cleanly when already at the first or last verse.
 */
export function getSteppedPasuk(
  verseNumbers: number[],
  currentVerse: number,
  direction: "prev" | "next",
): SteppedPasukResult {
  if (!Array.isArray(verseNumbers) || verseNumbers.length === 0) {
    return { kind: "none" };
  }
  const uniqueSorted = Array.from(
    new Set(verseNumbers.filter((n) => Number.isFinite(n) && n >= 1)),
  ).sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return { kind: "none" };

  const idx = uniqueSorted.indexOf(currentVerse);
  if (idx === -1) {
    if (direction === "next") {
      const next = uniqueSorted.find((v) => v > currentVerse);
      return next !== undefined ? { kind: "verse", verse: next } : { kind: "next-chapter" };
    }
    for (let i = uniqueSorted.length - 1; i >= 0; i -= 1) {
      if (uniqueSorted[i]! < currentVerse) {
        return { kind: "verse", verse: uniqueSorted[i]! };
      }
    }
    return { kind: "prev-chapter" };
  }

  if (direction === "next") {
    return idx < uniqueSorted.length - 1
      ? { kind: "verse", verse: uniqueSorted[idx + 1]! }
      : { kind: "next-chapter" };
  }

  return idx > 0 ? { kind: "verse", verse: uniqueSorted[idx - 1]! } : { kind: "prev-chapter" };
}
