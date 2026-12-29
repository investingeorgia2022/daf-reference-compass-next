import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  buildSefariaSearchQuery,
  retrieveVerifiedTorahSources,
} from '@/server/torahRetrieval';
import {
  containsLeakedInternalToken,
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import { filterStreamDeltaText } from '@/routes/api/torah/ask';
import { formatTorahMessageForCopy } from '@/features/torahAi/formatTorahCopy';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import { TorahSourceCard } from '@/features/torahAi/TorahSourceCard';
import type { RetrievedTorahSource, TorahAiMessageRecord, VerifiedTorahCitation } from '@/features/torahAi/torahAiTypes';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Stage 8 — Georgian retrieval safety & no raw Georgian Sefaria fallback', () => {
  it('returns empty search phrase for arbitrary unmapped Georgian queries instead of sending Georgian to Sefaria', async () => {
    expect(buildSefariaSearchQuery('როგორია უცნობი სოფლის ძველი ჩვეულება?', 'halacha')).toBe('');
    expect(buildSefariaSearchQuery('ამიხსენი საოცარი ფენომენი', 'kabbalah')).toBe('');
    expect(buildSefariaSearchQuery('რატომ არის ეს ტექსტი ასე დაწერილი?', 'all')).toBe('');

    const sefariaLookup = vi.fn(async () => ({ found: false }));
    const res = await retrieveVerifiedTorahSources({
      query: 'როგორია უცნობი სოფლის ძველი ჩვეულება?',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });
    expect(sefariaLookup).not.toHaveBeenCalled();
    expect(res.sources).toHaveLength(0);
  });

  it('rejects internal tokens passed via searchTermsOverride', async () => {
    const sefariaLookup = vi.fn(async () => ({ found: false }));
    await retrieveVerifiedTorahSources({
      query: 'უცნობი შეკითხვა',
      scope: 'halacha',
      searchTermsOverride: 'RETRIEVED_SOURCES=NONE',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });
    expect(sefariaLookup).not.toHaveBeenCalled();
  });

  it('keeps Hebrew and English retrieval intact and preserves pgvector priority with Sefaria fallback', async () => {
    expect(buildSefariaSearchQuery('מה הדין של הדלקת נרות שבת?', 'halacha')).toBe('מה הדין של הדלקת נרות שבת');
    expect(buildSefariaSearchQuery('laws of candle lighting', 'halacha')).toContain('Shulchan Arukh');

    // pgvector hit used directly; Sefaria still supplements when < 4 hits
    const pgHit = {
      id: '11111111-1111-1111-1111-111111111111',
      corpus: 'halacha',
      canonical_ref: 'Shulchan Arukh, Orach Chayim 263:1',
      he_ref: 'שולחן ערוך אורח חיים רסג א',
      book: 'Shulchan Arukh, Orach Chayim',
      siman: '263',
      seif: '1',
      tradition: 'sephardic',
      ruling_kind: 'din',
      he_text: 'יהא זהיר לעשות נר יפה.',
      en_text: 'One should be careful to make a fine Shabbat candle.',
      score: 0.91,
    };

    const pgResult = await retrieveVerifiedTorahSources({
      query: 'Shabbat candles',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [pgHit],
        sefariaLookup: async () => ({ found: false }),
      },
    });
    expect(pgResult.pgvectorCount).toBe(1);
    expect(pgResult.sources[0]?.retrievalOrigin).toBe('pgvector');
    expect(pgResult.sources[0]?.canonicalRef).toBe('Shulchan Arukh, Orach Chayim 263:1');

    // When pgvector throws, gracefully falls back to Sefaria
    const fallbackResult = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      deps: {
        embedQuery: async () => {
          throw new Error('embed_down');
        },
        pgvectorQuery: async () => {
          throw new Error('pg_down');
        },
        sefariaLookup: async (args) =>
          args.ref === 'Berakhot 2a'
            ? {
                found: true,
                ref: 'Berakhot 2a',
                textHe: 'מאימתי קורין את שמע בערבית',
                textEn: 'From when do we recite Shema in the evening?',
              }
            : { found: false },
      },
    });
    expect(fallbackResult.pgvectorCount).toBe(0);
    expect(fallbackResult.sefariaCount).toBe(1);
    expect(fallbackResult.usedFallback).toBe(true);
    expect(fallbackResult.sources[0]?.canonicalRef).toBe('Berakhot 2a');
  });

  it('rejects partially verified Sefaria candidates from the verified retrieval set', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) =>
          args.ref === 'Berakhot 2a'
            ? {
                found: true,
                ref: 'Berakhot 2a',
                textHe: 'מאימתי קורין את שמע בערבית',
                textEn: 'From when do we recite Shema in the evening?',
                verificationStatus: 'partially_verified',
                decision: 'partial_match',
              }
            : { found: false, verificationStatus: 'unverified' },
      },
    });

    expect(result.sefariaCount).toBe(0);
    expect(result.sources).toHaveLength(0);
    expect(result.usedFallback).toBe(false);
  });

  it('scores direct and term-matching Sefaria hits higher than tangential hits', async () => {
    const res = await retrieveVerifiedTorahSources({
      query: 'Orach Chayim 253 warming food Shabbat',
      scope: 'halacha',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => {
          if (args.query) {
            return {
              found: true,
              ref: 'Genesis 1:1',
              textHe: 'בראשית ברא אלהים',
              textEn: 'In the beginning God created.',
              sources: [{ ref: 'Shulchan Arukh, Orach Chayim 253:1' }],
            };
          }
          if (args.ref?.includes('253')) {
            return {
              found: true,
              ref: 'Shulchan Arukh, Orach Chayim 253:1',
              textHe: 'כירה שהסיקוה בקש ובגבבא',
              textEn: 'A stove heated for Shabbat food warming.',
            };
          }
          return { found: false };
        },
      },
    });
    const saHit = res.sources.find((s) => s.canonicalRef.includes('253'));
    const genHit = res.sources.find((s) => s.canonicalRef === 'Genesis 1:1');
    expect(saHit).toBeDefined();
    expect(genHit).toBeDefined();
    expect((saHit?.score ?? 0)).toBeGreaterThan(genHit?.score ?? 0);
  });
});

