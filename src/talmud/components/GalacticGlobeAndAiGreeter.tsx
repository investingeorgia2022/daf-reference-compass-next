// @ts-nocheck
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Sparkles,
  Mic,
  MicOff,
  X,
  Send,
  Globe,
  Compass,
  Volume2,
  VolumeX,
  Download,
  Plus,
  Crown,
  Search,
  Loader2,
  BookOpen,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { SACRED_REALMS, SacredRealmId } from '../data/tanakhAndHalakhaData';
import { splitIntoSpeechChunks } from '../utils/kacunaSpeechChunks';
import {
  buildFullAnalysisSpeechText,
  doesDiscussionRelateToActiveScreen,
  getLiveAckPhrase,
  KACUNA_MODE_LABELS,
  parseKacunaVoiceCommand,
  shouldAttachActiveDafContext,
  type KacunaFollowUpMode,
} from '../utils/kacunaVoiceCommands';
import { detectCalendarIntent } from '../../lib/hebrewCalendarHelper';
import {
  BARGE_IN_SETTLE_MS,
  POST_SPEECH_COOLDOWN_MS,
  isRecentAssistantEcho,
} from '../../lib/voiceEchoGuard';
import {
  KACUNA_ANALYSIS_ERROR_EVENT,
  KACUNA_ANALYSIS_RESULT_EVENT,
  KACUNA_ANALYSIS_START_EVENT,
  KACUNA_ASK_EVENT,
  KACUNA_EMBEDDED_MODE_EVENT,
  KACUNA_HISTORY_CLEARED_EVENT,
  KACUNA_PLAYBACK_CONTROL_EVENT,
  type KacunaAnalysisBroadcastPayload,
  type KacunaAskEventDetail,
  type KacunaEmbeddedModeDetail,
  type KacunaRequestOrigin,
} from '../utils/kacunaBridge';
import {
  detectKacunaInputLang,
  getInstantLocalKacunaReply,
  isLightConversationalQuery,
  pickStrictMaleSpeechVoice,
  type KacunaLang,
} from '../utils/kacunaQuickReply';
import {
  KacunaTtsHttpError,
  classifyTtsFailureResponse,
  speakWithBrowserFallbackChain,
  type KacunaVoiceRecoveryReason,
  type KacunaVoiceRecoveryState,
} from '../utils/kacunaVoiceRecovery';
import { KacunaVoiceRecoverySheet } from './KacunaVoiceRecoverySheet';
import type { AppTheme, UILang } from '../types/talmud';
import { getBackendUrl } from '../utils/georgianTranslator';

export function computeWelcomeStageGeometry(
  rawW: number,
  rawH: number,
  isSymmetricRingMode: boolean,
  isTapBloomActive: boolean
) {
  const w = Math.max(280, rawW);
  const h = Math.max(280, rawH);
  const minDim = Math.min(w, h);
  const topSafePad = Math.max(16, Math.min(28, Math.round(h * 0.028)));
  const bottomSafePad = Math.max(58, Math.min(88, Math.round(h * 0.11)));
  const usableH = Math.max(200, h - topSafePad - bottomSafePad);

  // Crown + finial + Magen David halo reach ~2.08 * globeRadius above equator cy.
  // Shifting cy below exact vertical midpoint keeps the crown completely visible on desktop & landscape viewports.
  const cy = isSymmetricRingMode
    ? topSafePad + usableH * 0.53
    : topSafePad + usableH * 0.61;
  const galaxyCenterOffsetY = Math.round(cy - h / 2);

  const availAbove = Math.max(96, cy - topSafePad);
  const availBelow = Math.max(88, h - bottomSafePad - cy);

  const maxGlobeFromTop = availAbove / 2.12;
  const maxGlobeFromBottom = availBelow / 1.12;
  const globeRadius = Math.max(
    46,
    Math.min(
      isSymmetricRingMode ? minDim * 0.245 : minDim * 0.265,
      maxGlobeFromTop,
      maxGlobeFromBottom
    )
  );

  const maxSymExtent = Math.max(90, Math.min(availAbove, availBelow, w * 0.44));
  const rawSphereD = Math.max(66, Math.min(138, Math.round(minDim * 0.21)));
  const sphereDiameter = isSymmetricRingMode
    ? Math.max(54, Math.min(rawSphereD, Math.floor(maxSymExtent / 2.12)))
    : Math.max(58, Math.min(rawSphereD, Math.floor(usableH * 0.22)));

  const baseSymRingRadius = Math.round(sphereDiameter * 1.52);
  const symRingRadius = isTapBloomActive
    ? Math.round(baseSymRingRadius * 1.08)
    : baseSymRingRadius;

  const orbMargin = sphereDiameter * 0.56;
  const orbitRadiusX = Math.max(
    globeRadius * 1.15,
    Math.min(w * 0.385, minDim * 0.432, w * 0.48 - orbMargin)
  );
  const orbitRadiusY = Math.max(
    globeRadius * 0.85,
    Math.min(h * 0.34, minDim * 0.385, availAbove - orbMargin, availBelow - orbMargin)
  );

  return {
    cx: w / 2,
    cy,
    minDim,
    galaxyCenterOffsetY,
    globeRadius,
    sphereDiameter,
    baseSymRingRadius,
    symRingRadius,
    orbitRadiusX,
    orbitRadiusY,
  };
}
import { GalacticMainMenuModal } from './GalacticMainMenuModal';
import {
  ALL_CRYSTAL_SHORTCUT_ORBS,
  DEFAULT_ACTIVE_ORB_IDS,
  MAX_ACTIVE_GLOBE_ORBS,
  isGlobeOrbEnabled,
  CrystalOrbsSelectorModal,
  drawCrystalGoldenCrown,
  AxialRotatingSphereCanvas,
  AxialSpinningOrbContent,
  SpinningCrystalCrownMagenDavidEmblem,
} from './CrystalGlobeHelpers';

// Phones redraw the whole globe screen on each tick; a slower tick keeps it smooth there.
const IS_TOUCH_DEVICE =
  typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
const GLOBE_TICK_MS = IS_TOUCH_DEVICE ? 50 : 32;

// Realistic World Continent Polygons ([lat, lon] in degrees) for the 3D Central Globe
const REAL_WORLD_CONTINENTS: { name: string; coords: [number, number][] }[] = [
  {
    name: 'Africa',
    coords: [
      [37, 10], [35, -6], [31, -10], [21, -17], [15, -17], [5, -8], [4, 9],
      [-6, 12], [-18, 12], [-34, 18], [-35, 25], [-25, 33], [-15, 41],
      [-2, 41], [12, 51], [12, 43], [22, 37], [31, 32], [32, 24], [37, 10],
    ],
  },
  {
    name: 'Europe',
    coords: [
      [36, -9], [43, -9], [44, -2], [48, -5], [51, 2], [54, 8], [58, 8],
      [62, 5], [70, 20], [70, 30], [66, 40], [60, 60], [50, 55], [45, 40],
      [42, 28], [38, 24], [40, 18], [44, 12], [42, 3], [36, -5], [36, -9],
    ],
  },
  {
    name: 'Asia',
    coords: [
      [31, 32], [37, 36], [41, 29], [45, 40], [50, 55], [60, 60], [70, 70],
      [73, 105], [70, 140], [65, 170], [55, 160], [52, 140], [40, 122],
      [31, 121], [22, 114], [10, 105], [1, 104], [16, 97], [22, 88],
      [8, 77], [24, 67], [25, 56], [13, 45], [28, 34], [31, 32],
    ],
  },
  {
    name: 'NorthAmerica',
    coords: [
      [70, -160], [71, -130], [65, -90], [60, -65], [47, -53], [42, -70],
      [35, -75], [25, -80], [30, -88], [22, -97], [18, -94], [8, -78],
      [15, -92], [23, -106], [32, -117], [48, -124], [60, -140], [61, -165],
      [70, -160],
    ],
  },
  {
    name: 'SouthAmerica',
    coords: [
      [11, -75], [10, -62], [2, -50], [-6, -35], [-15, -39], [-23, -43],
      [-35, -54], [-54, -68], [-50, -75], [-33, -72], [-18, -71], [-5, -81],
      [5, -77], [11, -75],
    ],
  },
  {
    name: 'Australia',
    coords: [
      [-12, 131], [-12, 142], [-20, 149], [-28, 153], [-38, 146], [-35, 136],
      [-34, 115], [-22, 114], [-15, 124], [-12, 131],
    ],
  },
  {
    name: 'Greenland',
    coords: [
      [60, -44], [68, -53], [78, -68], [82, -35], [72, -22], [65, -38], [60, -44],
    ],
  },
  {
    name: 'Madagascar',
    coords: [
      [-13, 49], [-20, 44], [-25, 47], [-18, 50], [-13, 49],
    ],
  },
  {
    name: 'Japan',
    coords: [
      [31, 130], [35, 136], [40, 140], [44, 145], [36, 140], [31, 130],
    ],
  },
  {
    name: 'BritishIsles',
    coords: [
      [50, -5], [55, -6], [58, -4], [53, 1], [50, -5],
    ],
  },
];

export function getTimeBasedGeorgianGreeting(): {
  greetingKa: string;
  greetingHe: string;
  periodLabel: string;
  presetAudio: string;
  spokenTextKa: string;
} {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      greetingKa: 'დილა მშვიდობისა!',
      greetingHe: 'בוקר טוב!',
      periodLabel: 'დილის სწავლება',
      presetAudio: 'kacuna-morning',
      spokenTextKa:
        'დილა მშვიდობისა! ბოკერ ტოვ! მე ვარ თქვენი ჭკვიანი დამხმარე. რას ვსწავლობთ ახლა? მითხარით ან შეეხეთ სასურველ სფეროს.',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      greetingKa: 'შუადღე მშვიდობისა!',
      greetingHe: 'צהריים טובים!',
      periodLabel: 'შუადღის სწავლება',
      presetAudio: 'kacuna-afternoon',
      spokenTextKa:
        'შუადღე მშვიდობისა! ცოჰორაიმ ტოვიმ! მე ვარ თქვენი ჭკვიანი დამხმარე. რას ვსწავლობთ ახლა? მითხარით ან შეეხეთ სასურველ სფეროს.',
    };
  }
  return {
    greetingKa: 'საღამო მშვიდობისა!',
    greetingHe: 'ערב טוב!',
    periodLabel: 'საღამოს სწავლება',
    presetAudio: 'kacuna-evening',
    spokenTextKa:
      'საღამო მშვიდობისა! ერევ ტოვ! მე ვარ თქვენი ჭკვიანი დამხმარე. რას ვსწავლობთ ახლა? მითხარით ან შეეხეთ სასურველ სფეროს.',
  };
}

interface GalacticGlobeAndAiGreeterProps {
  isGlobeOpen: boolean;
  onCloseGlobe: () => void;
  onOpenGlobe?: () => void;
  onSelectRealm: (
    realmId: SacredRealmId,
    bookId?: string,
    chapter?: number,
    tractateId?: string,
    dafId?: string
  ) => void;
  activeRealm: SacredRealmId;
  bottomSheetExpanded?: boolean;
  isDark?: boolean;
  hasOverlayModalOpen?: boolean;
  onOpenSettings?: () => void;
  onOpenOfflineLibrary?: () => void;
  onOpenCascadingSelector?: () => void;
  onOpenSearchSheet?: () => void;
  onOpenVoiceAi?: (initialTab: 'voice' | 'ai') => void;
  onOpenExportModal?: () => void;
  onOpenAuthModal?: () => void;
  onOpenDedicationModal?: () => void;
  theme?: AppTheme;
  onToggleTheme?: () => void;
  uiLang?: UILang;
  onChangeUiLang?: (lang: UILang) => void;
  onlineCount?: number;
  enableAutoSpeak?: boolean;
  onToggleAutoSpeak?: () => void;
  activeDafContext?: {
    tractateId: string;
    tractateKa: string;
    tractateHe: string;
    dafId: string;
    excerpt?: string;
  };
  onFocusSource?: (src: {
    tractateId?: string;
    dafId?: string;
    section?: string;
    quoteHe?: string;
  }) => void;
}

/**
 * 3D Rotating Globe Sphere (identical to the Central 3D Globe with rotating meridians, continents & golden glass)
 * with Seated Chacham Kacuna inside!
 * ("კაცუნა ჩასვი გლობუსის ნაირ ბურთულაში რომელიც ტრიალობს")
 */
