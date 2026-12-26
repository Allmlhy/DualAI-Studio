import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Cpu,
  FolderGit2,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { Agent, Model, Project, Selection, TaskMode } from '../types/studio';
import { shortSha } from '../utils/format';
import { isBusyStatus } from '../utils/status';
import { formatSelectionDisplay, type ResolvedProjectWorkspaces } from '../utils/workspace';

interface ConfirmSendModalProps {
  isOpen: boolean;
  project: Project;
  resolvedWorkspaces: ResolvedProjectWorkspaces;
  mode: TaskMode;
  prompt: string;
  models: Record<Agent, Model[]>;
  codexSelection: Selection;
  antigravitySelection: Selection;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmSendModal: React.FC<ConfirmSendModalProps> = ({
  isOpen,
  project,
  resolvedWorkspaces,
  mode,
  prompt,
  models,
  codexSelection,
  antigravitySelection,
  isSubmitting,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen) return null;

  const trimmedPrompt = prompt.trim();
  const codexInfo = formatSelectionDisplay(models.codex, codexSelection);
  const agInfo = formatSelectionDisplay(models.antigravity, antigravitySelection);

  const targetWorkspaces = [
    resolvedWorkspaces.mainWorkspace,
    ...(mode === 'dual' ? [resolvedWorkspaces.collabWorkspace] : []),
  ].filter((w): w is NonNullable<typeof w> => w !== null);

  const preflightWarnings: string[] = [];
  for (const ws of targetWorkspaces) {
    const roleLabel = ws.main ? '主工作区' : '协作工作区';
    if (ws.error) {
      preflightWarnings.push(`${roleLabel}（${ws.branch || ws.name}）报告异常：${ws.error}`);
    }
    if (ws.dirty !== null && ws.dirty > 0) {
      preflightWarnings.push(
        `${roleLabel}（${ws.branch || ws.name}）存在 ${ws.dirty} 项未提交变更，若后端策略禁止脏工作区则可能拒绝启动。`,
      );
    }
    const busyCount = ws.sessions.filter((s) => isBusyStatus(s.state)).length;
    if (busyCount > 0) {
      preflightWarnings.push(
        `${roleLabel}（${ws.branch || ws.name}）当前有 ${busyCount} 个活跃会话，服务端可能返回工作区忙错误。`,
      );
    }
  }

  if (mode === 'dual' && resolvedWorkspaces.headAligned === false) {
    preflightWarnings.push(
      '主工作区与协作工作区当前 HEAD 提交不一致，双人协作前请确认分支基线状态。',
    );
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-send-title"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div className="modal-card confirm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <h2 id="confirm-send-title" className="modal-title">
              确认发送任务并启动会话
            </h2>
            <span className={`mode-badge is-${mode}`}>
              {mode === 'dual' ? '双人协作 Dual' : '单人模式 Solo'}
            </span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            disabled={isSubmitting}
            onClick={onCancel}
            aria-label="关闭确认弹窗"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Target project & workspaces */}
          <div className="confirm-section">
            <div className="confirm-section-label">
              <FolderGit2 size={13} />
              <span>目标项目与工作区</span>
            </div>
            <div className="confirm-box">
              <div className="confirm-kv">
                <span className="confirm-k">项目</span>
                <span className="confirm-v is-strong">{project.name}</span>
              </div>
              {resolvedWorkspaces.mainWorkspace && (
                <div className="confirm-kv">
                  <span className="confirm-k">主工作区</span>
                  <span className="confirm-v">
                    <span className="mono branch-inline is-codex">
                      {resolvedWorkspaces.mainWorkspace.branch || 'main'}
                    </span>
                    <span className="mono muted-sha">
                      @{shortSha(resolvedWorkspaces.mainWorkspace.head)}
                    </span>
                    <span className="confirm-path mono" title={resolvedWorkspaces.mainWorkspace.path}>
                      {resolvedWorkspaces.mainWorkspace.path}
                    </span>
                  </span>
                </div>
              )}
              {mode === 'dual' && resolvedWorkspaces.collabWorkspace && (
                <div className="confirm-kv">
                  <span className="confirm-k">协作工作区</span>
                  <span className="confirm-v">
                    <span className="mono branch-inline is-ag">
                      {resolvedWorkspaces.collabWorkspace.branch || resolvedWorkspaces.collabWorkspace.name}
                    </span>
                    <span className="mono muted-sha">
                      @{shortSha(resolvedWorkspaces.collabWorkspace.head)}
                    </span>
                    <span className="confirm-path mono" title={resolvedWorkspaces.collabWorkspace.path}>
                      {resolvedWorkspaces.collabWorkspace.path}
                    </span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Models & Efforts */}
          <div className="confirm-section">
            <div className="confirm-section-label">
              <Cpu size={13} />
              <span>智能体模型与强度</span>
            </div>
            <div className="confirm-models-grid">
              <div className="confirm-model-tile is-codex">
                <div className="tile-head">
                  <Cpu size={13} />
                  <span>Codex（主区启动）</span>
                </div>
                <div className="tile-model">{codexInfo.modelLabel}</div>
                <div className="tile-sub mono">
                  {codexSelection.model}
                  {codexInfo.effortLabel ? ` · 强度：${codexInfo.effortLabel}` : ' · 默认强度'}
                </div>
              </div>

              {mode === 'dual' ? (
                <div className="confirm-model-tile is-ag">
                  <div className="tile-head">
                    <Sparkles size={13} />
                    <span>Antigravity（写入派单）</span>
                  </div>
                  <div className="tile-model">{agInfo.modelLabel}</div>
                  <div className="tile-sub mono">
                    {antigravitySelection.model}
                    {agInfo.effortLabel ? ` · 强度：${agInfo.effortLabel}` : ' · 默认强度'}
                  </div>
                </div>
              ) : (
                <div className="confirm-model-tile is-disabled">
                  <div className="tile-head">
                    <Sparkles size={13} />
                    <span>Antigravity</span>
                  </div>
                  <div className="tile-model">单人模式不启用</div>
                  <div className="tile-sub">本次请求仅向主区启动 Codex 会话</div>
                </div>
              )}
            </div>
          </div>

          {/* Pre-flight workspace risk notices */}
          {preflightWarnings.length > 0 && (
            <div className="confirm-alert is-warn">
              <AlertTriangle size={15} className="alert-icon" />
              <div>
                <div className="alert-title">当前工作区状态提醒</div>
                <ul className="alert-list">
                  {preflightWarnings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Permissions & cost notice */}
          <div className="confirm-alert is-policy">
            <ShieldAlert size={15} className="alert-icon" />
            <div>
              <div className="alert-title">执行权限与费用确认</div>
              <p className="alert-desc">
                确认后将在本机主工作区启动新的 Codex 会话
                {mode === 'dual'
                  ? '，并由 Codex 按提示词与项目规则向协作区派发 Antigravity'
                  : ''}
                。智能体将拥有对应工作区的文件读写及本机命令执行权限，调用所选模型将消耗对应账号额度或产生费用。
                已授权自动推送的项目可在验收后推送。要保留本地成果，请在任务中注明“这次不推送”。
              </p>
            </div>
          </div>

          {/* Prompt preview */}
          <div className="confirm-section">
            <div className="confirm-section-label">
              <span>任务内容预览</span>
              <span className="mono count-chip">{trimmedPrompt.length} 字</span>
            </div>
            <pre className="confirm-prompt-preview">{trimmedPrompt}</pre>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="secondary-btn"
            disabled={isSubmitting}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="primary-send-btn"
            disabled={isSubmitting}
            onClick={onConfirm}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={14} className="spin" />
                <span>正在启动会话…</span>
              </>
            ) : (
              <span>确认启动会话</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
