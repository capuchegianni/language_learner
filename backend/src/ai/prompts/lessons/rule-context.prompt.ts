import { RuleExample } from '../../interfaces/ai.interfaces';

export function buildRuleContextSection(
  rule: {
    title: string;
    explanation: string;
    examples: RuleExample[];
    exceptions?: string | null;
  },
  nativeLanguage: string,
  targetLanguage: string,
): string {
  const examplesBlock =
    rule.examples.length > 0
      ? rule.examples
          .map(
            (ex, idx) =>
              `  ${idx + 1}. ${ex.targetLanguage} — "${ex.nativeLanguage}"${ex.explanation ? ` (${ex.explanation})` : ''}`,
          )
          .join('\n')
      : '  (none)';

  const exceptionsBlock = rule.exceptions
    ? `\nExceptions / Notes: ${rule.exceptions}`
    : '';

  return `### TARGET GRAMMAR RULE (${targetLanguage} -> ${nativeLanguage}):
Title: "${rule.title}"
Explanation: ${rule.explanation}
Rule Examples (already shown to the student):
${examplesBlock}${exceptionsBlock}

IMPORTANT CONSTRAINT: Do NOT repeat, copy, or reuse any of the rule example sentences above in Exercise 1, Exercise 2, or Exercise 3. Create fresh, original practice items.`;
}
