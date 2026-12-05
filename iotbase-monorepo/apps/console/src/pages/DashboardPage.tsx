import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowUpRight, BellRing, BookOpen, Boxes, Cpu, Radio } from 'lucide-react';
import type { AlarmLevel, DashboardOverview } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { useHealth } from '@/hooks/useHealth';
import { Badge } from '@/components/ui/Badge';
import { DeviceStatusChart, MessageTrendChart } from '@/components/dashboard/DashboardCharts';

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> = {
  critical: { label: '紧急', tone: 'coral' },
  major: { label: '重要', tone: 'amber' },
  minor: { label: '一般', tone: 'blue' },
  info: { label: '提示', tone: 'slate' },
};

const serviceLabels: Record<string, string> = {
  mysql: 'MySQL 元数据',
  redis: 'Redis 缓存',
  tdengine: 'TDengine 时序库',
  mqtt: 'EMQX 消息接入',
};

function Kpi({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: 'teal' | 'amber' | 'coral';
}) {
  return (
    <div className="px-5 py-4">
      <div className="text-[12px] text-slate-600">{label}</div>
      <div
        className={`data-num mt-2 text-[26px] leading-none font-medium ${
          accent === 'coral'
            ? 'text-coral-600'
            : accent === 'amber'
              ? 'text-amber-600'
              : 'text-ink-900'
        }`}
      >
        {value}
      </div>
      {hint && <div className="mt-2 text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

export function DashboardPage() {
  const { data: overview, isLoading } = useSWR<DashboardOverview>(
    '/dashboard/overview',
    fetcher,
    { refreshInterval: 10_000, revalidateOnFocus: true },
  );
  const { data: health } = useHealth();

  const deviceStatusList = [
    { label: '在线', count: overview?.devices.online ?? 0, dot: 'bg-teal-500' },
    { label: '离线', count: overview?.devices.offline ?? 0, dot: 'bg-slate-400' },
    { label: '未激活', count: overview?.devices.inactive ?? 0, dot: 'bg-amber-500' },
    { label: '已停用', count: overview?.devices.disabled ?? 0, dot: 'bg-coral-500' },
  ];
  const activeAlarms = (overview?.alarms.active ?? 0) + (overview?.alarms.acknowledged ?? 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">平台概览</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            设备接入、消息吞吐与告警状态的整体运行视图
            {overview?.updatedAt ? ` · 更新于 ${overview.updatedAt}` : ''}
          </p>
        </div>
        <a className="btn btn-ghost" href="/api/docs" target="_blank" rel="noreferrer">
          <BookOpen size={14} />
          查看 API 文档
          <ArrowUpRight size={13} className="text-slate-400" />
        </a>
      </div>

      <section className="panel">
        <div className="grid grid-cols-2 divide-x divide-mist-200 md:grid-cols-4">
          <Kpi
            label="在线设备"
            value={isLoading ? '—' : String(overview?.devices.online ?? 0)}
            hint={`共 ${overview?.devices.total ?? 0} 台设备`}
            accent="teal"
          />
          <Kpi
            label="今日消息"
            value={isLoading ? '—' : String(overview?.messages.today ?? 0)}
            hint="属性 / 事件上行总量"
          />
          <Kpi
            label="活跃告警"
            value={isLoading ? '—' : String(activeAlarms)}
            hint={`紧急 ${overview?.alarms.byLevel.critical ?? 0} · 重要 ${
              overview?.alarms.byLevel.major ?? 0
            }`}
            accent={activeAlarms > 0 ? 'coral' : undefined}
          />
          <Kpi
            label="消息速率"
            value={isLoading ? '—' : String(overview?.messages.tps ?? 0)}
            hint={`条/秒 · 近 1 分钟 ${overview?.messages.lastMinute ?? 0} 条`}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="panel lg:col-span-2">
          <div className="panel-head">
            <div className="panel-title">近 24 小时消息量</div>
            <span className="text-[11px] text-slate-400">按小时统计上行消息</span>
          </div>
          <div className="px-2 pb-2 pt-1">
            <MessageTrendChart overview={overview} />
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div className="panel-title">设备状态</div>
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Cpu size={12} />
              {overview?.devices.total ?? 0} 台
            </span>
          </div>
          <div className="px-3 pt-1">
            <DeviceStatusChart overview={overview} />
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-2 pb-4 pt-2">
              {deviceStatusList.map((item) => (
                <div key={item.label} className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12px] text-slate-600">
                    <span className={`status-dot ${item.dot}`} />
                    {item.label}
                  </span>
                  <span className="data-num text-[12px] text-ink-900">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="panel lg:col-span-2">
          <div className="panel-head">
            <div className="panel-title">最近告警</div>
            <Link to="/alarms" className="text-[11px] text-teal-700 hover:text-teal-600">
              查看全部
            </Link>
          </div>
          {(overview?.alarms.recent.length ?? 0) === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-mist-200 bg-mist-50 text-slate-400">
                <BellRing size={15} />
              </span>
              <p className="mt-2.5 text-[12px] font-medium text-ink-900">当前没有告警</p>
              <p className="mt-1 text-[11px] text-slate-400">
                规则命中后，告警会在这里实时呈现并进入告警台账。
              </p>
            </div>
          ) : (
            <table className="hairline-table">
              <thead>
                <tr>
                  <th>级别</th>
                  <th>告警内容</th>
                  <th>设备</th>
                  <th>状态</th>
                  <th>最近触发</th>
                </tr>
              </thead>
              <tbody>
                {overview?.alarms.recent.map((alarm) => (
                  <tr key={alarm.id}>
                    <td>
                      <Badge tone={levelMeta[alarm.level]?.tone ?? 'slate'}>
                        {levelMeta[alarm.level]?.label ?? alarm.level}
                      </Badge>
                    </td>
                    <td className="max-w-[340px]">
                      <div className="truncate text-[12px] text-ink-900" title={alarm.content}>
                        {alarm.content}
                      </div>
                    </td>
                    <td className="text-[12px] text-slate-600">{alarm.deviceName}</td>
                    <td>
                      <Badge
                        tone={
                          alarm.status === 'active'
                            ? 'amber'
                            : alarm.status === 'acknowledged'
                              ? 'blue'
                              : 'slate'
                        }
                      >
                        {alarm.status === 'active'
                          ? '待处理'
                          : alarm.status === 'acknowledged'
                            ? '已确认'
                            : '已清除'}
                      </Badge>
                    </td>
                    <td className="data-num whitespace-nowrap text-[11px] text-slate-600">
                      {alarm.lastAt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="space-y-5">
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title">中间件状态</div>
              <span className="text-[11px] text-slate-400">
                {health ? `版本 ${health.version}` : '检测中'}
              </span>
            </div>
            <div>
              {health ? (
                Object.entries(health.services).map(([name, service]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between border-b border-mist-100 px-4 py-2.5 last:border-b-0"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`status-dot ${service.ok ? 'bg-teal-500' : 'bg-coral-500'}`}
                      />
                      <span className="text-[12px] text-ink-900">
                        {serviceLabels[name] ?? name}
                      </span>
                    </div>
                    <span className="data-num text-[11px] text-slate-600">
                      {!service.ok
                        ? service.error ?? '不可用'
                        : service.error === '未启用'
                          ? '未启用'
                          : name === 'mqtt'
                            ? '已连接'
                            : `${service.latencyMs} ms`}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-4 py-5 text-[12px] text-slate-400">正在连接平台服务…</div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div className="panel-title">接入信息</div>
            </div>
            <div className="space-y-2.5 px-4 py-3 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <Radio size={12} className="text-slate-400" />
                  Broker
                </span>
                <span className="data-num text-slate-600">mqtt://localhost:1883</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <Boxes size={12} className="text-slate-400" />
                  产品数
                </span>
                <span className="data-num text-ink-900">{overview?.products ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <Cpu size={12} className="text-slate-400" />
                  设备数
                </span>
                <span className="data-num text-ink-900">{overview?.devices.total ?? 0}</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
