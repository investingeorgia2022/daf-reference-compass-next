// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Languages,
  Loader2,
  Pause,
  RotateCcw,
  ScrollText,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchSefariaLinks,
  fetchSefariaText,
  SefariaLinkItem,
  SefariaReaderPage,
  SefariaTextSegment,
  translateSefariaSegmentKa,
} from '../utils/sefariaGeorgianApi';
import {
  hasGeorgianScript,
  localizeRefKa,
  stripHebrewNikud,
} from '../utils/sefariaGeorgianCatalog';
import { getCachedGeorgianTranslation } from '../utils/sefariaGeorgianStorage';
import { sefariaTtsEngine, SefariaTtsSnapshot } from '../utils/sefariaTtsEngine';
import {
  DEFAULT_SHEET_CLOSE_THRESHOLD,
  DEFAULT_SHEET_MAX_RATIO,
  DEFAULT_SHEET_MIN_RATIO,
  DEFAULT_SHEET_SNAP_POINTS,
  SMOOTH_SHEET_DRAG_TRANSITION,
  SMOOTH_SHEET_SETTLE_TRANSITION,
  SheetResizeHandle,
  cycleResizableSheetSnap,
  resolveResizableSheetSnap,
  stepResizableSheetSnap,
  useResizableSheet,
} from './useResizableSheet';

export interface DafSefariaVilnaJump {
  tractateId: string;
  dafId: string;
  citeHe: string;
  onJumpVilna?: () => void;
}

export interface DafSefariaDrawerRequest {
  ref: string;
  titleKa?: string;
  titleHe?: string;
  sourceKindLabelKa?: string;
  contextSnippetHe?: string;
  commentaryFilter?: 'all' | 'Commentary' | 'Talmud' | 'Halakhah' | 'Tanakh';
  /** Restrict linked source results to a named Sefaria commentator (e.g. Rashi or Tosafot). */
  commentatorFilter?: 'Rashi' | 'Tosafot';
  vilnaJump?: DafSefariaVilnaJump;
  /** Source origin ('chavruta-live' | 'daf'); both open as a half-height resizable bottom sheet keeping the daf interactive. */
  origin?: 'chavruta-live' | 'daf';
}

export const SEFARIA_SHEET_SNAP_POINTS = DEFAULT_SHEET_SNAP_POINTS;
export const SEFARIA_SHEET_DEFAULT_RATIO = 0.5;
export const SEFARIA_SHEET_CLOSE_THRESHOLD = DEFAULT_SHEET_CLOSE_THRESHOLD;
export const SEFARIA_SHEET_MIN_RATIO = DEFAULT_SHEET_MIN_RATIO;
export const SEFARIA_SHEET_MAX_RATIO = DEFAULT_SHEET_MAX_RATIO;

export function filterSefariaCommentaryByAuthor<T extends Pick<SefariaLinkItem, 'commentatorEn'>>(
  items: T[],
  commentator?: 'Rashi' | 'Tosafot'
): T[] {
  if (!commentator) return items;
  const requested = commentator.toLowerCase();
  return items.filter((item) => {
    const actual = String(item.commentatorEn || '').toLowerCase();
    return actual === requested || actual.startsWith(`${requested} `);
  });
}

/**
 * Resolves the final snap ratio (or 'close') after a drag release or flick gesture.
 */
export function resolveSefariaSheetSnap(
  currentRatio: number,
  velocityYPerMs = 0
): number | 'close' {
  return resolveResizableSheetSnap(
    currentRatio,
    velocityYPerMs,
    SEFARIA_SHEET_SNAP_POINTS,
    SEFARIA_SHEET_CLOSE_THRESHOLD
  );
}

/**
 * Cycles sheet height on handle tap: 50% -> 96% -> 30% -> 50%.
 */
export function cycleSefariaSheetSnap(currentRatio: number): number {
  return cycleResizableSheetSnap(currentRatio, SEFARIA_SHEET_SNAP_POINTS);
}

/**
 * Steps sheet height up or down by one snap point for keyboard control.
 */
export function stepSefariaSheetSnap(currentRatio: number, direction: 'up' | 'down'): number {
  return stepResizableSheetSnap(currentRatio, direction, SEFARIA_SHEET_SNAP_POINTS);
}

export const DAF_SEFARIA_DRAWER_EVENT = 'talmud-open-sefaria-drawer';
export const DAF_SEFARIA_FULL_EVENT = 'talmud-open-sefaria-full';
export const DAF_SEFARIA_DRAWER_STATUS_EVENT = 'talmud-sefaria-drawer-status';

export interface DafSefariaDrawerStatusDetail {
  ref: string;
  status: 'loaded' | 'error';
  error?: string;
}

const SEFARIA_TRACTATE_TITLE_OVERRIDES: Record<string, string> = {
  berakhot: 'Berakhot',
  shabbat: 'Shabbat',
  eruvin: 'Eruvin',
  pesachim: 'Pesachim',
  shekalim: 'Shekalim',
  yoma: 'Yoma',
  sukkah: 'Sukkah',
  beitzah: 'Beitzah',
  rosh_hashanah: 'Rosh Hashanah',
  taanit: 'Taanit',
  taanis: 'Taanit',
  megillah: 'Megillah',
  moed_katan: 'Moed Katan',
  chagigah: 'Chagigah',
  yevamot: 'Yevamot',
  ketubot: 'Ketubot',
  nedarim: 'Nedarim',
  nazir: 'Nazir',
  sotah: 'Sotah',
  gittin: 'Gittin',
  kiddushin: 'Kiddushin',
  bava_kamma: 'Bava Kamma',
  bava_metzia: 'Bava Metzia',
  bava_batra: 'Bava Batra',
  sanhedrin: 'Sanhedrin',
  makkot: 'Makkot',
  shevuot: 'Shevuot',
  avodah_zarah: 'Avodah Zarah',
  horayot: 'Horayot',
  zevachim: 'Zevachim',
  menachot: 'Menachot',
  chullin: 'Chullin',
  bekhorot: 'Bekhorot',
  arakhin: 'Arakhin',
  temurah: 'Temurah',
  keritot: 'Keritot',
  meilah: 'Meilah',
  tamid: 'Tamid',
  niddah: 'Niddah',
};

