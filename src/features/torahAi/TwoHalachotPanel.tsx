import React from 'react';
import { ArrowRight, BookmarkCheck, MessageSquarePlus } from 'lucide-react';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import type { DailyHalachaTopic } from './dailyHalachotCatalog';
import type { TorahAiStrings } from './torahAiI18n';
import type {
  TorahAiLang,
  TorahDailyHalachaItem,
  TorahLessonProgressRecord,
} from './torahAiTypes';

export interface TwoHalachotLessonHeaderProps {
  topics: DailyHalachaTopic[];
  activeLessonKey: string;
  lang: TorahAiLang;
  strings: TorahAiStrings;
  isStreaming: boolean;
  progressMap: Map<string, TorahLessonProgressRecord>;
  onSelectTopic: (topic: DailyHalachaTopic) => void;
  onStartLesson: (topic: DailyHalachaTopic) => void;
  onNextLesson: () => void;
}

export const TwoHalachotLessonHeader: React.FC<TwoHalachotLessonHeaderProps> = ({
  topics,
  activeLessonKey,
  lang,
  strings,
  isStreaming,
  progressMap,
  onSelectTopic,
  onStartLesson,
  onNextLesson,
}) => {
  const activeTopic = topics.find((t) => t.lessonKey === activeLessonKey) || topics[0]!;
  const saved = progressMap.get(activeTopic.lessonKey);

  return (
    <div
      data-testid="torah-daily-header"
      className="mb-6 rounded-xl border border-border bg-card/60 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-foreground">
            {strings.dailyTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground max-w-xl">
            {strings.dailySubtitle}
          </p>
        </div>
        {saved && (
          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-[var(--study-accent)] tabular-nums">
            <BookmarkCheck className="h-3.5 w-3.5" />
            <span>{strings.dailyCompletedBadge(saved.completedHalachot, saved.totalHalachot)}</span>
          </span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label htmlFor="torah-daily-topic" className="sr-only">
          {strings.dailyTopicLabel}
        </label>
        <select
          id="torah-daily-topic"
          data-testid="torah-daily-topic-select"
          value={activeTopic.lessonKey}
          onChange={(e) => {
            const next = topics.find((t) => t.lessonKey === e.target.value);
            if (next) onSelectTopic(next);
          }}
          className="min-h-[40px] flex-1 min-w-[200px] rounded-lg border border-input bg-background px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
        >
          {topics.map((t) => (
            <option key={t.lessonKey} value={t.lessonKey}>
              {t.labels[lang]}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={isStreaming}
          data-testid="torah-daily-start-btn"
          onClick={() => onStartLesson(activeTopic)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          {strings.dailyLoadLesson}
        </button>

        <button
          type="button"
          disabled={isStreaming}
          data-testid="torah-daily-next-btn"
          onClick={onNextLesson}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          <span>{strings.dailyNextLesson}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export interface TwoHalachotCardsProps {
  items: TorahDailyHalachaItem[];
  lessonKey: string;
  topicLabel: string;
  strings: TorahAiStrings;
  canSaveProgress: boolean;
  onSaveProgress: (lessonKey: string, topicLabel: string, count: number) => void;
  onAskFollowUp: (question: string) => void;
}

export const TwoHalachotCards: React.FC<TwoHalachotCardsProps> = ({
  items,
  lessonKey,
  topicLabel,
  strings,
  canSaveProgress,
  onSaveProgress,
  onAskFollowUp,
}) => {
  if (items.length === 0) {
    return (
      <div
        data-testid="torah-daily-insufficient"
        className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground"
      >
        {strings.dailyInsufficientNote}
      </div>
    );
  }

  return (
    <div data-testid="torah-daily-cards" className="mt-5 space-y-4">
      {items.map((item) => (
        <div
          key={`${item.canonicalRef}-${item.index}`}
          data-testid="torah-daily-halacha-card"
          className="rounded-xl border border-border bg-card/70 p-4 text-xs leading-relaxed"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {item.index}. {item.title}
            </h3>
            <span className="text-[11px] font-medium text-[var(--study-accent)]">
              {strings.rulingLabels[item.rulingKind]}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {localizeRefDisplay(
              item.canonicalRef,
              /[\u0590-\u05FF]/.test(strings.openSefaria)
                ? 'he'
                : /[\u10A0-\u10FF]/.test(strings.openSefaria)
                  ? 'ka'
                  : 'en',
            )}
          </p>

          {item.originalHebrew && (
            <div className="mt-2.5 space-y-2">
              <p
                dir="rtl"
                lang="he"
                className="rounded-lg bg-muted/40 px-3 py-2 font-serif text-[13px] leading-relaxed text-foreground"
              >
                {item.originalHebrew}
              </p>
              <InlineHebrewTranslator
                text={item.originalHebrew}
                uiLang={
                  /[\u0590-\u05FF]/.test(strings.openSefaria)
                    ? 'he'
                    : /[\u10A0-\u10FF]/.test(strings.openSefaria)
                      ? 'ka'
                      : 'en'
                }
                compact
                testIdPrefix={`daily-halacha-translate-${item.index}`}
              />
            </div>
          )}

          <p className="mt-2.5 text-foreground/90">{item.explanation}</p>

          {item.practicalImplications && (
            <div className="mt-2.5 border-t border-border/60 pt-2">
              <p className="font-semibold text-foreground">{strings.dailyPracticalLabel}</p>
              <p className="mt-0.5 text-muted-foreground">{item.practicalImplications}</p>
            </div>
          )}

          {item.comprehensionQuestion && (
            <div className="mt-2.5 border-t border-border/60 pt-2">
              <p className="font-semibold text-foreground">{strings.dailyComprehensionLabel}</p>
              <button
                type="button"
                onClick={() => onAskFollowUp(item.comprehensionQuestion!)}
                className="mt-0.5 text-start text-[var(--study-accent)] hover:underline cursor-pointer"
              >
                {item.comprehensionQuestion}
              </button>
            </div>
          )}

          <div className="mt-3 flex items-center gap-3 border-t border-border/60 pt-2.5">
            <button
              type="button"
              onClick={() => onAskFollowUp(`${item.canonicalRef}: ${item.title}`)}
              className="inline-flex min-h-[34px] items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>{strings.dailyAskFollowUp}</span>
            </button>
          </div>
        </div>
      ))}

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          data-testid="torah-daily-save-progress-btn"
          onClick={() => onSaveProgress(lessonKey, topicLabel, items.length)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
        >
          <BookmarkCheck className="h-3.5 w-3.5 text-[var(--study-accent)]" />
          <span>{canSaveProgress ? strings.dailySaveProgress : strings.signIn}</span>
        </button>
      </div>
    </div>
  );
};
