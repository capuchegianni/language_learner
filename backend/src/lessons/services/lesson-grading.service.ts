import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActionType, LessonStatus, Prisma, User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AiService,
  ExerciseGrading,
  GradingHistoryContext,
  PastAttemptSummary,
  StructuredCorrection,
  UserSubmission,
} from '../../ai/ai.service';
import { UsageService } from '../../usage/usage.service';
import { SubmitLessonDto } from '../dto/lesson.dto';

function parseCorrections(val: Prisma.JsonValue | null | undefined): StructuredCorrection[] {
  if (Array.isArray(val)) return val as unknown as StructuredCorrection[];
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

function toPastAttemptSummary(att: {
  attemptNumber: number;
  completedAt: Date | null;
  overallScore: number | null;
  generalFeedback: string | null;
  lesson?: { title: string | null } | null;
  exerciseAttempts: Array<{
    exerciseNumber: number;
    score: number | null;
    feedback: string | null;
    corrections: Prisma.JsonValue | null;
  }>;
}): PastAttemptSummary {
  return {
    attemptNumber: att.attemptNumber,
    lessonTitle: att.lesson?.title ?? null,
    completedAt: att.completedAt,
    overallScore: att.overallScore ?? 0,
    generalFeedback: att.generalFeedback,
    exercises: att.exerciseAttempts.map((ex) => ({
      exerciseNumber: ex.exerciseNumber,
      score: ex.score,
      feedback: ex.feedback,
      corrections: parseCorrections(ex.corrections),
    })),
  };
}

@Injectable()
export class LessonGradingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly usageService: UsageService,
  ) {}

  async submitAttempt(
    user: User | string,
    lessonId: string,
    attemptNumber: number,
    dto: SubmitLessonDto,
    imagePaths?: string[],
  ) {
    const userId = typeof user === 'string' ? user : user.id;

    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, userId },
      omit: { rawPrompt: true },
      include: {
        rule: true,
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
    if (!lesson) {
      throw new NotFoundException(`Lesson with ID '${lessonId}' not found`);
    }

    const attempt = lesson.attempts.find((a) => a.attemptNumber === attemptNumber);
    if (!attempt) {
      throw new NotFoundException(`Attempt #${attemptNumber} for lesson '${lessonId}' not found`);
    }
    if (attempt.status === LessonStatus.GRADED) {
      throw new BadRequestException(`Attempt #${attemptNumber} has already been graded.`);
    }

    const userSubmissions = new Map<number, UserSubmission>();
    if (Array.isArray(dto.exercises)) {
      for (const item of dto.exercises) {
        if (item && item.submission !== undefined && item.submission !== null) {
          userSubmissions.set(item.exerciseNumber, item.submission);
        }
      }
    }

    const exercisesToGrade =
      lesson.exercises.length > 0
        ? lesson.exercises
        : [1, 2, 3].map((num) => ({
            id: '',
            lessonId,
            exerciseNumber: num,
            instruction: `Exercise ${num}`,
            content: {},
            createdAt: new Date(),
            updatedAt: new Date(),
          }));

    await this.usageService.checkLimit(user, ActionType.LESSON_CORRECTION);

    const historyContext = await this.buildHistoryContext(userId, lesson, attemptNumber);
    const grading = await this.aiService.gradeSubmission(
      user,
      lesson,
      attempt,
      exercisesToGrade,
      userSubmissions,
      imagePaths,
      historyContext,
    );

    return this.prisma.$transaction(async (tx) => {
      const overallScore =
        grading.overallScore !== undefined && grading.overallScore !== null
          ? Number(grading.overallScore)
          : null;

      const claimed = await tx.lessonAttempt.updateMany({
        where: { id: attempt.id, status: { not: LessonStatus.GRADED } },
        data: {
          status: LessonStatus.GRADED,
          overallScore,
          generalFeedback: grading.generalFeedback || null,
          handwrittenOcrText: grading.handwrittenOcrText || null,
          submissionImage: imagePaths?.[0] || attempt.submissionImage || null,
          completedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('This attempt has already been graded.');
      }

      await this.usageService.incrementUsage(user, ActionType.LESSON_CORRECTION, tx);

      const fallbackExercises: Array<{
        exerciseNumber: number;
        instruction: string;
        content: Prisma.InputJsonValue;
      }> = [
        { exerciseNumber: 1, instruction: 'Exercise 1', content: {} },
        { exerciseNumber: 2, instruction: 'Exercise 2', content: {} },
        { exerciseNumber: 3, instruction: 'Exercise 3', content: {} },
      ];
      const exerciseList = lesson.exercises.length > 0 ? lesson.exercises : fallbackExercises;

      for (const ex of exerciseList) {
        const savedExercise = await tx.lessonExercise.upsert({
          where: { lessonId_exerciseNumber: { lessonId, exerciseNumber: ex.exerciseNumber } },
          update: {},
          create: {
            lessonId,
            exerciseNumber: ex.exerciseNumber,
            instruction: ex.instruction,
            content: (ex.content ?? {}) as Prisma.InputJsonValue,
          },
        });

        const sub = userSubmissions.get(ex.exerciseNumber);
        const exerciseKey = `exercise${ex.exerciseNumber}` as 'exercise1' | 'exercise2' | 'exercise3';
        const evalResult = grading[exerciseKey] as ExerciseGrading | undefined;
        const score =
          evalResult?.score !== undefined && evalResult?.score !== null
            ? Number(evalResult.score)
            : null;
        const userSubmissionJson: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput =
          sub ? (sub as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
        const correctionsJson: Prisma.InputJsonValue =
          (evalResult?.corrections ?? []) as unknown as Prisma.InputJsonValue;

        await tx.exerciseAttempt.upsert({
          where: {
            lessonAttemptId_exerciseNumber: {
              lessonAttemptId: attempt.id,
              exerciseNumber: ex.exerciseNumber,
            },
          },
          update: {
            lessonExerciseId: savedExercise.id,
            userSubmission: userSubmissionJson,
            score,
            feedback: evalResult?.feedback ?? null,
            corrections: correctionsJson,
          },
          create: {
            lessonAttemptId: attempt.id,
            lessonExerciseId: savedExercise.id,
            exerciseNumber: ex.exerciseNumber,
            userSubmission: userSubmissionJson,
            score,
            feedback: evalResult?.feedback ?? null,
            corrections: correctionsJson,
          },
        });
      }

      return tx.lesson.findUniqueOrThrow({
        where: { id: lessonId },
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

  private async buildHistoryContext(
    userId: string,
    lesson: {
      id: string;
      isReview: boolean;
      ruleId: string | null;
      attempts: Array<{
        attemptNumber: number;
        status: LessonStatus;
        completedAt: Date | null;
        overallScore: number | null;
        generalFeedback: string | null;
        exerciseAttempts: Array<{
          exerciseNumber: number;
          score: number | null;
          feedback: string | null;
          corrections: Prisma.JsonValue | null;
        }>;
      }>;
    },
    attemptNumber: number,
  ): Promise<GradingHistoryContext> {
    const previousLessonAttempts =
      attemptNumber > 1
        ? lesson.attempts
            .filter((a) => a.status === LessonStatus.GRADED && a.attemptNumber < attemptNumber)
            .slice(-3)
            .map((a) => toPastAttemptSummary(a))
        : [];

    let previousRuleAttempts: PastAttemptSummary[] = [];
    if (lesson.isReview && lesson.ruleId) {
      const ruleAttempts = await this.prisma.lessonAttempt.findMany({
        where: {
          status: LessonStatus.GRADED,
          lesson: { userId, ruleId: lesson.ruleId, id: { not: lesson.id } },
        },
        orderBy: { completedAt: 'desc' },
        take: 3,
        include: {
          lesson: { select: { title: true } },
          exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } },
        },
      });
      previousRuleAttempts = ruleAttempts.map((a) => toPastAttemptSummary(a));
    }

    return {
      attemptNumber,
      isRuleReview: lesson.isReview,
      previousLessonAttempts,
      previousRuleAttempts,
    };
  }
}
