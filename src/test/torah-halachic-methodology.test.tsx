import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildRetrievalQuery } from '../routes/api/torah/ask';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import { validateAndBuildTorahAnswer, sanitizeSefariaUrl } from '../server/torahCitationValidator';
import {
  matchOfflineResponsaReferences,
  TORAH_OFFLINE_REFERENCES,
} from '../server/torahOfflineReferences';
import {
  isContextualFollowUp,
  planTorahResearchStrategy,
  selectRelevantPriorUserTurns,
} from '../server/torahQueryPlanner';
import {
  buildPairedTraditionRefs,
  computeAuthorityRank,
  matchGeorgianConceptQuery,
  normalizeTradition,
  retrieveVerifiedTorahSources,
  splitConceptQuery,
} from '../server/torahRetrieval';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { buildKnownHebrewConceptSearchQuery } from '../server/torahHebrewSearchPipeline';
import { TorahSourceCard } from '../features/torahAi/TorahSourceCard';
import type {
  RetrievedTorahSource,
  TorahHistoryTurn,
  VerifiedTorahCitation,
} from '../features/torahAi/torahAiTypes';

function makePrimarySource(overrides: Partial<RetrievedTorahSource> = {}): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'halacha',
    canonicalRef: "Shulchan Arukh, Yoreh De'ah 120:1",
    heRef: 'שולחן ערוך יורה דעה קכ:א',
    book: "Shulchan Arukh, Yoreh De'ah",
    siman: '120',
    seif: '1',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 60,
    heText: 'הקונה כלי סעודה מן העובדי כוכבים של מתכת או של זכוכית צריך להטבילם.',
    enText: 'One who buys dining utensils of metal or glass from a non-Jew must immerse them.',
    sourceUrl: "https://www.sefaria.org/Shulchan_Arukh%2C_Yoreh_De'ah.120.1",
    retrievalOrigin: 'sefaria',
    verificationLevel: 'verified_primary_text',
    score: 0.92,
    ...overrides,
  };
}

describe('Tevilat Keilim retrieval mapping & primary pairing (YD 120 vs YD 201)', () => {
  it('maps Georgian, Hebrew, and English Tevilat Keilim queries to Yoreh Deah 120 (never YD 201 mikveh)', () => {
    const queries = [
      'მინდა ღვინის ბოთლი გამოვიყენო ხილის შესანახად, სჭირდება თუ არა ტებილა?',
      'ტვილათ ქელიმის წესი მინის ჭურჭელზე',
      'טבילת כלים בבקבוק יין מזכוכית',
      'Does a wine bottle reused as a glass jar need tevilat keilim?',
      'What is Or LeTzion position on glass storage containers?',
      'მომიყვანე იაბია ომერის და იგროთ მოშეს აზრი ბოთლის ტვილაზე',
    ];
    for (const q of queries) {
      const mapped = matchGeorgianConceptQuery(q);
      expect(mapped, q).toBe('Yoreh Deah 120 tevilat keilim');
      expect(buildKnownHebrewConceptSearchQuery(mapped), q).toBe(
        'טבילת כלים כלי זכוכית בקבוק יין אריזה',
      );
    }
  });

  it('keeps actual mikveh queries mapped to Yoreh Deah 201', () => {
    const georgianMapped = matchGeorgianConceptQuery('მიკვეს კანონები');
    const englishMapped = matchGeorgianConceptQuery('mikveh pool requirements');
    expect(georgianMapped).toBe('Yoreh Deah 201 mikveh');
    expect(englishMapped).toBe('Yoreh Deah 201 mikveh');
    expect(buildKnownHebrewConceptSearchQuery(georgianMapped)).toBe('מקווה דיני מקווה טבילה');
    expect(buildKnownHebrewConceptSearchQuery(englishMapped)).toBe('מקווה דיני מקווה טבילה');
  });

  it('pairs Yoreh Deah 120 with all 6 verified Sefaria primary and nosei keilim refs', () => {
    const split = splitConceptQuery('Yoreh Deah 120 tevilat keilim');
    expect(split.refs).toEqual(['Shulchan Arukh, Yoreh Deah 120:1']);
    const paired = buildPairedTraditionRefs(split.refs, 'tevilat keilim', 'halacha');
    expect(paired).toContain('Numbers 31:22-23');
    expect(paired).toContain('Avodah Zarah 75b');
    expect(paired).toContain('Mishneh Torah, Forbidden Foods 17:3');
    expect(paired).toContain("Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120");
    expect(paired).toContain("Turei Zahav on Shulchan Arukh, Yoreh De'ah 120");
    expect(paired.some((r) => /Shulchan Arukh, Yoreh De'ah 120:1/i.test(r))).toBe(false);
  });

  it('ranks and classifies Or LeTzion, Yabia Omer, Igrot Moshe, Minchat Shlomo, Avnei Nezer, Chelkat Yaakov, Shach, Taz accurately', () => {
    expect(normalizeTradition(undefined, 'Or LeTzion OC 1:24')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Yabia Omer YD 7:9')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Igrot Moshe YD 2:40')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Minchat Shlomo')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Avnei Nezer')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Chelkat Yaakov')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, "Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120")).toBe('ashkenazi');
    expect(normalizeTradition(undefined, "Turei Zahav on Shulchan Arukh, Yoreh De'ah 120")).toBe('ashkenazi');

    expect(computeAuthorityRank('Mishneh Torah, Forbidden Foods 17:3')).toBe(40);
    expect(computeAuthorityRank("Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120")).toBe(70);
    expect(computeAuthorityRank("Turei Zahav on Shulchan Arukh, Yoreh De'ah 120")).toBe(70);
    expect(computeAuthorityRank('Or LeTzion, Part I, Orach Chayim 24')).toBe(80);
    expect(computeAuthorityRank('Minchat Shlomo')).toBe(80);
    expect(computeAuthorityRank('Avnei Nezer')).toBe(80);
    expect(computeAuthorityRank('Chelkat Yaakov')).toBe(80);
  });

  it('merges primary Sefaria hits without letting offline responsa crowd them out', async () => {
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.ref) {
        return {
          found: true,
          ref: args.ref,
          heRef: args.ref,
          textHe: `טקסט מאומת עבור ${args.ref}`,
          textEn: `Verified text for ${args.ref}`,
        };
      }
      return { found: false };
    });

    const out = await retrieveVerifiedTorahSources({
      query: 'მინდა ღვინის ბოთლი გამოვიყენო ხილის შესანახად, სჭირდება თუ არა ტებილა?',
      scope: 'halacha',
      lang: 'ka',
      maxSources: 8,
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup,
      },
    });

    const refs = out.sources.map((s) => s.canonicalRef);
    expect(refs).toContain('Numbers 31:22-23');
    expect(refs).toContain('Avodah Zarah 75b');
    expect(refs).toContain('Mishneh Torah, Forbidden Foods 17:3');
    expect(refs).toContain("Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120");
    expect(refs).toContain("Turei Zahav on Shulchan Arukh, Yoreh De'ah 120");
    expect(out.offlineReferenceCount).toBeGreaterThanOrEqual(1);
    expect(out.sources.some((s) => s.retrievalOrigin === 'offline_reference')).toBe(true);
    expect(out.sources.some((s) => /201/.test(s.canonicalRef))).toBe(false);
  });
});

