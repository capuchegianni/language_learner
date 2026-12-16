import { LessonExercise } from '../../../generated/prisma/client';
import { UserSubmission } from '../../interfaces/ai.interfaces';
import {
  formatUserSubmission,
  parseExerciseContent,
} from '../shared/submission-formatter';

export function buildGradingReferenceSection(
  lesson: {
    rule?: { title: string; explanation: string } | null;
  },
  attempt: {
    words?: Array<{ word: { targetLanguage: string; nativeLanguage: string } }>;
  },
  exercises: LessonExercise[],
  userSubmissions: Map<number, UserSubmission>,
  hasImages: boolean,
  _nativeLanguage: string,
  _targetLanguage: string,
): { referenceBlock: string; ex1Type: string; ocrNote: string } {
  const ex1 = exercises.find((e) => e.exerciseNumber === 1);
  const ex1Content = parseExerciseContent(ex1?.content);
  const ex1TargetWordsRaw =
    Array.isArray(ex1Content.targetWords) && ex1Content.targetWords.length > 0
      ? ex1Content.targetWords
      : Array.isArray(ex1Content.sampleWords) && ex1Content.sampleWords.length > 0
        ? ex1Content.sampleWords
        : [];
  const ex1TargetWords = ex1TargetWordsRaw.map(String);

  const isSubjectConjugation =
    ex1Content.type === 'subject_conjugation' &&
    ex1TargetWords.length > 0 &&
    Array.isArray(ex1Content.subjectPronouns) &&
    ex1Content.subjectPronouns.length > 0;

  let ex1TargetItemsFormatted = '';
  if (isSubjectConjugation) {
    const pronouns = ex1Content.subjectPronouns as unknown[];
    const lines: string[] = [];
    ex1TargetWords.forEach((verb, vIdx) => {
      pronouns.forEach((pronoun, pIdx) => {
        lines.push(
          `  Input ${vIdx}_${pIdx} (${String(verb)} [${String(pronoun)}]): conjugate for this pronoun`,
        );
      });
    });
    ex1TargetItemsFormatted = lines.join('\n');
  } else if (ex1TargetWords.length > 0) {
    ex1TargetItemsFormatted = ex1TargetWords
      .map((item, idx) => `  Input ${idx}: ${String(item)}`)
      .join('\n');
  }

  const ex1Type =
    typeof ex1Content.type === 'string' && ex1Content.type.trim().length > 0
      ? ex1Content.type.trim()
      : 'pattern practice';
  const ex1TypeInfo =
    typeof ex1Content.type === 'string'
      ? `Exercise 1 Archetype: ${ex1Content.type}\n`
      : '';

  const ex2 = exercises.find((e) => e.exerciseNumber === 2);
  const ex2Content = parseExerciseContent(ex2?.content);
  const ex2SentencesFormatted = Array.isArray(ex2Content.sentencesToTranslate)
    ? (ex2Content.sentencesToTranslate as unknown[])
        .map((s, idx) => `  Input ${idx}: ${String(s)}`)
        .join('\n')
    : '';

  const ex3 = exercises.find((e) => e.exerciseNumber === 3);
  const ex3Content = parseExerciseContent(ex3?.content);
  const ex3Text =
    typeof ex3Content.textToTranslate === 'string' ? ex3Content.textToTranslate : '';

  const subjectPronouns = Array.isArray(ex1Content.subjectPronouns)
    ? (ex1Content.subjectPronouns as string[])
    : undefined;

  const ex1Submission = formatUserSubmission(
    userSubmissions.get(1),
    subjectPronouns,
    isSubjectConjugation ? ex1TargetWords : undefined,
  );
  const ex2Submission = formatUserSubmission(userSubmissions.get(2));
  const ex3Submission = formatUserSubmission(userSubmissions.get(3));

  const ruleTitle = lesson.rule?.title || 'General Grammar';
  const ruleExplanation = lesson.rule?.explanation || '';
  const vocabularyList =
    attempt.words && attempt.words.length > 0
      ? attempt.words
          .map((w) => `${w.word.targetLanguage} (${w.word.nativeLanguage})`)
          .join(', ')
      : 'N/A';

  const referenceBlock = `Lesson Reference:
Rule: ${ruleTitle} (${ruleExplanation})
Vocabulary: ${vocabularyList}

Exercise Prompts:
${ex1TypeInfo}Exercise 1 Instruction: ${ex1?.instruction || 'Exercise 1'}
Exercise 1 Target Items (Matching inputId headers):
${ex1TargetItemsFormatted}

Exercise 2 Instruction: ${ex2?.instruction || 'Exercise 2'}
Exercise 2 Sentences to Translate (Sequential inputs 0..N):
${ex2SentencesFormatted}

Exercise 3 Instruction: ${ex3?.instruction || 'Exercise 3'}
Exercise 3 Text to Translate (Input 0):
  Input 0: ${ex3Text}

Student Submission:
[Exercise 1 Submission]
${ex1Submission}

[Exercise 2 Submission]
${ex2Submission}

[Exercise 3 Submission]
${ex3Submission}`;

  const ocrNote = hasImages
    ? 'NOTE: Images of handwritten answers are attached. First perform OCR to transcribe the student handwriting into the input slots (e.g. Input 0, Input 1, or Input 0_0) for each exercise in userSubmission, and set handwrittenOcrText to the full transcription. Then evaluate each input slot identically.'
    : '';

  return { referenceBlock, ex1Type, ocrNote };
}
