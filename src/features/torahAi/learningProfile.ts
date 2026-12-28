import { DAILY_HALACHA_TOPICS } from './dailyHalachotCatalog';
import { localizeEmbeddedRefsDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import type {
  TorahAiLang,
  TorahAiSessionSummary,
  TorahLearningProfileSummary,
  TorahLessonProgressRecord,
  TorahRecommendedLesson,
  TorahStudyEventRecord,
  TorahStudyLevel,
  TorahTopicScope,
} from './torahAiTypes';

function toUtcDayKey(iso: string): string | null {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayDiffUtc(laterDayKey: string, earlierDayKey: string): number {
  const a = Date.parse(`${laterDayKey}T00:00:00Z`);
  const b = Date.parse(`${earlierDayKey}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 9999;
  return Math.round((a - b) / 86_400_000);
}

/**
 * Computes consecutive active UTC days ending today or yesterday strictly
 * from real persisted study timestamps (never fabricates streak data).
 */
export function computeDailyStreakDays(isoDates: string[], nowIso?: string): number {
  const uniqueDays = Array.from(
    new Set(
      isoDates
        .map((iso) => toUtcDayKey(iso))
        .filter((d): d is string => Boolean(d)),
    ),
  ).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  if (uniqueDays.length === 0) return 0;

  const todayKey = toUtcDayKey(nowIso ?? new Date().toISOString()) ?? uniqueDays[0]!;
  const gapFromToday = dayDiffUtc(todayKey, uniqueDays[0]!);
  if (gapFromToday > 1) return 0;

  let streak = 1;
  for (let i = 1; i < uniqueDays.length; i += 1) {
    if (dayDiffUtc(uniqueDays[i - 1]!, uniqueDays[i]!) === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export function deriveStudyLevel(params: {
  completedLessonsCount: number;
  correctAnswers: number;
  incorrectAnswers: number;
  progress: TorahLessonProgressRecord[];
}): TorahStudyLevel {
  const totalAnswered = params.correctAnswers + params.incorrectAnswers;
  const accuracy = totalAnswered > 0 ? params.correctAnswers / totalAnswered : 0;

  if (params.completedLessonsCount >= 6 && totalAnswered >= 8 && accuracy >= 0.75) {
    return 'advanced';
  }
  if (params.completedLessonsCount >= 2 || totalAnswered >= 3) {
    return 'intermediate';
  }
  const latest = params.progress[0];
  if (latest?.studyLevel) {
    return latest.studyLevel;
  }
  return 'beginner';
}

const REASON_LABELS: Record<
  TorahAiLang,
  { continueLesson: string; nextInTrack: string; deepenTopic: string }
> = {
  ka: {
    continueLesson: 'დაწყებული გაკვეთილის გაგრძელება',
    nextInTrack: 'შემდეგი რეკომენდებული გაკვეთილი',
    deepenTopic: 'თემის გაღრმავებული შესწავლა',
  },
  he: {
    continueLesson: 'המשך שיעור שהתחלת',
    nextInTrack: 'שיעור מומלץ הבא',
    deepenTopic: 'העמקה בנושא',
  },
  en: {
    continueLesson: 'Continue in-progress lesson',
    nextInTrack: 'Next recommended lesson',
    deepenTopic: 'Deepen this topic',
  },
};

export function buildTorahLearningProfile(params: {
  progress: TorahLessonProgressRecord[];
  events: TorahStudyEventRecord[];
  sessions: TorahAiSessionSummary[];
  lang: TorahAiLang;
  nowIso?: string;
}): TorahLearningProfileSummary {
  const { progress, events, sessions, lang } = params;

  const completedLessons = new Set<string>();
  const topicCounts = new Map<string, number>();

  for (const p of progress) {
    if (p.completedHalachot >= p.totalHalachot && p.totalHalachot > 0) {
      completedLessons.add(p.lessonKey);
    }
    const cleanTopic = p.topic.trim();
    if (cleanTopic) {
      topicCounts.set(cleanTopic, (topicCounts.get(cleanTopic) ?? 0) + 1);
    }
  }

  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let savedDiscussionsCount = 0;

  for (const ev of events) {
    if (ev.eventType === 'lesson_completed' && ev.lessonKey) {
      completedLessons.add(ev.lessonKey);
    } else if (ev.eventType === 'answer_correct') {
      correctAnswers += 1;
    } else if (ev.eventType === 'answer_incorrect') {
      incorrectAnswers += 1;
    } else if (ev.eventType === 'chavruta_discussion_saved') {
      savedDiscussionsCount += 1;
    }
    const cleanTopic = ev.topic.trim();
    if (cleanTopic) {
      topicCounts.set(cleanTopic, (topicCounts.get(cleanTopic) ?? 0) + 1);
    }
  }

  const allTimestamps: string[] = [
    ...events.map((e) => e.createdAt),
    ...progress.map((p) => p.updatedAt),
    ...sessions.map((s) => s.updatedAt),
  ];
  const streakDays = computeDailyStreakDays(allTimestamps, params.nowIso);

  const totalAnswers = correctAnswers + incorrectAnswers;
  const accuracyPercent =
    totalAnswers > 0 ? Math.round((correctAnswers / totalAnswers) * 100) : null;

  const topicsStudied = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => localizeEmbeddedRefsDisplay(t, lang))
    .slice(0, 12);

  const recommendedLevel = deriveStudyLevel({
    completedLessonsCount: completedLessons.size,
    correctAnswers,
    incorrectAnswers,
    progress,
  });

  const reasons = REASON_LABELS[lang];
  const recommendedLessons: TorahRecommendedLesson[] = [];
  const addedKeys = new Set<string>();

  // 1. Prioritize any started-but-incomplete lesson
  for (const p of progress) {
    if (p.completedHalachot < p.totalHalachot && !addedKeys.has(p.lessonKey)) {
      addedKeys.add(p.lessonKey);
      const matchedCatalog = DAILY_HALACHA_TOPICS.find((t) => t.lessonKey === p.lessonKey);
      recommendedLessons.push({
        lessonKey: p.lessonKey,
        title: matchedCatalog
          ? matchedCatalog.labels[lang]
          : localizeEmbeddedRefsDisplay(p.topic, lang),
        scope: (matchedCatalog?.scope ?? 'halacha') as TorahTopicScope,
        mode: p.mode === 'daily_halachot' ? 'daily_halachot' : 'structured_study',
        prompt: matchedCatalog
          ? matchedCatalog.prompt[lang]
          : localizeEmbeddedRefsDisplay(p.topic, lang),
        reason: reasons.continueLesson,
      });
      if (recommendedLessons.length >= 4) break;
    }
  }

  // 2. Next uncompleted verified daily Halacha lessons
  for (const topic of DAILY_HALACHA_TOPICS) {
    if (recommendedLessons.length >= 4) break;
    if (completedLessons.has(topic.lessonKey) || addedKeys.has(topic.lessonKey)) continue;
    addedKeys.add(topic.lessonKey);
    recommendedLessons.push({
      lessonKey: topic.lessonKey,
      title: topic.labels[lang],
      scope: topic.scope,
      mode: 'daily_halachot',
      prompt: topic.prompt[lang],
      reason: reasons.nextInTrack,
    });
  }

  // 3. Suggest a deep study follow-up on an already studied topic when all catalog lessons are done
  if (recommendedLessons.length === 0 && topicsStudied.length > 0) {
    const primaryTopic = topicsStudied[0]!;
    recommendedLessons.push({
      lessonKey: `deep:${primaryTopic.slice(0, 40)}`,
      title: primaryTopic,
      scope: 'all',
      mode: 'deep_study',
      prompt:
        lang === 'he'
          ? `ערוך לימוד מעמיק על הנושא: ${primaryTopic}`
          : lang === 'en'
            ? `Guide a deep multi-layer study on: ${primaryTopic}`
            : `წარმართე სიღრმისეული მრავალშრიანი სწავლა თემაზე: ${primaryTopic}`,
      reason: reasons.deepenTopic,
    });
  }

  return {
    completedLessonsCount: completedLessons.size,
    inProgressLessonsCount: progress.filter((p) => p.completedHalachot < p.totalHalachot).length,
    streakDays,
    topicsStudied,
    correctAnswers,
    incorrectAnswers,
    accuracyPercent,
    savedDiscussionsCount,
    recommendedLevel,
    recommendedLessons,
  };
}
