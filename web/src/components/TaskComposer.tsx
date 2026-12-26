import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eraser,
  GitCompare,
  Info,
  RefreshCw,
  Send,
  User,
  Users,
  X,
} from 'lucide-react';
import type { Agent, Model, Project, Selection, Task, TaskMode } from '../types/studio';
import { shortId, shortSha } from '../utils/format';
import type { AgentStatusSummary, ResolvedProjectWorkspaces } from '../utils/workspace';
import { AgentSelector } from './AgentSelector';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';

export const PROMPT_MAX_LENGTH = 3000;

export interface SubmitFeedback {
  type: 'success' | 'error' | 'uncertain';
  message: string;
  task?: Task;
}

interface TaskComposerProps {
  online: boolean;
  activeProject: Project | null;
  resolvedWorkspaces: ResolvedProjectWorkspaces;
  mode: TaskMode;
  onChangeMode: (mode: TaskMode) => void;
  models: Record<Agent, Model[]>;
  codexSelection: Selection;
  antigravitySelection: Selection;
  codexStatus: AgentStatusSummary;
  antigravityStatus: AgentStatusSummary;
  onChangeSelection: (agent: Agent, next: Selection) => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  isSubmitting: boolean;
  reuseNotice: string | null;
  onDismissReuseNotice: () => void;
  feedback: SubmitFeedback | null;
  onDismissFeedback: () => void;
  onInspectTask: (task: Task) => void;
  onRefreshState: () => void;
  onRequestSend: () => void;
}

