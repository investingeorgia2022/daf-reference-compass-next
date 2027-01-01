export const SEFARIA_ACTIVE_REF_SYNC_EVENT = "talmud-sacred-active-ref-sync";
export const SEFARIA_SPLIT_WIDTH_STORAGE_KEY = "sefaria_companion_right_width_pct_v1";

export const DEFAULT_SEFARIA_SPLIT_WIDTH_PCT = 44;
export const MIN_SEFARIA_SPLIT_WIDTH_PCT = 30;
export const MAX_SEFARIA_SPLIT_WIDTH_PCT = 65;

export interface ActiveSacredRefSnapshot {
  realmId: string;
  ref: string;
  titleKa?: string | undefined;
  titleHe?: string | undefined;
  sourceKindLabelKa?: string | undefined;
}

export function clampSefariaSplitWidthPct(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_SEFARIA_SPLIT_WIDTH_PCT;
  return (
    Math.round(
      Math.max(MIN_SEFARIA_SPLIT_WIDTH_PCT, Math.min(MAX_SEFARIA_SPLIT_WIDTH_PCT, val)) * 10,
    ) / 10
  );
}

export function sanitizeSefariaSplitWidthPct(raw: unknown): number {
  if (typeof raw === "number") return clampSefariaSplitWidthPct(raw);
  if (typeof raw === "string") {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) return clampSefariaSplitWidthPct(parsed);
  }
  return DEFAULT_SEFARIA_SPLIT_WIDTH_PCT;
}

export function dispatchActiveSacredRef(snapshot: ActiveSacredRefSnapshot): void {
  if (typeof window === "undefined") return;
  const cleanRef = (snapshot.ref || "").trim();
  if (!cleanRef) return;
  window.dispatchEvent(
    new CustomEvent<ActiveSacredRefSnapshot>(SEFARIA_ACTIVE_REF_SYNC_EVENT, {
      detail: {
        ...snapshot,
        ref: cleanRef,
      },
    }),
  );
}

export interface ResolveActiveSefariaInput {
  activeRealm: string;
  talmudRef?: string | undefined;
  talmudTitleKa?: string | undefined;
  talmudTitleHe?: string | undefined;
  torah?:
    | {
        bookId?: string | undefined;
        chapter?: number | undefined;
        pasuk?: number | undefined;
        bookNameKa?: string | undefined;
        bookNameHe?: string | undefined;
        sefariaRef?: string | undefined;
      }
    | null
    | undefined;
  tur?:
    | {
        bookRef?: string | undefined;
        siman?: number | undefined;
        titleKa?: string | undefined;
      }
    | null
    | undefined;
  syncedRealmRefs?: Record<string, ActiveSacredRefSnapshot> | undefined;
}

export interface ResolvedSefariaCompanionTarget {
  ref: string;
  titleKa?: string | undefined;
  titleHe?: string | undefined;
  sourceKindLabelKa: string;
}

/**
 * Resolves the exact Sefaria reference currently displayed on screen across any study realm
 * so opening Sefaria from the bottom dock always syncs side-by-side to the active text.
 */
