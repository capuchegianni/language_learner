import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from './helpers/test-harness';

describe('Dashboard stats & Settings backup roundtrip', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('computes distinct completedLessons, mean ExerciseAttempt.score, and filters lessons by attempt status', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Stats Rule' },
    );
    assert.equal(ruleRes.status, 201);

    // Lesson 1: initial lesson, 2 graded attempts:
    // Attempt 1 scores: [60, 60, 60], Attempt 2 scores: [90, 90, 90] -> mean across 6 ExerciseAttempts = 75
    ctx.setLlmHandler(defaultLlmHandler);
    const l1Res = await ctx.request<{ id: string }>(user.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: false,
      wordsCount: 2,
    });
    assert.equal(l1Res.status, 201);
    const l1Id = l1Res.data.id;

    ctx.setLlmHandler((_u, _p, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        return JSON.stringify({
          overallScore: 60,
          generalFeedback: 'Att 1',
          exercise1: { score: 60, corrections: [], feedback: 'f1' },
          exercise2: { score: 60, corrections: [], feedback: 'f2' },
          exercise3: { score: 60, corrections: [], feedback: 'f3' },
        });
      }
      return defaultLlmHandler(_u, _p, taskType);
    });
    const sub1 = await ctx.request(user.id, 'POST', `/api/lessons/${l1Id}/attempts/1/submit`, {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'a' } },
        { exerciseNumber: 2, submission: { text: 'b' } },
        { exerciseNumber: 3, submission: { text: 'c' } },
      ],
    });
    assert.equal(sub1.status, 201);

    const start2 = await ctx.request(user.id, 'POST', `/api/lessons/${l1Id}/attempts`);
    assert.equal(start2.status, 201);

    ctx.setLlmHandler((_u, _p, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        return JSON.stringify({
          overallScore: 90,
          generalFeedback: 'Att 2',
          exercise1: { score: 90, corrections: [], feedback: 'f1' },
          exercise2: { score: 90, corrections: [], feedback: 'f2' },
          exercise3: { score: 90, corrections: [], feedback: 'f3' },
        });
      }
      return defaultLlmHandler(_u, _p, taskType);
    });
    const sub2 = await ctx.request(user.id, 'POST', `/api/lessons/${l1Id}/attempts/2/submit`, {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'a2' } },
        { exerciseNumber: 2, submission: { text: 'b2' } },
        { exerciseNumber: 3, submission: { text: 'c2' } },
      ],
    });
    assert.equal(sub2.status, 201);

    // Start open Attempt #3 (GENERATED, ungraded) on Lesson 1 -> must NOT affect completedLessons or averageScore
    const start3 = await ctx.request(user.id, 'POST', `/api/lessons/${l1Id}/attempts`);
    assert.equal(start3.status, 201);

    // Lesson 2: Rule Review lesson, still GENERATED (ungraded) -> completedLessons stays 1
    ctx.setLlmHandler(defaultLlmHandler);
    const l2Res = await ctx.request<{ id: string }>(user.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: true,
    });
    assert.equal(l2Res.status, 201);

    const statsRes = await ctx.request<{
      totalWords: number;
      totalRules: number;
      completedLessons: number;
      averageScore: number;
      recentLessons: Array<{ id: string; attempts: unknown[] }>;
    }>(user.id, 'GET', '/api/lessons/stats');
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.data.completedLessons, 1, 'Distinct graded lessons should be 1');
    assert.equal(statsRes.data.averageScore, 75, 'Mean across 6 graded ExerciseAttempt rows should be 75');
    assert.equal(statsRes.data.totalRules, 1);
    assert.equal(statsRes.data.totalWords, 2);

    const gradedList = await ctx.request<Array<{ id: string }>>(
      user.id,
      'GET',
      '/api/lessons?status=GRADED',
    );
    assert.equal(gradedList.status, 200);
    assert.deepEqual(
      gradedList.data.map((l) => l.id),
      [l1Id],
    );

    const generatedList = await ctx.request<Array<{ id: string }>>(
      user.id,
      'GET',
      '/api/lessons?status=GENERATED',
    );
    assert.equal(generatedList.status, 200);
    assert.equal(generatedList.data.length, 2);
  });

  it('roundtrips multi-attempt lessons + wordsCount=0 via export/import and supports legacy JSON import fallback', async () => {
    ctx.resetSpies();
    const sourceUser = await ctx.createTestUser({ plan: Plan.PREMIUM });
    const targetUser = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const rule = await ctx.prisma.rule.create({
      data: {
        userId: sourceUser.id,
        title: 'Backup Rule',
        explanation: 'Explanation',
        examples: '[]',
      },
    });
    const word = await ctx.prisma.word.create({
      data: {
        userId: sourceUser.id,
        targetLanguage: 'parlare',
        nativeLanguage: 'to speak',
      },
    });

    // Multi-attempt initial lesson
    const multiLesson = await ctx.prisma.lesson.create({
      data: {
        userId: sourceUser.id,
        ruleId: rule.id,
        title: 'Multi Attempt Lesson',
        isReview: false,
        wordsCount: 1,
        words: { create: [{ wordId: word.id }] },
        exercises: {
          create: [
            { exerciseNumber: 1, instruction: 'Ex 1', content: { targetWords: ['parlare'] } },
            { exerciseNumber: 2, instruction: 'Ex 2', content: { sentencesToTranslate: ['I speak'] } },
            { exerciseNumber: 3, instruction: 'Ex 3', content: { textToTranslate: 'Paragraph' } },
          ],
        },
        attempts: {
          create: [
            {
              attemptNumber: 1,
              status: LessonStatus.GRADED,
              overallScore: 70,
              generalFeedback: 'First try',
              completedAt: new Date('2026-12-10T10:00:00.000Z'),
            },
            {
              attemptNumber: 2,
              status: LessonStatus.GRADED,
              overallScore: 95,
              generalFeedback: 'Second try',
              completedAt: new Date('2026-12-11T10:00:00.000Z'),
            },
          ],
        },
      },
      include: { exercises: true, attempts: true },
    });

    for (const att of multiLesson.attempts) {
      for (const ex of multiLesson.exercises) {
        await ctx.prisma.exerciseAttempt.create({
          data: {
            lessonAttemptId: att.id,
            lessonExerciseId: ex.id,
            exerciseNumber: ex.exerciseNumber,
            userSubmission: { text: `sub-att${att.attemptNumber}-ex${ex.exerciseNumber}` },
            score: att.attemptNumber === 1 ? 70 : 95,
            feedback: `fb-${att.attemptNumber}-${ex.exerciseNumber}`,
            corrections: [],
          },
        });
      }
    }

    // Rule review lesson with wordsCount = 0
    await ctx.prisma.lesson.create({
      data: {
        userId: sourceUser.id,
        ruleId: rule.id,
        title: 'Review: Backup Rule',
        isReview: true,
        wordsCount: 0,
        exercises: {
          create: [
            { exerciseNumber: 1, instruction: 'Ex 1', content: { targetWords: ['parlare'] } },
            { exerciseNumber: 2, instruction: 'Ex 2', content: { sentencesToTranslate: ['Speak now'] } },
            { exerciseNumber: 3, instruction: 'Ex 3', content: { textToTranslate: 'Short review' } },
          ],
        },
        attempts: {
          create: [
            {
              attemptNumber: 1,
              status: LessonStatus.GENERATED,
            },
          ],
        },
      },
    });

    // Export from sourceUser
    const exportRes = await ctx.request<Record<string, unknown>>(
      sourceUser.id,
      'GET',
      '/api/settings/export?words=true&rules=true&lessons=true',
    );
    assert.equal(exportRes.status, 200);
    const exportedLessons = exportRes.data.lessons as Array<Record<string, unknown>>;
    assert.equal(exportedLessons.length, 2);

    // Import into targetUser
    const importRes = await ctx.request<{ success: boolean }>(
      targetUser.id,
      'POST',
      '/api/settings/import',
      exportRes.data,
    );
    assert.equal(importRes.status, 201);
    assert.equal(importRes.data.success, true);

    const targetLessons = await ctx.request<
      Array<{
        id: string;
        title: string;
        isReview: boolean;
        wordsCount: number;
        exercises: Array<{ id: string; exerciseNumber: number }>;
        attempts: Array<{
          attemptNumber: number;
          status: LessonStatus;
          overallScore: number | null;
          completedAt: string | null;
          exerciseAttempts: Array<{ lessonExerciseId: string; exerciseNumber: number; score: number | null }>;
        }>;
      }>
    >(targetUser.id, 'GET', '/api/lessons');
    assert.equal(targetLessons.status, 200);
    assert.equal(targetLessons.data.length, 2);

    const importedMulti = targetLessons.data.find((l) => l.title === 'Multi Attempt Lesson')!;
    assert.equal(importedMulti.wordsCount, 1);
    assert.equal(importedMulti.attempts.length, 2);
    assert.equal(importedMulti.attempts[0].overallScore, 70);
    assert.equal(importedMulti.attempts[1].overallScore, 95);
    assert.equal(importedMulti.attempts[1].exerciseAttempts.length, 3);
    const importedExIdByNum = new Map(importedMulti.exercises.map((e) => [e.exerciseNumber, e.id]));
    for (const ea of importedMulti.attempts[1].exerciseAttempts) {
      assert.equal(ea.lessonExerciseId, importedExIdByNum.get(ea.exerciseNumber));
    }

    const importedReview = targetLessons.data.find((l) => l.title === 'Review: Backup Rule')!;
    assert.equal(importedReview.isReview, true);
    assert.equal(importedReview.wordsCount, 0, 'wordsCount=0 must be preserved on roundtrip');
    assert.equal(importedReview.attempts.length, 1);
    assert.equal(importedReview.attempts[0].status, LessonStatus.GENERATED);

    // Legacy JSON fallback import -> creates LessonAttempt #1 + 3 ExerciseAttempt rows with completedAt
    const legacyUser = await ctx.createTestUser({ plan: Plan.FREE });
    const legacyImport = await ctx.request<{ success: boolean }>(
      legacyUser.id,
      'POST',
      '/api/settings/import',
      {
        rules: [
          {
            title: 'Legacy Imported Rule',
            explanation: 'Exp',
            examples: [],
          },
        ],
        lessons: [
          {
            title: 'Legacy Format Lesson',
            ruleTitle: 'Legacy Imported Rule',
            isReview: false,
            wordsCount: 2,
            status: 'GRADED',
            overallScore: 84,
            generalFeedback: 'Legacy overall',
            lessonData: {
              exercise1: { instruction: 'Inst 1', targetWords: ['ciao'] },
              exercise2: { instruction: 'Inst 2', sentencesToTranslate: ['Hello'] },
              exercise3: { instruction: 'Inst 3', textToTranslate: 'Hi there' },
            },
            userSubmission: {
              ex1: 'ciao submission',
              ex2: 'Ciao.',
              ex3: 'Ciao a tutti.',
            },
            aiFeedback: {
              overallScore: 84,
              generalFeedback: 'Legacy overall',
              exercise1: { score: 80, feedback: 'f1', corrections: [] },
              exercise2: { score: 85, feedback: 'f2', corrections: [] },
              exercise3: { score: 87, feedback: 'f3', corrections: [] },
            },
          },
        ],
      },
    );
    assert.equal(legacyImport.status, 201);
    assert.equal(legacyImport.data.success, true);

    const legacyLessons = await ctx.request<
      Array<{
        title: string;
        exercises: Array<{ id: string; exerciseNumber: number }>;
        attempts: Array<{
          attemptNumber: number;
          status: LessonStatus;
          overallScore: number | null;
          completedAt: string | null;
          exerciseAttempts: Array<{
            lessonExerciseId: string;
            exerciseNumber: number;
            score: number | null;
            userSubmission: unknown;
          }>;
        }>;
      }>
    >(legacyUser.id, 'GET', '/api/lessons');
    assert.equal(legacyLessons.status, 200);
    assert.equal(legacyLessons.data.length, 1);
    const leg = legacyLessons.data[0];
    assert.equal(leg.attempts.length, 1);
    assert.equal(leg.attempts[0].attemptNumber, 1);
    assert.equal(leg.attempts[0].status, LessonStatus.GRADED);
    assert.equal(leg.attempts[0].overallScore, 84);
    assert.ok(leg.attempts[0].completedAt);
    assert.equal(leg.attempts[0].exerciseAttempts.length, 3);
    assert.deepEqual(
      leg.attempts[0].exerciseAttempts.map((e) => e.score),
      [80, 85, 87],
    );

    const legacyStats = await ctx.request<{ completedLessons: number; averageScore: number }>(
      legacyUser.id,
      'GET',
      '/api/lessons/stats',
    );
    assert.equal(legacyStats.data.completedLessons, 1);
    assert.equal(legacyStats.data.averageScore, 84);
  });
});
