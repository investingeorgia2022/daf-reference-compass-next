import React, { useState } from 'react';
import { Eye, HelpCircle, Lightbulb } from 'lucide-react';
import type { TorahAiStrings } from './torahAiI18n';
import type { TorahTeacherEvaluation } from './torahAiTypes';

export interface TorahTeacherPanelProps {
  evaluation: TorahTeacherEvaluation;
  strings: TorahAiStrings;
  onAskFollowUp: (question: string) => void;
  onRevealChange?: ((revealed: boolean) => void) | undefined;
}

export const TorahTeacherPanel: React.FC<TorahTeacherPanelProps> = ({
  evaluation,
  strings,
  onAskFollowUp,
  onRevealChange,
}) => {
  const [revealed, setRevealed] = useState(evaluation.answerRevealed);

  return (
    <div
      data-testid="torah-teacher-evaluation"
      className="mt-5 rounded-lg border border-border bg-card/70 p-4 text-xs leading-relaxed"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
        <span className="font-semibold text-foreground">
          {evaluation.phase === 'evaluated'
            ? strings.teacherPhaseEvaluated
            : strings.teacherPhasePrompt}
        </span>
        <span className="text-[11px] font-medium text-muted-foreground">
          {strings.levelLabels[evaluation.studyLevel]}
        </span>
      </div>

      {evaluation.whatWasCorrect && (
        <div className="mt-3">
          <p className="font-semibold text-[var(--study-accent)]">{strings.teacherCorrectLabel}</p>
          <p className="mt-0.5 text-foreground/90">{evaluation.whatWasCorrect}</p>
        </div>
      )}

      {evaluation.whatWasIncomplete && (
        <div className="mt-3">
          <p className="font-semibold text-foreground">{strings.teacherIncompleteLabel}</p>
          <p className="mt-0.5 text-muted-foreground">{evaluation.whatWasIncomplete}</p>
        </div>
      )}

      {evaluation.hint && (
        <div
          data-testid="torah-teacher-hint"
          className="mt-3 flex items-start gap-2 rounded-md bg-muted/50 px-3 py-2 text-foreground/90"
        >
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--study-accent)]" />
          <div>
            <span className="font-semibold">{strings.teacherHintLabel}: </span>
            <span>{evaluation.hint}</span>
          </div>
        </div>
      )}

      {evaluation.fullAnswer && (
        <div className="mt-3">
          {revealed ? (
            <div
              data-testid="torah-teacher-full-answer"
              className="rounded-md border border-border/70 bg-background/60 px-3 py-2.5"
            >
              <p className="font-semibold text-foreground">{strings.teacherFullAnswerLabel}</p>
              <p className="mt-1 text-foreground/90 whitespace-pre-wrap">{evaluation.fullAnswer}</p>
            </div>
          ) : (
            <button
              type="button"
              data-testid="torah-teacher-reveal-btn"
              onClick={() => {
                setRevealed(true);
                onRevealChange?.(true);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border px-3 font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{strings.teacherRevealAnswer}</span>
            </button>
          )}
        </div>
      )}

      {evaluation.followUpQuestion && (
        <button
          type="button"
          onClick={() => onAskFollowUp(evaluation.followUpQuestion!)}
          className="mt-3 flex w-full items-start gap-2 border-t border-border/60 pt-3 text-start text-[var(--study-accent)] hover:underline cursor-pointer"
        >
          <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {strings.teacherFollowUpLabel}: {evaluation.followUpQuestion}
          </span>
        </button>
      )}
    </div>
  );
};
