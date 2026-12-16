import { Injectable } from '@nestjs/common';
import { LessonExercise } from '../../generated/prisma/client';
import {
  GeneratedRulePayload,
  GradingHistoryContext,
  RuleReviewGenerationContext,
  UserSubmission,
} from '../interfaces/ai.interfaces';
import { buildRoleIntro } from '../prompts/shared/role-intro.prompt';
import { buildRuleProposalsPromptSection } from '../prompts/rules/rule-proposals.prompt';
import { buildRuleGenerationPromptSection } from '../prompts/rules/rule-generation.prompt';
import { buildRuleContextSection } from '../prompts/lessons/rule-context.prompt';
import { buildVocabularySection } from '../prompts/lessons/vocabulary-section.prompt';
import { buildRuleReviewHistorySection } from '../prompts/lessons/rule-review-history.prompt';
import { buildEx1Section } from '../prompts/lessons/ex1-section.prompt';
import { buildEx2Section } from '../prompts/lessons/ex2-section.prompt';
import { buildEx3Section } from '../prompts/lessons/ex3-section.prompt';
import { buildGradingReferenceSection } from '../prompts/grading/grading-reference.prompt';
import { buildGradingGuidelinesSection } from '../prompts/grading/grading-guidelines.prompt';
import { buildAttemptComparisonSection } from '../prompts/grading/attempt-comparison.prompt';
import { buildGradingSchemaSection } from '../prompts/grading/grading-schema.prompt';

@Injectable()
export class AiPromptService {
  buildRuleProposalsPrompt(
    knownRulesList: string[],
    count: number,
    excludeRulesList: string[],
    nativeLanguage: string,
    targetLanguage: string,
  ): string {
    return [
      buildRoleIntro('planner', targetLanguage, nativeLanguage),
      buildRuleProposalsPromptSection(knownRulesList, count, excludeRulesList, nativeLanguage, targetLanguage),
    ].join('\n\n');
  }

  buildRuleGenerationPrompt(
    ruleTitle: string,
    knownRulesList: string[],
    nativeLanguage: string,
    targetLanguage: string,
  ): string {
    return [
      buildRoleIntro('professor', targetLanguage, nativeLanguage),
      buildRuleGenerationPromptSection(ruleTitle, knownRulesList, nativeLanguage, targetLanguage),
    ].join('\n\n');
  }

  buildInitialLessonPrompt(
    rule: GeneratedRulePayload,
    wordsCount: number,
    knownWordsList: string[],
    nativeLanguage: string,
    targetLanguage: string,
  ): { fullPrompt: string; rawPrompt: string } {
    const vocab = buildVocabularySection({ mode: 'initial', wordsCount, knownWordsList, targetLanguage, nativeLanguage });
    const ex1 = buildEx1Section(rule.title, nativeLanguage, targetLanguage);
    const schema = [vocab.schemaBlock, ex1.schemaBlock, buildEx2Section(nativeLanguage, targetLanguage), buildEx3Section(nativeLanguage, targetLanguage)]
      .filter(Boolean)
      .join('\n');
    const rawPrompt = `Target Rule: "${rule.title}" | New Words: ${wordsCount} | ${nativeLanguage} -> ${targetLanguage}\n${vocab.promptBlock}`;
    const fullPrompt = [
      buildRoleIntro('professor', targetLanguage, nativeLanguage),
      buildRuleContextSection(rule, nativeLanguage, targetLanguage),
      vocab.promptBlock,
      ex1.matrixBlock,
      `Follow this exact JSON structure:\n{\n${schema}\n}`,
    ].join('\n\n');
    return { fullPrompt, rawPrompt };
  }

  buildRuleReviewLessonPrompt(
    context: RuleReviewGenerationContext,
    nativeLanguage: string,
    targetLanguage: string,
  ): { fullPrompt: string; rawPrompt: string } {
    const vocab = buildVocabularySection({ mode: 'review', knownWords: context.knownWords, targetLanguage, nativeLanguage });
    const ex1 = buildEx1Section(context.rule.title, nativeLanguage, targetLanguage);
    const schema = [vocab.schemaBlock, ex1.schemaBlock, buildEx2Section(nativeLanguage, targetLanguage), buildEx3Section(nativeLanguage, targetLanguage)]
      .filter(Boolean)
      .join('\n');
    const rawPrompt = `Rule Review: "${context.rule.title}" | Known Words Pool: ${context.knownWords.length} | ${nativeLanguage} -> ${targetLanguage}`;
    const fullPrompt = [
      buildRoleIntro('professor', targetLanguage, nativeLanguage),
      buildRuleContextSection(context.rule, nativeLanguage, targetLanguage),
      vocab.promptBlock,
      buildRuleReviewHistorySection(context.recentLessonExercises, context.pastMistakePatterns),
      ex1.matrixBlock,
      `Follow this exact JSON structure:\n{\n${schema}\n}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    return { fullPrompt, rawPrompt };
  }

  buildGradingPrompt(
    lesson: { rule?: { title: string; explanation: string } | null },
    attempt: { words?: Array<{ word: { targetLanguage: string; nativeLanguage: string } }> },
    exercises: LessonExercise[],
    userSubmissions: Map<number, UserSubmission>,
    hasImages: boolean,
    nativeLanguage: string,
    targetLanguage: string,
    historyContext?: GradingHistoryContext,
  ): string {
    const ref = buildGradingReferenceSection(lesson, attempt, exercises, userSubmissions, hasImages, nativeLanguage, targetLanguage);
    return [
      buildRoleIntro('grader', targetLanguage, nativeLanguage),
      ref.referenceBlock,
      ref.ocrNote,
      buildAttemptComparisonSection(historyContext, nativeLanguage),
      buildGradingGuidelinesSection(nativeLanguage, targetLanguage, ref.ex1Type),
      buildGradingSchemaSection(hasImages, nativeLanguage, targetLanguage),
    ]
      .filter(Boolean)
      .join('\n\n');
  }
}
