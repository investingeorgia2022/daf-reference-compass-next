// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Gauge,
  Languages,
  ListMusic,
  Loader2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  SEFARIA_CLOUD_VOICES,
  SEFARIA_TTS_SPEEDS,
  SefariaAudioEngineMode,
  SefariaAudioQuality,
  SefariaAudioSettings,
  SefariaAudioSourceChoice,
  SefariaTtsReadingMode,
  SefariaVoiceGenderPref,
} from '../utils/sefariaAudioStorage';
import { localizeRefKa } from '../utils/sefariaGeorgianCatalog';
import { SefariaTtsPassage, SefariaTtsSnapshot } from '../utils/sefariaTtsEngine';

export interface ContextualAudioAnchor {
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  passage: SefariaTtsPassage;
  hasSelection: boolean;
}

/** 5-bar glowing cyan waveform icon matching the reference design */
export const SefariaWaveformIcon: React.FC<{ className?: string; animated?: boolean }> = ({
  className = 'w-5 h-5',
  animated = false,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="3"
      y="9.5"
      width="2.2"
      height="5"
      rx="1.1"
      fill="#C69E4B"
      className={animated ? 'animate-pulse' : ''}
    />
    <rect
      x="7"
      y="6.5"
      width="2.2"
      height="11"
      rx="1.1"
      fill="#DFC27C"
      className={animated ? 'animate-pulse' : ''}
    />
    <rect
      x="11"
      y="3.5"
      width="2.2"
      height="17"
      rx="1.1"
      fill="#A5F3FC"
      className={animated ? 'animate-pulse' : ''}
    />
    <rect
      x="15"
      y="6.5"
      width="2.2"
      height="11"
      rx="1.1"
      fill="#DFC27C"
      className={animated ? 'animate-pulse' : ''}
    />
    <rect
      x="19"
      y="9.5"
      width="2.2"
      height="5"
      rx="1.1"
      fill="#C69E4B"
      className={animated ? 'animate-pulse' : ''}
    />
  </svg>
);

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface ContextualButtonProps {
  anchor: ContextualAudioAnchor | null;
  onPlaySelection: (anchor: ContextualAudioAnchor) => void;
  onPlayFullPassage: (anchor: ContextualAudioAnchor) => void;
  onDismiss: () => void;
}

export const SefariaContextualAudioButton: React.FC<ContextualButtonProps> = ({
  anchor,
  onPlaySelection,
  onPlayFullPassage,
  onDismiss,
}) => {
  const [showModeChoice, setShowModeChoice] = useState(false);

  useEffect(() => {
    setShowModeChoice(false);
  }, [anchor?.passage.id, anchor?.passage.selectedExcerpt]);

  if (!anchor) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth || 390 : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight || 844 : 844;
  const pillHalfW = 124;
  const centerX = anchor.rect.left + anchor.rect.width / 2;
  const clampedCenterX = Math.max(pillHalfW + 10, Math.min(vw - pillHalfW - 10, centerX));

  // Place above selection if there is room below sticky header (~74px); otherwise flip cleanly below
  const placeBelow = anchor.rect.top < 126;
  const topPx = placeBelow
    ? Math.min(vh - 140, anchor.rect.bottom + 12)
    : Math.max(72, anchor.rect.top - 58);

  const pointerOffsetPx = Math.max(
    -84,
    Math.min(84, centerX - clampedCenterX),
  );

  return (
    <div
      role="dialog"
      aria-label="აუდიო კითხვის გაშვება"
      data-sefaria-audio-trigger="true"
      style={{
        left: `${clampedCenterX}px`,
        top: `${topPx}px`,
        transform: 'translateX(-50%)',
      }}
      className="fixed z-50 flex flex-col items-center pointer-events-auto"
    >
      {/* Pointer caret when positioned below selection */}
      {placeBelow && (
        <div
          aria-hidden="true"
          style={{ transform: `translateX(${pointerOffsetPx}px)` }}
          className="w-3 h-3 -mb-1.5 rotate-45 bg-[#0A1E47] border-l border-t border-amber-400/80 shadow-[0_0_8px_rgba(232,190,90,0.65)]"
        />
      )}

      <div
        style={{
          background: 'linear-gradient(180deg, rgba(10,30,71,0.96) 0%, rgba(4,16,44,0.98) 100%)',
          boxShadow:
            '0 0 22px rgba(212,164,74,0.48), 0 10px 26px rgba(2,6,23,0.72), inset 0 1px 1px rgba(228,207,163,0.38)',
        }}
        className="relative flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-2xl border border-amber-400/80 backdrop-blur-xl text-white"
      >
        <button
          type="button"
          onClick={() => onPlaySelection(anchor)}
          className="flex items-center gap-2.5 cursor-pointer group focus:outline-none"
        >
          <SefariaWaveformIcon className="w-5 h-5 shrink-0 drop-shadow-[0_0_8px_rgba(232,190,90,0.9)]" />
          <span className="text-xs sm:text-sm font-semibold whitespace-nowrap tracking-tight text-white">
            აუდიო კითხვა
          </span>
          <span
            style={{
              background:
                'radial-gradient(circle at 35% 30%, #C69E4B 0%, #B88624 55%, #07295E 100%)',
              boxShadow:
                '0 0 14px rgba(232,190,90,0.75), inset 0 1px 2px rgba(224,242,254,0.85)',
            }}
            className="w-8 h-8 rounded-full border border-amber-300/90 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 group-active:scale-95"
          >
            <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
          </span>
        </button>

        {anchor.hasSelection && (
          <button
            type="button"
            aria-label="კითხვის მასშტაბის არჩევა"
            aria-expanded={showModeChoice}
            onClick={() => setShowModeChoice((v) => !v)}
            className="w-7 h-7 rounded-full flex items-center justify-center text-amber-200 hover:bg-amber-400/15 cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="დახურვა"
          className="w-7 h-7 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Optional compact choice: Selected passage vs Complete section/passage */}
      {showModeChoice && anchor.hasSelection && (
        <div
          style={{
            background: 'rgba(5, 17, 45, 0.97)',
            boxShadow: '0 8px 24px rgba(2,6,23,0.75), 0 0 16px rgba(212,164,74,0.35)',
          }}
          className="mt-1.5 rounded-xl border border-amber-400/60 p-1.5 flex items-center gap-1.5 text-[11px] text-white backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={() => onPlaySelection(anchor)}
            className="min-h-[32px] px-2.5 rounded-lg bg-amber-600/25 border border-amber-400/50 hover:bg-amber-600/40 font-semibold cursor-pointer whitespace-nowrap"
          >
            მონიშნული მონაკვეთი
          </button>
          <button
            type="button"
            onClick={() => onPlayFullPassage(anchor)}
            className="min-h-[32px] px-2.5 rounded-lg bg-white/5 border border-white/15 hover:bg-white/15 font-semibold cursor-pointer whitespace-nowrap"
          >
            მთლიანი მონაკვეთი
          </button>
        </div>
      )}

      {/* Pointer caret when positioned above selection */}
      {!placeBelow && (
        <div
          aria-hidden="true"
          style={{ transform: `translateX(${pointerOffsetPx}px)` }}
          className="w-3 h-3 -mt-1.5 rotate-45 bg-[#04102C] border-r border-b border-amber-400/80 shadow-[0_0_8px_rgba(232,190,90,0.65)]"
        />
      )}
    </div>
  );
};

interface SefariaAudioPlayerProps {
  snapshot: SefariaTtsSnapshot;
  audioSettings: SefariaAudioSettings;
  onUpdateAudioSettings: (patch: Partial<SefariaAudioSettings>) => void;
  isCurrentBookmarked: boolean;
  onToggleCurrentBookmark: () => void;
  onTranslatePassageKa?: (passage: SefariaTtsPassage) => Promise<void>;
  onRequestPrevSection?: () => void;
  onRequestNextSection?: () => void;
  canPrevSection?: boolean;
  canNextSection?: boolean;
  bottomOffsetPx?: number;
  anchorPaneRect?: { left: number; top: number; bottom: number; width: number } | null;
  // Engine actions
  onTogglePlayPause: () => void;
  onSeekToTime: (sec: number) => void;
  onSeekBy: (deltaSec: number) => void;
  onPrevPassage: () => void;
  onNextPassage: () => void;
  onJumpToPassage: (index: number) => void;
  onChangeSpeed: (speed: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onChangeReadingMode: (mode: SefariaTtsReadingMode) => void;
  onChangeSourceChoice: (choice: SefariaAudioSourceChoice) => void;
  onRetry: () => void;
  onFallbackLocal: () => void;
  onMinimize: () => void;
  onExpand: () => void;
  onClose: () => void;
}

type PlayerDrawerTab = null | 'passages' | 'translation' | 'settings';

export const SefariaAudioPlayer: React.FC<SefariaAudioPlayerProps> = ({
  snapshot,
  audioSettings,
  onUpdateAudioSettings,
  isCurrentBookmarked,
  onToggleCurrentBookmark,
  onTranslatePassageKa,
  onRequestPrevSection,
  onRequestNextSection,
  canPrevSection = false,
  canNextSection = false,
  bottomOffsetPx = 94,
  anchorPaneRect = null,
  onTogglePlayPause,
  onSeekToTime,
  onSeekBy,
  onPrevPassage,
  onNextPassage,
  onJumpToPassage,
  onChangeSpeed,
  onChangeVolume,
  onToggleMute,
  onChangeReadingMode,
  onChangeSourceChoice,
  onRetry,
  onFallbackLocal,
  onMinimize,
  onExpand,
  onClose,
}) => {
  const [activeDrawer, setActiveDrawer] = useState<PlayerDrawerTab>(null);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [translatingAudioRef, setTranslatingAudioRef] = useState(false);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!speedMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setSpeedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [speedMenuOpen]);

  useEffect(() => {
    if (!snapshot.isOpen) {
      setActiveDrawer(null);
      setSpeedMenuOpen(false);
    }
  }, [snapshot.isOpen]);

  const currentPassage = snapshot.currentPassage;

  const localizedSubtitle = useMemo(() => {
    if (!currentPassage) return '';
    const refInfo = localizeRefKa(currentPassage.ref);
    const title = currentPassage.bookTitleKa || refInfo.titleKa;
    const loc = currentPassage.labelKa || refInfo.locationKa;
    return loc && loc !== title ? `${title} · ${loc}` : title;
  }, [currentPassage]);

  if (!snapshot.isOpen) return null;

  const progressPct =
    snapshot.durationSec > 0
      ? Math.min(100, Math.max(0, (snapshot.currentTimeSec / snapshot.durationSec) * 100))
      : 0;

  const isPlaying = snapshot.status === 'playing';
  const isLoading = snapshot.status === 'loading';

  const hasAnchorPane = Boolean(anchorPaneRect && anchorPaneRect.width >= 200);
  const renderInPortal = (node: React.ReactElement) =>
    typeof document !== 'undefined' ? createPortal(node, document.body) : node;

  // =========================================================================
  // MINIMIZED FLOATING MINI-PLAYER (Strictly ABOVE bottom nav bar / Sefaria drawer)
  // =========================================================================
  if (snapshot.isMinimized) {
    return renderInPortal(
      <aside
        aria-label="მინი აუდიო დამკვრელი"
        data-sefaria-audio-mini="true"
        data-chavruta-anchored={hasAnchorPane ? 'true' : undefined}
        style={
          hasAnchorPane && anchorPaneRect
            ? {
                left: `${anchorPaneRect.left}px`,
                width: `${anchorPaneRect.width}px`,
                right: 'auto',
                bottom: `${Math.max(10, bottomOffsetPx)}px`,
              }
            : {
                bottom: `${Math.max(12, bottomOffsetPx)}px`,
              }
        }
        className={`fixed z-[420] pointer-events-none ${
          hasAnchorPane ? 'px-1.5' : 'inset-x-0 px-2.5 sm:px-4'
        }`}
      >
        <div
          style={{
            background:
              'linear-gradient(180deg, rgba(8,26,66,0.95) 0%, rgba(3,10,28,0.97) 100%)',
            boxShadow:
              '0 0 22px rgba(212,164,74,0.4), 0 8px 24px rgba(2,6,23,0.75), inset 0 1px 1px rgba(228,207,163,0.3)',
          }}
          className="pointer-events-auto max-w-[540px] mx-auto rounded-2xl border border-amber-400/75 backdrop-blur-xl text-white overflow-hidden"
        >
          <div className="flex items-center gap-2.5 px-3 py-2">
            {/* Golden Waveform Orb (tapping expands player) */}
            <button
              type="button"
              onClick={onExpand}
              aria-label="აუდიო დამკვრელის გაშლა"
              style={{
                background: 'radial-gradient(circle at 35% 25%, #163C7A 0%, #05112E 75%)',
                boxShadow:
                  '0 0 12px rgba(198,158,75,0.5), 0 0 14px rgba(232,190,90,0.3)',
              }}
              className="w-10 h-10 rounded-full border-[1.5px] border-amber-300/95 flex items-center justify-center shrink-0 cursor-pointer hover:scale-105 transition-transform"
            >
              <SefariaWaveformIcon className="w-5 h-5" animated={isPlaying} />
            </button>

            <button
              type="button"
              onClick={onExpand}
              className="flex-1 min-w-0 text-left cursor-pointer"
            >
              <div className="text-xs font-bold text-white truncate">
                {localizedSubtitle || 'აუდიო კითხვა'}
              </div>
              <div className="text-[11px] text-amber-200/90 tabular-nums flex items-center gap-1.5">
                <span>
                  {isLoading
                    ? 'იტვირთება...'
                    : isPlaying
                      ? 'მიმდინარეობს კითხვა'
                      : snapshot.status === 'error'
                        ? 'შეცდომა'
                        : 'დაპაუზებულია'}
                </span>
                <span>·</span>
                <span>
                  {formatAudioTime(snapshot.currentTimeSec)} /{' '}
                  {formatAudioTime(snapshot.durationSec)}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'პაუზა' : 'დაკვრა'}
              style={{
                background:
                  'radial-gradient(circle at 35% 25%, #C69E4B 0%, #B88624 55%, #062152 100%)',
                boxShadow: '0 0 12px rgba(232,190,90,0.6)',
              }}
              className="w-10 h-10 rounded-full border border-amber-300 flex items-center justify-center shrink-0 cursor-pointer hover:scale-105 active:scale-95 transition-transform"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 text-white fill-white" />
              ) : (
                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onExpand}
              aria-label="გაშლა"
              className="w-9 h-9 rounded-full flex items-center justify-center text-amber-200 hover:bg-white/10 cursor-pointer shrink-0"
            >
              <ChevronUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="აუდიო დამკვრელის დახურვა"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Slim neon progress line */}
          <div className="h-[3px] w-full bg-slate-800/90">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-amber-300 transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </aside>
    );
  }

  // =========================================================================
  // EXPANDED PREMIUM FLOATING AUDIO PLAYER (Matches Reference Image)
  // =========================================================================
  const effectiveVolume = snapshot.muted ? 0 : snapshot.volume;
  const readingModeLabels: Array<{ id: SefariaTtsReadingMode; label: string }> = [
    { id: 'selected', label: 'მონიშნული ტექსტი' },
    { id: 'paragraph', label: 'მიმდინარე მონაკვეთი' },
    { id: 'chapter', label: 'სრული თავი' },
    { id: 'continuous', label: 'უწყვეტი კითხვა' },
  ];

  const sourceChoices: Array<{
    id: SefariaAudioSourceChoice;
    label: string;
    available: boolean;
  }> = [
    {
      id: 'original',
      label: 'ორიგინალი (ებრაული)',
      available: Boolean(currentPassage?.hebrewText?.trim()),
    },
    {
      id: 'ka',
      label: 'ქართული თარგმანი',
      available: Boolean(currentPassage?.georgianText?.trim()),
    },
    {
      id: 'en',
      label: 'ინგლისური ტექსტი',
      available: Boolean(currentPassage?.englishText?.trim()),
    },
  ];

  const safeBottomPx = Math.max(10, Math.round(bottomOffsetPx));

  return renderInPortal(
    <aside
      role="region"
      aria-label="აუდიო დამკვრელი"
      data-sefaria-audio-player="true"
      data-chavruta-anchored={hasAnchorPane ? 'true' : undefined}
      style={
        hasAnchorPane && anchorPaneRect
          ? {
              left: `${anchorPaneRect.left}px`,
              width: `${anchorPaneRect.width}px`,
              right: 'auto',
              bottom: `${safeBottomPx}px`,
            }
          : { bottom: `${safeBottomPx}px` }
      }
      className={`fixed z-[420] pointer-events-none ${
        hasAnchorPane ? 'px-1.5' : 'inset-x-0 px-2 sm:px-4'
      }`}
    >
      <div className="pointer-events-auto relative max-w-[560px] mx-auto pt-4">
        {/* TOP-LEFT FLOATING GOLDEN ORB WITH GLOWING CYAN WAVEFORM */}
        <div
          style={{
            background: 'radial-gradient(circle at 35% 25%, #163A76 0%, #061230 75%, #020816 100%)',
            boxShadow:
              '0 0 18px rgba(198,158,75,0.52), 0 0 24px rgba(232,190,90,0.34), inset 0 1px 3px rgba(228,207,163,0.55)',
          }}
          className="absolute left-3 sm:left-4 top-0 z-30 w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[2px] border-amber-300/95 flex items-center justify-center pointer-events-none"
        >
          <SefariaWaveformIcon
            className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow-[0_0_10px_rgba(232,190,90,0.9)]"
            animated={isPlaying}
          />
        </div>

        {/* TOP-RIGHT FLOATING CIRCULAR CLOSE BUTTON */}
        <button
          type="button"
          onClick={onClose}
          aria-label="აუდიო დამკვრელის დახურვა"
          style={{
            background: 'radial-gradient(circle at 35% 30%, #102B5E 0%, #040E27 80%)',
            boxShadow:
              '0 0 16px rgba(232,190,90,0.45), inset 0 1px 2px rgba(228,207,163,0.45)',
          }}
          className="absolute right-2.5 sm:right-3.5 top-1 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-amber-400/85 text-white flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X className="w-5 h-5" />
        </button>

        {/* MAIN DARK NAVY GLASS CARD */}
        <div
          style={{
            background:
              'linear-gradient(180deg, rgba(10,30,74,0.96) 0%, rgba(5,16,44,0.97) 52%, rgba(2,7,20,0.99) 100%)',
            boxShadow:
              '0 0 28px rgba(212,164,74,0.42), 0 -4px 32px rgba(2,6,23,0.85), inset 0 1px 2px rgba(228,207,163,0.28)',
          }}
          className="relative rounded-[24px] border-[1.5px] border-amber-400/80 backdrop-blur-2xl text-white overflow-visible"
        >
          {/* Header Collar Strip */}
          <div
            style={{
              background:
                'linear-gradient(90deg, rgba(13,42,98,0.86) 0%, rgba(18,52,118,0.72) 55%, rgba(7,22,58,0.86) 100%)',
            }}
            className="flex items-center justify-between gap-2 pl-[68px] sm:pl-[78px] pr-[54px] sm:pr-[60px] py-2.5 rounded-t-[22px] border-b border-amber-400/30"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                  აუდიო კითხვა
                </h2>
                {snapshot.activeProvider !== 'none' && (
                  <span className="hidden min-[400px]:inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-[10px] font-semibold text-amber-200 shrink-0">
                    {snapshot.activeProvider === 'cloud-gemini' ? 'AI ხმა' : 'მოწყობილობა'}
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-200/90 truncate">
                {localizedSubtitle || 'აირჩიეთ მონაკვეთი'}
              </p>
            </div>

            <button
              type="button"
              onClick={onMinimize}
              aria-label="მინიმიზაცია"
              title="მინიმიზაცია"
              className="w-9 h-9 rounded-full border border-amber-400/35 bg-white/5 hover:bg-amber-400/15 text-amber-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

          <div
            style={{
              maxHeight: `calc(100dvh - ${safeBottomPx + 148}px)`,
            }}
            className="px-3.5 sm:px-5 pt-3 pb-3.5 space-y-3 overflow-y-auto overscroll-contain"
          >
            {/* Optional Error / Status Notice */}
            {snapshot.error ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-400/50 bg-rose-950/55 px-3 py-2 text-xs text-rose-100 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <span className="leading-snug">{snapshot.error.messageKa}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {snapshot.error.canRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="min-h-[30px] px-2.5 rounded-lg bg-amber-600/25 border border-amber-400/50 hover:bg-amber-600/40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>ხელახლა ცდა</span>
                    </button>
                  )}
                  {snapshot.error.canFallbackLocal && (
                    <button
                      type="button"
                      onClick={onFallbackLocal}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white/10 border border-white/25 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                    >
                      მოწყობილობის ხმით
                    </button>
                  )}
                </div>
              </div>
            ) : snapshot.statusHintKa ? (
              <div className="rounded-lg bg-amber-600/10 border border-amber-400/30 px-2.5 py-1 text-[11px] text-amber-200 text-center">
                {snapshot.statusHintKa}
              </div>
            ) : null}

            {/* Interactive Progress Bar + Timestamps */}
            <div className="space-y-1.5">
              <div className="relative h-6 flex items-center">
                {/* Track Background */}
                <div className="w-full h-1.5 rounded-full bg-slate-600/45 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-300 shadow-[0_0_10px_rgba(232,190,90,0.8)]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {/* Luminous Thumb Indicator */}
                <div
                  aria-hidden="true"
                  style={{ left: `calc(${progressPct}% - 7px)` }}
                  className="pointer-events-none absolute w-3.5 h-3.5 rounded-full bg-amber-300 border border-white shadow-[0_0_12px_rgba(232,190,90,0.95)]"
                />
                {/* Accessible Interactive Range Input */}
                <input
                  type="range"
                  aria-label="დაკვრის პროგრესი"
                  min={0}
                  max={Math.max(1, snapshot.durationSec || 1)}
                  step={0.1}
                  value={Math.min(Math.max(1, snapshot.durationSec || 1), snapshot.currentTimeSec)}
                  onChange={(e) => onSeekToTime(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between text-xs font-medium text-slate-200 tabular-nums">
                <span>{formatAudioTime(snapshot.currentTimeSec)}</span>
                <span>
                  {snapshot.durationSec > 0
                    ? `${snapshot.durationIsEstimated ? '~' : ''}${formatAudioTime(snapshot.durationSec)}`
                    : '--:--'}
                </span>
              </div>
            </div>

            {/* Main Playback Controls (Matches Reference Layout & Clean Mobile Wrap) */}
            <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-1">
              {/* Speed Pill with Popover */}
              <div ref={speedMenuRef} className="relative order-2 min-[420px]:order-1">
                <button
                  type="button"
                  aria-label="კითხვის სიჩქარე"
                  aria-expanded={speedMenuOpen}
                  onClick={() => setSpeedMenuOpen((v) => !v)}
                  className="min-h-[38px] px-2.5 rounded-full border border-amber-400/50 bg-[#0A1F4D]/85 hover:bg-[#102B64] text-xs font-semibold tabular-nums inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Gauge className="w-3.5 h-3.5 text-amber-300" />
                  <span>{snapshot.speed.toFixed(snapshot.speed % 1 === 0 ? 1 : 2).replace(/0$/, '')}x</span>
                  <ChevronDown className="w-3 h-3 text-amber-200" />
                </button>

                {speedMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="სიჩქარის არჩევა"
                    style={{
                      background: 'rgba(6, 18, 48, 0.98)',
                      boxShadow: '0 8px 28px rgba(2,6,23,0.85), 0 0 18px rgba(212,164,74,0.4)',
                    }}
                    className="absolute bottom-full left-0 mb-2 z-40 rounded-xl border border-amber-400/70 p-1.5 grid grid-cols-2 gap-1 w-36 backdrop-blur-xl"
                  >
                    {SEFARIA_TTS_SPEEDS.map((sp) => {
                      const active = snapshot.speed === sp;
                      return (
                        <button
                          key={sp}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            onChangeSpeed(sp);
                            setSpeedMenuOpen(false);
                          }}
                          className={`min-h-[34px] px-2 rounded-lg text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                            active
                              ? 'bg-amber-600 text-white shadow-[0_0_10px_rgba(232,190,90,0.65)]'
                              : 'text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          {sp}x
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Center Transport Group: Prev · -15 · Play/Pause · +15 · Next */}
              <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 w-full min-[420px]:w-auto order-1 min-[420px]:order-2">
                <button
                  type="button"
                  onClick={onPrevPassage}
                  aria-label="წინა მონაკვეთი"
                  title="წინა მონაკვეთი"
                  className="w-9 h-9 rounded-full border border-amber-400/35 bg-[#081A42]/80 hover:bg-amber-600/20 text-amber-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onSeekBy(-15)}
                  aria-label="15 წამით უკან"
                  title="15 წამით უკან"
                  className="relative w-10 h-10 rounded-full border border-amber-400/55 bg-[#081D4B]/90 hover:bg-amber-600/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-5 h-5 text-amber-100" />
                  <span className="absolute text-[9px] font-bold tabular-nums mt-0.5">15</span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  aria-label={isPlaying ? 'პაუზა' : 'დაკვრა'}
                  style={{
                    background:
                      'radial-gradient(circle at 38% 25%, #C69E4B 0%, #B88624 55%, #062154 100%)',
                    boxShadow:
                      '0 0 22px rgba(232,190,90,0.72), 0 0 8px rgba(232,190,90,0.85), inset 0 1.5px 3px rgba(224,242,254,0.85)',
                  }}
                  className="w-14 h-14 rounded-full border-[1.5px] border-amber-300 text-white flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                  {isLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-6 h-6 fill-white" />
                  ) : (
                    <Play className="w-6 h-6 fill-white ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSeekBy(15)}
                  aria-label="15 წამით წინ"
                  title="15 წამით წინ"
                  className="relative w-10 h-10 rounded-full border border-amber-400/55 bg-[#081D4B]/90 hover:bg-amber-600/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <RotateCw className="w-5 h-5 text-amber-100" />
                  <span className="absolute text-[9px] font-bold tabular-nums mt-0.5">15</span>
                </button>

                <button
                  type="button"
                  onClick={onNextPassage}
                  aria-label="შემდეგი მონაკვეთი"
                  title="შემდეგი მონაკვეთი"
                  className="w-9 h-9 rounded-full border border-amber-400/35 bg-[#081A42]/80 hover:bg-amber-600/20 text-amber-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Volume Pill (Mute toggle + Slider) */}
              <div className="order-3 flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-full border border-amber-400/50 bg-[#0A1F4D]/85">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={snapshot.muted ? 'ხმის ჩართვა' : 'ხმის გამორთვა'}
                  className="text-amber-200 hover:text-white cursor-pointer flex items-center justify-center"
                >
                  {snapshot.muted || snapshot.volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-300" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  aria-label="ხმის დონე"
                  min={0}
                  max={1}
                  step={0.05}
                  value={effectiveVolume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  className="w-14 sm:w-16 accent-amber-400 cursor-pointer"
                />
              </div>
            </div>

            {/* EXPANDABLE DRAWERS ABOVE BOTTOM TOOLBAR */}
            {activeDrawer === 'passages' && (
              <div
                data-sefaria-audio-drawer="passages"
                className="rounded-2xl border border-amber-400/40 bg-[#04102D]/95 p-3 space-y-3 max-h-60 overflow-y-auto"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-200">კითხვის რეჟიმი</span>
                  <div className="flex items-center gap-1.5">
                    {onRequestPrevSection && (
                      <button
                        type="button"
                        disabled={!canPrevSection}
                        onClick={onRequestPrevSection}
                        className="min-h-[28px] px-2 rounded-lg border border-amber-400/35 text-[11px] font-semibold inline-flex items-center gap-0.5 disabled:opacity-35 cursor-pointer hover:bg-amber-600/20"
                      >
                        <ChevronLeft className="w-3 h-3" />
                        <span>წინა თავი</span>
                      </button>
                    )}
                    {onRequestNextSection && (
                      <button
                        type="button"
                        disabled={!canNextSection}
                        onClick={onRequestNextSection}
                        className="min-h-[28px] px-2 rounded-lg border border-amber-400/35 text-[11px] font-semibold inline-flex items-center gap-0.5 disabled:opacity-35 cursor-pointer hover:bg-amber-600/20"
                      >
                        <span>შემდეგი თავი</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {readingModeLabels.map((m) => {
                    const active = snapshot.readingMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeReadingMode(m.id)}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-600/30 border-amber-300 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {snapshot.queue.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-amber-400/20">
                    <div className="text-[11px] font-semibold text-amber-200/85">
                      მონაკვეთები ({snapshot.currentIndex + 1}/{snapshot.queue.length})
                    </div>
                    <div className="space-y-1">
                      {snapshot.queue.map((p, idx) => {
                        const isCur = idx === snapshot.currentIndex;
                        const preview = (p.georgianText || p.hebrewText || p.englishText || '').slice(
                          0,
                          72,
                        );
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onJumpToPassage(idx)}
                            className={`w-full px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isCur
                                ? 'bg-amber-600/25 border-amber-400 text-white'
                                : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">{p.labelKa}</div>
                              {preview && (
                                <div className="text-[11px] text-slate-300/80 truncate">
                                  {preview}
                                </div>
                              )}
                            </div>
                            {isCur && (
                              <span className="text-[10px] font-bold text-amber-300 shrink-0">
                                ახლა
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'translation' && (
              <div
                data-sefaria-audio-drawer="translation"
                className="rounded-2xl border border-amber-400/40 bg-[#04102D]/95 p-3 space-y-2.5 max-h-60 overflow-y-auto"
              >
                <div className="text-xs font-bold text-amber-200">
                  სასაუბრო ტექსტის ენა და წყარო
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {sourceChoices.map((sc) => {
                    const active = snapshot.sourceChoice === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeSourceChoice(sc.id)}
                        className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-600/30 border-amber-300 text-white'
                            : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{sc.label}</span>
                        {!sc.available &&
                          (sc.id === 'ka' && onTranslatePassageKa ? (
                            <span className="text-[10px] text-amber-300 shrink-0">ავტო</span>
                          ) : (
                            <span className="text-[10px] text-amber-300 shrink-0">არაა</span>
                          ))}
                      </button>
                    );
                  })}
                </div>

                {currentPassage && !currentPassage.georgianText?.trim() && onTranslatePassageKa && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2">
                    <span className="text-[11px] text-amber-100">
                      ამ მონაკვეთის ქართული თარგმანი ჯერ არ არის ჩატვირთული.
                    </span>
                    <button
                      type="button"
                      disabled={translatingAudioRef}
                      onClick={async () => {
                        setTranslatingAudioRef(true);
                        try {
                          await onTranslatePassageKa(currentPassage);
                          await onChangeSourceChoice('ka');
                        } finally {
                          setTranslatingAudioRef(false);
                        }
                      }}
                      className="min-h-[30px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-400 text-white text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {translatingAudioRef ? 'ითარგმნება...' : 'ქართულად თარგმნა'}
                    </button>
                  </div>
                )}

                {snapshot.spokenText && (
                  <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-xs text-slate-200 leading-relaxed max-h-24 overflow-y-auto">
                    {snapshot.spokenText}
                  </div>
                )}
              </div>
            )}

            {activeDrawer === 'settings' && (
              <div
                data-sefaria-audio-drawer="settings"
                className="rounded-2xl border border-amber-400/40 bg-[#04102D]/95 p-3 space-y-3 max-h-64 overflow-y-auto text-xs"
              >
                <div className="font-bold text-amber-200">აუდიო პარამეტრები</div>

                {/* Preferred Speech Language */}
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-300">სასურველი კითხვის ენა</span>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'auto', label: 'ავტო' },
                        { id: 'ka', label: 'ქართული' },
                        { id: 'he', label: 'ებრაული' },
                        { id: 'en', label: 'ინგლ.' },
                      ] as const
                    ).map((langOpt) => (
                      <button
                        key={langOpt.id}
                        type="button"
                        aria-pressed={audioSettings.preferredLanguage === langOpt.id}
                        onClick={() => {
                          onUpdateAudioSettings({ preferredLanguage: langOpt.id });
                          if (langOpt.id === 'ka') void onChangeSourceChoice('ka');
                          else if (langOpt.id === 'he') void onChangeSourceChoice('original');
                          else if (langOpt.id === 'en') void onChangeSourceChoice('en');
                        }}
                        className={`min-h-[30px] px-1.5 rounded-lg border font-semibold cursor-pointer text-[11px] ${
                          audioSettings.preferredLanguage === langOpt.id
                            ? 'bg-amber-600/30 border-amber-300 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300'
                        }`}
                      >
                        {langOpt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Engine Preference */}
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-300">აუდიო ძრავი</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: 'ავტო' },
                        { id: 'cloud', label: 'AI სერვერი' },
                        { id: 'local', label: 'მოწყობილობა' },
                      ] as Array<{ id: SefariaAudioEngineMode; label: string }>
                    ).map((eng) => (
                      <button
                        key={eng.id}
                        type="button"
                        aria-pressed={audioSettings.enginePreference === eng.id}
                        onClick={() => onUpdateAudioSettings({ enginePreference: eng.id })}
                        className={`min-h-[32px] px-2 rounded-lg border font-semibold cursor-pointer ${
                          audioSettings.enginePreference === eng.id
                            ? 'bg-amber-600/30 border-amber-300 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300'
                        }`}
                      >
                        {eng.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cloud Voice + Quality */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-300">AI ხმა</span>
                    <select
                      aria-label="AI ხმის არჩევა"
                      value={audioSettings.defaultCloudVoice}
                      onChange={(e) =>
                        onUpdateAudioSettings({ defaultCloudVoice: e.target.value })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg border border-amber-400/40 bg-[#081A42] text-white text-xs outline-none"
                    >
                      {SEFARIA_CLOUD_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.labelKa}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-300">აუდიოს ხარისხი</span>
                    <select
                      aria-label="აუდიოს ხარისხი"
                      value={audioSettings.audioQuality}
                      onChange={(e) =>
                        onUpdateAudioSettings({
                          audioQuality: e.target.value as SefariaAudioQuality,
                        })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg border border-amber-400/40 bg-[#081A42] text-white text-xs outline-none"
                    >
                      <option value="standard">სტანდარტული (სწრაფი)</option>
                      <option value="hd">მაღალი ხარისხი (HD)</option>
                    </select>
                  </label>
                </div>

                {/* Voice Gender + Local Voices */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-300">სასურველი ტემბრი</span>
                    <select
                      aria-label="სასურველი ტემბრი"
                      value={audioSettings.voiceGender}
                      onChange={(e) =>
                        onUpdateAudioSettings({
                          voiceGender: e.target.value as SefariaVoiceGenderPref,
                        })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg border border-amber-400/40 bg-[#081A42] text-white text-xs outline-none"
                    >
                      <option value="any">ნებისმიერი</option>
                      <option value="female">ქალი</option>
                      <option value="male">მამაკაცი</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] text-slate-300">
                      მოწყობილობის ხმა ({snapshot.localVoices.length})
                    </span>
                    <select
                      aria-label="მოწყობილობის ხმა"
                      value={audioSettings.defaultLocalVoiceURI}
                      onChange={(e) =>
                        onUpdateAudioSettings({ defaultLocalVoiceURI: e.target.value })
                      }
                      className="w-full min-h-[34px] px-2 rounded-lg border border-amber-400/40 bg-[#081A42] text-white text-xs outline-none"
                    >
                      <option value="">ავტომატური შერჩევა</option>
                      {snapshot.localVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Behavioral Toggles */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {(
                    [
                      { key: 'autoContinue', label: 'შემდეგზე გადასვლა' },
                      { key: 'highlightWord', label: 'სიტყვის გამოკვეთა' },
                      { key: 'highlightSentence', label: 'წინადადების ფონი' },
                      { key: 'autoScroll', label: 'ავტო სქროლი' },
                      { key: 'backgroundPlayback', label: 'ფონური მართვა' },
                      { key: 'rememberPosition', label: 'ადგილის დამახსოვრება' },
                    ] as const
                  ).map((item) => {
                    const enabled = audioSettings[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={enabled}
                        onClick={() =>
                          onUpdateAudioSettings({ [item.key]: !enabled })
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold text-left cursor-pointer transition-colors ${
                          enabled
                            ? 'bg-amber-600/25 border-amber-400/75 text-white'
                            : 'border-white/15 bg-white/5 text-slate-300'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* BOTTOM 4-ITEM TOOLBAR (Exact Reference Match: სანიშნე | მონაკვეთები | თარგმანი | პარამეტრები) */}
            <div
              style={{
                background:
                  'linear-gradient(180deg, rgba(8,25,62,0.85) 0%, rgba(3,10,30,0.94) 100%)',
              }}
              className="grid grid-cols-4 divide-x divide-amber-400/25 rounded-2xl border border-amber-400/45 overflow-hidden"
            >
              <button
                type="button"
                aria-pressed={isCurrentBookmarked}
                onClick={onToggleCurrentBookmark}
                className={`min-h-[52px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                  isCurrentBookmarked
                    ? 'bg-amber-600/20 text-amber-300'
                    : 'text-slate-100 hover:bg-white/5'
                }`}
              >
                {isCurrentBookmarked ? (
                  <BookmarkCheck className="w-4 h-4 text-amber-300" />
                ) : (
                  <Bookmark className="w-4 h-4 text-slate-200" />
                )}
                <span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">
                  სანიშნე
                </span>
              </button>

              <button
                type="button"
                aria-expanded={activeDrawer === 'passages'}
                onClick={() =>
                  setActiveDrawer((prev) => (prev === 'passages' ? null : 'passages'))
                }
                className={`min-h-[52px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeDrawer === 'passages'
                    ? 'bg-amber-600/25 text-amber-300'
                    : 'text-slate-100 hover:bg-white/5'
                }`}
              >
                <ListMusic className="w-4 h-4" />
                <span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">
                  მონაკვეთები
                </span>
              </button>

              <button
                type="button"
                aria-expanded={activeDrawer === 'translation'}
                onClick={() =>
                  setActiveDrawer((prev) => (prev === 'translation' ? null : 'translation'))
                }
                className={`min-h-[52px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeDrawer === 'translation'
                    ? 'bg-amber-600/25 text-amber-300'
                    : 'text-slate-100 hover:bg-white/5'
                }`}
              >
                <Languages className="w-4 h-4" />
                <span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">
                  თარგმანი
                </span>
              </button>

              <button
                type="button"
                aria-expanded={activeDrawer === 'settings'}
                onClick={() =>
                  setActiveDrawer((prev) => (prev === 'settings' ? null : 'settings'))
                }
                className={`min-h-[52px] px-1 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                  activeDrawer === 'settings'
                    ? 'bg-amber-600/25 text-amber-300'
                    : 'text-slate-100 hover:bg-white/5'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span className="text-[10px] sm:text-xs font-medium leading-none whitespace-nowrap">
                  პარამეტრები
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
