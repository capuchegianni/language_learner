import { Module } from '@nestjs/common';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';
import { RuleProposalsService } from './services/rule-proposals.service';
import { RuleGeneratorService } from './services/rule-generator.service';
import { AiModule } from '../ai/ai.module';
import { UsageModule } from '../usage/usage.module';
import { ModerationModule } from '../moderation/moderation.module';

@Module({
  imports: [AiModule, UsageModule, ModerationModule],
  controllers: [RulesController],
  providers: [RulesService, RuleProposalsService, RuleGeneratorService],
  exports: [RulesService, RuleProposalsService, RuleGeneratorService],
})
export class RulesModule {}
