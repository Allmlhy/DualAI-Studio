import React from 'react';
import {
  FolderGit2,
  GitBranch,
  History,
  TerminalSquare,
  X,
} from 'lucide-react';
import type { NavView, Project } from '../types/studio';
import { formatClockTime } from '../utils/format';
import { isBusyStatus } from '../utils/status';
import { aggregateProjectStatus, resolveProjectWorkspaces } from '../utils/workspace';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  taskCount: number;
  activeProjectIssueCount: number;
  online: boolean | null;
  fetchError: string | null;
  lastSyncedAt: Date | null;
  isInitialLoading: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  projects,
  activeProjectId,
  onSelectProject,
  taskCount,
  activeProjectIssueCount,
  online,
  fetchError,
  lastSyncedAt,
  isInitialLoading,
  isMobileOpen,
  onCloseMobile,
}) => {
  const handleNav = (view: NavView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const handleProject = (id: string) => {
    onSelectProject(id);
    onCloseMobile();
  };

  const connState = fetchError
    ? { dot: 'danger', label: '本地服务异常' }
    : online === true
      ? { dot: 'online', label: 'Orca 在线' }
      : online === false
        ? { dot: 'warning', label: 'Orca 离线' }
        : { dot: 'idle', label: '正在连接…' };

  return (
    <>
      {isMobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`studio-sidebar${isMobileOpen ? ' is-open' : ''}`} aria-label="主导航与项目列表">
        <div className="sidebar-header">
          <BrandLogo />
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onCloseMobile}
            aria-label="关闭侧边栏"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="sidebar-section" aria-label="视图切换">
          <div className="sidebar-section-label">工作台</div>
          <div className="nav-list">
            <button
              type="button"
              className={`nav-item${activeView === 'console' ? ' is-active' : ''}`}
              onClick={() => handleNav('console')}
            >
              <TerminalSquare size={15} className="nav-icon" />
              <span className="nav-label">控制台</span>
            </button>

            <button
              type="button"
              className={`nav-item${activeView === 'workspaces' ? ' is-active' : ''}`}
              onClick={() => handleNav('workspaces')}
            >
              <GitBranch size={15} className="nav-icon" />
              <span className="nav-label">工作区与 Git</span>
              {activeProjectIssueCount > 0 && (
                <span className="nav-badge is-warn" title="当前项目存在未提交变更或工作区告警">
                  {activeProjectIssueCount}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`nav-item${activeView === 'history' ? ' is-active' : ''}`}
              onClick={() => handleNav('history')}
            >
              <History size={15} className="nav-icon" />
              <span className="nav-label">任务历史</span>
              {taskCount > 0 && <span className="nav-badge">{taskCount}</span>}
            </button>
          </div>
        </nav>

        <div className="sidebar-section sidebar-projects">
          <div className="sidebar-section-header">
            <span className="sidebar-section-label">已登记项目</span>
            <span className="sidebar-count">{projects.length}</span>
          </div>

          <div className="project-list" role="listbox" aria-label="选择本机 Git 项目">
            {isInitialLoading && projects.length === 0 ? (
              <div className="sidebar-skeletons" aria-hidden="true">
                <div className="skeleton-row" />
                <div className="skeleton-row" />
                <div className="skeleton-row short" />
              </div>
            ) : projects.length === 0 ? (
              <div className="sidebar-empty">
                <FolderGit2 size={18} className="sidebar-empty-icon" />
                <p className="sidebar-empty-title">暂无已登记项目</p>
                <p className="sidebar-empty-desc">
                  仅显示 Orca 中已登记的本机 Git 项目。请在 Orca 打开或登记项目后刷新。
                </p>
              </div>
            ) : (
              projects.map((project) => {
                const isSelected = project.id === activeProjectId;
                const resolved = resolveProjectWorkspaces(project);
                const summary = aggregateProjectStatus(project);
                const busy = isBusyStatus(summary.state);

                return (
                  <button
                    key={project.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`project-item${isSelected ? ' is-selected' : ''}`}
                    onClick={() => handleProject(project.id)}
                    title={project.name}
                  >
                    <div className="project-item-top">
                      <span className="project-item-name">{project.name}</span>
                      {busy && (
                        <span
                          className={`project-live-dot tone-${summary.state === 'blocked' ? 'danger' : summary.state === 'waiting' ? 'warning' : 'active'}`}
                          title={`存在 ${summary.activeCount} 个活跃会话`}
                        />
                      )}
                    </div>
                    <div className="project-item-meta">
                      {resolved.canDual ? (
                        <span className="cap-pill is-dual">双区</span>
                      ) : resolved.canSolo ? (
                        <span className="cap-pill is-solo">单区</span>
                      ) : (
                        <span className="cap-pill is-missing">无主区</span>
                      )}
                      {resolved.mainWorkspace?.branch && (
                        <span className="project-branch mono">
                          {resolved.mainWorkspace.branch}
                        </span>
                      )}
                      {summary.dirtyTotal > 0 && (
                        <span className="project-dirty-chip" title={`${summary.dirtyTotal} 项未提交变更`}>
                          {summary.dirtyTotal} 变更
                        </span>
                      )}
                      {summary.hasWorkspaceError && (
                        <span className="project-err-chip" title="工作区存在错误">
                          异常
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="conn-row">
            <span className={`conn-dot is-${connState.dot}`} aria-hidden="true" />
            <span className="conn-label">{connState.label}</span>
          </div>
          <div className="sync-row mono">
            <span>每 10s 轮询</span>
            <span aria-hidden="true">·</span>
            <span>{formatClockTime(lastSyncedAt)}</span>
          </div>
        </div>
      </aside>
    </>
  );
};
