import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from '../e2e/helpers/test-harness';

describe('Challenger History Bounds, Multi-Tenancy & Stress Probes', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('caps previousLessonAttempts to last 3 graded attempts in ascending order and previousRuleAttempts to 3 excluding current lesson', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM, isCustom: true });

    ctx.setLlmHandler(defaultLlmHandler);
    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'History Bounds Rule' },
    );
    assert.equal(ruleRes.status, 201);
    const ruleId = ruleRes.data.id;

    const lessonRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId, isReview: false, wordsCount: 2 },
    );
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.data.id;

    // Complete Attempts 1..4 on lessonId
    for (let att = 1; att <= 4; att++) {
      if (att > 1) {
        const startRes = await ctx.request<{ attemptNumber: number }>(
          user.id,
          'POST',
          `/api/lessons/${lessonId}/attempts`,
        );
        assert.equal(startRes.status, 201);
        assert.equal(startRes.data.attemptNumber, att);
      }

      ctx.setLlmHandler((_u, _p, taskType) => {
        if (taskType === ActionType.LESSON_CORRECTION) {
          return JSON.stringify({
            overallScore: 50 + att * 10,
            generalFeedback: `Feedback for attempt ${att}`,
            exercise1: { score: 50 + att * 10, corrections: [], feedback: `Ex1 att ${att}` },
            exercise2: { score: 50 + att * 10, corrections: [], feedback: `Ex2 att ${att}` },
            exercise3: { score: 50 + att * 10, corrections: [], feedback: `Ex3 att ${att}` },
          });
        }
        return defaultLlmHandler(_u, _p, taskType);
      });

      const subRes = await ctx.request(
        user.id,
        'POST',
        `/api/lessons/${lessonId}/attempts/${att}/submit`,
        {
          exercises: [
            { exerciseNumber: 1, submission: { text: `s1-${att}` } },
            { exerciseNumber: 2, submission: { text: `s2-${att}` } },
            { exerciseNumber: 3, submission: { text: `s3-${att}` } },
          ],
        },
      );
      assert.equal(subRes.status, 201);
    }

    // Start and submit Attempt #5 -> previousLessonAttempts must be [2, 3, 4]
    const att5Start = await ctx.request<{ attemptNumber: number }>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts`,
    );
    assert.equal(att5Start.status, 201);
    assert.equal(att5Start.data.attemptNumber, 5);

    ctx.resetSpies();
    const att5Submit = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/5/submit`,
      {
        exercises: [
          { exerciseNumber: 1, submission: { text: 's1-5' } },
          { exerciseNumber: 2, submission: { text: 's2-5' } },
          { exerciseNumber: 3, submission: { text: 's3-5' } },
        ],
      },
    );
    assert.equal(att5Submit.status, 201);
    assert.equal(ctx.aiSpy.gradeSubmission.length, 1);
    const hist = ctx.aiSpy.gradeSubmission[0].historyContext;
    assert.ok(hist);
    assert.equal(hist.attemptNumber, 5);
    assert.equal(hist.isRuleReview, false);
    assert.deepEqual(
      hist.previousLessonAttempts.map((a) => a.attemptNumber),
      [2, 3, 4],
    );
    assert.equal(hist.previousRuleAttempts.length, 0);

    // Generate 6 more lessons on the same rule (total 7) and grade them with multiple mistakes
    ctx.setLlmHandler((uId, prompt, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        const uniq = Math.random().toString(36).slice(2, 7);
        return JSON.stringify({
          overallScore: 70,
          generalFeedback: 'Graded review',
          exercise1: {
            score: 70,
            feedback: 'f1',
            corrections: [
              { inputId: '0', original: `orig1-${uniq}`, expected: 'exp1', explanation: 'e1', errorType: 'grammar' },
              { inputId: '1', original: `orig2-${uniq}`, expected: 'exp2', explanation: 'e2', errorType: 'spelling' },
              { inputId: '2', original: `orig3-${uniq}`, expected: 'exp3', explanation: 'e3', errorType: 'syntax' },
            ],
          },
          exercise2: { score: 70, feedback: 'f2', corrections: [] },
          exercise3: { score: 70, feedback: 'f3', corrections: [] },
        });
      }
      return defaultLlmHandler(uId, prompt, taskType);
    });

    for (let i = 0; i < 6; i++) {
      const extraLesson = await ctx.request<{ id: string }>(
        user.id,
        'POST',
        '/api/lessons/generate',
        { ruleId, isReview: true },
      );
      assert.equal(extraLesson.status, 201);
      const subExtra = await ctx.request(
        user.id,
        'POST',
        `/api/lessons/${extraLesson.data.id}/attempts/1/submit`,
        {
          exercises: [
            { exerciseNumber: 1, submission: { text: 'a' } },
            { exerciseNumber: 2, submission: { text: 'b' } },
            { exerciseNumber: 3, submission: { text: 'c' } },
          ],
        },
      );
      assert.equal(subExtra.status, 201);
    }

    // Now generate an 8th lesson (Rule Review) and verify context caps (<= 5 recent lessons, <= 15 mistakes)
    ctx.resetSpies();
    const review8 = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId, isReview: true },
    );
    assert.equal(review8.status, 201);
    assert.equal(ctx.aiSpy.generateRuleReviewLesson.length, 1);
    const reviewCtx = ctx.aiSpy.generateRuleReviewLesson[0].context;
    assert.equal(reviewCtx.recentLessonExercises.length, 5);
    assert.ok(
      reviewCtx.pastMistakePatterns.length <= 15 && reviewCtx.pastMistakePatterns.length > 0,
      `Expected 1..15 pastMistakePatterns, got ${reviewCtx.pastMistakePatterns.length}`,
    );

    // Submit review8 attempt 1 -> previousRuleAttempts capped at 3 and excludes review8.id
    ctx.resetSpies();
    const subReview8 = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${review8.data.id}/attempts/1/submit`,
      {
        exercises: [
          { exerciseNumber: 1, submission: { text: 'x' } },
          { exerciseNumber: 2, submission: { text: 'y' } },
          { exerciseNumber: 3, submission: { text: 'z' } },
        ],
      },
    );
    assert.equal(subReview8.status, 201);
    const revHist = ctx.aiSpy.gradeSubmission[0].historyContext;
    assert.ok(revHist);
    assert.equal(revHist.isRuleReview, true);
    assert.equal(revHist.previousRuleAttempts.length, 3);
  });

  it('enforces multi-tenant isolation across attempts, submissions, and deletions, plus sequential attempt deletion cleanup', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const owner = await ctx.createTestUser({ plan: Plan.PREMIUM });
    const intruder = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const ruleRes = await ctx.request<{ id: string }>(
      owner.id,
      'POST',
      '/api/rules/generate',
      { title: 'Isolation Rule' },
    );
    const lessonRes = await ctx.request<{ id: string }>(
      owner.id,
      'POST',
      '/api/lessons/generate',
      { ruleId: ruleRes.data.id, isReview: false, wordsCount: 2 },
    );
    const lessonId = lessonRes.data.id;

    // Intruder attempts against owner's lesson -> all 404
    const intrGet = await ctx.request(intruder.id, 'GET', `/api/lessons/${lessonId}`);
    assert.equal(intrGet.status, 404);

    const intrStart = await ctx.request(intruder.id, 'POST', `/api/lessons/${lessonId}/attempts`);
    assert.equal(intrStart.status, 404);

    const intrSubmit = await ctx.request(
      intruder.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/1/submit`,
      {
        exercises: [
          { exerciseNumber: 1, submission: { text: 'a' } },
          { exerciseNumber: 2, submission: { text: 'b' } },
          { exerciseNumber: 3, submission: { text: 'c' } },
        ],
      },
    );
    assert.equal(intrSubmit.status, 404);

    const intrDelAtt = await ctx.request(
      intruder.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/1`,
    );
    assert.equal(intrDelAtt.status, 404);

    const intrDelLesson = await ctx.request(intruder.id, 'DELETE', `/api/lessons/${lessonId}`);
    assert.equal(intrDelLesson.status, 404);

    // Owner grades Attempt #1, creates #2, grades #2, creates #3 (open)
    await ctx.request(owner.id, 'POST', `/api/lessons/${lessonId}/attempts/1/submit`, {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'a' } },
        { exerciseNumber: 2, submission: { text: 'b' } },
        { exerciseNumber: 3, submission: { text: 'c' } },
      ],
    });
    await ctx.request(owner.id, 'POST', `/api/lessons/${lessonId}/attempts`);
    await ctx.request(owner.id, 'POST', `/api/lessons/${lessonId}/attempts/2/submit`, {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'a' } },
        { exerciseNumber: 2, submission: { text: 'b' } },
        { exerciseNumber: 3, submission: { text: 'c' } },
      ],
    });
    await ctx.request(owner.id, 'POST', `/api/lessons/${lessonId}/attempts`);

    // Delete middle Attempt #2 -> deletedLesson: false, #1 and #3 remain
    const del2 = await ctx.request<{ deletedLesson: boolean; deletedAttemptNumber: number }>(
      owner.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/2`,
    );
    assert.equal(del2.status, 200);
    assert.equal(del2.data.deletedLesson, false);
    assert.equal(del2.data.deletedAttemptNumber, 2);

    // Delete #1 -> deletedLesson: false, #3 remains
    const del1 = await ctx.request<{ deletedLesson: boolean }>(
      owner.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/1`,
    );
    assert.equal(del1.status, 200);
    assert.equal(del1.data.deletedLesson, false);

    // Delete sole remaining #3 -> deletedLesson: true, parent Lesson gone
    const del3 = await ctx.request<{ deletedLesson: boolean }>(
      owner.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/3`,
    );
    assert.equal(del3.status, 200);
    assert.equal(del3.data.deletedLesson, true);

    const afterGet = await ctx.request(owner.id, 'GET', `/api/lessons/${lessonId}`);
    assert.equal(afterGet.status, 404);
  });

  it('orphan-rule daily cap frees a slot once an unused rule gets a lesson', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.FREE }); // FREE limit = 2

    const r1 = await ctx.request<{ id: string }>(user.id, 'POST', '/api/rules/generate', {
      title: 'Orphan Rule 1',
    });
    const r2 = await ctx.request<{ id: string }>(user.id, 'POST', '/api/rules/generate', {
      title: 'Orphan Rule 2',
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);

    // 3rd unused rule blocked
    const r3Blocked = await ctx.request(user.id, 'POST', '/api/rules/generate', {
      title: 'Orphan Rule 3',
    });
    assert.equal(r3Blocked.status, 403);

    // Generate lesson on r1 -> r1 is no longer unused
    const l1 = await ctx.request(user.id, 'POST', '/api/lessons/generate', {
      ruleId: r1.data.id,
      isReview: false,
      wordsCount: 2,
    });
    assert.equal(l1.status, 201);

    // Now r3 succeeds because unusedRulesToday dropped from 2 to 1 (< 2)
    const r3Allowed = await ctx.request<{ id: string }>(user.id, 'POST', '/api/rules/generate', {
      title: 'Orphan Rule 3',
    });
    assert.equal(r3Allowed.status, 201);
  });
});
