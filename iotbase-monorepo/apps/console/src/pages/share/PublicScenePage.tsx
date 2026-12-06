import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Activity,
  AirVent,
  BellRing,
  Cpu,
  Fan,
  Lightbulb,
  Maximize2,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  PublicSceneLive,
  PublicScenePayload,
  SceneAlarmItem,
  SceneDeviceItem,
  SceneTelemetryItem,
} from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { clsx } from 'clsx';

const ALARM_META: Record<
  SceneAlarmItem['level'],
  { label: string; text: string; bg: string; dot: string }
> = {
  critical: { label: '紧急', text: 'text-rose-300', bg: 'bg-rose-500/15', dot: 'bg-rose-400' },
  major: { label: '重要', text: 'text-amber-300', bg: 'bg-amber-500/15', dot: 'bg-amber-400' },
  minor: { label: '一般', text: 'text-sky-300', bg: 'bg-sky-500/15', dot: 'bg-sky-400' },
  info: { label: '提示', text: 'text-slate-300', bg: 'bg-white/5', dot: 'bg-slate-400' },
};

const STATUS_META: Record<string, { label: string; ring: string; dot: string }> = {
  online: { label: '在线', ring: 'border-teal-400/80 shadow-teal-500/20', dot: 'bg-teal-400' },
  offline: { label: '离线', ring: 'border-slate-500/70', dot: 'bg-slate-500' },
  inactive: { label: '未激活', ring: 'border-amber-400/70', dot: 'bg-amber-400' },
  disabled: { label: '已停用', ring: 'border-rose-400/70', dot: 'bg-rose-400' },
};

function deviceIcon(device: SceneDeviceItem) {
  const text = `${device.deviceName} ${device.productName}`;
  if (/灯|light|bulb/i.test(text)) return Lightbulb;
  if (/风扇|fan/i.test(text)) return Fan;
  if (/空调|air|hvac/i.test(text)) return AirVent;
  if (/传感|sensor|温|湿|仪/i.test(text)) return Activity;
  return Cpu;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  }
  if (typeof value === 'boolean') return value ? '开' : '关';
  return String(value);
}

