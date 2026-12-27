import { QuotaView } from './components/QuotaView';
import { NewProject } from './components/NewProject';
import './styles/projects.css';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  History,
  RefreshCw,
  RotateCcw,
  WifiOff,
} from 'lucide-react';
import { createStudioTask, StudioApiError } from './api/client';
import { ConfirmSendModal } from './components/ConfirmSendModal';
import { HistoryView } from './components/HistoryView';
import { Sidebar } from './components/Sidebar';
import { StatusBadge } from './components/StatusBadge';
import { TaskComposer, type SubmitFeedback } from './components/TaskComposer';
import { TaskDetailModal } from './components/TaskDetailModal';
import { TopBar } from './components/TopBar';
import { WorkspacePanel } from './components/WorkspacePanel';
import { WorkspacesView } from './components/WorkspacesView';
import { useStudioState } from './hooks/useStudioState';
import type {
  Agent,
  NavView,
  RequestBody,
  Selection,
  StudioPreferences,
  Task,
  TaskMode,
} from './types/studio';
import { formatRelativeTime } from './utils/format';
import { loadPreferences, savePreferences } from './utils/storage';
import {
  aggregateAgentStatus,
  aggregateProjectStatus,
  pickDefaultProject,
  resolveModelSelection,
  resolveProjectWorkspaces,
} from './utils/workspace';

const EMPTY_MODELS = { codex: [], antigravity: [] };

