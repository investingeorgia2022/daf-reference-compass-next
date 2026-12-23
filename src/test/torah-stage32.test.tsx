import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { formatTorahMessageForCopy } from '@/features/torahAi/formatTorahCopy';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import { TorahAiWorkspace } from '@/features/torahAi/TorahAiWorkspace';
import { TorahOpinionCards } from '@/features/torahAi/TorahOpinionCards';
import {
  classifyAndSegmentSourcePassage,
  detectClaimedAuthorityRole,
} from '@/features/torahAi/torahOpinionAttribution';
import type {
  RetrievedTorahSource,
  TorahAiMessageRecord,
  VerifiedTorahCitation,
} from '@/features/torahAi/torahAiTypes';
import { checkTorahRateLimit, resetTorahRateLimitsForTest } from '@/server/torahAiAuth';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
}));

const MIXED_SA_SOURCE: RetrievedTorahSource = {
  sourceId: 'S1',
  corpus: 'halacha',
  canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
  heRef: 'שולחן ערוך, אורח חיים רנ״ג א׳',
  book: 'Shulchan Arukh, Orach Chayim',
  siman: '253',
  seif: '1',
  tradition: 'general',
  rulingKind: 'din',
  sourceLayer: 'original',
  authorityRank: 60,
  heText:
    'כִּירָה שֶׁהִסִּיקוּהָ בְּקַשׁ וְגַבָּבָא נוֹתְנִין עָלֶיהָ תַּבְשִׁיל מְבוּשָּׁל כָּל צָרְכּוֹ. הַגָּה: וְיֵשׁ אוֹמְרִים שֶׁמּוּתָּר אֲפִילּוּ בְּאֵינָהּ גְּרוּפָה וּקְטוּמָה.',
  enText:
    'A stove fueled with straw may hold fully cooked food. Gloss: Some permit even when unswept and uncovered.',
  sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1',
  retrievalOrigin: 'sefaria',
  score: 0.96,
};

const MECHABER_ONLY_SOURCE: RetrievedTorahSource = {
  sourceId: 'S2',
  corpus: 'halacha',
  canonicalRef: 'Shulchan Arukh, Orach Chayim 4:1',
  heRef: 'שולחן ערוך, אורח חיים ד׳ א׳',
  book: 'Shulchan Arukh, Orach Chayim',
  siman: '4',
  seif: '1',
  tradition: 'sephardic',
  rulingKind: 'din',
  sourceLayer: 'original',
  authorityRank: 60,
  heText: 'ירחוץ ידיו ויברך על נטילת ידים.',
  enText: 'One washes their hands and recites the blessing.',
  sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.4.1',
  retrievalOrigin: 'sefaria',
  score: 0.9,
};

const REMA_ONLY_SOURCE: RetrievedTorahSource = {
  sourceId: 'S3',
  corpus: 'halacha',
  canonicalRef: 'Rema, Orach Chayim 253:2',
  heRef: 'רמ״א, אורח חיים רנ״ג ב׳',
  book: 'Shulchan Arukh, Orach Chayim',
  siman: '253',
  seif: '2',
  tradition: 'ashkenazi',
  rulingKind: 'minhag',
  sourceLayer: 'interpretation',
  authorityRank: 65,
  heText: 'הגה: ונוהגין להקל במקום צורך.',
  sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.2',
  retrievalOrigin: 'sefaria',
  score: 0.88,
};

const YABIA_OMER_SOURCE: RetrievedTorahSource = {
  sourceId: 'S4',
  corpus: 'halacha',
  canonicalRef: 'Yabia Omer, Orach Chayim 6:22',
  book: 'Yabia Omer',
  tradition: 'sephardic',
  rulingKind: 'din',
  sourceLayer: 'interpretation',
  authorityRank: 75,
  heText: 'תשובה בענין חימום מאכל בשבת.',
  sourceUrl: 'https://www.sefaria.org/Yabia_Omer',
  retrievalOrigin: 'sefaria',
  score: 0.8,
};

