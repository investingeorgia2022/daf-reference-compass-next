import { describe, expect, it } from 'vitest';
import {
  buildTorahLearningProfile,
  computeDailyStreakDays,
  deriveStudyLevel,
} from '@/features/torahAi/learningProfile';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import {
  TORAH_STUDY_MODES,
  type RetrievedTorahSource,
  type TorahLessonProgressRecord,
  type TorahStudyEventRecord,
} from '@/features/torahAi/torahAiTypes';
import {
  getRelatedKnowledgeNodes,
  TORAH_KNOWLEDGE_CATALOG,
} from '@/features/torahAi/torahKnowledgeCatalog';
import { buildTorahRabbiSystemPrompt } from '@/server/torahAiStream';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';

const SAMPLE_SOURCES: RetrievedTorahSource[] = [
  {
    sourceId: 'S1',
    corpus: 'talmud',
    canonicalRef: 'Berakhot 2a',
    heRef: 'ברכות ב ע״א',
    book: 'Berakhot',
    daf: '2a',
    tradition: 'general',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 30,
    heText: 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן',
    enText: 'From when do we recite the evening Shema? From the hour when the priests enter to eat terumah.',
    sourceUrl: 'https://www.sefaria.org/Berakhot.2a',
    retrievalOrigin: 'sefaria',
    score: 0.95,
  },
  {
    sourceId: 'S2',
    corpus: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 235:1',
    book: 'Shulchan Arukh, Orach Chayim',
    siman: '235',
    seif: '1',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 50,
    heText: 'זמן קריאת שמע של ערבית משיצאו שלשה כוכבים',
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh,_Orach_Chayim.235.1',
    retrievalOrigin: 'pgvector',
    score: 0.91,
  },
];

describe('Stage 5 — Learning Profile (Real Data Only)', () => {
  it('returns zero streak and honest null accuracy when user has no records', () => {
    const profile = buildTorahLearningProfile({
      progress: [],
      events: [],
      sessions: [],
      lang: 'en',
      nowIso: '2026-12-23T12:00:00Z',
    });
    expect(profile.streakDays).toBe(0);
    expect(profile.completedLessonsCount).toBe(0);
    expect(profile.correctAnswers).toBe(0);
    expect(profile.incorrectAnswers).toBe(0);
    expect(profile.accuracyPercent).toBeNull();
    expect(profile.recommendedLevel).toBe('beginner');
    expect(profile.recommendedLessons.length).toBeGreaterThan(0);
  });

  it('computes consecutive daily streak correctly and resets when gap exceeds 1 day', () => {
    expect(
      computeDailyStreakDays(
        ['2026-12-23T10:00:00Z', '2026-12-22T08:00:00Z', '2026-12-21T20:00:00Z'],
        '2026-12-23T12:00:00Z',
      ),
    ).toBe(3);

    expect(
      computeDailyStreakDays(['2026-12-20T10:00:00Z'], '2026-12-23T12:00:00Z'),
    ).toBe(0);
  });

  it('aggregates completed lessons, accuracy, and prioritizes incomplete lessons first', () => {
    const progress: TorahLessonProgressRecord[] = [
      {
        id: 'p1',
        lessonKey: 'evening-shema',
        topic: 'Evening Shema',
        mode: 'daily_halachot',
        studyLevel: 'intermediate',
        completedHalachot: 2,
        totalHalachot: 2,
        updatedAt: '2026-12-23T09:00:00Z',
      },
      {
        id: 'p2',
        lessonKey: 'mezuzah-placement',
        topic: 'Mezuzah Placement',
        mode: 'structured_study',
        studyLevel: 'beginner',
        completedHalachot: 1,
        totalHalachot: 2,
        updatedAt: '2026-12-22T09:00:00Z',
      },
    ];
    const events: TorahStudyEventRecord[] = [
      {
        id: 'e1',
        eventType: 'answer_correct',
        topic: 'Evening Shema',
        topicScope: 'talmud',
        mode: 'teacher',
        studyLevel: 'intermediate',
        createdAt: '2026-12-23T09:10:00Z',
      },
      {
        id: 'e2',
        eventType: 'answer_correct',
        topic: 'Evening Shema',
        topicScope: 'talmud',
        mode: 'teacher',
        studyLevel: 'intermediate',
        createdAt: '2026-12-23T09:12:00Z',
      },
      {
        id: 'e3',
        eventType: 'answer_incorrect',
        topic: 'Mezuzah Placement',
        topicScope: 'halacha',
        mode: 'teacher',
        studyLevel: 'intermediate',
        createdAt: '2026-12-22T09:15:00Z',
      },
    ];

    const profile = buildTorahLearningProfile({
      progress,
      events,
      sessions: [],
      lang: 'ka',
      nowIso: '2026-12-23T12:00:00Z',
    });

    expect(profile.completedLessonsCount).toBe(1);
    expect(profile.inProgressLessonsCount).toBe(1);
    expect(profile.correctAnswers).toBe(2);
    expect(profile.incorrectAnswers).toBe(1);
    expect(profile.accuracyPercent).toBe(67);
    expect(profile.streakDays).toBe(2);
    expect(profile.recommendedLessons[0]?.lessonKey).toBe('mezuzah-placement');
    expect(deriveStudyLevel({ completedLessonsCount: 6, correctAnswers: 7, incorrectAnswers: 1, progress })).toBe('advanced');
  });
});

