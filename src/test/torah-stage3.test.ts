import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DAILY_HALACHA_TOPICS, TEACHER_STARTER_PROMPTS } from '@/features/torahAi/dailyHalachotCatalog';
import { parseTorahSseStream } from '@/features/torahAi/torahAiClient';
import { getTorahAiStrings, isTorahRtlLang } from '@/features/torahAi/torahAiI18n';
import type { RetrievedTorahSource } from '@/features/torahAi/torahAiTypes';
import { buildTorahRabbiSystemPrompt } from '@/server/torahAiStream';
import {
  TORAH_META_DELIMITER,
  TORAH_META_END_DELIMITER,
  validateAndBuildTorahAnswer,
} from '@/server/torahCitationValidator';
import { Route as sessionsRoute } from '@/routes/api/torah/sessions';

const SAMPLE_SOURCES: RetrievedTorahSource[] = [
  {
    sourceId: 'S1',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
    heRef: 'שולחן ערוך אורח חיים רנ״ג א׳',
    corpus: 'halacha',
    book: 'Shulchan Arukh, Orach Chayim',
    siman: '253',
    seif: '1',
    heText: 'כירה שהסיקוה בקש וגבבא נותנין עליה תבשיל מבושל כל צרכו.',
    enText: 'A stove heated with straw and stubble: one may place fully cooked food upon it.',
    tradition: 'sephardic',
    rulingKind: 'din',
    sourceLayer: 'original',
    authorityRank: 20,
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1',
    retrievalOrigin: 'sefaria',
    score: 0.95,
  },
  {
    sourceId: 'S2',
    canonicalRef: 'Rema, Orach Chayim 253:1',
    heRef: 'רמ״א אורח חיים רנ״ג א׳',
    corpus: 'halacha',
    book: 'Shulchan Arukh, Orach Chayim',
    siman: '253',
    seif: '1',
    heText: 'הגה: ומותר להניחו אפילו מצטמק ויפה לו כשגרופה וקטומה.',
    enText: 'Gloss: It is permitted to leave it even if shrinking improves it when swept and covered.',
    tradition: 'ashkenazi',
    rulingKind: 'din',
    sourceLayer: 'interpretation',
    authorityRank: 25,
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1',
    retrievalOrigin: 'sefaria',
    score: 0.92,
  },
];

function wrapModelOutput(prose: string, meta: Record<string, unknown>): string {
  return `${prose}\n${TORAH_META_DELIMITER}\n${JSON.stringify(meta)}\n${TORAH_META_END_DELIMITER}`;
}

