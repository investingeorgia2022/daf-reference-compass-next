import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Info,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Phone,
  PhoneOff,
  RefreshCw,
  Send,
  Settings2,
  Square,
  Trash2,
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

const AUTO_OPEN_SEFARIA_STORAGE_KEY = 'chavruta-auto-open-sefaria-v1';
const SEFARIA_DRAWER_STATUS_EVENT = 'talmud-sefaria-drawer-status';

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

export type ChavrutaNavigateResult = boolean | 'pending' | 'fallback' | void;

export interface ChavrutaPanelProps {
  open: boolean;
  isWide: boolean;
  onToggleWide: () => void;
  onClose: () => void;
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
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [isNarrowPane, setIsNarrowPane] = useState(false);
  const panelRootRef = useRef<HTMLElement | null>(null);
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
    if (!open || typeof ResizeObserver === 'undefined') return;
    const el = panelRootRef.current;
    if (!el) return;
    let rafId: number | null = null;
    let pendingWidth: number | undefined;
    const commitMeasure = () => {
      rafId = null;
      const width = pendingWidth ?? el.getBoundingClientRect().width;
      pendingWidth = undefined;
      if (width > 0) {
        const nextNarrow = width < 430;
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
  }, [open]);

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
    if (!isNarrowPane && showOverflowMenu) {
      setShowOverflowMenu(false);
    }
  }, [isNarrowPane, showOverflowMenu]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (!showOverflowMenu && !showDisclaimer && !isWide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showOverflowMenu) {
        setShowOverflowMenu(false);
      } else if (showDisclaimer) {
        setShowDisclaimer(false);
      } else if (isWide) {
        onToggleWide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, showOverflowMenu, showDisclaimer, isWide, onToggleWide]);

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
      // Fallback for non-secure preview contexts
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

  const modeTabsEl = (
    <div
      role="tablist"
      aria-label="Chavruta modes"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-amber-200/15 bg-[#0A0D15] p-0.5"
    >
      <button
        type="button"
        role="tab"
        aria-label="Live Mode"
        aria-selected={mode === 'live'}
        onClick={() => setMode('live')}
        className={`rounded px-2 py-0.5 text-xs font-bold leading-tight transition-colors cursor-pointer ${
          mode === 'live'
            ? 'bg-amber-400/25 text-amber-100 border border-amber-300/45'
            : 'text-amber-100/60 hover:text-amber-100 border border-transparent'
        }`}
      >
        Live
      </button>
      <button
        type="button"
        role="tab"
        aria-label="Companion Mode (Zero-API)"
        aria-selected={mode === 'companion'}
        onClick={() => setMode('companion')}
        className={`rounded px-2 py-0.5 text-xs font-bold leading-tight transition-colors cursor-pointer ${
          mode === 'companion'
            ? 'bg-amber-400/25 text-amber-100 border border-amber-300/45'
            : 'text-amber-100/60 hover:text-amber-100 border border-transparent'
        }`}
      >
        Comp
      </button>
    </div>
  );

  const dafBadgeEl = (
    <span
      data-testid="chavruta-daf-badge"
      className="inline-flex max-w-[110px] min-w-0 shrink-0 items-center rounded-md border border-amber-300/22 bg-[#0A0D15]/80 px-2 py-1 text-xs font-bold leading-none text-amber-200 truncate"
      title={`${passageContext.folioLabel}${passageContext.dafMarkHe ? ` • ${passageContext.dafMarkHe}` : ''}`}
    >
      <span className="truncate">{passageContext.folioLabel}</span>
    </span>
  );

  const secondaryLiveActionsEl =
    mode === 'live' ? (
      <>
        <button
          type="button"
          onClick={() => void handleStudyPassage()}
          aria-label="Study This Passage"
          title="Study This Passage"
          className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-amber-300/45 bg-gradient-to-b from-amber-500/25 to-amber-700/20 px-2 py-1 text-xs font-bold leading-none text-amber-100 hover:from-amber-500/35 hover:to-amber-700/30 transition-colors cursor-pointer"
        >
          <BookOpenText className="h-3 w-3 text-amber-300 shrink-0" />
          <span>Study</span>
        </button>

        <button
          type="button"
          onClick={() => void handleSendSnapshot()}
          aria-label="Send Page Snapshot"
          title="Send Page Snapshot"
          className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-amber-200/25 bg-white/5 px-2 py-1 text-xs font-bold leading-none text-amber-50 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Camera className="h-3 w-3 text-amber-300 shrink-0" />
          <span>Snap</span>
        </button>

        <button
          type="button"
          onClick={() => setShowTranscript((v) => !v)}
          aria-label="Toggle transcript"
          aria-pressed={showTranscript}
          title="Toggle session transcript"
          className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold leading-none transition-colors cursor-pointer ${
            showTranscript
              ? 'border-amber-300/65 bg-amber-400/20 text-amber-100'
              : 'border-amber-200/20 bg-white/5 text-amber-100/85 hover:bg-white/10'
          }`}
        >
          <MessageSquareText className="h-3 w-3 shrink-0" />
          <span>Text</span>
        </button>
      </>
    ) : null;

  const cacheBtnEl = (
    <button
      type="button"
      onClick={() => setShowSettings((v) => !v)}
      aria-label="Offline video cache controls"
      title="Open voice, model & offline rabbi video cache controls"
      className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold leading-none tabular-nums transition-colors cursor-pointer ${
        showSettings
          ? 'border-amber-300/65 bg-amber-400/20 text-amber-100'
          : 'border-amber-200/18 bg-white/5 text-amber-100/75 hover:bg-white/10'
      }`}
    >
      <HardDrive className="h-3 w-3 shrink-0 text-amber-300" />
      <span>
        {cacheStatus.cachedCount}/{cacheStatus.totalCount}
      </span>
    </button>
  );

  const rtlToggleEl = hasPassageLine ? (
    <button
      type="button"
      data-testid="chavruta-toggle-rtl-line"
      aria-label="Toggle active Hebrew line"
      aria-expanded={showPassageLine}
      title="Show or hide active Hebrew/Aramaic line"
      onClick={() => setShowPassageLine((v) => !v)}
      className={`inline-flex shrink-0 items-center justify-center rounded-md border px-2 py-1 text-xs font-bold leading-none transition-colors cursor-pointer ${
        showPassageLine
          ? 'border-amber-300/65 bg-amber-400/20 text-amber-100'
          : 'border-amber-200/18 bg-white/5 text-amber-100/70 hover:bg-white/10'
      }`}
    >
      <span dir="rtl" className="font-serif leading-none">
        שורה
      </span>
    </button>
  ) : null;

  const settingsBtnEl = (
    <button
      type="button"
      onClick={() => setShowSettings((v) => !v)}
      aria-label="Chavruta settings"
      aria-pressed={showSettings}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
        showSettings
          ? 'border-amber-300/70 bg-amber-400/20 text-amber-200'
          : 'border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-white/10'
      }`}
      title="Voice & offline video settings"
    >
      <Settings2 className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <aside
      ref={panelRootRef}
      data-testid="chavruta-ai-panel"
      aria-label="Chavruta AI Rabbi"
      data-stage-expanded="false"
      data-pane-narrow={isNarrowPane ? 'true' : 'false'}
      className={`flex h-full max-h-[calc(100dvh-76px)] min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden overflow-x-clip rounded-2xl border border-amber-300/30 bg-[#0D111B] text-amber-50 pb-[env(safe-area-inset-bottom)] ${
        isWide ? 'shadow-lg' : 'shadow-[0_12px_28px_rgba(0,0,0,0.48)]'
      }`}
    >
      {/* Unified Compact Non-Scrolling Header & Controls Toolbar */}
      <header className="relative shrink-0 min-w-0 max-w-full overflow-x-clip border-b border-amber-300/18 bg-[#111624] px-2 py-1">
        <div
          data-testid="chavruta-controls-toolbar"
          className="flex flex-wrap items-center gap-1 min-w-0 max-w-full overflow-x-clip text-xs"
        >
          {/* Brand + Active Language + Compact Disclaimer Info Icon */}
          <div className="flex min-w-0 shrink-0 items-center gap-1">
            <span className="hidden 2xl:inline font-serif text-xs font-bold tracking-wide text-amber-200">
              Chavruta
            </span>
            <span
              data-testid="chavruta-active-lang"
              className="shrink-0 rounded border border-amber-300/30 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200/90 leading-none"
              title={`Active study language: ${activeLang.toUpperCase()}`}
            >
              {activeLang.toUpperCase()}
            </span>
            <button
              type="button"
              data-testid="chavruta-disclaimer-badge"
              aria-label={CHAVRUTA_DISCLAIMER_BADGE}
              aria-expanded={showDisclaimer}
              title={CHAVRUTA_DISCLAIMER_BADGE}
              onClick={() => setShowDisclaimer((v) => !v)}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                showDisclaimer
                  ? 'border-amber-300/60 bg-amber-400/20 text-amber-200'
                  : 'border-amber-300/25 bg-amber-500/10 text-amber-200/80 hover:bg-amber-400/20'
              }`}
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span className="sr-only">{CHAVRUTA_DISCLAIMER_BADGE}</span>
            </button>
          </div>

          {!isNarrowPane && (
            <>
              {modeTabsEl}
              {dafBadgeEl}
            </>
          )}

          {/* Core Live Action Controls (always visible even when pane is narrowed) */}
          {mode === 'live' && (
            <>
              <button
                type="button"
                onClick={() => void handleConnectClick()}
                disabled={isBusyConnecting}
                className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold leading-none transition-colors cursor-pointer disabled:opacity-50 ${
                  isConnected
                    ? 'border-rose-400/45 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                    : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                }`}
              >
                {isConnected ? (
                  <>
                    <PhoneOff className="h-3 w-3 shrink-0" />
                    <span>End</span>
                  </>
                ) : (
                  <>
                    <Phone className="h-3 w-3 shrink-0" />
                    <span>{isBusyConnecting ? '…' : 'Start'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void live.toggleMic()}
                aria-label={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
                aria-pressed={live.isMicActive}
                title={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
                className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold leading-none transition-colors cursor-pointer ${
                  live.isMicActive
                    ? 'border-amber-300/70 bg-amber-400/25 text-amber-100'
                    : 'border-amber-200/20 bg-white/5 text-amber-100/85 hover:bg-white/10'
                }`}
              >
                {live.isMicActive ? (
                  <>
                    <Mic className="h-3 w-3 shrink-0" />
                    <span>Live</span>
                  </>
                ) : (
                  <>
                    <MicOff className="h-3 w-3 shrink-0" />
                    <span>Mic</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={live.interruptRabbi}
                disabled={!live.isRabbiSpeaking}
                aria-label="Interrupt Rabbi Avraham"
                title="Stop / Interrupt Rabbi Avraham"
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-orange-300/35 bg-orange-500/15 px-2 py-1 text-xs font-bold leading-none text-orange-100 hover:bg-orange-500/25 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 shrink-0 fill-current" />
                <span>Stop</span>
              </button>
            </>
          )}

          {!isNarrowPane && (
            <>
              {secondaryLiveActionsEl}
              {cacheBtnEl}
              {rtlToggleEl}
            </>
          )}

          {/* Right-aligned Window Controls */}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {!isNarrowPane && settingsBtnEl}
            <button
              type="button"
              onClick={onToggleWide}
              aria-label={isWide ? 'Switch to compact view' : 'Switch to wide view'}
              className="hidden md:flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-white/10 transition-colors cursor-pointer"
              title={isWide ? 'Compact split view' : 'Wide split view'}
            >
              {isWide ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            {isNarrowPane && (
              <button
                type="button"
                data-testid="chavruta-toolbar-more-btn"
                aria-label="More Chavruta controls"
                aria-expanded={showOverflowMenu}
                aria-controls="chavruta-toolbar-overflow-menu"
                title="More controls"
                onClick={() => setShowOverflowMenu((v) => !v)}
                className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-bold leading-none transition-colors cursor-pointer ${
                  showOverflowMenu
                    ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
                    : 'border-amber-200/22 bg-white/5 text-amber-100/85 hover:bg-white/10'
                }`}
              >
                <MoreHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span>More</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Chavruta panel"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Overflow menu for secondary controls when pane is dragged narrow */}
        {isNarrowPane && showOverflowMenu && (
          <div
            id="chavruta-toolbar-overflow-menu"
            data-testid="chavruta-toolbar-overflow-menu"
            className="mt-1 flex flex-wrap items-center gap-1 min-w-0 max-w-full overflow-x-clip rounded-lg border border-amber-300/22 bg-[#0B0F1A] p-1.5"
          >
            {modeTabsEl}
            {dafBadgeEl}
            {secondaryLiveActionsEl}
            {cacheBtnEl}
            {rtlToggleEl}
            {settingsBtnEl}
          </div>
        )}

        {showDisclaimer && (
          <div
            role="note"
            className="mt-1 flex min-w-0 max-w-full items-center justify-between gap-2 rounded-md border border-amber-400/30 bg-amber-500/12 px-2 py-1 text-[10px] font-semibold text-amber-200"
          >
            <span className="min-w-0 break-words">{CHAVRUTA_DISCLAIMER_BADGE}</span>
            <button
              type="button"
              aria-label="Dismiss disclaimer"
              onClick={() => setShowDisclaimer(false)}
              className="shrink-0 text-amber-200/70 hover:text-amber-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </header>

      {/* Non-scrolling Settings & Offline Video Cache Drawer */}
      {showSettings && (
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
          </div>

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
                {cacheBusy && cacheProgressText
                  ? cacheProgressText
                  : 'Save rabbi videos offline'}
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

      {/* Compact Synced Indicator / Collapsible RTL Line / Fallback Sefaria Action */}
      {(live.syncedRefLabel ||
        (hasPassageLine && showPassageLine) ||
        externalSefariaTarget) && (
        <div className="shrink-0 min-w-0 max-w-full overflow-x-clip flex flex-wrap items-center gap-1.5 border-b border-amber-300/12 bg-[#141928]/70 px-2 py-1">
          {live.syncedRefLabel && (
            <span
              data-testid="chavruta-synced-indicator"
              className="inline-flex max-w-full min-w-0 shrink-0 items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 truncate"
              title={`Synced to ${live.syncedRefLabel}`}
            >
              <Check className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">Synced to {live.syncedRefLabel}</span>
            </span>
          )}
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

      {mode === 'live' ? (
        <>
          {/* Enlarged Flex-Grow Rabbi Video Stage (isolated repaint boundary) */}
          <div
            style={{ contain: 'layout style paint', isolation: 'isolate' }}
            className={`flex min-h-0 min-w-0 max-w-full flex-col overflow-x-clip px-1.5 ${
              showTranscript
                ? 'flex-[3] min-h-[200px] pt-1.5 pb-1'
                : 'flex-1 min-h-[340px] py-1.5'
            }`}
          >
            <RabbiAvatarStage
              state={live.rabbiState}
              audioLevel={0}
              subscribeAudioLevel={live.subscribeAudioLevel}
              isLive={isConnected}
              compact={!isWide}
              panelOpen={open}
              fillHeight={true}
              expanded={false}
              onToggleExpand={onToggleWide}
            />

            {/* Compact Status / Reconnect / Snapshot Notice Strip */}
            {(live.errorMessage ||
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

          {/* Scroll-isolated Transcript / History Area (only takes space when toggled open) */}
          {showTranscript && (
            <div className="min-h-[110px] min-w-0 max-w-full flex-[2] overflow-hidden px-1.5 pb-1.5">
              <section
                data-testid="chavruta-transcript-drawer"
                className="h-full min-h-0 overflow-y-auto overflow-x-clip rounded-xl border border-amber-200/18 bg-[#090C14] p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-amber-200/10">
                  <span className="text-[10.5px] font-bold text-amber-200/80">
                    Session Transcript
                  </span>
                  {live.transcript.length > 0 && (
                    <button
                      type="button"
                      onClick={live.clearTranscript}
                      className="text-[10px] font-semibold text-amber-100/55 hover:text-amber-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {live.transcript.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-amber-100/45">
                    Spoken and typed turns will appear here live.
                  </p>
                ) : (
                  live.transcript.map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-lg px-2 py-1 text-xs leading-snug ${
                        entry.role === 'rabbi'
                          ? 'border border-amber-300/20 bg-amber-500/10 text-amber-50'
                          : entry.role === 'user'
                            ? 'border border-sky-300/20 bg-sky-500/10 text-sky-50'
                            : 'border border-amber-200/10 bg-white/5 text-amber-100/70 text-[10.5px]'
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
            </div>
          )}

          {/* Compact Bottom Text Composer */}
          <footer className="shrink-0 min-w-0 max-w-full overflow-x-clip border-t border-amber-300/18 bg-[#121726]/95 px-2 py-1">
            <form onSubmit={(e) => void handleSendText(e)} className="flex min-w-0 items-center gap-1.5">
              <input
                type="text"
                dir="auto"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Ask Rabbi Avraham in Hebrew, English, or Georgian…"
                aria-label="Message Rabbi Avraham"
                className="min-h-[32px] flex-1 min-w-0 rounded-lg border border-amber-200/20 bg-[#0A0D15] px-2.5 text-xs text-amber-50 placeholder:text-amber-100/40 focus:border-amber-300/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draftText.trim()}
                aria-label="Send message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/50 bg-amber-400/90 text-stone-950 hover:bg-amber-300 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </footer>
        </>
      ) : (
        /* Companion Mode (Zero-API) — Copy button fixed above scroll-isolated bundle preview */
        <section
          data-testid="chavruta-companion-mode"
          className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-2 px-2.5 py-2 overflow-hidden overflow-x-clip"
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
    </aside>
  );
};