describe('Offline responsa registry strict defaults', () => {
  it('defaults ALL 6 collections strictly to unverified_reference with zero fabricated heText and empty sourceUrl', () => {
    const works = new Set(TORAH_OFFLINE_REFERENCES.map((e) => e.work));
    expect(works.has('Or LeTzion')).toBe(true);
    expect(works.has('Yabia Omer')).toBe(true);
    expect(works.has('Igrot Moshe')).toBe(true);
    expect(works.has('Minchat Shlomo')).toBe(true);
    expect(works.has('Avnei Nezer')).toBe(true);
    expect(works.has('Chelkat Yaakov')).toBe(true);

    for (const entry of TORAH_OFFLINE_REFERENCES) {
      expect(entry.verificationLevel).toBe('unverified_reference');
      expect(entry.verifiedHeText).toBeUndefined();
      expect(entry.pendingVerification.length).toBeGreaterThan(0);
      expect(entry.verificationProvenance.length).toBeGreaterThan(5);
      expect(entry.isAnalogyExtension).toBe(true);
      expect(entry.directCaseMatch).toBe(false);
    }

    const matched = matchOfflineResponsaReferences('Or LeTzion Yabia Omer Igrot Moshe wine bottle', 'halacha', 'en');
    expect(matched.length).toBe(3);
    for (const src of matched) {
      expect(src.retrievalOrigin).toBe('offline_reference');
      expect(src.verificationLevel).toBe('unverified_reference');
      expect(src.heText).toBeUndefined();
      expect(src.sourceUrl).toBe('');
      expect(src.isAnalogyExtension).toBe(true);
    }

    expect(matchOfflineResponsaReferences('When do we light Shabbat candles?', 'halacha', 'en')).toEqual([]);
    expect(matchOfflineResponsaReferences('Genesis 1:1 creation', 'torah', 'en')).toEqual([]);
  });
});

