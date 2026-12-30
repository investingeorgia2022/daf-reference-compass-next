import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startLeft: number;
  startTop: number;
  lastX: number;
  lastY: number;
  lastAt: number;
  velocityX: number;
  velocityY: number;
};

/**
 * Isolated genie prototype. The legacy SmartKacunaAgent is intentionally untouched.
 * Hide gestures: close button, voice command, drag to any screen edge, or a fast flick
 * towards an edge.
 */
export function SmartKacunaGeniePrototype() {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [listening, setListening] = useState(false);
  const [frozenFrame, setFrozenFrame] = useState<string | null>(null);
  const genieGifRef = useRef<HTMLImageElement>(null);
  const freezeTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  // Keep the freeze state in a ref as well: image onLoad fires again when the
  // frozen PNG replaces the GIF, and must never schedule a second capture.
  const frozenFrameRef = useRef<string | null>(null);
  const openRef = useRef(open);
  const dragRef = useRef<DragState | null>(null);
  const recognitionRef = useRef<any>(null);
  openRef.current = open;

  useEffect(() => {
    const handleOpen = () => {
      if (openRef.current) {
        hide();
        return;
      }
      setOpen(true);
      closingRef.current = false;
      setClosing(false);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
      setPosition(null);
      frozenFrameRef.current = null;
      setFrozenFrame(null);
      // The toggle is triggered by a user gesture, so request microphone access immediately.
      startVoiceHide();
    };
    const handleHide = () => hide();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('talmud-toggle-kacuna-genie', handleOpen);
    window.addEventListener('talmud-kacuna-hide', handleHide);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('talmud-toggle-kacuna-genie', handleOpen);
      window.removeEventListener('talmud-kacuna-hide', handleHide);
      window.removeEventListener('keydown', handleKeyDown);
      recognitionRef.current?.abort?.();
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      closingRef.current = false;
      setClosing(false);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (freezeTimerRef.current !== null) {
        window.clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = null;
      }
      return;
    }
    frozenFrameRef.current = null;
    setFrozenFrame(null);
    return () => {
      if (freezeTimerRef.current !== null) {
        window.clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = null;
      }
    };
  }, [open]);

  // Start the freeze countdown only after the original GIF has actually loaded.
  // This avoids the old race where a slow network load consumed the 3.2s window.
  const scheduleGifFreeze = () => {
    if (frozenFrameRef.current || freezeTimerRef.current !== null) return;
    freezeTimerRef.current = window.setTimeout(() => {
      freezeTimerRef.current = null;
      // A close request cancels the opening phase; never capture a frame from
      // the closing animation or overwrite its image with the frozen opener.
      if (!openRef.current || closingRef.current) return;
      const gif = genieGifRef.current;
      if (!gif || !gif.complete || !gif.naturalWidth) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = gif.naturalWidth;
        canvas.height = gif.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(gif, 0, 0);
        const frame = canvas.toDataURL('image/png');
        frozenFrameRef.current = frame;
        setFrozenFrame(frame);
      } catch (error) {
        console.error('Smart Kacuna GIF frame could not be frozen:', error);
      }
    }, 2950);
  };

  // Start the exit countdown only after the closing GIF has loaded, so slow asset
  // delivery never cuts its three-second animation short.
  const scheduleCloseAfterGif = () => {
    if (!closingRef.current || closeTimerRef.current !== null) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closingRef.current = false;
      setOpen(false);
    }, 3100);
  };

  const finishIfClosingGifFails = () => {
    if (!closingRef.current || closeTimerRef.current !== null) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closingRef.current = false;
      setOpen(false);
    }, 400);
  };

  // Phase 2: play the supplied three-second closing GIF before removing the genie.
  // All hide paths (voice, close button, Escape, drag/flick) use this same exit phase.
  const hide = () => {
    if (!openRef.current || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    // Stop the opening timer before mounting the closing GIF.
    if (freezeTimerRef.current !== null) {
      window.clearTimeout(freezeTimerRef.current);
      freezeTimerRef.current = null;
    }
    recognitionRef.current?.abort?.();
    recognitionRef.current = null;
    setListening(false);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  };

  const startVoiceHide = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      window.dispatchEvent(new CustomEvent('talmud-kacuna-voice-unavailable'));
      return;
    }
    recognitionRef.current?.abort?.();
    const recognition = new SpeechRecognition();
    recognition.lang = 'ka-GE';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => {
      setListening(false);
      if (recognitionRef.current === recognition) recognitionRef.current = null;
    };
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event: any) => {
      const spoken = Array.from(event.results || [])
        .flatMap((result: any) => Array.from(result || []))
        .map((alternative: any) => String(alternative.transcript || '').toLocaleLowerCase())
        .join(' ');
      const hideWords = [
        'გაქრი', 'დამალე', 'დაიმალე', 'გაქრეს', 'წადი', 'საკმარისია',
        'hide', 'disappear', 'go away', 'close', 'goodbye',
        'היעלם', 'תיעלם', 'לך',
      ];
      if (hideWords.some((word) => spoken.includes(word))) hide();
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      lastX: event.clientX,
      lastY: event.clientY,
      lastAt: performance.now(),
      velocityX: 0,
      velocityY: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const now = performance.now();
    const elapsed = Math.max(1, now - drag.lastAt);
    drag.velocityX = (event.clientX - drag.lastX) / elapsed;
    drag.velocityY = (event.clientY - drag.lastY) / elapsed;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastAt = now;
    const rect = event.currentTarget.getBoundingClientRect();
    const left = Math.max(0, Math.min(window.innerWidth - rect.width,
      drag.startLeft + event.clientX - drag.startX));
    const top = Math.max(0, Math.min(window.innerHeight - rect.height,
      drag.startTop + event.clientY - drag.startY));
    setPosition({ left, top });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const rect = event.currentTarget.getBoundingClientRect();
    const edgeGap = 34;
    const atEdge =
      rect.left <= edgeGap || rect.top <= edgeGap ||
      rect.right >= window.innerWidth - edgeGap ||
      rect.bottom >= window.innerHeight - edgeGap;
    const projectedX = event.clientX + drag.velocityX * 180;
    const projectedY = event.clientY + drag.velocityY * 180;
    const fastFlickToEdge =
      Math.hypot(drag.velocityX, drag.velocityY) >= 0.85 &&
      (projectedX <= 24 || projectedX >= window.innerWidth - 24 ||
        projectedY <= 24 || projectedY >= window.innerHeight - 24);
    if (atEdge || fastFlickToEdge) hide();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div data-smart-kacuna-genie-prototype className="pointer-events-none fixed inset-0 z-[160]">
      {open ? (
        <section
          role="dialog"
          aria-label="Smart Kacuna genie"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => { dragRef.current = null; }}
          className="pointer-events-auto fixed h-[280px] w-[240px] touch-none select-none overflow-visible bg-transparent"
          style={{
            ...(position
              ? { left: `${position.left}px`, top: `${position.top}px`, right: 'auto', bottom: 'auto', margin: 0, transform: 'none' }
              : { left: '50vw', top: '50vh', right: 'auto', bottom: 'auto', margin: 0, transform: 'translate(-50%, -50%)' }),
            animation: 'kacuna-pop-in 360ms cubic-bezier(.16,1,.3,1) both',
            cursor: 'grab',
          }}
        >
          <style>{`
            @keyframes kacuna-genie-emerge {
              0% { opacity: 0; transform: translateY(72px) scale(.68); filter: blur(3px); }
              22% { opacity: 1; }
              68% { transform: translateY(-10px) scale(1.04); filter: blur(0); }
              84% { transform: translateY(3px) scale(.99); }
              100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
            }
            @keyframes kacuna-pop-in {
              0% { opacity: 0; }
              100% { opacity: 1; }
            }
            @media (prefers-reduced-motion: reduce) {
              [data-smart-kacuna-genie-prototype] section { animation: none !important; }
            }
          `}</style>
          <div className="pointer-events-auto absolute -right-1 -top-2 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={startVoiceHide}
              aria-label="Hide Smart Kacuna by voice"
              title="ხმით დამალვა — თქვი: „გაქრი“ ან „დამალე“"
              className={`rounded-full border border-white/25 px-2 py-1 text-[11px] text-white shadow ${listening ? 'bg-emerald-700' : 'bg-black/75'}`}
            >
              {listening ? 'ისმენს…' : '🎙'}
            </button>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={hide}
              aria-label="Hide Smart Kacuna"
              title="დამალვა"
              className="rounded-full border border-white/25 bg-black/75 px-2.5 py-1 text-[12px] text-white shadow"
            >
              ×
            </button>
          </div>
          <div
            className="absolute inset-0 flex items-end justify-center"
            aria-hidden="true"
          >
            {closing ? (
              // Separate keyed node: the opening GIF is unmounted before the
              // closing GIF mounts, so the two animations can never overlap.
              <img
                key="kacuna-closing-phase"
                src="/kacuna-closing-transparent.gif"
                onLoad={scheduleCloseAfterGif}
                onError={finishIfClosingGifFails}
                alt="Smart Kacuna returning to the bottle"
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            ) : frozenFrame ? (
              // A still PNG replaces (and fully stops) the opening GIF.
              <img
                key="kacuna-frozen-genie"
                src={frozenFrame}
                alt="Smart Kacuna genie"
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            ) : (
              <img
                key="kacuna-opening-phase"
                ref={genieGifRef}
                src="/kacuna-opening-transparent.gif"
                onLoad={scheduleGifFreeze}
                alt="Smart Kacuna emerging from the bottle"
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            )}
          </div>
        </section>
      ) : null}
    </div>,
    document.body,
  );
}
