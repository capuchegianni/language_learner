import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { RulesService } from './rules.service';
import { RuleProposalsService } from './services/rule-proposals.service';
import { RuleGeneratorService } from './services/rule-generator.service';
import { AuthenticatedGuard } from '../auth/authenticated.guard';
import { AiAccessGuard } from '../moderation/guards/ai-access.guard';
import { AuthenticatedRequest } from '../types/request';
import {
  CreateRuleDto,
  DeleteRuleQueryDto,
  GenerateRuleDto,
  ReplaceProposalDto,
  RuleProposalQueryDto,
  RuleQueryDto,
  UpdateRuleDto,
} from './dto/rule.dto';

@Controller('rules')
@UseGuards(AuthenticatedGuard)
export class RulesController {
  constructor(
    private readonly rulesService: RulesService,
    private readonly ruleProposalsService: RuleProposalsService,
    private readonly ruleGeneratorService: RuleGeneratorService,
  ) {}

  @Get()
  async getRules(@Req() req: AuthenticatedRequest, @Query() query: RuleQueryDto) {
    const userId = req.user.id;
    if (query.q) {
      return this.rulesService.searchRules(userId, query.q);
    }
    return this.rulesService.getAllRules(userId);
  }

  @Get('proposals')
  @UseGuards(AiAccessGuard)
  async getRuleProposals(
    @Req() req: AuthenticatedRequest,
    @Query() query: RuleProposalQueryDto,
  ) {
    const userId = req.user.id;
    const forceRefresh = query.refresh === 'true';
    return this.ruleProposalsService.getRuleProposals(userId, { forceRefresh });
  }

  @Post('proposals/replace')
  @UseGuards(AiAccessGuard)
  async replaceProposal(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReplaceProposalDto,
  ) {
    const userId = req.user.id;
    return this.ruleProposalsService.replaceProposal(userId, dto.index ?? 0);
  }

  @Post('generate')
  @UseGuards(AiAccessGuard)
  async generateRule(
    @Req() req: AuthenticatedRequest,
    @Body() dto: GenerateRuleDto,
  ) {
    const userId = req.user.id;
    return this.ruleGeneratorService.generateRule(userId, dto.title);
  }

  @Post()
  async createRule(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateRuleDto,
  ) {
    const userId = req.user.id;
    return this.rulesService.createRule(userId, dto);
  }

  @Put(':id')
  async updateRule(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRuleDto,
  ) {
    const userId = req.user.id;
    return this.rulesService.updateRule(userId, id, dto);
  }

  @Delete(':id')
  async deleteRule(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query() query: DeleteRuleQueryDto,
  ) {
    const userId = req.user.id;
    return this.rulesService.deleteRule(userId, id, {
      deleteAssociatedLessons: query.deleteAssociatedLessons ?? false,
      deleteAssociatedWords: query.deleteAssociatedWords ?? false,
    });
  }
}
