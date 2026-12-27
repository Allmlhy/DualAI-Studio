import type { Agent } from '../types/studio';

export const agentName = { codex: 'Codex', antigravity: 'Antigravity' };
export function partner(lead: Agent): Agent {
  return lead === 'codex' ? 'antigravity' : 'codex';
}
export function roles(lead: Agent): Agent[] {
  return [lead, partner(lead)];
}
