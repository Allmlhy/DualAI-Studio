export type StatusTone =
  | 'active'
  | 'starting'
  | 'warning'
  | 'danger'
  | 'done'
  | 'idle'
  | 'muted';

export interface StatusMeta {
  key: string;
  label: string;
  tone: StatusTone;
  description: string;
  priority: number;
  isBusy: boolean;
  hasDoneCaveat?: boolean;
}

const STATUS_MAP: Record<string, StatusMeta> = {
  blocked: {
    key: 'blocked',
    label: '已阻塞',
    tone: 'danger',
    description: '会话遇到阻塞，需要人工确认或处理',
    priority: 7,
    isBusy: true,
  },
  working: {
    key: 'working',
    label: '运行中',
    tone: 'active',
    description: '会话正在执行当前任务',
    priority: 6,
    isBusy: true,
  },
  starting: {
    key: 'starting',
    label: '启动中',
    tone: 'starting',
    description: '正在启动本地智能体会话',
    priority: 5,
    isBusy: true,
  },
  waiting: {
    key: 'waiting',
    label: '等待中',
    tone: 'warning',
    description: '会话处于等待输入或等待子任务状态',
    priority: 4,
    isBusy: true,
  },
  failed: {
    key: 'failed',
    label: '失败',
    tone: 'danger',
    description: '任务启动失败或会话异常终止',
    priority: 3,
    isBusy: false,
  },
  done: {
    key: 'done',
    label: '回合结束',
    tone: 'done',
    description: '会话回合已结束，未验证任务成功；请核对 Git 变更与测试结果',
    priority: 2,
    isBusy: false,
    hasDoneCaveat: true,
  },
  unknown: {
    key: 'unknown',
    label: '状态未知',
    tone: 'muted',
    description: '暂无法确认当前会话状态',
    priority: 1,
    isBusy: false,
  },
  idle: {
    key: 'idle',
    label: '空闲',
    tone: 'idle',
    description: '当前没有活跃会话',
    priority: 0,
    isBusy: false,
  },
};

export const DONE_CAVEAT_TEXT = '回合结束仅表示会话本轮已停止，不代表任务已验证成功，请核对分支改动与测试。';

export function getStatusMeta(status: string | null | undefined): StatusMeta {
  const normalized = (status || 'unknown').trim().toLowerCase();
  const known = STATUS_MAP[normalized];
  if (known) return known;
  return {
    key: normalized || 'unknown',
    label: status?.trim() || '状态未知',
    tone: 'muted',
    description: `服务端状态：${status?.trim() || 'unknown'}`,
    priority: 1,
    isBusy: false,
  };
}

export function pickHighestPriorityStatus(states: string[]): string {
  if (states.length === 0) return 'idle';
  let best = 'idle';
  let bestPriority = -1;
  for (const state of states) {
    const meta = getStatusMeta(state);
    if (meta.priority > bestPriority) {
      best = meta.key;
      bestPriority = meta.priority;
    }
  }
  return best;
}

export function isBusyStatus(status: string): boolean {
  return getStatusMeta(status).isBusy;
}
