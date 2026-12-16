import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconChronicle, IconNewDispatch, IconTrashShears, IconHazardAlert } from '../../components/icons';
import { useLanguages } from '../../contexts/LanguageContext';
import { useLessonHistory } from './hooks/useLessonHistory';
import { HistoryFilterBar } from './components/HistoryFilterBar';
import {
  PageHeader,
  LessonCard,
  LoadingSpinner,
  EmptyState,
  Button,
  Modal,
  DeleteLessonModal,
} from '../../components';
import { Lesson, LessonAttempt } from '../../types';
import './LessonHistory.css';

export const LessonHistory: React.FC = () => {
  const { targetLanguage } = useLanguages();
  const navigate = useNavigate();
  const {
    lessons,
    displayedLessons,
    loading,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    deleteLesson,
    deleteAttempt,
  } = useLessonHistory();
  const [lessonToDelete, setLessonToDelete] = useState<Lesson | null>(null);
  const [attemptToDelete, setAttemptToDelete] = useState<{
    lesson: Lesson;
    attempt: LessonAttempt;
  } | null>(null);
  const [isDeletingAttempt, setIsDeletingAttempt] = useState(false);

  const openDeleteAttemptModal = (lesson: Lesson, attempt: LessonAttempt) => {
    setAttemptToDelete({ lesson, attempt });
  };

  const closeDeleteAttemptModal = () => {
    setAttemptToDelete(null);
  };

  const attemptLessonTitle =
    attemptToDelete?.lesson.rule?.title ||
    attemptToDelete?.lesson.title ||
    'Untitled Lesson';

  return (
    <div className="history-container">
      <PageHeader
        id="tutorial-history-header"
        icon={<IconChronicle size={40} />}
        title="Lesson History"
        subtitle={
          <>
            <span>All past generated, submitted, and graded {targetLanguage} lessons.</span>
            <br />
            <span>Total: {lessons.length} lesson{lessons.length !== 1 ? 's' : ''}.</span>
          </>
        }
        actions={
          <Button
            variant="primary"
            onClick={() => navigate('/lessons/new')}
            icon={<IconNewDispatch size={18} />}
          >
            <span>New Lesson</span>
          </Button>
        }
      />

      <HistoryFilterBar
        search={search}
        onSearchChange={setSearch}
        filterStatus={filterStatus}
        onFilterStatusChange={setFilterStatus}
      />

      <div id="tutorial-history-list">
        {loading ? (
          <LoadingSpinner variant="card" />
        ) : displayedLessons.length === 0 ? (
          <EmptyState
            icon={<IconChronicle size={40} />}
            message={
              search || filterStatus
                ? 'No lessons match your search and filter criteria.'
                : 'No lessons yet.'
            }
          />
        ) : (
          <div className="history-list-container">
            {displayedLessons.map((lesson) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                onDelete={() => setLessonToDelete(lesson)}
                onDeleteAttempt={(targetLesson, attempt) =>
                  openDeleteAttemptModal(targetLesson, attempt)
                }
                isExpandable={true}
              />
            ))}
          </div>
        )}
      </div>

      {/* Delete Lesson Confirmation Modal */}
      <DeleteLessonModal
        lesson={lessonToDelete}
        idPrefix="history"
        onClose={() => setLessonToDelete(null)}
        onConfirm={deleteLesson}
      />

      {/* Delete Attempt Confirmation Modal */}
      <Modal
        isOpen={attemptToDelete !== null}
        onClose={() => !isDeletingAttempt && closeDeleteAttemptModal()}
        icon={<IconHazardAlert size={20} />}
        title="Delete Attempt"
        maxWidth="440px"
        danger
      >
        <p className="modal-prompt-text">
          Are you sure you want to delete{' '}
          <strong>Attempt #{attemptToDelete?.attempt.attemptNumber}</strong> of{' '}
          <strong>{attemptLessonTitle}</strong>? The lesson and its exercises will be kept so you can start a new attempt later.
        </p>
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={closeDeleteAttemptModal}
            disabled={isDeletingAttempt}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={isDeletingAttempt}
            icon={isDeletingAttempt ? undefined : <IconTrashShears size={16} />}
            onClick={async () => {
              if (!attemptToDelete) return;
              setIsDeletingAttempt(true);
              try {
                await deleteAttempt(
                  attemptToDelete.lesson.id,
                  attemptToDelete.attempt.attemptNumber,
                );
                closeDeleteAttemptModal();
              } finally {
                setIsDeletingAttempt(false);
              }
            }}
          >
            {isDeletingAttempt ? 'Deleting...' : 'Delete Attempt'}
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default LessonHistory;
