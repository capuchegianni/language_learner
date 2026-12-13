import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api';
import { ProposedRule, UsageInfo } from '../../../types';

export type GeneratingStep = 'idle' | 'rule' | 'exercises';

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: { message?: string; restriction?: unknown };
  };
}

function getApiErrorDetails(err: unknown) {
  if (!err || typeof err !== 'object') {
    return { status: undefined, message: undefined, hasRestriction: false };
  }
  const typed = err as ApiErrorShape;
  return {
    status: typed.response?.status,
    message:
      typeof typed.response?.data?.message === 'string'
        ? typed.response.data.message
        : undefined,
    hasRestriction: Boolean(typed.response?.data?.restriction),
  };
}

export interface UseNewLessonStateReturn {
  proposals: ProposedRule[];
  selectedRuleTitle: string;
  wordsCount: number;
  setWordsCount: (count: number) => void;
  loadingProposals: boolean;
  replacingIndex: number | null;
  generatingStep: GeneratingStep;
  generatingLesson: boolean;
  error: string | null;
  isRestrictionError: boolean;
  usageInfo: UsageInfo | null;

  fetchProposals: (forceRefresh?: boolean) => Promise<void>;
  handleSelectRule: (title: string) => void;
  handleReplaceProposal: (indexToReplace: number, e: React.MouseEvent) => Promise<void>;
  handleGenerateLesson: () => Promise<void>;
}

export function useNewLessonState(): UseNewLessonStateReturn {
  const navigate = useNavigate();

  const [proposals, setProposals] = useState<ProposedRule[]>([]);
  const [selectedRuleTitle, setSelectedRuleTitle] = useState<string>('');
  const [wordsCount, setWordsCount] = useState<number>(5);
  const [loadingProposals, setLoadingProposals] = useState<boolean>(true);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [generatingStep, setGeneratingStep] = useState<GeneratingStep>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isRestrictionError, setIsRestrictionError] = useState<boolean>(false);
  const [usageInfo, setUsageInfo] = useState<UsageInfo | null>(null);

  const fetchUsage = useCallback(async () => {
    try {
      const usage = await api.getUsage();
      setUsageInfo(usage);
    } catch (err) {
      console.error('Failed to fetch usage info', err);
    }
  }, []);

  const applyApiError = useCallback((err: unknown, fallbackMessage: string) => {
    const { status, message, hasRestriction } = getApiErrorDetails(err);
    if (status === 403 && hasRestriction) {
      setIsRestrictionError(true);
      setError('AI access suspended.');
    } else if (status === 403) {
      setIsRestrictionError(false);
      setError(message || 'Daily AI usage limit reached.');
    } else {
      setIsRestrictionError(false);
      setError(message || fallbackMessage);
    }
  }, []);

  const fetchProposals = useCallback(
    async (forceRefresh = false) => {
      try {
        setError(null);
        setIsRestrictionError(false);
        setLoadingProposals(true);
        const res = await api.getRuleProposals({ refresh: forceRefresh });
        setProposals(res.proposedNewRules);
        if (res.proposedNewRules.length > 0) {
          setSelectedRuleTitle(res.proposedNewRules[0].title);
        } else {
          setSelectedRuleTitle('');
        }
      } catch (err: unknown) {
        console.error('Failed to fetch rule proposals', err);
        applyApiError(
          err,
          'Failed to fetch AI rule proposals. Please check your AI API key and model settings.',
        );
      } finally {
        await fetchUsage();
        setLoadingProposals(false);
      }
    },
    [applyApiError, fetchUsage],
  );

  const handleReplaceProposal = useCallback(
    async (indexToReplace: number, e: React.MouseEvent) => {
      e.stopPropagation();
      try {
        setError(null);
        setIsRestrictionError(false);
        setReplacingIndex(indexToReplace);
        const res = await api.replaceProposal(indexToReplace);
        setProposals(res.proposedNewRules);
        if (
          selectedRuleTitle === proposals[indexToReplace]?.title &&
          res.proposedNewRules[indexToReplace]
        ) {
          setSelectedRuleTitle(res.proposedNewRules[indexToReplace].title);
        }
      } catch (err: unknown) {
        console.error('Failed to replace proposal', err);
        applyApiError(
          err,
          'Failed to fetch AI rule proposal. Please check your AI API key and model settings.',
        );
      } finally {
        await fetchUsage();
        setReplacingIndex(null);
      }
    },
    [selectedRuleTitle, proposals, applyApiError, fetchUsage],
  );

  useEffect(() => {
    void fetchProposals();
  }, [fetchProposals]);

  const handleSelectRule = useCallback((title: string) => {
    setSelectedRuleTitle(title);
  }, []);

  const handleGenerateLesson = useCallback(async () => {
    if (!selectedRuleTitle || generatingStep !== 'idle') return;
    try {
      setError(null);
      setIsRestrictionError(false);
      setGeneratingStep('rule');
      const rule = await api.generateRule(selectedRuleTitle);

      setGeneratingStep('exercises');
      const lesson = await api.generateLesson({
        ruleId: rule.id,
        isReview: false,
        wordsCount,
      });

      navigate(`/lessons/${lesson.id}/attempts/1`);
    } catch (err: unknown) {
      console.error('Error generating lesson', err);
      applyApiError(
        err,
        'Failed to generate lesson. Please check your AI API configuration.',
      );
    } finally {
      await fetchUsage();
      setGeneratingStep('idle');
    }
  }, [selectedRuleTitle, generatingStep, wordsCount, navigate, applyApiError, fetchUsage]);

  return {
    proposals,
    selectedRuleTitle,
    wordsCount,
    setWordsCount,
    loadingProposals,
    replacingIndex,
    generatingStep,
    generatingLesson: generatingStep !== 'idle',
    error,
    isRestrictionError,
    usageInfo,

    fetchProposals,
    handleSelectRule,
    handleReplaceProposal,
    handleGenerateLesson,
  };
}
