import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconFleuronPlus, IconTrashShears } from '../icons';
import { api } from '../../services/api';
import { getOpenAttempt } from '../../services/lesson-adapter';
import { Lesson, LessonAttempt, LessonStatus } from '../../types';
import { Pill, PillVariant } from '../Pill';
import { Button, IconButton } from '../Button';

export interface AttemptHistoryDrawerProps {
  lesson: Lesson;
  lessonTitle: string;
  attempts: LessonAttempt[];
  onRetry?: (lesson: Lesson) => void | Promise<void>;
  onDeleteAttempt?: (lesson: Lesson, attempt: LessonAttempt) => void | Promise<void>;
  getStatusPillVariant: (status: LessonStatus) => PillVariant;
  getScoreVariant: (score: number) => PillVariant;
  getAttemptPath: (lessonId: string, attempt: LessonAttempt) => string;
}

export const AttemptHistoryDrawer: React.FC<AttemptHistoryDrawerProps> = ({
  lesson,
  lessonTitle,
  attempts,
  onRetry,
  onDeleteAttempt,
  getStatusPillVariant,
  getScoreVariant,
  getAttemptPath,
}) => {
  const navigate = useNavigate();
  const [isStarting, setIsStarting] = useState(false);
  const hasOpenAttempt = Boolean(getOpenAttempt(lesson));
  const sortedAttempts = [...attempts].sort(
    (a, b) => b.attemptNumber - a.attemptNumber,
  );

  const handleNewAttempt = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isStarting || hasOpenAttempt) return;

    if (onRetry) {
      try {
        setIsStarting(true);
        await onRetry(lesson);
      } finally {
        setIsStarting(false);
      }
      return;
    }

    try {
      setIsStarting(true);
      const attempt = await api.startOrResumeAttempt(lesson.id);
      navigate(`/lessons/${lesson.id}/attempts/${attempt.attemptNumber}`);
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <div
      className="lesson-card-attempts-drawer"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="lesson-card-attempts-heading">
        Attempt History ({attempts.length})
      </div>
      <Button
        variant="secondary"
        size="sm"
        fullWidth
        onClick={handleNewAttempt}
        disabled={hasOpenAttempt || isStarting}
        title={
          hasOpenAttempt
            ? 'Complete the current open attempt before starting a new one'
            : 'Start a new attempt'
        }
        icon={<IconFleuronPlus size={14} />}
      >
        {isStarting ? 'Starting Attempt...' : 'New Attempt'}
      </Button>
      <div className="lesson-card-attempts-list">
        {sortedAttempts.length === 0 ? (
          <div className="lesson-card-attempts-empty">
            No attempts yet. Start a new attempt to practice these exercises.
          </div>
        ) : (
          sortedAttempts.map((attempt) => {
            const attemptDate = new Date(
              attempt.completedAt || attempt.createdAt,
            ).toLocaleDateString();

            return (
              <div
                key={attempt.id}
                className="lesson-card-attempt-row"
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(getAttemptPath(lesson.id, attempt));
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    navigate(getAttemptPath(lesson.id, attempt));
                  }
                }}
                aria-label={`Open Attempt #${attempt.attemptNumber} for ${lessonTitle}`}
              >
                <div className="lesson-card-attempt-info">
                  <span className="lesson-card-attempt-number">
                    Attempt #{attempt.attemptNumber}
                  </span>
                  <span className="lesson-card-attempt-date">{attemptDate}</span>
                </div>

                <div className="lesson-card-attempt-right">
                  {attempt.status === 'GRADED' &&
                  attempt.overallScore !== null &&
                  attempt.overallScore !== undefined ? (
                    <Pill variant={getScoreVariant(attempt.overallScore)} isStamp>
                      {attempt.overallScore}% Score
                    </Pill>
                  ) : (
                    <Pill variant={getStatusPillVariant(attempt.status)} isStamp>
                      {attempt.status}
                    </Pill>
                  )}

                  {onDeleteAttempt && (
                    <IconButton
                      variant="delete"
                      size="sm"
                      iconSize={16}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAttempt(lesson, attempt);
                      }}
                      title={`Delete Attempt #${attempt.attemptNumber}`}
                      aria-label={`Delete Attempt #${attempt.attemptNumber} of ${lessonTitle}`}
                      icon={<IconTrashShears size={16} />}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
