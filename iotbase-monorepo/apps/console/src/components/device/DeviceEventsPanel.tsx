import { useState } from 'react';
import useSWR from 'swr';
import { Activity, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import type { DeviceEventItem, DeviceItem, Paginated, ThingModel } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { clsx } from 'clsx';

const RANGES = [
  { key: '24h', label: '24 小时' },
  { key: '7d', label: '7 天' },
  { key: '30d', label: '30 天' },
] as const;

type RangeKey = (typeof RANGES)[number]['key'];

const levelMeta: Record<
  string,
  { label: string; tone: 'teal' | 'amber' | 'coral' | 'slate' }
> = {
  info: { label: '信息', tone: 'teal' },
  warn: { label: '警告', tone: 'amber' },
  error: { label: '错误', tone: 'coral' },
};

function formatEventTime(ts: string): string {
  const date = new Date(ts);
  if (!Number.isFinite(date.getTime())) return ts;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function eventKey(event: DeviceEventItem, index: number): string {
  return `${event.ts}-${event.eventId}-${index}`;
}

export function DeviceEventsPanel({
  device,
  compact = false,
  onViewAll,
}: {
  device: DeviceItem;
  compact?: boolean;
  onViewAll?: () => void;
}) {
  const [range, setRange] = useState<RangeKey>('7d');
  const [eventId, setEventId] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const pageSize = compact ? 5 : 20;

  const { data: model } = useSWR<ThingModel>(
    `/products/${device.productId}/thing-model`,
    fetcher,
  );

  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    range,
  });
  if (eventId) query.set('eventId', eventId);

  const { data, isLoading, error, mutate } = useSWR<Paginated<DeviceEventItem>>(
    `/devices/${device.id}/events?${query.toString()}`,
    fetcher,
    { refreshInterval: 60_000, revalidateOnFocus: true },
  );

  const events = data?.list ?? [];

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <span className="panel-title">{compact ? '最近事件' : '事件历史'}</span>
          {!compact && (
            <span className="text-[11px] text-slate-400">
              {data ? `共 ${data.total} 条` : '加载中…'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {compact ? (
            onViewAll && (
              <button className="btn btn-ghost h-7" onClick={onViewAll}>
                查看全部
                <ChevronRight size={13} />
              </button>
            )
          ) : (
            <>
              <select
                className="input h-7 w-[164px] text-[12px]"
                value={eventId}
                onChange={(event) => {
                  setEventId(event.target.value);
                  setPage(1);
                  setExpanded(null);
                }}
                aria-label="按事件类型筛选"
              >
                <option value="">全部事件</option>
                {(model?.events ?? []).map((item) => (
                  <option key={item.identifier} value={item.identifier}>
                    {item.name}（{item.identifier}）
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1">
                {RANGES.map((item) => (
                  <button
                    key={item.key}
                    className={clsx(
                      'rounded-xs border px-2 py-1 text-[11px] transition-colors',
                      range === item.key
                        ? 'border-teal-500 bg-teal-50 text-teal-700'
                        : 'border-mist-200 text-slate-600 hover:border-mist-300',
                    )}
                    onClick={() => {
                      setRange(item.key);
                      setPage(1);
                      setExpanded(null);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            className="rounded-xs p-1 text-slate-400 hover:bg-mist-50 hover:text-slate-600"
            onClick={() => void mutate()}
            aria-label="刷新事件"
            title="刷新"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <p className="text-[12px] text-coral-600">事件加载失败：{error.message}</p>
          <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载事件…</div>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Activity size={16} />}
          title="暂无事件"
          description="设备向 BASE/thing/event/{eventId}/post 上报事件后，这里会展示历史记录。"
        />
      ) : (
        <ul className="divide-y divide-mist-100">
          {events.map((event, index) => {
            const key = eventKey(event, index);
            const meta = levelMeta[event.level] ?? { label: event.level, tone: 'slate' as const };
            const open = expanded === key;
            return (
              <li key={key}>
                <button
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-mist-50/60"
                  onClick={() => setExpanded(open ? null : key)}
                  aria-expanded={open}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-ink-900">{event.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {event.eventId}
                      </span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {formatEventTime(event.ts)}
                    </div>
                  </div>
                  {open ? (
                    <ChevronDown size={14} className="mt-1 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight size={14} className="mt-1 shrink-0 text-slate-300" />
                  )}
                </button>
                {open && (
                  <div className="px-4 pb-3">
                    <pre className="max-h-[260px] overflow-auto rounded-xs bg-mist-50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-slate-700">
                      {JSON.stringify(event.payload ?? {}, null, 2)}
                    </pre>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!compact && data && data.total > pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onChange={(next) => {
            setPage(next);
            setExpanded(null);
          }}
        />
      )}
    </section>
  );
}
