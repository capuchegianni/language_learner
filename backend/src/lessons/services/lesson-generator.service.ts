import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ActionType,
  LessonStatus,
  Prisma,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AiService,
  GeneratedExercisesPayload,
  GeneratedRulePayload,
  RuleExample,
  RuleReviewGenerationContext,
  StructuredCorrection,
} from '../../ai/ai.service';
import { AiPromptGuardException } from '../../ai/exceptions/ai-prompt-guard.exception';
import { UsageService } from '../../usage/usage.service';
import { GuardModerationService } from '../../moderation/guard-moderation.service';
import { GenerateLessonDto } from '../dto/lesson.dto';

function parseRuleExamples(raw: string): RuleExample[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RuleExample[]) : [];
  } catch {
    return [];
  }
}

function parseJsonRecord(val: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  if (typeof val === 'string') {
    try {
      const parsed: unknown = JSON.parse(val);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parseCorrections(val: Prisma.JsonValue | null | undefined): StructuredCorrection[] {
  if (Array.isArray(val)) {
    return val as unknown as StructuredCorrection[];
  }
  if (typeof val === 'string') {
    try {
      const parsed: unknown = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as StructuredCorrection[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

@Injectable()
export class LessonGeneratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly usageService: UsageService,
    private readonly guardModerationService: GuardModerationService,
  ) {}

  async generateLesson(userId: string, dto: GenerateLessonDto) {
    const rule = await this.prisma.rule.findFirst({
      where: { id: dto.ruleId, userId },
    });
    if (!rule) {
      throw new NotFoundException(`Rule with ID '${dto.ruleId}' not found`);
    }

    const isReview = !!dto.isReview;
    const wordsCount = isReview ? 0 : (dto.wordsCount ?? 5);

    await this.usageService.checkLimit(userId, ActionType.LESSON_GENERATION);

    const ruleExamples = parseRuleExamples(rule.examples);
    let content: GeneratedExercisesPayload;

    try {
      if (isReview) {
        const context = await this.buildRuleReviewContext(userId, rule, ruleExamples);
        content = await this.aiService.generateRuleReviewLesson(userId, context);
      } else {
        const knownWords = await this.prisma.word.findMany({
          where: { userId },
          select: { targetLanguage: true },
        });
        const knownWordsList = knownWords.map((w) => w.targetLanguage);
        const rulePayload: GeneratedRulePayload = {
          title: rule.title,
          explanation: rule.explanation,
          examples: ruleExamples,
          exceptions: rule.exceptions ?? undefined,
        };
        content = await this.aiService.generateInitialLesson(
          userId,
          rulePayload,
          wordsCount,
          knownWordsList,
        );
      }
    } catch (err: unknown) {
      if (err instanceof AiPromptGuardException) {
        await this.guardModerationService.recordGuardError(userId);
      }
      throw err;
    }

    await this.usageService.incrementUsage(userId, ActionType.LESSON_GENERATION);

    return this.prisma.$transaction(async (tx) => {
      const wordEntities: Array<{ id: string }> = [];
      if (!isReview) {
        const seenTargets = new Set<string>();
        for (const nw of content.newWords || []) {
          const target = nw.targetLanguage?.trim();
          if (!target || seenTargets.has(target)) continue;
          seenTargets.add(target);

          let word = await tx.word.findUnique({
            where: { userId_targetLanguage: { userId, targetLanguage: target } },
          });
          if (!word) {
            word = await tx.word.create({
              data: {
                targetLanguage: target,
                nativeLanguage: nw.nativeLanguage || '',
                pronunciation: nw.pronunciation || null,
                partOfSpeech: nw.partOfSpeech || null,
                userId,
              },
            });
          }
          wordEntities.push({ id: word.id });
        }
      }

      return tx.lesson.create({
        data: {
          title: isReview ? `Review: ${rule.title}` : `Lesson: ${rule.title}`,
          ruleId: rule.id,
          isReview,
          rawPrompt: content.rawPrompt,
          userId,
          exercises: {
            create: [
              {
                exerciseNumber: 1,
                instruction: content.exercise1?.instruction || 'Exercise 1',
                content: {
                  type: content.exercise1?.type,
                  targetWords: content.exercise1?.targetWords || [],
                  sampleWords: content.exercise1?.sampleWords,
                  subjectPronouns: content.exercise1?.subjectPronouns,
                },
              },
              {
                exerciseNumber: 2,
                instruction: content.exercise2?.instruction || 'Exercise 2',
                content: {
                  sentencesToTranslate: content.exercise2?.sentencesToTranslate || [],
                },
              },
              {
                exerciseNumber: 3,
                instruction: content.exercise3?.instruction || 'Exercise 3',
                content: {
                  textToTranslate: content.exercise3?.textToTranslate || '',
                },
              },
            ],
          },
          attempts: {
            create: [
              {
                attemptNumber: 1,
                status: LessonStatus.GENERATED,
                wordsCount,
                words: {
                  create: wordEntities.map((w) => ({ wordId: w.id })),
                },
              },
            ],
          },
        },
        omit: { rawPrompt: true },
        include: {
          rule: {
            include: {
              _count: { select: { lessons: true } },
            },
          },
          exercises: { orderBy: { exerciseNumber: 'asc' } },
          attempts: {
            orderBy: { attemptNumber: 'asc' },
            include: {
              words: { include: { word: true } },
              exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } },
            },
          },
        },
      });
    });
  }

  private async buildRuleReviewContext(
    userId: string,
    rule: { id: string; title: string; explanation: string; exceptions: string | null },
    ruleExamples: RuleExample[],
  ): Promise<RuleReviewGenerationContext> {
    const [knownWords, recentLessons] = await Promise.all([
      this.prisma.word.findMany({
        where: { userId },
        select: { targetLanguage: true, nativeLanguage: true },
      }),
      this.prisma.lesson.findMany({
        where: { userId, ruleId: rule.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          exercises: { orderBy: { exerciseNumber: 'asc' } },
          attempts: {
            where: { status: LessonStatus.GRADED },
            orderBy: { completedAt: 'desc' },
            take: 3,
            include: { exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } } },
          },
        },
      }),
    ]);

    const recentLessonExercises: RuleReviewGenerationContext['recentLessonExercises'] = [];
    const mistakeSet = new Set<string>();

    for (const lesson of recentLessons) {
      const ex1 = lesson.exercises.find((e) => e.exerciseNumber === 1);
      const ex2 = lesson.exercises.find((e) => e.exerciseNumber === 2);
      const ex3 = lesson.exercises.find((e) => e.exerciseNumber === 3);

      const ex1Content = parseJsonRecord(ex1?.content);
      const ex2Content = parseJsonRecord(ex2?.content);
      const ex3Content = parseJsonRecord(ex3?.content);

      const targetWords = Array.isArray(ex1Content.targetWords)
        ? ex1Content.targetWords.filter((w): w is string => typeof w === 'string')
        : [];
      const ex2Sentences = Array.isArray(ex2Content.sentencesToTranslate)
        ? ex2Content.sentencesToTranslate.filter((s): s is string => typeof s === 'string')
        : undefined;
      const ex3Text =
        typeof ex3Content.textToTranslate === 'string'
          ? ex3Content.textToTranslate
          : undefined;

      recentLessonExercises.push({
        lessonDate: lesson.date,
        exercise1Summary:
          targetWords.length > 0
            ? `Target words: ${targetWords.join(', ')}`
            : ex1?.instruction,
        exercise2Sentences: ex2Sentences,
        exercise3Text: ex3Text,
      });

      for (const att of lesson.attempts) {
        for (const exAtt of att.exerciseAttempts) {
          for (const corr of parseCorrections(exAtt.corrections)) {
            const label = `[${corr.errorType}] "${corr.original}" -> "${corr.expected}" (${corr.explanation})`;
            if (mistakeSet.size < 15) {
              mistakeSet.add(label);
            }
          }
        }
      }
    }

    return {
      rule: {
        title: rule.title,
        explanation: rule.explanation,
        examples: ruleExamples,
        exceptions: rule.exceptions,
      },
      knownWords,
      recentLessonExercises,
      pastMistakePatterns: Array.from(mistakeSet),
    };
  }
}
