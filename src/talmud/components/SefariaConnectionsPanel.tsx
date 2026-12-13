// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FilePlus2,
  Languages,
  Loader2,
  Plus,
  Volume2,
  X,
} from 'lucide-react';
import {
  SefariaLinkItem,
  SefariaTextSegment,
  translateSefariaSegmentKa,
} from '../utils/sefariaGeorgianApi';
import {
  getCategoryAccentHex,
  localizeCategoryKa,
  localizeRefKa,
  stripHebrewNikud,
} from '../utils/sefariaGeorgianCatalog';
import {
  SefariaPaperTheme,
  SefariaReadingMode,
  SefariaSourceSheet,
} from '../utils/sefariaGeorgianStorage';
import { SefariaAudioSettings, SefariaTtsReadingMode } from '../utils/sefariaAudioStorage';
import { SefariaTtsPassage, SefariaTtsSnapshot } from '../utils/sefariaTtsEngine';
import { SefariaAudioHighlightText } from './SefariaAudioHighlightText';

interface SefariaConnectionsPanelProps {
  segment: SefariaTextSegment;
  bookTitleKa: string;
  links: SefariaLinkItem[];
  linksLoading: boolean;
  linksError: string | null;
  onRetryLinks: () => void;
  readingMode: SefariaReadingMode;
  paperTheme: SefariaPaperTheme;
  showNikud: boolean;
  segmentTranslationKa?: string;
  isTranslatingSegment?: boolean;
  onTranslateSegment: () => void;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  sheets: SefariaSourceSheet[];
  onAddToSheet: (
    sheetId: string | 'NEW',
    payload: {
      ref: string;
      heRef: string;
      sourceTitleKa: string;
      hebrewText: string;
      georgianText?: string;
    },
    newSheetTitle?: string
  ) => void;
  onOpenLinkedRef: (ref: string) => void;
  onClose: () => void;
  onPlayAudioPassage?: (passage: SefariaTtsPassage, mode?: SefariaTtsReadingMode) => void;
  audioSnapshot?: SefariaTtsSnapshot;
  audioSettings?: SefariaAudioSettings;
}

