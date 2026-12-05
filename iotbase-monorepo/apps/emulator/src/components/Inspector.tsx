'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  RotateCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { VirtualDevice } from '@/lib/types';
import type { ThingProperty } from '@iotbase/types';
import { getPreset } from '@/lib/presets';
import { engine } from '@/lib/engine';
import { useEmulatorStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { displayValue, timeAgo } from '@/lib/format';
import { DeviceArt, typeAccent } from './Art';
import { Segmented, Slider, Stepper, Switch } from './controls';
import { LogStream } from './LogStream';

const statusMeta = {
  idle: { label: '未连接', dot: 'bg-fog/45', text: 'text-fog' },
  connecting: { label: '连接中', dot: 'bg-lamp', text: 'text-lamp' },
  online: { label: '在线', dot: 'bg-mint', text: 'text-mint' },
  offline: { label: '离线', dot: 'bg-fog/50', text: 'text-fog' },
  error: { label: '异常', dot: 'bg-rose', text: 'text-rose' },
} as const;

function SettingRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div>
        <div className="text-[13px] font-medium text-mist">{title}</div>
        {hint && <div className="mt-0.5 text-[11px] text-fog">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function GenericPropertyControl({ device, property }: { device: VirtualDevice; property: ThingProperty }) {
  const value = device.state[property.identifier];
  const min = property.specs?.min ?? 0;
  const max = property.specs?.max ?? 100;
  const step = property.specs?.step ?? 1;

  if (property.accessMode === 'r') {
    return <span className="mono text-[13px] text-fog">{displayValue(value)}</span>;
  }

  if (property.dataType === 'bool') {
    return (
      <Switch
        checked={Boolean(value)}
        onChange={(next) => engine.setLocal(device.key, { [property.identifier]: next }, `设置 ${property.name}`)}
        size="sm"
      />
    );
  }

  if (property.dataType === 'int' || property.dataType === 'float' || property.dataType === 'double') {
    return (
      <Stepper
        value={Number(value) || 0}
        min={min}
        max={max}
        step={step}
        onChange={(next) =>
          engine.setLocal(device.key, { [property.identifier]: next }, `设置 ${property.name}`)
        }
      />
    );
  }

  return (
    <TextPropertyInput
      initial={String(value ?? '')}
      onCommit={(next) =>
        engine.setLocal(device.key, { [property.identifier]: next }, `设置 ${property.name}`)
      }
    />
  );
}

function TextPropertyInput({ initial, onCommit }: { initial: string; onCommit: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  // 平台通过 property/set 下发新值时同步输入框，避免失焦时用旧值覆盖平台值
  useEffect(() => setValue(initial), [initial]);
  return (
    <input
      className="input h-8 w-[180px] text-[12px]"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => onCommit(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onCommit(value);
      }}
    />
  );
}

export function Inspector({ device, onClose }: { device: VirtualDevice; onClose: () => void }) {
  const accent = typeAccent[device.type];
  const preset = getPreset(device.type);
  const status = statusMeta[device.status];
  const removeDevice = useEmulatorStore((state) => state.removeDevice);
  const [tab, setTab] = useState<'control' | 'logs' | 'info'>('control');
  const [secretVisible, setSecretVisible] = useState(false);
  const tabGroupId = useId();

  const update = (patch: Record<string, unknown>, note: string) =>
    engine.setLocal(device.key, patch, note);

  async function copy(text: string, label = '内容') {
    try {
      await navigator.clipboard.writeText(text);
      toast('info', `${label}已复制`);
    } catch {
      toast('error', '复制失败，请手动选择文本');
    }
  }

  function remove() {
    engine.disconnect(device.key);
    removeDevice(device.key);
    toast('success', `已移除「${device.name}」`, '平台侧设备仍保留，可随时重新登记');
    onClose();
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <motion.aside
        initial={{ x: 60, opacity: 0.4 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 80, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 34 }}
        className="fixed right-0 top-0 z-[60] flex h-full w-[min(460px,94vw)] flex-col border-l border-white/8 bg-[#0a121d]/97 shadow-[-30px_0_80px_rgba(0,0,0,0.55)]"
        role="dialog"
        aria-label={`${device.name} 控制面板`}
      >
        <div className="border-b border-white/6 px-5 pb-4 pt-5">
          <button
            className="absolute right-4 top-4 rounded-lg p-1.5 text-fog transition-colors hover:bg-white/5 hover:text-mist"
            onClick={onClose}
            aria-label="关闭面板"
          >
            <X size={16} />
          </button>

          <div className="flex items-center gap-3.5">
            <div
              className="h-[64px] w-[64px] shrink-0"
              style={{ filter: `drop-shadow(0 8px 20px ${accent.soft})` }}
            >
              <DeviceArt type={device.type} state={device.state} className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <div className="mono text-[9.5px] uppercase tracking-[0.2em] text-fog/60">
                {accent.english}
              </div>
              <h2 className="mt-0.5 truncate text-[17px] font-semibold tracking-tight text-mist">
                {device.name}
              </h2>
              <div className="mt-1 flex items-center gap-2 text-[11px]">
                <span className={clsx('flex items-center gap-1.5', status.text)}>
                  <span
                    className={clsx(
                      'status-dot',
                      status.dot,
                      device.status === 'connecting' && 'breath',
                    )}
                  />
                  {status.label}
                </span>
                <span className="text-fog/50">·</span>
                <span className="mono text-fog/80">{device.deviceId}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-1">
            {(
              [
                { key: 'control' as const, label: '控制' },
                { key: 'logs' as const, label: `消息 ${device.logs.length}` },
                { key: 'info' as const, label: '信息' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={clsx(
                  'relative h-8 rounded-lg px-3.5 text-[12.5px] font-medium transition-colors',
                  tab === item.key ? 'text-mist' : 'text-fog hover:text-mist',
                )}
              >
                {tab === item.key && (
                  <motion.span
                    layoutId={`inspector-tab-${tabGroupId}`}
                    className="absolute inset-0 rounded-lg border border-white/10 bg-white/7"
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                  />
                )}
                <span className="relative">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'control' && (
            <div className="space-y-4">
              {device.lastInboundAt && (
                <motion.div
                  key={device.lastInboundAt}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 rounded-lg border border-lamp/25 bg-lamp/8 px-3 py-2 text-[11px] text-lamp"
                >
                  <Send size={12} />
                  刚刚收到平台指令，已回执 · {timeAgo(device.lastInboundAt)}
                </motion.div>
              )}

              <div className="panel space-y-4 p-4">
                {device.type === 'light' && (
                  <>
                    <SettingRow title="灯光开关" hint={device.state.power ? '已点亮' : '已熄灭'}>
                      <Switch
                        checked={Boolean(device.state.power)}
                        onChange={(next) => update({ power: next }, '切换灯光')}
                      />
                    </SettingRow>
                    <div className="border-t border-white/6 pt-3">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[13px] font-medium text-mist">亮度</span>
                        <span className="mono text-[13px] text-lamp">
                          {Number(device.state.brightness ?? 0)}%
                        </span>
                      </div>
                      <Slider
                        min={1}
                        max={100}
                        value={Number(device.state.brightness ?? 1)}
                        onChange={(value) => update({ brightness: value }, '调节亮度')}
                        accent={accent.color}
                        disabled={!device.state.power}
                      />
                    </div>
                  </>
                )}

                {device.type === 'fan' && (
                  <>
                    <SettingRow title="风扇开关" hint={device.state.power ? '运行中' : '已停止'}>
                      <Switch
                        checked={Boolean(device.state.power)}
                        onChange={(next) => update({ power: next }, '切换风扇')}
                      />
                    </SettingRow>
                    <div className="border-t border-white/6 pt-3">
                      <div className="mb-2 text-[13px] font-medium text-mist">风速档位</div>
                      <Segmented
                        options={[
                          { value: 1, label: '1 档' },
                          { value: 2, label: '2 档' },
                          { value: 3, label: '3 档' },
                        ]}
                        value={Number(device.state.speed ?? 1)}
                        onChange={(value) => update({ speed: value }, `切换风速 ${value} 档`)}
                        accent={accent.soft}
                        className="w-full justify-between"
                      />
                    </div>
                    <SettingRow title="摇头" hint="自动左右摆风">
                      <Switch
                        checked={Boolean(device.state.oscillate)}
                        onChange={(next) => update({ oscillate: next }, '切换摇头')}
                        size="sm"
                      />
                    </SettingRow>
                  </>
                )}

                {device.type === 'ac' && (
                  <>
                    <SettingRow title="空调开关" hint={device.state.power ? '运行中' : '已关闭'}>
                      <Switch
                        checked={Boolean(device.state.power)}
                        onChange={(next) => update({ power: next }, '切换空调')}
                      />
                    </SettingRow>
                    <div className="rounded-xl border border-white/6 bg-black/20 px-4 py-3">
                      <div className="flex items-end justify-between">
                        <div>
                          <div className="text-[11px] text-fog">当前室温</div>
                          <div className="mono mt-1 text-[36px] leading-none text-mist">
                            {Number(device.state.current_temperature ?? 0).toFixed(1)}°
                          </div>
                        </div>
                        <div className="text-right text-[11px] text-fog">
                          <div>目标</div>
                          <div className="mono mt-1 text-[15px] text-ice">
                            {Number(device.state.target_temperature ?? 0).toFixed(1)}°C
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-white/6 pt-3">
                        <span className="text-[12px] text-fog">目标温度</span>
                        <Stepper
                          value={Number(device.state.target_temperature ?? 24)}
                          min={16}
                          max={30}
                          step={0.5}
                          format={(value) => `${value.toFixed(1)}°`}
                          onChange={(value) => update({ target_temperature: value }, '设置目标温度')}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-2 text-[13px] font-medium text-mist">运行模式</div>
                      <Segmented
                        options={[
                          { value: 'cool', label: '制冷' },
                          { value: 'heat', label: '制热' },
                          { value: 'fan', label: '送风' },
                        ]}
                        value={String(device.state.mode ?? 'cool')}
                        onChange={(value) => update({ mode: value }, '切换运行模式')}
                        accent={accent.soft}
                        className="w-full justify-between"
                      />
                    </div>
                  </>
                )}

                {device.type === 'sensor' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-white/6 bg-black/20 px-4 py-3">
                        <div className="text-[11px] text-fog">温度</div>
                        <div className="mono mt-1 text-[30px] leading-none text-mist">
                          {Number(device.state.temperature ?? 0).toFixed(1)}°
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/6 bg-black/20 px-4 py-3">
                        <div className="text-[11px] text-fog">湿度</div>
                        <div className="mono mt-1 text-[30px] leading-none text-mist">
                          {Math.round(Number(device.state.humidity ?? 0))}%
                        </div>
                      </div>
                    </div>
                    <SettingRow title="电池电量" hint="模拟传感器电量">
                      <span className="mono text-[13px] text-fog">
                        {Number(device.state.battery ?? 0)}%
                      </span>
                    </SettingRow>
                    <p className="text-[11px] leading-relaxed text-fog/80">
                      传感器为只读设备，数值会随每次上报轻微波动；平台侧可调用「校准传感器」服务。
                    </p>
                  </>
                )}

                {!['light', 'fan', 'ac', 'sensor'].includes(device.type) && (
                  <div className="divide-y divide-white/6">
                    {device.model.properties.length === 0 && (
                      <p className="py-4 text-center text-[12px] text-fog">
                        产品未定义属性，仅能查看消息与连接状态。
                      </p>
                    )}
                    {device.model.properties.map((property) => (
                      <SettingRow
                        key={property.identifier}
                        title={property.name}
                        hint={`${property.identifier}${property.specs?.unit ? ` · ${property.specs.unit}` : ''}`}
                      >
                        <GenericPropertyControl device={device} property={property} />
                      </SettingRow>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  className="btn btn-ghost h-9 flex-1"
                  onClick={() => {
                    engine.reportNow(device.key);
                    toast('info', '已触发一次属性上报');
                  }}
                >
                  <Send size={13} />
                  立即上报
                </button>
                <button
                  className="btn btn-ghost h-9 flex-1"
                  onClick={() => {
                    engine.disconnect(device.key);
                    window.setTimeout(() => engine.connect(device.key), 250);
                    toast('info', '正在重新连接…');
                  }}
                >
                  <RefreshCw size={13} />
                  重新连接
                </button>
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] text-fog">
                <span>
                  收发 <span className="mono text-mint">{device.counters.out}</span> /{' '}
                  <span className="mono text-ice">{device.counters.in}</span>
                </span>
                <span>{timeAgo(device.lastReportAt)}</span>
              </div>
              <LogStream logs={device.logs} />
            </div>
          )}

          {tab === 'info' && (
            <div className="space-y-4">
              <div className="panel divide-y divide-white/6">
                {[
                  ['设备名称', device.name],
                  ['设备类型', accent.label],
                  ['所属产品', device.productKey],
                  ['DeviceId', device.deviceId],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-[12px] text-fog">{label}</span>
                    <span className="mono truncate text-[12px] text-mist">{value}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-[12px] text-fog">设备密钥</span>
                  <span className="flex items-center gap-1.5">
                    <span className="mono text-[12px] text-mist">
                      {secretVisible ? device.secret : '•'.repeat(14)}
                    </span>
                    <button
                      className="rounded p-1 text-fog transition-colors hover:text-mist"
                      onClick={() => setSecretVisible((value) => !value)}
                      aria-label="显示或隐藏密钥"
                    >
                      {secretVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                    <button
                      className="rounded p-1 text-fog transition-colors hover:text-mist"
                      onClick={() => void copy(device.secret, '密钥')}
                      aria-label="复制密钥"
                    >
                      <Copy size={13} />
                    </button>
                  </span>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-fog/70">
                模拟器只在本机保存设备凭证，用于建立 MQTT 连接。移除本机模拟不会删除平台侧设备；
                需要清理时请在控制台设备管理中操作。
              </p>

              <div className="flex items-center gap-2">
                <button
                  className="btn btn-ghost h-9 flex-1"
                  onClick={() => {
                    engine.disconnect(device.key);
                    toast('info', '已断开连接');
                  }}
                >
                  <RotateCw size={13} />
                  断开连接
                </button>
                <button className="btn btn-danger h-9 flex-1" onClick={remove}>
                  <Trash2 size={13} />
                  移除本机设备
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.aside>
    </>
  );
}
