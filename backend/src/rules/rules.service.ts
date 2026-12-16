import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRuleDto, UpdateRuleDto } from './dto/rule.dto';

@Injectable()
export class RulesService {
  constructor(private readonly prisma: PrismaService) {}

  async getAllRules(userId: string) {
    return this.prisma.rule.findMany({
      where: { userId },
      include: {
        _count: {
          select: { lessons: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async searchRules(userId: string, query: string) {
    const trimmed = query.trim();
    return this.prisma.rule.findMany({
      where: {
        userId,
        OR: [
          { title: { contains: trimmed } },
          { explanation: { contains: trimmed } },
        ],
      },
      include: {
        _count: {
          select: { lessons: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRule(userId: string, data: CreateRuleDto) {
    return this.prisma.rule.create({
      data: {
        title: data.title,
        explanation: data.explanation,
        examples: data.examples,
        exceptions: data.exceptions || null,
        userId,
      },
    });
  }

  async updateRule(userId: string, id: string, data: UpdateRuleDto) {
    const existing = await this.prisma.rule.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException(`Rule with ID '${id}' not found`);
    }

    return this.prisma.rule.update({
      where: { id },
      data: {
        ...(data.title ? { title: data.title } : {}),
        ...(data.explanation ? { explanation: data.explanation } : {}),
        ...(data.examples !== undefined ? { examples: data.examples } : {}),
        ...(data.exceptions !== undefined ? { exceptions: data.exceptions || null } : {}),
      },
    });
  }

  async deleteRule(
    userId: string,
    id: string,
    options?: {
      deleteAssociatedLessons?: boolean;
      deleteAssociatedWords?: boolean;
    },
  ) {
    const deleteAssociatedLessons = options?.deleteAssociatedLessons ?? false;
    const deleteAssociatedWords = options?.deleteAssociatedWords ?? false;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.rule.findFirst({
        where: { id, userId },
      });
      if (!existing) {
        throw new NotFoundException(`Rule with ID '${id}' not found`);
      }

      if (deleteAssociatedLessons || deleteAssociatedWords) {
        const associatedLessons = await tx.lesson.findMany({
          where: { ruleId: id, userId },
          select: { id: true },
        });
        const lessonIds = associatedLessons.map((l) => l.id);

        if (lessonIds.length > 0) {
          const associatedWordIds = deleteAssociatedWords
            ? Array.from(
                new Set(
                  (
                    await tx.lessonAttemptWord.findMany({
                      where: { lessonAttempt: { lessonId: { in: lessonIds } } },
                      select: { wordId: true },
                    })
                  ).map((law) => law.wordId),
                ),
              )
            : [];

          if (deleteAssociatedLessons) {
            await tx.lessonAttemptWord.deleteMany({
              where: { lessonAttempt: { lessonId: { in: lessonIds } } },
            });
            await tx.exerciseAttempt.deleteMany({
              where: { lessonAttempt: { lessonId: { in: lessonIds } } },
            });
            await tx.lessonAttempt.deleteMany({
              where: { lessonId: { in: lessonIds } },
            });
            await tx.lessonExercise.deleteMany({
              where: { lessonId: { in: lessonIds } },
            });
            await tx.lesson.deleteMany({
              where: { id: { in: lessonIds }, userId },
            });
          }

          if (deleteAssociatedWords && associatedWordIds.length > 0) {
            await tx.word.deleteMany({
              where: {
                id: { in: associatedWordIds },
                userId,
                lessonAttempts: {
                  none: {
                    lessonAttempt: {
                      lessonId: { notIn: lessonIds },
                    },
                  },
                },
              },
            });
          }
        }
      }

      return tx.rule.delete({ where: { id } });
    });
  }
}
