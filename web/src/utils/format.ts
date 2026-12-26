function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatClockTime(date: Date | null): string {
  if (!date) return '未同步';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const ts = d.getTime();
  if (Number.isNaN(ts)) return iso;

  const diffSec = Math.floor((nowMs - ts) / 1000);
  if (diffSec < 0) return formatDateTime(iso);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)} 小时前`;

  const now = new Date(nowMs);
  const isSameYear = now.getFullYear() === d.getFullYear();
  if (isSameYear) {
    return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function shortSha(sha: string | null | undefined): string {
  if (!sha) return '—';
  return sha.trim().slice(0, 7) || '—';
}

export function shortId(id: string | null | undefined, head = 12): string {
  if (!id) return '—';
  const trimmed = id.trim();
  if (trimmed.length <= head + 4) return trimmed;
  return `${trimmed.slice(0, head)}…`;
}

export async function copyText(value: string): Promise<boolean> {
  if (!value) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