describe('Stage 3 — prompts, validation, security & catalogs', () => {
  it('builds Smart Chavruta Teacher prompt with level adaptation and no-spoil default', () => {
    const promptHidden = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      retrievedSources: SAMPLE_SOURCES,
      mode: 'teacher',
      studyLevel: 'advanced',
      revealAnswer: false,
    });
    expect(promptHidden).toContain('SMART CHAVRUTA TEACHER');
    expect(promptHidden).toContain('studyLevel=advanced');
    expect(promptHidden).toContain('revealAnswer=false');
    expect(promptHidden).toContain('Do NOT give away the complete answer in prose yet');

    const promptRevealed = buildTorahRabbiSystemPrompt({
      lang: 'he',
      scope: 'talmud',
      retrievedSources: SAMPLE_SOURCES,
      mode: 'teacher',
      studyLevel: 'beginner',
      revealAnswer: true,
    });
    expect(promptRevealed).toContain('studyLevel=beginner');
    expect(promptRevealed).toContain('revealAnswer=true');
    expect(promptRevealed).toContain('explicitly asked to reveal the full answer');
  });

  it('builds Two Halachot Daily Learning prompt refusing fabrication when sources are sparse', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'en',
      scope: 'halacha',
      retrievedSources: [SAMPLE_SOURCES[0]!],
      mode: 'daily_halachot',
      lessonTopic: 'Shabbat Warming (OC 253)',
    });
    expect(prompt).toContain('TWO HALACHOT DAILY LESSON');
    expect(prompt).toContain('topic=Shabbat Warming (OC 253)');
    expect(prompt).toContain('NEVER fabricate a ruling');
  });

  it('validates structured opinion entries, strips unverified sourceIds, and binds verified Hebrew text', () => {
    const raw = wrapModelOutput('Comparison of [S1] and [S2].', {
      citations: [
        { sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' },
        { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'din' },
      ],
      opinions: {
        sephardicEntries: [
          {
            authority: 'Shulchan Arukh',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Explicit ruling grounded in S1.',
            sourceIds: ['S1', 'S999'],
            originalText: 'FAKE INVENTED HEBREW',
          },
          {
            authority: 'Invented Posek',
            workTitle: 'Fake Sefer',
            basis: 'inferred',
            explanation: 'Should be dropped because only fake sourceId.',
            sourceIds: ['S999'],
          },
        ],
        ashkenaziEntries: [
          {
            authority: 'Rema',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'inferred',
            explanation: 'Ashkenazic gloss.',
            sourceIds: ['S2'],
          },
        ],
        sharedEntries: [
          {
            authority: 'Both Traditions',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Both discuss stove heating conditions.',
            sourceIds: ['S1', 'S2'],
          },
        ],
        disputedEntries: [
          {
            authority: 'Sefardi vs Ashkenazi',
            workTitle: 'Orach Chayim',
            location: '253:1',
            basis: 'explicit',
            explanation: 'Disputed nuance on returning food.',
            sourceIds: ['S1', 'S2'],
          },
        ],
      },
      confidence: 'high',
    });

    const result = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: SAMPLE_SOURCES,
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 0,
      sefariaCount: 2,
      mode: 'qa',
    });

    expect(result.opinions.sephardicEntries).toHaveLength(1);
    const seph = result.opinions.sephardicEntries![0]!;
    expect(seph.sourceIds).toEqual(['S1']);
    expect(seph.basis).toBe('explicit');
    // Must use verified source text, NEVER model-invented originalText
    expect(seph.originalText).toContain('כירה שהסיקוה');
    expect(seph.originalText).not.toContain('FAKE INVENTED HEBREW');

    expect(result.opinions.ashkenaziEntries).toHaveLength(1);
    expect(result.opinions.ashkenaziEntries![0]!.basis).toBe('inferred');
    expect(result.opinions.sharedEntries).toHaveLength(1);
    expect(result.opinions.disputedEntries).toHaveLength(1);
  });

  it('validates Smart Chavruta Teacher evaluation keeping answerRevealed=false by default', () => {
    const raw = wrapModelOutput('Good start based on [S1]. Think about the condition of the flame.', {
      citations: [{ sourceId: 'S1', quoteType: 'paraphrase', rulingKind: 'din' }],
      teacherEvaluation: {
        phase: 'evaluated',
        whatWasCorrect: 'You noted that the food must be fully cooked.',
        whatWasIncomplete: 'You did not mention whether the stove is swept/covered.',
        hint: 'Check the heat-source status in S1.',
        fullAnswer: 'A stove heated with straw/stubble allows fully cooked food when swept/covered.',
        followUpQuestion: 'What changes if the food is only partially cooked?',
        sourceIds: ['S1', 'S77'],
      },
      confidence: 'high',
    });

    const hidden = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: SAMPLE_SOURCES,
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 0,
      sefariaCount: 2,
      mode: 'teacher',
      studyLevel: 'intermediate',
      revealAnswer: false,
    });

    expect(hidden.teacherEvaluation).toBeDefined();
    expect(hidden.teacherEvaluation!.answerRevealed).toBe(false);
    expect(hidden.teacherEvaluation!.hint).toContain('heat-source');
    expect(hidden.teacherEvaluation!.sourceIds).toEqual(['S1']);

    const revealed = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: SAMPLE_SOURCES,
      lang: 'en',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 0,
      sefariaCount: 2,
      mode: 'teacher',
      studyLevel: 'intermediate',
      revealAnswer: true,
    });
    expect(revealed.teacherEvaluation!.answerRevealed).toBe(true);
  });

  it('validates Two Halachot lesson items, rejects fake sources, and marks insufficient when 0 retrieved', () => {
    const raw = wrapModelOutput('Today we study [S1] and [S2].', {
      citations: [
        { sourceId: 'S1', quoteType: 'direct', quotedText: 'כירה שהסיקוה', rulingKind: 'din' },
        { sourceId: 'S2', quoteType: 'paraphrase', rulingKind: 'disputed' },
      ],
      dailyHalachot: [
        {
          title: 'Fully Cooked Food on Stove',
          rulingKind: 'din',
          sourceIds: ['S1'],
          explanation: 'Permitted when fully cooked.',
          practicalImplications: 'Prepare dishes before Shabbat.',
          comprehensionQuestion: 'Must the food be fully cooked?',
        },
        {
          title: 'Hallucinated Halacha',
          rulingKind: 'minhag',
          sourceIds: ['S888'],
          explanation: 'Must be removed because source is unverified.',
        },
        {
          title: 'Gloss on Returning Food',
          rulingKind: 'disputed',
          sourceIds: ['S2'],
          explanation: 'Rema notes conditions for returning.',
        },
      ],
      confidence: 'high',
    });

    const validated = validateAndBuildTorahAnswer({
      rawOutput: raw,
      retrievedSources: SAMPLE_SOURCES,
      lang: 'en',
      provider: 'openai',
      model: 'gpt-4.1-mini',
      pgvectorCount: 0,
      sefariaCount: 2,
      mode: 'daily_halachot',
    });

    expect(validated.dailyHalachot).toHaveLength(2);
    expect(validated.dailyHalachot![0]!.originalHebrew).toContain('כירה שהסיקוה');
    expect(validated.dailyHalachot![0]!.canonicalRef).toBe('Shulchan Arukh, Orach Chayim 253:1');
    expect(validated.dailyHalachot![1]!.title).toBe('Gloss on Returning Food');
    expect(validated.dailyHalachot![1]!.rulingKind).toBe('disputed');

    const empty = validateAndBuildTorahAnswer({
      rawOutput: 'No sources available.',
      retrievedSources: [],
      lang: 'ka',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      pgvectorCount: 0,
      sefariaCount: 0,
      mode: 'daily_halachot',
    });
    expect(empty.verificationStatus).toBe('insufficient');
    expect(empty.dailyHalachot).toBeUndefined();
    expect(empty.clarificationQuestion).toBeTruthy();
  });

  it('rejects unauthenticated requests on Stage 3 sessions/progress/import endpoints', async () => {
    const handlers = sessionsRoute.options.server!.handlers as Record<
      string,
      (ctx: { request: Request }) => Promise<Response>
    >;

    const getProgress = await handlers['GET']!({
      request: new Request('http://localhost/api/torah/sessions?include=progress'),
    });
    expect(getProgress.status).toBe(401);

    const postImport = await handlers['POST']!({
      request: new Request('http://localhost/api/torah/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'import_guest_session',
          messages: [{ role: 'user', content: 'Hello' }],
        }),
      }),
    });
    expect(postImport.status).toBe(401);

    const postProgress = await handlers['POST']!({
      request: new Request('http://localhost/api/torah/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'save_lesson_progress',
          lessonKey: 'shabbat-reheating',
          topic: 'Shabbat',
          completedHalachot: 2,
          totalHalachot: 2,
        }),
      }),
    });
    expect(postProgress.status).toBe(401);
  });

  it('streams Stage 3 fields cleanly through parseTorahSseStream', async () => {
    const encoder = new TextEncoder();
    const eventsPayload = [
      { type: 'retrieval', pgvectorCount: 1, sefariaCount: 2, totalSources: 3 },
      { type: 'delta', text: 'Shalom ' },
      {
        type: 'sources',
        payload: {
          answer: 'Shalom verified.',
          mode: 'teacher',
          studyLevel: 'beginner',
          verificationStatus: 'verified',
          confidenceLabel: 'high',
          citations: [],
          opinions: {},
          rulingBreakdown: {},
          followUps: [],
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          retrievalMeta: { pgvectorCount: 1, sefariaCount: 2, totalRetrieved: 3, droppedUnverifiedRefs: [] },
        },
      },
      { type: 'done' },
    ];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const ev of eventsPayload) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        }
        controller.close();
      },
    });
    const received: string[] = [];
    await parseTorahSseStream(new Response(body), (ev) => received.push(ev.type));
    expect(received).toEqual(['retrieval', 'delta', 'sources', 'done']);
  });

  it('maintains valid catalog entries, RTL detection, and Stage 3 i18n keys', () => {
    expect(DAILY_HALACHA_TOPICS.length).toBeGreaterThanOrEqual(4);
    for (const topic of DAILY_HALACHA_TOPICS) {
      expect(topic.labels.ka).toBeTruthy();
      expect(topic.labels.he).toBeTruthy();
      expect(topic.labels.en).toBeTruthy();
      expect(topic.prompt.ka).toBeTruthy();
      expect(topic.prompt.he).toBeTruthy();
      expect(topic.prompt.en).toBeTruthy();
    }
    expect(TEACHER_STARTER_PROMPTS.ka.length).toBeGreaterThan(0);
    expect(TEACHER_STARTER_PROMPTS.he.length).toBeGreaterThan(0);
    expect(TEACHER_STARTER_PROMPTS.en.length).toBeGreaterThan(0);

    expect(isTorahRtlLang('he')).toBe(true);
    expect(isTorahRtlLang('ka')).toBe(false);
    expect(isTorahRtlLang('en')).toBe(false);

    for (const lang of ['ka', 'he', 'en'] as const) {
      const s = getTorahAiStrings(lang);
      expect(s.modeLabels.qa).toBeTruthy();
      expect(s.modeLabels.teacher).toBeTruthy();
      expect(s.modeLabels.daily_halachot).toBeTruthy();
      expect(s.opinionBasisLabels.explicit).toBeTruthy();
      expect(s.opinionBasisLabels.inferred).toBeTruthy();
      expect(s.dailyInsufficientNote).toBeTruthy();
    }
  });

  it('defines strict auth.uid() = user_id RLS and disputed constraint in Stage 3 SQL migration', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261223150000_stage3_learning_modes.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain("'disputed'");
    expect(sql).toContain('public.torah_learning_progress');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('auth.uid() = user_id');
    expect(sql.toLowerCase()).not.toContain('using (true)');
  });
});
