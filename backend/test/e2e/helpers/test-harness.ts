import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from '../../../src/app.module';
import { PrismaService } from '../../../src/prisma/prisma.service';
import { AiLlmCallerService } from '../../../src/ai/services/ai-llm-caller.service';
import {
  AiService,
  GeneratedRulePayload,
  GradingHistoryContext,
  RuleReviewGenerationContext,
  UserSubmission,
} from '../../../src/ai/ai.service';
import { ActionType, LessonExercise, Plan, User } from '../../../src/generated/prisma/client';

export interface LlmCallRecord {
  userId: string;
  prompt: string;
  taskType: ActionType;
  imagePaths?: string[];
}

export interface AiServiceSpyRecords {
  proposeRules: Array<{
    userId: string;
    knownRulesList: string[];
    count: number;
    excludeRulesList: string[];
  }>;
  generateRule: Array<{
    userId: string;
    ruleTitle: string;
    knownRulesList: string[];
  }>;
  generateInitialLesson: Array<{
    userId: string;
    rule: GeneratedRulePayload;
    wordsCount: number;
    knownWordsList: string[];
  }>;
  generateRuleReviewLesson: Array<{
    userId: string;
    context: RuleReviewGenerationContext;
  }>;
  gradeSubmission: Array<{
    userId: string;
    lesson: {
      rule?: { title: string; explanation: string } | null;
      words?: Array<{ word: { targetLanguage: string; nativeLanguage: string } }>;
    };
    exercises: LessonExercise[];
    userSubmissions: Map<number, UserSubmission>;
    imagePaths?: string[];
    historyContext?: GradingHistoryContext;
  }>;
}

export type LlmHandler = (
  userId: string,
  prompt: string,
  taskType: ActionType,
  imagePaths?: string[],
) => Promise<string> | string;

export interface TempDbContext {
  tempDir: string;
  dbPath: string;
  dbUrl: string;
  cleanup: () => void;
}

export const BACKEND_ROOT = path.resolve(__dirname, '../../..');

export function createTempDb(options?: { runMigrateDeploy?: boolean }): TempDbContext {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-e2e-'));
  const dbPath = path.join(tempDir, 'test.db');
  const dbUrl = `file:${dbPath}`;

  if (options?.runMigrateDeploy !== false) {
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd: BACKEND_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: dbUrl,
        SESSION_SECRET: process.env.SESSION_SECRET || 'test-session-secret-1234567890',
      },
      stdio: 'pipe',
    });
  }

  return {
    tempDir,
    dbPath,
    dbUrl,
    cleanup: () => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

export function defaultLlmHandler(
  _userId: string,
  prompt: string,
  taskType: ActionType,
): string {
  if (taskType === ActionType.RULE_PROPOSAL) {
    const countMatch = prompt.match(/exactly (\d+) distinct/i);
    const count = countMatch ? Number(countMatch[1]) : 3;
    const items = Array.from({ length: count }, (_, idx) => ({
      title: `Proposed Rule ${Date.now()}-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      briefExplanation: `Explanation for proposed rule ${idx + 1}`,
      category: 'Grammar',
      difficulty: 'Beginner',
    }));
    return JSON.stringify(items);
  }

  if (taskType === ActionType.LESSON_GENERATION && prompt.includes('Target Rule:')) {
    const titleMatch = prompt.match(/Target Rule:\s*"([^"]+)"/);
    const ruleTitle = titleMatch ? titleMatch[1] : 'Test Rule';
    if (!prompt.includes('### TARGET GRAMMAR RULE')) {
      return JSON.stringify({
        title: ruleTitle,
        explanation: `Detailed explanation of ${ruleTitle}`,
        examples: [
          { targetLanguage: 'Ex 1 target', nativeLanguage: 'Ex 1 native', explanation: 'Breakdown 1' },
          { targetLanguage: 'Ex 2 target', nativeLanguage: 'Ex 2 native', explanation: 'Breakdown 2' },
          { targetLanguage: 'Ex 3 target', nativeLanguage: 'Ex 3 native', explanation: 'Breakdown 3' },
        ],
        exceptions: 'None for test',
      });
    }
  }

  if (taskType === ActionType.LESSON_GENERATION) {
    const isReview = prompt.includes('RULE REVIEW — NO NEW WORDS');
    const wordsMatch = prompt.match(/Introduce exactly (\d+) brand-new/);
    const wordsCount = wordsMatch ? Number(wordsMatch[1]) : 5;
    const payload: Record<string, unknown> = {
      exercise1: {
        instruction: 'Conjugate the target words',
        type: 'conjugation',
        targetWords: ['parlare', 'mangiare', 'scrivere'],
        sampleWords: ['io parlo'],
        subjectPronouns: ['io', 'tu', 'lui/lei'],
      },
      exercise2: {
        instruction: 'Translate these sentences',
        sentencesToTranslate: ['I speak Italian.', 'You eat bread.'],
      },
      exercise3: {
        instruction: 'Translate this short paragraph',
        textToTranslate: 'Today I speak and write in Italian.',
      },
    };
    if (!isReview) {
      payload.newWords = Array.from({ length: wordsCount }, (_, idx) => ({
        targetLanguage: `parola_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
        nativeLanguage: `word_${idx + 1}`,
        pronunciation: `pa-ro-la-${idx + 1}`,
        partOfSpeech: 'noun',
      }));
    }
    return JSON.stringify(payload);
  }

  return JSON.stringify({
    overallScore: 85,
    generalFeedback: 'Good effort across all exercises.',
    exercise1: { score: 80, corrections: [], feedback: 'Solid conjugation.' },
    exercise2: { score: 85, corrections: [], feedback: 'Accurate translations.' },
    exercise3: { score: 90, corrections: [], feedback: 'Natural flow.' },
  });
}

