// @ts-nocheck
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  Crosshair,
  Eye,
  GripHorizontal,
  Languages,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  sanitizeGeorgianText,
  translateToGeorgianLive,
  translateWithTorahTalmudSpecServer,
} from '../utils/georgianTranslator';

export interface InPlaceCommentaryHighlightBox {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface InPlaceCommentaryPopupData {
  id: string;
  kind: 'rashi' | 'tosafot' | 'margin';
  sectionType?: 'rashi' | 'tosafot' | 'meforshim' | 'gemara';
  titleHe: string;
  titleKa: string;
  markerBadge?: string;
  headingHe?: string;
  hebrewText: string;
  initialTranslationKa?: string;
  cropBoxPct: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  highlightBoxesPct?: InPlaceCommentaryHighlightBox[];
  anchorRect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  onJumpToLocation: () => void;
  onOpenSefaria?: () => void;
}

interface InPlaceCommentaryPopoverProps {
  data: InPlaceCommentaryPopupData | null;
  isDark: boolean;
  baseCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  pdfPageRef?: React.RefObject<any>;
  onClose: () => void;
}

const MAX_POPUP_WIDTH_MOBILE = 338;
const MAX_POPUP_WIDTH_DESKTOP = 390;

export const InPlaceCommentaryPopover: React.FC<InPlaceCommentaryPopoverProps> = ({
  data,
  isDark,
  baseCanvasRef,
  pdfPageRef,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<'text' | 'scan'>('text');
  const [translationKa, setTranslationKa] = useState<string>('');
  const [loadingTrans, setLoadingTrans] = useState<boolean>(false);
  const [transError, setTransError] = useState<boolean>(false);
  const [transRetry, setTransRetry] = useState<number>(0);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [viewport, setViewport] = useState<{ vw: number; vh: number }>(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
    vh: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const cardRef = useRef<HTMLDivElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(
    null
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Reset drag and active state when opening a new commentary item
  const dataId = data?.id;
  useEffect(() => {
    if (!dataId) return;
    setDragOffset({ x: 0, y: 0 });
    setTransError(false);
  }, [dataId]);

  // Load or fetch Georgian translation for the popup's Hebrew commentary
  const dataHe = data?.hebrewText;
  const dataPreKa = data?.initialTranslationKa;
  const dataSecType = data?.sectionType;
  const dataKind = data?.kind;
  useEffect(() => {
    if (!dataId) return;
    const pre = (dataPreKa || '').trim();
    if (pre && /[\u10A0-\u10FF]/.test(pre) && !/კომენტარი იხილეთ/.test(pre)) {
      setTranslationKa(sanitizeGeorgianText(pre));
      setLoadingTrans(false);
      setTransError(false);
      return;
    }

    const he = (dataHe || '').trim();
    if (!he) {
      setTranslationKa('');
      setLoadingTrans(false);
      return;
    }

    let cancelled = false;
    setTranslationKa('');
    setLoadingTrans(true);
    setTransError(false);

    (async () => {
      try {
        const res = await translateWithTorahTalmudSpecServer(he, {
          hebrewOriginal: he,
          sectionType:
            dataSecType ||
            (dataKind === 'rashi' ? 'rashi' : dataKind === 'tosafot' ? 'tosafot' : 'meforshim'),
          targetLang: 'ka',
        });
        const clean = sanitizeGeorgianText(res || '');
        if (!cancelled && /[\u10A0-\u10FF]/.test(clean)) {
          setTranslationKa(clean);
          setLoadingTrans(false);
          return;
        }
      } catch {
        // Fallback below
      }
      try {
        const fallback = await translateToGeorgianLive(he, 'iw');
        const clean = sanitizeGeorgianText(fallback || '');
        if (!cancelled && /[\u10A0-\u10FF]/.test(clean)) {
          setTranslationKa(clean);
          setLoadingTrans(false);
          return;
        }
      } catch {
        // Error state
      }
      if (!cancelled) {
        setLoadingTrans(false);
        setTransError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [dataId, dataHe, dataPreKa, dataSecType, dataKind, transRetry]);

  // Escape key closes popup
  useEffect(() => {
    if (!data || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  // Header drag handlers
  useEffect(() => {
    const onMove = (cx: number, cy: number) => {
      if (!dragRef.current) return;
      setDragOffset({
        x: dragRef.current.initX + (cx - dragRef.current.startX),
        y: dragRef.current.initY + (cy - dragRef.current.startY),
      });
    };
    const onMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && dragRef.current) {
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
    };
  }, []);

  // Render crisp cropped region from live PDF page or base canvas when Scan tab is active
  useLayoutEffect(() => {
    if (!data || activeTab !== 'scan') return;
    const outCanvas = scanCanvasRef.current;
    const baseCanvas = baseCanvasRef.current;
    if (!outCanvas || !baseCanvas || baseCanvas.width === 0 || baseCanvas.height === 0) return;

    const { left, top, width, height } = data.cropBoxPct;
    const fx = Math.max(0, Math.min(0.95, left / 100));
    const fy = Math.max(0, Math.min(0.95, top / 100));
    const fw = Math.max(0.05, Math.min(1 - fx, width / 100));
    const fh = Math.max(0.04, Math.min(1 - fy, height / 100));

    const drawFromSourceCanvas = (src: HTMLCanvasElement) => {
      const sx = Math.floor(fx * src.width);
      const sy = Math.floor(fy * src.height);
      const sw = Math.max(16, Math.floor(fw * src.width));
      const sh = Math.max(16, Math.floor(fh * src.height));

      const displayW = Math.max(240, Math.min(360, outCanvas.parentElement?.clientWidth || 320));
      const aspect = sh / sw;
      const displayH = Math.max(88, Math.min(240, Math.round(displayW * aspect)));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      outCanvas.width = Math.round(displayW * dpr);
      outCanvas.height = Math.round(displayH * dpr);
      outCanvas.style.width = '100%';
      outCanvas.style.height = `${displayH}px`;

      const ctx = outCanvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.fillStyle = isDark ? '#F4EAD5' : '#FBF6EA';
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

      // Subtle warm highlight over exact entry boxes inside the crop
      if (data.highlightBoxesPct && data.highlightBoxesPct.length > 0) {
        ctx.fillStyle = 'rgba(181,137,50, 0.16)';
        for (const box of data.highlightBoxesPct) {
          const rx = ((box.leftPct / 100 - fx) / fw) * outCanvas.width;
          const ry = ((box.topPct / 100 - fy) / fh) * outCanvas.height;
          const rw = ((box.widthPct / 100) / fw) * outCanvas.width;
          const rh = ((box.heightPct / 100) / fh) * outCanvas.height;
          ctx.fillRect(rx, ry, rw, rh);
        }
      }
      ctx.restore();
    };

    // Draw immediately from base canvas so there is zero flash
    drawFromSourceCanvas(baseCanvas);

    // If pdfPageRef is available, render a razor-sharp cropped tile directly from vector PDF
    const page = pdfPageRef?.current;
    if (!page || typeof page.getViewport !== 'function' || typeof page.render !== 'function') {
      return;
    }

    let cancelled = false;
    let renderTask: any = null;
    (async () => {
      try {
        const vp1 = page.getViewport({ scale: 1 });
        const desiredPixelW = 920;
        const cropScale = Math.max(2.0, Math.min(4.2, desiredPixelW / Math.max(40, vp1.width * fw)));
        const vp = page.getViewport({ scale: cropScale });
        const offsetX = Math.floor(fx * vp.width);
        const offsetY = Math.floor(fy * vp.height);
        const tileW = Math.max(32, Math.min(1400, Math.ceil(fw * vp.width)));
        const tileH = Math.max(32, Math.min(1200, Math.ceil(fh * vp.height)));

        const tile = document.createElement('canvas');
        tile.width = tileW;
        tile.height = tileH;
        const tctx = tile.getContext('2d');
        if (!tctx) return;

        renderTask = page.render({
          canvasContext: tctx,
          viewport: vp,
          transform: [1, 0, 0, 1, -offsetX, -offsetY],
        });
        await renderTask.promise;
        if (cancelled) return;

        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return;
        const displayW = Math.max(240, Math.min(360, outCanvas.parentElement?.clientWidth || 320));
        const displayH = Math.max(88, Math.min(240, Math.round(displayW * (tileH / tileW))));
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        outCanvas.width = Math.round(displayW * dpr);
        outCanvas.height = Math.round(displayH * dpr);
        outCanvas.style.width = '100%';
        outCanvas.style.height = `${displayH}px`;
        outCtx.fillStyle = isDark ? '#F4EAD5' : '#FBF6EA';
        outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
        outCtx.drawImage(tile, 0, 0, tileW, tileH, 0, 0, outCanvas.width, outCanvas.height);

        if (data.highlightBoxesPct && data.highlightBoxesPct.length > 0) {
          outCtx.fillStyle = 'rgba(181,137,50, 0.16)';
          for (const box of data.highlightBoxesPct) {
            const rx = ((box.leftPct / 100 - fx) / fw) * outCanvas.width;
            const ry = ((box.topPct / 100 - fy) / fh) * outCanvas.height;
            const rw = ((box.widthPct / 100) / fw) * outCanvas.width;
            const rh = ((box.heightPct / 100) / fh) * outCanvas.height;
            outCtx.fillRect(rx, ry, rw, rh);
          }
        }
      } catch {
        // Ignore cancelled render tasks
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [data, activeTab, baseCanvasRef, pdfPageRef, isDark]);

  if (!data || typeof document === 'undefined') return null;

  const { vw, vh } = viewport;
  const isMobile = vw < 640;
  const cardWidth = Math.min(vw - 20, isMobile ? MAX_POPUP_WIDTH_MOBILE : MAX_POPUP_WIDTH_DESKTOP);
  const estHeight = 290;
  const gap = 12;

  const ar = data.anchorRect;
  const anchorCenterX = ar.left + ar.width / 2;
  const anchorCenterY = ar.top + ar.height / 2;
  const spaceAbove = ar.top - 52;
  const spaceBelow = vh - ar.bottom - 86;

  type Placement = 'bottom' | 'top' | 'left' | 'right';
  let placement: Placement = 'bottom';
  let baseLeft = Math.max(10, Math.min(vw - cardWidth - 10, Math.round(anchorCenterX - cardWidth / 2)));
  let baseTop = Math.min(vh - estHeight - 76, Math.max(54, Math.round(ar.bottom + gap)));

  if (!isMobile && ar.left >= cardWidth + gap + 14) {
    placement = 'left';
    baseLeft = Math.round(ar.left - cardWidth - gap);
    baseTop = Math.max(54, Math.min(vh - estHeight - 76, Math.round(anchorCenterY - estHeight * 0.4)));
  } else if (!isMobile && vw - ar.right >= cardWidth + gap + 14) {
    placement = 'right';
    baseLeft = Math.round(ar.right + gap);
    baseTop = Math.max(54, Math.min(vh - estHeight - 76, Math.round(anchorCenterY - estHeight * 0.4)));
  } else if (spaceBelow >= 210 || spaceBelow >= spaceAbove) {
    placement = 'bottom';
    baseTop = Math.min(vh - estHeight - 76, Math.max(54, Math.round(ar.bottom + gap)));
  } else {
    placement = 'top';
    baseTop = Math.max(54, Math.round(ar.top - estHeight - gap));
  }

  const finalLeft = Math.max(8, Math.min(vw - cardWidth - 8, baseLeft + dragOffset.x));
  const finalTop = Math.max(50, Math.min(vh - 180, baseTop + dragOffset.y));

  const beakX = Math.max(20, Math.min(cardWidth - 20, Math.round(anchorCenterX - finalLeft)));
  const beakY = Math.max(20, Math.min(200, Math.round(anchorCenterY - finalTop)));

  const accentTone =
    data.kind === 'rashi'
      ? 'emerald'
      : data.kind === 'tosafot'
        ? 'rose'
        : 'sky';

  const borderColorHex = isDark ? 'rgba(198,158,75, 0.45)' : 'rgba(180, 120, 48, 0.52)';
  const bgColorHex = isDark ? 'rgba(17, 34, 60, 0.97)' : 'rgba(255, 252, 245, 0.98)';

  return createPortal(
    <AnimatePresence>
      <motion.div
        ref={cardRef}
        key={data.id}
        data-inplace-commentary-popup="true"
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: placement === 'top' ? 6 : -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: 'fixed',
          left: `${finalLeft}px`,
          top: `${finalTop}px`,
          width: `${cardWidth}px`,
          maxHeight: `min(360px, ${Math.max(220, vh - 120)}px)`,
          zIndex: 290,
        }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="crystal-window-shell pointer-events-auto rounded-2xl flex flex-col shadow-[0_14px_40px_rgba(10,20,38,0.34)]"
      >
        {/* Subtle Directional Pointer Beak */}
        <div
          aria-hidden="true"
          style={
            placement === 'bottom'
              ? {
                  position: 'absolute',
                  top: '-7px',
                  left: `${beakX - 7}px`,
                  width: '13px',
                  height: '13px',
                  backgroundColor: bgColorHex,
                  borderTop: `1px solid ${borderColorHex}`,
                  borderLeft: `1px solid ${borderColorHex}`,
                  transform: 'rotate(45deg)',
                }
              : placement === 'top'
                ? {
                    position: 'absolute',
                    bottom: '-7px',
                    left: `${beakX - 7}px`,
                    width: '13px',
                    height: '13px',
                    backgroundColor: bgColorHex,
                    borderBottom: `1px solid ${borderColorHex}`,
                    borderRight: `1px solid ${borderColorHex}`,
                    transform: 'rotate(45deg)',
                  }
                : placement === 'left'
                  ? {
                      position: 'absolute',
                      right: '-7px',
                      top: `${beakY - 7}px`,
                      width: '13px',
                      height: '13px',
                      backgroundColor: bgColorHex,
                      borderTop: `1px solid ${borderColorHex}`,
                      borderRight: `1px solid ${borderColorHex}`,
                      transform: 'rotate(45deg)',
                    }
                  : {
                      position: 'absolute',
                      left: '-7px',
                      top: `${beakY - 7}px`,
                      width: '13px',
                      height: '13px',
                      backgroundColor: bgColorHex,
                      borderBottom: `1px solid ${borderColorHex}`,
                      borderLeft: `1px solid ${borderColorHex}`,
                      transform: 'rotate(45deg)',
                    }
          }
        />

        {/* Delicate Draggable Header */}
        <div
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            dragRef.current = { startX: e.clientX, startY: e.clientY, initX: dragOffset.x, initY: dragOffset.y };
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1 || (e.target as HTMLElement).closest('button')) return;
            dragRef.current = {
              startX: e.touches[0].clientX,
              startY: e.touches[0].clientY,
              initX: dragOffset.x,
              initY: dragOffset.y,
            };
          }}
          className="crystal-window-header px-2.5 py-2 rounded-t-2xl flex items-center justify-between gap-2 select-none shrink-0 cursor-move"
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <GripHorizontal className="w-3.5 h-3.5 opacity-55 shrink-0" />
            <span className="crystal-corner-orb w-6 h-6 shrink-0" data-tone={accentTone}>
              <BookOpen className="w-3 h-3" />
            </span>
            <div className="min-w-0 flex items-center gap-1.5 truncate">
              <span className="text-[11.5px] font-black truncate">{data.titleKa}</span>
              <span
                dir="rtl"
                className="font-serif text-xs font-black text-amber-700 dark:text-amber-300 shrink-0"
              >
                {data.titleHe}
              </span>
              {data.markerBadge && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/18 border border-amber-500/35 shrink-0">
                  {data.markerBadge}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {data.onOpenSefaria && (
              <button
                type="button"
                data-raw-btn="true"
                data-tone="sky"
                onClick={() => {
                  onClose();
                  data.onOpenSefaria?.();
                }}
                title="გახსნა სეფარიას პანელში"
                className="crystal-action-orb h-7 px-2 rounded-full! text-[10.5px] font-extrabold cursor-pointer flex items-center gap-1"
              >
                <BookOpen className="w-3 h-3" />
                <span>სეფარია</span>
              </button>
            )}
            <button
              type="button"
              data-raw-btn="true"
              data-tone="amber"
              onClick={() => {
                onClose();
                data.onJumpToLocation();
              }}
              title="გვერდზე ადგილზე გადასვლა"
              className="crystal-action-orb h-7 px-2 rounded-full! text-[10.5px] font-extrabold cursor-pointer flex items-center gap-1"
            >
              <Crosshair className="w-3 h-3" />
              <span>გადასვლა</span>
            </button>
            <button
              type="button"
              data-raw-btn="true"
              data-tone="rose"
              aria-label="დახურვა"
              onClick={onClose}
              className="crystal-corner-orb w-7 h-7 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Switchable Tabs Row: Text & Translation vs Vilna Scan */}
        <div className="px-2.5 py-1.5 border-b border-amber-500/15 flex items-center justify-between gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="კომენტარის ჩვენების რეჟიმი"
            className="crystal-selection-trough inline-flex items-center gap-1 p-0.5 rounded-full text-[11px] font-extrabold"
          >
            <button
              type="button"
              role="tab"
              data-raw-btn="true"
              aria-selected={activeTab === 'text'}
              onClick={() => setActiveTab('text')}
              className={`rounded-full px-2.5 py-1 flex items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'text'
                  ? 'crystal-action-orb'
                  : isDark
                    ? 'text-amber-100/75 hover:text-white'
                    : 'text-[#2C1A10]/75 hover:text-[#2C1A10]'
              }`}
            >
              <Languages className="w-3 h-3" />
              <span>ტექსტი და თარგმანი</span>
            </button>
            <button
              type="button"
              role="tab"
              data-raw-btn="true"
              aria-selected={activeTab === 'scan'}
              onClick={() => setActiveTab('scan')}
              className={`rounded-full px-2.5 py-1 flex items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'scan'
                  ? 'crystal-action-orb'
                  : isDark
                    ? 'text-amber-100/75 hover:text-white'
                    : 'text-[#2C1A10]/75 hover:text-[#2C1A10]'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>სკანი (Vilna)</span>
            </button>
          </div>
        </div>

        {/* Scrollable Delicate Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2.5">
          {activeTab === 'text' ? (
            <>
              {data.headingHe && (
                <div
                  dir="rtl"
                  className="font-serif text-[13.5px] font-black text-amber-800 dark:text-amber-200 border-b border-amber-500/15 pb-1"
                >
                  {data.headingHe}
                </div>
              )}
              <div
                dir="rtl"
                lang="he"
                className="font-serif text-[14.5px] leading-relaxed font-medium text-right"
              >
                {data.hebrewText}
              </div>

              <div className="pt-2 border-t border-amber-500/20">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wide opacity-70 mb-1">
                  ქართული განმარტება / თარგმანი
                </div>
                {loadingTrans ? (
                  <div className="flex items-center gap-1.5 text-xs opacity-75 py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                    <span>ითარგმნება...</span>
                  </div>
                ) : translationKa ? (
                  <p className="text-[12.5px] leading-relaxed font-medium">{translationKa}</p>
                ) : transError ? (
                  <button
                    type="button"
                    data-raw-btn="true"
                    onClick={() => setTransRetry((n) => n + 1)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>თარგმანის თავიდან ცდა</span>
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="rounded-xl overflow-hidden border border-amber-700/25 shadow-inner bg-[#FBF6EA] dark:bg-[#F4EAD5]">
              <canvas ref={scanCanvasRef} className="block w-full" />
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
