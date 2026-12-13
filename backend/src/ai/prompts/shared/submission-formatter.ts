import { UserSubmission } from '../../interfaces/ai.interfaces';

export function parseExerciseContent(content: unknown): Record<string, unknown> {
  if (!content) return {};
  if (typeof content === 'string') {
    try {
      const parsed: unknown = JSON.parse(content);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof content === 'object' && !Array.isArray(content)) {
    return content as Record<string, unknown>;
  }
  return {};
}

export function formatUserSubmission(
  sub?: UserSubmission,
  subjectPronouns?: string[],
  targetWords?: string[],
): string {
  if (!sub) return 'N/A';

  if ('grid' in sub && sub.grid && typeof sub.grid === 'object') {
    const lines: string[] = [];
    const verbs =
      targetWords && targetWords.length > 0
        ? targetWords
        : Object.keys(sub.grid);

    verbs.forEach((verb, vIdx) => {
      const conjugations = sub.grid[verb];
      if (Array.isArray(conjugations)) {
        conjugations.forEach((conj, pIdx) => {
          const pronounLabel =
            subjectPronouns && subjectPronouns[pIdx]
              ? ` [${subjectPronouns[pIdx]}]`
              : '';
          lines.push(
            `  Input ${vIdx}_${pIdx} (${verb}${pronounLabel}): ${conj || '(no answer)'}`,
          );
        });
      } else if (conjugations !== undefined) {
        lines.push(`  Input ${vIdx} (${verb}): ${String(conjugations)}`);
      }
    });
    return lines.length > 0 ? lines.join('\n') : 'N/A';
  }

  if ('answers' in sub && Array.isArray(sub.answers)) {
    return (
      sub.answers
        .map((ans, idx) => `  Input ${idx}: ${ans || '(no answer)'}`)
        .join('\n') || 'N/A'
    );
  }

  if ('text' in sub && typeof sub.text === 'string') {
    return `  Input 0: ${sub.text.trim() || '(no answer)'}`;
  }

  return typeof sub === 'string' ? `  Input 0: ${sub}` : JSON.stringify(sub);
}
