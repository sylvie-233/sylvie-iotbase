import type {
  AccessMode,
  DataType,
  PropertySpecs,
  ThingParam,
  ThingProperty,
  ThingService,
} from '@iotbase/types';
import type { PresetDefinition } from './presets';

function property(
  identifier: string,
  name: string,
  dataType: DataType,
  accessMode: AccessMode,
  specs?: PropertySpecs,
): ThingProperty {
  return { identifier, name, dataType, accessMode, specs: specs ?? null, description: null };
}

function service(
  identifier: string,
  name: string,
  inputParams: ThingParam[] = [],
  outputParams: ThingParam[] = [],
): ThingService {
  return { identifier, name, callType: 'sync', inputParams, outputParams, description: null };
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function bool(value: unknown): boolean {
  return Boolean(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const meter: PresetDefinition = {
  type: 'meter',
  label: '智能插座',
  tagline: '带计量功能的智能插座，可查看电压、电流与累计电量。',
  productName: '模拟·智能插座',
  accent: '#e8b86b',
  accentSoft: 'rgba(232,184,107,0.16)',
  defaults: { power: true, voltage: 220.4, current: 0.82, energy: 12.6 },
  model: {
    properties: [
      property('power', '开关', 'bool', 'rw'),
      property('voltage', '电压', 'double', 'r', { unit: 'V', min: 0, max: 300 }),
      property('current', '电流', 'double', 'r', { unit: 'A', min: 0, max: 20 }),
      property('energy', '累计电量', 'double', 'r', { unit: 'kWh', min: 0, max: 99999 }),
    ],
    services: [service('toggle', '切换插座')],
    events: [],
  },
  summary: (state) => ({
    primary: bool(state.power) ? `${num(state.voltage, 220).toFixed(1)} V` : '已断电',
    secondary: bool(state.power)
      ? `${num(state.current).toFixed(2)} A · ${num(state.energy).toFixed(2)} kWh`
      : '插座已关闭',
  }),
  report: (state) => ({
    power: bool(state.power),
    voltage: round1(num(state.voltage, 220)),
    current: round1(num(state.current, 0)),
    energy: round1(num(state.energy, 0)),
  }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.power === 'boolean') patch.power = params.power;
    return patch;
  },
  onTick: (state) => {
    const power = bool(state.power);
    const voltage = round1(218 + Math.random() * 5);
    const current = power ? round1(0.4 + Math.random() * 1.4) : 0;
    const energy = round1(num(state.energy, 0) + (power ? (current * voltage) / 720 : 0));
    return { voltage, current, energy };
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'toggle') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    const power = !bool(state.power);
    return { patch: { power }, data: { ok: true, power } };
  },
};

const smoke: PresetDefinition = {
  type: 'smoke',
  label: '烟雾报警器',
  tagline: '电池供电的烟雾探测器，支持模拟报警与自检。',
  productName: '模拟·烟雾报警器',
  accent: '#ff8f6b',
  accentSoft: 'rgba(255,143,107,0.16)',
  defaults: { smoke: false, battery: 96 },
  model: {
    properties: [
      property('smoke', '烟雾报警', 'bool', 'rw'),
      property('battery', '电量', 'int', 'r', { unit: '%', min: 0, max: 100 }),
    ],
    services: [service('self_test', '自检')],
    events: [],
  },
  summary: (state) => ({
    primary: bool(state.smoke) ? '检测到烟雾' : '正常',
    secondary: `电量 ${num(state.battery, 0)}%`,
  }),
  report: (state) => ({
    smoke: bool(state.smoke),
    battery: Math.round(clamp(num(state.battery, 96), 0, 100)),
  }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.smoke === 'boolean') patch.smoke = params.smoke;
    return patch;
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'self_test') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    return { data: { ok: true, battery: num(state.battery, 0), testedAt: Date.now() } };
  },
};

const door: PresetDefinition = {
  type: 'door',
  label: '门窗传感器',
  tagline: '检测门窗开合状态，模拟开合事件与低电量。',
  productName: '模拟·门窗传感器',
  accent: '#7fd0a8',
  accentSoft: 'rgba(127,208,168,0.16)',
  defaults: { open: false, battery: 88 },
  model: {
    properties: [
      property('open', '门窗状态', 'bool', 'rw'),
      property('battery', '电量', 'int', 'r', { unit: '%', min: 0, max: 100 }),
    ],
    services: [service('self_test', '自检')],
    events: [],
  },
  summary: (state) => ({
    primary: bool(state.open) ? '门已打开' : '门已关闭',
    secondary: `电量 ${num(state.battery, 0)}%`,
  }),
  report: (state) => ({
    open: bool(state.open),
    battery: Math.round(clamp(num(state.battery, 88), 0, 100)),
  }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.open === 'boolean') patch.open = params.open;
    return patch;
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'self_test') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    return { data: { ok: true, battery: num(state.battery, 0), testedAt: Date.now() } };
  },
};