describe('General adaptive query planner & multi-turn continuity across ALL modes', () => {
  const wineHistory: TorahHistoryTurn[] = [
    {
      role: 'user',
      content: 'Can I reuse an empty wine bottle for fruit storage without tevilat keilim?',
    },
    {
      role: 'assistant',
      content: 'It depends on material, packaging status, storage vs serving, and tradition.',
    },
  ];

  it('preserves conversation context across qa, compare_opinions, deep_study, teacher, and structured_study', () => {
    const modes = ['qa', 'compare_opinions', 'deep_study', 'teacher', 'structured_study'];
    for (const mode of modes) {
      const q1 = buildRetrievalQuery('storage. glass.', mode, wineHistory);
      expect(q1, mode).toContain('wine bottle');
      expect(q1, mode).toContain('storage. glass.');

      const q2 = buildRetrievalQuery("What is Or LeTzion's position?", mode, wineHistory);
      expect(q2, mode).toContain('wine bottle');
      expect(q2, mode).toContain('Or LeTzion');

      const q3 = buildRetrievalQuery('მომიყვანე ორ ლეციონის აზრი', mode, wineHistory);
      expect(q3, mode).toContain('wine bottle');
    }
  });

  it('keeps up to 4 relevant prior user turns and does NOT leak context into unrelated new questions', () => {
    const longHistory: TorahHistoryTurn[] = [
      { role: 'user', content: 'Old unrelated Chanukah question about lighting candles.' },
      { role: 'assistant', content: 'Chanukah response.' },
      { role: 'user', content: 'Wine bottle tevilat keilim question turn 1' },
      { role: 'user', content: 'It is a glass wine bottle turn 2' },
      { role: 'user', content: 'I want to use it for fruit storage turn 3' },
      { role: 'user', content: 'What about Sephardic custom turn 4' },
    ];
    const kept = selectRelevantPriorUserTurns('What does Yabia Omer say?', longHistory, 4);
    expect(kept.length).toBe(4);
    expect(kept.join(' ')).not.toContain('Chanukah');
    expect(kept.join(' ')).toContain('turn 1');

    expect(isContextualFollowUp('How many candles do we light on Chanukah?', wineHistory)).toBe(false);
    expect(isContextualFollowUp('Explain Genesis 1:1', wineHistory)).toBe(false);
    expect(buildRetrievalQuery('Explain Genesis 1:1', 'qa', wineHistory)).toBe('Explain Genesis 1:1');
  });

  it('classifies ANY question archetype accurately (simple, verification, practical, comparative, deep, textual)', () => {
    expect(planTorahResearchStrategy({ question: 'What is a mezuzah?' }).archetype).toBe('simple_fact');
    expect(
      planTorahResearchStrategy({ question: 'გადაამოწმე ეს ზუსტი ციტატა პირველწყაროდან' }).archetype,
    ).toBe('source_verification');
    expect(
      planTorahResearchStrategy({ question: 'Can I reheat soup on Shabbat morning on a blech?' }).archetype,
    ).toBe('practical_halacha');
    expect(
      planTorahResearchStrategy({ question: 'რა განსხვავებაა სეფარდულ და აშკენაზურ პოზიციებს შორის?' }).archetype,
    ).toBe('comparative');
    expect(
      planTorahResearchStrategy({ question: 'Give me full research from Tanakh to responsa on Shabbat cooking' }).archetype,
    ).toBe('deep_sugya');
    expect(
      planTorahResearchStrategy({ question: 'Explain Berakhot 2a', scope: 'talmud' }).archetype,
    ).toBe('textual_study');
  });

  it('generates general adaptive methodology instructions for practical halacha (including 4 outcomes & missing facts)', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      mode: 'qa',
      question: 'შეიძლება თუ არა შაბათს ცივი სუპის გათბობა პლატაზე?',
      retrievedSources: [makePrimarySource()],
    });
    expect(prompt).toContain('GENERAL ADAPTIVE RESEARCH ALGORITHM');
    expect(prompt).toContain('UNIVERSAL 5-STEP WORKFLOW FOR EVERY QUESTION');
    expect(prompt).toContain('PRACTICAL HALACHA');
    expect(prompt).toContain('required_with_bracha');
    expect(prompt).toContain('stringent_without_bracha');
    expect(prompt).toContain('exempt');
    expect(prompt).toContain('needs_clarification');
    expect(prompt).toContain('პრინციპის ანალოგიით გავრცელება');
  });

  it('generates concise archetype instructions for simple factual questions while keeping source verification mandatory', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'en',
      scope: 'all',
      mode: 'qa',
      question: 'What is a Tallit?',
      retrievedSources: [makePrimarySource()],
    });
    expect(prompt).toContain('SIMPLE FACTUAL / DEFINITION');
    expect(prompt).toContain('RESEARCH DEPTH: concise');
    expect(prompt).toContain('MANDATORY SOURCE VERIFICATION: ALWAYS ON');
  });
});