export function resolveActiveSefariaTarget(
  input: ResolveActiveSefariaInput,
): ResolvedSefariaCompanionTarget {
  const { activeRealm, talmudRef, talmudTitleKa, talmudTitleHe, torah, tur, syncedRealmRefs } =
    input;

  if (activeRealm === "talmud") {
    return {
      ref: (talmudRef || "").trim() || "Berakhot 2a",
      titleKa: talmudTitleKa,
      titleHe: talmudTitleHe,
      sourceKindLabelKa: "სეფარია დაფის გვერდით",
    };
  }

  if (activeRealm === "torah") {
    const syncedTorah = syncedRealmRefs?.["torah"];
    if (syncedTorah?.ref) {
      return {
        ref: syncedTorah.ref,
        titleKa: syncedTorah.titleKa,
        titleHe: syncedTorah.titleHe,
        sourceKindLabelKa: syncedTorah.sourceKindLabelKa || "სეფარია · თორა",
      };
    }
    const bookRef = (torah?.sefariaRef || torah?.bookId || "Genesis").trim();
    const ch = Math.max(1, Number(torah?.chapter) || 1);
    const pasuk = Math.max(1, Number(torah?.pasuk) || 1);
    const titleKa = torah?.bookNameKa ? `${torah.bookNameKa} ${ch}:${pasuk}` : undefined;
    return {
      ref: `${bookRef} ${ch}:${pasuk}`,
      titleKa,
      titleHe: torah?.bookNameHe,
      sourceKindLabelKa: "სეფარია · თორა",
    };
  }

  const synced = syncedRealmRefs?.[activeRealm];
  if (synced?.ref) {
    return {
      ref: synced.ref,
      titleKa: synced.titleKa,
      titleHe: synced.titleHe,
      sourceKindLabelKa: synced.sourceKindLabelKa || "სეფარია · გვერდიგვერდ",
    };
  }

  if (activeRealm === "tur") {
    const book = (tur?.bookRef || "Tur, Orach Chaim").trim();
    const siman = Math.max(1, Number(tur?.siman) || 1);
    return {
      ref: `${book} ${siman}`,
      titleKa: tur?.titleKa,
      sourceKindLabelKa: "სეფარია · ტური",
    };
  }

  // Fallback canonical starting refs per realm when no specific chapter/siman sync has fired yet
  const realmFallbacks: Record<string, ResolvedSefariaCompanionTarget> = {
    "shulchan-aruch": {
      ref: "Shulchan Aruch, Orach Chayim 1",
      titleKa: "შულხან არუხი · ორახ ხაიმი 1",
      sourceKindLabelKa: "სეფარია · შულხან არუხი",
    },
    "mishnah-berurah": {
      ref: "Mishnah Berurah 1",
      titleKa: "მიშნა ბრურა 1",
      sourceKindLabelKa: "სეფარია · მიშნა ბრურა",
    },
    rambam: {
      ref: "Mishneh Torah, Foundations of the Torah 1",
      titleKa: "რამბამი · მიშნე თორა",
      sourceKindLabelKa: "სეფარია · რამბამი",
    },
    mishnayot: {
      ref: "Mishnah Berakhot 1",
      titleKa: "მიშნა · ბერახოთი 1",
      sourceKindLabelKa: "სეფარია · მიშნაიოთ",
    },
    neviim: {
      ref: "Joshua 1",
      titleKa: "ნევიიმ · იეჰოშუა 1",
      sourceKindLabelKa: "სეფარია · ნევიიმ",
    },
    ketuvim: {
      ref: "Psalms 1",
      titleKa: "ქეთუვიმ · ფსალმუნები 1",
      sourceKindLabelKa: "სეფარია · ქეთუვიმ",
    },
    siddur: {
      ref: "Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers",
      titleKa: "სიდური · ლოცვები",
      sourceKindLabelKa: "სეფარია · სიდური",
    },
    blessings: {
      ref: "Berakhot 2a",
      titleKa: "ყოველდღიური კურთხევები",
      sourceKindLabelKa: "სეფარია · კურთხევები",
    },
    "daily-halakhot": {
      ref: "Shulchan Aruch, Orach Chayim 1",
      titleKa: "ყოველდღიური ჰალახა",
      sourceKindLabelKa: "სეფარია · ჰალახა",
    },
    "sephardic-halakha": {
      ref: "Shulchan Aruch, Orach Chayim 1",
      titleKa: "სეფარდული ჰალახა",
      sourceKindLabelKa: "სეფარია · ჰალახა",
    },
    "yalkut-yosef": {
      ref: "Shulchan Aruch, Orach Chayim 1",
      titleKa: "იალკუტ იოსები",
      sourceKindLabelKa: "სეფარია · იალკუტ იოსები",
    },
  };

  if (realmFallbacks[activeRealm]) return realmFallbacks[activeRealm]!;

  return {
    ref: (talmudRef || "").trim() || "Berakhot 2a",
    titleKa: talmudTitleKa,
    titleHe: talmudTitleHe,
    sourceKindLabelKa: "სეფარია · გვერდიგვერდ",
  };
}
