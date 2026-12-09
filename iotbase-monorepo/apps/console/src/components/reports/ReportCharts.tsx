import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { OperationReport } from '@iotbase/types';

function useChart(option: () => echarts.EChartsOption | null) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const current = option();
    if (chart && current) chart.setOption(current, { notMerge: true });
  });

  return ref;
}

const axisStyle = {
  axisLine: { lineStyle: { color: '#dde8e8' } },
  axisTick: { show: false },
  axisLabel: { color: '#8ea1ad', fontSize: 10 },
};

/** 报表：每日遥测 + 事件消息（堆叠柱） */
export function ReportMessageChart({ report }: { report: OperationReport | undefined }) {
  const ref = useChart(() => ({
    animationDuration: 300,
    grid: { left: 8, right: 12, top: 28, bottom: 24, containLabel: true },
    legend: {
      top: 0,
      icon: 'roundRect',
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: '#5d7182', fontSize: 10 },
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#071521',
      borderWidth: 0,
      textStyle: { color: '#e8f0f0', fontSize: 11 },
    },
    xAxis: {
      type: 'category',
      data: (report?.daily ?? []).map((item) => item.date.slice(5)),
      ...axisStyle,
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#8ea1ad', fontSize: 10 },
      splitLine: { lineStyle: { color: '#eef4f4' } },
    },
    series: [
      {
        name: '遥测',
        type: 'bar',
        stack: 'messages',
        data: (report?.daily ?? []).map((item) => item.telemetry),
        barMaxWidth: 18,
        itemStyle: { color: '#0e7c7b' },
      },
      {
        name: '事件',
        type: 'bar',
        stack: 'messages',
        data: (report?.daily ?? []).map((item) => item.events),
        barMaxWidth: 18,
        itemStyle: { color: '#63b3ff', borderRadius: [2, 2, 0, 0] },
      },
    ],
  }));
  return <div ref={ref} className="h-[252px] w-full" />;
}

/** 报表：每日新增告警 */
export function ReportAlarmChart({ report }: { report: OperationReport | undefined }) {
  const ref = useChart(() => ({
    animationDuration: 300,
    grid: { left: 8, right: 12, top: 16, bottom: 24, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#071521',
      borderWidth: 0,
      textStyle: { color: '#e8f0f0', fontSize: 11 },
    },
    xAxis: {
      type: 'category',
      data: (report?.daily ?? []).map((item) => item.date.slice(5)),
      ...axisStyle,
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#8ea1ad', fontSize: 10 },
      splitLine: { lineStyle: { color: '#eef4f4' } },
    },
    series: [
      {
        name: '新增告警',
        type: 'bar',
        data: (report?.daily ?? []).map((item) => item.alarms),
        barMaxWidth: 22,
        itemStyle: { color: '#d0503f', borderRadius: [3, 3, 0, 0] },
      },
    ],
  }));
  return <div ref={ref} className="h-[220px] w-full" />;
}
