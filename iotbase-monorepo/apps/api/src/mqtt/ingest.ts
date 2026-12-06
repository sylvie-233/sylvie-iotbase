import {
  MqttService,
  parseClientEvent,
  parseThingTopic,
  shared,
  SYS_CLIENT_CONNECTED,
  SYS_CLIENT_DISCONNECTED,
  UPLINK_FILTER,
} from '@iotbase/mqtt';
import type { DeviceItem, OtaProgressPayload, ThingModel } from '@iotbase/types';
import { recordMqttMessage, withSpan } from '@iotbase/observability';
import { cache } from '../clients.js';
import { env } from '../config/env.js';
import {
  events,
  PlatformEvents,
  type DeviceEventPayload,
  type PropertyReportedPayload,
  type ServiceReplyPayload,
  type SetReplyPayload,
} from '../events/bus.js';
import { deviceService } from '../services/device.service.js';
import { metricsService } from '../services/metrics.service.js';
import { productService } from '../services/product.service.js';
import { rateLimitService } from '../services/rate-limit.service.js';
import { insertEvent, insertTelemetryBatch } from '../tsdb/telemetry.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('mqtt-ingest');

export type ParsedUplinkKind = 'property' | 'event' | 'service_reply' | 'set_reply' | 'ignored';

export interface ParsedUplinkMessage {
  kind: ParsedUplinkKind;
  identifier?: string;
  params?: Record<string, unknown>;
  ts: number;
  requestId: string | null;
  code: number;
  data: unknown;
}

function parseBody(payload: Buffer): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payload.toString());
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function extractParams(envelope: Record<string, unknown>): Record<string, unknown> {
  const params = envelope.params;
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    return params as Record<string, unknown>;
  }
  const meta = new Set(['id', 'method', 'version', 'ts', 'params']);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(envelope)) {
    if (!meta.has(key)) result[key] = value;
  }
  return result;
}

function extractTs(envelope: Record<string, unknown>, fallback: number): number {
  const raw = envelope.ts ?? envelope.timestamp;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw === 'string') {
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/** 解析上行 Topic 与报文，纯函数便于单测 */
export function parseUplinkMessage(
  topic: string,
  payload: Buffer,
  now: number = Date.now(),
): ParsedUplinkMessage | null {
  const parsed = parseThingTopic(topic);
  if (!parsed) return null;
  const body = parseBody(payload);
  if (!body) return null;

  const ts = extractTs(body, now);
  const requestId = typeof body.id === 'string' ? body.id : null;
  // 兼容设备把 code 序列化成字符串（"200"）；缺失或非法时用 -1 表示失败，
  // 避免把无 code 的应答误判为成功。
  const rawCode = body.code;
  const numericCode =
    typeof rawCode === 'number'
      ? rawCode
      : typeof rawCode === 'string' && rawCode.trim() !== ''
        ? Number(rawCode)
        : NaN;
  const code = Number.isFinite(numericCode) ? numericCode : -1;

  if (parsed.kind === 'property') {
    if (parsed.action === 'post' && !parsed.reply) {
      return { kind: 'property', params: extractParams(body), ts, requestId, code, data: null };
    }
    if (parsed.action === 'set_reply') {
      return {
        kind: 'set_reply',
        ts,
        requestId,
        code,
        data: body.data ?? extractParams(body),
      };
    }
    return { kind: 'ignored', ts, requestId, code, data: null };
  }

  if (parsed.kind === 'event') {
    if (parsed.action.endsWith('/post')) {
      const eventId = parsed.action.slice(0, -'/post'.length);
      return {
        kind: 'event',
        identifier: eventId,
        params: extractParams(body),
        ts,
        requestId,
        code,
        data: null,
      };
    }
    return { kind: 'ignored', ts, requestId, code, data: null };
  }

  if (parsed.kind === 'service' && parsed.reply) {
    return {
      kind: 'service_reply',
      identifier: parsed.action,
      ts,
      requestId,
      code,
      data: body.data ?? null,
    };
  }

  return { kind: 'ignored', ts, requestId, code, data: null };
}

function inferDataType(value: unknown): string {
  if (typeof value === 'number') return Number.isInteger(value) ? 'int' : 'double';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'object' && value !== null) return 'struct';
  return 'text';
}

async function loadThingModel(productId: number): Promise<ThingModel> {
  return cache.remember(`product:model:${productId}`, 60, () =>
    productService.getThingModel(productId),
  );
}

