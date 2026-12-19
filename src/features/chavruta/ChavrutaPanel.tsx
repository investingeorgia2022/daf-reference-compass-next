import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText,
  Camera,
  Check,
  Copy,
  Download,
  HardDrive,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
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
import { useGeminiLiveChavruta } from './useGeminiLiveChavruta';

export interface ChavrutaPanelProps {
  open: boolean;
  isWide: boolean;
  onToggleWide: () => void;
  onClose: () => void;
  passageContext: ChavrutaPassageContext;
  getPdfCanvas: () => HTMLCanvasElement | null;
}

export const ChavrutaPanel: React.FC<ChavrutaPanelProps> = ({
  open,
  isWide,
  onToggleWide,
  onClose,
  passageContext,
  getPdfCanvas,
}) => {
  const [mode, setMode] = useState<ChavrutaMode>('live');
  const [showSettings, setShowSettings] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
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

  const live = useGeminiLiveChavruta();

  const companionBundle = useMemo(
    () => buildCompanionModeBundle(passageContext),
    [passageContext]
  );

  useEffect(() => {
    if (!open || !showSettings) return;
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
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [live.transcript.length, showTranscript]);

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

  return (
    <aside
      data-testid="chavruta-ai-panel"
      aria-label="Chavruta AI Rabbi"
      className="flex h-full max-h-[calc(100dvh-76px)] min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-amber-300/30 bg-[#0D111B]/95 text-amber-50 shadow-[0_18px_48px_rgba(0,0,0,0.58)] backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      {/* Header */}
      <header className="shrink-0 border-b border-amber-300/18 bg-[#121726]/90 px-3.5 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-serif text-base font-bold tracking-wide text-amber-200 truncate">
                Chavruta • חברותא
              </span>
              <span className="text-[11px] font-medium text-amber-100/60 truncate">
                Rabbi Avraham
              </span>
            </div>
            <div
              data-testid="chavruta-disclaimer-badge"
              className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-semibold leading-tight text-amber-200/95"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
              <span className="truncate">{CHAVRUTA_DISCLAIMER_BADGE}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Chavruta settings"
              aria-pressed={showSettings}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                showSettings
                  ? 'border-amber-300/70 bg-amber-400/20 text-amber-200'
                  : 'border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-white/10'
              }`}
              title="Voice & offline video settings"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleWide}
              aria-label={isWide ? 'Switch to compact view' : 'Switch to wide view'}
              className="hidden md:flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-white/10 transition-colors cursor-pointer"
              title={isWide ? 'Compact split view' : 'Wide split view'}
            >
              {isWide ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Chavruta panel"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200/18 bg-white/5 text-amber-100/80 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="Chavruta modes"
          className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl border border-amber-200/15 bg-[#0A0D15] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'live'}
            onClick={() => setMode('live')}
            className={`min-h-[38px] rounded-lg px-2.5 text-xs font-bold transition-all cursor-pointer ${
              mode === 'live'
                ? 'bg-gradient-to-b from-amber-400/25 to-amber-600/20 text-amber-100 border border-amber-300/45 shadow-sm'
                : 'text-amber-100/65 hover:text-amber-100 border border-transparent'
            }`}
          >
            Live Mode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'companion'}
            onClick={() => setMode('companion')}
            className={`min-h-[38px] rounded-lg px-2.5 text-xs font-bold transition-all cursor-pointer ${
              mode === 'companion'
                ? 'bg-gradient-to-b from-amber-400/25 to-amber-600/20 text-amber-100 border border-amber-300/45 shadow-sm'
                : 'text-amber-100/65 hover:text-amber-100 border border-transparent'
            }`}
          >
            Companion Mode (Zero-API)
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {/* Settings Drawer (voice + model + offline video cache) */}
        {showSettings && (
          <section
            data-testid="chavruta-settings-drawer"
            className="rounded-xl border border-amber-300/25 bg-[#151A28]/95 p-3 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] font-semibold text-amber-100/80">
                <span>Voice</span>
                <select
                  value={live.voiceName}
                  onChange={(e) => live.setVoiceName(e.target.value as ChavrutaVoiceName)}
                  aria-label="Rabbi voice"
                  className="min-h-[38px] w-full rounded-xl border border-amber-200/20 bg-[#0A0D15] px-2.5 text-xs text-amber-50 focus:border-amber-300/60 focus:outline-none"
                >
                  {CHAVRUTA_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.tone}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[11px] font-semibold text-amber-100/80">
                <span>Live Model</span>
                <select
                  value={live.modelName}
                  onChange={(e) => live.setModelName(e.target.value)}
                  aria-label="Gemini Live model"
                  className="min-h-[38px] w-full rounded-xl border border-amber-200/20 bg-[#0A0D15] px-2.5 text-xs text-amber-50 focus:border-amber-300/60 focus:outline-none"
                >
                  {CHAVRUTA_LIVE_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Isolated Rabbi Media Offline Cache Controls */}
            <div
              data-testid="rabbi-cache-controls"
              className="border-t border-amber-200/15 pt-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-bold text-amber-200">
                  <HardDrive className="h-3.5 w-3.5 text-amber-400" />
                  <span>Offline Rabbi Videos</span>
                </span>
                <span
                  data-testid="rabbi-cache-status"
                  className="rounded-md border border-amber-300/25 bg-[#0A0D15] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-amber-100 tabular-nums"
                >
                  {cacheStatus.cachedCount}/{cacheStatus.totalCount}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="rabbi-cache-save-btn"
                  disabled={cacheBusy || !cacheStatus.supported}
                  onClick={() => void handleDownloadRabbiCache()}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-2.5 text-[11px] font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-45 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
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
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-2.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/22 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Clear rabbi video cache</span>
                </button>
              </div>

              <p className="text-[10.5px] leading-snug text-amber-100/60">
                Stored separately in <code className="font-mono text-amber-200/80">daf-rabbi-media-v1</code>. Clearing removes only rabbi videos — your offline PDFs and Perush Chavruta data stay untouched.
              </p>

              {cacheError && (
                <p
                  data-testid="rabbi-cache-error"
                  className="rounded-lg border border-rose-400/35 bg-rose-950/40 px-2.5 py-1.5 text-[10.5px] text-rose-200"
                >
                  {cacheError}
                </p>
              )}
            </div>
          </section>
        )}

        {/* Active Passage Context Card (shared by both Live & Companion modes) */}
        <section className="rounded-xl border border-amber-300/20 bg-[#141928]/80 px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpenText className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-bold text-amber-200 truncate">
                {passageContext.folioLabel}
              </span>
              {passageContext.dafMarkHe && (
                <span dir="rtl" className="font-serif text-xs text-amber-100/70 shrink-0">
                  {passageContext.dafMarkHe}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium text-amber-100/55 shrink-0">
              {passageContext.marginalia.length} marginalia
            </span>
          </div>

          {(passageContext.selectedHotspotWord || passageContext.selectedLineTextHe) && (
            <p
              dir="auto"
              className="font-serif text-xs leading-relaxed text-amber-50/90 line-clamp-2"
            >
              {passageContext.selectedHotspotWord
                ? `${passageContext.selectedHotspotWord} — `
                : ''}
              {passageContext.selectedLineTextHe}
            </p>
          )}
        </section>

        {mode === 'live' ? (
          <>
            {/* Living Rabbi Stage */}
            <RabbiAvatarStage
              state={live.rabbiState}
              audioLevel={live.audioLevel}
              isLive={isConnected}
              compact={!isWide}
              panelOpen={open}
            />

            {/* Status / GoAway / Idle Timeout / Error Strip */}
            {(live.errorMessage ||
              live.connectionStatus === 'go_away' ||
              live.connectionStatus === 'idle_timeout' ||
              live.statusMessage) && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                  live.errorMessage
                    ? 'border-rose-400/40 bg-rose-950/50 text-rose-200'
                    : live.connectionStatus === 'go_away' ||
                        live.connectionStatus === 'idle_timeout'
                      ? 'border-amber-400/45 bg-amber-950/50 text-amber-100'
                      : 'border-amber-200/18 bg-[#141928]/70 text-amber-100/80'
                }`}
              >
                <span dir="auto" className="min-w-0 leading-snug">
                  {live.errorMessage || live.statusMessage}
                  {live.connectionStatus === 'connected' && (
                    <span className="ml-2 text-[10.5px] text-amber-200/60 tabular-nums">
                      Idle {live.idleSecondsLeft}s
                    </span>
                  )}
                  {live.connectionStatus === 'go_away' &&
                    live.goAwaySecondsLeft !== null && (
                      <span className="ml-2 text-[10.5px] font-bold text-amber-300 tabular-nums">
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
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-amber-300/50 bg-amber-400/20 px-2.5 text-[11px] font-bold text-amber-100 hover:bg-amber-400/30 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reconnect</span>
                  </button>
                )}
              </div>
            )}

            {/* Context Binding Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleStudyPassage()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300/45 bg-gradient-to-b from-amber-500/25 to-amber-700/20 px-3 text-xs font-bold text-amber-100 hover:from-amber-500/35 hover:to-amber-700/30 transition-colors cursor-pointer"
              >
                <BookOpenText className="h-4 w-4 text-amber-300 shrink-0" />
                <span>Study This Passage</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSendSnapshot()}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-200/25 bg-white/5 px-3 text-xs font-bold text-amber-50 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Camera className="h-4 w-4 text-amber-300 shrink-0" />
                <span>Send Page Snapshot</span>
              </button>
            </div>

            {snapshotNotice && (
              <div className="text-center text-[11px] font-medium text-amber-200/85">
                {snapshotNotice}
              </div>
            )}

            {/* Collapsible Rolling Transcript Drawer */}
            {showTranscript && (
              <section
                data-testid="chavruta-transcript-drawer"
                className="max-h-[210px] overflow-y-auto rounded-xl border border-amber-200/18 bg-[#090C14] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-amber-200/10">
                  <span className="text-[11px] font-bold text-amber-200/80">
                    Session Transcript
                  </span>
                  {live.transcript.length > 0 && (
                    <button
                      type="button"
                      onClick={live.clearTranscript}
                      className="text-[10.5px] font-semibold text-amber-100/55 hover:text-amber-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {live.transcript.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-amber-100/45">
                    Spoken and typed turns will appear here live.
                  </p>
                ) : (
                  live.transcript.map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-lg px-2.5 py-1.5 text-xs leading-relaxed ${
                        entry.role === 'rabbi'
                          ? 'border border-amber-300/20 bg-amber-500/10 text-amber-50'
                          : entry.role === 'user'
                            ? 'border border-sky-300/20 bg-sky-500/10 text-sky-50'
                            : 'border border-amber-200/10 bg-white/5 text-amber-100/70 text-[11px]'
                      }`}
                    >
                      <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider opacity-65">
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
            )}
          </>
        ) : (
          /* Companion Mode (Zero-API) */
          <section
            data-testid="chavruta-companion-mode"
            className="space-y-3"
          >
            <div className="rounded-xl border border-amber-300/20 bg-[#141928]/85 p-3 space-y-2 text-xs text-amber-100/85 leading-relaxed">
              <div className="font-bold text-amber-200">
                Use with Gemini Live Screen Share — Zero API Key
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-amber-100/75">
                <li>Tap Copy Bundle below to grab the active folio, marginalia, and Rabbi Avraham prompt.</li>
                <li>Open Gemini mobile or desktop app and start Live Screen Share on this page.</li>
                <li>Paste the bundle once and begin learning together by voice.</li>
              </ol>
            </div>

            <button
              type="button"
              data-testid="chavruta-copy-bundle-btn"
              onClick={() => void handleCopyCompanion()}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300/60 bg-gradient-to-b from-amber-400 to-amber-500 px-4 text-xs font-black text-stone-950 shadow-md hover:from-amber-300 hover:to-amber-400 transition-all cursor-pointer"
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

            <div className="rounded-xl border border-amber-200/18 bg-[#090C14] p-3">
              <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-200/60">
                Bundle Preview
              </div>
              <pre
                dir="auto"
                className="max-h-[260px] overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11.5px] leading-relaxed text-amber-50/85"
              >
                {companionBundle}
              </pre>
            </div>
          </section>
        )}
      </div>

      {/* Bottom Live Control Deck */}
      {mode === 'live' && (
        <footer className="shrink-0 border-t border-amber-300/18 bg-[#121726]/95 px-3 py-2.5 space-y-2">
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => void handleConnectClick()}
              disabled={isBusyConnecting}
              className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                isConnected
                  ? 'border-rose-400/45 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                  : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
              }`}
            >
              {isConnected ? (
                <>
                  <PhoneOff className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">End</span>
                </>
              ) : (
                <>
                  <Phone className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">
                    {isBusyConnecting ? '…' : 'Start'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void live.toggleMic()}
              aria-label={live.isMicActive ? 'Mute microphone' : 'Unmute microphone'}
              aria-pressed={live.isMicActive}
              className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                live.isMicActive
                  ? 'border-amber-300/70 bg-amber-400/25 text-amber-100'
                  : 'border-amber-200/20 bg-white/5 text-amber-100/85 hover:bg-white/10'
              }`}
            >
              {live.isMicActive ? (
                <>
                  <Mic className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">Live</span>
                </>
              ) : (
                <>
                  <MicOff className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">Mic</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={live.interruptRabbi}
              disabled={!live.isRabbiSpeaking}
              aria-label="Interrupt Rabbi Avraham"
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-orange-300/35 bg-orange-500/15 text-[11px] font-bold text-orange-100 hover:bg-orange-500/25 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 shrink-0 fill-current" />
              <span className="hidden sm:inline">Stop</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              aria-label="Toggle transcript"
              aria-pressed={showTranscript}
              className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                showTranscript
                  ? 'border-amber-300/65 bg-amber-400/20 text-amber-100'
                  : 'border-amber-200/20 bg-white/5 text-amber-100/85 hover:bg-white/10'
              }`}
            >
              <MessageSquareText className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Text</span>
            </button>
          </div>

          <form onSubmit={(e) => void handleSendText(e)} className="flex items-center gap-1.5">
            <input
              type="text"
              dir="auto"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Ask Rabbi Avraham in Hebrew, English, or Georgian…"
              aria-label="Message Rabbi Avraham"
              className="min-h-[44px] flex-1 min-w-0 rounded-xl border border-amber-200/20 bg-[#0A0D15] px-3 text-xs text-amber-50 placeholder:text-amber-100/40 focus:border-amber-300/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draftText.trim()}
              aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/50 bg-amber-400/90 text-stone-950 hover:bg-amber-300 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </footer>
      )}
    </aside>
  );
};
