import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from './helpers/test-harness';

interface LessonAttemptDto {
  id: string;
  attemptNumber: number;
  status: LessonStatus;
  overallScore: number | null;
  generalFeedback: string | null;
  completedAt: string | null;
  exerciseAttempts: Array<{
    id: string;
    lessonExerciseId: string;
    exerciseNumber: number;
    score: number | null;
  }>;
}

interface LessonDto {
  id: string;
  ruleId: string | null;
  isReview: boolean;
  wordsCount: number;
  words: Array<unknown>;
  exercises: Array<{ id: string; exerciseNumber: number }>;
  attempts: LessonAttemptDto[];
}

function makeSubmitPayload(prefix: string) {
  return {
    exercises: [
      { exerciseNumber: 1, submission: { text: `${prefix} ex1` } },
      { exerciseNumber: 2, submission: { text: `${prefix} ex2` } },
      { exerciseNumber: 3, submission: { text: `${prefix} ex3` } },
    ],
  };
}

describe('Lesson retry lifecycle & Rule Review (isReview: true)', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('runs full Lesson Retry lifecycle (0-credit start/resume, history-aware grading, double-submit rejection, delete attempt vs parent lesson)', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);

    const user = await ctx.createTestUser({ plan: Plan.FREE });
    const otherUser = await ctx.createTestUser({ plan: Plan.FREE });

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Imperfetto' },
    );
    assert.equal(ruleRes.status, 201);

    const lessonRes = await ctx.request<LessonDto>(user.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: false,
      wordsCount: 3,
    });
    assert.equal(lessonRes.status, 201);
    const lessonId = lessonRes.data.id;
    const exerciseIdsByNum = new Map(
      lessonRes.data.exercises.map((e) => [e.exerciseNumber, e.id]),
    );

    // Calling startOrResumeAttempt while Attempt #1 is open (GENERATED) returns Attempt #1, consumes 0 credits
    const resumeOpen1 = await ctx.request<LessonAttemptDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts`,
    );
    assert.equal(resumeOpen1.status, 201);
    assert.equal(resumeOpen1.data.attemptNumber, 1);

    // Owner scoping check on startOrResumeAttempt
    const otherStart = await ctx.request(otherUser.id, 'POST', `/api/lessons/${lessonId}/attempts`);
    assert.equal(otherStart.status, 404);

    // Submit Attempt #1
    ctx.setLlmHandler((_u, _p, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        return JSON.stringify({
          overallScore: 68,
          generalFeedback: 'Attempt 1 feedback: watch irregular stems.',
          exercise1: {
            score: 65,
            feedback: 'Missed 2 conjugations.',
            corrections: [
              {
                inputId: '0',
                original: 'facevo',
                expected: 'facevi',
                explanation: '2nd person singular',
                errorType: 'conjugation',
              },
            ],
          },
          exercise2: { score: 70, feedback: 'Mostly clear.', corrections: [] },
          exercise3: { score: 69, feedback: 'Good effort.', corrections: [] },
        });
      }
      return defaultLlmHandler(_u, _p, taskType);
    });

    const submit1 = await ctx.request<LessonDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/1/submit`,
      makeSubmitPayload('att1'),
    );
    assert.equal(submit1.status, 201);
    assert.equal(submit1.data.attempts.length, 1);
    const att1 = submit1.data.attempts[0];
    assert.equal(att1.status, LessonStatus.GRADED);
    assert.equal(att1.overallScore, 68);
    assert.ok(att1.completedAt, 'Attempt #1 must set completedAt');
    assert.equal(att1.exerciseAttempts.length, 3);
    for (const ea of att1.exerciseAttempts) {
      assert.equal(ea.lessonExerciseId, exerciseIdsByNum.get(ea.exerciseNumber));
    }

    assert.equal(ctx.aiSpy.gradeSubmission.length, 1);
    assert.equal(ctx.aiSpy.gradeSubmission[0].historyContext?.attemptNumber, 1);
    assert.deepEqual(ctx.aiSpy.gradeSubmission[0].historyContext?.previousLessonAttempts, []);

    // Sequential double-submit rejection -> 400
    const doubleSubmit1 = await ctx.request(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/1/submit`,
      makeSubmitPayload('dup'),
    );
    assert.equal(doubleSubmit1.status, 400);

    // Verify 0 credits needed for Retry: exhaust LESSON_GENERATION and LESSON_CORRECTION?
    // Wait: first start Attempt #2 while user still needs 1 LESSON_CORRECTION to submit #2,
    // AND let's verify startOrResumeAttempt doesn't touch any UsageRecord!
    const usageBeforeRetry = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageBeforeRetry.data.usage[ActionType.LESSON_CORRECTION].used, 1);
    assert.equal(usageBeforeRetry.data.usage[ActionType.LESSON_GENERATION].used, 1);

    // Start Attempt #2 -> consumes 0 credits
    const start2 = await ctx.request<LessonAttemptDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts`,
    );
    assert.equal(start2.status, 201);
    assert.equal(start2.data.attemptNumber, 2);
    assert.equal(start2.data.status, LessonStatus.GENERATED);

    // Calling startOrResumeAttempt again while #2 is open resumes #2 without creating #3
    const resume2 = await ctx.request<LessonAttemptDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts`,
    );
    assert.equal(resume2.status, 201);
    assert.equal(resume2.data.attemptNumber, 2);
    assert.equal(resume2.data.id, start2.data.id);

    const usageAfterStartRetry = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageAfterStartRetry.data.usage[ActionType.LESSON_CORRECTION].used, 1);
    assert.equal(usageAfterStartRetry.data.usage[ActionType.LESSON_GENERATION].used, 1);

    // Submit Attempt #2 -> checks/increments LESSON_CORRECTION (now 2/2) and passes previousLessonAttempts [Attempt #1]
    ctx.setLlmHandler((_u, _p, taskType) => {
      if (taskType === ActionType.LESSON_CORRECTION) {
        return JSON.stringify({
          overallScore: 92,
          generalFeedback: 'Great improvement from 68% to 92%!',
          exercise1: { score: 90, feedback: 'Fixed conjugation!', corrections: [] },
          exercise2: { score: 92, feedback: 'Clean.', corrections: [] },
          exercise3: { score: 94, feedback: 'Excellent.', corrections: [] },
        });
      }
      return defaultLlmHandler(_u, _p, taskType);
    });

    const submit2 = await ctx.request<LessonDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts/2/submit`,
      makeSubmitPayload('att2'),
    );
    assert.equal(submit2.status, 201);
    assert.equal(submit2.data.attempts.length, 2);
    const att2 = submit2.data.attempts.find((a) => a.attemptNumber === 2)!;
    assert.equal(att2.status, LessonStatus.GRADED);
    assert.equal(att2.overallScore, 92);
    assert.ok(att2.completedAt);
    assert.equal(att2.exerciseAttempts.length, 3);
    for (const ea of att2.exerciseAttempts) {
      assert.equal(ea.lessonExerciseId, exerciseIdsByNum.get(ea.exerciseNumber));
    }

    assert.equal(ctx.aiSpy.gradeSubmission.length, 2);
    const hist2 = ctx.aiSpy.gradeSubmission[1].historyContext!;
    assert.equal(hist2.attemptNumber, 2);
    assert.equal(hist2.previousLessonAttempts.length, 1);
    assert.equal(hist2.previousLessonAttempts[0].attemptNumber, 1);
    assert.equal(hist2.previousLessonAttempts[0].overallScore, 68);

    // Start Attempt #3 EVEN WHEN LESSON_CORRECTION and LESSON_GENERATION are at quota (2/2) -> still succeeds with 0 credits!
    await ctx.prisma.usageRecord.upsert({
      where: {
        userHash_actionType_date: {
          userHash: (
            await ctx.prisma.usageRecord.findFirstOrThrow({
              where: { actionType: ActionType.LESSON_CORRECTION },
            })
          ).userHash,
          actionType: ActionType.LESSON_GENERATION,
          date: new Date().toISOString().slice(0, 10),
        },
      },
      update: { count: 2 },
      create: {
        userHash: (
          await ctx.prisma.usageRecord.findFirstOrThrow({
            where: { actionType: ActionType.LESSON_CORRECTION },
          })
        ).userHash,
        actionType: ActionType.LESSON_GENERATION,
        date: new Date().toISOString().slice(0, 10),
        count: 2,
      },
    });
    const start3 = await ctx.request<LessonAttemptDto>(
      user.id,
      'POST',
      `/api/lessons/${lessonId}/attempts`,
    );
    assert.equal(start3.status, 201);
    assert.equal(start3.data.attemptNumber, 3);

    // Delete Attempt #3 and #2 -> lesson remains with Attempt #1
    const del3 = await ctx.request<{ deletedLesson: boolean; deletedAttemptNumber: number }>(
      user.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/3`,
    );
    assert.equal(del3.status, 200);
    assert.equal(del3.data.deletedLesson, false);

    const del2 = await ctx.request<{ deletedLesson: boolean; deletedAttemptNumber: number }>(
      user.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/2`,
    );
    assert.equal(del2.status, 200);
    assert.equal(del2.data.deletedLesson, false);

    const afterDel2 = await ctx.request<LessonDto>(user.id, 'GET', `/api/lessons/${lessonId}`);
    assert.equal(afterDel2.status, 200);
    assert.equal(afterDel2.data.attempts.length, 1);

    // Delete sole remaining Attempt #1 -> deletes parent Lesson
    const del1 = await ctx.request<{ deletedLesson: boolean; deletedAttemptNumber: number }>(
      user.id,
      'DELETE',
      `/api/lessons/${lessonId}/attempts/1`,
    );
    assert.equal(del1.status, 200);
    assert.equal(del1.data.deletedLesson, true);

    const afterDel1 = await ctx.request(user.id, 'GET', `/api/lessons/${lessonId}`);
    assert.equal(afterDel1.status, 404);
  });

  it('rejects concurrent double-submit of the same attempt cleanly (400/409)', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });
    ctx.setLlmHandler(defaultLlmHandler);

    const ruleRes = await ctx.request<{ id: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Congiuntivo' },
    );
    const lessonRes = await ctx.request<LessonDto>(user.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: false,
      wordsCount: 2,
    });
    const lessonId = lessonRes.data.id;

    ctx.setLlmHandler(async (u, p, t) => {
      if (t === ActionType.LESSON_CORRECTION) {
        await new Promise((r) => setTimeout(r, 40));
      }
      return defaultLlmHandler(u, p, t);
    });

    const [r1, r2] = await Promise.all([
      ctx.request(user.id, 'POST', `/api/lessons/${lessonId}/attempts/1/submit`, makeSubmitPayload('c1')),
      ctx.request(user.id, 'POST', `/api/lessons/${lessonId}/attempts/1/submit`, makeSubmitPayload('c2')),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.equal(statuses[0], 201);
    assert.ok(statuses[1] === 409 || statuses[1] === 400, `Expected 409 or 400, got ${statuses[1]}`);
  });

  it('creates Rule Review lessons (isReview: true) with 0 new words, recent history + mistake patterns, and cross-lesson grading context', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);

    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });
    const otherUser = await ctx.createTestUser({ plan: Plan.FREE });

    const ruleRes = await ctx.request<{ id: string; title: string; explanation: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Passato Prossimo Review Target' },
    );
    assert.equal(ruleRes.status, 201);
    const ruleId = ruleRes.data.id;

    // Cross-tenant check for Rule Review
    const otherReview = await ctx.request(otherUser.id, 'POST', '/api/lessons/generate', {
      ruleId,
      isReview: true,
    });
    assert.equal(otherReview.status, 404);

    // Seed 6 prior lessons on this rule (so we verify max 5 recent lessons passed) + graded attempts with mistakes
    for (let i = 1; i <= 6; i++) {
      const l = await ctx.prisma.lesson.create({
        data: {
          userId: user.id,
          ruleId,
          title: `Historical Lesson ${i}`,
          isReview: i > 1,
          wordsCount: i === 1 ? 3 : 0,
          createdAt: new Date(Date.UTC(2026, 11, i)),
          exercises: {
            create: [
              {
                exerciseNumber: 1,
                instruction: 'Conjugate',
                content: { targetWords: [`verb_${i}`] },
              },
              {
                exerciseNumber: 2,
                instruction: 'Translate',
                content: { sentencesToTranslate: [`Sentence from lesson ${i}`] },
              },
              {
                exerciseNumber: 3,
                instruction: 'Story',
                content: { textToTranslate: `Story from lesson ${i}` },
              },
            ],
          },
          attempts: {
            create: [
              {
                attemptNumber: 1,
                status: LessonStatus.GRADED,
                overallScore: 70 + i,
                generalFeedback: `Prior feedback ${i}`,
                completedAt: new Date(Date.UTC(2026, 11, i, 12)),
              },
            ],
          },
        },
        include: { exercises: true, attempts: true },
      });

      for (const ex of l.exercises) {
        await ctx.prisma.exerciseAttempt.create({
          data: {
            lessonAttemptId: l.attempts[0].id,
            lessonExerciseId: ex.id,
            exerciseNumber: ex.exerciseNumber,
            score: 70 + i,
            feedback: `Ex ${ex.exerciseNumber} feedback`,
            corrections:
              ex.exerciseNumber === 1
                ? [
                    {
                      inputId: '0',
                      original: `wrong_${i}`,
                      expected: `right_${i}`,
                      explanation: `auxiliary mistake ${i}`,
                      errorType: 'conjugation',
                    },
                  ]
                : [],
          },
        });
      }
    }

    const wordCountBefore = await ctx.prisma.word.count({ where: { userId: user.id } });
    const lessonWordCountBefore = await ctx.prisma.lessonWord.count({
      where: { lesson: { userId: user.id } },
    });

    // Generate Rule Review lesson
    const reviewRes = await ctx.request<LessonDto>(user.id, 'POST', '/api/lessons/generate', {
      ruleId,
      isReview: true,
    });
    assert.equal(reviewRes.status, 201);
    assert.equal(reviewRes.data.isReview, true);
    assert.equal(reviewRes.data.wordsCount, 0);
    assert.equal(reviewRes.data.words.length, 0);
    assert.equal(reviewRes.data.attempts.length, 1);
    assert.equal(reviewRes.data.attempts[0].status, LessonStatus.GENERATED);

    // 0 new Word / LessonWord rows created
    assert.equal(await ctx.prisma.word.count({ where: { userId: user.id } }), wordCountBefore);
    assert.equal(
      await ctx.prisma.lessonWord.count({ where: { lesson: { userId: user.id } } }),
      lessonWordCountBefore,
    );

    // Rule untouched
    const ruleAfter = await ctx.prisma.rule.findUniqueOrThrow({ where: { id: ruleId } });
    assert.equal(ruleAfter.title, ruleRes.data.title);
    assert.equal(ruleAfter.explanation, ruleRes.data.explanation);

    // Verify RuleReviewGenerationContext passed to AiService.generateRuleReviewLesson
    assert.equal(ctx.aiSpy.generateRuleReviewLesson.length, 1);
    const reviewContext = ctx.aiSpy.generateRuleReviewLesson[0].context;
    assert.equal(reviewContext.recentLessonExercises.length, 5);
    assert.ok(
      reviewContext.pastMistakePatterns.some((p) => p.includes('auxiliary mistake')),
      'Expected pastMistakePatterns to include historical corrections',
    );

    // Submit Attempt #1 on the Rule Review lesson -> verify previousRuleAttempts (up to 3, excluding current lesson)
    const submitReview = await ctx.request<LessonDto>(
      user.id,
      'POST',
      `/api/lessons/${reviewRes.data.id}/attempts/1/submit`,
      makeSubmitPayload('review'),
    );
    assert.equal(submitReview.status, 201);
    assert.equal(ctx.aiSpy.gradeSubmission.length, 1);
    const hist = ctx.aiSpy.gradeSubmission[0].historyContext!;
    assert.equal(hist.isRuleReview, true);
    assert.equal(hist.attemptNumber, 1);
    assert.equal(hist.previousLessonAttempts.length, 0);
    assert.equal(hist.previousRuleAttempts.length, 3);
    assert.ok(
      hist.previousRuleAttempts.every((a) => a.lessonTitle !== `Review: ${ruleRes.data.title}`),
      'previousRuleAttempts must come from OTHER lessons of the same ruleId',
    );
  });
});
