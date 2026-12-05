import { env } from '../config/env.js';
import { deviceService } from './device.service.js';
import { productService } from './product.service.js';

export interface EmqxAuthInput {
  clientid: string;
  username: string;
  password: string;
}

export interface EmqxAuthResult {
  allow: boolean;
  isSuperuser: boolean;
  reason?: string;
}

export interface EmqxAclInput {
  clientid: string;
  username: string;
  topic: string;
  action: 'publish' | 'subscribe';
}

/** EMQX 连接认证：服务账号放行，设备按一机一密校验 */
export async function authenticateEmqxClient(input: EmqxAuthInput): Promise<EmqxAuthResult> {
  if (!input.clientid || !input.username) {
    return { allow: false, isSuperuser: false, reason: '缺少 clientid 或 username' };
  }

  // 平台内部服务账号
  if (
    input.username === env.mqtt.username &&
    input.password === env.mqtt.password &&
    input.clientid.startsWith('iotbase-api')
  ) {
    return { allow: true, isSuperuser: true };
  }

  const device = await deviceService.authenticateDevice(input.clientid, input.password);
  if (!device) {
    return { allow: false, isSuperuser: false, reason: '设备不存在、已停用或密钥错误' };
  }
  if (device.productKey !== input.username) {
    return { allow: false, isSuperuser: false, reason: 'ProductKey 与设备不匹配' };
  }

  try {
    const product = await productService.get(device.productId);
    if (product.status === 'disabled') {
      return { allow: false, isSuperuser: false, reason: '产品已停用' };
    }
  } catch {
    return { allow: false, isSuperuser: false, reason: '产品不存在' };
  }

  return { allow: true, isSuperuser: false };
}

/**
 * 主题授权：设备只能发布 / 订阅自己的 `iot/{productKey}/{deviceId}/thing/*`。
 * 服务账号放行全部主题。
 */
export function authorizeEmqxTopic(input: EmqxAclInput): boolean {
  if (!input.clientid || !input.username || !input.topic) return false;

  if (input.username === env.mqtt.username && input.clientid.startsWith('iotbase-api')) {
    return true;
  }

  // 设备侧禁止任何 $SYS / 共享订阅等系统主题
  if (input.topic.startsWith('$')) return false;

  const prefix = `iot/${input.username}/${input.clientid}/thing/`;
  return input.topic.startsWith(prefix) && (input.action === 'publish' || input.action === 'subscribe');
}
