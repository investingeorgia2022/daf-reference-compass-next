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
  translateWithTorahTalmudSpecWithMeta,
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
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

interface InPlaceCommentaryPopoverProps {
  data: InPlaceCommentaryPopupData | null;
  isDark: boolean;
  tractate?: string;
  daf?: string;
  baseCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  pdfPageRef?: React.RefObject<any>;
  onClose: () => void;
}

const MAX_POPUP_WIDTH_MOBILE = 338;
const MAX_POPUP_WIDTH_DESKTOP = 390;

export const InPlaceCommentaryPopover: React.FC<InPlaceCommentaryPopoverProps> = ({
  data,
  isDark,
  tractate,
  daf,
  baseCanvasRef,
  pdfPageRef,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<'text' | 'scan'>('text');
  const [translationKa, setTranslationKa] = useState<string>('');
  const [isMachineFallback, setIsMachineFallback] = useState<boolean>(false);
  const [loadingTrans, setLoadingTrans] = useState<boolean>(false);
  const [transError, setTransError] = useState<boolean>(false);
  const [transRetry, setTransRetry] = useState<number>(0);
  const forceRefreshNextRef = useRef<boolean>(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [lockedPos, setLockedPos] = useState<{ left: number; top: number } | null>(null);
  const [customSize, setCustomSize] = useState<{ width: number; height: number } | null>(null);
  const [textZoom, setTextZoom] = useState<number>(1);
  const [scanZoom, setScanZoom] = useState<number>(1);
  const [viewport, setViewport] = useState<{ vw: number; vh: number }>(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
    vh: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const cardRef = useRef<HTMLDivElement | null>(null);
  const contentBodyRef = useRef<HTMLDivElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; initLeft: number; initTop: number } | null>(
    null
  );
  const resizeRef = useRef<{
    edge: 'se' | 'e' | 's' | 'w';
    startX: number;
    startY: number;
    initW: number;
    initH: number;
    initLeft: number;
    initTop: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    tab: 'text' | 'scan';
  } | null>(null);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const textZoomRef = useRef(textZoom);
  textZoomRef.current = textZoom;
  const scanZoomRef = useRef(scanZoom);
  scanZoomRef.current = scanZoom;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Reset position and translation error state when opening a new commentary item
  const dataId = data?.id;
  useEffect(() => {
    if (!dataId) return;
    setDragOffset({ x: 0, y: 0 });
    setLockedPos(null);
    setTransError(false);
  }, [dataId]);

  // Load or fetch Georgian translation directly from the displayed Hebrew text
  const dataHe = data?.hebrewText;
  const dataPreKa = data?.initialTranslationKa;
  const dataHeadingHe = data?.headingHe;
  const dataSecType = data?.sectionType;
  const dataKind = data?.kind;
  useEffect(() => {
    if (!dataId) return;
    const he = (dataHe || '').trim();
    const pre = (dataPreKa || '').trim();
    const forceRefresh = forceRefreshNextRef.current;
    forceRefreshNextRef.current = false;
    const isBoilerplatePre =
      !pre ||
      /კომენტარი იხილეთ|ვინც კითხულობს შემას სარეცელზე|რაშის კლასიკური განმარტება|თოსაფოთის შედარებითი ანალიზი|სამი გუშაგობაა ღამე|ლოცვები მამამთავრებმა|ვინც სწავლობს თორას ლიშმა|თორისმიერი ეჭვი მკაცრად წყდება/.test(
        pre
      );

    // For commentary popups (Rashi / Tosafot / Gemara), always translate the exact displayed
    // Hebrew text so cached/synthetic folio placeholders can never mismatch the scan text.
    if (!forceRefresh && dataKind === 'margin' && !isBoilerplatePre && /[\u10A0-\u10FF]/.test(pre)) {
      setTranslationKa(sanitizeGeorgianText(pre));
      setIsMachineFallback(false);
      setLoadingTrans(false);
      setTransError(false);
      return;
    }

    if (!he) {
      if (!isBoilerplatePre && /[\u10A0-\u10FF]/.test(pre)) {
        setTranslationKa(sanitizeGeorgianText(pre));
      } else {
        setTranslationKa('');
      }
      setIsMachineFallback(false);
      setLoadingTrans(false);
      return;
    }

    let cancelled = false;
    setTranslationKa('');
    setIsMachineFallback(false);
    setLoadingTrans(true);
    setTransError(false);

    (async () => {
      try {
        const res = await translateWithTorahTalmudSpecWithMeta(he, {
          hebrewOriginal: he,
          headingHe: dataHeadingHe || '',
          tractate: tractate || '',
          daf: daf || '',
          sectionType:
            dataSecType ||
            (dataKind === 'rashi' ? 'rashi' : dataKind === 'tosafot' ? 'tosafot' : 'meforshim'),
          targetLang: 'ka',
          ...(forceRefresh ? { forceRefresh: true } : {}),
        });
        const clean = sanitizeGeorgianText(res?.text || '');
        if (!cancelled && /[\u10A0-\u10FF]/.test(clean)) {
          setTranslationKa(clean);
          setIsMachineFallback(Boolean(res.isMachineFallback));
          setLoadingTrans(false);
          return;
        }
      } catch {
        // Error state below
      }
      if (!cancelled) {
        setLoadingTrans(false);
        setTransError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [dataId, dataHe, dataPreKa, dataHeadingHe, dataSecType, dataKind, tractate, daf, transRetry]);

  // Escape key closes popup
  useEffect(() => {
    if (!data || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  // Header drag handlers (locks explicit screen left/top once moved)
  useEffect(() => {
    const onMove = (cx: number, cy: number) => {
      if (!dragRef.current) return;
      const r = cardRef.current?.getBoundingClientRect();
      const curW = r?.width || 300;
      const curH = r?.height || 240;
      const maxL = Math.max(8, window.innerWidth - curW - 8);
      const maxT = Math.max(46, window.innerHeight - Math.min(curH, 160) - 12);
      setLockedPos({
        left: Math.max(8, Math.min(maxL, Math.round(dragRef.current.initLeft + (cx - dragRef.current.startX)))),
        top: Math.max(46, Math.min(maxT, Math.round(dragRef.current.initTop + (cy - dragRef.current.startY)))),
      });
    };
    const onMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && dragRef.current) {
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onUp);
    };
  }, []);

  // Two-finger pinch-to-zoom (and Ctrl+wheel) for inner commentary text & Vilna scan
  useEffect(() => {
    const el = contentBodyRef.current;
    if (!el || !dataId) return;

    const getTouchDist = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        e.stopPropagation();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const tab = activeTabRef.current;
        pinchRef.current = {
          startDist: Math.max(12, dist),
          startZoom: tab === 'text' ? textZoomRef.current : scanZoomRef.current,
          tab,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchRef.current) {
        e.preventDefault();
        e.stopPropagation();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const ratio = dist / pinchRef.current.startDist;
        if (pinchRef.current.tab === 'text') {
          const next = Math.max(0.75, Math.min(2.4, +(pinchRef.current.startZoom * ratio).toFixed(3)));
          setTextZoom(next);
        } else {
          const next = Math.max(1, Math.min(3.0, +(pinchRef.current.startZoom * ratio).toFixed(3)));
          setScanZoom(next);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchRef.current = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      if (activeTabRef.current === 'text') {
        setTextZoom((z) => Math.max(0.75, Math.min(2.4, +(z * factor).toFixed(3))));
      } else {
        setScanZoom((z) => Math.max(1, Math.min(3.0, +(z * factor).toFixed(3))));
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [dataId]);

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

      const displayW = Math.max(320, Math.min(720, outCanvas.parentElement?.clientWidth || 360));
      const aspect = sh / sw;
      const displayH = Math.max(88, Math.round(displayW * aspect));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      outCanvas.width = Math.round(displayW * dpr);
      outCanvas.height = Math.round(displayH * dpr);
      outCanvas.style.width = '100%';
      outCanvas.style.height = 'auto';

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
        const desiredPixelW = 1200;
        const cropScale = Math.max(2.2, Math.min(4.5, desiredPixelW / Math.max(40, vp1.width * fw)));
        const vp = page.getViewport({ scale: cropScale });
        const offsetX = Math.floor(fx * vp.width);
        const offsetY = Math.floor(fy * vp.height);
        const tileW = Math.max(32, Math.min(1600, Math.ceil(fw * vp.width)));
        const tileH = Math.max(32, Math.min(1400, Math.ceil(fh * vp.height)));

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
        const displayW = Math.max(320, Math.min(720, outCanvas.parentElement?.clientWidth || 360));
        const displayH = Math.max(88, Math.round(displayW * (tileH / tileW)));
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        outCanvas.width = Math.round(displayW * dpr);
        outCanvas.height = Math.round(displayH * dpr);
        outCanvas.style.width = '100%';
        outCanvas.style.height = 'auto';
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
  const defaultCardWidth = Math.min(vw - 20, isMobile ? MAX_POPUP_WIDTH_MOBILE : MAX_POPUP_WIDTH_DESKTOP);
  const cardWidth = customSize
    ? Math.max(240, Math.min(vw - 16, customSize.width))
    : defaultCardWidth;
  const customHeight = customSize
    ? Math.max(190, Math.min(vh - 68, customSize.height))
    : null;
  const estHeight = customHeight ?? 290;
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

  const rawLeft = lockedPos ? lockedPos.left : baseLeft + dragOffset.x;
  const rawTop = lockedPos ? lockedPos.top : baseTop + dragOffset.y;
  const finalLeft = Math.max(6, Math.min(vw - cardWidth - 6, rawLeft));
  const maxTop = customHeight ? Math.max(46, vh - customHeight - 12) : Math.max(46, vh - 180);
  const finalTop = Math.max(46, Math.min(maxTop, rawTop));

  const startResizePointer = (
    edge: 'se' | 'e' | 's' | 'w',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture is unavailable
    }
    const r = cardRef.current?.getBoundingClientRect();
    const curLeft = r ? Math.round(r.left) : finalLeft;
    const curTop = r ? Math.round(r.top) : finalTop;
    const curW = r ? Math.round(r.width) : cardWidth;
    const curH = r ? Math.round(r.height) : estHeight;
    setLockedPos({ left: curLeft, top: curTop });
    resizeRef.current = {
      edge,
      startX: e.clientX,
      startY: e.clientY,
      initW: curW,
      initH: curH,
      initLeft: curLeft,
      initTop: curTop,
    };
  };

  const moveResizePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeRef.current;
    if (!st) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const maxW = Math.max(260, vw - 12);
    const maxH = Math.max(220, vh - 60);

    let nextW = st.initW;
    let nextH = st.initH;
    let nextLeft = st.initLeft;
    let nextTop = st.initTop;

    if (st.edge === 'w') {
      const targetW = Math.max(240, Math.min(maxW, Math.round(st.initW - dx)));
      const appliedDx = st.initW - targetW;
      nextW = targetW;
      nextLeft = Math.max(6, Math.min(vw - nextW - 6, st.initLeft + appliedDx));
    } else if (st.edge === 'e' || st.edge === 'se') {
      nextW = Math.max(240, Math.min(maxW, Math.round(st.initW + dx)));
      if (nextLeft + nextW > vw - 6) {
        nextLeft = Math.max(6, vw - nextW - 6);
      }
    }

    if (st.edge === 's' || st.edge === 'se') {
      nextH = Math.max(190, Math.min(maxH, Math.round(st.initH + dy)));
      if (nextTop + nextH > vh - 12) {
        nextTop = Math.max(46, vh - nextH - 12);
      }
    }

    setLockedPos({ left: nextLeft, top: nextTop });
    setCustomSize({ width: nextW, height: nextH });
  };

  const endResizePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    resizeRef.current = null;
  };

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
          ...(customHeight
            ? {
                height: `${customHeight}px`,
                maxHeight: `${Math.max(220, vh - 68)}px`,
              }
            : {
                maxHeight: `min(360px, ${Math.max(220, vh - 120)}px)`,
              }),
          zIndex: 290,
        }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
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
            const r = cardRef.current?.getBoundingClientRect();
            const initLeft = r ? Math.round(r.left) : finalLeft;
            const initTop = r ? Math.round(r.top) : finalTop;
            dragRef.current = { startX: e.clientX, startY: e.clientY, initLeft, initTop };
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1 || (e.target as HTMLElement).closest('button')) return;
            const r = cardRef.current?.getBoundingClientRect();
            const initLeft = r ? Math.round(r.left) : finalLeft;
            const initTop = r ? Math.round(r.top) : finalTop;
            dragRef.current = {
              startX: e.touches[0].clientX,
              startY: e.touches[0].clientY,
              initLeft,
              initTop,
            };
          }}
          style={{ touchAction: 'none' }}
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
            {data.secondaryAction && (
              <button
                type="button"
                data-raw-btn="true"
                data-tone="emerald"
                data-popover-musaf-rashi="true"
                onClick={() => {
                  onClose();
                  data.secondaryAction?.onClick();
                }}
                title="მუსაფ რაშიზე გადასვლა"
                className="crystal-action-orb h-7 px-2 rounded-full! text-[10.5px] font-extrabold cursor-pointer flex items-center gap-1"
              >
                <span>{data.secondaryAction.label}</span>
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
          {((activeTab === 'text' && Math.abs(textZoom - 1) > 0.03) ||
            (activeTab === 'scan' && Math.abs(scanZoom - 1) > 0.03)) && (
            <button
              type="button"
              data-raw-btn="true"
              onClick={() => (activeTab === 'text' ? setTextZoom(1) : setScanZoom(1))}
              title="ზუმის განულება (100%)"
              className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
            >
              {Math.round((activeTab === 'text' ? textZoom : scanZoom) * 100)}%
            </button>
          )}
        </div>

        {/* Scrollable Delicate Content Body (two-finger pinch-to-zoom enabled) */}
        <div
          ref={contentBodyRef}
          style={{
            touchAction: activeTab === 'scan' && scanZoom > 1.02 ? 'pan-x pan-y' : 'pan-y',
          }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-4 space-y-2.5"
        >
          {activeTab === 'text' ? (
            <>
              {data.headingHe && (
                <div
                  dir="rtl"
                  style={{ fontSize: `${+(13.5 * textZoom).toFixed(2)}px` }}
                  className="font-serif font-black text-amber-800 dark:text-amber-200 border-b border-amber-500/15 pb-1"
                >
                  {data.headingHe}
                </div>
              )}
              <div
                dir="rtl"
                lang="he"
                style={{ fontSize: `${+(14.5 * textZoom).toFixed(2)}px` }}
                className="font-serif leading-relaxed font-medium text-right"
              >
                {data.hebrewText}
              </div>

              <div className="pt-2 border-t border-amber-500/20">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div
                      style={{ fontSize: `${+(10.5 * textZoom).toFixed(2)}px` }}
                      className="font-extrabold uppercase tracking-wide opacity-70"
                    >
                      ქართული განმარტება / თარგმანი
                    </div>
                    {isMachineFallback && !loadingTrans && (
                      <span
                        data-machine-translation-badge="true"
                        className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-500/18 text-amber-800 dark:text-amber-200 border border-amber-500/35"
                      >
                        მანქანური თარგმანი
                      </span>
                    )}
                  </div>
                  {data.hebrewText && !loadingTrans && (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-retranslate-btn="true"
                      onClick={() => {
                        forceRefreshNextRef.current = true;
                        setTransRetry((n) => n + 1);
                      }}
                      title="ხელახლა თარგმნა AI-თი"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isMachineFallback ? 'ხელახლა AI-თი' : 'ხელახლა'}</span>
                    </button>
                  )}
                </div>
                {loadingTrans ? (
                  <div className="flex items-center gap-1.5 text-xs opacity-75 py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                    <span>ითარგმნება...</span>
                  </div>
                ) : translationKa ? (
                  <p
                    style={{ fontSize: `${+(12.5 * textZoom).toFixed(2)}px` }}
                    className="leading-relaxed font-medium"
                  >
                    {translationKa}
                  </p>
                ) : transError ? (
                  <button
                    type="button"
                    data-raw-btn="true"
                    onClick={() => {
                      forceRefreshNextRef.current = true;
                      setTransRetry((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>თარგმანის თავიდან ცდა</span>
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="rounded-xl overflow-auto border border-amber-700/25 shadow-inner bg-[#FBF6EA] dark:bg-[#F4EAD5]">
              <div style={{ width: `${Math.round(scanZoom * 100)}%`, minWidth: '100%' }}>
                <canvas ref={scanCanvasRef} className="block w-full" />
              </div>
            </div>
          )}
        </div>

        {/* Pointer-Capture Edge & Bottom-Right Resize Handles (smooth touch + mouse) */}
        <div
          aria-hidden="true"
          onPointerDown={(e) => startResizePointer('w', e)}
          onPointerMove={moveResizePointer}
          onPointerUp={endResizePointer}
          onPointerCancel={endResizePointer}
          style={{ touchAction: 'none' }}
          className="absolute top-12 bottom-10 left-0 w-3 cursor-ew-resize z-20"
        />
        <div
          aria-hidden="true"
          onPointerDown={(e) => startResizePointer('e', e)}
          onPointerMove={moveResizePointer}
          onPointerUp={endResizePointer}
          onPointerCancel={endResizePointer}
          style={{ touchAction: 'none' }}
          className="absolute top-12 bottom-10 right-0 w-3 cursor-ew-resize z-20"
        />
        <div
          aria-hidden="true"
          onPointerDown={(e) => startResizePointer('s', e)}
          onPointerMove={moveResizePointer}
          onPointerUp={endResizePointer}
          onPointerCancel={endResizePointer}
          style={{ touchAction: 'none' }}
          className="absolute left-6 right-10 bottom-0 h-3 cursor-ns-resize z-20"
        />
        <div
          role="separator"
          aria-label="ფანჯრის ზომის შეცვლა"
          title="ფანჯრის ზომის შეცვლა"
          onPointerDown={(e) => startResizePointer('se', e)}
          onPointerMove={moveResizePointer}
          onPointerUp={endResizePointer}
          onPointerCancel={endResizePointer}
          style={{ touchAction: 'none' }}
          className="absolute right-0 bottom-0 w-10 h-10 flex items-end justify-end p-2 cursor-nwse-resize select-none z-30 rounded-br-2xl"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 12 12"
            fill="none"
            className="opacity-75 hover:opacity-100 transition-opacity pointer-events-none"
          >
            <path
              d="M11 2.5L2.5 11M11 6.8L6.8 11"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
