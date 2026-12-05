import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import * as echarts from 'echarts';
import { Activity, LineChart as LineChartIcon } from 'lucide-react';
import type {
  DeviceItem,
  LatestTelemetryItem,
  TelemetrySeries,
  ThingModel,
} from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { EmptyState } from '@/components/ui/Badge';
import { clsx } from 'clsx';

const RANGES = [
  { key: '1h', label: '1 小时', ms: 3600_000, interval: '1m' },
  { key: '6h', label: '6 小时', ms: 6 * 3600_000, interval: '5m' },
  { key: '24h', label: '24 小时', ms: 24 * 3600_000, interval: '15m' },
] as const;

type RangeKey = (typeof RANGES)[number]['key'];

const NUMERIC_TYPES = new Set(['int', 'float', 'double', 'bool']);

function toLocalDateTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function TelemetryChart({
  series,
  unit,
}: {
  series: TelemetrySeries | undefined;
  unit: string | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current);
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const points = (series?.points ?? []).map((point) => [
      new Date(point.ts.replace(' ', 'T')).getTime(),
      point.value,
    ]);

    chart.setOption(
      {
        animationDuration: 300,
        grid: { left: 12, right: 16, top: 18, bottom: 26, containLabel: true },
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#071521',
          borderWidth: 0,
          textStyle: { color: '#e8f0f0', fontSize: 11 },
          formatter: (params: unknown) => {
            const list = params as Array<{ value: [number, number]; axisValueLabel: string }>;
            const item = list[0];
            if (!item) return '';
            return `${item.axisValueLabel}<br/><span style="font-family:monospace">${item.value[1]}${
              unit ? ` ${unit}` : ''
            }</span>`;
          },
        },
        xAxis: {
          type: 'time',
          axisLine: { lineStyle: { color: '#dde8e8' } },
          axisTick: { show: false },
          axisLabel: { color: '#8ea1ad', fontSize: 10, hideOverlap: true },
          splitLine: { show: false },
        },
        yAxis: {
          type: 'value',
          scale: true,
          axisLabel: { color: '#8ea1ad', fontSize: 10 },
          splitLine: { lineStyle: { color: '#eef4f4' } },
        },
        series: [
          {
            type: 'line',
            data: points,
            smooth: true,
            symbol: 'none',
            lineStyle: { color: '#0e7c7b', width: 1.6 },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(14,124,123,0.18)' },
                { offset: 1, color: 'rgba(14,124,123,0.01)' },
              ]),
            },
          },
        ],
      },
      { notMerge: true },
    );
  }, [series, unit]);

  return <div ref={containerRef} className="h-[240px] w-full" />;
}

export function TelemetryPanel({ device }: { device: DeviceItem }) {
  const { data: model } = useSWR<ThingModel>(
    `/products/${device.productId}/thing-model`,
    fetcher,
  );
  const { data: latest, isLoading: latestLoading } = useSWR<{
    items: LatestTelemetryItem[];
    updatedAt: string | null;
  }>(`/devices/${device.id}/telemetry/latest`, fetcher, { refreshInterval: 30_000 });

  const properties = useMemo(() => model?.properties ?? [], [model]);
  const [identifier, setIdentifier] = useState<string>('');
  const [range, setRange] = useState<RangeKey>('1h');
  const [anchor, setAnchor] = useState(() => Date.now());

  const selected = properties.find((item) => item.identifier === identifier);

  useEffect(() => {
    if (identifier || properties.length === 0) return;
    const preferred =
      properties.find((item) => NUMERIC_TYPES.has(item.dataType)) ?? properties[0];
    if (preferred) {
      setIdentifier(preferred.identifier);
      setAnchor(Date.now());
    }
  }, [properties, identifier]);

  const rangeMeta = RANGES.find((item) => item.key === range) ?? RANGES[0];
  const numeric = selected ? NUMERIC_TYPES.has(selected.dataType) : false;

  const seriesParams = new URLSearchParams();
  if (selected) seriesParams.set('identifier', selected.identifier);
  if (numeric) {
    seriesParams.set('interval', rangeMeta.interval);
    seriesParams.set('aggregate', 'avg');
    seriesParams.set('startTime', toLocalDateTime(anchor - rangeMeta.ms));
    seriesParams.set('endTime', toLocalDateTime(anchor));
  }

  const { data: series, isLoading: seriesLoading } = useSWR<TelemetrySeries>(
    selected && numeric ? `/devices/${device.id}/telemetry?${seriesParams.toString()}` : null,
    fetcher,
    { refreshInterval: 30_000, revalidateOnFocus: false },
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <div className="panel-title">最新遥测</div>
        <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Activity size={12} />
          {latest?.updatedAt ? `更新于 ${latest.updatedAt}` : '等待上报'}
        </span>
      </div>

      {latest && latest.items.length > 0 ? (
        <div className="grid grid-cols-2 gap-px border-b border-mist-200 bg-mist-100 md:grid-cols-4">
          {latest.items.slice(0, 8).map((item) => (
            <div key={item.identifier} className="bg-white px-4 py-3">
              <div className="text-[11px] text-slate-400">{item.name}</div>
              <div className="data-num mt-1 text-[18px] leading-none text-ink-900">
                {formatValue(item.value)}
                {item.unit && (
                  <span className="ml-1 text-[11px] font-normal text-slate-400">{item.unit}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        !latestLoading && (
          <div className="border-b border-mist-200">
            <EmptyState
              icon={<Activity size={16} />}
              title="暂无遥测数据"
              description="设备通过 MQTT 上报属性后，这里会展示最新值并写入 TDengine 时序库。"
            />
          </div>
        )
      )}

      {properties.length === 0 ? (
        <div className="px-4 py-6 text-center text-[12px] text-slate-400">
          产品尚未定义属性，请先在物模型中添加属性。
        </div>
      ) : (
        <div className="px-4 pb-4 pt-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LineChartIcon size={14} className="text-slate-400" />
              <select
                className="input h-7 w-[180px] text-[12px]"
                value={identifier}
                onChange={(event) => {
                  setIdentifier(event.target.value);
                  setAnchor(Date.now());
                }}
              >
                {properties.map((property) => (
                  <option key={property.identifier} value={property.identifier}>
                    {property.name}（{property.identifier}）
                  </option>
                ))}
              </select>
            </div>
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
                    setAnchor(Date.now());
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {!numeric ? (
            <div className="rounded-xs border border-dashed border-mist-200 px-4 py-8 text-center text-[12px] text-slate-400">
              该属性为非数值类型，仅展示最新值。
            </div>
          ) : seriesLoading && !series ? (
            <div className="flex h-[240px] items-center justify-center text-[12px] text-slate-400">
              正在加载时序数据…
            </div>
          ) : (series?.points.length ?? 0) === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center text-center">
              <p className="text-[12px] text-slate-400">所选区间暂无数据</p>
              <p className="mt-1 text-[11px] text-slate-300">
                设备上报后，TDengine 中的聚合曲线会显示在这里。
              </p>
            </div>
          ) : (
            <TelemetryChart series={series} unit={selected?.specs?.unit ?? null} />
          )}
        </div>
      )}
    </section>
  );
}