export const App: React.FC = () => {
  const {
    state,
    isInitialLoading,
    isRefreshing,
    fetchError,
    lastSyncedAt,
    refresh,
    prependTask,
  } = useStudioState();

  const [activeView, setActiveView] = useState<NavView>('console');
  const [prefs, setPrefs] = useState<StudioPreferences>(() => loadPreferences());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<RequestBody | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<SubmitFeedback | null>(null);
  const [reuseNotice, setReuseNotice] = useState<string | null>(null);
  const [recentScope, setRecentScope] = useState<'project' | 'all'>('project');
  const [inspectedTaskSnapshot, setInspectedTaskSnapshot] = useState<Task | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [warningsExpanded, setWarningsExpanded] = useState(true);
  const [dismissedFallbackKey, setDismissedFallbackKey] = useState('');

  const promptRef = useRef<HTMLTextAreaElement | null>(null);

  const updatePrefs = useCallback((updater: (prev: StudioPreferences) => StudioPreferences) => {
    setPrefs((prev) => {
      const next = updater(prev);
      savePreferences(next);
      return next;
    });
  }, []);

  const projects = state?.projects ?? [];
  const models = state?.models ?? EMPTY_MODELS;
  const tasks = state?.tasks ?? [];
  const warnings = state?.warnings ?? [];
  const isOnline = state?.online ?? false;

  const [openingId, setOpeningId] = useState('');
  const pendingProject = openingId && !projects.some(p => p.id === openingId);
  React.useEffect(() => {
    if (openingId && !pendingProject) setOpeningId('');
  }, [openingId, pendingProject]);

  const activeProject = useMemo(
    () => pendingProject ? null : pickDefaultProject(projects, prefs.projectId),
    [projects, prefs.projectId, pendingProject],
  );

  const draftId = activeProject?.id ?? '';
  const [creating, setCreating] = useState(false);
  const lead = activeProject?.fixedLead ?? (prefs.leads[draftId] === 'antigravity' ? 'antigravity' : 'codex');
  const prompt = drafts[draftId] ?? '';
  const setPrompt = (value: string) => setDrafts(prev => ({ ...prev, [draftId]: value }));

  const resolvedWorkspaces = useMemo(
    () => resolveProjectWorkspaces(activeProject),
    [activeProject],
  );

  // Gracefully use solo when active project only has a main workspace, without erasing saved 'dual' preference
  const effectiveMode: TaskMode = useMemo(() => {
    if (prefs.mode === 'dual' && !resolvedWorkspaces.canDual && resolvedWorkspaces.canSolo) {
      return 'solo';
    }
    return prefs.mode;
  }, [prefs.mode, resolvedWorkspaces.canDual, resolvedWorkspaces.canSolo]);

  const resolvedCodex = useMemo(
    () => resolveModelSelection(models.codex, prefs.codex),
    [models.codex, prefs.codex],
  );

  const resolvedAntigravity = useMemo(
    () => resolveModelSelection(models.antigravity, prefs.antigravity),
    [models.antigravity, prefs.antigravity],
  );

  const codexStatus = useMemo(
    () => aggregateAgentStatus(activeProject, 'codex'),
    [activeProject],
  );

  const antigravityStatus = useMemo(
    () => aggregateAgentStatus(activeProject, 'antigravity'),
    [activeProject],
  );

  const activeProjectIssueCount = useMemo(() => {
    if (!activeProject) return 0;
    const summary = aggregateProjectStatus(activeProject);
    const errCount = activeProject.workspaces.filter((w) => Boolean(w.error)).length;
    return summary.dirtyTotal + errCount;
  }, [activeProject]);

  const recentTasks = useMemo(() => {
    if (recentScope === 'project' && activeProject) {
      return tasks.filter((t) => t.projectId === activeProject.id).slice(0, 5);
    }
    return tasks.slice(0, 5);
  }, [tasks, recentScope, activeProject]);

  // Keep inspected task modal and latest submission card synced with 10s polls
  const liveInspectedTask = useMemo(() => {
    if (!inspectedTaskSnapshot) return null;
    return tasks.find((t) => t.id === inspectedTaskSnapshot.id) ?? inspectedTaskSnapshot;
  }, [tasks, inspectedTaskSnapshot]);

  const liveFeedback = useMemo<SubmitFeedback | null>(() => {
    if (!feedback) return null;
    if (!feedback.task) return feedback;
    const latest = tasks.find((t) => t.id === feedback.task!.id) ?? feedback.task;
    return { ...feedback, task: latest };
  }, [feedback, tasks]);

  // Surface a helpful notice if persisted model preference is no longer listed by /api/state
  const fallbackNoticeKey = useMemo(() => {
    const parts: string[] = [];
    if ((effectiveMode === 'dual' || lead === 'codex') && models.codex.length > 0 && resolvedCodex.fellBackFrom) {
      parts.push(`Codex(${resolvedCodex.fellBackFrom})`);
    }
    if ((effectiveMode === 'dual' || lead === 'antigravity') && models.antigravity.length > 0 && resolvedAntigravity.fellBackFrom) {
      parts.push(`Antigravity(${resolvedAntigravity.fellBackFrom})`);
    }
    return parts.join('|');
  }, [
    models.codex.length,
    models.antigravity.length,
    resolvedCodex.fellBackFrom,
    resolvedAntigravity.fellBackFrom,
    effectiveMode,
    lead,
  ]);

  const effectiveNotice = useMemo(() => {
    if (reuseNotice) return reuseNotice;
    if (fallbackNoticeKey && fallbackNoticeKey !== dismissedFallbackKey) {
      const items: string[] = [];
      if ((effectiveMode === 'dual' || lead === 'codex') && models.codex.length > 0 && resolvedCodex.fellBackFrom) {
        items.push(`Codex 模型 ${resolvedCodex.fellBackFrom}`);
      }
      if ((effectiveMode === 'dual' || lead === 'antigravity') && models.antigravity.length > 0 && resolvedAntigravity.fellBackFrom) {
        items.push(`Antigravity 模型 ${resolvedAntigravity.fellBackFrom}`);
      }
      if (items.length > 0) {
        return `上次保存的 ${items.join('、')} 当前不在可用模型列表中，已自动回退为本机默认可用模型。`;
      }
    }
    return null;
  }, [
    reuseNotice,
    fallbackNoticeKey,
    dismissedFallbackKey,
    models.codex.length,
    models.antigravity.length,
    resolvedCodex.fellBackFrom,
    resolvedAntigravity.fellBackFrom,
    effectiveMode,
    lead,
  ]);

  const handleSelectProject = useCallback(
    (projectId: string) => {
      setOpeningId('');
      updatePrefs((prev) => ({ ...prev, projectId }));
      setFeedback(null);
      setReuseNotice(null);
    },
    [updatePrefs],
  );

  const handleChangeMode = useCallback(
    (mode: TaskMode) => {
      updatePrefs((prev) => ({ ...prev, mode }));
    },
    [updatePrefs],
  );

  const handleChangeSelection = useCallback(
    (agent: Agent, next: Selection) => {
      updatePrefs((prev) => ({
        ...prev,
        [agent]: next,
      }));
    },
    [updatePrefs],
  );

  const handleReuseTask = useCallback(
    (task: Task) => {
      setOpeningId('');
      const notes: string[] = [];

      const projectExists = projects.some((p) => p.id === task.projectId);
      const targetProject = projectExists
        ? projects.find((p) => p.id === task.projectId) ?? activeProject
        : activeProject;

      if (!projectExists && task.projectId) {
        notes.push(`原项目「${task.projectName || task.projectId}」当前不在已登记列表中，已保留当前项目`);
      }

      const targetWorkspaces = resolveProjectWorkspaces(targetProject ?? null);
      let nextMode: TaskMode = task.mode;
      if (task.mode === 'dual' && !targetWorkspaces.canDual && targetWorkspaces.canSolo) {
        nextMode = 'solo';
        notes.push('目标项目当前缺少协作工作区，已自动切换为单人模式');
      }

      const nextLead = targetProject?.fixedLead ?? task.lead;
      if (nextLead !== task.lead) notes.push('按目标项目规则，主区已改为 Codex');
      const nextCodexResolved = nextMode === 'dual' || nextLead === 'codex'
        ? resolveModelSelection(models.codex, task.codex) : null;
      if (nextCodexResolved?.fellBackFrom) {
        notes.push(`原 Codex 模型 ${nextCodexResolved.fellBackFrom} 当前不可用，已回退为可用模型`);
      }

      const nextAgResolved =
        nextMode === 'dual' || nextLead === 'antigravity'
          ? resolveModelSelection(models.antigravity, task.antigravity)
          : null;
      if (nextAgResolved?.fellBackFrom) {
        notes.push(
          `原 Antigravity 模型 ${nextAgResolved.fellBackFrom} 当前不可用，已回退为可用模型`,
        );
      }

      updatePrefs((prev) => ({
        projectId: projectExists ? task.projectId : prev.projectId,
        leads: { ...prev.leads, [targetProject?.id ?? '']: nextLead },
        mode: nextMode,
        codex: nextCodexResolved?.model ? nextCodexResolved.selection : prev.codex,
        antigravity:
          nextAgResolved && nextAgResolved.model ? nextAgResolved.selection : prev.antigravity,
      }));

      setDrafts(prev => ({ ...prev, [targetProject?.id ?? '']: task.prompt }));
      setFeedback(null);
      setReuseNotice(
        notes.length > 0
          ? `已复用历史任务内容，请核对后再发送：${notes.join('；')}。`
          : '已将历史任务的配置与提示词载入发送台，确认修改后即可发送。',
      );
      setActiveView('console');

      window.setTimeout(() => {
        promptRef.current?.focus();
      }, 60);
    },
    [projects, activeProject, models.codex, models.antigravity, updatePrefs],
  );

  const draft: RequestBody | null = activeProject && isOnline && !fetchError ? {
      projectId: activeProject.id,
      lead,
      mode: effectiveMode,
      prompt: prompt.trim(),
      targets: activeProject.workspaces
        .filter(w => w.main || (effectiveMode === 'dual' && w === resolvedWorkspaces.collabWorkspace))
        .map(({ id, branch, head }) => ({ id, branch, head })),
      codex: effectiveMode === 'solo' && lead !== 'codex' ? { model: '', effort: '' } : resolvedCodex.selection,
      antigravity:
        effectiveMode === 'solo' && lead !== 'antigravity'
          ? { model: '', effort: '' }
          : resolvedAntigravity.selection,
    } : null;

  const draftKey = confirmation ? JSON.stringify(draft) : '';
  React.useEffect(() => {
    if (confirmation && !isSubmitting && JSON.stringify(confirmation) !== draftKey) {
      setConfirmation(null);
      setFeedback({ type: 'error', message: '工作区或派单参数有变化，请核对后重新确认。' });
    }
  }, [confirmation, draftKey, isSubmitting]);

  React.useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMobileSidebarOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [isMobileSidebarOpen]);

  const handleConfirmSend = async () => {
    if (isSubmitting || !activeProject || !confirmation || JSON.stringify(confirmation) !== draftKey) return;

    setIsSubmitting(true);
    setFeedback(null);

    try {
      const createdTask = await createStudioTask(confirmation);
      prependTask(createdTask);
      setConfirmation(null);
      const failed = createdTask.status === 'failed';
      const uncertain = !failed && (createdTask.status === 'unknown' || !createdTask.sessionId);
      if (!uncertain && !failed) setPrompt('');
      setReuseNotice(null);
      setFeedback({
        type: uncertain ? 'uncertain' : failed ? 'error' : 'success',
        message:
          createdTask.message || (uncertain ? '请在 Orca 核对会话，避免重复发送。' : failed ? '未成功启动任务。' : '') ||
          `已在项目「${createdTask.projectName || activeProject.name}」主工作区发起${
            createdTask.mode === 'dual' ? '双人协作' : '单人模式'
          }会话。`,
        task: createdTask,
      });
      void refresh();
    } catch (err) {
      setConfirmation(null);
      if (err instanceof StudioApiError && err.uncertainOutcome) {
        setFeedback({
          type: 'uncertain',
          message: err.message,
        });
      } else {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : '提交任务失败，请稍后重试',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="studio-shell">
      <Sidebar
        onNew={() => setCreating(true)}
        activeView={activeView}
        onSelectView={setActiveView}
        projects={projects}
        activeProjectId={activeProject?.id ?? ''}
        onSelectProject={handleSelectProject}
        taskCount={tasks.length}
        activeProjectIssueCount={activeProjectIssueCount}
        online={state ? state.online : null}
        fetchError={fetchError}
        lastSyncedAt={lastSyncedAt}
        isInitialLoading={isInitialLoading}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div className="studio-main-column">
        <TopBar
          activeView={activeView}
          activeProject={activeProject}
          codexStatus={codexStatus}
          antigravityStatus={antigravityStatus}
          isRefreshing={isRefreshing}
          lastSyncedAt={lastSyncedAt}
          onRefresh={() => void refresh()}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
          onInspectSessions={() => setActiveView('workspaces')}
        />

        <main className="studio-content">
          {/* Global Connectivity / Offline / Warnings Banners */}
          {fetchError && (
            <div className="global-banner is-error" role="alert">
              <div className="banner-content">
                <WifiOff size={15} className="banner-icon" />
                <span>{fetchError}</span>
              </div>
              <button
                type="button"
                className="banner-action-btn"
                onClick={() => void refresh()}
                disabled={isRefreshing}
              >
                <RefreshCw size={12} className={isRefreshing ? 'spin' : undefined} />
                <span>重试连接</span>
              </button>
            </div>
          )}

          {!fetchError && state && !state.online && (
            <div className="global-banner is-warn" role="alert">
              <div className="banner-content">
                <WifiOff size={15} className="banner-icon" />
                <span>
                  Orca 运行时当前未在线。请先确认本机 Orca 已启动并正常运行，然后点击刷新。
                </span>
              </div>
              <button
                type="button"
                className="banner-action-btn"
                onClick={() => void refresh()}
                disabled={isRefreshing}
              >
                <RefreshCw size={12} className={isRefreshing ? 'spin' : undefined} />
                <span>刷新状态</span>
              </button>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="global-banner is-caution" role="status">
              <div className="banner-warnings-wrap">
                <button
                  type="button"
                  className="warnings-toggle"
                  onClick={() => setWarningsExpanded((v) => !v)}
                  aria-expanded={warningsExpanded}
                >
                  <AlertTriangle size={14} className="banner-icon" />
                  <span>系统提示（{warnings.length} 条）</span>
                  {warningsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
                {warningsExpanded && (
                  <ul className="warnings-list">
                    {warnings.map((w, idx) => (
                      <li key={`${idx}-${w}`}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {pendingProject && <p role="status">项目已创建，等待 Orca 更新工作区列表。若长时间未显示，请点击刷新。</p>}
          {/* Active View */}
          {activeView === 'console' && (
            <div className="console-grid">
              <div className="console-primary">
                <TaskComposer
                  lead={lead}
                  onLead={value => updatePrefs(p => ({ ...p, leads: { ...p.leads, [draftId]: value } }))}
                  online={isOnline && !fetchError}
                  activeProject={activeProject}
                  resolvedWorkspaces={resolvedWorkspaces}
                  mode={effectiveMode}
                  onChangeMode={handleChangeMode}
                  models={models}
                  codexSelection={resolvedCodex.selection}
                  antigravitySelection={resolvedAntigravity.selection}
                  codexStatus={codexStatus}
                  antigravityStatus={antigravityStatus}
                  onChangeSelection={handleChangeSelection}
                  prompt={prompt}
                  onChangePrompt={setPrompt}
                  textareaRef={promptRef}
                  isSubmitting={isSubmitting}
                  reuseNotice={effectiveNotice}
                  onDismissReuseNotice={() => {
                    setReuseNotice(null);
                    if (fallbackNoticeKey) setDismissedFallbackKey(fallbackNoticeKey);
                  }}
                  feedback={liveFeedback}
                  onDismissFeedback={() => setFeedback(null)}
                  onInspectTask={(task) => setInspectedTaskSnapshot(task)}
                  onRefreshState={() => void refresh()}
                  onRequestSend={() => setConfirmation(draft)}
                />

                {/* Compact Recent Tasks section on Console */}
                <section className="studio-card recent-tasks-card" aria-label="最近任务">
                  <div className="panel-header">
                    <div className="recent-title-group">
                      <h2 className="card-title">最近任务</h2>
                      {activeProject && (
                        <div className="scope-switch" role="tablist" aria-label="最近任务范围">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={recentScope === 'project'}
                            className={`scope-tab${recentScope === 'project' ? ' is-active' : ''}`}
                            onClick={() => setRecentScope('project')}
                          >
                            当前项目
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={recentScope === 'all'}
                            className={`scope-tab${recentScope === 'all' ? ' is-active' : ''}`}
                            onClick={() => setRecentScope('all')}
                          >
                            全部
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="link-inline-btn"
                      onClick={() => setActiveView('history')}
                    >
                      <span>查看全部</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>

                  {recentTasks.length === 0 ? (
                    <div className="recent-empty">
                      <History size={25} />
                      <span>
                        {recentScope === 'project' && activeProject && tasks.length > 0
                          ? `项目「${activeProject.name}」暂无任务记录，可切换“全部”查看其他项目历史。`
                          : '还没有任务。发送后，进度和结果会显示在这里。'}
                      </span>
                    </div>
                  ) : (
                    <ul className="recent-list">
                      {recentTasks.map((task) => (
                        <li key={task.id} className="recent-row">
                          <button
                            type="button"
                            className="recent-row-main"
                            onClick={() => setInspectedTaskSnapshot(task)}
                          >
                            <StatusBadge status={task.status} size="xs" />
                            <span className={`mode-pill-xs is-${task.mode}`}>
                              {task.mode === 'dual' ? '双人' : '单人'}
                            </span>
                            {recentScope === 'all' && (
                              <span className="recent-project">{task.projectName || task.projectId}</span>
                            )}
                            <span className="recent-prompt">{task.prompt.trim()}</span>
                            <span className="recent-time mono" title={task.createdAt}>
                              {formatRelativeTime(task.createdAt)}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="row-reuse-btn"
                            onClick={() => handleReuseTask(task)}
                            title="复用此任务到发送台"
                          >
                            <RotateCcw size={11} />
                            <span>复用</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="console-secondary">
                <WorkspacePanel
                  lead={lead}
                  project={activeProject}
                  resolvedWorkspaces={resolvedWorkspaces}
                  onOpenFullWorkspaces={() => setActiveView('workspaces')}
                />
              </div>
            </div>
          )}

          {activeView === 'workspaces' && (
            <WorkspacesView
              lead={lead}
              project={activeProject}
              resolvedWorkspaces={resolvedWorkspaces}
            />
          )}

          {activeView === 'quotas' && <QuotaView models={models} />}

          {activeView === 'history' && (
            <HistoryView
              tasks={tasks}
              projects={projects}
              activeProjectId={activeProject?.id ?? ''}
              models={models}
              onReuseTask={handleReuseTask}
            />
          )}
        </main>
      </div>

      {creating && <NewProject onClose={() => setCreating(false)} onCreated={async (projectId, selected) => {
        setOpeningId(projectId);
        await refresh();
        updatePrefs(p => ({ ...p, projectId, mode: 'dual', leads: { ...p.leads, [projectId]: selected } }));
        setFeedback(null);
        setReuseNotice(null);
        setActiveView('console');
        setCreating(false);
      }} />}
      {activeProject && (
        <ConfirmSendModal
          lead={lead}
          isOpen={Boolean(confirmation)}
          project={activeProject}
          resolvedWorkspaces={resolvedWorkspaces}
          mode={effectiveMode}
          prompt={prompt}
          models={models}
          codexSelection={resolvedCodex.selection}
          antigravitySelection={resolvedAntigravity.selection}
          isSubmitting={isSubmitting}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void handleConfirmSend()}
        />
      )}

      {/* Quick Task Detail Modal */}
      <TaskDetailModal
        task={liveInspectedTask}
        models={models}
        onClose={() => setInspectedTaskSnapshot(null)}
        onReuse={handleReuseTask}
      />
    </div>
  );
};
