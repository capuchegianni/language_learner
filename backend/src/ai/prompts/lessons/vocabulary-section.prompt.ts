export type VocabularySectionOptions =
  | {
      mode: 'initial';
      wordsCount: number;
      knownWordsList: string[];
      targetLanguage: string;
      nativeLanguage: string;
    }
  | {
      mode: 'review';
      knownWords: Array<{ targetLanguage: string; nativeLanguage: string }>;
      targetLanguage: string;
      nativeLanguage: string;
    };

export function buildVocabularySection(opts: VocabularySectionOptions): {
  promptBlock: string;
  schemaBlock: string;
} {
  if (opts.mode === 'initial') {
    const knownWordsText =
      opts.knownWordsList.length > 0
        ? opts.knownWordsList.join(', ')
        : '(none yet)';

    return {
      promptBlock: `### VOCABULARY REQUIREMENT (NEW WORDS):
Introduce exactly ${opts.wordsCount} brand-new ${opts.targetLanguage} words (meanings in ${opts.nativeLanguage}) that reinforce the target rule and are strictly NOT in the known words list below.
List of known words (DO NOT reuse in "newWords"): \`${knownWordsText}\``,
      schemaBlock: `  "newWords": [
    { "targetLanguage": "word in ${opts.targetLanguage}", "nativeLanguage": "meaning in ${opts.nativeLanguage}", "pronunciation": "romanized pronunciation", "partOfSpeech": "verb/noun" }
    // IMPORTANT: exactly ${opts.wordsCount} items — every word here MUST be brand new and must NOT appear in the "List of known words"
  ],`,
    };
  }

  const knownPoolBlock =
    opts.knownWords.length > 0
      ? `Draw vocabulary primarily from the student's known word bank below:\n[${opts.knownWords.map((w) => `${w.targetLanguage} (${w.nativeLanguage})`).join(', ')}]`
      : `The student does not have a saved vocabulary pool yet. Use simple, basic everyday beginner vocabulary in ${opts.targetLanguage} (with clear ${opts.nativeLanguage} meanings in prompts) so the student can focus cleanly on practicing the grammar rule.`;

  return {
    promptBlock: `### VOCABULARY REQUIREMENT (RULE REVIEW — NO NEW WORDS):
This is a Rule Review practice lesson. Do NOT introduce a "newWords" list and do NOT include a "newWords" field in the JSON output.
${knownPoolBlock}`,
    schemaBlock: '',
  };
}
