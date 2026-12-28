import React from 'react';
import {
  Bookmark,
  BookOpen,
  Flame,
  GraduationCap,
  MessageSquare,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { TorahAiStrings } from './torahAiI18n';
import {
  localizeEmbeddedRefsDisplay,
  localizeRefDisplay,
} from '../../talmud/utils/sefariaGeorgianCatalog';
import type {
  TorahAiLang,
  TorahAiSessionSummary,
  TorahBookmarkedQuestionRecord,
  TorahChavrutaSavedDiscussionRecord,
  TorahLearningProfileSummary,
  TorahRecommendedLesson,
  TorahSavedReferenceRecord,
} from './torahAiTypes';

export interface TorahProgressDashboardProps {
  lang: TorahAiLang;
  strings: TorahAiStrings;
  isAuthenticated: boolean;
  profile: TorahLearningProfileSummary;
  savedRefs: TorahSavedReferenceRecord[];
  bookmarkedQuestions: TorahBookmarkedQuestionRecord[];
  chavrutaDiscussions: TorahChavrutaSavedDiscussionRecord[];
  sessions: TorahAiSessionSummary[];
  onSignIn: () => void;
  onStartRecommended: (lesson: TorahRecommendedLesson) => void;
  onLoadSession: (sessionId: string) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onDeleteDiscussion: (discussionId: string) => void;
  onClose: () => void;
}

const PROGRESS_SHORT_MONTHS: Record<TorahAiLang, readonly string[]> = {
  ka: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
  he: ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יונ׳', 'יול׳', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

export const TorahProgressDashboard: React.FC<TorahProgressDashboardProps> = ({
  lang,
  strings: s,
  isAuthenticated,
  profile,
  savedRefs,
  bookmarkedQuestions,
  chavrutaDiscussions,
  sessions,
  onSignIn,
  onStartRecommended,
  onLoadSession,
  onDeleteBookmark,
  onDeleteDiscussion,
  onClose,
}) => {
  const formatDate = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const month = PROGRESS_SHORT_MONTHS[lang][dt.getMonth()] ?? '';
    return `${dt.getDate()} ${month}`;
  };

  return (
    <div
      data-testid="torah-progress-dashboard"
      className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-semibold text-foreground">
            {s.profileTitle}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">{s.profileSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={s.close}
          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {!isAuthenticated ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">{s.profileGuestNote}</p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground cursor-pointer"
          >
            {s.signIn}
          </button>
        </div>
      ) : (
        <>
          {/* Real KPI strip (never fabricated) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Flame className="h-3.5 w-3.5 text-[var(--study-accent)]" aria-hidden="true" />
                <span>{s.profileStreakDays}</span>
              </div>
              <p
                data-testid="profile-streak-value"
                className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground"
              >
                {profile.streakDays}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <BookOpen className="h-3.5 w-3.5 text-[var(--study-accent)]" aria-hidden="true" />
                <span>{s.profileCompletedLessons}</span>
              </div>
              <p
                data-testid="profile-completed-value"
                className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground"
              >
                {profile.completedLessonsCount}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Target className="h-3.5 w-3.5 text-[var(--study-accent)]" aria-hidden="true" />
                <span>{s.profileAccuracy}</span>
              </div>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                {profile.accuracyPercent !== null ? `${profile.accuracyPercent}%` : '—'}
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted-foreground tabular-nums">
                {s.profileCorrectIncorrect(profile.correctAnswers, profile.incorrectAnswers)}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <GraduationCap
                  className="h-3.5 w-3.5 text-[var(--study-accent)]"
                  aria-hidden="true"
                />
                <span>{s.profileLevel}</span>
              </div>
              <p className="mt-1.5 text-lg font-semibold text-foreground">
                {s.levelLabels[profile.recommendedLevel]}
              </p>
            </div>
          </div>

          {/* Secondary real counts */}
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
              <span className="text-muted-foreground">{s.profileSavedSources}: </span>
              <span className="font-semibold tabular-nums text-foreground">{savedRefs.length}</span>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
              <span className="text-muted-foreground">{s.profileSavedQuestions}: </span>
              <span className="font-semibold tabular-nums text-foreground">
                {bookmarkedQuestions.length}
              </span>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
              <span className="text-muted-foreground">{s.profileSavedDiscussions}: </span>
              <span className="font-semibold tabular-nums text-foreground">
                {chavrutaDiscussions.length}
              </span>
            </div>
          </div>

          {/* Recommended next lessons */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-foreground">{s.profileRecommendedTitle}</h3>
            {profile.recommendedLessons.length === 0 ? (
              <p className="text-xs text-muted-foreground">{s.profileNoRecommendations}</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {profile.recommendedLessons.map((lesson) => (
                  <button
                    key={lesson.lessonKey}
                    type="button"
                    data-testid={`profile-recommended-${lesson.lessonKey}`}
                    onClick={() => onStartRecommended(lesson)}
                    className="rounded-xl border border-border bg-card p-3.5 text-start hover:border-[var(--study-accent)]/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] font-medium text-[var(--study-accent)]">
                      {lesson.reason}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {localizeEmbeddedRefsDisplay(lesson.title, lang)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {s.modeLabels[lesson.mode]} · {s.scopes[lesson.scope]}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Topics studied */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">{s.profileTopicsStudied}</h3>
            {profile.topicsStudied.length === 0 ? (
              <p className="text-xs text-muted-foreground">{s.profileNoTopics}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {profile.topicsStudied.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs text-foreground"
                  >
                    {localizeEmbeddedRefsDisplay(topic, lang)}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Bookmarked questions */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Bookmark className="h-3.5 w-3.5 text-[var(--study-accent)]" aria-hidden="true" />
              <span>{s.profileSavedQuestions}</span>
            </h3>
            {bookmarkedQuestions.length === 0 ? (
              <p className="text-xs text-muted-foreground">{s.emptyBookmarks}</p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {bookmarkedQuestions.map((b) => (
                  <div key={b.id} className="flex items-start justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{b.question}</p>
                      {b.answerSummary && (
                        <p className="mt-1 line-clamp-2 text-muted-foreground">{b.answerSummary}</p>
                      )}
                      {b.canonicalRefs.length > 0 && (
                        <p className="mt-1 text-[11px] text-[var(--study-accent)]">
                          {b.canonicalRefs.map((r) => localizeRefDisplay(r, lang)).join(' · ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(b.id)}
                      aria-label={s.removeRef}
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Chavruta discussions */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <MessageSquare
                className="h-3.5 w-3.5 text-[var(--study-accent)]"
                aria-hidden="true"
              />
              <span>{s.profileSavedDiscussions}</span>
            </h3>
            {chavrutaDiscussions.length === 0 ? (
              <p className="text-xs text-muted-foreground">{s.chavrutaNoSavedDiscussions}</p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {chavrutaDiscussions.map((d) => (
                  <div key={d.id} className="flex items-start justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{d.roomTitle}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {[
                          d.sourceRef
                            ? localizeRefDisplay(d.sourceRef, lang)
                            : d.folioLabel
                              ? localizeEmbeddedRefsDisplay(d.folioLabel, lang)
                              : '',
                          formatDate(d.updatedAt),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {d.summaryNote && (
                        <p className="mt-1 text-foreground/85">{d.summaryNote}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteDiscussion(d.id)}
                      aria-label={s.chavrutaDeleteDiscussion}
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Study History */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">{s.profileHistoryTitle}</h3>
            {sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">{s.emptyHistory}</p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {sessions.slice(0, 8).map((sess) => (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => onLoadSession(sess.id)}
                    className="flex w-full items-center justify-between gap-2 p-3 text-start text-xs hover:bg-muted/50 cursor-pointer"
                  >
                    <span className="truncate font-medium text-foreground">
                      {localizeEmbeddedRefsDisplay(sess.title, lang)}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {formatDate(sess.updatedAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
