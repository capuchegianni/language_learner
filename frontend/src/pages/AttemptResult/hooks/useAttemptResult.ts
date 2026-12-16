import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../services/api';
import {
  getAttemptByNumber,
  getOpenAttempt,
  parseAiFeedback,
  parseLessonContent,
  parseUserSubmission,
  ParsedUserSubmissionResult,
} from '../../../services/lesson-adapter';
import {
  GradingResult,
  Lesson,
  LessonAttempt,
  LessonContent,
} from '../../../types';

export interface UseAttemptResultReturn {
  lesson: Lesson | null;
  attempt: LessonAttempt | null;
  lessonContent: LessonContent | null;
  aiFeedback: GradingResult | null;
  userSubmission: ParsedUserSubmissionResult | null;
  openAttempt: LessonAttempt | null;
  loading: boolean;
  isValidAttemptNumber: boolean;
  isRetrying: boolean;
  retryError: string | null;
  handleRetryAction: () => Promise<void>;
}

export function useAttemptResult(
  lessonId: string | undefined,
  attemptNumberParam: string | undefined,
): UseAttemptResultReturn {
  const navigate = useNavigate();

  const trimmedParam = (attemptNumberParam || '').trim();
  const parsedAttemptNumber = Number(trimmedParam);
  const isValidAttemptNumber =
    Boolean(lessonId) &&
    /^\d+$/.test(trimmedParam) &&
    Number.isInteger(parsedAttemptNumber) &&
    parsedAttemptNumber >= 1;

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [attempt, setAttempt] = useState<LessonAttempt | null>(null);
  const [loading, setLoading] = useState<boolean>(isValidAttemptNumber);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  useEffect(() => {
    setRetryError(null);
    if (!isValidAttemptNumber || !lessonId) {
      setLesson(null);
      setAttempt(null);
      setLoading(false);
      return;
    }

    let isCancelled = false;

    const loadAttemptResult = async () => {
      try {
        setLoading(true);
        const fetchedLesson = await api.getLessonById(lessonId);
        if (isCancelled) return;

        const targetAttempt = getAttemptByNumber(
          fetchedLesson,
          parsedAttemptNumber,
        );
        if (!targetAttempt) {
          setLesson(fetchedLesson);
          setAttempt(null);
          return;
        }

        if (targetAttempt.status !== 'GRADED') {
          navigate(
            `/lessons/${fetchedLesson.id}/attempts/${targetAttempt.attemptNumber}`,
            { replace: true },
          );
          return;
        }

        setLesson(fetchedLesson);
        setAttempt(targetAttempt);
      } catch (err) {
        if (!isCancelled) {
          console.error('Failed to load attempt result', err);
          setLesson(null);
          setAttempt(null);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    void loadAttemptResult();

    return () => {
      isCancelled = true;
    };
  }, [lessonId, parsedAttemptNumber, isValidAttemptNumber, navigate]);

  const lessonContent = lesson ? parseLessonContent(lesson, attempt) : null;
  const aiFeedback = lesson && attempt ? parseAiFeedback(lesson, attempt) : null;
  const userSubmission =
    lesson && attempt ? parseUserSubmission(lesson, attempt) : null;
  const openAttempt = lesson ? getOpenAttempt(lesson) : null;

  const handleRetryAction = async () => {
    if (!lesson || isRetrying) return;
    if (openAttempt) {
      navigate(
        `/lessons/${lesson.id}/attempts/${openAttempt.attemptNumber}`,
      );
      return;
    }

    try {
      setRetryError(null);
      setIsRetrying(true);
      const nextAttempt = await api.startOrResumeAttempt(lesson.id);
      navigate(
        `/lessons/${lesson.id}/attempts/${nextAttempt.attemptNumber}`,
      );
    } catch (err) {
      console.error('Failed to start retry attempt', err);
      setRetryError('Failed to start a new retry attempt. Please try again.');
    } finally {
      setIsRetrying(false);
    }
  };

  return {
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
  };
}
