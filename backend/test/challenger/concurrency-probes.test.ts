import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from '../e2e/helpers/test-harness';

describe('Challenger Concurrency & Race Probes', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('concurrent POST /api/lessons/:id/attempts creates at most 1 open attempt with no 500s', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Concurrent Attempts Rule' },
    );
    assert.equal(ruleRes.status, 201);

    const lessonRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId: ruleRes.data.id, isReview: false, wordsCount: 3 },
    );
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.data.id;

    // Grade Attempt #1 so no open attempt exists
    const submit1 = await ctx.request(
      user.id,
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
    assert.equal(submit1.status, 201);

    // Fire 5 parallel POST /api/lessons/:id/attempts calls
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        ctx.request<{ id: string; attemptNumber: number; status: LessonStatus }>(
          user.id,
          'POST',
          `/api/lessons/${lessonId}/attempts`,
        ),
      ),
    );

    const statuses = results.map((r) => r.status);
    for (const res of results) {
      assert.ok(
        res.status === 200 || res.status === 201,
        `Unexpected status ${res.status}: ${res.rawText} (all statuses: ${JSON.stringify(statuses)})`,
      );
      assert.equal(res.data.attemptNumber, 2);
      assert.equal(res.data.status, LessonStatus.GENERATED);
    }

    const uniqueIds = new Set(results.map((r) => r.data.id));
    assert.equal(uniqueIds.size, 1, 'All concurrent callers must receive the exact same Attempt #2');

    const dbAttempts = await ctx.prisma.lessonAttempt.findMany({
      where: { lessonId },
      orderBy: { attemptNumber: 'asc' },
    });
    assert.equal(dbAttempts.length, 2);
    assert.equal(dbAttempts[1].attemptNumber, 2);
    assert.equal(dbAttempts[1].status, LessonStatus.GENERATED);
  });

  it('concurrent POST /api/lessons/:id/attempts/:n/submit grades once, keeps 3 ExerciseAttempts, and does not double-charge LESSON_CORRECTION', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.FREE });

    ctx.setLlmHandler(defaultLlmHandler);
    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Concurrent Submit Rule' },
    );
    assert.equal(ruleRes.status, 201);

    const lessonRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/lessons/generate',
      { ruleId: ruleRes.data.id, isReview: false, wordsCount: 2 },
    );
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.data.id;

    // Delay AI grading slightly so both concurrent HTTP submits overlap before transaction commit
    ctx.setLlmHandler(async (uId, prompt, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      return defaultLlmHandler(uId, prompt, taskType);
    });

    const payload = {
      exercises: [
        { exerciseNumber: 1, submission: { text: 'io parlo' } },
        { exerciseNumber: 2, submission: { answers: ['Parlo italiano.', 'Mangi pane.'] } },
        { exerciseNumber: 3, submission: { text: 'Oggi parlo e scrivo.' } },
      ],
    };

    const [subA, subB] = await Promise.all([
      ctx.request<{ attempts?: Array<{ attemptNumber: number; status: LessonStatus }> }>(
        user.id,
        'POST',
        `/api/lessons/${lessonId}/attempts/1/submit`,
        payload,
      ),
      ctx.request<{ message?: string }>(
        user.id,
        'POST',
        `/api/lessons/${lessonId}/attempts/1/submit`,
        payload,
      ),
    ]);

    const sortedStatuses = [subA.status, subB.status].sort((a, b) => a - b);
    assert.deepEqual(
      sortedStatuses,
      [201, 409],
      `Expected one 201 and one 409, got [${subA.status}, ${subB.status}]: A=${subA.rawText}, B=${subB.rawText}`,
    );

    const attempt = await ctx.prisma.lessonAttempt.findUniqueOrThrow({
      where: { lessonId_attemptNumber: { lessonId, attemptNumber: 1 } },
      include: { exerciseAttempts: true },
    });
    assert.equal(attempt.status, LessonStatus.GRADED);
    assert.equal(attempt.exerciseAttempts.length, 3);

    const usageRes = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageRes.status, 200);
    assert.equal(
      usageRes.data.usage[ActionType.LESSON_CORRECTION].used,
      1,
      `Expected exactly 1 LESSON_CORRECTION credit consumed, got ${usageRes.data.usage[ActionType.LESSON_CORRECTION].used}`,
    );
  });

  it('concurrent POST /api/rules/generate HTTP calls with identical title are idempotent without 500s', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    await ctx.prisma.lessonProposal.create({
      data: {
        userId: user.id,
        title: 'HTTP Concurrent Rule',
        explanation: 'concurrent test',
        targetLanguage: 'Italian',
      },
    });

    ctx.setLlmHandler(async (uId, prompt, taskType) => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return defaultLlmHandler(uId, prompt, taskType);
    });

    const responses = await Promise.all([
      ctx.request<{ id: string; title: string }>(user.id, 'POST', '/api/rules/generate', {
        title: 'HTTP Concurrent Rule',
      }),
      ctx.request<{ id: string; title: string }>(user.id, 'POST', '/api/rules/generate', {
        title: '  HTTP Concurrent Rule  ',
      }),
      ctx.request<{ id: string; title: string }>(user.id, 'POST', '/api/rules/generate', {
        title: 'HTTP Concurrent Rule',
      }),
    ]);

    for (const res of responses) {
      assert.equal(res.status, 201, `Expected 201, got ${res.status}: ${res.rawText}`);
      assert.equal(res.data.title, 'HTTP Concurrent Rule');
    }

    const ids = new Set(responses.map((r) => r.data.id));
    assert.equal(ids.size, 1);

    const ruleCount = await ctx.prisma.rule.count({
      where: { userId: user.id, title: 'HTTP Concurrent Rule' },
    });
    assert.equal(ruleCount, 1);

    const proposalCount = await ctx.prisma.lessonProposal.count({
      where: { userId: user.id, title: 'HTTP Concurrent Rule' },
    });
    assert.equal(proposalCount, 0);
  });

  it('concurrent POST /api/lessons/generate calls with overlapping newWords do not fail with P2002 or SQLITE_BUSY', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });

    ctx.setLlmHandler(defaultLlmHandler);
    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Concurrent Lesson Gen Rule' },
    );
    assert.equal(ruleRes.status, 201);

    // Force identical newWords across concurrent lesson generations after an async delay
    ctx.setLlmHandler(async (uId, prompt, taskType) => {
      if (taskType === ActionType.LESSON_GENERATION && prompt.includes('### TARGET GRAMMAR RULE')) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return JSON.stringify({
          newWords: [
            { targetLanguage: 'condiviso1', nativeLanguage: 'shared1', partOfSpeech: 'noun' },
            { targetLanguage: 'condiviso2', nativeLanguage: 'shared2', partOfSpeech: 'verb' },
          ],
          exercise1: {
            instruction: 'Conjugate',
            type: 'conjugation',
            targetWords: ['condiviso1'],
            subjectPronouns: ['io'],
          },
          exercise2: {
            instruction: 'Translate',
            sentencesToTranslate: ['Test sentence.'],
          },
          exercise3: {
            instruction: 'Paragraph',
            textToTranslate: 'Test paragraph.',
          },
        });
      }
      return defaultLlmHandler(uId, prompt, taskType);
    });

    const [l1, l2, l3] = await Promise.all([
      ctx.request<{ id: string }>(user.id, 'POST', '/api/lessons/generate', {
        ruleId: ruleRes.data.id,
        isReview: false,
        wordsCount: 2,
      }),
      ctx.request<{ id: string }>(user.id, 'POST', '/api/lessons/generate', {
        ruleId: ruleRes.data.id,
        isReview: false,
        wordsCount: 2,
      }),
      ctx.request<{ id: string }>(user.id, 'POST', '/api/lessons/generate', {
        ruleId: ruleRes.data.id,
        isReview: false,
        wordsCount: 2,
      }),
    ]);

    for (const res of [l1, l2, l3]) {
      assert.equal(res.status, 201, `Expected 201, got ${res.status}: ${res.rawText}`);
    }
    assert.equal(await ctx.prisma.word.count({ where: { userId: user.id } }), 2);
  });
});
