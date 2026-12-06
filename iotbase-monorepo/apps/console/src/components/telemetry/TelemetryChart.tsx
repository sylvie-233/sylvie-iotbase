import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { TelemetryPoint } from '@iotbase/types';

export interface TelemetryLine {
  name: string;
  points: TelemetryPoint[];
  color?: string;
}

const PALETTE = ['#0e7c7b', '#c98a2e', '#63b3ff', '#a48cff', '#d0503f', '#12918f'];

/**
 * 时序曲线：设备详情、全局时序与多设备对比共用。
 * 时间字符串来自 TDengine（本地时间），按本地时区解析以保持与查询窗口一致。
 */
export function TelemetryChart({
  lines,
  unit,
  height = 240,
}: {
  lines: TelemetryLine[];
  unit: string | null;
  height?: number;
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
    const multi = lines.length > 1;

    chart.setOption(
      {
        animationDuration: 300,
        color: PALETTE,
        grid: { left: 12, right: 16, top: multi ? 34 : 18, bottom: 26, containLabel: true },
        legend: multi
          ? {
              top: 0,
              type: 'scroll',
              icon: 'roundRect',
              itemWidth: 8,
              itemHeight: 8,
              textStyle: { color: '#5d7182', fontSize: 10 },
            }
          : undefined,
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#071521',
          borderWidth: 0,
          textStyle: { color: '#e8f0f0', fontSize: 11 },
          formatter: (params: unknown) => {
            const list = params as Array<{
              seriesName: string;
              value: [number, number];
              axisValueLabel: string;
              color: string;
            }>;
            const first = list[0];
            if (!first) return '';
            // seriesName（设备 / 属性名）与单位可由用户配置，必须转义后再拼 HTML
            const encode = echarts.format.encodeHTML;
            const rows = list.map(
              (item) =>
                `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${item.color};margin-right:4px"></span>${encode(
                  item.seriesName,
                )}: <span style="font-family:monospace">${encode(String(item.value[1]))}${
                  unit ? ` ${encode(unit)}` : ''
                }</span>`,
            );
            return `${encode(first.axisValueLabel)}<br/>${rows.join('<br/>')}`;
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
        series: lines.map((line, index) => {
          const color = line.color ?? PALETTE[index % PALETTE.length]!;
          return {
            name: line.name,
            type: 'line',
            data: line.points.map((point) => [
              new Date(point.ts.replace(' ', 'T')).getTime(),
              point.value,
            ]),
            smooth: true,
            symbol: 'none',
            lineStyle: { color, width: 1.6 },
            areaStyle:
              lines.length === 1
                ? {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: 'rgba(14,124,123,0.18)' },
                      { offset: 1, color: 'rgba(14,124,123,0.01)' },
                    ]),
                  }
                : undefined,
          };
        }),
      },
      { notMerge: true },
    );
  }, [lines, unit]);

  return <div ref={containerRef} style={{ height }} className="w-full" />;
}
