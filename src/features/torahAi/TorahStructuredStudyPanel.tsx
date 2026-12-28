import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { SefariaInAppLink } from '../../components/SefariaInAppLink';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import { DAILY_HALACHA_TOPICS, type DailyHalachaTopic } from './dailyHalachotCatalog';
import type { TorahAiStrings } from './torahAiI18n';
import {
  TORAH_STUDY_LEVELS,
  type TorahAiLang,
  type TorahStructuredLesson,
  type TorahStudyLevel,
  type TorahTeacherEvaluation,
  type VerifiedTorahCitation,
} from './torahAiTypes';

export interface TorahStructuredStudyPanelProps {
  lang: TorahAiLang;
  strings: TorahAiStrings;
  activeTopicKey: string;
  studyLevel?: TorahStudyLevel | undefined;
  lesson: TorahStructuredLesson | null;
  citations: VerifiedTorahCitation[];
  evaluation?: TorahTeacherEvaluation | undefined;
  isStreaming: boolean;
  canSaveProgress: boolean;
  isCompleted: boolean;
  onSelectTopic: (topic: DailyHalachaTopic) => void;
  onSelectStudyLevel?: ((level: TorahStudyLevel) => void) | undefined;
  onStartLesson: (topic: DailyHalachaTopic) => void;
  onSubmitAnswer: (answerText: string, topic: DailyHalachaTopic) => void;
  onSaveComplete: (topic: DailyHalachaTopic) => void;
  onOpenLocalTalmud?: ((tractateId: string, dafId: string) => void) | undefined;
}

const TOTAL_STEPS = 9;

