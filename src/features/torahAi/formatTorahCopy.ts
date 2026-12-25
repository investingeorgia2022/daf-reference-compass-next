import type { TorahAiStrings } from './torahAiI18n';
import type { TorahAiMessageRecord } from './torahAiTypes';

export interface FormatTorahCopyOptions {
  /** Only include Teacher evaluation expected answer when explicitly revealed. */
  teacherAnswerRevealed?: boolean | undefined;
}

/**
 * Formats a complete Torah AI assistant message for clipboard export,
 * including main answer, Teacher feedback (expected answer only once revealed),
 * Daily Halachot cards, and verified source citations in ka/he/en.
 */
export function formatTorahMessageForCopy(
  msg: TorahAiMessageRecord,
  strings: TorahAiStrings,
  options: FormatTorahCopyOptions = {},
): string {
  const sections: string[] = [];
  const mainAnswer = msg.content.trim();
  if (mainAnswer) {
    sections.push(mainAnswer);
  }

  const citById = new Map(msg.citations.map((c) => [c.sourceId.toUpperCase(), c]));
  const formatSourceRefs = (ids?: string[] | null): string[] => {
    if (!Array.isArray(ids)) return [];
    const refs: string[] = [];
    for (const id of ids) {
      if (typeof id !== 'string') continue;
      const cit = citById.get(id.toUpperCase());
      if (cit) {
        refs.push(`[${cit.index}] ${cit.canonicalRef}${cit.sourceUrl ? ` — ${cit.sourceUrl}` : ''}`);
      }
    }
    return refs;
  };

  if (msg.teacherEvaluation) {
    const ev = msg.teacherEvaluation;
    const revealed = Boolean(options.teacherAnswerRevealed ?? ev.answerRevealed);
    const lines: string[] = [
      `${ev.phase === 'evaluated' ? strings.teacherPhaseEvaluated : strings.teacherPhasePrompt} (${strings.levelLabels[ev.studyLevel]})`,
    ];
    if (ev.whatWasCorrect) {
      lines.push(`${strings.teacherCorrectLabel}: ${ev.whatWasCorrect}`);
    }
    if (ev.whatWasIncomplete) {
      lines.push(`${strings.teacherIncompleteLabel}: ${ev.whatWasIncomplete}`);
    }
    if (ev.hint) {
      lines.push(`${strings.teacherHintLabel}: ${ev.hint}`);
    }
    if (revealed && ev.fullAnswer) {
      lines.push(`${strings.teacherFullAnswerLabel}: ${ev.fullAnswer}`);
    }
    if (ev.followUpQuestion) {
      lines.push(`${strings.teacherFollowUpLabel}: ${ev.followUpQuestion}`);
    }
    const evRefs = formatSourceRefs(ev.sourceIds);
    if (evRefs.length > 0) {
      lines.push(`${strings.supportingSources}: ${evRefs.join('; ')}`);
    }
    sections.push(lines.join('\n'));
  }

  if (msg.dailyHalachot && msg.dailyHalachot.length > 0) {
    const header = msg.lessonTopic
      ? `${strings.dailyTitle} — ${msg.lessonTopic}`
      : strings.dailyTitle;
    const cardBlocks = msg.dailyHalachot.map((item) => {
      const lines: string[] = [
        `${item.index}. ${item.title} [${strings.rulingLabels[item.rulingKind]}]`,
        item.canonicalRef,
      ];
      if (item.originalHebrew) {
        lines.push(`${strings.sourceLayerOriginal}: ${item.originalHebrew}`);
      }
      if (item.explanation) {
        lines.push(item.explanation);
      }
      if (item.practicalImplications) {
        lines.push(`${strings.dailyPracticalLabel}: ${item.practicalImplications}`);
      }
      if (item.comprehensionQuestion) {
        lines.push(`${strings.dailyComprehensionLabel}: ${item.comprehensionQuestion}`);
      }
      const itemRefs = formatSourceRefs(item.sourceIds);
      if (itemRefs.length > 0) {
        lines.push(`${strings.supportingSources}: ${itemRefs.join('; ')}`);
      }
      return lines.join('\n');
    });
    sections.push([header, ...cardBlocks].join('\n\n'));
  }

  if (msg.citations.length > 0) {
    const citationLines = msg.citations.map((c) => {
      const heLabel = c.heRef ? ` (${c.heRef})` : '';
      return `[${c.index}] ${c.canonicalRef}${heLabel} — ${c.sourceUrl}`;
    });
    sections.push([`${strings.sources}:`, ...citationLines].join('\n'));
  }

  return sections.filter(Boolean).join('\n\n');
}