export function PublicScenePage() {
  const { token = '' } = useParams<{ token: string }>();
  const { data, error, isLoading } = useSWR<PublicScenePayload>(
    token ? `/public/scenes/${token}` : null,
    fetcher,
    {
      revalidateOnFocus: true,
    },
  );
  const {
    data: live,
    error: liveError,
    mutate: mutateLive,
  } = useSWR<PublicSceneLive>(token ? `/public/scenes/${token}/live` : null, fetcher, {
    refreshInterval: 10_000,
    revalidateOnFocus: true,
  });

  const [selectedPk, setSelectedPk] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [canvasMaxWidth, setCanvasMaxWidth] = useState<number | undefined>(undefined);
  const [clock, setClock] = useState(() => new Date());
  const audioRef = useRef<AudioContext | null>(null);
  const seenAlarms = useRef<Set<number> | null>(null);

  useEffect(() => {
    document.title = data ? `${data.scene.name} · 数字孪生大屏` : '数字孪生大屏';
  }, [data]);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const alarmMap = useMemo(() => {
    const map = new Map<number, SceneAlarmItem[]>();
    for (const alarm of live?.alarms ?? []) {
      const list = map.get(alarm.devicePk) ?? [];
      list.push(alarm);
      map.set(alarm.devicePk, list);
    }
    return map;
  }, [live?.alarms]);

  const telemetryMap = useMemo(() => {
    const map = new Map<number, SceneTelemetryItem>();
    for (const item of live?.telemetry ?? []) map.set(item.devicePk, item);
    return map;
  }, [live?.telemetry]);

  const statusMap = useMemo(() => {
    const map = new Map<number, PublicSceneLive['devices'][number]>();
    for (const item of live?.devices ?? []) map.set(item.devicePk, item);
    return map;
  }, [live?.devices]);

  const devices = data?.scene.devices ?? [];
  const selectedDevice = devices.find((item) => item.devicePk === selectedPk) ?? null;
  const selectedAlarms = selectedPk ? (alarmMap.get(selectedPk) ?? []) : [];
  const selectedTelemetry = selectedPk ? telemetryMap.get(selectedPk) : undefined;
  const alarmCount = live?.alarms.length ?? 0;

  // 竖版平面图在分享页不应被 max-height 拉伸：按可用高度计算最大宽度，保持原始比例
  useEffect(() => {
    if (!data) return;
    const ratio = data.scene.width / data.scene.height;
    const compute = () => {
      const availableHeight = Math.max(260, window.innerHeight - 190);
      setCanvasMaxWidth(Math.max(240, Math.round(availableHeight * ratio)));
    };
    compute();
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, [data]);

  function playBeep(): void {
    try {
      const context = audioRef.current ?? new AudioContext();
      audioRef.current = context;
      void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.35);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.4);
    } catch {
      // 浏览器未允许音频时静默
    }
  }

  useEffect(() => {
    if (!live) return;
    const current = new Set(live.alarms.map((item) => item.id));
    if (!seenAlarms.current) {
      seenAlarms.current = current;
      return;
    }
    if (soundEnabled && [...current].some((id) => !seenAlarms.current!.has(id))) {
      playBeep();
    }
    seenAlarms.current = current;
  }, [live, soundEnabled]);

  function toggleSound(): void {
    if (!soundEnabled) {
      try {
        audioRef.current ??= new AudioContext();
        void audioRef.current.resume();
      } catch {
        // ignore
      }
    }
    setSoundEnabled((current) => !current);
  }

  async function toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // ignore
    }
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060a10] px-6 text-center">
        <div className="max-w-sm">
          <ShieldAlert className="mx-auto text-rose-400" size={32} />
          <h1 className="mt-4 text-lg font-semibold text-white">分享链接无效或已过期</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
            请联系场景管理员重新生成分享链接。
          </p>
        </div>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060a10] text-[13px] text-slate-400">
        正在加载数字孪生大屏…
      </div>
    );
  }

  const scene = data.scene;

  return (
    <div className="min-h-screen bg-[#060a10] text-white">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/8 px-5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-500/15 text-teal-300 ring-1 ring-inset ring-teal-400/30">
            <Activity size={16} />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-semibold tracking-tight">{scene.name}</h1>
            <p className="truncate text-[11px] text-slate-400">
              {scene.groupName ? `${scene.groupName} · ${scene.floorNo}F` : '数字孪生只读大屏'}
              {data.share.name ? ` · ${data.share.name}` : ''}
            </p>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {alarmCount > 0 && (
            <span className="flex items-center gap-1.5 rounded-md border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] text-rose-300">
              <BellRing size={13} className="scene-alarm-pulse" />
              {alarmCount} 条未清除告警
            </span>
          )}
          <span className="data-num rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-[12px] text-slate-300">
            {clock.toLocaleTimeString('zh-CN', { hour12: false })}
          </span>
          <button
            className="rounded-md border border-white/10 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            onClick={toggleSound}
            title={soundEnabled ? '关闭告警提示音' : '开启告警提示音'}
            aria-label={soundEnabled ? '关闭告警提示音' : '开启告警提示音'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            className="rounded-md border border-white/10 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            onClick={() => void toggleFullscreen()}
            title="全屏"
            aria-label="全屏"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1680px] px-4 py-4">
        {liveError && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
            <span>实时数据已中断：{liveError.message}。当前显示的是最后一次成功获取的状态。</span>
            <button
              className="rounded-md border border-rose-300/40 px-2.5 py-1 text-[11.5px] text-rose-100 hover:bg-rose-500/20"
              onClick={() => void mutateLive()}
            >
              重试
            </button>
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <span
              className={
                liveError ? 'inline-block h-2 w-2 rounded-full bg-rose-400' : 'scene-live-dot'
              }
            />
            {liveError ? '实时刷新已中断' : '实时刷新 · 10 秒'}
          </span>
          <span>·</span>
          <span>{devices.length} 台设备</span>
          <span>·</span>
          <span>点击设备节点查看遥测与告警</span>
          {data.share.expiresAt && (
            <span className="ml-auto">链接有效期至 {data.share.expiresAt}</span>
          )}
        </div>

        <div className="flex w-full justify-center">
          <div
            className="relative w-full overflow-hidden rounded-lg border border-white/10 bg-[#08131f] shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
            style={{
              aspectRatio: `${scene.width} / ${scene.height}`,
              width: '100%',
              maxWidth: canvasMaxWidth ?? undefined,
            }}
          >
            {scene.backgroundData ? (
              <img
                src={scene.backgroundData}
                alt={scene.name}
                className="absolute inset-0 h-full w-full object-fill opacity-85"
                draggable={false}
              />
            ) : (
              <div className="scene-grid absolute inset-0" />
            )}

            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
            >
              {(scene.drawing?.rooms ?? []).map((room) => (
                <g key={room.id}>
                  <rect
                    x={room.x}
                    y={room.y}
                    width={room.width}
                    height={room.height}
                    fill="rgba(20,184,166,0.07)"
                    stroke="rgba(94,234,212,0.5)"
                    strokeWidth={0.2}
                    vectorEffect="non-scaling-stroke"
                    rx={0.6}
                  />
                  {room.label && (
                    <text
                      x={room.x + 0.8}
                      y={room.y + 2.2}
                      fill="rgba(204,251,241,0.75)"
                      fontSize={1.6}
                      fontFamily="sans-serif"
                    >
                      {room.label}
                    </text>
                  )}
                </g>
              ))}
              {(scene.drawing?.walls ?? []).map((wall) => (
                <line
                  key={wall.id}
                  x1={wall.x1}
                  y1={wall.y1}
                  x2={wall.x2}
                  y2={wall.y2}
                  stroke="rgba(226,232,240,0.55)"
                  strokeWidth={0.35}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>

            {devices.map((device) => {
              const alarms = alarmMap.get(device.devicePk) ?? [];
              const telemetry = telemetryMap.get(device.devicePk);
              const status = statusMap.get(device.devicePk)?.status ?? device.status;
              const statusMeta = STATUS_META[status] ?? STATUS_META.offline;
              const Icon = deviceIcon(device);
              const worst = alarms[0];
              return (
                <button
                  key={device.devicePk}
                  type="button"
                  className="absolute z-10 -translate-x-1/2 -translate-y-1/2 text-left"
                  style={{ left: `${device.x}%`, top: `${device.y}%` }}
                  onClick={() =>
                    setSelectedPk((current) =>
                      current === device.devicePk ? null : device.devicePk,
                    )
                  }
                >
                  <span
                    className={clsx(
                      'relative flex h-11 w-11 items-center justify-center rounded-full border-2 bg-[#0b1b2a]/95 text-slate-200 shadow-lg transition-transform hover:scale-110',
                      statusMeta.ring,
                      alarms.length > 0 && 'border-rose-400',
                    )}
                  >
                    <Icon size={18} />
                    {alarms.length > 0 && (
                      <>
                        <span className="scene-alarm-ring absolute inset-0 rounded-full" />
                        <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
                          {alarms.length}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="mt-1 block max-w-[120px] truncate rounded bg-black/45 px-1.5 py-0.5 text-[11px] text-slate-200">
                    {device.label || device.deviceName}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[9.5px] text-slate-400">
                    <span className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dot)} />
                    {statusMeta.label}
                    {worst && (
                      <span className="text-rose-300">· {ALARM_META[worst.level].label}</span>
                    )}
                  </span>
                  {telemetry && telemetry.values.length > 0 && (
                    <span className="mt-0.5 flex max-w-[150px] flex-wrap gap-1">
                      {telemetry.values.slice(0, 2).map((item) => (
                        <span
                          key={item.identifier}
                          className="rounded bg-teal-500/15 px-1 py-0.5 font-mono text-[9px] text-teal-200"
                        >
                          {item.name} {formatValue(item.value)}
                          {item.unit ? item.unit : ''}
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}

            {devices.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center text-[13px] text-slate-500">
                该场景尚未添加设备
              </div>
            )}
          </div>
        </div>
      </main>

      {selectedDevice && (
        <aside className="fixed right-4 top-20 z-30 w-[min(340px,92vw)] overflow-hidden rounded-lg border border-white/10 bg-[#0a1725]/97 shadow-2xl backdrop-blur">
          <div className="flex items-start justify-between border-b border-white/8 px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-[14px] font-semibold text-white">
                {selectedDevice.label || selectedDevice.deviceName}
              </h2>
              <p className="mt-0.5 truncate font-mono text-[10.5px] text-slate-400">
                {selectedDevice.deviceId} · {selectedDevice.productName}
              </p>
            </div>
            <button
              className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
              onClick={() => setSelectedPk(null)}
              aria-label="关闭设备详情"
            >
              <X size={15} />
            </button>
          </div>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto px-4 py-3">
            <div className="flex items-center gap-2 text-[11.5px] text-slate-400">
              <span
                className={clsx(
                  'h-2 w-2 rounded-full',
                  STATUS_META[
                    statusMap.get(selectedDevice.devicePk)?.status ?? selectedDevice.status
                  ]?.dot ?? 'bg-slate-500',
                )}
              />
              {STATUS_META[statusMap.get(selectedDevice.devicePk)?.status ?? selectedDevice.status]
                ?.label ?? '离线'}
              <span>·</span>
              <span>
                {statusMap.get(selectedDevice.devicePk)?.lastSeenAt ??
                  selectedDevice.lastSeenAt ??
                  '暂无活跃记录'}
              </span>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] text-slate-400">最新遥测</div>
              {selectedTelemetry && selectedTelemetry.values.length > 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {selectedTelemetry.values.map((item) => (
                    <div key={item.identifier} className="rounded-md bg-white/5 px-2 py-1.5">
                      <div className="truncate text-[10px] text-slate-400">{item.name}</div>
                      <div className="data-num mt-0.5 text-[13px] text-teal-200">
                        {formatValue(item.value)}
                        {item.unit ? <span className="ml-0.5 text-[10px]">{item.unit}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">暂无遥测数据</p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[11px] text-slate-400">
                <BellRing size={11} />
                告警
              </div>
              {selectedAlarms.length === 0 ? (
                <p className="text-[11px] text-slate-500">当前无未清除告警</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedAlarms.map((alarm) => {
                    const meta = ALARM_META[alarm.level];
                    return (
                      <div key={alarm.id} className={clsx('rounded-md px-2 py-1.5', meta.bg)}>
                        <div className="flex items-center gap-1 text-[10.5px]">
                          <span className={clsx('h-1.5 w-1.5 rounded-full', meta.dot)} />
                          <span className={meta.text}>{meta.label}</span>
                          <span className="text-slate-500">{alarm.lastAt}</span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-300">
                          {alarm.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
