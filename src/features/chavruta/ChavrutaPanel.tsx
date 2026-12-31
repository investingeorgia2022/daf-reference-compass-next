import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileText,
  GripHorizontal,
  HardDrive,
  Image as ImageIcon,
  Info,
  Library,
  Link2,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Pause,
  Phone,
  PhoneOff,
  PictureInPicture2,
  Pin,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { SefariaInAppLink } from '../../components/SefariaInAppLink';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import {
  CHAVRUTA_DISCLAIMER_BADGE,
  CHAVRUTA_SUPPORTED_LANGS,
  buildCompanionModeBundle,
  formatPassageContextText,
  getChavrutaLangMeta,
  normalizeChavrutaLang,
  readActiveAppLanguage,
  type ChavrutaLang,
} from './chavrutaPrompt';
import { GeminiSettingsSection } from '../../talmud/components/GeminiSettingsSection';
import {
  hasActiveOpenAiByokKey,
  openAiHeaders,
} from '../../talmud/utils/openaiSettings';
import {
  CHAVRUTA_LIVE_MODEL_OPTIONS,
  CHAVRUTA_STUDY_LEVELS,
  CHAVRUTA_VOICE_OPTIONS,
  getChavrutaLevelVerificationNote,
  getChavrutaStudyLevelMeta,
  type ChavrutaMode,
  type ChavrutaPassageContext,
  type ChavrutaVoiceName,
} from './chavrutaTypes';
import { RabbiAvatarStage } from './RabbiAvatarStage';
import { SmartKacunaEmbeddedStage } from './SmartKacunaEmbeddedStage';
import {
  readStoredAvatarMode,
  writeStoredAvatarMode,
  type AvatarMode,
} from './avatarTypes';
import { useAvatarSync } from './useAvatarSync';
import {
  KACUNA_ANALYSIS_RESULT_EVENT,
  KACUNA_ASK_EVENT,
  KACUNA_EMBEDDED_MIC_STATE_EVENT,
  KACUNA_EMBEDDED_MIC_TOGGLE_EVENT,
  type KacunaAnalysisBroadcastPayload,
  type KacunaAskEventDetail,
} from '../../talmud/utils/kacunaBridge';
import {
  clearRabbiCache,
  downloadRabbiAssetsOffline,
  getRabbiCacheStatus,
  RABBI_MEDIA_URLS,
  type RabbiCacheStatus,
} from './rabbiCache';
import {
  CHAVRUTA_READING_SYNC_EVENT,
  type ChavrutaReadingSyncDetail,
} from './readingSyncHighlighter';
import {
  isSameActiveSource,
  validateAndParseSourceRef,
  type ValidatedSourceTarget,
} from './sourceNavigation';
import {
  buildTalmudSefariaRef,
  DAF_SEFARIA_FULL_EVENT,
  dispatchOpenFullSefariaRef,
} from '../../talmud/components/DafSefariaSlideUpDrawer';
import { useGeminiLiveChavruta } from './useGeminiLiveChavruta';
import { getChavrutaWorkStageLabel } from './chavrutaProtocol';
import { useChavrutaRoom } from './useChavrutaRoom';
import {
  ChavrutaGroupRoomWorkspace,
  type MobileRoomPanelMode,
} from './ChavrutaGroupRoomModal';
import { ChavrutaContextDrawer } from './ChavrutaContextDrawer';
import { ChavrutaActionRail } from './ChavrutaActionRail';
import { ChavrutaVisualStudio } from './ChavrutaVisualStudio';
import { getVisualKindLabel } from './visualTypes';
import {
  CHAVRUTA_ROOM_QUERY_PARAM,
  buildRoomInviteUrl,
  copyTextToClipboard,
  extractInviteCodeFromInput,
  type RoomVisibility,
  type SyncedDafState,
} from './roomTypes';
import { captureVideoFrameJpeg } from './audioPcm';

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
  compactMobileSplit?: boolean;
  onToggleWide: () => void;
  onClose: () => void;
  onFloatingChange?: (floating: boolean) => void;
  passageContext: ChavrutaPassageContext;
  getPdfCanvas: () => HTMLCanvasElement | null;
  uiLang?: string;
  onLanguageChange?: (nextLang: string) => void;
  onNavigateSource?: (target: ValidatedSourceTarget) => ChavrutaNavigateResult;
  onSyncRemoteDaf?: (syncedDaf: SyncedDafState) => void;
  onMobileRoomCollapsedChange?: (collapsed: boolean) => void;
}