export const TorahStructuredStudyPanel: React.FC<TorahStructuredStudyPanelProps> = ({
  lang,
  strings: s,
  activeTopicKey,
  studyLevel,
  lesson,
  citations,
  evaluation,
  isStreaming,
  canSaveProgress,
  isCompleted,
  onSelectTopic,
  onSelectStudyLevel,
  onStartLesson,
  onSubmitAnswer,
  onSaveComplete,
  onOpenLocalTalmud,
}) => {
  const [step, setStep] = useState<number>(1);
  const [learnerAnswer, setLearnerAnswer] = useState('');

  const activeTopic = useMemo(
    () =>
      DAILY_HALACHA_TOPICS.find((t) => t.lessonKey === activeTopicKey) ?? DAILY_HALACHA_TOPICS[0]!,
    [activeTopicKey],
  );

  const primaryCitation = useMemo(() => {
    if (lesson?.sourceIds?.length) {
      const match = citations.find((c) => lesson.sourceIds.includes(c.sourceId));
      if (match) return match;
    }
    return citations[0] ?? null;
  }, [lesson, citations]);

  const handleStart = () => {
    onStartLesson(activeTopic);
    setStep(2);
  };

  const handleEvaluate = () => {
    const clean = learnerAnswer.trim();
    if (!clean || isStreaming) return;
    onSubmitAnswer(clean, activeTopic);
    setStep(8);
  };

  return (
    <div
      data-testid="torah-structured-study-panel"
      className="mb-6 rounded-2xl border border-[#C69E4B]/28 bg-[#0F131B]/92 p-4 sm:p-5 shadow-[0_12px_32px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(228,207,163,0.06)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--study-accent)]">
            {s.structuredStepLabel(step, TOTAL_STEPS)}
          </p>
          <h2 className="mt-0.5 text-base sm:text-lg font-serif font-semibold text-foreground">
            {s.structuredSteps[step - 1] ?? s.structuredTitle}
          </h2>
        </div>
        {isCompleted && (
          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--study-accent)]/15 px-2 py-1 text-[11px] font-semibold text-[var(--study-accent)]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{s.saved}</span>
          </span>
        )}
      </div>

      {/* Accessible 9-step horizontal progress selector */}
      <nav
        aria-label={s.structuredTitle}
        className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {Array.from({ length: TOTAL_STEPS }, (_, idx) => {
          const num = idx + 1;
          const active = step === num;
          const done = num < step || (num === 9 && isCompleted);
          return (
            <button
              key={num}
              type="button"
              data-testid={`structured-step-btn-${num}`}
              aria-current={active ? 'step' : undefined}
              title={s.structuredSteps[idx]}
              onClick={() => setStep(num)}
              className={`min-h-[34px] min-w-[34px] shrink-0 rounded-md border px-2 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : done
                    ? 'border-[var(--study-accent)]/50 bg-[var(--study-accent)]/12 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              {num}
            </button>
          );
        })}
      </nav>

      {/* Active step content */}
      <div className="mt-4 text-sm leading-relaxed">
        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{s.structuredSubtitle}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {DAILY_HALACHA_TOPICS.map((topic) => {
                const selected = topic.lessonKey === activeTopic.lessonKey;
                return (
                  <button
                    key={topic.lessonKey}
                    type="button"
                    data-testid={`structured-topic-${topic.lessonKey}`}
                    aria-pressed={selected}
                    onClick={() => onSelectTopic(topic)}
                    className={`rounded-lg border p-3 text-start transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--study-accent)] bg-[var(--study-accent)]/10 text-foreground'
                        : 'border-border bg-background text-foreground/85 hover:bg-muted/60'
                    }`}
                  >
                    <p className="text-xs font-semibold">{topic.labels[lang]}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {s.scopes[topic.scope]}
                    </p>
                  </button>
                );
              })}
            </div>
            {onSelectStudyLevel && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-semibold text-[#E4CFA3]">
                  {s.levelSelectorLabel}:
                </span>
                <div className="inline-flex items-center gap-1 rounded-full border border-[#C69E4B]/25 bg-[#0B0E14] p-0.5">
                  {TORAH_STUDY_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      data-testid={`structured-level-${lvl}`}
                      aria-pressed={studyLevel === lvl}
                      onClick={() => onSelectStudyLevel(lvl)}
                      className={`min-h-[30px] rounded-full px-3 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        studyLevel === lvl
                          ? 'bg-gradient-to-b from-[#DFC27C] to-[#B78B35] text-[#0B0D12]'
                          : 'text-[#B7B0A1] hover:text-[#FFF6DC]'
                      }`}
                    >
                      {s.levelLabels[lvl]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              data-testid="structured-start-lesson-btn"
              disabled={isStreaming}
              onClick={handleStart}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#DFC27C]/70 bg-gradient-to-b from-[#DFC27C] to-[#B78B35] px-5 text-xs font-semibold text-[#0B0D12] shadow-[0_4px_16px_rgba(198,158,75,0.25)] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{s.structuredStartTopic}</span>
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-2.5">
            {primaryCitation ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">
                    {localizeRefDisplay(primaryCitation.canonicalRef, lang, primaryCitation.heRef, {
                      isTalmud: Boolean(primaryCitation.localTalmud),
                    })}
                  </p>
                  <div className="flex items-center gap-2 text-xs">
                    {primaryCitation.localTalmud && onOpenLocalTalmud && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLocalTalmud(
                            primaryCitation.localTalmud!.tractateId,
                            primaryCitation.localTalmud!.dafId,
                          )
                        }
                        className="font-medium text-[var(--study-accent)] hover:underline cursor-pointer"
                      >
                        {s.openInReader}
                      </button>
                    )}
                    <SefariaInAppLink
                      sefariaRef={primaryCitation.canonicalRef}
                      sourceUrl={primaryCitation.sourceUrl}
                      label={s.openSefaria}
                      titleKa={localizeRefDisplay(primaryCitation.canonicalRef, 'ka', primaryCitation.heRef)}
                      titleHe={primaryCitation.heRef}
                      contextSnippetHe={primaryCitation.heText}
                      externalAriaLabel={s.openExternalSefaria}
                      externalTitle={s.openExternalSefaria}
                      showPrimaryIcon={false}
                      buttonClassName="font-medium text-muted-foreground hover:text-foreground"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {s.sourceLayerOriginal} · {s.verificationLabels.verified}
                </p>
                {primaryCitation.heRef && (
                  <p dir="rtl" className="font-serif text-sm text-foreground/90">
                    {primaryCitation.heRef}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                {isStreaming ? s.retrievingSources : s.emptySources}
              </p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-border/80 bg-background p-3 space-y-2">
              <p className="text-[11px] font-semibold text-muted-foreground">
                {s.sourceLayerOriginal} ({s.showHebrew})
              </p>
              <p dir="rtl" lang="he" className="font-serif text-base leading-loose text-foreground">
                {lesson?.hebrewOriginal || primaryCitation?.heText || '—'}
              </p>
              {(lesson?.hebrewOriginal || primaryCitation?.heText) && (
                <InlineHebrewTranslator
                  text={lesson?.hebrewOriginal || primaryCitation?.heText || ''}
                  fallbackEnglishText={primaryCitation?.enText}
                  uiLang={lang}
                  compact
                  testIdPrefix="structured-step3-translate"
                />
              )}
            </div>
            <div className="rounded-lg border border-[var(--study-accent)]/35 bg-[var(--study-accent)]/5 p-3">
              <p className="text-[11px] font-semibold text-[var(--study-accent)]">
                {s.structuredTranslationLabel}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                {lesson?.georgianTranslation ||
                  primaryCitation?.kaText ||
                  primaryCitation?.enText ||
                  s.structuredNoTranslationNote}
              </p>
            </div>
          </div>
        )}

        {step === 4 && (
          <div>
            {lesson?.difficultTerms && lesson.difficultTerms.length > 0 ? (
              <dl className="divide-y divide-border/60">
                {lesson.difficultTerms.map((item, idx) => (
                  <div key={`${item.term}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                    <dt className="font-semibold text-foreground">{item.term}</dt>
                    <dd className="mt-0.5 text-xs text-muted-foreground">{item.explanation}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-muted-foreground">{s.structuredNoTranslationNote}</p>
            )}
          </div>
        )}

        {step === 5 && (
          <div>
            {lesson?.commentaries && lesson.commentaries.length > 0 ? (
              <div className="divide-y divide-border/60">
                {lesson.commentaries.map((c, idx) => (
                  <div key={`${c.authority}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs font-semibold text-foreground">
                      {c.authority}{' '}
                      <span className="font-normal text-muted-foreground">
                        [{c.sourceIds.join(', ')}]
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-foreground/85">{c.summary}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{s.structuredNoTranslationNote}</p>
            )}
          </div>
        )}

        {step === 6 && (
          <div className="rounded-lg border border-border/80 bg-background p-3 text-xs leading-relaxed text-foreground/90">
            {lesson?.interpretationComparison || s.structuredNoTranslationNote}
          </div>
        )}

        {step === 7 && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">
              {lesson?.comprehensionQuestion ||
                evaluation?.followUpQuestion ||
                s.structuredNoTranslationNote}
            </p>
            <textarea
              rows={3}
              value={learnerAnswer}
              onChange={(e) => setLearnerAnswer(e.target.value)}
              placeholder={s.structuredAnswerPlaceholder}
              data-testid="structured-learner-answer"
              className="w-full rounded-lg border border-border bg-background p-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="button"
              data-testid="structured-evaluate-btn"
              disabled={!learnerAnswer.trim() || isStreaming}
              onClick={handleEvaluate}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50 cursor-pointer"
            >
              <span>{s.structuredEvaluateBtn}</span>
            </button>
          </div>
        )}

        {step === 8 && (
          <div className="space-y-2 text-xs">
            {evaluation ? (
              <>
                {evaluation.whatWasCorrect && (
                  <p>
                    <span className="font-semibold text-foreground">{s.teacherCorrectLabel}: </span>
                    <span className="text-muted-foreground">{evaluation.whatWasCorrect}</span>
                  </p>
                )}
                {evaluation.whatWasIncomplete && (
                  <p>
                    <span className="font-semibold text-foreground">
                      {s.teacherIncompleteLabel}:{' '}
                    </span>
                    <span className="text-muted-foreground">{evaluation.whatWasIncomplete}</span>
                  </p>
                )}
                {evaluation.hint && (
                  <p className="text-[var(--study-accent)]">
                    <span className="font-semibold">{s.teacherHintLabel}: </span>
                    {evaluation.hint}
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground">
                {isStreaming ? s.retrievingSources : s.teacherSubtitle}
              </p>
            )}
          </div>
        )}

        {step === 9 && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {canSaveProgress ? s.structuredSubtitle : s.signInRequiredToSave}
            </p>
            <button
              type="button"
              data-testid="structured-complete-btn"
              disabled={isCompleted}
              onClick={() => onSaveComplete(activeTopic)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{isCompleted ? s.structuredSavedMsg : s.structuredCompleteBtn}</span>
            </button>
          </div>
        )}
      </div>

      {/* Step prev / next navigation */}
      <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3">
        <button
          type="button"
          disabled={step <= 1}
          onClick={() => setStep((prev) => Math.max(1, prev - 1))}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-foreground disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          <span>{s.structuredPrevStep}</span>
        </button>
        <button
          type="button"
          disabled={step >= TOTAL_STEPS}
          onClick={() => setStep((prev) => Math.min(TOTAL_STEPS, prev + 1))}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-foreground disabled:opacity-40 cursor-pointer"
        >
          <span>{s.structuredNextStep}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
