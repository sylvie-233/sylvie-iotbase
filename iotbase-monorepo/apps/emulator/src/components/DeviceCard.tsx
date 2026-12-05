'use client';

import { motion } from 'motion/react';
import { ArrowUpRight, Cpu, WifiOff } from 'lucide-react';
import clsx from 'clsx';
import type { VirtualDevice } from '@/lib/types';
import { getPreset } from '@/lib/presets';
import { engine } from '@/lib/engine';
import { displayValue, timeAgo } from '@/lib/format';
import { DeviceArt, typeAccent } from './Art';
import { Switch } from './controls';

const statusMeta = {
  idle: { label: '未连接', dot: 'bg-fog/45', text: 'text-fog' },
  connecting: { label: '连接中', dot: 'bg-lamp', text: 'text-lamp' },
  online: { label: '在线', dot: 'bg-mint', text: 'text-mint' },
  offline: { label: '离线', dot: 'bg-fog/50', text: 'text-fog' },
  error: { label: '异常', dot: 'bg-rose', text: 'text-rose' },
} as const;

function genericSummary(device: VirtualDevice): { primary: string; secondary: string } {
  const first = device.model.properties[0];
  if (!first) return { primary: '—', secondary: '暂无属性' };
  const unit = first.specs?.unit ? ` ${first.specs.unit}` : '';
  return {
    primary: `${displayValue(device.state[first.identifier])}${unit}`,
    secondary: `${device.model.properties.length} 属性 · ${device.model.services.length} 服务`,
  };
}

export function DeviceCard({
  device,
  index,
  onOpen,
}: {
  device: VirtualDevice;
  index: number;
  onOpen: () => void;
}) {
  const accent = typeAccent[device.type];
  const preset = getPreset(device.type);
  const summary = preset ? preset.summary(device.state) : genericSummary(device);
  const status = statusMeta[device.status];
  const hasSwitch = 'power' in device.state;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`${device.name} 控制面板`}
      layout
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 26, delay: Math.min(index * 0.05, 0.3) }}
      whileHover={{ y: -4 }}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      className="group relative block w-full cursor-pointer overflow-hidden rounded-2xl border border-white/8 bg-[#0c1521]/85 p-4 text-left transition-colors duration-300 hover:border-white/16"
      style={{ boxShadow: '0 24px 60px -40px rgba(0,0,0,0.9)' }}
    >
      <div
        className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full opacity-70 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: `radial-gradient(circle, ${accent.soft}, transparent 65%)` }}
      />
      {device.lastInboundAt ? (
        <span
          key={device.lastInboundAt}
          className="cmd-flash pointer-events-none absolute inset-0 rounded-2xl"
        />
      ) : null}

      <div className="relative flex items-center justify-between">
        <span className="mono text-[9.5px] uppercase tracking-[0.2em] text-fog/60">
          {accent.english}
        </span>
        <span className={clsx('flex items-center gap-1.5 text-[11px]', status.text)}>
          <span className={clsx('status-dot', status.dot, device.status === 'connecting' && 'breath')} />
          {status.label}
        </span>
      </div>

      <div className="relative mt-2 flex items-center gap-3">
        <div
          className="h-[100px] w-[100px] shrink-0"
          style={{ filter: `drop-shadow(0 10px 26px ${accent.soft})` }}
        >
          <DeviceArt type={device.type} state={device.state} className="h-full w-full" />
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold tracking-tight text-mist">
            {device.name}
          </h3>
          <div className="mono mt-1 text-[22px] leading-none font-medium text-mist">
            {summary.primary}
          </div>
          <div className="mt-1.5 line-clamp-1 text-[11px] text-fog">{summary.secondary}</div>
        </div>
      </div>

      <div className="relative mt-3 flex items-center justify-between border-t border-white/6 pt-2.5">
        <span className="flex items-center gap-3 text-[10.5px] text-fog/75">
          <span className="mono">↑ {device.counters.out}</span>
          <span className="mono">↓ {device.counters.in}</span>
          <span className="hidden sm:inline">{timeAgo(device.lastReportAt)}</span>
        </span>
        <span className="flex items-center gap-2">
          {hasSwitch ? (
            <Switch
              size="sm"
              checked={Boolean(device.state.power)}
              onChange={(next) => engine.setLocal(device.key, { power: next }, '卡片快捷开关')}
              ariaLabel={`${device.name} 开关`}
            />
          ) : (
            <span className="flex items-center gap-1 text-[10.5px] text-fog/70">
              {device.status === 'online' ? (
                <ArrowUpRight size={12} className="text-mint" />
              ) : (
                <WifiOff size={12} />
              )}
              查看详情
            </span>
          )}
        </span>
      </div>
    </motion.div>
  );
}

export function GenericCardIcon() {
  return <Cpu size={14} />;
}
