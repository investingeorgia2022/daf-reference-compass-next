import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Columns3,
  Crosshair,
  Languages,
  Loader2,
  Maximize2,
  Minus,
  Pause,
  RefreshCw,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ChavrutaFootnote, TalmudSentence } from "../types/talmud";
import {
  findMatchingChavrutaPassageId,
  parseChavrutaParagraphRichTokens,
  prepareChavrutaQuoteSources,
  type ChavrutaPreparedQuoteSources,
} from "../data/chavrutaCommentary";
import * as georgianTranslator from "../utils/georgianTranslator";
import {
  sefariaTtsEngine,
  type SefariaTtsPassage,
  type SefariaTtsSnapshot,
} from "../utils/sefariaTtsEngine";
import {
  loadSefariaAudioSettings,
  type SefariaAudioSourceChoice,
} from "../utils/sefariaAudioStorage";
import { SefariaAudioHighlightText } from "./SefariaAudioHighlightText";

const CHAVRUTA_KA_CACHE_KEY = "talmud_chavruta_ka_cache_v2";
const CHAVRUTA_TEXT_SCALE_KEY = "talmud_chavruta_text_scale_v1";
const MAX_KA_CACHE_ENTRIES = 160;

const clampChavrutaScale = (v: number): number =>
  Number(Math.max(0.75, Math.min(2.2, Number.isFinite(v) ? v : 1)).toFixed(2));

function readPersistedChavrutaScale(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_TEXT_SCALE_KEY);
    if (!raw) return 1;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? clampChavrutaScale(parsed) : 1;
  } catch {
    return 1;
  }
}

const safeSanitizeKa = (text: string): string => {
  try {
    if (!Object.keys(georgianTranslator).includes("sanitizeGeorgianText")) {
      return text;
    }
    const fn = (georgianTranslator as { sanitizeGeorgianText?: (s: string) => string })
      .sanitizeGeorgianText;
    return typeof fn === "function" ? fn(text) : text;
  } catch {
    return text;
  }
};

function readKaCache(cacheKey: string): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_KA_CACHE_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Record<string, string>;
    const hit = parsed && typeof parsed === "object" ? parsed[cacheKey] : "";
    return typeof hit === "string" ? hit : "";
  } catch {
    return "";
  }
}

function writeKaCache(cacheKey: string, translationKa: string): void {
  if (typeof window === "undefined" || !translationKa) return;
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_KA_CACHE_KEY);
    const parsed: Record<string, string> =
      raw && typeof JSON.parse(raw) === "object" ? (JSON.parse(raw) as Record<string, string>) : {};
    delete parsed[cacheKey];
    const trimmed = Object.entries(parsed).slice(-(MAX_KA_CACHE_ENTRIES - 1));
    const next = Object.fromEntries(trimmed);
    next[cacheKey] = translationKa;
    window.localStorage.setItem(CHAVRUTA_KA_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

async function translateChavrutaHebrewToKa(
  hebrewText: string,
  meta: { tractateId: string; dafId: string; dafMarkHe?: string | undefined }
): Promise<string> {
  const cleanHe = String(hebrewText || "")
    .replace(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleanHe || !/[\u0590-\u05FF]/.test(cleanHe)) return "";

  const translatorMod = georgianTranslator as {
    translateWithTorahTalmudSpecServer?: (
      text: string,
      opts: {
        tractate?: string;
        daf?: string;
        headingHe?: string;
        sectionType?: string;
        targetLang?: string;
        hebrewOriginal?: string;
      }
    ) => Promise<string>;
    translateToGeorgianLive?: (
      text: string,
      sl?: "iw" | "en" | "auto",
      context?: {
        tractate?: string;
        daf?: string;
        section?: string;
        hebrewOriginal?: string;
      }
    ) => Promise<string>;
  };

  if (typeof translatorMod.translateWithTorahTalmudSpecServer === "function") {
    try {
      const serverRes = await translatorMod.translateWithTorahTalmudSpecServer(
        cleanHe.slice(0, 5600),
        {
          tractate: meta.tractateId,
          daf: meta.dafId,
          sectionType: "meforshim",
          targetLang: "ka",
          hebrewOriginal: cleanHe.slice(0, 5600),
        }
      );
      const cleanServer = safeSanitizeKa(serverRes || "").trim();
      if (cleanServer && /[\u10A0-\u10FF]/.test(cleanServer)) {
        return cleanServer;
      }
    } catch {
      // Fallback to live Google/mirror translator below
    }
  }

  if (typeof translatorMod.translateToGeorgianLive === "function") {
    try {
      const liveRes = await translatorMod.translateToGeorgianLive(
        cleanHe.slice(0, 3200),
        "iw",
        {
          tractate: meta.tractateId,
          daf: meta.dafId,
          section: "meforshim",
          hebrewOriginal: cleanHe.slice(0, 3200),
        }
      );
      const cleanLive = safeSanitizeKa(liveRes || "").trim();
      if (cleanLive && /[\u10A0-\u10FF]/.test(cleanLive)) {
        return cleanLive;
      }
    } catch {
      return "";
    }
  }

  return "";
}

export interface PerushChavrutaPanelProps {
  tractateId: string;
  dafId: string;
  tractateNameHe: string;
  tractateNameKa: string;
  dafMarkHe?: string | undefined;
  gemaraSentences?: TalmudSentence[] | undefined;
  chavrutaItems: TalmudSentence[];
  hasAuthenticDataset?: boolean | undefined;
  isLoading?: boolean | undefined;
  sourceLabelHe?: string | undefined;
  headerNoteHe?: string | undefined;
  variant?: "cards" | "side-by-side" | undefined;
  isDark: boolean;
  fontScaleRatio?: number | undefined;
  compact?: boolean | undefined;
  activePassageId?: string | null | undefined;
  anchorSyncSeq?: number | undefined;
  activeDafAnchorQueryHe?: string | undefined;
  activeDafAnchorSection?: string | undefined;
  onHighlightSentence?: ((sentenceId: string) => void) | undefined;
  onOpenFullscreen?: ((item: TalmudSentence) => void) | undefined;
  onClose?: (() => void) | undefined;
}

export interface PerushChavrutaWindowHeaderProps {
  tractateNameHe: string;
  tractateNameKa: string;
  dafId: string;
  dafMarkHe?: string | undefined;
  sourceLabelHe?: string | undefined;
  isSplitView?: boolean | undefined;
  onToggleSplitView?: (() => void) | undefined;
  onToggleMinimize?: (() => void) | undefined;
  onClose: () => void;
  isDark: boolean;
}

export interface PerushChavrutaDrawerProps {
  open: boolean;
  onClose: () => void;
  isSplitView?: boolean | undefined;
  onToggleSplitView?: (() => void) | undefined;
  isMinimized?: boolean | undefined;
  onToggleMinimize?: (() => void) | undefined;
  isLoading?: boolean | undefined;
  sourceLabelHe?: string | undefined;
  tractateId: string;
  dafId: string;
  tractateNameHe: string;
  tractateNameKa: string;
  dafMarkHe?: string | undefined;
  gemaraSentences?: TalmudSentence[] | undefined;
  chavrutaItems: TalmudSentence[];
  hasAuthenticDataset?: boolean | undefined;
  headerNoteHe?: string | undefined;
  isDark: boolean;
  fontScaleRatio?: number | undefined;
  activePassageId?: string | null | undefined;
  anchorSyncSeq?: number | undefined;
  activeDafAnchorQueryHe?: string | undefined;
  activeDafAnchorSection?: string | undefined;
  onHighlightSentence?: ((sentenceId: string) => void) | undefined;
  onOpenFullscreen?: ((item: TalmudSentence) => void) | undefined;
}

const HEBREW_SERIF_STYLE: React.CSSProperties = {
  fontFamily: "'Frank Ruhl Libre', 'David Libre', 'Noto Serif Hebrew', Georgia, serif",
};

function scrollElementWithinContainer(el: HTMLElement | null, panelRoot: HTMLElement | null): void {
  if (!el || typeof window === "undefined") return;
  let cur: HTMLElement | null = el.parentElement;
  let scrollParent: HTMLElement | null = null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && cur.scrollHeight > cur.clientHeight + 8) {
      scrollParent = cur;
      break;
    }
    if (panelRoot && cur === panelRoot.parentElement && scrollParent) break;
    cur = cur.parentElement;
  }
  if (!scrollParent) return;
  const parentRect = scrollParent.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const targetTop = Math.max(0, scrollParent.scrollTop + (elRect.top - parentRect.top) - 12);
  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    scrollParent.scrollTo({ top: targetTop, behavior: reduced ? "auto" : "smooth" });
  } catch {
    scrollParent.scrollTop = targetTop;
  }
}