describe('Citation validator enforcement for offline references & practical outcomes', () => {
  it('never generates fake Sefaria URLs for offline references', () => {
    expect(sanitizeSefariaUrl('', 'Or LeTzion OC 1:24', 'offline_reference')).toBe('');
    expect(sanitizeSefariaUrl('', 'Numbers 31:22-23', 'sefaria')).toContain('sefaria.org');
  });

  it('forces paraphrase, clears quotedText/heText, caps status at partial, and preserves pendingVerifications/missingFacts/outcome', () => {
    const offline = matchOfflineResponsaReferences('Or LeTzion glass bottle', 'halacha', 'en')[0]!;
    const primary = makePrimarySource({ sourceId: 'S1' });
    const offlineWithId: RetrievedTorahSource = { ...offline, sourceId: 'S2' };

    const rawOutput = [
      "According to [S1] Shulchan Arukh, Yoreh De'ah 120:1, glass vessels purchased from a non-Jew require immersion. [S2] mentions a packaging analogy.",
      '[[TORAH_META_JSON]]',
      JSON.stringify({
        confidence: 'high',
        citations: [
          { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
          { sourceId: 'S2', quoteType: 'direct', quotedText: 'fabricated quote', rulingKind: 'disputed' },
        ],
        practicalOutcome: 'needs_clarification',
        missingFacts: ['Was the bottle bought solely for wine packaging or as a standalone vessel?'],
        pendingVerifications: ['Check printed Or LeTzion end of OC siman 24'],
      }),
      '[[/TORAH_META_JSON]]',
    ].join('\n');

    const result = validateAndBuildTorahAnswer({
      rawOutput,
      retrievedSources: [primary, offlineWithId],
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.verificationStatus).toBe('partial');
    expect(result.practicalOutcome).toBe('needs_clarification');
    expect(result.missingFacts).toEqual([
      'Was the bottle bought solely for wine packaging or as a standalone vessel?',
    ]);
    expect(result.pendingVerifications?.length).toBeGreaterThanOrEqual(2);
    expect(result.retrievalMeta.offlineReferenceCount).toBe(1);

    const offlineCit = result.citations.find((c) => c.sourceId === 'S2')!;
    expect(offlineCit.verified).toBe(false);
    expect(offlineCit.verificationLevel).toBe('unverified_reference');
    expect(offlineCit.quoteType).toBe('paraphrase');
    expect(offlineCit.quotedText).toBeUndefined();
    expect(offlineCit.heText).toBeUndefined();
    expect(offlineCit.sourceUrl).toBe('');
    expect(offlineCit.isAnalogyExtension).toBe(true);
  });
});

describe('TorahSourceCard UI rendering for offline references in ka / he / en', () => {
  const baseOfflineCitation: VerifiedTorahCitation = {
    sourceId: 'S2',
    index: 2,
    canonicalRef: 'Or LeTzion, Part I, Orach Chayim 24 (end — unverified print lead)',
    heRef: 'שו״ת אור לציון, חלק א׳, אורח חיים, סוף סימן כ״ד',
    book: 'Or LeTzion',
    author: 'Rabbi Ben-Zion Abba Shaul',
    corpus: 'acharonim',
    tradition: 'sephardic',
    rulingKind: 'disputed',
    sourceLayer: 'interpretation',
    authorityRank: 82,
    quoteType: 'paraphrase',
    kaText: 'მეორადი შეჯამება ღვინის ბოთლის ანალოგიის შესახებ.',
    enText: 'Secondary summary regarding wine bottle analogy.',
    verified: false,
    retrievalOrigin: 'offline_reference',
    verificationLevel: 'unverified_reference',
    verificationNote: 'UNVERIFIED REFERENCE: Check printed edition.',
    pendingVerification: ['Verify exact siman/seif in printed edition'],
    isAnalogyExtension: true,
    sourceUrl: '',
  };

  it.each(['ka', 'he', 'en'] as const)(
    'renders verification label, analogy note, disclosure note, and hides dead Sefaria link in %s',
    (lang) => {
      const strings = getTorahAiStrings(lang);
      render(
        <TorahSourceCard
          citation={baseOfflineCitation}
          strings={strings}
          lang={lang}
          isSaved={false}
          onSave={vi.fn()}
        />,
      );

      expect(screen.getByTestId('torah-source-verification-S2').textContent).toBe(
        strings.verificationLevelLabels.unverified_reference,
      );
      expect(screen.getByTestId('torah-source-analogy-S2').textContent).toBe(
        strings.analogyExtensionLabel,
      );
      expect(screen.getByTestId('torah-source-verification-note-S2').textContent).toContain(
        'UNVERIFIED REFERENCE',
      );
      expect(screen.getByTestId('torah-source-print-verify-S2').textContent).toBe(
        strings.printVerificationRequired,
      );
      expect(screen.queryByTestId('torah-source-sefaria-inapp-S2')).toBeNull();
      expect(screen.queryByTestId('torah-source-sefaria-link-S2')).toBeNull();
    },
  );
});
