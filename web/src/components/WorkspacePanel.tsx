import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileDiff,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Radio,
} from 'lucide-react';
import type { Project, Workspace } from '../types/studio';
import { shortId, shortSha } from '../utils/format';
import { isBusyStatus } from '../utils/status';
import { parseGitStatusLine, type ResolvedProjectWorkspaces } from '../utils/workspace';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';

interface WorkspacePanelProps {
  project: Project | null;
  resolvedWorkspaces: ResolvedProjectWorkspaces;
  onOpenFullWorkspaces: () => void;
}

export const WorkspacePanel: React.FC<WorkspacePanelProps> = ({
  project,
  resolvedWorkspaces,
  onOpenFullWorkspaces,
}) => {
  const orderedWorkspaces: Workspace[] = [];
  if (resolvedWorkspaces.mainWorkspace) orderedWorkspaces.push(resolvedWorkspaces.mainWorkspace);
  if (resolvedWorkspaces.collabWorkspace) orderedWorkspaces.push(resolvedWorkspaces.collabWorkspace);
  for (const extra of resolvedWorkspaces.extraWorkspaces) {
    orderedWorkspaces.push(extra);
  }

  const [selectedWsId, setSelectedWsId] = useState<string>('');
  const workspaceIdsKey = orderedWorkspaces.map((w) => w.id).join('|');

  useEffect(() => {
    if (orderedWorkspaces.length === 0) {
      setSelectedWsId('');
      return;
    }
    if (!orderedWorkspaces.some((w) => w.id === selectedWsId)) {
      setSelectedWsId(orderedWorkspaces[0].id);
    }
  }, [project?.id, workspaceIdsKey, selectedWsId]);

  const activeWs =
    orderedWorkspaces.find((w) => w.id === selectedWsId) ?? orderedWorkspaces[0] ?? null;

  if (!project || orderedWorkspaces.length === 0 || !activeWs) {
    return (
      <aside className="studio-card workspace-panel" aria-label="Git 与会话状态">
        <div className="panel-header">
          <h2 className="card-title">Git 与会话状态</h2>
        </div>
        <div className="panel-empty">
          <GitBranch size={20} className="empty-icon" />
          <p className="empty-title">暂无工作区信息</p>
          <p className="empty-desc">
            {project
              ? '当前项目未返回可用 Git 工作区。'
              : '请在左侧选择一个已登记的本机 Git 项目。'}
          </p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="studio-card workspace-panel" aria-label="Git 与会话状态">
      <div className="panel-header">
        <h2 className="card-title">Git 与会话状态</h2>
        <button
          type="button"
          className="link-inline-btn"
          onClick={onOpenFullWorkspaces}
          title="查看主区与协作区完整对比视图"
        >
          <span>完整对比</span>
          <ExternalLink size={12} />
        </button>
      </div>

      {/* Workspace tabs */}
      <div className="ws-tabs" role="tablist" aria-label="切换工作区">
        {orderedWorkspaces.map((ws) => {
          const isSelected = ws.id === activeWs.id;
          const isCollabPrimary = ws === resolvedWorkspaces.collabWorkspace;
          const busy = ws.sessions.some((s) => isBusyStatus(s.state));
          return (
            <button
              key={ws.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`ws-tab${isSelected ? ' is-active' : ''}`}
              onClick={() => setSelectedWsId(ws.id)}
              title={`${ws.name} (${ws.branch || 'detached'})`}
            >
              <span
                className={`ws-role-dot ${ws.main ? 'is-codex' : isCollabPrimary ? 'is-ag' : 'is-neutral'}`}
                aria-hidden="true"
              />
              <span className="ws-tab-label">{ws.main ? '主区' : isCollabPrimary ? '协作区' : ws.name}</span>
              <span className="ws-tab-branch mono">{ws.branch || '—'}</span>
              {ws.dirty !== null && ws.dirty > 0 && (
                <span className="ws-tab-count" title={`${ws.dirty} 项未提交变更`}>
                  {ws.dirty}
                </span>
              )}
              {busy && (
                <Radio size={11} className="ws-tab-busy-icon" aria-label="存在活跃会话" />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Workspace Summary */}
      <div className="ws-identity">
        <div className="ws-identity-top">
          <div className="ws-branch-row">
            <GitBranch size={13} className="ws-meta-icon" />
            <span className="ws-branch-name mono">{activeWs.branch || '(detached)'}</span>
            <span className="ws-sha-chip mono" title={`HEAD: ${activeWs.head || '未知'}`}>
              {shortSha(activeWs.head)}
              {activeWs.head && <CopyButton value={activeWs.head} title="复制完整 HEAD 提交号" compact />}
            </span>
          </div>

          {activeWs.dirty === null ? (
            <span className="dirty-pill is-unknown">变更未知</span>
          ) : activeWs.dirty === 0 ? (
            <span className="dirty-pill is-clean">干净</span>
          ) : (
            <span className="dirty-pill is-dirty">{activeWs.dirty} 项变更</span>
          )}
        </div>

        <div className="ws-path-row" title={activeWs.path}>
          <FolderOpen size={12} className="ws-meta-icon" />
          <span className="ws-path-text mono">{activeWs.path || '—'}</span>
          {activeWs.path && <CopyButton value={activeWs.path} title="复制工作区路径" compact />}
        </div>
      </div>

      {activeWs.error && (
        <div className="ws-error-box" role="alert">
          <AlertCircle size={14} />
          <span>{activeWs.error}</span>
        </div>
      )}

      {/* Sessions */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <Radio size={13} />
            <span>工作区会话</span>
          </span>
          <span className="ws-block-count mono">{activeWs.sessions.length}</span>
        </div>

        {activeWs.sessions.length === 0 ? (
          <div className="ws-muted-empty">当前工作区无登记会话</div>
        ) : (
          <ul className="session-list">
            {activeWs.sessions.map((s) => (
              <li key={s.id} className="session-row">
                <span className={`session-agent is-${s.agent}`}>
                  {s.agent === 'codex' ? 'Codex' : s.agent === 'antigravity' ? 'Antigravity' : s.agent}
                </span>
                <StatusBadge status={s.state} size="xs" />
                <span className="session-id mono" title={s.id}>
                  {shortId(s.id, 10)}
                </span>
                <CopyButton value={s.id} title="复制会话 ID" compact />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Working Tree Changes */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <FileDiff size={13} />
            <span>未提交变更</span>
          </span>
          <span className="ws-block-count mono">
            {activeWs.dirty === null ? '—' : activeWs.dirty > activeWs.changes.length
              ? `显示 ${activeWs.changes.length} / ${activeWs.dirty}` : activeWs.dirty}
          </span>
        </div>

        {activeWs.changes.length === 0 ? (
          <div className="ws-clean-empty">
            <CheckCircle2 size={13} />
            <span>
              {activeWs.dirty === null ? '暂未获取到变更列表' : '工作区干净，无未提交改动'}
            </span>
          </div>
        ) : (
          <ul className="git-changes-list mono">
            {activeWs.changes.map((line, idx) => {
              const parsed = parseGitStatusLine(line);
              return (
                <li key={`${idx}-${line}`} className="git-change-row" title={line}>
                  <span className={`git-code is-${parsed.kind}`}>{parsed.code}</span>
                  <span className="git-file">{parsed.file}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Recent Commits */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <GitCommitHorizontal size={13} />
            <span>最近提交</span>
          </span>
          <span className="ws-block-count mono">{activeWs.commits.length}</span>
        </div>

        {activeWs.commits.length === 0 ? (
          <div className="ws-muted-empty">暂无提交记录</div>
        ) : (
          <ul className="commit-list">
            {activeWs.commits.map((c) => (
              <li key={c.sha} className="commit-row">
                <span className="commit-sha mono" title={c.sha}>
                  {shortSha(c.sha)}
                </span>
                <span className="commit-subject" title={c.subject}>
                  {c.subject || '(无提交说明)'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};
