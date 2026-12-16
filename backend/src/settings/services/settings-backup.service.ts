import { Injectable } from '@nestjs/common';
import { LessonStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsCryptoService } from './settings-crypto.service';
import { ImportPayload, ResetDataDto } from '../dto/settings.dto';

interface LegacyLessonData {
  exercise1?: {
    instruction?: string;
    type?: string;
    targetWords?: string[];
    sampleWords?: string[];
    subjectPronouns?: string[];
  };
  exercise2?: { instruction?: string; sentencesToTranslate?: string[] };
  exercise3?: { instruction?: string; textToTranslate?: string };
}

interface LegacyFeedbackData {
  overallScore?: number;
  generalFeedback?: string;
  handwrittenOcrText?: string;
  exercise1?: { score?: number | null; feedback?: string | null; corrections?: Prisma.InputJsonValue };
  exercise2?: { score?: number | null; feedback?: string | null; corrections?: Prisma.InputJsonValue };
  exercise3?: { score?: number | null; feedback?: string | null; corrections?: Prisma.InputJsonValue };
}

interface LegacyUserSubmissionData {
  ex1?: string;
  ex2?: string;
  ex3?: string;
}

const SECRET_SETTING_KEY = 'api_key';

function parseDate(val: unknown): Date | undefined {
  if (!val || (typeof val !== 'string' && !(val instanceof Date) && typeof val !== 'number')) {
    return undefined;
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? undefined : d;
}

function safeJsonVal(
  val: unknown,
  fallback: Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue = Prisma.DbNull,
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue {
  if (val === undefined || val === null) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as Prisma.InputJsonValue;
    } catch {
      return fallback !== Prisma.DbNull ? fallback : val;
    }
  }
  return val as Prisma.InputJsonValue;
}

function parseLegacyObj<T>(val: unknown): T | null {
  if (!val) return null;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return typeof val === 'object' ? (val as T) : null;
}

function normalizeStatus(status?: string): LessonStatus {
  if (status === LessonStatus.GRADED || status === LessonStatus.SUBMITTED) {
    return status;
  }
  return LessonStatus.GENERATED;
}