export const LifelikeGlassOrbKacunaAvatar: React.FC<{
  speaking: boolean;
  stopped: boolean;
  sizeClass?: string;
  children?: React.ReactNode;
}> = ({ speaking, stopped, sizeClass = 'w-14 h-14', children }) => {
  const backGlobeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frontGlobeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let animId = 0;
    let currentYaw = 0.45;
    const pitch = 0.18;
    const size = 112;

    let lastDraw = 0;
    const render = (now = 0) => {
      if (now - lastDraw < 33 || document.hidden) {
        animId = requestAnimationFrame(render);
        return;
      }
      lastDraw = now;
      currentYaw += 0.024;
      const backCanvas = backGlobeCanvasRef.current;
      const frontCanvas = frontGlobeCanvasRef.current;
      if (!backCanvas || !frontCanvas) {
        animId = requestAnimationFrame(render);
        return;
      }

      if (backCanvas.width !== size) {
        backCanvas.width = size;
        backCanvas.height = size;
      }
      if (frontCanvas.width !== size) {
        frontCanvas.width = size;
        frontCanvas.height = size;
      }

      const bCtx = backCanvas.getContext('2d');
      const fCtx = frontCanvas.getContext('2d');
      if (!bCtx || !fCtx) {
        animId = requestAnimationFrame(render);
        return;
      }

      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.46;

      bCtx.clearRect(0, 0, size, size);
      fCtx.clearRect(0, 0, size, size);

      const projectPt = (latDeg: number, lonDeg: number) => {
        const lat = (latDeg * Math.PI) / 180;
        const lon = (lonDeg * Math.PI) / 180 + currentYaw;
        const x0 = Math.cos(lat) * Math.sin(lon);
        const y0 = Math.sin(lat);
        const z0 = Math.cos(lat) * Math.cos(lon);
        const y1 = y0 * Math.cos(pitch) - z0 * Math.sin(pitch);
        const z1 = y0 * Math.sin(pitch) + z0 * Math.cos(pitch);
        return {
          x: cx + x0 * r,
          y: cy - y1 * r,
          z: z1,
        };
      };

      // 1. Back Canvas: Translucent 3D Globe Body matching the Central Globe
      const sphereGrad = bCtx.createRadialGradient(
        cx - r * 0.32,
        cy - r * 0.32,
        r * 0.06,
        cx,
        cy,
        r
      );
      sphereGrad.addColorStop(0, 'rgba(74, 46, 27, 0.76)');
      sphereGrad.addColorStop(0.38, 'rgba(30, 27, 75, 0.74)');
      sphereGrad.addColorStop(0.75, 'rgba(15, 23, 42, 0.84)');
      sphereGrad.addColorStop(1, 'rgba(217, 119, 6, 0.82)');

      bCtx.beginPath();
      bCtx.arc(cx, cy, r, 0, Math.PI * 2);
      bCtx.fillStyle = sphereGrad;
      bCtx.fill();

      // Back hemisphere meridians
      bCtx.lineWidth = 0.9;
      bCtx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
      for (let lonDeg = 0; lonDeg < 360; lonDeg += 45) {
        bCtx.beginPath();
        let started = false;
        for (let latDeg = -80; latDeg <= 80; latDeg += 16) {
          const pt = projectPt(latDeg, lonDeg);
          if (pt.z <= 0) {
            if (!started) {
              bCtx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              bCtx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        bCtx.stroke();
      }

      // 2. Front Canvas: Front hemisphere meridians, parallels & continents
      fCtx.save();
      fCtx.beginPath();
      fCtx.arc(cx, cy, r, 0, Math.PI * 2);
      fCtx.clip();

      fCtx.lineWidth = 1.05;
      fCtx.strokeStyle = 'rgba(253, 230, 138, 0.42)';
      for (let lonDeg = 0; lonDeg < 360; lonDeg += 45) {
        fCtx.beginPath();
        let started = false;
        for (let latDeg = -80; latDeg <= 80; latDeg += 12) {
          const pt = projectPt(latDeg, lonDeg);
          if (pt.z > 0) {
            if (!started) {
              fCtx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              fCtx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        fCtx.stroke();
      }

      for (let latDeg = -60; latDeg <= 60; latDeg += 30) {
        fCtx.beginPath();
        let started = false;
        for (let lonDeg = 0; lonDeg <= 360; lonDeg += 12) {
          const pt = projectPt(latDeg, lonDeg);
          if (pt.z > 0) {
            if (!started) {
              fCtx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              fCtx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        fCtx.stroke();
      }

      // World Continents on the Front Hemisphere of Kacuna's Globe
      REAL_WORLD_CONTINENTS.forEach((cont) => {
        fCtx.beginPath();
        let visibleCount = 0;
        let started = false;
        for (let i = 0; i < cont.coords.length; i++) {
          const [latDeg, lonDeg] = cont.coords[i];
          const pt = projectPt(latDeg, lonDeg);
          if (pt.z > 0) {
            if (!started) {
              fCtx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              fCtx.lineTo(pt.x, pt.y);
            }
            visibleCount++;
          } else {
            started = false;
          }
        }
        if (visibleCount >= 2) {
          fCtx.closePath();
          fCtx.fillStyle = 'rgba(245, 158, 11, 0.24)';
          fCtx.fill();
          fCtx.lineWidth = 1.1;
          fCtx.strokeStyle = 'rgba(253, 230, 138, 0.68)';
          fCtx.stroke();
        }
      });

      // Glass Specular Highlight Arc on Kacuna's 3D Globe
      const glossGrad = fCtx.createRadialGradient(
        cx - r * 0.36,
        cy - r * 0.36,
        r * 0.02,
        cx - r * 0.22,
        cy - r * 0.22,
        r * 0.58
      );
      glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
      glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      fCtx.beginPath();
      fCtx.arc(cx, cy, r, 0, Math.PI * 2);
      fCtx.fillStyle = glossGrad;
      fCtx.fill();
      fCtx.restore();

      // Golden 3D Globe Outer Rim
      fCtx.beginPath();
      fCtx.arc(cx, cy, r, 0, Math.PI * 2);
      fCtx.lineWidth = 2.2;
      fCtx.strokeStyle = 'rgba(253, 230, 138, 0.85)';
      fCtx.stroke();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div
      className={`relative ${sizeClass} rounded-full flex items-center justify-center select-none`}
    >
      {/* Golden-Celestial 3D Globe Aura */}
      <div
        className={`pointer-events-none absolute -inset-1.5 rounded-full blur-[5px] transition-opacity duration-300 ${
          speaking && !stopped ? 'opacity-95 animate-pulse' : 'opacity-75'
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(212,164,74,0.52) 0%, rgba(168,124,42,0.28) 55%, rgba(0,0,0,0) 100%)',
        }}
      />

      {/* 1. Back Hemisphere of the 3D Globe */}
      <canvas
        ref={backGlobeCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-10 rounded-full"
      />

      {/* 2. Seated Chacham Kacuna (or custom centered emblem) Inside the Center of the 3D Globe */}
      <div
        className={`relative z-20 ${
          children ? 'w-full h-full flex-col gap-0.5' : 'w-[76%] h-[76%]'
        } flex items-center justify-center transition-transform duration-300 ${
          speaking && !stopped ? 'scale-105' : 'scale-100'
        }`}
      >
        {children ?? (
          <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            <defs>
              <radialGradient id="kacunaCrystalSkin" cx="46%" cy="38%" r="56%">
                <stop offset="0%" stopColor="#FFF1DF" />
                <stop offset="55%" stopColor="#F4CCA4" />
                <stop offset="100%" stopColor="#D49B6A" />
              </radialGradient>
              <linearGradient id="kacunaCrystalBeard" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="70%" stopColor="#F1F5F9" />
                <stop offset="100%" stopColor="#CBD5E1" />
              </linearGradient>
            </defs>

            {/* Royal Golden Cushion Inside the Globe where Kacuna sits */}
            <ellipse cx="50" cy="84" rx="28" ry="8" fill="#F59E0B" opacity="0.82" />
            <ellipse cx="50" cy="82" rx="23" ry="5.5" fill="#FEF08A" opacity="0.92" />

            {/* Seated Body & White-Blue Tallit Robe */}
            <path
              d="M26 79 C28 58 38 53 50 53 C62 53 72 58 74 79 Z"
              fill="#FFFFFF"
              stroke="#93C5FD"
              strokeWidth="1.6"
            />
            <path d="M35 56 L32 77 M65 56 L68 77" stroke="#1D4ED8" strokeWidth="2.4" />
            <path d="M39 55 L50 66 L61 55" fill="none" stroke="#3B82F6" strokeWidth="1.8" />

            {/* Crossed Legs in Seated Posture */}
            <path
              d="M28 79 Q50 88 72 79"
              fill="none"
              stroke="#1E293B"
              strokeWidth="5"
              strokeLinecap="round"
            />

            {/* Open Golden Sefer / Book on Lap */}
            <rect
              x="35"
              y="66"
              width="30"
              height="11"
              rx="2"
              fill="#FFFBEB"
              stroke="#D97706"
              strokeWidth="1.5"
            />
            <line x1="50" y1="66" x2="50" y2="77" stroke="#D97706" strokeWidth="1.3" />

            {/* Seated Scholar Head */}
            <circle
              cx="50"
              cy="35"
              r="15.5"
              fill="url(#kacunaCrystalSkin)"
              stroke="#C28858"
              strokeWidth="1"
            />

            {/* Golden-Crowned Velvet Kippah */}
            <path
              d="M34 29 Q50 13 66 29 Z"
              fill="#1E3A8A"
              stroke="#FBBF24"
              strokeWidth="1.8"
            />
            <circle cx="50" cy="19.5" r="2.3" fill="#FEF08A" />

            {/* Twinkling Eyes */}
            <circle cx="44" cy="34" r="2.1" fill="#0F172A" />
            <circle cx="56" cy="34" r="2.1" fill="#0F172A" />
            <circle cx="43.3" cy="33.2" r="0.8" fill="#FFFFFF" />
            <circle cx="55.3" cy="33.2" r="0.8" fill="#FFFFFF" />

            {/* Flowing White Beard */}
            <path
              d="M36 39 C36 54 43 63 50 64 C57 63 64 54 64 39 C59 44 55 45 50 45 C45 45 41 44 36 39 Z"
              fill="url(#kacunaCrystalBeard)"
              stroke="#CBD5E1"
              strokeWidth="0.9"
            />

            {/* Smiling / Speaking Mouth */}
            {speaking && !stopped ? (
              <ellipse cx="50" cy="44.5" rx="3.2" ry="2.1" fill="#991B1B" />
            ) : (
              <path
                d="M46 44 Q50 47 54 44"
                fill="none"
                stroke="#92400E"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            )}
          </svg>
        )}
      </div>

      {/* 3. Front Hemisphere of the Rotating 3D Globe (Meridians, Continents & Glass Specular Glint rotating over Kacuna!) */}
      <canvas
        ref={frontGlobeCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-30 rounded-full"
      />
    </div>
  );
};

interface KacunaGeminiSource {
  realmId: SacredRealmId;
  bookId?: string;
  chapter?: number;
  tractateId?: string;
  dafId?: string;
  section?: string;
  labelKa: string;
  labelHe: string;
  quoteHe: string;
  explanationKa: string;
}

interface KacunaDirectNavShortcut {
  labelKa: string;
  realmId: SacredRealmId;
  bookId?: string;
  chapter?: number;
  tractateId?: string;
  dafId?: string;
}

interface KacunaZmanimSnapshot {
  cityKa: string;
  cityEn: string;
  tzid: string;
  dateIso: string;
  items: Array<{ key: string; labelKa: string; timeLocal: string }>;
  sourceUrl: string;
}

interface KacunaGeminiSearchResult {
  question: string;
  topicKind?: string;
  needsRag?: boolean;
  activeDafAttached?: boolean;
  searchPhase?: 'calendar' | 'fast-chat' | 'rag-search';
  interruptionAckKa?: string;
  answerKa: string;
  summaryHe: string;
  sugyaAnalysisKa?: string;
  geonimKa?: string;
  rishonimKa?: string;
  acharonimKa?: string;
  acharoneiAcharonimKa?: string;
  unverifiedNotesKa?: string;
  zmanimData?: KacunaZmanimSnapshot;
  keyPointsKa: string[];
  halachaTakeawayKa: string;
  sources: KacunaGeminiSource[];
  webSources: { title: string; uri: string }[];
  directNavShortcut?: KacunaDirectNavShortcut;
}

const KACUNA_QUICK_QUESTIONS: { label: string; query: string }[] = [
  {
    label: '❓ კრიათ შმას დრო',
    query: 'როდის იწყება საღამოს კრიათ შმას კითხვა და რას ამბობს ბერახოთ 2a?',
  },
  {
    label: '🕯️ ხანუქის სასწაული',
    query: 'რა არის ხანუქა და როგორ ვანთებთ სანთლებს ტრაქტატ შაბათის 21b-ის მიხედვით?',
  },
  {
    label: '🌧️ 3 გასაღები (თაანით)',
    query: 'რა არის სამი გასაღები უფლის ხელში ტრაქტატ თაანითის 2a დაფის მიხედვით?',
  },
  {
    label: '📜 ბერეშითი 1',
    query: 'რას გვასწავლის თორის პირველი თავი (ბერეშითი) და რაშის კომენტარი სამყაროს შექმნაზე?',
  },
  {
    label: '⚖️ რამბამი და შულხან ყარუხი',
    query: 'რა არის რამბამის იესოდეი ჰათორასა და შულხან ყარუხის პირველი კანონი?',
  },
];

const KACUNA_DEBATE_CHIPS: Array<{ mode: KacunaFollowUpMode; label: string; prompt: string }> = [
  { mode: 'clarify', label: 'დააზუსტე', prompt: 'უფრო მკაფიოდ და კონკრეტული ახსნით დააზუსტე წინა პასუხი სრული მრავალდონიანი კონტექსტით.' },
  { mode: 'deeper', label: 'უფრო ღრმად', prompt: 'ჩაუღრმავდი ამ საკითხს კიდევ უფრო ღრმად — დაამატე ძირითადი გარჩევა, ნიუანსები და სრული მრავალდონიანი ანალიზი.' },
  { mode: 'more-sources', label: 'მეტი წყარო', prompt: 'მოიყვანე დამატებითი გადამოწმებული პირველწყაროები და წიგნები ამ თემაზე.' },
  { mode: 'debate', label: 'შევეკამათოთ', prompt: 'წარმოადგინე ყველაზე ძლიერი საპირისპირო არგუმენტი და გამართე სრული მრავალდონიანი დისკუსია.' },
  { mode: 'correct', label: 'სხვა კუთხით', prompt: 'გააანალიზე შესაძლო უზუსტობა და ახსენი ეს საკითხი სხვა კუთხით სრული მრავალდონიანი ანალიზით.' },
  { mode: 'example', label: 'მაგალითი', prompt: 'მოიყვანე ცხადი, ცხოვრებისეული მაგალითი და პრაქტიკული გამოყენება სრული ანალიზის კონტექსტში.' },
  { mode: 'compare', label: 'შეადარე', prompt: 'შეადარე მთავარი ავტორების, კომენტატორებისა და თაობების პოზიციები და მკაფიოდ აჩვენე განსხვავებები.' },
  { mode: 'summary', label: 'მოკლედ', prompt: 'შეაჯამე მთავარი აზრი მოკლედ, მკაფიოდ და თაობების ძირითადი კონტექსტით.' },
];

const KacunaGeminiResultPanel: React.FC<{
  loading: boolean;
  searchPhase?: 'idle' | 'calendar' | 'fast-chat' | 'rag-search';
  result: KacunaGeminiSearchResult | null;
  activeModeLabel?: string;
  canResumeOrRepeat?: boolean;
  onClear: () => void;
  onSpeakText: (text: string) => void;
  onSelectSource: (src: KacunaGeminiSource) => void;
  onExecuteShortcut?: (shortcut: KacunaDirectNavShortcut) => void;
  onFollowUp?: (mode: KacunaFollowUpMode, prompt: string) => void;
  onPlaybackAction?: (action: 'repeat' | 'resume') => void;
}> = ({
  loading,
  searchPhase = 'rag-search',
  result,
  activeModeLabel,
  canResumeOrRepeat,
  onClear,
  onSpeakText,
  onSelectSource,
  onExecuteShortcut,
  onFollowUp,
  onPlaybackAction,
}) => {
  if (loading) {
    const loadingTitle =
      searchPhase === 'calendar'
        ? 'მოწმდება ებრაული კალენდარი...'
        : searchPhase === 'fast-chat'
          ? 'მზადდება სწრაფი პასუხი...'
          : 'ჭკვიანი ეძებს წყაროებში...';
    const loadingSubtitle =
      searchPhase === 'calendar'
        ? 'დღევანდელი თარიღი და კალენდარული სტატუსი'
        : searchPhase === 'fast-chat'
          ? 'მოკლე პასუხი წყაროების ძიების გარეშე'
          : 'მოწმდება თორის, თალმუდის, ჰალახისა და Google Search-ის წყაროები';
    return (
      <div className="relative z-10 mt-2.5 rounded-xl bg-white/90 border border-amber-300/90 p-3 shadow-inner flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shrink-0 shadow">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-black text-amber-900 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
            <span>{loadingTitle}</span>
          </div>
          <p className="text-[10.5px] font-bold text-slate-700 leading-snug mt-0.5">
            {loadingSubtitle}
          </p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  const hasGroundedSources =
    (Array.isArray(result.sources) && result.sources.length > 0) ||
    (Array.isArray(result.webSources) && result.webSources.length > 0);
  const resultBadgeLabel =
    result.topicKind === 'calendar'
      ? 'ებრაული კალენდარი'
      : result.needsRag === false && !hasGroundedSources
        ? 'სწრაფი პასუხი'
        : hasGroundedSources
          ? 'Gemini ძიება'
          : 'ჭკვიანი პასუხი';

  return (
    <div className="relative z-10 mt-2.5 rounded-2xl bg-white/92 border-2 border-amber-300/90 p-2.5 sm:p-3 shadow-lg max-h-[50vh] sm:max-h-[54vh] overflow-y-auto space-y-2.5 text-slate-900">
      {/* Top Result Header Bar */}
      <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-amber-900/15">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[9.5px] font-black tracking-wide flex items-center gap-1 shrink-0 shadow-xs">
            <Sparkles className="w-2.5 h-2.5" />
            <span>{resultBadgeLabel}</span>
          </span>
          {activeModeLabel && result.needsRag !== false && (
            <span className="px-2 py-0.5 rounded-full bg-amber-950 text-amber-200 border border-amber-500/50 text-[9.5px] font-black shrink-0">
              {activeModeLabel}
            </span>
          )}
          <span className="text-[10.5px] font-black text-slate-800 truncate">
            „{result.question}“
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-raw-btn="true"
            onClick={() => onSpeakText(buildFullAnalysisSpeechText(result) || result.answerKa)}
            title="მთლიანი ანალიზის წაკითხვა ხმით"
            className="px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-[9.5px] font-black flex items-center gap-1 cursor-pointer"
          >
            <Volume2 className="w-3 h-3 text-amber-700" />
            <span>წაკითხვა</span>
          </button>
          <button
            type="button"
            data-raw-btn="true"
            onClick={onClear}
            title="შედეგის გასუფთავება"
            className="px-1.5 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-[9.5px] font-extrabold cursor-pointer"
          >
            გასუფთავება
          </button>
        </div>
      </div>

      {/* Optional Direct Navigation Shortcut Banner if query also matched a realm/tractate */}
      {result.directNavShortcut && onExecuteShortcut && (
        <button
          type="button"
          data-raw-btn="true"
          onClick={() => onExecuteShortcut(result.directNavShortcut!)}
          className="w-full px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#2A2D36] to-[#17191F] border border-[#D4A44A]/70 hover:brightness-110 text-[#F6DC8C] text-[11px] font-black flex items-center justify-between gap-2 shadow cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">
              პირდაპირ გადასვლა: {result.directNavShortcut.labelKa}
            </span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      )}

      {/* Optional Interruption Acknowledgment Banner */}
      {result.interruptionAckKa && result.interruptionAckKa.trim() && (
        <div className="rounded-xl bg-[#2A1D0F]/95 border border-amber-300/60 px-2.5 py-2 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 mb-0.5">
            საუბარში ჩაჭრის პასუხი
          </div>
          <p className="text-[11px] font-bold text-amber-50 leading-snug">
            {result.interruptionAckKa}
          </p>
        </div>
      )}

      {/* Optional Verified Live Zmanim Card */}
      {result.zmanimData && result.zmanimData.items?.length > 0 && (
        <div className="rounded-xl bg-[#112420]/95 border border-emerald-400/55 p-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
              დღევანდელი ზმანიმები • {result.zmanimData.cityKa}
            </span>
            <span className="text-[10px] font-bold text-emerald-200/80">
              {result.zmanimData.dateIso}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {result.zmanimData.items.map((z) => (
              <div
                key={z.key}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#0B1916]/85 border border-emerald-500/30 px-2 py-1 text-[10.5px]"
              >
                <span className="font-semibold text-emerald-100 truncate">{z.labelKa}</span>
                <span className="font-black text-amber-200 shrink-0 tabular-nums">{z.timeLocal}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. Main Structured Answer Card */}
      <div className="rounded-xl bg-gradient-to-br from-[#2A1B10]/95 via-[#1F140D]/95 to-[#150D08]/98 border border-amber-400/50 p-2.5 shadow-md">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
            <BookOpen className="w-3 h-3 text-amber-400" />
            <span>1. მთავარი პასუხი • העיקר</span>
          </span>
        </div>
        <p className="text-[11.5px] sm:text-xs font-bold leading-relaxed text-amber-100">
          {result.answerKa}
        </p>
        {result.summaryHe && (
          <div
            dir="rtl"
            className="mt-2 pt-1.5 border-t border-amber-500/30 text-[11.5px] font-serif font-bold text-amber-200 leading-relaxed"
          >
            {result.summaryHe}
          </div>
        )}
      </div>

      {/* Interactive Debate / Deepening Follow-Up Chips & Instant Replay Controls */}
      {(onFollowUp || (onPlaybackAction && canResumeOrRepeat)) && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {onPlaybackAction && canResumeOrRepeat && (
            <>
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onClick={() => onPlaybackAction('resume')}
                className="shrink-0 rounded-full border border-emerald-400/60 bg-[#142A1E]/95 hover:bg-[#1C3B2A] px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-100 cursor-pointer transition-colors"
              >
                გააგრძელე
              </button>
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onClick={() => onPlaybackAction('repeat')}
                className="shrink-0 rounded-full border border-sky-400/60 bg-[#142230]/95 hover:bg-[#1D3146] px-2.5 py-1 text-[10.5px] font-extrabold text-sky-100 cursor-pointer transition-colors"
              >
                გაიმეორე
              </button>
            </>
          )}
          {onFollowUp &&
            KACUNA_DEBATE_CHIPS.map((chip) => (
              <button
                key={chip.mode}
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onClick={() => onFollowUp(chip.mode, chip.prompt)}
                className="shrink-0 rounded-full border border-amber-400/50 bg-[#2E1E12]/92 hover:bg-[#432B19] px-2.5 py-1 text-[10.5px] font-extrabold text-amber-100 cursor-pointer transition-colors"
              >
                {chip.label}
              </button>
            ))}
        </div>
      )}

      {/* Multi-era Historical Analysis Cards */}
      {(
        [
          {
            key: 'sugya',
            title: 'სუგიას აგებულება • תורה / משנה / גמרא',
            text: result.sugyaAnalysisKa,
            boxClass: 'bg-[#21160F]/92 border-amber-400/35',
            titleClass: 'text-amber-300',
          },
          {
            key: 'geonim',
            title: 'გეონიმის პერიოდი • גאונים',
            text: result.geonimKa,
            boxClass: 'bg-[#221912]/92 border-orange-400/35',
            titleClass: 'text-orange-300',
          },
          {
            key: 'rishonim',
            title: 'რიშონიმის კომენტარები • ראשונים',
            text: result.rishonimKa,
            boxClass: 'bg-[#18212C]/92 border-sky-400/35',
            titleClass: 'text-sky-300',
          },
          {
            key: 'acharonim',
            title: 'ახარონიმი და კოდექსები • אחרונים',
            text: result.acharonimKa,
            boxClass: 'bg-[#211829]/92 border-purple-400/35',
            titleClass: 'text-purple-300',
          },
          {
            key: 'acharonei-acharonim',
            title: 'ახარონე ახარონიმი • אחרוני אחרונים',
            text: result.acharoneiAcharonimKa,
            boxClass: 'bg-[#192322]/92 border-teal-400/35',
            titleClass: 'text-teal-300',
          },
        ] as const
      )
        .filter((layer) => Boolean(layer.text && layer.text.trim()))
        .map((layer) => (
          <div
            key={layer.key}
            className={`rounded-xl border p-2.5 shadow-xs ${layer.boxClass}`}
          >
            <div className={`text-[10px] font-black uppercase tracking-wider mb-1 ${layer.titleClass}`}>
              {layer.title}
            </div>
            <p className="text-[11px] font-semibold text-stone-100 leading-relaxed whitespace-pre-line">
              {layer.text}
            </p>
          </div>
        ))}

      {/* 2. Organized Key Points */}
      {result.keyPointsKa && result.keyPointsKa.length > 0 && (
        <div className="rounded-xl bg-[#20150D]/90 border border-amber-500/35 p-2.5 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 mb-1.5 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-amber-400" />
            <span>2. ძირითადი პუნქტები • დალაგებული ანალიზი</span>
          </div>
          <div className="space-y-1.5">
            {result.keyPointsKa.map((pt, idx) => (
              <div
                key={`kacuna-kp-${idx}`}
                className="flex items-start gap-2 rounded-lg bg-[#2D1E13]/90 border border-amber-500/25 px-2 py-1.5"
              >
                <span className="w-4 h-4 rounded-full bg-amber-500 text-[#180E05] text-[9.5px] font-black flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span className="text-[11px] font-bold text-stone-200 leading-snug">
                  {pt}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Halachic / Practical Takeaway */}
      {result.halachaTakeawayKa && (
        <div className="rounded-xl bg-[#14261B]/90 border border-emerald-500/50 p-2.5 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 mb-1">
            ⚖️ 3. დასკვნა და პრაქტიკული აზრი • הלכה למעשה
          </div>
          <p className="text-[11px] font-extrabold text-emerald-100 leading-snug">
            {result.halachaTakeawayKa}
          </p>
        </div>
      )}

      {result.unverifiedNotesKa && result.unverifiedNotesKa.trim() && (
        <div className="rounded-xl bg-[#2B2012]/95 border border-amber-500/40 p-2.5 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 mb-1">
            გადამოწმების შენიშვნა • בפנים
          </div>
          <p className="text-[10.5px] font-semibold text-amber-100/95 leading-snug">
            {result.unverifiedNotesKa}
          </p>
        </div>
      )}

      {/* 4. Clickable Sacred Library Sources */}
      {result.sources && result.sources.length > 0 && (
        <div className="rounded-xl bg-[#22160E]/90 border border-amber-500/40 p-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 mb-1.5">
            📚 4. წყაროები (დააჭირეთ ან თქვით: „გადადი პირველ წყაროზე“)
          </div>
          <div className="space-y-1.5">
            {result.sources.map((src, idx) => (
              <button
                key={`kacuna-src-${idx}`}
                type="button"
                data-raw-btn="true"
                onClick={() => onSelectSource(src)}
                className="w-full text-left rounded-xl bg-[#2D1D12]/90 hover:bg-[#3D2719] border border-amber-500/40 hover:border-amber-400 p-2 transition-all cursor-pointer shadow-2xs group"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-black text-amber-200 group-hover:text-amber-100 truncate">
                    {src.labelKa}
                  </span>
                  <span
                    dir="rtl"
                    className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/60 text-[10px] font-serif font-bold text-amber-200 shrink-0"
                  >
                    {src.labelHe}
                  </span>
                </div>
                {src.quoteHe && (
                  <div
                    dir="rtl"
                    className="mt-1 text-[11px] font-serif font-bold text-amber-200/90 bg-[#1A1009]/80 px-2 py-0.5 rounded border border-amber-500/30"
                  >
                    „{src.quoteHe}“
                  </div>
                )}
                {src.explanationKa && (
                  <p className="mt-1 text-[10.5px] font-bold text-stone-300 leading-snug">
                    {src.explanationKa}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5. Grounded Web Sources from Gemini Google Search */}
      {result.webSources && result.webSources.length > 0 && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-stone-700 mb-1.5 flex items-center gap-1">
            <ExternalLink className="w-3 h-3 text-[#9A6D14]" />
            <span>5. ვებ-წყაროები და ონლაინ წიგნები (Google Search / Open Library)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {result.webSources.map((ws, idx) => (
              <a
                key={`kacuna-ws-${idx}`}
                href={ws.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded-lg bg-[#FAF8F4] hover:bg-[#EFECE5] border border-[#C89B3C]/50 text-[10px] font-extrabold text-[#1A1C22] flex items-center gap-1 max-w-full truncate"
              >
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">{ws.title}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Multi-origin spawn points so spheres emerge from several distinct places,
// sway left and right, and join the rotating chain around the globe
const MULTI_SPAWN_ORIGINS: { xRatio: number; yRatio: number }[] = [
  { xRatio: -0.42, yRatio: 0.56 }, // Bottom-left cluster
  { xRatio: 0.42, yRatio: 0.56 },  // Bottom-right cluster
  { xRatio: -0.22, yRatio: 0.64 }, // Lower-mid-left cluster
  { xRatio: 0.22, yRatio: 0.64 },  // Lower-mid-right cluster
  { xRatio: 0.0, yRatio: 0.68 },   // Center-bottom cluster
];

// Global session flag so Kacuna greets ONLY ONCE on the Orbs screen ("საკმარისია ერთხელ")
let hasKacunaGreetedOnceGlobal = false;

export const GalacticGlobeAndAiGreeter: React.FC<GalacticGlobeAndAiGreeterProps> = ({
  isGlobeOpen,
  onCloseGlobe,
  onOpenGlobe,
  onSelectRealm,
  activeRealm,
  bottomSheetExpanded = false,
  isDark = false,
  hasOverlayModalOpen = false,
  onOpenSettings,
  onOpenOfflineLibrary,
  onOpenCascadingSelector,
  onOpenSearchSheet,
  onOpenVoiceAi,
  onOpenExportModal,
  onOpenAuthModal,
  onOpenDedicationModal,
  theme,
  onToggleTheme,
  uiLang,
  onChangeUiLang,
  onlineCount,
  enableAutoSpeak = false,
  onToggleAutoSpeak,
  activeDafContext,
  onFocusSource,
}) => {
  const [isMainMenuOpen, setIsMainMenuOpen] = useState<boolean>(false);
  useEffect(() => {
    if (!isGlobeOpen) {
      setIsMainMenuOpen(false);
    }
  }, [isGlobeOpen]);
  const [externalSheetExpanded, setExternalSheetExpanded] = useState<boolean>(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSheetChange = (ev: Event) => {
      const customEv = ev as CustomEvent<{ expanded?: boolean }>;
      setExternalSheetExpanded(Boolean(customEv.detail?.expanded));
    };
    window.addEventListener('bottom-sheet-expanded-change', onSheetChange);
    return () => window.removeEventListener('bottom-sheet-expanded-change', onSheetChange);
  }, []);
  const isAnyBottomSheetExpanded = bottomSheetExpanded || externalSheetExpanded;
  // 3D Sphere & Orbiting Glass Orbs rotation state (in radians)
  const [rotYaw, setRotYaw] = useState<number>(0.45);
  const [rotPitch, setRotPitch] = useState<number>(0.16);
  const [isUserTouchingGlobe, setIsUserTouchingGlobe] = useState<boolean>(false);
  const [isSymmetricRingMode, setIsSymmetricRingMode] = useState<boolean>(false);
  const [ringStep, setRingStep] = useState<number>(0);
  const [isTapBloomActive, setIsTapBloomActive] = useState<boolean>(false);
  const [isReturningToOrbit, setIsReturningToOrbit] = useState<boolean>(false);
  const [tapRippleKey, setTapRippleKey] = useState<number>(0);
  // Smooth blend (0 = crown atop globe, 1 = crown inside center of globe when spheres arrange around globe)
  const [crownInsideBlend, setCrownInsideBlend] = useState<number>(0);
  // Active crystal shortcut spheres around the globe (customizable via double-click modal, max 12)
  const [activeOrbIds, setActiveOrbIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('crystal_globe_active_orb_ids_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            let nextList = parsed.slice(0, MAX_ACTIVE_GLOBE_ORBS);
            const alreadyMigrated = window.localStorage.getItem('crystal_globe_sefaria_orb_added_v1');
            if (!alreadyMigrated && !nextList.includes('sefaria-ka')) {
              nextList =
                nextList.length < MAX_ACTIVE_GLOBE_ORBS
                  ? ['sefaria-ka', ...nextList]
                  : ['sefaria-ka', ...nextList.slice(0, MAX_ACTIVE_GLOBE_ORBS - 1)];
              window.localStorage.setItem('crystal_globe_active_orb_ids_v1', JSON.stringify(nextList));
              window.localStorage.setItem('crystal_globe_sefaria_orb_added_v1', '1');
            }
            return nextList;
          }
        }
      } catch {
        // ignore
      }
    }
    return DEFAULT_ACTIVE_ORB_IDS;
  });
  const [isOrbsModalOpen, setIsOrbsModalOpen] = useState<boolean>(false);
  // Multi-origin swaying ascent progress (0 -> 1) when entering the screen OR re-activating arranged spheres
  const [ascendProgress, setAscendProgress] = useState<number>(0);
  const [ascentTriggerKey, setAscentTriggerKey] = useState<number>(0);
  const enterStartPerfRef = useRef<number>(0);
  const lastGlobeTapTimeRef = useRef<number>(0);

  const activeOrbsList = useMemo(() => {
    const list = ALL_CRYSTAL_SHORTCUT_ORBS.filter((o) => activeOrbIds.includes(o.id));
    return list.length > 0 ? list : ALL_CRYSTAL_SHORTCUT_ORBS.slice(0, 11);
  }, [activeOrbIds]);

  const handleToggleOrbId = (orbId: string) => {
    setActiveOrbIds((prev) => {
      let next: string[];
      if (prev.includes(orbId)) {
        if (prev.length <= 3) return prev; // Keep at least 3 spheres around the globe
        next = prev.filter((id) => id !== orbId);
      } else {
        if (prev.length >= MAX_ACTIVE_GLOBE_ORBS) return prev;
        next = [...prev, orbId];
      }
      try {
        window.localStorage.setItem('crystal_globe_active_orb_ids_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    tailBoostUntilRef.current = performance.now() + 900;
  };

  const handleResetDefaultOrbs = () => {
    setActiveOrbIds(DEFAULT_ACTIVE_ORB_IDS);
    try {
      window.localStorage.setItem(
        'crystal_globe_active_orb_ids_v1',
        JSON.stringify(DEFAULT_ACTIVE_ORB_IDS)
      );
    } catch {
      // ignore
    }
    tailBoostUntilRef.current = performance.now() + 900;
  };

  // Cinematic Sphere Selection Animation State:
  // Glides slowly and smoothly to center (2250ms), zooms up to equal globe in size, pulses with crystal resonance (550ms),
  // bursts into a brilliant celestial supernova with shockwaves and stardust (1500ms), then cleanly transitions to the interface.
  const [burstingOrbState, setBurstingOrbState] = useState<{
    orb: (typeof ALL_CRYSTAL_SHORTCUT_ORBS)[number];
    startX: number;
    startY: number;
    startScale: number;
    targetScale: number;
    phase: 'glide' | 'resonate' | 'burst';
    galaxyCenterOffsetY: number;
    sphereDiameter: number;
  } | null>(null);

  const burstAnimationTimersRef = useRef<NodeJS.Timeout[]>([]);
  const [disabledOrbNotice, setDisabledOrbNotice] = useState<{
    labelKa: string;
    ts: number;
  } | null>(null);
  const disabledNoticeTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      burstAnimationTimersRef.current.forEach(clearTimeout);
      burstAnimationTimersRef.current = [];
      if (disabledNoticeTimerRef.current) {
        clearTimeout(disabledNoticeTimerRef.current);
        disabledNoticeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isGlobeOpen) {
      setBurstingOrbState(null);
      setDisabledOrbNotice(null);
      burstAnimationTimersRef.current.forEach(clearTimeout);
      burstAnimationTimersRef.current = [];
      if (disabledNoticeTimerRef.current) {
        clearTimeout(disabledNoticeTimerRef.current);
        disabledNoticeTimerRef.current = null;
      }
    }
  }, [isGlobeOpen]);

  const handleOrbClickWithCinematicBurst = (
    orb: (typeof ALL_CRYSTAL_SHORTCUT_ORBS)[number],
    currentX: number,
    currentY: number,
    currentScale: number,
    sphereDiameter: number,
    galaxyCenterOffsetY: number,
    targetScaleToMatchGlobe: number
  ) => {
    if (burstingOrbState) return;

    if (!isGlobeOrbEnabled(orb.id)) {
      if (disabledNoticeTimerRef.current) {
        clearTimeout(disabledNoticeTimerRef.current);
      }
      setDisabledOrbNotice({ labelKa: orb.mainKa, ts: Date.now() });
      disabledNoticeTimerRef.current = setTimeout(() => {
        setDisabledOrbNotice(null);
        disabledNoticeTimerRef.current = null;
      }, 3200);
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([18, 25, 18]);
        }
      } catch {
        // ignore
      }
      return;
    }

    burstAnimationTimersRef.current.forEach(clearTimeout);
    burstAnimationTimersRef.current = [];

    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([20, 30, 45]);
      }
    } catch {
      // ignore
    }

    // Phase 1: Snappy, responsive glide & zoom to the screen center to equal the globe (280ms)
    setBurstingOrbState({
      orb,
      startX: currentX,
      startY: currentY,
      startScale: currentScale,
      targetScale: targetScaleToMatchGlobe,
      phase: 'glide',
      galaxyCenterOffsetY,
      sphereDiameter,
    });

    // Phase 2: Sits at center and equals the Globe in size — radiant crystal resonance & golden pulse (280ms -> 420ms)
    const tResonate = setTimeout(() => {
      setBurstingOrbState((prev) => (prev ? { ...prev, phase: 'resonate' } : null));
    }, 280);
    burstAnimationTimersRef.current.push(tResonate);

    // Phase 3: Spectacular supernova burst with expanding shockwave rings, stardust shards & light beams (420ms -> 580ms)
    const tBurst = setTimeout(() => {
      setBurstingOrbState((prev) => (prev ? { ...prev, phase: 'burst' } : null));
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([35, 45, 60]);
        }
      } catch {
        // ignore
      }
    }, 420);
    burstAnimationTimersRef.current.push(tBurst);

    // Phase 4: Snappy transition into the selected sacred realm / tractate interface (580ms)
    const tDone = setTimeout(() => {
      onSelectRealm(
        orb.realmId,
        orb.bookEn,
        orb.chapter,
        orb.tractateId,
        orb.dafId
      );
      onCloseGlobe();
      setBurstingOrbState(null);
    }, 580);
    burstAnimationTimersRef.current.push(tDone);
  };

  // Smoothly animate the Crown between the top of the Globe (0) and the exact center inside the Globe (1)
  // whenever spheres arrange around the globe (`isSymmetricRingMode`)
  useEffect(() => {
    let animFrame = 0;
    const target = isSymmetricRingMode ? 1 : 0;
    const stepCrown = () => {
      setCrownInsideBlend((prev) => {
        const diff = target - prev;
        if (Math.abs(diff) < 0.008) return target;
        animFrame = requestAnimationFrame(stepCrown);
        return prev + diff * 0.14;
      });
    };
    animFrame = requestAnimationFrame(stepCrown);
    return () => cancelAnimationFrame(animFrame);
  }, [isSymmetricRingMode]);

  // Trigger multi-origin swaying ascent animation whenever the Spheres Screen opens OR when re-activating arranged spheres
  useEffect(() => {
    if (!isGlobeOpen) {
      setAscendProgress(0);
      return;
    }
    enterStartPerfRef.current = performance.now();
    tailBoostUntilRef.current = performance.now() + 2850;
    setAscendProgress(0);

    let animFrame = 0;
    const DURATION_MS = 2650;
    const tickAscent = (now: number) => {
      const elapsed = now - enterStartPerfRef.current;
      const p = Math.max(0, Math.min(1, elapsed / DURATION_MS));
      setAscendProgress(p);
      if (p < 1) {
        animFrame = requestAnimationFrame(tickAscent);
      }
    };
    animFrame = requestAnimationFrame(tickAscent);
    return () => cancelAnimationFrame(animFrame);
  }, [isGlobeOpen, ascentTriggerKey]);
  const portalRootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 760,
    height: 680,
  });
  const bloomTimeoutRef = useRef<number | null>(null);
  const returnOrbitTimeoutRef = useRef<number | null>(null);
  const wasDraggedRef = useRef<boolean>(false);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    yaw: number;
    pitch: number;
    moved: boolean;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Track celestial particle tails following the spheres as they travel to new positions
  const sphereInterpolatedPosRef = useRef<{ x: number; y: number }[]>([]);
  const celestialParticlesRef = useRef<
    {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      alpha: number;
      decay: number;
      color: string;
    }[]
  >([]);
  const tailBoostUntilRef = useRef<number>(0);

  // Measure interactive stage dimensions so the central globe and symmetrical sphere ring
  // align in exact Euclidean pixel coordinates on every screen size
  useEffect(() => {
    if (!isGlobeOpen || typeof window === 'undefined') return;
    const updateStageSize = () => {
      const el = stageRef.current;
      if (el && el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ width: el.clientWidth, height: el.clientHeight });
      } else {
        setStageSize({ width: window.innerWidth, height: window.innerHeight - 100 });
      }
    };
    updateStageSize();
    window.addEventListener('resize', updateStageSize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      ro = new ResizeObserver(updateStageSize);
      ro.observe(stageRef.current);
    }
    return () => {
      window.removeEventListener('resize', updateStageSize);
      if (ro) ro.disconnect();
    };
  }, [isGlobeOpen]);

  // Toggle between Symmetrical Interlocking Ring around Central Globe and 3D Orbital Motion
  const handleTriggerSymmetricGlobeRing = () => {
    hasTouchedGlobeScreenRef.current = true;
    setShowTouchScreenReminder(false);
    if (touchReminderTimerRef.current) {
      window.clearTimeout(touchReminderTimerRef.current);
      touchReminderTimerRef.current = null;
    }
    setIsUserTouchingGlobe(false);
    setTapRippleKey((k) => k + 1);
    setIsTapBloomActive(true);
    // Activate rich celestial comet particle tail burst while spheres travel
    tailBoostUntilRef.current = performance.now() + 2650;
    if (bloomTimeoutRef.current) {
      window.clearTimeout(bloomTimeoutRef.current);
    }
    bloomTimeoutRef.current = window.setTimeout(() => {
      setIsTapBloomActive(false);
    }, 260);

    setIsSymmetricRingMode((prev) => {
      const nextMode = !prev;
      if (nextMode) {
        // Arranging symmetrically around the central globe (and moving the crown inside the center of the globe!)
        setIsReturningToOrbit(false);
        setRingStep((s) => s % Math.max(1, activeOrbsList.length));
      } else {
        // When tapping the screen again to set arranged spheres back in motion:
        // trigger the multi-origin swaying ascent animation where spheres emerge from several places,
        // sway left and right, and join the rotating chain around the globe!
        setIsReturningToOrbit(true);
        setAscentTriggerKey((k) => k + 1);
        if (returnOrbitTimeoutRef.current) {
          window.clearTimeout(returnOrbitTimeoutRef.current);
        }
        returnOrbitTimeoutRef.current = window.setTimeout(() => {
          setIsReturningToOrbit(false);
        }, 440);
      }
      return nextMode;
    });
  };

  // Interactive event listener on the GalacticGlobeAndAiGreeter portal container:
  // clicking anywhere on the screen outside the spheres toggles symmetrical ring <-> orbital motion
  useEffect(() => {
    if (!isGlobeOpen) return;
    const portalEl = portalRootRef.current;
    if (!portalEl) return;

    const handleAnyPortalTouchOrPointerDown = () => {
      hasTouchedGlobeScreenRef.current = true;
      setShowTouchScreenReminder(false);
      if (touchReminderTimerRef.current) {
        window.clearTimeout(touchReminderTimerRef.current);
        touchReminderTimerRef.current = null;
      }
    };

    const handlePortalClickOutsideSpheres = (e: MouseEvent) => {
      handleAnyPortalTouchOrPointerDown();
      if (wasDraggedRef.current) {
        wasDraggedRef.current = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('[data-globe-sphere="true"]') ||
        target.closest('[data-globe-control="true"]')
      ) {
        return;
      }
      handleTriggerSymmetricGlobeRing();
    };

    portalEl.addEventListener('pointerdown', handleAnyPortalTouchOrPointerDown, { passive: true });
    portalEl.addEventListener('touchstart', handleAnyPortalTouchOrPointerDown, { passive: true });
    portalEl.addEventListener('click', handlePortalClickOutsideSpheres);
    return () => {
      portalEl.removeEventListener('pointerdown', handleAnyPortalTouchOrPointerDown);
      portalEl.removeEventListener('touchstart', handleAnyPortalTouchOrPointerDown);
      portalEl.removeEventListener('click', handlePortalClickOutsideSpheres);
    };
  }, [isGlobeOpen]);

  // AI Character ("კაცუნა") starts MINIMIZED / COMPACT so it never covers the galaxy or Daf
  const [kacunaExpanded, setKacunaExpanded] = useState<boolean>(false);
  const [kacunaStopped, setKacunaStopped] = useState<boolean>(false);
  const [kacunaSpeaking, setKacunaSpeaking] = useState<boolean>(false);
  const [isListeningVoice, setIsListeningVoice] = useState<boolean>(false);
  const [userCommandInput, setUserCommandInput] = useState<string>('');
  const [kacunaMessage, setKacunaMessage] = useState<string>('');
  const [showTouchScreenReminder, setShowTouchScreenReminder] = useState<boolean>(false);
  const [kacunaSearchLoading, setKacunaSearchLoading] = useState<boolean>(false);
  const [kacunaSearchPhase, setKacunaSearchPhase] = useState<
    'idle' | 'calendar' | 'fast-chat' | 'rag-search'
  >('idle');
  const [kacunaSearchResult, setKacunaSearchResult] = useState<KacunaGeminiSearchResult | null>(
    null
  );
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [micStatusNote, setMicStatusNote] = useState<string>('');
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [activeDialogueModeLabel, setActiveDialogueModeLabel] = useState<string>('');
  const [hasSavedReplay, setHasSavedReplay] = useState<boolean>(false);
  const recognitionRef = useRef<{
    stop?: () => void;
    abort?: () => void;
    onresult?: ((e: never) => void) | null;
    onerror?: ((e: never) => void) | null;
    onend?: (() => void) | null;
  } | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const isThinkingRef = useRef<boolean>(false);
  const lastSpokenGuardTextRef = useRef<string>('');
  const lastSpeechEndedAtRef = useRef<number>(0);
  const postSpeechCooldownUntilRef = useRef<number>(0);
  const postSpeechCooldownTimerRef = useRef<number | null>(null);
  const bargeInStartTimerRef = useRef<number | null>(null);
  const kacunaAudioRef = useRef<HTMLAudioElement | null>(null);
  const kacunaSharedAudioRef = useRef<HTMLAudioElement | null>(null);
  const kacunaAudioUnlockedRef = useRef<boolean>(false);
  const kacunaTtsBlobCacheRef = useRef<Map<string, Blob>>(new Map());
  const speechSessionIdRef = useRef<number>(0);
  const kacunaSearchAbortRef = useRef<AbortController | null>(null);
  const kacunaHistoryRef = useRef<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const spokenSoFarRef = useRef<string>('');
  const lastFullSpeechRef = useRef<string>('');
  const lastChunksRef = useRef<string[]>([]);
  const lastChunkIndexRef = useRef<number>(0);
  const lastCompactOnSpeakRef = useRef<boolean>(false);
  const ackPlayingRef = useRef<boolean>(false);
  const pendingAfterAckSpeechRef = useRef<string | null>(null);
  const pendingAfterAckCompactRef = useRef<boolean>(false);
  const bargeInResumeTimerRef = useRef<number | null>(null);
  const pendingInterruptionRef = useRef<{
    wasInterrupted: boolean;
    spokenSoFar: string;
    previousFullAnswer: string;
  } | null>(null);
  const genieSessionActiveRef = useRef<boolean>(true);
  const activeDafContextRef = useRef(activeDafContext);
  activeDafContextRef.current = activeDafContext;
  const lastTurnDafScopedRef = useRef<boolean>(false);
  isThinkingRef.current = kacunaSearchLoading;

  const abortVoiceRecognitionNow = () => {
    if (bargeInStartTimerRef.current !== null) {
      window.clearTimeout(bargeInStartTimerRef.current);
      bargeInStartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (typeof rec.abort === 'function') {
          rec.abort();
        } else {
          rec.stop?.();
        }
      } catch {
        try {
          rec.stop?.();
        } catch {
          // ignore
        }
      }
    }
    setIsListeningVoice(false);
    setLiveTranscript('');
  };

  const setKacunaSpeakingSync = (next: boolean, spokenText?: string) => {
    if (next) {
      abortVoiceRecognitionNow();
      isSpeakingRef.current = true;
      if (spokenText) {
        lastSpokenGuardTextRef.current = spokenText;
      }
      setKacunaSpeaking(true);
      return;
    }
    if (isSpeakingRef.current || spokenText) {
      lastSpeechEndedAtRef.current = Date.now();
      const candidateText = spokenText || spokenSoFarRef.current || lastFullSpeechRef.current;
      if (candidateText) {
        lastSpokenGuardTextRef.current = candidateText;
      }
      postSpeechCooldownUntilRef.current = Date.now() + POST_SPEECH_COOLDOWN_MS;
      if (postSpeechCooldownTimerRef.current !== null) {
        window.clearTimeout(postSpeechCooldownTimerRef.current);
      }
      postSpeechCooldownTimerRef.current = window.setTimeout(() => {
        postSpeechCooldownTimerRef.current = null;
      }, POST_SPEECH_COOLDOWN_MS);
    }
    isSpeakingRef.current = false;
    setKacunaSpeaking(false);
  };
  const [dialogDragOffset, setDialogDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDialogDragging, setIsDialogDragging] = useState<boolean>(false);
  const dialogDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastAt: number;
    velocityX: number;
    velocityY: number;
    moved: boolean;
  } | null>(null);

  const resetDialogDrag = () => {
    dialogDragRef.current = null;
    setIsDialogDragging(false);
    setDialogDragOffset({ x: 0, y: 0 });
  };

  const handleDialogDragStart = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement)?.closest('button, input, textarea, a')) return;
    dialogDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastAt: performance.now(),
      velocityX: 0,
      velocityY: 0,
      moved: false,
    };
    setIsDialogDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues on older mobile browsers
    }
  };

  const handleDialogDragMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dialogDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastAt);
    drag.velocityX = (e.clientX - drag.lastX) / elapsed;
    drag.velocityY = (e.clientY - drag.lastY) / elapsed;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastAt = now;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) >= 6) drag.moved = true;
    const maxX = Math.max(100, window.innerWidth * 0.45);
    const maxY = Math.max(100, window.innerHeight * 0.45);
    setDialogDragOffset({
      x: Math.max(-maxX, Math.min(maxX, dx)),
      y: Math.max(-36, Math.min(maxY, dy)),
    });
  };

  const handleDialogDragEnd = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dialogDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    const dx = e.clientX - drag.startX;
    const projectedX = e.clientX + drag.velocityX * 160;
    const projectedY = e.clientY + drag.velocityY * 160;
    const fastPullDown = drag.velocityY >= 0.45 && dy >= 52;
    const pulledFarDown = dy >= 105;
    const pulledToEdge = Math.abs(dx) >= 120;
    const fastFlickToEdge =
      Math.hypot(drag.velocityX, drag.velocityY) >= 0.8 &&
      (projectedX <= 24 ||
        projectedX >= window.innerWidth - 24 ||
        projectedY >= window.innerHeight - 24);
    resetDialogDrag();
    if (drag.moved && (fastPullDown || pulledFarDown || pulledToEdge || fastFlickToEdge)) {
      // Close ONLY the Kacuna dialog window — leave the animated rabbi active on screen.
      setKacunaExpanded(false);
    }
  };

  const pendingAutoSpeakRef = useRef<{ text?: string; preset?: string } | null>(null);
  const hasAutoGreetedGlobeRef = useRef<boolean>(false);
  const hasTouchedGlobeScreenRef = useRef<boolean>(false);
  const touchReminderTimerRef = useRef<number | null>(null);
  const lastGenieGreetingAtRef = useRef<number>(-Infinity);
  const lastOrbsTapAtRef = useRef<number>(0);
  const [voiceRecoveryState, setVoiceRecoveryState] = useState<KacunaVoiceRecoveryState | null>(
    null
  );
  const [allowAnyBrowserVoiceSession, setAllowAnyBrowserVoiceSession] = useState<boolean>(false);
  const allowAnyBrowserVoiceSessionRef = useRef<boolean>(false);
  allowAnyBrowserVoiceSessionRef.current = allowAnyBrowserVoiceSession;
  const activeBrowserUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const browserSpeechCancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      browserSpeechCancelRef.current?.();
      browserSpeechCancelRef.current = null;
      activeBrowserUtteranceRef.current = null;
    };
  }, []);
  const speakKacunaVoiceRef = useRef<
    | ((options: {
        text?: string;
        preset?: string;
        lang?: KacunaLang;
        force?: boolean;
        startChunkIndex?: number;
        isAck?: boolean;
        isGreeting?: boolean;
        compactOnSpeak?: boolean;
        onComplete?: () => void;
      }) => void)
    | null
  >(null);
  const handleProcessUserAnswerRef = useRef<
    ((rawText: string, origin?: KacunaRequestOrigin) => void) | null
  >(null);
  const handleAskKacunaGeminiRef = useRef<
    | ((
        rawQuery: string,
        options?: {
          followUpMode?: KacunaFollowUpMode;
          playInstantAck?: boolean;
          origin?: KacunaRequestOrigin;
        }
      ) => Promise<void>)
    | null
  >(null);
  const handlePlaybackActionRef = useRef<((action: 'repeat' | 'resume') => void) | null>(null);
  const kacunaEmbeddedOwnerRef = useRef<'chavruta' | null>(null);
  const isGlobeOpenRef = useRef<boolean>(isGlobeOpen);
  isGlobeOpenRef.current = isGlobeOpen;

  const greetingInfo = useMemo(() => getTimeBasedGeorgianGreeting(), []);

  // Preload current time-based greeting WAV and prompt WAV when the 3D Orbs screen is active.
  useEffect(() => {
    if (!isGlobeOpen || typeof window === 'undefined' || typeof fetch !== 'function') return;
    const urls = [`/tts-cache/${greetingInfo.presetAudio}.wav`, '/tts-cache/kacuna-prompt.wav'];
    urls.forEach((url) => {
      void fetch(url).catch(() => {
        // Best-effort cache warm
      });
    });
  }, [isGlobeOpen, greetingInfo.presetAudio]);

  // Auto-close Kacuna dialog smoothly when user taps/clicks outside the window (single listener)
  useEffect(() => {
    if (!kacunaExpanded) {
      resetDialogDrag();
      return;
    }
    const handleOutsideInteraction = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-kacuna-dialog="true"]') ||
        target?.closest('[data-kacuna-toggle="true"]') ||
        target?.closest('[data-globe-sphere="true"]') ||
        target?.closest('[data-smart-kacuna-genie-prototype="true"]')
      ) {
        return;
      }
      setKacunaExpanded(false);
    };

    const timer = window.setTimeout(() => {
      window.addEventListener('pointerdown', handleOutsideInteraction, { passive: true });
    }, 50);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', handleOutsideInteraction);
    };
  }, [kacunaExpanded]);

  useEffect(() => {
    const stopActiveKacunaAudio = () => {
      speechSessionIdRef.current += 1;
      pendingAutoSpeakRef.current = null;
      ackPlayingRef.current = false;
      pendingAfterAckSpeechRef.current = null;
      try {
        if (kacunaAudioRef.current) {
          kacunaAudioRef.current.onended = null;
          kacunaAudioRef.current.onerror = null;
          kacunaAudioRef.current.onpause = null;
          kacunaAudioRef.current.pause();
          kacunaAudioRef.current.currentTime = 0;
          kacunaAudioRef.current = null;
        }
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
      setKacunaSpeakingSync(false);
    };

    const handleToggleKacuna = () => {
      setKacunaStopped(false);
      setKacunaExpanded((prev) => !prev);
    };

    const handleGenieOpen = () => {
      genieSessionActiveRef.current = true;
      setMicStatusNote('');
      setLiveTranscript('');
      const now = performance.now();
      // Deduplicate synchronous user-gesture greeting + lazy chunk mount open event.
      if (now - lastGenieGreetingAtRef.current < 2500) return;
      lastGenieGreetingAtRef.current = now;
      setKacunaStopped(false);
      if (isGlobeOpenRef.current) {
        setKacunaMessage(
          `${greetingInfo.greetingKa} (${greetingInfo.greetingHe}) გისმენთ! მითხარით კითხვა ან ბრძანება.`
        );
        speakKacunaVoiceRef.current?.({
          preset: greetingInfo.presetAudio,
          text: greetingInfo.spokenTextKa,
          isGreeting: true,
          compactOnSpeak: false,
        });
      } else {
        // Outside the main 3D Orbs screen, opening always says only "გისმენთ" without shrinking.
        setKacunaMessage('გისმენთ');
        speakKacunaVoiceRef.current?.({
          text: 'გისმენთ',
          isGreeting: true,
          compactOnSpeak: false,
        });
      }
    };

    const handleGenieClose = () => {
      // Immediately lock the session and abort any pending Gemini analysis so delayed responses never speak after folding.
      genieSessionActiveRef.current = false;
      lastGenieGreetingAtRef.current = 0;
      if (bargeInResumeTimerRef.current !== null) {
        window.clearTimeout(bargeInResumeTimerRef.current);
        bargeInResumeTimerRef.current = null;
      }
      if (kacunaSearchAbortRef.current) {
        kacunaSearchAbortRef.current.abort();
        kacunaSearchAbortRef.current = null;
      }
      setKacunaSearchLoading(false);
      setKacunaSearchPhase('idle');
      setKacunaStopped(true);
      setLiveTranscript('');
      stopActiveKacunaAudio();
      if (postSpeechCooldownTimerRef.current !== null) {
        window.clearTimeout(postSpeechCooldownTimerRef.current);
        postSpeechCooldownTimerRef.current = null;
      }
      postSpeechCooldownUntilRef.current = 0;
      abortVoiceRecognitionNow();
      setKacunaExpanded(false);
    };

    const handleStopAudioOnly = () => {
      if (bargeInResumeTimerRef.current !== null) {
        window.clearTimeout(bargeInResumeTimerRef.current);
        bargeInResumeTimerRef.current = null;
      }
      stopActiveKacunaAudio();
    };

    const handleToggleDialog = () => {
      genieSessionActiveRef.current = true;
      setKacunaStopped(false);
      setKacunaExpanded((prev) => !prev);
    };

    const handleGenieVoiceCommand = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; origin?: KacunaRequestOrigin }>).detail;
      const text = String(detail?.text || '').trim();
      if (!text) return;
      const origin: KacunaRequestOrigin =
        detail?.origin || (kacunaEmbeddedOwnerRef.current === 'chavruta' ? 'chavruta' : 'global');
      if (!genieSessionActiveRef.current) {
        if (origin === 'chavruta' || kacunaEmbeddedOwnerRef.current === 'chavruta') {
          genieSessionActiveRef.current = true;
        } else {
          return;
        }
      }
      if (bargeInResumeTimerRef.current !== null) {
        window.clearTimeout(bargeInResumeTimerRef.current);
        bargeInResumeTimerRef.current = null;
      }
      setLiveTranscript('');
      setKacunaStopped(false);
      setUserCommandInput(text);
      handleProcessUserAnswerRef.current?.(text, origin);
    };

    const handleExternalAsk = (event: Event) => {
      const detail = (event as CustomEvent<KacunaAskEventDetail>).detail;
      const question = String(detail?.question || '').trim();
      if (!question) return;
      genieSessionActiveRef.current = true;
      setKacunaStopped(false);
      const origin: KacunaRequestOrigin = detail?.origin || 'global';
      if (origin !== 'global') {
        setKacunaExpanded(false);
      }
      void handleAskKacunaGeminiRef.current?.(question, {
        followUpMode: detail?.followUpMode,
        playInstantAck: detail?.playInstantAck,
        origin,
      });
    };

    const handleEmbeddedModeEvent = (event: Event) => {
      const detail = (event as CustomEvent<KacunaEmbeddedModeDetail>).detail;
      kacunaEmbeddedOwnerRef.current = detail?.active ? detail.owner : null;
      if (detail?.active) {
        setKacunaExpanded(false);
      }
    };

    const handlePlaybackControlEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: 'repeat' | 'resume' | 'stop' }>).detail;
      if (!detail?.action) return;
      if (detail.action === 'stop') {
        stopActiveKacunaAudio();
      } else {
        handlePlaybackActionRef.current?.(detail.action);
      }
    };

    const handleLiveTranscriptEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; isFinal?: boolean }>).detail;
      if (!detail) return;
      setLiveTranscript(detail.isFinal ? '' : String(detail.text || ''));
    };

    const handleMicStatusEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ status?: string; messageKa?: string }>).detail;
      if (!detail) return;
      if (detail.status === 'listening') {
        setMicStatusNote('');
      } else {
        if (
          (detail.status === 'paused' || detail.status === 'muted') &&
          bargeInResumeTimerRef.current !== null
        ) {
          window.clearTimeout(bargeInResumeTimerRef.current);
          bargeInResumeTimerRef.current = null;
        }
        setMicStatusNote(String(detail.messageKa || ''));
      }
    };

    const handleBargeIn = (event: Event) => {
      if (!genieSessionActiveRef.current) return;
      if (bargeInResumeTimerRef.current !== null) {
        window.clearTimeout(bargeInResumeTimerRef.current);
        bargeInResumeTimerRef.current = null;
      }
      const detail = (
        event as CustomEvent<{ text?: string; isFinal?: boolean; origin?: KacunaRequestOrigin }>
      ).detail;
      const origin: KacunaRequestOrigin =
        detail?.origin || (kacunaEmbeddedOwnerRef.current === 'chavruta' ? 'chavruta' : 'global');
      const spokenText = String(detail?.text || '').trim();
      if (
        spokenText &&
        isRecentAssistantEcho(
          spokenText,
          lastSpokenGuardTextRef.current || spokenSoFarRef.current || lastFullSpeechRef.current,
          lastSpeechEndedAtRef.current,
        )
      ) {
        return;
      }
      // Preserve exact spoken progress so the next response analyzes why the user interrupted!
      if (spokenSoFarRef.current || lastFullSpeechRef.current) {
        pendingInterruptionRef.current = {
          wasInterrupted: true,
          spokenSoFar: spokenSoFarRef.current.slice(-900),
          previousFullAnswer: lastFullSpeechRef.current.slice(0, 1400),
        };
      }
      stopActiveKacunaAudio();
      window.dispatchEvent(
        new CustomEvent('talmud-kacuna-current-speech', { detail: { text: '' } })
      );
      setKacunaStopped(false);
      if (detail?.isFinal && spokenText) {
        setLiveTranscript('');
        setUserCommandInput(spokenText);
        handleProcessUserAnswerRef.current?.(spokenText, origin);
      } else {
        setKacunaMessage('გავჩერდი — გისმენთ, განაგრძეთ დისკუსია!');
        // If user pauses after interrupting without finishing a new question, auto-resume after 2.5s.
        if (lastFullSpeechRef.current && lastChunksRef.current.length > 0) {
          bargeInResumeTimerRef.current = window.setTimeout(() => {
            bargeInResumeTimerRef.current = null;
            if (
              genieSessionActiveRef.current &&
              !kacunaSearchAbortRef.current &&
              lastFullSpeechRef.current &&
              lastChunksRef.current.length > 0
            ) {
              pendingInterruptionRef.current = null;
              handlePlaybackActionRef.current?.('resume');
            }
          }, 2500);
        }
      }
    };

    window.addEventListener('talmud-toggle-kacuna', handleToggleKacuna);
    window.addEventListener('talmud-kacuna-genie-open', handleGenieOpen);
    window.addEventListener('talmud-kacuna-genie-close', handleGenieClose);
    window.addEventListener('talmud-kacuna-stop-audio', handleStopAudioOnly);
    window.addEventListener('talmud-kacuna-toggle-dialog', handleToggleDialog);
    window.addEventListener('talmud-kacuna-voice-command', handleGenieVoiceCommand);
    window.addEventListener('talmud-kacuna-barge-in', handleBargeIn);
    window.addEventListener('talmud-kacuna-live-transcript', handleLiveTranscriptEvent);
    window.addEventListener('talmud-kacuna-mic-status', handleMicStatusEvent);
    window.addEventListener(KACUNA_ASK_EVENT, handleExternalAsk);
    window.addEventListener(KACUNA_EMBEDDED_MODE_EVENT, handleEmbeddedModeEvent);
    window.addEventListener(KACUNA_PLAYBACK_CONTROL_EVENT, handlePlaybackControlEvent);
    return () => {
      if (bargeInResumeTimerRef.current !== null) {
        window.clearTimeout(bargeInResumeTimerRef.current);
        bargeInResumeTimerRef.current = null;
      }
      window.removeEventListener('talmud-toggle-kacuna', handleToggleKacuna);
      window.removeEventListener('talmud-kacuna-genie-close', handleGenieClose);
      window.removeEventListener('talmud-kacuna-genie-open', handleGenieOpen);
      window.removeEventListener('talmud-kacuna-stop-audio', handleStopAudioOnly);
      window.removeEventListener('talmud-kacuna-toggle-dialog', handleToggleDialog);
      window.removeEventListener('talmud-kacuna-voice-command', handleGenieVoiceCommand);
      window.removeEventListener('talmud-kacuna-barge-in', handleBargeIn);
      window.removeEventListener('talmud-kacuna-live-transcript', handleLiveTranscriptEvent);
      window.removeEventListener('talmud-kacuna-mic-status', handleMicStatusEvent);
      window.removeEventListener(KACUNA_ASK_EVENT, handleExternalAsk);
      window.removeEventListener(KACUNA_EMBEDDED_MODE_EVENT, handleEmbeddedModeEvent);
      window.removeEventListener(KACUNA_PLAYBACK_CONTROL_EVENT, handlePlaybackControlEvent);
    };
  }, [greetingInfo]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('talmud-kacuna-speaking-state', {
        detail: { speaking: kacunaSpeaking },
      })
    );
  }, [kacunaSpeaking]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('talmud-kacuna-dialog-state', {
        detail: { open: kacunaExpanded },
      })
    );
  }, [kacunaExpanded]);

  // Speak Kacuna's full Georgian/Hebrew/English voice using pre-cached WAVs + prefetched male-only chunk queue
  const speakKacunaVoice = (options: {
    text?: string;
    preset?: string;
    lang?: KacunaLang;
    force?: boolean;
    startChunkIndex?: number;
    isAck?: boolean;
    isGreeting?: boolean;
    compactOnSpeak?: boolean;
    onComplete?: () => void;
  }) => {
    if (typeof window === 'undefined') return;
    const {
      text,
      preset,
      lang,
      force,
      startChunkIndex,
      isAck,
      isGreeting,
      compactOnSpeak,
      onComplete,
    } = options;
    const isNonAnswer = Boolean(isAck || isGreeting);
    const shouldCompact = isNonAnswer ? false : compactOnSpeak !== false;
    if (!force && !genieSessionActiveRef.current) return;
    const sessionId = speechSessionIdRef.current + 1;
    speechSessionIdRef.current = sessionId;
    browserSpeechCancelRef.current?.();
    browserSpeechCancelRef.current = null;
    setVoiceRecoveryState(null);
    ackPlayingRef.current = Boolean(isAck);
    if (!isAck) {
      pendingAfterAckSpeechRef.current = null;
    }

    try {
      if (kacunaAudioRef.current) {
        kacunaAudioRef.current.onended = null;
        kacunaAudioRef.current.onerror = null;
        kacunaAudioRef.current.onpause = null;
        kacunaAudioRef.current.pause();
        kacunaAudioRef.current.currentTime = 0;
        kacunaAudioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }

    const spokenPhrase = (text || greetingInfo.spokenTextKa || '').trim();
    if (!spokenPhrase && !preset) {
      setKacunaSpeaking(false);
      return;
    }

    const isAbortError = (err: unknown): boolean => {
      if (!err) return false;
      if (typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
        return true;
      }
      return String(err).includes('AbortError');
    };

    const parseTtsErrorResponse = async (r: Response): Promise<KacunaTtsHttpError> => {
      let errorCode: string | undefined;
      try {
        const j = (await r.json()) as { error?: unknown; code?: unknown };
        if (typeof j?.code === 'string') errorCode = j.code;
        else if (typeof j?.error === 'string') errorCode = j.error;
      } catch {
        // non-JSON response body
      }
      const { reason, retryAfterSec } = classifyTtsFailureResponse(
        r.status,
        r.headers.get('retry-after'),
        errorCode
      );
      return new KacunaTtsHttpError(reason, retryAfterSec, r.status, errorCode);
    };

    // Preset greetings are pre-recorded (male). Free text uses the server-side Gemini male voice endpoint.
    const primarySrc = preset ? `/tts-cache/${preset}.wav` : '';

    const playWithBrowserSpeechFallback = (
      phrase: string,
      onDone?: () => void,
      targetLang?: KacunaLang,
      failureMeta?: { reason: KacunaVoiceRecoveryReason; retryAfterSec: number; chunkIdx?: number }
    ) => {
      if (speechSessionIdRef.current !== sessionId) return;
      const resolvedLang = targetLang ?? detectKacunaInputLang(phrase, 'ka');
      const allowAnyVoice = allowAnyBrowserVoiceSessionRef.current;

      const openRecovery = () => {
        if (speechSessionIdRef.current !== sessionId) return;
        const reason = failureMeta?.reason ?? 'unavailable';
        const retryAfterSec = failureMeta?.retryAfterSec ?? 0;
        setMicStatusNote(
          reason === 'rate-limit'
            ? 'სერვერის მამაკაცის ხმა დროებით გადატვირთულია — პასუხი ეკრანზეა.'
            : 'მამაკაცის ხმოვანი სინთეზი დროებით მიუწვდომელია — პასუხი ეკრანზეა.'
        );
        setKacunaSpeaking(false);
        setVoiceRecoveryState({
          reason,
          retryAfterSec,
          text: spokenPhrase,
          lang: resolvedLang,
          startChunkIndex: failureMeta?.chunkIdx,
          isAck,
          isGreeting,
          compactOnSpeak,
        });
      };

      if (!('speechSynthesis' in window)) {
        openRecovery();
        return;
      }
      if (allowAnyVoice) {
        browserSpeechCancelRef.current?.();
        setMicStatusNote('ხმა ირთვება…');
        browserSpeechCancelRef.current = speakWithBrowserFallbackChain({
          text: phrase,
          lang: resolvedLang,
          synth: window.speechSynthesis,
          isActive: () => speechSessionIdRef.current === sessionId,
          onUtteranceChange: (u) => {
            activeBrowserUtteranceRef.current = u;
          },
          onStart: () => {
            setMicStatusNote('ჩართულია ბრაუზერის ხმა ამ სესიაში.');
            setKacunaStopped(false);
            setKacunaSpeaking(true);
          },
          onComplete: () => {
            browserSpeechCancelRef.current = null;
            if (onDone) onDone();
            else setKacunaSpeaking(false);
          },
          onAllFailed: () => {
            browserSpeechCancelRef.current = null;
            setKacunaSpeaking(false);
            setMicStatusNote(
              'ბრაუზერის ხმა ამ ფანჯარაში დაბლოკილია ან ქართული ხმა არ მოიძებნა — სცადეთ ცალკე ჩანართში გახსნა ან ჩაწერილი მოკლე აუდიო.'
            );
          },
        });
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const voices = window.speechSynthesis.getVoices();
        // Strict lock by default; only allow any browser voice after explicit user opt-in.
        const preferred = pickStrictMaleSpeechVoice(voices, resolvedLang);
        if (!preferred) {
          openRecovery();
          return;
        }
        const utter = new SpeechSynthesisUtterance(phrase);
        activeBrowserUtteranceRef.current = utter;
        utter.voice = preferred;
        utter.lang = preferred.lang;
        utter.rate = 0.96;
        utter.pitch = 0.9;
        utter.volume = 1;
        utter.onstart = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          setKacunaStopped(false);
          setKacunaSpeakingSync(true, phrase);
        };
        utter.onend = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          activeBrowserUtteranceRef.current = null;
          if (onDone) onDone();
          else setKacunaSpeakingSync(false, phrase);
        };
        utter.onerror = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          activeBrowserUtteranceRef.current = null;
          if (onDone) onDone();
          else setKacunaSpeakingSync(false, phrase);
        };
        // Strict half-duplex: abort mic immediately before speechSynthesis.speak().
        setKacunaSpeakingSync(true, phrase);
        window.speechSynthesis.speak(utter);
      } catch {
        if (speechSessionIdRef.current !== sessionId) return;
        activeBrowserUtteranceRef.current = null;
        openRecovery();
      }
    };

    if (!primarySrc) {
      const rawChunks = splitIntoSpeechChunks(spokenPhrase, 440);
      // Split the very first chunk shorter so Gemini TTS starts speaking much sooner (~2-4s).
      const chunks: string[] = [];
      if (rawChunks.length > 0) {
        const first = rawChunks[0] || '';
        if (!isNonAnswer && first.length > 200) {
          const leadChunks = splitIntoSpeechChunks(first, 190);
          chunks.push(...leadChunks, ...rawChunks.slice(1));
        } else {
          chunks.push(...rawChunks);
        }
      }
      if (chunks.length === 0) {
        ackPlayingRef.current = false;
        setKacunaSpeaking(false);
        onComplete?.();
        return;
      }

      if (!isNonAnswer) {
        lastChunksRef.current = chunks;
        lastFullSpeechRef.current = spokenPhrase;
        lastCompactOnSpeakRef.current = shouldCompact;
        setHasSavedReplay(true);
      }

      const safeStart =
        !isNonAnswer && typeof startChunkIndex === 'number'
          ? Math.max(0, Math.min(chunks.length - 1, Math.floor(startChunkIndex)))
          : 0;

      const blobPromises = new Map<number, Promise<Blob>>();
      const fetchChunkBlob = (idx: number): Promise<Blob> => {
        const existing = blobPromises.get(idx);
        if (existing) return existing;
        const chunkText = chunks[idx] || '';
        const cacheKey = chunkText.trim();
        const cachedBlob = cacheKey ? kacunaTtsBlobCacheRef.current.get(cacheKey) : undefined;
        if (cachedBlob) {
          const p = Promise.resolve(cachedBlob);
          blobPromises.set(idx, p);
          return p;
        }
        const p = fetch(getBackendUrl('/api/talmud/tts'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: chunkText, voice: 'Iapetus' }),
        })
          .then(async (r) => {
            if (!r.ok) throw await parseTtsErrorResponse(r);
            return r.blob();
          })
          .then((blob) => {
            if (cacheKey && cacheKey.length <= 220 && blob.size > 0) {
              if (kacunaTtsBlobCacheRef.current.size >= 24) {
                const oldest = kacunaTtsBlobCacheRef.current.keys().next().value;
                if (oldest !== undefined) kacunaTtsBlobCacheRef.current.delete(oldest);
              }
              kacunaTtsBlobCacheRef.current.set(cacheKey, blob);
            }
            return blob;
          });
        blobPromises.set(idx, p);
        return p;
      };

      const playChunkAt = (idx: number) => {
        if (speechSessionIdRef.current !== sessionId) return;
        if (idx >= chunks.length) {
          kacunaAudioRef.current = null;
          if (isAck) {
            ackPlayingRef.current = false;
          }
          setKacunaSpeaking(false);
          window.dispatchEvent(
            new CustomEvent('talmud-kacuna-current-speech', {
              detail: { text: '', isAnswer: false, compactOnSpeak: false },
            })
          );
          onComplete?.();
          return;
        }
        const chunkText = chunks[idx] || '';
        if (!isNonAnswer) {
          lastChunkIndexRef.current = idx;
          if (idx === safeStart) {
            spokenSoFarRef.current =
              safeStart > 0 ? chunks.slice(0, safeStart).join(' ').trim() : '';
          }
        }
        // Broadcast active chunk before speaking so the genie knows whether this is a greeting or an on-screen answer.
        window.dispatchEvent(
          new CustomEvent('talmud-kacuna-current-speech', {
            detail: {
              text: chunkText,
              isAnswer: !isNonAnswer,
              compactOnSpeak: shouldCompact,
            },
          })
        );
        // Prefetch the very next sentence chunk while this chunk loads/plays so speech flows continuously.
        if (idx + 1 < chunks.length) {
          void fetchChunkBlob(idx + 1).catch(() => {
            // handled when that chunk plays
          });
        }
        const advance = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          if (!isNonAnswer) {
            spokenSoFarRef.current = `${spokenSoFarRef.current} ${chunkText}`.trim();
          }
          playChunkAt(idx + 1);
        };

        void fetchChunkBlob(idx)
          .then((blob) => {
            if (speechSessionIdRef.current !== sessionId) return;
            const objUrl = URL.createObjectURL(blob);
            // Reuse gesture-unlocked audio element so Android Chrome never blocks async TTS after Gemini fetch.
            const a = kacunaSharedAudioRef.current || new Audio();
            kacunaSharedAudioRef.current = a;
            a.onplay = null;
            a.onended = null;
            a.onerror = null;
            a.onpause = null;
            a.src = objUrl;
            a.currentTime = 0;
            kacunaAudioRef.current = a;
            let released = false;
            const releaseUrl = () => {
              if (released) return;
              released = true;
              try {
                URL.revokeObjectURL(objUrl);
              } catch {
                // ignore
              }
            };
            a.onplay = () => {
              if (speechSessionIdRef.current !== sessionId) {
                a.pause();
                releaseUrl();
                return;
              }
              setKacunaStopped(false);
              setKacunaSpeakingSync(true, chunkText);
            };
            a.onended = () => {
              releaseUrl();
              advance();
            };
            a.onerror = () => {
              releaseUrl();
              if (speechSessionIdRef.current !== sessionId) return;
              if (isAck) ackPlayingRef.current = false;
              playWithBrowserSpeechFallback(chunkText, advance, lang);
            };
            // Strict half-duplex: abort mic immediately before playing MP3 chunk.
            setKacunaSpeakingSync(true, chunkText);
            return a.play().catch((err) => {
              releaseUrl();
              if (speechSessionIdRef.current !== sessionId || isAbortError(err)) return;
              if (isAck) ackPlayingRef.current = false;
              if (err && (err.name === 'NotAllowedError' || String(err).includes('NotAllowedError'))) {
                pendingAutoSpeakRef.current = {
                  text: spokenPhrase,
                  force: true,
                  startChunkIndex: idx,
                  isAck,
                  isGreeting,
                  compactOnSpeak,
                  onComplete,
                };
                setKacunaSpeaking(false);
                setKacunaMessage('ხმის დასაწყებად დააჭირეთ ეკრანს ან მიკროფონს.');
                return;
              }
              playWithBrowserSpeechFallback(chunkText, advance, lang);
            });
          })
          .catch((err) => {
            if (speechSessionIdRef.current !== sessionId || isAbortError(err)) return;
            if (isAck) ackPlayingRef.current = false;
            const meta =
              err instanceof KacunaTtsHttpError
                ? { reason: err.reason, retryAfterSec: err.retryAfterSec, chunkIdx: idx }
                : { reason: 'unavailable' as const, retryAfterSec: 0, chunkIdx: idx };
            playWithBrowserSpeechFallback(chunkText, advance, lang, meta);
          });
      };

      playChunkAt(safeStart);
      return;
    }

    // Preset greeting WAVs are NEVER on-screen answers and must not shrink Kacuna or arm the mic mid-greeting.
    window.dispatchEvent(
      new CustomEvent('talmud-kacuna-current-speech', {
        detail: {
          text: isNonAnswer ? '' : spokenPhrase,
          isAnswer: !isNonAnswer,
          compactOnSpeak: shouldCompact,
        },
      })
    );

    const audio = new Audio(primarySrc);
    audio.preload = 'auto';
    kacunaAudioRef.current = audio;

    let triedServerFallback = false;
    const triggerNextFallback = () => {
      if (speechSessionIdRef.current !== sessionId) return;
      if (!triedServerFallback && spokenPhrase) {
        triedServerFallback = true;
        void fetch(getBackendUrl('/api/talmud/tts'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: spokenPhrase, voice: 'Iapetus' }),
        })
          .then(async (r) => {
            if (!r.ok) throw await parseTtsErrorResponse(r);
            return r.blob();
          })
          .then((blob) => {
            if (speechSessionIdRef.current !== sessionId || blob.size === 0) return;
            const objUrl = URL.createObjectURL(blob);
            const fallbackAudio = kacunaSharedAudioRef.current || new Audio();
            kacunaSharedAudioRef.current = fallbackAudio;
            fallbackAudio.onplay = null;
            fallbackAudio.onended = null;
            fallbackAudio.onerror = null;
            fallbackAudio.onpause = null;
            fallbackAudio.src = objUrl;
            fallbackAudio.currentTime = 0;
            kacunaAudioRef.current = fallbackAudio;
            let released = false;
            const releaseUrl = () => {
              if (released) return;
              released = true;
              try {
                URL.revokeObjectURL(objUrl);
              } catch {
                // ignore
              }
            };
            fallbackAudio.onplay = () => {
              if (speechSessionIdRef.current !== sessionId) {
                fallbackAudio.pause();
                releaseUrl();
                return;
              }
              pendingAutoSpeakRef.current = null;
              setKacunaStopped(false);
              setKacunaSpeakingSync(true, spokenPhrase);
            };
            fallbackAudio.onended = () => {
              releaseUrl();
              if (speechSessionIdRef.current !== sessionId) return;
              setKacunaSpeakingSync(false, spokenPhrase);
            };
            fallbackAudio.onerror = () => {
              releaseUrl();
              if (speechSessionIdRef.current !== sessionId) return;
              playWithBrowserSpeechFallback(spokenPhrase, undefined, lang, {
                reason: 'unavailable',
                retryAfterSec: 0,
              });
            };
            setKacunaSpeakingSync(true, spokenPhrase);
            return fallbackAudio.play().catch((err) => {
              releaseUrl();
              if (speechSessionIdRef.current !== sessionId || isAbortError(err)) return;
              playWithBrowserSpeechFallback(spokenPhrase, undefined, lang, {
                reason: 'unavailable',
                retryAfterSec: 0,
              });
            });
          })
          .catch((err) => {
            if (speechSessionIdRef.current !== sessionId || isAbortError(err)) return;
            const meta =
              err instanceof KacunaTtsHttpError
                ? { reason: err.reason, retryAfterSec: err.retryAfterSec }
                : { reason: 'unavailable' as const, retryAfterSec: 0 };
            playWithBrowserSpeechFallback(spokenPhrase, undefined, lang, meta);
          });
      } else {
        playWithBrowserSpeechFallback(spokenPhrase, undefined, lang, {
          reason: 'unavailable',
          retryAfterSec: 0,
        });
      }
    };

    audio.onplay = () => {
      if (speechSessionIdRef.current !== sessionId) {
        audio.pause();
        return;
      }
      pendingAutoSpeakRef.current = null;
      setKacunaStopped(false);
      setKacunaSpeakingSync(true, spokenPhrase);
    };
    audio.onended = () => {
      if (speechSessionIdRef.current !== sessionId) return;
      setKacunaSpeakingSync(false, spokenPhrase);
    };
    audio.onpause = () => {
      if (speechSessionIdRef.current !== sessionId) return;
      if (audio.ended || audio.currentTime === 0) {
        setKacunaSpeakingSync(false, spokenPhrase);
      }
    };
    audio.onerror = () => {
      if (speechSessionIdRef.current !== sessionId) return;
      triggerNextFallback();
    };

    setKacunaSpeakingSync(true, spokenPhrase);
    audio.play().catch((err) => {
      if (speechSessionIdRef.current !== sessionId || isAbortError(err)) return;
      // If browser blocked un-interacted autoplay, queue for the very first touch/click anywhere
      if (err && (err.name === 'NotAllowedError' || String(err).includes('NotAllowedError'))) {
        pendingAutoSpeakRef.current = options;
        setKacunaSpeakingSync(false);
      } else {
        triggerNextFallback();
      }
    });
  };
  speakKacunaVoiceRef.current = speakKacunaVoice;

  // Unlock reusable HTMLAudioElement + any pending Kacuna speech on the user's first pointer/key gesture
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!enableAutoSpeak && !genieSessionActiveRef.current) {
      pendingAutoSpeakRef.current = null;
    }
    const unlockAudioOnFirstGesture = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-kacuna-mute="true"]')) return;
      if (!kacunaAudioUnlockedRef.current && typeof Audio !== 'undefined') {
        try {
          const el = kacunaSharedAudioRef.current || new Audio();
          kacunaSharedAudioRef.current = el;
          // Prime playback permission synchronously inside user gesture with a tiny silent WAV.
          if (el.paused && !el.currentSrc) {
            el.src =
              'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
            const p = el.play();
            if (p && typeof p.then === 'function') {
              p.then(() => {
                kacunaAudioUnlockedRef.current = true;
              }).catch(() => {
                // ignore blocked probe
              });
            }
          }
        } catch {
          // ignore
        }
      }
      if (!pendingAutoSpeakRef.current || kacunaStopped) return;
      if (!enableAutoSpeak && !genieSessionActiveRef.current) return;
      const pending = pendingAutoSpeakRef.current;
      pendingAutoSpeakRef.current = null;
      speakKacunaVoice(pending);
    };
    window.addEventListener('pointerdown', unlockAudioOnFirstGesture, { passive: true });
    window.addEventListener('keydown', unlockAudioOnFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudioOnFirstGesture);
      window.removeEventListener('keydown', unlockAudioOnFirstGesture);
    };
  }, [kacunaStopped, greetingInfo, enableAutoSpeak]);

  // Automatically greet with Kacuna's voice ONLY ONCE on the 3D Orbs screen ("საკმარისია ერთხელ")
  useEffect(() => {
    if (!enableAutoSpeak) {
      pendingAutoSpeakRef.current = null;
      try {
        if (kacunaAudioRef.current) {
          kacunaAudioRef.current.pause();
          kacunaAudioRef.current.currentTime = 0;
          kacunaAudioRef.current = null;
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
      setKacunaSpeaking(false);
      return;
    }
    if (isGlobeOpen && !kacunaStopped) {
      if (!hasKacunaGreetedOnceGlobal && !hasAutoGreetedGlobeRef.current) {
        hasKacunaGreetedOnceGlobal = true;
        hasAutoGreetedGlobeRef.current = true;
        speakKacunaVoice({
          preset: greetingInfo.presetAudio,
          text: greetingInfo.spokenTextKa,
          isGreeting: true,
          compactOnSpeak: false,
        });
      }
    }
  }, [isGlobeOpen, kacunaStopped, greetingInfo, enableAutoSpeak]);

  // If 5 seconds pass on the Orbs screen without any touch/click on the screen,
  // Kacuna reminds: "დაადე თითი ეკრანს და დალაგდება ბურთულები"
  useEffect(() => {
    if (!isGlobeOpen || isSymmetricRingMode) {
      if (touchReminderTimerRef.current) {
        window.clearTimeout(touchReminderTimerRef.current);
        touchReminderTimerRef.current = null;
      }
      return;
    }

    hasTouchedGlobeScreenRef.current = false;
    setShowTouchScreenReminder(false);

    if (touchReminderTimerRef.current) {
      window.clearTimeout(touchReminderTimerRef.current);
    }

    touchReminderTimerRef.current = window.setTimeout(() => {
      if (hasTouchedGlobeScreenRef.current || isSymmetricRingMode) return;
      const reminderText = 'დაადე თითი ეკრანს და დალაგდება ბურთულები';
      setShowTouchScreenReminder(true);
      setKacunaMessage(`👆 ${reminderText}`);

      if (enableAutoSpeak && !kacunaStopped) {
        const activeAudio = kacunaAudioRef.current;
        if (activeAudio && !activeAudio.paused && !activeAudio.ended) {
          const prevEnded = activeAudio.onended;
          activeAudio.onended = (ev) => {
            if (prevEnded) prevEnded.call(activeAudio, ev);
            if (!hasTouchedGlobeScreenRef.current) {
              speakKacunaVoice({ text: reminderText });
            }
          };
        } else {
          speakKacunaVoice({ text: reminderText });
        }
      }
    }, 5000);

    return () => {
      if (touchReminderTimerRef.current) {
        window.clearTimeout(touchReminderTimerRef.current);
        touchReminderTimerRef.current = null;
      }
    };
  }, [isGlobeOpen, isSymmetricRingMode, kacunaStopped, enableAutoSpeak]);

  // Pre-generate 120 spiral galaxy stars for smooth rendering
  const galaxyStars = useMemo(() => {
    const arr: {
      armAngle: number;
      distRatio: number;
      size: number;
      color: string;
      twinkleSpeed: number;
      phase: number;
    }[] = [];
    const palette = ['#FFFBEB', '#FDE68A', '#93C5FD', '#C4B5FD', '#67E8F9', '#FBCFE8'];
    for (let i = 0; i < 120; i++) {
      const arm = i % 3;
      const distRatio = Math.pow((i + 1) / 120, 0.72);
      const armAngle =
        (arm * (Math.PI * 2)) / 3 + distRatio * 4.2 + (Math.sin(i * 12.9898) * 0.45);
      arr.push({
        armAngle,
        distRatio,
        size: 0.8 + (i % 4) * 0.65,
        color: palette[i % palette.length],
        twinkleSpeed: 1.5 + (i % 5) * 0.6,
        phase: i * 0.7,
      });
    }
    return arr;
  }, []);

  useEffect(() => {
    setKacunaMessage(
      `${greetingInfo.greetingKa} (${greetingInfo.greetingHe}) რას ვსწავლობთ ახლა? მითხარით ან შეეხეთ 3D შუშის ბურთულას.`
    );
  }, [greetingInfo]);

  // Stop AI character immediately when tapped or told "არაფერი"
  const handleStopKacuna = () => {
    speechSessionIdRef.current += 1;
    ackPlayingRef.current = false;
    pendingAfterAckSpeechRef.current = null;
    if (bargeInResumeTimerRef.current !== null) {
      window.clearTimeout(bargeInResumeTimerRef.current);
      bargeInResumeTimerRef.current = null;
    }
    if (kacunaSearchAbortRef.current) {
      kacunaSearchAbortRef.current.abort();
      kacunaSearchAbortRef.current = null;
    }
    setKacunaSearchLoading(false);
    isThinkingRef.current = false;
    setKacunaSearchPhase('idle');
    setLiveTranscript('');
    pendingAutoSpeakRef.current = null;
    setKacunaSpeakingSync(false);
    setKacunaStopped(true);
    abortVoiceRecognitionNow();
    if (postSpeechCooldownTimerRef.current !== null) {
      window.clearTimeout(postSpeechCooldownTimerRef.current);
      postSpeechCooldownTimerRef.current = null;
    }
    postSpeechCooldownUntilRef.current = 0;
    setKacunaExpanded(false);
    try {
      if (kacunaAudioRef.current) {
        kacunaAudioRef.current.onended = null;
        kacunaAudioRef.current.onerror = null;
        kacunaAudioRef.current.onpause = null;
        kacunaAudioRef.current.pause();
        kacunaAudioRef.current.currentTime = 0;
        kacunaAudioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    setKacunaMessage('გავჩერდი!');
  };

  const handleResetConversationHistory = () => {
    kacunaHistoryRef.current = [];
    lastTurnDafScopedRef.current = false;
    lastChunksRef.current = [];
    lastChunkIndexRef.current = 0;
    lastFullSpeechRef.current = '';
    spokenSoFarRef.current = '';
    pendingInterruptionRef.current = null;
    ackPlayingRef.current = false;
    pendingAfterAckSpeechRef.current = null;
    setHasSavedReplay(false);
    setActiveDialogueModeLabel('');
    setHistoryCount(0);
    setKacunaSearchResult(null);
    setKacunaMessage('საუბრის ისტორია გასუფთავდა. თავიდან დავიწყოთ!');
    window.dispatchEvent(new CustomEvent(KACUNA_HISTORY_CLEARED_EVENT));
  };

  // Detect if user text also matches a known realm or tractate shortcut
  const detectDirectNavShortcut = (rawText: string): KacunaDirectNavShortcut | undefined => {
    const text = rawText.trim().toLowerCase();
    if (!text) return undefined;
    if (text.includes('თორა') || text.includes('ხუმაშ') || text.includes('ბერეშით') || text.includes('torah')) {
      return { labelKa: 'თორა • ბერეშითი 1', realmId: 'torah', bookId: 'Genesis', chapter: 1 };
    }
    if (text.includes('ნევიიმ') || text.includes('წინასწარმეტყველ') || text.includes('იეშაია') || text.includes('neviim')) {
      return { labelKa: 'ნევიიმი • იეჰოშუა 1', realmId: 'neviim', bookId: 'Joshua', chapter: 1 };
    }
    if (text.includes('ქეთუვიმ') || text.includes('თეჰილიმ') || text.includes('ფსალმუნ') || text.includes('მიშლე')) {
      return { labelKa: 'ქეთუვიმი • თეჰილიმ 1', realmId: 'ketuvim', bookId: 'Psalms', chapter: 1 };
    }
    if (text.includes('რამბამ') || text.includes('მიშნე თორა') || text.includes('ნოსე ქელიმ')) {
      return {
        labelKa: 'რამბამი • იესოდეი ჰათორა 1',
        realmId: 'rambam',
        bookId: 'Mishneh_Torah,_Foundations_of_the_Torah',
        chapter: 1,
      };
    }
    if (text.includes('ტურ') || text.includes('ბეთ იოსეფ')) {
      return { labelKa: 'არბაა ტურიმი • ორახ ხაიმ 1', realmId: 'tur', bookId: 'Tur,_Orach_Chaim', chapter: 1 };
    }
    if (text.includes('მიშნა ბრურა') || text.includes('მიშნა ბერურა') || text.includes('ხაფეც ხაიმ')) {
      return { labelKa: 'მიშნა ბრურა • სიმანი 1', realmId: 'mishnah-berurah', bookId: 'Mishnah_Berurah_1', chapter: 1 };
    }
    if (text.includes('სეფარად') || text.includes('ყოვადია') || text.includes('ბენ იშ ხაი') || text.includes('ქაფ ჰახაიმ') || text.includes('იალკუტ')) {
      return { labelKa: 'სფარდული ჰალახა • იალკუტ იოსეფი 1', realmId: 'sephardic-halakha', bookId: 'Yalkut_Yosef_OC', chapter: 1 };
    }
    if (text.includes('შულხან') || text.includes('ყარუხ') || text.includes('არუხ')) {
      return {
        labelKa: 'შულხან ყარუხი • ორახ ხაიმ 1',
        realmId: 'shulchan-aruch',
        bookId: 'Shulchan_Arukh,_Orach_Chayim',
        chapter: 1,
      };
    }
    if (text.includes('კურთხევ') || text.includes('ბრახოთ') || text.includes('ბირქათ') || text.includes('ჰამოცი')) {
      return { labelKa: 'ყოველდღიური კურთხევები', realmId: 'blessings' };
    }
    if (text.includes('კალენდარ') || text.includes('ცადიკ') || text.includes('ჰილულა') || text.includes('დღესასწაულ')) {
      return { labelKa: 'ებრაული კალენდარი', realmId: 'calendar' };
    }
    if (text.includes('ხანუქ') || text.includes('חנוכ')) {
      return { labelKa: 'თალმუდი • შაბათი 21b (ხანუქა)', realmId: 'talmud', tractateId: 'Shabbat', dafId: '21b' };
    }
    if (text.includes('თაანით') || text.includes('წვიმ')) {
      return { labelKa: 'თალმუდი • თაანითი 2a', realmId: 'talmud', tractateId: 'Taanit', dafId: '2a' };
    }
    if (text.includes('შაბათ')) {
      return { labelKa: 'თალმუდი • შაბათი 2a', realmId: 'talmud', tractateId: 'Shabbat', dafId: '2a' };
    }
    if (text.includes('თალმუდ') || text.includes('გემარა') || text.includes('ბერახოთ')) {
      return { labelKa: 'თალმუდი • ბერახოთი 2a', realmId: 'talmud', tractateId: 'Berakhot', dafId: '2a' };
    }
    return undefined;
  };

  const handleExecuteShortcut = (shortcut: KacunaDirectNavShortcut) => {
    onSelectRealm(
      shortcut.realmId,
      shortcut.bookId,
      shortcut.chapter,
      shortcut.tractateId,
      shortcut.dafId
    );
    onCloseGlobe();
  };

  const handleSelectGeminiSource = (src: KacunaGeminiSource) => {
    const cleanRealm = (String(src.realmId || 'talmud').replace(/_/g, '-') as SacredRealmId);
    if (cleanRealm === 'talmud' && onFocusSource && src.tractateId) {
      onFocusSource({
        tractateId: src.tractateId,
        dafId: src.dafId || '2a',
        section: src.section || 'daf-section-gemara',
        quoteHe: src.quoteHe || undefined,
      });
      onCloseGlobe();
      return;
    }
    onSelectRealm(
      cleanRealm,
      src.bookId,
      src.chapter,
      src.tractateId || 'Berakhot',
      src.dafId || '2a'
    );
    onCloseGlobe();
  };

  // Search Gemini via Smart Kacuna and present structured multi-era Talmudic/Halakhic analysis
  const handleAskKacunaGemini = async (
    rawQuery: string,
    options?: {
      followUpMode?: KacunaFollowUpMode;
      playInstantAck?: boolean;
      origin?: KacunaRequestOrigin;
    }
  ) => {
    const cleanQ = rawQuery.trim();
    if (!cleanQ) return;

    const origin: KacunaRequestOrigin =
      options?.origin || (kacunaEmbeddedOwnerRef.current === 'chavruta' ? 'chavruta' : 'global');
    genieSessionActiveRef.current = true;
    // Abort any prior in-flight search so a 2nd/3rd question never collides with stale results.
    if (kacunaSearchAbortRef.current) {
      kacunaSearchAbortRef.current.abort();
      kacunaSearchAbortRef.current = null;
    }
    const controller = new AbortController();
    kacunaSearchAbortRef.current = controller;

    if (bargeInResumeTimerRef.current !== null) {
      window.clearTimeout(bargeInResumeTimerRef.current);
      bargeInResumeTimerRef.current = null;
    }
    pendingAfterAckSpeechRef.current = null;
    pendingAfterAckCompactRef.current = false;
    setKacunaStopped(false);
    if (origin !== 'global') {
      setKacunaExpanded(false);
    }
    const browserTimezone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return undefined;
      }
    })();

    const calendarIntent = detectCalendarIntent(cleanQ);
    setKacunaSearchLoading(true);
    setKacunaSearchPhase(calendarIntent ? 'calendar' : 'fast-chat');
    setActiveDialogueModeLabel(
      options?.followUpMode ? KACUNA_MODE_LABELS[options.followUpMode] : ''
    );
    window.dispatchEvent(
      new CustomEvent(KACUNA_ANALYSIS_START_EVENT, {
        detail: { question: cleanQ, origin },
      })
    );
    const interruptionContext = pendingInterruptionRef.current;
    pendingInterruptionRef.current = null;

    // 0ms instant local reply for Hebrew calendar, date, time, holiday, Shabbat status, greetings, and checks.
    if (!options?.followUpMode && !interruptionContext?.wasInterrupted) {
      const instantReply = getInstantLocalKacunaReply(cleanQ, { timezone: browserTimezone });
      if (instantReply) {
        kacunaSearchAbortRef.current = null;
        const instantResult: KacunaGeminiSearchResult = {
          question: cleanQ,
          topicKind: instantReply.isCalendar ? 'calendar' : 'general',
          needsRag: false,
          searchPhase: instantReply.isCalendar ? 'calendar' : 'fast-chat',
          interruptionAckKa: '',
          answerKa: instantReply.answerKa,
          summaryHe: '',
          sugyaAnalysisKa: '',
          geonimKa: '',
          rishonimKa: '',
          acharonimKa: '',
          acharoneiAcharonimKa: '',
          unverifiedNotesKa: '',
          keyPointsKa: [],
          halachaTakeawayKa: '',
          sources: [],
          webSources: [],
        };
        kacunaHistoryRef.current = [
          ...kacunaHistoryRef.current,
          { role: 'user', text: cleanQ },
          { role: 'assistant', text: instantReply.answerKa },
        ].slice(-14);
        setHistoryCount(Math.floor(kacunaHistoryRef.current.length / 2));
        setKacunaSearchResult(instantResult);
        setKacunaSearchLoading(false);
        setKacunaSearchPhase('idle');
        setKacunaMessage(instantReply.answerKa);
        const broadcastPayload: KacunaAnalysisBroadcastPayload = {
          question: cleanQ,
          origin,
          answerKa: instantReply.answerKa,
          keyPointsKa: [],
          sources: [],
          webSources: [],
        };
        window.dispatchEvent(
          new CustomEvent(KACUNA_ANALYSIS_RESULT_EVENT, { detail: broadcastPayload })
        );
        if (genieSessionActiveRef.current) {
          speakKacunaVoice({
            text: instantReply.speechKa,
            lang: instantReply.lang,
            compactOnSpeak: false,
          });
        }
        return;
      }
    }

    const isFastChat =
      !interruptionContext?.wasInterrupted &&
      isLightConversationalQuery(cleanQ, options?.followUpMode);
    setKacunaSearchPhase(calendarIntent ? 'calendar' : isFastChat ? 'fast-chat' : 'rag-search');

    const shouldPlayInstantAck =
      !isFastChat && Boolean(options?.playInstantAck || interruptionContext?.wasInterrupted);
    const liveAckPhrase = shouldPlayInstantAck
      ? getLiveAckPhrase(options?.followUpMode ?? 'general')
      : '';

    setKacunaMessage(
      liveAckPhrase ||
        (calendarIntent
          ? '📅 ვამოწმებ ებრაულ კალენდარს...'
          : isFastChat
            ? '⚡ ვამზადებ სწრაფ პასუხს...'
            : interruptionContext
              ? `🔍 ვითვალისწინებ თქვენს ჩაჭრას და ვამზადებ პასუხს: „${cleanQ}“...`
              : `🔍 ვეძებ თორაში, ვებში და წიგნებში: „${cleanQ}“...`)
    );

    if (shouldPlayInstantAck && genieSessionActiveRef.current) {
      speakKacunaVoice({
        text: liveAckPhrase,
        isAck: true,
        compactOnSpeak: false,
        onComplete: () => {
          if (pendingAfterAckSpeechRef.current && genieSessionActiveRef.current) {
            const nextSpeech = pendingAfterAckSpeechRef.current;
            const nextCompact = pendingAfterAckCompactRef.current;
            pendingAfterAckSpeechRef.current = null;
            pendingAfterAckCompactRef.current = false;
            speakKacunaVoice({ text: nextSpeech, compactOnSpeak: nextCompact });
          }
        },
      });
    }

    const shortcut = detectDirectNavShortcut(cleanQ);
    const historySnapshot = kacunaHistoryRef.current.slice(-14);
    const shouldAttachDaf = shouldAttachActiveDafContext({
      question: cleanQ,
      activeDaf: activeDafContextRef.current,
      followUpMode: options?.followUpMode,
      previousTurnDafScoped: lastTurnDafScopedRef.current,
    });

    try {
      const res = await fetch(getBackendUrl('/api/talmud/ask-gemini'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: cleanQ,
          scope: 'all',
          history: historySnapshot,
          activeDaf: shouldAttachDaf ? activeDafContextRef.current : undefined,
          followUpMode: options?.followUpMode,
          previousTurnDafScoped: lastTurnDafScopedRef.current,
          interruptionContext: interruptionContext || undefined,
          userLocation: browserTimezone ? { timezone: browserTimezone } : undefined,
        }),
      });
      if (controller.signal.aborted || kacunaSearchAbortRef.current !== controller) return;
      if (res.ok) {
        const data = await res.json();
        if (controller.signal.aborted || kacunaSearchAbortRef.current !== controller) return;
        const mappedSources: KacunaGeminiSource[] = Array.isArray(data.sources)
          ? data.sources.map((s: any) => ({
              realmId: (String(s.realmId || 'talmud').replace(/_/g, '-') as SacredRealmId),
              bookId: s.bookId,
              chapter: typeof s.chapter === 'number' ? s.chapter : Number(s.chapter) || 1,
              tractateId: s.tractateId || 'Berakhot',
              dafId: s.dafId || '2a',
              section: s.section || 'daf-section-gemara',
              labelKa:
                s.labelKa ||
                s.titleKa ||
                `${s.tractateId || s.bookId || 'წყარო'} ${s.dafId || s.chapter || ''}`,
              labelHe: s.labelHe || s.titleHe || '',
              quoteHe: s.quoteHe || s.quotedSnippetHe || '',
              explanationKa: s.explanationKa || '',
            }))
          : [];

        const keyPts: string[] =
          Array.isArray(data.keyPointsKa) && data.keyPointsKa.length > 0
            ? data.keyPointsKa
            : mappedSources.map((s) => `${s.labelKa}: ${s.explanationKa}`).filter(Boolean);

        const builtResult: KacunaGeminiSearchResult = {
          question: cleanQ,
          topicKind: typeof data.topicKind === 'string' ? data.topicKind : undefined,
          needsRag: typeof data.needsRag === 'boolean' ? data.needsRag : mappedSources.length > 0,
          activeDafAttached:
            typeof data.activeDafAttached === 'boolean' ? data.activeDafAttached : shouldAttachDaf,
          searchPhase:
            data.searchPhase === 'calendar' ||
            data.searchPhase === 'fast-chat' ||
            data.searchPhase === 'rag-search'
              ? data.searchPhase
              : undefined,
          interruptionAckKa:
            typeof data.interruptionAckKa === 'string' ? data.interruptionAckKa : '',
          answerKa:
            data.answerKa ||
            `თქვენს შეკითხვაზე („${cleanQ}“) პასუხი მზადაა.`,
          summaryHe: data.summaryHe || '',
          sugyaAnalysisKa: typeof data.sugyaAnalysisKa === 'string' ? data.sugyaAnalysisKa : '',
          geonimKa: typeof data.geonimKa === 'string' ? data.geonimKa : '',
          rishonimKa: typeof data.rishonimKa === 'string' ? data.rishonimKa : '',
          acharonimKa: typeof data.acharonimKa === 'string' ? data.acharonimKa : '',
          acharoneiAcharonimKa:
            typeof data.acharoneiAcharonimKa === 'string' ? data.acharoneiAcharonimKa : '',
          unverifiedNotesKa:
            typeof data.unverifiedNotesKa === 'string' ? data.unverifiedNotesKa : '',
          zmanimData: data.zmanimData || undefined,
          keyPointsKa: keyPts,
          halachaTakeawayKa: data.halachaTakeawayKa || '',
          sources: mappedSources,
          webSources: Array.isArray(data.webSources) ? data.webSources : [],
          directNavShortcut: shortcut,
        };

        const speechSource = shouldPlayInstantAck
          ? { ...builtResult, interruptionAckKa: '' }
          : builtResult;
        const fullSpeechText = buildFullAnalysisSpeechText(speechSource) || builtResult.answerKa;
        kacunaHistoryRef.current = [
          ...kacunaHistoryRef.current,
          { role: 'user', text: cleanQ },
          { role: 'assistant', text: builtResult.answerKa.slice(0, 900) },
        ].slice(-14);
        setHistoryCount(Math.floor(kacunaHistoryRef.current.length / 2));

        kacunaSearchAbortRef.current = null;
        setKacunaSearchResult(builtResult);
        setKacunaSearchLoading(false);
        setKacunaSearchPhase('idle');
        setKacunaMessage(
          builtResult.topicKind === 'calendar'
            ? builtResult.answerKa
            : '✨ პასუხი მზადაა! შეგიძლიათ ჩაიჭრათ შუა საუბარში, შეეკამათოთ ან ჩაუღრმავდეთ:'
        );
        const broadcastPayload: KacunaAnalysisBroadcastPayload = {
          question: cleanQ,
          origin,
          followUpMode: options?.followUpMode,
          interruptionAckKa: builtResult.interruptionAckKa,
          answerKa: builtResult.answerKa,
          summaryHe: builtResult.summaryHe,
          sugyaAnalysisKa: builtResult.sugyaAnalysisKa,
          geonimKa: builtResult.geonimKa,
          rishonimKa: builtResult.rishonimKa,
          acharonimKa: builtResult.acharonimKa,
          acharoneiAcharonimKa: builtResult.acharoneiAcharonimKa,
          halachaTakeawayKa: builtResult.halachaTakeawayKa,
          unverifiedNotesKa: builtResult.unverifiedNotesKa,
          keyPointsKa: builtResult.keyPointsKa,
          sources: builtResult.sources.map((src) => ({
            realmId: src.realmId,
            bookId: src.bookId,
            chapter: src.chapter,
            tractateId: src.tractateId,
            dafId: src.dafId,
            section: src.section,
            labelKa: src.labelKa,
            labelHe: src.labelHe,
            quoteHe: src.quoteHe,
            explanationKa: src.explanationKa,
          })),
          webSources: builtResult.webSources,
        };
        window.dispatchEvent(
          new CustomEvent(KACUNA_ANALYSIS_RESULT_EVENT, { detail: broadcastPayload })
        );
        lastTurnDafScopedRef.current = Boolean(builtResult.activeDafAttached);
        const shouldCompactOnSpeak = doesDiscussionRelateToActiveScreen({
          isGlobeOpen: isGlobeOpenRef.current,
          activeDaf: builtResult.activeDafAttached ? activeDafContextRef.current : undefined,
          question: cleanQ,
          modelRelatesToActiveScreen:
            typeof data.relatesToActiveScreen === 'boolean'
              ? data.relatesToActiveScreen
              : undefined,
          sources: mappedSources,
        });
        if (genieSessionActiveRef.current) {
          const ackActivelyPlaying =
            ackPlayingRef.current &&
            Boolean(kacunaAudioRef.current) &&
            !kacunaAudioRef.current?.paused;
          if (ackActivelyPlaying) {
            pendingAfterAckSpeechRef.current = fullSpeechText;
            pendingAfterAckCompactRef.current = shouldCompactOnSpeak;
          } else {
            ackPlayingRef.current = false;
            speakKacunaVoice({
              text: fullSpeechText,
              compactOnSpeak: shouldCompactOnSpeak,
            });
          }
        }
        return;
      }
    } catch {
      if (controller.signal.aborted || kacunaSearchAbortRef.current !== controller) return;
      // Fallback below
    }

    if (kacunaSearchAbortRef.current !== controller) return;
    kacunaSearchAbortRef.current = null;
    pendingAfterAckSpeechRef.current = null;

    const fallbackResult: KacunaGeminiSearchResult = {
      question: cleanQ,
      answerKa: `თქვენს შეკითხვაზე („${cleanQ}“) ამჟამად სრული ანალიზის მიღება ვერ მოხერხდა. სცადეთ კიდევ ერთხელ ან გადაამოწმეთ ქსელური კავშირი.`,
      summaryHe: '',
      keyPointsKa: [],
      halachaTakeawayKa: 'ზუსტი პრაქტიკული ჰალახისთვის მიმართეთ თქვენს რაბინს (עשה לך רב).',
      sources: [],
      webSources: [],
      directNavShortcut: shortcut,
    };

    setKacunaSearchResult(fallbackResult);
    setKacunaSearchLoading(false);
    setKacunaSearchPhase('idle');
    setKacunaMessage('⚠️ პასუხის მიღება ვერ მოხერხდა — სცადეთ თავიდან:');
    window.dispatchEvent(
      new CustomEvent(KACUNA_ANALYSIS_ERROR_EVENT, {
        detail: { question: cleanQ, messageKa: fallbackResult.answerKa },
      })
    );
  };
  handleAskKacunaGeminiRef.current = handleAskKacunaGemini;

  const handlePlaybackAction = (action: 'repeat' | 'resume') => {
    if (bargeInResumeTimerRef.current !== null) {
      window.clearTimeout(bargeInResumeTimerRef.current);
      bargeInResumeTimerRef.current = null;
    }
    const savedText = lastFullSpeechRef.current;
    if (!savedText || lastChunksRef.current.length === 0) {
      setKacunaMessage('ჯერ არ არის შენახული პასუხი გასამეორებლად.');
      return;
    }
    genieSessionActiveRef.current = true;
    setKacunaStopped(false);
    if (action === 'repeat') {
      setKacunaMessage('🔁 ვიმეორებ თავიდან...');
      speakKacunaVoice({
        text: savedText,
        startChunkIndex: 0,
        force: true,
        compactOnSpeak: lastCompactOnSpeakRef.current,
      });
    } else {
      const targetIdx = Math.max(
        0,
        Math.min(lastChunksRef.current.length - 1, lastChunkIndexRef.current)
      );
      setKacunaMessage('▶️ ვაგრძელებ სადაც გავჩერდი...');
      speakKacunaVoice({
        text: savedText,
        startChunkIndex: targetIdx,
        force: true,
        compactOnSpeak: lastCompactOnSpeakRef.current,
      });
    }
  };
  handlePlaybackActionRef.current = handlePlaybackAction;

  // Parse user spoken/typed answer: stop, reset history, repeat/resume, debate mode, jump/focus source or ask Gemini!
  const handleProcessUserAnswer = (rawText: string, origin?: KacunaRequestOrigin) => {
    const trimmed = rawText.trim();
    const text = trimmed.toLowerCase();
    if (!text) return;

    const voiceCmd = parseKacunaVoiceCommand(trimmed);
    if (voiceCmd.type === 'stop') {
      handleStopKacuna();
      onCloseGlobe();
      return;
    }

    if (voiceCmd.type === 'reset-history') {
      handleResetConversationHistory();
      if (genieSessionActiveRef.current) {
        speakKacunaVoice({ text: 'საუბრის ისტორია გასუფთავდა. თავიდან დავიწყოთ!' });
      }
      return;
    }

    if (voiceCmd.type === 'repeat') {
      handlePlaybackAction('repeat');
      return;
    }

    if (voiceCmd.type === 'resume') {
      handlePlaybackAction('resume');
      return;
    }

    if (voiceCmd.type === 'speak-last') {
      genieSessionActiveRef.current = true;
      setKacunaStopped(false);
      const saved =
        lastFullSpeechRef.current ||
        buildFullAnalysisSpeechText(kacunaSearchResult) ||
        kacunaSearchResult?.answerKa ||
        '';
      if (saved) {
        setKacunaMessage('🔊 ვკითხულობ პასუხს ხმამაღლა...');
        speakKacunaVoice({
          text: saved,
          startChunkIndex: 0,
          force: true,
          compactOnSpeak: lastCompactOnSpeakRef.current,
        });
      } else {
        setKacunaMessage('ჯერ კითხვა არ დაგისვამთ — დამისვით კითხვა და ხმამაღლა გიპასუხებთ.');
      }
      return;
    }

    if (voiceCmd.type === 'follow-up') {
      void handleAskKacunaGemini(trimmed, {
        followUpMode: voiceCmd.mode,
        playInstantAck: true,
        origin,
      });
      return;
    }

    if (voiceCmd.type === 'focus-source-index') {
      const targetSrc = kacunaSearchResult?.sources?.[voiceCmd.index];
      if (targetSrc) {
        setKacunaMessage(`გადავდივარ წყაროზე: ${targetSrc.labelKa}`);
        handleSelectGeminiSource(targetSrc);
        if (genieSessionActiveRef.current) {
          speakKacunaVoice({ text: `გადავდივარ წყაროზე: ${targetSrc.labelKa}` });
        }
        return;
      }
      const noSourceMsg = `ამ პასუხში მე-${voiceCmd.index + 1} წყარო არ არის.`;
      setKacunaMessage(noSourceMsg);
      if (genieSessionActiveRef.current) {
        speakKacunaVoice({ text: noSourceMsg });
      }
      return;
    }

    if (voiceCmd.type === 'focus-section' && onFocusSource && activeDafContextRef.current) {
      const sectionLabelMap: Record<string, string> = {
        'daf-section-mishnah': 'მიშნა',
        'daf-section-gemara': 'გემარა',
        'daf-section-rashi': 'რაში',
        'daf-section-tosafot': 'თოსაფოთი',
      };
      const secLabel = sectionLabelMap[voiceCmd.section] || 'სექცია';
      onFocusSource({
        tractateId: activeDafContextRef.current.tractateId,
        dafId: activeDafContextRef.current.dafId,
        section: voiceCmd.section,
      });
      onCloseGlobe();
      const focusMsg = `ვფოკუსირდები: ${secLabel} (${activeDafContextRef.current.tractateKa} ${activeDafContextRef.current.dafId}).`;
      setKacunaMessage(focusMsg);
      if (genieSessionActiveRef.current) {
        speakKacunaVoice({ text: focusMsg });
      }
      return;
    }

    const shortcut = detectDirectNavShortcut(trimmed);
    const isExplicitJumpCommand =
      text.startsWith('გადადი ') ||
      text.startsWith('გახსენი ') ||
      text.startsWith('ჩართე ');

    if (isExplicitJumpCommand && shortcut) {
      handleExecuteShortcut(shortcut);
      return;
    }

    // For all questions and follow-ups, run deep multi-era Gemini analysis with memory and active daf context!
    void handleAskKacunaGemini(trimmed, { origin });
  };
  handleProcessUserAnswerRef.current = handleProcessUserAnswer;

  const handleToggleVoiceListening = () => {
    if (bargeInStartTimerRef.current !== null) {
      window.clearTimeout(bargeInStartTimerRef.current);
      bargeInStartTimerRef.current = null;
    }
    // Cancel any pending post-speech cooldown immediately on manual user tap.
    if (postSpeechCooldownTimerRef.current !== null) {
      window.clearTimeout(postSpeechCooldownTimerRef.current);
      postSpeechCooldownTimerRef.current = null;
    }
    postSpeechCooldownUntilRef.current = 0;

    if (isListeningVoice) {
      abortVoiceRecognitionNow();
      return;
    }
    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults?: boolean;
          start: () => void;
          stop: () => void;
          abort?: () => void;
          onresult: ((e: { results: { [key: number]: { [key: number]: { transcript: string } } } }) => void) | null;
          onerror: ((event?: { error?: string }) => void) | null;
          onend: (() => void) | null;
        };
      }).SpeechRecognition ||
      (window as unknown as {
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults?: boolean;
          start: () => void;
          stop: () => void;
          abort?: () => void;
          onresult: ((e: { results: { [key: number]: { [key: number]: { transcript: string } } } }) => void) | null;
          onerror: ((event?: { error?: string }) => void) | null;
          onend: (() => void) | null;
        };
      }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setKacunaExpanded(true);
      return;
    }

    const startRec = () => {
      if (isSpeakingRef.current || isThinkingRef.current) return;
      try {
        const rec = new SpeechRec();
        rec.lang = 'ka-GE';
        rec.interimResults = true;
        rec.onresult = (event) => {
          // Strict mutual exclusion: ignore all recognition events while speaking, thinking, or cooling down.
          if (
            recognitionRef.current !== rec ||
            isSpeakingRef.current ||
            isThinkingRef.current ||
            Date.now() < postSpeechCooldownUntilRef.current
          ) {
            return;
          }
          const results = event.results as unknown as {
            length?: number;
            [idx: number]: { isFinal?: boolean; [alt: number]: { transcript?: string } };
          };
          const len = results?.length ?? 0;
          const lastIdx = len > 0 ? len - 1 : 0;
          const lastResult = results?.[lastIdx];
          const transcript = String(lastResult?.[0]?.transcript || '').trim();
          if (!transcript) return;
          if (lastResult?.isFinal === false) {
            setLiveTranscript(transcript);
            return;
          }
          // Duplicate / trailing echo guard within 2s of TTS completion.
          if (
            isRecentAssistantEcho(
              transcript,
              lastSpokenGuardTextRef.current || spokenSoFarRef.current || lastFullSpeechRef.current,
              lastSpeechEndedAtRef.current,
            )
          ) {
            setLiveTranscript('');
            return;
          }
          setLiveTranscript('');
          setUserCommandInput(transcript);
          handleProcessUserAnswer(transcript);
        };
        rec.onerror = (event?: { error?: string }) => {
          if (recognitionRef.current !== rec) return;
          const code = String(event?.error || '').toLowerCase();
          setIsListeningVoice(false);
          setLiveTranscript('');
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setMicStatusNote('მიკროფონზე წვდომა აკრძალულია — დაუშვით მიკროფონი ბრაუზერის პარამეტრებში.');
          } else if (code === 'audio-capture') {
            setMicStatusNote('მიკროფონი ვერ მოიძებნა.');
          }
        };
        rec.onend = () => {
          if (recognitionRef.current !== rec) return;
          recognitionRef.current = null;
          setIsListeningVoice(false);
          setLiveTranscript('');
        };
        recognitionRef.current = rec as unknown as typeof recognitionRef.current;
        setMicStatusNote('');
        setIsListeningVoice(true);
        rec.start();
      } catch {
        recognitionRef.current = null;
        setIsListeningVoice(false);
        setMicStatusNote('მიკროფონი ვერ ჩაირთო.');
      }
    };

    // Manual barge-in safety: stop active TTS cleanly, wait ~150ms, then start listening.
    if (isSpeakingRef.current) {
      speechSessionIdRef.current += 1;
      try {
        if (kacunaAudioRef.current) {
          kacunaAudioRef.current.onended = null;
          kacunaAudioRef.current.onerror = null;
          kacunaAudioRef.current.onpause = null;
          kacunaAudioRef.current.pause();
          kacunaAudioRef.current.currentTime = 0;
          kacunaAudioRef.current = null;
        }
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
      setKacunaSpeakingSync(false);
      // Clear cooldown because the user explicitly tapped the mic button.
      if (postSpeechCooldownTimerRef.current !== null) {
        window.clearTimeout(postSpeechCooldownTimerRef.current);
        postSpeechCooldownTimerRef.current = null;
      }
      postSpeechCooldownUntilRef.current = 0;
      bargeInStartTimerRef.current = window.setTimeout(() => {
        bargeInStartTimerRef.current = null;
        startRec();
      }, BARGE_IN_SETTLE_MS);
      return;
    }

    startRec();
  };

  // Auto-rotate the 3D Galactic Globe & Orbiting Glass Spheres when NOT touched (throttled to ~30fps to keep main thread light)
  useEffect(() => {
    if (!isGlobeOpen || isUserTouchingGlobe) return;
    let animId = 0;
    let lastTick = performance.now();
    const step = (now: number) => {
      if (now - lastTick >= GLOBE_TICK_MS) {
        const steps = (now - lastTick) / 32;
        lastTick = now;
        setRotYaw((prev) => prev + 0.0085 * steps);
      }
      animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [isGlobeOpen, isUserTouchingGlobe]);

  // Draw Real Spiral Galaxy + Large Central 3D Globe + Orbital Rings on Fullscreen Canvas
  useEffect(() => {
    if (!isGlobeOpen || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fit central globe + tall Royal Crown + orbiting spheres strictly inside stage bounds on both desktop and mobile
    const stageGeo = computeWelcomeStageGeometry(w, h, isSymmetricRingMode, isTapBloomActive);
    const { cx, cy, globeRadius, sphereDiameter: symSphereD, symRingRadius: curSymR, orbitRadiusX: orbRX, orbitRadiusY: orbRY } =
      stageGeo;
    const galaxyMaxR = Math.max(w, h) * 0.66;

    ctx.clearRect(0, 0, w, h);

    // 1. Deep Cosmic Spiral Galaxy Nebula Glow
    const bgNebula = ctx.createRadialGradient(cx, cy, globeRadius * 0.15, cx, cy, galaxyMaxR);
    bgNebula.addColorStop(0, 'rgba(217, 119, 6, 0.28)');
    bgNebula.addColorStop(0.28, 'rgba(79, 70, 229, 0.24)');
    bgNebula.addColorStop(0.58, 'rgba(30, 58, 138, 0.20)');
    bgNebula.addColorStop(0.85, 'rgba(15, 23, 42, 0.10)');
    bgNebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bgNebula;
    ctx.fillRect(0, 0, w, h);

    // 2. Rotating Spiral Galaxy Starfield & Dust Lanes
    galaxyStars.forEach((star) => {
      const a = star.armAngle + rotYaw * 0.55;
      const r = star.distRatio * galaxyMaxR;
      const sx = cx + Math.cos(a) * r;
      const sy = cy + Math.sin(a) * r * (0.62 + 0.18 * Math.sin(rotPitch));
      const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(rotYaw * star.twinkleSpeed + star.phase));

      ctx.beginPath();
      ctx.arc(sx, sy, star.size * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = star.color;
      ctx.globalAlpha = twinkle;
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // 3. Luminous 3D Orbital Glass Tracks or Symmetrical Crown Halo around the Central Globe
    if (isSymmetricRingMode) {
      const symRingR = Math.round(symSphereD * 1.52);

      // Symmetrical Sacred Geometry Radial Rays from Central Globe to each Sphere
      ctx.save();
      for (let i = 0; i < activeOrbsList.length; i++) {
        const ang = (i / activeOrbsList.length) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * (globeRadius * 0.92), cy + Math.sin(ang) * (globeRadius * 0.92));
        ctx.lineTo(cx + Math.cos(ang) * symRingR, cy + Math.sin(ang) * symRingR);
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.34)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Glowing Golden Symmetrical Halo Track connecting the interlocking spheres
      ctx.beginPath();
      ctx.arc(cx, cy, symRingR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, globeRadius * 1.05, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(0.18);
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        orbRX,
        orbRY * Math.max(0.32, Math.cos(rotPitch * 0.8)),
        0,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Central 3D Translucent Glass & Gold Globe Body
    const sphereGrad = ctx.createRadialGradient(
      cx - globeRadius * 0.32,
      cy - globeRadius * 0.32,
      globeRadius * 0.06,
      cx,
      cy,
      globeRadius
    );
    sphereGrad.addColorStop(0, '#4A2E1B');
    sphereGrad.addColorStop(0.38, '#1E1B4B');
    sphereGrad.addColorStop(0.75, '#0F172A');
    sphereGrad.addColorStop(1, '#D97706');

    ctx.beginPath();
    ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
    ctx.fillStyle = sphereGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.7)';
    ctx.stroke();

    // 5. 3D Latitude & Longitude Meridians on Central Globe
    const projectGlobe = (latDeg: number, lonDeg: number) => {
      const lat = (latDeg * Math.PI) / 180;
      const lon = (lonDeg * Math.PI) / 180 + rotYaw;
      const x0 = Math.cos(lat) * Math.sin(lon);
      const y0 = Math.sin(lat);
      const z0 = Math.cos(lat) * Math.cos(lon);
      const y1 = y0 * Math.cos(rotPitch) - z0 * Math.sin(rotPitch);
      const z1 = y0 * Math.sin(rotPitch) + z0 * Math.cos(rotPitch);
      return {
        x: cx + x0 * globeRadius,
        y: cy - y1 * globeRadius,
        z: z1,
      };
    };

    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';

    for (let lonDeg = 0; lonDeg < 360; lonDeg += 30) {
      ctx.beginPath();
      let started = false;
      for (let latDeg = -80; latDeg <= 80; latDeg += 8) {
        const pt = projectGlobe(latDeg, lonDeg);
        if (pt.z > 0) {
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    for (let latDeg = -60; latDeg <= 60; latDeg += 30) {
      ctx.beginPath();
      let started = false;
      for (let lonDeg = 0; lonDeg <= 360; lonDeg += 8) {
        const pt = projectGlobe(latDeg, lonDeg);
        if (pt.z > 0) {
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // 6. Realistic World Continents Layout on Central Globe (Keeping exact same colors & design!)
    REAL_WORLD_CONTINENTS.forEach((cont) => {
      ctx.save();
      ctx.beginPath();
      let visibleCount = 0;
      let sumZ = 0;
      let started = false;

      for (let i = 0; i < cont.coords.length; i++) {
        const [latDeg, lonDeg] = cont.coords[i];
        const pt = projectGlobe(latDeg, lonDeg);
        if (pt.z > -0.05) {
          const distFromCenter = Math.hypot(pt.x - cx, pt.y - cy);
          let rx = pt.x;
          let ry = pt.y;
          if (distFromCenter > globeRadius * 0.985) {
            const ang = Math.atan2(pt.y - cy, pt.x - cx);
            rx = cx + Math.cos(ang) * globeRadius * 0.985;
            ry = cy + Math.sin(ang) * globeRadius * 0.985;
          }
          if (!started) {
            ctx.moveTo(rx, ry);
            started = true;
          } else {
            ctx.lineTo(rx, ry);
          }
          if (pt.z > 0) {
            visibleCount++;
            sumZ += pt.z;
          }
        } else {
          started = false;
        }
      }

      if (visibleCount >= 2) {
        const avgZ = sumZ / visibleCount;
        const alpha = Math.max(0.24, Math.min(0.88, avgZ * 0.95));
        ctx.closePath();
        ctx.fillStyle = `rgba(245, 158, 11, ${(alpha * 0.36).toFixed(3)})`;
        ctx.fill();
        ctx.lineWidth = 1.35;
        ctx.strokeStyle = `rgba(253, 230, 138, ${(alpha * 0.82).toFixed(3)})`;
        ctx.stroke();
      }
      ctx.restore();
    });

    // Sacred Golden Beacon at Jerusalem / Eretz Yisrael (31.77°N, 35.21°E)
    const jerusalemPt = projectGlobe(31.77, 35.21);
    if (jerusalemPt.z > 0.05) {
      ctx.save();
      const jGlow = ctx.createRadialGradient(
        jerusalemPt.x,
        jerusalemPt.y,
        1,
        jerusalemPt.x,
        jerusalemPt.y,
        globeRadius * 0.14
      );
      jGlow.addColorStop(0, 'rgba(255, 251, 235, 0.95)');
      jGlow.addColorStop(0.4, 'rgba(251, 191, 36, 0.65)');
      jGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.beginPath();
      ctx.arc(jerusalemPt.x, jerusalemPt.y, globeRadius * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = jGlow;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(jerusalemPt.x, jerusalemPt.y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFBEB';
      ctx.fill();
      ctx.restore();
    }

    // 7. Royal Crystal Golden Crown ("კრისტალური ოქროსფერი სამეფო გვირგვინი") with Magen David atop the Finial!
    // When spheres orbit, it sits atop the Central Globe; when spheres arrange around the Globe (`crownInsideBlend` -> 1),
    // the Crown moves right inside the center of the Globe!
    drawCrystalGoldenCrown(
      ctx,
      cx,
      cy - globeRadius,
      globeRadius,
      rotYaw,
      rotPitch,
      crownInsideBlend
    );

    // 7.5. Glass Specular Highlight Arc on Central Globe (drawn after the Crown so when the Crown is inside the Globe,
    // the translucent glass globe surface shimmers over it!)
    const glossGrad = ctx.createRadialGradient(
      cx - globeRadius * 0.38,
      cy - globeRadius * 0.38,
      globeRadius * 0.02,
      cx - globeRadius * 0.25,
      cy - globeRadius * 0.25,
      globeRadius * 0.55
    );
    glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.44)');
    glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
    ctx.fillStyle = glossGrad;
    ctx.fill();

    // 8. Celestial Particle Tail Effect following the spheres as they travel to their new positions
    const nowPerf = performance.now();
    const isBoostActive = nowPerf < tailBoostUntilRef.current;
    const totalSpheres = activeOrbsList.length;

    activeOrbsList.forEach((realm, idx) => {
      const baseAngle = (idx / totalSpheres) * Math.PI * 2 + rotYaw;
      const latWave = Math.sin((idx / totalSpheres) * Math.PI * 4) * 0.34;
      const x0 = Math.sin(baseAngle) * Math.cos(latWave);
      const y0 = Math.sin(latWave);
      const z0 = Math.cos(baseAngle) * Math.cos(latWave);
      const y1 = y0 * Math.cos(rotPitch) - z0 * Math.sin(rotPitch);

      const symAng = (((idx + ringStep) % totalSpheres) / totalSpheres) * Math.PI * 2 - Math.PI / 2;
      const tx = cx + (isSymmetricRingMode ? Math.cos(symAng) * curSymR : x0 * orbRX);
      const ty = cy + (isSymmetricRingMode ? Math.sin(symAng) * curSymR : -y1 * orbRY);

      const prevPos = sphereInterpolatedPosRef.current[idx];
      if (!prevPos) {
        sphereInterpolatedPosRef.current[idx] = { x: tx, y: ty };
      } else {
        const dx = tx - prevPos.x;
        const dy = ty - prevPos.y;
        const speed = Math.hypot(dx, dy);
        // Smooth interpolation matching the spring travel path
        const lerpFactor = isBoostActive ? 0.16 : 0.35;
        const nextX = prevPos.x + dx * lerpFactor;
        const nextY = prevPos.y + dy * lerpFactor;

        if (isBoostActive || speed > 1.4) {
          const spawnCount = isBoostActive ? 3 : 1;
          for (let s = 0; s < spawnCount; s++) {
            const frac = s / spawnCount;
            const px = prevPos.x + (nextX - prevPos.x) * frac + (Math.random() - 0.5) * 8;
            const py = prevPos.y + (nextY - prevPos.y) * frac + (Math.random() - 0.5) * 8;
            celestialParticlesRef.current.push({
              x: px,
              y: py,
              vx: -(dx * 0.03) + (Math.random() - 0.5) * 0.6,
              vy: -(dy * 0.03) + (Math.random() - 0.5) * 0.6,
              size: isBoostActive ? 2.2 + Math.random() * 2.6 : 1.4 + Math.random() * 1.4,
              alpha: isBoostActive ? 0.92 : 0.48,
              decay: isBoostActive ? 0.022 : 0.04,
              color: s % 2 === 0 ? '#FDE68A' : realm.accentColor,
            });
          }
        }
        sphereInterpolatedPosRef.current[idx] = { x: nextX, y: nextY };
      }
    });

    if (celestialParticlesRef.current.length > 72) {
      celestialParticlesRef.current.splice(0, celestialParticlesRef.current.length - 72);
    }

    ctx.save();
    for (let i = celestialParticlesRef.current.length - 1; i >= 0; i--) {
      const p = celestialParticlesRef.current[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;
      if (p.alpha <= 0.02) {
        celestialParticlesRef.current.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fill();
    }
    ctx.restore();
  }, [
    isGlobeOpen,
    rotYaw,
    rotPitch,
    galaxyStars,
    isSymmetricRingMode,
    ringStep,
    isTapBloomActive,
    activeOrbsList,
    crownInsideBlend,
  ]);

  // Compute 3D Orbiting Crystal Spheres positions around the central Globe
  const orbitingGlassSpheres = useMemo(() => {
    const total = activeOrbsList.length;
    return activeOrbsList.map((orb, idx) => {
      // Distribute evenly around a 3D orbital ring + subtle latitude wave
      const baseAngle = (idx / total) * Math.PI * 2 + rotYaw;
      const latWave = Math.sin((idx / total) * Math.PI * 4) * 0.34;

      const x0 = Math.sin(baseAngle) * Math.cos(latWave);
      const y0 = Math.sin(latWave);
      const z0 = Math.cos(baseAngle) * Math.cos(latWave);

      const y1 = y0 * Math.cos(rotPitch) - z0 * Math.sin(rotPitch);
      const z1 = y0 * Math.sin(rotPitch) + z0 * Math.cos(rotPitch);

      return {
        orb,
        idx,
        nx: x0,
        ny: -y1,
        nz: z1,
      };
    });
  }, [rotYaw, rotPitch, activeOrbsList]);

  return (
    <>
      <AnimatePresence mode="wait">
        {isGlobeOpen ? (
          <motion.div
            id="galactic-globe-portal"
            data-galactic-home="true"
            ref={portalRootRef}
            key="galactic-globe-portal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.32 }}
            className={`fixed inset-0 ${hasOverlayModalOpen ? 'z-[120]' : 'z-[500]'} bg-[#040308] text-[#FAF5EB] overflow-hidden flex flex-col justify-between select-none`}
          >
            {/* Deep Galaxy Backdrop */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,#171126_0%,#090612_58%,#030206_100%)]"
            />

            {/* ULTRA-COMPACT TOP HEADER BAR (Translucent 3D Glass Globe Icon + Translucent "დაფაზე შესვლა" Button) */}
            <div className="relative z-30 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 bg-black/30 backdrop-blur-md border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  data-raw-btn="true"
                  data-globe-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMainMenuOpen(true);
                  }}
                  aria-label="აპლიკაციის მთავარი მენიუ"
                  title="აპლიკაციის მთავარი მენიუ"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 24%, rgba(255,255,255,0.45) 0%, rgba(217,119,6,0.34) 38%, rgba(15,23,42,0.78) 78%, rgba(3,7,18,0.92) 100%)',
                    perspective: '300px',
                  }}
                  className="relative w-8 h-8 rounded-full border border-amber-200/60 text-amber-200 flex items-center justify-center backdrop-blur-xl shadow-[0_6px_18px_rgba(0,0,0,0.8),0_0_14px_rgba(251,191,36,0.28),inset_0_1.5px_4px_rgba(255,255,255,0.72)] shrink-0 overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80"
                >
                  <AxialRotatingSphereCanvas accentColor="#F59E0B" idx={0} />
                  <span className="pointer-events-none absolute top-1 left-1.5 w-2.5 h-1 rounded-full bg-white/70 blur-[0.3px] -rotate-12 z-20" />
                  <motion.span
                    animate={{ rotateY: [0, 360] }}
                    transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
                    style={{ transformStyle: 'preserve-3d' }}
                    className="relative z-10 flex items-center justify-center"
                  >
                    <Globe className="w-4 h-4 text-amber-200 drop-shadow" />
                  </motion.span>
                </button>
                <h2 className="hidden md:inline text-xs sm:text-sm font-black tracking-tight text-[#FAF5EB] truncate">
                  გალაქტიკური პორტალი • <span dir="rtl" className="font-serif text-amber-300">כתר תורה ומגן דוד</span>
                </h2>
              </div>

              {/* Top right translucent crystal action buttons */}
              <div data-globe-control="true" className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-raw-btn="true"
                  data-globe-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOrbsModalOpen(true);
                  }}
                  style={{
                    background:
                      'radial-gradient(circle at 30% 24%, rgba(255,255,255,0.75) 0%, rgba(253,230,138,0.45) 45%, rgba(217,119,6,0.35) 100%)',
                  }}
                  title="ბურთულების / შორთქათების დამატება-გამოკლება (ან ორჯერ დააწკაპუნეთ გლობუსზე)"
                  className="relative h-8 px-2.5 sm:px-3 rounded-full border border-white/80 text-amber-100 font-black text-[10px] sm:text-[11px] flex items-center gap-1 backdrop-blur-xl shadow-[0_6px_18px_rgba(0,0,0,0.65),0_0_14px_rgba(251,191,36,0.35),inset_0_1.5px_4px_rgba(255,255,255,0.85)] hover:border-amber-200 transition-all cursor-pointer overflow-hidden"
                >
                  <Plus className="w-3.5 h-3.5 text-white shrink-0" />
                  <span>ბურთულები ({activeOrbsList.length}/{MAX_ACTIVE_GLOBE_ORBS})</span>
                </button>

                <a
                  href="/export/Talmud-Bavli-3D.apk"
                  download="Talmud-Bavli-3D.apk"
                  data-globe-control="true"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    background:
                      'radial-gradient(circle at 30% 24%, rgba(255,255,255,0.34) 0%, rgba(217,119,6,0.26) 38%, rgba(15,23,42,0.75) 78%, rgba(3,7,18,0.9) 100%)',
                  }}
                  title="Android APK ფაილის ჩამოტვირთვა (Export APK)"
                  className="relative h-8 px-2.5 sm:px-3 rounded-full border border-amber-200/55 text-amber-100 font-black text-[10px] sm:text-[11px] flex items-center gap-1 backdrop-blur-xl shadow-[0_8px_22px_rgba(0,0,0,0.78),0_0_14px_rgba(251,191,36,0.22),inset_0_1.5px_4px_rgba(255,255,255,0.65)] hover:border-amber-200 transition-all cursor-pointer overflow-hidden"
                >
                  <Download className="w-3 h-3 text-amber-200 shrink-0" />
                  <span className="hidden xs:inline">APK</span>
                </a>

                <button
                  type="button"
                  data-raw-btn="true"
                  data-globe-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseGlobe();
                  }}
                  style={{
                    background:
                      'radial-gradient(circle at 30% 24%, rgba(255,255,255,0.42) 0%, rgba(217,119,6,0.34) 38%, rgba(15,23,42,0.78) 78%, rgba(3,7,18,0.92) 100%)',
                  }}
                  className="relative h-8 px-3 sm:px-3.5 rounded-full border border-amber-200/65 text-[#FAF5EB] font-black text-[10.5px] sm:text-xs flex items-center gap-1.5 backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.82),0_0_18px_rgba(251,191,36,0.28),inset_0_1.5px_4px_rgba(255,255,255,0.72)] cursor-pointer hover:border-white active:scale-95 transition-all overflow-hidden"
                >
                  <span className="pointer-events-none absolute top-1 left-2.5 w-5 h-1.5 rounded-full bg-white/55 blur-[0.5px] -rotate-6" />
                  <span className="text-amber-100 drop-shadow">დაფაზე შესვლა</span>
                  <X className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                </button>
              </div>
            </div>

            {/* FULL-VIEWPORT GALAXY + CENTRAL 3D GLOBE + ORBITING / SYMMETRICAL 3D CRYSTAL SPHERES */}
            <div
              ref={stageRef}
              onDoubleClick={(e) => {
                const target = e.target as HTMLElement | null;
                if (
                  target?.closest('[data-globe-sphere="true"]') ||
                  target?.closest('[data-globe-control="true"]')
                ) {
                  return;
                }
                e.stopPropagation();
                setIsOrbsModalOpen(true);
              }}
              onPointerDown={(e) => {
                // Support double-tap on touch screens to open the Crystal Orbs Manager Modal
                const target = e.target as HTMLElement | null;
                if (
                  !target?.closest('[data-globe-sphere="true"]') &&
                  !target?.closest('[data-globe-control="true"]')
                ) {
                  const now = performance.now();
                  if (now - lastGlobeTapTimeRef.current < 310) {
                    setIsOrbsModalOpen(true);
                    lastGlobeTapTimeRef.current = 0;
                    return;
                  }
                  lastGlobeTapTimeRef.current = now;
                }
                wasDraggedRef.current = false;
                dragStartRef.current = {
                  x: e.clientX,
                  y: e.clientY,
                  yaw: rotYaw,
                  pitch: rotPitch,
                  moved: false,
                };
              }}
              onPointerMove={(e) => {
                if (!dragStartRef.current) return;
                const dx = e.clientX - dragStartRef.current.x;
                const dy = e.clientY - dragStartRef.current.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 8) {
                  dragStartRef.current.moved = true;
                  wasDraggedRef.current = true;
                  setIsUserTouchingGlobe(true);
                  setRotYaw(dragStartRef.current.yaw + dx * 0.0075);
                  setRotPitch(
                    Math.max(
                      -1.05,
                      Math.min(1.05, dragStartRef.current.pitch + dy * 0.0065)
                    )
                  );
                }
              }}
              onPointerUp={() => {
                dragStartRef.current = null;
                setIsUserTouchingGlobe(false);
              }}
              onPointerCancel={() => {
                dragStartRef.current = null;
                setIsUserTouchingGlobe(false);
              }}
              className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden cursor-pointer active:cursor-grabbing touch-none"
            >
              <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />

              {/* Expanding Golden Halo Ripple when user taps outside the spheres (centered at lifted galaxy position) */}
              <AnimatePresence>
                {tapRippleKey > 0 && (
                  <motion.div
                    key={`tap-ripple-${tapRippleKey}`}
                    initial={{ scale: 0.42, opacity: 0.85 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      width: `${Math.round(computeWelcomeStageGeometry(stageSize.width, stageSize.height, isSymmetricRingMode, isTapBloomActive).globeRadius * 2.04)}px`,
                      height: `${Math.round(computeWelcomeStageGeometry(stageSize.width, stageSize.height, isSymmetricRingMode, isTapBloomActive).globeRadius * 2.04)}px`,
                      marginTop: `${computeWelcomeStageGeometry(stageSize.width, stageSize.height, isSymmetricRingMode, isTapBloomActive).galaxyCenterOffsetY * 2}px`,
                    }}
                    className="pointer-events-none absolute rounded-full border-2 border-amber-300/80 shadow-[0_0_45px_rgba(251,191,36,0.65)]"
                  />
                )}
              </AnimatePresence>

              {/* Large 3D Orbiting & Symmetrical Ring Crystal Transparent Spheres Container */}
              <div className="relative w-full h-full pointer-events-none flex items-center justify-center">
                {orbitingGlassSpheres.map(({ orb, idx, nx, ny, nz }) => {
                  const total = activeOrbsList.length;
                  const stageGeo = computeWelcomeStageGeometry(
                    stageSize.width,
                    stageSize.height,
                    isSymmetricRingMode,
                    isTapBloomActive
                  );
                  const {
                    galaxyCenterOffsetY,
                    sphereDiameter,
                    symRingRadius,
                    orbitRadiusX,
                    orbitRadiusY,
                    globeRadius,
                  } = stageGeo;

                  const isOrbEnabled = isGlobeOrbEnabled(orb.id);
                  const symAngle =
                    (((idx + ringStep) % total) / total) * Math.PI * 2 - Math.PI / 2;
                  const effectiveSymRadius = isSymmetricRingMode
                    ? symRingRadius + (isOrbEnabled ? Math.round(sphereDiameter * 0.12) : -Math.round(sphereDiameter * 0.04))
                    : symRingRadius;

                  const chainTargetX = isSymmetricRingMode
                    ? Math.cos(symAngle) * effectiveSymRadius
                    : nx * orbitRadiusX;
                  const chainTargetY =
                    (isSymmetricRingMode
                      ? Math.sin(symAngle) * effectiveSymRadius
                      : ny * orbitRadiusY) + galaxyCenterOffsetY;

                  // Multi-Origin Swaying Ascent Calculation:
                  // Each sphere emerges from one of several distinct origin points (`MULTI_SPAWN_ORIGINS`),
                  // sways left and right (`აქეთ-იქით ქანავით`), and smoothly joins the rotating chain around the globe!
                  const originCluster = MULTI_SPAWN_ORIGINS[idx % MULTI_SPAWN_ORIGINS.length];
                  const staggerDelay = (idx / Math.max(1, total)) * 0.32;
                  const localP = Math.max(
                    0,
                    Math.min(1, (ascendProgress - staggerDelay) / (1 - staggerDelay))
                  );
                  // Smooth cubic ease-out for joining the chain
                  const easeJoin = 1 - Math.pow(1 - localP, 3);
                  // Multi-origin starting coordinates
                  const scatterSpreadX =
                    originCluster.xRatio * stageSize.width +
                    Math.sin(idx * 2.3) * 34;
                  const bottomStartY =
                    originCluster.yRatio * stageSize.height +
                    (idx % 3) * 32 +
                    galaxyCenterOffsetY;
                  // Skyward arc peak before settling into orbital chain
                  const skyArcOffsetY = -Math.sin(localP * Math.PI) * (stageSize.height * 0.14);
                  // Prominent left-right swaying oscillation ("აქეთ-იქით ქანავით") that dampens as it joins the chain
                  const swayAmplitude = (1 - easeJoin) * 76;
                  const swayOffsetX =
                    Math.sin(localP * Math.PI * 4.6 + idx * 1.45) * swayAmplitude;

                  const targetX =
                    ascendProgress < 1
                      ? scatterSpreadX * (1 - easeJoin) + chainTargetX * easeJoin + swayOffsetX
                      : chainTargetX;
                  const targetY =
                    ascendProgress < 1
                      ? bottomStartY * (1 - easeJoin) + chainTargetY * easeJoin + skyArcOffsetY
                      : chainTargetY;

                  const targetGlobeScale = (globeRadius * 2) / sphereDiameter;

                  const isSelectedAnimating = burstingOrbState?.orb.id === orb.id;
                  const isAnotherAnimating = burstingOrbState !== null && !isSelectedAnimating;

                  const baseRingScale = isTapBloomActive ? 1.05 : 1;
                  const enabledRingScale = isSymmetricRingMode
                    ? isOrbEnabled
                      ? baseRingScale * 1.28
                      : baseRingScale * 0.84
                    : 1;
                  const depthScale = isSymmetricRingMode
                    ? enabledRingScale
                    : (0.74 + (nz + 1) * 0.21) * (isOrbEnabled ? 1.06 : 0.94);
                  const rawOpacity = isSymmetricRingMode
                    ? isOrbEnabled
                      ? 1
                      : 0.72
                    : Math.max(0.48, Math.min(1, (0.62 + (nz + 1) * 0.22) * (isOrbEnabled ? 1 : 0.82)));
                  const isCurrent = orb.realmId === activeRealm && orb.id === activeRealm;

                  const finalOpacity = isSelectedAnimating
                    ? 0
                    : isAnotherAnimating
                      ? 0.12
                      : ascendProgress < 1
                        ? Math.min(1, localP * 1.8) * rawOpacity
                        : rawOpacity;

                  const finalScale = isAnotherAnimating
                    ? depthScale * 0.72
                    : depthScale * (ascendProgress < 1 ? 0.78 + 0.22 * easeJoin : 1);

                  return (
                    <motion.button
                      key={orb.id}
                      type="button"
                      data-globe-sphere="true"
                      disabled={burstingOrbState !== null}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOrbClickWithCinematicBurst(
                          orb,
                          targetX,
                          targetY,
                          depthScale,
                          sphereDiameter,
                          galaxyCenterOffsetY,
                          targetGlobeScale
                        );
                      }}
                      animate={{
                        x: targetX,
                        y: targetY,
                        scale: finalScale,
                        opacity: finalOpacity,
                      }}
                      transition={
                        ascendProgress < 1
                          ? {
                              type: 'tween',
                              duration: 0.04,
                              ease: 'linear',
                            }
                          : isSymmetricRingMode || isReturningToOrbit
                            ? {
                                type: 'spring',
                                stiffness: 112,
                                damping: 15,
                                mass: 0.85,
                                delay: idx * 0.025,
                              }
                            : {
                                type: 'tween',
                                duration: 0.06,
                                ease: 'linear',
                              }
                      }
                      whileHover={{ scale: depthScale * 1.12 }}
                      whileTap={{ scale: depthScale * 0.94 }}
                      style={{
                        width: `${sphereDiameter}px`,
                        height: `${sphereDiameter}px`,
                        left: '50%',
                        top: '50%',
                        marginLeft: `${-sphereDiameter / 2}px`,
                        marginTop: `${-sphereDiameter / 2}px`,
                        zIndex: isSymmetricRingMode
                          ? isCurrent
                            ? 220
                            : isOrbEnabled
                              ? 180 + idx
                              : 90 + idx
                          : Math.round((nz + 2) * 50) + (isOrbEnabled ? 15 : 0),
                        // Delicate Luminous Crystal Spheres with gem reflections & rich crystal transparency
                        background: isCurrent
                          ? `radial-gradient(circle at 28% 22%, rgba(255,255,255,0.72) 0%, rgba(254,240,138,0.42) 24%, ${orb.accentColor}33 58%, ${orb.accentColor}77 100%)`
                          : isOrbEnabled
                            ? `radial-gradient(circle at 28% 22%, rgba(255,255,255,0.68) 0%, rgba(254,240,138,0.24) 28%, ${orb.accentColor}30 62%, ${orb.accentColor}72 100%)`
                            : `radial-gradient(circle at 28% 22%, rgba(255,255,255,0.38) 0%, rgba(255,255,255,0.10) 28%, ${orb.accentColor}1c 62%, ${orb.accentColor}44 100%)`,
                        boxShadow: isCurrent
                          ? `0 0 34px ${orb.accentColor}bb, 0 0 16px rgba(255,255,255,0.65), inset 0 3px 8px rgba(255,255,255,0.75), inset 0 -4px 12px ${orb.accentColor}88`
                          : isOrbEnabled
                            ? `0 14px 34px rgba(0,0,0,0.6), 0 0 28px ${orb.accentColor}7a, inset 0 3px 9px rgba(255,255,255,0.75), inset 0 -4px 12px ${orb.accentColor}77`
                            : `0 8px 20px rgba(0,0,0,0.45), 0 0 10px ${orb.accentColor}33, inset 0 2px 5px rgba(255,255,255,0.35), inset 0 -2px 6px ${orb.accentColor}33`,
                      }}
                      className={`sphere-orbit-wrapper pointer-events-auto absolute rounded-full border overflow-hidden [contain:layout_paint] [will-change:transform] flex flex-col items-center justify-center px-1.5 py-1.5 text-center cursor-pointer box-border ${
                        isCurrent
                          ? 'border-white/95 ring-2 ring-amber-300/95 text-white'
                          : isOrbEnabled
                            ? 'border-amber-200/85 ring-1 ring-amber-300/55 text-white hover:border-white'
                            : 'border-white/30 text-white/80 hover:border-white/55'
                      }`}
                    >
                      {/* True 3D Axial Rotating Sphere Mesh (meridians, parallels, continents & equatorial nodes spinning around its own axis!) */}
                      <AxialRotatingSphereCanvas
                        accentColor={orb.accentColor}
                        idx={idx}
                      />

                      {/* 3D Crystal Sphere Specular Glints (Top & Bottom Caustic Rim) */}
                      <span className="pointer-events-none absolute top-1.5 left-3.5 w-6 h-2 rounded-full bg-white/70 blur-[0.4px] -rotate-12 z-20" />
                      <span className="pointer-events-none absolute top-3.5 left-2.5 w-2.5 h-1 rounded-full bg-white/55 blur-[0.2px] -rotate-12 z-20" />
                      <span
                        style={{ backgroundColor: orb.accentColor }}
                        className="pointer-events-none absolute bottom-1.5 right-3.5 w-6 h-1.5 rounded-full opacity-45 blur-[1.5px] z-20"
                      />

                      {/* 3D Double-Sided Axial Spinning Content rotating around the sphere's vertical axis */}
                      <AxialSpinningOrbContent idx={idx}>
                        <span
                          dir="rtl"
                          style={{
                            textShadow:
                              '0 1.5px 3px rgba(0,0,0,0.92), 0 0 8px rgba(0,0,0,0.75)',
                          }}
                          className="relative z-10 font-serif text-[11px] sm:text-sm font-black leading-none mb-0.5 text-amber-100 max-w-[88%] truncate"
                        >
                          {orb.badgeHe}
                        </span>
                        <span
                          style={{
                            textShadow:
                              '0 1.5px 3px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.8)',
                          }}
                          className="relative z-10 text-[10.5px] sm:text-xs font-black leading-tight max-w-[94%] truncate text-white"
                        >
                          {orb.mainKa}
                        </span>
                        {orb.subKa && (
                          <span
                            style={{
                              textShadow:
                                '0 1px 2.5px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.8)',
                            }}
                            className="relative z-10 text-[7.5px] sm:text-[9px] font-extrabold leading-tight tracking-tighter w-full px-1 text-center whitespace-nowrap text-amber-50 mt-0.5 truncate"
                          >
                            {orb.subKa}
                          </span>
                        )}
                      </AxialSpinningOrbContent>
                    </motion.button>
                  );
                })}

                {/* CINEMATIC SPHERE CENTERING, ZOOMING & SUPERNOVA BURST OVERLAY */}
                <AnimatePresence>
                  {burstingOrbState && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-[9990]">
                      {/* Ambient Cosmic Focus Backdrop Layer — gently dims background so user tracks the hero sphere effortlessly */}
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{
                          opacity: burstingOrbState.phase === 'burst' ? 0.5 : 0.28,
                        }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.8 }}
                        className="absolute inset-0 bg-black/60 backdrop-blur-[1px] pointer-events-none z-[9991]"
                      />

                      {/* 1. The Gliding, Zooming, Resonating, and Popping Hero Sphere */}
                      <motion.div
                        key={`bursting-hero-${burstingOrbState.orb.id}`}
                        initial={{
                          x: burstingOrbState.startX,
                          y: burstingOrbState.startY,
                          scale: burstingOrbState.startScale,
                          opacity: 1,
                        }}
                        animate={
                          burstingOrbState.phase === 'glide'
                            ? {
                                x: 0,
                                y: burstingOrbState.galaxyCenterOffsetY,
                                scale: burstingOrbState.targetScale,
                                opacity: 1,
                              }
                            : burstingOrbState.phase === 'resonate'
                              ? {
                                  x: 0,
                                  y: burstingOrbState.galaxyCenterOffsetY,
                                  scale: [
                                    burstingOrbState.targetScale,
                                    burstingOrbState.targetScale * 1.05,
                                    burstingOrbState.targetScale * 1.02,
                                  ],
                                  opacity: 1,
                                }
                              : {
                                  x: 0,
                                  y: burstingOrbState.galaxyCenterOffsetY,
                                  scale: burstingOrbState.targetScale * 1.48,
                                  opacity: 0,
                                  filter: 'brightness(3.5) blur(12px)',
                                }
                        }
                        transition={
                          burstingOrbState.phase === 'glide'
                            ? {
                                duration: 0.28,
                                ease: [0.16, 1, 0.3, 1], // Snappy, responsive glide
                              }
                            : burstingOrbState.phase === 'resonate'
                              ? {
                                  duration: 0.14,
                                  ease: 'easeInOut',
                                }
                              : {
                                  duration: 0.22,
                                  ease: 'easeOut',
                                }
                        }
                        style={{
                          width: `${burstingOrbState.sphereDiameter}px`,
                          height: `${burstingOrbState.sphereDiameter}px`,
                          position: 'absolute',
                          left: '50%',
                          top: '50%',
                          marginLeft: `${-burstingOrbState.sphereDiameter / 2}px`,
                          marginTop: `${-burstingOrbState.sphereDiameter / 2}px`,
                          borderRadius: '9999px',
                          boxShadow:
                            burstingOrbState.phase === 'glide'
                              ? `0 0 65px ${burstingOrbState.orb.accentColor}, 0 0 110px rgba(255,255,255,0.85), inset 0 4px 16px rgba(255,255,255,0.95), inset 0 -6px 20px ${burstingOrbState.orb.accentColor}`
                              : burstingOrbState.phase === 'resonate'
                                ? `0 0 95px #FFFFFF, 0 0 160px ${burstingOrbState.orb.accentColor}, inset 0 0 45px #FFFFFF, 0 0 220px rgba(253,230,138,0.7)`
                                : `0 0 160px #FFFFFF, 0 0 240px ${burstingOrbState.orb.accentColor}, inset 0 0 50px #FFFFFF`,
                          background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.96) 0%, rgba(254,240,138,0.65) 24%, ${burstingOrbState.orb.accentColor}66 60%, ${burstingOrbState.orb.accentColor}ee 100%)`,
                          zIndex: 9995,
                        }}
                        className="pointer-events-none border-2 border-white/95 overflow-hidden flex flex-col items-center justify-center text-center backdrop-blur-md"
                      >
                        <AxialRotatingSphereCanvas
                          accentColor={burstingOrbState.orb.accentColor}
                          idx={0}
                        />

                        {/* Caustic Glass Specular Highlights */}
                        <span className="pointer-events-none absolute top-2 left-4 w-12 h-3.5 rounded-full bg-white/85 blur-[0.4px] -rotate-12 z-20" />
                        <span className="pointer-events-none absolute top-5 left-3 w-5 h-2 rounded-full bg-white/70 blur-[0.2px] -rotate-12 z-20" />
                        <span
                          style={{ backgroundColor: burstingOrbState.orb.accentColor }}
                          className="pointer-events-none absolute bottom-2 right-4 w-12 h-2.5 rounded-full opacity-60 blur-[2px] z-20"
                        />

                        {/* Sacred Hebrew & Georgian Typography scaling with the sphere */}
                        <div className="relative z-10 flex flex-col items-center justify-center p-2">
                          <span
                            dir="rtl"
                            style={{
                              textShadow:
                                '0 2px 6px rgba(0,0,0,0.95), 0 0 14px rgba(255,255,255,0.85)',
                            }}
                            className="font-serif text-sm sm:text-base font-black leading-none mb-1 text-amber-100"
                          >
                            {burstingOrbState.orb.badgeHe}
                          </span>
                          <span
                            style={{
                              textShadow:
                                '0 2px 6px rgba(0,0,0,0.95), 0 0 16px rgba(0,0,0,0.9)',
                            }}
                            className="text-xs sm:text-sm font-black leading-tight text-white"
                          >
                            {burstingOrbState.orb.mainKa}
                          </span>
                          {burstingOrbState.orb.subKa && (
                            <span
                              style={{ textShadow: '0 1.5px 4px rgba(0,0,0,0.95)' }}
                              className="text-[9px] sm:text-[10.5px] font-extrabold text-amber-200 mt-0.5 tracking-tight"
                            >
                              {burstingOrbState.orb.subKa}
                            </span>
                          )}
                        </div>
                      </motion.div>

                      {/* 2. Crystal Resonance Halo When Reached Center & Exactly Equals Globe in Size */}
                      {burstingOrbState.phase === 'resonate' && (
                        <motion.div
                          key={`resonate-halo-${burstingOrbState.orb.id}`}
                          initial={{ scale: 0.95, opacity: 0 }}
                          animate={{ scale: [1, 1.1, 1], opacity: [0.75, 1, 0.8] }}
                          transition={{ duration: 0.25, ease: 'easeInOut' }}
                          style={{
                            width: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                            height: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                            marginLeft: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2}px`,
                            marginTop: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2 + burstingOrbState.galaxyCenterOffsetY}px`,
                            borderColor: '#FDE68A',
                            boxShadow: `0 0 75px #FFFFFF, 0 0 130px ${burstingOrbState.orb.accentColor}, inset 0 0 35px rgba(255,255,255,0.85)`,
                          }}
                          className="absolute rounded-full border-2 pointer-events-none z-[9994]"
                        />
                      )}

                      {/* 3. Supernova Burst Shockwaves, Cosmic Rays & Radiant Stardust When It Pops ("სკდება") */}
                      {burstingOrbState.phase === 'burst' && (
                        <div
                          style={{
                            position: 'absolute',
                            left: '50%',
                            top: '50%',
                          }}
                          className="pointer-events-none flex items-center justify-center z-[9998]"
                        >
                          {/* Central Stellar Core Flash */}
                          <motion.div
                            initial={{ scale: 0.35, opacity: 1 }}
                            animate={{ scale: 3.8, opacity: 0 }}
                            transition={{ duration: 0.4, ease: 'easeOut' }}
                            style={{
                              width: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              height: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              marginLeft: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2}px`,
                              marginTop: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2 + burstingOrbState.galaxyCenterOffsetY}px`,
                              background: `radial-gradient(circle, #FFFFFF 0%, rgba(255,255,255,0.98) 25%, ${burstingOrbState.orb.accentColor}cc 52%, rgba(245,158,11,0.4) 72%, transparent 88%)`,
                            }}
                            className="absolute rounded-full"
                          />

                          {/* Primary Concentric Golden Shockwave Ring */}
                          <motion.div
                            initial={{ scale: 0.85, opacity: 1 }}
                            animate={{ scale: 4.2, opacity: 0 }}
                            transition={{ duration: 0.45, ease: 'easeOut' }}
                            style={{
                              width: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              height: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              marginLeft: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2}px`,
                              marginTop: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2 + burstingOrbState.galaxyCenterOffsetY}px`,
                              borderColor: '#FDE68A',
                              boxShadow: `0 0 65px #FDE68A, inset 0 0 35px ${burstingOrbState.orb.accentColor}`,
                            }}
                            className="absolute rounded-full border-4"
                          />

                          {/* Secondary Orb Accent Color Shockwave Ring */}
                          <motion.div
                            initial={{ scale: 0.72, opacity: 0.95 }}
                            animate={{ scale: 4.8, opacity: 0 }}
                            transition={{ duration: 0.5, delay: 0.02, ease: 'easeOut' }}
                            style={{
                              width: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              height: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              marginLeft: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2}px`,
                              marginTop: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2 + burstingOrbState.galaxyCenterOffsetY}px`,
                              borderColor: burstingOrbState.orb.accentColor,
                              boxShadow: `0 0 55px ${burstingOrbState.orb.accentColor}, inset 0 0 25px ${burstingOrbState.orb.accentColor}`,
                            }}
                            className="absolute rounded-full border-3"
                          />

                          {/* Tertiary Diamond Horizon Wave */}
                          <motion.div
                            initial={{ scale: 0.65, opacity: 0.9 }}
                            animate={{ scale: 5.6, opacity: 0 }}
                            transition={{ duration: 1.4, delay: 0.08, ease: 'easeOut' }}
                            style={{
                              width: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              height: `${burstingOrbState.sphereDiameter * burstingOrbState.targetScale}px`,
                              marginLeft: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2}px`,
                              marginTop: `${(-burstingOrbState.sphereDiameter * burstingOrbState.targetScale) / 2 + burstingOrbState.galaxyCenterOffsetY}px`,
                              borderColor: '#FFFFFF',
                              boxShadow: '0 0 45px rgba(255, 255, 255, 0.9)',
                            }}
                            className="absolute rounded-full border-2"
                          />

                          {/* 12 Radiant Celestial Starburst Light Beams */}
                          {Array.from({ length: 12 }).map((_, rayIdx) => {
                            const rayAngle = (rayIdx / 12) * 360;
                            const rayLength =
                              burstingOrbState.sphereDiameter *
                              burstingOrbState.targetScale *
                              1.8;
                            return (
                              <motion.div
                                key={`burst-ray-${rayIdx}`}
                                initial={{ opacity: 1, scaleY: 0.2, scaleX: 1 }}
                                animate={{
                                  opacity: [1, 0.9, 0],
                                  scaleY: [0.2, 1.4, 1.8],
                                  rotate: [rayAngle, rayAngle + 12],
                                }}
                                transition={{ duration: 1.15, ease: 'easeOut' }}
                                style={{
                                  position: 'absolute',
                                  width: '3.5px',
                                  height: `${rayLength}px`,
                                  marginTop: `${burstingOrbState.galaxyCenterOffsetY}px`,
                                  transformOrigin: 'center center',
                                  background: `linear-gradient(to top, transparent, #FFFFFF 40%, ${burstingOrbState.orb.accentColor} 70%, transparent 100%)`,
                                  boxShadow: `0 0 16px ${burstingOrbState.orb.accentColor}`,
                                }}
                              />
                            );
                          })}

                          {/* 42 Sparkling Cosmic Stardust & Gemstone Shards Bursting Radially */}
                          {Array.from({ length: 42 }).map((_, pIdx) => {
                            const angle = (pIdx / 42) * Math.PI * 2;
                            const distance =
                              burstingOrbState.sphereDiameter *
                                burstingOrbState.targetScale *
                                0.72 +
                              (pIdx % 7) * 42;
                            const pSize = 4.5 + (pIdx % 6) * 3.2;
                            const isStar = pIdx % 3 === 0;
                            const color =
                              pIdx % 5 === 0
                                ? '#FFFFFF'
                                : pIdx % 5 === 1
                                  ? '#FDE68A'
                                  : pIdx % 5 === 2
                                    ? burstingOrbState.orb.accentColor
                                    : pIdx % 5 === 3
                                      ? '#F59E0B'
                                      : '#E5B84B';
                            return (
                              <motion.div
                                key={`burst-shard-${pIdx}`}
                                initial={{
                                  x: 0,
                                  y: burstingOrbState.galaxyCenterOffsetY,
                                  scale: 0.35,
                                  opacity: 1,
                                }}
                                animate={{
                                  x: Math.cos(angle) * distance,
                                  y:
                                    burstingOrbState.galaxyCenterOffsetY +
                                    Math.sin(angle) * distance,
                                  scale: [0.35, 1.45, 0],
                                  opacity: [1, 1, 0],
                                  rotate: [0, pIdx * 72],
                                }}
                                transition={{
                                  duration: 1.05 + (pIdx % 4) * 0.12,
                                  ease: [0.16, 1, 0.3, 1],
                                }}
                                style={{
                                  position: 'absolute',
                                  width: `${pSize}px`,
                                  height: `${pSize}px`,
                                  backgroundColor: color,
                                  boxShadow: `0 0 16px ${color}, 0 0 30px rgba(255,255,255,0.9)`,
                                  borderRadius: isStar ? '2px' : '9999px',
                                  transform: isStar ? 'rotate(45deg)' : undefined,
                                }}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </AnimatePresence>
              </div>

              {/* In-app Georgian Notice when user taps a non-enabled globe orb */}
              <AnimatePresence>
                {disabledOrbNotice && (
                  <motion.div
                    key={disabledOrbNotice.ts}
                    role="status"
                    aria-live="polite"
                    data-testid="globe-orb-disabled-notice"
                    initial={{ opacity: 0, y: 18, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, scale: 0.95 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => setDisabledOrbNotice(null)}
                    className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9995] max-w-[90vw] w-max px-4 py-2.5 rounded-2xl border border-amber-300/55 bg-[#0B0D14]/92 backdrop-blur-md shadow-[0_14px_38px_rgba(0,0,0,0.65),0_0_24px_rgba(245,158,11,0.22)] text-center pointer-events-auto cursor-pointer"
                  >
                    <div className="text-xs sm:text-sm font-black text-amber-200 leading-snug">
                      „{disabledOrbNotice.labelKa}“ — ჯერჯობით არ მუშაობს
                    </div>
                    <div className="text-[10.5px] sm:text-[11px] font-semibold text-white/75 mt-0.5">
                      აქტიურია: სეფარია, თორა, თალმუდი და შულხან არუხი
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Crystal Shortcut Spheres Customization Modal (Opened on Double-Click of Globe or Header Button) */}
              <CrystalOrbsSelectorModal
                isOpen={isOrbsModalOpen}
                onClose={() => setIsOrbsModalOpen(false)}
                activeOrbIds={activeOrbIds}
                onToggleOrbId={handleToggleOrbId}
                onResetDefault={handleResetDefaultOrbs}
              />

              {/* Soft dismiss backdrop when Kacuna dialog is open on Globe */}
              <AnimatePresence>
                {kacunaExpanded && (
                  <motion.div
                    key="globe-kacuna-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => setKacunaExpanded(false)}
                    className="fixed inset-0 z-[225] bg-black/15 cursor-pointer pointer-events-auto"
                  />
                )}
              </AnimatePresence>

              {/* FLOATING KACUNA ("კაცუნა") AI SCHOLAR GREETER ON THE 3D GLOBE SCREEN — LIGHT CRYSTAL TRANSPARENT DESIGN */}
              <div
                data-globe-control="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className={`fixed bottom-4 left-3 right-3 sm:right-auto sm:left-5 z-[230] flex flex-col items-start gap-2 max-w-[95vw] ${
                  kacunaSearchResult || kacunaSearchLoading ? 'sm:max-w-lg' : 'sm:max-w-md'
                } pointer-events-auto`}
              >
                <AnimatePresence>
                  {kacunaExpanded && (
                    <motion.div
                      key="globe-kacuna-dialog"
                      data-kacuna-dialog="true"
                      initial={{ opacity: 0, y: 14, scale: 0.97 }}
                      animate={{ opacity: 1, y: dialogDragOffset.y, x: dialogDragOffset.x, scale: 1 }}
                      exit={{ opacity: 0, y: 24, scale: 0.96 }}
                      transition={
                        isDialogDragging
                          ? { duration: 0 }
                          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                      }
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(253,230,138,0.12) 22%, rgba(26,17,28,0.92) 60%, rgba(8,5,15,0.97) 100%)',
                        backdropFilter: 'blur(16px)',
                        WebkitBackdropFilter: 'blur(16px)',
                        willChange: 'transform, opacity',
                        boxShadow:
                          '0 20px 50px rgba(0,0,0,0.72), 0 0 24px rgba(245,158,11,0.22), inset 0 1px 3px rgba(255,255,255,0.65)',
                      }}
                      className="relative w-full rounded-2xl p-3 sm:p-4 border-2 border-amber-300/75 text-[#FAF5EB] overflow-hidden max-h-[75vh] flex flex-col"
                    >
                      <span className="pointer-events-none absolute top-1 left-3 right-3 h-2 rounded-full bg-gradient-to-r from-transparent via-white/40 to-transparent z-20" />
                      <div
                        onPointerDown={handleDialogDragStart}
                        onPointerMove={handleDialogDragMove}
                        onPointerUp={handleDialogDragEnd}
                        onPointerCancel={resetDialogDrag}
                        className="relative z-10 flex flex-col pb-2 mb-2 border-b border-amber-500/30 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
                      >
                        <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-amber-200/45" />
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="text-xs font-black truncate text-amber-200">
                              ჭკვიანი • Gemini ძიება
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              data-raw-btn="true"
                              onClick={() =>
                                speakKacunaVoice({
                                  preset: kacunaSearchResult ? undefined : 'kacuna-prompt',
                                  text:
                                    buildFullAnalysisSpeechText(kacunaSearchResult) ||
                                    kacunaSearchResult?.answerKa ||
                                    kacunaMessage ||
                                    greetingInfo.spokenTextKa,
                                  force: true,
                                })
                              }
                            title="ხმის მოსმენა"
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border flex items-center gap-1 cursor-pointer shadow-xs shrink-0 ${
                              kacunaSpeaking
                                ? 'bg-emerald-500 border-emerald-600 text-white animate-pulse'
                                : 'bg-[#2B1B11]/85 hover:bg-[#3D2719] border-amber-500/40 text-amber-200 shadow-[inset_0_1px_2px_rgba(255,255,255,0.25)]'
                            }`}
                          >
                            <Volume2 className="w-3 h-3 text-amber-400 shrink-0" />
                            <span className="hidden xs:inline">{kacunaSpeaking ? 'საუბრობს' : 'ხმა'}</span>
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            onClick={handleTriggerSymmetricGlobeRing}
                            title="ბურთულების სიმეტრიული წყობა / ორბიტა"
                            className="px-2 py-0.5 rounded-full text-[10px] font-black border border-amber-500/40 bg-[#2B1B11]/85 hover:bg-[#3D2719] text-amber-200 flex items-center gap-1 cursor-pointer shadow-xs shrink-0"
                          >
                            <Compass className="w-3 h-3 text-amber-400 shrink-0" />
                            <span className="hidden sm:inline">{isSymmetricRingMode ? 'ორბიტა' : 'დალაგება'}</span>
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            onClick={() => setIsOrbsModalOpen(true)}
                            title="ბურთულების დამატება / გამოკლება"
                            className="px-2 py-0.5 rounded-full text-[10px] font-black border border-[#D4A44A]/45 bg-[#1C1E25]/88 hover:bg-[#2A2D36] text-[#F6DC8C] flex items-center gap-0.5 cursor-pointer shadow-xs shrink-0"
                          >
                            <Plus className="w-3 h-3 text-[#E5B84B] shrink-0" />
                            <span className="hidden sm:inline">სფეროები</span>
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-kacuna-mute="true"
                            onClick={handleStopKacuna}
                            title="გაჩერება"
                            className="p-1 rounded-full border border-amber-500/40 bg-[#2B1B11]/85 hover:bg-[#3D2719] text-rose-300 cursor-pointer shrink-0"
                          >
                            <VolumeX className="w-3 h-3 shrink-0" />
                          </button>
                          <button
                            type="button"
                            data-raw-btn="true"
                            onClick={() => setKacunaExpanded(false)}
                            title="დაკეცვა"
                            className="p-1 rounded-full border border-amber-500/40 bg-[#2B1B11]/85 hover:bg-[#3D2719] text-amber-200 cursor-pointer shrink-0"
                          >
                            <X className="w-3 h-3 shrink-0" />
                          </button>
                          </div>
                        </div>
                      </div>

                      <div className="overflow-y-auto flex-1 min-h-0 pr-0.5 space-y-2">
                        <div
                          style={{
                            background: 'rgba(28, 17, 10, 0.78)',
                            boxShadow: 'inset 0 1.5px 3px rgba(0,0,0,0.65)',
                          }}
                          className="relative z-10 rounded-xl border border-amber-500/40 px-3 py-2 shadow-sm"
                        >
                          <p className="text-xs font-bold leading-relaxed text-amber-100">
                            {kacunaMessage}
                          </p>
                        </div>
                        {liveTranscript && (
                          <div className="relative z-10 rounded-xl border border-emerald-400/50 bg-[#10241A]/90 px-3 py-1.5 text-xs font-bold text-emerald-100">
                            {liveTranscript}
                          </div>
                        )}
                        {(micStatusNote || allowAnyBrowserVoiceSession) && (
                          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/35 bg-[#241810]/90 px-3 py-1.5 text-[11px] font-medium text-amber-100">
                            <span>
                              {micStatusNote || 'ჩართულია ბრაუზერის ხმა ამ სესიაში.'}
                            </span>
                            {allowAnyBrowserVoiceSession && (
                              <button
                                type="button"
                                onClick={() => {
                                  allowAnyBrowserVoiceSessionRef.current = false;
                                  setAllowAnyBrowserVoiceSession(false);
                                  setMicStatusNote('');
                                }}
                                className="cursor-pointer text-[11px] font-medium text-amber-300 underline-offset-4 hover:text-amber-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                              >
                                მამაკაცის ხმაზე დაბრუნება
                              </button>
                            )}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleProcessUserAnswer(userCommandInput);
                            setUserCommandInput('');
                          }}
                          className="relative z-10 flex items-end gap-1.5"
                        >
                          <div
                            style={{
                              background: 'rgba(20, 12, 7, 0.9)',
                              boxShadow: 'inset 0 1.5px 3.5px rgba(0,0,0,0.7)',
                            }}
                            className="flex-1 min-w-0 flex items-center border border-amber-500/50 focus-within:border-amber-300 focus-within:ring-1 focus-within:ring-amber-400/40 rounded-xl px-2.5 py-1"
                          >
                            <textarea
                              rows={1}
                              value={userCommandInput}
                              onChange={(e) => {
                                setUserCommandInput(e.target.value);
                                e.target.style.height = 'auto';
                                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleProcessUserAnswer(userCommandInput);
                                  setUserCommandInput('');
                                  if (e.currentTarget) {
                                    e.currentTarget.style.height = 'auto';
                                  }
                                }
                              }}
                              placeholder="დაუსვით კითხვა (Gemini ძიება)..."
                              className="flex-1 min-w-0 bg-transparent text-xs font-bold text-[#FAF5EB] placeholder:text-amber-200/50 outline-none resize-none leading-relaxed overflow-y-auto max-h-[120px] py-1"
                              style={{ minHeight: '28px' }}
                            />
                          </div>
                          <button
                            type="button"
                            data-raw-btn="true"
                            onClick={handleToggleVoiceListening}
                            title="ხმოვანი კითხვა / ბრძანება"
                            className={`h-8 w-8 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all duration-200 active:scale-90 shrink-0 ${
                              isListeningVoice
                                ? 'bg-rose-400/22 border-rose-300/50 text-rose-100 ring-1 ring-rose-300/40 shadow-[0_0_12px_rgba(251,113,133,0.28)]'
                                : 'bg-white/6 border-white/15 text-amber-100/80 hover:bg-white/12 hover:text-white'
                            }`}
                          >
                            {isListeningVoice ? (
                              <MicOff strokeWidth={1.65} className="w-3.5 h-3.5 animate-pulse" />
                            ) : (
                              <Mic strokeWidth={1.65} className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="submit"
                            data-crystal-gold="true"
                            title="Gemini-ში ძიება და პასუხის ჩვენება"
                            className="h-8 px-2.5 rounded-xl text-[#140C03] font-black text-[11px] flex items-center gap-1 justify-center cursor-pointer shadow-xs border border-amber-300 bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 shrink-0"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span>ძიება</span>
                          </button>
                        </form>

                        {/* Quick Suggested Gemini Questions for Kacuna */}
                        <div className="relative z-10 flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                          {KACUNA_QUICK_QUESTIONS.map((item, idx) => (
                            <button
                              key={`globe-kacuna-q-${idx}`}
                              type="button"
                              data-raw-btn="true"
                              onClick={() => void handleAskKacunaGemini(item.query)}
                              className="px-2.5 py-1 rounded-full bg-[#26170E]/85 hover:bg-[#3D2517] border border-amber-500/35 text-[10px] font-bold text-amber-200 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>

                        {/* Organized Gemini Search Results inside Kacuna */}
                        <KacunaGeminiResultPanel
                          loading={kacunaSearchLoading}
                          searchPhase={kacunaSearchPhase}
                          result={kacunaSearchResult}
                          activeModeLabel={activeDialogueModeLabel}
                          canResumeOrRepeat={hasSavedReplay}
                          onClear={() => setKacunaSearchResult(null)}
                          onSpeakText={(txt) => speakKacunaVoice({ text: txt, force: true })}
                          onSelectSource={handleSelectGeminiSource}
                          onExecuteShortcut={handleExecuteShortcut}
                          onPlaybackAction={handlePlaybackAction}
                          onFollowUp={(mode, prompt) =>
                            void handleAskKacunaGemini(prompt, {
                              followUpMode: mode,
                              playInstantAck: true,
                            })
                          }
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-center gap-2.5 w-full">
                  <motion.button
                    type="button"
                    data-globe-sphere="true"
                    data-kacuna-toggle="true"
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      const now = Date.now();
                      if (now - lastOrbsTapAtRef.current < 220) return;
                      lastOrbsTapAtRef.current = now;
                      setKacunaStopped(false);
                      window.dispatchEvent(new CustomEvent('talmud-request-kacuna-genie'));
                    }}
                    title="ჭკვიანი — კრისტალური ბრილიანტის სფერო (დააწკაპუნეთ სასაუბროდ)"
                    className="relative cursor-pointer rounded-full focus:outline-none group shrink-0"
                  >
                    <LifelikeGlassOrbKacunaAvatar
                      speaking={kacunaSpeaking}
                      stopped={kacunaStopped}
                      sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                    />
                  </motion.button>

                  {!kacunaExpanded && (
                    <motion.button
                      type="button"
                      data-raw-btn="true"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        setKacunaStopped(false);
                        setKacunaExpanded(true);
                      }}
                      style={{
                        background:
                          'radial-gradient(circle at 20% 20%, rgba(45,27,17,0.92) 0%, rgba(26,17,11,0.94) 55%, rgba(12,8,5,0.97) 100%)',
                        backdropFilter: 'blur(20px)',
                        WebkitBackdropFilter: 'blur(20px)',
                        boxShadow:
                          '0 12px 35px rgba(0,0,0,0.85), 0 0 20px rgba(245,158,11,0.2), inset 0 1.5px 3px rgba(255,255,255,0.32), inset 0 -1px 2px rgba(0,0,0,0.6)',
                      }}
                      className={`relative px-3.5 py-2.5 rounded-2xl border border-amber-400/60 text-left transition-all cursor-pointer flex-1 min-w-0 max-w-[320px] sm:max-w-sm overflow-hidden group hover:border-amber-300 hover:shadow-[0_14px_40px_rgba(0,0,0,0.9),0_0_24px_rgba(245,158,11,0.35)] ${
                        showTouchScreenReminder
                          ? 'ring-2 ring-amber-400 shadow-[0_6px_22px_rgba(245,158,11,0.4)]'
                          : ''
                      }`}
                    >
                      <span className="pointer-events-none absolute top-1 left-2.5 w-12 h-1 rounded-full bg-white/40 blur-[0.4px] -rotate-2 z-20" />
                      {showTouchScreenReminder ? (
                        <div className="relative z-10 text-xs sm:text-[13px] font-black text-amber-300 leading-snug tracking-tight drop-shadow">
                          👆 დაადე თითი ეკრანს და დალაგდება ბურთულები
                        </div>
                      ) : (
                        <>
                          <div className="relative z-10 text-xs sm:text-[13px] font-black text-amber-300 leading-snug tracking-tight drop-shadow flex items-center gap-1.5">
                            <span>{greetingInfo.greetingKa}</span>
                            <span className="text-amber-500/80">•</span>
                            <span
                              dir="rtl"
                              className="text-amber-200 font-serif font-black"
                            >
                              {greetingInfo.greetingHe}
                            </span>
                          </div>
                          <div className="relative z-10 text-[11px] sm:text-xs font-bold text-stone-200/90 leading-snug mt-0.5 group-hover:text-amber-100 transition-colors">
                            რას ვსწავლობთ ახლა? დააწკაპუნეთ აქ
                          </div>
                        </>
                      )}
                    </motion.button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
      ) : (
        <>
          {/* Soft dismiss backdrop when Kacuna dialog is open on Study Screen */}
          <AnimatePresence>
            {kacunaExpanded && (
              <motion.div
                key="study-kacuna-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => setKacunaExpanded(false)}
                className="fixed inset-0 z-[195] bg-black/15 backdrop-blur-[0.5px] cursor-pointer pointer-events-auto"
              />
            )}
          </AnimatePresence>

          <motion.div
            key="floating-study-kacuna-and-top-btn"
            initial={{ opacity: 0, y: 10 }}
            animate={{
              opacity: isAnyBottomSheetExpanded ? 0 : 1,
              y: isAnyBottomSheetExpanded ? 14 : 0,
            }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            style={{
              pointerEvents: 'none',
            }}
            className={`fixed ${
              activeRealm === 'torah'
                ? 'bottom-[86px] sm:bottom-[92px]'
                : 'bottom-[104px] sm:bottom-[116px]'
            } left-3 right-3 sm:left-5 sm:right-5 z-[295] flex flex-col items-start gap-2 ${
              isAnyBottomSheetExpanded ? 'invisible pointer-events-none' : ''
            }`}
          >
            {/* Expanded Kacuna Study Assistant Card on Study Screens (Anchored on Left above Kacuna) */}
            <AnimatePresence>
              {kacunaExpanded && (
                <motion.div
                  key="study-screen-kacuna-dialog"
                  data-kacuna-dialog="true"
                  initial={{ opacity: 0, y: 14, scale: 0.97 }}
                  animate={{ opacity: 1, y: dialogDragOffset.y, x: dialogDragOffset.x, scale: 1 }}
                  exit={{ opacity: 0, y: 24, scale: 0.96 }}
                  transition={
                    isDialogDragging
                      ? { duration: 0 }
                      : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                  }
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(253,230,138,0.12) 22%, rgba(26,17,28,0.92) 60%, rgba(8,5,15,0.97) 100%)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    willChange: 'transform, opacity',
                    boxShadow:
                      '0 20px 50px rgba(0,0,0,0.72), 0 0 24px rgba(245,158,11,0.22), inset 0 1px 3px rgba(255,255,255,0.65)',
                  }}
                  className="pointer-events-auto w-[calc(100vw-24px)] max-w-md rounded-2xl p-3.5 sm:p-4 border-2 border-amber-300/75 text-[#FAF5EB] overflow-hidden self-start max-h-[75vh] flex flex-col"
                >
                  <span className="pointer-events-none absolute top-1 left-3 right-3 h-2 rounded-full bg-gradient-to-r from-transparent via-white/40 to-transparent z-20" />
                  <div
                    onPointerDown={handleDialogDragStart}
                    onPointerMove={handleDialogDragMove}
                    onPointerUp={handleDialogDragEnd}
                    onPointerCancel={resetDialogDrag}
                    className="flex flex-col pb-2 mb-2 border-b border-amber-500/30 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
                  >
                    <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-amber-200/45" />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs sm:text-sm font-black truncate text-amber-200">
                          ჭკვიანი • חכם
                        </span>
                      </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onOpenGlobe && (
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setKacunaExpanded(false);
                            onOpenGlobe();
                          }}
                          className="px-2 py-1 rounded-lg border border-amber-500/40 bg-[#3A2416]/90 hover:bg-[#4E311F] text-amber-300 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer shrink-0 shadow-xs"
                          title="3D ბურთულების ეკრანზე გადასვლა"
                        >
                          <Globe className="w-3 h-3 shrink-0" />
                          <span className="hidden sm:inline">3D სფეროები</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => {
                          if (kacunaSpeaking) {
                            handleStopKacuna();
                          } else {
                            setKacunaStopped(false);
                            speakKacunaVoice({
                              text:
                                buildFullAnalysisSpeechText(kacunaSearchResult) ||
                                kacunaSearchResult?.answerKa ||
                                greetingInfo.spokenTextKa,
                              force: true,
                            });
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-[#2B1B11]/85 hover:bg-[#3D2719] border border-amber-500/40 text-[10.5px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer shadow-xs"
                        title={kacunaSpeaking ? 'ხმის გაჩერება' : 'ხმოვანი წაკითხვა'}
                      >
                        {kacunaSpeaking ? (
                          <VolumeX className="w-3 h-3 text-rose-400" />
                        ) : (
                          <Volume2 className="w-3 h-3 text-amber-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => setKacunaExpanded(false)}
                        className="p-1 rounded-lg bg-[#2B1B11]/85 hover:bg-[#3D2719] border border-amber-500/40 text-amber-200 cursor-pointer shadow-xs"
                        title="დახურვა"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-y-auto flex-1 min-h-0 pr-0.5 space-y-2">
                    <div
                      style={{
                        background: 'rgba(28, 17, 10, 0.78)',
                        boxShadow: 'inset 0 1.5px 3px rgba(0,0,0,0.65)',
                      }}
                      className="relative z-10 rounded-xl border border-amber-500/40 px-3 py-2 shadow-sm"
                    >
                      <p className="text-xs sm:text-sm font-semibold leading-relaxed text-amber-100">
                        {kacunaMessage || 'რას ვსწავლობთ ახლა? დამისვით შეკითხვა ან მოძებნეთ წყარო.'}
                      </p>
                    </div>
                    {((activeDafContext && kacunaSearchResult?.activeDafAttached) ||
                      historyCount > 0) && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-[#24160E]/85 px-2.5 py-1 text-[10.5px] font-bold text-amber-200">
                        <span className="truncate">
                          {activeDafContext && kacunaSearchResult?.activeDafAttached
                            ? `მიმდინარე დაფი: ${activeDafContext.tractateKa} ${activeDafContext.dafId}`
                            : 'საუბარი აქტიურია'}
                        </span>
                        {historyCount > 0 && (
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={handleResetConversationHistory}
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                            title="საუბრის ისტორიის გასუფთავება"
                          >
                            ახალი ({historyCount})
                          </button>
                        )}
                      </div>
                    )}
                    {liveTranscript && (
                      <div className="rounded-xl border border-emerald-400/50 bg-[#10241A]/90 px-3 py-1.5 text-xs font-bold text-emerald-100">
                        {liveTranscript}
                      </div>
                    )}
                    {(micStatusNote || allowAnyBrowserVoiceSession) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/35 bg-[#241810]/90 px-3 py-1.5 text-[11px] font-medium text-amber-100">
                        <span>{micStatusNote || 'ჩართულია ბრაუზერის ხმა ამ სესიაში.'}</span>
                        {allowAnyBrowserVoiceSession && (
                          <button
                            type="button"
                            onClick={() => {
                              allowAnyBrowserVoiceSessionRef.current = false;
                              setAllowAnyBrowserVoiceSession(false);
                              setMicStatusNote('');
                            }}
                            className="cursor-pointer text-[11px] font-medium text-amber-300 underline-offset-4 hover:text-amber-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                          >
                            მამაკაცის ხმაზე დაბრუნება
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5">
                      {KACUNA_QUICK_QUESTIONS.map((qq, idx) => (
                        <button
                          key={`study-qq-${idx}`}
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setUserCommandInput(qq.query);
                            void handleAskKacunaGemini(qq.query);
                          }}
                          className="px-2.5 py-1 rounded-full bg-[#26170E]/85 hover:bg-[#3D2517] border border-amber-500/35 text-amber-200 text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors shrink-0"
                        >
                          {qq.label}
                        </button>
                      ))}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleProcessUserAnswer(userCommandInput);
                      }}
                      className="flex items-end gap-1.5"
                    >
                      <div
                        style={{
                          background: 'rgba(20, 12, 7, 0.9)',
                          boxShadow: 'inset 0 1.5px 3.5px rgba(0,0,0,0.7)',
                        }}
                        className="relative flex-1 min-w-0 flex items-center border border-amber-500/50 focus-within:border-amber-300 focus-within:ring-1 focus-within:ring-amber-400/40 rounded-xl px-2.5 py-1"
                      >
                        <textarea
                          rows={1}
                          value={userCommandInput}
                          onChange={(e) => {
                            setUserCommandInput(e.target.value);
                            e.target.style.height = 'auto';
                            e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleProcessUserAnswer(userCommandInput);
                              if (e.currentTarget) {
                                e.currentTarget.style.height = 'auto';
                              }
                            }
                          }}
                          placeholder="ჰკითხეთ ჭკვიანს ან მოძებნეთ წყარო..."
                          className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-[#FAF5EB] placeholder:text-amber-200/50 focus:outline-none resize-none leading-relaxed overflow-y-auto max-h-[120px] py-1 pr-1"
                          style={{ minHeight: '28px' }}
                        />
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={handleToggleVoiceListening}
                          className={`w-7 h-7 rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all duration-200 active:scale-90 shrink-0 ${
                            isListeningVoice
                              ? 'bg-rose-400/22 border-rose-300/50 text-rose-100 ring-1 ring-rose-300/40 shadow-[0_0_10px_rgba(251,113,133,0.28)]'
                              : 'bg-white/6 border-white/15 text-amber-100/80 hover:bg-white/12 hover:text-white'
                          }`}
                          title="ხმოვანი ჩაწერა"
                        >
                          {isListeningVoice ? (
                            <MicOff strokeWidth={1.65} className="w-3.5 h-3.5 animate-pulse" />
                          ) : (
                            <Mic strokeWidth={1.65} className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="submit"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        disabled={kacunaSearchLoading}
                        className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 border border-amber-300 text-[#140C03] text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60 h-8 shadow-xs"
                      >
                        {kacunaSearchLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </form>

                    <KacunaGeminiResultPanel
                      loading={kacunaSearchLoading}
                      searchPhase={kacunaSearchPhase}
                      result={kacunaSearchResult}
                      activeModeLabel={activeDialogueModeLabel}
                      canResumeOrRepeat={hasSavedReplay}
                      onClear={() => setKacunaSearchResult(null)}
                      onSpeakText={(txt) => speakKacunaVoice({ text: txt, force: true })}
                      onSelectSource={handleSelectGeminiSource}
                      onExecuteShortcut={handleExecuteShortcut}
                      onPlaybackAction={handlePlaybackAction}
                      onFollowUp={(mode, prompt) =>
                        void handleAskKacunaGemini(prompt, {
                          followUpMode: mode,
                          playInstantAck: true,
                        })
                      }
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Kacuna & Return-to-Top spheres live exclusively on the unified bottom dock panel */}
          </motion.div>
        </>
      )}
    </AnimatePresence>
    <GalacticMainMenuModal
      isOpen={isMainMenuOpen}
      onClose={() => setIsMainMenuOpen(false)}
      activeRealm={activeRealm}
      onSelectRealm={(realmId) => {
        onSelectRealm(realmId);
        onCloseGlobe();
      }}
      onOpenSettings={onOpenSettings}
      onOpenOfflineLibrary={onOpenOfflineLibrary}
      onOpenCascadingSelector={onOpenCascadingSelector}
      onOpenSearchSheet={onOpenSearchSheet}
      onOpenVoiceAi={onOpenVoiceAi}
      onOpenExportModal={onOpenExportModal}
      onOpenAuthModal={onOpenAuthModal}
      onOpenDedicationModal={onOpenDedicationModal}
      theme={theme}
      onToggleTheme={onToggleTheme}
      uiLang={uiLang}
      onChangeUiLang={onChangeUiLang}
      onlineCount={onlineCount}
      isDark={isDark}
      kacunaAutoSpeak={enableAutoSpeak}
      onToggleKacunaAutoSpeak={onToggleAutoSpeak}
    />
    <KacunaVoiceRecoverySheet
      state={voiceRecoveryState}
      onDismiss={() => setVoiceRecoveryState(null)}
      onRetryNow={(recovery) => {
        setVoiceRecoveryState(null);
        setMicStatusNote('');
        speakKacunaVoice({
          text: recovery.text,
          lang: recovery.lang,
          force: true,
          startChunkIndex: recovery.startChunkIndex,
          isAck: recovery.isAck,
          isGreeting: recovery.isGreeting,
          compactOnSpeak: recovery.compactOnSpeak,
        });
      }}
      onPlayLocalClip={(recovery) => {
        setVoiceRecoveryState(null);
        setMicStatusNote('');
        browserSpeechCancelRef.current?.();
        browserSpeechCancelRef.current = null;
        const clipName = recovery.isGreeting ? greetingInfo.presetAudio : 'kacuna-prompt';
        const sessionId = speechSessionIdRef.current + 1;
        speechSessionIdRef.current = sessionId;
        try {
          if (kacunaAudioRef.current) {
            kacunaAudioRef.current.pause();
            kacunaAudioRef.current = null;
          }
          const clip = new Audio(`/tts-cache/${clipName}.wav`);
          kacunaAudioRef.current = clip;
          clip.onplay = () => {
            if (speechSessionIdRef.current !== sessionId) return;
            setKacunaStopped(false);
            setKacunaSpeaking(true);
          };
          clip.onended = () => {
            if (speechSessionIdRef.current !== sessionId) return;
            setKacunaSpeaking(false);
          };
          clip.onerror = () => {
            if (speechSessionIdRef.current !== sessionId) return;
            setKacunaSpeaking(false);
          };
          void clip.play().catch(() => {
            if (speechSessionIdRef.current !== sessionId) return;
            setKacunaSpeaking(false);
          });
        } catch {
          setKacunaSpeaking(false);
        }
      }}
      onOpenSettings={onOpenSettings}
      onUseAnyBrowserVoice={(recovery, rememberForSession) => {
        setVoiceRecoveryState(null);
        browserSpeechCancelRef.current?.();
        browserSpeechCancelRef.current = null;
        if (rememberForSession) {
          allowAnyBrowserVoiceSessionRef.current = true;
          setAllowAnyBrowserVoiceSession(true);
        }
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setKacunaSpeaking(false);
          setMicStatusNote(
            'ბრაუზერის ხმა ამ ფანჯარაში დაბლოკილია ან ქართული ხმა არ მოიძებნა — სცადეთ ცალკე ჩანართში გახსნა ან ჩაწერილი მოკლე აუდიო.'
          );
          return;
        }
        try {
          if (kacunaAudioRef.current) {
            kacunaAudioRef.current.pause();
            kacunaAudioRef.current = null;
          }
        } catch {
          // ignore
        }
        const sessionId = speechSessionIdRef.current + 1;
        speechSessionIdRef.current = sessionId;
        setMicStatusNote('ხმა ირთვება…');
        browserSpeechCancelRef.current = speakWithBrowserFallbackChain({
          text: recovery.text,
          lang: recovery.lang,
          synth: window.speechSynthesis,
          isActive: () => speechSessionIdRef.current === sessionId,
          onUtteranceChange: (u) => {
            activeBrowserUtteranceRef.current = u;
          },
          onStart: () => {
            setMicStatusNote(
              rememberForSession ? 'ჩართულია ბრაუზერის ხმა ამ სესიაში.' : ''
            );
            setKacunaStopped(false);
            setKacunaSpeaking(true);
          },
          onComplete: () => {
            browserSpeechCancelRef.current = null;
            setKacunaSpeaking(false);
          },
          onAllFailed: () => {
            browserSpeechCancelRef.current = null;
            setKacunaSpeaking(false);
            setMicStatusNote(
              'ბრაუზერის ხმა ამ ფანჯარაში დაბლოკილია ან ქართული ხმა არ მოიძებნა — სცადეთ ცალკე ჩანართში გახსნა ან ჩაწერილი მოკლე აუდიო.'
            );
          },
        });
      }}
    />
  </>
  );
};
