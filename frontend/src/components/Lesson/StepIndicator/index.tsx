import React from 'react';
import { IconManiculeRight, IconApprovalCheck } from '../../icons';
import './StepIndicator.css';

export type LessonPhase = 'PROPOSAL' | 'GENERATED_WORKSPACE' | 'GRADED';
export type StepIndicatorMode = 'full' | 'practice';

export interface StepIndicatorProps {
  phase: LessonPhase;
  mode?: StepIndicatorMode;
  className?: string;
}

export const StepIndicator: React.FC<StepIndicatorProps> = ({
  phase,
  mode = 'full',
  className = '',
}) => {
  const isPractice = mode === 'practice';

  const isRuleStepActive = phase === 'PROPOSAL';
  const isRuleStepCompleted = phase === 'GENERATED_WORKSPACE' || phase === 'GRADED';

  const isExerciseStepActive = phase === 'GENERATED_WORKSPACE';
  const isExerciseStepCompleted = phase === 'GRADED';

  const isResultStepActive = phase === 'GRADED';

  return (
    <div className={`step-indicator-container ${className}`.trim()}>
      {!isPractice && (
        <>
          <div
            className={`step-indicator-item ${isRuleStepActive ? 'active' : isRuleStepCompleted ? 'completed' : 'pending'}`}
          >
            <div className="step-badge">
              {isRuleStepCompleted ? <IconApprovalCheck size={14} /> : '1'}
            </div>
            <span className="step-label">Pick Daily Rule</span>
            <span className="step-label-mobile">Rule</span>
          </div>

          <IconManiculeRight size={16} className="step-separator" />
        </>
      )}

      <div
        className={`step-indicator-item ${isExerciseStepActive ? 'active' : isExerciseStepCompleted ? 'completed' : 'pending'}`}
      >
        <div className="step-badge">
          {isExerciseStepCompleted ? <IconApprovalCheck size={14} /> : isPractice ? '1' : '2'}
        </div>
        <span className="step-label">Practice Exercises</span>
        <span className="step-label-mobile">Exercises</span>
      </div>

      <IconManiculeRight size={16} className="step-separator" />

      <div
        className={`step-indicator-item ${isResultStepActive ? 'active' : 'pending'}`}
      >
        <div className="step-badge">{isPractice ? '2' : '3'}</div>
        <span className="step-label">AI Feedback &amp; Score</span>
        <span className="step-label-mobile">Results</span>
      </div>
    </div>
  );
};

export default StepIndicator;
