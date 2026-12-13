// @ts-nocheck
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, Search, Check, X, Plus, UserPlus } from 'lucide-react';
import { VoiceSearchMicButton } from './VoiceSearchMicButton';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badgeHe?: string;
}

interface SearchableSelectProps {
  label?: string;
  ariaLabel?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  isDark?: boolean;
  className?: string;
  compact?: boolean;
  wrapLabels?: boolean;
  variant?: 'classic' | 'modern' | 'crystal';
  allowCustomValue?: boolean;
  customValueLabel?: string;
  onAddNewToDb?: (newValue: string) => void;
  addNewToDbPromptLabel?: string;
  theme?: string;
  inlineDropdown?: boolean;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  label,
  ariaLabel,
  options,
  value,
  onChange,
  placeholder = 'აირჩიეთ...',
  searchPlaceholder = 'ძიება / გაფილტვრა...',
  isDark = true,
  className = '',
  compact = false,
  wrapLabels = false,
  variant = 'classic',
  allowCustomValue = false,
  customValueLabel = 'თავისუფლად შეყვანა',
  onAddNewToDb,
  addNewToDbPromptLabel = 'წევრების ბაზაში დამატება',
  theme,
  inlineDropdown = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const reduceMotion = useReducedMotion();
  const isCrystal = variant === 'crystal';
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({
    top: 0,
    left: 0,
    width: 280,
    maxHeight: 280,
  });

  const selectedOption = options.find((o) => o.value === value);

  const trimmedQuery = query.trim();
  const hasExactMatch = options.some(
    (opt) =>
      opt.value.toLowerCase() === trimmedQuery.toLowerCase() ||
      opt.label.toLowerCase() === trimmedQuery.toLowerCase()
  );

