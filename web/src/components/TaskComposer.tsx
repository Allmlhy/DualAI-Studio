import { ArrowLeftRight } from 'lucide-react';
import { agentName, partner } from '../utils/roles';
import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eraser,
  GitBranch,
  CodeXml,
  Bug,
  ScanSearch,
  Gauge,
  Info,
  RefreshCw,
  Send,
  User,
  Users,
  X,
} from 'lucide-react';
import type { Agent, Model, Project, Selection, Task, TaskMode } from '../types/studio';
import { shortId } from '../utils/format';
import type { AgentStatusSummary, ResolvedProjectWorkspaces } from '../utils/workspace';
import { AgentSelector } from './AgentSelector';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';

const templates = [
  { icon: CodeXml, name: '开发功能', text: '请实现以下功能，先核对项目结构，补充测试并验证结果。\n\n功能需求：' },
  { icon: Bug, name: '修复问题', text: '请复现并修复以下问题，说明根因并添加回归测试。\n\n问题描述：' },
  { icon: Gauge, name: '优化性能', text: '请测量关键操作的性能，定位瓶颈并优化，对比修改前后的实测数据。\n\n重点范围：' },
  { icon: ScanSearch, name: '审查代码', text: '请只读审查当前项目，按严重程度列出问题、文件位置及修复建议，不改动文件。' },
];

export const PROMPT_MAX_LENGTH = 3000;

export interface SubmitFeedback {
  type: 'success' | 'error' | 'uncertain';
  message: string;
  task?: Task;
}

interface TaskComposerProps {
  lead: Agent;
  onLead: (lead: Agent) => void;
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
  lead,
  onLead,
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
  const trimmedLength = Array.from(prompt.trim()).length;
  const isOverLimit = trimmedLength > PROMPT_MAX_LENGTH;
  const isEmpty = trimmedLength === 0;

  const hasCodexModel = Boolean(codexSelection.model && models.codex.some((m) => m.id === codexSelection.model));
  const hasAgModel =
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
  } else if ((mode === 'dual' || lead === 'codex') && !hasCodexModel) {
    blockReason = '未检测到可用 Codex 模型';
  } else if ((mode === 'dual' || lead === 'antigravity') && !hasAgModel) {
    blockReason = '未检测到可用 Antigravity 模型';
  } else if (isOverLimit) {
    blockReason = `超出字数上限（最多 ${PROMPT_MAX_LENGTH} 字）`;
  } else if (isEmpty) {
    blockReason = '请输入任务目标';
  }

  const canSend = blockReason === null && !isSubmitting;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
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
          <h1 className="card-title">新建任务</h1>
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
                ? '由主区智能体按项目规则派发协作任务'
                  : '请先在 Orca 登记 ai/partner 或 ai/antigravity 协作分支'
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
            title="只启动主区智能体"
          >
            <User size={13} />
            <span>单人模式</span>
          </button>
        </div>
      </div>

      <div className="lead-row">
        <span>主区 <b>{agentName[lead]}</b>{mode === 'dual' && <>　·　协作区 <b>{agentName[partner(lead)]}</b></>}</span>
        {activeProject?.fixedLead ? <small>项目规则固定主区</small> :
          <button type="button" disabled={!activeProject || isSubmitting} onClick={() => onLead(partner(lead))}>
            <ArrowLeftRight size={14} />{mode === 'dual' ? '互换角色' : '切换主区'}
          </button>}
      </div>
      <AgentSelector
        lead={lead}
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

      <div className="tool-row" aria-label="任务模板">
        {templates.map(({ icon: Icon, name, text }) => (
          <button type="button" key={name} disabled={isSubmitting || !activeProject}
            title={prompt.trim() ? '追加到任务末尾' : '填入模板，可继续编辑'}
            onClick={() => {
              onChangePrompt(prompt.trim() ? prompt.trimEnd() + '\n\n' + text : text);
              requestAnimationFrame(() => {
                const el = textareaRef.current;
                el?.focus();
                if (el) el.setSelectionRange(el.value.length, el.value.length);
              });
            }}><Icon size={15} />{name}</button>
        ))}
      </div>
      <div className={`prompt-box${isOverLimit ? ' is-error' : ''}`}>
        <label htmlFor="studio-prompt-input" className="sr-only">
          任务提示词
        </label>
        <textarea
          id="studio-prompt-input"
          ref={textareaRef}
          className="prompt-textarea"
          value={prompt}
          disabled={isSubmitting || !activeProject}
          onChange={(e) => onChangePrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={4}
          placeholder={
            mode === 'dual'
              ? '描述要完成的工作和验收要求，主区智能体会按项目规则分配任务。'
              : '描述要交给主区智能体 单独完成的工作和验收要求。'
          }
        />

        <div className="prompt-footer">
          <div className="prompt-meta">
            <span className={`char-counter mono${isOverLimit ? ' is-over' : ''}`}>
              {trimmedLength} / {PROMPT_MAX_LENGTH}
            </span>
            <span className="shortcut-hint">Ctrl + Enter</span>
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

      <div className="route-summary">
        <GitBranch size={14}/>
        <span className="mono">{resolvedWorkspaces.mainWorkspace?.branch || '未选择主工作区'}</span>
        {mode === 'dual' && resolvedWorkspaces.collabWorkspace && <>
          <span aria-hidden="true">⇄</span>
          <span className="mono">{resolvedWorkspaces.collabWorkspace.branch}</span>
          <span className={resolvedWorkspaces.headAligned ? 'aligned' : 'diverged'}>
            {resolvedWorkspaces.headAligned === null ? '待核对' : resolvedWorkspaces.headAligned ? '提交一致' : '提交不同'}
          </span>
        </>}
        {!resolvedWorkspaces.canDual && resolvedWorkspaces.canSolo && <span>未登记 ai/partner 或 ai/antigravity 分支</span>}
      </div>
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
