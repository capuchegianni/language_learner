import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { UsageInfo } from '../../types';
import { Modal } from '../Modal';
import { Button } from '../Button';
import { Pill } from '../Pill';
import { LoadingSpinner } from '../LoadingSpinner';
import { IconNewDispatch, IconHazardAlert, IconInfoNotice } from '../icons';
import './GenerateRuleLessonModal.css';

export interface GenerateRuleLessonModalProps {
  isOpen: boolean;
  rule: { id: string; title: string } | null;
  onClose: () => void;
  usageInfo?: UsageInfo | null;
}

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: { message?: string; restriction?: unknown };
  };
}

function getApiErrorDetails(err: unknown) {
  if (!err || typeof err !== 'object') return { hasRestriction: false };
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

export const GenerateRuleLessonModal: React.FC<GenerateRuleLessonModalProps> = ({
  isOpen,
  rule,
  onClose,
  usageInfo,
}) => {
  const navigate = useNavigate();
  const [fetchedUsage, setFetchedUsage] = useState<UsageInfo | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setIsGenerating(false);
    if (usageInfo) return;

    let isCancelled = false;
    const loadUsage = async () => {
      try {
        setLoadingUsage(true);
        const data = await api.getUsage();
        if (!isCancelled) setFetchedUsage(data);
      } catch {
        // Usage display is advisory; backend still enforces quota/restrictions on generate
      } finally {
        if (!isCancelled) setLoadingUsage(false);
      }
    };

    void loadUsage();
    return () => {
      isCancelled = true;
    };
  }, [isOpen, rule?.id, usageInfo]);

  const effectiveUsage = usageInfo ?? fetchedUsage;
  const isCustomPlan = effectiveUsage?.isCustom ?? false;
  const lessonGenUsage = effectiveUsage?.usage.LESSON_GENERATION;
  const isRestricted =
    !isCustomPlan &&
    Boolean(effectiveUsage?.isRestricted || effectiveUsage?.restriction);
  const restriction = effectiveUsage?.restriction;

  const isLessonGenLimitReached =
    !isCustomPlan &&
    lessonGenUsage?.limit !== null &&
    lessonGenUsage?.limit !== undefined &&
    lessonGenUsage.used >= lessonGenUsage.limit;

  const handleGenerate = async () => {
    if (!rule || isGenerating || isRestricted || isLessonGenLimitReached) return;
    try {
      setError(null);
      setIsGenerating(true);
      const lesson = await api.generateLesson({ ruleId: rule.id, isReview: true });
      onClose();
      navigate(`/lessons/${lesson.id}/attempts/1`);
    } catch (err: unknown) {
      const { status, message, hasRestriction } = getApiErrorDetails(err);
      if (status === 403) {
        setError(
          hasRestriction
            ? 'AI access suspended.'
            : message || 'Daily lesson generation limit reached.',
        );
      } else {
        setError(
          message ||
            'Failed to generate practice lesson. Please check your AI API configuration.',
        );
      }
      if (!usageInfo) {
        try {
          setFetchedUsage(await api.getUsage());
        } catch {
          // ignore secondary refresh failure
        }
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isGenerating) onClose();
      }}
      icon={<IconNewDispatch size={20} />}
      title="New Practice Lesson"
      maxWidth="480px"
      contentClassName="generate-rule-modal-content"
      closeOnBackdropClick={!isGenerating}
      closeOnEscape={!isGenerating}
      footer={
        <>
          <Button
            variant="secondary"
            fullWidth
            onClick={onClose}
            disabled={isGenerating}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            fullWidth
            onClick={handleGenerate}
            disabled={
              !rule ||
              isGenerating ||
              loadingUsage ||
              isRestricted ||
              isLessonGenLimitReached
            }
            icon={!isGenerating ? <IconNewDispatch size={16} /> : undefined}
          >
            {isGenerating ? (
              <LoadingSpinner
                variant="button"
                size={16}
                message="Generating Practice Lesson..."
              />
            ) : isRestricted ? (
              'AI Access Restricted'
            ) : isLessonGenLimitReached ? (
              `Daily Limit Reached (${lessonGenUsage?.used}/${lessonGenUsage?.limit})`
            ) : (
              'Generate Practice Lesson'
            )}
          </Button>
        </>
      }
    >
      <div className="generate-rule-modal-body">
        {rule && (
          <div className="generate-rule-target-box">
            <div className="generate-rule-target-header">
              <span className="generate-rule-target-label">Selected Grammar Rule</span>
              <Pill variant="info" isStamp>
                Review
              </Pill>
            </div>
            <div className="generate-rule-target-title target-text">{rule.title}</div>
          </div>
        )}

        <p className="generate-rule-description">
          Generate new targeted exercises for this rule using your{' '}
          <strong>known vocabulary</strong> while focusing on your weak spots.
        </p>

        <div className="generate-rule-credit-note">
          <IconInfoNotice size={16} />
          <span>
            This uses <strong>1 Lesson Generation</strong> credit.
          </span>
        </div>

        {loadingUsage && !effectiveUsage && (
          <LoadingSpinner variant="inline" size={16} message="Checking daily quota..." />
        )}

        {!isCustomPlan && effectiveUsage && (
          <div className="generate-rule-quota-bar">
            <span>
              Daily Quota:{' '}
              <strong>
                {lessonGenUsage?.used ?? 0} / {lessonGenUsage?.limit ?? 2}
              </strong>{' '}
              lessons used
            </span>
            <span>Resets at 00:00 UTC</span>
          </div>
        )}

        {isLessonGenLimitReached && (
          <div className="generate-rule-alert-banner" role="alert">
            <IconHazardAlert size={16} />
            <span>
              Daily lesson generation limit reached ({lessonGenUsage?.used}/
              {lessonGenUsage?.limit}). Resets at midnight UTC.
            </span>
          </div>
        )}

        {isRestricted && (
          <div className="generate-rule-alert-banner" role="alert">
            <IconHazardAlert size={18} />
            <div className="generate-rule-alert-content">
              <strong>AI Access Suspended</strong>
              <span className="generate-rule-alert-sub">
                {restriction?.isPermanent || !restriction?.blockedUntil
                  ? 'This restriction is permanent. Contact administration for review.'
                  : `Active until ${new Date(restriction.blockedUntil).toLocaleString()}.`}
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="generate-rule-alert-banner" role="alert">
            <IconHazardAlert size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default GenerateRuleLessonModal;
