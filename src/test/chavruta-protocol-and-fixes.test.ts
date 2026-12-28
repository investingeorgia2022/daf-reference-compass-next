import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CursorSyncGuard,
  RequestGenerationTracker,
  SpokenWaitGuard,
  buildSafeChavrutaLogEntry,
  chavrutaTelemetry,
  getChavrutaWorkStageLabel,
  rankAndVerifySefariaCandidates,
  routeChavrutaIntent,
  verifyClaimAgainstSource,
} from '../features/chavruta/chavrutaProtocol';
import {
  CALENDAR_END_YEAR,
  CALENDAR_START_YEAR,
  buildCalendarFactBlockForQuery,
  verifyHebrewDateWeekdays,
} from '../server/hebrewCalendarVerifier';
import {
  ChavrutaReadingSyncController,
  clearChavrutaReadingHighlights,
  findNextMatchingOnScreenToken,
  invalidateChavrutaReadingIndex,
  normalizeSyncWord,
} from '../features/chavruta/readingSyncHighlighter';
import { validateAndParseSourceRef } from '../features/chavruta/sourceNavigation';
import { lookupSefariaSourceServer } from '../server/chavrutaLiveBridge';

describe('Chavruta Live intent router', () => {
  it('routes Georgian topic pivot away from active daf with a brand new topicId', () => {
    const decision = routeChavrutaIntent('სხვა თემა მაინტერესებს, შაბათის სანთლებზე მითხარი', {
      currentTopicId: 'berakhot-2a',
      hasActiveDafCursor: true,
      cursorActiveForTopic: true,
    });
    expect(decision.intent).toBe('topic_pivot');
    expect(decision.topicId).not.toBe('berakhot-2a');
    expect(decision.includeActiveDaf).toBe(false);
    expect(decision.sourcesToConsult).not.toContain('active_daf');
  });

  it('routes active-line requests to the active daf cursor', () => {
    const decision = routeChavrutaIntent('აქედან დაიწყე მსჯელობა ამ ხაზზე', {
      currentTopicId: 'berakhot-2a',
      hasActiveDafCursor: true,
      cursorActiveForTopic: true,
    });
    expect(decision.intent).toBe('active_daf');
    expect(decision.includeActiveDaf).toBe(true);
    expect(decision.sourcesToConsult[0]).toBe('active_daf');
  });

  it('prefers embedded Sefaria split-view when Sefaria is requested even for Talmud refs', () => {
    const decision = routeChavrutaIntent('გამიხსენი ბერახოთ 2ა სეფარიაში', {
      currentTopicId: 'berakhot-2a',
      hasActiveDafCursor: true,
      cursorActiveForTopic: true,
    });
    expect(decision.prefersEmbeddedSefaria).toBe(true);
  });

  it('routes calendar halacha queries to calendar verifier', () => {
    const decision = routeChavrutaIntent('Can 10 Tevet fall on Shabbat?', {
      currentTopicId: 'berakhot-2a',
      hasActiveDafCursor: true,
      cursorActiveForTopic: true,
    });
    expect(decision.intent).toBe('calendar_halacha');
    expect(decision.sourcesToConsult).toContain('calendar');
  });

  it('keeps explicit source citations on direct Sefaria lookup without calendar check', () => {
    const decision = routeChavrutaIntent('Rambam Hilchot Shabbat 1:1', {
      currentTopicId: 't1',
      hasActiveDafCursor: true,
      cursorActiveForTopic: false,
    });
    expect(decision.intent).toBe('exact_source');
    expect(decision.sourcesToConsult).not.toContain('calendar');
    expect(decision.sourcesToConsult).toContain('sefaria_direct');
  });
});