describe('Stage 5 — Knowledge Catalog & Multilingual Integrity', () => {
  it('ensures every knowledge node has ka/he/en labels and valid related node links', () => {
    const ids = new Set(TORAH_KNOWLEDGE_CATALOG.map((n) => n.id));
    expect(TORAH_KNOWLEDGE_CATALOG.length).toBeGreaterThanOrEqual(15);

    for (const node of TORAH_KNOWLEDGE_CATALOG) {
      expect(node.canonicalRef.trim().length).toBeGreaterThan(2);
      expect(node.labels.ka.trim().length).toBeGreaterThan(0);
      expect(node.labels.he.trim().length).toBeGreaterThan(0);
      expect(node.labels.en.trim().length).toBeGreaterThan(0);
      for (const relId of node.relatedIds) {
        expect(ids.has(relId)).toBe(true);
      }
      expect(getRelatedKnowledgeNodes(node).length).toBe(node.relatedIds.length);
    }
  });

  it('defines all 6 learning modes and 9 structured study steps across ka, he, and en', () => {
    for (const lang of ['ka', 'he', 'en'] as const) {
      const s = getTorahAiStrings(lang);
      for (const mode of TORAH_STUDY_MODES) {
        expect(s.modeLabels[mode].trim().length).toBeGreaterThan(0);
      }
      expect(s.structuredSteps).toHaveLength(9);
      expect(s.historicalLabel.trim().length).toBeGreaterThan(0);
      expect(s.knowledgeNavTitle.trim().length).toBeGreaterThan(0);
      expect(s.profileTitle.trim().length).toBeGreaterThan(0);
      expect(s.chavrutaStudyTab.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Stage 5 — Prompts & Citation Validator Extensions', () => {
  it('includes dedicated instructions for deep_study, compare_opinions, and structured_study', () => {
    const deep = buildTorahRabbiSystemPrompt({
      lang: 'en',
      scope: 'all',
      retrievedSources: SAMPLE_SOURCES,
      mode: 'deep_study',
    });
    expect(deep).toContain('DEEP MULTI-LAYER STUDY');
    expect(deep).toContain('deepStudyLayers');

    const cmp = buildTorahRabbiSystemPrompt({
      lang: 'he',
      scope: 'halacha',
      retrievedSources: SAMPLE_SOURCES,
      mode: 'compare_opinions',
    });
    expect(cmp).toContain('COMPARE OPINIONS');

    const guided = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'talmud',
      retrievedSources: SAMPLE_SOURCES,
      mode: 'structured_study',
    });
    expect(guided).toContain('GUIDED STRUCTURED TORAH STUDY');
    expect(guided).toContain('structuredLesson');
  });

  it('preserves historical breakdown and filters unverified deepStudyLayers/structuredLesson IDs', () => {
    const meta = {
      confidence: 'high',
      citations: [
        { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
        { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'din' },
      ],
      rulingBreakdown: {
        din: 'Evening Shema begins at nightfall.',
        historical: 'During Temple times priests ate terumah at dusk.',
        historicalSourceIds: ['S1'],
      },
      deepStudyLayers: [
        {
          layer: 'talmud',
          title: 'Berakhot 2a',
          summary: 'Mishnah opens with evening Shema.',
          sourceIds: ['S1'],
        },
        {
          layer: 'responsa',
          title: 'Fake Responsa',
          summary: 'Must be dropped because S99 is unverified.',
          sourceIds: ['S99'],
        },
      ],
      structuredLesson: {
        topic: 'Evening Shema',
        georgianTranslation: 'როდის იკითხება საღამოს შემა',
        difficultTerms: [{ term: 'תרומה', explanation: 'Priestly gift eaten in purity' }],
        commentaries: [
          { authority: 'Shulchan Arukh', summary: 'Codifies nightfall', sourceIds: ['S2'] },
          { authority: 'Hallucinated', summary: 'Should be stripped', sourceIds: ['S88'] },
        ],
        interpretationComparison: 'Talmud cites multiple markers; SA codifies three stars.',
        comprehensionQuestion: 'When does evening Shema begin according to SA?',
        sourceIds: ['S1', 'S99'],
      },
    };

    const raw = `Study summary [S1] and [S2].\n${TORAH_META_DELIMITER}${JSON.stringify(meta)}${TORAH_META_END_DELIMITER}`;
    const result = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: SAMPLE_SOURCES,
      lang: 'en',
      mode: 'structured_study',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 1,
      sefariaCount: 1,
    });

    expect(result.rulingBreakdown.historical).toContain('Temple times');
    expect(result.deepStudyLayers).toHaveLength(1);
    expect(result.deepStudyLayers?.[0]?.layer).toBe('talmud');
    expect(result.structuredLesson?.sourceIds).toEqual(['S1']);
    expect(result.structuredLesson?.commentaries).toHaveLength(1);
    expect(result.structuredLesson?.commentaries[0]?.authority).toBe('Shulchan Arukh');
  });
});
