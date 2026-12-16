import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IconChronicle,
  IconDraftingEdit,
  IconTrashShears,
  IconHazardAlert,
  IconFleuronPlus,
} from '../../../components/icons';
import { Rule } from '../../../types';
import { RuleExample } from '../types';
import { IconButton, Card, Button } from '../../../components';

export interface RuleCardProps {
  rule: Rule;
  onEdit: (rule: Rule) => void;
  onDelete: (id: string) => void;
  onGenerateLesson?: (rule: Rule) => void;
}

export const RuleCard: React.FC<RuleCardProps> = ({
  rule,
  onEdit,
  onDelete,
  onGenerateLesson,
}) => {
  const navigate = useNavigate();
  const [isExpanded, setIsExpanded] = useState(false);

  let parsedExamples: RuleExample[] = [];
  try {
    const parsed = JSON.parse(rule.examples || '[]');
    if (Array.isArray(parsed)) {
      parsedExamples = parsed;
    }
  } catch {
    // fallback
  }

  const isLong = (rule.explanation?.length ?? 0) > 300;
  const hasExtraContent = isLong || parsedExamples.length > 0 || Boolean(rule.exceptions);

  const displayedExplanation =
    !isExpanded && isLong
      ? `${rule.explanation.slice(0, 300).trim()}...`
      : rule.explanation;

  const handleToggleExpand = () => {
    if (!hasExtraContent) return;
    setIsExpanded((prev) => !prev);
  };

  return (
    <Card
      className="rule-card"
      isInteractive={hasExtraContent}
      onClick={hasExtraContent ? handleToggleExpand : undefined}
      role={hasExtraContent ? 'button' : undefined}
      tabIndex={hasExtraContent ? 0 : undefined}
      aria-expanded={hasExtraContent ? isExpanded : undefined}
      onKeyDown={
        hasExtraContent
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleToggleExpand();
              }
            }
          : undefined
      }
    >
      <div className="rule-card-header">
        <div className="rule-card-title-group">
          <h3 className="target-text rule-card-title">{rule.title}</h3>
        </div>
        <div
          className="rule-card-actions"
          onClick={(e) => e.stopPropagation()}
        >
          {rule._count && rule._count.lessons > 0 && (
            <Button
              variant="secondary"
              onClick={() =>
                navigate(`/history?q=${encodeURIComponent(rule.title)}`)
              }
              title={`View ${rule._count.lessons} linked lesson(s)`}
            >
              <IconChronicle size={14} />
              <span>
                {rule._count.lessons} Lesson
                {rule._count.lessons !== 1 ? 's' : ''}
              </span>
            </Button>
          )}
          {onGenerateLesson && (
            <IconButton
              variant="secondary"
              onClick={() => onGenerateLesson(rule)}
              title={`Generate a new practice lesson for ${rule.title}`}
              aria-label={`Generate a new practice lesson for ${rule.title}`}
              icon={<IconFleuronPlus size={16} />}
            />
          )}
          <IconButton
            variant="edit"
            onClick={() => onEdit(rule)}
            title="Edit grammar rule"
            aria-label={`Edit rule: ${rule.title}`}
            icon={<IconDraftingEdit />}
          />
          <IconButton
            variant="delete"
            onClick={() => onDelete(rule.id)}
            title="Delete grammar rule"
            aria-label={`Delete rule: ${rule.title}`}
            icon={<IconTrashShears />}
          />
        </div>
      </div>

      <div className="rule-explanation-body">
        {displayedExplanation
          ?.split(/\n\s*\n|(?=(?:^|\n)\s*\d+\.\s+)/)
          .map((part) => part.trim())
          .filter(Boolean)
          .map((section, idx) => (
            <p key={idx} className="rule-explanation-paragraph">
              {section}
            </p>
          ))}
      </div>

      {isExpanded && (
        <>
          {parsedExamples.length > 0 && (
            <div className="rule-examples-container">
              <h4 className="rule-examples-label">Examples:</h4>
              <div className="rule-examples-list">
                {parsedExamples.map((ex, idx) => (
                  <div key={idx} className="rule-example-box">
                    <div className="target-text rule-example-target">
                      {ex.targetLanguage}
                    </div>
                    {ex.nativeLanguage && (
                      <div className="rule-example-native">
                        {ex.nativeLanguage}
                      </div>
                    )}
                    {ex.explanation && (
                      <div className="rule-example-expl">
                        {ex.explanation}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {rule.exceptions && (
            <div className="rule-exceptions-box">
              <div className="rule-exceptions-header">
                <IconHazardAlert size={16} />
                <span>Note / Exceptions</span>
              </div>
              <p className="rule-exceptions-text">{rule.exceptions}</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
};

