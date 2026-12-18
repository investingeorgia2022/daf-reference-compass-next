export const LAST_DAF_STORAGE_KEY = "talmud_last_daf_state_v1";
export const SEFARIA_RETURN_TARGET_KEY = "talmud_sefaria_return_target_v1";

export interface LastDafTransformSnapshot {
  scale: number;
  panX: number;
  panY: number;
  tiltX: number;
  tiltY: number;
  is3DTiltActive: boolean;
  focusedAreaName: string | null;
}

export interface LastDafFocusSnapshot {
  stoppedRowId?: string | null | undefined;
  selectedRange?: { startIdx: number; endIdx: number } | null | undefined;
  focusedRashiSegment?: { segmentId: string; labelHe: string } | null | undefined;
  jumpSpotlightSegmentId?: string | null | undefined;
  activeDhLinkKey?: string | null | undefined;
  activeDhFromMain?: boolean | undefined;
  activeDhSpotIds?: string[] | null | undefined;
}

export interface LastDafStateRecord {
  tractateId: string;
  dafId: string;
  scrollY: number;
  folioScrollTop: number;
  folioRatio: number;
  isDafFullViewport?: boolean | undefined;
  dafLayoutMode?: string | undefined;
  transform?: LastDafTransformSnapshot | null | undefined;
  focus?: LastDafFocusSnapshot | null | undefined;
  timestamp: number;
}

export interface SefariaReturnTargetRecord {
  returnRealm: string;
  returnLabelKa: string;
  tractateId?: string | undefined;
  dafId?: string | undefined;
  timestamp: number;
}

function asObj(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : null;
}

function isValidTransform(raw: unknown): raw is LastDafTransformSnapshot {
  const r = asObj(raw);
  if (!r) return false;
  return (
    typeof r["scale"] === "number" &&
    Number.isFinite(r["scale"]) &&
    typeof r["panX"] === "number" &&
    Number.isFinite(r["panX"]) &&
    typeof r["panY"] === "number" &&
    Number.isFinite(r["panY"])
  );
}

function normalizeFocus(raw: unknown): LastDafFocusSnapshot | null {
  const r = asObj(raw);
  if (!r) return null;
  const sr = asObj(r["selectedRange"]);
  const validRange =
    sr &&
    typeof sr["startIdx"] === "number" &&
    typeof sr["endIdx"] === "number" &&
    Number.isFinite(sr["startIdx"]) &&
    Number.isFinite(sr["endIdx"]) &&
    sr["startIdx"] >= 0 &&
    sr["endIdx"] >= 0
      ? { startIdx: sr["startIdx"], endIdx: sr["endIdx"] }
      : null;

  const fr = asObj(r["focusedRashiSegment"]);
  const validFocusedRashi =
    fr && typeof fr["segmentId"] === "string" && fr["segmentId"]
      ? {
          segmentId: fr["segmentId"],
          labelHe: typeof fr["labelHe"] === "string" ? fr["labelHe"] : "",
        }
      : null;

  const rawSpotIds = r["activeDhSpotIds"];
  const spotIds = Array.isArray(rawSpotIds)
    ? rawSpotIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : null;

  const stoppedRowId =
    typeof r["stoppedRowId"] === "string" && r["stoppedRowId"] ? r["stoppedRowId"] : null;
  const jumpSpotlightSegmentId =
    typeof r["jumpSpotlightSegmentId"] === "string" && r["jumpSpotlightSegmentId"]
      ? r["jumpSpotlightSegmentId"]
      : null;
  const activeDhLinkKey =
    typeof r["activeDhLinkKey"] === "string" && r["activeDhLinkKey"] ? r["activeDhLinkKey"] : null;

  return {
    stoppedRowId,
    selectedRange: validRange,
    focusedRashiSegment: validFocusedRashi,
    jumpSpotlightSegmentId,
    activeDhLinkKey,
    activeDhFromMain:
      typeof r["activeDhFromMain"] === "boolean" ? r["activeDhFromMain"] : undefined,
    activeDhSpotIds: spotIds && spotIds.length > 0 ? spotIds : null,
  };
}

