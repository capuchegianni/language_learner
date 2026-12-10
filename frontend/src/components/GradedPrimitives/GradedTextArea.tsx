import React from 'react';
import { useExerciseReview } from '../../contexts/ExerciseReviewContext';
import { GradedReviewBox, resolveGradedReviewStatus } from './GradedReviewBox';
import './GradedPrimitives.css';

export interface GradedTextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  exerciseNumber: number;
  inputId?: string;
  label?: string;
}

export const GradedTextArea: React.FC<GradedTextAreaProps> = ({
  exerciseNumber,
  inputId = '0',
  label,
  className = '',
  value = '',
  disabled,
  ...props
}) => {
  const { isReviewMode, getCorrectionsForInput, hasLegacyCorrections, openCorrectionModal } = useExerciseReview();

  const textValue = String(value || '');

  if (!isReviewMode) {
    return (
      <div className="input-group">
        {label && <label htmlFor={props.id}>{label}</label>}
        <textarea
          {...props}
          value={value}
          disabled={disabled}
          className={`textarea-field ${className}`}
        />
      </div>
    );
  }

  const isLegacy = hasLegacyCorrections(exerciseNumber);
  const corrections = getCorrectionsForInput(exerciseNumber, inputId);
  const status = resolveGradedReviewStatus(isLegacy, corrections, textValue);

  return (
    <div className="graded-textarea-container">
      {label && <label htmlFor={props.id}>{label}</label>}
      <GradedReviewBox
        variant="multiline"
        text={textValue}
        corrections={corrections}
        status={status}
        onSelectCorrection={openCorrectionModal}
      />
    </div>
  );
};

