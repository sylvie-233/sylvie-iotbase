import type {
  AccessMode,
  DataType,
  PropertySpecs,
  ThingModel,
  ThingParam,
  ThingProperty,
  ThingService,
} from '@iotbase/types';

import { extraPresets } from './preset-extra';

export type PresetType =
  | 'light'
  | 'fan'
  | 'ac'
  | 'sensor'
  | 'meter'
  | 'smoke'
  | 'door'
  | 'curtain'
  | 'purifier'
  | 'lock';

export interface PresetDefinition {
  type: PresetType;
  label: string;
  tagline: string;
  productName: string;
  accent: string;
  accentSoft: string;
  defaults: Record<string, unknown>;
  model: ThingModel;
  summary: (state: Record<string, unknown>) => { primary: string; secondary: string };
  report: (state: Record<string, unknown>) => Record<string, unknown>;
  onSet: (state: Record<string, unknown>, params: Record<string, unknown>) => Record<string, unknown>;
  onTick?: (state: Record<string, unknown>) => Record<string, unknown>;
  onService?: (
    state: Record<string, unknown>,
    serviceId: string,
    params: Record<string, unknown>,
  ) => { patch?: Record<string, unknown>; data: unknown; code?: number };
}

function property(
  identifier: string,
  name: string,
  dataType: DataType,
  accessMode: AccessMode,
  specs?: PropertySpecs,
  description?: string,
): ThingProperty {
  return { identifier, name, dataType, accessMode, specs: specs ?? null, description: description ?? null };
}

function service(
  identifier: string,
  name: string,
  inputParams: ThingParam[] = [],
  outputParams: ThingParam[] = [],
): ThingService {
  return {
    identifier,
    name,
    callType: 'sync',
    inputParams,
    outputParams,
    description: null,
  };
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

const light: PresetDefinition = {
  type: 'light',
  label: '智能电灯',
  tagline: '亮度可调的吸顶灯，支持开光切换与亮度调节。',
  productName: '模拟·智能电灯',
  accent: '#f2b455',
  accentSoft: 'rgba(242,180,85,0.16)',
  defaults: { power: true, brightness: 72 },
  model: {
    properties: [
      property('power', '开关', 'bool', 'rw'),
      property('brightness', '亮度', 'int', 'rw', { unit: '%', min: 1, max: 100, step: 1 }),
    ],
    services: [service('toggle', '切换开关')],
    events: [],
  },
  summary: (state) => ({
    primary: `${num(state.brightness, 0)}%`,
    secondary: bool(state.power) ? '亮度 · 灯光开启' : '灯光已关闭',
  }),
  report: (state) => ({ power: bool(state.power), brightness: num(state.brightness) }),
  onSet: (state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.power === 'boolean') patch.power = params.power;
    if (params.brightness !== undefined) {
      patch.brightness = clamp(Math.round(num(params.brightness, 1)), 1, 100);
    }
    return patch;
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'toggle') return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    const power = !bool(state.power);
    return { patch: { power }, data: { ok: true, power } };
  },
};

const fan: PresetDefinition = {
  type: 'fan',
  label: '智能风扇',
  tagline: '三档风速与摇头控制，叶片转速跟随档位变化。',
  productName: '模拟·智能风扇',
  accent: '#5fd0c3',
  accentSoft: 'rgba(95,208,195,0.16)',
  defaults: { power: true, speed: 2, oscillate: true },
  model: {
    properties: [
      property('power', '开关', 'bool', 'rw'),
      property('speed', '风速档位', 'int', 'rw', { min: 1, max: 3, step: 1 }),
      property('oscillate', '摇头', 'bool', 'rw'),
    ],
    services: [service('toggle_oscillate', '切换摇头')],
    events: [],
  },
  summary: (state) => ({
    primary: `${num(state.speed, 1)} 档`,
    secondary: bool(state.power)
      ? `风速 · ${bool(state.oscillate) ? '摇头中' : '固定'}`
      : '风扇已关闭',
  }),
  report: (state) => ({
    power: bool(state.power),
    speed: clamp(Math.round(num(state.speed, 1)), 1, 3),
    oscillate: bool(state.oscillate),
  }),
  onSet: (state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.power === 'boolean') patch.power = params.power;
    if (params.speed !== undefined) patch.speed = clamp(Math.round(num(params.speed, 1)), 1, 3);
    if (typeof params.oscillate === 'boolean') patch.oscillate = params.oscillate;
    return patch;
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'toggle_oscillate') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    const oscillate = !bool(state.oscillate);
    return { patch: { oscillate }, data: { ok: true, oscillate } };
  },
};

