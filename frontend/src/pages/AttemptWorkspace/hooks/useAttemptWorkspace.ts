import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { api, ExerciseSubmissionPayload } from '../../../services/api';
import {
  getAttemptByNumber,
  parseLessonContent,
} from '../../../services/lesson-adapter';
import { parseConjugationRow } from '../../../components';
import {
  Lesson,
  LessonAttempt,
  LessonContent,
  UsageInfo,
  UserSubmission,
} from '../../../types';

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

export function getAttemptDraftStorageKey(
  lessonId: string,
  attemptNumber: number,
): string {
  return `lesson_attempt_answers_${lessonId}_${attemptNumber}`;
}

export interface UseAttemptWorkspaceReturn {
  lesson: Lesson | null;
  attempt: LessonAttempt | null;
  lessonContent: LessonContent | null;
  loading: boolean;
  isValidAttemptNumber: boolean;
  ex1Answers: string[];
  setEx1Answers: React.Dispatch<React.SetStateAction<string[]>>;
  ex2Answers: string[];
  setEx2Answers: React.Dispatch<React.SetStateAction<string[]>>;
  ex3Answer: string;
  setEx3Answer: (ans: string) => void;
  imageFiles: File[];
  imagePreviews: string[];
  submitting: boolean;
  error: string | null;
  isRestrictionError: boolean;
  imageError: string | null;
  setImageError: (err: string | null) => void;
  usageInfo: UsageInfo | null;
  handleImageChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  removeImage: (index: number) => void;
  handleSubmitExercises: (e: React.FormEvent) => Promise<void>;
}

