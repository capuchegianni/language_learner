import React, { useEffect, useState } from 'react';
import { IconHazardAlert, IconTrashShears } from '../icons';
import { getLessonWordsCount } from '../../services/lesson-adapter';
import { Lesson } from '../../types';
import { Button } from '../Button';
import { Modal } from '../Modal';

export interface DeleteLessonModalProps {
  lesson: Lesson | null;
  idPrefix: string;
  onClose: () => void;
  onConfirm: (
    lessonId: string,
    deleteAssociatedWords: boolean,
    deleteAssociatedRule: boolean,
  ) => Promise<void>;
}

export const DeleteLessonModal: React.FC<DeleteLessonModalProps> = ({
  lesson,
  idPrefix,
  onClose,
  onConfirm,
}) => {
  const [deleteAssociatedWords, setDeleteAssociatedWords] = useState(false);
  const [deleteAssociatedRule, setDeleteAssociatedRule] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setDeleteAssociatedWords(false);
    setDeleteAssociatedRule(false);
  }, [lesson?.id]);

  const hasAssociatedWords = lesson ? getLessonWordsCount(lesson) > 0 : false;
  const isOnlyLessonForRule = Boolean(
    lesson?.ruleId && lesson.rule && (lesson.rule._count?.lessons ?? 0) <= 1,
  );
  const hasAnyOption = hasAssociatedWords || isOnlyLessonForRule;

  const handleClose = () => {
    if (isDeleting) return;
    setDeleteAssociatedWords(false);
    setDeleteAssociatedRule(false);
    onClose();
  };

  const handleConfirm = async () => {
    if (!lesson || isDeleting) return;
    setIsDeleting(true);
    try {
      await onConfirm(lesson.id, deleteAssociatedWords, deleteAssociatedRule);
      setDeleteAssociatedWords(false);
      setDeleteAssociatedRule(false);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={lesson !== null}
      onClose={handleClose}
      icon={<IconHazardAlert size={20} />}
      title="Delete Lesson"
      maxWidth="440px"
      danger
    >
      <p className="modal-prompt-text">
        Are you sure you want to delete this lesson and all of its attempts? This action cannot be undone.
      </p>
      {hasAnyOption && (
        <div className="modal-checkbox-group">
          {hasAssociatedWords && (
            <div className="modal-checkbox-row">
              <input
                type="checkbox"
                id={`${idPrefix}DeleteAssociatedWords`}
                checked={deleteAssociatedWords}
                onChange={(e) => setDeleteAssociatedWords(e.target.checked)}
                disabled={isDeleting}
              />
              <label
                htmlFor={`${idPrefix}DeleteAssociatedWords`}
                className="modal-checkbox-label"
              >
                Also delete associated words from my Word Bank
              </label>
            </div>
          )}
          {isOnlyLessonForRule && lesson?.rule && (
            <div className="modal-checkbox-row">
              <input
                type="checkbox"
                id={`${idPrefix}DeleteAssociatedRule`}
                checked={deleteAssociatedRule}
                onChange={(e) => setDeleteAssociatedRule(e.target.checked)}
                disabled={isDeleting}
              />
              <label
                htmlFor={`${idPrefix}DeleteAssociatedRule`}
                className="modal-checkbox-label"
              >
                Also delete associated rule ({lesson.rule.title}) from my Rule Bank
              </label>
            </div>
          )}
        </div>
      )}
      <div className="modal-actions">
        <Button
          variant="secondary"
          onClick={handleClose}
          disabled={isDeleting}
        >
          Cancel
        </Button>
        <Button
          variant="danger"
          disabled={isDeleting}
          icon={isDeleting ? undefined : <IconTrashShears size={16} />}
          onClick={handleConfirm}
        >
          {isDeleting ? 'Deleting...' : 'Delete'}
        </Button>
      </div>
    </Modal>
  );
};

export default DeleteLessonModal;
