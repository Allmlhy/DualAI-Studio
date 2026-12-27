import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Cpu,
  Gauge,
  Layers,
  Orbit,
  RefreshCw,
  SquareTerminal,
  WifiOff,
} from 'lucide-react';
import type { Agent, Model } from '../types/studio';
import { formatDateTime, formatRelativeTime } from '../utils/format';
import '../styles/quota.css';

export interface QuotaViewProps {
  models: Record<Agent, Model[]>;
}

interface QuotaWindow {
  label: string;
  model: string;
  remaining: number | null;
  resetAt: string;
  group?: string;
  models?: string[];
}

interface ProviderQuota {
  error: string;
  windows: QuotaWindow[];
}

interface QuotaResponse {
  checkedAt: string;
  providers: Record<Agent, ProviderQuota>;
}

interface SharedGroupEntry {
  key: string;
  name: string;
  windows: QuotaWindow[];
  models: string[];
}

interface ModelQuotaEntry {
  id: string;
  label: string;
  isDefault: boolean;
  isKnown: boolean;
  windows: QuotaWindow[];
  groupNames: string[];
}

type RemainingTone = 'healthy' | 'warn' | 'low' | 'missing';

interface ProviderMeta {
  agent: Agent;
  name: string;
  roleDesc: string;
}

const PROVIDERS: ProviderMeta[] = [
  { agent: 'codex', name: 'Codex', roleDesc: '主区 · 协调与执行' },
  { agent: 'antigravity', name: 'Antigravity', roleDesc: '协作区 · 开发与审查' },
];

const QUOTA_TIMEOUT_MS = 45_000;
const CLOCK_TICK_MS = 30_000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function normalizeWindow(raw: unknown): QuotaWindow | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const remaining =
    typeof obj.remaining === 'number' && Number.isFinite(obj.remaining)
      ? obj.remaining
      : null;
  const group = asTrimmedString(obj.group);
  const models = normalizeStringList(obj.models);

  const normalized: QuotaWindow = {
    label: asTrimmedString(obj.label),
    model: asTrimmedString(obj.model),
    remaining,
    resetAt: asTrimmedString(obj.resetAt),
  };
  if (group) normalized.group = group;
  if (models.length > 0) normalized.models = models;
  return normalized;
}

function normalizeProviderQuota(raw: unknown): ProviderQuota {
  if (!raw || typeof raw !== 'object') {
    return { error: '', windows: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawWindows = Array.isArray(obj.windows) ? obj.windows : [];
  const windows = rawWindows
    .map(normalizeWindow)
    .filter((w): w is QuotaWindow => w !== null);
  return {
    error: asTrimmedString(obj.error),
    windows,
  };
}

function normalizeQuotaResponse(raw: unknown): QuotaResponse {
  if (!raw || typeof raw !== 'object') {
    throw new Error('服务端返回了无效的额度数据格式');
  }
  const obj = raw as Record<string, unknown>;
  const rawProviders =
    obj.providers && typeof obj.providers === 'object'
      ? (obj.providers as Record<string, unknown>)
      : {};

  return {
    checkedAt: asTrimmedString(obj.checkedAt),
    providers: {
      codex: normalizeProviderQuota(rawProviders.codex),
      antigravity: normalizeProviderQuota(rawProviders.antigravity),
    },
  };
}

async function readQuotaErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text.trim()) {
      return `获取模型额度失败（HTTP ${response.status}）`;
    }
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Non-JSON response body
    }
    const compact = text.replace(/\s+/g, ' ').trim().slice(0, 180);
    return `获取模型额度失败（HTTP ${response.status}）：${compact}`;
  } catch {
    return `获取模型额度失败（HTTP ${response.status}）`;
  }
}