export function buildTalmudSefariaRef(tractateId: string, dafId: string): string {
  const key = (tractateId || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const title =
    SEFARIA_TRACTATE_TITLE_OVERRIDES[key] ||
    (tractateId || '')
      .trim()
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  const cleanDaf = (dafId || '').trim().toLowerCase();
  return cleanDaf ? `${title} ${cleanDaf}` : title;
}

export function dispatchOpenDafSefariaDrawer(detail: DafSefariaDrawerRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<DafSefariaDrawerRequest>(DAF_SEFARIA_DRAWER_EVENT, { detail }));
}

export function dispatchOpenFullSefariaRef(ref: string, returnLabelKa?: string): void {
  if (typeof window === 'undefined' || !ref.trim()) return;
  window.dispatchEvent(
    new CustomEvent<{ ref: string; returnLabelKa?: string }>(DAF_SEFARIA_FULL_EVENT, {
      detail: { ref: ref.trim(), returnLabelKa },
    })
  );
}

function tokenizeHebrewForMatch(text?: string): string[] {
  if (!text) return [];
  return stripHebrewNikud(text)
    .replace(/["״׳'.,:;!?()[\]{}\-–—]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

export function findBestMatchingSegmentIndex(
  segments: SefariaTextSegment[],
  snippetHe?: string
): number {
  if (!segments.length) return 0;
  const needle = tokenizeHebrewForMatch(snippetHe);
  if (needle.length === 0) return 0;
  const needleSet = new Set(needle.slice(0, 14));
  let bestIdx = 0;
  let bestScore = 0;

  for (let i = 0; i < segments.length; i += 1) {
    const segTokens = tokenizeHebrewForMatch(segments[i]?.hebrewText);
    if (segTokens.length === 0) continue;
    const segSet = new Set(segTokens);
    let hits = 0;
    for (const tok of needleSet) {
      if (segSet.has(tok)) hits += 1;
    }
    const score = hits / Math.max(1, needleSet.size) + hits * 0.05;
    if (hits >= 1 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface DafSefariaSlideUpDrawerProps {
  request: DafSefariaDrawerRequest | null;
  isDark: boolean;
  isChavrutaOpen?: boolean;
  onClose: () => void;
  onOpenFullSefaria: (ref: string) => void;
  onJumpToVilnaDaf?: (jump: DafSefariaVilnaJump) => void;
  onAnalyzeCommentary?: (item: SefariaLinkItem) => void;
}

const LINK_FILTER_TABS: Array<{ id: 'all' | 'Commentary' | 'Talmud' | 'Halakhah' | 'Tanakh'; label: string }> = [
  { id: 'all', label: 'ყველა' },
  { id: 'Commentary', label: 'კომენტარები' },
  { id: 'Talmud', label: 'თალმუდი' },
  { id: 'Halakhah', label: 'ჰალახა' },
  { id: 'Tanakh', label: 'თანახი' },
];

export const DafSefariaSlideUpDrawer: React.FC<DafSefariaSlideUpDrawerProps> = ({
  request,
  isDark,
  isChavrutaOpen = false,
  onClose,
  onOpenFullSefaria,
  onJumpToVilnaDaf,
  onAnalyzeCommentary,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [navStack, setNavStack] = useState<DafSefariaDrawerRequest[]>([]);
  const activeReq = navStack.length > 0 ? navStack[navStack.length - 1] : request;
  const [chavrutaDockLayout, setChavrutaDockLayout] = useState<{
    mode: 'none' | 'beside' | 'floating-safe';
    widthPx?: number;
  }>({ mode: 'none' });

  const [page, setPage] = useState<SefariaReaderPage | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedSegIdx, setSelectedSegIdx] = useState(0);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [translatingRefs, setTranslatingRefs] = useState<Record<string, boolean>>({});
  const [translationErrorRef, setTranslationErrorRef] = useState<string | null>(null);

  const [links, setLinks] = useState<SefariaLinkItem[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [linkFilter, setLinkFilter] = useState<'all' | 'Commentary' | 'Talmud' | 'Halakhah' | 'Tanakh'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEnglishRefs, setExpandedEnglishRefs] = useState<Set<string>>(() => new Set());
  const [comparisonRefs, setComparisonRefs] = useState<string[]>([]);
  const [audioSnap, setAudioSnap] = useState<SefariaTtsSnapshot>(() =>
    sefariaTtsEngine.getSnapshot()
  );

  // Resizable half-height bottom-sheet state (active for both daf & Chavruta Live origins)
  const isResizableSheetMode = Boolean(request);
  const sheetOpenKey = isResizableSheetMode ? 'open' : 'closed';
  const resizableSheet = useResizableSheet({
    snapPoints: SEFARIA_SHEET_SNAP_POINTS,
    defaultRatio: SEFARIA_SHEET_DEFAULT_RATIO,
    closeThreshold: SEFARIA_SHEET_CLOSE_THRESHOLD,
    minRatio: SEFARIA_SHEET_MIN_RATIO,
    maxRatio: SEFARIA_SHEET_MAX_RATIO,
    onClose,
    resetKey: sheetOpenKey,
    enabled: isResizableSheetMode,
  });

  // Reset internal stack when a brand-new external request arrives.
  // Height resets to 50% only on fresh open; preserves user-adjusted height when switching refs while open.
  useEffect(() => {
    setNavStack([]);
    setLinkFilter(request?.commentaryFilter || 'all');
  }, [request]);

  // Subscribe to shared TTS snapshot for play/pause feedback
  useEffect(() => {
    return sefariaTtsEngine.subscribe((snap) => setAudioSnap(snap));
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, onClose]);

  // Measure active Chavruta panel geometry so Sefaria opens side-by-side without overlapping it
  useEffect(() => {
    if (!activeReq || typeof window === 'undefined') {
      setChavrutaDockLayout({ mode: 'none' });
      return;
    }

    const measure = () => {
      const vw = window.innerWidth;
      const root = document.documentElement;
      const panelActive = isChavrutaOpen || root.getAttribute('data-chavruta-active') === 'true';
      if (!panelActive || vw < 768) {
        setChavrutaDockLayout((prev) => (prev.mode === 'none' ? prev : { mode: 'none' }));
        return;
      }
      const isFloating = root.getAttribute('data-chavruta-floating') === 'true';
      if (isFloating) {
        const floatingEl = document.querySelector('[data-testid="chavruta-floating-window"]');
        const floatRect = floatingEl?.getBoundingClientRect();
        const safeRight =
          floatRect && floatRect.width > 0 ? Math.max(320, Math.floor(vw - floatRect.width - 28)) : Math.min(600, Math.floor(vw - 380));
        const widthPx = Math.max(320, Math.min(680, safeRight));
        setChavrutaDockLayout((prev) =>
          prev.mode === 'floating-safe' && prev.widthPx === widthPx
            ? prev
            : { mode: 'floating-safe', widthPx }
        );
        return;
      }
      const paneEl =
        document.querySelector('[data-ai-chavruta-split-pane="true"]') ||
        document.querySelector('[data-testid="chavruta-ai-panel"]');
      const rect = paneEl?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.left >= 260) {
        const widthPx = Math.max(260, Math.floor(rect.left - 8));
        setChavrutaDockLayout((prev) =>
          prev.mode === 'beside' && prev.widthPx === widthPx
            ? prev
            : { mode: 'beside', widthPx }
        );
      } else {
        setChavrutaDockLayout((prev) => (prev.mode === 'none' ? prev : { mode: 'none' }));
      }
    };

    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    window.addEventListener('resize', schedule);
    const paneEl =
      document.querySelector('[data-ai-chavruta-split-pane="true"]') ||
      document.querySelector('[data-testid="chavruta-ai-panel"]');
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (ro && paneEl) ro.observe(paneEl);
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(schedule)
        : null;
    if (mo) {
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-chavruta-active', 'data-chavruta-floating'],
      });
    }

    return () => {
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      mo?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [activeReq, isChavrutaOpen]);

  // Load Sefaria text whenever activeReq changes
  useEffect(() => {
    if (!activeReq?.ref) {
      setPage(null);
      return;
    }
    const controller = new AbortController();
    setLoadingPage(true);
    setPageError(null);
    setLinks([]);
    setTranslationErrorRef(null);

    fetchSefariaText(activeReq.ref, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        const hasSegments = Array.isArray(loaded.segments) && loaded.segments.length > 0;
        if (!hasSegments) {
          setPage(null);
          const missingMsg = 'წყარო ჩაშენებულ სეფარიაში ვერ მოიძებნა.';
          setPageError(missingMsg);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent<DafSefariaDrawerStatusDetail>(DAF_SEFARIA_DRAWER_STATUS_EVENT, {
                detail: { ref: activeReq.ref, status: 'error', error: missingMsg },
              })
            );
          }
          return;
        }
        setPage(loaded);
        const bestIdx = findBestMatchingSegmentIndex(loaded.segments, activeReq.contextSnippetHe);
        setSelectedSegIdx(bestIdx);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent<DafSefariaDrawerStatusDetail>(DAF_SEFARIA_DRAWER_STATUS_EVENT, {
              detail: { ref: activeReq.ref, status: 'loaded' },
            })
          );
        }

        // Pre-hydrate cached Georgian translations
        const cached: Record<string, string> = {};
        for (const seg of loaded.segments) {
          const hit = getCachedGeorgianTranslation(`sef:${seg.ref}`);
          if (hit) cached[seg.ref] = hit;
        }
        if (Object.keys(cached).length > 0) {
          setTranslations((prev) => ({ ...prev, ...cached }));
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const errorMsg =
          err instanceof Error ? err.message : 'სეფარიას ტექსტის ჩატვირთვა ვერ მოხერხდა.';
        setPageError(errorMsg);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent<DafSefariaDrawerStatusDetail>(DAF_SEFARIA_DRAWER_STATUS_EVENT, {
              detail: { ref: activeReq.ref, status: 'error', error: errorMsg },
            })
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPage(false);
      });

    return () => controller.abort();
  }, [activeReq?.ref, activeReq?.contextSnippetHe, reloadTick]);

  const activeSegment = useMemo(
    () => (page?.segments?.[selectedSegIdx] || page?.segments?.[0] || null),
    [page, selectedSegIdx]
  );

  // Auto-translate active segment into Georgian
  const translateRefText = useCallback(
    async (ref: string, hebrewText: string, englishText: string): Promise<string | null> => {
      const existing = translations[ref] || getCachedGeorgianTranslation(`sef:${ref}`);
      if (existing) {
        setTranslations((prev) => (prev[ref] ? prev : { ...prev, [ref]: existing }));
        return existing;
      }
      setTranslatingRefs((prev) => ({ ...prev, [ref]: true }));
      setTranslationErrorRef((prev) => (prev === ref ? null : prev));
      try {
        const ka = await translateSefariaSegmentKa(ref, hebrewText, englishText);
        if (ka && hasGeorgianScript(ka)) {
          setTranslations((prev) => ({ ...prev, [ref]: ka }));
          return ka;
        }
        setTranslationErrorRef(ref);
        return null;
      } catch {
        setTranslationErrorRef(ref);
        return null;
      } finally {
        setTranslatingRefs((prev) => ({ ...prev, [ref]: false }));
      }
    },
    [translations]
  );

  const autoTranslatedRef = useRef<string>('');
  useEffect(() => {
    if (!activeSegment?.ref) return;
    if (translations[activeSegment.ref]) return;
    if (autoTranslatedRef.current === activeSegment.ref) return;
    autoTranslatedRef.current = activeSegment.ref;
    void translateRefText(activeSegment.ref, activeSegment.hebrewText, activeSegment.englishText);
  }, [activeSegment, translations, translateRefText]);

  // Load linked commentaries for active segment
  useEffect(() => {
    if (!activeSegment?.ref) {
      setLinks([]);
      return;
    }
    const controller = new AbortController();
    setLinksLoading(true);
    setComparisonRefs([]);
    fetchSefariaLinks(activeSegment.ref, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setLinks(items);
        if (activeReq?.commentaryFilter && activeReq.commentaryFilter !== 'all') {
          const hasMatch = items.some((l) => l.category === activeReq.commentaryFilter);
          setLinkFilter(hasMatch ? activeReq.commentaryFilter : 'all');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLinks([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLinksLoading(false);
      });
    return () => controller.abort();
  }, [activeSegment?.ref, activeReq?.commentaryFilter]);

  const filteredLinks = useMemo(() => {
    const categoryMatches = linkFilter === 'all'
      ? links
      : links.filter((l) => l.category === linkFilter);
    return filterSefariaCommentaryByAuthor(categoryMatches, activeReq?.commentatorFilter);
  }, [links, linkFilter, activeReq?.commentatorFilter]);

  const comparisonItems = useMemo(
    () => comparisonRefs
      .map((ref) => filteredLinks.find((item) => item.ref === ref))
      .filter((item): item is SefariaLinkItem => Boolean(item && (item.hebrewText || item.englishText))),
    [comparisonRefs, filteredLinks]
  );

  const activeSegTranslation = activeSegment ? translations[activeSegment.ref] : '';
  const isPlayingCurrentSeg =
    Boolean(activeSegment) &&
    audioSnap.currentPassage?.ref === activeSegment?.ref &&
    (audioSnap.status === 'playing' || audioSnap.status === 'loading');

  const handlePlayGeorgianAudio = async () => {
    if (!activeSegment || !page) return;
    if (isPlayingCurrentSeg) {
      await sefariaTtsEngine.togglePlayPause();
      return;
    }
    let ka = translations[activeSegment.ref] || getCachedGeorgianTranslation(`sef:${activeSegment.ref}`);
    if (!ka) {
      ka =
        (await translateRefText(
          activeSegment.ref,
          activeSegment.hebrewText,
          activeSegment.englishText
        )) || '';
    }
    sefariaTtsEngine.setGeorgianTranslationResolver(async (p) =>
      translateRefText(p.ref, p.hebrewText, p.englishText)
    );
    await sefariaTtsEngine.startSession({
      queue: [
        {
          id: `drawer:${activeSegment.ref}`,
          ref: activeSegment.ref,
          heRef: activeSegment.heRef,
          bookTitleKa: page.bookTitleKa || localizeRefKa(activeSegment.ref).bookKa,
          sectionRef: page.sectionRef || activeReq?.ref || activeSegment.ref,
          labelKa: localizeRefKa(activeSegment.ref).fullKa || activeSegment.ref,
          hebrewText: activeSegment.hebrewText,
          georgianText: ka || undefined,
          englishText: activeSegment.englishText,
          sourceKind: 'verse',
        },
      ],
      startIndex: 0,
      readingMode: 'paragraph',
      sourceChoice: 'ka',
      autoplay: true,
    });
  };

  const handleCopy = (id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  if (typeof document === 'undefined') return null;

  const localizedHeader = activeReq?.ref ? localizeRefKa(activeSegment?.ref || activeReq.ref) : null;
  const displayTitleKa =
    activeReq?.titleKa || localizedHeader?.fullKa || page?.bookTitleKa || activeReq?.ref || 'სეფარია';
  const displayTitleHe = activeSegment?.heRef || page?.heRef || activeReq?.titleHe || '';
  const openFullTargetRef = activeSegment?.ref || page?.sectionRef || activeReq?.ref || '';

  const surfaceBg = isDark
    ? 'bg-[#1A1816] text-[#F2EDE6] border-[#35302A]'
    : 'bg-[#FBF9F5] text-[#1C1917] border-[#E4DDD0]';
  const cardBg = isDark
    ? 'bg-[#25221E] border-[#38322C] text-[#F2EDE6]'
    : 'bg-white border-[#E7E1D6] text-[#1C1917]';
  const mutedText = isDark ? 'text-[#A8A095]' : 'text-[#6B655E]';

  const isSideDocked =
    chavrutaDockLayout.mode === 'beside' || chavrutaDockLayout.mode === 'floating-safe';

  return createPortal(
    <AnimatePresence>
      {activeReq && (
        <div
          data-daf-sefaria-drawer-overlay="true"
          data-sefaria-docked-beside-chavruta={isSideDocked ? 'true' : 'false'}
          data-sefaria-sheet-mode={isResizableSheetMode ? 'true' : 'false'}
          style={
            isSideDocked && chavrutaDockLayout.widthPx
              ? {
                  top: '0px',
                  bottom: '0px',
                  left: '0px',
                  width: `${chavrutaDockLayout.widthPx}px`,
                }
              : undefined
          }
          className={
            isSideDocked
              ? 'fixed z-[340] flex flex-col justify-end pointer-events-none'
              : 'fixed inset-0 z-[340] flex flex-col justify-end pointer-events-none'
          }
          onClick={undefined}
        >
          <motion.section
            role="dialog"
            aria-modal="false"
            aria-label={`სეფარია — ${displayTitleKa}`}
            data-daf-sefaria-drawer="true"
            data-sefaria-layout-mode={isSideDocked ? 'side-by-side-resizable' : 'resizable-half-sheet'}
            data-sefaria-sheet-height={String(Math.round(resizableSheet.ratio * 100))}
            style={{
              height: resizableSheet.heightCss,
              maxHeight: `${Math.round(SEFARIA_SHEET_MAX_RATIO * 100)}dvh`,
              minHeight: `${Math.round(SEFARIA_SHEET_MIN_RATIO * 100)}dvh`,
              transition: prefersReducedMotion
                ? 'none'
                : resizableSheet.isDragging
                  ? SMOOTH_SHEET_DRAG_TRANSITION
                  : SMOOTH_SHEET_SETTLE_TRANSITION,
              willChange: 'height, transform',
            }}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { y: '100%', opacity: 0.92 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { y: 0, opacity: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { y: '100%', opacity: 0.92 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
            }
            onClick={(e) => e.stopPropagation()}
            className={`pointer-events-auto w-full ${
              isSideDocked ? 'border-r' : 'max-w-3xl mx-auto'
            } rounded-t-3xl border-t border-x shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] ${surfaceBg}`}
          >
            {/* Resizable pull-up / pull-down drag handle bar */}
            <SheetResizeHandle
              {...resizableSheet.handleProps}
              data-sefaria-drag-handle="true"
              isDragging={resizableSheet.isDragging}
              isDark={isDark}
              label="სეფარიის ფანჯრის სიმაღლის შეცვლა"
              className="min-h-[40px]"
              barClassName={
                resizableSheet.isDragging
                  ? 'bg-[#1E4E79] dark:bg-[#7CB8F8]'
                  : isDark
                    ? 'bg-white/30 hover:bg-white/50'
                    : 'bg-black/22 hover:bg-black/40'
              }
            />

            {/* Header Bar */}
            <header className="flex items-start justify-between gap-2 px-4 pb-3 pt-1 border-b border-black/10 dark:border-white/10 shrink-0">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {navStack.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setNavStack((prev) => prev.slice(0, -1))}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#1E4E79]/15 text-[#1E4E79] dark:text-[#7CB8F8] cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>უკან</span>
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E4E79] dark:text-[#7CB8F8]">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{activeReq.sourceKindLabelKa || 'სეფარია დაფზე'}</span>
                  </span>
                </div>
                <h2 className="text-sm sm:text-base font-bold truncate leading-snug">
                  {displayTitleKa}
                </h2>
                {displayTitleHe && (
                  <p dir="rtl" lang="he" className={`font-serif text-xs truncate text-right ${mutedText}`}>
                    {displayTitleHe}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeReq.vilnaJump && (
                  <button
                    type="button"
                    data-daf-sefaria-jump-vilna="true"
                    onClick={() => {
                      const jump = activeReq.vilnaJump!;
                      onClose();
                      if (jump.onJumpVilna) jump.onJumpVilna();
                      else onJumpToVilnaDaf?.(jump);
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg border border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-500/20"
                    title="ვილნის სკანის დაფზე გადასვლა"
                  >
                    <ScrollText className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">ვილნის დაფი</span>
                  </button>
                )}

                <button
                  type="button"
                  data-daf-sefaria-open-full="true"
                  onClick={() => {
                    if (!openFullTargetRef) return;
                    onClose();
                    onOpenFullSefaria(openFullTargetRef);
                  }}
                  className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-[#1E4E79] hover:bg-[#173E61] text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="სრულ სეფარიაში გახსნა"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>სრულ სეფარიაში</span>
                </button>

                <button
                  type="button"
                  aria-label="დახურვა"
                  onClick={onClose}
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 py-3.5 space-y-4">
              {loadingPage && (
                <div role="status" className="py-10 flex flex-col items-center justify-center gap-2 text-xs font-semibold opacity-80">
                  <Loader2 className="w-5 h-5 animate-spin text-[#1E4E79] dark:text-[#7CB8F8]" />
                  <span>იტვირთება სეფარიას ტექსტი…</span>
                </div>
              )}

              {pageError && !loadingPage && (
                <div role="alert" className={`rounded-xl border p-4 text-center space-y-2.5 ${cardBg}`}>
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{pageError}</p>
                  <button
                    type="button"
                    onClick={() => setReloadTick((n) => n + 1)}
                    className="min-h-[34px] px-3 rounded-lg bg-[#1E4E79] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>ხელახლა ცდა</span>
                  </button>
                </div>
              )}

              {!loadingPage && !pageError && page && activeSegment && (
                <>
                  {/* Multi-segment picker for full daf / chapter */}
                  {page.segments.length > 1 && (
                    <div className="space-y-1">
                      <div className={`text-[11px] font-semibold ${mutedText}`}>
                        მონაკვეთები ({page.segments.length})
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {page.segments.map((seg, idx) => {
                          const isCur = idx === selectedSegIdx;
                          return (
                            <button
                              key={seg.ref}
                              type="button"
                              aria-pressed={isCur}
                              onClick={() => setSelectedSegIdx(idx)}
                              className={`min-h-[30px] min-w-[32px] px-2 rounded-lg border text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                                isCur
                                  ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                                  : `${cardBg} hover:border-[#1E4E79]/50`
                              }`}
                            >
                              {seg.displayLabel || seg.segmentNumber}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Active Segment Hebrew + Georgian Card */}
                  <div className={`rounded-xl border p-3.5 space-y-3 ${cardBg}`}>
                    {activeSegment.hebrewText && (
                      <p
                        dir="rtl"
                        lang="he"
                        data-chavruta-sync-target="sefaria"
                        className="font-serif text-[17px] leading-[1.9] text-right select-text"
                      >
                        {activeSegment.hebrewText}
                      </p>
                    )}

                    {/* Georgian Translation Box */}
                    <div className="pt-2.5 border-t border-black/8 dark:border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#1E4E79] dark:text-[#7CB8F8]">
                          ქართული თარგმანი
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handlePlayGeorgianAudio}
                            className="min-h-[30px] px-2.5 rounded-lg border border-[#1E4E79]/35 bg-[#1E4E79]/10 text-[#1E4E79] dark:text-[#7CB8F8] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="ქართული აუდიო კითხვა"
                          >
                            {isPlayingCurrentSeg ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>{isPlayingCurrentSeg ? 'პაუზა' : 'აუდიო (ქართ.)'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                activeSegment.ref,
                                [activeSegment.hebrewText, activeSegTranslation].filter(Boolean).join('\n\n')
                              )
                            }
                            className="min-h-[30px] px-2 rounded-lg border border-black/10 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="კოპირება"
                          >
                            {copiedId === activeSegment.ref ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="text-[10px] leading-relaxed opacity-65">
                        ავტომატური დამხმარე თარგმანი — არა Sefaria-ს ორიგინალი; შეადარეთ ებრაულ წყაროს.
                      </p>

                      {activeSegTranslation ? (
                        <p
                          lang="ka"
                          data-chavruta-sync-target="sefaria"
                          className="text-[14px] leading-relaxed select-text"
                        >
                          {activeSegTranslation}
                        </p>
                      ) : translatingRefs[activeSegment.ref] ? (
                        <div className="flex items-center gap-1.5 text-xs opacity-75 py-1">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>ითარგმნება ქართულად…</span>
                        </div>
                      ) : translationErrorRef === activeSegment.ref ? (
                        <div className="flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400">
                          <span>თარგმანი ვერ ჩაიტვირთა.</span>
                          <button
                            type="button"
                            onClick={() =>
                              void translateRefText(
                                activeSegment.ref,
                                activeSegment.hebrewText,
                                activeSegment.englishText
                              )
                            }
                            className="underline font-bold cursor-pointer"
                          >
                            ხელახლა ცდა
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void translateRefText(
                              activeSegment.ref,
                              activeSegment.hebrewText,
                              activeSegment.englishText
                            )
                          }
                          className="min-h-[32px] px-3 rounded-lg border border-[#1E4E79]/40 text-xs font-bold text-[#1E4E79] dark:text-[#7CB8F8] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Languages className="w-3.5 h-3.5" />
                          <span>ქართულად თარგმნა</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Linked Commentaries & Sources */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold">
                        {activeReq.commentatorFilter
                          ? `${activeReq.commentatorFilter === 'Rashi' ? 'רש״י — რაშის წყაროები' : 'תוספות — თოსაფოთის წყაროები'} (${filteredLinks.length})`
                          : `კომენტარები და წყაროები (${links.length})`}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                      {LINK_FILTER_TABS.map((tab) => {
                        const count =
                          tab.id === 'all'
                            ? links.length
                            : links.filter((l) => l.category === tab.id).length;
                        if (tab.id !== 'all' && count === 0) return null;
                        const active = linkFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setLinkFilter(tab.id)}
                            className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                                : `${cardBg} opacity-85 hover:opacity-100`
                            }`}
                          >
                            {tab.label} ({count})
                          </button>
                        );
                      })}
                    </div>

                    {comparisonItems.length > 0 && (
                      <section
                        aria-label="წყაროების შედარება"
                        data-testid="sefaria-source-comparison"
                        className={`rounded-xl border p-3 space-y-3 ${cardBg}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-extrabold">წყაროების შედარება</h4>
                            <p className={`text-[10px] ${mutedText}`}>ორიგინალი წყარო და დამხმარე თარგმანი ერთმანეთისგან მკაფიოდ არის გამიჯნული.</p>
                            <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[9px] ${mutedText}`}>
                              <span>מקור · Sefaria-ს ტექსტი</span>
                              <span>ქართული · ავტომატური თარგმანი</span>
                              <span>AI განმარტება · ცალკე ანალიზი</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setComparisonRefs([])}
                            className="text-[10px] font-bold underline cursor-pointer"
                          >
                            გასუფთავება
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <article className="min-w-0 rounded-lg border border-[#1E4E79]/25 bg-[#1E4E79]/5 p-3 space-y-2">
                            <div className="text-[11px] font-bold text-[#1E4E79] dark:text-[#9BC7F4]">גמרא · Sefaria-ს ორიგინალი · {activeSegment.ref}</div>
                            {activeSegment.hebrewText ? (
                              <div className="space-y-1">
                                <div className={`text-[9px] font-semibold uppercase tracking-wide ${mutedText}`}>ებრაული წყაროს ტექსტი</div>
                                <p dir="rtl" lang="he" className="font-serif text-sm leading-relaxed text-right">{activeSegment.hebrewText}</p>
                              </div>
                            ) : (
                              <p className={`text-xs ${mutedText}`}>გემარის ებრაული ტექსტი ამ ჩანაწერში არ არის.</p>
                            )}
                            {activeSegment.englishText && <div className="border-t border-black/10 dark:border-white/10 pt-2 space-y-1"><div className={`text-[9px] font-semibold ${mutedText}`}>Sefaria-ს ინგლისური ტექსტი</div><p lang="en" className="text-xs leading-relaxed">{activeSegment.englishText}</p></div>}
                          </article>
                          {comparisonItems.map((item) => (
                            <article key={item.id} className="min-w-0 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold">{item.commentatorKa || item.commentatorEn}</div>
                                  <div dir="rtl" lang="he" className={`text-[10px] ${mutedText}`}>{item.heRef || item.ref}</div>
                                  <div className="text-[10px] opacity-60 break-all">Sefaria · {item.ref}</div>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`შედარებიდან ამოღება: ${item.commentatorEn || item.ref}`}
                                  onClick={() => setComparisonRefs((prev) => prev.filter((ref) => ref !== item.ref))}
                                  className="shrink-0 text-[10px] font-bold underline cursor-pointer"
                                >
                                  ამოღება
                                </button>
                              </div>
                              {item.hebrewText && <div className="space-y-1"><div className={`text-[9px] font-semibold uppercase tracking-wide ${mutedText}`}>Sefaria-ს ორიგინალი · ებრაული</div><p dir="rtl" lang="he" className="font-serif text-sm leading-relaxed text-right">{item.hebrewText}</p></div>}
                              {item.englishText && <div className="border-t border-black/10 dark:border-white/10 pt-2 space-y-1"><div className={`text-[9px] font-semibold ${mutedText}`}>Sefaria-ს ინგლისური ტექსტი</div><p lang="en" className="text-xs leading-relaxed">{item.englishText}</p></div>}
                              <div className="border-t border-amber-500/15 pt-2 space-y-1.5">
                                <div className="text-[10px] font-bold text-amber-800 dark:text-amber-200">ქართული თარგმანი · ავტომატური დამხმარე ტექსტი, არა წყაროს ციტატა</div>
                                {translations[item.ref] ? (
                                  <p lang="ka" className="text-xs leading-relaxed">{translations[item.ref]}</p>
                                ) : translatingRefs[item.ref] ? (
                                  <div role="status" className="text-[10px] opacity-70 inline-flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" /> ითარგმნება…</div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void translateRefText(item.ref, item.hebrewText, item.englishText)}
                                    className="text-[10px] font-bold underline text-amber-800 dark:text-amber-200 cursor-pointer"
                                  >
                                    {translationErrorRef === item.ref ? 'თარგმანის ხელახლა ცდა' : 'ამ კომენტარის ქართულად თარგმნა'}
                                  </button>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                        <p className={`text-[10px] leading-relaxed ${mutedText}`}>წყაროს ციტატად ითვლება მხოლოდ Sefaria-ს მიერ დაბრუნებული ორიგინალი ებრაული/ინგლისური ტექსტი. ქართული ავტომატური თარგმანი დამხმარეა. AI განმარტება, თუ ცალკე მოითხოვეთ, ინტერპრეტაციაა და არა პირველწყარო.</p>
                      </section>
                    )}

                    {linksLoading ? (
                      <div className="py-5 flex items-center justify-center gap-2 text-xs opacity-75">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>იტვირთება კომენტარები…</span>
                      </div>
                    ) : filteredLinks.length === 0 ? (
                      <p className={`text-xs py-3 text-center ${mutedText}`}>
                        {activeReq.commentatorFilter
                          ? `ამ მონაკვეთზე ${activeReq.commentatorFilter}‑ის დაკავშირებული ტექსტი სეფარიაში ვერ მოიძებნა. სხვა კომენტატორის ტექსტს ამ რეჟიმში არ ვაჩვენებთ.`
                          : 'ამ მონაკვეთისთვის კავშირები ვერ მოიძებნა.'}
                      </p>
                    ) : (
                      <div className="space-y-2 pb-4">
                        {filteredLinks.slice(0, 36).map((item) => {
                          const itemKa = translations[item.ref];
                          const isTranslatingItem = Boolean(translatingRefs[item.ref]);
                          return (
                            <article
                              key={item.id}
                              className={`rounded-xl border p-3 space-y-2 ${cardBg}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold truncate">
                                    {item.commentatorKa || item.commentatorEn}
                                  </div>
                                  <div
                                    dir="rtl"
                                    lang="he"
                                    className={`font-serif text-[11px] truncate ${mutedText}`}
                                  >
                                    {item.heRef || item.ref}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNavStack((prev) => [
                                        ...prev,
                                        {
                                          ref: item.ref,
                                          titleKa: item.commentatorKa || localizeRefKa(item.ref).fullKa,
                                          titleHe: item.heRef,
                                          sourceKindLabelKa: item.categoryKa || 'დაკავშირებული წყარო',
                                        },
                                      ])
                                    }
                                    className="px-2 py-1 rounded-md border border-black/10 dark:border-white/15 text-[10.5px] font-bold cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                                  >
                                    გახსნა
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!item.hebrewText && !item.englishText}
                                    aria-pressed={comparisonRefs.includes(item.ref)}
                                    onClick={() => setComparisonRefs((prev) => {
                                      if (prev.includes(item.ref)) return prev.filter((ref) => ref !== item.ref);
                                      if (prev.length >= 3) return prev;
                                      return [...prev, item.ref];
                                    })}
                                    title={!item.hebrewText && !item.englishText
                                      ? 'ტექსტის გარეშე წყაროს შედარება შეუძლებელია'
                                      : comparisonRefs.length >= 3 && !comparisonRefs.includes(item.ref)
                                        ? 'ერთდროულად მაქსიმუმ 3 კომენტარის შედარებაა შესაძლებელი'
                                        : undefined}
                                    className={`px-2 py-1 rounded-md border text-[10.5px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${comparisonRefs.includes(item.ref) ? 'border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-100' : 'border-amber-500/30 hover:bg-amber-500/10'}`}
                                  >
                                    {comparisonRefs.includes(item.ref) ? 'შედარებაშია' : 'შედარება +'}
                                  </button>
                                  {onAnalyzeCommentary && (
                                    <button
                                      type="button"
                                      disabled={!item.hebrewText && !item.englishText}
                                      title={!item.hebrewText && !item.englishText
                                        ? 'Sefaria-მ ამ ბმულზე წყაროს ტექსტი არ დააბრუნა'
                                        : undefined}
                                      onClick={() => onAnalyzeCommentary(item)}
                                      className="px-2 py-1 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-[10.5px] font-bold cursor-pointer hover:bg-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      AI ანალიზი
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onOpenFullSefaria(item.ref);
                                    }}
                                    className="px-2 py-1 rounded-md bg-[#1E4E79]/12 text-[#1E4E79] dark:text-[#7CB8F8] text-[10.5px] font-bold cursor-pointer hover:bg-[#1E4E79]/20"
                                  >
                                    სეფარია
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] rounded-md px-2 py-0.5 border border-amber-500/25 bg-amber-500/8 text-amber-800 dark:text-amber-200">
                                  {item.categoryKa || item.category || 'წყარო'}
                                </span>
                                <span className="text-[10px] opacity-60">
                                  Sefaria · {item.ref}
                                </span>
                              </div>

                              {item.hebrewText && (
                                <p
                                  dir="rtl"
                                  lang="he"
                                  className="font-serif text-sm leading-relaxed text-right select-text"
                                >
                                  {item.hebrewText}
                                </p>
                              )}

                              {itemKa && (
                                <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 space-y-1">
                                  <div className="text-[10px] font-bold text-amber-800 dark:text-amber-200">ქართული თარგმანი</div>
                                  <p lang="ka" className="text-xs leading-relaxed">{itemKa}</p>
                                </div>
                              )}
                              {(item.hebrewText || item.englishText) && !itemKa && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isTranslatingItem}
                                    onClick={() => void translateRefText(item.ref, item.hebrewText, item.englishText)}
                                    className="min-h-[28px] px-2.5 rounded-md border border-amber-500/30 text-[10.5px] font-bold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    {isTranslatingItem ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                                    <span>{isTranslatingItem ? 'ითარგმნება…' : translationErrorRef === item.ref ? 'ხელახლა თარგმნა' : 'ქართულად თარგმნა'}</span>
                                  </button>
                                  {translationErrorRef === item.ref && <span role="status" className="text-[10px] text-rose-600 dark:text-rose-400">თარგმანი ვერ შესრულდა.</span>}
                                </div>
                              )}

                              {!item.hebrewText && !item.englishText && (
                                <p role="status" className="text-[11px] leading-relaxed rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 text-amber-800 dark:text-amber-200">
                                  Sefaria-მ წყაროს ბმული დააბრუნა, მაგრამ ტექსტი ამ მოთხოვნაში არ მოაწოდა. გახსენით წყარო Sefaria-ში სრული ტექსტის სანახავად.
                                </p>
                              )}

                              {item.englishText && (
                                <div className="border-t border-black/8 dark:border-white/10 pt-2">
                                  <button
                                    type="button"
                                    aria-expanded={expandedEnglishRefs.has(item.ref)}
                                    onClick={() =>
                                      setExpandedEnglishRefs((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(item.ref)) next.delete(item.ref);
                                        else next.add(item.ref);
                                        return next;
                                      })
                                    }
                                    className="text-[11px] font-semibold text-[#1E4E79] dark:text-[#9BC7F4] hover:underline cursor-pointer"
                                  >
                                    {expandedEnglishRefs.has(item.ref)
                                      ? 'ინგლისური ტექსტის დამალვა'
                                      : 'Sefaria-ს ინგლისური ტექსტის ჩვენება'}
                                  </button>
                                  {expandedEnglishRefs.has(item.ref) && (
                                    <p lang="en" className="text-xs leading-relaxed pt-2 opacity-85 select-text">
                                      {item.englishText}
                                    </p>
                                  )}
                                </div>
                              )}

                              {itemKa ? (
                                <p lang="ka" className="text-xs leading-relaxed pt-1 border-t border-black/8 dark:border-white/10">
                                  {itemKa}
                                </p>
                              ) : item.hebrewText || item.englishText ? (
                                <button
                                  type="button"
                                  disabled={isTranslatingItem}
                                  onClick={() =>
                                    void translateRefText(
                                      item.ref,
                                      item.hebrewText,
                                      item.englishText
                                    )
                                  }
                                  className="min-h-[28px] px-2.5 rounded-md border border-black/12 dark:border-white/15 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  {isTranslatingItem ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Languages className="w-3 h-3" />
                                  )}
                                  <span>ქართულად თარგმნა</span>
                                </button>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
