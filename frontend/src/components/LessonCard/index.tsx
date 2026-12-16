import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconTrashShears } from '../icons';
import { api } from '../../services/api';
import { getLatestAttempt, getLessonWordsCount } from '../../services/lesson-adapter';
import { Lesson, LessonAttempt, LessonStatus } from '../../types';
import { Pill, PillVariant } from '../Pill';
import { IconButton } from '../Button';
import { Card } from '../Card';
import { AttemptHistoryDrawer } from './AttemptHistoryDrawer';
import './LessonCard.css';

export interface LessonCardProps {
  lesson: Lesson;
  onDelete?: (e: React.MouseEvent, id: string) => void | Promise<void>;
  onRetry?: (lesson: Lesson) => void | Promise<void>;
  onDeleteAttempt?: (lesson: Lesson, attempt: LessonAttempt) => void | Promise<void>;
  isTitleTruncated?: boolean;
  isExpandable?: boolean;
  onClick?: (lesson: Lesson) => void;
  className?: string;
}

const getStatusPillVariant = (status: LessonStatus): PillVariant => {
  switch (status) {
    case 'GRADED':
      return 'success';
    case 'SUBMITTED':
      return 'primary';
    case 'GENERATED':
    default:
      return 'warning';
  }
};

const getScoreVariant = (score: number): PillVariant => {
  if (score >= 75) return 'success';
  if (score >= 25) return 'warning';
  return 'danger';
};

const getAttemptPath = (lessonId: string, attempt: LessonAttempt): string => {
  return attempt.status === 'GRADED'
    ? `/lessons/${lessonId}/attempts/${attempt.attemptNumber}/result`
    : `/lessons/${lessonId}/attempts/${attempt.attemptNumber}`;
};

export const LessonCard: React.FC<LessonCardProps> = ({
  lesson,
  onDelete,
  onRetry,
  onDeleteAttempt,
  isTitleTruncated = false,
  isExpandable = false,
  onClick,
  className = '',
}) => {
  const navigate = useNavigate();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isStartingAttempt, setIsStartingAttempt] = useState(false);

  const latestAttempt = getLatestAttempt(lesson);
  const attempts = lesson.attempts ?? [];
  const hasMultipleAttempts = attempts.length > 1;
  const hasNoAttempts = attempts.length === 0;
  const hasScore =
    latestAttempt?.status === 'GRADED' &&
    latestAttempt.overallScore !== null &&
    latestAttempt.overallScore !== undefined;

  const handleClick = async () => {
    if (onClick) {
      onClick(lesson);
      return;
    }

    if (isExpandable) {
      setIsExpanded((prev) => !prev);
      return;
    }

    if (latestAttempt) {
      navigate(getAttemptPath(lesson.id, latestAttempt));
      return;
    }

    if (isStartingAttempt) return;
    try {
      setIsStartingAttempt(true);
      if (onRetry) {
        await onRetry(lesson);
      } else {
        const attempt = await api.startOrResumeAttempt(lesson.id);
        navigate(`/lessons/${lesson.id}/attempts/${attempt.attemptNumber}`);
      }
    } finally {
      setIsStartingAttempt(false);
    }
  };

  const title = lesson.rule?.title || lesson.title || 'Untitled Lesson';
  const formattedDate = new Date(lesson.createdAt).toLocaleDateString();

  return (
    <Card
      className={`lesson-card ${isTitleTruncated ? 'lesson-card--truncate-title' : ''} ${className}`.trim()}
      onClick={handleClick}
      role="button"
      isInteractive
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
      aria-label={`Lesson: ${title}`}
      aria-expanded={isExpandable ? isExpanded : undefined}
    >
      <div className="lesson-card-main">
        <div className="lesson-card-info">
          <div className="lesson-card-title-row">
            <span
              className="target-text lesson-card-title"
              title={isTitleTruncated ? title : undefined}
            >
              {title}
            </span>
            {(lesson.isReview || hasScore) && (
              <div className="lesson-card-pills">
                {lesson.isReview && (
                  <Pill variant="info" isStamp>
                    Review
                  </Pill>
                )}
                {hasScore && (
                  <Pill
                    variant={getScoreVariant(latestAttempt.overallScore!)}
                    isStamp
                    heavyBorder
                    className="lesson-card-mobile-score"
                  >
                    {latestAttempt.overallScore}% Score
                  </Pill>
                )}
              </div>
            )}
          </div>

          <div className="lesson-card-meta-row">
            <div className="lesson-card-meta">
              <span>{formattedDate}</span>
              {getLessonWordsCount(lesson) > 0 && (
                <>
                  <span>•</span>
                  <span>
                    {getLessonWordsCount(lesson)} {getLessonWordsCount(lesson) === 1 ? 'Word' : 'Words'}
                  </span>
                </>
              )}
              {hasNoAttempts && (
                <>
                  <span>•</span>
                  <span>No Attempts</span>
                </>
              )}
              {hasMultipleAttempts && (
                <>
                  <span>•</span>
                  <span>{attempts.length} Attempts</span>
                </>
              )}
            </div>

            {onDelete && (
              <IconButton
                className="lesson-card-delete-mobile"
                variant="delete"
                size="sm"
                iconSize={16}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(e, lesson.id);
                }}
                title="Delete lesson"
                aria-label={`Delete lesson: ${title}`}
                icon={<IconTrashShears size={16} />}
              />
            )}
          </div>
        </div>

        {(hasScore || onDelete) && (
          <div className="lesson-card-actions">
            {hasScore && (
              <Pill
                variant={getScoreVariant(latestAttempt.overallScore!)}
                isStamp
                heavyBorder
              >
                {latestAttempt.overallScore}% Score
              </Pill>
            )}

            {onDelete && (
              <IconButton
                variant="delete"
                size="sm"
                iconSize={16}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(e, lesson.id);
                }}
                title="Delete lesson"
                aria-label={`Delete lesson: ${title}`}
                icon={<IconTrashShears size={16} />}
              />
            )}
          </div>
        )}
      </div>

      {isExpandable && isExpanded && (
        <AttemptHistoryDrawer
          lesson={lesson}
          lessonTitle={title}
          attempts={attempts}
          onRetry={onRetry}
          onDeleteAttempt={onDeleteAttempt}
          getStatusPillVariant={getStatusPillVariant}
          getScoreVariant={getScoreVariant}
          getAttemptPath={getAttemptPath}
        />
      )}
    </Card>
  );
};

export default LessonCard;