function getRemainingTone(remaining: number | null): RemainingTone {
  if (remaining === null) return 'missing';
  if (remaining < 20) return 'low';
  if (remaining < 50) return 'warn';
  return 'healthy';
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function formatRemainingPercent(remaining: number | null): string {
  if (remaining === null) return '未提供';
  const rounded = Math.round(remaining * 10) / 10;
  const safe = rounded === 0 ? 0 : rounded;
  return `${Number.isInteger(safe) ? safe : safe.toFixed(1)}%`;
}

function formatResetInfo(
  iso: string,
  nowMs: number,
): { provided: boolean; countdown: string; localLabel: string; fullTitle: string } {
  if (!iso) {
    return { provided: false, countdown: '', localLabel: '未提供', fullTitle: '' };
  }
  const date = new Date(iso);
  const ts = date.getTime();
  if (Number.isNaN(ts)) {
    return { provided: true, countdown: '', localLabel: iso, fullTitle: iso };
  }

  const now = new Date(nowMs);
  const fullLocal = formatDateTime(iso);
  const isSameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTomorrow =
    tomorrow.getFullYear() === date.getFullYear() &&
    tomorrow.getMonth() === date.getMonth() &&
    tomorrow.getDate() === date.getDate();

  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  let localLabel: string;
  if (isSameDay) {
    localLabel = `今天 ${hm}`;
  } else if (isTomorrow) {
    localLabel = `明天 ${hm}`;
  } else if (now.getFullYear() === date.getFullYear()) {
    localLabel = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${hm}`;
  } else {
    localLabel = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${hm}`;
  }

  const diffMs = ts - nowMs;
  let countdown: string;
  if (diffMs <= 0) {
    countdown = '已到重置时间';
  } else if (diffMs < 60_000) {
    countdown = '不足 1 分钟后重置';
  } else {
    const totalMinutes = Math.ceil(diffMs / 60_000);
    if (totalMinutes < 60) {
      countdown = `${totalMinutes} 分钟后重置`;
    } else if (totalMinutes < 1_440) {
      const hours = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;
      countdown = mins > 0 ? `${hours} 小时 ${mins} 分钟后重置` : `${hours} 小时后重置`;
    } else {
      const days = Math.floor(totalMinutes / 1_440);
      const hours = Math.floor((totalMinutes % 1_440) / 60);
      countdown = hours > 0 ? `${days} 天 ${hours} 小时后重置` : `${days} 天后重置`;
    }
  }

  return {
    provided: true,
    countdown,
    localLabel,
    fullTitle: `${fullLocal}（UTC: ${iso}）`,
  };
}

function classifyProviderQuota(
  providerQuota: ProviderQuota,
  knownModels: Model[],
): {
  accountWindows: QuotaWindow[];
  sharedGroups: SharedGroupEntry[];
  modelEntries: ModelQuotaEntry[];
  ungroupedCount: number;
  independentModelCount: number;
  lowestRemaining: number | null;
} {
  const accountWindows: QuotaWindow[] = [];
  const groupMap = new Map<string, SharedGroupEntry>();
  const modelWindowMap = new Map<string, QuotaWindow[]>();
  const modelToGroups = new Map<string, string[]>();
  let lowestRemaining: number | null = null;

  for (const w of providerQuota.windows) {
    if (w.remaining !== null) {
      lowestRemaining =
        lowestRemaining === null ? w.remaining : Math.min(lowestRemaining, w.remaining);
    }

    if (w.model) {
      const existing = modelWindowMap.get(w.model);
      if (existing) {
        existing.push(w);
      } else {
        modelWindowMap.set(w.model, [w]);
      }
      continue;
    }

    const groupModels = w.models ?? [];
    const groupName = w.group ?? '';
    if (groupModels.length > 0 || groupName) {
      const groupKey = groupName
        ? `name:${groupName}`
        : `models:${[...groupModels].sort().join('|')}`;
      let entry = groupMap.get(groupKey);
      if (!entry) {
        entry = {
          key: groupKey,
          name: groupName || '共享分组',
          windows: [],
          models: [],
        };
        groupMap.set(groupKey, entry);
      }
      entry.windows.push(w);
      for (const modelId of groupModels) {
        if (!entry.models.includes(modelId)) {
          entry.models.push(modelId);
        }
        const assigned = modelToGroups.get(modelId);
        if (!assigned) {
          modelToGroups.set(modelId, [entry.name]);
        } else if (!assigned.includes(entry.name)) {
          assigned.push(entry.name);
        }
      }
      continue;
    }

    accountWindows.push(w);
  }

  const sharedGroups = Array.from(groupMap.values());
  const knownMap = new Map<string, Model>();
  for (const m of knownModels) {
    knownMap.set(m.id, m);
  }

  const orderedModelIds: string[] = [];
  const seenModelIds = new Set<string>();
  for (const m of knownModels) {
    if (!seenModelIds.has(m.id)) {
      seenModelIds.add(m.id);
      orderedModelIds.push(m.id);
    }
  }
  for (const modelId of modelWindowMap.keys()) {
    if (!seenModelIds.has(modelId)) {
      seenModelIds.add(modelId);
      orderedModelIds.push(modelId);
    }
  }

  const modelEntries: ModelQuotaEntry[] = [];
  let ungroupedCount = 0;
  let independentModelCount = 0;

  for (const id of orderedModelIds) {
    const known = knownMap.get(id);
    const windows = modelWindowMap.get(id) ?? [];
    const groupNames = modelToGroups.get(id) ?? [];
    if (windows.length > 0) {
      independentModelCount += 1;
    }
    if (windows.length === 0 && groupNames.length === 0) {
      ungroupedCount += 1;
    }
    modelEntries.push({
      id,
      label: known?.label || id,
      isDefault: Boolean(known?.isDefault),
      isKnown: Boolean(known),
      windows,
      groupNames,
    });
  }

  return {
    accountWindows,
    sharedGroups,
    modelEntries,
    ungroupedCount,
    independentModelCount,
    lowestRemaining,
  };
}

const WindowTile: React.FC<{
  windowItem: QuotaWindow;
  fallbackLabel: string;
  nowMs: number;
}> = ({ windowItem, fallbackLabel, nowMs }) => {
  const label = windowItem.label || fallbackLabel;
  const tone = getRemainingTone(windowItem.remaining);
  const percentText = formatRemainingPercent(windowItem.remaining);
  const clamped = windowItem.remaining !== null ? clampPercent(windowItem.remaining) : 0;
  const resetInfo = formatResetInfo(windowItem.resetAt, nowMs);

  return (
    <div className={`quota-window-tile tone-${tone}`}>
      <div className="quota-window-top">
        <span className="quota-window-label" title={label}>
          {label}
        </span>
        <span className={`quota-percent mono tone-${tone}`}>{percentText}</span>
      </div>

      <div
        className={`quota-bar-track${tone === 'missing' ? ' is-missing' : ''}`}
        role={windowItem.remaining !== null ? 'progressbar' : undefined}
        aria-valuenow={windowItem.remaining !== null ? Math.round(clamped) : undefined}
        aria-valuemin={windowItem.remaining !== null ? 0 : undefined}
        aria-valuemax={windowItem.remaining !== null ? 100 : undefined}
        aria-label={`${label} 剩余额度 ${percentText}`}
      >
        {windowItem.remaining !== null && (
          <div className={`quota-bar-fill tone-${tone}`} style={{ width: `${clamped}%` }} />
        )}
      </div>

      <div className="quota-reset-row" title={resetInfo.fullTitle || undefined}>
        <Clock size={12} aria-hidden="true" />
        {resetInfo.provided ? (
          <>
            {resetInfo.countdown && (
              <>
                <span className="quota-reset-countdown">{resetInfo.countdown}</span>
                <span className="quota-reset-sep" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            <span className="quota-reset-time mono">{resetInfo.localLabel}</span>
          </>
        ) : (
          <span className="quota-reset-missing">重置时间：未提供</span>
        )}
      </div>
    </div>
  );
};

const ProviderQuotaCard: React.FC<{
  meta: ProviderMeta;
  providerQuota: ProviderQuota;
  knownModels: Model[];
  nowMs: number;
}> = ({ meta, providerQuota, knownModels, nowMs }) => {
  const {
    accountWindows,
    sharedGroups,
    modelEntries,
    independentModelCount,
  } = useMemo(
    () => classifyProviderQuota(providerQuota, knownModels),
    [providerQuota, knownModels],
  );

  const knownMap = useMemo(() => {
    const map = new Map<string, Model>();
    for (const m of knownModels) {
      map.set(m.id, m);
    }
    return map;
  }, [knownModels]);

  // When shared groups exist, avoid repeating models that are already displayed in a group
  // unless they also have an independent model-specific quota window.
  const displayedModelEntries = useMemo(() => {
    if (sharedGroups.length === 0) return modelEntries;
    return modelEntries.filter((entry) => entry.windows.length > 0 || entry.groupNames.length === 0);
  }, [modelEntries, sharedGroups.length]);

  const hasAccountWindows = accountWindows.length > 0;
  const hasGroups = sharedGroups.length > 0;
  const hasAnyWindows = providerQuota.windows.length > 0;

  let scopeBadgeText = '未提供额度';
  let scopeBadgeTone: 'codex' | 'antigravity' | 'neutral' | 'danger' = 'neutral';
  if (providerQuota.error && !hasAnyWindows) {
    scopeBadgeText = '获取失败';
    scopeBadgeTone = 'danger';
  } else if (hasGroups && !hasAccountWindows) {
    scopeBadgeText = `分组共享 · ${sharedGroups.length} 组`;
    scopeBadgeTone = meta.agent;
  } else if (hasAccountWindows && !hasGroups) {
    scopeBadgeText = '账号共享';
    scopeBadgeTone = meta.agent;
  } else if (hasGroups && hasAccountWindows) {
    scopeBadgeText = `账号与分组共享`;
    scopeBadgeTone = meta.agent;
  } else if (independentModelCount > 0) {
    scopeBadgeText = '模型独立额度';
    scopeBadgeTone = meta.agent;
  }

  return (
    <section
      className={`studio-card quota-provider-card is-${meta.agent}`}
      aria-label={`${meta.name} 模型额度`}
    >
      <header className="quota-provider-header">
        <div className="quota-provider-identity">
          <span className={`quota-provider-icon is-${meta.agent}`} aria-hidden="true">
            {meta.agent === 'codex' ? <SquareTerminal size={19} /> : <Orbit size={19} />}
          </span>
          <div className="quota-provider-titles">
            <h2 className="quota-provider-name">{meta.name}</h2>
            <span className="quota-provider-role">{meta.roleDesc}</span>
          </div>
        </div>

        <div className="quota-provider-badges">
          {providerQuota.error && hasAnyWindows && (
            <span className="quota-scope-pill is-danger">存在异常</span>
          )}
          <span className={`quota-scope-pill is-${scopeBadgeTone}`}>{scopeBadgeText}</span>
          <span className="quota-scope-pill is-neutral mono">{knownModels.length} 个模型</span>
        </div>
      </header>

      {providerQuota.error && (
        <div className="quota-provider-error" role="alert">
          <AlertCircle size={15} aria-hidden="true" />
          <span>{providerQuota.error}</span>
        </div>
      )}

      {/* Account-level shared windows (shown when present, or when no windows exist at all) */}
      {(hasAccountWindows || (!hasGroups && independentModelCount === 0)) && (
        <div className="quota-section">
          <div className="quota-section-head">
            <div className="quota-section-title-group">
              <h3 className="quota-section-title">
                <Gauge size={14} aria-hidden="true" />
                <span>账号共享窗口</span>
              </h3>
              <span className="quota-section-count mono">{accountWindows.length}</span>
            </div>
            {hasAccountWindows && (
              <p className="quota-section-note">全账号共享额度窗口</p>
            )}
          </div>

          {hasAccountWindows ? (
            <div className="quota-window-grid">
              {accountWindows.map((w, idx) => (
                <WindowTile
                  key={`${w.label || 'shared'}-${idx}`}
                  windowItem={w}
                  fallbackLabel={`账号共享窗口 ${idx + 1}`}
                  nowMs={nowMs}
                />
              ))}
            </div>
          ) : (
            <div className="quota-empty-box">未提供账号共享额度窗口</div>
          )}
        </div>
      )}

      {/* Group-level shared windows (e.g. Antigravity Gemini / Claude shared groups) */}
      {hasGroups && (
        <div className="quota-section">
          <div className="quota-section-head">
            <div className="quota-section-title-group">
              <h3 className="quota-section-title">
                <Layers size={14} aria-hidden="true" />
                <span>共享分组额度</span>
              </h3>
              <span className="quota-section-count mono">{sharedGroups.length} 组</span>
            </div>
            <p className="quota-section-note">各分组独立计数，仅适用于组内列出的模型</p>
          </div>

          <div className="quota-group-list">
            {sharedGroups.map((group) => (
              <article key={group.key} className="quota-group-card">
                <div className="quota-group-head">
                  <div className="quota-group-title-wrap">
                    <span className="quota-group-dot" aria-hidden="true" />
                    <h4 className="quota-group-name">{group.name}</h4>
                    <span className="quota-group-tag">分组共享</span>
                  </div>
                  <span className="quota-section-count mono">
                    适用 {group.models.length} 个模型
                  </span>
                </div>

                <div className="quota-group-body">
                  <div className="quota-window-grid">
                    {group.windows.map((w, idx) => (
                      <WindowTile
                        key={`${group.key}-${w.label || 'win'}-${idx}`}
                        windowItem={w}
                        fallbackLabel={`窗口 ${idx + 1}`}
                        nowMs={nowMs}
                      />
                    ))}
                  </div>

                  <div className="quota-group-models">
                    <span className="quota-group-models-label">
                      <Cpu size={12} aria-hidden="true" />
                      <span>适用模型清单</span>
                    </span>
                    {group.models.length > 0 ? (
                      <div className="quota-group-model-chips">
                        {group.models.map((modelId) => {
                          const known = knownMap.get(modelId);
                          const displayLabel = known?.label || modelId;
                          const showId = Boolean(known?.label && known.label !== modelId);
                          return (
                            <span
                              key={modelId}
                              className="quota-model-chip"
                              title={showId ? `${displayLabel} (${modelId})` : modelId}
                            >
                              <span className="quota-model-chip-label">{displayLabel}</span>
                              {known?.isDefault && (
                                <span className="quota-mini-pill is-default">默认</span>
                              )}
                              {showId && (
                                <span className="quota-model-chip-id mono">{modelId}</span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="quota-empty-box">未提供适用模型清单</div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Individual model quotas / models not assigned to any shared group */}
      {displayedModelEntries.length > 0 ? (
        <div className="quota-section">
          <div className="quota-section-head">
            <div className="quota-section-title-group">
              <h3 className="quota-section-title">
                <Cpu size={14} aria-hidden="true" />
                <span>
                  {independentModelCount > 0
                    ? '模型独立额度'
                    : hasGroups
                      ? '未归属共享组的模型'
                      : '各模型独立额度'}
                </span>
              </h3>
              <span className="quota-section-count mono">{displayedModelEntries.length}</span>
            </div>
            {independentModelCount === 0 && hasAccountWindows && (
              <p className="quota-section-note">
                未返回模型独立额度，账号共享额度请见上方窗口
              </p>
            )}
            {independentModelCount === 0 && hasGroups && (
              <p className="quota-section-note">
                以下模型未列入上方共享分组，且未返回独立额度
              </p>
            )}
          </div>

          <div className="quota-model-list">
            {displayedModelEntries.map((entry) => {
              const hasOwnWindows = entry.windows.length > 0;
              const showId = entry.label !== entry.id;
              return (
                <div
                  key={entry.id}
                  className={`quota-model-row${hasOwnWindows ? '' : ' is-empty-quota'}`}
                >
                  <div className="quota-model-head">
                    <div className="quota-model-identity">
                      <div className="quota-model-name-line">
                        <span className="quota-model-name">{entry.label}</span>
                        {entry.isDefault && (
                          <span className="quota-mini-pill is-default">默认</span>
                        )}
                        {!entry.isKnown && (
                          <span className="quota-mini-pill is-extra">未在可用列表</span>
                        )}
                        {entry.groupNames.map((gName) => (
                          <span key={gName} className="quota-mini-pill is-group-ref">
                            属 {gName} 组
                          </span>
                        ))}
                      </div>
                      {showId && <span className="quota-model-id mono">{entry.id}</span>}
                    </div>

                    {!hasOwnWindows && (
                      <div className="quota-model-unprovided">
                        <span className="quota-unprovided-field">
                          <span className="quota-unprovided-key">剩余</span>
                          <span className="quota-unprovided-val">未提供</span>
                        </span>
                        <span className="quota-unprovided-field">
                          <span className="quota-unprovided-key">重置</span>
                          <span className="quota-unprovided-val">未提供</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {hasOwnWindows && (
                    <div className="quota-model-windows">
                      {entry.windows.map((w, idx) => {
                        const tone = getRemainingTone(w.remaining);
                        const percentText = formatRemainingPercent(w.remaining);
                        const clamped = w.remaining !== null ? clampPercent(w.remaining) : 0;
                        const resetInfo = formatResetInfo(w.resetAt, nowMs);
                        const windowLabel =
                          w.label && w.label !== entry.label && w.label !== entry.id
                            ? w.label
                            : entry.windows.length > 1
                              ? `独立窗口 ${idx + 1}`
                              : '独立额度';

                        return (
                          <div
                            key={`${entry.id}-${w.label || 'own'}-${idx}`}
                            className="quota-model-window-item"
                          >
                            <div className="quota-model-window-top">
                              <span className="quota-model-window-label">{windowLabel}</span>
                              <span className={`quota-percent is-sm mono tone-${tone}`}>
                                {percentText}
                              </span>
                            </div>

                            <div
                              className={`quota-bar-track is-compact${tone === 'missing' ? ' is-missing' : ''}`}
                              role={w.remaining !== null ? 'progressbar' : undefined}
                              aria-valuenow={w.remaining !== null ? Math.round(clamped) : undefined}
                              aria-valuemin={w.remaining !== null ? 0 : undefined}
                              aria-valuemax={w.remaining !== null ? 100 : undefined}
                              aria-label={`${entry.label} ${windowLabel} 剩余额度 ${percentText}`}
                            >
                              {w.remaining !== null && (
                                <div
                                  className={`quota-bar-fill tone-${tone}`}
                                  style={{ width: `${clamped}%` }}
                                />
                              )}
                            </div>

                            <div className="quota-reset-row" title={resetInfo.fullTitle || undefined}>
                              <Clock size={11.5} aria-hidden="true" />
                              {resetInfo.provided ? (
                                <>
                                  {resetInfo.countdown && (
                                    <>
                                      <span className="quota-reset-countdown">
                                        {resetInfo.countdown}
                                      </span>
                                      <span className="quota-reset-sep" aria-hidden="true">
                                        ·
                                      </span>
                                    </>
                                  )}
                                  <span className="quota-reset-time mono">
                                    {resetInfo.localLabel}
                                  </span>
                                </>
                              ) : (
                                <span className="quota-reset-missing">重置时间：未提供</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : hasGroups && knownModels.length > 0 ? (
        <div className="quota-footer-note">
          当前 {knownModels.length} 个可用模型均已归属上述共享分组，未提供单模型独立额度。
        </div>
      ) : !hasGroups && knownModels.length === 0 ? (
        <div className="quota-section">
          <div className="quota-section-head">
            <h3 className="quota-section-title">
              <Cpu size={14} aria-hidden="true" />
              <span>各模型独立额度</span>
            </h3>
          </div>
          <div className="quota-empty-box">未提供可用模型及独立额度</div>
        </div>
      ) : null}
    </section>
  );
};

export const QuotaView: React.FC<QuotaViewProps> = ({ models }) => {
  const [data, setData] = useState<QuotaResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const loadQuotas = useCallback(async (forceRefresh: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const reqId = requestIdRef.current + 1;
    requestIdRef.current = reqId;

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, QUOTA_TIMEOUT_MS);

    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const response = await fetch(forceRefresh ? '/api/quotas?refresh=1' : '/api/quotas', {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'X-Studio': '1',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const message = await readQuotaErrorMessage(response);
        throw new Error(message);
      }

      let rawJson: unknown;
      try {
        rawJson = await response.json();
      } catch {
        throw new Error('无法解析 /api/quotas 返回的 JSON 数据');
      }

      const normalized = normalizeQuotaResponse(rawJson);
      if (requestIdRef.current === reqId) {
        setData(normalized);
        setError(null);
        setNowMs(Date.now());
      }
    } catch (err) {
      if (requestIdRef.current !== reqId) return;
      if (timedOut) {
        setError('查询模型额度超时，请稍后点击刷新重试');
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      } else if (err instanceof Error && err.message) {
        setError(err.message);
      } else {
        setError('无法连接到本机 DualAI Studio 服务，请确认服务仍在运行');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (requestIdRef.current === reqId) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadQuotas(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadQuotas]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  const summary = useMemo(() => {
    if (!data) return null;
    const codexInfo = classifyProviderQuota(data.providers.codex, models.codex ?? []);
    const agInfo = classifyProviderQuota(data.providers.antigravity, models.antigravity ?? []);
    const totalWindows =
      data.providers.codex.windows.length + data.providers.antigravity.windows.length;
    const totalGroups = codexInfo.sharedGroups.length + agInfo.sharedGroups.length;
    return {
      codexLowest: codexInfo.lowestRemaining,
      codexError: data.providers.codex.error,
      agLowest: agInfo.lowestRemaining,
      agError: data.providers.antigravity.error,
      totalWindows,
      totalGroups,
    };
  }, [data, models]);

  const busy = isLoading || isRefreshing;
  const checkedAtValid = Boolean(data?.checkedAt && !Number.isNaN(new Date(data.checkedAt).getTime()));

  return (
    <div className="quota-page" aria-busy={busy}>
      {/* Overview Header Card */}
      <section className="studio-card quota-header-card">
        <div className="quota-header-top">
          <div className="quota-title-group">
            <span className="quota-title-icon" aria-hidden="true">
              <Gauge size={19} />
            </span>
            <div className="quota-title-text">
              <h1 className="quota-page-title">模型额度</h1>
              <p className="quota-page-subtitle">
                按提供商展示账号共享窗口、共享分组及各模型的剩余比例与重置时间
              </p>
            </div>
          </div>

          <div className="quota-header-actions">
            <div
              className="quota-checked-pill"
              title={
                checkedAtValid && data?.checkedAt
                  ? `${formatDateTime(data.checkedAt)}（UTC: ${data.checkedAt}）`
                  : undefined
              }
            >
              <Clock size={13} aria-hidden="true" />
              <span className="quota-checked-label">检测时间</span>
              <span className="quota-checked-value mono">
                {isLoading && !data
                  ? '查询中…'
                  : data?.checkedAt
                    ? formatDateTime(data.checkedAt)
                    : '未提供'}
              </span>
              {checkedAtValid && data?.checkedAt && (
                <span className="quota-checked-rel">
                  （{formatRelativeTime(data.checkedAt, nowMs)}）
                </span>
              )}
            </div>

            <button
              type="button"
              className="quota-refresh-btn"
              onClick={() => void loadQuotas(true)}
              disabled={busy}
            >
              <RefreshCw size={14} className={busy ? 'spin' : undefined} aria-hidden="true" />
              <span>{isRefreshing ? '刷新中…' : '刷新额度'}</span>
            </button>
          </div>
        </div>

        {summary && (
          <div className="quota-summary-strip">
            <div className="quota-summary-item">
              <span className="quota-summary-label">Codex 最低剩余</span>
              <span
                className={`quota-summary-value mono${
                  summary.codexLowest !== null
                    ? ` tone-${getRemainingTone(summary.codexLowest)}`
                    : summary.codexError
                      ? ' tone-low'
                      : ' is-missing'
                }`}
              >
                {summary.codexLowest !== null
                  ? formatRemainingPercent(summary.codexLowest)
                  : summary.codexError
                    ? '获取异常'
                    : '未提供'}
              </span>
            </div>

            <div className="quota-summary-item">
              <span className="quota-summary-label">Antigravity 最低剩余</span>
              <span
                className={`quota-summary-value mono${
                  summary.agLowest !== null
                    ? ` tone-${getRemainingTone(summary.agLowest)}`
                    : summary.agError
                      ? ' tone-low'
                      : ' is-missing'
                }`}
              >
                {summary.agLowest !== null
                  ? formatRemainingPercent(summary.agLowest)
                  : summary.agError
                    ? '获取异常'
                    : '未提供'}
              </span>
            </div>

            <div className="quota-summary-item">
              <span className="quota-summary-label">已返回额度窗口</span>
              <span className={`quota-summary-value mono${summary.totalWindows === 0 ? ' is-missing' : ''}`}>
                {summary.totalWindows > 0
                  ? summary.totalGroups > 0
                    ? `${summary.totalWindows} 个（含 ${summary.totalGroups} 个分组）`
                    : `${summary.totalWindows} 个`
                  : '未提供'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Request-level Error Banner */}
      {error && (
        <div className="quota-error-banner" role="alert">
          <div className="quota-error-banner-left">
            <WifiOff size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="quota-retry-btn"
            onClick={() => void loadQuotas(true)}
            disabled={busy}
          >
            <RefreshCw size={12} className={busy ? 'spin' : undefined} aria-hidden="true" />
            <span>重试</span>
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {isLoading && !data ? (
        <div className="quota-provider-grid" aria-label="正在加载模型额度">
          {PROVIDERS.map((meta) => (
            <section
              key={meta.agent}
              className={`studio-card quota-provider-card is-${meta.agent}`}
            >
              <div className="quota-provider-header">
                <div className="quota-provider-identity">
                  <span className={`quota-provider-icon is-${meta.agent}`} aria-hidden="true">
                    {meta.agent === 'codex' ? <SquareTerminal size={19} /> : <Orbit size={19} />}
                  </span>
                  <div className="quota-provider-titles">
                    <h2 className="quota-provider-name">{meta.name}</h2>
                    <span className="quota-provider-role">{meta.roleDesc}</span>
                  </div>
                </div>
              </div>
              <div className="quota-section">
                <div className="quota-skeleton-bar quota-skeleton-line is-short" />
                <div className="quota-window-grid">
                  <div className="quota-skeleton-bar quota-skeleton-tile" />
                  <div className="quota-skeleton-bar quota-skeleton-tile" />
                </div>
              </div>
              <div className="quota-section">
                <div className="quota-skeleton-bar quota-skeleton-line is-mid" />
                <div className="quota-skeleton-bar quota-skeleton-row" />
                <div className="quota-skeleton-bar quota-skeleton-row" />
              </div>
            </section>
          ))}
        </div>
      ) : data ? (
        <div className="quota-provider-grid">
          {PROVIDERS.map((meta) => (
            <ProviderQuotaCard
              key={meta.agent}
              meta={meta}
              providerQuota={data.providers[meta.agent]}
              knownModels={models[meta.agent] ?? []}
              nowMs={nowMs}
            />
          ))}
        </div>
      ) : (
        <div className="studio-card full-empty">
          <Gauge size={24} className="empty-icon" aria-hidden="true" />
          <h2 className="empty-title">暂未获取到模型额度</h2>
          <p className="empty-desc">
            未能从本机服务端加载额度信息，请确认 DualAI Studio 服务与提供商登录状态后重试。
          </p>
        </div>
      )}
    </div>
  );
};
