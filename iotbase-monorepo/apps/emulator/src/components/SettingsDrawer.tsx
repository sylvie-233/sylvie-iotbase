'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Download,
  HardDrive,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { engine } from '@/lib/engine';
import { useEmulatorStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import type { VirtualDevice } from '@/lib/types';
import { Segmented } from './controls';

export function SettingsDrawer() {
  const settings = useEmulatorStore((state) => state.settings);
  const setSettings = useEmulatorStore((state) => state.setSettings);
  const setDrawer = useEmulatorStore((state) => state.setDrawer);
  const devices = useEmulatorStore((state) => state.devices);
  const clearDevices = useEmulatorStore((state) => state.clearDevices);
  const addDevice = useEmulatorStore((state) => state.addDevice);

  const [brokerUrl, setBrokerUrl] = useState(settings.brokerUrl);
  const [interval, setIntervalSec] = useState(settings.reportIntervalSec);
  const [confirmClear, setConfirmClear] = useState(false);

  function save() {
    setSettings({ brokerUrl: brokerUrl.trim(), reportIntervalSec: interval });
    engine.reconnectAll();
    toast('success', '设置已保存', '所有设备将按新配置重新连接');
    setDrawer('none');
  }

  function exportDevices(): void {
    if (devices.length === 0) {
      toast('info', '暂无可导出的设备');
      return;
    }
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      devices: devices.map((device) => ({
        ...device,
        status: 'idle',
        logs: [],
        lastError: null,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `iotbase-emulator-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast('success', '已导出本机设备', '可在其他浏览器或清空数据后重新导入');
  }

  async function importDevices(file: File): Promise<void> {
    try {
      const parsed = JSON.parse(await file.text()) as { devices?: unknown } | unknown[];
      const list = Array.isArray(parsed) ? parsed : parsed.devices;
      if (!Array.isArray(list)) throw new Error('文件格式不正确');
      let count = 0;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const device = item as VirtualDevice;
        if (!device.key || !device.deviceId || !device.productKey || !device.secret) continue;
        addDevice(
          {
            key: device.key,
            name: device.name || device.deviceId,
            type: device.type ?? 'generic',
            productId: device.productId ?? 0,
            productKey: device.productKey,
            deviceId: device.deviceId,
            secret: device.secret,
            model: device.model ?? { properties: [], services: [], events: [] },
            createdAt: device.createdAt ?? Date.now(),
          },
          device.state ?? {},
        );
        count += 1;
      }
      engine.connectAll();
      toast('success', `已导入 ${count} 台设备`, '已保存到本机并开始重新连接');
    } catch (error) {
      toast('error', '导入失败', error instanceof Error ? error.message : '文件无法解析');
    }
  }

  function clearAll() {
    for (const device of devices) engine.disconnect(device.key);
    clearDevices();
    toast('info', '已清空本机模拟设备', '平台侧设备记录仍然保留');
    setConfirmClear(false);
    setDrawer('none');
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px]"
        onClick={() => setDrawer('none')}
      />
      <motion.aside
        initial={{ x: 70, opacity: 0.4 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 80, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 34 }}
        className="fixed right-0 top-0 z-[60] flex h-full w-[min(440px,94vw)] flex-col border-l border-white/8 bg-[#0a121d]/98 shadow-[-30px_0_80px_rgba(0,0,0,0.55)]"
        role="dialog"
        aria-label="模拟器设置"
      >
        <div className="flex items-start justify-between border-b border-white/6 px-5 py-4">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight text-mist">模拟器设置</h2>
            <p className="mt-1 text-[11.5px] text-fog">MQTT 连接与上报节奏</p>
          </div>
          <button
            className="rounded-lg p-1.5 text-fog transition-colors hover:bg-white/5 hover:text-mist"
            onClick={() => setDrawer('none')}
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="panel space-y-4 p-4">
            <div>
              <label className="label">MQTT WebSocket 地址</label>
              <input
                className="input mono text-[12px]"
                value={brokerUrl}
                onChange={(event) => setBrokerUrl(event.target.value)}
                placeholder="ws://localhost:8083/mqtt"
                aria-label="MQTT WebSocket 地址"
              />
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-fog/70">
                EMQX 的 WebSocket 监听默认在 8083 端口、路径 /mqtt（见 scripts/emqx/emqx.conf）。
              </p>
            </div>

            <div>
              <label className="label">属性上报间隔</label>
              <Segmented
                options={[
                  { value: 3, label: '3 秒' },
                  { value: 5, label: '5 秒' },
                  { value: 10, label: '10 秒' },
                ]}
                value={interval}
                onChange={setIntervalSec}
                accent="rgba(242,180,85,0.14)"
                className="w-full justify-between"
              />
            </div>

            <div className="border-t border-white/6 pt-3 text-[11px] leading-relaxed text-fog">
              <p>
                平台 API 经 Next 代理至 <span className="mono">http://127.0.0.1:3000</span>
                ，可用 <span className="mono">API_BASE_URL</span> 覆盖。
              </p>
              <p className="mt-1">
                当前共 <span className="mono text-mist">{devices.length}</span> 台虚拟设备。
              </p>
            </div>
          </section>

          <button className="btn btn-primary h-10 w-full" onClick={save}>
            <Save size={15} />
            保存并重新连接
          </button>
          <button
            className="btn btn-ghost h-10 w-full"
            onClick={() => {
              // 先落盘输入框中的配置，否则 reconnectAll 仍会使用 localStorage 里的旧地址
              setSettings({ brokerUrl: brokerUrl.trim(), reportIntervalSec: interval });
              engine.reconnectAll();
              toast('info', '正在按当前配置重新连接…');
            }}
          >
            <RefreshCw size={15} />
            按当前配置重连
          </button>

          <section className="panel space-y-3 p-4">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-mist">
              <HardDrive size={14} className="text-amber" />
              本机数据与备份
            </div>
            <p className="text-[11px] leading-relaxed text-fog">
              虚拟设备、密钥与设置保存在浏览器 localStorage（
              <span className="mono text-mist">
                {typeof window !== 'undefined' ? window.location.origin : ''}
              </span>
              ），项目重启不会丢失。清理浏览器数据、使用无痕模式，或切换
              <span className="mono"> localhost / 127.0.0.1 </span>
              会看到不同的存储空间。建议定期导出备份。
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn btn-ghost h-9 flex-1" onClick={exportDevices}>
                <Download size={14} />
                导出设备
              </button>
              <label className="btn btn-ghost h-9 flex-1 cursor-pointer">
                <Upload size={14} />
                导入设备
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void importDevices(file);
                    event.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
            <p className="text-[10.5px] text-fog/70">
              当前已保存 <span className="mono text-mist">{devices.length}</span>{' '}
              台设备；导入同名设备会覆盖本机配置。
            </p>
          </section>

          <section className="rounded-xl border border-rose/20 bg-rose/5 p-4">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-rose">
              <AlertTriangle size={14} />
              危险操作
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-fog">
              清空会移除本机保存的全部虚拟设备与凭证，平台侧设备不会被删除。
            </p>
            {confirmClear ? (
              <div className="mt-3 flex items-center gap-2">
                <button className="btn btn-danger h-9 flex-1" onClick={clearAll}>
                  确认清空（{devices.length} 台）
                </button>
                <button className="btn btn-ghost h-9" onClick={() => setConfirmClear(false)}>
                  取消
                </button>
              </div>
            ) : (
              <button
                className="btn btn-danger mt-3 h-9 w-full"
                disabled={devices.length === 0}
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={14} />
                清空本机设备
              </button>
            )}
          </section>
        </div>
      </motion.aside>
    </>
  );
}
