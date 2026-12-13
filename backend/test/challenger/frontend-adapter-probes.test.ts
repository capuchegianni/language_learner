import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

interface AdapterStructuredCorrection {
  inputId: string;
  original: string;
  expected: string;
  explanation: string;
  errorType: 'spelling' | 'conjugation' | 'grammar' | 'vocabulary' | 'syntax' | 'other';
}

interface AdapterExerciseGrading {
  score: number;
  corrections: AdapterStructuredCorrection[];
  feedback: string;
  hasLegacyCorrections?: boolean;
  legacyCorrections?: string[];
}

interface AdapterGradingResult {
  overallScore: number;
  generalFeedback: string;
  handwrittenOcrText?: string;
  exercise1: AdapterExerciseGrading;
  exercise2: AdapterExerciseGrading;
  exercise3: AdapterExerciseGrading;
}

interface AdapterParsedUserSubmissionResult {
  ex1?: string;
  ex2?: string;
  ex3?: string;
  ex1Answers?: string[];
  ex2Answers?: string[];
  ex3Answer?: string;
}

interface AdapterLessonExercise {
  id: string;
  lessonId: string;
  exerciseNumber: number;
  instruction: string;
  content: Record<string, unknown> | string;
}

interface AdapterExerciseAttempt {
  id: string;
  lessonAttemptId: string;
  lessonExerciseId: string;
  exerciseNumber: number;
  userSubmission?: unknown;
  score?: number | null;
  feedback?: string | null;
  corrections?: unknown;
}

interface AdapterLessonAttempt {
  id: string;
  lessonId: string;
  attemptNumber: number;
  status: 'GENERATED' | 'SUBMITTED' | 'GRADED';
  submissionImage?: string | null;
  overallScore?: number | null;
  generalFeedback?: string | null;
  handwrittenOcrText?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  exerciseAttempts?: AdapterExerciseAttempt[];
}

interface AdapterLesson {
  id: string;
  title?: string;
  date: string;
  isReview: boolean;
  wordsCount: number;
  exercises?: AdapterLessonExercise[];
  attempts?: AdapterLessonAttempt[];
  createdAt: string;
}

interface LessonAdapterExports {
  getLatestAttempt: (lesson: AdapterLesson) => AdapterLessonAttempt | null;
  getOpenAttempt: (lesson: AdapterLesson) => AdapterLessonAttempt | null;
  getAttemptByNumber: (lesson: AdapterLesson, attemptNumber: number) => AdapterLessonAttempt | null;
  parseAiFeedback: (lesson: AdapterLesson, attempt?: AdapterLessonAttempt | null) => AdapterGradingResult | null;
  parseUserSubmission: (
    lesson: AdapterLesson,
    attempt?: AdapterLessonAttempt | null,
  ) => AdapterParsedUserSubmissionResult | null;
  normalizeExerciseCorrections: (rawCorrections: unknown) => {
    corrections: AdapterStructuredCorrection[];
    hasLegacyCorrections: boolean;
    legacyCorrections: string[];
  };
}

const adapterPath = path.resolve(
  __dirname,
  '../../../frontend/src/services/lesson-adapter.ts',
);

