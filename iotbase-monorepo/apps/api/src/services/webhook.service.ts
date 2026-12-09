import { createHmac, randomUUID } from 'node:crypto';
import type {
  WebhookDeliveryItem,
  WebhookEvent,
  WebhookInput,
  WebhookItem,
  WebhookTestResult,
} from '@iotbase/types';
import { WEBHOOK_EVENTS } from '@iotbase/types';
import { buildPaginated, normalizePage, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { events, PlatformEvents } from '../events/bus.js';
import {
  sqlCountWebhookDeliveries,
  sqlDeleteWebhook,
  sqlDeleteWebhookDeliveries,
  sqlInsertWebhook,
  sqlInsertWebhookDelivery,
  sqlSelectEnabledWebhooks,
  sqlSelectWebhookById,
  sqlSelectWebhookDeliveries,
  sqlSelectWebhooks,
  sqlTouchWebhook,
  sqlUpdateWebhook,
  type WebhookDeliveryRow,
  type WebhookRow,
} from '../sql/webhook.sql.js';
import { badRequest, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { decryptSecret, encryptSecret, maskedStoredSecret } from '../utils/secrets.js';

const log = moduleLogger('webhook');
const CACHE_TTL = 10_000;
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT = 5_000;

const EVENT_SOURCES: Record<WebhookEvent, string[]> = {
  'device.online': [PlatformEvents.DEVICE_ONLINE],
  'device.offline': [PlatformEvents.DEVICE_OFFLINE],
  'device.event': [PlatformEvents.DEVICE_EVENT],
  'property.reported': [PlatformEvents.PROPERTY_REPORTED],
  'alarm.raised': [PlatformEvents.ALARM_RAISED],
  'alarm.cleared': [PlatformEvents.ALARM_CLEARED],
  'command.reply': [PlatformEvents.SERVICE_REPLY, PlatformEvents.SET_REPLY],
  'ota.progress': [PlatformEvents.OTA_PROGRESS],
};

const EVENT_LABELS: Record<WebhookEvent, string> = {
  'device.online': '设备上线',
  'device.offline': '设备离线',
  'device.event': '设备事件',
  'property.reported': '属性上报',
  'alarm.raised': '新告警',
  'alarm.cleared': '告警清除',
  'command.reply': '指令回执',
  'ota.progress': 'OTA 进度',
};

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function parseEvents(raw: unknown): WebhookEvent[] {
  const values = parseJson<unknown>(raw, []);
  if (!Array.isArray(values)) return [];
  const allowed = new Set<string>(WEBHOOK_EVENTS);
  return values.map(String).filter((event): event is WebhookEvent => allowed.has(event));
}

function toItem(row: WebhookRow): WebhookItem {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    secretMasked: maskedStoredSecret(row.secret_enc),
    events: parseEvents(row.events),
    enabled: Boolean(row.enabled),
    description: row.description,
    lastStatus: row.last_status,
    lastError: row.last_error,
    lastDeliveredAt: row.last_delivered_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDelivery(row: WebhookDeliveryRow): WebhookDeliveryItem {
  return {
    id: row.id,
    webhookId: row.webhook_id,
    deliveryId: row.delivery_id,
    event: row.event,
    status: row.status === 'success' ? 'success' : 'failed',
    httpStatus: row.http_status,
    attempts: row.attempts,
    durationMs: row.duration_ms,
    request: parseJson<Record<string, unknown> | null>(row.request, null),
    response: row.response,
    error: row.error,
    createdAt: row.created_at,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validateInput(input: WebhookInput): {
  name: string;
  url: string;
  events: WebhookEvent[];
  enabled: number;
  description: string | null;
} {
  const name = input.name.trim();
  if (!name) throw badRequest('请输入 Webhook 名称');
  let parsed: URL;
  try {
    parsed = new URL(input.url.trim());
  } catch {
    throw badRequest('Webhook 地址格式不正确');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw badRequest('Webhook 地址必须是 http(s) 地址');
  }
  const allowed = new Set<string>(WEBHOOK_EVENTS);
  const events = [
    ...new Set((input.events ?? []).filter((event) => allowed.has(event))),
  ] as WebhookEvent[];
  if (events.length === 0) throw badRequest('请至少订阅一个事件');
  return {
    name: name.slice(0, 64),
    url: parsed.toString(),
    events,
    enabled: input.enabled === false ? 0 : 1,
    description: input.description?.trim().slice(0, 255) || null,
  };
}

interface DeliveryResult {
  ok: boolean;
  status: number | null;
  attempts: number;
  durationMs: number;
  message: string;
  deliveryId: string;
  request: Record<string, unknown>;
  response: string | null;
  error: string | null;
}

class WebhookService {
  private initialized = false;
  private cache: WebhookRow[] = [];
  private cacheAt = 0;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    for (const [event, sources] of Object.entries(EVENT_SOURCES) as Array<
      [WebhookEvent, string[]]
    >) {
      for (const source of sources) {
        events.on(source, (payload: unknown) => {
          void this.dispatch(event, payload);
        });
      }
    }
  }

  private invalidate(): void {
    this.cacheAt = 0;
  }

  private async enabledWebhooks(): Promise<WebhookRow[]> {
    if (Date.now() - this.cacheAt < CACHE_TTL) return this.cache;
    try {
      const rows = await db.rows<WebhookRow>(sqlSelectEnabledWebhooks().sql);
      this.cache = rows;
      this.cacheAt = Date.now();
      return rows;
    } catch (error) {
      log.warn({ err: error }, '加载 Webhook 配置失败');
      return [];
    }
  }

  private async dispatch(event: WebhookEvent, payload: unknown): Promise<void> {
    try {
      const all = await this.enabledWebhooks();
      const matched = all.filter((row) => parseEvents(row.events).includes(event));
      if (matched.length === 0) return;
      await Promise.allSettled(matched.map((row) => this.deliver(row, event, payload)));
    } catch (error) {
      log.warn({ err: error, event }, 'Webhook 分发失败');
    }
  }

  private async deliver(
    row: WebhookRow,
    event: string,
    payload: unknown,
    options: { attempts?: number } = {},
  ): Promise<DeliveryResult> {
    const deliveryId = randomUUID();
    const occurredAt = nowDateTime();
    const envelope = {
      id: deliveryId,
      event,
      occurredAt,
      data: payload,
    };
    const body = JSON.stringify(envelope);
    const secret = decryptSecret(row.secret_enc);
    const maxAttempts = options.attempts ?? MAX_ATTEMPTS;
    const started = Date.now();
    let attempts = 0;
    let status: number | null = null;
    let responseText: string | null = null;
    let errorText: string | null = null;

    while (attempts < maxAttempts) {
      attempts += 1;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
        const timestamp = String(Math.floor(Date.now() / 1000));
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': 'IoTBase-Webhook/1.0',
          'X-IoTBase-Event': event,
          'X-IoTBase-Delivery': deliveryId,
          'X-IoTBase-Timestamp': timestamp,
        };
        if (secret) {
          headers['X-IoTBase-Signature'] = `sha256=${createHmac('sha256', secret)
            .update(body)
            .digest('hex')}`;
        }
        try {
          const response = await fetch(row.url, {
            method: 'POST',
            headers,
            body,
            signal: controller.signal,
          });
          status = response.status;
          responseText = (await response.text()).slice(0, 1000);
          if (response.ok) {
            errorText = null;
            break;
          }
          errorText = `HTTP ${response.status}`;
        } finally {
          clearTimeout(timer);
        }
      } catch (error) {
        status = null;
        errorText = error instanceof Error ? error.message : String(error);
      }
      if (attempts < maxAttempts) await sleep(500 * attempts);
    }

    const ok = status !== null && status >= 200 && status < 300;
    const durationMs = Date.now() - started;
    const at = nowDateTime();
    try {
      const delivery = sqlInsertWebhookDelivery({
        webhookId: row.id,
        deliveryId,
        event,
        status: ok ? 'success' : 'failed',
        httpStatus: status,
        attempts,
        durationMs,
        request: envelope,
        response: responseText,
        error: errorText,
        at,
      });
      await db.execute(delivery.sql, delivery.params);
      const touch = sqlTouchWebhook({
        id: row.id,
        status,
        error: ok ? null : errorText,
        at,
      });
      await db.execute(touch.sql, touch.params);
    } catch (error) {
      log.warn({ err: error, webhookId: row.id }, '写入 Webhook 投递记录失败');
    }

    return {
      ok,
      status,
      attempts,
      durationMs,
      message: ok ? '投递成功' : (errorText ?? '投递失败'),
      deliveryId,
      request: envelope,
      response: responseText,
      error: errorText,
    };
  }

  async list(): Promise<WebhookItem[]> {
    const rows = await db.rows<WebhookRow>(sqlSelectWebhooks().sql);
    return rows.map(toItem);
  }

  async get(id: number): Promise<WebhookItem> {
    const row = await db.first<WebhookRow>(
      sqlSelectWebhookById(id).sql,
      sqlSelectWebhookById(id).params,
    );
    if (!row) throw notFound('Webhook 不存在');
    return toItem(row);
  }

  async create(input: WebhookInput, operatorId: number): Promise<WebhookItem> {
    const data = validateInput(input);
    const at = nowDateTime();
    const fragment = sqlInsertWebhook({
      ...data,
      secretEnc: input.secret?.trim() ? encryptSecret(input.secret.trim()) : null,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    this.invalidate();
    return this.get(result.insertId);
  }

  async update(id: number, input: WebhookInput): Promise<WebhookItem> {
    const data = validateInput(input);
    const secret = input.secret?.trim();
    const fragment = sqlUpdateWebhook({
      id,
      ...data,
      secretEnc: secret ? encryptSecret(secret) : undefined,
      at: nowDateTime(),
    });
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows === 0) throw notFound('Webhook 不存在');
    this.invalidate();
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    const result = await db.execute(sqlDeleteWebhook(id).sql, sqlDeleteWebhook(id).params);
    if (result.affectedRows === 0) throw notFound('Webhook 不存在');
    const deliveries = sqlDeleteWebhookDeliveries(id);
    await db.execute(deliveries.sql, deliveries.params);
    this.invalidate();
  }

  async test(id: number): Promise<WebhookTestResult> {
    const row = await db.first<WebhookRow>(
      sqlSelectWebhookById(id).sql,
      sqlSelectWebhookById(id).params,
    );
    if (!row) throw notFound('Webhook 不存在');
    const result = await this.deliver(
      row,
      'webhook.test',
      {
        message: 'IoTBase Webhook 测试消息',
        webhook: { id: row.id, name: row.name },
        events: parseEvents(row.events).map((event) => EVENT_LABELS[event]),
      },
      { attempts: 1 },
    );
    return {
      ok: result.ok,
      status: result.status,
      attempts: result.attempts,
      durationMs: result.durationMs,
      message: result.message,
    };
  }

  async deliveries(query: {
    webhookId?: number | null;
    event?: string | null;
    status?: string | null;
    page?: number;
    pageSize?: number;
  }) {
    const { page, pageSize } = normalizePage({
      page: query.page,
      pageSize: query.pageSize,
    });
    const listQuery = {
      webhookId: query.webhookId ?? null,
      event: query.event ?? null,
      status: query.status ?? null,
      page,
      pageSize,
    };
    const fragment = sqlSelectWebhookDeliveries(listQuery);
    const countFragment = sqlCountWebhookDeliveries(listQuery);
    const [rows, countRow] = await Promise.all([
      db.rows<WebhookDeliveryRow>(fragment.sql, fragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toDelivery), Number(countRow?.total ?? 0), page, pageSize);
  }
}

export const webhookService = new WebhookService();
