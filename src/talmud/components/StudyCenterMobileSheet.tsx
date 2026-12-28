import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  SMOOTH_SHEET_DRAG_TRANSITION,
  SMOOTH_SHEET_SETTLE_TRANSITION,
  SheetResizeHandle,
  useResizableSheet,
} from './useResizableSheet';
import { SmartStudyPanels, type PanelTab } from './SmartStudyPanels';
import type { DafPageData, ScholarNote, UILang } from '../types/talmud';

export const STUDY_CENTER_SHEET_SNAP_POINTS = [0.3, 0.5, 0.94] as const;
export const STUDY_CENTER_SHEET_DEFAULT_RATIO = 0.5;
export const STUDY_CENTER_SHEET_CLOSE_THRESHOLD = 0.18;

export interface StudyCenterMobileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  dafData: DafPageData;
  tractateNameHe: string;
  tractateNameKa: string;
  isDark: boolean;
  uiLang: UILang;
  notes: ScholarNote[];
  onAddDafNote?: (sectionLabel: string, noteText: string) => void;
  onUpdateNote?: (id: string, noteText: string, sectionLabel?: string) => void;
  onDeleteNote: (id: string) => void;
  onHighlightSentence: (sentenceId: string | null) => void;
  completedDapim: string[];
  onToggleDafComplete: (dafKey: string) => void;
  onNavigateToDaf?: (tractateId: string, dafId: string) => void;
  initialTab?: PanelTab;
}

/**
 * Smooth, draggable Crystal Glass bottom sheet for the streamlined "სასწავლო" panel.
 * Opens at ~50% height over the active daf on both desktop and mobile so reading position is preserved.
 */
export const StudyCenterMobileSheet: React.FC<StudyCenterMobileSheetProps> = ({
  isOpen,
  onClose,
  dafData,
  tractateNameHe,
  tractateNameKa,
  isDark,
  uiLang,
  notes,
  onAddDafNote,
  onUpdateNote,
  onDeleteNote,
  onHighlightSentence,
  completedDapim,
  onToggleDafComplete,
  onNavigateToDaf,
  initialTab = 'notes',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const sheet = useResizableSheet({
    snapPoints: STUDY_CENTER_SHEET_SNAP_POINTS,
    defaultRatio: STUDY_CENTER_SHEET_DEFAULT_RATIO,
    closeThreshold: STUDY_CENTER_SHEET_CLOSE_THRESHOLD,
    minRatio: 0.12,
    maxRatio: 0.94,
    onClose,
    resetKey: isOpen,
    enabled: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        // Defer closing sheet if a nested fullscreen reader modal is open.
        if (document.querySelector('[data-study-fullscreen-modal="true"]')) {
          return;
        }
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  const dialogLabel = uiLang === 'he' ? 'לימוד' : uiLang === 'en' ? 'Study' : 'სასწავლო';
  const handleLabel =
    uiLang === 'he'
      ? 'שינוי גובה חלון הלימוד'
      : uiLang === 'en'
        ? 'Resize Study sheet'
        : 'სასწავლო პანელის სიმაღლის შეცვლა';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="study-center-mobile-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.3, ease: 'easeOut' }}
          onClick={onClose}
          className={`${
            isDark ? 'dark ' : ''
          }fixed inset-0 z-[260] bg-black/55 backdrop-blur-xs flex items-end justify-center`}
        >
          <motion.section
            role="dialog"
            aria-modal="false"
            aria-label={dialogLabel}
            data-study-center-mobile-sheet="true"
            data-study-center-sheet-height={String(Math.round(sheet.ratio * 100))}
            data-crystal-dark={isDark ? 'true' : 'false'}
            style={{
              height: sheet.heightCss,
              minHeight: '12dvh',
              maxHeight: '94dvh',
              transition: prefersReducedMotion
                ? 'none'
                : sheet.isDragging
                  ? SMOOTH_SHEET_DRAG_TRANSITION
                  : SMOOTH_SHEET_SETTLE_TRANSITION,
              willChange: 'height, transform',
            }}
            initial={prefersReducedMotion ? { opacity: 0 } : { y: '100%', opacity: 0.96 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%', opacity: 0.94 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
            }
            onClick={(e) => e.stopPropagation()}
            className="crystal-window-shell w-full max-w-2xl rounded-t-[26px] border-t border-x flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            <div className="crystal-window-header shrink-0 border-b-0">
              <SheetResizeHandle
                {...sheet.handleProps}
                data-study-center-drag-handle="true"
                isDragging={sheet.isDragging}
                isDark={isDark}
                label={handleLabel}
                className="min-h-[34px] pt-2 pb-1"
              />
            </div>
            <SmartStudyPanels
              dafData={dafData}
              tractateNameHe={tractateNameHe}
              tractateNameKa={tractateNameKa}
              isDark={isDark}
              uiLang={uiLang}
              notes={notes}
              onAddDafNote={onAddDafNote}
              onUpdateNote={onUpdateNote}
              onDeleteNote={onDeleteNote}
              onHighlightSentence={onHighlightSentence}
              completedDapim={completedDapim}
              onToggleDafComplete={onToggleDafComplete}
              onNavigateToDaf={onNavigateToDaf}
              initialTab={initialTab}
              inMobileSheet
              onRequestCloseSheet={onClose}
            />
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
