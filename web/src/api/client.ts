import type {
  ApiErrorKind,
  Model,
  Project,
  RequestBody,
  Selection,
  StudioState,
  Task,
  Workspace,
} from '../types/studio';

const STATE_TIMEOUT_MS = 50_000;
const CREATE_TASK_TIMEOUT_MS = 155_000;

export class StudioApiError extends Error {
  readonly status: number | null;
  readonly kind: ApiErrorKind;
  readonly uncertainOutcome: boolean;

  constructor(
    message: string,
    options: { status?: number | null; kind: ApiErrorKind; uncertainOutcome?: boolean },
  ) {
    super(message);
    this.name = 'StudioApiError';
    this.status = options.status ?? null;
    this.kind = options.kind;
    this.uncertainOutcome = options.uncertainOutcome ?? false;
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeSelection(raw: unknown): Selection {
  if (!raw || typeof raw !== 'object') {
    return { model: '', effort: '' };
  }
  const obj = raw as Record<string, unknown>;
  return {
    model: asString(obj.model),
    effort: asString(obj.effort),
  };
}

function normalizeModel(raw: unknown): Model | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = asString(obj.id);
  if (!id) return null;
  const rawEfforts = Array.isArray(obj.efforts) ? obj.efforts : [];
  const efforts = rawEfforts
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      value: asString(item.value),
      label: asString(item.label) || asString(item.value),
    }));

  return {
    id,
    label: asString(obj.label) || id,
    isDefault: asBoolean(obj.isDefault),
    efforts,
    defaultEffort: asString(obj.defaultEffort),
  };
}

function normalizeWorkspace(raw: unknown): Workspace | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = asString(obj.id);
  const path = asString(obj.path);
  const name = asString(obj.name) || path || id;
  if (!id && !name) return null;

  const rawSessions = Array.isArray(obj.sessions) ? obj.sessions : [];
  const sessions = rawSessions
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const agent = asString(item.agent, 'unknown');
      return {
        id: asString(item.id),
        agent,
        state: asString(item.state, 'unknown'),
      };
    });

  const rawCommits = Array.isArray(obj.commits) ? obj.commits : [];
  const commits = rawCommits
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      sha: asString(item.sha),
      subject: asString(item.subject),
    }))
    .filter((c) => Boolean(c.sha || c.subject));

  const rawChanges = Array.isArray(obj.changes) ? obj.changes : [];
  const changes = rawChanges.filter((line): line is string => typeof line === 'string');

  const dirty = typeof obj.dirty === 'number' && Number.isFinite(obj.dirty) ? obj.dirty : null;

  return {
    id: id || name,
    name,
    path,
    branch: asString(obj.branch),
    head: asString(obj.head),
    dirty,
    main: asBoolean(obj.main),
    sessions,
    commits,
    changes,
    error: asString(obj.error),
  };
}

function normalizeProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = asString(obj.id);
  const name = asString(obj.name) || id;
  if (!id && !name) return null;
  const rawWorkspaces = Array.isArray(obj.workspaces) ? obj.workspaces : [];
  const workspaces = rawWorkspaces
    .map(normalizeWorkspace)
    .filter((w): w is Workspace => w !== null);

  return {
    id: id || name,
    name,
    fixedLead: obj.fixedLead === 'codex' ? 'codex' : undefined,
    workspaces,
  };
}

export function normalizeTask(raw: unknown): Task {
  if (!raw || typeof raw !== 'object' || !('id' in raw) || !asString(raw.id)) {
    throw new StudioApiError('服务端返回了无效的任务数据格式', {
      kind: 'parse',
      uncertainOutcome: true,
    });
  }
  const obj = raw as Record<string, unknown>;
  return {
    id: asString(obj.id),
    projectId: asString(obj.projectId),
    projectName: asString(obj.projectName),
    lead: obj.lead === 'antigravity' ? 'antigravity' : 'codex',
    mode: obj.mode === 'solo' ? 'solo' : 'dual',
    prompt: asString(obj.prompt),
    codex: normalizeSelection(obj.codex),
    antigravity: normalizeSelection(obj.antigravity),
    createdAt: asString(obj.createdAt),
    status: asString(obj.status, 'unknown'),
    message: asString(obj.message),
    sessionId: asString(obj.sessionId),
  };
}

