import React, { useEffect, useState } from 'react';
import {
  RABBI_STATES,
  RABBI_STATE_META,
  type RabbiState,
} from './chavrutaTypes';

interface RabbiAvatarStageProps {
  state: RabbiState;
  audioLevel: number;
  isLive: boolean;
  compact?: boolean;
  panelOpen?: boolean;
}

type PortraitStage = 'webp' | 'png' | 'silhouette';

export const RabbiAvatarStage: React.FC<RabbiAvatarStageProps> = ({
  state,
  audioLevel,
  isLive,
  compact = false,
  panelOpen = true,
}) => {
  const [failedVideos, setFailedVideos] = useState<Partial<Record<RabbiState, boolean>>>({});
  const [portraitStage, setPortraitStage] = useState<PortraitStage>('webp');
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mql.matches);
    sync();
    mql.addEventListener?.('change', sync);
    return () => mql.removeEventListener?.('change', sync);
  }, []);

  const meta = RABBI_STATE_META[state];
  const clampedLevel = Math.max(0, Math.min(1, audioLevel));
  const haloScale = reducedMotion ? 1 : 1 + clampedLevel * 0.14;
  const haloOpacity = isLive ? 0.35 + clampedLevel * 0.55 : 0.2;
  const breathingScale = reducedMotion
    ? 1
    : state === 'speaking'
      ? 1 + clampedLevel * 0.035
      : 1;

  const hasActiveVideo = !failedVideos[state];

  return (
    <div
      data-testid="rabbi-avatar-stage"
      data-rabbi-state={state}
      className={`relative w-full overflow-hidden rounded-2xl border border-amber-300/25 bg-[#0C0F17] shadow-[0_12px_32px_rgba(0,0,0,0.48)] ${
        compact ? 'aspect-[16/9] max-h-[190px]' : 'aspect-[16/10] max-h-[260px]'
      }`}
    >
      {/* Ambient candlelit Beit Midrash backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(212,164,74,0.22)_0%,rgba(19,23,34,0.92)_58%,rgba(10,12,18,1)_100%)]"
      />

      {/* Audio-reactive amber/gold halo ring */}
      <div
        aria-hidden="true"
        style={{
          transform: `translate(-50%, -50%) scale(${haloScale.toFixed(3)})`,
          opacity: haloOpacity,
          boxShadow: `0 0 46px 12px ${meta.ringColor}, inset 0 0 28px ${meta.ringColor}`,
        }}
        className="pointer-events-none absolute left-1/2 top-1/2 h-[156px] w-[156px] sm:h-[188px] sm:w-[188px] rounded-full border border-amber-200/35 transition-[transform,opacity,box-shadow] duration-150 ease-out"
      />

      {/* Subtle gold arched study-window frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2.5 rounded-xl border border-amber-300/18"
      />

      {/* Portrait fallback (webp -> png -> gold-framed silhouette) */}
      <div
        style={{
          transform: `scale(${breathingScale.toFixed(3)})`,
        }}
        className={`absolute inset-0 flex items-center justify-center transition-transform duration-300 ease-out ${
          !reducedMotion && state !== 'speaking' ? 'motion-safe:animate-[pulse_4.8s_ease-in-out_infinite]' : ''
        }`}
      >
        {portraitStage === 'webp' && (
          <img
            src="/assets/rabbi/portrait.webp"
            alt="Rabbi Avraham portrait"
            className="h-full w-full object-cover object-top"
            onError={() => setPortraitStage('png')}
          />
        )}
        {portraitStage === 'png' && (
          <img
            src="/assets/rabbi/portrait.png"
            alt="Rabbi Avraham portrait"
            className="h-full w-full object-cover object-top"
            onError={() => setPortraitStage('silhouette')}
          />
        )}
        {portraitStage === 'silhouette' && (
          <div
            data-testid="rabbi-silhouette-fallback"
            className="flex flex-col items-center justify-center px-4 text-center"
          >
            <div
              className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-amber-300/50 bg-[radial-gradient(circle_at_50%_35%,rgba(235,196,114,0.22),rgba(14,17,26,0.95))] shadow-[0_0_24px_rgba(212,164,74,0.25)]"
            >
              <svg
                viewBox="0 0 96 96"
                className="h-20 w-20 sm:h-24 sm:w-24 text-amber-200/85"
                fill="none"
                aria-hidden="true"
              >
                {/* Kippah & head */}
                <path
                  d="M32 30c0-9 7.2-15 16-15s16 6 16 15"
                  fill="rgba(212,164,74,0.28)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <ellipse
                  cx="48"
                  cy="38"
                  rx="12.5"
                  ry="14.5"
                  fill="rgba(24,29,43,0.92)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                {/* Classic round scholarly beard */}
                <path
                  d="M35.5 41c0 10 5.5 18 12.5 18s12.5-8 12.5-18c-3.5 3.2-7.6 4.8-12.5 4.8S39 44.2 35.5 41Z"
                  fill="rgba(226,204,158,0.22)"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                {/* Tallit / coat shoulders */}
                <path
                  d="M18 82c2-16 14-24 30-24s28 8 30 24"
                  fill="rgba(24,29,43,0.92)"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                {/* Open Gemara silhouette below */}
                <path
                  d="M30 74c6-2.5 12-2.5 18 1 6-3.5 12-3.5 18-1v11c-6-2.5-12-2.5-18 1-6-3.5-12-3.5-18-1V74Z"
                  fill="rgba(212,164,74,0.18)"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <line
                  x1="48"
                  y1="75"
                  x2="48"
                  y2="86"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
              </svg>
            </div>
            <div className="mt-2 font-serif text-sm font-semibold tracking-wide text-amber-100/90">
              ר׳ אברהם • Rabbi Avraham
            </div>
          </div>
        )}
      </div>

      {/* 5 lazy looping video layers with 300ms opacity cross-fade */}
      {RABBI_STATES.map((videoState) => {
        const isActive = videoState === state;
        const isFailed = Boolean(failedVideos[videoState]);
        if (isFailed) return null;
        // Keep preload="none" until Chavruta opens; load listening.mp4 and speaking.mp4 first.
        const isPriorityPreload =
          panelOpen && (isActive || videoState === 'listening' || videoState === 'speaking');
        return (
          <video
            key={videoState}
            data-video-state={videoState}
            src={`/assets/rabbi/${videoState}.mp4`}
            muted
            loop
            playsInline
            autoPlay={panelOpen && isActive}
            preload={isPriorityPreload ? 'metadata' : 'none'}
            poster={portraitStage === 'webp' ? '/assets/rabbi/portrait.webp' : undefined}
            onError={() =>
              setFailedVideos((prev) =>
                prev[videoState] ? prev : { ...prev, [videoState]: true }
              )
            }
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-300 ${
              isActive && hasActiveVideo ? 'opacity-100' : 'opacity-0'
            }`}
          />
        );
      })}

      {/* Bottom scrim with live posture label and audio bar */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#090B11]/95 via-[#090B11]/65 to-transparent px-3 pb-2.5 pt-6">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              isLive ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]' : 'bg-amber-400/70'
            }`}
          />
          <span className={`text-xs font-bold tracking-wide truncate ${meta.accentClass}`}>
            {meta.label}
          </span>
          <span dir="rtl" className="text-xs text-amber-100/70 font-serif shrink-0">
            {meta.labelHe}
          </span>
        </div>
        {/* Minimal 3-bar audio activity indicator */}
        <div className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
          {[0.45, 0.9, 0.6].map((weight, idx) => {
            const barH = Math.max(22, Math.min(100, Math.round((0.18 + clampedLevel * weight) * 100)));
            return (
              <span
                key={idx}
                style={{ height: `${barH}%` }}
                className="w-1 rounded-full bg-amber-300/85 transition-[height] duration-100"
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