describe('Stage 8 — Internal-token leak prevention & strict citation validation', () => {
  it('detects =NONE, :NONE, [[TORAH_META_JSON]], and diagnostic keys in validator and SSE stream', () => {
    expect(containsLeakedInternalToken('RETRIEVED_SOURCES=NONE')).toBe(true);
    expect(containsLeakedInternalToken('status: NONE')).toBe(true);
    expect(containsLeakedInternalToken('result = NONE')).toBe(true);
    expect(containsLeakedInternalToken('[[TORAH_META_JSON]]')).toBe(true);
    expect(containsLeakedInternalToken('droppedUnverifiedRefs: []')).toBe(true);
    expect(containsLeakedInternalToken('Normal Torah explanation in Georgian.')).toBe(false);

    expect(filterStreamDeltaText('RETRIEVED_SOURCES=NONE\nგამარჯობა მეგობარო.\n')).toBe(
      'გამარჯობა მეგობარო.',
    );
    expect(filterStreamDeltaText('status: NONE. Safe sentence remains.')).toBe(
      'Safe sentence remains.',
    );
  });

  it('sanitizes nested metadata fields and strips expanded unverified prose citations', () => {
    const retrieved: RetrievedTorahSource[] = [
      {
        sourceId: 'S1',
        canonicalRef: 'Berakhot 2a',
        corpus: 'talmud',
        book: 'Berakhot',
        tradition: 'general',
        rulingKind: 'din',
        heText: 'מאימתי קורין את שמע בערבית',
        enText: 'From when may one recite Shema in the evening?',
        sourceUrl: 'https://www.sefaria.org/Berakhot.2a',
        retrievalOrigin: 'sefaria',
        score: 0.9,
      },
    ];

    const raw =
      'According to Berakhot 2a [S1], we recite evening Shema. Also see Tur Orach Chayim 253:1 and Igrot Moshe Orach Chayim 1:1 and Rashi on Berakhot 2a.\n' +
      `${TORAH_META_DELIMITER}` +
      JSON.stringify({
        citations: [{ sourceId: 'S1', quoteType: 'paraphrase' }, { sourceId: 'S99', canonicalRef: 'Fake 99a' }],
        rulingBreakdown: {
          din: 'RETRIEVED_SOURCES=NONE',
          minhag: 'Valid custom note.',
        },
        conflicts: [
          {
            topic: 'Timing',
            authorities: ['RETRIEVED_SOURCES=NONE', 'Sages'],
            summary: 'status = NONE. Real disagreement summary.',
            sourceIds: ['S1'],
          },
        ],
        followUps: ['RETRIEVED_SOURCES=NONE', 'What does the Mishnah add on Berakhot 2a?'],
        uncertaintyNote: 'status: NONE',
      }) +
      `${TORAH_META_END_DELIMITER}`;

    const out = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: retrieved,
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(out.verificationStatus).toBe('partial');
    expect(out.citations).toHaveLength(1);
    expect(out.answer).toContain('Berakhot 2a');
    expect(out.answer).not.toContain('Tur Orach Chayim 253:1');
    expect(out.answer).not.toContain('Igrot Moshe Orach Chayim 1:1');
    expect(out.answer).not.toContain('Rashi on Berakhot 2a');
    expect(out.rulingBreakdown.din).toBeUndefined();
    expect(out.rulingBreakdown.minhag).toBeUndefined();
    expect(out.conflicts?.[0]?.authorities).toEqual(['Sages']);
    expect(out.conflicts?.[0]?.summary).toBe('Real disagreement summary.');
    expect(out.followUps).toEqual(['What does the Mishnah add on Berakhot 2a?']);
    expect(out.uncertaintyNote).not.toMatch(/NONE|RETRIEVED_SOURCES/i);
  });

  it('returns insufficient verification and honest uncertainty when no sources are retrieved', () => {
    const out = validateAndBuildTorahAnswer({
      rawOutput: `RETRIEVED_SOURCES=NONE\n${TORAH_META_DELIMITER}{"citations":[{"sourceId":"S1","canonicalRef":"Shabbat 2a"}]}${TORAH_META_END_DELIMITER}`,
      retrievedSources: [],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-flash-lite-latest',
      pgvectorCount: 0,
      sefariaCount: 0,
    });
    expect(out.verificationStatus).toBe('insufficient');
    expect(out.citations).toHaveLength(0);
    expect(out.answer).not.toMatch(/RETRIEVED_SOURCES|NONE/i);
    expect(out.uncertaintyNote).toContain('Sefaria');
  });
});