function normalizeState(raw: unknown): StudioState {
  if (!raw || typeof raw !== 'object') {
    throw new StudioApiError('服务端返回了无效的状态响应', { kind: 'parse' });
  }
  const obj = raw as Record<string, unknown>;
  const rawProjects = Array.isArray(obj.projects) ? obj.projects : [];
  const rawModels =
    obj.models && typeof obj.models === 'object' ? (obj.models as Record<string, unknown>) : {};
  const rawCodex = Array.isArray(rawModels.codex) ? rawModels.codex : [];
  const rawAntigravity = Array.isArray(rawModels.antigravity) ? rawModels.antigravity : [];
  const rawTasks = Array.isArray(obj.tasks) ? obj.tasks : [];
  const rawWarnings = Array.isArray(obj.warnings) ? obj.warnings : [];

  const tasks: Task[] = [];
  for (const item of rawTasks) {
    if (item && typeof item === 'object') {
      tasks.push(normalizeTask(item));
    }
  }

  return {
    online: asBoolean(obj.online),
    projects: rawProjects.map(normalizeProject).filter((p): p is Project => p !== null),
    models: {
      codex: rawCodex.map(normalizeModel).filter((m): m is Model => m !== null),
      antigravity: rawAntigravity.map(normalizeModel).filter((m): m is Model => m !== null),
    },
    tasks,
    warnings: rawWarnings
      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0),
  };
}

async function readErrorMessage(response: Response): Promise<{ message: string; hasJsonError: boolean }> {
  try {
    const text = await response.text();
    if (!text.trim()) {
      return {
        message: `请求失败（HTTP ${response.status}）`,
        hasJsonError: false,
      };
    }
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return { message: parsed.error.trim(), hasJsonError: true };
      }
    } catch {
      // Non-JSON body
    }
    const compact = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return {
      message: `请求失败（HTTP ${response.status}）：${compact}`,
      hasJsonError: false,
    };
  } catch {
    return {
      message: `请求失败（HTTP ${response.status}）`,
      hasJsonError: false,
    };
  }
}

function createTimedSignal(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      window.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function fetchStudioState(signal?: AbortSignal, refresh = false): Promise<StudioState> {
  const timed = createTimedSignal(STATE_TIMEOUT_MS, signal);
  try {
    const response = await fetch(refresh ? '/api/state?refresh=1' : '/api/state', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'X-Studio': '1',
      },
      signal: timed.signal,
    });

    if (!response.ok) {
      const { message } = await readErrorMessage(response);
      throw new StudioApiError(message, {
        status: response.status,
        kind: 'http',
      });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new StudioApiError('无法解析 /api/state 返回的 JSON 数据', {
        status: response.status,
        kind: 'parse',
      });
    }

    return normalizeState(data);
  } catch (err) {
    if (err instanceof StudioApiError) throw err;
    if (timed.didTimeout()) {
      throw new StudioApiError('获取本机状态超时，请检查 DualAI Studio 服务与 Orca 状态', {
        kind: 'timeout',
      });
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new StudioApiError('无法连接到本机 DualAI Studio 服务，请确认服务仍在运行', {
      kind: 'network',
    });
  } finally {
    timed.cleanup();
  }
}

/**
 * POST /api/tasks — strictly single-shot, NEVER auto-retried.
 * If network/timeout/gateway/parse error occurs, uncertainOutcome is true so the UI
 * explicitly warns the user instead of re-sending.
 */
export async function createStudioTask(body: RequestBody): Promise<Task> {
  const timed = createTimedSignal(CREATE_TASK_TIMEOUT_MS);
  try {
    const response = await fetch('/api/tasks', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Studio': '1',
      },
      body: JSON.stringify(body),
      signal: timed.signal,
    });

    if (!response.ok) {
      const { message } = await readErrorMessage(response);
      throw new StudioApiError(message, {
        status: response.status,
        kind: 'http',
        uncertainOutcome: response.status >= 500,
      });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new StudioApiError(
        '服务端已返回成功状态，但响应内容无法解析。任务可能已创建，请先刷新确认任务历史，勿重复发送。',
        {
          status: response.status,
          kind: 'parse',
          uncertainOutcome: true,
        },
      );
    }

    return normalizeTask(data);
  } catch (err) {
    if (err instanceof StudioApiError) throw err;
    if (timed.didTimeout()) {
      throw new StudioApiError(
        '提交任务响应超时，任务可能已在服务端启动。为避免重复创建会话，系统不会自动重发，请点击刷新查看任务历史与工作区会话。',
        {
          kind: 'timeout',
          uncertainOutcome: true,
        },
      );
    }
    throw new StudioApiError(
      '提交任务时网络连接中断，结果未知。为避免重复创建会话，系统不会自动重发，请先刷新确认是否已生效。',
      {
        kind: 'network',
        uncertainOutcome: true,
      },
    );
  } finally {
    timed.cleanup();
  }
}

export async function createProject(name: string): Promise<string> {
  const timed = createTimedSignal(150000);
  try {
    const response = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'X-Studio': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
      signal: timed.signal,
    });
    if (!response.ok) throw new StudioApiError((await readErrorMessage(response)).message, { kind: 'http' });
    const id = asString((await response.json()).projectId);
    if (!id) throw new Error();
    return id;
  } catch (err) {
    if (err instanceof StudioApiError) throw err;
    throw new Error('无法确认创建结果，请刷新项目列表并检查本机目录，避免重复创建。');
  } finally {
    timed.cleanup();
  }
}
