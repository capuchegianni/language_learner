import {
  Lesson,
  LessonAttempt,
  LessonContent,
  GradingResult,
  StructuredCorrection,
  CorrectionErrorType,
} from '../types';

const LINE_SPLIT_RE = /\r?\n/;

function safeParseRecord(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? '')) : [];
}

export function getLatestAttempt(lesson: Lesson): LessonAttempt | null {
  if (!lesson.attempts || lesson.attempts.length === 0) {
    return null;
  }
  return lesson.attempts.reduce((latest, current) =>
    current.attemptNumber > latest.attemptNumber ? current : latest,
  );
}

export function getOpenAttempt(lesson: Lesson): LessonAttempt | null {
  if (!lesson.attempts || lesson.attempts.length === 0) {
    return null;
  }
  const openAttempts = lesson.attempts.filter(
    (a) => a.status === 'GENERATED' || a.status === 'SUBMITTED',
  );
  if (openAttempts.length === 0) {
    return null;
  }
  return openAttempts.reduce((latest, current) =>
    current.attemptNumber > latest.attemptNumber ? current : latest,
  );
}

export function getAttemptByNumber(
  lesson: Lesson,
  attemptNumber: number,
): LessonAttempt | null {
  if (!lesson.attempts || lesson.attempts.length === 0) {
    return null;
  }
  return lesson.attempts.find((a) => a.attemptNumber === attemptNumber) ?? null;
}

export function getLessonWordsCount(lesson: Lesson): number {
  if (!lesson.attempts || lesson.attempts.length === 0) {
    return 0;
  }
  return lesson.attempts.reduce((sum, attempt) => {
    const count =
      attempt.wordsCount > 0 ? attempt.wordsCount : (attempt.words?.length ?? 0);
    return sum + count;
  }, 0);
}

export function parseLessonContent(
  lesson: Lesson,
  attempt?: LessonAttempt | null,
): LessonContent | null {
  if (lesson.exercises && lesson.exercises.length > 0) {
    const ex1 = lesson.exercises.find((e) => e.exerciseNumber === 1);
    const ex2 = lesson.exercises.find((e) => e.exerciseNumber === 2);
    const ex3 = lesson.exercises.find((e) => e.exerciseNumber === 3);

    const ex1Content = safeParseRecord(ex1?.content);
    const ex2Content = safeParseRecord(ex2?.content);
    const ex3Content = safeParseRecord(ex3?.content);

    let parsedRuleExamples: unknown = [];
    if (lesson.rule?.examples) {
      if (typeof lesson.rule.examples === 'string') {
        try {
          parsedRuleExamples = JSON.parse(lesson.rule.examples);
        } catch {
          parsedRuleExamples = [];
        }
      } else {
        parsedRuleExamples = lesson.rule.examples;
      }
    }

    const targetAttempt = attempt ?? lesson.attempts?.[0] ?? null;

    return {
      rule: {
        title: lesson.rule?.title || lesson.title || '',
        explanation: lesson.rule?.explanation || '',
        examples: Array.isArray(parsedRuleExamples)
          ? (parsedRuleExamples as LessonContent['rule']['examples'])
          : [],
        exceptions: lesson.rule?.exceptions,
      },
      newWords:
        targetAttempt?.words?.map((w) => ({
          targetLanguage: w.word.targetLanguage,
          nativeLanguage: w.word.nativeLanguage,
          pronunciation: w.word.pronunciation,
          partOfSpeech: w.word.partOfSpeech,
        })) || [],
      exercise1: {
        instruction: ex1?.instruction || 'Exercise 1',
        targetWords: asStringArray(ex1Content.targetWords),
        sampleWords: asStringArray(ex1Content.sampleWords),
        type: typeof ex1Content.type === 'string' ? ex1Content.type : undefined,
        subjectPronouns: Array.isArray(ex1Content.subjectPronouns)
          ? asStringArray(ex1Content.subjectPronouns)
          : undefined,
      },
      exercise2: {
        instruction: ex2?.instruction || 'Exercise 2',
        sentencesToTranslate: asStringArray(ex2Content.sentencesToTranslate),
      },
      exercise3: {
        instruction: ex3?.instruction || 'Exercise 3',
        textToTranslate:
          typeof ex3Content.textToTranslate === 'string'
            ? ex3Content.textToTranslate
            : '',
      },
    };
  }

  return null;
}

