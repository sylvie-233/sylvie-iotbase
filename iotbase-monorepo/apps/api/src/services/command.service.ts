import { thingTopics } from '@iotbase/mqtt';
import type { CommandLogItem, DeviceItem, DeviceShadow, Paginated } from '@iotbase/types';
import { buildPaginated, normalizePage, nowDateTime, randomId } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  events,
  PlatformEvents,
  type ServiceReplyPayload,
  type SetReplyPayload,
} from '../events/bus.js';
import { publishDownlink } from '../mqtt/ingest.js';
import {
  sqlCountCommands,
  sqlInsertCommand,
  sqlSelectCommandById,
  sqlSelectCommands,
  sqlUpdateCommandResult,
  sqlUpdateCommandSent,
  sqlUpdateCommandTimeout,
  type CommandLogRow,
} from '../sql/command.sql.js';
import { AppError, badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { deviceService } from './device.service.js';
import { productService } from './product.service.js';

const log = moduleLogger('command');
const REPLY_TIMEOUT_MS = 15_000;

export interface CommandListQuery {
  page?: number;
  pageSize?: number;
  status?: string;
}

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

function toCommand(row: CommandLogRow): CommandLogItem {
  return {
    id: row.id,
    devicePk: row.device_pk,
    deviceId: row.device_id,
    productKey: row.product_key,
    commandType: row.command_type as CommandLogItem['commandType'],
    identifier: row.identifier,
    requestId: row.request_id,
    payload: parseJson<Record<string, unknown> | null>(row.payload, null),
    status: row.status as CommandLogItem['status'],
    result: parseJson<unknown>(row.result, null),
    error: row.error,
    sentAt: row.sent_at,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

function isSuccessCode(code: number): boolean {
  return code === 0 || code === 200;
}

class CommandService {
  async list(devicePk: number, query: CommandListQuery): Promise<Paginated<CommandLogItem>> {
    await deviceService.get(devicePk);
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectCommands(devicePk, query.status, pageSize, offset);
    const countFragment = sqlCountCommands(devicePk, query.status);
    const [rows, countRow] = await Promise.all([
      db.rows<CommandLogRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toCommand), countRow?.total ?? 0, page, pageSize);
  }

  async getById(id: number): Promise<CommandLogItem> {
    const row = await db.first<CommandLogRow>(...toArgs(sqlSelectCommandById(id)));
    if (!row) throw notFound('指令不存在');
    return toCommand(row);
  }

  /** 服务调用：校验物模型 → 写日志 → 下发 → 等待应答 / 超时 */
  async sendService(
    devicePk: number,
    serviceId: string,
    params: Record<string, unknown>,
    operatorId: number,
  ): Promise<CommandLogItem> {
    const device = await deviceService.get(devicePk);
    if (device.status !== 'online') throw conflict('设备不在线，无法下发指令');

    const model = await productService.getThingModel(device.productId);
    const definition = model.services.find((item) => item.identifier === serviceId);
    if (!definition) throw notFound('物模型中不存在该服务');

    const requestId = randomId(24);
    const insertFragment = sqlInsertCommand({
      devicePk: device.id,
      deviceId: device.deviceId,
      productKey: device.productKey,
      commandType: 'service',
      identifier: serviceId,
      requestId,
      payload: params,
      createdBy: operatorId,
      at: nowDateTime(),
    });
    const result = await db.execute(insertFragment.sql, insertFragment.params);
    const commandId = result.insertId;

    const envelope = {
      id: requestId,
      method: `thing.service.${serviceId}`,
      version: '1.0',
      params,
      ts: Date.now(),
    };
    try {
      await publishDownlink(thingTopics.serviceCall(device.productKey, device.deviceId, serviceId), envelope);
      const sentFragment = sqlUpdateCommandSent(requestId, nowDateTime());
      await db.execute(sentFragment.sql, sentFragment.params);
      this.scheduleTimeout(requestId);
    } catch (error) {
      await this.markFailed(requestId, 'MQTT 下发失败');
      throw new AppError(
        `指令下发失败：${error instanceof Error ? error.message : 'MQTT 不可用'}`,
        502,
        5021,
      );
    }

    return this.getById(commandId);
  }

  /** 属性设置：合并期望值；设备在线时同步下发 property/set 并记录指令 */
  async setPropertyDesired(
    devicePk: number,
    desired: Record<string, unknown>,
    operatorId: number | null,
  ): Promise<{ shadow: DeviceShadow; command: CommandLogItem | null }> {
    const device = await deviceService.get(devicePk);
    // 属性设置必须与物模型一致：拒绝未知属性与只读属性，避免影子/指令日志被任意 key 污染
    const model = await productService.getThingModel(device.productId);
    const propertyMap = new Map(model.properties.map((item) => [item.identifier, item]));
    for (const key of Object.keys(desired)) {
      const definition = propertyMap.get(key);
      if (!definition) throw badRequest(`物模型中不存在属性：${key}`);
      if (definition.accessMode === 'r') throw badRequest(`属性 ${key} 为只读，不能设置`);
    }
    const shadow = await deviceService.setDesired(devicePk, desired);
    if (device.status !== 'online') {
      return { shadow, command: null };
    }
    const command = await this.publishPropertySet(device, desired, operatorId);
    return { shadow, command };
  }

  private async publishPropertySet(
    device: DeviceItem,
    params: Record<string, unknown>,
    operatorId: number | null,
  ): Promise<CommandLogItem> {
    const requestId = randomId(24);
    const insertFragment = sqlInsertCommand({
      devicePk: device.id,
      deviceId: device.deviceId,
      productKey: device.productKey,
      commandType: 'property_set',
      identifier: 'property_set',
      requestId,
      payload: params,
      createdBy: operatorId,
      at: nowDateTime(),
    });
    const result = await db.execute(insertFragment.sql, insertFragment.params);

    try {
      await publishDownlink(thingTopics.propertySet(device.productKey, device.deviceId), {
        id: requestId,
        method: 'thing.property.set',
        version: '1.0',
        params,
        ts: Date.now(),
      });
      const sentFragment = sqlUpdateCommandSent(requestId, nowDateTime());
      await db.execute(sentFragment.sql, sentFragment.params);
      this.scheduleTimeout(requestId);
    } catch (error) {
      await this.markFailed(requestId, 'MQTT 下发失败');
      throw new AppError(
        `属性设置下发失败：${error instanceof Error ? error.message : 'MQTT 不可用'}`,
        502,
        5021,
      );
    }
    return this.getById(result.insertId);
  }

  private scheduleTimeout(requestId: string): void {
    const timer = setTimeout(() => {
      const fragment = sqlUpdateCommandTimeout(requestId, nowDateTime());
      void db.execute(fragment.sql, fragment.params).catch(() => undefined);
    }, REPLY_TIMEOUT_MS);
    timer.unref?.();
  }

  private async markFailed(requestId: string, error: string): Promise<void> {
    const fragment = sqlUpdateCommandResult(requestId, 'failed', null, error, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
  }

  async handleServiceReply(payload: ServiceReplyPayload): Promise<void> {
    if (!payload.requestId) return;
    const ok = isSuccessCode(payload.code);
    const fragment = sqlUpdateCommandResult(
      payload.requestId,
      ok ? 'success' : 'failed',
      payload.data,
      ok ? null : JSON.stringify(payload.data ?? null).slice(0, 500),
      nowDateTime(),
    );
    await db.execute(fragment.sql, fragment.params);
  }

  async handleSetReply(payload: SetReplyPayload): Promise<void> {
    if (!payload.requestId) return;
    const ok = isSuccessCode(payload.code);
    const fragment = sqlUpdateCommandResult(
      payload.requestId,
      ok ? 'success' : 'failed',
      payload.data,
      ok ? null : JSON.stringify(payload.data ?? null).slice(0, 500),
      nowDateTime(),
    );
    await db.execute(fragment.sql, fragment.params);

    if (ok && payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)) {
      await deviceService.mergeReported(payload.device.id, payload.data as Record<string, unknown>);
    }
  }

  /** 设备上线后同步影子期望值（断网期间下发的设置） */
  async syncDesiredOnOnline(device: DeviceItem): Promise<void> {
    try {
      const shadow = await deviceService.getShadow(device.id);
      if (Object.keys(shadow.desired).length === 0) return;
      await this.publishPropertySet(device, shadow.desired, null);
      log.info({ deviceId: device.deviceId }, '设备上线，已同步影子期望值');
    } catch (error) {
      log.warn({ err: error, deviceId: device.deviceId }, '设备上线同步期望值失败');
    }
  }
}

export const commandService = new CommandService();

events.on(PlatformEvents.SERVICE_REPLY, (payload: ServiceReplyPayload) => {
  void commandService.handleServiceReply(payload).catch((error) => {
    log.warn({ err: error }, '处理服务应答失败');
  });
});

events.on(PlatformEvents.SET_REPLY, (payload: SetReplyPayload) => {
  void commandService.handleSetReply(payload).catch((error) => {
    log.warn({ err: error }, '处理属性设置应答失败');
  });
});

events.on(PlatformEvents.DEVICE_ONLINE, (device: DeviceItem) => {
  void commandService.syncDesiredOnOnline(device);
});
