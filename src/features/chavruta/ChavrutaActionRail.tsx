import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ChavrutaActionRailProps {
  children: React.ReactNode;
  isRtl?: boolean | undefined;
  ariaLabel?: string | undefined;
}

/**
 * Horizontal scrollable action rail for Chavruta quick-action medallions.
 * Displays subtle edge fade gradients and obsidian-and-gold arrow controls
 * only when content overflows in that direction (LTR & RTL aware).
 */
export const ChavrutaActionRail: React.FC<ChavrutaActionRailProps> = ({
  children,
  isRtl = false,
  ariaLabel = 'Chavruta quick actions',
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollStart, setCanScrollStart] = useState(false);
  const [canScrollEnd, setCanScrollEnd] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 2) {
      setCanScrollStart(false);
      setCanScrollEnd(false);
      return;
    }
    // Modern browsers expose scrollLeft <= 0 in RTL and >= 0 in LTR.
    const pos = Math.abs(el.scrollLeft);
    setCanScrollStart(pos > 2);
    setCanScrollEnd(pos < maxScroll - 2);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollState();
    el.addEventListener('scroll', handleScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollState());
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
    }
    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState]);

  const scrollByStep = useCallback(
    (direction: 'prev' | 'next') => {
      const el = scrollerRef.current;
      if (!el) return;
      const step = Math.max(120, Math.round(el.clientWidth * 0.65));
      const sign = direction === 'next' ? 1 : -1;
      const delta = isRtl ? -sign * step : sign * step;
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollBy === 'function') {
        el.scrollBy({
          left: delta,
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
      } else {
        el.scrollLeft += delta;
      }
      // Schedule fallback state update for environments without smooth-scroll completion events
      window.setTimeout(updateScrollState, 180);
    },
    [isRtl, updateScrollState],
  );

  return (
    <div
      data-testid="chavruta-action-rail-container"
      className="relative flex min-w-0 flex-1 items-center"
    >
      {canScrollStart && (
        <div
          className={`pointer-events-none absolute top-0 bottom-0 z-10 flex items-center ${
            isRtl
              ? 'right-0 bg-gradient-to-l from-[#0b1326] via-[#0b1326]/85 to-transparent pl-3 pr-0.5'
              : 'left-0 bg-gradient-to-r from-[#0b1326] via-[#0b1326]/85 to-transparent pr-3 pl-0.5'
          }`}
        >
          <button
            type="button"
            data-testid="chavruta-rail-scroll-prev"
            aria-label={isRtl ? 'Scroll right' : 'Scroll left'}
            onClick={() => scrollByStep('prev')}
            className="chavruta-rail-arrow pointer-events-auto cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77]"
          >
            {isRtl ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      )}

      <div
        ref={scrollerRef}
        role="toolbar"
        aria-label={ariaLabel}
        data-testid="chavruta-action-scroll-rail"
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth py-0.5 px-0.5"
      >
        {children}
      </div>

      {canScrollEnd && (
        <div
          className={`pointer-events-none absolute top-0 bottom-0 z-10 flex items-center ${
            isRtl
              ? 'left-0 bg-gradient-to-r from-[#0b1326] via-[#0b1326]/85 to-transparent pr-3 pl-0.5'
              : 'right-0 bg-gradient-to-l from-[#0b1326] via-[#0b1326]/85 to-transparent pl-3 pr-0.5'
          }`}
        >
          <button
            type="button"
            data-testid="chavruta-rail-scroll-next"
            aria-label={isRtl ? 'Scroll left' : 'Scroll right'}
            onClick={() => scrollByStep('next')}
            className="chavruta-rail-arrow pointer-events-auto cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f3cb77]"
          >
            {isRtl ? (
              <ChevronLeft className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      )}
    </div>
  );
};
