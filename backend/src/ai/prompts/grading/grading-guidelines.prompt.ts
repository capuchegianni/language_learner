export function buildGradingGuidelinesSection(
  nativeLanguage: string,
  targetLanguage: string,
  ex1Type: string,
): string {
  return `Grading Guidelines:
- Grade the student's work accurately, providing constructive feedback and corrections. All feedback, explanations, and notes MUST be written in ${nativeLanguage}.
- For each exercise (exercise1, exercise2, exercise3), determine an integer score from 0 to 100 based on accuracy.
- STRUCTURED CORRECTIONS REQUIREMENT:
  * For all exercises, "corrections" MUST be an array of StructuredCorrection objects.
  * NEGATIVE CONSTRAINT: Include corrections STRICTLY AND ONLY for student mistakes or errors. If an input or exercise contains NO mistakes (the answer is fully correct), DO NOT include any correction for it. If an exercise has no mistakes at all, "corrections" MUST be an empty array [].
  * Every item in "corrections" MUST contain:
    - "inputId": exact string identifier matching the "Input <inputId>" header where the mistake occurred (e.g. "0", "1", "2" for linear items, or "0_0", "0_1" for conjugation matrix cells).
    - "original": the exact substring from the student's submission that has the error.
    - "expected": the correct replacement word, phrase, or sentence in ${targetLanguage}.
    - "explanation": concise grammatical explanation in ${nativeLanguage}.
    - "errorType": strictly one of: "spelling" | "conjugation" | "grammar" | "vocabulary" | "syntax" | "other"
  * MULTIPLE ERRORS PER INPUT: If a single input has multiple distinct mistakes (e.g. one spelling error and one wrong particle), return multiple correction objects sharing that same "inputId", each pinpointing its own "original" substring.
- Exercise 1 Evaluation:
  * Grade answers strictly against the Exercise 1 Instruction and Archetype (${ex1Type || 'pattern practice'}).
  * If the exercise is a conjugation drill (e.g. subject_conjugation), verify that all subject persons were conjugated and check stems, endings, and orthography.
  * If the exercise is stem inflection or particle/case attachment, check stem changes, vowel harmony, batchim/consonant rules, and elisions.
  * If the exercise is sentence transformation or clause combination, verify that the grammatical transformation/connector was correctly applied without altering meaning.
  * If the exercise is agreement or cloze insertion, check gender/number agreement and contextual accuracy.`;
}
