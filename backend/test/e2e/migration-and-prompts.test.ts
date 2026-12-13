import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import Database from 'better-sqlite3';
import { BACKEND_ROOT, createTempDb } from './helpers/test-harness';
import { AiPromptService } from '../../src/ai/services/ai-prompt.service';
import { LessonExercise } from '../../src/generated/prisma/client';

describe('Migration integrity & modular AI prompt assembly', () => {
  it('verifies backend/data/dev.db row counts and migrated schema (read-only)', () => {
    const devDbPath = path.join(BACKEND_ROOT, 'data', 'dev.db');
    assert.equal(fs.existsSync(devDbPath), true, 'backend/data/dev.db must exist');

    const db = new Database(devDbPath, { readonly: true });
    try {
      const count = (table: string): number =>
        (db.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;

      assert.equal(count('Lesson'), 15);
      assert.equal(count('LessonExercise'), 45);
      assert.equal(count('LessonAttempt'), 15);
      assert.equal(count('ExerciseAttempt'), 45);
      assert.equal(count('LessonProposal'), 6);

      const statusRows = db
        .prepare(`SELECT status, COUNT(*) AS c FROM "LessonAttempt" GROUP BY status`)
        .all() as Array<{ status: string; c: number }>;
      const statusMap = new Map(statusRows.map((r) => [r.status, r.c]));
      assert.equal(statusMap.get('GRADED'), 10);
      assert.equal(statusMap.get('GENERATED'), 5);

      const nullCompleted = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM "LessonAttempt" WHERE status = 'GRADED' AND completedAt IS NULL`,
          )
          .get() as { c: number }
      ).c;
      assert.equal(nullCompleted, 0);

      const lessonCols = (
        db.prepare(`PRAGMA table_info("Lesson")`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      for (const dropped of ['status', 'submissionImage', 'overallScore', 'generalFeedback', 'handwrittenOcrText']) {
        assert.equal(lessonCols.includes(dropped), false, `Lesson should not have ${dropped}`);
      }

      const exCols = (
        db.prepare(`PRAGMA table_info("LessonExercise")`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      for (const dropped of ['userSubmission', 'score', 'feedback', 'corrections']) {
        assert.equal(exCols.includes(dropped), false, `LessonExercise should not have ${dropped}`);
      }

      const propCols = (
        db.prepare(`PRAGMA table_info("LessonProposal")`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      assert.equal(propCols.includes('isReview'), false, 'LessonProposal should not have isReview');

      const orphanedExAttempts = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM "ExerciseAttempt" ea LEFT JOIN "LessonExercise" le ON le.id = ea.lessonExerciseId WHERE le.id IS NULL`,
          )
          .get() as { c: number }
      ).c;
      assert.equal(orphanedExAttempts, 0);
    } finally {
      db.close();
    }
  });

  it('verifies fresh DB via prisma migrate deploy and legacy 0_init -> migration backfill', () => {
    const freshDb = createTempDb({ runMigrateDeploy: true });
    try {
      const db = new Database(freshDb.dbPath, { readonly: true });
      const tables = (
        db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
          .all() as Array<{ name: string }>
      ).map((r) => r.name);
      assert.equal(tables.includes('LessonAttempt'), true);
      assert.equal(tables.includes('ExerciseAttempt'), true);
      assert.equal(tables.includes('Lesson'), true);
      db.close();
    } finally {
      freshDb.cleanup();
    }

    const legacyDb = createTempDb({ runMigrateDeploy: false });
    try {
      const initSql = fs.readFileSync(
        path.join(BACKEND_ROOT, 'prisma/migrations/0_init/migration.sql'),
        'utf8',
      );
      const upgradeSql = fs.readFileSync(
        path.join(
          BACKEND_ROOT,
          'prisma/migrations/20261213020950_lesson_attempts_and_rule_review/migration.sql',
        ),
        'utf8',
      );

      const db = new Database(legacyDb.dbPath);
      db.exec(initSql);

      const now = '2026-12-01T10:00:00.000Z';
      db.prepare(
        `INSERT INTO "User" ("id", "googleId", "displayName", "email", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?)`,
      ).run('u1', 'g1', 'Legacy User', 'legacy@example.com', now, now);
      db.prepare(
        `INSERT INTO "Rule" ("id", "title", "explanation", "examples", "createdAt", "updatedAt", "userId") VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run('r1', 'Legacy Rule', 'Exp', '[]', now, now, 'u1');

      db.prepare(
        `INSERT INTO "Lesson" ("id", "title", "date", "ruleId", "isReview", "wordsCount", "status", "overallScore", "generalFeedback", "userId", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run('l-graded', 'Graded Lesson', now, 'r1', 0, 5, 'GRADED', 88, 'Nice!', 'u1', now, now);
      db.prepare(
        `INSERT INTO "Lesson" ("id", "title", "date", "ruleId", "isReview", "wordsCount", "status", "userId", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run('l-gen', 'Generated Lesson', now, 'r1', 0, 5, 'GENERATED', 'u1', now, now);

      for (const lessonId of ['l-graded', 'l-gen']) {
        for (const num of [1, 2, 3]) {
          db.prepare(
            `INSERT INTO "LessonExercise" ("id", "lessonId", "exerciseNumber", "instruction", "content", "userSubmission", "score", "feedback", "corrections", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            `${lessonId}-ex${num}`,
            lessonId,
            num,
            `Inst ${num}`,
            '{}',
            lessonId === 'l-graded' ? JSON.stringify({ text: `ans-${num}` }) : null,
            lessonId === 'l-graded' ? 80 + num : null,
            lessonId === 'l-graded' ? `fb-${num}` : null,
            lessonId === 'l-graded' ? '[]' : null,
            now,
            now,
          );
        }
      }

      db.prepare(
        `INSERT INTO "LessonProposal" ("id", "title", "explanation", "isReview", "userId", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run('p-keep', 'New Topic', 'Keep me', 0, 'u1', now, now);
      db.prepare(
        `INSERT INTO "LessonProposal" ("id", "title", "explanation", "isReview", "userId", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run('p-drop', 'Old Review', 'Delete me', 1, 'u1', now, now);

      db.exec(upgradeSql);

      const attGraded = db
        .prepare(`SELECT * FROM "LessonAttempt" WHERE "lessonId" = 'l-graded'`)
        .get() as Record<string, unknown>;
      assert.equal(attGraded.id, 'att1-l-graded');
      assert.equal(attGraded.attemptNumber, 1);
      assert.equal(attGraded.status, 'GRADED');
      assert.equal(attGraded.overallScore, 88);
      assert.equal(attGraded.generalFeedback, 'Nice!');
      assert.ok(attGraded.completedAt, 'GRADED attempt should backfill completedAt');

      const attGen = db
        .prepare(`SELECT * FROM "LessonAttempt" WHERE "lessonId" = 'l-gen'`)
        .get() as Record<string, unknown>;
      assert.equal(attGen.status, 'GENERATED');
      assert.equal(attGen.completedAt, null);

      const exAtts = db
        .prepare(`SELECT * FROM "ExerciseAttempt" WHERE "lessonAttemptId" = 'att1-l-graded' ORDER BY "exerciseNumber" ASC`)
        .all() as Array<Record<string, unknown>>;
      assert.equal(exAtts.length, 3);
      assert.equal(exAtts[0].lessonExerciseId, 'l-graded-ex1');
      assert.equal(exAtts[0].score, 81);

      const proposals = db.prepare(`SELECT id FROM "LessonProposal"`).all() as Array<{ id: string }>;
      assert.deepEqual(proposals.map((p) => p.id), ['p-keep']);

      db.close();
    } finally {
      legacyDb.cleanup();
    }
  });

  it('verifies ai-prompt.service.ts < 120 lines and modular prompt assembly sections', () => {
    const promptServicePath = path.join(BACKEND_ROOT, 'src/ai/services/ai-prompt.service.ts');
    const lineCount = fs.readFileSync(promptServicePath, 'utf8').split('\n').length;
    assert.ok(lineCount < 120, `Expected ai-prompt.service.ts < 120 lines, got ${lineCount}`);

    const svc = new AiPromptService();

    // 1. Initial lesson prompt
    const initial = svc.buildInitialLessonPrompt(
      {
        title: 'Passato Prossimo',
        explanation: 'Past tense with avere/essere.',
        examples: [{ targetLanguage: 'Ho parlato.', nativeLanguage: 'I spoke.' }],
      },
      4,
      ['casa', 'libro'],
      'English',
      'Italian',
    );
    assert.match(initial.fullPrompt, /### TARGET GRAMMAR RULE/);
    assert.match(initial.fullPrompt, /Do NOT repeat, copy, or reuse any of the rule example sentences/);
    assert.match(initial.fullPrompt, /### VOCABULARY REQUIREMENT \(NEW WORDS\)/);
    assert.match(initial.fullPrompt, /exactly 4 brand-new Italian words/);
    assert.match(initial.fullPrompt, /casa, libro/);
    assert.match(initial.fullPrompt, /"newWords": \[/);

    // 2. Rule review prompt (with known words)
    const reviewWithWords = svc.buildRuleReviewLessonPrompt(
      {
        rule: {
          title: 'Passato Prossimo',
          explanation: 'Past tense.',
          examples: [{ targetLanguage: 'Ho mangiato.', nativeLanguage: 'I ate.' }],
        },
        knownWords: [{ targetLanguage: 'parlare', nativeLanguage: 'to speak' }],
        recentLessonExercises: [
          {
            lessonDate: '2026-12-10',
            exercise1Summary: 'Target words: parlare',
            exercise2Sentences: ['I spoke yesterday.'],
            exercise3Text: 'Short story.',
          },
        ],
        pastMistakePatterns: ['[conjugation] "ho andato" -> "sono andato" (use essere)'],
      },
      'English',
      'Italian',
    );
    assert.match(reviewWithWords.fullPrompt, /### VOCABULARY REQUIREMENT \(RULE REVIEW — NO NEW WORDS\)/);
    assert.equal(reviewWithWords.fullPrompt.includes('"newWords":'), false);
    assert.match(reviewWithWords.fullPrompt, /parlare \(to speak\)/);
    assert.match(reviewWithWords.fullPrompt, /### PREVIOUS LESSONS ON THIS RULE \(AVOID DUPLICATES\)/);
    assert.match(reviewWithWords.fullPrompt, /### STUDENT WEAK SPOTS & PAST MISTAKES ON THIS RULE/);

    // 3. Rule review prompt (without known words)
    const reviewNoWords = svc.buildRuleReviewLessonPrompt(
      {
        rule: { title: 'Articles', explanation: 'il, lo, la', examples: [] },
        knownWords: [],
        recentLessonExercises: [],
        pastMistakePatterns: [],
      },
      'English',
      'Italian',
    );
    assert.match(reviewNoWords.fullPrompt, /does not have a saved vocabulary pool yet/);
    assert.equal(reviewNoWords.fullPrompt.includes('PREVIOUS LESSONS ON THIS RULE'), false);

    // 4. Grading prompts: Attempt #1 vs Retry vs Rule Review
    const dummyExercises: LessonExercise[] = [
      {
        id: 'ex1',
        lessonId: 'l1',
        exerciseNumber: 1,
        instruction: 'Conjugate',
        content: { type: 'conjugation', targetWords: ['parlare'], subjectPronouns: ['io'] },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'ex2',
        lessonId: 'l1',
        exerciseNumber: 2,
        instruction: 'Translate',
        content: { sentencesToTranslate: ['I spoke.'] },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'ex3',
        lessonId: 'l1',
        exerciseNumber: 3,
        instruction: 'Paragraph',
        content: { textToTranslate: 'Yesterday I spoke.' },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    const subs = new Map([
      [1, { text: 'io parlo' }],
      [2, { text: 'Ho parlato.' }],
      [3, { text: 'Ieri ho parlato.' }],
    ]);

    const freshGrading = svc.buildGradingPrompt(
      { rule: { title: 'Passato Prossimo', explanation: 'Past' }, words: [] },
      dummyExercises,
      subs,
      false,
      'English',
      'Italian',
      { attemptNumber: 1, isRuleReview: false, previousLessonAttempts: [], previousRuleAttempts: [] },
    );
    assert.equal(freshGrading.includes('PRIOR ATTEMPTS ON THIS EXACT LESSON'), false);
    assert.equal(freshGrading.includes('PRIOR GRADED ATTEMPTS ON OTHER LESSONS'), false);

    const retryGrading = svc.buildGradingPrompt(
      { rule: { title: 'Passato Prossimo', explanation: 'Past' }, words: [] },
      dummyExercises,
      subs,
      false,
      'English',
      'Italian',
      {
        attemptNumber: 2,
        isRuleReview: false,
        previousLessonAttempts: [
          {
            attemptNumber: 1,
            overallScore: 65,
            generalFeedback: 'Watch auxiliary verbs.',
            exercises: [
              {
                exerciseNumber: 1,
                score: 60,
                feedback: 'Missed essere.',
                corrections: [
                  {
                    inputId: '0',
                    original: 'ho andato',
                    expected: 'sono andato',
                    explanation: 'andare takes essere',
                    errorType: 'conjugation',
                  },
                ],
              },
            ],
          },
        ],
        previousRuleAttempts: [],
      },
    );
    assert.match(retryGrading, /### PRIOR ATTEMPTS ON THIS EXACT LESSON \(CURRENT ATTEMPT #2\)/);
    assert.match(retryGrading, /RETRY COMPARISON INSTRUCTIONS/);
    assert.match(retryGrading, /IMPORTANT OBJECTIVITY RULE/);

    const ruleReviewGrading = svc.buildGradingPrompt(
      { rule: { title: 'Passato Prossimo', explanation: 'Past' }, words: [] },
      dummyExercises,
      subs,
      false,
      'English',
      'Italian',
      {
        attemptNumber: 1,
        isRuleReview: true,
        previousLessonAttempts: [],
        previousRuleAttempts: [
          {
            attemptNumber: 1,
            lessonTitle: 'Lesson: Passato Prossimo',
            overallScore: 78,
            generalFeedback: 'Good start.',
            exercises: [],
          },
        ],
      },
    );
    assert.match(ruleReviewGrading, /### PRIOR GRADED ATTEMPTS ON OTHER LESSONS OF THIS SAME RULE/);
    assert.match(ruleReviewGrading, /RULE MASTERY PROGRESSION INSTRUCTIONS/);
  });
});
