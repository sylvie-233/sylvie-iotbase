export function formatTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function timeAgo(ms: number | null): string {
  if (!ms) return '尚未上报';
  const diff = Date.now() - ms;
  if (diff < 4_000) return '刚刚';
  if (diff < 60_000) return `${Math.round(diff / 1000)} 秒前`;
  if (diff < 3600_000) return `${Math.round(diff / 60_000)} 分钟前`;
  return `${Math.round(diff / 3600_000)} 小时前`;
}

export function shortTopic(topic: string): string {
  if (!topic.startsWith('iot/')) return topic;
  const parts = topic.split('/');
  if (parts.length >= 6) {
    return `…/${parts.slice(3).join('/')}`;
  }
  return topic;
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
