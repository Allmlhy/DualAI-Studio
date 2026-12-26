import React from 'react';
import {
  Clock,
  Cpu,
  FolderGit2,
  Hash,
  Info,
  MessageSquareText,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { Agent, Model, Task } from '../types/studio';
import { formatDateTime, formatRelativeTime } from '../utils/format';
import { DONE_CAVEAT_TEXT, getStatusMeta } from '../utils/status';
import { formatSelectionDisplay } from '../utils/workspace';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';

interface TaskDetailContentProps {
  task: Task;
  models: Record<Agent, Model[]>;
  onReuse: (task: Task) => void;
}

export const TaskDetailContent: React.FC<TaskDetailContentProps> = ({
  task,
  models,
  onReuse,
}) => {
  const statusMeta = getStatusMeta(task.status);
  const codexInfo = formatSelectionDisplay(models.codex, task.codex);
  const agInfo = formatSelectionDisplay(models.antigravity, task.antigravity);

  return (
    <div className="task-detail-body">
      <div className="task-detail-head">
        <div className="task-detail-badges">
          <StatusBadge status={task.status} size="md" />
          <span className={`mode-badge is-${task.mode}`}>
            {task.mode === 'dual' ? '双人协作 Dual' : '单人模式 Solo'}
          </span>
        </div>
        <button
          type="button"
          className="reuse-btn"
          onClick={() => onReuse(task)}
          title="将此任务的项目、模式、模型与提示词载入控制台发送台（不会自动发送）"
        >
          <RotateCcw size={13} />
          <span>复用此任务</span>
        </button>
      </div>

      {statusMeta.hasDoneCaveat && (
        <div className="done-caveat-box" role="note">
          <Info size={14} className="caveat-icon" />
          <span>{DONE_CAVEAT_TEXT}</span>
        </div>
      )}

      {/* Key metadata grid */}
      <div className="detail-meta-grid">
        <div className="detail-meta-item">
          <span className="detail-meta-label">
            <FolderGit2 size={12} />
            <span>项目</span>
          </span>
          <span className="detail-meta-value" title={task.projectId}>
            {task.projectName || task.projectId || '—'}
          </span>
        </div>

        <div className="detail-meta-item">
          <span className="detail-meta-label">
            <Clock size={12} />
            <span>创建时间</span>
          </span>
          <span className="detail-meta-value mono" title={task.createdAt}>
            {formatDateTime(task.createdAt)}
            <span className="detail-rel">（{formatRelativeTime(task.createdAt)}）</span>
          </span>
        </div>

        <div className="detail-meta-item">
          <span className="detail-meta-label">
            <Terminal size={12} />
            <span>主会话 Session ID</span>
          </span>
          <span className="detail-meta-value mono detail-copy-row">
            <span className="detail-id-text" title={task.sessionId}>
              {task.sessionId || '—'}
            </span>
            {task.sessionId && <CopyButton value={task.sessionId} title="复制 Session ID" compact />}
          </span>
        </div>

        <div className="detail-meta-item">
          <span className="detail-meta-label">
            <Hash size={12} />
            <span>任务 ID</span>
          </span>
          <span className="detail-meta-value mono detail-copy-row">
            <span className="detail-id-text" title={task.id}>
              {task.id || '—'}
            </span>
            {task.id && <CopyButton value={task.id} title="复制任务 ID" compact />}
          </span>
        </div>
      </div>

      {/* Model Config */}
      <div className="detail-models-row">
        <div className="detail-model-chip is-codex">
          <div className="detail-model-head">
            <Cpu size={12} />
            <span>Codex</span>
            {!codexInfo.isAvailable && task.codex.model && (
              <span className="retired-tag" title="该模型当前未出现在本机可用列表">
                当前未列示
              </span>
            )}
          </div>
          <div className="detail-model-name">{codexInfo.modelLabel}</div>
          <div className="detail-model-sub mono">
            {task.codex.model || '—'}
            {codexInfo.effortLabel ? ` · ${codexInfo.effortLabel}` : ''}
          </div>
        </div>

        <div className={`detail-model-chip ${task.mode === 'dual' ? 'is-ag' : 'is-muted'}`}>
          <div className="detail-model-head">
            <Sparkles size={12} />
            <span>Antigravity</span>
            {task.mode === 'dual' && !agInfo.isAvailable && task.antigravity.model && (
              <span className="retired-tag" title="该模型当前未出现在本机可用列表">
                当前未列示
              </span>
            )}
          </div>
          {task.mode === 'dual' ? (
            <>
              <div className="detail-model-name">{agInfo.modelLabel}</div>
              <div className="detail-model-sub mono">
                {task.antigravity.model || '—'}
                {agInfo.effortLabel ? ` · ${agInfo.effortLabel}` : ''}
              </div>
            </>
          ) : (
            <>
              <div className="detail-model-name">未启用</div>
              <div className="detail-model-sub">单人模式忽略协作模型</div>
            </>
          )}
        </div>
      </div>

      {/* Status message if present */}
      {task.message && (
        <div className="detail-section">
          <div className="detail-section-header">
            <span className="detail-section-title">
              <MessageSquareText size={13} />
              <span>状态说明</span>
            </span>
          </div>
          <div className="detail-message-box">{task.message}</div>
        </div>
      )}

      {/* Full Prompt */}
      <div className="detail-section">
        <div className="detail-section-header">
          <span className="detail-section-title">
            <span>任务提示词</span>
            <span className="mono count-chip">{task.prompt.trim().length} 字</span>
          </span>
          <CopyButton value={task.prompt} label="复制全文" title="复制任务提示词" compact />
        </div>
        <pre className="detail-prompt-box">{task.prompt}</pre>
      </div>
    </div>
  );
};