async function resolveDevice(productKey: string, deviceId: string): Promise<DeviceItem | null> {
  const device = await deviceService.getByDeviceId(deviceId);
  if (!device || device.status === 'disabled' || device.productKey !== productKey) {
    return null;
  }
  return device;
}

/** 更新最后活跃；若设备此前不处于在线状态则标记上线并返回 true */
async function touchDevice(device: DeviceItem): Promise<boolean> {
  if (device.status === 'online') {
    await deviceService.updateLastSeen(device.deviceId);
    return false;
  }
  await deviceService.markOnline(device.deviceId, null);
  return true;
}

async function handleProperty(input: {
  productKey: string;
  deviceId: string;
  message: ParsedUplinkMessage;
}): Promise<void> {
  const { message } = input;
  if (!message.params) return;
  recordMqttMessage('property');
  const device = await resolveDevice(input.productKey, input.deviceId);
  if (!device) {
    log.warn({ deviceId: input.deviceId }, '忽略未知或已停用设备的上报');
    return;
  }

  const model = await loadThingModel(device.productId);
  const propertyMap = new Map(model.properties.map((item) => [item.identifier, item]));

  const entries = Object.entries(message.params).filter(([identifier, value]) => {
    if (value === undefined || value === null) return false;
    // 物模型已定义属性时只接受已知标识符：避免拼写错误产生垃圾子表与影子字段，
    // 也避免设备用任意 identifier 无限建表。物模型为空时保留旧的宽松行为。
    return propertyMap.size === 0 || propertyMap.has(identifier);
  });
  if (entries.length === 0) {
    log.warn(
      { deviceId: device.deviceId, identifiers: Object.keys(message.params) },
      '忽略未在物模型中定义的属性上报',
    );
    await deviceService.updateLastSeen(device.deviceId);
    return;
  }
  const acceptedParams = Object.fromEntries(entries);
  const items = entries.map(([identifier, value]) => ({
    deviceId: device.deviceId,
    productKey: device.productKey,
    identifier,
    dataType: propertyMap.get(identifier)?.dataType ?? inferDataType(value),
    ts: message.ts,
    rawValue: value,
  }));

  try {
    const written = await insertTelemetryBatch(items);
    if (written > 0) {
      log.debug({ deviceId: device.deviceId, written }, '遥测写入完成');
    }
  } catch (error) {
    log.warn({ err: error, deviceId: device.deviceId }, '遥测写入 TDengine 失败');
  }

  try {
    await deviceService.mergeReported(device.id, acceptedParams);
    if (await touchDevice(device)) {
      events.emit(PlatformEvents.DEVICE_ONLINE, device);
    }
    await metricsService.recordMessage(device.id);
  } catch (error) {
    log.warn({ err: error, deviceId: device.deviceId }, '更新设备影子失败');
  }

  events.emit(PlatformEvents.PROPERTY_REPORTED, {
    device,
    params: acceptedParams,
    ts: message.ts,
  } satisfies PropertyReportedPayload);
}

async function handleDeviceEvent(input: {
  productKey: string;
  deviceId: string;
  message: ParsedUplinkMessage;
}): Promise<void> {
  const { message } = input;
  if (!message.identifier) return;
  recordMqttMessage('event');
  const device = await resolveDevice(input.productKey, input.deviceId);
  if (!device) return;

  const model = await loadThingModel(device.productId);
  const definition = model.events.find((item) => item.identifier === message.identifier);
  const level = definition?.eventLevel ?? 'info';
  const params = message.params ?? {};

  try {
    await insertEvent({
      deviceId: device.deviceId,
      productKey: device.productKey,
      eventId: message.identifier,
      level,
      ts: message.ts,
      payload: params,
    });
  } catch (error) {
    log.warn({ err: error, deviceId: device.deviceId }, '事件写入 TDengine 失败');
  }

  await touchDevice(device);
  await metricsService.recordMessage(device.id);
  events.emit(PlatformEvents.DEVICE_EVENT, {
    device,
    eventId: message.identifier,
    params,
    level,
    ts: message.ts,
  } satisfies DeviceEventPayload);
}

const OTA_PROGRESS_RE = /^iot\/([^/]+)\/([^/]+)\/thing\/ota\/progress$/;

