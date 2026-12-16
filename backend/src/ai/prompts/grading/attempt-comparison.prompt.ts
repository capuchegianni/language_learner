import {
  GradingHistoryContext,
  PastAttemptSummary,
} from '../../interfaces/ai.interfaces';

function formatAttemptSummary(
  att: PastAttemptSummary,
  includeLessonTitle: boolean,
): string {
  const titlePart =
    includeLessonTitle && att.lessonTitle ? ` — "${att.lessonTitle}"` : '';
  const header = `  * Attempt #${att.attemptNumber}${titlePart} (Overall Score: ${att.overallScore}%)`;
  const general = att.generalFeedback
    ? `    General Feedback: ${att.generalFeedback}`
    : '';
  const exercises = att.exercises
    .map((ex) => {
      const scoreText = ex.score !== null ? `${ex.score}%` : 'N/A';
      const corrText =
        ex.corrections.length > 0
          ? ex.corrections
              .map(
                (c) =>
                  `[${c.errorType}] "${c.original}" -> "${c.expected}"`,
              )
              .join('; ')
          : 'no errors';
      return `    - Exercise ${ex.exerciseNumber} (${scoreText}): ${ex.feedback || '(no feedback)'} | Mistakes: ${corrText}`;
    })
    .join('\n');

  return [header, general, exercises].filter(Boolean).join('\n');
}

export function buildAttemptComparisonSection(
  historyContext: GradingHistoryContext | undefined,
  nativeLanguage: string,
): string {
  if (!historyContext) return '';

  const hasLessonHistory =
    historyContext.attemptNumber > 1 &&
    historyContext.previousLessonAttempts.length > 0;
  const hasRuleHistory =
    historyContext.isRuleReview &&
    historyContext.previousRuleAttempts.length > 0;

  if (!hasLessonHistory && !hasRuleHistory) {
    return '';
  }

  const sections: string[] = [];

  if (hasLessonHistory) {
    const formatted = historyContext.previousLessonAttempts
      .slice(-3)
      .map((att) => formatAttemptSummary(att, false))
      .join('\n');

    sections.push(`### PRIOR ATTEMPTS ON THIS EXACT LESSON (CURRENT ATTEMPT #${historyContext.attemptNumber}):
${formatted}

RETRY COMPARISON INSTRUCTIONS:
- In "generalFeedback" and each exercise's "feedback" (written in ${nativeLanguage}), explicitly compare the student's current submission against these prior attempts: highlight score/accuracy progress, previously missed items that are now fixed, and any recurring mistakes that still need attention.
- IMPORTANT OBJECTIVITY RULE: Keep every numeric "score" and every item in "corrections" strictly objective against the CURRENT submission only (do NOT inflate/deflate scores or add corrections from older attempts).`);
  }

  if (hasRuleHistory) {
    const formatted = historyContext.previousRuleAttempts
      .slice(-3)
      .map((att) => formatAttemptSummary(att, true))
      .join('\n');

    sections.push(`### PRIOR GRADED ATTEMPTS ON OTHER LESSONS OF THIS SAME RULE:
${formatted}

RULE MASTERY PROGRESSION INSTRUCTIONS:
- In "generalFeedback" (written in ${nativeLanguage}), comment briefly on the student's cross-lesson mastery progression on this grammar rule (noting recurring patterns or clear improvement compared to those earlier lessons).
- IMPORTANT OBJECTIVITY RULE: Keep every numeric "score" and every item in "corrections" strictly objective against the CURRENT submission only.`);
  }

  return sections.join('\n\n');
}
