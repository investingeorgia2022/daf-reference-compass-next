// @ts-nocheck
import React, { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { needsPdfPolyfills } from '../utils/pdfPolyfills';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Loader2, ChevronUp, ChevronDown, ArrowLeft, GripHorizontal, X, Copy, BookOpen, Check, Trash2, RotateCcw } from 'lucide-react';
import { AxialRotatingSphereCanvas } from './CrystalGlobeHelpers';
import {
  DafPageData,
  TalmudSentence,
  AnalysisMode,
  SelectedDafTarget,
} from '../types/talmud';
import { normalizeHebrewWord } from '../data/lexicon';
import { detectSmallMarkerToken, isCircleMarker, getTorahOrNumber, canJoinMarkerFragments } from '../utils/referenceMarkerDetector';
import { findMarginGutters, normalizeVilnaX, REFERENCE_GUTTERS } from '../utils/vilnaColumnGutters';
import { assignPrintedSections } from '../utils/vilnaCommentaryStreams';
import { findScrollParent, scrollToTarget } from '../utils/scrollToTarget';
import { computeHoverTooltipPosition } from '../utils/tooltipPosition';
import { readCachedDafPdf, writeCachedDafPdf } from '../utils/dafPdfCache';
import { dafRenderCacheKey, deleteDafRender, readDafRender, writeDafRender } from '../utils/dafRenderCache';
import { canvasHasVisibleInk, isMobileMemoryConstrained, shouldTriggerCanvasRecovery } from '../utils/canvasBlankGuard';
import { getTorahOrEntryHotspots, getTorahOrSentenceId } from '../utils/torahOrNavigation';
import { getIndependentMarkerBoxes, getGilyonNote, getGilyonNoteByOrder, getExactMarginEntry } from '../utils/pdfMarkerNavigation';
import { parseBiblicalCitation } from '../utils/biblicalCitation';
import { BiblicalVerseWindow } from './BiblicalVerseWindow';
import { ReferenceOriginLabel } from './ReferenceOriginLabel';
import { PdfSharpZoomTile } from './PdfSharpZoomTile';
import { PdfInkHighlight } from './PdfInkHighlight';
import { PdfGemaraBoldOverlay } from './PdfGemaraBoldOverlay';
import {
  buildSearchHitRowBoxes,
  findCommentarySegmentForHotspot,
  mergeSpotsIntoRowBoxes,
  resolveHighlightRangeIndices,
  segmentCommentaryHotspots,
  type PdfHighlightColor,
  type PdfProgressHighlight,
  type RashiFocusSegment,
} from '../utils/vilnaPdfReadingTools';
import { DafSearchPanel } from './DafSearchPanel';
import { searchDaf, type DafSearchHit } from '../utils/dafSearch';
import { shouldJoinSplitWordRuns } from '../utils/splitWordRuns';
import {
  sanitizeGeorgianText,
  translateToGeorgianLive,
  translateWithTorahTalmudSpecWithMeta,
  normalizeGeorgianJewishTerms,
  stripTalmudicReferenceHintsForTranslation,
} from '../utils/georgianTranslator';
import {
  CANONICAL_SIDDUR_PAGE_ROWS,
  matchCanonicalSiddurRow,
  repairSiddurOcrWord,
  repairSiddurOcrLine,
  lookupSiddurLineTranslationKa,
} from '../utils/siddurPdfCanonicalFixer';
import { tintCitationHotspotsBlueOnCanvas, tintHotspotsInkOnCanvas, RASHI_INK, TOSAFOT_INK, HACHI_GARSINAN_INK, DUPLICATE_GEMARA_INK } from '../utils/pdfCitationTint';
import { buildDibburHamatchilLinks, pickDhFocusTargets, readingOrder, splitSideAt, wordsMatch } from '../utils/dibburHamatchilMatcher';
import { buildMusafRashiLinks, type MusafRashiLink } from '../utils/musafRashiMatcher';
import { decodeLegacyHebrewItems } from '../utils/legacyHebrewFont';
import {
  CHAVRUTA_DAF_FOCUS_EVENT,
  type DafFocusCommand,
} from '../../features/chavruta/contextTextTypes';
import {
  CrystalDiamondJumpButton,
  WindowsWindowControls,
} from './WindowsWindowControls';
import { GazeNavigationOverlay } from './GazeNavigationOverlay';
import type { ResolvedGazeTarget } from '../utils/gazeGemaraTargetResolver';
import {
  InPlaceCommentaryPopover,
  type InPlaceCommentaryPopupData,
} from './InPlaceCommentaryPopover';
import {
  buildTalmudSefariaRef,
  dispatchOpenDafSefariaDrawer,
  type DafSefariaDrawerRequest,
} from './DafSefariaSlideUpDrawer';
import {
  loadLastDafStateIfMatches,
  patchLastDafState,
} from '../utils/lastDafPersistence';

// Configure PDF.js legacy worker with the static /public asset URL (never imported through
// Vite, so dev/preview avoids /@vite/client worker transforms and ?import errors).
const STATIC_PDF_WORKER_URL = needsPdfPolyfills ? '/pdf.worker.polyfilled.mjs' : '/pdf.worker.min.mjs';
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = STATIC_PDF_WORKER_URL;
}

export type MarginCommentaryType =
  | 'bach'
  | 'masoret'
  | 'ein-mishpat'
  | 'torah-or'
  | 'gra'
  | 'gilyon-hashas'
  | 'musaf-rashi'
  | 'rabbeinu-chananel';

export interface VilnaPdfHotspot {
  id: string;
  word: string;
  cleanWord: string;
  section: 'header' | 'mishnah' | 'gemara' | 'rashi' | 'tosafot' | 'margin';
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  sentence: TalmudSentence;
  rowId: string;
  lineTextHe?: string;
  isSmallMarker?: boolean;
  markerTargetType?: MarginCommentaryType;
  markerKey?: string;
  marginCommType?: MarginCommentaryType;
  marginEntryKey?: string;
  marginEntryKeys?: string[];
  targetSentenceId?: string;
  /** Exact glyph box of a marker (hit area may be padded larger); used for blue tinting. */
  inkLeftPct?: number;
  inkTopPct?: number;
  inkWidthPct?: number;
  inkHeightPct?: number;
  /** Printed glyph height of the PDF run (pt); separates bold dibbur-hamatchil type from body text. */
  glyphH?: number;
  /** PDF font resource of the printed run (opening typeface vs body script). */
  font?: string;
  /** 'sefaria' when the letters were replaced by the aligned Sefaria Unicode word. */
  textSource?: 'pdf' | 'sefaria';
  /** A "." or ":" is printed right after this word. */
  stopAfter?: '.' | ':';
  /** A separate geresh (ר') or gershayim (ק"ש) is printed right after this word. */
  quoteAfter?: '"' | "'";
}

export interface PdfDafLine {
  rowId: string;
  section: 'header' | 'mishnah' | 'gemara' | 'rashi' | 'tosafot' | 'margin';
  topPct: number;
  heightPct: number;
  leftPct: number;
  widthPct: number;
  lineTextHe: string;
  sentence: TalmudSentence;
  firstHotspotId: string;
}

interface BlinkingTargetRegion {
  key: string;
  labelHe: string;
  labelKa: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  hotspotIds: Set<string>;
  activatedAt: number;
  originMarker?: string;
  sefariaRequest?: DafSefariaDrawerRequest;
  secondaryLabelKa?: string;
  onSecondaryAction?: () => void;
}

interface VilnaPdfInteractiveViewerProps {
  dafData: DafPageData;
  tractateNameHe: string;
  tractateNameKa: string;
  dafMarkHe: string;
  effectiveMishnah: TalmudSentence[];
  effectiveGemara: TalmudSentence[];
  effectiveRashi: TalmudSentence[];
  effectiveTosafot: TalmudSentence[];
  isDark: boolean;
  fontScaleRatio: number;
  selectedTarget: SelectedDafTarget | null;
  wordExplainStage?: 'none' | 'marked' | 'note' | 'deep';
  onOpenWordNote?: () => void;
  autoTranslateLineMode?: boolean;
  onToggleAutoTranslateLineMode?: () => void;
  externalStoppedRowStepTrigger?: { dir: 'prev' | 'next' | 'jump'; seq: number } | null;
  deepLinkedSentenceId?: string | null;
  deepLinkedCitationLabelHe?: string | null;
  deepLinkedCitationSnippetHe?: string | null;
  deepLinkTriggerSeq?: number;
  isFullScreen?: boolean;
  onExitFullScreen?: () => void;
  isEmbeddedInNoteWindow?: boolean;
  onDeepLinkTargetResolved?: (info: {
    sentence: TalmudSentence;
    topPct: number;
    leftPct: number;
    widthPct: number;
    heightPct: number;
    lineTextHe: string;
  }) => void;
  onNavigateToCitation?: (
    tractateId: string,
    dafId: string,
    citeHe: string,
    originContext?: {
      fromPdfRowId?: string | null;
      fromPdfSelectedRange?: { startIdx: number; endIdx: number } | null;
      sourceLabelKa?: string;
      sourceLabelHe?: string;
      contextSnippetHe?: string;
      anchorRect?: {
        top: number;
        bottom: number;
        left: number;
        right: number;
        width: number;
        height: number;
      } | null;
    }
  ) => void;
  pendingReturnRestore?: {
    seq: number;
    pdfRowId?: string | null;
    pdfSelectedRange?: { startIdx: number; endIdx: number } | null;
    labelKa?: string;
  } | null;
  onSelectWordOrSentence: (
    word: string,
    sentence: TalmudSentence,
    rect: DOMRect,
    initialMode?: AnalysisMode
  ) => void;
  enableProgressHighlight?: boolean;
  quickHighlightMode?: boolean;
  highlights?: PdfProgressHighlight[];
  onSaveHighlightRange?: (
    range: {
      startIdx: number;
      endIdx: number;
      startSpotId: string;
      endSpotId: string;
      section: string;
      snippetHe: string;
    },
    color: PdfHighlightColor
  ) => void;
  onRemoveHighlightId?: (id: string) => void;
  enableGemaraBoldToggle?: boolean;
  gemaraBoldActive?: boolean;
  enableRashiFocusMode?: boolean;
  enableCommentaryJumpSpotlight?: boolean;
  enableDhInteractionDimming?: boolean;
  enableInPlaceCommentaryPopup?: boolean;
  enableHoverTooltips?: boolean;
  onActiveReadingLineChange?: (
    line: {
      rowId: string;
      section: string;
      lineTextHe: string;
      sentenceId?: string;
    } | null
  ) => void;
  focusedRashiSegmentId?: string | null;
  onChangeFocusedRashiSegment?: (seg: { segmentId: string; labelHe: string } | null) => void;
  audioSyncHighlightHotspotIds?: ReadonlySet<string> | null;
  audioSyncAutoScroll?: boolean;
  onHotspotsExtracted?: (hotspots: VilnaPdfHotspot[]) => void;
  onAudioSyncHotspotClick?: (hotspot: VilnaPdfHotspot) => boolean;
  onNextAmud?: () => void;
}

/**
 * Computes the dynamic normalized PDF coordinate tucked tightly to the left of the
 * Vilna catchword (shomrat daf, e.g. הנודר on Taanit 6a) directly beneath the final
 * Gemara/Mishnah line — even if the smaller catchword font was tagged as rashi/margin.
 * Falls back to the leftmost word of the final Gemara/Mishnah row when no standalone
 * catchword row exists.
 */
export function computeNextAmudCatchwordPosition(
  hotspots: VilnaPdfHotspot[]
): { leftPct: number; topPct: number; anchorHeightPct: number; anchorWord: string } | null {
  const mainSpots = hotspots.filter(
    (h) =>
      !h.isSmallMarker &&
      (h.section === 'gemara' || h.section === 'mishnah') &&
      /[\u05D0-\u05EA]/.test(h.cleanWord || h.word || '') &&
      h.topPct >= 35
  );
  if (mainSpots.length === 0) return null;

  let gemaraMaxBottom = -1;
  let gemaraLeftEdge = 100;
  let gemaraRightEdge = 0;
  const heights: number[] = [];
  for (const h of mainSpots) {
    const b = h.topPct + h.heightPct;
    if (b > gemaraMaxBottom) gemaraMaxBottom = b;
    if (h.leftPct < gemaraLeftEdge) gemaraLeftEdge = h.leftPct;
    if (h.leftPct + h.widthPct > gemaraRightEdge) gemaraRightEdge = h.leftPct + h.widthPct;
    if (h.heightPct > 0.2) heights.push(h.heightPct);
  }
  heights.sort((a, b) => a - b);
  const medianGemaraH = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 1.7;

  const gemaraLastRow = mainSpots.filter(
    (h) =>
      gemaraMaxBottom - (h.topPct + h.heightPct) <=
      Math.max(0.35, Math.min(0.65, medianGemaraH * 0.45))
  );
  if (gemaraLastRow.length === 0) return null;

  const lastRowIds = new Set(gemaraLastRow.map((h) => h.id));
  let lastRowLeftSpot = gemaraLastRow[0];
  let lastRowLeft = gemaraLastRow[0].leftPct;
  let lastRowRight = gemaraLastRow[0].leftPct + gemaraLastRow[0].widthPct;
  for (let i = 1; i < gemaraLastRow.length; i += 1) {
    const cand = gemaraLastRow[i];
    if (cand.leftPct < lastRowLeft) lastRowLeft = cand.leftPct;
    if (cand.leftPct + cand.widthPct > lastRowRight) lastRowRight = cand.leftPct + cand.widthPct;
    if (
      cand.leftPct < lastRowLeftSpot.leftPct - 0.1 ||
      (Math.abs(cand.leftPct - lastRowLeftSpot.leftPct) <= 0.1 &&
        cand.topPct > lastRowLeftSpot.topPct)
    ) {
      lastRowLeftSpot = cand;
    }
  }

  // Look for a standalone catchword row (1–3 words) immediately beneath the final Gemara line,
  // strictly inside the Gemara column (excluding side margins like Rabbeinu Chananel).
  let anchorSpot = lastRowLeftSpot;
  const candidateBandTop = gemaraMaxBottom - Math.max(0.5, medianGemaraH * 0.4);
  const candidateBandBottom = gemaraMaxBottom + Math.max(2.6, medianGemaraH * 1.9);
  const colMinLeft = Math.max(0, Math.min(gemaraLeftEdge, lastRowLeft) - 1.5);
  const colMaxRight = Math.max(gemaraRightEdge, lastRowRight) + 0.8;
  const minCatchwordH = Math.max(0.95, medianGemaraH * 0.72);
  const belowInColumn = hotspots
    .filter(
      (h) =>
        !h.isSmallMarker &&
        h.section !== 'margin' &&
        !lastRowIds.has(h.id) &&
        /[\u05D0-\u05EA]/.test(h.cleanWord || h.word || '') &&
        h.topPct >= candidateBandTop &&
        h.topPct <= candidateBandBottom &&
        h.heightPct >= minCatchwordH &&
        h.leftPct >= colMinLeft &&
        h.leftPct + h.widthPct <= colMaxRight
    )
    .sort((a, b) => a.topPct - b.topPct);

  if (belowInColumn.length > 0) {
    const firstRowTop = belowInColumn[0].topPct;
    const firstRowH = Math.max(1.0, belowInColumn[0].heightPct);
    const sameRowBand = (h: VilnaPdfHotspot) =>
      Math.abs(h.topPct - firstRowTop) <= Math.max(0.65, firstRowH * 0.6);
    const catchwordRow = belowInColumn.filter(sameRowBand);
    // Count only words in the same horizontal cluster (gap < 3.0%) so separate Rashi columns
    // across a gutter never disguise a catchword, while full Rashi rows underneath Gemara still
    // count all their words (4+) even when extending past a short final Gemara line.
    const sameLineAll = hotspots
      .filter(
        (h) =>
          !h.isSmallMarker &&
          h.section !== 'margin' &&
          !lastRowIds.has(h.id) &&
          /[\u05D0-\u05EA]/.test(h.cleanWord || h.word || '') &&
          h.heightPct >= minCatchwordH &&
          sameRowBand(h)
      )
      .sort((a, b) => a.leftPct - b.leftPct);
    const anchorInLineIdx = sameLineAll.findIndex((h) => h.id === catchwordRow[0]?.id);
    let clusterCount = catchwordRow.length;
    if (anchorInLineIdx >= 0) {
      let lo = anchorInLineIdx;
      while (
        lo > 0 &&
        sameLineAll[lo].leftPct - (sameLineAll[lo - 1].leftPct + sameLineAll[lo - 1].widthPct) < 3.0
      ) {
        lo -= 1;
      }
      let hi = anchorInLineIdx;
      while (
        hi < sameLineAll.length - 1 &&
        sameLineAll[hi + 1].leftPct - (sameLineAll[hi].leftPct + sameLineAll[hi].widthPct) < 3.0
      ) {
        hi += 1;
      }
      clusterCount = hi - lo + 1;
    }
    const isNearLeftEdge = catchwordRow.some(
      (h) => h.leftPct <= Math.max(lastRowLeft + 12, gemaraLeftEdge + 12)
    );
    // Standalone Vilna catchwords have only 1–3 words on their line (unlike full Rashi rows).
    if (
      catchwordRow.length >= 1 &&
      catchwordRow.length <= 3 &&
      clusterCount <= 3 &&
      isNearLeftEdge
    ) {
      let cwLeft = catchwordRow[0];
      for (let i = 1; i < catchwordRow.length; i += 1) {
        if (catchwordRow[i].leftPct < cwLeft.leftPct) {
          cwLeft = catchwordRow[i];
        }
      }
      anchorSpot = cwLeft;
    }
  }

  return {
    // Outer wrapper uses translate(-100%, -50%), so its right edge sits tightly beside the word.
    // Hebrew printed glyphs sit in the lower portion of the padded PDF box (0.72 centers on the ink).
    leftPct: Math.max(1.2, anchorSpot.leftPct - 0.55),
    topPct: Math.min(97.5, Math.max(4, anchorSpot.topPct + anchorSpot.heightPct * 0.72)),
    anchorHeightPct: anchorSpot.heightPct > 0.2 ? anchorSpot.heightPct : medianGemaraH,
    anchorWord: (anchorSpot.cleanWord || anchorSpot.word || '').trim(),
  };
}

interface VilnaHoverTooltipData {
  id: string;
  sourceSpotId?: string;
  kind: 'rashi' | 'tosafot' | 'gemara' | 'margin' | 'citation' | 'biblical' | 'musaf-rashi';
  badgeHe: string;
  badgeKa: string;
  headingHe?: string;
  textHe: string;
  textKa?: string;
  textKaLoading?: boolean;
  textKaIsMachine?: boolean;
  textKaSource?: 'ai' | 'google' | 'glossary' | 'none';
  textKaUsedSefaria?: boolean;
  jumpLabelKa?: string;
  onJump?: () => void;
  secondaryJumpLabelKa?: string;
  onJumpSecondary?: () => void;
  anchorRect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

// Bundled Vilna PDFs (public/vilna-pdf/). Empty: every daf currently loads from the online scan source.
const EXACT_VILNA_PDF_MAP: Record<string, string> = {};

const SUPPORTED_VILNA_BAVLI_TRACTATES = new Set([
  'berakhot', 'shabbat', 'eruvin', 'pesachim', 'shekalim', 'yoma', 'sukkah', 'beitzah',
  'rosh_hashanah', 'taanit', 'megillah', 'moed_katan', 'chagigah', 'yevamot', 'ketubot',
  'nedarim', 'nazir', 'sotah', 'gittin', 'kiddushin', 'bava_kamma', 'bava_metzia',
  'bava_batra', 'sanhedrin', 'makkot', 'shevuot', 'avodah_zarah', 'horayot', 'zevachim',
  'menachot', 'chullin', 'bekhorot', 'arakhin', 'temurah', 'keritot', 'meilah', 'tamid', 'niddah',
  // Common alternate spellings normalized before request
  'berachos', 'shabbos', 'taanis', 'kesubos', 'yevamos', 'makkos', 'shevuos', 'horayos',
  'menachos', 'bechoros', 'kereisos', 'beitza', 'baba_kamma', 'baba_metzia', 'baba_batra',
]);

/** True when a Bavli/Vilna Shas scan exists on the proxy for the given tractate & daf. */
export function isSupportedVilnaBavliScan(tractateId: string, dafId: string): boolean {
  const normTr = String(tractateId || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!SUPPORTED_VILNA_BAVLI_TRACTATES.has(normTr)) return false;
  let cleanDaf = String(dafId || '').trim().toLowerCase().replace(/[()[\]\s]/g, '');
  if (/^\d{1,3}:$/.test(cleanDaf)) cleanDaf = `${cleanDaf.slice(0, -1)}b`;
  else if (/^\d{1,3}\.?$/.test(cleanDaf)) cleanDaf = `${cleanDaf.replace(/\.$/, '')}a`;
  else cleanDaf = cleanDaf.replace(/\.$/, '');
  return /^(\d{1,3})([ab])$/.test(cleanDaf);
}

/** True only when the real printed scan of this exact daf ships with the app. */
export function hasAuthenticVilnaScan(tractateId: string, dafId: string): boolean {
  return Boolean(EXACT_VILNA_PDF_MAP[`${tractateId}:${(dafId || '').toLowerCase()}`]);
}

const BUNDLED_KAVANAT_HALEV_PAGES = [
  1, 2, 3, 4, 5, 20, 29, 30, 31, 32, 35, 40, 45, 50, 60, 71, 72, 75, 78, 100,
  122, 123, 130, 144, 145, 160, 164, 165, 166, 200, 217, 230, 250,
];

const BUNDLED_CLASSIC_SIDDUR_PAGES = [10, 15, 40, 60, 80, 100, 130, 160, 200];

function isExactBundledSiddurPage(tractateId: string, dafId: string): boolean {
  if (!tractateId.startsWith('Siddur_')) return false;
  const pageNum = Math.max(1, parseInt(dafId.replace(/[^\d]/g, ''), 10) || 29);
  if (tractateId === 'Siddur_Classic') {
    return BUNDLED_CLASSIC_SIDDUR_PAGES.includes(pageNum);
  }
  return BUNDLED_KAVANAT_HALEV_PAGES.includes(pageNum);
}

function resolveFallbackBundledSiddurPdfUrl(tractateId: string, dafId: string): string {
  const pageNum = Math.max(1, parseInt(dafId.replace(/[^\d]/g, ''), 10) || 29);
  if (tractateId === 'Siddur_Classic') {
    const chosen =
      BUNDLED_CLASSIC_SIDDUR_PAGES[pageNum % BUNDLED_CLASSIC_SIDDUR_PAGES.length] || 10;
    return `/siddur-pdf/classic-siddur-${chosen}.pdf`;
  }
  const interiorPages = BUNDLED_KAVANAT_HALEV_PAGES.filter((p) => p >= 29);
  const chosen = interiorPages[pageNum % interiorPages.length] || 29;
  return `/siddur-pdf/kavanat-halev-${chosen}.pdf`;
}

function resolveFallbackBundledChumashPdfUrl(tractateId: string, dafId: string): string {
  const rawBook = tractateId.replace(/^Chumash_/, '') || 'Genesis';
  const validBooks = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];
  const book = validBooks.includes(rawBook) ? rawBook : 'Genesis';
  const pageNum = Math.max(1, parseInt(dafId.replace(/[^\d]/g, ''), 10) || 1);
  const cycled = ((pageNum - 1) % 6) + 1;
  return `/chumash-pdf/${book}-${cycled}.pdf`;
}

function resolveAuthenticVilnaPdfCloneUrl(tractateId: string, dafId: string): string {
  if (tractateId.startsWith('Chumash_')) {
    const rawBook = tractateId.replace(/^Chumash_/, '') || 'Genesis';
    const validBooks = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'];
    const book = validBooks.includes(rawBook) ? rawBook : 'Genesis';
    const pageNum = Math.max(1, parseInt(dafId.replace(/[^\d]/g, ''), 10) || 1);
    if (pageNum >= 1 && pageNum <= 6) {
      return `/chumash-pdf/${book}-${pageNum}.pdf`;
    }
    return `/api/chumash-pdf/${book}/${pageNum}`;
  }

  if (tractateId.startsWith('Siddur_')) {
    const pageNum = Math.max(1, parseInt(dafId.replace(/[^\d]/g, ''), 10) || 29);
    if (tractateId === 'Siddur_Classic') {
      if (BUNDLED_CLASSIC_SIDDUR_PAGES.includes(pageNum)) {
        return `/siddur-pdf/classic-siddur-${pageNum}.pdf`;
      }
      const chosen =
        BUNDLED_CLASSIC_SIDDUR_PAGES[pageNum % BUNDLED_CLASSIC_SIDDUR_PAGES.length] || 10;
      return `/siddur-pdf/classic-siddur-${chosen}.pdf`;
    }
    if (BUNDLED_KAVANAT_HALEV_PAGES.includes(pageNum)) {
      return `/siddur-pdf/kavanat-halev-${pageNum}.pdf`;
    }
    const interiorPages = BUNDLED_KAVANAT_HALEV_PAGES.filter((p) => p >= 29);
    const chosen = interiorPages[pageNum % interiorPages.length] || 29;
    return `/siddur-pdf/kavanat-halev-${chosen}.pdf`;
  }

  const exact = EXACT_VILNA_PDF_MAP[`${tractateId}:${dafId}`];
  if (exact) return exact;

  return `/api/talmud/vilna-pdf?tractate=${encodeURIComponent(tractateId)}&daf=${encodeURIComponent(dafId)}`;
}

const MARGIN_COMM_LABELS: Record<
  MarginCommentaryType,
  { he: string; ka: string }
> = {
  bach: { he: 'הגהות הב״ח', ka: 'ჰაგაჰოთ ჰაბახი' },
  masoret: { he: 'מסורת הש״ס', ka: 'მასორეთ ჰაშასი' },
  'ein-mishpat': { he: 'עין משפט נר מצוה', ka: 'ეინ მიშპატი' },
  'torah-or': { he: 'תורה אור השלם', ka: 'თორა ორი' },
  gra: { he: 'הגהות הגר״א', ka: 'ჰაგაჰოთ ჰაგრა' },
  'gilyon-hashas': { he: 'גליון הש״ס (רבי עקיבא איגר)', ka: 'გილიონ ჰაშასი (რაბი აკივა ეიგერი)' },
  'musaf-rashi': { he: 'מוסף רש״י', ka: 'მუსაფ რაში' },
  'rabbeinu-chananel': { he: 'רבינו חננאל', ka: 'რაბეინუ ხანანელი' },
};

const HEBREW_STOP_WORDS = new Set([
  'את',
  'על',
  'של',
  'לא',
  'או',
  'אם',
  'כי',
  'זה',
  'כל',
  'בו',
  'לו',
  'לה',
  'הוא',
  'היא',
  'אמר',
  'תנא',
  'רב',
  'רבי',
  'אי',
  'הא',
  'עד',
  'מן',
  'אלא',
  'כמו',
  'פי',
  'כך',
  'יש',
  'אין',
]);

function stripHebrewPrefix(clean: string): string {
  if (clean.length <= 3) return clean;
  return clean.replace(/^(וב|דב|שב|מה|וה|ה|ו|ב|ל|מ|ד|כ|ש)/, '');
}

function getWordVisualGlyphWeight(word: string): number {
  let w = 0;
  for (const ch of word) {
    if ('יוןז,.;:\'"״׳()[]1234567890'.includes(ch)) w += 0.52;
    else if ('שמםסעצאחת'.includes(ch)) w += 1.08;
    else w += 0.92;
  }
  return Math.max(0.5, w);
}

/**
 * Parses a Hebrew Daf folio token (e.g., "לג.", "לג.(", ".לג)", "כח:(", "ד:(", "קיג.(", "טז.", "מב:") into "33a", "28b", etc.
 */
function parsePdfHebrewDafToken(
  rawDafToken: string,
  requirePunct = false
): string | null {
  if (!rawDafToken) return null;
  if (requirePunct && !/[.:]/.test(rawDafToken) && !/ע["״'][אב]/.test(rawDafToken)) {
    return null;
  }
  const isAmudBet =
    rawDafToken.includes(':') ||
    rawDafToken.includes('ע"ב') ||
    rawDafToken.includes('ע״ב') ||
    rawDafToken.includes("ע'ב");
  const cleanLetters = rawDafToken
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/ע["״'][אב]/g, '')
    .replace(/[^א-ת]/g, '');
  if (!cleanLetters || cleanLetters.length > 3) return null;

  // Exclude common short Hebrew words so only canonical Gematria numerals match
  const nonNumberWords = new Set([
    'דף', 'בדף', 'מדף', 'לדף', 'שם', 'פרק', 'בפרק', 'אין', 'על', 'אל', 'לא',
    'כל', 'כי', 'אם', 'או', 'גם', 'רק', 'עד', 'מן', 'בן', 'רב', 'רבי', 'תנא',
    'גמ', 'וכו', 'כו', 'זה', 'זו', 'יש', 'לו', 'לה', 'הם', 'הן', 'אף', 'אך',
  ]);
  if (nonNumberWords.has(cleanLetters)) return null;

  // Must follow canonical descending Hebrew Gematria structure (hundreds -> tens -> units)
  if (!/^[ק-ת]?([יכךלמםנןסעפףצץ][א-ט]?|טו|טז|[א-ט])$/.test(cleanLetters)) {
    return null;
  }

  const gematriaMap: Record<string, number> = {
    א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9,
    י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50,
    ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90, ק: 100, ר: 200, ש: 300, ת: 400,
  };
  let sum = 0;
  for (const ch of cleanLetters) {
    sum += gematriaMap[ch] || 0;
  }
  if (sum < 2 || sum > 176) return null;
  return `${sum}${isAmudBet ? 'b' : 'a'}`;
}

function matchPdfHebrewTractate(
  rawWord1?: string,
  rawWord2?: string
): {
  id: string;
  defaultDaf: string;
  nameHe: string;
  nameKa: string;
  consumedTwoWords?: boolean;
} | null {
  if (!rawWord1) return null;
  const clean1 = rawWord1
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[()[\].,:;!?'״"]/g, '')
    .trim();
  const clean2 = (rawWord2 || '')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[()[\].,:;!?'״"]/g, '')
    .trim();

  const stripPrefix = (s: string) =>
    s.replace(/^(ובמסכת|במסכת|ממסכת|למסכת|ומסכת|מסכת|וב|דב|שב|מה|ו|ב|ל|מ|ד|כ|ש)/, '');

  const twoWordCandidates = clean2
    ? [`${clean1} ${clean2}`, `${stripPrefix(clean1)} ${clean2}`]
    : [];
  const hasTwoWord = (target: string) => twoWordCandidates.includes(target);

  if (hasTwoWord('ראש השנה') || (clean1.endsWith('ראש') && clean2 === 'השנה')) {
    return {
      id: 'Rosh_Hashanah',
      defaultDaf: '16a',
      nameHe: 'ראש השנה',
      nameKa: 'როშ ჰაშანა',
      consumedTwoWords: true,
    };
  }
  if (hasTwoWord('מועד קטן')) {
    return {
      id: 'Moed_Katan',
      defaultDaf: '2a',
      nameHe: 'מועד קטן',
      nameKa: 'მოედ კატანი',
      consumedTwoWords: true,
    };
  }
  if (hasTwoWord('בבא קמא')) {
    return {
      id: 'Bava_Kamma',
      defaultDaf: '2a',
      nameHe: 'בבא קמא',
      nameKa: 'ბავა კამა',
      consumedTwoWords: true,
    };
  }
  if (hasTwoWord('בבא מציעא')) {
    return {
      id: 'Bava_Metzia',
      defaultDaf: '2a',
      nameHe: 'בבא מציעא',
      nameKa: 'ბავა მეცია',
      consumedTwoWords: true,
    };
  }
  if (hasTwoWord('בבא בתרא')) {
    return {
      id: 'Bava_Batra',
      defaultDaf: '2a',
      nameHe: 'בבא בתרא',
      nameKa: 'ბავა ბათრა',
      consumedTwoWords: true,
    };
  }
  if (hasTwoWord('עבודה זרה')) {
    return {
      id: 'Avodah_Zarah',
      defaultDaf: '2a',
      nameHe: 'עבודה זרה',
      nameKa: 'ავოდა ზარა',
      consumedTwoWords: true,
    };
  }

  const singleMap: Record<
    string,
    { id: string; defaultDaf: string; nameHe: string; nameKa: string }
  > = {
    ברכות: { id: 'Berakhot', defaultDaf: '2a', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
    שבת: { id: 'Shabbat', defaultDaf: '21b', nameHe: 'שבת', nameKa: 'შაბათი' },
    עירובין: { id: 'Eruvin', defaultDaf: '2a', nameHe: 'עירובין', nameKa: 'ერუვინი' },
    פסחים: { id: 'Pesachim', defaultDaf: '2a', nameHe: 'פסחים', nameKa: 'ფესახიმი' },
    שקלים: { id: 'Shekalim', defaultDaf: '2a', nameHe: 'שקלים', nameKa: 'შეკალიმი' },
    יומא: { id: 'Yoma', defaultDaf: '2a', nameHe: 'יומא', nameKa: 'იომა' },
    סוכה: { id: 'Sukkah', defaultDaf: '2a', nameHe: 'סוכה', nameKa: 'სუკა' },
    ביצה: { id: 'Beitzah', defaultDaf: '2a', nameHe: 'ביצה', nameKa: 'ბეიცა' },
    רה: { id: 'Rosh_Hashanah', defaultDaf: '16a', nameHe: 'ראש השנה', nameKa: 'როშ ჰაშანა' },
    תענית: { id: 'Taanit', defaultDaf: '2a', nameHe: 'תענית', nameKa: 'თაანითი' },
    מגילה: { id: 'Megillah', defaultDaf: '2a', nameHe: 'מגילה', nameKa: 'მეგილა' },
    מוק: { id: 'Moed_Katan', defaultDaf: '2a', nameHe: 'מועד קטן', nameKa: 'მოედ კატანი' },
    חגיגה: { id: 'Chagigah', defaultDaf: '2a', nameHe: 'חגיגה', nameKa: 'ხაგიგა' },
    יבמות: { id: 'Yevamot', defaultDaf: '2a', nameHe: 'יבמות', nameKa: 'იევამოთი' },
    כתובות: { id: 'Ketubot', defaultDaf: '2a', nameHe: 'כתובות', nameKa: 'ქეთუბოთი' },
    נדרים: { id: 'Nedarim', defaultDaf: '2a', nameHe: 'נדרים', nameKa: 'ნედარიმი' },
    נזיר: { id: 'Nazir', defaultDaf: '2a', nameHe: 'נזיר', nameKa: 'ნაზირი' },
    סוטה: { id: 'Sotah', defaultDaf: '2a', nameHe: 'סוטה', nameKa: 'სოტა' },
    גיטין: { id: 'Gittin', defaultDaf: '2a', nameHe: 'גיטין', nameKa: 'გიტინი' },
    קידושין: { id: 'Kiddushin', defaultDaf: '2a', nameHe: 'קידושין', nameKa: 'კიდუშინი' },
    בק: { id: 'Bava_Kamma', defaultDaf: '2a', nameHe: 'בבא קמא', nameKa: 'ბავა კამა' },
    במ: { id: 'Bava_Metzia', defaultDaf: '2a', nameHe: 'בבא מציעא', nameKa: 'ბავა მეცია' },
    בב: { id: 'Bava_Batra', defaultDaf: '2a', nameHe: 'בבא בתרא', nameKa: 'ბავა ბათრა' },
    סנהדרין: { id: 'Sanhedrin', defaultDaf: '2a', nameHe: 'סנהדרין', nameKa: 'სანჰედრინი' },
    מכות: { id: 'Makkot', defaultDaf: '2a', nameHe: 'מכות', nameKa: 'მაკოთი' },
    שבועות: { id: 'Shevuot', defaultDaf: '2a', nameHe: 'שבועות', nameKa: 'შევუოთი' },
    עז: { id: 'Avodah_Zarah', defaultDaf: '2a', nameHe: 'עבודה זרה', nameKa: 'ავოდა ზარა' },
    הוריות: { id: 'Horayot', defaultDaf: '2a', nameHe: 'הוריות', nameKa: 'ჰორაიოთი' },
    זבחים: { id: 'Zevachim', defaultDaf: '2a', nameHe: 'זבחים', nameKa: 'ზევახიმი' },
    מנחות: { id: 'Menachot', defaultDaf: '2a', nameHe: 'מנחות', nameKa: 'მენახოთი' },
    חולין: { id: 'Chullin', defaultDaf: '2a', nameHe: 'חולין', nameKa: 'ხულინი' },
    בכורות: { id: 'Bekhorot', defaultDaf: '2a', nameHe: 'בכורות', nameKa: 'ბეხოროთი' },
    ערכין: { id: 'Arakhin', defaultDaf: '2a', nameHe: 'ערכין', nameKa: 'არახინი' },
    תמורה: { id: 'Temurah', defaultDaf: '2a', nameHe: 'תמורה', nameKa: 'თემურა' },
    כריתות: { id: 'Keritot', defaultDaf: '2a', nameHe: 'כריתות', nameKa: 'ქერითოთი' },
    מעילה: { id: 'Meilah', defaultDaf: '2a', nameHe: 'מעילה', nameKa: 'მეილა' },
    תמיד: { id: 'Tamid', defaultDaf: '25b', nameHe: 'תמיד', nameKa: 'თამიდი' },
    נדה: { id: 'Niddah', defaultDaf: '2a', nameHe: 'נדה', nameKa: 'ნიდა' },
  };

  const hasAbbrevQuote = /["״'׳]/.test(rawWord1);
  for (const cand of [clean1, stripPrefix(clean1)]) {
    if (
      (cand === 'רה' ||
        cand === 'מוק' ||
        cand === 'בק' ||
        cand === 'במ' ||
        cand === 'בב' ||
        cand === 'עז') &&
      !hasAbbrevQuote
    ) {
      continue;
    }
    if (singleMap[cand]) {
      return singleMap[cand];
    }
  }
  return null;
}

const FAMOUS_PEREK_TRACTATE_MAP: Record<
  string,
  { id: string; nameHe: string; nameKa: string }
> = {
  'אין עומדין': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'תפלת השחר': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'היה קורא': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'כיצד מברכין': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'שלשה שאכלו': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'הרואה': { id: 'Berakhot', nameHe: 'ברכות', nameKa: 'ბერახოთი' },
  'בראשונה': { id: 'Yoma', nameHe: 'יומא', nameKa: 'იომა' },
  'לולב וערבה': { id: 'Sukkah', nameHe: 'סוכה', nameKa: 'სუკა' },
  'לולב הגזול': { id: 'Sukkah', nameHe: 'סוכה', nameKa: 'სუკა' },
  'במה מדליקין': { id: 'Shabbat', nameHe: 'שבת', nameKa: 'შაბათი' },
  'כלל גדול': { id: 'Shabbat', nameHe: 'שבת', nameKa: 'შაბათი' },
  'אלו מציאות': { id: 'Bava_Metzia', nameHe: 'בבא מציעא', nameKa: 'ბავა მეცია' },
  'המפקיד': { id: 'Bava_Metzia', nameHe: 'בבא מציעא', nameKa: 'ბავა მეცია' },
  'הזהב': { id: 'Bava_Metzia', nameHe: 'בבא מציעא', nameKa: 'ბავა მეცია' },
  'חלק': { id: 'Sanhedrin', nameHe: 'סנהדרין', nameKa: 'სანჰედრინი' },
};

function resolvePdfHotspotDafCitation(
  idx: number,
  allHotspots: VilnaPdfHotspot[],
  currentTractateId: string,
  currentTractateHe: string,
  currentTractateKa: string
): {
  startIdx: number;
  endIdx: number;
  markStartIdx: number;
  markEndIdx: number;
  tractateId: string;
  tractateNameHe: string;
  tractateNameKa: string;
  dafId: string;
  citeHe: string;
  contextSnippetHe: string;
} | null {
  const spot = allHotspots[idx];
  if (!spot) return null;

  const isDafWord = (w?: string) =>
    Boolean(
      w &&
        /^(דף|בדף|מדף|לדף|ודף)$/.test(
          w.replace(/[\u0591-\u05C7()[\].,:;!?'״"]/g, '').trim()
        )
    );

  if (spot.isSmallMarker && !isDafWord(spot.word)) return null;

  let dafWordIdx = -1;
  let numWordIdx = -1;
  let parsedDaf: string | null = null;
  let startIdx = idx;
  let endIdx = idx;
  let explicitTractate: {
    id: string;
    nameHe: string;
    nameKa: string;
  } | null = null;

  const prevSpot = allHotspots[idx - 1];
  const nextSpot = allHotspots[idx + 1];

  // Combine token with any adjacent punctuation from the partner word (e.g. "(.דף כד)" where the dot is attached to ".דף")
  const parseWithPartnerPunct = (numWord: string, partnerWord: string) => {
    const direct = parsePdfHebrewDafToken(numWord);
    if (direct && (/[.:]/.test(numWord) || /ע["״'][אב]/.test(numWord))) {
      return direct;
    }
    if (partnerWord.includes(':')) {
      return parsePdfHebrewDafToken(`${numWord}:`) || direct;
    }
    if (partnerWord.includes('.')) {
      return parsePdfHebrewDafToken(`${numWord}.`) || direct;
    }
    return direct;
  };

  // Single-token check: "(דף כד.)" / "(דף כד:)" in a single hotspot
  const singleDafMatch = spot.word.match(/[(\[]?(?:ב|מ|ל|ו)?דף[\s\-_־\.]*([א-ת]{1,3})([.:]?)[)\]]?/);
  if (singleDafMatch && singleDafMatch[1]) {
    const cand = parsePdfHebrewDafToken(singleDafMatch[1] + (singleDafMatch[2] || '.'));
    if (cand) {
      parsedDaf = cand;
      startIdx = idx;
      endIdx = idx;
      numWordIdx = idx;
      dafWordIdx = idx;
    }
  } else if (/^[(\[][א-ת]{1,3}[.:][)\]]$/.test(spot.word)) {
    const cand = parsePdfHebrewDafToken(spot.word, true);
    if (cand) {
      parsedDaf = cand;
      startIdx = idx;
      endIdx = idx;
      numWordIdx = idx;
    }
  }

  // Case 1a: Tapped "דף" (e.g. ")דף" or "(דף" or "(.דף") followed by Daf number (e.g. "כד." or "כד)")
  if (
    !parsedDaf &&
    isDafWord(spot.word) &&
    nextSpot &&
    nextSpot.section === spot.section &&
    parseWithPartnerPunct(nextSpot.word, spot.word)
  ) {
    dafWordIdx = idx;
    numWordIdx = idx + 1;
    parsedDaf = parseWithPartnerPunct(nextSpot.word, spot.word);
    startIdx = idx;
    endIdx = idx + 1;
  }
  // Case 1b: Tapped "דף" when the Daf number is the preceding hotspot on the same row/section (visual RTL order)
  else if (
    !parsedDaf &&
    isDafWord(spot.word) &&
    prevSpot &&
    prevSpot.section === spot.section &&
    parseWithPartnerPunct(prevSpot.word, spot.word)
  ) {
    dafWordIdx = idx;
    numWordIdx = idx - 1;
    parsedDaf = parseWithPartnerPunct(prevSpot.word, spot.word);
    startIdx = idx - 1;
    endIdx = idx;
  }
  // Case 2a: Tapped the Daf number token itself (e.g. "כד.(" or "כד.") preceded by "דף"
  else if (
    prevSpot &&
    prevSpot.section === spot.section &&
    isDafWord(prevSpot.word) &&
    parseWithPartnerPunct(spot.word, prevSpot.word)
  ) {
    dafWordIdx = idx - 1;
    numWordIdx = idx;
    parsedDaf = parseWithPartnerPunct(spot.word, prevSpot.word);
    startIdx = idx - 1;
    endIdx = idx;
  }
  // Case 2b: Tapped the Daf number token itself followed by "דף" (visual RTL order)
  else if (
    nextSpot &&
    nextSpot.section === spot.section &&
    isDafWord(nextSpot.word) &&
    parseWithPartnerPunct(spot.word, nextSpot.word)
  ) {
    dafWordIdx = idx + 1;
    numWordIdx = idx;
    parsedDaf = parseWithPartnerPunct(spot.word, nextSpot.word);
    startIdx = idx;
    endIdx = idx + 1;
  }
  // Case 3: Tapped a Tractate token (e.g. "בברכות" or ")סנהדרין")
  else {
    const trMatch = matchPdfHebrewTractate(spot.word, nextSpot?.word);
    if (trMatch) {
      const trLen = trMatch.consumedTwoWords ? 2 : 1;
      explicitTractate = {
        id: trMatch.id,
        nameHe: trMatch.nameHe,
        nameKa: trMatch.nameKa,
      };
      startIdx = idx;
      endIdx = idx + trLen - 1;
      // Look up to 6 words ahead in the same section for "דף <num>" (e.g. "בברכות פרק אין עומדין )דף לג.(")
      for (let k = idx + trLen; k <= Math.min(allHotspots.length - 2, idx + trLen + 5); k++) {
        if (allHotspots[k].section !== spot.section) break;
        if (
          isDafWord(allHotspots[k].word) &&
          allHotspots[k + 1]?.section === spot.section &&
          parsePdfHebrewDafToken(allHotspots[k + 1].word)
        ) {
          parsedDaf = parsePdfHebrewDafToken(allHotspots[k + 1].word);
          dafWordIdx = k;
          numWordIdx = k + 1;
          if (k === idx + trLen) {
            endIdx = k + 1;
          }
          break;
        }
      }
      if (!parsedDaf) {
        const directNext = allHotspots[idx + trLen];
        if (directNext && directNext.section === spot.section) {
          const directDaf = parsePdfHebrewDafToken(directNext.word, true);
          if (directDaf) {
            parsedDaf = directDaf;
            numWordIdx = idx + trLen;
            endIdx = idx + trLen;
          }
        }
      }
    }
  }

  if (!parsedDaf) return null;

  // Resolve Tractate if not explicitly tapped in Case 3:
  // Scan backward up to 18 hotspots in the same section from dafWordIdx to find the nearest Tractate or Perek name
  if (!explicitTractate && dafWordIdx >= 0) {
    for (let k = dafWordIdx - 1; k >= Math.max(0, dafWordIdx - 18); k--) {
      const candSpot = allHotspots[k];
      if (!candSpot || candSpot.section !== spot.section) break;
      if (candSpot.stopAfter === ':' || /:\s*$/.test(candSpot.word)) break;
      const cleanCand = candSpot.word
        .replace(/[\u0591-\u05C7()[\].,:;!?'״"]/g, '')
        .trim();

      if (cleanCand === 'לקמן' || cleanCand === 'לעיל') {
        explicitTractate = {
          id: currentTractateId,
          nameHe: currentTractateHe,
          nameKa: currentTractateKa,
        };
        if (k === dafWordIdx - 1) startIdx = k;
        break;
      }

      const tr1 = matchPdfHebrewTractate(candSpot.word, allHotspots[k + 1]?.word);
      if (tr1) {
        explicitTractate = {
          id: tr1.id,
          nameHe: tr1.nameHe,
          nameKa: tr1.nameKa,
        };
        if (k >= dafWordIdx - 2) startIdx = k;
        break;
      }

      const nextCand = allHotspots[k + 1];
      if (nextCand && nextCand.section === spot.section) {
        const cleanNext = nextCand.word
          .replace(/[\u0591-\u05C7()[\].,:;!?'״"]/g, '')
          .trim();
        const twoWordPerek = `${cleanCand} ${cleanNext}`;
        if (FAMOUS_PEREK_TRACTATE_MAP[twoWordPerek]) {
          explicitTractate = FAMOUS_PEREK_TRACTATE_MAP[twoWordPerek];
          break;
        }
      }
      if (FAMOUS_PEREK_TRACTATE_MAP[cleanCand]) {
        explicitTractate = FAMOUS_PEREK_TRACTATE_MAP[cleanCand];
        break;
      }
    }
  }

  // Fallback to current tractate (or Berakhot if daf number exceeds Taanit's 31 dapim)
  if (!explicitTractate) {
    const dafNumInt = parseInt(parsedDaf, 10);
    if (currentTractateId === 'Taanit' && dafNumInt > 31) {
      explicitTractate = {
        id: 'Berakhot',
        nameHe: 'ברכות',
        nameKa: 'ბერახოთი',
      };
    } else {
      explicitTractate = {
        id: currentTractateId,
        nameHe: currentTractateHe,
        nameKa: currentTractateKa,
      };
    }
  }

  const dafTokenDisplay =
    numWordIdx >= 0
      ? allHotspots[numWordIdx].word.replace(/[()[\]]/g, '').trim()
      : parsedDaf;

  // Build contextSnippetHe from surrounding words in the same commentary/gemara entry so the Source Note Window can focus on the exact cited sugya segment
  const contextWords: string[] = [];
  const minScan = Math.max(0, startIdx - 10);
  const maxScan = Math.min(allHotspots.length - 1, endIdx + 14);
  // Prefer words immediately following the citation (usually the quoted phrase itself), then preceding words; stop at ':' entry boundaries
  for (let k = endIdx + 1; k <= maxScan; k++) {
    const hs = allHotspots[k];
    if (!hs || hs.section !== spot.section) break;
    if (hs.isSmallMarker) continue;
    const cw = hs.cleanWord;
    if (cw.length >= 2 && !isDafWord(hs.word)) {
      contextWords.push(cw);
    }
    if (hs.stopAfter === ':' || /:\s*$/.test(hs.word)) break;
  }
  for (let k = startIdx - 1; k >= minScan; k--) {
    const hs = allHotspots[k];
    if (!hs || hs.section !== spot.section) break;
    if (hs.stopAfter === ':' || /:\s*$/.test(hs.word)) break;
    if (hs.isSmallMarker) continue;
    const cw = hs.cleanWord;
    if (cw.length >= 2 && !isDafWord(hs.word)) {
      contextWords.push(cw);
    }
  }

  return {
    startIdx,
    endIdx,
    // Blue highlight covers only the daf reference itself ("(דף ז:)" / "דף ז:"), never the lead word (לקמן / tractate name).
    markStartIdx:
      dafWordIdx >= 0 && numWordIdx >= 0
        ? Math.min(dafWordIdx, numWordIdx)
        : numWordIdx >= 0
          ? numWordIdx
          : Math.min(startIdx, endIdx),
    markEndIdx:
      dafWordIdx >= 0 && numWordIdx >= 0
        ? Math.max(dafWordIdx, numWordIdx)
        : numWordIdx >= 0
          ? numWordIdx
          : Math.max(startIdx, endIdx),
    tractateId: explicitTractate.id,
    tractateNameHe: explicitTractate.nameHe,
    tractateNameKa: explicitTractate.nameKa,
    dafId: parsedDaf,
    citeHe: `${explicitTractate.nameHe} דף ${dafTokenDisplay}`,
    contextSnippetHe:
      contextWords.slice(0, 14).join(' ') || `${explicitTractate.nameHe} דף ${dafTokenDisplay}`,
  };
}

/**
 * Matches a PDF word + row context to the best TalmudSentence in dafData
 */
function matchHotspotToSentence(
  word: string,
  rowText: string,
  section: 'header' | 'mishnah' | 'gemara' | 'rashi' | 'tosafot' | 'margin',
  effectiveMishnah: TalmudSentence[],
  effectiveGemara: TalmudSentence[],
  effectiveRashi: TalmudSentence[],
  effectiveTosafot: TalmudSentence[],
  dafData: DafPageData
): TalmudSentence {
  const cleanW = normalizeHebrewWord(word);
  const pool =
    section === 'rashi'
      ? effectiveRashi
      : section === 'tosafot'
        ? effectiveTosafot
        : section === 'mishnah'
          ? effectiveMishnah
          : [...effectiveGemara, ...effectiveMishnah];

  if (pool.length > 0 && cleanW.length >= 2) {
    const rowWords = rowText
      .split(/\s+/)
      .map((w) => normalizeHebrewWord(w))
      .filter((w) => w.length >= 2);

    let bestSent = pool[0];
    let bestScore = -1;

    for (const s of pool) {
      const sPlain = normalizeHebrewWord(
        `${s.dibburHamatchil || ''} ${s.hebrewText || s.hebrew || ''}`
      );
      let score = 0;
      if (sPlain.includes(cleanW)) score += 4;
      for (const rw of rowWords) {
        if (sPlain.includes(rw)) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        bestSent = s;
      }
    }
    if (bestSent) {
      if (rowText && rowText.trim().length > 2) {
        return {
          ...bestSent,
          hebrewText: rowText.trim(),
        };
      }
      return bestSent;
    }
  }

  const fallbackSent =
    effectiveMishnah[0] ||
    effectiveGemara[0] || {
      id: `${dafData.tractateId}-${dafData.dafId}-${section}-auto`,
      source: section === 'rashi' || section === 'tosafot' ? section : 'gemara',
      hebrewText: rowText || word,
      translationHe: rowText || word,
      translationKa: 'თალმუდის ორიგინალური სტრიქონი ვილნას დაფიდან.',
      explanationKa: 'ვილნას შასის კლასიკური ტექსტი და კომენტარი.',
      explanationHe: rowText || word,
    };

  return {
    ...fallbackSent,
    hebrewText: rowText && rowText.trim().length > 1 ? rowText.trim() : fallbackSent.hebrewText,
  };
}

/**
 * Extracts exact per-word RTL coordinates AND small index markers ((א), (א, א, 1..9, [א])
 * + marginal commentary entries (הגהות הב"ח, מסורת הש"ס, עין משפט, תורה אור, הגהות הגר"א)
 * from PDF.js textContent.
 */
function extractHotspotsFromTextContent(
  items: Array<Record<string, unknown>>,
  viewport: pdfjsLib.PageViewport,
  isAmudBet: boolean,
  effectiveMishnah: TalmudSentence[],
  effectiveGemara: TalmudSentence[],
  effectiveRashi: TalmudSentence[],
  effectiveTosafot: TalmudSentence[],
  dafData: DafPageData
): VilnaPdfHotspot[] {
  interface RawPdfRun {
    str: string;
    quoteAdjacent?: boolean;
    vpLeft: number;
    vpTop: number;
    vpWidth: number;
    vpHeight: number;
    pdfH: number;
    /** PDF font resource of the run: separates opening typefaces from the body script. */
    font?: string;
    leftPct: number;
    topPct: number;
    section: 'header' | 'mishnah' | 'gemara' | 'rashi' | 'tosafot' | 'margin';
    /** Label for the run if it turns out to be main text. */
    mainSection?: 'mishnah' | 'gemara';
    marginCommType?: MarginCommentaryType;
    marginEntryKey?: string;
    marginEntryKeys?: string[];
    isOuterRambamNumeral?: boolean;
    isEinMishpatEntryKeyRun?: boolean;
  }

  const vpW = Math.max(1, viewport.width);
  const vpH = Math.max(1, viewport.height);
  const initialRuns: RawPdfRun[] = [];
  const stopMarks: PdfStopMark[] = [];
  const quoteMarks: PdfQuoteMark[] = [];
  const isSiddurPdf = dafData.tractateId.startsWith('Siddur_');
  const isChumashPdf = dafData.tractateId.startsWith('Chumash_');

  // Locate the real gutters between the side margins and the main text on this scan.
  const marginGutters =
    isSiddurPdf || isChumashPdf
      ? REFERENCE_GUTTERS
      : findMarginGutters(
          items
            .filter((it) => String(it.str || '').trim() && Array.isArray(it.transform))
            .map((it) => {
              const t = it.transform as number[];
              const w = Math.max(2, Number(it.width) || 0);
              const [x1, y1] = viewport.convertToViewportPoint(Number(t[4]) || 0, Number(t[5]) || 0);
              const [x2] = viewport.convertToViewportPoint((Number(t[4]) || 0) + w, Number(t[5]) || 0);
              return {
                leftPct: (Math.min(x1, x2) / vpW) * 100,
                rightPct: (Math.max(x1, x2) / vpW) * 100,
                topPct: (y1 / vpH) * 100,
              };
            })
        );

  for (const rawItem of items) {
    let str = String(rawItem.str || '').trim();
    if (isSiddurPdf || isChumashPdf) {
      // Strip decorative border ASCII characters from scanned Siddur/Chumash OCR while keeping Hebrew, digits, and brackets
      str = str
        .replace(/[^\u0590-\u05FF0-9()\[\].,:;'"״׳\s\-–—]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    // Quote marks are kept briefly: they reveal abbreviations (ב"ח) and are dropped in Step 1.
    const isQuoteOnly = /^["'״׳`]+$/.test(str);
    const transform = rawItem.transform as number[] | undefined;
    const markPdfH =
      transform && transform.length >= 6
        ? Math.hypot(Number(transform[2]) || 0, Number(transform[3]) || 0) || Number(rawItem.height) || 10
        : 10;
    const isMarkInMargin = (left: number, right: number) => {
      if (isSiddurPdf || isChumashPdf) return false;
      const nx = normalizeVilnaX((left + right) / 2, marginGutters);
      return nx < 14.0 || nx > 80.2;
    };
    // Separate quote runs (ר' / ק"ש in Mac-Hebrew scans): remember them so the word they follow
    // keeps its abbreviation mark for dibbur-hamatchil matching.
    if (isQuoteOnly && transform && transform.length >= 6) {
      const [qx1, qy] = viewport.convertToViewportPoint(Number(transform[4]) || 0, Number(transform[5]) || 0);
      const [qx2] = viewport.convertToViewportPoint((Number(transform[4]) || 0) + Math.max(1, Number(rawItem.width) || 2), Number(transform[5]) || 0);
      const qLeft = (Math.min(qx1, qx2) / vpW) * 100;
      const qRight = (Math.max(qx1, qx2) / vpW) * 100;
      quoteMarks.push({
        leftPct: qLeft,
        rightPct: qRight,
        baselinePct: (qy / vpH) * 100,
        mark: /["״]/.test(str) || str.length > 1 ? '"' : "'",
        pdfH: markPdfH,
        isMargin: isMarkInMargin(qLeft, qRight),
      });
    }
    // Standalone "." / ":" runs end a dibbur hamatchil; remember where they sit before dropping them.
    if (str && /^[.:'"״׳\s]+$/.test(str) && /[.:]/.test(str) && transform && transform.length >= 6) {
      const [sx1, sy] = viewport.convertToViewportPoint(Number(transform[4]) || 0, Number(transform[5]) || 0);
      const [sx2] = viewport.convertToViewportPoint((Number(transform[4]) || 0) + Math.max(1, Number(rawItem.width) || 2), Number(transform[5]) || 0);
      const sLeft = (Math.min(sx1, sx2) / vpW) * 100;
      const sRight = (Math.max(sx1, sx2) / vpW) * 100;
      stopMarks.push({
        leftPct: sLeft,
        rightPct: sRight,
        baselinePct: (sy / vpH) * 100,
        mark: str.includes(':') ? ':' : '.',
        pdfH: markPdfH,
        isMargin: isMarkInMargin(sLeft, sRight),
      });
    }
    // Accept Hebrew letters, digits (for Torah Or 1..9), and parentheses/brackets (for (א), [א])
    if (!str || (!isQuoteOnly && !/[\u0590-\u05FF0-9\(\)\[\]]/.test(str) && !isCircleMarker(str))) continue;
    // Skip pure punctuation like standalone "." or ":" unless it's a bracket, digit or quote
    if (!isQuoteOnly && /^[.,:;'"״׳\-–—]+$/.test(str)) continue;

    if (!transform || transform.length < 6) continue;

    const pdfX = Number(transform[4]) || 0;
    const pdfY = Number(transform[5]) || 0;
    const pdfH = Math.max(
      5.5,
      Math.hypot(Number(transform[2]) || 0, Number(transform[3]) || 0) ||
        Number(rawItem.height) ||
        10
    );
    const pdfW = Math.max(2, Number(rawItem.width) || str.length * 5);

    const [vpX1, vpBaselineY] = viewport.convertToViewportPoint(pdfX, pdfY);
    const [vpX2, vpTopY] = viewport.convertToViewportPoint(
      pdfX + pdfW,
      pdfY + pdfH * 0.88
    );

    const vpLeft = Math.min(vpX1, vpX2);
    const vpWidth = Math.max(2.5, Math.abs(vpX2 - vpX1));
    const vpHeight = Math.max(6.5, Math.abs(vpBaselineY - vpTopY) * 1.16);
    const vpTop = Math.min(vpBaselineY, vpTopY) - vpHeight * 0.08;

    const leftPct = (vpLeft / vpW) * 100;
    const topPct = (vpTop / vpH) * 100;

    if (leftPct < -2 || leftPct > 100 || topPct < -2 || topPct > 100) continue;

    let section: RawPdfRun['section'];
    if (isChumashPdf) {
      if (topPct < 6.5) {
        section = 'header';
      } else if (topPct < 48.5) {
        // Upper Mikraot Gedolot tier: Right wide Torah column ('mishnah') + Left Targum Onkelos column ('gemara')
        section = leftPct >= 35.5 ? 'mishnah' : 'gemara';
      } else if (topPct < 74.0) {
        // Middle tier: Rashi commentary (פירש״י)
        section = 'rashi';
      } else {
        // Lower tier: Baal HaTurim, Siftei Chachamim, Ramban, Ibn Ezra
        section = 'tosafot';
      }
    } else if (isSiddurPdf) {
      if (topPct < 11.5 && (pdfH < 8.5 || str.includes('שויתי') || str.includes('נהורא'))) {
        section = 'header';
      } else if (topPct >= 66.0 && pdfH < 9.2) {
        // Bottom פירוש כוונת הלב / עיון תפלה commentary section on Siddur page
        section = 'rashi';
      } else if (pdfH >= 11.4 && topPct < 66.0) {
        section = 'mishnah';
      } else {
        section = 'gemara';
      }
    } else {
      // Only the side margins are found by position (blank gutters); which text a run belongs
      // to — Gemara, Rashi or Tosafot — is decided below from the scan's text streams.
      const x = normalizeVilnaX(leftPct + (vpWidth / vpW) * 50, marginGutters);
      section = x < 14.0 || x > 80.2 ? 'margin' : 'gemara';
    }

    initialRuns.push({
      str,
      vpLeft,
      vpTop,
      vpWidth,
      vpHeight,
      pdfH,
      font: typeof rawItem.fontName === 'string' ? rawItem.fontName : undefined,
      leftPct,
      topPct,
      section,
      mainSection: topPct < 31.2 ? 'mishnah' : 'gemara',
    });
  }

  if (initialRuns.length === 0) return [];

  if (!isSiddurPdf && !isChumashPdf) {
    // Gemara by its body type; Rashi and Tosafot by their own text streams and typefaces.
    assignPrintedSections(initialRuns);
  }

  // Step 1: Pre-merge adjacent bracket/parenthesis tokens in stream order
  // (e.g., "(" + "א" + ")" -> "(א)" for Hagahot HaBach, "(" + "א" -> "(א" for Masoret HaShas)
  const runs: RawPdfRun[] = [];
  for (let i = 0; i < initialRuns.length; i++) {
    const cur = { ...initialRuns[i] };
    while (
      i + 1 < initialRuns.length &&
      Math.abs(initialRuns[i + 1].topPct - cur.topPct) < 0.65 &&
      Math.abs(
        initialRuns[i + 1].leftPct - (cur.leftPct + (cur.vpWidth / vpW) * 100)
      ) < 1.25 &&
      /^[()\[\]\u05D0-\u05EA]{1,4}$/.test(cur.str + initialRuns[i + 1].str) &&
      // A complete one-sided marker followed by another letter is TWO indices, not a word.
      canJoinMarkerFragments(cur.str, initialRuns[i + 1].str, cur.str + initialRuns[i + 1].str) &&
      (/[\(\)\[\]]/.test(cur.str) || /[\(\)\[\]]/.test(initialRuns[i + 1].str))
    ) {
      const nxt = initialRuns[++i];
      const minVpLeft = Math.min(cur.vpLeft, nxt.vpLeft);
      const maxVpRight = Math.max(cur.vpLeft + cur.vpWidth, nxt.vpLeft + nxt.vpWidth);
      cur.str = cur.str + nxt.str;
      cur.vpLeft = minVpLeft;
      cur.vpWidth = maxVpRight - minVpLeft;
      cur.leftPct = (minVpLeft / vpW) * 100;
      cur.pdfH = Math.min(cur.pdfH, nxt.pdfH);
      cur.quoteAdjacent = cur.quoteAdjacent || nxt.quoteAdjacent;
    }
    // A quote mark glued to a letter makes it an abbreviation (ב"ח, כ"ב) — remember that before
    // the quote itself is discarded, so the letter is never mistaken for a reference marker.
    if (/^["'״׳`]+$/.test(cur.str.trim())) {
      const touchesQuote = (r?: RawPdfRun) => {
        if (!r) return false;
        const rRight = r.leftPct + (r.vpWidth / vpW) * 100;
        const qRight = cur.leftPct + (cur.vpWidth / vpW) * 100;
        const gap = Math.max(cur.leftPct - rRight, r.leftPct - qRight);
        return (
          Math.abs(r.topPct - cur.topPct) < 0.65 &&
          gap < 0.6 &&
          Math.abs(r.pdfH - cur.pdfH) <= Math.max(0.8, cur.pdfH * 0.25)
        );
      };
      const prevKept = runs[runs.length - 1];
      if (touchesQuote(prevKept)) prevKept.quoteAdjacent = true;
      const nextRaw = initialRuns[i + 1];
      if (touchesQuote(nextRaw)) nextRaw.quoteAdjacent = true;
      continue;
    }
    // Discard lonely bracket without any letter or digit
    if (!/[\u0590-\u05FF0-9]/.test(cur.str) && !isCircleMarker(cur.str) && !/^[()[\]]{1,2}$/.test(cur.str)) continue;
    runs.push(cur);
  }

  // Step 2: Walk margin runs to tag commentary type and entry key.
  // CRITICAL: Maintain SEPARATE state for Left Margin (leftPct < 50) and Right Margin (leftPct >= 50)
  // so commentary headers and entry keys from opposite sides of the Daf folio NEVER cross-contaminate!
  // Vilna layout: Ein Mishpat sits on the OUTER margin (left on amud A, right on amud B).
  let leftMarginComm: MarginCommentaryType = isAmudBet ? 'masoret' : 'ein-mishpat';
  let leftMarginKey: string | undefined;
  let leftMarginKeys: string[] | undefined;
  let rightMarginComm: MarginCommentaryType = isAmudBet ? 'ein-mishpat' : 'masoret';
  let rightMarginKey: string | undefined;
  let rightMarginKeys: string[] | undefined;

  // Walk each margin column top-to-bottom (right-to-left within a line) so a commentary header
  // applies to the entries printed below it, regardless of the PDF stream order.
  const marginWalk = runs
    .filter((r) => r.section === 'margin')
    .sort((a, b) => {
      const sideDiff = Number(a.leftPct >= 50) - Number(b.leftPct >= 50);
      if (sideDiff !== 0) return sideDiff;
      const ya = a.vpTop + a.vpHeight * 0.5;
      const yb = b.vpTop + b.vpHeight * 0.5;
      if (Math.abs(ya - yb) > Math.max(2, Math.min(a.vpHeight, b.vpHeight) * 0.5)) return ya - yb;
      return b.vpLeft + b.vpWidth - (a.vpLeft + a.vpWidth);
    });
  for (let wi = 0; wi < marginWalk.length; wi++) {
    const run = marginWalk[wi];
    if (run.section === 'margin') {
      const isRightCol = run.leftPct >= 50;
      let activeMarginComm = isRightCol ? rightMarginComm : leftMarginComm;
      let activeMarginKey = isRightCol ? rightMarginKey : leftMarginKey;
      let activeMarginKeys = isRightCol ? rightMarginKeys : leftMarginKeys;

      const s = run.str;
      if (s.includes('מסורת הש') || s.includes('מסורת הש״ס')) {
        activeMarginComm = 'masoret';
        activeMarginKey = undefined;
        activeMarginKeys = undefined;
      } else if (s.includes('הגהות הב') || s.includes('הגהות הב״ח')) {
        activeMarginComm = 'bach';
        activeMarginKey = undefined;
        activeMarginKeys = undefined;
      } else if (s.includes('עין משפט') || s.includes('נר מצוה')) {
        activeMarginComm = 'ein-mishpat';
        activeMarginKey = undefined;
        activeMarginKeys = undefined;
      } else if (s.includes('תורה אור')) {
        activeMarginComm = 'torah-or';
        activeMarginKey = undefined;
        activeMarginKeys = undefined;
      } else if (s.includes('גליון הש') || s.includes('גליון הש״ס') || s.includes('גליון הש"ס')) {
        activeMarginComm = 'gilyon-hashas';
        activeMarginKey = 'גליון';
        activeMarginKeys = undefined;
      } else if (
        s.includes('הגהות הגר') ||
        s.includes('הגהות מהר')
      ) {
        activeMarginComm = 'gra';
        activeMarginKey = undefined;
        activeMarginKeys = undefined;
      } else if (s.includes('מוסף רש')) {
        activeMarginComm = 'musaf-rashi';
        activeMarginKey = 'א';
        activeMarginKeys = undefined;
      } else if (s.includes('רבינו חננאל')) {
        activeMarginComm = 'rabbeinu-chananel';
        activeMarginKey = 'א';
        activeMarginKeys = undefined;
      }

      const trimmedS = s.trim();
      const firstTok = (trimmedS.split(/\s+/)[0] || '').trim();
      const nextSameRow = marginWalk[wi + 1];
      const hasSameRowFollower = Boolean(
        nextSameRow &&
          (nextSameRow.leftPct >= 50) === isRightCol &&
          Math.abs(
            nextSameRow.vpTop + nextSameRow.vpHeight * 0.5 - (run.vpTop + run.vpHeight * 0.5)
          ) <= Math.max(run.vpHeight, nextSameRow.vpHeight) * 0.55
      );
      const nextStrClean = nextSameRow?.str.trim() || '';
      const isOuterRambam = Boolean(
        activeMarginComm === 'ein-mishpat' &&
          hasSameRowFollower &&
          /^[\u05D0-\u05EA]{1,3}$/.test(trimmedS) &&
          /^[\u05D0-\u05EA](?:\s+[\u05D0-\u05EA]){0,3}[.,;\-–—־]?$/.test(nextStrClean) &&
          (run.pdfH >= (nextSameRow?.pdfH || 0) * 1.1 || trimmedS.length >= 2)
      );

      // Check Torah Or digits (e.g. "2.", "2", "2-", "[2]")
      const torahOrKey = activeMarginComm === 'torah-or' ? getTorahOrNumber(firstTok) : undefined;
      if (isOuterRambam && nextSameRow) {
        run.isOuterRambamNumeral = true;
        nextSameRow.isEinMishpatEntryKeyRun = true;
        const parsedKeys = nextStrClean
          .split(/\s+/)
          .map((t) => t.replace(/[^\u05D0-\u05EA]/g, ''))
          .filter((t) => t.length === 1);
        if (parsedKeys.length > 0) {
          activeMarginKey = parsedKeys[0];
          activeMarginKeys = parsedKeys.length > 1 ? parsedKeys : undefined;
        }
      } else if (torahOrKey) {
        activeMarginKey = torahOrKey;
        activeMarginKeys = undefined;
        if (!activeMarginComm || activeMarginComm === 'ein-mishpat') {
          activeMarginComm = 'torah-or';
        }
      } else if (
        activeMarginComm === 'bach' &&
        /^[\(\)]{1,2}[\u05D0-\u05EA]{1,2}[\(\)]{1,2}$/.test(firstTok)
      ) {
        activeMarginKey = firstTok.replace(/[^\u05D0-\u05EA]/g, '');
        activeMarginKeys = undefined;
      } else if (
        activeMarginComm === 'masoret' &&
        (/^[\(\)][\u05D0-\u05EA]{1,2}$/.test(firstTok) ||
          /^[\u05D0-\u05EA]{1,2}[\(\)]$/.test(firstTok))
      ) {
        activeMarginKey = firstTok.replace(/[^\u05D0-\u05EA]/g, '');
        activeMarginKeys = undefined;
      } else if (
        (activeMarginComm === 'ein-mishpat' || !activeMarginComm) &&
        (run.isEinMishpatEntryKeyRun
          ? /^[\u05D0-\u05EA](?:\s+[\u05D0-\u05EA]){0,3}[.,;\-–—־]?$/.test(trimmedS)
          : !firstTok.endsWith(':') &&
            /^[\u05D0-\u05EA][.,;\-–—־]?$/.test(firstTok) &&
            (isRightCol ? run.vpLeft + run.vpWidth >= vpW * 0.86 : run.vpLeft <= vpW * 0.08))
      ) {
        const parsedKeys = run.isEinMishpatEntryKeyRun
          ? trimmedS
              .split(/\s+/)
              .map((t) => t.replace(/[^\u05D0-\u05EA]/g, ''))
              .filter((t) => t.length === 1)
          : [firstTok.replace(/[^\u05D0-\u05EA]/g, '')];
        activeMarginKey = parsedKeys[0] || firstTok.replace(/[^\u05D0-\u05EA]/g, '');
        activeMarginKeys = parsedKeys.length > 1 ? parsedKeys : undefined;
        activeMarginComm = 'ein-mishpat';
      } else if (
        activeMarginComm === 'gra' &&
        /^[\[\(\]][\u05D0-\u05EA]{1,2}[\]\)]?$/.test(firstTok)
      ) {
        activeMarginKey = firstTok.replace(/[^\u05D0-\u05EA]/g, '');
        activeMarginKeys = undefined;
      }

      run.marginCommType = activeMarginComm;
      run.marginEntryKey = activeMarginKey;
      run.marginEntryKeys = activeMarginKeys;

      if (isRightCol) {
        rightMarginComm = activeMarginComm;
        rightMarginKey = activeMarginKey;
        rightMarginKeys = activeMarginKeys;
      } else {
        leftMarginComm = activeMarginComm;
        leftMarginKey = activeMarginKey;
        leftMarginKeys = activeMarginKeys;
      }
    }
  }

  // Step 3: Group runs into horizontal rows within each column/section.
  // Also absorb inline small markers / parenthetical citations and bold Dibbur lead words that sit on the exact same physical line!
  interface RowBucket {
    id: string;
    section: RawPdfRun['section'];
    centerY: number;
    baselineY: number;
    avgH: number;
    minLeftPct: number;
    maxRightPct: number;
    runs: RawPdfRun[];
  }

  const sortedRunsForRows = [...runs].sort((a, b) => {
    const ya = a.vpTop + a.vpHeight;
    const yb = b.vpTop + b.vpHeight;
    if (ya !== yb) return ya - yb;
    return b.leftPct - a.leftPct;
  });

  const rowBuckets: RowBucket[] = [];
  for (const run of sortedRunsForRows) {
    const runCenterY = run.vpTop + run.vpHeight * 0.5;
    const runBaselineY = run.vpTop + run.vpHeight;
    const runRightPct = run.leftPct + (run.vpWidth / vpW) * 100;
    let matchedBucket: RowBucket | null = null;

    for (const b of rowBuckets) {
      // Vilna enlarged initials align at the baseline and grow upward; compare baselines with bounded height tolerance.
      const tol =
        Math.min(Math.max(b.avgH, run.vpHeight), Math.min(b.avgH, run.vpHeight) * 1.5) * 0.55;
      const sameVerticalLine = Math.abs(b.baselineY - runBaselineY) <= tol;
      if (!sameVerticalLine) continue;

      if (b.section === run.section) {
        matchedBucket = b;
        break;
      }

      // If a run is an inline small marker/citation or a bold lead word sitting horizontally adjacent to this bucket in the main body, keep it on the same line!
      // Never move text between columns: Rashi and Tosafot touch at the top of the page, and the
      // first Gemara line sits right beside them — absorbing them mixes three texts into one line.
      const isComm = (s: RawPdfRun['section']) => s === 'rashi' || s === 'tosafot';
      // Every run's text was decided from the scan's streams; rows never reassign it.
      const crossesColumns = isComm(b.section) || isComm(run.section);
      if (
        !crossesColumns &&
        b.section !== 'margin' &&
        run.section !== 'margin' &&
        b.section !== 'header' &&
        run.section !== 'header'
      ) {
        const horizGap =
          run.leftPct > b.maxRightPct
            ? run.leftPct - b.maxRightPct
            : b.minLeftPct > runRightPct
              ? b.minLeftPct - runRightPct
              : 0;
        const isInlineCitationOrLead =
          run.pdfH < 9.6 ||
          run.pdfH >= 15.5 ||
          b.avgH >= 15.5 ||
          (Math.abs(b.avgH - run.vpHeight) < 1.8 && horizGap < 1.6);
        if (horizGap < 1.8 && isInlineCitationOrLead) {
          run.section = b.section;
          matchedBucket = b;
          break;
        }
      }
    }

    if (matchedBucket) {
      matchedBucket.runs.push(run);
      const n = matchedBucket.runs.length;
      matchedBucket.centerY = (matchedBucket.centerY * (n - 1) + runCenterY) / n;
      matchedBucket.baselineY = (matchedBucket.baselineY * (n - 1) + runBaselineY) / n;
      matchedBucket.avgH = (matchedBucket.avgH * (n - 1) + run.vpHeight) / n;
      matchedBucket.minLeftPct = Math.min(matchedBucket.minLeftPct, run.leftPct);
      matchedBucket.maxRightPct = Math.max(matchedBucket.maxRightPct, runRightPct);
    } else {
      rowBuckets.push({
        id: `${run.section}-row-${Math.round(runCenterY)}-${Math.round(run.leftPct)}`,
        section: run.section,
        centerY: runCenterY,
        baselineY: runBaselineY,
        avgH: run.vpHeight,
        minLeftPct: run.leftPct,
        maxRightPct: runRightPct,
        runs: [run],
      });
    }
  }

  // CRITICAL FOR MULTI-WORD SELECTION:
  // Sort rows FIRST by section (so Mishnah, Gemara, Rashi, Tosafot each form a contiguous sequence of words),
  // and THEN top-to-bottom within each section!
  const sectionSortRank: Record<string, number> = {
    header: 0,
    mishnah: 1,
    gemara: 2,
    rashi: 3,
    tosafot: 4,
    margin: 5,
  };
  rowBuckets.sort((a, b) => {
    const secDiff = (sectionSortRank[a.section] ?? 9) - (sectionSortRank[b.section] ?? 9);
    if (secDiff !== 0) return secDiff;
    return a.baselineY - b.baselineY;
  });

  const hotspots: VilnaPdfHotspot[] = [];
  let globalIdx = 0;
  const usedCanonicalRowTopPcts = new Set<number>();
  const siddurPageNum = isSiddurPdf
    ? parseInt(String(dafData.dafId).replace(/[^0-9]/g, ''), 10) || 29
    : 0;

  for (const bucket of rowBuckets) {
    // Sort runs in this row from right to left (Hebrew reading order: largest vpLeft + vpWidth first)
    bucket.runs.sort((a, b) => b.vpLeft + b.vpWidth - (a.vpLeft + a.vpWidth));

    const bucketTopPct = Math.max(
      0.2,
      Math.min(99, ((bucket.centerY - bucket.avgH * 0.5) / vpH) * 100)
    );
    const bucketHeightPct = Math.max(1.2, Math.min(6, (bucket.avgH / vpH) * 100));

    // If this is a Siddur PDF and matches a Canonical Siddur Row, emit clean full-word boxes!
    if (isSiddurPdf) {
      const canonicalSpec = matchCanonicalSiddurRow(
        dafData.tractateId,
        dafData.dafId,
        bucketTopPct
      );
      if (canonicalSpec) {
        if (!usedCanonicalRowTopPcts.has(canonicalSpec.topPct)) {
          usedCanonicalRowTopPcts.add(canonicalSpec.topPct);
          const canonicalRowId = `siddur-canon-row-${siddurPageNum}-${Math.round(canonicalSpec.topPct * 10)}`;
          let effectiveWords = canonicalSpec.words;
          if (!effectiveWords || effectiveWords.length === 0) {
            const rawWords = canonicalSpec.lineTextHe
              .split(/\s+/)
              .map((w) => w.trim())
              .filter((w) => w.length > 0 && /[\u0590-\u05FF0-9]/.test(w));
            const rowLeft =
              canonicalSpec.leftPct ?? Math.max(16.8, Math.min(42, bucket.minLeftPct));
            const rowRight =
              canonicalSpec.rightPct ?? Math.min(82.5, Math.max(68, bucket.maxRightPct));
            const spanPct = Math.max(8, rowRight - rowLeft);
            const weights = rawWords.map((w) => getWordVisualGlyphWeight(w) + 0.22);
            const totalWeight = Math.max(
              0.5,
              weights.reduce((acc, v) => acc + v, 0)
            );
            let cursorRight = rowRight;
            effectiveWords = rawWords.map((w, idx) => {
              const wPct = (weights[idx] / totalWeight) * spanPct;
              const wLeft =
                idx === rawWords.length - 1
                  ? rowLeft
                  : Math.max(rowLeft, cursorRight - wPct);
              const box = {
                word: w,
                leftPct: Number(wLeft.toFixed(2)),
                rightPct: Number(cursorRight.toFixed(2)),
              };
              cursorRight = Math.max(rowLeft, wLeft - 0.12);
              return box;
            });
          }

          const canonicalSentence: TalmudSentence = {
            id: canonicalRowId,
            source:
              canonicalSpec.section === 'rashi'
                ? 'rashi'
                : canonicalSpec.section === 'gemara'
                  ? 'gemara'
                  : 'mishnah',
            dibburHamatchil: effectiveWords.slice(0, 3).map((w) => w.word).join(' '),
            hebrew: canonicalSpec.lineTextHe,
            hebrewText: canonicalSpec.lineTextHe,
            translationKa: canonicalSpec.translationKa,
            explanationKa:
              canonicalSpec.explanationKa ||
              `${canonicalSpec.translationKa} — განმარტებითი სიდური „ქავანათ ჰალევი“ (გვ. ${siddurPageNum}).`,
          };
          const rowTop = canonicalSpec.topPct;
          const rowH =
            canonicalSpec.heightPct ||
            Math.max(canonicalSpec.section === 'mishnah' ? 2.5 : 1.85, bucketHeightPct);
          for (const wb of effectiveWords) {
            const cleanWord = normalizeHebrewWord(wb.word);
            if (!cleanWord) continue;
            hotspots.push({
              id: `pdf-word-${globalIdx++}`,
              word: wb.word,
              cleanWord,
              section: canonicalSpec.section || bucket.section,
              leftPct: wb.leftPct,
              topPct: rowTop,
              widthPct: Math.max(1.2, wb.rightPct - wb.leftPct),
              heightPct: rowH,
              sentence: canonicalSentence,
              rowId: canonicalRowId,
              lineTextHe: canonicalSpec.lineTextHe,
              isSmallMarker: false,
            });
          }
        }
        continue;
      }

      // For non-canonical Siddur rows:
      // 1) Filter out interlinear small-font OCR noise runs that overlap larger runs on the same line (like "וזעו", "לזנו", "[כמו חי העולמים]")
      const maxRunVpH = Math.max(...bucket.runs.map((r) => r.vpHeight), 1);
      bucket.runs = bucket.runs.filter((r) => {
        const plain = r.str.replace(/[^\u0590-\u05FF]/g, '');
        if (/^(וזעו|לזנו|וזהו|יאהדונהי|אהיה)$/.test(plain)) return false;
        if (r.vpHeight < maxRunVpH * 0.68 && bucket.runs.length > 1) {
          const rLeft = r.leftPct;
          const rRight = r.leftPct + (r.vpWidth / vpW) * 100;
          const overlapsLarger = bucket.runs.some((other) => {
            if (other === r || other.vpHeight < maxRunVpH * 0.75) return false;
            const oLeft = other.leftPct;
            const oRight = other.leftPct + (other.vpWidth / vpW) * 100;
            return Math.min(rRight, oRight) - Math.max(rLeft, oLeft) > -0.6;
          });
          if (overlapsLarger) return false;
        }
        return true;
      });

      // 2) Merge horizontally adjacent split-syllable runs in RTL reading order when gap is tiny
      const mergedSiddurRuns: RawPdfRun[] = [];
      for (let rIdx = 0; rIdx < bucket.runs.length; rIdx++) {
        const cur = { ...bucket.runs[rIdx] };
        while (rIdx + 1 < bucket.runs.length) {
          const nxt = bucket.runs[rIdx + 1];
          const curLeftPct = cur.leftPct;
          const nxtRightPct = nxt.leftPct + (nxt.vpWidth / vpW) * 100;
          const gapPct = curLeftPct - nxtRightPct;
          const curLetters = cur.str.replace(/[^\u05D0-\u05EA]/g, '').length;
          const nxtLetters = nxt.str.replace(/[^\u05D0-\u05EA]/g, '').length;
          const hasSpace = /\s/.test(cur.str.trim()) || /\s/.test(nxt.str.trim());
          if (
            !hasSpace &&
            gapPct >= -0.8 &&
            gapPct <= 1.75 &&
            (curLetters <= 2 || nxtLetters <= 2) &&
            curLetters + nxtLetters <= 9
          ) {
            rIdx++;
            const minVpLeft = Math.min(cur.vpLeft, nxt.vpLeft);
            const maxVpRight = Math.max(cur.vpLeft + cur.vpWidth, nxt.vpLeft + nxt.vpWidth);
            cur.str = `${cur.str.trim()}${nxt.str.trim()}`;
            cur.vpLeft = minVpLeft;
            cur.vpWidth = maxVpRight - minVpLeft;
            cur.leftPct = (minVpLeft / vpW) * 100;
            cur.vpHeight = Math.max(cur.vpHeight, nxt.vpHeight);
          } else {
            break;
          }
        }
        mergedSiddurRuns.push(cur);
      }
      bucket.runs = mergedSiddurRuns;
      if (bucket.runs.length === 0) continue;
    }

    const ordinaryHeights = bucket.runs.filter(r => /[א-ת]{3}/.test(r.str) && !/^[()[\]]/.test(r.str)).map(r => r.pdfH).sort((a, b) => a - b);
    const bodyFontHeight = ordinaryHeights.length
      ? ordinaryHeights[Math.floor(ordinaryHeights.length / 2)]
      : Math.max(...bucket.runs.map((r) => r.pdfH));

    // Rejoin reference markers that the PDF splits into separate runs: "(" + "א" + ")" -> "(א)", "[" + "א" + "]" -> "[א]".
    if (!isSiddurPdf && bucket.runs.length > 1) {
      const isPiece = (s: string) => /^[()\[\]]{1,2}$|^[\u05D0-\u05EA]{1,2}$/.test(s);
      const isMarkerShape = (s: string) =>
        /^[()\[\]]{0,2}[\u05D0-\u05EA]{1,2}[()\[\]]{0,2}$/.test(s);
      const joined: RawPdfRun[] = [];
      for (let rIdx = 0; rIdx < bucket.runs.length; rIdx++) {
        const cur = { ...bucket.runs[rIdx] };
        while (rIdx + 1 < bucket.runs.length) {
          const nxt = bucket.runs[rIdx + 1];
          const a = cur.str.trim();
          const b = nxt.str.trim();
          const small = Math.max(cur.pdfH, nxt.pdfH) <= bodyFontHeight * 0.8;
          const curR = cur.vpLeft + cur.vpWidth;
          const nxtR = nxt.vpLeft + nxt.vpWidth;
          const gapPx = Math.max(cur.vpLeft - nxtR, nxt.vpLeft - curR);
          const near = gapPx <= Math.max(3, cur.vpHeight * 0.6);
          // RTL: the run further right is read first.
          const combined = cur.vpLeft >= nxt.vpLeft ? `${a}${b}` : `${b}${a}`;
          const hasBracket = /[()\[\]]/.test(combined);
          if (small && near && hasBracket && canJoinMarkerFragments(a, b, combined) && (isPiece(a) || isMarkerShape(a)) && isPiece(b) && isMarkerShape(combined)) {
            rIdx++;
            const minL = Math.min(cur.vpLeft, nxt.vpLeft);
            const maxR = Math.max(curR, nxtR);
            cur.str = combined;
            cur.vpLeft = minL;
            cur.vpWidth = maxR - minL;
            cur.leftPct = (minL / vpW) * 100;
            cur.vpHeight = Math.max(cur.vpHeight, nxt.vpHeight);
            cur.pdfH = Math.max(cur.pdfH, nxt.pdfH);
            cur.quoteAdjacent = cur.quoteAdjacent || nxt.quoteAdjacent;
          } else {
            break;
          }
        }
        joined.push(cur);
      }
      bucket.runs = joined;
      // A word the PDF split into touching runs ("או" + "תו.") is one word: rejoin glyph-adjacent fragments.
      const words: RawPdfRun[] = [];
      for (const run of bucket.runs) {
        const prev = words[words.length - 1];
        if (prev && shouldJoinSplitWordRuns(prev, run)) {
          const minL = Math.min(prev.vpLeft, run.vpLeft);
          const maxR = Math.max(prev.vpLeft + prev.vpWidth, run.vpLeft + run.vpWidth);
          prev.str = `${prev.str}${run.str}`;
          prev.vpLeft = minL;
          prev.vpWidth = maxR - minL;
          prev.leftPct = (minL / vpW) * 100;
          prev.vpTop = Math.min(prev.vpTop, run.vpTop);
          prev.vpHeight = Math.max(prev.vpHeight, run.vpHeight);
          prev.pdfH = Math.max(prev.pdfH, run.pdfH);
          prev.quoteAdjacent = prev.quoteAdjacent || run.quoteAdjacent;
        } else {
          words.push({ ...run });
        }
      }
      bucket.runs = words;
    }
    // A tiny letter touching a same-size quote mark is part of an abbreviation (ב"ח, ז"ל), never a marker.
    const abbreviationRuns = new Set<RawPdfRun>();
    if (!isSiddurPdf) {
      const quoteOnly = /^["'״׳`]/;
      const quoteEnd = /["'״׳`]$/;
      const touches = (a: RawPdfRun, o?: RawPdfRun) => {
        if (!o) return false;
        const aR = a.vpLeft + a.vpWidth;
        const oR = o.vpLeft + o.vpWidth;
        const gap = Math.max(a.vpLeft - oR, o.vpLeft - aR);
        const sameSize = Math.abs(o.pdfH - a.pdfH) <= Math.max(0.8, a.pdfH * 0.25);
        return sameSize && gap <= Math.max(2, a.vpHeight * 0.5);
      };
      bucket.runs.forEach((r, idx) => {
        const prev = bucket.runs[idx - 1];
        const next = bucket.runs[idx + 1];
        if (
          (touches(r, next) && quoteOnly.test(next.str.trim())) ||
          (touches(r, prev) && quoteEnd.test(prev.str.trim()))
        ) {
          abbreviationRuns.add(r);
        }
      });
    }
    const bodyRuns = bucket.runs.filter((r) => r.pdfH >= bodyFontHeight * 0.85 && /[א-ת]{2}/.test(r.str));
    const bodyBaseline = bodyRuns.length
      ? bodyRuns.reduce((sum, r) => sum + r.vpTop + r.vpHeight, 0) / bodyRuns.length
      : null;
    const markerContext = (run, token, tokenIdx = 0) => ({
      bodyFontHeight,
      raised: bodyBaseline === null ? false : bodyBaseline - (run.vpTop + run.vpHeight) >= Math.max(0.8, run.vpHeight * 0.15),
      isolated: run.str.trim() === token,
      isEntryStart:
        bucket.section === 'margin' &&
        ((run === bucket.runs[0] && tokenIdx === 0 && !run.isOuterRambamNumeral) ||
          Boolean(run.isEinMishpatEntryKeyRun && /^[\u05D0-\u05EA][.,;\-–—־]?$/.test(token.trim()))),
      abbreviation: abbreviationRuns.has(run) || run.quoteAdjacent === true,
    });
    // Margin columns of Ein Mishpat / Torah Or contain bracketed code numbers ([ד], (קכ"ג)) that are not markers.
    const checkMarker = (run, token, tokenIdx = 0) => {
      const m = detectSmallMarkerToken(token, run.pdfH, bucket.section, markerContext(run, token, tokenIdx));
      if (
        m.isSmallMarker &&
        bucket.section === 'margin' &&
        (run.marginCommType === 'ein-mishpat' || run.marginCommType === 'torah-or') &&
        m.targetType !== 'ein-mishpat' &&
        m.targetType !== 'torah-or'
      ) {
        return { isSmallMarker: false } as ReturnType<typeof detectSmallMarkerToken>;
      }
      return m;
    };
    const rawLineJoined = bucket.runs
      .filter((r) => !checkMarker(r, r.str.trim()).isSmallMarker)
      .map((r) => r.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const baseLineTextHe =
      stripTalmudicReferenceHintsForTranslation(rawLineJoined) || rawLineJoined;
    const lineTextHe = isSiddurPdf
      ? repairSiddurOcrLine(baseLineTextHe) || baseLineTextHe
      : baseLineTextHe;

    const baseRowSentence = matchHotspotToSentence(
      bucket.runs[0]?.str || '',
      lineTextHe,
      bucket.section,
      effectiveMishnah,
      effectiveGemara,
      effectiveRashi,
      effectiveTosafot,
      dafData
    );
    const siddurCanonicalRowSpec = isSiddurPdf
      ? matchCanonicalSiddurRow(dafData.tractateId, dafData.dafId, bucketTopPct)
      : null;
    const siddurCanonicalKa = isSiddurPdf
      ? siddurCanonicalRowSpec?.translationKa || lookupSiddurLineTranslationKa(lineTextHe)
      : null;
    const rowSentence: TalmudSentence =
      isSiddurPdf && siddurCanonicalKa
        ? {
            ...baseRowSentence,
            hebrew: siddurCanonicalRowSpec?.lineTextHe || lineTextHe,
            hebrewText: siddurCanonicalRowSpec?.lineTextHe || lineTextHe,
            translationKa: siddurCanonicalKa,
            explanationKa:
              siddurCanonicalRowSpec?.explanationKa ||
              baseRowSentence.explanationKa ||
              siddurCanonicalKa,
          }
        : baseRowSentence;

    // Split each PDF run into individual words from RIGHT to LEFT
    for (const run of bucket.runs) {
      const effectiveRunStr = isSiddurPdf
        ? repairSiddurOcrLine(run.str) || run.str
        : run.str;
      const tokens = effectiveRunStr
        .split(/\s+/)
        .map((t) => (isSiddurPdf ? repairSiddurOcrWord(t.trim()) || t.trim() : t.trim()))
        .filter((t) => t.length > 0);

      if (tokens.length === 0) continue;

      if (tokens.length === 1) {
        const rawTok = tokens[0];
        const markerCheck = checkMarker(run, rawTok);
        const cleanWord = markerCheck.isSmallMarker
          ? markerCheck.key || rawTok.replace(/[^\u05D0-\u05EA0-9]/g, '')
          : normalizeHebrewWord(rawTok) || rawTok.replace(/[^\u05D0-\u05EA0-9]/g, '');
        if (!cleanWord) continue;

        const leftPct = Math.max(0.2, Math.min(99, (run.vpLeft / vpW) * 100));
        const topPct = Math.max(0.2, Math.min(99, (run.vpTop / vpH) * 100));
        const widthPct = Math.max(
          markerCheck.isSmallMarker ? 2.4 : 0.9,
          Math.min(45, (run.vpWidth / vpW) * 100)
        );
        const heightPct = Math.max(
          markerCheck.isSmallMarker ? 2.2 : 0.9,
          Math.min(6, (run.vpHeight / vpH) * 100)
        );

        hotspots.push({
          id: `pdf-word-${globalIdx++}`,
          word: markerCheck.displayWord || rawTok,
          cleanWord,
          section: bucket.section,
          leftPct: markerCheck.isSmallMarker ? Math.max(0.1, leftPct - 0.35) : leftPct,
          topPct: markerCheck.isSmallMarker ? Math.max(0.1, topPct - 0.25) : topPct,
          widthPct,
          heightPct,
          sentence: rowSentence,
          rowId: bucket.id,
          lineTextHe,
          isSmallMarker: markerCheck.isSmallMarker,
          markerTargetType: markerCheck.targetType || run.marginCommType,
          markerKey: markerCheck.key || run.marginEntryKey,
          marginCommType: run.marginCommType,
          marginEntryKey: run.marginEntryKey,
          marginEntryKeys: run.marginEntryKeys,
          glyphH: run.pdfH,
          font: run.font,
          ...(markerCheck.isSmallMarker
            ? {
                inkLeftPct: leftPct,
                inkTopPct: topPct,
                inkWidthPct: Math.min(45, (run.vpWidth / vpW) * 100),
                inkHeightPct: Math.min(6, (run.vpHeight / vpH) * 100),
              }
            : {}),
        });
      } else {
        // Multi-word PDF run: merge any standalone bracket/punctuation tokens into their neighbor,
        // then partition run.vpWidth proportionally in RTL order (word 0 is rightmost) with zero dead zone between words!
        const mergedTokens: string[] = [];
        for (let t = 0; t < tokens.length; t++) {
          const tok = tokens[t];
          if (/^[()\[\]]+$/.test(tok)) {
            if (mergedTokens.length > 0) {
              mergedTokens[mergedTokens.length - 1] += tok;
            } else if (t + 1 < tokens.length) {
              tokens[t + 1] = tok + tokens[t + 1];
            }
          } else {
            mergedTokens.push(tok);
          }
        }
        const effectiveTokens = mergedTokens.length > 0 ? mergedTokens : tokens;
        const weights = effectiveTokens.map((w) => getWordVisualGlyphWeight(w) + 0.18);
        const totalGlyphWeight = Math.max(
          0.5,
          weights.reduce((acc, v) => acc + v, 0)
        );

        let cursorRight = run.vpLeft + run.vpWidth;

        for (let i = 0; i < effectiveTokens.length; i++) {
          const rawTok = effectiveTokens[i];
          const markerCheck = checkMarker(run, rawTok, i);
          const cleanWord = markerCheck.isSmallMarker
            ? markerCheck.key || rawTok.replace(/[^\u05D0-\u05EA0-9]/g, '')
            : normalizeHebrewWord(rawTok) || rawTok.replace(/[^\u05D0-\u05EA0-9]/g, '');
          const wordW = Math.max(
            3,
            (weights[i] / totalGlyphWeight) * run.vpWidth
          );
          const wordLeft =
            i === effectiveTokens.length - 1
              ? run.vpLeft
              : Math.max(run.vpLeft, cursorRight - wordW);
          const actualWordW = Math.max(3, cursorRight - wordLeft);

          if (cleanWord) {
            const rawLeftPct = Math.max(0.2, Math.min(99, (wordLeft / vpW) * 100));
            const rawTopPct = Math.max(0.2, Math.min(99, (run.vpTop / vpH) * 100));
            const widthPct = Math.max(
              markerCheck.isSmallMarker ? 2.4 : 0.8,
              Math.min(35, (actualWordW / vpW) * 100)
            );
            const heightPct = Math.max(
              markerCheck.isSmallMarker ? 2.2 : 0.9,
              Math.min(6, (run.vpHeight / vpH) * 100)
            );
            const leftPct = markerCheck.isSmallMarker
              ? Math.max(0.1, rawLeftPct - 0.3)
              : rawLeftPct;
            const topPct = markerCheck.isSmallMarker
              ? Math.max(0.1, rawTopPct - 0.2)
              : rawTopPct;

            hotspots.push({
              id: `pdf-word-${globalIdx++}`,
              word: markerCheck.displayWord || rawTok,
              cleanWord,
              section: bucket.section,
              leftPct,
              topPct,
              widthPct,
              heightPct,
              sentence: rowSentence,
              rowId: bucket.id,
              lineTextHe,
              isSmallMarker: markerCheck.isSmallMarker,
              markerTargetType: markerCheck.targetType || run.marginCommType,
              markerKey: markerCheck.key || run.marginEntryKey,
              marginCommType: run.marginCommType,
              marginEntryKey: run.marginEntryKey,
              marginEntryKeys: run.marginEntryKeys,
              glyphH: run.pdfH,
          font: run.font,
              ...(markerCheck.isSmallMarker
                ? {
                    inkLeftPct: rawLeftPct,
                    inkTopPct: rawTopPct,
                    inkWidthPct: Math.min(35, (actualWordW / vpW) * 100),
                    inkHeightPct: Math.min(6, (run.vpHeight / vpH) * 100),
                  }
                : {}),
            });
          }

          cursorRight = wordLeft;
        }
      }
    }
  }

  // Also ensure any canonical Siddur prayer row with explicit wordBoxes that wasn't matched to an existing OCR bucket (e.g. if OCR missed the entire line) is emitted!
  if (isSiddurPdf && CANONICAL_SIDDUR_PAGE_ROWS[siddurPageNum]) {
    for (const spec of CANONICAL_SIDDUR_PAGE_ROWS[siddurPageNum]) {
      if (usedCanonicalRowTopPcts.has(spec.topPct) || !spec.words || spec.words.length === 0) {
        continue;
      }
      usedCanonicalRowTopPcts.add(spec.topPct);
      const canonicalRowId = `siddur-canon-row-${siddurPageNum}-${Math.round(spec.topPct * 10)}`;
      const canonicalSentence: TalmudSentence = {
        id: canonicalRowId,
        source:
          spec.section === 'rashi'
            ? 'rashi'
            : spec.section === 'gemara'
              ? 'gemara'
              : 'mishnah',
        dibburHamatchil: spec.words.slice(0, 3).map((w) => w.word).join(' '),
        hebrew: spec.lineTextHe,
        hebrewText: spec.lineTextHe,
        translationKa: spec.translationKa,
        explanationKa:
          spec.explanationKa ||
          `${spec.translationKa} — განმარტებითი სიდური „ქავანათ ჰალევი“ (გვ. ${siddurPageNum}).`,
      };
      const rowTop = spec.topPct;
      const rowH = spec.heightPct || 2.8;
      for (const wb of spec.words) {
        const cleanWord = normalizeHebrewWord(wb.word);
        if (!cleanWord) continue;
        hotspots.push({
          id: `pdf-word-${globalIdx++}`,
          word: wb.word,
          cleanWord,
          section: spec.section || 'mishnah',
          leftPct: wb.leftPct,
          topPct: rowTop,
          widthPct: Math.max(1.2, wb.rightPct - wb.leftPct),
          heightPct: rowH,
          sentence: canonicalSentence,
          rowId: canonicalRowId,
          lineTextHe: spec.lineTextHe,
          isSmallMarker: false,
        });
      }
    }
  }

  if (isSiddurPdf && hotspots.length > 1) {
    hotspots.sort((a, b) => {
      if (Math.abs(a.topPct - b.topPct) > 0.9) {
        return a.topPct - b.topPct;
      }
      return b.leftPct - a.leftPct;
    });
    hotspots.forEach((h, i) => {
      h.id = `pdf-word-${i}`;
    });
  }

  attachPdfPunctuationMarks(hotspots, stopMarks, quoteMarks);

  return getIndependentMarkerBoxes(hotspots);
}

export interface PdfStopMark {
  leftPct: number;
  rightPct: number;
  baselinePct: number;
  mark: '.' | ':';
  pdfH?: number;
  isMargin?: boolean;
}

export interface PdfQuoteMark {
  leftPct: number;
  rightPct: number;
  baselinePct: number;
  mark: '"' | "'";
  pdfH?: number;
  isMargin?: boolean;
}

function isSmallNoteMarkForCommentary(markPdfH: number | undefined, hotspotGlyphH: number | undefined): boolean {
  return typeof markPdfH === 'number' && typeof hotspotGlyphH === 'number' && markPdfH <= 8.5 && hotspotGlyphH >= 9.5;
}

/**
 * Attaches printed "." / ":" stop marks and standalone quote marks to extracted PDF hotspots.
 * Keeps margin punctuation and tiny footnote marks isolated from Rashi/Tosafot words so
 * side-margin periods never cross blank gutters and prematurely truncate a dibbur hamatchil.
 */
export function attachPdfPunctuationMarks(
  hotspots: VilnaPdfHotspot[],
  stopMarks: PdfStopMark[],
  quoteMarks: PdfQuoteMark[]
): void {
  const usedStopMarks = new Set<PdfStopMark>();
  for (const h of hotspots) {
    if (h.section !== 'rashi' && h.section !== 'tosafot' && h.marginCommType !== 'gilyon-hashas') continue;
    if (h.isSmallMarker) continue;
    if (/[.:]["'״׳]?$/.test(h.word.trim())) {
      h.stopAfter = /:["'״׳]?$/.test(h.word.trim()) ? ':' : '.';
      continue;
    }
    const isGilyon = h.marginCommType === 'gilyon-hashas' || h.section === 'margin';
    const bottom = h.topPct + h.heightPct;
    const mark = stopMarks.find(
      (m) =>
        (typeof m.isMargin !== 'boolean' || (isGilyon ? m.isMargin : !m.isMargin)) &&
        !isSmallNoteMarkForCommentary(m.pdfH, h.glyphH) &&
        m.rightPct >= h.leftPct - 1.1 &&
        m.rightPct <= h.leftPct + 0.5 &&
        m.baselinePct <= bottom + h.heightPct * 0.35 &&
        m.baselinePct >= h.topPct + h.heightPct * 0.3
    );
    if (mark) {
      h.stopAfter = mark.mark;
      usedStopMarks.add(mark);
    }
  }
  // Justified lines often push a closing ":" (or ".") to the far end of the line, away from its
  // word. Such a mark still closes the last word printed before it on that line, so the entry on
  // the next line opens a new dibbur hamatchil.
  for (const m of stopMarks) {
    if (usedStopMarks.has(m)) continue;
    if (m.isMargin) continue;
    let best: VilnaPdfHotspot | null = null;
    let bestGap = Infinity;
    for (const h of hotspots) {
      if ((h.section !== 'rashi' && h.section !== 'tosafot') || h.isSmallMarker || h.stopAfter) continue;
      if (isSmallNoteMarkForCommentary(m.pdfH, h.glyphH)) continue;
      const bottom = h.topPct + h.heightPct;
      if (m.baselinePct > bottom + h.heightPct * 0.35 || m.baselinePct < h.topPct + h.heightPct * 0.3) continue;
      const gap = h.leftPct - m.rightPct;
      if (gap < -0.5 || gap > 4.5) continue;
      if (gap < bestGap) { bestGap = gap; best = h; }
    }
    if (!best) continue;
    // Only the line's last word may own a distant mark: no other word or margin token may sit between them.
    const bestBottom = best.topPct + best.heightPct;
    const between = hotspots.some(
      (o) =>
        o !== best &&
        (o.rowId === best!.rowId || (o.topPct <= bestBottom && o.topPct + o.heightPct >= best!.topPct)) &&
        o.leftPct + o.widthPct > m.rightPct &&
        o.leftPct < best!.leftPct + 0.2
    );
    if (!between) best.stopAfter = m.mark;
  }

  // Attach separate quote runs to the word they follow (RTL: on its left): ר' / ק"ש stay abbreviations.
  // Each quote belongs to the one word whose left edge it touches most closely.
  for (const m of quoteMarks) {
    if (m.isMargin) continue;
    let best: VilnaPdfHotspot | null = null;
    let bestGap = Infinity;
    for (const h of hotspots) {
      if (h.section === 'margin' || h.section === 'header' || h.isSmallMarker) continue;
      if (isSmallNoteMarkForCommentary(m.pdfH, h.glyphH)) continue;
      if (/["'״׳]/.test(h.word)) continue;
      const bottom = h.topPct + h.heightPct;
      if (m.baselinePct > bottom + h.heightPct * 0.35 || m.baselinePct < h.topPct + h.heightPct * 0.2) continue;
      const gap = Math.abs(m.rightPct - h.leftPct);
      if (m.rightPct < h.leftPct - 1.0 || m.rightPct > h.leftPct + 0.6 || gap >= bestGap) continue;
      best = h;
      bestGap = gap;
    }
    if (best) best.quoteAfter = m.mark;
  }
}

export const VilnaPdfInteractiveViewer: React.FC<VilnaPdfInteractiveViewerProps> = ({
  dafData,
  tractateNameHe,
  tractateNameKa,
  dafMarkHe,
  effectiveMishnah,
  effectiveGemara,
  effectiveRashi,
  effectiveTosafot,
  isDark,
  selectedTarget,
  wordExplainStage = 'none',
  onOpenWordNote,
  autoTranslateLineMode = false,
  onToggleAutoTranslateLineMode,
  externalStoppedRowStepTrigger,
  deepLinkedSentenceId,
  deepLinkedCitationLabelHe,
  deepLinkedCitationSnippetHe,
  deepLinkTriggerSeq = 0,
  isFullScreen = false,
  onExitFullScreen,
  isEmbeddedInNoteWindow = false,
  onDeepLinkTargetResolved,
  onNavigateToCitation,
  pendingReturnRestore,
  onSelectWordOrSentence,
  enableProgressHighlight = false,
  quickHighlightMode = false,
  highlights = [],
  onSaveHighlightRange,
  onRemoveHighlightId,
  enableGemaraBoldToggle = false,
  gemaraBoldActive = false,
  enableRashiFocusMode = false,
  enableCommentaryJumpSpotlight = false,
  enableDhInteractionDimming = false,
  enableInPlaceCommentaryPopup = false,
  enableHoverTooltips = false,
  onActiveReadingLineChange,
  focusedRashiSegmentId = null,
  onChangeFocusedRashiSegment,
  audioSyncHighlightHotspotIds = null,
  audioSyncAutoScroll = false,
  onHotspotsExtracted,
  onAudioSyncHotspotClick,
  onNextAmud,
}) => {
  const rashiFocusMaskId = useId();
  const prefersReducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfPageRef = useRef<any>(null);
  const tintDataRef = useRef<any>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const multiWordAnchorRef = useRef<HTMLDivElement | null>(null);

  const [loadingPdf, setLoadingPdf] = useState<boolean>(false);
  const [pdfLoadFailed, setPdfLoadFailed] = useState<boolean>(false);
  const [pdfLoadError, setPdfLoadError] = useState<string>('');
  const [canvasRecoverySeq, setCanvasRecoverySeq] = useState<number>(0);
  const recoveryAttemptsRef = useRef<number>(0);
  const skipRenderCacheRef = useRef<boolean>(false);
  const lastRenderedUrlRef = useRef<string | null>(null);
  const [pdfAspectRatio, setPdfAspectRatio] = useState<number>(643.575 / 992.575);
  const [hotspots, setHotspots] = useState<VilnaPdfHotspot[]>([]);
  const [biblicalCitation, setBiblicalCitation] = useState(null);
  const [inPlacePopup, setInPlacePopup] = useState<InPlaceCommentaryPopupData | null>(null);
  const [hoverTooltip, setHoverTooltip] = useState<VilnaHoverTooltipData | null>(null);
  const [hoverTooltipRetranslateSeq, setHoverTooltipRetranslateSeq] = useState<number>(0);
  const hoverTooltipForceRefreshRef = useRef<boolean>(false);
  const hoverEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverSpotIdRef = useRef<string | null>(null);
  const hoverTooltipKaCacheRef = useRef<
    Map<
      string,
      {
        text: string;
        source: 'ai' | 'google' | 'glossary' | 'none';
        isMachineFallback: boolean;
        usedSefariaContext?: boolean;
      }
    >
  >(new Map());
  const tooltipActionsRef = useRef<{
    jumpToMarker: (h: VilnaPdfHotspot) => void;
    jumpToDibbur: (h: VilnaPdfHotspot, clientX: number, rect: DOMRect | null) => void;
    jumpToMusaf: (link: MusafRashiLink<VilnaPdfHotspot>, fromMain: boolean) => void;
    openCitation: (idx: number) => void;
    openBiblical: (idx: number) => void;
  }>({
    jumpToMarker: () => {},
    jumpToDibbur: () => {},
    jumpToMusaf: () => {},
    openCitation: () => {},
    openBiblical: () => {},
  });
  const isAmudBet = dafData.dafId.endsWith('b');
  const isSiddurPdf = dafData.tractateId.startsWith('Siddur_');
  const lastAudioScrollIdRef = useRef<string | null>(null);
  const pendingShasFocusRef = useRef<{
    requestId: string;
    tractateId: string;
    dafId: string;
    section: string;
    phrase: string;
    focusCommentary?: boolean;
    activatedAt: number;
  } | null>(null);
  const processedShasFocusIdsRef = useRef<Set<string>>(new Set());
  const [shasFocusTick, setShasFocusTick] = useState(0);

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current) {
      clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    hoverSpotIdRef.current = null;
  }, []);

  // Keep hover tooltip open while hovering/scrolling inside it or crossing from the quote to its scrollbar;
  // auto-hide cleanly when pointer truly leaves both, or on outside scroll/wheel/Escape.
  useEffect(() => {
    if (typeof window === 'undefined' || !hoverTooltip) return;
    let outsideTimer: ReturnType<typeof setTimeout> | null = null;
    let pointerDownInTip = false;
    const clearOutside = () => {
      if (outsideTimer) {
        clearTimeout(outsideTimer);
        outsideTimer = null;
      }
    };
    const isInsideRectWithPad = (r: DOMRect, x: number, y: number, pad = 12) =>
      x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    const isEventInsideTooltip = (e: Event): boolean => {
      const tipEl = document.querySelector('[data-vilna-hover-tooltip="true"]');
      if (!(tipEl instanceof HTMLElement)) return false;
      const target = e.target;
      if (target instanceof Node && tipEl.contains(target)) return true;
      if (typeof e.composedPath === 'function' && e.composedPath().includes(tipEl)) return true;
      return false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (isEventInsideTooltip(e)) {
        pointerDownInTip = true;
        clearOutside();
        if (hoverLeaveTimerRef.current) {
          clearTimeout(hoverLeaveTimerRef.current);
          hoverLeaveTimerRef.current = null;
        }
      }
    };
    const onMouseUp = () => {
      pointerDownInTip = false;
    };

    const onGlobalMouseMove = (e: MouseEvent) => {
      if (pointerDownInTip) {
        clearOutside();
        return;
      }
      const tipEl = document.querySelector('[data-vilna-hover-tooltip="true"]');
      const spotEl = hoverTooltip.sourceSpotId
        ? document.getElementById(`pdf-hotspot-${hoverTooltip.sourceSpotId}`)
        : null;
      const tipRect = tipEl instanceof HTMLElement ? tipEl.getBoundingClientRect() : null;
      const spotRect = spotEl instanceof HTMLElement ? spotEl.getBoundingClientRect() : null;
      const inTip = tipRect ? isInsideRectWithPad(tipRect, e.clientX, e.clientY, 12) : false;
      const inSpot = spotRect ? isInsideRectWithPad(spotRect, e.clientX, e.clientY, 8) : false;
      let inBridge = false;
      if (tipRect && spotRect) {
        const bridgeLeft = Math.min(tipRect.left, spotRect.left) - 10;
        const bridgeRight = Math.max(tipRect.right, spotRect.right) + 10;
        const bridgeTop = Math.min(tipRect.bottom, spotRect.bottom) - 4;
        const bridgeBottom = Math.max(tipRect.top, spotRect.top) + 4;
        inBridge =
          e.clientX >= bridgeLeft &&
          e.clientX <= bridgeRight &&
          e.clientY >= bridgeTop &&
          e.clientY <= bridgeBottom &&
          bridgeBottom - bridgeTop <= 140;
      }
      if (inTip || inSpot || inBridge) {
        clearOutside();
        if (hoverLeaveTimerRef.current) {
          clearTimeout(hoverLeaveTimerRef.current);
          hoverLeaveTimerRef.current = null;
        }
        return;
      }
      if (!outsideTimer) {
        outsideTimer = setTimeout(() => {
          setHoverTooltip(null);
        }, 360);
      }
    };

    const onDismissNow = () => {
      clearOutside();
      clearHoverTimers();
      setHoverTooltip(null);
    };
    const onWheelOrScroll = (e: Event) => {
      if (pointerDownInTip || isEventInsideTooltip(e)) return;
      onDismissNow();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismissNow();
    };

    window.addEventListener('mousedown', onMouseDown, { capture: true, passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });
    window.addEventListener('mousemove', onGlobalMouseMove, { passive: true });
    window.addEventListener('wheel', onWheelOrScroll, { passive: true });
    window.addEventListener('scroll', onWheelOrScroll, { passive: true, capture: true });
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mouseleave', onDismissNow);
    return () => {
      clearOutside();
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onGlobalMouseMove);
      window.removeEventListener('wheel', onWheelOrScroll);
      window.removeEventListener('scroll', onWheelOrScroll, true);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mouseleave', onDismissNow);
    };
  }, [hoverTooltip, clearHoverTimers]);

  // Translate 100% of every tooltip's Hebrew content live when Georgian text is absent, generic, or only partial
  useEffect(() => {
    if (!hoverTooltip) return;
    const rawHe = String(hoverTooltip.textHe || '').trim();
    if (!rawHe || !/[\u05D0-\u05EA]/.test(rawHe)) return;

    const forceRefresh = hoverTooltipForceRefreshRef.current;
    hoverTooltipForceRefreshRef.current = false;

    const existingKa = String(hoverTooltip.textKa || '').trim();
    const isGeneric =
      !existingKa ||
      !/[\u10A0-\u10FF]/.test(existingKa) ||
      /კომენტარი იხილეთ|რაშის კლასიკური განმარტება|თოსაფოთის შედარებითი ანალიზი/.test(existingKa);
    const heWords = rawHe.split(/\s+/).filter((w) => /[\u05D0-\u05EA]/.test(w)).length;
    const kaWords = existingKa.split(/\s+/).filter((w) => /[\u10A0-\u10FF]/.test(w)).length;
    const isPartialMatch = heWords >= 10 && kaWords < Math.max(4, Math.floor(heWords * 0.45));
    if (!forceRefresh && !isGeneric && !isPartialMatch) return;

    const cacheKey = `${hoverTooltip.kind}:${dafData.tractateId}:${dafData.dafId}:${hoverTooltip.headingHe || ''}:${rawHe}`;
    if (forceRefresh) {
      hoverTooltipKaCacheRef.current.delete(cacheKey);
    } else {
      const cached = hoverTooltipKaCacheRef.current.get(cacheKey);
      if (cached) {
        const targetId = hoverTooltip.id;
        setHoverTooltip((prev) =>
          prev && prev.id === targetId
            ? {
                ...prev,
                textKa: cached.text,
                textKaSource: cached.source,
                textKaIsMachine: cached.isMachineFallback,
                textKaUsedSefaria: Boolean(cached.usedSefariaContext),
                textKaLoading: false,
              }
            : prev
        );
        return;
      }
    }

    let cancelled = false;
    const targetId = hoverTooltip.id;
    setHoverTooltip((prev) =>
      prev && prev.id === targetId ? { ...prev, textKaLoading: true } : prev
    );

    const sectionType =
      hoverTooltip.kind === 'rashi' || hoverTooltip.kind === 'musaf-rashi'
        ? 'rashi'
        : hoverTooltip.kind === 'tosafot'
          ? 'tosafot'
          : hoverTooltip.kind === 'margin'
            ? 'meforshim'
            : 'gemara';

    (async () => {
      let result: {
        text: string;
        source: 'ai' | 'google' | 'glossary' | 'none';
        isMachineFallback: boolean;
        usedSefariaContext?: boolean;
      } = { text: '', source: 'none', isMachineFallback: false };
      try {
        result = await translateWithTorahTalmudSpecWithMeta(rawHe.slice(0, 4800), {
          tractate: dafData.tractateId,
          daf: dafData.dafId,
          headingHe: hoverTooltip.headingHe || '',
          sectionType,
          targetLang: 'ka',
          hebrewOriginal: rawHe.slice(0, 4800),
          ...(forceRefresh ? { forceRefresh: true } : {}),
        });
      } catch {
        result = { text: '', source: 'none', isMachineFallback: false };
      }
      const cleanKa = sanitizeGeorgianText(result.text || '').trim();
      if (cancelled) return;
      if (cleanKa && /[\u10A0-\u10FF]/.test(cleanKa)) {
        const entry = {
          text: cleanKa,
          source: result.source,
          isMachineFallback: Boolean(result.isMachineFallback),
          usedSefariaContext: Boolean(result.usedSefariaContext),
        };
        hoverTooltipKaCacheRef.current.set(cacheKey, entry);
        setHoverTooltip((prev) =>
          prev && prev.id === targetId
            ? {
                ...prev,
                textKa: cleanKa,
                textKaSource: entry.source,
                textKaIsMachine: entry.isMachineFallback,
                textKaUsedSefaria: entry.usedSefariaContext,
                textKaLoading: false,
              }
            : prev
        );
      } else {
        setHoverTooltip((prev) =>
          prev && prev.id === targetId ? { ...prev, textKaLoading: false } : prev
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    hoverTooltip?.id,
    hoverTooltip?.textHe,
    hoverTooltip?.headingHe,
    dafData.tractateId,
    dafData.dafId,
    hoverTooltipRetranslateSeq,
  ]);

  useEffect(() => {
    onHotspotsExtracted?.(hotspots);
  }, [hotspots, onHotspotsExtracted]);

  const nextAmudSpherePos = useMemo(() => {
    if (isSiddurPdf || isEmbeddedInNoteWindow || !onNextAmud || hotspots.length === 0) return null;
    return computeNextAmudCatchwordPosition(hotspots);
  }, [hotspots, isSiddurPdf, isEmbeddedInNoteWindow, onNextAmud]);

  useEffect(() => {
    setInPlacePopup(null);
    clearHoverTimers();
    setHoverTooltip(null);
  }, [dafData.tractateId, dafData.dafId, clearHoverTimers]);

  useEffect(() => {
    if (!enableInPlaceCommentaryPopup) {
      setInPlacePopup(null);
    }
  }, [enableInPlaceCommentaryPopup]);

  useEffect(() => {
    if (!enableHoverTooltips) {
      clearHoverTimers();
      setHoverTooltip(null);
    }
  }, [enableHoverTooltips, clearHoverTimers]);

  useEffect(() => {
    return () => {
      clearHoverTimers();
    };
  }, [clearHoverTimers]);

  const audioSyncActiveSpotIds = useMemo(() => {
    if (!audioSyncHighlightHotspotIds || audioSyncHighlightHotspotIds.size === 0) {
      return new Set<string>();
    }
    const allowed = new Set<string>();
    for (const h of hotspots) {
      if (
        (h.section === 'mishnah' || h.section === 'gemara') &&
        !h.isSmallMarker &&
        audioSyncHighlightHotspotIds.has(h.id)
      ) {
        allowed.add(h.id);
      }
    }
    return allowed;
  }, [hotspots, audioSyncHighlightHotspotIds]);

  const [chavrutaSyncSpotIds, setChavrutaSyncSpotIds] = useState<Set<string>>(() => new Set());
  const [chavrutaSyncSentenceSpotIds, setChavrutaSyncSentenceSpotIds] = useState<Set<string>>(() => new Set());
  const chavrutaSyncAnchorIndexRef = useRef<number>(-1);
  const chavrutaSyncScrollIdRef = useRef<string | null>(null);
  const chavrutaSyncRollingHeRef = useRef<string[]>([]);
  const chavrutaFocusSnapshotRef = useRef<{
    dafKey: string;
    scale: number;
    panX: number;
    panY: number;
    scrollTop: number;
    windowScrollY: number;
    hasScrollEl: boolean;
  } | null>(null);
  const chavrutaLastFocusRef = useRef<{ sig: string; at: number } | null>(null);

  const hotspotIndexById = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < hotspots.length; i += 1) {
      map.set(hotspots[i].id, i);
    }
    return map;
  }, [hotspots]);

  // Reset PDF Chavruta sync state cleanly whenever the loaded page/hotspots change.
  useEffect(() => {
    chavrutaSyncAnchorIndexRef.current = -1;
    chavrutaSyncScrollIdRef.current = null;
    chavrutaSyncRollingHeRef.current = [];
    setChavrutaSyncSpotIds((prev) => (prev.size === 0 ? prev : new Set()));
    setChavrutaSyncSentenceSpotIds((prev) => (prev.size === 0 ? prev : new Set()));
  }, [hotspots]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChavrutaSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        active?: boolean;
        word?: string;
        sentence?: string;
        recentWords?: string[];
      }>).detail;
      if (!detail || !detail.active || !detail.word) {
        chavrutaSyncAnchorIndexRef.current = -1;
        chavrutaSyncScrollIdRef.current = null;
        chavrutaSyncRollingHeRef.current = [];
        setChavrutaSyncSpotIds((prev) => (prev.size === 0 ? prev : new Set()));
        setChavrutaSyncSentenceSpotIds((prev) => (prev.size === 0 ? prev : new Set()));
        return;
      }
      if (hotspots.length === 0) return;

      const rawWord = String(detail.word).trim();
      const heLettersOnly = rawWord.replace(/[^\u05D0-\u05EA]/g, '');
      // Keep the rolling Hebrew buffer intact when Georgian/non-Hebrew interjections arrive.
      if (!heLettersOnly) return;

      const rolling = chavrutaSyncRollingHeRef.current;
      if (rolling[rolling.length - 1] !== rawWord) {
        rolling.push(rawWord);
        if (rolling.length > 6) rolling.shift();
      }
      const recentHeFromEvent = Array.isArray(detail.recentWords)
        ? detail.recentWords
            .map((w) => String(w).trim())
            .filter((w) => /[א-ת]/.test(w))
        : [];
      const contextHe = recentHeFromEvent.length >= 2 ? recentHeFromEvent : rolling;
      const phrase = contextHe.length >= 2 ? contextHe.slice(-2).join(' ') : '';

      // Single primary search pass; allows short Hebrew words when paired with neighbor context.
      let hits = phrase ? searchDaf(hotspots, phrase, 10) : [];
      if (hits.length === 0 && heLettersOnly.length >= 3) {
        hits = searchDaf(hotspots, rawWord, 14);
      }
      if (hits.length === 0) return;

      const prevIdx = chavrutaSyncAnchorIndexRef.current;
      let chosen = hits[0];
      if (prevIdx >= 0 && hits.length > 1) {
        let bestDist = Infinity;
        for (const h of hits) {
          const lastId = h.ids[h.ids.length - 1];
          const idx = hotspotIndexById.get(lastId);
          if (idx === undefined) continue;
          const forwardDist = idx >= prevIdx ? idx - prevIdx : (idx - prevIdx) * -2 + 200;
          if (forwardDist < bestDist) {
            bestDist = forwardDist;
            chosen = h;
          }
        }
      }

      const targetId = chosen.ids[chosen.ids.length - 1];
      if (!targetId) return;
      const targetIdx = hotspotIndexById.get(targetId);
      if (targetIdx !== undefined) {
        chavrutaSyncAnchorIndexRef.current = targetIdx;
      }

      setChavrutaSyncSpotIds((prev) => {
        if (prev.size === 1 && prev.has(targetId)) return prev;
        return new Set([targetId]);
      });

      // Compute soft gold sentence wash around the matched hotspot without redundant searchDaf scans.
      if (targetIdx !== undefined) {
        const anchorSpot = hotspots[targetIdx];
        const nextSentenceIds = new Set<string>(chosen.ids);
        if (anchorSpot) {
          const isBreak = (t?: string) => Boolean(t && /[.:?!׃]/.test(t));
          for (let step = 1; step <= 6 && targetIdx - step >= 0; step += 1) {
            const s = hotspots[targetIdx - step];
            if (!s || s.section !== anchorSpot.section || s.isSmallMarker || isBreak(s.text || s.word)) break;
            nextSentenceIds.add(s.id);
          }
          for (let step = 1; step <= 6 && targetIdx + step < hotspots.length; step += 1) {
            const s = hotspots[targetIdx + step];
            if (!s || s.section !== anchorSpot.section || s.isSmallMarker) break;
            nextSentenceIds.add(s.id);
            if (isBreak(s.text || s.word)) break;
          }
        }
        setChavrutaSyncSentenceSpotIds((prev) => {
          if (prev.size === nextSentenceIds.size) {
            let identical = true;
            for (const id of nextSentenceIds) {
              if (!prev.has(id)) {
                identical = false;
                break;
              }
            }
            if (identical) return prev;
          }
          return nextSentenceIds;
        });
      }

      if (
        document.body.dataset.talmudPanning !== 'true' &&
        chavrutaSyncScrollIdRef.current !== targetId
      ) {
        chavrutaSyncScrollIdRef.current = targetId;
        const el = document.getElementById(`pdf-hotspot-${targetId}`);
        if (el instanceof HTMLElement) {
          const rect = el.getBoundingClientRect();
          const vh = window.innerHeight || 0;
          if (rect.top < 72 || rect.bottom > vh - 72) {
            scrollToTarget(el, { settleMs: 120 });
          }
        }
      }
    };

    window.addEventListener('talmud-chavruta-reading-sync', onChavrutaSync);
    return () => {
      window.removeEventListener('talmud-chavruta-reading-sync', onChavrutaSync);
    };
  }, [hotspots, hotspotIndexById]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChavrutaDafFocus = (evt: Event) => {
      const detail = (evt as CustomEvent<DafFocusCommand>).detail;
      if (!detail || !detail.category) return;
      if (document.body.dataset.talmudPanning === 'true') return;

      const dafKey = `${dafData.tractateId}::${dafData.dafId}`;
      const sig = `${detail.action}|${detail.category}|${(detail.query || '').trim().toLowerCase()}`;
      const now = Date.now();
      if (
        chavrutaLastFocusRef.current &&
        chavrutaLastFocusRef.current.sig === sig &&
        now - chavrutaLastFocusRef.current.at < 600
      ) {
        return;
      }
      chavrutaLastFocusRef.current = { sig, at: now };

      if (detail.action === 'return') {
        setActiveSearchHitIds(new Set());
        setJumpSpotlightSegment(null);
        setBlinkingTarget((cur) =>
          cur && (cur.key.startsWith('dh:search:') || cur.key.startsWith('chavruta-focus:'))
            ? null
            : cur
        );
        const saved = chavrutaFocusSnapshotRef.current;
        if (saved && saved.dafKey === dafKey) {
          chavrutaFocusSnapshotRef.current = null;
          window.dispatchEvent(
            new CustomEvent('talmud-view-restore', {
              detail: { scale: saved.scale, panX: saved.panX, panY: saved.panY },
            })
          );
          const scrollEl = pageContainerRef.current ? findScrollParent(pageContainerRef.current) : null;
          const applySavedScroll = (behavior: ScrollBehavior) => {
            if (saved.hasScrollEl && scrollEl) {
              scrollEl.scrollTo({ top: saved.scrollTop, behavior });
            }
            window.scrollTo({ top: saved.windowScrollY, behavior });
          };
          requestAnimationFrame(() => applySavedScroll('auto'));
          window.setTimeout(() => {
            const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth';
            applySavedScroll(behavior);
          }, 340);
        }
        return;
      }

      if (hotspots.length === 0) return;

      const marginTypeMap: Record<string, MarginCommentaryType> = {
        masoret: 'masoret',
        ein_mishpat: 'ein-mishpat',
        torah_or: 'torah-or',
        gilyon: 'gilyon-hashas',
      };
      const expectedMarginType = marginTypeMap[detail.category];

      let pool = hotspots.filter((h) => {
        if (h.isSmallMarker) return false;
        if (expectedMarginType) {
          return h.section === 'margin' && h.marginCommType === expectedMarginType;
        }
        return h.section === detail.category;
      });
      if (pool.length === 0 && expectedMarginType) {
        pool = hotspots.filter((h) => !h.isSmallMarker && h.section === 'margin');
      }
      if (pool.length === 0) return;

      const rawQuery = (detail.query || '').trim();
      let bestHit: DafSearchHit | null = null;
      if (rawQuery.length >= 2) {
        const words = rawQuery.split(/\s+/).filter(Boolean);
        const candidates = [rawQuery];
        if (words.length > 4) candidates.push(words.slice(0, 4).join(' '));
        if (words.length > 3) candidates.push(words.slice(0, 3).join(' '));
        if (words.length > 2) candidates.push(words.slice(0, 2).join(' '));

        for (const q of candidates) {
          if (q.length < 2) continue;
          const hits = searchDaf(pool, q, 6);
          if (hits.length > 0) {
            bestHit = hits[0];
            break;
          }
        }
        if (!bestHit && (detail.category === 'mishnah' || detail.category === 'gemara')) {
          const bodyPool = hotspots.filter(
            (h) => !h.isSmallMarker && (h.section === 'mishnah' || h.section === 'gemara')
          );
          for (const q of candidates) {
            if (q.length < 2) continue;
            const hits = searchDaf(bodyPool, q, 6);
            if (hits.length > 0) {
              bestHit = hits[0];
              break;
            }
          }
        }
        // Do not jump to an unrelated spot when a specific query did not match.
        if (!bestHit) return;
      } else {
        const ordered = pool.slice().sort(readingOrder);
        const opening = ordered.slice(0, Math.min(6, ordered.length));
        if (!opening.length) return;
        bestHit = {
          ids: opening.map((s) => s.id),
          section: opening[0].section,
          score: 1,
          contextBefore: '',
          match: opening.map((s) => s.word).join(' '),
          contextAfter: '',
        };
      }

      const isSideSection =
        detail.category === 'rashi' ||
        detail.category === 'tosafot' ||
        Boolean(expectedMarginType);
      if (isSideSection && (!chavrutaFocusSnapshotRef.current || chavrutaFocusSnapshotRef.current.dafKey !== dafKey)) {
        const out: Record<string, number> = {};
        window.dispatchEvent(new CustomEvent('talmud-view-snapshot', { detail: { out } }));
        const scrollEl = pageContainerRef.current ? findScrollParent(pageContainerRef.current) : null;
        chavrutaFocusSnapshotRef.current = {
          dafKey,
          scale: out.scale ?? 1,
          panX: out.panX ?? 0,
          panY: out.panY ?? 0,
          scrollTop: scrollEl ? scrollEl.scrollTop : 0,
          windowScrollY: window.scrollY,
          hasScrollEl: Boolean(scrollEl),
        };
      }

      const targets = hotspots.filter((x) => bestHit!.ids.includes(x.id));
      if (!targets.length) return;
      const left = Math.min(...targets.map((t) => t.leftPct));
      const top = Math.min(...targets.map((t) => t.topPct));
      const right = Math.max(...targets.map((t) => t.leftPct + t.widthPct));
      const bottom = Math.max(...targets.map((t) => t.topPct + t.heightPct));
      setSelectedRange(null);
      setShowRangeHandles(false);
      setActiveSearchHitIds(new Set(bestHit.ids));
      setBlinkingTarget({
        key: `dh:search:${Date.now()}`,
        labelHe: detail.label || detail.category,
        labelKa: detail.label || detail.category,
        leftPct: left,
        topPct: top,
        widthPct: Math.max(1.5, right - left),
        heightPct: Math.max(1.2, bottom - top),
        hotspotIds: new Set(bestHit.ids),
        activatedAt: Date.now(),
      } as any);

      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: {
            ox: (left + right) / 2,
            oy: (top + bottom) / 2,
            targetScale: isSideSection ? 1.5 : 1.38,
            scrollHandled: true,
          },
        })
      );
      requestAnimationFrame(() => {
        const el = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${targets[0].id}"]`);
        if (el instanceof HTMLElement) scrollToTarget(el);
      });

      if (
        (detail.category === 'rashi' || detail.category === 'tosafot') &&
        bestHit.ids[0]
      ) {
        const commSeg = findCommentarySegmentForHotspot(bestHit.ids[0], hotspots, detail.category);
        if (commSeg) {
          setJumpSpotlightSegment(commSeg);
          onChangeFocusedRashiSegment?.({
            segmentId: commSeg.segmentId,
            labelHe: commSeg.labelHe,
          });
        }
      }
    };

    window.addEventListener(CHAVRUTA_DAF_FOCUS_EVENT, onChavrutaDafFocus);
    return () => {
      window.removeEventListener(CHAVRUTA_DAF_FOCUS_EVENT, onChavrutaDafFocus);
    };
  }, [hotspots, dafData.tractateId, dafData.dafId, onChangeFocusedRashiSegment]);

  const combinedAudioSyncSpotIds = useMemo(() => {
    if (chavrutaSyncSpotIds.size === 0) return audioSyncActiveSpotIds;
    if (audioSyncActiveSpotIds.size === 0) return chavrutaSyncSpotIds;
    const merged = new Set<string>(audioSyncActiveSpotIds);
    for (const id of chavrutaSyncSpotIds) merged.add(id);
    return merged;
  }, [audioSyncActiveSpotIds, chavrutaSyncSpotIds]);

  const audioSyncHighlightBoxes = useMemo(() => {
    if (audioSyncActiveSpotIds.size === 0) return [];
    const activeSpots = hotspots.filter((h) => audioSyncActiveSpotIds.has(h.id));
    return mergeSpotsIntoRowBoxes(activeSpots);
  }, [hotspots, audioSyncActiveSpotIds]);

  useEffect(() => {
    if (!audioSyncAutoScroll || audioSyncActiveSpotIds.size === 0) {
      lastAudioScrollIdRef.current = null;
      return;
    }
    const activeList = Array.from(audioSyncActiveSpotIds);
    const phraseKey = activeList.join(',');
    const firstId = activeList[0];
    if (!firstId || lastAudioScrollIdRef.current === phraseKey) return;
    lastAudioScrollIdRef.current = phraseKey;
    if (document.body.dataset.talmudPanning === 'true') return;
    const el = document.getElementById(`pdf-hotspot-${firstId}`);
    if (el instanceof HTMLElement) {
      scrollToTarget(el, { settleMs: 120 });
    }
  }, [audioSyncAutoScroll, audioSyncActiveSpotIds]);

  // Selection state supporting both single word AND classic copy/paste multi-word range
  const [selectedRange, setSelectedRange] = useState<{
    startIdx: number;
    endIdx: number;
  } | null>(null);
  // Requirement 3: Range handles (the two little balls) only appear when the user long-presses an already-selected word on a 2nd press (or drags a multi-word range)
  const [showRangeHandles, setShowRangeHandles] = useState<boolean>(false);
  // Internal PDF return point when jumping between a marker (e.g. (א)) and a margin commentary on the same Daf
  const [internalPdfReturnPoint, setInternalPdfReturnPoint] = useState<{
    rowId: string;
    selectedRange: { startIdx: number; endIdx: number } | null;
    hotspotId: string;
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
    windowScrollY: number;
    labelKa: string;
    labelHe: string;
  } | null>(null);

  // Marker navigation is independent of the two-stage word-selection workflow.
  const [blinkingTarget, setBlinkingTarget] = useState<BlinkingTargetRegion | null>(null);
  const [jumpSpotlightSegment, setJumpSpotlightSegment] = useState<RashiFocusSegment | null>(null);
  const [searchHitIds, setSearchHitIds] = useState<Set<string>>(() => new Set());
  const [searchHits, setSearchHits] = useState<DafSearchHit[]>([]);
  const [activeSearchHitIds, setActiveSearchHitIds] = useState<Set<string>>(() => new Set());
  const onSearchHits = useCallback((hits: DafSearchHit[]) => {
    setSearchHits(hits);
    const nextIds = new Set(hits.flatMap((h) => h.ids));
    setSearchHitIds(nextIds);
    setActiveSearchHitIds((prev) => {
      if (prev.size === 0) return prev;
      const stillMatches = hits.some(
        (h) => h.ids.length === prev.size && h.ids.every((id) => prev.has(id))
      );
      return stillMatches ? prev : new Set();
    });
  }, []);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSearchState = (e: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean; preserveHighlights?: boolean }>).detail;
      const open = Boolean(detail?.open);
      if (!open && !detail?.preserveHighlights) {
        setActiveSearchHitIds(new Set());
        setSearchHits([]);
        setSearchHitIds(new Set());
      }
    };
    window.addEventListener('talmud-daf-search-state', onSearchState);
    return () => window.removeEventListener('talmud-daf-search-state', onSearchState);
  }, []);
  const searchHighlightBoxes = useMemo(
    () => buildSearchHitRowBoxes(hotspots, searchHits, activeSearchHitIds),
    [hotspots, searchHits, activeSearchHitIds]
  );

  // Drag / Long-press Copy/Paste state
  const [isDraggingSelection, setIsDraggingSelection] = useState<boolean>(false);
  const dragModeRef = useRef<'none' | 'range' | 'start-handle' | 'end-handle'>('none');
  const dragAnchorIdxRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWordTapRef = useRef<{ idx: number; time: number } | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number; idx: number } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const markerTouchRef = useRef<{ idx: number; x: number; y: number } | null>(null);
  const lastMarkerTouchRef = useRef(0);

  // Guard ref to prevent infinite effect loop when externalStoppedRowStepTrigger fires
  const lastHandledTriggerSeqRef = useRef<number>(0);
  const lastHandledDeepLinkKeyRef = useRef<string>('');

  // Latest sentence data ref so PDF doesn't re-render when Sefaria async enrichment finishes
  const latestDataRef = useRef({
    dafData,
    effectiveMishnah,
    effectiveGemara,
    effectiveRashi,
    effectiveTosafot,
  });
  useEffect(() => {
    latestDataRef.current = {
      dafData,
      effectiveMishnah,
      effectiveGemara,
      effectiveRashi,
      effectiveTosafot,
    };
  }, [dafData, effectiveMishnah, effectiveGemara, effectiveRashi, effectiveTosafot]);

  // Stopped reading line bookmark state (Point 4: სანიშნი ხაზები)
  const stoppedRowStorageKey = `talmud_stopped_row_${dafData.tractateId}_${dafData.dafId}`;
  const [stoppedRowId, setStoppedRowId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const lastDafFocusRow = loadLastDafStateIfMatches(dafData.tractateId, dafData.dafId)?.focus?.stoppedRowId;
      if (lastDafFocusRow) return lastDafFocusRow;
      return localStorage.getItem(`talmud_stopped_row_${dafData.tractateId}_${dafData.dafId}`);
    }
    return null;
  });
  const [activeDhLinkMeta, setActiveDhLinkMeta] = useState<{
    linkKey: string;
    fromMain: boolean;
    spotIds: string[];
  } | null>(null);
  const restoredFocusDafKeyRef = useRef<string | null>(null);
  const [isDraggingReadingLine, setIsDraggingReadingLine] = useState<boolean>(false);
  const [readingHandleInvScale, setReadingHandleInvScale] = useState<number>(1);

  // Live Line Translation state (Point 5: ხაზის ავტო-თარგმანი სტრიქონის ქვეშ)
  const [lineTranslationsCache, setLineTranslationsCache] = useState<Record<string, string>>({});
  const lineTranslationsCacheRef = useRef(lineTranslationsCache);
  lineTranslationsCacheRef.current = lineTranslationsCache;
  const [translatingRowId, setTranslatingRowId] = useState<string | null>(null);
  const [lineBoxZoom, setLineBoxZoom] = useState<number>(1);
  const [isLineBoxMinimized, setIsLineBoxMinimized] = useState<boolean>(false);
  const [isLineBoxMaximized, setIsLineBoxMaximized] = useState<boolean>(false);
  const [selectedUnionScreenRect, setSelectedUnionScreenRect] = useState<{
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  } | null>(null);
  const [copyToastText, setCopyToastText] = useState<string | null>(null);
  const selectionPopoverRef = useRef<HTMLDivElement | null>(null);
  const [selectionPopoverPos, setSelectionPopoverPos] = useState<{
    left: number;
    top: number;
    arrowLeft: number;
    placement: 'below' | 'above';
  } | null>(null);
  const lineBoxPinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const [stoppedLineRect, setStoppedLineRect] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
    vw: number;
    vh: number;
    vvScale: number;
  } | null>(null);

  const dafKey = `${dafData.tractateId}:${dafData.dafId}`;
  const isChumashPdf = dafData.tractateId.startsWith('Chumash_');
  const exactPdfUrl = isChumashPdf
    ? resolveAuthenticVilnaPdfCloneUrl(dafData.tractateId, dafData.dafId)
    : isSiddurPdf
      ? isExactBundledSiddurPage(dafData.tractateId, dafData.dafId)
        ? resolveAuthenticVilnaPdfCloneUrl(dafData.tractateId, dafData.dafId)
        : null
      : EXACT_VILNA_PDF_MAP[dafKey] || null;
  const activePdfUrl = useMemo(() => {
    return resolveAuthenticVilnaPdfCloneUrl(dafData.tractateId, dafData.dafId);
  }, [dafData.tractateId, dafData.dafId]);

  const dynamicDafContentSig = useMemo(() => {
    if (exactPdfUrl) return dafKey;
    const g0 = effectiveGemara[0]?.hebrewText?.slice(0, 24) || '';
    const r0 = effectiveRashi[0]?.hebrewText?.slice(0, 24) || '';
    const t0 = effectiveTosafot[0]?.hebrewText?.slice(0, 24) || '';
    return `${dafKey}::${effectiveMishnah.length}-${effectiveGemara.length}-${effectiveRashi.length}-${effectiveTosafot.length}::${g0}::${r0}::${t0}`;
  }, [
    exactPdfUrl,
    dafKey,
    effectiveMishnah,
    effectiveGemara,
    effectiveRashi,
    effectiveTosafot,
  ]);

  // Group hotspots into distinct ordered horizontal lines on the Daf
  const pdfLines: PdfDafLine[] = useMemo(() => {
    const map = new Map<
      string,
      {
        rowId: string;
        section: VilnaPdfHotspot['section'];
        minTop: number;
        maxBottom: number;
        minLeft: number;
        maxRight: number;
        lineTextHe: string;
        sentence: TalmudSentence;
        firstHotspotId: string;
      }
    >();

    for (const h of hotspots) {
      if (h.section === 'header') continue;
      const existing = map.get(h.rowId);
      const right = h.leftPct + h.widthPct;
      const bottom = h.topPct + h.heightPct;
      if (!existing) {
        map.set(h.rowId, {
          rowId: h.rowId,
          section: h.section,
          minTop: h.topPct,
          maxBottom: bottom,
          minLeft: h.leftPct,
          maxRight: right,
          lineTextHe: h.lineTextHe || h.sentence.hebrewText || h.word,
          sentence: h.sentence,
          firstHotspotId: h.id,
        });
      } else {
        if (!h.isSmallMarker) {
          existing.minTop = Math.min(existing.minTop, h.topPct);
          existing.maxBottom = Math.max(existing.maxBottom, bottom);
        }
        existing.minLeft = Math.min(existing.minLeft, h.leftPct);
        existing.maxRight = Math.max(existing.maxRight, right);
      }
    }

    const list: PdfDafLine[] = Array.from(map.values()).map((item) => {
      // Expand the line bounds slightly and snap to the full column edges when a line spans most of its column
      // so the reading line ALWAYS reaches from the very beginning to the very end of the line!
      let leftEdge = Math.max(0.4, item.minLeft - 0.45);
      let rightEdge = Math.min(99.6, item.maxRight + 0.45);

      if (!isSiddurPdf && !isChumashPdf && (item.section === 'mishnah' || item.section === 'gemara')) {
        // Standard center column: ~33.8% .. 60.5%; Wide lower Gemara: ~33.8% .. 79.8%
        if (leftEdge > 32.0 && leftEdge < 36.2) leftEdge = 33.7;
        if (rightEdge > 58.0 && rightEdge < 62.2) rightEdge = 60.5;
        else if (rightEdge > 76.5 && rightEdge < 81.0) rightEdge = 79.8;
      } else if (!isSiddurPdf && !isChumashPdf && (item.section === 'rashi' || item.section === 'tosafot')) {
        // Snap commentary reading lines to the nearest printed column edge, whichever column it is.
        if (leftEdge > 13.5 && leftEdge < 18.5) leftEdge = 14.4;
        else if (leftEdge > 46.8 && leftEdge < 51.5) leftEdge = 47.9;
        else if (leftEdge > 61.5 && leftEdge < 65.5) leftEdge = 62.4;
        if (rightEdge > 75.5 && rightEdge < 81.0) rightEdge = 79.8;
        else if (rightEdge > 43.0 && rightEdge < 47.2) rightEdge = 46.3;
        else if (rightEdge > 29.0 && rightEdge < 33.2) rightEdge = 31.8;
      }

      return {
        rowId: item.rowId,
        section: item.section,
        topPct: item.minTop,
        heightPct: Math.max(0.95, item.maxBottom - item.minTop),
        leftPct: leftEdge,
        widthPct: Math.max(4, rightEdge - leftEdge),
        lineTextHe: item.lineTextHe,
        sentence: item.sentence,
        firstHotspotId: item.firstHotspotId,
      };
    });

    const sectionRank: Record<string, number> = {
      mishnah: 1,
      gemara: 1,
      rashi: 2,
      tosafot: 3,
      margin: 4,
      header: 5,
    };
    list.sort((a, b) => {
      const rankDiff = (sectionRank[a.section] || 9) - (sectionRank[b.section] || 9);
      if (rankDiff !== 0) return rankDiff;
      return a.topPct - b.topPct;
    });
    return list;
  }, [hotspots]);

  const mainPdfLines = useMemo(() => {
    const mainOnly = pdfLines.filter((l) => l.section === 'mishnah' || l.section === 'gemara');
    return mainOnly.length > 0 ? mainOnly : pdfLines;
  }, [pdfLines]);

  // Independent reading lines for Rashi and Tosafot (the Gemara keeps the main stopped line).
  // A scan row can contain words from several columns, so each line is drawn only over the
  // column segment of the word that was tapped (its "anchor").
  type ReadingRows = {
    rashi?: string;
    tosafot?: string;
    rashiAnchor?: string;
    tosafotAnchor?: string;
    mainAnchor?: string;
  };
  const commentaryRowsKey = `talmud_commentary_rows_${dafData.tractateId}_${dafData.dafId}`;
  const [commentaryRows, setCommentaryRows] = useState<ReadingRows>({});
  useEffect(() => {
    try {
      setCommentaryRows(JSON.parse(localStorage.getItem(commentaryRowsKey) || '{}') || {});
    } catch {
      setCommentaryRows({});
    }
  }, [commentaryRowsKey]);
  const saveReadingRows = useCallback(
    (next: ReadingRows) => {
      try {
        localStorage.setItem(commentaryRowsKey, JSON.stringify(next));
      } catch {}
      return next;
    },
    [commentaryRowsKey]
  );

  // Ensure stoppedRowId defaults to a Mishnah/Gemara line (never a Rashi/Tosafot commentary row)
  useEffect(() => {
    if (mainPdfLines.length === 0) return;
    const lastFocusRow = loadLastDafStateIfMatches(dafData.tractateId, dafData.dafId)?.focus?.stoppedRowId;
    const saved =
      lastFocusRow ||
      (typeof window !== 'undefined' ? localStorage.getItem(stoppedRowStorageKey) : null);
    if (saved && mainPdfLines.some((l) => l.rowId === saved)) {
      setStoppedRowId(saved);
    } else {
      const firstMain = mainPdfLines[0];
      if (firstMain) {
        setStoppedRowId(firstMain.rowId);
      }
    }
  }, [mainPdfLines, stoppedRowStorageKey, dafData.tractateId, dafData.dafId]);

  const updateStoppedRow = useCallback(
    (rowId: string) => {
      const targetLine = pdfLines.find((l) => l.rowId === rowId);
      const hasDedicatedMain = pdfLines.some(
        (l) => l.section === 'mishnah' || l.section === 'gemara'
      );
      if (
        hasDedicatedMain &&
        targetLine &&
        (targetLine.section === 'rashi' || targetLine.section === 'tosafot')
      ) {
        const sec = targetLine.section;
        setCommentaryRows((prev) =>
          saveReadingRows({
            ...prev,
            [sec]: targetLine.rowId,
            [`${sec}Anchor`]: targetLine.firstHotspotId,
          })
        );
        return;
      }
      setStoppedRowId(rowId);
      try {
        localStorage.setItem(stoppedRowStorageKey, rowId);
      } catch {
        // ignore
      }
    },
    [pdfLines, saveReadingRows, stoppedRowStorageKey]
  );

  const activeStoppedLine = useMemo(() => {
    if (mainPdfLines.length === 0) return null;
    if (!stoppedRowId) return mainPdfLines[0] || null;
    return mainPdfLines.find((l) => l.rowId === stoppedRowId) || mainPdfLines[0] || null;
  }, [mainPdfLines, stoppedRowId]);

  type LineBox = { leftPct: number; topPct: number; widthPct: number; heightPct: number };
  const segmentBox = useCallback(
    (
      rowId: string | undefined,
      anchorId: string | undefined,
      expectedSection?: 'main' | 'rashi' | 'tosafot'
    ): LineBox | null => {
      if (!rowId || !anchorId) return null;
      // Inline markers (ג) occupy space in the line: keep them in the gap walk so the band runs to the end.
      const row = hotspots
        .filter((x) => {
          if (x.rowId !== rowId) return false;
          if (!expectedSection) return true;
          if (expectedSection === 'main') {
            return x.section === 'gemara' || x.section === 'mishnah';
          }
          return x.section === expectedSection;
        })
        .sort((a, b) => a.leftPct - b.leftPct);
      if (!row.some((x) => x.id === anchorId)) return null;
      let seg: VilnaPdfHotspot[] = [];
      for (const x of row) {
        const prev = seg[seg.length - 1];
        if (prev && x.leftPct - (prev.leftPct + prev.widthPct) > 1.3) {
          if (seg.some((s) => s.id === anchorId)) break;
          seg = [];
        }
        seg.push(x);
      }
      if (!seg.some((s) => s.id === anchorId)) return null;
      const left = Math.min(...seg.map((s) => s.leftPct));
      const right = Math.max(...seg.map((s) => s.leftPct + s.widthPct));
      const top = Math.min(...seg.map((s) => s.topPct));
      const bottom = Math.max(...seg.map((s) => s.topPct + s.heightPct));
      return {
        leftPct: Math.max(0.4, left - 0.45),
        topPct: top,
        widthPct: Math.min(99.2, right - left + 0.9),
        heightPct: Math.max(0.95, bottom - top),
      };
    },
    [hotspots]
  );

  const mainLineBox: LineBox | null = activeStoppedLine
    ? segmentBox(
        activeStoppedLine.rowId,
        commentaryRows.mainAnchor,
        activeStoppedLine.section === 'gemara' || activeStoppedLine.section === 'mishnah'
          ? 'main'
          : undefined
      ) || activeStoppedLine
    : null;

  const commentaryLines = useMemo(
    () =>
      (['rashi', 'tosafot'] as const)
        .map((sec) => {
          const line = pdfLines.find(
            (l) => l.rowId === commentaryRows[sec] && l.section === sec
          );
          if (!line) return null;
          const box = segmentBox(line.rowId, commentaryRows[`${sec}Anchor`], sec) || line;
          return { key: sec, ...box };
        })
        .filter((l): l is LineBox & { key: 'rashi' | 'tosafot' } => {
          if (!l || !mainLineBox) return !!l;
          // Never draw a second band on top of the main line.
          return Math.abs(l.topPct - mainLineBox.topPct) > 0.3 || Math.abs(l.leftPct - mainLineBox.leftPct) > 0.5;
        }),
    [pdfLines, commentaryRows, segmentBox, mainLineBox]
  );

  const markReadingLineAt = useCallback(
    (h: VilnaPdfHotspot | undefined) => {
      if (!h || !h.rowId || h.section === 'margin' || h.section === 'header') return;
      // Strict 1-line-per-section ownership: Rashi taps only update Rashi, Tosafot only Tosafot, Gemara/Mishnah only main.
      const stream: 'main' | 'rashi' | 'tosafot' =
        h.section === 'rashi' ? 'rashi' : h.section === 'tosafot' ? 'tosafot' : 'main';

      if (stream === 'main') {
        updateStoppedRow(h.rowId);
        setCommentaryRows((prev) => saveReadingRows({ ...prev, mainAnchor: h.id }));
      } else {
        setCommentaryRows((prev) =>
          saveReadingRows({ ...prev, [stream]: h.rowId, [`${stream}Anchor`]: h.id })
        );
      }
    },
    [updateStoppedRow, saveReadingRows]
  );

  const stepStoppedLine = useCallback(
    (dir: 'prev' | 'next') => {
      if (mainPdfLines.length === 0) return;
      const curIdx = activeStoppedLine
        ? mainPdfLines.findIndex((l) => l.rowId === activeStoppedLine.rowId)
        : 0;
      const nextIdx =
        dir === 'next'
          ? Math.min(mainPdfLines.length - 1, curIdx + 1)
          : Math.max(0, curIdx - 1);
      const nextLine = mainPdfLines[nextIdx];
      if (nextLine) {
        updateStoppedRow(nextLine.rowId);
        setCommentaryRows((prev) =>
          saveReadingRows({ ...prev, mainAnchor: nextLine.firstHotspotId })
        );
      }
    },
    [mainPdfLines, activeStoppedLine, updateStoppedRow, saveReadingRows]
  );

  const stepStoppedLineRef = useRef(stepStoppedLine);
  useEffect(() => {
    stepStoppedLineRef.current = stepStoppedLine;
  }, [stepStoppedLine]);

  // Handle external step/jump triggers from the bar above the Daf (guarded by seq + ref so it NEVER loops!)
  useEffect(() => {
    if (!externalStoppedRowStepTrigger) return;
    if (externalStoppedRowStepTrigger.seq === lastHandledTriggerSeqRef.current) return;
    lastHandledTriggerSeqRef.current = externalStoppedRowStepTrigger.seq;

    if (externalStoppedRowStepTrigger.dir === 'prev') {
      stepStoppedLineRef.current('prev');
    } else if (externalStoppedRowStepTrigger.dir === 'next') {
      stepStoppedLineRef.current('next');
    } else if (externalStoppedRowStepTrigger.dir === 'jump') {
      const el = document.getElementById('active-stopped-reading-line');
      const folio = document.getElementById('talmud-daf-folio-anchor');
      if (folio && el && folio.scrollHeight > folio.clientHeight + 10) {
        const elRect = el.getBoundingClientRect();
        const folioRect = folio.getBoundingClientRect();
        const currentScroll = folio.scrollTop;
        const targetTop = currentScroll + (elRect.top - folioRect.top) - folioRect.height * 0.40;
        folio.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    }
  }, [externalStoppedRowStepTrigger]);

  // Highlight and scroll to the target segment on the Daf page (or inside the Source Daf Note Window) when a Talmudic citation link is clicked
  useEffect(() => {
    if (!deepLinkTriggerSeq || pdfLines.length === 0 || hotspots.length === 0) return;
    const firstSentSnippet = (pdfLines[0]?.sentence?.hebrewText || '').slice(0, 24);
    const triggerKey = `${dafKey}:${deepLinkTriggerSeq}:${deepLinkedSentenceId || ''}:${
      deepLinkedCitationSnippetHe || ''
    }:${pdfLines.length}:${firstSentSnippet}`;
    if (lastHandledDeepLinkKeyRef.current === triggerKey) return;
    lastHandledDeepLinkKeyRef.current = triggerKey;

    const citationNoiseWords = new Set([
      'דף',
      'בדף',
      'מדף',
      'לדף',
      'ודף',
      'פרק',
      'בפרק',
      'מסכת',
      'במסכת',
      'שם',
      'וכו',
      'כו',
      'עא',
      'עב',
      'לקמן',
      'לעיל',
      'פירש',
      'רשי',
      'תוספות',
      'בתוספות',
      'של',
      'את',
      'על',
      'אל',
      'מן',
      'כי',
      'לא',
      'כל',
      'אם',
      'אלא',
      'הוא',
      'היא',
      'זה',
      'זו',
      'זאת',
      'מה',
      'מי',
      'בו',
      'בה',
      'לו',
      'לה',
      'להם',
      'כמו',
      'שנאמר',
      'דכתיב',
      'כדאמר',
      'דאמר',
      'אמר',
      'תנן',
      'תניא',
      'בגמרא',
      'מתניתין',
      ...tractateNameHe
        .split(/\s+/)
        .map((w) => normalizeHebrewWord(w))
        .filter(Boolean),
    ]);

    const rawTokens = (deepLinkedCitationSnippetHe || '')
      .replace(/[\u0591-\u05C7]/g, '')
      .split(/\s+/)
      .map((w) => normalizeHebrewWord(w))
      .filter((w) => w.length >= 2);

    const meaningfulTokens = rawTokens.filter(
      (w) => !citationNoiseWords.has(w) && !parsePdfHebrewDafToken(w)
    );
    const snippetTokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;

    const isChavrutaLink = Boolean(
      (deepLinkedSentenceId && deepLinkedSentenceId.startsWith('chav-')) ||
        (deepLinkedCitationLabelHe && /חברותא|Perush Chavruta/i.test(deepLinkedCitationLabelHe))
    );

    // 1. Try matching by exact sentence ID
    let targetLine =
      (deepLinkedSentenceId &&
        pdfLines.find((l) => l.sentence.id === deepLinkedSentenceId)) ||
      null;
    let exactHitSpotIds: Set<string> | null = null;

    // 2. Canonical ordered phrase matching via searchDaf (reuses wordsMatch + abbreviationSpan)
    //    Splitting on ellipsis/newlines prevents separate quoted clauses from smearing together.
    if (deepLinkedCitationSnippetHe && deepLinkedCitationSnippetHe.trim().length >= 3) {
      const segments = deepLinkedCitationSnippetHe
        .split(/(?:\.{2,}|…+|\r?\n+|•)/)
        .map((s) => s.trim())
        .filter((s) => s.replace(/[\u0591-\u05C7\s.:,;?!\-–—]/g, '').length >= 2);
      const queryCandidates: string[] = [];
      for (const seg of segments) {
        queryCandidates.push(seg);
        const segWords = seg.split(/\s+/).filter(Boolean);
        if (segWords.length > 6) queryCandidates.push(segWords.slice(0, 6).join(' '));
        if (segWords.length > 4) queryCandidates.push(segWords.slice(0, 4).join(' '));
        if (segWords.length > 3) queryCandidates.push(segWords.slice(0, 3).join(' '));
      }

      const mainPool = hotspots.filter(
        (h) => !h.isSmallMarker && (h.section === 'gemara' || h.section === 'mishnah')
      );
      const bodyPool = hotspots.filter(
        (h) => !h.isSmallMarker && h.section !== 'header' && h.section !== 'margin'
      );

      let bestHit: DafSearchHit | null = null;
      for (const pool of [mainPool, bodyPool]) {
        if (pool.length === 0) continue;
        for (const q of queryCandidates) {
          const hits = searchDaf(pool, q, 6);
          if (hits.length > 0) {
            bestHit = hits[0];
            break;
          }
        }
        if (bestHit) break;
      }

      if (bestHit && bestHit.ids.length > 0) {
        const hitSpotSet = new Set(bestHit.ids);
        const firstHitSpot = hotspots.find((h) => hitSpotSet.has(h.id));
        const hitLine = firstHitSpot
          ? pdfLines.find((l) => l.rowId === firstHitSpot.rowId) || null
          : null;
        if (hitLine) {
          targetLine = hitLine;
          exactHitSpotIds = hitSpotSet;
        }
      }
    }

    // 3. Fallback word-level scoring using canonical wordsMatch (never 2-letter substring collisions)
    if (!targetLine && snippetTokens.length > 0) {
      let bestLine: PdfDafLine | null = null;
      let bestScore = 0;
      const wordMatchesToken = (w: string, tok: string): number => {
        if (w === tok) return tok.length >= 4 ? 6 : 4;
        if (wordsMatch(w, tok)) return tok.length >= 4 ? 4.5 : 3;
        return 0;
      };
      for (const line of pdfLines) {
        if (line.section === 'header' || line.section === 'margin') continue;
        const lineWords = line.lineTextHe
          .replace(/[\u0591-\u05C7]/g, '')
          .split(/\s+/)
          .map((w) => normalizeHebrewWord(w))
          .filter((w) => w.length >= 2);
        const sentWords = `${line.sentence.dibburHamatchil || ''} ${line.sentence.hebrewText || ''}`
          .replace(/[\u0591-\u05C7]/g, '')
          .split(/\s+/)
          .map((w) => normalizeHebrewWord(w))
          .filter((w) => w.length >= 2);
        let score = 0;
        for (const tok of snippetTokens) {
          let lineHit = 0;
          for (const lw of lineWords) {
            const pts = wordMatchesToken(lw, tok);
            if (pts > lineHit) lineHit = pts;
          }
          if (lineHit > 0) {
            score += lineHit;
          } else {
            let sentHit = 0;
            for (const sw of sentWords) {
              const pts = wordMatchesToken(sw, tok) * 0.45;
              if (pts > sentHit) sentHit = pts;
            }
            score += sentHit;
          }
        }
        // Prefer Gemara/Mishnah main column when scores are tied
        if (score > 0 && (line.section === 'gemara' || line.section === 'mishnah')) {
          score += 1.0;
        }
        if (score > bestScore) {
          bestScore = score;
          bestLine = line;
        }
      }
      if (bestLine && bestScore >= (isChavrutaLink ? 4.5 : 2.5)) {
        targetLine = bestLine;
      }
    }

    // 4. For Chavruta links, refuse to jump blindly to line 1 if no real match was found.
    if (!targetLine && !isChavrutaLink) {
      targetLine =
        pdfLines.find((l) => l.section === 'gemara') ||
        pdfLines.find((l) => l.section === 'mishnah') ||
        pdfLines[0] ||
        null;
    }

    if (!targetLine) return;

    updateStoppedRow(targetLine.rowId);

    const rowHotspots = hotspots.filter((h) => h.rowId === targetLine!.rowId);
    const matchedRowSpots = exactHitSpotIds
      ? rowHotspots.filter((h) => exactHitSpotIds!.has(h.id))
      : meaningfulTokens.length > 0
        ? rowHotspots.filter((h) =>
            meaningfulTokens.some((tok) => wordsMatch(h.cleanWord, tok))
          )
        : [];

    const focusSpots =
      exactHitSpotIds && matchedRowSpots.length >= 1
        ? matchedRowSpots
        : matchedRowSpots.length >= 2
          ? matchedRowSpots
          : rowHotspots;
    const idSet = new Set<string>(
      (exactHitSpotIds && matchedRowSpots.length >= 1 ? matchedRowSpots : rowHotspots).map(
        (h) => h.id
      )
    );

    let boxLeft = targetLine.leftPct;
    let boxTop = targetLine.topPct;
    let boxRight = targetLine.leftPct + targetLine.widthPct;
    let boxBottom = targetLine.topPct + targetLine.heightPct;

    if (focusSpots.length >= 2 && focusSpots.length < rowHotspots.length) {
      boxLeft = Math.min(...focusSpots.map((s) => s.leftPct));
      boxTop = Math.min(...focusSpots.map((s) => s.topPct));
      boxRight = Math.max(...focusSpots.map((s) => s.leftPct + s.widthPct));
      boxBottom = Math.max(...focusSpots.map((s) => s.topPct + s.heightPct));
    }

    const focusBox = {
      leftPct: Math.max(0.2, boxLeft - 0.4),
      topPct: Math.max(0.2, boxTop - 0.3),
      widthPct: Math.min(99.4, Math.max(6, boxRight - boxLeft + 0.8)),
      heightPct: Math.min(9, Math.max(1.4, boxBottom - boxTop + 0.6)),
    };

    setBlinkingTarget({
      key: `cite-seg-${deepLinkTriggerSeq}`,
      labelHe: deepLinkedCitationLabelHe || 'מקור מצוטט בדף',
      labelKa: 'ფოკუსირებული წყაროს მონაკვეთი',
      leftPct: focusBox.leftPct,
      topPct: focusBox.topPct,
      widthPct: focusBox.widthPct,
      heightPct: focusBox.heightPct,
      hotspotIds: idSet,
      activatedAt: Date.now(),
    });

    onDeepLinkTargetResolved?.({
      sentence: targetLine.sentence,
      topPct: focusBox.topPct,
      leftPct: focusBox.leftPct,
      widthPct: focusBox.widthPct,
      heightPct: focusBox.heightPct,
      lineTextHe: targetLine.lineTextHe,
    });

    const centerOx = focusBox.leftPct + focusBox.widthPct * 0.5;
    const centerOy = focusBox.topPct + focusBox.heightPct * 0.5;

    if (!isEmbeddedInNoteWindow && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: { ox: centerOx, oy: centerOy, targetScale: 1.45 },
        })
      );
    }

    const scrollNoteViewportToFocusBox = (behavior: ScrollBehavior = 'smooth') => {
      const noteViewport = pageContainerRef.current?.closest(
        '[data-source-note-scroll-viewport="true"]'
      ) as HTMLElement | null;

      if (noteViewport && pageContainerRef.current) {
        const vpRect = noteViewport.getBoundingClientRect();
        const pageRect = pageContainerRef.current.getBoundingClientRect();
        if (pageRect.height > 20 && pageRect.width > 20) {
          const targetCenterYInPage =
            ((focusBox.topPct + focusBox.heightPct * 0.5) / 100) * pageRect.height;
          const targetCenterXInPage =
            ((focusBox.leftPct + focusBox.widthPct * 0.5) / 100) * pageRect.width;

          const currentPageTopInScroll =
            pageRect.top - vpRect.top + noteViewport.scrollTop;
          const currentPageLeftInScroll =
            pageRect.left - vpRect.left + noteViewport.scrollLeft;

          const desiredScrollTop = Math.max(
            0,
            currentPageTopInScroll + targetCenterYInPage - vpRect.height * 0.42
          );
          const desiredScrollLeft = Math.max(
            0,
            currentPageLeftInScroll + targetCenterXInPage - vpRect.width * 0.5
          );

          noteViewport.scrollTo({
            top: desiredScrollTop,
            left: desiredScrollLeft,
            behavior,
          });
          return;
        }
      }

      if (!isEmbeddedInNoteWindow) {
        const folio = document.getElementById('talmud-daf-folio-anchor');
        if (folio && folio.scrollHeight > folio.clientHeight + 10) {
          const targetTop = (centerOy / 100) * folio.scrollHeight - folio.clientHeight * 0.40;
          folio.scrollTo({ top: Math.max(0, targetTop), behavior });
          return;
        }
        const firstSpotId = focusSpots[0]?.id || rowHotspots[0]?.id;
        const targetEl = firstSpotId ? document.getElementById(`pdf-hotspot-${firstSpotId}`) : null;
        if (targetEl instanceof HTMLElement) {
          scrollToTarget(targetEl);
        }
      }
    };

    const t1 = setTimeout(() => scrollNoteViewportToFocusBox('auto'), 25);
    const t2 = setTimeout(() => scrollNoteViewportToFocusBox('smooth'), 130);
    const t3 = setTimeout(() => scrollNoteViewportToFocusBox('smooth'), 320);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [
    deepLinkTriggerSeq,
    deepLinkedSentenceId,
    deepLinkedCitationLabelHe,
    deepLinkedCitationSnippetHe,
    pdfLines,
    hotspots,
    dafKey,
    tractateNameHe,
    updateStoppedRow,
    onDeepLinkTargetResolved,
  ]);

  // Interactive vertical dragging for the Carved Wood Reading Line Handle on the Daf (same behavior & visual as Deep Study screen)
  useEffect(() => {
    if (!isDraggingReadingLine) return;

    const handleDragMove = (clientX: number, clientY: number) => {
      if (!pageContainerRef.current || pdfLines.length === 0) return;
      const rect = pageContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const xPct = ((clientX - rect.left) / rect.width) * 100;
      const yPct = ((clientY - rect.top) / rect.height) * 100;
      const currentSection = activeStoppedLine?.section;

      let bestLine: PdfDafLine | null = null;
      let bestScore = Infinity;

      for (const line of mainPdfLines) {
        const lineCenterY = line.topPct + line.heightPct * 0.5;
        const dy = Math.abs(lineCenterY - yPct);
        const withinHoriz =
          xPct >= line.leftPct - 8 && xPct <= line.leftPct + line.widthPct + 8;
        const sectionPenalty =
          withinHoriz ? 0 : line.section === currentSection ? 1.5 : 14;
        const score = dy + sectionPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestLine = line;
        }
      }

      if (bestLine && bestLine.rowId !== activeStoppedLine?.rowId) {
        updateStoppedRow(bestLine.rowId);
        setCommentaryRows((prev) =>
          saveReadingRows({ ...prev, mainAnchor: bestLine!.firstHotspotId })
        );
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      handleDragMove(e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      handleDragMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    const onEnd = () => {
      setIsDraggingReadingLine(false);
      if (typeof document !== 'undefined') {
        delete document.body.dataset.talmudWordSelecting;
      }
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 90);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: false });
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [isDraggingReadingLine, mainPdfLines, activeStoppedLine, updateStoppedRow, saveReadingRows]);

  // Keep the Carved Wood Reading Line Handle counter-scaled so it stays crisp and compact even at 500% Daf zoom
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;
    const syncHandleScale = () => {
      const container = pageContainerRef.current;
      if (container && container.offsetWidth > 0) {
        const rect = container.getBoundingClientRect();
        const scaleRatio = rect.width / container.offsetWidth;
        const inv = scaleRatio > 1.04 ? Number((1 / scaleRatio).toFixed(3)) : 1;
        setReadingHandleInvScale((prev) => (Math.abs(prev - inv) > 0.015 ? inv : prev));
      }
      rafId = requestAnimationFrame(syncHandleScale);
    };
    rafId = requestAnimationFrame(syncHandleScale);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Clear selection when Daf changes or when external selectedTarget is cleared
  useEffect(() => {
    if (!selectedTarget) {
      setSelectedRange(null);
      setShowRangeHandles(false);
    }
  }, [selectedTarget]);

  useEffect(() => {
    restoredFocusDafKeyRef.current = null;
    setSelectedRange(null);
    setShowRangeHandles(false);
    setBlinkingTarget(null);
    setInternalPdfReturnPoint(null);
    setJumpSpotlightSegment(null);
    setActiveDhLinkMeta(null);
  }, [dafKey]);

  useEffect(() => {
    if (!enableCommentaryJumpSpotlight && !enableDhInteractionDimming) {
      setJumpSpotlightSegment(null);
    }
  }, [enableCommentaryJumpSpotlight, enableDhInteractionDimming]);

  // Signal parent App when hotspots finish extracting for this Daf, and restore exact last-daf focus without auto-scrolling
  useEffect(() => {
    if (hotspots.length === 0) return;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('talmud-pdf-hotspots-ready', {
          detail: { dafKey, tractateId: dafData.tractateId, dafId: dafData.dafId },
        })
      );
    }
    if (isEmbeddedInNoteWindow) return;
    if (restoredFocusDafKeyRef.current === dafKey) return;
    restoredFocusDafKeyRef.current = dafKey;

    const saved = loadLastDafStateIfMatches(dafData.tractateId, dafData.dafId);
    const savedFocus = saved?.focus;
    if (!savedFocus) return;

    if (savedFocus.stoppedRowId) {
      const hasRow = hotspots.some((h) => h.rowId === savedFocus.stoppedRowId);
      if (hasRow) {
        setStoppedRowId(savedFocus.stoppedRowId);
        try {
          localStorage.setItem(stoppedRowStorageKey, savedFocus.stoppedRowId);
        } catch {
          // ignore
        }
      }
    }

    if (
      savedFocus.selectedRange &&
      savedFocus.selectedRange.startIdx >= 0 &&
      savedFocus.selectedRange.endIdx >= 0 &&
      savedFocus.selectedRange.startIdx < hotspots.length &&
      savedFocus.selectedRange.endIdx < hotspots.length
    ) {
      setSelectedRange(savedFocus.selectedRange);
      setShowRangeHandles(false);
    }

    let restoredSpotlight = false;
    if (savedFocus.jumpSpotlightSegmentId) {
      const segId = savedFocus.jumpSpotlightSegmentId;
      if (segId.startsWith('rashi-seg-') || segId.startsWith('tosafot-seg-')) {
        const sec = segId.startsWith('tosafot-seg-') ? 'tosafot' : 'rashi';
        const seg = segmentCommentaryHotspots(hotspots, sec).find(
          (s) => s.segmentId === segId
        );
        if (seg) {
          setJumpSpotlightSegment(seg);
          restoredSpotlight = true;
        }
      } else if (segId.startsWith('dh-main-jump-')) {
        const spotIdSet = new Set(savedFocus.activeDhSpotIds || []);
        const mainSpots = hotspots.filter((x) => spotIdSet.has(x.id) && !x.isSmallMarker);
        const mainBoxes = mergeSpotsIntoRowBoxes(mainSpots);
        if (mainBoxes.length > 0) {
          setJumpSpotlightSegment({
            segmentId: segId,
            spotIds: new Set(mainSpots.map((s) => s.id)),
            lineBoxes: mainBoxes,
            labelHe: mainSpots.map((s) => s.word).join(' '),
          });
          restoredSpotlight = true;
        }
      }
    }

    if (savedFocus.activeDhLinkKey) {
      const spotIdSet = new Set(savedFocus.activeDhSpotIds || []);
      const validSpots = hotspots.filter((x) => spotIdSet.has(x.id));
      const validIds = validSpots.map((x) => x.id);
      if (validIds.length > 0) {
        setActiveDhLinkMeta({
          linkKey: savedFocus.activeDhLinkKey,
          fromMain: Boolean(savedFocus.activeDhFromMain),
          spotIds: validIds,
        });
        if (!restoredSpotlight && enableDhInteractionDimming) {
          const spots = validSpots.filter((x) => !x.isSmallMarker);
          const boxes = mergeSpotsIntoRowBoxes(spots);
          if (boxes.length > 0) {
            setJumpSpotlightSegment({
              segmentId: `dh-main-jump-${savedFocus.activeDhLinkKey}`,
              spotIds: new Set(spots.map((s) => s.id)),
              lineBoxes: boxes,
              labelHe: spots.map((s) => s.word).join(' '),
            });
          }
        }
        if (!savedFocus.selectedRange && !restoredSpotlight) {
          const left = Math.min(...validSpots.map((t) => t.leftPct));
          const top = Math.min(...validSpots.map((t) => t.topPct));
          const right = Math.max(...validSpots.map((t) => t.leftPct + t.widthPct));
          const bottom = Math.max(...validSpots.map((t) => t.topPct + t.heightPct));
          const isRashi = savedFocus.activeDhLinkKey.startsWith('rashi:');
          setBlinkingTarget({
            key: `restored-dh:${savedFocus.activeDhLinkKey}`,
            labelHe: isRashi ? 'רש״י' : 'תוספות',
            labelKa: savedFocus.activeDhFromMain
              ? isRashi
                ? 'რაში'
                : 'თოსაფოთი'
              : 'გემარა',
            leftPct: left,
            topPct: top,
            widthPct: right - left,
            heightPct: bottom - top,
            hotspotIds: new Set(validIds),
            activatedAt: Date.now(),
          });
        }
      }
    }
  }, [
    hotspots,
    dafKey,
    dafData.tractateId,
    dafData.dafId,
    isEmbeddedInNoteWindow,
    stoppedRowStorageKey,
    enableDhInteractionDimming,
  ]);

  // Persist focus state for the current Daf once hotspots have mounted and restored
  useEffect(() => {
    if (isEmbeddedInNoteWindow) return;
    if (hotspots.length === 0) return;
    if (restoredFocusDafKeyRef.current !== dafKey) return;

    patchLastDafState(dafData.tractateId, dafData.dafId, {
      focus: {
        stoppedRowId,
        selectedRange,
        jumpSpotlightSegmentId: jumpSpotlightSegment?.segmentId ?? null,
        activeDhLinkKey: activeDhLinkMeta?.linkKey ?? null,
        activeDhFromMain: activeDhLinkMeta?.fromMain,
        activeDhSpotIds: activeDhLinkMeta?.spotIds ?? null,
      },
    });
  }, [
    dafKey,
    dafData.tractateId,
    dafData.dafId,
    hotspots.length,
    isEmbeddedInNoteWindow,
    stoppedRowId,
    selectedRange,
    jumpSpotlightSegment,
    activeDhLinkMeta,
  ]);

  // Clear selection/focus cleanly when pressing Escape
  useEffect(() => {
    if (typeof window === 'undefined' || isEmbeddedInNoteWindow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRange(null);
        setShowRangeHandles(false);
        setJumpSpotlightSegment(null);
        setActiveDhLinkMeta(null);
        setBlinkingTarget(null);
        if (focusedRashiSegmentId && onChangeFocusedRashiSegment) {
          onChangeFocusedRashiSegment(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEmbeddedInNoteWindow, focusedRashiSegmentId, onChangeFocusedRashiSegment]);

  // Dismiss active PDF selection capsule & handles when navigating/clicking/scrolling inside Chavruta or outside Daf popups
  useEffect(() => {
    if (typeof document === 'undefined' || isEmbeddedInNoteWindow || !selectedRange) return;
    const isInsideInteractivePopupOrDaf = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el) return false;
      return Boolean(
        el.closest(
          '[data-pdf-selection-popover="true"], [data-floating-copy-explain="true"], [data-word-sentence-popover="true"], [data-word-note-pointer="true"], [data-vilna-pdf-page="true"]'
        )
      );
    };
    const onOutsidePointerDown = (e: Event) => {
      if (isInsideInteractivePopupOrDaf(e.target)) return;
      setSelectedRange(null);
      setShowRangeHandles(false);
      if (typeof document !== 'undefined') {
        delete document.body.dataset.talmudWordSelecting;
      }
    };
    const onOutsideScroll = (e: Event) => {
      if (document.querySelector('[data-word-sentence-popover="true"]')) {
        return;
      }
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('[data-perush-chavruta-panel="true"], [data-perush-chavruta-drawer="true"]')) {
        setSelectedRange(null);
        setShowRangeHandles(false);
        if (typeof document !== 'undefined') {
          delete document.body.dataset.talmudWordSelecting;
        }
      }
    };
    document.addEventListener('pointerdown', onOutsidePointerDown);
    document.addEventListener('mousedown', onOutsidePointerDown);
    window.addEventListener('scroll', onOutsideScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown);
      document.removeEventListener('mousedown', onOutsidePointerDown);
      window.removeEventListener('scroll', onOutsideScroll, { capture: true } as EventListenerOptions);
    };
  }, [isEmbeddedInNoteWindow, selectedRange]);

  // Restore exact PDF row / word range when returning from a cited source via the Return button
  const lastRestoredSeqRef = useRef<number>(0);
  useEffect(() => {
    if (
      !pendingReturnRestore ||
      pendingReturnRestore.seq <= 0 ||
      pendingReturnRestore.seq === lastRestoredSeqRef.current ||
      hotspots.length === 0
    ) {
      return;
    }
    lastRestoredSeqRef.current = pendingReturnRestore.seq;

    if (pendingReturnRestore.pdfRowId) {
      updateStoppedRow(pendingReturnRestore.pdfRowId);
    }
    if (pendingReturnRestore.pdfSelectedRange) {
      setSelectedRange(pendingReturnRestore.pdfSelectedRange);
      setShowRangeHandles(false);
    }

    const range = pendingReturnRestore.pdfSelectedRange;
    const targetSpots = range
      ? hotspots.slice(
          Math.max(0, Math.min(range.startIdx, range.endIdx)),
          Math.min(hotspots.length, Math.max(range.startIdx, range.endIdx) + 1)
        )
      : pendingReturnRestore.pdfRowId
        ? hotspots.filter((h) => h.rowId === pendingReturnRestore.pdfRowId)
        : [];

    if (targetSpots.length > 0) {
      let minLeft = 100;
      let maxRight = 0;
      let minTop = 100;
      let maxBottom = 0;
      const idSet = new Set<string>();
      for (const h of targetSpots) {
        idSet.add(h.id);
        minLeft = Math.min(minLeft, h.leftPct);
        maxRight = Math.max(maxRight, h.leftPct + h.widthPct);
        minTop = Math.min(minTop, h.topPct);
        maxBottom = Math.max(maxBottom, h.topPct + h.heightPct);
      }
      setBlinkingTarget({
        key: `return-restore-${pendingReturnRestore.seq}`,
        labelHe: 'מקום היציאה',
        labelKa: pendingReturnRestore.labelKa || 'დაბრუნებული ადგილი',
        leftPct: Math.max(0.2, minLeft - 0.4),
        topPct: Math.max(0.2, minTop - 0.35),
        widthPct: Math.min(99.2, Math.max(2.2, maxRight - minLeft + 0.8)),
        heightPct: Math.min(8, Math.max(1.6, maxBottom - minTop + 0.7)),
        hotspotIds: idSet,
        activatedAt: Date.now(),
      });

      const centerOx = (minLeft + maxRight) * 0.5;
      const centerOy = (minTop + maxBottom) * 0.5;
      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: { ox: centerOx, oy: centerOy, targetScale: 1.85 },
        })
      );

      setTimeout(() => {
        const folio = document.getElementById('talmud-daf-folio-anchor');
        if (folio && folio.scrollHeight > folio.clientHeight + 10) {
          const targetTop = (centerOy / 100) * folio.scrollHeight - folio.clientHeight * 0.40;
          folio.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
      }, 95);
    }
  }, [pendingReturnRestore, hotspots, updateStoppedRow]);

  // Stop the blinking target commentary box as soon as the user touches/presses anywhere on the screen
  // (keep deep-linked citation highlights visible inside embedded source-daf windows while scrolling/zooming)
  useEffect(() => {
    if (!blinkingTarget) return;
    if (isEmbeddedInNoteWindow && blinkingTarget.key.startsWith('cite-seg-')) return;
    const stopBlinkingOnTouchOrPress = () => {
      if (Date.now() - blinkingTarget.activatedAt < 360) return;
      setBlinkingTarget(null);
    };
    window.addEventListener('touchstart', stopBlinkingOnTouchOrPress, {
      passive: true,
      capture: true,
    });
    window.addEventListener('mousedown', stopBlinkingOnTouchOrPress, {
      passive: true,
      capture: true,
    });
    return () => {
      window.removeEventListener('touchstart', stopBlinkingOnTouchOrPress, {
        capture: true,
      } as EventListenerOptions);
      window.removeEventListener('mousedown', stopBlinkingOnTouchOrPress, {
        capture: true,
      } as EventListenerOptions);
    };
  }, [blinkingTarget, isEmbeddedInNoteWindow]);

  const lastPdfTextLayerRef = useRef<{
    dafKey: string;
    items: Array<Record<string, unknown>>;
    baseViewport: pdfjsLib.PageViewport;
  } | null>(null);

  // Render authentic Vilna PDF page, extract single-word hotspots & small markers,
  // and tint ONLY the letters of linked citations in Royal Blue (#1D4ED8)!
  useEffect(() => {
    let isCancelled = false;
    const effectController = new AbortController();
    let renderTask: pdfjsLib.RenderTask | null = null;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const computeCitationIdsForHotspots = (
      list: VilnaPdfHotspot[],
      trId: string,
      trHe: string,
      trKa: string
    ): Set<string> => {
      const citSet = new Set<string>();
      for (let i = 0; i < list.length; i++) {
        const cit = resolvePdfHotspotDafCitation(i, list, trId, trHe, trKa);
        if (cit) {
          const minI = Math.max(0, cit.markStartIdx);
          const maxI = Math.min(list.length - 1, cit.markEndIdx);
          for (let k = minI; k <= maxI; k++) {
            citSet.add(list[k].id);
          }
        } else if (list[i].isSmallMarker) {
          citSet.add(list[i].id);
        }
      }
      return citSet;
    };

    const isSilentRecovery =
      canvasRecoverySeq > 0 &&
      lastPdfTextLayerRef.current?.dafKey === dafKey &&
      lastRenderedUrlRef.current === activePdfUrl;

    async function loadAndRenderPdf() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!isSilentRecovery) {
        setLoadingPdf(true);
      }

      // Always load the authentic Vilna PDF for this Daf via bundled file or server proxy
      try {
        const fetchValidPdfBuffer = async (urlToFetch: string): Promise<ArrayBuffer> => {
          const controller = new AbortController();
          const onEffectAbort = () => controller.abort();
          if (effectController.signal.aborted) {
            controller.abort();
          } else {
            effectController.signal.addEventListener('abort', onEffectAbort, { once: true });
          }
          const timer = setTimeout(
            () => controller.abort(),
            urlToFetch.startsWith('/api/talmud/vilna-pdf') ? 20000 : 6500
          );
          try {
            const resp = await fetch(urlToFetch, { signal: controller.signal });
            if (!resp.ok) {
              const err = new Error(`Failed to fetch PDF: ${resp.status}`) as Error & { status?: number };
              err.status = resp.status;
              throw err;
            }
            const buf = await resp.arrayBuffer();
            const head = new Uint8Array(buf.slice(0, 5));
            // Verify %PDF magic header so SPA HTML fallback is never passed to pdf.js
            const isPdfHeader =
              head.length >= 4 &&
              head[0] === 0x25 &&
              head[1] === 0x50 &&
              head[2] === 0x44 &&
              head[3] === 0x46;
            if (!isPdfHeader) {
              throw new Error(`Invalid PDF header for ${urlToFetch}`);
            }
            return buf;
          } finally {
            clearTimeout(timer);
            effectController.signal.removeEventListener('abort', onEffectAbort);
          }
        };

        let arrayBuffer: ArrayBuffer;
        let isUsingFallbackClone = false;
        const isTalmudApiScan = activePdfUrl.startsWith('/api/talmud/vilna-pdf');
        if (isTalmudApiScan && !isSupportedVilnaBavliScan(dafData.tractateId, dafData.dafId)) {
          if (!isCancelled) {
            setPdfLoadError('ვილნას ბავლის სკანი ამ ტრაქტატისთვის არ მოიძებნა');
            setHotspots([]);
            setPdfLoadFailed(true);
            setLoadingPdf(false);
          }
          return;
        }
        // A scan already stored on this device opens without touching the network at all.
        const cachedScan = isTalmudApiScan ? await readCachedDafPdf(activePdfUrl) : null;
        if (cachedScan) {
          arrayBuffer = cachedScan;
        } else {
          try {
            arrayBuffer = await fetchValidPdfBuffer(activePdfUrl);
          } catch (firstErr) {
            const status = (firstErr as { status?: number })?.status;
            if (isTalmudApiScan) {
              // Never show another daf's scan, and do not retry permanent 400/404 responses.
              if (status === 400 || status === 404) {
                if (!isCancelled) setPdfLoadFailed(true);
                throw firstErr;
              }
              try {
                arrayBuffer = await fetchValidPdfBuffer(activePdfUrl);
              } catch {
                if (!isCancelled) setPdfLoadFailed(true);
                throw firstErr;
              }
            } else {
              isUsingFallbackClone = true;
              const fallbackCloneUrl = isChumashPdf
                ? resolveFallbackBundledChumashPdfUrl(dafData.tractateId, dafData.dafId)
                : isSiddurPdf
                  ? resolveFallbackBundledSiddurPdfUrl(dafData.tractateId, dafData.dafId)
                  : null;
              if (!fallbackCloneUrl) {
                if (!isCancelled) setPdfLoadFailed(true);
                throw firstErr;
              }
              arrayBuffer = await fetchValidPdfBuffer(fallbackCloneUrl);
            }
          }
          if (isTalmudApiScan) void writeCachedDafPdf(activePdfUrl, arrayBuffer);
        }
        if (!isCancelled) { setPdfLoadFailed(false); setPdfLoadError(''); }
        if (isCancelled) return;

        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const openPdf = (bytes: ArrayBuffer) => {
          loadingTask = pdfjsLib.getDocument({
            data: new Uint8Array(bytes.slice(0)),
            wasmUrl: `${origin}/pdfjs-wasm/`,
            standardFontDataUrl: `${origin}/pdfjs-fonts/`,
            cMapUrl: `${origin}/pdfjs-cmaps/`,
            cMapPacked: true,
          });
          return loadingTask.promise;
        };
        let pdfDoc;
        try {
          pdfDoc = await openPdf(arrayBuffer);
        } catch (openErr) {
          if (isCancelled) return;
          console.warn('[vilna-pdf] worker open failed, retrying on main thread', openErr);
          try {
            await Promise.resolve(loadingTask?.destroy?.()).catch(() => {});
          } catch {
            // ignore
          }
          // Safari/iframe fallback: run the PDF engine on the page itself instead of a background worker.
          try {
            if (!globalThis.pdfjsWorker?.WorkerMessageHandler) {
              globalThis.pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
            }
          } catch (importErr) {
            console.warn('[vilna-pdf] main-thread engine import failed', importErr);
          }
          // PDFWorker shadows _setupFakeWorkerGlobal on first failure; clear/replace it before retrying.
          if (typeof window !== 'undefined') {
            pdfjsLib.GlobalWorkerOptions.workerSrc = STATIC_PDF_WORKER_URL;
          }
          const workerCls = (pdfjsLib as { PDFWorker?: Record<string, unknown> }).PDFWorker;
          if (globalThis.pdfjsWorker?.WorkerMessageHandler && workerCls) {
            try {
              Object.defineProperty(workerCls, '_setupFakeWorkerGlobal', {
                value: Promise.resolve(globalThis.pdfjsWorker.WorkerMessageHandler),
                configurable: true,
                writable: false,
              });
            } catch {
              // ignore
            }
          }
          // A stored scan may be damaged: fetch a fresh copy and replace it.
          if (cachedScan && isTalmudApiScan) {
            try {
              arrayBuffer = await fetchValidPdfBuffer(activePdfUrl);
              void writeCachedDafPdf(activePdfUrl, arrayBuffer);
            } catch {
              // keep the stored bytes
            }
          }
          if (isCancelled) return;
          pdfDoc = await openPdf(arrayBuffer);
        }
        if (isCancelled) return;

        const page = await pdfDoc.getPage(1);
        if (isCancelled) return;
        pdfPageRef.current = page;
        tintDataRef.current = null;

        const baseViewport = page.getViewport({ scale: 1 });
        if (baseViewport.width > 0 && baseViewport.height > 0) {
          setPdfAspectRatio(baseViewport.width / baseViewport.height);
        }

        const dpr =
          typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2.5) : 2;
        // iOS Safari silently drops very large canvases; cap the longest side at ~2600px.
        // Sharp zoom beyond that is handled by PdfSharpZoomTile.
        const maxSide = Math.max(baseViewport.width, baseViewport.height) || 1191;
        const isMobile = isMobileMemoryConstrained();
        const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent || '');
        // Mobile browsers (especially during video calls / PiP) hold both offscreen and visible
        // canvases in limited memory; keep each well under the eviction budget.
        const renderScale = Math.min(3.2, 2.2 * dpr, isMobile ? (isIOS ? 2100 : 2200) / maxSide : 3.2);
        const renderViewport = page.getViewport({ scale: renderScale });
        const renderW = Math.floor(renderViewport.width);
        const renderH = Math.floor(renderViewport.height);
        const renderKey = isTalmudApiScan
          ? dafRenderCacheKey(activePdfUrl, renderW, renderH, false)
          : null;

        const bypassRenderCache = skipRenderCacheRef.current;
        if (bypassRenderCache) {
          skipRenderCacheRef.current = false;
        }

        // Fast path: an already processed daf paints its finished picture immediately.
        if (renderKey && !bypassRenderCache) {
          const cachedRender = await readDafRender(renderKey);
          if (isCancelled) return;
          if (cachedRender && cachedRender.width === renderW && cachedRender.height === renderH) {
            try {
              const bitmap = await createImageBitmap(cachedRender.image);
              if (isCancelled) return;
              const fastCtx = canvas.getContext('2d', { willReadFrequently: true });
              if (fastCtx) {
                canvas.width = renderW;
                canvas.height = renderH;
                fastCtx.fillStyle = '#FFFFFF';
                fastCtx.fillRect(0, 0, renderW, renderH);
                fastCtx.drawImage(bitmap, 0, 0);
                try { bitmap.close(); } catch { /* ignore */ }
                if (canvasHasVisibleInk(canvas)) {
                  const items = JSON.parse(cachedRender.itemsJson) as Array<Record<string, unknown>>;
                  lastRenderedUrlRef.current = activePdfUrl;
                  applyCachedOrFreshItems(items, fastCtx, true);
                  return;
                }
                // Cached image turned out blank/transparent; evict it and fall through to a fresh PDF render.
                void deleteDafRender(renderKey);
              }
            } catch {
              // fall through to a normal render
            }
          }
        }

        // Render onto an offscreen canvas first so concurrent/cancelled renders never conflict on the visible canvas
        const offscreenCanvas = document.createElement('canvas');
        offscreenCanvas.width = Math.floor(renderViewport.width);
        offscreenCanvas.height = Math.floor(renderViewport.height);
        const offCtx = offscreenCanvas.getContext('2d');
        if (!offCtx) return;

        offCtx.fillStyle = '#FFFFFF';
        offCtx.fillRect(0, 0, offscreenCanvas.width, offscreenCanvas.height);

        renderTask = page.render({
          canvasContext: offCtx,
          viewport: renderViewport,
          canvas: offscreenCanvas,
        });
        await renderTask.promise;
        if (isCancelled) return;

        // Verify that the rendered PDF page actually painted dark ink pixels onto offscreenCanvas
        // (guards against silent CCITTFax/JBIG2 decoder failures in restricted browser contexts)
        let darkInkSampleCount = 0;
        try {
          const sampleW = Math.max(1, Math.floor(offscreenCanvas.width * 0.72));
          const sampleH = Math.max(1, Math.floor(offscreenCanvas.height * 0.72));
          const sampleX = Math.floor(offscreenCanvas.width * 0.14);
          const sampleY = Math.floor(offscreenCanvas.height * 0.14);
          const imgData = offCtx.getImageData(sampleX, sampleY, sampleW, sampleH).data;
          const stride = Math.max(4, Math.floor(imgData.length / (4 * 900)) * 4);
          for (let i = 0; i < imgData.length; i += stride) {
            if (imgData[i] < 220 || imgData[i + 1] < 220 || imgData[i + 2] < 220) {
              darkInkSampleCount++;
              if (darkInkSampleCount >= 8) break;
            }
          }
        } catch {
          darkInkSampleCount = 10;
        }
        if (darkInkSampleCount < 3) {
          // Safari may report pixels late; keep the scan instead of blanking the daf.
          console.warn('[vilna-pdf] few ink pixels sampled; continuing');
        }

        const textContent = await page.getTextContent();
        if (isCancelled) { offscreenCanvas.width = 0; offscreenCanvas.height = 0; return; }

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        canvas.width = offscreenCanvas.width;
        canvas.height = offscreenCanvas.height;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(offscreenCanvas, 0, 0);
        // WebKit frees canvas memory only once its size is zeroed.
        offscreenCanvas.width = 0;
        offscreenCanvas.height = 0;
        lastRenderedUrlRef.current = activePdfUrl;

        // Only stamp header if using a fallback clone (never over authentic PDFs where text might be covered)
        const shouldStampHeader = isUsingFallbackClone;

        if (shouldStampHeader) {
          const cw = canvas.width;
          const ch = canvas.height;
          // Only stamp a subtle header if using a fallback clone, strictly in the top margin without covering text
          const headerBandY = Math.max(2, Math.round(ch * 0.003));
          const headerBandH = Math.round(ch * 0.018);
          const headerBandX = Math.round(cw * 0.20);
          const headerBandW = Math.round(cw * 0.60);

          ctx.save();
          // Subtle parchment-matching background confined strictly to the center title slot
          ctx.fillStyle = isDark ? '#EADBC2' : '#FDFBF4';
          ctx.fillRect(headerBandX, headerBandY, headerBandW, headerBandH);

          const isBet = dafData.dafId.toLowerCase().endsWith('b');
          const dafDisplayHe = dafMarkHe.replace(/[.:]/g, '');
          const amudLabelHe = isBet ? 'ע״ב' : 'ע״א';
          const perekHe = dafData.perekNameHe || (isSiddurPdf ? 'סדר התפילה' : 'פרק ראשონ');
          const siddurPageNum = dafData.dafId.replace(/[^\d]/g, '') || '29';

          ctx.fillStyle = '#111111';
          ctx.textBaseline = 'middle';
          const centerY = headerBandY + Math.round(headerBandH * 0.52);

          // Center: Tractate or Siddur Name (e.g. מסכת תרומות)
          ctx.font = `900 ${Math.round(cw * 0.022)}px "Frank Ruhl Libre", "David Libre", Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.fillText(
            isSiddurPdf ? tractateNameHe : `מסכת ${tractateNameHe}`,
            Math.round(cw * 0.5),
            centerY
          );

          // Right side: Perek / Section Name
          ctx.font = `700 ${Math.round(cw * 0.016)}px "Frank Ruhl Libre", "David Libre", Georgia, serif`;
          ctx.textAlign = 'right';
          ctx.fillText(perekHe, headerBandX + headerBandW - Math.round(cw * 0.02), centerY);

          // Left side: Daf & Amud or Siddur Page Number (e.g. דף ב׳ ע״ב)
          ctx.font = `800 ${Math.round(cw * 0.018)}px "Frank Ruhl Libre", "David Libre", Georgia, serif`;
          ctx.textAlign = 'left';
          ctx.fillText(
            isSiddurPdf ? `עמוד ${siddurPageNum}` : `דף ${dafDisplayHe} ${amudLabelHe}`,
            headerBandX + Math.round(cw * 0.02),
            centerY
          );
          ctx.restore();
        }

        if (textContent && Array.isArray(textContent.items)) {
          const rawItems = decodeLegacyHebrewItems(textContent.items as Array<Record<string, unknown>>);
          if (import.meta.env.DEV) (window as any).__dafTextItems = { items: rawItems, orig: textContent.items, vp: page.getViewport({ scale: 1 }) };
          applyCachedOrFreshItems(rawItems, ctx, false);
          if (renderKey && !shouldStampHeader && darkInkSampleCount >= 3 && canvasHasVisibleInk(canvas)) {
            const w = canvas.width;
            const h = canvas.height;
            let itemsJson = '';
            try { itemsJson = JSON.stringify(rawItems); } catch { itemsJson = ''; }
            if (itemsJson) {
              canvas.toBlob(
                (blob) => {
                  if (blob && blob.size >= 1024) {
                    void writeDafRender({ key: renderKey, image: blob, width: w, height: h, itemsJson });
                  }
                },
                'image/webp',
                0.9
              );
            }
          }
        }

        function applyCachedOrFreshItems(
          rawItems: Array<Record<string, unknown>>,
          ctx: CanvasRenderingContext2D,
          alreadyTinted: boolean
        ) {
          const baseViewport = pdfPageRef.current!.getViewport({ scale: 1 });
          lastPdfTextLayerRef.current = {
            dafKey,
            items: rawItems,
            baseViewport,
          };
          const latest = latestDataRef.current;
          let parsed = extractHotspotsFromTextContent(
            rawItems,
            baseViewport,
            latest.dafData.dafId.endsWith('b'),
            latest.effectiveMishnah,
            latest.effectiveGemara,
            latest.effectiveRashi,
            latest.effectiveTosafot,
            latest.dafData
          );
          setHotspots(parsed);
          if (import.meta.env.DEV && typeof window !== 'undefined') {
            (window as any).__vilnaHotspots = { dafKey, hotspots: parsed };
          }

          // Tint ONLY the dark ink glyph letters of linked citations and dibbur-hamatchil words.
          try {
            const citSet = computeCitationIdsForHotspots(
              parsed,
              latest.dafData.tractateId,
              tractateNameHe,
              tractateNameKa
            );
            if (!alreadyTinted) tintCitationHotspotsBlueOnCanvas(ctx, canvas.width, canvas.height, parsed, citSet);
            const dhColors = new Map();
            const { roles } = buildDibburHamatchilLinks(parsed);
            for (const [id, role] of roles) {
              if (citSet.has(id)) continue;
              if (role.splitWord) {
                dhColors.set(id, {
                  first: role.rashiHachi ? HACHI_GARSINAN_INK : RASHI_INK,
                  second: role.tosafotHachi ? HACHI_GARSINAN_INK : TOSAFOT_INK,
                });
              } else if (role.hachiGarsinan) {
                dhColors.set(id, { first: HACHI_GARSINAN_INK });
              } else if (role.rashi) {
                dhColors.set(id, { first: RASHI_INK });
              } else if (role.tosafot) {
                dhColors.set(id, { first: TOSAFOT_INK });
              } else if (role.duplicateGemara) {
                dhColors.set(id, { first: DUPLICATE_GEMARA_INK });
              }
            }
            if (!alreadyTinted) tintHotspotsInkOnCanvas(ctx, canvas.width, canvas.height, parsed, dhColors);
            tintDataRef.current = { parsed, citSet, dhColors };
          } catch {
            // ignore
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('talmud-base-canvas-painted', { detail: { base: canvas } }));
          }
        }
      } catch (err) {
        const errName = String((err as Error)?.name || '');
        const errMsg = String((err as Error)?.message || err || '').toLowerCase();
        const causeErr = (err as { cause?: Error })?.cause;
        const causeName = String(causeErr?.name || '');
        const causeMsg = String(causeErr?.message || '').toLowerCase();
        if (
          isCancelled ||
          errName === 'AbortError' ||
          errName === 'AbortException' ||
          errName === 'RenderingCancelledException' ||
          causeName === 'AbortError' ||
          errMsg.includes('cancel') ||
          errMsg.includes('abort') ||
          causeMsg.includes('abort')
        ) {
          return;
        }
        const errStatus = (err as { status?: number })?.status;
        if (typeof errStatus === 'number') {
          console.warn('[vilna-pdf] scan unavailable', errStatus, activePdfUrl);
        } else {
          console.error('[vilna-pdf] render failed', err);
        }
        if (!isCancelled && !isSilentRecovery) {
          setPdfLoadError(String((err as Error)?.message || err || '').slice(0, 140));
          setHotspots([]);
          setPdfLoadFailed(true);
        }
      } finally {
        if (!isCancelled) {
          setLoadingPdf(false);
        }
      }
    }

    loadAndRenderPdf();

    return () => {
      isCancelled = true;
      effectController.abort();
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
      if (loadingTask) {
        try {
          void Promise.resolve(loadingTask.destroy()).catch(() => {});
        } catch {
          // ignore
        }
      }
    };
  }, [activePdfUrl, dafKey, tractateNameHe, tractateNameKa, dafMarkHe, canvasRecoverySeq]);

  // Reset blank-canvas recovery state when moving to a different daf or scan URL.
  useEffect(() => {
    recoveryAttemptsRef.current = 0;
    skipRenderCacheRef.current = false;
  }, [dafKey, activePdfUrl]);

  // Detect & recover silently if mobile browsers (e.g. Android Chrome during a video call / PiP)
  // discard the base <canvas> backing store while the HTML reading-line overlays stay visible.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let settleTimer: number | null = null;
    let visibilityTimer: number | null = null;

    const triggerRecovery = (bypassCache = false) => {
      if (recoveryAttemptsRef.current >= 4) return;
      recoveryAttemptsRef.current += 1;
      if (bypassCache) skipRenderCacheRef.current = true;
      setCanvasRecoverySeq((prev) => prev + 1);
    };

    const checkAndRecover = (bypassCache = false) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const hasInk = canvasHasVisibleInk(canvasRef.current);
      if (
        shouldTriggerCanvasRecovery({
          loading: loadingPdf,
          failed: pdfLoadFailed,
          hasHotspots: hotspots.length > 0,
          hasInk,
          attempts: recoveryAttemptsRef.current,
          maxAttempts: 4,
        })
      ) {
        triggerRecovery(bypassCache);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      triggerRecovery(true);
    };
    const onContextRestored = () => {
      triggerRecovery(true);
    };
    const onVisibilityChange = () => {
      if (document.hidden) return;
      if (visibilityTimer) window.clearTimeout(visibilityTimer);
      visibilityTimer = window.setTimeout(() => checkAndRecover(false), 120);
    };
    const onPageShowOrFocus = () => {
      if (visibilityTimer) window.clearTimeout(visibilityTimer);
      visibilityTimer = window.setTimeout(() => checkAndRecover(false), 120);
    };
    const onSettle = () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => checkAndRecover(false), 400);
    };

    canvas.addEventListener('contextlost', onContextLost);
    canvas.addEventListener('contextrestored', onContextRestored);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShowOrFocus);
    window.addEventListener('focus', onPageShowOrFocus);
    window.addEventListener('touchend', onSettle, { passive: true });
    window.addEventListener('scroll', onSettle, { passive: true, capture: true });

    const intervalId = window.setInterval(() => {
      if (document.hidden || loadingPdf || pdfLoadFailed || hotspots.length === 0) return;
      checkAndRecover(true);
    }, 2500);

    return () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      if (visibilityTimer) window.clearTimeout(visibilityTimer);
      window.clearInterval(intervalId);
      canvas.removeEventListener('contextlost', onContextLost);
      canvas.removeEventListener('contextrestored', onContextRestored);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShowOrFocus);
      window.removeEventListener('focus', onPageShowOrFocus);
      window.removeEventListener('touchend', onSettle);
      window.removeEventListener('scroll', onSettle, { capture: true } as EventListenerOptions);
    };
  }, [dafKey, activePdfUrl, loadingPdf, pdfLoadFailed, hotspots.length]);

  // Refresh hotspot sentence mappings when asynchronous Sefaria commentary/text arrives WITHOUT re-rendering or cancelling the PDF canvas
  useEffect(() => {
    const cached = lastPdfTextLayerRef.current;
    if (!cached || cached.dafKey !== dafKey) return;
    const latest = latestDataRef.current;
    const parsed = extractHotspotsFromTextContent(
      cached.items,
      cached.baseViewport,
      latest.dafData.dafId.endsWith('b'),
      latest.effectiveMishnah,
      latest.effectiveGemara,
      latest.effectiveRashi,
      latest.effectiveTosafot,
      latest.dafData
    );
    setHotspots(parsed);
  }, [dynamicDafContentSig, dafKey]);

  // Helper to resolve the exact target hotspots on the Daf for any small index marker ((א), (א, א, 1..9, [א])
  const resolveMarkerTargetHotspots = useCallback(
    (markerHotspot: VilnaPdfHotspot): {
      targetHotspots: VilnaPdfHotspot[];
      commType: MarginCommentaryType;
      key: string;
      targetSentenceId?: string;
    } | null => {
      if (!markerHotspot.isSmallMarker && !markerHotspot.marginEntryKey) return null;
      const key = markerHotspot.markerKey || markerHotspot.marginEntryKey || markerHotspot.cleanWord;
      if (!key) return null;

      const isCircleTarget =
        isCircleMarker(markerHotspot.word) ||
        /^[\(\[][⊙◉◎⊛●○\*•°][\)\]]$/.test(markerHotspot.word) ||
        markerHotspot.markerTargetType === 'gilyon-hashas' ||
        key === 'גליון';

      const isDigit = /^[0-9]+$/.test(key);
      const isSingleParen =
        /[\(\)]/.test(markerHotspot.word) &&
        !(/^\(.*\)$/.test(markerHotspot.word) || /^\[.*\]$/.test(markerHotspot.word));

      // Authentic Vilna Shas marker routing:
      // 1. Arabic digits (1, 2, 3...) -> תורה אור שלם (torah-or)
      // 2. Letters with single parenthesis (א), ב), ג)...) -> מסורת הש"ს (masoret)
      // 3. Letters with double parentheses in Rashi script ((א), (ב)...) -> הגהות הב"ח (bach)
      // 4. Circle with dot/target symbol (⊙, ◉, ◎...) -> גליון הש"ס (gilyon-hashas)
      // 5. Square brackets ([א], [ב]...) -> הגהות הגר"א (gra)
      // 6. Regular Hebrew letters (א, ב, ג...) -> עין משפט נר מצוה (ein-mishpat)
      let preferredType: MarginCommentaryType = 'ein-mishpat';
      if (markerHotspot.markerTargetType) {
        preferredType = markerHotspot.markerTargetType;
      } else if (isCircleTarget) {
        preferredType = 'gilyon-hashas';
      } else if (isDigit) {
        preferredType = 'torah-or';
      } else if (/^[\[\]][\u05D0-\u05EA]{1,2}[.:]?[\[\]][.:]?$/.test(markerHotspot.word)) {
        preferredType = 'gra';
      } else if (
        /^[\(\[][\u05D0-\u05EA]{1,2}[)\]][.:]?$/.test(markerHotspot.word) ||
        /^[)\]][\u05D0-\u05EA]{1,2}[\(\[][.:]?$/.test(markerHotspot.word)
      ) {
        preferredType = 'bach';
      } else if (isSingleParen) {
        preferredType = 'masoret';
      } else {
        preferredType = 'ein-mishpat';
      }

      // Expected side of the folio: prefer where this commentary's column was actually found on the page;
      // otherwise use the Vilna layout (Ein Mishpat & Torah Or on the outer margin — left on amud A,
      // right on amud B; Masoret, Bach, Gilyon and Gra on the inner margin).
      const typedMarginHotspots = hotspots.filter(
        (h) => h.section === 'margin' && h.marginCommType === preferredType
      );
      const isOuterColComm = preferredType === 'ein-mishpat' || preferredType === 'torah-or';
      let expectedSide: 'left' | 'right' = isOuterColComm
        ? (isAmudBet ? 'right' : 'left')
        : (isAmudBet ? 'left' : 'right');
      if (typedMarginHotspots.length > 0) {
        const leftCount = typedMarginHotspots.filter((h) => h.leftPct < 50).length;
        expectedSide = leftCount * 2 >= typedMarginHotspots.length ? 'left' : 'right';
      }
      const onExpectedSide = (h: VilnaPdfHotspot) =>
        expectedSide === 'left' ? h.leftPct < 40 : h.leftPct > 60;

      // Case 1: User tapped a small marker in Mishnah / Gemara / Rashi / Tosafot -> jump to its Margin Commentary entry!
      if (markerHotspot.section !== 'margin') {
        let targetSentenceId: string | undefined = undefined;
        if (preferredType === 'ein-mishpat') {
          const em = dafData.einMishpat?.find((e) => e.marker === key || normalizeHebrewWord(e.marker) === key);
          targetSentenceId = em ? `ein-mishpat-${em.id}` : `ein-mishpat-${key}`;
        } else if (preferredType === 'torah-or') {
          targetSentenceId = getTorahOrSentenceId(dafData.torahOr, key);
        } else if (preferredType === 'masoret') {
          const m = dafData.masoretHaShas?.find((ms) => ms.marker === key || normalizeHebrewWord(ms.marker) === key);
          targetSentenceId = m ? `masoret-${m.id}` : `masoret-${key}`;
        } else if (preferredType === 'bach') {
          targetSentenceId = `hagahot-habach-${key}`;
        } else if (preferredType === 'gilyon-hashas') {
          targetSentenceId = `gilyon-hashas-${key}`;
        } else if (preferredType === 'gra') {
          targetSentenceId = `hagahot-hagra-${key}`;
        }

        const marginHotspots = hotspots.filter(
          (h) => h.section === 'margin' || (isSiddurPdf && h.section === 'rashi')
        );

        if (preferredType === 'torah-or') {
          const entry = getTorahOrEntryHotspots(hotspots, key, expectedSide);
          return entry.length ? { targetHotspots: entry, commType: preferredType, key, targetSentenceId } : null;
        }

        if (preferredType === 'gilyon-hashas') {
          const sourceSection = markerHotspot.sentence?.source === 'mishnah' ? 'mishnah' : markerHotspot.section;
          // Chronological: the n-th Gilyon marker on the daf points to the n-th note (each ends with ":").
          const rank = (x: VilnaPdfHotspot) => (x.section === 'mishnah' || x.section === 'gemara' ? 0 : x.section === 'rashi' ? 1 : 2);
          const gilyonMarkers = hotspots
            .filter((x) => x.section !== 'margin' && x.isSmallMarker &&
              (x.markerTargetType === 'gilyon-hashas' || isCircleMarker(x.word)))
            .sort((a, b) => rank(a) - rank(b) || a.topPct - b.topPct || b.leftPct - a.leftPct);
          const ordered = getGilyonNoteByOrder(hotspots, gilyonMarkers.findIndex((x) => x.id === markerHotspot.id), expectedSide);
          const entry = ordered.length ? ordered : getGilyonNote(hotspots, sourceSection, expectedSide);
          return entry.length ? { targetHotspots: entry, commType: preferredType, key, targetSentenceId } : null;
        }

        const isGilyonEntry = (h: VilnaPdfHotspot) =>
          h.marginCommType === 'gilyon-hashas' ||
          h.word.includes('גליון') ||
          isCircleMarker(h.word);

        // 1) Exact match: same commentary column + same entry key, on the expected side.
        let candidates = marginHotspots.filter(
          (h) =>
            onExpectedSide(h) &&
            (preferredType === 'gilyon-hashas'
              ? isGilyonEntry(h)
              : (h.marginCommType === preferredType &&
                  (h.marginEntryKey === key ||
                    h.marginEntryKeys?.includes(key) ||
                    (h.isSmallMarker && h.markerKey === key))) ||
                // The printed entry key itself (e.g. the small "א" opening an Ein Mishpat entry,
                // or "2." opening a Torah Or entry), even when the column header was not tied to it.
                (h.isSmallMarker && h.markerKey === key && h.markerTargetType === preferredType) ||
                (preferredType === 'torah-or' && /^[0-9]/.test(h.word) && h.cleanWord === key))
        );

        // 2) Same entry key on the expected side (column header was not recognised).
        if (candidates.length === 0 && preferredType !== 'gilyon-hashas') {
          candidates = marginHotspots.filter(
            (h) =>
              onExpectedSide(h) &&
              (h.marginCommType === 'ein-mishpat') === (preferredType === 'ein-mishpat') &&
              ((h.isSmallMarker && h.markerKey === key && h.markerTargetType === preferredType) ||
                h.marginEntryKey === key ||
                h.marginEntryKeys?.includes(key))
          );
        }

        if (candidates.length > 0) {
          // Prefer the printed entry key itself, then its row.
          const keyGlyphs = candidates.filter((h) => h.isSmallMarker && h.markerTargetType === preferredType);
          const pool = keyGlyphs.length > 0 ? keyGlyphs : candidates;
          let best = pool[0];
          for (const c of pool) {
            if (preferredType === 'gilyon-hashas') {
              if (Math.abs(c.topPct - markerHotspot.topPct) < Math.abs(best.topPct - markerHotspot.topPct)) best = c;
            } else if (c.topPct < best.topPct) {
              best = c;
            }
          }

          const actualComm = preferredType;
          const targetRowId = best.rowId;
          // Words on the same row, confined to the same margin column.
          const rowWords = getExactMarginEntry(hotspots, preferredType, key, expectedSide);

          return {
            targetHotspots: rowWords.length > 0 ? rowWords : [best],
            commType: actualComm,
            key,
            targetSentenceId: best.targetSentenceId || targetSentenceId,
          };
        }

        // An unverified heading or synthetic location is not the referenced text.
        return null;
      } else {
        // Case 2: User tapped an entry marker inside the Margin Commentary -> jump back to source marker!
        const matchedSource = hotspots.filter(
          (h) =>
            h.section !== 'margin' &&
            h.isSmallMarker &&
            (h.markerKey === key ||
              h.cleanWord === key ||
              h.word.replace(/[^\u05D0-\u05EA0-9]/g, '') === key) &&
            (!markerHotspot.marginCommType ||
              !h.markerTargetType ||
              h.markerTargetType === markerHotspot.marginCommType)
        );

        if (matchedSource.length > 0) {
          let best = matchedSource[0];
          let bestDist = Math.abs(best.topPct - markerHotspot.topPct);
          for (const s of matchedSource) {
            const d = Math.abs(s.topPct - markerHotspot.topPct);
            if (d < bestDist) {
              bestDist = d;
              best = s;
            }
          }
          const targetRowId = best.rowId;
          const rowWords = hotspots.filter((h) => h.rowId === targetRowId && h.section === best.section && (!best.sentence?.id || h.sentence?.id === best.sentence.id));
          return {
            targetHotspots: rowWords.length > 0 ? rowWords : [best],
            commType: markerHotspot.marginCommType || preferredType,
            key,
            targetSentenceId: best.sentence?.id,
          };
        }
      }

      return null;
    },
    [hotspots, isAmudBet, isSiddurPdf, dafData.einMishpat, dafData.torahOr, dafData.masoretHaShas]
  );

  // Ordered slice of currently selected words
  // When selecting a multi-word range (startIdx !== endIdx), skip tiny superscript index markers so only real text words are joined!
  const selectedHotspotsSlice = useMemo(() => {
    if (!selectedRange || hotspots.length === 0) return [];
    const minI = Math.max(0, Math.min(selectedRange.startIdx, selectedRange.endIdx));
    const maxI = Math.min(
      hotspots.length - 1,
      Math.max(selectedRange.startIdx, selectedRange.endIdx)
    );
    const rawSlice = hotspots.slice(minI, maxI + 1);
    if (rawSlice.length <= 1) return rawSlice;
    const anchorSection = hotspots[selectedRange.startIdx]?.section;
    const filtered = rawSlice.filter(
      (h) => !h.isSmallMarker && (!anchorSection || h.section === anchorSection)
    );
    return filtered.length > 0 ? filtered : rawSlice;
  }, [selectedRange, hotspots]);

  const selectedHotspotIdsSet = useMemo(() => {
    return new Set(selectedHotspotsSlice.map((h) => h.id));
  }, [selectedHotspotsSlice]);

  const handleCopySelectedText = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (selectedHotspotsSlice.length === 0) return;
    const textToCopy = selectedHotspotsSlice
      .filter((h) => !h.isSmallMarker)
      .map((h) => h.word)
      .join(' ');
    if (!textToCopy) return;

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(textToCopy).catch(() => {});
    }
    const preview = textToCopy.length > 28 ? textToCopy.slice(0, 28) + '...' : textToCopy;
    setCopyToastText(`კოპირებულია: "${preview}"`);
    setTimeout(() => {
      setCopyToastText(null);
    }, 2400);
  }, [selectedHotspotsSlice]);

  const selectedPreviewTextHe = useMemo(() => {
    return selectedHotspotsSlice
      .filter((h) => !h.isSmallMarker && h.word)
      .map((h) => h.word.trim())
      .filter(Boolean)
      .join(' ');
  }, [selectedHotspotsSlice]);

  const selectedWordsCount = useMemo(
    () => selectedHotspotsSlice.filter((h) => !h.isSmallMarker).length,
    [selectedHotspotsSlice]
  );

  const selectedSectionLabelKa = useMemo(() => {
    const sec = selectedHotspotsSlice.find((h) => !h.isSmallMarker)?.section;
    if (sec === 'rashi') return 'რაში';
    if (sec === 'tosafot') return 'თოსაფოთი';
    if (sec === 'gemara') return 'გემარა';
    return null;
  }, [selectedHotspotsSlice]);

  // Combined Line + Selected Additional Text target when autoTranslateLineMode is ON
  const activeLineTranslationTarget = useMemo(() => {
    if (!activeStoppedLine) return null;
    const baseCleanHe =
      stripTalmudicReferenceHintsForTranslation(activeStoppedLine.lineTextHe) ||
      activeStoppedLine.lineTextHe;
    const extraSelected = selectedHotspotsSlice.filter(
      (h) => h.rowId !== activeStoppedLine.rowId && !h.isSmallMarker
    );
    if (extraSelected.length === 0) {
      return {
        cacheKey: activeStoppedLine.rowId,
        hebrewToTranslate: baseCleanHe,
        hasExtraSelection: false,
        extraWordsCount: 0,
      };
    }

    const stoppedRowSpots = hotspots.filter(
      (h) => h.rowId === activeStoppedLine.rowId && !h.isSmallMarker
    );
    const sameSection = extraSelected.every((h) => h.section === activeStoppedLine.section);
    let combinedRawHe = '';
    if (sameSection && stoppedRowSpots.length > 0) {
      const indexMap = new Map<string, number>();
      hotspots.forEach((h, i) => indexMap.set(h.id, i));
      const unionMap = new Map<string, VilnaPdfHotspot>();
      for (const h of stoppedRowSpots) unionMap.set(h.id, h);
      for (const h of selectedHotspotsSlice) {
        if (!h.isSmallMarker) unionMap.set(h.id, h);
      }
      const ordered = Array.from(unionMap.values()).sort(
        (a, b) => (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0)
      );
      combinedRawHe = ordered.map((h) => h.word).join(' ');
    } else {
      const extraRawHe = extraSelected.map((h) => h.word).join(' ');
      combinedRawHe = `${baseCleanHe} — ${extraRawHe}`;
    }

    const cleanCombinedHe =
      stripTalmudicReferenceHintsForTranslation(combinedRawHe) || combinedRawHe;
    const rangeKey = selectedRange
      ? `${Math.min(selectedRange.startIdx, selectedRange.endIdx)}-${Math.max(
          selectedRange.startIdx,
          selectedRange.endIdx
        )}`
      : 'none';
    return {
      cacheKey: `${activeStoppedLine.rowId}::sel:${rangeKey}`,
      hebrewToTranslate: cleanCombinedHe,
      hasExtraSelection: true,
      extraWordsCount: extraSelected.length,
    };
  }, [activeStoppedLine, selectedHotspotsSlice, selectedRange, hotspots]);

  // Automatically translate the active stopped line (PLUS any additionally selected text!) when autoTranslateLineMode is ON
  useEffect(() => {
    if (
      !autoTranslateLineMode ||
      !activeStoppedLine ||
      !activeLineTranslationTarget ||
      isDraggingReadingLine ||
      isDraggingSelection
    ) {
      return;
    }
    const { cacheKey, hebrewToTranslate } = activeLineTranslationTarget;
    if (lineTranslationsCacheRef.current[cacheKey]) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setTranslatingRowId(cacheKey);

      translateToGeorgianLive(hebrewToTranslate, 'iw', {
        tractate: dafData.tractateId,
        daf: dafData.dafId,
        section: activeStoppedLine.section,
        englishHint:
          activeStoppedLine.sentence.translationKa ||
          activeStoppedLine.sentence.explanationKa ||
          undefined,
      })
        .then((ka) => {
          if (cancelled) return;
          const cleaned =
            normalizeGeorgianJewishTerms(ka || '') ||
            activeStoppedLine.sentence.translationKa ||
            'სტრიქონის ქართული თარგმანი';
          setLineTranslationsCache((prev) => ({
            ...prev,
            [cacheKey]: cleaned,
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setLineTranslationsCache((prev) => ({
            ...prev,
            [cacheKey]:
              activeStoppedLine.sentence.translationKa || 'სტრიქონის ქართული თარგმანი',
          }));
        })
        .finally(() => {
          if (!cancelled) setTranslatingRowId(null);
        });
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    autoTranslateLineMode,
    activeStoppedLine,
    activeLineTranslationTarget,
    isDraggingReadingLine,
    isDraggingSelection,
  ]);

  // Live screen position tracker for the fixed Portal Line Translation Window
  useEffect(() => {
    if (!autoTranslateLineMode || !activeStoppedLine || typeof window === 'undefined') {
      setStoppedLineRect(null);
      return;
    }
    let rafId = 0;
    const syncRect = () => {
      const el = document.getElementById('active-stopped-reading-line');
      if (el) {
        const r = el.getBoundingClientRect();
        let effectiveBottom = r.bottom;
        if (
          activeLineTranslationTarget?.hasExtraSelection &&
          multiWordAnchorRef.current
        ) {
          const selR = multiWordAnchorRef.current.getBoundingClientRect();
          if (selR.bottom > r.bottom && selR.bottom - r.bottom < 180) {
            effectiveBottom = selR.bottom;
          }
        }
        const vvScale = window.visualViewport?.scale || 1;
        setStoppedLineRect((prev) => {
          const next = {
            top: Math.round(r.top),
            bottom: Math.round(effectiveBottom),
            left: Math.round(r.left),
            width: Math.round(r.width),
            vw: window.innerWidth,
            vh: window.innerHeight,
            vvScale: Number(vvScale.toFixed(3)),
          };
          if (
            prev &&
            prev.top === next.top &&
            prev.bottom === next.bottom &&
            prev.left === next.left &&
            prev.width === next.width &&
            prev.vw === next.vw &&
            prev.vvScale === next.vvScale
          ) {
            return prev;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(syncRect);
    };
    rafId = requestAnimationFrame(syncRect);
    return () => cancelAnimationFrame(rafId);
  }, [autoTranslateLineMode, activeStoppedLine, activeLineTranslationTarget]);

  // Report currently focused Daf reading line/selection so Perush Chavruta syncs automatically to the stopped line
  const lastReportedActiveLineKeyRef = useRef<string>('');
  useEffect(() => {
    if (!onActiveReadingLineChange || isEmbeddedInNoteWindow) return;
    if (!activeStoppedLine) {
      if (lastReportedActiveLineKeyRef.current !== '') {
        lastReportedActiveLineKeyRef.current = '';
        onActiveReadingLineChange(null);
      }
      return;
    }
    const selWords =
      selectedRange && hotspots.length > 0
        ? hotspots
            .slice(
              Math.min(selectedRange.startIdx, selectedRange.endIdx),
              Math.max(selectedRange.startIdx, selectedRange.endIdx) + 1
            )
            .filter((h) => !h.isSmallMarker && h.section === activeStoppedLine.section)
            .map((h) => h.word)
            .join(' ')
            .trim()
        : '';
    const lineTextHe = selWords.length >= 4 ? selWords : activeStoppedLine.lineTextHe;
    const key = `${dafData.tractateId}:${dafData.dafId}:${activeStoppedLine.rowId}:${lineTextHe}`;
    if (lastReportedActiveLineKeyRef.current === key) return;
    lastReportedActiveLineKeyRef.current = key;
    onActiveReadingLineChange({
      rowId: activeStoppedLine.rowId,
      section: activeStoppedLine.section,
      lineTextHe,
      sentenceId: activeStoppedLine.sentence?.id,
    });
  }, [
    onActiveReadingLineChange,
    isEmbeddedInNoteWindow,
    activeStoppedLine,
    selectedRange,
    hotspots,
    dafData.tractateId,
    dafData.dafId,
  ]);

  // Detect all hotspots on the PDF page that belong to a Talmudic Daf citation (like (.דף לג)) or linked commentary marker so their letters are colored green from the start!
  const citationHotspotIdsSet = useMemo(() => {
    const set = new Set<string>();
    if (hotspots.length === 0) return set;
    for (let i = 0; i < hotspots.length; i++) {
      const cit = resolvePdfHotspotDafCitation(
        i,
        hotspots,
        dafData.tractateId,
        tractateNameHe,
        tractateNameKa
      );
      if (cit) {
        const minI = Math.max(0, cit.markStartIdx);
        const maxI = Math.min(hotspots.length - 1, cit.markEndIdx);
        for (let k = minI; k <= maxI; k++) {
          set.add(hotspots[k].id);
        }
      } else if (hotspots[i].isSmallMarker) {
        const resolved = resolveMarkerTargetHotspots(hotspots[i]);
        if (resolved && resolved.targetHotspots.length > 0) {
          set.add(hotspots[i].id);
        }
      }
    }
    return set;
  }, [hotspots, dafData.tractateId, tractateNameHe, tractateNameKa, resolveMarkerTargetHotspots]);

  // Rashi (green) / Tosafot (bordeaux) dibbur-hamatchil ↔ main-text links.
  const dibburLinks = useMemo(() => {
    const { links, roles } = buildDibburHamatchilLinks(hotspots);
    if (import.meta.env.DEV && typeof window !== 'undefined') { (window as any).__dafHotspots = hotspots; (window as any).__dafLinks = links; }
    return { byKey: new Map(links.map((l) => [l.key, l])), roles };
  }, [hotspots]);

  // Musaf Rashi (מוסף רש"י) links in right margin ↔ Gemara/Mishnah
  const musafRashiLinks = useMemo(
    () => buildMusafRashiLinks(hotspots, dibburLinks.roles),
    [hotspots, dibburLinks]
  );
  const musafRashiHeadingIds = useMemo(
    () => new Set(musafRashiLinks.headingSpots.map((s) => s.id)),
    [musafRashiLinks]
  );

  // Exact Gemara view saved when jumping to a commentary, restored when jumping back.
  const currentDafMemoryKey = `${dafData.tractateId}:${dafData.dafId}`;
  const gemaraViewMemoryRef = useRef<{
    dafKey: string;
    linkKey: string;
    scale: number;
    panX: number;
    panY: number;
    scrollTop: number;
    windowScrollY: number;
    hasScrollEl: boolean;
  } | null>(null);

  useEffect(() => {
    if (gemaraViewMemoryRef.current && gemaraViewMemoryRef.current.dafKey !== currentDafMemoryKey) {
      gemaraViewMemoryRef.current = null;
    }
  }, [currentDafMemoryKey]);

  const jumpToMusafRashi = useCallback(
    (link: MusafRashiLink<VilnaPdfHotspot>, fromMain: boolean): boolean => {
      const targets = fromMain
        ? link.entrySpots.length > 0
          ? link.entrySpots
          : link.dhSpots
        : link.mainSpots;
      const focusTargets = fromMain
        ? link.dhSpots.length > 0
          ? link.dhSpots
          : targets
        : targets;
      if (targets.length === 0) return false;

      const left = Math.min(...focusTargets.map((t) => t.leftPct));
      const top = Math.min(...focusTargets.map((t) => t.topPct));
      const right = Math.max(...focusTargets.map((t) => t.leftPct + t.widthPct));
      const bottom = Math.max(...focusTargets.map((t) => t.topPct + t.heightPct));
      const scrollEl = pageContainerRef.current ? findScrollParent(pageContainerRef.current) : null;
      const saved = gemaraViewMemoryRef.current;
      const restore =
        !fromMain && saved && saved.dafKey === currentDafMemoryKey ? saved : null;

      if (fromMain) {
        const out: Record<string, number> = {};
        window.dispatchEvent(new CustomEvent('talmud-view-snapshot', { detail: { out } }));
        gemaraViewMemoryRef.current = {
          dafKey: currentDafMemoryKey,
          linkKey: link.key,
          scale: out.scale ?? 1,
          panX: out.panX ?? 0,
          panY: out.panY ?? 0,
          scrollTop: scrollEl ? scrollEl.scrollTop : 0,
          windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
          hasScrollEl: Boolean(scrollEl),
        };
      }

      const ids = new Set(targets.map((s) => s.id));
      if (!fromMain) {
        for (const hSpot of link.headingSpots) ids.add(hSpot.id);
      }

      setSelectedRange(null);
      setShowRangeHandles(false);
      setJumpSpotlightSegment(null);
      setBlinkingTarget({
        key: `musaf:${link.key}:${Date.now()}`,
        labelHe: 'מוסף רש״י',
        labelKa: fromMain ? 'მუსაფ რაში' : 'გემარა',
        originMarker: `מוסף רש״י · ${link.dhTextHe.slice(0, 24)}`,
        leftPct: left,
        topPct: top,
        widthPct: Math.max(2, right - left),
        heightPct: Math.max(1.5, bottom - top),
        hotspotIds: ids,
        activatedAt: Date.now(),
      });

      if (restore) {
        gemaraViewMemoryRef.current = null;
        window.dispatchEvent(
          new CustomEvent('talmud-view-restore', {
            detail: { scale: restore.scale, panX: restore.panX, panY: restore.panY },
          })
        );
        const applySavedScroll = (behavior: ScrollBehavior) => {
          if (restore.hasScrollEl && scrollEl) {
            scrollEl.scrollTo({ top: restore.scrollTop, behavior });
          }
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: restore.windowScrollY, behavior });
          }
        };
        requestAnimationFrame(() => applySavedScroll('auto'));
        window.setTimeout(() => {
          const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth';
          applySavedScroll(behavior);
        }, 360);
        return true;
      }

      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: {
            ox: (left + right) / 2,
            oy: (top + bottom) / 2,
            keepScale: true,
            scrollHandled: true,
            spanWidthPct: fromMain ? Math.min(96, Math.max(16, right - left + 3.0)) : undefined,
          },
        })
      );
      requestAnimationFrame(() => {
        const el = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${focusTargets[0].id}"]`);
        if (el instanceof HTMLElement) scrollToTarget(el);
      });
      return true;
    },
    [currentDafMemoryKey]
  );

  const jumpToDibbur = useCallback(
    (
      h: VilnaPdfHotspot,
      clientX: number,
      rect: DOMRect | null,
      options?: { bypassInPlacePopup?: boolean }
    ): boolean => {
      const role = dibburLinks.roles.get(h.id);
      if (!role || h.isSmallMarker || citationHotspotIdsSet.has(h.id)) return false;
      let side: 'rashi' | 'tosafot' | undefined;
      if (role.splitWord && rect) side = splitSideAt(clientX, rect);
      else side = role.rashi ? 'rashi' : role.tosafot ? 'tosafot' : undefined;
      const key = side ? role[side] : undefined;
      const link = key ? dibburLinks.byKey.get(key) : undefined;
      if (!link) return false;
      const fromMain = h.section === 'gemara' || h.section === 'mishnah';
      const ids = new Set(fromMain ? link.dhIds : link.mainIds);
      const targets = hotspots.filter((x) => ids.has(x.id));
      if (targets.length === 0) return false;
      const focusTargets = pickDhFocusTargets(targets, fromMain);
      const left = Math.min(...focusTargets.map((t) => t.leftPct));
      const top = Math.min(...focusTargets.map((t) => t.topPct));
      const right = Math.max(...focusTargets.map((t) => t.leftPct + t.widthPct));
      const bottom = Math.max(...focusTargets.map((t) => t.topPct + t.heightPct));
      const isRashi = link.commentator === 'rashi';
      const musafLink =
        fromMain && isRashi
          ? link.mainIds.map((mid) => musafRashiLinks.byMainSpotId.get(mid)).find(Boolean)
          : undefined;
      const scrollEl = pageContainerRef.current ? findScrollParent(pageContainerRef.current) : null;
      const saved = gemaraViewMemoryRef.current;
      const restore =
        !fromMain && saved && saved.dafKey === currentDafMemoryKey ? saved : null;
      const dhText = hotspots
        .filter((x) => link.dhIds.includes(x.id))
        .map((x) => x.word)
        .join(' ');

      const commSeg = fromMain
        ? findCommentarySegmentForHotspot(
            focusTargets[0]?.id || link.dhIds[0],
            hotspots,
            link.commentator
          )
        : null;

      // Requirement 3: When in-place commentary popup mode is active, open anchored popover beside the tapped word instead of jumping away
      if (
        enableInPlaceCommentaryPopup &&
        !options?.bypassInPlacePopup &&
        !isEmbeddedInNoteWindow &&
        !restore
      ) {
        const segSpots = fromMain
          ? commSeg
            ? hotspots.filter((x) => commSeg.spotIds.has(x.id))
            : targets
          : targets.filter((t) => !t.isSmallMarker);
        const orderedSpots = readingOrder(segSpots);
        const hebrewText = orderedSpots.map((s) => s.word).join(' ').trim() || dhText;

        const matchSentenceList = fromMain
          ? isRashi
            ? effectiveRashi
            : effectiveTosafot
          : [...effectiveGemara, ...effectiveMishnah];

        const tokenize = (s: string) =>
          (s || '')
            .replace(/[\u0591-\u05C7"״׳'.:,()[\]]/g, ' ')
            .split(/\s+/)
            .map((w) => normalizeHebrewWord(w))
            .filter((w) => w.length >= 2);
        const needleTokens = tokenize(fromMain ? dhText || hebrewText : hebrewText).slice(0, 6);
        let matchedKa: string | undefined;
        if (needleTokens.length > 0 && matchSentenceList.length > 0) {
          let bestRatio = 0;
          let bestSent: TalmudSentence | null = null;
          for (const item of matchSentenceList) {
            const hayWords = new Set(
              tokenize(`${item.dibburHamatchil || ''} ${item.hebrewText || item.translationHe || ''}`)
            );
            let hits = 0;
            for (const tok of needleTokens) {
              if (hayWords.has(tok)) hits++;
            }
            const ratio = hits / needleTokens.length;
            if (hits >= Math.min(2, needleTokens.length) && ratio > bestRatio) {
              bestRatio = ratio;
              bestSent = item;
            }
          }
          if (bestSent?.translationKa && !/კომენტარი იხილეთ/.test(bestSent.translationKa)) {
            matchedKa =
              bestSent.explanationKa && bestSent.explanationKa !== bestSent.translationKa
                ? `${bestSent.translationKa}\n\n${bestSent.explanationKa}`
                : bestSent.translationKa;
          }
        }

        const hlBoxesRaw = fromMain
          ? commSeg?.lineBoxes || mergeSpotsIntoRowBoxes(orderedSpots)
          : mergeSpotsIntoRowBoxes(orderedSpots);
        const hlBoxes = hlBoxesRaw.map((b) => ({
          leftPct: b.leftPct,
          topPct: b.topPct,
          widthPct: b.widthPct,
          heightPct: b.heightPct,
        }));
        const cropSrc = hlBoxes.length > 0 ? hlBoxes : orderedSpots;
        const cLeft = cropSrc.length > 0 ? Math.max(0, Math.min(...cropSrc.map((b) => b.leftPct)) - 2.0) : 5;
        const cTop = cropSrc.length > 0 ? Math.max(0, Math.min(...cropSrc.map((b) => b.topPct)) - 1.5) : 5;
        const cRight =
          cropSrc.length > 0
            ? Math.min(100, Math.max(...cropSrc.map((b) => b.leftPct + b.widthPct)) + 2.0)
            : 45;
        const cBottom =
          cropSrc.length > 0
            ? Math.min(100, Math.max(...cropSrc.map((b) => b.topPct + b.heightPct)) + 1.5)
            : 25;

        const domEl = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${h.id}"]`);
        const liveRect =
          rect || (domEl instanceof HTMLElement ? domEl.getBoundingClientRect() : null);
        const anchorRect = liveRect
          ? {
              left: liveRect.left,
              top: liveRect.top,
              right: liveRect.right,
              bottom: liveRect.bottom,
              width: liveRect.width,
              height: liveRect.height,
            }
          : {
              left: typeof window !== 'undefined' ? window.innerWidth * 0.45 : 160,
              top: typeof window !== 'undefined' ? window.innerHeight * 0.35 : 220,
              right: typeof window !== 'undefined' ? window.innerWidth * 0.55 : 220,
              bottom: typeof window !== 'undefined' ? window.innerHeight * 0.39 : 244,
              width: 60,
              height: 24,
            };

        setSelectedRange(null);
        setShowRangeHandles(false);
        setInPlacePopup({
          id: `dh:${link.key}:${h.id}:${Date.now()}`,
          kind: isRashi ? 'rashi' : 'tosafot',
          sectionType: fromMain ? (isRashi ? 'rashi' : 'tosafot') : 'gemara',
          titleHe: fromMain ? (isRashi ? 'רש״י' : 'תוספות') : 'גמרא',
          titleKa: fromMain
            ? isRashi
              ? 'რაშის კომენტარი'
              : 'თოსაფოთის კომენტარი'
            : 'გემარის წყარო',
          headingHe: dhText || commSeg?.labelHe || undefined,
          hebrewText,
          initialTranslationKa: matchedKa,
          cropBoxPct: {
            left: cLeft,
            top: cTop,
            width: Math.max(14, cRight - cLeft),
            height: Math.max(8, cBottom - cTop),
          },
          highlightBoxesPct: hlBoxes,
          anchorRect,
          onJumpToLocation: () => {
            jumpToDibbur(h, clientX, rect, { bypassInPlacePopup: true });
          },
          secondaryAction: musafLink
            ? {
                label: 'מוסף רש״י',
                onClick: () => {
                  jumpToMusafRashi(musafLink, true);
                },
              }
            : undefined,
          onOpenSefaria: () => {
            dispatchOpenDafSefariaDrawer({
              ref: buildTalmudSefariaRef(dafData.tractateId, dafData.dafId),
              sourceKindLabelKa: fromMain
                ? isRashi
                  ? 'რაში · სეფარია'
                  : 'თოსაფოთი · სეფარია'
                : 'გემარა · სეფარია',
              contextSnippetHe: dhText || hebrewText,
              commentaryFilter: fromMain ? 'Commentary' : 'all',
            });
          },
        });
        return true;
      }

      if (fromMain) {
        const out: Record<string, number> = {};
        window.dispatchEvent(new CustomEvent('talmud-view-snapshot', { detail: { out } }));
        gemaraViewMemoryRef.current = {
          dafKey: currentDafMemoryKey,
          linkKey: link.key,
          scale: out.scale ?? 1,
          panX: out.panX ?? 0,
          panY: out.panY ?? 0,
          scrollTop: scrollEl ? scrollEl.scrollTop : 0,
          windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
          hasScrollEl: Boolean(scrollEl),
        };
      }
      setSelectedRange(null);
      setShowRangeHandles(false);
      setActiveDhLinkMeta({
        linkKey: link.key,
        fromMain,
        spotIds: Array.from(ids),
      });
      if (fromMain && (enableCommentaryJumpSpotlight || enableDhInteractionDimming)) {
        setJumpSpotlightSegment(commSeg);
      } else if (!fromMain && enableDhInteractionDimming) {
        const mainSpots = targets.filter((t) => !t.isSmallMarker);
        const mainBoxes = mergeSpotsIntoRowBoxes(mainSpots);
        if (mainBoxes.length > 0) {
          setJumpSpotlightSegment({
            segmentId: `dh-main-jump-${link.key}`,
            spotIds: new Set(mainSpots.map((s) => s.id)),
            lineBoxes: mainBoxes,
            labelHe: mainSpots.map((s) => s.word).join(' '),
          });
        } else {
          setJumpSpotlightSegment(null);
        }
        if (focusedRashiSegmentId && onChangeFocusedRashiSegment) {
          onChangeFocusedRashiSegment(null);
        }
      } else {
        setJumpSpotlightSegment(null);
        if (!fromMain && focusedRashiSegmentId && onChangeFocusedRashiSegment) {
          onChangeFocusedRashiSegment(null);
        }
      }
      setBlinkingTarget({
        key: `dh:${link.key}:${Date.now()}`,
        labelHe: isRashi ? 'רש״י' : 'תוספות',
        labelKa: fromMain ? (isRashi ? 'რაში' : 'თოსაფოთი') : 'გემარა',
        originMarker: `${isRashi ? 'רש״י' : 'תוס׳'} · ${dhText.slice(0, 24)}`,
        leftPct: left,
        topPct: top,
        widthPct: right - left,
        heightPct: bottom - top,
        hotspotIds: ids,
        activatedAt: Date.now(),
        secondaryLabelKa: musafLink ? 'מוסף רש״י' : undefined,
        onSecondaryAction: musafLink
          ? () => {
              jumpToMusafRashi(musafLink, true);
            }
          : undefined,
      });
      if (restore) {
        gemaraViewMemoryRef.current = null;
        window.dispatchEvent(
          new CustomEvent('talmud-view-restore', {
            detail: { scale: restore.scale, panX: restore.panX, panY: restore.panY },
          })
        );
        const applySavedScroll = (behavior: ScrollBehavior) => {
          if (restore.hasScrollEl && scrollEl) {
            scrollEl.scrollTo({ top: restore.scrollTop, behavior });
          }
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: restore.windowScrollY, behavior });
          }
        };
        requestAnimationFrame(() => applySavedScroll('auto'));
        window.setTimeout(() => {
          const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth';
          applySavedScroll(behavior);
        }, 360);
        return true;
      }

      // Requirement 4: When jumping to Rashi or Tosafot, frame the full commentary column width so lines never clip horizontally
      let focusOx = (left + right) / 2;
      let spanWidthPct: number | undefined;
      if (fromMain) {
        let colBoxes: Array<{ leftPct: number; widthPct: number }> =
          commSeg && commSeg.lineBoxes.length > 0 ? commSeg.lineBoxes : [];
        if (colBoxes.length === 0) {
          colBoxes = hotspots.filter(
            (x) =>
              x.section === link.commentator &&
              !x.isSmallMarker &&
              x.topPct >= top - 6 &&
              x.topPct <= bottom + 8
          );
        }
        if (colBoxes.length > 0) {
          const colLeft = Math.min(...colBoxes.map((b) => b.leftPct));
          const colRight = Math.max(...colBoxes.map((b) => b.leftPct + b.widthPct));
          focusOx = (colLeft + colRight) / 2;
          spanWidthPct = Math.min(96, Math.max(18, colRight - colLeft + 3.0));
        }
      }

      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: {
            ox: focusOx,
            oy: (top + bottom) / 2,
            keepScale: true,
            scrollHandled: true,
            spanWidthPct,
          },
        })
      );
      requestAnimationFrame(() => {
        const el = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${focusTargets[0].id}"]`);
        if (el instanceof HTMLElement) scrollToTarget(el);
      });
      return true;
    },
    [
      dibburLinks,
      musafRashiLinks,
      jumpToMusafRashi,
      hotspots,
      citationHotspotIdsSet,
      enableCommentaryJumpSpotlight,
      enableDhInteractionDimming,
      enableInPlaceCommentaryPopup,
      isEmbeddedInNoteWindow,
      effectiveRashi,
      effectiveTosafot,
      effectiveGemara,
      effectiveMishnah,
      focusedRashiSegmentId,
      onChangeFocusedRashiSegment,
      currentDafMemoryKey,
      dafData.tractateId,
      dafData.dafId,
    ]
  );

  // Search result: same glow and settle-then-scroll path as a dibbur-hamatchil jump.
  const jumpToSearchHit = useCallback(
    (hit: DafSearchHit) => {
      const targets = hotspots.filter((x) => hit.ids.includes(x.id));
      if (!targets.length) return;
      const left = Math.min(...targets.map((t) => t.leftPct));
      const top = Math.min(...targets.map((t) => t.topPct));
      const right = Math.max(...targets.map((t) => t.leftPct + t.widthPct));
      const bottom = Math.max(...targets.map((t) => t.topPct + t.heightPct));
      setSelectedRange(null);
      setShowRangeHandles(false);
      setActiveSearchHitIds(new Set(hit.ids));
      setBlinkingTarget({
        key: `dh:search:${Date.now()}`,
        labelHe: 'חיפוש',
        labelKa: 'ძებნა',
        leftPct: left,
        topPct: top,
        widthPct: right - left,
        heightPct: bottom - top,
        hotspotIds: new Set(hit.ids),
        activatedAt: Date.now(),
      } as any);
      // Zoom in and centre on the found words, exactly like a citation-marker jump.
      window.dispatchEvent(
        new CustomEvent('talmud-focus-target-pct', {
          detail: { ox: (left + right) / 2, oy: (top + bottom) / 2, targetScale: 1.45, scrollHandled: true },
        })
      );
      const targetSpotId = targets[0].id;
      const scheduleScroll = (attempt = 0) => {
        const el =
          pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${targetSpotId}"]`) ||
          document.getElementById(`pdf-hotspot-${targetSpotId}`);
        if (el instanceof HTMLElement && el.isConnected) {
          scrollToTarget(el, { settleMs: attempt === 0 ? 380 : 120, anchorRatio: 0.44 });
        } else if (attempt < 4) {
          window.setTimeout(() => scheduleScroll(attempt + 1), 100);
        }
      };
      requestAnimationFrame(() => scheduleScroll(0));
    },
    [hotspots]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onShasSearchFocus = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          requestId?: string;
          tractateId?: string;
          dafId?: string;
          section?: string;
          phrase?: string;
          focusCommentary?: boolean;
          activatedAt?: number;
        }>
      ).detail;
      if (!detail || !detail.tractateId || !detail.dafId || !detail.phrase) return;
      const reqId = detail.requestId || `${detail.tractateId}:${detail.dafId}:${detail.phrase}`;
      if (processedShasFocusIdsRef.current.has(reqId)) return;
      pendingShasFocusRef.current = {
        requestId: reqId,
        tractateId: detail.tractateId,
        dafId: detail.dafId,
        section: detail.section || 'gemara',
        phrase: detail.phrase,
        focusCommentary: Boolean(detail.focusCommentary),
        activatedAt: detail.activatedAt || Date.now(),
      };
      setShasFocusTick((n) => n + 1);
    };

    window.addEventListener('talmud-shas-search-focus', onShasSearchFocus);
    return () => {
      window.removeEventListener('talmud-shas-search-focus', onShasSearchFocus);
    };
  }, []);

  useEffect(() => {
    const req = pendingShasFocusRef.current;
    if (!req || hotspots.length === 0) return;
    if (req.tractateId !== dafData.tractateId || req.dafId !== dafData.dafId) return;
    if (Date.now() - req.activatedAt > 20000) {
      pendingShasFocusRef.current = null;
      return;
    }
    if (processedShasFocusIdsRef.current.has(req.requestId)) {
      pendingShasFocusRef.current = null;
      return;
    }

    const words = req.phrase.trim().split(/\s+/).filter(Boolean);
    const candidateQueries = [req.phrase.trim()];
    if (words.length > 3) candidateQueries.push(words.slice(0, 3).join(' '));
    if (words.length > 2) candidateQueries.push(words.slice(0, 2).join(' '));

    let hits: DafSearchHit[] = [];
    for (const q of candidateQueries) {
      if (q.length < 2) continue;
      hits = searchDaf(hotspots, q);
      if (hits.length > 0) break;
    }

    processedShasFocusIdsRef.current.add(req.requestId);
    pendingShasFocusRef.current = null;
    if (hits.length === 0) return;

    const bestHit =
      hits.find((h) => h.section === req.section) ||
      ((req.section === 'mishnah' || req.section === 'gemara')
        ? hits.find((h) => h.section === 'mishnah' || h.section === 'gemara')
        : undefined) ||
      hits[0];

    if (!bestHit) return;
    jumpToSearchHit(bestHit);

    if (
      req.focusCommentary &&
      (req.section === 'rashi' || req.section === 'tosafot') &&
      bestHit.ids[0]
    ) {
      const commSeg = findCommentarySegmentForHotspot(bestHit.ids[0], hotspots, req.section);
      if (commSeg) {
        setJumpSpotlightSegment(commSeg);
        onChangeFocusedRashiSegment?.({
          segmentId: commSeg.segmentId,
          labelHe: commSeg.labelHe,
        });
      }
    }
  }, [
    hotspots,
    dafData.tractateId,
    dafData.dafId,
    shasFocusTick,
    jumpToSearchHit,
    onChangeFocusedRashiSegment,
  ]);

  // A dibbur-hamatchil destination glows for a few seconds, then fades by itself.
  useEffect(() => {
    if (!blinkingTarget?.key.startsWith('dh:')) return;
    const key = blinkingTarget.key;
    const t = window.setTimeout(() => {
      setBlinkingTarget((cur) => (cur && cur.key === key ? null : cur));
    }, 3200);
    return () => window.clearTimeout(t);
  }, [blinkingTarget]);

  // Detect if the currently selected hotspot(s) represent a Talmudic Daf citation (like (.דף לג) -> Berakhot 33a)
  const activeSelectedDafCitation = useMemo(() => {
    if (!selectedRange || hotspots.length === 0) return null;
    return (
      resolvePdfHotspotDafCitation(
        selectedRange.startIdx,
        hotspots,
        dafData.tractateId,
        tractateNameHe,
        tractateNameKa
      ) ||
      resolvePdfHotspotDafCitation(
        selectedRange.endIdx,
        hotspots,
        dafData.tractateId,
        tractateNameHe,
        tractateNameKa
      )
    );
  }, [selectedRange, hotspots, dafData.tractateId, tractateNameHe, tractateNameKa]);

  // Detect if the currently selected single hotspot is a linked small marker (like (א) -> הגהות הב"ח)
  const activeSelectedMarkerTarget = useMemo(() => {
    if (
      !selectedRange ||
      selectedRange.startIdx !== selectedRange.endIdx ||
      hotspots.length === 0
    ) {
      return null;
    }
    const spot = hotspots[selectedRange.startIdx];
    if (!spot || !spot.isSmallMarker) return null;
    const resolved = resolveMarkerTargetHotspots(spot);
    if (!resolved || resolved.targetHotspots.length === 0) return null;
    const meta = MARGIN_COMM_LABELS[resolved.commType] || {
      he: 'מראה מקום',
      ka: 'მითითებული კომენტარი',
    };
    return {
      spot,
      resolved,
      labelKa: `${meta.ka} (${resolved.key})`,
      labelHe: `${meta.he} (${resolved.key})`,
    };
  }, [selectedRange, hotspots, resolveMarkerTargetHotspots]);

  // Union bounding box in percentage coordinates for the selected word(s)
  const selectedUnionBoxPct = useMemo(() => {
    if (selectedHotspotsSlice.length === 0) return null;
    let minLeft = 100;
    let maxRight = 0;
    let minTop = 100;
    let maxBottom = 0;
    for (const h of selectedHotspotsSlice) {
      minLeft = Math.min(minLeft, h.leftPct);
      maxRight = Math.max(maxRight, h.leftPct + h.widthPct);
      minTop = Math.min(minTop, h.topPct);
      maxBottom = Math.max(maxBottom, h.topPct + h.heightPct);
    }
    return {
      leftPct: minLeft,
      topPct: minTop,
      widthPct: Math.max(1.2, maxRight - minLeft),
      heightPct: Math.max(1.2, maxBottom - minTop),
    };
  }, [selectedHotspotsSlice]);

  // Saved Progress Highlights mapped onto current scan's hotspots
  const highlightOverlayEntries = useMemo(() => {
    if (!enableProgressHighlight || !highlights || highlights.length === 0 || hotspots.length === 0) {
      return [];
    }
    return highlights
      .map((hl) => {
        const range = resolveHighlightRangeIndices(hl, hotspots);
        if (!range) return null;
        const [lo, hi] = range;
        const slice = hotspots
          .slice(lo, hi + 1)
          .filter((h) => !h.isSmallMarker && h.section === hl.section);
        const boxes = mergeSpotsIntoRowBoxes(slice);
        if (boxes.length === 0) return null;
        return { highlight: hl, lo, hi, boxes };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  }, [enableProgressHighlight, highlights, hotspots]);

  const overlappingHighlightIds = useMemo(() => {
    if (!enableProgressHighlight || !selectedRange || highlightOverlayEntries.length === 0) {
      return [];
    }
    const sLo = Math.min(selectedRange.startIdx, selectedRange.endIdx);
    const sHi = Math.max(selectedRange.startIdx, selectedRange.endIdx);
    return highlightOverlayEntries
      .filter((entry) => entry.lo <= sHi && entry.hi >= sLo)
      .map((entry) => entry.highlight.id);
  }, [enableProgressHighlight, selectedRange, highlightOverlayEntries]);

  const saveRangeAsHighlight = useCallback(
    (startIdx: number, endIdx: number, color: PdfHighlightColor = 'amber') => {
      if (!enableProgressHighlight || !onSaveHighlightRange || hotspots.length === 0) return false;
      const lo = Math.max(0, Math.min(startIdx, endIdx));
      const hi = Math.min(hotspots.length - 1, Math.max(startIdx, endIdx));
      const anchorSection = hotspots[startIdx]?.section || hotspots[lo]?.section;
      const slice = hotspots
        .slice(lo, hi + 1)
        .filter((h) => !h.isSmallMarker && (!anchorSection || h.section === anchorSection));
      if (slice.length === 0) return false;
      const firstIdx = hotspots.indexOf(slice[0]);
      const lastIdx = hotspots.indexOf(slice[slice.length - 1]);
      if (firstIdx < 0 || lastIdx < 0) return false;
      onSaveHighlightRange(
        {
          startIdx: firstIdx,
          endIdx: lastIdx,
          startSpotId: slice[0].id,
          endSpotId: slice[slice.length - 1].id,
          section: slice[0].section,
          snippetHe: slice.map((s) => s.word).join(' '),
        },
        color
      );
      return true;
    },
    [enableProgressHighlight, onSaveHighlightRange, hotspots]
  );

  const quickHighlightModeRef = useRef(false);
  quickHighlightModeRef.current = Boolean(enableProgressHighlight && quickHighlightMode);

  const focusedRashiSegment = useMemo(() => {
    if (!enableRashiFocusMode || !focusedRashiSegmentId || hotspots.length === 0) return null;
    const section = focusedRashiSegmentId.startsWith('tosafot-seg-') ? 'tosafot' : 'rashi';
    const segments = segmentCommentaryHotspots(hotspots, section);
    return segments.find((seg) => seg.segmentId === focusedRashiSegmentId) ?? null;
  }, [enableRashiFocusMode, focusedRashiSegmentId, hotspots]);

  const activeSpotlightSegment = jumpSpotlightSegment ?? focusedRashiSegment;

  // Cross-Commentary Highlighting (Requirement 1):
  // Highlights matching places in Rashi, Tosafot, and Margin Commentaries (including הגהות הב"ח, מסורת הש"ס, עין משפט, תורה אור)!
  const relatedCommentaryHotspotIds = useMemo(() => {
    const directSet = new Set<string>();
    const sentenceRelatedSet = new Set<string>();
    if (selectedHotspotsSlice.length === 0) {
      return { directSet, sentenceRelatedSet };
    }

    // If a small index marker ((א), (א, א, 1..9) is selected, immediately highlight its exact target commentary entry!
    if (selectedHotspotsSlice.length === 1 && selectedHotspotsSlice[0].isSmallMarker) {
      const resolved = resolveMarkerTargetHotspots(selectedHotspotsSlice[0]);
      if (resolved) {
        for (const th of resolved.targetHotspots) {
          directSet.add(th.id);
        }
        return { directSet, sentenceRelatedSet };
      }
    }

    const primarySection = selectedHotspotsSlice[0].section;
    const selectedCleanWords = new Set<string>();
    const selectedStems = new Set<string>();

    for (const h of selectedHotspotsSlice) {
      if (h.cleanWord.length >= 2) {
        selectedCleanWords.add(h.cleanWord);
        const stem = stripHebrewPrefix(h.cleanWord);
        if (stem.length >= 3) selectedStems.add(stem);
      }
    }

    const lineRawText =
      selectedHotspotsSlice[0].lineTextHe ||
      selectedHotspotsSlice[0].sentence.hebrewText ||
      '';
    const sentenceSignificantWords = new Set<string>();
    for (const rawTok of lineRawText.split(/\s+/)) {
      const cw = normalizeHebrewWord(rawTok);
      if (cw.length >= 3 && !HEBREW_STOP_WORDS.has(cw)) {
        sentenceSignificantWords.add(cw);
        const stem = stripHebrewPrefix(cw);
        if (stem.length >= 3 && !HEBREW_STOP_WORDS.has(stem)) {
          sentenceSignificantWords.add(stem);
        }
      }
    }

    const otherRowMatchCounts = new Map<string, number>();
    for (const h of hotspots) {
      if (h.section === primarySection || h.section === 'header' || h.isSmallMarker) continue;
      if (selectedHotspotIdsSet.has(h.id)) continue;
      const cw = h.cleanWord;
      const stem = stripHebrewPrefix(cw);
      if (
        selectedCleanWords.has(cw) ||
        (stem.length >= 3 && selectedStems.has(stem))
      ) {
        directSet.add(h.id);
        otherRowMatchCounts.set(h.rowId, (otherRowMatchCounts.get(h.rowId) || 0) + 3);
      } else if (
        cw.length >= 3 &&
        !HEBREW_STOP_WORDS.has(cw) &&
        (sentenceSignificantWords.has(cw) ||
          (stem.length >= 3 && sentenceSignificantWords.has(stem)))
      ) {
        otherRowMatchCounts.set(h.rowId, (otherRowMatchCounts.get(h.rowId) || 0) + 1);
      }
    }

    for (const h of hotspots) {
      if (h.section === primarySection || h.section === 'header' || h.isSmallMarker) continue;
      if (directSet.has(h.id) || selectedHotspotIdsSet.has(h.id)) continue;
      const rowScore = otherRowMatchCounts.get(h.rowId) || 0;
      if (rowScore >= 2) {
        const cw = h.cleanWord;
        const stem = stripHebrewPrefix(cw);
        if (
          cw.length >= 3 &&
          !HEBREW_STOP_WORDS.has(cw) &&
          (sentenceSignificantWords.has(cw) ||
            (stem.length >= 3 && sentenceSignificantWords.has(stem)))
        ) {
          sentenceRelatedSet.add(h.id);
        }
      }
    }

    return { directSet, sentenceRelatedSet };
  }, [selectedHotspotsSlice, hotspots, selectedHotspotIdsSet, resolveMarkerTargetHotspots]);

  // Live screen position tracker for the selected citation union box so CrystalDiamondJumpButton renders via fixed Portal completely independent of Daf zoom
  useEffect(() => {
    if (!selectedUnionBoxPct || typeof window === 'undefined') {
      setSelectedUnionScreenRect(null);
      return;
    }
    let rafId = 0;
    const syncUnionRect = () => {
      const el = multiWordAnchorRef.current;
      if (el) {
        const r = el.getBoundingClientRect();
        setSelectedUnionScreenRect((prev) => {
          const next = {
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            left: Math.round(r.left),
            right: Math.round(r.right),
            width: Math.round(r.width),
            height: Math.round(r.height),
          };
          if (
            prev &&
            prev.top === next.top &&
            prev.left === next.left &&
            prev.width === next.width &&
            prev.height === next.height
          ) {
            return prev;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(syncUnionRect);
    };
    rafId = requestAnimationFrame(syncUnionRect);
    return () => cancelAnimationFrame(rafId);
  }, [selectedUnionBoxPct, activeSelectedDafCitation, activeSelectedMarkerTarget]);

  // Helper to commit a single-word or multi-word selection to parent App state
  const commitSelectionRange = useCallback(
    (startIdx: number, endIdx: number, forceOpenNote = false) => {
      if (hotspots.length === 0) return;
      const minI = Math.max(0, Math.min(startIdx, endIdx));
      const maxI = Math.min(hotspots.length - 1, Math.max(startIdx, endIdx));
      const rawSlice = hotspots.slice(minI, maxI + 1);
      const anchorSection = hotspots[startIdx]?.section;
      const slice =
        rawSlice.length > 1
          ? rawSlice.filter(
              (h) => !h.isSmallMarker && (!anchorSection || h.section === anchorSection)
            )
          : rawSlice;
      if (slice.length === 0) return;

      const combinedWord = slice.map((h) => h.word).join(' ');
      const primaryHotspot = slice[0];
      if (!forceOpenNote && !primaryHotspot.isSmallMarker) {
        if (primaryHotspot.section === 'rashi' || primaryHotspot.section === 'tosafot') {
          markReadingLineAt(primaryHotspot);
        } else if (!autoTranslateLineMode || !stoppedRowId) {
          markReadingLineAt(primaryHotspot);
        }
      }

      let rect: DOMRect | null = null;
      if (pageContainerRef.current) {
        const containerRect = pageContainerRef.current.getBoundingClientRect();
        let minLeft = 100;
        let maxRight = 0;
        let minTop = 100;
        let maxBottom = 0;
        for (const h of slice) {
          minLeft = Math.min(minLeft, h.leftPct);
          maxRight = Math.max(maxRight, h.leftPct + h.widthPct);
          minTop = Math.min(minTop, h.topPct);
          maxBottom = Math.max(maxBottom, h.topPct + h.heightPct);
        }
        const leftPx = containerRect.left + (minLeft / 100) * containerRect.width;
        const topPx = containerRect.top + (minTop / 100) * containerRect.height;
        const widthPx = Math.max(16, ((maxRight - minLeft) / 100) * containerRect.width);
        const heightPx = Math.max(14, ((maxBottom - minTop) / 100) * containerRect.height);
        rect = new DOMRect(leftPx, topPx, widthPx, heightPx);
      }

      if (!rect) return;

      // Build a tight local clause around the selected hotspot(s) within the same section
      // so contextual translation & the popup's context line reflect the exact phrase (not the start of a long Mishnah).
      const contextSection = primaryHotspot.section;
      const contextRadius = 6;
      const beforeWords: string[] = [];
      for (let i = minI - 1; i >= 0 && beforeWords.length < contextRadius; i--) {
        const h = hotspots[i];
        if (!h || h.section !== contextSection) break;
        if (h.isSmallMarker) continue;
        const w = h.word.trim();
        if (w) beforeWords.unshift(w);
      }
      const afterWords: string[] = [];
      for (let i = maxI + 1; i < hotspots.length && afterWords.length < contextRadius; i++) {
        const h = hotspots[i];
        if (!h || h.section !== contextSection) break;
        if (h.isSmallMarker) continue;
        const w = h.word.trim();
        if (w) afterWords.push(w);
      }
      const neighborhoodHe = [...beforeWords, ...slice.map((h) => h.word.trim()).filter(Boolean), ...afterWords]
        .join(' ')
        .trim();

      const combinedSentenceHe =
        autoTranslateLineMode && activeLineTranslationTarget?.hasExtraSelection
          ? activeLineTranslationTarget.hebrewToTranslate
          : slice.length > 2
            ? stripTalmudicReferenceHintsForTranslation(combinedWord) || combinedWord
            : neighborhoodHe || primaryHotspot.lineTextHe || primaryHotspot.sentence.hebrewText;

      const baseFullSentenceHe = (primaryHotspot.sentence.hebrewText || '').trim();
      const baseFullWordCount = baseFullSentenceHe ? baseFullSentenceHe.split(/\s+/).length : 0;
      const hasNarrowerLocalClause =
        Boolean(combinedSentenceHe) &&
        combinedSentenceHe !== baseFullSentenceHe &&
        baseFullWordCount > 14;

      const combinedSentence: TalmudSentence =
        slice.length > 1 ||
        hasNarrowerLocalClause ||
        (autoTranslateLineMode && activeLineTranslationTarget?.hasExtraSelection)
          ? {
              ...primaryHotspot.sentence,
              hebrewText: combinedSentenceHe,
              ...(hasNarrowerLocalClause
                ? {
                    // Clear stale start-of-Mishnah translation so the popup translates the actual local clause
                    translationKa: '',
                    explanationKa: '',
                  }
                : {}),
            }
          : primaryHotspot.sentence;

      onSelectWordOrSentence(combinedWord, combinedSentence, rect);
      if (forceOpenNote && onOpenWordNote) {
        onOpenWordNote();
      }
    },
    [
      hotspots,
      autoTranslateLineMode,
      stoppedRowId,
      activeLineTranslationTarget,
      onSelectWordOrSentence,
      onOpenWordNote,
      markReadingLineAt,
    ]
  );

  // Locate the hotspot index closest to a client (x, y) coordinate within a given section
  const findNearestHotspotIndexAtPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      restrictSection?: VilnaPdfHotspot['section']
    ): number | null => {
      if (!pageContainerRef.current || hotspots.length === 0) return null;
      const rect = pageContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const xPct = ((clientX - rect.left) / rect.width) * 100;
      const yPct = ((clientY - rect.top) / rect.height) * 100;

      let bestIdx: number | null = null;
      let bestDist = Infinity;

      for (let i = 0; i < hotspots.length; i++) {
        const h = hotspots[i];
        if (h.isSmallMarker) continue;
        if (restrictSection && h.section !== restrictSection) continue;
        const cx = h.leftPct + h.widthPct * 0.5;
        const cy = h.topPct + h.heightPct * 0.5;
        const dist = Math.hypot(cx - xPct, (cy - yPct) * 2.4);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      return bestDist < 28 ? bestIdx : null;
    },
    [hotspots]
  );

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        delete document.body.dataset.talmudWordSelecting;
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  // Global pointer move / up listeners when dragging a multi-word copy/paste selection
  useEffect(() => {
    if (!isDraggingSelection) return;

    const handleMove = (clientX: number, clientY: number) => {
      if (dragAnchorIdxRef.current === null) return;
      const anchorHotspot = hotspots[dragAnchorIdxRef.current];
      const hoverIdx = findNearestHotspotIndexAtPoint(
        clientX,
        clientY,
        anchorHotspot?.section
      );
      if (hoverIdx === null) return;

      setSelectedRange((prev) => {
        if (!prev) return { startIdx: dragAnchorIdxRef.current!, endIdx: hoverIdx };
        if (dragModeRef.current === 'start-handle') {
          return { startIdx: hoverIdx, endIdx: prev.endIdx };
        }
        if (dragModeRef.current === 'end-handle') {
          return { startIdx: prev.startIdx, endIdx: hoverIdx };
        }
        return { startIdx: dragAnchorIdxRef.current!, endIdx: hoverIdx };
      });
    };

    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      handleMove(e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      handleMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    const finishDrag = () => {
      setIsDraggingSelection(false);
      dragModeRef.current = 'none';
      if (typeof document !== 'undefined') {
        delete document.body.dataset.talmudWordSelecting;
      }
      setSelectedRange((currentRange) => {
        if (currentRange) {
          if (quickHighlightModeRef.current) {
            saveRangeAsHighlight(currentRange.startIdx, currentRange.endIdx, 'amber');
          }
          setTimeout(() => {
            commitSelectionRange(currentRange.startIdx, currentRange.endIdx, false);
          }, 0);
        }
        return currentRange;
      });
      // Reset suppressNextClickRef after a short delay so a subsequent second tap on the selected range opens the Note window!
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 90);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: false });
    window.addEventListener('mouseup', finishDrag);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', finishDrag);
    window.addEventListener('touchcancel', finishDrag);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', finishDrag);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finishDrag);
      window.removeEventListener('touchcancel', finishDrag);
    };
  }, [isDraggingSelection, hotspots, findNearestHotspotIndexAtPoint, commitSelectionRange, saveRangeAsHighlight]);

  // Global capture-phase touchmove listener: if the user moves their finger to pan/scroll the Daf, cancel word triggers
  useEffect(() => {
    const onGlobalTouchMove = (e: TouchEvent) => {
      if (isDraggingSelection) return;
      if (!pointerDownPosRef.current) return;
      if (e.touches.length !== 1) {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pointerDownPosRef.current = null;
        suppressNextClickRef.current = true;
        return;
      }
      const dist = Math.hypot(
        e.touches[0].clientX - pointerDownPosRef.current.x,
        e.touches[0].clientY - pointerDownPosRef.current.y
      );
      if (dist > 6) {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pointerDownPosRef.current = null;
        suppressNextClickRef.current = true;
      }
    };

    window.addEventListener('touchmove', onGlobalTouchMove, { passive: true, capture: true });
    return () => {
      window.removeEventListener('touchmove', onGlobalTouchMove, {
        capture: true,
      } as EventListenerOptions);
    };
  }, [isDraggingSelection]);

  const handleWordPointerDown = (
    idx: number,
    clientX: number,
    clientY: number,
    _isTouch: boolean
  ) => {
    if (typeof document !== 'undefined' && document.body.dataset.talmudPanning === 'true') {
      return;
    }
    pointerDownPosRef.current = { x: clientX, y: clientY, idx };
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);

    const isInsideAlreadySelected =
      selectedRange !== null &&
      idx >= Math.min(selectedRange.startIdx, selectedRange.endIdx) &&
      idx <= Math.max(selectedRange.startIdx, selectedRange.endIdx);

    // Long-press (~450ms) on any regular word starts copy/paste range selection
    if (!hotspots[idx]?.isSmallMarker) {
      longPressTimerRef.current = setTimeout(() => {
        if (typeof document !== 'undefined' && document.body.dataset.talmudPanning === 'true') {
          return;
        }
        suppressNextClickRef.current = true;
        setShowRangeHandles(true);
        const anchorIdx = isInsideAlreadySelected && selectedRange ? selectedRange.startIdx : idx;
        dragAnchorIdxRef.current = anchorIdx;
        dragModeRef.current = 'range';
        setSelectedRange({ startIdx: anchorIdx, endIdx: idx });
        setIsDraggingSelection(true);
        if (typeof document !== 'undefined') {
          document.body.dataset.talmudWordSelecting = 'true';
        }
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          try {
            navigator.vibrate(30);
          } catch {}
        }
      }, 400);
    }
  };

  const handleWordTouchMove = (e: React.TouchEvent) => {
    if (isDraggingSelection) return;
    if (e.touches.length !== 1 || !pointerDownPosRef.current) {
      clearLongPressTimer();
      suppressNextClickRef.current = true;
      return;
    }
    const dist = Math.hypot(
      e.touches[0].clientX - pointerDownPosRef.current.x,
      e.touches[0].clientY - pointerDownPosRef.current.y
    );
    if (dist > 6) {
      clearLongPressTimer();
      suppressNextClickRef.current = true;
    }
  };

  const handleWordMouseMove = (e: React.MouseEvent, idx: number) => {
    if (
      e.buttons !== 1 ||
      !pointerDownPosRef.current ||
      isDraggingSelection ||
      hotspots[idx]?.isSmallMarker ||
      (typeof document !== 'undefined' &&
        (document.body.dataset.talmudPanning === 'true' ||
          document.querySelector('[data-daf-pan-mode="true"]')))
    ) {
      return;
    }
    const dist = Math.hypot(
      e.clientX - pointerDownPosRef.current.x,
      e.clientY - pointerDownPosRef.current.y
    );
    if (dist > 6) {
      suppressNextClickRef.current = true;
      const startIdx = pointerDownPosRef.current.idx;
      dragAnchorIdxRef.current = startIdx;
      dragModeRef.current = 'range';
      setSelectedRange({ startIdx, endIdx: idx });
      if (startIdx !== idx) {
        setShowRangeHandles(true);
      }
      setIsDraggingSelection(true);
      if (typeof document !== 'undefined') {
        document.body.dataset.talmudWordSelecting = 'true';
      }
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerDownPosRef.current = null;
  };

  const resolveHoverTooltipForHotspot = useCallback(
    (
      h: VilnaPdfHotspot,
      idx: number,
      clientX: number,
      rect: DOMRect
    ): VilnaHoverTooltipData | null => {
      if (!enableHoverTooltips) return null;
      const anchorRect = {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };

      const isGenericKa = (ka?: string) =>
        !ka ||
        /კომენტარი იხილეთ|რაშის კლასიკური განმარტება|თოსაფოთის შედარებითი ანალიზი/.test(ka);

      // 1. Biblical verse citation hover
      const rowSpots = hotspots
        .filter((r) => r.rowId === h.rowId)
        .sort((a, b) => b.leftPct - a.leftPct);
      const bibCite = parseBiblicalCitation(rowSpots.map((s) => s.word).join(' '));
      if (bibCite) {
        const bookIdx = rowSpots.findIndex((s) => s.word.includes(bibCite.bookHe));
        const spotIdx = rowSpots.findIndex((s) => s.id === h.id);
        const citationEndIdx = bookIdx + (bibCite.verse ? 2 : 1);
        if (bookIdx >= 0 && spotIdx >= bookIdx && spotIdx <= citationEndIdx) {
          return {
            id: `hover-bib-${h.id}`,
            sourceSpotId: h.id,
            kind: 'biblical',
            badgeHe: 'פסוק בתנ״ך',
            badgeKa: 'ბიბლიური ფასუკი',
            headingHe: `${bibCite.bookHe} ${bibCite.chapter}${bibCite.verse ? `:${bibCite.verse}` : ''}`,
            textHe: rowSpots.map((s) => s.word).join(' '),
            anchorRect,
            jumpLabelKa: 'გადასვლა',
            onJump: () => tooltipActionsRef.current.openBiblical(idx),
          };
        }
      }

      // 2. Small / marginal reference markers (Ein Mishpat, Masoret HaShas, Torah Or, Bach, Gilyon HaShas, Gra)
      if (h.isSmallMarker || h.marginEntryKey || (h.marginEntryKeys && h.marginEntryKeys.length > 0)) {
        const resolved = resolveMarkerTargetHotspots(h);
        if (resolved && resolved.targetHotspots.length > 0) {
          const meta = MARGIN_COMM_LABELS[resolved.commType] || {
            he: 'מראה מקום',
            ka: 'მითითებული წყარო',
          };
          const orderedTargets = readingOrder(resolved.targetHotspots);
          const textHe = orderedTargets.map((s) => s.word).join(' ').trim();
          const cleanKey = (resolved.key || '').replace(/[()[\]\s.'״"]/g, '').trim();
          const candidateKeys = new Set<string>(
            [cleanKey, ...(h.marginEntryKeys || [])]
              .map((k) => String(k || '').replace(/[()[\]\s.'״"]/g, '').trim())
              .filter(Boolean)
          );
          let matchedKa: string | undefined;
          const marginLists = [
            ...(dafData.masoretHaShas || []),
            ...(dafData.einMishpat || []),
            ...(dafData.torahOr || []),
            ...(dafData.hagahotHaBach || []),
          ];
          for (const item of marginLists) {
            const itemKey = String((item as any).marker || '')
              .replace(/[()[\]\s.'״"]/g, '')
              .trim();
            const kaText = String((item as any).translationKa || (item as any).refKa || '').trim();
            if (itemKey && candidateKeys.has(itemKey) && kaText && /[\u10A0-\u10FF]/.test(kaText)) {
              matchedKa = kaText;
              break;
            }
          }
          const badgeSym = h.word === '$' ? '⦸' : h.word;
          return {
            id: `hover-marker-${h.id}`,
            sourceSpotId: h.id,
            kind: 'margin',
            badgeHe: meta.he,
            badgeKa: meta.ka,
            headingHe: badgeSym && badgeSym !== cleanKey ? `${badgeSym} (${cleanKey})` : badgeSym,
            textHe: textHe || h.lineTextHe || badgeSym,
            textKa: matchedKa,
            anchorRect,
            jumpLabelKa: 'გადასვლა',
            onJump: () => tooltipActionsRef.current.jumpToMarker(h),
          };
        }

        // Structured fallback lookup when scan margin hotspots weren't linked
        const cleanMarkerKeys = Array.from(
          new Set(
            [h.markerKey, h.marginEntryKey, ...(h.marginEntryKeys || []), h.cleanWord]
              .map((k) => String(k || '').replace(/[()[\]\s.'״"]/g, '').trim())
              .filter(Boolean)
          )
        );
        if (cleanMarkerKeys.length > 0) {
          const allStructured: Array<{
            commType: MarginCommentaryType;
            marker?: string;
            refHe?: string;
            noteHe?: string;
            refKa?: string;
            translationKa?: string;
          }> = [
            ...(dafData.einMishpat || []).map((x) => ({ commType: 'ein-mishpat' as const, ...x })),
            ...(dafData.masoretHaShas || []).map((x) => ({ commType: 'masoret' as const, ...x })),
            ...(dafData.torahOr || []).map((x) => ({ commType: 'torah-or' as const, ...x })),
            ...(dafData.hagahotHaBach || []).map((x) => ({ commType: 'bach' as const, ...x })),
          ];
          const found = allStructured.find((x) => {
            const mk = String(x.marker || '')
              .replace(/[()[\]\s.'״"]/g, '')
              .trim();
            return cleanMarkerKeys.includes(mk);
          });
          if (found) {
            const meta = MARGIN_COMM_LABELS[found.commType];
            return {
              id: `hover-marker-struct-${h.id}`,
              sourceSpotId: h.id,
              kind: 'margin',
              badgeHe: meta.he,
              badgeKa: meta.ka,
              headingHe: h.word,
              textHe: found.refHe || found.noteHe || h.word,
              textKa: found.translationKa || found.refKa,
              anchorRect,
              jumpLabelKa: 'გადასვლა',
              onJump: () => tooltipActionsRef.current.jumpToMarker(h),
            };
          }
        }
        if (h.isSmallMarker && h.markerTargetType && MARGIN_COMM_LABELS[h.markerTargetType]) {
          const meta = MARGIN_COMM_LABELS[h.markerTargetType];
          return {
            id: `hover-marker-type-${h.id}`,
            sourceSpotId: h.id,
            kind: 'margin',
            badgeHe: meta.he,
            badgeKa: meta.ka,
            headingHe: h.word === '$' ? '⦸' : h.word,
            textHe: h.lineTextHe || (h.word === '$' ? '⦸' : h.word),
            anchorRect,
            jumpLabelKa: 'გადასვლა',
            onJump: () => tooltipActionsRef.current.jumpToMarker(h),
          };
        }
      }

      // 3. Talmudic Daf citation hover (e.g. "(.דף לג)")
      if (citationHotspotIdsSet.has(h.id)) {
        const cit = resolvePdfHotspotDafCitation(
          idx,
          hotspots,
          dafData.tractateId,
          tractateNameHe,
          tractateNameKa
        );
        if (cit) {
          return {
            id: `hover-cite-${h.id}`,
            sourceSpotId: h.id,
            kind: 'citation',
            badgeHe: 'מראה מקום בש״ס',
            badgeKa: 'ციტატა თალმუდში',
            headingHe: cit.citeHe,
            textHe: cit.contextSnippetHe || h.lineTextHe || cit.citeHe,
            anchorRect,
            jumpLabelKa: 'გადასვლა',
            onJump: () => tooltipActionsRef.current.openCitation(idx),
          };
        }
      }

      // 4. Rashi & Tosafot Dibbur Hamatchil hover (in Gemara/Mishnah OR commentary text)
      const role = dibburLinks.roles.get(h.id);
      if (role && !h.isSmallMarker && !citationHotspotIdsSet.has(h.id)) {
        let side: 'rashi' | 'tosafot' | 'hachiGarsinan' | undefined;
        if (role.splitWord && rect) {
          side = splitSideAt(clientX, rect);
        } else {
          side = role.rashi
            ? 'rashi'
            : role.tosafot
              ? 'tosafot'
              : role.hachiGarsinan
                ? 'hachiGarsinan'
                : undefined;
        }
        const key = side ? role[side] : undefined;
        const link = key ? dibburLinks.byKey.get(key) : undefined;
        if (link) {
          const fromMain = h.section === 'gemara' || h.section === 'mishnah';
          const isRashi = link.commentator === 'rashi';
          const musafOverlap =
            fromMain && isRashi
              ? link.mainIds.map((mid) => musafRashiLinks.byMainSpotId.get(mid)).find(Boolean)
              : undefined;
          const ids = new Set(fromMain ? link.dhIds : link.mainIds);
          const targets = hotspots.filter((x) => ids.has(x.id));
          if (targets.length > 0) {
            const focusTargets = pickDhFocusTargets(targets, fromMain);
            const dhSpots = hotspots.filter((x) => link.dhIds.includes(x.id));
            const dhText = readingOrder(dhSpots)
              .map((x) => x.word)
              .join(' ')
              .trim();
            const commSeg = fromMain
              ? findCommentarySegmentForHotspot(
                  focusTargets[0]?.id || link.dhIds[0],
                  hotspots,
                  link.commentator
                )
              : null;
            const segSpots = fromMain
              ? commSeg
                ? hotspots.filter((x) => commSeg.spotIds.has(x.id))
                : targets
              : targets.filter((t) => !t.isSmallMarker);
            const orderedText = readingOrder(segSpots)
              .map((s) => s.word)
              .join(' ')
              .trim();

            const matchList = fromMain
              ? isRashi
                ? effectiveRashi
                : effectiveTosafot
              : [...effectiveGemara, ...effectiveMishnah];
            const tokenize = (s: string) =>
              (s || '')
                .replace(/[\u0591-\u05C7"״׳'.:,()[\]]/g, ' ')
                .split(/\s+/)
                .map((w) => normalizeHebrewWord(w))
                .filter((w) => w.length >= 2);
            const needle = tokenize(fromMain ? dhText || orderedText : orderedText).slice(0, 6);
            let matchedKa: string | undefined;
            if (needle.length > 0 && matchList.length > 0) {
              let bestRatio = 0;
              let bestSent: TalmudSentence | null = null;
              for (const item of matchList) {
                const hay = new Set(
                  tokenize(`${item.dibburHamatchil || ''} ${item.hebrewText || item.translationHe || ''}`)
                );
                let hits = 0;
                for (const tok of needle) {
                  if (hay.has(tok)) hits++;
                }
                const ratio = hits / needle.length;
                if (hits >= Math.min(2, needle.length) && ratio > bestRatio) {
                  bestRatio = ratio;
                  bestSent = item;
                }
              }
              if (bestSent && !isGenericKa(bestSent.translationKa)) {
                matchedKa = bestSent.translationKa;
              }
            }

            return {
              id: `hover-dh-${link.key}-${h.id}`,
              sourceSpotId: h.id,
              kind: fromMain ? (isRashi ? 'rashi' : 'tosafot') : 'gemara',
              badgeHe: fromMain ? (isRashi ? 'רש״י' : 'תוספות') : 'גמרא',
              badgeKa: fromMain
                ? isRashi
                  ? 'რაში'
                  : 'თოსაფოთი'
                : isRashi
                  ? 'გემარა (რაშის წყარო)'
                  : 'გემარა (თოსაფოთის წყარო)',
              headingHe: dhText || commSeg?.labelHe || undefined,
              textHe: orderedText || dhText,
              textKa: matchedKa,
              anchorRect,
              jumpLabelKa: 'გადასვლა',
              onJump: () => tooltipActionsRef.current.jumpToDibbur(h, clientX, rect),
              secondaryJumpLabelKa: musafOverlap ? 'מוסף רש״י' : undefined,
              onJumpSecondary: musafOverlap
                ? () => tooltipActionsRef.current.jumpToMusaf(musafOverlap, true)
                : undefined,
            };
          }
        }
      }

      // 5. Musaf Rashi hover (when a Gemara quote has Musaf Rashi without regular Rashi, or hovering Musaf Rashi margin note)
      const isMain = h.section === 'gemara' || h.section === 'mishnah';
      const musafLink = isMain
        ? musafRashiLinks.musafOnlyMainIds.has(h.id)
          ? musafRashiLinks.byMainSpotId.get(h.id)
          : undefined
        : musafRashiLinks.byCommSpotId.get(h.id) ||
          (musafRashiHeadingIds.has(h.id) && musafRashiLinks.links[0]?.mainSpots.length
            ? musafRashiLinks.links[0]
            : undefined);
      if (musafLink) {
        const displaySpots = isMain
          ? musafLink.entrySpots
          : musafLink.mainSpots.length > 0
            ? musafLink.mainSpots
            : musafLink.dhSpots;
        const textHe = readingOrder(displaySpots)
          .map((s) => s.word)
          .join(' ')
          .trim();
        return {
          id: `hover-musaf-${musafLink.key}-${h.id}`,
          sourceSpotId: h.id,
          kind: isMain ? 'musaf-rashi' : 'gemara',
          badgeHe: isMain ? 'מוסף רש״י' : 'גמרא',
          badgeKa: isMain ? 'მუსაფ რაში' : 'გემარა (მუსაფ რაში)',
          headingHe: musafLink.dhTextHe || undefined,
          textHe: textHe || musafLink.entryTextHe || musafLink.dhTextHe,
          anchorRect,
          jumpLabelKa: 'გადასვლა',
          onJump: () => tooltipActionsRef.current.jumpToMusaf(musafLink, isMain),
        };
      }

      return null;
    },
    [
      enableHoverTooltips,
      hotspots,
      resolveMarkerTargetHotspots,
      dafData,
      citationHotspotIdsSet,
      tractateNameHe,
      tractateNameKa,
      dibburLinks,
      musafRashiLinks,
      musafRashiHeadingIds,
      effectiveRashi,
      effectiveTosafot,
      effectiveGemara,
      effectiveMishnah,
    ]
  );

  const isSpotTooltipEligible = useCallback(
    (spot: VilnaPdfHotspot | undefined, idx: number): boolean => {
      if (!spot) return false;
      if (
        spot.isSmallMarker ||
        spot.marginEntryKey ||
        (spot.marginEntryKeys && spot.marginEntryKeys.length > 0) ||
        citationHotspotIdsSet.has(spot.id)
      ) {
        return true;
      }
      const role = dibburLinks.roles.get(spot.id);
      if (role && (role.rashi || role.tosafot || role.hachiGarsinan)) return true;
      if (
        musafRashiLinks.musafOnlyMainIds.has(spot.id) ||
        musafRashiLinks.byCommSpotId.has(spot.id) ||
        musafRashiHeadingIds.has(spot.id)
      ) {
        return true;
      }
      const rowWords = hotspots
        .filter((r) => r.rowId === spot.rowId)
        .sort((a, b) => b.leftPct - a.leftPct)
        .map((r) => r.word)
        .join(' ');
      if (parseBiblicalCitation(rowWords)) return true;
      return false;
    },
    [citationHotspotIdsSet, dibburLinks, musafRashiLinks, musafRashiHeadingIds, hotspots]
  );

  const handleWordMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLElement>, idx: number) => {
      if (!enableHoverTooltips) return;
      if (Date.now() - lastMarkerTouchRef.current < 800) return;
      if (isDraggingSelection) return;
      if (
        typeof document !== 'undefined' &&
        (document.body.dataset.talmudPanning === 'true' ||
          document.body.dataset.talmudWordSelecting === 'true')
      ) {
        return;
      }
      const spot = hotspots[idx];
      if (!spot || !isSpotTooltipEligible(spot, idx)) {
        if (hoverEnterTimerRef.current) {
          clearTimeout(hoverEnterTimerRef.current);
          hoverEnterTimerRef.current = null;
        }
        hoverSpotIdRef.current = null;
        if (!hoverLeaveTimerRef.current) {
          hoverLeaveTimerRef.current = setTimeout(() => {
            setHoverTooltip(null);
            hoverLeaveTimerRef.current = null;
          }, 360);
        }
        return;
      }
      if (hoverLeaveTimerRef.current) {
        clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      if (hoverEnterTimerRef.current) {
        clearTimeout(hoverEnterTimerRef.current);
      }
      hoverSpotIdRef.current = spot.id;
      const clientX = e.clientX;
      const rect = e.currentTarget.getBoundingClientRect();
      const isDhLike = Boolean(
        dibburLinks.roles.get(spot.id) ||
          musafRashiLinks.musafOnlyMainIds.has(spot.id) ||
          musafRashiLinks.byCommSpotId.has(spot.id)
      );
      const dwellMs = isDhLike ? 760 : 620;
      hoverEnterTimerRef.current = setTimeout(() => {
        if (hoverSpotIdRef.current !== spot.id) return;
        const liveEl = document.getElementById(`pdf-hotspot-${spot.id}`);
        const liveRect =
          liveEl instanceof HTMLElement ? liveEl.getBoundingClientRect() : rect;
        const resolved = resolveHoverTooltipForHotspot(spot, idx, clientX, liveRect);
        setHoverTooltip(resolved);
      }, dwellMs);
    },
    [
      enableHoverTooltips,
      isDraggingSelection,
      hotspots,
      isSpotTooltipEligible,
      dibburLinks,
      musafRashiLinks,
      resolveHoverTooltipForHotspot,
    ]
  );

  const handleWordMouseLeave = useCallback(() => {
    if (hoverEnterTimerRef.current) {
      clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    hoverSpotIdRef.current = null;
    if (hoverLeaveTimerRef.current) {
      clearTimeout(hoverLeaveTimerRef.current);
    }
    hoverLeaveTimerRef.current = setTimeout(() => {
      setHoverTooltip(null);
    }, 360);
  }, []);

  // Trigger jump + continuous blinking on the target commentary spot for a small index marker ((א), (א, א, 1..9)
  const triggerJumpAndBlinkForMarker = useCallback(
    (
      markerHotspot: VilnaPdfHotspot,
      bypassInPlacePopup = false,
      anchorRectOverride?: DOMRect | null
    ): boolean => {
      const resolved = resolveMarkerTargetHotspots(markerHotspot);
      if (!resolved || resolved.targetHotspots.length === 0) return false;

      let minLeft = 100;
      let maxRight = 0;
      let minTop = 100;
      let maxBottom = 0;
      const ids = new Set<string>();

      for (const th of resolved.targetHotspots) {
        ids.add(th.id);
        minLeft = Math.min(minLeft, th.leftPct);
        maxRight = Math.max(maxRight, th.leftPct + th.widthPct);
        minTop = Math.min(minTop, th.topPct);
        maxBottom = Math.max(maxBottom, th.topPct + th.heightPct);
      }

      const padX = 0.6;
      const padY = 0.45;
      const boxLeft = Math.max(0.2, minLeft - padX);
      const boxTop = Math.max(0.2, minTop - padY);
      const rawWidth = Math.max(2.2, maxRight - minLeft + padX * 2);
      const rawHeight = Math.max(1.8, maxBottom - minTop + padY * 2);

      // HARD SAFEGUARD: Margin commentary target box must NEVER span the whole page!
      // Limit margin note width to 18.0% and height to 8.5% so the whole screen never flashes!
      const isTargetInMargin = resolved.targetHotspots[0]?.section === 'margin';
      const boxWidth = Math.min(isTargetInMargin ? 18.0 : 45.0, Math.min(99 - boxLeft, rawWidth));
      const boxHeight = Math.min(isTargetInMargin ? 8.5 : 18.0, Math.min(99 - boxTop, rawHeight));

      const meta = MARGIN_COMM_LABELS[resolved.commType] || {
        he: 'מראה מקום',
        ka: 'მითითებული კომენტარი',
      };

      const orderedTargetWords = readingOrder(resolved.targetHotspots)
        .map((s) => s.word)
        .join(' ')
        .trim();

      const buildMarginSefariaRequest = (): DafSefariaDrawerRequest => {
        const dafRef = buildTalmudSefariaRef(dafData.tractateId, dafData.dafId);
        const bibCite = parseBiblicalCitation(orderedTargetWords);
        if (bibCite) {
          return {
            ref: bibCite.verse
              ? `${bibCite.book} ${bibCite.chapter}:${bibCite.verse}`
              : `${bibCite.book} ${bibCite.chapter}`,
            titleHe: `${bibCite.bookHe} ${bibCite.chapter}${bibCite.verse ? `:${bibCite.verse}` : ''}`,
            sourceKindLabelKa: `${meta.ka} · ფასუკი`,
            contextSnippetHe: bibCite.quote || orderedTargetWords,
            commentaryFilter: 'Commentary',
          };
        }

        // Check if margin targets (e.g. Masoret HaShas / Gilyon HaShas) cite another Bavli daf
        for (const th of resolved.targetHotspots) {
          const thIdx = hotspots.findIndex((x) => x.id === th.id);
          if (thIdx < 0) continue;
          const cite = resolvePdfHotspotDafCitation(
            thIdx,
            hotspots,
            dafData.tractateId,
            tractateNameHe,
            tractateNameKa
          );
          if (
            cite &&
            (cite.tractateId.toLowerCase() !== dafData.tractateId.toLowerCase() ||
              cite.dafId.toLowerCase() !== dafData.dafId.toLowerCase())
          ) {
            return {
              ref: buildTalmudSefariaRef(cite.tractateId, cite.dafId),
              titleHe: cite.citeHe,
              sourceKindLabelKa: `${meta.ka} · ციტირებული დაფი`,
              contextSnippetHe: cite.contextSnippetHe || orderedTargetWords,
              commentaryFilter: 'all',
              vilnaJump: onNavigateToCitation
                ? {
                    tractateId: cite.tractateId,
                    dafId: cite.dafId,
                    citeHe: cite.citeHe,
                    onJumpVilna: () =>
                      onNavigateToCitation(cite.tractateId, cite.dafId, cite.citeHe, {
                        fromPdfRowId: markerHotspot.rowId,
                        sourceLabelKa: `${tractateNameKa} ${dafData.dafId} • ${meta.ka}`,
                        sourceLabelHe: cite.citeHe,
                        contextSnippetHe: cite.contextSnippetHe,
                      }),
                  }
                : undefined,
            };
          }
        }

        const filterHint: DafSefariaDrawerRequest['commentaryFilter'] =
          resolved.commType === 'ein-mishpat'
            ? 'Halakhah'
            : resolved.commType === 'masoret'
              ? 'Talmud'
              : resolved.commType === 'torah-or'
                ? 'Tanakh'
                : 'Commentary';
        return {
          ref: dafRef,
          titleHe: `${meta.he} · ${orderedTargetWords.slice(0, 36)}`,
          sourceKindLabelKa: `კიდის წყარო · ${meta.ka}`,
          contextSnippetHe: markerHotspot.lineTextHe || orderedTargetWords,
          commentaryFilter: filterHint,
        };
      };

      const marginSefariaReq = buildMarginSefariaRequest();

      // Second tap on an already-blinking margin entry opens its Sefaria drawer directly
      if (
        markerHotspot.section === 'margin' &&
        blinkingTarget?.hotspotIds.has(markerHotspot.id) &&
        !isEmbeddedInNoteWindow
      ) {
        dispatchOpenDafSefariaDrawer(marginSefariaReq);
        return true;
      }

      // Requirement 3: When in-place commentary popup mode is active, open anchored popover beside the marker instead of jumping away
      if (
        enableInPlaceCommentaryPopup &&
        !bypassInPlacePopup &&
        !isEmbeddedInNoteWindow
      ) {
        const orderedTargets = readingOrder(resolved.targetHotspots);
        const hebrewText = orderedTargets.map((s) => s.word).join(' ').trim();
        const hlBoxes = mergeSpotsIntoRowBoxes(orderedTargets).map((b) => ({
          leftPct: b.leftPct,
          topPct: b.topPct,
          widthPct: b.widthPct,
          heightPct: b.heightPct,
        }));

        const cleanKey = (resolved.key || '').replace(/[()[\]\s.'״"]/g, '').trim();
        let initialKa: string | undefined;
        const marginLists = [
          ...(dafData.masoretHaShas || []),
          ...(dafData.einMishpat || []),
          ...(dafData.torahOr || []),
          ...(dafData.hagahotHaBach || []),
        ];
        for (const item of marginLists) {
          const itemKey = String((item as any).marker || '')
            .replace(/[()[\]\s.'״"]/g, '')
            .trim();
          const kaText = String((item as any).translationKa || (item as any).refKa || '').trim();
          if (itemKey && cleanKey && itemKey === cleanKey && kaText && /[\u10A0-\u10FF]/.test(kaText)) {
            initialKa = kaText;
            break;
          }
        }
        if (!initialKa) {
          const sentKa = orderedTargets[0]?.sentence?.translationKa;
          if (
            sentKa &&
            /[\u10A0-\u10FF]/.test(sentKa) &&
            !/კომენტარი იხილეთ/.test(sentKa) &&
            orderedTargets[0]?.sentence?.id?.startsWith('margin-')
          ) {
            initialKa = sentKa;
          }
        }

        const cLeft = Math.max(0, boxLeft - 1.6);
        const cTop = Math.max(0, boxTop - 1.2);
        const cRight = Math.min(100, boxLeft + boxWidth + 1.6);
        const cBottom = Math.min(100, boxTop + boxHeight + 1.4);

        const domEl = pageContainerRef.current?.querySelector(
          `[id="pdf-hotspot-${markerHotspot.id}"]`
        );
        const liveRect =
          anchorRectOverride ||
          (domEl instanceof HTMLElement ? domEl.getBoundingClientRect() : null);
        const anchorRect = liveRect
          ? {
              left: liveRect.left,
              top: liveRect.top,
              right: liveRect.right,
              bottom: liveRect.bottom,
              width: liveRect.width,
              height: liveRect.height,
            }
          : {
              left: typeof window !== 'undefined' ? window.innerWidth * 0.45 : 160,
              top: typeof window !== 'undefined' ? window.innerHeight * 0.35 : 220,
              right: typeof window !== 'undefined' ? window.innerWidth * 0.55 : 210,
              bottom: typeof window !== 'undefined' ? window.innerHeight * 0.39 : 244,
              width: 50,
              height: 24,
            };

        setSelectedRange(null);
        setShowRangeHandles(false);
        setInPlacePopup({
          id: `marker:${resolved.commType}:${resolved.key}:${markerHotspot.id}:${Date.now()}`,
          kind: 'margin',
          sectionType: 'meforshim',
          titleHe: meta.he,
          titleKa: meta.ka,
          markerBadge: markerHotspot.word === '$' ? '⦸' : markerHotspot.word,
          hebrewText,
          initialTranslationKa: initialKa,
          cropBoxPct: {
            left: cLeft,
            top: cTop,
            width: Math.max(12, cRight - cLeft),
            height: Math.max(8, cBottom - cTop),
          },
          highlightBoxesPct: hlBoxes,
          anchorRect,
          onJumpToLocation: () => {
            triggerJumpAndBlinkForMarker(markerHotspot, true, anchorRectOverride);
          },
          onOpenSefaria: () => {
            dispatchOpenDafSefariaDrawer(marginSefariaReq);
          },
        });
        return true;
      }

      const secLabelKa =
        markerHotspot.section === 'tosafot'
          ? 'თოსაფოთი'
          : markerHotspot.section === 'rashi'
            ? 'რაში'
            : markerHotspot.section === 'margin'
              ? 'კიდის კომენტარი'
              : 'გემარა';

      // Save internal PDF return point so the user can return to the exact spot they came from!
      setInternalPdfReturnPoint({
        rowId: markerHotspot.rowId,
        selectedRange: selectedRange,
        hotspotId: markerHotspot.id,
        leftPct: markerHotspot.leftPct,
        topPct: markerHotspot.topPct,
        widthPct: markerHotspot.widthPct,
        heightPct: markerHotspot.heightPct,
        windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
        labelKa: `${secLabelKa} (${markerHotspot.word})`,
        labelHe: markerHotspot.word,
      });

      setBlinkingTarget({
        key: `${resolved.commType}:${resolved.key}:${Date.now()}`,
        labelHe: `${meta.he} (${resolved.key})`,
        labelKa: `${meta.ka} (${resolved.key})`,
        originMarker: `${meta.he} · ${markerHotspot.word === '$' ? '⦸' : markerHotspot.word}`,
        leftPct: boxLeft,
        topPct: boxTop,
        widthPct: boxWidth,
        heightPct: boxHeight,
        hotspotIds: ids,
        activatedAt: Date.now(),
        sefariaRequest: marginSefariaReq,
      });

      const centerOx = boxLeft + boxWidth * 0.5;
      const centerOy = boxTop + boxHeight * 0.5;

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('talmud-focus-target-pct', {
            detail: { ox: centerOx, oy: centerOy, targetScale: 1.45, scrollHandled: true },
          })
        );
      }

      const targetHotspot = resolved.targetHotspots[0];
      const targetSentenceId =
        targetHotspot?.targetSentenceId ||
        resolved.targetSentenceId ||
        targetHotspot?.sentence?.id;

      if (typeof window !== 'undefined' && targetSentenceId) {
        window.dispatchEvent(
          new CustomEvent('talmud-jump-to-sentence', {
            detail: {
              sentenceId: targetSentenceId,
              targetHotspotId: targetHotspot?.id,
              refKey: resolved.key,
              commType: resolved.commType,
              labelKa: meta.ka,
              scrollHandled: true,
            },
          })
        );
      }

      // Scroll to the real target element (measured live, so zoom transforms and
      // nested scroll containers are accounted for). Falls back to the page box.
      requestAnimationFrame(() => {
        const page = pageContainerRef.current;
        const targetEl = page?.querySelector('[data-marker-navigation-target]') ||
          (targetHotspot && page?.querySelector(`[id="pdf-hotspot-${targetHotspot.id}"]`));
        if (targetEl instanceof HTMLElement) scrollToTarget(targetEl);
      });

      return true;
    },
    [
      resolveMarkerTargetHotspots,
      selectedRange,
      enableInPlaceCommentaryPopup,
      isEmbeddedInNoteWindow,
      blinkingTarget,
      hotspots,
      dafData.tractateId,
      dafData.dafId,
      dafData.masoretHaShas,
      dafData.einMishpat,
      dafData.torahOr,
      dafData.hagahotHaBach,
      tractateNameHe,
      tractateNameKa,
      onNavigateToCitation,
    ]
  );

  // Requirement: Direct focus on connected text on the same Daf when a blue citation link is tapped (without opening any window or note popup!)
  const triggerFocusForSameDafCitation = useCallback(
    (
      citation: NonNullable<ReturnType<typeof resolvePdfHotspotDafCitation>>,
      clickedHotspot: VilnaPdfHotspot
    ): boolean => {
      const citationNoiseWords = new Set([
        'דף',
        'בדף',
        'מדף',
        'לדף',
        'ודף',
        'פרק',
        'בפרק',
        'מסכת',
        'במסכת',
        'שם',
        'וכו',
        'כו',
        'עא',
        'עב',
        'לקמן',
        'לעיל',
        'פירש',
        'רשי',
        'תוספות',
        'בתוספות',
        normalizeHebrewWord(tractateNameHe),
      ]);

      const rawQuery = (citation.contextSnippetHe || citation.citeHe || '')
        .replace(/[\u0591-\u05C7]/g, '')
        .split(/\s+/)
        .map((w) => normalizeHebrewWord(w))
        .filter((w) => w.length >= 2);

      const meaningfulTokens = rawQuery.filter(
        (w) => !citationNoiseWords.has(w) && !parsePdfHebrewDafToken(w)
      );
      const searchTokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawQuery;

      // Find matching line in PDF
      let targetLine: PdfDafLine | null = null;
      let bestScore = 0;

      for (const line of pdfLines) {
        if (line.section === 'header' || line.section === 'margin') continue;
        const linePlain = normalizeHebrewWord(
          `${line.lineTextHe} ${line.sentence.dibburHamatchil || ''} ${
            line.sentence.hebrewText || ''
          }`
        );
        let score = 0;
        for (const tok of searchTokens) {
          if (linePlain.includes(tok)) score += 3;
          const stem = stripHebrewPrefix(tok);
          if (stem.length >= 3 && linePlain.includes(stem)) score += 2;
        }
        if (score > 0 && (line.section === 'gemara' || line.section === 'mishnah')) {
          score += 0.5;
        }
        if (score > bestScore) {
          bestScore = score;
          targetLine = line;
        }
      }

      if (!targetLine) {
        targetLine =
          pdfLines.find((l) => l.section === 'gemara') ||
          pdfLines.find((l) => l.section === 'mishnah') ||
          pdfLines[0] ||
          null;
      }

      if (!targetLine) return false;

      updateStoppedRow(targetLine.rowId);

      const rowHotspots = hotspots.filter((h) => h.rowId === targetLine!.rowId);
      const matchedRowSpots =
        searchTokens.length > 0
          ? rowHotspots.filter((h) =>
              searchTokens.some(
                (tok) =>
                  h.cleanWord === tok ||
                  h.cleanWord.includes(tok) ||
                  tok.includes(h.cleanWord) ||
                  (stripHebrewPrefix(tok).length >= 3 &&
                    h.cleanWord.includes(stripHebrewPrefix(tok)))
              )
            )
          : [];

      const focusSpots = matchedRowSpots.length >= 1 ? matchedRowSpots : rowHotspots;
      const ids = new Set<string>(focusSpots.map((h) => h.id));

      let minLeft = 100;
      let maxRight = 0;
      let minTop = 100;
      let maxBottom = 0;
      for (const h of focusSpots) {
        minLeft = Math.min(minLeft, h.leftPct);
        maxRight = Math.max(maxRight, h.leftPct + h.widthPct);
        minTop = Math.min(minTop, h.topPct);
        maxBottom = Math.max(maxBottom, h.topPct + h.heightPct);
      }

      const padX = 0.6;
      const padY = 0.45;
      const boxLeft = Math.max(0.2, minLeft - padX);
      const boxTop = Math.max(0.2, minTop - padY);
      const boxWidth = Math.min(99 - boxLeft, Math.max(2.2, maxRight - minLeft + padX * 2));
      const boxHeight = Math.min(99 - boxTop, Math.max(1.8, maxBottom - minTop + padY * 2));

      setInternalPdfReturnPoint({
        rowId: clickedHotspot.rowId,
        selectedRange: null,
        hotspotId: clickedHotspot.id,
        leftPct: clickedHotspot.leftPct,
        topPct: clickedHotspot.topPct,
        widthPct: clickedHotspot.widthPct,
        heightPct: clickedHotspot.heightPct,
        windowScrollY: typeof window !== 'undefined' ? window.scrollY : 0,
        labelKa: `${tractateNameKa} ${dafData.dafId}`,
        labelHe: citation.citeHe,
      });

      setBlinkingTarget({
        key: `same-daf-cite:${citation.citeHe}:${Date.now()}`,
        labelHe: citation.citeHe,
        labelKa: `${tractateNameKa} ${dafData.dafId}`,
        leftPct: boxLeft,
        topPct: boxTop,
        widthPct: boxWidth,
        heightPct: boxHeight,
        hotspotIds: ids,
        activatedAt: Date.now(),
      });

      const centerOx = boxLeft + boxWidth * 0.5;
      const centerOy = boxTop + boxHeight * 0.5;

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('talmud-focus-target-pct', {
            detail: { ox: centerOx, oy: centerOy, targetScale: 1.45 },
          })
        );
      }

      const scrollToCitationTarget = () => {
        const folio = document.getElementById('talmud-daf-folio-anchor');
        if (pageContainerRef.current) {
          const pRect = pageContainerRef.current.getBoundingClientRect();
          const targetY = (centerOy / 100) * pRect.height;
          if (folio && folio.contains(pageContainerRef.current)) {
            const fRect = folio.getBoundingClientRect();
            const targetTop =
              folio.scrollTop + (pRect.top - fRect.top) + targetY - folio.clientHeight * 0.40;
            folio.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
          } else if (typeof window !== 'undefined') {
            const targetDocY =
              window.scrollY + pRect.top + targetY - window.innerHeight * 0.40;
            window.scrollTo({ top: Math.max(0, targetDocY), behavior: 'smooth' });
          }
        } else if (folio && folio.scrollHeight > folio.clientHeight + 10) {
          const targetTop = (centerOy / 100) * folio.scrollHeight - folio.clientHeight * 0.40;
          folio.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
      };

      setTimeout(scrollToCitationTarget, 40);
      setTimeout(scrollToCitationTarget, 160);

      return true;
    },
    [pdfLines, hotspots, tractateNameHe, tractateNameKa, dafData.dafId, updateStoppedRow]
  );

  const openBiblicalCitation = (idx: number): boolean => {
    const spot = hotspots[idx];
    if (!spot) return false;
    const row = hotspots.filter(h => h.rowId === spot.rowId).sort((a,b) => b.leftPct - a.leftPct);
    const citation = parseBiblicalCitation(row.map(h => h.word).join(' '));
    if (!citation) return false;
    // Only the printed citation is a link, not every word in its quotation row.
    const bookIdx = row.findIndex(h => h.word.includes(citation.bookHe));
    const spotIdx = row.findIndex(h => h.id === spot.id);
    const citationEndIdx = bookIdx + (citation.verse ? 2 : 1);
    if (bookIdx < 0 || spotIdx < bookIdx || spotIdx > citationEndIdx) return false;
    setSelectedRange(null); setShowRangeHandles(false);
    setJumpSpotlightSegment(null);
    setBiblicalCitation(citation);
    return true;
  };

  const triggerBlueDafCitation = (
    detectedCitation: NonNullable<ReturnType<typeof resolvePdfHotspotDafCitation>>,
    clickedHotspot: VilnaPdfHotspot,
    targetRectOverride?: DOMRect | null
  ): boolean => {
    const isCitationOnSameDaf =
      (!detectedCitation.tractateId ||
        detectedCitation.tractateId.toLowerCase() === dafData.tractateId.toLowerCase()) &&
      (!detectedCitation.dafId ||
        detectedCitation.dafId.toLowerCase() === dafData.dafId.toLowerCase());

    if (isCitationOnSameDaf) {
      setSelectedRange(null);
      setShowRangeHandles(false);
      return triggerFocusForSameDafCitation(detectedCitation, clickedHotspot);
    }

    const secLabelKa =
      clickedHotspot.section === 'tosafot'
        ? 'თოსაფოთი'
        : clickedHotspot.section === 'rashi'
          ? 'რაში'
          : clickedHotspot.section === 'margin'
            ? 'კიდის კომენტარი'
            : 'გემარა';
    const targetRect =
      targetRectOverride ||
      multiWordAnchorRef.current?.getBoundingClientRect() ||
      pageContainerRef.current
        ?.querySelector(`[id="pdf-hotspot-${clickedHotspot.id}"]`)
        ?.getBoundingClientRect();

    const triggerVilnaJump = onNavigateToCitation
      ? () =>
          onNavigateToCitation(
            detectedCitation.tractateId,
            detectedCitation.dafId,
            detectedCitation.citeHe,
            {
              fromPdfRowId: clickedHotspot.rowId,
              fromPdfSelectedRange: {
                startIdx: detectedCitation.startIdx,
                endIdx: detectedCitation.endIdx,
              },
              sourceLabelKa: `${tractateNameKa} ${dafData.dafId} • ${secLabelKa}`,
              sourceLabelHe: detectedCitation.citeHe,
              contextSnippetHe: detectedCitation.contextSnippetHe,
              anchorRect: targetRect
                ? {
                    top: targetRect.top,
                    bottom: targetRect.bottom,
                    left: targetRect.left,
                    right: targetRect.right,
                    width: targetRect.width,
                    height: targetRect.height,
                  }
                : null,
            }
          )
      : undefined;

    setSelectedRange(null);
    setShowRangeHandles(false);

    if (triggerVilnaJump) {
      triggerVilnaJump();
      return true;
    }

    if (!isEmbeddedInNoteWindow) {
      dispatchOpenDafSefariaDrawer({
        ref: buildTalmudSefariaRef(detectedCitation.tractateId, detectedCitation.dafId),
        titleHe: detectedCitation.citeHe,
        sourceKindLabelKa: `${secLabelKa} · შიდა ციტატა`,
        contextSnippetHe: detectedCitation.contextSnippetHe,
        commentaryFilter: 'all',
      });
      return true;
    }
    return false;
  };

  tooltipActionsRef.current = {
    jumpToMarker: (markerSpot) => {
      triggerJumpAndBlinkForMarker(markerSpot, true);
    },
    jumpToDibbur: (dhSpot, cx, r) => {
      jumpToDibbur(dhSpot, cx, r, { bypassInPlacePopup: true });
    },
    jumpToMusaf: (ml, fromMainFlag) => {
      jumpToMusafRashi(ml, fromMainFlag);
    },
    openCitation: (citeIdx) => {
      const targetSpot = hotspots[citeIdx];
      if (!targetSpot) return;
      const detectedCitation = resolvePdfHotspotDafCitation(
        citeIdx,
        hotspots,
        dafData.tractateId,
        tractateNameHe,
        tractateNameKa
      );
      if (detectedCitation) {
        triggerBlueDafCitation(detectedCitation, targetSpot);
      }
    },
    openBiblical: (bibIdx) => {
      openBiblicalCitation(bibIdx);
    },
  };

  const handleWordClick = (e: React.MouseEvent<HTMLElement>, idx: number) => {
    e.stopPropagation();
    clearLongPressTimer();

    const candidateSpot = hotspots[idx];
    const isDirectBlueNav = Boolean(
      candidateSpot &&
        (candidateSpot.isSmallMarker ||
          candidateSpot.marginEntryKey ||
          citationHotspotIdsSet.has(candidateSpot.id))
    );

    if (
      suppressNextClickRef.current ||
      (!isDirectBlueNav &&
        typeof document !== 'undefined' &&
        document.body.dataset.talmudPanning === 'true')
    ) {
      suppressNextClickRef.current = false;
      return;
    }

    // While a long-press selection is active, tapping another word in the same column extends it.
    if (showRangeHandles && selectedRange && !hotspots[idx]?.isSmallMarker) {
      const a = Math.min(selectedRange.startIdx, selectedRange.endIdx);
      const b = Math.max(selectedRange.startIdx, selectedRange.endIdx);
      if (idx < a || idx > b) {
        if (hotspots[idx]?.section === hotspots[a]?.section) {
          const next = idx < a ? { startIdx: idx, endIdx: b } : { startIdx: a, endIdx: idx };
          setSelectedRange(next);
          commitSelectionRange(next.startIdx, next.endIdx, false);
          return;
        }
      }
    }

    const clickedHotspot = hotspots[idx];
    if (!clickedHotspot) return;
    if (activeSearchHitIds.size > 0) {
      setActiveSearchHitIds(new Set());
    }
    if (jumpSpotlightSegment && !jumpSpotlightSegment.spotIds.has(clickedHotspot.id)) {
      setJumpSpotlightSegment(null);
    }
    if (openBiblicalCitation(idx)) return;

    // When tapping on an index marker (either in text or in the margin commentary):
    // Directly focus on the connected target (or open in-place popup if enabled)
    if (clickedHotspot.isSmallMarker || clickedHotspot.marginEntryKey) {
      setSelectedRange(null);
      setShowRangeHandles(false);
      const jumped = triggerJumpAndBlinkForMarker(
        clickedHotspot,
        false,
        (e.currentTarget as HTMLElement).getBoundingClientRect()
      );
      if (jumped) return;
    }

    const detectedCitation = resolvePdfHotspotDafCitation(
      idx,
      hotspots,
      dafData.tractateId,
      tractateNameHe,
      tractateNameKa
    );

    if (detectedCitation) {
      if (
        triggerBlueDafCitation(
          detectedCitation,
          clickedHotspot,
          (e.currentTarget as HTMLElement).getBoundingClientRect()
        )
      ) {
        return;
      }
    }

    // Double tap on a word -> mark it and open its explanation window.
    // A single tap on ordinary text does nothing unless Quick Highlight or Rashi Focus Mode is active.
    const now = Date.now();
    const last = lastWordTapRef.current;
    lastWordTapRef.current = { idx, time: now };
    if (last && last.idx === idx && now - last.time < 380) {
      lastWordTapRef.current = null;
      const range = detectedCitation
        ? { startIdx: detectedCitation.startIdx, endIdx: detectedCitation.endIdx }
        : { startIdx: idx, endIdx: idx };
      setShowRangeHandles(false);
      setSelectedRange(range);
      commitSelectionRange(range.startIdx, range.endIdx, true);
      return;
    }

    if (enableProgressHighlight && quickHighlightMode && !clickedHotspot.isSmallMarker) {
      const hitHighlight = highlightOverlayEntries.find(
        (entry) => idx >= entry.lo && idx <= entry.hi
      );
      if (hitHighlight && onRemoveHighlightId) {
        onRemoveHighlightId(hitHighlight.highlight.id);
      } else {
        saveRangeAsHighlight(idx, idx, 'amber');
      }
      setSelectedRange(null);
      setShowRangeHandles(false);
      return;
    }

    if (enableRashiFocusMode && onChangeFocusedRashiSegment && !clickedHotspot.isSmallMarker && !showRangeHandles) {
      if (clickedHotspot.section === 'rashi' || clickedHotspot.section === 'tosafot') {
        const seg = findCommentarySegmentForHotspot(
          clickedHotspot.id,
          hotspots,
          clickedHotspot.section
        );
        if (seg) {
          onChangeFocusedRashiSegment(
            focusedRashiSegmentId === seg.segmentId
              ? null
              : { segmentId: seg.segmentId, labelHe: seg.labelHe }
          );
          return;
        }
      } else if (focusedRashiSegmentId) {
        onChangeFocusedRashiSegment(null);
      }
    }

    if (selectedRange && !showRangeHandles) {
      setSelectedRange(null);
    }
  };

  const executeGazeBlueMarkerRef = useRef<(target: ResolvedGazeTarget<VilnaPdfHotspot>) => boolean>(
    () => false
  );
  executeGazeBlueMarkerRef.current = (target: ResolvedGazeTarget<VilnaPdfHotspot>): boolean => {
    const h = target.hotspot;
    const idx = hotspots.findIndex((x) => x.id === h.id);
    if (idx < 0) return false;
    if (openBiblicalCitation(idx)) return true;
    if (h.isSmallMarker || h.marginEntryKey) {
      setSelectedRange(null);
      setShowRangeHandles(false);
      if (triggerJumpAndBlinkForMarker(h)) return true;
    }
    const detectedCitation = resolvePdfHotspotDafCitation(
      idx,
      hotspots,
      dafData.tractateId,
      tractateNameHe,
      tractateNameKa
    );
    if (detectedCitation) {
      const isSameDaf =
        (!detectedCitation.tractateId ||
          detectedCitation.tractateId.toLowerCase() === dafData.tractateId.toLowerCase()) &&
        (!detectedCitation.dafId ||
          detectedCitation.dafId.toLowerCase() === dafData.dafId.toLowerCase());
      setSelectedRange(null);
      setShowRangeHandles(false);
      if (isSameDaf) {
        return triggerFocusForSameDafCitation(detectedCitation, h);
      }
      if (onNavigateToCitation) {
        const secLabelKa =
          h.section === 'tosafot'
            ? 'თოსაფოთი'
            : h.section === 'rashi'
              ? 'რაში'
              : h.section === 'margin'
                ? 'კიდის კომენტარი'
                : 'გემარა';
        onNavigateToCitation(
          detectedCitation.tractateId,
          detectedCitation.dafId,
          detectedCitation.citeHe,
          {
            fromPdfRowId: h.rowId,
            fromPdfSelectedRange: {
              startIdx: detectedCitation.startIdx,
              endIdx: detectedCitation.endIdx,
            },
            sourceLabelKa: `${tractateNameKa} ${dafData.dafId} • ${secLabelKa}`,
            sourceLabelHe: detectedCitation.citeHe,
            contextSnippetHe: detectedCitation.contextSnippetHe,
            anchorRect: {
              top: target.rect.top,
              bottom: target.rect.bottom,
              left: target.rect.left,
              right: target.rect.right,
              width: target.rect.width,
              height: target.rect.height,
            },
          }
        );
        return true;
      }
    }
    return false;
  };

  const handleExecuteGazeJump = useCallback(
    (target: ResolvedGazeTarget<VilnaPdfHotspot>) => {
      if (target.targetKind === 'blue-marker') {
        return executeGazeBlueMarkerRef.current(target);
      }
      return jumpToDibbur(target.hotspot, target.splitClientX, target.rect as unknown as DOMRect);
    },
    [jumpToDibbur]
  );

  const startHandleDrag = (
    e: React.MouseEvent | React.TouchEvent,
    handleType: 'start-handle' | 'end-handle'
  ) => {
    e.stopPropagation();
    if ('touches' in e && e.cancelable) {
      e.preventDefault();
    }
    if (!selectedRange) return;
    suppressNextClickRef.current = true;
    dragModeRef.current = handleType;
    dragAnchorIdxRef.current =
      handleType === 'start-handle' ? selectedRange.endIdx : selectedRange.startIdx;
    setIsDraggingSelection(true);
    if (typeof document !== 'undefined') {
      document.body.dataset.talmudWordSelecting = 'true';
    }
  };

  const isSingleSmallMarkerSelected =
    selectedHotspotsSlice.length === 1 && Boolean(selectedHotspotsSlice[0]?.isSmallMarker);

  const shouldRenderSelectionPopover = Boolean(
    typeof document !== 'undefined' &&
      selectedUnionScreenRect &&
      selectedRange &&
      showRangeHandles &&
      !isDraggingSelection &&
      !isSingleSmallMarkerSelected
  );

  useLayoutEffect(() => {
    if (!shouldRenderSelectionPopover || !selectedUnionScreenRect || typeof window === 'undefined') {
      setSelectionPopoverPos(null);
      return;
    }

    const computePos = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const el = selectionPopoverRef.current;
      const fallbackW = enableProgressHighlight ? 336 : 292;
      const fallbackH = 82;
      const w = Math.min(vw - 24, el?.offsetWidth || fallbackW);
      const h = el?.offsetHeight || fallbackH;

      const anchorCenterX = selectedUnionScreenRect.left + selectedUnionScreenRect.width / 2;
      const left = Math.max(12, Math.min(vw - w - 12, anchorCenterX - w / 2));
      const arrowLeft = Math.max(20, Math.min(w - 20, anchorCenterX - left));

      const belowTop = selectedUnionScreenRect.bottom + 36;
      const aboveTop = selectedUnionScreenRect.top - h - 16;
      let placement: 'below' | 'above' = 'below';
      let top = belowTop;

      if (belowTop + h > vh - 86) {
        if (aboveTop >= 58) {
          placement = 'above';
          top = aboveTop;
        } else {
          top = Math.max(58, Math.min(vh - h - 86, belowTop));
        }
      }

      setSelectionPopoverPos({ left, top, arrowLeft, placement });
    };

    computePos();
    const ro =
      typeof ResizeObserver !== 'undefined' && selectionPopoverRef.current
        ? new ResizeObserver(() => computePos())
        : null;
    if (ro && selectionPopoverRef.current) ro.observe(selectionPopoverRef.current);
    window.addEventListener('resize', computePos);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', computePos);
    };
  }, [
    shouldRenderSelectionPopover,
    selectedUnionScreenRect,
    enableProgressHighlight,
    overlappingHighlightIds.length,
    selectedWordsCount,
    copyToastText,
  ]);

  // Nearest daf-reference word within a finger's reach of the tap (same row first, tight adjacent fallback for wrapped/crowded Rashi lines).
  const resolveCitationTapIndex = (idx: number, x: number, y: number): number => {
    const spot = hotspots[idx];
    if (!spot || citationHotspotIdsSet.has(spot.id) || spot.isSmallMarker) return idx;
    const slop = 14;
    let best = idx;
    let bestDist = Infinity;
    for (let k = Math.max(0, idx - 6); k <= Math.min(hotspots.length - 1, idx + 6); k++) {
      const cand = hotspots[k];
      if (!cand || cand.rowId !== spot.rowId || !citationHotspotIdsSet.has(cand.id)) continue;
      const el = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${cand.id}"]`);
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= slop && d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    if (best !== idx) return best;

    // Cross-row tight check when finger grazes the line just above or below a compressed Rashi citation
    const tightSlop = 10;
    for (let k = Math.max(0, idx - 25); k <= Math.min(hotspots.length - 1, idx + 25); k++) {
      const cand = hotspots[k];
      if (!cand || cand.section !== spot.section || !citationHotspotIdsSet.has(cand.id)) continue;
      const el = pageContainerRef.current?.querySelector(`[id="pdf-hotspot-${cand.id}"]`);
      if (!(el instanceof HTMLElement)) continue;
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= tightSlop && d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return best;
  };

  return (
    <div className="w-full flex flex-col items-center">
      {hotspots.length > 0 && <DafSearchPanel spots={hotspots} onPick={jumpToSearchHit} onHits={onSearchHits} showButton={false} />}
      {!isEmbeddedInNoteWindow && !isSiddurPdf && !isChumashPdf && hotspots.length > 0 && (
        <GazeNavigationOverlay
          hotspots={hotspots}
          dibburLinks={dibburLinks}
          citationHotspotIds={citationHotspotIdsSet}
          pageContainerRef={pageContainerRef}
          isDark={isDark}
          isFullScreen={isFullScreen}
          onExecuteGazeJump={handleExecuteGazeJump}
        />
      )}
      {blinkingTarget?.originMarker && (
        <ReferenceOriginLabel
          container={pageContainerRef}
          label={blinkingTarget.labelKa}
          origin={blinkingTarget.originMarker}
          secondaryLabelKa={blinkingTarget.secondaryLabelKa}
          onSecondaryAction={blinkingTarget.onSecondaryAction}
          onOpenSefaria={
            blinkingTarget.sefariaRequest
              ? () => dispatchOpenDafSefariaDrawer(blinkingTarget.sefariaRequest!)
              : undefined
          }
        />
      )}
      {/* ORIGINAL VILNA DAF PDF CANVAS CONTAINER — NO ZOOM BUTTONS ON THE DAF AREA ITSELF */}
      <div className={`w-full flex justify-center ${isFullScreen ? 'w-full min-h-full p-0 m-0' : 'overflow-x-auto py-0'}`}>
        <div
          ref={pageContainerRef}
          data-vilna-pdf-page="true"
          onClick={() => {
            if (inPlacePopup) {
              setInPlacePopup(null);
            }
            if (activeSearchHitIds.size > 0) {
              setActiveSearchHitIds(new Set());
            }
            if (jumpSpotlightSegment) {
              setJumpSpotlightSegment(null);
            }
            if (activeDhLinkMeta) {
              setActiveDhLinkMeta(null);
            }
            if (selectedRange) {
              setSelectedRange(null);
              setShowRangeHandles(false);
            }
            if (enableRashiFocusMode && focusedRashiSegmentId && onChangeFocusedRashiSegment) {
              onChangeFocusedRashiSegment(null);
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            width: '100%',
            maxWidth: isFullScreen ? '100%' : '960px',
            aspectRatio: `${pdfAspectRatio}`,
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
            // Keep browser pinch-zoom scoped out of the fullscreen reader surface;
            // the reader's own zoom controls remain responsible for daf scaling.
            touchAction: isFullScreen ? 'pan-y' : 'auto',
            overscrollBehavior: isFullScreen ? 'contain' : 'auto',
          }}
          className={`relative select-none shadow-[0_14px_40px_rgba(0,0,0,0.42)] transition-all duration-200 ${
            isFullScreen ? 'rounded-none border-0 w-full p-0 m-0' : 'rounded-none sm:rounded-xl border overflow-hidden'
          } ${
            isDark
              ? 'bg-[#F4EAD5] border-[#C49A6C]/50'
              : 'bg-[#FBF6EA] border-[#8B5A2B]/35'
          }`}
        >
          {/* Loading Overlay */}
          {loadingPdf && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#FBF6EA]/75 backdrop-blur-[1px]">
              <Loader2 className="w-7 h-7 animate-spin text-[#6B4226] mb-1.5" />
              <span className="text-xs font-extrabold text-[#3B2313]">
                იტვირთება ორიგინალური ვილნას დაფი...
              </span>
            </div>
          )}
          {!loadingPdf && pdfLoadFailed && (
            <div className="absolute inset-x-0 top-6 z-30 flex justify-center">
              <span className="rounded-full bg-[#FBF6EA]/90 px-3 py-1.5 text-xs font-extrabold text-[#3B2313] shadow">
                ამ დაფის სკანი ვერ ჩაიტვირთა — სცადეთ თავიდან
                {pdfLoadError && (
                  <span className="block text-[10px] font-semibold opacity-75" dir="ltr">{pdfLoadError}</span>
                )}
              </span>
            </div>
          )}

          {/* High-Resolution Original Vilna PDF Typography Canvas */}
          <canvas
            ref={canvasRef}
            className="block pointer-events-none w-full h-full"
            style={{
              filter: isDark
                ? 'sepia(0.18) contrast(1.06) brightness(0.95)'
                : 'contrast(1.05)',
            }}
          />
          <PdfSharpZoomTile
            baseCanvasRef={canvasRef}
            pageRef={pdfPageRef}
            tintRef={tintDataRef}
            renderKey={`${dafKey}|${canvasRecoverySeq}`}
            filter={isDark ? 'sepia(0.18) contrast(1.06) brightness(0.95)' : 'contrast(1.05)'}
          />
          <PdfInkHighlight
            baseCanvasRef={canvasRef}
            spots={hotspots.filter(
              (h) =>
                searchHitIds.has(h.id) ||
                blinkingTarget?.hotspotIds.has(h.id) ||
                combinedAudioSyncSpotIds.has(h.id) ||
                chavrutaSyncSentenceSpotIds.has(h.id)
            )}
            focusedIds={blinkingTarget?.hotspotIds}
            audioSyncIds={combinedAudioSyncSpotIds}
            sentenceSyncIds={chavrutaSyncSentenceSpotIds}
          />

          {/* SAVED PROGRESS HIGHLIGHTS LAYER (Only when enabled in Settings) */}
          {!loadingPdf && enableProgressHighlight && highlightOverlayEntries.length > 0 && (
            <div data-pdf-progress-highlights="true" className="absolute inset-0 z-12 pointer-events-none">
              {highlightOverlayEntries.map(({ highlight, boxes }) => {
                const bg =
                  highlight.color === 'emerald'
                    ? 'rgba(52, 211, 153, 0.30)'
                    : highlight.color === 'sky'
                      ? 'rgba(56, 189, 248, 0.30)'
                      : 'rgba(251, 191, 36, 0.36)';
                const borderColor =
                  highlight.color === 'emerald'
                    ? 'rgba(5, 150, 105, 0.55)'
                    : highlight.color === 'sky'
                      ? 'rgba(2, 132, 199, 0.55)'
                      : 'rgba(217, 119, 6, 0.58)';
                return boxes.map((box, bIdx) => (
                  <div
                    key={`${highlight.id}-${box.rowId}-${bIdx}`}
                    data-progress-highlight-id={highlight.id}
                    style={{
                      left: `${box.leftPct}%`,
                      top: `${box.topPct}%`,
                      width: `${box.widthPct}%`,
                      height: `${box.heightPct}%`,
                      backgroundColor: bg,
                      borderBottom: `1.5px solid ${borderColor}`,
                      mixBlendMode: 'multiply',
                    }}
                    className="absolute rounded-[2px]"
                  />
                ));
              })}
            </div>
          )}

          {/* DAF SEARCH BACKGROUND HIGHLIGHTS: subtle tint on all matches + prominent highlighter band on active hit */}
          {!loadingPdf &&
            (searchHighlightBoxes.passiveBoxes.length > 0 ||
              searchHighlightBoxes.activeBoxes.length > 0) && (
              <div data-pdf-search-highlights="true" className="absolute inset-0 z-14 pointer-events-none">
                {searchHighlightBoxes.passiveBoxes.map((box, bIdx) => (
                  <div
                    key={`search-passive-${box.rowId}-${bIdx}`}
                    data-search-passive-box="true"
                    style={{
                      left: `${box.leftPct}%`,
                      top: `${box.topPct}%`,
                      width: `${box.widthPct}%`,
                      height: `${box.heightPct}%`,
                      backgroundColor: isDark
                        ? 'rgba(250, 204, 21, 0.16)'
                        : 'rgba(250, 204, 21, 0.18)',
                      mixBlendMode: 'multiply',
                    }}
                    className="absolute rounded-[2px]"
                  />
                ))}
                {searchHighlightBoxes.activeBoxes.map((box, bIdx) => (
                  <div
                    key={`search-active-${box.rowId}-${bIdx}`}
                    data-search-active-box="true"
                    style={{
                      left: `${box.leftPct}%`,
                      top: `${box.topPct}%`,
                      width: `${box.widthPct}%`,
                      height: `${box.heightPct}%`,
                      backgroundColor: isDark
                        ? 'rgba(251, 191, 36, 0.42)'
                        : 'rgba(251, 191, 36, 0.44)',
                      border: isDark
                        ? '1px solid rgba(245, 158, 11, 0.72)'
                        : '1px solid rgba(217, 119, 6, 0.74)',
                      boxShadow: '0 0 0 1px rgba(251, 191, 36, 0.18)',
                      mixBlendMode: 'multiply',
                    }}
                    className="absolute rounded-[3px]"
                  />
                ))}
              </div>
            )}

          {/* AUDIO SYNC HIGHLIGHTER RIBBON (Mishnah & Gemara only): clear marker band behind glowing words */}
          {!loadingPdf && audioSyncHighlightBoxes.length > 0 && (
            <div data-pdf-audio-sync-highlights="true" className="absolute inset-0 z-20 pointer-events-none">
              {audioSyncHighlightBoxes.map((box, bIdx) => (
                <div
                  key={`audio-sync-ribbon-${box.rowId}-${bIdx}`}
                  data-audio-sync-ribbon-box="true"
                  style={{
                    left: `${Math.max(0, box.leftPct - 0.35)}%`,
                    top: `${Math.max(0, box.topPct - 0.16)}%`,
                    width: `${Math.min(100, box.widthPct + 0.7)}%`,
                    height: `${box.heightPct + 0.32}%`,
                    background: isDark
                      ? 'linear-gradient(180deg, rgba(253, 224, 71, 0.34) 0%, rgba(245, 158, 11, 0.44) 100%)'
                      : 'linear-gradient(180deg, rgba(254, 240, 138, 0.50) 0%, rgba(251, 191, 36, 0.52) 100%)',
                    borderBottom: isDark
                      ? '2.5px solid rgba(251, 191, 36, 0.96)'
                      : '2.5px solid rgba(217, 119, 6, 0.94)',
                    boxShadow: isDark
                      ? '0 0 14px rgba(251, 191, 36, 0.45), inset 0 1px 0 rgba(255, 251, 235, 0.40)'
                      : '0 0 12px rgba(245, 158, 11, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.55)',
                  }}
                  className="talmud-audio-sync-ribbon absolute rounded-[4px]"
                />
              ))}
            </div>
          )}

          {/* GEMARA / MISHNAH BOLD INK WEIGHT OVERLAY */}
          {!loadingPdf && (
            <PdfGemaraBoldOverlay
              baseCanvasRef={canvasRef}
              spots={hotspots}
              active={Boolean(enableGemaraBoldToggle && gemaraBoldActive)}
            />
          )}

          {/* COMMENTARY SPOTLIGHT / RASHI FOCUS MODE: BORDERLESS FULL-ENTRY ILLUMINATION UP TO ":" */}
          {!loadingPdf &&
            activeSpotlightSegment &&
            activeSpotlightSegment.lineBoxes.length > 0 && (
              <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
                <defs>
                  <mask id={rashiFocusMaskId} maskContentUnits="objectBoundingBox">
                    <rect x="0" y="0" width="1" height="1" fill="white" />
                    {activeSpotlightSegment.lineBoxes.map((box, bIdx) => (
                      <rect
                        key={`${box.rowId}-${bIdx}`}
                        x={Math.max(0, box.leftPct / 100)}
                        y={Math.max(0, box.topPct / 100)}
                        width={Math.min(1, box.widthPct / 100)}
                        height={Math.min(1, box.heightPct / 100)}
                        rx="0.002"
                        fill="black"
                      />
                    ))}
                  </mask>
                </defs>
              </svg>
            )}
          <AnimatePresence>
            {!loadingPdf &&
              activeSpotlightSegment &&
              activeSpotlightSegment.lineBoxes.length > 0 && (
                <motion.div
                  key="rashi-focus-backdrop"
                  data-rashi-focus-backdrop="true"
                  aria-hidden="true"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.01 }
                      : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                  }
                  style={{
                    mask: `url(#${rashiFocusMaskId})`,
                    WebkitMask: `url(#${rashiFocusMaskId})`,
                    backgroundColor: isDark ? 'rgba(12, 10, 8, 0.62)' : 'rgba(28, 24, 20, 0.48)',
                    backdropFilter: 'grayscale(0.92) contrast(0.85)',
                    WebkitBackdropFilter: 'grayscale(0.92) contrast(0.85)',
                  }}
                  className="absolute inset-0 z-32 pointer-events-none"
                />
              )}
          </AnimatePresence>
          <AnimatePresence mode="wait">
            {!loadingPdf &&
              activeSpotlightSegment &&
              activeSpotlightSegment.lineBoxes.length > 0 && (
                <motion.div
                  key={`rashi-focus-highlights-${activeSpotlightSegment.segmentId}`}
                  data-rashi-focus-active-segment={activeSpotlightSegment.segmentId}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.01 }
                      : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="absolute inset-0 z-33 pointer-events-none"
                  aria-hidden="true"
                >
                  {activeSpotlightSegment.lineBoxes.map((box, bIdx) => (
                    <motion.div
                      key={`rashi-focus-outline-${box.rowId}-${bIdx}`}
                      data-rashi-focus-highlight-box="true"
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.01 }
                          : {
                              duration: 0.32,
                              delay: Math.min(bIdx * 0.025, 0.12),
                              ease: [0.22, 1, 0.36, 1],
                            }
                      }
                      style={{
                        left: `${Math.max(0, box.leftPct)}%`,
                        top: `${Math.max(0, box.topPct)}%`,
                        width: `${Math.min(100, box.widthPct)}%`,
                        height: `${Math.min(100, box.heightPct)}%`,
                      }}
                      className="absolute rounded-[3px] rashi-focus-active-box"
                    />
                  ))}
                </motion.div>
              )}
          </AnimatePresence>

          {/* Independent Rashi / Tosafot reading lines — same sheer band style as the Gemara line */}
          {!loadingPdf &&
            commentaryLines.map((line) => (
              <div
                key={`commentary-line-${line.key}`}
                data-reading-line-section={line.key}
                style={{
                  left: `${Math.max(0.4, line.leftPct)}%`,
                  top: `${line.topPct}%`,
                  width: `${Math.min(99.2, line.widthPct)}%`,
                  height: `${line.heightPct}%`,
                  backgroundColor: 'rgba(212, 163, 115, 0.10)',
                  borderBottom: '1px solid rgba(139, 90, 43, 0.36)',
                }}
                className="absolute z-25 pointer-events-none rounded-[2px] transition-all duration-150 ease-out"
              />
            ))}

          {/* READING BOOKMARK LINE — LIGHT, HIGH-TRANSPARENCY BAND SPANNING FULL LINE + DELICATE HANDLE */}
          {!loadingPdf && hotspots.length > 0 && activeStoppedLine && (
            <div
              id="active-stopped-reading-line"
              data-reading-line-control="true"
              style={{
                left: `${Math.max(0.4, (mainLineBox || activeStoppedLine).leftPct)}%`,
                top: `${(mainLineBox || activeStoppedLine).topPct}%`,
                width: `${Math.min(99.2, (mainLineBox || activeStoppedLine).widthPct)}%`,
                height: `${(mainLineBox || activeStoppedLine).heightPct}%`,
              }}
              className={`absolute z-25 pointer-events-none transition-all ${
                isDraggingReadingLine ? 'duration-0' : 'duration-150 ease-out'
              }`}
            >
              {/* Sheer, High-Transparency Reading Line Highlight Band spanning 100% from start to end of the line */}
              <div
                style={{
                  backgroundColor: isDraggingReadingLine
                    ? 'rgba(212, 163, 115, 0.19)'
                    : 'rgba(212, 163, 115, 0.10)',
                  borderBottom: isDraggingReadingLine
                    ? '1.5px solid rgba(139, 90, 43, 0.62)'
                    : '1px solid rgba(139, 90, 43, 0.36)',
                }}
                className="w-full h-full rounded-[2px] pointer-events-none transition-colors"
              />
            </div>
          )}

          {/* BLINKING TARGET COMMENTARY / FOCUSED SOURCE SEGMENT BOX — LUMINOUS HIGHLIGHT FOR CROSS-DAF CITATION FOCUS */}
          {blinkingTarget && (
            <div
              id="active-blinking-marker-target"
              data-marker-navigation-target="true"
              style={{
                left: `${blinkingTarget.leftPct}%`,
                top: `${blinkingTarget.topPct}%`,
                width: `${blinkingTarget.widthPct}%`,
                height: `${blinkingTarget.heightPct}%`,
                ...(blinkingTarget.key.startsWith('cite-seg-')
                  ? {
                      background: 'rgba(251, 191, 36, 0.26)',
                      border: '1.5px solid rgba(217, 119, 6, 0.78)',
                      boxShadow:
                        '0 0 0 2px rgba(251, 191, 36, 0.22), 0 0 14px rgba(245, 158, 11, 0.42)',
                      borderRadius: '4px',
                    }
                  : {}),
              }}
              className="absolute z-28 pointer-events-none"
            />
          )}

          {/* AUTOMATIC INTERLINEAR LINE TRANSLATION WINDOW — PORTAL FIXED, EXPANDS HORIZONTALLY TO MAXIMUM AVAILABLE WIDTH ACCORDING TO ITS TEXT, WITH INTERNAL 2-FINGER PINCH ZOOM */}
          {!loadingPdf &&
            autoTranslateLineMode &&
            activeStoppedLine &&
            activeLineTranslationTarget &&
            stoppedLineRect &&
            typeof document !== 'undefined' &&
            createPortal(
              (() => {
                const invScreenScale =
                  stoppedLineRect.vvScale > 1.01 ? 1 / stoppedLineRect.vvScale : 1;
                const fontPx = Number((10.5 * lineBoxZoom).toFixed(1));
                const activeCacheKey = activeLineTranslationTarget.cacheKey;
                const activeTranslatedText =
                  translatingRowId === activeCacheKey &&
                  !lineTranslationsCache[activeCacheKey]
                    ? 'ითარგმნება...'
                    : lineTranslationsCache[activeCacheKey] ||
                      lineTranslationsCache[activeStoppedLine.rowId] ||
                      activeStoppedLine.sentence.translationKa ||
                      '';

                // Expand horizontally as much as possible according to the text inside it (up to full viewport width - 8px)
                const maxScreenWidth = Math.max(
                  200,
                  Math.floor((stoppedLineRect.vw - 8) / invScreenScale)
                );
                const estimatedSingleLineWidth = Math.ceil(
                  activeTranslatedText.length * fontPx * 0.64 + 88
                );
                const minLineWidth = Math.min(
                  maxScreenWidth,
                  Math.max(160, Math.round(stoppedLineRect.width))
                );
                const dynamicBoxWidth = Math.min(
                  maxScreenWidth,
                  Math.max(minLineWidth, estimatedSingleLineWidth)
                );

                const visualWidthOnScreen = Math.round(dynamicBoxWidth * invScreenScale);
                const lineCenterX = stoppedLineRect.left + stoppedLineRect.width / 2;
                const clampedLeft = Math.max(
                  4,
                  Math.min(
                    stoppedLineRect.vw - visualWidthOnScreen - 4,
                    Math.round(lineCenterX - visualWidthOnScreen / 2)
                  )
                );
                const clampedTop = Math.max(
                  52,
                  Math.min(stoppedLineRect.vh - 64, stoppedLineRect.bottom + 3)
                );

                return (
                  <div
                    style={
                      isLineBoxMaximized
                        ? {
                            position: 'fixed',
                            inset: '12px',
                            zIndex: 275,
                            touchAction: 'none',
                          }
                        : {
                            position: 'fixed',
                            top: `${clampedTop}px`,
                            left: `${clampedLeft}px`,
                            width: `${dynamicBoxWidth}px`,
                            maxWidth: `${maxScreenWidth}px`,
                            zIndex: 260,
                            transform:
                              invScreenScale !== 1 ? `scale(${invScreenScale})` : undefined,
                            transformOrigin: 'top left',
                            touchAction: 'none',
                          }
                    }
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => {
                      e.stopPropagation();
                      if (e.touches.length === 2) {
                        const d = Math.hypot(
                          e.touches[1].clientX - e.touches[0].clientX,
                          e.touches[1].clientY - e.touches[0].clientY
                        );
                        lineBoxPinchRef.current = {
                          startDist: Math.max(18, d),
                          startZoom: lineBoxZoom,
                        };
                      }
                    }}
                    onTouchMove={(e) => {
                      e.stopPropagation();
                      if (e.touches.length === 2 && lineBoxPinchRef.current) {
                        e.preventDefault();
                        const d = Math.hypot(
                          e.touches[1].clientX - e.touches[0].clientX,
                          e.touches[1].clientY - e.touches[0].clientY
                        );
                        const ratio = d / lineBoxPinchRef.current.startDist;
                        const nextZoom = Number(
                          Math.max(
                            0.7,
                            Math.min(2.4, lineBoxPinchRef.current.startZoom * ratio)
                          ).toFixed(2)
                        );
                        setLineBoxZoom(nextZoom);
                      }
                    }}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      if (e.touches.length < 2) {
                        lineBoxPinchRef.current = null;
                      }
                    }}
                    onWheel={(e) => {
                      if (e.ctrlKey || e.metaKey) {
                        e.preventDefault();
                        e.stopPropagation();
                        setLineBoxZoom((z) =>
                          Number(Math.max(0.7, Math.min(2.4, z - e.deltaY * 0.006)).toFixed(2))
                        );
                      }
                    }}
                    className={`pointer-events-auto rounded-xl border px-2.5 py-1.5 shadow-[0_6px_20px_rgba(30,18,10,0.24)] backdrop-blur-xl transition-colors duration-150 ${
                      isLineBoxMaximized ? 'flex flex-col overflow-y-auto p-4' : ''
                    } ${
                      isDark
                        ? 'bg-[#1E140D]/92 border-[#C49A6C]/50 text-[#FAF5EB]'
                        : 'bg-[#FDF9F1]/94 border-[#A68256]/55 text-[#2B1B10]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {/* Translated Georgian Line Text (scales with internal 2-finger pinch zoom) */}
                      {isLineBoxMinimized ? (
                        <div className="text-[10.5px] font-extrabold truncate flex-1 py-0.5">
                          სტრიქონის ავტო-თარგმანი (ჩაკეცილია)
                        </div>
                      ) : (
                        <div
                          style={{
                            fontSize: `${isLineBoxMaximized ? Math.max(16, fontPx * 1.35) : fontPx}px`,
                            lineHeight: 1.35,
                          }}
                          className="font-semibold flex-1 min-w-0 break-words"
                        >
                          {activeLineTranslationTarget.hasExtraSelection && (
                            <span className="inline-block mr-1.5 px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/45 text-[9px] font-extrabold text-amber-700 dark:text-amber-300 align-middle">
                              სტრიქონი + მონიშნული ({activeLineTranslationTarget.extraWordsCount})
                            </span>
                          )}
                          {translatingRowId === activeCacheKey &&
                          !lineTranslationsCache[activeCacheKey] ? (
                            <span className="inline-flex items-center gap-1 opacity-80">
                              <Loader2 className="w-3 h-3 animate-spin text-amber-500" />
                              <span>ითარგმნება...</span>
                            </span>
                          ) : (
                            lineTranslationsCache[activeCacheKey] ||
                            lineTranslationsCache[activeStoppedLine.rowId] ||
                            activeStoppedLine.sentence.translationKa
                          )}
                        </div>
                      )}

                      {/* Crystal Windows Frame: Stepper Arrows (▲/▼) + Close ('✕') in one unified capsule */}
                      <div className="flex items-center gap-1.5 shrink-0 pt-0.5 select-none">
                        {Math.abs(lineBoxZoom - 1) > 0.05 && (
                          <div
                            role="button"
                            data-daf-word="true"
                            onClick={() => setLineBoxZoom(1)}
                            title="ზუმის საწყის ზომაზე დაბრუნება (100%)"
                            className="px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black bg-amber-500/20 text-amber-600 dark:text-amber-300 cursor-pointer border border-amber-500/30"
                          >
                            {Math.round(lineBoxZoom * 100)}%
                          </div>
                        )}

                        {/* Unified Windows controls frame with up/down line arrows and single X close button */}
                        <div
                          dir="ltr"
                          data-daf-word="true"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            boxShadow: isDark
                              ? '0 2px 8px rgba(0,0,0,0.5), inset 0 0.5px 0 rgba(255,255,255,0.15)'
                              : '0 1px 4px rgba(60,38,20,0.15), inset 0 0.5px 0 rgba(255,255,255,0.85)',
                          }}
                          className={`inline-flex items-center rounded-lg border overflow-hidden backdrop-blur-md shrink-0 divide-x transition-all duration-150 ${
                            isDark
                              ? 'bg-[#1F150E]/95 border-[#C49A6C]/45 text-[#F3E5D0] divide-[#C49A6C]/30 shadow-md'
                              : 'bg-[#FFFDF9]/98 border-[#8B5A2B]/35 text-[#2C1A10] divide-stone-200 shadow-sm'
                          }`}
                        >
                          {/* Previous Line Arrow */}
                          <button
                            type="button"
                            data-daf-word="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              stepStoppedLine('prev');
                            }}
                            title="წინა სტრიქონზე გადასვლა"
                            aria-label="წინა სტრიქონი"
                            className="w-6 h-5.5 inline-flex items-center justify-center hover:bg-amber-500/20 active:scale-95 text-stone-700 dark:text-amber-200 transition-colors cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>

                          {/* Next Line Arrow */}
                          <button
                            type="button"
                            data-daf-word="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              stepStoppedLine('next');
                            }}
                            title="შემდეგ სტრიქონზე გადასვლა"
                            aria-label="შემდეგი სტრიქონი"
                            className="w-6 h-5.5 inline-flex items-center justify-center hover:bg-amber-500/20 active:scale-95 text-stone-700 dark:text-amber-200 transition-colors cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>

                          {/* Single Windows Close 'X' Button */}
                          <button
                            type="button"
                            data-daf-word="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleAutoTranslateLineMode();
                            }}
                            title="ფანჯრის დახურვა"
                            aria-label="დახურვა"
                            className="w-6 h-5.5 inline-flex items-center justify-center hover:bg-rose-500/25 hover:text-rose-600 dark:hover:text-rose-300 active:scale-95 transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3 stroke-[2.5]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })(),
              document.body
            )}

          {/* UNION BOUNDING ANCHOR FOR POPOVER POSITIONING & MULTI-WORD COPY/PASTE HANDLES */}
          {selectedUnionBoxPct && (
            <div
              ref={multiWordAnchorRef}
              data-active-talmud-word="true"
              style={{
                left: `${selectedUnionBoxPct.leftPct}%`,
                top: `${selectedUnionBoxPct.topPct}%`,
                width: `${selectedUnionBoxPct.widthPct}%`,
                height: `${selectedUnionBoxPct.heightPct}%`,
              }}
              className="absolute z-40 pointer-events-none"
            >
              {/* Requirement 4: Translucent Faceted Diamond Jump Button in overall design colors, rendered via fixed Portal so it is 100% independent of Daf/Screen Zoom */}
              {activeSelectedDafCitation && onNavigateToCitation && selectedUnionScreenRect && (
                <CrystalDiamondJumpButton
                  portalFixed={true}
                  anchorRect={selectedUnionScreenRect}
                  isDark={isDark}
                  labelKa={`${activeSelectedDafCitation.tractateNameKa} ${activeSelectedDafCitation.dafId}`}
                  labelHe={activeSelectedDafCitation.citeHe}
                  onClick={() => {
                    const savedRange = selectedRange;
                    const savedRect = selectedUnionScreenRect;
                    const anchorSpot =
                      hotspots[savedRange?.startIdx ?? 0] || hotspots[0];
                    const secLabelKa =
                      anchorSpot?.section === 'tosafot'
                        ? 'თოსაფოთი'
                        : anchorSpot?.section === 'rashi'
                          ? 'რაში'
                          : anchorSpot?.section === 'margin'
                            ? 'კიდის კომენტარი'
                            : 'გემარა';
                    // Immediately hide the jump button when clicked
                    setSelectedRange(null);
                    setShowRangeHandles(false);
                    onNavigateToCitation(
                      activeSelectedDafCitation.tractateId,
                      activeSelectedDafCitation.dafId,
                      activeSelectedDafCitation.citeHe,
                      {
                        fromPdfRowId: anchorSpot?.rowId || activeStoppedLine?.rowId || null,
                        fromPdfSelectedRange: savedRange,
                        sourceLabelKa: `${tractateNameKa} ${dafData.dafId} • ${secLabelKa}`,
                        sourceLabelHe: activeSelectedDafCitation.citeHe,
                        contextSnippetHe: activeSelectedDafCitation.contextSnippetHe,
                        anchorRect: savedRect,
                      }
                    );
                  }}
                />
              )}

              {/* Requirement 4: Translucent Faceted Diamond Jump Button when a linked small commentary marker (like (א) -> הגהות הב"ח) is selected on the PDF */}
              {!activeSelectedDafCitation &&
                activeSelectedMarkerTarget &&
                selectedUnionScreenRect && (
                  <CrystalDiamondJumpButton
                    portalFixed={true}
                    anchorRect={selectedUnionScreenRect}
                    isDark={isDark}
                    labelKa={activeSelectedMarkerTarget.labelKa}
                    labelHe={activeSelectedMarkerTarget.labelHe}
                    onClick={() => {
                      const targetSpot = activeSelectedMarkerTarget.spot;
                      // Immediately hide the jump button when clicked
                      setSelectedRange(null);
                      setShowRangeHandles(false);
                      triggerJumpAndBlinkForMarker(targetSpot);
                    }}
                  />
                )}

              {/* Requirement 3: Only show the two draggable range-expansion balls after a 2nd-press long-press on the selected word (or when dragging multi-word range) */}
              {showRangeHandles &&
                !isSingleSmallMarkerSelected && (
                <>
                  {(['start-handle', 'end-handle'] as const).map((handleType) => {
                    const isStart = handleType === 'start-handle';
                    return (
                      <div
                        key={handleType}
                        onMouseDown={(e) => startHandleDrag(e, handleType)}
                        onTouchStart={(e) => startHandleDrag(e, handleType)}
                        title="გადასწიეთ რამდენიმე სიტყვის მოსანიშნად"
                        style={{
                          // Small water-drop handles hang just below the line so the letters stay visible.
                          [isStart ? 'right' : 'left']: 0,
                          top: '100%',
                          width: '28px',
                          height: '30px',
                          transform: `translateX(${isStart ? '50%' : '-50%'}) scale(${readingHandleInvScale})`,
                          transformOrigin: 'top center',
                          touchAction: 'none',
                        }}
                        className="pointer-events-auto absolute z-50 flex items-start justify-center cursor-ew-resize"
                      >
                        <span
                          aria-hidden
                          style={{
                            marginTop: '3px',
                            width: '11px',
                            height: '11px',
                            borderRadius: '0 50% 50% 50%',
                            transform: 'rotate(45deg)',
                            background: 'color-mix(in oklab, var(--color-amber-500, #d97706) 38%, transparent)',
                            border: '1px solid color-mix(in oklab, var(--color-amber-700, #b45309) 70%, transparent)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.18), inset 0 1px 1px rgba(255,255,255,0.55)',
                            backdropFilter: 'blur(1px)',
                          }}
                        />
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* Transparent Interactive Single-Word, Multi-Word & Small-Marker Hotspots Overlay */}
          <div className="absolute inset-0 z-35 pointer-events-none">
            {hotspots.map((h, idx) => {
              const isSelected = selectedHotspotIdsSet.has(h.id);
              const isBlinkingWord = blinkingTarget?.hotspotIds.has(h.id) || false;
              const isAudioSyncedWord = audioSyncActiveSpotIds.has(h.id);
              const isCitationSpot = citationHotspotIdsSet.has(h.id);
              const isMarkerOrCitation = h.isSmallMarker || isCitationSpot;
              const isDirectNavHotspot = h.isSmallMarker || isCitationSpot;
              const isMusafOnlyWord =
                musafRashiLinks.musafOnlyMainIds.has(h.id) ||
                musafRashiLinks.musafOnlyDhIds.has(h.id) ||
                (musafRashiLinks.musafOnlyDhIds.size > 0 && musafRashiHeadingIds.has(h.id));

              // Royal Blue ink tinting is applied strictly on the letter glyphs on the canvas.
              // Markers and citation nodes remain 100% transparent without any background overlays masking surrounding characters.
              const bgStyle = isSelected
                    ? 'rgba(245, 168, 28, 0.25)'
                    : 'transparent';

              return (
                <div
                  key={h.id}
                  id={`pdf-hotspot-${h.id}`}
                  data-sentence-id={h.sentence?.id}
                  role="button"
                  tabIndex={-1}
                  data-daf-word="true"
                  data-reference-highlight={isBlinkingWord ? 'true' : undefined}
                  data-audio-sync-highlight={isAudioSyncedWord ? 'true' : undefined}
                  data-small-marker={h.isSmallMarker ? 'true' : undefined}
                  data-section={h.section}
                  data-row-id={h.rowId}
                  data-marker-type={h.markerTargetType}
                  data-marker-key={h.markerKey}
                  aria-label={h.word}
                  onMouseDown={(e) => {
                    clearHoverTimers();
                    setHoverTooltip(null);
                    if (isDirectNavHotspot) {
                      suppressNextClickRef.current = false;
                      e.stopPropagation();
                      return;
                    }
                    handleWordPointerDown(idx, e.clientX, e.clientY, false);
                  }}
                  onMouseEnter={(e) => handleWordMouseEnter(e, idx)}
                  onMouseLeave={handleWordMouseLeave}
                  onMouseMove={(e) => handleWordMouseMove(e, idx)}
                  onMouseUp={clearLongPressTimer}
                  onTouchStart={(e) => {
                    if (isDirectNavHotspot) {
                      suppressNextClickRef.current = false;
                      const touch = e.touches.length === 1 ? e.touches[0] : null;
                      markerTouchRef.current = touch ? { idx, x: touch.clientX, y: touch.clientY } : null;
                      e.stopPropagation();
                      return;
                    }
                    if (e.touches.length === 1) {
                      suppressNextClickRef.current = false;
                      handleWordPointerDown(
                        idx,
                        e.touches[0].clientX,
                        e.touches[0].clientY,
                        true
                      );
                    } else {
                      clearLongPressTimer();
                      suppressNextClickRef.current = true;
                    }
                  }}
                  onTouchMove={(e) => {
                    if (isDirectNavHotspot) {
                      const start = markerTouchRef.current;
                      const touch = e.touches[0];
                      if (!start || !touch || e.touches.length !== 1 || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 12) markerTouchRef.current = null;
                    } else handleWordTouchMove(e);
                  }}
                  onTouchEnd={(e) => {
                    const start = markerTouchRef.current;
                    markerTouchRef.current = null;
                    if (isDirectNavHotspot && start?.idx === idx && e.touches.length === 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      clearLongPressTimer();
                      suppressNextClickRef.current = false;
                      lastMarkerTouchRef.current = Date.now();
                      const liveRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      setSelectedRange(null);
                      setShowRangeHandles(false);
                      setJumpSpotlightSegment(null);
                      if (openBiblicalCitation(idx)) return;
                      if (h.isSmallMarker || h.marginEntryKey) {
                        if (triggerJumpAndBlinkForMarker(h, false, liveRect)) return;
                      }
                      if (isCitationSpot) {
                        const detectedCitation = resolvePdfHotspotDafCitation(
                          idx,
                          hotspots,
                          dafData.tractateId,
                          tractateNameHe,
                          tractateNameKa
                        );
                        if (detectedCitation && triggerBlueDafCitation(detectedCitation, h, liveRect)) {
                          return;
                        }
                      }
                    } else clearLongPressTimer();
                  }}
                  onTouchCancel={() => { markerTouchRef.current = null; clearLongPressTimer(); }}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (isDirectNavHotspot && Date.now() - lastMarkerTouchRef.current < 700) return;
                    // Printed daf references are tiny; a finger landing just beside one still opens it.
                    const tapIdx = showRangeHandles ? idx : resolveCitationTapIndex(idx, e.clientX, e.clientY);
                    const tapSpot = hotspots[tapIdx] || h;
                    const isNavTap = citationHotspotIdsSet.has(tapSpot.id) || tapSpot.isSmallMarker;
                    const isQuickHl = enableProgressHighlight && quickHighlightMode && !h.isSmallMarker;
                    const isActiveSpotlightSpot = Boolean(activeSpotlightSegment?.spotIds.has(h.id));
                    const commentarySection =
                      h.section === 'rashi' || h.section === 'tosafot' ? h.section : null;
                    const shouldFocusRashiFirst =
                      enableRashiFocusMode &&
                      !isNavTap &&
                      !showRangeHandles &&
                      !isQuickHl &&
                      !isActiveSpotlightSpot &&
                      commentarySection !== null &&
                      focusedRashiSegmentId !==
                        findCommentarySegmentForHotspot(h.id, hotspots, commentarySection)?.segmentId;
                    if (
                      !isNavTap &&
                      !isQuickHl &&
                      !showRangeHandles &&
                      !suppressNextClickRef.current &&
                      document.body.dataset.talmudPanning !== 'true'
                    ) {
                      markReadingLineAt(h);
                    }
                    if (
                      !isNavTap &&
                      !isQuickHl &&
                      !shouldFocusRashiFirst &&
                      !showRangeHandles &&
                      !suppressNextClickRef.current &&
                      document.body.dataset.talmudPanning !== 'true' &&
                      onAudioSyncHotspotClick?.(tapSpot)
                    ) {
                      return;
                    }
                    if (!isNavTap && !isQuickHl && !shouldFocusRashiFirst && !showRangeHandles && jumpToDibbur(h, e.clientX, (e.currentTarget as HTMLElement).getBoundingClientRect())) return;
                    if (!isNavTap && !isQuickHl && !shouldFocusRashiFirst && !showRangeHandles) {
                      if (musafRashiLinks.musafOnlyMainIds.has(h.id)) {
                        const ml = musafRashiLinks.byMainSpotId.get(h.id);
                        if (ml && jumpToMusafRashi(ml, true)) return;
                      }
                      const musafCommLink =
                        musafRashiLinks.byCommSpotId.get(h.id) ||
                        (musafRashiHeadingIds.has(h.id) && musafRashiLinks.links[0]?.mainSpots.length
                          ? musafRashiLinks.links[0]
                          : undefined);
                      if (musafCommLink && musafCommLink.mainSpots.length > 0 && jumpToMusafRashi(musafCommLink, false)) {
                        return;
                      }
                    }
                    const tapRole = dibburLinks.roles.get(tapSpot.id);
                    const isCommentaryDhTap =
                      (tapSpot.section === 'rashi' || tapSpot.section === 'tosafot') &&
                      Boolean(tapRole?.rashi || tapRole?.tosafot || tapRole?.hachiGarsinan);
                    const dhCommSegToSpotlight =
                      !isNavTap &&
                      !isQuickHl &&
                      !shouldFocusRashiFirst &&
                      !showRangeHandles &&
                      enableDhInteractionDimming &&
                      isCommentaryDhTap
                        ? findCommentarySegmentForHotspot(
                            tapSpot.id,
                            hotspots,
                            tapSpot.section as 'rashi' | 'tosafot'
                          )
                        : null;
                    handleWordClick(e, tapIdx);
                    if (dhCommSegToSpotlight) {
                      setJumpSpotlightSegment(dhCommSegToSpotlight);
                    }
                  }}
                  style={{
                    left: `${h.leftPct}%`,
                    top: `${h.topPct}%`,
                    width: `${h.widthPct}%`,
                    height: `${h.heightPct}%`,
                    zIndex: isBlinkingWord || isAudioSyncedWord ? 55 : isMarkerOrCitation ? 55 : isSelected ? 48 : 22,
                    pointerEvents: 'auto',
                    backgroundColor: bgStyle,
                    borderBottom: isMusafOnlyWord
                      ? isDark
                        ? '1.5px dotted rgba(217, 160, 91, 0.78)'
                        : '1.5px dotted rgba(120, 72, 24, 0.72)'
                      : undefined,
                    mixBlendMode: 'normal',
                    outline: 'none',
                  }}
                  data-dibbur-link={
                    (() => {
                      const spotRole = dibburLinks.roles.get(h.id);
                      return spotRole?.rashi || spotRole?.tosafot ? 'true' : undefined;
                    })()
                  }
                  className={`absolute p-0 m-0 rounded-none cursor-pointer transition-colors duration-150 pointer-events-auto select-none ${
                    isMarkerOrCitation ? 'talmud-blue-marker' : ''
                  }`}
                />
              );
            })}

            {/* Compact bottom-dock-style dark-gold rotating next-amud globe orb sized to the catchword */}
            {nextAmudSpherePos && onNextAmud && !loadingPdf && !pdfLoadFailed && (
              <div
                style={{
                  left: `${nextAmudSpherePos.leftPct}%`,
                  top: `${nextAmudSpherePos.topPct}%`,
                  height: `${Math.min(2.2, Math.max(1.0, nextAmudSpherePos.anchorHeightPct * 0.78))}%`,
                  aspectRatio: '1 / 1',
                  transform: 'translate(-100%, -50%)',
                }}
                className="absolute z-40 pointer-events-none"
              >
                <motion.button
                  type="button"
                  data-raw-btn="true"
                  data-testid="vilna-next-amud-sphere"
                  data-vilna-next-amud-sphere="true"
                  data-anchor-word={nextAmudSpherePos.anchorWord}
                  aria-label="შემდეგ გვერდზე გადასვლა"
                  title="შემდეგი გვერდი (ამუდი)"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.78 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.22 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onNextAmud();
                  }}
                  className="group relative w-full h-full pointer-events-auto cursor-pointer flex items-center justify-center rounded-full overflow-visible before:content-[''] before:absolute before:-inset-2.5 before:rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DFC27C]"
                >
                  <span
                    aria-hidden="true"
                    className="crystal-orb crystal-orb-mini relative w-full h-full rounded-full flex items-center justify-center overflow-hidden"
                  >
                    <AxialRotatingSphereCanvas
                      accentColor="#B58932"
                      idx={3}
                      staticFrame={Boolean(prefersReducedMotion)}
                    />
                    <ArrowLeft className="relative z-10 w-[58%] h-[58%] stroke-[2.35] shrink-0 text-[#DFC27C]" />
                  </span>
                </motion.button>
              </div>
            )}
          </div>

          {/* Smart 3D Crystal Capsule (Selection Preview, Copy, Explain & Highlight) */}
          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {shouldRenderSelectionPopover && selectedUnionScreenRect && selectedRange && (
                  <motion.div
                    key="crystal-selection-capsule"
                    ref={selectionPopoverRef}
                    data-selection-capsule="true"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            scale: 0.94,
                            y: selectionPopoverPos?.placement === 'above' ? 8 : -8,
                          }
                    }
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : {
                            opacity: 0,
                            scale: 0.95,
                            y: selectionPopoverPos?.placement === 'above' ? 6 : -6,
                          }
                    }
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.01 }
                        : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                    }
                    style={{
                      position: 'fixed',
                      left: `${
                        selectionPopoverPos?.left ??
                        Math.max(
                          12,
                          Math.min(
                            window.innerWidth - (enableProgressHighlight ? 348 : 304),
                            selectedUnionScreenRect.left +
                              selectedUnionScreenRect.width / 2 -
                              (enableProgressHighlight ? 168 : 146)
                          )
                        )
                      }px`,
                      top: `${
                        selectionPopoverPos?.top ??
                        (selectedUnionScreenRect.bottom + 120 < window.innerHeight
                          ? selectedUnionScreenRect.bottom + 36
                          : Math.max(58, selectedUnionScreenRect.top - 96))
                      }px`,
                      zIndex: 9999,
                      maxWidth: 'calc(100vw - 24px)',
                    }}
                    className="pointer-events-auto crystal-selection-capsule px-2.5 pt-2 pb-2 select-none"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Directional crystal caret pointing toward selection */}
                    <span
                      aria-hidden="true"
                      data-placement={selectionPopoverPos?.placement ?? 'below'}
                      style={{
                        left: `${selectionPopoverPos?.arrowLeft ?? 44}px`,
                        ...(selectionPopoverPos?.placement === 'above'
                          ? { bottom: '-6px' }
                          : { top: '-6px' }),
                      }}
                      className="crystal-selection-caret"
                    />

                    {/* Selected Hebrew words preview + clean metadata */}
                    <div className="px-1.5 pb-1.5 flex items-center justify-between gap-2.5 min-w-0">
                      <div className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap" dir="rtl">
                        <span className="crystal-selection-meta-he text-[13.5px] font-bold text-amber-800 dark:text-amber-200">
                          {selectedPreviewTextHe || 'მონიშნული ფრაგმენტი'}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold opacity-75 tabular-nums whitespace-nowrap">
                        {selectedWordsCount} სიტყვა
                        {selectedSectionLabelKa ? ` · ${selectedSectionLabelKa}` : ''}
                      </span>
                    </div>

                    {/* Single-row controls: recessed 3D crystal trough + carved right close socket */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="crystal-selection-trough flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={handleCopySelectedText}
                          className="crystal-selection-action-pill cursor-pointer"
                          title="მონიშნული ტექსტის კოპირება"
                        >
                          <span
                            className="crystal-selection-orb-badge"
                            data-tone={copyToastText ? 'emerald' : 'amber'}
                          >
                            {copyToastText ? (
                              <Check className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                            )}
                          </span>
                          <span>{copyToastText ? 'დაკოპირდა' : 'კოპირება'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowRangeHandles(false);
                            commitSelectionRange(selectedRange.startIdx, selectedRange.endIdx, true);
                          }}
                          className="crystal-selection-action-pill cursor-pointer"
                          title="მონიშნული ტექსტის ახსნა"
                        >
                          <span className="crystal-selection-orb-badge" data-tone="sky">
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          </span>
                          <span>განმარტება</span>
                        </button>

                        {!isSiddurPdf && !isChumashPdf && (
                          <button
                            type="button"
                            data-pdf-selection-open-sefaria="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              const lo = Math.min(selectedRange.startIdx, selectedRange.endIdx);
                              const primarySpot = hotspots[lo];
                              const sec = primarySpot?.section;
                              const bib = parseBiblicalCitation(selectedPreviewTextHe || '');
                              setShowRangeHandles(false);
                              dispatchOpenDafSefariaDrawer(
                                bib
                                  ? {
                                      ref: bib.verse
                                        ? `${bib.book} ${bib.chapter}:${bib.verse}`
                                        : `${bib.book} ${bib.chapter}`,
                                      titleHe: `${bib.bookHe} ${bib.chapter}${bib.verse ? `:${bib.verse}` : ''}`,
                                      sourceKindLabelKa: 'ფასუკი · სეფარია',
                                      contextSnippetHe: bib.quote || selectedPreviewTextHe,
                                      commentaryFilter: 'Commentary',
                                    }
                                  : {
                                      ref: buildTalmudSefariaRef(dafData.tractateId, dafData.dafId),
                                      sourceKindLabelKa: selectedSectionLabelKa
                                        ? `${selectedSectionLabelKa} · სეფარია`
                                        : 'გემარის მონაკვეთი · სეფარია',
                                      contextSnippetHe:
                                        selectedPreviewTextHe ||
                                        primarySpot?.lineTextHe ||
                                        primarySpot?.sentence?.hebrewText,
                                      commentaryFilter:
                                        sec === 'rashi' || sec === 'tosafot'
                                          ? 'Commentary'
                                          : 'all',
                                    }
                              );
                            }}
                            className="crystal-selection-action-pill cursor-pointer"
                            title="გახსნა სეფარიას პანელში"
                          >
                            <span className="crystal-selection-orb-badge" data-tone="emerald">
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            </span>
                            <span>სეფარია</span>
                          </button>
                        )}

                        {enableProgressHighlight && onSaveHighlightRange && (
                          <>
                            <span
                              aria-hidden="true"
                              className="w-[1px] h-4 bg-slate-900/15 dark:bg-sky-200/20 shrink-0"
                            />
                            <div className="flex items-center gap-1 shrink-0">
                              {(
                                [
                                  {
                                    id: 'amber',
                                    bg: 'radial-gradient(circle at 35% 30%, #fef08a 0%, #f59e0b 65%, #b45309 100%)',
                                    label: 'ყვითელი მონიშვნა',
                                  },
                                  {
                                    id: 'emerald',
                                    bg: 'radial-gradient(circle at 35% 30%, #a7f3d0 0%, #10b981 65%, #047857 100%)',
                                    label: 'მწვანე მონიშვნა',
                                  },
                                  {
                                    id: 'sky',
                                    bg: 'radial-gradient(circle at 35% 30%, #bae6fd 0%, #38bdf8 65%, #0369a1 100%)',
                                    label: 'ცისფერი მონიშვნა',
                                  },
                                ] as const
                              ).map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    saveRangeAsHighlight(selectedRange.startIdx, selectedRange.endIdx, c.id);
                                    setShowRangeHandles(false);
                                    setSelectedRange(null);
                                    if (typeof document !== 'undefined')
                                      delete document.body.dataset.talmudWordSelecting;
                                  }}
                                  aria-label={c.label}
                                  title={c.label}
                                  style={{ background: c.bg }}
                                  className="crystal-selection-color-orb cursor-pointer"
                                />
                              ))}
                              {overlappingHighlightIds.length > 0 && onRemoveHighlightId && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    overlappingHighlightIds.forEach((id) => onRemoveHighlightId(id));
                                    setShowRangeHandles(false);
                                    setSelectedRange(null);
                                    if (typeof document !== 'undefined')
                                      delete document.body.dataset.talmudWordSelecting;
                                  }}
                                  aria-label="მონიშვნის წაშლა"
                                  title="ამ ფრაგმენტის მონიშვნის წაშლა"
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded-full bg-rose-500/85 hover:bg-rose-500 text-white font-bold text-[11px] whitespace-nowrap shrink-0 shadow-sm cursor-pointer active:scale-95"
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span>მოხსნა</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Carved circular socket holding close orb — never wraps to a 2nd line */}
                      <div className="crystal-selection-close-socket">
                        <button
                          type="button"
                          aria-label="მონიშვნის გაუქმება"
                          title="მონიშვნის გაუქმება"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowRangeHandles(false);
                            setSelectedRange(null);
                            lastWordTapRef.current = null;
                            if (typeof document !== 'undefined')
                              delete document.body.dataset.talmudWordSelecting;
                          }}
                          className="crystal-selection-close-btn cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2.4]" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>,
              document.body
            )}

          {biblicalCitation && <BiblicalVerseWindow citation={biblicalCitation} onClose={() => setBiblicalCitation(null)} />}

          <InPlaceCommentaryPopover
            data={inPlacePopup}
            isDark={isDark}
            tractate={dafData.tractateId}
            daf={dafData.dafId}
            baseCanvasRef={canvasRef}
            pdfPageRef={pdfPageRef}
            onClose={() => setInPlacePopup(null)}
          />

          {/* Hover Tooltip Window (DH links in Gemara & marginal reference markers) */}
          {typeof document !== 'undefined' &&
            enableHoverTooltips &&
            hoverTooltip &&
            createPortal(
              <VilnaHoverTooltipPortal
                hoverTooltip={hoverTooltip}
                isDark={isDark}
                onMouseEnter={() => {
                  if (hoverLeaveTimerRef.current) {
                    clearTimeout(hoverLeaveTimerRef.current);
                    hoverLeaveTimerRef.current = null;
                  }
                }}
                onMouseLeave={() => {
                  if (hoverLeaveTimerRef.current) clearTimeout(hoverLeaveTimerRef.current);
                  hoverLeaveTimerRef.current = setTimeout(() => setHoverTooltip(null), 360);
                }}
                onRetranslate={() => {
                  hoverTooltipForceRefreshRef.current = true;
                  setHoverTooltipRetranslateSeq((n) => n + 1);
                }}
                onDismiss={() => {
                  clearHoverTimers();
                  setHoverTooltip(null);
                }}
              />,
              document.body
            )}

          {/* Copy Confirmation Toast */}
          {typeof document !== 'undefined' &&
            copyToastText &&
            createPortal(
              <div
                style={{
                  position: 'fixed',
                  bottom: '84px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 10000,
                }}
                className="pointer-events-none px-4 py-2 rounded-full bg-emerald-900/95 text-emerald-100 border border-emerald-400/60 shadow-2xl backdrop-blur-md text-xs font-bold flex items-center gap-1.5"
              >
                <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{copyToastText}</span>
              </div>,
              document.body
            )}
        </div>
      </div>
    </div>
  );
};

interface VilnaHoverTooltipPortalProps {
  hoverTooltip: VilnaHoverTooltipData;
  isDark: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onRetranslate: () => void;
  onDismiss: () => void;
}

const VilnaHoverTooltipPortal: React.FC<VilnaHoverTooltipPortalProps> = ({
  hoverTooltip,
  isDark,
  onMouseEnter,
  onMouseLeave,
  onRetranslate,
  onDismiss,
}) => {
  const tipRef = useRef<HTMLDivElement>(null);
  const vw = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight || 768 : 768;
  const tipW = Math.min(390, Math.max(240, vw - 24));

  const getLiveAnchorRect = useCallback(() => {
    if (typeof document !== 'undefined' && hoverTooltip.sourceSpotId) {
      const el = document.getElementById(`pdf-hotspot-${hoverTooltip.sourceSpotId}`);
      if (el instanceof HTMLElement) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          return {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          };
        }
      }
    }
    return hoverTooltip.anchorRect;
  }, [hoverTooltip.sourceSpotId, hoverTooltip.anchorRect]);

  const [pos, setPos] = useState(() =>
    computeHoverTooltipPosition({
      anchorRect: getLiveAnchorRect(),
      tipSize: { width: tipW, height: hoverTooltip.textKa ? 160 : 120 },
      viewport: { width: vw, height: vh },
    })
  );

  const recomputePosition = useCallback(() => {
    const el = tipRef.current;
    const measuredW = el ? el.offsetWidth || tipW : tipW;
    const measuredH = el ? el.offsetHeight || 140 : 140;
    const topPanel =
      typeof document !== 'undefined'
        ? document.querySelector('[data-daf-search-panel="true"], [data-daf-audio-sync-panel="true"]')
        : null;
    const topObs =
      topPanel instanceof HTMLElement ? Math.max(0, topPanel.getBoundingClientRect().bottom) : 0;
    const curVh = window.innerHeight || vh;
    const dockEl =
      typeof document !== 'undefined' ? document.querySelector('[data-modern-dock="true"]') : null;
    const dockRect = dockEl instanceof HTMLElement ? dockEl.getBoundingClientRect() : null;
    const bottomObs =
      dockRect && dockRect.height > 0 && dockRect.top < curVh
        ? Math.max(0, Math.min(curVh * 0.4, curVh - dockRect.top))
        : 0;
    const next = computeHoverTooltipPosition({
      anchorRect: getLiveAnchorRect(),
      tipSize: { width: measuredW, height: measuredH },
      viewport: {
        width: window.innerWidth || vw,
        height: curVh,
      },
      topObstruction: topObs,
      bottomObstruction: bottomObs,
      gap: 8,
      edgePad: 12,
    });
    setPos((prev) =>
      prev.left === next.left &&
      prev.top === next.top &&
      prev.placement === next.placement &&
      prev.arrowLeft === next.arrowLeft
        ? prev
        : next
    );
  }, [getLiveAnchorRect, tipW, vw, vh]);

  useLayoutEffect(() => {
    recomputePosition();
    const el = tipRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => recomputePosition());
      ro.observe(el);
    }
    window.addEventListener('resize', recomputePosition);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', recomputePosition);
    };
  }, [
    recomputePosition,
    hoverTooltip.id,
    hoverTooltip.textHe,
    hoverTooltip.textKa,
    hoverTooltip.textKaLoading,
  ]);

  const badgeClass =
    hoverTooltip.kind === 'rashi'
      ? 'bg-emerald-700/90 text-emerald-50 border-emerald-400/50'
      : hoverTooltip.kind === 'tosafot'
        ? 'bg-rose-800/90 text-rose-50 border-rose-400/50'
        : hoverTooltip.kind === 'musaf-rashi'
          ? 'bg-amber-700/90 text-amber-50 border-amber-400/50'
          : hoverTooltip.kind === 'citation' || hoverTooltip.kind === 'biblical'
            ? 'bg-sky-800/90 text-sky-50 border-sky-400/50'
            : 'bg-[#8B4D18] text-[#FAF5EB] border-[#DFC27C]/60';

  const cardBg = isDark
    ? 'bg-[#1A120D]/96 border-[#C49A6C]/50 text-[#F6EFE4]'
    : 'bg-[#FFFDF8]/97 border-[#8B5A2B]/45 text-[#22170E]';
  const arrowBg = isDark
    ? 'bg-[#1A120D] border-[#C49A6C]/50'
    : 'bg-[#FFFDF8] border-[#8B5A2B]/45';

  return (
    <div
      ref={tipRef}
      role="tooltip"
      data-vilna-hover-tooltip="true"
      data-tooltip-kind={hoverTooltip.kind}
      data-tooltip-placement={pos.placement}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        width: `${tipW}px`,
        zIndex: 320,
      }}
      className={`rounded-xl border shadow-2xl backdrop-blur-md p-3 pointer-events-auto ${cardBg}`}
    >
      <span
        aria-hidden="true"
        style={{ left: `${pos.arrowLeft - 5}px` }}
        className={`pointer-events-none absolute h-2.5 w-2.5 rotate-45 ${arrowBg} ${
          pos.placement === 'above'
            ? '-bottom-[6px] border-r border-b'
            : '-top-[6px] border-l border-t'
        }`}
      />
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-current/15">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${badgeClass}`}>
            {hoverTooltip.badgeKa}
          </span>
          <span dir="rtl" lang="he" className="text-xs font-bold truncate opacity-85">
            {hoverTooltip.badgeHe}
          </span>
        </div>
        {hoverTooltip.headingHe && (
          <span
            dir="rtl"
            lang="he"
            className="text-[11px] font-bold text-[#B45309] dark:text-[#F5B951] truncate max-w-[165px]"
          >
            {hoverTooltip.headingHe}
          </span>
        )}
      </div>

      <div
        dir="rtl"
        lang="he"
        style={{
          fontFamily: "'Frank Ruhl Libre', 'David Libre', 'Noto Serif Hebrew', Georgia, serif",
        }}
        className="text-sm leading-[1.7] text-right max-h-[165px] overflow-y-auto overscroll-contain pr-1"
      >
        {hoverTooltip.textHe}
      </div>

      {(hoverTooltip.textKa || hoverTooltip.textKaLoading) && (
        <div
          dir="ltr"
          lang="ka"
          className="mt-2 pt-1.5 border-t border-current/15 text-[11.5px] leading-snug opacity-95 max-h-[115px] overflow-y-auto overscroll-contain pr-1"
        >
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {hoverTooltip.textKaIsMachine && !hoverTooltip.textKaLoading && (
                <span
                  data-machine-translation-badge="true"
                  className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40"
                >
                  მანქანური თარგმანი
                </span>
              )}
            </div>
            {hoverTooltip.textHe && !hoverTooltip.textKaLoading && (
              <button
                type="button"
                data-tooltip-retranslate="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetranslate();
                }}
                title="ხელახლა თარგმნა AI-თი"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{hoverTooltip.textKaIsMachine ? 'ხელახლა AI-თი' : 'ხელახლა'}</span>
              </button>
            )}
          </div>
          {hoverTooltip.textKa && <span>{hoverTooltip.textKa}</span>}
          {hoverTooltip.textKaLoading && (
            <span className="inline-flex items-center gap-1 opacity-70 ml-1 text-[11px]">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>ითარგმნება...</span>
            </span>
          )}
        </div>
      )}

      {(hoverTooltip.onJump || hoverTooltip.onJumpSecondary) && (
        <div className="mt-2 pt-1.5 border-t border-current/15 flex items-center justify-end gap-1.5 flex-wrap">
          {hoverTooltip.onJumpSecondary && hoverTooltip.secondaryJumpLabelKa && (
            <button
              type="button"
              data-tooltip-jump-secondary="true"
              onClick={(e) => {
                e.stopPropagation();
                const fn = hoverTooltip.onJumpSecondary;
                onDismiss();
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer shadow-xs transition-colors"
            >
              {hoverTooltip.secondaryJumpLabelKa}
            </button>
          )}
          {hoverTooltip.onJump && (
            <button
              type="button"
              data-tooltip-jump="true"
              onClick={(e) => {
                e.stopPropagation();
                const fn = hoverTooltip.onJump;
                onDismiss();
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer shadow-xs transition-colors"
            >
              {hoverTooltip.jumpLabelKa || 'გადასვლა'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