export interface TestAppContext {
  app: INestApplication;
  prisma: PrismaService;
  aiService: AiService;
  baseUrl: string;
  tempDb: TempDbContext;
  llmCalls: LlmCallRecord[];
  aiSpy: AiServiceSpyRecords;
  setLlmHandler: (handler: LlmHandler) => void;
  resetSpies: () => void;
  createTestUser: (opts?: {
    googleId?: string;
    displayName?: string;
    email?: string;
    plan?: Plan;
    isCustom?: boolean;
    nativeLanguage?: string;
    targetLanguage?: string;
  }) => Promise<User>;
  request: <T = Record<string, unknown>>(
    userId: string | null,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    urlPath: string,
    body?: unknown,
  ) => Promise<{ status: number; data: T; rawText: string }>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestAppContext> {
  const tempDb = createTempDb({ runMigrateDeploy: true });
  process.env.DATABASE_URL = tempDb.dbUrl;
  process.env.SESSION_SECRET = 'test-session-secret-1234567890';
  process.env.GEMINI_API_KEY = 'test-gemini-key';

  let currentHandler: LlmHandler = defaultLlmHandler;
  const llmCalls: LlmCallRecord[] = [];

  const mockLlmCaller = {
    cleanJsonResponse: AiLlmCallerService.prototype.cleanJsonResponse,
    getClient: async () => {
      throw new Error('Real OpenAI client should not be constructed in E2E test');
    },
    callLlm: async (
      userIdOrUser: string | User,
      prompt: string,
      taskType: ActionType = ActionType.LESSON_GENERATION,
    ): Promise<string> => {
      const userId = typeof userIdOrUser === 'string' ? userIdOrUser : userIdOrUser.id;
      llmCalls.push({ userId, prompt, taskType });
      return currentHandler(userId, prompt, taskType);
    },
    callLlmWithImages: async (
      userIdOrUser: string | User,
      prompt: string,
      imagePaths: string[],
      taskType: ActionType = ActionType.LESSON_CORRECTION,
    ): Promise<string> => {
      const userId = typeof userIdOrUser === 'string' ? userIdOrUser : userIdOrUser.id;
      llmCalls.push({ userId, prompt, taskType, imagePaths });
      return currentHandler(userId, prompt, taskType, imagePaths);
    },
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(AiLlmCallerService)
    .useValue(mockLlmCaller)
    .compile();

  const app = moduleRef.createNestApplication();
  const prisma = moduleRef.get(PrismaService);
  const aiService = moduleRef.get(AiService);

  const aiSpy: AiServiceSpyRecords = {
    proposeRules: [],
    generateRule: [],
    generateInitialLesson: [],
    generateRuleReviewLesson: [],
    gradeSubmission: [],
  };

  const origProposeRules = aiService.proposeRules.bind(aiService);
  aiService.proposeRules = async (userId, knownRulesList, count = 3, excludeRulesList = []) => {
    aiSpy.proposeRules.push({ userId, knownRulesList, count, excludeRulesList });
    return origProposeRules(userId, knownRulesList, count, excludeRulesList);
  };

  const origGenerateRule = aiService.generateRule.bind(aiService);
  aiService.generateRule = async (userId, ruleTitle, knownRulesList) => {
    aiSpy.generateRule.push({ userId, ruleTitle, knownRulesList });
    return origGenerateRule(userId, ruleTitle, knownRulesList);
  };

  const origGenerateInitialLesson = aiService.generateInitialLesson.bind(aiService);
  aiService.generateInitialLesson = async (userId, rule, wordsCount, knownWordsList) => {
    aiSpy.generateInitialLesson.push({ userId, rule, wordsCount, knownWordsList });
    return origGenerateInitialLesson(userId, rule, wordsCount, knownWordsList);
  };

  const origGenerateRuleReviewLesson = aiService.generateRuleReviewLesson.bind(aiService);
  aiService.generateRuleReviewLesson = async (userId, context) => {
    aiSpy.generateRuleReviewLesson.push({ userId, context });
    return origGenerateRuleReviewLesson(userId, context);
  };

  const origGradeSubmission = aiService.gradeSubmission.bind(aiService);
  aiService.gradeSubmission = async (
    userIdOrUser,
    lesson,
    exercises,
    userSubmissions,
    imagePaths,
    historyContext,
  ) => {
    const userId = typeof userIdOrUser === 'string' ? userIdOrUser : userIdOrUser.id;
    aiSpy.gradeSubmission.push({
      userId,
      lesson,
      exercises,
      userSubmissions,
      imagePaths,
      historyContext,
    });
    return origGradeSubmission(
      userIdOrUser,
      lesson,
      exercises,
      userSubmissions,
      imagePaths,
      historyContext,
    );
  };

  // Express test-auth middleware runs before NestJS guards so AuthenticatedGuard & AiAccessGuard
  // execute authentically without needing Passport Google OAuth cookies.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const testUserId = req.header('x-test-user-id');
    const authReq = req as unknown as { user?: User; isAuthenticated: () => boolean };
    if (!testUserId) {
      authReq.user = undefined;
      authReq.isAuthenticated = () => false;
      next();
      return;
    }
    prisma.user
      .findUnique({ where: { id: testUserId } })
      .then((user) => {
        if (user) {
          authReq.user = user;
          authReq.isAuthenticated = () => true;
        } else {
          authReq.user = undefined;
          authReq.isAuthenticated = () => false;
        }
        next();
      })
      .catch(next);
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );
  app.setGlobalPrefix('api');

  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    app,
    prisma,
    aiService,
    baseUrl,
    tempDb,
    llmCalls,
    aiSpy,
    setLlmHandler: (handler: LlmHandler) => {
      currentHandler = handler;
    },
    resetSpies: () => {
      llmCalls.length = 0;
      aiSpy.proposeRules.length = 0;
      aiSpy.generateRule.length = 0;
      aiSpy.generateInitialLesson.length = 0;
      aiSpy.generateRuleReviewLesson.length = 0;
      aiSpy.gradeSubmission.length = 0;
    },
    createTestUser: async (opts = {}) => {
      const suffix = Math.random().toString(36).slice(2, 8);
      const user = await prisma.user.create({
        data: {
          googleId: opts.googleId ?? `google-${suffix}`,
          displayName: opts.displayName ?? `User ${suffix}`,
          email: opts.email ?? `user-${suffix}@example.com`,
          plan: opts.plan ?? Plan.FREE,
          isCustom: opts.isCustom ?? false,
        },
      });
      await prisma.setting.createMany({
        data: [
          {
            userId: user.id,
            key: 'NATIVE_LANGUAGE',
            value: opts.nativeLanguage ?? 'English',
          },
          {
            userId: user.id,
            key: 'TARGET_LANGUAGE',
            value: opts.targetLanguage ?? 'Italian',
          },
        ],
      });
      return user;
    },
    request: async <T = Record<string, unknown>>(
      userId: string | null,
      method: 'GET' | 'POST' | 'PUT' | 'DELETE',
      urlPath: string,
      body?: unknown,
    ) => {
      const headers: Record<string, string> = {};
      if (userId) {
        headers['x-test-user-id'] = userId;
      }
      if (body !== undefined) {
        headers['content-type'] = 'application/json';
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const rawText = await res.text();
      let data: unknown = rawText;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        // leave rawText
      }
      return { status: res.status, data: data as T, rawText };
    },
    close: async () => {
      await app.close();
      tempDb.cleanup();
    },
  };
}