describe('Source ranking and claim-level verification', () => {
  it('never blindly picks sources[0] when candidates are unverified or ambiguous', () => {
    const outcome = rankAndVerifySefariaCandidates(
      [
        { ref: 'Random Commentary 1:1', snippet: 'unrelated text about farming', url: 'https://www.sefaria.org/Random_Commentary.1.1' },
        { ref: 'Other Midrash 2:3', snippet: 'another unrelated passage', url: 'https://www.sefaria.org/Other_Midrash.2.3' },
      ],
      { requestedRef: 'Shulchan Arukh Orach Chayim 550', query: 'fasting laws' }
    );
    expect(outcome.decision).toBe('ambiguous');
    expect(outcome.selected).toBeUndefined();
  });

  it('selects a verified candidate when work, identifier, and snippet overlap match', () => {
    const outcome = rankAndVerifySefariaCandidates(
      [
        {
          ref: 'Wrong Book 99:1',
          snippet: 'something unrelated',
          url: 'https://www.sefaria.org/Wrong_Book.99.1',
        },
        {
          ref: 'Berakhot 2a',
          snippet: 'מאימתי קורין את שמע בערבית משעה שהכהנים נכנסים',
          url: 'https://www.sefaria.org/Berakhot.2a',
          versionTitle: 'Wikisource Talmud Bavli',
        },
      ],
      {
        requestedRef: 'Berakhot 2a',
        query: 'מאימתי קורין את שמע',
      }
    );
    expect(outcome.decision).toBe('verified_match');
    expect(outcome.selected?.ref).toBe('Berakhot 2a');
    expect(outcome.selected?.status).toBe('verified');
  });

  it('classifies verbatim quotes as verified, paraphrases as partially_verified, and unsupported as unverified', () => {
    const sourceText = 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִית מִשָּׁעָה שֶׁהַכֹּהֲנִים נִכְנָסִים';
    expect(
      verifyClaimAgainstSource('מאימתי קורין את שמע', sourceText, {
        hasWorkMatch: true,
        versionTitle: 'Wikisource',
      }).status
    ).toBe('verified');

    expect(
      verifyClaimAgainstSource('מאימתי קורין שמע ערבית משעה שהכהנים', sourceText, {
        hasWorkMatch: true,
      }).status
    ).toBe('partially_verified');

    expect(
      verifyClaimAgainstSource('אמר רבי יוחנן משפט לגמרי אחר', sourceText, {
        hasWorkMatch: true,
      }).status
    ).toBe('unverified');
  });
});

describe('Race-condition, cursor sequence, and spoken-wait guards', () => {
  it('discards late responses from older requestId/generationId', () => {
    const tracker = new RequestGenerationTracker();
    const r1 = tracker.beginRequest('q');
    expect(tracker.isCommitAllowed(r1.requestId, r1.generationId)).toBe(true);

    tracker.bumpGeneration();
    const r2 = tracker.beginRequest('q');
    expect(tracker.isCommitAllowed(r1.requestId, r1.generationId)).toBe(false);
    expect(tracker.isCommitAllowed(r2.requestId, r2.generationId)).toBe(true);
    expect(tracker.discardedStaleCount).toBe(1);
  });

  it('rejects stale cursor sequences and invalidates cleanly on page change', () => {
    const guard = new CursorSyncGuard();
    const s1 = guard.allocateSequence();
    const s2 = guard.allocateSequence();

    expect(
      guard.acceptCursor({
        sessionId: 'sess-1',
        documentId: 'Berakhot',
        pageId: '2a',
        sequence: s2,
        timestamp: 2000,
        sourceId: 'Berakhot:2a',
        lineTextHe: 'מאימתי קורין את שמע',
      }).accepted
    ).toBe(true);

    // Out-of-order earlier sequence must be rejected.
    expect(
      guard.acceptCursor({
        sessionId: 'sess-1',
        documentId: 'Berakhot',
        pageId: '2a',
        sequence: s1,
        timestamp: 2001,
        sourceId: 'Berakhot:2a',
        lineTextHe: 'stale line',
      }).accepted
    ).toBe(false);

    // Page change invalidates the old cursor cleanly.
    expect(guard.invalidateForPageChange('Berakhot', '2b')).toBe(true);
    expect(guard.current).toBeNull();
  });

  it('allows at most ONE spoken wait notice per requestId', () => {
    const guard = new SpokenWaitGuard();
    expect(guard.shouldEmitSpokenNotice('req-1', 1500)).toBe(false);
    expect(guard.shouldEmitSpokenNotice('req-1', 2500)).toBe(true);
    expect(guard.shouldEmitSpokenNotice('req-1', 4500)).toBe(false);
    expect(guard.shouldEmitSpokenNotice('req-2', 2500)).toBe(true);
  });
});

