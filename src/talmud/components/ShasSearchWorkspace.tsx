// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Compass,
  Eye,
  History,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DafPageData } from '../types/talmud';
import type {
  ShasContextPreviewPayload,
  ShasJumpOptions,
  ShasMatchMode,
  ShasSearchHistoryEntry,
  ShasSearchResponse,
  ShasSearchResultItem,
  ShasSectionFilter,
} from '../types/shasSearch';
import { SEDARIM, TRACTATES, toHebrewDafNumber } from '../data/tractates';
import { CURATED_DAPIM } from '../data/curatedDapim';
import { getBackendUrl, sanitizeGeorgianText, translateToGeorgianLive } from '../utils/georgianTranslator';
import { getDafFromOfflineStorage } from '../utils/offlineTalmudStorage';
import {
  clearShasSearchHistory,
  containsHebrewChars,
  emptySectionCounts,
  mergeAndRankShasResults,
  readShasSearchHistory,
  recordShasSearchHistory,
  searchLocalAndOfflineDapim,
  SHAS_SEARCH_SECTIONS,
  SHAS_SECTION_LABELS,
} from '../utils/shasSearchEngine';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import { VoiceSearchMicButton } from './VoiceSearchMicButton';

import type { ShasSearchWorkspaceSnapshot } from '../utils/searchReturnSnapshot';

export interface ShasSearchWorkspaceProps {
  currentDafData?: DafPageData | null;
  isDark: boolean;
  initialQuery?: string;
  initialSnapshot?: ShasSearchWorkspaceSnapshot | null;
  compact?: boolean;
  pinnedSearchBar?: boolean;
  onJumpToResult: (
    item: ShasSearchResultItem,
    options?: ShasJumpOptions,
    snapshot?: ShasSearchWorkspaceSnapshot
  ) => void;
  onClose?: () => void;
}

const MATCH_MODE_OPTIONS: ReadonlyArray<{ id: ShasMatchMode; labelKa: string; hintKa: string }> = [
  { id: 'exact', labelKa: 'ზუსტი ფრაზა', hintKa: 'სიტყვები ზუსტად მიყოლებით' },
  { id: 'all-words', labelKa: 'ყველა სიტყვა', hintKa: 'ყველა სიტყვა ფრაგმენტში' },
  { id: 'prefix-abbrev', labelKa: 'პრეფიქსები', hintKa: 'პრეფიქსები და შემოკლებები (ק״ש, ר׳, א״ר)' },
];

const QUICK_SAMPLE_QUERIES: ReadonlyArray<{ label: string; query: string }> = [
  { label: 'מאימתי מזכירין', query: 'מאימתי מזכירין' },
  { label: 'קריאת שמע', query: 'קריאת שמע' },
  { label: 'הכי גרסינן', query: 'הכי גרסינן' },
  { label: 'שלשה מפתחות', query: 'שלשה מפתחות' },
  { label: 'ק״ש', query: 'ק"ש' },
  { label: 'ארבעה אבות נזיקין', query: 'ארבעה אבות נזיקין' },
];

function findLocalPreviewData(
  item: ShasSearchResultItem,
  currentDafData?: DafPageData | null,
  offlineDaf?: DafPageData | null
): { hebrewParagraphs: string[]; georgianParagraphs: string[] } | null {
  const candidates: DafPageData[] = [];
  if (offlineDaf) candidates.push(offlineDaf);
  if (
    currentDafData &&
    currentDafData.tractateId === item.tractateId &&
    currentDafData.dafId === item.dafId
  ) {
    candidates.push(currentDafData);
  }
  const curated = CURATED_DAPIM[`${item.tractateId}:${item.dafId}`];
  if (curated) candidates.push(curated);

  for (const daf of candidates) {
    const list = daf[item.section] || [];
    if (list.length === 0) continue;
    const matchNeedle = item.matchedPhraseHe.replace(/[\u0591-\u05C7]/g, '').trim();
    const matchedIdx = list.findIndex((s) => {
      const he = `${s.dibburHamatchil || ''} ${s.hebrewText || ''}`.replace(/[\u0591-\u05C7]/g, '');
      return matchNeedle.length >= 2 && he.includes(matchNeedle);
    });
    const center = matchedIdx >= 0 ? matchedIdx : 0;
    const slice = list.slice(Math.max(0, center - 1), Math.min(list.length, center + 3));
    const hebrewParagraphs = slice
      .map((s) => [s.dibburHamatchil, s.hebrewText || s.hebrew].filter(Boolean).join(' — ').trim())
      .filter(Boolean);
    const georgianParagraphs = slice
      .map((s) => sanitizeGeorgianText(s.translationKa || s.explanationKa || ''))
      .filter(Boolean);
    if (hebrewParagraphs.length > 0) {
      return { hebrewParagraphs, georgianParagraphs };
    }
  }
  return null;
}

