import { Injectable, NotFoundException } from '@nestjs/common';
import { LessonStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LessonQueryDto } from '../dto/lesson.dto';

const lessonInclude = {
  rule: {
    include: {
      _count: { select: { lessons: true } },
    },
  },
  exercises: { orderBy: { exerciseNumber: 'asc' as const } },
  attempts: {
    orderBy: { attemptNumber: 'asc' as const },
    include: {
      words: { include: { word: true } },
      exerciseAttempts: { orderBy: { exerciseNumber: 'asc' as const } },
    },
  },
};

@Injectable()
export class LessonQueriesService {
  constructor(private readonly prisma: PrismaService) {}

  async getLessons(userId: string, options?: LessonQueryDto) {
    const where: Prisma.LessonWhereInput = { userId };
    if (options?.status) {
      where.attempts = { some: { status: options.status } };
    }
    if (options?.q) {
      const q = options.q.trim();
      if (q) {
        where.OR = [
          { title: { contains: q } },
          { rule: { title: { contains: q } } },
        ];
      }
    }

    return this.prisma.lesson.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      omit: { rawPrompt: true },
      include: lessonInclude,
    });
  }

  async getLessonById(userId: string, id: string) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id, userId },
      omit: { rawPrompt: true },
      include: lessonInclude,
    });
    if (!lesson) {
      throw new NotFoundException(`Lesson with ID '${id}' not found`);
    }
    return lesson;
  }

  async deleteLesson(
    userId: string,
    id: string,
    deleteAssociatedWords = false,
    deleteAssociatedRule = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.lesson.findFirst({
        where: { id, userId },
      });
      if (!existing) {
        throw new NotFoundException(`Lesson with ID '${id}' not found`);
      }

      const associatedWordIds = deleteAssociatedWords
        ? Array.from(
            new Set(
              (
                await tx.lessonAttemptWord.findMany({
                  where: { lessonAttempt: { lessonId: id } },
                  select: { wordId: true },
                })
              ).map((law) => law.wordId),
            ),
          )
        : [];

      await tx.lessonAttemptWord.deleteMany({
        where: { lessonAttempt: { lessonId: id } },
      });
      await tx.exerciseAttempt.deleteMany({
        where: { lessonAttempt: { lessonId: id } },
      });
      await tx.lessonAttempt.deleteMany({
        where: { lessonId: id },
      });
      await tx.lessonExercise.deleteMany({
        where: { lessonId: id },
      });

      const deletedLesson = await tx.lesson.delete({
        where: { id },
        omit: { rawPrompt: true },
      });

      if (deleteAssociatedWords && associatedWordIds.length > 0) {
        await tx.word.deleteMany({
          where: {
            id: { in: associatedWordIds },
            userId,
            lessonAttempts: { none: {} },
          },
        });
      }

      if (deleteAssociatedRule && existing.ruleId) {
        await tx.rule.deleteMany({
          where: {
            id: existing.ruleId,
            userId,
            lessons: { none: {} },
          },
        });
      }

      return deletedLesson;
    });
  }

  async getDashboardStats(userId: string) {
    const totalWords = await this.prisma.word.count({ where: { userId } });
    const totalRules = await this.prisma.rule.count({ where: { userId } });

    const recentLessons = await this.prisma.lesson.findMany({
      where: { userId },
      take: 3,
      orderBy: { createdAt: 'desc' },
      omit: { rawPrompt: true },
      include: lessonInclude,
    });

    const completedLessons = await this.prisma.lesson.count({
      where: {
        userId,
        attempts: { some: { status: LessonStatus.GRADED } },
      },
    });

    const avgAgg = await this.prisma.exerciseAttempt.aggregate({
      where: {
        score: { not: null },
        lessonAttempt: {
          status: LessonStatus.GRADED,
          lesson: { userId },
        },
      },
      _avg: {
        score: true,
      },
    });

    const avgScore =
      avgAgg._avg.score !== null && avgAgg._avg.score !== undefined
        ? Math.round(avgAgg._avg.score)
        : 0;

    return {
      totalWords,
      totalRules,
      completedLessons,
      averageScore: avgScore,
      recentLessons,
    };
  }
}
