import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  History,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Agent, Model, Project, Task } from '../types/studio';
import { formatRelativeTime, shortId } from '../utils/format';
import { getStatusMeta } from '../utils/status';
import { StatusBadge } from './StatusBadge';
import { TaskDetailContent } from './TaskDetailContent';
import { TaskDetailModal } from './TaskDetailModal';

interface HistoryViewProps {
  tasks: Task[];
  projects: Project[];
  activeProjectId: string;
  models: Record<Agent, Model[]>;
  onReuseTask: (task: Task) => void;
}

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'working', label: '运行中' },
  { value: 'starting', label: '启动中' },
  { value: 'waiting', label: '等待中' },
  { value: 'blocked', label: '已阻塞' },
  { value: 'done', label: '回合结束' },
  { value: 'failed', label: '失败' },
  { value: 'unknown', label: '状态未知' },
];

export const HistoryView: React.FC<HistoryViewProps> = ({
  tasks,
  projects,
  activeProjectId,
  models,
  onReuseTask,
}) => {
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'dual' | 'solo'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [mobileDetailTask, setMobileDetailTask] = useState<Task | null>(null);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (projectFilter === 'current' && activeProjectId && task.projectId !== activeProjectId) {
        return false;
      }
      if (projectFilter !== 'all' && projectFilter !== 'current' && task.projectId !== projectFilter) {
        return false;
      }
      if (modeFilter !== 'all' && task.mode !== modeFilter) {
        return false;
      }
      if (statusFilter !== 'all' && task.status.toLowerCase() !== statusFilter) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        task.prompt,
        task.projectName,
        task.projectId,
        task.id,
        task.sessionId,
        task.message,
        task.status,
        getStatusMeta(task.status).label,
        task.codex.model,
        task.antigravity.model,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tasks, query, projectFilter, modeFilter, statusFilter, activeProjectId]);

  useEffect(() => {
    if (filteredTasks.length === 0) {
      setSelectedTaskId('');
      return;
    }
    if (!filteredTasks.some((t) => t.id === selectedTaskId)) {
      setSelectedTaskId(filteredTasks[0].id);
    }
  }, [filteredTasks, selectedTaskId]);

  const selectedTask =
    filteredTasks.find((t) => t.id === selectedTaskId) ?? filteredTasks[0] ?? null;

  const hasFilters =
    query.trim().length > 0 ||
    projectFilter !== 'all' ||
    modeFilter !== 'all' ||
    statusFilter !== 'all';

  const handleResetFilters = () => {
    setQuery('');
    setProjectFilter('all');
    setModeFilter('all');
    setStatusFilter('all');
  };

  const handleRowClick = (task: Task) => {
    setSelectedTaskId(task.id);
    if (window.innerWidth < 1040) {
      setMobileDetailTask(task);
    }
  };

  return (
    <div className="history-page">
      {/* Filter Toolbar */}
      <div className="studio-card history-toolbar">
        <div className="search-input-wrap">
          <Search size={14} className="search-icon" />
          <input
            type="search"
            className="search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索提示词、项目名、任务 ID、会话 ID、模型或状态信息…"
            aria-label="搜索任务历史"
          />
          {query && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setQuery('')}
              aria-label="清除搜索关键词"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="history-filters">
          <select
            className="studio-select filter-select"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="按项目筛选"
          >
            <option value="all">全部项目</option>
            {activeProjectId && <option value="current">仅当前项目</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            className="studio-select filter-select"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | 'dual' | 'solo')}
            aria-label="按模式筛选"
          >
            <option value="all">全部模式</option>
            <option value="dual">双人协作</option>
            <option value="solo">单人模式</option>
          </select>

          <select
            className="studio-select filter-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="按状态筛选"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button type="button" className="text-action-btn" onClick={handleResetFilters}>
              重置筛选
            </button>
          )}
        </div>

        <div className="history-count mono">
          共 {filteredTasks.length} / {tasks.length} 条（保留最近 100 条）
        </div>
      </div>

      {/* Master-Detail Area */}
      {tasks.length === 0 ? (
        <div className="studio-card full-empty">
          <History size={24} className="empty-icon" />
          <h2 className="empty-title">暂无任务历史</h2>
          <p className="empty-desc">
            通过控制台发起任务后，系统会在此记录最近 100 条任务配置、会话状态与提示词，方便随时查阅与复用。
          </p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="studio-card full-empty">
          <Search size={22} className="empty-icon" />
          <h2 className="empty-title">没有匹配的任务记录</h2>
          <p className="empty-desc">请尝试放宽关键词或筛选条件。</p>
          <button type="button" className="secondary-btn" onClick={handleResetFilters}>
            清空筛选条件
          </button>
        </div>
      ) : (
        <div className="history-split">
          {/* Task list */}
          <div className="studio-card history-list-pane" role="listbox" aria-label="任务历史列表">
            {filteredTasks.map((task) => {
              const isSelected = selectedTask?.id === task.id;
              return (
                <div
                  key={task.id}
                  role="option"
                  tabIndex={0}
                  aria-selected={isSelected}
                  className={`history-row${isSelected ? ' is-selected' : ''}`}
                  onClick={() => handleRowClick(task)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleRowClick(task);
                    }
                  }}
                >
                  <div className="history-row-top">
                    <div className="history-row-badges">
                      <StatusBadge status={task.status} size="xs" />
                      <span className={`mode-pill-xs is-${task.mode}`}>
                        {task.mode === 'dual' ? '双人' : '单人'}
                      </span>
                      <span className="history-row-project" title={task.projectName || task.projectId}>
                        {task.projectName || task.projectId}
                      </span>
                    </div>
                    <span className="history-row-time mono" title={task.createdAt}>
                      {formatRelativeTime(task.createdAt)}
                    </span>
                  </div>

                  <div className="history-row-prompt">{task.prompt.trim()}</div>

                  <div className="history-row-bottom">
                    <span className="history-row-meta mono">
                      {task.sessionId ? `会话 ${shortId(task.sessionId, 10)}` : `任务 ${shortId(task.id, 10)}`}
                    </span>
                    <button
                      type="button"
                      className="row-reuse-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReuseTask(task);
                      }}
                      title="复用此任务到发送台"
                    >
                      <RotateCcw size={11} />
                      <span>复用</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Detail Pane */}
          <div className="studio-card history-detail-pane">
            {selectedTask ? (
              <TaskDetailContent
                task={selectedTask}
                models={models}
                onReuse={onReuseTask}
              />
            ) : (
              <div className="panel-empty">
                <FileText size={20} className="empty-icon" />
                <p className="empty-title">选择一条任务查看详情</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Narrow-viewport modal detail */}
      <TaskDetailModal
        task={mobileDetailTask && (tasks.find(t => t.id === mobileDetailTask.id) ?? mobileDetailTask)}
        models={models}
        onClose={() => setMobileDetailTask(null)}
        onReuse={onReuseTask}
      />
    </div>
  );
};