export const TaskComposer: React.FC<TaskComposerProps> = ({
  online,
  activeProject,
  resolvedWorkspaces,
  mode,
  onChangeMode,
  models,
  codexSelection,
  antigravitySelection,
  codexStatus,
  antigravityStatus,
  onChangeSelection,
  prompt,
  onChangePrompt,
  textareaRef,
  isSubmitting,
  reuseNotice,
  onDismissReuseNotice,
  feedback,
  onDismissFeedback,
  onInspectTask,
  onRefreshState,
  onRequestSend,
}) => {
  const trimmedLength = prompt.trim().length;
  const isOverLimit = trimmedLength > PROMPT_MAX_LENGTH;
  const isEmpty = trimmedLength === 0;

  const hasCodexModel = Boolean(codexSelection.model && models.codex.some((m) => m.id === codexSelection.model));
  const hasAgModel =
    mode === 'solo' ||
    Boolean(
      antigravitySelection.model &&
        models.antigravity.some((m) => m.id === antigravitySelection.model),
    );

  let blockReason: string | null = null;
  if (!online) {
    blockReason = 'Orca 离线，暂不可发送';
  } else if (!activeProject) {
    blockReason = '请先在左侧选择已登记项目';
  } else if (!resolvedWorkspaces.canSolo) {
    blockReason = '当前项目缺少主工作区';
  } else if (mode === 'dual' && !resolvedWorkspaces.canDual) {
    blockReason = '双人模式需要协作工作区，请切换单人模式';
  } else if (!hasCodexModel) {
    blockReason = '未检测到可用 Codex 模型';
  } else if (!hasAgModel) {
    blockReason = '未检测到可用 Antigravity 模型';
  } else if (isOverLimit) {
    blockReason = `超出字数上限（最多 ${PROMPT_MAX_LENGTH} 字）`;
  } else if (isEmpty) {
    blockReason = '请输入任务目标';
  }

  const canSend = blockReason === null && !isSubmitting;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (canSend) {
        onRequestSend();
      }
    }
  };

  return (
    <section className="studio-card composer-card" aria-label="任务发送台">
      <div className="composer-header">
        <div className="composer-title-group">
          <h1 className="card-title">任务发送台</h1>
          {activeProject && <span className="composer-project-chip">{activeProject.name}</span>}
        </div>

        <div className="mode-switch" role="radiogroup" aria-label="协作模式">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'dual'}
            className={`mode-btn${mode === 'dual' ? ' is-active is-dual' : ''}`}
            disabled={!resolvedWorkspaces.canDual || isSubmitting}
            onClick={() => onChangeMode('dual')}
            title={
              resolvedWorkspaces.canDual
                ? '主区 Codex 启动并按规则向协作区派发 Antigravity'
                : '当前项目缺少协作工作区，无法启用双人模式'
            }
          >
            <Users size={13} />
            <span>双人协作</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={mode === 'solo'}
            className={`mode-btn${mode === 'solo' ? ' is-active is-solo' : ''}`}
            disabled={!resolvedWorkspaces.canSolo || isSubmitting}
            onClick={() => onChangeMode('solo')}
            title="仅在主工作区启动 Codex 会话，忽略 Antigravity"
          >
            <User size={13} />
            <span>单人模式</span>
          </button>
        </div>
      </div>

      {/* Compact routing bar showing exact target workspaces */}
      <div className="routing-strip">
        {!activeProject ? (
          <span className="routing-muted">未选择项目，暂无目标工作区映射</span>
        ) : !resolvedWorkspaces.canSolo ? (
          <span className="routing-warn">
            <AlertTriangle size={13} />
            <span>该项目未检测到主工作区（main），无法发起任务</span>
          </span>
        ) : (
          <>
            <span className="routing-item">
              <span className="routing-role is-codex">主区</span>
              <span className="mono routing-branch">{resolvedWorkspaces.mainWorkspace?.branch || '—'}</span>
              <span className="mono routing-sha">{shortSha(resolvedWorkspaces.mainWorkspace?.head)}</span>
            </span>

            {mode === 'dual' && resolvedWorkspaces.collabWorkspace ? (
              <>
                <span className="routing-arrow" aria-hidden="true">→</span>
                <span className="routing-item">
                  <span className="routing-role is-ag">协作区</span>
                  <span className="mono routing-branch">
                    {resolvedWorkspaces.collabWorkspace.branch || resolvedWorkspaces.collabWorkspace.name}
                  </span>
                  <span className="mono routing-sha">
                    {shortSha(resolvedWorkspaces.collabWorkspace.head)}
                  </span>
                </span>
                {resolvedWorkspaces.headAligned !== null && (
                  <span
                    className={`head-sync-pill${resolvedWorkspaces.headAligned ? ' is-synced' : ' is-diverged'}`}
                    title={
                      resolvedWorkspaces.headAligned
                        ? '主区与协作区当前 HEAD 提交一致'
                        : '主区与协作区当前 HEAD 提交不同，请留意同步状态'
                    }
                  >
                    <GitCompare size={11} />
                    <span>{resolvedWorkspaces.headAligned ? '基线一致' : '基线有差异'}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="routing-muted">
                {!resolvedWorkspaces.canDual
                  ? '未检测到协作工作区，仅使用主工作区（单人模式）'
                  : '单人模式：仅向主工作区发起 Codex 会话'}
              </span>
            )}
          </>
        )}
      </div>

      {/* Model & Effort selector row */}
      <AgentSelector
        mode={mode}
        models={models}
        codexSelection={codexSelection}
        antigravitySelection={antigravitySelection}
        codexStatus={codexStatus}
        antigravityStatus={antigravityStatus}
        disabled={isSubmitting}
        onChangeSelection={onChangeSelection}
      />

      {reuseNotice && (
        <div className="inline-notice is-info" role="status">
          <Info size={14} className="notice-icon" />
          <span className="notice-text">{reuseNotice}</span>
          <button
            type="button"
            className="notice-close"
            onClick={onDismissReuseNotice}
            aria-label="关闭提示"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Prompt input area */}
      <div className={`prompt-box${isOverLimit ? ' is-error' : ''}`}>
        <label htmlFor="studio-prompt-input" className="sr-only">
          任务提示词
        </label>
        <textarea
          id="studio-prompt-input"
          ref={textareaRef}
          className="prompt-textarea"
          value={prompt}
          disabled={isSubmitting}
          onChange={(e) => onChangePrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={5}
          placeholder={
            mode === 'dual'
              ? '输入开发、修复、测试或审查需求… 主区 Codex 将结合项目规则调度协作区 Antigravity（支持 Ctrl + Enter 触发发送确认）'
              : '输入单人模式任务需求… 将仅在主工作区启动 Codex 会话（支持 Ctrl + Enter 触发发送确认）'
          }
        />

        <div className="prompt-footer">
          <div className="prompt-meta">
            <span className={`char-counter mono${isOverLimit ? ' is-over' : ''}`}>
              {trimmedLength} / {PROMPT_MAX_LENGTH}
            </span>
            <span className="shortcut-hint">Ctrl + Enter 确认发送</span>
            {prompt.length > 0 && (
              <button
                type="button"
                className="text-action-btn"
                disabled={isSubmitting}
                onClick={() => onChangePrompt('')}
              >
                <Eraser size={12} />
                <span>清空</span>
              </button>
            )}
          </div>

          <div className="prompt-submit-group">
            {blockReason && (!isEmpty || !online || !activeProject || !resolvedWorkspaces.canSolo) && (
              <span className="block-reason" title={blockReason}>
                {blockReason}
              </span>
            )}
            <button
              type="button"
              className="primary-send-btn"
              disabled={!canSend}
              onClick={onRequestSend}
              title={blockReason ?? '打开二次确认后发送任务'}
            >
              <Send size={14} />
              <span>{isSubmitting ? '启动中…' : '发送任务'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline submission result feedback */}
      {feedback && (
        <div
          className={`submit-feedback is-${feedback.type}`}
          role={feedback.type === 'success' ? 'status' : 'alert'}
        >
          <div className="feedback-main">
            <span className="feedback-icon" aria-hidden="true">
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} />
              ) : feedback.type === 'uncertain' ? (
                <AlertTriangle size={16} />
              ) : (
                <AlertCircle size={16} />
              )}
            </span>

            <div className="feedback-body">
              <div className="feedback-headline">
                {feedback.type === 'success'
                  ? '已发起新会话'
                  : feedback.type === 'uncertain'
                    ? '提交结果未知 · 已禁止自动重发'
                    : '发送任务失败'}
              </div>
              <p className="feedback-text">{feedback.message}</p>

              {feedback.task && (
                <div className="feedback-task-meta">
                  <StatusBadge status={feedback.task.status} size="xs" />
                  {feedback.task.sessionId && (
                    <span className="feedback-session mono">
                      会话 {shortId(feedback.task.sessionId, 16)}
                      <CopyButton value={feedback.task.sessionId} title="复制完整会话 ID" compact />
                    </span>
                  )}
                  <button
                    type="button"
                    className="feedback-link-btn"
                    onClick={() => onInspectTask(feedback.task!)}
                  >
                    查看任务详情
                  </button>
                </div>
              )}

              {feedback.type === 'uncertain' && (
                <div className="feedback-actions">
                  <button
                    type="button"
                    className="feedback-refresh-btn"
                    onClick={onRefreshState}
                  >
                    <RefreshCw size={12} />
                    <span>立即刷新核对任务历史</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            className="notice-close"
            onClick={onDismissFeedback}
            aria-label="关闭提示"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </section>
  );
};