function wrapOutput(prose: string, meta: Record<string, unknown>): string {
  return `${prose}\n${TORAH_META_DELIMITER}\n${JSON.stringify(meta)}\n${TORAH_META_END_DELIMITER}`;
}

describe('Stage 3.2 — H3 opinion verification & Mechaber/Rema segmentation', () => {
  beforeEach(() => {
    resetTorahRateLimitsForTest();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('segments nikud Hebrew and English Shulchan Aruch passages into Mechaber and Rema glosses', () => {
    const segHe = classifyAndSegmentSourcePassage(MIXED_SA_SOURCE);
    expect(segHe.composition).toBe('mixed_mechaber_rema');
    expect(segHe.mechaberText).toContain('כִּירָה');
    expect(segHe.mechaberText).not.toContain('הַגָּה:');
    expect(segHe.remaText).toContain('הַגָּה:');
    expect(segHe.remaText).not.toContain('כִּירָה');

    const segEn = classifyAndSegmentSourcePassage({
      canonicalRef: MIXED_SA_SOURCE.canonicalRef,
      enText: MIXED_SA_SOURCE.enText,
    });
    expect(segEn.composition).toBe('mixed_mechaber_rema');
    expect(segEn.mechaberText).toContain('stove fueled with straw');
    expect(segEn.remaText).toContain('Gloss:');

    const segNonSa = classifyAndSegmentSourcePassage({
      canonicalRef: 'Mishnah Berurah 253:1',
      heText: 'סעיף א הגה: ציטוט',
    });
    expect(segNonSa.composition).toBe('other');
    expect(segNonSa.isShulchanAruchFamily).toBe(false);

    expect(detectClaimedAuthorityRole('Shulchan Arukh (Mechaber)')).toBe('mechaber');
    expect(detectClaimedAuthorityRole('Rema')).toBe('rema');
    expect(detectClaimedAuthorityRole('Shulchan Arukh & Rema')).toBe('both');
    expect(detectClaimedAuthorityRole('Later Poskim')).toBe('other');
  });

  it('never attributes a combined SA+Rema passage to one authority and marks ambiguous/mismatched entries uncertain', () => {
    const raw = wrapOutput('Analysis of [S1], [S2], [S3], and [S4].', {
      citations: [
        { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
        { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'din' },
        { sourceId: 'S3', quoteType: 'paraphrase', rulingKind: 'minhag' },
        { sourceId: 'S4', quoteType: 'paraphrase', rulingKind: 'din' },
      ],
      opinions: {
        hasDifference: true,
        sephardic: 'Follows Mechaber.',
        sephardicSourceIds: ['S1'],
        ashkenazi: 'Unsupported Ashkenazi claim without sourceIds.',
        sephardicEntries: [
          {
            authority: 'Shulchan Arukh (Mechaber)',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Base rule before gloss.',
            sourceIds: ['S1'],
          },
          {
            authority: 'Mechaber',
            workTitle: 'Orach Chayim',
            location: '253:2',
            basis: 'inferred',
            explanation: 'Wrongly points Mechaber at Rema-only text.',
            sourceIds: ['S3'],
          },
        ],
        ashkenaziEntries: [
          {
            authority: 'Rema',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Gloss excerpt only.',
            sourceIds: ['S1'],
          },
          {
            authority: 'Rema',
            workTitle: 'Orach Chayim',
            location: '4:1',
            basis: 'inferred',
            explanation: 'Wrongly points Rema at Mechaber-only text.',
            sourceIds: ['S2'],
          },
          {
            authority: 'Ashkenazi Posek',
            workTitle: 'Yabia Omer',
            location: '6:22',
            basis: 'inferred',
            explanation: 'Tradition mismatch test.',
            sourceIds: ['S4'],
          },
        ],
        sharedEntries: [
          {
            authority: 'General Poskim',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'inferred',
            explanation: 'Unclear which authority in combined passage supports this.',
            sourceIds: ['S1'],
          },
          {
            authority: 'Shulchan Arukh & Rema',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Combined passage explicitly discussing both.',
            sourceIds: ['S1'],
          },
        ],
      },
      confidence: 'high',
    });

    const result = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: [MIXED_SA_SOURCE, MECHABER_ONLY_SOURCE, REMA_ONLY_SOURCE, YABIA_OMER_SOURCE],
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 0,
      sefariaCount: 4,
    });

    // Legacy unsupported Ashkenazi summary MUST be marked unverified
    expect(result.opinions.ashkenaziVerified).toBe(false);
    expect(result.opinions.ashkenaziAttributionStatus).toBe('unverified');
    expect(result.opinions.ashkenaziSourceIds).toBeUndefined();

    // Legacy Sephardic summary linked to a combined SA+Rema passage MUST flag mixed composition
    expect(result.opinions.sephardicVerified).toBe(true);
    expect(result.opinions.sephardicPassageComposition).toBe('mixed_mechaber_rema');
    expect(result.opinions.sephardicAttributionStatus).toBe('mixed');

    // Mechaber entry gets ONLY Mechaber text (no Rema gloss)
    const mechEntry = result.opinions.sephardicEntries![0]!;
    expect(mechEntry.originalText).toContain('כִּירָה');
    expect(mechEntry.originalText).not.toContain('הַגָּה:');
    expect(mechEntry.attributionStatus).toBe('attributed');

    // Mechaber entry citing Rema-only text MUST be marked uncertain
    const mismatchedMech = result.opinions.sephardicEntries![1]!;
    expect(mismatchedMech.attributionStatus).toBe('uncertain');

    // Rema entry gets ONLY Rema gloss text (no Mechaber preamble)
    const remaEntry = result.opinions.ashkenaziEntries![0]!;
    expect(remaEntry.originalText).toContain('הַגָּה:');
    expect(remaEntry.originalText).not.toContain('כִּירָה');
    expect(remaEntry.attributionStatus).toBe('attributed');

    // Rema entry citing Mechaber-only text MUST be marked uncertain
    const mismatchedRema = result.opinions.ashkenaziEntries![1]!;
    expect(mismatchedRema.attributionStatus).toBe('uncertain');

    // Ashkenazi entry citing Sephardic-only Yabia Omer MUST be marked uncertain
    const traditionMismatch = result.opinions.ashkenaziEntries![2]!;
    expect(traditionMismatch.attributionStatus).toBe('uncertain');

    // Generic entry citing combined passage splits excerpts & marks attribution uncertain
    const ambiguousMixed = result.opinions.sharedEntries![0]!;
    expect(ambiguousMixed.attributionStatus).toBe('uncertain');
    expect(ambiguousMixed.originalText).toBeUndefined();
    expect(ambiguousMixed.mechaberExcerpt).toContain('כִּירָה');
    expect(ambiguousMixed.remaExcerpt).toContain('הַגָּה:');

    // Combined entry splits both excerpts cleanly & marks mixed
    const bothMixed = result.opinions.sharedEntries![1]!;
    expect(bothMixed.attributionStatus).toBe('mixed');
    expect(bothMixed.mechaberExcerpt).toContain('כִּירָה');
    expect(bothMixed.remaExcerpt).toContain('הַגָּה:');
  });

  it('renders unverified legacy opinions, primary-source excerpt labels, Mechaber/Rema splits, and multilingual labels', () => {
    const citations: VerifiedTorahCitation[] = [
      {
        ...MIXED_SA_SOURCE,
        index: 1,
        quoteType: 'paraphrase',
        verified: true,
      },
    ];

    for (const lang of ['ka', 'he', 'en'] as const) {
      const s = getTorahAiStrings(lang);
      const { unmount } = render(
        <TorahOpinionCards
          citations={citations}
          strings={s}
          onInspectSources={vi.fn()}
          opinions={{
            hasDifference: true,
            sephardic: 'Legacy unsupported Sephardic summary',
            sephardicVerified: false,
            ashkenazi: 'Legacy unsupported Ashkenazi summary',
            ashkenaziVerified: false,
            sharedEntries: [
              {
                authority: 'General Poskim',
                workTitle: 'Orach Chayim',
                location: '253:1',
                mechaberExcerpt: 'כִּירָה שֶׁהִסִּיקוּהָ',
                remaExcerpt: 'הַגָּה: וְיֵשׁ אוֹמְרִים',
                explanation: 'Distinct rulings inside one seif.',
                basis: 'inferred',
                attributionStatus: 'uncertain',
                passageComposition: 'mixed_mechaber_rema',
                excerptAuthority: 'mixed',
                sourceIds: ['S1'],
              },
            ],
          }}
        />,
      );

      expect(screen.getByTestId('torah-opinion-unverified-sephardic')).toHaveTextContent(
        s.unverifiedOpinionLabel,
      );
      expect(screen.getByTestId('torah-opinion-unverified-ashkenazi')).toHaveTextContent(
        s.unverifiedOpinionLabel,
      );
      expect(screen.getByTestId('torah-excerpt-mechaber')).toHaveTextContent(
        s.excerptFromPrimarySource,
      );
      expect(screen.getByTestId('torah-excerpt-mechaber')).toHaveTextContent(
        s.excerptMechaberLabel,
      );
      expect(screen.getByTestId('torah-excerpt-rema')).toHaveTextContent(s.excerptRemaLabel);
      expect(screen.getByTestId('torah-opinion-ai-explanation')).toHaveTextContent(
        s.sourceLayerAiExplanation,
      );
      expect(screen.getByTestId('torah-passage-composition-mixed_mechaber_rema')).toHaveTextContent(
        s.passageMixedLabel,
      );
      expect(screen.getByTestId('torah-attribution-uncertain')).toHaveTextContent(
        s.attributionUncertainLabel,
      );

      unmount();
    }
  });
});

describe('Stage 3.2 — M4 complete answer copy & hidden teacher answer', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const sampleMessage: TorahAiMessageRecord = {
    id: 'm1',
    role: 'assistant',
    content: 'Main verified answer [1].',
    mode: 'daily_halachot',
    lessonTopic: 'Shabbat Warming',
    citations: [
      {
        ...MIXED_SA_SOURCE,
        index: 1,
        quoteType: 'direct',
        verified: true,
      },
    ],
    teacherEvaluation: {
      phase: 'evaluated',
      studyLevel: 'intermediate',
      whatWasCorrect: 'Identified stove rule.',
      whatWasIncomplete: 'Missed flame status.',
      hint: 'Check the first clause.',
      fullAnswer: 'SECRET EXPECTED ANSWER ONLY AFTER REVEAL',
      answerRevealed: false,
      followUpQuestion: 'What about liquid food?',
      sourceIds: ['S1'],
    },
    dailyHalachot: [
      {
        index: 1,
        title: 'Placing Cooked Food',
        rulingKind: 'din',
        canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
        originalHebrew: 'כִּירָה שֶׁהִסִּיקוּהָ',
        explanation: 'Permitted when fully cooked.',
        practicalImplications: 'Finish cooking before Shabbat.',
        comprehensionQuestion: 'Must it be fully cooked?',
        sourceIds: ['S1'],
      },
    ],
    followUps: [],
    createdAt: '2026-12-23T00:00:00.000Z',
  };

  it('copies complete content in ka/he/en and omits Teacher fullAnswer until revealed', () => {
    for (const lang of ['ka', 'he', 'en'] as const) {
      const s = getTorahAiStrings(lang);

      const hiddenCopy = formatTorahMessageForCopy(sampleMessage, s, {
        teacherAnswerRevealed: false,
      });
      expect(hiddenCopy).toContain('Main verified answer [1].');
      expect(hiddenCopy).toContain(s.teacherCorrectLabel);
      expect(hiddenCopy).toContain('Identified stove rule.');
      expect(hiddenCopy).toContain(s.teacherHintLabel);
      expect(hiddenCopy).not.toContain('SECRET EXPECTED ANSWER ONLY AFTER REVEAL');
      expect(hiddenCopy).toContain(s.dailyTitle);
      expect(hiddenCopy).toContain('Placing Cooked Food');
      expect(hiddenCopy).toContain(s.rulingLabels.din);
      expect(hiddenCopy).toContain(s.dailyPracticalLabel);
      expect(hiddenCopy).toContain(s.dailyComprehensionLabel);
      expect(hiddenCopy).toContain(s.sources);
      expect(hiddenCopy).toContain('https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1');

      const revealedCopy = formatTorahMessageForCopy(sampleMessage, s, {
        teacherAnswerRevealed: true,
      });
      expect(revealedCopy).toContain(s.teacherFullAnswerLabel);
      expect(revealedCopy).toContain('SECRET EXPECTED ANSWER ONLY AFTER REVEAL');
    }
  });

  it('copies Teacher expected answer from TorahAiWorkspace only after user clicks Reveal', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: sources\ndata: ${JSON.stringify({
              type: 'sources',
              savedMessageId: 'srv-m1',
              payload: {
                answer: 'Teacher review [1].',
                mode: 'teacher',
                studyLevel: 'intermediate',
                verificationStatus: 'verified',
                confidenceLabel: 'high',
                citations: sampleMessage.citations,
                opinions: { hasDifference: false },
                rulingBreakdown: {},
                teacherEvaluation: sampleMessage.teacherEvaluation,
                followUps: [],
                provider: 'gemini',
                model: 'gemini-2.5-flash',
                retrievalMeta: {
                  pgvectorCount: 0,
                  sefariaCount: 1,
                  totalRetrieved: 1,
                  droppedUnverifiedRefs: [],
                },
              },
            })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode('event: done\ndata: {"type":"done"}\n\n'));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(sseBody, { status: 200 })));

    render(<TorahAiWorkspace initialLang="en" />);
    fireEvent.change(screen.getByTestId('torah-question-input'), {
      target: { value: 'My answer about OC 253:1' },
    });
    fireEvent.click(screen.getByTestId('torah-send-btn'));

    await waitFor(() => expect(screen.getByTestId('torah-copy-srv-m1')).toBeInTheDocument());

    // Copy BEFORE reveal -> fullAnswer must be excluded
    fireEvent.click(screen.getByTestId('torah-copy-srv-m1'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]![0]).not.toContain('SECRET EXPECTED ANSWER ONLY AFTER REVEAL');
    expect(writeText.mock.calls[0]![0]).toContain('Identified stove rule.');

    // Reveal full answer -> Copy now includes fullAnswer
    fireEvent.click(screen.getByTestId('torah-teacher-reveal-btn'));
    fireEvent.click(screen.getByTestId('torah-copy-srv-m1'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]![0]).toContain('SECRET EXPECTED ANSWER ONLY AFTER REVEAL');

    vi.unstubAllGlobals();
  });
});

describe('Stage 3.2 — M6 sliding-window rate limiter behavior', () => {
  beforeEach(() => {
    resetTorahRateLimitsForTest();
  });

  it('enforces per-key quotas, isolates distinct keys, and recovers after the window expires', () => {
    expect(checkTorahRateLimit('torah:ip:10.0.0.1', 2, 60_000, 1_000).allowed).toBe(true);
    expect(checkTorahRateLimit('torah:ip:10.0.0.1', 2, 60_000, 2_000).allowed).toBe(true);

    const blocked = checkTorahRateLimit('torah:ip:10.0.0.1', 2, 60_000, 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(58);

    // Separate user/IP key is unaffected
    expect(checkTorahRateLimit('torah:user:u-1', 2, 60_000, 3_000).allowed).toBe(true);

    // Once the earliest hit ages past 60s, the key is allowed again
    expect(checkTorahRateLimit('torah:ip:10.0.0.1', 2, 60_000, 61_500).allowed).toBe(true);
  });
});
