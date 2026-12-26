import React from 'react';
import { ArrowLeftRight, Menu, RefreshCw } from 'lucide-react';
import type { NavView, Project } from '../types/studio';
import { formatClockTime } from '../utils/format';
import type { AgentStatusSummary, ResolvedProjectWorkspaces } from '../utils/workspace';
import { StatusBadge } from './StatusBadge';

interface TopBarProps {
  activeView: NavView;
  activeProject: Project | null;
  resolvedWorkspaces: ResolvedProjectWorkspaces;
  codexStatus: AgentStatusSummary;
  antigravityStatus: AgentStatusSummary;
  isRefreshing: boolean;
  lastSyncedAt: Date | null;
  onRefresh: () => void;
  onOpenMobileMenu: () => void;
  onInspectSessions: () => void;
}

const VIEW_LABELS: Record<NavView, string> = {
  console: '控制台',
  workspaces: '工作区与 Git',
  history: '任务历史',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  activeProject,
  resolvedWorkspaces,
  codexStatus,
  antigravityStatus,
  isRefreshing,
  lastSyncedAt,
  onRefresh,
  onOpenMobileMenu,
  onInspectSessions,
}) => {
  return (
    <header className="studio-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="打开项目与导航菜单"
        >
          <Menu size={17} />
        </button>

        <div className="topbar-breadcrumb">
          <span className="topbar-view-name">{VIEW_LABELS[activeView]}</span>
          {activeProject && (
            <>
              <span className="topbar-sep" aria-hidden="true">/</span>
              <span className="topbar-project-name" title={activeProject.name}>
                {activeProject.name}
              </span>
            </>
          )}
        </div>

        {activeProject && resolvedWorkspaces.mainWorkspace && (
          <div className="topbar-branch-pair mono" title="当前项目目标分支映射">
            <span className="branch-tag is-codex">{resolvedWorkspaces.mainWorkspace.branch || 'main'}</span>
            {resolvedWorkspaces.collabWorkspace && (
              <>
                <ArrowLeftRight size={11} className="branch-pair-icon" aria-hidden="true" />
                <span className="branch-tag is-ag">
                  {resolvedWorkspaces.collabWorkspace.branch || resolvedWorkspaces.collabWorkspace.name}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="topbar-right">
        {activeProject && (
          <div className="topbar-agents">
            <button
              type="button"
              className="agent-pill-btn"
              onClick={onInspectSessions}
              title={`查看 Codex 会话状态（${codexStatus.totalSessions} 个会话）`}
            >
              <span className="agent-dot is-codex" aria-hidden="true" />
              <span className="agent-pill-name">Codex</span>
              <StatusBadge
                status={codexStatus.state}
                size="xs"
                showDot={false}
                suffix={codexStatus.activeSessions > 0 ? `×${codexStatus.activeSessions}` : undefined}
              />
            </button>

            <button
              type="button"
              className="agent-pill-btn"
              onClick={onInspectSessions}
              title={`查看 Antigravity 会话状态（${antigravityStatus.totalSessions} 个会话）`}
            >
              <span className="agent-dot is-ag" aria-hidden="true" />
              <span className="agent-pill-name">Antigravity</span>
              <StatusBadge
                status={antigravityStatus.state}
                size="xs"
                showDot={false}
                suffix={
                  antigravityStatus.activeSessions > 0
                    ? `×${antigravityStatus.activeSessions}`
                    : undefined
                }
              />
            </button>
          </div>
        )}

        <button
          type="button"
          className="topbar-refresh-btn"
          onClick={onRefresh}
          disabled={isRefreshing}
          title={`手动刷新状态（上次同步：${formatClockTime(lastSyncedAt)}）`}
        >
          <RefreshCw size={14} className={isRefreshing ? 'spin' : undefined} />
          <span>{isRefreshing ? '同步中' : '刷新'}</span>
        </button>
      </div>
    </header>
  );
};
