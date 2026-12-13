import { formatExerciseOneMatrix } from '../../constants/exercise-one-matrix.constant';

export function buildEx1Section(
  ruleTitle: string,
  nativeLanguage: string,
  targetLanguage: string,
): { matrixBlock: string; schemaBlock: string } {
  const exercise1MatrixText = formatExerciseOneMatrix(targetLanguage, nativeLanguage);

  const matrixBlock = `### EXERCISE 1 PEDAGOGICAL DECISION MATRIX:
Review the following archetypes grouped by pedagogical category. You must select the ONE archetype that yields the highest communicative and pedagogical value for "${ruleTitle}" in ${targetLanguage}:
${exercise1MatrixText}

Exercise 1 Selection Principles:
1. Matrix Evaluation: Evaluate "${ruleTitle}" and ${targetLanguage} against the "When to use" and "Do NOT use when" criteria of each category in the Matrix above. Select the ONE archetype whose pedagogical objective matches this lesson's exact grammatical or communicative nature.
2. Lexical & Pedagogical Integrity: The exercise must adapt to the lesson, never the reverse. NEVER distort, truncate, or hallucinate words (e.g. converting non-verbs into verbs or stripping reflexive markers) to force-fit an archetype.
3. Instruction Language: Formulate the "instruction" for exercise 1 STRICTLY in natural, fluent ${nativeLanguage}, clearly explaining the exact format the student should write.
4. Target Words: Populate "targetWords" matching the chosen archetype's count and format, drawn from the lesson vocabulary. Mirror them in "sampleWords".`;

  const schemaBlock = `  "exercise1": {
    "type": "chosen_archetype_id",
    "instruction": "Pedagogical prompt in ${nativeLanguage} tailored to the chosen exercise type and rule",
    "targetWords": ["item1", "item2", "item3"],
    "sampleWords": ["item1", "item2", "item3"],
    "subjectPronouns": ["pronoun1", "pronoun2", "..."] // ONLY include when type is "subject_conjugation", omit otherwise
  },`;

  return { matrixBlock, schemaBlock };
}
