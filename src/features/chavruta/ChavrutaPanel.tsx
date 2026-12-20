import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  BookOpenText,
  Camera,
  Check,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  GripHorizontal,
  HardDrive,
  Info,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Pin,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  CHAVRUTA_DISCLAIMER_BADGE,
  buildCompanionModeBundle,
  normalizeChavrutaLang,
  readActiveAppLanguage,
} from './chavrutaPrompt';
import {
  CHAVRUTA_LIVE_MODEL_OPTIONS,
  CHAVRUTA_VOICE_OPTIONS,
  type ChavrutaMode,
  type ChavrutaPassageContext,
  type ChavrutaVoiceName,
} from './chavrutaTypes';
import { RabbiAvatarStage } from './RabbiAvatarStage';
import {
  readStoredAvatarMode,
  writeStoredAvatarMode,
  type AvatarMode,
} from './avatarTypes';
import { useAvatarSync } from './useAvatarSync';
import {
  clearRabbiCache,
  downloadRabbiAssetsOffline,
  getRabbiCacheStatus,
  RABBI_MEDIA_URLS,
  type RabbiCacheStatus,
} from './rabbiCache';
import {
  isSameActiveSource,
  validateAndParseSourceRef,
  type ValidatedSourceTarget,
} from './sourceNavigation';
import { useGeminiLiveChavruta } from './useGeminiLiveChavruta';

const LazyRabbiAvatar3D = lazy(() => import('./RabbiAvatar3D'));

interface Avatar3DErrorBoundaryProps {
  onError: (reason: string) => void;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

class Avatar3DErrorBoundary extends React.Component<
  Avatar3DErrorBoundaryProps,
  { hasError: boolean }
> {
  override state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    this.props.onError('3D renderer failed to load — switched to 2D avatar.');
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const AUTO_OPEN_SEFARIA_STORAGE_KEY = 'chavruta-auto-open-sefaria-v1';
const SEFARIA_DRAWER_STATUS_EVENT = 'talmud-sefaria-drawer-status';
const HIDE_DELAY_MS = 450;

interface SefariaDrawerStatusEventDetail {
  ref?: string;
  status?: 'loaded' | 'error';
  error?: string;
}

function triggerSafeSefariaAnchor(url: string): void {
  if (typeof document === 'undefined' || !url.startsWith('https://www.sefaria.org/')) {
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const FLOAT_MIN_WIDTH = 176;
const FLOAT_MIN_HEIGHT = 216;
const FLOAT_COMPACT_CHROME_WIDTH = 270;

function clampFloatingSize(
  width: number,
  height: number
): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return {
      width: Math.max(FLOAT_MIN_WIDTH, width),
      height: Math.max(FLOAT_MIN_HEIGHT, height),
    };
  }
  const maxWidth = Math.max(
    FLOAT_MIN_WIDTH,
    Math.min(720, Math.floor(window.innerWidth * 0.92))
  );
  const maxHeight = Math.max(
    FLOAT_MIN_HEIGHT,
    Math.min(820, Math.floor(window.innerHeight * 0.88))
  );
  return {
    width: Math.round(Math.min(maxWidth, Math.max(FLOAT_MIN_WIDTH, width))),
    height: Math.round(Math.min(maxHeight, Math.max(FLOAT_MIN_HEIGHT, height))),
  };
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

function clampFloatingPosition(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const margin = 8;
  const maxX = Math.max(margin, window.innerWidth - width - margin);
  const maxY = Math.max(64, window.innerHeight - height - margin);
  return {
    x: Math.min(maxX, Math.max(margin, x)),
    y: Math.min(maxY, Math.max(64, y)),
  };
}

export type ChavrutaNavigateResult = boolean | 'pending' | 'fallback' | void;

export interface ChavrutaPanelProps {
  open: boolean;
  isWide: boolean;
  onToggleWide: () => void;
  onClose: () => void;
  onFloatingChange?: (floating: boolean) => void;
  passageContext: ChavrutaPassageContext;
  getPdfCanvas: () => HTMLCanvasElement | null;
  uiLang?: string;
  onNavigateSource?: (target: ValidatedSourceTarget) => ChavrutaNavigateResult;
}

export const ChavrutaPanel: React.FC<ChavrutaPanelProps> = ({
  open,
  isWide,
  onToggleWide,
  onClose,
  onFloatingChange,
  passageContext,
  getPdfCanvas,
  uiLang,
  onNavigateSource,
}) => {
  const activeLang = useMemo(
    () => (uiLang ? normalizeChavrutaLang(uiLang) : readActiveAppLanguage()),
    [uiLang]
  );
  const [mode, setMode] = useState<ChavrutaMode>('live');
  const [showSettings, setShowSettings] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [showPassageLine, setShowPassageLine] = useState(false);
  const [stageFullscreen, setStageFullscreen] = useState(false);
  const [isStageHovered, setIsStageHovered] = useState(false);
  const [isFloating, setIsFloating] = useState(false);
  const [isFloatingCompact, setIsFloatingCompact] = useState(false);
  const [floatingPos, setFloatingPos] = useState<{ x: number; y: number } | null>(null);
  const [floatingSize, setFloatingSize] = useState<{ width: number; height: number } | null>(null);
  const [isDraggingFloat, setIsDraggingFloat] = useState(false);
  const [isResizingFloat, setIsResizingFloat] = useState(false);
  const [isNarrowPane, setIsNarrowPane] = useState(false);
  const panelRootRef = useRef<HTMLElement | null>(null);
  const floatingAsideRef = useRef<HTMLElement | null>(null);
  const hoverLeaveTimerRef = useRef<number | null>(null);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const resizeOriginRef = useRef<{
    corner: 'se' | 'sw';
    pointerX: number;
    pointerY: number;
    startWidth: number;
    startHeight: number;
    startX: number;
    startY: number;
  } | null>(null);
  const pinchOriginRef = useRef<{
    startDist: number;
    startWidth: number;
    startHeight: number;
    centerX: number;
    centerY: number;
  } | null>(null);
  const [draftText, setDraftText] = useState('');
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const [externalSefariaTarget, setExternalSefariaTarget] = useState<ValidatedSourceTarget | null>(
    null
  );
  const [autoOpenSefaria, setAutoOpenSefaria] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(AUTO_OPEN_SEFARIA_STORAGE_KEY) === 'true';
  });
  const [avatarMode, setAvatarMode] = useState<AvatarMode>(() => readStoredAvatarMode());
  const [avatarFallbackNotice, setAvatarFallbackNotice] = useState<string | null>(null);
  const [cacheStatus, setCacheStatus] = useState<RabbiCacheStatus>({
    supported: true,
    cachedCount: 0,
    totalCount: RABBI_MEDIA_URLS.length,
    cachedUrls: [],
    isComplete: false,
  });
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheProgressText, setCacheProgressText] = useState<string | null>(null);
  const [cacheError, setCacheError] = useState<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const pendingNavRef = useRef<ValidatedSourceTarget | null>(null);
  const activeEmbeddedKeyRef = useRef<string | null>(null);
  const lastAutoOpenedKeyRef = useRef<string | null>(null);
  const passageContextRef = useRef<ChavrutaPassageContext>(passageContext);
  const getPdfCanvasRef = useRef<() => HTMLCanvasElement | null>(getPdfCanvas);
  const onNavigateSourceRef = useRef<ChavrutaPanelProps['onNavigateSource']>(onNavigateSource);
  const autoOpenSefariaRef = useRef<boolean>(autoOpenSefaria);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  passageContextRef.current = passageContext;
  getPdfCanvasRef.current = getPdfCanvas;
  onNavigateSourceRef.current = onNavigateSource;
  autoOpenSefariaRef.current = autoOpenSefaria;

