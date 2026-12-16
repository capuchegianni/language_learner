import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { IconManiculeLeft } from '../../components/icons';
import {
  Button,
  Card,
  EmptyState,
  ExercisePhase,
  LoadingSpinner,
  Modal,
  Pill,
  RuleExplanation,
  StepIndicator,
  WordsLearned,
} from '../../components';
import { useAttemptWorkspace } from './hooks/useAttemptWorkspace';
import './AttemptWorkspace.css';

export const AttemptWorkspace: React.FC = () => {
  const { id, attemptNumber } = useParams<{ id: string; attemptNumber: string }>();
  const navigate = useNavigate();

  const {
    lesson,
    attempt,
    lessonContent,
    loading,
    isValidAttemptNumber,
    ex1Answers,
    setEx1Answers,
    ex2Answers,
    setEx2Answers,
    ex3Answer,
    setEx3Answer,
    imageFiles,
    imagePreviews,
    submitting,
    error,
    isRestrictionError,
    imageError,
    setImageError,
    usageInfo,
    handleImageChange,
    removeImage,
    handleSubmitExercises,
  } = useAttemptWorkspace(id, attemptNumber);

  if (loading) {
    return (
      <div className="attempt-workspace-container">
        <LoadingSpinner variant="card" />
      </div>
    );
  }

  if (!isValidAttemptNumber || !lesson || !attempt || !lessonContent) {
    return (
      <div className="attempt-workspace-container">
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

  if (attempt.status === 'GRADED') {
    return (
      <div className="attempt-workspace-container">
        <LoadingSpinner variant="card" />
      </div>
    );
  }

  const isPracticeMode = attempt.attemptNumber > 1 || lesson.isReview;
  const isCustomPlan = usageInfo?.isCustom ?? false;
  const isRestricted =
    !isCustomPlan && !!(usageInfo?.isRestricted || usageInfo?.restriction);
  const restriction = usageInfo?.restriction;
  const isSuspensionError = isRestricted || isRestrictionError;

  const title = lesson.rule?.title || lesson.title || 'Untitled Lesson';

  return (
    <div className="attempt-workspace-container">
      <Button
        variant="secondary"
        className="attempt-workspace-back-btn"
        onClick={() => navigate('/history')}
        icon={<IconManiculeLeft size={18} />}
      >
        <span>Back</span>
      </Button>

      <StepIndicator
        phase="GENERATED_WORKSPACE"
        mode={isPracticeMode ? 'practice' : 'full'}
      />

      <Card className="attempt-workspace-header-card">
        <div className="attempt-workspace-title-group">
          <div className="attempt-workspace-title-row">
            <h1 className="target-text attempt-workspace-title">{title}</h1>
            <Pill variant="primary" isStamp>
              Attempt #{attempt.attemptNumber}
            </Pill>
            {lesson.isReview && (
              <Pill variant="info" isStamp>
                Review
              </Pill>
            )}
          </div>
          <p className="attempt-workspace-meta">
            Started on {new Date(attempt.createdAt).toLocaleDateString()}
            {attempt.wordsCount > 0 && (
              <>
                {' '}• {attempt.wordsCount}{' '}
                {attempt.wordsCount === 1 ? 'Target Word' : 'Target Words'}
              </>
            )}
          </p>
        </div>
      </Card>

      {error && (
        <div className="attempt-workspace-error-box" role="alert">
          <strong className="attempt-workspace-error-title">
            {isSuspensionError ? 'AI Access Suspended' : 'AI Processing Error'}
          </strong>
          <span className="attempt-workspace-error-desc">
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

      {!isPracticeMode && (
        <>
          <WordsLearned lessonContent={lessonContent} />
          <RuleExplanation lessonContent={lessonContent} />
        </>
      )}

      <ExercisePhase
        lessonContent={lessonContent}
        ex1Answers={ex1Answers}
        setEx1Answers={setEx1Answers}
        ex2Answers={ex2Answers}
        setEx2Answers={setEx2Answers}
        ex3Answer={ex3Answer}
        setEx3Answer={setEx3Answer}
        imageFiles={imageFiles}
        imagePreviews={imagePreviews}
        handleImageChange={handleImageChange}
        onRemoveImage={removeImage}
        submitting={submitting}
        onSubmit={handleSubmitExercises}
        usageInfo={usageInfo}
      />

      <Modal
        isOpen={imageError !== null}
        onClose={() => setImageError(null)}
        title="File Size Notice"
        maxWidth="440px"
      >
        <p className="modal-prompt-text">{imageError}</p>
        <div className="modal-actions">
          <Button variant="primary" onClick={() => setImageError(null)}>
            Dismiss
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default AttemptWorkspace;
