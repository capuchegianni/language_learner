import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api';
import { Lesson } from '../../../types';

export interface UseLessonHistoryReturn {
  lessons: Lesson[];
  displayedLessons: Lesson[];
  loading: boolean;
  search: string;
  setSearch: (search: string) => void;
  filterStatus: string;
  setFilterStatus: (status: string) => void;
  deleteLesson: (
    id: string,
    deleteAssociatedWords?: boolean,
    deleteAssociatedRule?: boolean,
  ) => Promise<void>;
  deleteAttempt: (lessonId: string, attemptNumber: number) => Promise<void>;
}

function clearLessonDraftKeys(lessonId: string) {
  const prefix = `lesson_attempt_answers_${lessonId}_`;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(prefix)) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
}

export function useLessonHistory(): UseLessonHistoryReturn {
  const [searchParams] = useSearchParams();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>(searchParams.get('q') || '');
  const [filterStatus, setFilterStatus] = useState<string>(
    searchParams.get('status') || '',
  );

  useEffect(() => {
    const statusParam = searchParams.get('status') || '';
    const qParam = searchParams.get('q') || '';
    setFilterStatus(statusParam);
    setSearch(qParam);
  }, [searchParams]);

  const loadLessons = useCallback(async (q?: string, status?: string) => {
    try {
      setLoading(true);
      const data = await api.getLessons({
        q: q || undefined,
        status: status || undefined,
      });
      setLessons(data);
    } catch (err) {
      console.error('Failed to load lessons', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLessons(search, filterStatus);
  }, [search, filterStatus, loadLessons]);

  const deleteLesson = useCallback(
    async (
      id: string,
      deleteAssociatedWords = false,
      deleteAssociatedRule = false,
    ) => {
      try {
        await api.deleteLesson(id, deleteAssociatedWords, deleteAssociatedRule);
        clearLessonDraftKeys(id);
        await loadLessons(search, filterStatus);
      } catch (err) {
        console.error('Failed to delete lesson', err);
      }
    },
    [search, filterStatus, loadLessons],
  );

  const deleteAttempt = useCallback(
    async (lessonId: string, attemptNumber: number) => {
      try {
        await api.deleteAttempt(lessonId, attemptNumber);
        localStorage.removeItem(
          `lesson_attempt_answers_${lessonId}_${attemptNumber}`,
        );
        await loadLessons(search, filterStatus);
      } catch (err) {
        console.error('Failed to delete attempt', err);
      }
    },
    [search, filterStatus, loadLessons],
  );

  const displayedLessons = useMemo(() => {
    const q = search.toLowerCase().trim();
    return lessons.filter((lesson) => {
      const title = (lesson.rule?.title || lesson.title || '').toLowerCase();
      const matchesSearch = !q || title.includes(q);
      const matchesStatus =
        !filterStatus ||
        Boolean(
          lesson.attempts?.some(
            (a) => a.status.toUpperCase() === filterStatus.toUpperCase(),
          ),
        );
      return matchesSearch && matchesStatus;
    });
  }, [lessons, search, filterStatus]);

  return {
    lessons,
    displayedLessons,
    loading,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    deleteLesson,
    deleteAttempt,
  };
}
