import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Activity,
  BarChart3,
  Download,
  LineChart as LineChartIcon,
  Search,
  Table2,
} from 'lucide-react';
import type {
  DeviceItem,
  Paginated,
  ProductDetail,
  TelemetryRankingItem,
  TelemetrySeries,
  ThingModel,
} from '@iotbase/types';
import type { TelemetryLine } from '@/components/telemetry/TelemetryChart';
import { downloadFile, fetcher } from '@/lib/api';
import { useBranding } from '@/hooks/useBranding';
import { EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { TelemetryChart } from '@/components/telemetry/TelemetryChart';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const RANGES = [
  { key: '1h', label: '1 小时', ms: 3600_000, interval: '1m' },
  { key: '6h', label: '6 小时', ms: 6 * 3600_000, interval: '5m' },
  { key: '24h', label: '24 小时', ms: 24 * 3600_000, interval: '15m' },
  { key: '7d', label: '7 天', ms: 7 * 24 * 3600_000, interval: '1h' },
] as const;

type RangeKey = (typeof RANGES)[number]['key'];
type ViewMode = 'chart' | 'table';

const NUMERIC_TYPES = new Set(['int', 'float', 'double', 'bool']);
const TABLE_PAGE_SIZE = 50;

function isRangeKey(value: string | null): value is RangeKey {
  return RANGES.some((item) => item.key === value);
}

/** 传 ISO8601（UTC），由服务端统一换算到 TDengine 时区，避免窗口整体偏移 */
function toIsoDateTime(ms: number): string {
  return new Date(ms).toISOString();
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

interface TelemetryRankingResult {
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  aggregate: 'avg' | 'max' | 'min' | 'sum';
  startTime: string;
  endTime: string;
  items: TelemetryRankingItem[];
}

const AGGREGATES = [
  { key: 'avg', label: '平均值' },
  { key: 'max', label: '最大值' },
  { key: 'min', label: '最小值' },
  { key: 'sum', label: '合计' },
] as const;

type RankingAggregate = (typeof AGGREGATES)[number]['key'];

const STATUS_DOT: Record<string, string> = {
  online: 'bg-teal-500',
  offline: 'bg-slate-400',
  inactive: 'bg-amber-500',
  disabled: 'bg-coral-500',
};

const STATUS_LABEL: Record<string, string> = {
  online: '在线',
  offline: '离线',
  inactive: '未激活',
  disabled: '已停用',
};

const COMPARE_LIMIT = 6;

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="data-num mt-1 text-[18px] leading-none text-ink-900">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

export function TelemetryPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const productId = searchParams.get('productId') ?? '';
  const devicePk = searchParams.get('device') ?? '';
  const identifier = searchParams.get('identifier') ?? '';
  const keywordParam = searchParams.get('keyword') ?? '';
  const rangeParam = searchParams.get('range');
  const branding = useBranding();
  const defaultRange: RangeKey = isRangeKey(branding.telemetryDefaultRange)
    ? branding.telemetryDefaultRange
    : '1h';
  const rangeKey: RangeKey = isRangeKey(rangeParam) ? rangeParam : defaultRange;
  const mode: ViewMode = searchParams.get('mode') === 'table' ? 'table' : 'chart';

  const [searchInput, setSearchInput] = useState(keywordParam);
  useEffect(() => setSearchInput(keywordParam), [keywordParam]);

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?pageSize=200',
    fetcher,
  );
  const products = productsData?.list ?? [];

  const deviceQuery = new URLSearchParams({ pageSize: '200' });
  if (productId) deviceQuery.set('productId', productId);
  if (keywordParam) deviceQuery.set('keyword', keywordParam);

  const {
    data: devicesData,
    isLoading: devicesLoading,
    error: devicesError,
  } = useSWR<Paginated<DeviceItem>>(`/devices?${deviceQuery.toString()}`, fetcher);
  const devices = devicesData?.list ?? [];

  const { data: device, error: deviceError } = useSWR<DeviceItem>(
    devicePk ? `/devices/${devicePk}` : null,
    fetcher,
  );

  // 产品/关键字筛选后自动选中第一台设备，打开页面即可看到曲线
  useEffect(() => {
    if (devicePk || devices.length === 0) return;
    setParams({ device: String(devices[0]!.id) });
  }, [devicePk, devices, setParams]);

  const { data: model, error: modelError } = useSWR<ThingModel>(
    device ? `/products/${device.productId}/thing-model` : null,
    fetcher,
  );
  const properties = useMemo(() => model?.properties ?? [], [model]);

  useEffect(() => {
    if (!model) return;
    if (identifier && properties.some((item) => item.identifier === identifier)) return;
    const preferred = properties.find((item) => NUMERIC_TYPES.has(item.dataType)) ?? properties[0];
    setParams({ identifier: preferred?.identifier ?? null });
  }, [model, properties, identifier, setParams]);

  const selected = properties.find((item) => item.identifier === identifier);
  const numeric = selected ? NUMERIC_TYPES.has(selected.dataType) : false;
  const rangeMeta = RANGES.find((item) => item.key === rangeKey) ?? RANGES[0];

  // 曲线窗口随时间滑动，打开页面后新上报的数据也能进入窗口
  const [anchor, setAnchor] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setAnchor(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const queryParams = new URLSearchParams();
  if (identifier) queryParams.set('identifier', identifier);
  queryParams.set('startTime', toIsoDateTime(anchor - rangeMeta.ms));
  queryParams.set('endTime', toIsoDateTime(anchor));
  if (mode === 'chart' && numeric) {
    queryParams.set('interval', rangeMeta.interval);
    queryParams.set('aggregate', 'avg');
  }

  const seriesKey =
    device && identifier && (mode === 'table' || numeric)
      ? `/devices/${device.id}/telemetry?${queryParams.toString()}`
      : null;

  const {
    data: series,
    isLoading: seriesLoading,
    error: seriesError,
    mutate: mutateSeries,
  } = useSWR<TelemetrySeries>(seriesKey, fetcher, {
    refreshInterval: mode === 'chart' ? 60_000 : 0,
    revalidateOnFocus: false,
  });

  const points = useMemo(() => series?.points ?? [], [series]);
  const stats = useMemo(() => {
    const values = points
      .map((point) => point.value)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (values.length === 0) return null;
    return {
      count: points.length,
      latest: values[values.length - 1]!,
      min: Math.min(...values),
      max: Math.max(...values),
      avg: values.reduce((sum, value) => sum + value, 0) / values.length,
    };
  }, [points]);

  const chartLines = useMemo<TelemetryLine[]>(
    () => [{ name: selected?.name ?? (identifier || '数值'), points: series?.points ?? [] }],
    [selected?.name, identifier, series],
  );

  // 同产品排行：按当前属性与时间范围聚合后取 Top 10
  const [rankingAggregate, setRankingAggregate] = useState<RankingAggregate>('avg');
  const rankingKey =
    device && identifier && numeric
      ? `/telemetry/ranking?${new URLSearchParams({
          productId: String(device.productId),
          identifier,
          aggregate: rankingAggregate,
          startTime: toIsoDateTime(anchor - rangeMeta.ms),
          endTime: toIsoDateTime(anchor),
          limit: '10',
        }).toString()}`
      : null;
  const {
    data: ranking,
    isLoading: rankingLoading,
    error: rankingError,
  } = useSWR<TelemetryRankingResult>(rankingKey, fetcher, { refreshInterval: 60_000 });

  const [compareIds, setCompareIds] = useState<number[]>([]);
  useEffect(() => {
    setCompareIds([]);
  }, [device?.productId, identifier]);

  function toggleCompare(pk: number): void {
    if (!compareIds.includes(pk) && compareIds.length >= COMPARE_LIMIT) {
      toast(`最多同时对比 ${COMPARE_LIMIT} 台设备`, 'error');
      return;
    }
    setCompareIds((current) =>
      current.includes(pk) ? current.filter((id) => id !== pk) : [...current, pk],
    );
  }

  const compareKey =
    compareIds.length > 0 && identifier && numeric
      ? ([
          'compare',
          compareIds.join(','),
          identifier,
          String(anchor - rangeMeta.ms),
          String(anchor),
          rangeMeta.interval,
        ] as const)
      : null;
  const {
    data: compareSeries,
    isLoading: compareLoading,
    error: compareError,
  } = useSWR<TelemetrySeries[]>(
    compareKey,
    async ([, ids, ident, startMs, endMs, interval]) => {
      const params = new URLSearchParams({
        identifier: String(ident),
        startTime: toIsoDateTime(Number(startMs)),
        endTime: toIsoDateTime(Number(endMs)),
        interval: String(interval),
        aggregate: 'avg',
      });
      return Promise.all(
        String(ids)
          .split(',')
          .filter(Boolean)
          .map((id) => fetcher<TelemetrySeries>(`/devices/${id}/telemetry?${params.toString()}`)),
      );
    },
    { revalidateOnFocus: false },
  );

  const deviceNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of ranking?.items ?? []) map.set(item.devicePk, item.deviceName);
    if (device) map.set(device.id, device.deviceName);
    return map;
  }, [ranking, device]);

  const compareLines = useMemo<TelemetryLine[]>(
    () =>
      (compareSeries ?? []).map((item, index) => ({
        name: deviceNameMap.get(compareIds[index]!) ?? item.deviceId,
        points: item.points,
      })),
    [compareSeries, compareIds, deviceNameMap],
  );

  const [tablePage, setTablePage] = useState(1);
  useEffect(() => {
    setTablePage(1);
  }, [devicePk, identifier, rangeKey, mode]);

  const tableRows = useMemo(() => {
    const start = (tablePage - 1) * TABLE_PAGE_SIZE;
    return points.slice(start, start + TABLE_PAGE_SIZE);
  }, [points, tablePage]);

  const [exporting, setExporting] = useState(false);
  async function handleExport(): Promise<void> {
    if (!device || !identifier) return;
    setExporting(true);
    try {
      await downloadFile(`/devices/${device.id}/telemetry/export`, {
        query: {
          identifier,
          startTime: queryParams.get('startTime') ?? undefined,
          endTime: queryParams.get('endTime') ?? undefined,
        },
        fallbackName: `telemetry-${device.deviceId}-${identifier}.csv`,
      });
      toast('遥测 CSV 已开始下载');
    } catch (error) {
      toast(error instanceof Error ? error.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  function submitSearch(event: FormEvent): void {
    event.preventDefault();
    setParams({ keyword: searchInput.trim() || null });
  }

  const totalDevices = devicesData?.total ?? devices.length;
  const deviceTruncated = totalDevices > devices.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">时序数据</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            跨产品与设备浏览 TDengine 遥测，支持区间聚合曲线、原始数据表格与 CSV 导出。
          </p>
        </div>
        <button
          className="btn btn-ghost"
          onClick={() => void handleExport()}
          disabled={!device || !identifier || exporting}
          title="导出当前区间原始遥测（CSV，最多 5000 条）"
        >
          <Download size={14} />
          {exporting ? '导出中…' : '导出 CSV'}
        </button>
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-mist-200 px-4 py-3">
          <select
            className="input h-8 w-[180px]"
            value={productId}
            onChange={(event) =>
              setParams({
                productId: event.target.value || null,
                device: null,
                identifier: null,
              })
            }
            aria-label="筛选产品"
          >
            <option value="">全部产品</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>

          <form className="flex items-center gap-2" onSubmit={submitSearch}>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[200px] pl-8"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="搜索设备名称或 DeviceId"
                aria-label="搜索设备"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>

          <select
            className="input h-8 min-w-[220px] max-w-[300px]"
            value={devicePk}
            onChange={(event) =>
              setParams({ device: event.target.value || null, identifier: null })
            }
            aria-label="选择设备"
          >
            {devices.length === 0 && (
              <option value="">{devicesLoading ? '正在加载设备…' : '没有匹配的设备'}</option>
            )}
            {devicePk && !devices.some((item) => String(item.id) === devicePk) && (
              <option value={devicePk}>
                {device ? `${device.deviceName}（${device.deviceId}）` : `设备 #${devicePk}`}
              </option>
            )}
            {devices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.deviceName}（{item.deviceId}）
              </option>
            ))}
          </select>

          <select
            className="input h-8 w-[190px]"
            value={identifier}
            onChange={(event) => setParams({ identifier: event.target.value || null })}
            disabled={properties.length === 0}
            aria-label="选择属性"
          >
            {properties.length === 0 && <option value="">物模型暂无属性</option>}
            {properties.map((property) => (
              <option key={property.identifier} value={property.identifier}>
                {property.name}（{property.identifier}）
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            {RANGES.map((item) => (
              <button
                key={item.key}
                className={clsx(
                  'rounded-xs border px-2 py-1 text-[11px] transition-colors',
                  rangeKey === item.key
                    ? 'border-teal-500 bg-teal-50 text-teal-700'
                    : 'border-mist-200 text-slate-600 hover:border-mist-300',
                )}
                onClick={() => {
                  setParams({ range: item.key });
                  setAnchor(Date.now());
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1 rounded-xs border border-mist-200 p-0.5">
            <button
              className={clsx(
                'flex items-center gap-1 rounded-[2px] px-2 py-1 text-[11px] transition-colors',
                mode === 'chart' ? 'bg-teal-50 text-teal-700' : 'text-slate-600 hover:bg-mist-50',
              )}
              onClick={() => setParams({ mode: null })}
            >
              <LineChartIcon size={12} />
              曲线
            </button>
            <button
              className={clsx(
                'flex items-center gap-1 rounded-[2px] px-2 py-1 text-[11px] transition-colors',
                mode === 'table' ? 'bg-teal-50 text-teal-700' : 'text-slate-600 hover:bg-mist-50',
              )}
              onClick={() => setParams({ mode: 'table' })}
            >
              <Table2 size={12} />
              原始数据
            </button>
          </div>
        </div>

        {deviceTruncated && (
          <div className="border-b border-mist-100 bg-mist-50/60 px-4 py-2 text-[11px] text-slate-500">
            共 {totalDevices} 台设备，列表仅加载前 {devices.length} 台，可使用关键字缩小范围。
          </div>
        )}

        {devicesError || deviceError || modelError ? (
          <div className="flex items-center justify-between gap-3 border-b border-mist-200 bg-coral-100/40 px-4 py-3 text-[12px] text-coral-600">
            <span>
              {devicesError
                ? `设备列表加载失败：${devicesError.message}`
                : deviceError
                  ? `设备详情加载失败：${deviceError.message}`
                  : `物模型加载失败：${modelError?.message}`}
            </span>
            <button className="btn btn-ghost h-7" onClick={() => void mutateSeries()}>
              重试
            </button>
          </div>
        ) : null}

        {!device && !devicesLoading ? (
          <EmptyState
            icon={<Activity size={16} />}
            title="没有可查询的设备"
            description="请先在「设备管理」注册设备并完成首次属性上报，再回到这里查询时序数据。"
          />
        ) : (
          <>
            {stats && (
              <div className="grid grid-cols-2 gap-px border-b border-mist-200 bg-mist-100 md:grid-cols-4">
                <StatCard
                  label="数据点"
                  value={String(stats.count)}
                  hint={`${rangeMeta.label} · ${mode === 'chart' ? `按 ${rangeMeta.interval} 聚合` : '原始点'}`}
                />
                <StatCard
                  label="最新值"
                  value={`${formatValue(stats.latest)}${selected?.specs?.unit ? ` ${selected.specs.unit}` : ''}`}
                />
                <StatCard
                  label="最小值 / 最大值"
                  value={`${formatValue(stats.min)} / ${formatValue(stats.max)}`}
                />
                <StatCard
                  label="平均值"
                  value={`${stats.avg.toFixed(2)}${selected?.specs?.unit ? ` ${selected.specs.unit}` : ''}`}
                />
              </div>
            )}

            <div className="px-4 pb-4 pt-3">
              {!device || !identifier ? (
                <div className="rounded-xs border border-dashed border-mist-200 px-4 py-10 text-center text-[12px] text-slate-400">
                  {device
                    ? '该产品的物模型尚未定义属性，请先在「产品与物模型」中添加属性。'
                    : '请选择设备。'}
                </div>
              ) : mode === 'chart' && !numeric ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xs border border-dashed border-mist-200 px-4 py-10 text-center">
                  <p className="text-[12px] text-slate-400">该属性为非数值类型，无法绘制曲线。</p>
                  <button
                    className="btn btn-ghost h-7"
                    onClick={() => setParams({ mode: 'table' })}
                  >
                    <Table2 size={12} />
                    查看原始数据
                  </button>
                </div>
              ) : seriesError ? (
                <div className="flex h-[240px] flex-col items-center justify-center gap-2 text-center">
                  <p className="text-[12px] text-coral-600">
                    时序数据加载失败：{seriesError.message}
                  </p>
                  <button className="btn btn-ghost h-7" onClick={() => void mutateSeries()}>
                    重试
                  </button>
                </div>
              ) : seriesLoading && !series ? (
                <div className="flex h-[240px] items-center justify-center text-[12px] text-slate-400">
                  正在加载时序数据…
                </div>
              ) : points.length === 0 ? (
                <div className="flex h-[240px] flex-col items-center justify-center text-center">
                  <p className="text-[12px] text-slate-400">所选区间暂无数据</p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    设备上报后，TDengine 中的数据会显示在这里。
                  </p>
                </div>
              ) : mode === 'chart' ? (
                <TelemetryChart
                  lines={chartLines}
                  unit={selected?.specs?.unit ?? null}
                  height={320}
                />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="hairline-table">
                      <thead>
                        <tr>
                          <th>时间</th>
                          <th>属性</th>
                          <th className="text-right">数值</th>
                          <th>字符串值</th>
                          <th>单位</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tableRows.map((point, index) => (
                          <tr key={`${point.ts}-${index}`}>
                            <td className="data-num text-[12px] text-slate-600">{point.ts}</td>
                            <td>
                              <span className="text-[13px] text-ink-900">{selected?.name}</span>
                              <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                                {selected?.identifier}
                              </span>
                            </td>
                            <td className="data-num text-right text-[12px]">
                              {formatValue(point.value)}
                            </td>
                            <td className="max-w-[280px] truncate font-mono text-[11px] text-slate-500">
                              {point.strValue ?? '—'}
                            </td>
                            <td className="text-[12px] text-slate-500">
                              {selected?.specs?.unit ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={tablePage}
                    pageSize={TABLE_PAGE_SIZE}
                    total={points.length}
                    onChange={setTablePage}
                  />
                </>
              )}
            </div>
          </>
        )}
      </div>

      {device && identifier && numeric && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">同产品设备排行</div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {selected?.name} · {rangeMeta.label} ·{' '}
                {AGGREGATES.find((item) => item.key === rankingAggregate)?.label}
              </div>
            </div>
            <select
              className="input h-7 w-[110px] text-[12px]"
              value={rankingAggregate}
              onChange={(event) => setRankingAggregate(event.target.value as RankingAggregate)}
              aria-label="排行聚合方式"
            >
              {AGGREGATES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {rankingError ? (
            <div className="px-4 py-6 text-center text-[12px] text-coral-600">
              排行加载失败：{rankingError.message}
            </div>
          ) : rankingLoading && !ranking ? (
            <div className="px-4 py-6 text-center text-[12px] text-slate-400">正在计算排行…</div>
          ) : (ranking?.items.length ?? 0) === 0 ? (
            <div className="px-4 py-6 text-center text-[12px] text-slate-400">
              所选区间内还没有设备上报该属性。
            </div>
          ) : (
            <ul className="divide-y divide-mist-100">
              {ranking!.items.map((item, index) => {
                const checked = compareIds.includes(item.devicePk);
                return (
                  <li
                    key={`${item.devicePk}-${item.deviceId}`}
                    className="flex items-center gap-3 px-4 py-2.5"
                  >
                    <span className="data-num w-6 text-center text-[12px] text-slate-400">
                      {index + 1}
                    </span>
                    <span
                      className={clsx(
                        'status-dot shrink-0',
                        STATUS_DOT[item.status] ?? 'bg-slate-400',
                      )}
                      title={STATUS_LABEL[item.status] ?? item.status}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-ink-900">{item.deviceName}</div>
                      <div className="truncate font-mono text-[11px] text-slate-400">
                        {item.deviceId} · {STATUS_LABEL[item.status] ?? item.status}
                      </div>
                    </div>
                    <span className="data-num shrink-0 text-[13px] text-ink-900">
                      {item.value.toFixed(2)}
                      {ranking?.unit && (
                        <span className="ml-1 text-[11px] font-normal text-slate-400">
                          {ranking.unit}
                        </span>
                      )}
                    </span>
                    <button
                      className={clsx(
                        'h-7 shrink-0 rounded-xs border px-2 text-[11px] transition-colors',
                        checked
                          ? 'border-teal-500 bg-teal-50 text-teal-700'
                          : 'border-mist-200 text-slate-600 hover:border-mist-300',
                      )}
                      onClick={() => toggleCompare(item.devicePk)}
                    >
                      {checked ? '已选对比' : '加入对比'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {compareIds.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">多设备对比</div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {selected?.name} · 已选 {compareIds.length} 台 · 按 {rangeMeta.interval} 平均聚合
              </div>
            </div>
            <button className="btn btn-ghost h-7" onClick={() => setCompareIds([])}>
              清空
            </button>
          </div>
          <div className="px-4 pb-4 pt-3">
            {compareError ? (
              <div className="py-8 text-center text-[12px] text-coral-600">
                对比数据加载失败：{compareError.message}
              </div>
            ) : compareLoading && !compareSeries ? (
              <div className="flex h-[300px] items-center justify-center text-[12px] text-slate-400">
                正在加载对比曲线…
              </div>
            ) : compareLines.length === 0 ? (
              <div className="flex h-[300px] items-center justify-center text-[12px] text-slate-400">
                所选设备在区间内暂无数据
              </div>
            ) : (
              <TelemetryChart
                lines={compareLines}
                unit={selected?.specs?.unit ?? null}
                height={300}
              />
            )}
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xs border border-mist-200 bg-white px-4 py-3 text-[11.5px] text-slate-500">
        <BarChart3 size={14} className="mt-0.5 shrink-0 text-slate-400" />
        <p className="leading-relaxed">
          曲线按所选区间自动降采样（平均值），原始数据最多返回 2000 条，CSV 导出最多 5000
          条；数据保留时长由 TDengine 保留策略控制。排行与对比最多展示 10
          台设备的聚合结果，可同时对比 6 台。
        </p>
      </div>
    </div>
  );
}
