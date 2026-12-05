import { ArrowUpRight, BookOpen, Cable, Cpu, Radio, ServerCog } from 'lucide-react';
import { useHealth, type ServiceHealth } from '@/hooks/useHealth';

const serviceLabels: Record<string, string> = {
  mysql: 'MySQL 元数据',
  redis: 'Redis 缓存',
  tdengine: 'TDengine 时序库',
};

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-5 py-4">
      <div className="text-[12px] text-slate-600">{label}</div>
      <div className="data-num mt-2 text-[26px] leading-none font-medium text-ink-900">{value}</div>
      {hint && <div className="mt-2 text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

function ServiceRow({ name, service }: { name: string; service: ServiceHealth }) {
  return (
    <div className="flex items-center justify-between border-b border-mist-100 px-4 py-3 last:border-b-0">
      <div className="flex items-center gap-2.5">
        <span className={`status-dot ${service.ok ? 'bg-teal-500' : 'bg-coral-500'}`} />
        <span className="text-[13px] text-ink-900">{serviceLabels[name] ?? name}</span>
      </div>
      <span className="data-num text-[12px] text-slate-600">
        {service.ok ? `${service.latencyMs} ms` : service.error ?? '不可用'}
      </span>
    </div>
  );
}

const steps = [
  { title: '创建产品并定义物模型', desc: '属性、服务、事件，形成标准的数据契约。' },
  { title: '注册设备，领取一机一密凭证', desc: 'DeviceId / ProductKey / DeviceSecret 三元组。' },
  { title: '通过 MQTT 接入并上报属性', desc: 'EMQX 回调平台完成认证与 Topic 授权。' },
];

export function DashboardPage() {
  const { data } = useHealth();

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">平台概览</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            设备接入、消息吞吐与告警状态的整体运行视图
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
          <Kpi label="在线设备" value="—" hint="接入设备后实时统计" />
          <Kpi label="今日上报消息" value="—" hint="属性 / 事件上行总量" />
          <Kpi label="活跃告警" value="—" hint="未确认与未清除告警" />
          <Kpi label="规则执行成功率" value="—" hint="规则引擎近 24 小时" />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="panel lg:col-span-2">
          <div className="panel-head">
            <div className="panel-title">中间件接入状态</div>
            <span className="text-[11px] text-slate-400">
              {data ? `版本 ${data.version}` : '检测中'}
            </span>
          </div>
          <div>
            {data ? (
              <>
                {Object.entries(data.services).map(([name, service]) => (
                  <ServiceRow key={name} name={name} service={service} />
                ))}
              </>
            ) : (
              <div className="px-4 py-6 text-[13px] text-slate-400">正在连接平台服务…</div>
            )}
            <div className="flex items-center justify-between border-t border-mist-100 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="status-dot bg-amber-500" />
                <span className="text-[13px] text-ink-900">EMQX 消息接入</span>
              </div>
              <span className="text-[12px] text-slate-400">设备接入模块启用后自动检测</span>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div className="panel-title">接入路径</div>
            <span className="flex items-center gap-1 text-[11px] text-slate-400">
              <Cable size={12} />
              MQTT 3.1.1 / 5.0
            </span>
          </div>
          <ol className="divide-y divide-mist-100">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-3 px-4 py-3.5">
                <span className="data-num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-mist-200 text-[11px] text-slate-600">
                  {index + 1}
                </span>
                <div>
                  <div className="text-[13px] font-medium text-ink-900">{step.title}</div>
                  <div className="mt-0.5 text-[12px] leading-relaxed text-slate-600">{step.desc}</div>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex items-center gap-2 border-t border-mist-200 px-4 py-2.5">
            <ServerCog size={13} className="text-slate-400" />
            <span className="text-[11px] text-slate-400">Broker 地址</span>
            <span className="data-num ml-auto text-[11px] text-slate-600">mqtt://localhost:1883</span>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title">实时动态</div>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Radio size={12} />
            等待设备接入
          </span>
        </div>
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-mist-200 bg-mist-50 text-slate-400">
            <Cpu size={18} />
          </span>
          <p className="mt-3 text-[13px] font-medium text-ink-900">暂无设备动态</p>
          <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-slate-600">
            接入第一台设备后，设备上下线、属性上报与告警事件会在这里实时呈现。
          </p>
        </div>
      </section>
    </div>
  );
}
