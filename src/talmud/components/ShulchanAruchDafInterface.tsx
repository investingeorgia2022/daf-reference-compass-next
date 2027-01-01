// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  Minimize2,
  MessageSquareText,
  X,
  Languages,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  SHULCHAN_ARUCH_BOOKS,
  SacredBookItem,
  SacredRealmId,
  buildCuratedSacredPage,
  numberToHebrewGematria,
} from '../data/tanakhAndHalakhaData';
import { AnalysisMode, SelectedDafTarget, TalmudSentence } from '../types/talmud';
import { translateToGeorgianLive } from '../utils/georgianTranslator';
import { publishChavrutaContext } from '../../features/chavruta/globalChavrutaContext';
import { dispatchActiveSacredRef } from '../utils/sefariaCompanionLayout';

interface ShulchanAruchDafInterfaceProps {
  onChangeRealm?: (realm: SacredRealmId) => void;
  initialBookId?: string;
  initialChapter?: number;
  isDark: boolean;
  dafFontSizeScale: number;
  onChangeDafFontSizeScale?: (updater: number | ((prev: number) => number)) => void;
  selectedTarget?: SelectedDafTarget | null;
  onSelectWordOrSentence: (
    word: string,
    sentence: TalmudSentence,
    anchorRect: DOMRect,
    initialMode?: AnalysisMode
  ) => void;
  searchHighlightQuery?: string;
  onNavigateToTalmudDaf?: (tractateId: string, dafId: string, sectionId?: string) => void;
  externalFullViewport?: boolean;
  onExternalToggleFullViewport?: () => void;
}

type SAZoneKey = 'shulchan' | 'side' | 'middle' | 'bottom';

interface SACommentItem {
  id: string;
  ref: string;
  seif: number;
  collectorEn: string;
  collectorHe: string;
  hebrewText: string;
  englishText: string;
}

interface SASeifItem {
  seif: number;
  ref: string;
  hebrewText: string;
  englishText: string;
}

interface ZoneCommentOption {
  id: string;
  labelHe: string;
  labelKa: string;
  match: RegExp;
}

const SIDE_COMMENTATOR_MATCH =
  /Magen Avraham|Siftei Kohen|Shach|Shakh|Be'er Hetev|Ba'er Hetev|Chokhmat Shlomo|Pithei Teshuvah/i;

