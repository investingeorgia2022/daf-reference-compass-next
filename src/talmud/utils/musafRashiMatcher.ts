import {
  normalizeHebrewWord,
  wordsMatch,
  abbreviationSpan,
  readingOrder,
  type DhHotspotLike,
  type DhHotspotRole,
} from './dibburHamatchilMatcher';

export interface MusafRashiHotspot extends DhHotspotLike {
  marginCommType?: string;
}

export interface MusafRashiLink<T extends MusafRashiHotspot = MusafRashiHotspot> {
  key: string;
  dhTextHe: string;
  entryTextHe: string;
  dhSpots: T[];
  entrySpots: T[];
  mainSpots: T[];
  headingSpots: T[];
}

export interface MusafRashiAnalysis<T extends MusafRashiHotspot = MusafRashiHotspot> {
  links: MusafRashiLink<T>[];
  headingSpots: T[];
  /** Gemara/Mishnah spots that have Musaf Rashi AND NO regular Rashi (receive subtle dotted underline). */
  musafOnlyMainIds: Set<string>;
  /** Musaf Rashi opening spots whose Gemara quote has NO regular Rashi (receive subtle dotted underline). */
  musafOnlyDhIds: Set<string>;
  /** Lookup from any Musaf Rashi entry hotspot id -> its link (for jumping back to Gemara). */
  byCommSpotId: Map<string, MusafRashiLink<T>>;
  /** Lookup from any Gemara/Mishnah main hotspot id -> all overlapping Musaf Rashi links. */
  byMainSpotId: Map<string, MusafRashiLink<T>>;
}

