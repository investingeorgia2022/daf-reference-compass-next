// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import type { DafPageData } from '../types/talmud';
import type { ShasJumpOptions, ShasSearchResultItem } from '../types/shasSearch';
import { ShasSearchWorkspace } from './ShasSearchWorkspace';
import {
  saveSearchReturnSnapshot,
  type ShasSearchWorkspaceSnapshot,
} from '../utils/searchReturnSnapshot';

export interface ShasSearchModalProps {
  currentDafData?: DafPageData | null;
  isDark: boolean;
  onJumpToResult: (item: ShasSearchResultItem, options?: ShasJumpOptions) => void;
}

export const ShasSearchModal: React.FC<ShasSearchModalProps> = ({
  currentDafData,
  isDark,
  onJumpToResult,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState('');
  const [restoreSnapshot, setRestoreSnapshot] = useState<ShasSearchWorkspaceSnapshot | null>(null);
  const [restoreKey, setRestoreKey] = useState(0);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const swipeStartRef = useRef<{ y: number; x: number } | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('talmud-shas-search-modal-state', { detail: { open: isOpen } }));
  }, [isOpen]);

  useEffect(() => {
    const onOpenEvent = (e: Event) => {
      const detail = (
        e as CustomEvent<{ query?: string; restoreSnapshot?: ShasSearchWorkspaceSnapshot | null }>
      ).detail;
      if (detail?.restoreSnapshot) {
        setRestoreSnapshot(detail.restoreSnapshot);
        setInitialQuery(detail.restoreSnapshot.query || detail.query || '');
        setRestoreKey((k) => k + 1);
      } else {
        setRestoreSnapshot(null);
        if (detail?.query && typeof detail.query === 'string') {
          setInitialQuery(detail.query);
        }
      }
      setDragOffsetY(0);
      setIsOpen(true);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setRestoreSnapshot(null);
        setDragOffsetY(0);
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    window.addEventListener('talmud-open-shas-search', onOpenEvent);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('talmud-open-shas-search', onOpenEvent);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const handleHeaderSwipeStart = (clientY: number, clientX: number, target: EventTarget | null) => {
    if (target instanceof Element && target.closest('button')) return;
    swipeStartRef.current = { y: clientY, x: clientX };
  };

  const handleHeaderSwipeMove = (clientY: number, clientX: number) => {
    const start = swipeStartRef.current;
    if (!start) return;
    const dy = clientY - start.y;
    const dx = Math.abs(clientX - start.x);
    if (dy > 6 && dy > dx) {
      setDragOffsetY(Math.min(dy, 260));
    }
  };

  const handleHeaderSwipeEnd = (clientY?: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) {
      setDragOffsetY(0);
      return;
    }
    const finalDy = typeof clientY === 'number' ? clientY - start.y : dragOffsetY;
    if (finalDy >= 64) {
      setDragOffsetY(0);
      setIsOpen(false);
    } else {
      setDragOffsetY(0);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="shas-search-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.28, ease: 'easeOut' }}
          onClick={() => setIsOpen(false)}
          className={`${
            isDark ? 'dark ' : ''
          }fixed inset-0 z-[430] flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-xs`}
        >
          <motion.div
            key="shas-search-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="მთელ შასში ტექსტის ძიება"
            data-crystal-shas-search="true"
            data-crystal-dark={isDark ? 'true' : 'false'}
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 42 }}
            animate={
              dragOffsetY > 0
                ? {
                    opacity: Math.max(0.5, 1 - dragOffsetY / 360),
                    y: dragOffsetY,
                    transition: { duration: 0 },
                  }
                : { opacity: 1, y: 0 }
            }
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 42 }}
            transition={{ duration: reduceMotion ? 0 : 0.42, ease: [0.33, 1, 0.68, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="crystal-window-shell w-full max-w-5xl h-[90dvh] max-h-[90dvh] sm:h-auto sm:max-h-[86dvh] rounded-t-[24px] sm:rounded-[26px] flex flex-col overflow-hidden"
          >
            <header
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (t) handleHeaderSwipeStart(t.clientY, t.clientX, e.target);
              }}
              onTouchMove={(e) => {
                const t = e.touches[0];
                if (t) handleHeaderSwipeMove(t.clientY, t.clientX);
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches[0];
                handleHeaderSwipeEnd(t?.clientY);
              }}
              onTouchCancel={() => {
                swipeStartRef.current = null;
                setDragOffsetY(0);
              }}
              className="crystal-window-header shrink-0 px-3.5 sm:px-5 pt-1.5 sm:pt-3 pb-2.5 select-none"
            >
              <div className="sm:hidden flex justify-center pt-0.5 pb-1.5" aria-hidden="true">
                <span
                  className={`w-11 h-1.5 rounded-full ${
                    isDark ? 'bg-amber-200/35' : 'bg-[#202430]/20'
                  }`}
                />
              </div>

              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h2
                      className={`truncate text-sm sm:text-base font-black tracking-tight ${
                        isDark ? 'text-slate-100' : 'text-[#202430]'
                      }`}
                    >
                      მთელ შასში ძიება
                    </h2>
                    <span
                      dir="rtl"
                      className={`font-serif text-xs sm:text-sm font-bold shrink-0 ${
                        isDark ? 'text-amber-300/90' : 'text-amber-700'
                      }`}
                    >
                      חיפוש בכל הש״ס
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 truncate text-[11px] font-medium tabular-nums ${
                      isDark ? 'text-amber-200/70' : 'text-[#202430]/65'
                    }`}
                  >
                    2,711 დაფი · მიშნა · გემარა · რაში · თოსაფოთი
                  </p>
                </div>

                <button
                  type="button"
                  data-raw-btn="true"
                  data-flat-btn="true"
                  aria-label="დახურვა"
                  title="დახურვა"
                  onClick={() => setIsOpen(false)}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-all shrink-0 active:scale-95 ${
                    isDark
                      ? 'bg-[#1B1F29]/80 hover:bg-amber-400/20 border-amber-300/30 text-amber-100'
                      : 'bg-white/80 hover:bg-amber-100 border-amber-300/75 text-[#202430]'
                  }`}
                >
                  <X className="h-4 w-4 stroke-[2.4]" />
                </button>
              </div>
            </header>

            <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 sm:p-4">
              <ShasSearchWorkspace
                key={restoreKey}
                currentDafData={currentDafData}
                isDark={isDark}
                initialQuery={initialQuery}
                initialSnapshot={restoreSnapshot}
                pinnedSearchBar
                onJumpToResult={(item, opts, snapshot) => {
                  if (snapshot) {
                    saveSearchReturnSnapshot({
                      scope: 'shas',
                      source: 'modal',
                      query: snapshot.query || item.matchedPhraseHe || '',
                      workspace: snapshot,
                    });
                  }
                  setIsOpen(false);
                  onJumpToResult(item, opts);
                }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
