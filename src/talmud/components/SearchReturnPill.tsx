// @ts-nocheck
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Search, X } from 'lucide-react';
import {
  clearSearchReturnSnapshot,
  getSearchReturnSnapshot,
  SEARCH_RETURN_CHANGED_EVENT,
  triggerReturnToSearch,
  type SearchReturnSnapshot,
} from '../utils/searchReturnSnapshot';

interface SearchReturnPillProps {
  isDark?: boolean;
}

/**
 * Floating "← უკან ძიებაში" pill shown after jumping to a result from in-daf or
 * full-Shas search. Restores the exact saved query, filters, and scroll position.
 */
export const SearchReturnPill: React.FC<SearchReturnPillProps> = ({ isDark = false }) => {
  const [snapshot, setSnapshot] = useState<SearchReturnSnapshot | null>(() =>
    getSearchReturnSnapshot()
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const onSnap = (e: Event) => {
      const next = (e as CustomEvent<{ snapshot?: SearchReturnSnapshot | null }>).detail?.snapshot ?? null;
      setSnapshot(next);
    };
    const onSearchState = (e: Event) => {
      setSearchOpen(Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open));
    };
    const onShasModalOpen = () => {
      setSearchOpen(true);
    };
    const onShasModalState = (e: Event) => {
      setSearchOpen(Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open));
    };
    window.addEventListener(SEARCH_RETURN_CHANGED_EVENT, onSnap);
    window.addEventListener('talmud-daf-search-state', onSearchState);
    window.addEventListener('talmud-open-shas-search', onShasModalOpen);
    window.addEventListener('talmud-shas-search-modal-state', onShasModalState);
    return () => {
      window.removeEventListener(SEARCH_RETURN_CHANGED_EVENT, onSnap);
      window.removeEventListener('talmud-daf-search-state', onSearchState);
      window.removeEventListener('talmud-open-shas-search', onShasModalOpen);
      window.removeEventListener('talmud-shas-search-modal-state', onShasModalState);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const visible = Boolean(snapshot) && !searchOpen;
  const labelQuery = snapshot?.query?.trim() || '';

  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          key="search-return-pill"
          data-search-return-pill="true"
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
          transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
          style={{ bottom: 'calc(var(--study-dock-offset, 84px) + 12px)' }}
          className={`fixed left-3 z-[390] flex items-center gap-0.5 rounded-full border shadow-xl backdrop-blur-md p-1 max-w-[min(86vw,320px)] ${
            isDark
              ? 'bg-[#17120D]/92 border-amber-300/45 text-[#FAF3E8]'
              : 'bg-[#FFFDF8]/95 border-[#8B5A2B]/45 text-[#22170E]'
          }`}
        >
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            data-search-return-btn="true"
            onClick={() => triggerReturnToSearch()}
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold cursor-pointer min-w-0 transition-colors hover:bg-amber-500/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
            <Search className="h-3 w-3 shrink-0 opacity-70" />
            <span className="truncate">უკან ძიებაში</span>
            {labelQuery && (
              <span
                dir="rtl"
                className="font-serif text-[12px] font-bold opacity-80 truncate max-w-[96px] hidden sm:inline"
              >
                „{labelQuery}“
              </span>
            )}
          </button>
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            aria-label="დაბრუნების ღილაკის დახურვა"
            onClick={() => clearSearchReturnSnapshot()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
