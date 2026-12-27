import React from 'react';
import { Activity, Menu, RefreshCw } from 'lucide-react';
import type { NavView, Project } from '../types/studio';
import { formatClockTime } from '../utils/format';
import type { AgentStatusSummary } from '../utils/workspace';


interface TopBarProps {
  activeView: NavView;
  activeProject: Project | null;
  codexStatus: AgentStatusSummary;
  antigravityStatus: AgentStatusSummary;
  isRefreshing: boolean;
  lastSyncedAt: Date | null;
  onRefresh: () => void;
  onOpenMobileMenu: () => void;
  onInspectSessions: () => void;
}

const VIEW_LABELS: Record<NavView, string> = {
  console: '工作台',
  workspaces: '工作区与 Git',
  history: '任务历史',
  quotas: '模型额度',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  activeProject,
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

      </div>

      <div className="topbar-right">
        {activeProject && (
          <button type="button" className="topbar-agents" onClick={onInspectSessions} title="查看项目会话">
            <Activity size={16} />
            {codexStatus.activeSessions + antigravityStatus.activeSessions} 个活跃会话
          </button>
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
