import { useEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen } from 'lucide-react';

/** Small, short-lived badge that follows the destination through zoom and scrolling. */
export function ReferenceOriginLabel({ container, label, origin, onOpenSefaria }: {
  container: RefObject<HTMLDivElement | null>; label: string; origin: string; onOpenSefaria?: () => void;
}) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    setFading(false); setGone(false);
    const fadeDelay = onOpenSefaria ? 4800 : 2600;
    const hideDelay = onOpenSefaria ? 5500 : 3200;
    const fade = window.setTimeout(() => setFading(true), fadeDelay);
    const hide = window.setTimeout(() => setGone(true), hideDelay);
    return () => { clearTimeout(fade); clearTimeout(hide); };
  }, [origin, label, onOpenSefaria]);
  useEffect(() => {
    let frame = 0;
    const track = () => {
      const target = container.current?.querySelector('[data-marker-navigation-target]');
      if (target) {
        const rect = target.getBoundingClientRect();
        const visible = rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
        const next = visible ? {
          left: Math.max(8, Math.min(window.innerWidth - (onOpenSefaria ? 250 : 180), rect.left)),
          top: Math.max(8, rect.top - 30),
        } : null;
        setPosition(previous => previous?.left === next?.left && previous?.top === next?.top ? previous : next);
      }
      frame = requestAnimationFrame(track);
    };
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [container, onOpenSefaria]);
  if (!position || gone) return null;
  return createPortal(
    <div
      className={`reference-origin-label${fading ? ' is-fading' : ''}`}
      role="status"
      style={{
        left: position.left,
        top: position.top,
        pointerEvents: onOpenSefaria ? 'auto' : undefined,
      }}
    >
      <span>{label}</span>
      <strong dir="rtl">{origin}</strong>
      {onOpenSefaria && (
        <button
          type="button"
          data-margin-open-sefaria="true"
          onClick={(e) => {
            e.stopPropagation();
            onOpenSefaria();
          }}
          className="ml-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1E4E79] hover:bg-[#173E61] text-white text-[10.5px] font-bold cursor-pointer shadow-xs"
          title="გახსნა სეფარიას პანელში"
        >
          <BookOpen className="w-3 h-3 shrink-0" />
          <span>სეფარია</span>
        </button>
      )}
    </div>, document.body,
  );
}
