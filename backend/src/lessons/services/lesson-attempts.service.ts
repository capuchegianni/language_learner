import { Injectable, NotFoundException } from '@nestjs/common';
import { LessonStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class LessonAttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  async startOrResumeAttempt(userId: string, lessonId: string) {
    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findFirst({
        where: { id: lessonId, userId },
        include: {
          attempts: {
            orderBy: { attemptNumber: 'asc' },
            include: {
              exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } },
            },
          },
        },
      });

      if (!lesson) {
        throw new NotFoundException(`Lesson with ID '${lessonId}' not found`);
      }

      const openAttempt = lesson.attempts.find(
        (a) => a.status === LessonStatus.GENERATED || a.status === LessonStatus.SUBMITTED,
      );
      if (openAttempt) {
        return openAttempt;
      }

      const maxAttemptNumber = lesson.attempts.reduce(
        (max, a) => Math.max(max, a.attemptNumber),
        0,
      );

      return tx.lessonAttempt.create({
        data: {
          lessonId,
          attemptNumber: maxAttemptNumber + 1,
          status: LessonStatus.GENERATED,
        },
        include: {
          exerciseAttempts: { orderBy: { exerciseNumber: 'asc' } },
        },
      });
    });
  }

  async deleteAttempt(userId: string, lessonId: string, attemptNumber: number) {
    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findFirst({
        where: { id: lessonId, userId },
        include: {
          attempts: {
            select: { id: true, attemptNumber: true },
          },
        },
      });

      if (!lesson) {
        throw new NotFoundException(`Lesson with ID '${lessonId}' not found`);
      }

      const target = lesson.attempts.find((a) => a.attemptNumber === attemptNumber);
      if (!target) {
        throw new NotFoundException(
          `Attempt #${attemptNumber} for lesson '${lessonId}' not found`,
        );
      }

      if (lesson.attempts.length <= 1) {
        await tx.lesson.delete({ where: { id: lessonId } });
        return {
          deletedLesson: true,
          deletedAttemptNumber: attemptNumber,
          lessonId,
        };
      }

      await tx.lessonAttempt.delete({ where: { id: target.id } });
      return {
        deletedLesson: false,
        deletedAttemptNumber: attemptNumber,
        lessonId,
      };
    });
  }
}
