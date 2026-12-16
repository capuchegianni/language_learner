export interface ProposedRule {
  title: string;
  category: string;
  briefExplanation: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
}

export interface RuleExample {
  targetLanguage: string;
  nativeLanguage: string;
  explanation?: string;
}

export interface GeneratedRulePayload {
  title: string;
  explanation: string;
  examples: RuleExample[];
  exceptions?: string;
}

export interface GeneratedExercisesPayload {
  newWords?: Array<{
    targetLanguage: string;
    nativeLanguage: string;
    pronunciation?: string;
    partOfSpeech?: string;
  }>;
  exercise1: {
    instruction: string;
    targetWords: string[];
    sampleWords: string[];
    type?: string;
    subjectPronouns?: string[];
  };
  exercise2: {
    instruction: string;
    sentencesToTranslate: string[];
  };
  exercise3: {
    instruction: string;
    textToTranslate: string;
  };
  rawPrompt: string;
}

export interface LessonContent {
  rule: {
    title: string;
    explanation: string;
    examples: Array<{ targetLanguage: string; nativeLanguage: string; explanation?: string }>;
    exceptions?: string;
  };
  newWords: Array<{
    targetLanguage: string;
    nativeLanguage: string;
    pronunciation?: string;
    partOfSpeech?: string;
  }>;
  exercise1: {
    instruction: string;
    targetWords: string[];
    sampleWords: string[];
    type?: string;
    subjectPronouns?: string[];
  };
  exercise2: {
    instruction: string;
    sentencesToTranslate: string[];
  };
  exercise3: {
    instruction: string;
    textToTranslate: string;
  };
  rawPrompt: string;
}

export type CorrectionErrorType =
  | 'spelling'
  | 'conjugation'
  | 'grammar'
  | 'vocabulary'
  | 'syntax'
  | 'other';

export interface StructuredCorrection {
  inputId: string; // "0", "1", "2" or "0_0", "0_1" for 2D matrix
  original: string;
  expected: string;
  explanation: string;
  errorType: CorrectionErrorType;
}

export interface ExerciseGrading {
  score: number;
  corrections: StructuredCorrection[];
  feedback: string;
}

export interface GradingResult {
  overallScore: number; // 0-100
  generalFeedback: string;
  exercise1: ExerciseGrading;
  exercise2: ExerciseGrading;
  exercise3: ExerciseGrading;
  handwrittenOcrText?: string | null;
}

export interface PastAttemptSummary {
  attemptNumber: number;
  lessonTitle?: string | null;
  completedAt?: Date | string | null;
  overallScore: number;
  generalFeedback?: string | null;
  exercises: Array<{
    exerciseNumber: number;
    score: number | null;
    feedback?: string | null;
    corrections: StructuredCorrection[];
  }>;
}

export interface RuleReviewGenerationContext {
  rule: {
    title: string;
    explanation: string;
    examples: RuleExample[];
    exceptions?: string | null;
  };
  knownWords: Array<{ targetLanguage: string; nativeLanguage: string }>;
  recentLessonExercises: Array<{
    lessonDate: Date | string;
    exercise1Summary?: string;
    exercise2Sentences?: string[];
    exercise3Text?: string;
  }>;
  pastMistakePatterns: string[];
}

export interface GradingHistoryContext {
  attemptNumber: number;
  isRuleReview: boolean;
  previousLessonAttempts: PastAttemptSummary[]; // up to last 3 graded attempts on same lessonId
  previousRuleAttempts: PastAttemptSummary[]; // up to last 3 graded attempts on other lessons of same ruleId
}

export interface UserLanguages {
  nativeLanguage: string;
  targetLanguage: string;
}

export type UserSubmission =
  | { grid: Record<string, string[]> } // Ex 1 (Conjugation matrix variant)
  | { answers: string[] } // Ex 1 & Ex 2 (Standard lists: word endings, sentence translations, connector choices)
  | { text: string }; // Ex 3 (Story translation, free-form paragraphs, or raw OCR fallback)
