import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { DashboardOverview } from '@iotbase/types';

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

export function MessageTrendChart({ overview }: { overview: DashboardOverview | undefined }) {
  const ref = useChart(() => {
    const hourly = overview?.messages.hourly ?? [];
    return {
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
        data: hourly.map((item) => item.time),
        axisLine: { lineStyle: { color: '#dde8e8' } },
        axisTick: { show: false },
        axisLabel: { color: '#8ea1ad', fontSize: 10, interval: 3 },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#8ea1ad', fontSize: 10 },
        splitLine: { lineStyle: { color: '#eef4f4' } },
      },
      series: [
        {
          type: 'bar',
          data: hourly.map((item) => item.count),
          barMaxWidth: 14,
          itemStyle: { color: '#12918f', borderRadius: [2, 2, 0, 0] },
        },
      ],
    };
  });
  return <div ref={ref} className="h-[252px] w-full" />;
}

export function DeviceStatusChart({ overview }: { overview: DashboardOverview | undefined }) {
  const total = overview?.devices.total ?? 0;
  const ref = useChart(() => ({
    animationDuration: 300,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#071521',
      borderWidth: 0,
      textStyle: { color: '#e8f0f0', fontSize: 11 },
    },
    series: [
      {
        type: 'pie',
        radius: ['58%', '78%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: false,
        label: {
          show: true,
          position: 'center',
          formatter: `{value|${total}}\n{label|设备总数}`,
          rich: {
            value: {
              fontSize: 22,
              fontWeight: 600,
              color: '#0b1f33',
              fontFamily: 'ui-monospace, monospace',
            },
            label: { fontSize: 11, color: '#8ea1ad', padding: [4, 0, 0, 0] },
          },
        },
        labelLine: { show: false },
        data: [
          { name: '在线', value: overview?.devices.online ?? 0, itemStyle: { color: '#12918f' } },
          { name: '离线', value: overview?.devices.offline ?? 0, itemStyle: { color: '#8ea1ad' } },
          { name: '未激活', value: overview?.devices.inactive ?? 0, itemStyle: { color: '#c98a2e' } },
          { name: '已停用', value: overview?.devices.disabled ?? 0, itemStyle: { color: '#d0503f' } },
        ],
      },
    ],
  }));
  return <div ref={ref} className="h-[172px] w-full" />;
}

export function AlarmTrendChart({ overview }: { overview: DashboardOverview | undefined }) {
  const ref = useChart(() => {
    const trend = overview?.alarms.trend ?? [];
    return {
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
        data: trend.map((point) => point.date.slice(5)),
        axisLine: { lineStyle: { color: '#dde8e8' } },
        axisTick: { show: false },
        axisLabel: { color: '#8ea1ad', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#8ea1ad', fontSize: 10 },
        splitLine: { lineStyle: { color: '#eef4f4' } },
      },
      series: [
        {
          type: 'bar',
          data: trend.map((point) => point.total),
          barMaxWidth: 26,
          itemStyle: { color: '#d0503f', borderRadius: [3, 3, 0, 0] },
        },
      ],
    };
  });
  return <div ref={ref} className="h-[220px] w-full" />;
}
