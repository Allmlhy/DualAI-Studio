import type {
  Agent,
  Model,
  Project,
  Selection,
  Workspace,
  WorkspaceSession,
} from '../types/studio';
import { isBusyStatus, pickHighestPriorityStatus } from './status';

export interface ResolvedProjectWorkspaces {
  mainWorkspace: Workspace | null;
  collabWorkspace: Workspace | null;
  extraWorkspaces: Workspace[];
  canDual: boolean;
  canSolo: boolean;
  headAligned: boolean | null;
}

export function isAntigravityBranchOrName(ws: Workspace): boolean {
  const branch = ws.branch.toLowerCase();
  const name = ws.name.toLowerCase();
  return branch === 'ai/antigravity' || branch.includes('antigravity') || name.includes('antigravity');
}

export function resolveProjectWorkspaces(project: Project | null): ResolvedProjectWorkspaces {
  if (!project) {
    return {
      mainWorkspace: null,
      collabWorkspace: null,
      extraWorkspaces: [],
      canDual: false,
      canSolo: false,
      headAligned: null,
    };
  }

  const mainWorkspace = project.workspaces.find((w) => w.main) ?? null;
  const nonMain = project.workspaces.filter((w) => !w.main);

  const collabWorkspace =
    nonMain.find((w) => w.branch === 'ai/antigravity') ??
    nonMain.find((w) => isAntigravityBranchOrName(w)) ??
    nonMain[0] ??
    null;

  const extraWorkspaces = nonMain.filter((w) => w !== collabWorkspace);

  const headAligned =
    mainWorkspace?.head && collabWorkspace?.head
      ? mainWorkspace.head === collabWorkspace.head
      : null;

  return {
    mainWorkspace,
    collabWorkspace,
    extraWorkspaces,
    canDual: Boolean(mainWorkspace && collabWorkspace),
    canSolo: Boolean(mainWorkspace),
    headAligned,
  };
}

/**
 * Priority:
 * 1) Persisted preferredProjectId if still registered
 * 2) Project with both main & ai/antigravity collaborator workspace
 * 3) Project with both main & any collaborator workspace
 * 4) Project with a main workspace
 * 5) First registered project
 */
export function pickDefaultProject(projects: Project[], preferredProjectId?: string): Project | null {
  if (projects.length === 0) return null;

  if (preferredProjectId) {
    const matched = projects.find((p) => p.id === preferredProjectId);
    if (matched) return matched;
  }

  let bestProject = projects[0];
  let bestScore = -1;

  for (const project of projects) {
    const resolved = resolveProjectWorkspaces(project);
    let score = 0;
    if (resolved.canSolo) score += 2;
    if (resolved.canDual) score += 4;
    if (resolved.collabWorkspace?.branch === 'ai/antigravity') score += 3;
    else if (resolved.collabWorkspace && isAntigravityBranchOrName(resolved.collabWorkspace)) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestProject = project;
    }
  }

  return bestProject;
}

export interface AgentStatusSummary {
  agent: Agent;
  state: string;
  totalSessions: number;
  activeSessions: number;
  sessions: Array<WorkspaceSession & { workspaceName: string; branch: string }>;
}

export function aggregateAgentStatus(project: Project | null, agent: Agent): AgentStatusSummary {
  if (!project) {
    return {
      agent,
      state: 'idle',
      totalSessions: 0,
      activeSessions: 0,
      sessions: [],
    };
  }

  const sessions: Array<WorkspaceSession & { workspaceName: string; branch: string }> = [];
  for (const ws of project.workspaces) {
    for (const s of ws.sessions) {
      if (s.agent === agent) {
        sessions.push({
          ...s,
          workspaceName: ws.name,
          branch: ws.branch,
        });
      }
    }
  }

  const states = sessions.map((s) => s.state);
  return {
    agent,
    state: pickHighestPriorityStatus(states),
    totalSessions: sessions.length,
    activeSessions: sessions.filter((s) => isBusyStatus(s.state)).length,
    sessions,
  };
}