describe('Calendar limitations & year-range disclosure', () => {
  it('flags years outside 2020-2080 as outOfRange with UTC limitation metadata', () => {
    const res = verifyHebrewDateWeekdays('Tevet', 10, 2099);
    expect(res.found).toBe(false);
    expect(res.outOfRange).toBe(true);
    expect(res.timeZoneUsed).toBe('UTC');
    expect(res.yearRange).toBe(`${CALENDAR_START_YEAR}-${CALENDAR_END_YEAR}`);
    expect(res.limitations.length).toBeGreaterThan(0);
  });

  it('includes honest limitation disclosures in buildCalendarFactBlockForQuery', () => {
    const block = buildCalendarFactBlockForQuery('Can 10 Tevet fall on Shabbat?');
    expect(block).not.toBeNull();
    expect(block!.note).toContain('UTC');
    expect(block!.note).toContain(`${CALENDAR_START_YEAR}-${CALENDAR_END_YEAR}`);
    expect(block!.note).toContain('Known Calendar Limitations');
  });
});

describe('Embedded Sefaria source kind preservation', () => {
  it('preserves kind === "sefaria" even when ref resolves to a local Talmud daf', () => {
    const parsed = validateAndParseSourceRef('Berakhot 2a', 'sefaria', 'in_app');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.kind).toBe('sefaria');
      expect(parsed.localTalmud?.tractateId).toBe('Berakhot');
      expect(parsed.localTalmud?.dafId).toBe('2a');
    }
  });
});

