import { Link } from 'react-router-dom';
import useSWR from 'swr';
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Boxes,
  Cpu,
  MonitorSmartphone,
  Radio,
} from 'lucide-react';
import type { AlarmLevel, DashboardOverview } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { emulatorUrl } from '@/lib/links';
import { useHealth } from '@/hooks/useHealth';
import { useBranding } from '@/hooks/useBranding';
import { Badge } from '@/components/ui/Badge';
import {
  AlarmTrendChart,
  DeviceStatusChart,
  MessageTrendChart,
} from '@/components/dashboard/DashboardCharts';

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> =
  {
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
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: 'teal' | 'amber' | 'coral';
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-1 text-[12px] text-slate-600">
        <span>{label}</span>
        {href && (
          <ArrowUpRight
            size={11}
            className="text-slate-400 opacity-0 transition-opacity group-hover:opacity-100"
          />
        )}
      </div>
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
    </>
  );

  if (href) {
    return (
      <Link to={href} className="group block px-5 py-4 transition-colors hover:bg-mist-50">
        {body}
      </Link>
    );
  }
  return <div className="px-5 py-4">{body}</div>;
}

export function DashboardPage() {
  const {
    data: overview,
    error,
    mutate,
  } = useSWR<DashboardOverview>('/dashboard/overview', fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  const { data: health, error: healthError, mutate: mutateHealth } = useHealth();
  const branding = useBranding();

  const deviceStatusList = [
    { label: '在线', count: overview?.devices.online ?? 0, dot: 'bg-teal-500' },
    { label: '离线', count: overview?.devices.offline ?? 0, dot: 'bg-slate-400' },
    { label: '未激活', count: overview?.devices.inactive ?? 0, dot: 'bg-amber-500' },
    { label: '已停用', count: overview?.devices.disabled ?? 0, dot: 'bg-coral-500' },
  ];
  // 与跳转筛选 status=active 保持一致；已确认的告警在 hint 中单独展示
  const activeAlarms = overview?.alarms.active ?? 0;
  const ranking = overview?.productRanking ?? [];
  const rankingMax = Math.max(1, ...ranking.map((item) => item.deviceCount));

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

      {error && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[12px] text-coral-600">
          <span>大盘数据加载失败：{error.message}</span>
          <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      )}

      <section className="panel">
        <div className="grid grid-cols-2 divide-x divide-mist-200 md:grid-cols-4">
          <Kpi
            label="在线设备"
            value={!overview ? '—' : String(overview.devices.online)}
            hint={`共 ${overview?.devices.total ?? 0} 台设备`}
            accent="teal"
            href="/devices?status=online"
          />
          <Kpi
            label="今日消息"
            value={!overview ? '—' : String(overview.messages.today)}
            hint="属性 / 事件上行总量"
          />
          <Kpi
            label="活跃告警"
            value={!overview ? '—' : String(activeAlarms)}
            hint={`已确认 ${overview?.alarms.acknowledged ?? 0} · 紧急 ${
              overview?.alarms.byLevel.critical ?? 0
            } · 重要 ${overview?.alarms.byLevel.major ?? 0}`}
            accent={activeAlarms > 0 ? 'coral' : undefined}
            href="/alarms?status=active"
          />
          <Kpi
            label="消息速率"
            value={!overview ? '—' : String(overview.messages.tps)}
            hint={`条/秒 · 近 1 分钟 ${overview?.messages.lastMinute ?? 0} 条`}
          />
        </div>
      </section>

      {overview && overview.devices.total === 0 && (
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mist-200 px-5 py-4">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-900">从零接入第一台设备</h2>
              <p className="mt-1 text-[12px] text-slate-600">
                三步跑通「物模型 → 设备 → 上报与指令」闭环；没有硬件也可以直接用设备模拟器体验。
              </p>
            </div>
            {branding.features.emulator && (
              <a
                className="btn btn-ghost h-8"
                href={emulatorUrl()}
                target="_blank"
                rel="noreferrer"
              >
                <MonitorSmartphone size={14} />
                打开设备模拟器
                <ArrowUpRight size={12} className="text-slate-400" />
              </a>
            )}
          </div>
          <div
            className={`grid gap-px bg-mist-100 ${
              branding.features.emulator ? 'md:grid-cols-3' : 'md:grid-cols-2'
            }`}
          >
            {[
              {
                index: '01',
                title: '创建产品与物模型',
                desc: '定义属性、服务与事件',
                href: '/products',
                icon: <Boxes size={15} className="text-teal-700" />,
              },
              {
                index: '02',
                title: '注册设备领取凭证',
                desc: '一机一密，MQTT 接入',
                href: '/devices',
                icon: <Cpu size={15} className="text-teal-700" />,
              },
            ].map((step) => (
              <Link
                key={step.index}
                to={step.href}
                className="group flex items-start gap-3 bg-white px-5 py-4 transition-colors hover:bg-mist-50"
              >
                <span className="data-num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-mist-200 text-[10px] text-slate-500">
                  {step.index}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
                    {step.title}
                    <ArrowRight
                      size={12}
                      className="text-teal-700 opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">{step.desc}</span>
                </span>
              </Link>
            ))}
            {branding.features.emulator && (
              <a
                href={emulatorUrl()}
                target="_blank"
                rel="noreferrer"
                className="group flex items-start gap-3 bg-white px-5 py-4 transition-colors hover:bg-mist-50"
              >
                <span className="data-num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-mist-200 text-[10px] text-slate-500">
                  03
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
                    用模拟器立即体验
                    <ArrowUpRight
                      size={12}
                      className="text-teal-700 opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    虚拟电灯 / 风扇 / 空调，无需真实硬件
                  </span>
                </span>
              </a>
            )}
          </div>
        </section>
      )}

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
            <div className="panel-title">近 7 天新增告警</div>
            <span className="text-[11px] text-slate-400">按首次触发日期统计</span>
          </div>
          <div className="px-2 pb-2 pt-1">
            <AlarmTrendChart overview={overview} />
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div className="panel-title">产品设备排行</div>
            <span className="text-[11px] text-slate-400">Top 5</span>
          </div>
          <div className="space-y-3 px-4 py-4">
            {!overview ? (
              <p className="text-[12px] text-slate-400">正在加载产品数据…</p>
            ) : ranking.length === 0 ? (
              <p className="text-[12px] text-slate-400">暂无产品数据</p>
            ) : (
              ranking.map((item) => (
                <Link
                  key={item.productId}
                  to={`/products/${item.productId}`}
                  className="group block"
                >
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="truncate text-slate-700 group-hover:text-teal-700">
                      {item.name}
                    </span>
                    <span className="data-num shrink-0 text-slate-500">{item.deviceCount}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-mist-100">
                    <div
                      className="h-full rounded-full bg-teal-500/80 transition-all group-hover:bg-teal-600"
                      style={{
                        width:
                          item.deviceCount === 0
                            ? '0%'
                            : `${Math.max(6, Math.round((item.deviceCount / rankingMax) * 100))}%`,
                      }}
                    />
                  </div>
                </Link>
              ))
            )}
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
          {!overview ? (
            <div className="px-6 py-10 text-center text-[12px] text-slate-400">正在加载告警…</div>
          ) : overview.alarms.recent.length === 0 ? (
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
                  <th className="hidden md:table-cell">设备</th>
                  <th>状态</th>
                  <th className="hidden md:table-cell">最近触发</th>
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
                    <td className="hidden text-[12px] text-slate-600 md:table-cell">
                      {alarm.deviceName}
                    </td>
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
                    <td className="data-num hidden whitespace-nowrap text-[11px] text-slate-600 md:table-cell">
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
                        ? (service.error ?? '不可用')
                        : service.error === '未启用'
                          ? '未启用'
                          : name === 'mqtt'
                            ? '已连接'
                            : `${service.latencyMs} ms`}
                    </span>
                  </div>
                ))
              ) : healthError ? (
                <div className="flex items-center justify-between gap-3 px-4 py-4 text-[12px] text-coral-600">
                  <span>健康检查失败：{healthError.message}</span>
                  <button className="btn btn-ghost h-7" onClick={() => void mutateHealth()}>
                    重试
                  </button>
                </div>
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
                <span className="data-num text-slate-600">{branding.broker}</span>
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