export function loadLastDafState(): LastDafStateRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_DAF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = asObj(JSON.parse(raw));
    if (
      !parsed ||
      typeof parsed["tractateId"] !== "string" ||
      !parsed["tractateId"] ||
      typeof parsed["dafId"] !== "string" ||
      !/^\d+[ab]$/.test(parsed["dafId"])
    ) {
      return null;
    }

    const rawTransform = asObj(parsed["transform"]);
    const normalizedTransform = isValidTransform(rawTransform)
      ? {
          scale: Math.max(0.7, Math.min(10, rawTransform.scale)),
          panX: rawTransform.panX,
          panY: rawTransform.panY,
          tiltX: Number(rawTransform["tiltX"]) || 0,
          tiltY: Number(rawTransform["tiltY"]) || 0,
          is3DTiltActive: Boolean(rawTransform["is3DTiltActive"]),
          focusedAreaName:
            typeof rawTransform["focusedAreaName"] === "string"
              ? rawTransform["focusedAreaName"]
              : null,
        }
      : null;

    return {
      tractateId: parsed["tractateId"],
      dafId: parsed["dafId"],
      scrollY: Math.max(0, Number(parsed["scrollY"]) || 0),
      folioScrollTop: Math.max(0, Number(parsed["folioScrollTop"]) || 0),
      folioRatio: Math.max(0, Math.min(1, Number(parsed["folioRatio"]) || 0)),
      isDafFullViewport:
        typeof parsed["isDafFullViewport"] === "boolean" ? parsed["isDafFullViewport"] : undefined,
      dafLayoutMode:
        typeof parsed["dafLayoutMode"] === "string" ? parsed["dafLayoutMode"] : undefined,
      transform: normalizedTransform,
      focus: normalizeFocus(parsed["focus"]),
      timestamp: Number(parsed["timestamp"]) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function loadLastDafStateIfMatches(
  tractateId: string,
  dafId: string,
): LastDafStateRecord | null {
  const cur = loadLastDafState();
  if (!cur) return null;
  if (cur.tractateId !== tractateId || cur.dafId !== dafId) return null;
  return cur;
}

export function splitPageKey(pageKey: string): { tractateId: string; dafId: string } | null {
  const idx = String(pageKey || "").lastIndexOf("-");
  if (idx <= 0) return null;
  const tractateId = pageKey.slice(0, idx);
  const dafId = pageKey.slice(idx + 1);
  if (!tractateId || !/^\d+[ab]$/.test(dafId)) return null;
  return { tractateId, dafId };
}

export function loadLastDafTransformForPageKey(pageKey: string): LastDafTransformSnapshot | null {
  const parts = splitPageKey(pageKey);
  if (!parts) return null;
  return loadLastDafStateIfMatches(parts.tractateId, parts.dafId)?.transform ?? null;
}

function persistLastDafRecord(rec: LastDafStateRecord): LastDafStateRecord {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LAST_DAF_STORAGE_KEY, JSON.stringify(rec));
    } catch {
      // ignore quota/private-mode errors
    }
  }
  return rec;
}

/**
 * Sets the active last-opened daf. If moving to a different daf, clears the
 * previous daf's scroll, zoom/pan, and focus so only the single last opened daf is stored.
 */
export function switchLastDafTo(
  tractateId: string,
  dafId: string,
  extra?: Partial<Pick<LastDafStateRecord, "isDafFullViewport" | "dafLayoutMode">>,
): LastDafStateRecord {
  const existing = loadLastDafStateIfMatches(tractateId, dafId);
  if (existing) {
    return persistLastDafRecord({
      ...existing,
      ...(extra || {}),
      timestamp: Date.now(),
    });
  }
  return persistLastDafRecord({
    tractateId,
    dafId,
    scrollY: 0,
    folioScrollTop: 0,
    folioRatio: 0,
    isDafFullViewport: extra?.isDafFullViewport,
    dafLayoutMode: extra?.dafLayoutMode,
    transform: null,
    focus: null,
    timestamp: Date.now(),
  });
}

export function clearLastDafState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LAST_DAF_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function patchLastDafState(
  tractateId: string,
  dafId: string,
  patch: Partial<Omit<LastDafStateRecord, "tractateId" | "dafId" | "focus">> & {
    focus?: Partial<LastDafFocusSnapshot> | null | undefined;
  },
): LastDafStateRecord {
  const existing = loadLastDafState();
  // Never let a stale component patch overwrite another newly opened daf unless none is saved yet.
  if (existing && (existing.tractateId !== tractateId || existing.dafId !== dafId)) {
    return existing;
  }
  const cur: LastDafStateRecord = existing ?? {
    tractateId,
    dafId,
    scrollY: 0,
    folioScrollTop: 0,
    folioRatio: 0,
    transform: null,
    focus: null,
    timestamp: Date.now(),
  };

  let nextFocus = cur.focus ?? null;
  if (patch.focus === null) {
    nextFocus = null;
  } else if (patch.focus && typeof patch.focus === "object") {
    nextFocus = {
      ...(cur.focus || {}),
      ...patch.focus,
    };
  }

  return persistLastDafRecord({
    ...cur,
    ...patch,
    tractateId,
    dafId,
    focus: nextFocus,
    timestamp: Date.now(),
  });
}

export function patchLastDafTransformForPageKey(
  pageKey: string,
  transform: LastDafTransformSnapshot | null,
): LastDafStateRecord | null {
  const parts = splitPageKey(pageKey);
  if (!parts) return null;
  return patchLastDafState(parts.tractateId, parts.dafId, { transform });
}

export function loadSefariaReturnTarget(): SefariaReturnTargetRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SEFARIA_RETURN_TARGET_KEY);
    if (!raw) return null;
    const parsed = asObj(JSON.parse(raw));
    if (!parsed || typeof parsed["returnRealm"] !== "string" || !parsed["returnRealm"]) {
      return null;
    }
    return {
      returnRealm: parsed["returnRealm"],
      returnLabelKa:
        typeof parsed["returnLabelKa"] === "string" && parsed["returnLabelKa"]
          ? parsed["returnLabelKa"]
          : "მთავარი ინტერფეისი",
      tractateId: typeof parsed["tractateId"] === "string" ? parsed["tractateId"] : undefined,
      dafId: typeof parsed["dafId"] === "string" ? parsed["dafId"] : undefined,
      timestamp: Number(parsed["timestamp"]) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveSefariaReturnTarget(
  target: Omit<SefariaReturnTargetRecord, "timestamp">,
): SefariaReturnTargetRecord {
  const rec: SefariaReturnTargetRecord = {
    ...target,
    timestamp: Date.now(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SEFARIA_RETURN_TARGET_KEY, JSON.stringify(rec));
    } catch {
      // ignore
    }
  }
  return rec;
}
