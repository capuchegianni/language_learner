import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconChronicle, IconManiculeRight } from '../../../components/icons';
import { Lesson, DashboardStats } from '../../../types';
import {
  LoadingSpinner,
  EmptyState,
  LessonCard,
  Button,
  Card,
  DeleteLessonModal,
} from '../../../components';

export interface RecentLessonsListProps {
  stats: DashboardStats | null;
  loading: boolean;
  onDeleteLesson: (
    id: string,
    deleteAssociatedWords?: boolean,
    deleteAssociatedRule?: boolean,
  ) => Promise<void>;
}

export const RecentLessonsList: React.FC<RecentLessonsListProps> = ({
  stats,
  loading,
  onDeleteLesson,
}) => {
  const navigate = useNavigate();
  const [lessonToDelete, setLessonToDelete] = useState<Lesson | null>(null);

  if (loading) {
    return (
      <div className="dashboard-recent-column">
        <h2 className="dashboard-section-title">Recent Lessons</h2>
        <LoadingSpinner variant="card" />
      </div>
    );
  }

  const recentLessons = stats?.recentLessons || [];

  if (recentLessons.length === 0) {
    return (
      <div className="dashboard-recent-column">
        <h2 className="dashboard-section-title">Recent Lessons</h2>
        <EmptyState
          icon={<IconChronicle size={40} />}
          message="No lessons generated yet."
          action={
            <Button
              variant="primary"
              onClick={() => navigate('/lessons/new')}
            >
              Create Your First Lesson
            </Button>
          }
        />
      </div>
    );
  }

  const displayedLessons = recentLessons.slice(
    0,
    recentLessons.length >= 3 ? 2 : recentLessons.length,
  );

  return (
    <div className="dashboard-recent-column">
      <h2 className="dashboard-section-title">Recent Lessons</h2>

      <div className="dashboard-cards-stack">
        {displayedLessons.map((lesson: Lesson) => (
          <LessonCard
            key={lesson.id}
            lesson={lesson}
            isTitleTruncated
            isExpandable={false}
            onDelete={() => setLessonToDelete(lesson)}
          />
        ))}

        {recentLessons.length >= 3 && (
          <Card
            isInteractive
            className="quick-hub-card"
            onClick={() => navigate('/history')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/history');
              }
            }}
          >
            <div className="quick-hub-card-content">
              <div className="quick-hub-icon">
                <IconChronicle size={24} />
              </div>
              <div className="quick-hub-text">
                <h3 className="quick-hub-title">View All Past Lessons</h3>
                <p className="quick-hub-desc">
                  Browse full history, scores, submissions, and detailed feedback.
                </p>
              </div>
              <div className="quick-hub-arrow-wrapper">
                <IconManiculeRight size={18} className="quick-hub-arrow" />
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <DeleteLessonModal
        lesson={lessonToDelete}
        idPrefix="dashboard"
        onClose={() => setLessonToDelete(null)}
        onConfirm={onDeleteLesson}
      />
    </div>
  );
};
