import React from 'react';
import {
  FolderGit2,
  Plus,
  Gauge,
  GitBranch,
  History,
  LayoutDashboard,
  X,
} from 'lucide-react';
import type { NavView, Project } from '../types/studio';
import { formatClockTime } from '../utils/format';
import { isBusyStatus } from '../utils/status';
import { aggregateProjectStatus, resolveProjectWorkspaces } from '../utils/workspace';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  onNew: () => void;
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
  onNew,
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
          <div className="sidebar-section-label">导航</div>
          <div className="nav-list">
            <button
              type="button"
              aria-current={activeView === 'console' ? 'page' : undefined}
              className={`nav-item${activeView === 'console' ? ' is-active' : ''}`}
              onClick={() => handleNav('console')}
            >
              <LayoutDashboard size={18} className="nav-icon" />
              <span className="nav-label">工作台</span>
            </button>

            <button
              type="button"
              aria-current={activeView === 'workspaces' ? 'page' : undefined}
              className={`nav-item${activeView === 'workspaces' ? ' is-active' : ''}`}
              onClick={() => handleNav('workspaces')}
            >
              <GitBranch size={18} className="nav-icon" />
              <span className="nav-label">工作区与 Git</span>
              {activeProjectIssueCount > 0 && (
                <span className="nav-badge is-warn" title="当前项目存在未提交变更或工作区告警">
                  {activeProjectIssueCount}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-current={activeView === 'history' ? 'page' : undefined}
              className={`nav-item${activeView === 'history' ? ' is-active' : ''}`}
              onClick={() => handleNav('history')}
            >
              <History size={18} className="nav-icon" />
              <span className="nav-label">任务历史</span>
              {taskCount > 0 && <span className="nav-badge">{taskCount}</span>}
            </button>
            <button
              type="button"
              aria-current={activeView === 'quotas' ? 'page' : undefined}
              className={`nav-item${activeView === 'quotas' ? ' is-active' : ''}`}
              onClick={() => handleNav('quotas')}
            >
              <Gauge size={18} className="nav-icon" />
              <span className="nav-label">模型额度</span>
            </button>
          </div>
        </nav>

        <div className="sidebar-section sidebar-projects">
          <div className="sidebar-section-header">
            <span className="sidebar-section-label">本机项目</span>
            <button className="new-project-btn" onClick={() => { onCloseMobile(); onNew(); }}>
              <Plus size={13} />新建项目
            </button>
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
                  点击上方「新建项目」，或在 Orca 登记已有 Git 项目。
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
                      <FolderGit2 size={16} />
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
                        <span className="cap-pill is-dual">双工作区</span>
                      ) : resolved.canSolo ? (
                        <span className="cap-pill is-solo">单工作区</span>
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

        <svg className="sidebar-wave" viewBox="0 0 240 170" aria-hidden="true" fill="none">
          <defs><linearGradient id="flow" x1="0" x2="1" y1="1" y2="0">
            <stop stopColor="#7986ff"/><stop offset=".52" stopColor="#498aff"/><stop offset="1" stopColor="#46f5da"/>
          </linearGradient></defs>
          {Array.from({ length: 26 }, (_, i) =>
            <path key={i} d={`M -12 ${46+i*3} C 71 ${-65+i*6}, 142 ${252-i*7}, 252 ${46+i*2}`}
              stroke="url(#flow)" strokeWidth=".85" opacity={.7-i*.017} />)}
        </svg>
        <div className="sidebar-footer">
          <div className="conn-row">
            <span className={`conn-dot is-${connState.dot}`} aria-hidden="true" />
            <span className="conn-label">{connState.label}</span>
          </div>
          <div className="sync-row">
            <span>同步时间</span>
            <span aria-hidden="true">·</span>
            <span>{formatClockTime(lastSyncedAt)}</span>
          </div>
        </div>
      </aside>
    </>
  );
};