export const ShasSearchWorkspace: React.FC<ShasSearchWorkspaceProps> = ({
  currentDafData,
  isDark,
  initialQuery = '',
  initialSnapshot = null,
  compact = false,
  pinnedSearchBar = false,
  onJumpToResult,
  onClose,
}) => {
  const [query, setQuery] = useState(() => initialSnapshot?.query ?? initialQuery);
  const [selectedSections, setSelectedSections] = useState<ShasSectionFilter[]>(() =>
    initialSnapshot?.selectedSections?.length
      ? [...initialSnapshot.selectedSections]
      : [...SHAS_SEARCH_SECTIONS]
  );
  const [sederId, setSederId] = useState<string>(() => initialSnapshot?.sederId ?? 'all');
  const [tractateId, setTractateId] = useState<string>(() => initialSnapshot?.tractateId ?? 'all');
  const [matchMode, setMatchMode] = useState<ShasMatchMode>(
    () => initialSnapshot?.matchMode ?? 'all-words'
  );
  const [includeAiSemantic, setIncludeAiSemantic] = useState<boolean>(
    () => Boolean(initialSnapshot?.includeAiSemantic)
  );
  const [page, setPage] = useState<number>(() => initialSnapshot?.page ?? 0);

  const [showQuickHelpers, setShowQuickHelpers] = useState<boolean>(() => !compact);

  const [loading, setLoading] = useState<boolean>(false);
  const [response, setResponse] = useState<ShasSearchResponse>({
    items: [],
    totalHits: 0,
    countsBySection: emptySectionCounts(),
    hasMore: false,
  });
  const [history, setHistory] = useState<ShasSearchHistoryEntry[]>(() =>
    readShasSearchHistory()
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    () => initialSnapshot?.selectedItemId ?? null
  );
  const [preview, setPreview] = useState<ShasContextPreviewPayload | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const workspaceScrollRef = useRef<HTMLDivElement>(null);
  const resultsListRef = useRef<HTMLDivElement>(null);
  const pendingScrollRestoreRef = useRef<{
    workspaceScrollTop: number;
    resultsScrollTop: number;
  } | null>(
    initialSnapshot
      ? {
          workspaceScrollTop: initialSnapshot.workspaceScrollTop || 0,
          resultsScrollTop: initialSnapshot.resultsScrollTop || 0,
        }
      : null
  );

  const buildSnapshot = useCallback(
    (overrideSelectedId?: string | null): ShasSearchWorkspaceSnapshot => ({
      query,
      selectedSections: [...selectedSections],
      sederId,
      tractateId,
      matchMode,
      includeAiSemantic,
      page,
      selectedItemId: overrideSelectedId !== undefined ? overrideSelectedId : selectedItemId,
      workspaceScrollTop: workspaceScrollRef.current?.scrollTop ?? 0,
      resultsScrollTop: resultsListRef.current?.scrollTop ?? 0,
    }),
    [
      query,
      selectedSections,
      sederId,
      tractateId,
      matchMode,
      includeAiSemantic,
      page,
      selectedItemId,
    ]
  );

  useEffect(() => {
    if (initialSnapshot) return;
    if (initialQuery && initialQuery !== query) {
      setQuery(initialQuery);
      setPage(0);
    }
  }, [initialQuery, initialSnapshot]);

  useEffect(() => {
    const pending = pendingScrollRestoreRef.current;
    if (!pending || loading) return;
    if (query.trim().length >= 2 && response.items.length === 0) return;
    pendingScrollRestoreRef.current = null;
    const applyScroll = () => {
      if (workspaceScrollRef.current && pending.workspaceScrollTop > 0) {
        workspaceScrollRef.current.scrollTop = pending.workspaceScrollTop;
      }
      if (resultsListRef.current && pending.resultsScrollTop > 0) {
        resultsListRef.current.scrollTop = pending.resultsScrollTop;
      }
    };
    requestAnimationFrame(() => {
      applyScroll();
      window.setTimeout(applyScroll, 60);
    });
  }, [loading, response.items.length, query]);

  const availableTractates = useMemo(() => {
    if (sederId === 'all') return TRACTATES;
    return TRACTATES.filter((t) => t.sederId === sederId);
  }, [sederId]);

  const sederOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'all', label: `ყველა სედერი (${SEDARIM.length})`, badgeHe: 'כל הש״ס' },
      ...SEDARIM.map((s) => ({
        value: s.id,
        label: s.nameKa,
        badgeHe: s.nameHe,
      })),
    ],
    []
  );

  const tractateOptions = useMemo<SelectOption[]>(
    () => [
      {
        value: 'all',
        label: `ყველა ტრაქტატი (${availableTractates.length})`,
        badgeHe: 'הכל',
      },
      ...availableTractates.map((tr) => ({
        value: tr.id,
        label: tr.nameKa,
        badgeHe: tr.nameHe,
      })),
    ],
    [availableTractates]
  );

  const handleChangeSeder = useCallback(
    (nextSeder: string) => {
      setSederId(nextSeder);
      setPage(0);
      if (nextSeder !== 'all' && tractateId !== 'all') {
        const currentTr = TRACTATES.find((t) => t.id === tractateId);
        if (currentTr && currentTr.sederId !== nextSeder) {
          setTractateId('all');
        }
      }
    },
    [tractateId]
  );

  const handleToggleSection = useCallback((sec: ShasSectionFilter | 'all') => {
    setPage(0);
    if (sec === 'all') {
      setSelectedSections([...SHAS_SEARCH_SECTIONS]);
      return;
    }
    setSelectedSections((prev) => {
      const exists = prev.includes(sec);
      if (exists && prev.length === 1) {
        return prev;
      }
      if (exists) return prev.filter((item) => item !== sec);
      return [...prev, sec];
    });
  }, []);

  const runSearch = useCallback(
    async (overridePage?: number, saveHistory = false) => {
      const cleanQuery = query.trim();
      if (cleanQuery.length < 2) {
        abortRef.current?.abort();
        setLoading(false);
        setResponse({
          items: [],
          totalHits: 0,
          countsBySection: emptySectionCounts(),
          hasMore: false,
        });
        setSelectedItemId(null);
        setPreview(null);
        return;
      }

      if (saveHistory) {
        setHistory(recordShasSearchHistory(cleanQuery, selectedSections, matchMode));
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const targetPage = overridePage ?? page;
      setLoading(true);

      // 1. Instant local/offline scan
      const localHits = await searchLocalAndOfflineDapim({
        query: cleanQuery,
        sections: selectedSections,
        sederId,
        tractateId,
        matchMode,
        currentDafData,
      });

      if (controller.signal.aborted) return;

      if (localHits.length > 0 && targetPage === 0) {
        const quickMerged = mergeAndRankShasResults(null, localHits, selectedSections);
        setResponse(quickMerged);
      }

      // 2. Server-side Sefaria + AI semantic search
      try {
        const res = await fetch(getBackendUrl('/api/talmud/shas-search'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            query: cleanQuery,
            sections: selectedSections,
            sederId,
            tractateId,
            matchMode,
            includeAiSemantic: includeAiSemantic || !containsHebrewChars(cleanQuery),
            page: targetPage,
            pageSize: compact ? 14 : 20,
          }),
        });

        if (controller.signal.aborted) return;

        if (!res.ok) {
          const fallbackOnly = mergeAndRankShasResults(
            {
              items: [],
              totalHits: localHits.length,
              countsBySection: emptySectionCounts(),
              hasMore: false,
              degradedOffline: true,
            },
            localHits,
            selectedSections
          );
          setResponse(fallbackOnly);
        } else {
          const remoteJson = (await res.json()) as ShasSearchResponse;
          const merged = mergeAndRankShasResults(remoteJson, localHits, selectedSections);
          setResponse(merged);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }
        const offlineMerged = mergeAndRankShasResults(
          {
            items: [],
            totalHits: localHits.length,
            countsBySection: emptySectionCounts(),
            hasMore: false,
            degradedOffline: true,
          },
          localHits,
          selectedSections
        );
        setResponse(offlineMerged);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [
      query,
      selectedSections,
      sederId,
      tractateId,
      matchMode,
      includeAiSemantic,
      page,
      compact,
      currentDafData,
    ]
  );

  // Debounced search whenever query or filters change
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      abortRef.current?.abort();
      setLoading(false);
      setResponse({
        items: [],
        totalHits: 0,
        countsBySection: emptySectionCounts(),
        hasMore: false,
      });
      return;
    }

    const timer = window.setTimeout(() => {
      runSearch(page, false);
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query, selectedSections, sederId, tractateId, matchMode, includeAiSemantic, page, runSearch]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      previewAbortRef.current?.abort();
    };
  }, []);

  const selectedItem = useMemo(
    () => response.items.find((it) => it.id === selectedItemId) || response.items[0] || null,
    [response.items, selectedItemId]
  );

  // Load rich context preview when selectedItem changes (or in full workspace view)
  useEffect(() => {
    if (!selectedItem || compact) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    const dafNum = parseInt(selectedItem.dafId, 10) || 2;
    const refKa = `${selectedItem.tractateNameKa.split(' (')[0]} ${selectedItem.dafId} · ${SHAS_SECTION_LABELS[selectedItem.section].ka}`;

    const loadPreview = async () => {
      setPreview({
        itemId: selectedItem.id,
        sefariaRef: selectedItem.sefariaRef,
        referenceHe: selectedItem.refHe,
        referenceKa: refKa,
        hebrewParagraphs: selectedItem.plainSnippetHe ? [selectedItem.plainSnippetHe] : [],
        englishParagraphs: [],
        georgianParagraphs: selectedItem.translationKa ? [selectedItem.translationKa] : [],
        loading: true,
      });

      const offlineRec = await getDafFromOfflineStorage(
        selectedItem.tractateId,
        selectedItem.dafId
      ).catch(() => null);

      const localCtx = findLocalPreviewData(
        selectedItem,
        currentDafData,
        offlineRec?.dafData || null
      );

      if (!cancelled && localCtx) {
        setPreview({
          itemId: selectedItem.id,
          sefariaRef: selectedItem.sefariaRef,
          referenceHe: selectedItem.refHe,
          referenceKa: refKa,
          hebrewParagraphs: localCtx.hebrewParagraphs,
          englishParagraphs: [],
          georgianParagraphs: localCtx.georgianParagraphs,
          loading: false,
        });
        return;
      }

      try {
        const res = await fetch(getBackendUrl('/api/talmud/shas-search'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            action: 'preview',
            sefariaRef: selectedItem.sefariaRef,
          }),
        });

        if (cancelled) return;

        let hePars: string[] = [];
        let enPars: string[] = [];
        let heRef = selectedItem.refHe;
        if (res.ok) {
          const data = (await res.json()) as {
            hebrewParagraphs?: string[];
            englishParagraphs?: string[];
            referenceHe?: string;
          };
          hePars = Array.isArray(data.hebrewParagraphs) ? data.hebrewParagraphs : [];
          enPars = Array.isArray(data.englishParagraphs) ? data.englishParagraphs : [];
          if (data.referenceHe) heRef = data.referenceHe;
        }

        const finalHe =
          hePars.length > 0
            ? hePars
            : selectedItem.plainSnippetHe
              ? [selectedItem.plainSnippetHe]
              : [];

        setPreview({
          itemId: selectedItem.id,
          sefariaRef: selectedItem.sefariaRef,
          referenceHe: heRef,
          referenceKa: refKa,
          hebrewParagraphs: finalHe,
          englishParagraphs: enPars,
          georgianParagraphs: selectedItem.translationKa ? [selectedItem.translationKa] : [],
          loading: false,
        });

        const sourceForTranslation = enPars[0] || finalHe[0] || '';
        if (sourceForTranslation && !selectedItem.translationKa) {
          const translated = await translateToGeorgianLive(
            sourceForTranslation.slice(0, 600),
            enPars[0] ? 'en' : 'iw'
          ).catch(() => '');
          if (!cancelled && translated) {
            setPreview((prev) =>
              prev && prev.itemId === selectedItem.id
                ? { ...prev, georgianParagraphs: [sanitizeGeorgianText(translated)] }
                : prev
            );
          }
        }
      } catch {
        if (!cancelled) {
          setPreview({
            itemId: selectedItem.id,
            sefariaRef: selectedItem.sefariaRef,
            referenceHe: `${selectedItem.tractateNameHe} ${toHebrewDafNumber(dafNum)} · ${SHAS_SECTION_LABELS[selectedItem.section].he}`,
            referenceKa: refKa,
            hebrewParagraphs: selectedItem.plainSnippetHe ? [selectedItem.plainSnippetHe] : [],
            englishParagraphs: [],
            georgianParagraphs: selectedItem.translationKa ? [selectedItem.translationKa] : [],
            loading: false,
          });
        }
      }
    };

    loadPreview();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedItem, compact, currentDafData]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length >= 2) {
      setPage(0);
      runSearch(0, true);
    }
  };

  const handleSelectSuggestionOrHistory = (term: string) => {
    setQuery(term);
    setPage(0);
    setHistory(recordShasSearchHistory(term, selectedSections, matchMode));
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const allSectionsActive = selectedSections.length === SHAS_SEARCH_SECTIONS.length;

  const activeCrystalPill = isDark
    ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] shadow-xs border-amber-200/70'
    : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white shadow-xs border-amber-400/70';

  const inactiveCrystalBtn = isDark
    ? 'border-transparent text-amber-100/80 hover:bg-white/10 hover:text-white'
    : 'border-transparent text-[#202430]/80 hover:bg-amber-600/10 hover:text-[#202430]';

  const primaryActionBtnClass = isDark
    ? 'bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#161921] border border-amber-200/70'
    : 'bg-gradient-to-b from-amber-600 to-amber-700 hover:from-amber-400 hover:to-amber-600 text-white border border-amber-400/70';

  return (
    <div
      data-shas-search-workspace="true"
      data-crystal-shas-search="true"
      data-crystal-dark={isDark ? 'true' : 'false'}
      className={`${isDark ? 'dark ' : ''}${
        pinnedSearchBar ? 'flex-1 min-h-0 flex flex-col gap-2.5' : 'flex flex-col gap-2.5'
      } ${isDark ? 'text-slate-100' : 'text-[#202430]'} ${compact ? 'text-xs' : 'text-sm'}`}
    >
      {/* Unified Pinned Search Capsule (matches Global Bottom Sheet) */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 w-full shrink-0"
      >
        <div
          className={`crystal-window-trough flex min-h-[46px] flex-1 min-w-0 items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3 py-1 transition-all ${
            isDark
              ? 'focus-within:ring-2 focus-within:ring-amber-400/45'
              : 'focus-within:ring-2 focus-within:ring-amber-500/35'
          }`}
        >
          <Search
            className={`h-4 w-4 shrink-0 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
          />
          <input
            ref={inputRef}
            type="text"
            data-crystal-input="true"
            value={query}
            dir="auto"
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="ძიება შასში (მაგ. מאימתי)..."
            aria-label="მთელ შასში საძიებო ველი"
            className={`min-w-0 w-full flex-1 !bg-transparent !border-0 py-1.5 font-serif text-sm sm:text-base outline-none placeholder:font-sans placeholder:text-xs sm:placeholder:text-sm ${
              isDark
                ? '!text-slate-100 placeholder:!text-amber-200/60'
                : '!text-[#202430] placeholder:!text-[#202430]/55'
            }`}
          />
          {query && (
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onClick={() => {
                setQuery('');
                setPage(0);
                inputRef.current?.focus();
              }}
              aria-label="საძიებო ველის გასუფთავება"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full cursor-pointer transition-colors ${
                isDark
                  ? 'text-amber-200/80 hover:bg-white/10 hover:text-white'
                  : 'text-[#202430]/70 hover:bg-amber-600/12'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <VoiceSearchMicButton
            onTranscript={(spoken) => {
              setQuery(spoken);
              setPage(0);
              setHistory(recordShasSearchHistory(spoken, selectedSections, matchMode));
            }}
            isDark={isDark}
            size="sm"
            className={isDark ? '!text-amber-300 !bg-amber-400/10 hover:!bg-amber-400/20' : ''}
          />
          <button
            type="submit"
            data-raw-btn="true"
            data-flat-btn="true"
            disabled={loading || query.trim().length < 2}
            className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition-all active:scale-95 shrink-0 disabled:opacity-45 whitespace-nowrap ${primaryActionBtnClass}`}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <Search className="h-3.5 w-3.5 stroke-[2.5] shrink-0" />
            )}
            <span>ძიება</span>
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={onClose}
            aria-label="ფანჯრის დახურვა"
            className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-all shrink-0 active:scale-95 ${
              isDark
                ? 'bg-[#1B1F29]/80 hover:bg-amber-400/20 border-amber-300/30 text-amber-100'
                : 'bg-white/80 hover:bg-amber-100 border-amber-300/75 text-[#202430]'
            }`}
          >
            <X className="h-4 w-4 stroke-[2.4]" />
          </button>
        )}
      </form>

      {/* Scrollable Workspace Content */}
      <div
        ref={workspaceScrollRef}
        className={
          pinnedSearchBar
            ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pr-0.5'
            : 'space-y-2.5'
        }
      >
        {/* Single-Row 5-Column Section Tabs */}
        <div
          className="crystal-window-trough grid grid-cols-5 gap-1 rounded-xl p-1 w-full"
          role="group"
          aria-label="სექციების ფილტრი"
        >
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            aria-pressed={allSectionsActive}
            onClick={() => handleToggleSection('all')}
            className={`min-h-[36px] rounded-lg border px-1 sm:px-2.5 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap truncate flex items-center justify-center gap-1 transition-all cursor-pointer ${
              allSectionsActive ? activeCrystalPill : inactiveCrystalBtn
            }`}
          >
            <span className="truncate">ყველა</span>
            {response.totalHits > 0 && (
              <span className="hidden sm:inline tabular-nums opacity-85">({response.totalHits})</span>
            )}
          </button>

          {SHAS_SEARCH_SECTIONS.map((sec) => {
            const active = selectedSections.includes(sec);
            const count = response.countsBySection[sec] || 0;
            const label = SHAS_SECTION_LABELS[sec];
            const showSelectedState = active && !allSectionsActive;
            return (
              <button
                key={sec}
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                aria-pressed={active}
                onClick={() => handleToggleSection(sec)}
                className={`min-h-[36px] rounded-lg border px-1 sm:px-2.5 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap truncate flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  showSelectedState ? activeCrystalPill : inactiveCrystalBtn
                }`}
              >
                <span className="truncate">{label.ka}</span>
                {query.trim().length >= 2 && (
                  <span className="hidden sm:inline tabular-nums opacity-80">· {count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Full-Width AI Semantic Search Toggle Row */}
        <button
          type="button"
          data-raw-btn="true"
          data-flat-btn="true"
          aria-pressed={includeAiSemantic}
          onClick={() => {
            setIncludeAiSemantic((v) => !v);
            setPage(0);
          }}
          className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
            includeAiSemantic
              ? isDark
                ? 'bg-amber-400/15 border-amber-300/50 text-amber-100'
                : 'bg-amber-600/12 border-amber-500/55 text-[#202430]'
              : isDark
                ? 'bg-[#1B1F29]/55 border-amber-300/20 text-amber-100/90 hover:border-amber-300/35'
                : 'bg-white/70 border-amber-200/80 text-[#202430] hover:border-amber-400/70'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <Sparkles
              className={`h-3.5 w-3.5 shrink-0 ${
                includeAiSemantic
                  ? isDark
                    ? 'text-amber-300'
                    : 'text-amber-600'
                  : isDark
                    ? 'text-amber-200/70'
                    : 'text-amber-700/70'
              }`}
            />
            <span className="truncate font-extrabold">AI აზრობრივი ძიება</span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span
              className={`text-[11px] font-bold ${
                includeAiSemantic
                  ? isDark
                    ? 'text-amber-200'
                    : 'text-amber-700'
                  : isDark
                    ? 'text-amber-200/60'
                    : 'text-[#202430]/55'
              }`}
            >
              {includeAiSemantic ? 'ჩართულია' : 'გამორთულია'}
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                includeAiSemantic
                  ? isDark
                    ? 'bg-amber-400'
                    : 'bg-amber-600'
                  : isDark
                    ? 'bg-[#151820] border border-amber-300/25'
                    : 'bg-zinc-900/15'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  includeAiSemantic ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </span>
        </button>

        {/* Side-by-Side Inline Filter Dropdowns (Seder + Tractate) & Match Mode */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 items-end">
          <div className="col-span-1 sm:col-span-3">
            <SearchableSelect
              label="სედერი"
              ariaLabel="სედერის ფილტრი"
              variant="crystal"
              compact
              inlineDropdown
              isDark={isDark}
              options={sederOptions}
              value={sederId}
              onChange={handleChangeSeder}
              searchPlaceholder="სედერის ძიება..."
            />
          </div>

          <div className="col-span-1 sm:col-span-4">
            <SearchableSelect
              label={`ტრაქტატი (${availableTractates.length})`}
              ariaLabel="ტრაქტატის ფილტრი"
              variant="crystal"
              compact
              inlineDropdown
              isDark={isDark}
              options={tractateOptions}
              value={tractateId}
              onChange={(nextVal) => {
                setTractateId(nextVal);
                setPage(0);
              }}
              searchPlaceholder="ტრაქტატის სახელი..."
            />
          </div>

          <div className="col-span-2 sm:col-span-5">
            <span
              className={`mb-1 block text-[11px] font-bold tracking-tight ${
                isDark ? 'text-amber-200/80' : 'text-[#202430]/80'
              }`}
            >
              დამთხვევის რეჟიმი
            </span>
            <div
              className="crystal-window-trough grid grid-cols-3 gap-1 rounded-xl p-1"
              role="group"
              aria-label="დამთხვევის რეჟიმი"
            >
              {MATCH_MODE_OPTIONS.map((mode) => {
                const active = matchMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    aria-pressed={active}
                    title={mode.hintKa}
                    onClick={() => {
                      setMatchMode(mode.id);
                      setPage(0);
                    }}
                    className={`min-h-[36px] rounded-lg border px-1.5 py-1 text-[11px] font-extrabold whitespace-nowrap truncate transition-all cursor-pointer ${
                      active ? activeCrystalPill : inactiveCrystalBtn
                    }`}
                  >
                    {mode.labelKa}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Starter Phrases & Search History Accordion */}
        {query.trim().length < 2 && (
          <div
            className={`rounded-xl border overflow-hidden ${
              isDark
                ? 'bg-[#1B1F29]/45 border-amber-300/20'
                : 'bg-white/65 border-amber-200/80'
            }`}
          >
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              aria-expanded={showQuickHelpers}
              onClick={() => setShowQuickHelpers((prev) => !prev)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-extrabold cursor-pointer transition-colors ${
                isDark
                  ? 'text-amber-100 hover:bg-white/5'
                  : 'text-[#202430] hover:bg-amber-600/8'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <History
                  className={`h-3.5 w-3.5 shrink-0 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
                />
                <span className="truncate">
                  სწრაფი ფრაზები და ისტორია
                  {history.length > 0 ? ` (${history.length})` : ''}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                  isDark ? 'text-amber-300' : 'text-amber-700'
                } ${showQuickHelpers ? 'rotate-180' : ''}`}
              />
            </button>

            {showQuickHelpers && (
              <div
                className={`space-y-3 border-t px-3 pb-3 pt-2.5 ${
                  isDark ? 'border-amber-300/15' : 'border-zinc-700/10'
                }`}
              >
                {history.length > 0 && (
                  <div className="space-y-1.5">
                    <div
                      className={`flex items-center justify-between text-[11px] font-semibold ${
                        isDark ? 'text-amber-200/75' : 'text-[#202430]/70'
                      }`}
                    >
                      <span>ბოლო ძიებები</span>
                      <button
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => {
                          clearShasSearchHistory();
                          setHistory([]);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer ${
                          isDark ? 'hover:bg-white/10' : 'hover:bg-amber-600/12'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>გასუფთავება</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {history.map((entry) => (
                        <button
                          key={`${entry.query}-${entry.timestamp}`}
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => handleSelectSuggestionOrHistory(entry.query)}
                          className={`min-h-[34px] rounded-lg border px-2.5 py-1 font-serif text-sm font-bold cursor-pointer transition-colors ${
                            isDark
                              ? 'bg-[#0F223D]/80 border-amber-300/20 text-slate-100 hover:border-amber-300/60'
                              : 'bg-white/85 border-amber-200/80 text-[#202430] hover:border-amber-500'
                          }`}
                        >
                          {entry.query}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div
                    className={`text-[11px] font-semibold ${
                      isDark ? 'text-amber-200/75' : 'text-[#202430]/70'
                    }`}
                  >
                    სწრაფი საძიებო ფრაზები შასში:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SAMPLE_QUERIES.map((sq) => (
                      <button
                        key={sq.query}
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => handleSelectSuggestionOrHistory(sq.query)}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1 font-serif text-sm font-bold cursor-pointer transition-colors ${
                          isDark
                            ? 'bg-[#0F223D]/80 border-amber-300/20 text-amber-100 hover:border-amber-300/60'
                            : 'bg-white/85 border-amber-200/80 text-[#202430] hover:border-amber-500'
                        }`}
                      >
                        {sq.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Verified Term Suggestions */}
        {response.aiSuggestions && response.aiSuggestions.length > 0 && query.trim().length >= 2 && (
          <div
            className={`flex flex-wrap items-center gap-2 border-b pb-2 text-xs ${
              isDark ? 'border-amber-300/15' : 'border-zinc-700/10'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                isDark ? 'text-amber-200/80' : 'text-[#202430]/75'
              }`}
            >
              <Sparkles className={`h-3.5 w-3.5 ${isDark ? 'text-amber-300' : 'text-amber-600'}`} />
              <span>AI გადამოწმებული ფრაზები:</span>
            </span>
            {response.aiSuggestions.map((s) => (
              <button
                key={`${s.queryHe}-${s.titleKa}`}
                type="button"
                data-raw-btn="true"
                onClick={() => handleSelectSuggestionOrHistory(s.queryHe)}
                className={`rounded-xl border px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-[#0F223D]/70 border-amber-300/25 text-slate-100 hover:border-amber-300/65'
                    : 'bg-white/80 border-amber-200 text-[#202430] hover:border-amber-500'
                }`}
              >
                <span className="font-semibold">{s.titleKa}</span>
                <span className="mx-1 opacity-60">·</span>
                <span className="font-serif font-bold">{s.queryHe}</span>
              </button>
            ))}
          </div>
        )}

        {/* Results & Context Preview Split Area */}
        {query.trim().length >= 2 && (
          <>
            <div
              className={`flex flex-wrap items-center justify-between gap-2 text-xs ${
                isDark ? 'text-amber-200/80' : 'text-[#202430]/75'
              }`}
            >
              <div className="tabular-nums">
                {loading ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>იძებნება მთელ შასში (2,711 დაფზე)...</span>
                  </span>
                ) : (
                  <span>
                    ნაპოვნია{' '}
                    <strong className={isDark ? 'text-amber-200' : 'text-[#202430]'}>
                      {response.totalHits}
                    </strong>{' '}
                    შედეგი · მიშნა {response.countsBySection.mishnah} · გემარა{' '}
                    {response.countsBySection.gemara} · რაში {response.countsBySection.rashi} ·
                    თოსაფოთი {response.countsBySection.tosafot}
                  </span>
                )}
              </div>
              {response.degradedOffline && (
                <span>ოფლაინ/ლოკალური რეჟიმი (Sefaria მიუწვდომელია)</span>
              )}
            </div>

            <div className={compact ? 'space-y-2' : 'grid grid-cols-1 gap-3 lg:grid-cols-12'}>
              {/* Results List */}
              <div
                ref={resultsListRef}
                className={`${
                  compact ? '' : 'lg:col-span-7'
                } max-h-[50vh] space-y-2 overflow-y-auto overscroll-contain pr-1`}
                role="list"
                aria-label="შასში ნაპოვნი შედეგები"
              >
                {!loading && response.items.length === 0 && (
                  <div
                    className={`crystal-window-trough rounded-2xl p-6 text-center text-xs font-medium ${
                      isDark ? 'text-amber-200/80' : 'text-[#202430]/75'
                    }`}
                  >
                    ამ ფილტრებით ტექსტი ვერ მოიძებნა. სცადეთ „ყველა სიტყვა“, „პრეფიქსები“ ან ჩართეთ „AI აზრობრივი ძიება“.
                  </div>
                )}

                {response.items.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const secLabel = SHAS_SECTION_LABELS[item.section];
                  const isCommentary = item.section === 'rashi' || item.section === 'tosafot';
                  return (
                    <div
                      key={item.id}
                      role="listitem"
                      className={`rounded-2xl border p-2.5 sm:p-3 transition-all ${
                        isSelected && !compact
                          ? isDark
                            ? 'bg-gradient-to-r from-amber-500/20 via-amber-600/15 to-[#0F223D]/85 border-amber-300/70 shadow-sm'
                            : 'bg-gradient-to-r from-[#FBF8F1] via-[#F3EAD6]/75 to-[#E8DEC8]/80 border-amber-500/75 shadow-sm'
                          : isDark
                            ? 'bg-[#0F223D]/65 border-amber-300/20 hover:border-amber-300/50 hover:bg-[#152D4F]/80'
                            : 'bg-white/75 border-amber-200/85 hover:border-amber-400 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setSelectedItemId(item.id);
                            setHistory(
                              recordShasSearchHistory(query.trim(), selectedSections, matchMode)
                            );
                            if (compact) {
                              onJumpToResult(
                                item,
                                { focusCommentary: isCommentary },
                                buildSnapshot(item.id)
                              );
                            }
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div
                            className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold tabular-nums ${
                              isDark ? 'text-amber-200/80' : 'text-[#202430]/70'
                            }`}
                          >
                            <span
                              className={`font-extrabold ${
                                isDark ? 'text-amber-200' : 'text-[#202430]'
                              }`}
                            >
                              {item.tractateNameKa.split(' (')[0]} {item.dafId}
                            </span>
                            <span>·</span>
                            <span>{secLabel.ka}</span>
                            <span>·</span>
                            <span className="font-serif">{item.tractateNameHe}</span>
                            {item.sourceOrigin === 'ai-verified' && (
                              <>
                                <span>·</span>
                                <span className={isDark ? 'text-amber-300' : 'text-amber-700'}>
                                  AI გადამოწმებული
                                </span>
                              </>
                            )}
                            {(item.sourceOrigin === 'offline' ||
                              item.sourceOrigin === 'curated') && (
                              <>
                                <span>·</span>
                                <span>ოფლაინ/ლოკალური</span>
                              </>
                            )}
                          </div>

                          <div
                            dir="rtl"
                            className={`mt-1.5 text-right leading-relaxed ${
                              isDark ? 'text-slate-100' : 'text-[#202430]'
                            } ${
                              isCommentary
                                ? 'font-serif text-sm sm:text-[15px]'
                                : 'font-serif text-base sm:text-[17px]'
                            }`}
                          >
                            {item.snippetSegments.length > 0
                              ? item.snippetSegments.map((seg, idx) =>
                                  seg.match ? (
                                    <mark
                                      key={idx}
                                      className={`rounded px-1 font-bold text-inherit underline decoration-2 underline-offset-4 ${
                                        isDark
                                          ? 'bg-amber-400/30 decoration-amber-300'
                                          : 'bg-amber-600/20 decoration-amber-600'
                                      }`}
                                    >
                                      {seg.text}
                                    </mark>
                                  ) : (
                                    <React.Fragment key={idx}>{seg.text}</React.Fragment>
                                  )
                                )
                              : item.plainSnippetHe}
                          </div>

                          {item.aiReasonKa && (
                            <div
                              className={`mt-1 text-[11px] ${
                                isDark ? 'text-amber-200/75' : 'text-[#202430]/70'
                              }`}
                            >
                              {item.aiReasonKa}
                            </div>
                          )}
                        </button>

                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setHistory(
                              recordShasSearchHistory(query.trim(), selectedSections, matchMode)
                            );
                            onJumpToResult(
                              item,
                              { focusCommentary: isCommentary },
                              buildSnapshot(item.id)
                            );
                          }}
                          aria-label={`გადასვლა ${item.tractateNameKa} ${item.dafId}`}
                          title="დაფზე გადასვლა და განათება"
                          className={`min-h-[36px] shrink-0 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${primaryActionBtnClass}`}
                        >
                          <Compass className="h-3.5 w-3.5 shrink-0" />
                          <span className="hidden sm:inline">გადასვლა</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Pagination */}
                {(page > 0 || response.hasMore) && (
                  <div className="flex items-center justify-between pt-2 text-xs">
                    <button
                      type="button"
                      data-raw-btn="true"
                      disabled={page === 0 || loading}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      className={`crystal-window-trough inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 py-1 font-bold disabled:opacity-40 cursor-pointer ${
                        isDark ? 'text-slate-100' : 'text-[#202430]'
                      }`}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>წინა გვერდი</span>
                    </button>
                    <span
                      className={`tabular-nums font-semibold ${
                        isDark ? 'text-amber-200/80' : 'text-[#202430]/70'
                      }`}
                    >
                      გვერდი {page + 1}
                    </span>
                    <button
                      type="button"
                      data-raw-btn="true"
                      disabled={!response.hasMore || loading}
                      onClick={() => setPage((p) => p + 1)}
                      className={`crystal-window-trough inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 py-1 font-bold disabled:opacity-40 cursor-pointer ${
                        isDark ? 'text-slate-100' : 'text-[#202430]'
                      }`}
                    >
                      <span>შემდეგი გვერდი</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Context Preview Split Column */}
              {!compact && (
                <aside
                  aria-label="კონტექსტის წინასწარი ნახვა"
                  className="crystal-window-trough lg:col-span-5 flex flex-col justify-between rounded-2xl p-3 sm:p-4"
                >
                  {!selectedItem ? (
                    <div
                      className={`flex h-full min-h-[200px] flex-col items-center justify-center text-center text-xs ${
                        isDark ? 'text-amber-200/75' : 'text-[#202430]/70'
                      }`}
                    >
                      <BookOpen className="mb-2 h-6 w-6 opacity-50" />
                      <span>აირჩიეთ შედეგი სრული კონტექსტის სანახავად</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div
                        className={`border-b pb-2 ${
                          isDark ? 'border-amber-300/15' : 'border-zinc-700/10'
                        }`}
                      >
                        <div
                          className={`text-xs font-extrabold ${
                            isDark ? 'text-amber-200' : 'text-[#202430]'
                          }`}
                        >
                          {preview?.referenceKa ||
                            `${selectedItem.tractateNameKa.split(' (')[0]} ${selectedItem.dafId} · ${SHAS_SECTION_LABELS[selectedItem.section].ka}`}
                        </div>
                        <div
                          dir="rtl"
                          className={`mt-0.5 font-serif text-sm text-right ${
                            isDark ? 'text-amber-200/80' : 'text-[#202430]/75'
                          }`}
                        >
                          {preview?.referenceHe || selectedItem.refHe}
                        </div>
                      </div>

                      {preview?.loading && (
                        <div
                          className={`flex items-center gap-2 py-4 text-xs ${
                            isDark ? 'text-amber-200/75' : 'text-[#202430]/75'
                          }`}
                        >
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>იტვირთება სრული აბზაცი და ქართული კონტექსტი...</span>
                        </div>
                      )}

                      <div className="max-h-[34vh] space-y-2.5 overflow-y-auto overscroll-contain pr-1">
                        {(preview?.hebrewParagraphs || [selectedItem.plainSnippetHe]).map(
                          (p, idx) => (
                            <p
                              key={`he-${idx}`}
                              dir="rtl"
                              className={`font-serif text-base leading-relaxed text-right ${
                                isDark ? 'text-slate-100' : 'text-[#202430]'
                              }`}
                            >
                              {p}
                            </p>
                          )
                        )}

                        {(preview?.georgianParagraphs || []).length > 0 && (
                          <div
                            className={`space-y-1.5 border-t pt-2.5 ${
                              isDark ? 'border-amber-300/15' : 'border-zinc-700/10'
                            }`}
                          >
                            <div
                              className={`text-[11px] font-bold ${
                                isDark ? 'text-amber-200/85' : 'text-amber-800'
                              }`}
                            >
                              ქართული მნიშვნელობა და კონტექსტი:
                            </div>
                            {preview!.georgianParagraphs.map((gp, idx) => (
                              <p
                                key={`ka-${idx}`}
                                className={`text-xs leading-relaxed ${
                                  isDark ? 'text-slate-200' : 'text-[#202430]'
                                }`}
                              >
                                {gp}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <div
                        className={`flex flex-col gap-2 border-t pt-3 ${
                          isDark ? 'border-amber-300/15' : 'border-zinc-700/10'
                        }`}
                      >
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            setHistory(
                              recordShasSearchHistory(query.trim(), selectedSections, matchMode)
                            );
                            onJumpToResult(
                              selectedItem,
                              {
                                focusCommentary:
                                  selectedItem.section === 'rashi' ||
                                  selectedItem.section === 'tosafot',
                              },
                              buildSnapshot(selectedItem.id)
                            );
                          }}
                          className={`min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer transition-all active:scale-[0.99] shadow-sm ${primaryActionBtnClass}`}
                        >
                          <Compass className="h-4 w-4 shrink-0" />
                          <span>დაფზე გადასვლა და განათება</span>
                        </button>

                        {(selectedItem.section === 'rashi' ||
                          selectedItem.section === 'tosafot') && (
                          <button
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => {
                              setHistory(
                                recordShasSearchHistory(query.trim(), selectedSections, matchMode)
                              );
                              onJumpToResult(
                                selectedItem,
                                { focusCommentary: true },
                                buildSnapshot(selectedItem.id)
                              );
                            }}
                            className={`min-h-[40px] w-full inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                              isDark
                                ? 'bg-[#1B1F29]/75 border-amber-300/25 text-amber-100 hover:border-amber-300/50 hover:bg-[#112C59]'
                                : 'bg-white/85 border-amber-200 text-[#202430] hover:border-amber-400'
                            }`}
                          >
                            <Eye className="h-4 w-4 shrink-0" />
                            <span>
                              {selectedItem.section === 'rashi'
                                ? 'რაშის ფოკუს-რეჟიმით გახსნა'
                                : 'თოსაფოთის ფოკუსით გახსნა'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
