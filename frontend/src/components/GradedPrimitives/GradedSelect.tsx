import React from 'react';
import { useExerciseReview } from '../../contexts/ExerciseReviewContext';
import { GradedReviewBox, resolveGradedReviewStatus } from './GradedReviewBox';
import './GradedPrimitives.css';

export interface GradedSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  exerciseNumber: number;
  inputId?: string;
  label?: string;
  options?: Array<{ value: string; label: string }>;
  children?: React.ReactNode;
  inline?: boolean;
  containerClassName?: string;
}

export const GradedSelect: React.FC<GradedSelectProps> = ({
  exerciseNumber,
  inputId = '0',
  label,
  options,
  children,
  className = '',
  value = '',
  disabled,
  inline = false,
  containerClassName = '',
  ...props
}) => {
  const { isReviewMode, getCorrectionsForInput, hasLegacyCorrections, openCorrectionModal } = useExerciseReview();
  const isInline = inline || className.includes('select-inline') || className.includes('inline') || className.includes('contrast-select');

  if (!isReviewMode) {
    const selectElem = (
      <select
        {...props}
        value={value}
        disabled={disabled}
        className={['select-field', isInline ? 'select-inline graded-select-inline' : '', className].filter(Boolean).join(' ')}
      >
        {options
          ? options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))
          : children}
      </select>
    );

    if (isInline) {
      return (
        <span className={`graded-inline-container ${containerClassName}`.trim()}>
          {label && <label htmlFor={props.id} className="input-label select-label select-inline-label">{label}</label>}
          <span className="graded-inline-wrapper">
            {selectElem}
          </span>
        </span>
      );
    }

    return (
      <div className={`input-group ${containerClassName}`.trim()}>
        {label && <label htmlFor={props.id}>{label}</label>}
        {selectElem}
      </div>
    );
  }

  const valueStr = String(value || '');
  const selectedLabel = options?.find((opt) => opt.value === valueStr)?.label ?? valueStr;
  const isLegacy = hasLegacyCorrections(exerciseNumber);
  const corrections = getCorrectionsForInput(exerciseNumber, inputId);
  const status = resolveGradedReviewStatus(isLegacy, corrections, valueStr);

  const reviewBox = (
    <GradedReviewBox
      variant={isInline ? 'inline' : 'block'}
      text={selectedLabel}
      corrections={corrections}
      status={status}
      onSelectCorrection={openCorrectionModal}
      emptyPlaceholder="—"
    />
  );

  if (isInline) {
    return (
      <span className={`graded-inline-container ${containerClassName}`.trim()}>
        {label && <label htmlFor={props.id} className="input-label select-label select-inline-label">{label}</label>}
        {reviewBox}
      </span>
    );
  }

  return (
    <div className={`graded-input-container ${containerClassName}`.trim()}>
      {label && <label htmlFor={props.id}>{label}</label>}
      {reviewBox}
    </div>
  );
};

