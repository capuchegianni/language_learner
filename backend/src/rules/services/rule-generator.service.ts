import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ActionType, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiService, GeneratedRulePayload } from '../../ai/ai.service';
import { AiPromptGuardException } from '../../ai/exceptions/ai-prompt-guard.exception';
import { UsageService } from '../../usage/usage.service';
import { GuardModerationService } from '../../moderation/guard-moderation.service';

@Injectable()
export class RuleGeneratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly usageService: UsageService,
    private readonly guardModerationService: GuardModerationService,
  ) {}

  async generateRule(userId: string, rawTitle: string) {
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
    if (!title || title.length > 150 || !/[\p{L}\p{N}]/u.test(title)) {
      throw new BadRequestException(
        'Rule title must contain at least one letter or number and not exceed 150 characters',
      );
    }

    const existing = await this.prisma.rule.findUnique({
      where: { userId_title: { userId, title } },
    });
    if (existing) {
      await this.prisma.lessonProposal.deleteMany({ where: { userId, title } });
      return existing;
    }

    await this.usageService.checkLimit(userId, ActionType.LESSON_GENERATION);

    const dailySummary = await this.usageService.getDailyUsageSummary(userId);
    const limit = dailySummary.usage[ActionType.LESSON_GENERATION].limit;
    if (!dailySummary.isCustom && limit !== null) {
      const now = new Date();
      const startOfUtcDay = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
      );
      const unusedRulesToday = await this.prisma.rule.count({
        where: {
          userId,
          createdAt: { gte: startOfUtcDay },
          lessons: { none: {} },
        },
      });
      if (unusedRulesToday >= limit) {
        throw new ForbiddenException(
          `Daily unused rule limit reached (${unusedRulesToday}/${limit}). Please generate a lesson for an existing rule or wait until midnight UTC.`,
        );
      }
    }

    const knownRules = await this.prisma.rule.findMany({
      where: { userId },
      select: { title: true },
    });
    const knownRulesList = knownRules.map((r) => r.title);

    let generated: GeneratedRulePayload;
    try {
      generated = await this.aiService.generateRule(userId, title, knownRulesList);
    } catch (err: unknown) {
      if (err instanceof AiPromptGuardException) {
        await this.guardModerationService.recordGuardError(userId);
      }
      throw err;
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.lessonProposal.deleteMany({
          where: { userId, title },
        });
        return tx.rule.create({
          data: {
            title,
            explanation: generated.explanation,
            examples: JSON.stringify(generated.examples || []),
            exceptions: generated.exceptions || null,
            userId,
          },
        });
      });
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        await this.prisma.lessonProposal.deleteMany({
          where: { userId, title },
        });
        const raceExisting = await this.prisma.rule.findUnique({
          where: { userId_title: { userId, title } },
        });
        if (raceExisting) {
          return raceExisting;
        }
        throw new ConflictException(`Rule '${title}' already exists`);
      }
      throw err;
    }
  }
}
