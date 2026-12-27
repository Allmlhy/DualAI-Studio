import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileDiff,
  FolderGit2,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  Radio,
} from 'lucide-react';
import type { Agent, Project, Workspace } from '../types/studio';
import { shortSha } from '../utils/format';
import { parseGitStatusLine, type ResolvedProjectWorkspaces } from '../utils/workspace';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';

interface WorkspacesViewProps {
  lead: Agent;
  project: Project | null;
  resolvedWorkspaces: ResolvedProjectWorkspaces;
}

const WorkspaceDetailCard: React.FC<{
  ws: Workspace;
  roleLabel: string;
  roleTone: 'codex' | 'ag' | 'neutral';
}> = ({ ws, roleLabel, roleTone }) => {
  return (
    <section className={`studio-card ws-full-card is-${roleTone}`}>
      <div className="ws-full-header">
        <div className="ws-full-title-row">
          <span className={`routing-role is-${roleTone}`}>{roleLabel}</span>
          <h2 className="ws-full-name">{ws.name}</h2>
        </div>
        {ws.dirty === null ? (
          <span className="dirty-pill is-unknown">变更未知</span>
        ) : ws.dirty === 0 ? (
          <span className="dirty-pill is-clean">工作区干净</span>
        ) : (
          <span className="dirty-pill is-dirty">{ws.dirty} 项未提交变更</span>
        )}
      </div>

      <div className="ws-full-meta">
        <div className="ws-full-meta-line">
          <GitBranch size={13} className="ws-meta-icon" />
          <span className="mono ws-branch-name">{ws.branch || '(detached)'}</span>
          <span className="ws-sha-chip mono" title={`HEAD: ${ws.head || '未知'}`}>
            HEAD {shortSha(ws.head)}
            {ws.head && <CopyButton value={ws.head} title="复制完整 HEAD 提交号" compact />}
          </span>
        </div>
        <div className="ws-full-meta-line">
          <FolderOpen size={13} className="ws-meta-icon" />
          <span className="mono ws-path-full" title={ws.path}>
            {ws.path || '—'}
          </span>
          {ws.path && <CopyButton value={ws.path} title="复制目录路径" compact />}
        </div>
      </div>

      {ws.error && (
        <div className="ws-error-box" role="alert">
          <AlertCircle size={14} />
          <span>{ws.error}</span>
        </div>
      )}

      {/* Sessions */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <Radio size={13} />
            <span>会话列表</span>
          </span>
          <span className="ws-block-count mono">{ws.sessions.length}</span>
        </div>
        {ws.sessions.length === 0 ? (
          <div className="ws-muted-empty">当前工作区无活跃或已登记会话</div>
        ) : (
          <ul className="session-list">
            {ws.sessions.map((s) => (
              <li key={s.id} className="session-row">
                <span className={`session-agent is-${s.agent}`}>
                  {s.agent === 'codex' ? 'Codex' : s.agent === 'antigravity' ? 'Antigravity' : s.agent}
                </span>
                <StatusBadge status={s.state} size="xs" />
                <span className="session-id-full mono" title={s.id}>
                  {s.id}
                </span>
                <CopyButton value={s.id} title="复制完整 Session ID" compact />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Changes */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <FileDiff size={13} />
            <span>Git 状态与未提交变更</span>
          </span>
          <span className="ws-block-count mono">
            {ws.dirty === null ? '—' : ws.dirty > ws.changes.length
              ? `显示 ${ws.changes.length} / ${ws.dirty}` : ws.dirty}
          </span>
        </div>
        {ws.changes.length === 0 ? (
          <div className="ws-clean-empty">
            <CheckCircle2 size={13} />
            <span>
              {ws.dirty === null ? '暂未返回变更明细' : '工作区干净，没有未提交文件'}
            </span>
          </div>
        ) : (
          <ul className="git-changes-list is-tall mono">
            {ws.changes.map((line, idx) => {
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

      {/* Commits */}
      <div className="ws-block">
        <div className="ws-block-header">
          <span className="ws-block-title">
            <GitCommitHorizontal size={13} />
            <span>最近提交（最多 6 条）</span>
          </span>
          <span className="ws-block-count mono">{ws.commits.length}</span>
        </div>
        {ws.commits.length === 0 ? (
          <div className="ws-muted-empty">暂无提交历史</div>
        ) : (
          <ul className="commit-list">
            {ws.commits.map((c) => (
              <li key={c.sha} className="commit-row">
                <span className="commit-sha mono" title={c.sha}>
                  {shortSha(c.sha)}
                </span>
                <span className="commit-subject" title={c.subject}>
                  {c.subject || '(无提交说明)'}
                </span>
                <CopyButton value={c.sha} title="复制提交号" compact />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export const WorkspacesView: React.FC<WorkspacesViewProps> = ({
  project,
  lead,
  resolvedWorkspaces,
}) => {
  if (!project) {
    return (
      <div className="studio-card full-empty">
        <FolderGit2 size={24} className="empty-icon" />
        <h2 className="empty-title">未选择项目</h2>
        <p className="empty-desc">请在左侧选择一个 Orca 已登记的本机 Git 项目以查看工作区与分支状态。</p>
      </div>
    );
  }

  const ordered: Array<{ ws: Workspace; label: string; tone: 'codex' | 'ag' | 'neutral' }> = [];
  if (resolvedWorkspaces.mainWorkspace) {
    ordered.push({ ws: resolvedWorkspaces.mainWorkspace, label: '主工作区', tone: lead === 'codex' ? 'codex' : 'ag' });
  }
  if (resolvedWorkspaces.collabWorkspace) {
    ordered.push({ ws: resolvedWorkspaces.collabWorkspace, label: '协作工作区', tone: lead === 'codex' ? 'ag' : 'codex' });
  }
  for (const extra of resolvedWorkspaces.extraWorkspaces) {
    ordered.push({ ws: extra, label: '附加工作区', tone: 'neutral' });
  }

  return (
    <div className="workspaces-page">
      <div className="studio-card ws-overview-bar">
        <div className="ws-overview-left">
          <FolderGit2 size={16} className="ws-overview-icon" />
          <span className="ws-overview-name">{project.name}</span>
          <span className="ws-overview-count mono">{ordered.length} 个工作区</span>
        </div>

        <div className="ws-overview-right">
          {resolvedWorkspaces.canDual ? (
            <span
              className={`head-sync-pill is-lg${resolvedWorkspaces.headAligned ? ' is-synced' : ' is-diverged'}`}
            >
              <GitCompare size={13} />
              <span>
                {resolvedWorkspaces.headAligned === true
                  ? `主区与协作区基线一致（${shortSha(resolvedWorkspaces.mainWorkspace?.head)}）`
                  : resolvedWorkspaces.headAligned === false
                    ? `主区（${shortSha(resolvedWorkspaces.mainWorkspace?.head)}）与协作区（${shortSha(resolvedWorkspaces.collabWorkspace?.head)}）HEAD 不同`
                    : '双区就绪'}
              </span>
            </span>
          ) : (
            <span className="cap-pill is-solo">仅主工作区（支持单人模式）</span>
          )}
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="studio-card full-empty">
          <GitBranch size={22} className="empty-icon" />
          <h2 className="empty-title">暂无关联工作区</h2>
          <p className="empty-desc">服务端未返回此项目的任何 Git 工作区。</p>
        </div>
      ) : (
        <div className="ws-full-grid">
          {ordered.map((item) => (
            <WorkspaceDetailCard
              key={item.ws.id}
              ws={item.ws}
              roleLabel={item.label}
              roleTone={item.tone}
            />
          ))}
        </div>
      )}
    </div>
  );
};
