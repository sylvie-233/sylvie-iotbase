import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { TelemetrySeries } from '@iotbase/types';

/**
 * 时序曲线：设备详情与全局时序页共用。
 * 时间字符串来自 TDengine（本地时间），按本地时区解析以保持与查询窗口一致。
 */
export function TelemetryChart({
  series,
  unit,
  height = 240,
  color = '#0e7c7b',
}: {
  series: TelemetrySeries | undefined;
  unit: string | null;
  height?: number;
  color?: string;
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
            lineStyle: { color, width: 1.6 },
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
  }, [series, unit, color]);

  return <div ref={containerRef} style={{ height }} className="w-full" />;
}
