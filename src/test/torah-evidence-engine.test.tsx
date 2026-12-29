import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { TorahOpinionCards } from '../features/torahAi/TorahOpinionCards';
import { TorahSourceCard } from '../features/torahAi/TorahSourceCard';
import { classifyAndSegmentSourcePassage } from '../features/torahAi/torahOpinionAttribution';
import { buildRetrievalQuery } from '../routes/api/torah/ask';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import { buildKnownHebrewConceptSearchQuery } from '../server/torahHebrewSearchPipeline';
import { validateAndBuildTorahAnswer } from '../server/torahCitationValidator';
import {
  classifyHalachicCase,
  runClaimLevelValidation,
  sanitizeGeorgianText,
  UNRESOLVED_GEORGIAN_CONCLUSION,
} from '../server/torahEvidenceEngine';
import {
  matchOfflineResponsaReferences,
  TORAH_OFFLINE_REFERENCES,
} from '../server/torahOfflineReferences';
import {
  hasGeorgianScript,
  matchGeorgianConceptQuery,
  retrieveVerifiedTorahSources,
} from '../server/torahRetrieval';
import { hasGeorgianScript as catalogHasGeorgianScript } from '../talmud/utils/sefariaGeorgianCatalog';
import type {
  RetrievedTorahSource,
  TorahHistoryTurn,
  TorahStudyMode,
  VerifiedTorahCitation,
} from '../features/torahAi/torahAiTypes';

function makePrimaryYD120(overrides: Partial<RetrievedTorahSource> = {}): RetrievedTorahSource {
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
    evidenceStatus: 'VERIFIED_PRIMARY',
    attributionVerified: true,
    conclusionVerified: false,
    score: 0.92,
    ...overrides,
  };
}

describe('Georgian Mtavruli script detection & Sefaria retrieval', () => {
  it('recognizes Georgian Mtavruli (U+1C90–U+1CBF) in both retrieval and catalog helpers', () => {
    expect(hasGeorgianScript('Ღვინის ბოთლი')).toBe(true);
    expect(catalogHasGeorgianScript('Ღვინის ბოთლი')).toBe(true);
    expect(hasGeorgianScript('Ტვილათ ქელიმი')).toBe(true);
    expect(hasGeorgianScript('English only')).toBe(false);
    const mapped = matchGeorgianConceptQuery('Ღვინის ბოთლის ტვილა');
    expect(mapped).toBe('Yoreh Deah 120 tevilat keilim');
    expect(buildKnownHebrewConceptSearchQuery(mapped)).toBe('טבילת כלים כלי זכוכית בקבוק יין אריזה');
  });

  it('maps standalone Georgian Case B fruit-storage prompt to Yoreh Deah 120', () => {
    const q =
      'თუ ვიყენებ ჭურჭელს მხოლოდ ხილის დასადებად და არ ვიყენებ ამ ჭურჭელს მაგიდაზე მისატანად, მხოლოდ მასზე ხილს ვდებ ცალკე';
    const mapped = matchGeorgianConceptQuery(q);
    expect(mapped).toBe('Yoreh Deah 120 tevilat keilim');
    expect(buildKnownHebrewConceptSearchQuery(mapped)).toBe('טבילת כלים כלי זכוכית בקבוק יין אריזה');
  });
});

