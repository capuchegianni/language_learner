import { after, before, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { ActionType, LessonStatus, Plan } from '../../src/generated/prisma/client';
import { RuleGeneratorService } from '../../src/rules/services/rule-generator.service';
import {
  createTestApp,
  defaultLlmHandler,
  TestAppContext,
} from './helpers/test-harness';

describe('Rules proposals, rule generation & 2-step initial lesson flow', () => {
  let ctx: TestAppContext;

  before(async () => {
    ctx = await createTestApp();
  });

  after(async () => {
    await ctx.close();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await ctx.request(null, 'GET', '/api/rules/proposals');
    assert.equal(res.status, 401);
  });

  it('manages rule proposals, replaces a slot, tracks RULE_PROPOSAL credits, and resets on language change', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.FREE });

    // Initial GET /api/rules/proposals -> 3 proposals, consumes 1 RULE_PROPOSAL
    const res1 = await ctx.request<{
      proposedNewRules: Array<Record<string, unknown>>;
      totalKnownWords: number;
      totalKnownRules: number;
    }>(user.id, 'GET', '/api/rules/proposals');
    assert.equal(res1.status, 200);
    assert.equal(res1.data.proposedNewRules.length, 3);
    assert.equal('isReview' in res1.data.proposedNewRules[0], false);
    assert.equal(res1.data.totalKnownWords, 0);
    assert.equal(res1.data.totalKnownRules, 0);

    // Second GET without refresh uses cached proposals -> still 1 RULE_PROPOSAL credit
    const res2 = await ctx.request<{ proposedNewRules: Array<{ title: string }> }>(
      user.id,
      'GET',
      '/api/rules/proposals',
    );
    assert.equal(res2.status, 200);
    assert.deepEqual(
      res2.data.proposedNewRules.map((p) => p.title),
      res1.data.proposedNewRules.map((p) => p.title),
    );

    // Replace index 1 -> consumes 2nd RULE_PROPOSAL credit
    const oldTitle1 = res1.data.proposedNewRules[1].title as string;
    const replaceRes = await ctx.request<{ proposedNewRules: Array<{ title: string }> }>(
      user.id,
      'POST',
      '/api/rules/proposals/replace',
      { index: 1 },
    );
    assert.equal(replaceRes.status, 201);
    assert.equal(replaceRes.data.proposedNewRules.length, 3);
    assert.notEqual(replaceRes.data.proposedNewRules[1].title, oldTitle1);

    // Change TARGET_LANGUAGE -> resets proposals and consumes 3rd RULE_PROPOSAL credit
    await ctx.prisma.setting.update({
      where: { userId_key: { userId: user.id, key: 'TARGET_LANGUAGE' } },
      data: { value: 'Spanish' },
    });
    const resLangReset = await ctx.request<{ proposedNewRules: Array<{ title: string }> }>(
      user.id,
      'GET',
      '/api/rules/proposals',
    );
    assert.equal(resLangReset.status, 200);
    assert.equal(resLangReset.data.proposedNewRules.length, 3);

    // Check usage: 3/3 RULE_PROPOSAL used on FREE plan -> 4th refresh must return 403
    const usageRes = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageRes.status, 200);
    assert.equal(usageRes.data.usage[ActionType.RULE_PROPOSAL].used, 3);
    assert.equal(usageRes.data.usage[ActionType.RULE_PROPOSAL].limit, 3);

    const quotaRes = await ctx.request<{ message: string }>(
      user.id,
      'GET',
      '/api/rules/proposals?refresh=true',
    );
    assert.equal(quotaRes.status, 403);
    assert.match(quotaRes.data.message, /Daily limit reached/);
  });

  it('validates rule titles, enforces idempotency + proposal cleanup, records guard errors, and enforces orphan-rule daily cap', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const user = await ctx.createTestUser({ plan: Plan.FREE });

    // Table-driven invalid titles -> 400
    const invalidTitles = ['', '   ', '!!!---', 'a'.repeat(151)];
    for (const badTitle of invalidTitles) {
      const badRes = await ctx.request(user.id, 'POST', '/api/rules/generate', {
        title: badTitle,
      });
      assert.equal(badRes.status, 400, `Expected 400 for title ${JSON.stringify(badTitle)}`);
    }

    // Seed matching proposal
    await ctx.prisma.lessonProposal.create({
      data: {
        userId: user.id,
        title: 'Direct Object Pronouns',
        explanation: 'lo, la, li, le',
        targetLanguage: 'Italian',
      },
    });

    // Guard error test -> records GuardErrorEvent, does NOT create rule or consume LESSON_GENERATION
    ctx.setLlmHandler(() => JSON.stringify({ error: 'Off-topic prompt rejected.' }));
    const guardRes = await ctx.request<{ error: string; message: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Quantum Physics' },
    );
    assert.equal(guardRes.status, 400);
    assert.equal(guardRes.data.error, 'AiPromptGuardError');

    const usageAfterGuard = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
      guardErrors: { daily: number; weekly: number };
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageAfterGuard.data.guardErrors.daily, 1);
    assert.equal(usageAfterGuard.data.usage[ActionType.LESSON_GENERATION].used, 0);

    // Happy path: generate rule #1 with surrounding whitespace -> trimmed, deletes matching proposal, 0 LESSON_GENERATION used
    ctx.setLlmHandler(defaultLlmHandler);
    const genRule1 = await ctx.request<{ id: string; title: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: '  Direct Object Pronouns  ' },
    );
    assert.equal(genRule1.status, 201);
    assert.equal(genRule1.data.title, 'Direct Object Pronouns');

    const remainingProposals = await ctx.prisma.lessonProposal.count({
      where: { userId: user.id, title: 'Direct Object Pronouns' },
    });
    assert.equal(remainingProposals, 0);

    // Idempotent retry on same title -> returns same rule ID, deletes any re-seeded matching proposal, no extra AI call
    await ctx.prisma.lessonProposal.create({
      data: {
        userId: user.id,
        title: 'Direct Object Pronouns',
        explanation: 'duplicate',
        targetLanguage: 'Italian',
      },
    });
    const callsBeforeIdempotent = ctx.aiSpy.generateRule.length;
    const idempRes = await ctx.request<{ id: string; title: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Direct Object Pronouns' },
    );
    assert.equal(idempRes.status, 201);
    assert.equal(idempRes.data.id, genRule1.data.id);
    assert.equal(ctx.aiSpy.generateRule.length, callsBeforeIdempotent);
    assert.equal(
      await ctx.prisma.lessonProposal.count({ where: { userId: user.id, title: 'Direct Object Pronouns' } }),
      0,
    );

    // Generate rule #2 (FREE LESSON_GENERATION limit = 2, so 2 unused rules allowed today)
    const genRule2 = await ctx.request<{ id: string; title: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Indirect Object Pronouns' },
    );
    assert.equal(genRule2.status, 201);

    // Rule #3 blocked by orphan-rule daily cap (2/2 unused rules today) without incrementing LESSON_GENERATION
    const orphanCapRes = await ctx.request<{ message: string }>(
      user.id,
      'POST',
      '/api/rules/generate',
      { title: 'Imperfetto Tense' },
    );
    assert.equal(orphanCapRes.status, 403);
    assert.match(orphanCapRes.data.message, /Daily unused rule limit reached/);

    const usageAfterRules = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(user.id, 'GET', '/api/settings/usage');
    assert.equal(usageAfterRules.data.usage[ActionType.LESSON_GENERATION].used, 0);
  });

  it('handles P2002 race cleanly on concurrent RuleGeneratorService.generateRule calls', async () => {
    ctx.resetSpies();
    const user = await ctx.createTestUser({ plan: Plan.PREMIUM });
    const ruleGen = ctx.app.get(RuleGeneratorService);

    await ctx.prisma.lessonProposal.create({
      data: {
        userId: user.id,
        title: 'Concurrent Rule',
        explanation: 'race test',
        targetLanguage: 'Italian',
      },
    });

    // Delay AI response slightly so both concurrent calls pass the initial findUnique check before either inserts
    ctx.setLlmHandler(async (uId, prompt, taskType) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return defaultLlmHandler(uId, prompt, taskType);
    });

    const [r1, r2] = await Promise.all([
      ruleGen.generateRule(user.id, 'Concurrent Rule'),
      ruleGen.generateRule(user.id, 'Concurrent Rule'),
    ]);
    assert.equal(r1.title, 'Concurrent Rule');
    assert.equal(r1.id, r2.id);
    assert.equal(
      await ctx.prisma.rule.count({ where: { userId: user.id, title: 'Concurrent Rule' } }),
      1,
    );
    assert.equal(
      await ctx.prisma.lessonProposal.count({ where: { userId: user.id, title: 'Concurrent Rule' } }),
      0,
    );
  });

  it('executes full 2-step New Lesson + Rule flow consuming 1 LESSON_GENERATION credit total and enforcing owner scoping', async () => {
    ctx.resetSpies();
    ctx.setLlmHandler(defaultLlmHandler);
    const userA = await ctx.createTestUser({ plan: Plan.FREE });
    const userB = await ctx.createTestUser({ plan: Plan.FREE });

    // Step 1: POST /api/rules/generate
    const ruleRes = await ctx.request<{ id: string; title: string }>(
      userA.id,
      'POST',
      '/api/rules/generate',
      { title: 'Presente Indicativo' },
    );
    assert.equal(ruleRes.status, 201);

    // Step 2 cross-tenant check: userB cannot generate a lesson on userA's rule
    const forbiddenRuleRes = await ctx.request(userB.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: false,
      wordsCount: 4,
    });
    assert.equal(forbiddenRuleRes.status, 404);

    // Invalid wordsCount check
    const invalidWordsRes = await ctx.request(userA.id, 'POST', '/api/lessons/generate', {
      ruleId: ruleRes.data.id,
      isReview: false,
      wordsCount: 25,
    });
    assert.equal(invalidWordsRes.status, 400);

    // Step 2: POST /api/lessons/generate
    const lessonRes = await ctx.request<Record<string, unknown>>(
      userA.id,
      'POST',
      '/api/lessons/generate',
      {
        ruleId: ruleRes.data.id,
        isReview: false,
        wordsCount: 4,
      },
    );
    assert.equal(lessonRes.status, 201);
    assert.equal('rawPrompt' in lessonRes.data, false, 'rawPrompt must be omitted from response');
    assert.equal(lessonRes.data.isReview, false);
    assert.equal(lessonRes.data.wordsCount, 4);

    const words = lessonRes.data.words as Array<{ word: { targetLanguage: string } }>;
    assert.equal(words.length, 4);

    const exercises = lessonRes.data.exercises as Array<{ exerciseNumber: number }>;
    assert.deepEqual(
      exercises.map((e) => e.exerciseNumber),
      [1, 2, 3],
    );

    const attempts = lessonRes.data.attempts as Array<{
      attemptNumber: number;
      status: LessonStatus;
    }>;
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].attemptNumber, 1);
    assert.equal(attempts[0].status, LessonStatus.GENERATED);

    // Verify exactly 1 LESSON_GENERATION credit consumed across the 2-step flow
    const usageRes = await ctx.request<{
      usage: Record<ActionType, { used: number; limit: number | null }>;
    }>(userA.id, 'GET', '/api/settings/usage');
    assert.equal(usageRes.data.usage[ActionType.LESSON_GENERATION].used, 1);
  });
});