export const SefariaConnectionsPanel: React.FC<SefariaConnectionsPanelProps> = ({
  segment,
  bookTitleKa,
  links,
  linksLoading,
  linksError,
  onRetryLinks,
  readingMode,
  paperTheme,
  showNikud,
  segmentTranslationKa,
  isTranslatingSegment = false,
  onTranslateSegment,
  isBookmarked,
  onToggleBookmark,
  sheets,
  onAddToSheet,
  onOpenLinkedRef,
  onClose,
  onPlayAudioPassage,
  audioSnapshot,
  audioSettings,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedCommentator, setSelectedCommentator] = useState<string | null>(null);
  const [linkTranslations, setLinkTranslations] = useState<Record<string, string>>({});
  const [translatingLinkIds, setTranslatingLinkIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add-to-sheet inline picker
  const [sheetPickerTarget, setSheetPickerTarget] = useState<{
    ref: string;
    heRef: string;
    sourceTitleKa: string;
    hebrewText: string;
    georgianText?: string;
  } | null>(null);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [sheetAddedMsg, setSheetAddedMsg] = useState('');

  // Reset drill-down when segment changes
  useEffect(() => {
    setSelectedCategory(null);
    setSelectedCommentator(null);
    setSheetPickerTarget(null);
  }, [segment.ref]);

  // In Mode 3 (hebrew-tap), auto-request Georgian translation when user taps a segment
  useEffect(() => {
    if (readingMode === 'hebrew-tap' && !segmentTranslationKa && !isTranslatingSegment) {
      onTranslateSegment();
    }
  }, [readingMode, segment.ref, segmentTranslationKa, isTranslatingSegment, onTranslateSegment]);

  // Group links by category
  const categoryGroups = useMemo(() => {
    const map = new Map<string, { category: string; categoryKa: string; items: SefariaLinkItem[] }>();
    for (const item of links) {
      const key = item.category || 'Commentary';
      const existing = map.get(key) || {
        category: key,
        categoryKa: item.categoryKa || key,
        items: [],
      };
      existing.items.push(item);
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.category === 'Commentary') return -1;
      if (b.category === 'Commentary') return 1;
      return b.items.length - a.items.length;
    });
  }, [links]);

  // Commentator sub-groups inside the chosen category
  const commentatorGroups = useMemo(() => {
    if (!selectedCategory) return [];
    const group = categoryGroups.find((g) => g.category === selectedCategory);
    if (!group) return [];
    const map = new Map<
      string,
      { en: string; he: string; ka: string; items: SefariaLinkItem[] }
    >();
    for (const item of group.items) {
      const key = item.commentatorEn || item.sourceRef;
      const existing = map.get(key) || {
        en: key,
        he: item.commentatorHe,
        ka: item.commentatorKa,
        items: [],
      };
      existing.items.push(item);
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [categoryGroups, selectedCategory]);

  const activeItems = useMemo(() => {
    if (!selectedCategory) return [];
    if (selectedCommentator) {
      return commentatorGroups.find((c) => c.en === selectedCommentator)?.items || [];
    }
    return categoryGroups.find((g) => g.category === selectedCategory)?.items || [];
  }, [categoryGroups, commentatorGroups, selectedCategory, selectedCommentator]);

  // Automatically translate visible English-only commentaries (without Hebrew) into Georgian
  useEffect(() => {
    const englishOnlyTargets = activeItems
      .slice(0, 20)
      .filter(
        (item) =>
          !item.hebrewText?.trim() &&
          Boolean(item.englishText?.trim()) &&
          !linkTranslations[item.id] &&
          !translatingLinkIds[item.id]
      );
    if (englishOnlyTargets.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const item of englishOnlyTargets.slice(0, 6)) {
        if (cancelled) break;
        setTranslatingLinkIds((prev) => ({ ...prev, [item.id]: true }));
        try {
          const ka = await translateSefariaSegmentKa(item.ref, item.hebrewText, item.englishText);
          if (ka && !cancelled) {
            setLinkTranslations((prev) => ({ ...prev, [item.id]: ka }));
          }
        } finally {
          if (!cancelled) {
            setTranslatingLinkIds((prev) => ({ ...prev, [item.id]: false }));
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeItems, linkTranslations, translatingLinkIds]);

  const handleTranslateLink = async (item: SefariaLinkItem) => {
    if (linkTranslations[item.id] || translatingLinkIds[item.id]) return;
    setTranslatingLinkIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const ka = await translateSefariaSegmentKa(item.ref, item.hebrewText, item.englishText);
      if (ka) {
        setLinkTranslations((prev) => ({ ...prev, [item.id]: ka }));
      }
    } finally {
      setTranslatingLinkIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const triggerSheetAddedFeedback = (msg: string) => {
    setSheetAddedMsg(msg);
    setSheetPickerTarget(null);
    setNewSheetTitle('');
    window.setTimeout(() => setSheetAddedMsg(''), 2200);
  };

  const isDark = paperTheme === 'dark';
  const isSepia = paperTheme === 'sepia';

  const surfaceClass = isDark
    ? 'bg-[#1D1B19] text-[#F2EDE6] border-[#332F2B]'
    : isSepia
      ? 'bg-[#EFE6D5] text-[#2B2118] border-[#D9CCB4]'
      : 'bg-[#FBF9F5] text-[#1C1917] border-[#E7E3DC]';

  const cardClass = isDark
    ? 'bg-[#262320] border-[#38332E] text-[#F2EDE6]'
    : isSepia
      ? 'bg-[#FAF3E6] border-[#DDD0B8] text-[#2B2118]'
      : 'bg-white border-[#E7E3DC] text-[#1C1917]';

  const mutedText = isDark
    ? 'text-[#A8A095]'
    : isSepia
      ? 'text-[#73604B]'
      : 'text-[#6B655E]';

  const accentText = isDark ? 'text-[#7CB8F8]' : 'text-[#1E4E79]';
  const dividerClass = isDark
    ? 'border-[#332F2B]'
    : isSepia
      ? 'border-[#D9CCB4]'
      : 'border-[#E7E3DC]';

  const displaySegmentHe = showNikud ? segment.hebrewText : stripHebrewNikud(segment.hebrewText);

  return (
    <aside
      aria-label="კავშირები და კომენტარები"
      data-sefaria-connections="true"
      className={`flex flex-col h-full min-h-0 border-t lg:border-t-0 lg:border-s ${surfaceClass}`}
    >
      {/* Panel Header */}
      <div className={`flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0 ${dividerClass}`}>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="text-sm font-bold truncate">
              {bookTitleKa} · სტრიქონი {segment.segmentNumber}
            </h3>
          </div>
          <p
            dir="rtl"
            lang="he"
            className={`font-serif text-xs truncate text-right ${mutedText}`}
          >
            {segment.heRef}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="კომენტარების პანელის დახურვა"
          className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 pt-4 pb-28 lg:pb-6 space-y-4">
        {/* Selected Segment Action Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onTranslateSegment}
            disabled={isTranslatingSegment}
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${cardClass} hover:opacity-90`}
          >
            {isTranslatingSegment ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Languages className="w-3.5 h-3.5" />
            )}
            <span>{segmentTranslationKa ? 'ნათარგმნია' : 'ქართულად თარგმნა'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleBookmark}
            aria-pressed={isBookmarked}
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isBookmarked
                ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                : cardClass
            }`}
          >
            {isBookmarked ? (
              <BookmarkCheck className="w-3.5 h-3.5" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
            <span>{isBookmarked ? 'სანიშნეშია' : 'სანიშნე'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSheetPickerTarget({
                ref: segment.ref,
                heRef: segment.heRef,
                sourceTitleKa: localizeRefKa(segment.ref).fullKa || bookTitleKa,
                hebrewText: segment.hebrewText,
                georgianText: segmentTranslationKa,
              })
            }
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${cardClass}`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>ფურცელში</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleCopyText(
                'segment',
                [
                  `${bookTitleKa} — ${segment.heRef}`,
                  segment.hebrewText,
                  segmentTranslationKa || '',
                ]
                  .filter(Boolean)
                  .join('\n')
              )
            }
            className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${cardClass}`}
          >
            {copiedId === 'segment' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedId === 'segment' ? 'დაკოპირდა' : 'კოპირება'}</span>
          </button>

          {onPlayAudioPassage && (
            <button
              type="button"
              onClick={() =>
                onPlayAudioPassage(
                  {
                    id: `seg:${segment.ref}`,
                    ref: segment.ref,
                    heRef: segment.heRef,
                    bookTitleKa,
                    sectionRef: segment.ref,
                    labelKa: `${bookTitleKa} · ${segment.displayLabel || segment.segmentNumber}`,
                    hebrewText: segment.hebrewText,
                    georgianText: segmentTranslationKa,
                    englishText: segment.englishText,
                    sourceKind: 'verse',
                  },
                  'paragraph',
                )
              }
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                audioSnapshot?.isOpen && audioSnapshot.currentPassage?.ref === segment.ref
                  ? 'bg-[#081D4B] text-amber-200 border-amber-400'
                  : cardClass
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>აუდიო კითხვა</span>
            </button>
          )}
        </div>

        {/* Sheet Added Confirmation */}
        {sheetAddedMsg && (
          <div
            role="status"
            className="px-3 py-2 rounded-lg border border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{sheetAddedMsg}</span>
          </div>
        )}

        {/* Inline Add-to-Source-Sheet Picker */}
        {sheetPickerTarget && (
          <div className={`rounded-xl border p-3.5 space-y-2.5 ${cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">დამატება წყაროების ფურცელში</span>
              <button
                type="button"
                onClick={() => setSheetPickerTarget(null)}
                aria-label="დახურვა"
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {sheets.length > 0 && (
              <div className="space-y-1.5">
                {sheets.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onAddToSheet(s.id, sheetPickerTarget);
                      triggerSheetAddedFeedback(`დაემატა ფურცელში „${s.title}“`);
                    }}
                    className={`w-full min-h-[38px] px-3 py-2 rounded-lg border text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors hover:border-[#1E4E79] ${dividerClass}`}
                  >
                    <span className="truncate">{s.title}</span>
                    <span className={`text-[11px] tabular-nums shrink-0 ${mutedText}`}>
                      {s.blocks.length} ბლოკი
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const title = newSheetTitle.trim() || `${bookTitleKa} — სასწავლო ფურცელი`;
                onAddToSheet('NEW', sheetPickerTarget, title);
                triggerSheetAddedFeedback(`შეიქმნა ფურცელი „${title}“`);
              }}
              className="flex items-center gap-1.5 pt-1"
            >
              <input
                type="text"
                dir="auto"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                placeholder="ახალი ფურცლის სათაური..."
                className={`flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border text-xs outline-none ${cardClass}`}
              />
              <button
                type="submit"
                className="min-h-[38px] px-3 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>შექმნა</span>
              </button>
            </form>
          </div>
        )}

        {/* Segment Translation Card (highlighted especially in Mode 3 'hebrew-tap' or once translated) */}
        {(readingMode === 'hebrew-tap' || segmentTranslationKa || isTranslatingSegment) && (
          <div className={`rounded-xl border p-3.5 space-y-2 ${cardClass}`}>
            <div className={`text-[11px] font-semibold ${mutedText}`}>
              ქართული თარგმანი და განმარტება
            </div>
            {readingMode === 'hebrew-tap' && displaySegmentHe && (
              <p
                dir="rtl"
                lang="he"
                className={`font-serif text-sm leading-relaxed text-right pb-2 border-b ${dividerClass}`}
              >
                {displaySegmentHe}
              </p>
            )}
            {isTranslatingSegment && !segmentTranslationKa ? (
              <div className={`flex items-center gap-2 text-xs py-1 ${mutedText}`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>იტვირთება ქართული თარგმანი...</span>
              </div>
            ) : segmentTranslationKa ? (
              <p dir="ltr" lang="ka" className="text-sm leading-relaxed">
                {segmentTranslationKa}
              </p>
            ) : (
              <p className={`text-xs ${mutedText}`}>
                თარგმანის სანახავად დააჭირეთ ღილაკს „ქართულად თარგმნა“.
              </p>
            )}
          </div>
        )}

        {/* Sefaria Linked Resources & Commentaries */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {selectedCategory ? (
              <button
                type="button"
                onClick={() => {
                  if (selectedCommentator) setSelectedCommentator(null);
                  else setSelectedCategory(null);
                }}
                className={`min-h-[34px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline ${accentText}`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>
                  {selectedCommentator
                    ? categoryGroups.find((g) => g.category === selectedCategory)?.categoryKa ||
                      localizeCategoryKa(selectedCategory)
                    : 'ყველა კავშირი'}
                </span>
              </button>
            ) : (
              <h4 className="text-xs font-bold tracking-tight">
                დაკავშირებული კომენტარები და წყაროები
              </h4>
            )}
            {!linksLoading && (
              <span className={`text-xs tabular-nums ${mutedText}`}>
                {links.length} წყარო
              </span>
            )}
          </div>

          {linksLoading ? (
            <div className="space-y-2 py-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className={`h-11 rounded-lg border animate-pulse ${cardClass}`}
                />
              ))}
            </div>
          ) : linksError ? (
            <div className={`rounded-xl border p-4 text-center space-y-2 ${cardClass}`}>
              <p className="text-xs">{linksError}</p>
              <button
                type="button"
                onClick={onRetryLinks}
                className="min-h-[36px] px-3 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
              >
                თავიდან ცდა
              </button>
            </div>
          ) : links.length === 0 ? (
            <div className={`rounded-xl border border-dashed p-5 text-center ${dividerClass}`}>
              <p className={`text-xs ${mutedText}`}>
                ამ სტრიქონზე დაკავშირებული კომენტარები არ მოიძებნა.
              </p>
            </div>
          ) : !selectedCategory ? (
            /* Level 1: Category Overview List (Sefaria style with thin top color bar) */
            <div className="space-y-2">
              {categoryGroups.map((group) => {
                const barColor = getCategoryAccentHex(group.category);
                return (
                  <button
                    key={group.category}
                    type="button"
                    onClick={() => setSelectedCategory(group.category)}
                    style={{ borderTopColor: barColor, borderTopWidth: '3px' }}
                    className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors hover:opacity-95 ${cardClass}`}
                  >
                    <span className="text-sm font-semibold truncate">{group.categoryKa}</span>
                    <span className={`text-xs font-semibold tabular-nums inline-flex items-center gap-1 shrink-0 ${mutedText}`}>
                      <span>{group.items.length}</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Level 2: Commentator Filter Row + Commentary Cards */
            <div className="space-y-3">
              {commentatorGroups.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCommentator(null)}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      !selectedCommentator
                        ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                        : cardClass
                    }`}
                  >
                    ყველა ({activeItems.length})
                  </button>
                  {commentatorGroups.map((cg) => {
                    const active = selectedCommentator === cg.en;
                    return (
                      <button
                        key={cg.en}
                        type="button"
                        onClick={() => setSelectedCommentator(active ? null : cg.en)}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#1E4E79] text-white border-[#1E4E79]'
                            : cardClass
                        }`}
                      >
                        {cg.ka} ({cg.items.length})
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-3">
                {activeItems.slice(0, 40).map((item) => {
                  const kaText = linkTranslations[item.id];
                  const isTrans = Boolean(translatingLinkIds[item.id]);
                  const heDisplay = showNikud
                    ? item.hebrewText
                    : stripHebrewNikud(item.hebrewText);

                  const isAudioActive = Boolean(
                    audioSnapshot?.isOpen &&
                      audioSnapshot.currentPassage?.id === `link:${item.id}`,
                  );
                  const isAudioPlaying = isAudioActive && audioSnapshot?.status === 'playing';
                  const activeLang = audioSnapshot?.activeLanguage;

                  return (
                    <article
                      key={item.id}
                      data-sefaria-link-card="true"
                      data-sefaria-audio-passage={item.sourceRef}
                      data-sefaria-audio-book={item.commentatorKa}
                      data-sefaria-audio-he={item.hebrewText}
                      data-sefaria-audio-ka={kaText || ''}
                      data-sefaria-audio-en={item.englishText || ''}
                      data-sefaria-audio-heref={item.heRef}
                      data-sefaria-audio-kind="commentary"
                      className={`rounded-xl border p-3.5 space-y-2.5 ${cardClass} ${
                        isAudioActive ? 'ring-1 ring-amber-400/70' : ''
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h5 className="text-xs font-bold leading-snug break-words min-w-0">
                          {item.commentatorKa}
                        </h5>
                        <span
                          dir="rtl"
                          lang="he"
                          className={`font-serif text-[11px] shrink-0 ${mutedText}`}
                        >
                          {item.heRef}
                        </span>
                      </div>

                      {heDisplay && (
                        <p
                          dir="rtl"
                          lang="he"
                          className="font-serif text-[15px] leading-[1.8] text-right break-words"
                        >
                          <SefariaAudioHighlightText
                            text={heDisplay}
                            lang="he"
                            active={isAudioActive && activeLang === 'he'}
                            isPlaying={isAudioPlaying}
                            activeWordIndex={audioSnapshot?.activeWordIndex ?? -1}
                            activeSentenceIndex={audioSnapshot?.activeSentenceIndex ?? -1}
                            highlightWord={audioSettings?.highlightWord ?? true}
                            highlightSentence={audioSettings?.highlightSentence ?? true}
                            autoScroll={audioSettings?.autoScroll ?? true}
                            spokenText={audioSnapshot?.spokenText}
                            isDarkTheme={isDark}
                          />
                        </p>
                      )}

                      {kaText ? (
                        <p
                          dir="ltr"
                          lang="ka"
                          className={`text-xs sm:text-sm leading-relaxed pt-2 border-t ${dividerClass}`}
                        >
                          <SefariaAudioHighlightText
                            text={kaText}
                            lang="ka"
                            active={isAudioActive && activeLang === 'ka'}
                            isPlaying={isAudioPlaying}
                            activeWordIndex={audioSnapshot?.activeWordIndex ?? -1}
                            activeSentenceIndex={audioSnapshot?.activeSentenceIndex ?? -1}
                            highlightWord={audioSettings?.highlightWord ?? true}
                            highlightSentence={audioSettings?.highlightSentence ?? true}
                            autoScroll={audioSettings?.autoScroll ?? true}
                            spokenText={audioSnapshot?.spokenText}
                            isDarkTheme={isDark}
                          />
                        </p>
                      ) : item.englishText && !heDisplay ? (
                        <div className={`flex items-center gap-1.5 text-xs py-1 ${mutedText}`}>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>ითარგმნება ქართულად...</span>
                        </div>
                      ) : null}

                      <div className={`flex flex-wrap items-center gap-2 pt-2 border-t ${dividerClass}`}>
                        <button
                          type="button"
                          onClick={() => handleTranslateLink(item)}
                          disabled={isTrans || Boolean(kaText)}
                          className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-60 ${accentText}`}
                        >
                          {isTrans ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Languages className="w-3.5 h-3.5" />
                          )}
                          <span>{kaText ? 'ნათარგმნია' : 'თარგმნე'}</span>
                        </button>

                        {onPlayAudioPassage && (
                          <button
                            type="button"
                            onClick={() =>
                              onPlayAudioPassage(
                                {
                                  id: `link:${item.id}`,
                                  ref: item.sourceRef,
                                  heRef: item.heRef,
                                  bookTitleKa: item.commentatorKa,
                                  sectionRef: item.sourceRef,
                                  labelKa: `${item.commentatorKa} · ${localizeRefKa(item.sourceRef).locationKa || item.commentatorKa}`,
                                  hebrewText: item.hebrewText,
                                  georgianText: kaText || undefined,
                                  englishText: item.englishText,
                                  sourceKind: 'commentary',
                                },
                                'paragraph',
                              )
                            }
                            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${
                              isAudioActive ? 'text-amber-500 font-bold' : accentText
                            }`}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>აუდიო კითხვა</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenLinkedRef(item.sourceRef)}
                          className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${mutedText}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>გახსნა</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setSheetPickerTarget({
                              ref: item.sourceRef,
                              heRef: item.heRef,
                              sourceTitleKa: item.commentatorKa,
                              hebrewText: item.hebrewText,
                              georgianText: kaText || undefined,
                            })
                          }
                          className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${mutedText}`}
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          <span>ფურცელში</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
