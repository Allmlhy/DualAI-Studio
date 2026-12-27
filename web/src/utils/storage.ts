import type { StudioPreferences } from '../types/studio';

const STORAGE_KEY = 'dualai.studio.preferences.v1';

const DEFAULT_PREFERENCES: StudioPreferences = {
  leads: {},
  projectId: '',
  mode: 'dual',
  codex: { model: '', effort: '' },
  antigravity: { model: '', effort: '' },
};

export function loadPreferences(): StudioPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<StudioPreferences> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFERENCES;

    return {
      leads: parsed.leads && typeof parsed.leads === 'object' ? parsed.leads : {},
      projectId: typeof parsed.projectId === 'string' ? parsed.projectId : '',
      mode: parsed.mode === 'solo' ? 'solo' : 'dual',
      codex: {
        model: typeof parsed.codex?.model === 'string' ? parsed.codex.model : '',
        effort: typeof parsed.codex?.effort === 'string' ? parsed.codex.effort : '',
      },
      antigravity: {
        model: typeof parsed.antigravity?.model === 'string' ? parsed.antigravity.model : '',
        effort: typeof parsed.antigravity?.effort === 'string' ? parsed.antigravity.effort : '',
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: StudioPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}
