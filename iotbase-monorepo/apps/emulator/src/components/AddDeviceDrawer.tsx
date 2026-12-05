'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ChevronRight, Loader2, LogIn, LogOut, X } from 'lucide-react';
import clsx from 'clsx';
import type { ProductDetail } from '@iotbase/types';
import { presets, genericDefaults, guessDeviceType, type PresetDefinition } from '@/lib/presets';
import {
  createDevice,
  ensurePresetProduct,
  getThingModel,
  listProducts,
  loginToPlatform,
} from '@/lib/platform';
import { engine } from '@/lib/engine';
import { EMPTY_SESSION, useEmulatorStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { DeviceArt, typeAccent } from './Art';

export function AddDeviceDrawer() {
  const platform = useEmulatorStore((state) => state.platform);
  const setPlatform = useEmulatorStore((state) => state.setPlatform);
  const setDrawer = useEmulatorStore((state) => state.setDrawer);
  const devices = useEmulatorStore((state) => state.devices);
  const addDevice = useEmulatorStore((state) => state.addDevice);

  const [tab, setTab] = useState<'preset' | 'existing'>('preset');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Admin@123456');
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [selectedPreset, setSelectedPreset] = useState<PresetDefinition | null>(presets[0] ?? null);
  const [products, setProducts] = useState<ProductDetail[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [deviceName, setDeviceName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const token = platform.token;

  useEffect(() => {
    if (!token) {
      setProducts([]);
      return;
    }
    let cancelled = false;
    setProductsLoading(true);
    setProductsError(null);
    listProducts(token)
      .then((result) => {
        if (cancelled) return;
        setProducts(result.list);
        if (result.list.length > 0) {
          setSelectedProductId((current) => current ?? result.list[0]!.id);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setProductsError(error instanceof Error ? error.message : '加载产品失败');
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function login() {
    setLoggingIn(true);
    setAuthError(null);
    try {
      const result = await loginToPlatform(username.trim(), password);
      setPlatform({ token: result.token, username: result.user.username, name: result.user.name });
      toast('success', `已登录平台 · ${result.user.name}`);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : '登录失败');
    } finally {
      setLoggingIn(false);
    }
  }

  async function createFromPreset() {
    if (!token || !selectedPreset) return;
    setCreating(true);
    setCreateError(null);
    try {
      const ensured = await ensurePresetProduct(token, selectedPreset);
      const fallbackName = `${selectedPreset.label} ${countByType(devices, selectedPreset.type) + 1}`;
      const credential = await createDevice(token, {
        productId: ensured.productId,
        deviceName: deviceName.trim() || fallbackName,
        tags: ['模拟器'],
        remark: '由 Device Studio 创建',
      });
      addDevice(
        {
          key: credential.device.deviceId,
          name: credential.device.deviceName,
          type: selectedPreset.type,
          productId: ensured.productId,
          productKey: ensured.productKey,
          deviceId: credential.device.deviceId,
          secret: credential.secret,
          model: ensured.model,
          createdAt: Date.now(),
        },
        { ...selectedPreset.defaults },
      );
      engine.connect(credential.device.deviceId);
      setDrawer('none');
      toast(
        'success',
        `「${credential.device.deviceName}」已接入`,
        `${ensured.reused ? '复用已有模拟产品' : '已创建对应产品与物模型'} · 正在连接 MQTT`,
      );
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : '创建设备失败');
    } finally {
      setCreating(false);
    }
  }

  async function createFromExisting() {
    if (!token || !selectedProductId) return;
    const product = products.find((item) => item.id === selectedProductId);
    if (!product) return;
    setCreating(true);
    setCreateError(null);
    try {
      const model = await getThingModel(token, product.id);
      const credential = await createDevice(token, {
        productId: product.id,
        deviceName: deviceName.trim() || `${product.name}-模拟`,
        tags: ['模拟器'],
        remark: '由 Device Studio 创建',
      });
      const guessed = guessDeviceType(model);
      const preset = guessed === 'generic' ? null : presets.find((item) => item.type === guessed);
      addDevice(
        {
          key: credential.device.deviceId,
          name: credential.device.deviceName,
          type: guessed,
          productId: product.id,
          productKey: product.productKey,
          deviceId: credential.device.deviceId,
          secret: credential.secret,
          model,
          createdAt: Date.now(),
        },
        preset ? { ...preset.defaults } : genericDefaults(model),
      );
      engine.connect(credential.device.deviceId);
      setDrawer('none');
      toast('success', `「${credential.device.deviceName}」已接入`, `按既有物模型模拟 · ${product.name}`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : '创建设备失败');
    } finally {
      setCreating(false);
    }
  }

  const selectedProduct = useMemo(
    () => products.find((item) => item.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const canCreate =
    Boolean(token) &&
    !creating &&
    ((tab === 'preset' && Boolean(selectedPreset)) ||
      (tab === 'existing' && Boolean(selectedProductId)));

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
        initial={{ x: 80, opacity: 0.4 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 90, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 32 }}
        className="fixed right-0 top-0 z-[60] flex h-full w-[min(540px,96vw)] flex-col border-l border-white/8 bg-[#0a121d]/98 shadow-[-30px_0_80px_rgba(0,0,0,0.55)]"
        role="dialog"
        aria-label="添加虚拟设备"
      >
        <div className="flex items-start justify-between border-b border-white/6 px-5 py-4">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight text-mist">添加虚拟设备</h2>
            <p className="mt-1 text-[11.5px] text-fog">
              登录平台后自动创建产品 / 物模型并注册设备，凭证仅保存在本机。
            </p>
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
          {/* 平台登录 */}
          <section className="panel p-4">
            {token ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[12.5px] text-mist">
                  <span className="status-dot bg-mint" />
                  已登录平台 · {platform.name ?? platform.username}
                </div>
                <button
                  className="btn btn-ghost h-8 px-3 text-[12px]"
                  onClick={() => setPlatform(EMPTY_SESSION)}
                >
                  <LogOut size={13} />
                  退出
                </button>
              </div>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void login();
                }}
              >
                <div className="flex items-center gap-2 text-[12px] font-medium text-mist">
                  <LogIn size={13} className="text-lamp" />
                  登录 IoTBase 平台
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">用户名</label>
                    <input
                      className="input"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      autoComplete="username"
                      aria-label="平台用户名"
                    />
                  </div>
                  <div>
                    <label className="label">密码</label>
                    <input
                      className="input"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      aria-label="平台密码"
                    />
                  </div>
                </div>
                {authError && <p className="text-[11.5px] text-rose">{authError}</p>}
                <button className="btn btn-primary h-9 w-full" type="submit" disabled={loggingIn}>
                  {loggingIn ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                  {loggingIn ? '登录中…' : '登录平台'}
                </button>
                <p className="text-[10.5px] text-fog/60">
                  API 通过 Next 代理到 http://127.0.0.1:3000，默认账号 admin / Admin@123456
                </p>
              </form>
            )}
          </section>

          {/* 选择方式 */}
          <div className="flex items-center gap-1 rounded-xl border border-white/8 bg-black/25 p-1">
            {(
              [
                { key: 'preset' as const, label: '预设设备模板' },
                { key: 'existing' as const, label: '已有产品' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                className={clsx(
                  'h-8 flex-1 rounded-lg text-[12.5px] font-medium transition-colors',
                  tab === item.key ? 'bg-white/8 text-mist' : 'text-fog hover:text-mist',
                )}
                onClick={() => {
                  setTab(item.key);
                  setDeviceName('');
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'preset' && (
            <div className="grid grid-cols-2 gap-3">
              {presets.map((preset) => {
                const accent = typeAccent[preset.type];
                const active = selectedPreset?.type === preset.type;
                return (
                  <button
                    key={preset.type}
                    type="button"
                    onClick={() => {
                      setSelectedPreset(preset);
                      setDeviceName('');
                    }}
                    className={clsx(
                      'relative rounded-xl border p-3 text-left transition-colors',
                      active
                        ? 'border-white/25 bg-white/7'
                        : 'border-white/8 bg-white/2 hover:border-white/16',
                    )}
                    style={active ? { boxShadow: `inset 0 0 0 1px ${accent.soft}` } : undefined}
                  >
                    {active && (
                      <span className="absolute right-2.5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-lamp text-[#1c1204]">
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                    <div className="h-16 w-16">
                      <DeviceArt
                        type={preset.type}
                        state={preset.defaults}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="mt-1 text-[13px] font-semibold text-mist">{preset.label}</div>
                    <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-fog">
                      {preset.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'existing' && (
            <div className="space-y-2">
              {!token && <p className="text-[12px] text-fog">登录平台后可选择已有产品。</p>}
              {productsLoading && (
                <p className="flex items-center gap-2 text-[12px] text-fog">
                  <Loader2 size={13} className="animate-spin" /> 正在加载产品…
                </p>
              )}
              {productsError && <p className="text-[12px] text-rose">{productsError}</p>}
              {!productsLoading && token && products.length === 0 && (
                <p className="text-[12px] text-fog">
                  平台暂无产品，请先使用「预设设备模板」创建。
                </p>
              )}
              <div className="max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
                {products.map((product) => {
                  const active = selectedProductId === product.id;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => {
                        setSelectedProductId(product.id);
                        setDeviceName(`${product.name}-模拟`);
                      }}
                      className={clsx(
                        'flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors',
                        active
                          ? 'border-white/25 bg-white/7'
                          : 'border-white/8 bg-white/2 hover:border-white/16',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-medium text-mist">
                          {product.name}
                        </span>
                        <span className="mono mt-0.5 block text-[10.5px] text-fog">
                          {product.productKey} · {product.thingCounts.property} 属性 /{' '}
                          {product.thingCounts.service} 服务
                        </span>
                      </span>
                      {active && <Check size={14} className="shrink-0 text-lamp" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="label">设备名称</label>
            <input
              className="input"
              value={deviceName}
              onChange={(event) => setDeviceName(event.target.value)}
              placeholder="留空自动命名，如：客厅吸顶灯"
              aria-label="设备名称"
            />
            {tab === 'existing' && selectedProduct && (
              <p className="mt-1.5 text-[10.5px] text-fog/70">
                将根据「{selectedProduct.name}」的物模型自动匹配控制界面。
              </p>
            )}
          </div>

          {createError && (
            <div className="rounded-lg border border-rose/25 bg-rose/8 px-3 py-2 text-[11.5px] text-rose">
              {createError}
            </div>
          )}

          <button
            className="btn btn-primary h-10 w-full"
            disabled={!canCreate}
            onClick={() => void (tab === 'preset' ? createFromPreset() : createFromExisting())}
          >
            {creating ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                正在创建并接入…
              </>
            ) : (
              <>
                创建并接入设备
                <ChevronRight size={15} />
              </>
            )}
          </button>
        </div>
      </motion.aside>
    </>
  );
}

function countByType(devices: Array<{ type: string }>, type: string): number {
  return devices.filter((device) => device.type === type).length;
}
