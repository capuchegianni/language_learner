import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconChronicle, IconNewDispatch, IconTrashShears, IconHazardAlert } from '../../components/icons';
import { useLanguages } from '../../contexts/LanguageContext';
import { useLessonHistory } from './hooks/useLessonHistory';
import { HistoryFilterBar } from './components/HistoryFilterBar';
import { PageHeader, LessonCard, LoadingSpinner, EmptyState, Button, Modal } from '../../components';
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
  const [deleteAssociatedWords, setDeleteAssociatedWords] = useState(false);
  const [attemptToDelete, setAttemptToDelete] = useState<{
    lesson: Lesson;
    attempt: LessonAttempt;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openDeleteLessonModal = (lesson: Lesson) => {
    setDeleteAssociatedWords(false);
    setLessonToDelete(lesson);
  };

  const closeDeleteLessonModal = () => {
    setLessonToDelete(null);
    setDeleteAssociatedWords(false);
  };

  const attemptLessonTitle =
    attemptToDelete?.lesson.rule?.title ||
    attemptToDelete?.lesson.title ||
    'Untitled Lesson';
  const isSoleAttempt =
    (attemptToDelete?.lesson.attempts?.length ?? 0) <= 1;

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
                onDelete={() => openDeleteLessonModal(lesson)}
                onDeleteAttempt={(targetLesson, attempt) =>
                  setAttemptToDelete({ lesson: targetLesson, attempt })
                }
                isExpandable={true}
              />
            ))}
          </div>
        )}
      </div>

      {/* Delete Lesson Confirmation Modal */}
      <Modal
        isOpen={lessonToDelete !== null}
        onClose={() => !isDeleting && closeDeleteLessonModal()}
        icon={<IconHazardAlert size={20} />}
        title="Delete Lesson"
        maxWidth="440px"
        danger
      >
        <p className="modal-prompt-text">
          Are you sure you want to delete this lesson and all of its attempts? This action cannot be undone.
        </p>
        {((lessonToDelete?.wordsCount ?? 0) > 0 ||
          (lessonToDelete?.words?.length ?? 0) > 0) && (
          <div className="modal-checkbox-row">
            <input
              type="checkbox"
              id="historyDeleteAssociatedWords"
              checked={deleteAssociatedWords}
              onChange={(e) => setDeleteAssociatedWords(e.target.checked)}
              disabled={isDeleting}
            />
            <label
              htmlFor="historyDeleteAssociatedWords"
              className="modal-checkbox-label"
            >
              Also delete associated words from my Word Bank
            </label>
          </div>
        )}
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={closeDeleteLessonModal}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={isDeleting}
            icon={isDeleting ? undefined : <IconTrashShears size={16} />}
            onClick={async () => {
              if (!lessonToDelete) return;
              setIsDeleting(true);
              try {
                await deleteLesson(lessonToDelete.id, deleteAssociatedWords);
                closeDeleteLessonModal();
              } finally {
                setIsDeleting(false);
              }
            }}
          >
            {isDeleting ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </Modal>

      {/* Delete Attempt Confirmation Modal */}
      <Modal
        isOpen={attemptToDelete !== null}
        onClose={() => !isDeleting && setAttemptToDelete(null)}
        icon={<IconHazardAlert size={20} />}
        title="Delete Attempt"
        maxWidth="440px"
        danger
      >
        <p className="modal-prompt-text">
          Are you sure you want to delete{' '}
          <strong>Attempt #{attemptToDelete?.attempt.attemptNumber}</strong> of{' '}
          <strong>{attemptLessonTitle}</strong>?
          {isSoleAttempt
            ? ' Since this is the only attempt, deleting it will also delete the lesson.'
            : ' This action cannot be undone.'}
        </p>
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={() => setAttemptToDelete(null)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={isDeleting}
            icon={isDeleting ? undefined : <IconTrashShears size={16} />}
            onClick={async () => {
              if (!attemptToDelete) return;
              setIsDeleting(true);
              try {
                await deleteAttempt(
                  attemptToDelete.lesson.id,
                  attemptToDelete.attempt.attemptNumber,
                );
                setAttemptToDelete(null);
              } finally {
                setIsDeleting(false);
              }
            }}
          >
            {isDeleting ? 'Deleting...' : 'Delete Attempt'}
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default LessonHistory;