@Injectable()
export class SettingsBackupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: SettingsCryptoService,
  ) {}

  private normalizeKey(key: string): string {
    return key.toLowerCase() === SECRET_SETTING_KEY ? SECRET_SETTING_KEY : key;
  }

  async importData(userId: string, data: ImportPayload): Promise<{ success: boolean; message: string }> {
    const { overrideSettings, settings, words, rules, lessons } = data;

    await this.prisma.$transaction(async (tx) => {
      await this.importSettings(tx, userId, settings, !!overrideSettings);
      const wordMap = await this.importWords(tx, userId, words);
      const ruleMap = await this.importRules(tx, userId, rules);

      if (Array.isArray(lessons)) {
        await this.importLessons(tx, userId, lessons, wordMap, ruleMap);
      }
    });

    return { success: true, message: 'Data imported successfully' };
  }

  private async importSettings(
    tx: Prisma.TransactionClient,
    userId: string,
    settings: ImportPayload['settings'],
    overrideSettings: boolean,
  ): Promise<void> {
    if (!settings || typeof settings !== 'object') return;
    const settingsList: Array<{ key: string; value: string; updatedAt?: string | Date }> =
      Array.isArray(settings)
        ? settings
        : Object.entries(settings).map(([key, value]) => ({ key, value }));

    for (const s of settingsList) {
      if (!s || typeof s.key !== 'string' || typeof s.value !== 'string') continue;
      const normalizedKey = this.normalizeKey(s.key);
      if (normalizedKey === SECRET_SETTING_KEY && !s.value.trim()) continue;

      const storedValue =
        normalizedKey === SECRET_SETTING_KEY ? this.cryptoService.encryptSecret(s.value) : s.value;
      const updatedAt = parseDate(s.updatedAt);

      if (overrideSettings) {
        await tx.setting.upsert({
          where: { userId_key: { userId, key: normalizedKey } },
          update: { value: storedValue, ...(updatedAt ? { updatedAt } : {}) },
          create: { key: normalizedKey, value: storedValue, userId, ...(updatedAt ? { updatedAt } : {}) },
        });
      } else {
        const existing = await tx.setting.findUnique({ where: { userId_key: { userId, key: normalizedKey } } });
        if (!existing) {
          await tx.setting.create({
            data: { key: normalizedKey, value: storedValue, userId, ...(updatedAt ? { updatedAt } : {}) },
          });
        }
      }
    }
  }

  private async importWords(
    tx: Prisma.TransactionClient,
    userId: string,
    words: ImportPayload['words'],
  ): Promise<Map<string, string>> {
    const wordMap = new Map<string, string>();
    if (!Array.isArray(words)) return wordMap;

    for (const w of words) {
      if (!w.targetLanguage || !w.nativeLanguage) continue;
      let targetLang = w.targetLanguage;
      let counter = 0;
      while (await tx.word.findUnique({ where: { userId_targetLanguage: { userId, targetLanguage: targetLang } } })) {
        targetLang = `${w.targetLanguage}_${counter++}`;
      }
      const createdAt = parseDate(w.createdAt);
      const updatedAt = parseDate(w.updatedAt);
      const created = await tx.word.create({
        data: {
          targetLanguage: targetLang,
          nativeLanguage: w.nativeLanguage,
          pronunciation: w.pronunciation || null,
          partOfSpeech: w.partOfSpeech || null,
          notes: w.notes || null,
          userId,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        },
      });
      wordMap.set(w.targetLanguage, created.id);
    }
    return wordMap;
  }

  private async importRules(
    tx: Prisma.TransactionClient,
    userId: string,
    rules: ImportPayload['rules'],
  ): Promise<Map<string, string>> {
    const ruleMap = new Map<string, string>();
    if (!Array.isArray(rules)) return ruleMap;

    for (const r of rules) {
      if (!r.title || !r.explanation || !r.examples) continue;
      let title = r.title;
      let counter = 0;
      while (await tx.rule.findUnique({ where: { userId_title: { userId, title } } })) {
        title = `${r.title}_${counter++}`;
      }
      const examplesStr = typeof r.examples === 'string' ? r.examples : JSON.stringify(r.examples);
      const createdAt = parseDate(r.createdAt);
      const updatedAt = parseDate(r.updatedAt);
      const created = await tx.rule.create({
        data: {
          title,
          explanation: r.explanation,
          examples: examplesStr,
          exceptions: r.exceptions
            ? typeof r.exceptions === 'string'
              ? r.exceptions
              : JSON.stringify(r.exceptions)
            : null,
          userId,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        },
      });
      ruleMap.set(r.title, created.id);
    }
    return ruleMap;
  }

  private async importLessons(
    tx: Prisma.TransactionClient,
    userId: string,
    lessons: NonNullable<ImportPayload['lessons']>,
    wordMap: Map<string, string>,
    ruleMap: Map<string, string>,
  ): Promise<void> {
    const resolveRule = async (title: string): Promise<string | null> => {
      if (!title) return null;
      if (ruleMap.has(title)) return ruleMap.get(title) ?? null;
      const existing = await tx.rule.findUnique({ where: { userId_title: { userId, title } } });
      if (existing) return existing.id;
      const created = await tx.rule.create({
        data: { title, explanation: 'Imported rule', examples: '[]', userId },
      });
      ruleMap.set(title, created.id);
      return created.id;
    };

    const resolveWord = async (targetLang: string): Promise<string | null> => {
      if (!targetLang) return null;
      if (wordMap.has(targetLang)) return wordMap.get(targetLang) ?? null;
      const existing = await tx.word.findUnique({ where: { userId_targetLanguage: { userId, targetLanguage: targetLang } } });
      if (existing) return existing.id;
      const created = await tx.word.create({
        data: { targetLanguage: targetLang, nativeLanguage: 'Imported word', userId },
      });
      wordMap.set(targetLang, created.id);
      return created.id;
    };

    for (const l of lessons) {
      if (!l.exercises && !l.lessonData) continue;
      const ruleId = await resolveRule(l.ruleTitle || (l.rule ? l.rule.title : ''));
      const createdAt = parseDate(l.createdAt);
      const updatedAt = parseDate(l.updatedAt);
      const ld = parseLegacyObj<LegacyLessonData>(l.lessonData) || {};
      const fb = parseLegacyObj<LegacyFeedbackData>(l.aiFeedback);
      const us = parseLegacyObj<LegacyUserSubmissionData>(l.userSubmission);

      const newLesson = await tx.lesson.create({
        data: {
          title: l.title || null,
          date: parseDate(l.date) || new Date(),
          ruleId,
          isReview: !!l.isReview,
          rawPrompt: l.rawPrompt || null,
          userId,
          ...(createdAt ? { createdAt } : {}),
          ...(updatedAt ? { updatedAt } : {}),
        },
      });

      const exerciseIdByNumber = await this.createLessonExercises(tx, newLesson.id, l.exercises, ld);
      await this.createLessonAttempts(
        tx,
        newLesson.id,
        l,
        exerciseIdByNumber,
        fb,
        us,
        createdAt,
        updatedAt,
        resolveWord,
      );
    }
  }

  private async createLessonExercises(
    tx: Prisma.TransactionClient,
    lessonId: string,
    exercises: NonNullable<ImportPayload['lessons']>[number]['exercises'],
    ld: LegacyLessonData,
  ): Promise<Map<number, string>> {
    const exerciseIdByNumber = new Map<number, string>();
    const hasNewExercises = Array.isArray(exercises) && exercises.length > 0;

    if (hasNewExercises) {
      for (const ex of exercises) {
        if (![1, 2, 3].includes(ex.exerciseNumber) || exerciseIdByNumber.has(ex.exerciseNumber)) continue;
        const createdEx = await tx.lessonExercise.create({
          data: {
            lessonId,
            exerciseNumber: ex.exerciseNumber,
            instruction: ex.instruction || `Exercise ${ex.exerciseNumber}`,
            content: safeJsonVal(ex.content, {}) as Prisma.InputJsonValue,
            createdAt: parseDate(ex.createdAt) || undefined,
            updatedAt: parseDate(ex.updatedAt) || undefined,
          },
        });
        exerciseIdByNumber.set(ex.exerciseNumber, createdEx.id);
      }
    }

    const legacyDefaults: Record<number, { instruction: string; content: Prisma.InputJsonValue }> = {
      1: {
        instruction: ld.exercise1?.instruction || 'Exercise 1',
        content: {
          type: ld.exercise1?.type,
          targetWords: ld.exercise1?.targetWords || [],
          sampleWords: ld.exercise1?.sampleWords,
          subjectPronouns: ld.exercise1?.subjectPronouns,
        },
      },
      2: {
        instruction: ld.exercise2?.instruction || 'Exercise 2',
        content: { sentencesToTranslate: ld.exercise2?.sentencesToTranslate || [] },
      },
      3: {
        instruction: ld.exercise3?.instruction || 'Exercise 3',
        content: { textToTranslate: ld.exercise3?.textToTranslate || '' },
      },
    };

    for (const num of [1, 2, 3]) {
      if (!exerciseIdByNumber.has(num)) {
        const def = legacyDefaults[num];
        const createdEx = await tx.lessonExercise.create({
          data: {
            lessonId,
            exerciseNumber: num,
            instruction: def.instruction,
            content: def.content,
          },
        });
        exerciseIdByNumber.set(num, createdEx.id);
      }
    }

    return exerciseIdByNumber;
  }

  private extractTargetWords(
    targetWords?: string[],
    words?: Array<{ word?: { targetLanguage: string }; targetLanguage?: string } | string>,
  ): string[] {
    if (Array.isArray(targetWords)) {
      return targetWords.filter((w): w is string => typeof w === 'string' && w.trim().length > 0);
    }
    if (Array.isArray(words)) {
      return words
        .map((w) => {
          if (typeof w === 'string') return w;
          if (w && typeof w === 'object') {
            return w.word?.targetLanguage || w.targetLanguage;
          }
          return undefined;
        })
        .filter((w): w is string => Boolean(w && w.trim().length > 0));
    }
    return [];
  }

  private async linkAttemptWords(
    tx: Prisma.TransactionClient,
    lessonAttemptId: string,
    targetWords: string[],
    resolveWord: (targetLang: string) => Promise<string | null>,
  ): Promise<void> {
    const linkedWordIds = new Set<string>();
    for (const kw of targetWords) {
      const wId = await resolveWord(kw);
      if (wId && !linkedWordIds.has(wId)) {
        linkedWordIds.add(wId);
        await tx.lessonAttemptWord.create({
          data: { lessonAttemptId, wordId: wId },
        });
      }
    }
  }

  private async createLessonAttempts(
    tx: Prisma.TransactionClient,
    lessonId: string,
    l: NonNullable<ImportPayload['lessons']>[number],
    exerciseIdByNumber: Map<number, string>,
    fb: LegacyFeedbackData | null,
    us: LegacyUserSubmissionData | null,
    lessonCreatedAt: Date | undefined,
    lessonUpdatedAt: Date | undefined,
    resolveWord: (targetLang: string) => Promise<string | null>,
  ): Promise<void> {
    const legacyTargetWords = this.extractTargetWords(l.targetWords, l.words);
    const legacyWordsCount = l.wordsCount ?? (l.isReview ? 0 : legacyTargetWords.length || 5);

    if (Array.isArray(l.attempts) && l.attempts.length > 0) {
      const anyAttemptHasWords = l.attempts.some(
        (a) => this.extractTargetWords(a.targetWords, a.words).length > 0,
      );
      const usedAttemptNumbers = new Set<number>();
      let nextAttemptNumber = 1;
      for (let i = 0; i < l.attempts.length; i++) {
        const att = l.attempts[i];
        const isFirstAttempt = i === 0;
        let attemptNumber =
          typeof att.attemptNumber === 'number' && att.attemptNumber >= 1
            ? att.attemptNumber
            : nextAttemptNumber;
        while (usedAttemptNumbers.has(attemptNumber)) {
          attemptNumber++;
        }
        usedAttemptNumbers.add(attemptNumber);
        nextAttemptNumber = attemptNumber + 1;

        const status = normalizeStatus(att.status);
        const attCreatedAt = parseDate(att.createdAt);
        const attUpdatedAt = parseDate(att.updatedAt);
        const completedAt =
          parseDate(att.completedAt) ||
          (status === LessonStatus.GRADED ? attUpdatedAt || attCreatedAt || new Date() : null);

        const ownTargetWords = this.extractTargetWords(att.targetWords, att.words);
        const attemptTargetWords =
          ownTargetWords.length > 0
            ? ownTargetWords
            : isFirstAttempt && !anyAttemptHasWords
              ? legacyTargetWords
              : [];
        const attemptWordsCount =
          typeof att.wordsCount === 'number'
            ? att.wordsCount
            : isFirstAttempt && typeof l.wordsCount === 'number'
              ? l.wordsCount
              : attemptTargetWords.length;

        const createdAttempt = await tx.lessonAttempt.create({
          data: {
            lessonId,
            attemptNumber,
            status,
            wordsCount: attemptWordsCount,
            submissionImage: att.submissionImage || null,
            overallScore: att.overallScore ?? null,
            generalFeedback: att.generalFeedback ?? null,
            handwrittenOcrText: att.handwrittenOcrText ?? null,
            completedAt,
            ...(attCreatedAt ? { createdAt: attCreatedAt } : {}),
            ...(attUpdatedAt ? { updatedAt: attUpdatedAt } : {}),
          },
        });

        await this.linkAttemptWords(tx, createdAttempt.id, attemptTargetWords, resolveWord);

        const seenExNums = new Set<number>();
        for (const exAtt of att.exerciseAttempts || []) {
          const lessonExerciseId = exerciseIdByNumber.get(exAtt.exerciseNumber);
          if (!lessonExerciseId || seenExNums.has(exAtt.exerciseNumber)) continue;
          seenExNums.add(exAtt.exerciseNumber);

          await tx.exerciseAttempt.create({
            data: {
              lessonAttemptId: createdAttempt.id,
              lessonExerciseId,
              exerciseNumber: exAtt.exerciseNumber,
              userSubmission: safeJsonVal(exAtt.userSubmission, Prisma.DbNull),
              score: exAtt.score ?? null,
              feedback: exAtt.feedback ?? null,
              corrections: safeJsonVal(exAtt.corrections, Prisma.DbNull),
              ...(parseDate(exAtt.createdAt) ? { createdAt: parseDate(exAtt.createdAt) } : {}),
              ...(parseDate(exAtt.updatedAt) ? { updatedAt: parseDate(exAtt.updatedAt) } : {}),
            },
          });
        }
      }
      return;
    }

    // Legacy fallback: create Attempt #1
    const status = normalizeStatus(l.status);
    const completedAt =
      status === LessonStatus.GRADED
        ? parseDate(l.completedAt) || lessonUpdatedAt || lessonCreatedAt || new Date()
        : null;

    const attempt1 = await tx.lessonAttempt.create({
      data: {
        lessonId,
        attemptNumber: 1,
        status,
        wordsCount: legacyWordsCount,
        submissionImage: l.submissionImage || null,
        overallScore: l.overallScore ?? fb?.overallScore ?? null,
        generalFeedback: l.generalFeedback ?? fb?.generalFeedback ?? null,
        handwrittenOcrText: l.handwrittenOcrText ?? fb?.handwrittenOcrText ?? null,
        completedAt,
        ...(lessonCreatedAt ? { createdAt: lessonCreatedAt } : {}),
        ...(lessonUpdatedAt ? { updatedAt: lessonUpdatedAt } : {}),
      },
    });

    await this.linkAttemptWords(tx, attempt1.id, legacyTargetWords, resolveWord);

    const legacyExercisesByNum = new Map<number, NonNullable<typeof l.exercises>[number]>();
    if (Array.isArray(l.exercises)) {
      for (const ex of l.exercises) {
        legacyExercisesByNum.set(ex.exerciseNumber, ex);
      }
    }

    const legacyFbByNum: Record<number, LegacyFeedbackData['exercise1'] | undefined> = {
      1: fb?.exercise1,
      2: fb?.exercise2,
      3: fb?.exercise3,
    };
    const legacySubByNum: Record<number, string | undefined> = {
      1: us?.ex1,
      2: us?.ex2,
      3: us?.ex3,
    };

    for (const num of [1, 2, 3]) {
      const lessonExerciseId = exerciseIdByNumber.get(num);
      if (!lessonExerciseId) continue;

      const legacyEx = legacyExercisesByNum.get(num);
      const legacyFb = legacyFbByNum[num];
      const legacySub = legacySubByNum[num];

      const userSubmission = legacyEx?.userSubmission !== undefined
        ? safeJsonVal(legacyEx.userSubmission, Prisma.DbNull)
        : legacySub
          ? ({ text: legacySub } as Prisma.InputJsonValue)
          : Prisma.DbNull;

      const corrections = legacyEx?.corrections !== undefined
        ? safeJsonVal(legacyEx.corrections, Prisma.DbNull)
        : safeJsonVal(legacyFb?.corrections, Prisma.DbNull);

      await tx.exerciseAttempt.create({
        data: {
          lessonAttemptId: attempt1.id,
          lessonExerciseId,
          exerciseNumber: num,
          userSubmission,
          score: legacyEx?.score ?? legacyFb?.score ?? null,
          feedback: legacyEx?.feedback ?? legacyFb?.feedback ?? null,
          corrections,
        },
      });
    }
  }

  async exportData(
    userId: string,
    include: { settings?: boolean; words?: boolean; rules?: boolean; lessons?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.prisma.$transaction(async (tx) => {
      const result: Record<string, unknown> = {};

      if (include.settings) {
        result.settings = await tx.setting.findMany({
          where: { userId, key: { not: SECRET_SETTING_KEY } },
          select: { key: true, value: true, updatedAt: true },
        });
      }

      if (include.words) {
        result.words = await tx.word.findMany({
          where: { userId },
          select: {
            targetLanguage: true,
            nativeLanguage: true,
            pronunciation: true,
            partOfSpeech: true,
            notes: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        });
      }

      if (include.rules) {
        result.rules = await tx.rule.findMany({
          where: { userId },
          select: {
            title: true,
            explanation: true,
            examples: true,
            exceptions: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        });
      }

      if (include.lessons) {
        const lessons = await tx.lesson.findMany({
          where: { userId },
          select: {
            title: true,
            date: true,
            isReview: true,
            rawPrompt: true,
            createdAt: true,
            updatedAt: true,
            rule: { select: { title: true } },
            exercises: {
              select: {
                exerciseNumber: true,
                instruction: true,
                content: true,
                createdAt: true,
                updatedAt: true,
              },
              orderBy: { exerciseNumber: 'asc' },
            },
            attempts: {
              select: {
                attemptNumber: true,
                status: true,
                wordsCount: true,
                submissionImage: true,
                overallScore: true,
                generalFeedback: true,
                handwrittenOcrText: true,
                completedAt: true,
                createdAt: true,
                updatedAt: true,
                words: { select: { word: { select: { targetLanguage: true } } } },
                exerciseAttempts: {
                  select: {
                    exerciseNumber: true,
                    userSubmission: true,
                    score: true,
                    feedback: true,
                    corrections: true,
                    createdAt: true,
                    updatedAt: true,
                  },
                  orderBy: { exerciseNumber: 'asc' },
                },
              },
              orderBy: { attemptNumber: 'asc' },
            },
          },
          orderBy: { date: 'asc' },
        });

        result.lessons = lessons.map((l) => ({
          title: l.title,
          date: l.date,
          isReview: l.isReview,
          rawPrompt: l.rawPrompt,
          createdAt: l.createdAt,
          updatedAt: l.updatedAt,
          ruleTitle: l.rule?.title ?? null,
          exercises: l.exercises,
          attempts: l.attempts.map((att) => ({
            attemptNumber: att.attemptNumber,
            status: att.status,
            wordsCount: att.wordsCount,
            targetWords: att.words.map((w) => w.word.targetLanguage),
            submissionImage: att.submissionImage,
            overallScore: att.overallScore,
            generalFeedback: att.generalFeedback,
            handwrittenOcrText: att.handwrittenOcrText,
            completedAt: att.completedAt,
            createdAt: att.createdAt,
            updatedAt: att.updatedAt,
            exerciseAttempts: att.exerciseAttempts,
          })),
        }));
      }

      return result;
    });
  }

  async resetData(
    userId: string,
    options: ResetDataDto,
  ): Promise<{ success: boolean; message: string; resetItems: string[] }> {
    const resetItems: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      if (options.lessons) {
        await tx.lessonAttemptWord.deleteMany({
          where: { lessonAttempt: { lesson: { userId } } },
        });
        await tx.lesson.deleteMany({ where: { userId } });
        await tx.lessonProposal.deleteMany({ where: { userId } });
        resetItems.push('lessons');
      }

      if (options.words) {
        await tx.lessonAttemptWord.deleteMany({ where: { word: { userId } } });
        await tx.word.deleteMany({ where: { userId } });
        resetItems.push('words');
      }

      if (options.rules) {
        await tx.lesson.updateMany({ where: { userId }, data: { ruleId: null } });
        await tx.rule.deleteMany({ where: { userId } });
        resetItems.push('rules');
      }

      if (options.settings) {
        await tx.setting.deleteMany({ where: { userId } });
        resetItems.push('settings');
      }
    });

    const formattedNames = resetItems.map((item) => item.charAt(0).toUpperCase() + item.slice(1));
    return {
      success: true,
      message:
        resetItems.length > 0
          ? `Successfully reset ${formattedNames.join(', ')}.`
          : 'No data selected to reset.',
      resetItems,
    };
  }
}
