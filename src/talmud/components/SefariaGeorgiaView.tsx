// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Files,
  Globe,
  History,
  Languages,
  Loader2,
  Menu,
  Play,
  Search,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchSefariaBookToc,
  fetchSefariaCatalog,
  fetchSefariaLinks,
  fetchSefariaText,
  searchSefariaLibrary,
  SefariaBookToc,
  SefariaLinkItem,
  SefariaReaderPage,
  SefariaSearchHit,
  SefariaTextSegment,
  translateSefariaSegmentKa,
} from '../utils/sefariaGeorgianApi';
import { publishChavrutaContext } from '../../features/chavruta/globalChavrutaContext';
import {
  cleanSefariaText,
  containsLatinScript,
  FALLBACK_SEFARIA_CATALOG,
  flattenSefariaCatalog,
  getCategoryAccentHex,
  hasGeorgianScript,
  hasHebrewScript,
  localizeBookTitleKa,
  localizeCategoryKa,
  localizeRefKa,
  localizeSectionLabelKa,
  matchesCatalogBookGeorgian,
  parseSearchSnippetParts,
  resolveGeorgianBookRefQuery,
  SEFARIA_TOP_CATEGORIES,
  SefariaCatalogNode,
  stripHebrewNikud,
} from '../utils/sefariaGeorgianCatalog';
import {
  formatShortTimestamp,
  getCachedGeorgianTranslation,
  loadSefariaBookmarks,
  loadSefariaHistory,
  loadSefariaSettings,
  loadSefariaSheets,
  saveSefariaBookmarks,
  saveSefariaHistory,
  saveSefariaSettings,
  saveSefariaSheets,
  SefariaBookmark,
  SefariaHistoryEntry,
  SefariaPaperTheme,
  SefariaReaderSettings,
  SefariaReadingMode,
  SefariaSourceSheet,
} from '../utils/sefariaGeorgianStorage';
import { SefariaConnectionsPanel } from './SefariaConnectionsPanel';
import { SefariaSourceSheetsView } from './SefariaSourceSheetsView';
import { LifelikeGlassOrbKacunaAvatar } from './GalacticGlobeAndAiGreeter';
import { AnimatedGlobeIconWrapper, AxialRotatingSphereCanvas } from './CrystalGlobeHelpers';
import {
  loadSefariaAudioLastPosition,
  loadSefariaAudioSettings,
  saveSefariaAudioSettings,
  SefariaAudioSettings,
  SefariaAudioSourceChoice,
  SefariaTtsReadingMode,
} from '../utils/sefariaAudioStorage';
import {
  detectTextLanguage,
  sefariaTtsEngine,
  SefariaTtsPassage,
  SefariaTtsSnapshot,
} from '../utils/sefariaTtsEngine';
import { SefariaAudioHighlightText } from './SefariaAudioHighlightText';
import {
  ContextualAudioAnchor,
  SefariaAudioPlayer,
  SefariaContextualAudioButton,
} from './SefariaAudioPlayer';
import { SheetResizeHandle, useResizableSheet } from './useResizableSheet';

interface SefariaGeorgiaViewProps {
  isDark: boolean;
  onBackToGlobe: () => void;
  onOpenMainMenu: () => void;
  initialRef?: string | null;
  initialRefSeq?: number;
  returnToDafLabel?: string | null;
  onReturnToDaf?: () => void;
  isChavrutaOpen?: boolean;
}

type SefariaSectionTab = 'library' | 'reader' | 'search' | 'sheets' | 'saved';

const SEARCH_FILTER_CATEGORIES = [
  { en: '', ka: 'ყველა' },
  { en: 'Tanakh', ka: 'თანახი' },
  { en: 'Mishnah', ka: 'მიშნა' },
  { en: 'Talmud', ka: 'თალმუდი' },
  { en: 'Midrash', ka: 'მიდრაში' },
  { en: 'Halakhah', ka: 'ჰალახა' },
  { en: 'Kabbalah', ka: 'კაბალა' },
  { en: 'Chasidut', ka: 'ხასიდუთი' },
  { en: 'Musar', ka: 'მუსარი' },
];

