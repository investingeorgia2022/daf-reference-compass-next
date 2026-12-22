import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Hand,
  PhoneOff,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AnimatedGlobeIconWrapper,
  AxialRotatingSphereCanvas,
} from '../../talmud/components/CrystalGlobeHelpers';
import type { RoomQualityLevel } from './useChavrutaRoom';
import type { ChavrutaRoomStrings } from './chavrutaRoomI18n';

const GOLDEN_CRADLE_IMG =
  '/assets/aistudio/Screenshot_2026-11-16-15-32-33-867_com.android.chrome-edit_6e09314e.jpg';

const GOLDEN_CRADLE_CLIP =
  'polygon(12.0% 46.2%, 15.6% 46.0%, 17.2% 46.2%, 23.9% 53.8%, 30.9% 59.6%, 38.2% 63.8%, 45.6% 66.4%, 49.5% 67.2%, 53.4% 66.4%, 60.8% 63.8%, 68.1% 59.6%, 75.1% 53.8%, 81.8% 46.2%, 86.6% 46.2%, 87.2% 47.4%, 84.3% 61.4%, 76.2% 73.2%, 63.9% 81.1%, 49.5% 83.9%, 35.1% 81.1%, 22.8% 73.2%, 14.7% 61.4%, 11.8% 47.4%)';

const QUALITY_BARS: Record<RoomQualityLevel, number> = {
  excellent: 4,
  good: 3,
  poor: 2,
  lost: 0,
  unknown: 1,
};

export interface SculptedDockRailItem {
  id: string;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaHasPopup?: 'menu' | 'dialog';
  ariaExpanded?: boolean;
  badge?: number | string | null;
  dataTestId?: string;
  chevronAriaLabel?: string;
  onChevronClick?: (e: React.MouseEvent) => void;
}

export interface ChavrutaRoomSculptedDockProps {
  strings: ChavrutaRoomStrings;
  railItems: SculptedDockRailItem[];
  handRaised: boolean;
  onToggleHand: () => void;
  rabbiActive: boolean;
  rabbiSpeaking: boolean;
  onClickRabbi: () => void;
  onLeave: () => void;
  quality: RoomQualityLevel;
  qualityLabel: string;
  isSecureContext: boolean;
  livekitState: 'connected' | 'connecting' | 'unavailable';
  hostMenuSlot?: React.ReactNode;
}