const curtain: PresetDefinition = {
  type: 'curtain',
  label: '智能窗帘',
  tagline: '百分比开合度，提供打开 / 关闭 / 暂停服务。',
  productName: '模拟·智能窗帘',
  accent: '#9aa7ff',
  accentSoft: 'rgba(154,167,255,0.16)',
  defaults: { position: 0 },
  model: {
    properties: [
      property('position', '开合度', 'int', 'rw', { unit: '%', min: 0, max: 100, step: 1 }),
    ],
    services: [service('open', '打开'), service('close', '关闭'), service('pause', '暂停')],
    events: [],
  },
  summary: (state) => {
    const position = num(state.position, 0);
    return {
      primary: `${Math.round(position)}%`,
      secondary: position === 0 ? '已关闭' : position >= 100 ? '已完全打开' : '半开状态',
    };
  },
  report: (state) => ({ position: Math.round(clamp(num(state.position, 0), 0, 100)) }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (params.position !== undefined) {
      patch.position = Math.round(clamp(num(params.position, 0), 0, 100));
    }
    return patch;
  },
  onService: (_state, serviceId) => {
    if (serviceId === 'open') return { patch: { position: 100 }, data: { ok: true, position: 100 } };
    if (serviceId === 'close') return { patch: { position: 0 }, data: { ok: true, position: 0 } };
    if (serviceId === 'pause') return { data: { ok: true, paused: true } };
    return { data: { ok: false, reason: 'unknown service' }, code: 404 };
  },
};

const purifier: PresetDefinition = {
  type: 'purifier',
  label: '空气净化器',
  tagline: '三档风速与自动模式，PM2.5 会随运行逐渐下降。',
  productName: '模拟·空气净化器',
  accent: '#6fd6e8',
  accentSoft: 'rgba(111,214,232,0.16)',
  defaults: { power: true, fan_speed: 2, mode: 'auto', pm25: 48 },
  model: {
    properties: [
      property('power', '开关', 'bool', 'rw'),
      property('fan_speed', '风速档位', 'int', 'rw', { min: 1, max: 3, step: 1 }),
      property('mode', '运行模式', 'text', 'rw'),
      property('pm25', 'PM2.5', 'int', 'r', { unit: 'μg/m³', min: 0, max: 500 }),
    ],
    services: [service('reset_filter', '重置滤芯')],
    events: [],
  },
  summary: (state) => ({
    primary: `${num(state.pm25, 0)} μg/m³`,
    secondary: bool(state.power)
      ? `${num(state.fan_speed, 1)} 档 · ${text(state.mode, 'auto')}`
      : '净化器已关闭',
  }),
  report: (state) => ({
    power: bool(state.power),
    fan_speed: clamp(Math.round(num(state.fan_speed, 1)), 1, 3),
    mode: text(state.mode, 'auto'),
    pm25: Math.round(clamp(num(state.pm25, 40), 0, 500)),
  }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.power === 'boolean') patch.power = params.power;
    if (params.fan_speed !== undefined) {
      patch.fan_speed = clamp(Math.round(num(params.fan_speed, 1)), 1, 3);
    }
    if (params.mode !== undefined) patch.mode = text(params.mode, 'auto');
    return patch;
  },
  onTick: (state) => {
    const power = bool(state.power);
    const current = num(state.pm25, 40);
    const next = power
      ? Math.max(6, current - (1 + num(state.fan_speed, 1)))
      : Math.min(200, current + 2);
    return { pm25: Math.round(next) };
  },
  onService: (_state, serviceId) => {
    if (serviceId !== 'reset_filter') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    return { data: { ok: true, resetAt: Date.now() } };
  },
};

const lock: PresetDefinition = {
  type: 'lock',
  label: '智能门锁',
  tagline: '模拟上锁 / 开锁与开锁方式上报。',
  productName: '模拟·智能门锁',
  accent: '#d0a8ff',
  accentSoft: 'rgba(208,168,255,0.16)',
  defaults: { locked: true, battery: 78, last_method: 'auto' },
  model: {
    properties: [
      property('locked', '上锁状态', 'bool', 'rw'),
      property('battery', '电量', 'int', 'r', { unit: '%', min: 0, max: 100 }),
      property('last_method', '最近开锁方式', 'text', 'r'),
    ],
    services: [service('unlock', '开锁'), service('lock', '上锁')],
    events: [],
  },
  summary: (state) => ({
    primary: bool(state.locked) ? '已上锁' : '已开锁',
    secondary: `电量 ${num(state.battery, 0)}% · ${text(state.last_method, 'auto')}`,
  }),
  report: (state) => ({
    locked: bool(state.locked),
    battery: Math.round(clamp(num(state.battery, 78), 0, 100)),
    last_method: text(state.last_method, 'auto'),
  }),
  onSet: (_state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.locked === 'boolean') {
      patch.locked = params.locked;
      patch.last_method = 'app';
    }
    return patch;
  },
  onService: (_state, serviceId) => {
    if (serviceId === 'unlock') {
      return { patch: { locked: false, last_method: 'service' }, data: { ok: true, locked: false } };
    }
    if (serviceId === 'lock') {
      return { patch: { locked: true, last_method: 'service' }, data: { ok: true, locked: true } };
    }
    return { data: { ok: false, reason: 'unknown service' }, code: 404 };
  },
};

export const extraPresets: PresetDefinition[] = [meter, smoke, door, curtain, purifier, lock];
