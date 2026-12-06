/**
 * Topic 约定（参考阿里云 IoT 物模型 Topic 风格）：
 *   iot/{productKey}/{deviceId}/thing/property/post          设备上报属性
 *   iot/{productKey}/{deviceId}/thing/property/post/reply    平台应答
 *   iot/{productKey}/{deviceId}/thing/property/set           平台设置属性（期望值）
 *   iot/{productKey}/{deviceId}/thing/property/set_reply     设备确认期望值
 *   iot/{productKey}/{deviceId}/thing/event/{eventId}/post   设备上报事件
 *   iot/{productKey}/{deviceId}/thing/service/{serviceId}/call   平台调用服务
 *   iot/{productKey}/{deviceId}/thing/service/{serviceId}/reply  设备异步应答
 */
export const TOPIC_ROOT = 'iot';

export const thingTopics = {
  propertyPost: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/property/post`,
  propertyPostReply: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/property/post/reply`,
  propertySet: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/property/set`,
  propertySetReply: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/property/set_reply`,
  eventPost: (productKey: string, deviceId: string, eventId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/event/${eventId}/post`,
  serviceCall: (productKey: string, deviceId: string, serviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/service/${serviceId}/call`,
  serviceReply: (productKey: string, deviceId: string, serviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/service/${serviceId}/reply`,
  /** OTA 升级通知（平台 → 设备） */
  otaUpgrade: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/ota/upgrade`,
  /** OTA 升级进度（设备 → 平台） */
  otaProgress: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/ota/progress`,
  /** 设备下行通配（订阅全部下行，含 service/{id}/call 等多层主题） */
  downAll: (productKey: string, deviceId: string) =>
    `${TOPIC_ROOT}/${productKey}/${deviceId}/thing/#`,
};

/** 平台侧订阅：全部产品 / 设备的上行 Topic */
export const UPLINK_FILTER = `${TOPIC_ROOT}/+/+/thing/#`;
/** 设备自身可发布的 Topic 过滤（ACL 判定用） */
export const DEVICE_PUBLISH_FILTER = `${TOPIC_ROOT}/+/+/thing/#`;

export interface ParsedThingTopic {
  productKey: string;
  deviceId: string;
  kind: 'property' | 'event' | 'service';
  action: string;
  reply: boolean;
}

const THING_TOPIC_RE = /^iot\/([^/]+)\/([^/]+)\/thing\/(property|event|service)\/(.+)$/;

export function parseThingTopic(topic: string): ParsedThingTopic | null {
  const match = THING_TOPIC_RE.exec(topic);
  if (!match) return null;
  const [, productKey, deviceId, kind, rest] = match;
  if (!productKey || !deviceId || !kind || !rest) return null;
  const reply = rest.endsWith('/reply');
  const action = reply ? rest.slice(0, -'/reply'.length) : rest;
  return {
    productKey,
    deviceId,
    kind: kind as ParsedThingTopic['kind'],
    action,
    reply,
  };
}

/** EMQX 客户端上线 / 下线系统事件 */
export const SYS_CLIENT_CONNECTED = '$SYS/brokers/+/clients/+/connected';
export const SYS_CLIENT_DISCONNECTED = '$SYS/brokers/+/clients/+/disconnected';

export interface ClientEvent {
  clientId: string;
  username: string;
  ts: number;
  reason?: string;
}

export function parseClientEvent(topic: string, payload: Buffer | string): ClientEvent | null {
  const match = /^\$SYS\/brokers\/[^/]+\/clients\/([^/]+)\/(connected|disconnected)$/.exec(topic);
  if (!match) return null;
  try {
    const data = JSON.parse(payload.toString()) as {
      clientid?: string;
      username?: string;
      sockport?: number;
      ts?: number;
      disconnected_at?: number;
      reason?: string;
    };
    return {
      clientId: data.clientid ?? match[1]!,
      username: data.username ?? '',
      ts: data.ts ?? data.disconnected_at ?? Date.now(),
      reason: data.reason,
    };
  } catch {
    return { clientId: match[1]!, username: '', ts: Date.now() };
  }
}

/** 共享订阅包装（多实例消费同一组上行消息） */
export function shared(group: string, filter: string): string {
  return `$share/${group}/${filter}`;
}
