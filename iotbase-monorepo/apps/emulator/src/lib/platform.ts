import type { DeviceItem, ProductDetail, ThingModel } from '@iotbase/types';
import type { PresetDefinition } from './presets';
import { presetModelMatches } from './presets';

interface Envelope<T> {
  code: number;
  message: string;
  data: T;
}

async function request<T>(
  path: string,
  options: { method?: string; token?: string | null; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('无法连接平台 API，请确认已执行 pnpm dev 且 API 运行在 3000 端口');
  }

  const text = await response.text();
  let envelope: Envelope<T>;
  try {
    envelope = JSON.parse(text) as Envelope<T>;
  } catch {
    throw new Error(`平台响应异常（HTTP ${response.status}）`);
  }
  if (!response.ok || envelope.code !== 200) {
    throw new Error(envelope.message || `请求失败（HTTP ${response.status}）`);
  }
  return envelope.data;
}

export interface LoginResult {
  token: string;
  user: { id: number; username: string; name: string };
}

export function loginToPlatform(username: string, password: string): Promise<LoginResult> {
  return request<LoginResult>('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
}

export function listProducts(token: string): Promise<{ list: ProductDetail[]; total: number }> {
  return request('/api/products?page=1&pageSize=200', { token });
}

export function getThingModel(token: string, productId: number): Promise<ThingModel> {
  return request(`/api/products/${productId}/thing-model`, { token });
}

export function createProduct(
  token: string,
  input: { name: string; category?: string; description?: string },
): Promise<ProductDetail> {
  return request('/api/products', { method: 'POST', token, body: input });
}

export function saveThingModel(
  token: string,
  productId: number,
  model: ThingModel,
): Promise<ThingModel> {
  return request(`/api/products/${productId}/thing-model`, {
    method: 'PUT',
    token,
    body: {
      properties: model.properties.map(({ id, ...rest }) => rest),
      services: model.services.map(({ id, ...rest }) => rest),
      events: model.events.map(({ id, ...rest }) => rest),
    },
  });
}

export function createDevice(
  token: string,
  input: { productId: number; deviceName: string; tags?: string[]; remark?: string },
): Promise<{ device: DeviceItem; secret: string }> {
  return request('/api/devices', { method: 'POST', token, body: input });
}

export interface PresetProductResult {
  productId: number;
  productKey: string;
  model: ThingModel;
  reused: boolean;
}

/** 复用模拟器此前创建的同名产品（物模型一致时），否则创建并写入物模型 */
export async function ensurePresetProduct(
  token: string,
  preset: PresetDefinition,
): Promise<PresetProductResult> {
  const { list } = await listProducts(token);
  const candidates = list.filter(
    (product) =>
      product.category === '模拟器' &&
      product.name === preset.productName &&
      // 停用产品无法注册设备，不能复用
      product.status !== 'disabled',
  );
  for (const candidate of candidates) {
    try {
      const model = await getThingModel(token, candidate.id);
      if (presetModelMatches(model, preset)) {
        return {
          productId: candidate.id,
          productKey: candidate.productKey,
          model,
          reused: true,
        };
      }
    } catch {
      // 产品物模型读取失败时继续尝试新建
    }
  }

  const product = await createProduct(token, {
    name: preset.productName,
    category: '模拟器',
    description: preset.tagline,
  });
  const model = await saveThingModel(token, product.id, preset.model);
  return { productId: product.id, productKey: product.productKey, model, reused: false };
}

export function shortDeviceId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}