const MIDDLE_OPTIONS: ZoneCommentOption[] = [
  { id: 'taz', labelHe: 'ט״ז', labelKa: 'ტაზი (ტურეი ზაჰავი)', match: /Turei Zahav|Taz/i },
  { id: 'mb', labelHe: 'משנה ברורה', labelKa: 'მიშნა ბრურა', match: /Mishnah Berurah/i },
  { id: 'magen', labelHe: 'מגן אברהם', labelKa: 'მაგენ აბრაამი', match: /Magen Avraham/i },
  { id: 'shach', labelHe: 'ש״ך', labelKa: 'შახი', match: /Siftei Kohen|Shach|Shakh/i },
  { id: 'chelkat', labelHe: 'חלקת מחוקק', labelKa: 'ხელკათ მეხოკეკი', match: /Chelkat Mechokek/i },
  { id: 'sma', labelHe: 'סמ״ע', labelKa: 'სეფერ მეირათ ეინაიმ', match: /Me'irat|Meirat|Sma/i },
];

const BOTTOM_OPTIONS: ZoneCommentOption[] = [
  { id: 'beer-hagolah', labelHe: 'באר הגולה', labelKa: 'ბეერ ჰაგოლა', match: /Be'?er HaGolah/i },
  { id: 'gra', labelHe: 'ביאור הגר״א', labelKa: 'ბიურ ჰაგრა', match: /Gra|Biur HaGra/i },
  { id: 'beer-hetev', labelHe: 'באר היטב', labelKa: 'ბაერ ჰეტევი', match: /Be'?er Hetev|Ba'?er Hetev/i },
  { id: 'pitchei', labelHe: 'פתחי תשובה', labelKa: 'ფითხეი თეშუვა', match: /Pithei Teshuvah|Pitchei/i },
  { id: 'shaarei', labelHe: 'שערי תשובה', labelKa: 'შაყარეი თეშუვა', match: /Sha'?arei Teshuvah/i },
  { id: 'biur-halacha', labelHe: 'ביאור הלכה', labelKa: 'ბიურ ჰალახა', match: /Biur Halacha/i },
  { id: 'kaf', labelHe: 'כף החיים', labelKa: 'ქაფ ჰახაიმი', match: /Kaf HaChayim|Kaf HaChaim/i },
  { id: 'shulchan-other', labelHe: 'כללי', labelKa: 'სხვა კომენტარები', match: /.+/ },
];

function stripHtml(raw: string): string {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&thinsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function stripNikud(text: string): string {
  return text.replace(/[\u0591-\u05C7]/g, '');
}

function parseSeifNumberFromRef(ref: string, fallback: number): number {
  const m = String(ref || '').match(/:(\d+)(?::\d+)?\s*$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const mAlt = String(ref || '').match(/\d+\s*:\s*(\d+)/);
  if (mAlt) {
    const n = parseInt(mAlt[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return fallback;
}

function splitRamaGlosses(text: string): Array<{ isRama: boolean; text: string }> {
  const idx = text.search(/הגה\s*[:׃]/);
  if (idx <= 0) return [{ isRama: /הגה\s*[:׃]/.test(text), text }];
  return [
    { isRama: false, text: text.slice(0, idx).trim() },
    { isRama: true, text: text.slice(idx).trim() },
  ];
}

function splitDibburHaMatchil(text: string): { dh: string; body: string } {
  const cleaned = text.trim();
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx > 0 && dotIdx < 64) {
    return {
      dh: cleaned.slice(0, dotIdx + 1),
      body: cleaned.slice(dotIdx + 1).trim(),
    };
  }
  const words = cleaned.split(/\s+/);
  if (words.length <= 4) return { dh: cleaned, body: '' };
  return {
    dh: words.slice(0, 3).join(' '),
    body: words.slice(3).join(' '),
  };
}

function shortBookNameHe(book: SacredBookItem): string {
  return book.subGroupHe || book.nameHe.replace(/^שולחן ערוך\s*/, '').trim() || book.nameHe;
}

function shortBookNameKa(book: SacredBookItem): string {
  const parts = book.nameKa.split('•');
  return (parts[1] || parts[0] || book.nameKa).trim();
}

export const ShulchanAruchDafInterface: React.FC<ShulchanAruchDafInterfaceProps> = React.memo(({
  initialBookId,
  initialChapter,
  isDark,
  dafFontSizeScale,
  onSelectWordOrSentence,
  externalFullViewport = false,
  onExternalToggleFullViewport,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<string>(() =>
    initialBookId && SHULCHAN_ARUCH_BOOKS.some((b) => b.id === initialBookId)
      ? initialBookId
      : SHULCHAN_ARUCH_BOOKS[0].id
  );
  const [selectedSiman, setSelectedSiman] = useState<number>(() =>
    initialChapter && initialChapter > 0 ? initialChapter : 1
  );
  const [selectedSeif, setSelectedSeif] = useState<number>(1);
  const [showNikud, setShowNikud] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('talmud_sacred_nikud_v1');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [showGeorgian, setShowGeorgian] = useState<boolean>(false);

  // Sync when parent navigates to a specific Shulchan Aruch book / siman
  useEffect(() => {
    if (initialBookId && SHULCHAN_ARUCH_BOOKS.some((b) => b.id === initialBookId)) {
      setSelectedBookId(initialBookId);
    }
    if (initialChapter && initialChapter > 0) {
      setSelectedSiman(initialChapter);
      setSelectedSeif(1);
    }
  }, [initialBookId, initialChapter]);

  useEffect(() => {
    try {
      localStorage.setItem('talmud_sacred_nikud_v1', String(showNikud));
    } catch {
      // ignore
    }
  }, [showNikud]);

  const currentBook = useMemo(
    () => SHULCHAN_ARUCH_BOOKS.find((b) => b.id === selectedBookId) || SHULCHAN_ARUCH_BOOKS[0],
    [selectedBookId]
  );

  // Live Sefaria data state
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [seifim, setSeifim] = useState<SASeifItem[]>([]);
  const [commentaries, setCommentaries] = useState<SACommentItem[]>([]);
  const [translationsKa, setTranslationsKa] = useState<Record<string, string>>({});
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);

  // Zone controls (independent zoom + fullscreen matching TorahDafInterface)
  const [zoneZoom, setZoneZoom] = useState<Record<SAZoneKey, number>>({
    shulchan: 1,
    side: 1,
    middle: 1,
    bottom: 1,
  });
  const [fullscreenZone, setFullscreenZone] = useState<SAZoneKey | null>(null);
  const [middleCommId, setMiddleCommId] = useState<string>('taz');
  const [bottomCommId, setBottomCommId] = useState<string>('beer-hagolah');
  const [activeCommentFilter, setActiveCommentFilter] = useState<string>('all');
  const [isCommentsFullscreen, setIsCommentsFullscreen] = useState<boolean>(false);
  const [desktopCommentsHidden, setDesktopCommentsHidden] = useState<boolean>(false);
  const [mobileCommentsOpen, setMobileCommentsOpen] = useState<boolean>(false);
  const [focusedCommentKey, setFocusedCommentKey] = useState<string | null>(null);

  const zoneRefs = useRef<Record<SAZoneKey, HTMLDivElement | null>>({
    shulchan: null,
    side: null,
    middle: null,
    bottom: null,
  });
  const pinchStateRef = useRef<{ zone: SAZoneKey; dist: number; startZoom: number } | null>(null);

  const adjustZoneZoom = useCallback((zone: SAZoneKey, delta: number) => {
    setZoneZoom((prev) => ({
      ...prev,
      [zone]: Math.max(0.65, Math.min(2.4, Number((prev[zone] + delta).toFixed(2)))),
    }));
  }, []);

  const resetZoneZoom = useCallback((zone: SAZoneKey) => {
    setZoneZoom((prev) => ({ ...prev, [zone]: 1 }));
  }, []);

  // Escape key closes commentaries panel / fullscreen / zone fullscreen (parity with TorahDafInterface)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isCommentsFullscreen || mobileCommentsOpen) {
        setIsCommentsFullscreen(false);
        setMobileCommentsOpen(false);
      } else if (fullscreenZone) {
        setFullscreenZone(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCommentsFullscreen, mobileCommentsOpen, fullscreenZone]);

  // Listen to global bottom-dock prev/next arrows
  useEffect(() => {
    const goPrev = () => {
      setSelectedSiman((prev) => Math.max(1, prev - 1));
      setSelectedSeif(1);
    };
    const goNext = () => {
      setSelectedSiman((prev) => Math.min(currentBook.chaptersCount, prev + 1));
      setSelectedSeif(1);
    };
    const onStep = (e: Event) => {
      const dir = (e as CustomEvent<{ dir: 'prev' | 'next' }>).detail?.dir;
      if (dir === 'prev') goPrev();
      else if (dir === 'next') goNext();
    };
    window.addEventListener('global-page-prev', goPrev);
    window.addEventListener('global-page-next', goNext);
    window.addEventListener('sacred-daf-step', onStep);
    return () => {
      window.removeEventListener('global-page-prev', goPrev);
      window.removeEventListener('global-page-next', goNext);
      window.removeEventListener('sacred-daf-step', onStep);
    };
  }, [currentBook.chaptersCount]);

  // Fallback curated page if Sefaria is unreachable
  const curatedFallback = useMemo(
    () => buildCuratedSacredPage('shulchan-aruch', currentBook, selectedSiman),
    [currentBook, selectedSiman]
  );

  // Fetch full live Shulchan Aruch siman + Nosei Kelim from Sefaria
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setActiveCommentFilter('all');
    setFocusedCommentKey(null);

    const ref = `${currentBook.sefariaRef}.${selectedSiman}`;
    fetch(`https://www.sefaria.org/api/texts/${encodeURIComponent(ref)}?commentary=1&context=0`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          // Graceful fallback to curated page
          setSeifim(
            curatedFallback.centerMainSentences.map((s, idx) => ({
              seif: idx + 1,
              ref: `${currentBook.sefariaRef}.${selectedSiman}:${idx + 1}`,
              hebrewText: s.hebrew || s.hebrewText || '',
              englishText: '',
            }))
          );
          setCommentaries([]);
          return;
        }

        const rawHe = Array.isArray(data.he) ? data.he : typeof data.he === 'string' ? [data.he] : [];
        const rawEn = Array.isArray(data.text)
          ? data.text
          : typeof data.text === 'string'
            ? [data.text]
            : [];
        const flatHe = rawHe
          .map((item: unknown) =>
            Array.isArray(item)
              ? item.map((sub) => stripHtml(String(sub || ''))).filter(Boolean).join(' ')
              : stripHtml(String(item || ''))
          )
          .filter(Boolean);
        const flatEn = rawEn.map((item: unknown) =>
          Array.isArray(item)
            ? item.map((sub) => stripHtml(String(sub || ''))).filter(Boolean).join(' ')
            : stripHtml(String(item || ''))
        );

        const nextSeifim: SASeifItem[] =
          flatHe.length > 0
            ? flatHe.map((heText, idx) => ({
                seif: idx + 1,
                ref: `${currentBook.sefariaRef}.${selectedSiman}:${idx + 1}`,
                hebrewText: heText,
                englishText: flatEn[idx] || '',
              }))
            : curatedFallback.centerMainSentences.map((s, idx) => ({
                seif: idx + 1,
                ref: `${currentBook.sefariaRef}.${selectedSiman}:${idx + 1}`,
                hebrewText: s.hebrew || s.hebrewText || '',
                englishText: '',
              }));

        setSeifim(nextSeifim);

        const nextComms: SACommentItem[] = [];
        if (Array.isArray(data.commentary)) {
          data.commentary.forEach((c: Record<string, unknown>, idx: number) => {
            const heRaw = c.he;
            const heText = Array.isArray(heRaw)
              ? heRaw.map((x) => stripHtml(String(x || ''))).filter(Boolean).join(' ')
              : stripHtml(String(heRaw || ''));
            if (!heText || heText.length < 4) return;
            const enRaw = c.text;
            const enText = Array.isArray(enRaw)
              ? enRaw.map((x) => stripHtml(String(x || ''))).filter(Boolean).join(' ')
              : stripHtml(String(enRaw || ''));
            const collectiveTitle = (c.collectiveTitle as { en?: string; he?: string } | undefined) || {};
            const sourceRef = String(c.sourceRef || c.ref || `${ref}-c-${idx}`);
            const anchorRef = String(c.anchorRef || c.ref || '');
            nextComms.push({
              id: `${sourceRef}:${idx}`,
              ref: sourceRef,
              seif: parseSeifNumberFromRef(anchorRef, 1),
              collectorEn: collectiveTitle.en || String(c.index_title || sourceRef.split(',')[0] || 'Commentary'),
              collectorHe: collectiveTitle.he || String(c.sourceHeRef || 'פירוש'),
              hebrewText: heText,
              englishText: enText,
            });
          });
        }
        setCommentaries(nextComms);

        // Auto-select available middle & bottom Nosei Kelim based on book & loaded commentaries
        const preferredMiddle = MIDDLE_OPTIONS.find((opt) =>
          nextComms.some((cm) => opt.match.test(cm.collectorEn))
        );
        if (preferredMiddle) setMiddleCommId(preferredMiddle.id);

        const preferredBottom = BOTTOM_OPTIONS.find((opt) =>
          opt.id !== 'shulchan-other' && nextComms.some((cm) => opt.match.test(cm.collectorEn))
        );
        if (preferredBottom) setBottomCommId(preferredBottom.id);
      })
      .catch(() => {
        if (cancelled) return;
        setSeifim(
          curatedFallback.centerMainSentences.map((s, idx) => ({
            seif: idx + 1,
            ref: `${currentBook.sefariaRef}.${selectedSiman}:${idx + 1}`,
            hebrewText: s.hebrew || s.hebrewText || '',
            englishText: '',
          }))
        );
        setCommentaries([]);
        setLoadError(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentBook, selectedSiman, reloadNonce, curatedFallback]);

  const formatHebrew = useCallback(
    (text: string) => (showNikud ? text : stripNikud(text)),
    [showNikud]
  );

  // Side column commentaries (Magen Avraham / Shach / Be'er Hetev / fallback)
  const sideCommentaries = useMemo(() => {
    const matched = commentaries.filter((c) => SIDE_COMMENTATOR_MATCH.test(c.collectorEn));
    if (matched.length > 0) return matched;
    return curatedFallback.leftColSentences.map((s, idx) => ({
      id: `cur-side-${idx}`,
      ref: `fallback-side-${idx}`,
      seif: idx + 1,
      collectorEn: 'Magen Avraham / Shach',
      collectorHe: currentBook.id.includes('Orach') ? 'מגן אברהם' : 'ש״ך',
      hebrewText: s.hebrew || s.hebrewText || '',
      englishText: '',
    }));
  }, [commentaries, curatedFallback, currentBook.id]);

  const sideTitleHe = currentBook.id.includes('Orach')
    ? 'מגן אברהם'
    : currentBook.id.includes('Yoreh') || currentBook.id.includes('Choshen')
      ? 'ש״ך'
      : 'חלקת מחוקק / מגן אברהם';

  // Middle tier commentaries (Taz / Mishnah Berurah / etc.)
  const middleAvailableOptions = useMemo(() => {
    const withData = MIDDLE_OPTIONS.filter((opt) =>
      commentaries.some((cm) => opt.match.test(cm.collectorEn))
    );
    return withData.length > 0 ? withData : MIDDLE_OPTIONS.slice(0, 3);
  }, [commentaries]);

  const activeMiddleMeta = useMemo(
    () =>
      middleAvailableOptions.find((o) => o.id === middleCommId) ||
      middleAvailableOptions[0] ||
      MIDDLE_OPTIONS[0],
    [middleAvailableOptions, middleCommId]
  );

  const middleCommentaries = useMemo(() => {
    const matched = commentaries.filter((c) => activeMiddleMeta.match.test(c.collectorEn));
    if (matched.length > 0) return matched;
    if (commentaries.length > 0) return [];
    return curatedFallback.rightColSentences.map((s, idx) => ({
      id: `cur-mid-${idx}`,
      ref: `fallback-mid-${idx}`,
      seif: idx + 1,
      collectorEn: activeMiddleMeta.labelKa,
      collectorHe: activeMiddleMeta.labelHe,
      hebrewText: s.hebrew || s.hebrewText || '',
      englishText: '',
    }));
  }, [commentaries, activeMiddleMeta, curatedFallback]);

  // Bottom tier commentaries (Be'er HaGolah / Biur HaGra / etc.)
  const bottomAvailableOptions = useMemo(() => {
    const withData = BOTTOM_OPTIONS.filter(
      (opt) => opt.id !== 'shulchan-other' && commentaries.some((cm) => opt.match.test(cm.collectorEn))
    );
    return withData.length > 0 ? withData : BOTTOM_OPTIONS.slice(0, 4);
  }, [commentaries]);

  const activeBottomMeta = useMemo(
    () =>
      bottomAvailableOptions.find((o) => o.id === bottomCommId) ||
      bottomAvailableOptions[0] ||
      BOTTOM_OPTIONS[0],
    [bottomAvailableOptions, bottomCommId]
  );

  const bottomCommentaries = useMemo(() => {
    const matched = commentaries.filter((c) => activeBottomMeta.match.test(c.collectorEn));
    if (matched.length > 0) return matched;
    if (commentaries.length > 0) return [];
    return curatedFallback.centerTopSentences.map((s, idx) => ({
      id: `cur-bot-${idx}`,
      ref: `fallback-bot-${idx}`,
      seif: idx + 1,
      collectorEn: activeBottomMeta.labelKa,
      collectorHe: activeBottomMeta.labelHe,
      hebrewText: s.hebrew || s.hebrewText || '',
      englishText: '',
    }));
  }, [commentaries, activeBottomMeta, curatedFallback]);

  // Right sidebar commentator chips & filtered list
  const sidebarFilters = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    commentaries.forEach((c) => {
      const key = c.collectorEn;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { label: c.collectorHe || c.collectorEn, count: 1 });
    });
    return [
      { id: 'all', label: `ყველა (${commentaries.length})` },
      ...Array.from(counts.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 12)
        .map(([id, meta]) => ({ id, label: `${meta.label} (${meta.count})` })),
    ];
  }, [commentaries]);

  const filteredSidebarCommentaries = useMemo(() => {
    const byCollector =
      activeCommentFilter === 'all'
        ? commentaries
        : commentaries.filter((c) => c.collectorEn === activeCommentFilter);
    const forSeif = byCollector.filter((c) => c.seif === selectedSeif);
    return forSeif.length > 0 ? forSeif : byCollector;
  }, [commentaries, activeCommentFilter, selectedSeif]);

  useEffect(() => {
    const primaryHe = seifim
      .map((s) => `${s.seif}. ${(s.hebrewText || '').trim()}`)
      .filter((t) => t.length > 3)
      .join(' ');
    const activeEntry = seifim.find((s) => s.seif === selectedSeif);
    const marginalia: Array<{ category: 'Commentary'; label?: string; textHe: string }> = [];
    for (const c of sideCommentaries.slice(0, 18)) {
      if (c.hebrewText?.trim()) {
        marginalia.push({
          category: 'Commentary',
          label: `${c.collectorHe || sideTitleHe} ס׳ ${c.seif}`,
          textHe: c.hebrewText.trim(),
        });
      }
    }
    for (const c of middleCommentaries.slice(0, 18)) {
      if (c.hebrewText?.trim()) {
        marginalia.push({
          category: 'Commentary',
          label: `${c.collectorHe || activeMiddleMeta.labelHe} ס׳ ${c.seif}`,
          textHe: c.hebrewText.trim(),
        });
      }
    }
    for (const c of bottomCommentaries.slice(0, 12)) {
      if (c.hebrewText?.trim()) {
        marginalia.push({
          category: 'Commentary',
          label: `${c.collectorHe || activeBottomMeta.labelHe} ס׳ ${c.seif}`,
          textHe: c.hebrewText.trim(),
        });
      }
    }
    publishChavrutaContext({
      realmId: 'shulchan-aruch',
      folioLabel: `${currentBook.nameKa} ${selectedSiman}:${selectedSeif}`,
      tractateId: currentBook.id,
      dafId: `${selectedSiman}:${selectedSeif}`,
      tractateNameHe: currentBook.nameHe,
      tractateNameKa: currentBook.nameKa,
      dafMarkHe: `סימן ${numberToHebrewGematria(selectedSiman)}:${numberToHebrewGematria(selectedSeif)}`,
      activeSection: activeMiddleMeta.labelHe,
      selectedLineTextHe: (activeEntry?.hebrewText || '').trim() || undefined,
      gemaraTextHe: primaryHe || undefined,
      marginalia,
    });
    dispatchActiveSacredRef({
      realmId: 'shulchan-aruch',
      ref: `${currentBook.sefariaRef}.${selectedSiman}`,
      titleKa: `${currentBook.nameKa} ${selectedSiman}:${selectedSeif}`,
      titleHe: currentBook.nameHe,
      sourceKindLabelKa: 'სეფარია · შულხან არუხი',
    });
  }, [
    seifim,
    selectedSeif,
    selectedSiman,
    currentBook.id,
    currentBook.nameHe,
    currentBook.nameKa,
    sideCommentaries,
    sideTitleHe,
    middleCommentaries,
    activeMiddleMeta.labelHe,
    bottomCommentaries,
    activeBottomMeta.labelHe,
  ]);

  const handleTranslateKey = useCallback(
    async (key: string, hebrewText: string, englishText?: string) => {
      if (translationsKa[key] || translatingKey === key) return;
      setTranslatingKey(key);
      try {
        const ka = await translateToGeorgianLive(
          englishText && englishText.trim().length > 4 ? englishText : hebrewText,
          englishText && englishText.trim().length > 4 ? 'en' : 'iw'
        );
        if (ka && ka.trim()) {
          setTranslationsKa((prev) => ({ ...prev, [key]: ka.trim() }));
        }
      } catch {
        // leave empty on error
      } finally {
        setTranslatingKey((prev) => (prev === key ? null : prev));
      }
    },
    [translationsKa, translatingKey]
  );

  // When user toggles Georgian inline, translate first visible se'ifim lazily
  useEffect(() => {
    if (!showGeorgian) return;
    const targets = seifim.slice(0, 4);
    targets.forEach((s) => {
      const key = `seif:${s.ref}`;
      if (!translationsKa[key]) {
        void handleTranslateKey(key, s.hebrewText, s.englishText);
      }
    });
  }, [showGeorgian, seifim, translationsKa, handleTranslateKey]);

  const emitSelection = useCallback(
    (seif: SASeifItem, el: HTMLElement | null) => {
      setSelectedSeif(seif.seif);
      setFocusedCommentKey(null);
      const rect =
        el?.getBoundingClientRect() || new DOMRect(0, 0, 0, 0);
      const sentence: TalmudSentence = {
        id: `sa-${currentBook.id}-${selectedSiman}-${seif.seif}`,
        source: 'gemara',
        dibburHamatchil: `סעיף ${numberToHebrewGematria(seif.seif)}`,
        hebrew: seif.hebrewText,
        hebrewText: seif.hebrewText,
        translationKa: translationsKa[`seif:${seif.ref}`] || '',
        explanationKa: `${currentBook.nameKa} — სიმანი ${selectedSiman}, სეიფი ${seif.seif}`,
      };
      onSelectWordOrSentence(seif.hebrewText.split(/\s+/)[0] || '', sentence, rect, 'sentence-ka');
    },
    [currentBook, selectedSiman, translationsKa, onSelectWordOrSentence]
  );

  const handleZoneTouchStart = (zone: SAZoneKey) => (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStateRef.current = {
        zone,
        dist: Math.hypot(dx, dy),
        startZoom: zoneZoom[zone],
      };
    }
  };

  const handleZoneTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStateRef.current && pinchStateRef.current.dist > 12) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const ratio = Math.hypot(dx, dy) / pinchStateRef.current.dist;
      const z = pinchStateRef.current.zone;
      setZoneZoom((prev) => ({
        ...prev,
        [z]: Math.max(0.65, Math.min(2.4, Number((pinchStateRef.current!.startZoom * ratio).toFixed(2)))),
      }));
    }
  };

  const handleZoneTouchEnd = () => {
    pinchStateRef.current = null;
  };

  const renderZoneZoomBar = (zone: SAZoneKey) => {
    const pct = Math.round(zoneZoom[zone] * 100);
    const isZoneFs = fullscreenZone === zone;
    return (
      <div
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-0.5 rounded-md border border-black/15 bg-white/85 px-1 py-0.5 font-sans text-[9.5px] font-bold text-neutral-700 shrink-0 select-none"
      >
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => adjustZoneZoom(zone, -0.15)}
          className="px-1 leading-none hover:text-black cursor-pointer"
          title="დაპატარავება"
          aria-label="დაპატარავება"
        >
          −
        </button>
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => resetZoneZoom(zone)}
          className="px-0.5 tabular-nums leading-none hover:text-black cursor-pointer"
          title="100%-ზე დაბრუნება"
        >
          {pct}%
        </button>
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          onClick={() => adjustZoneZoom(zone, 0.15)}
          className="px-1 leading-none hover:text-black cursor-pointer"
          title="გადიდება"
          aria-label="გადიდება"
        >
          +
        </button>
        <span className="w-px h-2.5 bg-black/15 mx-0.5" aria-hidden="true" />
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          data-zone-fullscreen-btn={zone}
          aria-pressed={isZoneFs}
          onClick={() => setFullscreenZone((prev) => (prev === zone ? null : zone))}
          className="px-0.5 leading-none hover:text-black cursor-pointer inline-flex items-center justify-center"
          title={isZoneFs ? 'სექციის ჩაკეცვა' : 'სექციის მთლიან ეკრანზე გაშლა'}
          aria-label={isZoneFs ? 'სექციის ჩაკეცვა' : 'სექციის მთლიან ეკრანზე გაშლა'}
        >
          {isZoneFs ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>
    );
  };

  // Reusable Live Sefaria Commentaries Panel (exact parity with TorahDafInterface)
  const renderCommentariesContent = () => (
    <div className="flex flex-col h-full gap-3">
      <div
        className={`flex items-center justify-between gap-2 pb-2.5 border-b ${
          isDark ? 'border-[#D4A44A]/22' : 'border-[#C89B3C]/45'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MessageSquareText
              className={`w-4 h-4 shrink-0 ${isDark ? 'text-[#DFC27C]' : 'text-[#9A6D14]'}`}
            />
            <h3 className="text-sm font-black truncate">
              ნოსე ქელიმ · Sefaria ({shortBookNameKa(currentBook)} {selectedSiman}:{selectedSeif})
            </h3>
          </div>
          <p className="text-[11px] opacity-75 mt-0.5">
            <span dir="rtl" className="font-serif font-bold">
              {currentBook.nameHe} {numberToHebrewGematria(selectedSiman)}:
              {numberToHebrewGematria(selectedSeif)}
            </span>{' '}
            · {commentaries.length} წყარო
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => setIsCommentsFullscreen((prev) => !prev)}
            className={`p-2 rounded-xl border cursor-pointer transition-all ${
              isCommentsFullscreen
                ? isDark
                  ? 'bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80'
                  : 'bg-gradient-to-b from-[#2A2D36] to-[#16181E] text-[#DFC27C] border-[#C89B3C]'
                : isDark
                  ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#DFC27C] hover:bg-[#2A2D36]'
                  : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22] hover:bg-[#EFECE5]'
            }`}
            title={isCommentsFullscreen ? 'მთელი ეკრანიდან გამოსვლა' : 'მთელ ეკრანზე გაშლა'}
            aria-label={isCommentsFullscreen ? 'მთელი ეკრანიდან გამოსვლა' : 'მთელ ეკრანზე გაშლა'}
          >
            {isCommentsFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            data-testid="sa-comments-close-btn"
            onClick={() => {
              if (isCommentsFullscreen || mobileCommentsOpen) {
                setIsCommentsFullscreen(false);
                setMobileCommentsOpen(false);
              } else {
                setDesktopCommentsHidden(true);
              }
            }}
            className={`p-2 rounded-xl border cursor-pointer transition-colors ${
              isDark
                ? 'bg-[#1C1E25] border-[#D4A44A]/35 text-[#F4F1EA] hover:bg-[#2A2D36]'
                : 'bg-[#FAF8F4] border-[#C89B3C]/65 text-[#1A1C22] hover:bg-[#EFECE5]'
            }`}
            title="კომენტარების დახურვა (Escape)"
            aria-label="კომენტარების დახურვა"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {sidebarFilters.map((f) => {
          const active = activeCommentFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onClick={() => setActiveCommentFilter(f.id)}
              className={`px-2.5 py-1.5 rounded-full text-[11px] font-extrabold border whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? isDark
                    ? 'bg-gradient-to-b from-[#DFC27C] to-[#B88624] text-[#111215] border-[#F5E0A3]'
                    : 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                  : isDark
                    ? 'bg-[#1C1E25] border-[#D4A44A]/25 text-[#E8E2D5] hover:bg-[#2A2D36]'
                    : 'bg-white/90 border-[#C89B3C]/45 text-[#1A1C22] hover:bg-[#EFECE5]'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Comment list */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pr-1">
        {isLoading ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs opacity-75">
            <Loader2 className="w-5 h-5 animate-spin text-[#D4A44A]" />
            <span>იტვირთება ნოსე ქელიმ…</span>
          </div>
        ) : filteredSidebarCommentaries.length === 0 ? (
          <div className="py-10 text-center text-xs opacity-70">
            ამ სიმანზე Sefaria-ს დამატებითი კომენტარები ვერ მოიძებნა.
          </div>
        ) : (
          filteredSidebarCommentaries.map((c) => {
            const kaText = translationsKa[c.id];
            const isTranslating = translatingKey === c.id;
            const isFocused = focusedCommentKey === c.id;
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-3 transition-colors ${
                  isFocused
                    ? isDark
                      ? 'bg-[#2A2315] border-[#DFC27C]/70'
                      : 'bg-[#FDF4DC] border-[#C89B3C]'
                    : isDark
                      ? 'bg-[#16181F]/90 border-[#D4A44A]/22'
                      : 'bg-[#FAF8F4] border-[#C89B3C]/45'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="min-w-0">
                    <div className={`text-xs font-black truncate ${isDark ? 'text-[#DFC27C]' : 'text-[#8B6216]'}`}>
                      {c.collectorHe}
                    </div>
                    <div className="text-[10.5px] opacity-65 truncate">
                      {c.collectorEn} · სეიფი {c.seif}
                    </div>
                  </div>
                </div>
                <p
                  dir="rtl"
                  className={`font-serif text-sm leading-relaxed text-justify ${
                    isDark ? 'text-[#F4F1EA]' : 'text-[#181818]'
                  }`}
                >
                  {formatHebrew(c.hebrewText)}
                </p>
                {kaText ? (
                  <p
                    className={`mt-2 pt-2 border-t text-xs leading-relaxed ${
                      isDark ? 'border-[#D4A44A]/18 text-[#E8E2D5]' : 'border-black/10 text-[#222222]'
                    }`}
                  >
                    {kaText}
                  </p>
                ) : (
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    disabled={isTranslating}
                    onClick={() => void handleTranslateKey(c.id, c.hebrewText, c.englishText)}
                    className={`mt-2 px-2.5 py-1 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#1C1E25] border-[#D4A44A]/30 text-[#DFC27C] hover:bg-[#2A2D36]'
                        : 'bg-white border-[#C89B3C]/50 text-[#6F4E10] hover:bg-amber-50'
                    }`}
                  >
                    {isTranslating ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    <span>{isTranslating ? 'ითარგმნება…' : 'ქართულად თარგმნა'}</span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const fontScaleFactor = Math.max(0.85, Math.min(1.25, (dafFontSizeScale || 100) / 100));

  return (
    <div
      data-crystal-dark={isDark ? 'true' : 'false'}
      data-shulchan-aruch-interface="true"
      className={`${
        externalFullViewport
          ? 'w-full max-w-none mx-0 px-0 pt-0 pb-0'
          : 'w-full max-w-[1440px] mx-auto px-1.5 sm:px-3 pt-1 pb-2'
      } ${isDark ? 'text-[#F4F1EA]' : 'text-[#1A1C22]'}`}
    >
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 items-start ${
          externalFullViewport ? 'gap-0' : 'gap-3'
        }`}
      >
        {/* LEFT / MAIN: AUTHENTIC PRINTED SHULCHAN ARUCH FOLIO */}
        <div
          className={
            externalFullViewport || desktopCommentsHidden
              ? 'lg:col-span-12 space-y-0'
              : 'lg:col-span-7 xl:col-span-8 space-y-2.5'
          }
        >
          {loadError ? (
            <div
              data-crystal-dark={isDark ? 'true' : 'false'}
              className={`${isDark ? 'dark ' : ''}crystal-window-shell rounded-2xl p-6 text-center space-y-3`}
            >
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div className="text-sm font-black">{loadError}</div>
              <button
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="px-4 py-2 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 cursor-pointer bg-gradient-to-b from-[#C69E4B] to-[#B88624] text-[#111215] border-[#DFC27C]/80"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ხელახლა ჩატვირთვა</span>
              </button>
            </div>
          ) : (
            <article
              aria-label="შულხან არუხის კლასიკური ფურცელი"
              style={{
                background:
                  'linear-gradient(90deg, #E8E3D8 0%, #F8F5EE 3.5%, #FCFBF7 9%, #FFFFFF 55%, #FCFBF7 94%, #EFEAE0 100%)',
                fontFamily:
                  "'Frank Ruhl Libre', 'SBL Hebrew', 'Ezra SIL', 'David', 'Times New Roman', serif",
                touchAction: 'pan-y',
              }}
              className={`flex flex-col text-[#111111] overflow-hidden ${
                fullscreenZone
                  ? 'fixed inset-0 z-[295] h-[100dvh] min-h-[100dvh] max-h-none rounded-none border-0 shadow-none px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5'
                  : externalFullViewport
                    ? 'relative h-[100dvh] min-h-[100dvh] max-h-none rounded-none border-0 shadow-none px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5'
                    : 'relative h-[var(--sacred-folio-h-mobile,calc(100dvh-190px))] sm:h-[var(--sacred-folio-h-desktop,calc(100dvh-208px))] min-h-[420px] sm:min-h-[460px] max-h-none transition-[height] duration-300 ease-out rounded-xl border border-[#D8D0C1] shadow-[0_14px_38px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.95)] px-2.5 py-2 sm:px-4 sm:py-3'
              }`}
            >
              {/* 1) RUNNING BOOK MARGIN HEADER — clean parity with TorahDafInterface */}
              <header className="shrink-0 flex items-center justify-between gap-2 pb-1 mb-1.5 border-b border-black/15 select-none">
                <div className="flex items-center gap-1 min-w-0 font-sans">
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => {
                      setSelectedSiman((s) => Math.max(1, s - 1));
                      setSelectedSeif(1);
                    }}
                    disabled={selectedSiman <= 1}
                    className="p-0.5 rounded border border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100 disabled:opacity-35 cursor-pointer"
                    title="წინა სიმანი"
                    aria-label="წინა სიმანი"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] sm:text-xs font-serif font-semibold text-neutral-800 tabular-nums px-0.5">
                    {selectedSiman}
                  </span>
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => {
                      setSelectedSiman((s) => Math.min(currentBook.chaptersCount, s + 1));
                      setSelectedSeif(1);
                    }}
                    disabled={selectedSiman >= currentBook.chaptersCount}
                    className="p-0.5 rounded border border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100 disabled:opacity-35 cursor-pointer"
                    title="შემდეგი სიმანი"
                    aria-label="შემდეგი სიმანი"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <div className="hidden md:flex items-center gap-0.5 ml-1">
                    {SHULCHAN_ARUCH_BOOKS.map((b) => {
                      const active = b.id === currentBook.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setSelectedBookId(b.id);
                            setSelectedSiman(1);
                            setSelectedSeif(1);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                              : 'bg-white/80 text-neutral-700 border-black/15 hover:bg-amber-50'
                          }`}
                        >
                          {shortBookNameHe(b)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  dir="rtl"
                  className="flex items-baseline gap-2 sm:gap-3 text-xs sm:text-sm font-bold text-[#141414] tracking-wide truncate"
                >
                  <span>שולחן ערוך</span>
                  <span>{shortBookNameHe(currentBook)}</span>
                  <span>סימן {numberToHebrewGematria(selectedSiman)}</span>
                </div>

                <div className="flex items-center gap-1 font-sans shrink-0">
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => setShowNikud((v) => !v)}
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer transition-colors ${
                      showNikud
                        ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                        : 'bg-white/85 text-neutral-700 border-black/15 hover:bg-neutral-100'
                    }`}
                    title="ნიკუდის ჩართვა / გამორთვა"
                  >
                    ניקוד
                  </button>
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => setShowGeorgian((v) => !v)}
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer transition-colors ${
                      showGeorgian
                        ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                        : 'bg-white/85 text-neutral-700 border-black/15 hover:bg-neutral-100'
                    }`}
                    title="ქართული თარგმანი"
                  >
                    ქარ.
                  </button>
                  {desktopCommentsHidden && !externalFullViewport && (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => setDesktopCommentsHidden(false)}
                      className="hidden lg:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                      title="კომენტარების გახსნა"
                    >
                      <MessageSquareText className="w-3 h-3" />
                      <span>ნოსე ქელიმ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    onClick={() => setMobileCommentsOpen(true)}
                    className="lg:hidden inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-bold border border-black/15 bg-white/85 text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                    title="კომენტარები"
                  >
                    <MessageSquareText className="w-3 h-3" />
                  </button>
                  {fullscreenZone ? (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => setFullscreenZone(null)}
                      className="p-1 rounded-md border border-black/20 bg-white/85 text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                      title="სექციის მთელი ეკრანიდან გამოსვლა"
                      aria-label="სექციის მთელი ეკრანიდან გამოსვლა"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    externalFullViewport &&
                    onExternalToggleFullViewport && (
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={onExternalToggleFullViewport}
                        className="p-1 rounded-md border border-black/20 bg-white/85 text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                        title="მთელი ეკრანიდან გამოსვლა"
                        aria-label="მთელი ეკრანიდან გამოსვლა"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </header>

              {/* Mobile book switcher row */}
              <div className="flex md:hidden items-center gap-1 overflow-x-auto no-scrollbar pb-1 mb-1 border-b border-black/10 shrink-0 font-sans">
                {SHULCHAN_ARUCH_BOOKS.map((b) => {
                  const active = b.id === currentBook.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        setSelectedBookId(b.id);
                        setSelectedSiman(1);
                        setSelectedSeif(1);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                          : 'bg-white/80 text-neutral-700 border-black/15'
                      }`}
                    >
                      {shortBookNameHe(b)}
                    </button>
                  );
                })}
              </div>

              {/* 2) UPPER TIER (~44%): LEFT MAGEN AVRAHAM/SHACH + RIGHT SHULCHAN ARUCH CORE */}
              {(!fullscreenZone || fullscreenZone === 'side' || fullscreenZone === 'shulchan') && (
                <div
                  className={`${
                    fullscreenZone
                      ? 'flex-1 grid-cols-1'
                      : 'flex-[44] grid-cols-[31%_1fr] sm:grid-cols-[29%_1fr]'
                  } min-h-0 grid gap-2 sm:gap-3 overflow-hidden`}
                >
                  {/* LEFT COLUMN: MAGEN AVRAHAM / SHACH */}
                  {(!fullscreenZone || fullscreenZone === 'side') && (
                    <section
                      dir="rtl"
                      aria-label={sideTitleHe}
                      onTouchStart={handleZoneTouchStart('side')}
                      onTouchMove={handleZoneTouchMove}
                      onTouchEnd={handleZoneTouchEnd}
                      className={`h-full min-h-0 min-w-0 flex flex-col overflow-hidden ${
                        fullscreenZone === 'side' ? '' : 'border-r border-black/15 pr-1.5 sm:pr-2.5'
                      }`}
                    >
                      <div className="shrink-0 flex items-center justify-between gap-1 pb-0.5 mb-1 border-b border-black/10">
                        <span className="text-[10px] sm:text-[11px] font-bold tracking-wider text-neutral-800 truncate">
                          {sideTitleHe}
                        </span>
                        {renderZoneZoomBar('side')}
                      </div>
                      <div
                        ref={(el) => {
                          zoneRefs.current.side = el;
                        }}
                        style={{
                          fontSize: `${Math.max(8.5, Math.round(10.5 * zoneZoom.side * fontScaleFactor))}px`,
                          lineHeight: 1.46,
                          touchAction: 'pan-y',
                        }}
                        className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5 text-justify text-[#1b1b1b] break-words"
                      >
                        {isLoading ? (
                          <span className="text-[10px] font-sans text-neutral-500">იტვირთება…</span>
                        ) : (
                          sideCommentaries.map((c) => {
                            const { dh, body } = splitDibburHaMatchil(c.hebrewText);
                            const isSameSeif = c.seif === selectedSeif;
                            const isFocused = focusedCommentKey === c.id;
                            return (
                              <span
                                key={c.id}
                                data-sa-seif={c.seif}
                                onClick={() => {
                                  setSelectedSeif(c.seif);
                                  setFocusedCommentKey(c.id);
                                }}
                                className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                  isFocused
                                    ? 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                    : isSameSeif
                                      ? 'bg-[#E4CFA3]/55 text-black'
                                      : 'hover:bg-[#E4CFA3]/35'
                                }`}
                              >
                                <sup className="font-bold text-[0.76em] text-neutral-700 ml-0.5">
                                  ({numberToHebrewGematria(c.seif)})
                                </sup>
                                {dh && <strong className="font-black text-black">{dh} </strong>}
                                <span>{formatHebrew(body)}</span>{' '}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </section>
                  )}

                  {/* RIGHT COLUMN: MAIN SHULCHAN ARUCH & RAMA TEXT */}
                  {(!fullscreenZone || fullscreenZone === 'shulchan') && (
                    <section
                      dir="rtl"
                      aria-label="שולחן ערוך · מחבר ורמ״א"
                      onTouchStart={handleZoneTouchStart('shulchan')}
                      onTouchMove={handleZoneTouchMove}
                      onTouchEnd={handleZoneTouchEnd}
                      className="h-full min-h-0 min-w-0 flex flex-col overflow-hidden"
                    >
                      <div className="shrink-0 flex items-center justify-between gap-1 pb-0.5 mb-1 border-b border-black/10">
                        <span className="text-[10px] sm:text-[11px] font-bold tracking-wider text-neutral-800 truncate">
                          שולחן ערוך · מחבר ורמ״א
                        </span>
                        {renderZoneZoomBar('shulchan')}
                      </div>
                      <div
                        ref={(el) => {
                          zoneRefs.current.shulchan = el;
                        }}
                        style={{
                          fontSize: `${Math.max(12.5, Math.round(16.5 * zoneZoom.shulchan * fontScaleFactor))}px`,
                          lineHeight: 1.54,
                          touchAction: 'pan-y',
                        }}
                        className="flex-1 min-h-0 overflow-y-auto overscroll-contain pl-0.5 text-justify font-medium text-[#0c0c0c] select-text space-y-1.5"
                      >
                        {isLoading ? (
                          <div className="py-10 flex items-center justify-center gap-2 text-xs font-sans text-neutral-500">
                            <Loader2 className="w-4 h-4 animate-spin text-[#B5842B]" />
                            <span>იტვირთება შულხან არუხი Sefaria-დან…</span>
                          </div>
                        ) : (
                          seifim.map((s) => {
                            const isSelected = s.seif === selectedSeif;
                            const parts = splitRamaGlosses(formatHebrew(s.hebrewText));
                            const ka = translationsKa[`seif:${s.ref}`];
                            return (
                              <div
                                key={s.ref}
                                data-sa-seif={s.seif}
                                onClick={(e) => emitSelection(s, e.currentTarget)}
                                className={`cursor-pointer transition-colors rounded px-1 py-0.5 ${
                                  isSelected
                                    ? 'bg-[#D4B46A]/45 text-black ring-1 ring-[#986F1D]/50'
                                    : 'hover:bg-[#E4CFA3]/35'
                                }`}
                              >
                                <span className="inline-block text-[0.65em] font-black text-neutral-800 align-baseline ml-1 select-none">
                                  {numberToHebrewGematria(s.seif)}.
                                </span>
                                {parts.map((p, idx) =>
                                  p.isRama ? (
                                    <span key={idx} className="text-[0.92em] text-[#2a2216] font-normal">
                                      {' '}
                                      {p.text}
                                    </span>
                                  ) : (
                                    <span key={idx}>{p.text}</span>
                                  )
                                )}
                                {showGeorgian && ka && (
                                  <div
                                    dir="ltr"
                                    className="mt-1 pt-1 border-t border-black/10 font-sans text-[11.5px] leading-snug text-[#2A2218]"
                                  >
                                    {ka}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* 3) MIDDLE TIER (~31%): TAZ / MISHNAH BERURAH / SWITCHABLE — 2-COLUMN RTL */}
              {(!fullscreenZone || fullscreenZone === 'middle') && (
                <section
                  dir="rtl"
                  aria-label={activeMiddleMeta.labelHe}
                  onTouchStart={handleZoneTouchStart('middle')}
                  onTouchMove={handleZoneTouchMove}
                  onTouchEnd={handleZoneTouchEnd}
                  className={`${
                    fullscreenZone === 'middle'
                      ? 'flex-1 mt-0 pt-0.5 border-t-0'
                      : 'flex-[31] mt-2 pt-1.5 border-t border-black/25'
                  } min-h-0 flex flex-col overflow-hidden`}
                >
                  <div className="shrink-0 flex items-center justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-[10.5px] sm:text-xs font-black tracking-wider text-[#111111] whitespace-nowrap">
                        {activeMiddleMeta.labelHe}
                      </h3>
                      <div dir="ltr" className="flex items-center gap-0.5 overflow-x-auto no-scrollbar font-sans">
                        {middleAvailableOptions.map((opt) => {
                          const active = opt.id === activeMiddleMeta.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              onClick={() => setMiddleCommId(opt.id)}
                              className={`px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                                  : 'bg-white/80 text-neutral-700 border-black/15 hover:bg-amber-50'
                              }`}
                            >
                              {opt.labelHe}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {renderZoneZoomBar('middle')}
                  </div>

                  {isLoading ? (
                    <div className="flex-1 flex items-center justify-center gap-1.5 text-xs font-sans text-neutral-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>იტვირთება {activeMiddleMeta.labelKa}…</span>
                    </div>
                  ) : middleCommentaries.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-[11px] font-sans text-neutral-500">
                      ამ სიმანზე {activeMiddleMeta.labelKa} არ მოიძებნა.
                    </div>
                  ) : (
                    <div
                      ref={(el) => {
                        zoneRefs.current.middle = el;
                      }}
                      style={{ touchAction: 'pan-y' }}
                      className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5"
                    >
                      <div
                        style={{
                          fontSize: `${Math.max(8.5, Math.round(10.6 * zoneZoom.middle * fontScaleFactor))}px`,
                          lineHeight: 1.48,
                        }}
                        className="columns-2 gap-2.5 sm:gap-4 text-justify text-[#181818]"
                      >
                        {middleCommentaries.map((c) => {
                          const { dh, body } = splitDibburHaMatchil(c.hebrewText);
                          const isSameSeif = c.seif === selectedSeif;
                          const isFocused = focusedCommentKey === c.id;
                          return (
                            <span
                              key={c.id}
                              data-sa-seif={c.seif}
                              onClick={() => {
                                setSelectedSeif(c.seif);
                                setFocusedCommentKey(c.id);
                              }}
                              className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                isFocused
                                  ? 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                  : isSameSeif
                                    ? 'bg-[#E4CFA3]/55 text-black'
                                    : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <span className="font-bold text-neutral-800 ml-0.5">
                                ({numberToHebrewGematria(c.seif)})
                              </span>{' '}
                              {dh && <strong className="font-black text-black">{dh} </strong>}
                              <span>{formatHebrew(body)}</span>{' '}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 4) LOWER TIER (~25%): BE'ER HAGOLAH / BIUR HAGRA / SWITCHABLE — 2-COLUMN RTL */}
              {(!fullscreenZone || fullscreenZone === 'bottom') && (
                <section
                  dir="rtl"
                  aria-label={activeBottomMeta.labelHe}
                  onTouchStart={handleZoneTouchStart('bottom')}
                  onTouchMove={handleZoneTouchMove}
                  onTouchEnd={handleZoneTouchEnd}
                  className={`${
                    fullscreenZone === 'bottom'
                      ? 'flex-1 mt-0 pt-0.5 border-t-0'
                      : 'flex-[25] mt-2 pt-1.5 border-t border-black/25'
                  } min-h-0 flex flex-col overflow-hidden`}
                >
                  <div className="shrink-0 flex items-center justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-[10.5px] sm:text-xs font-black tracking-wider text-[#111111] whitespace-nowrap">
                        {activeBottomMeta.labelHe}
                      </h3>
                      <div dir="ltr" className="flex items-center gap-0.5 overflow-x-auto no-scrollbar font-sans">
                        {bottomAvailableOptions.map((opt) => {
                          const active = opt.id === activeBottomMeta.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-raw-btn="true"
                              data-flat-btn="true"
                              onClick={() => setBottomCommId(opt.id)}
                              className={`px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#1A1C22] text-[#DFC27C] border-[#1A1C22]'
                                  : 'bg-white/80 text-neutral-700 border-black/15 hover:bg-amber-50'
                              }`}
                            >
                              {opt.labelHe}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {renderZoneZoomBar('bottom')}
                  </div>

                  {isLoading ? (
                    <div className="flex-1 flex items-center justify-center gap-1.5 text-xs font-sans text-neutral-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>იტვირთება {activeBottomMeta.labelKa}…</span>
                    </div>
                  ) : bottomCommentaries.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-[11px] font-sans text-neutral-500">
                      ამ სიმანზე {activeBottomMeta.labelKa} არ მოიძებნა.
                    </div>
                  ) : (
                    <div
                      ref={(el) => {
                        zoneRefs.current.bottom = el;
                      }}
                      style={{ touchAction: 'pan-y' }}
                      className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5"
                    >
                      <div
                        style={{
                          fontSize: `${Math.max(8, Math.round(9.8 * zoneZoom.bottom * fontScaleFactor))}px`,
                          lineHeight: 1.44,
                        }}
                        className="columns-2 gap-2.5 sm:gap-4 text-justify text-[#202020]"
                      >
                        {bottomCommentaries.map((c) => {
                          const { dh, body } = splitDibburHaMatchil(c.hebrewText);
                          const isSameSeif = c.seif === selectedSeif;
                          const isFocused = focusedCommentKey === c.id;
                          return (
                            <span
                              key={c.id}
                              data-sa-seif={c.seif}
                              onClick={() => {
                                setSelectedSeif(c.seif);
                                setFocusedCommentKey(c.id);
                              }}
                              className={`cursor-pointer transition-colors rounded-xs px-0.5 ${
                                isFocused
                                  ? 'bg-[#D4B46A]/65 text-black ring-1 ring-[#986F1D]/60'
                                  : isSameSeif
                                    ? 'bg-[#E4CFA3]/55 text-black'
                                    : 'hover:bg-[#E4CFA3]/35'
                              }`}
                            >
                              <span className="font-bold text-neutral-800 ml-0.5">
                                ({numberToHebrewGematria(c.seif)})
                              </span>{' '}
                              {dh && <strong className="font-black text-black">{dh} </strong>}
                              <span>{formatHebrew(body)}</span>{' '}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </article>
          )}
        </div>

        {/* RIGHT (DESKTOP STICKY / FULLSCREEN): LIVE SEFARIA COMMENTARIES PANEL */}
        <aside
          data-crystal-dark={isDark ? 'true' : 'false'}
          className={`${
            isCommentsFullscreen
              ? 'fixed inset-0 z-[325] block h-[100dvh] w-full rounded-none p-4 sm:p-5'
              : externalFullViewport || desktopCommentsHidden
                ? 'hidden'
                : 'hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-2 h-[var(--sacred-folio-h-mobile,calc(100dvh-190px))] sm:h-[var(--sacred-folio-h-desktop,calc(100dvh-208px))] min-h-[420px] sm:min-h-[460px] max-h-none transition-[height] duration-300 ease-out rounded-2xl p-3.5'
          } ${isDark ? 'dark ' : ''}crystal-window-shell overflow-hidden`}
        >
          {renderCommentariesContent()}
        </aside>
      </div>

      {/* MOBILE COMMENTARIES DRAWER */}
      <AnimatePresence>
        {mobileCommentsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[320] lg:hidden bg-black/65 backdrop-blur-sm flex items-end"
            onClick={() => setMobileCommentsOpen(false)}
          >
            <motion.div
              data-crystal-dark={isDark ? 'true' : 'false'}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className={`${
                isDark ? 'dark ' : ''
              }crystal-window-shell w-full h-[84dvh] rounded-t-3xl p-4 flex flex-col overflow-hidden`}
            >
              <div className="flex-1 min-h-0 overflow-hidden">{renderCommentariesContent()}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