const ac: PresetDefinition = {
  type: 'ac',
  label: '智能空调',
  tagline: '制冷 / 制热 / 送风，当前温度会逐渐逼近目标温度。',
  productName: '模拟·智能空调',
  accent: '#63b3ff',
  accentSoft: 'rgba(99,179,255,0.16)',
  defaults: { power: true, mode: 'cool', target_temperature: 24, current_temperature: 27.4 },
  model: {
    properties: [
      property('power', '开关', 'bool', 'rw'),
      property('mode', '运行模式', 'text', 'rw'),
      property('target_temperature', '目标温度', 'double', 'rw', {
        unit: '℃',
        min: 16,
        max: 30,
        step: 0.5,
      }),
      property('current_temperature', '当前温度', 'double', 'r', { unit: '℃', min: 10, max: 40 }),
    ],
    services: [service('turn_off', '关闭空调')],
    events: [],
  },
  summary: (state) => {
    const modeText = text(state.mode, 'cool') === 'heat' ? '制热' : text(state.mode) === 'fan' ? '送风' : '制冷';
    return {
      primary: `${num(state.current_temperature).toFixed(1)}°C`,
      secondary: bool(state.power)
        ? `目标 ${num(state.target_temperature).toFixed(1)}°C · ${modeText}`
        : '空调已关闭',
    };
  },
  report: (state) => ({
    power: bool(state.power),
    mode: text(state.mode, 'cool'),
    target_temperature: num(state.target_temperature, 24),
    current_temperature: num(state.current_temperature, 26),
  }),
  onSet: (state, params) => {
    const patch: Record<string, unknown> = {};
    if (typeof params.power === 'boolean') patch.power = params.power;
    if (params.mode !== undefined) {
      const mode = text(params.mode, 'cool');
      patch.mode = ['cool', 'heat', 'fan'].includes(mode) ? mode : 'cool';
    }
    if (params.target_temperature !== undefined) {
      patch.target_temperature = round1(clamp(num(params.target_temperature, 24), 16, 30));
    }
    return patch;
  },
  onTick: (state) => {
    const power = bool(state.power);
    const mode = text(state.mode, 'cool');
    let current = num(state.current_temperature, 26);
    if (power && mode === 'fan') {
      current += (27.5 - current) * 0.02;
    } else if (power) {
      const target = num(state.target_temperature, 24);
      current += (target - current) * 0.16;
    } else {
      current += (28 - current) * 0.01;
    }
    return { current_temperature: round1(clamp(current, 10, 40)) };
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'turn_off') return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    void state;
    return { patch: { power: false }, data: { ok: true, power: false } };
  },
};

const sensor: PresetDefinition = {
  type: 'sensor',
  label: '温湿度传感器',
  tagline: '电池供电的环境传感器，周期性上报温度与湿度。',
  productName: '模拟·温湿度传感器',
  accent: '#a48cff',
  accentSoft: 'rgba(164,140,255,0.16)',
  defaults: { temperature: 23.6, humidity: 48, battery: 92 },
  model: {
    properties: [
      property('temperature', '温度', 'double', 'r', { unit: '℃', min: -10, max: 60 }),
      property('humidity', '湿度', 'double', 'r', { unit: '%RH', min: 0, max: 100 }),
      property('battery', '电量', 'int', 'r', { unit: '%', min: 0, max: 100 }),
    ],
    services: [service('calibrate', '校准传感器')],
    events: [],
  },
  summary: (state) => ({
    primary: `${num(state.temperature).toFixed(1)}°C`,
    secondary: `湿度 ${Math.round(num(state.humidity))}% · 电量 ${num(state.battery)}%`,
  }),
  report: (state) => ({
    temperature: round1(num(state.temperature, 23)),
    humidity: Math.round(clamp(num(state.humidity, 50), 0, 100)),
    battery: Math.round(clamp(num(state.battery, 90), 0, 100)),
  }),
  onSet: () => ({}),
  onTick: (state) => {
    const temperature = clamp(num(state.temperature, 23) + (Math.random() - 0.5) * 0.5, 10, 35);
    const humidity = clamp(num(state.humidity, 50) + (Math.random() - 0.5) * 1.8, 20, 95);
    return { temperature: round1(temperature), humidity: Math.round(humidity) };
  },
  onService: (state, serviceId) => {
    if (serviceId !== 'calibrate') {
      return { data: { ok: false, reason: 'unknown service' }, code: 404 };
    }
    return {
      data: { ok: true, calibratedAt: Date.now(), temperature: num(state.temperature) },
    };
  },
};

export const presets: PresetDefinition[] = [
  light,
  fan,
  ac,
  sensor,
  ...extraPresets,
];

export function getPreset(type: string): PresetDefinition | null {
  return presets.find((preset) => preset.type === type) ?? null;
}

/** 物模型是否与预设一致（用于复用模拟器创建的产品） */
export function presetModelMatches(model: ThingModel, preset: PresetDefinition): boolean {
  const propertyIds = new Set(model.properties.map((item) => item.identifier));
  const serviceIds = new Set(model.services.map((item) => item.identifier));
  return (
    preset.model.properties.every(
      (item) => propertyIds.has(item.identifier) && model.properties.find((p) => p.identifier === item.identifier)?.dataType === item.dataType,
    ) && preset.model.services.every((item) => serviceIds.has(item.identifier))
  );
}

/** 根据物模型猜测设备类型，用于已有产品 */
export function guessDeviceType(model: ThingModel): PresetType | 'generic' {
  const ids = new Set(model.properties.map((item) => item.identifier));
  if (ids.has('brightness')) return 'light';
  if (ids.has('target_temperature')) return 'ac';
  if (ids.has('speed') && (ids.has('oscillate') || ids.has('power'))) return 'fan';
  if (ids.has('temperature') && ids.has('humidity')) return 'sensor';
  if (ids.has('voltage') && ids.has('current')) return 'meter';
  if (ids.has('smoke')) return 'smoke';
  if (ids.has('locked')) return 'lock';
  if (ids.has('pm25')) return 'purifier';
  if (ids.has('position') && !ids.has('brightness')) return 'curtain';
  if (ids.has('open') && ids.has('battery')) return 'door';
  return 'generic';
}

export function genericDefaults(model: ThingModel): Record<string, unknown> {
  const state: Record<string, unknown> = {};
  for (const item of model.properties) {
    switch (item.dataType) {
      case 'bool':
        state[item.identifier] = false;
        break;
      case 'int':
      case 'float':
      case 'double':
        state[item.identifier] = item.specs?.min ?? 0;
        break;
      default:
        state[item.identifier] = '';
    }
  }
  return state;
}