function loadLessonAdapter(): LessonAdapterExports {
  const source = fs.readFileSync(adapterPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod: { exports: Record<string, unknown> } = { exports: {} };
  const fn = new Function('exports', 'require', 'module', transpiled.outputText) as (
    exports: Record<string, unknown>,
    require: (id: string) => unknown,
    module: { exports: Record<string, unknown> },
  ) => void;
  fn(mod.exports, () => ({}), mod);
  return mod.exports as unknown as LessonAdapterExports;
}

const adapter = loadLessonAdapter();

function makeAttempt(
  attemptNumber: number,
  status: 'GENERATED' | 'SUBMITTED' | 'GRADED',
  overrides: Partial<AdapterLessonAttempt> = {},
): AdapterLessonAttempt {
  return {
    id: `att-${attemptNumber}`,
    lessonId: 'lesson-1',
    attemptNumber,
    status,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeLesson(attempts?: AdapterLessonAttempt[], exercises?: AdapterLessonExercise[]): AdapterLesson {
  return {
    id: 'lesson-1',
    title: 'Test Lesson',
    date: '2026-12-01T00:00:00.000Z',
    isReview: false,
    wordsCount: 5,
    createdAt: '2026-12-01T00:00:00.000Z',
    attempts,
    exercises,
  };
}

describe('Challenger Frontend Lesson Adapter Probes', () => {
  it('getLatestAttempt, getOpenAttempt, and getAttemptByNumber handle empty and out-of-order attempts', () => {
    const emptyUndefined = makeLesson(undefined);
    const emptyArr = makeLesson([]);

    assert.equal(adapter.getLatestAttempt(emptyUndefined), null);
    assert.equal(adapter.getLatestAttempt(emptyArr), null);
    assert.equal(adapter.getOpenAttempt(emptyUndefined), null);
    assert.equal(adapter.getOpenAttempt(emptyArr), null);
    assert.equal(adapter.getAttemptByNumber(emptyUndefined, 1), null);
    assert.equal(adapter.getAttemptByNumber(emptyArr, 1), null);

    // Out-of-order attempts: [3, 1, 2]
    const outOfOrder = makeLesson([
      makeAttempt(3, 'SUBMITTED'),
      makeAttempt(1, 'GRADED'),
      makeAttempt(2, 'GENERATED'),
    ]);
    assert.equal(adapter.getLatestAttempt(outOfOrder)?.attemptNumber, 3);
    assert.equal(adapter.getOpenAttempt(outOfOrder)?.attemptNumber, 3);
    assert.equal(adapter.getOpenAttempt(outOfOrder)?.status, 'SUBMITTED');
    assert.equal(adapter.getAttemptByNumber(outOfOrder, 2)?.attemptNumber, 2);
    assert.equal(adapter.getAttemptByNumber(outOfOrder, 99), null);
    assert.equal(adapter.getAttemptByNumber(outOfOrder, 0), null);
    assert.equal(adapter.getAttemptByNumber(outOfOrder, -1), null);

    // All graded -> getOpenAttempt returns null
    const allGraded = makeLesson([makeAttempt(2, 'GRADED'), makeAttempt(1, 'GRADED')]);
    assert.equal(adapter.getOpenAttempt(allGraded), null);
    assert.equal(adapter.getLatestAttempt(allGraded)?.attemptNumber, 2);
  });

  it('parseAiFeedback handles missing exerciseAttempts, SUBMITTED with score 0, and correction edge formats', () => {
    // Empty attempts -> null
    assert.equal(adapter.parseAiFeedback(makeLesson([])), null);

    // GENERATED without score -> null
    const openGen = makeLesson([makeAttempt(1, 'GENERATED', { overallScore: null })]);
    assert.equal(adapter.parseAiFeedback(openGen), null);

    // SUBMITTED with overallScore: 0 -> returns GradingResult (not null!)
    const submittedZero = makeLesson([
      makeAttempt(1, 'SUBMITTED', {
        overallScore: 0,
        generalFeedback: 'Zero score feedback',
        handwrittenOcrText: null,
        exerciseAttempts: undefined,
      }),
    ]);
    const zeroResult = adapter.parseAiFeedback(submittedZero);
    assert.ok(zeroResult);
    assert.equal(zeroResult.overallScore, 0);
    assert.equal(zeroResult.generalFeedback, 'Zero score feedback');
    assert.equal(zeroResult.handwrittenOcrText, undefined);
    assert.equal(zeroResult.exercise1.score, 0);
    assert.deepEqual(zeroResult.exercise1.corrections, []);

    // GRADED with missing exerciseAttempts -> safe defaults
    const gradedMissingEx = makeLesson([
      makeAttempt(1, 'GRADED', { overallScore: 91, generalFeedback: 'Nice' }),
    ]);
    const gradedMissingRes = adapter.parseAiFeedback(gradedMissingEx);
    assert.ok(gradedMissingRes);
    assert.equal(gradedMissingRes.overallScore, 91);
    assert.equal(gradedMissingRes.exercise2.score, 0);
    assert.equal(gradedMissingRes.exercise3.feedback, '');

    // Edge correction formats
    const gradedEdgeCorr = makeLesson([
      makeAttempt(1, 'GRADED', {
        overallScore: 70,
        exerciseAttempts: [
          {
            id: 'ea-1',
            lessonAttemptId: 'att-1',
            lessonExerciseId: 'ex-1',
            exerciseNumber: 1,
            score: 75,
            feedback: 'Ex 1',
            // JSON string with numeric inputId, prefixed inputId, unknown errorType, and inputIndex
            corrections: JSON.stringify([
              {
                inputId: 0,
                original: 'parliamo',
                expected: 'parlo',
                explanation: '1st person singular',
                errorType: 'conjugation',
              },
              {
                inputId: 'Input: 1_2',
                original: 'mangio',
                expected: 'mangi',
                explanation: '2nd person',
                errorType: 'unknown_type',
              },
              {
                inputIndex: 2,
                original: 'scrivi',
                expected: 'scrive',
                explanation: '3rd person',
                errorType: 'grammar',
              },
            ]),
          },
          {
            id: 'ea-2',
            lessonAttemptId: 'att-1',
            lessonExerciseId: 'ex-2',
            exerciseNumber: 2,
            score: 65,
            feedback: 'Ex 2',
            // Mixed modern + legacy string forces legacy mode
            corrections: [
              { inputId: '0', original: 'a', expected: 'b', explanation: 'c', errorType: 'spelling' },
              'Legacy plain string correction',
            ],
          },
          {
            id: 'ea-3',
            lessonAttemptId: 'att-1',
            lessonExerciseId: 'ex-3',
            exerciseNumber: 3,
            score: 70,
            feedback: 'Ex 3',
            // Malformed non-JSON string
            corrections: 'Non-JSON raw feedback string',
          },
        ],
      }),
    ]);

    const edgeRes = adapter.parseAiFeedback(gradedEdgeCorr);
    assert.ok(edgeRes);
    assert.equal(edgeRes.exercise1.hasLegacyCorrections, false);
    assert.equal(edgeRes.exercise1.corrections.length, 3);
    assert.equal(edgeRes.exercise1.corrections[0].inputId, '0');
    assert.equal(edgeRes.exercise1.corrections[1].inputId, '1_2');
    assert.equal(edgeRes.exercise1.corrections[1].errorType, 'other');
    assert.equal(edgeRes.exercise1.corrections[2].inputId, '2');

    assert.equal(edgeRes.exercise2.hasLegacyCorrections, true);
    assert.equal(edgeRes.exercise2.corrections.length, 0);
    assert.equal(edgeRes.exercise2.legacyCorrections?.length, 2);

    assert.equal(edgeRes.exercise3.hasLegacyCorrections, true);
    assert.deepEqual(edgeRes.exercise3.legacyCorrections, ['Non-JSON raw feedback string']);

    // Also test legacy item: "Input 2_1" extraction & null/empty strings
    const itemMatchNorm = adapter.normalizeExerciseCorrections([
      { item: 'Input #2_1', original: 'x', expected: 'y', explanation: 'z' },
    ]);
    assert.equal(itemMatchNorm.hasLegacyCorrections, false);
    assert.equal(itemMatchNorm.corrections[0].inputId, '2_1');

    assert.deepEqual(adapter.normalizeExerciseCorrections('   '), {
      corrections: [],
      hasLegacyCorrections: false,
      legacyCorrections: [],
    });
  });

  it('parseUserSubmission handles empty attempts, grid/answers/text formats, stringified JSON, and legacy text prompts', () => {
    assert.equal(adapter.parseUserSubmission(makeLesson([])), null);
    assert.equal(
      adapter.parseUserSubmission(makeLesson([makeAttempt(1, 'GENERATED', { exerciseAttempts: [] })])),
      null,
    );

    const exercises: AdapterLessonExercise[] = [
      {
        id: 'ex-1',
        lessonId: 'lesson-1',
        exerciseNumber: 1,
        instruction: 'Conjugate',
        content: JSON.stringify({ targetWords: ['parlare', 'mangiare'] }),
      },
      {
        id: 'ex-2',
        lessonId: 'lesson-1',
        exerciseNumber: 2,
        instruction: 'Translate',
        content: { sentencesToTranslate: ['I speak.', 'You eat.'] },
      },
      {
        id: 'ex-3',
        lessonId: 'lesson-1',
        exerciseNumber: 3,
        instruction: 'Paragraph',
        content: { textToTranslate: 'Hello world.' },
      },
    ];

    // Modern structured submissions (including stringified JSON)
    const modernLesson = makeLesson(
      [
        makeAttempt(1, 'GRADED', {
          exerciseAttempts: [
            {
              id: 'ea-1',
              lessonAttemptId: 'att-1',
              lessonExerciseId: 'ex-1',
              exerciseNumber: 1,
              userSubmission: { grid: { mangiare: ['mangio', 'mangi'], parlare: ['parlo', 'parli'] } },
            },
            {
              id: 'ea-2',
              lessonAttemptId: 'att-1',
              lessonExerciseId: 'ex-2',
              exerciseNumber: 2,
              userSubmission: JSON.stringify({ answers: ['Io parlo.', 'Tu mangi.'] }),
            },
            {
              id: 'ea-3',
              lessonAttemptId: 'att-1',
              lessonExerciseId: 'ex-3',
              exerciseNumber: 3,
              userSubmission: { text: 'Ciao mondo.' },
            },
          ],
        }),
      ],
      exercises,
    );

    const modernParsed = adapter.parseUserSubmission(modernLesson);
    assert.ok(modernParsed);
    // Ordered by targetWords ['parlare', 'mangiare']
    assert.deepEqual(modernParsed.ex1Answers, ['["parlo","parli"]', '["mangio","mangi"]']);
    assert.deepEqual(modernParsed.ex2Answers, ['Io parlo.', 'Tu mangi.']);
    assert.equal(modernParsed.ex3Answer, 'Ciao mondo.');

    // Legacy string submission with prompt prefixes + missing exercises fallback
    const legacyLesson = makeLesson(
      [
        makeAttempt(1, 'GRADED', {
          exerciseAttempts: [
            {
              id: 'ea-1',
              lessonAttemptId: 'att-1',
              lessonExerciseId: 'ex-1',
              exerciseNumber: 1,
              userSubmission: 'parlare: parlo\nmangiare: mangio',
            },
            {
              id: 'ea-3',
              lessonAttemptId: 'att-1',
              lessonExerciseId: 'ex-3',
              exerciseNumber: 3,
              userSubmission: 'Raw paragraph string',
            },
          ],
        }),
      ],
      exercises,
    );

    const legacyParsed = adapter.parseUserSubmission(legacyLesson);
    assert.ok(legacyParsed);
    assert.deepEqual(legacyParsed.ex1Answers, ['parlo', 'mangio']);
    assert.deepEqual(legacyParsed.ex2Answers, []);
    assert.equal(legacyParsed.ex3Answer, 'Raw paragraph string');
  });
});
