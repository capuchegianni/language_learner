import React from 'react';
import { useExerciseReview } from '../../contexts/ExerciseReviewContext';
import { GradedReviewBox, resolveGradedReviewStatus } from './GradedReviewBox';
import './GradedPrimitives.css';

export interface GradedTextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  exerciseNumber: number;
  inputId?: string;
  label?: string;
  labelProps?: React.LabelHTMLAttributes<HTMLLabelElement>;
}

export const GradedTextInput: React.FC<GradedTextInputProps> = ({
  exerciseNumber,
  inputId = '0',
  label,
  labelProps,
  className = '',
  value = '',
  disabled,
  ...props
}) => {
  const { isReviewMode, getCorrectionsForInput, hasLegacyCorrections, openCorrectionModal } = useExerciseReview();

  if (!isReviewMode) {
    return (
      <div className="input-group">
        {label && <label {...labelProps} htmlFor={props.id}>{label}</label>}
        <input
          {...props}
          value={value}
          disabled={disabled}
          className={`input-field ${className}`}
        />
      </div>
    );
  }

  const textValue = String(value || '');
  const isLegacy = hasLegacyCorrections(exerciseNumber);
  const corrections = getCorrectionsForInput(exerciseNumber, inputId);
  const status = resolveGradedReviewStatus(isLegacy, corrections, textValue);

  return (
    <div className="graded-input-container">
      {label && <label {...labelProps} htmlFor={props.id}>{label}</label>}
      <GradedReviewBox
        variant="block"
        text={textValue}
        corrections={corrections}
        status={status}
        onSelectCorrection={openCorrectionModal}
      />
    </div>
  );
};

