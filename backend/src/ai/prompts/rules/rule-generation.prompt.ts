export function buildRuleGenerationPromptSection(
  ruleTitle: string,
  knownRulesList: string[],
  nativeLanguage: string,
  targetLanguage: string,
): string {
  const knownRulesBlock =
    knownRulesList.length > 0
      ? `Rules already learned by the student: [${knownRulesList.join(', ')}]`
      : 'Rules already learned by the student: (none yet)';

  return `If the requested rule or topic "${ruleTitle}" is completely unrelated to learning ${targetLanguage}, nonsense, or inappropriate, return exactly this JSON:
{ "error": "This topic is invalid or unrelated to learning ${targetLanguage}. Please enter a valid grammar rule, vocabulary topic, or conversational phrase." }
If the requested rule or topic "${ruleTitle}" is asking you to teach or generate content for a language other than ${targetLanguage} or mentions another target language, return exactly this JSON:
{ "error": "This language is not your selected language or is not handled by our AI." }

Otherwise, generate a thorough pedagogical grammar/expression rule explanation in JSON.
Target Rule: "${ruleTitle}"
Native Language: ${nativeLanguage}
Target Language: ${targetLanguage}
${knownRulesBlock}

Follow this exact JSON structure:
{
  "title": "${ruleTitle}",
  "explanation": "Thorough, structured pedagogical explanation written in ${nativeLanguage}. Do not write a shallow 1-2 sentence summary. Separate each of the following sections with double newlines (\\\\n\\\\n) so the text breathes and is easily readable:\\n\\n1. Core Meaning & Function: What communicative purpose, grammatical relation, or nuance this pattern expresses in ${targetLanguage}.\\n\\n2. Formation & Structural Formula: Clear step-by-step construction rules showing how it is built or attached to words (e.g. verb/noun/adjective conjugation patterns, prefixes/suffixes, auxiliary particles, word order, or phonological/euphonic changes specific to ${targetLanguage}).\\n\\n3. Context & Register: When and where this form is appropriate (e.g. level of politeness, formal vs. colloquial, spoken vs. written discourse).",
  "examples": [
    {
      "targetLanguage": "Full natural example sentence in ${targetLanguage}",
      "nativeLanguage": "Accurate, natural translation in ${nativeLanguage}",
      "explanation": "Clear structural breakdown in ${nativeLanguage} (identifying the root word, endings/particles/auxiliaries applied, and the specific grammatical context)"
    },
    {
      "targetLanguage": "Second contrasting example in ${targetLanguage} (demonstrating a different grammatical condition, stem ending, or context)",
      "nativeLanguage": "Accurate, natural translation in ${nativeLanguage}",
      "explanation": "Breakdown highlighting the specific morphological or syntactic variation used here in ${nativeLanguage}"
    },
    {
      "targetLanguage": "Third practical, authentic everyday example in ${targetLanguage}",
      "nativeLanguage": "Accurate, natural translation in ${nativeLanguage}",
      "explanation": "Breakdown of the expression and nuance in ${nativeLanguage}"
    }
  ],
  "exceptions": "Important irregular forms, structural constraints (e.g. clause types, tense/aspect restrictions, compatible parts of speech), or frequent learner errors in ${targetLanguage} explained clearly in ${nativeLanguage}. If there are genuinely no irregular forms, explain common usage mistakes or subtle nuances to be careful of."
}`;
}