function isEndPunctWord(spot: MusafRashiHotspot): boolean {
  if (spot.stopAfter === '.' || spot.stopAfter === ':') return true;
  const w = String(spot.word || '').trim();
  return /[.:]["'״׳]?$/.test(w);
}

function isEtcToken(word: string): boolean {
  const clean = normalizeHebrewWord(word).replace(/["'״׳]/g, '');
  return clean === 'וכו' || clean === 'וגו' || clean === 'כו' || clean === 'וגומר';
}

function getMedianBodyHeight(spots: MusafRashiHotspot[]): number {
  const hs = spots
    .map((s) => s.glyphH)
    .filter((v): v is number => typeof v === 'number' && v > 4)
    .sort((a, b) => a - b);
  if (hs.length === 0) return 7.68;
  return hs[Math.floor(hs.length * 0.5)] || 7.68;
}

/**
 * Extract Musaf Rashi (`מוסף רש״י`) heading + individual entries from right-margin spots
 * and align each entry's Dibbur Hamatchil opening against Gemara/Mishnah words.
 */
export function buildMusafRashiLinks<T extends MusafRashiHotspot>(
  hotspots: T[],
  dibburRoles?: ReadonlyMap<string, DhHotspotRole>
): MusafRashiAnalysis<T> {
  const musafMarginSpots = readingOrder(
    hotspots.filter((h) => h.section === 'margin' && h.marginCommType === 'musaf-rashi')
  );

  const headingSpots: T[] = [];
  const bodySpots: T[] = [];

  if (musafMarginSpots.length === 0) {
    return {
      links: [],
      headingSpots,
      musafOnlyMainIds: new Set(),
      musafOnlyDhIds: new Set(),
      byCommSpotId: new Map(),
      byMainSpotId: new Map(),
    };
  }

  // Heading sits at the top row of the Musaf Rashi block (contains מוסף / רש"י or tall >= 10pt typeface).
  const firstRowId = musafMarginSpots[0]?.rowId;
  const firstTopPct = musafMarginSpots[0]?.topPct ?? 0;
  for (const s of musafMarginSpots) {
    const isHeadingRow =
      s.rowId === firstRowId ||
      Math.abs(s.topPct - firstTopPct) <= 1.2 ||
      ((s.glyphH ?? 0) >= 10.0 && (s.word.includes('מוסף') || s.word.includes('רש') || s.word === '"'));
    if (isHeadingRow) {
      headingSpots.push(s);
    } else {
      bodySpots.push(s);
    }
  }

  if (bodySpots.length === 0) {
    return {
      links: [],
      headingSpots,
      musafOnlyMainIds: new Set(),
      musafOnlyDhIds: new Set(),
      byCommSpotId: new Map(),
      byMainSpotId: new Map(),
    };
  }

  const medianH = getMedianBodyHeight(bodySpots);
  const isDhTypeface = (s: T) => typeof s.glyphH === 'number' && s.glyphH >= medianH * 1.022;

  // Segment bodySpots into distinct Musaf Rashi entries.
  const entries: Array<{ dhSpots: T[]; entrySpots: T[] }> = [];
  let currentEntry: T[] = [];
  let prevEndedEntry = true;

  for (let i = 0; i < bodySpots.length; i++) {
    const s = bodySpots[i];
    const prev = i > 0 ? bodySpots[i - 1] : null;
    const prevWasCiteClose = Boolean(prev && /\)[.:]?$/.test(prev.word.trim()));
    const prevHadEnd = Boolean(prev && (prev.stopAfter === ':' || /:\s*$/.test(prev.word) || (prevWasCiteClose && prev.word.includes('.'))));
    const startsWithDhFont = isDhTypeface(s) && (!prev || !isDhTypeface(prev) || prevHadEnd || prevEndedEntry);

    if (currentEntry.length >= 2 && (prevHadEnd || startsWithDhFont)) {
      entries.push(splitEntryDh(currentEntry, isDhTypeface));
      currentEntry = [];
    }
    currentEntry.push(s);
    prevEndedEntry = prevHadEnd || isEndPunctWord(s);
  }
  if (currentEntry.length > 0) {
    entries.push(splitEntryDh(currentEntry, isDhTypeface));
  }

  // Main text words in reading order (Mishnah + Gemara, excluding small reference markers)
  const mainSpots = readingOrder(
    hotspots.filter((h) => (h.section === 'gemara' || h.section === 'mishnah') && !h.isSmallMarker)
  );

  const links: MusafRashiLink<T>[] = [];
  const byCommSpotId = new Map<string, MusafRashiLink<T>>();
  const byMainSpotId = new Map<string, MusafRashiLink<T>>();
  const musafOnlyMainIds = new Set<string>();
  const musafOnlyDhIds = new Set<string>();

  for (let eIdx = 0; eIdx < entries.length; eIdx++) {
    const { dhSpots, entrySpots } = entries[eIdx];
    const queryWords = dhSpots
      .map((s) => ({
        spot: s,
        norm: normalizeHebrewWord(s.word),
      }))
      .filter((q) => q.norm.length > 0 && !isEtcToken(q.norm));

    if (queryWords.length === 0) continue;

    // Locate the best matching sequence in mainSpots using wordsMatch & abbreviationSpan.
    let bestMatch: { start: number; end: number; matchedCount: number } | null = null;
    const minReq = queryWords.length === 1 ? 1 : Math.min(2, queryWords.length);

    for (let mStart = 0; mStart < mainSpots.length; mStart++) {
      // Allow up to 1 abbreviation span at start or exact word match
      let qi = 0;
      let mi = mStart;
      let matched = 0;
      let gaps = 0;

      const firstQ = queryWords[0].norm;
      const firstM = normalizeHebrewWord(mainSpots[mStart].word);
      if (!wordsMatch(firstQ, firstM, queryWords[0].spot.quoteAfter, mainSpots[mStart].quoteAfter)) {
        // Also check multi-word abbreviation match (e.g. ר"ל <-> רב לוי)
        const abbrLeft = abbreviationSpan(firstQ, mainSpots.slice(mStart, mStart + 4).map((x) => normalizeHebrewWord(x.word)), 0);
        if (abbrLeft > 0) {
          qi = 1;
          mi = mStart + abbrLeft;
          matched = 1;
        } else {
          continue;
        }
      } else {
        qi = 1;
        mi = mStart + 1;
        matched = 1;
      }

      let lastMatchedMi = mi - 1;
      while (qi < queryWords.length && mi < mainSpots.length && gaps <= 2) {
        const qNorm = queryWords[qi].norm;
        const mNorm = normalizeHebrewWord(mainSpots[mi].word);
        if (!mNorm) {
          mi++;
          continue;
        }
        if (wordsMatch(qNorm, mNorm, queryWords[qi].spot.quoteAfter, mainSpots[mi].quoteAfter)) {
          matched++;
          lastMatchedMi = mi;
          qi++;
          mi++;
        } else {
          const abbr = abbreviationSpan(qNorm, mainSpots.slice(mi, mi + 4).map((x) => normalizeHebrewWord(x.word)), 0);
          if (abbr > 0) {
            matched++;
            lastMatchedMi = mi + abbr - 1;
            qi++;
            mi += abbr;
          } else {
            gaps++;
            mi++;
          }
        }
      }

      if (matched >= minReq) {
        // Single-word match only accepted when >= 4 Hebrew letters (avoid random 2-letter function words)
        if (matched === 1 && queryWords[0].norm.replace(/["'״׳]/g, '').length < 4) continue;
        const spanLen = lastMatchedMi - mStart + 1;
        if (spanLen > queryWords.length + 3) continue;
        if (
          !bestMatch ||
          matched > bestMatch.matchedCount ||
          (matched === bestMatch.matchedCount && spanLen < bestMatch.end - bestMatch.start + 1)
        ) {
          bestMatch = { start: mStart, end: lastMatchedMi, matchedCount: matched };
        }
      }
    }

    const matchedMainSpots = bestMatch ? mainSpots.slice(bestMatch.start, bestMatch.end + 1) : [];
    const key = `musaf-${eIdx}`;
    const link: MusafRashiLink<T> = {
      key,
      dhTextHe: dhSpots.map((s) => s.word).join(' ').trim(),
      entryTextHe: entrySpots.map((s) => s.word).join(' ').trim(),
      dhSpots,
      entrySpots,
      mainSpots: matchedMainSpots,
      headingSpots,
    };
    links.push(link);

    for (const s of entrySpots) {
      byCommSpotId.set(s.id, link);
    }
    if (matchedMainSpots.length > 0) {
      for (const m of matchedMainSpots) {
        if (!byMainSpotId.has(m.id)) {
          byMainSpotId.set(m.id, link);
        }
      }
      const hasRegularRashi = matchedMainSpots.some((m) => Boolean(dibburRoles?.get(m.id)?.rashi));
      if (!hasRegularRashi) {
        for (const m of matchedMainSpots) {
          musafOnlyMainIds.add(m.id);
        }
        for (const d of dhSpots) {
          musafOnlyDhIds.add(d.id);
        }
      }
    }
  }

  return {
    links,
    headingSpots,
    musafOnlyMainIds,
    musafOnlyDhIds,
    byCommSpotId,
    byMainSpotId,
  };
}

function splitEntryDh<T extends MusafRashiHotspot>(
  entrySpots: T[],
  isDhTypeface: (s: T) => boolean
): { dhSpots: T[]; entrySpots: T[] } {
  const dhSpots: T[] = [];
  const startsDistinct = entrySpots.length > 0 && isDhTypeface(entrySpots[0]);
  for (let i = 0; i < entrySpots.length && i < 8; i++) {
    const s = entrySpots[i];
    if (i > 0 && startsDistinct && !isDhTypeface(s) && dhSpots.length > 0) break;
    dhSpots.push(s);
    if (s.stopAfter === '.' || /\.[)\]"'״׳]?$/.test(s.word.trim())) break;
  }
  if (dhSpots.length === 0 && entrySpots.length > 0) {
    dhSpots.push(entrySpots[0]);
  }
  return { dhSpots, entrySpots };
}
