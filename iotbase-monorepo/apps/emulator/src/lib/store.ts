import { create } from 'zustand';
import { createJSONStorage, persist, type PersistStorage } from 'zustand/middleware';
import type {
  EmulatorSettings,
  PlatformSession,
  TrafficEntry,
  VirtualDevice,
  VirtualDeviceConfig,
} from './types';

export const DEFAULT_SETTINGS: EmulatorSettings = {
  brokerUrl: 'ws://localhost:8083/mqtt',
  reportIntervalSec: 5,
};

export const EMPTY_SESSION: PlatformSession = { token: null, username: null, name: null };

type Drawer = 'none' | 'add' | 'settings';

interface EmulatorStore {
  settings: EmulatorSettings;
  platform: PlatformSession;
  devices: VirtualDevice[];
  activeKey: string | null;
  drawer: Drawer;
  setSettings: (patch: Partial<EmulatorSettings>) => void;
  setPlatform: (session: PlatformSession) => void;
  addDevice: (config: VirtualDeviceConfig, state: Record<string, unknown>) => void;
  removeDevice: (key: string) => void;
  patchDevice: (key: string, patch: Partial<VirtualDevice>) => void;
  updateState: (key: string, patch: Record<string, unknown>) => void;
  pushLog: (key: string, entry: Omit<TrafficEntry, 'id' | 'at'>) => void;
  bumpCounter: (key: string, dir: 'in' | 'out') => void;
  setActive: (key: string | null) => void;
  setDrawer: (drawer: Drawer) => void;
  clearDevices: () => void;
}

let logSeq = 0;

type PersistedEmulatorState = Pick<EmulatorStore, 'settings' | 'platform' | 'devices'>;

/**
 * 防止「hydration 前写入空状态」覆盖已保存设备：
 * skipHydration 下 store 初始为默认值，若在 rehydrate 完成前触发任意 set，
 * persist 会把空设备列表写回 localStorage。这里在 hydration 完成前屏蔽 setItem。
 */
let storageHydrated = false;
const rawStorage = createJSONStorage<PersistedEmulatorState>(() => localStorage);
const guardedStorage: PersistStorage<PersistedEmulatorState> | undefined = rawStorage
  ? {
      getItem: rawStorage.getItem,
      removeItem: rawStorage.removeItem,
      setItem: (name, value) => {
        if (!storageHydrated) return;
        rawStorage.setItem(name, value);
      },
    }
  : undefined;

export const useEmulatorStore = create<EmulatorStore>()(
  persist<EmulatorStore, [], [], PersistedEmulatorState>(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,
      platform: EMPTY_SESSION,
      devices: [],
      activeKey: null,
      drawer: 'none',

      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
      setPlatform: (session) => set({ platform: session }),

      addDevice: (config, state) => {
        const device: VirtualDevice = {
          ...config,
          status: 'idle' as const,
          state,
          lastReportAt: null,
          lastInboundAt: null,
          lastError: null,
          logs: [],
          counters: { in: 0, out: 0 },
        };
        set({ devices: [device, ...get().devices.filter((item) => item.key !== config.key)] });
      },

      removeDevice: (key) =>
        set({
          devices: get().devices.filter((item) => item.key !== key),
          activeKey: get().activeKey === key ? null : get().activeKey,
        }),

      patchDevice: (key, patch) =>
        set({
          devices: get().devices.map((item) => (item.key === key ? { ...item, ...patch } : item)),
        }),

      updateState: (key, patch) =>
        set({
          devices: get().devices.map((item) =>
            item.key === key ? { ...item, state: { ...item.state, ...patch } } : item,
          ),
        }),

      pushLog: (key, entry) =>
        set({
          devices: get().devices.map((item) =>
            item.key === key
              ? {
                  ...item,
                  logs: [{ ...entry, id: `log-${++logSeq}`, at: Date.now() }, ...item.logs].slice(
                    0,
                    80,
                  ),
                }
              : item,
          ),
        }),

      bumpCounter: (key, dir) =>
        set({
          devices: get().devices.map((item) =>
            item.key === key
              ? { ...item, counters: { ...item.counters, [dir]: item.counters[dir] + 1 } }
              : item,
          ),
        }),

      setActive: (key) => set({ activeKey: key }),
      setDrawer: (drawer) => set({ drawer }),
      clearDevices: () => set({ devices: [], activeKey: null }),
    }),
    {
      name: 'iotbase_emulator_v1',
      version: 1,
      storage: guardedStorage,
      skipHydration: true,
      onRehydrateStorage: () => () => {
        storageHydrated = true;
      },
      partialize: (state) => ({
        settings: state.settings,
        platform: state.platform,
        devices: state.devices.map((item) => ({
          ...item,
          status: 'idle' as const,
          lastError: null,
          logs: [],
        })),
      }),
    },
  ),
);
