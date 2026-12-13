import React from 'react';
import { useNewLessonState } from './hooks/useNewLessonState';
import { ProposalPhase } from './components';
import { StepIndicator } from '../../components';
import './NewLesson.css';

export const NewLesson: React.FC = () => {
  const {
    proposals,
    selectedRuleTitle,
    wordsCount,
    setWordsCount,
    loadingProposals,
    replacingIndex,
    generatingStep,
    error,
    isRestrictionError,
    usageInfo,
    fetchProposals,
    handleSelectRule,
    handleReplaceProposal,
    handleGenerateLesson,
  } = useNewLessonState();

  const isCustomPlan = usageInfo?.isCustom ?? false;
  const isRestricted = !isCustomPlan && !!(usageInfo?.isRestricted || usageInfo?.restriction);
  const restriction = usageInfo?.restriction;
  const isSuspensionError = isRestricted || isRestrictionError;

  return (
    <div className="new-lesson-container">
      <StepIndicator phase="PROPOSAL" mode="full" />

      {error && (
        <div className="new-lesson-error-box" role="alert">
          <strong className="new-lesson-error-title">
            {isSuspensionError ? 'AI Access Suspended' : 'AI Processing Error'}
          </strong>
          <span className="new-lesson-error-desc">
            {isSuspensionError
              ? restriction?.blockedUntil
                ? `Active until ${new Date(restriction.blockedUntil).toLocaleString()}.`
                : restriction?.isPermanent
                ? 'Active permanently. Contact administration for review.'
                : 'Active until suspension expires.'
              : error}
          </span>
        </div>
      )}

      <ProposalPhase
        proposals={proposals}
        selectedRuleTitle={selectedRuleTitle}
        wordsCount={wordsCount}
        setWordsCount={setWordsCount}
        loadingProposals={loadingProposals}
        replacingIndex={replacingIndex}
        onSelectRule={handleSelectRule}
        onReplaceProposal={handleReplaceProposal}
        onGenerateLesson={handleGenerateLesson}
        generatingStep={generatingStep}
        fetchProposals={fetchProposals}
        usageInfo={usageInfo}
      />
    </div>
  );
};

export default NewLesson;
