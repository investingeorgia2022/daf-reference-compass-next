import React, { useState } from 'react';
import { Eye, HelpCircle, Lightbulb, Loader2 } from 'lucide-react';
import type { TorahAiStrings } from './torahAiI18n';
import type { TorahTeacherEvaluation } from './torahAiTypes';

export interface TorahTeacherPanelProps {
  evaluation: TorahTeacherEvaluation;
  strings: TorahAiStrings;
  onAskFollowUp: (question: string) => void;
  onRevealChange?: ((revealed: boolean) => void) | undefined;
  onRevealRequest?: (() => Promise<string | null>) | undefined;
}

export const TorahTeacherPanel: React.FC<TorahTeacherPanelProps> = ({
  evaluation,
  strings,
  onAskFollowUp,
  onRevealChange,
  onRevealRequest,
}) => {
  const [revealed, setRevealed] = useState(evaluation.answerRevealed);
  const [revealedText, setRevealedText] = useState<string | undefined>(
    evaluation.answerRevealed ? evaluation.fullAnswer : undefined,
  );
  const [revealing, setRevealing] = useState(false);

  const canReveal = Boolean(evaluation.hasHiddenAnswer || evaluation.fullAnswer);
  const displayFullAnswer = revealedText ?? (revealed ? evaluation.fullAnswer : undefined);

  const handleRevealClick = async () => {
    if (revealing) return;
    if (onRevealRequest && !evaluation.fullAnswer) {
      setRevealing(true);
      try {
        const fetched = await onRevealRequest();
        if (fetched) {
          setRevealedText(fetched);
          setRevealed(true);
          onRevealChange?.(true);
        }
      } finally {
        setRevealing(false);
      }
      return;
    }
    setRevealedText(evaluation.fullAnswer);
    setRevealed(true);
    onRevealChange?.(true);
  };

  return (
    <div
      data-testid="torah-teacher-evaluation"
      className="mt-5 rounded-xl border border-[#C69E4B]/28 bg-[#0E1117]/90 p-4 text-xs leading-relaxed shadow-[inset_0_1px_0_rgba(228,207,163,0.08)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C69E4B]/20 pb-2">
        <span className="font-semibold text-[#F6EFE0]">
          {evaluation.phase === 'evaluated'
            ? strings.teacherPhaseEvaluated
            : strings.teacherPhasePrompt}
        </span>
        <span className="rounded-full border border-[#C69E4B]/25 bg-[#181B22] px-2 py-0.5 text-[11px] font-medium text-[#E4CFA3]">
          {strings.levelLabels[evaluation.studyLevel]}
        </span>
      </div>

      {evaluation.whatWasCorrect && (
        <div className="mt-3">
          <p className="font-semibold text-[#DFC27C]">{strings.teacherCorrectLabel}</p>
          <p className="mt-0.5 text-[#F6EFE0]/90">{evaluation.whatWasCorrect}</p>
        </div>
      )}

      {evaluation.whatWasIncomplete && (
        <div className="mt-3">
          <p className="font-semibold text-[#F6EFE0]">{strings.teacherIncompleteLabel}</p>
          <p className="mt-0.5 text-[#B7B0A1]">{evaluation.whatWasIncomplete}</p>
        </div>
      )}

      {evaluation.hint && (
        <div
          data-testid="torah-teacher-hint"
          className="mt-3 flex items-start gap-2 rounded-lg border border-[#C69E4B]/20 bg-[#181B22]/80 px-3 py-2 text-[#F6EFE0]/90"
        >
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DFC27C]" />
          <div>
            <span className="font-semibold text-[#E4CFA3]">{strings.teacherHintLabel}: </span>
            <span>{evaluation.hint}</span>
          </div>
        </div>
      )}

      {canReveal && (
        <div className="mt-3">
          {revealed && displayFullAnswer ? (
            <div
              data-testid="torah-teacher-full-answer"
              className="rounded-lg border border-[#C69E4B]/30 bg-[#07090D]/80 px-3 py-2.5"
            >
              <p className="font-semibold text-[#E4CFA3]">{strings.teacherFullAnswerLabel}</p>
              <p className="mt-1 whitespace-pre-wrap text-[#F6EFE0]/90">{displayFullAnswer}</p>
            </div>
          ) : (
            <button
              type="button"
              disabled={revealing}
              data-testid="torah-teacher-reveal-btn"
              onClick={() => void handleRevealClick()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#C69E4B]/40 bg-[#181B22] px-3.5 font-medium text-[#E4CFA3] hover:border-[#DFC27C] hover:text-[#FFF6DC] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {revealing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span>{strings.teacherRevealAnswer}</span>
            </button>
          )}
        </div>
      )}

      {evaluation.followUpQuestion && (
        <button
          type="button"
          onClick={() => onAskFollowUp(evaluation.followUpQuestion!)}
          className="mt-3 flex w-full items-start gap-2 border-t border-[#C69E4B]/20 pt-3 text-start text-[#DFC27C] hover:text-[#FFF6DC] hover:underline cursor-pointer"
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
