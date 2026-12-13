export function buildRuleProposalsPromptSection(
  knownRulesList: string[],
  count: number,
  excludeRulesList: string[],
  nativeLanguage: string,
  targetLanguage: string,
): string {
  const excludedBlock =
    excludeRulesList.length > 0
      ? `\nAlso explicitly EXCLUDE these rules from your proposals, as they were recently proposed or rejected:\nExcluded rules: [${excludeRulesList.join(', ')}]\n`
      : '';

  return `Given the list of known grammar rules/expressions already learned by the student:
Known rules: [${knownRulesList.join(', ')}]${excludedBlock}
Propose ${count} NEW, highly practical ${targetLanguage} grammar rules or conversational expressions suitable for the next daily lessons.
Output strictly valid JSON with no extra markdown code block delimiters or text, in the following format:
[
  {
    "title": "Rule name (provide a concise rule name in ${targetLanguage})",
    "category": "Grammar / Conjugation / Expression",
    "briefExplanation": "Short 1-sentence summary in ${nativeLanguage} of what it does",
    "difficulty": "Beginner"
  }
]`;
}