  const clearHoverLeaveTimer = useCallback(() => {
    if (hoverLeaveTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  const handleStageMouseEnter = useCallback(() => {
    if (!stageFullscreen) return;
    clearHoverLeaveTimer();
    setIsStageHovered(true);
  }, [stageFullscreen, clearHoverLeaveTimer]);

  const handleStageMouseLeave = useCallback(() => {
    if (!stageFullscreen) return;
    clearHoverLeaveTimer();
    hoverLeaveTimerRef.current = window.setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setIsStageHovered(false);
    }, HIDE_DELAY_MS);
  }, [stageFullscreen, clearHoverLeaveTimer]);

  const handleToggleStageFullscreen = useCallback(() => {
    clearHoverLeaveTimer();
    setStageFullscreen((prev) => {
      const next = !prev;
      setIsStageHovered(false);
      if (next) {
        setShowSettings(false);
      }
      return next;
    });
  }, [clearHoverLeaveTimer]);

  const defaultFloatWidth = isFloatingCompact ? 248 : 336;
  const defaultFloatHeight = isFloatingCompact ? 320 : showTranscript ? 520 : 464;
  const clampedFloatSize = clampFloatingSize(
    floatingSize?.width ?? defaultFloatWidth,
    floatingSize?.height ?? defaultFloatHeight
  );
  const floatWidth = clampedFloatSize.width;
  const floatHeight = clampedFloatSize.height;
  const isFloatChromeCompact = isFloatingCompact || floatWidth < FLOAT_COMPACT_CHROME_WIDTH;
  const floatPosRef = useRef<{ x: number; y: number } | null>(floatingPos);
  const floatSizeRef = useRef<{ width: number; height: number }>({
    width: floatWidth,
    height: floatHeight,
  });
  floatPosRef.current = floatingPos;
  floatSizeRef.current = { width: floatWidth, height: floatHeight };

  const setFloatingMode = useCallback(
    (nextFloating: boolean) => {
      setIsFloating(nextFloating);
      if (nextFloating) {
        setStageFullscreen(false);
        setIsStageHovered(false);
        setShowSettings(false);
        if (typeof window !== 'undefined') {
          setFloatingPos((prev) =>
            prev
              ? clampFloatingPosition(prev.x, prev.y, floatWidth, floatHeight)
              : clampFloatingPosition(
                  window.innerWidth - floatWidth - 16,
                  window.innerHeight - floatHeight - 84,
                  floatWidth,
                  floatHeight
                )
          );
        }
      }
      onFloatingChange?.(nextFloating);
    },
    [floatHeight, floatWidth, onFloatingChange]
  );

  // Sync floating attribute on documentElement so Sefaria side-docking knows when Chavruta floats
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (open && isFloating) {
      root.setAttribute('data-chavruta-floating', 'true');
    } else {
      root.removeAttribute('data-chavruta-floating');
    }
    return () => {
      root.removeAttribute('data-chavruta-floating');
    };
  }, [open, isFloating]);

  // Reset floating state when panel closes
  useEffect(() => {
    if (!open && isFloating) {
      setIsFloating(false);
      onFloatingChange?.(false);
    }
  }, [open, isFloating, onFloatingChange]);

  // Keep floating window inside viewport on resize
  useEffect(() => {
    if (!isFloating || typeof window === 'undefined') return;
    const onResize = () => {
      setFloatingSize((prev) => (prev ? clampFloatingSize(prev.width, prev.height) : prev));
      setFloatingPos((prev) => {
        const size = floatSizeRef.current;
        return prev
          ? clampFloatingPosition(prev.x, prev.y, size.width, size.height)
          : clampFloatingPosition(
              window.innerWidth - size.width - 16,
              window.innerHeight - size.height - 84,
              size.width,
              size.height
            );
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isFloating]);

  // Two-finger pinch-to-zoom resize for floating window (non-passive so page does not zoom)
  useEffect(() => {
    if (!isFloating) return;
    const el = floatingAsideRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      if (!t1 || !t2) return;
      const dist = getTouchDistance(t1, t2);
      if (dist < 10) return;

      const curSize = floatSizeRef.current;
      const curPos =
        floatPosRef.current ??
        clampFloatingPosition(
          window.innerWidth - curSize.width - 16,
          window.innerHeight - curSize.height - 84,
          curSize.width,
          curSize.height
        );

      pinchOriginRef.current = {
        startDist: dist,
        startWidth: curSize.width,
        startHeight: curSize.height,
        centerX: curPos.x + curSize.width / 2,
        centerY: curPos.y + curSize.height / 2,
      };
      setIsDraggingFloat(false);
      dragOriginRef.current = null;
      resizeOriginRef.current = null;
      setIsResizingFloat(true);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const origin = pinchOriginRef.current;
      if (!origin || e.touches.length !== 2) return;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      if (!t1 || !t2) return;
      const dist = getTouchDistance(t1, t2);
      if (dist < 10) return;

      e.preventDefault();
      const ratio = dist / origin.startDist;
      const next = clampFloatingSize(
        origin.startWidth * ratio,
        origin.startHeight * ratio
      );
      setFloatingSize(next);
      setFloatingPos(
        clampFloatingPosition(
          origin.centerX - next.width / 2,
          origin.centerY - next.height / 2,
          next.width,
          next.height
        )
      );
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchOriginRef.current) {
        pinchOriginRef.current = null;
        setIsResizingFloat(false);
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
      pinchOriginRef.current = null;
    };
  }, [isFloating]);

  useEffect(() => {
    return () => {
      clearHoverLeaveTimer();
    };
  }, [clearHoverLeaveTimer]);

  const surfaceFallbackSefaria = useCallback(
    (target: ValidatedSourceTarget, reason?: string) => {
      setExternalSefariaTarget(target);
      setFallbackReason(
        reason || 'Embedded Sefaria could not load this source — open externally if needed.'
      );
      if (autoOpenSefariaRef.current && lastAutoOpenedKeyRef.current !== target.canonicalKey) {
        lastAutoOpenedKeyRef.current = target.canonicalKey;
        triggerSafeSefariaAnchor(target.sefariaUrl);
      }
    },
    []
  );

  const handleNavigateToSource = useCallback(
    (rawTarget: ValidatedSourceTarget) => {
      const validated = validateAndParseSourceRef(rawTarget.rawRef, rawTarget.kind, rawTarget.mode);
      if (!validated.ok) return;

      const currentCtx = passageContextRef.current;
      // Deduplicate against already-active Talmud daf, active embedded Sefaria ref, or in-flight request.
      if (
        isSameActiveSource(validated, currentCtx.tractateId, currentCtx.dafId) ||
        activeEmbeddedKeyRef.current === validated.canonicalKey ||
        pendingNavRef.current?.canonicalKey === validated.canonicalKey
      ) {
        return;
      }

      // Always prefer the in-app embedded Sefaria view first (for all kinds & modes).
      if (typeof onNavigateSourceRef.current === 'function') {
        const result = onNavigateSourceRef.current(validated);
        if (result === 'fallback' || result === false) {
          surfaceFallbackSefaria(validated);
          return;
        }
        setExternalSefariaTarget(null);
        setFallbackReason(null);
        pendingNavRef.current = validated;
        if (!validated.localTalmud && result !== 'pending') {
          activeEmbeddedKeyRef.current = validated.canonicalKey;
          pendingNavRef.current = null;
          liveSyncRef.current?.(
            currentCtx,
            getPdfCanvasRef.current,
            validated.normalizedRef,
            validated.canonicalKey
          );
        }
        return;
      }

      // No embedded handler mounted — expose secondary fallback link without dropping Live session.
      surfaceFallbackSefaria(validated);
    },
    [surfaceFallbackSefaria]
  );

  const live = useGeminiLiveChavruta({
    language: activeLang,
    passageContext,
    onNavigateToSource: handleNavigateToSource,
  });
  const liveSyncRef = useRef<typeof live.syncSourceContext | null>(null);
  liveSyncRef.current = live.syncSourceContext;

  const isDriverConnected =
    live.connectionStatus === 'connected' || live.connectionStatus === 'go_away';
  const avatarSync = useAvatarSync({
    state: live.rabbiState,
    isLive: isDriverConnected,
    active: open,
    subscribeAudioLevel: live.subscribeAudioLevel,
    subscribeBargeIn: live.subscribeBargeIn,
  });

  const handleSelectAvatarMode = useCallback((next: AvatarMode) => {
    setAvatarFallbackNotice(null);
    setAvatarMode(next);
    writeStoredAvatarMode(next);
  }, []);

  const handle3DUnavailable = useCallback((reason: string) => {
    setAvatarMode('2d');
    writeStoredAvatarMode('2d');
    setAvatarFallbackNotice(reason || 'WebGL unavailable — switched to 2D avatar.');
  }, []);

  const toggleAutoOpenSefaria = (next: boolean) => {
    setAutoOpenSefaria(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTO_OPEN_SEFARIA_STORAGE_KEY, next ? 'true' : 'false');
    }
  };

  // Listen for embedded Sefaria drawer load confirmation or fallback error.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onDrawerStatus = (e: Event) => {
      const detail = (e as CustomEvent<SefariaDrawerStatusEventDetail>).detail;
      if (!detail?.ref) return;
      const pending = pendingNavRef.current;
      if (!pending) return;
      const parsed = validateAndParseSourceRef(detail.ref, pending.kind, pending.mode);
      if (!parsed.ok || parsed.canonicalKey !== pending.canonicalKey) return;

      if (detail.status === 'loaded') {
        pendingNavRef.current = null;
        activeEmbeddedKeyRef.current = pending.canonicalKey;
        setExternalSefariaTarget(null);
        setFallbackReason(null);
        live.syncSourceContext(
          passageContextRef.current,
          getPdfCanvasRef.current,
          pending.normalizedRef,
          pending.canonicalKey
        );
      } else if (detail.status === 'error') {
        pendingNavRef.current = null;
        surfaceFallbackSefaria(
          pending,
          detail.error || 'Embedded Sefaria could not find this reference.'
        );
      }
    };
    window.addEventListener(SEFARIA_DRAWER_STATUS_EVENT, onDrawerStatus);
    return () => window.removeEventListener(SEFARIA_DRAWER_STATUS_EVENT, onDrawerStatus);
  }, [live.syncSourceContext, surfaceFallbackSefaria]);

  // Once the UI confirms passageContext changed to the requested Talmud daf, sync context & snapshot silently.
  useEffect(() => {
    const pending = pendingNavRef.current;
    if (!pending) return;
    if (isSameActiveSource(pending, passageContext.tractateId, passageContext.dafId)) {
      pendingNavRef.current = null;
      activeEmbeddedKeyRef.current = pending.canonicalKey;
      live.syncSourceContext(
        passageContext,
        getPdfCanvas,
        pending.normalizedRef,
        pending.canonicalKey
      );
    }
  }, [
    passageContext,
    passageContext.tractateId,
    passageContext.dafId,
    getPdfCanvas,
    live.syncSourceContext,
  ]);

  const companionBundle = useMemo(
    () => buildCompanionModeBundle(passageContext, activeLang),
    [passageContext, activeLang]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getRabbiCacheStatus().then((status) => {
      if (active) setCacheStatus(status);
    });
    return () => {
      active = false;
    };
  }, [open, showSettings]);

  useEffect(() => {
    if (showTranscript) {
      transcriptEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
    }
  }, [live.transcript.length, showTranscript]);

  useEffect(() => {
    if (!open || isFloating || typeof ResizeObserver === 'undefined') return;
    const el = panelRootRef.current;
    if (!el) return;
    let rafId: number | null = null;
    let pendingWidth: number | undefined;
    const commitMeasure = () => {
      rafId = null;
      const width = pendingWidth ?? el.getBoundingClientRect().width;
      pendingWidth = undefined;
      if (width > 0) {
        const nextNarrow = width < 410;
        setIsNarrowPane((prev) => (prev === nextNarrow ? prev : nextNarrow));
      }
    };
    const scheduleMeasure = (nextWidth?: number) => {
      pendingWidth = nextWidth;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(commitMeasure);
    };
    commitMeasure();
    const observer = new ResizeObserver((entries) => {
      const first = entries[0];
      if (first) {
        scheduleMeasure(first.contentRect?.width);
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [open, isFloating]);

  // Signal desktop compositor performance mode while ChavrutaPanel is open.
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-chavruta-active', 'true');
    return () => {
      root.removeAttribute('data-chavruta-active');
    };
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (!showDisclaimer && !stageFullscreen && !isWide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showDisclaimer) {
        setShowDisclaimer(false);
      } else if (stageFullscreen) {
        setStageFullscreen(false);
        setIsStageHovered(false);
      } else if (isWide) {
        onToggleWide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showDisclaimer, stageFullscreen, isWide, onToggleWide]);

  if (!open) return null;

  const handleDownloadRabbiCache = async () => {
    setCacheBusy(true);
    setCacheError(null);
    setCacheProgressText(`Downloading 0/${RABBI_MEDIA_URLS.length}…`);
    const result = await downloadRabbiAssetsOffline((progress) => {
      setCacheProgressText(`Downloading ${progress.completed}/${progress.total}…`);
    });
    const nextStatus = await getRabbiCacheStatus();
    setCacheStatus(nextStatus);
    setCacheBusy(false);
    setCacheProgressText(null);
    if (!result.ok && result.error) {
      setCacheError(result.error);
    }
  };

  const handleClearRabbiCache = async () => {
    setCacheBusy(true);
    setCacheError(null);
    await clearRabbiCache();
    const nextStatus = await getRabbiCacheStatus();
    setCacheStatus(nextStatus);
    setCacheBusy(false);
  };

  const isConnected =
    live.connectionStatus === 'connected' || live.connectionStatus === 'go_away';
  const isBusyConnecting = live.connectionStatus === 'connecting';

  const handleCopyCompanion = async () => {
    try {
      await navigator.clipboard.writeText(companionBundle);
      setCopiedBundle(true);
      window.setTimeout(() => setCopiedBundle(false), 2400);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = companionBundle;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedBundle(true);
      window.setTimeout(() => setCopiedBundle(false), 2400);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftText.trim();
    if (!text) return;
    setDraftText('');
    const ok = await live.sendTextMessage(text);
    if (ok) {
      setShowTranscript(true);
    } else {
      setDraftText(text);
    }
  };

  const handleStudyPassage = async () => {
    const ok = await live.studyPassage(passageContext);
    if (ok) {
      setShowTranscript(true);
    }
  };

  const handleSendSnapshot = async () => {
    const canvas = getPdfCanvas();
    const res = await live.sendPageSnapshot(canvas, passageContext.folioLabel);
    if (res.ok) {
      setSnapshotNotice(`Snapshot sent (${Math.round((res.bytes ?? 0) / 1024)} KB)`);
    } else {
      setSnapshotNotice(res.error || 'Could not capture page snapshot.');
    }
    window.setTimeout(() => setSnapshotNotice(null), 3200);
  };

  const handleConnectClick = async () => {
    if (isConnected) {
      await live.disconnect();
    } else {
      await live.connect();
    }
  };

  const hasPassageLine = Boolean(
    passageContext.selectedHotspotWord || passageContext.selectedLineTextHe
  );

  // Whether the peripheral rails & bars are currently glided away (expanded stage without hover)
  const chromeHidden = stageFullscreen && !isStageHovered;
  const glideTimingClass =
    'transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform';

  // Exact symmetric 8-row glossy dark oval rail buttons matching the midnight-navy & gold design
  const railSlotBase =
    'group relative flex h-full min-h-[34px] w-full flex-col items-center justify-center gap-0.5 rounded-full border px-1 text-[9.5px] font-semibold leading-none whitespace-nowrap transition-[colors,transform,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/75 disabled:opacity-35 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_12px_rgba(0,0,0,0.5)]';

  const railNeutral =
    'border-amber-200/30 bg-gradient-to-b from-[#172138] via-[#0e1526] to-[#080d18] text-amber-50/90 hover:border-amber-300/65 hover:from-[#1e2b47] hover:to-[#0c1322] hover:text-amber-50';
  const railActive =
    'border-[#f3cb77] bg-gradient-to-b from-[#3d2e14] via-[#241b0b] to-[#120e07] text-[#ffe19c] shadow-[0_0_16px_rgba(240,185,78,0.38),inset_0_1px_0_rgba(255,232,175,0.35)]';

  // Left Rail — 8 symmetrical glossy pill buttons (orange-X bottom sparkle intentionally excluded)
  const leftRailEl = (
    <nav
      aria-label="Chavruta session controls"
      data-testid="chavruta-left-rail"
      className={`grid h-full grid-rows-8 gap-1.5 ${
        isNarrowPane ? 'w-[50px]' : 'w-[58px]'
      } shrink-0 ${
        stageFullscreen
          ? `absolute left-2 top-2 bottom-2 z-20 ${glideTimingClass} ${
              chromeHidden
                ? '-translate-x-[135%] opacity-0 pointer-events-none'
                : 'translate-x-0 opacity-100 pointer-events-auto'
            }`
          : ''
      }`}
    >
      {/* Row 1 Left: Start / End (emerald glow when ready, crimson when live) */}
      <button
        type="button"
        onClick={() => void handleConnectClick()}
        disabled={isBusyConnecting}
        aria-label={isConnected ? 'End' : 'Start'}
        title={isConnected ? 'End live session' : 'Start live session'}
        className={`${railSlotBase} ${
          isConnected
            ? 'border-rose-400/80 bg-gradient-to-b from-rose-500/35 via-[#2a0f18] to-[#12060a] text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.45),inset_0_1px_0_rgba(255,200,210,0.3)]'
            : 'border-emerald-400/85 bg-gradient-to-b from-emerald-500/30 via-[#0d2a1f] to-[#06140f] text-emerald-100 shadow-[0_0_18px_rgba(52,211,153,0.5),inset_0_1px_0_rgba(167,243,208,0.35)]'
        }`}
      >
        {isConnected ? (
          <PhoneOff className="h-4 w-4 shrink-0" />
        ) : (
          <Phone className="h-4 w-4 shrink-0 fill-current" />
        )}
        <span className="sr-only">{isConnected ? 'End' : isBusyConnecting ? 'Connecting' : 'Start'}</span>
      </button>

      {/* Row 2 Left: Mic */}
      <button
        type="button"
        onClick={() => void live.toggleMic()}
        aria-label={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={live.isMicActive}
        title={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
        className={`${railSlotBase} ${live.isMicActive ? railActive : railNeutral}`}
      >
        {live.isMicActive ? (
          <Mic className="h-4 w-4 shrink-0 text-[#f3cb77]" />
        ) : (
          <MicOff className="h-4 w-4 shrink-0" />
        )}
        <span className="sr-only">{live.isMicActive ? 'Mute' : 'Mic'}</span>
      </button>

      {/* Row 3 Left: Stop */}
      <button
        type="button"
        onClick={live.interruptRabbi}
        disabled={!live.isRabbiSpeaking}
        aria-label="Interrupt Rabbi Avraham"
        title="Stop / Interrupt Rabbi Avraham"
        className={`${railSlotBase} ${railNeutral}`}
      >
        <Square className="h-3.5 w-3.5 shrink-0 fill-[#f3cb77] text-[#f3cb77]" />
        <span className="sr-only">Stop</span>
      </button>

      {/* Row 4 Left: Text (Transcript overlay) */}
      <button
        type="button"
        onClick={() => setShowTranscript((v) => !v)}
        aria-label="Toggle transcript"
        aria-pressed={showTranscript}
        title="Toggle session transcript"
        className={`${railSlotBase} ${showTranscript ? railActive : railNeutral}`}
      >
        <MessageSquareText className="h-4 w-4 shrink-0" />
        <span className="sr-only">Text</span>
      </button>

      {/* Row 5 Left: Study (golden glowing ring) */}
      <button
        type="button"
        onClick={() => void handleStudyPassage()}
        aria-label="Study This Passage"
        title="Study This Passage"
        className={`${railSlotBase} border-[#f0b948]/85 bg-gradient-to-b from-[#3d2b0d] via-[#201607] to-[#110c04] text-[#ffd77a] shadow-[0_0_16px_rgba(240,180,60,0.42),inset_0_1px_0_rgba(255,228,160,0.35)] hover:shadow-[0_0_22px_rgba(240,180,60,0.58)]`}
      >
        <BookOpenText className="h-4 w-4 shrink-0 text-[#ffda85]" />
        <span className="sr-only">Study</span>
      </button>

      {/* Row 6 Left: Snap */}
      <button
        type="button"
        onClick={() => void handleSendSnapshot()}
        aria-label="Send Page Snapshot"
        title="Send Page Snapshot"
        className={`${railSlotBase} ${railNeutral}`}
      >
        <Camera className="h-4 w-4 shrink-0 text-[#f3cb77]" />
        <span className="sr-only">Snap</span>
      </button>

      {/* Row 7 Left: Live Mode tab pill */}
      <button
        type="button"
        role="tab"
        aria-label="Live Mode"
        aria-selected={mode === 'live'}
        onClick={() => setMode('live')}
        className={`${railSlotBase} flex-row gap-1 ${
          mode === 'live'
            ? 'border-rose-400/80 bg-gradient-to-b from-[#3a121b] via-[#220a10] to-[#110508] text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.38),inset_0_1px_0_rgba(255,200,210,0.28)]'
            : railNeutral
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
            mode === 'live' ? 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]' : 'bg-rose-400/60'
          }`}
        />
        <span>Live</span>
      </button>

      {/* Row 8 Left: Companion Mode tab pill */}
      <button
        type="button"
        role="tab"
        aria-label="Companion Mode (Zero-API)"
        aria-selected={mode === 'companion'}
        onClick={() => setMode('companion')}
        className={`${railSlotBase} flex-row gap-0.5 ${
          mode === 'companion' ? railActive : railNeutral
        }`}
      >
        <Trophy className="h-3 w-3 shrink-0 text-[#f3cb77]" />
        <span className="text-[9px]">Comp</span>
      </button>
    </nav>
  );

  // Right Rail — 8 symmetrical glossy pill buttons matching the midnight-navy & gold design
  const rightRailEl = (
    <nav
      aria-label="Chavruta window and settings controls"
      data-testid="chavruta-right-rail"
      className={`grid h-full grid-rows-8 gap-1.5 ${
        isNarrowPane ? 'w-[50px]' : 'w-[58px]'
      } shrink-0 ${
        stageFullscreen
          ? `absolute right-2 top-2 bottom-2 z-20 ${glideTimingClass} ${
              chromeHidden
                ? 'translate-x-[135%] opacity-0 pointer-events-none'
                : 'translate-x-0 opacity-100 pointer-events-auto'
            }`
          : ''
      }`}
    >
      {/* Row 1 Right: Close */}
      <button
        type="button"
        onClick={() => {
          setIsFloating(false);
          onFloatingChange?.(false);
          onClose();
        }}
        aria-label="Close Chavruta panel"
        title="Close Chavruta"
        className={`${railSlotBase} ${railNeutral} hover:border-rose-400/60 hover:text-rose-100`}
      >
        <X className="h-4 w-4 shrink-0" />
        <span className="sr-only">Close</span>
      </button>

      {/* Row 2 Right: Expand / Exit stage */}
      <button
        type="button"
        data-testid="chavruta-expand-stage-btn"
        aria-label={stageFullscreen ? 'Exit expanded stage' : 'Expand stage'}
        aria-pressed={stageFullscreen}
        title={stageFullscreen ? 'Exit expanded stage' : 'Expand image'}
        onClick={handleToggleStageFullscreen}
        className={`${railSlotBase} ${stageFullscreen ? railActive : railNeutral}`}
      >
        {stageFullscreen ? (
          <Minimize2 className="h-4 w-4 shrink-0" />
        ) : (
          <Maximize2 className="h-4 w-4 shrink-0" />
        )}
        <span className="sr-only">{stageFullscreen ? 'Exit' : 'Expand'}</span>
      </button>

      {/* Row 3 Right: Floating window pop-out */}
      <button
        type="button"
        data-testid="chavruta-float-window-btn"
        aria-label="Pop out floating window"
        title="Switch Chavruta to floating window"
        onClick={() => setFloatingMode(true)}
        className={`${railSlotBase} ${railNeutral}`}
      >
        <PictureInPicture2 className="h-4 w-4 shrink-0 text-[#f3cb77]" />
        <span className="sr-only">Float</span>
      </button>

      {/* Row 4 Right: Wide / Split side-by-side layout */}
      <button
        type="button"
        data-testid="chavruta-toggle-wide-btn"
        onClick={onToggleWide}
        aria-label={isWide ? 'Switch to compact view' : 'Switch to wide view'}
        aria-pressed={isWide}
        title={isWide ? 'Compact split view' : 'Wide split view'}
        className={`${railSlotBase} ${isWide ? railActive : railNeutral}`}
      >
        {isWide ? (
          <Minimize2 className="h-4 w-4 shrink-0" />
        ) : (
          <Columns2 className="h-4 w-4 shrink-0" />
        )}
        <span className="sr-only">{isWide ? 'Split' : 'Wide'}</span>
      </button>

      {/* Row 5 Right: Settings */}
      <button
        type="button"
        onClick={() => setShowSettings((v) => !v)}
        aria-label="Chavruta settings"
        aria-pressed={showSettings}
        title="Voice & offline video settings"
        className={`${railSlotBase} ${showSettings ? railActive : railNeutral}`}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" />
        <span className="sr-only">Settings</span>
      </button>

      {/* Row 6 Right: Offline Cache count */}
      <button
        type="button"
        onClick={() => setShowSettings((v) => !v)}
        aria-label="Offline video cache controls"
        title="Open voice, model & offline rabbi video cache controls"
        className={`${railSlotBase} tabular-nums ${showSettings ? railActive : railNeutral}`}
      >
        <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#f3cb77]" />
        <span className="text-[9px]">
          {cacheStatus.cachedCount}/{cacheStatus.totalCount}
        </span>
      </button>

      {/* Row 7 Right: Disclaimer Info */}
      <button
        type="button"
        data-testid="chavruta-disclaimer-badge"
        aria-label={CHAVRUTA_DISCLAIMER_BADGE}
        aria-expanded={showDisclaimer}
        title={CHAVRUTA_DISCLAIMER_BADGE}
        onClick={() => setShowDisclaimer((v) => !v)}
        className={`${railSlotBase} ${showDisclaimer ? railActive : railNeutral}`}
      >
        <Info className="h-4 w-4 shrink-0 text-amber-100/90" />
        <span className="sr-only">{CHAVRUTA_DISCLAIMER_BADGE}</span>
      </button>

      {/* Row 8 Right: Active Hebrew line toggle (שורה) */}
      <button
        type="button"
        data-testid="chavruta-toggle-rtl-line"
        aria-label="Toggle active Hebrew line"
        aria-expanded={showPassageLine}
        title="Show or hide active Hebrew/Aramaic line"
        onClick={() => setShowPassageLine((v) => !v)}
        disabled={!hasPassageLine}
        className={`${railSlotBase} font-serif text-[10.5px] font-bold ${
          showPassageLine && hasPassageLine ? railActive : railNeutral
        }`}
      >
        <span dir="rtl">שורה</span>
      </button>
    </nav>
  );

  // Floating 4-button dock shown in Expanded Stage Mode (only Start, Stop, Mic, Text)
  const expandedFloatingDockEl = (
    <div
      data-testid="chavruta-expanded-floating-dock"
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-12 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-300/45 bg-[#070d1a]/90 px-2.5 py-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.72),0_0_16px_rgba(212,169,78,0.14)]"
    >
      <button
        type="button"
        onClick={() => void handleConnectClick()}
        disabled={isBusyConnecting}
        aria-label={isConnected ? 'End' : 'Start'}
        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 ${
          isConnected
            ? 'border-rose-400/65 bg-rose-500/25 text-rose-100 hover:bg-rose-500/35'
            : 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35'
        }`}
      >
        {isConnected ? (
          <>
            <PhoneOff className="h-3.5 w-3.5 shrink-0" />
            <span>End</span>
          </>
        ) : (
          <>
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span>{isBusyConnecting ? '…' : 'Start'}</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={live.interruptRabbi}
        disabled={!live.isRabbiSpeaking}
        aria-label="Interrupt Rabbi Avraham"
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/16 px-3 text-xs font-bold whitespace-nowrap text-amber-100 hover:bg-amber-500/26 disabled:opacity-35 transition-colors cursor-pointer"
      >
        <Square className="h-3 w-3 shrink-0 fill-current" />
        <span>Stop</span>
      </button>

      <button
        type="button"
        onClick={() => void live.toggleMic()}
        aria-label={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={live.isMicActive}
        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
          live.isMicActive
            ? 'border-[#f3cb77] bg-amber-400/25 text-amber-100'
            : 'border-amber-200/28 bg-white/8 text-amber-100/90 hover:bg-white/14'
        }`}
      >
        {live.isMicActive ? (
          <>
            <Mic className="h-3.5 w-3.5 shrink-0" />
            <span>Live</span>
          </>
        ) : (
          <>
            <MicOff className="h-3.5 w-3.5 shrink-0" />
            <span>Mic</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => setShowTranscript((v) => !v)}
        aria-label="Toggle transcript"
        aria-pressed={showTranscript}
        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
          showTranscript
            ? 'border-[#f3cb77] bg-amber-400/25 text-amber-100'
            : 'border-amber-200/28 bg-white/8 text-amber-100/90 hover:bg-white/14'
        }`}
      >
        <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
        <span>Text</span>
      </button>
    </div>
  );

  // Shared transcript drawer JSX (scroll-isolated; used inside overlay sheet so avatar never collapses)
  const transcriptDrawerEl = showTranscript ? (
    <section
      data-testid="chavruta-transcript-drawer"
      className="h-full min-h-0 overflow-y-auto overflow-x-clip rounded-2xl border border-amber-300/35 bg-[#070c18]/92 p-2.5 space-y-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-200/15">
        <span className="text-[11px] font-bold text-[#f3cb77]">Session Transcript</span>
        <div className="flex items-center gap-2">
          {live.transcript.length > 0 && (
            <button
              type="button"
              onClick={live.clearTranscript}
              className="text-[10px] font-semibold text-amber-100/60 hover:text-amber-100 cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            aria-label="Close transcript"
            onClick={() => setShowTranscript(false)}
            className="flex h-5 w-5 items-center justify-center rounded-full border border-amber-200/25 text-amber-100/75 hover:border-amber-300/60 hover:text-amber-50 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
      {live.transcript.length === 0 ? (
        <p className="py-2 text-center text-[11px] text-amber-100/55">
          Spoken and typed turns will appear here live.
        </p>
      ) : (
        live.transcript.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-lg px-2 py-1 text-xs leading-snug ${
              entry.role === 'rabbi'
                ? 'border border-amber-300/25 bg-amber-500/12 text-amber-50'
                : entry.role === 'user'
                  ? 'border border-sky-300/25 bg-sky-500/12 text-sky-50'
                  : 'border border-amber-200/12 bg-white/5 text-amber-100/75 text-[10.5px]'
            }`}
          >
            <div className="mb-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-65">
              {entry.role === 'rabbi'
                ? 'Rabbi Avraham'
                : entry.role === 'user'
                  ? 'You'
                  : 'Context'}
            </div>
            <p dir="auto" className="whitespace-pre-wrap break-words">
              {entry.text}
            </p>
          </div>
        ))
      )}
      <div ref={transcriptEndRef} />
    </section>
  ) : null;

  // Shared bottom text composer
  const composerEl = (
    <form onSubmit={(e) => void handleSendText(e)} className="flex min-w-0 items-center gap-1.5">
      <input
        type="text"
        dir="auto"
        value={draftText}
        onChange={(e) => setDraftText(e.target.value)}
        placeholder="Ask Rabbi Avraham in Hebrew, English, or Georgian…"
        aria-label="Message Rabbi Avraham"
        className="min-h-[34px] flex-1 min-w-0 rounded-full border border-amber-300/30 bg-[#060a14]/95 px-3 text-xs text-amber-50 placeholder:text-amber-100/45 focus:border-[#f3cb77]/75 focus:outline-none"
      />
      <button
        type="submit"
        disabled={!draftText.trim()}
        aria-label="Send message"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#f3cb77]/70 bg-gradient-to-b from-[#f5cf7b] to-[#c99532] text-stone-950 hover:from-[#ffdd91] hover:to-[#d9a644] disabled:opacity-35 transition-colors cursor-pointer"
      >
        <Send className="h-3.5 w-3.5" />
      </button>
    </form>
  );

  // Draggable Floating Window Portal Mode
  if (isFloating && typeof document !== 'undefined') {
    const pos =
      floatingPos ??
      clampFloatingPosition(
        window.innerWidth - floatWidth - 16,
        window.innerHeight - floatHeight - 84,
        floatWidth,
        floatHeight
      );

    const startCornerResize = (corner: 'se' | 'sw') => (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingFloat(false);
      dragOriginRef.current = null;
      setIsResizingFloat(true);
      resizeOriginRef.current = {
        corner,
        pointerX: e.clientX,
        pointerY: e.clientY,
        startWidth: floatWidth,
        startHeight: floatHeight,
        startX: pos.x,
        startY: pos.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const moveCornerResize = (e: React.PointerEvent<HTMLDivElement>) => {
      const origin = resizeOriginRef.current;
      if (!origin) return;
      e.stopPropagation();
      const dx = e.clientX - origin.pointerX;
      const dy = e.clientY - origin.pointerY;
      const rawWidth = origin.corner === 'se' ? origin.startWidth + dx : origin.startWidth - dx;
      const rawHeight = origin.startHeight + dy;
      const nextSize = clampFloatingSize(rawWidth, rawHeight);
      setFloatingSize(nextSize);
      const nextX =
        origin.corner === 'sw'
          ? origin.startX + (origin.startWidth - nextSize.width)
          : origin.startX;
      setFloatingPos(
        clampFloatingPosition(nextX, origin.startY, nextSize.width, nextSize.height)
      );
    };

    const endCornerResize = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!resizeOriginRef.current) return;
      e.stopPropagation();
      resizeOriginRef.current = null;
      setIsResizingFloat(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    return createPortal(
      <aside
        ref={floatingAsideRef}
        data-testid="chavruta-floating-window"
        data-resizing={isResizingFloat ? 'true' : 'false'}
        aria-label="Floating Chavruta Window"
        style={{
          left: `${pos.x}px`,
          top: `${pos.y}px`,
          width: `${floatWidth}px`,
          height: `${floatHeight}px`,
        }}
        className="fixed z-[355] flex flex-col overflow-hidden rounded-2xl border border-amber-300/45 bg-[#0D111B] text-amber-50 shadow-[0_22px_54px_rgba(0,0,0,0.72)] select-none"
      >
        {/* Drag Handle Header */}
        <header
          data-testid="chavruta-floating-drag-handle"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            e.preventDefault();
            setIsDraggingFloat(true);
            dragOriginRef.current = {
              pointerX: e.clientX,
              pointerY: e.clientY,
              startX: pos.x,
              startY: pos.y,
            };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerMove={(e) => {
            if (!isDraggingFloat || !dragOriginRef.current) return;
            const dx = e.clientX - dragOriginRef.current.pointerX;
            const dy = e.clientY - dragOriginRef.current.pointerY;
            setFloatingPos(
              clampFloatingPosition(
                dragOriginRef.current.startX + dx,
                dragOriginRef.current.startY + dy,
                floatWidth,
                floatHeight
              )
            );
          }}
          onPointerUp={(e) => {
            if (!isDraggingFloat) return;
            setIsDraggingFloat(false);
            dragOriginRef.current = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerCancel={() => {
            setIsDraggingFloat(false);
            dragOriginRef.current = null;
          }}
          className={`flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/20 bg-[#121726] px-2.5 py-1.5 ${
            isDraggingFloat ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-amber-300/60" />
            <span className="font-serif font-bold text-amber-200 whitespace-nowrap">Chavruta</span>
            <span className="text-amber-100/35">·</span>
            <span className="truncate text-[11px] text-amber-100/75">{passageContext.folioLabel}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setFloatingSize(null);
                setIsFloatingCompact((v) => !v);
              }}
              aria-label={isFloatChromeCompact ? 'Expand floating window' : 'Shrink floating window'}
              title={isFloatChromeCompact ? 'Standard size' : 'Compact PiP size'}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-amber-200/20 text-amber-100/80 hover:bg-white/10 cursor-pointer"
            >
              {isFloatChromeCompact ? (
                <Maximize2 className="h-3 w-3" />
              ) : (
                <Minimize2 className="h-3 w-3" />
              )}
            </button>
            <button
              type="button"
              data-testid="chavruta-dock-back-btn"
              onClick={() => setFloatingMode(false)}
              aria-label="Dock Chavruta back"
              title="Return to side-by-side panel"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-amber-300/35 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25 cursor-pointer"
            >
              <Pin className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFloatingMode(false);
                onClose();
              }}
              aria-label="Close Chavruta panel"
              title="Close"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-amber-200/20 text-amber-100/80 hover:bg-rose-500/25 hover:text-rose-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </header>

        {/* Stage */}
        <div
          style={{ contain: 'layout style paint', isolation: 'isolate' }}
          className="relative flex min-h-0 flex-1 flex-col p-1.5"
        >
          {avatarMode === '3d' ? (
            <Avatar3DErrorBoundary
              onError={handle3DUnavailable}
              fallback={
                <RabbiAvatarStage
                  state={live.rabbiState}
                  audioLevel={0}
                  subscribeAudioLevel={live.subscribeAudioLevel}
                  subscribeBargeIn={live.subscribeBargeIn}
                  frameRef={avatarSync.frameRef}
                  avatarDriver={avatarSync}
                  isLive={isConnected}
                  compact={true}
                  panelOpen={open}
                  fillHeight={true}
                  expanded={false}
                  hideExpandButton={true}
                />
              }
            >
              <Suspense
                fallback={
                  <RabbiAvatarStage
                    state={live.rabbiState}
                    audioLevel={0}
                    subscribeAudioLevel={live.subscribeAudioLevel}
                    subscribeBargeIn={live.subscribeBargeIn}
                    frameRef={avatarSync.frameRef}
                    avatarDriver={avatarSync}
                    isLive={isConnected}
                    compact={true}
                    panelOpen={open}
                    fillHeight={true}
                    expanded={false}
                    hideExpandButton={true}
                  />
                }
              >
                <LazyRabbiAvatar3D
                  state={live.rabbiState}
                  isLive={isConnected}
                  compact={true}
                  fillHeight={true}
                  expanded={false}
                  frameRef={avatarSync.frameRef}
                  avatarDriver={avatarSync}
                  onUnavailable={handle3DUnavailable}
                />
              </Suspense>
            </Avatar3DErrorBoundary>
          ) : (
            <RabbiAvatarStage
              state={live.rabbiState}
              audioLevel={0}
              subscribeAudioLevel={live.subscribeAudioLevel}
              subscribeBargeIn={live.subscribeBargeIn}
              frameRef={avatarSync.frameRef}
              avatarDriver={avatarSync}
              isLive={isConnected}
              compact={true}
              panelOpen={open}
              fillHeight={true}
              expanded={false}
              hideExpandButton={true}
            />
          )}
        </div>

        {/* Optional compact transcript */}
        {showTranscript && !isFloatChromeCompact && (
          <div className="h-28 shrink-0 px-1.5 pb-1">{transcriptDrawerEl}</div>
        )}

        {/* Compact 4-button dock */}
        <footer className="relative shrink-0 space-y-1.5 border-t border-amber-300/18 bg-[#121726] px-2 py-1.5">
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => void handleConnectClick()}
              disabled={isBusyConnecting}
              aria-label={isConnected ? 'End' : 'Start'}
              className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10.5px] font-bold cursor-pointer disabled:opacity-50 ${
                isConnected
                  ? 'border-rose-400/50 bg-rose-500/22 text-rose-100'
                  : 'border-emerald-400/50 bg-emerald-500/22 text-emerald-100'
              }`}
            >
              {isConnected ? <PhoneOff className="h-3 w-3" /> : <Phone className="h-3 w-3" />}
              {!isFloatChromeCompact && <span>{isConnected ? 'End' : 'Start'}</span>}
            </button>
            <button
              type="button"
              onClick={live.interruptRabbi}
              disabled={!live.isRabbiSpeaking}
              aria-label="Interrupt Rabbi Avraham"
              className="flex h-8 items-center justify-center gap-1 rounded-lg border border-orange-300/35 bg-orange-500/15 text-[10.5px] font-bold text-orange-100 disabled:opacity-35 cursor-pointer"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              {!isFloatChromeCompact && <span>Stop</span>}
            </button>
            <button
              type="button"
              onClick={() => void live.toggleMic()}
              aria-label={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
              aria-pressed={live.isMicActive}
              className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                live.isMicActive
                  ? 'border-amber-300/70 bg-amber-400/25 text-amber-100'
                  : 'border-amber-200/20 bg-white/5 text-amber-100/85'
              }`}
            >
              {live.isMicActive ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
              {!isFloatChromeCompact && <span>{live.isMicActive ? 'Live' : 'Mic'}</span>}
            </button>
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              aria-label="Toggle transcript"
              aria-pressed={showTranscript}
              className={`flex h-8 items-center justify-center gap-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                showTranscript
                  ? 'border-amber-300/70 bg-amber-400/25 text-amber-100'
                  : 'border-amber-200/20 bg-white/5 text-amber-100/85'
              }`}
            >
              <MessageSquareText className="h-3 w-3" />
              {!isFloatChromeCompact && <span>Text</span>}
            </button>
          </div>
          {!isFloatChromeCompact && composerEl}
        </footer>

        {/* Bottom-left resize handle */}
        <div
          data-testid="chavruta-floating-resize-sw"
          role="separator"
          aria-label="Resize floating Chavruta window from bottom-left"
          title="Drag to resize"
          style={{ touchAction: 'none' }}
          onPointerDown={startCornerResize('sw')}
          onPointerMove={moveCornerResize}
          onPointerUp={endCornerResize}
          onPointerCancel={endCornerResize}
          className="absolute bottom-0 left-0 z-20 flex h-7 w-7 cursor-nesw-resize items-end justify-start p-1 text-amber-300/55 hover:text-amber-200"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden="true">
            <path d="M10 10L2 2M6 10L2 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* Bottom-right resize handle */}
        <div
          data-testid="chavruta-floating-resize-se"
          role="separator"
          aria-label="Resize floating Chavruta window from bottom-right"
          title="Drag to resize"
          style={{ touchAction: 'none' }}
          onPointerDown={startCornerResize('se')}
          onPointerMove={moveCornerResize}
          onPointerUp={endCornerResize}
          onPointerCancel={endCornerResize}
          className="absolute bottom-0 right-0 z-20 flex h-7 w-7 cursor-nwse-resize items-end justify-end p-1 text-amber-300/55 hover:text-amber-200"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden="true">
            <path d="M2 10L10 2M6 10L10 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </aside>,
      document.body
    );
  }

  return (
    <aside
      ref={panelRootRef}
      data-testid="chavruta-ai-panel"
      aria-label="Chavruta AI Rabbi"
      data-stage-expanded={stageFullscreen ? 'true' : 'false'}
      data-pane-narrow={isNarrowPane ? 'true' : 'false'}
      onMouseEnter={handleStageMouseEnter}
      onMouseMove={handleStageMouseEnter}
      onMouseLeave={handleStageMouseLeave}
      className={`relative flex h-full max-h-[calc(100dvh-76px)] min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden overflow-x-clip rounded-[26px] border border-amber-300/45 bg-gradient-to-b from-[#0b1325] via-[#070c18] to-[#050912] text-amber-50 pb-[env(safe-area-inset-bottom)] ${
        isWide
          ? 'shadow-[0_0_28px_rgba(212,169,78,0.16),inset_0_1px_0_rgba(255,232,170,0.22)]'
          : 'shadow-[0_14px_34px_rgba(0,0,0,0.62),0_0_22px_rgba(212,169,78,0.14),inset_0_1px_0_rgba(255,232,170,0.2)]'
      }`}
    >
      {/* Subtle bottom midnight-gold wave silhouette */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 36"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-8 w-full z-0 opacity-75"
      >
        <path
          d="M0 18 C 90 36, 175 2, 260 20 C 325 34, 368 10, 400 16 L 400 36 L 0 36 Z"
          fill="#0a1630"
          fillOpacity="0.65"
        />
        <path
          d="M0 18 C 90 36, 175 2, 260 20 C 325 34, 368 10, 400 16"
          fill="none"
          stroke="url(#chavrutaGoldWave)"
          strokeWidth="1.2"
        />
        <defs>
          <linearGradient id="chavrutaGoldWave" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#d4a94e" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#f5cf7b" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#d4a94e" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      {/* Golden-rimmed top identity bar matching the mockup */}
      <header
        className={`relative z-20 shrink-0 min-w-0 max-w-full overflow-x-clip px-2.5 pt-2 pb-1 ${
          stageFullscreen
            ? `absolute inset-x-0 top-0 ${glideTimingClass} ${
                chromeHidden
                  ? '-translate-y-[120%] opacity-0 pointer-events-none'
                  : 'translate-y-0 opacity-100 pointer-events-auto'
              }`
            : ''
        }`}
      >
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-full border border-amber-300/45 bg-gradient-to-b from-[#131d33]/95 via-[#0b1222]/95 to-[#080d18]/95 px-3.5 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,232,175,0.22)]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="font-serif text-[14px] font-bold tracking-wide text-[#f3cb77] whitespace-nowrap">
              Chavruta
            </span>
            <span className="text-amber-200/35" aria-hidden="true">
              |
            </span>
            <span
              data-testid="chavruta-active-lang"
              className="text-[11.5px] font-semibold tracking-wider text-amber-100/90 whitespace-nowrap"
              title={`Active study language: ${activeLang.toUpperCase()}`}
            >
              {activeLang.toUpperCase()}
            </span>
            <span className="text-amber-200/35" aria-hidden="true">
              |
            </span>
            <span
              data-testid="chavruta-daf-badge"
              className="min-w-0 truncate text-[12px] font-medium text-amber-50/90"
              title={`${passageContext.folioLabel}${passageContext.dafMarkHe ? ` • ${passageContext.dafMarkHe}` : ''}`}
            >
              {passageContext.folioLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {live.syncedRefLabel && (
              <span
                data-testid="chavruta-synced-indicator"
                className="inline-flex min-w-0 max-w-[140px] shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-300 truncate"
                title={`Synced to ${live.syncedRefLabel}`}
              >
                <Check className="h-3 w-3 shrink-0" />
                <span className="truncate">Synced to {live.syncedRefLabel}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleStudyPassage()}
              aria-label="Open passage study"
              title="Study this passage"
              className="flex h-7 w-8 shrink-0 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/12 text-[#f3cb77] shadow-[0_0_12px_rgba(240,185,78,0.28)] hover:bg-amber-400/22 transition-colors cursor-pointer"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showDisclaimer && (
          <div
            role="note"
            className="mt-1.5 flex min-w-0 max-w-full items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-[#121a2d]/95 px-2.5 py-1 text-[10px] font-semibold text-amber-100"
          >
            <span className="min-w-0 break-words">{CHAVRUTA_DISCLAIMER_BADGE}</span>
            <button
              type="button"
              aria-label="Dismiss disclaimer"
              onClick={() => setShowDisclaimer(false)}
              className="shrink-0 text-amber-200/75 hover:text-amber-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </header>

      {/* Non-scrolling Settings & Offline Video Cache Drawer */}
      {showSettings && !stageFullscreen && (
        <section
          data-testid="chavruta-settings-drawer"
          className="shrink-0 min-w-0 max-w-full overflow-x-clip border-b border-amber-300/20 bg-[#151A28]/95 px-2.5 py-2 space-y-1.5"
        >
          <div className="flex flex-wrap items-end gap-1.5 min-w-0">
            <label className="min-w-[120px] flex-1 space-y-0.5 text-[10.5px] font-semibold text-amber-100/80">
              <span>Voice</span>
              <select
                value={live.voiceName}
                onChange={(e) => live.setVoiceName(e.target.value as ChavrutaVoiceName)}
                aria-label="Rabbi voice"
                className="h-8 w-full min-w-0 rounded-lg border border-amber-200/20 bg-[#0A0D15] px-2 text-[11px] text-amber-50 focus:border-amber-300/60 focus:outline-none"
              >
                {CHAVRUTA_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-[120px] flex-1 space-y-0.5 text-[10.5px] font-semibold text-amber-100/80">
              <span>Live Model</span>
              <select
                value={live.modelName}
                onChange={(e) => live.setModelName(e.target.value)}
                aria-label="Gemini Live model"
                className="h-8 w-full min-w-0 rounded-lg border border-amber-200/20 bg-[#0A0D15] px-2 text-[11px] text-amber-50 focus:border-amber-300/60 focus:outline-none"
              >
                {CHAVRUTA_LIVE_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex h-8 max-w-full items-center gap-1.5 rounded-lg border border-amber-200/15 bg-[#0A0D15]/70 px-2 text-[10.5px] font-semibold text-amber-100/85 cursor-pointer shrink-0">
              <input
                type="checkbox"
                data-testid="chavruta-auto-open-sefaria-toggle"
                checked={autoOpenSefaria}
                onChange={(e) => toggleAutoOpenSefaria(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-400 cursor-pointer"
              />
              <span className="truncate">Auto-open Sefaria fallback</span>
            </label>

            <div
              data-testid="chavruta-avatar-mode-toggle"
              role="group"
              aria-label="Avatar renderer mode"
              className="flex h-8 items-center gap-0.5 rounded-lg border border-amber-200/20 bg-[#0A0D15] p-0.5 shrink-0"
            >
              <span className="px-1.5 text-[10px] font-semibold text-amber-100/70">Avatar</span>
              {(['2d', '3d'] as const).map((option) => {
                const selected = avatarMode === option;
                return (
                  <button
                    key={option}
                    type="button"
                    data-testid={`chavruta-avatar-mode-${option}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectAvatarMode(option)}
                    className={`h-6 rounded-md px-2 text-[10px] font-bold uppercase tracking-wide transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-400/25 text-amber-100 border border-amber-300/45'
                        : 'text-amber-100/60 hover:text-amber-100 border border-transparent'
                    }`}
                  >
                    {option.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          {avatarFallbackNotice && (
            <div
              data-testid="chavruta-avatar-fallback-notice"
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-100/85"
            >
              <span>{avatarFallbackNotice}</span>
              <button
                type="button"
                aria-label="Dismiss avatar notice"
                onClick={() => setAvatarFallbackNotice(null)}
                className="text-amber-200/80 hover:text-amber-100 cursor-pointer shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Isolated Rabbi Media Offline Cache Controls */}
          <div
            data-testid="rabbi-cache-controls"
            className="flex flex-wrap items-center gap-1.5 min-w-0 border-t border-amber-200/12 pt-1.5"
          >
            <span className="flex items-center gap-1 text-[10.5px] font-bold text-amber-200 shrink-0">
              <HardDrive className="h-3 w-3 text-amber-400" />
              <span>Offline Rabbi Videos</span>
            </span>
            <span
              data-testid="rabbi-cache-status"
              className="rounded border border-amber-300/25 bg-[#0A0D15] px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-100 tabular-nums shrink-0"
            >
              {cacheStatus.cachedCount}/{cacheStatus.totalCount}
            </span>
            <button
              type="button"
              data-testid="rabbi-cache-save-btn"
              disabled={cacheBusy || !cacheStatus.supported}
              onClick={() => void handleDownloadRabbiCache()}
              className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2 text-[10.5px] font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3 w-3 shrink-0" />
              <span>
                {cacheBusy && cacheProgressText ? cacheProgressText : 'Save rabbi videos offline'}
              </span>
            </button>
            <button
              type="button"
              data-testid="rabbi-cache-clear-btn"
              disabled={cacheBusy || cacheStatus.cachedCount === 0}
              onClick={() => void handleClearRabbiCache()}
              className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/12 px-2 text-[10.5px] font-bold text-rose-200 hover:bg-rose-500/22 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3 w-3 shrink-0" />
              <span>Clear rabbi video cache</span>
            </button>
            <p className="w-full text-[9.5px] leading-tight text-amber-100/55 break-words">
              Stored separately in <code className="font-mono text-amber-200/80">daf-rabbi-media-v1</code>. Clearing removes only rabbi videos — your offline PDFs and Perush Chavruta data stay untouched.
            </p>
            {cacheError && (
              <p
                data-testid="rabbi-cache-error"
                className="w-full rounded border border-rose-400/35 bg-rose-950/40 px-2 py-1 text-[10px] text-rose-200 break-words"
              >
                {cacheError}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Optional collapsible RTL line & fallback Sefaria action */}
      {!stageFullscreen && ((hasPassageLine && showPassageLine) || externalSefariaTarget) && (
        <div className="shrink-0 min-w-0 max-w-full overflow-x-clip flex flex-wrap items-center gap-1.5 border-b border-amber-300/12 bg-[#141928]/70 px-2.5 py-1">
          {hasPassageLine && showPassageLine && (
            <p
              dir="auto"
              data-testid="chavruta-rtl-passage-line"
              className="min-w-0 flex-1 truncate font-serif text-[11px] text-amber-50/85"
            >
              {passageContext.selectedHotspotWord
                ? `${passageContext.selectedHotspotWord} — `
                : ''}
              {passageContext.selectedLineTextHe}
            </p>
          )}
          {externalSefariaTarget && (
            <section
              data-testid="chavruta-sefaria-bar"
              className="flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-lg border border-sky-400/35 bg-sky-950/45 px-2 py-1 text-[11px] text-sky-100"
            >
              <div className="min-w-0 flex-1 break-words">
                <span className="font-semibold text-sky-100">
                  {externalSefariaTarget.normalizedRef}
                </span>
                <span className="ml-1.5 text-[10px] text-sky-200/70">
                  {fallbackReason || 'Embedded Sefaria fallback — Live stays active'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  data-testid="chavruta-open-sefaria-link"
                  href={externalSefariaTarget.sefariaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-300/50 bg-sky-400/20 px-2 text-[10.5px] font-bold text-sky-50 hover:bg-sky-400/30 transition-colors"
                >
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  <span>Open in Sefaria</span>
                </a>
                <button
                  type="button"
                  aria-label="Dismiss Sefaria source"
                  onClick={() => setExternalSefariaTarget(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-sky-200/20 text-sky-200/75 hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Symmetrical Left Rail (8) · Golden-Framed Center Stage · Right Rail (8) */}
      <div
        data-testid="chavruta-controls-toolbar"
        className={`relative z-10 flex min-h-0 min-w-0 max-w-full flex-1 items-stretch overflow-hidden ${
          stageFullscreen ? 'p-0' : 'gap-2 px-2.5 pt-1.5 pb-2.5'
        }`}
      >
        {leftRailEl}

        {mode === 'live' ? (
          <div
            style={{ contain: 'layout style paint', isolation: 'isolate' }}
            className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
              stageFullscreen
                ? ''
                : 'rounded-[22px] border border-amber-300/60 bg-[#060a14] shadow-[0_0_24px_rgba(212,169,78,0.18),inset_0_0_0_1px_rgba(255,228,160,0.18)]'
            }`}
          >
            {/* Top-center subtle gold frame indicator matching mockup (— • —) */}
            {!stageFullscreen && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1.5 z-20 flex items-center justify-center gap-1.5"
              >
                <span className="h-[2.5px] w-7 rounded-full bg-gradient-to-r from-transparent via-[#f3cb77] to-[#f3cb77]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#ffe19c] shadow-[0_0_8px_rgba(255,225,156,0.9)]" />
                <span className="h-[2.5px] w-7 rounded-full bg-gradient-to-l from-transparent via-[#f3cb77] to-[#f3cb77]" />
              </div>
            )}

            {/* Always-visible Exit Expand button so mobile & desktop users can always leave fullscreen */}
            {stageFullscreen && (
              <button
                type="button"
                data-testid="chavruta-exit-expand-btn"
                aria-label="Exit fullscreen Chavruta"
                title="Exit expanded mode"
                onClick={(e) => {
                  e.stopPropagation();
                  setStageFullscreen(false);
                  setIsStageHovered(false);
                }}
                className="pointer-events-auto absolute right-2.5 top-2.5 z-40 inline-flex h-8 items-center gap-1 rounded-full border border-amber-300/65 bg-[#070d1a]/90 px-2.5 text-[11px] font-bold text-[#ffe19c] shadow-[0_6px_20px_rgba(0,0,0,0.7),0_0_12px_rgba(212,169,78,0.25)] hover:bg-[#141f38] transition-colors cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                <span>Exit</span>
              </button>
            )}

            {/* Avatar keeps full flex-1 min-h-[340px] priority — never crushed when Text is opened */}
            <div className="flex min-h-[340px] min-w-0 flex-1 flex-col">
              {avatarMode === '3d' ? (
                <Avatar3DErrorBoundary
                  onError={handle3DUnavailable}
                  fallback={
                    <RabbiAvatarStage
                      state={live.rabbiState}
                      audioLevel={0}
                      subscribeAudioLevel={live.subscribeAudioLevel}
                      subscribeBargeIn={live.subscribeBargeIn}
                      frameRef={avatarSync.frameRef}
                      avatarDriver={avatarSync}
                      isLive={isConnected}
                      compact={!isWide}
                      panelOpen={open}
                      fillHeight={true}
                      expanded={stageFullscreen}
                      hideExpandButton={true}
                      onStageClick={
                        stageFullscreen ? () => setIsStageHovered((v) => !v) : undefined
                      }
                      expandOverlay={stageFullscreen ? expandedFloatingDockEl : undefined}
                    />
                  }
                >
                  <Suspense
                    fallback={
                      <RabbiAvatarStage
                        state={live.rabbiState}
                        audioLevel={0}
                        subscribeAudioLevel={live.subscribeAudioLevel}
                        subscribeBargeIn={live.subscribeBargeIn}
                        frameRef={avatarSync.frameRef}
                        avatarDriver={avatarSync}
                        isLive={isConnected}
                        compact={!isWide}
                        panelOpen={open}
                        fillHeight={true}
                        expanded={stageFullscreen}
                        hideExpandButton={true}
                        onStageClick={
                          stageFullscreen ? () => setIsStageHovered((v) => !v) : undefined
                        }
                        expandOverlay={stageFullscreen ? expandedFloatingDockEl : undefined}
                      />
                    }
                  >
                    <LazyRabbiAvatar3D
                      state={live.rabbiState}
                      isLive={isConnected}
                      compact={!isWide}
                      fillHeight={true}
                      expanded={stageFullscreen}
                      frameRef={avatarSync.frameRef}
                      avatarDriver={avatarSync}
                      onUnavailable={handle3DUnavailable}
                      onStageClick={
                        stageFullscreen ? () => setIsStageHovered((v) => !v) : undefined
                      }
                      expandOverlay={stageFullscreen ? expandedFloatingDockEl : undefined}
                    />
                  </Suspense>
                </Avatar3DErrorBoundary>
              ) : (
                <RabbiAvatarStage
                  state={live.rabbiState}
                  audioLevel={0}
                  subscribeAudioLevel={live.subscribeAudioLevel}
                  subscribeBargeIn={live.subscribeBargeIn}
                  frameRef={avatarSync.frameRef}
                  avatarDriver={avatarSync}
                  isLive={isConnected}
                  compact={!isWide}
                  panelOpen={open}
                  fillHeight={true}
                  expanded={stageFullscreen}
                  hideExpandButton={true}
                  onStageClick={
                    stageFullscreen ? () => setIsStageHovered((v) => !v) : undefined
                  }
                  expandOverlay={stageFullscreen ? expandedFloatingDockEl : undefined}
                />
              )}
              {avatarFallbackNotice && !showSettings && (
                <div
                  data-testid="chavruta-avatar-fallback-notice"
                  role="status"
                  className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-[#151A28]/95 px-2 py-1 text-[10px] text-amber-100/85"
                >
                  <span className="truncate">{avatarFallbackNotice}</span>
                  <button
                    type="button"
                    aria-label="Dismiss avatar notice"
                    onClick={() => setAvatarFallbackNotice(null)}
                    className="text-amber-200/80 hover:text-amber-100 cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {/* Compact Status / Reconnect / Snapshot Notice Strip */}
              {!stageFullscreen &&
                (live.errorMessage ||
                  live.connectionStatus === 'go_away' ||
                  live.connectionStatus === 'idle_timeout' ||
                  live.statusMessage ||
                  snapshotNotice) && (
                  <div
                    className={`mt-1 shrink-0 min-w-0 max-w-full flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2 py-0.5 text-[10.5px] ${
                      live.errorMessage
                        ? 'border-rose-400/40 bg-rose-950/50 text-rose-200'
                        : live.connectionStatus === 'go_away' ||
                            live.connectionStatus === 'idle_timeout'
                          ? 'border-amber-400/45 bg-amber-950/50 text-amber-100'
                          : 'border-amber-200/18 bg-[#141928]/70 text-amber-100/80'
                    }`}
                  >
                    <span dir="auto" className="min-w-0 leading-tight truncate">
                      {snapshotNotice || live.errorMessage || live.statusMessage}
                      {!snapshotNotice && live.connectionStatus === 'connected' && (
                        <span className="ml-1.5 text-[9.5px] text-amber-200/60 tabular-nums">
                          Idle {live.idleSecondsLeft}s
                        </span>
                      )}
                      {!snapshotNotice &&
                        live.connectionStatus === 'go_away' &&
                        live.goAwaySecondsLeft !== null && (
                          <span className="ml-1.5 text-[9.5px] font-bold text-amber-300 tabular-nums">
                            ({live.goAwaySecondsLeft}s)
                          </span>
                        )}
                    </span>
                    {(live.connectionStatus === 'go_away' ||
                      live.connectionStatus === 'idle_timeout' ||
                      live.connectionStatus === 'error') && (
                      <button
                        type="button"
                        onClick={() => void live.connect()}
                        className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-amber-300/50 bg-amber-400/20 px-2 text-[10px] font-bold text-amber-100 hover:bg-amber-400/30 cursor-pointer"
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        <span>Reconnect</span>
                      </button>
                    )}
                  </div>
                )}
            </div>

            {showTranscript && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute inset-x-2 z-30 flex flex-col gap-1.5 min-w-0 max-w-full ${
                  stageFullscreen
                    ? 'bottom-24 max-h-[55%]'
                    : 'bottom-10 max-h-[60%]'
                }`}
              >
                <div className="min-h-0 flex-1 overflow-hidden">
                  {transcriptDrawerEl}
                </div>
                <div className="shrink-0 rounded-full border border-amber-300/35 bg-[#070c18]/92 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md">
                  {composerEl}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Companion Mode (Zero-API) centered cleanly between the symmetrical rails */
          <section
            data-testid="chavruta-companion-mode"
            className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-2 overflow-hidden overflow-x-clip rounded-[20px] border border-amber-300/40 bg-[#070c18]/90 p-2.5"
          >
            <div className="shrink-0 min-w-0 rounded-xl border border-amber-300/20 bg-[#141928]/85 p-2.5 space-y-1 text-[11px] text-amber-100/85 leading-snug">
              <div className="font-bold text-amber-200">
                Use with Gemini Live Screen Share — Zero API Key
              </div>
              <ol className="list-decimal list-inside space-y-0.5 text-[10.5px] text-amber-100/75">
                <li>Tap Copy Bundle below to grab the active folio, marginalia, and Rabbi Avraham prompt.</li>
                <li>Open Gemini mobile or desktop app and start Live Screen Share on this page.</li>
                <li>Paste the bundle once and begin learning together by voice.</li>
              </ol>
            </div>

            <button
              type="button"
              data-testid="chavruta-copy-bundle-btn"
              onClick={() => void handleCopyCompanion()}
              className="shrink-0 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300/60 bg-gradient-to-b from-amber-400 to-amber-500 px-3 text-xs font-black text-stone-950 shadow-md hover:from-amber-300 hover:to-amber-400 transition-colors cursor-pointer"
            >
              {copiedBundle ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Copied Companion Bundle</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy Bundle for Gemini Live</span>
                </>
              )}
            </button>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-amber-200/18 bg-[#090C14] p-2.5">
              <div className="mb-1 shrink-0 text-[10px] font-bold uppercase tracking-wider text-amber-200/60">
                Bundle Preview
              </div>
              <pre
                dir="auto"
                className="min-h-0 flex-1 overflow-y-auto overflow-x-clip whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-amber-50/85"
              >
                {companionBundle}
              </pre>
            </div>
          </section>
        )}

        {rightRailEl}
      </div>
    </aside>
  );
};