describe('Strict Georgian-only language separation & offline localization', () => {
  it('has ZERO raw Hebrew tokens or English pending checklists in Georgian offline reference fields', () => {
    for (const entry of TORAH_OFFLINE_REFERENCES) {
      expect(/[\u0590-\u05FF]/.test(entry.editorialSummary.ka), entry.id).toBe(false);
      expect(/[\u0590-\u05FF]/.test(entry.verificationNote.ka), entry.id).toBe(false);
      expect(/[\u0590-\u05FF]/.test(entry.displayTitleByLang.ka), entry.id).toBe(false);
      expect(/[A-Za-z]{4,}/.test(entry.authorByLang.ka), entry.id).toBe(false);
      expect(/unverified print lead|siman unverified/i.test(entry.displayTitleByLang.ka), entry.id).toBe(false);
      expect(entry.pendingVerificationByLang.ka.length).toBeGreaterThan(0);
      for (const item of entry.pendingVerificationByLang.ka) {
        expect(/[A-Za-z]{4,}/.test(item), `${entry.id}: ${item}`).toBe(false);
        expect(/[\u0590-\u05FF]/.test(item), `${entry.id}: ${item}`).toBe(false);
      }
    }

    const kaSources = matchOfflineResponsaReferences('ორ ლეციონი ღვინის ბოთლი', 'halacha', 'ka');
    expect(kaSources[0]?.author).toBe('რავ ბენ-ციონ აბა შაული');
    expect(kaSources[0]?.displayTitleByLang?.ka).toContain('შუთ ორ ლეციონი');
    expect(kaSources[0]?.pendingVerification?.every((p) => !/[A-Za-z]{4,}/.test(p))).toBe(true);
  });

  it('sanitizes mixed English and Hebrew leaks from Georgian prose and metadata JSON fields', () => {
    const mixed =
      'შულხან ყარუხი (Shulchan Arukh), იორე დეყა 120:1 განმარტავს כלי סעודה-ის წესს. This sentence is entirely in English and should be removed. ორ ლეციონი (end — unverified print lead) მხოლოდ ანალოგიით გამოიყენება.';
    const cleaned = sanitizeGeorgianText(mixed, { isProse: true });
    expect(cleaned).not.toMatch(/[\u0590-\u05FF]/);
    expect(cleaned).not.toContain('This sentence is entirely in English');
    expect(cleaned).not.toContain('unverified print lead');
    expect(cleaned).toContain('შულხან ყარუხი');
    expect(cleaned).toContain('ორ ლეციონი');
  });

  it('omits English priming on offline references and forbids Hebrew script in Georgian prompt rules', () => {
    const offline = matchOfflineResponsaReferences('ორ ლეციონი ღვინის ბოთლი', 'halacha', 'ka')[0]!;
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      mode: 'qa',
      question: 'ღვინის ბოთლის ტვილა',
      retrievedSources: [offline],
    });
    expect(prompt).toContain('ZERO HEBREW IN PROSE');
    expect(prompt).toContain('ZERO ENGLISH IN PROSE OR METADATA');
    expect(prompt).not.toContain('keep key original Hebrew quotes inside Hebrew script');
    expect(prompt).not.toContain('אות ג׳');
    expect(prompt).not.toContain('EN: Per secondary editorial notes');
    expect(prompt).toContain('KA: მეორადი ცნობის მიხედვით');
  });

  it('counts offline references honestly in sourcesRetrieved i18n across ka, he, en', () => {
    expect(getTorahAiStrings('ka').sourcesRetrieved(0, 0, 3)).toBe(
      'პირდაპირი პირველწყარო ვერ მოიძებნა · 3 დაუდასტურებელი ოფლაინ მითითება',
    );
    expect(getTorahAiStrings('he').sourcesRetrieved(0, 0, 3)).toContain('3 הפניות לא מקוונות לא מאומתות');
    expect(getTorahAiStrings('en').sourcesRetrieved(0, 0, 3)).toContain('3 unverified offline lead(s)');
    expect(getTorahAiStrings('ka').sourcesRetrieved(0, 6, 3)).toContain('6 სეფარიიდან');
    expect(getTorahAiStrings('ka').sourcesRetrieved(0, 6, 3)).toContain('3 დაუდასტურებელი ოფლაინ მითითება');
  });
});

