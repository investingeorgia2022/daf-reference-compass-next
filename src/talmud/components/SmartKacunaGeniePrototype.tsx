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
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [listening, setListening] = useState(false);
  const [emerged, setEmerged] = useState(false);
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
      setPosition(null);
      setEmerged(false);
      // The toggle is triggered by a user gesture, so request microphone access immediately.
      startVoiceHide();
    };
    const handleHide = () => setOpen(false);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('talmud-toggle-kacuna-genie', handleOpen);
    window.addEventListener('talmud-kacuna-hide', handleHide);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('talmud-toggle-kacuna-genie', handleOpen);
      window.removeEventListener('talmud-kacuna-hide', handleHide);
      window.removeEventListener('keydown', handleKeyDown);
      recognitionRef.current?.abort?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setEmerged(false);
    // Reveal the local rabbi portrait from the bottle, then hold the final pose.
    const freezeTimer = window.setTimeout(() => setEmerged(true), 3200);
    return () => window.clearTimeout(freezeTimer);
  }, [open]);

  const hide = () => {
    recognitionRef.current?.abort?.();
    recognitionRef.current = null;
    setListening(false);
    setOpen(false);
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
          <div className="absolute inset-x-0 bottom-0 h-full" aria-hidden="true">
            <img
              src="/assets/rabbi/portrait.webp"
              alt="Torah AI Rabbi"
              draggable={false}
              className="absolute bottom-[42px] left-1/2 z-[1] h-[218px] w-[214px] -translate-x-1/2 select-none object-contain"
              style={{ animation: emerged ? 'none' : 'kacuna-genie-emerge 3200ms cubic-bezier(.18,.82,.24,1) both' }}
            />
            <svg className="absolute bottom-0 left-1/2 z-[2] h-[116px] w-[190px] -translate-x-1/2 drop-shadow-[0_10px_16px_rgba(0,0,0,.5)]" viewBox="0 0 190 116" fill="none">
              <path d="M76 5h38v17c0 8 5 12 13 17 14 9 24 24 24 43 0 18-14 29-37 29H76c-23 0-37-11-37-29 0-19 10-34 24-43 8-5 13-9 13-17V5Z" fill="#102522" fillOpacity=".94" stroke="#C69E4B" strokeWidth="2.4"/>
              <path d="M76 5h38v13H76z" fill="#C69E4B" fillOpacity=".85"/>
              <path d="M65 54c15-10 45-10 60 0M56 82c18 10 60 10 78 0" stroke="#DFC27C" strokeOpacity=".7" strokeWidth="2"/>
              <path d="M85 31h20" stroke="#E4CFA3" strokeWidth="2" strokeLinecap="round"/>
              <circle cx="95" cy="68" r="8" fill="#C69E4B" fillOpacity=".25" stroke="#DFC27C"/>
            </svg>
          </div>
        </section>
      ) : null}
    </div>,
    document.body,
  );
}