export interface NormalizedExerciseCorrections {
  corrections: StructuredCorrection[];
  hasLegacyCorrections: boolean;
  legacyCorrections: string[];
}

/**
 * Normalizes correction items.
 * - If corrections contain legacy strings or lack valid `inputId` (or legacy `inputIndex`):
 *   sets `hasLegacyCorrections = true`, stores formatted strings in `legacyCorrections`, and clears `corrections`.
 * - If corrections are modern with `inputId`:
 *   sets `hasLegacyCorrections = false` and populates `corrections`.
 */
export function normalizeExerciseCorrections(rawCorrections: unknown): NormalizedExerciseCorrections {
  if (rawCorrections === null || rawCorrections === undefined) {
    return { corrections: [], hasLegacyCorrections: false, legacyCorrections: [] };
  }

  let parsed = rawCorrections;

  if (typeof rawCorrections === 'string') {
    const trimmed = rawCorrections.trim();
    if (!trimmed) {
      return { corrections: [], hasLegacyCorrections: false, legacyCorrections: [] };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { corrections: [], hasLegacyCorrections: true, legacyCorrections: [trimmed] };
    }
  }

  let parsedArray: unknown[];
  if (Array.isArray(parsed)) {
    parsedArray = parsed;
  } else if (parsed && typeof parsed === 'object') {
    parsedArray = [parsed];
  } else {
    return { corrections: [], hasLegacyCorrections: false, legacyCorrections: [] };
  }

  const allowedErrorTypes: readonly CorrectionErrorType[] = [
    'spelling',
    'conjugation',
    'grammar',
    'vocabulary',
    'syntax',
    'other',
  ];

  const modernCorrections: StructuredCorrection[] = [];
  const legacyStrings: string[] = [];
  let isLegacy = false;

  for (const item of parsedArray) {
    if (typeof item === 'string') {
      isLegacy = true;
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      let inputId: string | null = null;
      if (typeof obj.inputId === 'string' && obj.inputId.trim()) {
        inputId = obj.inputId.trim().replace(/^input\s*[:#]?\s*/i, '').trim() || null;
      } else if (typeof obj.inputId === 'number' && !isNaN(obj.inputId)) {
        inputId = String(Math.floor(obj.inputId));
      } else if (
        typeof obj.inputIndex === 'number' &&
        !isNaN(obj.inputIndex) &&
        obj.inputIndex >= 0
      ) {
        inputId = String(Math.floor(obj.inputIndex));
      } else if (typeof obj.inputIndex === 'string' && obj.inputIndex.trim()) {
        inputId = obj.inputIndex.trim().replace(/^input\s*[:#]?\s*/i, '').trim() || null;
      }

      if (inputId === null && typeof obj.item === 'string' && obj.item.trim()) {
        const itemMatch = obj.item.match(/^input\s*[:#]?\s*(\d+(?:_\d+)?)$/i);
        if (itemMatch) {
          inputId = itemMatch[1];
        }
      }

      if (inputId === null) {
        isLegacy = true;
      } else {
        const errorTypeStr =
          typeof obj.errorType === 'string' ? obj.errorType : 'other';
        const errorType: CorrectionErrorType = allowedErrorTypes.includes(
          errorTypeStr as CorrectionErrorType,
        )
          ? (errorTypeStr as CorrectionErrorType)
          : 'other';

        modernCorrections.push({
          inputId,
          original: obj.original != null ? String(obj.original) : '',
          expected: obj.expected != null ? String(obj.expected) : '',
          explanation:
            typeof obj.explanation === 'string' ? obj.explanation : '',
          errorType,
        });
      }
    }
  }

  if (isLegacy) {
    const allLegacy: string[] = [];
    for (const item of parsedArray) {
      if (typeof item === 'string') {
        allLegacy.push(item);
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const label =
          typeof obj.item === 'string'
            ? obj.item.trim()
            : typeof obj.inputId === 'string'
              ? `Input ${obj.inputId}`
              : '';
        const original = obj.original != null ? String(obj.original).trim() : '';
        const expected = obj.expected != null ? String(obj.expected).trim() : '';
        const explanation =
          typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
        const prefix = label ? `${label}: ` : '';
        const expPart = explanation ? ` (${explanation})` : '';
        allLegacy.push(`${prefix}${original} ➔ ${expected}${expPart}`.trim());
      }
    }
    return {
      corrections: [],
      hasLegacyCorrections: true,
      legacyCorrections: allLegacy,
    };
  }

  return {
    corrections: modernCorrections,
    hasLegacyCorrections: false,
    legacyCorrections: [],
  };
}

export function parseAiFeedback(
  lesson: Lesson,
  attempt?: LessonAttempt | null,
): GradingResult | null {
  const targetAttempt = attempt ?? getLatestAttempt(lesson);
  if (!targetAttempt) {
    return null;
  }

  if (
    targetAttempt.status !== 'GRADED' &&
    (targetAttempt.overallScore === null ||
      targetAttempt.overallScore === undefined)
  ) {
    return null;
  }

  const ex1 = targetAttempt.exerciseAttempts?.find(
    (e) => e.exerciseNumber === 1,
  );
  const ex2 = targetAttempt.exerciseAttempts?.find(
    (e) => e.exerciseNumber === 2,
  );
  const ex3 = targetAttempt.exerciseAttempts?.find(
    (e) => e.exerciseNumber === 3,
  );

  const norm1 = normalizeExerciseCorrections(ex1?.corrections);
  const norm2 = normalizeExerciseCorrections(ex2?.corrections);
  const norm3 = normalizeExerciseCorrections(ex3?.corrections);

  return {
    overallScore: targetAttempt.overallScore ?? 0,
    generalFeedback: targetAttempt.generalFeedback || '',
    handwrittenOcrText: targetAttempt.handwrittenOcrText ?? undefined,
    exercise1: {
      score: ex1?.score ?? 0,
      corrections: norm1.corrections,
      feedback: ex1?.feedback || '',
      hasLegacyCorrections: norm1.hasLegacyCorrections,
      legacyCorrections: norm1.legacyCorrections,
    },
    exercise2: {
      score: ex2?.score ?? 0,
      corrections: norm2.corrections,
      feedback: ex2?.feedback || '',
      hasLegacyCorrections: norm2.hasLegacyCorrections,
      legacyCorrections: norm2.legacyCorrections,
    },
    exercise3: {
      score: ex3?.score ?? 0,
      corrections: norm3.corrections,
      feedback: ex3?.feedback || '',
      hasLegacyCorrections: norm3.hasLegacyCorrections,
      legacyCorrections: norm3.legacyCorrections,
    },
  };
}

export interface ParsedUserSubmissionResult {
  ex1?: string;
  ex2?: string;
  ex3?: string;
  ex1Answers?: string[];
  ex2Answers?: string[];
  ex3Answer?: string;
}

export function parseUserSubmission(
  lesson: Lesson,
  attempt?: LessonAttempt | null,
): ParsedUserSubmissionResult | null {
  const targetAttempt = attempt ?? getLatestAttempt(lesson);
  if (
    !targetAttempt ||
    !targetAttempt.exerciseAttempts ||
    targetAttempt.exerciseAttempts.length === 0
  ) {
    return null;
  }

  const parseSub = (sub: unknown): unknown => {
    if (!sub) return null;
    if (typeof sub === 'string') {
      try {
        return JSON.parse(sub);
      } catch {
        return sub;
      }
    }
    return sub;
  };

  const asSubRecord = (sub: unknown): Record<string, unknown> | null => {
    return sub && typeof sub === 'object' && !Array.isArray(sub)
      ? (sub as Record<string, unknown>)
      : null;
  };

  const extractText = (rawSub: unknown): string => {
    const sub = parseSub(rawSub);
    if (!sub) return '';
    if (typeof sub === 'string') return sub;
    const obj = asSubRecord(sub);
    if (!obj) return '';
    if (typeof obj.text === 'string') return obj.text;
    if (Array.isArray(obj.answers)) return obj.answers.join('\n');
    const gridObj = asSubRecord(obj.grid);
    if (gridObj) {
      return Object.entries(gridObj)
        .map(([k, v]) => `${k} | ${Array.isArray(v) ? v.join(' | ') : String(v ?? '')}`)
        .join('\n');
    }
    return '';
  };

  const ex1Att = targetAttempt.exerciseAttempts.find(
    (e) => e.exerciseNumber === 1,
  );
  const ex2Att = targetAttempt.exerciseAttempts.find(
    (e) => e.exerciseNumber === 2,
  );
  const ex3Att = targetAttempt.exerciseAttempts.find(
    (e) => e.exerciseNumber === 3,
  );

  const ex1Prompt = lesson.exercises?.find((e) => e.exerciseNumber === 1);
  const ex2Prompt = lesson.exercises?.find((e) => e.exerciseNumber === 2);

  const ex1Content = safeParseRecord(ex1Prompt?.content);
  const ex2Content = safeParseRecord(ex2Prompt?.content);

  const parseLegacyTextAnswers = (
    rawText: string,
    prompts?: string[],
  ): string[] => {
    if (!rawText) return [];

    const lines = rawText.split(LINE_SPLIT_RE);

    if (Array.isArray(prompts) && prompts.length > 0) {
      const answers: string[] = prompts.map(() => '');
      const matched: boolean[] = prompts.map(() => false);
      let currentIdx = -1;

      for (const line of lines) {
        let foundIdx = -1;
        let valueAfterPrefix = '';

        for (let i = 0; i < prompts.length; i++) {
          if (matched[i]) continue;
          const prompt = prompts[i];
          const trimmedPrompt = prompt.trim();
          if (line.startsWith(`${prompt}:`)) {
            foundIdx = i;
            valueAfterPrefix = line.slice(prompt.length + 1).trim();
            break;
          }
          if (trimmedPrompt && line.trimStart().startsWith(`${trimmedPrompt}:`)) {
            foundIdx = i;
            const startIdx = line.indexOf(`${trimmedPrompt}:`);
            valueAfterPrefix = line.slice(startIdx + trimmedPrompt.length + 1).trim();
            break;
          }
        }

        if (foundIdx !== -1) {
          answers[foundIdx] = valueAfterPrefix;
          matched[foundIdx] = true;
          currentIdx = foundIdx;
        } else if (currentIdx !== -1 && line.trim()) {
          answers[currentIdx] = answers[currentIdx]
            ? `${answers[currentIdx]}\n${line}`
            : line;
        }
      }

      if (matched.some(Boolean)) {
        return answers;
      }
    }

    return lines.length > 1 ? lines : [rawText];
  };

  const extractAnswers = (rawSub: unknown, prompts?: string[]): string[] => {
    const sub = parseSub(rawSub);
    if (!sub) return [];
    if (typeof sub === 'string') {
      return parseLegacyTextAnswers(sub, prompts);
    }
    const obj = asSubRecord(sub);
    if (!obj) return [];
    if (Array.isArray(obj.answers)) {
      return obj.answers.map((a: unknown) => String(a ?? ''));
    }
    const gridObj = asSubRecord(obj.grid);
    if (gridObj) {
      if (Array.isArray(prompts) && prompts.length > 0) {
        return prompts.map((word) => {
          const v = gridObj[word];
          return Array.isArray(v) ? JSON.stringify(v) : String(v ?? '');
        });
      }
      return Object.values(gridObj).map((v: unknown) =>
        Array.isArray(v) ? JSON.stringify(v) : String(v ?? ''),
      );
    }
    if (typeof obj.text === 'string') {
      return parseLegacyTextAnswers(obj.text, prompts);
    }
    return [];
  };

  const ex1Text = extractText(ex1Att?.userSubmission);
  const ex2Text = extractText(ex2Att?.userSubmission);
  const ex3Text = extractText(ex3Att?.userSubmission);

  const ex1Answers = extractAnswers(
    ex1Att?.userSubmission,
    asStringArray(ex1Content.targetWords),
  );
  const ex2Answers = extractAnswers(
    ex2Att?.userSubmission,
    asStringArray(ex2Content.sentencesToTranslate),
  );

  const parsedSub3 = parseSub(ex3Att?.userSubmission);
  const parsedSub3Obj = asSubRecord(parsedSub3);
  const ex3Answer =
    typeof parsedSub3Obj?.text === 'string'
      ? parsedSub3Obj.text
      : typeof parsedSub3 === 'string'
        ? parsedSub3
        : ex3Text;

  if (
    ex1Text ||
    ex2Text ||
    ex3Text ||
    ex1Answers.length > 0 ||
    ex2Answers.length > 0 ||
    ex3Answer
  ) {
    return {
      ex1: ex1Text,
      ex2: ex2Text,
      ex3: ex3Text,
      ex1Answers,
      ex2Answers,
      ex3Answer,
    };
  }

  return null;
}
