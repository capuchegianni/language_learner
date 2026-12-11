import React, { createContext, use, useCallback, useMemo, useState } from 'react';
import { GradingResult, StructuredCorrection } from '../types';
import { CorrectionModal } from '../components/GradedPrimitives/CorrectionModal';

const EMPTY_CORRECTIONS: StructuredCorrection[] = [];
const EMPTY_LEGACY_CORRECTIONS: string[] = [];

export interface ExerciseReviewContextValue {
  isReviewMode: boolean;
  gradingResult?: GradingResult | null;
  getCorrectionsForInput: (exerciseNumber: number, inputId: string) => StructuredCorrection[];
  hasLegacyCorrections: (exerciseNumber: number) => boolean;
  getLegacyCorrections: (exerciseNumber: number) => string[];
  openCorrectionModal: (correction: StructuredCorrection | StructuredCorrection[]) => void;
  closeCorrectionModal: () => void;
}

const ExerciseReviewContext = createContext<ExerciseReviewContextValue>({
  isReviewMode: false,
  gradingResult: null,
  getCorrectionsForInput: () => EMPTY_CORRECTIONS,
  hasLegacyCorrections: () => false,
  getLegacyCorrections: () => EMPTY_LEGACY_CORRECTIONS,
  openCorrectionModal: () => {},
  closeCorrectionModal: () => {},
});

export interface ExerciseReviewProviderProps {
  isReviewMode?: boolean;
  gradingResult?: GradingResult | null;
  children: React.ReactNode;
}

export const ExerciseReviewProvider: React.FC<ExerciseReviewProviderProps> = ({
  isReviewMode = false,
  gradingResult = null,
  children,
}) => {
  const [activeCorrection, setActiveCorrection] = useState<StructuredCorrection | StructuredCorrection[] | null>(null);

  const openCorrectionModal = useCallback((correction: StructuredCorrection | StructuredCorrection[]) => {
    setActiveCorrection(correction);
  }, []);

  const closeCorrectionModal = useCallback(() => {
    setActiveCorrection(null);
  }, []);

  const value = useMemo<ExerciseReviewContextValue>(() => {
    const getExerciseFeedback = (exerciseNumber: number) => {
      if (!gradingResult) return null;
      if (exerciseNumber === 1) return gradingResult.exercise1;
      if (exerciseNumber === 2) return gradingResult.exercise2;
      if (exerciseNumber === 3) return gradingResult.exercise3;
      return null;
    };

    const correctionsIndex = new Map<string, StructuredCorrection[]>();
    if (gradingResult) {
      const exercises = [
        [1, gradingResult.exercise1],
        [2, gradingResult.exercise2],
        [3, gradingResult.exercise3],
      ] as const;

      for (const [exNum, ex] of exercises) {
        if (!ex || !Array.isArray(ex.corrections) || ex.hasLegacyCorrections) continue;
        for (const c of ex.corrections) {
          if (!c || !c.inputId) continue;
          const key = `${exNum}:${c.inputId}`;
          const existing = correctionsIndex.get(key);
          if (existing) {
            existing.push(c);
          } else {
            correctionsIndex.set(key, [c]);
          }
        }
      }
    }

    const getCorrectionsForInput = (exerciseNumber: number, inputId: string): StructuredCorrection[] => {
      return correctionsIndex.get(`${exerciseNumber}:${inputId}`) ?? EMPTY_CORRECTIONS;
    };

    const hasLegacyCorrections = (exerciseNumber: number): boolean => {
      const ex = getExerciseFeedback(exerciseNumber);
      return Boolean(ex?.hasLegacyCorrections);
    };

    const getLegacyCorrections = (exerciseNumber: number): string[] => {
      const ex = getExerciseFeedback(exerciseNumber);
      return ex?.legacyCorrections || EMPTY_LEGACY_CORRECTIONS;
    };

    return {
      isReviewMode,
      gradingResult,
      getCorrectionsForInput,
      hasLegacyCorrections,
      getLegacyCorrections,
      openCorrectionModal,
      closeCorrectionModal,
    };
  }, [isReviewMode, gradingResult, openCorrectionModal, closeCorrectionModal]);

  return (
    <ExerciseReviewContext value={value}>
      {children}
      <CorrectionModal
        isOpen={Boolean(activeCorrection)}
        correction={activeCorrection}
        onClose={closeCorrectionModal}
      />
    </ExerciseReviewContext>
  );
};

export const useExerciseReview = (): ExerciseReviewContextValue => {
  return use(ExerciseReviewContext);
};

