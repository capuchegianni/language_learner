import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  IconFleuronPlus,
  IconManiculeLeft,
  IconNewDispatch,
  IconRefreshCrank,
} from '../../components/icons';
import {
  Button,
  Card,
  EmptyState,
  ExercisePhase,
  GenerateRuleLessonModal,
  LoadingSpinner,
  Pill,
  StepIndicator,
} from '../../components';
import { useAttemptResult } from './hooks/useAttemptResult';
import './AttemptResult.css';

export const AttemptResult: React.FC = () => {
  const { id: lessonId, attemptNumber: attemptNumberParam } = useParams<{
    id: string;
    attemptNumber: string;
  }>();
  const navigate = useNavigate();
  const [isRuleModalOpen, setIsRuleModalOpen] = useState<boolean>(false);

  const {
    lesson,
    attempt,
    lessonContent,
    aiFeedback,
    userSubmission,
    openAttempt,
    loading,
    isValidAttemptNumber,
    isRetrying,
    retryError,
    handleRetryAction,
  } = useAttemptResult(lessonId, attemptNumberParam);

  if (loading) {
    return (
      <div className="attempt-result-container">
        <LoadingSpinner variant="card" />
      </div>
    );
  }

  if (!isValidAttemptNumber || !lesson || !attempt || !lessonContent) {
    return (
      <div className="attempt-result-container">
        <EmptyState
          title="Attempt Not Found"
          message="The requested lesson attempt could not be found or has been deleted."
          action={
            <Button variant="secondary" onClick={() => navigate('/history')}>
              Back to Lesson History
            </Button>
          }
        />
      </div>
    );
  }

  if (attempt.status !== 'GRADED') {
    return (
      <div className="attempt-result-container">
        <LoadingSpinner variant="card" />
      </div>
    );
  }

  const isPracticeMode = attempt.attemptNumber > 1 || lesson.isReview;
  const title = lesson.rule?.title || lesson.title || 'Untitled Lesson';
  const completedDate = new Date(
    attempt.completedAt || attempt.updatedAt || lesson.createdAt,
  ).toLocaleDateString();

  return (
    <div className="attempt-result-container">
      <Button
        variant="secondary"
        className="attempt-result-back-btn"
        onClick={() => navigate('/history')}
        icon={<IconManiculeLeft size={18} />}
      >
        <span>Back</span>
      </Button>

      <StepIndicator
        phase="GRADED"
        mode={isPracticeMode ? 'practice' : 'full'}
      />

      <Card className="attempt-result-header-card">
        <div className="attempt-result-title-group">
          <div className="attempt-result-title-row">
            <h1 className="target-text attempt-result-title">{title}</h1>
            <Pill variant="primary" isStamp>
              Attempt #{attempt.attemptNumber}
            </Pill>
            {lesson.isReview && (
              <Pill variant="info" isStamp>
                Review
              </Pill>
            )}
          </div>
          <p className="attempt-result-meta">
            Completed on {completedDate}
            {attempt.wordsCount > 0 && (
              <>
                {' '}• {attempt.wordsCount}{' '}
                {attempt.wordsCount === 1 ? 'Target Word' : 'Target Words'}
              </>
            )}
          </p>
        </div>
      </Card>

      {aiFeedback && (
        <ExercisePhase
          lessonContent={lessonContent}
          ex1Answers={
            userSubmission?.ex1Answers ||
            (userSubmission?.ex1 ? [userSubmission.ex1] : [])
          }
          ex2Answers={
            userSubmission?.ex2Answers ||
            (userSubmission?.ex2 ? [userSubmission.ex2] : [])
          }
          ex3Answer={userSubmission?.ex3Answer || userSubmission?.ex3 || ''}
          isReviewMode={true}
          gradingResult={aiFeedback}
        />
      )}

      {retryError && (
        <div className="attempt-result-error-box" role="alert">
          {retryError}
        </div>
      )}

      <div className="attempt-result-actions">
        <Button
          variant="secondary"
          className="attempt-result-action-btn"
          onClick={handleRetryAction}
          disabled={isRetrying}
          icon={!isRetrying ? <IconRefreshCrank size={18} /> : undefined}
        >
          {isRetrying ? (
            <LoadingSpinner
              variant="button"
              size={16}
              message="Starting Retry..."
            />
          ) : openAttempt ? (
            'Resume Open Retry'
          ) : (
            'Retry exercises'
          )}
        </Button>

        {lesson.rule && lesson.ruleId && (
          <Button
            variant="secondary"
            className="attempt-result-action-btn"
            onClick={() => setIsRuleModalOpen(true)}
            icon={<IconFleuronPlus size={18} />}
          >
            Generate new exercises
          </Button>
        )}

        <Button
          variant="primary"
          className="attempt-result-action-btn"
          onClick={() => navigate('/lessons/new')}
          icon={<IconNewDispatch size={18} />}
        >
          Learn a new rule
        </Button>
      </div>

      {lesson.rule && lesson.ruleId && (
        <GenerateRuleLessonModal
          isOpen={isRuleModalOpen}
          rule={{ id: lesson.rule.id, title: lesson.rule.title }}
          onClose={() => setIsRuleModalOpen(false)}
        />
      )}
    </div>
  );
};

export default AttemptResult;
