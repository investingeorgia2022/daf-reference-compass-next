// @ts-nocheck
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Layers,
  Scale,
  Search,
  Maximize2,
  Minimize2,
  Trash2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  MessageSquarePlus,
  Reply,
  Pencil,
  Check,
  X,
  CornerUpLeft,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import {
  DafPageData,
  ScholarNote,
  SefariaCommentaryItem,
  TalmudSentence,
  AnalysisMode,
} from '../types/talmud';
import { SearchableSelect, SelectOption } from './SearchableSelect';
import { VoiceSearchMicButton } from './VoiceSearchMicButton';
import { PoskimHalachaMasterGrid } from './PoskimHalachaMasterGrid';
import { TosafotDeepLinkRef } from './TalmudModals';
import { CrystalDiamondJumpButton } from './WindowsWindowControls';
import { PerushChavrutaPanel } from './PerushChavrutaPanel';
import {
  fetchLiveChavrutaForDaf,
  getCachedLiveChavruta,
  loadChavrutaForDaf,
  type LiveChavrutaPayload,
} from '../data/chavrutaCommentary';
import {
  containsLatinButNoGeorgian,
  translateToGeorgianLive,
} from '../utils/georgianTranslator';

interface TalmudBelowDafSectionsProps {
  dafData: DafPageData;
  effectiveRashi?: TalmudSentence[];
  effectiveTosafot?: TalmudSentence[];
  effectiveChavruta?: TalmudSentence[];
  chavrutaHasAuthenticDataset?: boolean;
  chavrutaHeaderNoteHe?: string;
  chavrutaIsLoading?: boolean;
  chavrutaSourceLabelHe?: string;
  activeChavrutaPassageId?: string | null;
  chavrutaAnchorSyncSeq?: number;
  activeChavrutaAnchorQueryHe?: string;
  activeChavrutaAnchorSection?: string;
  onHighlightChavrutaPassage?: (sentId: string) => void;
  dafMarkHe?: string;
  tractateNameHe: string;
  tractateNameKa: string;
  isDark: boolean;
  notes: ScholarNote[];
  onAddDafNote?: (sectionLabel: string, noteText: string) => void;
  onUpdateNote?: (id: string, noteText: string, sectionLabel?: string) => void;
  onDeleteNote: (id: string) => void;
  onAddNoteReply?: (noteId: string, replyText: string) => void;
  onUpdateNoteReply?: (noteId: string, replyId: string, replyText: string) => void;
  onDeleteNoteReply?: (noteId: string, replyId: string) => void;
  currentUserName?: string;
  onNavigateToTractateDaf?: (
    tractateId: string,
    dafId: string,
    sectionId?: string,
    highlightQuery?: string
  ) => void;
  onOpenAddNoteModal: () => void;
  onOpenSectionFullscreen: (
    id: string,
    titleHe: string,
    titleKa: string,
    sentences: TalmudSentence[],
    isRashiScript?: boolean
  ) => void;
  makeInteractiveSentence: (
    id: string,
    source: TalmudSentence['source'],
    hebrewText: string,
    translationKa: string,
    explanationKa: string,
    dibburHamatchil?: string,
    commentatorNameHe?: string,
    commentatorNameKa?: string
  ) => TalmudSentence;
  renderInlineInteractiveWords: (
    sentence: TalmudSentence,
    isRashiScript?: boolean,
    boldFirstWord?: boolean
  ) => React.ReactNode;
  extractTosafotCitations: (
    heText: string,
    dibburOrAnchor?: string,
    itemIdx?: number
  ) => TosafotDeepLinkRef[];
  onTriggerTosafotDeepLink: (
    link: TosafotDeepLinkRef,
    tosafotTitle?: string,
    originContext?: {
      fromSectionId?: string | null;
      fromSentenceId?: string | null;
      fromElementId?: string | null;
      sourceLabelKa?: string;
      sourceLabelHe?: string;
      anchorRect?: {
        left: number;
        top: number;
        right: number;
        bottom: number;
        width: number;
        height: number;
      } | null;
    }
  ) => void;
  onShowTosafotCitationTooltip: (
    e: React.MouseEvent<HTMLElement>,
    link: TosafotDeepLinkRef
  ) => void;
  onHideTosafotCitationTooltip: () => void;
  deepLinkedSentenceId: string | null;
  onSetDeepLinkedSentenceId: (id: string | null) => void;
  liveCrossHighlightEnabled: boolean;
  crossLinkedIds: Set<string>;
  onHoverSentence: (sent: TalmudSentence | null) => void;
  onSelectWordOrSentence?: (
    word: string,
    sentence: TalmudSentence,
    rect: DOMRect,
    initialMode?: AnalysisMode
  ) => void;
  onOpenWordNote?: () => void;
  fontScaleRatio?: number;
}

const HEBREW_INDEX_LETTERS = [
  'א',
  'ב',
  'ג',
  'ד',
  'ה',
  'ו',
  'ז',
  'ח',
  'ט',
  'י',
  'יא',
  'יב',
  'יג',
  'יד',
  'טו',
  'טז',
];

const COMMENT_SECTION_TARGETS = [
  { value: 'მთლიანი დაფი (כל הדף)', labelKa: 'მთლიანი დაფი' },
  { value: 'მიშნა (משנה)', labelKa: 'მიშნა' },
  { value: 'გემარა (גמרא)', labelKa: 'გემარა' },
  { value: 'რაში (רש״י)', labelKa: 'რაში' },
  { value: 'თოსაფოთი (תוספות)', labelKa: 'თოსაფოთი' },
] as const;

const LONG_NOTE_CHAR_LIMIT = 360;
const LONG_COMMENTARY_CHAR_LIMIT = 680;

