import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Activity,
  BellRing,
  CalendarDays,
  Cpu,
  Download,
  RefreshCw,
  TimerReset,
} from 'lucide-react';
import type { AlarmLevel, OperationReport, Paginated, ProductDetail } from '@iotbase/types';
import { downloadFile, fetcher } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { toast } from '@/components/ui/Toast';
import { ReportAlarmChart, ReportMessageChart } from '@/components/reports/ReportCharts';
import { clsx } from 'clsx';

const DAY_MS = 24 * 3600_000;

type RangeKey = '7d' | '30d' | 'month' | 'lastMonth' | 'custom';

const RANGE_PRESETS: Array<{ key: RangeKey; label: string }> = [
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: 'month', label: '本月' },
  { key: 'lastMonth', label: '上月' },
  { key: 'custom', label: '自定义' },
];

const LEVEL_META: Record<
  AlarmLevel,
  { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }
> = {
  critical: { label: '紧急', tone: 'coral' },
  major: { label: '重要', tone: 'amber' },
  minor: { label: '一般', tone: 'blue' },
  info: { label: '提示', tone: 'slate' },
};

function percent(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

function formatMinutes(value: number | null): string {
  if (value === null) return '—';
  if (value < 60) return `${value.toFixed(1)} 分钟`;
  return `${(value / 60).toFixed(1)} 小时`;
}

function toDateInput(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function ResolveRange(
  range: RangeKey,
  anchor: number,
  startParam: string | null,
  endParam: string | null,
): { startMs: number; endMs: number; label: string } {
  if (range === 'custom') {
    const startMs = startParam ? Date.parse(startParam) : Number.NaN;
    const endMs = endParam ? Date.parse(endParam) : Number.NaN;
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      return {
        startMs,
        endMs,
        label: `${toDateInput(startMs)} ~ ${toDateInput(endMs)}`,
      };
    }
  }
  if (range === 'month') {
    const now = new Date(anchor);
    const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return { startMs: start, endMs: anchor, label: '本月' };
  }
  if (range === 'lastMonth') {
    const now = new Date(anchor);
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).getTime();
    return { startMs: start, endMs: end, label: '上月' };
  }
  if (range === '30d') {
    return { startMs: anchor - 30 * DAY_MS, endMs: anchor, label: '近 30 天' };
  }
  return { startMs: anchor - 7 * DAY_MS, endMs: anchor, label: '近 7 天' };
}