  const filtered = options.filter((opt) => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return (
      opt.label.toLowerCase().includes(q) ||
      (opt.sublabel && opt.sublabel.toLowerCase().includes(q)) ||
      (opt.badgeHe && opt.badgeHe.toLowerCase().includes(q)) ||
      opt.value.toLowerCase().includes(q)
    );
  });

  const updateMenuPosition = useCallback(() => {
    if (inlineDropdown || !buttonRef.current || typeof window === 'undefined') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const width = Math.min(Math.max(rect.width, 260), vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));

    const spaceBelow = vh - rect.bottom - 92; // leave clearance for bottom nav bar & globe
    const labelClearance = label ? 24 : 6;
    const spaceAbove = rect.top - labelClearance - 24;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
      const maxHeight = Math.max(160, Math.min(320, spaceBelow));
      setMenuPosition({
        top: Math.round(rect.bottom + 6),
        bottom: undefined,
        left: Math.round(left),
        width: Math.round(width),
        maxHeight: Math.round(maxHeight),
      });
    } else {
      const maxHeight = Math.max(160, Math.min(276, spaceAbove));
      setMenuPosition({
        top: undefined,
        bottom: Math.round(vh - rect.top + labelClearance),
        left: Math.round(left),
        width: Math.round(width),
        maxHeight: Math.round(maxHeight),
      });
    }
  }, [inlineDropdown, label]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    if (inlineDropdown) {
      const scrollTimer = setTimeout(() => {
        const listEl = listRef.current;
        const selectedEl = listEl?.querySelector<HTMLElement>('[data-selected="true"]');
        if (listEl && selectedEl) {
          listEl.scrollTop = Math.max(
            0,
            selectedEl.offsetTop - listEl.clientHeight / 2 + selectedEl.clientHeight / 2
          );
        }
        try {
          dropdownRef.current?.scrollIntoView({
            block: 'nearest',
            behavior: reduceMotion ? 'auto' : 'smooth',
          });
        } catch {
          // ignore
        }
      }, 110);

      return () => {
        clearTimeout(scrollTimer);
      };
    }

    updateMenuPosition();

    const handleScrollOrResize = (e: Event) => {
      if (
        dropdownRef.current &&
        e.target instanceof Node &&
        dropdownRef.current.contains(e.target)
      ) {
        return;
      }
      updateMenuPosition();
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    const scrollTimer = setTimeout(() => {
      const selectedEl = dropdownRef.current?.querySelector('[data-selected="true"]');
      if (selectedEl) {
        try {
          selectedEl.scrollIntoView({ block: 'center', behavior: 'auto' });
        } catch {
          // ignore
        }
      }
    }, 70);

    return () => {
      clearTimeout(scrollTimer);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, inlineDropdown, reduceMotion, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleSelectOption = (optValue: string, e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    onChange(optValue);
    setOpen(false);
  };

  const dropdownShellClassName = `rounded-2xl flex flex-col overflow-hidden ${
    inlineDropdown ? '' : 'backdrop-blur-xl '
  }${
    isCrystal
      ? `${isDark ? 'dark ' : ''}${
          inlineDropdown
            ? isDark
              ? 'crystal-window-trough border border-amber-300/30 shadow-[0_10px_28px_rgba(3,10,24,0.45)]'
              : 'crystal-window-trough border border-amber-300/80 shadow-[0_10px_24px_rgba(14,58,112,0.12)]'
            : 'crystal-window-shell border-[1.5px]!'
        }`
      : theme === 'celestial-slate'
        ? 'border-2 shadow-2xl bg-[#F4F8FC]/98 border-[#BED4EB] text-[#1E293B] shadow-[0_16px_40px_rgba(30,58,95,0.18)]'
        : isDark
          ? 'border-2 shadow-2xl bg-[#1F150E]/98 border-[#C49A6C]/70 text-[#FAF5EB]'
          : 'border-2 shadow-2xl bg-[#FAF5EB]/98 border-[#8B5A2B]/70 text-[#1A0F07]'
  }`;

  const dropdownInnerContent = (
    <>
      {/* Live Filter / Free-Type Input inside the Dropdown */}
      <div
        className={`p-2 border-b flex items-center gap-1.5 shrink-0 ${
          isCrystal
            ? inlineDropdown
              ? isDark
                ? 'border-amber-300/20 bg-[#0A1D3D]/70 px-2.5 py-2'
                : 'border-amber-300/60 bg-white/70 px-2.5 py-2'
              : 'crystal-window-header px-2.5 py-2'
            : theme === 'celestial-slate'
              ? 'border-[#BED4EB] bg-[#E2EDF8]'
              : isDark
                ? 'border-[#5C3A21] bg-[#2A1D14]'
                : 'border-[#D4C3A3] bg-[#EFE3CF]'
        }`}
      >
        <Search
          className={`w-3.5 h-3.5 shrink-0 ml-1 ${
            isCrystal
              ? isDark
                ? 'text-amber-300'
                : 'text-amber-700'
              : theme === 'celestial-slate'
                ? 'text-amber-600'
                : isDark
                  ? 'text-[#C49A6C]'
                  : 'text-[#8B5A2B]'
          }`}
        />
        <input
          ref={inputRef}
          type="text"
          autoFocus={false}
          data-crystal-input={isCrystal ? 'true' : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && trimmedQuery) {
              e.preventDefault();
              if (onAddNewToDb && !hasExactMatch) {
                onAddNewToDb(trimmedQuery);
              }
              onChange(trimmedQuery);
              setOpen(false);
            }
          }}
          placeholder={searchPlaceholder}
          className={`w-full text-xs font-semibold focus:outline-none ${
            isCrystal
              ? `!bg-transparent !border-0 ${
                  isDark
                    ? '!text-slate-100 placeholder:!text-amber-200/55'
                    : '!text-[#202430] placeholder:!text-slate-500'
                }`
              : `bg-transparent ${
                  theme === 'celestial-slate'
                    ? 'text-[#1E293B] placeholder-slate-400'
                    : isDark
                      ? 'text-[#FAF5EB] placeholder-[#A89278]'
                      : 'text-[#1A0F07] placeholder-[#786149]'
                }`
          }`}
        />
        {query && (
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={(e) => {
              e.stopPropagation();
              setQuery('');
            }}
            className={`p-1 rounded-full cursor-pointer transition-colors ${
              isDark ? 'hover:bg-white/10 text-[#C49A6C]' : 'hover:bg-black/10 text-[#8B5A2B]'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <VoiceSearchMicButton onTranscript={(txt) => setQuery(txt)} currentValue={query} />
      </div>

      <div
        ref={listRef}
        style={
          inlineDropdown
            ? { maxHeight: '220px' }
            : { maxHeight: `${Math.max(120, menuPosition.maxHeight - 52)}px` }
        }
        className="flex-1 overflow-y-auto overscroll-contain space-y-1 p-1.5"
      >
        {/* Inline Free-Text Option when allowCustomValue is true and user types something new */}
        {allowCustomValue && trimmedQuery.length > 0 && !hasExactMatch && (
          <button
            type="button"
            data-raw-btn="true"
            onClick={(e) => handleSelectOption(trimmedQuery, e)}
            className={`w-full px-3 py-2.5 mb-1 rounded-xl text-left flex items-center justify-between gap-2 text-xs font-extrabold border cursor-pointer transition-all ${
              isDark
                ? 'bg-[#3D2817] hover:bg-[#4E341F] text-[#FAF5EB] border-[#C49A6C]'
                : 'bg-[#EDE0CA] hover:bg-[#E2D2B8] text-[#1A0F07] border-[#8B5A2B]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Plus className="w-4 h-4 text-[#C49A6C] shrink-0" />
              <span className="truncate">
                {customValueLabel}: &ldquo;{trimmedQuery}&rdquo;
              </span>
            </div>
            <span
              className={`text-[10px] px-2 py-0.5 rounded font-black shrink-0 ${
                isDark ? 'bg-[#6B4226] text-[#FAF5EB]' : 'bg-[#8B5A2B] text-[#FAF5EB]'
              }`}
            >
              არჩევა
            </span>
          </button>
        )}

        {/* Inline Member Database Prompt when onAddNewToDb is provided and typed name is not in DB */}
        {onAddNewToDb && trimmedQuery.length > 1 && !hasExactMatch && (
          <div
            className={`p-2.5 mb-1 rounded-xl border space-y-2 ${
              isDark
                ? 'bg-[#213527]/90 border-[#4D7C5D] text-[#FAF5EB]'
                : 'bg-[#EBF3EC] border-[#5E9470] text-[#14291B]'
            }`}
          >
            <div className="text-[11px] font-bold leading-snug">
              <span className="font-black underline">&ldquo;{trimmedQuery}&rdquo;</span> არ მოიძებნა წევრების ბაზაში. გსურთ დაამატოთ წევრთა ბაზაში?
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-raw-btn="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddNewToDb(trimmedQuery);
                  onChange(trimmedQuery);
                  setOpen(false);
                }}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#3A6B4B] hover:bg-[#2E573C] text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer shadow-xs"
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>{addNewToDbPromptLabel}</span>
              </button>
              <button
                type="button"
                data-raw-btn="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(trimmedQuery);
                  setOpen(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  isDark
                    ? 'bg-white/10 hover:bg-white/15 text-[#FAF5EB]'
                    : 'bg-black/10 hover:bg-black/15 text-[#1A0F07]'
                }`}
              >
                მხოლოდ არჩევა
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 && !allowCustomValue && !onAddNewToDb ? (
          <div
            className={`p-3.5 text-xs text-center font-bold ${
              isCrystal
                ? isDark
                  ? 'text-amber-200/80'
                  : 'text-[#202430]/70'
                : isDark
                  ? 'text-[#C49A6C]'
                  : 'text-[#8B5A2B]'
            }`}
          >
            შედეგი ვერ მოიძებნა
          </div>
        ) : (
          filtered.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-raw-btn="true"
                data-selected={isSelected ? 'true' : undefined}
                onClick={(e) => handleSelectOption(opt.value, e)}
                className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-all duration-150 cursor-pointer select-none border ${
                  isSelected
                    ? isCrystal
                      ? isDark
                        ? 'bg-gradient-to-r from-amber-400/95 to-amber-600/95 text-[#161921] font-black border-amber-300 shadow-sm'
                        : 'bg-gradient-to-r from-amber-600 to-amber-700 text-white font-black border-amber-600 shadow-sm'
                      : theme === 'celestial-slate'
                        ? 'bg-[#B88624] text-white font-black border-[#B88624] shadow-sm'
                        : isDark
                          ? 'bg-[#5C3A21] text-[#FAF5EB] font-black border-[#C49A6C] shadow-sm'
                          : 'bg-[#E5D2B3] text-[#1A0F07] font-black border-[#8B5A2B] shadow-sm'
                    : isCrystal
                      ? isDark
                        ? 'hover:bg-amber-400/12 text-slate-100 border-transparent'
                        : 'hover:bg-amber-600/12 text-[#202430] border-transparent'
                      : theme === 'celestial-slate'
                        ? 'hover:bg-[#E0EFFC] text-[#1E293B] border-transparent'
                        : isDark
                          ? 'hover:bg-[#2F2016] text-[#FAF5EB] border-transparent'
                          : 'hover:bg-[#F2E5D0] text-[#1A0F07] border-transparent'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className={wrapLabels ? 'flex flex-col items-start gap-1' : 'flex items-center gap-2'}>
                    {opt.badgeHe && (
                      <span
                        dir="rtl"
                        className={`font-serif font-black px-1.5 py-0.5 rounded-md text-[11px] whitespace-nowrap shrink-0 border ${
                          isCrystal
                            ? isSelected
                              ? isDark
                                ? 'bg-[#161921]/20 text-[#161921] border-[#161921]/25'
                                : 'bg-white/20 text-white border-white/30'
                              : isDark
                                ? 'bg-[#081529]/75 text-amber-300 border-amber-300/35'
                                : 'bg-white/75 text-amber-800 border-amber-300/70'
                            : theme === 'celestial-slate'
                              ? isSelected
                                ? 'bg-white/20 text-white border-white/30'
                                : 'bg-[#E0EFFC] text-[#9A6F1C] border-[#E4CFA3]'
                              : isDark
                                ? 'bg-black/25 text-amber-300 border-[#C49A6C]/40'
                                : 'bg-white/50 text-[#6B4226] border-[#8B5A2B]/40'
                        }`}
                      >
                        {opt.badgeHe}
                      </span>
                    )}
                    <span className={wrapLabels ? 'whitespace-normal break-words' : 'truncate'}>{opt.label}</span>
                  </div>
                  {opt.sublabel && (
                    <div
                      className={`text-[10.5px] ${wrapLabels ? 'whitespace-normal' : 'truncate'} mt-0.5 ${
                        isCrystal
                          ? isSelected
                            ? isDark
                              ? 'text-[#161921]/80'
                              : 'text-amber-100'
                            : isDark
                              ? 'text-amber-200/70'
                              : 'text-slate-600'
                          : theme === 'celestial-slate'
                            ? isSelected
                              ? 'text-amber-100'
                              : 'text-slate-500'
                            : isDark
                              ? 'text-[#C49A6C]/80'
                              : 'text-[#7D5531]'
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  )}
                </div>
                {isSelected && (
                  <Check
                    className={`w-4 h-4 shrink-0 ${
                      isCrystal
                        ? isDark
                          ? 'text-[#161921]'
                          : 'text-white'
                        : theme === 'celestial-slate'
                          ? 'text-white'
                          : isDark
                            ? 'text-amber-300'
                            : 'text-[#6B4226]'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  const dropdownPortal =
    !inlineDropdown && typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={dropdownRef}
                role="listbox"
                aria-label={ariaLabel || label || placeholder}
                data-wrap-labels={wrapLabels ? 'true' : undefined}
                data-searchable-select-portal="true"
                data-crystal-variant={isCrystal ? 'true' : undefined}
                data-crystal-dark={isCrystal ? (isDark ? 'true' : 'false') : undefined}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  ...(menuPosition.top !== undefined
                    ? { top: `${menuPosition.top}px` }
                    : { bottom: `${menuPosition.bottom ?? 120}px` }),
                  left: `${menuPosition.left}px`,
                  width: `${menuPosition.width}px`,
                  maxHeight: `${menuPosition.maxHeight}px`,
                  zIndex: 100000,
                }}
                className={dropdownShellClassName}
              >
                {dropdownInnerContent}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className={`relative w-full min-w-0 ${className}`}>
      {label && (
        <span
          className={`block text-[11px] sm:text-xs font-bold tracking-tight mb-1 truncate ${
            isCrystal
              ? isDark
                ? 'text-amber-100/90'
                : 'text-[#202430]'
              : theme === 'celestial-slate'
                ? 'text-slate-800 font-extrabold'
                : isDark
                  ? 'text-[#F5E8D8] font-bold'
                  : 'text-[#2D1B0F] font-black'
          }`}
        >
          {label}
        </span>
      )}

      <button
        ref={buttonRef}
        type="button"
        data-raw-btn="true"
        data-flat-btn="true"
        aria-label={ariaLabel || label || placeholder}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-1.5 text-left rounded-xl transition-all duration-150 cursor-pointer ${
          compact ? 'min-h-[40px] px-2.5 py-1.5 text-xs' : 'min-h-[42px] px-3 py-2 text-xs sm:text-sm'
        } ${
          isCrystal
            ? open
              ? isDark
                ? 'crystal-window-trough text-amber-100 ring-2 ring-amber-400/45 shadow-[0_0_14px_rgba(198,158,75,0.2)]'
                : 'crystal-window-trough text-[#202430] ring-2 ring-amber-500/35 shadow-sm'
              : isDark
                ? 'crystal-window-trough text-slate-100 hover:brightness-110'
                : 'crystal-window-trough text-[#202430] hover:brightness-[0.98]'
            : theme === 'celestial-slate'
              ? open
                ? 'border bg-white border-amber-500 text-[#1E293B] ring-2 ring-amber-400/20 shadow-sm'
                : 'border bg-white/95 hover:bg-[#F0F6FC] border-[#BED4EB] text-[#1E293B] shadow-xs'
              : open
                ? isDark
                  ? 'border bg-[#291C14] border-[#8A633F] text-[#FAF5EB] ring-2 ring-[#8A633F]/25'
                  : 'border bg-[#FAF5EC] border-[#8B5A2B] text-[#1E130A] ring-2 ring-[#8B5A2B]/20 shadow-xs'
                : isDark
                  ? 'border bg-[#231811] hover:bg-[#2C1F16] border-[#443021] text-[#FAF5EB] shadow-xs'
                  : 'border bg-[#FAF5EC] hover:bg-[#F3EBDD] border-[#D4C3AC] text-[#1E130A] shadow-xs'
        }`}
      >
        <div className={wrapLabels ? 'flex flex-col items-start gap-1 min-w-0 flex-1' : 'flex items-center justify-between gap-1.5 min-w-0 flex-1'}>
          <span className={`${wrapLabels ? 'whitespace-normal break-words' : 'truncate'} font-bold`}>
            {selectedOption ? selectedOption.label : value || placeholder}
          </span>
          {selectedOption?.badgeHe && (
            <span
              dir="rtl"
              className={`font-serif font-black text-[11px] shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded border ${
                isCrystal
                  ? isDark
                    ? 'text-amber-300 bg-[#081529]/75 border-amber-300/35'
                    : 'text-amber-800 bg-white/80 border-amber-300/75'
                  : theme === 'celestial-slate'
                    ? 'text-[#9A6F1C] bg-[#E0EFFC] border-[#E4CFA3]'
                    : isDark
                      ? 'text-[#F5D296] bg-[#342217] border-[#523725]'
                      : 'text-[#6D3F1B] bg-[#EFE4D2] border-[#DFCBB5]'
              }`}
            >
              {selectedOption.badgeHe}
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
            isCrystal
              ? isDark
                ? 'text-amber-300'
                : 'text-amber-700'
              : theme === 'celestial-slate'
                ? 'text-amber-600'
                : isDark
                  ? 'text-[#C49A6C]'
                  : 'text-[#8B5A2B]'
          } ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {inlineDropdown && (
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              ref={dropdownRef}
              role="listbox"
              aria-label={ariaLabel || label || placeholder}
              data-wrap-labels={wrapLabels ? 'true' : undefined}
              data-inline-dropdown="true"
              data-crystal-variant={isCrystal ? 'true' : undefined}
              data-crystal-dark={isCrystal ? (isDark ? 'true' : 'false') : undefined}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, height: 'auto', y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              className={`mt-1.5 w-full ${dropdownShellClassName}`}
            >
              {dropdownInnerContent}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {dropdownPortal}
    </div>
  );
};