describe('Stage 8 — Copy guard & Hebrew source audio read-aloud button', () => {
  it('formatTorahMessageForCopy does not crash when teacherEvaluation.sourceIds is undefined', () => {
    const msg: TorahAiMessageRecord = {
      id: 'm1',
      role: 'assistant',
      content: 'Main answer',
      citations: [],
      followUps: [],
      createdAt: new Date().toISOString(),
      teacherEvaluation: {
        phase: 'prompt',
        studyLevel: 'beginner',
        hint: 'Check the first line',
        answerRevealed: false,
        sourceIds: undefined as unknown as string[],
      },
    };
    const copied = formatTorahMessageForCopy(msg, getTorahAiStrings('ka'));
    expect(copied).toContain('Main answer');
    expect(copied).toContain('Check the first line');
  });

  it('renders Hebrew audio read-aloud button on TorahSourceCard and invokes callback', () => {
    const cit: VerifiedTorahCitation = {
      sourceId: 'S1',
      index: 1,
      canonicalRef: 'Berakhot 2a',
      heRef: 'ברכות ב א',
      book: 'Berakhot',
      corpus: 'talmud',
      tradition: 'general',
      rulingKind: 'din',
      quoteType: 'paraphrase',
      heText: 'מאימתי קורין את שמע בערבית',
      verified: true,
      retrievalOrigin: 'sefaria',
      sourceUrl: 'https://www.sefaria.org/Berakhot.2a',
    };
    const onSpeakHebrew = vi.fn();
    render(
      <TorahSourceCard
        citation={cit}
        strings={getTorahAiStrings('ka')}
        isSaved={false}
        onSave={vi.fn()}
        onSpeakHebrew={onSpeakHebrew}
      />,
    );
    const btn = screen.getByTestId('torah-source-tts-he-S1');
    expect(btn).toBeTruthy();
    expect(btn.textContent).toContain('ებრაული აუდიო');
    fireEvent.click(btn);
    expect(onSpeakHebrew).toHaveBeenCalledWith(
      'source-he-S1-Berakhot 2a',
      'מאימתי קורין את שמע בערבית',
    );
  });
});