export const PerushChavrutaPanel: React.FC<PerushChavrutaPanelProps> = ({
  tractateId,
  dafId,
  tractateNameHe,
  tractateNameKa,
  dafMarkHe,
  gemaraSentences = [],
  chavrutaItems = [],
  hasAuthenticDataset = false,
  isLoading = false,
  sourceLabelHe,
  headerNoteHe,
  variant = "cards",
  isDark,
  fontScaleRatio: _ignoredDafFontScaleRatio = 1,
  compact = false,
  activePassageId = null,
  anchorSyncSeq = 0,
  activeDafAnchorQueryHe = "",
  activeDafAnchorSection,
  onHighlightSentence,
  onOpenFullscreen,
  onClose,
}) => {
  const dafKey = `${tractateId}:${dafId}`;

  const resolvedAnchorPassageId = useMemo(() => {
    if (activePassageId && chavrutaItems.some((c) => c.id === activePassageId)) {
      return activePassageId;
    }
    if (activeDafAnchorQueryHe && activeDafAnchorQueryHe.trim().length >= 3) {
      return findMatchingChavrutaPassageId(chavrutaItems, activeDafAnchorQueryHe, {
        section: activeDafAnchorSection,
      });
    }
    return null;
  }, [activePassageId, activeDafAnchorQueryHe, activeDafAnchorSection, chavrutaItems]);

  const [expandedPassages, setExpandedPassages] = useState<Record<string, boolean>>(() => {
    const initialTarget = resolvedAnchorPassageId || chavrutaItems[0]?.id;
    return initialTarget ? { [initialTarget]: true } : {};
  });
  const [activePassageStateId, setActivePassageStateId] = useState<string | null>(
    () => resolvedAnchorPassageId || chavrutaItems[0]?.id || null
  );
  const [expandedFootnotes, setExpandedFootnotes] = useState<Record<string, boolean>>({});
  const [showGeorgian, setShowGeorgian] = useState<boolean>(true);
  const [localTextScale, setLocalTextScale] = useState<number>(() => readPersistedChavrutaScale());

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(CHAVRUTA_TEXT_SCALE_KEY, String(clampChavrutaScale(localTextScale)));
    } catch {
      // Ignore storage quota errors
    }
  }, [localTextScale]);
  const [activeFootnote, setActiveFootnote] = useState<{
    itemId: string;
    marker: string;
  } | null>(null);

  // Live Georgian translation cache & state for Chavruta passages + footnotes
  const [liveTranslationsKa, setLiveTranslationsKa] = useState<Record<string, string>>({});
  const [translatingIds, setTranslatingIds] = useState<Record<string, boolean>>({});
  const [translationErrors, setTranslationErrors] = useState<Record<string, boolean>>({});
  const [liveFootnoteKa, setLiveFootnoteKa] = useState<Record<string, string>>({});

  // Sefaria-identical TTS audio state
  const [audioSnapshot, setAudioSnapshot] = useState<SefariaTtsSnapshot>(() =>
    sefariaTtsEngine.getSnapshot()
  );
  const [audioSettings, setAudioSettings] = useState(() => loadSefariaAudioSettings());

  const panelRootRef = useRef<HTMLDivElement | null>(null);
  const localTextScaleRef = useRef<number>(1);
  localTextScaleRef.current = localTextScale;
  const pinchZoomRef = useRef<{ dist: number; startScale: number } | null>(null);
  const footnoteRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const passageRefs = useRef<Map<string, HTMLElement>>(new Map());
  const prevDafKeyRef = useRef<string>(dafKey);
  const userTouchedRef = useRef<boolean>(false);
  const lastHandledSyncKeyRef = useRef<string>("");
  const onHighlightSentenceRef = useRef(onHighlightSentence);
  onHighlightSentenceRef.current = onHighlightSentence;

  const getParagraphsForItem = useCallback((item: TalmudSentence): string[] => {
    if (item.chavrutaParagraphsHe && item.chavrutaParagraphsHe.length > 0) {
      return item.chavrutaParagraphsHe;
    }
    return String(item.hebrewText || item.hebrew || "")
      .split(/\n{2,}/)
      .filter((p) => p.trim().length > 0);
  }, []);

  // Subscribe to Sefaria TTS Engine & settings sync
  useEffect(() => {
    const unsub = sefariaTtsEngine.subscribe((snap) => {
      setAudioSnapshot(snap);
    });
    const onSettingsUpdate = () => setAudioSettings(loadSefariaAudioSettings());
    if (typeof window !== "undefined") {
      window.addEventListener("storage", onSettingsUpdate);
    }
    return () => {
      unsub();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onSettingsUpdate);
      }
    };
  }, []);

  // Isolate pinch-zoom & Ctrl/Cmd+wheel scaling strictly inside Perush Chavruta text field
  useEffect(() => {
    const el = panelRootRef.current;
    if (!el || typeof window === "undefined") return;
    const clampScale = clampChavrutaScale;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        setLocalTextScale((prev) => clampScale(prev - e.deltaY * 0.004));
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0]!.clientX - e.touches[1]!.clientX;
        const dy = e.touches[0]!.clientY - e.touches[1]!.clientY;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          pinchZoomRef.current = { dist, startScale: localTextScaleRef.current };
          e.stopPropagation();
          if (e.cancelable) e.preventDefault();
        }
      } else {
        pinchZoomRef.current = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchZoomRef.current) {
        e.stopPropagation();
        if (e.cancelable) e.preventDefault();
        const dx = e.touches[0]!.clientX - e.touches[1]!.clientX;
        const dy = e.touches[0]!.clientY - e.touches[1]!.clientY;
        const dist = Math.hypot(dx, dy);
        if (pinchZoomRef.current.dist > 8) {
          const ratio = dist / pinchZoomRef.current.dist;
          setLocalTextScale(clampScale(pinchZoomRef.current.startScale * ratio));
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchZoomRef.current = null;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: false });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, []);

  // Reset on daf change, preserve collapsed choices on background rerender, and auto-sync when opened from a Daf line
  useEffect(() => {
    const firstId = chavrutaItems[0]?.id;
    if (prevDafKeyRef.current !== dafKey) {
      prevDafKeyRef.current = dafKey;
      userTouchedRef.current = false;
      lastHandledSyncKeyRef.current = "";
      setExpandedFootnotes({});
      setActiveFootnote(null);
      setLiveTranslationsKa({});
      setTranslatingIds({});
      setTranslationErrors({});
      setLiveFootnoteKa({});
      const targetId = resolvedAnchorPassageId || firstId;
      setExpandedPassages(targetId ? { [targetId]: true } : {});
      setActivePassageStateId(targetId || null);
      if (resolvedAnchorPassageId && typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          const el = passageRefs.current.get(resolvedAnchorPassageId);
          scrollElementWithinContainer(el || null, panelRootRef.current);
        });
      }
      return;
    }

    if (anchorSyncSeq > 0 && resolvedAnchorPassageId) {
      const syncKey = `${dafKey}:${anchorSyncSeq}:${resolvedAnchorPassageId}:${
        hasAuthenticDataset ? "auth" : "base"
      }`;
      if (lastHandledSyncKeyRef.current !== syncKey) {
        lastHandledSyncKeyRef.current = syncKey;
        setExpandedPassages((prev) => ({ ...prev, [resolvedAnchorPassageId]: true }));
        setActivePassageStateId(resolvedAnchorPassageId);
        if (typeof window !== "undefined") {
          window.requestAnimationFrame(() => {
            const el = passageRefs.current.get(resolvedAnchorPassageId);
            scrollElementWithinContainer(el || null, panelRootRef.current);
          });
        }
        return;
      }
    }

    if (!userTouchedRef.current && firstId) {
      const fallbackTarget = resolvedAnchorPassageId || firstId;
      setExpandedPassages((prev) => {
        const hasVisibleExpanded = chavrutaItems.some((item) => Boolean(prev[item.id]));
        return hasVisibleExpanded ? prev : { [fallbackTarget]: true };
      });
    }
  }, [dafKey, chavrutaItems, anchorSyncSeq, resolvedAnchorPassageId, hasAuthenticDataset]);

  const liveTranslationsKaRef = useRef(liveTranslationsKa);
  liveTranslationsKaRef.current = liveTranslationsKa;
  const translatingIdsRef = useRef(translatingIds);
  translatingIdsRef.current = translatingIds;
  const translationErrorsRef = useRef(translationErrors);
  translationErrorsRef.current = translationErrors;

  const translatePassageKa = useCallback(
    async (item: TalmudSentence, force = false): Promise<string> => {
      const existingStatic = (item.translationKa || "").trim();
      if (!force && existingStatic && /[\u10A0-\u10FF]/.test(existingStatic)) {
        return safeSanitizeKa(existingStatic);
      }
      const memCached = liveTranslationsKaRef.current[item.id];
      if (!force && memCached && /[\u10A0-\u10FF]/.test(memCached)) {
        return memCached;
      }
      const paragraphs = getParagraphsForItem(item);
      const sourceHe = (paragraphs.join("\n\n") || item.hebrewText || item.translationHe || "").trim();
      if (!sourceHe) return "";

      const cacheKey = `${dafKey}:${item.id}:${sourceHe.slice(0, 64)}`;
      if (!force) {
        const localCached = readKaCache(cacheKey);
        if (localCached && /[\u10A0-\u10FF]/.test(localCached)) {
          setLiveTranslationsKa((prev) => ({ ...prev, [item.id]: localCached }));
          return localCached;
        }
      }

      if (translatingIdsRef.current[item.id]) return "";

      setTranslatingIds((prev) => ({ ...prev, [item.id]: true }));
      setTranslationErrors((prev) => {
        if (!prev[item.id]) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });

      try {
        const ka = await translateChavrutaHebrewToKa(sourceHe, {
          tractateId,
          dafId,
          dafMarkHe,
        });
        if (ka && /[\u10A0-\u10FF]/.test(ka)) {
          writeKaCache(cacheKey, ka);
          setLiveTranslationsKa((prev) => ({ ...prev, [item.id]: ka }));
          return ka;
        }
        setTranslationErrors((prev) => ({ ...prev, [item.id]: true }));
        return "";
      } finally {
        setTranslatingIds((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [dafKey, tractateId, dafId, dafMarkHe, getParagraphsForItem]
  );

  // Auto-translate expanded passages when Georgian mode is active and translationKa is missing
  useEffect(() => {
    if (!showGeorgian) return;
    for (const item of chavrutaItems) {
      if (!expandedPassages[item.id]) continue;
      const staticKa = (item.translationKa || "").trim();
      if (staticKa && /[\u10A0-\u10FF]/.test(staticKa)) continue;
      if (liveTranslationsKaRef.current[item.id]) continue;
      if (translatingIdsRef.current[item.id] || translationErrorsRef.current[item.id]) continue;
      void translatePassageKa(item, false);
    }
  }, [showGeorgian, expandedPassages, chavrutaItems, translatePassageKa]);

  // Auto-translate footnotes when expanded with Georgian mode enabled
  useEffect(() => {
    if (!showGeorgian) return;
    let cancelled = false;
    const tasks: Array<{ key: string; textHe: string }> = [];
    for (const item of chavrutaItems) {
      if (!expandedPassages[item.id] || !expandedFootnotes[item.id]) continue;
      for (const fn of item.chavrutaFootnotes || []) {
        if (fn.translationKa && /[\u10A0-\u10FF]/.test(fn.translationKa)) continue;
        const fnKey = `${item.id}:${fn.marker}`;
        if (liveFootnoteKa[fnKey] || !fn.textHe) continue;
        tasks.push({ key: fnKey, textHe: fn.textHe });
      }
    }
    if (tasks.length === 0) return;
    (async () => {
      for (const task of tasks.slice(0, 6)) {
        if (cancelled) break;
        const cached = readKaCache(`fn:${dafKey}:${task.key}`);
        if (cached && /[\u10A0-\u10FF]/.test(cached)) {
          if (!cancelled) {
            setLiveFootnoteKa((prev) => ({ ...prev, [task.key]: cached }));
          }
          continue;
        }
        const ka = await translateChavrutaHebrewToKa(task.textHe, {
          tractateId,
          dafId,
          dafMarkHe,
        });
        if (!cancelled && ka && /[\u10A0-\u10FF]/.test(ka)) {
          writeKaCache(`fn:${dafKey}:${task.key}`, ka);
          setLiveFootnoteKa((prev) => ({ ...prev, [task.key]: ka }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showGeorgian, expandedPassages, expandedFootnotes, chavrutaItems, liveFootnoteKa, dafKey, tractateId, dafId, dafMarkHe]);

  const chavrutaSectionRef = `chavruta:${dafKey}`;

  // Build Sefaria TTS Queue matching SefariaGeorgiaView passages identically
  const chavrutaTtsPassages: SefariaTtsPassage[] = useMemo(() => {
    return chavrutaItems.map((item, idx) => {
      const paragraphs = getParagraphsForItem(item);
      const hebrewText = (paragraphs.join("\n") || item.hebrewText || item.translationHe || "")
        .replace(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      const staticKa = (item.translationKa || "").trim();
      const cachedKa =
        liveTranslationsKa[item.id] ||
        (staticKa && /[\u10A0-\u10FF]/.test(staticKa) ? safeSanitizeKa(staticKa) : "");
      return {
        id: `chav-tts:${dafKey}:${item.id}`,
        ref: `${tractateId} ${dafId} Chavruta ${idx + 1}`,
        heRef: `חברותא • ${tractateNameHe} ${dafMarkHe || dafId} (${idx + 1})`,
        bookTitleKa: `ხავრუთა • ${tractateNameKa}`,
        sectionRef: chavrutaSectionRef,
        labelKa: `${tractateNameKa} ${dafId} · მონაკვეთი ${idx + 1}`,
        hebrewText,
        ...(cachedKa ? { georgianText: cachedKa } : {}),
        sourceKind: "commentary",
      };
    });
  }, [
    chavrutaItems,
    getParagraphsForItem,
    liveTranslationsKa,
    dafKey,
    tractateId,
    dafId,
    tractateNameHe,
    tractateNameKa,
    dafMarkHe,
    chavrutaSectionRef,
  ]);

  const isChavrutaAudioActive =
    audioSnapshot.isOpen && audioSnapshot.currentPassage?.sectionRef === chavrutaSectionRef;

  // Keep TTS queue updated when live translations arrive while Chavruta audio is open
  useEffect(() => {
    if (isChavrutaAudioActive && chavrutaTtsPassages.length > 0) {
      sefariaTtsEngine.updateQueuePassages(chavrutaTtsPassages);
    }
  }, [isChavrutaAudioActive, chavrutaTtsPassages]);

  // Register Georgian resolver for Chavruta TTS so switching audio language to Georgian auto-translates cleanly
  useEffect(() => {
    if (!isChavrutaAudioActive) return;
    sefariaTtsEngine.setGeorgianTranslationResolver(async (passage) => {
      const prefix = `chav-tts:${dafKey}:`;
      if (!passage.id.startsWith(prefix)) return null;
      const itemId = passage.id.slice(prefix.length);
      const item = chavrutaItems.find((c) => c.id === itemId);
      if (!item) return null;
      const ka = await translatePassageKa(item, false);
      return ka || null;
    });
    return () => {
      sefariaTtsEngine.setGeorgianTranslationResolver(null);
    };
  }, [isChavrutaAudioActive, dafKey, chavrutaItems, translatePassageKa]);

  // Sync currently playing Chavruta TTS passage back to expanded card + Daf highlight
  const lastAudioSyncedIdRef = useRef<string>("");
  useEffect(() => {
    if (!isChavrutaAudioActive || !audioSnapshot.currentPassage) return;
    const prefix = `chav-tts:${dafKey}:`;
    const activeId = audioSnapshot.currentPassage.id;
    if (!activeId.startsWith(prefix)) return;
    const itemId = activeId.slice(prefix.length);
    if (!itemId || lastAudioSyncedIdRef.current === itemId) return;
    lastAudioSyncedIdRef.current = itemId;
    setExpandedPassages((prev) => ({ ...prev, [itemId]: true }));
    setActivePassageStateId(itemId);
    onHighlightSentenceRef.current?.(itemId);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        const el = passageRefs.current.get(itemId);
        if (el && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    }
  }, [isChavrutaAudioActive, audioSnapshot.currentPassage, dafKey]);

  const startChavrutaAudio = useCallback(
    (
      startIndex: number,
      readingMode: "chapter" | "paragraph",
      explicitSourceChoice?: SefariaAudioSourceChoice
    ) => {
      if (chavrutaTtsPassages.length === 0) return;
      const currentAudioSettings = loadSefariaAudioSettings();
      sefariaTtsEngine.syncSettings(currentAudioSettings);
      const idx = Math.max(0, Math.min(chavrutaTtsPassages.length - 1, startIndex));
      const target = chavrutaTtsPassages[idx];
      const sourceChoice: SefariaAudioSourceChoice =
        explicitSourceChoice ||
        (currentAudioSettings.preferredLanguage === "ka"
          ? "ka"
          : currentAudioSettings.preferredLanguage === "he"
            ? "original"
            : target?.georgianText && /[\u10A0-\u10FF]/.test(target.georgianText)
              ? "ka"
              : "original");

      const targetItem = chavrutaItems[idx];
      if (targetItem) {
        setActivePassageStateId(targetItem.id);
        setExpandedPassages((prev) => ({ ...prev, [targetItem.id]: true }));
        if (sourceChoice === "ka") {
          setShowGeorgian(true);
        }
      }

      // Register resolver up-front so on-demand Georgian translation fires cleanly from first tap
      sefariaTtsEngine.setGeorgianTranslationResolver(async (passage) => {
        const prefix = `chav-tts:${dafKey}:`;
        if (!passage.id.startsWith(prefix)) return null;
        const itemId = passage.id.slice(prefix.length);
        const item = chavrutaItems.find((c) => c.id === itemId);
        if (!item) return null;
        const ka = await translatePassageKa(item, false);
        return ka || null;
      });

      void sefariaTtsEngine.startSession({
        queue: chavrutaTtsPassages,
        startIndex: idx,
        readingMode,
        sourceChoice,
        autoplay: true,
      });
    },
    [chavrutaTtsPassages, chavrutaItems, dafKey, translatePassageKa]
  );

  const resolveActivePassageIndex = useCallback((): number => {
    if (activePassageStateId) {
      const idx = chavrutaItems.findIndex((c) => c.id === activePassageStateId);
      if (idx >= 0) return idx;
    }
    const expandedIdx = chavrutaItems.findIndex((c) => Boolean(expandedPassages[c.id]));
    return expandedIdx >= 0 ? expandedIdx : 0;
  }, [activePassageStateId, chavrutaItems, expandedPassages]);

  const anyExpanded = useMemo(
    () => chavrutaItems.some((item) => Boolean(expandedPassages[item.id])),
    [chavrutaItems, expandedPassages]
  );

  const toggleAllPassages = () => {
    userTouchedRef.current = true;
    const nextVal = !anyExpanded;
    const next: Record<string, boolean> = {};
    for (const item of chavrutaItems) {
      next[item.id] = nextVal;
    }
    setExpandedPassages(next);
  };

  const handleTogglePassage = (itemId: string) => {
    userTouchedRef.current = true;
    const nextExpanded = !expandedPassages[itemId];
    setExpandedPassages((prev) => ({
      ...prev,
      [itemId]: nextExpanded,
    }));
    if (nextExpanded) {
      setActivePassageStateId(itemId);
      onHighlightSentence?.(itemId);
    }
  };

  const handleFocusPassageOnDaf = (itemId: string) => {
    userTouchedRef.current = true;
    setActivePassageStateId(itemId);
    setExpandedPassages((prev) => ({ ...prev, [itemId]: true }));
    onHighlightSentence?.(itemId);
  };

  const handleJumpFootnote = (itemId: string, marker: string) => {
    userTouchedRef.current = true;
    setActivePassageStateId(itemId);
    setExpandedPassages((prev) => ({ ...prev, [itemId]: true }));
    setExpandedFootnotes((prev) => ({ ...prev, [itemId]: true }));
    setActiveFootnote({ itemId, marker });
    onHighlightSentence?.(itemId);

    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        const el = footnoteRefs.current.get(`${itemId}:${marker}`);
        if (el && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    }
  };

  const panelSurface = isDark
    ? "bg-[#1D130D] border-[#C49A6C]/25 text-[#F6EFE4]"
    : "bg-[#FBF7F0] border-[#8B5A2B]/25 text-[#22170E]";
  const cardSurface = isDark
    ? "bg-[#251B14] border-[#C49A6C]/25 text-[#F6EFE4]"
    : "bg-[#FFFDF8] border-[#8B5A2B]/25 text-[#22170E]";
  const subSurface = isDark
    ? "bg-[#18100B] border-[#C49A6C]/20 text-[#E8D8C3]"
    : "bg-[#F5EEDB] border-[#8B5A2B]/20 text-[#3B2616]";
  const mutedText = isDark ? "text-[#CBB89D]" : "text-[#6A4F38]";
  const accentText = isDark ? "text-[#F5B951]" : "text-[#8B4D18]";
  const hairlineRule = isDark ? "border-[#C49A6C]/20" : "border-[#8B5A2B]/20";

  // Intentionally decoupled from Daf fontScaleRatio/zoom so both panes scale independently
  const effectiveScale = clampChavrutaScale(localTextScale);
  const bodySizePx = Math.max(12, Math.min(34, Math.round((compact ? 15 : 16) * effectiveScale)));
  const headingSizePx = Math.max(13, Math.min(28, Math.round(15 * effectiveScale)));
  const snippetSizePx = Math.max(11, Math.min(30, Math.round(14 * effectiveScale)));
  const kaSizePx = Math.max(11, Math.min(28, Math.round(12.5 * effectiveScale)));
  const footnoteHeSizePx = Math.max(11, Math.min(28, Math.round(13.5 * effectiveScale)));
  const footnoteKaSizePx = Math.max(10.5, Math.min(26, Math.round(11.5 * effectiveScale)));

  const renderParagraph = (
    paragraphText: string,
    itemId: string,
    footnotes: ChavrutaFootnote[],
    quoteSources: ChavrutaPreparedQuoteSources,
    cursorState: { sourcePhraseCursor: number },
    ttsHighlightOpts?: {
      activeHeAudio: boolean;
      isPlaying: boolean;
      activeWordIndex: number;
      activeSentenceIndex: number;
      spokenText: string;
    }
  ) => {
    const tokens = parseChavrutaParagraphRichTokens(
      paragraphText,
      undefined,
      quoteSources,
      cursorState
    );
    const footnoteSet = new Set(footnotes.map((fn) => fn.marker));

    return tokens.map((tok, idx) => {
      if (tok.type === "text" || tok.type === "gemara-quote") {
        const inner = ttsHighlightOpts?.activeHeAudio ? (
          <SefariaAudioHighlightText
            text={tok.value}
            lang="he"
            active={true}
            isPlaying={ttsHighlightOpts.isPlaying}
            activeWordIndex={ttsHighlightOpts.activeWordIndex}
            activeSentenceIndex={ttsHighlightOpts.activeSentenceIndex}
            highlightWord={audioSettings.highlightWord}
            highlightSentence={audioSettings.highlightSentence}
            autoScroll={audioSettings.autoScroll}
            spokenText={ttsHighlightOpts.spokenText}
            isDarkTheme={isDark}
          />
        ) : (
          tok.value
        );
        if (tok.type === "gemara-quote") {
          return (
            <span
              key={idx}
              data-chavruta-gemara-quote="true"
              className={`font-bold text-[1.12em] leading-[1.7] ${
                isDark ? "text-[#F5B951] tracking-[0.005em]" : "text-[#8B4D18]"
              }`}
            >
              {inner}
            </span>
          );
        }
        return <React.Fragment key={idx}>{inner}</React.Fragment>;
      }
      const hasNote = footnoteSet.has(tok.value);
      const isSelected = activeFootnote?.itemId === itemId && activeFootnote?.marker === tok.value;

      return (
        <sup key={idx} className="inline-block mx-0.5 align-super">
          <button
            type="button"
            data-chavruta-footnote-trigger={`${itemId}:${tok.value}`}
            onClick={(e) => {
              e.stopPropagation();
              handleJumpFootnote(itemId, tok.value);
            }}
            className={`px-1 py-0.2 rounded text-[0.72em] font-bold font-sans transition-colors cursor-pointer border ${
              isSelected
                ? "bg-[#8B4D18] text-[#FFFDF8] border-[#8B4D18]"
                : hasNote
                  ? isDark
                    ? "bg-[#2B1F16] text-[#F5B951] border-[#C49A6C]/45 hover:bg-[#3A291D]"
                    : "bg-[#F5EEDB] text-[#8B4D18] border-[#8B5A2B]/35 hover:bg-[#EADBC0]"
                  : isDark
                    ? "bg-transparent text-[#CBB89D] border-[#C49A6C]/20"
                    : "bg-transparent text-[#6A4F38] border-[#8B5A2B]/20"
            }`}
            title={`הערה [${tok.value}]`}
          >
            [{tok.value}]
          </button>
        </sup>
      );
    });
  };

  const isHeSessionPlaying =
    isChavrutaAudioActive &&
    audioSnapshot.activeLanguage === "he" &&
    audioSnapshot.status === "playing";
  const isHeSessionActive = isChavrutaAudioActive && audioSnapshot.activeLanguage === "he";
  const isKaSessionPlaying =
    isChavrutaAudioActive &&
    audioSnapshot.activeLanguage === "ka" &&
    audioSnapshot.status === "playing";
  const isKaSessionActive = isChavrutaAudioActive && audioSnapshot.activeLanguage === "ka";

  return (
    <div
      ref={panelRootRef}
      data-perush-chavruta-panel="true"
      data-chavruta-text-scale={localTextScale.toFixed(2)}
      style={{ touchAction: "pan-y" }}
      className={`w-full min-w-0 max-w-full overflow-x-clip space-y-3 ${compact ? "" : "rounded-2xl border p-3 sm:p-5 " + panelSurface}`}
    >
      {/* Editorial Header Bar: full-width title row above a compact recessed control bar */}
      <div
        data-chavruta-top-header="true"
        className={`flex flex-col min-w-0 max-w-full gap-2 pb-2.5 border-b ${hairlineRule}`}
      >
        <div className="w-full min-w-0 max-w-full space-y-0.5">
          <div className="flex w-full min-w-0 items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4
                dir="rtl"
                lang="he"
                style={HEBREW_SERIF_STYLE}
                className={`font-bold text-base sm:text-lg leading-snug break-words ${isDark ? "text-[#F6EFE4]" : "text-[#22170E]"}`}
              >
                פירוש חברותא • {tractateNameHe} {dafMarkHe || dafId}
              </h4>
              <span className={`text-xs font-medium ${mutedText}`}>
                ({tractateNameKa} {dafId} · {chavrutaItems.length} მონაკვეთი)
              </span>
            </div>
            {onClose && (
              <button
                type="button"
                data-testid="chavruta-panel-close-btn"
                onClick={onClose}
                aria-label="פירוש חברותא დახურვა"
                title="ხავრუთას ტექსტის დახურვა"
                className={`min-h-[30px] min-w-[30px] shrink-0 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  isDark
                    ? "bg-[#251B14] border-[#C49A6C]/35 text-[#F6EFE4] hover:bg-[#31231A]"
                    : "bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#22170E] hover:bg-[#F5EEDB]"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {headerNoteHe && (
            <p
              dir="rtl"
              lang="he"
              style={HEBREW_SERIF_STYLE}
              className={`w-full text-xs leading-relaxed break-words ${mutedText}`}
            >
              {headerNoteHe}
            </p>
          )}
        </div>

        <div
          data-chavruta-top-action-bar="true"
          className={`flex w-full min-w-0 max-w-full flex-wrap items-center gap-1 rounded-xl px-1.5 py-1 border ${
            isDark
              ? "bg-gradient-to-b from-[#0E0A07]/92 to-[#1D150F]/82 border-[#C69E4B]/30 shadow-[inset_0_2px_5px_rgba(0,0,0,0.68),0_1px_0_rgba(245,185,81,0.12)]"
              : "bg-gradient-to-b from-[#EFE3CA]/90 to-[#F9F2E4]/95 border-[#8B5A2B]/28 shadow-[inset_0_1px_4px_rgba(88,54,24,0.16),0_1px_0_rgba(255,255,255,0.75)]"
          }`}
        >
          {/* Isolated Chavruta Text-Only Zoom Controls */}
          <div
            className={`inline-flex h-7 items-center rounded-lg border overflow-hidden ${
              isDark ? "bg-[#251B14] border-[#C49A6C]/30" : "bg-[#FFFDF8] border-[#8B5A2B]/30"
            }`}
            title="ხავრუთას ტექსტის ზომის შეცვლა (მხოლოდ ამ ველში)"
          >
            <button
              type="button"
              data-testid="chavruta-zoom-out"
              onClick={() =>
                setLocalTextScale((s) => Number(Math.max(0.75, s - 0.1).toFixed(2)))
              }
              aria-label="ტექსტის დაპატარავება"
              className={`h-full px-1.5 flex items-center justify-center cursor-pointer transition-colors ${
                isDark ? "text-[#E8D8C3] hover:bg-[#31231A]" : "text-[#4A2E1B] hover:bg-[#F5EEDB]"
              }`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="chavruta-zoom-reset"
              onClick={() => setLocalTextScale(1)}
              aria-label="ტექსტის საწყისი ზომა"
              className={`h-full px-1.5 text-[10.5px] font-mono font-bold tabular-nums border-x cursor-pointer ${
                isDark
                  ? "border-[#C49A6C]/20 text-[#F5B951]"
                  : "border-[#8B5A2B]/20 text-[#8B4D18]"
              }`}
            >
              {Math.round(localTextScale * 100)}%
            </button>
            <button
              type="button"
              data-testid="chavruta-zoom-in"
              onClick={() =>
                setLocalTextScale((s) => Number(Math.min(2.2, s + 0.1).toFixed(2)))
              }
              aria-label="ტექსტის გადიდება"
              className={`h-full px-1.5 flex items-center justify-center cursor-pointer transition-colors ${
                isDark ? "text-[#E8D8C3] hover:bg-[#31231A]" : "text-[#4A2E1B] hover:bg-[#F5EEDB]"
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {chavrutaItems.length > 0 && (
            <>
              {/* Separate Hebrew Audio Button */}
              <button
                type="button"
                data-testid="chavruta-audio-he-btn"
                onClick={() => {
                  if (isHeSessionActive) {
                    void sefariaTtsEngine.togglePlayPause();
                  } else {
                    startChavrutaAudio(resolveActivePassageIndex(), "chapter", "original");
                  }
                }}
                aria-label="ებრაული აუდიო კითხვა"
                className={`h-7 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                  isHeSessionActive
                    ? "bg-[#8B4D18] border-[#C49A6C] text-[#FAF5EB]"
                    : isDark
                      ? "bg-[#251B14] border-[#C49A6C]/35 text-[#F5B951] hover:bg-[#31231A]"
                      : "bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#8B4D18] hover:bg-[#F5EEDB]"
                }`}
                title="მიმდინარე მონაკვეთის ებრაულად წაკითხვა"
              >
                {isHeSessionPlaying ? (
                  <Pause className="w-3 h-3 shrink-0" />
                ) : (
                  <Volume2 className="w-3 h-3 shrink-0" />
                )}
                <span>{isHeSessionPlaying ? "ებრ. პაუზა" : "ებრ. აუდიო"}</span>
              </button>

              {/* Separate Georgian Audio Button */}
              <button
                type="button"
                data-testid="chavruta-audio-ka-btn"
                onClick={() => {
                  if (isKaSessionActive) {
                    void sefariaTtsEngine.togglePlayPause();
                  } else {
                    startChavrutaAudio(resolveActivePassageIndex(), "chapter", "ka");
                  }
                }}
                aria-label="ქართული აუდიო კითხვა"
                className={`h-7 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                  isKaSessionActive
                    ? "bg-[#0F5A48] border-[#5EEAD4]/60 text-[#F0FDFA]"
                    : isDark
                      ? "bg-[#172824] border-[#5EEAD4]/35 text-[#5EEAD4] hover:bg-[#1E3530]"
                      : "bg-[#F0FDF9] border-[#0F766E]/35 text-[#0F766E] hover:bg-[#CCFBF1]"
                }`}
                title="მიმდინარე მონაკვეთის ქართული თარგმანის წაკითხვა"
              >
                {isKaSessionPlaying ? (
                  <Pause className="w-3 h-3 shrink-0" />
                ) : (
                  <Volume2 className="w-3 h-3 shrink-0" />
                )}
                <span>{isKaSessionPlaying ? "ქარ. პაუზა" : "ქარ. აუდიო"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowGeorgian((v) => !v)}
            aria-pressed={showGeorgian}
            className={`h-7 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
              showGeorgian
                ? isDark
                  ? "bg-[#38271B] border-[#C49A6C]/50 text-[#F5B951]"
                  : "bg-[#EADBC0] border-[#8B5A2B]/40 text-[#4A2E1B]"
                : isDark
                  ? "bg-[#251B14] border-[#C49A6C]/25 text-[#CBB89D]"
                  : "bg-[#FFFDF8] border-[#8B5A2B]/25 text-[#6A4F38]"
            }`}
            title="ქართული განმარტების ჩვენება / დამალვა"
          >
            <Languages className="w-3 h-3 shrink-0" />
            <span>ქართული</span>
          </button>

          {chavrutaItems.length > 0 && (
            <button
              type="button"
              onClick={toggleAllPassages}
              className={`h-7 px-2 rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                isDark
                  ? "bg-[#251B14] hover:bg-[#31231A] border-[#C49A6C]/30 text-[#F6EFE4]"
                  : "bg-[#FFFDF8] hover:bg-[#F5EEDB] border-[#8B5A2B]/30 text-[#22170E]"
              }`}
            >
              {anyExpanded ? "ყველას დაკეცვა" : "ყველას გაშლა"}
            </button>
          )}
        </div>
      </div>

      {/* Live Shas Loading Banner */}
      {isLoading && (
        <div
          data-chavruta-loading-notice="true"
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2.5 ${subSurface}`}
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#B45309] dark:text-[#F5B951]" />
          <div className="min-w-0 flex-1">
            <div dir="rtl" lang="he" style={HEBREW_SERIF_STYLE} className="font-bold text-sm">
              טוען פירוש חברותא מלא לדף {tractateNameHe} {dafMarkHe || dafId}...
            </div>
            <p className={`text-[11px] ${mutedText}`}>
              იტვირთება ფერუშ ხავრუთას სრული ტექსტი და სქოლიოები ({tractateNameKa} {dafId})...
            </p>
          </div>
        </div>
      )}

      {/* Calm Notice When Authentic Dataset Is Not Loaded */}
      {!isLoading && !hasAuthenticDataset && (
        <div
          data-chavruta-fallback-notice="true"
          className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${subSurface}`}
        >
          <div dir="rtl" lang="he" style={HEBREW_SERIF_STYLE} className="font-bold text-sm">
            פירוש חברותא לדף {tractateNameHe} {dafMarkHe || dafId} — תצוגת מעבר
          </div>
          <p className={`leading-relaxed ${mutedText}`}>
            ამ დაფისთვის სრული „ფერუშ ხავრუთას“ (פירוש חברותא) კრებული დროებით მიუწვდომელია; ქვემოთ
            ნაჩვენებია გემარის ძირითადი სვლის მიმოხილვა და ხელმისაწვდომი განმარტებები.
          </p>
        </div>
      )}

      {!isLoading && hasAuthenticDataset && sourceLabelHe && (
        <div
          className={`text-[11px] font-medium px-0.5 flex items-center justify-between gap-2 ${mutedText}`}
        >
          <span dir="rtl" lang="he" style={HEBREW_SERIF_STYLE}>
            מקור: {sourceLabelHe}
          </span>
        </div>
      )}

      {/* Empty Gemara Safe Empty State */}
      {chavrutaItems.length === 0 ? (
        <div
          className={`rounded-xl border px-4 py-6 text-center text-xs ${cardSurface} ${mutedText}`}
        >
          მიმდინარე დაფზე გასაშლელი მონაკვეთები ჯერ არ იძებნება.
        </div>
      ) : (
        <div className="space-y-3 min-w-0">
          {chavrutaItems.map((item, idx) => {
            const isExpanded = Boolean(expandedPassages[item.id]);
            const isActiveAnchor = activePassageStateId === item.id;
            const footnotes = item.chavrutaFootnotes || [];
            const hasFootnotes = footnotes.length > 0;
            const footnotesOpen = Boolean(expandedFootnotes[item.id]);
            const paragraphs = getParagraphsForItem(item);
            const fallbackGemara = gemaraSentences[idx]?.hebrewText || gemaraSentences[idx]?.hebrew;
            const sourceSnippetHe = item.chavrutaSourcePhraseHe || fallbackGemara || "";
            const preparedQuoteSources = prepareChavrutaQuoteSources({
              gemaraQuotesHe: item.chavrutaGemaraQuotesHe,
              sourcePhraseHe: item.chavrutaSourcePhraseHe,
              gemaraSentences,
            });
            const passageQuoteCursor = { sourcePhraseCursor: 0 };

            const staticTranslationKa = (item.translationKa || "").trim();
            const resolvedTranslationKa =
              staticTranslationKa && /[\u10A0-\u10FF]/.test(staticTranslationKa)
                ? safeSanitizeKa(staticTranslationKa)
                : liveTranslationsKa[item.id] || "";
            const isTranslating = Boolean(translatingIds[item.id]);
            const hasTranslationError = Boolean(translationErrors[item.id]);
            const explanationKaText = (item.explanationKa || "").trim()
              ? safeSanitizeKa(item.explanationKa || "")
              : "";

            const ttsPassageId = `chav-tts:${dafKey}:${item.id}`;
            const isThisAudioCurrent =
              isChavrutaAudioActive && audioSnapshot.currentPassage?.id === ttsPassageId;
            const isThisAudioPlaying = isThisAudioCurrent && audioSnapshot.status === "playing";
            const activeHeAudio = isThisAudioCurrent && audioSnapshot.activeLanguage === "he";
            const activeKaAudio = isThisAudioCurrent && audioSnapshot.activeLanguage === "ka";

            return (
              <article
                key={item.id}
                ref={(el) => {
                  if (el) {
                    passageRefs.current.set(item.id, el);
                  } else {
                    passageRefs.current.delete(item.id);
                  }
                }}
                data-chavruta-passage-id={item.id}
                data-active={isActiveAnchor ? "true" : "false"}
                onPointerDownCapture={() => {
                  if (activePassageStateId !== item.id) {
                    setActivePassageStateId(item.id);
                  }
                }}
                onFocusCapture={() => {
                  if (activePassageStateId !== item.id) {
                    setActivePassageStateId(item.id);
                  }
                }}
                className={`rounded-xl border transition-colors min-w-0 ${cardSurface} ${
                  isThisAudioCurrent || isActiveAnchor
                    ? isDark
                      ? "ring-1 ring-[#F5B951]/70 border-[#F5B951]/60"
                      : "ring-1 ring-[#8B4D18]/60 border-[#8B4D18]/55"
                    : ""
                }`}
              >
                {/* Passage Accordion Header — Full-width RTL title row above compact recessed crystal control bar */}
                <div
                  data-chavruta-card-header="true"
                  className={`flex flex-col gap-1.5 px-3 py-2 min-w-0 ${
                    isExpanded ? `border-b ${hairlineRule}` : ""
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => handleTogglePassage(item.id)}
                    className="w-full min-w-0 text-right cursor-pointer py-0.5 rounded-md focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C69E4B]/70"
                  >
                    <div
                      dir="rtl"
                      lang="he"
                      style={{
                        ...HEBREW_SERIF_STYLE,
                        fontSize: `${headingSizePx}px`,
                      }}
                      className={`font-bold leading-snug break-words ${accentText}`}
                    >
                      {item.dibburHamatchil || `פירוש חברותא — קטע ${idx + 1}`}
                    </div>
                  </button>

                  <div
                    data-chavruta-action-bar="true"
                    className={`w-full min-w-0 flex items-center justify-end gap-1 flex-wrap rounded-xl px-1 py-0.5 border ${
                      isDark
                        ? "bg-gradient-to-b from-[#0E0A07]/92 to-[#1D150F]/82 border-[#C69E4B]/30 shadow-[inset_0_2px_5px_rgba(0,0,0,0.68),0_1px_0_rgba(245,185,81,0.12)]"
                        : "bg-gradient-to-b from-[#EFE3CA]/90 to-[#F9F2E4]/95 border-[#8B5A2B]/28 shadow-[inset_0_1px_4px_rgba(88,54,24,0.16),0_1px_0_rgba(255,255,255,0.75)]"
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`chavruta-passage-audio-he-${item.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePassageStateId(item.id);
                        setExpandedPassages((prev) => ({ ...prev, [item.id]: true }));
                        onHighlightSentence?.(item.id);
                        if (activeHeAudio) {
                          void sefariaTtsEngine.togglePlayPause();
                        } else {
                          startChavrutaAudio(idx, "paragraph", "original");
                        }
                      }}
                      aria-label={
                        activeHeAudio && isThisAudioPlaying
                          ? "ებრაული აუდიო პაუზა"
                          : "ამ მონაკვეთის ებრაულად წაკითხვა"
                      }
                      title="ამ მონაკვეთის ებრაული აუდიო"
                      className={`h-6 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        activeHeAudio
                          ? "bg-[#8B4D18] text-[#FAF5EB] border-[#C49A6C] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                          : isDark
                            ? "bg-[#221710]/90 border-[#C69E4B]/32 text-[#F5C77E] hover:bg-[#332318]"
                            : "bg-[#FFFBF2] border-[#8B5A2B]/28 text-[#7A3F10] hover:bg-[#EFE2C8]"
                      }`}
                    >
                      {activeHeAudio && isThisAudioPlaying ? (
                        <Pause className="w-2.5 h-2.5 shrink-0" />
                      ) : (
                        <Volume2 className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span>ებრ.</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`chavruta-passage-audio-ka-${item.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePassageStateId(item.id);
                        setExpandedPassages((prev) => ({ ...prev, [item.id]: true }));
                        setShowGeorgian(true);
                        onHighlightSentence?.(item.id);
                        if (activeKaAudio) {
                          void sefariaTtsEngine.togglePlayPause();
                        } else {
                          startChavrutaAudio(idx, "paragraph", "ka");
                        }
                      }}
                      aria-label={
                        activeKaAudio && isThisAudioPlaying
                          ? "ქართული აუდიო პაუზა"
                          : "ამ მონაკვეთის ქართულად წაკითხვა"
                      }
                      title="ამ მონაკვეთის ქართული აუდიო"
                      className={`h-6 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        activeKaAudio
                          ? "bg-[#0F5A48] text-[#F0FDFA] border-[#5EEAD4]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                          : isDark
                            ? "bg-[#142521]/90 border-[#5EEAD4]/32 text-[#7CEAD8] hover:bg-[#1C332E]"
                            : "bg-[#F0FDF9] border-[#0F766E]/28 text-[#0F6B64] hover:bg-[#D2F7EC]"
                      }`}
                    >
                      {activeKaAudio && isThisAudioPlaying ? (
                        <Pause className="w-2.5 h-2.5 shrink-0" />
                      ) : (
                        <Volume2 className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span>ქარ.</span>
                    </button>

                    {onHighlightSentence && (
                      <button
                        type="button"
                        data-testid={`chavruta-sync-daf-${item.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFocusPassageOnDaf(item.id);
                        }}
                        aria-label="დაფზე მონიშვნა"
                        title="შესაბამისი ადგილის მონიშვნა ვილნის დაფზე"
                        className={`h-6 w-6 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                          isActiveAnchor
                            ? "bg-[#8B4D18] text-[#FAF5EB] border-[#C49A6C]"
                            : isDark
                              ? "bg-[#221710]/90 border-[#C69E4B]/28 text-[#E8D8C3] hover:bg-[#332318]"
                              : "bg-[#FFFBF2] border-[#8B5A2B]/25 text-[#4A2E1B] hover:bg-[#EFE2C8]"
                        }`}
                      >
                        <Crosshair className="w-3 h-3" />
                      </button>
                    )}

                    {hasFootnotes && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedFootnotes((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }));
                        }}
                        className={`h-6 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                          footnotesOpen
                            ? isDark
                              ? "bg-[#38271B] border-[#C69E4B]/55 text-[#F5B951]"
                              : "bg-[#E7D5B4] border-[#8B5A2B]/42 text-[#4A2E1B]"
                            : isDark
                              ? "bg-[#221710]/90 border-[#C69E4B]/28 text-[#D6C2A5] hover:bg-[#332318]"
                              : "bg-[#FFFBF2] border-[#8B5A2B]/25 text-[#5E432C] hover:bg-[#EFE2C8]"
                        }`}
                        title="שוליים והערות"
                      >
                        הערות ({footnotes.length})
                      </button>
                    )}

                    {onOpenFullscreen && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFullscreen(item);
                        }}
                        aria-label="მთელ ეკრანზე გახსნა"
                        title="მთელ ეკრანზე გახსნა"
                        className={`h-6 w-6 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                          isDark
                            ? "bg-[#221710]/90 border-[#C69E4B]/28 text-[#E8D8C3] hover:bg-[#332318]"
                            : "bg-[#FFFBF2] border-[#8B5A2B]/25 text-[#4A2E1B] hover:bg-[#EFE2C8]"
                        }`}
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePassage(item.id);
                      }}
                      aria-label={isExpanded ? "ჩაკეცვა" : "გაშლა"}
                      className={`h-6 w-6 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                        isDark
                          ? "bg-[#221710]/90 border-[#C69E4B]/28 text-[#E8D8C3] hover:bg-[#332318]"
                          : "bg-[#FFFBF2] border-[#8B5A2B]/25 text-[#4A2E1B] hover:bg-[#EFE2C8]"
                      }`}
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Passage Expandable Content */}
                {isExpanded && (
                  <div
                    className="p-3.5 sm:p-4 space-y-3 min-w-0"
                    onClick={() => {
                      if (activePassageStateId !== item.id) {
                        setActivePassageStateId(item.id);
                        onHighlightSentence?.(item.id);
                      }
                    }}
                  >
                    {variant === "side-by-side" && sourceSnippetHe ? (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 min-w-0">
                        {/* Talmud Source Phrase (Placed visually on Right in desktop RTL flow) */}
                        <div
                          role={onHighlightSentence ? "button" : undefined}
                          tabIndex={onHighlightSentence ? 0 : undefined}
                          data-chavruta-quote-sync={item.id}
                          title={onHighlightSentence ? "შესაბამისი ადგილის მონიშვნა დაფზე" : undefined}
                          onClick={(e) => {
                            if (!onHighlightSentence) return;
                            e.stopPropagation();
                            handleFocusPassageOnDaf(item.id);
                          }}
                          onKeyDown={(e) => {
                            if (!onHighlightSentence) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              handleFocusPassageOnDaf(item.id);
                            }
                          }}
                          className={`lg:col-span-5 lg:order-2 rounded-xl border p-3 space-y-1.5 min-w-0 transition-colors ${subSurface} ${
                            onHighlightSentence
                              ? "cursor-pointer hover:border-[#8B4D18]/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B4D18]/50"
                              : ""
                          }`}
                        >
                          <div
                            dir="rtl"
                            lang="he"
                            className={`text-[11px] font-bold tracking-wide pb-1 border-b flex items-center justify-between gap-2 ${hairlineRule} ${mutedText}`}
                          >
                            <span>{item.chavrutaSection === "mishnah" ? "מתניתין" : "גמרא על אתר"}</span>
                            {onHighlightSentence && <Crosshair className="w-3 h-3 opacity-70 shrink-0" />}
                          </div>
                          <p
                            dir="rtl"
                            lang="he"
                            style={{
                              ...HEBREW_SERIF_STYLE,
                              fontSize: `${bodySizePx}px`,
                            }}
                            className="leading-[1.85] text-right font-medium break-words"
                          >
                            {sourceSnippetHe}
                          </p>
                        </div>

                        {/* Perush Chavruta Flowing Hebrew Prose + Inline Footnotes */}
                        <div className="lg:col-span-7 lg:order-1 space-y-2.5 min-w-0">
                          <div
                            dir="rtl"
                            lang="he"
                            className={`text-[11px] font-bold tracking-wide pb-1 border-b ${hairlineRule} ${accentText}`}
                          >
                            פירוש חברותא
                          </div>
                          {paragraphs.map((p, pIdx) => (
                            <p
                              key={pIdx}
                              dir="rtl"
                              lang="he"
                              style={{
                                ...HEBREW_SERIF_STYLE,
                                fontSize: `${bodySizePx}px`,
                              }}
                              className="leading-[1.8] text-right break-words"
                            >
                              {renderParagraph(
                                p,
                                item.id,
                                footnotes,
                                preparedQuoteSources,
                                passageQuoteCursor,
                                paragraphs.length === 1
                                  ? {
                                      activeHeAudio,
                                      isPlaying: isThisAudioPlaying,
                                      activeWordIndex: audioSnapshot.activeWordIndex,
                                      activeSentenceIndex: audioSnapshot.activeSentenceIndex,
                                      spokenText: audioSnapshot.spokenText,
                                    }
                                  : undefined
                              )}
                            </p>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 min-w-0">
                        {sourceSnippetHe && (
                          <div
                            role={onHighlightSentence ? "button" : undefined}
                            tabIndex={onHighlightSentence ? 0 : undefined}
                            data-chavruta-quote-sync={item.id}
                            title={onHighlightSentence ? "შესაბამისი ადგილის მონიშვნა დაფზე" : undefined}
                            onClick={(e) => {
                              if (!onHighlightSentence) return;
                              e.stopPropagation();
                              handleFocusPassageOnDaf(item.id);
                            }}
                            onKeyDown={(e) => {
                              if (!onHighlightSentence) return;
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                handleFocusPassageOnDaf(item.id);
                              }
                            }}
                            dir="rtl"
                            lang="he"
                            style={{
                              ...HEBREW_SERIF_STYLE,
                              fontSize: `${snippetSizePx}px`,
                            }}
                            className={`rounded-lg border px-3 py-2 leading-relaxed transition-colors ${subSurface} ${
                              onHighlightSentence
                                ? "cursor-pointer hover:border-[#8B4D18]/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B4D18]/50"
                                : ""
                            }`}
                          >
                            <span className={`font-bold ml-1.5 ${mutedText}`}>לשון הגמרא:</span>
                            <span>{sourceSnippetHe}</span>
                            {onHighlightSentence && (
                              <Crosshair className="inline-block w-3 h-3 mr-1.5 opacity-65 align-middle" />
                            )}
                          </div>
                        )}

                        {paragraphs.map((p, pIdx) => (
                          <p
                            key={pIdx}
                            dir="rtl"
                            lang="he"
                            style={{
                              ...HEBREW_SERIF_STYLE,
                              fontSize: `${bodySizePx}px`,
                            }}
                            className="leading-[1.8] text-right break-words"
                          >
                            {renderParagraph(
                              p,
                              item.id,
                              footnotes,
                              preparedQuoteSources,
                              passageQuoteCursor,
                              paragraphs.length === 1
                                ? {
                                    activeHeAudio,
                                    isPlaying: isThisAudioPlaying,
                                    activeWordIndex: audioSnapshot.activeWordIndex,
                                    activeSentenceIndex: audioSnapshot.activeSentenceIndex,
                                    spokenText: audioSnapshot.spokenText,
                                  }
                                : undefined
                            )}
                          </p>
                        ))}
                      </div>
                    )}

                    {/* Collapsible Footnotes & Annotations Block */}
                    {hasFootnotes && (
                      <div className={`pt-2 border-t ${hairlineRule}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedFootnotes((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }));
                          }}
                          aria-expanded={footnotesOpen}
                          className={`text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${accentText} hover:underline`}
                        >
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span dir="rtl" lang="he" style={HEBREW_SERIF_STYLE}>
                            הערות וציונים ({footnotes.length})
                          </span>
                          {footnotesOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {footnotesOpen && (
                          <ol data-chavruta-footnotes-list={item.id} className="mt-2.5 space-y-2">
                            {footnotes.map((fn) => {
                              const isHighlighted =
                                activeFootnote?.itemId === item.id &&
                                activeFootnote?.marker === fn.marker;
                              const fnKey = `${item.id}:${fn.marker}`;
                              const fnKa =
                                (fn.translationKa && /[\u10A0-\u10FF]/.test(fn.translationKa)
                                  ? safeSanitizeKa(fn.translationKa)
                                  : liveFootnoteKa[fnKey]) || "";
                              return (
                                <li
                                  key={fn.marker}
                                  ref={(el) => {
                                    if (el) {
                                      footnoteRefs.current.set(fnKey, el);
                                    } else {
                                      footnoteRefs.current.delete(fnKey);
                                    }
                                  }}
                                  data-chavruta-footnote-item={fnKey}
                                  data-highlighted={isHighlighted ? "true" : "false"}
                                  className={`rounded-lg border px-3 py-2 text-xs transition-colors space-y-1 ${
                                    isHighlighted
                                      ? isDark
                                        ? "bg-[#342316] border-[#F5B951]/70 text-[#FAF5EB]"
                                        : "bg-[#F5E7CC] border-[#8B4D18]/70 text-[#22170E]"
                                      : subSurface
                                  }`}
                                >
                                  <div
                                    dir="rtl"
                                    lang="he"
                                    style={{
                                      ...HEBREW_SERIF_STYLE,
                                      fontSize: `${footnoteHeSizePx}px`,
                                    }}
                                    className="leading-relaxed text-right"
                                  >
                                    <span className={`font-bold ml-1.5 ${accentText}`}>
                                      [{fn.marker}]
                                    </span>
                                    {fn.labelHe && (
                                      <span className="font-bold ml-1.5">{fn.labelHe}:</span>
                                    )}
                                    <span>{fn.textHe}</span>
                                  </div>
                                  {showGeorgian && fnKa && (
                                    <div
                                      dir="ltr"
                                      lang="ka"
                                      style={{ fontSize: `${footnoteKaSizePx}px` }}
                                      className={`leading-relaxed pt-1 border-t ${hairlineRule} ${mutedText}`}
                                    >
                                      {fnKa}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    )}

                    {/* Georgian Translation (Curated OR Live On-Demand Translation + TTS Word Highlighting + Dedicated Georgian Audio) */}
                    {showGeorgian && (
                      <div
                        data-chavruta-georgian-box={item.id}
                        dir="ltr"
                        lang="ka"
                        style={{ fontSize: `${kaSizePx}px` }}
                        className={`pt-2.5 border-t space-y-1.5 leading-relaxed ${hairlineRule}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10.5px] font-bold ${mutedText}`}>
                            ქართული თარგმანი:
                          </span>
                          <button
                            type="button"
                            data-testid={`chavruta-box-audio-ka-${item.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActivePassageStateId(item.id);
                              onHighlightSentence?.(item.id);
                              if (activeKaAudio) {
                                void sefariaTtsEngine.togglePlayPause();
                              } else {
                                startChavrutaAudio(idx, "paragraph", "ka");
                              }
                            }}
                            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              activeKaAudio
                                ? "bg-[#0F5A48] border-[#5EEAD4]/60 text-[#F0FDFA]"
                                : isDark
                                  ? "bg-[#172824] border-[#5EEAD4]/30 text-[#5EEAD4] hover:bg-[#1E3530]"
                                  : "bg-[#F0FDF9] border-[#0F766E]/30 text-[#0F766E] hover:bg-[#CCFBF1]"
                            }`}
                            title="ქართული თარგმანის აუდიო წაკითხვა"
                          >
                            {activeKaAudio && isThisAudioPlaying ? (
                              <Pause className="w-3 h-3 shrink-0" />
                            ) : (
                              <Volume2 className="w-3 h-3 shrink-0" />
                            )}
                            <span>{activeKaAudio && isThisAudioPlaying ? "პაუზა" : "ქარ. აუდიო"}</span>
                          </button>
                        </div>

                        {resolvedTranslationKa ? (
                          <p className="font-medium leading-[1.65]">
                            <SefariaAudioHighlightText
                              text={resolvedTranslationKa}
                              lang="ka"
                              active={activeKaAudio}
                              isPlaying={isThisAudioPlaying}
                              activeWordIndex={audioSnapshot.activeWordIndex}
                              activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                              highlightWord={audioSettings.highlightWord}
                              highlightSentence={audioSettings.highlightSentence}
                              autoScroll={audioSettings.autoScroll}
                              spokenText={audioSnapshot.spokenText}
                              isDarkTheme={isDark}
                            />
                          </p>
                        ) : isTranslating ? (
                          <div className={`inline-flex items-center gap-1.5 text-[11px] ${mutedText}`}>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#B45309] dark:text-[#F5B951]" />
                            <span>ითარგმნება ქართულად...</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[11px] ${mutedText}`}>
                              {hasTranslationError
                                ? "ქართული თარგმანი ამ მომენტში ვერ ჩაიტვირთა."
                                : "ქართული თარგმანი მზადდება..."}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void translatePassageKa(item, true);
                              }}
                              className={`px-2 py-1 rounded-md border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                isDark
                                  ? "bg-[#1D130D] border-[#C49A6C]/35 text-[#F5B951]"
                                  : "bg-[#FBF7F0] border-[#8B5A2B]/35 text-[#8B4D18]"
                              }`}
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>თარგმნა</span>
                            </button>
                          </div>
                        )}
                        {explanationKaText && (
                          <p
                            style={{ fontSize: `${footnoteKaSizePx}px` }}
                            className={`${mutedText}`}
                          >
                            {explanationKaText}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const PerushChavrutaWindowHeader: React.FC<PerushChavrutaWindowHeaderProps> = ({
  tractateNameHe,
  tractateNameKa,
  dafId,
  dafMarkHe,
  sourceLabelHe,
  isSplitView = false,
  onToggleSplitView,
  onToggleMinimize,
  onClose,
  isDark,
}) => (
  <div
    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0 min-w-0 max-w-full ${
      isDark ? "border-[#C49A6C]/25 bg-[#1D130D]" : "border-[#8B5A2B]/25 bg-[#F2E9D6]"
    }`}
  >
    <div className="flex items-center gap-2 min-w-0 flex-1">
      <BookOpen className="w-4 h-4 text-[#8B4D18] dark:text-[#F5B951] shrink-0" />
      <div className="min-w-0">
        <div
          dir="rtl"
          lang="he"
          style={HEBREW_SERIF_STYLE}
          className="font-bold text-sm sm:text-base truncate"
        >
          פירוש חברותא • {tractateNameHe} {dafMarkHe || dafId}
        </div>
        <div className="text-[10.5px] opacity-75 truncate">
          {tractateNameKa} {dafId}
          {isSplitView
            ? " — გვერდიგვერდ რეჟიმი"
            : sourceLabelHe
              ? ` — ${sourceLabelHe}`
              : " — ვილნის სკანის გვერდითი კომენტარი"}
        </div>
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0 max-w-full">
      {onToggleSplitView && (
        <button
          type="button"
          data-testid="chavruta-split-view-toggle"
          aria-pressed={isSplitView}
          onClick={onToggleSplitView}
          title="გვერდიგვერდ — ვილნის დაფთან ერთად სპლიტ-ხედში ჩვენება"
          className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
            isSplitView
              ? "bg-[#8B4D18] text-[#FAF5EB] border-[#C49A6C]"
              : isDark
                ? "bg-[#251B14] border-[#C49A6C]/30 hover:bg-[#342419] text-[#F5B951]"
                : "bg-[#FFFDF8] border-[#8B5A2B]/30 hover:bg-[#E7D8BD] text-[#4A2E1B]"
          }`}
        >
          <Columns3 className="w-3.5 h-3.5 shrink-0" />
          <span>გვერდიგვერდ</span>
        </button>
      )}

      {onToggleMinimize && (
        <button
          type="button"
          data-testid="chavruta-minimize-toggle"
          onClick={onToggleMinimize}
          aria-label="חברותא ჩაკეცვა"
          title="ფანჯრის ჩაკეცვა"
          className={`min-h-[32px] min-w-[32px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
            isDark
              ? "bg-[#251B14] border-[#C49A6C]/30 hover:bg-[#342419] text-[#FAF5EB]"
              : "bg-[#FFFDF8] border-[#8B5A2B]/30 hover:bg-[#E7D8BD] text-[#22170E]"
          }`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      )}

      <button
        type="button"
        data-testid="chavruta-close-btn"
        onClick={onClose}
        aria-label="חברותא დახურვა"
        title="დახურვა"
        className={`min-h-[32px] min-w-[32px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
          isDark
            ? "bg-[#251B14] border-[#C49A6C]/30 hover:bg-[#342419] text-[#FAF5EB]"
            : "bg-[#FFFDF8] border-[#8B5A2B]/30 hover:bg-[#E7D8BD] text-[#22170E]"
        }`}
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  </div>
);

export const PerushChavrutaDrawer: React.FC<PerushChavrutaDrawerProps> = ({
  open,
  onClose,
  isSplitView = false,
  onToggleSplitView,
  isMinimized = false,
  onToggleMinimize,
  isLoading = false,
  sourceLabelHe,
  tractateId,
  dafId,
  tractateNameHe,
  tractateNameKa,
  dafMarkHe,
  gemaraSentences = [],
  chavrutaItems,
  hasAuthenticDataset = false,
  headerNoteHe,
  isDark,
  fontScaleRatio: _ignoredDafFontScaleRatio = 1,
  activePassageId = null,
  anchorSyncSeq = 0,
  activeDafAnchorQueryHe = "",
  activeDafAnchorSection,
  onHighlightSentence,
  onOpenFullscreen,
}) => {
  useEffect(() => {
    if (!open || isMinimized || isSplitView || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isMinimized, isSplitView, onClose]);

  if (!open || typeof document === "undefined") return null;

  // Minimized non-blocking pill bar sitting cleanly above the bottom dock
  if (isMinimized) {
    return createPortal(
      <div
        data-perush-chavruta-minimized="true"
        className={`fixed bottom-[82px] right-3 z-[260] flex items-center gap-2 rounded-xl border px-3 py-2 shadow-2xl pointer-events-auto ${
          isDark
            ? "bg-[#1D130D]/95 border-[#C49A6C]/45 text-[#F6EFE4]"
            : "bg-[#FFFDF8]/95 border-[#8B5A2B]/40 text-[#22170E]"
        }`}
      >
        <BookOpen className="w-4 h-4 text-[#8B4D18] dark:text-[#F5B951] shrink-0" />
        <button
          type="button"
          onClick={() => onToggleMinimize?.()}
          className="text-xs font-bold cursor-pointer hover:underline truncate max-w-[180px]"
          title="ფანჯრის გაშლა"
        >
          חברותא • {tractateNameKa} {dafId}
        </button>
        {onToggleMinimize && (
          <button
            type="button"
            data-testid="chavruta-restore-btn"
            onClick={onToggleMinimize}
            aria-label="חברותא გაშლა"
            title="გაშლა"
            className={`p-1 rounded-md border cursor-pointer transition-colors ${
              isDark
                ? "bg-[#251B14] border-[#C49A6C]/30 hover:bg-[#342419] text-[#F5B951]"
                : "bg-[#F5EEDB] border-[#8B5A2B]/30 hover:bg-[#E7D8BD] text-[#4A2E1B]"
            }`}
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          data-testid="chavruta-minimized-close-btn"
          onClick={onClose}
          aria-label="חברותא დახურვა"
          title="დახურვა"
          className={`p-1 rounded-md border cursor-pointer transition-colors ${
            isDark
              ? "bg-[#251B14] border-[#C49A6C]/30 hover:bg-[#342419] text-[#FAF5EB]"
              : "bg-[#F5EEDB] border-[#8B5A2B]/30 hover:bg-[#E7D8BD] text-[#22170E]"
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>,
      document.body
    );
  }

  // Split View is rendered directly inline alongside the Vilna scan inside ClassicTalmudDaf
  if (isSplitView) {
    return null;
  }

  return createPortal(
    <div
      data-perush-chavruta-drawer="true"
      className="fixed inset-x-0 top-0 bottom-[76px] z-[260] flex justify-end pointer-events-auto"
    >
      {/* Subtle Backdrop (sits below z-[290] bottom dock so bottom dock stays clickable) */}
      <button
        type="button"
        aria-label="დახურვა"
        onClick={onClose}
        className="fixed inset-x-0 top-0 bottom-[76px] bg-black/40 backdrop-blur-[1.5px] cursor-pointer"
      />

      {/* Right-side Slide-over Editorial Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="פירוש חברותא"
        className={`relative z-10 w-full max-w-[540px] h-full flex flex-col border-l shadow-2xl ${
          isDark
            ? "bg-[#17100B] border-[#C49A6C]/30 text-[#F6EFE4]"
            : "bg-[#FBF7F0] border-[#8B5A2B]/30 text-[#22170E]"
        }`}
      >
        <PerushChavrutaWindowHeader
          tractateNameHe={tractateNameHe}
          tractateNameKa={tractateNameKa}
          dafId={dafId}
          dafMarkHe={dafMarkHe}
          sourceLabelHe={sourceLabelHe}
          isSplitView={isSplitView}
          onToggleSplitView={onToggleSplitView}
          onToggleMinimize={onToggleMinimize}
          onClose={onClose}
          isDark={isDark}
        />

        {/* Scrollable Commentary Body */}
        <div
          style={{ touchAction: "pan-y" }}
          className="flex-1 overflow-y-auto p-3.5 sm:p-4"
        >
          <PerushChavrutaPanel
            tractateId={tractateId}
            dafId={dafId}
            tractateNameHe={tractateNameHe}
            tractateNameKa={tractateNameKa}
            dafMarkHe={dafMarkHe}
            gemaraSentences={gemaraSentences}
            chavrutaItems={chavrutaItems}
            hasAuthenticDataset={hasAuthenticDataset}
            isLoading={isLoading}
            sourceLabelHe={sourceLabelHe}
            headerNoteHe={headerNoteHe}
            variant="cards"
            isDark={isDark}
            fontScaleRatio={1}
            compact
            activePassageId={activePassageId}
            anchorSyncSeq={anchorSyncSeq}
            activeDafAnchorQueryHe={activeDafAnchorQueryHe}
            activeDafAnchorSection={activeDafAnchorSection}
            onHighlightSentence={onHighlightSentence}
            onOpenFullscreen={onOpenFullscreen}
          />
        </div>
      </aside>
    </div>,
    document.body
  );
};