/** OTA 进度上报：解析后交给事件总线，OTA 服务订阅处理，避免与 ingest 形成循环依赖 */
async function handleOtaProgress(topic: string, payload: Buffer): Promise<void> {
  const match = OTA_PROGRESS_RE.exec(topic);
  if (!match) return;
  const productKey = match[1]!;
  const deviceId = match[2]!;
  const body = parseBody(payload);
  if (!body) {
    log.warn({ topic }, 'OTA 进度报文不是合法 JSON');
    return;
  }

  recordMqttMessage('ota_progress');
  const device = await resolveDevice(productKey, deviceId);
  if (!device) {
    log.warn({ deviceId }, '忽略未知或已停用设备的 OTA 进度');
    return;
  }

  const status = String(body.status ?? '');
  if (!['downloading', 'installing', 'success', 'failed'].includes(status)) {
    log.warn({ deviceId, status }, '忽略未知的 OTA 进度状态');
    return;
  }
  const taskId = Number(body.taskId);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    log.warn({ deviceId }, 'OTA 进度缺少有效 taskId');
    return;
  }

  const rawProgress = Number(body.progress);
  const progressPayload: OtaProgressPayload = {
    taskId,
    taskDeviceId: Number.isFinite(Number(body.taskDeviceId))
      ? Number(body.taskDeviceId)
      : undefined,
    status: status as OtaProgressPayload['status'],
    progress: Number.isFinite(rawProgress) ? rawProgress : undefined,
    error: typeof body.error === 'string' ? body.error : undefined,
  };

  await touchDevice(device);
  await metricsService.recordMessage(device.id);
  events.emit(PlatformEvents.OTA_PROGRESS, { device, payload: progressPayload });
}

async function dispatchMessage(topic: string, payload: Buffer): Promise<void> {
  if (topic.startsWith('$SYS/')) {
    await withSpan('mqtt.system_event', () => handleSysEvent(topic, payload), {
      'messaging.destination.name': topic,
    });
    return;
  }
  await withSpan('mqtt.message', () => processMessage(topic, payload), {
    'messaging.system': 'mqtt',
    'messaging.destination.name': topic,
    'messaging.message.body.size': payload.length,
  });
}

async function processMessage(topic: string, payload: Buffer): Promise<void> {
  try {
    // 设备级 / 产品级 TPS 限流：在解析与查库前执行，过载时直接丢弃
    const route = /^iot\/([^/]+)\/([^/]+)\//.exec(topic);
    if (route) {
      const limited = await rateLimitService.checkMessage(route[1]!, route[2]!);
      if (limited) {
        log.debug({ deviceId: route[2], scope: limited }, '消息触发 TPS 限流，已丢弃');
        return;
      }
    }

    if (topic.includes('/thing/ota/')) {
      await handleOtaProgress(topic, payload);
      return;
    }
    const parsed = parseThingTopic(topic);
    if (!parsed) return;
    const message = parseUplinkMessage(topic, payload);
    if (!message || message.kind === 'ignored') return;

    if (message.kind === 'property') {
      await handleProperty({
        productKey: parsed.productKey,
        deviceId: parsed.deviceId,
        message,
      });
      return;
    }
    if (message.kind === 'event') {
      await handleDeviceEvent({
        productKey: parsed.productKey,
        deviceId: parsed.deviceId,
        message,
      });
      return;
    }
    if (message.kind === 'service_reply') {
      recordMqttMessage('service_reply');
      const device = await resolveDevice(parsed.productKey, parsed.deviceId);
      if (device) {
        await touchDevice(device);
        events.emit(PlatformEvents.SERVICE_REPLY, {
          device,
          serviceId: message.identifier ?? '',
          requestId: message.requestId,
          code: message.code,
          data: message.data,
        } satisfies ServiceReplyPayload);
      }
      return;
    }
    if (message.kind === 'set_reply') {
      recordMqttMessage('set_reply');
      const device = await resolveDevice(parsed.productKey, parsed.deviceId);
      if (device) {
        await touchDevice(device);
        events.emit(PlatformEvents.SET_REPLY, {
          device,
          requestId: message.requestId,
          code: message.code,
          data: message.data,
        } satisfies SetReplyPayload);
      }
    }
  } catch (error) {
    log.warn({ err: error, topic }, '处理上行消息失败');
  }
}

