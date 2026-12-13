import React, { useState } from 'react';
import { IconGrammarGazette, IconFleuronPlus, IconTrashShears, IconHazardAlert } from '../../components/icons';
import { useLanguages } from '../../contexts/LanguageContext';
import { useRuleBank } from './hooks/useRuleBank';
import { RuleCard } from './components/RuleCard';
import { RuleModal } from './components/RuleModal';
import { PageHeader, FilterBar, Input, LoadingSpinner, EmptyState, Button, Modal, GenerateRuleLessonModal } from '../../components';
import { Rule } from '../../types';
import './RuleBank.css';

export const RuleBank: React.FC = () => {
  const { targetLanguage } = useLanguages();
  const {
    rules,
    searchQuery,
    setSearchQuery,
    loading,
    isModalOpen,
    editingRule,
    formData,
    updateFormField,
    openAddModal,
    openEditModal,
    closeModal,
    saveRule,
    deleteRule,
  } = useRuleBank();
  const [ruleToDelete, setRuleToDelete] = useState<Rule | null>(null);
  const [deleteAssociatedLessons, setDeleteAssociatedLessons] = useState(false);
  const [deleteAssociatedWords, setDeleteAssociatedWords] = useState(false);
  const [ruleForLessonModal, setRuleForLessonModal] = useState<Rule | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openDeleteRuleModal = (rule: Rule) => {
    setDeleteAssociatedLessons(false);
    setDeleteAssociatedWords(false);
    setRuleToDelete(rule);
  };

  const closeDeleteRuleModal = () => {
    setRuleToDelete(null);
    setDeleteAssociatedLessons(false);
    setDeleteAssociatedWords(false);
  };

  return (
    <div className="rulebank-container">
      <PageHeader
        id="tutorial-rulebank-header"
        icon={<IconGrammarGazette size={40} />}
        title={`${targetLanguage} Grammar Rules`}
        subtitle={
          <>
            <span>All mastered grammar patterns and rules in your bank.</span>
            <br />
            <span>Total: {rules.length} rule{rules.length !== 1 ? 's' : ''}.</span>
          </>
        }
        actions={
          <Button
            variant="primary"
            id="tutorial-rulebank-add-btn"
            onClick={openAddModal}
            icon={<IconFleuronPlus size={18} />}
          >
            <span>Add Custom Rule</span>
          </Button>
        }
      />

      <FilterBar id="tutorial-rulebank-filter">
        <Input
          variant="filter"
          id="rulebank-search-input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          clearable
          onClear={() => setSearchQuery('')}
          placeholder="Search rule title or explanation..."
        />
      </FilterBar>

      <div id="tutorial-rulebank-list">
        {loading ? (
          <LoadingSpinner variant="card" />
        ) : rules.length === 0 ? (
          <EmptyState message="No grammar rules found matching your search." />
        ) : (
          <div className="rules-list-container">
            {rules.map((rule) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                onEdit={openEditModal}
                onDelete={() => openDeleteRuleModal(rule)}
                onGenerateLesson={(targetRule) => setRuleForLessonModal(targetRule)}
              />
            ))}
          </div>
        )}
      </div>

      <RuleModal
        isOpen={isModalOpen}
        onClose={closeModal}
        editingRule={editingRule}
        formData={formData}
        onFieldChange={updateFormField}
        onSubmit={saveRule}
      />

      {/* Generate Practice Lesson Modal */}
      <GenerateRuleLessonModal
        isOpen={ruleForLessonModal !== null}
        rule={
          ruleForLessonModal
            ? { id: ruleForLessonModal.id, title: ruleForLessonModal.title }
            : null
        }
        onClose={() => setRuleForLessonModal(null)}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={ruleToDelete !== null}
        onClose={() => !isDeleting && closeDeleteRuleModal()}
        icon={<IconHazardAlert size={20} />}
        title="Delete Rule"
        maxWidth="440px"
        danger
      >
        <p className="modal-prompt-text">
          Are you sure you want to delete <strong>{ruleToDelete?.title}</strong> from your rule bank? This action cannot be undone.
        </p>
        {(ruleToDelete?._count?.lessons ?? 0) > 0 && (
          <div className="modal-checkbox-group">
            <div className="modal-checkbox-row">
              <input
                type="checkbox"
                id="ruleDeleteAssociatedLessons"
                checked={deleteAssociatedLessons}
                onChange={(e) => setDeleteAssociatedLessons(e.target.checked)}
                disabled={isDeleting}
              />
              <label
                htmlFor="ruleDeleteAssociatedLessons"
                className="modal-checkbox-label"
              >
                Also delete associated lessons (and all their attempts)
              </label>
            </div>
            <div className="modal-checkbox-row">
              <input
                type="checkbox"
                id="ruleDeleteAssociatedWords"
                checked={deleteAssociatedWords}
                onChange={(e) => setDeleteAssociatedWords(e.target.checked)}
                disabled={isDeleting}
              />
              <label
                htmlFor="ruleDeleteAssociatedWords"
                className="modal-checkbox-label"
              >
                Also delete associated words from my Word Bank
              </label>
            </div>
          </div>
        )}
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={closeDeleteRuleModal}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={isDeleting}
            icon={isDeleting ? undefined : <IconTrashShears size={16} />}
            onClick={async () => {
              if (!ruleToDelete) return;
              setIsDeleting(true);
              try {
                await deleteRule(ruleToDelete.id, {
                  deleteAssociatedLessons,
                  deleteAssociatedWords,
                });
                closeDeleteRuleModal();
              } finally {
                setIsDeleting(false);
              }
            }}
          >
            {isDeleting ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default RuleBank;