export const TalmudBelowDafSections: React.FC<TalmudBelowDafSectionsProps> = React.memo(({
  dafData,
  effectiveRashi,
  effectiveTosafot,
  effectiveChavruta: effectiveChavrutaProp,
  chavrutaHasAuthenticDataset,
  chavrutaHeaderNoteHe,
  chavrutaIsLoading = false,
  chavrutaSourceLabelHe,
  activeChavrutaPassageId = null,
  chavrutaAnchorSyncSeq = 0,
  activeChavrutaAnchorQueryHe = '',
  activeChavrutaAnchorSection,
  onHighlightChavrutaPassage,
  tractateNameHe,
  tractateNameKa,
  isDark,
  notes,
  onAddDafNote,
  onUpdateNote,
  onDeleteNote,
  onAddNoteReply,
  onUpdateNoteReply,
  onDeleteNoteReply,
  currentUserName,
  onNavigateToTractateDaf,
  onOpenAddNoteModal,
  onOpenSectionFullscreen,
  makeInteractiveSentence,
  renderInlineInteractiveWords,
  onTriggerTosafotDeepLink,
  onShowTosafotCitationTooltip,
  onHideTosafotCitationTooltip,
  deepLinkedSentenceId,
  onSetDeepLinkedSentenceId,
  liveCrossHighlightEnabled,
  crossLinkedIds,
  onHoverSentence,
  onSelectWordOrSentence,
  onOpenWordNote,
  fontScaleRatio = 1,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [liveChavruta, setLiveChavruta] = useState<LiveChavrutaPayload | null>(() =>
    getCachedLiveChavruta(dafData.tractateId, dafData.dafId)
  );
  const [isLoadingLocalChavruta, setIsLoadingLocalChavruta] = useState<boolean>(false);

  useEffect(() => {
    if (effectiveChavrutaProp && chavrutaHasAuthenticDataset) return;
    const cached = getCachedLiveChavruta(dafData.tractateId, dafData.dafId);
    setLiveChavruta(cached);
    if (cached) {
      setIsLoadingLocalChavruta(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setIsLoadingLocalChavruta(true);
    fetchLiveChavrutaForDaf(dafData.tractateId, dafData.dafId, controller.signal)
      .then((payload) => {
        if (active && payload) {
          setLiveChavruta(payload);
        }
      })
      .finally(() => {
        if (active) setIsLoadingLocalChavruta(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [dafData.tractateId, dafData.dafId, effectiveChavrutaProp, chavrutaHasAuthenticDataset]);

  // --- Personal Comments Panel State ---
  const [notesScope, setNotesScope] = useState<'daf' | 'all'>('daf');
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [composerSection, setComposerSection] = useState<string>(COMMENT_SECTION_TARGETS[0].value);
  const [composerText, setComposerText] = useState<string>('');
  const [composerError, setComposerError] = useState<string>('');
  const [statusFeedback, setStatusFeedback] = useState<string>('');
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [editingNoteSection, setEditingNoteSection] = useState<string>('');
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [expandedLongNotes, setExpandedLongNotes] = useState<Record<string, boolean>>({});

  // Reply thread state
  const [replyingToNoteId, setReplyingToNoteId] = useState<string | null>(null);
  const [replyDraftText, setReplyDraftText] = useState<string>('');
  const [editingReplyKey, setEditingReplyKey] = useState<string | null>(null);
  const [editingReplyText, setEditingReplyText] = useState<string>('');
  const [confirmDeleteReplyKey, setConfirmDeleteReplyKey] = useState<string | null>(null);

  // --- Poskim & Commentaries Explorer State ---
  const [showPoskimGridOnDaf, setShowPoskimGridOnDaf] = useState<boolean>(false);
  const [selectedCommentator, setSelectedCommentator] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [commentarySearch, setCommentarySearch] = useState<string>('');
  const [visibleCommCount, setVisibleCommCount] = useState<number>(24);
  const [commGeorgianMap, setCommGeorgianMap] = useState<Record<string, string>>({});
  const requestedTranslationIdsRef = useRef<Set<string>>(new Set());

  const [activeExplorerTab, setActiveExplorerTab] = useState<
    'all' | 'tosafot' | 'rashi' | 'other'
  >('all');
  const [collapsedEntryIds, setCollapsedEntryIds] = useState<Record<string, boolean>>({});
  const [expandedLongEntries, setExpandedLongEntries] = useState<Record<string, boolean>>({});

  const [breadcrumbHistory, setBreadcrumbHistory] = useState<
    Array<{
      fromTractateId: string;
      fromDafId: string;
      fromLabelKa: string;
      fromLabelHe: string;
      viaSourceKa: string;
      targetCiteEn: string;
      fromElementId?: string | null;
      fromSentenceId?: string | null;
      fromWindowScrollY: number;
    }>
  >([]);

  const [activeTappedCiteKey, setActiveTappedCiteKey] = useState<string | null>(null);
  const [activeTappedCiteRect, setActiveTappedCiteRect] = useState<{
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  } | null>(null);
  const [minimizedMainPanels, setMinimizedMainPanels] = useState<Record<string, boolean>>({});
  const [maximizedMainPanel, setMaximizedMainPanel] = useState<string | null>(null);

  const showTemporaryFeedback = (msg: string) => {
    setStatusFeedback(msg);
  };

  useEffect(() => {
    if (!statusFeedback) return;
    const t = window.setTimeout(() => setStatusFeedback(''), 2600);
    return () => window.clearTimeout(t);
  }, [statusFeedback]);

  // Reset per-daf filter & translation tracking when switching dapim
  useEffect(() => {
    setVisibleCommCount(24);
    setSelectedCommentator('all');
    setSelectedCategory('all');
    setCommentarySearch('');
    setConfirmDeleteNoteId(null);
    setConfirmDeleteReplyKey(null);
  }, [dafData.tractateId, dafData.dafId]);

  // --- Derived Personal Comments ---
  const currentDafNotes = useMemo(
    () =>
      notes.filter(
        (n) => n.tractateId === dafData.tractateId && n.dafId === dafData.dafId
      ),
    [notes, dafData.tractateId, dafData.dafId]
  );

  const visibleNotes = useMemo(
    () => (notesScope === 'daf' ? currentDafNotes : notes),
    [notesScope, currentDafNotes, notes]
  );

  const handleSubmitNewComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed) {
      setComposerError('გთხოვთ შეიყვანოთ კომენტარის ტექსტი.');
      composerInputRef.current?.focus();
      return;
    }
    setComposerError('');
    if (onAddDafNote) {
      onAddDafNote(composerSection, trimmed);
      setComposerText('');
      setComposerOpen(false);
      showTemporaryFeedback('კომენტარი შეინახა');
    } else {
      onOpenAddNoteModal();
    }
  };

  const handleStartEditNote = (note: ScholarNote) => {
    setEditingNoteId(note.id);
    setEditingNoteText(note.noteText);
    setEditingNoteSection(note.word);
    setConfirmDeleteNoteId(null);
  };

  const handleSaveEditNote = (noteId: string) => {
    const trimmed = editingNoteText.trim();
    if (!trimmed) return;
    onUpdateNote?.(noteId, trimmed, editingNoteSection.trim() || undefined);
    setEditingNoteId(null);
    setEditingNoteText('');
    setEditingNoteSection('');
    showTemporaryFeedback('კომენტარი განახლდა');
  };

  const handleConfirmDeleteNote = (noteId: string) => {
    onDeleteNote(noteId);
    setConfirmDeleteNoteId(null);
    if (editingNoteId === noteId) setEditingNoteId(null);
    if (replyingToNoteId === noteId) setReplyingToNoteId(null);
    showTemporaryFeedback('კომენტარი წაიშალა');
  };

  const handleSubmitReply = (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    const trimmed = replyDraftText.trim();
    if (!trimmed) return;
    onAddNoteReply?.(noteId, trimmed);
    setReplyDraftText('');
    setReplyingToNoteId(null);
    showTemporaryFeedback('პასუხი დაემატა');
  };

  const handleSaveEditReply = (noteId: string, replyId: string) => {
    const trimmed = editingReplyText.trim();
    if (!trimmed) return;
    onUpdateNoteReply?.(noteId, replyId, trimmed);
    setEditingReplyKey(null);
    setEditingReplyText('');
    showTemporaryFeedback('პასუხი განახლდა');
  };

  const handleConfirmDeleteReply = (noteId: string, replyId: string) => {
    onDeleteNoteReply?.(noteId, replyId);
    setConfirmDeleteReplyKey(null);
    showTemporaryFeedback('პასუხი წაიშალა');
  };

  const handleJumpToNotePassage = (note: ScholarNote) => {
    const isOtherDaf =
      note.tractateId !== dafData.tractateId || note.dafId !== dafData.dafId;
    if (isOtherDaf && onNavigateToTractateDaf) {
      onNavigateToTractateDaf(note.tractateId, note.dafId);
      return;
    }
    if (note.sentenceId) {
      onSetDeepLinkedSentenceId(note.sentenceId);
    }
    const anchor = document.getElementById('talmud-daf-folio-anchor');
    if (anchor) {
      anchor.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  // --- Commentaries Explorer Logic ---
  const toggleEntryExpanded = (entryId: string) => {
    setCollapsedEntryIds((prev) => ({
      ...prev,
      [entryId]: !prev[entryId],
    }));
  };

  const tosafotList: TalmudSentence[] = useMemo(
    () =>
      effectiveTosafot && effectiveTosafot.length > 0
        ? effectiveTosafot
        : dafData.tosafot || [],
    [effectiveTosafot, dafData.tosafot]
  );

  const rashiList: TalmudSentence[] = useMemo(
    () =>
      effectiveRashi && effectiveRashi.length > 0 ? effectiveRashi : dafData.rashi || [],
    [effectiveRashi, dafData.rashi]
  );

  const allCommentaries: SefariaCommentaryItem[] = useMemo(
    () => dafData.allCommentaries || [],
    [dafData.allCommentaries]
  );

  const handleJumpToCitedReference = (
    link: TosafotDeepLinkRef,
    sourceLabelKa: string,
    dibburHe?: string,
    fromElementId?: string | null,
    fromSentenceId?: string | null,
    explicitAnchorRect?: {
      left: number;
      top: number;
      right: number;
      bottom: number;
      width: number;
      height: number;
    } | null
  ) => {
    const resolvedAnchorRect = explicitAnchorRect || activeTappedCiteRect;
    onHideTosafotCitationTooltip();
    setActiveTappedCiteKey(null);
    const currentScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    const viaLabel = dibburHe ? `${sourceLabelKa} (ד״ה ${dibburHe.slice(0, 20)})` : sourceLabelKa;

    setBreadcrumbHistory((prev) => [
      {
        fromTractateId: dafData.tractateId,
        fromDafId: dafData.dafId,
        fromLabelKa: `${tractateNameKa} ${dafData.dafId}`,
        fromLabelHe: `${tractateNameHe} ${dafData.dafId}`,
        viaSourceKa: viaLabel,
        targetCiteEn:
          link.citeEn ||
          (link.tractateId && link.dafId
            ? `${link.tractateId.replace(/_/g, ' ')} ${link.dafId}`
            : link.targetSectionLabelKa),
        fromElementId: fromElementId || 'daf-section-sefaria-all',
        fromSentenceId: fromSentenceId || null,
        fromWindowScrollY: currentScrollY,
      },
      ...prev.slice(0, 6),
    ]);

    onTriggerTosafotDeepLink(link, dibburHe || link.citeHe, {
      fromSectionId: 'daf-section-sefaria-all',
      fromSentenceId: fromSentenceId || null,
      fromElementId: fromElementId || 'daf-section-sefaria-all',
      sourceLabelKa: `${tractateNameKa} ${dafData.dafId} · ${viaLabel}`,
      sourceLabelHe: link.citeHe,
      anchorRect: resolvedAnchorRect,
    });

    if (!link.tractateId || !link.dafId) {
      setTimeout(() => {
        const dafAnchor = document.getElementById('talmud-daf-folio-anchor');
        if (dafAnchor) {
          dafAnchor.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'start',
          });
        }
      }, 95);
    }
  };

  const handleReturnToBreadcrumb = () => {
    const latest = breadcrumbHistory[0];
    if (!latest) return;
    setBreadcrumbHistory((prev) => prev.slice(1));
    if (latest.fromSentenceId) {
      onSetDeepLinkedSentenceId(latest.fromSentenceId);
    }
    const targetEl = latest.fromElementId
      ? document.getElementById(latest.fromElementId)
      : null;
    if (targetEl) {
      targetEl.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({
        top: latest.fromWindowScrollY,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }
  };

  const commentatorOptions: SelectOption[] = useMemo(() => {
    const counts = new Map<string, { en: string; he: string; ka: string; count: number }>();
    for (const item of allCommentaries) {
      const existing = counts.get(item.commentatorEn) || {
        en: item.commentatorEn,
        he: item.commentatorHe,
        ka: item.commentatorKa,
        count: 0,
      };
      existing.count++;
      counts.set(item.commentatorEn, existing);
    }
    const list = Array.from(counts.values());
    return [
      {
        value: 'all',
        badgeHe: `כל המפרשים (${allCommentaries.length})`,
        label: `ყველა კომენტატორი (${allCommentaries.length})`,
        sublabel: `${list.length} კომენტატორი ამ დაფზე`,
      },
      ...list.map((c) => ({
        value: c.en,
        badgeHe: `${c.he} (${c.count})`,
        label: `${c.ka} — ${c.count}`,
        sublabel: c.en,
      })),
    ];
  }, [allCommentaries]);

  const categoryOptions: SelectOption[] = useMemo(
    () => [
      {
        value: 'all',
        badgeHe: 'הכל',
        label: `ყველა კატეგორია (${allCommentaries.length})`,
        sublabel: 'ყველა ტიპის კომენტარი და წყარო',
      },
      {
        value: 'Commentary',
        badgeHe: 'מפרשים',
        label: 'კლასიკური კომენტარები',
        sublabel: 'რაში, თოსაფოთი, ხავრუთა, შტაინზალცი, რაშბა, რიტბა, მაჰარშა',
      },
      {
        value: 'Halakhah',
        badgeHe: 'הלכה',
        label: 'ჰალახა და კოდექსები',
        sublabel: 'მიშნე თორა, ტური, შულხან არუხი, სმაგი',
      },
      {
        value: 'Chasidut',
        badgeHe: 'חסידות',
        label: 'ხასიდუთი, კაბალა და მუსარი',
        sublabel: 'სფათ ემეთი, ბენ იეჰოიადა, კდუშათ ლევი',
      },
      {
        value: 'Reference',
        badgeHe: 'מילון',
        label: 'ლექსიკონი და წყაროები',
        sublabel: 'ჯასტროუს ლექსიკონი და ტექსტოლოგიური შენიშვნები',
      },
    ],
    [allCommentaries.length]
  );

  const filteredTosafot = useMemo(() => {
    if (!commentarySearch.trim()) return tosafotList;
    const q = commentarySearch.trim().toLowerCase();
    return tosafotList.filter((t) => {
      const he = `${t.dibburHamatchil || ''} ${t.hebrewText || ''}`.toLowerCase();
      const ka = `${t.translationKa || ''} ${t.explanationKa || ''}`.toLowerCase();
      return he.includes(q) || ka.includes(q);
    });
  }, [tosafotList, commentarySearch]);

  const filteredRashi = useMemo(() => {
    if (!commentarySearch.trim()) return rashiList;
    const q = commentarySearch.trim().toLowerCase();
    return rashiList.filter((r) => {
      const he = `${r.dibburHamatchil || ''} ${r.hebrewText || ''}`.toLowerCase();
      const ka = `${r.translationKa || ''} ${r.explanationKa || ''}`.toLowerCase();
      return he.includes(q) || ka.includes(q);
    });
  }, [rashiList, commentarySearch]);

  const filteredCommentaries = useMemo(() => {
    return allCommentaries.filter((c) => {
      if (selectedCommentator !== 'all' && c.commentatorEn !== selectedCommentator) {
        return false;
      }
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'Commentary') {
          if (c.category !== 'Commentary' && c.category !== 'Quoting Commentary') return false;
        } else if (c.category !== selectedCategory) {
          return false;
        }
      }
      if (commentarySearch.trim()) {
        const q = commentarySearch.trim().toLowerCase();
        const matchHe = c.he.toLowerCase().includes(q);
        const matchEn = c.en.toLowerCase().includes(q);
        const matchKa = (commGeorgianMap[c.id] || c.translationKa || '').toLowerCase().includes(q);
        const matchComm =
          c.commentatorKa.toLowerCase().includes(q) ||
          c.commentatorHe.toLowerCase().includes(q) ||
          c.commentatorEn.toLowerCase().includes(q);
        if (!matchHe && !matchEn && !matchKa && !matchComm) return false;
      }
      return true;
    });
  }, [allCommentaries, selectedCommentator, selectedCategory, commentarySearch, commGeorgianMap]);

  const hasActiveFilters =
    commentarySearch.trim().length > 0 ||
    selectedCommentator !== 'all' ||
    selectedCategory !== 'all';

  const handleResetFilters = () => {
    setCommentarySearch('');
    setSelectedCommentator('all');
    setSelectedCategory('all');
    setVisibleCommCount(24);
  };

  const handleExpandAllEntries = () => {
    setCollapsedEntryIds({});
  };

  const handleCollapseAllEntries = () => {
    const next: Record<string, boolean> = {};
    tosafotList.forEach((t) => {
      next[`tos-${t.id}`] = true;
    });
    rashiList.forEach((r) => {
      next[`rashi-${r.id}`] = true;
    });
    filteredCommentaries.forEach((c) => {
      next[`comm-${c.id}`] = true;
    });
    setCollapsedEntryIds(next);
  };

  const hasAnyCollapsed = useMemo(
    () => Object.values(collapsedEntryIds).some(Boolean),
    [collapsedEntryIds]
  );

  const totalFilteredCount =
    filteredTosafot.length + filteredRashi.length + filteredCommentaries.length;

  const activeTabResultCount = useMemo(() => {
    if (activeExplorerTab === 'tosafot') return filteredTosafot.length;
    if (activeExplorerTab === 'rashi') return filteredRashi.length;
    if (activeExplorerTab === 'other') return filteredCommentaries.length;
    return totalFilteredCount;
  }, [
    activeExplorerTab,
    filteredTosafot.length,
    filteredRashi.length,
    filteredCommentaries.length,
    totalFilteredCount,
  ]);

  // Translate currently visible Sefaria commentaries incrementally without duplicate requests
  useEffect(() => {
    let cancelled = false;
    const batch = filteredCommentaries.slice(0, Math.min(visibleCommCount, filteredCommentaries.length));
    (async () => {
      let translatedInBatch = 0;
      for (const comm of batch) {
        if (cancelled || translatedInBatch >= 12) break;
        const rawKa = comm.translationKa || '';
        const needsTranslation =
          !rawKa ||
          containsLatinButNoGeorgian(rawKa) ||
          rawKa.includes('დააწკაპუნეთ ნებისმიერ სიტყვას');
        if (needsTranslation && !requestedTranslationIdsRef.current.has(comm.id)) {
          requestedTranslationIdsRef.current.add(comm.id);
          translatedInBatch++;
          const sourceStr = comm.en || comm.he;
          const fromLang = comm.en ? 'en' : 'iw';
          const translated = await translateToGeorgianLive(sourceStr, fromLang);
          if (!cancelled && translated) {
            setCommGeorgianMap((prev) => ({ ...prev, [comm.id]: translated }));
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filteredCommentaries, visibleCommCount]);

  // Scan Georgian/English text for Talmudic citations (e.g. 'Taanit 5a') and render interactive links
  const renderTextWithInteractiveCitations = (
    rawText: string,
    sourceLabelKa: string,
    dibburHe?: string,
    fromElementId?: string,
    fromSentenceId?: string
  ): React.ReactNode => {
    if (!rawText) return null;
    const citationPattern =
      /\b((?:Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh[_\s]+Hashanah|Taanit|Megillah|Chagigah|Yevamot|Ketubot|Gittin|Kiddushin|Bava[_\s]+Kamma|Bava[_\s]+Metzia|Bava[_\s]+Batra|Sanhedrin|Shevuot|Avodah[_\s]+Zarah|Zevachim|Menachot|Chullin|Niddah)\s+\d{1,3}[ab])\b/gi;

    const parts = rawText.split(citationPattern);
    if (parts.length === 1) return rawText;

    return parts.map((part, i) => {
      const m =
        /^(Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh[_\s]+Hashanah|Taanit|Megillah|Chagigah|Yevamot|Ketubot|Gittin|Kiddushin|Bava[_\s]+Kamma|Bava[_\s]+Metzia|Bava[_\s]+Batra|Sanhedrin|Shevuot|Avodah[_\s]+Zarah|Zevachim|Menachot|Chullin|Niddah)\s+(\d{1,3}[ab])$/i.exec(
          part.trim()
        );
      if (!m) {
        return <React.Fragment key={i}>{part}</React.Fragment>;
      }
      const rawTr = m[1].replace(/\s+/g, '_');
      const normalizedTr =
        rawTr.toLowerCase() === 'rosh_hashanah'
          ? 'Rosh_Hashanah'
          : rawTr.charAt(0).toUpperCase() + rawTr.slice(1);
      const targetDaf = m[2].toLowerCase();
      const citeEn = `${normalizedTr.replace(/_/g, ' ')} ${targetDaf}`;
      const dl: TosafotDeepLinkRef = {
        id: `inline-text-cite-${normalizedTr}-${targetDaf}-${i}`,
        citeHe: citeEn,
        citeEn,
        tractateId: normalizedTr,
        dafId: targetDaf,
        targetSectionId: 'daf-section-gemara',
        targetSectionLabelKa: `${citeEn}`,
        targetSentenceId: dafData.gemara[0]?.id || 'g-1',
        targetSnippetHe: dafData.gemara[0]?.hebrewText?.slice(0, 48) || '',
      };

      const tapKey = `txt-${fromElementId || 'sec'}-${dl.id}`;
      const isTapped = activeTappedCiteKey === tapKey;

      return (
        <span key={i} className="inline-flex items-center gap-1 mx-0.5 align-baseline">
          <span
            role="button"
            tabIndex={0}
            data-jump-reference={citeEn}
            onMouseEnter={(e) => onShowTosafotCitationTooltip(e, dl)}
            onMouseLeave={onHideTosafotCitationTooltip}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const rectObj = {
                left: rect.left,
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
              };
              setActiveTappedCiteKey(tapKey);
              setActiveTappedCiteRect(rectObj);
              handleJumpToCitedReference(
                dl,
                sourceLabelKa,
                dibburHe,
                fromElementId,
                fromSentenceId,
                rectObj
              );
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const rectObj = {
                  left: rect.left,
                  top: rect.top,
                  right: rect.right,
                  bottom: rect.bottom,
                  width: rect.width,
                  height: rect.height,
                };
                handleJumpToCitedReference(
                  dl,
                  sourceLabelKa,
                  dibburHe,
                  fromElementId,
                  fromSentenceId,
                  rectObj
                );
              }
            }}
            className="text-[#1545C8] dark:text-[#C69E4B] hover:underline font-mono text-[12px] font-bold cursor-pointer transition-colors"
            title={`წყაროზე გადასვლა (${citeEn})`}
          >
            {part}
          </span>
          {isTapped && (
            <CrystalDiamondJumpButton
              labelKa={`წყარო: ${citeEn}`}
              citeHe={dl.citeHe}
              anchorRect={activeTappedCiteRect}
              isDark={isDark}
              onClick={(e) => {
                e.stopPropagation();
                handleJumpToCitedReference(
                  dl,
                  sourceLabelKa,
                  dibburHe,
                  fromElementId,
                  fromSentenceId
                );
              }}
            />
          )}
        </span>
      );
    });
  };

  // --- Shared Surface Tokens (Cohesive Archival Light & Midnight Walnut Dark) ---
  const panelSurface = isDark
    ? 'bg-[#1D1510]/95 border-[#C49A6C]/25 text-[#F6EFE4]'
    : 'bg-[#F7F1E3] border-[#8B5A2B]/25 text-[#22170E]';
  const cardSurface = isDark
    ? 'bg-[#251B14] border-[#C49A6C]/20 text-[#F6EFE4]'
    : 'bg-[#FFFDF8] border-[#8B5A2B]/20 text-[#22170E]';
  const subtleSurface = isDark
    ? 'bg-[#17110C] border-[#C49A6C]/20 text-[#E8D8C3]'
    : 'bg-[#F2E9D6] border-[#8B5A2B]/20 text-[#3B2616]';
  const mutedText = isDark ? 'text-[#CBB89D]' : 'text-[#6A4F38]';
  const accentText = isDark ? 'text-[#F5B951]' : 'text-[#8B4D18]';
  const hairlineRule = isDark ? 'border-[#C49A6C]/20' : 'border-[#8B5A2B]/18';
  const iconButtonClass = isDark
    ? 'min-h-[38px] min-w-[38px] rounded-xl border border-[#C49A6C]/25 bg-[#2B1F16] hover:bg-[#38281D] text-[#F2E2CC] flex items-center justify-center transition-colors cursor-pointer shrink-0'
    : 'min-h-[38px] min-w-[38px] rounded-xl border border-[#8B5A2B]/25 bg-[#FFFDF8] hover:bg-[#F2E9D6] text-[#3B2313] flex items-center justify-center transition-colors cursor-pointer shrink-0';

  const animDuration = prefersReducedMotion ? 0.01 : 0.24;

  return (
    <div
      data-below-daf-root="true"
      className="w-full max-w-5xl mx-auto space-y-4 sm:space-y-5 pb-20 px-0.5 sm:px-0 min-w-0 overflow-x-hidden"
    >
      {/* ===================================================================== */}
      {/* 1. PERSONAL COMMENTS & DISCUSSION PANEL (ALWAYS ACCESSIBLE BELOW DAF) */}
      {/* ===================================================================== */}
      <section
        id="daf-section-personal-comments"
        aria-label="კომენტარები და შენიშვნები"
        className={`rounded-2xl border p-4 sm:p-5 shadow-sm min-w-0 ${panelSurface}`}
      >
        {/* Responsive Header: stacks cleanly on phones, horizontal on tablet/desktop */}
        <div className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3.5 border-b ${hairlineRule}`}>
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#6B4226] text-[#FAF5EB] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h3 className="text-base sm:text-lg font-bold tracking-tight leading-snug">
                  კომენტარები და შენიშვნები
                </h3>
                <span className={`text-xs font-semibold tabular-nums ${mutedText}`}>
                  {currentDafNotes.length} ამ დაფზე
                  {notes.length !== currentDafNotes.length ? ` · ${notes.length} სულ` : ''}
                </span>
              </div>
              <p className={`text-xs mt-0.5 leading-relaxed ${mutedText}`}>
                {tractateNameKa} {dafData.dafId} — ჩაიწერეთ საკუთარი განმარტებები, კითხვები და პასუხები
              </p>
            </div>
          </div>

          {/* Scope Toggle + Add Trigger */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="კომენტარების არეალი"
              className={`inline-flex rounded-xl border p-0.5 gap-0.5 ${subtleSurface}`}
            >
              <button
                type="button"
                aria-pressed={notesScope === 'daf'}
                onClick={() => setNotesScope('daf')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  notesScope === 'daf'
                    ? 'bg-[#6B4226] text-[#FAF5EB] shadow-2xs'
                    : isDark
                      ? 'text-[#E8D8C3] hover:bg-white/5'
                      : 'text-[#3B2313] hover:bg-black/5'
                }`}
              >
                ამ დაფზე ({currentDafNotes.length})
              </button>
              <button
                type="button"
                aria-pressed={notesScope === 'all'}
                onClick={() => setNotesScope('all')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  notesScope === 'all'
                    ? 'bg-[#6B4226] text-[#FAF5EB] shadow-2xs'
                    : isDark
                      ? 'text-[#E8D8C3] hover:bg-white/5'
                      : 'text-[#3B2313] hover:bg-black/5'
                }`}
              >
                ყველა ({notes.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setComposerOpen((prev) => !prev);
                setComposerError('');
                if (!composerOpen) {
                  setTimeout(() => composerInputRef.current?.focus(), 60);
                }
              }}
              aria-expanded={composerOpen}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] text-[#FAF5EB] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              <span>{composerOpen ? 'დახურვა' : 'ახალი კომენტარი'}</span>
            </button>
          </div>
        </div>

        {/* Live Status Confirmation Banner */}
        <AnimatePresence>
          {statusFeedback && (
            <motion.div
              key="comment-status-banner"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: animDuration }}
              className={`mt-3 px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                isDark
                  ? 'bg-emerald-950/60 border-emerald-500/35 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-600/30 text-emerald-900'
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusFeedback}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Comment Composer (Mobile-Keyboard Safe) */}
        <AnimatePresence initial={false}>
          {composerOpen && (
            <motion.form
              key="inline-comment-composer"
              onSubmit={handleSubmitNewComment}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: animDuration, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className={`mt-3.5 rounded-xl border p-3.5 sm:p-4 space-y-3 ${cardSurface}`}>
                {/* Section Target Selector */}
                <div className="space-y-1.5">
                  <span className={`block text-xs font-semibold ${mutedText}`}>
                    სექცია დაფზე
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMENT_SECTION_TARGETS.map((sec) => {
                      const active = composerSection === sec.value;
                      return (
                        <button
                          key={sec.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setComposerSection(sec.value)}
                          className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#6B4226] text-[#FAF5EB] border-[#6B4226]'
                              : isDark
                                ? 'bg-[#1D1510] border-[#C49A6C]/25 text-[#E8D8C3] hover:border-[#C49A6C]/50'
                                : 'bg-[#F7F1E3] border-[#8B5A2B]/25 text-[#3B2313] hover:border-[#8B5A2B]/55'
                          }`}
                        >
                          {sec.labelKa}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Comment Input Textarea */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="below-daf-new-comment-input"
                    className="sr-only"
                  >
                    ახალი კომენტარი
                  </label>
                  <textarea
                    id="below-daf-new-comment-input"
                    ref={composerInputRef}
                    data-below-daf-textarea="true"
                    rows={3}
                    dir="auto"
                    value={composerText}
                    onChange={(e) => {
                      setComposerText(e.target.value);
                      if (composerError) setComposerError('');
                    }}
                    placeholder={`დაწერეთ კომენტარი, შენიშვნა ან კითხვა (${tractateNameKa} ${dafData.dafId})...`}
                    className={`w-full min-h-[88px] p-3 rounded-xl border leading-relaxed outline-none resize-y transition-colors focus:ring-2 focus:ring-[#8B5A2B]/40 ${
                      isDark
                        ? 'bg-[#17110C] border-[#C49A6C]/30 text-[#FAF5EB] placeholder:text-[#CBB89D]/60'
                        : 'bg-[#FFFDF8] border-[#8B5A2B]/30 text-[#22170E] placeholder:text-[#6A4F38]/65'
                    }`}
                  />
                  {composerError && (
                    <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {composerError}
                    </p>
                  )}
                </div>

                {/* Composer Action Row */}
                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                  <span className={`text-[11px] ${mutedText}`}>
                    {currentUserName ? `ავტორი: ${currentUserName}` : 'ინახება ავტომატურად თქვენს მოწყობილობაში'}
                  </span>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setComposerError('');
                      }}
                      className={`min-h-[42px] px-4 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        isDark
                          ? 'border-[#C49A6C]/30 text-[#E8D8C3] hover:bg-white/5'
                          : 'border-[#8B5A2B]/30 text-[#3B2313] hover:bg-black/5'
                      }`}
                    >
                      გაუქმება
                    </button>
                    <button
                      type="submit"
                      disabled={!composerText.trim()}
                      className="min-h-[42px] px-5 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] disabled:opacity-45 disabled:cursor-not-allowed text-[#FAF5EB] text-xs font-bold cursor-pointer transition-colors"
                    >
                      კომენტარის შენახვა
                    </button>
                  </div>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Comments List or Thoughtful Empty State */}
        <div className="mt-4">
          {visibleNotes.length === 0 ? (
            <div className={`rounded-xl border border-dashed p-5 sm:p-6 text-center space-y-3 ${subtleSurface}`}>
              <p className="text-sm font-semibold">
                {notesScope === 'daf'
                  ? `${tractateNameKa} ${dafData.dafId} — კომენტარები ჯერ არ არის`
                  : 'ჯერ არ გაქვთ ჩაწერილი კომენტარები'}
              </p>
              <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedText}`}>
                დაამატეთ პირადი შენიშვნა, განმარტება ან სასწავლო კითხვა — კომენტარი პირდაპირ დაუკავშირდება ამ დაფს.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {!composerOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(true);
                      setTimeout(() => composerInputRef.current?.focus(), 60);
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] text-[#FAF5EB] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    <span>პირველი კომენტარის დამატება</span>
                  </button>
                )}
                {notesScope === 'daf' && notes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNotesScope('all')}
                    className={`min-h-[42px] px-4 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      isDark
                        ? 'border-[#C49A6C]/35 text-[#E8D8C3] hover:bg-white/5'
                        : 'border-[#8B5A2B]/35 text-[#3B2313] hover:bg-black/5'
                    }`}
                  >
                    ყველა დაფის ნახვა ({notes.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleNotes.map((n) => {
                const isEditing = editingNoteId === n.id;
                const isConfirmingDelete = confirmDeleteNoteId === n.id;
                const isReplying = replyingToNoteId === n.id;
                const replies = n.replies || [];
                const isLongNote = (n.noteText || '').length > LONG_NOTE_CHAR_LIMIT;
                const isLongExpanded = Boolean(expandedLongNotes[n.id]);
                const displayedText =
                  isLongNote && !isLongExpanded
                    ? `${n.noteText.slice(0, LONG_NOTE_CHAR_LIMIT).trimEnd()}…`
                    : n.noteText;
                const showHebrewQuote =
                  Boolean(n.hebrewSnippet) &&
                  n.hebrewSnippet.trim() !== n.word.trim();
                const isDifferentDaf =
                  n.tractateId !== dafData.tractateId || n.dafId !== dafData.dafId;

                return (
                  <article
                    key={n.id}
                    data-personal-comment-card="true"
                    className={`rounded-xl border p-3.5 sm:p-4 space-y-3 min-w-0 max-w-full ${cardSurface}`}
                  >
                    {/* Card Header: Author/Context + Timestamp (clean wrapping, zero collision) */}
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between min-w-0">
                      <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-xs font-bold">
                          {n.authorName || 'პირადი შენიშვნა'}
                        </span>
                        <span className={`text-xs ${mutedText}`} aria-hidden="true">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJumpToNotePassage(n)}
                          className={`text-xs font-semibold hover:underline cursor-pointer text-left break-words ${accentText}`}
                          title={
                            isDifferentDaf
                              ? `გადასვლა დაფზე (${n.tractateId.replace(/_/g, ' ')} ${n.dafId})`
                              : 'დაფზე მონაკვეთის ჩვენება'
                          }
                        >
                          <span dir="auto">{n.word}</span>
                          {notesScope === 'all' && (
                            <span className={`ml-1.5 font-normal ${mutedText}`}>
                              ({n.tractateId.replace(/_/g, ' ')} {n.dafId})
                            </span>
                          )}
                        </button>
                      </div>

                      <div className={`text-[11px] tabular-nums shrink-0 ${mutedText}`}>
                        <span>{n.createdAt}</span>
                        {n.updatedAt && (
                          <span className="ml-1.5 opacity-85">(რედაქტირებულია)</span>
                        )}
                      </div>
                    </div>

                    {/* Linked Hebrew Passage Quote (if available) */}
                    {showHebrewQuote && !isEditing && (
                      <div
                        dir="rtl"
                        lang="he"
                        className={`font-serif text-right text-sm leading-relaxed rounded-lg px-3 py-2 border break-words ${subtleSurface}`}
                      >
                        {n.hebrewSnippet}
                      </div>
                    )}

                    {/* Body or Inline Edit Form */}
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div>
                          <label
                            htmlFor={`edit-note-section-${n.id}`}
                            className={`block text-[11px] font-semibold mb-1 ${mutedText}`}
                          >
                            სექცია / სათაური
                          </label>
                          <input
                            id={`edit-note-section-${n.id}`}
                            type="text"
                            dir="auto"
                            value={editingNoteSection}
                            onChange={(e) => setEditingNoteSection(e.target.value)}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-sm outline-none ${
                              isDark
                                ? 'bg-[#17110C] border-[#C49A6C]/35 text-[#FAF5EB]'
                                : 'bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#22170E]'
                            }`}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-note-body-${n.id}`}
                            className={`block text-[11px] font-semibold mb-1 ${mutedText}`}
                          >
                            კომენტარის ტექსტი
                          </label>
                          <textarea
                            id={`edit-note-body-${n.id}`}
                            data-below-daf-textarea="true"
                            rows={3}
                            dir="auto"
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                            className={`w-full min-h-[84px] p-3 rounded-xl border leading-relaxed outline-none resize-y ${
                              isDark
                                ? 'bg-[#17110C] border-[#C49A6C]/35 text-[#FAF5EB]'
                                : 'bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#22170E]'
                            }`}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(null);
                              setEditingNoteText('');
                              setEditingNoteSection('');
                            }}
                            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold cursor-pointer ${
                              isDark
                                ? 'border-[#C49A6C]/30 text-[#E8D8C3]'
                                : 'border-[#8B5A2B]/30 text-[#3B2313]'
                            }`}
                          >
                            გაუქმება
                          </button>
                          <button
                            type="button"
                            disabled={!editingNoteText.trim()}
                            onClick={() => handleSaveEditNote(n.id)}
                            className="min-h-[40px] px-4 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] disabled:opacity-45 text-[#FAF5EB] text-xs font-bold cursor-pointer"
                          >
                            შენახვა
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 min-w-0">
                        <p
                          dir="auto"
                          className="text-sm leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
                        >
                          {displayedText}
                        </p>
                        {isLongNote && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLongNotes((prev) => ({
                                ...prev,
                                [n.id]: !prev[n.id],
                              }))
                            }
                            className={`text-xs font-bold hover:underline cursor-pointer ${accentText}`}
                          >
                            {isLongExpanded ? 'შეკეცვა' : 'სრულად წაკითხვა'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Dedicated Bottom Action Bar (comfortable mobile targets, zero overlap with text) */}
                    {!isEditing && (
                      <div className={`flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t ${hairlineRule}`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onAddNoteReply && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingToNoteId(isReplying ? null : n.id);
                                setReplyDraftText('');
                                setConfirmDeleteNoteId(null);
                              }}
                              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isReplying
                                  ? 'bg-[#6B4226] text-[#FAF5EB]'
                                  : isDark
                                    ? 'text-[#E8D8C3] hover:bg-white/5'
                                    : 'text-[#3B2313] hover:bg-black/5'
                              }`}
                            >
                              <Reply className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                პასუხი{replies.length > 0 ? ` (${replies.length})` : ''}
                              </span>
                            </button>
                          )}

                          {onUpdateNote && (
                            <button
                              type="button"
                              onClick={() => handleStartEditNote(n)}
                              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isDark
                                  ? 'text-[#E8D8C3] hover:bg-white/5'
                                  : 'text-[#3B2313] hover:bg-black/5'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5 shrink-0" />
                              <span>რედაქტირება</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onOpenSectionFullscreen(
                                n.id,
                                n.word,
                                `პირადი კომენტარი (${n.createdAt})`,
                                [
                                  makeInteractiveSentence(
                                    n.id,
                                    'meforshim',
                                    n.hebrewSnippet || n.word,
                                    n.noteText,
                                    n.noteText
                                  ),
                                ],
                                false
                              )
                            }
                            className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isDark
                                ? 'text-[#E8D8C3] hover:bg-white/5'
                                : 'text-[#3B2313] hover:bg-black/5'
                            }`}
                            title="მთელ ეკრანზე გახსნა"
                          >
                            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="hidden sm:inline">სრულად</span>
                          </button>
                        </div>

                        {/* Two-step Delete Confirmation */}
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                              წავშალოთ?
                            </span>
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteNote(n.id)}
                              className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                            >
                              წაშლა
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNoteId(null)}
                              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                isDark
                                  ? 'border-[#C49A6C]/30 text-[#E8D8C3]'
                                  : 'border-[#8B5A2B]/30 text-[#3B2313]'
                              }`}
                            >
                              არა
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNoteId(n.id)}
                            aria-label="კომენტარის წაშლა"
                            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>წაშლა</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Nested Replies & Reply Composer */}
                    {(replies.length > 0 || isReplying) && (
                      <div className={`ms-1 sm:ms-4 ps-3 sm:ps-4 border-s space-y-2.5 pt-1 ${hairlineRule}`}>
                        {replies.map((reply) => {
                          const rKey = `${n.id}:${reply.id}`;
                          const isEditingReply = editingReplyKey === rKey;
                          const isConfirmingDelReply = confirmDeleteReplyKey === rKey;
                          return (
                            <div
                              key={reply.id}
                              data-personal-comment-reply="true"
                              className={`rounded-xl border p-3 space-y-2 min-w-0 ${subtleSurface}`}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                                <span className="text-xs font-bold">
                                  {reply.authorName || 'პასუხი'}
                                </span>
                                <span className={`text-[11px] tabular-nums ${mutedText}`}>
                                  {reply.createdAt}
                                  {reply.updatedAt ? ' (რედაქტირებულია)' : ''}
                                </span>
                              </div>

                              {isEditingReply ? (
                                <div className="space-y-2">
                                  <textarea
                                    data-below-daf-textarea="true"
                                    rows={2}
                                    dir="auto"
                                    value={editingReplyText}
                                    onChange={(e) => setEditingReplyText(e.target.value)}
                                    className={`w-full p-2.5 rounded-lg border leading-relaxed outline-none resize-y ${
                                      isDark
                                        ? 'bg-[#251B14] border-[#C49A6C]/35 text-[#FAF5EB]'
                                        : 'bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#22170E]'
                                    }`}
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingReplyKey(null);
                                        setEditingReplyText('');
                                      }}
                                      className="min-h-[36px] px-3 rounded-lg border border-current/25 text-xs font-semibold cursor-pointer"
                                    >
                                      გაუქმება
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!editingReplyText.trim()}
                                      onClick={() => handleSaveEditReply(n.id, reply.id)}
                                      className="min-h-[36px] px-3.5 rounded-lg bg-[#6B4226] text-[#FAF5EB] disabled:opacity-45 text-xs font-bold cursor-pointer"
                                    >
                                      შენახვა
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p
                                    dir="auto"
                                    className="text-xs sm:text-sm leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-wrap"
                                  >
                                    {reply.text}
                                  </p>
                                  {(onUpdateNoteReply || onDeleteNoteReply) && (
                                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                                      {onUpdateNoteReply && !isConfirmingDelReply && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingReplyKey(rKey);
                                            setEditingReplyText(reply.text);
                                            setConfirmDeleteReplyKey(null);
                                          }}
                                          className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                            isDark ? 'hover:bg-white/5' : 'hover:bg-black/5'
                                          }`}
                                        >
                                          რედაქტირება
                                        </button>
                                      )}
                                      {onDeleteNoteReply &&
                                        (isConfirmingDelReply ? (
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => handleConfirmDeleteReply(n.id, reply.id)}
                                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                            >
                                              წაშლა
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteReplyKey(null)}
                                              className="min-h-[32px] px-2 rounded-lg border border-current/25 text-[11px] font-semibold cursor-pointer"
                                            >
                                              არა
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteReplyKey(rKey)}
                                            className="min-h-[32px] px-2 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                          >
                                            წაშლა
                                          </button>
                                        ))}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}

                        {isReplying && onAddNoteReply && (
                          <form
                            onSubmit={(e) => handleSubmitReply(e, n.id)}
                            className="space-y-2 pt-1"
                          >
                            <textarea
                              data-below-daf-textarea="true"
                              rows={2}
                              dir="auto"
                              value={replyDraftText}
                              onChange={(e) => setReplyDraftText(e.target.value)}
                              placeholder="დაწერეთ პასუხი ამ კომენტარზე..."
                              className={`w-full min-h-[72px] p-2.5 rounded-xl border leading-relaxed outline-none resize-y ${
                                isDark
                                  ? 'bg-[#17110C] border-[#C49A6C]/35 text-[#FAF5EB] placeholder:text-[#CBB89D]/60'
                                  : 'bg-[#FFFDF8] border-[#8B5A2B]/35 text-[#22170E] placeholder:text-[#6A4F38]/65'
                              }`}
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingToNoteId(null);
                                  setReplyDraftText('');
                                }}
                                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                                  isDark
                                    ? 'border-[#C49A6C]/30 text-[#E8D8C3]'
                                    : 'border-[#8B5A2B]/30 text-[#3B2313]'
                                }`}
                              >
                                გაუქმება
                              </button>
                              <button
                                type="submit"
                                disabled={!replyDraftText.trim()}
                                className="min-h-[38px] px-4 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] disabled:opacity-45 text-[#FAF5EB] text-xs font-bold cursor-pointer"
                              >
                                პასუხის დამატება
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. LATE-ERA & CONTEMPORARY POSKIM MASTER GRID                         */}
      {/* ===================================================================== */}
      <section
        id="daf-section-poskim-grid"
        className={
          maximizedMainPanel === 'poskim-grid'
            ? `fixed inset-2 z-[260] overflow-y-auto rounded-2xl border p-4 sm:p-6 shadow-2xl ${panelSurface}`
            : `rounded-2xl border p-4 sm:p-5 shadow-sm min-w-0 ${panelSurface}`
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${subtleSurface}`}>
              <Scale className={`w-5 h-5 ${accentText}`} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-bold leading-snug break-words">
                ბოლო ეპოქის ჰალახის კანონმდებელთა ბადე
              </h3>
              <p className={`text-xs mt-0.5 leading-relaxed ${mutedText}`}>
                სეფარადული და აშკენაზური ფოსკიმები ·{' '}
                <span dir="rtl" lang="he" className="below-daf-rtl-wrap font-serif">
                  פוסקי ספרד ואשכנז
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            <button
              type="button"
              aria-expanded={showPoskimGridOnDaf}
              onClick={() => setShowPoskimGridOnDaf((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] text-[#FAF5EB] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>{showPoskimGridOnDaf ? 'ბადის დაკეცვა' : 'ბადის გაშლა'}</span>
              {showPoskimGridOnDaf ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPoskimGridOnDaf(true);
                setMaximizedMainPanel((prev) =>
                  prev === 'poskim-grid' ? null : 'poskim-grid'
                );
              }}
              className={iconButtonClass}
              title={maximizedMainPanel === 'poskim-grid' ? 'ჩაკეცვა' : 'მთელ ეკრანზე გახსნა'}
              aria-label={maximizedMainPanel === 'poskim-grid' ? 'ჩაკეცვა' : 'მთელ ეკრანზე გახსნა'}
            >
              {maximizedMainPanel === 'poskim-grid' ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {showPoskimGridOnDaf && (
            <motion.div
              key="poskim-grid-collapse"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: animDuration, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden pt-4"
            >
              <PoskimHalachaMasterGrid
                dafData={dafData}
                tractateNameHe={tractateNameHe}
                tractateNameKa={tractateNameKa}
                isDark={isDark}
                compactOnDaf
                onHighlightSentence={(sentId) => {
                  if (sentId) onSetDeepLinkedSentenceId(sentId);
                }}
                onOpenFullscreen={(fs) => {
                  onOpenSectionFullscreen(
                    'poskim-fs',
                    fs.subtitle || tractateNameHe,
                    fs.title,
                    [
                      makeInteractiveSentence(
                        'poskim-fs-sent',
                        'meforshim',
                        fs.hebrewText || fs.title,
                        fs.georgianText,
                        fs.georgianText
                      ),
                    ],
                    false
                  );
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* ===================================================================== */}
      {/* 3. TALMUD COMMENTARIES EXPLORER (TOSAFOT, RASHI & SEFARIA MEFORSHIM)  */}
      {/* ===================================================================== */}
      <section
        id="daf-section-sefaria-all"
        aria-label="დაფის კომენტარები"
        className={
          maximizedMainPanel === 'sefaria-all'
            ? `fixed inset-2 z-[260] overflow-y-auto overflow-x-hidden rounded-2xl border p-4 sm:p-6 shadow-2xl space-y-4 ${panelSurface}`
            : `relative z-20 rounded-2xl border p-4 sm:p-6 shadow-sm space-y-4 min-w-0 ${panelSurface}`
        }
      >
        {/* Top Explorer Header */}
        <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-3.5 border-b ${hairlineRule}`}>
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#6B4226] text-[#FAF5EB] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base sm:text-lg font-bold tracking-tight leading-snug">
                თოსაფოთი, რაში და დაფის კომენტატორები
              </h3>
              <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
                <span className="tabular-nums">
                  {tosafotList.length} თოსაფოთი · {rashiList.length} რაში · {allCommentaries.length} სხვა კომენტარი
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!minimizedMainPanels['sefaria-all'] && totalFilteredCount > 0 && (
              <button
                type="button"
                onClick={hasAnyCollapsed ? handleExpandAllEntries : handleCollapseAllEntries}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-[#2B1F16] hover:bg-[#38281D] border-[#C49A6C]/25 text-[#F6EFE4]'
                    : 'bg-[#FFFDF8] hover:bg-[#F2E9D6] border-[#8B5A2B]/25 text-[#22170E]'
                }`}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${
                    hasAnyCollapsed ? '-rotate-90' : 'rotate-0'
                  }`}
                />
                <span>{hasAnyCollapsed ? 'ყველას გაშლა' : 'ყველას დაკეცვა'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setMinimizedMainPanels((prev) => ({
                  ...prev,
                  ['sefaria-all']: !prev['sefaria-all'],
                }))
              }
              aria-expanded={!minimizedMainPanels['sefaria-all']}
              title={minimizedMainPanels['sefaria-all'] ? 'სექციის გაშლა' : 'სექციის ჩაკეცვა'}
              aria-label={minimizedMainPanels['sefaria-all'] ? 'სექციის გაშლა' : 'სექციის ჩაკეცვა'}
              className={iconButtonClass}
            >
              {minimizedMainPanels['sefaria-all'] ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setMaximizedMainPanel((prev) =>
                  prev === 'sefaria-all' ? null : 'sefaria-all'
                )
              }
              title={maximizedMainPanel === 'sefaria-all' ? 'ჩვეულებრივ ზომაზე დაბრუნება' : 'მთელ ეკრანზე გახსნა'}
              aria-label={maximizedMainPanel === 'sefaria-all' ? 'ჩვეულებრივ ზომაზე დაბრუნება' : 'მთელ ეკრანზე გახსნა'}
              className={iconButtonClass}
            >
              {maximizedMainPanel === 'sefaria-all' ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Breadcrumb Jump-Back Trail (when user jumped to a cited source) */}
        {breadcrumbHistory.length > 0 && !minimizedMainPanels['sefaria-all'] && (
          <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${subtleSurface}`}>
            <div className="min-w-0 flex-1 leading-snug">
              <span className="font-bold">ბოლო გადასვლა:</span>{' '}
              <span className={mutedText}>
                {breadcrumbHistory[0].viaSourceKa} → {breadcrumbHistory[0].targetCiteEn}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleReturnToBreadcrumb}
                className="min-h-[34px] px-3 rounded-lg bg-[#6B4226] text-[#FAF5EB] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CornerUpLeft className="w-3.5 h-3.5" />
                <span>დაბრუნება</span>
              </button>
              <button
                type="button"
                onClick={() => setBreadcrumbHistory([])}
                aria-label="ისტორიის დახურვა"
                className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Explorer Body */}
        {!minimizedMainPanels['sefaria-all'] && (
          <div className="space-y-4 min-w-0">
            {/* Segmented Section Tabs (horizontal scroll on narrow phones, wrap on desktop) */}
            <div
              role="tablist"
              aria-label="კომენტარების კატეგორიები"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap"
            >
              {(
                [
                  {
                    id: 'all',
                    label: 'ყველა',
                    count: totalFilteredCount,
                  },
                  {
                    id: 'tosafot',
                    label: 'თოსაფოთი',
                    count: filteredTosafot.length,
                  },
                  {
                    id: 'rashi',
                    label: 'რაში',
                    count: filteredRashi.length,
                  },
                  {
                    id: 'other',
                    label: 'სხვა კომენტარები',
                    count: filteredCommentaries.length,
                  },
                ] as const
              ).map((tab) => {
                const active = activeExplorerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveExplorerTab(tab.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6B4226] text-[#FAF5EB] border-[#6B4226] shadow-2xs'
                        : isDark
                          ? 'bg-[#251B14] hover:bg-[#31241B] text-[#EED9B9] border-[#C49A6C]/25'
                          : 'bg-[#FFFDF8] hover:bg-[#F2E9D6] text-[#2C1A10] border-[#8B5A2B]/25'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums text-[11px] font-semibold ${
                        active ? 'text-[#FAF5EB]/85' : mutedText
                      }`}
                    >
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Filter Toolbar */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Search Box */}
              <div className="md:col-span-4 flex flex-col justify-end min-w-0">
                <label
                  htmlFor="below-daf-commentary-search"
                  className={`block text-[11px] font-bold mb-1 ${mutedText}`}
                >
                  ძიება კომენტარებში
                </label>
                <div
                  className={`flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border transition-colors focus-within:ring-2 focus-within:ring-[#8B5A2B]/35 ${cardSurface}`}
                >
                  <Search className={`w-4 h-4 shrink-0 ${mutedText}`} />
                  <input
                    id="below-daf-commentary-search"
                    data-below-daf-search="true"
                    type="text"
                    dir="auto"
                    value={commentarySearch}
                    onChange={(e) => setCommentarySearch(e.target.value)}
                    placeholder="სიტყვა, ებრაული ფრაზა ან წყარო..."
                    className="flex-1 min-w-0 bg-transparent text-sm sm:text-xs outline-none py-2"
                  />
                  {commentarySearch && (
                    <button
                      type="button"
                      onClick={() => setCommentarySearch('')}
                      aria-label="ძიების გასუფთავება"
                      className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0 ${mutedText}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <VoiceSearchMicButton
                    onTranscript={(text) => setCommentarySearch(text)}
                    isDark={isDark}
                    size="sm"
                  />
                </div>
              </div>

              {/* Commentator Selector */}
              <div className="md:col-span-4 min-w-0">
                <SearchableSelect
                  label="კომენტატორი (מפרש)"
                  value={selectedCommentator}
                  options={commentatorOptions}
                  onChange={(val) => {
                    setSelectedCommentator(val);
                    setVisibleCommCount(24);
                  }}
                  placeholder="აირჩიეთ კომენტატორი..."
                  isDark={isDark}
                />
              </div>

              {/* Category Selector */}
              <div className="md:col-span-4 min-w-0">
                <SearchableSelect
                  label="კატეგორია (קטגוריה)"
                  value={selectedCategory}
                  options={categoryOptions}
                  onChange={(val) => {
                    setSelectedCategory(val);
                    setVisibleCommCount(24);
                  }}
                  placeholder="აირჩიეთ კატეგორია..."
                  isDark={isDark}
                />
              </div>
            </div>

            {/* Active Filter Reset Strip */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={mutedText}>
                  ნაპოვნია: <strong className="tabular-nums">{activeTabResultCount}</strong> კომენტარი
                </span>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isDark
                      ? 'border-[#C49A6C]/30 text-[#F5B951] hover:bg-white/5'
                      : 'border-[#8B5A2B]/30 text-[#8B4D18] hover:bg-black/5'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ფილტრების გასუფთავება</span>
                </button>
              </div>
            )}

            {/* Empty State When Active Tab Has 0 Commentaries */}
            {activeTabResultCount === 0 ? (
              <div className={`rounded-xl border border-dashed p-6 text-center space-y-3 ${subtleSurface}`}>
                <BookOpen className={`w-6 h-6 mx-auto opacity-60 ${accentText}`} />
                <p className="text-sm font-semibold">
                  {hasActiveFilters
                    ? 'მოძიებული ფილტრებით კომენტარები ვერ მოიძებნა'
                    : 'ამ კატეგორიაში კომენტარები ჯერ არ არის ჩატვირთული'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="min-h-[40px] px-4 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] text-[#FAF5EB] text-xs font-bold cursor-pointer"
                  >
                    ფილტრების გასუფთავება
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5 min-w-0">
                {/* =========================================================== */}
                {/* SECTION A: TOSAFOT COMMENTARY CARDS                         */}
                {/* =========================================================== */}
                {(activeExplorerTab === 'all' || activeExplorerTab === 'tosafot') &&
                  filteredTosafot.length > 0 && (
                    <div className="space-y-3 min-w-0">
                      <div className={`flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t ${hairlineRule}`}>
                        <h4 className={`text-sm font-bold ${accentText}`}>
                          თოსაფოთი ·{' '}
                          <span dir="rtl" lang="he" className="below-daf-rtl-wrap font-serif">
                            תוספות
                          </span>{' '}
                          <span className="tabular-nums opacity-80">({filteredTosafot.length})</span>
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-3.5 min-w-0">
                        {filteredTosafot.map((tos, idx) => {
                          const entryKey = `tos-${tos.id}`;
                          const isExpanded = !collapsedEntryIds[entryKey];
                          const isTargetHighlighted = deepLinkedSentenceId === tos.id;
                          const isCrossLinked =
                            isTargetHighlighted ||
                            (liveCrossHighlightEnabled && crossLinkedIds.has(tos.id));
                          const letterHe = HEBREW_INDEX_LETTERS[idx] || String(idx + 1);
                          const combinedLen =
                            (tos.hebrewText?.length || 0) + (tos.translationKa?.length || 0);
                          const isVeryLong = combinedLen > LONG_COMMENTARY_CHAR_LIMIT;
                          const isFullyShown = Boolean(expandedLongEntries[entryKey]);

                          const handleSelectSegment = (e: React.MouseEvent<HTMLElement>) => {
                            const targetEl = e.currentTarget;
                            onSetDeepLinkedSentenceId(tos.id);
                            onHoverSentence(tos);
                            const rect = targetEl.getBoundingClientRect();
                            const leadWord =
                              tos.dibburHamatchil ||
                              (tos.hebrewText || '').split(/\s+/)[0] ||
                              'תוספות';
                            onSelectWordOrSentence?.(leadWord, tos, rect, 'sentence-ka');
                            onOpenWordNote?.();
                          };

                          return (
                            <article
                              key={tos.id}
                              id={`commentary-card-tos-${tos.id}`}
                              data-commentary-card="tosafot"
                              onMouseEnter={() => {
                                if (liveCrossHighlightEnabled) onHoverSentence(tos);
                              }}
                              className={`min-w-0 max-w-full rounded-2xl border p-4 sm:p-5 transition-colors flex flex-col gap-3 ${
                                isCrossLinked
                                  ? isDark
                                    ? 'bg-[#2E2012] border-[#F5B951] ring-1 ring-[#F5B951]/55'
                                    : 'bg-[#FEF7E6] border-[#B45309] ring-1 ring-[#B45309]/40'
                                  : cardSurface
                              }`}
                            >
                              {/* Clean Card Header — zero overlap on mobile */}
                              <div className={`flex items-start justify-between gap-2.5 ${isExpanded ? `pb-3 border-b ${hairlineRule}` : ''}`}>
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleEntryExpanded(entryKey)}
                                  className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span
                                    dir="rtl"
                                    className="w-7 h-7 rounded-lg bg-[#6B4226] text-[#FAF5EB] font-serif text-xs font-bold flex items-center justify-center shrink-0 mt-0.5"
                                  >
                                    {letterHe}
                                  </span>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="text-xs font-bold">
                                      თოსაფოთი
                                    </div>
                                    {tos.dibburHamatchil && (
                                      <div
                                        dir="rtl"
                                        lang="he"
                                        className={`font-serif text-sm font-bold text-right leading-snug break-words ${accentText}`}
                                      >
                                        ד״ה {tos.dibburHamatchil}
                                      </div>
                                    )}
                                  </div>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenSectionFullscreen(
                                        tos.id,
                                        tos.dibburHamatchil ? `תוספות ד״ה ${tos.dibburHamatchil}` : 'תוספות',
                                        'თოსაფოთი',
                                        [tos],
                                        true
                                      )
                                    }
                                    title="მთელ ეკრანზე გახსნა"
                                    aria-label="თოსაფოთის მთელ ეკრანზე გახსნა"
                                    className={iconButtonClass}
                                  >
                                    <Maximize2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleEntryExpanded(entryKey)}
                                    aria-expanded={isExpanded}
                                    title={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    aria-label={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    className={iconButtonClass}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {/* Card Body — smooth flow, zero nested scroll traps */}
                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    key="tosafot-body"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: animDuration, ease: [0.22, 1, 0.36, 1] }}
                                    className="overflow-hidden min-w-0"
                                  >
                                    <div className="space-y-3 min-w-0">
                                      <div
                                        className={`space-y-3 min-w-0 ${
                                          isVeryLong && !isFullyShown
                                            ? 'relative max-h-[260px] overflow-hidden'
                                            : ''
                                        }`}
                                      >
                                        <div
                                          dir="rtl"
                                          lang="he"
                                          onClick={handleSelectSegment}
                                          style={{ fontSize: `${Math.round(15 * fontScaleRatio)}px` }}
                                          className="font-serif text-right leading-[1.85] break-words cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10"
                                        >
                                          {renderInlineInteractiveWords(tos, true, false)}
                                        </div>

                                        {tos.translationKa && (
                                          <p
                                            dir="ltr"
                                            lang="ka"
                                            onClick={handleSelectSegment}
                                            style={{ fontSize: `${Math.round(13 * fontScaleRatio)}px` }}
                                            className={`text-left leading-relaxed border-t pt-2.5 break-words [overflow-wrap:anywhere] cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10 ${hairlineRule}`}
                                          >
                                            {renderTextWithInteractiveCitations(
                                              tos.translationKa,
                                              'თოსაფოთი',
                                              tos.dibburHamatchil,
                                              `commentary-card-tos-${tos.id}`,
                                              tos.id
                                            )}
                                          </p>
                                        )}

                                        {isVeryLong && !isFullyShown && (
                                          <div
                                            aria-hidden="true"
                                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t ${
                                              isDark
                                                ? 'from-[#251B14] to-transparent'
                                                : 'from-[#FFFDF8] to-transparent'
                                            }`}
                                          />
                                        )}
                                      </div>

                                      {isVeryLong && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedLongEntries((prev) => ({
                                              ...prev,
                                              [entryKey]: !prev[entryKey],
                                            }))
                                          }
                                          className={`min-h-[34px] text-xs font-bold hover:underline cursor-pointer ${accentText}`}
                                        >
                                          {isFullyShown ? 'შეკეცვა' : 'სრულად წაკითხვა'}
                                        </button>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* =========================================================== */}
                {/* SECTION B: RASHI COMMENTARY CARDS                           */}
                {/* =========================================================== */}
                {(activeExplorerTab === 'all' || activeExplorerTab === 'rashi') &&
                  filteredRashi.length > 0 && (
                    <div className="space-y-3 min-w-0">
                      <div className={`flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t ${hairlineRule}`}>
                        <h4 className={`text-sm font-bold ${accentText}`}>
                          რაშის კომენტარი ·{' '}
                          <span dir="rtl" lang="he" className="below-daf-rtl-wrap font-serif">
                            פירוש רש״י
                          </span>{' '}
                          <span className="tabular-nums opacity-80">({filteredRashi.length})</span>
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-3.5 min-w-0">
                        {filteredRashi.map((rashi, idx) => {
                          const entryKey = `rashi-${rashi.id}`;
                          const isExpanded = !collapsedEntryIds[entryKey];
                          const isTargetHighlighted = deepLinkedSentenceId === rashi.id;
                          const isCrossLinked =
                            isTargetHighlighted ||
                            (liveCrossHighlightEnabled && crossLinkedIds.has(rashi.id));
                          const letterHe = HEBREW_INDEX_LETTERS[idx] || String(idx + 1);
                          const combinedLen =
                            (rashi.hebrewText?.length || 0) + (rashi.translationKa?.length || 0);
                          const isVeryLong = combinedLen > LONG_COMMENTARY_CHAR_LIMIT;
                          const isFullyShown = Boolean(expandedLongEntries[entryKey]);

                          const handleSelectSegment = (e: React.MouseEvent<HTMLElement>) => {
                            const targetEl = e.currentTarget;
                            onSetDeepLinkedSentenceId(rashi.id);
                            onHoverSentence(rashi);
                            const rect = targetEl.getBoundingClientRect();
                            const leadWord =
                              rashi.dibburHamatchil ||
                              (rashi.hebrewText || '').split(/\s+/)[0] ||
                              'רש״י';
                            onSelectWordOrSentence?.(leadWord, rashi, rect, 'sentence-ka');
                            onOpenWordNote?.();
                          };

                          return (
                            <article
                              key={rashi.id}
                              id={`commentary-card-rashi-${rashi.id}`}
                              data-commentary-card="rashi"
                              onMouseEnter={() => {
                                if (liveCrossHighlightEnabled) onHoverSentence(rashi);
                              }}
                              className={`min-w-0 max-w-full rounded-2xl border p-4 sm:p-5 transition-colors flex flex-col gap-3 ${
                                isCrossLinked
                                  ? isDark
                                    ? 'bg-[#2E2012] border-[#F5B951] ring-1 ring-[#F5B951]/55'
                                    : 'bg-[#FEF7E6] border-[#B45309] ring-1 ring-[#B45309]/40'
                                  : cardSurface
                              }`}
                            >
                              <div className={`flex items-start justify-between gap-2.5 ${isExpanded ? `pb-3 border-b ${hairlineRule}` : ''}`}>
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleEntryExpanded(entryKey)}
                                  className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span
                                    dir="rtl"
                                    className="w-7 h-7 rounded-lg bg-[#5C3A21] text-[#FAF5EB] font-serif text-xs font-bold flex items-center justify-center shrink-0 mt-0.5"
                                  >
                                    {letterHe}
                                  </span>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="text-xs font-bold">
                                      რაში
                                    </div>
                                    {rashi.dibburHamatchil && (
                                      <div
                                        dir="rtl"
                                        lang="he"
                                        className={`font-serif text-sm font-bold text-right leading-snug break-words ${accentText}`}
                                      >
                                        ד״ה {rashi.dibburHamatchil}
                                      </div>
                                    )}
                                  </div>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenSectionFullscreen(
                                        rashi.id,
                                        rashi.dibburHamatchil ? `רש״י ד״ה ${rashi.dibburHamatchil}` : 'רש״י',
                                        'რაშის კომენტარი',
                                        [rashi],
                                        true
                                      )
                                    }
                                    title="მთელ ეკრანზე გახსნა"
                                    aria-label="რაშის მთელ ეკრანზე გახსნა"
                                    className={iconButtonClass}
                                  >
                                    <Maximize2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleEntryExpanded(entryKey)}
                                    aria-expanded={isExpanded}
                                    title={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    aria-label={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    className={iconButtonClass}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    key="rashi-body"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: animDuration, ease: [0.22, 1, 0.36, 1] }}
                                    className="overflow-hidden min-w-0"
                                  >
                                    <div className="space-y-3 min-w-0">
                                      <div
                                        className={`space-y-3 min-w-0 ${
                                          isVeryLong && !isFullyShown
                                            ? 'relative max-h-[260px] overflow-hidden'
                                            : ''
                                        }`}
                                      >
                                        <div
                                          dir="rtl"
                                          lang="he"
                                          onClick={handleSelectSegment}
                                          style={{ fontSize: `${Math.round(15 * fontScaleRatio)}px` }}
                                          className="font-serif text-right leading-[1.85] break-words cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10"
                                        >
                                          {renderInlineInteractiveWords(rashi, true, false)}
                                        </div>

                                        {rashi.translationKa && (
                                          <p
                                            dir="ltr"
                                            lang="ka"
                                            onClick={handleSelectSegment}
                                            style={{ fontSize: `${Math.round(13 * fontScaleRatio)}px` }}
                                            className={`text-left leading-relaxed border-t pt-2.5 break-words [overflow-wrap:anywhere] cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10 ${hairlineRule}`}
                                          >
                                            {renderTextWithInteractiveCitations(
                                              rashi.translationKa,
                                              'რაში',
                                              rashi.dibburHamatchil,
                                              `commentary-card-rashi-${rashi.id}`,
                                              rashi.id
                                            )}
                                          </p>
                                        )}

                                        {isVeryLong && !isFullyShown && (
                                          <div
                                            aria-hidden="true"
                                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t ${
                                              isDark
                                                ? 'from-[#251B14] to-transparent'
                                                : 'from-[#FFFDF8] to-transparent'
                                            }`}
                                          />
                                        )}
                                      </div>

                                      {isVeryLong && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedLongEntries((prev) => ({
                                              ...prev,
                                              [entryKey]: !prev[entryKey],
                                            }))
                                          }
                                          className={`min-h-[34px] text-xs font-bold hover:underline cursor-pointer ${accentText}`}
                                        >
                                          {isFullyShown ? 'შეკეცვა' : 'სრულად წაკითხვა'}
                                        </button>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* =========================================================== */}
                {/* SECTION C: ALL OTHER SEFARIA COMMENTATORS                   */}
                {/* =========================================================== */}
                {(activeExplorerTab === 'all' || activeExplorerTab === 'other') &&
                  filteredCommentaries.length > 0 && (
                    <div className="space-y-3 min-w-0">
                      <div className={`flex flex-wrap items-baseline justify-between gap-2 pt-2 border-t ${hairlineRule}`}>
                        <h4 className={`text-sm font-bold ${accentText}`}>
                          სხვა კომენტატორები ·{' '}
                          <span dir="rtl" lang="he" className="below-daf-rtl-wrap font-serif">
                            שאר מפרשי הדף
                          </span>{' '}
                          <span className="tabular-nums opacity-80">({filteredCommentaries.length})</span>
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-3.5 min-w-0">
                        {filteredCommentaries.slice(0, visibleCommCount).map((comm) => {
                          const entryKey = `comm-${comm.id}`;
                          const isExpanded = !collapsedEntryIds[entryKey];

                          const georgianText =
                            commGeorgianMap[comm.id] ||
                            (!containsLatinButNoGeorgian(comm.translationKa || '')
                              ? comm.translationKa
                              : `${comm.commentatorKa} — ${comm.categoryKa}`);

                          const interactiveSent = makeInteractiveSentence(
                            `sefaria-comm-${comm.id}`,
                            'meforshim',
                            comm.he,
                            georgianText || comm.commentatorKa,
                            `${comm.commentatorKa} (${comm.ref}) — ${comm.categoryKa}`,
                            comm.anchorText,
                            comm.commentatorHe,
                            comm.commentatorKa
                          );

                          const isTargetHighlighted =
                            deepLinkedSentenceId === interactiveSent.id;
                          const isCommCrossLinked =
                            isTargetHighlighted ||
                            (liveCrossHighlightEnabled &&
                              crossLinkedIds.has(interactiveSent.id));
                          const combinedLen =
                            (comm.he?.length || 0) + (georgianText?.length || 0);
                          const isVeryLong = combinedLen > LONG_COMMENTARY_CHAR_LIMIT;
                          const isFullyShown = Boolean(expandedLongEntries[entryKey]);

                          const handleSelectCommSegment = (
                            e: React.MouseEvent<HTMLElement>
                          ) => {
                            const targetEl = e.currentTarget;
                            onSetDeepLinkedSentenceId(interactiveSent.id);
                            onHoverSentence(interactiveSent);
                            const rect = targetEl.getBoundingClientRect();
                            const leadWord =
                              comm.anchorText ||
                              (comm.he || '').split(/\s+/)[0] ||
                              comm.commentatorHe;
                            onSelectWordOrSentence?.(
                              leadWord,
                              interactiveSent,
                              rect,
                              'sentence-ka'
                            );
                            onOpenWordNote?.();
                          };

                          return (
                            <article
                              key={comm.id}
                              id={`commentary-card-comm-${comm.id}`}
                              data-commentary-card="sefaria-commentary"
                              onMouseEnter={() => {
                                if (liveCrossHighlightEnabled) {
                                  onHoverSentence(interactiveSent);
                                }
                              }}
                              className={`min-w-0 max-w-full rounded-2xl border p-4 sm:p-5 transition-colors flex flex-col gap-3 ${
                                isCommCrossLinked
                                  ? isDark
                                    ? 'bg-[#2E2012] border-[#F5B951] ring-1 ring-[#F5B951]/55'
                                    : 'bg-[#FEF7E6] border-[#B45309] ring-1 ring-[#B45309]/40'
                                  : cardSurface
                              }`}
                            >
                              {/* Clean Stacked Meta Header: commentator + ref NEVER collide with action icons */}
                              <div className={`flex items-start justify-between gap-2.5 ${isExpanded ? `pb-3 border-b ${hairlineRule}` : ''}`}>
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleEntryExpanded(entryKey)}
                                  className="min-w-0 flex-1 text-left space-y-1 cursor-pointer"
                                >
                                  <div className="text-xs sm:text-sm font-bold leading-snug break-words">
                                    {comm.commentatorKa}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                    <span className={mutedText}>{comm.categoryKa}</span>
                                    <span className={mutedText} aria-hidden="true">·</span>
                                    <span
                                      dir="rtl"
                                      lang="he"
                                      className={`below-daf-rtl-wrap font-serif font-semibold ${accentText}`}
                                    >
                                      {comm.heRef || comm.commentatorHe}
                                    </span>
                                  </div>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenSectionFullscreen(
                                        comm.id,
                                        comm.heRef || comm.commentatorHe,
                                        comm.commentatorKa,
                                        [interactiveSent],
                                        true
                                      )
                                    }
                                    title="მთელ ეკრანზე გახსნა"
                                    aria-label={`${comm.commentatorKa} — მთელ ეკრანზე გახსნა`}
                                    className={iconButtonClass}
                                  >
                                    <Maximize2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleEntryExpanded(entryKey)}
                                    aria-expanded={isExpanded}
                                    title={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    aria-label={isExpanded ? 'ჩაკეცვა' : 'გაშლა'}
                                    className={iconButtonClass}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    key="comm-body"
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: animDuration, ease: [0.22, 1, 0.36, 1] }}
                                    className="overflow-hidden min-w-0"
                                  >
                                    <div className="space-y-3 min-w-0">
                                      <div
                                        className={`space-y-3 min-w-0 ${
                                          isVeryLong && !isFullyShown
                                            ? 'relative max-h-[260px] overflow-hidden'
                                            : ''
                                        }`}
                                      >
                                        <div
                                          dir="rtl"
                                          lang="he"
                                          onClick={handleSelectCommSegment}
                                          style={{ fontSize: `${Math.round(15 * fontScaleRatio)}px` }}
                                          className="font-serif text-right leading-[1.85] break-words cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10"
                                        >
                                          {renderInlineInteractiveWords(
                                            interactiveSent,
                                            true,
                                            false
                                          )}
                                        </div>

                                        {georgianText && (
                                          <p
                                            dir="ltr"
                                            lang="ka"
                                            onClick={handleSelectCommSegment}
                                            style={{ fontSize: `${Math.round(13 * fontScaleRatio)}px` }}
                                            className={`text-left leading-relaxed border-t pt-2.5 break-words [overflow-wrap:anywhere] cursor-pointer rounded-xl px-1.5 py-1 transition-colors hover:bg-amber-500/10 ${hairlineRule}`}
                                          >
                                            {renderTextWithInteractiveCitations(
                                              georgianText,
                                              comm.commentatorKa,
                                              comm.anchorText || comm.heRef,
                                              `commentary-card-comm-${comm.id}`,
                                              interactiveSent.id
                                            )}
                                          </p>
                                        )}

                                        {isVeryLong && !isFullyShown && (
                                          <div
                                            aria-hidden="true"
                                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t ${
                                              isDark
                                                ? 'from-[#251B14] to-transparent'
                                                : 'from-[#FFFDF8] to-transparent'
                                            }`}
                                          />
                                        )}
                                      </div>

                                      {isVeryLong && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedLongEntries((prev) => ({
                                              ...prev,
                                              [entryKey]: !prev[entryKey],
                                            }))
                                          }
                                          className={`min-h-[34px] text-xs font-bold hover:underline cursor-pointer ${accentText}`}
                                        >
                                          {isFullyShown ? 'შეკეცვა' : 'სრულად წაკითხვა'}
                                        </button>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </article>
                          );
                        })}
                      </div>

                      {filteredCommentaries.length > visibleCommCount && (
                        <div className="pt-2 text-center">
                          <button
                            type="button"
                            onClick={() => setVisibleCommCount((prev) => prev + 30)}
                            className="min-h-[44px] px-5 rounded-xl bg-[#6B4226] hover:bg-[#7D4E2D] text-[#FAF5EB] text-xs font-bold cursor-pointer transition-colors shadow-xs"
                          >
                            მაჩვენე მეტი კომენტარი ({filteredCommentaries.length - visibleCommCount} დარჩენილია)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* 4. PERUSH CHAVRUTA SECTION (פירוש חברותא — SIDE BY SIDE + FOOTNOTES)   */}
      {/* ===================================================================== */}
      {(() => {
        const chavrutaData = loadChavrutaForDaf(
          dafData.tractateId,
          dafData.dafId,
          dafData.gemara || [],
          dafData.allCommentaries || [],
          liveChavruta
        );
        const chavrutaItems =
          dafData.chavruta && dafData.chavruta.length > 0
            ? dafData.chavruta
            : effectiveChavrutaProp && effectiveChavrutaProp.length > 0
              ? effectiveChavrutaProp
              : chavrutaData.items;
        const resolvedHasDataset = Boolean(chavrutaHasAuthenticDataset ?? chavrutaData.hasDataset);
        const resolvedLoading = Boolean(
          (chavrutaIsLoading || isLoadingLocalChavruta) && !resolvedHasDataset
        );
        return (
          <section
            id="daf-section-chavruta"
            aria-label="פירוש חברותא — ხავრუთას კომენტარი"
            className="min-w-0 max-w-full overflow-x-clip"
          >
            <PerushChavrutaPanel
              tractateId={dafData.tractateId}
              dafId={dafData.dafId}
              tractateNameHe={tractateNameHe}
              tractateNameKa={tractateNameKa}
              dafMarkHe={
                dafData.dafNumberHe
                  ? `${dafData.dafNumberHe} ${dafData.amudHe || ''}`.trim()
                  : dafData.dafId
              }
              gemaraSentences={dafData.gemara || []}
              chavrutaItems={chavrutaItems}
              hasAuthenticDataset={resolvedHasDataset}
              isLoading={resolvedLoading}
              sourceLabelHe={chavrutaSourceLabelHe ?? chavrutaData.sourceLabelHe}
              headerNoteHe={chavrutaHeaderNoteHe ?? chavrutaData.headerNoteHe}
              variant="side-by-side"
              isDark={isDark}
              fontScaleRatio={1}
              activePassageId={activeChavrutaPassageId}
              anchorSyncSeq={chavrutaAnchorSyncSeq}
              activeDafAnchorQueryHe={activeChavrutaAnchorQueryHe}
              activeDafAnchorSection={activeChavrutaAnchorSection}
              onHighlightSentence={(sentId) => {
                if (!sentId) return;
                if (onHighlightChavrutaPassage) {
                  onHighlightChavrutaPassage(sentId);
                } else {
                  onSetDeepLinkedSentenceId(sentId);
                }
              }}
              onOpenFullscreen={(item) =>
                onOpenSectionFullscreen(
                  `chavruta-${item.id}`,
                  item.dibburHamatchil || `פירוש חברותא • ${tractateNameHe} ${dafData.dafId}`,
                  item.commentatorNameKa || 'פירוש חברותא',
                  [item],
                  false
                )
              }
            />
          </section>
        );
      })()}
    </div>
  );
});
