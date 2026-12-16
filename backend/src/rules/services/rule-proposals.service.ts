import { Injectable } from '@nestjs/common';
import { ActionType } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiService } from '../../ai/ai.service';
import { UsageService } from '../../usage/usage.service';

@Injectable()
export class RuleProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly usageService: UsageService,
  ) {}

  async getRuleProposals(userId: string, options?: { forceRefresh?: boolean }) {
    const forceRefresh = !!options?.forceRefresh;
    const { targetLanguage } = await this.aiService.getUserLanguages(userId);

    const knownRules = await this.prisma.rule.findMany({
      where: { userId },
      select: { title: true },
    });
    const knownRuleTitles = knownRules.map((r) => r.title);

    if (forceRefresh) {
      await this.prisma.lessonProposal.deleteMany({ where: { userId } });
    }

    let existingProposals = await this.prisma.lessonProposal.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    // If target language changed, reset proposals for this user
    if (existingProposals.some((p) => p.targetLanguage && p.targetLanguage !== targetLanguage)) {
      await this.prisma.lessonProposal.deleteMany({ where: { userId } });
      existingProposals = [];
    }

    const missingCount = Math.max(0, 3 - existingProposals.length);

    if (missingCount > 0) {
      await this.usageService.checkLimit(userId, ActionType.RULE_PROPOSAL);
      const excludeTitles = existingProposals.map((p) => p.title);
      const generated = await this.aiService.proposeRules(
        userId,
        knownRuleTitles,
        missingCount,
        excludeTitles,
      );
      await this.usageService.incrementUsage(userId, ActionType.RULE_PROPOSAL);

      for (const p of generated) {
        const trimmedTitle = p.title?.trim() || '';
        const title = trimmedTitle.length > 150 ? trimmedTitle.slice(0, 150) : trimmedTitle;
        const created = await this.prisma.lessonProposal.create({
          data: {
            userId,
            title,
            explanation: p.briefExplanation || '',
            category: p.category || 'Grammar',
            difficulty: p.difficulty || 'Beginner',
            targetLanguage,
          },
        });
        existingProposals.push(created);
      }
    }

    return {
      proposedNewRules: existingProposals.map((p) => ({
        id: p.id,
        title: p.title,
        explanation: p.explanation,
        briefExplanation: p.explanation,
        category: p.category || 'Grammar',
        difficulty: p.difficulty || 'Beginner',
      })),
      totalKnownWords: await this.prisma.word.count({ where: { userId } }),
      totalKnownRules: knownRuleTitles.length,
    };
  }

  async replaceProposal(userId: string, index: number) {
    const { targetLanguage } = await this.aiService.getUserLanguages(userId);
    const knownRules = await this.prisma.rule.findMany({
      where: { userId },
      select: { title: true },
    });
    const knownRuleTitles = knownRules.map((r) => r.title);

    let activeProposals = await this.prisma.lessonProposal.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    if (activeProposals.some((p) => p.targetLanguage && p.targetLanguage !== targetLanguage)) {
      await this.prisma.lessonProposal.deleteMany({ where: { userId } });
      activeProposals = [];
    }

    const targetProposal =
      index >= 0 && index < activeProposals.length ? activeProposals[index] : undefined;
    const excludeTitles = activeProposals.map((p) => p.title);

    await this.usageService.checkLimit(userId, ActionType.RULE_PROPOSAL);
    const newRules = await this.aiService.proposeRules(
      userId,
      knownRuleTitles,
      1,
      excludeTitles,
    );
    await this.usageService.incrementUsage(userId, ActionType.RULE_PROPOSAL);

    if (newRules.length > 0) {
      const p = newRules[0];
      const trimmedTitle = p.title?.trim() || '';
      const title = trimmedTitle.length > 150 ? trimmedTitle.slice(0, 150) : trimmedTitle;
      if (targetProposal) {
        const updated = await this.prisma.lessonProposal.update({
          where: { id: targetProposal.id },
          data: {
            title,
            explanation: p.briefExplanation || '',
            category: p.category || 'Grammar',
            difficulty: p.difficulty || 'Beginner',
            targetLanguage,
          },
        });
        activeProposals[index] = updated;
      } else {
        const created = await this.prisma.lessonProposal.create({
          data: {
            userId,
            title,
            explanation: p.briefExplanation || '',
            category: p.category || 'Grammar',
            difficulty: p.difficulty || 'Beginner',
            targetLanguage,
          },
        });
        activeProposals.push(created);
      }
    }

    return {
      proposedNewRules: activeProposals.map((p) => ({
        id: p.id,
        title: p.title,
        explanation: p.explanation,
        briefExplanation: p.explanation,
        category: p.category || 'Grammar',
        difficulty: p.difficulty || 'Beginner',
      })),
      totalKnownWords: await this.prisma.word.count({ where: { userId } }),
      totalKnownRules: knownRuleTitles.length,
    };
  }
}