export const SefariaGeorgiaView: React.FC<SefariaGeorgiaViewProps> = ({
  isDark,
  onBackToGlobe,
  onOpenMainMenu,
  initialRef = null,
  initialRefSeq = 0,
  returnToDafLabel = null,
  onReturnToDaf,
  isChavrutaOpen = false,
}) => {
  const [activeTab, setActiveTab] = useState<SefariaSectionTab>('library');
  const [settings, setSettings] = useState<SefariaReaderSettings>(() =>
    loadSefariaSettings(isDark)
  );
  const [settingsPopoverOpen, setSettingsPopoverOpen] = useState(false);

  // Full Sefaria Catalog state
  const [catalogTree, setCatalogTree] = useState<SefariaCatalogNode[]>(FALLBACK_SEFARIA_CATALOG);
  const [catalogLoadedFromApi, setCatalogLoadedFromApi] = useState(false);
  const [catalogTrail, setCatalogTrail] = useState<string[]>([]);
  const [catalogFilterText, setCatalogFilterText] = useState('');

  // Book Table of Contents state
  const [selectedBookToc, setSelectedBookToc] = useState<SefariaBookToc | null>(null);
  const [tocViewMode, setTocViewMode] = useState<'chapters' | 'parashiyot'>('chapters');
  const [tocLoading, setTocLoading] = useState(false);
  const [tocError, setTocError] = useState<string | null>(null);

  // Reader state
  const [readerPage, setReaderPage] = useState<SefariaReaderPage | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [readerReturnStack, setReaderReturnStack] = useState<
    Array<{ ref: string; labelKa: string }>
  >([]);

  // Selected segment + Connections sidebar state
  const [selectedSegment, setSelectedSegment] = useState<SefariaTextSegment | null>(null);
  const [segmentLinks, setSegmentLinks] = useState<SefariaLinkItem[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const connectionsSheet = useResizableSheet({
    snapPoints: [0.3, 0.5, 0.96],
    defaultRatio: 0.5,
    closeThreshold: 0.18,
    minRatio: 0.18,
    maxRatio: 0.96,
    onClose: () => setSelectedSegment(null),
    resetKey: selectedSegment ? 'open' : 'closed',
    enabled: Boolean(selectedSegment),
  });

  useEffect(() => {
    const activeRef =
      selectedSegment?.ref || readerPage?.sectionRef || readerPage?.bookTitleEn || 'Sefaria Library';
    const primaryHe = (readerPage?.segments || [])
      .slice(0, 60)
      .map((s) => `${s.segmentNumber}. ${(s.he || s.en || '').trim()}`)
      .filter((t) => t.length > 3)
      .join(' ');
    const marginalia = segmentLinks.slice(0, 24).map((lk) => ({
      category: 'Commentary' as const,
      label: lk.heRef || lk.ref || lk.category,
      textHe: (lk.he || lk.text || '').trim(),
    }));
    publishChavrutaContext({
      realmId: 'sefaria-ka',
      folioLabel: readerPage?.bookTitleKa
        ? `${readerPage.bookTitleKa} — ${activeRef}`
        : `Sefaria: ${activeRef}`,
      tractateId: 'sefaria-ka',
      dafId: activeRef,
      tractateNameHe: readerPage?.heRef,
      tractateNameKa: readerPage?.bookTitleKa || 'სეფარია',
      activeSection: activeTab,
      selectedLineTextHe: (selectedSegment?.he || selectedSegment?.en || '').trim() || undefined,
      gemaraTextHe: primaryHe || undefined,
      marginalia: marginalia.filter((m) => m.textHe.length > 0),
    });
  }, [activeTab, readerPage, selectedSegment, segmentLinks]);

  // Segment Georgian translations state (hydrated from cache + on-demand/auto queue)
  const [translationsMap, setTranslationsMap] = useState<Record<string, string>>({});
  const [translatingRefs, setTranslatingRefs] = useState<Record<string, boolean>>({});
  const [batchTranslating, setBatchTranslating] = useState(false);
  const [descTranslations, setDescTranslations] = useState<Record<string, string>>({});
  const [snippetTranslations, setSnippetTranslations] = useState<Record<string, string>>({});
  const autoTranslateAbortRef = useRef<AbortController | null>(null);

  // Global Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategoryFilter, setSearchCategoryFilter] = useState('');
  const [searchHits, setSearchHits] = useState<SefariaSearchHit[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchSubmittedQuery, setSearchSubmittedQuery] = useState('');
  const [searchResolvedQueries, setSearchResolvedQueries] = useState<string[]>([]);

  // Saved Bookmarks, Reading History, and Source Sheets
  const [bookmarks, setBookmarks] = useState<SefariaBookmark[]>(() => loadSefariaBookmarks());
  const [history, setHistory] = useState<SefariaHistoryEntry[]>(() => loadSefariaHistory());
  const [sheets, setSheets] = useState<SefariaSourceSheet[]>(() => loadSefariaSheets());
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [savedSubTab, setSavedSubTab] = useState<'bookmarks' | 'history'>('bookmarks');

  // Text-to-Speech Audio Reader state
  const [audioSettings, setAudioSettings] = useState<SefariaAudioSettings>(() =>
    loadSefariaAudioSettings()
  );
  const [audioSnapshot, setAudioSnapshot] = useState<SefariaTtsSnapshot>(() =>
    sefariaTtsEngine.getSnapshot()
  );
  const [contextualAnchor, setContextualAnchor] = useState<ContextualAudioAnchor | null>(null);
  const [savedAudioPos, setSavedAudioPos] = useState(() => loadSefariaAudioLastPosition());
  const pendingContinuousStartRef = useRef<boolean>(false);

  // Floating Bottom Navigation measurement, swipe-collapse state & recessed-pocket contour geometry
  const bottomNavRef = useRef<HTMLDivElement | null>(null);
  const [bottomNavCollapsed, setBottomNavCollapsed] = useState(false);
  const [navDragOffsetY, setNavDragOffsetY] = useState(0);
  const navSwipeRef = useRef<{
    startY: number;
    startX: number;
    lastY: number;
    source: 'pointer' | 'touch';
    didSwipe: boolean;
    collapsedAtStart: boolean;
  } | null>(null);
  const suppressNavClickRef = useRef(false);
  const sefariaContentZoneRef = useRef<HTMLDivElement | null>(null);
  const readerPinchZoneRef = useRef<HTMLDivElement | null>(null);
  const fontScaleRef = useRef(settings.fontScale);
  fontScaleRef.current = settings.fontScale;
  const pinchStateRef = useRef<{
    startDist: number;
    startScale: number;
    active: boolean;
  } | null>(null);
  const suppressSegmentTapRef = useRef(false);
  const pinchHideTimerRef = useRef<number | null>(null);
  const [isPinchingText, setIsPinchingText] = useState(false);
  const sefariaRootRef = useRef<HTMLDivElement | null>(null);
  const scrollToTopCancelRef = useRef<(() => void) | null>(null);
  const [bottomNavWidth, setBottomNavWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(760, Math.max(308, window.innerWidth - 16)) : 360
  );

  useEffect(() => {
    const el = bottomNavRef.current;
    const syncWidth = () => {
      const measured = el?.clientWidth || 0;
      if (measured > 0) {
        setBottomNavWidth(measured);
      } else if (typeof window !== 'undefined') {
        setBottomNavWidth(Math.min(760, Math.max(308, window.innerWidth - 16)));
      }
    };
    syncWidth();
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => syncWidth());
      ro.observe(el);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', syncWidth);
    }
    return () => {
      if (ro) ro.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', syncWidth);
      }
    };
  }, []);

  const bottomNavGeo = useMemo(() => {
    const W = Math.max(308, bottomNavWidth);
    const isNarrow = W < 420;
    const isWide = W >= 560;
    const H = isWide ? 82 : 74;
    const topY = isWide ? 22 : 19;
    const orbD = isNarrow ? 34 : isWide ? 44 : 38;
    const orbR = orbD / 2;
    const orbCy = topY - 2;
    const pGap = isWide ? 4 : 3;
    const pR = orbR + pGap;
    const outerX = 1.5;
    const lipW = isWide ? 5 : 4;
    const lipR = lipW / 2;
    const cxL = outerX + lipW + pR;
    const cxR = W - cxL;

    const rF = isWide ? 9 : 7;
    const dyF = topY + rF - orbCy;
    const dxF = Math.sqrt(Math.max(1, (pR + rF) ** 2 - dyF ** 2));
    const xFL = cxL + dxF;
    const tLx = cxL + dxF * (pR / (pR + rF));
    const tLy = orbCy + dyF * (pR / (pR + rF));
    const xFR = W - xFL;
    const tRx = W - tLx;
    const tRy = tLy;

    const rBot = Math.min(isWide ? 28 : 25, (H - orbCy) * 0.48);

    const cxM = W / 2;
    const sW = isNarrow ? 34 : isWide ? 46 : 38;
    const pD = isWide ? 31 : 27;
    const sShoulderL = cxM - sW;
    const sShoulderR = cxM + sW;
    const sJ1x = cxM - sW * 0.6;
    const sJ2x = cxM + sW * 0.6;
    const sJy = topY + pD * 0.58;

    const path = [
      `M ${xFL.toFixed(2)} ${topY.toFixed(2)}`,
      `L ${sShoulderL.toFixed(2)} ${topY.toFixed(2)}`,
      `C ${(cxM - sW * 0.78).toFixed(2)} ${topY.toFixed(2)}, ${(cxM - sW * 0.7).toFixed(2)} ${(topY + pD * 0.3).toFixed(2)}, ${sJ1x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM - sW * 0.5).toFixed(2)} ${(topY + pD * 0.86).toFixed(2)}, ${(cxM + sW * 0.5).toFixed(2)} ${(topY + pD * 0.86).toFixed(2)}, ${sJ2x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM + sW * 0.7).toFixed(2)} ${(topY + pD * 0.3).toFixed(2)}, ${(cxM + sW * 0.78).toFixed(2)} ${topY.toFixed(2)}, ${sShoulderR.toFixed(2)} ${topY.toFixed(2)}`,
      `L ${xFR.toFixed(2)} ${topY.toFixed(2)}`,
      `A ${rF} ${rF} 0 0 1 ${tRx.toFixed(2)} ${tRy.toFixed(2)}`,
      `A ${pR} ${pR} 0 0 0 ${(cxR + pR).toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${lipR} ${lipR} 0 0 1 ${(W - outerX).toFixed(2)} ${orbCy.toFixed(2)}`,
      `L ${(W - outerX).toFixed(2)} ${(H - rBot).toFixed(2)}`,
      `A ${rBot} ${rBot} 0 0 1 ${(W - outerX - rBot).toFixed(2)} ${H.toFixed(2)}`,
      `L ${(outerX + rBot).toFixed(2)} ${H.toFixed(2)}`,
      `A ${rBot} ${rBot} 0 0 1 ${outerX.toFixed(2)} ${(H - rBot).toFixed(2)}`,
      `L ${outerX.toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${lipR} ${lipR} 0 0 1 ${(cxL - pR).toFixed(2)} ${orbCy.toFixed(2)}`,
      `A ${pR} ${pR} 0 0 0 ${tLx.toFixed(2)} ${tLy.toFixed(2)}`,
      `A ${rF} ${rF} 0 0 1 ${xFL.toFixed(2)} ${topY.toFixed(2)}`,
      'Z',
    ].join(' ');

    return {
      W,
      H,
      topY,
      orbD,
      orbR,
      orbCy,
      cxL,
      cxR,
      sidePad: isNarrow ? 14 : isWide ? 28 : 18,
      centerColW: isNarrow ? 54 : isWide ? 84 : 62,
      path,
    };
  }, [bottomNavWidth]);

  const handleScrollToTop = useCallback(() => {
    scrollToTopCancelRef.current?.();
    scrollToTopCancelRef.current = null;

    window.dispatchEvent(new CustomEvent('talmud-reset-zoom'));

    const targets: Array<{ el: HTMLElement; startTop: number }> = [];
    const seen = new Set<HTMLElement>();
    const winStartY =
      typeof window !== 'undefined' ? window.scrollY || window.pageYOffset || 0 : 0;
    const docScroller = document.scrollingElement as HTMLElement | null;

    const addTarget = (candidate: Element | null) => {
      if (!candidate || !(candidate instanceof HTMLElement) || seen.has(candidate)) return;
      if (winStartY > 1 && (candidate === docScroller || candidate === document.documentElement || candidate === document.body)) {
        return;
      }
      seen.add(candidate);
      if (candidate.scrollTop > 1) {
        targets.push({ el: candidate, startTop: candidate.scrollTop });
      }
    };

    addTarget(docScroller);
    addTarget(document.documentElement);
    addTarget(document.body);
    addTarget(document.getElementById('talmud-daf-folio-anchor'));
    document
      .querySelectorAll('[data-daf-scroll-pane="true"], .overflow-y-auto')
      .forEach((node) => addTarget(node));

    window.dispatchEvent(new CustomEvent('torah-reveal-top-panel'));
    window.dispatchEvent(new CustomEvent('torah-scroll-to-top'));

    const maxDist = Math.max(winStartY, ...targets.map((t) => t.startTop), 0);
    if (
      maxDist <= 1 ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      window.scrollTo?.({ top: 0, left: 0, behavior: 'smooth' });
      return;
    }

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      window.scrollTo?.({ top: 0, left: 0, behavior: 'auto' });
      for (const t of targets) t.el.scrollTop = 0;
      return;
    }

    const durationMs = Math.min(920, Math.max(540, Math.round(maxDist * 0.42)));
    let rafId = 0;
    let startTs: number | null = null;
    let cancelled = false;

    const cleanup = () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('wheel', cleanup);
      window.removeEventListener('touchstart', cleanup);
      if (scrollToTopCancelRef.current === cleanup) {
        scrollToTopCancelRef.current = null;
      }
    };

    scrollToTopCancelRef.current = cleanup;
    window.addEventListener('wheel', cleanup, { passive: true, once: true });
    window.addEventListener('touchstart', cleanup, { passive: true, once: true });

    const step = (now: number) => {
      if (cancelled) return;
      if (startTs === null) startTs = now;
      const elapsed = now - startTs;
      const p = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const factor = 1 - eased;

      if (winStartY > 1) {
        window.scrollTo({
          top: Math.round(winStartY * factor),
          left: 0,
          behavior: 'instant' as ScrollBehavior,
        });
      }
      for (const t of targets) {
        t.el.scrollTop = Math.round(t.startTop * factor);
      }

      if (p < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        cleanup();
      }
    };

    rafId = window.requestAnimationFrame(step);
  }, []);

  useEffect(() => () => scrollToTopCancelRef.current?.(), []);

  const startNavSwipe = useCallback(
    (y: number, x: number, source: 'pointer' | 'touch') => {
      if (navSwipeRef.current && navSwipeRef.current.source !== source) return;
      navSwipeRef.current = {
        startY: y,
        startX: x,
        lastY: y,
        source,
        didSwipe: false,
        collapsedAtStart: bottomNavCollapsed,
      };
    },
    [bottomNavCollapsed]
  );

  const moveNavSwipe = useCallback((y: number, x: number, source: 'pointer' | 'touch') => {
    const st = navSwipeRef.current;
    if (!st || st.source !== source) return;
    st.lastY = y;
    const dy = y - st.startY;
    const dx = x - st.startX;
    if (!st.didSwipe && Math.abs(dy) >= 8 && Math.abs(dy) >= Math.abs(dx)) {
      st.didSwipe = true;
    }
    if (st.didSwipe) {
      if (!st.collapsedAtStart) {
        setNavDragOffsetY(Math.max(0, Math.min(76, dy)));
      } else {
        setNavDragOffsetY(Math.min(0, Math.max(-48, dy)));
      }
    }
  }, []);

  const endNavSwipe = useCallback((y: number | undefined, source: 'pointer' | 'touch') => {
    const st = navSwipeRef.current;
    if (!st || st.source !== source) return;
    const finalY = typeof y === 'number' && !Number.isNaN(y) ? y : st.lastY;
    const dy = finalY - st.startY;
    if (st.didSwipe || Math.abs(dy) >= 22) {
      if (source === 'pointer') {
        suppressNavClickRef.current = true;
        window.setTimeout(() => {
          suppressNavClickRef.current = false;
        }, 0);
      }
      if (!st.collapsedAtStart && dy >= 22) {
        setBottomNavCollapsed(true);
      } else if (st.collapsedAtStart && dy <= -20) {
        setBottomNavCollapsed(false);
      }
    }
    navSwipeRef.current = null;
    setNavDragOffsetY(0);
  }, []);

  // Two-finger pinch-to-zoom strictly on Sefaria content text across ALL tabs (never zooms header, bottom nav, or screen)
  useEffect(() => {
    const el = sefariaContentZoneRef.current;
    if (!el) return;

    const showTransientZoomBadge = () => {
      setIsPinchingText(true);
      if (pinchHideTimerRef.current !== null) {
        window.clearTimeout(pinchHideTimerRef.current);
      }
      pinchHideTimerRef.current = window.setTimeout(() => {
        setIsPinchingText(false);
        pinchHideTimerRef.current = null;
      }, 800);
    };

    const getTouchDist = (touches: TouchList) => {
      const t1 = touches[0];
      const t2 = touches[1];
      return Math.max(10, Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY));
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        pinchStateRef.current = {
          startDist: getTouchDist(e.touches),
          startScale: fontScaleRef.current,
          active: true,
        };
        suppressSegmentTapRef.current = true;
        showTransientZoomBadge();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const currDist = getTouchDist(e.touches);
        if (!pinchStateRef.current) {
          pinchStateRef.current = {
            startDist: currDist,
            startScale: fontScaleRef.current,
            active: true,
          };
        }
        const rawScale =
          pinchStateRef.current.startScale * (currDist / pinchStateRef.current.startDist);
        const clampedScale = Math.min(2.4, Math.max(0.7, Math.round(rawScale * 100) / 100));
        setSettings((prev) =>
          prev.fontScale === clampedScale ? prev : { ...prev, fontScale: clampedScale }
        );
        suppressSegmentTapRef.current = true;
        showTransientZoomBadge();
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (pinchStateRef.current?.active && e.touches.length < 2) {
        pinchStateRef.current = null;
        window.setTimeout(() => {
          suppressSegmentTapRef.current = false;
        }, 180);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) {
        if (e.cancelable) e.preventDefault();
        const factor = e.deltaY < 0 ? 1.05 : 0.95;
        const clampedScale = Math.min(
          2.4,
          Math.max(0.7, Math.round(fontScaleRef.current * factor * 100) / 100)
        );
        setSettings((prev) =>
          prev.fontScale === clampedScale ? prev : { ...prev, fontScale: clampedScale }
        );
        showTransientZoomBadge();
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    el.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEndOrCancel);
      el.removeEventListener('touchcancel', onTouchEndOrCancel);
      el.removeEventListener('wheel', onWheel);
      if (pinchHideTimerRef.current !== null) {
        window.clearTimeout(pinchHideTimerRef.current);
        pinchHideTimerRef.current = null;
      }
      pinchStateRef.current = null;
    };
  }, []);

  // Smooth bottom mist-emergence reveal across ALL Sefaria tabs (Library, TOC, Reader, Search, Sheets, Saved)
  useEffect(() => {
    const rootEl = sefariaRootRef.current;
    if (!rootEl || typeof window === 'undefined') return;

    const MIST_SELECTOR =
      '[data-sefaria-mist-item="true"], [data-sefaria-sheet-card="true"], [data-sefaria-sheet-block="true"]';
    const MIST_TRANSITION =
      'opacity 540ms cubic-bezier(0.22, 1, 0.36, 1), filter 540ms cubic-bezier(0.22, 1, 0.36, 1), transform 540ms cubic-bezier(0.22, 1, 0.36, 1)';
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const applyMistState = (node: HTMLElement, shouldHideInMist: boolean) => {
      if (!reducedMotion && !node.dataset.sefariaMistInit) {
        node.dataset.sefariaMistInit = '1';
        const prevT = node.style.transition;
        node.style.transition = prevT ? `${prevT}, ${MIST_TRANSITION}` : MIST_TRANSITION;
      }
      const nextState = shouldHideInMist ? 'mist' : 'clear';
      if (node.getAttribute('data-sefaria-mist-state') === nextState) return;
      node.setAttribute('data-sefaria-mist-state', nextState);
      if (shouldHideInMist) {
        node.style.opacity = '0.22';
        node.style.filter = 'blur(5px)';
        node.style.transform = 'translateY(14px)';
      } else {
        node.style.opacity = '1';
        node.style.filter = 'blur(0px)';
        node.style.transform = 'translateY(0px)';
      }
    };

    const thresholdFromBottom = 74;
    const evaluateVisibility = () => {
      const vh = window.innerHeight || 800;
      const limit = vh - thresholdFromBottom;
      const nodes = rootEl.querySelectorAll<HTMLElement>(MIST_SELECTOR);
      nodes.forEach((node) => {
        if (reducedMotion) {
          applyMistState(node, false);
          return;
        }
        const rect = node.getBoundingClientRect();
        const shouldHideInMist = rect.top > 0 && rect.top >= limit;
        applyMistState(node, shouldHideInMist);
      });
    };

    const observer =
      !reducedMotion && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const node = entry.target as HTMLElement;
                const bottomBound =
                  entry.rootBounds?.bottom ?? (window.innerHeight - thresholdFromBottom);
                const shouldHideInMist =
                  !entry.isIntersecting &&
                  entry.boundingClientRect.top > 0 &&
                  entry.boundingClientRect.top >= bottomBound;
                applyMistState(node, shouldHideInMist);
              }
            },
            { root: null, rootMargin: `0px 0px -${thresholdFromBottom}px 0px`, threshold: [0, 0.05] }
          )
        : null;

    const observed = new WeakSet<HTMLElement>();
    const syncTargets = () => {
      const nodes = rootEl.querySelectorAll<HTMLElement>(MIST_SELECTOR);
      nodes.forEach((node) => {
        if (observer && !observed.has(node)) {
          observed.add(node);
          observer.observe(node);
        }
      });
      evaluateVisibility();
    };

    syncTargets();

    let scrollRafId = 0;
    const onScrollOrResize = () => {
      if (scrollRafId) return;
      scrollRafId = window.requestAnimationFrame(() => {
        scrollRafId = 0;
        evaluateVisibility();
      });
    };

    let mutRafId = 0;
    const mutObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (mutRafId) return;
            mutRafId = window.requestAnimationFrame(() => {
              mutRafId = 0;
              syncTargets();
            });
          })
        : null;
    mutObserver?.observe(rootEl, { childList: true, subtree: true });

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      observer?.disconnect();
      mutObserver?.disconnect();
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (scrollRafId) window.cancelAnimationFrame(scrollRafId);
      if (mutRafId) window.cancelAnimationFrame(mutRafId);
    };
  }, [activeTab, readerPage, selectedBookToc, catalogTrail, searchHits, sheets, bookmarks, savedSubTab]);

  // Persist user data automatically
  useEffect(() => {
    saveSefariaSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveSefariaBookmarks(bookmarks);
  }, [bookmarks]);

  useEffect(() => {
    saveSefariaHistory(history);
  }, [history]);

  useEffect(() => {
    saveSefariaSheets(sheets);
  }, [sheets]);

  // Fetch full Sefaria library catalog on mount
  useEffect(() => {
    const controller = new AbortController();
    fetchSefariaCatalog(controller.signal)
      .then((nodes) => {
        if (nodes && nodes.length > 0) {
          setCatalogTree(nodes);
          setCatalogLoadedFromApi(true);
        }
      })
      .catch(() => {
        // fallback starter catalog already displayed
      });
    return () => controller.abort();
  }, []);

  const allFlatBooks = useMemo(() => flattenSefariaCatalog(catalogTree), [catalogTree]);

  // Resolve current catalog node by breadcrumb trail
  const currentCatalogView = useMemo(() => {
    let nodes = catalogTree;
    for (const seg of catalogTrail) {
      const found = nodes.find(
        (n) => n.category === seg && Array.isArray(n.contents)
      );
      if (found && found.contents) {
        nodes = found.contents;
      } else {
        break;
      }
    }
    const subcategories = nodes.filter(
      (n) => n.category && Array.isArray(n.contents) && n.contents.length > 0
    );
    const books = nodes.filter((n) => Boolean(n.title));
    return { subcategories, books };
  }, [catalogTree, catalogTrail]);

  const recordHistory = useCallback((page: SefariaReaderPage) => {
    setHistory((prev) => {
      const filtered = prev.filter((h) => h.ref !== page.sectionRef && h.ref !== page.ref);
      return [
        {
          ref: page.sectionRef || page.ref,
          bookTitle: page.bookTitleKa || page.book,
          heRef: page.heRef,
          category: page.categories[0] || '',
          visitedAt: formatShortTimestamp(),
        },
        ...filtered,
      ].slice(0, 60);
    });
  }, []);

  // Load links for a selected segment
  const loadLinksForSegment = useCallback(async (segRef: string) => {
    setLinksLoading(true);
    setLinksError(null);
    try {
      const items = await fetchSefariaLinks(segRef);
      setSegmentLinks(items);
    } catch {
      setLinksError('კომენტარების ჩატვირთვა ვერ მოხერხდა.');
      setSegmentLinks([]);
    } finally {
      setLinksLoading(false);
    }
  }, []);

  // Open any Sefaria ref directly in the Reader
  const handleOpenRef = useCallback(
    async (
      ref: string,
      options?: { pushReturnFrom?: { ref: string; labelKa: string } }
    ) => {
      const targetRef = ref.trim();
      if (!targetRef) return;

      if (options?.pushReturnFrom) {
        setReaderReturnStack((prev) => [options.pushReturnFrom!, ...prev.slice(0, 8)]);
      }

      setActiveTab('reader');
      setReaderLoading(true);
      setReaderError(null);
      setSelectedSegment(null);
      setSegmentLinks([]);
      autoTranslateAbortRef.current?.abort();

      try {
        const page = await fetchSefariaText(targetRef);
        setReaderPage(page);
        recordHistory(page);

        // Pre-hydrate cached Georgian translations for segments on this page
        const cachedHits: Record<string, string> = {};
        for (const seg of page.segments) {
          const hit = getCachedGeorgianTranslation(`sef:${seg.ref}`);
          if (hit) cachedHits[seg.ref] = hit;
        }
        if (Object.keys(cachedHits).length > 0) {
          setTranslationsMap((prev) => ({ ...prev, ...cachedHits }));
        }

        // If user opened a single specific verse/segment ref, auto-select it
        if (page.segments.length === 1) {
          setSelectedSegment(page.segments[0]);
          loadLinksForSegment(page.segments[0].ref);
        }

        // If continuous audio playback requested next chapter/daf, start it seamlessly
        if (pendingContinuousStartRef.current && page.segments.length > 0) {
          pendingContinuousStartRef.current = false;
          const nextQueue: SefariaTtsPassage[] = page.segments.map((seg) => ({
            id: `seg:${seg.ref}`,
            ref: seg.ref,
            heRef: seg.heRef,
            bookTitleKa: page.bookTitleKa,
            sectionRef: page.sectionRef,
            labelKa: `${page.bookTitleKa} · ${seg.displayLabel || seg.segmentNumber}`,
            hebrewText: seg.hebrewText,
            georgianText: cachedHits[seg.ref] || translationsMap[seg.ref],
            englishText: seg.englishText,
            sourceKind: 'verse',
          }));
          void sefariaTtsEngine.startSession({
            queue: nextQueue,
            startIndex: 0,
            readingMode: 'continuous',
            sourceChoice: sefariaTtsEngine.getSnapshot().sourceChoice,
            autoplay: true,
          });
        }
      } catch (err: unknown) {
        pendingContinuousStartRef.current = false;
        setReaderError(err instanceof Error ? err.message : 'ტექსტის ჩატვირთვა ვერ მოხერხდა.');
      } finally {
        setReaderLoading(false);
      }
    },
    [loadLinksForSegment, recordHistory, translationsMap]
  );

  // Open deep-linked ref when launched from the Gemara Daf slide-up Sefaria drawer
  const handledInitialRefKeyRef = useRef<string>('');
  useEffect(() => {
    const cleanRef = (initialRef || '').trim();
    if (!cleanRef) return;
    const key = `${cleanRef}::${initialRefSeq}`;
    if (handledInitialRefKeyRef.current === key) return;
    handledInitialRefKeyRef.current = key;
    void handleOpenRef(cleanRef);
  }, [initialRef, initialRefSeq, handleOpenRef]);

  // Open a book's Table of Contents
  const handleOpenBookToc = useCallback(async (bookTitle: string) => {
    setActiveTab('library');
    setTocLoading(true);
    setTocError(null);
    setSelectedBookToc(null);
    setTocViewMode('chapters');
    try {
      const toc = await fetchSefariaBookToc(bookTitle);
      setSelectedBookToc(toc);
    } catch (err: unknown) {
      setTocError(err instanceof Error ? err.message : 'წიგნის სარჩევის ჩატვირთვა ვერ მოხერხდა.');
    } finally {
      setTocLoading(false);
    }
  }, []);

  // Translate a single segment on demand
  const handleTranslateSegment = useCallback(
    async (seg: SefariaTextSegment) => {
      if (translationsMap[seg.ref] || translatingRefs[seg.ref]) return;
      setTranslatingRefs((prev) => ({ ...prev, [seg.ref]: true }));
      try {
        const ka = await translateSefariaSegmentKa(seg.ref, seg.hebrewText, seg.englishText);
        if (ka) {
          setTranslationsMap((prev) => ({ ...prev, [seg.ref]: ka }));
        }
      } finally {
        setTranslatingRefs((prev) => ({ ...prev, [seg.ref]: false }));
      }
    },
    [translationsMap, translatingRefs]
  );

  // Batch-translate all visible segments in current chapter (used by button in Mode 1 & automatically in Mode 2)
  const runBatchTranslate = useCallback(
    async (page: SefariaReaderPage, maxCount: number) => {
      autoTranslateAbortRef.current?.abort();
      const controller = new AbortController();
      autoTranslateAbortRef.current = controller;
      setBatchTranslating(true);

      try {
        const targets = page.segments
          .filter((s) => !getCachedGeorgianTranslation(`sef:${s.ref}`))
          .slice(0, maxCount);

        const concurrency = 2;
        let idx = 0;
        const worker = async () => {
          while (idx < targets.length && !controller.signal.aborted) {
            const seg = targets[idx++];
            if (!seg) break;
            setTranslatingRefs((prev) => ({ ...prev, [seg.ref]: true }));
            try {
              const ka = await translateSefariaSegmentKa(
                seg.ref,
                seg.hebrewText,
                seg.englishText
              );
              if (ka && !controller.signal.aborted) {
                setTranslationsMap((prev) => ({ ...prev, [seg.ref]: ka }));
              }
            } finally {
              if (!controller.signal.aborted) {
                setTranslatingRefs((prev) => ({ ...prev, [seg.ref]: false }));
              }
            }
          }
        };

        await Promise.all(Array.from({ length: concurrency }, () => worker()));
      } finally {
        if (!controller.signal.aborted) {
          setBatchTranslating(false);
        }
      }
    },
    []
  );

  // Mode 2 ('stacked-auto') OR English-only segments (no Hebrew): automatically translate into Georgian
  useEffect(() => {
    if (activeTab !== 'reader' || !readerPage) {
      autoTranslateAbortRef.current?.abort();
      setBatchTranslating(false);
      return;
    }

    if (settings.readingMode === 'stacked-auto') {
      runBatchTranslate(readerPage, 16);
    } else {
      const englishOnlySegs = readerPage.segments.filter(
        (s) =>
          !s.hebrewText?.trim() &&
          Boolean(s.englishText?.trim()) &&
          !getCachedGeorgianTranslation(`sef:${s.ref}`)
      );
      if (englishOnlySegs.length > 0) {
        runBatchTranslate({ ...readerPage, segments: englishOnlySegs }, 20);
      } else {
        autoTranslateAbortRef.current?.abort();
        setBatchTranslating(false);
      }
    }
    return () => {
      autoTranslateAbortRef.current?.abort();
    };
  }, [activeTab, readerPage, settings.readingMode, runBatchTranslate]);

  // Auto-translate English book TOC description to Georgian (never display raw English prose)
  useEffect(() => {
    const descEn = selectedBookToc?.descriptionEn?.trim();
    const bookKey = selectedBookToc?.title;
    if (!descEn || !bookKey) return;
    const cacheId = `desc:${bookKey}`;
    const cached = getCachedGeorgianTranslation(`sef:${cacheId}`);
    if (cached) {
      setDescTranslations((prev) => (prev[bookKey] ? prev : { ...prev, [bookKey]: cached }));
      return;
    }
    let cancelled = false;
    translateSefariaSegmentKa(cacheId, '', descEn)
      .then((ka) => {
        if (ka && !cancelled) {
          setDescTranslations((prev) => ({ ...prev, [bookKey]: ka }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedBookToc?.title, selectedBookToc?.descriptionEn]);

  // Auto-translate visible catalog book English short descriptions to Georgian
  useEffect(() => {
    if (activeTab !== 'library' || selectedBookToc || catalogTrail.length === 0) return;
    const targets = currentCatalogView.books
      .slice(0, 36)
      .filter((b) => Boolean(b.title && b.enShortDesc?.trim()));
    if (targets.length === 0) return;

    const cachedBatch: Record<string, string> = {};
    const pending: SefariaCatalogNode[] = [];
    for (const b of targets) {
      const k = b.title!;
      if (descTranslations[k]) continue;
      const hit = getCachedGeorgianTranslation(`sef:desc:${k}`);
      if (hit) cachedBatch[k] = hit;
      else pending.push(b);
    }
    if (Object.keys(cachedBatch).length > 0) {
      setDescTranslations((prev) => ({ ...prev, ...cachedBatch }));
    }
    if (pending.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const book of pending.slice(0, 12)) {
        if (cancelled || !book.title || !book.enShortDesc) break;
        const ka = await translateSefariaSegmentKa(`desc:${book.title}`, '', book.enShortDesc).catch(
          () => ''
        );
        if (ka && !cancelled) {
          setDescTranslations((prev) => ({ ...prev, [book.title!]: ka }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    selectedBookToc,
    catalogTrail,
    currentCatalogView.books,
    descTranslations,
  ]);

  // Auto-translate English snippets AND Hebrew snippets (when user searched in Georgian) into Georgian
  useEffect(() => {
    if (activeTab !== 'search' || searchHits.length === 0) return;
    const searchedInGeorgian = hasGeorgianScript(searchSubmittedQuery);
    const cachedHits: Record<string, string> = {};
    const pending: Array<{ ref: string; heText: string; enText: string }> = [];

    for (const hit of searchHits.slice(0, 25)) {
      const cleanSnip = cleanSefariaText(hit.snippet);
      if (!cleanSnip) continue;
      const isHeb = hasHebrewScript(cleanSnip);
      const isEn = !isHeb && containsLatinScript(cleanSnip);
      if (!isEn && !(searchedInGeorgian && isHeb)) continue;
      if (snippetTranslations[hit.ref]) continue;
      const cached = getCachedGeorgianTranslation(`sef:snip:${hit.ref}`);
      if (cached) {
        cachedHits[hit.ref] = cached;
      } else {
        pending.push({
          ref: hit.ref,
          heText: isHeb ? cleanSnip : '',
          enText: isEn ? cleanSnip : '',
        });
      }
    }
    if (Object.keys(cachedHits).length > 0) {
      setSnippetTranslations((prev) => ({ ...prev, ...cachedHits }));
    }
    if (pending.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const item of pending.slice(0, 12)) {
        if (cancelled) break;
        const ka = await translateSefariaSegmentKa(
          `snip:${item.ref}`,
          item.heText,
          item.enText
        ).catch(() => '');
        if (ka && !cancelled) {
          setSnippetTranslations((prev) => ({ ...prev, [item.ref]: ka }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, searchHits, searchSubmittedQuery, snippetTranslations]);

  // Build TTS passage queue for the active Reader chapter/daf
  const readerPassages = useMemo<SefariaTtsPassage[]>(() => {
    if (!readerPage) return [];
    return readerPage.segments.map((seg) => ({
      id: `seg:${seg.ref}`,
      ref: seg.ref,
      heRef: seg.heRef,
      bookTitleKa: readerPage.bookTitleKa,
      sectionRef: readerPage.sectionRef,
      labelKa: `${readerPage.bookTitleKa} · ${seg.displayLabel || seg.segmentNumber}`,
      hebrewText: seg.hebrewText,
      georgianText: translationsMap[seg.ref],
      englishText: seg.englishText,
      sourceKind: 'verse',
    }));
  }, [readerPage, translationsMap]);

  // Subscribe to TTS engine state & persist audio settings
  useEffect(() => {
    sefariaTtsEngine.syncSettings(audioSettings);
    saveSefariaAudioSettings(audioSettings);
  }, [audioSettings]);

  useEffect(() => {
    const unsubscribe = sefariaTtsEngine.subscribe((snap) => {
      setAudioSnapshot(snap);
      if (!snap.isOpen) {
        setSavedAudioPos(loadSefariaAudioLastPosition());
      }
    });
    return unsubscribe;
  }, []);

  // Probe server TTS availability lazily when audio player opens
  useEffect(() => {
    if (audioSnapshot.isOpen && audioSnapshot.cloudAvailable === null) {
      void sefariaTtsEngine.probeCapabilities();
    }
  }, [audioSnapshot.isOpen, audioSnapshot.cloudAvailable]);

  // Keep active reader passage queue synced with live Georgian translations
  useEffect(() => {
    if (
      audioSnapshot.isOpen &&
      readerPage &&
      readerPassages.length > 0 &&
      audioSnapshot.queue.some((q) => q.sectionRef === readerPage.sectionRef)
    ) {
      sefariaTtsEngine.updateQueuePassages(readerPassages);
    }
  }, [audioSnapshot.isOpen, audioSnapshot.queue, readerPage, readerPassages]);

  // Connect chapter Prev / Next navigation to TTS engine for continuous reading & skip buttons
  useEffect(() => {
    sefariaTtsEngine.setSectionNavCallback((dir) => {
      if (!readerPage) return;
      if (dir === 'next' && readerPage.next) {
        pendingContinuousStartRef.current = true;
        void handleOpenRef(readerPage.next);
      } else if (dir === 'prev' && readerPage.prev) {
        pendingContinuousStartRef.current = true;
        void handleOpenRef(readerPage.prev);
      }
    });
    return () => sefariaTtsEngine.setSectionNavCallback(null);
  }, [readerPage, handleOpenRef]);

  // Connect async Georgian translation resolver so selecting Georgian audio auto-translates any untranslated passage or commentary
  const translationsMapRef = useRef(translationsMap);
  translationsMapRef.current = translationsMap;
  useEffect(() => {
    sefariaTtsEngine.setGeorgianTranslationResolver(async (passage) => {
      const existing =
        translationsMapRef.current[passage.ref] ||
        getCachedGeorgianTranslation(`sef:${passage.ref}`);
      if (existing && hasGeorgianScript(existing)) {
        return existing;
      }
      const ka = await translateSefariaSegmentKa(
        passage.ref,
        passage.hebrewText,
        passage.englishText
      );
      if (ka && hasGeorgianScript(ka)) {
        setTranslationsMap((prev) => ({ ...prev, [passage.ref]: ka }));
        return ka;
      }
      return null;
    });
    return () => sefariaTtsEngine.setGeorgianTranslationResolver(null);
  }, []);

  const resolveAudioSourceChoice = useCallback(
    (passage: SefariaTtsPassage): SefariaAudioSourceChoice => {
      if (audioSettings.preferredLanguage === 'ka') return 'ka';
      if (audioSettings.preferredLanguage === 'he') return 'original';
      if (audioSettings.preferredLanguage === 'en') return 'en';
      if (passage.georgianText?.trim()) return 'ka';
      if (passage.hebrewText?.trim()) return 'original';
      if (passage.englishText?.trim()) return 'en';
      return 'original';
    },
    [audioSettings.preferredLanguage]
  );

  const handleUpdateAudioSettings = useCallback(
    (patch: Partial<SefariaAudioSettings>) => {
      setAudioSettings((prev) => {
        const next = { ...prev, ...patch };
        sefariaTtsEngine.syncSettings(next);
        return next;
      });
    },
    []
  );

  const handlePlayAudioPassage = useCallback(
    (passage: SefariaTtsPassage, mode: SefariaTtsReadingMode = 'paragraph') => {
      setContextualAnchor(null);
      const idxInReader = readerPassages.findIndex(
        (p) => p.ref === passage.ref || p.id === passage.id
      );
      const queue = idxInReader >= 0 ? readerPassages : [passage];
      const startIndex = idxInReader >= 0 ? idxInReader : 0;
      const startQueue =
        idxInReader >= 0 && passage.selectedExcerpt
          ? queue.map((item, i) =>
              i === startIndex ? { ...item, selectedExcerpt: passage.selectedExcerpt } : item
            )
          : queue;

      void sefariaTtsEngine.startSession({
        queue: startQueue,
        startIndex,
        readingMode: mode,
        sourceChoice: passage.selectedExcerpt
          ? detectTextLanguage(passage.selectedExcerpt) === 'ka'
            ? 'ka'
            : detectTextLanguage(passage.selectedExcerpt) === 'en'
              ? 'en'
              : 'original'
          : resolveAudioSourceChoice(passage),
        autoplay: true,
      });
    },
    [readerPassages, resolveAudioSourceChoice]
  );

  const handlePlayAudioQueue = useCallback(
    (queue: SefariaTtsPassage[], startIndex = 0, mode: SefariaTtsReadingMode = 'chapter') => {
      setContextualAnchor(null);
      const target = queue[startIndex] || queue[0];
      if (!target) return;
      void sefariaTtsEngine.startSession({
        queue,
        startIndex,
        readingMode: mode,
        sourceChoice: resolveAudioSourceChoice(target),
        autoplay: true,
      });
    },
    [resolveAudioSourceChoice]
  );

  // Detect text selection inside supported readable areas to reveal contextual "აუდიო კითხვა" trigger
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    let rafId = 0;

    const evaluateSelection = () => {
      const rootEl = sefariaContentZoneRef.current;
      if (!rootEl) return;
      const sel = window.getSelection?.();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setContextualAnchor((prev) => (prev && !prev.hasSelection ? prev : null));
        return;
      }

      const selectedText = sel.toString().trim();
      if (selectedText.length < 2) {
        setContextualAnchor((prev) => (prev && !prev.hasSelection ? prev : null));
        return;
      }

      const range = sel.getRangeAt(0);
      const commonNode = range.commonAncestorContainer;
      const anchorEl =
        commonNode instanceof HTMLElement ? commonNode : commonNode?.parentElement ?? null;
      if (!anchorEl || !rootEl.contains(anchorEl)) return;
      if (
        anchorEl.closest(
          '[data-sefaria-audio-player="true"], [data-sefaria-audio-mini="true"], [data-sefaria-audio-trigger="true"], [data-sefaria-bottom-nav="true"], input, textarea'
        )
      ) {
        return;
      }

      const passageHost = anchorEl.closest(
        '[data-sefaria-audio-passage], [data-sefaria-segment]'
      ) as HTMLElement | null;

      let passage: SefariaTtsPassage | null = null;
      const segRef = passageHost?.getAttribute('data-sefaria-segment');
      if (segRef && readerPage) {
        const seg = readerPage.segments.find((s) => s.ref === segRef);
        if (seg) {
          passage = {
            id: `seg:${seg.ref}`,
            ref: seg.ref,
            heRef: seg.heRef,
            bookTitleKa: readerPage.bookTitleKa,
            sectionRef: readerPage.sectionRef,
            labelKa: `${readerPage.bookTitleKa} · ${seg.displayLabel || seg.segmentNumber}`,
            hebrewText: seg.hebrewText,
            georgianText: translationsMap[seg.ref],
            englishText: seg.englishText,
            selectedExcerpt: selectedText,
            sourceKind: 'selection',
          };
        }
      }

      if (!passage && passageHost) {
        const refAttr = passageHost.getAttribute('data-sefaria-audio-passage') || 'selection';
        const bookAttr = passageHost.getAttribute('data-sefaria-audio-book') || 'სეფარია';
        const heAttr = passageHost.getAttribute('data-sefaria-audio-he') || '';
        const kaAttr = passageHost.getAttribute('data-sefaria-audio-ka') || '';
        const enAttr = passageHost.getAttribute('data-sefaria-audio-en') || '';
        const heRefAttr = passageHost.getAttribute('data-sefaria-audio-heref') || '';
        const kindAttr =
          (passageHost.getAttribute('data-sefaria-audio-kind') as SefariaTtsPassage['sourceKind']) ||
          'selection';
        passage = {
          id: `sel:${refAttr}`,
          ref: refAttr,
          heRef: heRefAttr,
          bookTitleKa: bookAttr,
          sectionRef: refAttr,
          labelKa: localizeRefKa(refAttr).fullKa || bookAttr,
          hebrewText: heAttr,
          georgianText: kaAttr || undefined,
          englishText: enAttr || undefined,
          selectedExcerpt: selectedText,
          sourceKind: kindAttr,
        };
      }

      if (!passage) {
        const detected = detectTextLanguage(selectedText);
        passage = {
          id: `sel:free:${selectedText.slice(0, 24)}`,
          ref: readerPage?.sectionRef || 'სეფარია',
          heRef: readerPage?.heRef || '',
          bookTitleKa: readerPage?.bookTitleKa || 'სეფარია',
          sectionRef: readerPage?.sectionRef || 'სეფარია',
          labelKa: 'მონიშნული ტექსტი',
          hebrewText: detected === 'he' ? selectedText : '',
          georgianText: detected === 'ka' ? selectedText : undefined,
          englishText: detected === 'en' ? selectedText : undefined,
          selectedExcerpt: selectedText,
          sourceKind: 'selection',
        };
      }

      const rawRect = range.getBoundingClientRect();
      const hostRect = passageHost?.getBoundingClientRect() || anchorEl.getBoundingClientRect();
      const rect =
        rawRect.width > 0 || rawRect.height > 0
          ? {
              left: rawRect.left,
              top: rawRect.top,
              right: rawRect.right,
              bottom: rawRect.bottom,
              width: rawRect.width,
              height: rawRect.height,
            }
          : {
              left: hostRect.left || 16,
              top: hostRect.top || 160,
              right: hostRect.right || 260,
              bottom: hostRect.bottom || 200,
              width: hostRect.width || 240,
              height: hostRect.height || 40,
            };

      setContextualAnchor({
        rect,
        passage,
        hasSelection: true,
      });
    };

    const scheduleEval = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(evaluateSelection);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextualAnchor) {
          setContextualAnchor(null);
        } else if (settingsPopoverOpen) {
          setSettingsPopoverOpen(false);
        } else if (onReturnToDaf) {
          onReturnToDaf();
        }
      }
    };

    document.addEventListener('selectionchange', scheduleEval);
    document.addEventListener('mouseup', scheduleEval);
    document.addEventListener('touchend', scheduleEval, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('selectionchange', scheduleEval);
      document.removeEventListener('mouseup', scheduleEval);
      document.removeEventListener('touchend', scheduleEval);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [readerPage, translationsMap, contextualAnchor, settingsPopoverOpen, onReturnToDaf]);

  // Select a segment in Reader -> open Connections sidebar/drawer
  const handleSelectSegment = (seg: SefariaTextSegment) => {
    if (selectedSegment?.ref === seg.ref) {
      setSelectedSegment(null);
      return;
    }
    setSelectedSegment(seg);
    loadLinksForSegment(seg.ref);
  };

  // Toggle Bookmark for any ref (chapter or specific segment)
  const isRefBookmarked = useCallback(
    (ref: string) => bookmarks.some((b) => b.ref === ref),
    [bookmarks]
  );

  const toggleBookmark = useCallback(
    (payload: { ref: string; bookTitle: string; heRef: string; excerptHe: string }) => {
      setBookmarks((prev) => {
        const exists = prev.some((b) => b.ref === payload.ref);
        if (exists) {
          return prev.filter((b) => b.ref !== payload.ref);
        }
        return [
          {
            id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            ref: payload.ref,
            bookTitle: payload.bookTitle,
            heRef: payload.heRef,
            excerptHe: payload.excerptHe.slice(0, 140),
            savedAt: formatShortTimestamp(),
          },
          ...prev,
        ];
      });
    },
    []
  );

  // Source Sheets CRUD handlers
  const handleCreateSheet = (title: string, description: string) => {
    const now = formatShortTimestamp();
    const sheet: SefariaSourceSheet = {
      id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      description,
      createdAt: now,
      updatedAt: now,
      blocks: [],
    };
    setSheets((prev) => [sheet, ...prev]);
    setActiveSheetId(sheet.id);
  };

  const handleAddToSheet = (
    sheetId: string | 'NEW',
    payload: {
      ref: string;
      heRef: string;
      sourceTitleKa: string;
      hebrewText: string;
      georgianText?: string;
    },
    newSheetTitle?: string
  ) => {
    const now = formatShortTimestamp();
    const newBlock = {
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'source' as const,
      ...payload,
    };

    if (sheetId === 'NEW') {
      const sheet: SefariaSourceSheet = {
        id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newSheetTitle || `${payload.sourceTitleKa}`,
        description: '',
        createdAt: now,
        updatedAt: now,
        blocks: [newBlock],
      };
      setSheets((prev) => [sheet, ...prev]);
      return;
    }

    setSheets((prev) =>
      prev.map((s) =>
        s.id === sheetId
          ? { ...s, updatedAt: now, blocks: [...s.blocks, newBlock] }
          : s
      )
    );
  };

  const handleUpdateSheetMeta = (id: string, title: string, description: string) => {
    setSheets((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, title, description, updatedAt: formatShortTimestamp() } : s
      )
    );
  };

  const handleDeleteSheet = (id: string) => {
    setSheets((prev) => prev.filter((s) => s.id !== id));
    if (activeSheetId === id) setActiveSheetId(null);
  };

  const handleAddNoteBlock = (sheetId: string, noteText: string) => {
    const now = formatShortTimestamp();
    setSheets((prev) =>
      prev.map((s) =>
        s.id === sheetId
          ? {
              ...s,
              updatedAt: now,
              blocks: [
                ...s.blocks,
                {
                  id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  kind: 'note',
                  noteText,
                },
              ],
            }
          : s
      )
    );
  };

  const handleUpdateNoteBlock = (sheetId: string, blockId: string, noteText: string) => {
    const now = formatShortTimestamp();
    setSheets((prev) =>
      prev.map((s) =>
        s.id === sheetId
          ? {
              ...s,
              updatedAt: now,
              blocks: s.blocks.map((b) =>
                b.id === blockId ? { ...b, noteText } : b
              ),
            }
          : s
      )
    );
  };

  const handleMoveBlock = (sheetId: string, blockId: string, direction: 'up' | 'down') => {
    setSheets((prev) =>
      prev.map((s) => {
        if (s.id !== sheetId) return s;
        const idx = s.blocks.findIndex((b) => b.id === blockId);
        if (idx === -1) return s;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= s.blocks.length) return s;
        const nextBlocks = [...s.blocks];
        const [moved] = nextBlocks.splice(idx, 1);
        nextBlocks.splice(targetIdx, 0, moved);
        return { ...s, updatedAt: formatShortTimestamp(), blocks: nextBlocks };
      })
    );
  };

  const handleDeleteBlock = (sheetId: string, blockId: string) => {
    setSheets((prev) =>
      prev.map((s) =>
        s.id === sheetId
          ? {
              ...s,
              updatedAt: formatShortTimestamp(),
              blocks: s.blocks.filter((b) => b.id !== blockId),
            }
          : s
      )
    );
  };

  // Global Library Search execution
  const runGlobalSearch = useCallback(
    async (queryStr: string, catFilter: string, appendStart = 0) => {
      const trimmed = queryStr.trim();
      if (!trimmed) {
        setSearchHits([]);
        setSearchTotal(0);
        setSearchSubmittedQuery('');
        setSearchResolvedQueries([]);
        return;
      }
      setSearchLoading(true);
      setSearchError(null);
      setSearchSubmittedQuery(trimmed);
      if (appendStart === 0) {
        setSearchResolvedQueries([]);
      }
      try {
        const res = await searchSefariaLibrary(
          trimmed,
          catFilter ? [catFilter] : [],
          20,
          appendStart
        );
        setSearchHits((prev) => (appendStart > 0 ? [...prev, ...res.hits] : res.hits));
        setSearchTotal(res.total);
        if (res.resolvedQueries && res.resolvedQueries.length > 0) {
          setSearchResolvedQueries(res.resolvedQueries);
        }
      } catch (err: unknown) {
        setSearchError(err instanceof Error ? err.message : 'ძიება დროებით მიუწვდომელია.');
      } finally {
        setSearchLoading(false);
      }
    },
    []
  );

  // Instant local book title + Georgian synonym matching inside Global Search
  const matchingCatalogBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allFlatBooks
      .filter((b) => {
        if (searchCategoryFilter && !b.categories.includes(searchCategoryFilter)) {
          return false;
        }
        return matchesCatalogBookGeorgian(b, q);
      })
      .slice(0, 12);
  }, [allFlatBooks, searchQuery, searchCategoryFilter]);

  const directRefMatch = useMemo(
    () => resolveGeorgianBookRefQuery(searchQuery, allFlatBooks),
    [searchQuery, allFlatBooks]
  );

  // --- Editorial Theme Surface Tokens ---
  const themeDark = settings.paperTheme === 'dark';
  const themeSepia = settings.paperTheme === 'sepia';

  const rootSurface = themeDark
    ? 'bg-[#161514] text-[#F2EDE6]'
    : themeSepia
      ? 'bg-[#F6EFE2] text-[#2B2118]'
      : 'bg-[#FFFFFF] text-[#1C1917]';

  const headerSurface = themeDark
    ? 'bg-[#1B1917]/95 border-[#332F2B] text-[#F2EDE6]'
    : themeSepia
      ? 'bg-[#EFE6D5]/95 border-[#D9CCB4] text-[#2B2118]'
      : 'bg-[#FFFFFF]/95 border-[#E7E3DC] text-[#1C1917]';

  const cardSurface = themeDark
    ? 'bg-[#201E1C] border-[#35312D] text-[#F2EDE6]'
    : themeSepia
      ? 'bg-[#FAF3E6] border-[#DDD0B8] text-[#2B2118]'
      : 'bg-[#FFFFFF] border-[#E7E3DC] text-[#1C1917]';

  const subtleSurface = themeDark
    ? 'bg-[#1C1A18] border-[#332F2B] text-[#E6DFD5]'
    : themeSepia
      ? 'bg-[#EFE6D5] border-[#D9CCB4] text-[#2B2118]'
      : 'bg-[#FBF9F5] border-[#E7E3DC] text-[#1C1917]';

  const mutedText = themeDark
    ? 'text-[#A8A095]'
    : themeSepia
      ? 'text-[#73604B]'
      : 'text-[#6B655E]';

  const accentText = themeDark ? 'text-[#7CB8F8]' : 'text-[#1E4E79]';
  const dividerClass = themeDark
    ? 'border-[#332F2B]'
    : themeSepia
      ? 'border-[#D9CCB4]'
      : 'border-[#E7E3DC]';

  const readingModeLabels: Record<SefariaReadingMode, { short: string; title: string; desc: string }> = {
    parallel: {
      short: 'პარალელური',
      title: '1. პარალელური (მოთხოვნით თარგმნა)',
      desc: 'ებრაული და ქართული გვერდიგვერდ — თარგმნით მხოლოდ სასურველ მუხლს ან მთელ თავს.',
    },
    'stacked-auto': {
      short: 'ავტო ქართული',
      title: '2. ავტომატური ქართული (ებრაულის ქვეშ)',
      desc: 'ებრაული ორიგინალის ქვემოთ ავტომატურად იტვირთება ქართული თარგმანი.',
    },
    'hebrew-tap': {
      short: 'მხოლოდ ებრაული',
      title: '3. სუფთა ებრაული (დაჭერაზე განმარტებით)',
      desc: 'მხოლოდ ებრაული ტექსტი; სტრიქონზე დაჭერით გვერდით იხსნება ქართული თარგმანი და კომენტარები.',
    },
  };

  return (
    <div
      ref={sefariaRootRef}
      data-sefaria-georgia-root="true"
      style={{
        paddingBottom:
          audioSnapshot.isOpen && !audioSnapshot.isMinimized ? '292px' : undefined,
      }}
      className={`min-h-[calc(100dvh-12px)] w-full flex flex-col transition-colors duration-200 pb-32 sm:pb-36 touch-pan-y ${rootSurface}`}
    >
      {/* ===================================================================== */}
      {/* CLEAN RESPONSIVE EDITORIAL TOP BAR (Zero Clipping on Mobile & Desktop)*/}
      {/* ===================================================================== */}
      <header
        data-sefaria-top-panel="true"
        className={`sticky top-0 z-40 border-b backdrop-blur-md px-3 sm:px-6 ${headerSurface}`}
      >
        <div className="max-w-7xl mx-auto flex flex-nowrap items-center justify-between gap-x-2 min-h-[50px] md:h-14 py-1 md:py-0">
          {/* Zone 1: Menu + Back to Globe + Wordmark */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink order-1">
            <button
              type="button"
              onClick={onOpenMainMenu}
              aria-label="მთავარი მენიუ"
              title="მთავარი მენიუ"
              className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none"
            >
              <AxialRotatingSphereCanvas accentColor="#B58932" idx={1} />
              <AnimatedGlobeIconWrapper duration={5}>
                <Menu className="w-4 h-4 shrink-0" />
              </AnimatedGlobeIconWrapper>
            </button>
            <button
              type="button"
              onClick={onBackToGlobe}
              aria-label="გლობუსზე დაბრუნება"
              title="გლობუსზე დაბრუნება"
              className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none"
            >
              <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={2} />
              <AnimatedGlobeIconWrapper duration={5.4}>
                <Globe className="w-4 h-4 shrink-0" />
              </AnimatedGlobeIconWrapper>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('library');
                setSelectedBookToc(null);
                setCatalogTrail([]);
              }}
              className="text-base sm:text-lg font-bold tracking-tight whitespace-nowrap truncate cursor-pointer hover:opacity-80"
            >
              სეფარია
            </button>
          </div>

          {/* Zone 2: Top-Right Chavruta + Display Settings Sphere Pill + Titleless Return Crystal Sphere */}
          <div className="relative flex items-center gap-2 shrink-0 order-2">
            <button
              type="button"
              data-testid="sefaria-chavruta-toggle"
              aria-pressed={isChavrutaOpen}
              aria-label="Chavruta AI სწავლა"
              title="Chavruta AI — ცოცხალი სასწავლო პარტნიორი"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('talmud-toggle-ai-chavruta'));
              }}
              className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all hover:brightness-105 active:scale-95 ${
                isChavrutaOpen
                  ? 'bg-gradient-to-b from-amber-400 to-amber-500 border-amber-200 text-stone-950 shadow-[0_0_14px_rgba(245,198,92,0.4)]'
                  : isDark
                    ? 'bg-[#251B14] border-[#D4A44A]/50 text-[#F2D89D]'
                    : 'bg-[#FFFDF8] border-[#8B5A2B]/45 text-[#5C3A16]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Chavruta</span>
            </button>
            <button
              type="button"
              aria-expanded={settingsPopoverOpen}
              aria-label="კითხვის და თარგმანის პარამეტრები"
              onClick={() => setSettingsPopoverOpen((v) => !v)}
              className={`min-h-[34px] sm:min-h-[38px] pl-1 pr-2 sm:pr-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all hover:brightness-105 active:scale-95 ${
                settingsPopoverOpen
                  ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                  : isDark
                    ? 'bg-[#251B14] border-white/55 text-[#F6EFE4]'
                    : 'bg-[#FFFDF8] border-[#8B5A2B]/45 text-[#22170E]'
              }`}
            >
              <span
                aria-hidden="true"
                className="crystal-orb relative overflow-hidden w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] rounded-full inline-flex items-center justify-center shrink-0"
              >
                <AxialRotatingSphereCanvas accentColor="#B58932" idx={3} />
                <AnimatedGlobeIconWrapper duration={5.6}>
                  <Type className="w-3.5 h-3.5 shrink-0" />
                </AnimatedGlobeIconWrapper>
              </span>
              <span>აა</span>
            </button>

            {onReturnToDaf && (
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-sefaria-return-to-daf="true"
                  onClick={onReturnToDaf}
                  aria-label={returnToDafLabel ? `უკან · ${returnToDafLabel}` : 'წინა ინტერფეისში დაბრუნება'}
                  title={returnToDafLabel ? `უკან · ${returnToDafLabel}` : 'წინა ინტერფეისში დაბრუნება'}
                  className="crystal-orb relative overflow-hidden w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer focus:outline-none"
                >
                  <AxialRotatingSphereCanvas accentColor="#DFC27C" idx={4} />
                  <AnimatedGlobeIconWrapper duration={5.2}>
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                  </AnimatedGlobeIconWrapper>
                </button>
                <button
                  type="button"
                  data-sefaria-full-close-btn="true"
                  onClick={onReturnToDaf}
                  aria-label="სეფარიას დახურვა"
                  title="სეფარიას დახურვა (Esc)"
                  className={`min-w-[34px] min-h-[34px] sm:w-[38px] sm:h-[38px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer transition-all hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                    isDark
                      ? 'bg-[#2A2018] border-[#D4A44A]/55 text-[#F6EFE4] hover:bg-[#3A2A1E]'
                      : 'bg-[#FFFDF8] border-[#8B5A2B]/45 text-[#22170E] hover:bg-[#F3E9D8]'
                  }`}
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            )}

            {/* Display & 3-Mode Reading Settings Popover */}
            {settingsPopoverOpen && (
              <div
                role="dialog"
                aria-label="წამკითხველის პარამეტრები"
                data-sefaria-settings-popover="true"
                className={`absolute right-0 mt-2 w-[310px] sm:w-[340px] max-w-[calc(100vw-24px)] rounded-xl border shadow-xl p-4 space-y-4 z-50 ${cardSurface}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">კითხვის პარამეტრები</h3>
                  <button
                    type="button"
                    onClick={() => setSettingsPopoverOpen(false)}
                    aria-label="პარამეტრების დახურვა"
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* 3-Mode Switch: Parallel / Stacked-Auto / Hebrew-Tap */}
                <div className="space-y-1.5">
                  <span className={`block text-xs font-semibold ${mutedText}`}>
                    ტექსტისა და თარგმანის რეჟიმი
                  </span>
                  <div className="space-y-1.5">
                    {(['parallel', 'stacked-auto', 'hebrew-tap'] as SefariaReadingMode[]).map(
                      (mode) => {
                        const active = settings.readingMode === mode;
                        const info = readingModeLabels[mode];
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setSettings((prev) => ({ ...prev, readingMode: mode }))
                            }
                            className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1E4E79] bg-[#1E4E79]/10'
                                : `${dividerClass} hover:bg-black/5 dark:hover:bg-white/5`
                            }`}
                          >
                            <div className="text-xs font-bold">{info.title}</div>
                            <div className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>
                              {info.desc}
                            </div>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Paper Theme */}
                <div className="space-y-1.5">
                  <span className={`block text-xs font-semibold ${mutedText}`}>
                    ქაღალდის ფერი
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'light', label: 'ნათელი', bg: '#FFFFFF', fg: '#1C1917' },
                        { id: 'sepia', label: 'სეპია', bg: '#F6EFE2', fg: '#2B2118' },
                        { id: 'dark', label: 'მუქი', bg: '#161514', fg: '#F2EDE6' },
                      ] as Array<{
                        id: SefariaPaperTheme;
                        label: string;
                        bg: string;
                        fg: string;
                      }>
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={settings.paperTheme === t.id}
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, paperTheme: t.id }))
                        }
                        style={{ backgroundColor: t.bg, color: t.fg }}
                        className={`min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer ${
                          settings.paperTheme === t.id
                            ? 'ring-2 ring-[#1E4E79] border-[#1E4E79]'
                            : 'border-stone-300 dark:border-stone-700'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Size + Nikud */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <span className={`block text-xs font-semibold ${mutedText}`}>
                      შრიფტი
                    </span>
                    <div className={`flex items-center justify-between rounded-lg border p-0.5 ${dividerClass}`}>
                      <button
                        type="button"
                        aria-label="შრიფტის დაპატარავება"
                        onClick={() =>
                          setSettings((prev) => ({
                            ...prev,
                            fontScale: Math.max(0.7, Number((prev.fontScale - 0.1).toFixed(2))),
                          }))
                        }
                        className="min-h-[34px] flex-1 text-xs font-bold cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 rounded"
                      >
                        ა-
                      </button>
                      <span className="text-[11px] tabular-nums px-1">
                        {Math.round(settings.fontScale * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="შრიფტის გაზრდა"
                        onClick={() =>
                          setSettings((prev) => ({
                            ...prev,
                            fontScale: Math.min(2.4, Number((prev.fontScale + 0.1).toFixed(2))),
                          }))
                        }
                        className="min-h-[34px] flex-1 text-xs font-bold cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 rounded"
                      >
                        ა+
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className={`block text-xs font-semibold ${mutedText}`}>
                      ნიკუდი (ניקוד)
                    </span>
                    <button
                      type="button"
                      aria-pressed={settings.showNikud}
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, showNikud: !prev.showNikud }))
                      }
                      className={`w-full min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        settings.showNikud
                          ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                          : cardSurface
                      }`}
                    >
                      {settings.showNikud ? 'ჩართულია' : 'გამორთულია'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Scoped text-only scale overrides across all Sefaria content tabs (keeps header, bottom nav & screen fixed) */}
      <style>{`
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-\\[11px\\] { font-size: calc(11px * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-xs { font-size: calc(0.75rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-sm { font-size: calc(0.875rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-base { font-size: calc(1rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-lg { font-size: calc(1.125rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-xl { font-size: calc(1.25rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-2xl { font-size: calc(1.5rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-3xl { font-size: calc(1.875rem * var(--sefaria-font-scale, 1)); }
        [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .text-4xl { font-size: calc(2.25rem * var(--sefaria-font-scale, 1)); }
        @media (min-width: 640px) {
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-xs { font-size: calc(0.75rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-sm { font-size: calc(0.875rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-base { font-size: calc(1rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-lg { font-size: calc(1.125rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-xl { font-size: calc(1.25rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-2xl { font-size: calc(1.5rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-3xl { font-size: calc(1.875rem * var(--sefaria-font-scale, 1)); }
          [data-sefaria-content-zone="true"][data-sefaria-scaled="true"] .sm\\:text-4xl { font-size: calc(2.25rem * var(--sefaria-font-scale, 1)); }
        }
      `}</style>

      {/* Transient live % badge shown ONLY while two-finger text zooming anywhere in Sefaria */}
      {isPinchingText && (
        <div
          role="status"
          data-sefaria-pinch-indicator="true"
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-3 py-1 rounded-full border shadow-md text-xs font-bold tabular-nums ${cardSurface}`}
        >
          ტექსტი · {Math.round(settings.fontScale * 100)}%
        </div>
      )}

      {/* ALL SEFARIA CONTENT TABS WRAPPER (Two-Finger Text Pinch-Zoom Zone) */}
      <div
        ref={sefariaContentZoneRef}
        data-sefaria-content-zone="true"
        data-sefaria-scaled={settings.fontScale !== 1 ? 'true' : 'false'}
        style={{ '--sefaria-font-scale': String(settings.fontScale) } as React.CSSProperties}
        onClickCapture={(e) => {
          if (suppressSegmentTapRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="flex-1 flex flex-col min-h-0 w-full"
      >
      {/* ===================================================================== */}
      {/* TAB 1: FULL SEFARIA LIBRARY CATALOG & BOOK TABLE OF CONTENTS          */}
      {/* ===================================================================== */}
      {activeTab === 'library' && (
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
          {selectedBookToc || tocLoading || tocError ? (
            /* Book Table of Contents View */
            <div className="space-y-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedBookToc(null);
                  setTocError(null);
                }}
                className={`min-h-[38px] text-xs font-semibold inline-flex items-center gap-1.5 hover:underline cursor-pointer ${accentText}`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>უკან ბიბლიოთეკაში</span>
              </button>

              {tocLoading ? (
                <div className="py-12 flex flex-col items-center gap-3">
                  <Loader2 className={`w-6 h-6 animate-spin ${accentText}`} />
                  <p className={`text-sm ${mutedText}`}>იტვირთება წიგნის სარჩევი...</p>
                </div>
              ) : tocError ? (
                <div className={`rounded-xl border p-6 text-center space-y-3 ${subtleSurface}`}>
                  <p className="text-sm font-semibold">{tocError}</p>
                  <button
                    type="button"
                    onClick={() => setSelectedBookToc(null)}
                    className="min-h-[38px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
                  >
                    ბიბლიოთეკაში დაბრუნება
                  </button>
                </div>
              ) : selectedBookToc ? (
                <div className="space-y-6">
                  <div
                    style={{
                      borderTopColor: getCategoryAccentHex(selectedBookToc.categories),
                      borderTopWidth: '4px',
                    }}
                    className={`rounded-xl border p-5 sm:p-6 space-y-2 ${cardSurface}`}
                  >
                    <div className={`text-xs ${mutedText}`}>
                      {selectedBookToc.categories.map(localizeCategoryKa).join(' · ')}
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
                      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                        {localizeBookTitleKa(selectedBookToc.titleKa || selectedBookToc.title)}
                      </h1>
                      {selectedBookToc.heTitle && !containsLatinScript(selectedBookToc.heTitle) && (
                        <span
                          dir="rtl"
                          lang="he"
                          className="font-serif text-xl sm:text-2xl font-bold opacity-85"
                        >
                          {selectedBookToc.heTitle}
                        </span>
                      )}
                    </div>
                    {(descTranslations[selectedBookToc.title] ||
                      selectedBookToc.descriptionHe ||
                      selectedBookToc.descriptionEn) && (
                      <div className="space-y-1.5 pt-1 max-w-3xl">
                        {descTranslations[selectedBookToc.title] ? (
                          <p className={`text-sm leading-relaxed ${mutedText}`}>
                            {descTranslations[selectedBookToc.title]}
                          </p>
                        ) : selectedBookToc.descriptionEn ? (
                          <p className={`text-xs italic ${mutedText}`}>
                            აღწერა ითარგმნება ქართულად...
                          </p>
                        ) : null}
                        {selectedBookToc.descriptionHe && (
                          <p
                            dir="rtl"
                            lang="he"
                            className={`font-serif text-sm text-right leading-relaxed ${mutedText}`}
                          >
                            {selectedBookToc.descriptionHe}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <h2 className="text-sm font-bold">
                        {tocViewMode === 'parashiyot' && selectedBookToc.parashiyot?.length
                          ? `კვირის თავები — ფარაშები (${selectedBookToc.parashiyot.length})`
                          : `${selectedBookToc.sectionLabelKa} (${selectedBookToc.sections.length})`}
                      </h2>
                      {selectedBookToc.parashiyot && selectedBookToc.parashiyot.length > 0 && (
                        <div
                          role="tablist"
                          aria-label="სარჩევის რეჟიმი"
                          className={`inline-flex rounded-xl border p-1 gap-1 ${subtleSurface}`}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={tocViewMode === 'chapters'}
                            onClick={() => setTocViewMode('chapters')}
                            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              tocViewMode === 'chapters'
                                ? 'bg-[#1E4E79] text-white'
                                : `${mutedText} hover:bg-black/5 dark:hover:bg-white/10`
                            }`}
                          >
                            თავები ({selectedBookToc.sections.length})
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={tocViewMode === 'parashiyot'}
                            onClick={() => setTocViewMode('parashiyot')}
                            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              tocViewMode === 'parashiyot'
                                ? 'bg-[#1E4E79] text-white'
                                : `${mutedText} hover:bg-black/5 dark:hover:bg-white/10`
                            }`}
                          >
                            კვირის თავები ({selectedBookToc.parashiyot.length})
                          </button>
                        </div>
                      )}
                    </div>

                    {tocViewMode === 'parashiyot' && selectedBookToc.parashiyot?.length ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {selectedBookToc.parashiyot.map((parasha, idx) => (
                          <button
                            key={`${parasha.ref}-${idx}`}
                            type="button"
                            data-sefaria-mist-item="true"
                            onClick={() => handleOpenRef(parasha.ref)}
                            className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">
                                {localizeSectionLabelKa(parasha.label)}
                              </div>
                              {parasha.rangeLabel && (
                                <div className={`text-[11px] tabular-nums ${mutedText}`}>
                                  მუხლები {parasha.rangeLabel}
                                </div>
                              )}
                            </div>
                            {parasha.heLabel && (
                              <span
                                dir="rtl"
                                lang="he"
                                className={`font-serif text-sm font-semibold shrink-0 ${mutedText}`}
                              >
                                {parasha.heLabel}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div
                        className={
                          selectedBookToc.sections.some((s) => s.label.length > 6)
                            ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5'
                            : 'grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2'
                        }
                      >
                        {selectedBookToc.sections.map((sec, idx) => (
                          <button
                            key={`${sec.ref}-${idx}`}
                            type="button"
                            data-sefaria-mist-item="true"
                            onClick={() => handleOpenRef(sec.ref)}
                            className={`min-h-[44px] px-2.5 py-2 rounded-lg border text-center transition-colors cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
                          >
                            <div className="text-sm font-semibold tabular-nums truncate">
                              {localizeSectionLabelKa(sec.label, selectedBookToc.isTalmud)}
                            </div>
                            {sec.heLabel && (
                              <div
                                dir="rtl"
                                lang="he"
                                className={`font-serif text-xs truncate ${mutedText}`}
                              >
                                {sec.heLabel}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            /* Catalog Browser (Top Categories or Drill-down Subcategories & Books) */
            <>
              {/* Editorial Header + Quick Search */}
              <section className="space-y-4">
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-balance">
                    სეფარიას ქართული ბიბლიოთეკა
                  </h1>
                  <p className={`text-sm sm:text-base max-w-2xl leading-relaxed ${mutedText}`}>
                    ებრაული ტექსტების სრული ციფრული ბიბლიოთეკა — თანახი, მიშნა, თალმუდი, მიდრაში, ჰალახა და კომენტატორთა ქსელი ქართული თარგმანით.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!searchQuery.trim()) return;
                    setActiveTab('search');
                    runGlobalSearch(searchQuery, '');
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-1.5 max-w-2xl ${cardSurface}`}
                >
                  <Search className={`w-4 h-4 shrink-0 ${mutedText}`} />
                  <input
                    type="text"
                    dir="auto"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="მოძებნეთ ქართულად ან ებრაულად (მაგ: სიყვარული, დაბადება 1:1, ბერახოთი, שמע ישראל)..."
                    className="flex-1 min-w-0 bg-transparent text-base sm:text-sm py-2 outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="გასუფთავება"
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="min-h-[38px] px-4 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    ძიება
                  </button>
                </form>
              </section>

              {/* Continue Reading Strip (when history exists) */}
              {catalogTrail.length === 0 && history.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold tracking-wide uppercase opacity-75">
                      გააგრძელე კითხვა
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedSubTab('history');
                        setActiveTab('saved');
                      }}
                      className={`text-xs font-semibold hover:underline cursor-pointer ${accentText}`}
                    >
                      სრული ისტორია
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {history.slice(0, 3).map((item) => {
                      const refKa = localizeRefKa(item.ref);
                      const locKa = refKa.locationKa;
                      const displayTitle =
                        (containsLatinScript(item.ref) ? refKa.titleKa : '') ||
                        localizeBookTitleKa(item.bookTitle || item.ref);
                      return (
                        <button
                          key={item.ref}
                          type="button"
                          data-sefaria-mist-item="true"
                          onClick={() => handleOpenRef(item.ref)}
                          style={{
                            borderTopColor: getCategoryAccentHex(item.category),
                            borderTopWidth: '3px',
                          }}
                          className={`rounded-xl border p-3.5 text-left space-y-1 cursor-pointer hover:opacity-90 transition-opacity ${cardSurface}`}
                        >
                          <div className="text-sm font-bold truncate">
                            {displayTitle}
                          </div>
                          <div
                            dir="rtl"
                            lang="he"
                            className={`font-serif text-xs text-right truncate ${mutedText}`}
                          >
                            {item.heRef}
                          </div>
                          <div className={`text-[11px] tabular-nums ${mutedText}`}>
                            {locKa ? `${locKa} · ` : ''}
                            {item.visitedAt}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Library Breadcrumbs (when inside a category) */}
              {catalogTrail.length > 0 ? (
                <section className="space-y-5">
                  <div className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b ${dividerClass}`}>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setCatalogTrail([]);
                          setCatalogFilterText('');
                        }}
                        className={`font-semibold hover:underline cursor-pointer ${accentText}`}
                      >
                        ბიბლიოთეკა
                      </button>
                      {catalogTrail.map((crumb, idx) => (
                        <React.Fragment key={crumb}>
                          <span className={mutedText}>/</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCatalogTrail(catalogTrail.slice(0, idx + 1));
                              setCatalogFilterText('');
                            }}
                            className={`cursor-pointer hover:underline ${
                              idx === catalogTrail.length - 1 ? 'font-bold' : accentText
                            }`}
                          >
                            {localizeCategoryKa(crumb)}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>

                    <input
                      type="text"
                      dir="auto"
                      value={catalogFilterText}
                      onChange={(e) => setCatalogFilterText(e.target.value)}
                      placeholder="ფილტრი ამ კატეგორიაში..."
                      className={`min-h-[38px] px-3 rounded-lg border text-sm sm:text-xs outline-none w-full sm:w-64 ${cardSurface}`}
                    />
                  </div>

                  {/* Subcategories */}
                  {currentCatalogView.subcategories.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {currentCatalogView.subcategories
                        .filter((sub) => {
                          const q = catalogFilterText.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            (sub.category || '').toLowerCase().includes(q) ||
                            localizeCategoryKa(sub.category || '').toLowerCase().includes(q) ||
                            (sub.heCategory || '').toLowerCase().includes(q)
                          );
                        })
                        .map((sub) => (
                          <button
                            key={sub.category}
                            type="button"
                            data-sefaria-mist-item="true"
                            onClick={() => {
                              setCatalogTrail((prev) => [...prev, sub.category!]);
                              setCatalogFilterText('');
                            }}
                            style={{
                              borderTopColor: getCategoryAccentHex(catalogTrail[0] || sub.category),
                              borderTopWidth: '3px',
                            }}
                            className={`rounded-xl border p-4 text-left flex items-center justify-between gap-3 cursor-pointer hover:border-[#1E4E79] transition-colors ${cardSurface}`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">
                                {localizeCategoryKa(sub.category || '')}
                              </div>
                              {sub.heCategory && (
                                <div
                                  dir="rtl"
                                  lang="he"
                                  className={`font-serif text-xs mt-0.5 text-right ${mutedText}`}
                                >
                                  {sub.heCategory}
                                </div>
                              )}
                            </div>
                            <ChevronRight className={`w-4 h-4 shrink-0 ${mutedText}`} />
                          </button>
                        ))}
                    </div>
                  )}

                  {/* Books in this Category */}
                  {currentCatalogView.books.length > 0 && (
                    <div className="space-y-3">
                      <h3 className={`text-xs font-bold uppercase tracking-wide ${mutedText}`}>
                        წიგნები ({currentCatalogView.books.length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {currentCatalogView.books
                          .filter((book) => {
                            const q = catalogFilterText.trim().toLowerCase();
                            if (!q) return true;
                            const ka = localizeBookTitleKa(book.title || '').toLowerCase();
                            return (
                              (book.title || '').toLowerCase().includes(q) ||
                              (book.heTitle || '').toLowerCase().includes(q) ||
                              ka.includes(q)
                            );
                          })
                          .slice(0, 120)
                          .map((book) => {
                            const descKa = book.title ? descTranslations[book.title] : '';
                            return (
                              <button
                                key={book.title}
                                type="button"
                                data-sefaria-mist-item="true"
                                onClick={() => handleOpenBookToc(book.title!)}
                                className={`rounded-xl border p-4 text-left space-y-1 cursor-pointer hover:border-[#1E4E79] transition-colors ${cardSurface}`}
                              >
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="text-sm font-bold leading-snug break-words">
                                    {localizeBookTitleKa(book.title || '')}
                                  </span>
                                </div>
                                <div
                                  dir="rtl"
                                  lang="he"
                                  className={`font-serif text-sm text-right ${mutedText}`}
                                >
                                  {book.heTitle || book.title}
                                </div>
                                {(descKa || book.heShortDesc) && (
                                  <p
                                    dir={descKa ? 'ltr' : 'rtl'}
                                    lang={descKa ? 'ka' : 'he'}
                                    className={`text-xs line-clamp-2 pt-1 ${
                                      descKa ? '' : 'font-serif text-right'
                                    } ${mutedText}`}
                                  >
                                    {descKa || book.heShortDesc}
                                  </p>
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </section>
              ) : (
                /* Top-Level Sefaria 2-Column Category Grid */
                <section className="space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-lg font-bold tracking-tight">
                      ბიბლიოთეკის კატეგორიები
                    </h2>
                    <span className={`text-xs tabular-nums ${mutedText}`}>
                      {catalogLoadedFromApi
                        ? `${allFlatBooks.length} წიგნი სეფარიას კატალოგში`
                        : 'იტვირთება სრული კატალოგი...'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {SEFARIA_TOP_CATEGORIES.map((cat) => (
                      <button
                        key={cat.en}
                        type="button"
                        data-sefaria-category-card={cat.en}
                        data-sefaria-mist-item="true"
                        onClick={() => {
                          setCatalogTrail([cat.en]);
                          setCatalogFilterText('');
                        }}
                        style={{
                          borderTopColor: cat.accentHex,
                          borderTopWidth: '4px',
                        }}
                        className={`rounded-xl border p-4 sm:p-5 text-left transition-colors hover:border-[#1E4E79] cursor-pointer space-y-1.5 ${cardSurface}`}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-base sm:text-lg font-bold tracking-tight">
                            {cat.ka}
                          </span>
                          <span
                            dir="rtl"
                            lang="he"
                            className="font-serif text-base sm:text-lg font-semibold opacity-80 shrink-0"
                          >
                            {cat.he}
                          </span>
                        </div>
                        <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                          {cat.descriptionKa}
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: EDITORIAL READER + CLICK-TO-INSPECT CONNECTIONS SIDEBAR/DRAWER */}
      {/* ===================================================================== */}
      {activeTab === 'reader' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 max-w-[1440px] w-full mx-auto">
          {/* Primary Reading Column */}
          <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 space-y-6">
            {/* Return Breadcrumb when jumped from a commentary link */}
            {readerReturnStack.length > 0 && (
              <div className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-xs ${subtleSurface}`}>
                <button
                  type="button"
                  onClick={() => {
                    const [prev, ...rest] = readerReturnStack;
                    setReaderReturnStack(rest);
                    handleOpenRef(prev.ref);
                  }}
                  className={`font-semibold inline-flex items-center gap-1.5 hover:underline cursor-pointer ${accentText}`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    დაბრუნება:{' '}
                    {localizeRefKa(readerReturnStack[0].ref).fullKa ||
                      localizeBookTitleKa(readerReturnStack[0].labelKa)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReaderReturnStack([])}
                  aria-label="ისტორიის გასუფთავება"
                  className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {readerLoading ? (
              <div className="max-w-2xl mx-auto py-16 space-y-4">
                <div className="flex items-center justify-center gap-2">
                  <Loader2 className={`w-5 h-5 animate-spin ${accentText}`} />
                  <span className={`text-sm ${mutedText}`}>იტვირთება ტექსტი სეფარიადან...</span>
                </div>
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className={`h-16 rounded-xl border animate-pulse ${subtleSurface}`}
                  />
                ))}
              </div>
            ) : readerError ? (
              <div className={`max-w-xl mx-auto rounded-xl border p-6 text-center space-y-3 ${subtleSurface}`}>
                <p className="text-sm font-semibold">{readerError}</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
                >
                  ბიბლიოთეკაში დაბრუნება
                </button>
              </div>
            ) : readerPage ? (
              <div className="max-w-3xl mx-auto space-y-6">
                {/* Chapter Header & Controls */}
                <header
                  style={{
                    borderTopColor: getCategoryAccentHex(readerPage.categories),
                    borderTopWidth: '4px',
                  }}
                  className={`pt-4 pb-5 border-b space-y-3 ${dividerClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className={`flex flex-wrap items-center gap-1.5 ${mutedText}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('library');
                          handleOpenBookToc(readerPage.book);
                        }}
                        className={`font-semibold hover:underline cursor-pointer ${accentText}`}
                      >
                        {readerPage.bookTitleKa} · სარჩევი
                      </button>
                      <span>·</span>
                      <span>{readingModeLabels[settings.readingMode].short}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {readerPassages.length > 0 && (
                        <button
                          type="button"
                          aria-label="აუდიო კითხვა"
                          onClick={() => {
                            const startIdx = selectedSegment
                              ? Math.max(
                                  0,
                                  readerPassages.findIndex((p) => p.ref === selectedSegment.ref)
                                )
                              : 0;
                            handlePlayAudioQueue(readerPassages, startIdx, 'chapter');
                          }}
                          className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            audioSnapshot.isOpen &&
                            audioSnapshot.currentPassage?.sectionRef === readerPage.sectionRef
                              ? 'bg-[#081D4B] text-amber-200 border-amber-400 shadow-[0_0_12px_rgba(232,190,90,0.35)]'
                              : cardSurface
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">აუდიო კითხვა</span>
                        </button>
                      )}

                      {savedAudioPos &&
                        savedAudioPos.sectionRef === readerPage.sectionRef &&
                        !audioSnapshot.isOpen && (
                          <button
                            type="button"
                            onClick={() => {
                              const startIdx = Math.max(
                                0,
                                Math.min(readerPassages.length - 1, savedAudioPos.passageIndex)
                              );
                              void sefariaTtsEngine.startSession({
                                queue: readerPassages,
                                startIndex: startIdx,
                                readingMode: savedAudioPos.readingMode,
                                sourceChoice: savedAudioPos.sourceChoice,
                                startCharOffset: savedAudioPos.charOffset,
                                autoplay: true,
                              });
                            }}
                            className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${accentText} ${cardSurface}`}
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>გაგრძელება</span>
                          </button>
                        )}

                      {settings.readingMode === 'parallel' && (
                        <button
                          type="button"
                          disabled={batchTranslating}
                          onClick={() => runBatchTranslate(readerPage, 25)}
                          className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${cardSurface}`}
                        >
                          {batchTranslating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Languages className="w-3.5 h-3.5" />
                          )}
                          <span>{batchTranslating ? 'ითარგმნება...' : 'თავის თარგმნა'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        aria-pressed={isRefBookmarked(readerPage.sectionRef)}
                        onClick={() =>
                          toggleBookmark({
                            ref: readerPage.sectionRef,
                            bookTitle: readerPage.bookTitleKa,
                            heRef: readerPage.heRef,
                            excerptHe: readerPage.segments[0]?.hebrewText || readerPage.heRef,
                          })
                        }
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isRefBookmarked(readerPage.sectionRef)
                            ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                            : cardSurface
                        }`}
                      >
                        {isRefBookmarked(readerPage.sectionRef) ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">სანიშნე</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                      {localizeRefKa(readerPage.ref, {
                        isTalmud: readerPage.categories.includes('Talmud'),
                      }).fullKa || localizeBookTitleKa(readerPage.bookTitleKa || readerPage.book)}
                    </h1>
                    <span
                      dir="rtl"
                      lang="he"
                      className="font-serif text-lg sm:text-xl font-bold opacity-85"
                    >
                      {readerPage.heRef}
                    </span>
                  </div>

                  <p className={`text-xs ${mutedText}`}>
                    დააჭირეთ ნებისმიერ მუხლს ან სტრიქონს კომენტარების, წყაროების და ფურცელში დამატების პანელის გასახსნელად.
                  </p>
                </header>

                {/* Segments Stream (Honors All 3 Switchable Reading Modes + Text-Only Pinch Zoom + Mist Emergence) */}
                <div
                  ref={readerPinchZoneRef}
                  data-sefaria-reading-mode={settings.readingMode}
                  data-sefaria-text-pinch-zone="true"
                  className="space-y-0.5 touch-pan-y"
                >
                  {readerPage.segments.map((seg, segIdx) => {
                    const isSelected = selectedSegment?.ref === seg.ref;
                    const kaText = translationsMap[seg.ref];
                    const isTranslating = Boolean(translatingRefs[seg.ref]);
                    const heDisplay = settings.showNikud
                      ? seg.hebrewText
                      : stripHebrewNikud(seg.hebrewText);

                    const isAudioSegActive = Boolean(
                      audioSnapshot.isOpen &&
                        (audioSnapshot.currentPassage?.ref === seg.ref ||
                          audioSnapshot.currentPassage?.id === `seg:${seg.ref}`)
                    );
                    const isAudioSegPlaying =
                      isAudioSegActive && audioSnapshot.status === 'playing';
                    const activeAudioLang = audioSnapshot.activeLanguage;

                    const selectedHighlight = isAudioSegActive
                      ? themeDark
                        ? 'bg-[#081F4A]/55 border-amber-400/70 shadow-[0_0_16px_rgba(232,190,90,0.18)]'
                        : themeSepia
                          ? 'bg-[#E3EEF7] border-amber-600/60'
                          : 'bg-[#EEF7FF] border-amber-500/60'
                      : isSelected
                        ? themeDark
                          ? 'bg-[#1E4E79]/25 border-[#7CB8F8]/50'
                          : themeSepia
                            ? 'bg-[#E6D6BC]/80 border-[#1E4E79]/45'
                            : 'bg-[#F0F6FC] border-[#1E4E79]/40'
                        : 'border-transparent hover:bg-black/[0.025] dark:hover:bg-white/[0.03]';

                    return (
                      <article
                        key={seg.ref}
                        data-sefaria-segment={seg.ref}
                        data-sefaria-audio-passage={seg.ref}
                        data-sefaria-audio-book={readerPage.bookTitleKa}
                        data-sefaria-audio-he={seg.hebrewText}
                        data-sefaria-audio-ka={kaText || ''}
                        data-sefaria-audio-en={seg.englishText || ''}
                        data-sefaria-audio-heref={seg.heRef}
                        data-sefaria-audio-kind="verse"
                        data-sefaria-mist-item="true"
                        onClick={() => {
                          if (suppressSegmentTapRef.current) return;
                          handleSelectSegment(seg);
                        }}
                        className={`rounded-xl border px-3 py-1.5 transition-colors cursor-pointer ${selectedHighlight}`}
                      >
                        {settings.readingMode === 'parallel' ? (
                          /* MODE 1: Parallel Hebrew + On-demand Georgian */
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6 items-start">
                            {/* Georgian Column (left on desktop, second on mobile) */}
                            <div className="order-2 md:order-1 min-w-0 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-[11px] font-semibold tabular-nums ${mutedText}`}>
                                  {seg.displayLabel || seg.segmentNumber}
                                </span>
                                <div className="flex items-center gap-1">
                                  {(isSelected || isAudioSegActive) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handlePlayAudioQueue(readerPassages, segIdx, 'chapter');
                                      }}
                                      aria-label="მუხლის აუდიო კითხვა"
                                      className={`min-h-[30px] px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${accentText}`}
                                    >
                                      <Volume2 className="w-3 h-3" />
                                      <span>აუდიო</span>
                                    </button>
                                  )}
                                  {!kaText && (
                                    <button
                                      type="button"
                                      disabled={isTranslating}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleTranslateSegment(seg);
                                      }}
                                      className={`min-h-[30px] px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${accentText}`}
                                    >
                                      {isTranslating ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Languages className="w-3 h-3" />
                                      )}
                                      <span>{isTranslating ? 'ითარგმნება...' : 'თარგმნე'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                              {kaText ? (
                                <p
                                  dir="ltr"
                                  lang="ka"
                                  style={{ fontSize: `${Math.round(15 * settings.fontScale)}px` }}
                                  className="leading-[1.45] break-words"
                                >
                                  <SefariaAudioHighlightText
                                    text={kaText}
                                    lang="ka"
                                    active={isAudioSegActive && activeAudioLang === 'ka'}
                                    isPlaying={isAudioSegPlaying}
                                    activeWordIndex={audioSnapshot.activeWordIndex}
                                    activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                    highlightWord={audioSettings.highlightWord}
                                    highlightSentence={audioSettings.highlightSentence}
                                    autoScroll={audioSettings.autoScroll}
                                    spokenText={audioSnapshot.spokenText}
                                    isDarkTheme={themeDark}
                                  />
                                </p>
                              ) : (
                                <p className={`text-xs leading-snug italic ${mutedText}`}>
                                  დააჭირეთ „თარგმნე“ ამ სტრიქონის ქართული თარგმანისთვის.
                                </p>
                              )}
                            </div>

                            {/* Hebrew Column (right on desktop, first on mobile) */}
                            <div className="order-1 md:order-2 min-w-0">
                              {heDisplay ? (
                                <p
                                  dir="rtl"
                                  lang="he"
                                  style={{ fontSize: `${Math.round(20 * settings.fontScale)}px` }}
                                  className="font-serif text-right leading-[1.42] break-words"
                                >
                                  <SefariaAudioHighlightText
                                    text={heDisplay}
                                    lang="he"
                                    active={isAudioSegActive && activeAudioLang === 'he'}
                                    isPlaying={isAudioSegPlaying}
                                    activeWordIndex={audioSnapshot.activeWordIndex}
                                    activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                    highlightWord={audioSettings.highlightWord}
                                    highlightSentence={audioSettings.highlightSentence}
                                    autoScroll={audioSettings.autoScroll}
                                    spokenText={audioSnapshot.spokenText}
                                    isDarkTheme={themeDark}
                                  />
                                </p>
                              ) : (
                                <p className={`text-xs italic ${mutedText}`}>
                                  {isTranslating
                                    ? 'ტექსტი ითარგმნება ქართულად...'
                                    : kaText
                                      ? 'ქართული თარგმანი'
                                      : 'წყაროს ტექსტი იტვირთება...'}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : settings.readingMode === 'stacked-auto' ? (
                          /* MODE 2: Hebrew with automatic Georgian translation underneath */
                          <div className="space-y-1 min-w-0">
                            {heDisplay && (
                              <div className="flex items-start gap-2.5">
                                <span
                                  className={`text-xs font-semibold tabular-nums pt-1 shrink-0 ${mutedText}`}
                                >
                                  {seg.displayLabel || seg.segmentNumber}
                                </span>
                                <p
                                  dir="rtl"
                                  lang="he"
                                  style={{ fontSize: `${Math.round(21 * settings.fontScale)}px` }}
                                  className="flex-1 min-w-0 font-serif text-right leading-[1.42] break-words"
                                >
                                  <SefariaAudioHighlightText
                                    text={heDisplay}
                                    lang="he"
                                    active={isAudioSegActive && activeAudioLang === 'he'}
                                    isPlaying={isAudioSegPlaying}
                                    activeWordIndex={audioSnapshot.activeWordIndex}
                                    activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                    highlightWord={audioSettings.highlightWord}
                                    highlightSentence={audioSettings.highlightSentence}
                                    autoScroll={audioSettings.autoScroll}
                                    spokenText={audioSnapshot.spokenText}
                                    isDarkTheme={themeDark}
                                  />
                                </p>
                              </div>
                            )}
                            <div className={heDisplay ? 'ps-7 min-w-0' : 'flex items-start gap-2.5 min-w-0'}>
                              {!heDisplay && (
                                <span
                                  className={`text-xs font-semibold tabular-nums pt-1 shrink-0 ${mutedText}`}
                                >
                                  {seg.displayLabel || seg.segmentNumber}
                                </span>
                              )}
                              {kaText ? (
                                <p
                                  dir="ltr"
                                  lang="ka"
                                  style={{ fontSize: `${Math.round(15 * settings.fontScale)}px` }}
                                  className={`leading-[1.45] break-words ${heDisplay ? mutedText : ''}`}
                                >
                                  <SefariaAudioHighlightText
                                    text={kaText}
                                    lang="ka"
                                    active={isAudioSegActive && activeAudioLang === 'ka'}
                                    isPlaying={isAudioSegPlaying}
                                    activeWordIndex={audioSnapshot.activeWordIndex}
                                    activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                    highlightWord={audioSettings.highlightWord}
                                    highlightSentence={audioSettings.highlightSentence}
                                    autoScroll={audioSettings.autoScroll}
                                    spokenText={audioSnapshot.spokenText}
                                    isDarkTheme={themeDark}
                                  />
                                </p>
                              ) : isTranslating ? (
                                <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>ითარგმნება ქართულად...</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTranslateSegment(seg);
                                  }}
                                  className={`text-xs font-semibold hover:underline cursor-pointer ${accentText}`}
                                >
                                  ქართული თარგმანის ჩატვირთვა
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          /* MODE 3: Clean Hebrew-first (or Georgian if English-only); tapping opens commentaries */
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`text-xs font-semibold tabular-nums pt-1 shrink-0 ${mutedText}`}
                            >
                              {seg.displayLabel || seg.segmentNumber}
                            </span>
                            {heDisplay ? (
                              <p
                                dir="rtl"
                                lang="he"
                                style={{ fontSize: `${Math.round(22 * settings.fontScale)}px` }}
                                className="flex-1 min-w-0 font-serif text-right leading-[1.42] break-words"
                              >
                                <SefariaAudioHighlightText
                                  text={heDisplay}
                                  lang="he"
                                  active={isAudioSegActive && activeAudioLang === 'he'}
                                  isPlaying={isAudioSegPlaying}
                                  activeWordIndex={audioSnapshot.activeWordIndex}
                                  activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                  highlightWord={audioSettings.highlightWord}
                                  highlightSentence={audioSettings.highlightSentence}
                                  autoScroll={audioSettings.autoScroll}
                                  spokenText={audioSnapshot.spokenText}
                                  isDarkTheme={themeDark}
                                />
                              </p>
                            ) : kaText ? (
                              <p
                                dir="ltr"
                                lang="ka"
                                style={{ fontSize: `${Math.round(16 * settings.fontScale)}px` }}
                                className="flex-1 min-w-0 leading-[1.45] break-words"
                              >
                                <SefariaAudioHighlightText
                                  text={kaText}
                                  lang="ka"
                                  active={isAudioSegActive && activeAudioLang === 'ka'}
                                  isPlaying={isAudioSegPlaying}
                                  activeWordIndex={audioSnapshot.activeWordIndex}
                                  activeSentenceIndex={audioSnapshot.activeSentenceIndex}
                                  highlightWord={audioSettings.highlightWord}
                                  highlightSentence={audioSettings.highlightSentence}
                                  autoScroll={audioSettings.autoScroll}
                                  spokenText={audioSnapshot.spokenText}
                                  isDarkTheme={themeDark}
                                />
                              </p>
                            ) : (
                              <div className={`flex items-center gap-1.5 text-xs py-1 ${mutedText}`}>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>ტექსტი ითარგმნება ქართულად...</span>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Prev / Next Chapter Footer Navigation */}
                <nav
                  aria-label="თავებს შორის გადაადგილება"
                  data-sefaria-mist-item="true"
                  className={`flex items-center justify-between gap-3 pt-6 border-t ${dividerClass}`}
                >
                  {readerPage.prev ? (
                    <button
                      type="button"
                      onClick={() => handleOpenRef(readerPage.prev!)}
                      className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="truncate max-w-[160px] sm:max-w-xs">
                        წინა (
                        {localizeRefKa(readerPage.prev, {
                          isTalmud: readerPage.categories.includes('Talmud'),
                        }).locationKa || localizeRefKa(readerPage.prev).titleKa}
                        )
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}

                  {readerPage.next && (
                    <button
                      type="button"
                      onClick={() => handleOpenRef(readerPage.next!)}
                      className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
                    >
                      <span className="truncate max-w-[160px] sm:max-w-xs">
                        შემდეგი (
                        {localizeRefKa(readerPage.next, {
                          isTalmud: readerPage.categories.includes('Talmud'),
                        }).locationKa || localizeRefKa(readerPage.next).titleKa}
                        )
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </nav>
              </div>
            ) : (
              <div className="max-w-md mx-auto py-16 text-center space-y-3">
                <BookOpen className={`w-8 h-8 mx-auto opacity-50 ${accentText}`} />
                <p className="text-sm font-semibold">აირჩიეთ წიგნი ბიბლიოთეკიდან</p>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="min-h-[40px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
                >
                  ბიბლიოთეკის გახსნა
                </button>
              </div>
            )}
          </main>

          {/* Responsive Connections Sidebar (Desktop sticky right / Mobile slide-up drawer below persistent z-50 bottom nav) */}
          {selectedSegment && readerPage && (
            <div
              data-sefaria-connections-overlay="true"
              className="fixed inset-0 z-40 flex flex-col justify-end bg-black/40 lg:sticky lg:inset-auto lg:top-14 lg:z-auto lg:block lg:w-[400px] xl:w-[440px] lg:h-[calc(100dvh-56px)] lg:shrink-0 lg:bg-transparent"
            >
              <button
                type="button"
                aria-label="ფონის დახურვა"
                onClick={() => setSelectedSegment(null)}
                className="lg:hidden flex-1 w-full cursor-default"
              />
              <div
                data-sefaria-connections-sheet="true"
                data-sefaria-connections-height={String(Math.round(connectionsSheet.ratio * 100))}
                style={
                  {
                    '--sheet-h': connectionsSheet.heightCss,
                    transition: connectionsSheet.isDragging
                      ? 'none'
                      : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  } as React.CSSProperties
                }
                className={`h-[var(--sheet-h)] max-h-[96dvh] lg:h-full lg:max-h-none w-full rounded-t-2xl lg:rounded-none overflow-hidden shadow-2xl lg:shadow-none flex flex-col ${
                  themeDark ? 'bg-[#1D1B19]' : themeSepia ? 'bg-[#F7EFE0]' : 'bg-white'
                }`}
              >
                <SheetResizeHandle
                  {...connectionsSheet.handleProps}
                  data-sefaria-connections-drag-handle="true"
                  isDragging={connectionsSheet.isDragging}
                  isDark={themeDark}
                  label="კავშირების პანელის სიმაღლის შეცვლა"
                  className="lg:hidden min-h-[34px]"
                />
                <div className="min-h-0 flex-1 overflow-hidden">
                <SefariaConnectionsPanel
                  segment={selectedSegment}
                  bookTitleKa={readerPage.bookTitleKa}
                  links={segmentLinks}
                  linksLoading={linksLoading}
                  linksError={linksError}
                  onRetryLinks={() => loadLinksForSegment(selectedSegment.ref)}
                  readingMode={settings.readingMode}
                  paperTheme={settings.paperTheme}
                  showNikud={settings.showNikud}
                  segmentTranslationKa={translationsMap[selectedSegment.ref]}
                  isTranslatingSegment={Boolean(translatingRefs[selectedSegment.ref])}
                  onTranslateSegment={() => handleTranslateSegment(selectedSegment)}
                  isBookmarked={isRefBookmarked(selectedSegment.ref)}
                  onToggleBookmark={() =>
                    toggleBookmark({
                      ref: selectedSegment.ref,
                      bookTitle: readerPage.bookTitleKa,
                      heRef: selectedSegment.heRef,
                      excerptHe: selectedSegment.hebrewText,
                    })
                  }
                  sheets={sheets}
                  onAddToSheet={handleAddToSheet}
                  onOpenLinkedRef={(targetRef) =>
                    handleOpenRef(targetRef, {
                      pushReturnFrom: {
                        ref: readerPage.sectionRef,
                        labelKa: localizeRefKa(readerPage.sectionRef).fullKa,
                      },
                    })
                  }
                  onClose={() => setSelectedSegment(null)}
                  onPlayAudioPassage={handlePlayAudioPassage}
                  audioSnapshot={audioSnapshot}
                  audioSettings={audioSettings}
                />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: GLOBAL FULL-LIBRARY SEARCH                                     */}
      {/* ===================================================================== */}
      {activeTab === 'search' && (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              გლობალური ძიება მთელ ბიბლიოთეკაში
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runGlobalSearch(searchQuery, searchCategoryFilter, 0);
              }}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-1.5 ${cardSurface}`}
            >
              <Search className={`w-4 h-4 shrink-0 ${mutedText}`} />
              <input
                type="text"
                dir="auto"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ქართული ან ებრაული ფრაზა, ტერმინი ან წიგნის სათაური..."
                className="flex-1 min-w-0 bg-transparent text-base sm:text-sm py-2 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchHits([]);
                    setSearchSubmittedQuery('');
                    setSearchResolvedQueries([]);
                  }}
                  aria-label="ძიების გასუფთავება"
                  className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={searchLoading || !searchQuery.trim()}
                className="min-h-[38px] px-4 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                {searchLoading ? 'ძებნა...' : 'ძიება'}
              </button>
            </form>

            {/* Category Filter Buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {SEARCH_FILTER_CATEGORIES.map((cat) => {
                const active = searchCategoryFilter === cat.en;
                return (
                  <button
                    key={cat.en || 'all'}
                    type="button"
                    onClick={() => {
                      setSearchCategoryFilter(cat.en);
                      if (searchSubmittedQuery) {
                        runGlobalSearch(searchSubmittedQuery, cat.en, 0);
                      }
                    }}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                        : cardSurface
                    }`}
                  >
                    {cat.ka}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Georgian Reference Jump (e.g. "დაბადება 1:1", "ბერახოთი 32ა") */}
          {directRefMatch && (
            <section className="space-y-2">
              <h3 className={`text-xs font-bold uppercase tracking-wide ${mutedText}`}>
                პირდაპირი გადასვლა მითითებაზე
              </h3>
              <button
                type="button"
                data-sefaria-direct-ref="true"
                data-sefaria-mist-item="true"
                onClick={() => handleOpenRef(directRefMatch.ref)}
                className={`w-full rounded-xl border p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
              >
                <div className="min-w-0">
                  <div className={`text-sm font-bold truncate ${accentText}`}>
                    {directRefMatch.labelKa}
                  </div>
                  <div className={`text-xs ${mutedText}`}>
                    გახსნა წამკითხველში →
                  </div>
                </div>
                {directRefMatch.heTitle && (
                  <span dir="rtl" lang="he" className={`font-serif text-sm shrink-0 ${mutedText}`}>
                    {directRefMatch.heTitle}
                  </span>
                )}
              </button>
            </section>
          )}

          {/* Instant Matching Books from Catalog */}
          {matchingCatalogBooks.length > 0 && (
            <section className="space-y-2.5">
              <h3 className={`text-xs font-bold uppercase tracking-wide ${mutedText}`}>
                წიგნები კატალოგში ({matchingCatalogBooks.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {matchingCatalogBooks.map((book) => (
                  <button
                    key={book.title}
                    type="button"
                    data-sefaria-mist-item="true"
                    onClick={() => handleOpenBookToc(book.title)}
                    style={{
                      borderTopColor: getCategoryAccentHex(book.topCategory),
                      borderTopWidth: '3px',
                    }}
                    className={`rounded-xl border p-3 text-left cursor-pointer hover:border-[#1E4E79] ${cardSurface}`}
                  >
                    <div className="text-sm font-bold truncate">{book.titleKa}</div>
                    <div
                      dir="rtl"
                      lang="he"
                      className={`font-serif text-xs text-right truncate ${mutedText}`}
                    >
                      {book.heTitle}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Full-Text Search Results */}
          {searchLoading && searchHits.length === 0 ? (
            <div className="py-10 flex items-center justify-center gap-2">
              <Loader2 className={`w-5 h-5 animate-spin ${accentText}`} />
              <span className={`text-sm ${mutedText}`}>მიმდინარეობს ძიება სეფარიას ბაზაში...</span>
            </div>
          ) : searchError ? (
            <div className={`rounded-xl border p-5 text-center space-y-2 ${subtleSurface}`}>
              <p className="text-sm font-semibold">{searchError}</p>
              <button
                type="button"
                onClick={() => runGlobalSearch(searchQuery, searchCategoryFilter, 0)}
                className="min-h-[38px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
              >
                თავიდან ცდა
              </button>
            </div>
          ) : searchSubmittedQuery ? (
            <section className="space-y-3">
              <div className={`text-xs tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1 ${mutedText}`}>
                <span>
                  ნაპოვნია {searchTotal.toLocaleString()} შედეგი მოთხოვნაზე „{searchSubmittedQuery}“
                </span>
                {searchResolvedQueries.length > 0 && (
                  <span data-sefaria-resolved-queries="true" className="opacity-85">
                    · სეფარიაში: {searchResolvedQueries.join(' · ')}
                  </span>
                )}
              </div>

              {searchHits.length === 0 ? (
                <div className={`rounded-xl border border-dashed p-6 text-center ${subtleSurface}`}>
                  <p className="text-sm font-semibold">ტექსტური დამთხვევები ვერ მოიძებნა</p>
                  <p className={`text-xs mt-1 ${mutedText}`}>
                    სცადეთ სხვა ქართული ან ებრაული სიტყვით ან სხვა კატეგორიის არჩევით.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {searchHits.map((hit, idx) => {
                    const parts = parseSearchSnippetParts(hit.snippet);
                    const isHebrewSnippet = hasHebrewScript(hit.snippet);
                    const isEnglishSnippet =
                      !isHebrewSnippet && containsLatinScript(cleanSefariaText(hit.snippet));
                    const translatedSnippet = snippetTranslations[hit.ref];
                    const refKa = localizeRefKa(hit.ref, {
                      isTalmud: hit.categories.includes('Talmud'),
                    });
                    return (
                      <article
                        key={`${hit.ref}-${idx}`}
                        data-sefaria-search-hit="true"
                        data-sefaria-audio-passage={hit.ref}
                        data-sefaria-audio-book={refKa.titleKa}
                        data-sefaria-audio-he={isHebrewSnippet ? cleanSefariaText(hit.snippet) : ''}
                        data-sefaria-audio-ka={translatedSnippet || ''}
                        data-sefaria-audio-heref={hit.heRef}
                        data-sefaria-audio-kind="search"
                        data-sefaria-mist-item="true"
                        onClick={() => handleOpenRef(hit.ref)}
                        style={{
                          borderTopColor: getCategoryAccentHex(hit.categories),
                          borderTopWidth: '3px',
                        }}
                        className={`rounded-xl border p-4 space-y-2 cursor-pointer hover:border-[#1E4E79] transition-colors ${cardSurface}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <h4 className={`text-sm font-bold leading-snug break-words ${accentText}`}>
                              {refKa.fullKa}
                            </h4>
                            <button
                              type="button"
                              aria-label="აუდიო კითხვა"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePlayAudioPassage(
                                  {
                                    id: `search:${hit.ref}`,
                                    ref: hit.ref,
                                    heRef: hit.heRef,
                                    bookTitleKa: refKa.titleKa,
                                    sectionRef: hit.ref,
                                    labelKa: refKa.fullKa,
                                    hebrewText: isHebrewSnippet
                                      ? cleanSefariaText(hit.snippet)
                                      : '',
                                    georgianText: translatedSnippet || undefined,
                                    englishText: isEnglishSnippet
                                      ? cleanSefariaText(hit.snippet)
                                      : undefined,
                                    sourceKind: 'search',
                                  },
                                  'paragraph'
                                );
                              }}
                              className={`min-h-[30px] px-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0 ${accentText}`}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>აუდიო</span>
                            </button>
                          </div>
                          {hit.heRef && (
                            <span
                              dir="rtl"
                              lang="he"
                              className={`font-serif text-xs text-right break-words ${mutedText}`}
                            >
                              {hit.heRef}
                            </span>
                          )}
                        </div>
                        {isEnglishSnippet ? (
                          translatedSnippet ? (
                            <p dir="ltr" lang="ka" className="text-sm leading-relaxed break-words">
                              {translatedSnippet}
                            </p>
                          ) : (
                            <div className={`flex items-center gap-1.5 text-xs ${mutedText}`}>
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span>ნაწყვეტი ითარგმნება ქართულად...</span>
                            </div>
                          )
                        ) : (
                          <p
                            dir={isHebrewSnippet ? 'rtl' : 'ltr'}
                            lang={isHebrewSnippet ? 'he' : 'ka'}
                            className={`text-sm leading-relaxed break-words ${
                              isHebrewSnippet ? 'font-serif text-right text-base' : ''
                            }`}
                          >
                            {parts.map((p, i) =>
                              p.highlighted ? (
                                <mark
                                  key={i}
                                  className="bg-amber-300/60 dark:bg-amber-500/35 text-inherit rounded px-0.5 font-semibold"
                                >
                                  {p.text}
                                </mark>
                              ) : (
                                <React.Fragment key={i}>{p.text}</React.Fragment>
                              )
                            )}
                          </p>
                        )}
                        {!isEnglishSnippet && translatedSnippet && (
                          <p dir="ltr" lang="ka" className={`text-xs leading-relaxed break-words pt-1 border-t ${dividerClass} ${mutedText}`}>
                            {translatedSnippet}
                          </p>
                        )}
                      </article>
                    );
                  })}

                  {searchHits.length < searchTotal && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        disabled={searchLoading}
                        onClick={() =>
                          runGlobalSearch(
                            searchSubmittedQuery,
                            searchCategoryFilter,
                            searchHits.length
                          )
                        }
                        className={`min-h-[42px] px-5 rounded-xl border text-xs font-semibold cursor-pointer ${cardSurface}`}
                      >
                        {searchLoading ? 'იტვირთება...' : 'მეტი შედეგის ჩვენება'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          ) : (
            <div className={`rounded-xl border border-dashed p-8 text-center space-y-2 ${subtleSurface}`}>
              <Sparkles className={`w-6 h-6 mx-auto opacity-55 ${accentText}`} />
              <p className="text-sm font-semibold">
                შეიყვანეთ საძიებო სიტყვა ან ფრაზა ქართულად ან ებრაულად
              </p>
              <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedText}`}>
                შეგიძლიათ მოძებნოთ როგორც ქართული სიტყვები და მითითებები (მაგ: „სიყვარული“, „დაბადება 1:1“, „ბერახოთი“), ასევე ებრაული ციტატები (მაგ: „ואהבת לרעך כמוך“).
              </p>
            </div>
          )}
        </main>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SOURCE SHEETS BUILDER                                          */}
      {/* ===================================================================== */}
      {activeTab === 'sheets' && (
        <main className="flex-1 w-full">
          <SefariaSourceSheetsView
            sheets={sheets}
            activeSheetId={activeSheetId}
            onSelectSheet={setActiveSheetId}
            onCreateSheet={handleCreateSheet}
            onUpdateSheetMeta={handleUpdateSheetMeta}
            onDeleteSheet={handleDeleteSheet}
            onAddNoteBlock={handleAddNoteBlock}
            onUpdateNoteBlock={handleUpdateNoteBlock}
            onMoveBlock={handleMoveBlock}
            onDeleteBlock={handleDeleteBlock}
            onOpenSourceRef={(ref) => handleOpenRef(ref)}
            paperTheme={settings.paperTheme}
            onPlayAudioQueue={handlePlayAudioQueue}
            audioSnapshot={audioSnapshot}
            audioSettings={audioSettings}
          />
        </main>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: BOOKMARKS & READING HISTORY                                    */}
      {/* ===================================================================== */}
      {activeTab === 'saved' && (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          <div className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${dividerClass}`}>
            <div className="inline-flex rounded-xl border p-1 gap-1">
              <button
                type="button"
                aria-pressed={savedSubTab === 'bookmarks'}
                onClick={() => setSavedSubTab('bookmarks')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  savedSubTab === 'bookmarks'
                    ? 'bg-[#1E4E79] text-white'
                    : mutedText
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>სანიშნეები ({bookmarks.length})</span>
              </button>
              <button
                type="button"
                aria-pressed={savedSubTab === 'history'}
                onClick={() => setSavedSubTab('history')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  savedSubTab === 'history'
                    ? 'bg-[#1E4E79] text-white'
                    : mutedText
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>კითხვის ისტორია ({history.length})</span>
              </button>
            </div>

            {savedSubTab === 'history' && history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                ისტორიის გასუფთავება
              </button>
            )}
          </div>

          {savedSubTab === 'bookmarks' ? (
            bookmarks.length === 0 ? (
              <div className={`rounded-xl border border-dashed p-8 text-center space-y-2 ${subtleSurface}`}>
                <Bookmark className={`w-6 h-6 mx-auto opacity-55 ${accentText}`} />
                <p className="text-sm font-semibold">შენახული სანიშნეები ჯერ არ არის</p>
                <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                  კითხვისას დააჭირეთ თავის ან კონკრეტული მუხლის „სანიშნე“ ღილაკს სწრაფი დაბრუნებისთვის.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {bookmarks.map((bm) => {
                  const bmTitle = localizeRefKa(bm.ref).fullKa || localizeBookTitleKa(bm.bookTitle);
                  return (
                    <article
                      key={bm.id}
                      data-sefaria-bookmark-card="true"
                      data-sefaria-mist-item="true"
                      className={`rounded-xl border p-4 flex items-start justify-between gap-3 ${cardSurface}`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenRef(bm.ref)}
                        className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className={`text-sm font-bold hover:underline ${accentText}`}>
                            {bmTitle}
                          </span>
                          {bm.heRef && (
                            <span dir="rtl" lang="he" className={`font-serif text-xs ${mutedText}`}>
                              {bm.heRef}
                            </span>
                          )}
                          <span className={`text-xs tabular-nums ${mutedText}`}>
                            {bm.savedAt}
                          </span>
                        </div>
                        <p
                          dir="rtl"
                          lang="he"
                          className="font-serif text-sm text-right line-clamp-2 leading-relaxed"
                        >
                          {bm.excerptHe}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBookmarks((prev) => prev.filter((item) => item.id !== bm.id))
                        }
                        aria-label="სანიშნის წაშლა"
                        className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </article>
                  );
                })}
              </div>
            )
          ) : history.length === 0 ? (
            <div className={`rounded-xl border border-dashed p-8 text-center space-y-2 ${subtleSurface}`}>
              <Clock className={`w-6 h-6 mx-auto opacity-55 ${accentText}`} />
              <p className="text-sm font-semibold">კითხვის ისტორია ცარიელია</p>
              <p className={`text-xs ${mutedText}`}>
                გახსნილი თავები და დაფები ავტომატურად გამოჩნდება აქ.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {history.map((h) => {
                const refKa = localizeRefKa(h.ref);
                const locKa = refKa.locationKa;
                const displayTitle =
                  (containsLatinScript(h.ref) ? refKa.titleKa : '') ||
                  localizeBookTitleKa(h.bookTitle || h.ref);
                return (
                  <button
                    key={`${h.ref}-${h.visitedAt}`}
                    type="button"
                    data-sefaria-mist-item="true"
                    onClick={() => handleOpenRef(h.ref)}
                    className={`w-full rounded-xl border p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer hover:border-[#1E4E79] transition-colors ${cardSurface}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">
                        {displayTitle}
                      </div>
                      <div className={`text-xs tabular-nums ${mutedText}`}>
                        {locKa ? `${locKa} · ` : ''}
                        {h.visitedAt}
                      </div>
                    </div>
                    <span
                      dir="rtl"
                      lang="he"
                      className={`font-serif text-sm shrink-0 ${mutedText}`}
                    >
                      {h.heRef}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      )}
      </div>

      {/* ===================================================================== */}
      {/* BOTTOM SCROLL MIST VEIL (Text emerges smoothly from atmospheric mist)  */}
      {/* ===================================================================== */}
      <div
        aria-hidden="true"
        data-sefaria-bottom-mist="true"
        className="fixed bottom-0 inset-x-0 z-[45] h-28 sm:h-32 pointer-events-none"
      >
        <div
          className="absolute inset-0"
          style={{
            backdropFilter: 'blur(3.5px)',
            WebkitBackdropFilter: 'blur(3.5px)',
            maskImage:
              'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.75) 38%, rgba(0,0,0,0.22) 72%, rgba(0,0,0,0) 100%)',
            WebkitMaskImage:
              'linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.75) 38%, rgba(0,0,0,0.22) 72%, rgba(0,0,0,0) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: themeDark
              ? 'linear-gradient(to top, rgba(22,21,20,0.98) 0%, rgba(22,21,20,0.9) 34%, rgba(22,21,20,0.48) 70%, rgba(22,21,20,0) 100%)'
              : themeSepia
                ? 'linear-gradient(to top, rgba(246,239,226,0.98) 0%, rgba(246,239,226,0.9) 34%, rgba(246,239,226,0.48) 70%, rgba(246,239,226,0) 100%)'
                : 'linear-gradient(to top, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0.9) 34%, rgba(255,255,255,0.48) 70%, rgba(255,255,255,0) 100%)',
          }}
        />
      </div>

      {/* ===================================================================== */}
      {/* FLOATING GLASSMORPHISM BOTTOM NAVIGATION BAR                          */}
      {/* Swipe down to collapse to 3 docked bottom controls (2 spheres + search) */}
      {/* ===================================================================== */}
      <nav
        aria-label="სეფარიას ნავიგაცია"
        data-sefaria-bottom-nav="true"
        data-collapsed={bottomNavCollapsed ? 'true' : 'false'}
        className="fixed bottom-0 inset-x-0 z-50 pointer-events-none px-1.5 sm:px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div
          ref={bottomNavRef}
          style={{ height: `${bottomNavGeo.H}px` }}
          onPointerDown={(e) => startNavSwipe(e.clientY, e.clientX, 'pointer')}
          onPointerMove={(e) => moveNavSwipe(e.clientY, e.clientX, 'pointer')}
          onPointerUp={(e) => endNavSwipe(e.clientY, 'pointer')}
          onPointerCancel={() => {
            navSwipeRef.current = null;
            setNavDragOffsetY(0);
          }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) startNavSwipe(t.clientY, t.clientX, 'touch');
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (t) moveNavSwipe(t.clientY, t.clientX, 'touch');
          }}
          onTouchEnd={(e) => {
            if (navSwipeRef.current?.didSwipe && e.cancelable) {
              e.preventDefault();
            }
            const t = e.changedTouches[0];
            endNavSwipe(t?.clientY, 'touch');
          }}
          onTouchCancel={() => {
            navSwipeRef.current = null;
            setNavDragOffsetY(0);
          }}
          onClickCapture={(e) => {
            if (suppressNavClickRef.current) {
              e.preventDefault();
              e.stopPropagation();
              suppressNavClickRef.current = false;
            }
          }}
          className={`relative w-full max-w-[760px] mx-auto select-none touch-none ${
            bottomNavCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          {/* Invisible bottom-edge swipe-up strip when collapsed (no extra visual chrome) */}
          {bottomNavCollapsed && (
            <div
              aria-hidden="true"
              data-sefaria-collapsed-swipe-strip="true"
              className="pointer-events-auto touch-none absolute inset-x-0 bottom-0 h-[46px] z-[5]"
            />
          )}

          {/* Sliding Panel Layer (Backdrop Blur + Dark Navy Glass SVG Contour) */}
          <div
            aria-hidden={bottomNavCollapsed ? 'true' : undefined}
            style={{
              transform: `translateY(${
                bottomNavCollapsed
                  ? Math.max(0, bottomNavGeo.H + 30 + Math.round(navDragOffsetY * 1.4))
                  : navDragOffsetY
              }px)`,
              opacity: bottomNavCollapsed ? 0 : 1,
            }}
            className={`pointer-events-none absolute inset-0 ${
              navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
            }`}
          >
            {/* Backdrop-blur glass layer clipped to exact SVG pocket path when supported */}
            {typeof CSS !== 'undefined' &&
              typeof CSS.supports === 'function' &&
              CSS.supports('clip-path', 'path("M 0 0")') && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    clipPath: `path('${bottomNavGeo.path}')`,
                    backdropFilter: 'blur(18px)',
                    WebkitBackdropFilter: 'blur(18px)',
                  }}
                />
              )}

            {/* Custom Floating Dark-Navy Glass Panel Contour with Electric-Blue Border & Neon Glow */}
            <svg
              aria-hidden="true"
              viewBox={`-16 -14 ${bottomNavGeo.W + 32} ${bottomNavGeo.H + 28}`}
              width={bottomNavGeo.W + 32}
              height={bottomNavGeo.H + 28}
              className="pointer-events-none absolute overflow-visible"
              style={{ left: -16, top: -14 }}
            >
              <defs>
                <linearGradient id="sefaria-bnav-fill" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#181B24" stopOpacity="0.93" />
                  <stop offset="52%" stopColor="#14171E" stopOpacity="0.94" />
                  <stop offset="100%" stopColor="#0B0D11" stopOpacity="0.96" />
                </linearGradient>
                <radialGradient id="sefaria-bnav-glow-center" cx="50%" cy="100%" r="58%">
                  <stop offset="0%" stopColor="#C69E4B" stopOpacity="0.28" />
                  <stop offset="45%" stopColor="#B08228" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#020617" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="sefaria-bnav-border" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#C69E4B" stopOpacity="0.88" />
                  <stop offset="22%" stopColor="#C69E4B" stopOpacity="0.96" />
                  <stop offset="50%" stopColor="#DFC27C" stopOpacity="1" />
                  <stop offset="78%" stopColor="#C69E4B" stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#C69E4B" stopOpacity="0.88" />
                </linearGradient>
                <filter id="sefaria-bnav-neon" x="-15%" y="-35%" width="130%" height="170%">
                  <feGaussianBlur stdDeviation="3.4" result="blur" />
                </filter>
              </defs>

              {/* Outer Cyan / Blue Neon Glow Halo */}
              <path
                d={bottomNavGeo.path}
                fill="none"
                stroke="#D4A44A"
                strokeOpacity="0.55"
                strokeWidth="4.2"
                filter="url(#sefaria-bnav-neon)"
              />

              {/* Main Glass Gradient Fill */}
              <path d={bottomNavGeo.path} fill="url(#sefaria-bnav-fill)" />

              {/* Soft Internal Blue/Cyan Bottom Reflection */}
              <path d={bottomNavGeo.path} fill="url(#sefaria-bnav-glow-center)" />

              {/* Crisp Thin Luminous Electric-Blue Outer Border */}
              <path
                d={bottomNavGeo.path}
                fill="none"
                stroke="url(#sefaria-bnav-border)"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* LEFT FLOATING CIRCULAR BUTTON — AI ASSISTANT (Remains docked at bottom edge when collapsed) */}
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            data-kacuna-toggle="true"
            aria-label="AI ასისტენტი"
            title="AI ასისტენტი"
            onClick={() => window.dispatchEvent(new CustomEvent('talmud-toggle-kacuna'))}
            style={{
              left: `${bottomNavGeo.cxL - bottomNavGeo.orbR}px`,
              top: `${bottomNavGeo.orbCy - bottomNavGeo.orbR}px`,
              width: `${bottomNavGeo.orbD}px`,
              height: `${bottomNavGeo.orbD}px`,
              transform: `translateY(${
                bottomNavCollapsed
                  ? Math.max(0, bottomNavGeo.H - bottomNavGeo.orbD - 4) +
                    Math.round(navDragOffsetY * 0.4)
                  : Math.round(navDragOffsetY * 0.42)
              }px)`,
              boxShadow:
                '0 0 14px rgba(198,158,75, 0.45), 0 0 22px rgba(232,190,90, 0.28), inset 0 1px 2px rgba(228,207,163, 0.65)',
            }}
            className={`pointer-events-auto touch-none absolute z-20 rounded-full border-[1.5px] border-amber-300/95 bg-[#111318] flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
              navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
            }`}
          >
            <LifelikeGlassOrbKacunaAvatar speaking={false} stopped={false} sizeClass="w-full h-full" />
          </button>

          {/* RIGHT FLOATING CIRCULAR BUTTON — BACK TO TOP (Matching 3D Rotating Sphere Animation + Docked when collapsed) */}
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            data-sefaria-top-orb="true"
            aria-label="თავში"
            title="თავში დაბრუნება"
            onClick={handleScrollToTop}
            style={{
              left: `${bottomNavGeo.cxR - bottomNavGeo.orbR}px`,
              top: `${bottomNavGeo.orbCy - bottomNavGeo.orbR}px`,
              width: `${bottomNavGeo.orbD}px`,
              height: `${bottomNavGeo.orbD}px`,
              transform: `translateY(${
                bottomNavCollapsed
                  ? Math.max(0, bottomNavGeo.H - bottomNavGeo.orbD - 4) +
                    Math.round(navDragOffsetY * 0.4)
                  : Math.round(navDragOffsetY * 0.42)
              }px)`,
              boxShadow:
                '0 0 14px rgba(198,158,75, 0.42), 0 0 22px rgba(232,190,90, 0.24), inset 0 1.5px 3px rgba(228,207,163, 0.45)',
            }}
            className={`pointer-events-auto touch-none absolute z-20 rounded-full border-[1.5px] border-amber-300/95 bg-[#111318] flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
              navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
            }`}
          >
            <LifelikeGlassOrbKacunaAvatar speaking={false} stopped={false} sizeClass="w-full h-full">
              <ArrowUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#D4B46A] stroke-[2.4] shrink-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
              <span className="text-[7.5px] min-[400px]:text-[8.5px] sm:text-[9.5px] font-bold tracking-tight leading-none text-[#E4CFA3] whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                თავში
              </span>
            </LifelikeGlassOrbKacunaAvatar>
          </button>

          {/* 5 SYMMETRIC NAVIGATION ITEMS INSIDE THE GLASS PANEL */}
          <div
            style={{
              height: `${bottomNavGeo.H}px`,
              paddingLeft: `${bottomNavGeo.sidePad}px`,
              paddingRight: `${bottomNavGeo.sidePad}px`,
              gridTemplateColumns: `minmax(0,1fr) minmax(0,1fr) ${bottomNavGeo.centerColW}px minmax(0,1fr) minmax(0,1fr)`,
            }}
            className="relative z-10 grid items-stretch w-full pointer-events-none"
          >
            {/* 1. ბიბლიოთეკა */}
            <div
              aria-hidden={bottomNavCollapsed ? 'true' : undefined}
              style={{
                transform: `translateY(${
                  bottomNavCollapsed ? bottomNavGeo.H + 30 : navDragOffsetY
                }px)`,
                opacity: bottomNavCollapsed ? 0 : 1,
              }}
              className={`relative flex items-stretch justify-center min-w-0 ${
                bottomNavCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
              } ${navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''}`}
            >
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                tabIndex={bottomNavCollapsed ? -1 : 0}
                aria-current={activeTab === 'library' ? 'page' : undefined}
                onClick={() => setActiveTab('library')}
                className={`w-full pl-2 sm:pl-4 pr-0.5 pt-[24px] sm:pt-[28px] pb-[7px] sm:pb-[9px] flex flex-col items-center justify-between cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 rounded-l-2xl ${
                  activeTab === 'library'
                    ? 'text-white'
                    : 'text-slate-200/85 hover:text-white'
                }`}
              >
                <BookOpen
                  className={`w-[16px] h-[16px] sm:w-[19px] sm:h-[19px] shrink-0 transition-all ${
                    activeTab === 'library'
                      ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(232,190,90,0.85)]'
                      : 'text-amber-400/90'
                  }`}
                />
                <span className="text-[9px] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px] sm:text-xs font-medium tracking-[-0.025em] sm:tracking-normal whitespace-nowrap leading-none">
                  ბიბლიოთეკა
                </span>
              </button>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-[26px] sm:top-[30px] bottom-[10px] sm:bottom-[12px] w-px bg-gradient-to-b from-transparent via-amber-400/30 to-transparent"
              />
            </div>

            {/* 2. წამკითხველი */}
            <div
              aria-hidden={bottomNavCollapsed ? 'true' : undefined}
              style={{
                transform: `translateY(${
                  bottomNavCollapsed ? bottomNavGeo.H + 30 : navDragOffsetY
                }px)`,
                opacity: bottomNavCollapsed ? 0 : 1,
              }}
              className={`relative flex items-stretch justify-center min-w-0 ${
                bottomNavCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
              } ${navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''}`}
            >
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                tabIndex={bottomNavCollapsed ? -1 : 0}
                aria-current={activeTab === 'reader' ? 'page' : undefined}
                onClick={() => setActiveTab('reader')}
                className={`w-full px-0.5 pt-[24px] sm:pt-[28px] pb-[7px] sm:pb-[9px] flex flex-col items-center justify-between cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 ${
                  activeTab === 'reader'
                    ? 'text-white'
                    : 'text-slate-200/85 hover:text-white'
                }`}
              >
                <Play
                  fill="currentColor"
                  className={`w-[16px] h-[16px] sm:w-[19px] sm:h-[19px] shrink-0 transition-all ${
                    activeTab === 'reader'
                      ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(232,190,90,0.9)]'
                      : 'text-amber-400/90'
                  }`}
                />
                <span className="text-[9px] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px] sm:text-xs font-medium tracking-[-0.025em] sm:tracking-normal whitespace-nowrap leading-none">
                  წამკითხველი
                </span>
              </button>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-[26px] sm:top-[30px] bottom-[10px] sm:bottom-[12px] w-px bg-gradient-to-b from-transparent via-amber-400/30 to-transparent"
              />
            </div>

            {/* 3. CENTRAL SEARCH POCKET — ძიება (Matching Talmud Daf 3D Search sphere + golden crescent cradle; remains docked at bottom edge when collapsed) */}
            <div className="relative flex items-stretch justify-center min-w-0 pointer-events-auto">
              <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
                <defs>
                  <clipPath id="sefaria-search-3d-cradle-clip" clipPathUnits="objectBoundingBox">
                    <path d="M 0.156 0.460 L 0.172 0.462 C 0.255 0.742, 0.735 0.742, 0.818 0.462 L 0.866 0.462 Q 0.873 0.464 0.872 0.474 A 0.374 0.365 0 0 1 0.118 0.474 Q 0.117 0.464 0.124 0.462 Z" />
                  </clipPath>
                </defs>
              </svg>
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                data-sefaria-search-sphere="true"
                aria-label="ძიება"
                aria-current={activeTab === 'search' ? 'page' : undefined}
                onClick={() => setActiveTab('search')}
                style={{
                  transform: `translateY(${
                    bottomNavCollapsed
                      ? Math.max(0, bottomNavGeo.H - (bottomNavGeo.W >= 560 ? 60 : 54)) +
                        Math.round(navDragOffsetY * 0.35)
                      : Math.round(navDragOffsetY * 0.42)
                  }px)`,
                }}
                className={`touch-none w-full pt-0 pb-[5px] sm:pb-[7px] flex flex-col items-center justify-between cursor-pointer hover:scale-[1.03] active:scale-95 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 ${
                  navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''
                } ${activeTab === 'search' ? 'text-white' : 'text-slate-100/90 hover:text-white'}`}
              >
                <span
                  className={`relative block w-[50px] min-[400px]:w-[56px] sm:w-[64px] -mt-[8px] sm:-mt-[10px] aspect-[1268/1218] shrink-0 pointer-events-none select-none ${
                    activeTab === 'search'
                      ? 'drop-shadow-[0_0_18px_rgba(232,190,90,0.72)]'
                      : 'drop-shadow-[0_4px_14px_rgba(212,164,74,0.42)]'
                  }`}
                >
                  {/* Rotating 3D blue globe inside the stationary golden cradle */}
                  <span
                    className="absolute left-[15.6%] top-[7.0%] w-[67.8%] h-[70.6%] rounded-full overflow-hidden z-10 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle at 31% 24%, #E0F2FE 0%, #C69E4B 17%, #C8983C 44%, #8E661A 72%, #091D4A 100%)',
                      boxShadow:
                        activeTab === 'search'
                          ? 'inset 0 0 0 1.4px rgba(246, 211, 101, 0.98), inset 0 2px 5px rgba(255,255,255,0.68), inset 0 -6px 10px rgba(7,20,58,0.68)'
                          : 'inset 0 0 0 1.4px rgba(246, 211, 101, 0.92), inset 0 2px 4px rgba(255,255,255,0.55), inset 0 -6px 10px rgba(7,20,58,0.68)',
                    }}
                  >
                    <AxialRotatingSphereCanvas accentColor="#C69E4B" idx={0} />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        background:
                          'radial-gradient(ellipse at 28% 22%, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 24%, transparent 54%), radial-gradient(ellipse at 65% 86%, rgba(198,158,75,0.22) 0%, transparent 45%)',
                      }}
                    />
                    <svg
                      viewBox="0 0 40 40"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 m-auto w-[58%] h-[58%] drop-shadow-[0_1.5px_2.5px_rgba(0,0,0,0.65)]"
                    >
                      <defs>
                        <linearGradient id="sefaria-search-3d-loupe-gold" x1="15%" y1="10%" x2="85%" y2="90%">
                          <stop offset="0%" stopColor="#FFFBEB" />
                          <stop offset="28%" stopColor="#D4B46A" />
                          <stop offset="68%" stopColor="#D97706" />
                          <stop offset="100%" stopColor="#92400E" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="21.5"
                        cy="17.5"
                        r="8.8"
                        fill="none"
                        stroke="url(#sefaria-search-3d-loupe-gold)"
                        strokeWidth="3.6"
                      />
                      <circle
                        cx="21.5"
                        cy="17.5"
                        r="8.8"
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="0.9"
                      />
                      <line
                        x1="15.1"
                        y1="23.9"
                        x2="8.8"
                        y2="30.2"
                        stroke="url(#sefaria-search-3d-loupe-gold)"
                        strokeWidth="4.0"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  {/* Stationary golden half-sphere cradle */}
                  <img
                    src="/assets/aistudio/Screenshot_2026-11-16-15-32-33-867_com.android.chrome-edit_6e09314e.jpg"
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    style={{
                      clipPath:
                        'polygon(12.0% 46.2%, 15.6% 46.0%, 17.2% 46.2%, 23.9% 53.8%, 30.9% 59.6%, 38.2% 63.8%, 45.6% 66.4%, 49.5% 67.2%, 53.4% 66.4%, 60.8% 63.8%, 68.1% 59.6%, 75.1% 53.8%, 81.8% 46.2%, 86.6% 46.2%, 87.2% 47.4%, 84.3% 61.4%, 76.2% 73.2%, 63.9% 81.1%, 49.5% 83.9%, 35.1% 81.1%, 22.8% 73.2%, 14.7% 61.4%, 11.8% 47.4%)',
                    }}
                    className="relative z-20 w-full h-full object-fill pointer-events-none select-none"
                  />
                </span>
                <span
                  className={`text-[9.5px] min-[400px]:text-[10.5px] sm:text-xs font-medium tracking-[-0.02em] sm:tracking-normal whitespace-nowrap leading-none transition-colors ${
                    bottomNavCollapsed
                      ? 'px-2 py-0.5 rounded-full bg-[#14171E]/92 border border-amber-400/50 text-amber-100 shadow-[0_2px_10px_rgba(2,8,25,0.65)]'
                      : ''
                  }`}
                >
                  ძიება
                </span>
              </button>
              <span
                aria-hidden="true"
                style={{ opacity: bottomNavCollapsed ? 0 : 1 }}
                className="pointer-events-none absolute right-0 top-[26px] sm:top-[30px] bottom-[10px] sm:bottom-[12px] w-px bg-gradient-to-b from-transparent via-amber-400/30 to-transparent transition-opacity duration-200"
              />
            </div>

            {/* 4. ფურცლები */}
            <div
              aria-hidden={bottomNavCollapsed ? 'true' : undefined}
              style={{
                transform: `translateY(${
                  bottomNavCollapsed ? bottomNavGeo.H + 30 : navDragOffsetY
                }px)`,
                opacity: bottomNavCollapsed ? 0 : 1,
              }}
              className={`relative flex items-stretch justify-center min-w-0 ${
                bottomNavCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
              } ${navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''}`}
            >
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                tabIndex={bottomNavCollapsed ? -1 : 0}
                aria-current={activeTab === 'sheets' ? 'page' : undefined}
                onClick={() => setActiveTab('sheets')}
                className={`w-full px-0.5 pt-[24px] sm:pt-[28px] pb-[7px] sm:pb-[9px] flex flex-col items-center justify-between cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 ${
                  activeTab === 'sheets'
                    ? 'text-white'
                    : 'text-slate-200/85 hover:text-white'
                }`}
              >
                <Files
                  className={`w-[16px] h-[16px] sm:w-[19px] sm:h-[19px] shrink-0 transition-all ${
                    activeTab === 'sheets'
                      ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(232,190,90,0.85)]'
                      : 'text-amber-400/90'
                  }`}
                />
                <span className="text-[9px] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px] sm:text-xs font-medium tracking-[-0.025em] sm:tracking-normal whitespace-nowrap leading-none">
                  ფურცლები
                </span>
              </button>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-[26px] sm:top-[30px] bottom-[10px] sm:bottom-[12px] w-px bg-gradient-to-b from-transparent via-amber-400/30 to-transparent"
              />
            </div>

            {/* 5. სანიშნეები */}
            <div
              aria-hidden={bottomNavCollapsed ? 'true' : undefined}
              style={{
                transform: `translateY(${
                  bottomNavCollapsed ? bottomNavGeo.H + 30 : navDragOffsetY
                }px)`,
                opacity: bottomNavCollapsed ? 0 : 1,
              }}
              className={`relative flex items-stretch justify-center min-w-0 ${
                bottomNavCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
              } ${navDragOffsetY === 0 ? 'transition-all duration-300 ease-out' : ''}`}
            >
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                tabIndex={bottomNavCollapsed ? -1 : 0}
                aria-current={activeTab === 'saved' ? 'page' : undefined}
                onClick={() => setActiveTab('saved')}
                className={`w-full pr-2 sm:pr-4 pl-0.5 pt-[24px] sm:pt-[28px] pb-[7px] sm:pb-[9px] flex flex-col items-center justify-between cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 rounded-r-2xl ${
                  activeTab === 'saved'
                    ? 'text-white'
                    : 'text-slate-200/85 hover:text-white'
                }`}
              >
                <Bookmark
                  className={`w-[16px] h-[16px] sm:w-[19px] sm:h-[19px] shrink-0 transition-all ${
                    activeTab === 'saved'
                      ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(232,190,90,0.85)]'
                      : 'text-amber-400/90'
                  }`}
                />
                <span className="text-[9px] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px] sm:text-xs font-medium tracking-[-0.025em] sm:tracking-normal whitespace-nowrap leading-none">
                  სანიშნეები
                </span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* ===================================================================== */}
      {/* CONTEXTUAL AUDIO TRIGGER & PREMIUM FLOATING TTS AUDIO PLAYER         */}
      {/* ===================================================================== */}
      <SefariaContextualAudioButton
        anchor={contextualAnchor}
        onPlaySelection={(anc) => handlePlayAudioPassage(anc.passage, 'selected')}
        onPlayFullPassage={(anc) =>
          handlePlayAudioPassage(
            { ...anc.passage, selectedExcerpt: undefined },
            anc.passage.sourceKind === 'verse' ? 'chapter' : 'paragraph'
          )
        }
        onDismiss={() => setContextualAnchor(null)}
      />

      <SefariaAudioPlayer
        snapshot={audioSnapshot}
        audioSettings={audioSettings}
        onUpdateAudioSettings={handleUpdateAudioSettings}
        isCurrentBookmarked={
          audioSnapshot.currentPassage ? isRefBookmarked(audioSnapshot.currentPassage.ref) : false
        }
        onToggleCurrentBookmark={() => {
          const cur = audioSnapshot.currentPassage;
          if (!cur) return;
          toggleBookmark({
            ref: cur.ref,
            bookTitle: cur.bookTitleKa,
            heRef: cur.heRef || cur.labelKa,
            excerptHe: cur.hebrewText || cur.georgianText || cur.labelKa,
          });
        }}
        onTranslatePassageKa={async (passage) => {
          const ka = await translateSefariaSegmentKa(
            passage.ref,
            passage.hebrewText,
            passage.englishText
          );
          if (ka) {
            setTranslationsMap((prev) => ({ ...prev, [passage.ref]: ka }));
            const updatedQueue = audioSnapshot.queue.map((item) =>
              item.id === passage.id || item.ref === passage.ref
                ? { ...item, georgianText: ka }
                : item
            );
            sefariaTtsEngine.updateQueuePassages(updatedQueue);
          }
        }}
        canPrevSection={Boolean(readerPage?.prev)}
        canNextSection={Boolean(readerPage?.next)}
        onRequestPrevSection={() => {
          if (readerPage?.prev) {
            pendingContinuousStartRef.current = true;
            void handleOpenRef(readerPage.prev);
          }
        }}
        onRequestNextSection={() => {
          if (readerPage?.next) {
            pendingContinuousStartRef.current = true;
            void handleOpenRef(readerPage.next);
          }
        }}
        bottomOffsetPx={bottomNavCollapsed ? 62 : 94}
        onTogglePlayPause={() => {
          void sefariaTtsEngine.togglePlayPause();
        }}
        onSeekToTime={(sec) => {
          void sefariaTtsEngine.seekToTime(sec);
        }}
        onSeekBy={(delta) => {
          void sefariaTtsEngine.seekBy(delta);
        }}
        onPrevPassage={() => {
          void sefariaTtsEngine.prevPassage();
        }}
        onNextPassage={() => {
          void sefariaTtsEngine.nextPassage();
        }}
        onJumpToPassage={(idx) => {
          void sefariaTtsEngine.jumpToPassage(idx);
        }}
        onChangeSpeed={(sp) => {
          handleUpdateAudioSettings({ defaultSpeed: sp });
          void sefariaTtsEngine.setSpeed(sp);
        }}
        onChangeVolume={(vol) => {
          handleUpdateAudioSettings({ volume: vol, muted: vol === 0 });
          sefariaTtsEngine.setVolume(vol);
        }}
        onToggleMute={() => {
          handleUpdateAudioSettings({ muted: !audioSnapshot.muted });
          sefariaTtsEngine.toggleMute();
        }}
        onChangeReadingMode={(mode) => {
          void sefariaTtsEngine.setReadingMode(mode);
        }}
        onChangeSourceChoice={(choice) => {
          handleUpdateAudioSettings({
            preferredLanguage:
              choice === 'ka' ? 'ka' : choice === 'en' ? 'en' : 'he',
          });
          void sefariaTtsEngine.setSourceChoice(choice);
        }}
        onRetry={() => {
          void sefariaTtsEngine.retry();
        }}
        onFallbackLocal={() => {
          void sefariaTtsEngine.fallbackToLocal();
        }}
        onMinimize={() => sefariaTtsEngine.minimize()}
        onExpand={() => sefariaTtsEngine.expand()}
        onClose={() => sefariaTtsEngine.close()}
      />
    </div>
  );
};