export function aggregateProjectStatus(project: Project): {
  state: string;
  activeCount: number;
  dirtyTotal: number;
  hasUnknownDirty: boolean;
  hasWorkspaceError: boolean;
} {
  const states: string[] = [];
  let activeCount = 0;
  let dirtyTotal = 0;
  let hasUnknownDirty = false;
  let hasWorkspaceError = false;

  for (const ws of project.workspaces) {
    if (ws.error) hasWorkspaceError = true;
    if (ws.dirty === null) {
      hasUnknownDirty = true;
    } else if (ws.dirty > 0) {
      dirtyTotal += ws.dirty;
    }
    for (const s of ws.sessions) {
      states.push(s.state);
      if (isBusyStatus(s.state)) activeCount += 1;
    }
  }

  return {
    state: pickHighestPriorityStatus(states),
    activeCount,
    dirtyTotal,
    hasUnknownDirty,
    hasWorkspaceError,
  };
}

export interface ResolvedSelectionResult {
  selection: Selection;
  model: Model | null;
  fellBackFrom: string | null;
}

export function resolveModelSelection(
  models: Model[],
  preferred?: Partial<Selection> | null,
): ResolvedSelectionResult {
  if (models.length === 0) {
    return {
      selection: { model: '', effort: '' },
      model: null,
      fellBackFrom: preferred?.model ? preferred.model : null,
    };
  }

  const preferredId = preferred?.model?.trim() ?? '';
  let matched = preferredId ? models.find((m) => m.id === preferredId) ?? null : null;
  let fellBackFrom: string | null = null;

  if (!matched) {
    if (preferredId) {
      fellBackFrom = preferredId;
    }
    matched = models.find((m) => m.isDefault) ?? models[0];
  }

  let effort = '';
  if (matched.efforts.length > 0) {
    const preferredEffort = !fellBackFrom && typeof preferred?.effort === 'string' ? preferred.effort : null;
    if (preferredEffort !== null && matched.efforts.some((e) => e.value === preferredEffort)) {
      effort = preferredEffort;
    } else if (matched.efforts.some((e) => e.value === matched.defaultEffort)) {
      effort = matched.defaultEffort;
    } else {
      effort = matched.efforts[0].value;
    }
  }

  return {
    selection: { model: matched.id, effort },
    model: matched,
    fellBackFrom,
  };
}

export function formatSelectionDisplay(
  models: Model[],
  selection: Selection,
): { modelLabel: string; effortLabel: string; isAvailable: boolean } {
  if (!selection.model) {
    return { modelLabel: '未指定', effortLabel: '', isAvailable: false };
  }
  const matched = models.find((m) => m.id === selection.model);
  if (!matched) {
    return {
      modelLabel: selection.model,
      effortLabel: selection.effort || '',
      isAvailable: false,
    };
  }
  const effortObj = matched.efforts.find((e) => e.value === selection.effort);
  return {
    modelLabel: matched.label,
    effortLabel: effortObj ? effortObj.label : selection.effort,
    isAvailable: true,
  };
}

export type GitChangeKind = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflict' | 'other';

export interface ParsedGitChange {
  code: string;
  file: string;
  kind: GitChangeKind;
}

export function parseGitStatusLine(rawLine: string): ParsedGitChange {
  const match = rawLine.match(/^([ MADRCU?!]{2})\s+(.+)$/);
  if (!match) {
    return { code: '·', file: rawLine.trim(), kind: 'other' };
  }
  const code = match[1].trim() || 'M';
  const file = match[2];

  let kind: GitChangeKind = 'other';
  if (code === '??') kind = 'untracked';
  else if (code.includes('U') || code === 'AA' || code === 'DD') kind = 'conflict';
  else if (code.includes('R') || code.includes('C')) kind = 'renamed';
  else if (code.includes('D')) kind = 'deleted';
  else if (code.includes('A')) kind = 'added';
  else if (code.includes('M')) kind = 'modified';

  return { code, file, kind };
}