export const ChavrutaPanel: React.FC<ChavrutaPanelProps> = ({
  open,
  isWide,
  compactMobileSplit = false,
  onToggleWide,
  onClose,
  onFloatingChange,
  passageContext,
  getPdfCanvas,
  uiLang,
  onLanguageChange,
  onNavigateSource,
  onSyncRemoteDaf,
  onMobileRoomCollapsedChange,
}) => {
  const [localLangOverride, setLocalLangOverride] = useState<ChavrutaLang | null>(null);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showByokSettings, setShowByokSettings] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const activeLang = useMemo(
    () =>
      localLangOverride ??
      (uiLang ? normalizeChavrutaLang(uiLang) : readActiveAppLanguage()),
    [localLangOverride, uiLang]
  );
  useEffect(() => {
    setLocalLangOverride(null);
  }, [uiLang]);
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
  const [openAiEnabled, setOpenAiEnabled] = useState<boolean>(() => hasActiveOpenAiByokKey());
  const [openAiLoading, setOpenAiLoading] = useState(false);
  const [openAiResult, setOpenAiResult] = useState<{
    answer: string;
    model: string;
    sourcesUsed: string[];
  } | null>(null);
  const [openAiError, setOpenAiError] = useState<string | null>(null);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const [isLiveScreenSharing, setIsLiveScreenSharing] = useState(false);
  const [liveScreenStream, setLiveScreenStream] = useState<MediaStream | null>(null);
  const liveScreenStreamRef = useRef<MediaStream | null>(null);
  const liveScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveScreenTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setOpenAiEnabled(hasActiveOpenAiByokKey());
    window.addEventListener('talmud-openai-settings-changed', sync);
    return () => window.removeEventListener('talmud-openai-settings-changed', sync);
  }, []);
  const [externalSefariaTarget, setExternalSefariaTarget] = useState<ValidatedSourceTarget | null>(
    null
  );
  const [autoOpenSefaria, setAutoOpenSefaria] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(AUTO_OPEN_SEFARIA_STORAGE_KEY) === 'true';
  });
  const [avatarMode, setAvatarMode] = useState<AvatarMode>(() => readStoredAvatarMode());
  const [avatarFallbackNotice, setAvatarFallbackNotice] = useState<string | null>(null);
  const [kacunaSessionActive, setKacunaSessionActive] = useState(false);
  const [kacunaSpeaking, setKacunaSpeaking] = useState(false);
  const [kacunaMicActive, setKacunaMicActive] = useState(false);
  const [kacunaTranscript, setKacunaTranscript] = useState<
    Array<{ id: string; role: 'user' | 'rabbi'; text: string }>
  >([]);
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
        reason ||
          (activeLang === 'he'
            ? 'לא ניתן לטעון את המקור בספריא הפנימית — ניתן לפתוח בקישור החיצוני.'
            : activeLang === 'en'
              ? 'Embedded Sefaria could not load this source — open externally if needed.'
              : 'წყარო შიდა სეფარიაში ვერ ჩაიტვირთა — სურვილის შემთხვევაში გახსენით გარე ბმულით.')
      );
      if (autoOpenSefariaRef.current && lastAutoOpenedKeyRef.current !== target.canonicalKey) {
        lastAutoOpenedKeyRef.current = target.canonicalKey;
        triggerSafeSefariaAnchor(target.sefariaUrl);
      }
    },
    [activeLang]
  );

  const handleNavigateToSource = useCallback(
    (rawTarget: ValidatedSourceTarget) => {
      const validated = validateAndParseSourceRef(rawTarget.rawRef, rawTarget.kind, rawTarget.mode);
      if (!validated.ok) return;

      const currentCtx = passageContextRef.current;
      // When Sefaria is explicitly requested, always allow opening/refreshing the embedded
      // Sefaria split-view even if the same Talmud daf is already open locally.
      const isExplicitSefaria = validated.kind === 'sefaria';
      if (
        !isExplicitSefaria &&
        (isSameActiveSource(validated, currentCtx.tractateId, currentCtx.dafId) ||
          activeEmbeddedKeyRef.current === validated.canonicalKey ||
          pendingNavRef.current?.canonicalKey === validated.canonicalKey)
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
        if ((!validated.localTalmud || isExplicitSefaria) && result !== 'pending') {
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

  const handleOpenFullSefaria = useCallback(() => {
    const verifiedRef = live.lastSourceVerification?.ref?.trim();
    const fallbackDafRef =
      passageContext.tractateId && passageContext.dafId
        ? buildTalmudSefariaRef(passageContext.tractateId, passageContext.dafId)
        : '';
    const targetRef = verifiedRef || fallbackDafRef;
    const returnLabelKa = passageContext.folioLabel || undefined;
    if (targetRef) {
      dispatchOpenFullSefariaRef(targetRef, returnLabelKa);
      return;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(DAF_SEFARIA_FULL_EVENT, { detail: { returnLabelKa } })
      );
    }
  }, [
    live.lastSourceVerification?.ref,
    passageContext.tractateId,
    passageContext.dafId,
    passageContext.folioLabel,
  ]);

  // Keep the active line/word cursor silently synced while connected so "start from here" always targets the exact line.
  useEffect(() => {
    if (live.connectionStatus !== 'connected') return;
    live.syncCursorContext(passageContext);
  }, [
    live.connectionStatus,
    live.syncCursorContext,
    passageContext,
    passageContext.tractateId,
    passageContext.dafId,
    passageContext.activeSection,
    passageContext.selectedHotspotWord,
    passageContext.selectedLineTextHe,
  ]);

  // ---- Multi-user Zoom-style Chavruta Group Rooms ----
  const [showGroupRooms, setShowGroupRooms] = useState(false);
  const [showContextDrawer, setShowContextDrawer] = useState(false);
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const levelMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!levelMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (levelMenuRef.current && !levelMenuRef.current.contains(e.target as Node)) {
        setLevelMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLevelMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [levelMenuOpen]);
  const [groupRoomInviteCode, setGroupRoomInviteCode] = useState<string | null>(null);
  const [groupRoomInitialSubMode, setGroupRoomInitialSubMode] = useState<'browse' | 'create' | undefined>(
    undefined
  );
  const [groupRoomInitialVisibility, setGroupRoomInitialVisibility] = useState<RoomVisibility | undefined>(
    undefined
  );
  const [quickCopiedInvite, setQuickCopiedInvite] = useState(false);
  const [groupRoomFullWidth, setGroupRoomFullWidth] = useState(false);
  const [groupRoomMobileMode, setGroupRoomMobileMode] = useState<MobileRoomPanelMode>('half');
  const onSyncRemoteDafRef = useRef(onSyncRemoteDaf);
  onSyncRemoteDafRef.current = onSyncRemoteDaf;
  const isApplyingRemoteDafRef = useRef<string | null>(null);
  const lastHostSyncedDafKeyRef = useRef<string | null>(null);

  const handleRemoteDafJump = useCallback((syncedDaf: SyncedDafState) => {
    const key = `${syncedDaf.tractateId}::${syncedDaf.dafId}`;
    isApplyingRemoteDafRef.current = key;
    if (typeof onSyncRemoteDafRef.current === 'function') {
      onSyncRemoteDafRef.current(syncedDaf);
    }
  }, []);

  const handleRemoteRoomNavigateSource = useCallback(
    (ref: string, kind: string, mode: string) => {
      const normalizedKind =
        kind === 'tanakh' || kind === 'halakha' || kind === 'talmud' || kind === 'commentary'
          ? kind
          : 'talmud';
      const normalizedMode = mode === 'compare' ? 'compare' : 'open';
      const parsed = validateAndParseSourceRef(ref, normalizedKind, normalizedMode);
      if (parsed.ok) {
        handleNavigateToSource(parsed);
      }
    },
    [handleNavigateToSource]
  );

  const groupRoom = useChavrutaRoom({
    uiLang: activeLang,
    onRemoteDafSync: handleRemoteDafJump,
    onRemoteNavigateSource: handleRemoteRoomNavigateSource,
  });

  // Auto-open group room pre-join if URL has ?chavrutaRoom=CODE (or hash equivalent)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = extractInviteCodeFromInput(
      params.get(CHAVRUTA_ROOM_QUERY_PARAM) || window.location.hash || window.location.search
    );
    const hasInviteParam =
      Boolean(params.get(CHAVRUTA_ROOM_QUERY_PARAM)?.trim()) ||
      /[?&#]chavrutaRoom=[^&#\s]+/i.test(window.location.hash || '');
    if (hasInviteParam && code) {
      setGroupRoomInviteCode(code);
      setGroupRoomInitialSubMode(undefined);
      setGroupRoomInitialVisibility(undefined);
      setIsFloating(false);
      setShowGroupRooms(true);
    }
  }, []);

  // Avoid double mic/audio contention between 1-on-1 Rabbi and group room Rabbi.
  useEffect(() => {
    if (groupRoom.inRoom && live.connectionStatus !== 'disconnected') {
      live.disconnect();
    }
  }, [groupRoom.inRoom, live.connectionStatus, live.disconnect]);

  const stopLiveScreenShare = useCallback(() => {
    if (liveScreenTimerRef.current !== null) {
      window.clearInterval(liveScreenTimerRef.current);
      liveScreenTimerRef.current = null;
    }
    const stream = liveScreenStreamRef.current;
    liveScreenStreamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
    }
    if (liveScreenVideoRef.current) {
      liveScreenVideoRef.current.srcObject = null;
    }
    setLiveScreenStream(null);
    setIsLiveScreenSharing(false);
  }, []);

  useEffect(() => {
    const el = liveScreenVideoRef.current;
    if (!el) return;
    el.srcObject = liveScreenStream;
    if (liveScreenStream) {
      void el.play().catch(() => undefined);
    }
  }, [liveScreenStream]);

  useEffect(() => {
    if (groupRoom.inRoom && isLiveScreenSharing) {
      stopLiveScreenShare();
    }
  }, [groupRoom.inRoom, isLiveScreenSharing, stopLiveScreenShare]);

  useEffect(() => {
    return () => {
      if (liveScreenTimerRef.current !== null) {
        window.clearInterval(liveScreenTimerRef.current);
        liveScreenTimerRef.current = null;
      }
      const stream = liveScreenStreamRef.current;
      liveScreenStreamRef.current = null;
      if (stream) {
        for (const track of stream.getTracks()) {
          track.onended = null;
          track.stop();
        }
      }
    };
  }, []);

  const captureLiveScreenNow = useCallback(
    (noteText?: string) => {
      const video = liveScreenVideoRef.current;
      const jpeg = captureVideoFrameJpeg(video, 1024, 0.72);
      if (!jpeg) return false;
      const res = live.sendScreenFrame(jpeg, noteText);
      return res.ok;
    },
    [live.sendScreenFrame]
  );

  const toggleLiveScreenShare = useCallback(async () => {
    if (liveScreenStreamRef.current || isLiveScreenSharing) {
      stopLiveScreenShare();
      setSnapshotNotice(activeLang === 'ka' ? 'ეკრანის გაზიარება გაჩერდა.' : 'Screen sharing stopped.');
      window.setTimeout(() => setSnapshotNotice(null), 2600);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setSnapshotNotice(
        activeLang === 'ka'
          ? 'ეკრანის გაზიარება მიუწვდომელია ამ ბრაუზერში.'
          : 'Screen sharing is unavailable in this browser.'
      );
      window.setTimeout(() => setSnapshotNotice(null), 3200);
      return;
    }
    if (live.connectionStatus === 'disconnected' || live.connectionStatus === 'idle_timeout') {
      const ok = await live.connect();
      if (!ok) {
        setSnapshotNotice(
          activeLang === 'ka'
            ? 'ჯერ ჩართეთ AI რაბის ლაივ სესია.'
            : 'Start the Live session before sharing your screen.'
        );
        window.setTimeout(() => setSnapshotNotice(null), 3200);
        return;
      }
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 15 } },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') return;
      setSnapshotNotice(
        activeLang === 'ka'
          ? 'ეკრანის გაზიარების ჩართვა ვერ მოხერხდა.'
          : 'Could not start screen sharing.'
      );
      window.setTimeout(() => setSnapshotNotice(null), 3200);
      return;
    }

    const track = stream.getVideoTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    liveScreenStreamRef.current = stream;
    setLiveScreenStream(stream);
    setIsLiveScreenSharing(true);

    track.onended = () => {
      stopLiveScreenShare();
    };

    let sentIntro = false;
    const sendTick = () => {
      if (!liveScreenStreamRef.current) return;
      const note = !sentIntro
        ? 'The learner is now sharing their screen live with you. Observe the text/source visible on screen and assist them directly.'
        : undefined;
      const ok = captureLiveScreenNow(note);
      if (ok && !sentIntro) {
        sentIntro = true;
      }
    };

    // Wait briefly for video metadata to decode, then stream at <= 1 FPS (1250ms).
    window.setTimeout(sendTick, 450);
    liveScreenTimerRef.current = window.setInterval(sendTick, 1250);
    setSnapshotNotice(
      activeLang === 'ka'
        ? 'ეკრანი გაზიარებულია AI რაბისთან (≤1 FPS).'
        : 'Sharing screen with Rabbi Avraham (≤1 FPS).'
    );
    window.setTimeout(() => setSnapshotNotice(null), 3000);
  }, [activeLang, captureLiveScreenNow, isLiveScreenSharing, live, stopLiveScreenShare]);

  // Reset fullscreen portal state if room view is closed.
  useEffect(() => {
    if (!showGroupRooms) {
      if (groupRoomFullWidth) setGroupRoomFullWidth(false);
      if (groupRoomMobileMode !== 'half') setGroupRoomMobileMode('half');
      onMobileRoomCollapsedChange?.(false);
      return;
    }
    onMobileRoomCollapsedChange?.(groupRoomMobileMode === 'collapsed');
  }, [showGroupRooms, groupRoomFullWidth, groupRoomMobileMode, onMobileRoomCollapsedChange]);

  // When host/co-host turns the daf, broadcast synced daf (echo-loop guarded).
  useEffect(() => {
    if (!groupRoom.inRoom || !groupRoom.isModerator) {
      lastHostSyncedDafKeyRef.current = null;
      return;
    }
    const key = `${passageContext.tractateId}::${passageContext.dafId}`;
    if (isApplyingRemoteDafRef.current === key) {
      isApplyingRemoteDafRef.current = null;
      lastHostSyncedDafKeyRef.current = key;
      return;
    }
    if (lastHostSyncedDafKeyRef.current === key) return;
    lastHostSyncedDafKeyRef.current = key;
    groupRoom.syncDafToRoom({
      tractateId: passageContext.tractateId,
      dafId: passageContext.dafId,
      folioLabel: passageContext.folioLabel,
    });
    if (groupRoom.rabbi.status === 'connected') {
      groupRoom.sendRabbiSnapshot(getPdfCanvas(), passageContext.folioLabel);
    }
  }, [
    groupRoom.inRoom,
    groupRoom.isModerator,
    groupRoom.rabbi.status,
    groupRoom.syncDafToRoom,
    groupRoom.sendRabbiSnapshot,
    passageContext.tractateId,
    passageContext.dafId,
    passageContext.folioLabel,
    getPdfCanvas,
  ]);

  const isDriverConnected =
    live.connectionStatus === 'connected' || live.connectionStatus === 'go_away';
  const isKacunaMode = avatarMode === 'kacuna';
  const kacunaLang: 'ka' | 'he' | 'en' =
    activeLang === 'he' ? 'he' : activeLang === 'en' ? 'en' : 'ka';
  const avatarSync = useAvatarSync({
    state: live.rabbiState,
    isLive: isDriverConnected,
    active: open && !isKacunaMode,
    mode: avatarMode === 'kacuna' ? '2d' : avatarMode,
    subscribeAudioLevel: live.subscribeAudioLevel,
    subscribeBargeIn: live.subscribeBargeIn,
    subscribeAnalyser: live.subscribeAnalyser,
  });

  const handleSelectAvatarMode = useCallback(
    (next: AvatarMode) => {
      setAvatarFallbackNotice(null);
      if (next === 'kacuna') {
        if (
          live.connectionStatus !== 'disconnected' &&
          live.connectionStatus !== 'idle_timeout'
        ) {
          void live.disconnect();
        }
        setKacunaSessionActive(true);
      } else if (avatarMode === 'kacuna') {
        setKacunaSessionActive(false);
        setKacunaSpeaking(false);
        setKacunaMicActive(false);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('talmud-kacuna-stop-audio'));
          window.dispatchEvent(new CustomEvent('talmud-kacuna-genie-close'));
        }
      }
      setAvatarMode(next);
      writeStoredAvatarMode(next);
    },
    [avatarMode, live.connectionStatus, live.disconnect]
  );

  // Disconnect Gemini Live whenever Kacuna owns Chavruta Live, and silence Kacuna when panel closes
  useEffect(() => {
    if (!open) {
      setKacunaSessionActive(false);
      setKacunaSpeaking(false);
      setKacunaMicActive(false);
      return;
    }
    if (isKacunaMode && isDriverConnected) {
      void live.disconnect();
    }
  }, [open, isKacunaMode, isDriverConnected, live.disconnect]);

  // Mirror Smart Kacuna speaking state, mic state, and Q&A turns into Chavruta Live chrome/transcript
  useEffect(() => {
    if (!open || !isKacunaMode || typeof window === 'undefined') return;

    const onSpeakingState = (event: Event) => {
      const speaking = Boolean((event as CustomEvent<{ speaking?: boolean }>).detail?.speaking);
      setKacunaSpeaking(speaking);
    };
    const onMicState = (event: Event) => {
      const listening = Boolean((event as CustomEvent<{ listening?: boolean }>).detail?.listening);
      setKacunaMicActive(listening);
    };
    const onAnalysisResult = (event: Event) => {
      const payload = (event as CustomEvent<KacunaAnalysisBroadcastPayload>).detail;
      if (!payload || !payload.answerKa) return;
      if (payload.origin !== 'chavruta') return;
      const now = Date.now();
      setKacunaTranscript((prev) => {
        const next = [...prev];
        const q = payload.question?.trim();
        const last = next[next.length - 1];
        if (q && (!last || last.role !== 'user' || last.text !== q)) {
          next.push({ id: `ku-${now}`, role: 'user', text: q });
        }
        next.push({ id: `kr-${now}`, role: 'rabbi', text: payload.answerKa.trim() });
        return next.slice(-40);
      });
    };

    window.addEventListener('talmud-kacuna-speaking-state', onSpeakingState);
    window.addEventListener(KACUNA_EMBEDDED_MIC_STATE_EVENT, onMicState);
    window.addEventListener(KACUNA_ANALYSIS_RESULT_EVENT, onAnalysisResult);
    return () => {
      window.removeEventListener('talmud-kacuna-speaking-state', onSpeakingState);
      window.removeEventListener(KACUNA_EMBEDDED_MIC_STATE_EVENT, onMicState);
      window.removeEventListener(KACUNA_ANALYSIS_RESULT_EVENT, onAnalysisResult);
    };
  }, [open, isKacunaMode]);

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
          detail.error ||
            (activeLang === 'he'
              ? 'לא נמצאה הפניה זו בספריא הפנימית.'
              : activeLang === 'en'
                ? 'Embedded Sefaria could not find this reference.'
                : 'შიდა სეფარიაში ეს მითითება ვერ მოიძებნა.')
        );
      }
    };
    window.addEventListener(SEFARIA_DRAWER_STATUS_EVENT, onDrawerStatus);
    return () => window.removeEventListener(SEFARIA_DRAWER_STATUS_EVENT, onDrawerStatus);
  }, [activeLang, live.syncSourceContext, surfaceFallbackSefaria]);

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
    () => buildCompanionModeBundle(passageContext, activeLang, live.studyLevel),
    [passageContext, activeLang, live.studyLevel]
  );

  const [liveSyncWord, setLiveSyncWord] = useState<{
    word: string;
    sentence: string;
  } | null>(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      setLiveSyncWord(null);
      return;
    }
    const onReadingSync = (evt: Event) => {
      const detail = (evt as CustomEvent<ChavrutaReadingSyncDetail>).detail;
      if (!detail || !detail.active || !detail.word) {
        setLiveSyncWord(null);
        return;
      }
      setLiveSyncWord({
        word: detail.word,
        sentence: detail.sentence || '',
      });
    };
    window.addEventListener(CHAVRUTA_READING_SYNC_EVENT, onReadingSync);
    return () => {
      window.removeEventListener(CHAVRUTA_READING_SYNC_EVENT, onReadingSync);
    };
  }, [open]);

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
    if (!showLangMenu || typeof document === 'undefined') return;
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setShowLangMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLangMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showLangMenu]);

  const handleSelectLanguage = useCallback(
    (nextLang: ChavrutaLang) => {
      setShowLangMenu(false);
      setLocalLangOverride(nextLang);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('talmud_ui_lang_v1', nextLang);
          window.localStorage.setItem('talmud_ui_lang', nextLang);
          window.dispatchEvent(new CustomEvent('talmud-ui-lang-changed', { detail: nextLang }));
        } catch {
          // ignore storage errors
        }
      }
      onLanguageChange?.(nextLang);
    },
    [onLanguageChange]
  );

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (!showDisclaimer && !showSettings && !stageFullscreen && !isWide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showDisclaimer) {
        setShowDisclaimer(false);
      } else if (showSettings) {
        setShowSettings(false);
      } else if (stageFullscreen) {
        setStageFullscreen(false);
        setIsStageHovered(false);
      } else if (isWide) {
        onToggleWide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showDisclaimer, showSettings, stageFullscreen, isWide, onToggleWide]);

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
  const effectiveConnected = isKacunaMode ? kacunaSessionActive : isConnected;
  const effectiveBusyConnecting = isKacunaMode ? false : isBusyConnecting;
  const effectiveMicActive = isKacunaMode ? kacunaMicActive : live.isMicActive;
  const effectiveSpeaking = isKacunaMode ? kacunaSpeaking : live.isRabbiSpeaking;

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
    if (isKacunaMode) {
      setKacunaSessionActive(true);
      setKacunaTranscript((prev) =>
        [...prev, { id: `ku-${Date.now()}`, role: 'user' as const, text }].slice(-40)
      );
      window.dispatchEvent(
        new CustomEvent<KacunaAskEventDetail>(KACUNA_ASK_EVENT, {
          detail: { question: text, origin: 'chavruta', playInstantAck: true },
        })
      );
      return;
    }
    const ok = await live.sendTextMessage(text);
    if (!ok) {
      setDraftText(text);
    }
  };

  const handleAskOpenAi = async () => {
    const text = draftText.trim();
    if (!text || openAiLoading) return;
    setOpenAiLoading(true);
    setOpenAiError(null);
    setOpenAiResult(null);
    try {
      const res = await fetch('/api/talmud/openai-ask', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...openAiHeaders(),
        },
        body: JSON.stringify({
          question: text,
          lang: activeLang,
          level: live.studyLevel,
          contextText: formatPassageContextText(passageContext),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        model?: string;
        sourcesUsed?: string[];
        message?: string;
      };
      if (!res.ok || !json.answer) {
        setOpenAiError(json.message || 'OpenAI მოთხოვნა ვერ შესრულდა.');
        return;
      }
      setOpenAiResult({
        answer: json.answer,
        model: json.model || 'OpenAI',
        sourcesUsed: Array.isArray(json.sourcesUsed) ? json.sourcesUsed : [],
      });
      setDraftText('');
    } catch {
      setOpenAiError('ქსელის შეცდომა OpenAI-სთან დაკავშირებისას.');
    } finally {
      setOpenAiLoading(false);
    }
  };

  const handleStudyPassage = async () => {
    if (isKacunaMode) {
      const prompt = `ღრმად გაანალიზე მიმდინარე დაფი ${passageContext.folioLabel}: სუგიას აგებულება, გეონიმ, რიშონიმ, ახარონიმ და ახარონე ახარონიმი.`;
      setKacunaSessionActive(true);
      setKacunaTranscript((prev) =>
        [...prev, { id: `ku-${Date.now()}`, role: 'user' as const, text: prompt }].slice(-40)
      );
      window.dispatchEvent(
        new CustomEvent<KacunaAskEventDetail>(KACUNA_ASK_EVENT, {
          detail: { question: prompt, origin: 'chavruta', playInstantAck: true },
        })
      );
      return;
    }
    await live.studyPassage(passageContext);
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
    if (isKacunaMode) {
      setKacunaSessionActive((prev) => {
        const next = !prev;
        if (!next && typeof window !== 'undefined') {
          setKacunaSpeaking(false);
          setKacunaMicActive(false);
          window.dispatchEvent(new CustomEvent('talmud-kacuna-stop-audio'));
        }
        return next;
      });
      return;
    }
    if (isConnected) {
      await live.disconnect();
    } else {
      await live.connect();
    }
  };

  const handleInterruptAction = () => {
    if (isKacunaMode) {
      setKacunaSpeaking(false);
      window.dispatchEvent(
        new CustomEvent('talmud-kacuna-barge-in', {
          detail: { text: '', isFinal: false, origin: 'chavruta' },
        })
      );
      return;
    }
    live.interruptRabbi();
  };

  const handleMicToggleAction = () => {
    if (isKacunaMode) {
      if (!kacunaSessionActive) {
        setKacunaSessionActive(true);
        return;
      }
      window.dispatchEvent(new CustomEvent(KACUNA_EMBEDDED_MIC_TOGGLE_EVENT));
      return;
    }
    void live.toggleMic();
  };

  const hasPassageLine = Boolean(
    passageContext.selectedHotspotWord || passageContext.selectedLineTextHe
  );

  // Whether the peripheral rails & bars are currently glided away (expanded stage without hover)
  const chromeHidden = stageFullscreen && !isStageHovered;
  const glideTimingClass =
    'transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform';

  // Sculpted 3D glossy obsidian medallions using CSS component classes from src/styles.css
  const railSlotBase =
    'chavruta-medallion group px-1 text-[10px] font-semibold leading-none whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 disabled:opacity-60 disabled:cursor-not-allowed';

  const railIconSize = isNarrowPane
    ? 'flex-1 min-h-[34px] max-h-[48px]'
    : 'flex-1 min-h-[38px] max-h-[54px]';
  const railPillSize = isNarrowPane ? 'h-[30px] shrink-0' : 'h-[34px] shrink-0';

  const railNeutral = '';
  const railActive = 'chavruta-medallion-gold';
  const railColumnClass = 'flex h-full flex-col items-center justify-between gap-1.5 py-0.5';

  // Left Rail — 8 exact sculpted capsules (bottom-left orange-X'd sparkle button strictly excluded)
  const leftRailEl = (
    <nav
      aria-label="Chavruta session controls"
      data-testid="chavruta-left-rail"
      className={`${railColumnClass} ${
        isNarrowPane ? 'w-[50px]' : 'w-[66px]'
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
      {/* Row 1 Left: Start / End (vivid emerald corona matching mockup) */}
      <button
        type="button"
        onClick={() => void handleConnectClick()}
        disabled={effectiveBusyConnecting}
        aria-label={effectiveConnected ? 'End' : 'Start'}
        title={effectiveConnected ? 'End live session' : 'Start live session'}
        className={`${railSlotBase} ${railIconSize} ${
          effectiveConnected ? 'chavruta-medallion-crimson' : 'chavruta-medallion-emerald'
        }`}
      >
        {effectiveConnected ? (
          <PhoneOff className="h-5 w-5 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]" />
        ) : (
          <Phone className="h-5 w-5 shrink-0 fill-white text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
        )}
        <span className="sr-only">
          {effectiveConnected ? 'End' : effectiveBusyConnecting ? 'Connecting' : 'Start'}
        </span>
      </button>

      {/* Row 2 Left: Mic */}
      <button
        type="button"
        onClick={handleMicToggleAction}
        aria-label={effectiveMicActive ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={effectiveMicActive}
        title={effectiveMicActive ? 'Mute microphone' : 'Unmute microphone'}
        className={`${railSlotBase} ${railIconSize} ${effectiveMicActive ? railActive : railNeutral}`}
      >
        {effectiveMicActive ? (
          <Mic className="h-5 w-5 shrink-0 text-[#ffe08a]" />
        ) : (
          <MicOff className="h-5 w-5 shrink-0 text-[#f5f3ec]" />
        )}
        <span className="sr-only">{effectiveMicActive ? 'Mute' : 'Mic'}</span>
      </button>

      {/* Row 3 Left: Stop (solid warm gold square) */}
      <button
        type="button"
        onClick={handleInterruptAction}
        disabled={!effectiveSpeaking}
        aria-label={isKacunaMode ? 'Interrupt Smart Kacuna' : 'Interrupt Rabbi Avraham'}
        title={isKacunaMode ? 'Stop / Interrupt Smart Kacuna' : 'Stop / Interrupt Rabbi Avraham'}
        className={`${railSlotBase} ${railIconSize} ${railNeutral}`}
      >
        <Square className="h-3.5 w-3.5 shrink-0 rounded-[2px] fill-[#ffe29e] text-[#ffe29e] drop-shadow-[0_0_8px_rgba(255,214,120,0.45)]" />
        <span className="sr-only">Stop</span>
      </button>

      {/* Row 4 Left: Text (Transcript overlay) */}
      <button
        type="button"
        onClick={() => setShowTranscript((v) => !v)}
        aria-label="Toggle transcript"
        aria-pressed={showTranscript}
        title="Toggle session transcript"
        className={`${railSlotBase} ${railIconSize} ${showTranscript ? railActive : railNeutral}`}
      >
        <MessageSquareText className="h-5 w-5 shrink-0 text-[#f5f3ec]" />
        <span className="sr-only">Text</span>
      </button>

      {/* Row 5 Left: Study (molten golden halo ring matching mockup) */}
      <button
        type="button"
        onClick={() => void handleStudyPassage()}
        aria-label="Study This Passage"
        title="Study This Passage"
        className={`${railSlotBase} ${railIconSize} chavruta-medallion-gold`}
      >
        <BookOpen className="h-5 w-5 shrink-0 text-[#ffde82] drop-shadow-[0_0_10px_rgba(255,205,85,0.75)]" />
        <span className="sr-only">Study</span>
      </button>

      {/* Row 6 Left: Snap (Camera) */}
      <button
        type="button"
        onClick={() => void handleSendSnapshot()}
        aria-label="Send Page Snapshot"
        title="Send Page Snapshot"
        className={`${railSlotBase} ${railIconSize} chavruta-medallion-gold-edge`}
      >
        <Camera className="h-5 w-5 shrink-0 text-[#f8d47e]" />
        <span className="sr-only">Snap</span>
      </button>

      {/* Row 7 Left: Live Mode pill (crimson ruby glow matching mockup) */}
      <button
        type="button"
        role="tab"
        aria-label="Live Mode"
        aria-selected={mode === 'live'}
        onClick={() => setMode('live')}
        className={`${railSlotBase} ${railPillSize} !flex-row ${
          isNarrowPane ? 'gap-1 px-1' : 'gap-1.5 px-1.5'
        } ${
          mode === 'live'
            ? 'chavruta-pill-live'
            : '!border-[#c85668]/50 text-[#f5d5da]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full shrink-0 ${
            mode === 'live'
              ? 'bg-[#ff425e] shadow-[0_0_10px_rgba(255,66,94,0.95)]'
              : 'bg-[#d94a60]'
          }`}
        />
        <span className={`${isNarrowPane ? 'text-[10px]' : 'text-[11px]'} font-semibold tracking-wide`}>
          Live
        </span>
      </button>

      {/* Row 8 Left: Companion Mode pill (gold trophy pill matching mockup) */}
      <button
        type="button"
        role="tab"
        aria-label="Companion Mode (Zero-API)"
        aria-selected={mode === 'companion'}
        onClick={() => setMode('companion')}
        className={`${railSlotBase} ${railPillSize} !flex-row ${
          isNarrowPane ? 'gap-0.5 px-0.5' : 'gap-1 px-1.5'
        } ${mode === 'companion' ? railActive : 'chavruta-pill-comp'}`}
      >
        <Trophy className={`${isNarrowPane ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0 text-[#f5c762]`} />
        <span className={`${isNarrowPane ? 'text-[9.5px]' : 'text-[10.5px]'} font-semibold`}>
          Comp
        </span>
      </button>
    </nav>
  );

  // Right Rail — 8 exact sculpted capsules matching the reference mockup
  const rightRailEl = (
    <nav
      aria-label="Chavruta window and settings controls"
      data-testid="chavruta-right-rail"
      className={`${railColumnClass} ${
        isNarrowPane ? 'w-[50px]' : 'w-[66px]'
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
        className={`${railSlotBase} ${railIconSize} ${railNeutral} hover:!border-rose-400/70`}
      >
        <X className="h-5 w-5 shrink-0 text-white" strokeWidth={2.5} />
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
        className={`${railSlotBase} ${railIconSize} ${
          stageFullscreen ? railActive : 'chavruta-medallion-gold-edge'
        }`}
      >
        {stageFullscreen ? (
          <Minimize2 className="h-5 w-5 shrink-0 text-[#ffe08a]" strokeWidth={2.2} />
        ) : (
          <Maximize2 className="h-5 w-5 shrink-0 text-white" strokeWidth={2.2} />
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
        className={`${railSlotBase} ${railIconSize} chavruta-medallion-gold-edge`}
      >
        <PictureInPicture2 className="h-5 w-5 shrink-0 text-[#f7d27a]" />
        <span className="sr-only">Float</span>
      </button>

      {/* Row 4 Right: Wide / Split (twin solid vertical bars matching mockup) */}
      <button
        type="button"
        data-testid="chavruta-toggle-wide-btn"
        onClick={onToggleWide}
        aria-label={isWide ? 'Switch to compact view' : 'Switch to wide view'}
        aria-pressed={isWide}
        title={isWide ? 'Compact split view' : 'Wide split view'}
        className={`${railSlotBase} ${railIconSize} ${isWide ? railActive : railNeutral}`}
      >
        <Pause className="h-5 w-5 shrink-0 fill-white text-white" />
        <span className="sr-only">{isWide ? 'Split' : 'Wide'}</span>
      </button>

      {/* Row 5 Right: Settings */}
      <button
        type="button"
        onClick={() => setShowSettings((v) => !v)}
        aria-label="Chavruta settings"
        aria-pressed={showSettings}
        title="Voice & offline video settings"
        className={`${railSlotBase} ${railIconSize} ${showSettings ? railActive : railNeutral}`}
      >
        <SlidersHorizontal className="h-5 w-5 shrink-0 text-white" />
        <span className="sr-only">Settings</span>
      </button>

      {/* Row 6 Right: Offline Cache count (stacked drive icon + 6/6) */}
      <button
        type="button"
        onClick={() => setShowSettings((v) => !v)}
        aria-label="Offline video cache controls"
        title="Open voice, model & offline rabbi video cache controls"
        className={`${railSlotBase} ${railIconSize} tabular-nums gap-0.5 ${
          showSettings ? railActive : 'chavruta-medallion-gold-edge'
        }`}
      >
        <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#f5cf78]" />
        <span className="text-[10.5px] font-semibold tracking-tight text-white">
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
        className={`${railSlotBase} ${railIconSize} ${showDisclaimer ? railActive : railNeutral}`}
      >
        <Info className="h-5 w-5 shrink-0 text-[#fff1cc]" />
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
        className={`${railSlotBase} ${railPillSize} font-sans text-[11px] font-semibold ${
          showPassageLine && hasPassageLine ? railActive : railNeutral
        }`}
      >
        <span dir="rtl">שורה</span>
      </button>
    </nav>
  );

  // Floating 4-button dock shown in Expanded Stage Mode (sculpted medallions: Start, Stop, Mic, Text)
  const expandedFloatingDockEl = (
    <div
      data-testid="chavruta-expanded-floating-dock"
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute bottom-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#ecc46d]/55 bg-[#060b18]/92 px-2.5 py-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.78),0_0_20px_rgba(226,178,76,0.18)]"
    >
      <button
        type="button"
        onClick={() => void handleConnectClick()}
        disabled={effectiveBusyConnecting}
        aria-label={effectiveConnected ? 'End' : 'Start'}
        className={`chavruta-medallion !w-auto !flex-row h-9 gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 disabled:opacity-55 ${
          effectiveConnected ? 'chavruta-medallion-crimson' : 'chavruta-medallion-emerald'
        }`}
      >
        {effectiveConnected ? (
          <>
            <PhoneOff className="h-3.5 w-3.5 shrink-0" />
            <span>End</span>
          </>
        ) : (
          <>
            <Phone className="h-3.5 w-3.5 shrink-0 fill-white text-white" />
            <span>{effectiveBusyConnecting ? '…' : 'Start'}</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleInterruptAction}
        disabled={!effectiveSpeaking}
        aria-label={isKacunaMode ? 'Interrupt Smart Kacuna' : 'Interrupt Rabbi Avraham'}
        className="chavruta-medallion chavruta-medallion-gold-edge !w-auto !flex-row h-9 gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap text-[#ffeaad] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 disabled:opacity-55"
      >
        <Square className="h-3 w-3 shrink-0 rounded-[2px] fill-[#ffe29e] text-[#ffe29e]" />
        <span>Stop</span>
      </button>

      <button
        type="button"
        onClick={handleMicToggleAction}
        aria-label={effectiveMicActive ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={effectiveMicActive}
        className={`chavruta-medallion !w-auto !flex-row h-9 gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
          effectiveMicActive ? 'chavruta-medallion-gold' : ''
        }`}
      >
        {effectiveMicActive ? (
          <>
            <Mic className="h-3.5 w-3.5 shrink-0 text-[#ffe08a]" />
            <span>Live</span>
          </>
        ) : (
          <>
            <MicOff className="h-3.5 w-3.5 shrink-0 text-[#f5f3ec]" />
            <span>Mic</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => setShowTranscript((v) => !v)}
        aria-label="Toggle transcript"
        aria-pressed={showTranscript}
        className={`chavruta-medallion !w-auto !flex-row h-9 gap-1.5 px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
          showTranscript ? 'chavruta-medallion-gold' : ''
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
          {(isKacunaMode ? kacunaTranscript.length : live.transcript.length) > 0 && (
            <button
              type="button"
              onClick={isKacunaMode ? () => setKacunaTranscript([]) : live.clearTranscript}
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
      {(isKacunaMode ? kacunaTranscript : live.transcript).length === 0 ? (
        <p className="py-2 text-center text-[11px] text-amber-100/55">
          Spoken and typed turns will appear here live.
        </p>
      ) : (
        (isKacunaMode ? kacunaTranscript : live.transcript).map((entry) => (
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
                ? isKacunaMode
                  ? 'ჭკვიანი კაცუნა'
                  : 'Rabbi Avraham'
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
    <div className="space-y-1.5">
      {(openAiResult || openAiError) && (
        <div
          data-testid="openai-chavruta-answer"
          className="max-h-52 overflow-y-auto overscroll-contain rounded-xl border border-emerald-400/35 bg-[#091512]/95 p-2.5 text-[11.5px] leading-relaxed text-emerald-50 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-300">
              {openAiError ? 'ChatGPT შეცდომა' : `ChatGPT (${openAiResult?.model})`}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpenAiResult(null);
                setOpenAiError(null);
              }}
              aria-label="ChatGPT პასუხის დახურვა"
              className="rounded p-0.5 text-emerald-200/80 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {openAiError ? (
            <p className="text-red-200">{openAiError}</p>
          ) : (
            <>
              <p dir="auto" className="whitespace-pre-wrap">{openAiResult?.answer}</p>
              {openAiResult && openAiResult.sourcesUsed.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 border-t border-emerald-400/20">
                  {openAiResult.sourcesUsed.map((src) => (
                    <span
                      key={src}
                      className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200"
                    >
                      {src}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      <form onSubmit={(e) => void handleSendText(e)} className="flex min-w-0 items-center gap-1.5">
        <input
          type="text"
          dir="auto"
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          placeholder={
            isKacunaMode
              ? activeLang === 'he'
                ? 'שאלו את חכם קצונה בעברית, גאורגית או אנגלית…'
                : activeLang === 'en'
                  ? 'Ask Smart Kacuna anything…'
                  : 'ჰკითხეთ ჭკვიან კაცუნას ნებისმიერი რამ…'
              : activeLang === 'he'
                ? 'שאלו את הרב אברהם בעברית, גאורגית או אנגלית…'
                : activeLang === 'en'
                  ? 'Ask Rabbi Avraham in Hebrew, English, or Georgian…'
                  : 'ჰკითხეთ რაბი ავრაჰამს ქართულად ან ებრაულად…'
          }
          aria-label={
            isKacunaMode
              ? activeLang === 'he'
                ? 'הודעה לחכם קצונה'
                : activeLang === 'en'
                  ? 'Message Smart Kacuna'
                  : 'შეტყობინება ჭკვიან კაცუნას'
              : activeLang === 'he'
                ? 'הודעה לרב אברהם'
                : activeLang === 'en'
                  ? 'Message Rabbi Avraham'
                  : 'შეტყობინება რაბი ავრაჰამს'
          }
          className="min-h-[34px] flex-1 min-w-0 rounded-full border border-amber-300/30 bg-[#060a14]/95 px-3 text-xs text-amber-50 placeholder:text-amber-100/45 focus:border-[#f3cb77]/75 focus:outline-none"
        />
        {openAiEnabled && (
          <button
            type="button"
            data-testid="openai-chavruta-send-btn"
            disabled={!draftText.trim() || openAiLoading}
            onClick={() => void handleAskOpenAi()}
            title={
              activeLang === 'he'
                ? 'תשובה מאומתת עם GPT וספריא'
                : activeLang === 'en'
                  ? 'Verified answer via OpenAI BYOK + Sefaria'
                  : 'გადამოწმებული პასუხი სეფარიას წყაროებით'
            }
            className="h-8 px-2.5 shrink-0 rounded-full border border-emerald-400/60 bg-emerald-500/20 text-[10.5px] font-black text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
          >
            {openAiLoading ? '…' : 'GPT'}
          </button>
        )}
        <button
          type="submit"
          disabled={!draftText.trim()}
          aria-label={
            activeLang === 'he' ? 'שליחה' : activeLang === 'en' ? 'Send message' : 'გაგზავნა'
          }
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#f3cb77]/70 bg-gradient-to-b from-[#f5cf7b] to-[#c99532] text-stone-950 hover:from-[#ffdd91] hover:to-[#d9a644] disabled:opacity-35 transition-colors cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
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
        className="fixed z-[355] flex flex-col overflow-hidden rounded-[22px] border-[1.5px] border-[#e8bc62]/70 bg-[#060b16] text-amber-50 shadow-[0_0_26px_rgba(228,178,76,0.25),0_22px_54px_rgba(0,0,0,0.82)] select-none"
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
          className={`chavruta-header-shell flex shrink-0 items-center justify-between gap-2 border-b border-[#e8bc62]/40 px-2.5 py-1.5 ${
            isDraggingFloat ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5 text-xs">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#f2ca70]/70" />
            <span className="chavruta-brand-wordmark font-bold whitespace-nowrap">Chavruta</span>
            <span className="text-amber-100/35">·</span>
            <span className="truncate text-[11px] text-[#f5ebd2]/85">{passageContext.folioLabel}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="chavruta-quick-kacuna-btn"
              onClick={() => handleSelectAvatarMode(isKacunaMode ? '2d' : 'kacuna')}
              aria-pressed={isKacunaMode}
              title={
                isKacunaMode
                  ? 'რაბი ავრაჰამზე დაბრუნება'
                  : 'ჭკვიანი კაცუნას ჩართვა ხავრუთა ლაივში'
              }
              className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                isKacunaMode
                  ? 'border-emerald-400/75 bg-emerald-500/25 text-emerald-100'
                  : 'border-[#D4A44A]/55 bg-[#111319]/95 text-[#F5E6BE] hover:brightness-115'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{activeLang === 'he' ? 'קצונה' : activeLang === 'en' ? 'Kacuna' : 'კაცუნა'}</span>
            </button>
            <button
              type="button"
              data-testid="chavruta-open-full-sefaria-btn"
              onClick={handleOpenFullSefaria}
              aria-label="სეფარია"
              title={
                live.lastSourceVerification?.ref
                  ? `სრული სეფარია: ${live.lastSourceVerification.ref}`
                  : 'სრული სეფარიის გვერდი (ქართული)'
              }
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-[#D4A44A]/70 bg-gradient-to-b from-[#282b34]/95 to-[#111319]/98 px-1.5 text-[10px] font-bold text-[#F5E6BE] hover:brightness-115 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <Library className="h-3 w-3 shrink-0 text-[#DFC27C]" aria-hidden="true" />
              <span>სეფარია</span>
            </button>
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
          {isKacunaMode ? (
            <SmartKacunaEmbeddedStage
              active={open && isKacunaMode}
              sessionRunning={kacunaSessionActive}
              compact={true}
              lang={kacunaLang}
            />
          ) : avatarMode === '3d' ? (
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

        {/* Compact 4-button sculpted medallion dock */}
        <footer className="relative shrink-0 space-y-1.5 border-t border-[#e8bc62]/30 bg-[#080e1d] px-2 py-1.5">
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => void handleConnectClick()}
              disabled={effectiveBusyConnecting}
              aria-label={effectiveConnected ? 'End' : 'Start'}
              className={`chavruta-medallion !flex-row h-8 gap-1 px-1.5 text-[10.5px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 disabled:opacity-55 ${
                effectiveConnected ? 'chavruta-medallion-crimson' : 'chavruta-medallion-emerald'
              }`}
            >
              {effectiveConnected ? (
                <PhoneOff className="h-3 w-3 shrink-0" />
              ) : (
                <Phone className="h-3 w-3 shrink-0 fill-white text-white" />
              )}
              {!isFloatChromeCompact && <span>{effectiveConnected ? 'End' : 'Start'}</span>}
            </button>
            <button
              type="button"
              onClick={handleInterruptAction}
              disabled={!effectiveSpeaking}
              aria-label={isKacunaMode ? 'Interrupt Smart Kacuna' : 'Interrupt Rabbi Avraham'}
              className="chavruta-medallion chavruta-medallion-gold-edge !flex-row h-8 gap-1 px-1.5 text-[10.5px] font-bold text-[#ffeaad] disabled:opacity-55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85"
            >
              <Square className="h-2.5 w-2.5 shrink-0 rounded-[1.5px] fill-[#ffe29e] text-[#ffe29e]" />
              {!isFloatChromeCompact && <span>Stop</span>}
            </button>
            <button
              type="button"
              onClick={handleMicToggleAction}
              aria-label={effectiveMicActive ? 'Mute microphone' : 'Unmute microphone'}
              aria-pressed={effectiveMicActive}
              className={`chavruta-medallion !flex-row h-8 gap-1 px-1.5 text-[10.5px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
                effectiveMicActive ? 'chavruta-medallion-gold' : ''
              }`}
            >
              {effectiveMicActive ? (
                <Mic className="h-3 w-3 shrink-0 text-[#ffe08a]" />
              ) : (
                <MicOff className="h-3 w-3 shrink-0 text-[#f5f3ec]" />
              )}
              {!isFloatChromeCompact && <span>{effectiveMicActive ? 'Live' : 'Mic'}</span>}
            </button>
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              aria-label="Toggle transcript"
              aria-pressed={showTranscript}
              className={`chavruta-medallion !flex-row h-8 gap-1 px-1.5 text-[10.5px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
                showTranscript ? 'chavruta-medallion-gold' : ''
              }`}
            >
              <MessageSquareText className="h-3 w-3 shrink-0" />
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
      data-mobile-split={compactMobileSplit ? 'true' : 'false'}
      onMouseEnter={handleStageMouseEnter}
      onMouseMove={handleStageMouseEnter}
      onMouseLeave={handleStageMouseLeave}
      className={`chavruta-outer-frame flex h-full min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden overflow-x-clip text-amber-50 ${
        compactMobileSplit
          ? 'max-h-full !rounded-none !border-x-0 !border-b-0'
          : 'max-h-[calc(100dvh-76px)] pb-[env(safe-area-inset-bottom)]'
      }`}
    >
      {/* Inner deep midnight obsidian shell */}
      <div className="chavruta-inner-shell relative flex h-full min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-hidden">
      {/* Subtle top-left & bottom-right champagne-gold corner glints matching reference frame */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-4 -top-4 z-30 h-16 w-16 rounded-full bg-[radial-gradient(circle,rgba(255,246,214,0.48)_0%,rgba(255,212,118,0.16)_34%,transparent_72%)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-3 right-[18%] z-30 h-12 w-24 rounded-full bg-[radial-gradient(ellipse,rgba(255,232,164,0.34)_0%,transparent_72%)]"
      />

      {/* Sculpted sweeping bottom midnight-navy & glowing gold double-ribbon wave */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 58"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-12 w-full z-0"
      >
        <defs>
          <linearGradient id="chavrutaGoldWaveGlow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#8a6522" stopOpacity="0.18" />
            <stop offset="22%" stopColor="#e8ba5c" stopOpacity="0.78" />
            <stop offset="68%" stopColor="#fff2be" stopOpacity="1" />
            <stop offset="86%" stopColor="#d8a23d" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#6e4e18" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="chavrutaWaveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f234c" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#02050e" stopOpacity="0.99" />
          </linearGradient>
          <radialGradient id="chavrutaWavePeak" cx="0.69" cy="0.34" r="0.18">
            <stop offset="0%" stopColor="#ffe8a6" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#ffe8a6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path
          d="M0 36 C 68 54, 162 24, 246 32 C 304 38, 346 12, 400 24 L 400 58 L 0 58 Z"
          fill="url(#chavrutaWaveFill)"
        />
        <path
          d="M0 32 C 74 48, 170 28, 252 38 C 314 46, 360 22, 400 32"
          fill="none"
          stroke="#d6a547"
          strokeOpacity="0.32"
          strokeWidth="1"
        />
        <path
          d="M0 36 C 68 54, 162 24, 246 32 C 304 38, 346 12, 400 24"
          fill="none"
          stroke="url(#chavrutaGoldWaveGlow)"
          strokeWidth="1.8"
        />
        <rect x="0" y="0" width="400" height="58" fill="url(#chavrutaWavePeak)" />
      </svg>

      {/* Full-width sculpted architectural top header bar with sweeping S-curve right book pocket */}
      <header
        className={`chavruta-header-shell z-30 shrink-0 min-w-0 max-w-full ${
          compactMobileSplit
            ? 'border-b border-[#e8bc62]/45 bg-[#080e1d]/96'
            : stageFullscreen
              ? `absolute inset-x-0 top-0 ${glideTimingClass} ${
                  chromeHidden
                    ? '-translate-y-[120%] opacity-0 pointer-events-none'
                    : 'translate-y-0 opacity-100 pointer-events-auto'
                }`
              : ''
        }`}
      >
        {/* Inline SVG sweeping S-curve cradling the top-right golden open-book button */}
        {!compactMobileSplit && (
          <svg
            aria-hidden="true"
            viewBox="0 0 400 58"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full z-0"
          >
            <defs>
              <linearGradient id="chavrutaHeaderCurveGold" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fff0be" stopOpacity="0.92" />
                <stop offset="48%" stopColor="#d9a443" stopOpacity="0.62" />
                <stop offset="78%" stopColor="#fff0be" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#c49034" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="chavrutaBookPocketFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1b2c4e" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#091124" stopOpacity="0.96" />
              </linearGradient>
            </defs>
            {/* Curved right pocket fill behind golden open book */}
            <path
              d="M286 0 L400 0 L400 54 C 370 54, 342 52, 326 38 C 312 25, 304 8, 286 0 Z"
              fill="url(#chavrutaBookPocketFill)"
            />
            {/* Continuous sweeping champagne-gold S-curve border */}
            <path
              d="M0 55.5 L 284 55.5 C 310 55.5, 318 46, 330 28 C 340 12, 358 4, 400 4"
              fill="none"
              stroke="url(#chavrutaHeaderCurveGold)"
              strokeWidth="1.5"
            />
            {/* Soft lower curve framing the golden book pocket */}
            <path
              d="M312 55.5 C 338 55.5, 368 55.5, 400 52"
              fill="none"
              stroke="url(#chavrutaHeaderCurveGold)"
              strokeOpacity="0.48"
              strokeWidth="1.1"
            />
          </svg>
        )}

        <div
          className={`relative z-10 flex min-w-0 items-center justify-between gap-2 ${
            compactMobileSplit ? 'h-[40px] px-2.5' : 'h-[56px] pl-3.5 sm:pl-4 pr-0'
          }`}
        >
          {/* Left & Center brand / language / daf bar */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <span
              className={`chavruta-brand-wordmark font-bold tracking-[0.02em] whitespace-nowrap ${
                compactMobileSplit ? 'text-[15px]' : 'text-[19px] sm:text-[23px]'
              }`}
            >
              Chavruta
            </span>
            <span className="h-5 w-px bg-[#f4d892]/40 shrink-0" aria-hidden="true" />
            <div ref={langMenuRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="chavruta-active-lang"
                aria-haspopup="listbox"
                aria-expanded={showLangMenu}
                aria-label={`Switch language (current: ${activeLang.toUpperCase()})`}
                onClick={() => setShowLangMenu((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[12.5px] sm:text-[13px] font-semibold tracking-wider text-[#f7e7ba] hover:bg-amber-300/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/80"
                title={`Active study language: ${activeLang.toUpperCase()} — click to switch app & Chavruta language`}
              >
                <span>{activeLang.toUpperCase()}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#f4d284] transition-transform ${showLangMenu ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {showLangMenu && (
                <div
                  role="listbox"
                  data-testid="chavruta-lang-menu"
                  aria-label="Select Chavruta and app language"
                  className="absolute left-0 top-full mt-1.5 z-50 min-w-[152px] rounded-xl border border-[#e8bc62]/55 bg-[#0b1224]/98 p-1 shadow-[0_14px_34px_rgba(0,0,0,0.82)]"
                >
                  {CHAVRUTA_SUPPORTED_LANGS.map((langCode) => {
                    const meta = getChavrutaLangMeta(langCode);
                    const selected = langCode === activeLang;
                    return (
                      <button
                        key={langCode}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-testid={`chavruta-lang-option-${langCode}`}
                        onClick={() => handleSelectLanguage(langCode)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-400/25 text-[#ffe8a6] border border-amber-300/40'
                            : 'text-amber-50/85 hover:bg-white/10 border border-transparent'
                        }`}
                      >
                        <span className="truncate">{meta.nativeName}</span>
                        <span className="font-mono text-[10px] opacity-75 shrink-0">
                          {langCode.toUpperCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <span className="h-5 w-px bg-[#f4d892]/40 shrink-0" aria-hidden="true" />
            <span
              data-testid="chavruta-daf-badge"
              className="min-w-0 truncate text-[13.5px] sm:text-[15.5px] font-medium text-[#f5f0e3]"
              title={`${passageContext.folioLabel}${passageContext.dafMarkHe ? ` • ${passageContext.dafMarkHe}` : ''}`}
            >
              {passageContext.folioLabel}
            </span>
          </div>

          {/* Optional synced indicator + glowing golden open-book action inside curved pocket */}
          <div className="flex shrink-0 items-center h-full">
            {live.syncedRefLabel && (
              <span
                data-testid="chavruta-synced-indicator"
                className="mr-2 hidden sm:inline-flex min-w-0 max-w-[140px] shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-300 truncate"
                title={`Synced to ${live.syncedRefLabel}`}
              >
                <Check className="h-3 w-3 shrink-0" />
                <span className="truncate">Synced to {live.syncedRefLabel}</span>
              </span>
            )}
            {compactMobileSplit ? (
              <div className="flex shrink-0 items-center gap-1 pr-0.5">
                <button
                  type="button"
                  data-testid="chavruta-open-full-sefaria-btn"
                  onClick={handleOpenFullSefaria}
                  aria-label="სეფარია"
                  title={
                    live.lastSourceVerification?.ref
                      ? `სრული სეფარია: ${live.lastSourceVerification.ref}`
                      : 'სრული სეფარიის გვერდი (ქართული)'
                  }
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-[#D4A44A]/75 bg-gradient-to-b from-[#282b34]/95 to-[#111319]/98 px-1.5 text-[10px] font-bold text-[#F5E6BE] hover:brightness-115 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/80"
                >
                  <Library className="h-3 w-3 shrink-0 text-[#DFC27C]" aria-hidden="true" />
                  <span>სეფარია</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleStudyPassage()}
                  aria-label="Open passage study"
                  title="Study this passage"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-300/35 bg-[#091224]/85 text-[#ffde84] hover:bg-amber-400/20 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings((v) => !v)}
                  aria-label="Chavruta settings"
                  aria-pressed={showSettings}
                  title="Settings"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border cursor-pointer ${
                    showSettings
                      ? 'border-[#f3cb77]/75 bg-amber-400/25 text-[#ffe8a6]'
                      : 'border-amber-200/20 bg-[#091224]/85 text-amber-100/85 hover:bg-white/10'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="chavruta-float-window-btn"
                  onClick={() => setFloatingMode(true)}
                  aria-label="Pop out floating window"
                  title="Switch Chavruta to floating window"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-200/20 bg-[#091224]/85 text-[#f7d27a] hover:bg-white/10 cursor-pointer"
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFloating(false);
                    onFloatingChange?.(false);
                    onClose();
                  }}
                  aria-label="Close Chavruta panel"
                  title="Close Chavruta"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-200/20 bg-[#091224]/85 text-white hover:bg-rose-500/25 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="chavruta-quick-kacuna-btn"
                  onClick={() => handleSelectAvatarMode(isKacunaMode ? '2d' : 'kacuna')}
                  aria-pressed={isKacunaMode}
                  title={
                    isKacunaMode
                      ? 'რაბი ავრაჰამზე დაბრუნება'
                      : 'ჭკვიანი კაცუნას ჩართვა ხავრუთა ლაივში'
                  }
                  className={`mr-1.5 inline-flex h-[30px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/80 ${
                    isKacunaMode
                      ? 'border-emerald-400/75 bg-emerald-500/25 text-emerald-100'
                      : 'border-[#D4A44A]/60 bg-[#111319]/95 text-[#F5E6BE] hover:brightness-115'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{activeLang === 'he' ? 'קצונה' : activeLang === 'en' ? 'Kacuna' : 'კაცუნა'}</span>
                </button>
                <button
                  type="button"
                  data-testid="chavruta-open-full-sefaria-btn"
                  onClick={handleOpenFullSefaria}
                  aria-label="სეფარია"
                  title={
                    live.lastSourceVerification?.ref
                      ? `სრული სეფარია: ${live.lastSourceVerification.ref}`
                      : 'სრული სეფარიის გვერდი (ქართული)'
                  }
                  className="mr-1.5 inline-flex h-[30px] shrink-0 items-center gap-1 rounded-full border border-[#D4A44A]/75 bg-gradient-to-b from-[#282b34]/95 to-[#111319]/98 px-2.5 text-[11px] font-bold text-[#F5E6BE] shadow-[inset_0_1px_1px_rgba(255,235,175,0.28),0_2px_6px_rgba(0,0,0,0.45)] hover:brightness-115 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/80"
                >
                  <Library className="h-3.5 w-3.5 shrink-0 text-[#DFC27C]" aria-hidden="true" />
                  <span>სეფარია</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleStudyPassage()}
                  aria-label="Open passage study"
                  title="Study this passage"
                  className="relative flex h-full w-[66px] sm:w-[78px] shrink-0 items-center justify-center text-[#ffde84] hover:brightness-125 transition-[filter] cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-1.5 rounded-full bg-[radial-gradient(circle,rgba(255,198,74,0.34)_0%,transparent_72%)]"
                  />
                  <BookOpen className="relative h-5 w-5 sm:h-6 sm:w-6 drop-shadow-[0_0_12px_rgba(255,212,96,0.95)]" />
                </button>
              </>
            )}
          </div>
        </div>

        {showDisclaimer && (
          <div
            role="note"
            className="mx-2.5 my-1.5 flex min-w-0 max-w-full items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-[#121a2d]/95 px-2.5 py-1 text-[10px] font-semibold text-amber-100"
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

      {/* Scroll-isolated Settings & Offline Video Cache Overlay Sheet inside Chavruta */}
      {showSettings && !stageFullscreen && (
        <section
          data-testid="chavruta-settings-drawer"
          role="dialog"
          aria-label="Chavruta settings"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className={`absolute inset-x-2 bottom-2 z-40 flex flex-col min-w-0 max-w-full overflow-y-auto overflow-x-clip overscroll-contain rounded-2xl border border-[#e8bc62]/55 bg-[#091020]/96 px-3 pb-3 shadow-[0_18px_46px_rgba(0,0,0,0.82)] backdrop-blur-md space-y-2.5 ${
            compactMobileSplit ? 'top-[42px]' : 'top-[60px]'
          }`}
        >
          <div className="sticky top-0 z-10 -mx-3 flex items-center justify-between gap-2 border-b border-amber-300/20 bg-[#091020]/98 px-3 py-2">
            <span className="text-xs font-bold tracking-wide text-[#f3cb77]">
              Chavruta Settings
            </span>
            <button
              type="button"
              data-testid="chavruta-settings-close-btn"
              aria-label="Close Chavruta settings"
              onClick={() => setShowSettings(false)}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-amber-200/25 text-amber-100/80 hover:border-amber-300/60 hover:text-amber-50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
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

            <div
              data-testid="chavruta-settings-level-section"
              className="w-full space-y-1.5 border-t border-amber-200/12 pt-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold tracking-wide text-[#f3cb77]">
                  Study Level
                </span>
                <span className="text-[10px] font-semibold text-amber-100/70">
                  {getChavrutaStudyLevelMeta(live.studyLevel, activeLang).label}
                </span>
              </div>
              <div
                role="group"
                aria-label="Chavruta study level settings"
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
              >
                {CHAVRUTA_STUDY_LEVELS.map((levelId) => {
                  const meta = getChavrutaStudyLevelMeta(levelId, activeLang);
                  const selected = live.studyLevel === levelId;
                  return (
                    <button
                      key={levelId}
                      type="button"
                      data-testid={`chavruta-settings-level-btn-${levelId}`}
                      aria-pressed={selected}
                      onClick={() => live.setStudyLevel(levelId)}
                      className={`flex flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#e8bc62]/80 bg-amber-400/18 text-[#ffe8a6]'
                          : 'border-amber-200/15 bg-[#0A0D15]/75 text-amber-100/80 hover:border-amber-300/40 hover:bg-amber-400/10'
                      }`}
                    >
                      <span className="text-[11px] font-bold leading-tight">{meta.label}</span>
                      <span className="text-[9.5px] leading-snug text-amber-100/65">
                        {meta.description}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p
                data-testid="chavruta-level-verification-note"
                className="text-[9.5px] leading-snug text-emerald-200/80"
              >
                {getChavrutaLevelVerificationNote(activeLang)}
              </p>
            </div>

            <label className="flex h-8 max-w-full items-center gap-1.5 rounded-lg border border-amber-200/15 bg-[#0A0D15]/70 px-2 text-[10.5px] font-semibold text-amber-100/85 cursor-pointer shrink-0">
              <input
                type="checkbox"
                data-testid="chavruta-auto-open-sefaria-toggle"
                checked={autoOpenSefaria}
                onChange={(e) => toggleAutoOpenSefaria(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-400 cursor-pointer"
              />
              <span className="truncate">
                {activeLang === 'he'
                  ? 'פתיחה אוטומטית בספריא בגיבוי'
                  : activeLang === 'en'
                    ? 'Auto-open Sefaria fallback'
                    : 'სეფარიაში ავტომატური გახსნა'}
              </span>
            </label>

            <div
              data-testid="chavruta-avatar-mode-toggle"
              role="group"
              aria-label={
                activeLang === 'he'
                  ? 'מצב תצוגת דמות'
                  : activeLang === 'en'
                    ? 'Avatar renderer mode'
                    : 'ავატარის რეჟიმი'
              }
              className="flex h-8 items-center gap-0.5 rounded-lg border border-amber-200/20 bg-[#0A0D15] p-0.5 shrink-0"
            >
              <span className="px-1.5 text-[10px] font-semibold text-amber-100/70">
                {activeLang === 'he' ? 'דמות' : activeLang === 'en' ? 'Avatar' : 'ავატარი'}
              </span>
              {(['2d', '3d', 'kacuna'] as const).map((option) => {
                const selected = avatarMode === option;
                const label =
                  option === 'kacuna'
                    ? activeLang === 'he'
                      ? 'קצונה'
                      : activeLang === 'en'
                        ? 'Kacuna'
                        : 'კაცუნა'
                    : option.toUpperCase();
                return (
                  <button
                    key={option}
                    type="button"
                    data-testid={`chavruta-avatar-mode-${option}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectAvatarMode(option)}
                    className={`h-6 rounded-md px-2 text-[10px] font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? option === 'kacuna'
                          ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/55'
                          : 'bg-amber-400/25 text-amber-100 border border-amber-300/45'
                        : 'text-amber-100/60 hover:text-amber-100 border border-transparent'
                    }`}
                  >
                    {label}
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

          {/* Reuse existing session-only Gemini BYOK settings section */}
          <div className="border-t border-amber-200/12 pt-1.5">
            <button
              type="button"
              data-testid="chavruta-byok-toggle-btn"
              aria-expanded={showByokSettings}
              onClick={() => setShowByokSettings((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-[#0A0D15]/80 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-100 hover:border-amber-300/50 cursor-pointer"
            >
              <span>Gemini API Key (Optional Session BYOK)</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-amber-300 transition-transform ${showByokSettings ? 'rotate-180' : ''}`}
              />
            </button>
            {showByokSettings && (
              <div className="mt-1.5" data-testid="chavruta-byok-section">
                <GeminiSettingsSection isDark />
              </div>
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
                  {localizeRefDisplay(externalSefariaTarget.normalizedRef, 'ka')}
                </span>
                <span className="ml-1.5 text-[10px] text-sky-200/70">
                  {fallbackReason || 'შიდა სეფარიას ფანჯარა — ხავრუთა აქტიურია'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <SefariaInAppLink
                  sefariaRef={externalSefariaTarget.normalizedRef}
                  sourceUrl={externalSefariaTarget.sefariaUrl}
                  label="სეფარიაში გახსნა"
                  origin="chavruta-live"
                  externalAriaLabel="გარე საიტზე გახსნა (sefaria.org)"
                  externalTitle="გარე საიტზე გახსნა (sefaria.org)"
                  dataTestId="chavruta-open-sefaria-inapp"
                  externalDataTestId="chavruta-open-sefaria-link"
                  buttonClassName="min-h-0 h-7 rounded-md border border-sky-300/50 bg-sky-400/20 px-2 text-[10.5px] font-bold text-sky-50 hover:bg-sky-400/30 hover:no-underline"
                  externalClassName="min-h-0 h-7 w-7 border border-sky-300/30 bg-sky-400/10 text-sky-100 hover:bg-sky-400/25"
                  showPrimaryIcon={false}
                />
                <button
                  type="button"
                  aria-label="სეფარიას ზოლის დახურვა"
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

      {/* Compact single-row adaptive study level bar + ALWAYS-VISIBLE quick actions (Screen, Invite, Rooms) */}
      {!stageFullscreen && (
        <div
          data-testid="chavruta-level-quick-bar"
          role="group"
          aria-label="Chavruta study level and quick actions"
          className={`relative z-20 shrink-0 flex items-center gap-1.5 border-b border-amber-300/18 bg-[#0b1326]/95 px-2 min-w-0 max-w-full ${
            compactMobileSplit ? 'py-1' : 'py-1.5'
          }`}
        >
          <div ref={levelMenuRef} className="relative min-w-0 shrink-0">
            {(() => {
              const activeMeta = getChavrutaStudyLevelMeta(live.studyLevel, activeLang);
              return (
                <>
                  <button
                    type="button"
                    data-testid="chavruta-level-dropdown-trigger"
                    aria-haspopup="listbox"
                    aria-expanded={levelMenuOpen}
                    title={`${activeMeta.label} — ${activeMeta.description}`}
                    onClick={() => setLevelMenuOpen((v) => !v)}
                    className="chavruta-medallion-chip chavruta-medallion-chip-gold text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77]"
                  >
                    <span>{activeMeta.short}</span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 text-[#f3cb77] transition-transform duration-150 ${
                        levelMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {levelMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Study level"
                      data-testid="chavruta-level-dropdown-menu"
                      className="absolute left-0 top-full mt-1 z-[160] min-w-[104px] rounded-lg border border-[#f3cb77]/45 bg-[#0b1326]/98 p-1 shadow-[0_14px_30px_rgba(0,0,0,0.75)] backdrop-blur-md"
                    >
                      {CHAVRUTA_STUDY_LEVELS.map((levelId) => {
                        const meta = getChavrutaStudyLevelMeta(levelId, activeLang);
                        const selected = live.studyLevel === levelId;
                        return (
                          <button
                            key={levelId}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            aria-pressed={selected}
                            data-testid={`chavruta-level-btn-${levelId}`}
                            title={meta.label}
                            onClick={() => {
                              live.setStudyLevel(levelId);
                              setLevelMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#D4A44A]/25 text-[#ffe8a6]'
                                : 'text-amber-100/80 hover:bg-white/10 hover:text-amber-50'
                            }`}
                          >
                            <span>{meta.short}</span>
                            {selected && <Check className="h-3 w-3 shrink-0 text-[#f3cb77]" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <ChavrutaActionRail isRtl={activeLang === 'he'} ariaLabel="Chavruta quick actions">
            <button
              type="button"
              data-testid="chavruta-rail-kacuna-btn"
              aria-pressed={isKacunaMode}
              title={
                isKacunaMode
                  ? activeLang === 'he'
                    ? 'חזרה לרב אברהם'
                    : activeLang === 'en'
                      ? 'Return to Rabbi Avraham'
                      : 'რაბი ავრაჰამზე დაბრუნება'
                  : activeLang === 'he'
                    ? 'הפעלת חכם קצונה בחברותא לייב'
                    : activeLang === 'en'
                      ? 'Switch to Smart Kacuna in Chavruta Live'
                      : 'ჭკვიანი კაცუნას ჩართვა ხავრუთა ლაივში'
              }
              onClick={() => handleSelectAvatarMode(isKacunaMode ? '2d' : 'kacuna')}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77] ${
                isKacunaMode ? 'chavruta-medallion-chip-gold ring-1 ring-emerald-400/60' : ''
              }`}
            >
              <Sparkles
                className={`h-3 w-3 shrink-0 ${isKacunaMode ? 'text-emerald-300' : 'text-amber-300'}`}
              />
              <span>
                {activeLang === 'he' ? 'קצונה' : activeLang === 'en' ? 'Kacuna' : 'კაცუნა'}
              </span>
            </button>
            <button
              type="button"
              data-testid="chavruta-context-btn"
              aria-pressed={showContextDrawer}
              title={
                activeLang === 'ka'
                  ? 'ტექსტის ან ფაილის დამატება კონტექსტში'
                  : 'Attach reference text or file'
              }
              onClick={() => setShowContextDrawer(true)}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77] ${
                showContextDrawer || live.attachedSources.length > 0
                  ? 'chavruta-medallion-chip-gold'
                  : ''
              }`}
            >
              <FileText className="h-3 w-3 shrink-0 text-amber-300" />
              <span>{activeLang === 'ka' ? 'ტექსტი' : 'Context'}</span>
              {live.attachedSources.length > 0 && (
                <span className="tabular-nums text-[10px] text-[#ffe8a6]">
                  · {live.attachedSources.length}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="chavruta-visual-btn"
              aria-pressed={live.visualOpen}
              title={
                activeLang === 'ka'
                  ? 'რუკა, სქემა ან სურათების ჩვენება'
                  : 'Open visual studio (images, diagram, map)'
              }
              onClick={() => live.openVisualStudio()}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77] ${
                live.visualOpen || live.visualHistory.length > 0
                  ? 'chavruta-medallion-chip-gold'
                  : ''
              }`}
            >
              <ImageIcon className="h-3 w-3 shrink-0 text-amber-300" />
              <span>{activeLang === 'ka' ? 'ვიზუალი' : 'Visual'}</span>
              {live.visualHistory.length > 0 && (
                <span className="tabular-nums text-[10px] text-[#ffe8a6]">
                  · {live.visualHistory.length}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="chavruta-daf-sync-toggle"
              aria-pressed={live.dafSyncEnabled}
              title={
                live.dafSyncEnabled
                  ? activeLang === 'ka'
                    ? 'დაფთან ავტომატური გაყოლა ჩართულია'
                    : 'Auto-follow on daf is enabled'
                  : activeLang === 'ka'
                    ? 'დაფთან ავტომატური გაყოლა გამორთულია'
                    : 'Auto-follow on daf is paused'
              }
              onClick={() => live.setDafSyncEnabled(!live.dafSyncEnabled)}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-300 ${
                live.dafSyncEnabled ? 'chavruta-medallion-chip-emerald' : 'opacity-80'
              }`}
            >
              <Crosshair
                className={`h-3 w-3 shrink-0 ${
                  live.dafSyncEnabled ? 'text-emerald-300' : 'text-amber-100/55'
                }`}
              />
              <span>{activeLang === 'ka' ? 'დაფთან სინქი' : 'Sync'}</span>
            </button>
            <button
              type="button"
              data-testid="chavruta-live-screen-share-btn"
              aria-pressed={isLiveScreenSharing}
              title={
                isLiveScreenSharing
                  ? activeLang === 'ka'
                    ? 'ეკრანის გაზიარების გაჩერება'
                    : 'Stop screen sharing'
                  : activeLang === 'ka'
                    ? 'ეკრანის გაზიარება AI რაბისთან'
                    : 'Share screen with AI Rabbi'
              }
              onClick={() => void toggleLiveScreenShare()}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300 ${
                isLiveScreenSharing ? 'chavruta-medallion-chip-sky' : 'text-sky-100/90'
              }`}
            >
              {isLiveScreenSharing ? (
                <MonitorOff className="h-3 w-3 shrink-0 text-sky-200" />
              ) : (
                <MonitorUp className="h-3 w-3 shrink-0 text-sky-300" />
              )}
              <span>
                {isLiveScreenSharing
                  ? activeLang === 'ka'
                    ? 'გაჩერება'
                    : 'Stop'
                  : activeLang === 'ka'
                    ? 'ეკრანი'
                    : 'Screen'}
              </span>
            </button>
            <button
              type="button"
              data-testid="chavruta-invite-by-link-btn"
              title={
                groupRoom.inRoom && groupRoom.roomMeta?.inviteCode
                  ? 'მოწვევის ბმულის კოპირება'
                  : 'ახალი ოთახის შექმნა და ლინკით მოწვევა'
              }
              onClick={() => {
                const activeCode = groupRoom.inRoom ? groupRoom.roomMeta?.inviteCode : null;
                if (activeCode) {
                  void copyTextToClipboard(buildRoomInviteUrl(activeCode));
                  setQuickCopiedInvite(true);
                  window.setTimeout(() => setQuickCopiedInvite(false), 2200);
                  return;
                }
                setIsFloating(false);
                setGroupRoomInviteCode(null);
                setGroupRoomInitialSubMode('create');
                setGroupRoomInitialVisibility('private');
                setShowGroupRooms(true);
              }}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77] ${
                quickCopiedInvite ? 'chavruta-medallion-chip-emerald' : ''
              }`}
            >
              {quickCopiedInvite ? (
                <Check className="h-3 w-3 shrink-0 text-emerald-300" />
              ) : (
                <Link2 className="h-3 w-3 shrink-0 text-amber-300" />
              )}
              <span>
                {quickCopiedInvite
                  ? activeLang === 'ka'
                    ? 'დაკოპირდა'
                    : 'Copied'
                  : groupRoom.inRoom
                    ? activeLang === 'ka'
                      ? 'ლინკი'
                      : 'Link'
                    : activeLang === 'ka'
                      ? 'მოწვევა'
                      : 'Invite'}
              </span>
            </button>
            <button
              type="button"
              data-testid="chavruta-open-group-rooms-btn"
              aria-pressed={showGroupRooms}
              title="ჯგუფური ხავრუთას ოთახები (Zoom)"
              onClick={() => {
                setIsFloating(false);
                setGroupRoomInitialSubMode(undefined);
                setGroupRoomInitialVisibility(undefined);
                setShowGroupRooms((v) => !v);
              }}
              className={`chavruta-medallion-chip text-[10.5px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77] ${
                showGroupRooms || groupRoom.inRoom ? 'chavruta-medallion-chip-gold' : ''
              }`}
            >
              <Users className="h-3 w-3 shrink-0 text-amber-300" />
              <span>
                {groupRoom.inRoom
                  ? `ოთახი (${groupRoom.participants.length})`
                  : activeLang === 'ka'
                    ? 'ოთახები'
                    : 'Rooms'}
              </span>
            </button>
          </ChavrutaActionRail>
        </div>
      )}

      {!stageFullscreen && live.visualOffer && (
        <div
          data-testid="chavruta-visual-offer-bar"
          role="region"
          aria-label={activeLang === 'ka' ? 'ვიზუალური შეთავაზება' : 'Visual suggestion'}
          className="relative z-20 shrink-0 flex items-center justify-between gap-2 border-b border-amber-300/30 bg-[#141c2e]/95 px-2.5 py-1.5 text-[11px] text-amber-50"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate font-medium">
              {activeLang === 'ka'
                ? `გსურთ ნახოთ ${getVisualKindLabel(live.visualOffer.kind, activeLang)}: „${live.visualOffer.topic}“?`
                : `Show ${getVisualKindLabel(live.visualOffer.kind, activeLang)}: "${live.visualOffer.topic}"?`}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="chavruta-visual-offer-accept"
              onClick={() => void live.acceptVisualOffer()}
              className="inline-flex h-6 items-center rounded-md border border-amber-300/60 bg-[#D4A44A]/25 px-2 text-[10.5px] font-semibold text-[#ffe8a6] hover:bg-[#D4A44A]/40 cursor-pointer whitespace-nowrap"
            >
              {activeLang === 'ka' ? 'ჩვენება' : 'Show'}
            </button>
            <button
              type="button"
              data-testid="chavruta-visual-offer-dismiss"
              onClick={live.dismissVisualOffer}
              aria-label={activeLang === 'ka' ? 'დახურვა' : 'Dismiss'}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/15 text-amber-100/75 hover:bg-white/10 hover:text-amber-50 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {live.activeFocusLabel && (
        <div
          data-testid="chavruta-active-focus-bar"
          className="relative z-20 shrink-0 flex items-center justify-between gap-2 border-b border-amber-300/25 bg-[#12192b]/90 px-2.5 py-1 text-[10.5px] text-amber-100"
        >
          <span className="truncate">
            {activeLang === 'ka' ? 'ნაჩვენებია დაფზე:' : 'Showing on daf:'}{' '}
            <strong className="font-semibold text-[#ffe8a6]">{live.activeFocusLabel}</strong>
          </span>
          <button
            type="button"
            data-testid="chavruta-focus-return-btn"
            onClick={live.returnFromFocus}
            className="h-6 shrink-0 rounded-md border border-amber-300/40 bg-amber-400/15 px-2 text-[10.5px] font-semibold text-amber-100 hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
          >
            {activeLang === 'ka' ? 'დაბრუნება' : 'Return'}
          </button>
        </div>
      )}

      {isLiveScreenSharing && (
        <div
          data-testid="chavruta-live-screen-bar"
          className="relative z-20 shrink-0 flex items-center justify-between gap-2 border-b border-sky-400/35 bg-sky-950/55 px-2.5 py-1 text-[10.5px] text-sky-100"
        >
          <div className="flex min-w-0 items-center gap-2">
            <video
              ref={liveScreenVideoRef}
              muted
              playsInline
              autoPlay
              className="h-8 w-14 shrink-0 rounded border border-sky-300/40 bg-black object-contain"
            />
            <span className="truncate font-semibold">
              {activeLang === 'ka'
                ? 'ეკრანი გაზიარებულია რაბისთან (≤1 FPS)'
                : 'Sharing screen with Rabbi (≤1 FPS)'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const ok = captureLiveScreenNow(
                  'Here is the current shared screen frame the learner asked you to look at.'
                );
                setSnapshotNotice(
                  ok
                    ? activeLang === 'ka'
                      ? 'ეკრანის კადრი გაიგზავნა.'
                      : 'Screen frame sent.'
                    : activeLang === 'ka'
                      ? 'დაელოდეთ 1 წამს შემდეგ კადრამდე.'
                      : 'Wait 1s before next frame.'
                );
                window.setTimeout(() => setSnapshotNotice(null), 2200);
              }}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-sky-300/45 bg-sky-400/20 px-2 text-[10px] font-semibold text-sky-50 hover:bg-sky-400/30 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-3 w-3" />
              <span>{activeLang === 'ka' ? 'კადრი' : 'Send'}</span>
            </button>
            <button
              type="button"
              onClick={stopLiveScreenShare}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/25 px-2 text-[10px] font-semibold text-rose-100 hover:bg-rose-500/40 cursor-pointer whitespace-nowrap"
            >
              <MonitorOff className="h-3 w-3" />
              <span>{activeLang === 'ka' ? 'გაჩერება' : 'Stop'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Symmetrical Left Rail (8) · Double-Rim Sculpted Gold Stage Frame · Right Rail (8) */}
      <div
        data-testid="chavruta-controls-toolbar"
        className={`relative z-10 flex min-h-0 min-w-0 max-w-full flex-1 items-stretch overflow-hidden ${
          stageFullscreen
            ? 'p-0'
            : compactMobileSplit
              ? 'flex-col gap-0 p-0'
              : isNarrowPane
                ? 'gap-1.5 px-1.5 pt-2 pb-4'
                : 'gap-2 px-2.5 pt-2.5 pb-4'
        }`}
      >
        {!compactMobileSplit && leftRailEl}

        {mode === 'live' ? (
          <div
            style={{ contain: 'layout style paint', isolation: 'isolate' }}
            className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
              stageFullscreen || compactMobileSplit ? '' : 'chavruta-stage-outer'
            }`}
          >
            <div
              className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
                stageFullscreen || compactMobileSplit ? 'px-1.5 pt-1' : 'chavruta-stage-inner p-[4px]'
              }`}
            >
              {/* Top dark navy sculpted band with glowing gold — • — indicator (exact mockup) */}
              {!stageFullscreen && !compactMobileSplit && (
                <div
                  aria-hidden="true"
                  className="relative z-20 flex h-8 shrink-0 items-center justify-center gap-2 rounded-t-[24px] bg-[linear-gradient(180deg,#080f1f_0%,#050914_100%)] border-b border-amber-200/15"
                >
                  <span className="h-[3px] w-9 rounded-full bg-gradient-to-r from-[#8f6722] via-[#ffda7b] to-[#ffeeb8] shadow-[0_0_10px_rgba(255,214,110,0.82)]" />
                  <span className="h-2 w-2 rounded-full bg-[#ffe8a6] shadow-[0_0_12px_rgba(255,222,125,0.98)]" />
                  <span className="h-[3px] w-9 rounded-full bg-gradient-to-l from-[#8f6722] via-[#ffda7b] to-[#ffeeb8] shadow-[0_0_10px_rgba(255,214,110,0.82)]" />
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

              {/* Avatar keeps full flex-1 priority — min-h-0 inside compact mobile 45% vertical split */}
              <div
                className={`flex min-w-0 flex-1 flex-col ${
                  compactMobileSplit ? 'min-h-0' : 'min-h-[340px]'
                }`}
              >
                {isKacunaMode ? (
                  <SmartKacunaEmbeddedStage
                    active={open && isKacunaMode}
                    sessionRunning={kacunaSessionActive}
                    compact={!isWide}
                    lang={kacunaLang}
                    onStageClick={
                      stageFullscreen ? () => setIsStageHovered((v) => !v) : undefined
                    }
                    expandOverlay={stageFullscreen ? expandedFloatingDockEl : undefined}
                  />
                ) : avatarMode === '3d' ? (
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
                        frameless={true}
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
                          frameless={true}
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
                    frameless={true}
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
                    className="mx-2 mb-1 flex items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-[#151A28]/95 px-2 py-1 text-[10px] text-amber-100/85"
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

                {/* Compact Live Synced-Word Indicator (always visible across PDF & HTML modes) */}
                {liveSyncWord && (
                  <div
                    data-testid="chavruta-live-sync-word"
                    role="status"
                    aria-live="polite"
                    className="pointer-events-none mx-2 mb-1 flex shrink-0 min-w-0 max-w-full items-center gap-2 rounded-full border border-[#f5cf78]/55 bg-[#070d1a]/92 px-2.5 py-1 text-[11px] shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ffcf5d] shadow-[0_0_8px_rgba(255,207,93,0.9)]"
                    />
                    <span
                      dir="auto"
                      className="shrink-0 font-bold text-[#ffe599] tracking-wide"
                    >
                      {liveSyncWord.word}
                    </span>
                    {liveSyncWord.sentence && !isNarrowPane && (
                      <span
                        dir="auto"
                        className="min-w-0 flex-1 truncate text-[10px] text-amber-100/65"
                      >
                        {liveSyncWord.sentence}
                      </span>
                    )}
                  </div>
                )}

                {/* Compact Status / Reconnect / Snapshot / Verification Notice Strip */}
                {!stageFullscreen &&
                  (live.errorMessage ||
                    live.connectionStatus === 'go_away' ||
                    live.connectionStatus === 'idle_timeout' ||
                    live.showThinkingHint ||
                    (live.workStage !== 'idle' && live.workStage !== 'completed') ||
                    live.lastSourceVerification ||
                    live.statusMessage ||
                    snapshotNotice) && (
                    <div
                      className={`mx-2 mb-1 shrink-0 min-w-0 max-w-full flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2 py-0.5 text-[10.5px] ${
                        live.errorMessage
                          ? 'border-rose-400/40 bg-rose-950/50 text-rose-200'
                          : live.connectionStatus === 'go_away' ||
                              live.connectionStatus === 'idle_timeout'
                            ? 'border-amber-400/45 bg-amber-950/50 text-amber-100'
                            : 'border-amber-200/18 bg-[#141928]/70 text-amber-100/80'
                      }`}
                    >
                      <span dir="auto" className="min-w-0 leading-tight truncate flex items-center gap-1.5">
                        {live.workStage !== 'idle' &&
                          live.workStage !== 'completed' &&
                          getChavrutaWorkStageLabel(live.workStage, activeLang) && (
                            <span
                              className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                                live.workStage === 'failed'
                                  ? 'bg-rose-500/20 text-rose-200'
                                  : live.workStage === 'streaming'
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : 'bg-amber-400/20 text-amber-200'
                              }`}
                            >
                              {getChavrutaWorkStageLabel(live.workStage, activeLang)}
                            </span>
                          )}
                        <span className="truncate">
                          {snapshotNotice || live.errorMessage || live.statusMessage}
                        </span>
                        {!snapshotNotice && live.connectionStatus === 'connected' && (
                          <span className="shrink-0 text-[9.5px] text-amber-200/60 tabular-nums">
                            Idle {live.idleSecondsLeft}s
                          </span>
                        )}
                        {!snapshotNotice &&
                          live.connectionStatus === 'go_away' &&
                          live.goAwaySecondsLeft !== null && (
                            <span className="shrink-0 text-[9.5px] font-bold text-amber-300 tabular-nums">
                              ({live.goAwaySecondsLeft}s)
                            </span>
                          )}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {live.lastSourceVerification && (
                          <span
                            title={
                              [
                                live.lastSourceVerification.ref,
                                live.lastSourceVerification.versionTitle,
                                live.lastSourceVerification.reason,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            }
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${
                              live.lastSourceVerification.verificationStatus === 'verified'
                                ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200'
                                : live.lastSourceVerification.verificationStatus === 'partially_verified'
                                  ? 'border-amber-400/40 bg-amber-950/50 text-amber-200'
                                  : 'border-rose-400/40 bg-rose-950/50 text-rose-200'
                            }`}
                          >
                            <span>
                              {live.lastSourceVerification.verificationStatus === 'verified'
                                ? 'დადასტურებული'
                                : live.lastSourceVerification.verificationStatus === 'partially_verified'
                                  ? 'ნაწილობრივ დადასტურებული'
                                  : 'დაუდასტურებელი'}
                            </span>
                            {live.lastSourceVerification.url && live.lastSourceVerification.ref && (
                              <SefariaInAppLink
                                sefariaRef={live.lastSourceVerification.ref}
                                sourceUrl={live.lastSourceVerification.url}
                                label={localizeRefDisplay(live.lastSourceVerification.ref, 'ka')}
                                origin="chavruta-live"
                                externalAriaLabel="გარე საიტზე გახსნა (sefaria.org)"
                                externalTitle="გარე საიტზე გახსნა (sefaria.org)"
                                showPrimaryIcon={false}
                                buttonClassName="min-h-0 text-[9.5px] text-current underline decoration-dotted hover:text-white truncate max-w-[110px]"
                                externalClassName="min-h-0 min-w-0 p-0.5 text-current hover:bg-transparent hover:text-white"
                              />
                            )}
                          </span>
                        )}
                        {(live.connectionStatus === 'go_away' ||
                          live.connectionStatus === 'idle_timeout' ||
                          live.connectionStatus === 'error') && (
                          <button
                            type="button"
                            onClick={() => void live.connect()}
                            className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-amber-300/50 bg-amber-400/20 px-2 text-[10px] font-bold text-amber-100 hover:bg-amber-400/30 cursor-pointer"
                          >
                            <RefreshCw className="h-2.5 w-2.5" />
                            <span>ხელახლა დაკავშირება</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
              </div>

              {showTranscript && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute inset-x-2 z-30 flex flex-col gap-1.5 min-w-0 max-w-full ${
                    stageFullscreen
                      ? 'bottom-24 max-h-[55%]'
                      : compactMobileSplit
                        ? 'bottom-1.5 max-h-[92%]'
                        : 'bottom-[60px] max-h-[60%]'
                  }`}
                >
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {transcriptDrawerEl}
                  </div>
                  {!compactMobileSplit && (
                    <div className="shrink-0 rounded-full border border-amber-300/35 bg-[#070c18]/92 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md">
                      {composerEl}
                    </div>
                  )}
                </div>
              )}
            </div>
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

        {compactMobileSplit ? (
          <footer
            data-testid="chavruta-mobile-split-footer"
            className="relative z-20 shrink-0 space-y-1 border-t border-[#e8bc62]/30 bg-[#080e1d]/96 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
          >
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => void handleConnectClick()}
                disabled={effectiveBusyConnecting}
                aria-label={effectiveConnected ? 'End' : 'Start'}
                className={`chavruta-medallion !flex-row h-9 gap-1 px-1.5 text-[11px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 disabled:opacity-55 ${
                  effectiveConnected ? 'chavruta-medallion-crimson' : 'chavruta-medallion-emerald'
                }`}
              >
                {effectiveConnected ? (
                  <PhoneOff className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Phone className="h-3.5 w-3.5 shrink-0 fill-white text-white" />
                )}
                <span>{effectiveConnected ? 'End' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={handleInterruptAction}
                disabled={!effectiveSpeaking}
                aria-label={isKacunaMode ? 'Interrupt Smart Kacuna' : 'Interrupt Rabbi Avraham'}
                className="chavruta-medallion chavruta-medallion-gold-edge !flex-row h-9 gap-1 px-1.5 text-[11px] font-bold text-[#ffeaad] disabled:opacity-55 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85"
              >
                <Square className="h-3 w-3 shrink-0 rounded-[1.5px] fill-[#ffe29e] text-[#ffe29e]" />
                <span>Stop</span>
              </button>
              <button
                type="button"
                onClick={handleMicToggleAction}
                aria-label={effectiveMicActive ? 'Mute microphone' : 'Unmute microphone'}
                aria-pressed={effectiveMicActive}
                className={`chavruta-medallion !flex-row h-9 gap-1 px-1.5 text-[11px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
                  effectiveMicActive ? 'chavruta-medallion-gold' : ''
                }`}
              >
                {effectiveMicActive ? (
                  <Mic className="h-3.5 w-3.5 shrink-0 text-[#ffe08a]" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 shrink-0 text-[#f5f3ec]" />
                )}
                <span>{effectiveMicActive ? 'Live' : 'Mic'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                aria-label="Toggle transcript"
                aria-pressed={showTranscript}
                className={`chavruta-medallion !flex-row h-9 gap-1 px-1.5 text-[11px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffe29e]/85 ${
                  showTranscript ? 'chavruta-medallion-gold' : ''
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                <span>Text</span>
              </button>
            </div>
            {composerEl}
          </footer>
        ) : (
          rightRailEl
        )}
      </div>
      </div>

      {showGroupRooms && !groupRoomFullWidth && (
        <div className="absolute inset-0 z-40 flex flex-col bg-[#060911]/98 p-1.5">
          <ChavrutaGroupRoomWorkspace
            open={showGroupRooms}
            onClose={() => {
              setGroupRoomFullWidth(false);
              setGroupRoomInitialSubMode(undefined);
              setGroupRoomInitialVisibility(undefined);
              setShowGroupRooms(false);
            }}
            room={groupRoom}
            passageContext={passageContext}
            getPdfCanvas={getPdfCanvas}
            uiLang={activeLang}
            initialInviteCode={groupRoomInviteCode}
            initialSubMode={groupRoomInitialSubMode}
            initialVisibility={groupRoomInitialVisibility}
            onRequestDafJump={handleRemoteDafJump}
            onFullWidthChange={setGroupRoomFullWidth}
            mobilePanelMode={groupRoomMobileMode}
            onMobilePanelModeChange={setGroupRoomMobileMode}
          />
        </div>
      )}

      {showGroupRooms &&
        groupRoomFullWidth &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[420] flex flex-col bg-[#05080f]/98 p-2 sm:p-3">
            <ChavrutaGroupRoomWorkspace
              open={showGroupRooms}
              onClose={() => {
                setGroupRoomFullWidth(false);
                setGroupRoomMobileMode('half');
                setGroupRoomInitialSubMode(undefined);
                setGroupRoomInitialVisibility(undefined);
                setShowGroupRooms(false);
              }}
              room={groupRoom}
              passageContext={passageContext}
              getPdfCanvas={getPdfCanvas}
              uiLang={activeLang}
              initialInviteCode={groupRoomInviteCode}
              initialSubMode={groupRoomInitialSubMode}
              initialVisibility={groupRoomInitialVisibility}
              onRequestDafJump={handleRemoteDafJump}
              onFullWidthChange={setGroupRoomFullWidth}
              mobilePanelMode={groupRoomMobileMode}
              onMobilePanelModeChange={setGroupRoomMobileMode}
            />
          </div>,
          document.body
        )}
      <ChavrutaContextDrawer
        open={showContextDrawer}
        onClose={() => setShowContextDrawer(false)}
        lang={activeLang}
        folioLabel={passageContext.folioLabel}
        topicContext={formatPassageContextText(passageContext)}
        sources={live.attachedSources}
        onAddSource={live.addContextSource}
        onToggleSource={live.toggleContextSource}
        onToggleSaveLocally={live.toggleSaveSourceLocally}
        onRemoveSource={live.removeContextSource}
        onOpenGeminiSettings={() => {
          setShowContextDrawer(false);
          setShowSettings(true);
        }}
      />
      <ChavrutaVisualStudio
        open={live.visualOpen}
        onClose={live.closeVisualStudio}
        lang={activeLang}
        folioLabel={passageContext.folioLabel}
        history={live.visualHistory}
        activeArtifact={live.activeVisual}
        loading={live.visualLoading}
        errorMessage={live.visualError}
        onSelectArtifact={live.selectVisualArtifact}
        onGenerate={(kind, prompt, topic) => {
          void live.generateVisual(kind, prompt, topic);
        }}
      />
    </aside>
  );
};