export const ChavrutaRoomSculptedDock: React.FC<ChavrutaRoomSculptedDockProps> = ({
  strings: s,
  railItems,
  handRaised,
  onToggleHand,
  rabbiActive,
  rabbiSpeaking,
  onClickRabbi,
  onLeave,
  quality,
  qualityLabel,
  isSecureContext,
  livekitState,
  hostMenuSlot,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const shellRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const [dockWidth, setDockWidth] = useState<number>(640);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(300, Math.round(el.getBoundingClientRect().width));
      setDockWidth((cur) => (Math.abs(cur - next) > 1 ? next : cur));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const updateScrollArrows = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollArrows();
    const t = window.setTimeout(updateScrollArrows, 120);
    return () => window.clearTimeout(t);
  }, [dockWidth, railItems.length, updateScrollArrows]);

  // Exact sculpted geometry adapted from src/talmud/App.tsx talmudNavGeo, tightened for compact height
  const geo = useMemo(() => {
    const W = Math.max(300, dockWidth);
    const isNarrow = W < 440;
    const isWide = W >= 620;
    const topY = isNarrow ? 18 : 20;

    // Symmetrical upper-left (Raise Hand) & upper-right (Leave) circular pockets
    const orbD = isNarrow ? 34 : isWide ? 40 : 37;
    const orbR = orbD / 2;
    const orbCy = topY - 4;
    const pGap = isWide ? 4 : 3;
    const pR = orbR + pGap;
    const outerX = 1.5;
    const lipW = isWide ? 5.5 : 4;
    const lipR = lipW / 2;
    const cxL = outerX + lipW + pR;
    const cxR = W - cxL;

    const rF = isWide ? 8 : 6.5;
    const dyF = topY + rF - orbCy;
    const dxF = Math.sqrt(Math.max(1, (pR + rF) ** 2 - dyF ** 2));
    const xFL = cxL + dxF;
    const tLx = cxL + dxF * (pR / (pR + rF));
    const tLy = orbCy + dyF * (pR / (pR + rF));
    const xFR = W - xFL;
    const tRx = W - tLx;
    const tRy = tLy;

    const rBot = Math.min(isWide ? 18 : 14, 18);

    // Central raised AI Rabbi sphere cradled in golden crescent
    const centerD = isNarrow ? 50 : isWide ? 58 : 54;
    const centerTop = topY + 5 - centerD * 0.84;
    const cxM = W / 2;
    const sW = isNarrow ? 28 : isWide ? 38 : 33;
    const pD = isNarrow ? 10 : isWide ? 12 : 11;
    const sShoulderL = cxM - sW;
    const sShoulderR = cxM + sW;
    const sJ1x = cxM - sW * 0.62;
    const sJ2x = cxM + sW * 0.62;
    const sJy = topY + pD * 0.54;

    const grooveHeight = 38;
    const grooveTop = Math.ceil(Math.max(orbCy + pR, topY + pD) + (isWide ? 16 : 12));
    const H = grooveTop + grooveHeight + (isNarrow ? 7 : 8);
    const grooveInset = isNarrow ? 12 : 20;

    const path = [
      `M ${xFL.toFixed(2)} ${topY.toFixed(2)}`,
      `L ${sShoulderL.toFixed(2)} ${topY.toFixed(2)}`,
      `C ${(cxM - sW * 0.8).toFixed(2)} ${topY.toFixed(2)}, ${(cxM - sW * 0.72).toFixed(2)} ${(topY + pD * 0.26).toFixed(2)}, ${sJ1x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM - sW * 0.5).toFixed(2)} ${(topY + pD * 0.92).toFixed(2)}, ${(cxM + sW * 0.5).toFixed(2)} ${(topY + pD * 0.92).toFixed(2)}, ${sJ2x.toFixed(2)} ${sJy.toFixed(2)}`,
      `C ${(cxM + sW * 0.72).toFixed(2)} ${(topY + pD * 0.26).toFixed(2)}, ${(cxM + sW * 0.8).toFixed(2)} ${topY.toFixed(2)}, ${sShoulderR.toFixed(2)} ${topY.toFixed(2)}`,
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
      orbD,
      orbR,
      orbCy,
      cxL,
      cxR,
      centerD,
      centerTop,
      grooveTop,
      grooveHeight,
      grooveInset,
      path,
    };
  }, [dockWidth]);

  const scrollRailBy = (delta: number) => {
    railRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = railRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
      updateScrollArrows();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // native momentum swipe on touch
    const el = railRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const el = railRef.current;
    if (!el) return;
    const dx = e.clientX - dragStateRef.current.startX;
    if (Math.abs(dx) > 5) {
      dragStateRef.current.moved = true;
    }
    el.scrollLeft = dragStateRef.current.scrollLeft - dx;
    updateScrollArrows();
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
  };

  const fillId = `room-dock-fill-${uid}`;
  const glowId = `room-dock-glow-${uid}`;
  const borderId = `room-dock-border-${uid}`;
  const neonId = `room-dock-neon-${uid}`;

  const qualityBarsActive = QUALITY_BARS[quality];
  const qualityColor =
    quality === 'excellent' || quality === 'good'
      ? 'text-[#DEC078]'
      : quality === 'poor'
        ? 'text-amber-300'
        : quality === 'lost'
          ? 'text-rose-400'
          : 'text-[#B7B0A1]';

  // Keep sculpted dock physically LTR so Raise Hand is always top-left,
  // AI Rabbi is always center-top, and Leave is always top-right.
  return (
    <footer
      dir="ltr"
      data-testid="chavruta-sculpted-dock"
      className="relative z-30 shrink-0 px-1.5 pt-5 pb-[max(0.25rem,env(safe-area-inset-bottom))] select-none"
    >
      {/* Host menu slot rendered above dock so it never gets clipped by groove overflow */}
      {hostMenuSlot}

      <div
        ref={shellRef}
        className="relative mx-auto w-full"
        style={{ height: `${geo.H + 14}px` }}
      >
        {/* Sculpted Obsidian & Gold SVG Silhouette */}
        <svg
          aria-hidden="true"
          viewBox={`-12 -10 ${geo.W + 24} ${geo.H + 22}`}
          width={geo.W + 24}
          height={geo.H + 22}
          className="pointer-events-none absolute overflow-visible"
          style={{ left: -12, top: -10 }}
        >
          <defs>
            <linearGradient id={fillId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#23262E" stopOpacity="0.97" />
              <stop offset="52%" stopColor="#16181E" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#0B0C0F" stopOpacity="0.99" />
            </linearGradient>
            <radialGradient id={glowId} cx="50%" cy="100%" r="58%">
              <stop offset="0%" stopColor="#C69E4B" stopOpacity="0.24" />
              <stop offset="45%" stopColor="#986F1D" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#0A0B0E" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={borderId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#986F1D" stopOpacity="0.92" />
              <stop offset="22%" stopColor="#C69E4B" stopOpacity="0.97" />
              <stop offset="50%" stopColor="#E4CFA3" stopOpacity="1" />
              <stop offset="78%" stopColor="#C69E4B" stopOpacity="0.97" />
              <stop offset="100%" stopColor="#986F1D" stopOpacity="0.92" />
            </linearGradient>
            <filter id={neonId} x="-15%" y="-35%" width="130%" height="170%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
            </filter>
          </defs>

          <path
            d={geo.path}
            fill="none"
            stroke="#C69E4B"
            strokeOpacity="0.44"
            strokeWidth="4.2"
            filter={`url(#${neonId})`}
          />
          <path d={geo.path} fill={`url(#${fillId})`} />
          <path d={geo.path} fill={`url(#${glowId})`} />
          <path
            d={geo.path}
            fill="none"
            stroke={`url(#${borderId})`}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>

        {/* 1. LEFT CORNER RAISED ORB — RAISE HAND */}
        <motion.button
          type="button"
          data-testid="chavruta-room-hand-btn"
          aria-pressed={handRaised}
          aria-label={handRaised ? s.lowerHand : s.raiseHand}
          title={handRaised ? s.lowerHand : s.raiseHand}
          onClick={onToggleHand}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.93 }}
          style={{
            left: `${geo.cxL - geo.orbR}px`,
            top: `${geo.orbCy - geo.orbR}px`,
            width: `${geo.orbD}px`,
            height: `${geo.orbD}px`,
            boxShadow: handRaised
              ? '0 0 18px rgba(228,207,163,0.72), 0 0 28px rgba(198,158,75,0.45), inset 0 1px 2px rgba(255,248,225,0.8)'
              : '0 0 14px rgba(198,158,75,0.42), 0 0 22px rgba(181,137,50,0.2), inset 0 1px 2px rgba(228,207,163,0.58)',
          }}
          className={`absolute z-20 rounded-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4CFA3] ${
            handRaised
              ? 'bg-[radial-gradient(circle_at_30%_25%,#F3D999_0%,#C69E4B_52%,#7C5814_100%)] border-[1.5px] border-[#F6EFE0]'
              : 'bg-[#121419] border-[1.5px] border-[#C69E4B]/95'
          }`}
        >
          <span className="crystal-orb relative overflow-hidden z-10 w-full h-full rounded-full flex flex-col items-center justify-center">
            <AxialRotatingSphereCanvas accentColor={handRaised ? '#FFF5D6' : '#C69E4B'} idx={1} />
            <AnimatedGlobeIconWrapper duration={5}>
              <Hand
                className={`h-4 w-4 ${handRaised ? 'text-[#FFF5D6] drop-shadow-[0_0_6px_rgba(255,245,214,0.8)]' : 'text-[#DFC27C]'}`}
                aria-hidden="true"
              />
            </AnimatedGlobeIconWrapper>
            <span className="sr-only">{handRaised ? s.lowerHand : s.raiseHand}</span>
          </span>
        </motion.button>

        {/* 2. RIGHT CORNER RAISED ORB — LEAVE ROOM */}
        <motion.button
          type="button"
          data-testid="chavruta-room-leave-btn"
          aria-label={s.leave}
          title={s.leave}
          onClick={onLeave}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.93 }}
          style={{
            left: `${geo.cxR - geo.orbR}px`,
            top: `${geo.orbCy - geo.orbR}px`,
            width: `${geo.orbD}px`,
            height: `${geo.orbD}px`,
            boxShadow:
              '0 0 16px rgba(225,29,72,0.52), 0 0 22px rgba(198,158,75,0.3), inset 0 1px 2px rgba(255,205,210,0.45)',
          }}
          className="absolute z-20 rounded-full border-[1.5px] border-[#C69E4B]/95 bg-[#2A0B12] flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
        >
          <span
            className="relative overflow-hidden z-10 w-full h-full rounded-full flex flex-col items-center justify-center"
            style={{
              background:
                'radial-gradient(circle at 32% 24%, rgba(255,200,205,0.42) 0%, rgba(190,18,60,0.72) 45%, rgba(60,8,20,0.96) 88%)',
              boxShadow: 'inset 0 -4px 8px rgba(0,0,0,0.6), inset 0 1px 2px rgba(255,220,225,0.45)',
            }}
          >
            <AxialRotatingSphereCanvas accentColor="#FDA4AF" idx={2} />
            <AnimatedGlobeIconWrapper duration={5}>
              <PhoneOff className="h-4 w-4 text-[#FFE4E6] drop-shadow" aria-hidden="true" />
            </AnimatedGlobeIconWrapper>
            <span className="sr-only">{s.leave}</span>
          </span>
        </motion.button>

        {/* 3. CENTER RAISED ORB — AI RABBI IN GOLDEN CRESCENT CRADLE */}
        <div
          style={{
            top: `${geo.centerTop}px`,
            width: `${geo.centerD}px`,
            height: `${geo.centerD}px`,
          }}
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
        >
          <motion.button
            type="button"
            data-testid="chavruta-room-center-rabbi-btn"
            aria-pressed={rabbiActive}
            aria-label={s.aiRabbi}
            title={s.rabbiSharedTitle}
            onClick={onClickRabbi}
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.92 }}
            className={`pointer-events-auto relative w-full h-full flex items-center justify-center cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E4CFA3] rounded-full ${
              rabbiSpeaking
                ? 'drop-shadow-[0_0_20px_rgba(228,207,163,0.75)]'
                : rabbiActive
                  ? 'drop-shadow-[0_4px_16px_rgba(198,158,75,0.62)]'
                  : 'drop-shadow-[0_4px_14px_rgba(198,158,75,0.42)]'
            }`}
          >
            <span className="relative block w-full aspect-[1268/1218] pointer-events-none select-none">
              <span
                className="absolute left-[15.6%] top-[7.0%] w-[67.8%] h-[70.6%] rounded-full overflow-hidden z-10 pointer-events-none flex items-center justify-center"
                style={{
                  background: rabbiActive
                    ? 'radial-gradient(circle at 31% 24%, #8E6E2B 0%, #523B13 28%, #261D0D 62%, #0C0A06 100%)'
                    : 'radial-gradient(circle at 31% 24%, #616575 0%, #373A46 22%, #22242D 48%, #15171D 74%, #08090C 100%)',
                  boxShadow:
                    'inset 0 0 0 1.4px rgba(212, 180, 106, 0.92), inset 0 2px 4px rgba(255,255,255,0.42), inset 0 -6px 10px rgba(0,0,0,0.72)',
                }}
              >
                <AxialRotatingSphereCanvas accentColor={rabbiActive ? '#F6EFE0' : '#D4B46A'} idx={0} />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'radial-gradient(ellipse at 28% 22%, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.12) 24%, transparent 54%), radial-gradient(ellipse at 65% 86%, rgba(198,158,75,0.28) 0%, transparent 45%)',
                  }}
                />
                <AnimatedGlobeIconWrapper duration={rabbiSpeaking ? 3.5 : 6}>
                  <Sparkles
                    className={`h-4 w-4 sm:h-[18px] sm:w-[18px] ${
                      rabbiActive
                        ? 'text-[#FFF6DC] drop-shadow-[0_0_8px_rgba(246,239,224,0.85)]'
                        : 'text-[#DEC078] drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]'
                    }`}
                    aria-hidden="true"
                  />
                </AnimatedGlobeIconWrapper>
              </span>
              {/* Signature golden half-sphere crescent cradle */}
              <img
                src={GOLDEN_CRADLE_IMG}
                alt={s.aiRabbi}
                draggable={false}
                style={{ clipPath: GOLDEN_CRADLE_CLIP }}
                className="relative z-20 w-full h-full object-fill pointer-events-none select-none"
              />
            </span>
          </motion.button>
        </div>

        {/* 4. RECESSED HORIZONTAL SCROLLABLE GROOVE ("ღარი") FOR ALL OTHER CONTROLS */}
        <div
          style={{
            top: `${geo.grooveTop}px`,
            left: `${geo.grooveInset}px`,
            right: `${geo.grooveInset}px`,
            height: `${geo.grooveHeight}px`,
          }}
          className="absolute z-20 flex items-center"
        >
          <div
            className="relative flex h-full w-full items-center rounded-full overflow-hidden border border-[#C69E4B]/38"
            style={{
              background:
                'linear-gradient(180deg, rgba(6,7,10,0.96) 0%, rgba(16,18,24,0.92) 48%, rgba(28,31,38,0.86) 100%)',
              boxShadow:
                'inset 0 6px 12px -2px rgba(0,0,0,0.85), inset 0 1px 2px rgba(0,0,0,0.9), inset 0 -1px 1px rgba(228,207,163,0.16), 0 1px 0 rgba(228,207,163,0.12)',
            }}
          >
            {/* Left subtle scroll button */}
            {canScrollLeft && (
              <button
                type="button"
                onClick={() => scrollRailBy(-160)}
                aria-label={s.scrollLeft}
                className="z-20 flex h-full w-6 shrink-0 items-center justify-center bg-gradient-to-r from-[#090B0E] via-[#090B0E]/90 to-transparent text-[#DEC078] hover:text-[#F6EFE0] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {/* Smoothly scrollable control rail */}
            <div
              ref={railRef}
              onScroll={updateScrollArrows}
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="flex h-full min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-2 py-0.5 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden cursor-grab active:cursor-grabbing"
            >
              {railItems.map((item, idx) => (
                <div key={item.id} className="inline-flex shrink-0 items-center">
                  <motion.button
                    type="button"
                    data-testid={item.dataTestId}
                    disabled={item.disabled}
                    aria-pressed={item.ariaPressed}
                    aria-label={item.ariaLabel ?? item.label}
                    aria-haspopup={item.ariaHasPopup}
                    aria-expanded={item.ariaExpanded}
                    title={item.title ?? item.label}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      if (dragStateRef.current.moved) {
                        dragStateRef.current.moved = false;
                        return;
                      }
                      item.onClick();
                    }}
                    className={`relative inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full border px-2 text-[10.5px] font-medium whitespace-nowrap transition-[border-color,background-color,box-shadow,color] duration-150 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                      item.active
                        ? 'border-[#E4CFA3]/85 bg-[linear-gradient(180deg,rgba(198,158,75,0.34)_0%,rgba(124,88,20,0.44)_100%)] text-[#FFF6DC] shadow-[0_0_12px_rgba(198,158,75,0.38),inset_0_1px_0_rgba(255,248,225,0.35)]'
                        : 'border-[#C69E4B]/28 bg-[#161921]/90 text-[#DFC27C] hover:border-[#C69E4B]/60 hover:bg-[#1E222C] hover:text-[#F6EFE0]'
                    }`}
                  >
                    <span className="crystal-orb relative flex h-[22px] w-[22px] shrink-0 items-center justify-center overflow-hidden rounded-full">
                      <AxialRotatingSphereCanvas
                        accentColor={item.active ? '#E4CFA3' : '#B58932'}
                        idx={idx + 3}
                      />
                      <span className="relative z-10 flex items-center justify-center">
                        {item.icon}
                      </span>
                    </span>
                    <span className="leading-none">{item.label}</span>
                    {item.badge !== undefined && item.badge !== null && item.badge !== 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#E4CFA3]/60 bg-[#C69E4B] px-1 text-[9px] font-bold text-[#0B0C0F] tabular-nums leading-none">
                        {item.badge}
                      </span>
                    )}
                    {item.onChevronClick && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={item.chevronAriaLabel ?? item.label}
                        onClick={(e) => {
                          e.stopPropagation();
                          item.onChevronClick?.(e);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            item.onChevronClick?.(e as unknown as React.MouseEvent);
                          }
                        }}
                        className="ms-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-[#DEC078]/85 hover:bg-white/10 hover:text-[#F6EFE0]"
                      >
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </motion.button>
                </div>
              ))}
            </div>

            {/* Right subtle scroll button */}
            {canScrollRight && (
              <button
                type="button"
                onClick={() => scrollRailBy(160)}
                aria-label={s.scrollRight}
                className="z-20 flex h-full w-6 shrink-0 items-center justify-center bg-gradient-to-l from-[#090B0E] via-[#090B0E]/90 to-transparent text-[#DEC078] hover:text-[#F6EFE0] cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 5. ULTRA-COMPACT BOTTOM MICRO STATUS BAR */}
        <div
          className="absolute inset-x-3 bottom-0 flex h-[14px] items-center justify-between gap-2 text-[9.5px] leading-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`inline-flex items-center gap-1 font-medium shrink-0 ${qualityColor}`}>
              <span className="inline-flex items-end gap-[1.5px] h-2.5" aria-hidden="true">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    style={{ height: `${bar * 25}%` }}
                    className={`w-[2px] rounded-sm ${bar <= qualityBarsActive ? 'bg-current' : 'bg-white/15'}`}
                  />
                ))}
              </span>
              <span className="truncate">{qualityLabel}</span>
            </span>
            <span className="hidden sm:inline text-[#C69E4B]/30" aria-hidden="true">|</span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[#B7B0A1] shrink-0">
              <ShieldCheck
                className={`h-2.5 w-2.5 ${isSecureContext ? 'text-[#C69E4B]' : 'text-amber-400'}`}
                aria-hidden="true"
              />
              <span>{isSecureContext ? s.secureConnection : s.insecureConnection}</span>
            </span>
          </div>

          <span
            data-testid="chavruta-room-livekit-badge"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
              livekitState === 'connected'
                ? 'border-[#C69E4B]/60 bg-[#C69E4B]/18 text-[#E4CFA3]'
                : livekitState === 'connecting'
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : 'border-[#C69E4B]/22 bg-white/[0.04] text-[#B7B0A1]'
            }`}
          >
            <Zap className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
            <span>
              {livekitState === 'connected'
                ? s.livekitConnected
                : livekitState === 'connecting'
                  ? s.livekitConnecting
                  : s.livekitUnavailable}
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
};
