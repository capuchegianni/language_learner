import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ActionType, LessonExercise, User } from '../generated/prisma/client';
import { SettingsService } from '../settings/settings.service';
import { AiLlmCallerService } from './services/ai-llm-caller.service';
import { AiPromptService } from './services/ai-prompt.service';
import {
  GeneratedExercisesPayload,
  GeneratedRulePayload,
  GradingHistoryContext,
  GradingResult,
  ProposedRule,
  RuleExample,
  RuleReviewGenerationContext,
  UserLanguages,
  UserSubmission,
} from './interfaces/ai.interfaces';
import { validateAndRepairGrading } from './schemas/grading.schema';
import { AiPromptGuardException } from './exceptions/ai-prompt-guard.exception';

export * from './interfaces/ai.interfaces';
export * from './exceptions';

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly settingsService: SettingsService,
    private readonly llmCaller: AiLlmCallerService,
    private readonly promptService: AiPromptService,
  ) {}

  private parseGuardedJsonObject(rawResponse: string): Record<string, unknown> {
    const cleaned = this.llmCaller.cleanJsonResponse(rawResponse);
    const parsed: unknown = JSON.parse(cleaned);
    if (!isPlainObject(parsed)) {
      throw new Error('AI returned a non-object JSON payload.');
    }
    if ('error' in parsed && typeof parsed.error === 'string') {
      throw new AiPromptGuardException(parsed.error);
    }
    return parsed;
  }

  private assertValidExercisesPayload(
    obj: Record<string, unknown>,
    rawPrompt: string,
    includeNewWords: boolean,
  ): GeneratedExercisesPayload {
    if (!isPlainObject(obj.exercise1) || !isPlainObject(obj.exercise2) || !isPlainObject(obj.exercise3)) {
      throw new Error('AI returned malformed exercises: missing exercise1, exercise2, or exercise3.');
    }
    const exercise1 = obj.exercise1 as GeneratedExercisesPayload['exercise1'];
    const exercise2 = obj.exercise2 as GeneratedExercisesPayload['exercise2'];
    const exercise3 = obj.exercise3 as GeneratedExercisesPayload['exercise3'];
    if (!includeNewWords) {
      return { exercise1, exercise2, exercise3, rawPrompt };
    }
    const newWords = Array.isArray(obj.newWords)
      ? (obj.newWords as NonNullable<GeneratedExercisesPayload['newWords']>)
      : [];
    return { newWords, exercise1, exercise2, exercise3, rawPrompt };
  }

  private rethrowOrWrap(err: unknown, contextMessage: string): never {
    if (err instanceof AiPromptGuardException || err instanceof BadRequestException) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    this.logger.error(err);
    throw new InternalServerErrorException(`${contextMessage} Details: ${msg}`);
  }

  async proposeRules(
    userId: string,
    knownRulesList: string[],
    count = 3,
    excludeRulesList: string[] = [],
  ): Promise<ProposedRule[]> {
    if (count <= 0) return [];
    const { nativeLanguage, targetLanguage } = await this.getUserLanguages(userId);
    const systemPrompt = this.promptService.buildRuleProposalsPrompt(
      knownRulesList,
      count,
      excludeRulesList,
      nativeLanguage,
      targetLanguage,
    );
    try {
      const rawResponse = await this.llmCaller.callLlm(userId, systemPrompt, ActionType.RULE_PROPOSAL);
      const parsed: unknown = JSON.parse(this.llmCaller.cleanJsonResponse(rawResponse));
      if (Array.isArray(parsed) && parsed.length >= count) {
        return (parsed as ProposedRule[]).slice(0, count);
      }
      throw new Error('AI returned an invalid or incomplete array format for rule proposals.');
    } catch (err: unknown) {
      this.rethrowOrWrap(err, 'Failed to generate rule proposals.');
    }
  }

  async generateRule(
    userId: string,
    ruleTitle: string,
    knownRulesList: string[],
  ): Promise<GeneratedRulePayload> {
    const { nativeLanguage, targetLanguage } = await this.getUserLanguages(userId);
    const prompt = this.promptService.buildRuleGenerationPrompt(
      ruleTitle,
      knownRulesList,
      nativeLanguage,
      targetLanguage,
    );
    try {
      const rawResponse = await this.llmCaller.callLlm(userId, prompt, ActionType.LESSON_GENERATION);
      const parsed = this.parseGuardedJsonObject(rawResponse);
      if (typeof parsed.explanation !== 'string' || parsed.explanation.trim().length === 0) {
        throw new Error('AI returned malformed rule: missing explanation.');
      }
      if (!Array.isArray(parsed.examples)) {
        throw new Error('AI returned malformed rule: examples must be an array.');
      }
      const title =
        typeof parsed.title === 'string' && parsed.title.trim().length > 0
          ? parsed.title.trim()
          : ruleTitle;
      return {
        title,
        explanation: parsed.explanation.trim(),
        examples: parsed.examples as RuleExample[],
        exceptions: typeof parsed.exceptions === 'string' ? parsed.exceptions : undefined,
      };
    } catch (err: unknown) {
      this.rethrowOrWrap(err, 'Failed to generate rule. Please check your AI API key and model settings.');
    }
  }

  async generateInitialLesson(
    userId: string,
    rule: GeneratedRulePayload,
    wordsCount: number,
    knownWordsList: string[],
  ): Promise<GeneratedExercisesPayload> {
    const { nativeLanguage, targetLanguage } = await this.getUserLanguages(userId);
    const { fullPrompt, rawPrompt } = this.promptService.buildInitialLessonPrompt(
      rule,
      wordsCount,
      knownWordsList,
      nativeLanguage,
      targetLanguage,
    );
    try {
      const rawResponse = await this.llmCaller.callLlm(userId, fullPrompt, ActionType.LESSON_GENERATION);
      return this.assertValidExercisesPayload(this.parseGuardedJsonObject(rawResponse), rawPrompt, true);
    } catch (err: unknown) {
      this.rethrowOrWrap(err, 'Failed to generate lesson. Please check your AI API key and model settings.');
    }
  }

  async generateRuleReviewLesson(
    userId: string,
    context: RuleReviewGenerationContext,
  ): Promise<GeneratedExercisesPayload> {
    const { nativeLanguage, targetLanguage } = await this.getUserLanguages(userId);
    const { fullPrompt, rawPrompt } = this.promptService.buildRuleReviewLessonPrompt(
      context,
      nativeLanguage,
      targetLanguage,
    );
    try {
      const rawResponse = await this.llmCaller.callLlm(userId, fullPrompt, ActionType.LESSON_GENERATION);
      return this.assertValidExercisesPayload(this.parseGuardedJsonObject(rawResponse), rawPrompt, false);
    } catch (err: unknown) {
      this.rethrowOrWrap(err, 'Failed to generate rule review lesson. Please check your AI API key and model settings.');
    }
  }

  async gradeSubmission(
    userIdOrUser: string | User,
    lesson: {
      rule?: { title: string; explanation: string } | null;
    },
    attempt: {
      words?: Array<{ word: { targetLanguage: string; nativeLanguage: string } }>;
    },
    exercises: LessonExercise[],
    userSubmissions: Map<number, UserSubmission>,
    imagePaths?: string[],
    historyContext?: GradingHistoryContext,
  ): Promise<GradingResult> {
    const userId = typeof userIdOrUser === 'string' ? userIdOrUser : userIdOrUser.id;
    const { nativeLanguage, targetLanguage } = await this.getUserLanguages(userId);
    const hasImages = !!(imagePaths && imagePaths.length > 0);
    const gradingInstructions = this.promptService.buildGradingPrompt(
      lesson,
      attempt,
      exercises,
      userSubmissions,
      hasImages,
      nativeLanguage,
      targetLanguage,
      historyContext,
    );
    try {
      const rawResponse = hasImages
        ? await this.llmCaller.callLlmWithImages(userIdOrUser, gradingInstructions, imagePaths!, ActionType.LESSON_CORRECTION)
        : await this.llmCaller.callLlm(userIdOrUser, gradingInstructions, ActionType.LESSON_CORRECTION);
      const cleaned = this.llmCaller.cleanJsonResponse(rawResponse);
      let parsed: unknown = {};
      try {
        parsed = JSON.parse(cleaned);
      } catch (parseErr: unknown) {
        const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
        this.logger.warn(`Initial JSON.parse failed on cleaned LLM output: ${msg}. Passing to validateAndRepairGrading.`);
        parsed = cleaned;
      }
      return validateAndRepairGrading(parsed);
    } catch (err: unknown) {
      this.rethrowOrWrap(err, 'Failed to grade submission. Please check your AI API configuration.');
    }
  }

  async getUserLanguages(userId: string): Promise<UserLanguages> {
    const settings = await this.settingsService.getSettings(userId, ['NATIVE_LANGUAGE', 'TARGET_LANGUAGE']);
    return {
      nativeLanguage: settings['NATIVE_LANGUAGE'],
      targetLanguage: settings['TARGET_LANGUAGE'],
    };
  }
}