export function useAttemptWorkspace(
  lessonId: string | undefined,
  attemptNumberParam: string | undefined,
): UseAttemptWorkspaceReturn {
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
  const [lessonContent, setLessonContent] = useState<LessonContent | null>(null);
  const [loading, setLoading] = useState<boolean>(isValidAttemptNumber);

  const [ex1Answers, setEx1Answers] = useState<string[]>([]);
  const [ex2Answers, setEx2Answers] = useState<string[]>([]);
  const [ex3Answer, setEx3Answer] = useState<string>('');
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const imagePreviewsRef = useRef<string[]>([]);
  imagePreviewsRef.current = imagePreviews;

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isRestrictionError, setIsRestrictionError] = useState<boolean>(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [usageInfo, setUsageInfo] = useState<UsageInfo | null>(null);

  const storageKey =
    lesson?.id && attempt && attempt.status !== 'GRADED'
      ? getAttemptDraftStorageKey(lesson.id, attempt.attemptNumber)
      : null;

  const fetchUsage = useCallback(async () => {
    try {
      const usage = await api.getUsage();
      setUsageInfo(usage);
    } catch (err) {
      console.error('Failed to fetch usage info', err);
    }
  }, []);

  useEffect(() => {
    return () => {
      imagePreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    setHydratedKey(null);
    setError(null);
    setIsRestrictionError(false);

    if (!isValidAttemptNumber || !lessonId) {
      setLesson(null);
      setAttempt(null);
      setLessonContent(null);
      setLoading(false);
      return;
    }

    let isCancelled = false;

    const loadWorkspace = async () => {
      try {
        setLoading(true);
        const [fetchedLesson, fetchedUsage] = await Promise.all([
          api.getLessonById(lessonId),
          api.getUsage().catch(() => null),
        ]);

        if (isCancelled) return;

        if (fetchedUsage) {
          setUsageInfo(fetchedUsage);
        }

        const targetAttempt = getAttemptByNumber(
          fetchedLesson,
          parsedAttemptNumber,
        );
        if (!targetAttempt) {
          setLesson(fetchedLesson);
          setAttempt(null);
          setLessonContent(null);
          return;
        }

        if (targetAttempt.status === 'GRADED') {
          navigate(
            `/lessons/${fetchedLesson.id}/attempts/${targetAttempt.attemptNumber}/result`,
            { replace: true },
          );
          return;
        }

        const key = getAttemptDraftStorageKey(
          fetchedLesson.id,
          targetAttempt.attemptNumber,
        );
        const saved = localStorage.getItem(key);
        if (saved) {
          try {
            const parsedSaved: unknown = JSON.parse(saved);
            if (parsedSaved && typeof parsedSaved === 'object') {
              const record = parsedSaved as {
                ex1?: unknown;
                ex2?: unknown;
                ex3?: unknown;
              };
              setEx1Answers(
                Array.isArray(record.ex1)
                  ? record.ex1.map((v) => String(v ?? ''))
                  : [],
              );
              setEx2Answers(
                Array.isArray(record.ex2)
                  ? record.ex2.map((v) => String(v ?? ''))
                  : [],
              );
              setEx3Answer(
                typeof record.ex3 === 'string' ? record.ex3 : '',
              );
            }
          } catch {
            setEx1Answers([]);
            setEx2Answers([]);
            setEx3Answer('');
          }
        } else {
          setEx1Answers([]);
          setEx2Answers([]);
          setEx3Answer('');
        }

        setLesson(fetchedLesson);
        setAttempt(targetAttempt);
        setLessonContent(parseLessonContent(fetchedLesson, targetAttempt));
        setHydratedKey(key);
      } catch (err) {
        if (!isCancelled) {
          console.error('Failed to load attempt workspace', err);
          setLesson(null);
          setAttempt(null);
          setLessonContent(null);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    void loadWorkspace();

    return () => {
      isCancelled = true;
    };
  }, [lessonId, parsedAttemptNumber, isValidAttemptNumber, navigate]);

  useEffect(() => {
    if (!storageKey || hydratedKey !== storageKey) return;
    const data = { ex1: ex1Answers, ex2: ex2Answers, ex3: ex3Answer };
    localStorage.setItem(storageKey, JSON.stringify(data));
  }, [ex1Answers, ex2Answers, ex3Answer, storageKey, hydratedKey]);

  const handleImageChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        const files = Array.from(e.target.files);
        const newFiles = [...imageFiles, ...files].slice(0, 3);

        const totalSize = newFiles.reduce((acc, file) => acc + file.size, 0);
        if (totalSize > 5 * 1024 * 1024) {
          setImageError(
            'Total image size cannot exceed 5MB. Please choose smaller images.',
          );
          e.target.value = '';
          return;
        }

        imagePreviews.forEach((url) => URL.revokeObjectURL(url));
        setImageFiles(newFiles);
        setImagePreviews(newFiles.map((file) => URL.createObjectURL(file)));
        e.target.value = '';
      }
    },
    [imageFiles, imagePreviews],
  );

  const removeImage = useCallback((indexToRemove: number) => {
    setImageFiles((prevFiles) =>
      prevFiles.filter((_, i) => i !== indexToRemove),
    );
    setImagePreviews((prevPreviews) => {
      if (prevPreviews[indexToRemove]) {
        URL.revokeObjectURL(prevPreviews[indexToRemove]);
      }
      return prevPreviews.filter((_, i) => i !== indexToRemove);
    });
  }, []);

  const handleSubmitExercises = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!lesson || !attempt || submitting) return;

      try {
        setError(null);
        setIsRestrictionError(false);
        setSubmitting(true);

        let ex1Submission: UserSubmission;
        if (
          lessonContent?.exercise1.type === 'subject_conjugation' &&
          Array.isArray(lessonContent?.exercise1.targetWords) &&
          Array.isArray(lessonContent?.exercise1.subjectPronouns) &&
          lessonContent.exercise1.subjectPronouns.length > 0
        ) {
          const activePronouns = lessonContent.exercise1.subjectPronouns;
          const grid: Record<string, string[]> = {};
          lessonContent.exercise1.targetWords.forEach((word, vIdx) => {
            grid[word] = parseConjugationRow(ex1Answers[vIdx], activePronouns);
          });
          ex1Submission = { grid };
        } else {
          ex1Submission = { answers: ex1Answers };
        }

        const exercises: ExerciseSubmissionPayload[] = [
          { exerciseNumber: 1, submission: ex1Submission },
          { exerciseNumber: 2, submission: { answers: ex2Answers } },
          { exerciseNumber: 3, submission: { text: ex3Answer } },
        ];

        await api.submitAttempt(
          lesson.id,
          attempt.attemptNumber,
          { exercises },
          imageFiles.length > 0 ? imageFiles : null,
        );

        localStorage.removeItem(
          getAttemptDraftStorageKey(lesson.id, attempt.attemptNumber),
        );

        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
        });

        navigate(
          `/lessons/${lesson.id}/attempts/${attempt.attemptNumber}/result`,
          { replace: true },
        );
      } catch (err: unknown) {
        console.error('Submission failed', err);
        const { status, message, hasRestriction } = getApiErrorDetails(err);
        if (status === 403 && hasRestriction) {
          setIsRestrictionError(true);
          setError('AI access suspended.');
        } else if (status === 403) {
          setIsRestrictionError(false);
          setError(message || 'Daily lesson correction limit reached.');
        } else {
          setIsRestrictionError(false);
          setError(
            message ||
              'Failed to grade submission. Please check your AI API configuration.',
          );
        }
      } finally {
        await fetchUsage();
        setSubmitting(false);
      }
    },
    [
      lesson,
      attempt,
      submitting,
      lessonContent,
      ex1Answers,
      ex2Answers,
      ex3Answer,
      imageFiles,
      navigate,
      fetchUsage,
    ],
  );

  return {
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
  };
}
