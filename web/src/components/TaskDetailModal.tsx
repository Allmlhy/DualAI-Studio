import React from 'react';
import { useModal } from '../hooks/useModal';
import { X } from 'lucide-react';
import type { Agent, Model, Task } from '../types/studio';
import { TaskDetailContent } from './TaskDetailContent';

interface TaskDetailModalProps {
  task: Task | null;
  models: Record<Agent, Model[]>;
  onClose: () => void;
  onReuse: (task: Task) => void;
}

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({
  task,
  models,
  onClose,
  onReuse,
}) => {
  const dialog = useModal(Boolean(task));

  if (!task) return null;

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-detail-modal-title"
      onClick={onClose}
    >
      <div className="modal-card detail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="task-detail-modal-title" className="modal-title">
            任务详情
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="关闭任务详情"
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <TaskDetailContent
            task={task}
            models={models}
            onReuse={(t) => {
              onClose();
              onReuse(t);
            }}
          />
        </div>
      </div>
    </dialog>
  );
};
