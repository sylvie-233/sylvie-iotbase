'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { engine } from '@/lib/engine';
import { presets } from '@/lib/presets';
import { useEmulatorStore } from '@/lib/store';
import { BrandMark, DeviceArt } from './Art';
import { TopBar } from './TopBar';
import { DeviceCard } from './DeviceCard';
import { Inspector } from './Inspector';
import { AddDeviceDrawer } from './AddDeviceDrawer';
import { SettingsDrawer } from './SettingsDrawer';
import { Toasts } from './Toasts';

function Hero({ onAdd }: { onAdd: () => void }) {
  const light = presets.find((preset) => preset.type === 'light')!;
  const fan = presets.find((preset) => preset.type === 'fan')!;
  const ac = presets.find((preset) => preset.type === 'ac')!;
  const sensor = presets.find((preset) => preset.type === 'sensor')!;

  return (
    <section className="grid items-center gap-10 pb-10 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-14">
      <div className="rise">
        <div className="flex items-center gap-2">
          <span className="status-dot bg-lamp" />
          <span className="mono text-[10px] uppercase tracking-[0.28em] text-fog/75">
            browser · mqtt · device studio
          </span>
        </div>
        <h1 className="mt-5 text-balance text-[38px] font-semibold leading-[1.16] tracking-tight text-mist sm:text-[46px]">
          把真实世界
          <br />
          搬进浏览器窗口。
        </h1>
        <p className="mt-5 max-w-[460px] text-[13.5px] leading-[1.9] text-fog">
          模拟电灯、风扇、空调与温湿度传感器，用真实的一机一密凭证通过 MQTT 接入 IoTBase。
          平台下发的属性设置与服务调用，会实时驱动这里的设备状态并自动回执。
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary h-10 px-5" onClick={onAdd}>
            <Plus size={15} />
            添加虚拟设备
          </button>
          <a
            className="btn btn-ghost h-10"
            href="http://localhost:3001"
            target="_blank"
            rel="noreferrer"
          >
            打开控制台
            <ExternalLink size={13} className="text-fog" />
          </a>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-fog/80">
          <span className="mono">mqtt ws://localhost:8083/mqtt</span>
          <span className="hidden h-3 w-px bg-white/10 sm:block" />
          <span className="mono">api http://localhost:3000</span>
        </div>

        <ol className="mt-8 grid max-w-[480px] grid-cols-3 gap-3">
          {[
            { index: '01', title: '登录平台', desc: '复用控制台账号' },
            { index: '02', title: '选择模板', desc: '自动建产品与物模型' },
            { index: '03', title: '指令互动', desc: '上报 · 回执 · 影子' },
          ].map((step) => (
            <li key={step.index} className="rounded-xl border border-white/7 bg-white/2 px-3 py-2.5">
              <div className="mono text-[10px] text-lamp/80">{step.index}</div>
              <div className="mt-1 text-[12px] font-medium text-mist">{step.title}</div>
              <div className="mt-0.5 text-[10.5px] text-fog/75">{step.desc}</div>
            </li>
          ))}
        </ol>
      </div>

      <div className="relative hidden h-[420px] lg:block">
        <div
          className="absolute left-1/2 top-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/6"
          aria-hidden
        />
        <div
          className="absolute left-1/2 top-1/2 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/8"
          aria-hidden
        />
        <div
          className="absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(242,180,85,0.18), rgba(95,208,195,0.06) 55%, transparent 70%)',
          }}
          aria-hidden
        />

        <motion.div
          className="absolute left-1/2 top-[88px] h-[210px] w-[210px] -translate-x-1/2"
          animate={{ y: [0, -10, 0] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        >
          <DeviceArt type="light" state={light.defaults} className="h-full w-full" />
        </motion.div>

        <motion.div
          className="absolute bottom-[58px] left-[26px] h-[150px] w-[150px]"
          animate={{ y: [0, 9, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
        >
          <DeviceArt type="fan" state={fan.defaults} className="h-full w-full" />
        </motion.div>

        <motion.div
          className="absolute right-[8px] top-[128px] h-[170px] w-[170px]"
          animate={{ y: [0, -8, 0] }}
          transition={{ duration: 6.6, repeat: Infinity, ease: 'easeInOut', delay: 1.1 }}
        >
          <DeviceArt type="ac" state={ac.defaults} className="h-full w-full" />
        </motion.div>

        <motion.div
          className="absolute bottom-[112px] right-[44px] h-[88px] w-[88px]"
          animate={{ y: [0, 8, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut', delay: 1.8 }}
        >
          <DeviceArt type="sensor" state={sensor.defaults} className="h-full w-full" />
        </motion.div>

        <div className="absolute bottom-[36px] right-[54px] rounded-lg border border-white/8 bg-[#0b1420]/90 px-3 py-2 backdrop-blur">
          <div className="mono text-[10px] text-mint">↑ property/post</div>
          <div className="mt-0.5 text-[10px] text-fog">每 5 秒自动上报</div>
        </div>
      </div>
    </section>
  );
}

function Room() {
  const devices = useEmulatorStore((state) => state.devices);
  const settings = useEmulatorStore((state) => state.settings);
  const setActive = useEmulatorStore((state) => state.setActive);
  const setDrawer = useEmulatorStore((state) => state.setDrawer);
  const online = devices.filter((device) => device.status === 'online').length;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-mist">设备展示室</h1>
            <span className="rounded-full border border-white/8 bg-white/3 px-2 py-0.5 text-[10.5px] text-fog">
              {devices.length} 台 · {online} 在线
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-fog">
            每 {settings.reportIntervalSec} 秒上报全部属性 · 平台指令会实时驱动设备并回执
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="btn btn-ghost h-9"
            onClick={() => {
              engine.reconnectAll();
            }}
          >
            <RefreshCw size={13} />
            全部重连
          </button>
          <button className="btn btn-primary h-9" onClick={() => setDrawer('add')}>
            <Plus size={14} />
            添加设备
          </button>
        </div>
      </div>

      <motion.div layout className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {devices.map((device, index) => (
          <DeviceCard
            key={device.key}
            device={device}
            index={index}
            onOpen={() => setActive(device.key)}
          />
        ))}
      </motion.div>

      <div className="mt-6 flex items-start gap-2 rounded-xl border border-white/6 bg-white/2 px-4 py-3 text-[11px] leading-relaxed text-fog">
        <Sparkles size={13} className="mt-0.5 shrink-0 text-lamp/80" />
        <span>
          在控制台「设备详情 → 指令调试」里下发服务调用或属性设置，回到这里就能看到指令闪烁、
          状态变化与回执消息。也可以直接在卡片或控制面板上操作设备，模拟物理按键。
        </span>
      </div>
    </section>
  );
}

export function Studio() {
  const devices = useEmulatorStore((state) => state.devices);
  const activeKey = useEmulatorStore((state) => state.activeKey);
  const drawer = useEmulatorStore((state) => state.drawer);
  const setDrawer = useEmulatorStore((state) => state.setDrawer);
  const setActive = useEmulatorStore((state) => state.setActive);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      setReady(true);
      engine.connectAll();
    };
    const unsubscribe = useEmulatorStore.persist.onFinishHydration(finish);
    if (useEmulatorStore.persist.hasHydrated()) finish();
    else void useEmulatorStore.persist.rehydrate();
    return () => {
      unsubscribe();
    };
  }, []);

  const activeDevice = devices.find((device) => device.key === activeKey) ?? null;

  return (
    <div className="relative z-10 flex min-h-dvh flex-col">
      <TopBar />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-5">
        {!ready ? (
          <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-fog">
            <span className="breath">
              <BrandMark size={38} />
            </span>
            <span className="text-[12px]">正在恢复本机模拟设备…</span>
          </div>
        ) : devices.length === 0 ? (
          <Hero onAdd={() => setDrawer('add')} />
        ) : (
          <Room />
        )}
      </main>

      <footer className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 pb-5 pt-4 text-[10.5px] text-fog/50">
        <span className="mono">iotbase · device studio</span>
        <span>MQTT over WebSocket · 数据仅保存在本机浏览器</span>
      </footer>

      <AnimatePresence>
        {drawer === 'add' && <AddDeviceDrawer key="add" />}
        {drawer === 'settings' && <SettingsDrawer key="settings" />}
      </AnimatePresence>

      <AnimatePresence>
        {activeDevice && (
          <Inspector key={activeDevice.key} device={activeDevice} onClose={() => setActive(null)} />
        )}
      </AnimatePresence>

      <Toasts />
    </div>
  );
}