describe('False Mechaber badge removal for responsa & offline references', () => {
  it('never classifies Or LeTzion, Yabia Omer, Igrot Moshe, Minchat Shlomo, Avnei Nezer, or Chelkat Yaakov as Shulchan Arukh', () => {
    const refs = [
      'Or LeTzion, Part I, Orach Chayim 24 (end — unverified print lead)',
      'Yabia Omer, Part VII, Yoreh Deah 9 (unverified print lead)',
      'Igrot Moshe, Yoreh Deah II, siman 40',
      'Minchat Shlomo — Tevilat Keilim packaging lead',
      'Avnei Nezer — Tevilat Keilim lead',
      'Chelkat Yaakov — Tevilat Keilim lead',
      "Siftei Kohen on Shulchan Arukh, Yoreh De'ah 120",
      "Turei Zahav on Shulchan Arukh, Yoreh De'ah 120",
    ];
    for (const canonicalRef of refs) {
      const seg = classifyAndSegmentSourcePassage({ canonicalRef, enText: 'Some summary text.' });
      expect(seg.isShulchanAruchFamily, canonicalRef).toBe(false);
      expect(seg.composition, canonicalRef).toBe('other');
    }

    // Even a ref that looks like Shulchan Arukh is excluded if marked offline_reference / unverified_reference
    const offlineGuard = classifyAndSegmentSourcePassage({
      canonicalRef: "Shulchan Arukh, Yoreh De'ah 120:1",
      retrievalOrigin: 'offline_reference',
      verificationLevel: 'unverified_reference',
    });
    expect(offlineGuard.isShulchanAruchFamily).toBe(false);
  });

  it('renders TorahOpinionCards & TorahSourceCard without false Mechaber badges or English debug tags', () => {
    const offlineCit: VerifiedTorahCitation = {
      sourceId: 'S2',
      index: 2,
      canonicalRef: 'Or LeTzion, Part I, Orach Chayim 24 (end — unverified print lead)',
      heRef: 'שו״ת אור לציון, חלק א׳, אורח חיים, סוף סימן כ״ד',
      book: 'Or LeTzion',
      author: 'რავ ბენ-ციონ აბა შაული',
      heAuthor: 'הרב בן ציון אבא שאול',
      authorByLang: {
        ka: 'რავ ბენ-ციონ აბა შაული',
        he: 'הרב בן ציון אבא שאול',
        en: 'Rabbi Ben-Zion Abba Shaul',
      },
      displayTitleByLang: {
        ka: 'შუთ ორ ლეციონი, ნაწილი I, ორახ ხაიმი, სიმანი 24-ის ბოლო',
        he: 'שו״ת אור לציון, חלק א׳, אורח חיים, סוף סימן כ״ד',
        en: 'Or LeTzion, Part I, Orach Chayim 24 (end)',
      },
      corpus: 'acharonim',
      tradition: 'sephardic',
      rulingKind: 'disputed',
      sourceLayer: 'interpretation',
      quoteType: 'paraphrase',
      kaText: 'მეორადი რედაქციული შეჯამება.',
      verified: false,
      retrievalOrigin: 'offline_reference',
      verificationLevel: 'unverified_reference',
      verificationNote: 'დაუდასტურებელი მითითება.',
      pendingVerification: ['ბეჭდურ გამოცემაში გადამოწმება'],
      isAnalogyExtension: true,
      sourceUrl: '',
    };

    const kaStrings = getTorahAiStrings('ka');
    render(
      <>
        <TorahSourceCard
          citation={offlineCit}
          strings={kaStrings}
          lang="ka"
          isSaved={false}
          onSave={vi.fn()}
        />
        <TorahOpinionCards
          opinions={{
            hasDifference: false,
            sephardicEntries: [
              {
                authority: 'რავ ბენ-ციონ აბა შაული',
                workTitle: 'შუთ ორ ლეციონი',
                location: 'ორახ ხაიმი 24',
                explanation: 'მეორადი ცნობით შეფუთვის ანალოგია.',
                basis: 'inferred',
                attributionStatus: 'unverified',
                passageComposition: 'other',
                sourceIds: ['S2'],
              },
            ],
          }}
          citations={[offlineCit]}
          strings={kaStrings}
          onInspectSources={vi.fn()}
        />
      </>,
    );

    expect(screen.queryByTestId('torah-passage-composition-mechaber_only')).toBeNull();
    expect(
      screen.getAllByText('შუთ ორ ლეციონი, ნაწილი I, ორახ ხაიმი, სიმანი 24-ის ბოლო').length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/უნვერიფიედ/i)).toBeNull();
    expect(screen.queryByText(/unverified print lead/i)).toBeNull();
  });
});

