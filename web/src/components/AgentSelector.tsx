import React from 'react';
import { Cpu, Sparkles } from 'lucide-react';
import type { Agent, Model, Selection, TaskMode } from '../types/studio';
import type { AgentStatusSummary } from '../utils/workspace';
import { StatusBadge } from './StatusBadge';

interface AgentSelectorProps {
  mode: TaskMode;
  models: Record<Agent, Model[]>;
  codexSelection: Selection;
  antigravitySelection: Selection;
  codexStatus: AgentStatusSummary;
  antigravityStatus: AgentStatusSummary;
  disabled: boolean;
  onChangeSelection: (agent: Agent, next: Selection) => void;
}

interface AgentCardProps {
  agent: Agent;
  title: string;
  roleDesc: string;
  models: Model[];
  selection: Selection;
  statusSummary: AgentStatusSummary;
  skipped: boolean;
  disabled: boolean;
  onChange: (next: Selection) => void;
}

const AgentModelCard: React.FC<AgentCardProps> = ({
  agent,
  title,
  roleDesc,
  models,
  selection,
  statusSummary,
  skipped,
  disabled,
  onChange,
}) => {
  const currentModel = models.find((m) => m.id === selection.model) ?? null;
  const efforts = currentModel?.efforts ?? [];
  const selectDisabled = disabled || skipped || models.length === 0;

  const handleModelChange = (nextModelId: string) => {
    const nextModel = models.find((m) => m.id === nextModelId);
    let nextEffort = '';
    if (nextModel && nextModel.efforts.length > 0) {
      if (nextModel.efforts.some((e) => e.value === nextModel.defaultEffort)) {
        nextEffort = nextModel.defaultEffort;
      } else {
        nextEffort = nextModel.efforts[0].value;
      }
    }
    onChange({ model: nextModelId, effort: nextEffort });
  };

  const handleEffortChange = (nextEffort: string) => {
    onChange({ model: selection.model, effort: nextEffort });
  };

  return (
    <div className={`agent-card is-${agent}${skipped ? ' is-skipped' : ''}`}>
      <div className="agent-card-header">
        <div className="agent-card-title-group">
          <span className={`agent-icon-box is-${agent}`} aria-hidden="true">
            {agent === 'codex' ? <Cpu size={13} /> : <Sparkles size={13} />}
          </span>
          <div className="agent-card-titles">
            <span className="agent-card-name">{title}</span>
            <span className="agent-card-role">{roleDesc}</span>
          </div>
        </div>
        {skipped ? (
          <span className="skipped-pill">单人模式不启用</span>
        ) : (
          <StatusBadge
            status={statusSummary.state}
            size="xs"
            suffix={statusSummary.activeSessions > 0 ? `×${statusSummary.activeSessions}` : undefined}
          />
        )}
      </div>

      {models.length === 0 ? (
        <div className="agent-card-empty">
          暂无可用模型（请确认本机 Orca 与服务状态）
        </div>
      ) : (
        <div className="agent-card-controls">
          <label className="field-group field-model">
            <span className="field-label">模型</span>
            <select
              className="studio-select"
              value={selection.model}
              disabled={selectDisabled}
              onChange={(e) => handleModelChange(e.target.value)}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                  {m.isDefault ? '（默认）' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="field-group field-effort">
            <span className="field-label">强度</span>
            {efforts.length > 0 ? (
              <select
                className="studio-select"
                value={selection.effort}
                disabled={selectDisabled}
                onChange={(e) => handleEffortChange(e.target.value)}
              >
                {efforts.map((eff) => (
                  <option key={eff.value} value={eff.value}>
                    {eff.label}
                  </option>
                ))}
              </select>
            ) : (
              <div className="effort-static" title="当前模型无可选推理强度参数">
                默认
              </div>
            )}
          </label>
        </div>
      )}
    </div>
  );
};

export const AgentSelector: React.FC<AgentSelectorProps> = ({
  mode,
  models,
  codexSelection,
  antigravitySelection,
  codexStatus,
  antigravityStatus,
  disabled,
  onChangeSelection,
}) => {
  return (
    <div className="agent-selector-grid">
      <AgentModelCard
        agent="codex"
        title="Codex"
        roleDesc="主区执行与协调"
        models={models.codex}
        selection={codexSelection}
        statusSummary={codexStatus}
        skipped={false}
        disabled={disabled}
        onChange={(next) => onChangeSelection('codex', next)}
      />

      <AgentModelCard
        agent="antigravity"
        title="Antigravity"
        roleDesc="协作区开发 / 审查"
        models={models.antigravity}
        selection={antigravitySelection}
        statusSummary={antigravityStatus}
        skipped={mode === 'solo'}
        disabled={disabled}
        onChange={(next) => onChangeSelection('antigravity', next)}
      />
    </div>
  );
};
