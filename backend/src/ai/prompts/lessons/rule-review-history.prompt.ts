import { RuleReviewGenerationContext } from '../../interfaces/ai.interfaces';

export function buildRuleReviewHistorySection(
  recentLessonExercises: RuleReviewGenerationContext['recentLessonExercises'],
  pastMistakePatterns: string[],
): string {
  const sections: string[] = [];

  if (recentLessonExercises.length > 0) {
    const formattedLessons = recentLessonExercises.slice(0, 5).map((lesson, idx) => {
      const dateStr =
        lesson.lessonDate instanceof Date
          ? lesson.lessonDate.toISOString().slice(0, 10)
          : String(lesson.lessonDate).slice(0, 10);
      const parts: string[] = [`Recent Lesson ${idx + 1} (${dateStr}):`];
      if (lesson.exercise1Summary) {
        parts.push(`  - Exercise 1: ${lesson.exercise1Summary}`);
      }
      if (lesson.exercise2Sentences && lesson.exercise2Sentences.length > 0) {
        parts.push(`  - Exercise 2 Sentences: ${lesson.exercise2Sentences.join(' | ')}`);
      }
      if (lesson.exercise3Text) {
        parts.push(`  - Exercise 3 Text: ${lesson.exercise3Text}`);
      }
      return parts.join('\n');
    });

    sections.push(
      `### PREVIOUS LESSONS ON THIS RULE (AVOID DUPLICATES):\nDo NOT repeat the same target items, translation sentences, or story scenario from these recent lessons:\n${formattedLessons.join('\n')}`,
    );
  }

  if (pastMistakePatterns.length > 0) {
    const formattedMistakes = pastMistakePatterns
      .map((pattern, idx) => `  ${idx + 1}. ${pattern}`)
      .join('\n');

    sections.push(
      `### STUDENT WEAK SPOTS & PAST MISTAKES ON THIS RULE:\nDesign exercises that give the student targeted practice on these recurring weak spots:\n${formattedMistakes}`,
    );
  }

  return sections.join('\n\n');
}