describe('lookupSefariaSourceServer cache key, ambiguity, and timeout safety', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    chavrutaTelemetry.reset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('separates cache entries by lang/version so different editions do not collide', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/api/texts/')) {
        return new Response(
          JSON.stringify({
            ref: 'Berakhot 2a:1',
            heRef: 'ברכות ב׳ א:א',
            he: url.includes('EditionA') ? 'מאימתי קורין א' : 'מאימתי קורין ב',
            text: url.includes('EditionA') ? 'From when A' : 'From when B',
            versionTitle: url.includes('EditionA') ? 'EditionA' : 'EditionB',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const a = await lookupSefariaSourceServer({
      ref: 'Berakhot 2a:1',
      lang: 'he',
      version: 'EditionA',
    });
    const b = await lookupSefariaSourceServer({
      ref: 'Berakhot 2a:1',
      lang: 'he',
      version: 'EditionB',
    });
    expect(a.found).toBe(true);
    expect(b.found).toBe(true);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(chavrutaTelemetry.snapshot().sefariaSuccesses).toBeGreaterThanOrEqual(2);
  });

  it('returns ambiguous unverified result instead of blind first search hit', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          hits: {
            hits: [
              {
                _source: { ref: 'Unrelated Book 1:1' },
                highlight: { exact: ['nothing matching here'] },
              },
              {
                _source: { ref: 'Another Book 2:2' },
                highlight: { exact: ['totally different sentence'] },
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as typeof fetch;

    const res = await lookupSefariaSourceServer({ query: 'shabbat candle lighting blessing' });
    expect(res.found).toBe(false);
    expect(res.decision).toBe('ambiguous');
    expect(res.verificationStatus).toBe('unverified');
  });
});

describe('Speech alignment, bidi/final letters, rolling Hebrew buffer & caching', () => {
  beforeEach(() => {
    chavrutaTelemetry.reset();
    document.body.innerHTML = '';
    clearChavrutaReadingHighlights();
  });

  afterEach(() => {
    clearChavrutaReadingHighlights();
  });

  it('strips bidi marks and nikud while preserving Hebrew final letters', () => {
    expect(normalizeSyncWord('\u200Fקֹורִין\u200E')).toBe('קורין');
    expect(normalizeSyncWord('שְׁלָמִים,')).toBe('שלמים');
    expect(normalizeSyncWord('לֶךְ!')).toBe('לך');
    // Final nun/mem/kaf must remain distinct from medial forms.
    expect(normalizeSyncWord('מָן')).not.toBe(normalizeSyncWord('מָנ'));
  });

  it('reuses cached DOM index across words and matches short Hebrew words with context', () => {
    const root = document.createElement('div');
    root.id = 'daf-section-gemara';
    const p = document.createElement('p');
    p.textContent = 'מאימתי קורין את שמע בערבית משעה שהכהנים נכנסים לאכול בתרומתן';
    root.appendChild(p);
    document.body.appendChild(root);

    const first = findNextMatchingOnScreenToken('מאימתי', null, -1, ['מאימתי']);
    expect(first).not.toBeNull();
    expect(first?.tokenIndex).toBe(0);
    const buildsAfterFirst = chavrutaTelemetry.snapshot().indexBuilds;

    // Second lookup must reuse the cached index (no rebuild).
    const second = findNextMatchingOnScreenToken('את', first!.block.el, first!.tokenIndex, [
      'קורין',
      'את',
    ]);
    expect(second).not.toBeNull();
    expect(second?.token.norm).toBe('את');
    expect(chavrutaTelemetry.snapshot().indexBuilds).toBe(buildsAfterFirst);

    // Explicit invalidation triggers a fresh rebuild on next lookup.
    invalidateChavrutaReadingIndex();
    const third = findNextMatchingOnScreenToken('שמע', second!.block.el, second!.tokenIndex, [
      'את',
      'שמע',
    ]);
    expect(third).not.toBeNull();
    expect(chavrutaTelemetry.snapshot().indexBuilds).toBe(buildsAfterFirst + 1);
  });

  it('survives Georgian interjections between quoted Hebrew words via rolling buffer', () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement('div');
      root.id = 'daf-section-gemara';
      const p = document.createElement('p');
      p.textContent = 'מאימתי קורין את שמע בערבית משעה שהכהנים נכנסים';
      root.appendChild(p);
      document.body.appendChild(root);

      const seenWords: string[] = [];
      const handler = (evt: Event) => {
        const d = (evt as CustomEvent<{ active?: boolean; word?: string }>).detail;
        if (d.active && d.word) seenWords.push(d.word);
      };
      window.addEventListener('talmud-chavruta-reading-sync', handler);

      const ctrl = new ChavrutaReadingSyncController(() => 0);
      ctrl.enqueueChunk('მარტივად ვთქვათ מאימתי קורין აქ გემარა ამბობს את שמע בערבית');
      vi.advanceTimersByTime(6000);

      expect(seenWords).toContain('מאימתי');
      expect(seenWords).toContain('שמע');
      expect(seenWords).toContain('בערבית');
      window.removeEventListener('talmud-chavruta-reading-sync', handler);
      ctrl.clear();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Privacy-safe logging & localized work stage labels', () => {
  it('never leaks transcript text or PII in structured log entries', () => {
    const entry = buildSafeChavrutaLogEntry({
      requestId: 'req-42',
      stage: 'sefaria_lookup',
      durationMs: 123.4,
      status: 'verified',
      errorType: 'none',
    });
    expect(entry).toEqual({
      scope: 'chavruta-live',
      stage: 'sefaria_lookup',
      requestId: 'req-42',
      durationMs: 123,
      errorType: 'none',
      status: 'verified',
    });
    expect('text' in entry).toBe(false);
    expect('transcript' in entry).toBe(false);
  });

  it('provides localized Georgian, Hebrew, and English work stage labels', () => {
    expect(getChavrutaWorkStageLabel('thinking', 'ka')).toBe('ვფიქრობ...');
    expect(getChavrutaWorkStageLabel('verifying', 'ka')).toBe('ვამოწმებ წყაროს...');
    expect(getChavrutaWorkStageLabel('thinking', 'he')).toBe('חושב...');
    expect(getChavrutaWorkStageLabel('retrieving', 'en')).toBe('Loading source...');
  });
});