function Kpi({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'teal' | 'amber' | 'coral';
  icon: ReactNode;
}) {
  return (
    <div className="panel px-4 py-3.5">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>{label}</span>
        <span className="text-slate-300">{icon}</span>
      </div>
      <div
        className={clsx(
          'data-num mt-2 text-[22px] leading-none font-medium',
          tone === 'coral'
            ? 'text-coral-600'
            : tone === 'amber'
              ? 'text-amber-600'
              : tone === 'teal'
                ? 'text-teal-700'
                : 'text-ink-900',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1.5 text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

export function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rangeParam = searchParams.get('range');
  const range: RangeKey = RANGE_PRESETS.some((item) => item.key === rangeParam)
    ? (rangeParam as RangeKey)
    : '7d';
  const startParam = searchParams.get('start');
  const endParam = searchParams.get('end');
  const productId = searchParams.get('productId') ?? '';

  const [anchor, setAnchor] = useState(() => Date.now());
  const [customStart, setCustomStart] = useState(() =>
    toDateInput(startParam ? Date.parse(startParam) : Date.now() - 7 * DAY_MS),
  );
  const [customEnd, setCustomEnd] = useState(() =>
    toDateInput(endParam ? Date.parse(endParam) : Date.now()),
  );
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (startParam && Number.isFinite(Date.parse(startParam))) {
      setCustomStart(toDateInput(Date.parse(startParam)));
    }
    if (endParam && Number.isFinite(Date.parse(endParam))) {
      setCustomEnd(toDateInput(Date.parse(endParam)));
    }
  }, [startParam, endParam]);

  const rangeValue = useMemo(
    () => ResolveRange(range, anchor, startParam, endParam),
    [range, anchor, startParam, endParam],
  );

  const reportQuery = new URLSearchParams({
    startTime: new Date(rangeValue.startMs).toISOString(),
    endTime: new Date(rangeValue.endMs).toISOString(),
  });
  if (productId) reportQuery.set('productId', productId);

  const { data, isLoading, error, mutate, isValidating } = useSWR<OperationReport>(
    `/reports/operation?${reportQuery.toString()}`,
    fetcher,
    { refreshInterval: 60_000, keepPreviousData: true },
  );
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?pageSize=200',
    fetcher,
  );
  const products = productsData?.list ?? [];

  function updateParams(patch: Record<string, string | null>): void {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace: true });
  }

  function selectPreset(next: RangeKey): void {
    setAnchor(Date.now());
    if (next === 'custom') updateParams({ range: 'custom' });
    else updateParams({ range: next === '7d' ? null : next, start: null, end: null });
  }

  function applyCustom(): void {
    const startMs = new Date(`${customStart}T00:00:00`).getTime();
    const endMs = new Date(`${customEnd}T23:59:59`).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      toast('结束日期必须晚于开始日期', 'error');
      return;
    }
    if (endMs - startMs > 366 * DAY_MS) {
      toast('单次报表范围不能超过 366 天', 'error');
      return;
    }
    setAnchor(Date.now());
    updateParams({
      range: 'custom',
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
    });
  }

  async function handleExport(): Promise<void> {
    setExporting(true);
    try {
      await downloadFile('/reports/export', {
        query: {
          startTime: new Date(rangeValue.startMs).toISOString(),
          endTime: new Date(rangeValue.endMs).toISOString(),
          productId: productId || undefined,
        },
        fallbackName: 'operation-report.csv',
      });
      toast('运营报表 CSV 已开始下载');
    } catch (error) {
      toast(error instanceof Error ? error.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  const devices = data?.devices;
  const onlineRate = devices?.total ? devices.online / devices.total : 0;
  const activeRate = devices?.total ? (data?.activeDevices ?? 0) / devices.total : 0;
  const maxTop = Math.max(1, ...(data?.alarms.topDevices.map((item) => item.total) ?? []));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            <CalendarDays size={18} className="text-teal-700" />
            运营报表
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            按周期汇总设备在线、消息量与告警处理时效，支持导出 CSV 周报 / 月报。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn btn-ghost"
            onClick={() => {
              setAnchor(Date.now());
              void mutate();
            }}
            disabled={isValidating}
          >
            <RefreshCw size={14} className={isValidating ? 'animate-spin' : undefined} />
            刷新
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => void handleExport()}
            disabled={exporting || !data}
          >
            <Download size={14} />
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
        </div>
      </div>

      <div className="panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xs border border-mist-200 p-0.5">
            {RANGE_PRESETS.map((item) => (
              <button
                key={item.key}
                className={clsx(
                  'rounded-[2px] px-2.5 py-1 text-[11.5px] transition-colors',
                  range === item.key
                    ? 'bg-teal-50 text-teal-700'
                    : 'text-slate-600 hover:bg-mist-50',
                )}
                onClick={() => selectPreset(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-400">当前范围：{rangeValue.label}</span>
          <select
            className="input ml-auto h-8 w-[200px]"
            value={productId}
            onChange={(event) => updateParams({ productId: event.target.value || null })}
            aria-label="筛选产品"
          >
            <option value="">全部产品</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </div>

        {range === 'custom' && (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-mist-100 pt-2">
            <span className="text-[11px] text-slate-500">自定义日期</span>
            <input
              type="date"
              className="input h-8 w-[150px] text-[12px]"
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
              aria-label="开始日期"
            />
            <span className="text-[11px] text-slate-400">至</span>
            <input
              type="date"
              className="input h-8 w-[150px] text-[12px]"
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
              aria-label="结束日期"
            />
            <button className="btn btn-primary h-8" onClick={applyCustom}>
              应用
            </button>
            <span className="text-[11px] text-slate-400">
              自定义范围最多 366 天，结束日期按当天 23:59:59 统计。
            </span>
          </div>
        )}
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">报表加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi
              label="设备总数"
              value={isLoading && !devices ? '—' : String(devices?.total ?? 0)}
              hint={`在线 ${devices?.online ?? 0} · 离线 ${devices?.offline ?? 0}`}
              icon={<Cpu size={13} />}
            />
            <Kpi
              label="当前在线率"
              value={isLoading && !devices ? '—' : percent(onlineRate)}
              hint="实时快照，非历史平均"
              tone="teal"
              icon={<Activity size={13} />}
            />
            <Kpi
              label="区间活跃设备"
              value={isLoading && !data ? '—' : String(data?.activeDevices ?? 0)}
              hint={`活跃率 ${percent(activeRate)} · 有遥测上报`}
              icon={<Activity size={13} />}
            />
            <Kpi
              label="消息总量"
              value={isLoading && !data ? '—' : (data?.messages.total ?? 0).toLocaleString()}
              hint={`遥测 ${data?.messages.telemetry ?? 0} · 事件 ${data?.messages.events ?? 0}`}
              icon={<RefreshCw size={13} />}
            />
            <Kpi
              label="新增告警"
              value={isLoading && !data ? '—' : String(data?.alarms.total ?? 0)}
              hint={`30 分钟确认率 ${percent(data?.alarms.ackRate30m ?? 0)}`}
              tone={(data?.alarms.total ?? 0) > 0 ? 'coral' : undefined}
              icon={<BellRing size={13} />}
            />
            <Kpi
              label="告警处理时效"
              value={formatMinutes(data?.alarms.avgAckMinutes ?? null)}
              hint={`平均清除 ${formatMinutes(data?.alarms.avgClearMinutes ?? null)}`}
              icon={<TimerReset size={13} />}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <section className="panel xl:col-span-2">
              <div className="panel-head">
                <div className="panel-title">每日消息量</div>
                <span className="text-[11px] text-slate-400">遥测 + 事件，按天统计</span>
              </div>
              <div className="px-2 pb-2 pt-1">
                <ReportMessageChart report={data} />
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <div className="panel-title">每日新增告警</div>
                <span className="text-[11px] text-slate-400">{rangeValue.label}</span>
              </div>
              <div className="px-2 pb-2 pt-1">
                <ReportAlarmChart report={data} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-mist-100 px-4 py-2.5">
                {(Object.keys(LEVEL_META) as AlarmLevel[]).map((level) => (
                  <Badge key={level} tone={LEVEL_META[level].tone}>
                    {LEVEL_META[level].label} {data?.alarms.byLevel[level] ?? 0}
                  </Badge>
                ))}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="panel">
              <div className="panel-head">
                <div className="panel-title">告警处理概况</div>
                <span className="text-[11px] text-slate-400">
                  自动清除 {data?.alarms.autoCleared ?? 0} 条
                </span>
              </div>
              <div className="grid grid-cols-2 divide-x divide-mist-100 border-b border-mist-100">
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-400">已确认</div>
                  <div className="data-num mt-1 text-[18px] text-ink-900">
                    {data?.alarms.acknowledged ?? 0}
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-400">已清除</div>
                  <div className="data-num mt-1 text-[18px] text-ink-900">
                    {data?.alarms.cleared ?? 0}
                  </div>
                </div>
              </div>
              <div className="space-y-2.5 px-4 py-3 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">平均确认耗时</span>
                  <span className="data-num text-ink-900">
                    {formatMinutes(data?.alarms.avgAckMinutes ?? null)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">平均清除耗时</span>
                  <span className="data-num text-ink-900">
                    {formatMinutes(data?.alarms.avgClearMinutes ?? null)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">30 分钟内确认率</span>
                  <span className="data-num text-ink-900">
                    {percent(data?.alarms.ackRate30m ?? 0)}
                  </span>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <div className="panel-title">告警最多的设备</div>
                <span className="text-[11px] text-slate-400">Top 5</span>
              </div>
              {(data?.alarms.topDevices.length ?? 0) === 0 ? (
                <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                  所选范围没有告警
                </div>
              ) : (
                <div className="space-y-3 px-4 py-3">
                  {data!.alarms.topDevices.map((item, index) => (
                    <div key={item.devicePk}>
                      <div className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="truncate text-slate-700">
                          <span className="data-num mr-1.5 text-slate-400">{index + 1}</span>
                          {item.deviceName}
                        </span>
                        <span className="data-num shrink-0 text-slate-500">{item.total}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-mist-100">
                        <div
                          className="h-full rounded-full bg-coral-500/70"
                          style={{ width: `${Math.max(5, (item.total / maxTop) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xs border border-mist-200 bg-white px-4 py-3 text-[11.5px] leading-relaxed text-slate-500">
            <span>
              「区间活跃设备」指所选时间段内至少上报过一条遥测的设备；「当前在线率」是实时设备状态快照。
            </span>
            <span className="text-slate-300">·</span>
            <span>报表按北京时间自然日切分，默认每 60 秒自动刷新。</span>
            {data?.generatedAt && (
              <>
                <span className="text-slate-300">·</span>
                <span>生成于 {data.generatedAt}</span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
