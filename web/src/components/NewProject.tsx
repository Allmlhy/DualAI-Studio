import { useState } from 'react';
import { FolderPlus, Loader2, X } from 'lucide-react';
import { createProject } from '../api/client';
import { useModal } from '../hooks/useModal';
import type { Agent } from '../types/studio';
import { agentName, partner, roles } from '../utils/roles';

interface Props {
  onClose: () => void;
  onCreated: (id: string, lead: Agent) => Promise<void>;
}

export function NewProject({ onClose, onCreated }: Props) {
  const dialog = useModal(true);
  const [name, setName] = useState('');
  const [lead, setLead] = useState<Agent>('codex');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const folder = name.trim() || '项目名';

  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const id = await createProject(name.trim());
      await onCreated(id, lead);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败，请检查目录。');
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="create-title" className="modal-overlay"
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <form className="modal-card create-project" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <div className="modal-header">
        <div className="modal-title-group">
          <FolderPlus size={19} /><h2 className="modal-title" id="create-title">新建本机项目</h2>
        </div>
        <button type="button" className="modal-close-btn" disabled={busy} onClick={onClose} aria-label="关闭"><X size={16} /></button>
      </div>
      <div className="modal-body">
        <label>项目名称
          <input value={name} onChange={e => { setName(e.target.value); setError(''); }} maxLength={60}
            placeholder="例如 我的记账本" disabled={busy} required autoComplete="off" />
        </label>
        <div className="role-options">
          {roles('codex').map(a => <button key={a} type="button" disabled={busy}
            aria-pressed={lead === a} onClick={() => setLead(a)}>
            <b>{agentName[a]} 主区</b><span>{agentName[partner(a)]} 协作</span>
          </button>)}
        </div>
        <div className="project-paths">
          <b>主区 · main</b><code>H:/OrcaProjects/{folder}</code>
          <b>协作区 · ai/partner</b><code>H:/OrcaProjects/Worktrees/{folder}/partner</code>
        </div>
        <p>创建本地 Git 仓库、初始提交和两个工作区，并登记到 Orca。之后可互换角色。默认不创建远端仓库。</p>
        {error && <div role="alert">{error}</div>}
      </div>
      <div className="modal-footer">
        <button type="button" className="secondary-btn" disabled={busy} onClick={onClose}>取消</button>
        <button type="submit" className="primary-send-btn" disabled={busy || !name.trim()}>
          {busy && <Loader2 className="spin" size={14} />}{busy ? '正在创建…' : '创建并打开'}
        </button>
      </div>
    </form>
  </dialog>;
}
