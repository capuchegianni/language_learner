import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import { SettingsBackupService } from '../../src/settings/services/settings-backup.service';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from '../e2e/helpers/test-harness';

describe('Challenger Boundary, Malformed Input & Backup Probes', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('POST /api/rules/generate validates malformed, boundary, and null/non-string titles', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const badPayloads: Array<{ label: string; body: unknown }> = [
      { label: 'whitespace spaces', body: { title: '   ' } },
      { label: 'whitespace tabs/newlines', body: { title: '\t\n  ' } },
      { label: 'punctuation-only ---', body: { title: '---' } },
      { label: 'punctuation-only symbols', body: { title: '!@#$%^&*()' } },
      { label: '151 chars', body: { title: 'a'.repeat(151) } },
      { label: '151 chars with surrounding whitespace? Wait: trimmed 151', body: { title: `  ${'a'.repeat(151)}  ` } },
      { label: 'null title', body: { title: null } },
      { label: 'number title', body: { title: 12345 } },
      { label: 'boolean title', body: { title: true } },
      { label: 'array title', body: { title: ['Present Tense'] } },
      { label: 'object title', body: { title: { text: 'Present Tense' } } },
      { label: 'missing title', body: {} },
    ];

    for (const tc of badPayloads) {
      const res = await ctx.request(user.id, 'POST', '/api/rules/generate', tc.body);
      assert.equal(
        res.status,
        400,
        `Expected 400 for ${tc.label}, got ${res.status}: ${res.rawText}`,
      );
    }

    // Exact 150-char boundary (with surrounding whitespace that trims to 150) should succeed
    const exact150 = `  ${'a'.repeat(150)}  `;
    const okRes = await ctx.request<{ id: string; title: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: exact150 },
    );
    assert.equal(okRes.status, 201, `Expected 201 for 150-char trimmed title, got ${okRes.status}: ${okRes.rawText}`);
    assert.equal(okRes.data.title.length, 150);
  });

  it('POST /api/lessons/generate enforces wordsCount and null/isReview boundaries', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Lesson Boundaries Rule' },
    );
    assert.equal(ruleRes.status, 201);
    const ruleId = ruleRes.data.id;

    // 1. isReview: true with wordsCount: 15 -> forces wordsCount: 0 and 0 LessonWord/Word rows
    const reviewWith15 = await ctx.request<{
      id: string;
      isReview: boolean;
      wordsCount: number;
      words: unknown[];
    }>(user.id, 'POST', '/api/lessons/generate', {
      ruleId,
      isReview: true,
      wordsCount: 15,
    });
    assert.equal(
      reviewWith15.status,
      201,
      `Expected 201 for isReview: true with wordsCount: 15, got ${reviewWith15.status}: ${reviewWith15.rawText}`,
    );
    assert.equal(reviewWith15.data.isReview, true);
    assert.equal(reviewWith15.data.wordsCount, 0);
    assert.equal(reviewWith15.data.words.length, 0);
    assert.equal(await ctx.prisma.word.count({ where: { userId: user.id } }), 0);
    assert.equal(
      await ctx.prisma.lessonWord.count({ where: { lessonId: reviewWith15.data.id } }),
      0,
    );

    // 2. isReview: false with wordsCount: 0 or 21 or float or null -> 400
    const invalidInitialCases: Array<{ label: string; body: unknown }> = [
      { label: 'wordsCount 0', body: { ruleId, isReview: false, wordsCount: 0 } },
      { label: 'wordsCount 21', body: { ruleId, isReview: false, wordsCount: 21 } },
      { label: 'wordsCount -3', body: { ruleId, isReview: false, wordsCount: -3 } },
      { label: 'wordsCount float 3.5', body: { ruleId, isReview: false, wordsCount: 3.5 } },
      { label: 'wordsCount null with isReview false', body: { ruleId, isReview: false, wordsCount: null } },
      { label: 'isReview null', body: { ruleId, isReview: null, wordsCount: 5 } },
      { label: 'isReview string "true"', body: { ruleId, isReview: 'true', wordsCount: 5 } },
      { label: 'empty ruleId', body: { ruleId: '', isReview: false, wordsCount: 5 } },
      { label: 'null ruleId', body: { ruleId: null, isReview: false, wordsCount: 5 } },
    ];

    for (const tc of invalidInitialCases) {
      const badRes = await ctx.request(user.id, 'POST', '/api/lessons/generate', tc.body);
      assert.equal(
        badRes.status,
        400,
        `Expected 400 for ${tc.label}, got ${badRes.status}: ${badRes.rawText}`,
      );
    }

    // 3. Boundary wordsCount: 1 and 20 with isReview: false -> 201
    const minWordsRes = await ctx.request<{ wordsCount: number; words: unknown[] }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId, isReview: false, wordsCount: 1 },
    );
    assert.equal(minWordsRes.status, 201);
    assert.equal(minWordsRes.data.wordsCount, 1);
    assert.equal(minWordsRes.data.words.length, 1);

    const maxWordsRes = await ctx.request<{ wordsCount: number; words: unknown[] }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId, isReview: false, wordsCount: 20 },
    );
    assert.equal(maxWordsRes.status, 201);
    assert.equal(maxWordsRes.data.wordsCount, 20);
    assert.equal(maxWordsRes.data.words.length, 20);

    // 4. isReview: true with wordsCount: null (should either 400 or force 0 cleanly - check behavior)
    const reviewNullWords = await ctx.request<{ wordsCount: number }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId, isReview: true, wordsCount: null },
    );
    assert.ok(
      reviewNullWords.status === 201 || reviewNullWords.status === 400,
      `Unexpected status ${reviewNullWords.status}: ${reviewNullWords.rawText}`,
    );
    if (reviewNullWords.status === 201) {
      assert.equal(reviewNullWords.data.wordsCount, 0);
    }
  });

  it('rejects invalid or missing attemptNumber params on submit and delete (400 / 404)', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Attempt Param Rule' },
    );
    const lessonRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId: ruleRes.data.id, isReview: false, wordsCount: 2 },
    );
    const lessonId = lessonRes.data.id;

    const validBody = {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'a' } },
        { exerciseNumber: 2, submission: { text: 'b' } },
        { exerciseNumber: 3, submission: { text: 'c' } },
      ],
    };

    const submitZero = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/0/submit`,
      validBody,
    );
    assert.equal(submitZero.status, 404, `Expected 404 for attempt 0, got ${submitZero.status}`);

    const submitNeg = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/-1/submit`,
      validBody,
    );
    assert.equal(submitNeg.status, 404, `Expected 404 for attempt -1, got ${submitNeg.status}`);

    const submitAbc = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/abc/submit`,
      validBody,
    );
    assert.equal(submitAbc.status, 400, `Expected 400 for attempt abc, got ${submitAbc.status}`);

    const submit999 = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/999/submit`,
      validBody,
    );
    assert.equal(submit999.status, 404, `Expected 404 for attempt 999, got ${submit999.status}`);

    const delAbc = await ctx.request(
      user.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/abc`,
    );
    assert.equal(delAbc.status, 400);

    const del999 = await ctx.request(
      user.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/999`,
    );
    assert.equal(del999.status, 404);
  });

  it('RuleReview succeeds when user has 0 known words in Word table without crashing or adding newWords', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    assert.equal(await ctx.prisma.word.count({ where: { userId: user.id } }), 0);

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Zero Words Review Rule' },
    );
    assert.equal(ruleRes.status, 201);

    const reviewRes = await ctx.request<{
      id: string;
      isReview: boolean;
      wordsCount: number;
      words: unknown[];
      attempts: Array<{ attemptNumber: number; status: LessonStatus }>;
    }>(user.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: true,
    });
    assert.equal(reviewRes.status, 201);
    assert.equal(reviewRes.data.isReview, true);
    assert.equal(reviewRes.data.wordsCount, 0);
    assert.equal(reviewRes.data.words.length, 0);
    assert.equal(reviewRes.data.attempts.length, 1);
    assert.equal(reviewRes.data.attempts[0].status, LessonStatus.GENERATED);

    assert.equal(await ctx.prisma.word.count({ where: { userId: user.id } }), 0);
    assert.equal(ctx.aiSpy.generateRuleReviewLesson.length, 1);
    assert.equal(ctx.aiSpy.generateRuleReviewLesson[0].context.knownWords.length, 0);

    const genPrompt = ctx.llmCalls.find((c) =>
      c.prompt.includes('RULE REVIEW — NO NEW WORDS'),
    );
    assert.ok(genPrompt, 'Expected rule review prompt');
    assert.match(genPrompt.prompt, /does not have a saved vocabulary pool yet/i);
    assert.equal(genPrompt.prompt.includes('"newWords":'), false);
  });

  it('SettingsBackupService.importData handles malformed legacy JSON, attempts:[], unknown exerciseNumber:99, wordsCount:0, and GRADED without completedAt', async () => {
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });
    const backup = ctx.app.get(SettingsBackupService);

    const importPayload = {
      lessons: [
        // Case 1: Malformed lesson with neither exercises nor lessonData -> should skip without crashing
        {
          title: 'Invalid Empty Lesson',
          isReview: false,
        },
        // Case 2: Legacy lessonData-only (missing exercises), attempts: [], isReview: true, wordsCount: 0, GRADED without completedAt
        {
          title: 'Legacy LessonData Only',
          ruleTitle: 'Legacy Rule A',
          isReview: true,
          wordsCount: 0,
          status: 'GRADED',
          overallScore: 88,
          generalFeedback: 'Legacy general feedback',
          attempts: [],
          lessonData: JSON.stringify({
            exercise1: {
              instruction: 'Legacy Ex1',
              targetWords: ['essere'],
              subjectPronouns: ['io', 'tu'],
            },
            exercise2: {
              instruction: 'Legacy Ex2',
              sentencesToTranslate: ['I am here.'],
            },
            exercise3: {
              instruction: 'Legacy Ex3',
              textToTranslate: 'Short legacy text.',
            },
          }),
          userSubmission: {
            ex1: 'sono, sei',
            ex2: 'Sono qui.',
            ex3: 'Testo breve.',
          },
          aiFeedback: {
            overallScore: 88,
            exercise1: { score: 85, feedback: 'ok1', corrections: [] },
            exercise2: { score: 90, feedback: 'ok2', corrections: [] },
            exercise3: { score: 89, feedback: 'ok3', corrections: [] },
          },
          updatedAt: '2026-01-10T12:00:00.000Z',
        },
        // Case 3: Modern lesson with partial exercises (only ex1 + unknown ex99), attempt with unknown exerciseNumber: 99, GRADED without completedAt, wordsCount: 0
        {
          title: 'Unknown ExerciseNumber & Missing CompletedAt',
          ruleTitle: 'Modern Rule B',
          isReview: true,
          wordsCount: 0,
          exercises: [
            { exerciseNumber: 1, instruction: 'Ex 1 custom', content: { targetWords: ['avere'] } },
            { exerciseNumber: 99, instruction: 'Unknown ex', content: {} },
          ],
          attempts: [
            {
              attemptNumber: 1,
              status: 'GRADED',
              overallScore: 77,
              generalFeedback: 'No completedAt supplied',
              // completedAt omitted intentionally
              updatedAt: '2026-02-01T10:00:00.000Z',
              exerciseAttempts: [
                {
                  exerciseNumber: 1,
                  userSubmission: { text: 'ho' },
                  score: 77,
                  feedback: 'good',
                  corrections: [],
                },
                {
                  exerciseNumber: 99,
                  userSubmission: { text: 'should be skipped' },
                  score: 10,
                  feedback: 'skip me',
                  corrections: [],
                },
              ],
            },
          ],
        },
        // Case 4: isReview: false with explicit wordsCount: 0 -> must preserve 0, not overwrite with 5
        {
          title: 'Zero Words Non-Review',
          isReview: false,
          wordsCount: 0,
          exercises: [
            { exerciseNumber: 1, instruction: 'E1', content: {} },
          ],
        },
      ],
    };

    const res = await ctx.request<{ success: boolean }>(
      user.id,
      'POST',
      '/api/settings/import',
      importPayload,
    );
    assert.equal(res.status, 201, `Import via HTTP failed: ${res.rawText}`);
    assert.equal(res.data.success, true);

    const lessons = await ctx.prisma.lesson.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
      include: {
        exercises: { orderBy: { exerciseNumber: 'asc' } },
        attempts: {
          orderBy: { attemptNumber: 'asc' },
          include: { exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } } },
        },
      },
    });

    assert.equal(lessons.length, 3, 'Invalid empty lesson should have been skipped');

    const legacyLesson = lessons.find((l) => l.title === 'Legacy LessonData Only');
    assert.ok(legacyLesson);
    assert.equal(legacyLesson.isReview, true);
    assert.equal(legacyLesson.wordsCount, 0, 'wordsCount: 0 must NOT become 5');
    assert.deepEqual(
      legacyLesson.exercises.map((e) => e.exerciseNumber),
      [1, 2, 3],
    );
    assert.equal(legacyLesson.attempts.length, 1);
    assert.equal(legacyLesson.attempts[0].attemptNumber, 1);
    assert.equal(legacyLesson.attempts[0].status, LessonStatus.GRADED);
    assert.ok(
      legacyLesson.attempts[0].completedAt instanceof Date,
      'Legacy GRADED attempt without completedAt must receive a Date completedAt',
    );
    assert.equal(legacyLesson.attempts[0].exerciseAttempts.length, 3);
    assert.equal(legacyLesson.attempts[0].exerciseAttempts[0].score, 85);

    const unknownExLesson = lessons.find(
      (l) => l.title === 'Unknown ExerciseNumber & Missing CompletedAt',
    );
    assert.ok(unknownExLesson);
    assert.equal(unknownExLesson.wordsCount, 0);
    assert.deepEqual(
      unknownExLesson.exercises.map((e) => e.exerciseNumber),
      [1, 2, 3],
      'Unknown exerciseNumber 99 must be ignored and missing [2, 3] auto-filled',
    );
    assert.equal(unknownExLesson.attempts.length, 1);
    assert.ok(
      unknownExLesson.attempts[0].completedAt instanceof Date,
      'GRADED attempt without completedAt must default completedAt',
    );
    assert.deepEqual(
      unknownExLesson.attempts[0].exerciseAttempts.map((ea) => ea.exerciseNumber),
      [1],
      'Unknown exerciseNumber 99 in exerciseAttempts must be skipped cleanly',
    );

    const zeroNonReview = lessons.find((l) => l.title === 'Zero Words Non-Review');
    assert.ok(zeroNonReview);
    assert.equal(zeroNonReview.wordsCount, 0);

    // Direct service invocation check with nullish/edge fields
    const directRes = await backup.importData(user.id, {
      lessons: [
        {
          title: 'Direct Legacy String LessonData',
          isReview: true,
          wordsCount: 0,
          status: 'GRADED',
          lessonData: { exercise1: { targetWords: ['fare'] } },
        },
      ],
    });
    assert.equal(directRes.success, true);
  });
});
