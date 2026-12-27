export type Agent = 'codex' | 'antigravity';

export interface EffortOption {
  value: string;
  label: string;
}

export interface Model {
  id: string;
  label: string;
  isDefault: boolean;
  efforts: EffortOption[];
  defaultEffort: string;
}

export interface WorkspaceSession {
  id: string;
  agent: string;
  state: string;
}

export interface WorkspaceCommit {
  sha: string;
  subject: string;
}

export interface Workspace {
  id: string;
  name: string;
  path: string;
  branch: string;
  head: string;
  dirty: number | null;
  main: boolean;
  sessions: WorkspaceSession[];
  commits: WorkspaceCommit[];
  changes: string[];
  error: string;
}

export interface Project {
  fixedLead?: Agent;
  id: string;
  name: string;
  workspaces: Workspace[];
}

export interface Selection {
  model: string;
  effort: string;
}

export type TaskMode = 'dual' | 'solo';

export interface RequestBody {
  lead: Agent;
  targets?: Pick<Workspace, 'id' | 'branch' | 'head'>[];
  projectId: string;
  mode: TaskMode;
  prompt: string;
  codex: Selection;
  antigravity: Selection;
}

export interface Task extends RequestBody {
  id: string;
  projectName: string;
  createdAt: string;
  status: string;
  message: string;
  sessionId: string;
}

export interface StudioState {
  online: boolean;
  projects: Project[];
  models: Record<Agent, Model[]>;
  tasks: Task[];
  warnings: string[];
}

export type NavView = 'console' | 'workspaces' | 'history' | 'quotas';

export interface StudioPreferences {
  leads: Record<string, Agent>;
  projectId: string;
  mode: TaskMode;
  codex: Selection;
  antigravity: Selection;
}

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'parse';
