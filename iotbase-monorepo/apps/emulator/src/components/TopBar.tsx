'use client';

import { ExternalLink, Plus, Settings2, Wifi, WifiOff } from 'lucide-react';
import { BrandMark } from './Art';
import { useEmulatorStore } from '@/lib/store';

export function TopBar() {
  const devices = useEmulatorStore((state) => state.devices);
  const platform = useEmulatorStore((state) => state.platform);
  const settings = useEmulatorStore((state) => state.settings);
  const setDrawer = useEmulatorStore((state) => state.setDrawer);

  const online = devices.filter((device) => device.status === 'online').length;
  const allOnline = devices.length > 0 && online === devices.length;

  return (
    <header className="sticky top-0 z-40 border-b border-white/6 bg-[#060a10]/78 backdrop-blur-xl">
      <div className="mx-auto flex h-[60px] w-full max-w-[1440px] items-center gap-4 px-5">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} />
          <div className="leading-none">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[14px] font-semibold tracking-tight text-mist">
                device studio
              </span>
              <span className="mono text-[9px] uppercase tracking-[0.18em] text-fog/70">
                emulator
              </span>
            </div>
            <div className="mt-1 text-[10.5px] text-fog/80">IoTBase 虚拟设备工作室</div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-white/8 bg-white/3 px-2.5 py-1 text-[11px] text-fog md:flex">
            <span
              className={`status-dot ${platform.token ? 'bg-mint' : 'bg-fog/50'}`}
            />
            {platform.token ? `平台 · ${platform.name ?? platform.username}` : '平台未登录'}
          </span>

          <span
            className="hidden items-center gap-1.5 rounded-full border border-white/8 bg-white/3 px-2.5 py-1 text-[11px] text-fog sm:flex"
            title={settings.brokerUrl}
          >
            {devices.length === 0 ? (
              <WifiOff size={12} className="text-fog/60" />
            ) : allOnline ? (
              <Wifi size={12} className="text-mint" />
            ) : (
              <Wifi size={12} className="text-lamp/80" />
            )}
            <span className="mono">
              {devices.length === 0 ? 'MQTT 待接入' : `${online}/${devices.length} 在线`}
            </span>
          </span>

          <a
            href="http://localhost:3001"
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost h-9 px-3 text-[12px]"
          >
            控制台
            <ExternalLink size={13} className="text-fog" />
          </a>

          <button
            type="button"
            className="btn btn-ghost h-9 w-9 px-0"
            onClick={() => setDrawer('settings')}
            aria-label="模拟器设置"
          >
            <Settings2 size={15} />
          </button>

          <button type="button" className="btn btn-primary h-9" onClick={() => setDrawer('add')}>
            <Plus size={15} />
            添加设备
          </button>
        </div>
      </div>
    </header>
  );
}