describe('Evidence-locked halachic case classification & claim-level validation (all 5 modes)', () => {
  it('classifies Case A (wine bottle) separately from Case B (glass fruit storage not brought to table)', () => {
    const caseA = classifyHalachicCase({
      question:
        'ღვინის ბოთლი, რომელიც ვიყიდე არაებრაელისგან და მინდა ახლა გამოვიყენო ეს ბოთლი მის მერე რაც ღვინო დაიცალა, მაგალითად ჩავასხა წყალი, რა არის დინი?',
      lang: 'ka',
    });
    expect(caseA.caseId).toBe('case_a_wine_bottle');
    expect(caseA.material).toBe('glass');
    expect(caseA.acquisitionContext).toBe('purchased_with_product');
    expect(caseA.intendedUse).toBe('water_reuse');
    expect(caseA.missingFacts.length).toBeGreaterThanOrEqual(1);

    const caseB = classifyHalachicCase({
      question:
        'თუ ვიყენებ ჭურჭელს მხოლოდ ხილის დასადებად და არ ვიყენებ ამ ჭურჭელს მაგიდაზე მისატანად, მხოლოდ მასზე ხილს ვდებ ცალკე',
      history: [],
      lang: 'ka',
    });
    expect(caseB.caseId).toBe('case_b_fruit_storage');
    expect(caseB.tableUse).toBe('not_brought_to_table');
    expect(caseB.material).toBe('unknown');

    const caseC = classifyHalachicCase({
      question:
        'ხილის შესანახი ჭურჭლის გამოყენების ადგილი: storage. მასალა: glass. დააზუსტე ტვილას ვალდებულება სეფარდული ჰალახის მიხედვით.',
      history: [
        {
          role: 'user',
          content:
            'თუ ვიყენებ ჭურჭელს მხოლოდ ხილის დასადებად და არ ვიყენებ ამ ჭურჭელს მაგიდაზე მისატანად',
        },
      ],
      lang: 'ka',
    });
    expect(caseC.caseId).toBe('case_b_fruit_storage');
    expect(caseC.material).toBe('glass');
    expect(caseC.tableUse).toBe('not_brought_to_table');
    expect(caseC.traditionRequested).toBe('sephardic');
  });

  it('distinguishes disposable, reusable commercial, purpose-built, storage-only, serving, and repurposed vessels', () => {
    expect(
      classifyHalachicCase({ question: 'disposable wine bottle packaging', lang: 'en' }).vesselType,
    ).toBe('disposable_packaging');
    expect(
      classifyHalachicCase({ question: 'reusable commercial wine bottle permanent', lang: 'en' })
        .vesselType,
    ).toBe('reusable_commercial_bottle');
    expect(
      classifyHalachicCase({ question: 'glass vessel purchased specifically for food storage', lang: 'en' })
        .vesselType,
    ).toBe('dedicated_storage_vessel');
    expect(
      classifyHalachicCase({ question: 'glass fruit serving bowl on table', lang: 'en' }).vesselType,
    ).toBe('serving_vessel');
  });

  it('strips unsupported Or LeTzion rulings, consensus claims, and forces unresolved across ALL 5 modes', () => {
    const primary = makePrimaryYD120({ sourceId: 'S1' });
    const offline = {
      ...matchOfflineResponsaReferences('ორ ლეციონი ღვინის ბოთლი', 'halacha', 'ka')[0]!,
      sourceId: 'S2',
    };

    const modes: TorahStudyMode[] = [
      'qa',
      'compare_opinions',
      'deep_study',
      'teacher',
      'structured_study',
    ];

    for (const mode of modes) {
      const rawOutput = [
        'შულხან ყარუხი, იორე დეყა 120:1 [S1] ადგენს მინის ჭურჭლის ზოგად წესს. ორ ლეციონი [S2] პირდაპირ ფსკვნის, რომ დაცლილი ღვინის ბოთლი თავისუფალია. ყველა სეფარდი პოსეკი ერთსულოვნად თანხმდება ამ საკითხზე.',
        '[[TORAH_META_JSON]]',
        JSON.stringify({
          confidence: 'high',
          practicalOutcome: 'stringent_without_bracha',
          citations: [
            { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
            { sourceId: 'S2', quoteType: 'direct', quotedText: 'המזויף', rulingKind: 'disputed' },
          ],
          opinions: {
            hasDifference: false,
            sephardic: 'This English text should never remain in Georgian mode.',
            sephardicSourceIds: ['S2'],
          },
          uncertaintyNote: 'UNVERIFIED English note',
          followUps: ['English follow-up question?', 'საჭიროა თუ არა ბრახა?'],
        }),
        '[[/TORAH_META_JSON]]',
      ].join('\n');

      const out = validateAndBuildTorahAnswer({
        rawOutput,
        retrievedSources: [primary, offline],
        lang: 'ka',
        mode,
        question:
          'ღვინის ბოთლი, რომელიც ვიყიდე არაებრაელისგან და მინდა ახლა გამოვიყენო ეს ბოთლი მის მერე რაც ღვინო დაიცალა, მაგალითად ჩავასხა წყალი, რა არის დინი?',
        provider: 'gemini',
        model: 'test-model',
        pgvectorCount: 0,
        sefariaCount: 1,
      });

      expect(out.practicalOutcome, mode).toBe('unresolved');
      expect(out.answer, mode).toContain(UNRESOLVED_GEORGIAN_CONCLUSION);
      expect(out.answer, mode).not.toContain('პირდაპირ ფსკვნის');
      expect(out.answer, mode).not.toContain('ყველა სეფარდი პოსეკი');
      expect(out.answer, mode).not.toMatch(/[\u0590-\u05FF]/);
      expect(out.opinions.sephardic, mode).toBeUndefined();
      expect(out.followUps, mode).toEqual(['საჭიროა თუ არა ბრახა?']);
      expect(out.claimValidations?.some((c) => c.action === 'stripped_unsupported'), mode).toBe(true);
      const s2 = out.citations.find((c) => c.sourceId === 'S2')!;
      expect(s2.verified, mode).toBe(false);
      expect(s2.quotedText, mode).toBeUndefined();
      expect(s2.heText, mode).toBeUndefined();
      expect(s2.sourceUrl, mode).toBe('');
      expect(s2.evidenceStatus, mode).toBe('UNVERIFIED_REFERENCE');
    }
  });

  it('never automatically recommends exempt or stringent_without_bracha when direct evidence is absent', () => {
    const res = runClaimLevelValidation({
      prose: 'ზოგადი მიმოხილვა.',
      citations: [],
      retrievedSources: [],
      caseClassification: classifyHalachicCase({
        question: 'ღვინის ბოთლის ხელახალი გამოყენება წყლისთვის',
        lang: 'ka',
      }),
      requestedOutcome: 'exempt',
      lang: 'ka',
    });
    expect(res.practicalOutcome).toBe('unresolved');
    expect(res.forcedUnresolved).toBe(true);
    expect(res.prose).toContain(UNRESOLVED_GEORGIAN_CONCLUSION);
  });
});

describe('Exact Acceptance Tests A–D (from uploaded Georgian halachic chat)', () => {
  const mockSefariaLookup = vi.fn(async (args: { ref?: string }) => {
    if (args.ref) {
      return {
        found: true,
        ref: args.ref,
        heRef: args.ref,
        textHe: `מקור מאומת ${args.ref}`,
        textEn: `Verified source ${args.ref}`,
      };
    }
    return { found: false };
  });

  it('TEST A — Emptied commercial wine bottle reused for water', async () => {
    const q =
      'ღვინის ბოთლი, რომელიც ვიყიდე არაებრაელისგან და მინდა ახლა გამოვიყენო ეს ბოთლი მის მერე რაც ღვინო დაიცალა, მაგალითად ჩავასხა წყალი, რა არის დინი?';
    const retrieval = await retrieveVerifiedTorahSources({
      query: q,
      scope: 'halacha',
      lang: 'ka',
      maxSources: 8,
      deps: { embedQuery: async () => null, pgvectorQuery: async () => [], sefariaLookup: mockSefariaLookup },
    });
    expect(retrieval.sefariaCount).toBeGreaterThanOrEqual(4);
    expect(retrieval.offlineReferenceCount).toBeGreaterThanOrEqual(1);
    const out = validateAndBuildTorahAnswer({
      rawOutput: 'ზოგადი საფუძველია შულხან ყარუხი, იორე დეყა 120:1 [S1].',
      retrievedSources: retrieval.sources,
      lang: 'ka',
      question: q,
      provider: 'gemini',
      model: 'test',
      pgvectorCount: retrieval.pgvectorCount,
      sefariaCount: retrieval.sefariaCount,
    });
    expect(out.practicalOutcome).toBe('unresolved');
    expect(out.caseClassification?.caseId).toBe('case_a_wine_bottle');
    expect(out.answer).toContain(UNRESOLVED_GEORGIAN_CONCLUSION);
  });

  it('TEST B — Fruit vessel not brought to table', async () => {
    const q =
      'თუ ვიყენებ ჭურჭელს მხოლოდ ხილის დასადებად და არ ვიყენებ ამ ჭურჭელს მაგიდაზე მისატანად, მხოლოდ მასზე ხილს ვდებ ცალკე';
    const retrieval = await retrieveVerifiedTorahSources({
      query: q,
      scope: 'halacha',
      lang: 'ka',
      maxSources: 8,
      deps: { embedQuery: async () => null, pgvectorQuery: async () => [], sefariaLookup: mockSefariaLookup },
    });
    expect(retrieval.sefariaCount).toBeGreaterThanOrEqual(4);
    const out = validateAndBuildTorahAnswer({
      rawOutput: 'შულხან ყარუხი, იორე დეყა 120:1 [S1] განიხილავს ზოგად წესს.',
      retrievedSources: retrieval.sources,
      lang: 'ka',
      question: q,
      provider: 'gemini',
      model: 'test',
      pgvectorCount: retrieval.pgvectorCount,
      sefariaCount: retrieval.sefariaCount,
    });
    expect(out.practicalOutcome).toBe('unresolved');
    expect(out.caseClassification?.caseId).toBe('case_b_fruit_storage');
    expect(out.caseClassification?.tableUse).toBe('not_brought_to_table');
    expect(out.missingFacts?.length).toBeGreaterThan(0);
  });

  it('TEST C — Glass fruit storage vessel under Sephardic halacha', async () => {
    const q =
      'ხილის შესანახი ჭურჭლის გამოყენების ადგილი: storage. მასალა: glass. დააზუსტე ტვილას ვალდებულება სეფარდული ჰალახის მიხედვით.';
    const retrieval = await retrieveVerifiedTorahSources({
      query: q,
      scope: 'halacha',
      lang: 'ka',
      maxSources: 8,
      deps: { embedQuery: async () => null, pgvectorQuery: async () => [], sefariaLookup: mockSefariaLookup },
    });
    expect(retrieval.sefariaCount).toBeGreaterThanOrEqual(4);
    expect(retrieval.offlineReferenceCount).toBeGreaterThanOrEqual(1);
    const out = validateAndBuildTorahAnswer({
      rawOutput: 'სეფარდული ანალიზისთვის გადასამოწმებელია იაბია ომერი და ორ ლეციონი [S1].',
      retrievedSources: retrieval.sources,
      lang: 'ka',
      question: q,
      provider: 'gemini',
      model: 'test',
      pgvectorCount: retrieval.pgvectorCount,
      sefariaCount: retrieval.sefariaCount,
    });
    expect(out.practicalOutcome).toBe('unresolved');
    expect(out.caseClassification?.material).toBe('glass');
    expect(out.caseClassification?.traditionRequested).toBe('sephardic');
  });

  it('TEST D — Request for Or LeTzion position (follow-up)', async () => {
    const history: TorahHistoryTurn[] = [
      {
        role: 'user',
        content:
          'ღვინის ბოთლი, რომელიც ვიყიდე არაებრაელისგან და მინდა ახლა გამოვიყენო წყლისთვის, რა არის დინი?',
      },
    ];
    const q = 'მომიყვანე ორ ლეციონის აზრი';
    const retrievalQuery = buildRetrievalQuery(q, 'qa', history);
    const retrieval = await retrieveVerifiedTorahSources({
      query: retrievalQuery,
      scope: 'halacha',
      lang: 'ka',
      maxSources: 8,
      deps: { embedQuery: async () => null, pgvectorQuery: async () => [], sefariaLookup: mockSefariaLookup },
    });
    const orLetzion = retrieval.sources.find((s) => /Or LeTzion/i.test(s.canonicalRef));
    expect(orLetzion).toBeTruthy();
    expect(orLetzion?.verificationLevel).toBe('unverified_reference');
    expect(orLetzion?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(orLetzion?.heText).toBeUndefined();
    expect(orLetzion?.sourceUrl).toBe('');
    expect(orLetzion?.isAnalogyExtension).toBe(true);
    expect(orLetzion?.author).toBe('რავ ბენ-ციონ აბა შაული');
  });
});