async function handleSysEvent(topic: string, payload: Buffer): Promise<void> {
  const event = parseClientEvent(topic, payload);
  if (!event) return;
  const device = await deviceService.getByDeviceId(event.clientId);
  if (!device) return;

  try {
    if (topic.includes('/connected')) {
      await deviceService.markOnline(device.deviceId, null);
      events.emit(PlatformEvents.DEVICE_ONLINE, device);
      log.info({ deviceId: device.deviceId }, '设备上线');
    } else if (topic.includes('/disconnected')) {
      await deviceService.markOffline(device.deviceId);
      events.emit(PlatformEvents.DEVICE_OFFLINE, device);
      log.info({ deviceId: device.deviceId, reason: event.reason }, '设备离线');
    }
  } catch (error) {
    log.warn({ err: error, deviceId: device.deviceId }, '处理设备上下线事件失败');
  }
}

let service: MqttService | null = null;
let connected = false;
let subscribePromise: Promise<void> | null = null;
let lastAuthHintAt = 0;
let lastErrorLogAt = 0;
let connectedLogged = false;

export function isMqttIngestConnected(): boolean {
  return connected;
}

/** 下行消息发布（服务调用 / 属性设置等），要求 API 的 MQTT 连接在线 */
export async function publishDownlink(topic: string, payload: object | string): Promise<void> {
  const current = service;
  if (!current || !current.isConnected()) {
    throw new Error('MQTT 未连接，无法下发指令');
  }
  await current.publish(topic, payload, { qos: 1 });
}

async function subscribeAll(mqtt: MqttService): Promise<void> {
  const uplinkFilter = env.mqtt.shareGroup
    ? shared(env.mqtt.shareGroup, UPLINK_FILTER)
    : UPLINK_FILTER;
  await mqtt.subscribe(uplinkFilter, 1);
  await mqtt.subscribe([SYS_CLIENT_CONNECTED, SYS_CLIENT_DISCONNECTED], 0);
  log.info(
    { filter: uplinkFilter, group: env.mqtt.shareGroup || '(non-shared)' },
    'MQTT 上行订阅已就绪',
  );
}

export async function startMqttIngest(): Promise<void> {
  if (!env.mqtt.enabled) {
    log.info('MQTT 接入未启用（MQTT_ENABLED=false）');
    return;
  }

  const mqtt = new MqttService({
    url: env.mqtt.url,
    username: env.mqtt.username,
    password: env.mqtt.password,
    clientId: env.mqtt.clientId,
    clean: true,
  });
  service = mqtt;

  mqtt.raw.on('connect', () => {
    connected = true;
    if (!connectedLogged) {
      connectedLogged = true;
      log.info({ url: env.mqtt.url }, 'MQTT 接入已连接');
    } else {
      log.info('MQTT 接入已重连');
    }
    subscribePromise = subscribeAll(mqtt).catch((error) => {
      log.warn({ err: error }, 'MQTT 订阅失败，稍后重连时重试');
    });
  });
  mqtt.raw.on('close', () => {
    connected = false;
  });
  mqtt.raw.on('error', (error) => {
    // 断线期间 mqtt.js 每 3 秒重试一次，错误日志按分钟节流避免刷屏
    if (Date.now() - lastErrorLogAt > 60_000) {
      lastErrorLogAt = Date.now();
      log.warn({ err: error }, 'MQTT 连接错误');
    }
    // CONNACK 拒绝认证（code 5）时给出排查提示
    if ((error as { code?: number }).code === 5 && Date.now() - lastAuthHintAt > 60_000) {
      lastAuthHintAt = Date.now();
      log.warn(
        'MQTT 认证被 Broker 拒绝：请确认 EMQX 已按最新 emqx.conf 重启、容器可访问 ' +
          'http://host.docker.internal:3000 回调、EMQX_CALLBACK_TOKEN 一致；' +
          '可执行 pnpm --filter @iotbase/api diagnose:mqtt 自检',
      );
    }
  });

  mqtt.onMessage(dispatchMessage);

  try {
    await mqtt.connect();
    await (subscribePromise ?? Promise.resolve());
  } catch (error) {
    // reconnectOnConnackError 已开启，客户端会在后台按 reconnectPeriod 自动重试
    log.warn({ err: error }, 'MQTT 首次连接失败，将在后台自动重试');
  }
}

export async function stopMqttIngest(): Promise<void> {
  if (!service) return;
  const current = service;
  service = null;
  connected = false;
  await current.close().catch(() => undefined);
}
